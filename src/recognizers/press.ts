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

    private timer: ReturnType<typeof setTimeout> | null = null;
    private frame: GestureFrame | null = null;
    private recognized = false;
    private startNow = 0;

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
            (frame.phase === 'end' && !isPartialEnd && !this.recognized)
        ) {
            const wasRecognized = this.recognized;
            this.reset();
            return wasRecognized ? 'cancelled' : 'failed';
        }
        if (frame.phase === 'end' && !isPartialEnd) {
            this.reset();
            return 'recognized';
        }
        if (this.recognized) {
            return 'pending';
        }
        if (frame.phase === 'start' && this.timer === null) {
            const holdTime = options.time!;
            this.frame = frame;
            this.startNow = performance.now();
            if (holdTime <= 0) {
                return 'recognized';
            }
            this.timer = setTimeout(() => {
                this.timer = null;
                if (this.frame) {
                    this.completeAsync(this.frame);
                }
            }, holdTime);
            return 'possible';
        }
        if (this.timer !== null) {
            if (!isPartialEnd) {
                this.frame = frame;
                this.startNow = performance.now();
            }
            return 'possible';
        }
        return 'failed';
    }

    override reset(): void {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
        this.recognized = false;
        this.frame = null;
        this.startNow = 0;
    }

    /** @internal */
    override isActive(): boolean {
        return this.recognized;
    }

    override emit(frame: GestureFrame): void {
        if (this.state !== 'recognized' || !this.manager || this.isStopped()) {
            return;
        }

        const event = this.options.event;
        if (this.frame) {
            const pressFrame = this.frame;
            const elapsed = Math.max(0, performance.now() - this.startNow);
            this.frame = null;
            this.recognized = true;
            this.state = 'pending';
            this.claim();
            if (event) {
                this.emitEvent(event, pressFrame, {
                    timeStamp: pressFrame.timeStamp + elapsed,
                    deltaTime: pressFrame.deltaTime + elapsed,
                });
            }
        } else if (frame.phase === 'end' && event) {
            this.emitEvent(`${event}up`, frame);
        }
    }
}
