/**
 * @typedef {RecognizerOptions & {
 *   threshold?: number, interval?: number, time?: number,
 *   tapThreshold?: number, posThreshold?: number, sensitivity?: number
 * }} QuickScaleOptions
 * @typedef {{ t: number, hw: number, c: Point, p: PointerType }} PrimedTap
 * @typedef {Recognizer & {
 *   options: QuickScaleOptions, _tap: PrimedTap|null, _primeTimer: number|null,
 *   _ptrType: PointerType|null, _anchor: Point|null, _anchorY: number, _scale: number, _moved: boolean
 * }} QuickScaleRecognizer
 */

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
 * @param {QuickScaleOptions} [options]
 */
function QuickScaleRecognizer(options) {
    Recognizer.call(this, options);

    /** @type {PrimedTap|null} */
    this._tap = null;
    /** @type {number|null} */
    this._primeTimer = null;
    /** @type {PointerType|null} */
    this._ptrType = null;
    /** @type {Point|null} */
    this._anchor = null;
    this._anchorY = 0;
    this._scale = 1;
    this._moved = false;
}

/**
 * check whether QuickScale should temporarily lock touch-action to `none`
 * @param {QuickScaleRecognizer} rec
 * @returns {boolean}
 */
function isQuickScaleBlocking(rec) {
    if (rec.manager && rec.manager.session.stopped) {
        return false;
    }
    return rec._primeTimer !== null || (rec._ptrType !== null && rec._ptrType !== INPUT_TYPE_MOUSE);
}

/**
 * clear the active double-tap priming window timer
 * @param {QuickScaleRecognizer} rec
 */
function clearPrimeTimer(rec) {
    clearTimeout(rec._primeTimer);
    rec._primeTimer = null;
}

/**
 * recompute manager touch-action after QuickScale's blocking state changes
 * @param {QuickScaleRecognizer} rec
 * @param {boolean} [preserveSession] keep active touch pointers when upgrading passive->non-passive mid-session
 */
function updateQuickScaleTouchAction(rec, preserveSession) {
    var manager = rec.manager;
    if (manager && manager.touchAction) {
        manager._preserveTouchOnSync = !!preserveSession;
        try {
            manager.touchAction.update();
        } finally {
            manager._preserveTouchOnSync = false;
        }
    }
}

/**
 * disarm an armed second tap and release touch-action blocking if active
 * @param {QuickScaleRecognizer} rec
 */
function disarmQuickScale(rec) {
    var wasBlocking = isQuickScaleBlocking(rec);
    rec._ptrType = null;
    if (wasBlocking) {
        updateQuickScaleTouchAction(rec);
    }
}

/**
 * compute exponential zoom scale factor (`2 ** ((y - anchorY) / sensitivity)`)
 * @param {QuickScaleRecognizer} rec
 * @param {number} y
 * @returns {number}
 */
function computeQuickScale(rec, y) {
    var sensitivity = rec.options.sensitivity;
    if (!sensitivity) {
        return 1;
    }
    var exp = Math.max(-1022, Math.min(1023, (y - rec._anchorY) / sensitivity));
    return Math.pow(2, exp);
}

/**
 * read monotonic hardware timestamp when present on srcEvent
 * @param {HammerInput} input
 * @returns {number}
 */
function getQuickScaleHwTime(input) {
    return (input.srcEvent && input.srcEvent.timeStamp > 0) ? input.srcEvent.timeStamp : 0;
}

inherit(QuickScaleRecognizer, Recognizer, {
    _pure: true,
    /** @type {QuickScaleOptions} */
    defaults: {
        event: 'quickscale',
        threshold: 10,
        interval: 300,
        time: 250,
        tapThreshold: 9,
        posThreshold: 25,
        sensitivity: 150
    },

    /**
     * return preferred touch-action (`none` while primed or armed for touch/pen, `manipulation` otherwise)
     * @this {QuickScaleRecognizer}
     * @returns {TouchActionValue[]}
     */
    getTouchAction: function() {
        return [isQuickScaleBlocking(this) ? TOUCH_ACTION_NONE : TOUCH_ACTION_MANIPULATION];
    },

    /**
     * advance the priming-tap, armed-drag, and active-zoom state machine
     * @this {QuickScaleRecognizer}
     * @param {HammerInput} input
     * @returns {RecognizerState}
     */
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

        if (this._ptrType !== null) {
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
                this._moved = true;
                this._anchor = null;
                disarmQuickScale(this);
                return STATE_FAILED;
            }
            return STATE_PENDING;
        }

        if (eventType === INPUT_START) {
            if (input.isFirst) {
                this._moved = false;
            }
            var tap = this._tap;
            var wasBlocking = isQuickScaleBlocking(this);
            clearPrimeTimer(this);
            this._tap = null;

            var nextState = STATE_FAILED;
            if (isSinglePointer && tap && input.pointerType === tap.p) {
                var curHw = getQuickScaleHwTime(input);
                var useHw = !!(tap.hw && curHw);
                var nowT = useHw ? curHw : input.timeStamp;
                var prevT = useHw ? tap.hw : tap.t;
                if (nowT >= prevT && nowT - prevT < options.interval &&
                    getDistance(center, tap.c, PROPS_XY) < options.posThreshold) {
                    this._ptrType = tap.p;
                    this._anchor = tap.c;
                    this._scale = 1;
                    nextState = STATE_PENDING;
                }
            }
            if (wasBlocking !== isQuickScaleBlocking(this)) {
                try {
                    updateQuickScaleTouchAction(this, nextState === STATE_PENDING);
                } catch (e) {
                    this._ptrType = null;
                    this._anchor = null;
                    throw e;
                }
            }
            return nextState;
        }

        if (input.distance >= options.tapThreshold) {
            this._moved = true;
        }

        if (eventType === INPUT_END &&
            !this._moved &&
            isSinglePointer &&
            input.maxPointers === 1 &&
            input.distance < options.tapThreshold &&
            input.deltaTime < options.time) {
            var pointerType = input.pointerType;
            clearPrimeTimer(this);
            this._tap = {
                t: input.timeStamp,
                hw: getQuickScaleHwTime(input),
                c: {x: center.x, y: center.y},
                p: pointerType
            };
            if (pointerType !== INPUT_TYPE_MOUSE && options.interval > 0) {
                this._primeTimer = setTimeoutContext(function() {
                    this._primeTimer = null;
                    updateQuickScaleTouchAction(this);
                }, options.interval, this);
                try {
                    updateQuickScaleTouchAction(this);
                } catch (e) {
                    clearPrimeTimer(this);
                    this._tap = null;
                    throw e;
                }
            }
        }

        return STATE_FAILED;
    },

    /**
     * clear primed tap, timers, anchor, and scale, and release temporary touch-action blocking
     * @this {QuickScaleRecognizer}
     */
    reset: function() {
        var wasBlocking = isQuickScaleBlocking(this);
        clearPrimeTimer(this);
        this._tap = null;
        this._ptrType = null;
        this._anchor = null;
        this._anchorY = 0;
        this._scale = 1;
        this._moved = false;
        if (wasBlocking) {
            updateQuickScaleTouchAction(this);
        }
    },

    /**
     * lock `input.center` to the priming tap anchor, attach computed `scale`, and emit quickscale events
     * @this {QuickScaleRecognizer}
     * @param {HammerInput} input
     */
    emit: function(input) {
        if (!this._anchor) {
            return;
        }
        input.scale = this._scale;
        input.center = {x: this._anchor.x, y: this._anchor.y};
        Recognizer.prototype.emit.call(this, input);
    }
});
