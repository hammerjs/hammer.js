import type { GestureFrame } from '../gesture_session.ts';
import { Recognizer } from '../recognizer.ts';
import type { RecognizerOptions, RecognizerState } from '../recognizer.ts';

export interface PressOptions extends RecognizerOptions<Press> {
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
 * Emits `press`, followed by `pressup` on release or `presscancel` if invalidated while active.
 */
export class Press extends Recognizer<Required<PressOptions>> {
    static override readonly defaults: Readonly<Required<Omit<PressOptions, 'enable'>>> = {
        event: 'press',
        pointers: 1,
        time: 251,
        threshold: 9,
    };

    private timer: ReturnType<typeof setTimeout> | null = null;
    private frame: GestureFrame | null = null;
    private startNow = 0;

    /** @internal */
    override isPending(): boolean {
        return this.timer !== null;
    }

    protected override process(frame: GestureFrame): RecognizerState {
        const { options } = this;
        const isRecognized = this.state === 'began';
        const validPointers = options.pointers === 0 || frame.pointers.length === options.pointers;
        const validMovement = frame.distance < options.threshold;
        const isPartialEnd = frame.phase === 'end' && options.pointers === 0 &&
            (frame.pointers.length - frame.changedPointers.length) > 0;

        if (
            !validMovement || !validPointers || frame.phase === 'cancel' ||
            (frame.phase === 'end' && !isPartialEnd && !isRecognized)
        ) {
            this.reset();
            return isRecognized ? 'cancelled' : 'failed';
        }
        if (frame.phase === 'end' && !isPartialEnd) {
            return 'ended';
        }
        if (isRecognized) {
            return 'began';
        }
        if (frame.phase === 'start' && this.timer === null) {
            const holdTime = options.time;
            if (holdTime <= 0) {
                return 'began';
            }
            this.frame = frame;
            this.startNow = performance.now();
            this.timer = setTimeout(() => {
                this.timer = null;
                this.completeAsync(this.frame!, 'began');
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
        this.frame = null;
        this.startNow = 0;
    }

    protected override emit(frame: GestureFrame): void {
        const event = this.options.event;
        if (this.state === 'began') {
            const elapsed = this.frame ? performance.now() - this.startNow : 0;
            this.frame = null;
            this.startNow = 0;
            if (event) {
                this.emitEvent(event, frame, elapsed ? {
                    timeStamp: frame.timeStamp + elapsed,
                    deltaTime: frame.deltaTime + elapsed,
                } : undefined);
            }
        } else if (event && this.state === 'ended') {
            this.emitEvent(`${event}up`, frame);
        } else if (event && this.state === 'cancelled') {
            this.emitEvent(`${event}cancel`, frame);
        }
    }
}
