const STOP = 1;
const FORCED_STOP = 2;

/**
 * Manager
 */
class Manager {
    /**
     * @param {EventTarget} element
     * @param {Object} [options]
     */
    constructor(element, options) {
        this.options = {...Hammer.defaults, ...options};
        if (this.options.enable === undefined) {
            this.options.enable = Hammer.defaults.enable;
        }
        if (this.options.touchAction === undefined) {
            this.options.touchAction = Hammer.defaults.touchAction;
        }
        if (this.options.cssProps) {
            this.options.cssProps = {...this.options.cssProps};
        }

        this.options.inputTarget = this.options.inputTarget || element;

        this.handlers = {};
        this.session = {};
        this.recognizers = [];
        this._recognizing = 0;
        this._batching = 0;
        this.oldCssProps = {};

        this.element = element;
        this.input = null;
        this.touchAction = new TouchAction(this, this.options.touchAction);

        toggleCssProps(this, true);

        const recognizers = this.options.recognizers;
        if (Array.isArray(recognizers) && recognizers.length) {
            const addedRecognizers = [];
            this._batching++;
            for (const item of recognizers) {
                addedRecognizers.push(this.add(new item[0](item[1])));
            }
            this._batching--;
            this.touchAction.update();
            for (let i = 0; i < recognizers.length; i++) {
                const item = recognizers[i];
                const recognizer = addedRecognizers[i];
                if (recognizer.manager === this) {
                    item[2] && recognizer.recognizeWith(item[2]);
                    item[3] && recognizer.requireFailure(item[3]);
                }
            }
        }

        this.input = createInputInstance(this);
    }

    /**
     * set options
     * @param {Object} options
     * @returns {Manager}
     */
    set(options) {
        if (!this.element) {
            return this;
        }
        const prevTouchAction = this.options.touchAction;
        if (options.cssProps !== undefined) {
            toggleCssProps(this, false);
        }
        Object.assign(this.options, options);

        // Options that need a little more setup
        if (options.cssProps !== undefined && this.options.cssProps) {
            this.options.cssProps = {...this.options.cssProps};
            toggleCssProps(this, true);
        }
        if (options.touchAction !== undefined) {
            if (typeof options.touchAction !== 'string') {
                this.options.touchAction = prevTouchAction;
            }
            this.touchAction.update();
        }
        if (options.inputTarget !== undefined && this.input) {
            this.options.inputTarget = options.inputTarget || this.element;
            this.stop(true);
            // Clean up existing event listeners and reinitialize
            this.input.destroy();
            this.input.target = this.options.inputTarget;
            this.input.init();
        }
        if ((options.enable !== undefined && !boolOrFn(this.options.enable, [this])) ||
            options.pointerTypes !== undefined) {
            this.stop(true);
            this.input?.reset();
        }
        return this;
    }

    /**
     * stop recognizing for this session.
     * This session will be discarded, when a new [input]start event is fired.
     * When forced, the recognizer cycle is stopped immediately.
     * @param {Boolean} [force]
     */
    stop(force) {
        if (force || this.session.stopped !== FORCED_STOP) {
            this.session.stopped = force ? FORCED_STOP : STOP;
        }
        if (force) {
            for (const recognizer of this.recognizers) {
                recognizer.reset();
                recognizer.state = STATE_POSSIBLE;
            }
        }
    }

    /**
     * run the recognizers!
     * called by the inputHandler function on every movement of the pointers (touches)
     * it walks through all the recognizers and tries to detect the gesture that is being made
     * @param {Object} inputData
     */
    recognize(inputData) {
        const {session} = this;
        if (session.stopped || !this.element) {
            return;
        }

        const {recognizers} = this;

        // this holds the recognizer that is being recognized.
        // so the recognizer's state needs to be BEGAN, CHANGED, ENDED or RECOGNIZED
        // if no recognizer is detecting a thing, it is set to `null`
        let curRecognizer = session.curRecognizer;

        // reset when the last recognizer is recognized, cancelled, or failed
        // or when we're in a new session
        if (!curRecognizer || (curRecognizer.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED))) {
            curRecognizer = session.curRecognizer = null;
        }

