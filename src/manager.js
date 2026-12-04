var STOP = 1;
var FORCED_STOP = 2;

/**
 * Manager
 * @param {EventTarget} element
 * @param {Object} [options]
 * @constructor
 */
function Manager(element, options) {
    this.options = assign({}, Hammer.defaults, options);

    this.options.inputTarget = this.options.inputTarget || element;

    this._handlers = {};
    this.session = {};
    this.recognizers = [];
    this._oldCssProps = {};
    this._oldCssPriorities = {};
    this._evalOrder = null;

    this.element = element;
    this.input = null;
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
     * @param {Object} options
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
     * @param {Boolean} [force]
     */
    stop: function(force) {
        var wasStopped = this.session._stopped;
        this.session._stopped = force ? FORCED_STOP : (wasStopped || STOP);
        if (force) {
            this.session._curRecognizer = null;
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
     * @param {Object} inputData
     */
    recognize: function(inputData) {
        var session = this.session;
        if (session._stopped || !this.element) {
            return;
        }

        // run the touch-action polyfill
        this.touchAction.preventDefaults(inputData);

        // this holds the recognizer that is being recognized.
        // so the recognizer's state needs to be BEGAN, CHANGED, ENDED or RECOGNIZED
        // if no recognizer is detecting a thing, it is set to `null`
        var curRecognizer = session._curRecognizer;

        // reset when the last recognizer is recognized, cancelled, or failed (promoting any active simultaneous sibling)
        if (!curRecognizer || (curRecognizer.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED))) {
            curRecognizer = session._curRecognizer = findActiveRecognizer(this, curRecognizer);
        }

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
                curRecognizer = session._curRecognizer;
                if (curRecognizer === recognizer && (recognizer.state & (STATE_CANCELLED | STATE_FAILED))) {
                    curRecognizer = session._curRecognizer = findActiveRecognizer(this, recognizer);
                } else if (!curRecognizer && recognizer.manager === this &&
                    (isActiveRecognizer(recognizer) || (recognizer.state & STATE_ENDED))) {
                    curRecognizer = session._curRecognizer = recognizer;
                }
            } else {
                recognizer.reset();
                recognizer.state = STATE_POSSIBLE;
            }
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
            var index = recognizers.indexOf(recognizer);

            if (index !== -1) {
                recognizers.splice(index, 1);
                this._evalOrder = null;
                releaseRecognizer(this, recognizer);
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
     * @param {String} events
     * @param {Function} handler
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
     * @param {String} events
     * @param {Function} [handler]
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
     * @param {String} event
     * @param {Object} data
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
 * @returns {Array.<Recognizer>}
 */
function getEvalOrder(manager) {
    if (manager._evalOrder) {
        return manager._evalOrder;
    }
    var list = manager.recognizers;
    var order = [];
    var visited = {};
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

function isActiveRecognizer(recognizer) {
    return !recognizer._timer && !!(recognizer.state & (STATE_BEGAN | STATE_CHANGED));
}

function isBlockingRecognizer(other, idx, processedCount) {
    return isActiveRecognizer(other) ||
        (idx < processedCount && !!(other.state & STATE_ENDED) && !(other.state & STATE_CANCELLED));
}

function isBlocked(manager, recognizer, order, processedCount) {
    for (var i = 0; i < order.length; i++) {
        var other = order[i];
        if (other !== recognizer && other.manager === manager &&
            isBlockingRecognizer(other, i, processedCount) &&
            !recognizer.canRecognizeWith(other)) {
            return true;
        }
    }
    var cur = manager.session._curRecognizer;
    return !!(cur && cur !== recognizer &&
        isBlockingRecognizer(cur, 0, 1) &&
        !recognizer.canRecognizeWith(cur));
}

function findActiveRecognizer(manager, exclude) {
    var list = manager.recognizers;
    for (var i = 0; i < list.length; i++) {
        if (list[i] !== exclude && isActiveRecognizer(list[i])) {
            return list[i];
        }
    }
    return null;
}

function claimRecognizer(manager, recognizer) {
    var cur = manager.session._curRecognizer;
    if (!cur || (cur.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED))) {
        manager.session._curRecognizer = recognizer;
    }
}

function releaseRecognizer(manager, recognizer) {
    if (manager && manager.session._curRecognizer === recognizer) {
        manager.session._curRecognizer = findActiveRecognizer(manager, recognizer);
    }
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
 * @param {Boolean} add
 */
function toggleCssProps(manager, add) {
    var element = manager.element;
    if (!element.style) {
        return;
    }
    var style = element.style;
    var oldCssProps = manager._oldCssProps;
    var oldCssPriorities = manager._oldCssPriorities;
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
                    var saved = getCssProp(style, prop);
                    oldCssProps[prop] = saved[0];
                    oldCssPriorities[prop] = saved[1];
                }
                setCssProp(style, prop, cssProps[key]);
            }
        }
    } else {
        var oldKeys = Object.keys(oldCssProps);
        for (i = 0; i < oldKeys.length; i++) {
            prop = oldKeys[i];
            setCssProp(style, prop, oldCssProps[prop], oldCssPriorities[prop]);
        }
        manager._oldCssProps = {};
        manager._oldCssPriorities = {};
    }
}

var DOM_EVENT_INIT = {
    bubbles: true,
    cancelable: true,
    composed: true
};

/**
 * trigger dom event
 * @param {String} event
 * @param {Object} data
 */
function triggerDomEvent(event, data) {
    var target = data.target;
    var win = getWindowForElement(target);
    var gestureEvent;
    if (typeof win.Event === TYPE_FUNCTION) {
        gestureEvent = new win.Event(event, DOM_EVENT_INIT);
    } else {
        gestureEvent = win.document.createEvent('Event');
        gestureEvent.initEvent(event, true, true);
    }
    gestureEvent.gesture = data;
    target.dispatchEvent(gestureEvent);
}
