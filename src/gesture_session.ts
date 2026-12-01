import { hasParent, isWindow } from './dom.ts';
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
    readonly pointers: readonly PointerEvent[];
    readonly changedPointers: readonly PointerEvent[];
    readonly srcEvent: PointerEvent | FocusEvent;
    readonly phase: GesturePhase;
    readonly center: Readonly<Point>;
    readonly timeStamp: number;
    readonly deltaTime: number;
    readonly deltaX: number;
    readonly deltaY: number;
    readonly offsetDirection: GestureDirection;
    readonly angle: number;
    readonly distance: number;
    readonly scale: number;
    readonly rotation: number;
    readonly maxPointers: number;
    readonly target: EventTarget;
    readonly velocityX: number;
    readonly velocityY: number;
    readonly speed: number;
    readonly direction: GestureDirection;
}

/**
 * Resolve the deepest DOM target within `managerElement`, supporting Shadow DOM retargeting and slots.
 */
function resolveEventTarget(srcEvent: PointerEvent | FocusEvent, managerElement: EventTarget): EventTarget {
    let srcEventTarget = srcEvent.target;
    if (isWindow(srcEventTarget)) {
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
            (path ?? ((managerElement as Node).getRootNode?.().nodeType === 11 ? srcEvent.composedPath?.() : undefined))?.includes(managerElement)
        )
    ) {
        return srcEventTarget;
    }
    return managerElement;
}

/**
 * Holds cross-frame pointer & motion state for a single gesture interaction
 * and builds immutable `GestureFrame` snapshots from incoming pointer snapshots.
 */
export class GestureSession {
    prevFrame: GestureFrame | null = null;
    readonly velocityTracker = new VelocityTracker();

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

        let isNewMultiple = false;
        if (pointersLength > 1) {
            const p0 = pointers[0];
            const p1 = pointers[1];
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
        } else {
            this.multiActive = false;
        }

        if (!this.multiActive) {
            this.scale = 1;
            this.rotation = 0;
        } else if (isNewMultiple) {
            this.scale = this.baseScale;
            this.rotation = this.baseRotation;
        } else {
            const hasPrevMultiple = Boolean(this.prevFrame && this.prevFrame.pointers.length > 1);
            const endDist = pointerDistance(pointers[0], pointers[1]);
            if (!endDist) {
                this.scale = this.baseScale * (this.startDist ? 0 : 1);
                this.rotation = hasPrevMultiple ? this.prevFrame!.rotation : this.baseRotation;
            } else if (!this.startDist) {
                // Re-anchor once pointers that started at identical coordinates separate
                this.startDist = endDist;
                this.startAngle = pointerAngle(pointers[1], pointers[0]);
                this.scale = this.baseScale;
                this.rotation = this.baseRotation;
            } else {
                this.scale = this.baseScale * (endDist / this.startDist);
                const rawAngle = this.baseRotation + (pointerAngle(pointers[1], pointers[0]) - this.startAngle);
                this.rotation = hasPrevMultiple
                    ? this.prevFrame!.rotation + normalizeAngle(rawAngle - this.prevFrame!.rotation)
                    : this.baseRotation + normalizeAngle(rawAngle - this.baseRotation);
            }
        }

        if ((phase === 'end' || phase === 'cancel') && (pointersLength - changedPointers.length) < 2) {
            this.multiActive = false;
        }
    }
}
