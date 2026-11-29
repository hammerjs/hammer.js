var MOBILE_REGEX = /mobile|tablet|ip(ad|hone|od)|android/i;

var SUPPORT_TOUCH = ('ontouchstart' in window);
var SUPPORT_POINTER_EVENTS = prefixed(window, 'PointerEvent') !== undefined;
var SUPPORT_ONLY_TOUCH = SUPPORT_TOUCH && typeof navigator !== 'undefined' && navigator && MOBILE_REGEX.test(navigator.userAgent);

var INPUT_TYPE_TOUCH = 'touch';
var INPUT_TYPE_PEN = 'pen';
var INPUT_TYPE_MOUSE = 'mouse';
var INPUT_TYPE_KINECT = 'kinect';

var VELOCITY_HISTORY_CAPACITY = 32;
var VELOCITY_HORIZON_MS = 100;
var VELOCITY_ASSUME_STOPPED_MS = 40;
var VELOCITY_MIN_COALESCED_INTERVAL_MS = 4;
var VELOCITY_MIN_SAMPLE_INTERVAL_MS = 1;
var VELOCITY_PAUSE_PEELOFF_DIST_SQ = 100;

function compareTouchIdentifier(a, b) {
    return a.identifier > b.identifier ? 1 : a.identifier < b.identifier ? -1 : 0;
}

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

    // smaller wrapper around the handler, for the scope and the enabled state of the manager,
    // so when disabled the input events are completely bypassed.
    this.domHandler = function(ev) {
        if (!manager.element) {
            return;
        }
        if (boolOrFn(manager.options.enable, [manager])) {
            manager._wasDisabled = false;
            self.handler(ev);
        } else if (!manager._wasDisabled) {
            manager._wasDisabled = true;
            manager.stop(true);
            (manager.input || self).reset();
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
     * clear any tracked active pointer state
     * @virtual
     */
    reset: function() { },

    /**
     * bind the events
     */
    init: function() {
        this._evTargetOptions = (this.evTarget && inStr(this.evTarget, 'touch')) ? getTouchListenerOptions(this.manager) : false;
        this._evWinOptions = (this.evWin && inStr(this.evWin, 'touch')) ? getTouchListenerOptions(this.manager) : false;
        this._evWinTarget = this.evWin ? getWindowForElement(this.target || this.element) : null;
        this.evEl && addEventListeners(this.element, this.evEl, this.domHandler);
        this.evTarget && bindInputListeners(this.target, this.evTarget, this.domHandler, this._evTargetOptions, true);
        this._evWinTarget && bindInputListeners(this._evWinTarget, this.evWin, this.domHandler, this._evWinOptions, true);
    },

    /**
     * unbind the events
     */
    destroy: function() {
        this.reset();
        this.evEl && removeEventListeners(this.element, this.evEl, this.domHandler);
        this.evTarget && bindInputListeners(this.target, this.evTarget, this.domHandler, this._evTargetOptions, false);
        if (this.evWin) {
            var winTarget = this._evWinTarget || ((this.target || this.element) ? getWindowForElement(this.target || this.element) : null);
            winTarget && bindInputListeners(winTarget, this.evWin, this.domHandler, this._evWinOptions, false);
        }
        this._evWinTarget = null;
    }
};

/**
 * bind or unbind input DOM listeners, applying passive touch options only to scroll-blocking touchstart/touchmove
 * @param {EventTarget} target
 * @param {String} types
 * @param {Function} handler
 * @param {Boolean|Object} touchOptions
 * @param {Boolean} bind
 */
function bindInputListeners(target, types, handler, touchOptions, bind) {
    if (!touchOptions) {
        if (bind) {
            addEventListeners(target, types, handler, false);
        } else {
            removeEventListeners(target, types, handler, false);
        }
        return;
    }
    each(splitStr(types), function(type) {
        var opts = (type === 'touchstart' || type === 'touchmove') ? touchOptions : false;
        if (bind) {
            target.addEventListener(type, handler, opts);
        } else {
            target.removeEventListener(type, handler, opts);
        }
    });
}

/**
 * rebind touch input listeners when resolved touch-action passive-ness changes
 * @param {Manager} manager
 */
function syncTouchListeners(manager) {
    var input = manager.input;
    if (!input) {
        return;
    }
    var touchInput = input.touch || input;
    var hasTouchTarget = touchInput.evTarget && inStr(touchInput.evTarget, 'touch');
    var hasTouchWin = touchInput.evWin && inStr(touchInput.evWin, 'touch');
    if (!hasTouchTarget && !hasTouchWin) {
        return;
    }
    var curOpts = hasTouchTarget ? touchInput._evTargetOptions : touchInput._evWinOptions;
    if (Boolean(curOpts && curOpts.passive) !== Boolean(getTouchListenerOptions(manager).passive)) {
        manager.stop(true);
        touchInput.destroy();
        touchInput.init();
    }
}

/**
 * select passive vs non-passive listener options for scroll-blocking touch events
 * @param {Manager} manager
 * @returns {Boolean|Object}
 */
function getTouchListenerOptions(manager) {
    if (!SUPPORT_PASSIVE_EVENTS) {
        return false;
    }
    if (manager.touchAction) {
        var actions = manager.touchAction.actions;
        if (manager.touchAction.appliedNative || !actions ||
            actions === TOUCH_ACTION_AUTO || actions === TOUCH_ACTION_MANIPULATION) {
            return PASSIVE_LISTENER_OPTIONS;
        }
        return NON_PASSIVE_LISTENER_OPTIONS;
    }
    var normalized = normalizeTouchAction(manager.options.touchAction);
    if (normalized === TOUCH_ACTION_AUTO || normalized === TOUCH_ACTION_MANIPULATION) {
        return PASSIVE_LISTENER_OPTIONS;
    }
    if (canUseNativeTouchAction(manager.element, normalized)) {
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
    return new (Type)(manager, inputHandler);
}

/**
 * check whether a pointerType is allowed by manager.options.pointerTypes
 * @param {Manager} manager
 * @param {String} pointerType
 * @returns {Boolean}
 */
function isAllowedPointerType(manager, pointerType) {
    var allowed = manager.options.pointerTypes;
    return !allowed || (Array.isArray(allowed) && inArray(allowed, pointerType) > -1);
}

/**
 * handle input events
 * @param {Manager} manager
 * @param {Number} eventType
 * @param {Object} input
 */
function inputHandler(manager, eventType, input) {
    if (!isAllowedPointerType(manager, input.pointerType)) {
        return;
    }
    var pointersLen = input.pointers.length;
    var changedPointersLen = input.changedPointers.length;
    var isFirst = (eventType & INPUT_START && (pointersLen - changedPointersLen === 0));
    var isFinal = (eventType & (INPUT_END | INPUT_CANCEL) && (pointersLen - changedPointersLen === 0));

    input.isFirst = !!isFirst;
    input.isFinal = !!isFinal;

    if (isFirst) {
        var stopped = manager.session.stopped;
        each(manager.recognizers, function(recognizer) {
            if (stopped || (recognizer.state & (STATE_BEGAN | STATE_CHANGED))) {
                recognizer.reset(!stopped);
                recognizer.state = STATE_POSSIBLE;
            } else if (recognizer.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED)) {
                recognizer.state = STATE_POSSIBLE;
            }
            each(recognizer.requireFail, function(req) {
                if (req.manager && req.manager !== manager &&
                    !req.manager.session.prevInput &&
                    (req.state & (STATE_RECOGNIZED | STATE_CANCELLED))) {
                    req.state = STATE_POSSIBLE;
                }
            });
        });
        manager.session = {};
    }

    // source event is the normalized value of the domEvents
    // like 'touchstart, mouseup, pointerdown'
    input.eventType = eventType;

    // compute scale, rotation etc
    computeInputData(manager, input);

    // emit secret event
    manager.emit('hammer.input', input);

    try {
        manager.recognize(input);
    } finally {
        if (manager.element) {
            manager.session.prevInput = input.isFinal ? null : input;
        }
    }
}

/**
 * extend the data with some usable properties like scale, rotate, velocity etc
 * @param {Manager} manager
 * @param {Object} input
 */
function getPointerId(pointer) {
    if (pointer.pointerId !== undefined) {
        return pointer.pointerId;
    }
    if (pointer.identifier !== undefined) {
        return pointer.identifier;
    }
    return undefined;
}

function hasSamePrimaryPointerPair(startPointers, pointers) {
    if (startPointers.length < 2 || pointers.length < 2) {
        return false;
    }
    var s0 = startPointers[0].pointerId;
    var s1 = startPointers[1].pointerId;
    var p0 = getPointerId(pointers[0]);
    var p1 = getPointerId(pointers[1]);
    if (s0 === undefined && s1 === undefined && p0 === undefined && p1 === undefined) {
        return true;
    }
    return s0 === p0 && s1 === p1;
}

function computeInputData(manager, input) {
    var session = manager.session;
    var pointers = input.pointers;
    var pointersLength = pointers.length;
    var timeStamp = now();

    // store the first input to calculate the distance and direction
    if (!session.firstInput) {
        session.firstInput = simpleCloneInputData(input, timeStamp);
    }

    // to compute scale and rotation we need to store the multiple touches
    var isNewMultiple = false;
    if (pointersLength > 1) {
        if (!session.firstMultiple) {
            session.firstMultiple = simpleCloneInputData(input, timeStamp);
            session.firstMultiple.baseScale = 1;
            session.firstMultiple.baseRotation = 0;
            isNewMultiple = true;
        } else if (!hasSamePrimaryPointerPair(session.firstMultiple.pointers, pointers)) {
            var prevBaseScale = (session.prevInput && isFiniteNumber(session.prevInput.scale)) ? session.prevInput.scale : 1;
            var prevBaseRotation = (session.prevInput && isFiniteNumber(session.prevInput.rotation)) ? session.prevInput.rotation : 0;
            session.firstMultiple = simpleCloneInputData(input, timeStamp);
            session.firstMultiple.baseScale = prevBaseScale;
            session.firstMultiple.baseRotation = prevBaseRotation;
            isNewMultiple = true;
        }
    } else {
        session.firstMultiple = false;
    }

    var firstInput = session.firstInput;
    var firstMultiple = session.firstMultiple;

    input.center = getCenter(pointers);
    input.timeStamp = timeStamp;
    input.deltaTime = input.timeStamp - firstInput.timeStamp;

    computeDeltaXY(session, input);
    input.offsetDirection = getDirection(input.deltaX, input.deltaY);
    if (firstMultiple) {
        input.angle = getAngle(firstMultiple.center, input.center);
        input.distance = getDistance(firstMultiple.center, input.center);
    } else {
        input.angle = Math.atan2(input.deltaY || 0, input.deltaX || 0) * 180 / Math.PI;
        input.distance = Math.sqrt((input.deltaX * input.deltaX) + (input.deltaY * input.deltaY));
    }

    var overallVelocityX = input.deltaTime ? (input.deltaX / input.deltaTime) : 0;
    var overallVelocityY = input.deltaTime ? (input.deltaY / input.deltaTime) : 0;
    input.overallVelocityX = overallVelocityX;
    input.overallVelocityY = overallVelocityY;
    input.overallVelocity = (abs(overallVelocityX) > abs(overallVelocityY)) ? overallVelocityX : overallVelocityY;

    input.scale = firstMultiple ? (firstMultiple.baseScale * getScale(firstMultiple.pointers, pointers)) : 1;
    if (firstMultiple) {
        if (!getDistance(pointers[0], pointers[1], PROPS_CLIENT_XY)) {
            input.rotation = (!isNewMultiple && session.prevInput && session.prevInput.pointers.length > 1) ?
                session.prevInput.rotation : firstMultiple.baseRotation;
        } else {
            input.rotation = firstMultiple.baseRotation + getRotation(firstMultiple.pointers, pointers);
            if (!isNewMultiple && session.prevInput && session.prevInput.pointers.length > 1) {
                input.rotation = session.prevInput.rotation + normalizeAngle(input.rotation - session.prevInput.rotation);
            }
        }
    } else {
        input.rotation = 0;
    }
    if ((input.eventType & (INPUT_END | INPUT_CANCEL)) &&
        (pointersLength - input.changedPointers.length) < 2) {
        session.firstMultiple = false;
    }

    input.maxPointers = session.prevInput ? Math.max(pointersLength, session.prevInput.maxPointers) : pointersLength;

    computeIntervalInputData(session, input);

    // find the correct target (use composedPath when target is retargeted to a ShadowRoot host or slotted into a closed ShadowRoot)
    var target = manager.element;
    var srcEvent = input.srcEvent;
    var srcEventTarget = srcEvent.target;
    var composedPath = null;
    if ((!srcEventTarget || srcEventTarget.shadowRoot) && srcEvent.composedPath) {
        composedPath = srcEvent.composedPath();
        srcEventTarget = composedPath[0] || srcEventTarget;
    }
    if (hasParent(srcEventTarget, target)) {
        target = srcEventTarget;
    } else if (srcEventTarget && srcEvent.composedPath) {
        composedPath = composedPath || srcEvent.composedPath();
        var targetPathIdx = inArray(composedPath, target);
        if (targetPathIdx > -1) {
            var srcPathIdx = inArray(composedPath, srcEventTarget);
            if (srcPathIdx > -1 && srcPathIdx <= targetPathIdx) {
                target = srcEventTarget;
            }
        }
    }
    input.target = target;
}

function computeDeltaXY(session, input) {
    var center = input.center;
    var offset = session.offsetDelta || {};
    var prevDelta = session.prevDelta || {};
    var prevInput = session.prevInput || {};

    if (!session.offsetDelta || input.eventType === INPUT_START || prevInput.eventType & (INPUT_END | INPUT_CANCEL)) {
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
 * track recent samples on the session and compute recency-weighted linear velocity (px/ms)
 * @param {Object} session
 * @param {Object} input
 */
function computeIntervalInputData(session, input) {
    var samples = session.velocitySamples || (session.velocitySamples = []);
    var eventType = input.eventType;
    var srcEvent = input.srcEvent;
    var srcTs = srcEvent ? srcEvent.timeStamp : undefined;
    var hasSrcTs = isFiniteNumber(srcTs) && srcTs > 0;
    var timeStamp;
    if (hasSrcTs) {
        timeStamp = srcTs;
        if (isFiniteNumber(input.timeStamp)) {
            session._tsOffset = input.timeStamp - srcTs;
        }
        if (session._zeroSrcTs && samples.length === 1 && srcTs <= VELOCITY_ASSUME_STOPPED_MS) {
            samples[0].t = 0;
        }
        session._zeroSrcTs = false;
    } else if (session._tsOffset !== undefined && isFiniteNumber(input.timeStamp)) {
        timeStamp = input.timeStamp - session._tsOffset;
    } else {
        timeStamp = input.timeStamp;
        if (srcTs === 0 && samples.length === 0) {
            session._zeroSrcTs = true;
        }
    }
    var x = input.deltaX;
    var y = input.deltaY;
    var lastSample, dt;

    if (eventType === INPUT_CANCEL) {
        samples.length = 0;
        session._velocityPaused = false;
        input.velocity = 0;
        input.velocityX = 0;
        input.velocityY = 0;
        input.direction = (session.prevInput && session.prevInput.direction) || DIRECTION_NONE;
        return;
    }

    if (eventType === INPUT_END) {
        if (samples.length > 0 && isFiniteNumber(timeStamp) && isFiniteNumber(x) && isFiniteNumber(y)) {
            lastSample = samples[samples.length - 1];
            dt = timeStamp - lastSample.t;
            if (dt > VELOCITY_ASSUME_STOPPED_MS || dt < -VELOCITY_HORIZON_MS) {
                samples.length = 0;
            } else if (dt >= VELOCITY_MIN_SAMPLE_INTERVAL_MS && (x !== lastSample.x || y !== lastSample.y)) {
                var hasPreLiftoffMotion = false;
                for (var si = 0; si < samples.length - 1; si++) {
                    if (samples[si].x !== lastSample.x || samples[si].y !== lastSample.y) {
                        hasPreLiftoffMotion = true;
                        break;
                    }
                }
                var endDx = x - lastSample.x;
                var endDy = y - lastSample.y;
                var isPostPausePeeloff = session._velocityPaused &&
                    ((endDx * endDx) + (endDy * endDy)) < VELOCITY_PAUSE_PEELOFF_DIST_SQ;
                if ((!hasPreLiftoffMotion || samples.length < 3) && !isPostPausePeeloff) {
                    samples.push({t: timeStamp, x: x, y: y});
                }
            }
        }
    } else {
        var capturedByCoalesced = false;
        if (eventType === INPUT_MOVE &&
            !(session.prevInput && (session.prevInput.eventType & (INPUT_END | INPUT_CANCEL)))) {
            capturedByCoalesced = ingestCoalescedSamples(session, samples, input, srcEvent, timeStamp, x, y);
        }
        if (!capturedByCoalesced && isFiniteNumber(timeStamp) && isFiniteNumber(x) && isFiniteNumber(y)) {
            recordVelocitySample(session, samples, timeStamp, x, y);
        }
    }

    computeWeightedVelocity(samples, input);

    if (eventType === INPUT_MOVE && input.direction === DIRECTION_NONE && session.prevInput) {
        var prev = session.prevInput;
        var moveDir = getDirection(x - (prev.deltaX || 0), y - (prev.deltaY || 0));
        input.direction = (moveDir !== DIRECTION_NONE) ? moveDir : (prev.direction || DIRECTION_NONE);
    }
}

/**
 * ingest sub-frame coalesced PointerEvent samples for single-pointer moves
 * @param {Object} session
 * @param {Array} samples
 * @param {Object} input
 * @param {Object} srcEvent
 * @param {Number} timeStamp
 * @param {Number} x
 * @param {Number} y
 * @returns {Boolean} true if the final coalesced sample already captured (x, y) within the active window
 */
function ingestCoalescedSamples(session, samples, input, srcEvent, timeStamp, x, y) {
    if (!input.pointers || input.pointers.length !== 1 ||
        !srcEvent || !isFiniteNumber(srcEvent.timeStamp) || !(srcEvent.timeStamp > 0) ||
        typeof srcEvent.getCoalescedEvents !== TYPE_FUNCTION ||
        !isFiniteNumber(srcEvent.clientX) || !isFiniteNumber(srcEvent.clientY) ||
        !isFiniteNumber(x) || !isFiniteNumber(y)) {
        return false;
    }

    var coalesced = srcEvent.getCoalescedEvents();
    if (!coalesced || coalesced.length <= 1) {
        return false;
    }

    var lastRecordedT = -1;
    var lastRecordedX = 0;
    var lastRecordedY = 0;

    for (var i = 0; i < coalesced.length; i++) {
        var c = coalesced[i];
        var cTime = c.timeStamp;
        if (isFiniteNumber(cTime) && cTime > 0 &&
            (timeStamp - cTime) >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
            (timeStamp - cTime) <= VELOCITY_HORIZON_MS &&
            isFiniteNumber(c.clientX) && isFiniteNumber(c.clientY) &&
            (samples.length === 0 || (cTime - samples[samples.length - 1].t) >= VELOCITY_MIN_COALESCED_INTERVAL_MS)) {
            var cx = x + (c.clientX - srcEvent.clientX);
            var cy = y + (c.clientY - srcEvent.clientY);
            recordVelocitySample(session, samples, cTime, cx, cy);
            lastRecordedT = cTime;
            lastRecordedX = cx;
            lastRecordedY = cy;
        }
    }

    return lastRecordedT !== -1 && lastRecordedX === x && lastRecordedY === y &&
        (timeStamp - lastRecordedT) <= VELOCITY_ASSUME_STOPPED_MS;
}

/**
 * append a velocity sample to the bounded session buffer with pause-reset and sub-ms dedupe
 * @param {Object} session
 * @param {Array} samples
 * @param {Number} timeStamp
 * @param {Number} x
 * @param {Number} y
 */
function recordVelocitySample(session, samples, timeStamp, x, y) {
    if (samples.length > 0) {
        var lastSample = samples[samples.length - 1];
        var dt = timeStamp - lastSample.t;
        if (dt > VELOCITY_ASSUME_STOPPED_MS || dt < -VELOCITY_HORIZON_MS) {
            samples.length = 0;
            if (dt > VELOCITY_ASSUME_STOPPED_MS) {
                session._velocityPaused = true;
            }
        } else if (dt < 0) {
            return;
        } else if (dt < VELOCITY_MIN_SAMPLE_INTERVAL_MS) {
            lastSample.x = x;
            lastSample.y = y;
            return;
        } else if (x !== lastSample.x || y !== lastSample.y) {
            session._velocityPaused = false;
        }
    }

    samples.push({t: timeStamp, x: x, y: y});
    if (samples.length > VELOCITY_HISTORY_CAPACITY) {
        samples.shift();
    }
}

/**
 * compute recency-weighted 1st-order least-squares velocity (px/ms) over samples within VELOCITY_HORIZON_MS
 * @param {Array} samples
 * @param {Object} input
 */
function computeWeightedVelocity(samples, input) {
    var len = samples.length;
    var vx = 0;
    var vy = 0;

    if (len >= 2) {
        var newest = samples[len - 1];
        var newestTime = newest.t;
        var startIdx = len - 1;
        while (startIdx > 0 && (newestTime - samples[startIdx - 1].t) <= VELOCITY_HORIZON_MS) {
            startIdx--;
        }

        var oldest = samples[startIdx];
        var span = newestTime - oldest.t;
        if (span > 0) {
            var invSpan = 1 / span;
            vx = (newest.x - oldest.x) * invSpan;
            vy = (newest.y - oldest.y) * invSpan;

            if (len - startIdx > 2) {
                var sw = 1, st = 0, stt = 0;
                var sx = 0, stx = 0;
                var sy = 0, sty = 0;
                var i, s, tau, u, w, wt, dx, dy;

                for (i = startIdx; i < len - 1; i++) {
                    s = samples[i];
                    tau = (s.t - newestTime) * invSpan;
                    u = 1 + tau;
                    w = 0.1 + 0.9 * u * u;
                    wt = w * tau;
                    dx = s.x - newest.x;
                    dy = s.y - newest.y;

                    sw += w;
                    st += wt;
                    stt += wt * tau;
                    sx += w * dx;
                    stx += wt * dx;
                    sy += w * dy;
                    sty += wt * dy;
                }

                var denom = sw * stt - st * st;
                if (denom > 1e-12) {
                    denom = invSpan / denom;
                    vx = (sw * stx - st * sx) * denom;
                    vy = (sw * sty - st * sy) * denom;
                }
            }
        }
    }

    input.velocityX = vx;
    input.velocityY = vy;
    input.velocity = (abs(vx) > abs(vy)) ? vx : vy;
    input.direction = getDirection(vx, vy);
}

/**
 * create a simple clone from the input used for storage of firstInput and firstMultiple
 * @param {Object} input
 * @param {Number} [timeStamp]
 * @returns {Object} clonedInputData
 */
function simpleCloneInputData(input, timeStamp) {
    // make a simple copy of the pointers because we will get a reference if we don't
    // we only need clientXY and pointer identity for the calculations
    var pointers = [];
    var i = 0;
    while (i < input.pointers.length) {
        var pointer = input.pointers[i];
        pointers[i] = {
            clientX: pointer.clientX,
            clientY: pointer.clientY,
            pointerId: getPointerId(pointer)
        };
        i++;
    }

    return {
        timeStamp: timeStamp !== undefined ? timeStamp : now(),
        pointers: pointers,
        center: getCenter(pointers)
    };
}

/**
 * get the center of all the pointers
 * @param {Array} pointers
 * @return {Object} center contains `x` and `y` properties
 */
function getCenter(pointers) {
    var pointersLength = pointers.length;

    if (!pointersLength) {
        return {
            x: 0,
            y: 0
        };
    }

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

function isFiniteNumber(val) {
    return typeof val === 'number' && isFinite(val);
}

/**
 * get the direction between two points
 * @param {Number} x
 * @param {Number} y
 * @return {Number} direction
 */
function getDirection(x, y) {
    if ((x === 0 && y === 0) || isNaN(x) || isNaN(y)) {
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
 * normalize an angle delta in degrees into [-180, 180]
 * @param {Number} angle
 * @return {Number}
 */
function normalizeAngle(angle) {
    if (!isFiniteNumber(angle)) {
        return 0;
    }
    angle = angle % 360;
    if (angle > 180) {
        angle -= 360;
    } else if (angle < -180) {
        angle += 360;
    }
    return angle || 0;
}

/**
 * calculate the rotation degrees between two pointersets
 * @param {Array} start array of pointers
 * @param {Array} end array of pointers
 * @return {Number} rotation
 */
function getRotation(start, end) {
    var startDist = getDistance(start[0], start[1], PROPS_CLIENT_XY);
    var endDist = getDistance(end[0], end[1], PROPS_CLIENT_XY);
    if (!startDist || !endDist || !isFinite(startDist) || !isFinite(endDist)) {
        return 0;
    }
    return normalizeAngle(getAngle(end[1], end[0], PROPS_CLIENT_XY) - getAngle(start[1], start[0], PROPS_CLIENT_XY));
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
    if (!startDist || !isFinite(startDist)) {
        return 1;
    }
    var endDist = getDistance(end[0], end[1], PROPS_CLIENT_XY);
    return isFinite(endDist) ? (endDist / startDist) : 1;
}
