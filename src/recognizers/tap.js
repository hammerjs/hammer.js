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
    this._pTime = null;
    this._pCenter = false;

    this._timer = null;
    this._input = null;
    this._count = 0;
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
        return [this.options.pointers > 1 ? TOUCH_ACTION_NONE : TOUCH_ACTION_MANIPULATION];
    },

    process: function(input) {
        var options = this.options;
        var reqPointers = options.pointers;

        var validPointers = reqPointers === 0
            ? input.isFinal
            : (input.pointers.length === reqPointers && input.maxPointers === reqPointers);
        var validMovement = input.distance < options.threshold;
        var validTouchTime = input.deltaTime < options.time;

        // Trailing finger move/liftoff after a multi-pointer tap already matched
        if (reqPointers > 1 && (input.eventType & (INPUT_MOVE | INPUT_END)) &&
            input.pointers.length < reqPointers && input.maxPointers === reqPointers) {
            if (validTouchTime && validMovement) {
                return this.state === STATE_BEGAN ? STATE_BEGAN : STATE_FAILED;
            }
            this.reset();
            return STATE_FAILED;
        }

        this.reset(true);

        // we only allow little movement
        // and we've reached an end event, so a tap is possible
        if (input.eventType === INPUT_END && validMovement && validTouchTime && validPointers) {
            var validInterval = this._pTime === null || (input.timeStamp - this._pTime) < options.interval;
            var validMultiTap = !this._pCenter || getDistance(this._pCenter, input.center) < options.posThreshold;

            this._pTime = input.timeStamp;
            this._pCenter = input.center;

            this._count = (validMultiTap && validInterval) ? this._count + 1 : 1;

            // if tap count matches we have recognized it,
            // else it has began recognizing...
            var tapCount = this._count % options.taps;
            if (tapCount === 0) {
                this._input = input;
                // no failing requirements, immediately trigger the tap event
                // or wait as long as the multitap interval to trigger
                if (!this.hasRequireFailures()) {
                    return STATE_RECOGNIZED;
                }
                if (!this.canEmit()) {
                    this.reset();
                    return STATE_FAILED;
                }
                this._timer = setTimeoutContext(function() {
                    this._timer = null;
                    if (!isRecognizerActive(this)) {
                        this.reset();
                        this.state = STATE_FAILED;
                        releaseRecognizer(this.manager, this);
                        return;
                    }
                    this.state = STATE_RECOGNIZED;
                    this.tryEmit();
                    if (this.manager && !this.manager.session._stopped && this.state === STATE_RECOGNIZED) {
                        claimRecognizer(this.manager, this);
                    }
                }, options.interval, this);
                return STATE_BEGAN;
            }
        } else if (!validMovement ||
            (reqPointers > 0 && input.maxPointers > reqPointers) ||
            ((input.eventType & INPUT_END) && (reqPointers > 0 || validPointers || !validTouchTime)) ||
            (input.eventType & INPUT_CANCEL)) {
            this.reset();
        }
        return STATE_FAILED;
    },

    reset: function(keepCount) {
        clearTimeout(this._timer);
        this._timer = null;
        this._input = null;
        if (!keepCount) {
            this._count = 0;
            this._pTime = null;
            this._pCenter = false;
        }
    },

    emit: function() {
        if (this.state == STATE_RECOGNIZED) {
            var input = this._input;
            this._input = null;
            input.tapCount = this._count;
            this.manager.emit(this.options.event, input);
        }
    }
});
