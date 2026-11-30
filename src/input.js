const INPUT_TYPE_TOUCH = 'touch';
const INPUT_TYPE_PEN = 'pen';
const INPUT_TYPE_MOUSE = 'mouse';

const VELOCITY_HISTORY_CAPACITY = 32;
const VELOCITY_HORIZON_MS = 100;
const VELOCITY_ASSUME_STOPPED_MS = 40;
const VELOCITY_MIN_COALESCED_INTERVAL_MS = 4;
const VELOCITY_MIN_SAMPLE_INTERVAL_MS = 1;

const INPUT_START = 1;
const INPUT_MOVE = 2;
const INPUT_END = 4;
const INPUT_CANCEL = 8;

const DIRECTION_NONE = 1;
const DIRECTION_LEFT = 2;
const DIRECTION_RIGHT = 4;
const DIRECTION_UP = 8;
const DIRECTION_DOWN = 16;

const DIRECTION_HORIZONTAL = DIRECTION_LEFT | DIRECTION_RIGHT;
const DIRECTION_VERTICAL = DIRECTION_UP | DIRECTION_DOWN;
const DIRECTION_ALL = DIRECTION_HORIZONTAL | DIRECTION_VERTICAL;

const PROPS_XY = ['x', 'y'];
const PROPS_CLIENT_XY = ['clientX', 'clientY'];

const POINTER_INPUT_MAP = new Map([
    ['pointerdown', INPUT_START],
    ['pointermove', INPUT_MOVE],
    ['pointerup', INPUT_END],
    ['pointercancel', INPUT_CANCEL]
]);

const POINTER_WINDOW_EVENTS = ['pointermove', 'pointerup', 'pointercancel', 'blur'];

/**
 * Pointer Events input manager
 */
class Input {
    /**
     * @param {Manager} manager
     * @param {Function} callback
     */
    constructor(manager, callback) {
        this.manager = manager;
        this.callback = callback;
        this.element = manager.element;
        this.target = manager.options.inputTarget;
        this.store = [];

        // smaller wrapper around the handler, for the scope and the enabled state of the manager,
        // so when disabled the input events are completely bypassed.
        this.domHandler = (ev) => {
            if (!manager.element) {
                return;
            }
            const {enable} = manager.options;
            if (typeof enable === 'function' ? enable.call(manager, manager) : enable) {
                manager._wasDisabled = false;
                this.handler(ev);
            } else if (!manager._wasDisabled) {
                manager._wasDisabled = true;
                manager.stop(true);
                this.reset();
            }
        };

        this.init();
    }

    /**
     * bind the events
     */
    init() {
        this._evWinTarget = getWindowForElement(this.target || this.element);
        this.target.addEventListener('pointerdown', this.domHandler);
        for (const type of POINTER_WINDOW_EVENTS) {
            this._evWinTarget.addEventListener(type, this.domHandler);
        }
    }

    /**
     * unbind the events
     */
    destroy() {
        this.reset();
        this.target.removeEventListener('pointerdown', this.domHandler);
        if (this._evWinTarget) {
            for (const type of POINTER_WINDOW_EVENTS) {
                this._evWinTarget.removeEventListener(type, this.domHandler);
            }
            this._evWinTarget = null;
        }
    }

