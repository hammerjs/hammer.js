/**
 * Shared JSDoc type definitions for Hammer.js (comment-only; stripped from hammer.min.js).
 */

/* Utilities & CSS */
/**
 * @typedef {boolean|AddEventListenerOptions} ListenerOptions
 * @typedef {[string, string]} CssPropBackup
 * @typedef {Record<string, string>} CssProps
 */

/* Input, Geometry & Session */
/**
 * @typedef {{ x: number, y: number }} Point
 * @typedef {PointerEvent|Touch|MouseEvent} PointerLike
 * @typedef {'touch'|'pen'|'mouse'|'kinect'|string} PointerType
 * @typedef {1|2|4|8} InputEventType
 * @typedef {number} Direction
 * @typedef {[Touch[], Touch[]]} TouchPair
 * @typedef {{ t: number, x: number, y: number }} VelocitySample
 * @typedef {{
 *   pointers: PointerLike[], changedPointers: PointerLike[],
 *   pointerType: PointerType, srcEvent: Event
 * }} RawInputData
 * @typedef {RawInputData & {
 *   type: string, eventType: InputEventType, target: EventTarget, center: Point,
 *   isFirst: boolean, isFinal: boolean, maxPointers: number, timeStamp: number,
 *   deltaX: number, deltaY: number, deltaTime: number, distance: number, angle: number,
 *   velocityX: number, velocityY: number, velocity: number,
 *   overallVelocityX: number, overallVelocityY: number, overallVelocity: number,
 *   direction: Direction, offsetDirection: Direction, scale: number, rotation: number,
 *   preventDefault: () => void, additionalEvent?: string, tapCount?: number
 * }} HammerInput
 * @typedef {{
 *   p0: number|undefined, p1: number|undefined,
 *   _baseScale: number, _baseRotation: number, _startDist: number, _startAngle: number
 * }} FirstMultiple
 * @typedef {{
 *   _stopped?: number, _prevented?: boolean, _startTime?: number,
 *   _prevInput?: HammerInput|null, _firstMultiple?: FirstMultiple|false,
 *   _offsetDelta?: Point, _prevDelta?: Point, _velocitySamples?: VelocitySample[]
 * }} HammerSession
 * @typedef {(manager: Manager, eventType: InputEventType, input: RawInputData) => void} InputCallback
 * @typedef {new (manager: Manager, callback: InputCallback) => Input} InputConstructor
 */

/* Touch Action */
/**
 * @typedef {'compute'|'auto'|'manipulation'|'none'|'pan-x'|'pan-y'|'pinch-zoom'|string} TouchActionValue
 */

/* Recognizers */
/**
 * @typedef {number} RecognizerState
 * @typedef {Recognizer|string} RecognizerRef
 * @typedef {boolean|((recognizer: Recognizer, input?: HammerInput) => boolean)} RecognizerEnable
 * @typedef {{ event?: string, enable?: RecognizerEnable }} RecognizerOptions
 * @typedef {RecognizerOptions & { pointers?: number }} AttrRecognizerOptions
 * @typedef {AttrRecognizerOptions & { threshold?: number, direction?: Direction }} PanOptions
 * @typedef {AttrRecognizerOptions & {
 *   threshold?: number, velocity?: number, maxVelocity?: number, direction?: Direction
 * }} SwipeOptions
 * @typedef {AttrRecognizerOptions & { threshold?: number }} PinchOptions
 * @typedef {AttrRecognizerOptions & { threshold?: number }} RotateOptions
 * @typedef {RecognizerOptions & {
 *   pointers?: number, taps?: number, interval?: number, time?: number,
 *   threshold?: number, posThreshold?: number
 * }} TapOptions
 * @typedef {RecognizerOptions & { pointers?: number, time?: number, threshold?: number }} PressOptions
 * @typedef {RecognizerOptions & {
 *   threshold?: number, interval?: number, time?: number,
 *   tapThreshold?: number, posThreshold?: number, sensitivity?: number
 * }} QuickScaleOptions
 * @typedef {RecognizerOptions|AttrRecognizerOptions|PanOptions|SwipeOptions|PinchOptions|RotateOptions|TapOptions|PressOptions|QuickScaleOptions} AnyRecognizerOptions
 * @typedef {new (options?: any) => Recognizer} RecognizerConstructor
 * @typedef {[RecognizerConstructor, (AnyRecognizerOptions|null)?, (RecognizerRef|RecognizerRef[]|null)?, (RecognizerRef|RecognizerRef[]|null)?]} RecognizerTuple
 */

/* Manager & Events */
/**
 * @typedef {boolean|((manager: Manager) => boolean)} ManagerEnable
 * @typedef {{
 *   domEvents?: boolean, touchAction?: TouchActionValue, enable?: ManagerEnable,
 *   pointerTypes?: PointerType[]|null, inputTarget?: EventTarget|null,
 *   inputClass?: InputConstructor|null, recognizers?: RecognizerTuple[],
 *   cssProps?: CssProps|false
 * }} ManagerOptions
 * @typedef {(input: HammerInput) => void} HammerListener
 * @typedef {Event & { gesture: HammerInput }} HammerDomEvent
 */
