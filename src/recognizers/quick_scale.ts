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

export interface QuickScaleOptions extends RecognizerOptions<QuickScale> {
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
 * When registering manually on a `Manager`, link `pan.requireFailure(quickscale)` / `press.requireFailure(quickscale)`
 * alongside `Pan`/`Press` (registration order does not matter for linked recognizers), and place `QuickScale` before
 * unlinked `Tap` (or link `tap.requireFailure(quickscale)` to suppress single taps during quick-scale).
 * On a `Hammer` preset instance, prefer `mc.get('quickscale')?.set({ enable: true, ... })` over replacing it with `mc.add(...)` so preset links are preserved.
 */
export class QuickScale extends Recognizer<Required<QuickScaleOptions>> {
    static override readonly defaults: Readonly<Required<Omit<QuickScaleOptions, 'enable'>>> = {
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
        return this.primeTimer !== null || (this.armed && this.tapPointerType !== 'mouse');
    }

    override getTouchAction(): readonly string[] {
        return this.isBlockingVertical() ? ['pan-x'] : ['manipulation'];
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
            this.owner?.updateTouchAction();
        }
    }

    private computeScale(y: number): number {
        return 2 ** ((y - this.anchorY) / this.options.sensitivity);
    }

    protected override process(frame: GestureFrame): RecognizerState {
        const { options } = this;
        const { phase } = frame;
        const isSinglePointer = frame.pointers.length === 1;

        if (this.isActive()) {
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
            if (phase !== 'move' || !isSinglePointer) {
                this.anchor = null;
                this.disarm();
                return 'failed';
            }
            const threshold = options.threshold;
            if (frame.distance > threshold) {
                const absY = Math.abs(frame.deltaY);
                if (absY >= Math.abs(frame.deltaX)) {
                    this.anchorY = (frame.center.y - frame.deltaY) + Math.sign(frame.deltaY) * Math.min(absY, threshold);
                    this.scale = this.computeScale(frame.center.y);
                    return 'began';
                }
                this.anchor = null;
                this.disarm();
                return 'failed';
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

            let nextState: RecognizerState = 'failed';
            if (
                isSinglePointer &&
                tapTime !== null &&
                tapCenter !== null &&
                frame.pointers[0].pointerType === tapPointerType &&
                frame.timeStamp >= tapTime &&
                frame.timeStamp - tapTime < options.interval &&
                Math.hypot(frame.center.x - tapCenter.x, frame.center.y - tapCenter.y) < options.posThreshold
            ) {
                this.armed = true;
                this.tapPointerType = tapPointerType;
                this.anchor = tapCenter;
                this.scale = 1;
                nextState = 'pending';
            }
            if (wasBlocking !== this.isBlockingVertical()) {
                this.owner?.updateTouchAction();
            }
            return nextState;
        }

        if (
            phase === 'end' &&
            isSinglePointer &&
            frame.maxPointers === 1 &&
            frame.distance < options.tapThreshold &&
            frame.deltaTime < options.time
        ) {
            const pointerType = frame.pointers[0].pointerType;
            this.clearPrimeTimer();
            this.tapTime = frame.timeStamp;
            this.tapCenter = frame.center;
            this.tapPointerType = pointerType;
            if (pointerType !== 'mouse') {
                this.primeTimer = setTimeout(() => {
                    this.primeTimer = null;
                    this.owner?.updateTouchAction();
                }, options.interval);
                this.owner?.updateTouchAction();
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
            this.owner?.updateTouchAction();
        }
    }

    protected override emit(frame: GestureFrame): void {
        super.emit(frame, {
            scale: this.scale,
            center: this.anchor!,
        });
    }
}
