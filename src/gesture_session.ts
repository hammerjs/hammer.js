import { resolveEventTarget } from './dom.ts';
import {
    getCenter,
    getDirection,
    normalizeAngle,
    pointerAngle,
    pointerDistance,
    RAD_TO_DEG,
} from './geometry.ts';
import type { GestureDirection, Point } from './geometry.ts';
import type { GesturePhase, PointerSnapshot } from './pointer_tracker.ts';
import { VelocityTracker } from './velocity_tracker.ts';

/**
 * Immutable per-frame pointer geometry and motion snapshot passed to `Recognizer` instances.
 */
export interface GestureFrame {
    /** Snapshot of all currently active pointers in this frame. */
    readonly pointers: readonly PointerEvent[];
    /** Pointers that changed in this native DOM event. */
    readonly changedPointers: readonly PointerEvent[];
    /** Underlying native DOM event (`PointerEvent` or `FocusEvent` on window blur). */
    readonly srcEvent: PointerEvent | FocusEvent;
    /** Lifecycle phase of this frame (`'start' | 'move' | 'end' | 'cancel'`). */
    readonly phase: GesturePhase;
    /** Centroid of active pointers in viewport coordinates (`px`). */
    readonly center: Readonly<Point>;
    /** Monotonic timestamp in milliseconds (`DOMHighResTimeStamp`). */
    readonly timeStamp: number;
    /** Elapsed time in milliseconds since the first pointer of the gesture went down. */
    readonly deltaTime: number;
    /** Cumulative horizontal displacement from gesture start in CSS pixels (`px`). */
    readonly deltaX: number;
    /** Cumulative vertical displacement from gesture start in CSS pixels (`px`). */
    readonly deltaY: number;
    /** Cardinal direction of the cumulative `(deltaX, deltaY)` displacement vector. */
    readonly offsetDirection: GestureDirection;
    /** Angle of `(deltaX, deltaY)` in degrees (`-180` to `180`, `0` is right, `90` is down). */
    readonly angle: number;
    /** Euclidean displacement from gesture start (`Math.hypot(deltaX, deltaY)`) in CSS pixels (`px`). */
    readonly distance: number;
    /** Rebased cumulative scale factor between the primary two-pointer pair (`1` for single-pointer frames). */
    readonly scale: number;
    /** Continuous unwrapped rotation in degrees between the primary two-pointer pair (`0` for single-pointer frames). */
    readonly rotation: number;
    /** Peak simultaneous pointer count observed in the current gesture session. */
    readonly maxPointers: number;
    /** Deepest DOM target inside the manager element (Shadow DOM aware via `composedPath()`). */
    readonly target: EventTarget;
    /** Recency-weighted horizontal velocity in `px/ms` (signed). */
    readonly velocityX: number;
    /** Recency-weighted vertical velocity in `px/ms` (signed). */
    readonly velocityY: number;
    /** Unsigned movement speed (`Math.hypot(velocityX, velocityY)`) in `px/ms`. */
    readonly speed: number;
    /** Instantaneous movement direction derived from recent velocity (falling back to frame delta). */
    readonly direction: GestureDirection;
}

/**
 * Holds cross-frame pointer & motion state for a single gesture interaction
 * and builds immutable `GestureFrame` snapshots from incoming pointer snapshots.
 */
export class GestureSession {
    private prevFrame: GestureFrame | null = null;
    private readonly velocityTracker = new VelocityTracker();

    private startTime: number | null = null;
    private anchorX = 0;
    private anchorY = 0;
    private maxPointers = 0;
    private multiActive = false;
    private multiId0: number | undefined = undefined;
    private multiId1: number | undefined = undefined;
    private baseScale = 1;
    private baseRotation = 0;
    private startDist = 0;
    private startAngle = 0;
    private scale = 1;
    private rotation = 0;

    isActive(): boolean {
        return this.prevFrame !== null;
    }

    end(): void {
        this.prevFrame = null;
    }

    endIfFinal(phase: GesturePhase, snapshot: PointerSnapshot): void {
        if ((phase === 'end' || phase === 'cancel') && snapshot.pointers.length === snapshot.changedPointers.length) {
            this.prevFrame = null;
        }
    }

