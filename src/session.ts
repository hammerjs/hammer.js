import {
    DIRECTION_NONE,
    INPUT_CANCEL,
    INPUT_END,
    INPUT_MOVE,
    INPUT_START,
} from './constants.ts';
import { hasParent } from './dom.ts';
import {
    getCenter,
    getDirection,
    normalizeAngle,
    pointerAngle,
    pointerDistance,
} from './geometry.ts';
import type { Point } from './geometry.ts';
import type { PointerFrame, PointerLike, RawPointerData } from './pointer.ts';
import type { Recognizer } from './recognizer.ts';
import { now } from './utils.ts';
import {
    VELOCITY_ASSUME_STOPPED_MS,
    VELOCITY_HORIZON_MS,
    VELOCITY_MIN_COALESCED_INTERVAL_MS,
    VELOCITY_MIN_SAMPLE_INTERVAL_MS,
    VelocityTracker,
} from './velocity.ts';
import type { VelocityEstimate } from './velocity.ts';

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

/**
 * Holds cross-frame pointer & recognizer state for an active gesture interaction
 * and builds immutable `PointerFrame` snapshots from incoming raw pointer batches.
 */
export class GestureSession {
    stopped: 'stop' | 'forced' | null;
    curRecognizer: Recognizer | null;
    startAnchor: SessionAnchor | null;
    multiAnchor: SessionAnchor | null;
    prevFrame: PointerFrame | null;
    offsetDelta: Point | null;
    prevDelta: Point | null;
    maxPointers: number;
    velocityTracker: VelocityTracker | null;

    constructor() {
        this.stopped = null;
        this.curRecognizer = null;
        this.startAnchor = null;
        this.multiAnchor = null;
        this.prevFrame = null;
        this.offsetDelta = null;
        this.prevDelta = null;
        this.maxPointers = 0;
        this.velocityTracker = null;
    }

