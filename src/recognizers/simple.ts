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
    static override readonly defaults: Readonly<SimpleRecognizerOptions> = /* @__PURE__ */ Object.freeze({
        pointers: 1,
    });

    /** Minimum active pointer count required when `options.pointers` is `0`. */
    protected minPointers = 1;

    /** Return `true` when `frame` satisfies this recognizer's activation and continuation criteria. */
    protected test(frame: GestureFrame): boolean {
        const optionPointers = this.options.pointers;
        return optionPointers === 0
            ? frame.pointers.length >= this.minPointers
            : frame.pointers.length === optionPointers;
    }

    protected override process(frame: GestureFrame): RecognizerState {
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
            return (this.options.pointers === 0 && (frame.pointers.length - frame.changedPointers.length) >= this.minPointers)
                ? 'changed'
                : 'ended';
        }
        return isRecognized ? 'changed' : 'began';
    }
}
