import { TOUCH_ACTION_AUTO } from '../constants.ts';
import type { PointerFrame } from '../pointer.ts';
import { isRecognizerActive, isTerminalState, Recognizer } from '../recognizer.ts';
import type { RecognizerOptions, RecognizerState } from '../recognizer.ts';
import { now } from '../utils.ts';

export interface PressOptions extends RecognizerOptions {
    /** Base event name. @default 'press' */
    event?: string;
    /** Required number of active pointers. @default 1 */
    pointers?: number;
    /** Hold duration in milliseconds (`ms`) before emitting `press` (`0` fires synchronously). @default 251 */
    time?: number;
    /** Maximum pointer movement in pixels (`px`) allowed during the hold. @default 9 */
    threshold?: number;
}

/**
 * Recognized when the pointer is held down for `time` ms without moving past `threshold`.
 */
export class PressRecognizer extends Recognizer<PressOptions> {
    static override defaults: PressOptions = {
        event: 'press',
        pointers: 1,
        time: 251,
        threshold: 9,
    };

    /** @internal */
    _timer: ReturnType<typeof setTimeout> | null;
    /** @internal */
    override _input: PointerFrame | null;
    /** @internal */
    private _recognized: boolean;
    /** @internal */
    private _startNow: number;

    constructor(options?: PressOptions) {
        super(options);

        this._timer = null;
        this._input = null;
        this._recognized = false;
        this._startNow = 0;
    }

    override getTouchAction(): string[] {
        return [TOUCH_ACTION_AUTO];
    }

    override process(input: PointerFrame): RecognizerState {
        const { options } = this;
        const validPointers = input.pointers.length === options.pointers;
        const validMovement = input.distance < options.threshold!;

        if (
            !validMovement || !validPointers || input.phase === 'cancel' ||
            (input.phase === 'end' && !this._recognized)
        ) {
            this.reset();
        } else if (input.phase === 'start') {
            this.reset();
            const holdTime = options.time!;
            this._input = input;
            this._startNow = now();
            if (holdTime <= 0) {
                return 'recognized';
            }
            this._timer = setTimeout(() => {
                this._timer = null;
                if (!isRecognizerActive(this)) {
                    this.reset();
                    this.state = 'failed';
                    if (this.manager?.session?.curRecognizer === this) {
                        this.manager.session.curRecognizer = null;
                    }
                    return;
                }
                this.state = 'recognized';
                this.tryEmit();
            }, holdTime);
        } else if (input.phase === 'end') {
            this.reset();
            return 'recognized';
        } else if (this._recognized) {
            return 'pending';
        } else if (this._timer !== null) {
            this._input = input;
            this._startNow = now();
        }
        return 'failed';
    }

    override reset(): void {
        if (this._timer !== null) {
            clearTimeout(this._timer);
            this._timer = null;
        }
        this._recognized = false;
        this._input = null;
        this._startNow = 0;
    }

    override emit(input?: PointerFrame): void {
        if (
            this.state !== 'recognized' || !this.manager ||
            this.manager.session?.stopped === 'forced'
        ) {
            return;
        }

        if (input?.phase === 'end') {
            this.manager.emit(`${this.options.event!}up`, input);
        } else if (this._input) {
            const pressInput = this._input;
            const elapsed = Math.max(0, now() - this._startNow);
            this._input = null;
            this._recognized = true;
            this.state = 'pending';
            const { session } = this.manager;
            if (session) {
                const cur = session.curRecognizer;
                if (!cur || isTerminalState(cur.state)) {
                    session.curRecognizer = this;
                }
            }
            this.manager.emit(this.options.event!, pressInput, {
                timeStamp: pressInput.timeStamp + elapsed,
                deltaTime: pressInput.deltaTime + elapsed,
            });
        }
    }
}