    /**
     * handle pointer events
     * @param {PointerEvent|FocusEvent} ev
     */
    handler(ev) {
        const {store} = this;
        let removePointer = false;

        if (ev.type === 'blur') {
            if (store.length) {
                const cancelled = store.slice();
                store.length = 0;
                this.callback(this.manager, INPUT_CANCEL, {
                    pointers: cancelled,
                    changedPointers: cancelled,
                    pointerType: cancelled[0].pointerType,
                    srcEvent: ev
                });
            }
            return;
        }

        let eventType = POINTER_INPUT_MAP.get(ev.type);
        if (!eventType || (!(eventType & INPUT_START) && !store.length)) {
            return;
        }
        const {pointerType} = ev;

        if (!isAllowedPointerType(this.manager, pointerType)) {
            return;
        }

        let storeIndex;
        if (eventType & INPUT_START) {
            // start and mouse must be down
            if (ev.button !== 0 && pointerType !== INPUT_TYPE_TOUCH) {
                return;
            }
            // Per W3C Pointer Events, a primary pointerdown only occurs when no other
            // pointer of that type is active; purge any leaked pointers of the same type.
            if (ev.isPrimary && store.length) {
                for (let i = store.length - 1; i >= 0; i--) {
                    if (store[i].pointerType === pointerType) {
                        store.splice(i, 1);
                    }
                }
            }
            storeIndex = store.findIndex((p) => p.pointerId === ev.pointerId);
            if (storeIndex < 0) {
                store.push(ev);
                storeIndex = store.length - 1;
            }
        } else {
            storeIndex = store.findIndex((p) => p.pointerId === ev.pointerId);
            if (storeIndex < 0) {
                return;
            }
            if (eventType & (INPUT_END | INPUT_CANCEL)) {
                removePointer = true;
            } else if (eventType & INPUT_MOVE && (
                (pointerType === INPUT_TYPE_MOUSE && !(ev.buttons & 1)) ||
                (pointerType === INPUT_TYPE_PEN && ev.buttons === 0)
            )) {
                eventType = INPUT_END;
                removePointer = true;
            }
        }

        // update the event in the store
        store[storeIndex] = ev;
        const pointers = store.slice();

        if (removePointer) {
            // remove from the store
            store.splice(storeIndex, 1);
        }

        this.callback(this.manager, eventType, {
            pointers,
            changedPointers: [ev],
            pointerType,
            srcEvent: ev
        });
    }

    /**
     * clear any tracked active pointer state
     */
    reset() {
        this.store.length = 0;
    }
}

/**
 * check whether a pointerType is allowed by manager.options.pointerTypes
 * @param {Manager} manager
 * @param {String} pointerType
 * @returns {Boolean}
 */
function isAllowedPointerType(manager, pointerType) {
    const allowed = manager.options.pointerTypes;
    return !allowed || (Array.isArray(allowed) && allowed.includes(pointerType));
}

/**
 * handle input events
 * @param {Manager} manager
 * @param {Number} eventType
 * @param {Object} input
 */
