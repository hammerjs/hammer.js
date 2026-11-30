import type { GestureFrame } from '../gesture_session.ts';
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

    private _timer: ReturnType<typeof setTimeout> | null = null;
    private _frame: GestureFrame | null = null;
    private _recognized = false;
    private _startNow = 0;

    override process(frame: GestureFrame): RecognizerState {
        const { options } = this;
        const validPointers = options.pointers === 0
            ? frame.pointers.length > 0
            : frame.pointers.length === options.pointers;
        const validMovement = frame.distance < options.threshold!;
        const isPartialEnd = frame.phase === 'end' && options.pointers === 0 &&
            (frame.pointers.length - frame.changedPointers.length) > 0;

        if (
            !validMovement || !validPointers || frame.phase === 'cancel' ||
            (frame.phase === 'end' && !isPartialEnd && !this._recognized)
        ) {
            const wasRecognized = this._recognized;
            this.reset();
            return wasRecognized ? 'cancelled' : 'failed';
        }
        if (frame.phase === 'end' && !isPartialEnd) {
            this.reset();
            return 'recognized';
        }
        if (this._recognized) {
            return 'pending';
        }
        if (frame.phase === 'start' && this._timer === null) {
            const holdTime = options.time!;
            this._frame = frame;
            this._startNow = performance.now();
            if (holdTime <= 0) {
                return 'recognized';
            }
            this._timer = setTimeout(() => {
                this._timer = null;
                if (this._frame) {
                    this.manager?._completeAsync(this, this._frame);
                }
            }, holdTime);
            return 'possible';
        }
        if (this._timer !== null) {
            if (!isPartialEnd) {
                this._frame = frame;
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
        this._frame = null;
        this._startNow = 0;
    }

    override emit(frame: GestureFrame): void {
        if (
            this.state !== 'recognized' || !this.manager ||
            this.manager._session?.stopped === 'forced'
        ) {
            return;
        }

        if (this._frame) {
            const pressFrame = this._frame;
            const elapsed = Math.max(0, performance.now() - this._startNow);
            this._frame = null;
            this._recognized = true;
            this.state = 'pending';
            this.manager._claimRecognizer(this);
            this._emitEvent(this.options.event!, pressFrame, {
                timeStamp: pressFrame.timeStamp + elapsed,
                deltaTime: pressFrame.deltaTime + elapsed,
            });
        } else if (frame.phase === 'end') {
            this._emitEvent(`${this.options.event!}up`, frame);
        }
    }
}
