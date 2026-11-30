import type { Input } from './input.ts';
import type { Manager } from './manager.ts';
import type { Recognizer } from './recognizer.ts';
import type { AttrRecognizer } from './recognizers/attribute.ts';
import type { PanRecognizer } from './recognizers/pan.ts';
import type { PinchRecognizer } from './recognizers/pinch.ts';
import type { PressRecognizer } from './recognizers/press.ts';
import type { RotateRecognizer } from './recognizers/rotate.ts';
import type { SwipeRecognizer } from './recognizers/swipe.ts';
import type { TapRecognizer } from './recognizers/tap.ts';
import type { TouchAction } from './touchaction.ts';
import type { VelocityTracker } from './velocity.ts';

export type PointerType = 'touch' | 'pen' | 'mouse' | (string & {});

export interface Point {
    x: number;
    y: number;
}

export interface PointerLike {
    clientX: number;
    clientY: number;
    pointerId?: number;
    pointerType?: PointerType;
    target?: EventTarget | null;
}

export interface HammerSrcEvent {
    type?: string;
    target?: EventTarget | null;
    timeStamp?: number;
    clientX?: number;
    clientY?: number;
    isTrusted?: boolean;
    preventDefault(): void;
    composedPath?(): EventTarget[];
    getCoalescedEvents?(): ReadonlyArray<PointerEvent | { timeStamp: number; clientX: number; clientY: number }>;
}

/** Cardinal direction reported on emitted gesture events. */
export type GestureDirection = 'none' | 'left' | 'right' | 'up' | 'down';

/** Readable direction option accepted by `Pan` and `Swipe` recognizers. */
export type DirectionName = GestureDirection | 'horizontal' | 'vertical' | 'all';

/** Direction option accepting either a readable string (`'horizontal'`, `'all'`, ...) or a `DIRECTION_*` bitmask. */
export type DirectionOption = DirectionName | number;

/** Lifecycle phase of the underlying input frame that triggered an event. */
export type InputPhase = 'start' | 'move' | 'end' | 'cancel';

export interface RawInputData {
    pointers: PointerLike[];
    changedPointers: PointerLike[];
    pointerType: PointerType;
    srcEvent: PointerEvent | FocusEvent | HammerSrcEvent;
}

/**
 * Internal per-frame input state passed to `Recognizer` instances during recognition.
 */
export interface HammerInput extends RawInputData {
    type?: string;
    eventType: number;
    isFirst: boolean;
    isFinal: boolean;
    center: Point;
    timeStamp: number;
    deltaTime: number;
    deltaX: number;
    deltaY: number;
    offsetDirection: number;
    angle: number;
    distance: number;
    velocityX: number;
    velocityY: number;
    speed: number;
    direction: number;
    scale: number;
    rotation: number;
    maxPointers: number;
    target: EventTarget;
    preventDefault?: () => void;
}

/**
 * Clean, immutable-per-emit gesture event delivered to listeners and composed DOM events.
 */
export interface HammerEvent {
    /** Emitted gesture event name (e.g. `'tap'`, `'panmove'`, `'swiperight'`). */
    readonly type: string;
    /** Deepest DOM target inside the manager element (Shadow DOM aware via `composedPath()`). */
    readonly target: EventTarget;
    /** Underlying native DOM event (`PointerEvent` or `FocusEvent` on window blur). */
    readonly srcEvent: PointerEvent | FocusEvent | HammerSrcEvent;
    /** Calls `srcEvent.preventDefault()`. */
    preventDefault(): void;

