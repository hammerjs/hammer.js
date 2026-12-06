var MOBILE_REGEX = /mobile|tablet|ip(ad|hone|od)|android/i;

var SUPPORT_TOUCH = ('ontouchstart' in window);
var SUPPORT_POINTER_EVENTS = prefixed(window, 'PointerEvent') !== undefined;
var SUPPORT_ONLY_TOUCH = SUPPORT_TOUCH && MOBILE_REGEX.test((window.navigator && window.navigator.userAgent) || '');

var INPUT_TYPE_TOUCH = 'touch';
var INPUT_TYPE_PEN = 'pen';
var INPUT_TYPE_MOUSE = 'mouse';
var INPUT_TYPE_KINECT = 'kinect';

/**
 * comparator to sort Touch objects in ascending identifier order
 * @param {Touch} a
 * @param {Touch} b
 * @returns {number}
 */
function compareTouchIdentifier(a, b) {
    return a.identifier - b.identifier;
}

/** @type {1} */
var INPUT_START = 1;
/** @type {2} */
var INPUT_MOVE = 2;
/** @type {4} */
var INPUT_END = 4;
/** @type {8} */
var INPUT_CANCEL = 8;

/** @type {Record<string, InputEventType>} */
var TOUCH_INPUT_MAP = assign(Object.create(null), {
    touchstart: INPUT_START,
    touchmove: INPUT_MOVE,
    touchend: INPUT_END,
    touchcancel: INPUT_CANCEL
});

var DIRECTION_NONE = 1;
var DIRECTION_LEFT = 2;
var DIRECTION_RIGHT = 4;
var DIRECTION_UP = 8;
var DIRECTION_DOWN = 16;

var DIRECTION_HORIZONTAL = DIRECTION_LEFT | DIRECTION_RIGHT;
var DIRECTION_VERTICAL = DIRECTION_UP | DIRECTION_DOWN;
var DIRECTION_ALL = DIRECTION_HORIZONTAL | DIRECTION_VERTICAL;

/** @type {[string, string]} */
var PROPS_XY = ['x', 'y'];
/** @type {[string, string]} */
var PROPS_CLIENT_XY = ['clientX', 'clientY'];

/**
 * create new input type manager
 * @param {Manager} manager
 * @param {InputCallback} callback
 * @constructor
 */
function Input(manager, callback) {
    var self = this;
    this.manager = manager;
    this.callback = callback;
    this.element = manager.element;
    this.target = manager.options.inputTarget;

    // smaller wrapper around the handler, for the scope and the enabled state of the manager,
    // so when disabled the input events are completely bypassed.
    this.domHandler = function(ev) {
        if (!manager.element) {
            return;
        }
        var enable = manager.options.enable;
        if (typeof enable === TYPE_FUNCTION ? /** @type {(m: Manager) => boolean} */ (enable).call(manager, manager) : enable) {
            if (!manager.element) {
                return;
            }
            if (manager._wasDisabled) {
                manager._wasDisabled = false;
                if (manager.touchAction) {
                    manager.touchAction.update(true);
                    if (!manager.element) {
                        return;
                    }
                }
            }
            self.handler(ev);
        } else if (!manager._wasDisabled && manager.element) {
            manager._wasDisabled = true;
            var wasStopped = manager.session.stopped;
            manager.stop(true);
            if (wasStopped && manager.touchAction && manager.element) {
                manager.touchAction.update(false);
            }
            manager.input && manager.input.reset();
            flushPendingTouchSync(manager);
        }
    };

    this.init();

}

