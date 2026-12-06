var MOBILE_REGEX = /mobile|tablet|ip(ad|hone|od)|android/i;

var SUPPORT_TOUCH = ('ontouchstart' in window);
var SUPPORT_POINTER_EVENTS = prefixed(window, 'PointerEvent') !== undefined;
var SUPPORT_ONLY_TOUCH = SUPPORT_TOUCH && typeof navigator !== 'undefined' && MOBILE_REGEX.test(navigator.userAgent);

var INPUT_TYPE_TOUCH = 'touch';
var INPUT_TYPE_PEN = 'pen';
var INPUT_TYPE_MOUSE = 'mouse';
var INPUT_TYPE_KINECT = 'kinect';

var COMPUTE_INTERVAL = 25;

var INPUT_START = 1;
var INPUT_MOVE = 2;
var INPUT_END = 4;
var INPUT_CANCEL = 8;

var DIRECTION_NONE = 1;
var DIRECTION_LEFT = 2;
var DIRECTION_RIGHT = 4;
var DIRECTION_UP = 8;
var DIRECTION_DOWN = 16;

var DIRECTION_HORIZONTAL = DIRECTION_LEFT | DIRECTION_RIGHT;
var DIRECTION_VERTICAL = DIRECTION_UP | DIRECTION_DOWN;
var DIRECTION_ALL = DIRECTION_HORIZONTAL | DIRECTION_VERTICAL;

var PROPS_XY = ['x', 'y'];
var PROPS_CLIENT_XY = ['clientX', 'clientY'];

var TOUCH_INPUT_MAP = assign(Object.create(null), {
    touchstart: INPUT_START,
    touchmove: INPUT_MOVE,
    touchend: INPUT_END,
    touchcancel: INPUT_CANCEL
});

var WINDOW_CANCEL_MAP = assign(Object.create(null), {
    blur: 1,
    pagehide: 1,
    visibilitychange: 2,
    dragstart: 3,
    contextmenu: 3
});

/**
 * create new input type manager
 * @param {Manager} manager
 * @param {Function} callback
 * @returns {Input}
 * @constructor
 */
function Input(manager, callback) {
    var self = this;
    this.manager = manager;
    this.callback = callback;
    this.element = manager.element;
    this.target = manager.options.inputTarget;
    this._evWinTarget = null;

    // smaller wrapper around the handler, for the scope and the enabled state of the manager,
    // so when disabled the input events are completely bypassed.
    this.domHandler = function(ev) {
        if (!manager.element) {
            return;
        }
        var prevTarget = self.target;
        var enabled = !!boolOrFn(manager.options.enable, [manager]);
        if (!manager.element || self.target !== prevTarget) {
            return;
        }
        if (enabled) {
            if (manager._wasDisabled) {
                manager._wasDisabled = false;
                manager.touchAction.update(true);
                if (!manager.element || self.target !== prevTarget) {
                    return;
                }
            }
            self.handler(ev);
        } else if (!manager._wasDisabled) {
            manager._wasDisabled = true;
            manager.stop(true, false);
            self.reset();
            if (manager.input && manager.input !== self) {
                manager.input.reset();
            }
        }
    };

    this.init();

}

Input.prototype = {
    constructor: Input,

    /**
     * should handle the inputEvent data and trigger the callback
     * @virtual
     */
    handler: function() { },

    /**
     * reset internal input tracking state
     * @virtual
     */
    reset: function() { },

    /**
     * bind the events
     */
    init: function() {
        this.evEl && addEventListeners(this.element, this.evEl, this.domHandler);
        this.evTarget && addEventListeners(this.target, this.evTarget, this.domHandler);
        if (this.evWin) {
            var win = getWindowForElement(this.target || this.element);
            this._evWinTarget = win;
            addEventListeners(win, this.evWin, this.domHandler);
            if (this._visChange && win.document) {
                win.document.addEventListener('visibilitychange', this.domHandler, false);
            }
        }
    },

    /**
     * unbind the events
     */
    destroy: function() {
        this.reset();
        this.evEl && removeEventListeners(this.element, this.evEl, this.domHandler);
        this.evTarget && removeEventListeners(this.target, this.evTarget, this.domHandler);
        var win = this._evWinTarget;
        if (win) {
            this._evWinTarget = null;
            this.evWin && removeEventListeners(win, this.evWin, this.domHandler);
            if (this._visChange && win.document) {
                win.document.removeEventListener('visibilitychange', this.domHandler, false);
            }
        }
    }
};

