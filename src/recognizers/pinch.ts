import type { RecognizerEvent, RecognizerEventExtra } from '../recognizer_event.ts';
import type { GestureFrame } from '../gesture_session.ts';
import { SimpleRecognizer } from './simple.ts';
import type { SimpleRecognizerOptions } from './simple.ts';

/** Event payload emitted by `Pinch` (`pinch`, `pinchstart`, `pinchmove`, `pinchend`, `pinchcancel`). */
export interface PinchEvent extends RecognizerEvent {
    /** Cumulative scale factor relative to the initial two-pointer distance (`1` = unchanged, `> 1` = spread / zoom in, `< 1` = pinch / zoom out). */
    readonly scale: number;
}

export interface PinchOptions extends SimpleRecognizerOptions {
    /** Base event name. @default 'pinch' */
    event?: string;
    /** Minimum scale delta from `1` (`Math.abs(scale - 1)`) before recognition starts. @default 0 */
    threshold?: number;
    /** Required number of pointers (`0` matches 2 or more pointers). @default 2 */
    pointers?: number;
}

/**
 * Recognized when two or more pointers move toward (pinch / zoom out) or away from each other (spread / zoom in).
 */
export class Pinch extends SimpleRecognizer<PinchOptions> {
    static override readonly defaults: Readonly<PinchOptions> = /* @__PURE__ */ Object.freeze({
        event: 'pinch',
        threshold: 0,
        pointers: 2,
    });

    protected override minPointers = 2;

    override getTouchAction(): string[] {
        return ['none'];
    }

    protected override test(frame: GestureFrame): boolean {
        return super.test(frame) &&
            (this.state === 'began' || this.state === 'changed' || Math.abs(frame.scale - 1) > this.options.threshold!);
    }

    protected override emit(frame: GestureFrame, extra?: RecognizerEventExtra): void {
        super.emit(frame, extra ? { scale: frame.scale, ...extra } : { scale: frame.scale });
    }
}
