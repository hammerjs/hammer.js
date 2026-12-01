import type { Point } from '../geometry.ts';
import type { GestureFrame } from '../gesture_session.ts';
import { Recognizer } from '../recognizer.ts';
import type { RecognizerOptions, RecognizerState } from '../recognizer.ts';
import type { RecognizerEvent } from '../recognizer_event.ts';

/** Event payload emitted by `QuickScale` (`quickscale`, `quickscalestart`, `quickscalemove`, `quickscaleend`, `quickscalecancel`). */
export interface QuickScaleEvent extends RecognizerEvent {
    /** Cumulative scale factor from vertical drag (`1` at activation, `> 1` zoom in, `< 1` zoom out). */
    readonly scale: number;
}

export interface QuickScaleOptions extends RecognizerOptions {
    /** Base event name. @default 'quickscale' */
    event?: string;
    /** Vertical drag distance in pixels (`px`) on the second touch before scaling starts. @default 10 */
    threshold?: number;
    /** Maximum time in milliseconds (`ms`) between the priming tap release and the second touch start. @default 300 */
    interval?: number;
    /** Maximum press-to-release duration in milliseconds (`ms`) for the priming tap. @default 250 */
    time?: number;
    /** Maximum movement in pixels (`px`) allowed during the priming tap. @default 9 */
    tapThreshold?: number;
    /** Maximum distance in pixels (`px`) between the priming tap and the second touch. @default 25 */
    posThreshold?: number;
    /** Vertical pixels per 2× scale factor (`> 0`: drag down zooms in; `< 0`: drag up zooms in). @default 150 */
    sensitivity?: number;
}

/**
 * One-handed zoom recognizer: quick single tap followed by touch-down and vertical drag.
 * Locks `ev.center` to the priming tap anchor while updating `ev.scale` exponentially (`2 ** (dy / sensitivity)`).
 */
export class QuickScale extends Recognizer<QuickScaleOptions> {
    static override readonly defaults: Readonly<QuickScaleOptions> = {
        event: 'quickscale',
        threshold: 10,
        interval: 300,
        time: 250,
        tapThreshold: 9,
        posThreshold: 25,
        sensitivity: 150,
    };

    private tapTime: number | null = null;
    private tapCenter: Point | null = null;
    private primeTimer: ReturnType<typeof setTimeout> | null = null;
    private armed = false;
    private anchor: Point | null = null;
    private anchorY = 0;
    private scale = 1;

    override getTouchAction(): string[] {
        return this.tapTime !== null || this.armed ? ['pan-x'] : ['manipulation'];
    }

    private clearPrimeTimer(): void {
        if (this.primeTimer !== null) {
            clearTimeout(this.primeTimer);
            this.primeTimer = null;
        }
    }

    private disarm(): void {
        this.armed = false;
        this.manager?.updateTouchAction();
    }

    private computeScale(y: number): number {
        const sensitivity = this.options.sensitivity || 150;
        return 2 ** ((y - this.anchorY) / sensitivity);
    }

    protected override process(frame: GestureFrame): RecognizerState {
        const { options, state } = this;
        const { phase } = frame;
        const isActive = state === 'began' || state === 'changed';
        const isSinglePointer = frame.pointers.length === 1;

        if (isActive) {
            if (phase === 'cancel' || !isSinglePointer) {
                this.disarm();
                return 'cancelled';
            }
            this.scale = this.computeScale(frame.center.y);
            if (phase === 'end') {
                this.disarm();
                return 'ended';
            }
            return 'changed';
        }

        if (this.armed) {
            if (phase === 'cancel' || phase === 'end' || !isSinglePointer) {
                this.anchor = null;
                this.disarm();
                return 'failed';
            }
            const threshold = Math.max(0, options.threshold!);
            if (Math.abs(frame.deltaY) > threshold) {
                this.anchorY = (frame.center.y - frame.deltaY) + Math.sign(frame.deltaY) * threshold;
                this.scale = this.computeScale(frame.center.y);
                return 'began';
            }
            return 'pending';
        }

        if (phase === 'start') {
            const tapTime = this.tapTime;
            const tapCenter = this.tapCenter;
            this.clearPrimeTimer();
            this.tapTime = null;
            this.tapCenter = null;

            if (isSinglePointer && tapTime !== null && tapCenter !== null) {
                const validInterval = frame.timeStamp - tapTime < options.interval!;
                const validPos = Math.hypot(frame.center.x - tapCenter.x, frame.center.y - tapCenter.y) < options.posThreshold!;
                if (validInterval && validPos) {
                    this.armed = true;
                    this.anchor = tapCenter;
                    this.scale = 1;
                    return 'pending';
                }
            }
            if (tapTime !== null) {
                this.manager?.updateTouchAction();
            }
            return 'failed';
        }

        if (
            phase === 'end' &&
            isSinglePointer &&
            frame.maxPointers === 1 &&
            frame.distance < options.tapThreshold! &&
            frame.deltaTime < options.time!
        ) {
            this.clearPrimeTimer();
            this.tapTime = frame.timeStamp;
            this.tapCenter = frame.center;
            this.manager?.updateTouchAction();
            this.primeTimer = setTimeout(() => {
                this.primeTimer = null;
                this.tapTime = null;
                this.tapCenter = null;
                this.manager?.updateTouchAction();
            }, options.interval);
        }

        return 'failed';
    }

    override reset(): void {
        const wasBlocking = this.tapTime !== null || this.armed;
        this.clearPrimeTimer();
        this.tapTime = null;
        this.tapCenter = null;
        this.armed = false;
        this.anchor = null;
        this.anchorY = 0;
        this.scale = 1;
        if (wasBlocking) {
            this.manager?.updateTouchAction();
        }
    }

    protected override emit(frame: GestureFrame): void {
        super.emit(frame, {
            scale: this.scale,
            center: this.anchor ?? frame.center,
        });
    }
}
