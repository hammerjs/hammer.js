/**
 * A tap is recognized when the pointer is doing a small tap/click. Multiple taps are recognized if they occur
 * between the given interval and position. The delay option can be used to recognize multi-taps without firing
 * a single tap.
 *
 * The eventData from the emitted event contains the property `tapCount`, which contains the amount of
 * multi-taps being recognized.
 * @constructor
 * @extends Recognizer
 */
function TapRecognizer() {
    Recognizer.apply(this, arguments);

    // previous time and center,
    // used for tap counting
    this.pTime = false;
    this.pCenter = false;

    this._timer = null;
    this._input = null;
    this.count = 0;
}

inherit(TapRecognizer, Recognizer, {
    /**
     * @namespace
     * @memberof TapRecognizer
     */
    defaults: {
        event: 'tap',
        pointers: 1,
        taps: 1,
        interval: 300, // max time between the multi-tap taps
        time: 250, // max time of the pointer to be down (like finger on the screen)
        threshold: 9, // a minimal movement is ok, but keep it low
        posThreshold: 10 // a multi-tap can be a bit off the initial position
    },

    getTouchAction: function() {
        return [TOUCH_ACTION_MANIPULATION];
    },

    process: function(input) {
        var options = this.options;

        var validPointers = input.pointers.length === options.pointers &&
            (input.maxPointers == null || input.maxPointers === options.pointers);
        var validMovement = input.distance < options.threshold;
        var validTouchTime = input.deltaTime < options.time;

        // Trailing finger move/liftoff after a multi-pointer tap already matched
        if (options.pointers > 1 && (input.eventType & (INPUT_MOVE | INPUT_END)) &&
            input.pointers.length < options.pointers && input.maxPointers === options.pointers) {
            var dx = input.deltaX || 0;
            var dy = input.deltaY || 0;
            var validTrailingMove = validTouchTime && Math.sqrt((dx * dx) + (dy * dy)) < options.threshold;
            if (validTrailingMove) {
                return this.state === STATE_BEGAN ? STATE_BEGAN : STATE_FAILED;
            }
            this.reset();
            return STATE_FAILED;
        }

        this.reset(true);

        // we only allow little movement
        // and we've reached an end event, so a tap is possible
        if (input.eventType === INPUT_END && validMovement && validTouchTime && validPointers) {
            var validInterval = this.pTime ? (input.timeStamp - this.pTime < options.interval) : true;
            var validMultiTap = !this.pCenter || getDistance(this.pCenter, input.center) < options.posThreshold;

            this.pTime = input.timeStamp;
            this.pCenter = input.center;

            this.count = (validMultiTap && validInterval) ? this.count + 1 : 1;

            // if tap count matches we have recognized it,
            // else it has began recognizing...
            var tapCount = this.count % options.taps;
            if (tapCount === 0) {
                this._input = input;
                // no failing requirements, immediately trigger the tap event
                // or wait as long as the multitap interval to trigger
                if (!this.hasRequireFailures()) {
                    return STATE_RECOGNIZED;
                }
                this._timer = setTimeoutContext(function() {
                    this._timer = null;
                    if (!isRecognizerActive(this)) {
                        this.reset();
                        this.state = STATE_FAILED;
                        if (this.manager && this.manager.session.curRecognizer === this) {
                            this.manager.session.curRecognizer = null;
                        }
                        return;
                    }
                    this.state = STATE_RECOGNIZED;
                    this.tryEmit();
                }, options.interval, this);
                return STATE_BEGAN;
            }
        } else if (!validMovement || input.pointers.length > options.pointers ||
            (input.maxPointers != null && input.maxPointers > options.pointers) ||
            (input.eventType & (INPUT_END | INPUT_CANCEL))) {
            this.reset();
        }
        return STATE_FAILED;
    },

    reset: function(keepCount) {
        clearTimeout(this._timer);
        this._timer = null;
        this._input = null;
        if (!keepCount) {
            this.count = 0;
            this.pTime = false;
            this.pCenter = false;
        }
    },

    emit: function() {
        if (this.state == STATE_RECOGNIZED && this.manager &&
            this.manager.session.stopped !== FORCED_STOP && this._input) {
            var input = this._input;
            this._input = null;
            input.tapCount = this.count;
            this.manager.emit(this.options.event, input);
        }
    }
});
