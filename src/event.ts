import {
    DIRECTION_DOWN,
    DIRECTION_LEFT,
    DIRECTION_NONE,
    DIRECTION_RIGHT,
    DIRECTION_UP,
    INPUT_CANCEL,
    INPUT_END,
    INPUT_START,
} from './constants.ts';
import { getWindowForElement } from './dom.ts';
import type { PointerLike, PointerType, RawPointerData } from './pointer.ts';
import { directionToName } from './recognizer.ts';

export interface Point {
    x: number;
    y: number;
}

/** Cardinal direction reported on emitted gesture events. */
export type GestureDirection = 'none' | 'left' | 'right' | 'up' | 'down';

/** Lifecycle phase of the pointer frame that triggered a gesture event. */
export type GesturePhase = 'start' | 'move' | 'end' | 'cancel';

/**
 * Immutable per-frame pointer geometry and motion snapshot passed to `Recognizer` instances.
 */
export interface PointerFrame extends RawPointerData {
    readonly eventType: number;
    readonly isFirst: boolean;
    readonly isFinal: boolean;
    readonly center: Point;
    readonly timeStamp: number;
    readonly deltaTime: number;
    readonly deltaX: number;
    readonly deltaY: number;
    readonly offsetDirection: number;
    readonly angle: number;
    readonly distance: number;
    readonly scale: number;
    readonly rotation: number;
    readonly maxPointers: number;
    readonly target: EventTarget;
    readonly velocityX: number;
    readonly velocityY: number;
    readonly speed: number;
    readonly direction: number;
}

export interface RecognizerEventExtra {
    timeStamp?: number;
    deltaTime?: number;
    direction?: GestureDirection;
    tapCount?: number;
    scale?: number;
    rotation?: number;
    [key: string]: unknown;
}

export interface GestureDomEvent<TEvent extends RecognizerEvent = RecognizerEvent> extends Event {
    gesture: TEvent;
}

const PROPS_XY = ['x', 'y'] as const;

const DOM_EVENT_INIT: EventInit = {
    bubbles: true,
    cancelable: true,
    composed: true,
};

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

function gesturePhaseStr(eventType: number): GesturePhase {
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

    constructor(type: string, data: PointerFrame | RecognizerEvent, extra?: RecognizerEventExtra) {
        this.type = type;
        this.target = data.target;
        this.srcEvent = data.srcEvent;
        this.timeStamp = data.timeStamp;
        this.deltaTime = data.deltaTime;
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

        if ('eventType' in data) {
            this.phase = gesturePhaseStr(data.eventType);
            this.direction = directionToName(data.direction);
            this.offsetDirection = directionToName(data.offsetDirection);
        } else {
            this.phase = data.phase;
            this.direction = data.direction;
            this.offsetDirection = data.offsetDirection;
            for (const [key, value] of Object.entries(data)) {
                if (!(key in this)) {
                    (this as Record<string, unknown>)[key] = value;
                }
            }
        }

        if (extra) {
            Object.assign(this, extra);
            (this as { type: string }).type = type;
        }
    }

    /** Calls `srcEvent.preventDefault()`. */
    preventDefault(): void {
        this.srcEvent?.preventDefault?.();
    }
}

/**
 * Dispatch a composed DOM `Event` with `event.gesture = data`.
 */
export function triggerDomEvent(event: string, data: RecognizerEvent, fallbackTarget: EventTarget): void {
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
