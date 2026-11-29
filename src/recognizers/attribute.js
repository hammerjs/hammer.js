/**
 * This recognizer is just used as a base for the simple attribute recognizers.
 * @extends Recognizer
 */
class AttrRecognizer extends Recognizer {
    /**
     * Used to check if it the recognizer receives valid input, like input.distance > 10.
     * @param {Object} input
     * @returns {Boolean} recognized
     */
    attrTest(input) {
        const optionPointers = this.options.pointers;
        return optionPointers === 0 || input.pointers.length === optionPointers;
    }

    /**
     * Process the input and return the state for the recognizer
     * @param {Object} input
     * @returns {*} State
     */
    process(input) {
        const {state} = this;
        const {eventType} = input;

        const isRecognized = state & (STATE_BEGAN | STATE_CHANGED);
        const isValid = this.attrTest(input);

        // on cancel input and we've recognized before, return STATE_CANCELLED
        if (isRecognized && (eventType & INPUT_CANCEL || !isValid)) {
            return state | STATE_CANCELLED;
        } else if (eventType & INPUT_CANCEL) {
            return STATE_FAILED;
        } else if (isRecognized || isValid) {
            if (eventType & INPUT_END) {
                return isRecognized ? (state | STATE_ENDED) : STATE_FAILED;
            } else if (!(state & STATE_BEGAN)) {
                return STATE_BEGAN;
            }
            return state | STATE_CHANGED;
        }
        return STATE_FAILED;
    }
}

/**
 * @namespace
 * @memberof AttrRecognizer
 */
AttrRecognizer.prototype.defaults = {
    /**
     * @type {Number}
     * @default 1
     */
    pointers: 1
};
