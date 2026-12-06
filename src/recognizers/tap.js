/**
 * A tap is ecognized when the pointer is doing a small tap/click. Multiple taps are recognized if they occur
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
    this._moved = false;
    this._matched = false;
}

inherit(TapRecognizer, Recognizer, {
    /**
     * @namespace
     * @memberof PinchRecognizer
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
        var reqPointers = options.pointers;

        if (input.isFirst || (input.eventType === INPUT_START &&
            (!input.changedPointers || input.pointers.length === input.changedPointers.length))) {
            this._moved = false;
            this._matched = false;
        }

        var maxDist = (this.manager && this.manager.session.maxDistance) || 0;
        var validPointers = reqPointers === 0
            ? !!input.isFinal
            : (input.pointers.length === reqPointers && (input.maxPointers === undefined || input.maxPointers === reqPointers));
        var validMovement = input.distance < options.threshold && maxDist < options.threshold;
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

        this.reset();

        if ((input.eventType & INPUT_START) && (this.count === 0)) {
            return this.failTimeout();
        }

        // we only allow little movement
        // and we've reached an end event, so a tap is possible
        if (validMovement && validTouchTime && validPointers && !this._moved && !this._matched) {
            if (input.eventType != INPUT_END) {
                return this.failTimeout();
            }

            var elapsed = this.pTime !== false ? (input.timeStamp - this.pTime) : 0;
            var validInterval = this.pTime === false || (elapsed >= 0 && elapsed < options.interval);
            var validMultiTap = !this.pCenter || getDistance(this.pCenter, input.center) < options.posThreshold;

            this.pTime = input.timeStamp;
            this.pCenter = input.center ? {x: input.center.x, y: input.center.y} : false;
            if (reqPointers > 1 && !input.isFinal) {
                this._matched = true;
            }

            if (!validMultiTap || !validInterval) {
                this.count = 1;
            } else {
                this.count += 1;
            }

            this._input = cloneInputData(input);

            // if tap count matches we have recognized it,
            // else it has began recognizing...
            var tapCount = this.count % options.taps;
            if (tapCount === 0) {
                // no failing requirements, immediately trigger the tap event
                // or wait as long as the multitap interval to trigger
                if (!this.hasRequireFailures()) {
                    return STATE_RECOGNIZED;
                } else {
                    scheduleRecognize(this, options.interval);
                    return STATE_BEGAN;
                }
            }
        } else if (!validMovement) {
            this._moved = true;
        }
        return STATE_FAILED;
    },

    failTimeout: function() {
        var expectedManager = this.manager;
        var expectedSession = expectedManager && expectedManager.session;
        this._timer = setTimeoutContext(function() {
            this._timer = null;
            if (!expectedManager || isSamePendingSession(this, expectedManager, expectedSession)) {
                this.state = STATE_FAILED;
            }
        }, this.options.interval, this);
        return STATE_FAILED;
    },

    reset: function() {
        clearTimeout(this._timer);
        this._timer = null;
        this._input = null;
    },

    emit: function() {
        if (this.state == STATE_RECOGNIZED && this.manager && this._input) {
            this._input.tapCount = this.count;
            this.manager.emit(this.options.event, this._input);
        }
    }
});
