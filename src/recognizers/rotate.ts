import { TOUCH_ACTION_NONE } from '../constants.ts';
import type { RecognizerEvent } from '../event.ts';
import type { PointerFrame } from '../pointer.ts';
import { AttrRecognizer } from './attribute.ts';
import type { AttrRecognizerOptions } from './attribute.ts';

/** Event payload emitted by `Rotate` (`rotate`, `rotatestart`, `rotatemove`, `rotateend`, `rotatecancel`). */
export interface RotateEvent extends RecognizerEvent {
    /** Continuous unwrapped two-pointer rotation in degrees (`deg`, clockwise positive, `0` at start). */
    readonly rotation: number;
}

export interface RotateOptions extends AttrRecognizerOptions {
    /** Base event name. @default 'rotate' */
    event?: string;
    /** Minimum rotation angle in degrees (`deg`) before recognition starts. @default 0 */
    threshold?: number;
    /** Required number of pointers (`0` matches any count). @default 2 */
    pointers?: number;
}

/**
 * Recognized when two or more pointers move in a circular motion.
 */
export class RotateRecognizer extends AttrRecognizer<RotateOptions> {
    static override defaults: RotateOptions = {
        event: 'rotate',
        threshold: 0,
        pointers: 2,
    };

    override getTouchAction(): string[] {
        return [TOUCH_ACTION_NONE];
    }

    override attrTest(input: PointerFrame): boolean {
        return super.attrTest(input) &&
            (this.state === 'began' || this.state === 'changed' || Math.abs(input.rotation) > this.options.threshold!);
    }

    override emit(input?: PointerFrame): void {
        if (!input) {
            return;
        }
        super.emit(input, undefined, { rotation: input.rotation });
    }
}
