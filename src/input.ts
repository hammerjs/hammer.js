import {
    DIRECTION_DOWN,
    DIRECTION_LEFT,
    DIRECTION_NONE,
    DIRECTION_RIGHT,
    DIRECTION_UP,
    FORCED_STOP,
    INPUT_CANCEL,
    INPUT_END,
    INPUT_MOVE,
    INPUT_START,
    INPUT_TYPE_MOUSE,
    INPUT_TYPE_PEN,
    INPUT_TYPE_TOUCH,
    STATE_BEGAN,
    STATE_CANCELLED,
    STATE_CHANGED,
    STATE_POSSIBLE,
    STATE_RECOGNIZED,
} from './constants.ts';
import type { Manager } from './manager.ts';
import type {
    ClonedInputData,
    HammerInput,
    HammerSession,
    HammerSrcEvent,
    InputCallback,
    Point,
    PointerLike,
    PointerType,
    RawInputData,
    VelocitySample,
} from './types.ts';
import { getWindowForElement, hasParent } from './utils.ts';

const VELOCITY_HISTORY_CAPACITY = 32;
const VELOCITY_HORIZON_MS = 100;
const VELOCITY_ASSUME_STOPPED_MS = 40;
const VELOCITY_MIN_COALESCED_INTERVAL_MS = 4;
const VELOCITY_MIN_SAMPLE_INTERVAL_MS = 1;

const PROPS_XY = ['x', 'y'] as const;
const PROPS_CLIENT_XY = ['clientX', 'clientY'] as const;

export const POINTER_INPUT_MAP: Map<string, number> = new Map([
    ['pointerdown', INPUT_START],
    ['pointermove', INPUT_MOVE],
    ['pointerup', INPUT_END],
    ['pointercancel', INPUT_CANCEL],
]);

const POINTER_WINDOW_EVENTS = ['pointermove', 'pointerup', 'pointercancel', 'blur'] as const;

/**
 * Pointer Events input manager.
 */
export class Input {
    manager: Manager;
    callback: InputCallback;
    element: EventTarget;
    target: EventTarget;
    store: PointerEvent[];
    domHandler: (ev: Event) => void;
    _evWinTarget: Window | null;

    constructor(manager: Manager, callback: InputCallback) {
        this.manager = manager;
        this.callback = callback;
        this.element = manager.element!;
        this.target = manager.options.inputTarget!;
        this.store = [];
        this._evWinTarget = null;

        // Wrapper around handler for enabled state, bypassing events cleanly when disabled.
        this.domHandler = (ev: Event) => {
            if (!manager.element) {
                return;
            }
            const { enable } = manager.options;
            if (typeof enable === 'function' ? enable.call(manager, manager) : enable) {
                manager._wasDisabled = false;
                this.handler(ev as PointerEvent | FocusEvent);
            } else if (!manager._wasDisabled) {
                manager._wasDisabled = true;
                manager.stop(true);
                this.reset();
            }
        };

        this.init();
    }

    /**
     * Bind Pointer Events and window blur listeners.
     */
    init(): void {
        this._evWinTarget = getWindowForElement(this.target || this.element);
        this.target.addEventListener('pointerdown', this.domHandler);
        for (const type of POINTER_WINDOW_EVENTS) {
            this._evWinTarget.addEventListener(type, this.domHandler);
        }
    }