/**
 * invoke input callback with normalized event payload
 * @param {Input} input
 * @param {Number} eventType
 * @param {Array} pointers
 * @param {Array} changedPointers
 * @param {String} pointerType
 * @param {Event} srcEvent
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
 * emit INPUT_CANCEL using the manager session's last tracked pointers
 * @param {Input} input
 * @param {String} pointerType
 * @param {Event} srcEvent
 */
function cancelSessionPrevInput(input, pointerType, srcEvent) {
    var prev = input.manager.session.prevInput;
    if (prev && prev.pointers.length) {
        var cancelled = prev.pointers.slice();
        emitInput(input, INPUT_CANCEL, cancelled, cancelled, pointerType, srcEvent);
    }
}

/**
 * verify the manager is still live, enabled, and targeting the same element after a cancel emit
 * @param {Input} input
 * @param {EventTarget} prevTarget
 * @param {Boolean} [syncDisable]
 * @returns {Boolean}
 */
function canContinueAfterCancel(input, prevTarget, syncDisable) {
    var manager = input.manager;
    if (manager.element && input.target === prevTarget) {
        if (boolOrFn(manager.options.enable, [manager]) && manager.element && input.target === prevTarget) {
            return true;
        }
        if (syncDisable && manager.element && input.target === prevTarget) {
            manager._wasDisabled = true;
            manager.stop(true, false);
            input.reset();
        }
    }
    return false;
}

/**
 * classify window-level blur / pagehide / visibilitychange / dragstart / contextmenu cancellation events
 * @param {Event} ev
 * @returns {Number} 0 if unrelated, -1 if ignored, 1 if active gesture should cancel
 */
function checkWindowCancel(ev) {
    var kind = WINDOW_CANCEL_MAP[ev.type];
    if (!kind) {
        return 0;
    }
    if (kind === 2) {
        var vis = ev.target && ev.target.visibilityState;
        if (typeof vis !== 'string' && ev.target) {
            vis = readDomProp(ev.target, NATIVE_VISIBILITY_STATE, 'visibilityState');
        }
        return vis === 'hidden' ? 1 : -1;
    }
    return (kind === 3 && ev.defaultPrevented) ? -1 : 1;
}

/**
 * clone an input snapshot so listeners cannot corrupt shared `center`, `pointers`, or `changedPointers`
 * @param {Object} input
 * @param {Object} [overrides]
 * @returns {Object}
 */
function cloneInputData(input, overrides) {
    var copy = assign({}, input, overrides);
    if (input.center) {
        copy.center = {x: input.center.x, y: input.center.y};
    }
    if (input.pointers) {
        copy.pointers = input.pointers.slice();
    }
    if (input.changedPointers) {
        copy.changedPointers = input.changedPointers.slice();
    }
    return copy;
}

/**
 * numeric comparator for sorting Touch objects by `identifier`
 * @param {Touch} a
 * @param {Touch} b
 * @returns {Number}
 */
function compareTouchIdentifier(a, b) {
    return a.identifier > b.identifier ? 1 : a.identifier < b.identifier ? -1 : 0;
}

/**
 * read a stable pointer key from a PointerEvent (`pointerType:pointerId`) or Touch (`identifier`)
 * @param {Object} pointer
 * @returns {String|Number|Undefined}
 */
function getPointerId(pointer) {
    if (pointer.pointerId !== undefined) {
        return pointer.pointerType ? (normalizePointerType(pointer.pointerType) + ':' + pointer.pointerId) : pointer.pointerId;
    }
    return pointer.identifier;
}

/**
 * check whether any pointer in `changed` belongs to the active `firstMultiple` primary pair
 * @param {Array} changed
 * @param {Object} fm
 * @returns {Boolean}
 */
function changedIncludesPair(changed, fm) {
    for (var i = 0; i < changed.length; i++) {
        var key = getPointerId(changed[i]);
        if (key === fm.p0 || key === fm.p1) {
            return true;
        }
    }
    return false;
}

