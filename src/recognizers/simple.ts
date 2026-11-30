import type { GestureFrame } from '../gesture_session.ts';
import { Recognizer } from '../recognizer.ts';
import type { RecognizerOptions, RecognizerState } from '../recognizer.ts';

export interface SimpleRecognizerOptions extends RecognizerOptions {
    /** Required number of active pointers (`0` matches any number of pointers). @default 1 */
    pointers?: number;
}

/**
 * Base class for attribute-driven continuous recognizers (`Pan`, `Pinch`, `Rotate`).
 */
export class SimpleRecognizer<TOptions extends SimpleRecognizerOptions = SimpleRecognizerOptions> extends Recognizer<TOptions> {
    static override defaults: SimpleRecognizerOptions = {
        pointers: 1,
    };

    protected _minPointers = 1;

    test(frame: GestureFrame): boolean {
        const optionPointers = this.options.pointers;
        return optionPointers === 0
            ? frame.pointers.length >= this._minPointers
            : frame.pointers.length === optionPointers;
    }

    override process(frame: GestureFrame): RecognizerState {
        const { state } = this;
        const { phase } = frame;

        const isRecognized = state === 'began' || state === 'changed';
        const isValid = this.test(frame);

        if (phase === 'cancel' || !isValid) {
            return isRecognized ? 'cancelled' : 'failed';
        }
        if (phase === 'end') {
            if (!isRecognized) {
                return 'failed';
            }
            return (this.options.pointers === 0 && (frame.pointers.length - frame.changedPointers.length) >= this._minPointers)
                ? 'changed'
                : 'ended';
        }
        return isRecognized ? 'changed' : 'began';
    }
}
