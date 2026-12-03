/**
 * This recognizer is just used as a base for the simple attribute recognizers.
 * @constructor
 * @extends Recognizer
 */
function AttrRecognizer() {
    Recognizer.apply(this, arguments);
}

inherit(AttrRecognizer, Recognizer, {
    /**
     * @namespace
     * @memberof AttrRecognizer
     */
    defaults: {
        /**
         * @type {Number}
         * @default 1
         */
        pointers: 1
    },

    _minPointers: 1,

    /**
     * Used to check if it the recognizer receives valid input, like input.distance > 10.
     * @memberof AttrRecognizer
     * @param {Object} input
     * @returns {Boolean} recognized
     */
    attrTest: function(input) {
        var optionPointers = this.options.pointers;
        return optionPointers === 0
            ? input.pointers.length >= this._minPointers
            : input.pointers.length === optionPointers;
    },

    /**
     * Process the input and return the state for the recognizer
     * @memberof AttrRecognizer
     * @param {Object} input
     * @returns {*} State
     */
    process: function(input) {
        var state = this.state;
        var eventType = input.eventType;

        var isRecognized = state & STATE_BEGAN;
        var isValid = this.attrTest(input);

        // on cancel or invalid input, cancel if already recognized, otherwise fail
        if (eventType & INPUT_CANCEL || !isValid) {
            return isRecognized ? STATE_CANCELLED : STATE_FAILED;
        }
        if (eventType & INPUT_END) {
            if (!isRecognized) {
                return STATE_FAILED;
            }
            var remaining = input.changedPointers
                ? (input.pointers.length - input.changedPointers.length)
                : 0;
            return (this.options.pointers === 0 && remaining >= this._minPointers)
                ? (STATE_BEGAN | STATE_CHANGED)
                : STATE_ENDED;
        }
        return isRecognized ? (STATE_BEGAN | STATE_CHANGED) : STATE_BEGAN;
    }
});