/**
 * normalize an angle delta in degrees into [-180, 180]
 * @param {Number} angle
 * @returns {Number}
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

/**
 * reset all attached recognizers on a manager safely using a snapshot
 * @param {Manager} manager
 */
function resetRecognizers(manager) {
    each(manager.recognizers.slice(), function(recognizer) {
        if (recognizer.manager === manager) {
            recognizer.reset();
            recognizer.state = STATE_POSSIBLE;
        }
    });
}

/**
 * create new input type manager
 * called by the Manager constructor
 * @param {Hammer} manager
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
    return new (Type)(manager, inputHandler);
}

/**
 * handle input events
 * @param {Manager} manager
 * @param {String} eventType
 * @param {Object} input
 */
function inputHandler(manager, eventType, input) {
    var pointersLen = input.pointers.length;
    var changedPointersLen = input.changedPointers.length;
    var isFirst = (eventType & INPUT_START && (!manager.session.prevInput || pointersLen - changedPointersLen === 0));
    var isFinal = (eventType & (INPUT_END | INPUT_CANCEL) && (pointersLen - changedPointersLen === 0));

    input.isFirst = !!isFirst;
    input.isFinal = !!isFinal;

    if (isFirst) {
        var stopped = manager.session.stopped;
        each(manager.recognizers.slice(), function(recognizer) {
            if (recognizer.manager !== manager) {
                return;
            }
            if (stopped || (recognizer.state & (STATE_BEGAN | STATE_CHANGED))) {
                recognizer.reset();
            }
            if (stopped || (recognizer.state & (STATE_BEGAN | STATE_CHANGED | STATE_RECOGNIZED | STATE_CANCELLED))) {
                recognizer.state = STATE_POSSIBLE;
            }
        });
        if (!manager.element || manager._wasDisabled) {
            return;
        }
        manager.session = {};
        if (manager.input && manager.input.store) {
            manager.session.pointerEvents = manager.input.store;
        }
    }

    // source event is the normalized value of the domEvents
    // like 'touchstart, mouseup, pointerdown'
    input.eventType = eventType;

    // compute scale, rotation etc
    computeInputData(manager, input);
    manager.session.prevInput = input.isFinal ? null : input;

    var emittedInput = false;
    try {
        // emit secret event
        if (manager.options.domEvents || manager.handlers['hammer.input']) {
            manager.emit('hammer.input', cloneInputData(input));
        }
        emittedInput = true;
        manager.recognize(input);
    } finally {
        if (input.isFinal) {
            manager.session.prevented = false;
            if (!emittedInput && manager.element) {
                resetRecognizers(manager);
            }
        }
    }
}

/**
 * extend the data with some usable properties like scale, rotate, velocity etc
 * @param {Object} manager
 * @param {Object} input
 */
