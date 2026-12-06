/**
 * Shared cross-module JSDoc type definitions for Hammer.js (comment-only; stripped from hammer.min.js / hammer.min.mjs).
 * File-specific option/helper typedefs (e.g. SwipeOptions, PrimedTap, RecordedTouch) live in their owning modules.
 */

/* Utilities & CSS */
/**
 * @typedef {boolean|AddEventListenerOptions} ListenerOptions
 * @typedef {[string, string]} CssPropBackup
 * @typedef {Record<string, string>} CssProps
 * @typedef {Window & typeof globalThis} DomWindow
 * @typedef {EventTarget & { style?: CSSStyleDeclaration }} DomTarget
 */

/* Input, Geometry & Session */
/**
 * @typedef {{ x: number, y: number }} Point
 * @typedef {(PointerEvent|Touch|MouseEvent) & { pointerId?: number, pointerType?: string|number, identifier?: number }} PointerLike
 * @typedef {Event & {
 *   clientX?: number, clientY?: number,
 *   button?: number, buttons?: number,
 *   pointerId?: number, pointerType?: string,
 *   touches?: TouchList|Touch[], changedTouches?: TouchList|Touch[], targetTouches?: TouchList|Touch[],
 *   sourceCapabilities?: { firesTouchEvents?: boolean },
 *   getCoalescedEvents?: () => PointerEvent[]
 * }} SourceEvent
 * @typedef {'touch'|'pen'|'mouse'|'kinect'|string} PointerType
 * @typedef {1|2|4|8} InputEventType
 * @typedef {number} Direction
 * @typedef {[Touch[], Touch[]]} TouchPair
 * @typedef {{ t: number, x: number, y: number }} VelocitySample
 * @typedef {{
 *   pointers: PointerLike[], changedPointers: PointerLike[],
 *   pointerType: PointerType, srcEvent: SourceEvent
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
 *   p0: string|number|undefined, p1: string|number|undefined,
 *   baseScale: number, baseRotation: number, startDist: number, startAngle: number
 * }} FirstMultiple
 * @typedef {{ wall: number, hw: number }} VelocityClockRef
 * @typedef {{
 *   stopped?: number, prevented?: boolean, startTime?: number, maxDistance?: number,
 *   prevInput?: HammerInput|null, firstMultiple?: FirstMultiple|false,
 *   offsetDelta?: Point, prevDelta?: Point, velocitySamples?: VelocitySample[],
 *   _clockRef?: VelocityClockRef
 * }} HammerSession
 * @typedef {(manager: Manager, eventType: InputEventType, input: RawInputData) => void} InputCallback
 * @typedef {{
 *   manager: Manager, callback: InputCallback, element: EventTarget, target: EventTarget,
 *   evEl?: string, evTarget?: string, evWin?: string,
 *   _lazyWin?: boolean, _visChange?: boolean, _touchOpts?: ListenerOptions,
 *   _pendingTouchSync?: boolean, _useTouchFallback?: boolean,
 *   _touchFallback?: EventListener|null, _touchFallbackTarget?: EventTarget|null,
 *   _evWinTarget?: DomWindow|null, domHandler: EventListener, _skipPointerTypeFilter?: boolean,
 *   _shouldIgnore?: ((ev: any) => boolean)|null,
 *   touch?: Input, mouse?: Input,
 *   handler: (ev: any) => void, reset: () => void, init: () => void, destroy: () => void
 * }} Input
 * @typedef {(new (manager: Manager, callback: InputCallback) => Input)|((manager: Manager, callback: InputCallback) => void)} InputConstructor
 */

/* Touch Action */
/**
 * @typedef {'compute'|'auto'|'manipulation'|'none'|'pan-x'|'pan-y'|'pan-left'|'pan-right'|'pan-up'|'pan-down'|'pinch-zoom'|string} TouchActionValue
 * @typedef {{
 *   manager: Manager, actions: string, appliedNative: boolean, _disabled: boolean,
 *   oldTouchAction: CssPropBackup|null, _flags: number, _raf: number|null,
 *   _rafWin?: DomWindow|null,
 *   set: (value: TouchActionValue, enabled?: boolean) => void,
 *   update: (enabled?: boolean) => void, destroy: () => void,
 *   compute: () => TouchActionValue, preventDefaults: (input: HammerInput) => void,
 *   preventSrc: (srcEvent: Event) => void
 * }} TouchAction
 */