Input.prototype = {
    constructor: Input,

    /**
     * should handle the inputEvent data and trigger the callback
     * @virtual
     * @param {Event} ev
     */
    handler: function(ev) { },

    /**
     * clear any tracked active pointer state
     * @virtual
     */
    reset: function() { },

    /**
     * bind the events
     * @this {Input}
     */
    init: function() {
        var touchOpts = ((this.evTarget && this.evTarget.indexOf('touch') > -1) ||
            (this.evWin && this.evWin.indexOf('touch') > -1)) ? getTouchListenerOptions(this.manager) : false;
        this._touchOpts = touchOpts;
        this._pendingTouchSync = false;
        this._evWinTarget = null;
        this.evEl && addEventListeners(this.element, this.evEl, this.domHandler);
        this.evTarget && addInputListeners(this.target, this.evTarget, this.domHandler, touchOpts);
        if (this._useTouchFallback) {
            syncPointerTouchFallback(this.manager, this);
        }
        if (this.evWin && !this._lazyWin) {
            bindWindowEvents(this);
        }
    },

    /**
     * unbind the events
     * @this {Input}
     */
    destroy: function() {
        this.reset();
        this.evEl && removeEventListeners(this.element, this.evEl, this.domHandler);
        this.evTarget && removeEventListeners(this.target, this.evTarget, this.domHandler);
        if (this._touchFallback) {
            this._touchFallbackTarget.removeEventListener('touchmove', this._touchFallback, false);
            this._touchFallback = null;
            this._touchFallbackTarget = null;
        }
        unbindWindowEvents(this);
    }
};

/**
 * lazily attach window (and optional document visibilitychange) listeners for active gestures
 * @param {Input} input
 */
function bindWindowEvents(input) {
    if (input._evWinTarget || !input.evWin) {
        return;
    }
    var win = getWindowForElement(input.target || input.element);
    input._evWinTarget = win;
    addInputListeners(win, input.evWin, input.domHandler, input._touchOpts);
    if (input._visChange && win.document) {
        win.document.addEventListener('visibilitychange', input.domHandler, false);
    }
}

/**
 * detach active window (and optional document visibilitychange) listeners
 * @param {Input} input
 */
function unbindWindowEvents(input) {
    var win = input._evWinTarget;
    if (!win) {
        return;
    }
    removeEventListeners(win, input.evWin, input.domHandler);
    if (input._visChange && win.document) {
        win.document.removeEventListener('visibilitychange', input.domHandler, false);
    }
    input._evWinTarget = null;
}

/**
 * invoke input callback with normalized event payload
 * @param {Input} input
 * @param {InputEventType} eventType
 * @param {PointerLike[]} pointers
 * @param {PointerLike[]} changedPointers
 * @param {PointerType} pointerType
 * @param {SourceEvent} srcEvent
 */
function emitInput(input, eventType, pointers, changedPointers, pointerType, srcEvent) {
    input.callback(input.manager, eventType, {
        pointers: pointers,
        changedPointers: changedPointers,
        pointerType: pointerType,
        srcEvent: srcEvent
    });
}

/**
 * verify the manager is still live, enabled, targeting the same element, and allowing pointerType after a cancel emit
 * @param {Input} input
 * @param {EventTarget} prevTarget
 * @param {PointerType} pointerType
 * @returns {boolean}
 */
function canContinueAfterCancel(input, prevTarget, pointerType) {
    var manager = input.manager;
    return !!(manager.element && input.target === prevTarget &&
        isAllowedPointerType(manager, pointerType) &&
        boolOrFn(manager.options.enable, [manager]) &&
        manager.element && input.target === prevTarget);
}

/**
 * classify window-level blur / visibilitychange / dragstart cancellation events
 * @param {Event} ev
 * @returns {-1|0|1} 0 if unrelated, -1 if ignored, 1 if active gesture should cancel
 */
function checkWindowCancel(ev) {
    var type = ev.type;
    if (type !== 'blur' && type !== 'visibilitychange' && type !== 'dragstart') {
        return 0;
    }
    if (type === 'visibilitychange') {
        var vis = /** @type {any} */ (ev.target).visibilityState;
        if (typeof vis !== 'string') {
            vis = readDomProp(ev.target, NATIVE_VISIBILITY_STATE, 'visibilityState');
        }
        return vis === 'hidden' ? 1 : -1;
    }
    if (type === 'dragstart' && ev.defaultPrevented) {
        return -1;
    }
    return 1;
}

