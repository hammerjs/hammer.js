import { getWindowForElement } from './dom.ts';
import type { GestureDirection, Point } from './geometry.ts';
import type { GesturePhase, PointerLike, PointerType } from './pointer_tracker.ts';
import type { GestureFrame } from './gesture_session.ts';

export interface RecognizerEventExtra {
    timeStamp?: number;
    deltaTime?: number;
    direction?: GestureDirection;
    tapCount?: number;
    scale?: number;
    rotation?: number;
}

/** Options accepted by `Manager.on()`. */
export interface RecognizerEventListenerOptions {
    /** Automatically remove the listener after it fires once for each bound event name. @default false */
    once?: boolean;
}

export type RecognizerEventListener<TEvent extends RecognizerEvent = RecognizerEvent> = (event: TEvent) => void;

export interface GestureDomEvent<TEvent extends RecognizerEvent = RecognizerEvent> extends Event {
    gesture: TEvent;
}

const DOM_EVENT_INIT: EventInit = {
    bubbles: true,
    cancelable: true,
    composed: true,
};

/**
 * Clean, immutable-per-emit gesture event delivered to listeners and composed DOM events.
 */
export interface RecognizerEvent {
    /** Emitted gesture event name (e.g. `'tap'`, `'panmove'`, `'swiperight'`). */
    readonly type: string;
    /** Deepest DOM target inside the manager element (Shadow DOM aware via `composedPath()`). */
    readonly target: EventTarget;
    /** Underlying native DOM event (`PointerEvent` or `FocusEvent` on window blur). */
    readonly srcEvent: PointerEvent | FocusEvent;
    /** Lifecycle phase of this frame (`'start' | 'move' | 'end' | 'cancel'`). */
    readonly phase: GesturePhase;
    /** Monotonic timestamp in milliseconds (`DOMHighResTimeStamp`). */
    readonly timeStamp: number;
    /** Elapsed time in milliseconds since the first pointer of the gesture went down. */
    readonly deltaTime: number;
    /** Pointer device type (`'touch' | 'pen' | 'mouse'` or custom string). */
    readonly pointerType: PointerType;
    /** Snapshot of all currently active pointers in this frame. */
    readonly pointers: readonly PointerLike[];
    /** Centroid of active pointers in viewport coordinates (`px`). */
    readonly center: Readonly<Point>;
    /** Cumulative horizontal displacement from gesture start in CSS pixels (`px`). */
    readonly deltaX: number;
    /** Cumulative vertical displacement from gesture start in CSS pixels (`px`). */
    readonly deltaY: number;
    /** Euclidean displacement from gesture start (`Math.hypot(deltaX, deltaY)`) in CSS pixels (`px`). */
    readonly distance: number;
    /** Angle of `(deltaX, deltaY)` in degrees (`-180` to `180`, `0` is right, `90` is down). */
    readonly angle: number;
    /** Recency-weighted horizontal velocity in `px/ms` (signed). */
    readonly velocityX: number;
    /** Recency-weighted vertical velocity in `px/ms` (signed). */
    readonly velocityY: number;
    /** Unsigned movement speed (`Math.hypot(velocityX, velocityY)`) in `px/ms`. */
    readonly speed: number;
    /** Instantaneous movement direction (`'none' | 'left' | 'right' | 'up' | 'down'`). */
    readonly direction: GestureDirection;
    /** Overall displacement direction from gesture start (`'none' | 'left' | 'right' | 'up' | 'down'`). */
    readonly offsetDirection: GestureDirection;
}

/**
 * Build a clean plain-object `RecognizerEvent` snapshot from a `GestureFrame`.
 */
export function createRecognizerEvent(
    type: string,
    frame: GestureFrame,
    extra?: RecognizerEventExtra,
): RecognizerEvent {
    const event: RecognizerEvent & RecognizerEventExtra = {
        type,
        target: frame.target,
        srcEvent: frame.srcEvent,
        phase: frame.phase,
        timeStamp: extra?.timeStamp ?? frame.timeStamp,
        deltaTime: extra?.deltaTime ?? frame.deltaTime,
        pointerType: frame.changedPointers[0]?.pointerType ?? frame.pointers[0]?.pointerType ?? (frame.srcEvent as PointerEvent).pointerType ?? '',
        pointers: frame.pointers,
        center: frame.center,
        deltaX: frame.deltaX,
        deltaY: frame.deltaY,
        distance: frame.distance,
        angle: frame.angle,
        velocityX: frame.velocityX,
        velocityY: frame.velocityY,
        speed: frame.speed,
        direction: extra?.direction ?? frame.direction,
        offsetDirection: frame.offsetDirection,
    };

    if (extra) {
        if (extra.tapCount !== undefined) {
            event.tapCount = extra.tapCount;
        }
        if (extra.scale !== undefined) {
            event.scale = extra.scale;
        }
        if (extra.rotation !== undefined) {
            event.rotation = extra.rotation;
        }
    }
    return event;
}

/**
 * Dispatch a composed DOM `Event` with `event.gesture = data`.
 */
export function triggerDomEvent(event: string, data: RecognizerEvent, fallbackTarget: EventTarget): void {
    const target = data.target || fallbackTarget;
    if (!target.dispatchEvent) {
        return;
    }
    const EventCtor = (getWindowForElement(target) as Window & typeof globalThis).Event;
    const gestureEvent = new EventCtor(event, DOM_EVENT_INIT) as GestureDomEvent;
    gestureEvent.gesture = data;
    target.dispatchEvent(gestureEvent);
}
