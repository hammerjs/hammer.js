/**
 * Recognizer flow explained:
 * All recognizers have the initial state of POSSIBLE when an input session starts.
 * An input session runs from the first input until the last input, including all intermediate movement.
 * Example session for mouse-input: mousedown -> mousemove -> mouseup
 *
 * On each recognizing cycle (see Manager.recognize) the .recognize() method is executed
 * which determines which state it should be in.
 *
 * If the recognizer has the state FAILED, CANCELLED or RECOGNIZED (equals ENDED), it is reset to
 * POSSIBLE to give it another chance on the next cycle.
 *
 *               Possible
 *                  |
 *            +-----+-----+---------+
 *            |           |         |
 *      +-----+-----+  Pending      |
 *      |           |     |         |
 *   Failed      Cancelled|         |
 *                        +---+-----+------+
 *                            |            |
 *                        Recognized     Began
 *                                         |
 *                                      Changed
 *                                         |
 *                                  Ended/Recognized
 */
var STATE_POSSIBLE = 1;
var STATE_BEGAN = 2;
var STATE_CHANGED = 4;
var STATE_ENDED = 8;
var STATE_RECOGNIZED = STATE_ENDED;
var STATE_CANCELLED = 16;
var STATE_FAILED = 32;
var STATE_PENDING = 64;

/**
 * Recognizer
 * Every recognizer needs to extend from this class.
 * @constructor
 * @param {RecognizerOptions} [options]
 */
function Recognizer(options) {
    this.options = assign({}, this.defaults, options);

    this.id = uniqueId();

    /** @type {Manager|null} */
    this.manager = null;

    // default is enable true
    this.options.enable = this.options.enable !== undefined ? this.options.enable : true;

    /** @type {RecognizerState} */
    this.state = STATE_POSSIBLE;

    /** @type {Record<number, Recognizer>} */
    this.simultaneous = Object.create(null);
    /** @type {Recognizer[]} */
    this.requireFail = [];
    /** @type {Recognizer[]} */
    this._requiredBy = [];
}

