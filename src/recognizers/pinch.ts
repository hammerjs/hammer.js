import type { RecognizerEvent } from '../recognizer_event.ts';
import type { GestureFrame } from '../gesture_session.ts';
import { SimpleRecognizer } from './simple.ts';
import type { SimpleRecognizerOptions } from './simple.ts';

/** Event payload emitted by `Pinch` (`pinch`, `pinchstart`, `pinchmove`, `pinchend`, `pinchcancel`, `pinchin`, `pinchout`). */
export interface PinchEvent extends RecognizerEvent {
    /** Cumulative scale factor relative to the initial two-pointer distance (`1` = unchanged, `> 1` = zoom out, `< 1` = zoom in). */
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
 * Recognized when two or more pointers move toward (zoom-in) or away from each other (zoom-out).
 */
export class Pinch extends SimpleRecognizer<PinchOptions> {
    static override defaults: PinchOptions = {
        event: 'pinch',
        threshold: 0,
        pointers: 2,
    };

    protected override _minPointers = 2;

    override getTouchAction(): string[] {
        return ['none'];
    }

    override test(frame: GestureFrame): boolean {
        return super.test(frame) &&
            (this.state === 'began' || this.state === 'changed' || Math.abs(frame.scale - 1) > this.options.threshold!);
    }

    override emit(frame: GestureFrame): void {
        let additionalEvent: string | undefined;
        if (frame.scale < 1) {
            additionalEvent = `${this.options.event!}in`;
        } else if (frame.scale > 1) {
            additionalEvent = `${this.options.event!}out`;
        }
        super.emit(frame, additionalEvent, { scale: frame.scale });
    }
}
