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
import type { GesturePhase, PointerLike, PointerType, PointerSnapshot } from './pointer_tracker.ts';
import type { Recognizer } from './recognizer.ts';
import { VelocityTracker } from './velocity_tracker.ts';

/**
 * Immutable per-frame pointer geometry and motion snapshot passed to `Recognizer` instances.
 */
export interface GestureFrame {
    readonly pointers: readonly PointerLike[];
    readonly changedPointers: readonly PointerLike[];
    readonly pointerType: PointerType;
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
 * Holds cross-frame pointer & recognizer state for a single gesture interaction
 * and builds immutable `GestureFrame` snapshots from incoming raw pointer updates.
 */
export class GestureSession {
    stopped: 'stop' | 'forced' | null = null;
    curRecognizer: Recognizer | null = null;
    prevFrame: GestureFrame | null = null;
    readonly velocityTracker = new VelocityTracker();

    private _startTime: number | null = null;
    private _anchorX = 0;
    private _anchorY = 0;
    private _maxPointers = 0;
    private _multiActive = false;
    private _multiId0: number | undefined = undefined;
    private _multiId1: number | undefined = undefined;
    private _baseScale = 1;
    private _baseRotation = 0;
    private _startDist = 0;
    private _startAngle = 0;
    private _scale = 1;
    private _rotation = 0;

    /**
     * Update session tracking state and return an immutable `GestureFrame` snapshot for recognizers.
     */
    createFrame(
        phase: GesturePhase,
        rawInput: PointerSnapshot,
        managerElement: EventTarget,
    ): GestureFrame {
        const { pointers, changedPointers, pointerType, srcEvent } = rawInput;
        const timeStamp = srcEvent.timeStamp > 0 ? srcEvent.timeStamp : performance.now();

        if (this._startTime === null) {
            this._startTime = timeStamp;
        }

        const prevFrame = this.prevFrame;
        const center = getCenter(pointers);
        const deltaTime = Math.max(0, timeStamp - this._startTime);

        if (!prevFrame || phase === 'start' || prevFrame.phase === 'end' || prevFrame.phase === 'cancel') {
            this._anchorX = center.x - (prevFrame ? prevFrame.deltaX : 0);
            this._anchorY = center.y - (prevFrame ? prevFrame.deltaY : 0);
        }
        const deltaX = center.x - this._anchorX;
        const deltaY = center.y - this._anchorY;

        if (pointers.length <= 1 && !this._multiActive) {
            this._scale = 1;
            this._rotation = 0;
        } else {
            this._updateScaleAndRotation(phase, pointers, changedPointers);
        }

        this._maxPointers = Math.max(this._maxPointers, pointers.length);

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
            pointerType,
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
            scale: this._scale,
            rotation: this._rotation,
            maxPointers: this._maxPointers,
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
    private _updateScaleAndRotation(
        phase: GesturePhase,
        pointers: PointerLike[],
        changedPointers: PointerLike[],
    ): void {
        const pointersLength = pointers.length;

        let isNewMultiple = false;
        if (pointersLength > 1) {
            const p0 = pointers[0];
            const p1 = pointers[1];
            const samePair = this._multiActive &&
                this._multiId0 === p0.pointerId &&
                this._multiId1 === p1.pointerId;
            if (!samePair) {
                const prevForRebase = this._multiActive ? this.prevFrame : null;
                this._multiActive = true;
                this._multiId0 = p0.pointerId;
                this._multiId1 = p1.pointerId;
                this._baseScale = prevForRebase
                    ? (prevForRebase.scale > 0 ? prevForRebase.scale : this._baseScale)
                    : 1;
                this._baseRotation = prevForRebase ? prevForRebase.rotation : 0;
                this._startDist = pointerDistance(p0, p1);
                this._startAngle = this._startDist ? pointerAngle(p1, p0) : 0;
                isNewMultiple = true;
            }
        } else {
            this._multiActive = false;
        }

        if (!this._multiActive) {
            this._scale = 1;
            this._rotation = 0;
        } else if (isNewMultiple) {
            this._scale = this._baseScale;
            this._rotation = this._baseRotation;
        } else {
            const hasPrevMultiple = Boolean(this.prevFrame && this.prevFrame.pointers.length > 1);
            const endDist = pointerDistance(pointers[0], pointers[1]);
            if (!endDist) {
                this._scale = this._baseScale * (this._startDist ? 0 : 1);
                this._rotation = hasPrevMultiple ? this.prevFrame!.rotation : this._baseRotation;
            } else if (!this._startDist) {
                // Re-anchor once pointers that started at identical coordinates separate
                this._startDist = endDist;
                this._startAngle = pointerAngle(pointers[1], pointers[0]);
                this._scale = this._baseScale;
                this._rotation = this._baseRotation;
            } else {
                this._scale = this._baseScale * (endDist / this._startDist);
                const rawAngle = this._baseRotation + (pointerAngle(pointers[1], pointers[0]) - this._startAngle);
                this._rotation = hasPrevMultiple
                    ? this.prevFrame!.rotation + normalizeAngle(rawAngle - this.prevFrame!.rotation)
                    : this._baseRotation + normalizeAngle(rawAngle - this._baseRotation);
            }
        }

        if ((phase === 'end' || phase === 'cancel') && (pointersLength - changedPointers.length) < 2) {
            this._multiActive = false;
        }
    }
}