        this._recognizing++;
        try {
            for (const recognizer of recognizers) {
                if (recognizer.manager === this) {
                    // find out if we are allowed try to recognize the input for this one.
                    // 1.   allow if the session is NOT forced stopped (see the .stop() method)
                    // 2.   allow if we still haven't recognized a gesture in this session, or the this recognizer is the one
                    //      that is being recognized.
                    // 3.   allow if the recognizer is allowed to run simultaneous with the current recognized recognizer.
                    //      this can be setup with the `recognizeWith()` method on the recognizer.
                    if (session.stopped !== FORCED_STOP && ( // 1
                            !curRecognizer || recognizer === curRecognizer || // 2
                            recognizer.canRecognizeWith(curRecognizer))) { // 3
                        try {
                            recognizer.recognize(inputData);
                        } finally {
                            // keep curRecognizer consistent even if a gesture listener throws
                            curRecognizer = session.curRecognizer;
                            if (curRecognizer === recognizer && (recognizer.state & (STATE_CANCELLED | STATE_FAILED))) {
                                curRecognizer = session.curRecognizer = null;
                            } else if (!curRecognizer && recognizer.manager === this &&
                                (recognizer.state & (STATE_BEGAN | STATE_CHANGED | STATE_ENDED)) &&
                                !(recognizer.state & STATE_CANCELLED)) {
                                curRecognizer = session.curRecognizer = recognizer;
                            }
                        }
                    } else {
                        recognizer.reset();
                    }
                }
            }
        } finally {
            this._recognizing--;
        }
    }

    /**
     * get a recognizer by its event name.
     * @param {Recognizer|String} recognizer
     * @returns {Recognizer|Null}
     */
    get(recognizer) {
        if (recognizer instanceof Recognizer) {
            return recognizer;
        }

        for (const item of this.recognizers) {
            if (item.options.event == recognizer) {
                return item;
            }
        }
        return null;
    }

    /**
     * add a recognizer to the manager
     * existing recognizers with the same event name will be removed
     * @param {Recognizer|Array.<Recognizer>} recognizer
     * @returns {Recognizer|Manager}
     */
    add(recognizer) {
        if (invokeArrayArg(recognizer, 'add', this)) {
            return this;
        }

        // re-adding an already attached recognizer is a no-op (preserves links)
        const existing = this.get(recognizer.options.event);
        if (existing === recognizer) {
            return recognizer;
        }
        if (existing) {
            this.remove(existing);
        }

        // detach cleanly if moving from another manager
        if (recognizer.manager && recognizer.manager !== this) {
            recognizer.manager.remove(recognizer);
        }

        if (this._recognizing) {
            this.recognizers = this.recognizers.slice();
        }
        this.recognizers.push(recognizer);
        recognizer.manager = this;

        if (!this._batching) {
            this.touchAction.update();
        }
        return recognizer;
    }

    /**
     * remove a recognizer by name or instance
     * @param {Recognizer|String|Array.<Recognizer|String>} recognizer
     * @returns {Manager}
     */
    remove(recognizer) {
        if (invokeArrayArg(recognizer, 'remove', this)) {
            return this;
        }

        recognizer = this.get(recognizer);

        // let's make sure this recognizer exists
        if (recognizer) {
            let {recognizers} = this;
            const index = recognizers.indexOf(recognizer);

            if (index !== -1) {
                if (this._recognizing) {
                    recognizers = this.recognizers = recognizers.slice();
                }
                recognizers.splice(index, 1);
                if (this.session.curRecognizer === recognizer) {
                    this.session.curRecognizer = null;
                }
                detachRecognizerLinks(recognizer);
                recognizer.reset();
                recognizer.state = STATE_POSSIBLE;
                recognizer.manager = null;
                if (!this._batching) {
                    this.touchAction.update();
                }
            }
        }

        return this;
    }

    /**
     * bind event
     * @param {String} events
     * @param {Function} handler
     * @returns {Manager} this
     */
    on(events, handler) {
        if (events === undefined || handler === undefined) {
            return this;
        }

        const {handlers} = this;
        for (const event of splitStr(events)) {
            if (!Array.isArray(handlers[event])) {
                handlers[event] = [];
            }
            if (!handlers[event].includes(handler)) {
                handlers[event].push(handler);
            }
        }
        return this;
    }

    /**
     * unbind event, leave handler blank to remove all handlers
     * @param {String} events
     * @param {Function} [handler]
     * @returns {Manager} this
     */
    off(events, handler) {
        if (events === undefined) {
            return this;
        }

        const {handlers} = this;
        for (const event of splitStr(events)) {
            if (!Array.isArray(handlers[event])) {
                continue;
            }
            if (!handler) {
                delete handlers[event];
            } else {
                const index = handlers[event].indexOf(handler);
                if (index > -1) {
                    handlers[event].splice(index, 1);
                    if (!handlers[event].length) {
                        delete handlers[event];
                    }
                }
            }
        }
        return this;
    }

    /**
     * emit event to the listeners
     * @param {String} event
     * @param {Object} data
     */
    emit(event, data) {
        if (!this.element) {
            return;
        }
        const {domEvents} = this.options;
        let handlers = Array.isArray(this.handlers[event]) ? this.handlers[event] : null;
        if (!domEvents && !handlers?.length) {
            return;
        }

        data.type = event;
        if (!data.preventDefault) {
            data.preventDefault = () => {
                data.srcEvent.preventDefault();
            };
        }

        // we also want to trigger dom events
        if (domEvents) {
            triggerDomEvent(event, data, this.element);
            handlers = Array.isArray(this.handlers[event]) ? this.handlers[event] : null;
            if (!handlers?.length) {
                return;
            }
        }

        if (handlers.length === 1) {
            handlers[0](data);
            return;
        }
        for (const handler of handlers.slice()) {
            if (!this.element) {
                break;
            }
            handler(data);
        }
    }

    /**
     * destroy the manager and unbinds all events
     * it doesn't unbind dom events, that is the user own responsibility
     */
    destroy() {
        toggleCssProps(this, false);
        this.touchAction?.destroy();

        this.stop(true);
        for (const recognizer of this.recognizers) {
            detachRecognizerLinks(recognizer);
            recognizer.manager = null;
        }
        this.recognizers.length = 0;
        this.handlers = {};
        this.session = {};
        this.input?.destroy();
        this.input = null;
        this.element = null;
        this.options.inputTarget = null;
    }
}

