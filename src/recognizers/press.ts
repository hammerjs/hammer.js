import type { GestureFrame } from '../gesture_session.ts';
import type { RecognizerEventExtra } from '../recognizer_event.ts';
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
    static override readonly defaults: Readonly<PressOptions> = /* @__PURE__ */ Object.freeze({
        event: 'press',
        pointers: 1,
        time: 251,
        threshold: 9,
    });

    private timer: ReturnType<typeof setTimeout> | null = null;
    private frame: GestureFrame | null = null;
    private startNow = 0;

    protected override process(frame: GestureFrame): RecognizerState {
        const { options } = this;
        const isRecognized = this.state === 'began';
        const validPointers = options.pointers === 0
            ? frame.pointers.length > 0
            : frame.pointers.length === options.pointers;
        const validMovement = frame.distance < options.threshold!;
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
            this.reset();
            return 'ended';
        }
        if (isRecognized) {
            return 'began';
        }
        if (frame.phase === 'start' && this.timer === null) {
            const holdTime = options.time!;
            this.frame = frame;
            this.startNow = performance.now();
            if (holdTime <= 0) {
                return 'began';
            }
            this.timer = setTimeout(() => {
                this.timer = null;
                if (this.frame) {
                    this.completeAsync(this.frame, 'began');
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
        this.frame = null;
        this.startNow = 0;
    }

    protected override emit(frame: GestureFrame, extra?: RecognizerEventExtra): void {
        if (!this.manager || this.isStopped()) {
            return;
        }

        const event = this.options.event;
        if (this.state === 'began') {
            const pressFrame = this.frame ?? frame;
            const elapsed = this.frame ? Math.max(0, performance.now() - this.startNow) : 0;
            this.frame = null;
            if (event) {
                const timing = {
                    timeStamp: pressFrame.timeStamp + elapsed,
                    deltaTime: pressFrame.deltaTime + elapsed,
                };
                this.emitEvent(event, pressFrame, extra ? { ...timing, ...extra } : timing);
            }
        } else if (this.state === 'ended' && event) {
            this.emitEvent(`${event}up`, frame, extra);
        }
    }
}
