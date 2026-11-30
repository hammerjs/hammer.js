import {
    DIRECTION_DOWN,
    DIRECTION_LEFT,
    DIRECTION_NONE,
    DIRECTION_RIGHT,
    DIRECTION_UP,
    INPUT_CANCEL,
    INPUT_END,
    INPUT_MOVE,
    INPUT_START,
} from './constants.ts';
import { getWindowForElement, hasParent } from './dom.ts';
import type { Manager } from './manager.ts';
import { directionToName } from './recognizer.ts';
import type {
    ClonedInputData,
    GestureDomEvent,
    HammerEvent,
    HammerEventExtra,
    HammerInput,
    HammerSession,
    InputPhase,
    Point,
    PointerLike,
} from './types.ts';
import { now } from './utils.ts';
import { VelocityTracker } from './velocity.ts';

const PROPS_XY = ['x', 'y'] as const;
const PROPS_CLIENT_XY = ['clientX', 'clientY'] as const;

const DOM_EVENT_INIT: EventInit = {
    bubbles: true,
    cancelable: true,
    composed: true,
};

function hasSamePrimaryPointerPair(
    startPointers: PointerLike[],
    pointers: PointerLike[],
): boolean {
    return startPointers.length >= 2 && pointers.length >= 2 &&
        startPointers[0].pointerId === pointers[0].pointerId &&
        startPointers[1].pointerId === pointers[1].pointerId;
}

/**
 * Compute gesture geometry, deltas, scale, rotation, velocity, and target on `input`.
 */
export function computeInputData(manager: Manager, input: HammerInput): void {
    const { session } = manager;
    const { pointers, srcEvent } = input;
    const timeStamp = srcEvent.timeStamp > 0 ? srcEvent.timeStamp : now();

    session.firstInput ||= simpleCloneInputData(input, timeStamp);

    input.center = getCenter(pointers);
    input.timeStamp = timeStamp;
    input.deltaTime = Math.max(0, timeStamp - session.firstInput.timeStamp);

    computeDeltaXY(session, input);
    input.offsetDirection = getDirection(input.deltaX, input.deltaY);
    input.angle = Math.atan2(input.deltaY, input.deltaX) * 180 / Math.PI;
    input.distance = Math.hypot(input.deltaX, input.deltaY);

    computeScaleAndRotation(session, input, timeStamp);

    input.maxPointers = session.prevInput
        ? Math.max(pointers.length, session.prevInput.maxPointers)
        : pointers.length;

    computeIntervalInputData(session, input);
    input.target = resolveEventTarget(srcEvent, manager.element!);
}

/**
 * Compute cumulative `(deltaX, deltaY)` across pointer-count changes without jumps.
 */
export function computeDeltaXY(session: HammerSession, input: HammerInput): void {
    const { center } = input;
    const prevInput = session.prevInput;

    let offset = session.offsetDelta;
    let prevDelta = session.prevDelta;

    if (!offset || input.eventType === INPUT_START || (prevInput && (prevInput.eventType & (INPUT_END | INPUT_CANCEL)))) {
        prevDelta = session.prevDelta = {
            x: prevInput ? prevInput.deltaX : 0,
            y: prevInput ? prevInput.deltaY : 0,
        };

        offset = session.offsetDelta = {
            x: center.x,
            y: center.y,
        };
    }

    input.deltaX = prevDelta!.x + (center.x - offset.x);
    input.deltaY = prevDelta!.y + (center.y - offset.y);
}

/**
 * Track the primary multi-touch pointer pair and compute rebased `scale` and unwrapped `rotation`.
 */
function computeScaleAndRotation(session: HammerSession, input: HammerInput, timeStamp: number): void {
    const { pointers } = input;
    const pointersLength = pointers.length;

    let isNewMultiple = false;
    if (pointersLength > 1) {
        if (!session.firstMultiple || !hasSamePrimaryPointerPair(session.firstMultiple.pointers, pointers)) {
            const prevForRebase = session.firstMultiple && session.prevInput;
            const fm = session.firstMultiple = simpleCloneInputData(input, timeStamp);
            fm.baseScale = prevForRebase ? prevForRebase.scale : 1;
            fm.baseRotation = prevForRebase ? prevForRebase.rotation : 0;
            fm.startDist = getDistance(fm.pointers[0], fm.pointers[1], PROPS_CLIENT_XY);
            fm.startAngle = fm.startDist ? getAngle(fm.pointers[1], fm.pointers[0], PROPS_CLIENT_XY) : 0;
            isNewMultiple = true;
        }
    } else {
        session.firstMultiple = null;
    }

    const { firstMultiple } = session;
    if (!firstMultiple) {
        input.scale = 1;
        input.rotation = 0;
    } else if (isNewMultiple) {
        input.scale = firstMultiple.baseScale!;
        input.rotation = firstMultiple.baseRotation!;
    } else {
        const hasPrevMultiple = Boolean(session.prevInput && session.prevInput.pointers.length > 1);
        const endDist = getDistance(pointers[0], pointers[1], PROPS_CLIENT_XY);
        input.scale = firstMultiple.baseScale! * (firstMultiple.startDist ? (endDist / firstMultiple.startDist) : 1);
        if (!endDist) {
            input.rotation = hasPrevMultiple ? session.prevInput!.rotation : firstMultiple.baseRotation!;
        } else {
            const rawRot = firstMultiple.startDist
                ? normalizeAngle(getAngle(pointers[1], pointers[0], PROPS_CLIENT_XY) - firstMultiple.startAngle!)
                : 0;
            input.rotation = firstMultiple.baseRotation! + rawRot;
            if (hasPrevMultiple) {
                input.rotation = session.prevInput!.rotation + normalizeAngle(input.rotation - session.prevInput!.rotation);
            }
        }
    }

    if ((input.eventType & (INPUT_END | INPUT_CANCEL)) &&
        (pointersLength - input.changedPointers.length) < 2) {
        session.firstMultiple = null;
    }
}