/**
 * bind input DOM listeners, applying passive touch options only to scroll-blocking touchstart/touchmove
 * @param {EventTarget} target
 * @param {string} types
 * @param {EventListener} handler
 * @param {ListenerOptions} touchOptions
 */
function addInputListeners(target, types, handler, touchOptions) {
    each(splitStr(types), function(type) {
        var opts = (touchOptions && (type === 'touchstart' || type === 'touchmove')) ? touchOptions : false;
        target.addEventListener(type, handler, opts);
    });
}

/**
 * sync auxiliary non-passive touchmove listener for PointerEventInput when native touch-action is unavailable
 * (per W3C Pointer Events L2/L3, PointerEvent.preventDefault() does not suppress touch scrolling or pinch-zoom)
 * @param {Manager} manager
 * @param {Input} input
 */
function syncPointerTouchFallback(manager, input) {
    var touchAction = manager.touchAction;
    var needsFallback = !!(SUPPORT_TOUCH && touchAction && !touchAction.appliedNative && touchAction._flags);
    var handler = input._touchFallback;
    if (needsFallback && !handler) {
        handler = function(ev) {
            if (manager.session.prevented && ev.cancelable !== false) {
                ev.preventDefault();
            }
        };
        input._touchFallback = handler;
        input._touchFallbackTarget = input.target;
        input.target.addEventListener('touchmove', handler, NON_PASSIVE_LISTENER_OPTIONS);
    } else if (!needsFallback && handler) {
        input._touchFallbackTarget.removeEventListener('touchmove', handler, false);
        input._touchFallback = null;
        input._touchFallbackTarget = null;
    }
}

/**
 * rebind touch input DOM listeners without resetting active pointer tracking (used when QuickScale arms mid-session)
 * @param {Input} touchInput
 */
function rebindInputListeners(touchInput) {
    touchInput.evEl && removeEventListeners(touchInput.element, touchInput.evEl, touchInput.domHandler);
    touchInput.evTarget && removeEventListeners(touchInput.target, touchInput.evTarget, touchInput.domHandler);
    unbindWindowEvents(touchInput);
    touchInput.init();
}

/**
 * flush any deferred non-passive -> passive touch listener downgrade once a session ends or is forcibly disabled
 * @param {Manager} manager
 */
function flushPendingTouchSync(manager) {
    var touchInput = manager.input && (manager.input.touch || manager.input);
    if (touchInput && touchInput._pendingTouchSync) {
        syncTouchListeners(manager, true);
    }
}

/**
 * rebind touch input listeners when resolved touch-action passive-ness changes
 * @param {Manager} manager
 * @param {boolean} [force] bypass active-session deferral (e.g. after disable/stop reset)
 */
function syncTouchListeners(manager, force) {
    var input = manager.input;
    if (!input || !manager.element) {
        return;
    }
    if (input._useTouchFallback) {
        syncPointerTouchFallback(manager, input);
        return;
    }
    var touchInput = input.touch || input;
    if (!touchInput._touchOpts) {
        return;
    }
    var nextOpts = getTouchListenerOptions(manager);
    if (touchInput._touchOpts !== nextOpts) {
        // Defer non-passive -> passive downgrades while a session is active so mid-session
        // disarming (e.g. QuickScale on document/window) does not wipe active touch pointers.
        if (!force && manager.session.prevInput && manager.session.stopped !== FORCED_STOP && nextOpts === PASSIVE_LISTENER_OPTIONS) {
            touchInput._pendingTouchSync = true;
            return;
        }
        touchInput._pendingTouchSync = false;
        if (manager._preserveTouchOnSync) {
            rebindInputListeners(touchInput);
            return;
        }
        if (manager.session.prevInput) {
            manager.stop(true);
            if (!manager.element || manager.input !== input) {
                return;
            }
        }
        if (input !== touchInput) {
            input.reset();
        }
        touchInput.destroy();
        touchInput.init();
    } else {
        touchInput._pendingTouchSync = false;
    }
}