/**
 * detach all incoming and outgoing requireFailure / recognizeWith links (including cross-manager links)
 * @param {Recognizer} recognizer
 */
function detachRecognizerLinks(recognizer) {
    for (const dependent of recognizer._requiredBy.slice()) {
        dependent.dropRequireFailure(recognizer);
    }
    for (const required of recognizer.requireFail.slice()) {
        recognizer.dropRequireFailure(required);
    }
    for (const sim of Object.values(recognizer.simultaneous)) {
        sim.dropRecognizeWith(recognizer);
    }
    recognizer.simultaneous = {};
}

/**
 * add/remove the css properties as defined in manager.options.cssProps
 * @param {Manager} manager
 * @param {Boolean} add
 */
function toggleCssProps(manager, add) {
    const {element} = manager;
    if (!element?.style) {
        return;
    }
    const {style} = element;
    const {oldCssProps} = manager;

    if (add) {
        const {cssProps} = manager.options;
        if (!cssProps || typeof cssProps !== 'object') {
            return;
        }
        for (const [key, value] of Object.entries(cssProps)) {
            const prop = prefixed(style, key);
            if (prop && typeof style[prop] !== 'function') {
                if (oldCssProps[prop] === undefined) {
                    oldCssProps[prop] = style[prop];
                }
                style[prop] = value;
            }
        }
    } else {
        for (const [prop, value] of Object.entries(oldCssProps)) {
            style[prop] = value || '';
        }
        manager.oldCssProps = {};
    }
}

const DOM_EVENT_INIT = {
    bubbles: true,
    cancelable: true,
    composed: true
};

/**
 * trigger dom event
 * @param {String} event
 * @param {Object} data
 * @param {EventTarget} [fallbackTarget]
 */
function triggerDomEvent(event, data, fallbackTarget) {
    const target = data.target || fallbackTarget;
    if (typeof target?.dispatchEvent !== 'function') {
        return;
    }
    const win = getWindowForElement(target);
    const EventCtor = typeof win?.Event === 'function' ? win.Event :
        (typeof Event === 'function' ? Event : null);
    if (!EventCtor) {
        return;
    }
    const gestureEvent = new EventCtor(event, DOM_EVENT_INIT);
    gestureEvent.gesture = data;
    target.dispatchEvent(gestureEvent);
}
