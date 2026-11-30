import { STATE_BEGAN, TOUCH_ACTION_NONE } from '../constants.ts';
import type { PointerFrame, RotateOptions } from '../types.ts';
import { AttrRecognizer } from './attribute.ts';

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
            (Math.abs(input.rotation) > this.options.threshold! || Boolean(this.state & STATE_BEGAN));
    }

    override emit(input?: PointerFrame): void {
        if (!input) {
            return;
        }
        super.emit(input, undefined, { rotation: input.rotation });
    }
}
