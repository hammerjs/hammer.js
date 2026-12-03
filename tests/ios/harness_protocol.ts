import type { DirectionOption, GestureDirection } from '../../src/geometry.ts';
import type { GesturePhase } from '../../src/pointer_tracker.ts';
import type { RecognizerState } from '../../src/recognizer.ts';
import type { ElementRect } from './w3c_actions.ts';

export interface EnvInfo {
    userAgent: string;
    maxTouchPoints: number;
    innerWidth: number;
    innerHeight: number;
    devicePixelRatio: number;
    supportsPinchZoom: boolean;
    supportsPanYPinchZoom: boolean;
    supportsTouchCallout: boolean;
    supportsTapHighlight: boolean;
    supportsUserSelect: boolean;
    supportsWebkitUserSelect: boolean;
}

export interface CalibrationHit {
    clientX: number;
    clientY: number;
    pointerType: string;
    isTrusted: boolean;
}

export type StageKind = 'box' | 'scroll-y' | 'scroll-x' | 'scroll-both' | 'page-scroll';

export type DomVariant = 'default' | 'shadow-open' | 'shadow-closed' | 'svg' | 'nested' | 'transformed';

export type RecognizerSpec =
    | { kind: 'tap'; event?: string; taps?: number; pointers?: number; time?: number; interval?: number; threshold?: number; posThreshold?: number }
    | { kind: 'press'; event?: string; time?: number; threshold?: number; pointers?: number }
    | { kind: 'pan'; event?: string; direction?: DirectionOption; threshold?: number; pointers?: number }
    | { kind: 'swipe'; event?: string; direction?: DirectionOption; threshold?: number; velocity?: number; pointers?: number }
    | { kind: 'pinch'; event?: string; enable?: boolean; threshold?: number; pointers?: number }
    | { kind: 'rotate'; event?: string; enable?: boolean; threshold?: number; pointers?: number }
    | { kind: 'quickscale'; event?: string; enable?: boolean; sensitivity?: number; interval?: number; time?: number; threshold?: number };

export interface StageConfig {
    label: string;
    stageKind: StageKind;
    /** For scrollable containers (`scroll-*`), attach `Manager` to the scrolled content (`inner`, default) or the outer scroll container (`scroller`). */
    attachTo?: 'inner' | 'scroller';
    /** Suppress status-bar DOM mutations during gesture capture so no incidental paint masks WebKit EventRegion staleness. */
    silentStatus?: boolean;
    /** Omit `maximum-scale=1` from `<meta name="viewport">` while the stage is active (restored on teardown). */
    allowPinchZoom?: boolean;
    /** DOM composition variant for `'box'` stages (Shadow DOM, SVG, nested child manager, CSS transform). */
    domVariant?: DomVariant;
    /** Use `new Hammer(el)` preset instead of bare `new Manager(el)`. */
    useHammerPreset?: boolean;
    /** Recognizers to attach when `useHammerPreset` is false, or overrides to apply to the preset. */
    recognizers?: RecognizerSpec[];
    /** Preset option tweaks keyed by recognizer event name (`pinch`, `rotate`, `quickscale`, `pan`, `swipe`, `tap`, `doubletap`, `press`). */
    presetOverrides?: Record<string, Record<string, unknown>>;
    /** Call `tap.requireFailure('doubletap')` on Hammer preset. */
    tapRequireDoubleTapFailure?: boolean;
    /** Initial inline style applied before attaching Hammer (for CSS restoration verification). */
    initialInlineStyles?: Record<string, string>;
}

export interface CapturedIosEvent {
    type: string;
    phase: GesturePhase;
    direction: GestureDirection;
    isTrusted: boolean;
    pointerType: string;
    pointerCount: number;
    center: { x: number; y: number };
    deltaX: number;
    deltaY: number;
    distance: number;
    deltaTime: number;
    velocityX: number;
    velocityY: number;
    speed: number;
    tapCount?: number;
    scale?: number;
    rotation?: number;
}

export interface StageSetupResult {
    rect: ElementRect;
    touchAction: string;
    computedTouchAction: string;
    inlineStyles: Record<string, string>;
    scrollTop: number;
    scrollLeft: number;
}

export interface RawPointerTraceEntry {
    type: string;
    id: number;
    primary: boolean;
    x: number;
    y: number;
    t: number;
    coalesced: number;
}

export interface CollectResult {
    events: CapturedIosEvent[];
    childEvents?: string[];
    violations: string[];
    states: Record<string, RecognizerState>;
    touchAction: string;
    scrollTop: number;
    scrollLeft: number;
    viewportScale: number;
    innerWidth: number;
    rawPointerCount: number;
    rawTrace: RawPointerTraceEntry[];
}

export interface DestroyStageResult {
    inlineStyles: Record<string, string>;
    touchAction: string;
}

export interface RpcRequestMap {
    ping: Record<string, never>;
    startCalibration: { label?: string };
    readCalibration: { timeoutMs?: number };
    setupStage: StageConfig;
    clearEvents: Record<string, never>;
    resetScroll: { scrollTop?: number; scrollLeft?: number };
    waitScrollIdle: { timeoutMs?: number };
    collect: { waitQuiescentMs?: number };
    destroyStage: { inspectProps?: string[] };
}

export interface RpcResponseMap {
    ping: EnvInfo;
    startCalibration: { ok: true };
    readCalibration: CalibrationHit;
    setupStage: StageSetupResult;
    clearEvents: { ok: true };
    resetScroll: { scrollTop: number; scrollLeft: number; rect: ElementRect; touchAction: string };
    waitScrollIdle: { scrollTop: number; scrollLeft: number };
    collect: CollectResult;
    destroyStage: DestroyStageResult;
}

export type RpcOp = keyof RpcRequestMap;

export interface RpcEnvelope<K extends RpcOp = RpcOp> {
    id: number;
    op: K;
    params: RpcRequestMap[K];
}
