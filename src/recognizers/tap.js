/**
 * @typedef {RecognizerOptions & {
 *   pointers?: number, taps?: number, interval?: number, time?: number,
 *   threshold?: number, posThreshold?: number
 * }} TapOptions
 */

/**
 * A tap is recognized when the pointer is doing a small tap/click. Multiple taps are recognized if they occur
 * within the given interval and position. Use `requireFailure()` on a single-tap recognizer to wait for a
 * multi-tap recognizer before firing a single tap.
 *
 * The eventData from the emitted event contains the property `tapCount`, which contains the amount of
 * multi-taps being recognized.
 * @constructor
 * @extends Recognizer
 * @param {TapOptions} [options]
 */
function TapRecognizer(options) {
    Recognizer.call(this, options);

    // previous time and center,
    // used for tap counting
    /** @type {number|null} */
    this.pTime = null;
    /** @type {Point|false} */
    this.pCenter = false;
    /** @type {PointerType|null} */
    this.pPointerType = null;

    /** @type {number|null} */
    this._timer = null;
    /** @type {HammerInput|null} */
    this._input = null;
    this._moved = false;
    this._matched = false;
    this.count = 0;
}

inherit(TapRecognizer, Recognizer, {
    _pure: true,
    /** @type {TapOptions} */
    defaults: {
        event: 'tap',
        pointers: 1,
        taps: 1,
        interval: 300, // max time between the multi-tap taps
        time: 250, // max time of the pointer to be down (like finger on the screen)
        threshold: 9, // a minimal movement is ok, but keep it low
        posThreshold: 10 // a multi-tap can be a bit off the initial position
    },

    /**
     * return preferred touch-action (`none` for multi-pointer taps, `manipulation` otherwise)
     * @returns {TouchActionValue[]}
     */
    getTouchAction: function() {
        return [this.options.pointers > 1 ? TOUCH_ACTION_NONE : TOUCH_ACTION_MANIPULATION];
    },

    /**
     * evaluate input timing, movement, and multi-tap counting for tap recognition
     * @this {Recognizer & { pTime: number|null, pCenter: Point|false, pPointerType: PointerType|null, count: number, _moved: boolean, _matched: boolean }}
     * @param {HammerInput} input
     * @returns {RecognizerState}
     */
    process: function(input) {
        var options = this.options;
        var reqPointers = options.pointers;

        if (input.isFirst) {
            this._moved = false;
            this._matched = false;
        }

        var maxDist = (this.manager && this.manager.session.maxDistance) || 0;
        var validPointers = reqPointers === 0
            ? input.isFinal
            : (input.pointers.length === reqPointers && input.maxPointers === reqPointers);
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

        this.reset(true);

        // we only allow little movement
        // and we've reached an end event, so a tap is possible
        if (input.eventType === INPUT_END && !this._moved && !this._matched && validMovement && validTouchTime && validPointers) {
            var elapsed = this.pTime !== null ? (input.timeStamp - this.pTime) : 0;
            var validInterval = this.pTime === null || (elapsed >= 0 && elapsed < options.interval);
            var validMultiTap = !this.pCenter || getDistance(this.pCenter, input.center) < options.posThreshold;
            var validPointerType = !this.pPointerType || this.pPointerType === input.pointerType;

            this.pTime = input.timeStamp;
            this.pCenter = {x: input.center.x, y: input.center.y};
            this.pPointerType = input.pointerType || null;
            if (reqPointers > 1 && !input.isFinal) {
                this._matched = true;
            }

            this.count = (validMultiTap && validInterval && validPointerType) ? this.count + 1 : 1;

            // if tap count matches we have recognized it; otherwise fail until the remaining taps arrive
            var tapCount = this.count % options.taps;
            if (tapCount === 0) {
                this._input = cloneInputData(input);
                // no failing requirements, immediately trigger the tap event
                // or wait as long as the multitap interval to trigger
                if (!this.hasRequireFailures()) {
                    return STATE_RECOGNIZED;
                }
                if (!canDeferTap(this)) {
                    this.reset();
                    return STATE_FAILED;
                }
                scheduleRecognize(this, options.interval);
                return STATE_BEGAN;
            }
        } else if (!validMovement ||
            (reqPointers > 0 && input.maxPointers > reqPointers) ||
            ((input.eventType & INPUT_END) && (reqPointers > 0 || validPointers || !validTouchTime)) ||
            (input.eventType & INPUT_CANCEL)) {
            this.reset();
            if (!validMovement) {
                this._moved = true;
            }
        }
        return STATE_FAILED;
    },

    /**
     * cancel any pending deferred-emit timer and optionally clear multi-tap count history
     * @param {boolean} [keepCount] preserve `count`, `pTime`, and `pCenter` across taps
     */
    reset: function(keepCount) {
        clearTimeout(this._timer);
        this._timer = null;
        this._input = null;
        if (!keepCount) {
            this._moved = false;
            this.count = 0;
            this.pTime = null;
            this.pCenter = false;
            this.pPointerType = null;
        }
    },

    /**
     * emit the tap event with `tapCount` attached once recognized
     */
    emit: function() {
        if (this.state == STATE_RECOGNIZED && this._input && this.manager) {
            var input = this._input;
            this._input = null;
            input.tapCount = this.count;
            this.manager.emit(this.options.event, input);
        }
    }
});

/**
 * check whether Tap may schedule its deferred interval emit (allowing cross-manager
 * STATE_PENDING blockers like a parent QuickScale to observe the bubbling INPUT_END first)
 * @param {Recognizer} tap
 * @returns {boolean}
 */
function canDeferTap(tap) {
    for (var i = 0; i < tap.requireFail.length; i++) {
        var req = tap.requireFail[i];
        if (!(req.state & (STATE_FAILED | STATE_POSSIBLE)) &&
            !(req.state === STATE_PENDING && req.manager !== tap.manager)) {
            return false;
        }
    }
    return true;
}