    /**
     * Unbind listeners and clear active pointer state.
     */
    destroy(): void {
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
     * Handle incoming PointerEvent or window blur events.
     */
    handler(ev: PointerEvent | FocusEvent): void {
        const { store } = this;
        let removePointer = false;

        if (ev.type === 'blur') {
            if (store.length) {
                const cancelled = store.slice();
                store.length = 0;
                this.callback(this.manager, INPUT_CANCEL, {
                    pointers: cancelled,
                    changedPointers: cancelled,
                    pointerType: cancelled[0].pointerType,
                    srcEvent: ev,
                });
            }
            return;
        }

        const pe = ev as PointerEvent;
        let eventType = POINTER_INPUT_MAP.get(pe.type);
        if (!eventType || (!(eventType & INPUT_START) && !store.length)) {
            return;
        }
        const { pointerType } = pe;

        if (!isAllowedPointerType(this.manager, pointerType)) {
            return;
        }

        let storeIndex: number;
        if (eventType & INPUT_START) {
            // Non-touch pointers must start with primary button / stylus tip contact (button === 0).
            if (pe.button !== 0 && pointerType !== INPUT_TYPE_TOUCH) {
                return;
            }
            // Per W3C Pointer Events, a primary pointerdown only occurs when no other
            // pointer of that type is active; purge any leaked pointers of the same type.
            if (pe.isPrimary && store.length) {
                for (let i = store.length - 1; i >= 0; i--) {
                    if (store[i].pointerType === pointerType) {
                        store.splice(i, 1);
                    }
                }
            }
            storeIndex = store.findIndex((p) => p.pointerId === pe.pointerId);
            if (storeIndex < 0) {
                store.push(pe);
                storeIndex = store.length - 1;
            }
        } else {
            storeIndex = store.findIndex((p) => p.pointerId === pe.pointerId);
            if (storeIndex < 0) {
                return;
            }
            if (eventType & (INPUT_END | INPUT_CANCEL)) {
                removePointer = true;
            } else if (
                eventType & INPUT_MOVE &&
                (pointerType === INPUT_TYPE_MOUSE || pointerType === INPUT_TYPE_PEN) &&
                !(pe.buttons & 1)
            ) {
                eventType = INPUT_END;
                removePointer = true;
            }
        }

        store[storeIndex] = pe;
        const pointers = store.slice();

        if (removePointer) {
            store.splice(storeIndex, 1);
        }

        this.callback(this.manager, eventType, {
            pointers,
            changedPointers: [pe],
            pointerType,
            srcEvent: pe,
        });
    }

    /**
     * Clear any tracked active pointer state.
     */
    reset(): void {
        this.store.length = 0;
    }
}

/**
 * Check whether a pointerType is allowed by `manager.options.pointerTypes`.
 */
export function isAllowedPointerType(manager: Manager, pointerType: PointerType): boolean {
    const allowed = manager.options.pointerTypes;
    return !allowed || (Array.isArray(allowed) && allowed.includes(pointerType));
}

/**
 * Process normalized input from `Input` and run manager recognition.
 */
export function inputHandler(manager: Manager, eventType: number, rawInput: RawInputData): void {
    const input = rawInput as HammerInput;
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
                if (
                    req.manager && req.manager !== manager &&
                    !req.manager.session.prevInput &&
                    (req.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_BEGAN | STATE_CHANGED))
                ) {
                    req.state = STATE_POSSIBLE;
                }
            }
        }
        manager.session = {};
    }

    input.eventType = eventType;

    computeInputData(manager, input);

    try {
        manager.emit('hammer.input', input);
        manager.recognize(input);
    } finally {
        if (manager.element) {
            manager.session.prevInput =
                (input.isFinal || manager.session.stopped === FORCED_STOP) ? null : input;
        }
    }
}

export function hasSamePrimaryPointerPair(
    startPointers: PointerLike[],
    pointers: PointerLike[],
): boolean {
    return startPointers.length >= 2 && pointers.length >= 2 &&
        startPointers[0].pointerId === pointers[0].pointerId &&
        startPointers[1].pointerId === pointers[1].pointerId;
}

/**
 * Compute gesture geometry, delta, scale, rotation, velocity, and target on `input`.
 */
export function computeInputData(manager: Manager, input: HammerInput): void {
    const { session } = manager;
    const { pointers } = input;
    const pointersLength = pointers.length;
    const timeStamp = Date.now();

    if (!session.firstInput) {
        session.firstInput = simpleCloneInputData(input, timeStamp);
    }

    // Track primary pointer pair for scale & rotation rebasing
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

    const { firstInput, firstMultiple } = session;

    input.center = getCenter(pointers);
    input.timeStamp = timeStamp;
    input.deltaTime = input.timeStamp - firstInput.timeStamp;

    computeDeltaXY(session, input);
    input.offsetDirection = getDirection(input.deltaX, input.deltaY);
    input.angle = Math.atan2(input.deltaY || 0, input.deltaX || 0) * 180 / Math.PI;
    input.distance = Math.hypot(input.deltaX, input.deltaY);

    const overallVelocityX = input.deltaTime ? (input.deltaX / input.deltaTime) : 0;
    const overallVelocityY = input.deltaTime ? (input.deltaY / input.deltaTime) : 0;
    input.overallVelocityX = overallVelocityX;
    input.overallVelocityY = overallVelocityY;
    input.overallVelocity = (Math.abs(overallVelocityX) > Math.abs(overallVelocityY)) ? overallVelocityX : overallVelocityY;

    input.scale = firstMultiple ? (firstMultiple.baseScale! * getScale(firstMultiple.pointers, pointers)) : 1;
    const hasPrevMultiple = Boolean(!isNewMultiple && session.prevInput && session.prevInput.pointers.length > 1);
    if (!firstMultiple) {
        input.rotation = 0;
    } else {
        const curDist = getDistance(pointers[0], pointers[1], PROPS_CLIENT_XY);
        if (!curDist || !Number.isFinite(curDist)) {
            input.rotation = hasPrevMultiple ? session.prevInput!.rotation : firstMultiple.baseRotation!;
        } else {
            input.rotation = firstMultiple.baseRotation! + getRotation(firstMultiple.pointers, pointers);
            if (hasPrevMultiple) {
                input.rotation = session.prevInput!.rotation + normalizeAngle(input.rotation - session.prevInput!.rotation);
            }
        }
    }
    if ((input.eventType & (INPUT_END | INPUT_CANCEL)) &&
        (pointersLength - input.changedPointers.length) < 2) {
        session.firstMultiple = null;
    }

    input.maxPointers = session.prevInput ? Math.max(pointersLength, session.prevInput.maxPointers) : pointersLength;

    computeIntervalInputData(session, input);

    // Resolve target (use composedPath when target is retargeted to a ShadowRoot host)
    let target = manager.element!;
    const srcEvent = input.srcEvent as HammerSrcEvent;
    let srcEventTarget = srcEvent.target;
    if (!srcEventTarget || (srcEventTarget as Element).shadowRoot) {
        srcEventTarget = srcEvent.composedPath?.()[0] || srcEventTarget;
    }
    if (srcEventTarget && srcEventTarget !== target && hasParent(srcEventTarget, target)) {
        target = srcEventTarget;
    }
    input.target = target;
}

