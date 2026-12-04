/**
 * Recognizer flow explained; *
 * All recognizers have the initial state of POSSIBLE when a input session starts.
 * The definition of a input session is from the first input until the last input, with all it's movement in it. *
 * Example session for mouse-input: mousedown -> mousemove -> mouseup
 *
 * On each recognizing cycle (see Manager.recognize) the .recognize() method is executed
 * which determines with state it should be.
 *
 * If the recognizer has the state FAILED, CANCELLED or RECOGNIZED (equals ENDED), it is reset to
 * POSSIBLE to give it another change on the next cycle.
 *
 *               Possible
 *                  |
 *            +-----+---------------+
 *            |                     |
 *      +-----+-----+               |
 *      |           |               |
 *   Failed      Cancelled          |
 *                          +-------+------+
 *                          |              |
 *                      Recognized       Began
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
 * @typedef {number} RecognizerState
 * @typedef {Recognizer|string} RecognizerRef
 * @typedef {boolean|function(Recognizer, HammerInput=): boolean} RecognizerEnable
 *
 * @typedef {Object} RecognizerOptions
 * @property {string} [event]
 * @property {RecognizerEnable} [enable=true]
 */

/**
 * Recognizer
 * Every recognizer needs to extend from this class.
 * @constructor
 * @param {RecognizerOptions} [options]
 */