    /** Input lifecycle phase of this frame (`'start' | 'move' | 'end' | 'cancel'`). */
    readonly phase: InputPhase;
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

/** Event payload emitted by `Tap` (`tap`, `doubletap`). */
export interface TapEvent extends HammerEvent {
    /** Consecutive tap count within `interval` and `posThreshold` (`1` for single tap, `2` for double tap, etc.). */
    readonly tapCount: number;
}

/** Event payload emitted by `Pinch` (`pinch`, `pinchstart`, `pinchmove`, `pinchend`, `pinchcancel`, `pinchin`, `pinchout`). */
export interface PinchEvent extends HammerEvent {
    /** Cumulative scale factor relative to the initial two-pointer distance (`1` = unchanged, `> 1` = zoom out, `< 1` = zoom in). */
    readonly scale: number;
}

/** Event payload emitted by `Rotate` (`rotate`, `rotatestart`, `rotatemove`, `rotateend`, `rotatecancel`). */
export interface RotateEvent extends HammerEvent {
    /** Continuous unwrapped two-pointer rotation in degrees (`deg`, clockwise positive, `0` at start). */
    readonly rotation: number;
}

/** Raw per-frame event emitted on `'hammer.input'` before recognizers run. */
export interface HammerInputEvent extends HammerEvent {
    /** Cumulative two-pointer scale factor (`1` when fewer than two pointers are active). */
    readonly scale: number;
    /** Continuous unwrapped two-pointer rotation in degrees (`0` when fewer than two pointers are active). */
    readonly rotation: number;
}

export interface HammerEventExtra {
    direction?: GestureDirection;
    tapCount?: number;
    scale?: number;
    rotation?: number;
    [key: string]: unknown;
}

export interface HammerEventMap {
    'hammer.input': HammerInputEvent;

    tap: TapEvent;
    doubletap: TapEvent;

    pinch: PinchEvent;
    pinchstart: PinchEvent;
    pinchmove: PinchEvent;
    pinchend: PinchEvent;
    pinchcancel: PinchEvent;
    pinchin: PinchEvent;
    pinchout: PinchEvent;

    rotate: RotateEvent;
    rotatestart: RotateEvent;
    rotatemove: RotateEvent;
    rotateend: RotateEvent;
    rotatecancel: RotateEvent;

    pan: HammerEvent;
    panstart: HammerEvent;
    panmove: HammerEvent;
    panend: HammerEvent;
    pancancel: HammerEvent;
    panleft: HammerEvent;
    panright: HammerEvent;
    panup: HammerEvent;
    pandown: HammerEvent;

    swipe: HammerEvent;
    swipeleft: HammerEvent;
    swiperight: HammerEvent;
    swipeup: HammerEvent;
    swipedown: HammerEvent;