function inputHandler(manager, eventType, input) {
    const pointersLen = input.pointers.length;
    const changedPointersLen = input.changedPointers.length;
    const isFirst = Boolean(eventType & INPUT_START && (pointersLen - changedPointersLen === 0));
    const isFinal = Boolean(eventType & (INPUT_END | INPUT_CANCEL) && (pointersLen - changedPointersLen === 0));

    input.isFirst = isFirst;
    input.isFinal = isFinal;

    if (isFirst) {
        const stopped = manager.session.stopped;
        for (const recognizer of manager.recognizers) {
            if (stopped || (recognizer.state & (STATE_BEGAN | STATE_CHANGED))) {
                recognizer.reset(!stopped);
            }
            recognizer.state = STATE_POSSIBLE;
            for (const req of recognizer.requireFail) {
                if (req.manager && req.manager !== manager &&
                    !req.manager.session.prevInput &&
                    (req.state & (STATE_RECOGNIZED | STATE_CANCELLED))) {
                    req.state = STATE_POSSIBLE;
                }
            }
        }
        manager.session = {};
    }

    // source event is the normalized value of the domEvents
    // like 'pointerdown, pointermove, pointerup'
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

function hasSamePrimaryPointerPair(startPointers, pointers) {
    return startPointers.length >= 2 && pointers.length >= 2 &&
        startPointers[0].pointerId === pointers[0].pointerId &&
        startPointers[1].pointerId === pointers[1].pointerId;
}

/**
 * extend the data with some usable properties like scale, rotate, velocity etc
 * @param {Manager} manager
 * @param {Object} input
 */
function computeInputData(manager, input) {
    const {session} = manager;
    const {pointers} = input;
    const pointersLength = pointers.length;
    const timeStamp = Date.now();

    // store the first input to calculate the distance and direction
    if (!session.firstInput) {
        session.firstInput = simpleCloneInputData(input, timeStamp);
    }

    // to compute scale and rotation we need to store the multiple pointers
    let isNewMultiple = false;
    if (pointersLength > 1) {
        if (!session.firstMultiple || !hasSamePrimaryPointerPair(session.firstMultiple.pointers, pointers)) {
            const prevForRebase = session.firstMultiple && session.prevInput;
            session.firstMultiple = simpleCloneInputData(input, timeStamp);
            session.firstMultiple.baseScale = (prevForRebase && Number.isFinite(prevForRebase.scale)) ? prevForRebase.scale : 1;
            session.firstMultiple.baseRotation = (prevForRebase && Number.isFinite(prevForRebase.rotation)) ? prevForRebase.rotation : 0;
            isNewMultiple = true;
        }
    } else {
        session.firstMultiple = null;
    }

    const {firstInput, firstMultiple} = session;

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
        input.distance = Math.hypot(input.deltaX, input.deltaY);
    }

    const overallVelocityX = input.deltaTime ? (input.deltaX / input.deltaTime) : 0;
    const overallVelocityY = input.deltaTime ? (input.deltaY / input.deltaTime) : 0;
    input.overallVelocityX = overallVelocityX;
    input.overallVelocityY = overallVelocityY;
    input.overallVelocity = (Math.abs(overallVelocityX) > Math.abs(overallVelocityY)) ? overallVelocityX : overallVelocityY;

    input.scale = firstMultiple ? (firstMultiple.baseScale * getScale(firstMultiple.pointers, pointers)) : 1;
    const hasPrevMultiple = !isNewMultiple && session.prevInput && session.prevInput.pointers.length > 1;
    if (!firstMultiple) {
        input.rotation = 0;
    } else if (!getDistance(pointers[0], pointers[1], PROPS_CLIENT_XY)) {
        input.rotation = hasPrevMultiple ? session.prevInput.rotation : firstMultiple.baseRotation;
    } else {
        input.rotation = firstMultiple.baseRotation + getRotation(firstMultiple.pointers, pointers);
        if (hasPrevMultiple) {
            input.rotation = session.prevInput.rotation + normalizeAngle(input.rotation - session.prevInput.rotation);
        }
    }
    if ((input.eventType & (INPUT_END | INPUT_CANCEL)) &&
        (pointersLength - input.changedPointers.length) < 2) {
        session.firstMultiple = null;
    }

    input.maxPointers = session.prevInput ? Math.max(pointersLength, session.prevInput.maxPointers) : pointersLength;

    computeIntervalInputData(session, input);

    // find the correct target (use composedPath when target is retargeted to a ShadowRoot host)
    let target = manager.element;
    const {srcEvent} = input;
    let srcEventTarget = srcEvent.target;
    if (!srcEventTarget || srcEventTarget.shadowRoot) {
        srcEventTarget = srcEvent.composedPath()[0] || srcEventTarget;
    }
    if (srcEventTarget !== target && hasParent(srcEventTarget, target)) {
        target = srcEventTarget;
    }
    input.target = target;
}

