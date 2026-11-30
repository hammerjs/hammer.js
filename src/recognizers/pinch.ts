import { STATE_BEGAN, TOUCH_ACTION_NONE } from '../constants.ts';
import type { PointerFrame, PinchOptions } from '../types.ts';
import { AttrRecognizer } from './attribute.ts';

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
            (Math.abs(input.scale - 1) > this.options.threshold! || Boolean(this.state & STATE_BEGAN));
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
