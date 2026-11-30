import type { RecognizerEvent } from '../recognizer_event.ts';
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
    static override defaults: TapOptions = {
        event: 'tap',
        pointers: 1,
        taps: 1,
        interval: 300,
        time: 250,
        threshold: 9,
        posThreshold: 10,
    };

    private _pTime: number | null = null;
    private _pCenter: Point | null = null;
    private _timer: ReturnType<typeof setTimeout> | null = null;
    private _count = 0;

    override getTouchAction(): string[] {
        return ['manipulation'];
    }

    private _clearPending(): void {
        if (this._timer !== null) {
            clearTimeout(this._timer);
            this._timer = null;
        }
    }

    override process(input: GestureFrame): RecognizerState {
        const { options } = this;
        const reqPointers = options.pointers!;

        const validPointers = reqPointers === 0
            ? input.pointers.length === input.changedPointers.length
            : (input.pointers.length === reqPointers && input.maxPointers === reqPointers);
        const validMovement = input.distance < options.threshold!;
        const validTouchTime = input.deltaTime < options.time!;

        // Trailing finger move/liftoff after a multi-pointer tap already matched
        if (
            reqPointers > 1 && (input.phase === 'move' || input.phase === 'end') &&
            input.pointers.length < reqPointers && input.maxPointers === reqPointers
        ) {
            if (validTouchTime && validMovement) {
                return this.state === 'pending' ? 'pending' : 'failed';
            }
            this.reset();
            return 'failed';
        }

        this._clearPending();

        if (input.phase === 'end' && validMovement && validTouchTime && validPointers) {
            const validInterval = this._pTime !== null ? (input.timeStamp - this._pTime < options.interval!) : true;
            let validMultiTap = true;
            if (this._pCenter) {
                const dx = input.center.x - this._pCenter.x;
                const dy = input.center.y - this._pCenter.y;
                validMultiTap = Math.sqrt(dx * dx + dy * dy) < options.posThreshold!;
            }

            this._pTime = input.timeStamp;
            this._pCenter = input.center;

            this._count = (validMultiTap && validInterval) ? this._count + 1 : 1;

            if ((this._count % options.taps!) === 0) {
                if (!this._requireFail.size) {
                    return 'recognized';
                }
                if (!this._canEmit()) {
                    this.reset();
                    return 'failed';
                }
                this._timer = setTimeout(() => {
                    this._timer = null;
                    this.manager?._completeAsync(this, input);
                }, options.interval);
                return 'pending';
            }
        } else if (
            !validMovement ||
            (reqPointers > 0 && (input.pointers.length > reqPointers || input.maxPointers > reqPointers)) ||
            (input.phase === 'end' && (reqPointers > 0 || validPointers || !validTouchTime)) ||
            input.phase === 'cancel'
        ) {
            this.reset();
        }
        return 'failed';
    }

    override reset(): void {
        this._clearPending();
        this._count = 0;
        this._pTime = null;
        this._pCenter = null;
    }

    override emit(input: GestureFrame): void {
        if (
            this.state === 'recognized' && this.manager &&
            this.manager._session?.stopped !== 'forced'
        ) {
            this._emitEvent(this.options.event!, input, { tapCount: this._count });
        }
    }
}