Recognizer.prototype = {
    constructor: Recognizer,

    /**
     * @virtual
     * @type {RecognizerOptions}
     */
    defaults: {},

    /**
     * set options
     * @this {Recognizer}
     * @param {RecognizerOptions} [options]
     * @returns {Recognizer}
     */
    set: function(options) {
        assign(this.options, options);

        if (options && options.enable !== undefined && !boolOrFn(this.options.enable, [this, this._input])) {
            failRecognizer(this);
        }

        // also update the touchAction, in case something changed about the directions/enabled state
        this.manager && this.manager.touchAction && this.manager.touchAction.update();
        return this;
    },

    /**
     * recognize simultaneous with an other recognizer.
     * @this {Recognizer}
     * @param {RecognizerRef|RecognizerRef[]} otherRecognizer
     * @returns {Recognizer} this
     */
    recognizeWith: function(otherRecognizer) {
        if (invokeArrayArg(otherRecognizer, 'recognizeWith', this)) {
            return this;
        }

        var simultaneous = this.simultaneous;
        var other = getRecognizerByNameIfManager(otherRecognizer, this);
        if (other && other !== this && !simultaneous[other.id]) {
            simultaneous[other.id] = other;
            other.recognizeWith(this);
        }
        return this;
    },

    /**
     * drop the simultaneous link on both recognizers.
     * @this {Recognizer}
     * @param {RecognizerRef|RecognizerRef[]} otherRecognizer
     * @returns {Recognizer} this
     */
    dropRecognizeWith: function(otherRecognizer) {
        if (invokeArrayArg(otherRecognizer, 'dropRecognizeWith', this)) {
            return this;
        }

        var other = getRecognizerByNameIfManager(otherRecognizer, this);
        if (other) {
            delete this.simultaneous[other.id];
            delete other.simultaneous[this.id];
        }
        return this;
    },

    /**
     * recognizer can only run when an other is failing
     * @this {Recognizer}
     * @param {RecognizerRef|RecognizerRef[]} otherRecognizer
     * @returns {Recognizer} this
     */
    requireFailure: function(otherRecognizer) {
        if (invokeArrayArg(otherRecognizer, 'requireFailure', this)) {
            return this;
        }

        var requireFail = this.requireFail;
        var other = getRecognizerByNameIfManager(otherRecognizer, this);
        if (other && other !== this && requireFail.indexOf(other) === -1) {
            requireFail.push(other);
            other._requiredBy.push(this);
            if (this.manager) {
                this.manager._evalOrder = null;
            }
        }
        return this;
    },

    /**
     * drop the requireFailure link. it does not remove the link on the other recognizer.
     * @this {Recognizer}
     * @param {RecognizerRef|RecognizerRef[]} otherRecognizer
     * @returns {Recognizer} this
     */
    dropRequireFailure: function(otherRecognizer) {
        if (invokeArrayArg(otherRecognizer, 'dropRequireFailure', this)) {
            return this;
        }

        var other = getRecognizerByNameIfManager(otherRecognizer, this);
        if (other) {
            var index = this.requireFail.indexOf(other);
            if (index > -1) {
                this.requireFail.splice(index, 1);
                if (this.manager) {
                    this.manager._evalOrder = null;
                }
            }
            var depIndex = other._requiredBy.indexOf(this);
            if (depIndex > -1) {
                other._requiredBy.splice(depIndex, 1);
            }
        }
        return this;
    },

    /**
     * has require failures boolean
     * @returns {boolean}
     */
    hasRequireFailures: function() {
        return this.requireFail.length > 0;
    },

    /**
     * if the recognizer can recognize simultaneous with an other recognizer
     * @param {Recognizer} otherRecognizer
     * @returns {boolean}
     */
    canRecognizeWith: function(otherRecognizer) {
        return !!this.simultaneous[otherRecognizer.id];
    },

    /**
     * You should use `tryEmit` instead of `emit` directly to check
     * that all the needed recognizers have failed before emitting.
     * @this {Recognizer}
     * @param {HammerInput} input
     */
    emit: function(input) {
        var manager = this.manager;
        if (!manager) {
            return;
        }
        var session = manager.session;
        var event = this.options.event;
        var state = this.state;

        // 'panstart' and 'panmove'
        if (state < STATE_ENDED) {
            manager.emit(event + stateStr(state), input);
            if (!canContinueEmit(this, manager, session, state)) {
                return;
            }
        }

        manager.emit(event, input); // simple 'eventName' events

        if (input.additionalEvent && canContinueEmit(this, manager, session, state)) { // additional event(panleft, panright, pinchin, pinchout...)
            manager.emit(input.additionalEvent, input);
        }

        // panend and pancancel
        if (state >= STATE_ENDED && canContinueEmit(this, manager, session, state)) {
            manager.emit(event + stateStr(state), input);
        }
    },

    /**
     * Check that all the require failure recognizers have failed,
     * if true, it emits a gesture event,
     * otherwise, set the state to FAILED.
     * @this {Recognizer}
     * @param {HammerInput} [input]
     */
    tryEmit: function(input) {
        if (!this.canEmit()) {
            failRecognizer(this);
            return;
        }
        var manager = this.manager;
        if (!manager) {
            return;
        }
        var session = manager.session;
        var state = this.state;
        if (!this._timer && !(state & STATE_CANCELLED) && this._requiredBy.length &&
            !cancelDependentRecognizers(this, manager, session, state, input)) {
            return;
        }
        this.emit(input);
        if (state === STATE_RECOGNIZED && this.state === STATE_FAILED &&
            this.manager === manager && manager.session === session &&
            session.stopped !== FORCED_STOP) {
            this.state = STATE_RECOGNIZED;
        }
    },

    /**
     * can we emit?
     * @returns {boolean}
     */
    canEmit: function() {
        var i = 0;
        while (i < this.requireFail.length) {
            if (!(this.requireFail[i].state & (STATE_FAILED | STATE_POSSIBLE))) {
                return false;
            }
            i++;
        }
        return true;
    },

    /**
     * update the recognizer
     * @this {Recognizer}
     * @param {HammerInput} inputData
     */
    recognize: function(inputData) {
        var enable = this.options.enable;
        if (!enable) {
            failRecognizer(this);
            return;
        }

        var manager = this.manager;
        var session = manager && manager.session;
        var isDynamicEnable = typeof enable === TYPE_FUNCTION;
        // clone eagerly for dynamic enable() or custom subclasses/overrides; built-ins have pure process()
        var inputDataClone = (isDynamicEnable || !isPureBuiltIn(this)) ? cloneInputData(inputData) : null;

        if (isDynamicEnable) {
            var isEnabled = enable.call(this, this, inputDataClone);
            if (manager && !isSessionLive(this, manager, session)) {
                return;
            }
            if (!isEnabled) {
                failRecognizer(this);
                return;
            }
        }

        // reset when we've reached the end
        var prevState = this.state;
        if (prevState & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED)) {
            this.state = STATE_POSSIBLE;
        }

        var nextState = this.process(inputDataClone || inputData);
        if (manager && !isSessionLive(this, manager, session)) {
            return;
        }
        this.state = nextState;

        // trigger an event (skip deferred timers and redundant STATE_BEGAN emits, e.g. active Press moves)
        if (!this._timer && (this.state & (STATE_BEGAN | STATE_CHANGED | STATE_ENDED | STATE_CANCELLED)) &&
            !(prevState === STATE_BEGAN && this.state === STATE_BEGAN)) {
            this.tryEmit(inputDataClone || cloneInputData(inputData));
        }
    },

    /**
     * return the state of the recognizer
     * the actual recognizing happens in this method
     * @virtual
     * @param {HammerInput} inputData
     * @returns {RecognizerState|void} STATE
     */
    process: function(inputData) { },

    /**
     * return the preferred touch-action
     * @virtual
     * @returns {TouchActionValue[]|void}
     */
    getTouchAction: function() { },

    /**
     * called when the gesture isn't allowed to recognize
     * like when another is being recognized or it is disabled
     * @virtual
     * @param {boolean} [keepPrimed] preserve cross-session primed state when a new gesture starts
     */
    reset: function(keepPrimed) { }
};

