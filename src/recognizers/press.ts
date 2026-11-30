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

    #timer: ReturnType<typeof setTimeout> | null = null;
    #input: PointerFrame | null = null;
    #recognized = false;
    #startNow = 0;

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
            (input.phase === 'end' && !isPartialEnd && !this.#recognized)
        ) {
            const wasRecognized = this.#recognized;
            this.reset();
            return wasRecognized ? 'cancelled' : 'failed';
        }
        if (input.phase === 'end' && !isPartialEnd) {
            this.reset();
            return 'recognized';
        }
        if (this.#recognized) {
            return 'pending';
        }
        if (input.phase === 'start' && this.#timer === null) {
            const holdTime = options.time!;
            this.#input = input;
            this.#startNow = performance.now();
            if (holdTime <= 0) {
                return 'recognized';
            }
            this.#timer = setTimeout(() => {
                this.#timer = null;
                if (this.#input) {
                    this.manager?._completeAsync(this, this.#input);
                }
            }, holdTime);
            return 'possible';
        }
        if (this.#timer !== null) {
            if (!isPartialEnd) {
                this.#input = input;
                this.#startNow = performance.now();
            }
            return 'possible';
        }
        return 'failed';
    }

    override reset(): void {
        if (this.#timer !== null) {
            clearTimeout(this.#timer);
            this.#timer = null;
        }
        this.#recognized = false;
        this.#input = null;
        this.#startNow = 0;
    }

    override emit(input: PointerFrame): void {
        if (
            this.state !== 'recognized' || !this.manager ||
            this.manager._session?.stopped === 'forced'
        ) {
            return;
        }

        if (this.#input) {
            const pressInput = this.#input;
            const elapsed = Math.max(0, performance.now() - this.#startNow);
            this.#input = null;
            this.#recognized = true;
            this.state = 'pending';
            this.manager._claimRecognizer(this);
            this.manager.emit(this.options.event!, pressInput, {
                timeStamp: pressInput.timeStamp + elapsed,
                deltaTime: pressInput.deltaTime + elapsed,
            });
        } else if (input.phase === 'end') {
            this.manager.emit(`${this.options.event!}up`, input);
        }
    }
}
