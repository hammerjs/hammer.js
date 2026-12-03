export type { CssProps } from './inline_styles.ts';
export type {
    GestureDomEvent,
    RecognizerEvent,
    RecognizerEventExtra,
    RecognizerEventListener,
} from './recognizer_event.ts';
export type {
    CardinalDirection,
    DirectionOption,
    GestureDirection,
    Point,
} from './geometry.ts';
export { Hammer, Hammer as default } from './hammer.ts';
export { Manager } from './manager.ts';
export type {
    ManagerOptions,
    RecognizerEventFor,
    RecognizerEventMap,
    RecognizerMap,
} from './manager.ts';
export { defaultPointerFilter } from './pointer_tracker.ts';
export type { GesturePhase, PointerFilter } from './pointer_tracker.ts';
export type { GestureFrame } from './gesture_session.ts';
export type { TouchAction } from './touch_action.ts';
export { Recognizer } from './recognizer.ts';
export type {
    EnableOption,
    RecognizerOptions,
    RecognizerRef,
    RecognizerState,
} from './recognizer.ts';
export { SimpleRecognizer } from './recognizers/simple.ts';
export type { SimpleRecognizerOptions } from './recognizers/simple.ts';
export { Pan } from './recognizers/pan.ts';
export type { PanOptions } from './recognizers/pan.ts';
export { Pinch } from './recognizers/pinch.ts';
export type { PinchEvent, PinchOptions } from './recognizers/pinch.ts';
export { Press } from './recognizers/press.ts';
export type { PressOptions } from './recognizers/press.ts';
export { QuickScale } from './recognizers/quick_scale.ts';
export type { QuickScaleEvent, QuickScaleOptions } from './recognizers/quick_scale.ts';
export { Rotate } from './recognizers/rotate.ts';
export type { RotateEvent, RotateOptions } from './recognizers/rotate.ts';
export { Swipe } from './recognizers/swipe.ts';
export type { SwipeOptions } from './recognizers/swipe.ts';
export { Tap } from './recognizers/tap.ts';
export type { TapEvent, TapOptions } from './recognizers/tap.ts';

/** Package version string. */
export const VERSION: string = __PKG_VERSION__;
