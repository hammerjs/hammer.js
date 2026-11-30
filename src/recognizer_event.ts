import { getWindowForElement } from './dom.ts';
import type { GestureDirection, Point } from './geometry.ts';
import type { GesturePhase } from './pointer_tracker.ts';
import type { GestureFrame } from './gesture_session.ts';
import { assignDefined } from './utils.ts';

export interface RecognizerEventExtra {
    timeStamp?: number;
    deltaTime?: number;
    direction?: GestureDirection;
    [key: string]: unknown;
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
    /** Snapshot of all currently active pointers in this frame. */
    readonly pointers: readonly PointerEvent[];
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
    /** Movement direction (`'none' | 'left' | 'right' | 'up' | 'down'`). */
    readonly direction: GestureDirection;
}

/**
 * Build a clean plain-object `RecognizerEvent` snapshot from a `GestureFrame`.
 */
export function createRecognizerEvent(
    type: string,
    frame: GestureFrame,
    extra?: RecognizerEventExtra,
): RecognizerEvent {
    const event: RecognizerEvent = {
        type,
        target: frame.target,
        srcEvent: frame.srcEvent,
        phase: frame.phase,
        timeStamp: frame.timeStamp,
        deltaTime: frame.deltaTime,
        pointers: frame.pointers,
        center: frame.center,
        deltaX: frame.deltaX,
        deltaY: frame.deltaY,
        distance: frame.distance,
        angle: frame.angle,
        velocityX: frame.velocityX,
        velocityY: frame.velocityY,
        speed: frame.speed,
        direction: frame.direction,
    };

    if (extra) {
        assignDefined(event as unknown as Record<string, unknown>, extra);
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