/**
 * select passive vs non-passive listener options for scroll-blocking touch events
 * @param {Manager} manager
 * @returns {ListenerOptions}
 */
function getTouchListenerOptions(manager) {
    var touchAction = manager.touchAction;
    if (touchAction.appliedNative || !touchAction._flags) {
        return PASSIVE_LISTENER_OPTIONS;
    }
    return NON_PASSIVE_LISTENER_OPTIONS;
}

/**
 * create new input type manager
 * called by the Manager constructor
 * @param {Manager} manager
 * @returns {Input}
 */
function createInputInstance(manager) {
    var Type;
    var inputClass = manager.options.inputClass;

    if (inputClass) {
        Type = inputClass;
    } else if (SUPPORT_POINTER_EVENTS) {
        Type = PointerEventInput;
    } else if (SUPPORT_ONLY_TOUCH) {
        Type = TouchInput;
    } else if (!SUPPORT_TOUCH) {
        Type = MouseInput;
    } else {
        Type = TouchMouseInput;
    }
    return new (/** @type {any} */ (Type))(manager, inputHandler);
}

/**
 * check whether a pointerType is allowed by manager.options.pointerTypes
 * @param {Manager} manager
 * @param {PointerType} pointerType
 * @returns {boolean}
 */
function isAllowedPointerType(manager, pointerType) {
    var allowed = manager.options.pointerTypes;
    return !allowed || allowed.indexOf(pointerType) > -1;
}

/**
 * handle input events
 * @param {Manager} manager
 * @param {InputEventType} eventType
 * @param {RawInputData} rawInput
 */
function inputHandler(manager, eventType, rawInput) {
    var input = /** @type {HammerInput} */ (rawInput);
    var pointersLen = input.pointers.length;
    var changedPointersLen = input.changedPointers.length;
    var isFirst = (eventType & INPUT_START && (!manager.session.prevInput || pointersLen - changedPointersLen === 0));
    var isFinal = (eventType & (INPUT_END | INPUT_CANCEL) && (pointersLen - changedPointersLen === 0));

    input.isFirst = !!isFirst;
    input.isFinal = !!isFinal;

    if (isFirst) {
        var stopped = manager.session.stopped;
        each(manager.recognizers, function(recognizer) {
            if (stopped || (recognizer.state & (STATE_BEGAN | STATE_CHANGED | STATE_PENDING))) {
                recognizer.reset(!stopped);
            }
            recognizer.state = STATE_POSSIBLE;
            each(recognizer.requireFail, function(req) {
                if (req.manager && req.manager !== manager &&
                    !req.manager.session.prevInput &&
                    req.state !== STATE_FAILED &&
                    ((req.state & (STATE_RECOGNIZED | STATE_CANCELLED)) || req.manager.session.stopped)) {
                    if (req.manager.session.stopped) {
                        req.reset();
                    }
                    req.state = STATE_POSSIBLE;
                }
            });
        });
        manager.session = {};
    }

    // normalized input phase bitmask (INPUT_START | INPUT_MOVE | INPUT_END | INPUT_CANCEL)
    input.eventType = eventType;

    // compute scale, rotation etc
    computeInputData(manager, input);
    manager.session.prevInput = input.isFinal ? null : input;

    var emittedInput = false;
    try {
        // emit secret event
        manager.emit('hammer.input', input);
        emittedInput = true;
        manager.recognize(input);
    } finally {
        if (input.isFinal) {
            manager.session.prevented = false;
            if (!emittedInput && manager.element) {
                resetRecognizers(manager);
            }
            flushPendingTouchSync(manager);
        }
    }
}

/**
 * read the stable pointer identifier from a PointerEvent or Touch object
 * @param {PointerLike} pointer
 * @returns {number|undefined}
 */
function getPointerId(pointer) {
    return pointer.pointerId !== undefined ? pointer.pointerId : pointer.identifier;
}

/**
 * extend the data with some usable properties like scale, rotate, velocity etc
 * @param {Manager} manager
 * @param {HammerInput} input
 */
