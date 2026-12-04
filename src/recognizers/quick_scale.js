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

    this._tap = null;
    this._primeTimer = null;
    this._armed = false;
    this._ptrType = null;
    this._anchor = null;
    this._anchorY = 0;
    this._scale = 1;
}

function isQuickScaleBlocking(rec) {
    if (rec.manager && rec.manager.session.stopped) {
        return false;
    }
    return rec._primeTimer !== null || (rec._armed && rec._ptrType !== INPUT_TYPE_MOUSE);
}

function clearPrimeTimer(rec) {
    if (rec._primeTimer !== null) {
        clearTimeout(rec._primeTimer);
        rec._primeTimer = null;
    }
}

function updateQuickScaleTouchAction(rec) {
    if (rec.manager && rec.manager.touchAction) {
        rec.manager.touchAction.update();
    }
}

function disarmQuickScale(rec) {
    var wasBlocking = isQuickScaleBlocking(rec);
    rec._armed = false;
    rec._ptrType = null;
    if (wasBlocking) {
        updateQuickScaleTouchAction(rec);
    }
}

function computeQuickScale(rec, y) {
    return Math.pow(2, (y - rec._anchorY) / rec.options.sensitivity);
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

    getTouchAction: function() {
        return [isQuickScaleBlocking(this) ? TOUCH_ACTION_NONE : TOUCH_ACTION_MANIPULATION];
    },

    process: function(input) {
        var options = this.options;
        var eventType = input.eventType;
        var isSinglePointer = input.pointers.length === 1;
        var center = input.center;

        if (this.state & (STATE_BEGAN | STATE_CHANGED)) {
            if ((eventType & INPUT_CANCEL) || !isSinglePointer) {
                disarmQuickScale(this);
                return STATE_CANCELLED;
            }
            this._scale = computeQuickScale(this, center.y);
            if (eventType & INPUT_END) {
                disarmQuickScale(this);
                return STATE_ENDED;
            }
            return STATE_CHANGED;
        }

        if (this._armed) {
            if (eventType !== INPUT_MOVE || !isSinglePointer) {
                this._anchor = null;
                disarmQuickScale(this);
                return STATE_FAILED;
            }
            var threshold = options.threshold;
            if (input.distance > threshold) {
                var dy = input.deltaY;
                var absY = abs(dy);
                if (absY >= abs(input.deltaX)) {
                    this._anchorY = (center.y - dy) + (dy < 0 ? -1 : 1) * Math.min(absY, threshold);
                    this._scale = computeQuickScale(this, center.y);
                    return STATE_BEGAN;
                }
                this._anchor = null;
                disarmQuickScale(this);
                return STATE_FAILED;
            }
            return STATE_PENDING;
        }

        if (eventType === INPUT_START) {
            var tap = this._tap;
            var wasBlocking = isQuickScaleBlocking(this);
            clearPrimeTimer(this);
            this._tap = null;

            var nextState = STATE_FAILED;
            if (isSinglePointer &&
                tap &&
                input.pointerType === tap.p &&
                input.timeStamp >= tap.t &&
                input.timeStamp - tap.t < options.interval &&
                getDistance(center, tap.c, PROPS_XY) < options.posThreshold) {
                this._armed = true;
                this._ptrType = tap.p;
                this._anchor = tap.c;
                this._scale = 1;
                nextState = STATE_PENDING;
            }
            if (wasBlocking !== isQuickScaleBlocking(this)) {
                updateQuickScaleTouchAction(this);
            }
            return nextState;
        }

        if (eventType === INPUT_END &&
            isSinglePointer &&
            input.maxPointers === 1 &&
            input.distance < options.tapThreshold &&
            input.deltaTime < options.time) {
            var pointerType = input.pointerType;
            clearPrimeTimer(this);
            this._tap = {t: input.timeStamp, c: {x: center.x, y: center.y}, p: pointerType};
            if (pointerType !== INPUT_TYPE_MOUSE) {
                this._primeTimer = setTimeoutContext(function() {
                    this._primeTimer = null;
                    updateQuickScaleTouchAction(this);
                }, options.interval, this);
                updateQuickScaleTouchAction(this);
            }
        }

        return STATE_FAILED;
    },

    reset: function() {
        var wasBlocking = isQuickScaleBlocking(this);
        clearPrimeTimer(this);
        this._tap = null;
        this._armed = false;
        this._ptrType = null;
        this._anchor = null;
        this._anchorY = 0;
        this._scale = 1;
        if (wasBlocking) {
            updateQuickScaleTouchAction(this);
        }
    },

    emit: function(input) {
        input.scale = this._scale;
        input.center = {x: this._anchor.x, y: this._anchor.y};
        this._super.emit.call(this, input);
    }
});
