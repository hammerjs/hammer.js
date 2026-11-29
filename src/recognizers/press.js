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
    this._recognized = false;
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
        var validPointers = input.pointers.length === options.pointers;
        var validMovement = input.distance < options.threshold;

        if (!validMovement || !validPointers || (input.eventType & INPUT_CANCEL) ||
            (input.eventType & INPUT_END && !this._recognized)) {
            this.reset();
        } else if (input.eventType & INPUT_START) {
            this.reset();
            this._input = input;
            if (options.time <= 0) {
                return STATE_RECOGNIZED;
            }
            this._timer = setTimeoutContext(function() {
                if (!isRecognizerActive(this)) {
                    this.reset();
                    return;
                }
                this.state = STATE_RECOGNIZED;
                this.tryEmit();
            }, options.time, this);
        } else if (input.eventType & INPUT_END) {
            this.reset();
            return STATE_RECOGNIZED;
        } else if (this._recognized) {
            return STATE_BEGAN;
        } else {
            this._input = input;
        }
        return STATE_FAILED;
    },

    reset: function() {
        clearTimeout(this._timer);
        this._recognized = false;
        this._input = null;
    },

    emit: function(input) {
        if (this.state !== STATE_RECOGNIZED || !this.manager ||
            this.manager.session.stopped === FORCED_STOP) {
            return;
        }

        if (input && (input.eventType & INPUT_END)) {
            this.manager.emit(this.options.event + 'up', input);
        } else if (this._input) {
            var pressInput = this._input;
            this._input = null;
            this._recognized = true;
            this.state = STATE_BEGAN;
            var cur = this.manager.session.curRecognizer;
            if (!cur || (cur.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED))) {
                this.manager.session.curRecognizer = this;
            }
            var prevTimeStamp = pressInput.timeStamp;
            pressInput.timeStamp = now();
            if (typeof prevTimeStamp === 'number' && typeof pressInput.deltaTime === 'number') {
                pressInput.deltaTime += pressInput.timeStamp - prevTimeStamp;
            }
            this.manager.emit(this.options.event, pressInput);
        }
    }
});
