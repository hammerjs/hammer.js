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
    this._failed = false;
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
        var maxDist = (this.manager && this.manager.session.maxDistance) || 0;
        var validMovement = input.distance < options.threshold && maxDist < options.threshold;
        var validTime = input.deltaTime > options.time;

        // we only allow little movement
        // and we've reached an end event, so a tap is possible
        if (!validMovement || !validPointers || (input.eventType & INPUT_CANCEL)) {
            this._failed = true;
            this.reset();
        } else if (input.eventType & INPUT_END && !validTime) {
            this.reset();
        } else if (input.eventType & INPUT_START) {
            this._failed = false;
            this.reset();
            this._input = cloneInputData(input);
            scheduleRecognize(this, options.time);
        } else if (input.eventType & INPUT_END) {
            var wasFailed = this._failed;
            this._failed = false;
            this.reset();
            if (!wasFailed) {
                return STATE_RECOGNIZED;
            }
        } else if (!this._failed) {
            this._input = cloneInputData(input);
        }
        return STATE_FAILED;
    },

    reset: function() {
        clearTimeout(this._timer);
        this._timer = null;
        this._input = null;
    },

    emit: function(input) {
        if (this.state !== STATE_RECOGNIZED || !this.manager) {
            return;
        }

        if (input && (input.eventType & INPUT_END)) {
            this.manager.emit(this.options.event + 'up', input);
        } else if (this._input) {
            this._input.timeStamp = now();
            this.manager.emit(this.options.event, this._input);
        }
    }
});