function Recognizer(options) {
    this.options = assign({}, this.defaults, options);

    this._id = uniqueId();

    /** @type {Manager|null} */
    this.manager = null;

    // default is enable true
    this.options.enable = this.options.enable !== undefined ? this.options.enable : true;

    /** @type {RecognizerState} */
    this.state = STATE_POSSIBLE;

    /** @type {Record<number, Recognizer>} */
    this._simultaneous = {};
    /** @type {Recognizer[]} */
    this._requireFail = [];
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
     * @param {RecognizerOptions} options
     * @returns {Recognizer}
     */
    set: function(options) {
        assign(this.options, options);

        if (options.enable !== undefined && !boolOrFn(this.options.enable, [this, this._input])) {
            this.reset();
            this.state = STATE_FAILED;
        }

        // also update the touchAction, in case something changed about the directions/enabled state
        this.manager && this.manager.touchAction.update();
        return this;
    },

    /**
     * recognize simultaneous with an other recognizer.
     * @param {RecognizerRef|RecognizerRef[]} otherRecognizer
     * @returns {Recognizer} this
     */
    recognizeWith: function(otherRecognizer) {
        if (invokeArrayArg(otherRecognizer, 'recognizeWith', this)) {
            return this;
        }

        var simultaneous = this._simultaneous;
        otherRecognizer = getRecognizerByNameIfManager(otherRecognizer, this);
        if (otherRecognizer && !simultaneous[otherRecognizer._id]) {
            simultaneous[otherRecognizer._id] = otherRecognizer;
            otherRecognizer.recognizeWith(this);
        }
        return this;
    },

    /**
     * drop the simultaneous link on both recognizers.
     * @param {RecognizerRef|RecognizerRef[]} otherRecognizer
     * @returns {Recognizer} this
     */
    dropRecognizeWith: function(otherRecognizer) {
        if (invokeArrayArg(otherRecognizer, 'dropRecognizeWith', this)) {
            return this;
        }

        otherRecognizer = getRecognizerByNameIfManager(otherRecognizer, this);
        if (otherRecognizer) {
            delete this._simultaneous[otherRecognizer._id];
            delete otherRecognizer._simultaneous[this._id];
        }
        return this;
    },

    /**
     * recognizer can only run when an other is failing
     * @param {RecognizerRef|RecognizerRef[]} otherRecognizer
     * @returns {Recognizer} this
     */
    requireFailure: function(otherRecognizer) {
        if (invokeArrayArg(otherRecognizer, 'requireFailure', this)) {
            return this;
        }

        var requireFail = this._requireFail;
        otherRecognizer = getRecognizerByNameIfManager(otherRecognizer, this);
        if (otherRecognizer && requireFail.indexOf(otherRecognizer) === -1) {
            requireFail.push(otherRecognizer);
            otherRecognizer._requiredBy.push(this);
            if (this.manager) {
                this.manager._evalOrder = null;
            }
        }
        return this;
    },

    /**
     * drop the requireFailure link. it does not remove the link on the other recognizer.
     * @param {RecognizerRef|RecognizerRef[]} otherRecognizer
     * @returns {Recognizer} this
     */
    dropRequireFailure: function(otherRecognizer) {
        if (invokeArrayArg(otherRecognizer, 'dropRequireFailure', this)) {
            return this;
        }

        otherRecognizer = getRecognizerByNameIfManager(otherRecognizer, this);
        if (otherRecognizer) {
            var index = this._requireFail.indexOf(otherRecognizer);
            if (index > -1) {
                this._requireFail.splice(index, 1);
                if (this.manager) {
                    this.manager._evalOrder = null;
                }
            }
            var depIndex = otherRecognizer._requiredBy.indexOf(this);
            if (depIndex > -1) {
                otherRecognizer._requiredBy.splice(depIndex, 1);
            }
        }
        return this;
    },

    /**
     * has require failures boolean
     * @returns {boolean}
     */
    hasRequireFailures: function() {
        return this._requireFail.length > 0;
    },

    /**
     * if the recognizer can recognize simultaneous with an other recognizer
     * @param {Recognizer} otherRecognizer
     * @returns {boolean}
     */
    canRecognizeWith: function(otherRecognizer) {
        return !!this._simultaneous[otherRecognizer._id];
    },

    /**
     * You should use `tryEmit` instead of `emit` directly to check
     * that all the needed recognizers has failed before emitting.
     * @param {HammerInput} input
     */
    emit: function(input) {
        var manager = this.manager;
        var event = this.options.event;
        var state = this.state;

        // 'panstart' and 'panmove'
        if (state < STATE_ENDED) {
            manager.emit(event + stateStr(state), input);
            if (this.state & (STATE_FAILED | STATE_POSSIBLE)) {
                return;
            }
        }

        manager.emit(event, input); // simple 'eventName' events

        if (input.additionalEvent && !(this.state & (STATE_FAILED | STATE_POSSIBLE))) { // additional event(panleft, panright, pinchin, pinchout...)
            manager.emit(input.additionalEvent, input);
        }

        // panend and pancancel
        if (state >= STATE_ENDED && !(this.state & (STATE_FAILED | STATE_POSSIBLE))) {
            manager.emit(event + stateStr(state), input);
        }
    },

    /**
     * Check that all the require failure recognizers has failed,
     * if true, it emits a gesture event,
     * otherwise, setup the state to FAILED.
     * @param {HammerInput} [input]
     */
    tryEmit: function(input) {
        if (this.canEmit()) {
            var state = this.state;
            if (!this._timer && !(state & STATE_CANCELLED) && this._requiredBy.length) {
                for (var i = 0; i < this._requiredBy.length; i++) {
                    var dep = this._requiredBy[i];
                    if (dep._timer || (dep.state & (STATE_BEGAN | STATE_CHANGED | STATE_PENDING))) {
                        dep.reset();
                        dep.state = STATE_FAILED;
                    }
                }
            }
            this.emit(input);
            if (state === STATE_RECOGNIZED && this.state === STATE_FAILED && this.manager) {
                this.state = STATE_RECOGNIZED;
            }
            return;
        }
        // it's failing anyway
        this.reset();
        this.state = STATE_FAILED;
    },

    /**
     * can we emit?
     * @returns {boolean}
     */
    canEmit: function() {
        var i = 0;
        while (i < this._requireFail.length) {
            if (!(this._requireFail[i].state & (STATE_FAILED | STATE_POSSIBLE))) {
                return false;
            }
            i++;
        }
        return true;
    },

    /**
     * update the recognizer
     * @param {HammerInput} inputData
     */
    recognize: function(inputData) {
        var enable = this.options.enable;
        // avoid cloning inputData when statically disabled
        if (!enable) {
            this.reset();
            this.state = STATE_FAILED;
            return;
        }

        // make a new copy of the inputData
        // so we can change the inputData without messing up the other recognizers
        var inputDataClone = assign({}, inputData);

        // is it enabled and allow recognizing?
        if (typeof enable === TYPE_FUNCTION && !enable.call(this, this, inputDataClone)) {
            this.reset();
            this.state = STATE_FAILED;
            return;
        }

        // reset when we've reached the end
        var prevState = this.state;
        if (prevState & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED)) {
            this.state = STATE_POSSIBLE;
        }

        this.state = this.process(inputDataClone);

        // the recognizer has recognized a gesture
        // so trigger an event (skip redundant emit when staying in STATE_BEGAN, e.g. active Press moves)
        if ((this.state & (STATE_BEGAN | STATE_CHANGED | STATE_ENDED | STATE_CANCELLED)) &&
            !(prevState === STATE_BEGAN && this.state === STATE_BEGAN)) {
            this.tryEmit(inputDataClone);
        }
    },

    /**
     * return the state of the recognizer
     * the actual recognizing happens in this method
     * @virtual
     * @param {HammerInput} inputData
     * @returns {RecognizerState} STATE
     */
    process: function(inputData) { },

    /**
     * return the preferred touch-action
     * @virtual
     * @returns {TouchActionValue[]}
     */
    getTouchAction: function() { },

    /**
     * called when the gesture isn't allowed to recognize
     * like when another is being recognized or it is disabled
     * @virtual
     * @param {boolean} [keepPrimed] preserve cross-session primed state when a new gesture starts
     */
    reset: function() { }
};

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
    return otherRecognizer;
}

/**
 * check whether a recognizer and its manager are still active and enabled (used by async timers)
 * @param {Recognizer} recognizer
 * @returns {boolean}
 */
function isRecognizerActive(recognizer) {
    var manager = recognizer.manager;
    if (!manager || manager.session._stopped ||
        !boolOrFn(manager.options.enable, [manager]) ||
        !boolOrFn(recognizer.options.enable, [recognizer, recognizer._input])) {
        return false;
    }
    return !isBlocked(manager, recognizer, manager.recognizers, manager.recognizers.length);
}

/**
 * schedule deferred recognition (used by Tap requireFailure delay and Press hold timers)
 * @param {Recognizer} recognizer
 * @param {number} delay
 */
function scheduleRecognize(recognizer, delay) {
    recognizer._timer = setTimeout(function() {
        recognizer._timer = null;
        if (!isRecognizerActive(recognizer)) {
            recognizer.reset();
            recognizer.state = STATE_FAILED;
            return;
        }
        recognizer.state = STATE_RECOGNIZED;
        recognizer.tryEmit();
    }, delay);
}
