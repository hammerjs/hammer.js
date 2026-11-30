import { getWindowForElement } from './dom.ts';
import type { GestureDirection, Point } from './geometry.ts';
import type { GesturePhase, PointerFrame, PointerLike, PointerType } from './pointer.ts';

export type RecognizerEventInit = Omit<PointerFrame, 'changedPointers' | 'maxPointers' | 'scale' | 'rotation'>;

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
export class RecognizerEvent {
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

    constructor(type: string, data: RecognizerEventInit, extra?: RecognizerEventExtra) {
        this.type = type;
        this.target = data.target;
        this.srcEvent = data.srcEvent;
        this.phase = data.phase;
        this.timeStamp = extra?.timeStamp ?? data.timeStamp;
        this.deltaTime = extra?.deltaTime ?? data.deltaTime;
        this.pointerType = data.pointerType;
        this.pointers = data.pointers;
        this.center = data.center;
        this.deltaX = data.deltaX;
        this.deltaY = data.deltaY;
        this.distance = data.distance;
        this.angle = data.angle;
        this.velocityX = data.velocityX;
        this.velocityY = data.velocityY;
        this.speed = data.speed;
        this.direction = extra?.direction ?? data.direction;
        this.offsetDirection = data.offsetDirection;

        if (extra) {
            if (extra.tapCount !== undefined) {
                (this as { tapCount?: number }).tapCount = extra.tapCount;
            }
            if (extra.scale !== undefined) {
                (this as { scale?: number }).scale = extra.scale;
            }
            if (extra.rotation !== undefined) {
                (this as { rotation?: number }).rotation = extra.rotation;
            }
        }
    }

    /** Create a `RecognizerEvent` snapshot from a `PointerFrame`. */
    static fromFrame(type: string, frame: PointerFrame, extra?: RecognizerEventExtra): RecognizerEvent {
        return new RecognizerEvent(type, frame, extra);
    }

    /** Clone an existing `RecognizerEvent` under a new `type`, preserving gesture-specific fields unless overridden. */
    static fromEvent(type: string, event: RecognizerEvent, extra?: RecognizerEventExtra): RecognizerEvent {
        const src = event as RecognizerEvent & RecognizerEventExtra;
        const tapCount = extra?.tapCount ?? src.tapCount;
        const scale = extra?.scale ?? src.scale;
        const rotation = extra?.rotation ?? src.rotation;
        const merged = (extra || tapCount !== undefined || scale !== undefined || rotation !== undefined)
            ? { ...extra, tapCount, scale, rotation }
            : undefined;
        return new RecognizerEvent(type, event, merged);
    }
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
