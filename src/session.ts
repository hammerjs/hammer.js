import {
    DIRECTION_NONE,
    INPUT_CANCEL,
    INPUT_END,
    INPUT_MOVE,
    INPUT_START,
} from './constants.ts';
import { hasParent } from './dom.ts';
import {
    getAngle,
    getCenter,
    getDirection,
    getDistance,
    normalizeAngle,
} from './event.ts';
import type { Point, PointerFrame } from './event.ts';
import type { PointerLike, RawPointerData } from './pointer.ts';
import type { Recognizer } from './recognizer.ts';
import { now } from './utils.ts';
import { VelocityTracker } from './velocity.ts';
import type { VelocityEstimate, VelocityInput } from './velocity.ts';

const PROPS_CLIENT_XY = ['clientX', 'clientY'] as const;

export interface SessionAnchor {
    timeStamp: number;
    pointers: Array<{ clientX: number; clientY: number; pointerId?: number }>;
    center: Point;
    baseScale?: number;
    baseRotation?: number;
    startDist?: number;
    startAngle?: number;
}

function hasSamePrimaryPointerPair(
    startPointers: PointerLike[],
    pointers: PointerLike[],
): boolean {
    return startPointers.length >= 2 && pointers.length >= 2 &&
        startPointers[0].pointerId === pointers[0].pointerId &&
        startPointers[1].pointerId === pointers[1].pointerId;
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

export function createSessionAnchor(
    input: { pointers: PointerLike[] },
    timeStamp: number = now(),
): SessionAnchor {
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

/**
 * Compute cumulative `(deltaX, deltaY)` across pointer-count changes without jumps.
 */
export function computeDeltaXY(session: GestureSession, eventType: number, center: Point): Point {
    const prevInput = session.prevInput;

    let offset = session.offsetDelta;
    let prevDelta = session.prevDelta;

    if (!offset || eventType === INPUT_START || (prevInput && (prevInput.eventType & (INPUT_END | INPUT_CANCEL)))) {
        prevDelta = session.prevDelta = {
            x: prevInput ? prevInput.deltaX : 0,
            y: prevInput ? prevInput.deltaY : 0,
        };

        offset = session.offsetDelta = {
            x: center.x,
            y: center.y,
        };
    }

    return {
        x: prevDelta!.x + (center.x - offset.x),
        y: prevDelta!.y + (center.y - offset.y),
    };
}

/**
 * Track the primary multi-touch pointer pair and compute rebased `scale` and unwrapped `rotation`.
 */
function computeScaleAndRotation(
    session: GestureSession,
    eventType: number,
    pointers: PointerLike[],
    changedPointers: PointerLike[],
    timeStamp: number,
): { scale: number; rotation: number } {
    const pointersLength = pointers.length;

    let isNewMultiple = false;
    if (pointersLength > 1) {
        if (!session.firstMultiple || !hasSamePrimaryPointerPair(session.firstMultiple.pointers, pointers)) {
            const prevForRebase = session.firstMultiple && session.prevInput;
            const fm = session.firstMultiple = createSessionAnchor({ pointers }, timeStamp);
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
    let scale: number;
    let rotation: number;

    if (!firstMultiple) {
        scale = 1;
        rotation = 0;
    } else if (isNewMultiple) {
        scale = firstMultiple.baseScale!;
        rotation = firstMultiple.baseRotation!;
    } else {
        const hasPrevMultiple = Boolean(session.prevInput && session.prevInput.pointers.length > 1);
        const endDist = getDistance(pointers[0], pointers[1], PROPS_CLIENT_XY);
        scale = firstMultiple.baseScale! * (firstMultiple.startDist ? (endDist / firstMultiple.startDist) : 1);
        if (!endDist) {
            rotation = hasPrevMultiple ? session.prevInput!.rotation : firstMultiple.baseRotation!;
        } else {
            const rawRot = firstMultiple.startDist
                ? normalizeAngle(getAngle(pointers[1], pointers[0], PROPS_CLIENT_XY) - firstMultiple.startAngle!)
                : 0;
            rotation = firstMultiple.baseRotation! + rawRot;
            if (hasPrevMultiple) {
                rotation = session.prevInput!.rotation + normalizeAngle(rotation - session.prevInput!.rotation);
            }
        }
    }

    if ((eventType & (INPUT_END | INPUT_CANCEL)) && (pointersLength - changedPointers.length) < 2) {
        session.firstMultiple = null;
    }

    return { scale, rotation };
}

/**
 * Track recent samples on the session and compute recency-weighted linear velocity (px/ms).
 */
export function computeVelocityAndDirection(
    session: GestureSession,
    input: VelocityInput,
): VelocityEstimate & { direction: number } {
    const tracker = (session.velocityTracker ||= new VelocityTracker());
    const { eventType, deltaX: x, deltaY: y } = input;

    if (eventType === INPUT_CANCEL) {
        tracker.reset();
        return {
            velocityX: 0,
            velocityY: 0,
            speed: 0,
            direction: session.prevInput?.direction || DIRECTION_NONE,
        };
    }

    tracker.addInput(input, session.prevInput);
    const { velocityX, velocityY, speed } = tracker.compute();
    let direction = getDirection(velocityX, velocityY);

    if (eventType === INPUT_MOVE && direction === DIRECTION_NONE && session.prevInput) {
        const prev = session.prevInput;
        const moveDir = getDirection(x - prev.deltaX, y - prev.deltaY);
        direction = (moveDir !== DIRECTION_NONE) ? moveDir : (prev.direction || DIRECTION_NONE);
    }

    return { velocityX, velocityY, speed, direction };
}

/**
 * Holds cross-frame pointer & recognizer state for an active gesture interaction
 * and builds immutable `PointerFrame` snapshots from incoming raw pointer batches.
 */
export class GestureSession {
    stopped: number;
    curRecognizer: Recognizer | null;
    firstInput: SessionAnchor | null;
    firstMultiple: SessionAnchor | null;
    prevInput: PointerFrame | null;
    offsetDelta: Point | null;
    prevDelta: Point | null;
    maxPointers: number;
    velocityTracker: VelocityTracker | null;

    constructor() {
        this.stopped = 0;
        this.curRecognizer = null;
        this.firstInput = null;
        this.firstMultiple = null;
        this.prevInput = null;
        this.offsetDelta = null;
        this.prevDelta = null;
        this.maxPointers = 0;
        this.velocityTracker = null;
    }

    /**
     * Reset all per-gesture session state while reusing the underlying velocity ring buffer.
     */
    reset(): void {
        this.stopped = 0;
        this.curRecognizer = null;
        this.firstInput = null;
        this.firstMultiple = null;
        this.prevInput = null;
        this.offsetDelta = null;
        this.prevDelta = null;
        this.maxPointers = 0;
        this.velocityTracker?.reset();
    }

    /**
     * Update session anchors, peak pointer count, and velocity history,
     * and return an immutable `PointerFrame` snapshot for recognizers.
     */
    createFrame(
        eventType: number,
        rawInput: RawPointerData,
        managerElement: EventTarget,
        isFirst = false,
        isFinal = false,
    ): PointerFrame {
        const { pointers, changedPointers, pointerType, srcEvent } = rawInput;
        const timeStamp = srcEvent.timeStamp > 0 ? srcEvent.timeStamp : now();

        this.firstInput ||= createSessionAnchor(rawInput, timeStamp);

        const center = getCenter(pointers);
        const deltaTime = Math.max(0, timeStamp - this.firstInput.timeStamp);
        const delta = computeDeltaXY(this, eventType, center);
        const transform = computeScaleAndRotation(this, eventType, pointers, changedPointers, timeStamp);

        this.maxPointers = Math.max(this.maxPointers, pointers.length);

        const interval = computeVelocityAndDirection(this, {
            eventType,
            deltaX: delta.x,
            deltaY: delta.y,
            timeStamp,
            pointers,
            srcEvent,
        });

        return {
            pointers,
            changedPointers,
            pointerType,
            srcEvent,
            eventType,
            isFirst,
            isFinal,
            center,
            timeStamp,
            deltaTime,
            deltaX: delta.x,
            deltaY: delta.y,
            offsetDirection: getDirection(delta.x, delta.y),
            angle: Math.atan2(delta.y, delta.x) * 180 / Math.PI,
            distance: Math.hypot(delta.x, delta.y),
            scale: transform.scale,
            rotation: transform.rotation,
            maxPointers: this.maxPointers,
            target: resolveEventTarget(srcEvent, managerElement),
            velocityX: interval.velocityX,
            velocityY: interval.velocityY,
            speed: interval.speed,
            direction: interval.direction,
        };
    }
}