function computeDeltaXY(session, input) {
    const {center} = input;
    let offset = session.offsetDelta;
    let prevDelta = session.prevDelta;
    const prevInput = session.prevInput;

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

function hasSampleMotion(samples, ref) {
    for (let i = 0; i < samples.length - 1; i++) {
        if (samples[i].x !== ref.x || samples[i].y !== ref.y) {
            return true;
        }
    }
    return false;
}

/**
 * track recent samples on the session and compute recency-weighted linear velocity (px/ms)
 * @param {Object} session
 * @param {Object} input
 */
function computeIntervalInputData(session, input) {
    const samples = (session.velocitySamples ||= []);
    const {eventType, srcEvent, deltaX: x, deltaY: y} = input;

    if (eventType === INPUT_CANCEL) {
        samples.length = 0;
        input.velocity = 0;
        input.velocityX = 0;
        input.velocityY = 0;
        input.direction = session.prevInput?.direction || DIRECTION_NONE;
        return;
    }

    const timeStamp = (Number.isFinite(srcEvent.timeStamp) && srcEvent.timeStamp > 0) ?
        srcEvent.timeStamp : input.timeStamp;
    const hasFiniteSample = Number.isFinite(timeStamp) && Number.isFinite(x) && Number.isFinite(y);

    if (eventType === INPUT_END) {
        if (samples.length > 0 && hasFiniteSample) {
            const lastSample = samples[samples.length - 1];
            const dt = timeStamp - lastSample.t;
            if (dt > VELOCITY_ASSUME_STOPPED_MS || dt < -VELOCITY_HORIZON_MS) {
                samples.length = 0;
            } else if (dt >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
                (x !== lastSample.x || y !== lastSample.y) &&
                (samples.length < 3 || !hasSampleMotion(samples, lastSample))) {
                samples.push({t: timeStamp, x, y});
            }
        }
    } else {
        const capturedByCoalesced = eventType === INPUT_MOVE &&
            !(session.prevInput && (session.prevInput.eventType & (INPUT_END | INPUT_CANCEL))) &&
            ingestCoalescedSamples(samples, input, srcEvent, timeStamp, x, y);
        if (!capturedByCoalesced && hasFiniteSample) {
            recordVelocitySample(samples, timeStamp, x, y);
        }
    }

    computeWeightedVelocity(samples, input);

    if (eventType === INPUT_MOVE && input.direction === DIRECTION_NONE && session.prevInput) {
        const prev = session.prevInput;
        const moveDir = getDirection(x - (prev.deltaX || 0), y - (prev.deltaY || 0));
        input.direction = (moveDir !== DIRECTION_NONE) ? moveDir : (prev.direction || DIRECTION_NONE);
    }
}

/**
 * ingest sub-frame coalesced PointerEvent samples for single-pointer moves
 * @param {Array} samples
 * @param {Object} input
 * @param {Object} srcEvent
 * @param {Number} timeStamp
 * @param {Number} x
 * @param {Number} y
 * @returns {Boolean} true if the final coalesced sample already captured (x, y) within the active window
 */
function ingestCoalescedSamples(samples, input, srcEvent, timeStamp, x, y) {
    // getCoalescedEvents() landed in Safari 18.2 (Baseline Newly available), so keep the runtime guard
    if (input.pointers.length !== 1 ||
        !Number.isFinite(srcEvent.timeStamp) || !(srcEvent.timeStamp > 0) ||
        !srcEvent.getCoalescedEvents ||
        !Number.isFinite(srcEvent.clientX) || !Number.isFinite(srcEvent.clientY) ||
        !Number.isFinite(x) || !Number.isFinite(y)) {
        return false;
    }

    const coalesced = srcEvent.getCoalescedEvents();
    if (!coalesced || coalesced.length <= 1) {
        return false;
    }

    let lastRecordedT = -1;
    let lastRecordedX = 0;
    let lastRecordedY = 0;

    for (const c of coalesced) {
        const cTime = c.timeStamp;
        if (Number.isFinite(cTime) && cTime > 0 &&
            (timeStamp - cTime) >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
            (timeStamp - cTime) <= VELOCITY_HORIZON_MS &&
            Number.isFinite(c.clientX) && Number.isFinite(c.clientY) &&
            (samples.length === 0 || (cTime - samples[samples.length - 1].t) >= VELOCITY_MIN_COALESCED_INTERVAL_MS)) {
            const cx = x + (c.clientX - srcEvent.clientX);
            const cy = y + (c.clientY - srcEvent.clientY);
            recordVelocitySample(samples, cTime, cx, cy);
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
 * @param {Array} samples
 * @param {Number} timeStamp
 * @param {Number} x
 * @param {Number} y
 */
function recordVelocitySample(samples, timeStamp, x, y) {
    if (samples.length > 0) {
        const lastSample = samples[samples.length - 1];
        const dt = timeStamp - lastSample.t;
        if (dt > VELOCITY_ASSUME_STOPPED_MS || dt < -VELOCITY_HORIZON_MS) {
            samples.length = 0;
        } else if (dt < 0) {
            return;
        } else if (dt < VELOCITY_MIN_SAMPLE_INTERVAL_MS) {
            lastSample.x = x;
            lastSample.y = y;
            return;
        }
    }

    if (samples.length >= VELOCITY_HISTORY_CAPACITY) {
        const recycled = samples.shift();
        recycled.t = timeStamp;
        recycled.x = x;
        recycled.y = y;
        samples.push(recycled);
    } else {
        samples.push({t: timeStamp, x, y});
    }
}

/**
 * compute recency-weighted 1st-order least-squares velocity (px/ms) over samples within VELOCITY_HORIZON_MS
 * @param {Array} samples
 * @param {Object} input
 */
function computeWeightedVelocity(samples, input) {
    const len = samples.length;
    let vx = 0;
    let vy = 0;

    if (len >= 2) {
        const newest = samples[len - 1];
        const newestTime = newest.t;
        let startIdx = len - 1;
        while (startIdx > 0 && (newestTime - samples[startIdx - 1].t) <= VELOCITY_HORIZON_MS) {
            startIdx--;
        }

        const oldest = samples[startIdx];
        const span = newestTime - oldest.t;
        if (span > 0) {
            const invSpan = 1 / span;
            vx = (newest.x - oldest.x) * invSpan;
            vy = (newest.y - oldest.y) * invSpan;

            if (len - startIdx > 2) {
                let sw = 1;
                let st = 0;
                let stt = 0;
                let sx = 0;
                let stx = 0;
                let sy = 0;
                let sty = 0;

                for (let i = startIdx; i < len - 1; i++) {
                    const s = samples[i];
                    const tau = (s.t - newestTime) * invSpan;
                    const u = 1 + tau;
                    const w = 0.1 + 0.9 * u * u;
                    const wt = w * tau;
                    const dx = s.x - newest.x;
                    const dy = s.y - newest.y;

                    sw += w;
                    st += wt;
                    stt += wt * tau;
                    sx += w * dx;
                    stx += wt * dx;
                    sy += w * dy;
                    sty += wt * dy;
                }

                let denom = sw * stt - st * st;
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
    input.velocity = (Math.abs(vx) > Math.abs(vy)) ? vx : vy;
    input.direction = getDirection(vx, vy);
}

/**
 * create a simple clone from the input used for storage of firstInput and firstMultiple
 * @param {Object} input
 * @param {Number} [timeStamp]
 * @returns {Object} clonedInputData
 */
function simpleCloneInputData(input, timeStamp = Date.now()) {
    // make a simple copy of the pointers because we will get a reference if we don't
    // we only need clientXY and pointer identity for the calculations
    const pointers = input.pointers.map(({clientX, clientY, pointerId}) => ({
        clientX,
        clientY,
        pointerId
    }));

    return {
        timeStamp,
        pointers,
        center: getCenter(pointers)
    };
}

/**
 * get the center of all the pointers
 * @param {Array} pointers
 * @return {Object} center contains `x` and `y` properties
 */
function getCenter(pointers) {
    const pointersLength = pointers.length;

    if (!pointersLength) {
        return {x: 0, y: 0};
    }

    // no need to loop when only one pointer
    if (pointersLength === 1) {
        return {
            x: pointers[0].clientX,
            y: pointers[0].clientY
        };
    }

    let x = 0;
    let y = 0;
    for (const pointer of pointers) {
        x += pointer.clientX;
        y += pointer.clientY;
    }

    return {
        x: x / pointersLength,
        y: y / pointersLength
    };
}

/**
 * get the direction between two points
 * @param {Number} x
 * @param {Number} y
 * @return {Number} direction
 */
function getDirection(x, y) {
    if ((x === 0 && y === 0) || Number.isNaN(x) || Number.isNaN(y)) {
        return DIRECTION_NONE;
    }

    if (Math.abs(x) >= Math.abs(y)) {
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
function getDistance(p1, p2, props = PROPS_XY) {
    const x = p2[props[0]] - p1[props[0]];
    const y = p2[props[1]] - p1[props[1]];

    return Math.hypot(x, y);
}

/**
 * calculate the angle between two coordinates
 * @param {Object} p1
 * @param {Object} p2
 * @param {Array} [props] containing x and y keys
 * @return {Number} angle
 */
function getAngle(p1, p2, props = PROPS_XY) {
    const x = p2[props[0]] - p1[props[0]];
    const y = p2[props[1]] - p1[props[1]];
    return Math.atan2(y, x) * 180 / Math.PI;
}

/**
 * normalize an angle delta in degrees into [-180, 180]
 * @param {Number} angle
 * @return {Number}
 */
function normalizeAngle(angle) {
    if (!Number.isFinite(angle)) {
        return 0;
    }
    angle %= 360;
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
    const startDist = getDistance(start[0], start[1], PROPS_CLIENT_XY);
    const endDist = getDistance(end[0], end[1], PROPS_CLIENT_XY);
    if (!startDist || !endDist || !Number.isFinite(startDist) || !Number.isFinite(endDist)) {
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
    const startDist = getDistance(start[0], start[1], PROPS_CLIENT_XY);
    if (!startDist || !Number.isFinite(startDist)) {
        return 1;
    }
    const endDist = getDistance(end[0], end[1], PROPS_CLIENT_XY);
    return Number.isFinite(endDist) ? (endDist / startDist) : 1;
}
