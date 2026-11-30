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

/**
 * Resolve the deepest DOM target within `managerElement`, supporting Shadow DOM retargeting and slots.
 */
function resolveEventTarget(srcEvent: PointerEvent | FocusEvent, managerElement: EventTarget): EventTarget {
    let srcEventTarget = srcEvent.target;
    if (srcEventTarget && (srcEventTarget as Window).window === srcEventTarget) {
        return managerElement;
    }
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
 * Holds cross-frame pointer & recognizer state for a single gesture interaction
 * and builds immutable `PointerFrame` snapshots from incoming raw pointer updates.
 */
export class GestureSession {
    stopped: 'stop' | 'forced' | null = null;
    curRecognizer: Recognizer | null = null;
    startTime: number | null = null;
    prevFrame: PointerFrame | null = null;
    offsetDelta: Point | null = null;
    prevDelta: Point | null = null;
    maxPointers = 0;
    velocityTracker: VelocityTracker | null = null;

    /** @internal */
    private _multiActive = false;
    /** @internal */
    private _multiId0: number | undefined = undefined;
    /** @internal */
    private _multiId1: number | undefined = undefined;
    /** @internal */
    private _baseScale = 1;
    /** @internal */
    private _baseRotation = 0;
    /** @internal */
    private _startDist = 0;
    /** @internal */
    private _startAngle = 0;

    /**
     * Update session tracking state and return an immutable `PointerFrame` snapshot for recognizers.
     */
    createFrame(
        eventType: number,
        rawInput: RawPointerData,
        managerElement: EventTarget,
    ): PointerFrame {
        const { pointers, changedPointers, pointerType, srcEvent } = rawInput;
        const timeStamp = srcEvent.timeStamp > 0 ? srcEvent.timeStamp : now();

        if (this.startTime === null) {
            this.startTime = timeStamp;
        }

        const center = getCenter(pointers);
        const deltaTime = Math.max(0, timeStamp - this.startTime);
        const delta = this._computeDeltaXY(eventType, center);
        const transform = this._computeScaleAndRotation(eventType, pointers, changedPointers);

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
    ): { scale: number; rotation: number } {
        const pointersLength = pointers.length;

        let isNewMultiple = false;
        if (pointersLength > 1) {
            const p0 = pointers[0];
            const p1 = pointers[1];
            const samePair = this._multiActive &&
                this._multiId0 === p0.pointerId &&
                this._multiId1 === p1.pointerId;
            if (!samePair) {
                const prevForRebase = this._multiActive && this.prevFrame;
                this._multiActive = true;
                this._multiId0 = p0.pointerId;
                this._multiId1 = p1.pointerId;
                this._baseScale = prevForRebase ? prevForRebase.scale : 1;
                this._baseRotation = prevForRebase ? prevForRebase.rotation : 0;
                this._startDist = pointerDistance(p0, p1);
                this._startAngle = this._startDist ? pointerAngle(p1, p0) : 0;
                isNewMultiple = true;
            }
        } else {
            this._multiActive = false;
        }

        let scale: number;
        let rotation: number;

        if (!this._multiActive) {
            scale = 1;
            rotation = 0;
        } else if (isNewMultiple) {
            scale = this._baseScale;
            rotation = this._baseRotation;
        } else {
            const hasPrevMultiple = Boolean(this.prevFrame && this.prevFrame.pointers.length > 1);
            const endDist = pointerDistance(pointers[0], pointers[1]);
            if (!endDist) {
                scale = this._baseScale * (this._startDist ? 0 : 1);
                rotation = hasPrevMultiple ? this.prevFrame!.rotation : this._baseRotation;
            } else if (!this._startDist) {
                // Re-anchor once pointers that started at identical coordinates separate
                this._startDist = endDist;
                this._startAngle = pointerAngle(pointers[1], pointers[0]);
                scale = this._baseScale;
                rotation = this._baseRotation;
            } else {
                scale = this._baseScale * (endDist / this._startDist);
                const rawRot = normalizeAngle(pointerAngle(pointers[1], pointers[0]) - this._startAngle);
                rotation = this._baseRotation + rawRot;
                if (hasPrevMultiple) {
                    rotation = this.prevFrame!.rotation + normalizeAngle(rotation - this.prevFrame!.rotation);
                }
            }
        }

        if ((eventType & (INPUT_END | INPUT_CANCEL)) && (pointersLength - changedPointers.length) < 2) {
            this._multiActive = false;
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