/**
 * check whether a recognizer uses an unmodified built-in pure process() implementation
 * @param {Recognizer} recognizer
 * @returns {boolean}
 */
function isPureBuiltIn(recognizer) {
    var proto = Object.getPrototypeOf(recognizer);
    return !!(proto && hasOwn.call(proto, '_pure') &&
        !hasOwn.call(recognizer, 'process') &&
        !hasOwn.call(recognizer, 'attrTest') &&
        !hasOwn.call(recognizer, 'directionTest'));
}

/**
 * reset a recognizer and mark it STATE_FAILED
 * @param {Recognizer} recognizer
 */
function failRecognizer(recognizer) {
    recognizer.reset();
    recognizer.state = STATE_FAILED;
}

/**
 * cancel any active or deferred recognizers that require `recognizer` to fail before emitting it
 * @param {Recognizer} recognizer
 * @param {Manager} manager
 * @param {HammerSession} session
 * @param {RecognizerState} state
 * @param {HammerInput} [input]
 * @returns {boolean} false if a cancel listener stopped/destroyed/mutated `recognizer`
 */
function cancelDependentRecognizers(recognizer, manager, session, state, input) {
    var deps = recognizer._requiredBy.slice();
    try {
        for (var i = 0; i < deps.length; i++) {
            var dep = deps[i];
            if (recognizer._requiredBy.indexOf(dep) === -1) {
                continue;
            }
            if (dep._timer || (dep.state & (STATE_BEGAN | STATE_CHANGED | STATE_PENDING))) {
                var depManager = dep.manager;
                var depSession = depManager && depManager.session;
                var emittedCancel = false;
                try {
                    if (!dep._timer && (dep.state & (STATE_BEGAN | STATE_CHANGED)) &&
                        depManager && depManager.element) {
                        var baseInput = depSession.prevInput || input;
                        if (baseInput) {
                            var cancelInput = cloneInputData(baseInput, {
                                eventType: INPUT_CANCEL,
                                isFirst: false,
                                isFinal: false
                            });
                            delete cancelInput.additionalEvent;
                            dep.state = STATE_CANCELLED;
                            dep.emit(cancelInput);
                            emittedCancel = true;
                        }
                    }
                } finally {
                    if (!emittedCancel || (dep.manager === depManager && depManager.session === depSession)) {
                        failRecognizer(dep);
                    }
                }
                if (!canContinueEmit(recognizer, manager, session, state)) {
                    return false;
                }
            }
        }
    } catch (err) {
        if (recognizer.manager === manager && manager.session === session) {
            failRecognizer(recognizer);
        }
        throw err;
    }
    return true;
}

/**
 * get a usable string, used as event postfix
 * @param {RecognizerState} state
 * @returns {string} state
 */
