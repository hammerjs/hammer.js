import { TOUCH_ACTION_NONE } from '../constants.ts';
import type { RecognizerEvent } from '../event.ts';
import type { PointerFrame } from '../pointer.ts';
import { AttrRecognizer } from './attribute.ts';
import type { AttrRecognizerOptions } from './attribute.ts';

/** Event payload emitted by `Pinch` (`pinch`, `pinchstart`, `pinchmove`, `pinchend`, `pinchcancel`, `pinchin`, `pinchout`). */
export interface PinchEvent extends RecognizerEvent {
    /** Cumulative scale factor relative to the initial two-pointer distance (`1` = unchanged, `> 1` = zoom out, `< 1` = zoom in). */
    readonly scale: number;
}

export interface PinchOptions extends AttrRecognizerOptions {
    /** Base event name. @default 'pinch' */
    event?: string;
    /** Minimum scale delta from `1` (`Math.abs(scale - 1)`) before recognition starts. @default 0 */
    threshold?: number;
    /** Required number of pointers (`0` matches any count). @default 2 */
    pointers?: number;
}

/**
 * Recognized when two or more pointers move toward (zoom-in) or away from each other (zoom-out).
 */
export class PinchRecognizer extends AttrRecognizer<PinchOptions> {
    static override defaults: PinchOptions = {
        event: 'pinch',
        threshold: 0,
        pointers: 2,
    };

    override getTouchAction(): string[] {
        return [TOUCH_ACTION_NONE];
    }

    override attrTest(input: PointerFrame): boolean {
        return super.attrTest(input) &&
            (this.state === 'began' || this.state === 'changed' || Math.abs(input.scale - 1) > this.options.threshold!);
    }

    override emit(input?: PointerFrame): void {
        if (!input) {
            return;
        }
        let additionalEvent: string | undefined;
        if (input.scale < 1) {
            additionalEvent = `${this.options.event!}in`;
        } else if (input.scale > 1) {
            additionalEvent = `${this.options.event!}out`;
        }
        super.emit(input, additionalEvent, { scale: input.scale });
    }
}
