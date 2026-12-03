/**
 * Press
 * Recognized when the pointer is down for x ms without any movement.
 * @constructor
 * @extends Recognizer
 */
function PressRecognizer() {
    Recognizer.apply(this, arguments);

    this._timer = null;
    this._input = null;
}

inherit(PressRecognizer, Recognizer, {
    /**
     * @namespace
     * @memberof PressRecognizer
     */
    defaults: {
        event: 'press',
        pointers: 1,
        time: 251, // minimal time of the pointer to be pressed
        threshold: 9 // a minimal movement is ok, but keep it low
    },

    getTouchAction: function() {
        return [TOUCH_ACTION_AUTO];
    },

    process: function(input) {
        var options = this.options;
        var validPointers = options.pointers === 0 || input.pointers.length === options.pointers;
        var validMovement = input.distance < options.threshold;
        var isRecognized = this.state === STATE_BEGAN;
        var isPartialEnd = !!(input.eventType & INPUT_END) && options.pointers === 0 &&
            input.changedPointers && (input.pointers.length - input.changedPointers.length) > 0;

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
        if ((input.eventType & INPUT_START) && (!this._timer || input.isFirst !== false)) {
            this.reset();
            this._input = input;
            if (options.time <= 0) {
                return STATE_RECOGNIZED;
            }
            this._timer = setTimeoutContext(function() {
                this._timer = null;
                if (!isRecognizerActive(this)) {
                    this.reset();
                    this.state = STATE_FAILED;
                    return;
                }
                this.state = STATE_RECOGNIZED;
                this.tryEmit();
            }, options.time, this);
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

    reset: function() {
        clearTimeout(this._timer);
        this._timer = null;
        this._input = null;
    },

    emit: function(input) {
        if (this.state !== STATE_RECOGNIZED) {
            return;
        }

        if (this._input) {
            var pressInput = this._input;
            this._input = null;
            this.state = STATE_BEGAN;
            var cur = this.manager.session.curRecognizer;
            if (!cur || (cur.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED))) {
                this.manager.session.curRecognizer = this;
            }
            var elapsed = Math.max(0, now() - pressInput.timeStamp);
            pressInput.timeStamp += elapsed;
            pressInput.deltaTime += elapsed;
            this.manager.emit(this.options.event, pressInput);
        } else if (input && (input.eventType & INPUT_END)) {
            this.manager.emit(this.options.event + 'up', input);
        }
    }
});
