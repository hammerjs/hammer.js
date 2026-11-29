var STOP = 1;
var FORCED_STOP = 2;

/**
 * Manager
 * @param {EventTarget} element
 * @param {Object} [options]
 * @constructor
 */
function Manager(element, options) {
    this.options = assign({}, Hammer.defaults, options || {});
    this.options.enable = ifUndefined(this.options.enable, Hammer.defaults.enable);
    this.options.touchAction = ifUndefined(this.options.touchAction, Hammer.defaults.touchAction);
    if (this.options.cssProps) {
        this.options.cssProps = assign({}, this.options.cssProps);
    }

    this.options.inputTarget = this.options.inputTarget || element;

    this.handlers = Object.create(null);
    this.session = {};
    this.recognizers = [];
    this._recognizing = 0;
    this.oldCssProps = Object.create(null);

    this.element = element;
    this.input = null;
    this.touchAction = new TouchAction(this, this.options.touchAction);

    toggleCssProps(this, true);

    var addedRecognizers = [];
    each(this.options.recognizers, function(item) {
        addedRecognizers.push(this.add(new (item[0])(item[1])));
    }, this);
    each(this.options.recognizers, function(item, i) {
        var recognizer = addedRecognizers[i];
        if (recognizer.manager === this) {
            item[2] && recognizer.recognizeWith(item[2]);
            item[3] && recognizer.requireFailure(item[3]);
        }
    }, this);

    this.input = createInputInstance(this);
}

