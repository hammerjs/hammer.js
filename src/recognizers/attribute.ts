import type { PointerFrame } from '../pointer.ts';
import { Recognizer } from '../recognizer.ts';
import type { RecognizerOptions, RecognizerState } from '../recognizer.ts';

export interface AttrRecognizerOptions extends RecognizerOptions {
    /** Required number of active pointers (`0` matches any number of pointers). @default 1 */
    pointers?: number;
}

/**
 * Base class for attribute-driven continuous recognizers (`Pan`, `Pinch`, `Rotate`).
 */
export class AttrRecognizer<TOptions extends AttrRecognizerOptions = AttrRecognizerOptions> extends Recognizer<TOptions> {
    static override defaults: AttrRecognizerOptions = {
        pointers: 1,
    };

    /** @internal */
    protected _minPointers = 1;

    /** @internal */
    private _hasValidPointers(input: PointerFrame): boolean {
        const optionPointers = this.options.pointers;
        return optionPointers === 0
            ? input.pointers.length >= this._minPointers
            : input.pointers.length === optionPointers;
    }

    attrTest(input: PointerFrame): boolean {
        return this._hasValidPointers(input);
    }

    override process(input: PointerFrame): RecognizerState {
        const { state } = this;
        const { phase } = input;

        const isRecognized = state === 'began' || state === 'changed';
        const isValid = isRecognized ? this._hasValidPointers(input) : this.attrTest(input);

        if (phase === 'cancel' || !isValid) {
            return isRecognized ? 'cancelled' : 'failed';
        }
        if (phase === 'end') {
            if (!isRecognized) {
                return 'failed';
            }
            return (this.options.pointers === 0 && (input.pointers.length - input.changedPointers.length) >= this._minPointers)
                ? 'changed'
                : 'ended';
        }
        return isRecognized ? 'changed' : 'began';
    }
}
