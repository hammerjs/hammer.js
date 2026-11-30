export type { CssProps } from './css.ts';
export { RecognizerEvent } from './event.ts';
export type {
    GestureDomEvent,
    GesturePhase,
    RecognizerEventExtra,
    RecognizerEventListener,
    RecognizerEventListenerOptions,
} from './event.ts';
export type {
    DirectionOption,
    GestureDirection,
    Point,
} from './geometry.ts';
export { Hammer, Hammer as default } from './hammer.ts';
export type { HammerFactory } from './hammer.ts';
export { Manager } from './manager.ts';
export type {
    BuiltinRecognizerMap,
    ManagerOptions,
    RecognizerEventFor,
    RecognizerEventMap,
} from './manager.ts';
export type { PointerFrame, PointerLike, PointerType } from './pointer.ts';
export { Recognizer } from './recognizer.ts';
export type {
    EnableOption,
    RecognizerOptions,
    RecognizerRef,
    RecognizerState,
} from './recognizer.ts';
export { AttrRecognizer } from './recognizers/attribute.ts';
export type { AttrRecognizerOptions } from './recognizers/attribute.ts';
export { Pan } from './recognizers/pan.ts';
export type { PanOptions } from './recognizers/pan.ts';
export { Pinch } from './recognizers/pinch.ts';
export type { PinchEvent, PinchOptions } from './recognizers/pinch.ts';
export { Press } from './recognizers/press.ts';
export type { PressOptions } from './recognizers/press.ts';
export { Rotate } from './recognizers/rotate.ts';
export type { RotateEvent, RotateOptions } from './recognizers/rotate.ts';
export { Swipe } from './recognizers/swipe.ts';
export type { SwipeOptions } from './recognizers/swipe.ts';
export { Tap } from './recognizers/tap.ts';
export type { TapEvent, TapOptions } from './recognizers/tap.ts';

export const VERSION: string = __PKG_VERSION__;