Manager.prototype = {
    constructor: Manager,

    /**
     * set options
     * @param {Object} options
     * @returns {Manager}
     */
    set: function(options) {
        if (!this.element) {
            return this;
        }
        var prevTouchAction = this.options.touchAction;
        if (options.cssProps !== undefined) {
            toggleCssProps(this, false);
        }
        assign(this.options, options);

        // Options that need a little more setup
        if (options.cssProps !== undefined && this.options.cssProps) {
            this.options.cssProps = assign({}, this.options.cssProps);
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
            this.input && this.input.reset();
        }
        return this;
    },

    /**
     * stop recognizing for this session.
     * This session will be discarded, when a new [input]start event is fired.
     * When forced, the recognizer cycle is stopped immediately.
     * @param {Boolean} [force]
     */
    stop: function(force) {
        if (force || this.session.stopped !== FORCED_STOP) {
            this.session.stopped = force ? FORCED_STOP : STOP;
        }
        if (force) {
            each(this.recognizers, function(recognizer) {
                recognizer.reset();
                recognizer.state = STATE_POSSIBLE;
            });
        }
    },

    /**
     * run the recognizers!
     * called by the inputHandler function on every movement of the pointers (touches)
     * it walks through all the recognizers and tries to detect the gesture that is being made
     * @param {Object} inputData
     */
    recognize: function(inputData) {
        var session = this.session;
        if (session.stopped || !this.element) {
            return;
        }

        // run the touch-action polyfill
        this.touchAction.preventDefaults(inputData);

        var recognizer;
        var recognizers = this.recognizers;

        // this holds the recognizer that is being recognized.
        // so the recognizer's state needs to be BEGAN, CHANGED, ENDED or RECOGNIZED
        // if no recognizer is detecting a thing, it is set to `null`
        var curRecognizer = session.curRecognizer;

        // reset when the last recognizer is recognized, cancelled, or failed
        // or when we're in a new session
        if (!curRecognizer || (curRecognizer.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED))) {
            curRecognizer = session.curRecognizer = null;
        }

        this._recognizing++;
        try {
            var i = 0;
            while (i < recognizers.length) {
                recognizer = recognizers[i];
                if (recognizer.manager === this) {
                    // find out if we are allowed try to recognize the input for this one.
                    // 1.   allow if the session is NOT forced stopped (see the .stop() method)
                    // 2.   allow if we still haven't recognized a gesture in this session, or the this recognizer is the one
                    //      that is being recognized.
                    // 3.   allow if the recognizer is allowed to run simultaneous with the current recognized recognizer.
                    //      this can be setup with the `recognizeWith()` method on the recognizer.
                    if (session.stopped !== FORCED_STOP && ( // 1
                            !curRecognizer || recognizer == curRecognizer || // 2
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
                i++;
            }
        } finally {
            this._recognizing--;
        }
    },

    /**
     * get a recognizer by its event name.
     * @param {Recognizer|String} recognizer
     * @returns {Recognizer|Null}
     */
    get: function(recognizer) {
        if (recognizer instanceof Recognizer) {
            return recognizer;
        }

        var recognizers = this.recognizers;
        for (var i = 0; i < recognizers.length; i++) {
            if (recognizers[i].options.event == recognizer) {
                return recognizers[i];
            }
        }
        return null;
    },

    /**
     * add a recognizer to the manager
     * existing recognizers with the same event name will be removed
     * @param {Recognizer|Array.<Recognizer>} recognizer
     * @returns {Recognizer|Manager}
     */
    add: function(recognizer) {
        if (invokeArrayArg(recognizer, 'add', this)) {
            return this;
        }

        // re-adding an already attached recognizer is a no-op (preserves links)
        var existing = this.get(recognizer.options.event);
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

        this.touchAction.update();
        return recognizer;
    },

    /**
     * remove a recognizer by name or instance
     * @param {Recognizer|String|Array.<Recognizer|String>} recognizer
     * @returns {Manager}
     */
    remove: function(recognizer) {
        if (invokeArrayArg(recognizer, 'remove', this)) {
            return this;
        }

        recognizer = this.get(recognizer);

        // let's make sure this recognizer exists
        if (recognizer) {
            var recognizers = this.recognizers;
            var index = inArray(recognizers, recognizer);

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
                this.touchAction.update();
            }
        }

        return this;
    },

    /**
     * bind event
     * @param {String} events
     * @param {Function} handler
     * @returns {Manager} this
     */
    on: function(events, handler) {
        if (events === undefined || handler === undefined) {
            return this;
        }

        var handlers = this.handlers;
        each(splitStr(events), function(event) {
            handlers[event] = handlers[event] || [];
            if (inArray(handlers[event], handler) < 0) {
                handlers[event].push(handler);
            }
        });
        return this;
    },

    /**
     * unbind event, leave handler blank to remove all handlers
     * @param {String} events
     * @param {Function} [handler]
     * @returns {Manager} this
     */
    off: function(events, handler) {
        if (events === undefined) {
            return this;
        }

        var handlers = this.handlers;
        each(splitStr(events), function(event) {
            if (!handler) {
                delete handlers[event];
            } else if (handlers[event]) {
                var index = inArray(handlers[event], handler);
                if (index > -1) {
                    handlers[event].splice(index, 1);
                    if (!handlers[event].length) {
                        delete handlers[event];
                    }
                }
            }
        });
        return this;
    },

    /**
     * emit event to the listeners
     * @param {String} event
     * @param {Object} data
     */
    emit: function(event, data) {
        if (!this.element) {
            return;
        }
        var domEvents = this.options.domEvents;
        var handlers = this.handlers[event];
        if (!domEvents && (!handlers || !handlers.length)) {
            return;
        }

        data.type = event;
        if (!data.preventDefault) {
            data.preventDefault = function() {
                data.srcEvent.preventDefault();
            };
        }

        // we also want to trigger dom events
        if (domEvents) {
            triggerDomEvent(event, data, this.element);
            handlers = this.handlers[event];
            if (!handlers || !handlers.length) {
                return;
            }
        }

        handlers = handlers.slice();
        var i = 0;
        while (i < handlers.length && this.element) {
            handlers[i](data);
            i++;
        }
    },

    /**
     * destroy the manager and unbinds all events
     * it doesn't unbind dom events, that is the user own responsibility
     */
    destroy: function() {
        toggleCssProps(this, false);
        this.touchAction && this.touchAction.destroy();

        this.stop(true);
        each(this.recognizers, function(recognizer) {
            detachRecognizerLinks(recognizer);
            recognizer.manager = null;
        });
        this.recognizers.length = 0;
        this.handlers = Object.create(null);
        this.session = {};
        this.input && this.input.destroy();
        this.input = null;
        this.element = null;
        this.options.inputTarget = null;
    }
};

/**
 * detach all incoming and outgoing requireFailure / recognizeWith links (including cross-manager links)
 * @param {Recognizer} recognizer
 */
function detachRecognizerLinks(recognizer) {
    each(recognizer._requiredBy.slice(), function(dependent) {
        dependent.dropRequireFailure(recognizer);
    });
    each(recognizer.requireFail.slice(), function(required) {
        recognizer.dropRequireFailure(required);
    });
    var simKeys = Object.keys(recognizer.simultaneous);
    for (var i = 0; i < simKeys.length; i++) {
        recognizer.simultaneous[simKeys[i]].dropRecognizeWith(recognizer);
    }
    recognizer.simultaneous = Object.create(null);
}

var DISALLOWED_CSS_PROPS = assign(Object.create(null), {
    cssText: true,
    length: true,
    parentRule: true
});

/**
 * add/remove the css properties as defined in manager.options.cssProps
 * @param {Manager} manager
 * @param {Boolean} add
 */
function toggleCssProps(manager, add) {
    var element = manager.element;
    if (!element || !element.style) {
        return;
    }
    var style = element.style;
    var oldCssProps = manager.oldCssProps;
    var i, prop;

    if (add) {
        var cssProps = manager.options.cssProps;
        if (!cssProps || typeof cssProps !== 'object') {
            return;
        }
        var keys = Object.keys(cssProps);
        var toApply = [];
        for (i = 0; i < keys.length; i++) {
            prop = prefixed(style, keys[i]);
            if (prop && !DISALLOWED_CSS_PROPS[prop] && typeof style[prop] !== TYPE_FUNCTION) {
                if (!(prop in oldCssProps)) {
                    oldCssProps[prop] = style[prop];
                }
                toApply.push(prop, cssProps[keys[i]]);
            }
        }
        for (i = 0; i < toApply.length; i += 2) {
            style[toApply[i]] = toApply[i + 1];
        }
    } else {
        var oldKeys = Object.keys(oldCssProps);
        for (i = 0; i < oldKeys.length; i++) {
            prop = oldKeys[i];
            if (!DISALLOWED_CSS_PROPS[prop] && typeof style[prop] !== TYPE_FUNCTION) {
                style[prop] = oldCssProps[prop] || '';
            }
        }
        manager.oldCssProps = Object.create(null);
    }
}

/**
 * trigger dom event
 * @param {String} event
 * @param {Object} data
 * @param {EventTarget} [fallbackTarget]
 */
function triggerDomEvent(event, data, fallbackTarget) {
    var target = data.target || fallbackTarget;
    if (!target || typeof target.dispatchEvent !== TYPE_FUNCTION) {
        return;
    }
    var win = getWindowForElement(target);
    var EventCtor = (win && typeof win.Event === TYPE_FUNCTION) ? win.Event :
        (typeof Event === TYPE_FUNCTION ? Event : null);
    var gestureEvent;
    if (EventCtor) {
        gestureEvent = new EventCtor(event, {
            bubbles: true,
            cancelable: true,
            composed: true
        });
    } else {
        var doc = (target.nodeType === 9) ? target : (target.ownerDocument || document);
        gestureEvent = doc.createEvent('Event');
        gestureEvent.initEvent(event, true, true);
    }
    gestureEvent.gesture = data;
    target.dispatchEvent(gestureEvent);
}
