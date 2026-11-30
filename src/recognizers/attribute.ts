import {
    INPUT_CANCEL,
    INPUT_END,
    STATE_BEGAN,
    STATE_CANCELLED,
    STATE_CHANGED,
    STATE_ENDED,
    STATE_FAILED,
} from '../constants.ts';
import { Recognizer } from '../recognizer.ts';
import type { AttrRecognizerOptions, HammerInput } from '../types.ts';

/**
 * Base class for attribute-driven continuous recognizers (`Pan`, `Pinch`, `Rotate`, `Swipe`).
 */
export class AttrRecognizer<TOptions extends AttrRecognizerOptions = AttrRecognizerOptions> extends Recognizer<TOptions> {
    static override defaults: AttrRecognizerOptions = {
        pointers: 1,
    };

    attrTest(input: HammerInput): boolean {
        const optionPointers = this.options.pointers;
        return optionPointers === 0 || input.pointers.length === optionPointers;
    }

    override process(input: HammerInput): number {
        const { state } = this;
        const { eventType } = input;

        const isRecognized = Boolean(state & (STATE_BEGAN | STATE_CHANGED));
        const isValid = this.attrTest(input);

        if (isRecognized && ((eventType & INPUT_CANCEL) || !isValid)) {
            return state | STATE_CANCELLED;
        } else if (eventType & INPUT_CANCEL) {
            return STATE_FAILED;
        } else if (isRecognized || isValid) {
            if (eventType & INPUT_END) {
                if (!isRecognized) {
                    return STATE_FAILED;
                }
                if (this.options.pointers === 0 && input.isFinal === false) {
                    return state | STATE_CHANGED;
                }
                return state | STATE_ENDED;
            } else if (!(state & STATE_BEGAN)) {
                return STATE_BEGAN;
            }
            return state | STATE_CHANGED;
        }
        return STATE_FAILED;
    }
}
