<!-- Part 7 · Testing, Security & Reference Cookbook | Chapter 25 | Internal Section Prefix: §24 -->
> **Part 7 · Testing, Security & Reference Cookbook · Chapter 25** *(Internal section prefix: `§24`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 24: Production Reference Architectures, Complete State Machines, TypeScript Algorithms Cookbook & 50-Entry Anti-Pattern Encyclopedia

> **Scope & Library Independence:** This chapter synthesizes the standards, OS input stacks, engine source analyses, signal-processing derivations, and accessibility mandates documented across Sections 1–19 into **standalone, library-independent, zero-dependency TypeScript (`strict: true`), CSS, and HTML/ARIA implementations**. Every bug guard, timing constant, and mathematical branch traces directly to verified specifications—W3C Pointer Events Level 3 (REC June 30, 2026) and Level 4 (WD October 8, 2026), Touch Events Level 2 (W3C CG Final Report July 4, 2024), W3C WCAG 2.2—and contemporary browser/OS behavior as of December 2026.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [24.1 Canonical Input Normalization Layer (`PointerSession`)](#241-canonical-input-normalization-layer-pointersession)
- [24.2 Anchor-Stable N-Finger Geometry & 2D Procrustes Transform Engine](#242-anchor-stable-n-finger-geometry--2d-procrustes-transform-engine)
- [24.3 Multi-Strategy Velocity Tracker (`LSQ1`, `WLSQ1`, `LSQ2`, `LSQ2_RESTRICTED`, `IMPULSE`)](#243-multi-strategy-velocity-tracker-lsq1-wlsq1-lsq2-lsq2_restricted-impulse)
- [24.4 Signal Smoothing & Physics Primitives](#244-signal-smoothing--physics-primitives)
- [24.5 Canonical Gesture State Machines & Disambiguation Engine](#245-canonical-gesture-state-machines--disambiguation-engine)
- [24.6 Six Complete Production UI Pattern Recipes](#246-six-complete-production-ui-pattern-recipes)
- [24.7 Defensive CSS Reset Profiles](#247-defensive-css-reset-profiles)
- [24.8 The 50-Entry Touch Gesture Anti-Pattern & Failure-Mode Encyclopedia](#248-the-50-entry-touch-gesture-anti-pattern--failure-mode-encyclopedia)
- [24.9 Interactive Diagnostics & Telemetry Checklist](#249-interactive-diagnostics--telemetry-checklist)

---

## Architecture Overview

Production touch interfaces fail most often at the seams between **browser compositor latching**, **DOM lifecycle cleanup**, **floating-point geometry drift**, **lift-off velocity noise**, and **competing gesture recognizers**. Separating responsibilities into five strictly decoupled layers allows any application—vanilla DOM, Web Components, React, Vue, Svelte, Canvas, or WebGL—to swap physics, add recognizers, or replay recorded field traces deterministically:

```mermaid
flowchart TD
    HW["Hardware / OS / Browser Compositor (touch-action, APZ, EventRegion)"]
    PS["Layer 1: PointerSession (Normalization, Capture, Pinch Deduplication, Recovery)"]
    GEO["Layer 2a: MultiTouchGeometry & 2D Procrustes (Anchor-Stable N-Finger Math)"]
    VEL["Layer 2b: VelocityTracker (Float64Array Ring Buffer: LSQ2 / IMPULSE / WLSQ1)"]
    FLT["Layer 2c: Signal Smoothing (OneEuroFilter 1D/2D)"]
    FSM["Layer 3: Recognizer FSMs (Tap, LongPress, Pan, Swipe, PinchRotate, QuickScale)"]
    CRD["Layer 4: Disambiguation (requireFailure DAG / Competitive Arena)"]
    PHY["Layer 5: Physics & UI Controllers (Decay, Rubber-Band, Analytical Spring, ARIA)"]
    DBG["Sidecar: PointerTraceRecorder (JSONL Field Telemetry & Anomaly Flags)"]

    HW --> PS
    PS --> GEO
    PS --> VEL
    PS --> FLT
    PS -.-> DBG
    GEO --> FSM
    VEL --> FSM
    FLT --> FSM
    FSM --> CRD
    CRD --> PHY
```

### Shared Baseline Constants (Cross-Platform Defaults)

These defaults mirror verified AOSP `ViewConfiguration` / `VelocityTracker` (§1, §2) and Apple `UIScrollView` (§3, §16) baselines while staying expressed in CSS pixels and milliseconds for web engines:

| Constant | Default | Physical / Platform Origin | Cross-Ref |
| :--- | :---: | :--- | :---: |
| `TAP_TIMEOUT_MS` | `100` ms | AOSP `ViewConfiguration.TAP_TIMEOUT` (press-highlight delay in scrollers) | §1, §7 |
| `PRESSED_STATE_DURATION_MS` | `64` ms | AOSP `ViewConfiguration.PRESSED_STATE_DURATION` | §1 |
| `DOUBLE_TAP_MIN_TIME_MS` | `40` ms | AOSP `ViewConfiguration.DOUBLE_TAP_MIN_TIME` (debounce chatter) | §1 |
| `DOUBLE_TAP_TIMEOUT_MS` | `300` ms | AOSP `ViewConfiguration.DOUBLE_TAP_TIMEOUT` | §1, §7 |
| `LONG_PRESS_TIMEOUT_MS` | `400` ms | AOSP `ViewConfiguration.DEFAULT_LONG_PRESS_TIMEOUT` (500 ms total with tap timeout on scrollables) | §1, §6 |
| `TOUCH_SLOP_PX` | `8` px | AOSP `ViewConfiguration.TOUCH_SLOP` (`8 dp`) | §1 |
| `PAGING_TOUCH_SLOP_PX` | `16` px | AOSP `ViewConfiguration.PAGING_TOUCH_SLOP` (`16 dp`) | §1 |
| `DOUBLE_TAP_SLOP_PX` | `100` px | AOSP `ViewConfiguration.DOUBLE_TAP_SLOP` (`100 dp`) | §1 |
| `MIN_FLING_VELOCITY_PX_S` | `50` px/s | AOSP `ViewConfiguration.MIN_FLING_VELOCITY` (`50 dp/s`) | §1, §2 |
| `MAX_FLING_VELOCITY_PX_S` | `8000` px/s | AOSP `ViewConfiguration.MAX_FLING_VELOCITY` (`8000 dp/s`) | §1, §2 |
| `VELOCITY_HORIZON_MS` | `100` ms | AOSP `VelocityTracker` lookback window | §2, §8 |
| `ASSUME_STOPPED_MS` | `40` ms | AOSP `VelocityTracker.ASSUME_POINTER_STOPPED_TIME` | §2, §8 |
| `DECEL_NORMAL_PER_MS` | `0.998` | iOS `UIScrollView.DecelerationRate.normal` | §3, §16 |
| `DECEL_FAST_PER_MS` | `0.99` | iOS `UIScrollView.DecelerationRate.fast` | §3, §16 |
| `RUBBER_BAND_COEFF` | `0.55` | iOS `UIScrollView` hyperbolic resistance constant `c` | §8, §16 |

---

## 24.1 Canonical Input Normalization Layer (`PointerSession`)

Raw DOM `PointerEvent` streams violate naive textbook assumptions on every major engine. `PointerSession` isolates those platform quirks once at the application boundary so downstream geometry, velocity, and state machines consume a strictly monotonic, leak-free, coordinate-clean event model.

### Quirk-to-Guard Contract

| Engine Quirk / Spec Hazard | Normalization Guard in `PointerSession` | Cross-Ref |
| :--- | :--- | :---: |
| `pointerId` is an opaque integer (Safari increments monotonically across touches; Windows reuses hardware IDs; never `0..N-1`). | Store active contacts exclusively in `Map<number, TrackedPointer>`. | §4, §5 |
| `pointercancel` can carry `(clientX: 0, clientY: 0)` in **both** WebKit (`PointerCaptureController::cancelPointer`) and Blink (`PointerEventFactory::CreatePointerCancelEvent`). | On `pointercancel`, when `clientX === 0 && clientY === 0` and last valid position was non-zero, substitute last known valid `(clientX, clientY)` (marking `coordinatesSynthesized: true`). | §5, §10, §11 |
| Orphaned contacts after missed `pointerup`/`pointercancel` (e.g., modal dialog, OS overlay, or parent gesture recognizer hijacking). | On `pointerdown` with `isPrimary === true`, purge any stale contacts sharing the same `pointerType` (emitting synthetic `'cancel'`) before registering the new primary pointer. Also purge all on `visibilitychange` (`hidden`), `blur`, and `pagehide`. | §5, §6 |
| Chorded mouse presses (pressing right button while left is already held) emit `pointermove` with updated `buttons`, **not** a new `pointerdown`. | Map `button` (`0→1, 1→4, 2→2, 3→8, 4→16`) onto `buttons` bitmask; detect released mouse buttons when `pointermove` arrives with `e.buttons === 0` (missed `pointerup` outside window / during `alert()`). | §4, §6 |
| Native HTML5 drag-and-drop (`<img>`, `<a href>`, `[draggable="true"]`) silently kills pointer streams without `pointerup` in browsers prior to Chrome 148 (`SuppressPointerStreamAfterDragEnabled`). | Optionally call `dragstart.preventDefault()` while a pointer session is active (configurable via `preventNativeDrag`). | §6, §10 |
| WebKit `elementWasRemovedSlow()` only queues `lostpointercapture` for the **first** matching pointer when a captured element with multiple active touches is detached from the DOM. | Track explicit capture IDs per `PointerSession` and observe ancestor/target disconnection via `isConnected` checks + lightweight `MutationObserver` fallback while captured pointers are active. | §11 |
| `getCoalescedEvents()` requires `[SecureContext]` (Chrome 129+, Safari 18.2+); `pointerrawupdate` is unsupported in Safari (and `[SecureContext]` in Chrome 142+, Firefox 140+/148+). On iOS WebKit, coalesced/predicted events are collected only for `touchIndex == 0`. | Feature-detect safely at call time (`typeof e.getCoalescedEvents === 'function'`); clamp timestamps to remain strictly monotonic; deduplicate samples already delivered by `pointerrawupdate` before `pointermove`. | §4, §6, §11 |
| macOS Safari 15+ trackpad pinch emits **both** proprietary `GestureEvent` (`gesturestart`/`gesturechange`/`gestureend`) **and** `wheel` (`ctrlKey: true`). Chromium/Firefox emit only `wheel` (`ctrlKey: true`). | Track `safariGestureActive` latch: when a `gesturestart` fires, suppress concurrent `wheel`+`ctrlKey` pinch translation for that gesture (falling back to `wheel` with `scale = Math.exp(-deltaY / 100)` when `GestureEvent` is absent). | §5, §13 |
| Idle global `window` listeners waste dispatch cost across hundreds of mounted widgets. | Attach `window` `pointermove` / `pointerup` / `pointercancel` / `blur` / `visibilitychange` / `pagehide` **lazily** on first active pointer and detach immediately when `pointers.size === 0`. | §4, §14 |

### Complete Standalone TypeScript Implementation (`pointer_session.ts`)

```ts
/** Normalized per-sample pointer reading (raw, coalesced, or final frame). */
export interface PointerSample {
  readonly clientX: number;
  readonly clientY: number;
  readonly pageX: number;
  readonly pageY: number;
  readonly pressure: number;
  readonly width: number;
  readonly height: number;
  readonly tiltX: number;
  readonly tiltY: number;
  readonly twist: number;
  readonly timeStamp: number;
  readonly isPredicted: boolean;
}

/** Canonical state for one currently active contact keyed by opaque pointerId. */
export interface TrackedPointer {
  readonly pointerId: number;
  readonly pointerType: 'touch' | 'pen' | 'mouse' | (string & {});
  readonly isPrimary: boolean;
  readonly startX: number;
  readonly startY: number;
  readonly startTime: number;
  readonly target: EventTarget | null;
  clientX: number;
  clientY: number;
  pageX: number;
  pageY: number;
  pressure: number;
  width: number;
  height: number;
  buttons: number;
  lastTime: number;
  captured: boolean;
  /** True when a synthetic coordinate fallback replaced a zeroed pointercancel. */
  coordinatesSynthesized: boolean;
}

export type SessionPhase = 'start' | 'move' | 'end' | 'cancel';

export interface SessionEvent {
  readonly phase: SessionPhase;
  readonly changed: Readonly<TrackedPointer>;
  readonly active: ReadonlyMap<number, Readonly<TrackedPointer>>;
  /** Monotonic chronological samples for this event (coalesced when available). */
  readonly samples: readonly PointerSample[];
  /** Ephemeral lookahead samples (empty array on Firefox/unsupported contexts). */
  readonly predicted: readonly PointerSample[];
  readonly timeStamp: number;
  readonly srcEvent: Event | null;
  /** Non-null when synthesized due to visibilitychange, blur, DOM detach, or primary purge. */
  readonly cancelReason:
    | 'native'
    | 'visibility-hidden'
    | 'window-blur'
    | 'pagehide'
    | 'primary-leak-purge'
    | 'detached-target'
    | 'mouse-buttons-zero'
    | 'manual-reset'
    | null;
}

/** Normalized trackpad pinch event deduplicated across Safari GestureEvent & wheel+ctrlKey. */
export interface TrackpadPinchEvent {
  readonly phase: 'start' | 'change' | 'end';
  readonly clientX: number;
  readonly clientY: number;
  /** Multiplicative scale delta relative to the previous event (1.0 = no change). */
  readonly deltaScale: number;
  /** Cumulative scale since gesture start (1.0 at start). */
  readonly scale: number;
  /** Rotation delta in degrees (non-zero on Safari GestureEvent trackpads, else 0). */
  readonly deltaRotationDeg: number;
  readonly timeStamp: number;
  readonly source: 'webkit-gesture' | 'wheel-ctrl';
  readonly srcEvent: Event;
}

/** Proprietary Safari GestureEvent typing (not in standard lib.dom.d.ts). */
interface SafariGestureEvent extends UIEvent {
  readonly scale: number;
  readonly rotation: number;
  readonly clientX: number;
  readonly clientY: number;
}

export interface PointerSessionOptions {
  /** Call setPointerCapture(pointerId) on pointerdown (default: false — opt-in). */
  readonly capturePointers?: boolean;
  /** Read getCoalescedEvents() on pointermove when in a SecureContext (default: true). */
  readonly readCoalesced?: boolean;
  /** Read getPredictedEvents() on pointermove when available (default: false). */
  readonly readPredicted?: boolean;
  /** Listen to pointerrawupdate for off-rAF ink/cursor input (default: false). */
  readonly useRawUpdate?: boolean;
  /** Cancel native HTML5 dragstart on the target during active sessions (default: true). */
  readonly preventNativeDrag?: boolean;
  /** Filter which mouse button mask bits may initiate a session (default: 1 = primary). */
  readonly allowedMouseButtonsMask?: number;
  /** Listen for and deduplicate trackpad pinch events (default: false). */
  readonly enableTrackpadPinch?: boolean;
  /** Timeout (ms) to synthesize wheel-pinch 'end' after last ctrl+wheel tick (default: 140). */
  readonly wheelPinchEndDelayMs?: number;
  /** Exponential denominator for wheel ctrlKey deltaY -> scale (default: 100). */
  readonly wheelPinchSensitivity?: number;
  /** Optional listener for normalized pointer stream events. */
  readonly onPointer?: (event: SessionEvent) => void;
  /** Optional listener for normalized trackpad pinch events. */
  readonly onTrackpadPinch?: (event: TrackpadPinchEvent) => void;
}

/** Map W3C PointerEvent.button index to PointerEvent.buttons bitmask. */
export function buttonIndexToMask(button: number): number {
  switch (button) {
    case 0: return 1;  // Primary (left / touch / pen contact)
    case 1: return 4;  // Auxiliary (middle)
    case 2: return 2;  // Secondary (right)
    case 3: return 8;  // X1 (back)
    case 4: return 16; // X2 (forward)
    default: return 0;
  }
}

/** Normalize WheelEvent deltaY into approximate CSS pixels across deltaMode units. */
export function normalizeWheelDeltaY(e: WheelEvent): number {
  if (e.deltaMode === 1) return e.deltaY * 16;   // DOM_DELTA_LINE
  if (e.deltaMode === 2) return e.deltaY * 100;  // DOM_DELTA_PAGE
  return e.deltaY;                               // DOM_DELTA_PIXEL
}

function toSample(e: PointerEvent, minTime: number, isPredicted: boolean): PointerSample {
  const safeTime = Number.isFinite(e.timeStamp) ? Math.max(e.timeStamp, minTime) : minTime;
  return {
    clientX: e.clientX,
    clientY: e.clientY,
    pageX: e.pageX,
    pageY: e.pageY,
    pressure: e.pressure,
    width: e.width,
    height: e.height,
    tiltX: e.tiltX,
    tiltY: e.tiltY,
    twist: e.twist,
    timeStamp: safeTime,
    isPredicted,
  };
}

export class PointerSession {
  private readonly target: HTMLElement;
  private readonly options: Required<
    Omit<PointerSessionOptions, 'onPointer' | 'onTrackpadPinch'>
  >;
  private readonly onPointer?: (event: SessionEvent) => void;
  private readonly onTrackpadPinch?: (event: TrackpadPinchEvent) => void;

  private readonly pointers = new Map<number, TrackedPointer>();
  private readonly lastDeliveredRawTime = new Map<number, number>();
  private readonly rootAbort = new AbortController();
  private windowAbort: AbortController | null = null;
  private detachObserver: MutationObserver | null = null;

  // Trackpad pinch deduplication state (macOS Safari GestureEvent vs wheel+ctrlKey)
  private safariGestureActive = false;
  private lastGestureScale = 1;
  private lastGestureRotation = 0;
  private lastSafariGestureEndTime = -Infinity;
  private wheelPinchActive = false;
  private wheelPinchScale = 1;
  private wheelPinchTimer: ReturnType<typeof setTimeout> | null = null;
  private lastWheelPinchCoords: { x: number; y: number } = { x: 0, y: 0 };

  private destroyed = false;

  constructor(target: HTMLElement, options: PointerSessionOptions = {}) {
    this.target = target;
    this.onPointer = options.onPointer;
    this.onTrackpadPinch = options.onTrackpadPinch;
    this.options = {
      capturePointers: options.capturePointers ?? false,
      readCoalesced: options.readCoalesced ?? true,
      readPredicted: options.readPredicted ?? false,
      useRawUpdate: options.useRawUpdate ?? false,
      preventNativeDrag: options.preventNativeDrag ?? true,
      allowedMouseButtonsMask: options.allowedMouseButtonsMask ?? 1,
      enableTrackpadPinch: options.enableTrackpadPinch ?? false,
      wheelPinchEndDelayMs: options.wheelPinchEndDelayMs ?? 140,
      wheelPinchSensitivity: options.wheelPinchSensitivity ?? 100,
    };

    this.bindRootListeners();
  }

  /** Read-only view of all currently active pointers. */
  get activePointers(): ReadonlyMap<number, Readonly<TrackedPointer>> {
    return this.pointers;
  }

  /** Number of currently active contacts. */
  get size(): number {
    return this.pointers.size;
  }

  /** Cancel and flush all active pointers programmatically (e.g., mode switch). */
  reset(reason: SessionEvent['cancelReason'] = 'manual-reset', srcEvent: Event | null = null): void {
    if (this.pointers.size === 0) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const snapshot = Array.from(this.pointers.values());
    for (const ptr of snapshot) {
      this.releaseCaptureSafe(ptr);
      this.pointers.delete(ptr.pointerId);
      this.lastDeliveredRawTime.delete(ptr.pointerId);
      this.emit({
        phase: 'cancel',
        changed: { ...ptr },
        active: this.pointers,
        samples: [],
        predicted: [],
        timeStamp: Math.max(now, ptr.lastTime),
        srcEvent,
        cancelReason: reason,
      });
    }
    this.teardownWindowListeners();
  }

  /** Permanently detach all listeners, timers, and observers. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.reset('manual-reset', null);
    this.clearWheelPinchTimer();
    this.rootAbort.abort();
  }

  private bindRootListeners(): void {
    const signal = this.rootAbort.signal;

    this.target.addEventListener('pointerdown', (e) => this.handlePointerDown(e), { signal });
    this.target.addEventListener(
      'lostpointercapture',
      (e) => this.handleLostPointerCapture(e),
      { signal },
    );

    if (this.options.preventNativeDrag) {
      this.target.addEventListener(
        'dragstart',
        (e) => {
          if (this.pointers.size > 0) {
            e.preventDefault();
          }
        },
        { signal },
      );
    }

    if (this.options.enableTrackpadPinch) {
      // Non-passive required so e.preventDefault() blocks native browser page zoom.
      this.target.addEventListener('wheel', (e) => this.handleWheel(e), {
        passive: false,
        signal,
      });

      // Proprietary Safari macOS/iPadOS GestureEvent — only attach when supported.
      if ('ongesturestart' in window || 'GestureEvent' in window) {
        this.target.addEventListener(
          'gesturestart',
          (e) => this.handleGestureStart(e as SafariGestureEvent),
          { passive: false, signal },
        );
        this.target.addEventListener(
          'gesturechange',
          (e) => this.handleGestureChange(e as SafariGestureEvent),
          { passive: false, signal },
        );
        this.target.addEventListener(
          'gestureend',
          (e) => this.handleGestureEnd(e as SafariGestureEvent),
          { passive: false, signal },
        );
      }
    }
  }

  private ensureWindowListeners(): void {
    if (this.windowAbort !== null) return;
    this.windowAbort = new AbortController();
    const signal = this.windowAbort.signal;

    const moveTarget: EventTarget = this.options.capturePointers ? this.target : window;
    // Always bind pointermove on window as fallback if setPointerCapture fails silently or throws.
    window.addEventListener('pointermove', (e) => this.handlePointerMove(e, false), {
      signal,
    });
    if (this.options.useRawUpdate && 'onpointerrawupdate' in window && window.isSecureContext) {
      moveTarget.addEventListener(
        'pointerrawupdate',
        (e) => this.handlePointerMove(e as PointerEvent, true),
        { signal },
      );
    }

    window.addEventListener('pointerup', (e) => this.handlePointerUp(e), { signal });
    window.addEventListener('pointercancel', (e) => this.handlePointerCancel(e), { signal });
    window.addEventListener('blur', (e) => this.reset('window-blur', e), { signal });
    window.addEventListener('pagehide', (e) => this.reset('pagehide', e), { signal });
    document.addEventListener(
      'visibilitychange',
      (e) => {
        if (document.visibilityState === 'hidden') {
          this.reset('visibility-hidden', e);
        }
      },
      { signal },
    );

    // Work around WebKit elementWasRemovedSlow() queuing lostpointercapture only
    // for the FIRST matching pointer when a multi-touch captured target is detached.
    if (this.options.capturePointers && typeof MutationObserver !== 'undefined') {
      const rootNode = this.target.getRootNode();
      if (rootNode instanceof Document || rootNode instanceof ShadowRoot) {
        this.detachObserver = new MutationObserver(() => {
          if (!this.target.isConnected && this.pointers.size > 0) {
            this.reset('detached-target', null);
          }
        });
        this.detachObserver.observe(rootNode, { childList: true, subtree: true });
      }
    }
  }

  private teardownWindowListeners(): void {
    if (this.windowAbort !== null) {
      this.windowAbort.abort();
      this.windowAbort = null;
    }
    if (this.detachObserver !== null) {
      this.detachObserver.disconnect();
      this.detachObserver = null;
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.destroyed) return;

    // Validate mouse button mask (supports chorded button computation when e.buttons is 0 on quirks).
    const effectiveButtons = e.buttons !== 0 ? e.buttons : buttonIndexToMask(e.button);
    if (e.pointerType === 'mouse' && (effectiveButtons & this.options.allowedMouseButtonsMask) === 0) {
      return;
    }

    // Per-pointerType isPrimary leak purge: a brand-new primary contact implies any
    // previously active contact of the SAME pointerType without a lift was orphaned.
    if (e.isPrimary) {
      for (const existing of Array.from(this.pointers.values())) {
        if (existing.pointerType === e.pointerType && existing.pointerId !== e.pointerId) {
          this.releaseCaptureSafe(existing);
          this.pointers.delete(existing.pointerId);
          this.lastDeliveredRawTime.delete(existing.pointerId);
          this.emit({
            phase: 'cancel',
            changed: { ...existing },
            active: this.pointers,
            samples: [],
            predicted: [],
            timeStamp: Math.max(e.timeStamp, existing.lastTime),
            srcEvent: e,
            cancelReason: 'primary-leak-purge',
          });
        }
      }
    }

    const tracked: TrackedPointer = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      isPrimary: e.isPrimary,
      startX: e.clientX,
      startY: e.clientY,
      startTime: e.timeStamp,
      target: e.target,
      clientX: e.clientX,
      clientY: e.clientY,
      pageX: e.pageX,
      pageY: e.pageY,
      pressure: e.pressure,
      width: e.width,
      height: e.height,
      buttons: effectiveButtons,
      lastTime: e.timeStamp,
      captured: false,
      coordinatesSynthesized: false,
    };

    this.pointers.set(e.pointerId, tracked);
    this.ensureWindowListeners();

    if (this.options.capturePointers && this.target.isConnected) {
      try {
        this.target.setPointerCapture(e.pointerId);
        tracked.captured = true;
      } catch {
        // NotFoundError (pointer inactive) or InvalidStateError (disconnected element):
        // window-level listeners remain attached as a transparent fallback.
        tracked.captured = false;
      }
    }

    const initialSample = toSample(e, e.timeStamp, false);
    this.emit({
      phase: 'start',
      changed: { ...tracked },
      active: this.pointers,
      samples: [initialSample],
      predicted: [],
      timeStamp: initialSample.timeStamp,
      srcEvent: e,
      cancelReason: null,
    });
  }

  private handlePointerMove(e: PointerEvent, isRaw: boolean): void {
    const tracked = this.pointers.get(e.pointerId);
    if (!tracked) return;

    // Detect missed mouse pointerup (e.g., released outside iframe or during window.alert()).
    if (tracked.pointerType === 'mouse' && e.buttons === 0) {
      this.releaseCaptureSafe(tracked);
      this.pointers.delete(e.pointerId);
      this.lastDeliveredRawTime.delete(e.pointerId);
      this.emit({
        phase: 'cancel',
        changed: { ...tracked, buttons: 0 },
        active: this.pointers,
        samples: [],
        predicted: [],
        timeStamp: Math.max(e.timeStamp, tracked.lastTime),
        srcEvent: e,
        cancelReason: 'mouse-buttons-zero',
      });
      if (this.pointers.size === 0) this.teardownWindowListeners();
      return;
    }

    // Detect chorded mouse button release where the tracked primary mask dropped while another stays held.
    tracked.buttons = e.buttons;

    // Read coalesced samples safely (requires SecureContext in Chrome 129+ / Safari 18.2+;
    // note iOS WebKit populates coalescedEvents only for touchIndex === 0).
    const samples = this.extractSamples(e, tracked, isRaw);
    if (samples.length === 0) {
      // Already delivered via pointerrawupdate with identical/newer timestamp.
      return;
    }

    const last = samples[samples.length - 1]!;
    tracked.clientX = last.clientX;
    tracked.clientY = last.clientY;
    tracked.pageX = last.pageX;
    tracked.pageY = last.pageY;
    tracked.pressure = last.pressure;
    tracked.width = last.width;
    tracked.height = last.height;
    tracked.lastTime = last.timeStamp;
    tracked.coordinatesSynthesized = false;

    const predicted = !isRaw && this.options.readPredicted
      ? this.extractPredicted(e, last.timeStamp)
      : [];

    this.emit({
      phase: 'move',
      changed: { ...tracked },
      active: this.pointers,
      samples,
      predicted,
      timeStamp: last.timeStamp,
      srcEvent: e,
      cancelReason: null,
    });
  }

  private handlePointerUp(e: PointerEvent): void {
    const tracked = this.pointers.get(e.pointerId);
    if (!tracked) return;

    // For chorded mouse clicks: if other allowed buttons remain depressed, stay active as 'move'.
    if (
      tracked.pointerType === 'mouse' &&
      (e.buttons & this.options.allowedMouseButtonsMask) !== 0
    ) {
      tracked.buttons = e.buttons;
      this.handlePointerMove(e, false);
      return;
    }

    const safeTime = Math.max(e.timeStamp, tracked.lastTime);
    tracked.clientX = e.clientX;
    tracked.clientY = e.clientY;
    tracked.pageX = e.pageX;
    tracked.pageY = e.pageY;
    tracked.pressure = 0;
    tracked.buttons = e.buttons;
    tracked.lastTime = safeTime;
    tracked.coordinatesSynthesized = false;

    this.releaseCaptureSafe(tracked);
    this.pointers.delete(e.pointerId);
    this.lastDeliveredRawTime.delete(e.pointerId);

    this.emit({
      phase: 'end',
      changed: { ...tracked },
      active: this.pointers,
      samples: [toSample(e, safeTime, false)],
      predicted: [],
      timeStamp: safeTime,
      srcEvent: e,
      cancelReason: null,
    });

    if (this.pointers.size === 0) {
      this.teardownWindowListeners();
    }
  }

  private handlePointerCancel(e: PointerEvent): void {
    const tracked = this.pointers.get(e.pointerId);
    if (!tracked) return;

    const safeTime = Math.max(e.timeStamp, tracked.lastTime);
    // Guard against zeroed (0, 0) pointercancel emitted by WebKit
    // (PointerCaptureController::cancelPointer) and Blink
    // (PointerEventFactory::CreatePointerCancelEvent).
    const isSuspiciousZero =
      e.clientX === 0 &&
      e.clientY === 0 &&
      (tracked.clientX !== 0 || tracked.clientY !== 0);

    if (!isSuspiciousZero) {
      tracked.clientX = e.clientX;
      tracked.clientY = e.clientY;
      tracked.pageX = e.pageX;
      tracked.pageY = e.pageY;
      tracked.coordinatesSynthesized = false;
    } else {
      tracked.coordinatesSynthesized = true;
    }

    tracked.pressure = 0;
    tracked.buttons = 0;
    tracked.lastTime = safeTime;

    this.releaseCaptureSafe(tracked);
    this.pointers.delete(e.pointerId);
    this.lastDeliveredRawTime.delete(e.pointerId);

    this.emit({
      phase: 'cancel',
      changed: { ...tracked },
      active: this.pointers,
      samples: [],
      predicted: [],
      timeStamp: safeTime,
      srcEvent: e,
      cancelReason: 'native',
    });

    if (this.pointers.size === 0) {
      this.teardownWindowListeners();
    }
  }

  private handleLostPointerCapture(e: PointerEvent): void {
    const tracked = this.pointers.get(e.pointerId);
    if (!tracked) return;
    tracked.captured = false;
    // If the target was detached from the DOM, purge ALL active pointers
    // (covers WebKit elementWasRemovedSlow() skipping pointers #2..N).
    if (!this.target.isConnected) {
      this.reset('detached-target', e);
    }
  }

  private extractSamples(
    e: PointerEvent,
    tracked: TrackedPointer,
    isRaw: boolean,
  ): PointerSample[] {
    const rawCutoff = this.lastDeliveredRawTime.get(tracked.pointerId) ?? -Infinity;
    let rawList: PointerEvent[];

    if (this.options.readCoalesced && typeof e.getCoalescedEvents === 'function') {
      const coalesced = e.getCoalescedEvents();
      rawList = coalesced.length > 0 ? coalesced : [e];
    } else {
      rawList = [e];
    }

    const out: PointerSample[] = [];
    let cursorTime = tracked.lastTime;
    for (const item of rawList) {
      // Skip pointermove samples already delivered by pointerrawupdate in this frame.
      if (!isRaw && item.timeStamp <= rawCutoff) {
        continue;
      }
      const sample = toSample(item, cursorTime, false);
      cursorTime = sample.timeStamp;
      out.push(sample);
    }

    if (isRaw && out.length > 0) {
      this.lastDeliveredRawTime.set(tracked.pointerId, out[out.length - 1]!.timeStamp);
    }
    return out;
  }

  private extractPredicted(e: PointerEvent, lastTime: number): PointerSample[] {
    // Firefox implements getPredictedEvents() as a no-op returning [] (Bug 1550461).
    if (typeof e.getPredictedEvents !== 'function') return [];
    const list = e.getPredictedEvents();
    if (list.length === 0) return [];
    const out: PointerSample[] = [];
    let cursor = lastTime;
    for (const item of list) {
      const sample = toSample(item, cursor, true);
      cursor = sample.timeStamp;
      out.push(sample);
    }
    return out;
  }

  private releaseCaptureSafe(ptr: TrackedPointer): void {
    if (!ptr.captured) return;
    ptr.captured = false;
    try {
      if (this.target.hasPointerCapture(ptr.pointerId)) {
        this.target.releasePointerCapture(ptr.pointerId);
      }
    } catch {
      // Already implicitly released by UA or target disconnected.
    }
  }

  // --- macOS Safari GestureEvent vs wheel+ctrlKey Trackpad Pinch Deduplicator ---

  private handleGestureStart(e: SafariGestureEvent): void {
    e.preventDefault();
    this.safariGestureActive = true;
    this.lastGestureScale = e.scale || 1;
    this.lastGestureRotation = e.rotation || 0;
    this.cancelPendingWheelPinch();

    this.onTrackpadPinch?.({
      phase: 'start',
      clientX: e.clientX,
      clientY: e.clientY,
      deltaScale: 1,
      scale: 1,
      deltaRotationDeg: 0,
      timeStamp: e.timeStamp,
      source: 'webkit-gesture',
      srcEvent: e,
    });
  }

  private handleGestureChange(e: SafariGestureEvent): void {
    e.preventDefault();
    if (!this.safariGestureActive) return;
    const scale = e.scale > 0 ? e.scale : this.lastGestureScale;
    const deltaScale = scale / this.lastGestureScale;
    const deltaRotationDeg = e.rotation - this.lastGestureRotation;
    this.lastGestureScale = scale;
    this.lastGestureRotation = e.rotation;

    this.onTrackpadPinch?.({
      phase: 'change',
      clientX: e.clientX,
      clientY: e.clientY,
      deltaScale,
      scale,
      deltaRotationDeg,
      timeStamp: e.timeStamp,
      source: 'webkit-gesture',
      srcEvent: e,
    });
  }

  private handleGestureEnd(e: SafariGestureEvent): void {
    e.preventDefault();
    if (!this.safariGestureActive) return;
    this.safariGestureActive = false;
    this.lastSafariGestureEndTime = e.timeStamp;

    this.onTrackpadPinch?.({
      phase: 'end',
      clientX: e.clientX,
      clientY: e.clientY,
      deltaScale: 1,
      scale: this.lastGestureScale,
      deltaRotationDeg: 0,
      timeStamp: e.timeStamp,
      source: 'webkit-gesture',
      srcEvent: e,
    });
  }

  private handleWheel(e: WheelEvent): void {
    if (!e.ctrlKey) return;
    // Always prevent native browser zoom on ctrl+wheel inside pinch-enabled surfaces.
    e.preventDefault();

    // Safari 15+ emits BOTH GestureEvent and ctrl+wheel for the same trackpad pinch
    // (WebKit Bug 225788). Suppress wheel while GestureEvent owns the stream (plus 50 ms tail).
    if (this.safariGestureActive || e.timeStamp - this.lastSafariGestureEndTime < 50) {
      return;
    }

    const dy = normalizeWheelDeltaY(e);
    const deltaScale = Math.exp(-dy / this.options.wheelPinchSensitivity);
    this.lastWheelPinchCoords = { x: e.clientX, y: e.clientY };

    if (!this.wheelPinchActive) {
      this.wheelPinchActive = true;
      this.wheelPinchScale = 1;
      this.onTrackpadPinch?.({
        phase: 'start',
        clientX: e.clientX,
        clientY: e.clientY,
        deltaScale: 1,
        scale: 1,
        deltaRotationDeg: 0,
        timeStamp: e.timeStamp,
        source: 'wheel-ctrl',
        srcEvent: e,
      });
    }

    this.wheelPinchScale *= deltaScale;
    this.onTrackpadPinch?.({
      phase: 'change',
      clientX: e.clientX,
      clientY: e.clientY,
      deltaScale,
      scale: this.wheelPinchScale,
      deltaRotationDeg: 0,
      timeStamp: e.timeStamp,
      source: 'wheel-ctrl',
      srcEvent: e,
    });

    this.clearWheelPinchTimer();
    this.wheelPinchTimer = setTimeout(() => {
      if (!this.wheelPinchActive) return;
      this.wheelPinchActive = false;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.onTrackpadPinch?.({
        phase: 'end',
        clientX: this.lastWheelPinchCoords.x,
        clientY: this.lastWheelPinchCoords.y,
        deltaScale: 1,
        scale: this.wheelPinchScale,
        deltaRotationDeg: 0,
        timeStamp: now,
        source: 'wheel-ctrl',
        srcEvent: e,
      });
      this.wheelPinchScale = 1;
    }, this.options.wheelPinchEndDelayMs);
  }

  private cancelPendingWheelPinch(): void {
    this.clearWheelPinchTimer();
    this.wheelPinchActive = false;
    this.wheelPinchScale = 1;
  }

  private clearWheelPinchTimer(): void {
    if (this.wheelPinchTimer !== null) {
      clearTimeout(this.wheelPinchTimer);
      this.wheelPinchTimer = null;
    }
  }

  private emit(event: SessionEvent): void {
    this.onPointer?.(event);
  }
}
```

---

## 24.2 Anchor-Stable N-Finger Geometry & 2D Procrustes Transform Engine

Naive multi-touch handlers suffer three classic defects (§8):
1. **Finger-lift teleportation:** Computing `delta = centroid - initialCentroid` causes a violent jump the instant a second finger lands or lifts, because the arithmetic mean shifts by $\frac{1}{2}(\mathbf{p}_2 - \mathbf{p}_1)$.
2. **IEEE-754 incremental drift:** Accumulating `totalDelta += (centroid - prevCentroid)` and `totalScale *= (span / prevSpan)` on every frame accumulates rounding error across long sessions and breaks invertibility.
3. **Branch-cut spin glitches:** Raw `atan2` wraps discontinuously across $\pm \pi$, flipping a $+2^\circ$ wrist turn into a $-358^\circ$ spin.

### Mathematical Formulation

- **Rebase-on-Count-Change Anchor:** Keep a frozen `(baseDeltaX, baseDeltaY)` and `anchor = centroid` updated **only** when the active `pointerId` set changes (add or remove). Between topology changes, compute:
  $$\Delta\mathbf{x} = \Delta\mathbf{x}_{\text{base}} + (\mathbf{c}_t - \mathbf{a}), \qquad s = s_{\text{base}} \cdot \frac{S_t}{S_{\text{anchor}}}$$
  This yields **exact zero jump** on add/remove and **zero per-frame accumulation drift** while the finger set is constant.
- **Isotropic RMS Span ($S_{\text{RMS}}$):** For $N \ge 2$ contacts with centroid $\mathbf{c}$,
  $$S_{\text{RMS}} = \sqrt{\frac{1}{N} \sum_{i=1}^{N} \|\mathbf{p}_i - \mathbf{c}\|^2}$$
  For $N = 2$, $S_{\text{RMS}} = \frac{1}{2}\|\mathbf{p}_2 - \mathbf{p}_1\|$ (half the Euclidean distance), so its ratio $S_t / S_0$ equals the exact 2-finger Euclidean ratio while generalizing smoothly to $N = 3, 4, 5+$ fingers without ordering sensitivity. Guard against degenerate pinches when $2 S_{\text{RMS}} < S_{\min}$ (e.g., `minSpan = 16 px` — below typical capacitive merge threshold, §18).
- **Closed-Form $O(N)$ 2D Kabsch / Procrustes Similarity Transform:** Given matched anchor points $\{\mathbf{u}_i\}_{i=1}^N$ and current points $\{\mathbf{v}_i\}_{i=1}^N$ with centroids $\bar{\mathbf{u}}, \bar{\mathbf{v}}$ and centered vectors $\tilde{\mathbf{u}}_i = \mathbf{u}_i - \bar{\mathbf{u}}$, $\tilde{\mathbf{v}}_i = \mathbf{v}_i - \bar{\mathbf{v}}$, minimizing $\sum_i \| s \mathbf{R}(\theta)\tilde{\mathbf{u}}_i - \tilde{\mathbf{v}}_i \|^2$ gives:
  $$D = \sum_{i=1}^{N} (\tilde{u}_{ix}^2 + \tilde{u}_{iy}^2), \qquad a = \frac{1}{D}\sum_{i=1}^{N}(\tilde{u}_{ix}\tilde{v}_{ix} + \tilde{u}_{iy}\tilde{v}_{iy}), \qquad b = \frac{1}{D}\sum_{i=1}^{N}(\tilde{u}_{ix}\tilde{v}_{iy} - \tilde{u}_{iy}\tilde{v}_{ix})$$
  $$s = \sqrt{a^2 + b^2}, \qquad \theta = \operatorname{atan2}(b, a), \qquad \mathbf{t} = \bar{\mathbf{v}} - s\,\mathbf{R}(\theta)\,\bar{\mathbf{u}}$$
  No matrix inversion, no SVD, strictly $O(N)$ per frame!
- **Focal-Point Invariant Camera Update (with Pre-Clamped Zoom):** To map world point $\mathbf{w}$ to screen $\mathbf{p} = s\,\mathbf{R}(\phi)\mathbf{w} + \mathbf{T}$, first clamp the target scale $s' = \operatorname{clamp}(s \cdot \Delta s, s_{\min}, s_{\max})$, compute the **effective** scale factor $k = s' / s$, rotate and scale the offset from the previous focal point $\mathbf{f}_{\text{prev}}$, and place it under the new focal point $\mathbf{f}_{\text{curr}}$:
  $$\mathbf{T}' = \mathbf{f}_{\text{curr}} - k\,\mathbf{R}(\Delta\theta)(\mathbf{f}_{\text{prev}} - \mathbf{T})$$
  Pre-clamping $k$ guarantees that when the user tries to zoom past `maxScale`, the map or canvas does **not** drift sideways off their fingers!

### Complete Standalone TypeScript Implementation (`multitouch_geometry.ts`)

```ts
export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface PointerPosition {
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
}

/** Closed-form 2D similarity transform: p' = scale * R(rotationRad) * p + (tx, ty). */
export interface SimilarityTransform {
  readonly tx: number;
  readonly ty: number;
  readonly scale: number;
  readonly rotationRad: number;
  /** True if anchor point cloud variance fell below minSpan threshold (pure translation). */
  readonly degenerate: boolean;
}

/** 2D viewport camera mapping world -> screen: screen = scale * R(rotationRad) * world + (tx, ty). */
export interface Camera2D {
  readonly tx: number;
  readonly ty: number;
  readonly scale: number;
  readonly rotationRad: number;
}

export interface MultiTouchFrame {
  readonly count: number;
  /** True on frames where the active pointerId set changed (rebase occurred). */
  readonly topologyChanged: boolean;
  readonly centroidX: number;
  readonly centroidY: number;
  /** Frame-over-frame translation step (0 on pure rebase frames). */
  readonly stepX: number;
  readonly stepY: number;
  /** Cumulative anchor-stable translation across the entire session. */
  readonly deltaX: number;
  readonly deltaY: number;
  /** Euclidean distance equivalent: 2 * S_RMS (equals |p2 - p1| for N = 2). */
  readonly span: number;
  /** Isotropic root-mean-square radius S_RMS. */
  readonly rmsSpan: number;
  /** Cumulative anchor-stable scale factor (1.0 at start). */
  readonly scale: number;
  /** Frame-over-frame multiplicative scale step (1.0 when count < 2 or degenerate). */
  readonly stepScale: number;
  /** Cumulative unwrapped rotation in radians (no +/-pi discontinuity). */
  readonly rotationRad: number;
  /** Frame-over-frame shortest-arc rotation step in radians. */
  readonly stepRotationRad: number;
  /** Exact 2D Procrustes transform mapping current-topology anchor set to current points. */
  readonly segmentTransform: SimilarityTransform;
}

/** Wrap an arbitrary radian delta to the shortest signed angle in (-pi, pi]. */
export function shortestAngleDelta(deltaRad: number): number {
  let d = (deltaRad + Math.PI) % (2 * Math.PI);
  if (d <= 0) d += 2 * Math.PI;
  return d - Math.PI;
}

/** Unwrap a new wrapped angle measurement against a continuous previous angle. */
export function unwrapAngle(prevContinuousRad: number, nextWrappedRad: number): number {
  return prevContinuousRad + shortestAngleDelta(nextWrappedRad - prevContinuousRad);
}

/**
 * Compute closed-form O(N) 2D Kabsch / Procrustes similarity transform aligning
 * matched point arrays `from` -> `to`.
 */
export function computeProcrustes2D(
  from: readonly Point2D[],
  to: readonly Point2D[],
  minSpanPx = 16,
): SimilarityTransform {
  const n = Math.min(from.length, to.length);
  if (n === 0) {
    return { tx: 0, ty: 0, scale: 1, rotationRad: 0, degenerate: true };
  }

  let uxMean = 0;
  let uyMean = 0;
  let vxMean = 0;
  let vyMean = 0;
  for (let i = 0; i < n; i++) {
    uxMean += from[i]!.x;
    uyMean += from[i]!.y;
    vxMean += to[i]!.x;
    vyMean += to[i]!.y;
  }
  const invN = 1 / n;
  uxMean *= invN;
  uyMean *= invN;
  vxMean *= invN;
  vyMean *= invN;

  if (n === 1) {
    return {
      tx: vxMean - uxMean,
      ty: vyMean - uyMean,
      scale: 1,
      rotationRad: 0,
      degenerate: true,
    };
  }

  let denom = 0;
  let dot = 0;
  let cross = 0;
  for (let i = 0; i < n; i++) {
    const ux = from[i]!.x - uxMean;
    const uy = from[i]!.y - uyMean;
    const vx = to[i]!.x - vxMean;
    const vy = to[i]!.y - vyMean;
    denom += ux * ux + uy * uy;
    dot += ux * vx + uy * vy;
    cross += ux * vy - uy * vx;
  }

  // Equivalent 2 * S_RMS threshold: denom = N * S_RMS^2 = N * (span / 2)^2.
  const minDenom = n * (minSpanPx * 0.5) * (minSpanPx * 0.5);
  if (denom < minDenom) {
    return {
      tx: vxMean - uxMean,
      ty: vyMean - uyMean,
      scale: 1,
      rotationRad: 0,
      degenerate: true,
    };
  }

  const a = dot / denom;
  const b = cross / denom;
  const scale = Math.hypot(a, b);
  if (scale < 1e-6) {
    return {
      tx: vxMean - uxMean,
      ty: vyMean - uyMean,
      scale: 1,
      rotationRad: 0,
      degenerate: true,
    };
  }

  const rotationRad = Math.atan2(b, a);
  const tx = vxMean - (a * uxMean - b * uyMean);
  const ty = vyMean - (b * uxMean + a * uyMean);

  return { tx, ty, scale, rotationRad, degenerate: false };
}

/**
 * Update a 2D camera around a moving focal point while keeping the world point
 * under `prevFocal` pinned beneath `currFocal`, even when zoom clamps against bounds.
 */
export function applyCameraTransform(
  camera: Camera2D,
  prevFocal: Point2D,
  currFocal: Point2D,
  deltaScale: number,
  deltaRotationRad: number,
  minScale = 0.1,
  maxScale = 16,
): Camera2D {
  const safeDelta = Number.isFinite(deltaScale) && deltaScale > 0 ? deltaScale : 1;
  const clampedScale = Math.min(maxScale, Math.max(minScale, camera.scale * safeDelta));
  // CRITICAL: derive effective factor AFTER clamping so panning never drifts at zoom limits.
  const k = clampedScale / camera.scale;
  const cos = Math.cos(deltaRotationRad);
  const sin = Math.sin(deltaRotationRad);

  const rx = prevFocal.x - camera.tx;
  const ry = prevFocal.y - camera.ty;

  const tx = currFocal.x - k * (cos * rx - sin * ry);
  const ty = currFocal.y - k * (sin * rx + cos * ry);

  return {
    tx,
    ty,
    scale: clampedScale,
    rotationRad: camera.rotationRad + deltaRotationRad,
  };
}

/**
 * Stateful N-finger anchor-stable geometry tracker. Rebase triggers strictly on
 * pointerId set changes, eliminating finger-lift jumps and floating-point drift.
 */
export class MultiTouchGeometry {
  private readonly minSpanPx: number;
  private readonly anchorIds: number[] = [];
  private readonly anchorPoints: Point2D[] = [];

  private anchorCentroidX = 0;
  private anchorCentroidY = 0;
  private anchorRmsSpan = 0;

  private baseDeltaX = 0;
  private baseDeltaY = 0;
  private baseScale = 1;
  private baseRotationRad = 0;

  private prevDeltaX = 0;
  private prevDeltaY = 0;
  private prevScale = 1;
  private prevSegmentRotRad = 0;
  private prevRotationRad = 0;

  constructor(minSpanPx = 16) {
    this.minSpanPx = minSpanPx;
  }

  reset(): void {
    this.anchorIds.length = 0;
    this.anchorPoints.length = 0;
    this.anchorCentroidX = 0;
    this.anchorCentroidY = 0;
    this.anchorRmsSpan = 0;
    this.baseDeltaX = 0;
    this.baseDeltaY = 0;
    this.baseScale = 1;
    this.baseRotationRad = 0;
    this.prevDeltaX = 0;
    this.prevDeltaY = 0;
    this.prevScale = 1;
    this.prevSegmentRotRad = 0;
    this.prevRotationRad = 0;
  }

  update(pointers: Iterable<PointerPosition>): MultiTouchFrame {
    const list: PointerPosition[] = [];
    for (const p of pointers) list.push(p);
    const n = list.length;

    if (n === 0) {
      const frame: MultiTouchFrame = {
        count: 0,
        topologyChanged: this.anchorIds.length > 0,
        centroidX: 0,
        centroidY: 0,
        stepX: 0,
        stepY: 0,
        deltaX: this.prevDeltaX,
        deltaY: this.prevDeltaY,
        span: 0,
        rmsSpan: 0,
        scale: this.prevScale,
        stepScale: 1,
        rotationRad: this.prevRotationRad,
        stepRotationRad: 0,
        segmentTransform: { tx: 0, ty: 0, scale: 1, rotationRad: 0, degenerate: true },
      };
      this.anchorIds.length = 0;
      this.anchorPoints.length = 0;
      return frame;
    }

    // Sort by pointerId for deterministic correspondence across iterations.
    list.sort((a, b) => a.pointerId - b.pointerId);

    const topologyChanged = this.hasTopologyChanged(list);
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < n; i++) {
      cx += list[i]!.clientX;
      cy += list[i]!.clientY;
    }
    cx /= n;
    cy /= n;

    let sumSq = 0;
    for (let i = 0; i < n; i++) {
      const dx = list[i]!.clientX - cx;
      const dy = list[i]!.clientY - cy;
      sumSq += dx * dx + dy * dy;
    }
    const rmsSpan = Math.sqrt(sumSq / n);
    const span = 2 * rmsSpan;

    if (topologyChanged) {
      // Freeze accumulated totals and re-anchor to the new finger constellation.
      this.baseDeltaX = this.prevDeltaX;
      this.baseDeltaY = this.prevDeltaY;
      this.baseScale = this.prevScale;
      this.baseRotationRad = this.prevRotationRad;
      this.prevSegmentRotRad = 0;

      this.anchorIds.length = 0;
      this.anchorPoints.length = 0;
      for (let i = 0; i < n; i++) {
        this.anchorIds.push(list[i]!.pointerId);
        this.anchorPoints.push({ x: list[i]!.clientX, y: list[i]!.clientY });
      }
      this.anchorCentroidX = cx;
      this.anchorCentroidY = cy;
      this.anchorRmsSpan = rmsSpan;

      return {
        count: n,
        topologyChanged: true,
        centroidX: cx,
        centroidY: cy,
        stepX: 0,
        stepY: 0,
        deltaX: this.baseDeltaX,
        deltaY: this.baseDeltaY,
        span,
        rmsSpan,
        scale: this.baseScale,
        stepScale: 1,
        rotationRad: this.baseRotationRad,
        stepRotationRad: 0,
        segmentTransform: { tx: 0, ty: 0, scale: 1, rotationRad: 0, degenerate: n < 2 },
      };
    }

    const currPoints: Point2D[] = new Array(n);
    for (let i = 0; i < n; i++) {
      currPoints[i] = { x: list[i]!.clientX, y: list[i]!.clientY };
    }

    const deltaX = this.baseDeltaX + (cx - this.anchorCentroidX);
    const deltaY = this.baseDeltaY + (cy - this.anchorCentroidY);
    const stepX = deltaX - this.prevDeltaX;
    const stepY = deltaY - this.prevDeltaY;

    const segmentTransform = computeProcrustes2D(this.anchorPoints, currPoints, this.minSpanPx);

    let scale = this.prevScale;
    let stepScale = 1;
    let rotationRad = this.prevRotationRad;
    let stepRotationRad = 0;

    // Use isotropic S_RMS ratio when anchor span is well-conditioned; unwrap Procrustes rotation.
    if (n >= 2 && 2 * this.anchorRmsSpan >= this.minSpanPx && span >= this.minSpanPx) {
      scale = this.baseScale * (rmsSpan / this.anchorRmsSpan);
      stepScale = this.prevScale > 0 ? scale / this.prevScale : 1;
    }

    if (n >= 2 && !segmentTransform.degenerate) {
      const unwrappedSeg = unwrapAngle(this.prevSegmentRotRad, segmentTransform.rotationRad);
      stepRotationRad = unwrappedSeg - this.prevSegmentRotRad;
      this.prevSegmentRotRad = unwrappedSeg;
      rotationRad = this.baseRotationRad + unwrappedSeg;
    }

    this.prevDeltaX = deltaX;
    this.prevDeltaY = deltaY;
    this.prevScale = scale;
    this.prevRotationRad = rotationRad;

    return {
      count: n,
      topologyChanged: false,
      centroidX: cx,
      centroidY: cy,
      stepX,
      stepY,
      deltaX,
      deltaY,
      span,
      rmsSpan,
      scale,
      stepScale,
      rotationRad,
      stepRotationRad,
      segmentTransform,
    };
  }

  private hasTopologyChanged(sorted: readonly PointerPosition[]): boolean {
    if (sorted.length !== this.anchorIds.length) return true;
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i]!.pointerId !== this.anchorIds[i]) return true;
    }
    return false;
  }
}
```

---

## 24.3 Multi-Strategy Velocity Tracker (`LSQ1`, `WLSQ1`, `LSQ2`, `LSQ2_RESTRICTED`, `IMPULSE`)

Raw finite differences `(x_n - x_{n-1}) / dt` amplify capacitive coordinate quantization and frame-jitter spikes by $1/\Delta t$ (§8.4.2). Production platforms instead regress or integrate across a bounded **`100 ms` lookback horizon**, discard stale history after **`40 ms` of inactivity** (`ASSUME_POINTER_STOPPED_TIME`), replace duplicate timestamps, and **exclude the terminal `pointerup` / `ACTION_UP` coordinate shift** (capacitive finger-pad peel-off regularly kicks the centroid backward by 1–4 px on release, §2, §18).

### Strategy Comparison

| Strategy | Model | Reactivity vs. Noise | Classic Failure Mode Guarded | Reference Origin |
| :--- | :--- | :--- | :--- | :--- |
| **`lsq1`** | Unweighted degree-1 OLS line | Very smooth, lags sharp flicks | Rejects quantization jitter on noisy hardware | Linear baseline (§8) |
| **`wlsq1`** | Weighted degree-1 OLS ($w_i = (1 - \text{age}/H)^2$) | Smooth with low lag on recent acceleration | Down-weights stale reversal at start of window | Recency-weighted linear (§8) |
| **`lsq2`** | Unweighted degree-2 OLS parabola evaluated at $t_{\text{latest}}$ | Accurate on accelerating flicks (zero bias for constant acceleration) | **Can invert sign** when user rapidly stops/slows before release | AOSP `VelocityTracker` legacy default (§2) |
| **`lsq2-restricted`** | `lsq2` + sign check `v * d < 0 ? 0 : v` | Same accuracy as `lsq2` without backward launch | Prevents wrong-way fling after hard deceleration | Chromium Aura `VelocityTracker` (§2, §10) |
| **`impulse`** | Unit-mass signed kinetic energy $W = \frac{1}{2}\operatorname{sgn}(v)v^2$ | Snappy, immune to polynomial Runge overshoot; tracks rapid flick reversals cleanly | Halves first step (`if (i === 0) work *= 0.5`) to recover exact $v$ on constant speed | AOSP Android 14+ default scroll strategy (§2) |

### Complete Zero-Allocation Implementation (`velocity_tracker.ts`)

```ts
export type VelocityStrategy =
  | 'lsq1'
  | 'wlsq1'
  | 'lsq2'
  | 'lsq2-restricted'
  | 'impulse';

export interface VelocityTrackerOptions {
  /** Ring-buffer capacity (power of 2 preferred; default: 32, exceeding AOSP HISTORY_SIZE = 20). */
  readonly capacity?: number;
  /** Maximum lookback window in milliseconds (default: 100 ms — AOSP HORIZON). */
  readonly horizonMs?: number;
  /** Gap (ms) after which prior history resets (default: 40 ms — ASSUME_POINTER_STOPPED_TIME). */
  readonly assumeStoppedMs?: number;
  /** Default regression/integration strategy (default: 'lsq2-restricted'). */
  readonly strategy?: VelocityStrategy;
  /** Minimum timestamp span (ms) before emitting non-zero velocity (default: 1 ms). */
  readonly minDurationMs?: number;
}

export interface Velocity2D {
  /** Velocity in CSS pixels per millisecond (px/ms). */
  readonly vx: number;
  /** Velocity in CSS pixels per millisecond (px/ms). */
  readonly vy: number;
  /** Speed magnitude in px/ms. */
  readonly speed: number;
}

/** Convert px/ms -> px/s. */
export function pxPerMsToPxPerSec(vPxPerMs: number): number {
  return vPxPerMs * 1000;
}

/** Convert px/s -> px/ms. */
export function pxPerSecToPxPerMs(vPxPerSec: number): number {
  return vPxPerSec * 0.001;
}

/** Clamp a 2D velocity vector (in px/s) to [minFling, maxFling] preserving direction. */
export function clampVelocity2D(
  vxPxPerSec: number,
  vyPxPerSec: number,
  minSpeedPxPerSec = 50,
  maxSpeedPxPerSec = 8000,
): { readonly vx: number; readonly vy: number; readonly speed: number } {
  const speed = Math.hypot(vxPxPerSec, vyPxPerSec);
  if (speed < minSpeedPxPerSec || !Number.isFinite(speed)) {
    return { vx: 0, vy: 0, speed: 0 };
  }
  if (speed > maxSpeedPxPerSec) {
    const scale = maxSpeedPxPerSec / speed;
    return { vx: vxPxPerSec * scale, vy: vyPxPerSec * scale, speed: maxSpeedPxPerSec };
  }
  return { vx: vxPxPerSec, vy: vyPxPerSec, speed };
}

function kineticEnergyToVelocity(work: number): number {
  return (work < 0 ? -1 : 1) * Math.sqrt(Math.abs(work)) * Math.SQRT2;
}

/**
 * Zero-allocation 1D velocity estimator backed by typed Float64Array ring buffers.
 * All returned velocities are in `units / ms` (use `pxPerMsToPxPerSec` for `px/s`).
 */
export class VelocityTracker1D {
  private readonly capacity: number;
  private readonly horizonMs: number;
  private readonly assumeStoppedMs: number;
  private readonly defaultStrategy: VelocityStrategy;
  private readonly minDurationMs: number;

  private readonly times: Float64Array;
  private readonly values: Float64Array;
  // Scratch slices reused per getVelocity() call — zero GC allocations on hot paths.
  private readonly winTimes: Float64Array;
  private readonly winValues: Float64Array;

  private head = 0; // Index of the most recently written sample.
  private count = 0;

  constructor(options: VelocityTrackerOptions = {}) {
    this.capacity = Math.max(4, options.capacity ?? 32);
    this.horizonMs = options.horizonMs ?? 100;
    this.assumeStoppedMs = options.assumeStoppedMs ?? 40;
    this.defaultStrategy = options.strategy ?? 'lsq2-restricted';
    this.minDurationMs = options.minDurationMs ?? 1;

    this.times = new Float64Array(this.capacity);
    this.values = new Float64Array(this.capacity);
    this.winTimes = new Float64Array(this.capacity);
    this.winValues = new Float64Array(this.capacity);
  }

  /** Clear all stored samples. */
  clear(): void {
    this.head = 0;
    this.count = 0;
  }

  /**
   * Append a position sample at timestamp `timeMs`.
   * Set `isLiftEvent = true` on `pointerup` to apply the AOSP lift-off peel filter:
   * it updates staleness checks without injecting the noisy release coordinate shift.
   */
  addSample(timeMs: number, value: number, isLiftEvent = false): void {
    if (!Number.isFinite(timeMs) || !Number.isFinite(value)) return;

    if (this.count > 0) {
      const prevTime = this.times[this.head]!;
      const dt = timeMs - prevTime;

      // Ignore wildly out-of-order timestamps; replace exact duplicate timestamps in place.
      if (dt < 0) return;
      if (dt >= this.assumeStoppedMs) {
        // Finger paused >= 40 ms: reset history so pre-pause swipe cannot bleed into flick.
        this.clear();
        if (isLiftEvent) return;
      } else if (isLiftEvent) {
        // Skip ACTION_UP / pointerup coordinate shift (peel-off artifact, §2 & §18).
        return;
      } else if (dt === 0) {
        this.values[this.head] = value;
        return;
      }
    } else if (isLiftEvent) {
      return;
    }

    if (this.count === 0) {
      this.head = 0;
      this.count = 1;
    } else {
      this.head = (this.head + 1) % this.capacity;
      if (this.count < this.capacity) {
        this.count++;
      }
    }

    this.times[this.head] = timeMs;
    this.values[this.head] = value;
  }

  /**
   * Estimate instantaneous velocity (units/ms) at `nowMs` (defaults to newest sample time).
   * Returns 0 if the pointer has been stationary for >= `assumeStoppedMs` or fewer than 2 samples exist.
   */
  getVelocity(
    strategy: VelocityStrategy = this.defaultStrategy,
    nowMs?: number,
  ): number {
    if (this.count < 2) return 0;

    const latestTime = this.times[this.head]!;
    if (nowMs !== undefined && nowMs - latestTime >= this.assumeStoppedMs) {
      return 0;
    }

    // Collect valid contiguous samples within `horizonMs`, stopping at any >= assumeStoppedMs gap.
    let m = 0;
    let prevT = latestTime;
    const minAllowedTime = latestTime - this.horizonMs;

    for (let offset = 0; offset < this.count; offset++) {
      const idx = (this.head - offset + this.capacity) % this.capacity;
      const t = this.times[idx]!;
      if (t < minAllowedTime) break;
      if (offset > 0 && prevT - t >= this.assumeStoppedMs) break;
      this.winTimes[m] = t;
      this.winValues[m] = this.values[idx]!;
      prevT = t;
      m++;
    }

    if (m < 2) return 0;
    const spanMs = this.winTimes[0]! - this.winTimes[m - 1]!;
    if (spanMs < this.minDurationMs) return 0;

    // Note: winTimes[0] is NEWEST, winTimes[m - 1] is OLDEST.
    switch (strategy) {
      case 'lsq1':
        return this.solveLinear(m, false);
      case 'wlsq1':
        return this.solveLinear(m, true);
      case 'lsq2':
        return this.solveQuadratic(m);
      case 'lsq2-restricted': {
        const v = this.solveQuadratic(m);
        const displacement = this.winValues[0]! - this.winValues[m - 1]!;
        return v * displacement < 0 ? 0 : v;
      }
      case 'impulse':
        return this.solveImpulse(m);
    }
  }

  /** Convenience getter returning velocity in `units / s`. */
  getVelocityPerSec(strategy?: VelocityStrategy, nowMs?: number): number {
    return pxPerMsToPxPerSec(this.getVelocity(strategy, nowMs));
  }

  /** Degree-1 least squares (unweighted `lsq1` or quadratic recency-weighted `wlsq1`). */
  private solveLinear(m: number, weighted: boolean): number {
    const t0 = this.winTimes[0]!;
    const y0 = this.winValues[0]!;
    const invH = 1 / this.horizonMs;

    let sw = 0;
    let st = 0;
    let stt = 0;
    let sy = 0;
    let sty = 0;

    for (let i = 0; i < m; i++) {
      const age = t0 - this.winTimes[i]!; // >= 0
      const u = -age * invH;              // [-1, 0] dimensionless for conditioning
      const dy = this.winValues[i]! - y0;
      const w = weighted ? (1 - age * invH) * (1 - age * invH) : 1;
      const effW = w > 1e-4 ? w : 1e-4;
      sw += effW;
      st += effW * u;
      stt += effW * u * u;
      sy += effW * dy;
      sty += effW * u * dy;
    }

    const denom = sw * stt - st * st;
    if (Math.abs(denom) < 1e-12) return 0;
    const slopePerHorizon = (sw * sty - st * sy) / denom;
    return slopePerHorizon * invH;
  }

  /**
   * Degree-2 ordinary least squares (centered 7-sum fast path, dimensionless u in [-1, 0]).
   * Fits p(u) = c0 + c1*u + c2*u^2 around latest sample (u = 0), returning p'(0) = c1 / horizonMs.
   * Falls back to 2-point / linear slope when m < 3 or the Gram matrix is ill-conditioned.
   */
  private solveQuadratic(m: number): number {
    if (m < 3) {
      const dt = this.winTimes[0]! - this.winTimes[m - 1]!;
      return dt > 0 ? (this.winValues[0]! - this.winValues[m - 1]!) / dt : 0;
    }

    const t0 = this.winTimes[0]!;
    const y0 = this.winValues[0]!;
    const invH = 1 / this.horizonMs;

    const s0 = m;
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    let s4 = 0;
    let ySum0 = 0;
    let ySum1 = 0;
    let ySum2 = 0;

    for (let i = 0; i < m; i++) {
      const u = (this.winTimes[i]! - t0) * invH; // [-1, 0]
      const u2 = u * u;
      const dy = this.winValues[i]! - y0;
      s1 += u;
      s2 += u2;
      s3 += u2 * u;
      s4 += u2 * u2;
      ySum0 += dy;
      ySum1 += u * dy;
      ySum2 += u2 * dy;
    }

    const minor0 = s2 * s4 - s3 * s3;
    const minor1 = s1 * s4 - s2 * s3;
    const minor2 = s1 * s3 - s2 * s2;
    const det = s0 * minor0 - s1 * minor1 + s2 * minor2;

    if (Math.abs(det) < 1e-10) {
      return this.solveLinear(m, false);
    }

    // Cramer's rule for c1 (middle column replaced by [ySum0, ySum1, ySum2]^T).
    const numC1 =
      s0 * (ySum1 * s4 - s3 * ySum2) -
      ySum0 * minor1 +
      s2 * (s1 * ySum2 - ySum1 * s2);

    return (numC1 / det) * invH;
  }

  /**
   * AOSP ImpulseVelocityTrackerStrategy: accumulates signed kinetic energy (unit mass)
   * chronologically from oldest sample (m - 1) to newest sample (0).
   */
  private solveImpulse(m: number): number {
    let work = 0;
    let stepIndex = 0;

    for (let k = m - 1; k > 0; k--) {
      const tCurr = this.winTimes[k]!;
      const tNext = this.winTimes[k - 1]!;
      const dt = tNext - tCurr;
      if (dt <= 0) continue;

      const vPrev = kineticEnergyToVelocity(work);
      const vCurr = (this.winValues[k - 1]! - this.winValues[k]!) / dt;
      work += (vCurr - vPrev) * Math.abs(vCurr);
      if (stepIndex === 0) {
        // Halve initial impulse so constant velocity v yields W = 0.5 * v^2 -> v(W) = v.
        work *= 0.5;
      }
      stepIndex++;
    }

    return kineticEnergyToVelocity(work);
  }
}

/** Paired planar (X, Y) velocity tracker delegating to independent 1D estimators. */
export class VelocityTracker2D {
  private readonly x: VelocityTracker1D;
  private readonly y: VelocityTracker1D;

  constructor(options: VelocityTrackerOptions = {}) {
    this.x = new VelocityTracker1D(options);
    this.y = new VelocityTracker1D(options);
  }

  clear(): void {
    this.x.clear();
    this.y.clear();
  }

  addSample(timeMs: number, clientX: number, clientY: number, isLiftEvent = false): void {
    this.x.addSample(timeMs, clientX, isLiftEvent);
    this.y.addSample(timeMs, clientY, isLiftEvent);
  }

  getVelocity(strategy?: VelocityStrategy, nowMs?: number): Velocity2D {
    const vx = this.x.getVelocity(strategy, nowMs);
    const vy = this.y.getVelocity(strategy, nowMs);
    return { vx, vy, speed: Math.hypot(vx, vy) };
  }

  getVelocityPerSec(strategy?: VelocityStrategy, nowMs?: number): Velocity2D {
    const vx = this.x.getVelocityPerSec(strategy, nowMs);
    const vy = this.y.getVelocityPerSec(strategy, nowMs);
    return { vx, vy, speed: Math.hypot(vx, vy) };
  }
}
```

---

## 24.4 Signal Smoothing & Physics Primitives

Direct-manipulation UIs require four core mathematical primitives (§8, §16):
1. **1€ (One Euro) Adaptive Low-Pass Filter** (Casiez, Roussel & Vogel, CHI 2012): Strong smoothing when stationary (eliminating jitter), raising cutoff frequency $f_c = f_{c,\min} + \beta \|\dot{\hat{\mathbf{x}}}\|$ linearly with speed so fast strokes incur minimal lag. In 2D, coupling $f_c$ to the **Euclidean speed magnitude** prevents diagonal strokes from warping toward the slower axis!
2. **Exponential Decay Projection** (iOS `UIScrollView`): Given per-millisecond deceleration rate $r \in (0, 1)$ (`0.998` normal, `0.99` fast), continuous decay constant $\lambda = -\ln(r)$ ($\text{ms}^{-1}$), and initial velocity $v_0$ in **px/s**:
   - Continuous analytical landing point: $x_\infty = x_0 + \dfrac{v_0}{-1000\,\ln(r)}$
   - Discrete 1 ms geometric-series form (Apple WWDC 2018 *Designing Fluid Interfaces*): $x_\infty = x_0 + \dfrac{v_0}{1000}\cdot\dfrac{r}{1 - r}$ (differs by $\approx 0.1\%$ at $r = 0.998$ and $\approx 0.5\%$ at $r = 0.99$).
3. **iOS Hyperbolic Rubber-Band & Exact Inverse**: With resistance coefficient $c = 0.55$ and container dimension $d > 0$:
   $$b(x) = \operatorname{sgn}(x)\,\frac{c\,d\,|x|}{d + c\,|x|}, \qquad x(b) = \operatorname{sgn}(b)\,\frac{|b|\,d}{c\,(d - |b|)}$$
   The **exact inverse** is essential when a user grabs a sheet or scroll container **mid-overscroll**: converting current visual offset $b$ back to virtual drag distance $x(b)$ guarantees **zero snap/jump** on re-grab!
4. **Analytical Damped Harmonic Oscillator `Spring`**: Exact closed-form evaluation across **underdamped** ($0 \le \zeta < 1$), **critically damped** ($|\zeta - 1| < 10^{-6}$), and **overdamped** ($\zeta > 1$) regimes—immune to Euler/Verlet frame-rate instability—parameterized with the corrected **WWDC 2023 SwiftUI `Spring(duration:bounce:)`** $C^1$-continuous mapping ($m = 1$, $k = (2\pi/D)^2$):
   $$\zeta(b) = \begin{cases} 1 - b, & b \in [0,\; 1] \\ \dfrac{1}{1 + b}, & b \in (-1,\; 0) \end{cases}, \qquad c = \frac{4\pi\,\zeta(b)}{D}$$

### Complete Standalone TypeScript Implementation (`physics_and_filters.ts`)

```ts
// ============================================================================
// 1. One Euro Adaptive Low-Pass Filter (1D & Vector-Speed-Coupled 2D)
// ============================================================================

export interface OneEuroOptions {
  /** Minimum cutoff frequency in Hz (lower = smoother at rest; typical: 1.0–2.0 Hz). */
  readonly minCutoff?: number;
  /** Speed coefficient beta (higher = less lag at high speed; typical: 0.005–0.05). */
  readonly beta?: number;
  /** Derivative low-pass cutoff frequency in Hz (typical: 1.0 Hz). */
  readonly dCutoff?: number;
}

function smoothingFactor(dtSec: number, cutoffHz: number): number {
  const r = 2 * Math.PI * cutoffHz * dtSec;
  return r / (r + 1);
}

function exponentialSmooth(alpha: number, current: number, prev: number): number {
  return alpha * current + (1 - alpha) * prev;
}

export class OneEuroFilter1D {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;

  private initialized = false;
  private prevTimeMs = 0;
  private prevX = 0;
  private prevDx = 0;

  constructor(options: OneEuroOptions = {}) {
    this.minCutoff = options.minCutoff ?? 1.0;
    this.beta = options.beta ?? 0.007;
    this.dCutoff = options.dCutoff ?? 1.0;
  }

  reset(): void {
    this.initialized = false;
    this.prevTimeMs = 0;
    this.prevX = 0;
    this.prevDx = 0;
  }

  filter(value: number, timeMs: number): number {
    if (!this.initialized) {
      this.initialized = true;
      this.prevTimeMs = timeMs;
      this.prevX = value;
      this.prevDx = 0;
      return value;
    }

    const dtMs = timeMs - this.prevTimeMs;
    if (dtMs <= 0) return this.prevX;
    const dtSec = dtMs * 0.001;

    const rawDx = (value - this.prevX) / dtSec;
    const alphaD = smoothingFactor(dtSec, this.dCutoff);
    const filteredDx = exponentialSmooth(alphaD, rawDx, this.prevDx);

    const cutoff = this.minCutoff + this.beta * Math.abs(filteredDx);
    const alpha = smoothingFactor(dtSec, cutoff);
    const filteredX = exponentialSmooth(alpha, value, this.prevX);

    this.prevTimeMs = timeMs;
    this.prevX = filteredX;
    this.prevDx = filteredDx;
    return filteredX;
  }
}

/**
 * 2D 1€ filter with optional vector-magnitude speed coupling (`coupled = true`, default).
 * Coupling uses a single shared alpha computed from ||(dx, dy)|| so diagonal strokes do
 * not suffer anisotropic phase lag toward the slower coordinate axis.
 */
export class OneEuroFilter2D {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;
  private readonly coupled: boolean;

  private readonly fx: OneEuroFilter1D;
  private readonly fy: OneEuroFilter1D;

  private initialized = false;
  private prevTimeMs = 0;
  private prevX = 0;
  private prevY = 0;
  private prevDx = 0;
  private prevDy = 0;

  constructor(options: OneEuroOptions & { readonly coupled?: boolean } = {}) {
    this.minCutoff = options.minCutoff ?? 1.0;
    this.beta = options.beta ?? 0.007;
    this.dCutoff = options.dCutoff ?? 1.0;
    this.coupled = options.coupled ?? true;
    this.fx = new OneEuroFilter1D(options);
    this.fy = new OneEuroFilter1D(options);
  }

  reset(): void {
    this.initialized = false;
    this.fx.reset();
    this.fy.reset();
  }

  filter(x: number, y: number, timeMs: number): { readonly x: number; readonly y: number } {
    if (!this.coupled) {
      return { x: this.fx.filter(x, timeMs), y: this.fy.filter(y, timeMs) };
    }
    if (!this.initialized) {
      this.initialized = true;
      this.prevTimeMs = timeMs;
      this.prevX = x;
      this.prevY = y;
      this.prevDx = 0;
      this.prevDy = 0;
      return { x, y };
    }

    const dtMs = timeMs - this.prevTimeMs;
    if (dtMs <= 0) return { x: this.prevX, y: this.prevY };
    const dtSec = dtMs * 0.001;

    const alphaD = smoothingFactor(dtSec, this.dCutoff);
    const dx = exponentialSmooth(alphaD, (x - this.prevX) / dtSec, this.prevDx);
    const dy = exponentialSmooth(alphaD, (y - this.prevY) / dtSec, this.prevDy);

    const speed = Math.hypot(dx, dy);
    const cutoff = this.minCutoff + this.beta * speed;
    const alpha = smoothingFactor(dtSec, cutoff);

    this.prevX = exponentialSmooth(alpha, x, this.prevX);
    this.prevY = exponentialSmooth(alpha, y, this.prevY);
    this.prevDx = dx;
    this.prevDy = dy;
    this.prevTimeMs = timeMs;

    return { x: this.prevX, y: this.prevY };
  }
}

// ============================================================================
// 2. Exponential Decay Projection (iOS UIScrollView Deceleration Model)
// ============================================================================

export const DECELERATION_NORMAL = 0.998; // UIScrollView.DecelerationRate.normal (/ms)
export const DECELERATION_FAST = 0.99;    // UIScrollView.DecelerationRate.fast (/ms)

/**
 * Project inertial resting offset from initial velocity `velocityPxPerSec`.
 * - `mode = 'continuous'` (default): exact integral `-v0 / (1000 * ln(r))`.
 * - `mode = 'discrete'`: WWDC18 1 ms geometric sum `(v0 / 1000) * r / (1 - r)`.
 */
export function projectDecay(
  velocityPxPerSec: number,
  decelerationRatePerMs = DECELERATION_NORMAL,
  mode: 'continuous' | 'discrete' = 'continuous',
): number {
  if (decelerationRatePerMs <= 0 || decelerationRatePerMs >= 1) {
    throw new RangeError('decelerationRatePerMs must lie strictly in (0, 1).');
  }
  if (mode === 'discrete') {
    return (velocityPxPerSec / 1000) * (decelerationRatePerMs / (1 - decelerationRatePerMs));
  }
  return -velocityPxPerSec / (1000 * Math.log(decelerationRatePerMs));
}

/** Inverse of `projectDecay`: velocity (px/s) needed to coast exactly `distancePx`. */
export function velocityForTarget(
  distancePx: number,
  decelerationRatePerMs = DECELERATION_NORMAL,
  mode: 'continuous' | 'discrete' = 'continuous',
): number {
  if (mode === 'discrete') {
    return distancePx * 1000 * ((1 - decelerationRatePerMs) / decelerationRatePerMs);
  }
  return -distancePx * 1000 * Math.log(decelerationRatePerMs);
}

/** Evaluate continuous exponential decay position & velocity at elapsed `elapsedMs >= 0`. */
export function decayAtTime(
  initialPosition: number,
  velocityPxPerSec: number,
  elapsedMs: number,
  decelerationRatePerMs = DECELERATION_NORMAL,
): { readonly position: number; readonly velocityPxPerSec: number } {
  const t = Math.max(0, elapsedMs);
  const decayFactor = Math.pow(decelerationRatePerMs, t);
  const lnR = Math.log(decelerationRatePerMs); // < 0
  const displacement = (velocityPxPerSec / 1000) * ((decayFactor - 1) / lnR);
  return {
    position: initialPosition + displacement,
    velocityPxPerSec: velocityPxPerSec * decayFactor,
  };
}

/** Time (ms) until |velocity| drops below `stopSpeedPxPerSec` (default: 5 px/s). */
export function decayDurationMs(
  velocityPxPerSec: number,
  decelerationRatePerMs = DECELERATION_NORMAL,
  stopSpeedPxPerSec = 5,
): number {
  const absV = Math.abs(velocityPxPerSec);
  if (absV <= stopSpeedPxPerSec) return 0;
  return Math.log(stopSpeedPxPerSec / absV) / Math.log(decelerationRatePerMs);
}

/**
 * Exact time (ms) and impact velocity (px/s) when coasting hits `boundaryPos`,
 * or `null` if the fling stops before reaching the boundary (for seamless bounce handoff).
 */
export function decayHitBoundary(
  initialPosition: number,
  velocityPxPerSec: number,
  boundaryPos: number,
  decelerationRatePerMs = DECELERATION_NORMAL,
): { readonly timeMs: number; readonly impactVelocityPxPerSec: number } | null {
  const dist = boundaryPos - initialPosition;
  if (dist === 0) return { timeMs: 0, impactVelocityPxPerSec: velocityPxPerSec };
  if (velocityPxPerSec === 0 || Math.sign(dist) !== Math.sign(velocityPxPerSec)) {
    return null;
  }
  const lnR = Math.log(decelerationRatePerMs); // < 0
  const decayAtHit = 1 + (dist * 1000 * lnR) / velocityPxPerSec;
  if (decayAtHit <= 0) return null; // Stops before reaching boundary.
  return {
    timeMs: Math.log(decayAtHit) / lnR,
    impactVelocityPxPerSec: velocityPxPerSec * decayAtHit,
  };
}

// ============================================================================
// 3. iOS Hyperbolic Rubber-Band & Exact Inverse (Zero-Jump Mid-Overscroll Grab)
// ============================================================================

export const DEFAULT_RUBBER_BAND_COEFF = 0.55;

/** Signed hyperbolic resistance: b(x) = sgn(x) * (c * d * |x|) / (d + c * |x|). */
export function rubberBand(
  offset: number,
  dimension: number,
  coefficient = DEFAULT_RUBBER_BAND_COEFF,
): number {
  if (dimension <= 0 || coefficient <= 0 || offset === 0) return 0;
  const absX = Math.abs(offset);
  const res = (coefficient * dimension * absX) / (dimension + coefficient * absX);
  return offset < 0 ? -res : res;
}

/**
 * Exact inverse of `rubberBand`: x(b) = sgn(b) * (|b| * d) / (c * (d - |b|)).
 * Call on pointerdown during an active bounce to convert visual overscroll `b`
 * into equivalent raw drag distance so the surface never jumps under the finger.
 */
export function rubberBandInverse(
  bandOffset: number,
  dimension: number,
  coefficient = DEFAULT_RUBBER_BAND_COEFF,
): number {
  if (dimension <= 0 || coefficient <= 0 || bandOffset === 0) return 0;
  const maxSafe = dimension - 1e-3;
  const absB = Math.min(Math.abs(bandOffset), maxSafe);
  const res = (absB * dimension) / (coefficient * (dimension - absB));
  return bandOffset < 0 ? -res : res;
}

/** Apply rubber-band resistance only outside [min, max]. */
export function rubberBandClamp(
  value: number,
  min: number,
  max: number,
  dimension: number,
  coefficient = DEFAULT_RUBBER_BAND_COEFF,
): number {
  if (value < min) return min + rubberBand(value - min, dimension, coefficient);
  if (value > max) return max + rubberBand(value - max, dimension, coefficient);
  return value;
}

// ============================================================================
// 4. Analytical Closed-Form Damped Harmonic Oscillator Spring (WWDC23 Ready)
// ============================================================================

export interface SpringState {
  readonly value: number;
  /** Instantaneous velocity in units per second. */
  readonly velocity: number;
  readonly settled: boolean;
}

export interface SpringConfig {
  readonly mass: number;
  readonly stiffness: number;
  readonly damping: number;
  readonly epsilonPos?: number;
  readonly epsilonVel?: number;
}

export type SpringRegime = 'underdamped' | 'critical' | 'overdamped';

export class Spring {
  readonly mass: number;
  readonly stiffness: number;
  readonly damping: number;
  readonly omegaN: number;
  readonly zeta: number;
  readonly regime: SpringRegime;

  private readonly epsilonPos: number;
  private readonly epsilonVel: number;

  private target = 0;
  private u0 = 0; // x(0) - target
  private v0 = 0; // dx/dt(0) in units/s

  constructor(config: SpringConfig) {
    if (config.mass <= 0 || config.stiffness <= 0 || config.damping < 0) {
      throw new RangeError('Spring requires mass > 0, stiffness > 0, damping >= 0.');
    }
    this.mass = config.mass;
    this.stiffness = config.stiffness;
    this.damping = config.damping;
    this.epsilonPos = config.epsilonPos ?? 0.5;
    this.epsilonVel = config.epsilonVel ?? 5.0;

    this.omegaN = Math.sqrt(this.stiffness / this.mass);
    this.zeta = this.damping / (2 * Math.sqrt(this.stiffness * this.mass));

    if (Math.abs(this.zeta - 1) < 1e-6) {
      this.regime = 'critical';
    } else if (this.zeta < 1) {
      this.regime = 'underdamped';
    } else {
      this.regime = 'overdamped';
    }
  }

  /**
   * Apple WWDC 2023 SwiftUI `Spring(duration:bounce:)` C1-continuous parameterization.
   * - `durationSec > 0`: perceptual settling duration (seconds).
   * - `bounce in (-1, 1]`: 0 = smooth/critical, 0.15 = snappy, 0.30 = bouncy, < 0 = overdamped.
   */
  static fromDurationBounce(
    durationSec: number,
    bounce = 0,
    tolerances?: { readonly epsilonPos?: number; readonly epsilonVel?: number },
  ): Spring {
    if (durationSec <= 0) throw new RangeError('durationSec must be > 0.');
    if (bounce <= -1 || bounce > 1) {
      throw new RangeError('bounce must lie in (-1, 1].');
    }
    const mass = 1;
    const omega = (2 * Math.PI) / durationSec;
    const stiffness = mass * omega * omega;
    const zeta = bounce >= 0 ? 1 - bounce : 1 / (1 + bounce);
    const damping = 2 * zeta * omega * mass;
    return new Spring({ mass, stiffness, damping, ...tolerances });
  }

  /** Apple WWDC 2018 `(response, dampingRatio)` parameterization. */
  static fromResponseDamping(
    responseSec: number,
    dampingRatio = 1,
    tolerances?: { readonly epsilonPos?: number; readonly epsilonVel?: number },
  ): Spring {
    if (responseSec <= 0 || dampingRatio < 0) {
      throw new RangeError('responseSec must be > 0 and dampingRatio >= 0.');
    }
    const mass = 1;
    const omega = (2 * Math.PI) / responseSec;
    return new Spring({
      mass,
      stiffness: mass * omega * omega,
      damping: 2 * dampingRatio * omega * mass,
      ...tolerances,
    });
  }

  /** Set initial state and target (velocity in units/s). */
  setInitialState(value: number, target: number, velocityPerSec = 0): this {
    this.target = target;
    this.u0 = value - target;
    this.v0 = velocityPerSec;
    return this;
  }

  /**
   * C1-continuous mid-flight retargeting: sample exact (value, velocity) at `elapsedSec`
   * and shift equilibrium to `newTarget` without any velocity spike or position jump.
   */
  retarget(elapsedSec: number, newTarget: number): SpringState {
    const current = this.evaluate(elapsedSec);
    this.target = newTarget;
    this.u0 = current.value - newTarget;
    this.v0 = current.velocity;
    return current;
  }

  /** Evaluate exact analytical position & velocity at `elapsedSec >= 0`. */
  evaluate(elapsedSec: number): SpringState {
    const t = Math.max(0, elapsedSec);
    const { u0, v0, omegaN, zeta } = this;

    let u: number;
    let v: number;

    if (this.regime === 'critical') {
      const a = u0;
      const b = v0 + omegaN * u0;
      const exp = Math.exp(-omegaN * t);
      u = exp * (a + b * t);
      v = exp * (b - omegaN * (a + b * t));
    } else if (this.regime === 'underdamped') {
      const omegaD = omegaN * Math.sqrt(1 - zeta * zeta);
      const a = u0;
      const b = (v0 + zeta * omegaN * u0) / omegaD;
      const exp = Math.exp(-zeta * omegaN * t);
      const cos = Math.cos(omegaD * t);
      const sin = Math.sin(omegaD * t);
      u = exp * (a * cos + b * sin);
      v = exp * ((omegaD * b - zeta * omegaN * a) * cos - (zeta * omegaN * b + omegaD * a) * sin);
    } else {
      const s = omegaN * Math.sqrt(zeta * zeta - 1);
      const r1 = -zeta * omegaN + s; // < 0
      const r2 = -zeta * omegaN - s; // < 0
      const inv2s = 1 / (2 * s);
      const c1 = (v0 - r2 * u0) * inv2s;
      const c2 = (r1 * u0 - v0) * inv2s;
      const e1 = Math.exp(r1 * t);
      const e2 = Math.exp(r2 * t);
      u = c1 * e1 + c2 * e2;
      v = c1 * r1 * e1 + c2 * r2 * e2;
    }

    // Must check BOTH |u| and |v| — checking |u| alone stops mid-oscillation crossing zero!
    const settled = Math.abs(u) <= this.epsilonPos && Math.abs(v) <= this.epsilonVel;
    return settled
      ? { value: this.target, velocity: 0, settled: true }
      : { value: this.target + u, velocity: v, settled: false };
  }
}

/** rAF-driven single-axis spring animator with `prefers-reduced-motion` bypass. */
export class SpringRunner {
  private rafId: number | null = null;
  private startTimeMs = 0;
  private spring: Spring | null = null;

  start(
    spring: Spring,
    from: number,
    to: number,
    velocityPerSec: number,
    onFrame: (state: SpringState) => void,
    respectReducedMotion = true,
  ): void {
    this.stop();

    if (
      respectReducedMotion &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      onFrame({ value: to, velocity: 0, settled: true });
      return;
    }

    this.spring = spring.setInitialState(from, to, velocityPerSec);
    this.startTimeMs = performance.now();

    const tick = (now: number): void => {
      if (!this.spring) return;
      const elapsedSec = Math.max(0, (now - this.startTimeMs) * 0.001);
      const state = this.spring.evaluate(elapsedSec);
      onFrame(state);
      if (state.settled) {
        this.rafId = null;
        this.spring = null;
      } else {
        this.rafId = requestAnimationFrame(tick);
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  /** Sample current state and immediately cancel the loop (for mid-flight grab handoff). */
  interrupt(): SpringState | null {
    if (!this.spring) return null;
    const elapsedSec = Math.max(0, (performance.now() - this.startTimeMs) * 0.001);
    const snapshot = this.spring.evaluate(elapsedSec);
    this.stop();
    return snapshot;
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.spring = null;
  }
}
```

---

## 24.5 Canonical Gesture State Machines & Disambiguation Engine

Every recognizer shares the discrete/continuous lifecycle modeled after UIKit `UIGestureRecognizer` (§3, §16) and extended for web `PointerEvent` streams:

- **Discrete recognizers** (`Tap`, `Swipe`): `possible → recognized | failed` (plus an optional `pending` barrier while waiting on a `requireFailure` peer).
- **Continuous recognizers** (`LongPress`, `Pan`, `PinchRotate`, `QuickScale`): `possible → began → changed* → ended | cancelled` (or `possible → failed`).

```ts
import type { SessionEvent } from './pointer_session';
import { MultiTouchGeometry, type MultiTouchFrame } from './multitouch_geometry';
import { VelocityTracker2D } from './velocity_tracker';

export type RecognizerState =
  | 'possible'
  | 'began'
  | 'changed'
  | 'ended'
  | 'cancelled'
  | 'failed'
  | 'recognized';

export interface GestureRecognizer {
  readonly id: string;
  readonly isDiscrete: boolean;
  readonly state: RecognizerState;
  process(event: SessionEvent): void;
  cancel(): void;
  reset(): void;
  /** Invoked by GestureCoordinator when state changes or async timers settle. */
  onStateChange?: (recognizer: GestureRecognizer, state: RecognizerState, payload?: unknown) => void;
}

/** Hermite smoothstep mapping x from [edge0, edge1] -> [0, 1]. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
```

### 24.5.1 Single / Double / Multi-Tap (`TapRecognizer`)

Supports **both** latency strategies:
1. **Eager mode (`confirmDelayMs = 0`, no `requireFailure`)**: Fires single-tap immediately on `pointerup` with **zero added latency** (note: single-tap also triggers right before double-tap, suitable when tap actions are idempotent like focus/play-pause/highlight).
2. **Delayed-confirm mode (`requireFailure` against a higher-count `TapRecognizer`, or `confirmDelayMs = 300`)**: Holds recognition in `WaitingPeer` until the double-tap recognizer explicitly emits `'failed'` (e.g., on move beyond slop, 2nd finger down, or `300 ms` timeout).

Also enforces AOSP `DOUBLE_TAP_MIN_TIME = 40 ms` (§1): if a second `pointerdown` arrives `< 40 ms` after the prior `pointerup`, it is rejected as hardware/finger contact bounce rather than an intentional double-tap!

```mermaid
stateDiagram-v2
    [*] --> Possible
    state "Contact Down (tapCount = k)" as Down
    state "Wait Next Tap (40..300 ms)" as WaitNext
    state "Pending Confirm (await requireFailure)" as PendingConfirm
    Possible --> Down : pointerdown (count = 1)
    Down --> Failed : dist > touchSlop or count > 1 or hold > maxTapMs
    Down --> Failed : pointercancel
    Down --> Recognized : pointerup and k = requiredTaps (eager mode)
    Down --> PendingConfirm : pointerup and k = requiredTaps (requireFailure)
    Down --> WaitNext : pointerup and k < requiredTaps
    WaitNext --> Failed : dt < 40 ms (bounce debounce)
    WaitNext --> Failed : timeout > 300 ms
    WaitNext --> Failed : distFromPrev > doubleTapSlop (100 px)
    WaitNext --> Down : pointerdown (40..300 ms within slop)
    PendingConfirm --> Recognized : peer fails
    PendingConfirm --> Failed : peer recognizes
    Recognized --> [*]
    Failed --> [*]
```

```ts
export interface TapPayload {
  readonly taps: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly pointerType: string;
  readonly timeStamp: number;
}

export interface TapOptions {
  readonly id?: string;
  /** Number of sequential taps required (1 = single, 2 = double, 3 = triple). */
  readonly taps?: number;
  /** Maximum travel distance during a single contact (default: 8 px — AOSP TOUCH_SLOP). */
  readonly touchSlopPx?: number;
  /** Maximum separation between consecutive taps (default: 100 px — AOSP DOUBLE_TAP_SLOP). */
  readonly multiTapSlopPx?: number;
  /** Maximum down-to-up hold duration per tap (default: 250 ms). */
  readonly maxPressMs?: number;
  /** Minimum inter-tap gap rejecting contact bounce (default: 40 ms — DOUBLE_TAP_MIN_TIME). */
  readonly minIntervalMs?: number;
  /** Maximum gap from previous up to next down (default: 300 ms — DOUBLE_TAP_TIMEOUT). */
  readonly maxIntervalMs?: number;
  /**
   * Optional standalone confirmation delay (ms). Leave 0 when coordinating via
   * GestureCoordinator.requireFailure() so fast failure (e.g. second tap dragging) releases early.
   */
  readonly eager?: boolean;
  readonly onTap?: (payload: TapPayload) => void;
}

export class TapRecognizer implements GestureRecognizer {
  readonly id: string;
  readonly isDiscrete = true;
  state: RecognizerState = 'possible';
  onStateChange?: (recognizer: GestureRecognizer, state: RecognizerState, payload?: unknown) => void;

  private readonly requiredTaps: number;
  private readonly touchSlopPx: number;
  private readonly multiTapSlopPx: number;
  private readonly maxPressMs: number;
  private readonly minIntervalMs: number;
  private readonly maxIntervalMs: number;
  private readonly onTap?: (payload: TapPayload) => void;

  private activePointerId: number | null = null;
  private downX = 0;
  private downY = 0;
  private downTime = 0;
  private lastUpX = 0;
  private lastUpY = 0;
  private lastUpTime = -Infinity;
  private completedTaps = 0;
  private intervalTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: TapOptions = {}) {
    this.requiredTaps = Math.max(1, options.taps ?? 1);
    this.id = options.id ?? (this.requiredTaps === 1 ? 'tap' : `tap-${this.requiredTaps}`);
    this.touchSlopPx = options.touchSlopPx ?? 8;
    this.multiTapSlopPx = options.multiTapSlopPx ?? 100;
    this.maxPressMs = options.maxPressMs ?? 250;
    this.minIntervalMs = options.minIntervalMs ?? 40;
    this.maxIntervalMs = options.maxIntervalMs ?? 300;
    this.onTap = options.onTap;
  }

  process(event: SessionEvent): void {
    const p = event.changed;

    if (event.phase === 'start') {
      if (event.active.size > 1) {
        this.fail();
        return;
      }

      if (this.completedTaps > 0) {
        this.clearTimer();
        const gapMs = event.timeStamp - this.lastUpTime;
        const dist = Math.hypot(p.clientX - this.lastUpX, p.clientY - this.lastUpY);
        // Reject bounce chatter (< 40 ms), expired intervals (> 300 ms), or distant taps (> 100 px).
        if (gapMs < this.minIntervalMs || gapMs > this.maxIntervalMs || dist > this.multiTapSlopPx) {
          this.fail();
          return;
        }
      }

      this.state = 'possible';
      this.activePointerId = p.pointerId;
      this.downX = p.clientX;
      this.downY = p.clientY;
      this.downTime = event.timeStamp;
      return;
    }

    if (p.pointerId !== this.activePointerId) return;

    if (event.phase === 'move') {
      const travel = Math.hypot(p.clientX - this.downX, p.clientY - this.downY);
      if (travel > this.touchSlopPx || event.timeStamp - this.downTime > this.maxPressMs) {
        this.fail();
      }
      return;
    }

    if (event.phase === 'cancel') {
      this.fail();
      return;
    }

    if (event.phase === 'end') {
      this.activePointerId = null;
      const holdMs = event.timeStamp - this.downTime;
      const travel = Math.hypot(p.clientX - this.downX, p.clientY - this.downY);
      if (holdMs > this.maxPressMs || travel > this.touchSlopPx) {
        this.fail();
        return;
      }

      this.completedTaps++;
      this.lastUpX = p.clientX;
      this.lastUpY = p.clientY;
      this.lastUpTime = event.timeStamp;

      if (this.completedTaps === this.requiredTaps) {
        const payload: TapPayload = {
          taps: this.completedTaps,
          clientX: p.clientX,
          clientY: p.clientY,
          pointerType: p.pointerType,
          timeStamp: event.timeStamp,
        };
        this.state = 'recognized';
        this.completedTaps = 0;
        this.onStateChange?.(this, 'recognized', payload);
        this.onTap?.(payload);
      } else {
        this.intervalTimer = setTimeout(() => {
          this.fail();
        }, this.maxIntervalMs);
      }
    }
  }

  cancel(): void {
    this.clearTimer();
    this.activePointerId = null;
    this.completedTaps = 0;
    this.state = 'failed';
  }

  reset(): void {
    this.clearTimer();
    this.activePointerId = null;
    this.completedTaps = 0;
    this.state = 'possible';
  }

  private fail(): void {
    this.clearTimer();
    this.activePointerId = null;
    this.completedTaps = 0;
    if (this.state !== 'failed') {
      this.state = 'failed';
      this.onStateChange?.(this, 'failed');
    }
  }

  private clearTimer(): void {
    if (this.intervalTimer !== null) {
      clearTimeout(this.intervalTimer);
      this.intervalTimer = null;
    }
  }
}
```

### 24.5.2 Long-Press (`LongPressRecognizer`)

Never rely on the DOM `contextmenu` event on iOS touch—it does not fire for touch long-press (WebKit Bug 213953, §5). Inside scrollable containers, defer visual press-highlight feedback by `highlightDelayMs = 100 ms` (`TAP_TIMEOUT`) so routine flick-scrolls never flash pressed rows (§1, §7); total hold time defaults to `400 ms` (or `500 ms` when stacked after `highlightDelayMs`).

```mermaid
stateDiagram-v2
    [*] --> Possible
    state "Pre-Highlight (0..100 ms in scroller)" as PreHighlight
    state "Pressed Highlight (100..500 ms)" as Highlighted
    state "Began / Active Hold" as Began
    Possible --> PreHighlight : pointerdown (count = 1)
    PreHighlight --> Highlighted : highlightDelay timer (100 ms)
    PreHighlight --> Failed : dist > touchSlop or pointerup or count > 1
    Highlighted --> Began : longPress timer (400 ms)
    Highlighted --> Failed : dist > touchSlop or pointerup or pointercancel
    Began --> Changed : pointermove within allowableDrag
    Began --> Cancelled : dist > allowableDrag or pointercancel
    Changed --> Cancelled : dist > allowableDrag or pointercancel
    Began --> Ended : pointerup
    Changed --> Ended : pointerup
    Ended --> [*]
    Cancelled --> [*]
    Failed --> [*]
```

```ts
export interface LongPressOptions {
  readonly id?: string;
  /** Delay before showing visual press feedback inside scroll containers (default: 100 ms). */
  readonly highlightDelayMs?: number;
  /** Hold time after highlight before firing 'began' (default: 400 ms; 0 highlight -> 400 ms total). */
  readonly holdDurationMs?: number;
  /** Slop radius cancelling press BEFORE activation (default: 8 px). */
  readonly touchSlopPx?: number;
  /** Allowable movement radius AFTER activation (default: Infinity for press-and-drag). */
  readonly allowableMovementAfterBeganPx?: number;
  readonly onHighlightChange?: (pressed: boolean) => void;
  readonly onLongPress?: (state: 'began' | 'changed' | 'ended' | 'cancelled', x: number, y: number) => void;
}

export class LongPressRecognizer implements GestureRecognizer {
  readonly id: string;
  readonly isDiscrete = false;
  state: RecognizerState = 'possible';
  onStateChange?: (recognizer: GestureRecognizer, state: RecognizerState, payload?: unknown) => void;

  private readonly highlightDelayMs: number;
  private readonly holdDurationMs: number;
  private readonly touchSlopPx: number;
  private readonly maxDragAfterBeganPx: number;
  private readonly onHighlightChange?: (pressed: boolean) => void;
  private readonly onLongPress?: LongPressOptions['onLongPress'];

  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private lastX = 0;
  private lastY = 0;
  private highlighted = false;
  private highlightTimer: ReturnType<typeof setTimeout> | null = null;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: LongPressOptions = {}) {
    this.id = options.id ?? 'long-press';
    this.highlightDelayMs = options.highlightDelayMs ?? 100;
    this.holdDurationMs = options.holdDurationMs ?? 400;
    this.touchSlopPx = options.touchSlopPx ?? 8;
    this.maxDragAfterBeganPx = options.allowableMovementAfterBeganPx ?? Number.POSITIVE_INFINITY;
    this.onHighlightChange = options.onHighlightChange;
    this.onLongPress = options.onLongPress;
  }

  process(event: SessionEvent): void {
    const p = event.changed;

    if (event.phase === 'start') {
      if (event.active.size > 1) {
        this.abort();
        return;
      }
      this.reset();
      this.pointerId = p.pointerId;
      this.startX = this.lastX = p.clientX;
      this.startY = this.lastY = p.clientY;

      if (this.highlightDelayMs <= 0) {
        this.setHighlighted(true);
        this.armHoldTimer();
      } else {
        this.highlightTimer = setTimeout(() => {
          this.setHighlighted(true);
          this.armHoldTimer();
        }, this.highlightDelayMs);
      }
      return;
    }

    if (p.pointerId !== this.pointerId) return;

    if (event.phase === 'move') {
      this.lastX = p.clientX;
      this.lastY = p.clientY;
      const dist = Math.hypot(p.clientX - this.startX, p.clientY - this.startY);
      if (this.state === 'possible') {
        if (dist > this.touchSlopPx) this.abort();
      } else if (this.state === 'began' || this.state === 'changed') {
        if (dist > this.maxDragAfterBeganPx) {
          this.abort();
        } else {
          this.state = 'changed';
          this.onStateChange?.(this, 'changed', { x: p.clientX, y: p.clientY });
          this.onLongPress?.('changed', p.clientX, p.clientY);
        }
      }
      return;
    }

    if (event.phase === 'end') {
      this.clearTimers();
      this.setHighlighted(false);
      this.pointerId = null;
      if (this.state === 'began' || this.state === 'changed') {
        this.state = 'ended';
        this.onStateChange?.(this, 'ended', { x: p.clientX, y: p.clientY });
        this.onLongPress?.('ended', p.clientX, p.clientY);
      } else {
        this.state = 'failed';
        this.onStateChange?.(this, 'failed');
      }
      return;
    }

    if (event.phase === 'cancel') {
      this.abort();
    }
  }

  cancel(): void {
    this.abort();
  }

  reset(): void {
    this.clearTimers();
    this.setHighlighted(false);
    this.pointerId = null;
    this.state = 'possible';
  }

  private armHoldTimer(): void {
    this.holdTimer = setTimeout(() => {
      if (this.pointerId === null || this.state !== 'possible') return;
      this.state = 'began';
      this.onStateChange?.(this, 'began', { x: this.lastX, y: this.lastY });
      this.onLongPress?.('began', this.lastX, this.lastY);
    }, this.holdDurationMs);
  }

  private abort(): void {
    this.clearTimers();
    this.setHighlighted(false);
    this.pointerId = null;
    if (this.state === 'began' || this.state === 'changed') {
      this.state = 'cancelled';
      this.onStateChange?.(this, 'cancelled', { x: this.lastX, y: this.lastY });
      this.onLongPress?.('cancelled', this.lastX, this.lastY);
    } else if (this.state === 'possible') {
      this.state = 'failed';
      this.onStateChange?.(this, 'failed');
    }
  }

  private setHighlighted(next: boolean): void {
    if (this.highlighted === next) return;
    this.highlighted = next;
    this.onHighlightChange?.(next);
  }

  private clearTimers(): void {
    if (this.highlightTimer !== null) {
      clearTimeout(this.highlightTimer);
      this.highlightTimer = null;
    }
    if (this.holdTimer !== null) {
      clearTimeout(this.holdTimer);
      this.holdTimer = null;
    }
  }
}
```

### 24.5.3 Axis-Locked / Sticky-Rail Pan (`PanRecognizer`)

Two ergonomic details separate native-feeling pans from amateur web drags:
1. **Smoothstep Slop Subtraction:** Simply waiting until `dist > 8 px` and then jumping the element by `8 px` creates a visible pop. Blending out the slop offset smoothly across `[slop, slop + blendPx]` (using cubic Hermite `smoothstep`) gives `0 px` at activation and converges to exact 1:1 finger tracking by `24 px` without any step jump!
2. **Sticky-Rail Breakout Angle Hysteresis:** In `'sticky-rail'` mode, once the gesture locks onto `'x'` or `'y'` (within `lockAngleDeg = 28°`), minor off-axis drift is damped/clamped to zero—unless the user drags past `breakoutDistancePx` at an angle exceeding `breakoutAngleDeg = 55°`, smoothly unlocking into free `'both'` 2D motion!

```mermaid
stateDiagram-v2
    [*] --> Possible
    state "Locked X (sticky rail)" as LockedX
    state "Locked Y (sticky rail)" as LockedY
    state "Free 2D Pan" as Free2D
    Possible --> Failed : wrong-axis drag exceeds slop (strict mode)
    Possible --> LockedX : dist > slop and abs(dx) >= abs(dy)
    Possible --> LockedY : dist > slop and abs(dy) > abs(dx)
    Possible --> Free2D : dist > slop (mode = free)
    LockedX --> Free2D : off-axis exceeds breakout (sticky-rail)
    LockedY --> Free2D : off-axis exceeds breakout (sticky-rail)
    LockedX --> Ended : all pointers up
    LockedY --> Ended : all pointers up
    Free2D --> Ended : all pointers up
    LockedX --> Cancelled : pointercancel
    LockedY --> Cancelled : pointercancel
    Free2D --> Cancelled : pointercancel
    Ended --> [*]
    Cancelled --> [*]
    Failed --> [*]
```

```ts
export type PanAxisMode = 'free' | 'x' | 'y' | 'lock-strict' | 'sticky-rail';
export type LockedAxis = 'none' | 'x' | 'y' | 'both';

export interface PanPayload {
  readonly state: 'began' | 'changed' | 'ended' | 'cancelled';
  /** Smoothstep-blended delta (zero initial pop, exact 1:1 once past slop + blendPx). */
  readonly deltaX: number;
  readonly deltaY: number;
  /** Raw unblended anchor-stable delta. */
  readonly rawDeltaX: number;
  readonly rawDeltaY: number;
  readonly lockedAxis: LockedAxis;
  readonly velocityX: number; // px/s
  readonly velocityY: number; // px/s
  readonly count: number;
}

export interface PanOptions {
  readonly id?: string;
  readonly axis?: PanAxisMode;
  readonly touchSlopPx?: number;
  /** Distance after slop over which the subtracted slop blends to 0 (default: 16 px). */
  readonly slopBlendPx?: number;
  /** Cone half-angle (deg) from axis required to claim strict 'x'/'y' lock (default: 35). */
  readonly lockAngleDeg?: number;
  /** Angle (deg) from locked rail required to break free in 'sticky-rail' (default: 55). */
  readonly breakoutAngleDeg?: number;
  /** Off-axis travel (px) required before evaluating rail breakout (default: 24). */
  readonly breakoutDistancePx?: number;
  readonly onPan?: (payload: PanPayload) => void;
}

export class PanRecognizer implements GestureRecognizer {
  readonly id: string;
  readonly isDiscrete = false;
  state: RecognizerState = 'possible';
  onStateChange?: (recognizer: GestureRecognizer, state: RecognizerState, payload?: unknown) => void;

  private readonly axisMode: PanAxisMode;
  private readonly slopPx: number;
  private readonly blendPx: number;
  private readonly lockTan: number;
  private readonly breakoutTan: number;
  private readonly breakoutDistPx: number;
  private readonly onPan?: (payload: PanPayload) => void;

  private readonly geometry = new MultiTouchGeometry();
  private readonly velocity = new VelocityTracker2D({ strategy: 'lsq2-restricted' });

  private lockedAxis: LockedAxis = 'none';
  private originOffsetX = 0;
  private originOffsetY = 0;
  private railBreakRefX = 0;
  private railBreakRefY = 0;

  constructor(options: PanOptions = {}) {
    this.id = options.id ?? `pan-${options.axis ?? 'free'}`;
    this.axisMode = options.axis ?? 'free';
    this.slopPx = options.touchSlopPx ?? 8;
    this.blendPx = options.slopBlendPx ?? 16;
    this.lockTan = Math.tan(((options.lockAngleDeg ?? 35) * Math.PI) / 180);
    this.breakoutTan = Math.tan(((options.breakoutAngleDeg ?? 55) * Math.PI) / 180);
    this.breakoutDistPx = options.breakoutDistancePx ?? 24;
    this.onPan = options.onPan;
  }

  process(event: SessionEvent): void {
    const frame = this.geometry.update(event.active.values());

    if (event.phase === 'start') {
      if (event.active.size === 1) {
        this.state = 'possible';
        this.lockedAxis = 'none';
        this.velocity.clear();
      }
      this.velocity.addSample(event.timeStamp, frame.deltaX, frame.deltaY);
      return;
    }

    if (event.phase === 'move') {
      if (this.state === 'failed') return;
      this.velocity.addSample(event.timeStamp, frame.deltaX, frame.deltaY);

      if (this.state === 'possible') {
        const dist = Math.hypot(frame.deltaX, frame.deltaY);
        if (dist <= this.slopPx) return;

        const absX = Math.abs(frame.deltaX);
        const absY = Math.abs(frame.deltaY);

        if (this.axisMode === 'x') {
          if (absY > absX * this.lockTan) {
            this.fail();
            return;
          }
          this.lockedAxis = 'x';
        } else if (this.axisMode === 'y') {
          if (absX > absY * this.lockTan) {
            this.fail();
            return;
          }
          this.lockedAxis = 'y';
        } else if (this.axisMode === 'free') {
          this.lockedAxis = 'both';
        } else {
          this.lockedAxis = absX >= absY ? 'x' : 'y';
        }

        // Capture initial slop vector so output starts at exactly (0, 0) on 'began'.
        this.originOffsetX = frame.deltaX;
        this.originOffsetY = frame.deltaY;
        this.railBreakRefX = frame.deltaX;
        this.railBreakRefY = frame.deltaY;
        this.state = 'began';
        this.emitPan('began', frame, event.timeStamp);
        return;
      }

      if (this.state === 'began' || this.state === 'changed') {
        if (this.axisMode === 'sticky-rail' && (this.lockedAxis === 'x' || this.lockedAxis === 'y')) {
          const rx = Math.abs(frame.deltaX - this.railBreakRefX);
          const ry = Math.abs(frame.deltaY - this.railBreakRefY);
          const off = this.lockedAxis === 'x' ? ry : rx;
          const along = this.lockedAxis === 'x' ? rx : ry;
          if (off >= this.breakoutDistPx && off > along * this.breakoutTan) {
            this.lockedAxis = 'both';
          }
        }
        this.state = 'changed';
        this.emitPan('changed', frame, event.timeStamp);
      }
      return;
    }

    if (event.phase === 'end' || event.phase === 'cancel') {
      if (event.active.size > 0) {
        // Multi-touch partial lift: geometry already rebased anchor cleanly.
        return;
      }
      // Feed lift-off peel marker on normal 'end'.
      if (event.phase === 'end') {
        this.velocity.addSample(event.timeStamp, frame.deltaX, frame.deltaY, true);
      }
      if (this.state === 'began' || this.state === 'changed') {
        const finalState = event.phase === 'cancel' ? 'cancelled' : 'ended';
        this.state = finalState;
        this.emitPan(finalState, frame, event.timeStamp);
      } else if (this.state === 'possible') {
        this.fail();
      }
      this.geometry.reset();
    }
  }

  cancel(): void {
    if (this.state === 'began' || this.state === 'changed') {
      this.state = 'cancelled';
      const empty = this.geometry.update([]);
      this.emitPan('cancelled', empty, performance.now());
    } else {
      this.state = 'failed';
    }
    this.geometry.reset();
    this.velocity.clear();
  }

  reset(): void {
    this.state = 'possible';
    this.lockedAxis = 'none';
    this.geometry.reset();
    this.velocity.clear();
  }

  private emitPan(
    phase: 'began' | 'changed' | 'ended' | 'cancelled',
    frame: MultiTouchFrame,
    timeStamp: number,
  ): void {
    const dist = Math.hypot(frame.deltaX, frame.deltaY);
    // Smoothstep weight: 0 right at slop (full subtraction), 1 once dist >= slop + blendPx (exact 1:1).
    const keepSlopFactor = smoothstep(this.slopPx, this.slopPx + this.blendPx, dist);
    const subtract = 1 - keepSlopFactor;

    let dx = frame.deltaX - this.originOffsetX * subtract;
    let dy = frame.deltaY - this.originOffsetY * subtract;
    if (this.lockedAxis === 'x') dy = 0;
    if (this.lockedAxis === 'y') dx = 0;

    const v = this.velocity.getVelocityPerSec('lsq2-restricted', timeStamp);
    const payload: PanPayload = {
      state: phase,
      deltaX: dx,
      deltaY: dy,
      rawDeltaX: frame.deltaX,
      rawDeltaY: frame.deltaY,
      lockedAxis: this.lockedAxis,
      velocityX: this.lockedAxis === 'y' ? 0 : v.vx,
      velocityY: this.lockedAxis === 'x' ? 0 : v.vy,
      count: frame.count,
    };
    this.onStateChange?.(this, phase, payload);
    this.onPan?.(payload);
  }

  private fail(): void {
    this.state = 'failed';
    this.onStateChange?.(this, 'failed');
  }
}
```

### 24.5.4 Ballistic Swipe (`SwipeRecognizer`)

Discrete directional flick validator enforcing **all four** gates: minimum travel distance, minimum/maximum speed (`50–8000 px/s` clamped envelope), directional cone half-angle (`<= 35°`), and maximum total contact duration (`<= 350 ms`).

```mermaid
stateDiagram-v2
    [*] --> Possible
    state "Tracking Ballistic Flick" as Tracking
    Possible --> Tracking : pointerdown (count = 1)
    Tracking --> Failed : duration > maxDurationMs or count > 1 or pointercancel
    Tracking --> Recognized : pointerup and dist >= minDist and speed >= minVel and inCone
    Tracking --> Failed : pointerup failing distance / velocity / cone gate
    Recognized --> [*]
    Failed --> [*]
```

```ts
export type SwipeDirection = 'left' | 'right' | 'up' | 'down';

export interface SwipePayload {
  readonly direction: SwipeDirection;
  readonly distancePx: number;
  readonly velocityPxPerSec: number;
  readonly durationMs: number;
}

export interface SwipeOptions {
  readonly id?: string;
  readonly allowed?: readonly SwipeDirection[];
  readonly minDistancePx?: number;
  /** Minimum release velocity (px/s; default: 300 px/s, well above AOSP 50 dp/s fling floor). */
  readonly minVelocityPxPerSec?: number;
  /** Sanity ceiling (px/s; default: 8000 px/s — AOSP MAX_FLING_VELOCITY). */
  readonly maxVelocityPxPerSec?: number;
  /** Half-angle cone tolerance around cardinal axes in degrees (default: 35 deg). */
  readonly maxConeAngleDeg?: number;
  readonly maxDurationMs?: number;
  readonly onSwipe?: (payload: SwipePayload) => void;
}

export class SwipeRecognizer implements GestureRecognizer {
  readonly id: string;
  readonly isDiscrete = true;
  state: RecognizerState = 'possible';
  onStateChange?: (recognizer: GestureRecognizer, state: RecognizerState, payload?: unknown) => void;

  private readonly allowed: ReadonlySet<SwipeDirection>;
  private readonly minDistancePx: number;
  private readonly minVel: number;
  private readonly maxVel: number;
  private readonly maxConeRad: number;
  private readonly maxDurationMs: number;
  private readonly onSwipe?: (payload: SwipePayload) => void;

  private readonly tracker = new VelocityTracker2D({ strategy: 'impulse' });
  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private startTime = 0;

  constructor(options: SwipeOptions = {}) {
    this.id = options.id ?? 'swipe';
    this.allowed = new Set(options.allowed ?? ['left', 'right', 'up', 'down']);
    this.minDistancePx = options.minDistancePx ?? 32;
    this.minVel = options.minVelocityPxPerSec ?? 300;
    this.maxVel = options.maxVelocityPxPerSec ?? 8000;
    this.maxConeRad = ((options.maxConeAngleDeg ?? 35) * Math.PI) / 180;
    this.maxDurationMs = options.maxDurationMs ?? 350;
    this.onSwipe = options.onSwipe;
  }

  process(event: SessionEvent): void {
    const p = event.changed;
    if (event.phase === 'start') {
      if (event.active.size > 1) {
        this.fail();
        return;
      }
      this.state = 'possible';
      this.pointerId = p.pointerId;
      this.startX = p.clientX;
      this.startY = p.clientY;
      this.startTime = event.timeStamp;
      this.tracker.clear();
      this.tracker.addSample(event.timeStamp, p.clientX, p.clientY);
      return;
    }

    if (p.pointerId !== this.pointerId) return;

    if (event.phase === 'move') {
      if (event.timeStamp - this.startTime > this.maxDurationMs) {
        this.fail();
        return;
      }
      for (const s of event.samples) {
        this.tracker.addSample(s.timeStamp, s.clientX, s.clientY);
      }
      return;
    }

    if (event.phase === 'cancel') {
      this.fail();
      return;
    }

    if (event.phase === 'end') {
      this.pointerId = null;
      const durationMs = event.timeStamp - this.startTime;
      if (durationMs > this.maxDurationMs) {
        this.fail();
        return;
      }

      this.tracker.addSample(event.timeStamp, p.clientX, p.clientY, true);
      const dx = p.clientX - this.startX;
      const dy = p.clientY - this.startY;
      const distancePx = Math.hypot(dx, dy);
      if (distancePx < this.minDistancePx) {
        this.fail();
        return;
      }

      const v = this.tracker.getVelocityPerSec('impulse', event.timeStamp);
      const clampedSpeed = Math.min(v.speed, this.maxVel);
      if (clampedSpeed < this.minVel) {
        this.fail();
        return;
      }

      // Check both displacement direction and velocity alignment against cardinal cone.
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      const isHorizontal = absX >= absY;
      const offAxisAngle = Math.atan2(isHorizontal ? absY : absX, isHorizontal ? absX : absY);
      if (offAxisAngle > this.maxConeRad) {
        this.fail();
        return;
      }

      const direction: SwipeDirection = isHorizontal
        ? (dx > 0 ? 'right' : 'left')
        : (dy > 0 ? 'down' : 'up');
      const velocityAligned =
        (direction === 'right' && v.vx > 0) ||
        (direction === 'left' && v.vx < 0) ||
        (direction === 'down' && v.vy > 0) ||
        (direction === 'up' && v.vy < 0);

      if (!this.allowed.has(direction) || !velocityAligned) {
        this.fail();
        return;
      }

      const payload: SwipePayload = {
        direction,
        distancePx,
        velocityPxPerSec: clampedSpeed,
        durationMs,
      };
      this.state = 'recognized';
      this.onStateChange?.(this, 'recognized', payload);
      this.onSwipe?.(payload);
    }
  }

  cancel(): void {
    this.pointerId = null;
    this.tracker.clear();
    this.state = 'failed';
  }

  reset(): void {
    this.pointerId = null;
    this.tracker.clear();
    this.state = 'possible';
  }

  private fail(): void {
    this.pointerId = null;
    this.tracker.clear();
    this.state = 'failed';
    this.onStateChange?.(this, 'failed');
  }
}
```

### 24.5.5 Pinch + Rotate with Independent Activation Hysteresis (`PinchRotateRecognizer`)

Humans rarely land two fingers on the exact same millisecond (typical stagger is **15–70 ms**, §19). Waiting up to `secondFingerGraceMs`—and allowing **dynamic promotion** whenever a second pointer joins an active gesture—eliminates dropped pinches. Furthermore, gating rotation by **circumference arc length** ($r \cdot |\Delta\theta| \ge \text{rotateArcPx}$) *and* minimum angle prevents inadvertent micro-rotation during a clean zoom!

```mermaid
stateDiagram-v2
    [*] --> Possible
    state "1 Finger Grace Window" as SingleWait
    state "2+ Fingers Armed (gate check)" as Armed
    state "Active Transform (scale / rotate flags)" as Active
    Possible --> SingleWait : 1st pointerdown
    SingleWait --> Armed : 2nd pointerdown (dynamic promotion)
    SingleWait --> Failed : pointerup (never reached 2 fingers)
    Armed --> Active : abs(dSpan) >= pinchSlopPx (unlocks scale)
    Armed --> Active : abs(dRot) >= rotRad and arc >= rotArcPx (unlocks rotate)
    Active --> Active : move (second channel can unlock independently)
    Active --> SingleWait : drop to 1 finger (keepAlive optional)
    Active --> Ended : count < 2 and keepAlive = false
    Active --> Cancelled : pointercancel
    Ended --> [*]
    Cancelled --> [*]
    Failed --> [*]
```

```ts
export interface PinchRotatePayload {
  readonly state: 'began' | 'changed' | 'ended' | 'cancelled';
  readonly focalX: number;
  readonly focalY: number;
  readonly prevFocalX: number;
  readonly prevFocalY: number;
  readonly scaleUnlocked: boolean;
  readonly rotateUnlocked: boolean;
  readonly stepScale: number;
  readonly stepRotationRad: number;
  readonly scale: number;
  readonly rotationRad: number;
}

export interface PinchRotateOptions {
  readonly id?: string;
  /** Span change in CSS px required to unlock zoom (default: 10 px). */
  readonly pinchThresholdPx?: number;
  /** Minimum angle (deg) to unlock rotation (default: 8 deg). */
  readonly rotateThresholdDeg?: number;
  /** Minimum finger arc length (px) to unlock rotation at small spans (default: 14 px). */
  readonly rotateArcThresholdPx?: number;
  /** Minimum 2 * S_RMS span for valid scale/rotation (default: 20 px). */
  readonly minSpanPx?: number;
  /** Allow staggered promotion from 1 finger even after grace elapsed (default: true). */
  readonly allowDynamicPromotion?: boolean;
  readonly onTransform?: (payload: PinchRotatePayload) => void;
}

export class PinchRotateRecognizer implements GestureRecognizer {
  readonly id: string;
  readonly isDiscrete = false;
  state: RecognizerState = 'possible';
  onStateChange?: (recognizer: GestureRecognizer, state: RecognizerState, payload?: unknown) => void;

  private readonly pinchThresholdPx: number;
  private readonly rotateThresholdRad: number;
  private readonly rotateArcThresholdPx: number;
  private readonly allowDynamicPromotion: boolean;
  private readonly onTransform?: (payload: PinchRotatePayload) => void;

  private readonly geometry: MultiTouchGeometry;
  private initialSpan = 0;
  private accumRotRad = 0;
  private scaleUnlocked = false;
  private rotateUnlocked = false;
  private prevFocalX = 0;
  private prevFocalY = 0;

  constructor(options: PinchRotateOptions = {}) {
    this.id = options.id ?? 'pinch-rotate';
    this.pinchThresholdPx = options.pinchThresholdPx ?? 10;
    this.rotateThresholdRad = ((options.rotateThresholdDeg ?? 8) * Math.PI) / 180;
    this.rotateArcThresholdPx = options.rotateArcThresholdPx ?? 14;
    this.allowDynamicPromotion = options.allowDynamicPromotion ?? true;
    this.onTransform = options.onTransform;
    this.geometry = new MultiTouchGeometry(options.minSpanPx ?? 20);
  }

  process(event: SessionEvent): void {
    const frame = this.geometry.update(event.active.values());

    if (event.phase === 'start') {
      if (frame.count >= 2 && (this.state === 'possible' || this.allowDynamicPromotion)) {
        if (this.state === 'possible') {
          this.initialSpan = frame.span;
          this.accumRotRad = 0;
          this.scaleUnlocked = false;
          this.rotateUnlocked = false;
        }
        this.prevFocalX = frame.centroidX;
        this.prevFocalY = frame.centroidY;
      }
      return;
    }

    if (event.phase === 'move') {
      if (frame.count < 2) return;

      if (!this.scaleUnlocked && Math.abs(frame.span - this.initialSpan) >= this.pinchThresholdPx) {
        this.scaleUnlocked = true;
      }

      this.accumRotRad += frame.stepRotationRad;
      const arcPx = Math.abs(this.accumRotRad) * frame.rmsSpan;
      if (
        !this.rotateUnlocked &&
        Math.abs(this.accumRotRad) >= this.rotateThresholdRad &&
        arcPx >= this.rotateArcThresholdPx
      ) {
        this.rotateUnlocked = true;
      }

      if (!this.scaleUnlocked && !this.rotateUnlocked) {
        this.prevFocalX = frame.centroidX;
        this.prevFocalY = frame.centroidY;
        return;
      }

      const nextPhase = this.state === 'possible' ? 'began' : 'changed';
      this.state = nextPhase;
      const payload: PinchRotatePayload = {
        state: nextPhase,
        focalX: frame.centroidX,
        focalY: frame.centroidY,
        prevFocalX: this.prevFocalX,
        prevFocalY: this.prevFocalY,
        scaleUnlocked: this.scaleUnlocked,
        rotateUnlocked: this.rotateUnlocked,
        stepScale: this.scaleUnlocked ? frame.stepScale : 1,
        stepRotationRad: this.rotateUnlocked ? frame.stepRotationRad : 0,
        scale: this.scaleUnlocked ? frame.scale : 1,
        rotationRad: this.rotateUnlocked ? frame.rotationRad : 0,
      };
      this.prevFocalX = frame.centroidX;
      this.prevFocalY = frame.centroidY;
      this.onStateChange?.(this, nextPhase, payload);
      this.onTransform?.(payload);
      return;
    }

    if (event.phase === 'end' || event.phase === 'cancel') {
      if (frame.count >= 2) {
        // Still 2+ contacts down (e.g., 3 -> 2): rebase focal point seamlessly.
        this.prevFocalX = frame.centroidX;
        this.prevFocalY = frame.centroidY;
        return;
      }
      if (this.state === 'began' || this.state === 'changed') {
        const finalState = event.phase === 'cancel' ? 'cancelled' : 'ended';
        this.state = finalState;
        const payload: PinchRotatePayload = {
          state: finalState,
          focalX: this.prevFocalX,
          focalY: this.prevFocalY,
          prevFocalX: this.prevFocalX,
          prevFocalY: this.prevFocalY,
          scaleUnlocked: this.scaleUnlocked,
          rotateUnlocked: this.rotateUnlocked,
          stepScale: 1,
          stepRotationRad: 0,
          scale: frame.scale,
          rotationRad: frame.rotationRad,
        };
        this.onStateChange?.(this, finalState, payload);
        this.onTransform?.(payload);
      } else if (frame.count === 0 && this.state === 'possible') {
        this.state = 'failed';
        this.onStateChange?.(this, 'failed');
      }
      if (frame.count === 0) {
        this.reset();
      }
    }
  }

  cancel(): void {
    this.reset();
    this.state = 'cancelled';
  }

  reset(): void {
    this.state = 'possible';
    this.initialSpan = 0;
    this.accumRotRad = 0;
    this.scaleUnlocked = false;
    this.rotateUnlocked = false;
    this.geometry.reset();
  }
}
```

### 24.5.6 One-Handed QuickScale — Tap-and-a-Half (`QuickScaleRecognizer`)

Critical for one-handed map/image zoom (Google Maps, Apple Maps, Android `ScaleGestureDetector` quick-scale) and single-pointer **WCAG 2.2 SC 2.5.1** accessibility compliance (§1, §7, §19):
- User taps once, releases, quickly presses down a second time (`40..300 ms`), and **drags vertically** without lifting.
- Supports two response curves:
  - **`exponential` (default, Google/Apple Maps feel):** $\text{scale} = 2^{\Delta y / S}$ (dragging down by `sensitivityPx = 180` doubles zoom; dragging up halves zoom; scale changes feel perceptually uniform at every zoom level!).
  - **`linear-span` (AOSP `ScaleGestureDetector` anchored mode):** virtual span $= 2|\Delta y|$ relative to initial span `minSpanPx`, giving $\text{scale} = \max(s_{\min}, 1 + \Delta y / S)$.

```mermaid
stateDiagram-v2
    [*] --> Possible
    state "First Tap Down" as FirstDown
    state "Wait Second Down (40..300 ms)" as WaitSecond
    state "Second Down Armed" as SecondDown
    state "Zooming Around Anchor" as Zooming
    Possible --> FirstDown : pointerdown
    FirstDown --> WaitSecond : pointerup within slop
    FirstDown --> Failed : dist > slop or hold > 250 ms
    WaitSecond --> SecondDown : pointerdown (40..300 ms within 100 px)
    WaitSecond --> Failed : timeout > 300 ms or bounce < 40 ms
    SecondDown --> Zooming : abs(dy) > slop and in vertical cone
    SecondDown --> Failed : horizontal escape or pointerup (that was double-tap)
    Zooming --> Zooming : pointermove updates anchored scale
    Zooming --> Ended : pointerup
    Zooming --> Cancelled : pointercancel
    Ended --> [*]
    Cancelled --> [*]
    Failed --> [*]
```

```ts
export interface QuickScalePayload {
  readonly state: 'began' | 'changed' | 'ended' | 'cancelled';
  /** Fixed screen anchor (first/second tap point) pinned during one-handed zoom. */
  readonly anchorX: number;
  readonly anchorY: number;
  readonly scale: number;
  readonly stepScale: number;
  readonly deltaY: number;
}

export interface QuickScaleOptions {
  readonly id?: string;
  readonly curve?: 'exponential' | 'linear-span';
  /** Pixels of vertical drag to double scale (exponential) or add +1x (linear-span). Default: 180. */
  readonly sensitivityPx?: number;
  /** Invert direction so dragging UP zooms in (default: false = down zooms in, Maps convention). */
  readonly invertY?: boolean;
  readonly touchSlopPx?: number;
  readonly doubleTapSlopPx?: number;
  readonly maxConeAngleDeg?: number;
  readonly onQuickScale?: (payload: QuickScalePayload) => void;
}

export class QuickScaleRecognizer implements GestureRecognizer {
  readonly id: string;
  readonly isDiscrete = false;
  state: RecognizerState = 'possible';
  onStateChange?: (recognizer: GestureRecognizer, state: RecognizerState, payload?: unknown) => void;

  private readonly curve: 'exponential' | 'linear-span';
  private readonly sensitivityPx: number;
  private readonly sign: number;
  private readonly slopPx: number;
  private readonly doubleTapSlopPx: number;
  private readonly maxConeTan: number;
  private readonly onQuickScale?: (payload: QuickScalePayload) => void;

  private phase: 'idle' | 'first-down' | 'await-second' | 'second-down' | 'zooming' = 'idle';
  private pointerId: number | null = null;
  private anchorX = 0;
  private anchorY = 0;
  private downTime = 0;
  private firstUpTime = -Infinity;
  private startY = 0;
  private prevScale = 1;
  private waitTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: QuickScaleOptions = {}) {
    this.id = options.id ?? 'quick-scale';
    this.curve = options.curve ?? 'exponential';
    this.sensitivityPx = options.sensitivityPx ?? 180;
    this.sign = options.invertY ? -1 : 1;
    this.slopPx = options.touchSlopPx ?? 8;
    this.doubleTapSlopPx = options.doubleTapSlopPx ?? 100;
    this.maxConeTan = Math.tan(((options.maxConeAngleDeg ?? 35) * Math.PI) / 180);
    this.onQuickScale = options.onQuickScale;
  }

  process(event: SessionEvent): void {
    const p = event.changed;

    if (event.phase === 'start') {
      if (event.active.size > 1) {
        this.abort();
        return;
      }
      if (this.phase === 'idle') {
        this.state = 'possible';
        this.phase = 'first-down';
        this.pointerId = p.pointerId;
        this.anchorX = p.clientX;
        this.anchorY = p.clientY;
        this.downTime = event.timeStamp;
      } else if (this.phase === 'await-second') {
        this.clearTimer();
        const gap = event.timeStamp - this.firstUpTime;
        const dist = Math.hypot(p.clientX - this.anchorX, p.clientY - this.anchorY);
        if (gap < 40 || gap > 300 || dist > this.doubleTapSlopPx) {
          this.abort();
          return;
        }
        this.phase = 'second-down';
        this.pointerId = p.pointerId;
        this.anchorX = p.clientX;
        this.anchorY = p.clientY;
        this.startY = p.clientY;
        this.prevScale = 1;
      }
      return;
    }

    if (p.pointerId !== this.pointerId) return;

    if (event.phase === 'move') {
      if (this.phase === 'first-down') {
        if (
          Math.hypot(p.clientX - this.anchorX, p.clientY - this.anchorY) > this.slopPx ||
          event.timeStamp - this.downTime > 250
        ) {
          this.abort();
        }
        return;
      }
      if (this.phase === 'second-down') {
        const dx = Math.abs(p.clientX - this.anchorX);
        const dy = Math.abs(p.clientY - this.anchorY);
        if (Math.hypot(dx, dy) <= this.slopPx) return;
        if (dx > dy * this.maxConeTan) {
          this.abort(); // Horizontal drag escapes vertical zoom cone.
          return;
        }
        this.phase = 'zooming';
        this.startY = p.clientY; // Subtract initial slop for zero snap!
        this.prevScale = 1;
        this.state = 'began';
        this.emit('began', 0, 1, 1);
        return;
      }
      if (this.phase === 'zooming') {
        const dy = (p.clientY - this.startY) * this.sign;
        const rawScale =
          this.curve === 'exponential'
            ? Math.pow(2, dy / this.sensitivityPx)
            : Math.max(0.1, 1 + dy / this.sensitivityPx);
        const stepScale = rawScale / this.prevScale;
        this.prevScale = rawScale;
        this.state = 'changed';
        this.emit('changed', dy, rawScale, stepScale);
      }
      return;
    }

    if (event.phase === 'end') {
      this.pointerId = null;
      if (this.phase === 'first-down') {
        if (event.timeStamp - this.downTime <= 250) {
          this.phase = 'await-second';
          this.firstUpTime = event.timeStamp;
          this.waitTimer = setTimeout(() => this.abort(), 300);
        } else {
          this.abort();
        }
      } else if (this.phase === 'zooming') {
        this.state = 'ended';
        this.emit('ended', (p.clientY - this.startY) * this.sign, this.prevScale, 1);
        this.phase = 'idle';
      } else {
        // Released during 'second-down' without dragging -> let DoubleTap win!
        this.abort();
      }
      return;
    }

    if (event.phase === 'cancel') {
      this.abort();
    }
  }

  cancel(): void {
    this.abort();
  }

  reset(): void {
    this.clearTimer();
    this.phase = 'idle';
    this.pointerId = null;
    this.prevScale = 1;
    this.state = 'possible';
  }

  private emit(
    state: QuickScalePayload['state'],
    deltaY: number,
    scale: number,
    stepScale: number,
  ): void {
    const payload: QuickScalePayload = {
      state,
      anchorX: this.anchorX,
      anchorY: this.anchorY,
      scale,
      stepScale,
      deltaY,
    };
    this.onStateChange?.(this, state, payload);
    this.onQuickScale?.(payload);
  }

  private abort(): void {
    this.clearTimer();
    this.pointerId = null;
    if (this.phase === 'zooming') {
      this.state = 'cancelled';
      this.emit('cancelled', 0, this.prevScale, 1);
    } else if (this.state === 'possible') {
      this.state = 'failed';
      this.onStateChange?.(this, 'failed');
    }
    this.phase = 'idle';
  }

  private clearTimer(): void {
    if (this.waitTimer !== null) {
      clearTimeout(this.waitTimer);
      this.waitTimer = null;
    }
  }
}
```

### 24.5.7 Disambiguation Engine: Topological `requireFailure` DAG vs. Competitive Gesture Arena

Two industry architectures dominate multi-recognizer arbitration (§3, §8):

| Dimension | Declarative `requireFailure` / `recognizeWith` DAG (UIKit / RNGH style) | Competitive `GestureArena` (Flutter style) |
| :--- | :--- | :--- |
| **Conflict Model** | Explicit directed edges: `A.requireFailure(B)` delays `A` until `B` fails; `recognizeWith(A, B)` allows simultaneous active recognition. | All recognizers touching a pointer join an arena; first to declare `accept()` wins immediately and rejects all others (unless explicit sweep). |
| **Simultaneous Gestures** | Native first-class symmetric relation (`pinch` + `rotate` + `pan`). | Requires separate composite recognizer or bypassing arena. |
| **Single- vs. Double-Tap** | `singleTap.requireFailure(doubleTap)` releases `singleTap` early as soon as `doubleTap` fails (zero needless wait if finger moves). | `DoubleTap` holds arena open until timer expires, then `reject()`s so `sweep()` awards `SingleTap`. |
| **Hazard to Guard** | Dependency cycles (`A` waits on `B` waits on `A`) deadlock forever — must validate DAG with DFS on registration! | Forgotten `close()` / `sweep()` leaves a recognizer stuck holding the arena; deterministic priority order resolves ties. |
| **Best Use Case** | Rich canvases, maps, photo viewers with overlapping pinch/rotate/pan/double-tap. | Deeply nested widget trees where parent scroll views and child buttons don't hold references to each other. |

```ts
/**
 * 1) Declarative topological GestureCoordinator (requireFailure DAG + recognizeWith sets).
 */
export class GestureCoordinator {
  private readonly recognizers = new Map<string, GestureRecognizer>();
  private readonly order: GestureRecognizer[] = [];
  private readonly waitFor = new Map<string, Set<string>>();      // id -> blockers that must fail
  private readonly simultaneous = new Map<string, Set<string>>(); // symmetric adjacency
  private readonly activeIds = new Set<string>();
  private readonly pendingClaims = new Map<string, { state: RecognizerState; payload: unknown }>();
  private readonly onCommitted: (id: string, state: RecognizerState, payload: unknown) => void;

  constructor(onCommitted: (id: string, state: RecognizerState, payload: unknown) => void) {
    this.onCommitted = onCommitted;
  }

  add(recognizer: GestureRecognizer): this {
    this.recognizers.set(recognizer.id, recognizer);
    this.waitFor.set(recognizer.id, new Set());
    this.simultaneous.set(recognizer.id, new Set());
    recognizer.onStateChange = (r, st, payload) => this.handleTransition(r, st, payload);
    this.rebuildTopologicalOrder();
    return this;
  }

  /** Declare that `dependentId` may not commit until `blockerId` transitions to 'failed'. */
  requireFailure(dependentId: string, blockerId: string): this {
    if (dependentId === blockerId) {
      throw new Error(`Self-dependency cycle on recognizer "${dependentId}".`);
    }
    this.waitFor.get(dependentId)?.add(blockerId);
    if (this.hasCycle()) {
      this.waitFor.get(dependentId)?.delete(blockerId);
      throw new Error(`requireFailure cycle detected: ${dependentId} -> ${blockerId}.`);
    }
    this.rebuildTopologicalOrder();
    return this;
  }

  /** Allow `idA` and `idB` to be active simultaneously without cancelling one another. */
  recognizeWith(idA: string, idB: string): this {
    this.simultaneous.get(idA)?.add(idB);
    this.simultaneous.get(idB)?.add(idA);
    return this;
  }

  dispatch(event: SessionEvent): void {
    for (const r of this.order) {
      // Skip non-simultaneous recognizers already locked out by an active winner.
      if (this.isBlockedByActiveWinner(r.id)) continue;
      r.process(event);
    }
    if (event.active.size === 0 && this.pendingClaims.size === 0) {
      this.activeIds.clear();
    }
  }

  resetAll(): void {
    this.activeIds.clear();
    this.pendingClaims.clear();
    for (const r of this.order) r.reset();
  }

  private handleTransition(r: GestureRecognizer, state: RecognizerState, payload: unknown): void {
    if (state === 'failed') {
      this.pendingClaims.delete(r.id);
      this.flushReadyPendingClaims();
      return;
    }

    if (state === 'recognized' || state === 'began') {
      if (this.hasUnresolvedBlocker(r.id)) {
        this.pendingClaims.set(r.id, { state, payload });
        return;
      }
      this.commitClaim(r.id, state, payload);
      return;
    }

    if (state === 'changed' || state === 'ended' || state === 'cancelled') {
      if (this.activeIds.has(r.id)) {
        this.onCommitted(r.id, state, payload);
        if (state === 'ended' || state === 'cancelled') {
          this.activeIds.delete(r.id);
        }
      }
    }
  }

  private commitClaim(id: string, state: RecognizerState, payload: unknown): void {
    // Cancel any active or pending recognizers NOT permitted to run simultaneously.
    for (const other of this.order) {
      if (other.id === id) continue;
      if (this.simultaneous.get(id)?.has(other.id)) continue;
      this.pendingClaims.delete(other.id);
      if (this.activeIds.has(other.id) || other.state === 'possible') {
        this.activeIds.delete(other.id);
        other.cancel();
      }
    }

    if (state === 'began') {
      this.activeIds.add(id);
    }
    this.onCommitted(id, state, payload);
  }

  private flushReadyPendingClaims(): void {
    for (const [id, pending] of Array.from(this.pendingClaims.entries())) {
      if (!this.hasUnresolvedBlocker(id) && !this.isBlockedByActiveWinner(id)) {
        this.pendingClaims.delete(id);
        this.commitClaim(id, pending.state, pending.payload);
      }
    }
  }

  private hasUnresolvedBlocker(id: string): boolean {
    const blockers = this.waitFor.get(id);
    if (!blockers) return false;
    for (const bId of blockers) {
      const blocker = this.recognizers.get(bId);
      if (blocker && blocker.state !== 'failed') return true;
    }
    return false;
  }

  private isBlockedByActiveWinner(id: string): boolean {
    for (const winnerId of this.activeIds) {
      if (winnerId === id) continue;
      if (!this.simultaneous.get(winnerId)?.has(id)) return true;
    }
    return false;
  }

  private hasCycle(): boolean {
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const dfs = (id: string): boolean => {
      if (visiting.has(id)) return true;
      if (visited.has(id)) return false;
      visiting.add(id);
      for (const dep of this.waitFor.get(id) ?? []) {
        if (dfs(dep)) return true;
      }
      visiting.delete(id);
      visited.add(id);
      return false;
    };
    for (const id of this.recognizers.keys()) {
      if (dfs(id)) return true;
    }
    return false;
  }

  /** Process blockers before their dependents via Kahn / DFS post-order sort. */
  private rebuildTopologicalOrder(): void {
    const visited = new Set<string>();
    const sorted: GestureRecognizer[] = [];
    const visit = (id: string): void => {
      if (visited.has(id)) return;
      visited.add(id);
      for (const dep of this.waitFor.get(id) ?? []) visit(dep);
      const r = this.recognizers.get(id);
      if (r) sorted.push(r);
    };
    for (const id of this.recognizers.keys()) visit(id);
    this.order.length = 0;
    this.order.push(...sorted);
  }
}

/**
 * 2) Flutter-style Competitive GestureArena (per-pointer winner-takes-all resolution).
 */
export interface ArenaMember {
  readonly id: string;
  acceptGesture(pointerId: number): void;
  rejectGesture(pointerId: number): void;
}

export class GestureArena {
  private readonly members: ArenaMember[] = [];
  private isOpen = true;
  private isHeld = false;
  private eagerWinner: ArenaMember | null = null;
  private resolved = false;

  constructor(readonly pointerId: number) {}

  add(member: ArenaMember): void {
    if (!this.isOpen || this.resolved) return;
    this.members.push(member);
  }

  /** Seal membership after hit-test dispatch completes on pointerdown. */
  close(): void {
    this.isOpen = false;
    this.tryResolve();
  }

  /** Hold arena open past pointerup (e.g., DoubleTap waiting for second tap). */
  hold(): void {
    this.isHeld = true;
  }

  releaseHold(): void {
    this.isHeld = false;
    this.sweep();
  }

  resolve(member: ArenaMember, disposition: 'accepted' | 'rejected'): void {
    if (this.resolved) return;
    if (disposition === 'rejected') {
      const idx = this.members.indexOf(member);
      if (idx !== -1) this.members.splice(idx, 1);
      member.rejectGesture(this.pointerId);
      if (!this.isOpen) this.tryResolve();
      return;
    }

    // disposition === 'accepted'
    if (this.isOpen) {
      this.eagerWinner ??= member;
      return;
    }
    this.resolveInFavorOf(member);
  }

  /** Called on pointerup: award first remaining member (innermost target) unless held. */
  sweep(): void {
    if (this.resolved || this.isHeld) return;
    const winner = this.members[0];
    if (winner) {
      this.resolveInFavorOf(winner);
    } else {
      this.resolved = true;
    }
  }

  private tryResolve(): void {
    if (this.resolved) return;
    if (this.eagerWinner && this.members.includes(this.eagerWinner)) {
      this.resolveInFavorOf(this.eagerWinner);
    } else if (this.members.length === 1) {
      this.resolveInFavorOf(this.members[0]!);
    } else if (this.members.length === 0) {
      this.resolved = true;
    }
  }

  private resolveInFavorOf(winner: ArenaMember): void {
    this.resolved = true;
    for (const m of this.members) {
      if (m !== winner) m.rejectGesture(this.pointerId);
    }
    this.members.length = 0;
    winner.acceptGesture(this.pointerId);
  }
}
```

---

## 24.6 Six Complete Production UI Pattern Recipes

Every recipe below pairs **semantic HTML + ARIA**, **defensive cross-browser CSS**, **strictly typed TypeScript** built strictly on the standalone modules in §24.1–24.5, and **mandatory WCAG 2.2 Level A / AA non-gesture alternatives** (`SC 2.5.1` Pointer Gestures, `SC 2.5.2` Pointer Cancellation, `SC 2.5.7` Dragging Movements, `SC 2.5.8` Target Size ≥ `24 × 24 CSS px` minimum / `44 × 44 CSS px` recommended).

---

### Recipe A: Nested Scrollable Multi-Detent Bottom Sheet

**Key Engineering Problems Solved:**
1. **Scroll-to-drag handoff:** Dragging down inside `.sheet-scroll` scrolls content while `scrollTop > 0`, and seamlessly transitions into dragging the sheet downward once `scrollTop <= 0` — without the user lifting their finger! Dragging the top `.sheet-handle` *always* moves the sheet (`touch-action: none`).
2. **Velocity-projected detents:** On release, project resting Y using `projectDecay(vy, DECELERATION_FAST)` and snap to the nearest detent via an analytical WWDC23 spring preserving exact release velocity!
3. **Zero-jump mid-overscroll grab:** When pulled above the highest detent (`minY`), apply hyperbolic `rubberBand()`; if grabbed again mid-bounce, call `rubberBandInverse()` to convert visual offset into continuous virtual drag distance.
4. **Virtual keyboard (OSK) & dynamic viewport safety:** Size sheet against `svh` (stable against URL-bar thrash, §13.6.3) and track `window.visualViewport` `resize`/`scroll` offsets so the sheet floats cleanly above the OSK even under default `interactive-widget=resizes-visual` (incl. Safari iOS).
5. **WCAG 2.2 SC 2.5.7 fallback:** Explicit single-tap detent toggle buttons (`Peek` / `Half` / `Full` / `Close`) + `Escape` dismiss + `role="dialog"` / `aria-modal="true"`.

```html
<div class="sheet-backdrop" hidden>
  <section
    class="sheet"
    role="dialog"
    aria-modal="true"
    aria-labelledby="sheet-title"
    tabindex="-1"
  >
    <header class="sheet-handle">
      <div class="sheet-pill" aria-hidden="true"></div>
      <div class="sheet-header-row">
        <h2 id="sheet-title">Details</h2>
        <div class="sheet-controls" role="group" aria-label="Sheet size">
          <button type="button" data-sheet-detent="0" aria-label="Expand sheet">Expand</button>
          <button type="button" data-sheet-detent="1" aria-label="Half height">Half</button>
          <button type="button" data-sheet-close aria-label="Close sheet">Close</button>
        </div>
      </div>
    </header>
    <div class="sheet-scroll">
      <!-- Scrollable body content -->
    </div>
  </section>
</div>
```

```css
.sheet-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgb(0 0 0 / 0.45);
  overflow: hidden;
  overscroll-behavior: contain; /* Chrome 144+, Firefox 150+ */
  touch-action: none;           /* Essential fallback for Safari iOS (WebKit Bug 243452) */
}

.sheet {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  height: 92svh;                /* Stable viewport height avoids mid-scroll URL-bar relayout */
  display: flex;
  flex-direction: column;
  background: var(--surface, #fff);
  border-radius: 20px 20px 0 0;
  padding-bottom: env(safe-area-inset-bottom, 0px);
  will-change: transform;
  transform: translate3d(0, var(--sheet-y, 100%), 0);
}

.sheet-handle {
  flex: none;
  padding: 10px 16px 12px;
  touch-action: none;           /* Handle always drives sheet drag directly */
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  cursor: grab;
}

.sheet-controls button {
  min-width: 44px;
  min-height: 44px;             /* Exceeds WCAG 2.2 SC 2.5.8 (24px) & meets SC 2.5.5 (44px) */
  touch-action: manipulation;
}

.sheet-scroll {
  flex: 1 1 auto;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  -webkit-overflow-scrolling: touch;
  touch-action: pan-y;          /* Exact pan-y enables native vertical scroll & WebKit Layer 2 checks */
}
```

```ts
import { PointerSession, type SessionEvent } from './pointer_session';
import { VelocityTracker1D } from './velocity_tracker';
import {
  DECELERATION_FAST,
  Spring,
  SpringRunner,
  projectDecay,
  rubberBand,
  rubberBandInverse,
} from './physics_and_filters';

export interface BottomSheetOptions {
  /** Detent ratios from top of sheet (0 = fully open, 0.5 = half, 0.8 = peek). Sorted asc. */
  readonly detentRatios?: readonly number[];
  /** Dismiss if projected Y exceeds `sheetHeight * dismissRatio` (default: 0.88). */
  readonly dismissRatio?: number;
  readonly onClose?: () => void;
  readonly onDetentChange?: (index: number) => void;
}

export class BottomSheetController {
  private readonly backdrop: HTMLElement;
  private readonly sheet: HTMLElement;
  private readonly handle: HTMLElement;
  private readonly scroller: HTMLElement;
  private readonly detentRatios: readonly number[];
  private readonly dismissRatio: number;
  private readonly onClose?: () => void;
  private readonly onDetentChange?: (index: number) => void;

  private readonly handleSession: PointerSession;
  private readonly bodySession: PointerSession;
  private readonly velocity = new VelocityTracker1D({ strategy: 'impulse' });
  private readonly runner = new SpringRunner();
  private readonly abort = new AbortController();

  private sheetHeight = 600;
  private currentY = 600;
  private virtualStartY = 0;
  private dragStartClientY = 0;
  private draggingSheet = false;
  private bodyPointerId: number | null = null;
  private activeDetentIndex = 1;
  private keyboardInsetPx = 0;

  constructor(backdrop: HTMLElement, options: BottomSheetOptions = {}) {
    this.backdrop = backdrop;
    this.sheet = backdrop.querySelector('.sheet') as HTMLElement;
    this.handle = backdrop.querySelector('.sheet-handle') as HTMLElement;
    this.scroller = backdrop.querySelector('.sheet-scroll') as HTMLElement;
    this.detentRatios = [...(options.detentRatios ?? [0, 0.45, 0.78])].sort((a, b) => a - b);
    this.dismissRatio = options.dismissRatio ?? 0.88;
    this.onClose = options.onClose;
    this.onDetentChange = options.onDetentChange;

    this.handleSession = new PointerSession(this.handle, {
      capturePointers: true,
      onPointer: (e) => this.onHandlePointer(e),
    });

    // Body session does NOT capture pointers so native scroll works seamlessly when scrollTop > 0.
    this.bodySession = new PointerSession(this.scroller, {
      capturePointers: false,
      onPointer: (e) => this.onBodyPointer(e),
    });

    this.bindControlsAndViewport();
    this.measure();
  }

  open(detentIndex = 1): void {
    this.backdrop.hidden = false;
    this.measure();
    this.setVisualY(this.sheetHeight);
    this.snapToDetent(detentIndex, 0);
    this.sheet.focus({ preventScroll: true });
  }

  close(initialVelocityPxPerSec = 0): void {
    const spring = Spring.fromDurationBounce(0.32, 0);
    this.runner.start(spring, this.currentY, this.sheetHeight, initialVelocityPxPerSec, (st) => {
      this.setVisualY(st.value);
      if (st.settled) {
        this.backdrop.hidden = true;
        this.onClose?.();
      }
    });
  }

  snapToDetent(index: number, velocityPxPerSec = 0): void {
    const clampedIdx = Math.max(0, Math.min(this.detentRatios.length - 1, index));
    this.activeDetentIndex = clampedIdx;
    const targetY = this.getDetentY(clampedIdx);
    const spring = Spring.fromDurationBounce(0.38, 0.12); // Subtle snappy spring
    this.runner.start(spring, this.currentY, targetY, velocityPxPerSec, (st) => {
      this.setVisualY(st.value);
    });
    this.onDetentChange?.(clampedIdx);
  }

  destroy(): void {
    this.runner.stop();
    this.handleSession.destroy();
    this.bodySession.destroy();
    this.abort.abort();
  }

  private getDetentY(index: number): number {
    return this.detentRatios[index]! * this.sheetHeight;
  }

  private measure(): void {
    const rect = this.sheet.getBoundingClientRect();
    if (rect.height > 0) this.sheetHeight = rect.height;
  }

  private setVisualY(y: number): void {
    this.currentY = y;
    const liftedY = y - this.keyboardInsetPx;
    this.sheet.style.transform = `translate3d(0, ${liftedY.toFixed(2)}px, 0)`;
    const progress = 1 - Math.max(0, Math.min(1, y / Math.max(1, this.sheetHeight)));
    this.backdrop.style.backgroundColor = `rgb(0 0 0 / ${(0.45 * progress).toFixed(3)})`;
  }

  private beginSheetDrag(clientY: number, timeStamp: number): void {
    this.runner.interrupt();
    this.measure();
    const minY = this.getDetentY(0);
    // Exact inverse rubber-band guarantees zero jump if user grabs sheet mid-overscroll!
    this.virtualStartY =
      this.currentY < minY
        ? minY + rubberBandInverse(this.currentY - minY, this.sheetHeight)
        : this.currentY;
    this.dragStartClientY = clientY;
    this.draggingSheet = true;
    this.velocity.clear();
    this.velocity.addSample(timeStamp, clientY);
  }

  private updateSheetDrag(clientY: number, timeStamp: number): void {
    this.velocity.addSample(timeStamp, clientY);
    const rawY = this.virtualStartY + (clientY - this.dragStartClientY);
    const minY = this.getDetentY(0);
    const visualY = rawY < minY ? minY + rubberBand(rawY - minY, this.sheetHeight) : rawY;
    this.setVisualY(visualY);
  }

  private finishSheetDrag(clientY: number, timeStamp: number, cancelled: boolean): void {
    if (!this.draggingSheet) return;
    this.draggingSheet = false;
    this.scroller.style.overflowY = 'auto';

    if (cancelled) {
      this.snapToDetent(this.activeDetentIndex, 0);
      return;
    }

    this.velocity.addSample(timeStamp, clientY, true);
    const vy = this.velocity.getVelocityPerSec('impulse', timeStamp);
    const projectedY = this.currentY + projectDecay(vy, DECELERATION_FAST);

    if (projectedY > this.sheetHeight * this.dismissRatio) {
      this.close(vy);
      return;
    }

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.detentRatios.length; i++) {
      const d = Math.abs(projectedY - this.getDetentY(i));
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    this.snapToDetent(bestIdx, vy);
  }

  private onHandlePointer(e: SessionEvent): void {
    if (e.phase === 'start' && e.active.size === 1) {
      this.beginSheetDrag(e.changed.clientY, e.timeStamp);
    } else if (e.phase === 'move' && this.draggingSheet) {
      this.updateSheetDrag(e.changed.clientY, e.timeStamp);
    } else if ((e.phase === 'end' || e.phase === 'cancel') && e.active.size === 0) {
      this.finishSheetDrag(e.changed.clientY, e.timeStamp, e.phase === 'cancel');
    }
  }

  private onBodyPointer(e: SessionEvent): void {
    if (e.phase === 'start' && e.active.size === 1) {
      this.bodyPointerId = e.changed.pointerId;
      this.dragStartClientY = e.changed.clientY;
      this.draggingSheet = false;
      return;
    }
    if (e.changed.pointerId !== this.bodyPointerId) return;

    if (e.phase === 'move') {
      const dy = e.changed.clientY - this.dragStartClientY;
      const atTop = this.scroller.scrollTop <= 0;
      const expanded = this.currentY <= this.getDetentY(0) + 1;

      if (!this.draggingSheet) {
        // Handoff: pulling down at scrollTop === 0, OR pushing up while sheet is not yet expanded.
        if ((atTop && dy > 6) || (!expanded && dy < -6)) {
          this.scroller.style.overflowY = 'hidden';
          this.beginSheetDrag(e.changed.clientY, e.timeStamp);
        }
      } else {
        // Reverse handoff: if user pushed sheet back to expanded top and keeps dragging up, yield to scroll.
        const rawY = this.virtualStartY + (e.changed.clientY - this.dragStartClientY);
        if (rawY < this.getDetentY(0) && this.scroller.scrollHeight > this.scroller.clientHeight) {
          this.setVisualY(this.getDetentY(0));
          this.draggingSheet = false;
          this.scroller.style.overflowY = 'auto';
          return;
        }
        this.updateSheetDrag(e.changed.clientY, e.timeStamp);
      }
      return;
    }

    if (e.phase === 'end' || e.phase === 'cancel') {
      this.bodyPointerId = null;
      this.finishSheetDrag(e.changed.clientY, e.timeStamp, e.phase === 'cancel');
    }
  }

  private bindControlsAndViewport(): void {
    const { signal } = this.abort;

    this.backdrop.addEventListener(
      'click',
      (e) => {
        if (e.target === this.backdrop) this.close();
      },
      { signal },
    );

    this.backdrop.querySelectorAll<HTMLButtonElement>('[data-sheet-detent]').forEach((btn) => {
      btn.addEventListener(
        'click',
        () => this.snapToDetent(Number(btn.dataset.sheetDetent ?? 0)),
        { signal },
      );
    });

    this.backdrop.querySelector('[data-sheet-close]')?.addEventListener(
      'click',
      () => this.close(),
      { signal },
    );

    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && !this.backdrop.hidden) this.close();
      },
      { signal },
    );

    // Keep sheet inputs above the on-screen keyboard under interactive-widget=resizes-visual.
    const vv = window.visualViewport;
    if (vv) {
      const updateInset = (): void => {
        const occluded = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
        this.keyboardInsetPx = occluded > 40 ? occluded : 0;
        if (!this.backdrop.hidden) this.setVisualY(this.currentY);
      };
      vv.addEventListener('resize', updateInset, { signal });
      vv.addEventListener('scroll', updateInset, { signal });
    }
  }
}
```

---

### Recipe B: Swipe-to-Dismiss / Swipe-to-Reveal List Row

**Key Engineering Problems Solved:**
1. **Exact `touch-action: pan-y`:** Vertical page scrolling stays 100% compositor-driven (note: avoid `pan-y pinch-zoom` on Safari where WebKit Layer 2 swipe recognizers check exact equality `== PanY`, §11!).
2. **Three-factor commit logic:** Commit dismiss if **either** `|offsetX| >= width * 0.45` **or** escape velocity `vx < -650 px/s` with `|offsetX| >= 28 px` — **UNLESS** the user reversed direction right before lift-off (`vx > +120 px/s`, direction-reversal abort!).
3. **Mid-state reveal tray (`-96 px`)** plus accessible inline Delete button (WCAG 2.2 **SC 2.5.7**) and reversible **Undo toast** (`role="status"`, `aria-live="polite"`, WCAG 2.2 **SC 2.5.2**).

```html
<li class="swipe-row" data-row-id="msg-42">
  <div class="swipe-actions" aria-hidden="true">
    <span class="swipe-action-label">Archive</span>
  </div>
  <div class="swipe-foreground">
    <span class="swipe-text">Quarterly design review notes</span>
    <!-- Mandatory WCAG 2.2 SC 2.5.7 single-pointer alternative -->
    <button type="button" class="row-archive-btn" aria-label="Archive Quarterly design review notes">
      Archive
    </button>
  </div>
</li>
<div class="undo-toast" role="status" aria-live="polite" hidden></div>
```

```css
.swipe-row {
  position: relative;
  overflow: hidden;
  border-bottom: 1px solid #e5e7eb;
}

.swipe-actions {
  position: absolute;
  inset: 0;
  display: flex;
  justify-content: flex-end;
  align-items: center;
  padding-inline: 20px;
  background: #dc2626;
  color: #fff;
  font-weight: 600;
}

.swipe-foreground {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  background: #fff;
  touch-action: pan-y; /* Compositor owns vertical scroll; JS owns horizontal swipe */
  -webkit-user-select: none;
  user-select: none;
  will-change: transform;
}

.row-archive-btn {
  min-width: 44px;
  min-height: 44px;
  touch-action: manipulation;
}
```

```ts
import { PointerSession } from './pointer_session';
import { PanRecognizer } from './gesture_recognizers'; // From §24.5.3
import { Spring, SpringRunner, rubberBand } from './physics_and_filters';

export interface SwipeRowOptions {
  readonly revealWidthPx?: number;
  readonly dismissRatio?: number;
  readonly escapeVelocityPxPerSec?: number;
  readonly reversalAbortVelocityPxPerSec?: number;
  readonly onDismiss: (row: HTMLElement, undo: () => void) => void;
}

export class SwipeDismissRow {
  private readonly row: HTMLElement;
  private readonly fg: HTMLElement;
  private readonly opts: Required<SwipeRowOptions>;
  private readonly session: PointerSession;
  private readonly pan: PanRecognizer;
  private readonly runner = new SpringRunner();
  private readonly abort = new AbortController();

  private offsetX = 0;
  private startOffsetX = 0;

  constructor(row: HTMLElement, options: SwipeRowOptions) {
    this.row = row;
    this.fg = row.querySelector('.swipe-foreground') as HTMLElement;
    this.opts = {
      revealWidthPx: options.revealWidthPx ?? 96,
      dismissRatio: options.dismissRatio ?? 0.45,
      escapeVelocityPxPerSec: options.escapeVelocityPxPerSec ?? 650,
      reversalAbortVelocityPxPerSec: options.reversalAbortVelocityPxPerSec ?? 120,
      onDismiss: options.onDismiss,
    };

    this.pan = new PanRecognizer({
      axis: 'x',
      touchSlopPx: 10,
      slopBlendPx: 14,
      lockAngleDeg: 30,
      onPan: (p) => {
        const width = Math.max(1, this.row.getBoundingClientRect().width);
        if (p.state === 'began') {
          this.runner.interrupt();
          this.startOffsetX = this.offsetX;
        }
        if (p.state === 'began' || p.state === 'changed') {
          const raw = this.startOffsetX + p.deltaX;
          // Rubber-band resisting right-pull past resting position (0).
          const next = raw > 0 ? rubberBand(raw, width * 0.25) : raw;
          this.setOffset(next);
        } else if (p.state === 'cancelled') {
          this.springTo(0, 0);
        } else if (p.state === 'ended') {
          this.resolveRelease(width, p.velocityX);
        }
      },
    });

    this.session = new PointerSession(this.fg, {
      capturePointers: false, // Allow browser vertical scroll to cancel cleanly via pointercancel
      onPointer: (e) => {
        // Never hijack taps directly starting on the fallback button.
        if (e.phase === 'start' && (e.changed.target as Element | null)?.closest('button')) {
          return;
        }
        this.pan.process(e);
      },
    });

    this.row.querySelector('.row-archive-btn')?.addEventListener(
      'click',
      () => this.commitDismiss(-800),
      { signal: this.abort.signal },
    );
  }

  private resolveRelease(width: number, vx: number): void {
    // Direction-reversal abort: if user is actively flicking BACK right, cancel dismiss!
    if (vx > this.opts.reversalAbortVelocityPxPerSec) {
      this.springTo(0, vx);
      return;
    }

    const distLeft = -this.offsetX;
    const passedDistance = distLeft >= width * this.opts.dismissRatio;
    const passedEscapeVelocity = vx <= -this.opts.escapeVelocityPxPerSec && distLeft >= 28;

    if (passedDistance || passedEscapeVelocity) {
      this.commitDismiss(vx);
    } else if (distLeft >= this.opts.revealWidthPx * 0.5) {
      this.springTo(-this.opts.revealWidthPx, vx);
    } else {
      this.springTo(0, vx);
    }
  }

  private commitDismiss(vx: number): void {
    const width = Math.max(1, this.row.getBoundingClientRect().width);
    const spring = Spring.fromDurationBounce(0.28, 0);
    this.runner.start(spring, this.offsetX, -width - 16, vx, (st) => {
      this.setOffset(st.value);
      if (st.settled) {
        this.row.hidden = true;
        this.opts.onDismiss(this.row, () => {
          this.row.hidden = false;
          this.springTo(0, 0);
        });
      }
    });
  }

  private springTo(target: number, vx: number): void {
    this.runner.start(Spring.fromDurationBounce(0.32, 0.1), this.offsetX, target, vx, (st) => {
      this.setOffset(st.value);
    });
  }

  private setOffset(x: number): void {
    this.offsetX = x;
    this.fg.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
  }

  destroy(): void {
    this.runner.stop();
    this.session.destroy();
    this.abort.abort();
  }
}
```

---

### Recipe C: Pull-to-Refresh Container

**Key Engineering Problems Solved:**
1. **Suppresses native browser PTR collision:** Applies `overscroll-behavior-y: contain` on the scroll root (and warns about Safari iOS PTR nuances, §13.2.7).
2. **Progressive hyperbolic resistance + detent hysteresis:** Arm refresh when pulled distance reaches `armThresholdPx = 72 px`, firing a single guarded haptic tick (`navigator.vibrate?.(10)` — note iOS Safari lacks the Vibration API, §18); **disarm (rebound rejection)** only if pulled back below `disarmThresholdPx = 56 px` (`16 px` hysteresis prevents buzzing right on the threshold!).
3. **Accessible equivalent:** Dedicated Refresh button + `aria-busy` + polite status region announcement.

```html
<div class="ptr-shell">
  <div class="ptr-toolbar">
    <button type="button" class="ptr-refresh-btn">Refresh feed</button>
    <span class="ptr-status" role="status" aria-live="polite"></span>
  </div>
  <div class="ptr-indicator" aria-hidden="true">Pull to refresh</div>
  <div class="ptr-scroller" tabindex="0">
    <!-- Feed items -->
  </div>
</div>
```

```css
.ptr-shell {
  position: relative;
  height: 100svh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  overscroll-behavior-y: contain; /* Prevents Chrome/Firefox native pull-to-refresh clash */
}

.ptr-indicator {
  position: absolute;
  top: 48px;
  left: 0;
  right: 0;
  height: 56px;
  display: grid;
  place-items: center;
  opacity: 0;
  pointer-events: none;
  will-change: transform, opacity;
}

.ptr-scroller {
  flex: 1 1 auto;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  touch-action: pan-y;
  will-change: transform;
}

.ptr-refresh-btn {
  min-height: 44px;
  min-width: 44px;
  touch-action: manipulation;
}
```

```ts
import { PointerSession } from './pointer_session';
import { Spring, SpringRunner, rubberBand } from './physics_and_filters';

export class PullToRefreshController {
  private readonly scroller: HTMLElement;
  private readonly indicator: HTMLElement;
  private readonly status: HTMLElement;
  private readonly onRefresh: () => Promise<void>;
  private readonly armThresholdPx: number;
  private readonly disarmThresholdPx: number;
  private readonly restingHeightPx: number;

  private readonly session: PointerSession;
  private readonly runner = new SpringRunner();
  private readonly abort = new AbortController();

  private pulling = false;
  private armed = false;
  private refreshing = false;
  private startY = 0;
  private visualPull = 0;

  constructor(
    shell: HTMLElement,
    onRefresh: () => Promise<void>,
    options: { armPx?: number; disarmPx?: number; restingPx?: number } = {},
  ) {
    this.scroller = shell.querySelector('.ptr-scroller') as HTMLElement;
    this.indicator = shell.querySelector('.ptr-indicator') as HTMLElement;
    this.status = shell.querySelector('.ptr-status') as HTMLElement;
    this.onRefresh = onRefresh;
    this.armThresholdPx = options.armPx ?? 72;
    this.disarmThresholdPx = options.disarmPx ?? 56; // 16 px hysteresis avoids threshold chatter
    this.restingHeightPx = options.restingPx ?? 56;

    this.session = new PointerSession(this.scroller, {
      onPointer: (e) => {
        if (this.refreshing) return;
        if (e.phase === 'start' && e.active.size === 1) {
          this.startY = e.changed.clientY;
          this.pulling = false;
          this.armed = false;
        } else if (e.phase === 'move' && e.active.size === 1) {
          const dy = e.changed.clientY - this.startY;
          if (!this.pulling && this.scroller.scrollTop <= 0 && dy > 10) {
            this.pulling = true;
            this.startY = e.changed.clientY; // Subtract 10 px slop
            this.runner.interrupt();
          }
          if (this.pulling) {
            const raw = Math.max(0, e.changed.clientY - this.startY);
            const pull = rubberBand(raw, 220, 0.55);
            this.renderPull(pull);

            // Hysteretic arm/disarm state transitions with single detent haptic pulse.
            if (!this.armed && pull >= this.armThresholdPx) {
              this.armed = true;
              this.indicator.textContent = 'Release to refresh';
              if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                navigator.vibrate(10); // Best-effort Android haptic; gracefully ignored elsewhere
              }
            } else if (this.armed && pull < this.disarmThresholdPx) {
              this.armed = false;
              this.indicator.textContent = 'Pull to refresh';
            }
          }
        } else if ((e.phase === 'end' || e.phase === 'cancel') && this.pulling) {
          this.pulling = false;
          if (e.phase === 'end' && this.armed) {
            void this.triggerRefresh();
          } else {
            this.snapPull(0);
          }
          this.armed = false;
        }
      },
    });

    shell.querySelector('.ptr-refresh-btn')?.addEventListener(
      'click',
      () => void this.triggerRefresh(),
      { signal: this.abort.signal },
    );
  }

  async triggerRefresh(): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    this.scroller.setAttribute('aria-busy', 'true');
    this.indicator.textContent = 'Refreshing...';
    this.status.textContent = 'Refreshing feed';
    this.snapPull(this.restingHeightPx);

    try {
      await this.onRefresh();
      this.status.textContent = 'Feed updated';
    } catch {
      this.status.textContent = 'Refresh failed';
    } finally {
      this.refreshing = false;
      this.scroller.removeAttribute('aria-busy');
      this.indicator.textContent = 'Pull to refresh';
      this.snapPull(0);
    }
  }

  private renderPull(px: number): void {
    this.visualPull = px;
    this.scroller.style.transform = `translate3d(0, ${px.toFixed(2)}px, 0)`;
    const progress = Math.min(1, px / this.armThresholdPx);
    this.indicator.style.opacity = progress.toFixed(3);
    this.indicator.style.transform = `translate3d(0, ${(px * 0.45).toFixed(2)}px, 0)`;
  }

  private snapPull(target: number): void {
    this.runner.start(Spring.fromDurationBounce(0.32, 0), this.visualPull, target, 0, (st) => {
      this.renderPull(st.value);
    });
  }

  destroy(): void {
    this.runner.stop();
    this.session.destroy();
    this.abort.abort();
  }
}
```

---

### Recipe D: Infinite Drawing Canvas (Wet-Ink Rollback, Palm Rejection & Predicted Ink)

**Key Engineering Problems Solved:**
1. **80 ms / 18 px transactional wet-ink rollback (§19.2.2):** Touch contacts render immediately to a transient overlay canvas for zero perceived latency. If a **second touch** lands within `80 ms` and `<= 18 px` of arc length, wipe the wet-ink overlay (eliminating stray dots!) and promote seamlessly into focal-invariant 2-finger pinch/pan. **`pointerType === 'pen'` skips rollback** and commits immediately.
2. **Stylus-over-touch palm rejection cooldown (`500 ms`):** While a stylus is hovering/active—and for `500 ms` after pen lift—reject incidental `touch` strokes (resting palm) while optionally still permitting two-finger navigation once both fingers match touch separation constraints. Also reject single oversized contacts (`width > 40 || height > 40`).
3. **High-frequency coalesced + ephemeral predicted layers:** Commit every `getCoalescedEvents()` sample to the committed vector/raster canvas, and render `getPredictedEvents()` *only* onto a cleared ephemeral layer each frame (gracefully empty on Firefox due to Bug 1550461). Note iOS WebKit populates coalesced/predicted arrays only for `touchIndex === 0` (§11).
4. **Low-latency `desynchronized` feature-check:** Request `{ desynchronized: true }` only on the wet-ink overlay with safe fallback when unsupported or non-composited.
5. **iOS 15+ double-tap-and-hold magnifying loupe guard (WebKit Bug 231161):** Attach a targeted non-passive `touchstart` calling `e.preventDefault()` on the canvas surface alongside `touch-action: none`, `-webkit-user-select: none`, and `-webkit-touch-callout: none`.
6. **WCAG 2.2 SC 2.5.1 / 2.5.7 fallback:** Accessible toolbar for Zoom In / Out / Reset / Pan N-S-E-W + keyboard shortcuts (`+`, `-`, `0`, arrow keys).

```html
<div class="canvas-stage">
  <canvas class="canvas-committed" aria-label="Drawing surface" tabindex="0"></canvas>
  <canvas class="canvas-wet-ink" aria-hidden="true"></canvas>
  <div class="canvas-toolbar" role="toolbar" aria-label="Canvas navigation">
    <button type="button" data-zoom="1.25" aria-label="Zoom in">+</button>
    <button type="button" data-zoom="0.8" aria-label="Zoom out">-</button>
    <button type="button" data-pan="0,80" aria-label="Pan up">Up</button>
    <button type="button" data-pan="0,-80" aria-label="Pan down">Down</button>
    <button type="button" data-pan="80,0" aria-label="Pan left">Left</button>
    <button type="button" data-pan="-80,0" aria-label="Pan right">Right</button>
    <button type="button" data-reset aria-label="Reset view">Reset</button>
  </div>
</div>
```

```css
.canvas-stage {
  position: relative;
  width: 100%;
  height: 100svh;
  overflow: hidden;
  overscroll-behavior: none;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}

.canvas-committed,
.canvas-wet-ink {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  touch-action: none;
}

.canvas-wet-ink {
  pointer-events: none;
}

.canvas-toolbar {
  position: absolute;
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  right: 16px;
  display: flex;
  gap: 6px;
}

.canvas-toolbar button {
  min-width: 44px;
  min-height: 44px;
  touch-action: manipulation;
}
```

```ts
import { PointerSession, type PointerSample, type SessionEvent } from './pointer_session';
import {
  MultiTouchGeometry,
  applyCameraTransform,
  type Camera2D,
  type Point2D,
} from './multitouch_geometry';
import { OneEuroFilter2D } from './physics_and_filters';

interface InkPoint {
  readonly x: number; // world coordinate
  readonly y: number;
  readonly width: number;
}

const ROLLBACK_GRACE_MS = 80;
const ROLLBACK_MAX_ARC_PX = 18;
const PALM_COOLDOWN_MS = 500;
const PALM_MAX_CONTACT_PX = 40;

function createLowLatencyContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  try {
    const ctx = canvas.getContext('2d', { desynchronized: true, alpha: true });
    if (ctx) return ctx;
  } catch {
    // Fallback when desynchronized hint is rejected.
  }
  const fallback = canvas.getContext('2d');
  if (!fallback) throw new Error('2D canvas context unavailable.');
  return fallback;
}

export class InfiniteDrawingCanvas {
  private readonly stage: HTMLElement;
  private readonly committedCanvas: HTMLCanvasElement;
  private readonly wetCanvas: HTMLCanvasElement;
  private readonly committedCtx: CanvasRenderingContext2D;
  private readonly wetCtx: CanvasRenderingContext2D;

  private readonly session: PointerSession;
  private readonly geometry = new MultiTouchGeometry(16);
  private readonly filter = new OneEuroFilter2D({ minCutoff: 1.5, beta: 0.015, coupled: true });
  private readonly abort = new AbortController();

  private camera: Camera2D = { tx: 0, ty: 0, scale: 1, rotationRad: 0 };
  private readonly strokes: InkPoint[][] = [];

  private drawMode: 'idle' | 'pending-wet' | 'committed-ink' | 'navigating' = 'idle';
  private inkPointerId: number | null = null;
  private strokeStartTime = 0;
  private strokeArcPx = 0;
  private lastScreenPt: Point2D = { x: 0, y: 0 };
  private activeStroke: InkPoint[] = [];
  private lastPenActivityMs = -Infinity;
  private prevFocal: Point2D = { x: 0, y: 0 };

  constructor(stage: HTMLElement) {
    this.stage = stage;
    this.committedCanvas = stage.querySelector('.canvas-committed') as HTMLCanvasElement;
    this.wetCanvas = stage.querySelector('.canvas-wet-ink') as HTMLCanvasElement;
    const baseCtx = this.committedCanvas.getContext('2d');
    if (!baseCtx) throw new Error('2D canvas context unavailable.');
    this.committedCtx = baseCtx;
    this.wetCtx = createLowLatencyContext(this.wetCanvas);

    // Suppress iOS 15+ double-tap-and-hold magnifying loupe (WebKit Bug 231161).
    this.committedCanvas.addEventListener(
      'touchstart',
      (e) => {
        if (e.cancelable) e.preventDefault();
      },
      { passive: false, signal: this.abort.signal },
    );

    // Track stylus hover to engage palm-rejection cooldown BEFORE nib touches glass.
    this.committedCanvas.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'pen') this.lastPenActivityMs = e.timeStamp;
      },
      { signal: this.abort.signal },
    );

    this.session = new PointerSession(this.committedCanvas, {
      capturePointers: true,
      readCoalesced: true,
      readPredicted: true,
      useRawUpdate: false,
      enableTrackpadPinch: true,
      onPointer: (e) => this.handlePointer(e),
      onTrackpadPinch: (pinch) => {
        const rect = this.committedCanvas.getBoundingClientRect();
        const f = { x: pinch.clientX - rect.left, y: pinch.clientY - rect.top };
        this.camera = applyCameraTransform(
          this.camera,
          f,
          f,
          pinch.deltaScale,
          (pinch.deltaRotationDeg * Math.PI) / 180,
          0.15,
          12,
        );
        this.redrawCommitted();
      },
    });

    this.bindToolbarAndKeyboard();
    this.resize();
    window.addEventListener('resize', () => this.resize(), { signal: this.abort.signal });
  }

  private screenToWorld(screenX: number, screenY: number): Point2D {
    const dx = screenX - this.camera.tx;
    const dy = screenY - this.camera.ty;
    const cos = Math.cos(-this.camera.rotationRad);
    const sin = Math.sin(-this.camera.rotationRad);
    return {
      x: (cos * dx - sin * dy) / this.camera.scale,
      y: (sin * dx + cos * dy) / this.camera.scale,
    };
  }

  private handlePointer(e: SessionEvent): void {
    const p = e.changed;
    const rect = this.committedCanvas.getBoundingClientRect();

    if (p.pointerType === 'pen') {
      this.lastPenActivityMs = e.timeStamp;
    }

    if (e.phase === 'start') {
      // Palm rejection: ignore single touch during stylus cooldown or oversized contact patch.
      if (p.pointerType === 'touch' && e.active.size === 1) {
        const inCooldown = e.timeStamp - this.lastPenActivityMs < PALM_COOLDOWN_MS;
        const looksLikePalm = p.width > PALM_MAX_CONTACT_PX || p.height > PALM_MAX_CONTACT_PX;
        if (inCooldown || looksLikePalm) return;
      }

      // Second touch landed: rollback pending wet-ink stub and enter 2-finger pinch/pan!
      if (e.active.size >= 2 && p.pointerType === 'touch') {
        if (this.drawMode === 'pending-wet') {
          this.activeStroke = [];
          this.clearWetLayer();
        } else if (this.drawMode === 'committed-ink' && this.activeStroke.length > 0) {
          this.strokes.push(this.activeStroke);
          this.activeStroke = [];
          this.redrawCommitted();
          this.clearWetLayer();
        }
        this.drawMode = 'navigating';
        this.inkPointerId = null;
        const frame = this.geometry.update(e.active.values());
        this.prevFocal = { x: frame.centroidX - rect.left, y: frame.centroidY - rect.top };
        return;
      }

      if (e.active.size === 1) {
        this.inkPointerId = p.pointerId;
        this.filter.reset();
        this.strokeStartTime = e.timeStamp;
        this.strokeArcPx = 0;
        const sx = p.clientX - rect.left;
        const sy = p.clientY - rect.top;
        this.lastScreenPt = { x: sx, y: sy };
        this.activeStroke = [this.sampleToInkPoint(e.samples[0]!, rect)];
        // Pen & mouse commit immediately; touch starts in 80 ms transactional wet-ink buffer.
        this.drawMode = p.pointerType === 'touch' ? 'pending-wet' : 'committed-ink';
        this.renderWetLayer([]);
      }
      return;
    }

    if (e.phase === 'move') {
      if (this.drawMode === 'navigating') {
        const frame = this.geometry.update(e.active.values());
        if (frame.count >= 2) {
          const currFocal = { x: frame.centroidX - rect.left, y: frame.centroidY - rect.top };
          this.camera = applyCameraTransform(
            this.camera,
            this.prevFocal,
            currFocal,
            frame.stepScale,
            frame.stepRotationRad,
            0.15,
            12,
          );
          this.prevFocal = currFocal;
          this.redrawCommitted();
        }
        return;
      }

      if (p.pointerId !== this.inkPointerId) return;

      for (const s of e.samples) {
        const sx = s.clientX - rect.left;
        const sy = s.clientY - rect.top;
        this.strokeArcPx += Math.hypot(sx - this.lastScreenPt.x, sy - this.lastScreenPt.y);
        this.lastScreenPt = { x: sx, y: sy };
        this.activeStroke.push(this.sampleToInkPoint(s, rect));
      }

      if (
        this.drawMode === 'pending-wet' &&
        (e.timeStamp - this.strokeStartTime >= ROLLBACK_GRACE_MS ||
          this.strokeArcPx >= ROLLBACK_MAX_ARC_PX)
      ) {
        this.drawMode = 'committed-ink';
      }

      this.renderWetLayer(e.predicted.map((ps) => this.sampleToInkPoint(ps, rect)));
      return;
    }

    if (e.phase === 'end' || e.phase === 'cancel') {
      if (this.drawMode === 'navigating') {
        const frame = this.geometry.update(e.active.values());
        this.prevFocal = { x: frame.centroidX - rect.left, y: frame.centroidY - rect.top };
        if (e.active.size === 0) {
          this.drawMode = 'idle';
          this.geometry.reset();
        }
        return;
      }

      if (p.pointerId === this.inkPointerId) {
        if (e.phase === 'end' && this.activeStroke.length > 0) {
          this.strokes.push(this.activeStroke);
          this.redrawCommitted();
        }
        this.activeStroke = [];
        this.inkPointerId = null;
        this.drawMode = 'idle';
        this.clearWetLayer();
      }
    }
  }

  private sampleToInkPoint(s: PointerSample, rect: DOMRect): InkPoint {
    const smooth = this.filter.filter(s.clientX - rect.left, s.clientY - rect.top, s.timeStamp);
    const world = this.screenToWorld(smooth.x, smooth.y);
    const pressure = s.pressure > 0 ? s.pressure : 0.5;
    return { x: world.x, y: world.y, width: (1.5 + pressure * 6) / this.camera.scale };
  }

  private clearWetLayer(): void {
    this.wetCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.wetCtx.clearRect(0, 0, this.wetCanvas.width, this.wetCanvas.height);
  }

  private renderWetLayer(predicted: readonly InkPoint[]): void {
    this.clearWetLayer();
    if (this.activeStroke.length === 0) return;
    const dpr = window.devicePixelRatio || 1;
    this.applyCameraMatrix(this.wetCtx, dpr);
    this.drawPolyline(this.wetCtx, this.activeStroke, '#111827');
    if (predicted.length > 0) {
      const tail = [this.activeStroke[this.activeStroke.length - 1]!, ...predicted];
      this.drawPolyline(this.wetCtx, tail, 'rgb(17 24 39 / 0.55)');
    }
  }

  private redrawCommitted(): void {
    const dpr = window.devicePixelRatio || 1;
    this.committedCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.committedCtx.clearRect(0, 0, this.committedCanvas.width, this.committedCanvas.height);
    this.applyCameraMatrix(this.committedCtx, dpr);
    for (const stroke of this.strokes) {
      this.drawPolyline(this.committedCtx, stroke, '#111827');
    }
  }

  private applyCameraMatrix(ctx: CanvasRenderingContext2D, dpr: number): void {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(this.camera.tx, this.camera.ty);
    ctx.rotate(this.camera.rotationRad);
    ctx.scale(this.camera.scale, this.camera.scale);
  }

  private drawPolyline(ctx: CanvasRenderingContext2D, pts: readonly InkPoint[], color: string): void {
    if (pts.length === 0) return;
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = pts[0]!.width;
    ctx.beginPath();
    ctx.moveTo(pts[0]!.x, pts[0]!.y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i]!.x, pts[i]!.y);
    }
    ctx.stroke();
  }

  private resize(): void {
    const rect = this.stage.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    for (const c of [this.committedCanvas, this.wetCanvas]) {
      c.width = Math.max(1, Math.round(rect.width * dpr));
      c.height = Math.max(1, Math.round(rect.height * dpr));
    }
    this.redrawCommitted();
  }

  private zoomAtCenter(factor: number): void {
    const rect = this.committedCanvas.getBoundingClientRect();
    const c = { x: rect.width / 2, y: rect.height / 2 };
    this.camera = applyCameraTransform(this.camera, c, c, factor, 0, 0.15, 12);
    this.redrawCommitted();
  }

  private bindToolbarAndKeyboard(): void {
    const { signal } = this.abort;
    this.stage.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((b) => {
      b.addEventListener('click', () => this.zoomAtCenter(Number(b.dataset.zoom)), { signal });
    });
    this.stage.querySelectorAll<HTMLButtonElement>('[data-pan]').forEach((b) => {
      b.addEventListener(
        'click',
        () => {
          const [dx, dy] = (b.dataset.pan ?? '0,0').split(',').map(Number);
          this.camera = { ...this.camera, tx: this.camera.tx + dx!, ty: this.camera.ty + dy! };
          this.redrawCommitted();
        },
        { signal },
      );
    });
    this.stage.querySelector('[data-reset]')?.addEventListener(
      'click',
      () => {
        this.camera = { tx: 0, ty: 0, scale: 1, rotationRad: 0 };
        this.redrawCommitted();
      },
      { signal },
    );
    this.committedCanvas.addEventListener(
      'keydown',
      (e) => {
        if (e.key === '+' || e.key === '=') this.zoomAtCenter(1.25);
        else if (e.key === '-') this.zoomAtCenter(0.8);
        else if (e.key === '0') {
          this.camera = { tx: 0, ty: 0, scale: 1, rotationRad: 0 };
          this.redrawCommitted();
        } else if (e.key.startsWith('Arrow')) {
          e.preventDefault();
          const step = 48;
          const dx = e.key === 'ArrowLeft' ? step : e.key === 'ArrowRight' ? -step : 0;
          const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
          this.camera = { ...this.camera, tx: this.camera.tx + dx, ty: this.camera.ty + dy };
          this.redrawCommitted();
        }
      },
      { signal },
    );
  }

  destroy(): void {
    this.session.destroy();
    this.abort.abort();
  }
}
```

---

### Recipe E: Cooperative Embedded Slippy Map

**Key Engineering Problems Solved:**
1. **Scroll-trap elimination ("cooperative gesture handling", §19.3):** Embedded maps inside long articles use `touch-action: pan-y` so a **1-finger touch drag scrolls the surrounding page natively** while briefly displaying a non-blocking `"Use two fingers to move the map"` hint overlay (`opacity` transition, `pointer-events: none`). **2-finger touch** owns pan, zoom, rotate, and pitch simultaneously! *(Note: in Chromium, `GestureScrollBegin` with `pointer_count >= 2` is suppressed whenever `pinch-zoom` is absent from `touch-action` — `crbug.com/632525`, §6 — so exact `touch-action: pan-y` lets 1-finger page scroll run natively while preventing browser 2-finger zoom/scroll takeover!)*
2. **Independent zoom/rotate circumference hysteresis:** Gates rotation behind `>= 10°` **and** `>= 18 px` finger arc length so vertical zoom gestures never subtly twist north-up maps.
3. **2-finger parallel pitch detection:** When *two* contacts move vertically in the **same direction** (`dy1 * dy2 > 0`), with minimal horizontal spread (`|dx| < 0.4 * |dy|`) and near-constant span (`|dSpan| < 12 px`), lock into 3D camera pitch (`0°..60°`) instead of zoom/rotate!
4. **WCAG 2.2 SC 2.5.1 compliance:** Single-tap Zoom `+`/`-`, Rotate North-Reset, Pitch toggle, and arrow-key panning.

```html
<section class="embed-map" aria-label="Interactive store locator map">
  <div class="embed-map-surface" tabindex="0"></div>
  <div class="embed-map-hint" role="status" aria-live="polite" hidden>
    Use two fingers to move the map
  </div>
  <div class="embed-map-controls" role="group" aria-label="Map controls">
    <button type="button" data-map-zoom="1.5" aria-label="Zoom in">+</button>
    <button type="button" data-map-zoom="0.67" aria-label="Zoom out">-</button>
    <button type="button" data-map-north aria-label="Reset bearing to north">N</button>
    <button type="button" data-map-pitch aria-label="Toggle 3D tilt">3D</button>
  </div>
</section>
```

```css
.embed-map {
  position: relative;
  height: 420px;
  overflow: hidden;
  border-radius: 12px;
}

.embed-map-surface {
  width: 100%;
  height: 100%;
  /* 1-finger vertical touch scrolls parent article natively; 2-finger pinch suppressed */
  touch-action: pan-y;
  -webkit-user-select: none;
  user-select: none;
}

.embed-map-hint {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgb(0 0 0 / 0.45);
  color: #fff;
  font: 600 1rem/1.4 system-ui, sans-serif;
  pointer-events: none;
}

.embed-map-controls {
  position: absolute;
  top: 12px;
  right: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.embed-map-controls button {
  min-width: 44px;
  min-height: 44px;
  touch-action: manipulation;
}
```

```ts
import { PointerSession, type SessionEvent } from './pointer_session';
import {
  MultiTouchGeometry,
  applyCameraTransform,
  type Camera2D,
} from './multitouch_geometry';

export interface MapCamera extends Camera2D {
  readonly pitchDeg: number; // 0..60
}

export class CooperativeMapController {
  private readonly surface: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly onCameraChange: (cam: MapCamera) => void;
  private readonly session: PointerSession;
  private readonly geometry = new MultiTouchGeometry(24);
  private readonly abort = new AbortController();

  private camera: MapCamera = { tx: 0, ty: 0, scale: 1, rotationRad: 0, pitchDeg: 0 };
  private hintTimer: ReturnType<typeof setTimeout> | null = null;
  private singleStartY = 0;

  // Two-finger disambiguation state
  private twoFingerMode: 'undecided' | 'pitch' | 'transform' = 'undecided';
  private pairAnchor = new Map<number, { x: number; y: number }>();
  private initialSpan = 0;
  private accumRotRad = 0;
  private scaleUnlocked = false;
  private rotateUnlocked = false;
  private prevFocal = { x: 0, y: 0 };
  private prevPitchY = 0;

  constructor(root: HTMLElement, onCameraChange: (cam: MapCamera) => void) {
    this.surface = root.querySelector('.embed-map-surface') as HTMLElement;
    this.hint = root.querySelector('.embed-map-hint') as HTMLElement;
    this.onCameraChange = onCameraChange;

    this.session = new PointerSession(this.surface, {
      capturePointers: false,
      enableTrackpadPinch: true,
      onPointer: (e) => this.handlePointer(e),
      onTrackpadPinch: (p) => {
        const rect = this.surface.getBoundingClientRect();
        const f = { x: p.clientX - rect.left, y: p.clientY - rect.top };
        const next2D = applyCameraTransform(
          this.camera,
          f,
          f,
          p.deltaScale,
          (p.deltaRotationDeg * Math.PI) / 180,
          0.5,
          20,
        );
        this.updateCamera({ ...next2D, pitchDeg: this.camera.pitchDeg });
      },
    });

    // Mouse desktop wheel requires Ctrl/Meta; plain scroll passes through to parent page.
    this.surface.addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey && !e.metaKey) {
          this.showHint('Use Ctrl + scroll to zoom the map');
        }
      },
      { passive: true, signal: this.abort.signal },
    );

    this.bindControls(root);
  }

  private handlePointer(e: SessionEvent): void {
    const rect = this.surface.getBoundingClientRect();

    // Mouse primary drag pans directly on desktop.
    if (e.changed.pointerType === 'mouse') {
      const frame = this.geometry.update(e.active.values());
      if (e.phase === 'move') {
        this.updateCamera({
          ...this.camera,
          tx: this.camera.tx + frame.stepX,
          ty: this.camera.ty + frame.stepY,
        });
      }
      return;
    }

    if (e.phase === 'start') {
      if (e.active.size === 1) {
        this.singleStartY = e.changed.clientY;
        this.twoFingerMode = 'undecided';
      } else if (e.active.size === 2) {
        this.hideHint();
        const frame = this.geometry.update(e.active.values());
        this.twoFingerMode = 'undecided';
        this.initialSpan = frame.span;
        this.accumRotRad = 0;
        this.scaleUnlocked = false;
        this.rotateUnlocked = false;
        this.prevFocal = { x: frame.centroidX - rect.left, y: frame.centroidY - rect.top };
        this.prevPitchY = frame.centroidY;
        this.pairAnchor.clear();
        for (const ptr of e.active.values()) {
          this.pairAnchor.set(ptr.pointerId, { x: ptr.clientX, y: ptr.clientY });
        }
      }
      return;
    }

    if (e.phase === 'move') {
      if (e.active.size === 1) {
        // One-finger touch drag: allow native page scroll, show cooperative hint overlay.
        if (Math.abs(e.changed.clientY - this.singleStartY) > 14) {
          this.showHint('Use two fingers to move the map');
        }
        return;
      }

      if (e.active.size >= 2) {
        const frame = this.geometry.update(e.active.values());
        const currFocal = { x: frame.centroidX - rect.left, y: frame.centroidY - rect.top };

        if (this.twoFingerMode === 'undecided' && e.active.size === 2) {
          const ptrs = Array.from(e.active.values());
          const a0 = this.pairAnchor.get(ptrs[0]!.pointerId);
          const a1 = this.pairAnchor.get(ptrs[1]!.pointerId);
          if (a0 && a1) {
            const dy0 = ptrs[0]!.clientY - a0.y;
            const dy1 = ptrs[1]!.clientY - a1.y;
            const dx0 = ptrs[0]!.clientX - a0.x;
            const dx1 = ptrs[1]!.clientX - a1.x;
            const sameDirY = dy0 * dy1 > 0 && Math.min(Math.abs(dy0), Math.abs(dy1)) > 16;
            const mostlyVertical =
              Math.abs(dx0) < Math.abs(dy0) * 0.4 && Math.abs(dx1) < Math.abs(dy1) * 0.4;
            const spanStable = Math.abs(frame.span - this.initialSpan) < 12;

            if (sameDirY && mostlyVertical && spanStable) {
              this.twoFingerMode = 'pitch';
              this.prevPitchY = frame.centroidY;
              return;
            }
          }
        }

        if (this.twoFingerMode === 'pitch') {
          const dPitch = (this.prevPitchY - frame.centroidY) * 0.35;
          this.prevPitchY = frame.centroidY;
          this.updateCamera({
            ...this.camera,
            pitchDeg: Math.max(0, Math.min(60, this.camera.pitchDeg + dPitch)),
          });
          return;
        }

        // Independent zoom & rotate circumference hysteresis.
        if (!this.scaleUnlocked && Math.abs(frame.span - this.initialSpan) >= 12) {
          this.scaleUnlocked = true;
          this.twoFingerMode = 'transform';
        }
        this.accumRotRad += frame.stepRotationRad;
        const arcPx = Math.abs(this.accumRotRad) * frame.rmsSpan;
        if (
          !this.rotateUnlocked &&
          Math.abs(this.accumRotRad) >= (10 * Math.PI) / 180 &&
          arcPx >= 18
        ) {
          this.rotateUnlocked = true;
          this.twoFingerMode = 'transform';
        }

        const next2D = applyCameraTransform(
          this.camera,
          this.prevFocal,
          currFocal,
          this.scaleUnlocked ? frame.stepScale : 1,
          this.rotateUnlocked ? frame.stepRotationRad : 0,
          0.5,
          20,
        );
        this.prevFocal = currFocal;
        this.updateCamera({ ...next2D, pitchDeg: this.camera.pitchDeg });
      }
      return;
    }

    if (e.phase === 'end' || e.phase === 'cancel') {
      if (e.active.size < 2) {
        this.twoFingerMode = 'undecided';
        this.pairAnchor.clear();
      }
      if (e.active.size === 0) this.geometry.reset();
    }
  }

  private showHint(text: string): void {
    this.hint.textContent = text;
    this.hint.hidden = false;
    if (this.hintTimer !== null) clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => this.hideHint(), 1200);
  }

  private hideHint(): void {
    this.hint.hidden = true;
    if (this.hintTimer !== null) {
      clearTimeout(this.hintTimer);
      this.hintTimer = null;
    }
  }

  private updateCamera(next: MapCamera): void {
    this.camera = next;
    this.onCameraChange(next);
  }

  private bindControls(root: HTMLElement): void {
    const { signal } = this.abort;
    root.querySelectorAll<HTMLButtonElement>('[data-map-zoom]').forEach((b) => {
      b.addEventListener(
        'click',
        () => {
          const rect = this.surface.getBoundingClientRect();
          const c = { x: rect.width / 2, y: rect.height / 2 };
          const next2D = applyCameraTransform(
            this.camera,
            c,
            c,
            Number(b.dataset.mapZoom),
            0,
            0.5,
            20,
          );
          this.updateCamera({ ...next2D, pitchDeg: this.camera.pitchDeg });
        },
        { signal },
      );
    });
    root.querySelector('[data-map-north]')?.addEventListener(
      'click',
      () => this.updateCamera({ ...this.camera, rotationRad: 0 }),
      { signal },
    );
    root.querySelector('[data-map-pitch]')?.addEventListener(
      'click',
      () => this.updateCamera({ ...this.camera, pitchDeg: this.camera.pitchDeg > 0 ? 0 : 45 }),
      { signal },
    );
  }

  destroy(): void {
    this.hideHint();
    this.session.destroy();
    this.abort.abort();
  }
}
```

---

### Recipe F: Drag-to-Reorder Scrollable List

**Key Engineering Problems Solved:**
1. **Dedicated `touch-action: none` drag handle vs. long-press lift:** Dragging `.drag-handle` lifts immediately with zero conflict against scrolling the list body (`touch-action: pan-y`). Optionally, long-pressing (`400 ms`) anywhere on the row promotes to drag via `LongPressRecognizer`.
2. **Smooth edge auto-scroll velocity ramp:** Whenever the lifted pointer comes within `edgeZonePx = 56 px` of the top or bottom of the scroll container, a `requestAnimationFrame` loop scrolls proportionally (`(1 - dist / edgeZone)^2 * maxSpeedPxPerSec`) and re-evaluates sibling swaps on every frame!
3. **WCAG 2.2 SC 2.5.7 & screen-reader parity:** Explicit **Move Up** / **Move Down** buttons (≥ `44 × 44 px`), `aria-live="assertive"` announcements (`"Moved Task B to position 1 of 4"`), and preserved focus after DOM reorder.

```html
<div class="reorder-wrap">
  <ul class="reorder-list" aria-label="Prioritized tasks">
    <li class="reorder-item" data-id="a">
      <button type="button" class="drag-handle" aria-label="Drag to reorder Task A">::</button>
      <span class="item-label">Task A</span>
      <button type="button" data-move="-1" aria-label="Move Task A up">Up</button>
      <button type="button" data-move="1" aria-label="Move Task A down">Down</button>
    </li>
    <!-- Additional <li> rows -->
  </ul>
  <div class="sr-only reorder-live" role="status" aria-live="assertive"></div>
</div>
```

```css
.reorder-list {
  max-height: 60svh;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  touch-action: pan-y;
  list-style: none;
  margin: 0;
  padding: 8px;
}

.reorder-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  margin-bottom: 6px;
  background: #fff;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  -webkit-user-select: none;
  user-select: none;
}

.reorder-item.is-dragging {
  position: relative;
  z-index: 10;
  box-shadow: 0 12px 24px rgb(0 0 0 / 0.16);
  opacity: 0.94;
}

.drag-handle {
  min-width: 44px;
  min-height: 44px;
  touch-action: none;   /* Dedicated handle claims drag immediately without waiting */
  cursor: grab;
}

.reorder-item button[data-move] {
  min-width: 44px;
  min-height: 44px;
  touch-action: manipulation;
}
```

```ts
import { PointerSession, type SessionEvent } from './pointer_session';
import { LongPressRecognizer } from './gesture_recognizers'; // From §24.5.2

export class ReorderListController {
  private readonly list: HTMLUListElement;
  private readonly live: HTMLElement;
  private readonly onReorder?: (orderedIds: string[]) => void;
  private readonly session: PointerSession;
  private readonly longPress: LongPressRecognizer;
  private readonly abort = new AbortController();

  private activeItem: HTMLLIElement | null = null;
  private activePointerId: number | null = null;
  private pointerY = 0;
  private dragStartPointerY = 0;
  private dragStartScrollTop = 0;
  private autoScrollRaf: number | null = null;
  private lastRafTime = 0;

  private readonly edgeZonePx = 56;
  private readonly maxAutoScrollPxPerSec = 520;

  constructor(root: HTMLElement, onReorder?: (orderedIds: string[]) => void) {
    this.list = root.querySelector('.reorder-list') as HTMLUListElement;
    this.live = root.querySelector('.reorder-live') as HTMLElement;
    this.onReorder = onReorder;

    this.longPress = new LongPressRecognizer({
      highlightDelayMs: 100,
      holdDurationMs: 400,
      onLongPress: (st, _x, y) => {
        if (st === 'began' && this.activeItem && this.activePointerId !== null) {
          this.liftItem(this.activeItem, y);
        }
      },
    });

    this.session = new PointerSession(this.list, {
      capturePointers: false,
      onPointer: (e) => this.handlePointer(e),
    });

    // Accessible single-click Move Up / Move Down buttons (WCAG 2.2 SC 2.5.7).
    this.list.addEventListener(
      'click',
      (e) => {
        const btn = (e.target as Element | null)?.closest<HTMLButtonElement>('button[data-move]');
        if (!btn) return;
        const item = btn.closest<HTMLLIElement>('.reorder-item');
        if (!item) return;
        const delta = Number(btn.dataset.move);
        this.moveByStep(item, delta, btn);
      },
      { signal: this.abort.signal },
    );
  }

  private handlePointer(e: SessionEvent): void {
    if (e.phase === 'start' && e.active.size === 1) {
      const targetEl = e.changed.target as Element | null;
      if (targetEl?.closest('button[data-move]')) return;
      const item = targetEl?.closest<HTMLLIElement>('.reorder-item');
      if (!item) return;

      this.activePointerId = e.changed.pointerId;
      this.activeItem = item;
      this.pointerY = e.changed.clientY;

      if (targetEl?.closest('.drag-handle')) {
        // Immediate drag when initiated on the dedicated touch-action: none handle.
        this.liftItem(item, e.changed.clientY);
      } else {
        // Body touch waits for long-press so routine scrolling stays undisturbed.
        this.longPress.process(e);
      }
      return;
    }

    if (e.changed.pointerId !== this.activePointerId) return;

    if (e.phase === 'move') {
      this.pointerY = e.changed.clientY;
      if (this.activeItem?.classList.contains('is-dragging')) {
        this.updateDragPosition();
      } else {
        this.longPress.process(e);
      }
      return;
    }

    if (e.phase === 'end' || e.phase === 'cancel') {
      this.longPress.process(e);
      this.dropItem();
    }
  }

  private liftItem(item: HTMLLIElement, clientY: number): void {
    this.dragStartPointerY = clientY;
    this.dragStartScrollTop = this.list.scrollTop;
    item.classList.add('is-dragging');
    item.setAttribute('aria-grabbed', 'true');
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(12);
    }
    this.announce(`Picked up ${this.labelOf(item)}. Drag to move.`);
    this.startAutoScrollLoop();
  }

  private updateDragPosition(): void {
    const item = this.activeItem;
    if (!item) return;

    const scrollDelta = this.list.scrollTop - this.dragStartScrollTop;
    const dy = this.pointerY - this.dragStartPointerY + scrollDelta;
    item.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;

    const itemRect = item.getBoundingClientRect();
    const midY = itemRect.top + itemRect.height / 2;

    const prev = item.previousElementSibling as HTMLLIElement | null;
    if (prev) {
      const pr = prev.getBoundingClientRect();
      if (midY < pr.top + pr.height / 2) {
        const shift = item.offsetTop;
        this.list.insertBefore(item, prev);
        this.dragStartPointerY += item.offsetTop - shift;
        this.recomputeTransform(item);
        return;
      }
    }

    const next = item.nextElementSibling as HTMLLIElement | null;
    if (next) {
      const nr = next.getBoundingClientRect();
      if (midY > nr.top + nr.height / 2) {
        const shift = item.offsetTop;
        this.list.insertBefore(next, item);
        this.dragStartPointerY += item.offsetTop - shift;
        this.recomputeTransform(item);
      }
    }
  }

  private recomputeTransform(item: HTMLLIElement): void {
    const scrollDelta = this.list.scrollTop - this.dragStartScrollTop;
    const dy = this.pointerY - this.dragStartPointerY + scrollDelta;
    item.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
  }

  private startAutoScrollLoop(): void {
    this.stopAutoScrollLoop();
    this.lastRafTime = performance.now();
    const tick = (now: number): void => {
      if (!this.activeItem?.classList.contains('is-dragging')) return;
      const dtSec = Math.min(0.05, Math.max(0, (now - this.lastRafTime) * 0.001));
      this.lastRafTime = now;

      const rect = this.list.getBoundingClientRect();
      let speed = 0;
      const distTop = this.pointerY - rect.top;
      const distBottom = rect.bottom - this.pointerY;

      if (distTop < this.edgeZonePx) {
        const t = Math.min(1, Math.max(0, 1 - distTop / this.edgeZonePx));
        speed = -(t * t) * this.maxAutoScrollPxPerSec; // Quadratic ramp near edge
      } else if (distBottom < this.edgeZonePx) {
        const t = Math.min(1, Math.max(0, 1 - distBottom / this.edgeZonePx));
        speed = t * t * this.maxAutoScrollPxPerSec;
      }

      if (speed !== 0) {
        const before = this.list.scrollTop;
        this.list.scrollTop += speed * dtSec;
        if (this.list.scrollTop !== before) {
          this.updateDragPosition();
        }
      }
      this.autoScrollRaf = requestAnimationFrame(tick);
    };
    this.autoScrollRaf = requestAnimationFrame(tick);
  }

  private stopAutoScrollLoop(): void {
    if (this.autoScrollRaf !== null) {
      cancelAnimationFrame(this.autoScrollRaf);
      this.autoScrollRaf = null;
    }
  }

  private dropItem(): void {
    this.stopAutoScrollLoop();
    const item = this.activeItem;
    if (item?.classList.contains('is-dragging')) {
      item.classList.remove('is-dragging');
      item.removeAttribute('aria-grabbed');
      item.style.transform = '';
      this.emitOrder(item);
    }
    this.activeItem = null;
    this.activePointerId = null;
  }

  private moveByStep(item: HTMLLIElement, delta: number, focusReturn: HTMLElement): void {
    const target = delta < 0 ? item.previousElementSibling : item.nextElementSibling;
    if (!target) return;
    if (delta < 0) {
      this.list.insertBefore(item, target);
    } else {
      this.list.insertBefore(target, item);
    }
    focusReturn.focus({ preventScroll: false });
    this.emitOrder(item);
  }

  private emitOrder(movedItem: HTMLLIElement): void {
    const items = Array.from(this.list.querySelectorAll<HTMLLIElement>('.reorder-item'));
    const idx = items.indexOf(movedItem);
    this.announce(`Moved ${this.labelOf(movedItem)} to position ${idx + 1} of ${items.length}.`);
    this.onReorder?.(items.map((el) => el.dataset.id ?? ''));
  }

  private labelOf(item: HTMLLIElement): string {
    return item.querySelector('.item-label')?.textContent?.trim() ?? 'item';
  }

  private announce(msg: string): void {
    this.live.textContent = '';
    requestAnimationFrame(() => {
      this.live.textContent = msg;
    });
  }

  destroy(): void {
    this.stopAutoScrollLoop();
    this.session.destroy();
    this.abort.abort();
  }
}
```

---

---

## 24.7 Defensive CSS Reset Profiles

Browser compositors decide which native behaviors (scrolling, pinch-zoom, double-tap zoom, pull-to-refresh, stylus handwriting) are permitted **synchronously when a touch hits the screen**, before JavaScript executes (`§10`, `§11`, `§12`, `§13`). Even a flawless `PointerSession` (`§24.1`) cannot undo a compositor gesture that already latched. Each profile below is copy-paste-ready, library-independent, and annotated with the exact cross-engine behavior verified as of December 2026.

> **Box-Model Prerequisite (`§04`, `§10`, `§12`, `§13`):** `touch-action` applies **only** to elements that support CSS `width` and `height` — it is **ignored** on non-replaced inline elements (`<span>`, `<a>`, `<em>`), table rows (`<tr>`), row groups (`<thead>`/`<tbody>`/`<tfoot>`), columns (`<col>`), and column groups (`<colgroup>`). Always assign `display: block`, `inline-block`, `flex`, `inline-flex`, or `grid` to interactive gesture targets.

### Profile 1: Full Custom Multi-Touch Canvas (Pan + Pinch + Rotate + Stylus Inking)

Use for infinite whiteboards, map viewports, photo/CAD editors, drawing canvases, and WebGL scenes where JavaScript exclusively owns all single- and multi-finger touch gestures.

```css
/* ==========================================================================
   Profile 1: Full Custom Multi-Touch Canvas (Pan + Pinch + Rotate + Inking)
   Companion HTML: <canvas class="gesture-canvas" draggable="false" tabindex="0">
   Accessibility: Provide single-pointer +/- zoom, pan, and reset buttons so
   users are never forced into multi-point gestures (WCAG 2.2 SC 2.5.1 / 2.5.7).
   ========================================================================== */

.gesture-canvas {
  display: block; /* Ensures non-inline box so touch-action actually applies */
  position: relative;

  /* 1. Delegate ALL touch & pen panning, pinch-zoom, and double-tap zoom to JS.
        Latched on touchstart/pointerdown; mutating this mid-gesture is a no-op! */
  touch-action: none;

  /* 2. Suppress scroll chaining, rubber-band bounce, pull-to-refresh, and
        horizontal edge history swipes (when nested inside a scroll container).
        For full-bleed viewport apps, ALSO declare overscroll-behavior: none
        on html (:root) — never solely on body! */
  overscroll-behavior: none;

  /* 3. Disable accidental text/element selection during long drags or chords.
        CRITICAL (Dec 2026): Stable Safari 13–27.2 (macOS & iOS/WebKit) STILL
        requires the -webkit- prefix. Unprefixed user-select is preview-only
        in Safari 27.3 macOS. Always ship BOTH declarations in this order. */
  -webkit-user-select: none;
  user-select: none;

  /* 4. Suppress iOS Safari long-press link/image preview & lookup callout.
        Note: Does NOT suppress the iOS double-tap-and-hold text loupe near
        editable/selectable siblings; pair with non-passive touchstart guards
        inside PointerSession when embedding rich DOM nodes inside a canvas. */
  -webkit-touch-callout: none;

  /* 5. Remove translucent tap-flash overlay on iOS Safari 4+ & Chromium mobile. */
  -webkit-tap-highlight-color: transparent;

  /* 6. Disable desktop WebKit/Blink native image/link drag ghost.
        Ignored by Firefox and iOS Safari — ALWAYS pair with HTML draggable="false"
        and optional dragstart.preventDefault() in PointerSession (§24.1). */
  -webkit-user-drag: none;

  /* 7. Isolate layout/style/paint without display-locking an active surface.
        CAVEAT — content-visibility: auto:
        - Do NOT place content-visibility: auto on an active interactive canvas
          without contain-intrinsic-size (breaks scrollbar geometry & fling math).
        - When Blink display-locks an off-screen subtree, paint is skipped and
          NO TouchActionRect is emitted until unlocked (§10, §13). Prefer static
          contain: layout style paint on mounted canvases; apply content-visibility
          only to off-screen list tiles paired with contain-intrinsic-size. */
  contain: layout style paint;

  /* 8. Respect notches & Home indicator when viewport-fit=cover is active. */
  padding: env(safe-area-inset-top, 0px)
           env(safe-area-inset-right, 0px)
           env(safe-area-inset-bottom, 0px)
           env(safe-area-inset-left, 0px);
}

/* Prevent child images, SVGs, or anchors inside a DOM-backed canvas from
   spawning native drag-and-drop sessions that terminate pointer streams. */
.gesture-canvas img,
.gesture-canvas a,
.gesture-canvas svg {
  -webkit-user-drag: none;
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
}

/* Promote ONLY the transformed inner stage layer, not hundreds of child nodes. */
.gesture-canvas__stage {
  transform-origin: 0 0;
  will-change: transform;
}

/* Non-interactive HUD overlays sitting above a scrollable or touch region:
   BLINK CAVEAT (§10): ObjectPainter::RecordHitTestData checks visibility: visible,
   NOT pointer-events: none! Putting touch-action: none on a visible
   pointer-events: none overlay still paints a TouchActionRect{kNone} and forces
   a main-thread hit-test round-trip on every touch. Keep touch-action: auto on
   pass-through overlays, and hide inactive overlays with visibility: hidden. */
.gesture-canvas__hud-passthrough {
  pointer-events: none;
  touch-action: auto;
}

.gesture-canvas__hud-passthrough[hidden],
.gesture-canvas__hud-passthrough.is-hidden {
  visibility: hidden;
}

/* Keyboard focus indicator for the interactive canvas surface (SC 2.4.7). */
.gesture-canvas:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -2px;
}

/* Only show grab cursors on fine pointers with true hover capability. */
@media (hover: hover) and (pointer: fine) {
  .gesture-canvas {
    cursor: grab;
  }
  .gesture-canvas.is-panning {
    cursor: grabbing;
  }
}
```

### Profile 2: Horizontal Carousel / Swipeable Row inside Vertical Page

A horizontal strip embedded in a vertically scrolling page has **two distinct implementations** with opposite `touch-action` requirements:

1. **Native CSS scroll-snap carousel (`.gesture-carousel--native`):** the browser compositor drives horizontal momentum scrolling and snapping; `touch-action` must permit **both** axes (default `manipulation` / `auto`).
2. **JS-driven horizontal swipeable row (`.gesture-carousel--js-swipe`):** JavaScript intercepts horizontal drags via `PointerSession` (e.g., swipe-to-archive row, physics card deck, custom drag-to-scroll), while the browser continues to handle vertical page scrolling natively.

```css
/* ==========================================================================
   Profile 2: Horizontal Carousel / Swipeable Row inside Vertical Page
   Companion HTML:
     <section class="gesture-carousel gesture-carousel--native"
              role="region" aria-roledescription="carousel" aria-label="Featured">
       <div class="gesture-carousel__slide">...</div>
     </section>
   ========================================================================== */

.gesture-carousel {
  display: flex;
  flex-direction: row;
  gap: 1rem;
  box-sizing: border-box;

  /* Horizontal scrolling with vertical overflow clipped.
     Note: overflow-y: hidden forces a two-axis scroll container (blocking
     position: sticky along Y inside). Upgrade to overflow: auto clip via
     @supports named-feature(single-axis-scroll-container) in Profile 7! */
  overflow-x: auto;
  overflow-y: hidden;

  /* Prevent horizontal overscroll from chaining to parent carousels or
     triggering horizontal back/forward browser history navigation.
     Pair physical fallback with logical overscroll-behavior-inline (RTL &
     writing-mode aware; Chrome 77+, Firefox 73+, Safari 16+). */
  overscroll-behavior-x: contain;
  overscroll-behavior-inline: contain;

  /* CSS Scroll Snap: mandatory guarantees landing on a slide boundary.
     Switch to `x proximity` if individual slides can be wider than the viewport
     so users can inspect cropped content without snapping back. */
  scroll-snap-type: x mandatory;
  scroll-padding-inline: 1rem; /* RTL-safe edge inset matching container padding */
  padding-inline: 1rem;

  /* Smooth scrolling for programmatic arrow-button clicks (scrollBy / focus).
     TRAP: NEVER leave scroll-behavior: smooth active during manual JS pointer
     dragging — see .is-dragging below! */
  scroll-behavior: smooth;

  -webkit-tap-highlight-color: transparent;
}

/* Variant A: Browser-composited native horizontal scroll + snap.
   Allows both horizontal carousel scroll and vertical page scroll plus
   pinch-zoom, while disabling legacy double-tap-to-zoom delay. */
.gesture-carousel--native {
  touch-action: manipulation;
}

/* Variant B: JS-owned horizontal swipe inside a vertically scrolling page.
   Default (accessible): permits vertical page scroll AND two-finger pinch-zoom.

   iOS SAFARI WKContentViewInteraction EXACT-EQUALITY QUIRK (§11):
   WebKit's Layer 2 embeds four opposite-axis UISwipeGestureRecognizers that
   gate on EXACT equality: `touchActions == WebCore::TouchAction::PanY` (NOT
   `contains(PanY) && !contains(PanX)`!).
   - With `pan-y pinch-zoom`: Layer 2 swipe recognizers are NOT enabled; WebKit
     relies solely on Layer 3 (`WKBaseScrollView::_updatePanGestureToPreventScrolling`)
     translation zeroing. Fast diagonal-horizontal flicks on iOS can briefly
     engage or cancel differently than pure `pan-y`.
   - With strict `pan-y`: Layer 2 immediately blocks horizontal UIScrollView
     start, BUT disables native pinch-zoom starting on this strip (test against
     WCAG 1.4.4 / user zoom expectations before choosing!). */
.gesture-carousel--js-swipe {
  touch-action: pan-y pinch-zoom;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}

/* Opt-in modifier ONLY when strict iOS Layer 2 opposite-axis swipe lock is
   required and page zoom remains accessible elsewhere on the viewport: */
.gesture-carousel--js-swipe-strict-ios {
  touch-action: pan-y;
}

/* CRITICAL DRAG TRAP FIX (§13, §24.8 #40):
   If a desktop mouse-drag or custom pointermove handler mutates `el.scrollLeft`
   while `scroll-behavior: smooth` is active, every frame queues a new smooth
   animation interpolation that lags 100–300 ms behind the pointer and fights
   snap points. Toggle `.is-dragging` on pointerdown and remove on pointerup
   (and cancel!) before snapping to the final target slide. */
.gesture-carousel.is-dragging {
  scroll-behavior: auto;
  scroll-snap-type: none;
  -webkit-user-select: none;
  user-select: none;
}

.gesture-carousel__slide {
  flex: 0 0 85%;
  min-inline-size: 0;
  scroll-snap-align: start;

  /* `always` prevents high-velocity flings from skipping past multiple cards
     (Chrome 75+, Firefox 103+, Safari 15+). Use `normal` for long thumbnail
     strips where rapid multi-item scrubbing is desired. */
  scroll-snap-stop: always;
}

.gesture-carousel__slide img {
  -webkit-user-drag: none;
  display: block;
  inline-size: 100%;
}

/* Honor reduced-motion preference for programmatic scroll animations. */
@media (prefers-reduced-motion: reduce) {
  .gesture-carousel {
    scroll-behavior: auto;
  }
}
```

### Profile 3: Vertical Slider / Custom Scrubber inside Horizontal Scroller

Sleek visual tracks (`4px`–`6px` wide) are practically impossible to grab with a fingertip (`~40–50 px` average contact pad). Always separate **visual thickness** from **interactive hit-target geometry** (`44–48 CSS px`) via padding or an expanded `::before` pseudo-element.

```css
/* ==========================================================================
   Profile 3: Vertical Slider / Custom Scrubber inside Horizontal Scroller
   (e.g., equalizer fader inside a horizontally scrollable mixer rack)
   Companion HTML:
     <div class="gesture-vslider" role="slider" tabindex="0"
          aria-orientation="vertical" aria-label="Channel Gain"
          aria-valuemin="0" aria-valuemax="100" aria-valuenow="65">
       <div class="gesture-vslider__track" aria-hidden="true">
         <div class="gesture-vslider__fill" style="--value: 0.65"></div>
       </div>
       <div class="gesture-vslider__thumb" style="--value: 0.65" aria-hidden="true"></div>
     </div>
   ========================================================================== */

.gesture-vslider {
  --vslider-hit-width: 48px;      /* Material 3: 48 dp; exceeds WCAG 2.2 AAA 44 px */
  --vslider-track-width: 4px;     /* Sleek visual rail width */
  --vslider-thumb-visual: 18px;   /* Compact visual knob */
  --vslider-thumb-hit: 44px;      /* Expanded ergonomic grab ring */

  position: relative;
  display: inline-flex;           /* MUST NOT be a non-replaced inline <span>! */
  align-items: center;
  justify-content: center;
  box-sizing: border-box;

  /* Maintain a true 48 px layout hit corridor OR keep tight spacing with the
     ::before pseudo-element fallback below (ensure neighboring sliders do not
     overlap hit regions inside dense racks). */
  inline-size: var(--vslider-hit-width);
  block-size: 200px;
  padding-block: 12px;            /* Vertical breathing room for thumb endpoints */

  /* Allow the parent horizontal mixer rack to pan horizontally and pinch-zoom,
     while reserving vertical drags for JS fader updates.
     (Note: Same WebKit Layer 2 exact-equality nuance as Profile 2: `pan-x`
     alone enables the Up/Down UISwipeGestureRecognizers; `pan-x pinch-zoom`
     preserves two-finger zoom via Layer 3 translation zeroing.) */
  touch-action: pan-x pinch-zoom;

  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}

/* Compact-layout variant: if visual columns must sit < 48 px apart visually,
   expand the pointer hit area via an invisible ::before pseudo-element. */
.gesture-vslider--expanded-hit {
  inline-size: 24px;              /* Meets WCAG 2.2 SC 2.5.8 AA minimum (24 px) */
}

.gesture-vslider--expanded-hit::before {
  content: "";
  position: absolute;
  inset-block: -12px;
  inset-inline: -12px;            /* 24 + 12 + 12 = 48 px total hit width */
  touch-action: inherit;
}

/* Sleek 4 px visual track centered inside the 48 px touch target. */
.gesture-vslider__track {
  position: relative;
  inline-size: var(--vslider-track-width);
  block-size: 100%;
  border-radius: 999px;
  background: color-mix(in srgb, currentColor 22%, transparent);
  pointer-events: none;           /* All hits resolve cleanly to .gesture-vslider */
}

.gesture-vslider__fill {
  position: absolute;
  inset-inline: 0;
  inset-block-end: 0;
  block-size: calc(var(--value, 0) * 100%);
  border-radius: inherit;
  background: currentColor;
}

/* Visual knob with its own dedicated `touch-action: none` hit area:
   Grabbing directly on the thumb locks BOTH axes immediately so horizontal
   micro-jitter (e.g., fine-scrubbing gestures) never hands off to the parent
   horizontal scroller. Remember: this MUST be set statically BEFORE pointerdown
   because mutating touch-action inside pointerdown is ignored! */
.gesture-vslider__thumb {
  position: absolute;
  inset-block-end: calc(var(--value, 0) * (100% - 24px) + 12px);
  inset-inline-start: 50%;
  transform: translate(-50%, 50%);
  inline-size: var(--vslider-thumb-visual);
  block-size: var(--vslider-thumb-visual);
  border-radius: 50%;
  background: currentColor;
  touch-action: none;
  transition: transform 120ms ease-out;
}

/* Invisible 44 x 44 px grab pad around the 18 px visual thumb. */
.gesture-vslider__thumb::after {
  content: "";
  position: absolute;
  inset: calc((var(--vslider-thumb-visual) - var(--vslider-thumb-hit)) / 2);
  border-radius: 50%;
  touch-action: none;
}

.gesture-vslider.is-scrubbing .gesture-vslider__thumb {
  transform: translate(-50%, 50%) scale(1.25);
}

.gesture-vslider:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
  border-radius: 8px;
}

@media (hover: hover) and (pointer: fine) {
  .gesture-vslider {
    cursor: ns-resize;
  }
  .gesture-vslider:hover .gesture-vslider__thumb {
    transform: translate(-50%, 50%) scale(1.12);
  }
}

@media (prefers-reduced-motion: reduce) {
  .gesture-vslider__thumb {
    transition: none;
  }
}

@media (forced-colors: active) {
  .gesture-vslider__track {
    border: 1px solid CanvasText;
  }
  .gesture-vslider__fill,
  .gesture-vslider__thumb {
    background: Highlight;
  }
}
```

### Profile 4: Fast-Tap Interactive Button / Control

Eliminates legacy 300 ms double-tap zoom latency, iOS sticky `:hover`, and WebKit `ContentChangeObserver` two-tap DOM-mutation aborts (`§05`, `§11`), while enforcing WCAG 2.2 touch-target and focus-visibility requirements (`§07`).

```css
/* ==========================================================================
   Profile 4: Fast-Tap Interactive Button / Control
   Standards:
     - WCAG 2.2 SC 2.5.8 (Level AA): >= 24 x 24 CSS px target (or 24 px spacing)
     - WCAG 2.2 SC 2.5.5 (Level AAA): >= 44 x 44 CSS px target (Apple HIG: 44 pt)
     - Material Design 3: >= 48 x 48 dp touch target
     - WCAG 2.2 SC 2.4.7 / 2.4.13: visible keyboard focus indicator
   ========================================================================== */

:root {
  --tap-target-aa: 24px;          /* Hard WCAG 2.2 AA floor */
  --tap-target-aaa: 44px;         /* Recommended cross-platform floor */
  --tap-target-m3: 48px;          /* Material 3 ergonomic target */
}

.gesture-btn {
  position: relative;
  display: inline-flex;           /* Never plain inline — touch-action requires box */
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  box-sizing: border-box;

  /* Default to 44 px minimum (upgrade to --tap-target-m3 on coarse pointers below). */
  min-inline-size: var(--tap-target-aaa);
  min-block-size: var(--tap-target-aaa);
  padding-inline: 1rem;
  padding-block: 0.5rem;

  /* Disable double-tap-to-zoom delay WITHOUT blocking page scroll or pinch-zoom.
     Prefer `manipulation` over `none` on buttons inside scrollable lists so a
     finger landing on a button can still scroll the page! */
  touch-action: manipulation;

  /* Stable Safari 13–27.2 requires -webkit-user-select prefix! */
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;

  /* Remove native translucent flash ONLY when paired with explicit :active /
     [data-pressed] feedback below so touch taps still feel responsive. */
  -webkit-tap-highlight-color: transparent;
  -webkit-user-drag: none;

  font: inherit;
  border: 1px solid transparent;
  border-radius: 0.5rem;
  transition: transform 90ms ease-out, background-color 120ms ease-out;
}

/* Expand to Material 3's 48 px floor when primary pointer is coarse (touch).
   Remember: still inspect event.pointerType per interaction for hybrid devices! */
@media (pointer: coarse) {
  .gesture-btn {
    min-inline-size: var(--tap-target-m3);
    min-block-size: var(--tap-target-m3);
  }
}

/* Compact dense-toolbar icon button: meets 24 px AA visually while projecting
   an invisible 44 x 44 px hit area via ::after (keep >= 24 px center spacing). */
.gesture-btn--compact {
  min-inline-size: var(--tap-target-aa);
  min-block-size: var(--tap-target-aa);
  padding: 0;
}

.gesture-btn--compact::after {
  content: "";
  position: absolute;
  inset: 50%;
  inline-size: max(100%, var(--tap-target-aaa));
  block-size: max(100%, var(--tap-target-aaa));
  transform: translate(-50%, -50%);
}

/* Tangible press state (replaces removed -webkit-tap-highlight-color).
   Add [data-pressed="true"] via JS after ~64–100 ms tap-timeout inside scrollers
   so scroll-initiating touches do not flash pressed state (§01). */
.gesture-btn:active,
.gesture-btn[data-pressed="true"] {
  transform: scale(0.97);
  filter: brightness(0.92);
}

/* NEVER use bare `.gesture-btn:focus { outline: none }`.
   Use :focus-visible so keyboard / switch users always see a crisp ring while
   touch taps stay uncluttered. */
.gesture-btn:focus-visible {
  outline: 3px solid Highlight;
  outline: 3px solid var(--focus-ring-color, #005fcc);
  outline-offset: 2px;
}

/* CRITICAL iOS SAFARI GUARD (§05, §11):
   Unguarded `:hover` rules cause:
   1. Sticky hover state that stays painted after finger lift until another tap.
   2. WebKit ContentChangeObserver two-tap abort if :hover reveals/changes
      visible DOM content (first tap only triggers hover; second tap clicks!).
   Always require BOTH true hover AND fine pointer. */
@media (hover: hover) and (pointer: fine) {
  .gesture-btn {
    cursor: pointer;
  }
  .gesture-btn:hover:not(:disabled) {
    filter: brightness(1.06);
  }
}

.gesture-btn:disabled,
.gesture-btn[aria-disabled="true"] {
  opacity: 0.45;
  cursor: not-allowed;
  transform: none;
}

@media (prefers-reduced-motion: reduce) {
  .gesture-btn {
    transition: none;
  }
  .gesture-btn:active,
  .gesture-btn[data-pressed="true"] {
    transform: none;
  }
}
```

### Profile 5: Modal Dialog Backdrop Blocking Scroll Chaining

Blocking background page scroll behind a modal dialog is a perennial Safari/iOS trap. Chrome **144+** and Firefox **150+** apply `overscroll-behavior: contain` on **non-scrollable** containers, whereas Safari / Safari iOS still do **not** (WebKit Bug `243452`).

```css
/* ==========================================================================
   Profile 5: Modal Dialog Backdrop Blocking Scroll Chaining
   Companion HTML:
     <html class="has-open-modal">
       <body>
         <main id="app" inert>...</main> <!-- Baseline Apr 2023: blocks focus,
                                              clicks, selection & AT traversal -->
         <div class="gesture-modal-backdrop" role="presentation">
           <div class="gesture-modal-sheet" role="dialog" aria-modal="true"
                aria-labelledby="modal-title">
             <header class="gesture-modal-sheet__header">...</header>
             <div class="gesture-modal-sheet__body">...</div>
           </div>
         </div>
       </body>
     </html>
   Prefer native <dialog>.showModal() where feasible (auto-manages top layer &
   background inertness; still pair with ::backdrop styles below).
   ========================================================================== */

/* 1. Root viewport scroll-chaining lock:
      CSSWG RULE (§13): overscroll-behavior propagates to the viewport ONLY from
      <html> (:root) — NEVER from <body>! Putting overscroll-behavior solely on
      <body> silently fails in Firefox, Safari, and strict standards mode. */
html.has-open-modal {
  overscroll-behavior: none;
  overflow: hidden;
}

/* Optional fallback for background container marked with HTML `inert`.
   (HTML `inert` natively disables pointer events, focus, selection, find-in-page,
   and accessibility tree exposure in Chrome 102+, Firefox 112+, Safari 15.5+.) */
[inert] {
  -webkit-user-select: none;
  user-select: none;
  pointer-events: none;
}

/* 2. Full-viewport backdrop (non-scrollable container): */
.gesture-modal-backdrop,
dialog.gesture-modal::backdrop {
  position: fixed;
  inset: 0;

  /* Progressive viewport-height sizing:
     - 100vh fallback for legacy engines.
     - 100dvh adapts as mobile URL/toolbar chrome expands & collapses.
     CAVEAT: Under default `interactive-widget=resizes-visual`, the on-screen
     keyboard (OSK) does NOT shrink 100dvh — track window.visualViewport.height
     in JS when the modal contains text inputs pinned near the bottom! */
  min-block-size: 100vh;
  min-block-size: 100dvh;

  /* Safe-area padding (requires <meta name="viewport" content="..., viewport-fit=cover">). */
  padding-block-start: max(1rem, env(safe-area-inset-top, 0px));
  padding-block-end: max(1rem, env(safe-area-inset-bottom, 0px));
  padding-inline-start: max(1rem, env(safe-area-inset-left, 0px));
  padding-inline-end: max(1rem, env(safe-area-inset-right, 0px));

  /* Works natively on non-scrollable containers in Chrome/Edge 144+ & Firefox 150+! */
  overflow: hidden;
  overscroll-behavior: contain;

  /* ESSENTIAL SAFARI / iOS FALLBACK (WebKit Bug 243452):
     Safari still ignores overscroll-behavior on non-scrollable containers
     (`overflow: hidden` or `overflow: auto` with zero overflow). `touch-action: none`
     stops a finger dragging the dimmed backdrop from scrolling the page beneath. */
  touch-action: none;

  background: rgb(0 0 0 / 0.55);
  -webkit-tap-highlight-color: transparent;
}

.gesture-modal-backdrop {
  display: grid;
  place-items: center;
  z-index: 1000;
}

/* 3. Dialog surface: fixed header/footer lock touch-action, body scrolls cleanly. */
.gesture-modal-sheet {
  display: flex;
  flex-direction: column;
  inline-size: min(100%, 34rem);
  max-block-size: calc(100vh - 2rem);
  max-block-size: calc(100dvh - 2rem - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
  overflow: hidden;
  overscroll-behavior: contain;
  border-radius: 1rem;
}

.gesture-modal-sheet__header,
.gesture-modal-sheet__footer {
  flex: 0 0 auto;
  /* Prevent dragging the non-scrollable dialog chrome from leaking to root page
     on Safari iOS (WebKit Bug 243452). */
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
}

/* 4. Internally scrollable modal body: */
.gesture-modal-sheet__body {
  flex: 1 1 auto;
  min-block-size: 0;
  overflow-y: auto;
  overflow-x: hidden;

  /* Blocks chaining to background when body reaches top/bottom AND actually
     overflows (Safari 16+, Chrome 63+, Firefox 59+). On Chrome 144+ / FF 150+,
     also works when body content is shorter than max-block-size! */
  overscroll-behavior: contain;

  /* Re-allow vertical scroll and pinch-zoom inside the dialog body. */
  touch-action: pan-y pinch-zoom;

  /* Safari iOS Bug 243452 note: if body content is NOT overflowing
     (scrollHeight <= clientHeight), WebKit ignores overscroll-behavior: contain
     and chains vertical drags to the root document. Either toggle a class that
     switches body to `touch-action: none` via ResizeObserver when non-overflowing,
     or keep a 1 px invisible height surplus inside a dedicated wrapper. */
}

.gesture-modal-sheet__body.is-non-overflowing {
  touch-action: none;
}
```

### Profile 6: Stylus-Handwriting-Safe Scrollable Text Input / Editor

On Android Chromium (Android 14+ stylus handwriting / S Pen / USI), Blink's `StyleAdjuster::AdjustEffectiveTouchAction()` checks whether an editable element allows **full 4-direction panning (`kPan`, i.e., both `pan-x` AND `pan-y`)** before clearing the internal `kInternalNotWritable` flag (`§10`, `§18`). Putting single-axis `touch-action: pan-y` or `touch-action: none` on a text input — or inheriting it from a swipeable card/modal ancestor — **silently breaks OS stylus handwriting!**

```css
/* ==========================================================================
   Profile 6: Stylus-Handwriting-Safe Scrollable Text Input / Editor
   Applies to: <input type="text|search|email|url">, <textarea>,
               [contenteditable="true"], and EditContext hosts.
   ========================================================================== */

.gesture-editor {
  display: block;
  box-sizing: border-box;
  inline-size: 100%;
  min-block-size: 44px;           /* WCAG 2.2 AAA tap-target height */

  /* 1. CRITICAL ANDROID CHROMIUM STYLUS-HANDWRITING RULE (§10):
        Blink only clears `TouchAction::kInternalNotWritable` when
        `(effective_touch_action & kPan) == kPan` (BOTH pan-x AND pan-y enabled!).
        - `touch-action: pan-y`      -> BREAKS stylus handwriting!
        - `touch-action: pan-x`      -> BREAKS stylus handwriting!
        - `touch-action: none`       -> BREAKS stylus handwriting!
        - `touch-action: pan-x pan-y pinch-zoom` (or `manipulation` / `auto`)
          -> PRESERVES stylus handwriting AND eliminates 300 ms double-tap delay!
        NOTE: Because EffectiveTouchAction intersects with ancestors down to the
        nearest scroll container, an ancestor with `touch-action: pan-y` STILL
        strips `pan-x` unless this editor is its own scroll container (`overflow: auto`)
        or the ancestor uses `manipulation`. */
  touch-action: pan-x pan-y pinch-zoom;

  /* 2. Make multi-line editors explicit scroll containers so they isolate
        scroll chaining (no accidental pull-to-refresh while scrolling notes)
        and reset pan restrictions where supported. */
  overflow-y: auto;
  overflow-x: auto;
  overscroll-behavior: contain;

  /* 3. Explicitly re-enable text selection (overrides any ancestor with
        user-select: none, such as a draggable card or canvas toolbar).
        Ship BOTH prefixed and unprefixed for stable Safari 13–27.2! */
  -webkit-user-select: text;
  user-select: text;

  /* 4. Restore native iOS edit / paste / lookup / Speak callout menu. */
  -webkit-touch-callout: default;

  /* 5. PREVENT iOS SAFARI AUTO-ZOOM ON FOCUS (§05, §13):
        Safari on iOS automatically zooms the viewport whenever a focused input's
        computed font-size is strictly less than 16 CSS px. `max(16px, 1rem)`
        prevents auto-zoom while still scaling UP if the user raises their root
        font size for accessibility (never hardcode user-scalable=no!). */
  font-size: max(16px, 1rem);
  line-height: 1.5;

  /* 6. Keep caret comfortable above sticky toolbars / OSK edge during scroll. */
  scroll-padding-block: 1.5rem;
  padding: 0.625rem 0.75rem;
  overflow-wrap: break-word;
}

.gesture-editor--multiline {
  min-block-size: 7.5rem;
  max-block-size: 40dvh;
  resize: vertical;
}

.gesture-editor:focus-visible {
  outline: 2px solid var(--focus-ring-color, #005fcc);
  outline-offset: 1px;
}
```

### Profile 7: Feature-Detection & Progressive Enhancement Block

Never mix Chromium-only CSS keywords into a baseline declaration — CSS parsers discard the **entire** declaration on the first unrecognized token (`§04`, `§13`, `§23`). Isolate cutting-edge properties inside `@supports`, and remember that `overscroll-behavior-inline`/`-block` are **logical**, whereas `touch-action` keywords are strictly **physical**!

```css
/* ==========================================================================
   Profile 7: Feature-Detection & Progressive Enhancement Block
   Baseline date: December 2026
   ========================================================================== */

/* --------------------------------------------------------------------------
   7A. Directional touch-action (pan-left / pan-right / pan-up / pan-down)
       Pointer Events Level 4 ED (dropped from L3). Supported in Chromium
       (Chrome 55+, Edge 79+); UNSUPPORTED in Firefox & Safari.
       Always declare the cross-browser baseline FIRST, then layer @supports.
   -------------------------------------------------------------------------- */
.edge-drawer-handle {
  /* Cross-browser baseline (Safari, Firefox, Chromium): */
  touch-action: pan-y pinch-zoom;
}

@supports (touch-action: pan-left) {
  /* LTR: drawer opens from left edge; allow scrolling vertically, pinch-zoom,
     and swiping LEFT to dismiss while JS intercepts RIGHT pull-to-open. */
  .edge-drawer-handle {
    touch-action: pan-left pan-y pinch-zoom;
  }

  /* CRITICAL RTL RULE (§23):
     touch-action has NO logical `pan-inline-start` / `pan-inline-end` keywords!
     pan-left and pan-right remain strictly PHYSICAL left/right even inside
     dir="rtl". You MUST mirror them explicitly! */
  :dir(rtl) .edge-drawer-handle,
  [dir="rtl"] .edge-drawer-handle {
    touch-action: pan-right pan-y pinch-zoom;
  }
}

/* --------------------------------------------------------------------------
   7B. overscroll-behavior: chain (CSS Overscroll ED)
       Supported in Chrome/Edge 150+, Firefox 157+; Safari unsupported.
       Preserves scroll handoff (chaining) to the ancestor scroller while
       SUPPRESSING the inner sub-scroller's local rubber-band / stretch glow.
   -------------------------------------------------------------------------- */
.nested-feed-strip {
  /* Baseline: allows chaining (with native inner bounce on older engines). */
  overscroll-behavior-block: auto;
}

@supports (overscroll-behavior: chain) {
  .nested-feed-strip {
    /* Seamless handoff to parent feed without double rubber-band bounce. */
    overscroll-behavior-block: chain;
  }
}

/* --------------------------------------------------------------------------
   7C. Logical overscroll-behavior-inline / -block vs physical touch-action
       Logical overscroll properties follow `writing-mode` automatically
       (inline = X in horizontal-tb, Y in vertical-rl / vertical-lr).
       Chrome 77+, Edge 79+, Firefox 73+, Safari 16+.
   -------------------------------------------------------------------------- */
.writing-mode-aware-scroller {
  overflow-inline: auto;
  /* Physical fallback first, then logical override: */
  overscroll-behavior-x: contain;
  overscroll-behavior-inline: contain;
  /* Note: in vertical-rl CJK layouts, touch-action MUST also be flipped
     physically when disabling only the inline or block axis! */
  touch-action: pan-y pinch-zoom;
}

.writing-mode-aware-scroller.is-vertical-writing {
  writing-mode: vertical-rl;
  touch-action: pan-x pinch-zoom; /* Physical X is now the block axis! */
}

/* --------------------------------------------------------------------------
   7D. Single-axis scroll containers: `overflow: auto clip`
       Supported in Chrome/Edge 156+ (Firefox & Safari pending Dec 2026).
       Historically, `overflow: auto hidden` forced the hidden axis to become a
       programmatic scroll container, breaking `position: sticky` inside carousels
       and swallowing drop shadows. `overflow: auto clip` keeps Y non-scrollable!
   -------------------------------------------------------------------------- */
.sticky-friendly-carousel {
  overflow-x: auto;
  overflow-y: hidden; /* Cross-browser fallback */
}

@supports named-feature(single-axis-scroll-container) {
  .sticky-friendly-carousel {
    overflow: auto clip;
    /* Optional: expand clipped paint box so card shadows & focus rings stay intact
       (Chrome 90+, Firefox 102+; Safari unsupported for overflow-clip-margin). */
    overflow-clip-margin: 12px;
  }
}

/* --------------------------------------------------------------------------
   7E. Dynamic viewport height progressive enhancement
   -------------------------------------------------------------------------- */
.full-bleed-touch-shell {
  block-size: 100vh;
}

@supports (block-size: 100dvh) {
  .full-bleed-touch-shell {
    block-size: 100dvh;
  }
}
```

### Summary Matrix: Defensive CSS Properties, Engine Gotchas & Minimum Browser Versions

*Snapshot reflects verified baselines as of December 2026 (`§13`).*

| CSS Property / Feature | Chrome / Edge | Firefox | Safari / Safari iOS | Baseline | Key Engine Gotchas & Rules |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `touch-action: auto \| manipulation` | 36 / 12 | 52 | 13 / **9.3** | Widely Avail. | Ignored on non-replaced inlines (`<span>`, `<a>`) and `<tr>`/`<col>`. Latched at `touchstart`/`pointerdown`; mid-gesture mutation ignored. |
| `touch-action: none \| pan-x \| pan-y` | 36 / 12 | 52 | 13 / **13** | Widely Avail. | Single-axis `pan-y`/`pan-x` or `none` disables Android Chromium stylus handwriting (`kInternalNotWritable`). On iOS WebKit, `== PanY` / `== PanX` exact-equality enables Layer 2 swipe blockers. |
| `touch-action: pinch-zoom` | 56 / 12 | 85 | 13 / 13 | Widely Avail. | Standalone `pinch-zoom` diverges in Gecko (`nsIFrame.cpp` vs `TouchActionHelper.cpp`). Combining `pan-y pinch-zoom` skips WebKit Layer 2 swipe recognizers (falls back to Layer 3 zeroing). |
| `touch-action: pan-{left,right,up,down}` | 55 / 79 | **No** | **No** | No | PE L4 ED only. Always isolate behind `@supports (touch-action: pan-left)`. Strictly **physical** — mirror explicitly for `dir="rtl"`. |
| `overscroll-behavior` *(overflowing)* | 63 / 79 | 59 | 16 / 16 | Widely Avail. | Propagates to root viewport **only from `<html>`**, never `<body>`. `contain` keeps bounce; `none` kills bounce. |
| `overscroll-behavior` *(non-scrollable)* | **144 / 144** | **150** | **No** *(bug `243452`)* | No | Works on `overflow: hidden` / zero-overflow boxes in Chrome 144+ & FF 150+; Safari requires `touch-action: none` fallback (`webkit.org/b/243452`). |
| `overscroll-behavior: chain` | **150 / 150** | **157** | **No** | No | Chains scroll without local bounce/stretch effect. Gate behind `@supports (overscroll-behavior: chain)`. |
| `overscroll-behavior-inline / -block` | 77 / 79 | 73 | 16 / 16 | Widely Avail. | Logical axis (follows `writing-mode`); contrast with physical `touch-action`. |
| `scroll-snap-type` & `scroll-snap-align` | 69 / 79 | 68 *(99 full)* | 11 / 11 | Widely Avail. | Disable temporarily (`.is-dragging { scroll-snap-type: none; }`) during JS pointer scrubbing. |
| `scroll-snap-stop: always` | 75 / 79 | 103 | 15 / 15 | Widely Avail. | Prevents fast flings from skipping past multiple mandatory snap items. |
| `scroll-behavior: smooth` | 61 / 79 | 36 | 15.4 / 15.4 | Widely Avail. | **Must reset to `auto`** during manual `pointermove` `scrollLeft`/`scrollTop` writes and under `prefers-reduced-motion: reduce`. |
| `user-select` *(unprefixed)* | 54 / 79 | 69 *(And 79)* | **27.3 Preview** / **No** | No | **Always ship `-webkit-user-select` first!** Stable Safari 13–27.2 macOS and iOS require the prefix. |
| `-webkit-touch-callout` | No | No | No / **iOS 2+** | No | Suppresses iOS link/image preview callout. Does **not** disable double-tap-and-hold text loupe on its own. |
| `-webkit-tap-highlight-color` | 16 / 12 | No | TP / **iOS 4+** | No | When set to `transparent`, always provide explicit `:active` / `[data-pressed]` feedback and `:focus-visible` ring. |
| `-webkit-user-drag` | 16 / 79 *(partial)* | **No** | 3.1 / **No** | No | Ignored on Firefox and iOS Safari; always pair with HTML `draggable="false"` (Widely Avail.). |
| `overflow: clip` | 90 / 90 | 81 | 16 / 16 | Widely Avail. | Clips without creating a programmatic scroll container (preserves `position: sticky`). |
| `overflow: auto clip` *(single-axis)* | **156 / 156** | **No** | **No** | No | Guard with `@supports named-feature(single-axis-scroll-container)`. |
| `content-visibility: auto` | 85 / 85 | 125 | **26 / 26** *(full)* | Baseline 2024 | Always pair with `contain-intrinsic-size`. Display-locked Blink subtrees skip paint and emit no `TouchActionRect`s. |
| `dvh` / `svh` / `lvh` viewport units | 108 / 108 | 101 | 15.4 / 15.4 | Widely Avail. | `100dvh` tracks dynamic address bar, **not** the OSK under default `resizes-visual`. |
| `env(safe-area-inset-*)` | 69 / 79 | 65 | 11.1 / 11.3 | Widely Avail. | Evaluates to `0px` unless `viewport-fit=cover` is set in `<meta name="viewport">`. |
| HTML `inert` attribute | 102 / 102 | 112 | 15.5 / 15.5 | Widely Avail. | Disables pointer input, focus, selection, and AT traversal on background subtrees behind modals. |
| `pointer-events: none` | 2 / 12 | 3.6 | 4 / 3.2 | Widely Avail. | In Blink, visible `pointer-events: none; touch-action: none` overlays **still emit `TouchActionRect{kNone}`**, forcing main-thread hit-tests (`§10`). |
| `@media (hover: hover) and (pointer: fine)` | 41 / 12 | 64 | 9 / 9 | Widely Avail. | Guard `:hover` styles to prevent iOS sticky hover and WebKit `ContentChangeObserver` two-tap DOM-mutation aborts. |

---

## 24.8 The 50-Entry Touch Gesture Anti-Pattern & Failure-Mode Encyclopedia

Every entry below documents a real-world production failure mode cataloged across browser engine source analyses, W3C specifications, and mobile field telemetry. Organized into **10 thematic groups of 5 entries each (`#1`–`#50`)**, plus a supplementary table of **library-author workaround edge cases (`E1`–`E8`)**.

### Triage Legend: Lifecycle Status & Recommended Test Tier

When deciding whether to ship a workaround inside a gesture library (and where to catch regressions in CI), filter entries by **Status** and **Test Tier**:

- **Status classification:**
  - **`Active (must workaround)`** — Live browser bug, cross-engine divergence, or algorithmic invariant requiring an explicit runtime guard or math rule across current December 2026 engines.
  - **`Version-gated (fixed in X)`** — Fixed (or enforced/removed) starting in a known browser release; keep the workaround strictly while supporting older engines (and mark with a deprecation milestone).
  - **`Unfixable / architectural constraint`** — Normative spec rule, compositor-thread boundary, OS gesture arbitration, privacy defense, or WCAG mandate; do **not** attempt to "fix" away — design the API and CSS around it.
- **Test tier ladder** *(cheapest reliable tier that genuinely reproduces the failure mode)*:
  - **`Unit`** — Pure Vitest/Node math & FSM tests, trace replay, or synthetic DOM event suites.
  - **`CDP`** — Chromium DevTools Protocol (`Input.dispatchTouchEvent`, CPU throttling, compositor `LayerTree` / tracing).
  - **`WebDriver`** — W3C WebDriver Actions (`pointer` source) in cross-browser headless/real engines (Blink, Gecko, WebKit).
  - **`Real device (XCUITest / Android)`** — Physical phone/tablet/trackpad automation (XCUITest, Espresso/UIAutomator, hardware stylus, VoiceOver/TalkBack) where OS recognizers (`UIScrollView`, `WKContentViewInteraction`, `GestureDetector`, system edge-back) actually run.

### A. Event Model & Lifecycle (`#1`–`#5`)

| # | Anti-Pattern / Symptom | Root Cause | Affected Engines | Canonical Fix | Status | Test Tier | Cross-Ref |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **1** | **Calling `pointerdown.preventDefault()` expecting to stop page scroll.** Page scrolls anyway and fires `pointercancel`. | By W3C Pointer Events spec, `pointerdown.preventDefault()` only suppresses *compatibility mouse events* — it **never** blocks native scrolling or pinch-zoom (decoupled so compositors don't stall on JS). | All (Blink, WebKit, Gecko) | Declare CSS `touch-action` (`none`, `pan-y`, `pan-x`, `manipulation`) before the touch begins; only fall back to `{ passive: false }` `touchstart`/`touchmove` when dynamic cancellation is unavoidable. | `Unfixable / architectural constraint` | `CDP` / `WebDriver` | §04, §10, §11, §12, §13 |
| **2** | **Dual mouse + touch listeners cause double-firing ("ghost clicks").** Tapping a button toggles state twice (once on `touchend`, again ~0–300 ms later on `mousedown`/`click`). | Touch input synthesizes legacy compatibility mouse events (`mousemove` → `mousedown` → `mouseup` → `click`) after `touchend` unless suppressed. | All mobile browsers | Standardize exclusively on **Pointer Events** (`pointerdown`/`pointermove`/`pointerup` + native `click`) and inspect `e.pointerType`; if legacy Touch Events remain, call `touchend.preventDefault()` carefully or filter synthesized mouse events within the tap radius/window. | `Unfixable / architectural constraint` | `WebDriver` / `Real device (XCUITest / Android)` | §04, §05, §06 |
| **3** | **Keying active touches by array index (`touches[0]`) or tracking `isPrimary` only.** Lifting finger 1 shifts finger 2 to index `0`, snapping a drag or dropping pinch tracking. | `TouchList` indices compact on release and do not identify contacts; `isPrimary` drops all secondary pointers needed for multi-touch or overlapping rapid taps. | All | Store active contacts exclusively in `Map<number, TrackedPointer>` keyed by opaque `PointerEvent.pointerId` (or `Touch.identifier` for legacy TE L2), tracking per-contact history independently. | `Active (must workaround)` | `Unit` | §04, §24.1 |
| **4** | **Expecting `touchstart` or touch `pointerdown` to grant HTML User Activation.** Calling `audio.play()`, `requestFullscreen()`, `window.open()`, or `clipboard.writeText()` on touch-down throws `NotAllowedError` or is silently blocked. | Per HTML Living Standard, `touchstart` and touch `pointerdown` are **not** activation-triggering input events (a touch-down might turn into a scroll); transient user activation fires on `touchend`, `pointerup`, or `click` (mouse `pointerdown` activates, touch does not!). | All (strictest on WebKit & Blink) | Trigger gated APIs inside `pointerup` or `click` (never `touchstart` or touch `pointerdown`), keeping the call synchronous inside the activation turn. | `Unfixable / architectural constraint` | `WebDriver` / `Real device (XCUITest / Android)` | §04, §05, §14 |
| **5** | **Testing gestures solely with synthetic `new PointerEvent()` dispatch.** CI is green, yet real phones scroll, cancel, zoom, or ignore taps completely. | Script-dispatched `new PointerEvent()` has `isTrusted === false`, bypasses the compositor hit-test (`touch-action`, APZ, `EventRegion`), skips `UIScrollView` / `WKDeferringGestureRecognizer`, triggers zero User Activation, and omits coalescing and `pointercancel`. | All | Keep synthetic events for pure unit tests of FSM/math layers (`§24.2`–`§24.5`), and verify compositor latching, capture, and scrolling via WebDriver Actions (`pointer` source) plus real-device runs (`§24.9`). | `Unfixable / architectural constraint` | `CDP` / `WebDriver` / `Real device (XCUITest / Android)` | §14, §24.9 |

### B. CSS `touch-action`, Overflow & Scrolling (`#6`–`#10`)

| # | Anti-Pattern / Symptom | Root Cause | Affected Engines | Canonical Fix | Status | Test Tier | Cross-Ref |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **6** | **Mutating `touch-action` mid-gesture inside `pointerdown` or `pointermove`.** Setting `el.style.touchAction = 'none'` once drag starts has zero effect until the *next* touch. | All three engines resolve and latch allowed touch actions **once** at touch initiation (`touchstart`/`pointerdown`) on the compositor (`TouchActionRect`, `touchActionsForPoint`, APZ hit-test info). | All (Blink, WebKit, Gecko) | Declare final `touch-action` statically in CSS **before** the pointer lands. When an angle-dependent lock is truly required (rare), isolate inside a `touch-action: none` region or handle scroll via CSS `pan-x`/`pan-y`. | `Unfixable / architectural constraint` | `CDP` / `WebDriver` | §04, §10, §11, §12, §13 |
| **7** | **Declaring `touch-action: none` on `<span>`, `<a>`, `<tr>`, or `<col>`.** Property shows up in DevTools styles yet the browser scrolls right over the element. | Per PE L3 and engine implementations (`nsIFrame::UsedTouchAction()`, Blink `StyleAdjuster`), `touch-action` applies **only** to elements accepting CSS `width`/`height` — non-replaced inlines, table rows, row groups, columns, and column groups are skipped. | All | Promote the element to `display: inline-block`, `block`, `flex`, `inline-flex`, or `grid`, or move `touch-action` onto its enclosing block / `<td>` / `<table>` container. | `Unfixable / architectural constraint` | `CDP` / `WebDriver` | §04, §10, §12, §13 |
| **8** | **Writing unguarded `touch-action: pan-left pan-y` in a single declaration.** Horizontal swipe breaks on Safari and Firefox because `touch-action` silently reverts to `auto`! | Directional keywords (`pan-left`, `pan-right`, `pan-up`, `pan-down`) were deferred from PE L3 to PE L4 ED and are supported **only** in Chromium. Unknown tokens invalidate the *entire* CSS declaration. | WebKit (Safari / iOS), Gecko (Firefox) | Always declare a cross-browser baseline (`touch-action: pan-y pinch-zoom;`) first, then progressively enhance inside `@supports (touch-action: pan-left) { ... }` (`§24.7` Profile 7). | `Active (must workaround)` | `WebDriver` (cross-browser) | §04, §13, §24.7 |
| **9** | **Using `touch-action: pan-y` blindly without weighing `pinch-zoom` vs iOS WebKit's Layer 2 quirk.** Either users cannot pinch-zoom (WCAG 1.4.4 friction) or fast diagonal swipes feel looser on iOS when adding `pinch-zoom`. | Pure `pan-y` disables pinch-zoom. Conversely, on iOS Safari, `WKContentViewInteraction` enables its 4 opposite-axis `UISwipeGestureRecognizer`s using **exact equality** (`touchActions == TouchAction::PanY`), so `pan-y pinch-zoom` bypasses Layer 2 and relies solely on Layer 3 `WKBaseScrollView` translation zeroing. | WebKit (iOS Safari / WKWebView) | Default to `touch-action: pan-y pinch-zoom` (preserves user zoom) and validate diagonal swipe feel on physical iOS; drop `pinch-zoom` only when strict Layer 2 swipe blocking is essential and zoom remains available on surrounding content. | `Active (must workaround)` | `Real device (XCUITest)` | §05, §11, §13, §24.7 |
| **10** | **Placing `overscroll-behavior` on `<body>` instead of `<html>`, or relying on it on non-scrollable boxes in Safari.** Pull-to-refresh still triggers; dragging a modal backdrop still scrolls the page underneath on iPhone. | `overscroll-behavior` propagates to the viewport **only** from `<html>` (`:root`), never `<body>`. Furthermore, while Chrome 144+ and Firefox 150+ honor `overscroll-behavior` on non-scrollable containers, Safari still ignores it (WebKit Bug `243452`). | All (`<body>`); WebKit (`243452`) | Put viewport-level `overscroll-behavior` on `html` (`:root`). On non-scrollable modal backdrops and non-overflowing dialog bodies, always pair `overscroll-behavior: contain` with `touch-action: none` (`§24.7` Profile 5). | `Unfixable / architectural constraint` (`<body>`); `Version-gated (fixed in Chrome 144, Firefox 150)` / `Active (must workaround)` on Safari | `CDP` / `WebDriver` / `Real device (XCUITest)` | §05, §13, §24.7 |

### C. Pointer Capture & DOM Lifecycle (`#11`–`#15`)

| # | Anti-Pattern / Symptom | Root Cause | Affected Engines | Canonical Fix | Status | Test Tier | Cross-Ref |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **11** | **Assuming `touchmove`/`touchend` still bubble to `document` after removing the `touchstart` target from the DOM.** Virtualized lists or re-rendering frameworks freeze drags mid-gesture. | Per Touch Events spec, all subsequent events for an active touch target the **original `touchstart` node** even after detachment. A detached node has no ancestor chain to `document` or `window`, so delegated listeners never hear `touchend`! | All (Touch Events; subtle with PE re-render) | Never remove the active touch target mid-gesture (hide with CSS or defer unmount until end/cancel); or attach `touchmove`/`touchend`/`touchcancel` directly to `e.target`, or use Pointer Events with capture on a persistent ancestor container. | `Unfixable / architectural constraint` | `Unit` / `WebDriver` | §04, §05, §06 |
| **12** | **Ignoring WebKit `elementWasRemovedSlow()` stopping after the first matching pointer on multi-touch detach.** Second finger stays permanently "captured" or leaks active state when a node holding 2+ touches is removed. | In WebKit's capture controller, `elementWasRemovedSlow()` scans for pointers targeting the removed element and returns after queuing `lostpointercapture` for only the **first** match, stranding remaining pointers. | WebKit (Safari / iOS) | Track captured `pointerId`s inside `PointerSession`, verify `target.isConnected` on updates, attach a scoped `MutationObserver` while multi-touch captures exist, and synthetically cancel orphaned pointers on removal. | `Active (must workaround)` | `WebDriver` (WebKit) / `Real device (XCUITest)` | §11, §24.1 |
| **13** | **Calling `setPointerCapture()` on a disconnected node, with `buttons === 0`, or under active Pointer Lock.** Uncaught `InvalidStateError` / `NotFoundError` crashes the gesture handler (or silently fails). | PE L3 mandates throwing `NotFoundError` if `pointerId` is inactive and `InvalidStateError` if the element is disconnected or `document.pointerLockElement !== null`; calls without active button state (`buttons === 0`, e.g. hover moves) do not establish capture. | All | Guard with `el.isConnected && !document.pointerLockElement && e.buttons !== 0` (on `pointerdown`), wrap `el.setPointerCapture(e.pointerId)` in `try/catch`, and never assume capture succeeded without handling window-level fallback listeners. | `Unfixable / architectural constraint` | `Unit` / `WebDriver` | §04, §14, §24.1 |
| **14** | **Assuming `pointercancel` never fires during capture, or relying on stale `lostpointercapture` vs `click` ordering.** State cleared in `lostpointercapture` breaks a subsequent `click` handler (or vice versa). | Browser-initiated interruption (OS gesture, alert, scroll takeover) still fires `pointercancel` and implicitly releases capture. Under PE L3, implicit release fires `lostpointercapture` **immediately after `pointerup` and *before* `click`**, yet `click`/`auxclick`/`contextmenu` still target the capturing element! | All (PE L3) | Always bind `pointercancel` AND `lostpointercapture` symmetrically for cleanup; never expect `hasPointerCapture()` to remain `true` inside `click`, and pass gesture outcome flags explicitly across the `pointerup` → `click` boundary. | `Unfixable / architectural constraint` | `CDP` / `WebDriver` | §04, §24.1 |
| **15** | **Assuming `pointerId` is always sequential small integers (`1, 2, 3`).** Bitmask indexing (`1 << pointerId`) or array lookup (`slots[pointerId]`) overflows, collides, or writes negative properties. | `pointerId` is an opaque **signed 32-bit integer**: keyboard-activated `click` emits `-1`, Firefox mouse uses `0`, Chromium mouse uses `1`, Windows reuses hardware IDs, and iOS WebKit allocates touch IDs via `arc4random()` (wrapping across the 32-bit range!). | All (esp. WebKit & Gecko) | Treat `pointerId` strictly as an opaque lookup key inside `Map<number, T>` / `Set<number>`. Never compare relative magnitudes, shift bits by `pointerId`, or hardcode `pointerId === 1` to mean "mouse" (check `e.pointerType === 'mouse'`). | `Unfixable / architectural constraint` | `Unit` / `Real device (XCUITest)` | §04, §05, §11, §12 |

### D. Safari & WebKit Quirks (`#16`–`#20`)

| # | Anti-Pattern / Symptom | Root Cause | Affected Engines | Canonical Fix | Status | Test Tier | Cross-Ref |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **16** | **Reading `clientX`/`clientY` straight off `pointercancel`.** A dragged card, brush stroke, or bottom sheet teleports violently to the top-left corner `(0, 0)` when a gesture cancels. | Both WebKit (`PointerCaptureController::cancelPointer`) and Blink (`PointerEventFactory::CreatePointerCancelEvent`) can dispatch `pointercancel` with synthesized `(clientX: 0, clientY: 0)` coordinates instead of the finger's last position. | WebKit & Blink | On `pointercancel`, when `clientX === 0 && clientY === 0` and the tracked pointer's prior coordinates were non-zero, substitute the cached last valid `(clientX, clientY)` (marking `coordinatesSynthesized: true`, as in `PointerSession` `§24.1`). | `Active (must workaround)` | `Unit` / `Real device (XCUITest / Android)` | §05, §10, §11, §24.1 |
| **17** | **Omitting `-webkit-user-select: none` / `-webkit-touch-callout: none` on stable Safari, or expecting `touch-action: none` to block the iOS text loupe.** Long-press or double-tap-and-hold selects text, pops lookup sheets, or raises the iOS magnifying loupe on custom canvases. | Stable Safari **13–27.2** (macOS & iOS) still requires `-webkit-user-select` (unprefixed is preview-only in Safari 27.3 macOS). `touch-action: none` blocks pan/zoom, **not** iOS callout sheets or double-tap-and-hold text-selection loupes. | WebKit (Safari / iOS) | Ship `-webkit-user-select: none; user-select: none; -webkit-touch-callout: none;` on non-text gesture surfaces (`§24.7` Profile 1), and keep non-passive `touchstart` cancellation available where iOS double-tap-and-hold loupe must be suppressed. | `Version-gated (unprefixed preview in Safari 27.3 macOS)` / `Active (must workaround)` on Safari 13–27.2 & iOS loupe | `Real device (XCUITest)` | §05, §11, §13, §24.7 |
| **18** | **Unguarded `:hover` rules triggering two-tap abort & sticky hover.** Users on iPhone must tap a menu button or card **twice** to trigger `click`, and hover highlights stay frozen after lift. | WebKit's `ContentChangeObserver` monitors synchronous/short-window DOM, visibility, and style mutations during the synthetic hover step before `click`. If `:hover` reveals or mutates visible content, WebKit interprets the first tap as "preview hover" and aborts `click`! | WebKit (iOS Safari / WKWebView) | Wrap all `:hover` rules inside `@media (hover: hover) and (pointer: fine)` (`§24.7` Profile 4). Never gate visibility or layout changes on `:hover` for touch devices; use explicit tap-toggled disclosure buttons (`aria-expanded`). | `Unfixable / architectural constraint` | `Real device (XCUITest)` | §05, §11, §13, §24.7 |
| **19** | **Double-zooming on macOS Safari 15+ trackpad pinch.** Two-finger trackpad pinch zooms 2× faster than intended or jitters between two conflicting scale factors. | Unlike Chromium and Firefox (which emit only `wheel` with `ctrlKey: true`), macOS Safari 15+ emits **both** proprietary `GestureEvent` (`gesturestart`/`gesturechange`/`gestureend`) **and** `wheel` (`ctrlKey: true`) for the same trackpad pinch. | WebKit (macOS Safari 15+) | Latch a `safariGestureActive` flag on `gesturestart` (reset on `gestureend`) and suppress concurrent `wheel`+`ctrlKey` pinch handling while active — falling back to `scale = Math.exp(-deltaY / 100)` only when `GestureEvent` is absent (`§24.1`). | `Active (must workaround)` | `Unit` (dual stream) / `Real device (macOS Safari / XCUITest)` | §05, §13, §24.1 |
| **20** | **Assuming `contextmenu` fires on iOS touch long-press, or calling `.focus()` asynchronously to open the iOS keyboard.** Long-press menus never appear on iPhone; custom modal inputs focus visually without raising the OSK. | Safari on iOS does **not** fire `contextmenu` on touch long-press (WebKit Bug `213953`). Separately, iOS WebKit strictly blocks programmatic `.focus()` from summoning the software keyboard unless invoked **synchronously** inside a user-gesture event handler (`touchend`/`click`), losing trust across `setTimeout`/`await`/rAF. | WebKit (iOS Safari / WKWebView) | Implement a `LongPress` recognizer FSM (`§24.5`, ~400–500 ms with touch-slop cancellation) paired with an explicit visible action button for accessibility, rather than relying on `contextmenu`. Invoke `.focus()` synchronously inside the `click` handler (using a mounted input before async data finishes loading if needed). | `Active (must workaround)` (`213953`) / `Unfixable / architectural constraint` (OSK gesture gate) | `Real device (XCUITest)` | §05, §11, §14 |

### E. Chromium, Android & WebView Quirks (`#21`–`#25`)

| # | Anti-Pattern / Symptom | Root Cause | Affected Engines | Canonical Fix | Status | Test Tier | Cross-Ref |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **21** | **Calling `preventDefault()` in root `touchstart`/`touchmove` without `{ passive: false }`, or attaching global non-passive listeners.** Either console spams *"Unable to preventDefault inside passive event listener"* or scroll freezes for **200–1000 ms** on busy threads. | Document-level (`window`, `document`, `html`, `body`) touch listeners default to `{ passive: true }` in modern browsers. Making them `{ passive: false }` forces Blink's compositor to wait for main-thread ACK — up to Android's `TouchTimeoutHandler` (`200 ms` desktop-viewport sites / **`1000 ms`** mobile-optimized sites!). | Blink (Chrome / Edge / Android WebView), WebKit, Gecko | Prefer CSS `touch-action` so the compositor never waits on JS. Only attach `{ passive: false }` to the **smallest** leaf element that genuinely needs dynamic cancellation — never globally on `window` or `document`. | `Unfixable / architectural constraint` | `CDP` (6× CPU throttle) / `Real device (Android)` | §04, §06, §10 |
| **22** | **Ignoring `touchmove` turning `cancelable: false` mid-scroll.** Calling `e.preventDefault()` logs console intervention warnings and fails to reclaim an active scroll gesture. | Once scrolling begins (or after Android's Touch ACK timeout expires), Chromium's async touchmove intervention dispatches subsequent `touchmove` events with `cancelable: false` so scrolling never stalls on JavaScript. | Blink (also Firefox / Safari once scrolling latches) | Always check `if (e.cancelable) e.preventDefault()` before canceling, abort active custom drag state immediately when `touchmove` becomes non-cancelable (or on `pointercancel`), and commit axis decisions via CSS `touch-action` upfront. | `Unfixable / architectural constraint` | `CDP` / `Real device (Android)` | §04, §06, §10 |
| **23** | **Putting `pointer-events: none; touch-action: none` on visible transparent overlays.** Scrolling still works, yet every touch over the screen pays a hidden main-thread latency penalty (INP/scroll-start regression). | In Blink, `ObjectPainter::RecordHitTestData` only skips elements with `visibility != visible` — it does **not** check `pointer-events: none`! So a visible overlay still paints `TouchActionRect{kNone}`, forcing a blocking `touchstart` round-trip to the main thread before main-thread hit-testing discovers the overlay is pass-through. | Blink (Chrome / Edge / WebView) | Keep `touch-action: auto` on visible `pointer-events: none` overlays (`§24.7` Profile 1), and set `visibility: hidden` (or `display: none`) on hidden layers instead of `opacity: 0; pointer-events: none`. | `Active (must workaround)` | `CDP` (Tracing / `LayerTree`) | §10, §13, §24.7 |
| **24** | **Expecting Chrome Android to match AOSP's `27 mm` `minScalingSpan`, or forgetting additive `showpress_timeout` on long-press.** Tight pinches start unexpectedly early in Chrome; custom `400 ms` long-press fires *before* Chrome's native `500 ms` / `650 ms` press. | Chrome Android deliberately overrides AOSP's `27 mm` `minScalingSpan` to **`12.0 mm`** (`~75.6 dp` @ 160 dpi). Meanwhile, Chromium's `GestureDetector` schedules long-press **additively** after `showpress_timeout`: `400 + 100 = 500 ms` on Chrome Android and `500 + 150 = 650 ms` on Aura Desktop/ChromeOS! | Blink / Chromium (Android & Aura) | Define explicit app-level `minPinchSpanPx` inside your geometry/FSM layer rather than assuming native AOSP thresholds, and align custom long-press timers (`500 ms` mobile, configurable) against total effective wall-clock delay (`showpress + longpress`). | `Unfixable / architectural constraint` | `Real device (Android)` | §01, §06, §10 |
| **25** | **Applying single-axis `touch-action: pan-y` (or `pan-x` / `none`) to editable text inputs on Android.** Finger scrolling still works, yet Samsung S Pen / USI stylus handwriting-to-text completely stops initiating. | Blink's `StyleAdjuster::AdjustEffectiveTouchAction()` only clears `TouchAction::kInternalNotWritable` for editable elements when **all four pan directions** (`kPan` = `pan-x` + `pan-y`) are allowed. Single-axis `pan-y` leaves `kInternalNotWritable` set! | Blink (Chrome Android / Android WebView) | Give `<input>`, `<textarea>`, `[contenteditable]`, and `EditContext` hosts `touch-action: pan-x pan-y pinch-zoom` (or `manipulation` / `auto`), and make sure ancestor swipe containers don't strip `pan-x` (`§24.7` Profile 6). | `Active (must workaround)` | `Real device (Android + stylus)` | §10, §18, §24.7 |

### F. Gecko / Firefox Quirks (`#26`–`#30`)

| # | Anti-Pattern / Symptom | Root Cause | Affected Engines | Canonical Fix | Status | Test Tier | Cross-Ref |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **26** | **Trusting `getPredictedEvents()` unconditionally for low-latency inking.** Strokes silently lack prediction in Firefox — or worse, indexing `predicted[0]` throws `TypeError` / draws `NaN` segments. | Firefox exposes `PointerEvent.prototype.getPredictedEvents()` as a stub returning an **empty array `[]`** (Gecko Bug `1550461`). Even in supporting engines, the list can legitimately be empty on lift-off or decelerating strokes. | Gecko (Firefox); also iOS secondary touches | Guard with `const predicted = typeof e.getPredictedEvents === 'function' ? e.getPredictedEvents() : [];`, always tolerate `predicted.length === 0`, treat predicted points purely as transient ephemeral overlay tips (never commit them to permanent stroke geometry), and optionally run linear/Kalman extrapolation if prediction is required. | `Active (must workaround)` | `Unit` / `WebDriver` (Gecko) | §04, §06, §12, §18 |
| **27** | **Detecting touch capability via `'ontouchstart' in window`.** Desktop Firefox returns `false` on Windows touch laptops, older mobile emulators flip unexpectedly, and hybrid devices lock out either touch or mouse UI. | `'ontouchstart' in window` is non-standard legacy reflection that Firefox conditionally hides on desktop platforms, never indicates whether a user is *currently* touching vs mousing, and breaks on detachable 2-in-1 keyboards. | Gecko (esp. desktop touch), hybrid all | Never branch entire UIs on `'ontouchstart' in window`. Use CSS Interaction Media Features (`pointer`, `any-pointer`, `hover`, `any-hover`) for progressive affordances and inspect `e.pointerType` (`'touch' \| 'pen' \| 'mouse'`) **per event** at runtime. | `Unfixable / architectural constraint` | `Unit` / `WebDriver` (cross-browser) | §04, §06, §07, §14 |
| **28** | **Using standalone `touch-action: pinch-zoom` expecting pan suppression everywhere.** Adding a non-passive touch listener in Firefox suddenly lets single-finger panning leak through! | Gecko has a hit-test divergence between its WebRender compositor fast-path (`nsIFrame.cpp`, which properly disables both `PanX` and `PanY` for standalone `pinch-zoom`) and its main-thread fallback (`TouchActionHelper.cpp`, whose `if` branches check `NONE`, `PAN_X`, and `PAN_Y` — missing standalone `PINCH_ZOOM` and leaving both pan bits enabled!). | Gecko (Firefox) | Avoid standalone `touch-action: pinch-zoom` on regions that also attach non-passive touch listeners; use `touch-action: none` (handling pinch in JS via `§24.2`) or avoid non-passive touch listeners so Gecko stays on the WebRender fast-path. | `Active (must workaround)` | `WebDriver` (Gecko) / `Real device (Android)` | §12, §13 |
| **29** | **Assuming `Event.timeStamp` always has `100 µs` sub-millisecond precision.** At 120–240 Hz, adjacent events share identical `timeStamp` (`dt === 0`), causing `Infinity`/`NaN` velocities or zeroed One-Euro filter derivatives. | To mitigate Spectre/timing side channels, Firefox and Safari coarsen `Event.timeStamp` / `performance.now()` to **`1 ms`** by default — and Firefox's `privacy.resistFingerprinting` coarsens it all the way to **`16.667 ms`** (`60 Hz` bucket quantization)! | Gecko (esp. RFP), WebKit, Blink (`100 µs` unisolated) | Never divide directly by `t2 - t1` without guarding `dt <= 0` (e.g. minimum epsilon `dt >= 0.5 ms` or deduplicating identical timestamps); use multi-sample least-squares regression (`LSQ2` / `WLSQ1` over a `100 ms` horizon, `§24.3`) instead of single-step finite differences. | `Unfixable / architectural constraint` | `Unit` (quantized clock) / `WebDriver` (Gecko RFP) | §04, §06, §08, §12, §14 |
| **30** | **Assuming `navigator.vibrate()` provides cross-browser haptic feedback.** Calls silently do nothing on every iPhone and every Firefox user — or throw if unguarded. | `Navigator.vibrate()` was **removed in Firefox 129** (after being disabled on Android in Firefox 79) and has **never shipped in WebKit / Safari**. As of 2026, Chromium Android is the sole surviving engine implementing it. | Gecko (FF 129+), WebKit (Safari / iOS), Desktop | Always feature-test `typeof navigator.vibrate === 'function'`, treat vibration strictly as optional enhancement (never the sole confirmation cue), pair with visual/audio/ARIA feedback, and use native `<input type="checkbox" switch>` where supported for toggle haptics. | `Version-gated (removed in Firefox 129)` / `Unfixable / architectural constraint` | `Unit` / `Real device (XCUITest / Android)` | §06, §18 |

### G. Multi-Touch Geometry & Math (`#31`–`#35`)

| # | Anti-Pattern / Symptom | Root Cause | Affected Engines | Canonical Fix | Status | Test Tier | Cross-Ref |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **31** | **Centroid jump when adding or removing fingers mid-gesture.** Dropping a second finger or lifting one finger of a pinch snaps the map or photo by half the finger separation distance. | Naive handlers compute `pan = currentCentroid - initialDownCentroid`. Changing the active pointer count $N \to N \pm 1$ discontinuously shifts the mean position $\bar{p}$. | Engine-independent (math bug) | **Rebase** anchor state (`prevCentroid`, `prevSpan`, `prevAngle`, and world anchor point) on *every* pointer-count transition (`pointerdown`, `pointerup`, `pointercancel`), accumulating incremental deltas or solving frame-to-frame Procrustes similarity (`§24.2`). | `Active (must workaround)` | `Unit` (trace replay) | §08, §19, §24.2 |
| **32** | **Rotating directly with `atan2(dy, dx)` without shortest-delta `±π` unwrapping.** Twisting a photo across the horizontal left axis (`+179° → −179°`) triggers a violent **358°** snap or runaway angular velocity! | `Math.atan2` returns a principal angle in `(-π, +π]` with a branch-cut discontinuity of $2\pi$ along the negative X axis. Subtracting raw angles crosses that jump uncompensated. | Engine-independent (math bug) | Wrap every incremental angle delta into `(-π, +π]` via `dTheta = Math.atan2(Math.sin(raw), Math.cos(raw))` (or modulo subtraction while `> π` / `< -π`), accumulate unwrapped `totalAngle += dTheta`, or use 2D cross/dot products from Procrustes SVD (`§24.2`). | `Active (must workaround)` | `Unit` (property-based) | §08, §24.2 |
| **33** | **Using Android's axis-wise MAD span for $N \ge 3$ fingers.** Rotating 3 or 4 fingers *without* pinching triggers false zooming (**+3.26%** error at $N = 3$, **+41.42%** at $N = 4$!). | AOSP `ScaleGestureDetector` sums axis-aligned $\lvert x - c_x \rvert$ and $\lvert y - c_y \rvert$ (Manhattan / L1 norm) instead of Euclidean L2 distances. Under pure rigid rotation of a square from `0°` to `45°`, the L1 span inflates by $\sqrt{2} \approx 1.4142$ (**+41.42%**); for an equilateral triangle it inflates by **+3.26%**! | Engine-independent (math bug; mirrors AOSP L1) | Compute rotation-invariant **RMS Euclidean radius** $r = \sqrt{\frac{1}{N}\sum \lVert p_i - \bar{p} \rVert^2}$ (or full 2D Procrustes scale ratio $\frac{\sum (p'_i - \bar{p}') \cdot R(p_i - \bar{p})}{\sum \lVert p_i - \bar{p} \rVert^2}$, `§24.2`). | `Active (must workaround)` | `Unit` (property-based) | §01, §08, §24.2 |
| **34** | **Dividing by zero or near-zero span when two fingers overlap or touch.** `scale = span / prevSpan` yields `Infinity`, `NaN`, or a 100× single-frame blowup, corrupting the entire CSS `matrix()`. | Real fingers can converge within a few sub-pixels (or duplicate coordinates arrive on synthetic/palm touches), making the denominator `prevSpan → 0` and amplifying 1 px sensor noise wildly. | Engine-independent (math bug) | Guard scale & rotation computation behind `const MIN_SPAN_PX = 10` (typically `10–24 CSS px` for live ratio, higher for initial pinch activation); below threshold, hold `scaleDelta = 1` and `angleDelta = 0` while still allowing pure translation. | `Active (must workaround)` | `Unit` (fuzz / degenerate inputs) | §08, §19, §24.2 |
| **35** | **Updating camera `pan` before clamping `zoom` to `[minZoom, maxZoom]`.** Pinching further once zoomed all the way in/out causes the canvas to creep laterally away from the focal point! | Computing focal-point pan offset using the *unclamped* `rawScaleDelta = nextZoomUnclamped / prevZoom`, then clamping `zoom = clamp(nextZoomUnclamped, min, max)` afterwards, leaves behind phantom translation scaled by the rejected zoom ratio. | Engine-independent (math bug) | Clamp `nextZoom = clamp(prevZoom * scaleDelta, minZoom, maxZoom)` **first**, compute the *effective* ratio `k = nextZoom / prevZoom`, and solve `nextTx = focalX - k * (focalX - prevTx)` (same for `ty`). | `Active (must workaround)` | `Unit` | §08, §19, §24.2 |

### H. Slop, Velocity, Smoothing & Physics (`#36`–`#40`)

| # | Anti-Pattern / Symptom | Root Cause | Affected Engines | Canonical Fix | Status | Test Tier | Cross-Ref |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **36** | **Omitting slop subtraction on drag start.** A drawer, slider, or card remains frozen during the first `8–18 px` of movement, then visibly **pops/jumps** to the finger. | Using raw `currentX - startX` the moment `Math.hypot(dx, dy) > touchSlop` injects the entire slop radius on frame 1 as a step discontinuity. | Engine-independent (UX bug) | On slop exit, subtract the signed slop vector (`offset = dx - Math.sign(dx) * slop` for 1D, or `v * (len - slop) / len` for 2D) — or rebase `anchor = currentPos` — so visual motion starts smoothly from `0 px`. | `Active (must workaround)` | `Unit` | §01, §07, §08, §24.5 |
| **37** | **Using raw two-sample finite-difference velocity at 120–1000 Hz, or trusting `pointerup` coordinates.** Fling direction occasionally reverses on lift-off, flicks feel wildly inconsistent across devices, or resting a finger before release still launches a fling! | High-rate noise scales as $O(1 / \Delta t)$ (`1 px` jitter over `1 ms` = `1000 px/s`!). Additionally, lifting a finger causes **capacitive peel-off centroid shift** on the last `1–2` samples, and failing to clear history after a pause leaks pre-pause speed. | All (worst on 120–1000 Hz panels) | Fit weighted polynomial regression (`LSQ2` / `WLSQ1`) or Android `IMPULSE` energy integration over a `100 ms` ring buffer (`§24.3`), discard/downweight the final `pointerup` coordinate, and return `0` when the gap since last move exceeds `ASSUME_POINTER_STOPPED_TIME` (`40 ms`). | `Unfixable / architectural constraint` (sensor physics) / `Active (must workaround)` | `Unit` (trace replay) / `Real device (Android 120 Hz / XCUITest)` | §02, §08, §18, §24.3 |
| **38** | **Frame-rate-dependent EMA smoothing (`x += 0.2 * (target - x)`).** Drag smoothing feels crisp on 60 Hz, 2× stiffer/faster on 120 Hz ProMotion iPhones, and sluggish during 30 Hz drops. | Constant blending factor $\alpha$ assumes fixed $\Delta t = 16.67\text{ ms}$; doubling display refresh rate applies $(1 - \alpha)^2$ per 16.67 ms instead of $(1 - \alpha)$. | All (esp. 120 Hz ProMotion / LTPO) | Compute continuous-time decay $\alpha(\Delta t) = 1 - e^{-\Delta t / \tau}$ (or `1 - Math.pow(1 - alpha60, dt / 16.6667)`), or use the velocity-adaptive **One-Euro Filter** (`§24.4`), which eliminates both jitter at rest and lag during fast strokes across any refresh rate. | `Active (must workaround)` | `Unit` (60 vs 120 vs 240 Hz step invariance) | §08, §18, §24.4 |
| **39** | **Mixing `px/ms` and `px/s` velocity units (1000× bug).** Flings teleport to infinity on a gentle swipe — or stop dead after 0.5 px! | Platform APIs disagree on time denominators: Android `VelocityTracker.computeCurrentVelocity(1000)` and UIKit `UIPanGestureRecognizer.velocity` return **`px/s`**, whereas `UIScrollView` `DecelerationRate` (`0.998`/`0.99` per ms) and `dt` from `performance.now()` operate in **`ms`** (`px/ms`). | Engine-independent (math bug) | Suffix every velocity variable and type with explicit units (`vxPxPerSec` vs `vxPxPerMs`), standardize on `px/s` across public APIs (converting via `/ 1000` inside `ms`-stepped formulas), and clamp fling speeds to `[50, 8000] px/s`. | `Active (must workaround)` | `Unit` | §02, §03, §08, §16, §24.3 |
| **40** | **Omitting `DOUBLE_TAP_MIN_TIME` (`40 ms`) debounce, or leaving `scroll-behavior: smooth` on during JS `scrollLeft` drags.** Noisy touch digitizers register accidental double-taps on a single tap; custom drag-to-scroll carousels rubber-lag behind the cursor. | Capacitive contact bounce can emit two taps separated by `< 40 ms` (faster than human physiology). Meanwhile, mutating `el.scrollLeft` in `pointermove` while CSS `scroll-behavior: smooth` is active spawns overlapping smooth animations each frame. | All | Enforce AOSP's `40 ms` `DOUBLE_TAP_MIN_TIME` lower bound alongside `300 ms` `DOUBLE_TAP_TIMEOUT` (`§24.5`), and toggle `.is-dragging { scroll-behavior: auto; scroll-snap-type: none; }` during manual JS scroll drags (`§24.7` Profile 2). | `Active (must workaround)` | `Unit` (40 ms debounce) / `CDP` & `WebDriver` (`scrollLeft` drag) | §01, §13, §24.5, §24.7 |

### I. Viewport, Keyboard, RTL & High-Frequency Input (`#41`–`#45`)

| # | Anti-Pattern / Symptom | Root Cause | Affected Engines | Canonical Fix | Status | Test Tier | Cross-Ref |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **41** | **Ignoring dynamic address bar and `visualViewport` offset/scale.** Floating toolbars drift off-screen under pinch-zoom; mid-drag `clientY` jumps discontinuously when mobile browser chrome retracts or expands. | `position: fixed` and `clientX/Y` anchor to the **layout viewport**, which shifts and diverges from the user-visible region (`visualViewport.offsetLeft/Top`, `visualViewport.scale`, `visualViewport.height`) during pinch-zoom and dynamic toolbar retraction. | All mobile browsers (esp. iOS Safari & Chrome Android) | Position floating HUDs/popovers using `window.visualViewport` (`resize` + `scroll` listeners), avoid relying on `clientY` delta across viewport height jumps without rebasing, and transform pointer coordinates through `getBoundingClientRect()` (which stays consistent in layout-viewport CSS px). | `Unfixable / architectural constraint` | `CDP` (page scale) / `Real device (XCUITest / Android)` | §05, §13, §19 |
| **42** | **Trusting `100vh` (or assuming `100dvh` shrinks for the OSK).** Bottom action bar hides beneath Safari's bottom bar (`100vh`), or disappears behind the on-screen keyboard (`100dvh`). | `100vh` equals the **large** viewport (`100lvh`), clipped when toolbars are visible. `100dvh` adapts to toolbars, **but** under default `interactive-widget=resizes-visual`, the OSK resizes only the visual viewport — leaving `100dvh` unchanged! | All mobile browsers (`interactive-widget` preview in Safari 27.3) | Use `100dvh` (or `100svh` for jank-free fixed layouts) with `100vh` fallback plus `env(safe-area-inset-bottom)`. For keyboard-pinned composers, listen to `visualViewport.resize` (or opt into `interactive-widget=resizes-content` where supported, with JS fallback for stable Safari). | `Version-gated (interactive-widget in Chrome And 108, FF And 133, Safari 27.3 preview)` / `Active (must workaround)` on older Safari | `Real device (XCUITest / Android)` | §05, §13, §24.7 |
| **43** | **Treating `touch-action: pan-left`/`pan-right` as logical RTL keywords, or reversing media-scrubber direction in RTL.** Arabic/Hebrew edge drawers lock the wrong swipe side; RTL audio/video timelines play backward when scrubbed right! | CSS `touch-action` directional tokens are strictly **physical** (no `pan-inline-start`). Separately, W3C/Unicode/Apple/Material i18n guidelines dictate that **time-based media scrubbers** stay left-to-right (past → future) even in RTL locales, unlike page carousels and navigation swipes which *do* mirror! | All (i18n/RTL UX) | Explicitly mirror `pan-left` ↔ `pan-right` under `:dir(rtl)` (`§24.7` Profile 7), use logical `overscroll-behavior-inline` & `scroll-padding-inline`, and keep audio/video progress scrubbers physically LTR (`dir="ltr"`). | `Unfixable / architectural constraint` | `Unit` / `WebDriver` (`dir="rtl"`) | §13, §23, §24.7 |
| **44** | **Calling `getCoalescedEvents()` / `pointerrawupdate` on insecure HTTP, or expecting iOS coalescing on secondary fingers.** Works on `localhost`, crashes with `TypeError` on LAN `http://192.168.x.x` staging; two-finger iPad curves look faceted on finger 2. | Both APIs are gated behind **`[SecureContext]`** (Chrome 129+ / 142+, Safari 18.2+ for `getCoalescedEvents`; `pointerrawupdate` is unsupported in Safari). On iOS WebKit, `WKTouchEventsGestureRecognizer` only collects coalesced/predicted samples for **`touchIndex == 0`** (WebKit FIXME `284852`)! | All (`[SecureContext]`); WebKit (`284852`) | Feature-detect `typeof e.getCoalescedEvents === 'function'` at call time (falling back to `[e]`), serve staging over HTTPS, never require `pointerrawupdate` for correctness, and test multi-finger drawing curves assuming finger `> 0` receives only 1 sample per frame on iOS. | `Version-gated ([SecureContext] enforced Chrome 129/142, Safari 18.2)` + `Active (must workaround)` (WebKit `284852`) | `Unit` (non-secure mock) / `Real device (XCUITest)` | §04, §05, §06, §11, §14 |
| **45** | **Relying on `movementX`/`movementY` raw values across browsers.** Orbit cameras and fine scrubbers spin at 2× speed on HiDPI screens or silently drop slow sub-pixel drags! | `movementX`/`movementY` historically suffer from integer truncation (dropping fractional `< 1 px` slow motions) and cross-browser DIP vs physical-pixel inconsistencies (`crbug.com/41364801`). | Blink (`41364801`), WebKit, Gecko | Outside active Pointer Lock (`document.pointerLockElement`), compute deltas directly from `clientX - prevClientX` / `clientY - prevClientY` (using `getCoalescedEvents()` when high density is desired). Under Pointer Lock, test scaling carefully across `devicePixelRatio` values. | `Active (must workaround)` | `WebDriver` / `Real device` (HiDPI `dpr >= 2`) | §04, §06, §17 |

### J. Accessibility, Security & System Gestures (`#46`–`#50`)

| # | Anti-Pattern / Symptom | Root Cause | Affected Engines | Canonical Fix | Status | Test Tier | Cross-Ref |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **46** | **Shipping multipoint/path-only or drag-only interactions with no single-pointer alternative.** Users with motor impairments, switch controls, head pointers, or VoiceOver/TalkBack are completely blocked from zooming, reordering, or dismissing. | Violates **WCAG 2.2 SC 2.5.1 (Level A, Pointer Gestures)** and **SC 2.5.7 (Level AA, Dragging Movements)**, which legally/normatively mandate single-pointer, non-dragging alternatives (unless essential, e.g. freehand drawing). | All (WCAG / Assistive Tech) | Always pair pinch/rotate with `+`/`−`/`Reset` buttons, pair swipe-to-dismiss / carousels with Prev/Next/Close buttons, pair drag-reorder lists with Move Up / Move Down buttons, and pair sliders with clickable tracks + keyboard arrow handling (`§24.6`). | `Unfixable / architectural constraint` | `WebDriver` (a11y) / `Real device (VoiceOver & TalkBack)` | §07, §24.6 |
| **47** | **Triggering destructive or state-changing actions on `pointerdown`.** Resting a finger on "Delete" or "Send" while trying to scroll immediately executes the action with no chance to abort. | Violates **WCAG 2.2 SC 2.5.2 (Level A, Pointer Cancellation)**: single-pointer actions must avoid executing on the down-event (unless essential, e.g. piano key) and allow sliding off-target before lifting to abort. | All | Execute actions on **`pointerup`** (verifying the finger remained inside the hit area) or native **`click`**, never `pointerdown`. If a down-event starts a reversible drag/preview, allow aborting on release outside the target or via Undo. | `Unfixable / architectural constraint` | `Unit` / `WebDriver` | §07, §24.5 |
| **48** | **Undersized interactive targets (`< 24 × 24 CSS px`) packed tightly together.** High fat-finger miss rates, rage-taps, and WCAG 2.2 AA audit failure. | Human fingertip pads average `8–10 mm` (`~44–48 CSS px`); small `16 px` icons without spacing violate **WCAG 2.2 SC 2.5.8 (Level AA, `24 × 24 CSS px` minimum or 24 px offset clearance)** and fall far short of **SC 2.5.5 AAA (`44 px`)** / Material 3 (`48 dp`). | All | Size primary touch targets to **`44–48 CSS px`** (`§24.7` Profile 4). For compact visual chrome (icons, thin slider rails), expand the interactive hit area using padding or invisible `::before`/`::after` pseudo-elements while maintaining non-overlapping spacing. | `Unfixable / architectural constraint` | `CDP` / `WebDriver` (bounding-box audit) | §07, §24.7 |
| **49** | **Disabling mouse listeners once touch fires, or treating `@media (pointer: coarse)` as immutable truth.** On Surface/Chromebook/iPad-with-trackpad hybrid devices, plugging in a mouse stops buttons or dragging from working! | Violates **WCAG 2.2 SC 2.5.6 (Level AAA, Concurrent Input Mechanisms)**. `@media (pointer: coarse)` reflects only the OS's *primary* pointer snapshot — users freely alternate finger, stylus, mouse, and keyboard mid-session. | All hybrid desktop / tablet OSes | Keep Pointer Events accepting `'touch'`, `'pen'`, and `'mouse'` concurrently. Dynamically select slop/ergonomics from `e.pointerType` **on every event** (e.g., `8 px` touch vs `1–3 px` mouse slop), never locking the app into a permanent "touch mode". | `Unfixable / architectural constraint` | `Unit` / `WebDriver` (mixed `pointerType`) / `Real device` (hybrid) | §04, §07, §17 |
| **50** | **Trapping system edge-back / Home-indicator zones, or leaving stuck pointers after `pointercancel`-less drops.** Edge gestures collide with iOS/Android Back swipe; dragging right when a call, Control Center, or app-switcher opens freezes the UI permanently. | OS system recognizers claim screen edges (`~16–32 px` inset) and the bottom Home indicator, preempting web gestures — and iOS Safari can interrupt a touch session via system sheets/app-switch **without** firing `pointerup` or `pointercancel`. | All mobile OSes (esp. iOS Safari / Android 10+ gesture nav) | Keep custom horizontal drag handles inset away from `0–24 px` physical screen edges and respect `env(safe-area-inset-*)`. In `PointerSession` (`§24.1`), purge stale pointers on `visibilitychange` (`hidden`), `blur`, `pagehide`, AND when a new `isPrimary` `pointerdown` arrives for the same `pointerType`. | `Unfixable / architectural constraint` (OS edge priority) + `Active (must workaround)` (missed cancel recovery) | `Unit` (lifecycle events) / `Real device (XCUITest / Android)` | §05, §07, §16, §24.1 |

### Additional Library-Author Workaround Edge Cases (`E1`–`E8`)

Beyond the 50 headline anti-patterns, gesture-library maintainers routinely hit these eight lower-level spec and engine edge cases when hardening `PointerSession` (`§24.1`) and Shadow DOM / iframe integrations:

| ID | Edge Case / Failure Mode | Root Cause | Affected Engines | Canonical Library Guard | Status | Test Tier | Cross-Ref |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **E1** | **Native HTML5 drag silently kills an active pointer stream.** Dragging an `<img>`, `<a href>`, or `[draggable="true"]` fires `dragstart` and stops `pointermove`/`pointerup` cold. | Historically browsers aborted pointer delivery on drag start without completing a clean `pointercancel`/`pointerup` sequence; Chromium aligned stream suppression via `SuppressPointerStreamAfterDragEnabled`. | Chrome `< 148`, Safari, Firefox | Optionally invoke `dragstart.preventDefault()` while a pointer session is active (`preventNativeDrag`, `§24.1`), set `draggable="false"` + `-webkit-user-drag: none`, and treat uncanceled `dragstart` as a pointer cancel. | `Version-gated (fixed in Chrome 148)` / `Active (must workaround)` on older Chrome & other engines | `CDP` / `WebDriver` | §04, §06, §10, §24.1 |
| **E2** | **Chorded mouse buttons & missed `pointerup` outside window / across `alert()`.** Pressing right mouse button while holding left fires `pointermove` (not `pointerdown`); releasing outside leaves a stuck mouse drag. | PE L3 transitions `buttons` bitmask on `pointermove` (`button !== -1`) during chorded presses; OS modal dialogs or uncaptured cross-window releases drop `pointerup`, so the next hover `pointermove` enters with `e.buttons === 0`. | All desktop browsers | Track `buttons` bitmask transitions (`0→1, 1→4, 2→2, 3→8, 4→16`) inside `pointermove`, and synthesize pointer end/cancel when an active mouse/pen contact delivers `pointermove` with `e.buttons === 0`. | `Unfixable / architectural constraint` | `Unit` / `WebDriver` | §04, §06, §24.1 |
| **E3** | **iOS root `WKContentView` single-boolean pan-prevention overwrite.** Touch 1 lands on a `touch-action: pan-y` handle, touch 2 lands on an adjacent `touch-action: auto` area — root `_preventsPanningInXAxis` flips mid-gesture! | On the iOS root scroll view, `_preventsPanningInXAxis` and `_preventsPanningInYAxis` are **single booleans** on `WKContentView` overwritten on each new `Pressed` touch point (cleared only when all contacts release and `!isScrollingOrZooming()`). | WebKit (iOS Safari / WKWebView) | Give the entire multi-touch interactive surface (and immediate gutter around handles) a consistent `touch-action` rule rather than mixing conflicting single-axis values under concurrent root touches. | `Active (must workaround)` | `Real device (XCUITest)` | §11 |
| **E4** | **Stylus inverted eraser (`button: 5`, `buttons: 32`) & empty `pointerType: ""`.** Libraries asserting `e.button === 0` or switching strictly over `'touch' \| 'pen' \| 'mouse'` drop eraser strokes or crash on unknown HID devices. | PE L3 defines pen eraser as `button = 5` / `buttons = 32` (`0x20`), and specifies `pointerType = ""` when the UA cannot classify an input device. | All (esp. Windows/Android stylus & AT bridges) | Type `pointerType` as `'touch' \| 'pen' \| 'mouse' \| (string & {})` (`§24.1`), explicitly branch eraser mode on `e.button === 5 \|\| (e.buttons & 32) !== 0`, and treat unknown `pointerType` gracefully with safe defaults. | `Unfixable / architectural constraint` | `Unit` / `Real device (Android + stylus / iPadOS)` | §04, §17, §18, §24.1 |
| **E5** | **`<iframe>` barriers break both `touch-action` inheritance and uncaptured drags.** Dragging across a cross-origin `<iframe>` freezes movement; parent `touch-action: none` does not constrain child iframe content. | Per PE L3, `touch-action` does **not** cross `<iframe>` boundaries (and Gecko's `TouchActionHelper` stops at the content-process root under Fission). Uncaptured pointers moving over a child iframe dispatch exclusively inside the iframe document. | All (Blink, WebKit, Gecko Fission) | Call `setPointerCapture()` on `pointerdown` for drags that may sweep over embedded iframes (or temporarily set `iframe { pointer-events: none; }` during active drags), and declare `touch-action` *inside* same-origin iframe documents directly. | `Unfixable / architectural constraint` (spec boundary) / `Active (must workaround)` (Fission IPC) | `CDP` / `WebDriver` | §04, §12, §13 |
| **E6** | **Shadow DOM `pointerenter`/`pointerleave` `composed: false` & `lostpointercapture` target on detach.** Host listeners outside a ShadowRoot never receive `pointerenter`/`pointerleave`, and element-scoped `lostpointercapture` never fires when the captured node is removed. | Under PE L3, `pointerenter`/`pointerleave` are **`composed: false`** (unlike all other PointerEvents), and removing a captured node fires `lostpointercapture` asynchronously on **`document`**, not the detached node! | All (PE L3) | Attach `lostpointercapture` fallback on `document` (or track `isConnected` in `PointerSession`), use `pointerover`/`pointerout` (`composed: true`) or `e.composedPath()[0]` when crossing shadow boundaries, and watch `display: contents` hosts. | `Unfixable / architectural constraint` | `Unit` / `WebDriver` | §04, §12, §24.1 |
| **E7** | **PE L3 `click`/`auxclick`/`contextmenu` MouseEvent `button`/`buttons` & coordinate rounding.** Code treating `click` identically to `pointerup` breaks on `pointerId === -1`, `buttons`, or fractional coords. | PE L3 upgraded `click`/`auxclick`/`contextmenu` to `PointerEvent` (not compat mouse events), but requires **MouseEvent** `button`/`buttons` semantics, `pointerId = -1` for keyboard clicks, and `Math.floor` rounding when only PE carries sub-pixel coordinates. | All (PE L3 rollouts) | Do **not** route `click` directly into a `pointerup` state reducer expecting identical `button`/`buttons` or active `pointerId` entries in `Map<number, TrackedPointer>`; inspect `e.pointerId === -1` to recognize keyboard/AT activation. | `Unfixable / architectural constraint` | `Unit` / `WebDriver` | §04 |
| **E8** | **Palm rejection leakage & native Android `MotionEvent.FLAG_CANCELED` gap.** Resting a palm during stylus inking spawns spurious stray dots or cancels pan/zoom. | Android's `MotionEvent.FLAG_CANCELED` (API 33+) is not checked inside AOSP's `GestureDetector`, and low-level capacitive digitizers occasionally emit initial palm contact `touch` events before OS rejection fires `pointercancel`. | Android WebView / iPadOS / touch digitizers | Buffer initial `touch` ink samples briefly when a `'pen'` pointer was active within the last `~500 ms` ("pen priority mode"), reject contacts with abnormally large radius (`Math.max(e.width, e.height) > 60` CSS px on canvas inking), and roll back unconfirmed stroke segments on `pointercancel`. | `Active (must workaround)` | `Unit` (trace replay) / `Real device (iPadOS + Pencil / Android + stylus)` | §01, §18, §19 |

---

## 24.9 Interactive Diagnostics & Telemetry Checklist

Touch gesture bugs rarely reproduce cleanly in desktop DevTools alone: compositor latching, capacitive lift-off jitter, WebKit `pointercancel` `(0, 0)` coordinates, and OS gesture handoffs depend on real hardware and live timings. Running a passive, zero-allocation-friendly JSONL sidecar alongside `PointerSession` (`§24.1`) lets engineers record failing field sessions, flag known engine anomalies **in real time**, and replay exact event streams inside deterministic unit tests.

> **Zero-Observer-Effect Listener Rule:** Every listener registered by `PointerTraceRecorder` MUST pass `{ passive: true, capture: true }`. Attaching a non-passive `touchstart`/`touchmove` listener for telemetry would itself trigger main-thread Touch ACK waits (`200 ms` / `1000 ms` on Android, `§24.8 #21`) and alter Gecko's hit-test path (`§24.8 #28`) — creating a classic Heisenbug.

### Complete Standalone TypeScript Implementation (`pointer_trace_recorder.ts`)

```ts
/**
 * pointer_trace_recorder.ts
 * Standalone, zero-dependency JSONL field trace recorder & real-time anomaly
 * detector for Pointer, Touch, Wheel, Safari Gesture, Drag, and lifecycle events.
 *
 * Conventions: strict TypeScript (`strict: true`, `noUncheckedIndexedAccess`),
 * zero external imports, TypeScript `private` internals (no `#` or `_` prefixes).
 */

/** Real-time anomaly flags raised automatically during recording. */
export type TraceAnomalyFlag =
  | 'ZERO_COORD_CANCEL'
  | 'STUCK_POINTER_LEAK'
  | 'NON_MONOTONIC_TIMESTAMP'
  | 'UNEXPECTED_NON_CANCELABLE_MOVE'
  | 'SECONDARY_COALESCED_EMPTY'
  | 'DUAL_PINCH_WHEEL_AND_GESTURE'
  | 'LARGE_INTERFRAME_GAP_GT_40MS'
  | 'BUTTONS_ZERO_ON_TOUCH_MOVE'
  | 'DETACHED_TARGET'
  | 'DRAGSTART_DURING_POINTER';

/** Session header emitted as the first line of every JSONL export. */
export interface PointerTraceMeta {
  readonly recordType: 'meta';
  readonly schemaVersion: 1;
  readonly startedAtIso: string;
  readonly origin: string;
  readonly isSecureContext: boolean;
  readonly userAgent: string;
  readonly devicePixelRatio: number;
  readonly maxTouchPoints: number;
  readonly innerWidth: number;
  readonly innerHeight: number;
  readonly dir: string;
  readonly writingMode: string | null;
  readonly media: {
    readonly hoverHover: boolean;
    readonly anyHoverHover: boolean;
    readonly pointerFine: boolean;
    readonly pointerCoarse: boolean;
    readonly reducedMotion: boolean;
  };
  readonly supportsCoalesced: boolean;
  readonly supportsPredicted: boolean;
  readonly supportsPointerRawUpdate: boolean;
  readonly supportsSafariGesture: boolean;
}

/** Canonical per-event JSONL record captured by PointerTraceRecorder. */
export interface PointerTraceEntry {
  readonly seq: number;
  /** High-resolution recorder wall clock (`performance.now()`), in ms. */
  readonly t: number;
  /** Raw DOM `Event.timeStamp`, in ms. */
  readonly eventTimeStamp: number;
  /** Delta `eventTimeStamp` vs previous sample on same `pointerId` (or global prev), in ms. */
  readonly dt: number;
  readonly type: string;
  readonly pointerId: number | null;
  readonly pointerType: string | null;
  readonly isPrimary: boolean | null;
  readonly button: number | null;
  readonly buttons: number | null;
  readonly clientX: number | null;
  readonly clientY: number | null;
  readonly pageX: number | null;
  readonly pageY: number | null;
  readonly pressure: number | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly tiltX: number | null;
  readonly tiltY: number | null;
  readonly altitudeAngle: number | null;
  readonly azimuthAngle: number | null;
  readonly twist: number | null;
  readonly coalescedCount: number | null;
  readonly predictedCount: number | null;
  readonly cancelable: boolean;
  readonly defaultPrevented: boolean;
  readonly isTrusted: boolean;
  /** Privacy-safe element descriptor (tag#id.class[connected|detached]); never captures text/PII. */
  readonly target: string;
  readonly hasCapture: boolean;
  readonly computedTouchAction: string | null;
  readonly vvScale: number | null;
  readonly vvOffsetTop: number | null;
  readonly vvHeight: number | null;
  readonly anomalies: readonly TraceAnomalyFlag[];
}

/** Optional Pointer Events Level 3 spherical stylus properties (for older DOM lib compat). */
interface PointerEventWithLevel3 extends PointerEvent {
  readonly altitudeAngle?: number;
  readonly azimuthAngle?: number;
}

/** Optional macOS / iOS WebKit proprietary GestureEvent shape. */
interface SafariGestureEventLike extends Event {
  readonly scale?: number;
  readonly rotation?: number;
  readonly clientX?: number;
  readonly clientY?: number;
}

/** Configuration options for PointerTraceRecorder. */
export interface PointerTraceRecorderOptions {
  /** Root element/window to observe. Defaults to `window`. */
  readonly target?: EventTarget;
  /** Fixed ring-buffer capacity (prevents unbounded heap growth). Default: `4096`. */
  readonly maxEntries?: number;
  /** Inter-frame gap threshold (ms) matching AOSP `ASSUME_POINTER_STOPPED_TIME`. Default: `40`. */
  readonly interframeGapMs?: number;
  /** Elapsed inactivity (ms) after which an active pointer is flagged as leaked on sweep. Default: `15000`. */
  readonly stuckPointerTimeoutMs?: number;
  /** Window (ms) within which `wheel` (`ctrlKey`) + Safari `gesture*` count as dual pinch. Default: `250`. */
  readonly dualPinchWindowMs?: number;
  /**
   * Controls `getComputedStyle(el).touchAction` sampling cost:
   * - `'down-only'` (default): read on `pointerdown`/`touchstart` and cache per active pointer.
   * - `'always'`: read on every event (useful for diagnosing mid-gesture CSS mutations).
   * - `'never'`: always store `null` (lowest overhead on 1000 Hz gaming mice / pens).
   */
  readonly sampleComputedTouchAction?: 'down-only' | 'always' | 'never';
  /** Also capture high-frequency `pointerrawupdate` events when supported. Default: `false`. */
  readonly recordRawUpdate?: boolean;
  /** Also observe passive `touchstart`/`touchmove`/`touchend`/`touchcancel` for intervention detection. Default: `true`. */
  readonly recordTouchEvents?: boolean;
  /** Optional periodic stale-pointer sweep interval in ms (`0` disables timer). Default: `0`. */
  readonly sweepIntervalMs?: number;
  /** Optional real-time callback invoked whenever an entry triggers >= 1 anomaly flag. */
  readonly onAnomaly?: (flags: readonly TraceAnomalyFlag[], entry: PointerTraceEntry) => void;
  /** Optional clock provider (override in deterministic unit tests). */
  readonly now?: () => number;
}

/** Summary report returned by `getSummary()`. */
export interface PointerTraceSummary {
  readonly totalCaptured: number;
  readonly bufferedCount: number;
  readonly droppedCount: number;
  readonly activePointerIds: readonly number[];
  readonly eventCounts: Readonly<Record<string, number>>;
  readonly anomalyCounts: Readonly<Record<TraceAnomalyFlag, number>>;
  readonly moveDtStatsMs: {
    readonly count: number;
    readonly min: number;
    readonly p50: number;
    readonly p95: number;
    readonly max: number;
    readonly estimatedHz: number;
  };
}

/** Per-contact tracking record maintained internally by PointerTraceRecorder. */
interface ActiveContactState {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly isPrimary: boolean;
  readonly downTarget: EventTarget | null;
  lastClientX: number;
  lastClientY: number;
  lastEventTimeStamp: number;
  lastWallTime: number;
  cachedTouchAction: string | null;
  hasCapture: boolean;
  lastCoalescedCount: number | null;
}

const ALL_ANOMALY_FLAGS: readonly TraceAnomalyFlag[] = [
  'ZERO_COORD_CANCEL',
  'STUCK_POINTER_LEAK',
  'NON_MONOTONIC_TIMESTAMP',
  'UNEXPECTED_NON_CANCELABLE_MOVE',
  'SECONDARY_COALESCED_EMPTY',
  'DUAL_PINCH_WHEEL_AND_GESTURE',
  'LARGE_INTERFRAME_GAP_GT_40MS',
  'BUTTONS_ZERO_ON_TOUCH_MOVE',
  'DETACHED_TARGET',
  'DRAGSTART_DURING_POINTER',
];

const POINTER_EVENT_TYPES = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'gotpointercapture',
  'lostpointercapture',
  'click',
  'contextmenu',
] as const;

const TOUCH_EVENT_TYPES = [
  'touchstart',
  'touchmove',
  'touchend',
  'touchcancel',
] as const;

const GESTURE_EVENT_TYPES = [
  'gesturestart',
  'gesturechange',
  'gestureend',
] as const;

export class PointerTraceRecorder {
  private readonly observeTarget: EventTarget;
  private readonly maxEntries: number;
  private readonly interframeGapMs: number;
  private readonly stuckPointerTimeoutMs: number;
  private readonly dualPinchWindowMs: number;
  private readonly sampleTouchAction: 'down-only' | 'always' | 'never';
  private readonly recordRawUpdate: boolean;
  private readonly recordTouchEvents: boolean;
  private readonly sweepIntervalMs: number;
  private readonly onAnomaly:
    | ((flags: readonly TraceAnomalyFlag[], entry: PointerTraceEntry) => void)
    | undefined;
  private readonly now: () => number;

  private readonly ring: Array<PointerTraceEntry | undefined>;
  private ringHead = 0;
  private ringSize = 0;
  private seq = 0;
  private droppedCount = 0;

  private readonly activeContacts = new Map<number, ActiveContactState>();
  private readonly lastPointerTimeStamp = new Map<number, number>();
  private readonly eventCounts: Record<string, number> = Object.create(null) as Record<
    string,
    number
  >;
  private readonly anomalyCounts: Record<TraceAnomalyFlag, number> =
    this.createZeroAnomalyCounts();
  private readonly moveDeltasMs: number[] = [];

  private lastGlobalEventTimeStamp: number | null = null;
  private primaryTouchId: number | null = null;
  private primaryRecentCoalescedMax = 0;
  private safariGestureActive = false;
  private lastSafariGestureWallTime = -Infinity;
  private lastCtrlWheelWallTime = -Infinity;

  private running = false;
  private abortController: AbortController | null = null;
  private sweepTimer: ReturnType<typeof setInterval> | null = null;
  private meta: PointerTraceMeta;

  constructor(options: PointerTraceRecorderOptions = {}) {
    this.observeTarget =
      options.target ??
      (typeof globalThis.window !== 'undefined' ? globalThis.window : new EventTarget());
    this.maxEntries = Math.max(16, Math.floor(options.maxEntries ?? 4096));
    this.interframeGapMs = options.interframeGapMs ?? 40;
    this.stuckPointerTimeoutMs = options.stuckPointerTimeoutMs ?? 15_000;
    this.dualPinchWindowMs = options.dualPinchWindowMs ?? 250;
    this.sampleTouchAction = options.sampleComputedTouchAction ?? 'down-only';
    this.recordRawUpdate = options.recordRawUpdate ?? false;
    this.recordTouchEvents = options.recordTouchEvents ?? true;
    this.sweepIntervalMs = Math.max(0, options.sweepIntervalMs ?? 0);
    this.onAnomaly = options.onAnomaly;
    this.now =
      options.now ??
      (() =>
        typeof globalThis.performance !== 'undefined'
          ? globalThis.performance.now()
          : Date.now());

    this.ring = new Array<PointerTraceEntry | undefined>(this.maxEntries);
    this.meta = this.captureMeta();
  }

  /** Begin passive, capture-phase observation of input & lifecycle events. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.meta = this.captureMeta();

    const abort = new AbortController();
    this.abortController = abort;
    // CRITICAL: Always `passive: true` so diagnostics never block compositor scroll!
    const opts: AddEventListenerOptions = {
      capture: true,
      passive: true,
      signal: abort.signal,
    };

    for (const type of POINTER_EVENT_TYPES) {
      this.observeTarget.addEventListener(type, this.handlePointerEvent, opts);
    }

    if (this.recordRawUpdate) {
      this.observeTarget.addEventListener('pointerrawupdate', this.handlePointerEvent, opts);
    }

    if (this.recordTouchEvents) {
      for (const type of TOUCH_EVENT_TYPES) {
        this.observeTarget.addEventListener(type, this.handleTouchEvent, opts);
      }
    }

    this.observeTarget.addEventListener('wheel', this.handleWheelEvent, opts);
    this.observeTarget.addEventListener('dragstart', this.handleDragStart, opts);

    for (const type of GESTURE_EVENT_TYPES) {
      this.observeTarget.addEventListener(type, this.handleSafariGestureEvent, opts);
    }

    if (typeof globalThis.window !== 'undefined') {
      globalThis.window.addEventListener('blur', this.handleLifecycleEvent, opts);
      globalThis.window.addEventListener('pagehide', this.handleLifecycleEvent, opts);
    }
    if (typeof globalThis.document !== 'undefined') {
      globalThis.document.addEventListener(
        'visibilitychange',
        this.handleLifecycleEvent,
        opts,
      );
    }

    if (this.sweepIntervalMs > 0) {
      this.sweepTimer = setInterval(() => {
        this.sweepStalePointers();
      }, this.sweepIntervalMs);
    }
  }

  /** Stop listening while preserving buffered entries for inspection/export. */
  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.abortController?.abort();
    this.abortController = null;
    if (this.sweepTimer !== null) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  }

  /**
   * Manually feed an event into the recorder (useful for sidecar wiring inside
   * a framework/canvas handler or deterministic unit-test trace verification).
   */
  recordEvent(event: Event): PointerTraceEntry {
    const type = event.type;
    if (
      type.startsWith('pointer') ||
      type === 'gotpointercapture' ||
      type === 'lostpointercapture' ||
      type === 'click' ||
      type === 'contextmenu'
    ) {
      return this.ingestPointerEvent(event as PointerEventWithLevel3);
    }
    if (type.startsWith('touch')) {
      return this.ingestTouchEvent(event as TouchEvent);
    }
    if (type === 'wheel') {
      return this.ingestWheelEvent(event as WheelEvent);
    }
    if (type.startsWith('gesture')) {
      return this.ingestSafariGestureEvent(event as SafariGestureEventLike);
    }
    if (type === 'dragstart') {
      return this.ingestDragStart(event);
    }
    return this.ingestLifecycleEvent(event);
  }

  /**
   * Scan active contacts for entries silent longer than `stuckPointerTimeoutMs`.
   * Emits a synthetic `anomaly:stuck_pointer_sweep` entry per leaked pointer.
   */
  sweepStalePointers(purge = false): readonly PointerTraceEntry[] {
    const wallNow = this.now();
    const emitted: PointerTraceEntry[] = [];
    for (const [pointerId, contact] of Array.from(this.activeContacts.entries())) {
      const idleMs = wallNow - contact.lastWallTime;
      if (idleMs > this.stuckPointerTimeoutMs) {
        const entry = this.pushEntry({
          t: wallNow,
          eventTimeStamp: contact.lastEventTimeStamp + idleMs,
          dt: idleMs,
          type: 'anomaly:stuck_pointer_sweep',
          pointerId,
          pointerType: contact.pointerType,
          isPrimary: contact.isPrimary,
          button: null,
          buttons: null,
          clientX: contact.lastClientX,
          clientY: contact.lastClientY,
          pageX: null,
          pageY: null,
          pressure: null,
          width: null,
          height: null,
          tiltX: null,
          tiltY: null,
          altitudeAngle: null,
          azimuthAngle: null,
          twist: null,
          coalescedCount: null,
          predictedCount: null,
          cancelable: false,
          defaultPrevented: false,
          isTrusted: false,
          target: this.describeTarget(contact.downTarget),
          hasCapture: contact.hasCapture,
          computedTouchAction: contact.cachedTouchAction,
          anomalies: ['STUCK_POINTER_LEAK'],
        });
        emitted.push(entry);
        if (purge) {
          this.activeContacts.delete(pointerId);
          if (this.primaryTouchId === pointerId) {
            this.primaryTouchId = null;
          }
        }
      }
    }
    return emitted;
  }

  /** Return buffered entries in strict chronological sequence order. */
  getEntries(): readonly PointerTraceEntry[] {
    const out: PointerTraceEntry[] = [];
    if (this.ringSize === 0) return out;
    const start = (this.ringHead - this.ringSize + this.maxEntries) % this.maxEntries;
    for (let i = 0; i < this.ringSize; i++) {
      const item = this.ring[(start + i) % this.maxEntries];
      if (item !== undefined) {
        out.push(item);
      }
    }
    return out;
  }

  /** Export the session header + all buffered entries as newline-delimited JSON (JSONL). */
  exportJsonl(includeMetaHeader = true): string {
    const lines: string[] = [];
    if (includeMetaHeader) {
      lines.push(JSON.stringify(this.meta));
    }
    for (const entry of this.getEntries()) {
      lines.push(JSON.stringify(entry));
    }
    return lines.join('\n') + (lines.length > 0 ? '\n' : '');
  }

  /** Trigger a browser file download containing the JSONL trace (no-op outside DOM). */
  downloadJsonl(filename?: string): void {
    if (
      typeof globalThis.document === 'undefined' ||
      typeof globalThis.Blob === 'undefined' ||
      typeof globalThis.URL === 'undefined' ||
      typeof globalThis.URL.createObjectURL !== 'function'
    ) {
      return;
    }
    const blob = new Blob([this.exportJsonl(true)], { type: 'application/x-ndjson' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download =
      filename ?? `pointer-trace-${new Date().toISOString().replaceAll(':', '-')}.jsonl`;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Compute live telemetry summary, anomaly tallies, and `pointermove` frame-time percentiles. */
  getSummary(): PointerTraceSummary {
    const sorted = [...this.moveDeltasMs].sort((a, b) => a - b);
    const count = sorted.length;
    const pick = (q: number): number => {
      if (count === 0) return 0;
      const idx = Math.min(count - 1, Math.max(0, Math.floor(q * (count - 1))));
      return sorted[idx] ?? 0;
    };
    const p50 = pick(0.5);
    return {
      totalCaptured: this.seq,
      bufferedCount: this.ringSize,
      droppedCount: this.droppedCount,
      activePointerIds: Array.from(this.activeContacts.keys()),
      eventCounts: { ...this.eventCounts },
      anomalyCounts: { ...this.anomalyCounts },
      moveDtStatsMs: {
        count,
        min: sorted[0] ?? 0,
        p50,
        p95: pick(0.95),
        max: sorted[count - 1] ?? 0,
        estimatedHz: p50 > 0 ? Math.round((1000 / p50) * 10) / 10 : 0,
      },
    };
  }

  /** Clear all buffered records, counters, and tracked active contacts. */
  clear(): void {
    this.ring.fill(undefined);
    this.ringHead = 0;
    this.ringSize = 0;
    this.seq = 0;
    this.droppedCount = 0;
    this.activeContacts.clear();
    this.lastPointerTimeStamp.clear();
    for (const key of Object.keys(this.eventCounts)) {
      delete this.eventCounts[key];
    }
    for (const flag of ALL_ANOMALY_FLAGS) {
      this.anomalyCounts[flag] = 0;
    }
    this.moveDeltasMs.length = 0;
    this.lastGlobalEventTimeStamp = null;
    this.primaryTouchId = null;
    this.primaryRecentCoalescedMax = 0;
    this.safariGestureActive = false;
    this.lastSafariGestureWallTime = -Infinity;
    this.lastCtrlWheelWallTime = -Infinity;
  }

  /** Stop recording and release all references. */
  destroy(): void {
    this.stop();
    this.clear();
  }

  // ---------------------------------------------------------------------------
  // Event listener arrow properties (stable references for Signal removal)
  // ---------------------------------------------------------------------------

  private readonly handlePointerEvent = (event: Event): void => {
    this.ingestPointerEvent(event as PointerEventWithLevel3);
  };

  private readonly handleTouchEvent = (event: Event): void => {
    this.ingestTouchEvent(event as TouchEvent);
  };

  private readonly handleWheelEvent = (event: Event): void => {
    this.ingestWheelEvent(event as WheelEvent);
  };

  private readonly handleSafariGestureEvent = (event: Event): void => {
    this.ingestSafariGestureEvent(event as SafariGestureEventLike);
  };

  private readonly handleDragStart = (event: Event): void => {
    this.ingestDragStart(event);
  };

  private readonly handleLifecycleEvent = (event: Event): void => {
    this.ingestLifecycleEvent(event);
  };

  // ---------------------------------------------------------------------------
  // Ingestion & real-time anomaly detection
  // ---------------------------------------------------------------------------

  private ingestPointerEvent(e: PointerEventWithLevel3): PointerTraceEntry {
    const wallNow = this.now();
    const type = e.type;
    const pointerId = typeof e.pointerId === 'number' ? e.pointerId : null;
    const pointerType = typeof e.pointerType === 'string' ? e.pointerType : null;
    const isPrimary = typeof e.isPrimary === 'boolean' ? e.isPrimary : null;
    const anomalies: TraceAnomalyFlag[] = [];

    const prevTs =
      pointerId !== null
        ? this.lastPointerTimeStamp.get(pointerId)
        : (this.lastGlobalEventTimeStamp ?? undefined);
    const dt = prevTs !== undefined ? e.timeStamp - prevTs : 0;

    // 1. NON_MONOTONIC_TIMESTAMP: clock moved backward on same pointer stream.
    if (prevTs !== undefined && e.timeStamp < prevTs) {
      anomalies.push('NON_MONOTONIC_TIMESTAMP');
    }

    const existing = pointerId !== null ? this.activeContacts.get(pointerId) : undefined;

    // 2. DETACHED_TARGET: event target or original downTarget is no longer in DOM.
    if (this.isDetachedNode(e.target) || this.isDetachedNode(existing?.downTarget ?? null)) {
      anomalies.push('DETACHED_TARGET');
    }

    // 3. Coalesced & predicted counts (feature-detected safely for [SecureContext]).
    let coalescedCount: number | null = null;
    if (type === 'pointermove' || type === 'pointerrawupdate') {
      if (typeof e.getCoalescedEvents === 'function') {
        try {
          coalescedCount = e.getCoalescedEvents().length;
        } catch {
          coalescedCount = null;
        }
      }
    }

    let predictedCount: number | null = null;
    if (type === 'pointermove') {
      if (typeof e.getPredictedEvents === 'function') {
        try {
          predictedCount = e.getPredictedEvents().length;
        } catch {
          predictedCount = null;
        }
      }
    }

    // Read touch-action per configured sampling strategy.
    const computedTouchAction = this.resolveTouchAction(
      e.target,
      type === 'pointerdown',
      existing?.cachedTouchAction ?? null,
    );

    if (type === 'pointerdown' && pointerId !== null) {
      // STUCK_POINTER_LEAK: new primary contact while older contact of same pointerType lingers.
      if (isPrimary === true && pointerType !== null) {
        let leaked = false;
        for (const [id, contact] of Array.from(this.activeContacts.entries())) {
          if (id !== pointerId && contact.pointerType === pointerType) {
            leaked = true;
            this.activeContacts.delete(id);
          }
        }
        if (leaked) {
          anomalies.push('STUCK_POINTER_LEAK');
        }
      }

      if (pointerType === 'touch' && (isPrimary === true || this.primaryTouchId === null)) {
        this.primaryTouchId = pointerId;
        this.primaryRecentCoalescedMax = 0;
      }

      this.activeContacts.set(pointerId, {
        pointerId,
        pointerType: pointerType ?? '',
        isPrimary: isPrimary ?? false,
        downTarget: e.target,
        lastClientX: e.clientX,
        lastClientY: e.clientY,
        lastEventTimeStamp: e.timeStamp,
        lastWallTime: wallNow,
        cachedTouchAction: computedTouchAction,
        hasCapture: this.probePointerCapture(e.target, pointerId),
        lastCoalescedCount: null,
      });
    } else if (type === 'gotpointercapture' && existing !== undefined) {
      existing.hasCapture = true;
      existing.lastWallTime = wallNow;
    } else if (type === 'lostpointercapture' && existing !== undefined) {
      existing.hasCapture = false;
      existing.lastWallTime = wallNow;
    } else if (type === 'pointermove' || type === 'pointerrawupdate') {
      if (existing !== undefined) {
        // LARGE_INTERFRAME_GAP_GT_40MS: pause, jank, or Touch ACK stall.
        if (dt > this.interframeGapMs) {
          anomalies.push('LARGE_INTERFRAME_GAP_GT_40MS');
        }
        if (type === 'pointermove' && dt > 0 && this.moveDeltasMs.length < this.maxEntries) {
          this.moveDeltasMs.push(dt);
        }
        // BUTTONS_ZERO_ON_TOUCH_MOVE: active touch contact reporting buttons === 0.
        if (pointerType === 'touch' && e.buttons === 0) {
          anomalies.push('BUTTONS_ZERO_ON_TOUCH_MOVE');
        }
        // SECONDARY_COALESCED_EMPTY: WebKit FIXME 284852 (touchIndex > 0 lacks coalescing).
        if (pointerType === 'touch' && coalescedCount !== null) {
          const isSecondaryTouch =
            isPrimary === false ||
            (this.primaryTouchId !== null && pointerId !== this.primaryTouchId);
          if (!isSecondaryTouch) {
            if (coalescedCount > this.primaryRecentCoalescedMax) {
              this.primaryRecentCoalescedMax = coalescedCount;
            }
          } else if (
            coalescedCount === 0 ||
            (this.primaryRecentCoalescedMax > 1 && coalescedCount <= 1)
          ) {
            anomalies.push('SECONDARY_COALESCED_EMPTY');
          }
        }

        existing.lastClientX = e.clientX;
        existing.lastClientY = e.clientY;
        existing.lastEventTimeStamp = e.timeStamp;
        existing.lastWallTime = wallNow;
        existing.lastCoalescedCount = coalescedCount;
        if (computedTouchAction !== null) {
          existing.cachedTouchAction = computedTouchAction;
        }
      } else if (pointerType === 'touch' && e.buttons === 0) {
        anomalies.push('BUTTONS_ZERO_ON_TOUCH_MOVE');
      }
    } else if (type === 'pointercancel' && pointerId !== null) {
      // ZERO_COORD_CANCEL: WebKit & Blink synthesized (0, 0) on cancelPointer.
      if (
        e.clientX === 0 &&
        e.clientY === 0 &&
        existing !== undefined &&
        (existing.lastClientX !== 0 || existing.lastClientY !== 0)
      ) {
        anomalies.push('ZERO_COORD_CANCEL');
      }
      this.activeContacts.delete(pointerId);
      if (this.primaryTouchId === pointerId) {
        this.primaryTouchId = null;
        this.primaryRecentCoalescedMax = 0;
      }
    } else if (type === 'pointerup' && pointerId !== null) {
      this.activeContacts.delete(pointerId);
      if (this.primaryTouchId === pointerId) {
        this.primaryTouchId = null;
        this.primaryRecentCoalescedMax = 0;
      }
    }

    // Track capture state snapshot (combining DOM query with tracked flag).
    const hasCapture =
      pointerId !== null
        ? (this.activeContacts.get(pointerId)?.hasCapture ?? false) ||
          this.probePointerCapture(e.target, pointerId)
        : false;

    if (pointerId !== null && type !== 'click' && type !== 'contextmenu') {
      this.lastPointerTimeStamp.set(pointerId, e.timeStamp);
    }
    if (type === 'pointerup' || type === 'pointercancel') {
      if (pointerId !== null) {
        this.lastPointerTimeStamp.delete(pointerId);
      }
    }

    return this.pushEntry({
      t: wallNow,
      eventTimeStamp: e.timeStamp,
      dt,
      type,
      pointerId,
      pointerType,
      isPrimary,
      button: typeof e.button === 'number' ? e.button : null,
      buttons: typeof e.buttons === 'number' ? e.buttons : null,
      clientX: typeof e.clientX === 'number' ? e.clientX : null,
      clientY: typeof e.clientY === 'number' ? e.clientY : null,
      pageX: typeof e.pageX === 'number' ? e.pageX : null,
      pageY: typeof e.pageY === 'number' ? e.pageY : null,
      pressure: typeof e.pressure === 'number' ? e.pressure : null,
      width: typeof e.width === 'number' ? e.width : null,
      height: typeof e.height === 'number' ? e.height : null,
      tiltX: typeof e.tiltX === 'number' ? e.tiltX : null,
      tiltY: typeof e.tiltY === 'number' ? e.tiltY : null,
      altitudeAngle: typeof e.altitudeAngle === 'number' ? e.altitudeAngle : null,
      azimuthAngle: typeof e.azimuthAngle === 'number' ? e.azimuthAngle : null,
      twist: typeof e.twist === 'number' ? e.twist : null,
      coalescedCount,
      predictedCount,
      cancelable: Boolean(e.cancelable),
      defaultPrevented: Boolean(e.defaultPrevented),
      isTrusted: Boolean(e.isTrusted),
      target: this.describeTarget(e.target),
      hasCapture,
      computedTouchAction,
      anomalies,
    });
  }

  private ingestTouchEvent(e: TouchEvent): PointerTraceEntry {
    const wallNow = this.now();
    const dt =
      this.lastGlobalEventTimeStamp !== null
        ? e.timeStamp - this.lastGlobalEventTimeStamp
        : 0;
    const anomalies: TraceAnomalyFlag[] = [];

    if (this.isDetachedNode(e.target)) {
      anomalies.push('DETACHED_TARGET');
    }
    if (e.type === 'touchmove' && !e.cancelable) {
      anomalies.push('UNEXPECTED_NON_CANCELABLE_MOVE');
    }
    if (e.type === 'touchmove' && dt > this.interframeGapMs && this.activeContacts.size > 0) {
      anomalies.push('LARGE_INTERFRAME_GAP_GT_40MS');
    }

    const first = e.changedTouches?.[0];
    return this.pushEntry({
      t: wallNow,
      eventTimeStamp: e.timeStamp,
      dt,
      type: e.type,
      pointerId: first !== undefined ? first.identifier : null,
      pointerType: 'touch',
      isPrimary: null,
      button: null,
      buttons: e.touches !== undefined ? (e.touches.length > 0 ? 1 : 0) : null,
      clientX: first !== undefined ? first.clientX : null,
      clientY: first !== undefined ? first.clientY : null,
      pageX: first !== undefined ? first.pageX : null,
      pageY: first !== undefined ? first.pageY : null,
      pressure: first !== undefined && typeof first.force === 'number' ? first.force : null,
      width:
        first !== undefined && typeof first.radiusX === 'number' ? first.radiusX * 2 : null,
      height:
        first !== undefined && typeof first.radiusY === 'number' ? first.radiusY * 2 : null,
      tiltX: null,
      tiltY: null,
      altitudeAngle: null,
      azimuthAngle: null,
      twist:
        first !== undefined && typeof first.rotationAngle === 'number'
          ? first.rotationAngle
          : null,
      coalescedCount: null,
      predictedCount: null,
      cancelable: Boolean(e.cancelable),
      defaultPrevented: Boolean(e.defaultPrevented),
      isTrusted: Boolean(e.isTrusted),
      target: this.describeTarget(e.target),
      hasCapture: false,
      computedTouchAction: this.resolveTouchAction(e.target, e.type === 'touchstart', null),
      anomalies,
    });
  }

  private ingestWheelEvent(e: WheelEvent): PointerTraceEntry {
    const wallNow = this.now();
    const dt =
      this.lastGlobalEventTimeStamp !== null
        ? e.timeStamp - this.lastGlobalEventTimeStamp
        : 0;
    const anomalies: TraceAnomalyFlag[] = [];

    if (e.ctrlKey) {
      this.lastCtrlWheelWallTime = wallNow;
      if (
        this.safariGestureActive ||
        wallNow - this.lastSafariGestureWallTime <= this.dualPinchWindowMs
      ) {
        anomalies.push('DUAL_PINCH_WHEEL_AND_GESTURE');
      }
    }

    return this.pushEntry({
      t: wallNow,
      eventTimeStamp: e.timeStamp,
      dt,
      type: e.ctrlKey ? 'wheel:ctrl-pinch' : 'wheel',
      pointerId: null,
      pointerType: 'wheel',
      isPrimary: null,
      button: null,
      buttons: typeof e.buttons === 'number' ? e.buttons : null,
      clientX: typeof e.clientX === 'number' ? e.clientX : null,
      clientY: typeof e.clientY === 'number' ? e.clientY : null,
      pageX: typeof e.pageX === 'number' ? e.pageX : null,
      pageY: typeof e.pageY === 'number' ? e.pageY : null,
      pressure: null,
      width: null,
      height: null,
      tiltX: null,
      tiltY: null,
      altitudeAngle: null,
      azimuthAngle: null,
      twist: null,
      coalescedCount: null,
      predictedCount: null,
      cancelable: Boolean(e.cancelable),
      defaultPrevented: Boolean(e.defaultPrevented),
      isTrusted: Boolean(e.isTrusted),
      target: this.describeTarget(e.target),
      hasCapture: false,
      computedTouchAction: this.resolveTouchAction(e.target, false, null),
      anomalies,
    });
  }

  private ingestSafariGestureEvent(e: SafariGestureEventLike): PointerTraceEntry {
    const wallNow = this.now();
    const dt =
      this.lastGlobalEventTimeStamp !== null
        ? e.timeStamp - this.lastGlobalEventTimeStamp
        : 0;
    const anomalies: TraceAnomalyFlag[] = [];

    if (e.type === 'gesturestart') {
      this.safariGestureActive = true;
      this.lastSafariGestureWallTime = wallNow;
    } else if (e.type === 'gesturechange') {
      this.safariGestureActive = true;
      this.lastSafariGestureWallTime = wallNow;
    } else if (e.type === 'gestureend') {
      this.safariGestureActive = false;
      this.lastSafariGestureWallTime = wallNow;
    }

    if (wallNow - this.lastCtrlWheelWallTime <= this.dualPinchWindowMs) {
      anomalies.push('DUAL_PINCH_WHEEL_AND_GESTURE');
    }

    return this.pushEntry({
      t: wallNow,
      eventTimeStamp: e.timeStamp,
      dt,
      type: e.type,
      pointerId: null,
      pointerType: 'gesture',
      isPrimary: null,
      button: null,
      buttons: null,
      clientX: typeof e.clientX === 'number' ? e.clientX : null,
      clientY: typeof e.clientY === 'number' ? e.clientY : null,
      pageX: null,
      pageY: null,
      pressure: null,
      width: null,
      height: null,
      tiltX: null,
      tiltY: null,
      altitudeAngle: null,
      azimuthAngle: null,
      twist: typeof e.rotation === 'number' ? e.rotation : null,
      coalescedCount: null,
      predictedCount: null,
      cancelable: Boolean(e.cancelable),
      defaultPrevented: Boolean(e.defaultPrevented),
      isTrusted: Boolean(e.isTrusted),
      target: this.describeTarget(e.target),
      hasCapture: false,
      computedTouchAction: null,
      anomalies,
    });
  }

  private ingestDragStart(e: Event): PointerTraceEntry {
    const wallNow = this.now();
    const dt =
      this.lastGlobalEventTimeStamp !== null
        ? e.timeStamp - this.lastGlobalEventTimeStamp
        : 0;
    const anomalies: TraceAnomalyFlag[] = [];

    if (this.activeContacts.size > 0) {
      anomalies.push('DRAGSTART_DURING_POINTER');
    }
    if (this.isDetachedNode(e.target)) {
      anomalies.push('DETACHED_TARGET');
    }

    return this.pushEntry({
      t: wallNow,
      eventTimeStamp: e.timeStamp,
      dt,
      type: 'dragstart',
      pointerId: null,
      pointerType: null,
      isPrimary: null,
      button: null,
      buttons: null,
      clientX: null,
      clientY: null,
      pageX: null,
      pageY: null,
      pressure: null,
      width: null,
      height: null,
      tiltX: null,
      tiltY: null,
      altitudeAngle: null,
      azimuthAngle: null,
      twist: null,
      coalescedCount: null,
      predictedCount: null,
      cancelable: Boolean(e.cancelable),
      defaultPrevented: Boolean(e.defaultPrevented),
      isTrusted: Boolean(e.isTrusted),
      target: this.describeTarget(e.target),
      hasCapture: false,
      computedTouchAction: null,
      anomalies,
    });
  }

  private ingestLifecycleEvent(e: Event): PointerTraceEntry {
    const wallNow = this.now();
    const dt =
      this.lastGlobalEventTimeStamp !== null
        ? e.timeStamp - this.lastGlobalEventTimeStamp
        : 0;
    const anomalies: TraceAnomalyFlag[] = [];

    const isBackgrounding =
      e.type === 'blur' ||
      e.type === 'pagehide' ||
      (e.type === 'visibilitychange' &&
        typeof globalThis.document !== 'undefined' &&
        globalThis.document.visibilityState === 'hidden');

    if (isBackgrounding && this.activeContacts.size > 0) {
      anomalies.push('STUCK_POINTER_LEAK');
    }

    return this.pushEntry({
      t: wallNow,
      eventTimeStamp: e.timeStamp,
      dt,
      type: e.type,
      pointerId: null,
      pointerType: null,
      isPrimary: null,
      button: null,
      buttons: null,
      clientX: null,
      clientY: null,
      pageX: null,
      pageY: null,
      pressure: null,
      width: null,
      height: null,
      tiltX: null,
      tiltY: null,
      altitudeAngle: null,
      azimuthAngle: null,
      twist: null,
      coalescedCount: null,
      predictedCount: null,
      cancelable: Boolean(e.cancelable),
      defaultPrevented: Boolean(e.defaultPrevented),
      isTrusted: Boolean(e.isTrusted),
      target: this.describeTarget(e.target),
      hasCapture: false,
      computedTouchAction: null,
      anomalies,
    });
  }

  // ---------------------------------------------------------------------------
  // Helpers & ring buffer
  // ---------------------------------------------------------------------------

  private pushEntry(
    partial: Omit<PointerTraceEntry, 'seq' | 'vvScale' | 'vvOffsetTop' | 'vvHeight'>,
  ): PointerTraceEntry {
    const vv =
      typeof globalThis.window !== 'undefined' ? globalThis.window.visualViewport : null;
    const entry: PointerTraceEntry = {
      seq: ++this.seq,
      ...partial,
      vvScale: vv !== null && vv !== undefined ? vv.scale : null,
      vvOffsetTop: vv !== null && vv !== undefined ? vv.offsetTop : null,
      vvHeight: vv !== null && vv !== undefined ? vv.height : null,
    };

    if (this.ringSize === this.maxEntries) {
      this.droppedCount++;
    } else {
      this.ringSize++;
    }
    this.ring[this.ringHead] = entry;
    this.ringHead = (this.ringHead + 1) % this.maxEntries;

    this.lastGlobalEventTimeStamp = entry.eventTimeStamp;
    this.eventCounts[entry.type] = (this.eventCounts[entry.type] ?? 0) + 1;

    if (entry.anomalies.length > 0) {
      for (const flag of entry.anomalies) {
        this.anomalyCounts[flag]++;
      }
      this.onAnomaly?.(entry.anomalies, entry);
    }

    return entry;
  }

  private resolveTouchAction(
    target: EventTarget | null,
    isStartEvent: boolean,
    cached: string | null,
  ): string | null {
    if (this.sampleTouchAction === 'never') return null;
    if (this.sampleTouchAction === 'down-only' && !isStartEvent && cached !== null) {
      return cached;
    }
    if (
      this.isElement(target) &&
      typeof globalThis.getComputedStyle === 'function'
    ) {
      try {
        return globalThis.getComputedStyle(target).touchAction || null;
      } catch {
        return cached;
      }
    }
    return cached;
  }

  private probePointerCapture(target: EventTarget | null, pointerId: number): boolean {
    if (
      this.isElement(target) &&
      typeof target.hasPointerCapture === 'function'
    ) {
      try {
        return target.hasPointerCapture(pointerId);
      } catch {
        return false;
      }
    }
    return false;
  }

  private isElement(target: EventTarget | null): target is Element {
    if (target === null || typeof target !== 'object') return false;
    return 'tagName' in target && typeof (target as Element).tagName === 'string';
  }

  private isDetachedNode(target: EventTarget | null): boolean {
    if (target === null || typeof target !== 'object') return false;
    if ('isConnected' in target && typeof (target as Node).isConnected === 'boolean') {
      return !(target as Node).isConnected;
    }
    return false;
  }

  private describeTarget(target: EventTarget | null): string {
    if (target === null) return 'null';
    if (typeof globalThis.window !== 'undefined' && target === globalThis.window) {
      return 'window';
    }
    if (typeof globalThis.document !== 'undefined' && target === globalThis.document) {
      return 'document';
    }
    if (this.isElement(target)) {
      const tag = target.tagName.toLowerCase();
      const id = target.id ? `#${target.id}` : '';
      const rawClass =
        typeof target.className === 'string'
          ? target.className.trim()
          : target.getAttribute('class')?.trim() ?? '';
      const classes = rawClass
        ? `.${rawClass.split(/\s+/).slice(0, 3).join('.')}`
        : '';
      const state = this.isDetachedNode(target) ? '[detached]' : '[connected]';
      return `${tag}${id}${classes}${state}`;
    }
    if (this.isDetachedNode(target)) return 'node[detached]';
    return 'event-target';
  }

  private captureMeta(): PointerTraceMeta {
    const win = typeof globalThis.window !== 'undefined' ? globalThis.window : undefined;
    const doc = typeof globalThis.document !== 'undefined' ? globalThis.document : undefined;
    const nav =
      typeof globalThis.navigator !== 'undefined' ? globalThis.navigator : undefined;
    const match = (query: string): boolean => {
      if (!win || typeof win.matchMedia !== 'function') return false;
      try {
        return win.matchMedia(query).matches;
      } catch {
        return false;
      }
    };
    const rootStyle =
      doc?.documentElement && typeof globalThis.getComputedStyle === 'function'
        ? globalThis.getComputedStyle(doc.documentElement)
        : null;
    const peProto =
      typeof globalThis.PointerEvent !== 'undefined'
        ? globalThis.PointerEvent.prototype
        : undefined;

    return {
      recordType: 'meta',
      schemaVersion: 1,
      startedAtIso: new Date().toISOString(),
      origin: win?.location?.origin ?? 'unknown',
      isSecureContext: Boolean(globalThis.isSecureContext),
      userAgent: nav?.userAgent ?? 'unknown',
      devicePixelRatio: win?.devicePixelRatio ?? 1,
      maxTouchPoints: nav?.maxTouchPoints ?? 0,
      innerWidth: win?.innerWidth ?? 0,
      innerHeight: win?.innerHeight ?? 0,
      dir: rootStyle?.direction ?? doc?.documentElement?.dir ?? 'ltr',
      writingMode: rootStyle?.writingMode ?? null,
      media: {
        hoverHover: match('(hover: hover)'),
        anyHoverHover: match('(any-hover: hover)'),
        pointerFine: match('(pointer: fine)'),
        pointerCoarse: match('(pointer: coarse)'),
        reducedMotion: match('(prefers-reduced-motion: reduce)'),
      },
      supportsCoalesced: typeof peProto?.getCoalescedEvents === 'function',
      supportsPredicted: typeof peProto?.getPredictedEvents === 'function',
      supportsPointerRawUpdate: win !== undefined && 'onpointerrawupdate' in win,
      supportsSafariGesture: win !== undefined && 'ongesturestart' in win,
    };
  }

  private createZeroAnomalyCounts(): Record<TraceAnomalyFlag, number> {
    return {
      ZERO_COORD_CANCEL: 0,
      STUCK_POINTER_LEAK: 0,
      NON_MONOTONIC_TIMESTAMP: 0,
      UNEXPECTED_NON_CANCELABLE_MOVE: 0,
      SECONDARY_COALESCED_EMPTY: 0,
      DUAL_PINCH_WHEEL_AND_GESTURE: 0,
      LARGE_INTERFRAME_GAP_GT_40MS: 0,
      BUTTONS_ZERO_ON_TOUCH_MOVE: 0,
      DETACHED_TARGET: 0,
      DRAGSTART_DURING_POINTER: 0,
    };
  }
}

/** Parse an exported JSONL field trace back into metadata + entries for unit-test replay. */
export function parsePointerTraceJsonl(jsonl: string): {
  readonly meta: PointerTraceMeta | null;
  readonly entries: readonly PointerTraceEntry[];
} {
  let meta: PointerTraceMeta | null = null;
  const entries: PointerTraceEntry[] = [];
  for (const rawLine of jsonl.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parsed = JSON.parse(line) as PointerTraceMeta | PointerTraceEntry;
    if ('recordType' in parsed && parsed.recordType === 'meta') {
      meta = parsed;
    } else {
      entries.push(parsed as PointerTraceEntry);
    }
  }
  return { meta, entries };
}
```

#### Quick Sidecar Integration Example

```ts
const recorder = new PointerTraceRecorder({
  target: canvasEl,
  maxEntries: 8192,
  sweepIntervalMs: 5000,
  onAnomaly: (flags, entry) => {
    console.warn('[gesture-anomaly]', flags, {
      seq: entry.seq,
      type: entry.type,
      pointerId: entry.pointerId,
      target: entry.target,
      touchAction: entry.computedTouchAction,
    });
  },
});

recorder.start();
// Later (e.g., from a debug overlay button or error boundary):
console.table(recorder.getSummary().anomalyCounts);
recorder.downloadJsonl('ipad-pinch-bug.jsonl');
```

#### Sample JSONL Output (2 Lines)

```json
{"recordType":"meta","schemaVersion":1,"startedAtIso":"2026-12-06T10:30:00.000Z","origin":"https://app.example","isSecureContext":true,"userAgent":"Mozilla/5.0 (iPhone; ...)","devicePixelRatio":3,"maxTouchPoints":5,"innerWidth":393,"innerHeight":659,"dir":"ltr","writingMode":"horizontal-tb","media":{"hoverHover":false,"anyHoverHover":false,"pointerFine":false,"pointerCoarse":true,"reducedMotion":false},"supportsCoalesced":true,"supportsPredicted":true,"supportsPointerRawUpdate":false,"supportsSafariGesture":true}
{"seq":42,"t":1842.3,"eventTimeStamp":1842,"dt":16,"type":"pointercancel","pointerId":1839204411,"pointerType":"touch","isPrimary":true,"button":0,"buttons":0,"clientX":0,"clientY":0,"pageX":0,"pageY":0,"pressure":0,"width":23,"height":23,"tiltX":0,"tiltY":0,"altitudeAngle":1.570796,"azimuthAngle":0,"twist":0,"coalescedCount":null,"predictedCount":null,"cancelable":false,"defaultPrevented":false,"isTrusted":true,"target":"canvas#board.gesture-canvas[connected]","hasCapture":false,"computedTouchAction":"none","vvScale":1,"vvOffsetTop":0,"vvHeight":659,"anomalies":["ZERO_COORD_CANCEL"]}
```

### Real-Time Anomaly Flag Reference (`Status` & `Test Tier`)

| Anomaly Flag | Automated Trigger Rule | Likely Root Cause (`§24.8` Ref) | Status | Best Test Tier | Immediate Remediation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `ZERO_COORD_CANCEL` | `pointercancel` has `clientX === 0 && clientY === 0` after non-zero prior coords. | WebKit `cancelPointer` / Blink `CreatePointerCancelEvent` (`#16`). | `Active (must workaround)` | `Unit` / `Real device (XCUITest / Android)` | Substitute cached last valid `(clientX, clientY)` inside `PointerSession`. |
| `STUCK_POINTER_LEAK` | New primary `pointerdown` overlaps stale same-`pointerType` contact, page backgrounds with active pointers, or sweep exceeds timeout. | Missed `pointerup`/`pointercancel` on iOS app switch / modal / `elementWasRemovedSlow()` (`#12`, `#50`). | `Active (must workaround)` | `Unit` / `Real device (XCUITest)` | Purge stale pointers on `visibilitychange`, `blur`, `pagehide`, and new `isPrimary` `pointerdown`. |
| `NON_MONOTONIC_TIMESTAMP` | `e.timeStamp < prevEventTimeStamp` for the same `pointerId`. | Clock jitter, coarsening boundary, or mixed synthetic/trusted time bases (`#29`). | `Unfixable / architectural constraint` | `Unit` (trace replay) | Clamp timestamps monotonically (`Math.max(ts, lastTs)`) before velocity/filter math. |
| `UNEXPECTED_NON_CANCELABLE_MOVE` | `touchmove` observed with `e.cancelable === false`. | Scroll already latched or Android Touch ACK timeout elapsed (`#21`, `#22`). | `Unfixable / architectural constraint` | `CDP` / `Real device (Android)` | Replace JS cancellation with CSS `touch-action`; guard `if (e.cancelable)`. |
| `SECONDARY_COALESCED_EMPTY` | Secondary touch `pointermove` reports `coalescedCount === 0` (or `<= 1` while primary reported `> 1`). | iOS WebKit collects coalesced touches only for `touchIndex == 0` (FIXME `284852`, `#44`). | `Active (must workaround)` | `Real device (XCUITest)` | Never assume secondary fingers have sub-frame samples; degrade interpolation smoothly. |
| `DUAL_PINCH_WHEEL_AND_GESTURE` | `wheel` (`ctrlKey: true`) overlaps Safari `gesturestart/change/end` within `250 ms`. | macOS Safari 15+ emits both streams for one trackpad pinch (`#19`). | `Active (must workaround)` | `Unit` / `Real device (macOS Safari)` | Latch `safariGestureActive` on `gesturestart` and suppress concurrent `wheel`+`ctrlKey`. |
| `LARGE_INTERFRAME_GAP_GT_40MS` | `dt > 40 ms` between consecutive move events on an active contact. | Paused finger before lift (`ASSUME_POINTER_STOPPED_TIME`), main-thread jank, or Touch ACK stall (`#21`, `#37`). | `Unfixable / architectural constraint` | `CDP` (6× CPU throttle) / `Real device (Android)` | Reset velocity window after `> 40 ms` dwell; inspect long tasks & non-passive listeners. |
| `BUTTONS_ZERO_ON_TOUCH_MOVE` | `pointermove` with `pointerType === 'touch'` reports `buttons === 0`. | Broken touch driver, synthetic test bug, or stale hover transition (`E2`, `#13`). | `Active (must workaround)` | `Unit` / `Real device` | Reject `setPointerCapture()` when `buttons === 0`; end stale contact safely. |
| `DETACHED_TARGET` | `target.isConnected === false` or original `downTarget.isConnected === false`. | Active gesture node unmounted by re-render/virtualizer (`#11`, `#12`, `E6`). | `Unfixable / architectural constraint` / `Active` (WebKit `#12`) | `Unit` / `WebDriver` (WebKit) | Defer unmount until `pointerup`/`pointercancel` or capture on persistent ancestor. |
| `DRAGSTART_DURING_POINTER` | Native HTML5 `dragstart` fires while `activeContacts.size > 0`. | Unblocked `<img>`/`<a>`/`[draggable="true"]` hijack (`E1`). | `Version-gated (fixed in Chrome 148)` / `Active` elsewhere | `CDP` / `WebDriver` | Add `draggable="false"`, `-webkit-user-drag: none`, and `dragstart.preventDefault()`. |

### Four-Tier Gesture Testing Strategy (Choosing the Right CI Tier)

| Test Tier | Tooling Examples | What It Catches Reliably | What It **Cannot** Catch | Recommended Cadence |
| :--- | :--- | :--- | :--- | :--- |
| **1. `Unit`** | Vitest / Node + JSONL trace replay (`parsePointerTraceJsonl`) | Centroid rebasing (`#31`), `±π` unwrap (`#32`), RMS vs MAD (`#33`), near-zero span (`#34`), zoom-before-pan (`#35`), slop subtraction (`#36`), velocity/One-Euro math (`#37`–`#39`), `40 ms` debounce (`#40`), `pointerId` `Map` (`#3`, `#15`), `(0, 0)` cancel recovery (`#16`), `E2`/`E4`/`E7`. | Compositor `touch-action` latching, `UIScrollView`, OSK, user activation, Touch ACK timeouts, WebKit `ContentChangeObserver`. | Every commit / PR (`< 5 s`) |
| **2. `CDP`** | Playwright/Puppeteer Chromium CDP (`Input.dispatchTouchEvent`, CPU throttle `6×`, `LayerTree` / Tracing) | `touch-action` compositor latching (`#1`, `#6`, `#7`), non-passive Touch ACK stalls (`#21`), async non-cancelable `touchmove` (`#22`), Blink `pointer-events: none` `TouchActionRect` penalty (`#23`), `scroll-behavior: smooth` drag lag (`#40`), `200%` `visualViewport` scaling (`#41`), target bounding boxes (`#48`). | iOS WebKit Layer 2/3, Safari Bug `243452`/`213953`/`284852`, Gecko `TouchActionHelper.cpp`, hardware stylus handwriting. | Every PR (`~1–3 min`) |
| **3. `WebDriver`** | W3C WebDriver Actions (`pointer` source) across Chromium, Firefox, WebKit | Cross-browser `@supports (touch-action: pan-left)` fallback (`#8`), `lostpointercapture` vs `click` ordering (`#14`), `setPointerCapture` errors (`#13`), Firefox `getPredictedEvents()` `[]` (`#26`), Gecko standalone `pinch-zoom` divergence (`#28`), Gecko RFP timestamps (`#29`), `dir="rtl"` (`#43`), mixed `pointerType` (`#49`), `iframe`/Shadow DOM (`E5`, `E6`). | Real iOS `WKContentViewInteraction` recognizers, Apple Pencil / S Pen hardware tilt & handwriting, OS edge-back / Control Center drops, real capacitive peel-off noise. | Every PR or merge queue |
| **4. `Real device (XCUITest / Android)`** | Physical iPhone/iPad (XCUITest), Android phones/tablets (Espresso/UIAutomator), macOS trackpad, Windows touch laptop | iOS exact `== PanY` Layer 2 vs `pan-y pinch-zoom` (`#9`), Safari non-scrollable modal chaining (`#10`), iOS loupe (`#17`), `ContentChangeObserver` 2-tap abort (`#18`), macOS `GestureEvent`+`wheel` (`#19`), iOS no `contextmenu` & OSK `.focus()` (`#20`), Android `12.0 mm` pinch & handwriting (`#24`, `#25`), `touchIndex > 0` coalescing (`#44`), VoiceOver/TalkBack (`#46`), edge-back & stuck drops (`#50`), palm rejection (`E8`). | Fast unit-level edge permutation / fuzzing (too slow for thousands of vectors). | Nightly & pre-release gate |

### Real-Device Field Debugging & Verification Matrix

Run every user-facing gesture release against these **11 core environments/scenarios**, capturing a `PointerTraceRecorder` JSONL trace for any failure:

| # | Environment / Scenario | Primary Test Tier | Key Quirks & Failure Signatures to Probe | Status Focus | Pass Criteria |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **1** | **iOS Safari** *(physical iPhone, stable iOS 26/27)* | `Real device (XCUITest)` | `pan-y pinch-zoom` vs `pan-y` Layer 2 feel (`#9`); modal backdrop scroll bleed (Bug `243452`, `#10`); `-webkit-user-select` / loupe (`#17`); sticky hover & 2-tap `ContentChangeObserver` (`#18`); no `contextmenu` on long-press (Bug `213953`, `#20`); `(0, 0)` `pointercancel` (`#16`); Control Center / app-switch drop (`#50`). | `Active` + `Version-gated` | Zero background scroll behind modals; single tap activates buttons; `0` `STUCK_POINTER_LEAK` after app switch; no loupe/callout on canvas. |
| **2** | **Android Chrome** *(physical phone, 60 Hz & 120 Hz LTPO)* | `Real device (Android)` | `12.0 mm` `minScalingSpan` tight pinch (`#24`); `500 ms` additive long-press (`#24`); EMA / One-Euro consistency at 120 Hz vs 60 Hz (`#38`); lift-off peel-off fling direction (`#37`); `overscroll-behavior` pull-to-refresh isolation (`#10`); stylus handwriting (`#25`). | `Active` + `Unfixable` | Smooth 120 Hz frame pacing (`p95 dt <= 10 ms`); zero reverse flings on gentle release; no PTR bleed inside modals/canvases. |
| **3** | **Android WebView** *(embedded in native `ViewPager2` / `RecyclerView`)* | `Real device (Android)` | Host app intercepting horizontal swipes (`requestDisallowInterceptTouchEvent` / `touch-action: pan-y`); older bundled WebView version `< 144` lacking non-scrollable `overscroll-behavior` (`#10`); pre-148 `dragstart` stream kill (`E1`); `scrollbar-width` unsupported. | `Version-gated` + `Active` | Horizontal carousel swipes without hijacking native tab pager; modal backdrop blocks scroll via `touch-action: none` even on WebView `< 144`. |
| **4** | **Firefox for Android** *(Gecko / APZ / WebRender)* | `Real device (Android)` / `WebDriver` | `getPredictedEvents()` empty `[]` (Bug `1550461`, `#26`); unguarded `pan-left` drop (`#8`); standalone `pinch-zoom` divergence with non-passive touch listener (`#28`); `1 ms` / `16.667 ms` RFP `timeStamp` (`#29`); absent `navigator.vibrate()` (removed FF 129, `#30`). | `Active` + `Version-gated` | Zero `TypeError` on empty predicted arrays; `touch-action` resolves cleanly via baseline rule; finite velocity even under `16.667 ms` quantization. |
| **5** | **iPadOS + Apple Pencil** *(Safari / WKWebView, Split View & Stage Manager)* | `Real device (XCUITest)` | `pressure`, `tiltX`/`tiltY`, `altitudeAngle`/`azimuthAngle`, hover preview, Scribble interaction with inputs, simultaneous palm `touch` rejection (`E8`), secondary touch missing coalescing (FIXME `284852`, `#44`), Stage Manager dynamic window resize. | `Active` + `Unfixable` | Palm resting while inking leaves zero stray marks; Pencil strokes stay smooth; `SECONDARY_COALESCED_EMPTY` degrades gracefully without gaps. |
| **6** | **macOS Safari Trackpad** *(2-finger pinch + momentum scroll)* | `Real device (macOS Safari)` | Simultaneous `GestureEvent` (`gesturestart/change/end`) **and** `wheel` (`ctrlKey: true`) firing together (`#19`); rubber-band horizontal swipe history back navigation; inverted vs natural scroll direction. | `Active` | `DUAL_PINCH_WHEEL_AND_GESTURE` is suppressed by `PointerSession` latch (1× zoom, never 2×); pinch anchors cleanly under cursor. |
| **7** | **Windows Hybrid Touchscreen** *(touch + Precision Touchpad + mouse + optional pen)* | `Real device` / `WebDriver` | Rapid mid-session alternation across `touch`, `mouse`, and `pen` (SC 2.5.6, `#49`); `'ontouchstart' in window` absent in desktop Firefox (`#27`); hardware `pointerId` reuse (`#15`); HiDPI `150%`/`200%` `movementX/Y` mismatch (`crbug.com/41364801`, `#45`); pen eraser `button: 5` / `buttons: 32` (`E4`). | `Active` + `Unfixable` | Switching finger → mouse → pen works on the very first event with appropriate per-`pointerType` slop; mouse chorded clicks never leak drags (`E2`). |
| **8** | **VoiceOver (iOS) & TalkBack (Android)** | `Real device (VoiceOver & TalkBack)` | Explore-by-touch intercepts single-finger drags; swipe left/right navigates focus instead of scrubbing; custom gestures unreachable without single-pointer buttons (SC 2.5.1, SC 2.5.7, `#46`); `aria-live` reorder announcements; `inert` hides background behind open modals. | `Unfixable` (WCAG mandate) | Every zoom, pan, carousel, dismiss, slider, and reorder task completes 100% via screen-reader focus + double-tap activation; focus never escapes modal. |
| **9** | **RTL Layout (`dir="rtl"`) & Vertical Writing (`vertical-rl`)** | `WebDriver` (`dir="rtl"`) / `Real device` | Carousels & edge drawers mirror swipe direction; physical `touch-action: pan-left`/`pan-right` mirrored explicitly (`#43`, Profile 7); logical `overscroll-behavior-inline` & `scroll-padding-inline` hold; audio/video scrubbers stay **LTR** (`#43`). | `Unfixable` (spec + i18n) | Drawer opens from logical start edge (`right` in Arabic/Hebrew); snap offsets align cleanly; media scrubber progresses left → right. |
| **10** | **Pinch-Zoomed Page at 200%** *(`visualViewport.scale >= 2`)* | `CDP` / `Real device (XCUITest / Android)` | Floating toolbars/FABs clipping off-screen (`#41`); coordinate drift on hit-test vs visual target; opening OSK while zoomed (`100dvh` under `resizes-visual`, `#42`); checking `touch-action: pan-y` didn't inadvertently block page zoom (`#9`). | `Unfixable` + `Version-gated` | User can zoom to ≥ 200% (WCAG 1.4.4); dragged item tracks fingertip within `< 1 CSS px`; active composer input stays visible above OSK. |
| **11** | **Throttled 6× CPU** *(DevTools / budget Android device)* | `CDP` (6× CPU throttle) / `Real device` | Touch ACK timeout (`200 ms` desktop viewport / `1000 ms` mobile viewport, `#21`); `touchmove` flipping `cancelable: false` (`#22`); `LARGE_INTERFRAME_GAP_GT_40MS` bursts (`#37`); `pointer-events: none; touch-action: none` Blink main-thread stall (`#23`). | `Unfixable` + `Active` | Native page scroll starts immediately off main thread (compositor fast-path); `0` console passive-listener warnings; velocity tracker never outputs `NaN`/`Infinity`. |

### Pre-Ship Telemetry & Engineering Sign-Off Checklist

- **CSS & Compositor**
  - [ ] Every custom touch target is a non-inline box (`block` / `inline-block` / `flex` / `grid`) with `touch-action` set statically before `pointerdown` (`#6`, `#7`).
  - [ ] Chromium-only `pan-left`/`pan-right`/`pan-up`/`pan-down`, `overscroll-behavior: chain`, and `overflow: auto clip` are wrapped in `@supports` (`§24.7` Profile 7, `#8`).
  - [ ] `-webkit-user-select` is declared alongside unprefixed `user-select` on all non-text surfaces (`#17`); inputs restore `user-select: text`, `font-size: max(16px, 1rem)`, and full `pan-x pan-y` (`#25`, Profile 6).
  - [ ] Root `overscroll-behavior` lives on `<html>` (not solely `<body>`), and non-scrollable modal backdrops include `touch-action: none` for Safari Bug `243452` (`#10`, Profile 5).
  - [ ] No visible `pointer-events: none` overlay carries `touch-action: none` (`#23`); `.is-dragging` disables `scroll-behavior: smooth` and `scroll-snap-type` (`#40`).
  - [ ] All `:hover` rules sit inside `@media (hover: hover) and (pointer: fine)` (`#18`, Profile 4), and animations honor `@media (prefers-reduced-motion: reduce)`.
- **Event Lifecycle & Capture**
  - [ ] Zero dual mouse+touch handlers (unified Pointer Events); contacts stored in `Map<number, TrackedPointer>` keyed by opaque `pointerId` (`#2`, `#3`, `#15`).
  - [ ] Audio, fullscreen, popups, clipboard, and iOS `.focus()` run synchronously in `pointerup`/`click`, never `touchstart` or async callbacks (`#4`, `#20`).
  - [ ] `pointercancel` guards `(0, 0)` coords (`#16`); `visibilitychange`, `blur`, `pagehide`, and new `isPrimary` `pointerdown` purge orphaned contacts (`#50`).
  - [ ] `setPointerCapture()` is guarded by `isConnected`, `!document.pointerLockElement`, `buttons !== 0`, and `try/catch` (`#13`), with detach tracking for WebKit `elementWasRemovedSlow()` (`#12`) and `document`-level `lostpointercapture` (`E6`).
  - [ ] macOS Safari `GestureEvent` + `wheel` (`ctrlKey: true`) deduplication verified (`#19`); `dragstart` prevented/handled during drags (`E1`).
- **Geometry, Velocity & Viewport**
  - [ ] Anchor rebasing runs on every finger add/remove (`#31`); rotation uses `±π` unwrapping (`#32`); multi-finger span uses RMS/Procrustes, not L1 MAD (`#33`); near-zero span guarded (`#34`); zoom clamped before pan (`#35`).
  - [ ] Drag start subtracts slop (`#36`); velocity uses multi-sample regression/impulse (`#37`), ignores `> 40 ms` paused releases, and preserves explicit `px/s` units (`#39`); smoothing is frame-rate-independent (`#38`); double-tap enforces `40 ms` debounce (`#40`).
  - [ ] `getCoalescedEvents()` / `getPredictedEvents()` are runtime feature-detected (`[SecureContext]`, Firefox `[]`, iOS `touchIndex > 0`, `#26`, `#44`); `Event.timeStamp` `dt <= 0` guarded (`#29`).
- **Accessibility, I18N & Telemetry**
  - [ ] All multipoint/path/drag gestures have single-pointer button/click alternatives (SC 2.5.1, SC 2.5.7, `#46`); no destructive actions on `pointerdown` (SC 2.5.2, `#47`); targets ≥ `24 px` AA / `44–48 px` ergonomic floor (SC 2.5.8, SC 2.5.5, `#48`); mouse+touch+pen remain concurrently usable (SC 2.5.6, `#49`).
  - [ ] Custom gestures stay inset from OS edge-back / Home indicator (`env(safe-area-inset-*)`, `#50`); background DOM behind open modals uses `inert` (Profile 5).
  - [ ] `PointerTraceRecorder` listeners run `{ passive: true, capture: true }` with zero PII in `target` descriptors, and sample field traces pass replay tests across all 10 anomaly flags.

---

**Navigation:** [← Ch. 24: WPT/Interop, Automation Protocols, Security & Ecosystem](24_wpt_interop_testing_security_ecosystem.md) | [Master Index](../README.md) | [Ch. 26: Event Timing API, INP, Frame Scheduling & Zero-Jank Performance →](../part_4_browser_engine_internals/26_event_timing_inp_scheduling_and_perf.md)