function computeInputData(manager, input) {
    var session = manager.session;
    var prevInput = session.prevInput;
    var pointers = input.pointers;
    var pointersLength = pointers.length;
    var timeStamp = Date.now();

    if (session.startTime === undefined) {
        session.startTime = timeStamp;
    }

    // to compute scale and rotation we need to store the multiple touches
    var isNewMultiple = false;
    if (pointersLength > 1) {
        var fm = session.firstMultiple;
        var p0 = getPointerId(pointers[0]);
        var p1 = getPointerId(pointers[1]);
        if (!fm || fm.p0 !== p0 || fm.p1 !== p1) {
            var prevForRebase = fm && prevInput;
            var startDist = getDistance(pointers[0], pointers[1], PROPS_CLIENT_XY);
            session.firstMultiple = {
                p0: p0,
                p1: p1,
                baseScale: prevForRebase ? (prevForRebase.scale || /** @type {FirstMultiple} */ (fm).baseScale) : 1,
                baseRotation: prevForRebase ? prevForRebase.rotation : 0,
                startDist: startDist,
                startAngle: startDist ? getAngle(pointers[1], pointers[0]) : 0
            };
            isNewMultiple = true;
        }
    } else {
        session.firstMultiple = false;
    }

    var firstMultiple = session.firstMultiple;
    var isMultiEnd = !!(prevInput && pointersLength > 1 && (input.eventType & (INPUT_END | INPUT_CANCEL)));

    input.center = isMultiEnd ? {x: prevInput.center.x, y: prevInput.center.y} : getCenter(pointers);
    input.timeStamp = timeStamp;
    input.deltaTime = Math.max(0, timeStamp - session.startTime);

    if (isMultiEnd) {
        input.deltaX = prevInput.deltaX;
        input.deltaY = prevInput.deltaY;
    } else {
        computeDeltaXY(session, input);
    }
    input.offsetDirection = getDirection(input.deltaX, input.deltaY);
    input.angle = Math.atan2(input.deltaY, input.deltaX) * 180 / Math.PI;
    input.distance = Math.sqrt((input.deltaX * input.deltaX) + (input.deltaY * input.deltaY));

    var overallVelocityX = input.deltaTime ? (input.deltaX / input.deltaTime) : 0;
    var overallVelocityY = input.deltaTime ? (input.deltaY / input.deltaTime) : 0;
    input.overallVelocityX = overallVelocityX;
    input.overallVelocityY = overallVelocityY;
    input.overallVelocity = (abs(overallVelocityX) > abs(overallVelocityY)) ? overallVelocityX : overallVelocityY;

    if (!firstMultiple) {
        input.scale = 1;
        input.rotation = 0;
    } else {
        var baseScale = firstMultiple.baseScale;
        var baseRotation = firstMultiple.baseRotation;
        if (isNewMultiple) {
            input.scale = baseScale;
            input.rotation = baseRotation;
        } else if (isMultiEnd) {
            input.scale = prevInput.scale;
            input.rotation = prevInput.rotation;
        } else {
            var endDist = getDistance(pointers[0], pointers[1], PROPS_CLIENT_XY);
            var prevRot = prevInput.rotation;
            if (!endDist) {
                input.scale = firstMultiple.startDist ? 0 : baseScale;
                input.rotation = prevRot;
            } else if (!firstMultiple.startDist) {
                firstMultiple.startDist = endDist;
                firstMultiple.startAngle = getAngle(pointers[1], pointers[0]);
                input.scale = baseScale;
                input.rotation = baseRotation;
            } else {
                input.scale = baseScale * (endDist / firstMultiple.startDist);
                var targetRot = baseRotation + getAngle(pointers[1], pointers[0]) - firstMultiple.startAngle;
                input.rotation = prevRot + normalizeAngle(targetRot - prevRot);
            }
        }
    }
    if ((input.eventType & (INPUT_END | INPUT_CANCEL)) &&
        (pointersLength - input.changedPointers.length) < 2) {
        session.firstMultiple = false;
    }

    input.maxPointers = prevInput ? Math.max(pointersLength, prevInput.maxPointers) : pointersLength;

    computeIntervalInputData(session, input);

    // find the correct target (use composedPath when retargeted to a ShadowRoot host or closed-shadow slot)
    var target = manager.element;
    var srcEvent = input.srcEvent;
    var srcEventTarget = srcEvent.target;
    var path;
    if (srcEventTarget && /** @type {Element} */ (srcEventTarget).shadowRoot && srcEvent.composedPath) {
        path = srcEvent.composedPath();
        srcEventTarget = path[0] || srcEventTarget;
    }
    if (srcEventTarget && srcEventTarget !== target &&
        (hasParent(srcEventTarget, target) || isInShadowTarget(target, srcEvent, path))) {
        target = srcEventTarget;
    }
    input.target = target;
}

