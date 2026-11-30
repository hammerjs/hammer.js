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

export interface RawInputData {
    pointers: PointerLike[];
    changedPointers: PointerLike[];
    pointerType: PointerType;
    srcEvent: PointerEvent | FocusEvent | HammerSrcEvent;
}

export interface HammerInput extends RawInputData {
    type: string;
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
    overallVelocityX: number;
    overallVelocityY: number;
    overallVelocity: number;
    velocityX: number;
    velocityY: number;
    velocity: number;
    direction: number;
    scale: number;
    rotation: number;
    maxPointers: number;
    target: EventTarget;
    preventDefault: () => void;
    additionalEvent?: string;
    tapCount?: number;
}

export type HammerListener = (event: HammerInput) => void;

export type EnableOption<TContext = unknown> =
    | boolean
    | ((context: TContext, input?: HammerInput | null) => boolean);

export type CssProps = Record<string, string>;

export interface RecognizerOptions {
    event?: string;
    enable?: EnableOption<Recognizer>;
    pointers?: number;
    threshold?: number;
    direction?: number;
    velocity?: number;
    maxVelocity?: number;
    time?: number;
    taps?: number;
    interval?: number;
    posThreshold?: number;
    [key: string]: unknown;
}

export interface AttrRecognizerOptions extends RecognizerOptions {
    pointers?: number;
}

export interface PanOptions extends AttrRecognizerOptions {
    event?: string;
    threshold?: number;
    pointers?: number;
    direction?: number;
}

export interface PinchOptions extends AttrRecognizerOptions {
    event?: string;
    threshold?: number;
    pointers?: number;
}

export interface RotateOptions extends AttrRecognizerOptions {
    event?: string;
    threshold?: number;
    pointers?: number;
}

export interface SwipeOptions extends AttrRecognizerOptions {
    event?: string;
    threshold?: number;
    velocity?: number;
    maxVelocity?: number;
    direction?: number;
    pointers?: number;
}

export interface PressOptions extends RecognizerOptions {
    event?: string;
    pointers?: number;
    time?: number;
    threshold?: number;
}

export interface TapOptions extends RecognizerOptions {
    event?: string;
    pointers?: number;
    taps?: number;
    interval?: number;
    time?: number;
    threshold?: number;
    posThreshold?: number;
}

export type RecognizerRef = Recognizer | string;

export type RecognizerConstructor<TOptions extends RecognizerOptions = RecognizerOptions> = {
    new (options?: TOptions): Recognizer;
    defaults?: TOptions;
};

export type RecognizerTuple = [
    RecognizerClass: RecognizerConstructor<any>,
    options?: RecognizerOptions,
    recognizeWith?: RecognizerRef | RecognizerRef[],
    requireFailure?: RecognizerRef | RecognizerRef[],
];

export interface ManagerOptions {
    domEvents?: boolean;
    touchAction?: string;
    enable?: EnableOption<Manager>;
    pointerTypes?: PointerType[] | null;
    inputTarget?: EventTarget | null;
    recognizers?: RecognizerTuple[] | false;
    cssProps?: CssProps | false;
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
    t: number;
    x: number;
    y: number;
}

export interface VelocityEstimate {
    velocityX: number;
    velocityY: number;
    velocity: number;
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