export function computeDeltaXY(session: HammerSession, input: HammerInput): void {
    const { center } = input;
    const prevInput = session.prevInput;

    if (!Number.isFinite(center.x) || !Number.isFinite(center.y)) {
        input.deltaX = prevInput && Number.isFinite(prevInput.deltaX) ? prevInput.deltaX : 0;
        input.deltaY = prevInput && Number.isFinite(prevInput.deltaY) ? prevInput.deltaY : 0;
        return;
    }

    let offset = session.offsetDelta;
    let prevDelta = session.prevDelta;

    if (!offset || input.eventType === INPUT_START || (prevInput && (prevInput.eventType & (INPUT_END | INPUT_CANCEL)))) {
        prevDelta = session.prevDelta = {
            x: prevInput && Number.isFinite(prevInput.deltaX) ? prevInput.deltaX : 0,
            y: prevInput && Number.isFinite(prevInput.deltaY) ? prevInput.deltaY : 0,
        };

        offset = session.offsetDelta = {
            x: center.x,
            y: center.y,
        };
    }

    input.deltaX = prevDelta!.x + (center.x - offset.x);
    input.deltaY = prevDelta!.y + (center.y - offset.y);
}

function hasSampleMotion(samples: VelocitySample[], ref: VelocitySample): boolean {
    for (let i = 0; i < samples.length - 1; i++) {
        if (samples[i].x !== ref.x || samples[i].y !== ref.y) {
            return true;
        }
    }
    return false;
}

/**
 * Track recent samples on the session and compute recency-weighted linear velocity (px/ms).
 */