/* Recognizers & Manager */
/**
 * @typedef {number} RecognizerState
 * @typedef {Recognizer|string} RecognizerRef
 * @typedef {boolean|((recognizer: Recognizer, input?: HammerInput|null) => boolean)} RecognizerEnable
 * @typedef {{ event?: string, enable?: RecognizerEnable }} RecognizerOptions
 * @typedef {RecognizerOptions|AttrRecognizerOptions|PanOptions|SwipeOptions|PinchOptions|RotateOptions|TapOptions|PressOptions|QuickScaleOptions} AnyRecognizerOptions
 * @typedef {{
 *   options: any, defaults: any, manager: Manager|null, state: RecognizerState, id: number,
 *   simultaneous: Record<number, Recognizer>, requireFail: Recognizer[], _requiredBy: Recognizer[],
 *   _timer?: number|null, _primeTimer?: number|null, _input?: HammerInput|null, _minPointers?: number, _super?: any,
 *   set: (options?: AnyRecognizerOptions|null) => Recognizer,
 *   recognizeWith: (other: RecognizerRef|RecognizerRef[]) => Recognizer,
 *   dropRecognizeWith: (other: RecognizerRef|RecognizerRef[]) => Recognizer,
 *   requireFailure: (other: RecognizerRef|RecognizerRef[]) => Recognizer,
 *   dropRequireFailure: (other: RecognizerRef|RecognizerRef[]) => Recognizer,
 *   hasRequireFailures: () => boolean, canRecognizeWith: (other: Recognizer) => boolean,
 *   emit: (input?: HammerInput) => void, tryEmit: (input?: HammerInput) => void,
 *   canEmit: () => boolean, recognize: (inputData: HammerInput) => void,
 *   process: (inputData: HammerInput) => RecognizerState|undefined,
 *   getTouchAction: () => TouchActionValue[]|undefined, reset: (keepPrimed?: boolean) => void
 * }} Recognizer
 * @typedef {(new (options?: any) => Recognizer)|((options?: any) => void)} RecognizerConstructor
 * @typedef {[RecognizerConstructor, (AnyRecognizerOptions|null)?, (RecognizerRef|RecognizerRef[]|null)?, (RecognizerRef|RecognizerRef[]|null)?]} RecognizerTuple
 * @typedef {boolean|((manager: Manager) => boolean)} ManagerEnable
 * @typedef {{
 *   domEvents?: boolean, touchAction?: TouchActionValue, enable?: ManagerEnable,
 *   pointerTypes?: PointerType[]|null, inputTarget?: EventTarget|null,
 *   inputClass?: InputConstructor|null, recognizers?: RecognizerTuple[]|false|null,
 *   preset?: RecognizerTuple[], cssProps?: CssProps|false|null
 * }} ManagerOptions
 * @typedef {{
 *   options: ManagerOptions, element: DomTarget|null, input: Input|null,
 *   touchAction: TouchAction|null, session: HammerSession, recognizers: Recognizer[],
 *   handlers: Record<string, HammerListener[]>, oldCssProps: Record<string, CssPropBackup>,
 *   _evalOrder: Recognizer[]|null, _wasDisabled?: boolean, _preserveTouchOnSync?: boolean,
 *   set: (options?: ManagerOptions|null) => Manager, stop: (force?: boolean, _taMode?: boolean|null) => void,
 *   recognize: (inputData: HammerInput) => void,
 *   get: (recognizer: RecognizerRef) => Recognizer|null,
 *   add: (recognizer: Recognizer|Recognizer[]) => Recognizer|Manager,
 *   remove: (recognizer: RecognizerRef|RecognizerRef[]) => Manager,
 *   on: (events: string, handler: HammerListener) => Manager,
 *   off: (events: string, handler?: HammerListener) => Manager,
 *   emit: (event: string, data: HammerInput) => void, destroy: () => void
 * }} Manager
 */