    press: HammerEvent;
    pressup: HammerEvent;
}

type SplitEventNames<S extends string> =
    S extends `${infer Head} ${infer Tail}`
        ? (Head extends '' ? never : Head) | SplitEventNames<Tail>
        : S extends '' ? never : S;

type LookupEvent<K extends string> =
    K extends keyof HammerEventMap ? HammerEventMap[K] : HammerEvent;

/**
 * Resolves the event payload type for a single or space-separated event string
 * (e.g. `'pinchstart pinchmove'` -> `PinchEvent`, `'tap doubletap'` -> `TapEvent`).
 */
export type HammerEventFor<S extends string> =
    string extends S
        ? HammerEvent
        : [SplitEventNames<S>] extends [never]
            ? HammerEvent
            : LookupEvent<SplitEventNames<S>>;

/** Map of built-in recognizer event names to their recognizer classes for typed `Manager.get()`. */
export interface BuiltinRecognizerMap {
    pan: PanRecognizer;
    pinch: PinchRecognizer;
    press: PressRecognizer;
    rotate: RotateRecognizer;
    swipe: SwipeRecognizer;
    tap: TapRecognizer;
    doubletap: TapRecognizer;
}

/** Options accepted by `Manager.on()`. */
export interface HammerListenerOptions {
    /** Automatically remove the listener after it fires once for each bound event name. @default false */
    once?: boolean;
    /** Automatically remove the listener when the given `AbortSignal` aborts. */
    signal?: AbortSignal;
}

export interface GestureDomEvent<TEvent extends HammerEvent = HammerEvent> extends Event {
    gesture: TEvent;
}

export type HammerListener<TEvent extends HammerEvent = HammerEvent> = (event: TEvent) => void;

export type EnableOption<TContext = unknown> =
    | boolean
    | ((context: TContext, input?: HammerInput | null) => boolean);

export type CssProps = Record<string, string>;

export interface RecognizerOptions {
    /** Base event name emitted by this recognizer. */
    event?: string;
    /** Enable or disable recognition (boolean or dynamic callback). @default true */
    enable?: EnableOption<Recognizer>;
}

export interface AttrRecognizerOptions extends RecognizerOptions {
    /** Required number of active pointers (`0` matches any number of pointers). @default 1 */
    pointers?: number;
}

export interface PanOptions extends AttrRecognizerOptions {
    /** Base event name. @default 'pan' */
    event?: string;
    /** Minimum movement distance in pixels (`px`) before recognition starts. @default 10 */
    threshold?: number;
    /** Required number of pointers (`0` matches any count). @default 1 */
    pointers?: number;
    /** Allowed pan directions (readable string or `DIRECTION_*` bitmask). @default DIRECTION_ALL */
    direction?: DirectionOption;
}

export interface PinchOptions extends AttrRecognizerOptions {
    /** Base event name. @default 'pinch' */
    event?: string;
    /** Minimum scale delta from `1` (`Math.abs(scale - 1)`) before recognition starts. @default 0 */
    threshold?: number;
    /** Required number of pointers (`0` matches any count). @default 2 */
    pointers?: number;
}

export interface RotateOptions extends AttrRecognizerOptions {
    /** Base event name. @default 'rotate' */
    event?: string;
    /** Minimum rotation angle in degrees (`deg`) before recognition starts. @default 0 */
    threshold?: number;
    /** Required number of pointers (`0` matches any count). @default 2 */
    pointers?: number;
}

export interface SwipeOptions extends AttrRecognizerOptions {
    /** Base event name. @default 'swipe' */
    event?: string;
    /** Minimum distance in pixels (`px`) required to trigger a swipe. @default 30 */
    threshold?: number;
    /** Minimum velocity in `px/ms` along the swipe axis. @default 0.3 */
    velocity?: number;
    /** Maximum velocity cap in `px/ms` to reject hardware glitches (`0` disables cap). @default 80 */
    maxVelocity?: number;
    /** Allowed swipe directions (readable string or `DIRECTION_*` bitmask). @default DIRECTION_HORIZONTAL | DIRECTION_VERTICAL */
    direction?: DirectionOption;
    /** Required number of pointers (`0` matches any count). @default 1 */
    pointers?: number;
}

export interface PressOptions extends RecognizerOptions {
    /** Base event name. @default 'press' */
    event?: string;
    /** Required number of active pointers. @default 1 */
    pointers?: number;
    /** Hold duration in milliseconds (`ms`) before emitting `press` (`0` fires synchronously). @default 251 */
    time?: number;
    /** Maximum pointer movement in pixels (`px`) allowed during the hold. @default 9 */
    threshold?: number;
}

export interface TapOptions extends RecognizerOptions {
    /** Base event name. @default 'tap' */
    event?: string;
    /** Required number of simultaneous pointers. @default 1 */
    pointers?: number;
    /** Number of consecutive taps required to recognize. @default 1 */
    taps?: number;
    /** Maximum time in milliseconds (`ms`) between consecutive taps. @default 300 */
    interval?: number;
    /** Maximum press-to-release duration in milliseconds (`ms`) for each tap. @default 250 */
    time?: number;
    /** Maximum movement in pixels (`px`) allowed during a single tap. @default 9 */
    threshold?: number;
    /** Maximum distance in pixels (`px`) between consecutive tap centers in a multi-tap. @default 10 */
    posThreshold?: number;
}

export type RecognizerRef = Recognizer | string;

export type RecognizerConstructor<TOptions extends RecognizerOptions = RecognizerOptions> = {
    new (options?: TOptions): Recognizer;
    defaults?: TOptions;
};

export type RecognizerTuple<TOptions extends RecognizerOptions = any> = [
    RecognizerClass: RecognizerConstructor<TOptions>,
    options?: TOptions,
    recognizeWith?: RecognizerRef | RecognizerRef[],
    requireFailure?: RecognizerRef | RecognizerRef[],
];

export interface ManagerOptions {
    /** Also dispatch composed DOM `Event`s (`event.gesture = HammerEvent`) on the target element. @default false */
    domEvents?: boolean;
    /** CSS `touch-action` value or `'compute'` to derive automatically from enabled recognizers. @default 'compute' */
    touchAction?: string;
    /** Enable or disable the manager (boolean or dynamic callback). @default true */
    enable?: EnableOption<Manager>;
    /** Restrict recognition to specific pointer types (e.g. `['touch', 'pen']`), or `null` for all. @default null */
    pointerTypes?: PointerType[] | null;
    /** Alternate `EventTarget` to listen for `pointerdown` events on (defaults to `element`). @default null */
    inputTarget?: EventTarget | null;
    /** Initial recognizer tuples `[RecognizerClass, options?, recognizeWith?, requireFailure?]`, or `false` for none. */
    recognizers?: RecognizerTuple[] | false;
    /** Inline CSS properties applied while active and restored on `destroy()`, or `false` to disable. */
    cssProps?: CssProps | false;
    /** Automatically call `destroy()` when this `AbortSignal` aborts (no-op manager if already aborted). */
    signal?: AbortSignal;
}

export type HammerOptions = ManagerOptions;

export interface HammerDefaults {
    domEvents: boolean;
    touchAction: string;
    enable: EnableOption<Manager>;
    pointerTypes: PointerType[] | null;
    inputTarget: EventTarget | null;
    cssProps: CssProps;
    preset?: RecognizerTuple[];
}

export interface VelocitySample {
    /** Sample timestamp in milliseconds (`ms`). */
    t: number;
    /** Horizontal position or delta in pixels (`px`). */
    x: number;
    /** Vertical position or delta in pixels (`px`). */
    y: number;
}

export interface VelocityEstimate {
    /** Horizontal velocity in `px/ms` (signed). */
    velocityX: number;
    /** Vertical velocity in `px/ms` (signed). */
    velocityY: number;
    /** Unsigned speed (`Math.hypot(velocityX, velocityY)`) in `px/ms`. */
    speed: number;
}

export interface ClonedInputData {
    timeStamp: number;
    pointers: Array<{ clientX: number; clientY: number; pointerId?: number }>;
    center: Point;
    baseScale?: number;
    baseRotation?: number;
}

export interface HammerSession {
    stopped?: number;
    curRecognizer?: Recognizer | null;
    firstInput?: ClonedInputData;
    firstMultiple?: ClonedInputData | null;
    prevInput?: HammerInput | null;
    offsetDelta?: Point;
    prevDelta?: Point;
    velocityTracker?: VelocityTracker;
}

export type InputCallback = (manager: Manager, eventType: number, input: RawInputData) => void;

export interface HammerStatic {
    (element: EventTarget, options?: HammerOptions): Manager;
    new (element: EventTarget, options?: HammerOptions): Manager;