function stateStr(state) {
    if (state & STATE_CANCELLED) {
        return 'cancel';
    } else if (state & STATE_ENDED) {
        return 'end';
    } else if (state & STATE_CHANGED) {
        return 'move';
    } else if (state & STATE_BEGAN) {
        return 'start';
    }
    return '';
}

/**
 * direction constant to string
 * @param {Direction} direction
 * @returns {string}
 */
function directionStr(direction) {
    if (direction == DIRECTION_DOWN) {
        return 'down';
    } else if (direction == DIRECTION_UP) {
        return 'up';
    } else if (direction == DIRECTION_LEFT) {
        return 'left';
    } else if (direction == DIRECTION_RIGHT) {
        return 'right';
    }
    return '';
}

/**
 * get a recognizer by name if it is bound to a manager
 * @param {RecognizerRef} otherRecognizer
 * @param {Recognizer} recognizer
 * @returns {Recognizer|null}
 */
function getRecognizerByNameIfManager(otherRecognizer, recognizer) {
    var manager = recognizer.manager;
    if (manager) {
        return manager.get(otherRecognizer);
    }
    return (otherRecognizer instanceof Recognizer) ? /** @type {Recognizer} */ (otherRecognizer) : null;
}

/**
 * check whether a recognizer still belongs to the same un-stopped manager session
 * @param {Recognizer} recognizer
 * @param {Manager} manager
 * @param {HammerSession} session
 * @returns {boolean}
 */
function isSessionLive(recognizer, manager, session) {
    return !!(recognizer.manager === manager && manager.element &&
        manager.session === session && session.stopped !== FORCED_STOP);
}

/**
 * check whether a recognizer may continue emitting events within the same recognition cycle
 * @param {Recognizer} recognizer
 * @param {Manager} manager
 * @param {HammerSession} session
 * @param {RecognizerState} state
 * @returns {boolean}
 */
function canContinueEmit(recognizer, manager, session, state) {
    return isSessionLive(recognizer, manager, session) && recognizer.state === state;
}

/**
 * check whether a deferred recognizer still belongs to the same active session without a rescheduled timer
 * @param {Recognizer} recognizer
 * @param {Manager} expectedManager
 * @param {HammerSession} expectedSession
 * @returns {boolean}
 */
function isSamePendingSession(recognizer, expectedManager, expectedSession) {
    return !!(recognizer.manager === expectedManager && expectedManager.element &&
        expectedManager.session === expectedSession && !recognizer._timer);
}

/**
 * check whether a recognizer and its manager are still active and enabled (used by async timers)
 * @param {Recognizer} recognizer
 * @param {Manager} expectedManager
 * @param {HammerSession} expectedSession
 * @returns {boolean}
 */
function isRecognizerActive(recognizer, expectedManager, expectedSession) {
    if (!isSamePendingSession(recognizer, expectedManager, expectedSession) || expectedSession.stopped ||
        !boolOrFn(expectedManager.options.enable, [expectedManager]) ||
        !isSamePendingSession(recognizer, expectedManager, expectedSession) || expectedSession.stopped) {
        return false;
    }
    var recEnable = recognizer.options.enable;
    var enableInput = (typeof recEnable === TYPE_FUNCTION && recognizer._input)
        ? cloneInputData(recognizer._input)
        : recognizer._input;
    if (!boolOrFn(recEnable, [recognizer, enableInput]) ||
        !isSamePendingSession(recognizer, expectedManager, expectedSession) || expectedSession.stopped) {
        return false;
    }
    return !isBlocked(expectedManager, recognizer, expectedManager.recognizers, expectedManager.recognizers.length);
}

/**
 * schedule deferred recognition (used by Tap requireFailure delay and Press hold timers)
 * @param {Recognizer} recognizer
 * @param {number} delay
 */
function scheduleRecognize(recognizer, delay) {
    var expectedManager = /** @type {Manager} */ (recognizer.manager);
    var expectedSession = expectedManager.session;
    recognizer._timer = setTimeout(function() {
        recognizer._timer = null;
        var active = false;
        try {
            active = isRecognizerActive(recognizer, expectedManager, expectedSession);
        } finally {
            if (!active && isSamePendingSession(recognizer, expectedManager, expectedSession)) {
                failRecognizer(recognizer);
            }
        }
        if (active) {
            recognizer.state = STATE_RECOGNIZED;
            recognizer.tryEmit();
        }
    }, delay);
}
