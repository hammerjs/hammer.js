import type { RecognizerEvent } from '../event.ts';
import type { Point } from '../geometry.ts';
import type { PointerFrame } from '../pointer.ts';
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

    /** @internal */
    pTime: number | null = null;
    /** @internal */
    pCenter: Point | null = null;
    /** @internal */
    _timer: ReturnType<typeof setTimeout> | null = null;
    /** @internal */
    count = 0;

    override getTouchAction(): string[] {
        return ['manipulation'];
    }

    /** @internal */
    private _clearPending(): void {
        if (this._timer !== null) {
            clearTimeout(this._timer);
            this._timer = null;
        }
    }

    override process(input: PointerFrame): RecognizerState {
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
            const validInterval = this.pTime !== null ? (input.timeStamp - this.pTime < options.interval!) : true;
            let validMultiTap = true;
            if (this.pCenter) {
                const dx = input.center.x - this.pCenter.x;
                const dy = input.center.y - this.pCenter.y;
                validMultiTap = Math.sqrt(dx * dx + dy * dy) < options.posThreshold!;
            }

            this.pTime = input.timeStamp;
            this.pCenter = input.center;

            this.count = (validMultiTap && validInterval) ? this.count + 1 : 1;

            if ((this.count % options.taps!) === 0) {
                if (!this.requireFail.size) {
                    return 'recognized';
                }
                if (!this.canEmit()) {
                    this.reset();
                    return 'failed';
                }
                this._timer = setTimeout(() => {
                    this._timer = null;
                    this.manager?.completeAsync(this, input);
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
        this.count = 0;
        this.pTime = null;
        this.pCenter = null;
    }

    override emit(input: PointerFrame): void {
        if (
            this.state === 'recognized' && this.manager &&
            this.manager.session?.stopped !== 'forced'
        ) {
            this.manager.emit(this.options.event!, input, { tapCount: this.count });
        }
    }
}