    /**
     * Update session tracking state and return an immutable `GestureFrame` snapshot for recognizers.
     */
    createFrame(
        phase: GesturePhase,
        snapshot: PointerSnapshot,
        managerElement: EventTarget,
    ): GestureFrame {
        const { pointers, changedPointers, timeStamp, srcEvent } = snapshot;

        if (this.startTime === null) {
            this.startTime = timeStamp;
        }

        const prevFrame = this.prevFrame;
        const center = getCenter(pointers);
        const deltaTime = Math.max(0, timeStamp - this.startTime);

        if (!prevFrame || phase === 'start' || prevFrame.phase === 'end' || prevFrame.phase === 'cancel') {
            this.anchorX = center.x - (prevFrame ? prevFrame.deltaX : 0);
            this.anchorY = center.y - (prevFrame ? prevFrame.deltaY : 0);
        }
        const deltaX = center.x - this.anchorX;
        const deltaY = center.y - this.anchorY;

        if (pointers.length <= 1 && !this.multiActive) {
            this.scale = 1;
            this.rotation = 0;
        } else {
            this.updateScaleAndRotation(phase, pointers, changedPointers);
        }

        this.maxPointers = Math.max(this.maxPointers, pointers.length);

        const tracker = this.velocityTracker;
        let velocityX = 0;
        let velocityY = 0;
        let speed = 0;
        let direction: GestureDirection;

        if (phase === 'cancel') {
            tracker.reset();
            direction = prevFrame?.direction ?? 'none';
        } else {
            if (phase === 'end') {
                tracker.endSample(timeStamp, deltaX, deltaY);
            } else if (
                phase === 'move' &&
                !(prevFrame && (prevFrame.phase === 'end' || prevFrame.phase === 'cancel'))
            ) {
                tracker.addMoveSample(srcEvent, pointers.length === 1, timeStamp, deltaX, deltaY);
            } else {
                tracker.addSample(timeStamp, deltaX, deltaY);
            }

            ({ velocityX, velocityY, speed } = tracker.compute());
            direction = getDirection(velocityX, velocityY);

            if (phase === 'move' && direction === 'none' && prevFrame) {
                const moveDir = getDirection(deltaX - prevFrame.deltaX, deltaY - prevFrame.deltaY);
                direction = moveDir !== 'none' ? moveDir : prevFrame.direction;
            }
        }

        const frame: GestureFrame = {
            pointers,
            changedPointers,
            srcEvent,
            phase,
            center,
            timeStamp,
            deltaTime,
            deltaX,
            deltaY,
            offsetDirection: getDirection(deltaX, deltaY),
            angle: Math.atan2(deltaY, deltaX) * RAD_TO_DEG,
            distance: Math.sqrt(deltaX * deltaX + deltaY * deltaY),
            scale: this.scale,
            rotation: this.rotation,
            maxPointers: this.maxPointers,
            target: resolveEventTarget(srcEvent, managerElement),
            velocityX,
            velocityY,
            speed,
            direction,
        };

        const isFinal = (phase === 'end' || phase === 'cancel') && pointers.length === changedPointers.length;
        this.prevFrame = isFinal ? null : frame;

        return frame;
    }

    /**
     * Track the primary multi-touch pointer pair and compute rebased `scale` and unwrapped `rotation`.
     */
    private updateScaleAndRotation(
        phase: GesturePhase,
        pointers: readonly PointerEvent[],
        changedPointers: readonly PointerEvent[],
    ): void {
        const pointersLength = pointers.length;
        if (pointersLength <= 1) {
            this.multiActive = false;
            this.scale = 1;
            this.rotation = 0;
            return;
        }

        const p0 = pointers[0];
        const p1 = pointers[1];
        let isNewMultiple = false;
        const samePair = this.multiActive &&
            this.multiId0 === p0.pointerId &&
            this.multiId1 === p1.pointerId;
        if (!samePair) {
            const prevForRebase = this.multiActive ? this.prevFrame : null;
            this.multiActive = true;
            this.multiId0 = p0.pointerId;
            this.multiId1 = p1.pointerId;
            this.baseScale = prevForRebase
                ? (prevForRebase.scale > 0 ? prevForRebase.scale : this.baseScale)
                : 1;
            this.baseRotation = prevForRebase ? prevForRebase.rotation : 0;
            this.startDist = pointerDistance(p0, p1);
            this.startAngle = this.startDist ? pointerAngle(p1, p0) : 0;
            isNewMultiple = true;
        }

        if (isNewMultiple) {
            this.scale = this.baseScale;
            this.rotation = this.baseRotation;
        } else {
            const hasPrevMultiple = Boolean(this.prevFrame && this.prevFrame.pointers.length > 1);
            const endDist = pointerDistance(p0, p1);
            if (!endDist) {
                this.scale = this.baseScale * (this.startDist ? 0 : 1);
                this.rotation = hasPrevMultiple ? this.prevFrame!.rotation : this.baseRotation;
            } else if (!this.startDist) {
                // Re-anchor once pointers that started at identical coordinates separate
                this.startDist = endDist;
                this.startAngle = pointerAngle(p1, p0);
                this.scale = this.baseScale;
                this.rotation = this.baseRotation;
            } else {
                this.scale = this.baseScale * (endDist / this.startDist);
                const rawAngle = this.baseRotation + (pointerAngle(p1, p0) - this.startAngle);
                const refRotation = hasPrevMultiple ? this.prevFrame!.rotation : this.baseRotation;
                this.rotation = refRotation + normalizeAngle(rawAngle - refRotation);
            }
        }

        if ((phase === 'end' || phase === 'cancel') && (pointersLength - changedPointers.length) < 2) {
            this.multiActive = false;
        }
    }
}
