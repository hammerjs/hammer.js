import type { RecognizerEvent, RecognizerEventExtra } from '../recognizer_event.ts';
import type { Point } from '../geometry.ts';
import type { GestureFrame } from '../gesture_session.ts';
import { Recognizer } from '../recognizer.ts';
import type { RecognizerOptions, RecognizerState } from '../recognizer.ts';

/** Event payload emitted by `Tap` (`tap`, `doubletap`). */
export interface TapEvent extends RecognizerEvent {
    /** Consecutive tap count within `interval` and `posThreshold` (`1` for single tap, `2` for double tap, etc.). */
    readonly tapCount: number;
}

export interface TapOptions extends RecognizerOptions {
    /** Base event name. @default 'tap' */
    event?: string;
    /** Required number of simultaneous pointers (`0` matches any count). @default 1 */
    pointers?: number;
    /** Number of consecutive taps required to recognize. @default 1 */
    taps?: number;
    /** Maximum time in milliseconds (`ms`) between consecutive taps. @default 300 */
    interval?: number;
    /** Maximum press-to-release duration in milliseconds (`ms`) for each tap. @default 250 */
    time?: number;
    /** Maximum movement in pixels (`px`) allowed during a single tap. @default 9 */
    threshold?: number;
    /** Maximum distance in pixels (`px`) between consecutive tap centers in a multi-tap. @default 10 */
    posThreshold?: number;
}

/**
 * Recognized when the pointer performs one or more short taps within `time`, `threshold`, and `interval`.
 */
export class Tap extends Recognizer<TapOptions> {
    static override readonly defaults: Readonly<TapOptions> = /* @__PURE__ */ Object.freeze({
        event: 'tap',
        pointers: 1,
        taps: 1,
        interval: 300,
        time: 250,
        threshold: 9,
        posThreshold: 10,
    });

    private pTime: number | null = null;
    private pCenter: Point | null = null;
    private timer: ReturnType<typeof setTimeout> | null = null;
    private count = 0;

    override getTouchAction(): string[] {
        return ['manipulation'];
    }

    private clearPending(): void {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }

    protected override process(frame: GestureFrame): RecognizerState {
        const { options } = this;
        const reqPointers = options.pointers!;

        const validPointers = reqPointers === 0
            ? frame.pointers.length === frame.changedPointers.length
            : (frame.pointers.length === reqPointers && frame.maxPointers === reqPointers);
        const validMovement = frame.distance < options.threshold!;
        const validTouchTime = frame.deltaTime < options.time!;

        // Trailing finger move/liftoff after a multi-pointer tap already matched
        if (
            reqPointers > 1 && (frame.phase === 'move' || frame.phase === 'end') &&
            frame.pointers.length < reqPointers && frame.maxPointers === reqPointers
        ) {
            if (validTouchTime && validMovement) {
                return this.state === 'pending' ? 'pending' : 'failed';
            }
            this.reset();
            return 'failed';
        }

        this.clearPending();

        if (frame.phase === 'end' && validMovement && validTouchTime && validPointers) {
            const validInterval = this.pTime !== null ? (frame.timeStamp - this.pTime < options.interval!) : true;
            let validMultiTap = true;
            if (this.pCenter) {
                const dx = frame.center.x - this.pCenter.x;
                const dy = frame.center.y - this.pCenter.y;
                validMultiTap = Math.sqrt(dx * dx + dy * dy) < options.posThreshold!;
            }

            this.pTime = frame.timeStamp;
            this.pCenter = frame.center;

            this.count = (validMultiTap && validInterval) ? this.count + 1 : 1;

            if ((this.count % options.taps!) === 0) {
                if (!this.requireFail.size) {
                    return 'recognized';
                }
                if (!this.canEmit()) {
                    this.reset();
                    return 'failed';
                }
                this.timer = setTimeout(() => {
                    this.timer = null;
                    this.completeAsync(frame);
                }, options.interval);
                return 'pending';
            }
        } else if (
            !validMovement ||
            (reqPointers > 0 && (frame.pointers.length > reqPointers || frame.maxPointers > reqPointers)) ||
            (frame.phase === 'end' && (reqPointers > 0 || validPointers || !validTouchTime)) ||
            frame.phase === 'cancel'
        ) {
            this.reset();
        }
        return 'failed';
    }

    override reset(): void {
        this.clearPending();
        this.count = 0;
        this.pTime = null;
        this.pCenter = null;
    }

    protected override emit(frame: GestureFrame, extra?: RecognizerEventExtra): void {
        if (this.state === 'recognized') {
            super.emit(frame, extra ? { tapCount: this.count, ...extra } : { tapCount: this.count });
        }
    }
}
