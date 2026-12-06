/** @typedef {RecognizerOptions & { pointers?: number }} AttrRecognizerOptions */

/**
 * This recognizer is just used as a base for the simple attribute recognizers.
 * @constructor
 * @extends Recognizer
 * @param {AttrRecognizerOptions} [options]
 */
function AttrRecognizer(options) {
    Recognizer.call(this, options);
}

inherit(AttrRecognizer, Recognizer, {
    /** @type {AttrRecognizerOptions} */
    defaults: {
        /**
         * @type {number}
         * @default 1
         */
        pointers: 1
    },

    _minPointers: 1,

    /**
     * Used to check if the recognizer receives valid input, like input.distance > 10.
     * @param {HammerInput} input
     * @returns {boolean}
     */
    attrTest: function(input) {
        var optionPointers = this.options.pointers;
        return optionPointers === 0
            ? input.pointers.length >= this._minPointers
            : input.pointers.length === optionPointers;
    },

    /**
     * Process the input and return the state for the recognizer
     * @param {HammerInput} input
     * @returns {RecognizerState}
     */
    process: function(input) {
        var state = this.state;
        var eventType = input.eventType;

        var isRecognized = state & STATE_BEGAN;
        var isValid = this.attrTest(input);

        // on invalid input, cancel if already recognized, otherwise fail
        if (!isValid) {
            return isRecognized ? STATE_CANCELLED : STATE_FAILED;
        }
        if (eventType & (INPUT_END | INPUT_CANCEL)) {
            if (!isRecognized) {
                return STATE_FAILED;
            }
            var remaining = input.pointers.length - input.changedPointers.length;
            if (this.options.pointers === 0 && remaining >= this._minPointers) {
                return STATE_BEGAN | STATE_CHANGED;
            }
            return (eventType & INPUT_CANCEL) ? STATE_CANCELLED : STATE_ENDED;
        }
        return isRecognized ? (STATE_BEGAN | STATE_CHANGED) : STATE_BEGAN;
    }
});