    VERSION: string;
    defaults: HammerDefaults;

    INPUT_START: number;
    INPUT_MOVE: number;
    INPUT_END: number;
    INPUT_CANCEL: number;

    STATE_POSSIBLE: number;
    STATE_BEGAN: number;
    STATE_CHANGED: number;
    STATE_ENDED: number;
    STATE_RECOGNIZED: number;
    STATE_CANCELLED: number;
    STATE_FAILED: number;

    DIRECTION_NONE: number;
    DIRECTION_LEFT: number;
    DIRECTION_RIGHT: number;
    DIRECTION_UP: number;
    DIRECTION_DOWN: number;
    DIRECTION_HORIZONTAL: number;
    DIRECTION_VERTICAL: number;
    DIRECTION_ALL: number;

    Manager: typeof Manager;
    Input: typeof Input;
    TouchAction: typeof TouchAction;
    VelocityTracker: typeof VelocityTracker;

    Recognizer: typeof Recognizer;
    AttrRecognizer: typeof AttrRecognizer;
    Tap: typeof TapRecognizer;
    Pan: typeof PanRecognizer;
    Swipe: typeof SwipeRecognizer;
    Pinch: typeof PinchRecognizer;
    Rotate: typeof RotateRecognizer;
    Press: typeof PressRecognizer;
}
