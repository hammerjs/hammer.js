import type { Point } from '../geometry.ts';
import type { GestureFrame } from '../gesture_session.ts';
import { Recognizer } from '../recognizer.ts';
import type { RecognizerOptions, RecognizerState } from '../recognizer.ts';
import type { RecognizerEvent } from '../recognizer_event.ts';

/** Event payload emitted by `QuickScale` (`quickscale`, `quickscalestart`, `quickscalemove`, `quickscaleend`, `quickscalecancel`). */
export interface QuickScaleEvent extends RecognizerEvent {
    /** Cumulative scale factor from vertical drag (`1` at threshold crossing, `> 1` zoom in, `< 1` zoom out). */
    readonly scale: number;
}

export interface QuickScaleOptions extends RecognizerOptions {
    /** Base event name. @default 'quickscale' */
    event?: string;
    /** Minimum drag distance in pixels (`px`) along a vertical drag on the second touch before scaling starts. @default 10 */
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
 *
 * When registering manually on a `Manager`, place `QuickScale` before `Tap`, vertical `Pan`, and `Swipe`
 * (and link `press.requireFailure(quickscale)` alongside `Press`). On a `Hammer` preset instance, prefer
 * `mc.get('quickscale')?.set({ enable: true, ... })` over replacing it with `mc.add(...)`.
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
    private tapPointerType: string | null = null;
    private primeTimer: ReturnType<typeof setTimeout> | null = null;
    private armed = false;
    private anchor: Point | null = null;
    private anchorY = 0;
    private scale = 1;

    private isBlockingVertical(): boolean {
        return (this.primeTimer !== null && this.options.interval! > 0) ||
            (this.armed && this.tapPointerType !== 'mouse');
    }

    override getTouchAction(): string[] {
        return this.isBlockingVertical() && !this.manager?.isStopped() ? ['pan-x'] : ['manipulation'];
    }

    private clearPrimeTimer(): void {
        if (this.primeTimer !== null) {
            clearTimeout(this.primeTimer);
            this.primeTimer = null;
        }
    }

    private disarm(): void {
        const wasBlocking = this.isBlockingVertical();
        this.armed = false;
        this.tapPointerType = null;
        if (wasBlocking) {
            this.manager?.updateTouchAction();
        }
    }

    private computeScale(y: number): number {
        return 2 ** ((y - this.anchorY) / (this.options.sensitivity || 150));
    }

    protected override process(frame: GestureFrame): RecognizerState {
        const { options, state } = this;
        const { phase } = frame;
        const isActive = state === 'began' || state === 'changed';
        const isSinglePointer = frame.pointers.length === 1;

        if (isActive) {
            if ((phase !== 'move' && phase !== 'end') || !isSinglePointer) {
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
            if (phase !== 'move' || !isSinglePointer) {
                this.anchor = null;
                this.disarm();
                return 'failed';
            }
            const threshold = Math.max(0, options.threshold!);
            const absY = Math.abs(frame.deltaY);
            if (frame.distance > threshold && absY >= Math.abs(frame.deltaX)) {
                this.anchorY = (frame.center.y - frame.deltaY) + Math.sign(frame.deltaY) * Math.min(absY, threshold);
                this.scale = this.computeScale(frame.center.y);
                return 'began';
            }
            return 'pending';
        }

        if (phase === 'start') {
            const { tapTime, tapCenter, tapPointerType } = this;
            const wasBlocking = this.isBlockingVertical();
            this.clearPrimeTimer();
            this.tapTime = null;
            this.tapCenter = null;
            this.tapPointerType = null;

            const pointerType = frame.pointers[0]?.pointerType ?? null;
            const dt = tapTime !== null ? frame.timeStamp - tapTime : -1;
            let nextState: RecognizerState = 'failed';
            if (
                isSinglePointer &&
                tapCenter !== null &&
                pointerType === tapPointerType &&
                dt >= 0 && dt < options.interval! &&
                Math.hypot(frame.center.x - tapCenter.x, frame.center.y - tapCenter.y) < options.posThreshold!
            ) {
                this.armed = true;
                this.tapPointerType = pointerType;
                this.anchor = tapCenter;
                this.scale = 1;
                nextState = 'pending';
            }
            if (wasBlocking !== this.isBlockingVertical()) {
                this.manager?.updateTouchAction();
            }
            return nextState;
        }

        if (
            phase === 'end' &&
            isSinglePointer &&
            frame.maxPointers === 1 &&
            options.interval! > 0 &&
            frame.distance < options.tapThreshold! &&
            frame.deltaTime < options.time!
        ) {
            const pointerType = frame.pointers[0]?.pointerType ?? null;
            this.clearPrimeTimer();
            this.tapTime = frame.timeStamp;
            this.tapCenter = { x: frame.center.x, y: frame.center.y };
            this.tapPointerType = pointerType;
            if (pointerType !== 'mouse') {
                this.primeTimer = setTimeout(() => {
                    this.primeTimer = null;
                    this.manager?.updateTouchAction();
                }, options.interval);
                this.manager?.updateTouchAction();
            }
        }

        return 'failed';
    }

    override reset(): void {
        const wasBlocking = this.isBlockingVertical();
        this.clearPrimeTimer();
        this.tapTime = null;
        this.tapCenter = null;
        this.tapPointerType = null;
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
