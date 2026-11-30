import {
    FORCED_STOP,
    INPUT_CANCEL,
    INPUT_END,
    INPUT_MOVE,
    STATE_BEGAN,
    STATE_FAILED,
    STATE_RECOGNIZED,
    TOUCH_ACTION_MANIPULATION,
} from '../constants.ts';
import type { RecognizerEvent } from '../event.ts';
import { getDistance } from '../geometry.ts';
import type { Point } from '../geometry.ts';
import type { PointerFrame } from '../pointer.ts';
import { isRecognizerActive, Recognizer } from '../recognizer.ts';
import type { RecognizerOptions } from '../recognizer.ts';

/** Event payload emitted by `Tap` (`tap`, `doubletap`). */
export interface TapEvent extends RecognizerEvent {
    /** Consecutive tap count within `interval` and `posThreshold` (`1` for single tap, `2` for double tap, etc.). */
    readonly tapCount: number;
}

export interface TapOptions extends RecognizerOptions {
    /** Base event name. @default 'tap' */
    event?: string;
    /** Required number of simultaneous pointers. @default 1 */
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
export class TapRecognizer extends Recognizer<TapOptions> {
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
    pTime: number | null;
    /** @internal */
    pCenter: Point | null;
    /** @internal */
    _timer: ReturnType<typeof setTimeout> | null;
    /** @internal */
    override _input: PointerFrame | null;
    count: number;

    constructor(options?: TapOptions) {
        super(options);

        this.pTime = null;
        this.pCenter = null;

        this._timer = null;
        this._input = null;
        this.count = 0;
    }

    override getTouchAction(): string[] {
        return [TOUCH_ACTION_MANIPULATION];
    }

    override process(input: PointerFrame): number {
        const { options } = this;

        const validPointers = input.pointers.length === options.pointers &&
            input.maxPointers === options.pointers;
        const validMovement = input.distance < options.threshold!;
        const validTouchTime = input.deltaTime < options.time!;

        // Trailing finger move/liftoff after a multi-pointer tap already matched
        if (
            options.pointers! > 1 && (input.eventType & (INPUT_MOVE | INPUT_END)) &&
            input.pointers.length < options.pointers! && input.maxPointers === options.pointers
        ) {
            const validTrailingMove = validTouchTime && Math.hypot(input.deltaX, input.deltaY) < options.threshold!;
            if (validTrailingMove) {
                return this.state === STATE_BEGAN ? STATE_BEGAN : STATE_FAILED;
            }
            this.reset();
            return STATE_FAILED;
        }

        this.reset(true);

        if (input.eventType === INPUT_END && validMovement && validTouchTime && validPointers) {
            const validInterval = this.pTime !== null ? (input.timeStamp - this.pTime < options.interval!) : true;
            const validMultiTap = !this.pCenter || getDistance(this.pCenter, input.center) < options.posThreshold!;

            this.pTime = input.timeStamp;
            this.pCenter = input.center;

            this.count = (validMultiTap && validInterval) ? this.count + 1 : 1;

            const tapCount = this.count % options.taps!;
            if (tapCount === 0) {
                this._input = input;
                if (!this.hasRequireFailures()) {
                    return STATE_RECOGNIZED;
                }
                this._timer = setTimeout(() => {
                    this._timer = null;
                    if (!isRecognizerActive(this)) {
                        this.reset();
                        this.state = STATE_FAILED;
                        if (this.manager?.session.curRecognizer === this) {
                            this.manager.session.curRecognizer = null;
                        }
                        return;
                    }
                    this.state = STATE_RECOGNIZED;
                    this.tryEmit();
                }, options.interval);
                return STATE_BEGAN;
            }
        } else if (
            !validMovement || input.pointers.length > options.pointers! ||
            input.maxPointers > options.pointers! ||
            (input.eventType & (INPUT_END | INPUT_CANCEL))
        ) {
            this.reset();
        }
        return STATE_FAILED;
    }

    override reset(keepCount?: boolean): void {
        if (this._timer !== null) {
            clearTimeout(this._timer);
            this._timer = null;
        }
        this._input = null;
        if (!keepCount) {
            this.count = 0;
            this.pTime = null;
            this.pCenter = null;
        }
    }

    override emit(): void {
        if (
            this.state === STATE_RECOGNIZED && this.manager &&
            this.manager.session.stopped !== FORCED_STOP && this._input
        ) {
            const input = this._input;
            this._input = null;
            this.manager.emit(this.options.event!, input, { tapCount: this.count });
        }
    }
}
