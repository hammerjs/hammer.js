import type { PointerFrame } from '../pointer.ts';
import { Recognizer } from '../recognizer.ts';
import type { RecognizerOptions, RecognizerState } from '../recognizer.ts';

export interface PressOptions extends RecognizerOptions {
    /** Base event name. @default 'press' */
    event?: string;
    /** Required number of active pointers (`0` matches any count). @default 1 */
    pointers?: number;
    /** Hold duration in milliseconds (`ms`) before emitting `press` (`0` fires synchronously). @default 251 */
    time?: number;
    /** Maximum pointer movement in pixels (`px`) allowed during the hold. @default 9 */
    threshold?: number;
}

/**
 * Recognized when the pointer is held down for `time` ms without moving past `threshold`.
 */
export class Press extends Recognizer<PressOptions> {
    static override defaults: PressOptions = {
        event: 'press',
        pointers: 1,
        time: 251,
        threshold: 9,
    };

    /** @internal */
    _timer: ReturnType<typeof setTimeout> | null = null;
    /** @internal */
    _input: PointerFrame | null = null;
    /** @internal */
    private _recognized = false;
    /** @internal */
    private _startNow = 0;

    override process(input: PointerFrame): RecognizerState {
        const { options } = this;
        const validPointers = options.pointers === 0
            ? input.pointers.length > 0
            : input.pointers.length === options.pointers;
        const validMovement = input.distance < options.threshold!;
        const isPartialEnd = input.phase === 'end' && options.pointers === 0 &&
            (input.pointers.length - input.changedPointers.length) > 0;

        if (
            !validMovement || !validPointers || input.phase === 'cancel' ||
            (input.phase === 'end' && !isPartialEnd && !this._recognized)
        ) {
            const wasRecognized = this._recognized;
            this.reset();
            return wasRecognized ? 'cancelled' : 'failed';
        }
        if (input.phase === 'end' && !isPartialEnd) {
            this.reset();
            return 'recognized';
        }
        if (this._recognized) {
            return 'pending';
        }
        if (input.phase === 'start' && this._timer === null) {
            const holdTime = options.time!;
            this._input = input;
            this._startNow = performance.now();
            if (holdTime <= 0) {
                return 'recognized';
            }
            this._timer = setTimeout(() => {
                this._timer = null;
                if (this._input) {
                    this.manager?.completeAsync(this, this._input);
                }
            }, holdTime);
            return 'possible';
        }
        if (this._timer !== null) {
            if (!isPartialEnd) {
                this._input = input;
                this._startNow = performance.now();
            }
            return 'possible';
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

    override emit(input: PointerFrame): void {
        if (
            this.state !== 'recognized' || !this.manager ||
            this.manager.session?.stopped === 'forced'
        ) {
            return;
        }

        if (this._input) {
            const pressInput = this._input;
            const elapsed = Math.max(0, performance.now() - this._startNow);
            this._input = null;
            this._recognized = true;
            this.state = 'pending';
            this.manager.claimRecognizer(this);
            this.manager.emit(this.options.event!, pressInput, {
                timeStamp: pressInput.timeStamp + elapsed,
                deltaTime: pressInput.deltaTime + elapsed,
            });
        } else if (input.phase === 'end') {
            this.manager.emit(`${this.options.event!}up`, input);
        }
    }
}
