/**
 * Recognizer flow explained; *
 * All recognizers have the initial state of POSSIBLE when an input session starts.
 * The definition of an input session is from the first input until the last input, with all its movement in it. *
 * Example session: pointerdown -> pointermove -> pointerup
 *
 * On each recognizing cycle (see Manager.recognize) the .recognize() method is executed
 * which determines which state it should be.
 *
 * If the recognizer has the state FAILED, CANCELLED or RECOGNIZED (equals ENDED), it is reset to
 * POSSIBLE to give it another chance on the next cycle.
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
const STATE_POSSIBLE = 1;
const STATE_BEGAN = 2;
const STATE_CHANGED = 4;
const STATE_ENDED = 8;
const STATE_RECOGNIZED = STATE_ENDED;
const STATE_CANCELLED = 16;
const STATE_FAILED = 32;

/**
 * Recognizer
 * Every recognizer needs to extend from this class.
 */
class Recognizer {
    /**
     * @param {Object} [options]
     */
    constructor(options) {
        this.options = {...this.defaults, ...options};

        this.id = uniqueId();

        this.manager = null;

        // default is enable true
        if (this.options.enable === undefined) {
            this.options.enable = true;
        }

        this.state = STATE_POSSIBLE;

        this.simultaneous = createMap();
        this.requireFail = [];
        this._requiredBy = [];
    }

    /**
     * set options
     * @param {Object} [options]
     * @return {Recognizer}
     */
    set(options) {
        Object.assign(this.options, options);

        if (options?.enable !== undefined && !boolOrFn(this.options.enable, [this, this._input])) {
            this.reset();
            this.state = STATE_FAILED;
            if (this.manager?.session.curRecognizer === this) {
                this.manager.session.curRecognizer = null;
            }
        }

        // also update the touchAction, in case something changed about the directions/enabled state
        this.manager?.touchAction.update();
        return this;
    }

    /**
     * recognize simultaneous with an other recognizer.
     * @param {Recognizer|String|Array.<Recognizer|String>} otherRecognizer
     * @returns {Recognizer} this
     */
    recognizeWith(otherRecognizer) {
        if (invokeArrayArg(otherRecognizer, 'recognizeWith', this)) {
            return this;
        }

        const {simultaneous} = this;
        otherRecognizer = getRecognizerByNameIfManager(otherRecognizer, this);
        if (otherRecognizer && otherRecognizer !== this && !simultaneous[otherRecognizer.id]) {
            simultaneous[otherRecognizer.id] = otherRecognizer;
            otherRecognizer.recognizeWith(this);
        }
        return this;
    }

    /**
     * drop the simultaneous link. it doesnt remove the link on the other recognizer.
     * @param {Recognizer|String|Array.<Recognizer|String>} otherRecognizer
     * @returns {Recognizer} this
     */
    dropRecognizeWith(otherRecognizer) {
        if (invokeArrayArg(otherRecognizer, 'dropRecognizeWith', this)) {
            return this;
        }

        otherRecognizer = getRecognizerByNameIfManager(otherRecognizer, this);
        if (otherRecognizer) {
            delete this.simultaneous[otherRecognizer.id];
        }
        return this;
    }

    /**
     * recognizer can only run when an other is failing
     * @param {Recognizer|String|Array.<Recognizer|String>} otherRecognizer
     * @returns {Recognizer} this
     */
    requireFailure(otherRecognizer) {
        if (invokeArrayArg(otherRecognizer, 'requireFailure', this)) {
            return this;
        }

        const {requireFail} = this;
        otherRecognizer = getRecognizerByNameIfManager(otherRecognizer, this);
        if (otherRecognizer && otherRecognizer !== this && !requireFail.includes(otherRecognizer)) {
            requireFail.push(otherRecognizer);
            if (!otherRecognizer._requiredBy.includes(this)) {
                otherRecognizer._requiredBy.push(this);
            }
        }
        return this;
    }

    /**
     * drop the requireFailure link. it does not remove the link on the other recognizer.
     * @param {Recognizer|String|Array.<Recognizer|String>} otherRecognizer
     * @returns {Recognizer} this
     */
    dropRequireFailure(otherRecognizer) {
        if (invokeArrayArg(otherRecognizer, 'dropRequireFailure', this)) {
            return this;
        }

        otherRecognizer = getRecognizerByNameIfManager(otherRecognizer, this);
        if (otherRecognizer) {
            const index = this.requireFail.indexOf(otherRecognizer);
            if (index > -1) {
                this.requireFail.splice(index, 1);
            }
            const depIndex = otherRecognizer._requiredBy.indexOf(this);
            if (depIndex > -1) {
                otherRecognizer._requiredBy.splice(depIndex, 1);
            }
        }
        return this;
    }

    /**
     * has require failures boolean
     * @returns {boolean}
     */
    hasRequireFailures() {
        return this.requireFail.length > 0;
    }

    /**
     * if the recognizer can recognize simultaneous with an other recognizer
     * @param {Recognizer} otherRecognizer
     * @returns {Boolean}
     */
    canRecognizeWith(otherRecognizer) {
        return Boolean(this.simultaneous[otherRecognizer.id]);
    }

