import type { RecognizerEvent, RecognizerEventExtra } from '../recognizer_event.ts';
import type { GestureFrame } from '../gesture_session.ts';
import { SimpleRecognizer } from './simple.ts';
import type { SimpleRecognizerOptions } from './simple.ts';

/** Event payload emitted by `Rotate` (`rotate`, `rotatestart`, `rotatemove`, `rotateend`, `rotatecancel`). */
export interface RotateEvent extends RecognizerEvent {
    /** Continuous unwrapped two-pointer rotation in degrees (`deg`, clockwise positive, `0` at start). */
    readonly rotation: number;
}

export interface RotateOptions extends SimpleRecognizerOptions {
    /** Base event name. @default 'rotate' */
    event?: string;
    /** Minimum rotation angle in degrees (`deg`) before recognition starts. @default 0 */
    threshold?: number;
    /** Required number of pointers (`0` matches 2 or more pointers). @default 2 */
    pointers?: number;
}

/**
 * Recognized when two or more pointers move in a circular motion.
 */
export class Rotate extends SimpleRecognizer<RotateOptions> {
    static override readonly defaults: Readonly<RotateOptions> = /* @__PURE__ */ Object.freeze({
        event: 'rotate',
        threshold: 0,
        pointers: 2,
    });

    protected override minPointers = 2;

    override getTouchAction(): string[] {
        return ['none'];
    }

    protected override test(frame: GestureFrame): boolean {
        return super.test(frame) &&
            (this.state === 'began' || this.state === 'changed' || Math.abs(frame.rotation) > this.options.threshold!);
    }

    protected override emit(frame: GestureFrame, extra?: RecognizerEventExtra): void {
        super.emit(frame, extra ? { rotation: frame.rotation, ...extra } : { rotation: frame.rotation });
    }
}