function computeInputData(manager, input) {
    var session = manager.session;
    var prevInput = session.prevInput;
    var pointers = input.pointers;
    var pointersLength = pointers.length;
    var timeStamp = now();

    // store the first input to calculate the distance and direction
    if (!session.firstInput) {
        session.firstInput = simpleCloneInputData(input);
        session.firstInput.timeStamp = timeStamp;
    }

    // to compute scale and rotation we need to store the multiple touches
    var isNewMultiple = false;
    if (pointersLength > 1) {
        var fm = session.firstMultiple;
        var p0 = getPointerId(pointers[0]);
        var p1 = getPointerId(pointers[1]);
        if (!fm || fm.p0 !== p0 || fm.p1 !== p1) {
            var prevForRebase = fm && prevInput;
            var cloned = simpleCloneInputData(input);
            var startDist = getDistance(pointers[0], pointers[1], PROPS_CLIENT_XY);
            cloned.timeStamp = timeStamp;
            cloned.p0 = p0;
            cloned.p1 = p1;
            cloned.baseScale = prevForRebase ? (prevForRebase.scale || fm.baseScale) : 1;
            cloned.baseRotation = prevForRebase ? prevForRebase.rotation : 0;
            cloned.startDist = startDist;
            cloned.startPair = [
                {clientX: pointers[0].clientX, clientY: pointers[0].clientY},
                {clientX: pointers[1].clientX, clientY: pointers[1].clientY}
            ];
            session.firstMultiple = cloned;
            isNewMultiple = true;
        }
    } else if (pointersLength === 1) {
        session.firstMultiple = false;
    }

    var firstInput = session.firstInput;
    var firstMultiple = session.firstMultiple;
    var offsetCenter = firstMultiple ? firstMultiple.center : firstInput.center;
    var isMultiEnd = !!(prevInput && pointersLength > 1 && (input.eventType & (INPUT_END | INPUT_CANCEL)));

    var center = input.center = getCenter(pointers);
    input.timeStamp = timeStamp;
    input.deltaTime = Math.max(0, timeStamp - firstInput.timeStamp);

    input.angle = getAngle(offsetCenter, center);
    input.distance = getDistance(offsetCenter, center);
    session.maxDistance = prevInput ? Math.max(session.maxDistance || 0, input.distance) : input.distance;

    computeDeltaXY(session, input);
    input.offsetDirection = getDirection(input.deltaX, input.deltaY);

    var overallVelocity = getVelocity(input.deltaTime, input.deltaX, input.deltaY);
    input.overallVelocityX = overallVelocity.x;
    input.overallVelocityY = overallVelocity.y;
    input.overallVelocity = (abs(overallVelocity.x) > abs(overallVelocity.y)) ? overallVelocity.x : overallVelocity.y;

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
            var prevRot = prevInput ? prevInput.rotation : baseRotation;
            if (!endDist) {
                input.scale = firstMultiple.startDist ? 0 : baseScale;
                input.rotation = prevRot;
            } else if (!firstMultiple.startDist) {
                firstMultiple.startDist = endDist;
                firstMultiple.startPair = [
                    {clientX: pointers[0].clientX, clientY: pointers[0].clientY},
                    {clientX: pointers[1].clientX, clientY: pointers[1].clientY}
                ];
                input.scale = baseScale;
                input.rotation = baseRotation;
            } else {
                input.scale = baseScale * getScale(firstMultiple.startPair, pointers);
                var targetRot = baseRotation + getRotation(firstMultiple.startPair, pointers);
                input.rotation = prevRot + normalizeAngle(targetRot - prevRot);
            }
        }
    }
    if (input.eventType & (INPUT_END | INPUT_CANCEL)) {
        if ((pointersLength - input.changedPointers.length) < 2) {
            session.firstMultiple = false;
        } else if (firstMultiple && changedIncludesPair(input.changedPointers, firstMultiple)) {
            // Invalidate recycled primary-pair IDs (e.g. AOSP lowest-free-bit reuse before next move)
            firstMultiple.p0 = undefined;
            firstMultiple.p1 = undefined;
        }
    }

    input.maxPointers = !prevInput ? pointersLength : ((pointersLength > prevInput.maxPointers) ? pointersLength : prevInput.maxPointers);

    computeIntervalInputData(session, input);

    // find the correct target (use composedPath when retargeted to a ShadowRoot host or closed-shadow slot)
    var target = manager.element;
    var srcEvent = input.srcEvent;
    var srcEventTarget = srcEvent && srcEvent.target;
    var path;
    if (srcEventTarget && srcEventTarget.shadowRoot && srcEvent.composedPath) {
        path = srcEvent.composedPath();
        srcEventTarget = path[0] || srcEventTarget;
    }
    if (srcEventTarget && srcEventTarget !== target &&
        (hasParent(srcEventTarget, target) || isInShadowTarget(target, srcEvent, path))) {
        target = srcEventTarget;
    }
    input.target = target;
}