    /**
     * You should use `tryEmit` instead of `emit` directly to check
     * that all the needed recognizers has failed before emitting.
     * @param {Object} input
     */
    emit(input) {
        const {manager} = this;
        if (!manager || manager.session.stopped === FORCED_STOP) {
            return;
        }
        const {event} = this.options;
        const {state} = this;

        // 'panstart' and 'panmove'
        if (state < STATE_ENDED) {
            manager.emit(event + stateStr(state), input);
        }

        if (!canContinueEmit(this)) {
            return;
        }
        manager.emit(event, input); // simple 'eventName' events

        if (input.additionalEvent && canContinueEmit(this)) { // additional event(panleft, panright, pinchin, pinchout...)
            manager.emit(input.additionalEvent, input);
        }

        // panend and pancancel
        if (state >= STATE_ENDED && canContinueEmit(this)) {
            manager.emit(event + stateStr(state), input);
        }
    }

    /**
     * Check that all the require failure recognizers has failed,
     * if true, it emits a gesture event,
     * otherwise, setup the state to FAILED.
     * @param {Object} input
     */
    tryEmit(input) {
        if (this.canEmit()) {
            return this.emit(input);
        }
        // it's failing anyway
        this.reset();
        this.state = STATE_FAILED;
    }

    /**
     * can we emit?
     * @returns {boolean}
     */
    canEmit() {
        for (const req of this.requireFail) {
            if (!(req.state & (STATE_FAILED | STATE_POSSIBLE))) {
                return false;
            }
        }
        return true;
    }

    /**
     * update the recognizer
     * @param {Object} inputData
     */
    recognize(inputData) {
        // avoid cloning inputData when statically disabled
        const {enable} = this.options;
        if (!enable) {
            this.reset();
            this.state = STATE_FAILED;
            return;
        }

        // make a new copy of the inputData
        // so we can change the inputData without messing up the other recognizers
        const inputDataClone = {...inputData};

        // is it enabled and allow recognizing?
        if (typeof enable === 'function' && !enable.call(this, this, inputDataClone)) {
            this.reset();
            this.state = STATE_FAILED;
            return;
        }

        // reset when we've reached the end
        if (this.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED)) {
            this.state = STATE_POSSIBLE;
        }

        this.state = this.process(inputDataClone);

        // the recognizer has recognized a gesture
        // so trigger an event
        if (this.state & (STATE_BEGAN | STATE_CHANGED | STATE_ENDED | STATE_CANCELLED)) {
            this.tryEmit(inputDataClone);
        }
    }

    /**
     * return the state of the recognizer
     * the actual recognizing happens in this method
     * @virtual
     * @param {Object} inputData
     * @returns {Const} STATE
     */
    process(inputData) {}

    /**
     * return the preferred touch-action
     * @virtual
     * @returns {Array}
     */
    getTouchAction() {}

    /**
     * called when the gesture isn't allowed to recognize
     * like when another is being recognized or it is disabled
     * @virtual
     */
    reset() {}
}

/**
 * @virtual
 * @type {Object}
 */
Recognizer.prototype.defaults = {};

/**
 * get a usable string, used as event postfix
 * @param {Const} state
 * @returns {String} state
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
 * direction cons to string
 * @param {Const} direction
 * @returns {String}
 */
function directionStr(direction) {
    if (direction === DIRECTION_DOWN) {
        return 'down';
    } else if (direction === DIRECTION_UP) {
        return 'up';
    } else if (direction === DIRECTION_LEFT) {
        return 'left';
    } else if (direction === DIRECTION_RIGHT) {
        return 'right';
    }
    return '';
}

/**
 * get a recognizer by name if it is bound to a manager
 * @param {Recognizer|String} otherRecognizer
 * @param {Recognizer} recognizer
 * @returns {Recognizer}
 */
function getRecognizerByNameIfManager(otherRecognizer, recognizer) {
    const {manager} = recognizer;
    if (manager) {
        return manager.get(otherRecognizer);
    }
    return (otherRecognizer instanceof Recognizer) ? otherRecognizer : null;
}

/**
 * check whether a recognizer and its manager are still mounted, active, and enabled (used by async timers)
 * @param {Recognizer} recognizer
 * @returns {Boolean}
 */
function isRecognizerActive(recognizer) {
    const {manager} = recognizer;
    if (!manager || !manager.element || manager.session.stopped ||
        !boolOrFn(manager.options.enable, [manager]) ||
        !boolOrFn(recognizer.options.enable, [recognizer, recognizer._input])) {
        return false;
    }
    const cur = manager.session.curRecognizer;
    return !cur || cur === recognizer ||
        Boolean(cur.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED)) ||
        recognizer.canRecognizeWith(cur);
}

/**
 * check whether a recognizer may continue emitting secondary events in the current cycle
 * @param {Recognizer} recognizer
 * @returns {Boolean}
 */
function canContinueEmit(recognizer) {
    return Boolean(recognizer.manager && recognizer.state !== STATE_FAILED &&
        recognizer.manager.session.stopped !== FORCED_STOP);
}