export function computeIntervalInputData(session: HammerSession, input: HammerInput): void {
    const samples = (session.velocitySamples ||= []);
    const { eventType, deltaX: x, deltaY: y } = input;
    const srcEvent = input.srcEvent as HammerSrcEvent;

    if (eventType === INPUT_CANCEL) {
        samples.length = 0;
        input.velocity = 0;
        input.velocityX = 0;
        input.velocityY = 0;
        input.direction = session.prevInput?.direction || DIRECTION_NONE;
        return;
    }

    const timeStamp = (Number.isFinite(srcEvent.timeStamp) && (srcEvent.timeStamp as number) > 0)
        ? (srcEvent.timeStamp as number)
        : input.timeStamp;
    const hasFiniteSample = Number.isFinite(timeStamp) && Number.isFinite(x) && Number.isFinite(y);

    if (eventType === INPUT_END) {
        if (samples.length > 0 && hasFiniteSample) {
            const lastSample = samples[samples.length - 1];
            const dt = timeStamp - lastSample.t;
            if (dt > VELOCITY_ASSUME_STOPPED_MS || dt < -VELOCITY_HORIZON_MS) {
                samples.length = 0;
            } else if (
                dt >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
                (x !== lastSample.x || y !== lastSample.y) &&
                (samples.length < 3 || !hasSampleMotion(samples, lastSample))
            ) {
                samples.push({ t: timeStamp, x, y });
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

function ingestCoalescedSamples(
    samples: VelocitySample[],
    input: HammerInput,
    srcEvent: HammerSrcEvent,
    timeStamp: number,
    x: number,
    y: number,
): boolean {
    // getCoalescedEvents() landed in Safari 18.2 (Baseline Newly available), so keep the runtime guard
    if (
        input.pointers.length !== 1 ||
        !Number.isFinite(srcEvent.timeStamp) || !((srcEvent.timeStamp as number) > 0) ||
        !srcEvent.getCoalescedEvents ||
        !Number.isFinite(srcEvent.clientX) || !Number.isFinite(srcEvent.clientY) ||
        !Number.isFinite(x) || !Number.isFinite(y)
    ) {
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
        if (
            Number.isFinite(cTime) && cTime > 0 &&
            (timeStamp - cTime) >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
            (timeStamp - cTime) <= VELOCITY_HORIZON_MS &&
            Number.isFinite(c.clientX) && Number.isFinite(c.clientY) &&
            (samples.length === 0 || (cTime - samples[samples.length - 1].t) >= VELOCITY_MIN_COALESCED_INTERVAL_MS)
        ) {
            const cx = x + (c.clientX - (srcEvent.clientX as number));
            const cy = y + (c.clientY - (srcEvent.clientY as number));
            recordVelocitySample(samples, cTime, cx, cy);
            lastRecordedT = cTime;
            lastRecordedX = cx;
            lastRecordedY = cy;
        }
    }

    return lastRecordedT !== -1 && lastRecordedX === x && lastRecordedY === y &&
        (timeStamp - lastRecordedT) <= VELOCITY_ASSUME_STOPPED_MS;
}

function recordVelocitySample(samples: VelocitySample[], timeStamp: number, x: number, y: number): void {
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
        const recycled = samples.shift()!;
        recycled.t = timeStamp;
        recycled.x = x;
        recycled.y = y;
        samples.push(recycled);
    } else {
        samples.push({ t: timeStamp, x, y });
    }
}

function computeWeightedVelocity(samples: VelocitySample[], input: HammerInput): void {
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

export function simpleCloneInputData(
    input: { pointers: PointerLike[] },
    timeStamp: number = Date.now(),
): ClonedInputData {
    const pointers = input.pointers.map(({ clientX, clientY, pointerId }) => ({
        clientX,
        clientY,
        pointerId,
    }));

    return {
        timeStamp,
        pointers,
        center: getCenter(pointers),
    };
}

export function getCenter(pointers: PointerLike[]): Point {
    const pointersLength = pointers.length;

    if (!pointersLength) {
        return { x: 0, y: 0 };
    }

    if (pointersLength === 1) {
        return {
            x: pointers[0].clientX,
            y: pointers[0].clientY,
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
        y: y / pointersLength,
    };
}

export function getDirection(x: number, y: number): number {
    if ((x === 0 && y === 0) || Number.isNaN(x) || Number.isNaN(y)) {
        return DIRECTION_NONE;
    }

    if (Math.abs(x) >= Math.abs(y)) {
        return x < 0 ? DIRECTION_LEFT : DIRECTION_RIGHT;
    }
    return y < 0 ? DIRECTION_UP : DIRECTION_DOWN;
}

export function getDistance(
    p1: Record<string, any>,
    p2: Record<string, any>,
    props: readonly [string, string] = PROPS_XY,
): number {
    const x = p2[props[0]] - p1[props[0]];
    const y = p2[props[1]] - p1[props[1]];

    return Math.hypot(x, y);
}

export function getAngle(
    p1: Record<string, any>,
    p2: Record<string, any>,
    props: readonly [string, string] = PROPS_XY,
): number {
    const x = p2[props[0]] - p1[props[0]];
    const y = p2[props[1]] - p1[props[1]];
    return Math.atan2(y, x) * 180 / Math.PI;
}

export function normalizeAngle(angle: number): number {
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

export function getRotation(start: PointerLike[], end: PointerLike[]): number {
    const startDist = getDistance(start[0], start[1], PROPS_CLIENT_XY);
    const endDist = getDistance(end[0], end[1], PROPS_CLIENT_XY);
    if (!startDist || !endDist || !Number.isFinite(startDist) || !Number.isFinite(endDist)) {
        return 0;
    }
    return normalizeAngle(getAngle(end[1], end[0], PROPS_CLIENT_XY) - getAngle(start[1], start[0], PROPS_CLIENT_XY));
}

export function getScale(start: PointerLike[], end: PointerLike[]): number {
    const startDist = getDistance(start[0], start[1], PROPS_CLIENT_XY);
    if (!startDist || !Number.isFinite(startDist)) {
        return 1;
    }
    const endDist = getDistance(end[0], end[1], PROPS_CLIENT_XY);
    return Number.isFinite(endDist) ? (endDist / startDist) : 1;
}