function computeDeltaXY(session, input) {
    var center = input.center;
    var offset = session.offsetDelta || {};
    var prevDelta = session.prevDelta || {};
    var prevInput = session.prevInput || {};

    if (input.eventType === INPUT_START || (prevInput.eventType & (INPUT_END | INPUT_CANCEL))) {
        prevDelta = session.prevDelta = {
            x: prevInput.deltaX || 0,
            y: prevInput.deltaY || 0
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
 * velocity is calculated every x ms
 * @param {Object} session
 * @param {Object} input
 */
function computeIntervalInputData(session, input) {
    var last = session.lastInterval || input,
        deltaTime = input.timeStamp - last.timeStamp,
        velocity, velocityX, velocityY, direction;

    if (input.eventType != INPUT_CANCEL && (deltaTime > COMPUTE_INTERVAL || last.velocity === undefined)) {
        var deltaX = input.deltaX - last.deltaX;
        var deltaY = input.deltaY - last.deltaY;

        var v = getVelocity(deltaTime, deltaX, deltaY);
        velocityX = v.x;
        velocityY = v.y;
        velocity = (abs(v.x) > abs(v.y)) ? v.x : v.y;
        direction = getDirection(deltaX, deltaY);

        session.lastInterval = input;
    } else {
        // use latest velocity info if it doesn't overtake a minimum period
        velocity = last.velocity;
        velocityX = last.velocityX;
        velocityY = last.velocityY;
        direction = last.direction;
    }

    input.velocity = velocity;
    input.velocityX = velocityX;
    input.velocityY = velocityY;
    input.direction = direction;
}

/**
 * create a simple clone from the input used for storage of firstInput and firstMultiple
 * @param {Object} input
 * @returns {Object} clonedInputData
 */
function simpleCloneInputData(input) {
    // make a simple copy of the pointers because we will get a reference if we don't
    // we only need clientXY for the calculations
    var pointers = [];
    var i = 0;
    while (i < input.pointers.length) {
        pointers[i] = {
            clientX: round(input.pointers[i].clientX),
            clientY: round(input.pointers[i].clientY)
        };
        i++;
    }

    return {
        timeStamp: now(),
        pointers: pointers,
        center: getCenter(pointers),
        deltaX: input.deltaX,
        deltaY: input.deltaY
    };
}

/**
 * get the center of all the pointers
 * @param {Array} pointers
 * @return {Object} center contains `x` and `y` properties
 */
function getCenter(pointers) {
    var pointersLength = pointers.length;

    // no need to loop when only one touch
    if (pointersLength === 1) {
        return {
            x: round(pointers[0].clientX),
            y: round(pointers[0].clientY)
        };
    }

    var x = 0, y = 0, i = 0;
    while (i < pointersLength) {
        x += pointers[i].clientX;
        y += pointers[i].clientY;
        i++;
    }

    return {
        x: round(x / pointersLength),
        y: round(y / pointersLength)
    };
}

/**
 * calculate the velocity between two points. unit is in px per ms.
 * @param {Number} deltaTime
 * @param {Number} x
 * @param {Number} y
 * @return {Object} velocity `x` and `y`
 */
function getVelocity(deltaTime, x, y) {
    return {
        x: x / deltaTime || 0,
        y: y / deltaTime || 0
    };
}

/**
 * get the direction between two points
 * @param {Number} x
 * @param {Number} y
 * @return {Number} direction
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
 * @param {Object} p1 {x, y}
 * @param {Object} p2 {x, y}
 * @param {Array} [props] containing x and y keys
 * @return {Number} distance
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
 * calculate the angle between two coordinates
 * @param {Object} p1
 * @param {Object} p2
 * @param {Array} [props] containing x and y keys
 * @return {Number} angle
 */
function getAngle(p1, p2, props) {
    if (!props) {
        props = PROPS_XY;
    }
    var x = p2[props[0]] - p1[props[0]],
        y = p2[props[1]] - p1[props[1]];
    return Math.atan2(y, x) * 180 / Math.PI;
}

/**
 * calculate the rotation degrees between two pointersets
 * @param {Array} start array of pointers
 * @param {Array} end array of pointers
 * @return {Number} rotation
 */
function getRotation(start, end) {
    return getAngle(end[1], end[0], PROPS_CLIENT_XY) - getAngle(start[1], start[0], PROPS_CLIENT_XY);
}

/**
 * calculate the scale factor between two pointersets
 * no scale is 1, and goes down to 0 when pinched together, and bigger when pinched out
 * @param {Array} start array of pointers
 * @param {Array} end array of pointers
 * @return {Number} scale
 */
function getScale(start, end) {
    var startDist = getDistance(start[0], start[1], PROPS_CLIENT_XY);
    return startDist ? getDistance(end[0], end[1], PROPS_CLIENT_XY) / startDist : 1;
}