/**
 * accumulate deltaX/deltaY across pointer count transitions without jumping
 * @param {HammerSession} session
 * @param {HammerInput} input
 */
function computeDeltaXY(session, input) {
    var center = input.center;
    var offset = session.offsetDelta;
    var prevDelta = session.prevDelta;
    var prevInput = session.prevInput;

    if (!offset || input.eventType === INPUT_START || (prevInput && prevInput.eventType & (INPUT_END | INPUT_CANCEL))) {
        prevDelta = session.prevDelta = {
            x: prevInput ? prevInput.deltaX : 0,
            y: prevInput ? prevInput.deltaY : 0
        };

        offset = session.offsetDelta = {
            x: center.x,
            y: center.y
        };
    }

    input.deltaX = prevDelta.x + (center.x - offset.x);
    input.deltaY = prevDelta.y + (center.y - offset.y);
}

/**
 * get the center of all the pointers
 * @param {PointerLike[]} pointers
 * @returns {Point} center containing `x` and `y` coordinates
 */
function getCenter(pointers) {
    var pointersLength = pointers.length;

    // no need to loop when only one touch
    if (pointersLength === 1) {
        return {
            x: pointers[0].clientX,
            y: pointers[0].clientY
        };
    }

    var x = 0, y = 0, i = 0;
    while (i < pointersLength) {
        x += pointers[i].clientX;
        y += pointers[i].clientY;
        i++;
    }

    return {
        x: x / pointersLength,
        y: y / pointersLength
    };
}

/**
 * get the direction between two points
 * @param {number} x
 * @param {number} y
 * @returns {Direction} direction
 */
function getDirection(x, y) {
    if (x === 0 && y === 0) {
        return DIRECTION_NONE;
    }

    if (abs(x) >= abs(y)) {
        return x < 0 ? DIRECTION_LEFT : DIRECTION_RIGHT;
    }
    return y < 0 ? DIRECTION_UP : DIRECTION_DOWN;
}

/**
 * calculate the absolute distance between two points
 * @param {Point|PointerLike} p1
 * @param {Point|PointerLike} p2
 * @param {[string, string]} [props] containing x and y keys
 * @returns {number} distance
 */
function getDistance(p1, p2, props) {
    if (!props) {
        props = PROPS_XY;
    }
    var x = p2[props[0]] - p1[props[0]],
        y = p2[props[1]] - p1[props[1]];

    return Math.sqrt((x * x) + (y * y));
}

/**
 * calculate the angle between two pointer coordinates
 * @param {PointerLike} p1
 * @param {PointerLike} p2
 * @returns {number} angle in degrees
 */
function getAngle(p1, p2) {
    return Math.atan2(p2.clientY - p1.clientY, p2.clientX - p1.clientX) * 180 / Math.PI;
}

/**
 * normalize an angle delta in degrees into [-180, 180]
 * @param {number} angle
 * @returns {number}
 */
function normalizeAngle(angle) {
    angle = angle % 360;
    if (angle > 180) {
        angle -= 360;
    } else if (angle < -180) {
        angle += 360;
    }
    return angle;
}
