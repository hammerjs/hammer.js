/** @typedef {RecognizerOptions & { pointers?: number, time?: number, threshold?: number }} PressOptions */

/**
 * Press
 * Recognized when the pointer is down for x ms without any movement.
 * @constructor
 * @extends Recognizer
 * @param {PressOptions} [options]
 */
function PressRecognizer(options) {
    Recognizer.call(this, options);

    /** @type {number|null} */
    this._timer = null;
    /** @type {HammerInput|null} */
    this._input = null;
}

inherit(PressRecognizer, Recognizer, {
    _pure: true,
    /** @type {PressOptions} */
    defaults: {
        event: 'press',
        pointers: 1,
        time: 251, // minimal time of the pointer to be pressed
        threshold: 9 // a minimal movement is ok, but keep it low
    },

    /**
     * return preferred touch-action for press recognition
     * @returns {TouchActionValue[]}
     */
    getTouchAction: function() {
        return [TOUCH_ACTION_AUTO];
    },

    /**
     * evaluate input movement, pointer count, and hold timer for press recognition
     * @this {Recognizer}
     * @param {HammerInput} input
     * @returns {RecognizerState}
     */
    process: function(input) {
        var options = this.options;
        var validPointers = options.pointers === 0 || input.pointers.length === options.pointers;
        var validMovement = input.distance < options.threshold;
        var isRecognized = this.state === STATE_BEGAN;
        var isPartialEnd = !!(input.eventType & INPUT_END) && options.pointers === 0 && !input.isFinal;

        if (!validMovement || !validPointers || (input.eventType & INPUT_CANCEL) ||
            (input.eventType & INPUT_END && !isPartialEnd && !isRecognized)) {
            this.reset();
            return isRecognized ? STATE_CANCELLED : STATE_FAILED;
        }
        if (input.eventType & INPUT_END && !isPartialEnd) {
            return STATE_RECOGNIZED;
        }
        if (isRecognized) {
            return STATE_BEGAN;
        }
        if ((input.eventType & INPUT_START) && (!this._timer || input.isFirst)) {
            this.reset();
            this._input = input;
            if (options.time <= 0) {
                return STATE_RECOGNIZED;
            }
            scheduleRecognize(this, options.time);
            return STATE_POSSIBLE;
        }
        if (this._timer) {
            if (!isPartialEnd) {
                this._input = input;
            }
            return STATE_POSSIBLE;
        }
        return STATE_FAILED;
    },

    /**
     * cancel any pending hold timer and clear buffered input
     */
    reset: function() {
        clearTimeout(this._timer);
        this._timer = null;
        this._input = null;
    },

    /**
     * emit `press` when the hold timer fires, or `pressup` when the pointer lifts
     * @param {HammerInput} [input]
     */
    emit: function(input) {
        if (this.state !== STATE_RECOGNIZED || !this.manager) {
            return;
        }

        if (this._input) {
            var pressInput = cloneInputData(this._input);
            this._input = null;
            this.state = STATE_BEGAN;
            var elapsed = Math.max(0, Date.now() - pressInput.timeStamp);
            pressInput.timeStamp += elapsed;
            pressInput.deltaTime += elapsed;
            this.manager.emit(this.options.event, pressInput);
        } else if (input && (input.eventType & INPUT_END)) {
            this.manager.emit(this.options.event + 'up', input);
        }
    }
});
