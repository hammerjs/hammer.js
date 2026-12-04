var STOP = 1;
var FORCED_STOP = 2;

/**
 * @typedef {(input: HammerInput) => void} HammerListener
 * @typedef {Event & { gesture: HammerInput }} HammerDomEvent
 */

/**
 * Manager
 * @param {EventTarget} element
 * @param {ManagerOptions} [options]
 * @constructor
 */
function Manager(element, options) {
    this.options = assign({}, Hammer.defaults, options);

    this.options.inputTarget = this.options.inputTarget || element;

    /** @type {Record<string, HammerListener[]>} */
    this._handlers = {};
    /** @type {HammerSession} */
    this.session = {};
    /** @type {Recognizer[]} */
    this.recognizers = [];
    /** @type {Record<string, CssPropBackup>} */
    this._oldCssProps = {};
    /** @type {Recognizer[]|null} */
    this._evalOrder = null;

    /** @type {EventTarget|null} */
    this.element = element;
    /** @type {Input|null} */
    this.input = null;
    /** @type {TouchAction|null} */
    this.touchAction = null;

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

    this.touchAction = new TouchAction(this, this.options.touchAction);
    this.input = createInputInstance(this);
}

Manager.prototype = {
    constructor: Manager,

    /**
     * set options
     * @this {Manager}
     * @param {ManagerOptions} options
     * @returns {Manager}
     */
    set: function(options) {
        var cssPropsChanged = options.cssProps !== undefined;
        if (cssPropsChanged) {
            restoreTouchActionStyle(this.touchAction);
            this.touchAction._appliedNative = false;
            toggleCssProps(this, false);
        }

        assign(this.options, options);

        if (cssPropsChanged) {
            toggleCssProps(this, true);
        }

        var enabled;
        var needsReset = false;
        if (options.enable !== undefined) {
            enabled = boolOrFn(this.options.enable, [this]);
            this._wasDisabled = !enabled;
            if (!enabled) {
                needsReset = true;
            }
        }
        if (cssPropsChanged || options.touchAction !== undefined || options.enable !== undefined) {
            this.touchAction.update(enabled);
        }
        if (options.pointerTypes !== undefined) {
            needsReset = true;
        }
        if (options.inputTarget !== undefined) {
            this.options.inputTarget = options.inputTarget || this.element;
            this.stop(true);
            // Clean up existing event listeners and reinitialize
            this.input.destroy();
            this.input.target = this.options.inputTarget;
            this.input.init();
            needsReset = false;
        }
        if (needsReset) {
            this.stop(true);
            this.input.reset();
        }
        return this;
    },

    /**
     * stop recognizing for this session.
     * This session will be discarded, when a new [input]start event is fired.
     * When forced, the recognizer cycle is stopped immediately.
     * @this {Manager}
     * @param {boolean} [force]
     */
    stop: function(force) {
        var wasStopped = this.session._stopped;
        this.session._stopped = force ? FORCED_STOP : (wasStopped || STOP);
        if (force) {
            each(this.recognizers, function(recognizer) {
                recognizer.reset();
                recognizer.state = STATE_POSSIBLE;
            });
        }
        if (!wasStopped && this.touchAction && this.element) {
            this.touchAction.update();
        }
    },

    /**
     * run the recognizers!
     * called by the inputHandler function on every movement of the pointers (touches)
     * it walks through all the recognizers and tries to detect the gesture that is being made
     * @this {Manager}
     * @param {HammerInput} inputData
     */
    recognize: function(inputData) {
        var session = this.session;
        if (session._stopped || !this.element) {
            return;
        }

        // run the touch-action polyfill
        this.touchAction.preventDefaults(inputData);

        var order = getEvalOrder(this);
        for (var i = 0; i < order.length; i++) {
            if (this.session !== session || session._stopped === FORCED_STOP) {
                break;
            }
            var recognizer = order[i];
            if (recognizer.manager !== this) {
                continue;
            }
            if (!isBlocked(this, recognizer, order, i)) {
                recognizer.recognize(inputData);
            } else {
                recognizer.reset();
                recognizer.state = STATE_POSSIBLE;
            }
        }
    },

    /**
     * get a recognizer by its event name.
     * @this {Manager}
     * @param {RecognizerRef} recognizer
     * @returns {Recognizer|null}
     */
    get: function(recognizer) {
        if (recognizer instanceof Recognizer) {
            return /** @type {Recognizer} */ (recognizer);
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
     * @this {Manager}
     * @param {Recognizer|Recognizer[]} recognizer
     * @returns {Recognizer|Manager}
     */
    add: function(recognizer) {
        if (invokeArrayArg(recognizer, 'add', this)) {
            return this;
        }

        if (recognizer.manager === this) {
            return recognizer;
        }

        // remove existing
        var existing = recognizer.options.event ? this.get(recognizer.options.event) : null;
        if (existing) {
            this.remove(existing);
        }
        if (recognizer.manager) {
            recognizer.manager.remove(recognizer);
        }

        this.recognizers.push(recognizer);
        recognizer.manager = this;
        this._evalOrder = null;

        if (this.touchAction) {
            this.touchAction.update();
        }
        return recognizer;
    },

    /**
     * remove a recognizer by name or instance
     * @this {Manager}
     * @param {RecognizerRef|RecognizerRef[]} recognizer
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
            var index = recognizers.indexOf(recognizer);

            if (index !== -1) {
                recognizers.splice(index, 1);
                this._evalOrder = null;
                detachRecognizerLinks(recognizer);
                recognizer.manager = null;
                recognizer.reset();
                recognizer.state = STATE_POSSIBLE;
                if (this.touchAction) {
                    this.touchAction.update();
                }
            }
        }

        return this;
    },

    /**
     * bind event
     * @this {Manager}
     * @param {string} events
     * @param {HammerListener} handler
     * @returns {Manager} this
     */
    on: function(events, handler) {
        var handlers = this._handlers;
        each(splitStr(events), function(event) {
            handlers[event] = handlers[event] || [];
            if (handlers[event].indexOf(handler) < 0) {
                handlers[event].push(handler);
            }
        });
        return this;
    },

    /**
     * unbind event, leave handler blank to remove all handlers
     * @this {Manager}
     * @param {string} events
     * @param {HammerListener} [handler]
     * @returns {Manager} this
     */
    off: function(events, handler) {
        var handlers = this._handlers;
        each(splitStr(events), function(event) {
            if (!handler) {
                delete handlers[event];
            } else if (handlers[event]) {
                var index = handlers[event].indexOf(handler);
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
     * @this {Manager}
     * @param {string} event
     * @param {HammerInput} data
     */
    emit: function(event, data) {
        var domEvents = this.options.domEvents;
        var handlers = this._handlers[event];
        if (!domEvents && !handlers) {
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
            triggerDomEvent(event, data);
            handlers = this._handlers[event];
            if (!handlers) {
                return;
            }
        }

        if (handlers.length === 1) {
            handlers[0](data);
            return;
        }
        handlers = handlers.slice();
        var i = 0;
        while (i < handlers.length && this.element) {
            var cur = this._handlers[event];
            if (cur && cur.indexOf(handlers[i]) > -1) {
                handlers[i](data);
            }
            i++;
        }
    },

    /**
     * destroy the manager and unbinds all events
     * it doesn't unbind dom events, that is the user own responsibility
     * @this {Manager}
     */
    destroy: function() {
        if (!this.element) {
            return;
        }
        this.touchAction.destroy();
        toggleCssProps(this, false);
        this.element = null;

        each(this.recognizers, function(recognizer) {
            detachRecognizerLinks(recognizer);
            recognizer.manager = null;
        });
        this.stop(true);
        this.recognizers.length = 0;
        this._evalOrder = null;
        this._handlers = {};
        this.session = {};
        this.input.destroy();
        this.input = null;
        this.options.inputTarget = null;
    }
};

/**
 * compute cached topological evaluation order so same-manager requireFailure blockers run before dependents
 * @param {Manager} manager
 * @returns {Recognizer[]}
 */
function getEvalOrder(manager) {
    if (manager._evalOrder) {
        return manager._evalOrder;
    }
    var list = manager.recognizers;
    var order = [];
    var visited = {};
    /**
     * depth-first visit helper for topological recognizer ordering
     * @param {Recognizer} rec
     */
    function visit(rec) {
        if (visited[rec._id]) {
            return;
        }
        visited[rec._id] = true;
        for (var j = 0; j < rec._requireFail.length; j++) {
            var req = rec._requireFail[j];
            if (req.manager === manager) {
                visit(req);
            }
        }
        order.push(rec);
    }
    for (var i = 0; i < list.length; i++) {
        visit(list[i]);
    }
    return (manager._evalOrder = order);
}

/**
 * check whether a recognizer is currently active (began or changed without a pending timer)
 * @param {Recognizer} recognizer
 * @returns {boolean}
 */
function isActiveRecognizer(recognizer) {
    return !recognizer._timer && !!(recognizer.state & (STATE_BEGAN | STATE_CHANGED));
}

/**
 * check whether another recognizer in the evaluation list blocks recognition during this cycle
 * @param {Recognizer} other
 * @param {number} idx
 * @param {number} processedCount
 * @returns {boolean}
 */
function isBlockingRecognizer(other, idx, processedCount) {
    return isActiveRecognizer(other) || (idx < processedCount && !!(other.state & STATE_ENDED));
}

/**
 * check whether any non-simultaneous recognizer on the manager blocks the given recognizer
 * @param {Manager} manager
 * @param {Recognizer} recognizer
 * @param {Recognizer[]} order
 * @param {number} processedCount
 * @returns {boolean}
 */
function isBlocked(manager, recognizer, order, processedCount) {
    for (var i = 0; i < order.length; i++) {
        var other = order[i];
        if (other !== recognizer && other.manager === manager &&
            isBlockingRecognizer(other, i, processedCount) &&
            !recognizer.canRecognizeWith(other)) {
            return true;
        }
    }
    return false;
}

/**
 * detach all incoming and outgoing requireFailure / recognizeWith links (including cross-manager links)
 * @param {Recognizer} recognizer
 */
function detachRecognizerLinks(recognizer) {
    while (recognizer._requiredBy.length) {
        recognizer._requiredBy[0].dropRequireFailure(recognizer);
    }
    while (recognizer._requireFail.length) {
        recognizer.dropRequireFailure(recognizer._requireFail[0]);
    }
    var simKeys = Object.keys(recognizer._simultaneous);
    for (var i = 0; i < simKeys.length; i++) {
        delete recognizer._simultaneous[simKeys[i]]._simultaneous[recognizer._id];
    }
    recognizer._simultaneous = {};
}

/**
 * add/remove the css properties as defined in manager.options.cssProps
 * @param {Manager} manager
 * @param {boolean} add
 */
function toggleCssProps(manager, add) {
    var element = manager.element;
    if (!element.style) {
        return;
    }
    var style = element.style;
    var oldCssProps = manager._oldCssProps;
    var i, prop;

    if (add) {
        var cssProps = manager.options.cssProps;
        if (!cssProps) {
            return;
        }
        var keys = Object.keys(cssProps);
        for (i = 0; i < keys.length; i++) {
            var key = keys[i];
            prop = prefixed(style, key);
            if (prop) {
                if (!hasOwn.call(oldCssProps, prop)) {
                    oldCssProps[prop] = getCssProp(style, prop);
                }
                setCssProp(style, prop, cssProps[key]);
            }
        }
    } else {
        var oldKeys = Object.keys(oldCssProps);
        for (i = 0; i < oldKeys.length; i++) {
            prop = oldKeys[i];
            var saved = oldCssProps[prop];
            setCssProp(style, prop, saved[0], saved[1]);
        }
        manager._oldCssProps = {};
    }
}

/** @type {EventInit} */
var DOM_EVENT_INIT = {
    bubbles: true,
    cancelable: true,
    composed: true
};

/**
 * trigger dom event
 * @param {string} event
 * @param {HammerInput} data
 */
function triggerDomEvent(event, data) {
    var target = data.target;
    var win = getWindowForElement(target);
    /** @type {HammerDomEvent} */
    var gestureEvent;
    if (typeof win.Event === TYPE_FUNCTION) {
        gestureEvent = /** @type {HammerDomEvent} */ (new win.Event(event, DOM_EVENT_INIT));
    } else {
        gestureEvent = /** @type {HammerDomEvent} */ (win.document.createEvent('Event'));
        gestureEvent.initEvent(event, true, true);
    }
    gestureEvent.gesture = data;
    target.dispatchEvent(gestureEvent);
}