/**
 * Track recent samples on the session and compute recency-weighted linear velocity (px/ms).
 */
export function computeIntervalInputData(session: HammerSession, input: HammerInput): void {
    const tracker = (session.velocityTracker ||= new VelocityTracker());
    const { eventType, deltaX: x, deltaY: y } = input;

    if (eventType === INPUT_CANCEL) {
        tracker.reset();
        input.speed = 0;
        input.velocityX = 0;
        input.velocityY = 0;
        input.direction = session.prevInput?.direction || DIRECTION_NONE;
        return;
    }

    tracker.addInput(input, session.prevInput);
    const { velocityX, velocityY, speed } = tracker.compute();
    input.velocityX = velocityX;
    input.velocityY = velocityY;
    input.speed = speed;
    input.direction = getDirection(velocityX, velocityY);

    if (eventType === INPUT_MOVE && input.direction === DIRECTION_NONE && session.prevInput) {
        const prev = session.prevInput;
        const moveDir = getDirection(x - prev.deltaX, y - prev.deltaY);
        input.direction = (moveDir !== DIRECTION_NONE) ? moveDir : (prev.direction || DIRECTION_NONE);
    }
}

/**
 * Resolve the deepest DOM target within `managerElement`, supporting Shadow DOM retargeting and slots.
 */
function resolveEventTarget(srcEvent: PointerEvent | FocusEvent, managerElement: EventTarget): EventTarget {
    let srcEventTarget = srcEvent.target;
    let path: EventTarget[] | undefined;
    if (!srcEventTarget || (srcEventTarget as Element).shadowRoot) {
        path = srcEvent.composedPath?.();
        srcEventTarget = path?.[0] || srcEventTarget;
    }
    if (
        srcEventTarget && srcEventTarget !== managerElement && (
            hasParent(srcEventTarget, managerElement) ||
            Boolean((path ?? srcEvent.composedPath?.())?.includes(managerElement))
        )
    ) {
        return srcEventTarget;
    }
    return managerElement;
}

export function simpleCloneInputData(
    input: { pointers: PointerLike[] },
    timeStamp: number = now(),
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
    if (x === 0 && y === 0) {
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
    angle %= 360;
    if (angle > 180) {
        angle -= 360;
    } else if (angle < -180) {
        angle += 360;
    }
    return angle || 0;
}

function inputPhaseStr(eventType: number): InputPhase {
    if (eventType & INPUT_CANCEL) {
        return 'cancel';
    }
    if (eventType & INPUT_END) {
        return 'end';
    }
    if (eventType & INPUT_START) {
        return 'start';
    }
    return 'move';
}

/**
 * Build a clean, immutable-per-emit `HammerEvent` snapshot from internal `HammerInput` or an existing `HammerEvent`.
 */
export function buildEmittedEvent(
    type: string,
    data: HammerInput | HammerEvent,
    extra?: HammerEventExtra,
): HammerEvent {
    const { srcEvent } = data;
    let preventDefault = data.preventDefault;
    if (!preventDefault) {
        preventDefault = () => {
            srcEvent?.preventDefault?.();
        };
        if ('eventType' in data) {
            data.preventDefault = preventDefault;
        }
    }

    if ('eventType' in data) {
        const event: Record<string, unknown> = {
            type,
            target: data.target,
            srcEvent,
            preventDefault,
            phase: inputPhaseStr(data.eventType),
            timeStamp: data.timeStamp,
            deltaTime: data.deltaTime,
            pointerType: data.pointerType,
            pointers: data.pointers,
            center: data.center,
            deltaX: data.deltaX,
            deltaY: data.deltaY,
            distance: data.distance,
            angle: data.angle,
            velocityX: data.velocityX,
            velocityY: data.velocityY,
            speed: data.speed,
            direction: directionToName(data.direction),
            offsetDirection: directionToName(data.offsetDirection),
        };
        if (extra) {
            Object.assign(event, extra);
            event.type = type;
        }
        return event as unknown as HammerEvent;
    }

    return {
        ...data,
        ...extra,
        type,
        preventDefault,
    };
}

/**
 * Dispatch a composed DOM `Event` with `event.gesture = data`.
 */
export function triggerDomEvent(event: string, data: HammerEvent, fallbackTarget: EventTarget): void {
    const target = (data.target || fallbackTarget) as EventTarget | null;
    if (!target?.dispatchEvent) {
        return;
    }
    const win = getWindowForElement(target) as Window & { Event?: typeof Event };
    const EventCtor = typeof win?.Event === 'function' ? win.Event : (typeof Event === 'function' ? Event : null);
    if (!EventCtor) {
        return;
    }
    const gestureEvent = new EventCtor(event, DOM_EVENT_INIT) as GestureDomEvent;
    gestureEvent.gesture = data;
    target.dispatchEvent(gestureEvent);
}
