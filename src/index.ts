export {
    DIRECTION_ALL,
    DIRECTION_DOWN,
    DIRECTION_HORIZONTAL,
    DIRECTION_LEFT,
    DIRECTION_NONE,
    DIRECTION_RIGHT,
    DIRECTION_UP,
    DIRECTION_VERTICAL,
    INPUT_CANCEL,
    INPUT_END,
    INPUT_MOVE,
    INPUT_START,
    STATE_BEGAN,
    STATE_CANCELLED,
    STATE_CHANGED,
    STATE_ENDED,
    STATE_FAILED,
    STATE_POSSIBLE,
    STATE_RECOGNIZED,
} from './constants.ts';
export { HammerEvent, HammerInput } from './event.ts';
export { Hammer, Hammer as default } from './hammer.ts';
export { Manager } from './manager.ts';
export type { ResolvedManagerOptions } from './manager.ts';
export { PointerEvents } from './pointerevents.ts';
export { Recognizer } from './recognizer.ts';
export { AttrRecognizer } from './recognizers/attribute.ts';
export { PanRecognizer as Pan } from './recognizers/pan.ts';
export { PinchRecognizer as Pinch } from './recognizers/pinch.ts';
export { PressRecognizer as Press } from './recognizers/press.ts';
export { RotateRecognizer as Rotate } from './recognizers/rotate.ts';
export { SwipeRecognizer as Swipe } from './recognizers/swipe.ts';
export { TapRecognizer as Tap } from './recognizers/tap.ts';
export { TouchAction } from './touchaction.ts';
export { VelocityTracker } from './velocity.ts';
export type {
    AttrRecognizerOptions,
    BuiltinRecognizerMap,
    ClonedInputData,
    CssProps,
    DirectionName,
    DirectionOption,
    EnableOption,
    GestureDirection,
    GestureDomEvent,
    HammerDefaults,
    HammerEventExtra,
    HammerEventFor,
    HammerEventMap,
    HammerInputEvent,
    HammerListener,
    HammerListenerOptions,
    HammerOptions,
    HammerSession,
    HammerStatic,
    InputCallback,
    InputPhase,
    ManagerOptions,
    PanOptions,
    PinchEvent,
    PinchOptions,
    Point,
    PointerLike,
    PointerType,
    PressOptions,
    RawInputData,
    RecognizerConstructor,
    RecognizerOptions,
    RecognizerRef,
    RecognizerTuple,
    RotateEvent,
    RotateOptions,
    SwipeOptions,
    TapEvent,
    TapOptions,
    VelocityEstimate,
} from './types.ts';

export const VERSION: string = __PKG_VERSION__;
