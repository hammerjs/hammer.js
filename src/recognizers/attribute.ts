import {
    INPUT_CANCEL,
    INPUT_END,
    STATE_BEGAN,
    STATE_CANCELLED,
    STATE_CHANGED,
    STATE_ENDED,
    STATE_FAILED,
} from '../constants.ts';
import type { PointerFrame } from '../pointer.ts';
import { Recognizer } from '../recognizer.ts';
import type { RecognizerOptions } from '../recognizer.ts';

export interface AttrRecognizerOptions extends RecognizerOptions {
    /** Required number of active pointers (`0` matches any number of pointers). @default 1 */
    pointers?: number;
}

/**
 * Base class for attribute-driven continuous recognizers (`Pan`, `Pinch`, `Rotate`, `Swipe`).
 */
export class AttrRecognizer<TOptions extends AttrRecognizerOptions = AttrRecognizerOptions> extends Recognizer<TOptions> {
    static override defaults: AttrRecognizerOptions = {
        pointers: 1,
    };

    attrTest(input: PointerFrame): boolean {
        const optionPointers = this.options.pointers;
        return optionPointers === 0 || input.pointers.length === optionPointers;
    }

    override process(input: PointerFrame): number {
        const { state } = this;
        const { eventType } = input;

        const isRecognized = Boolean(state & (STATE_BEGAN | STATE_CHANGED));
        const isValid = this.attrTest(input);

        if ((eventType & INPUT_CANCEL) || !isValid) {
            return isRecognized ? (state | STATE_CANCELLED) : STATE_FAILED;
        }
        if (eventType & INPUT_END) {
            if (!isRecognized) {
                return STATE_FAILED;
            }
            return (this.options.pointers === 0 && input.pointers.length > input.changedPointers.length)
                ? (state | STATE_CHANGED)
                : (state | STATE_ENDED);
        }
        return (state & STATE_BEGAN) ? (state | STATE_CHANGED) : STATE_BEGAN;
    }
}