    /**
     * Update session anchors, peak pointer count, and velocity history,
     * and return an immutable `PointerFrame` snapshot for recognizers.
     */
    createFrame(
        eventType: number,
        rawInput: RawPointerData,
        managerElement: EventTarget,
    ): PointerFrame {
        const { pointers, changedPointers, pointerType, srcEvent } = rawInput;
        const timeStamp = srcEvent.timeStamp > 0 ? srcEvent.timeStamp : now();

        this.startAnchor ||= this._createAnchor(pointers, timeStamp);

        const center = getCenter(pointers);
        const deltaTime = Math.max(0, timeStamp - this.startAnchor.timeStamp);
        const delta = this._computeDeltaXY(eventType, center);
        const transform = this._computeScaleAndRotation(eventType, pointers, changedPointers, timeStamp);

        this.maxPointers = Math.max(this.maxPointers, pointers.length);

        const interval = this._computeVelocityAndDirection(
            eventType,
            timeStamp,
            delta.x,
            delta.y,
            pointers,
            srcEvent,
        );

        return {
            pointers,
            changedPointers,
            pointerType,
            srcEvent,
            eventType,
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

    /** @internal */
    private _createAnchor(pointers: PointerLike[], timeStamp: number): SessionAnchor {
        const snapshot = pointers.map(({ clientX, clientY, pointerId }) => ({
            clientX,
            clientY,
            pointerId,
        }));

        return {
            timeStamp,
            pointers: snapshot,
            center: getCenter(snapshot),
        };
    }

    /**
     * Compute cumulative `(deltaX, deltaY)` across pointer-count changes without jumps.
     * @internal
     */
    private _computeDeltaXY(eventType: number, center: Point): Point {
        const prevFrame = this.prevFrame;

        let offset = this.offsetDelta;
        let prevDelta = this.prevDelta;

        if (!offset || eventType === INPUT_START || (prevFrame && (prevFrame.eventType & (INPUT_END | INPUT_CANCEL)))) {
            prevDelta = this.prevDelta = {
                x: prevFrame ? prevFrame.deltaX : 0,
                y: prevFrame ? prevFrame.deltaY : 0,
            };

            offset = this.offsetDelta = {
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
     * @internal
     */
    private _computeScaleAndRotation(
        eventType: number,
        pointers: PointerLike[],
        changedPointers: PointerLike[],
        timeStamp: number,
    ): { scale: number; rotation: number } {
        const pointersLength = pointers.length;

        let isNewMultiple = false;
        if (pointersLength > 1) {
            if (!this.multiAnchor || !hasSamePrimaryPointerPair(this.multiAnchor.pointers, pointers)) {
                const prevForRebase = this.multiAnchor && this.prevFrame;
                const anchor = this.multiAnchor = this._createAnchor(pointers, timeStamp);
                anchor.baseScale = prevForRebase ? prevForRebase.scale : 1;
                anchor.baseRotation = prevForRebase ? prevForRebase.rotation : 0;
                anchor.startDist = pointerDistance(anchor.pointers[0], anchor.pointers[1]);
                anchor.startAngle = anchor.startDist ? pointerAngle(anchor.pointers[1], anchor.pointers[0]) : 0;
                isNewMultiple = true;
            }
        } else {
            this.multiAnchor = null;
        }

        const { multiAnchor } = this;
        let scale: number;
        let rotation: number;

        if (!multiAnchor) {
            scale = 1;
            rotation = 0;
        } else if (isNewMultiple) {
            scale = multiAnchor.baseScale!;
            rotation = multiAnchor.baseRotation!;
        } else {
            const hasPrevMultiple = Boolean(this.prevFrame && this.prevFrame.pointers.length > 1);
            const endDist = pointerDistance(pointers[0], pointers[1]);
            scale = multiAnchor.baseScale! * (multiAnchor.startDist ? (endDist / multiAnchor.startDist) : 1);
            if (!endDist) {
                rotation = hasPrevMultiple ? this.prevFrame!.rotation : multiAnchor.baseRotation!;
            } else {
                const rawRot = multiAnchor.startDist
                    ? normalizeAngle(pointerAngle(pointers[1], pointers[0]) - multiAnchor.startAngle!)
                    : 0;
                rotation = multiAnchor.baseRotation! + rawRot;
                if (hasPrevMultiple) {
                    rotation = this.prevFrame!.rotation + normalizeAngle(rotation - this.prevFrame!.rotation);
                }
            }
        }

        if ((eventType & (INPUT_END | INPUT_CANCEL)) && (pointersLength - changedPointers.length) < 2) {
            this.multiAnchor = null;
        }

        return { scale, rotation };
    }

    /**
     * Track recent samples on the session and compute recency-weighted linear velocity (px/ms).
     * @internal
     */
    private _computeVelocityAndDirection(
        eventType: number,
        timeStamp: number,
        x: number,
        y: number,
        pointers: PointerLike[],
        srcEvent: PointerEvent | FocusEvent,
    ): VelocityEstimate & { direction: number } {
        const tracker = (this.velocityTracker ||= new VelocityTracker());

        if (eventType === INPUT_CANCEL) {
            tracker.reset();
            return {
                velocityX: 0,
                velocityY: 0,
                speed: 0,
                direction: this.prevFrame?.direction || DIRECTION_NONE,
            };
        }

        if (eventType === INPUT_END) {
            tracker.endSample(timeStamp, x, y);
        } else {
            const capturedByCoalesced = eventType === INPUT_MOVE &&
                !(this.prevFrame && (this.prevFrame.eventType & (INPUT_END | INPUT_CANCEL))) &&
                this._ingestCoalescedSamples(tracker, pointers, srcEvent, timeStamp, x, y);
            if (!capturedByCoalesced) {
                tracker.addSample(timeStamp, x, y);
            }
        }

        const { velocityX, velocityY, speed } = tracker.compute();
        let direction = getDirection(velocityX, velocityY);

        if (eventType === INPUT_MOVE && direction === DIRECTION_NONE && this.prevFrame) {
            const prev = this.prevFrame;
            const moveDir = getDirection(x - prev.deltaX, y - prev.deltaY);
            direction = (moveDir !== DIRECTION_NONE) ? moveDir : (prev.direction || DIRECTION_NONE);
        }

        return { velocityX, velocityY, speed, direction };
    }

    /** @internal */
    private _ingestCoalescedSamples(
        tracker: VelocityTracker,
        pointers: PointerLike[],
        srcEvent: PointerEvent | FocusEvent,
        timeStamp: number,
        x: number,
        y: number,
    ): boolean {
        // getCoalescedEvents() landed in Safari 18.2 (Baseline Newly available), so keep the runtime guard
        if (
            pointers.length !== 1 ||
            !(srcEvent.timeStamp > 0) ||
            !('getCoalescedEvents' in srcEvent) || typeof srcEvent.getCoalescedEvents !== 'function'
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
            const latestT = tracker.latestTime;
            if (
                cTime > 0 &&
                (timeStamp - cTime) >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
                (timeStamp - cTime) <= VELOCITY_HORIZON_MS &&
                (latestT === undefined || (cTime - latestT) >= VELOCITY_MIN_COALESCED_INTERVAL_MS)
            ) {
                const cx = x + (c.clientX - srcEvent.clientX);
                const cy = y + (c.clientY - srcEvent.clientY);
                tracker.addSample(cTime, cx, cy);
                lastRecordedT = cTime;
                lastRecordedX = cx;
                lastRecordedY = cy;
            }
        }

        return lastRecordedT !== -1 && lastRecordedX === x && lastRecordedY === y &&
            (timeStamp - lastRecordedT) <= VELOCITY_ASSUME_STOPPED_MS;
    }
}
