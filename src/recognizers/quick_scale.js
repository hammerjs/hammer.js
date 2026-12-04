/**
 * QuickScale
 * One-handed zoom recognizer: quick single tap followed by touch-down and vertical drag.
 * Locks `ev.center` to the priming tap anchor while updating `ev.scale` exponentially (`2 ** (dy / sensitivity)`).
 *
 * When registering manually on a `Manager`, link `pan.requireFailure(quickscale)` / `press.requireFailure(quickscale)`
 * alongside `Pan`/`Press` (registration order does not matter for linked recognizers), and place `QuickScale` before
 * unlinked `Tap` (or link `tap.requireFailure(quickscale)` to suppress single taps during quick-scale).
 * On a `Hammer` preset instance, prefer `mc.get('quickscale').set({ enable: true })` so preset links are preserved.
 * @constructor
 * @extends Recognizer
 */
function QuickScaleRecognizer() {
    Recognizer.apply(this, arguments);

    this._tapTime = null;
    this._tapCenter = null;
    this._tapPointerType = null;
    this._primeTimer = null;
    this._armed = false;
    this._anchor = null;
    this._anchorY = 0;
    this._scale = 1;
}

inherit(QuickScaleRecognizer, Recognizer, {
    /**
     * @namespace
     * @memberof QuickScaleRecognizer
     */
    defaults: {
        event: 'quickscale',
        threshold: 10,
        interval: 300,
        time: 250,
        tapThreshold: 9,
        posThreshold: 25,
        sensitivity: 150
    },

    _isBlockingTouch: function() {
        if (this.manager && this.manager.session.stopped) {
            return false;
        }
        return this._primeTimer !== null || (this._armed && this._tapPointerType !== INPUT_TYPE_MOUSE);
    },

    getTouchAction: function() {
        return [this._isBlockingTouch() ? TOUCH_ACTION_NONE : TOUCH_ACTION_MANIPULATION];
    },

    _clearPrimeTimer: function() {
        if (this._primeTimer !== null) {
            clearTimeout(this._primeTimer);
            this._primeTimer = null;
        }
    },

    _updateTouchAction: function() {
        if (this.manager && this.manager.touchAction) {
            this.manager.touchAction.update();
        }
    },

    _disarm: function() {
        var wasBlocking = this._isBlockingTouch();
        this._armed = false;
        this._tapPointerType = null;
        if (wasBlocking) {
            this._updateTouchAction();
        }
    },

    _computeScale: function(y) {
        return Math.pow(2, (y - this._anchorY) / this.options.sensitivity);
    },

    process: function(input) {
        var options = this.options;
        var eventType = input.eventType;
        var isSinglePointer = input.pointers.length === 1;

        if (this.state & (STATE_BEGAN | STATE_CHANGED)) {
            if ((eventType & INPUT_CANCEL) || !isSinglePointer) {
                this._disarm();
                return STATE_CANCELLED;
            }
            this._scale = this._computeScale(input.center.y);
            if (eventType & INPUT_END) {
                this._disarm();
                return STATE_ENDED;
            }
            return STATE_CHANGED;
        }

        if (this._armed) {
            if (eventType !== INPUT_MOVE || !isSinglePointer) {
                this._anchor = null;
                this._disarm();
                return STATE_FAILED;
            }
            var threshold = options.threshold;
            if (input.distance > threshold) {
                var absY = abs(input.deltaY);
                if (absY >= abs(input.deltaX)) {
                    var signY = input.deltaY < 0 ? -1 : 1;
                    this._anchorY = (input.center.y - input.deltaY) + signY * Math.min(absY, threshold);
                    this._scale = this._computeScale(input.center.y);
                    return STATE_BEGAN;
                }
                this._anchor = null;
                this._disarm();
                return STATE_FAILED;
            }
            return STATE_PENDING;
        }

        if (eventType === INPUT_START) {
            var tapTime = this._tapTime;
            var tapCenter = this._tapCenter;
            var tapPointerType = this._tapPointerType;
            var wasBlocking = this._isBlockingTouch();
            this._clearPrimeTimer();
            this._tapTime = null;
            this._tapCenter = null;
            this._tapPointerType = null;

            var nextState = STATE_FAILED;
            if (isSinglePointer &&
                tapTime !== null &&
                tapCenter !== null &&
                input.pointerType === tapPointerType &&
                input.timeStamp >= tapTime &&
                input.timeStamp - tapTime < options.interval &&
                getDistance(input.center, tapCenter, PROPS_XY) < options.posThreshold) {
                this._armed = true;
                this._tapPointerType = tapPointerType;
                this._anchor = tapCenter;
                this._scale = 1;
                nextState = STATE_PENDING;
            }
            if (wasBlocking !== this._isBlockingTouch()) {
                this._updateTouchAction();
            }
            return nextState;
        }

        if (eventType === INPUT_END &&
            isSinglePointer &&
            input.maxPointers === 1 &&
            input.distance < options.tapThreshold &&
            input.deltaTime < options.time) {
            var pointerType = input.pointerType;
            this._clearPrimeTimer();
            this._tapTime = input.timeStamp;
            this._tapCenter = {x: input.center.x, y: input.center.y};
            this._tapPointerType = pointerType;
            if (pointerType !== INPUT_TYPE_MOUSE) {
                this._primeTimer = setTimeoutContext(function() {
                    this._primeTimer = null;
                    this._updateTouchAction();
                }, options.interval, this);
                this._updateTouchAction();
            }
        }

        return STATE_FAILED;
    },

    reset: function() {
        var wasBlocking = this._isBlockingTouch();
        this._clearPrimeTimer();
        this._tapTime = null;
        this._tapCenter = null;
        this._tapPointerType = null;
        this._armed = false;
        this._anchor = null;
        this._anchorY = 0;
        this._scale = 1;
        if (wasBlocking) {
            this._updateTouchAction();
        }
    },

    emit: function(input) {
        input.scale = this._scale;
        input.center = {x: this._anchor.x, y: this._anchor.y};
        this._super.emit.call(this, input);
    }
});
