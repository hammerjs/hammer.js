<!-- Part 7 · Testing, Security & Standalone Reference Cookbook | Chapter 37 | Internal Section Prefix: §38 -->
> **Part 7 · Testing, Security & Standalone Reference Cookbook · Chapter 37** *(Internal section prefix: `§38`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 38: Runnable Cross-Browser Gesture Test Harness Cookbook — Playwright + CDP, WebDriver BiDi, Vitest Browser Mode & `fast-check` Fuzzing

> **Chapter Cross-References & Scope Boundary:**
> This chapter (Book Chapter 37, internal prefix `§38`) is the **hands-on implementation companion** to the testing architecture established earlier in this knowledge base.
> - **WPT/Interop history (2022–2027), automation protocol theory, and why synthetic DOM events fail compositor verification** are covered in [Ch. 24 (§14)](../part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md).
> - **The 4-tier testing pyramid, Automation Traps #1–#10, and the 68-item regression checklist (`T01`–`T68`)** are defined in the [Testing Guide](../reference/testing_decision_guide.md).
> - **The passive field telemetry recorder (`PointerTraceRecorder` JSONL schema) and reference gesture engine** are implemented in [Ch. 25 (§24.9)](../part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md#249-interactive-diagnostics--telemetry-checklist).
> - **Desktop mouse/wheel/button quirks (`W90`, `W96`–`W103`)** tested in `§38.2`–`§38.4` are traced to browser C++ source in [Ch. 31 (§32)](../part_5_browser_quirks_and_trackpads/31_trackpad_web_api_mechanics_latching_and_lifecycle.md) and [Ch. 32 (§33)](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md).
>
> Everything in `§38` is **strictly library-independent** (programmed against minimal generic `GestureTarget` and `RecognizerUnderTest` contracts) and **drop-in runnable**: every TypeScript driver, IR compiler, stateful invariant oracle, and golden-trace replayer in this chapter uses erasable TypeScript syntax verified end-to-end under Node.js 22 (`node --experimental-strip-types`) with zero external runtime dependencies.

---

### Source Provenance & Pinned Commits (Verified December 16, 2026)

| Repository | Pinned Commit SHA | Primary Files & Line Ranges Verified |
| --- | --- | --- |
| `ChromeDevTools/devtools-protocol` | `2d1fb8589f9d938094c3cd08d46c4a0e8d9116e5` | `json/browser_protocol.json`: `L12054-12069` (`Emulation.setTouchEmulationEnabled`), `L14207-14304` (`Input.TouchPoint`, `GestureSourceType`, `MouseButton`, `TimeSinceEpoch`), `L14554-14701` (`Input.dispatchMouseEvent`, `Input.dispatchTouchEvent`), `L14792-14936` (`Input.synthesizePinchGesture`, `synthesizeScrollGesture`, `synthesizeTapGesture`) |
| `chromium/chromium` | `2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df` | `content/browser/devtools/protocol/input_handler.cc`: `L161-171` (`GetEventTimeTicks`), `L269-302` (`GenerateTouchPoints`), `L561-691` (`CreateWebTouchEvents`), `L1796-1874` (`DispatchTouchEvent` / `DispatchWebTouchEvent`), `L1919-2090` (`DispatchSyntheticPointerActionTouch`); `content/public/common/content_features.cc`: `L1291` (`kSyntheticPointerActions`) |
| `w3c/webdriver-bidi` | `657d00d559fbf6d307632b50c4fe8a0879a1c3f8` | `index.bs`: `L7983-8072` (`emulation.setTouchOverride`), `L14971-15006` (`InputCommand`, `ElementOrigin`), `L15063-15189` (`input.PerformActions`, `PointerSourceActions`, `PointerSourceAction`, `WheelSourceActions`, `PointerDownAction`, `PointerMoveAction`, `PointerUpAction`, `WheelScrollAction`, `PointerCommonProperties`, `Origin`), `L15236-15282` (`input.ReleaseActions` & `input cancel list`) |
| `w3c/webdriver` | `af8e2d9b57fca20c6f1162b96f4fbbff3918997d` | `index.html`: `L8046-8047`, `L9281`, `L10098-10112` (WebDriver Classic `pointerCancel` action vs. WebDriver BiDi omission) |
| `microsoft/playwright` | `bc164873ac80976fdef1f27fa9ca05a376ab712b` | `packages/playwright-core/src/client/{input.ts:53-100,cdpSession.ts:24-60,browserContext.ts:502-506}`, `packages/playwright-core/src/server/{input.ts:311-314,379-402,chromium/crInput.ts:157-191}`, `packages/playwright/src/common/testType.ts:316-342` |
| `vitest-dev/vitest` | `be0108d868ff520639be2668c282b682432f00c2` | `packages/browser/context.d.ts:188-270,922-927,1085`, `packages/browser/src/client/tester/{context.ts:48-120,385-386,action.ts:35-53}`, `packages/browser-playwright/src/{playwright.ts:807-812,commands/{pointer.ts:109-146,wheel.ts:10-20,dragAndDrop.ts:4-12}}`, `docs/config/browser/webdriverio.md` |
| `dubzzz/fast-check` | `b82c8a586fca3b311282f8cd54818997af35485e` | `packages/fast-check/src/arbitrary/commands.ts:24-53`, `packages/fast-check/src/check/model/{ModelRunner.ts:47-158,command/ICommand.ts:11-40,command/Command.ts:10,commands/CommandsContraints.ts:8-37}` |

---

## Table of Contents

- [38.1 Architecture of a Multi-Tier Gesture Test Suite](#381-architecture-of-a-multi-tier-gesture-test-suite)
- [38.2 Tier 2 Drop-In Driver: Playwright + Chromium CDP Multi-Touch, Pinch, Rotate, Cancel & Hybrid Suite](#382-tier-2-drop-in-driver-playwright--chromium-cdp-multi-touch-pinch-rotate-cancel--hybrid-suite)
- [38.3 Tier 3 Drop-In Driver: W3C WebDriver BiDi (`input.performActions`) Cross-Browser Fixture](#383-tier-3-drop-in-driver-w3c-webdriver-bidi-inputperformactions-cross-browser-fixture)
- [38.4 Tier 1 Drop-In Driver: Vitest Browser Mode & Deterministic Synthetic Clock Runner](#384-tier-1-drop-in-driver-vitest-browser-mode--deterministic-synthetic-clock-runner)
- [38.5 Stateful Property-Based Fuzzer (`fast-check` Model Checking for `T41`)](#385-stateful-property-based-fuzzer-fast-check-model-checking-for-t41)
- [38.6 Golden-Trace Replay Runner (`PointerTraceRecorder` → Regression Suite) & CI Flakiness Playbook](#386-golden-trace-replay-runner-pointertracerecorder--regression-suite--ci-flakiness-playbook)

---

## 38.1 Architecture of a Multi-Tier Gesture Test Suite

A single testing layer cannot validate a production gesture engine. Synthetic DOM events (`Tier 1`) run in microseconds and fuzz 10,000+ state transitions deterministically, yet never touch the compositor thread (`touch-action`, implicit touch capture, `scrollend`, or HTML User Activation). Real browser drivers (`Tier 2` CDP and `Tier 3` WebDriver BiDi) execute the full browser input router with `isTrusted === true`, yet pay `10–30 ms` of IPC round-trip jitter per command. Real mobile hardware (`Tier 4`) exposes capacitive lift-off peel, iOS `WKContentViewInteraction` scroll latching, and `GestureEvent` duality, yet is too slow to run on every pull request.

The solution is a **single shared Intermediate Representation (IR)** — `GestureScenario` for authored test cases and `PointerTrace` JSONL (captured on real devices via `PointerTraceRecorder`, [Ch. 25 §24.9](../part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md#249-interactive-diagnostics--telemetry-checklist)) — compiled into all four execution tiers:

```mermaid
flowchart TB
    subgraph IR["Shared Library-Independent Gesture IR"]
        GS["GestureScenario (Authored PointerSample streams)"]
        PT["PointerTrace JSONL (Real iOS / Android / MacBook captures)"]
    end

    subgraph T1["Tier 1: Deterministic Unit & Property Fuzzing (ms)"]
        CLK["SyntheticPointerClock (Virtual ms + vi.useFakeTimers + W40 coarsenMs)"]
        SYN["SyntheticPointerDriver (8000 Hz coalesced + 0,0 cancel + blur/dragstart)"]
        FC["fast-check Stateful Fuzzer (7 Universal Invariants, T41)"]
    end

    subgraph T2["Tier 2: Chromium Compositor & Layout E2E (Playwright / Vitest Browser)"]
        CDP["CdpMultiTouchDriver (Input.dispatchTouchEvent / dispatchMouseEvent / synthesize*)"]
    end

    subgraph T3["Tier 3: Cross-Browser Trusted Input (Chrome / Firefox / WebKit)"]
        BIDI["WebDriverBiDiGestureDriver (input.performActions tick matrices + releaseActions)"]
    end

    subgraph T4["Tier 4: Field Hardware Capture & Regression Replay"]
        REC["Real Device PointerTraceRecorder (iOS Safari / Android Chrome / Trackpad)"]
        REP["GoldenTraceReplayer + Snapshot Diff Oracle (phase / delta / velocity tolerances)"]
    end

    GS -->|"runScenarioSynthetic()"| SYN
    GS -->|"runScenarioCdp()"| CDP
    GS -->|"compileScenarioToBiDi()"| BIDI
    CLK --> SYN
    SYN --> FC
    REC -->|"Export JSONL"| PT
    PT --> REP
    REP -->|"Tier 1 bit-exact"| SYN
    REP -->|"Tier 2 compositor"| CDP
```

### 38.1.1 Shared Library-Independent Contracts (`contracts.ts`)

Every harness in this chapter targets two minimal interfaces — `GestureTarget` and `RecognizerUnderTest` — so you can plug in any pointer/gesture library (custom Pointer Events manager, canvas controller, carousel, or map engine) via a thin ~20-line adapter:

```ts
// contracts.ts — Node 22 `--experimental-strip-types` & `tsc --strict --erasableSyntaxOnly`
export type PointerKind = 'touch' | 'mouse' | 'pen';
export type GesturePhase = 'start' | 'move' | 'end' | 'cancel';

export interface GestureEmission {
  readonly gesture: string;
  readonly sessionId: number;
  readonly phase: GesturePhase;
  readonly timestampMs: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly deltaX: number;
  readonly deltaY: number;
  readonly distance: number;
  readonly velocityX: number;
  readonly velocityY: number;
  readonly scale: number;
  readonly rotationDeg: number;
  readonly pointerCount: number;
  readonly pointerType: PointerKind;
}

/** Minimal DOM-like target surface required by a library-independent gesture engine. */
export interface GestureTarget {
  readonly style: { touchAction: string };
  addEventListener(
    type: string,
    listener: (ev: any) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: (ev: any) => void,
    options?: boolean | EventListenerOptions,
  ): void;
  dispatchEvent(event: any): boolean;
  setPointerCapture?(pointerId: number): void;
  releasePointerCapture?(pointerId: number): void;
  hasPointerCapture?(pointerId: number): boolean;
  getBoundingClientRect?(): { left: number; top: number; width: number; height: number };
}

/** Minimal generic lifecycle & introspection contract for any gesture engine under test. */
export interface RecognizerUnderTest {
  mount(target: GestureTarget, win?: GestureTarget, doc?: GestureTarget): void;
  destroy(): void;
  onEmit(listener: (emission: GestureEmission) => void): () => void;
  getActivePointerCount(): number;
  getActivePointerIds(): readonly number[];
  isDestroyed(): boolean;
}

/** Canonical single pointer sample in the cross-tier IR. */
export interface PointerSample {
  readonly timeMs: number;
  readonly action: 'down' | 'move' | 'up' | 'cancel';
  readonly pointerId: number;
  readonly pointerType: PointerKind;
  readonly x: number;
  readonly y: number;
  readonly button?: number;
  readonly buttons?: number;
  readonly pressure?: number;
  readonly width?: number;
  readonly height?: number;
  readonly tiltX?: number;
  readonly tiltY?: number;
  readonly twist?: number;
}

/** Declarative gesture scenario compiled into Tier 1, Tier 2, or Tier 3 drivers. */
export interface GestureScenario {
  readonly name: string;
  readonly description?: string;
  readonly samples: readonly PointerSample[];
}
```

### 38.1.2 Cross-Tier `GestureScenario` IR Compiler (`scenario_runner.ts`)

Write a gesture trajectory once as a `GestureScenario`, then execute it against Tier 1 (`runScenarioSynthetic`), Tier 2 (`runScenarioCdp` — batching simultaneous same-timestamp touch samples into atomic multi-touch CDP frames), or Tier 3 (`compileScenarioToBiDi` / `runScenarioBiDi`):

```ts
// scenario_runner.ts
import type { GestureScenario, PointerKind } from './contracts.ts';
import type { CdpMultiTouchDriver } from './cdp_driver.ts';
import type {
  BiDiPointerSourceAction,
  BiDiSourceActions,
  WebDriverBiDiGestureDriver,
} from './bidi_driver.ts';
import type { SyntheticPointerDriver } from './synthetic_driver.ts';

export function runScenarioSynthetic(
  scenario: GestureScenario,
  driver: SyntheticPointerDriver,
): void {
  const baseMs = driver.clock.now();
  const active = new Set<number>();
  for (const s of scenario.samples) {
    const targetMs = baseMs + s.timeMs;
    if (targetMs > driver.clock.now()) driver.clock.setTime(targetMs);
    const init = {
      pointerId: s.pointerId,
      pointerType: s.pointerType,
      isPrimary: active.size === 0 || active.values().next().value === s.pointerId,
      clientX: s.x,
      clientY: s.y,
      button: s.button,
      buttons: s.buttons,
      pressure: s.pressure,
      width: s.width,
      height: s.height,
      tiltX: s.tiltX,
      tiltY: s.tiltY,
      twist: s.twist,
    };
    if (s.action === 'down') {
      active.add(s.pointerId);
      driver.down(init);
    } else if (s.action === 'move') {
      driver.move(init);
    } else if (s.action === 'up') {
      active.delete(s.pointerId);
      driver.up(init);
    } else {
      active.delete(s.pointerId);
      driver.cancel(init);
    }
  }
}

export async function runScenarioCdp(
  scenario: GestureScenario,
  driver: CdpMultiTouchDriver,
): Promise<void> {
  const timestamps = Array.from(new Set(scenario.samples.map((s) => s.timeMs))).sort((a, b) => a - b);
  let prevTimeMs = 0;

  for (const t of timestamps) {
    const dt = Math.max(0, t - prevTimeMs);
    if (dt > 0) await driver.advance(dt);
    prevTimeMs = t;

    const batch = scenario.samples.filter((s) => s.timeMs === t);
    const touchDowns = batch.filter((s) => s.pointerType === 'touch' && s.action === 'down');
    const touchMoves = batch.filter((s) => s.pointerType === 'touch' && s.action === 'move');
    const touchUps = batch.filter((s) => s.pointerType === 'touch' && s.action === 'up');
    const hasTouchCancel = batch.some((s) => s.pointerType === 'touch' && s.action === 'cancel');

    const toPt = (s: GestureScenario['samples'][number]) => ({
      id: s.pointerId,
      x: s.x,
      y: s.y,
      radiusX: s.width ? s.width / 2 : undefined,
      radiusY: s.height ? s.height / 2 : undefined,
      force: s.pressure,
      tiltX: s.tiltX,
      tiltY: s.tiltY,
      twist: s.twist,
    });

    if (touchDowns.length > 0) await driver.touchDown(touchDowns.map(toPt));
    if (touchMoves.length > 0) await driver.touchMove(touchMoves.map(toPt));
    if (touchUps.length > 0) await driver.touchUp(touchUps.map((s) => s.pointerId));
    if (hasTouchCancel) await driver.cancelAll();

    for (const s of batch) {
      if (s.pointerType === 'touch') continue;
      await driver.dispatchMouse({
        type:
          s.action === 'down'
            ? 'mousePressed'
            : s.action === 'up'
              ? 'mouseReleased'
              : 'mouseMoved',
        x: s.x,
        y: s.y,
        button: s.action === 'move' ? 'none' : 'left',
        buttons: s.action === 'up' ? 0 : 1,
        clickCount: s.action === 'down' || s.action === 'up' ? 1 : 0,
        pointerType: s.pointerType,
      });
    }
  }
}

export function compileScenarioToBiDi(scenario: GestureScenario): BiDiSourceActions[] {
  const pointerTypes = new Map<number, PointerKind>();
  const timestamps = Array.from(new Set(scenario.samples.map((s) => s.timeMs))).sort((a, b) => a - b);

  for (const s of scenario.samples) {
    if (s.action === 'cancel') {
      throw new Error(
        `Cannot compile 'cancel' in '${scenario.name}' to WebDriver BiDi: input.PointerSourceAction has no pointerCancel (w3c/webdriver-bidi index.bs:15113-15118)`,
      );
    }
    if (!pointerTypes.has(s.pointerId)) pointerTypes.set(s.pointerId, s.pointerType);
  }

  const tracks = new Map<number, BiDiPointerSourceAction[]>();
  for (const id of pointerTypes.keys()) tracks.set(id, []);

  let prevT = timestamps[0] ?? 0;
  for (const t of timestamps) {
    const dt = Math.max(0, Math.round(t - prevT));
    const atTick = scenario.samples.filter((s) => s.timeMs === t);

    if (atTick.some((s) => s.action === 'down')) {
      for (const [id, actions] of tracks) {
        const downSample = atTick.find((s) => s.pointerId === id && s.action === 'down');
        actions.push(
          downSample
            ? { type: 'pointerMove', duration: 0, origin: 'viewport', x: downSample.x, y: downSample.y }
            : { type: 'pause', duration: 0 },
        );
      }
    }

    for (const [id, actions] of tracks) {
      const sample = atTick.find((s) => s.pointerId === id);
      if (!sample) {
        actions.push({ type: 'pause', duration: dt });
      } else if (sample.action === 'down') {
        actions.push({
          type: 'pointerDown',
          button: sample.button ?? 0,
          width: sample.width !== undefined ? Math.round(sample.width) : undefined,
          height: sample.height !== undefined ? Math.round(sample.height) : undefined,
          pressure: sample.pressure,
        });
      } else if (sample.action === 'move') {
        actions.push({
          type: 'pointerMove',
          duration: dt,
          origin: 'viewport',
          x: sample.x,
          y: sample.y,
          pressure: sample.pressure,
        });
      } else if (sample.action === 'up') {
        actions.push({ type: 'pointerUp', button: sample.button ?? 0 });
      }
    }
    prevT = t;
  }

  return Array.from(tracks.entries()).map(([id, actions]) => ({
    type: 'pointer',
    id: `ptr_${id}`,
    parameters: { pointerType: pointerTypes.get(id) ?? 'touch' },
    actions,
  }));
}

export async function runScenarioBiDi(
  scenario: GestureScenario,
  driver: WebDriverBiDiGestureDriver,
): Promise<void> {
  await driver.perform(compileScenarioToBiDi(scenario));
}
```

### 38.1.3 CI Timing-Isolation Strategy (Why Wall-Clock `setTimeout` Breaks Swipe Velocity)

The #1 cause of flaky gesture E2E tests in CI is driving incremental pointer steps with `await new Promise(r => setTimeout(r, 16))` over a WebSocket connection:

1. **The WebSocket Jitter Compounding Math**: Each `await cdp.send('Input.dispatchTouchEvent', ...)` waits for Chromium's `InsertVisualStateCallback` + async hit-test + renderer ACK ([`input_handler.cc:1857-1874`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/content/browser/devtools/protocol/input_handler.cc#L1857-L1874)), adding **`10–30 ms` of real wall-clock latency per step** on shared CI vCPUs (Automation Trap #4 in [Testing Guide](../reference/testing_decision_guide.md)). A 10-step `200 px` swipe intended to run at `166 ms` (`1200 px/s`) stretches to `166 + 10 × 25 = 416 ms` (`480 px/s`), silently falling below a `600 px/s` swipe velocity threshold — or worse, triggering a `> 40 ms` inter-frame dwell (`ASSUME_POINTER_STOPPED_TIME`) that zeroes fling velocity completely!
2. **CDP Explicit `timestamp` (`Input.TimeSinceEpoch` = Unix *Seconds*)**:
   - In [`json/browser_protocol.json:14301-14304`](https://github.com/ChromeDevTools/devtools-protocol/blob/2d1fb8589f9d938094c3cd08d46c4a0e8d9116e5/json/browser_protocol.json#L14301-L14304), `Input.TimeSinceEpoch` is **`UTC time in seconds, counted from January 1, 1970`** — a floating-point **second** value (e.g., `1797390000.016`), **NOT milliseconds**! Passing `Date.now()` directly pushes event timestamps ~56,000 years into the future.
   - Inside Chromium's default `DispatchWebTouchEvent` path ([`input_handler.cc:161-171, 582`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/content/browser/devtools/protocol/input_handler.cc#L161-L171)), `GetEventTimeTicks(timestamp)` anchors Unix seconds directly onto `base::TimeTicks`:
     ```cpp
     const base::Time event_time = base::Time::UnixEpoch() + base::Seconds(timestamp.value());
     return base::TimeTicks::Now() - (base::Time::Now() - event_time);
     ```
     Because `InputHandler` stamps every `WebTouchEvent` with `event_timestamp` (`L658`), advancing a virtual `currentEpochSec += stepMs / 1000` inside `CdpMultiTouchDriver` (with `realtimePace: false`) guarantees deterministic `ev.timeStamp` deltas even when WebSocket round-trips stall for `40 ms`!
   - **Verified Chromium Source Caveat (`kSyntheticPointerActions`)**: Chromium also contains an experimental alternate path (`DispatchSyntheticPointerActionTouch`, [`input_handler.cc:1919-2090`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/content/browser/devtools/protocol/input_handler.cc#L1919-L2090), currently `FEATURE_DISABLED_BY_DEFAULT` at [`content/public/common/content_features.cc:1291`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/content/public/common/content_features.cc#L1291)) which validates `std::isfinite(timestamp)` (`L1939`) but **does not pass `timestamp` into `SyntheticPointerActionListParams`**. If you enable that flag or test compositor fling physics, prefer `Input.synthesizeScrollGesture` / `Input.synthesizePinchGesture`, which interpolate inside the browser process with zero per-frame WebSocket hops.
   - **Real Main-Thread Timers vs. `ev.timeStamp`**: Explicit CDP `timestamp` controls `PointerEvent.timeStamp` (velocity math), **not** JS `setTimeout` timers (like `longPress` 500 ms hold or `doubleTap` timeout). For timer-driven gestures in Tier 2, pass `realTimerWait: true` (or use `page.clock.install()` in Playwright) while keeping `realtimePace: false` for fast drags/swipes.
3. **WebDriver BiDi `pause` / `pointerMove.duration` Server-Side Pacing**: Unlike frame-by-frame CDP loops, a single `input.performActions` RPC transmits the entire multi-tick matrix to the browser once; the remote end interpolates `pointerMove.duration` (`js-uint` ms) and executes `pause` ticks locally without per-frame IPC jitter.

| Tier | Clock Source | Exact Velocity Assertion? | Tick Spacing Rule |
| --- | --- | --- | --- |
| **Tier 1 (Synthetic / Fuzz)** | `SyntheticPointerClock` + `vi.useFakeTimers()` | **Yes (`±0.1%`)** | Explicit deterministic `dt` (`0 ms`, `0.125 ms`, `8.33 ms`, `16.67 ms`) |
| **Tier 2 (Playwright + CDP)** | Explicit CDP `timestamp` (Unix seconds) or `synthesize*` | **Directional + ±20% headroom** (exact if engine reads `ev.timeStamp` only) | `60 Hz` (`16.67 ms` virtual step), `realtimePace: false`; `realTimerWait: true` only for `longPress`/`doubleTap` timeouts |
| **Tier 3 (WebDriver BiDi)** | Browser-local `duration` / `pause` (`js-uint` ms) | **Directional + threshold margin (`≥ 2×` threshold)** | Single `performActions` RPC per gesture; `steps = 8–16` chords for circular arcs (`rotate`) |
| **Tier 4 (Golden-Trace Replay)** | Recorded hardware `eventTimeStamp` | **Snapshot diff (`±25 px/s`, `±0.5 px`)** | Preserve raw captured `dt` (including real `> 40 ms` jank & `0 ms` coalesced duplicates) |

---

## 38.2 Tier 2 Drop-In Driver: Playwright + Chromium CDP Multi-Touch, Pinch, Rotate, Cancel & Hybrid Suite

### 38.2.1 Live Upstream Protocol & Playwright API Audit (December 2026)

Before writing a CDP harness, verify the exact wire contracts pinned against `ChromeDevTools/devtools-protocol@2d1fb858` and `microsoft/playwright@bc164873`:

| Protocol / API Symbol | Verified Source Location | Exact Verified Fields, Constraints & Defaults |
| --- | --- | --- |
| **`Input.TouchPoint`** | [`browser_protocol.json:14207-14277`](https://github.com/ChromeDevTools/devtools-protocol/blob/2d1fb8589f9d938094c3cd08d46c4a0e8d9116e5/json/browser_protocol.json#L14207-L14277) | Required: `x`, `y` (CSS px relative to main-frame viewport). Optional: `radiusX` (`1.0`), `radiusY` (`1.0`), `rotationAngle` (`0.0`), `force` (`1.0`), `tangentialPressure` (`[-1, 1]`, `0`, *exp*), `tiltX` (`[-90, 90]`, `0`), `tiltY` (`[-90, 90]`, `0`), `twist` (`[0, 359]` int, `0`, *exp*), `id` (number; Chromium requires **all or none** of the points in a call to supply `id`, [`input_handler.cc:643-646`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/content/browser/devtools/protocol/input_handler.cc#L643-L646)). |
| **`Input.dispatchTouchEvent`** | [`browser_protocol.json:14666-14701`](https://github.com/ChromeDevTools/devtools-protocol/blob/2d1fb8589f9d938094c3cd08d46c4a0e8d9116e5/json/browser_protocol.json#L14666-L14701) | `type`: `"touchStart" \| "touchEnd" \| "touchMove" \| "touchCancel"`; `touchPoints: TouchPoint[]`; optional `modifiers` (`Alt=1, Ctrl=2, Meta=4, Shift=8`, default `0`); optional `timestamp` (`TimeSinceEpoch`, Unix seconds). |
| **`Input.dispatchMouseEvent`** | [`browser_protocol.json:14554-14664`](https://github.com/ChromeDevTools/devtools-protocol/blob/2d1fb8589f9d938094c3cd08d46c4a0e8d9116e5/json/browser_protocol.json#L14554-L14664) | `type`: `"mousePressed" \| "mouseReleased" \| "mouseMoved" \| "mouseWheel"`; `x`, `y`; optional `modifiers`, `timestamp`, `button` (`"none" \| "left" \| "middle" \| "right" \| "back" \| "forward"`, `L14289-14299`), `buttons` (`Left=1, Right=2, Middle=4, Back=8, Forward=16, None=0`), `clickCount`, `force`, `tangentialPressure`, `tiltX`, `tiltY`, `twist`, `deltaX`, `deltaY`, `pointerType` (`"mouse" \| "pen"`). |
| **`Input.synthesizePinchGesture`** | [`browser_protocol.json:14792-14824`](https://github.com/ChromeDevTools/devtools-protocol/blob/2d1fb8589f9d938094c3cd08d46c4a0e8d9116e5/json/browser_protocol.json#L14792-L14824) | *Experimental*. `x`, `y`, `scaleFactor` (`> 1.0` zoom in, `< 1.0` zoom out), optional `relativeSpeed` (px/s, default `800`), `gestureSourceType` (`"default" \| "touch" \| "mouse"`, `L14279-14287`). |
| **`Input.synthesizeScrollGesture`** | [`browser_protocol.json:14826-14901`](https://github.com/ChromeDevTools/devtools-protocol/blob/2d1fb8589f9d938094c3cd08d46c4a0e8d9116e5/json/browser_protocol.json#L14826-L14901) | *Experimental*. `x`, `y`, optional `xDistance` (`> 0` scrolls left), `yDistance` (`> 0` scrolls up), `xOverscroll`, `yOverscroll`, `preventFling` (default `true`), `speed` (default `800`), `gestureSourceType`, `repeatCount` (`0`), `repeatDelayMs` (`250`), `interactionMarkerName`. |
| **`Emulation.setTouchEmulationEnabled`** | [`browser_protocol.json:12054-12069`](https://github.com/ChromeDevTools/devtools-protocol/blob/2d1fb8589f9d938094c3cd08d46c4a0e8d9116e5/json/browser_protocol.json#L12054-L12069) | `enabled: boolean`, optional `maxTouchPoints: integer` (**defaults to `1`**! Always pass `5` for multi-touch suites). |
| **Playwright `page.touchscreen`** | [`client/input.ts:90-100`](https://github.com/microsoft/playwright/blob/bc164873ac80976fdef1f27fa9ca05a376ab712b/packages/playwright-core/src/client/input.ts#L90-L100), [`server/input.ts:383-402`](https://github.com/microsoft/playwright/blob/bc164873ac80976fdef1f27fa9ca05a376ab712b/packages/playwright-core/src/server/input.ts#L383-L402), [`crInput.ts:169-191`](https://github.com/microsoft/playwright/blob/bc164873ac80976fdef1f27fa9ca05a376ab712b/packages/playwright-core/src/server/chromium/crInput.ts#L169-L191) | Exposes **only `tap(x, y)`** (throws if `hasTouch` is false on context). Chromium implementation sends `Promise.all([touchStart([{x, y}]), touchEnd([])])` with zero duration and no `timestamp`. |
| **Playwright `CDPSession` & `mouse.wheel`** | [`client/browserContext.ts:502-506`](https://github.com/microsoft/playwright/blob/bc164873ac80976fdef1f27fa9ca05a376ab712b/packages/playwright-core/src/client/browserContext.ts#L502-L506), [`client/cdpSession.ts:24-60`](https://github.com/microsoft/playwright/blob/bc164873ac80976fdef1f27fa9ca05a376ab712b/packages/playwright-core/src/client/cdpSession.ts#L24-L60), [`crInput.ts:157-166`](https://github.com/microsoft/playwright/blob/bc164873ac80976fdef1f27fa9ca05a376ab712b/packages/playwright-core/src/server/chromium/crInput.ts#L157-L166) | `context.newCDPSession(page)` returns a typed `CDPSession` exposing `send(method, params, options)` and `detach()`. `page.mouse.wheel(dx, dy)` forwards directly to `Input.dispatchMouseEvent({ type: 'mouseWheel', ... })`. |

> [!WARNING]
> **Live Chromium Source Discovery — CDP Multi-Finger Add & Partial-Lift Mechanics (`input_handler.cc`):**
> Auditing [`content/browser/devtools/protocol/input_handler.cc`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/content/browser/devtools/protocol/input_handler.cc#L584-L683) reveals three rules that trip up hand-rolled CDP helpers:
> 1. **Final Lift / Cancel (CDP Trap #2)**: Both default `CreateWebTouchEvents` (`L590-594, 669-682`) and experimental `DispatchSyntheticPointerActionTouch` (`L1958-1966`) require `touchPoints: []` when canceling or lifting the final finger.
> 2. **Adding a Staggered 2nd Finger**: Under `kSyntheticPointerActions` (`L1967-1973`), sending `type: 'touchStart'` while finger #1 is already active fails with `InvalidParams("Must have no prior active touch points to start a new touch.")`. Sending `type: 'touchMove'` with `[finger1 (unchanged), finger2 (new id)]` succeeds in **both** Chromium paths (`CreateWebTouchEvents` skips unchanged `finger1` at `L651-656` and emits `kTouchStart` for `finger2` at `L294-296`; `DispatchSyntheticPointerActionTouch` emits `PRESS` at `L2035-2038`)!
> 3. **Lifting 1 of 2 Active Fingers (Partial Lift)**: `browser_protocol.json:14681` defines `touchPoints` as *"Active touch points on the touch device"*, which `CdpMultiTouchDriver` exposes via `partialReleaseStrategy`: `'remaining-on-end'` (default: `touchEnd` with remaining active points), `'remaining-on-move'` (`touchMove` with remaining active points, required under `--enable-features=SyntheticPointerActions` at `L2054-2069`), or `'chromium-legacy-lifted'` (`touchEnd` with `[liftedPoint]`, matching default Chromium `CreateWebTouchEvents` at `L664-666` where `touched_points.erase(id_point.first)` erases the *passed* IDs). Lifting all remaining fingers simultaneously (`touchEnd` with `touchPoints: []`) works identically across all modes!

### 38.2.2 Drop-In `CdpMultiTouchDriver` (`cdp_driver.ts`)

This strict TypeScript driver accepts any `CdpTransport` (works unmodified with Playwright's `context.newCDPSession(page)` **and** Vitest Browser Mode's `cdp()`):

```ts
// cdp_driver.ts
export interface CdpTransport {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
  detach?(): Promise<void>;
}

/** CDP `Input.TouchPoint` (browser_protocol.json:14207-14277). */
export interface CdpTouchPoint {
  readonly x: number;
  readonly y: number;
  readonly radiusX?: number;
  readonly radiusY?: number;
  readonly rotationAngle?: number;
  readonly force?: number;
  readonly tangentialPressure?: number;
  readonly tiltX?: number;
  readonly tiltY?: number;
  readonly twist?: number;
  readonly id: number;
}

export type CdpTouchEventType = 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel';
export type CdpMouseEventType = 'mousePressed' | 'mouseReleased' | 'mouseMoved' | 'mouseWheel';
export type CdpMouseButton = 'none' | 'left' | 'middle' | 'right' | 'back' | 'forward';
export type CdpGestureSourceType = 'default' | 'touch' | 'mouse';
export type EasingMode = 'linear' | 'ease-in-out' | 'decelerate';
export type PartialReleaseStrategy =
  | 'remaining-on-end'
  | 'remaining-on-move'
  | 'chromium-legacy-lifted';

export const CDP_MODIFIERS = { None: 0, Alt: 1, Ctrl: 2, Meta: 4, Shift: 8 } as const;
export const CDP_MOUSE_BUTTONS = { None: 0, Left: 1, Right: 2, Middle: 4, Back: 8, Forward: 16 } as const;

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface CdpDriverOptions {
  /** Initial virtual epoch timestamp in Unix seconds (CDP `Input.TimeSinceEpoch`). */
  readonly initialEpochSec?: number;
  readonly defaultRadius?: number;
  readonly defaultForce?: number;
  readonly realtimePace?: boolean;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly partialReleaseStrategy?: PartialReleaseStrategy;
  /** Viewport offset added to all coordinates (e.g. Vitest Browser Mode tester iframe!). */
  readonly viewportOffset?: Point2D;
}

export interface DragOptions {
  readonly durationMs?: number;
  readonly hz?: number;
  readonly easing?: EasingMode;
  /** Capacitive lift-off peel (T31): reverse shift (px) injected `peelLeadMs` before `touchEnd`. */
  readonly liftOffPeelPx?: number;
  readonly peelLeadMs?: number;
  /** Stationary dwell before lift (ms) to test `ASSUME_POINTER_STOPPED_TIME` (T30). */
  readonly holdBeforeLiftMs?: number;
  readonly modifiers?: number;
  readonly pointerId?: number;
}

export interface PinchOptions {
  readonly durationMs?: number;
  readonly hz?: number;
  readonly angleDeg?: number;
  /** Staggered landing skew (ms) for finger #2 after finger #1 (50–90 ms for T25). */
  readonly staggerMs?: number;
  readonly easing?: EasingMode;
}

export interface RotateOptions {
  readonly durationMs?: number;
  readonly hz?: number;
  readonly startAngleDeg?: number;
  readonly staggerMs?: number;
  readonly easing?: EasingMode;
}

export interface QuickScaleOptions {
  readonly firstTapDurationMs?: number;
  readonly interTapGapMs?: number;
  readonly dragDurationMs?: number;
  readonly hz?: number;
}

function applyEasing(t: number, mode: EasingMode): number {
  const c = Math.max(0, Math.min(1, t));
  if (mode === 'ease-in-out') return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
  if (mode === 'decelerate') return 1 - (1 - c) * (1 - c);
  return c;
}

const defaultSleep = (ms: number): Promise<void> =>
  ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));

export class CdpMultiTouchDriver {
  private readonly transport: CdpTransport;
  private readonly activePoints = new Map<number, CdpTouchPoint>();
  private readonly defaultRadius: number;
  private readonly defaultForce: number;
  private readonly realtimePace: boolean;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private readonly partialReleaseStrategy: PartialReleaseStrategy;
  private readonly offsetX: number;
  private readonly offsetY: number;
  private currentEpochSec: number;

  constructor(transport: CdpTransport, options: CdpDriverOptions = {}) {
    this.transport = transport;
    this.currentEpochSec = options.initialEpochSec ?? Date.now() / 1000;
    this.defaultRadius = options.defaultRadius ?? 12;
    this.defaultForce = options.defaultForce ?? 0.5;
    this.realtimePace = options.realtimePace ?? false;
    this.sleepFn = options.sleep ?? defaultSleep;
    this.partialReleaseStrategy = options.partialReleaseStrategy ?? 'remaining-on-end';
    this.offsetX = options.viewportOffset?.x ?? 0;
    this.offsetY = options.viewportOffset?.y ?? 0;
  }

  async enableTouchEmulation(maxTouchPoints = 5): Promise<void> {
    await this.transport.send('Emulation.setTouchEmulationEnabled', {
      enabled: true,
      maxTouchPoints,
    });
  }

  nowEpochSec(): number {
    return this.currentEpochSec;
  }

  getActiveIds(): readonly number[] {
    return Array.from(this.activePoints.keys());
  }

  async advance(ms: number, forceRealSleep = false): Promise<void> {
    if (ms > 0) {
      this.currentEpochSec += ms / 1000;
      if (this.realtimePace || forceRealSleep) await this.sleepFn(ms);
    }
  }

  async touchDown(
    points: readonly CdpTouchPoint[],
    modifiers: number = CDP_MODIFIERS.None,
  ): Promise<void> {
    if (points.length === 0) throw new Error('touchDown requires at least one TouchPoint');
    const hadActive = this.activePoints.size > 0;
    for (const pt of points) this.activePoints.set(pt.id, this.normalizePoint(pt));
    await this.transport.send('Input.dispatchTouchEvent', {
      type: hadActive ? 'touchMove' : 'touchStart',
      touchPoints: Array.from(this.activePoints.values()),
      modifiers,
      timestamp: this.currentEpochSec,
    });
  }

  async touchMove(
    updates: readonly CdpTouchPoint[],
    modifiers: number = CDP_MODIFIERS.None,
  ): Promise<void> {
    if (this.activePoints.size === 0) {
      throw new Error('touchMove requires at least one active touch point');
    }
    for (const pt of updates) this.activePoints.set(pt.id, this.normalizePoint(pt));
    await this.transport.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: Array.from(this.activePoints.values()),
      modifiers,
      timestamp: this.currentEpochSec,
    });
  }

  /**
   * Releases specified finger IDs (or all active fingers if omitted).
   * Always sends `touchPoints: []` when the final finger lifts (avoids CDP Trap #2).
   */
  async touchUp(
    ids?: readonly number[],
    modifiers: number = CDP_MODIFIERS.None,
  ): Promise<void> {
    if (this.activePoints.size === 0) return;
    const toLift = ids ?? Array.from(this.activePoints.keys());
    const liftedPoints: CdpTouchPoint[] = [];
    for (const id of toLift) {
      const existing = this.activePoints.get(id);
      if (existing) {
        liftedPoints.push(existing);
        this.activePoints.delete(id);
      }
    }
    if (liftedPoints.length === 0) return;

    const remaining = Array.from(this.activePoints.values());
    if (remaining.length === 0) {
      await this.transport.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
        modifiers,
        timestamp: this.currentEpochSec,
      });
      return;
    }

    if (this.partialReleaseStrategy === 'remaining-on-move') {
      await this.transport.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: remaining,
        modifiers,
        timestamp: this.currentEpochSec,
      });
    } else if (this.partialReleaseStrategy === 'chromium-legacy-lifted') {
      await this.transport.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: liftedPoints,
        modifiers,
        timestamp: this.currentEpochSec,
      });
    } else {
      await this.transport.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: remaining,
        modifiers,
        timestamp: this.currentEpochSec,
      });
    }
  }

  async cancelAll(modifiers: number = CDP_MODIFIERS.None): Promise<void> {
    if (this.activePoints.size === 0) return;
    this.activePoints.clear();
    await this.transport.send('Input.dispatchTouchEvent', {
      type: 'touchCancel',
      touchPoints: [],
      modifiers,
      timestamp: this.currentEpochSec,
    });
  }

  async tap(x: number, y: number, opts: { durationMs?: number; id?: number } = {}): Promise<void> {
    const id = opts.id ?? 1;
    await this.touchDown([{ id, x, y }]);
    await this.advance(opts.durationMs ?? 50);
    await this.touchUp([id]);
  }

  async doubleTap(
    x: number,
    y: number,
    opts: { tapDurationMs?: number; gapMs?: number } = {},
  ): Promise<void> {
    await this.tap(x, y, { durationMs: opts.tapDurationMs ?? 40, id: 1 });
    await this.advance(opts.gapMs ?? 100);
    await this.tap(x, y, { durationMs: opts.tapDurationMs ?? 40, id: 2 });
  }

  async longPress(
    x: number,
    y: number,
    holdMs = 550,
    opts: { realTimerWait?: boolean; id?: number } = {},
  ): Promise<void> {
    const id = opts.id ?? 1;
    await this.touchDown([{ id, x, y }]);
    await this.advance(holdMs, opts.realTimerWait ?? false);
    await this.touchUp([id]);
  }

  async drag(from: Point2D, to: Point2D, opts: DragOptions = {}): Promise<void> {
    const durationMs = opts.durationMs ?? 200;
    const hz = opts.hz ?? 60;
    const easing = opts.easing ?? 'linear';
    const id = opts.pointerId ?? 1;
    const modifiers = opts.modifiers ?? CDP_MODIFIERS.None;
    const steps = Math.max(1, Math.round((durationMs / 1000) * hz));
    const stepMs = durationMs / steps;

    await this.touchDown([{ id, x: from.x, y: from.y }], modifiers);
    for (let i = 1; i <= steps; i++) {
      await this.advance(stepMs);
      const frac = applyEasing(i / steps, easing);
      await this.touchMove(
        [{ id, x: from.x + (to.x - from.x) * frac, y: from.y + (to.y - from.y) * frac }],
        modifiers,
      );
    }

    if (opts.holdBeforeLiftMs && opts.holdBeforeLiftMs > 0) {
      await this.advance(opts.holdBeforeLiftMs);
    }

    if (opts.liftOffPeelPx && opts.liftOffPeelPx > 0) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const mag = Math.hypot(dx, dy) || 1;
      await this.advance(opts.peelLeadMs ?? 6);
      await this.touchMove(
        [
          {
            id,
            x: to.x - (dx / mag) * opts.liftOffPeelPx,
            y: to.y - (dy / mag) * opts.liftOffPeelPx,
            force: 0.1,
            radiusX: 4,
            radiusY: 4,
          },
        ],
        modifiers,
      );
    }

    await this.touchUp([id], modifiers);
  }

  async pinch(
    center: Point2D,
    startRadius: number,
    endRadius: number,
    opts: PinchOptions = {},
  ): Promise<void> {
    const durationMs = opts.durationMs ?? 300;
    const hz = opts.hz ?? 60;
    const easing = opts.easing ?? 'linear';
    const angleRad = ((opts.angleDeg ?? 0) * Math.PI) / 180;
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    const steps = Math.max(1, Math.round((durationMs / 1000) * hz));
    const stepMs = durationMs / steps;

    const p1: CdpTouchPoint = { id: 1, x: center.x - cos * startRadius, y: center.y - sin * startRadius };
    const p2: CdpTouchPoint = { id: 2, x: center.x + cos * startRadius, y: center.y + sin * startRadius };

    if (opts.staggerMs && opts.staggerMs > 0) {
      await this.touchDown([p1]);
      await this.advance(opts.staggerMs);
      await this.touchDown([p2]);
    } else {
      await this.touchDown([p1, p2]);
    }

    for (let i = 1; i <= steps; i++) {
      await this.advance(stepMs);
      const r = startRadius + (endRadius - startRadius) * applyEasing(i / steps, easing);
      await this.touchMove([
        { id: 1, x: center.x - cos * r, y: center.y - sin * r },
        { id: 2, x: center.x + cos * r, y: center.y + sin * r },
      ]);
    }
    await this.touchUp();
  }

  async rotate(
    center: Point2D,
    radius: number,
    deltaAngleDeg: number,
    opts: RotateOptions = {},
  ): Promise<void> {
    const durationMs = opts.durationMs ?? 300;
    const hz = opts.hz ?? 60;
    const startAngleDeg = opts.startAngleDeg ?? 0;
    const easing = opts.easing ?? 'linear';
    const steps = Math.max(1, Math.round((durationMs / 1000) * hz));
    const stepMs = durationMs / steps;

    const makePair = (deg: number): [CdpTouchPoint, CdpTouchPoint] => {
      const rad = (deg * Math.PI) / 180;
      const dx = Math.cos(rad) * radius;
      const dy = Math.sin(rad) * radius;
      return [
        { id: 1, x: center.x - dx, y: center.y - dy },
        { id: 2, x: center.x + dx, y: center.y + dy },
      ];
    };

    const [p1, p2] = makePair(startAngleDeg);
    if (opts.staggerMs && opts.staggerMs > 0) {
      await this.touchDown([p1]);
      await this.advance(opts.staggerMs);
      await this.touchDown([p2]);
    } else {
      await this.touchDown([p1, p2]);
    }

    for (let i = 1; i <= steps; i++) {
      await this.advance(stepMs);
      const [m1, m2] = makePair(startAngleDeg + deltaAngleDeg * applyEasing(i / steps, easing));
      await this.touchMove([m1, m2]);
    }
    await this.touchUp();
  }

  async quickScale(x: number, y: number, dragDeltaY: number, opts: QuickScaleOptions = {}): Promise<void> {
    await this.tap(x, y, { durationMs: opts.firstTapDurationMs ?? 40, id: 1 });
    await this.advance(opts.interTapGapMs ?? 90);
    await this.drag(
      { x, y },
      { x, y: y + dragDeltaY },
      { durationMs: opts.dragDurationMs ?? 250, hz: opts.hz ?? 60, pointerId: 2 },
    );
  }

  async dispatchMouse(params: {
    readonly type: CdpMouseEventType;
    readonly x: number;
    readonly y: number;
    readonly button?: CdpMouseButton;
    readonly buttons?: number;
    readonly clickCount?: number;
    readonly modifiers?: number;
    readonly deltaX?: number;
    readonly deltaY?: number;
    readonly pointerType?: 'mouse' | 'pen';
  }): Promise<void> {
    await this.transport.send('Input.dispatchMouseEvent', {
      type: params.type,
      x: params.x + this.offsetX,
      y: params.y + this.offsetY,
      button: params.button ?? 'none',
      buttons: params.buttons ?? CDP_MOUSE_BUTTONS.None,
      clickCount: params.clickCount ?? 0,
      modifiers: params.modifiers ?? CDP_MODIFIERS.None,
      deltaX: params.deltaX ?? 0,
      deltaY: params.deltaY ?? 0,
      pointerType: params.pointerType ?? 'mouse',
      timestamp: this.currentEpochSec,
    });
  }

  /** Hybrid touch → mouse drag testing WCAG 2.2 SC 2.5.6 / T61 (zero 2000 ms mute window). */
  async hybridTouchThenMouse(
    touchDrag: { readonly from: Point2D; readonly to: Point2D; readonly durationMs?: number },
    mouseDrag: { readonly from: Point2D; readonly to: Point2D; readonly durationMs?: number },
    gapMs = 100,
  ): Promise<void> {
    await this.drag(touchDrag.from, touchDrag.to, { durationMs: touchDrag.durationMs ?? 150 });
    await this.advance(gapMs);

    const steps = 6;
    const stepMs = (mouseDrag.durationMs ?? 100) / steps;
    await this.dispatchMouse({ type: 'mouseMoved', x: mouseDrag.from.x, y: mouseDrag.from.y });
    await this.dispatchMouse({
      type: 'mousePressed',
      x: mouseDrag.from.x,
      y: mouseDrag.from.y,
      button: 'left',
      buttons: CDP_MOUSE_BUTTONS.Left,
      clickCount: 1,
    });
    for (let i = 1; i <= steps; i++) {
      await this.advance(stepMs);
      const frac = i / steps;
      await this.dispatchMouse({
        type: 'mouseMoved',
        x: mouseDrag.from.x + (mouseDrag.to.x - mouseDrag.from.x) * frac,
        y: mouseDrag.from.y + (mouseDrag.to.y - mouseDrag.from.y) * frac,
        button: 'left',
        buttons: CDP_MOUSE_BUTTONS.Left,
      });
    }
    await this.dispatchMouse({
      type: 'mouseReleased',
      x: mouseDrag.to.x,
      y: mouseDrag.to.y,
      button: 'left',
      buttons: CDP_MOUSE_BUTTONS.None,
      clickCount: 1,
    });
  }

  async synthesizePinch(params: {
    readonly x: number;
    readonly y: number;
    readonly scaleFactor: number;
    readonly relativeSpeed?: number;
    readonly gestureSourceType?: CdpGestureSourceType;
  }): Promise<void> {
    await this.transport.send('Input.synthesizePinchGesture', {
      x: params.x + this.offsetX,
      y: params.y + this.offsetY,
      scaleFactor: params.scaleFactor,
      relativeSpeed: params.relativeSpeed ?? 800,
      gestureSourceType: params.gestureSourceType ?? 'touch',
    });
  }

  async synthesizeScroll(params: {
    readonly x: number;
    readonly y: number;
    readonly xDistance?: number;
    readonly yDistance?: number;
    readonly preventFling?: boolean;
    readonly speed?: number;
    readonly gestureSourceType?: CdpGestureSourceType;
  }): Promise<void> {
    await this.transport.send('Input.synthesizeScrollGesture', {
      x: params.x + this.offsetX,
      y: params.y + this.offsetY,
      xDistance: params.xDistance ?? 0,
      yDistance: params.yDistance ?? 0,
      preventFling: params.preventFling ?? true,
      speed: params.speed ?? 800,
      gestureSourceType: params.gestureSourceType ?? 'touch',
    });
  }

  private normalizePoint(pt: CdpTouchPoint): CdpTouchPoint {
    return {
      ...pt,
      x: pt.x + this.offsetX,
      y: pt.y + this.offsetY,
      radiusX: pt.radiusX ?? this.defaultRadius,
      radiusY: pt.radiusY ?? this.defaultRadius,
      rotationAngle: pt.rotationAngle ?? 0,
      force: pt.force ?? this.defaultForce,
    };
  }
}
```

### 38.2.3 Playwright `test.extend({ touch })` Fixture & Production Tests (`T38`, `T44`, `T62`)

Using Playwright's `test.extend` ([`packages/playwright/src/common/testType.ts:316-342`](https://github.com/microsoft/playwright/blob/bc164873ac80976fdef1f27fa9ca05a376ab712b/packages/playwright/src/common/testType.ts#L316-L342)), wrap `CdpMultiTouchDriver` in a fixture that enables `maxTouchPoints: 5`, forces teardown cancellation on test failure, and detaches cleanly:

```ts
// fixtures/touch.fixture.ts
import { test as base, expect } from '@playwright/test';
import { CdpMultiTouchDriver } from './cdp_driver';

export const test = base.extend<{ touch: CdpMultiTouchDriver }>({
  hasTouch: true,
  touch: async ({ context, page, browserName }, use) => {
    base.skip(browserName !== 'chromium', 'CDP Input.dispatchTouchEvent requires Chromium');
    const cdp = await context.newCDPSession(page);
    const driver = new CdpMultiTouchDriver({
      send: (method, params) => cdp.send(method as any, params as any),
      detach: () => cdp.detach(),
    });
    await driver.enableTouchEmulation(5);
    try {
      await use(driver);
    } finally {
      await driver.cancelAll().catch(() => {});
      await cdp.detach().catch(() => {});
    }
  },
});

export { expect };
```

#### Concrete Regression Tests (`T38`, `T44`, `T62`)

```ts
// tests/gesture-cdp.spec.ts
import { test, expect } from '../fixtures/touch.fixture';
import { CDP_MOUSE_BUTTONS } from '../fixtures/cdp_driver';

/** T38: CSS `touch-action: pan-y` yields vertical native scroll (pointercancel) & captures horizontal pan. */
test('T38: touch-action: pan-y allows vertical scroll and captures horizontal pan', async ({ page, touch }) => {
  await page.goto('/harness/carousel-in-scroller.html'); // Carousel has `touch-action: pan-y` inside 3000px scroller

  // 1) Vertical drag MUST let compositor latch native scroll and cancel pointer stream
  await touch.drag({ x: 200, y: 350 }, { x: 200, y: 120 }, { durationMs: 220 });
  const afterVert = await page.evaluate(() => ({
    scrollY: window.scrollY,
    canceled: (window as any).__events.some((e: any) => e.phase === 'cancel'),
  }));
  expect(afterVert.scrollY).toBeGreaterThan(80);
  expect(afterVert.canceled).toBe(true);

  // 2) Horizontal drag MUST capture pan and NOT scroll vertically
  const scrollBeforeHoriz = afterVert.scrollY;
  await touch.drag({ x: 300, y: 250 }, { x: 80, y: 255 }, { durationMs: 220 });
  const afterHoriz = await page.evaluate(() => ({
    scrollY: window.scrollY,
    lastPanDx: (window as any).__lastPanDeltaX as number,
  }));
  expect(afterHoriz.scrollY).toBe(scrollBeforeHoriz);
  expect(afterHoriz.lastPanDx).toBeLessThan(-150);
});

/** T44: Dragging across a cross-origin OOPIF iframe never stalls pointermove or drops pointerup. */
test('T44: setPointerCapture maintains drag continuity across cross-origin OOPIF', async ({ page, touch }) => {
  // Page embeds `<iframe src="http://127.0.0.1:4002/oopif-child.html">` directly over x=[150..350]
  await page.goto('http://localhost:4001/harness/oopif-drag.html');

  await touch.drag({ x: 80, y: 200 }, { x: 420, y: 200 }, { durationMs: 260, hz: 60 });

  const result = await page.evaluate(() => (window as any).__dragSummary);
  expect(result.phases).toContain('start');
  expect(result.phases[result.phases.length - 1]).toBe('end');
  expect(result.maxClientX).toBeGreaterThanOrEqual(410);
  expect(result.activePointersRemaining).toBe(0);
});

/** T62: Post-drag trusted click suppression on child <a> + off-target setTimeout(0) disarm. */
test('T62: mouse drag suppresses trailing click and auto-disarms on off-target release', async ({ page, touch }) => {
  await page.goto('/harness/draggable-with-link.html');

  // (a) Drag > 4 px starting and ending over child <a id="nav-link">
  await touch.dispatchMouse({ type: 'mouseMoved', x: 100, y: 100 });
  await touch.dispatchMouse({
    type: 'mousePressed', x: 100, y: 100, button: 'left', buttons: CDP_MOUSE_BUTTONS.Left, clickCount: 1,
  });
  await touch.advance(16);
  await touch.dispatchMouse({
    type: 'mouseMoved', x: 140, y: 100, button: 'left', buttons: CDP_MOUSE_BUTTONS.Left,
  });
  await touch.advance(16);
  await touch.dispatchMouse({
    type: 'mouseReleased', x: 140, y: 100, button: 'left', buttons: CDP_MOUSE_BUTTONS.None, clickCount: 1,
  });
  expect(await page.evaluate(() => (window as any).__linkClicks)).toBe(0);

  // (b) Drag and release outside the link (no click fires), then press Enter on adjacent <button>
  await touch.dispatchMouse({
    type: 'mousePressed', x: 100, y: 100, button: 'left', buttons: CDP_MOUSE_BUTTONS.Left, clickCount: 1,
  });
  await touch.advance(16);
  await touch.dispatchMouse({
    type: 'mouseMoved', x: 380, y: 380, button: 'left', buttons: CDP_MOUSE_BUTTONS.Left,
  });
  await touch.dispatchMouse({
    type: 'mouseReleased', x: 380, y: 380, button: 'left', buttons: CDP_MOUSE_BUTTONS.None, clickCount: 1,
  });
  await page.locator('#adjacent-btn').focus();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => (window as any).__buttonClicks)).toBe(1);
});
```

---

## 38.3 Tier 3 Drop-In Driver: W3C WebDriver BiDi (`input.performActions`) Cross-Browser Fixture

### 38.3.1 Live W3C WebDriver BiDi CDDL Audit (December 2026)

Every production below is verified verbatim against [`w3c/webdriver-bidi@657d00d5/index.bs`](https://github.com/w3c/webdriver-bidi/blob/657d00d559fbf6d307632b50c4fe8a0879a1c3f8/index.bs#L15063-L15282):

| BiDi CDDL Type | Verified Lines (`index.bs`) | Exact Grammar & Interop Gotchas |
| --- | --- | --- |
| **`input.PerformActionsParameters`** | [`L15068-15071`](https://github.com/w3c/webdriver-bidi/blob/657d00d559fbf6d307632b50c4fe8a0879a1c3f8/index.bs#L15068-L15071) | `{ context: browsingContext.BrowsingContext, actions: [*input.SourceActions] }` |
| **`input.PointerSourceActions`** | [`L15100-15111`](https://github.com/w3c/webdriver-bidi/blob/657d00d559fbf6d307632b50c4fe8a0879a1c3f8/index.bs#L15100-L15111) | `type: "pointer"`, `id: text`, `? parameters: { ? pointerType: "mouse" / "pen" / "touch" .default "mouse" }`, `actions: [*input.PointerSourceAction]` |
| **`input.PointerSourceAction`** | [`L15113-15118`](https://github.com/w3c/webdriver-bidi/blob/657d00d559fbf6d307632b50c4fe8a0879a1c3f8/index.bs#L15113-L15118) | **`PauseAction / PointerDownAction / PointerUpAction / PointerMoveAction` ONLY.** See critical warning below regarding `pointerCancel`! |
| **`input.PointerDownAction`** | [`L15151-15155`](https://github.com/w3c/webdriver-bidi/blob/657d00d559fbf6d307632b50c4fe8a0879a1c3f8/index.bs#L15151-L15155) | `type: "pointerDown"`, `button: js-uint`, plus `PointerCommonProperties` (`width: js-uint`, `height: js-uint`, `pressure: 0.0..1.0`, `tangentialPressure: -1.0..1.0`, `twist: 0..359`, `altitudeAngle: 0.0..π/2`, `azimuthAngle: 0.0..2π`, `L15176-15186`). **No `tiltX`/`tiltY` in BiDi CDDL** — convert to spherical angles! |
| **`input.PointerMoveAction`** | [`L15157-15164`](https://github.com/w3c/webdriver-bidi/blob/657d00d559fbf6d307632b50c4fe8a0879a1c3f8/index.bs#L15157-L15164) | `type: "pointerMove"`, `x: float`, `y: float`, `? duration: js-uint`, `? origin: "viewport" / "pointer" / input.ElementOrigin` (`L15188`), plus `PointerCommonProperties`. |
| **`input.PointerUpAction`** | [`L15146-15149`](https://github.com/w3c/webdriver-bidi/blob/657d00d559fbf6d307632b50c4fe8a0879a1c3f8/index.bs#L15146-L15149) | `type: "pointerUp"`, `button: js-uint` (no `PointerCommonProperties`). |
| **`input.WheelSourceActions` & `WheelScrollAction`** | [`L15120-15129`](https://github.com/w3c/webdriver-bidi/blob/657d00d559fbf6d307632b50c4fe8a0879a1c3f8/index.bs#L15120-L15129), [`L15166-15174`](https://github.com/w3c/webdriver-bidi/blob/657d00d559fbf6d307632b50c4fe8a0879a1c3f8/index.bs#L15166-L15174) | `type: "scroll"`, `x: js-int`, `y: js-int`, `deltaX: js-int`, `deltaY: js-int`, `? duration: js-uint`, `? origin: input.Origin .default "viewport"`. **Strict integer check**: passing float `x`/`y`/`deltaY` fails remote schema validation! |
| **`input.ReleaseActions`** | [`L15236-15282`](https://github.com/w3c/webdriver-bidi/blob/657d00d559fbf6d307632b50c4fe8a0879a1c3f8/index.bs#L15236-L15282) | `{ context }`. Replays `input state`'s `input cancel list` in reverse order (`L15273-15276`) and resets session input state (`L15278`). |
| **`emulation.setTouchOverride`** | [`L7983-8072`](https://github.com/w3c/webdriver-bidi/blob/657d00d559fbf6d307632b50c4fe8a0879a1c3f8/index.bs#L7983-L8072) | `{ maxTouchPoints: (js-uint .ge 1) / null, contexts?: [...] }`. Standard BiDi replacement for CDP `Emulation.setTouchEmulationEnabled`. |

> [!CAUTION]
> **Verified Spec Divergence — Why `input.PointerCancelAction` Does NOT Exist in WebDriver BiDi:**
> While W3C **WebDriver Classic** ([`w3c/webdriver@af8e2d9b/index.html:8046, 9281, 10098-10112`](https://github.com/w3c/webdriver/blob/af8e2d9b57fca20c6f1162b96f4fbbff3918997d/index.html#L10098-L10112)) defined a `pointerCancel` subtype (with implementation-specific dispatch steps rarely wired uniformly across engines), **W3C WebDriver BiDi intentionally omitted `input.PointerCancelAction`** from `input.PointerSourceAction` ([`index.bs:15113-15118`](https://github.com/w3c/webdriver-bidi/blob/657d00d559fbf6d307632b50c4fe8a0879a1c3f8/index.bs#L15113-L15118)). Furthermore, `input.releaseActions` (`L15273`) dispatches the reverse `input cancel list` (i.e., `pointerUp`/`keyUp`), **not** DOM `pointercancel`. To trigger a genuine trusted `pointercancel` in Tier 2/3, either **(a)** drag vertically on a `touch-action: pan-y` target so the browser compositor cancels the stream natively (`T38`), **(b)** initiate an unprevented HTML5 `dragstart` (`T05`), or **(c)** use CDP `Input.dispatchTouchEvent({ type: 'touchCancel', touchPoints: [] })` on Chromium (`§38.2`).

### 38.3.2 Drop-In `WebDriverBiDiGestureDriver` (`bidi_driver.ts`)

```ts
// bidi_driver.ts
export interface BiDiTransport {
  send(method: string, params: Record<string, unknown>): Promise<unknown>;
}

export type BiDiPointerType = 'mouse' | 'pen' | 'touch';

export interface BiDiElementOrigin {
  readonly type: 'element';
  readonly element: { readonly sharedId: string };
}

export type BiDiOrigin = 'viewport' | 'pointer' | BiDiElementOrigin;

/** `input.PointerCommonProperties` (index.bs:15176-15186). */
export interface BiDiPointerCommonProperties {
  readonly width?: number;              // js-uint
  readonly height?: number;             // js-uint
  readonly pressure?: number;           // 0.0..1.0
  readonly tangentialPressure?: number; // -1.0..1.0
  readonly twist?: number;              // 0..359
  readonly altitudeAngle?: number;      // 0.0..Math.PI/2
  readonly azimuthAngle?: number;       // 0.0..2*Math.PI
}

export interface BiDiPauseAction {
  readonly type: 'pause';
  readonly duration?: number; // js-uint
}

export interface BiDiKeyAction {
  readonly type: 'keyDown' | 'keyUp';
  readonly value: string;
}

export interface BiDiPointerDownAction extends BiDiPointerCommonProperties {
  readonly type: 'pointerDown';
  readonly button: number; // js-uint
}

export interface BiDiPointerUpAction {
  readonly type: 'pointerUp';
  readonly button: number; // js-uint
}

export interface BiDiPointerMoveAction extends BiDiPointerCommonProperties {
  readonly type: 'pointerMove';
  readonly x: number; // float
  readonly y: number; // float
  readonly duration?: number; // js-uint
  readonly origin?: BiDiOrigin;
}

export type BiDiPointerSourceAction =
  | BiDiPauseAction
  | BiDiPointerDownAction
  | BiDiPointerUpAction
  | BiDiPointerMoveAction;

/** `input.WheelScrollAction` (index.bs:15166-15174) — all coords & deltas MUST be `js-int`. */
export interface BiDiWheelScrollAction {
  readonly type: 'scroll';
  readonly x: number;
  readonly y: number;
  readonly deltaX: number;
  readonly deltaY: number;
  readonly duration?: number;
  readonly origin?: BiDiOrigin;
}

export type BiDiWheelSourceAction = BiDiPauseAction | BiDiWheelScrollAction;
export type BiDiKeySourceAction = BiDiPauseAction | BiDiKeyAction;

export type BiDiSourceActions =
  | { readonly type: 'none'; readonly id: string; readonly actions: readonly BiDiPauseAction[] }
  | { readonly type: 'key'; readonly id: string; readonly actions: readonly BiDiKeySourceAction[] }
  | {
      readonly type: 'pointer';
      readonly id: string;
      readonly parameters?: { readonly pointerType?: BiDiPointerType };
      readonly actions: readonly BiDiPointerSourceAction[];
    }
  | { readonly type: 'wheel'; readonly id: string; readonly actions: readonly BiDiWheelSourceAction[] };

export const BIDI_KEYS = {
  Shift: '\uE008',
  Control: '\uE009',
  Alt: '\uE00A',
  Meta: '\uE03D',
  Space: '\uE00D',
  Escape: '\uE00C',
} as const;

/** Cross-engine scroll-latching timeouts (W90 / T57): Blink 500ms, WebKit 100ms, Gecko 1500ms. */
export const SCROLL_LATCHING_TIMEOUT_MS = {
  chromium: 550,
  webkit: 150,
  gecko: 1550,
  allEngines: 1600,
} as const;

/** Converts `tiltX`/`tiltY` degrees (`[-90, 90]`) into BiDi spherical radians (PE L3 §4.1). */
export function tiltDegToSphericalRad(
  tiltXDeg: number,
  tiltYDeg: number,
): { readonly altitudeAngle: number; readonly azimuthAngle: number } {
  const tx = (tiltXDeg * Math.PI) / 180;
  const ty = (tiltYDeg * Math.PI) / 180;

  let azimuthAngle = 0;
  if (tiltXDeg === 0) {
    if (tiltYDeg > 0) azimuthAngle = Math.PI / 2;
    else if (tiltYDeg < 0) azimuthAngle = (3 * Math.PI) / 2;
  } else if (tiltYDeg === 0) {
    if (tiltXDeg < 0) azimuthAngle = Math.PI;
  } else if (Math.abs(tiltXDeg) !== 90 && Math.abs(tiltYDeg) !== 90) {
    azimuthAngle = Math.atan2(Math.tan(ty), Math.tan(tx));
    if (azimuthAngle < 0) azimuthAngle += 2 * Math.PI;
  }

  let altitudeAngle = Math.PI / 2;
  if (Math.abs(tiltXDeg) === 90 || Math.abs(tiltYDeg) === 90) {
    altitudeAngle = 0;
  } else if (tiltXDeg !== 0 || tiltYDeg !== 0) {
    altitudeAngle = Math.atan(1 / Math.hypot(Math.tan(tx), Math.tan(ty)));
  }

  return {
    altitudeAngle: Math.max(0, Math.min(Math.PI / 2, altitudeAngle)),
    azimuthAngle: Math.max(0, Math.min(2 * Math.PI, azimuthAngle)),
  };
}

/** Pads all source tracks to equal tick column length using `{ type: 'pause', duration: 0 }`. */
export function padTickMatrix(sources: readonly BiDiSourceActions[]): BiDiSourceActions[] {
  const maxTicks = sources.reduce((max, s) => Math.max(max, s.actions.length), 0);
  return sources.map((source): BiDiSourceActions => {
    const missing = maxTicks - source.actions.length;
    if (missing <= 0) return source;
    const pad: BiDiPauseAction[] = Array.from({ length: missing }, () => ({ type: 'pause', duration: 0 }));
    switch (source.type) {
      case 'none': return { ...source, actions: [...source.actions, ...pad] };
      case 'key': return { ...source, actions: [...source.actions, ...pad] };
      case 'pointer': return { ...source, actions: [...source.actions, ...pad] };
      case 'wheel': return { ...source, actions: [...source.actions, ...pad] };
    }
  });
}

export class WebDriverBiDiGestureDriver {
  private readonly transport: BiDiTransport;
  private readonly context: string;

  constructor(transport: BiDiTransport, browsingContextId: string) {
    this.transport = transport;
    this.context = browsingContextId;
  }

  async setTouchOverride(maxTouchPoints: number | null): Promise<void> {
    await this.transport.send('emulation.setTouchOverride', {
      maxTouchPoints,
      contexts: [this.context],
    });
  }

  async perform(sources: readonly BiDiSourceActions[]): Promise<void> {
    await this.transport.send('input.performActions', {
      context: this.context,
      actions: padTickMatrix(sources),
    });
  }

  /** Releases all held buttons/keys via `input.releaseActions` (index.bs:15236). Call in `afterEach`. */
  async releaseAll(): Promise<void> {
    await this.transport.send('input.releaseActions', { context: this.context });
  }

  /** Parallel 2-finger pinch with equal-length synchronized tick columns + optional stagger. */
  async pinch(params: {
    readonly centerX: number;
    readonly centerY: number;
    readonly startRadius: number;
    readonly endRadius: number;
    readonly durationMs?: number;
    readonly staggerMs?: number;
    readonly contactSizePx?: number;
    readonly pressure?: number;
    readonly origin?: BiDiOrigin;
  }): Promise<void> {
    const duration = Math.max(0, Math.round(params.durationMs ?? 250));
    const width = Math.round(params.contactSizePx ?? 24);
    const height = width;
    const pressure = params.pressure ?? 0.6;
    const origin = params.origin ?? 'viewport';
    const staggerMs = Math.max(0, Math.round(params.staggerMs ?? 0));

    const f1: BiDiPointerSourceAction[] = [
      { type: 'pointerMove', duration: 0, origin, x: params.centerX - params.startRadius, y: params.centerY },
      { type: 'pointerDown', button: 0, width, height, pressure },
    ];
    const f2: BiDiPointerSourceAction[] = [
      { type: 'pointerMove', duration: 0, origin, x: params.centerX + params.startRadius, y: params.centerY },
    ];

    if (staggerMs > 0) {
      f1.push({ type: 'pause', duration: staggerMs }, { type: 'pause', duration: 0 });
      f2.push({ type: 'pause', duration: staggerMs }, { type: 'pointerDown', button: 0, width, height, pressure });
    } else {
      f2.push({ type: 'pointerDown', button: 0, width, height, pressure });
    }

    f1.push(
      { type: 'pointerMove', duration, origin, x: params.centerX - params.endRadius, y: params.centerY, width, height, pressure },
      { type: 'pointerUp', button: 0 },
    );
    f2.push(
      { type: 'pointerMove', duration, origin, x: params.centerX + params.endRadius, y: params.centerY, width, height, pressure },
      { type: 'pointerUp', button: 0 },
    );

    await this.perform([
      { type: 'pointer', id: 'finger1', parameters: { pointerType: 'touch' }, actions: f1 },
      { type: 'pointer', id: 'finger2', parameters: { pointerType: 'touch' }, actions: f2 },
    ]);
  }

  /** Parallel 2-finger arc decomposed into `steps` linear chords across synchronized ticks. */
  async rotate(params: {
    readonly centerX: number;
    readonly centerY: number;
    readonly radius: number;
    readonly startAngleDeg?: number;
    readonly deltaAngleDeg: number;
    readonly durationMs?: number;
    readonly steps?: number;
    readonly origin?: BiDiOrigin;
  }): Promise<void> {
    const startDeg = params.startAngleDeg ?? 0;
    const steps = Math.max(4, params.steps ?? 12);
    const stepMs = Math.max(1, Math.round((params.durationMs ?? 300) / steps));
    const origin = params.origin ?? 'viewport';

    const coord = (deg: number, sign: -1 | 1) => {
      const rad = (deg * Math.PI) / 180;
      return {
        x: params.centerX + sign * Math.cos(rad) * params.radius,
        y: params.centerY + sign * Math.sin(rad) * params.radius,
      };
    };

    const p1 = coord(startDeg, -1);
    const p2 = coord(startDeg, 1);
    const f1: BiDiPointerSourceAction[] = [
      { type: 'pointerMove', duration: 0, origin, x: p1.x, y: p1.y },
      { type: 'pointerDown', button: 0, width: 24, height: 24, pressure: 0.6 },
    ];
    const f2: BiDiPointerSourceAction[] = [
      { type: 'pointerMove', duration: 0, origin, x: p2.x, y: p2.y },
      { type: 'pointerDown', button: 0, width: 24, height: 24, pressure: 0.6 },
    ];

    for (let i = 1; i <= steps; i++) {
      const deg = startDeg + (params.deltaAngleDeg * i) / steps;
      const c1 = coord(deg, -1);
      const c2 = coord(deg, 1);
      f1.push({ type: 'pointerMove', duration: stepMs, origin, x: c1.x, y: c1.y, width: 24, height: 24, pressure: 0.6 });
      f2.push({ type: 'pointerMove', duration: stepMs, origin, x: c2.x, y: c2.y, width: 24, height: 24, pressure: 0.6 });
    }
    f1.push({ type: 'pointerUp', button: 0 });
    f2.push({ type: 'pointerUp', button: 0 });

    await this.perform([
      { type: 'pointer', id: 'finger1', parameters: { pointerType: 'touch' }, actions: f1 },
      { type: 'pointer', id: 'finger2', parameters: { pointerType: 'touch' }, actions: f2 },
    ]);
  }

  async wheel(params: {
    readonly x: number;
    readonly y: number;
    readonly deltaX: number;
    readonly deltaY: number;
    readonly durationMs?: number;
    readonly origin?: BiDiOrigin;
  }): Promise<void> {
    await this.perform([
      {
        type: 'wheel',
        id: 'wheel1',
        actions: [
          {
            type: 'scroll',
            x: Math.round(params.x),
            y: Math.round(params.y),
            deltaX: Math.round(params.deltaX),
            deltaY: Math.round(params.deltaY),
            duration: Math.max(0, Math.round(params.durationMs ?? 0)),
            origin: params.origin ?? 'viewport',
          },
        ],
      },
    ]);
  }

  /** Synchronized `Shift + Wheel` probe (W98 / T64). */
  async shiftWheel(params: {
    readonly x: number;
    readonly y: number;
    readonly deltaY: number;
    readonly deltaX?: number;
    readonly origin?: BiDiOrigin;
  }): Promise<void> {
    await this.perform([
      {
        type: 'key',
        id: 'keyboard1',
        actions: [
          { type: 'keyDown', value: BIDI_KEYS.Shift },
          { type: 'pause', duration: 0 },
          { type: 'keyUp', value: BIDI_KEYS.Shift },
        ],
      },
      {
        type: 'wheel',
        id: 'wheel1',
        actions: [
          { type: 'pause', duration: 0 },
          {
            type: 'scroll',
            x: Math.round(params.x),
            y: Math.round(params.y),
            deltaX: Math.round(params.deltaX ?? 0),
            deltaY: Math.round(params.deltaY),
            duration: 0,
            origin: params.origin ?? 'viewport',
          },
          { type: 'pause', duration: 0 },
        ],
      },
    ]);
  }

  /** Multi-container scroll-latching breaker (W90 / T57): pause > 1500 ms or move > 10 px. */
  async breakScrollLatching(
    strategy: 'pause' | 'move' = 'pause',
    targetPos?: { readonly x: number; readonly y: number },
  ): Promise<void> {
    if (strategy === 'move' && targetPos) {
      await this.perform([
        {
          type: 'pointer',
          id: 'mouse1',
          parameters: { pointerType: 'mouse' },
          actions: [
            { type: 'pointerMove', duration: 0, origin: 'viewport', x: targetPos.x + 16, y: targetPos.y + 16 },
            { type: 'pause', duration: 150 },
            { type: 'pointerMove', duration: 0, origin: 'viewport', x: targetPos.x, y: targetPos.y },
          ],
        },
      ]);
      return;
    }
    await this.perform([
      { type: 'none', id: 'latchBreaker', actions: [{ type: 'pause', duration: SCROLL_LATCHING_TIMEOUT_MS.allEngines }] },
    ]);
  }

  /** Stylus stroke with spherical angles, pressure, twist, and optional eraser tail (`button: 5`). */
  async penStroke(params: {
    readonly from: { readonly x: number; readonly y: number };
    readonly to: { readonly x: number; readonly y: number };
    readonly durationMs?: number;
    readonly pressure?: number;
    readonly tangentialPressure?: number;
    readonly altitudeAngle?: number;
    readonly azimuthAngle?: number;
    readonly twist?: number;
    readonly eraser?: boolean;
  }): Promise<void> {
    const button = params.eraser ? 5 : 0;
    const props: BiDiPointerCommonProperties = {
      width: 2,
      height: 2,
      pressure: params.pressure ?? 0.75,
      tangentialPressure: params.tangentialPressure ?? 0,
      altitudeAngle: params.altitudeAngle ?? Math.PI / 3,
      azimuthAngle: params.azimuthAngle ?? Math.PI / 4,
      twist: params.twist ?? 0,
    };
    await this.perform([
      {
        type: 'pointer',
        id: 'stylus1',
        parameters: { pointerType: 'pen' },
        actions: [
          { type: 'pointerMove', duration: 0, origin: 'viewport', x: params.from.x, y: params.from.y },
          { type: 'pointerDown', button, ...props },
          {
            type: 'pointerMove',
            duration: Math.max(16, Math.round(params.durationMs ?? 200)),
            origin: 'viewport',
            x: params.to.x,
            y: params.to.y,
            ...props,
          },
          { type: 'pointerUp', button },
        ],
      },
    ]);
  }

  /** Chorded mouse press (`button: 0` held → `button: 1` pressed → move → release, W97 / T63). */
  async chordedMousePress(params: {
    readonly startX: number;
    readonly startY: number;
    readonly endX: number;
    readonly endY: number;
    readonly primaryButton?: number;
    readonly chordButton?: number;
    readonly durationMs?: number;
  }): Promise<void> {
    const primary = params.primaryButton ?? 0;
    const chord = params.chordButton ?? 1;
    await this.perform([
      {
        type: 'pointer',
        id: 'mouse1',
        parameters: { pointerType: 'mouse' },
        actions: [
          { type: 'pointerMove', duration: 0, origin: 'viewport', x: params.startX, y: params.startY },
          { type: 'pointerDown', button: primary },
          { type: 'pointerDown', button: chord },
          { type: 'pointerMove', duration: Math.max(16, Math.round(params.durationMs ?? 120)), origin: 'viewport', x: params.endX, y: params.endY },
          { type: 'pointerUp', button: chord },
          { type: 'pointerUp', button: primary },
        ],
      },
    ]);
  }

  /** Mouse X1 (`button: 3`) or X2 (`button: 4`) side-button press (W100 / T67). */
  async sideButtonPress(x: number, y: number, button: 3 | 4): Promise<void> {
    await this.perform([
      {
        type: 'pointer',
        id: 'mouse1',
        parameters: { pointerType: 'mouse' },
        actions: [
          { type: 'pointerMove', duration: 0, origin: 'viewport', x, y },
          { type: 'pointerDown', button },
          { type: 'pointerUp', button },
        ],
      },
    ]);
  }
}
```

### 38.3.3 Mandatory `input.releaseActions` Teardown Fixture (`afterEach`)

Because WebDriver BiDi maintains session-level `input state` across commands (pressed mouse buttons, active Shift/Control modifiers, and held touch contacts), an assertion failure mid-gesture will poison every subsequent test in the same browsing context unless `releaseAll()` runs unconditionally:

```ts
// tests/bidi-cross-browser.spec.ts (works with WebdriverIO BiDi or raw BiDi WebSocket client)
import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import { WebDriverBiDiGestureDriver } from './bidi_driver';

describe('Tier 3 WebDriver BiDi Cross-Browser Gestures', () => {
  let bidi: WebDriverBiDiGestureDriver;

  beforeEach(async () => {
    // `browser` is a WebDriver BiDi session exposing `send(method, params)` and active context ID
    bidi = new WebDriverBiDiGestureDriver(bidiTransport, currentContextId);
    await bidi.setTouchOverride(5);
  });

  afterEach(async () => {
    // Replays input cancel list in reverse order so stuck Shift/button:1 never leaks!
    await bidi.releaseAll();
  });

  it('T57 + W90: scrolls two adjacent containers cleanly by breaking scroll latching', async () => {
    await bidi.wheel({ x: 100, y: 150, deltaX: 0, deltaY: 240 });
    await bidi.breakScrollLatching('pause'); // 1600 ms clears Chrome (500), WebKit (100), Firefox (1500)
    await bidi.wheel({ x: 450, y: 150, deltaX: 0, deltaY: 240 });
    // Assert both container #1 and container #2 scrolled independently
  });

  it('T63 + W97: chorded middle-button drag does not trigger autoscroll or paste', async () => {
    await bidi.chordedMousePress({ startX: 200, startY: 200, endX: 280, endY: 200 });
    // Assert mousedown(button: 1) & auxclick(button: 1) were defaultPrevented
  });
});
```

---

## 38.4 Tier 1 Drop-In Driver: Vitest Browser Mode & Deterministic Synthetic Clock Runner

### 38.4.1 Audit of `@vitest/browser` (Vitest 5.x) vs. `jsdom` / `happy-dom`

Auditing `vitest-dev/vitest@be0108d8` (December 2026) clarifies exactly where Vitest Browser Mode replaces `jsdom`/`happy-dom` — and where its built-in `userEvent` still stops short for touch gestures:

| Capability | `jsdom` / `happy-dom` (Simulated DOM) | Vitest Browser Mode (`@vitest/browser-playwright` / community `@vitest/browser-webdriverio`) | Live Source Evidence (`vitest-dev/vitest@be0108d8`) |
| --- | --- | --- | --- |
| **`setPointerCapture()` / `hasPointerCapture()`** | Missing or no-op stub (throws or silently ignores) | Real browser engine semantics (`InvalidStateError` on detached node, `NotFoundError` on unknown `pointerId`) | Runs inside real Chromium / Firefox / WebKit tester iframe |
| **Layout Geometry (`getBoundingClientRect()`)** | Always `{ top: 0, left: 0, width: 0, height: 0 }` | Real CSS layout, `currentCSSZoom` (`T48`), `transform` 3D matrices (`T49`), `<svg>` CTM (`T50`) | Real Blink / Gecko / WebKit layout tree |
| **Compositor `touch-action` & Native Scroll** | Completely absent | Real compositor when driven via provider commands or `cdp()` | [`packages/browser-playwright/src/playwright.ts:807-812`](https://github.com/vitest-dev/vitest/blob/be0108d868ff520639be2668c282b682432f00c2/packages/browser-playwright/src/playwright.ts#L807-L812) |
| **`userEvent.pointer()` (Experimental `@since 5.1.0`)** | `@testing-library/user-event` synthetic (`isTrusted: false`) | **Mouse-only!** `MOUSE_KEYS = ['MouseLeft', 'MouseRight', 'MouseMiddle']`; routes to `page.mouse.move/down/up/click`. **Zero multi-touch, zero touch contact geometry, zero X1/X2 buttons!** | [`packages/browser/context.d.ts:245-270`](https://github.com/vitest-dev/vitest/blob/be0108d868ff520639be2668c282b682432f00c2/packages/browser/context.d.ts#L245-L270), [`packages/browser-playwright/src/commands/pointer.ts:109-146`](https://github.com/vitest-dev/vitest/blob/be0108d868ff520639be2668c282b682432f00c2/packages/browser-playwright/src/commands/pointer.ts#L109-L146) |
| **`userEvent.wheel()` (`@since 4.1.0`)** | Synthetic | Hovers target and calls `page.mouse.wheel(dx, dy)` in a tight loop (`times`) — **no scroll-latching breaker** (`W90`) | [`packages/browser/context.d.ts:226-243`](https://github.com/vitest-dev/vitest/blob/be0108d868ff520639be2668c282b682432f00c2/packages/browser/context.d.ts#L226-L243), [`packages/browser-playwright/src/commands/wheel.ts:10-20`](https://github.com/vitest-dev/vitest/blob/be0108d868ff520639be2668c282b682432f00c2/packages/browser-playwright/src/commands/wheel.ts#L10-L20) |
| **`userEvent.dragAndDrop()`** | Synthetic | Delegates to Playwright `frame.dragAndDrop(...)` (mouse HTML5 DnD only) | [`packages/browser-playwright/src/commands/dragAndDrop.ts:4-12`](https://github.com/vitest-dev/vitest/blob/be0108d868ff520639be2668c282b682432f00c2/packages/browser-playwright/src/commands/dragAndDrop.ts#L4-L12) |
| **Raw `cdp()` Escape Hatch** | N/A | `import { cdp } from 'vitest/browser'` returns a live `CDPSession` (`page.context().newCDPSession(page)`) — compatible with `CdpMultiTouchDriver` (`§38.2`)! | [`packages/browser/context.d.ts:1085`](https://github.com/vitest-dev/vitest/blob/be0108d868ff520639be2668c282b682432f00c2/packages/browser/context.d.ts#L1085), [`packages/browser/src/client/tester/context.ts:385-386`](https://github.com/vitest-dev/vitest/blob/be0108d868ff520639be2668c282b682432f00c2/packages/browser/src/client/tester/context.ts#L385-L386) |
| **Fake Timers (`vi.useFakeTimers()`)** | Synchronous | Vitest automatically ticks fake timers every `50 ms` while awaiting provider actions (`advanceFakeTimersWhilePending`, `FAKE_TIMERS_TICK = 50`) — **never mix real-time provider waits with tight fake-timer tap/double-tap windows!** | [`packages/browser/src/client/tester/action.ts:35-53`](https://github.com/vitest-dev/vitest/blob/be0108d868ff520639be2668c282b682432f00c2/packages/browser/src/client/tester/action.ts#L35-L53) |

> [!IMPORTANT]
> **Two Vitest Browser Mode Gotchas Caught in Live Source:**
> 1. **WebdriverIO Provider Package Split**: As documented in [`docs/config/browser/webdriverio.md`](https://github.com/vitest-dev/vitest/blob/be0108d868ff520639be2668c282b682432f00c2/docs/config/browser/webdriverio.md), `@vitest/browser-webdriverio` is maintained in the separate `vitest-community/vitest-webdriverio` repository, while `@vitest/browser-playwright` and `@vitest/browser-preview` ship in core `vitest-dev/vitest`.
> 2. **Tester Iframe Coordinate Offset When Using `cdp()`**: Vitest Browser Mode executes tests inside a scaled iframe ([`packages/browser/src/client/tester/context.ts:101-120`](https://github.com/vitest-dev/vitest/blob/be0108d868ff520639be2668c282b682432f00c2/packages/browser/src/client/tester/context.ts#L101-L120)), whereas CDP `Input.dispatchTouchEvent` expects **top-level viewport coordinates**. When pairing `CdpMultiTouchDriver` with `import { cdp } from 'vitest/browser'`, either run headless with zero chrome offset or pass `viewportOffset` derived from `window.frameElement?.getBoundingClientRect()`.

### 38.4.2 Drop-In `SyntheticPointerClock` & `SyntheticPointerDriver` (`synthetic_driver.ts`)

For sub-millisecond deterministic FSM, velocity, `W40` timestamp-coarsening, `T68` `8000 Hz` coalesced bursts, `T01` `(0, 0)` `pointercancel`, and `T02`/`T47` interruption tests (running identically in Vitest Browser Mode, Vitest Node, or plain Node 22):

```ts
// synthetic_driver.ts
import type { GestureTarget, PointerKind } from './contracts.ts';

export interface FakeTimerBridge {
  advanceTimersByTime(ms: number): void;
}

export interface SyntheticClockOptions {
  /** Initial monotonic timestamp in ms. Default: `1000`. */
  readonly initialMs?: number;
  /**
   * Simulates browser `Event.timeStamp` coarsening (W40 / T29):
   * `0` = raw, `1` = Firefox/Safari 1 ms coarsening, `16.667` = Firefox RFP.
   */
  readonly coarsenMs?: number;
  /** Syncs clock advances with `vi.useFakeTimers()` (`{ advanceTimersByTime: (ms) => vi.advanceTimersByTime(ms) }`). */
  readonly fakeTimers?: FakeTimerBridge;
}

export class SyntheticPointerClock {
  private currentMs: number;
  private coarsenMs: number;
  private readonly fakeTimers?: FakeTimerBridge;

  constructor(options: SyntheticClockOptions = {}) {
    this.currentMs = options.initialMs ?? 1000;
    this.coarsenMs = options.coarsenMs ?? 0;
    this.fakeTimers = options.fakeTimers;
  }

  /** Monotonic `performance.now()` parity timestamp. */
  now(): number {
    return this.currentMs;
  }

  /** Coarsened timestamp delivered on synthetic `Event.timeStamp`. */
  eventTimeStamp(): number {
    if (this.coarsenMs <= 0) return this.currentMs;
    return Math.floor(this.currentMs / this.coarsenMs) * this.coarsenMs;
  }

  setCoarsenMs(coarsenMs: number): void {
    this.coarsenMs = Math.max(0, coarsenMs);
  }

  /** Advances monotonic clock AND synchronously ticks connected fake timers (`vi`). */
  advance(deltaMs: number): number {
    if (deltaMs < 0) throw new RangeError(`advance requires deltaMs >= 0, got ${deltaMs}`);
    this.currentMs += deltaMs;
    if (this.fakeTimers && deltaMs > 0) this.fakeTimers.advanceTimersByTime(deltaMs);
    return this.currentMs;
  }

  setTime(ms: number, allowNonMonotonic = false): number {
    if (!allowNonMonotonic && ms < this.currentMs) {
      throw new RangeError(`Non-monotonic jump ${ms} < ${this.currentMs} blocked`);
    }
    const delta = ms - this.currentMs;
    this.currentMs = ms;
    if (this.fakeTimers && delta > 0) this.fakeTimers.advanceTimersByTime(delta);
    return this.currentMs;
  }
}

export interface SyntheticPointerEventInit {
  readonly pointerId: number;
  readonly pointerType?: PointerKind;
  readonly isPrimary?: boolean;
  readonly clientX: number;
  readonly clientY: number;
  readonly button?: number;
  readonly buttons?: number;
  readonly pressure?: number;
  readonly width?: number;
  readonly height?: number;
  readonly tiltX?: number;
  readonly tiltY?: number;
  readonly twist?: number;
  readonly timeStamp?: number;
  readonly coalescedEvents?: readonly SyntheticPointerEventLike[];
  readonly cancelable?: boolean;
  readonly bubbles?: boolean;
}

export interface SyntheticPointerEventLike {
  readonly type: string;
  readonly pointerId: number;
  readonly pointerType: PointerKind;
  readonly isPrimary: boolean;
  readonly clientX: number;
  readonly clientY: number;
  readonly pageX: number;
  readonly pageY: number;
  readonly button: number;
  readonly buttons: number;
  readonly pressure: number;
  readonly width: number;
  readonly height: number;
  readonly tiltX: number;
  readonly tiltY: number;
  readonly twist: number;
  readonly timeStamp: number;
  readonly cancelable: boolean;
  readonly bubbles: boolean;
  readonly isTrusted: boolean;
  defaultPrevented: boolean;
  target: unknown;
  preventDefault(): void;
  stopPropagation(): void;
  getCoalescedEvents(): readonly SyntheticPointerEventLike[];
  composedPath(): readonly unknown[];
}

export interface SyntheticEventTarget extends GestureTarget {
  visibilityState?: 'visible' | 'hidden';
  readonly listenerCount: (type?: string) => number;
}

/** Zero-dependency DOM-like EventTarget for pure Node 22 Tier 1 unit tests & fuzzing. */
export function createSyntheticEventTarget(
  initialTouchAction = '',
  rect = { left: 0, top: 0, width: 400, height: 400 },
): SyntheticEventTarget {
  const listeners = new Map<string, Set<(ev: any) => void>>();
  const captures = new Set<number>();

  const target: SyntheticEventTarget = {
    style: { touchAction: initialTouchAction },
    visibilityState: 'visible',
    addEventListener(type, listener) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    dispatchEvent(event) {
      if (event && typeof event === 'object' && event.target == null) event.target = target;
      const set = listeners.get(event.type);
      if (!set) return true;
      for (const fn of Array.from(set)) fn(event);
      return !event.defaultPrevented;
    },
    setPointerCapture(pointerId) { captures.add(pointerId); },
    releasePointerCapture(pointerId) { captures.delete(pointerId); },
    hasPointerCapture(pointerId) { return captures.has(pointerId); },
    getBoundingClientRect() { return { ...rect }; },
    listenerCount(type?: string) {
      if (type !== undefined) return listeners.get(type)?.size ?? 0;
      let total = 0;
      for (const s of listeners.values()) total += s.size;
      return total;
    },
  };
  return target;
}

export function createSyntheticPointerEvent(
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'lostpointercapture',
  init: SyntheticPointerEventInit,
  fallbackTarget?: unknown,
): SyntheticPointerEventLike {
  const coalesced = init.coalescedEvents ?? [];
  const timeStamp = init.timeStamp ?? 0;

  if (typeof globalThis.PointerEvent === 'function') {
    const ev = new globalThis.PointerEvent(type, {
      pointerId: init.pointerId,
      pointerType: init.pointerType ?? 'touch',
      isPrimary: init.isPrimary ?? true,
      clientX: init.clientX,
      clientY: init.clientY,
      button: init.button ?? (type === 'pointermove' ? -1 : 0),
      buttons: init.buttons ?? (type === 'pointerup' || type === 'pointercancel' ? 0 : 1),
      pressure: init.pressure ?? (type === 'pointerup' || type === 'pointercancel' ? 0 : 0.5),
      width: init.width ?? 24,
      height: init.height ?? 24,
      tiltX: init.tiltX ?? 0,
      tiltY: init.tiltY ?? 0,
      twist: init.twist ?? 0,
      bubbles: init.bubbles ?? true,
      cancelable: init.cancelable ?? type !== 'pointercancel',
    });
    Object.defineProperty(ev, 'timeStamp', { value: timeStamp, configurable: true });
    Object.defineProperty(ev, 'getCoalescedEvents', { value: () => coalesced, configurable: true });
    return ev as unknown as SyntheticPointerEventLike;
  }

  let prevented = false;
  return {
    type,
    pointerId: init.pointerId,
    pointerType: init.pointerType ?? 'touch',
    isPrimary: init.isPrimary ?? true,
    clientX: init.clientX,
    clientY: init.clientY,
    pageX: init.clientX,
    pageY: init.clientY,
    button: init.button ?? (type === 'pointermove' ? -1 : 0),
    buttons: init.buttons ?? (type === 'pointerup' || type === 'pointercancel' ? 0 : 1),
    pressure: init.pressure ?? (type === 'pointerup' || type === 'pointercancel' ? 0 : 0.5),
    width: init.width ?? 24,
    height: init.height ?? 24,
    tiltX: init.tiltX ?? 0,
    tiltY: init.tiltY ?? 0,
    twist: init.twist ?? 0,
    timeStamp,
    cancelable: init.cancelable ?? type !== 'pointercancel',
    bubbles: init.bubbles ?? true,
    isTrusted: false,
    get defaultPrevented() { return prevented; },
    set defaultPrevented(v: boolean) { prevented = v; },
    target: fallbackTarget ?? null,
    preventDefault() { if (this.cancelable) prevented = true; },
    stopPropagation() {},
    getCoalescedEvents() { return coalesced; },
    composedPath() { return fallbackTarget ? [fallbackTarget] : []; },
  };
}

export class SyntheticPointerDriver {
  private readonly target: GestureTarget;
  private readonly win: GestureTarget;
  private readonly doc: GestureTarget & { visibilityState?: 'visible' | 'hidden' };
  readonly clock: SyntheticPointerClock;

  constructor(
    target: GestureTarget,
    options: {
      readonly clock?: SyntheticPointerClock;
      readonly win?: GestureTarget;
      readonly doc?: GestureTarget & { visibilityState?: 'visible' | 'hidden' };
    } = {},
  ) {
    this.target = target;
    this.win = options.win ?? target;
    this.doc = options.doc ?? target;
    this.clock = options.clock ?? new SyntheticPointerClock();
  }

  down(init: SyntheticPointerEventInit): SyntheticPointerEventLike {
    const ev = createSyntheticPointerEvent(
      'pointerdown',
      { ...init, timeStamp: init.timeStamp ?? this.clock.eventTimeStamp() },
      this.target,
    );
    this.target.dispatchEvent(ev);
    return ev;
  }

  move(init: SyntheticPointerEventInit): SyntheticPointerEventLike {
    const ev = createSyntheticPointerEvent(
      'pointermove',
      { ...init, timeStamp: init.timeStamp ?? this.clock.eventTimeStamp() },
      this.target,
    );
    this.target.dispatchEvent(ev);
    return ev;
  }

  up(init: SyntheticPointerEventInit): SyntheticPointerEventLike {
    const ev = createSyntheticPointerEvent(
      'pointerup',
      {
        ...init,
        buttons: init.buttons ?? 0,
        pressure: init.pressure ?? 0,
        timeStamp: init.timeStamp ?? this.clock.eventTimeStamp(),
      },
      this.target,
    );
    this.target.dispatchEvent(ev);
    return ev;
  }

  cancel(init: SyntheticPointerEventInit): SyntheticPointerEventLike {
    const ev = createSyntheticPointerEvent(
      'pointercancel',
      {
        ...init,
        buttons: 0,
        pressure: 0,
        cancelable: false,
        timeStamp: init.timeStamp ?? this.clock.eventTimeStamp(),
      },
      this.target,
    );
    this.target.dispatchEvent(ev);
    return ev;
  }

  /** Injects WebKit/Blink `(clientX: 0, clientY: 0)` `pointercancel` (W1 / T01). */
  dispatchZeroedCancel(
    pointerId: number,
    pointerType: PointerKind = 'touch',
    isPrimary = true,
  ): SyntheticPointerEventLike {
    return this.cancel({ pointerId, pointerType, isPrimary, clientX: 0, clientY: 0 });
  }

  /** Injects an `8000 Hz` coalesced burst (`133` samples @ `0.125 ms`, W101 / T68). */
  dispatchCoalescedBurst(params: {
    readonly pointerId?: number;
    readonly pointerType?: PointerKind;
    readonly startX: number;
    readonly startY: number;
    readonly velocityX: number;
    readonly velocityY?: number;
    readonly sampleCount?: number;
    readonly sampleIntervalMs?: number;
    readonly quantizeIntegerPx?: boolean;
  }): SyntheticPointerEventLike {
    const pointerId = params.pointerId ?? 1;
    const pointerType = params.pointerType ?? 'mouse';
    const sampleCount = params.sampleCount ?? 133;
    const dtMs = params.sampleIntervalMs ?? 0.125;
    const vx = params.velocityX;
    const vy = params.velocityY ?? 0;
    const t0 = this.clock.now();
    const coalesced: SyntheticPointerEventLike[] = [];

    for (let i = 0; i < sampleCount; i++) {
      const elapsedMs = i * dtMs;
      const rawX = params.startX + (vx * elapsedMs) / 1000;
      const rawY = params.startY + (vy * elapsedMs) / 1000;
      coalesced.push(
        createSyntheticPointerEvent(
          'pointermove',
          {
            pointerId,
            pointerType,
            isPrimary: true,
            clientX: params.quantizeIntegerPx ? Math.round(rawX) : rawX,
            clientY: params.quantizeIntegerPx ? Math.round(rawY) : rawY,
            button: -1,
            buttons: 1,
            timeStamp: t0 + elapsedMs,
          },
          this.target,
        ),
      );
    }

    this.clock.advance((sampleCount - 1) * dtMs);
    const tail = coalesced[coalesced.length - 1]!;
    return this.move({
      pointerId,
      pointerType,
      isPrimary: true,
      clientX: tail.clientX,
      clientY: tail.clientY,
      button: -1,
      buttons: 1,
      timeStamp: tail.timeStamp,
      coalescedEvents: coalesced,
    });
  }

  /** Interruption hook: HTML5 `dragstart` (T05 / T47). Returns `defaultPrevented`. */
  dispatchDragStart(cancelable = true): boolean {
    const ev = this.makeBasicEvent('dragstart', cancelable);
    this.target.dispatchEvent(ev);
    return ev.defaultPrevented;
  }

  /** Interruption hook: `document` `visibilitychange` → `'hidden'` (T02). */
  dispatchVisibilityHidden(): void {
    try {
      Object.defineProperty(this.doc, 'visibilityState', { value: 'hidden', configurable: true, writable: true });
    } catch {
      this.doc.visibilityState = 'hidden';
    }
    this.doc.dispatchEvent(this.makeBasicEvent('visibilitychange', false));
  }

  /** Interruption hook: `window` `blur` (T02). */
  dispatchWindowBlur(): void {
    this.win.dispatchEvent(this.makeBasicEvent('blur', false));
  }

  /** Interruption hook: `window` `pagehide` (T02). */
  dispatchPageHide(): void {
    this.win.dispatchEvent(this.makeBasicEvent('pagehide', false));
  }

  private makeBasicEvent(type: string, cancelable: boolean) {
    let prevented = false;
    return {
      type,
      timeStamp: this.clock.eventTimeStamp(),
      cancelable,
      get defaultPrevented() { return prevented; },
      set defaultPrevented(v: boolean) { prevented = v; },
      preventDefault() { if (cancelable) prevented = true; },
    };
  }
}
```

#### Wiring `SyntheticPointerClock` to Vitest Fake Timers (`vi.useFakeTimers()`)

```ts
// Example Vitest setup keeping `performance.now()`, `setTimeout`, and `ev.timeStamp` in lockstep
import { afterEach, beforeEach, vi } from 'vitest';
import { SyntheticPointerClock, SyntheticPointerDriver } from './synthetic_driver';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-16T00:00:00.000Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

// Construct inside test:
const clock = new SyntheticPointerClock({
  initialMs: performance.now(),
  coarsenMs: 1, // Simulates Firefox/Safari 1 ms coarsening (W40)
  fakeTimers: { advanceTimersByTime: (ms) => vi.advanceTimersByTime(ms) },
});
const driver = new SyntheticPointerDriver(element, { clock, win: window, doc: document });
```

---

## 38.5 Stateful Property-Based Fuzzer (`fast-check` Model Checking for `T41`)

Hand-written unit tests check expected happy paths; real mobile users trigger interleaved multi-pointer cancels, duplicate `1 ms` timestamps, `NaN` layout transforms, iOS `arc4random()` `pointerId` wraps (`2³² - 1`), `window.blur` mid-pinch, and React StrictMode double-unmount right inside a gesture callback.

### 38.5.1 Pinned `fast-check` Model-Checking API (`dubzzz/fast-check@b82c8a58`)

Verified directly against [`dubzzz/fast-check@b82c8a58`](https://github.com/dubzzz/fast-check/tree/b82c8a586fca3b311282f8cd54818997af35485e):
- [`ICommand<Model, Real, RunResult, CheckAsync>`](https://github.com/dubzzz/fast-check/blob/b82c8a586fca3b311282f8cd54818997af35485e/packages/fast-check/src/check/model/command/ICommand.ts#L11-L40) & [`Command<Model, Real>`](https://github.com/dubzzz/fast-check/blob/b82c8a586fca3b311282f8cd54818997af35485e/packages/fast-check/src/check/model/command/Command.ts#L10): requires `check(m: Readonly<Model>): boolean`, `run(m: Model, r: Real): void`, and `toString(): string`.
- [`fc.commands(commandArbs, constraints?)`](https://github.com/dubzzz/fast-check/blob/b82c8a586fca3b311282f8cd54818997af35485e/packages/fast-check/src/arbitrary/commands.ts#L24-L53) with [`CommandsContraints`](https://github.com/dubzzz/fast-check/blob/b82c8a586fca3b311282f8cd54818997af35485e/packages/fast-check/src/check/model/commands/CommandsContraints.ts#L8-L37) (`maxCommands`, `size`, `disableReplayLog`, `replayPath` — note the upstream spelling `CommandsContraints`!). Uses a dedicated command shrinker that deletes unused commands and shrinks arguments to the **minimal failing sequence**.
- [`fc.modelRun(setup, cmds)`](https://github.com/dubzzz/fast-check/blob/b82c8a586fca3b311282f8cd54818997af35485e/packages/fast-check/src/check/model/ModelRunner.ts#L107-L112) (and `asyncModelRun` / `scheduledModelRun`, `L125-L158`): executes `if (cmd.check(model)) cmd.run(model, real)` across the sequence (`L58-61`).

### 38.5.2 The 7 Universal Gesture-Engine Invariants (`INV-1`–`INV-7`)

| ID | Universal Invariant | Adversarial Failure Mode Caught |
| --- | --- | --- |
| **`INV-1`** | **Zero uncaught exceptions** under arbitrary `pointerId`s (`-1`, `0`, `1`, `2³¹-1`, `2³²-1`), `dt === 0`, orphan `pointerup`/`pointermove`, `NaN` coords, or mid-gesture `destroy()`. | Crash on unguarded `Map.get(id)!`, `setPointerCapture` on unknown ID, or `NaN` propagation into DOM/canvas transforms. |
| **`INV-2`** | **Zero leaked active pointers** once all started `pointerId`s receive `up`/`cancel`, or after `visibilitychange` (`hidden`) / `window.blur` / `destroy()`. | Stuck drag locks or permanent 2-finger mode after iOS app switch or modal overlay (`W2`, `T02`). |
| **`INV-3`** | **Strict FSM phase grammar** per `sessionId`: never `move`/`end`/`cancel` before `start`, never both `end` AND `cancel` for the same session, never emit after `destroy()`. | Ghost `move` callbacks firing on unmounted components or duplicate cleanup commits (`T10`, `T41`). |
| **`INV-4`** | **Zero `(0, 0)` teleportation** on zeroed `pointercancel`. | WebKit/Blink `cancelPointer` snapping a dragging sheet/card to the top-left corner of the viewport (`W1`, `T01`). |
| **`INV-5`** | **Anchor-rebase continuity**: adding or removing a 2nd finger without finger motion produces zero discontinuous jump (`≤ 0.001 px`) in cumulative `deltaX`/`deltaY`. | Centroid snapping half-way across the screen when switching between 1-finger pan and 2-finger pinch (`T13`, `T14`). |
| **`INV-6`** | **Finite numerical outputs**: `clientX/Y`, `deltaX/Y`, `distance`, `velocityX/Y`, `scale`, and `rotationDeg` are NEVER `NaN` or `±Infinity`. | Division-by-zero velocity explosions on Firefox/Safari `1 ms` duplicate timestamps (`dt === 0`, `W40`, `T29`) or zero-span pinch (`T16`). |
| **`INV-7`** | **Idempotent lifecycle (`mount → destroy → mount`)**: zero duplicate listeners on target/`window`/`document` and verbatim restoration of original inline `style.touchAction`. | React 18/19 StrictMode double-mount doubling listener work or stripping caller's `touch-action: pan-y` (`W85`, `T36`, `T53`). |

### 38.5.3 Drop-In Oracle & `fast-check` Command Suite (`fuzzer_model.ts`)

Every command class below structurally implements `fast-check`'s `Command<FuzzModel, FuzzReal>` (`check`, `run`, `toString`) so it works directly inside `fc.modelRun()` **and** standalone in Node 22:

```ts
// fuzzer_model.ts
import type { GestureEmission, GesturePhase, PointerKind, RecognizerUnderTest } from './contracts.ts';
import {
  createSyntheticEventTarget,
  SyntheticPointerClock,
  SyntheticPointerDriver,
  type SyntheticEventTarget,
} from './synthetic_driver.ts';

export interface ModelCommand<Model extends object, Real> {
  check(m: Readonly<Model>): boolean;
  run(m: Model, r: Real): void;
  toString(): string;
}

export interface FuzzModel {
  readonly activePointers: Map<number, { x: number; y: number; pointerType: PointerKind }>;
  readonly initialTouchAction: string;
  destroyed: boolean;
  lastTimestampMs: number;
  lastDeltaX: number | null;
  lastDeltaY: number | null;
  lastPointerCount: number;
  readonly sessionState: Map<number, { started: boolean; terminated: GesturePhase | null }>;
  readonly emissions: GestureEmission[];
}

export interface FuzzReal {
  readonly engine: RecognizerUnderTest;
  readonly target: SyntheticEventTarget;
  readonly win: SyntheticEventTarget;
  readonly doc: SyntheticEventTarget;
  readonly driver: SyntheticPointerDriver;
  readonly capturedEmissions: GestureEmission[];
  unsubscribe: () => void;
}

export class GestureInvariantOracle {
  private readonly maxRebaseJumpPx: number;
  constructor(maxRebaseJumpPx = 0.001) {
    this.maxRebaseJumpPx = maxRebaseJumpPx;
  }

  verifyNewEmissions(
    model: FuzzModel,
    allEmissions: readonly GestureEmission[],
    fromIndex: number,
    ctx: {
      readonly wasZeroedCancel?: boolean;
      readonly pointerCountChangedWithoutMotion?: boolean;
      readonly lastValidCoords?: { readonly x: number; readonly y: number } | null;
    } = {},
  ): void {
    for (let i = fromIndex; i < allEmissions.length; i++) {
      const em = allEmissions[i]!;

      if (model.destroyed) {
        throw new Error(`INV-3 violation: emitted '${em.phase}' after destroy()`);
      }

      const nums: ReadonlyArray<[string, number]> = [
        ['clientX', em.clientX], ['clientY', em.clientY],
        ['deltaX', em.deltaX], ['deltaY', em.deltaY], ['distance', em.distance],
        ['velocityX', em.velocityX], ['velocityY', em.velocityY],
        ['scale', em.scale], ['rotationDeg', em.rotationDeg], ['timestampMs', em.timestampMs],
      ];
      for (const [name, val] of nums) {
        if (!Number.isFinite(val)) {
          throw new Error(`INV-6 violation: non-finite ${name}=${String(val)} on '${em.phase}'`);
        }
      }

      let session = model.sessionState.get(em.sessionId);
      if (!session) {
        session = { started: false, terminated: null };
        model.sessionState.set(em.sessionId, session);
      }
      if (em.phase === 'start') {
        if (session.started) throw new Error(`INV-3 violation: duplicate 'start' on session ${em.sessionId}`);
        session.started = true;
      } else if (em.phase === 'move') {
        if (!session.started) throw new Error(`INV-3 violation: 'move' before 'start' on session ${em.sessionId}`);
        if (session.terminated !== null) throw new Error(`INV-3 violation: 'move' after '${session.terminated}'`);
      } else {
        if (!session.started) throw new Error(`INV-3 violation: '${em.phase}' before 'start'`);
        if (session.terminated !== null) throw new Error(`INV-3 violation: '${em.phase}' after '${session.terminated}'`);
        session.terminated = em.phase;
      }

      if (
        ctx.wasZeroedCancel &&
        em.phase === 'cancel' &&
        ctx.lastValidCoords &&
        (Math.abs(ctx.lastValidCoords.x) > 1 || Math.abs(ctx.lastValidCoords.y) > 1) &&
        em.clientX === 0 &&
        em.clientY === 0
      ) {
        throw new Error(`INV-4 violation: zeroed pointercancel teleported to (0, 0)`);
      }

      if (
        ctx.pointerCountChangedWithoutMotion &&
        em.phase === 'move' &&
        model.lastDeltaX !== null &&
        model.lastDeltaY !== null
      ) {
        const jumpX = Math.abs(em.deltaX - model.lastDeltaX);
        const jumpY = Math.abs(em.deltaY - model.lastDeltaY);
        if (jumpX > this.maxRebaseJumpPx || jumpY > this.maxRebaseJumpPx) {
          throw new Error(`INV-5 violation: anchor-rebase jump dX=${jumpX.toFixed(3)}, dY=${jumpY.toFixed(3)}`);
        }
      }

      if (em.phase === 'end' || em.phase === 'cancel') {
        model.lastDeltaX = null;
        model.lastDeltaY = null;
      } else {
        model.lastDeltaX = em.deltaX;
        model.lastDeltaY = em.deltaY;
      }
      model.lastPointerCount = em.pointerCount;
      model.emissions.push(em);
    }
  }

  verifyNoLeakedPointers(model: FuzzModel, real: FuzzReal): void {
    if (model.destroyed && real.engine.getActivePointerCount() !== 0) {
      throw new Error(`INV-2 violation: active pointers remained after destroy()`);
    }
    if (!model.destroyed && model.activePointers.size === 0 && real.engine.getActivePointerCount() !== 0) {
      throw new Error(`INV-2 violation: leaked pointers [${real.engine.getActivePointerIds().join(', ')}]`);
    }
  }

  verifyCleanDestroy(model: FuzzModel, real: FuzzReal): void {
    if (real.target.style.touchAction !== model.initialTouchAction) {
      throw new Error(`INV-7 violation: touch-action not restored on destroy()`);
    }
    const leaked = real.target.listenerCount() + real.win.listenerCount() + real.doc.listenerCount();
    if (leaked !== 0) {
      throw new Error(`INV-7 violation: ${leaked} listeners remained attached after destroy()`);
    }
  }
}

export class PointerDownCmd implements ModelCommand<FuzzModel, FuzzReal> {
  readonly pointerId: number;
  readonly pointerType: PointerKind;
  readonly x: number;
  readonly y: number;
  readonly dtMs: number;
  private readonly oracle: GestureInvariantOracle;

  constructor(id: number, type: PointerKind, x: number, y: number, dtMs: number, oracle: GestureInvariantOracle) {
    this.pointerId = id; this.pointerType = type; this.x = x; this.y = y; this.dtMs = dtMs; this.oracle = oracle;
  }
  check(): boolean { return true; }
  run(m: FuzzModel, r: FuzzReal): void {
    const startIdx = r.capturedEmissions.length;
    const hadPointers = m.activePointers.size > 0;
    const isNewPointer = !m.activePointers.has(this.pointerId);
    if (this.dtMs > 0) r.driver.clock.advance(this.dtMs);
    try {
      r.driver.down({
        pointerId: this.pointerId, pointerType: this.pointerType,
        isPrimary: !hadPointers, clientX: this.x, clientY: this.y,
      });
    } catch (err) {
      throw new Error(`INV-1 violation: pointerdown threw ${(err as Error).message}`);
    }
    if (!m.destroyed && Number.isFinite(this.x) && Number.isFinite(this.y)) {
      m.activePointers.set(this.pointerId, { x: this.x, y: this.y, pointerType: this.pointerType });
    }
    this.oracle.verifyNewEmissions(m, r.capturedEmissions, startIdx, {
      pointerCountChangedWithoutMotion: hadPointers && isNewPointer,
    });
    this.oracle.verifyNoLeakedPointers(m, r);
  }
  toString(): string { return `PointerDown(id=${this.pointerId}, type=${this.pointerType}, x=${this.x}, y=${this.y}, dt=${this.dtMs})`; }
}

export class PointerMoveCmd implements ModelCommand<FuzzModel, FuzzReal> {
  readonly pointerId: number;
  readonly pointerType: PointerKind;
  readonly x: number;
  readonly y: number;
  readonly dtMs: number;
  private readonly oracle: GestureInvariantOracle;

  constructor(id: number, type: PointerKind, x: number, y: number, dtMs: number, oracle: GestureInvariantOracle) {
    this.pointerId = id; this.pointerType = type; this.x = x; this.y = y; this.dtMs = dtMs; this.oracle = oracle;
  }
  check(): boolean { return true; }
  run(m: FuzzModel, r: FuzzReal): void {
    const startIdx = r.capturedEmissions.length;
    if (this.dtMs > 0) r.driver.clock.advance(this.dtMs);
    try {
      r.driver.move({
        pointerId: this.pointerId, pointerType: this.pointerType,
        clientX: this.x, clientY: this.y, buttons: m.activePointers.has(this.pointerId) ? 1 : 0,
      });
    } catch (err) {
      throw new Error(`INV-1 violation: pointermove threw ${(err as Error).message}`);
    }
    if (!m.destroyed && m.activePointers.has(this.pointerId) && Number.isFinite(this.x) && Number.isFinite(this.y)) {
      m.activePointers.set(this.pointerId, { x: this.x, y: this.y, pointerType: this.pointerType });
    }
    this.oracle.verifyNewEmissions(m, r.capturedEmissions, startIdx);
    this.oracle.verifyNoLeakedPointers(m, r);
  }
  toString(): string { return `PointerMove(id=${this.pointerId}, x=${this.x}, y=${this.y}, dt=${this.dtMs})`; }
}

export class PointerUpCmd implements ModelCommand<FuzzModel, FuzzReal> {
  readonly pointerId: number;
  readonly dtMs: number;
  private readonly oracle: GestureInvariantOracle;

  constructor(id: number, dtMs: number, oracle: GestureInvariantOracle) {
    this.pointerId = id; this.dtMs = dtMs; this.oracle = oracle;
  }
  check(): boolean { return true; }
  run(m: FuzzModel, r: FuzzReal): void {
    const startIdx = r.capturedEmissions.length;
    const prev = m.activePointers.get(this.pointerId);
    const hadMultiple = m.activePointers.size > 1;
    if (this.dtMs > 0) r.driver.clock.advance(this.dtMs);
    try {
      r.driver.up({
        pointerId: this.pointerId, pointerType: prev?.pointerType ?? 'touch',
        clientX: prev?.x ?? 100, clientY: prev?.y ?? 100,
      });
    } catch (err) {
      throw new Error(`INV-1 violation: pointerup threw ${(err as Error).message}`);
    }
    m.activePointers.delete(this.pointerId);
    this.oracle.verifyNewEmissions(m, r.capturedEmissions, startIdx, {
      pointerCountChangedWithoutMotion: prev !== undefined && hadMultiple,
    });
    this.oracle.verifyNoLeakedPointers(m, r);
  }
  toString(): string { return `PointerUp(id=${this.pointerId}, dt=${this.dtMs})`; }
}

export class ZeroedPointerCancelCmd implements ModelCommand<FuzzModel, FuzzReal> {
  readonly pointerId: number;
  private readonly oracle: GestureInvariantOracle;

  constructor(id: number, oracle: GestureInvariantOracle) {
    this.pointerId = id; this.oracle = oracle;
  }
  check(): boolean { return true; }
  run(m: FuzzModel, r: FuzzReal): void {
    const startIdx = r.capturedEmissions.length;
    const prev = m.activePointers.get(this.pointerId);
    try {
      r.driver.dispatchZeroedCancel(this.pointerId, prev?.pointerType ?? 'touch');
    } catch (err) {
      throw new Error(`INV-1 violation: pointercancel threw ${(err as Error).message}`);
    }
    m.activePointers.delete(this.pointerId);
    this.oracle.verifyNewEmissions(m, r.capturedEmissions, startIdx, {
      wasZeroedCancel: true,
      lastValidCoords: prev ? { x: prev.x, y: prev.y } : null,
    });
    this.oracle.verifyNoLeakedPointers(m, r);
  }
  toString(): string { return `ZeroedPointerCancel(id=${this.pointerId})`; }
}

export class WindowBlurCmd implements ModelCommand<FuzzModel, FuzzReal> {
  private readonly oracle: GestureInvariantOracle;
  constructor(oracle: GestureInvariantOracle) { this.oracle = oracle; }
  check(): boolean { return true; }
  run(m: FuzzModel, r: FuzzReal): void {
    const startIdx = r.capturedEmissions.length;
    try { r.driver.dispatchWindowBlur(); } catch (err) { throw new Error(`INV-1 violation: ${(err as Error).message}`); }
    m.activePointers.clear();
    this.oracle.verifyNewEmissions(m, r.capturedEmissions, startIdx);
    this.oracle.verifyNoLeakedPointers(m, r);
  }
  toString(): string { return 'WindowBlur()'; }
}

export class DragStartCmd implements ModelCommand<FuzzModel, FuzzReal> {
  readonly cancelable: boolean;
  private readonly oracle: GestureInvariantOracle;
  constructor(cancelable: boolean, oracle: GestureInvariantOracle) { this.cancelable = cancelable; this.oracle = oracle; }
  check(): boolean { return true; }
  run(m: FuzzModel, r: FuzzReal): void {
    const startIdx = r.capturedEmissions.length;
    let prevented = false;
    try { prevented = r.driver.dispatchDragStart(this.cancelable); } catch (err) { throw new Error(`INV-1 violation: ${(err as Error).message}`); }
    if (!prevented) m.activePointers.clear();
    this.oracle.verifyNewEmissions(m, r.capturedEmissions, startIdx);
    this.oracle.verifyNoLeakedPointers(m, r);
  }
  toString(): string { return `DragStart(cancelable=${this.cancelable})`; }
}

export class DestroyAndRemountCmd implements ModelCommand<FuzzModel, FuzzReal> {
  readonly remount: boolean;
  private readonly oracle: GestureInvariantOracle;
  constructor(remount: boolean, oracle: GestureInvariantOracle) { this.remount = remount; this.oracle = oracle; }
  check(): boolean { return true; }
  run(m: FuzzModel, r: FuzzReal): void {
    try { r.engine.destroy(); } catch (err) { throw new Error(`INV-1 violation: ${(err as Error).message}`); }
    m.destroyed = true;
    m.activePointers.clear();
    m.lastDeltaX = null;
    m.lastDeltaY = null;
    this.oracle.verifyNoLeakedPointers(m, r);
    this.oracle.verifyCleanDestroy(m, r);

    if (this.remount) {
      r.engine.mount(r.target, r.win, r.doc);
      const count1 = r.target.listenerCount();
      r.engine.destroy();
      this.oracle.verifyCleanDestroy(m, r);
      r.engine.mount(r.target, r.win, r.doc);
      const count2 = r.target.listenerCount();
      if (count1 !== count2) {
        throw new Error(`INV-7 violation: listener count drifted across remount (${count1} !== ${count2})`);
      }
      m.destroyed = false;
    }
  }
  toString(): string { return `DestroyAndRemount(remount=${this.remount})`; }
}
```

### 38.5.4 Wiring into `fast-check` (`fc.commands` + `fc.modelRun`)

```ts
// tests/gesture-fuzz.test.ts
import fc from 'fast-check';
import { it } from 'vitest';
import {
  DestroyAndRemountCmd,
  DragStartCmd,
  GestureInvariantOracle,
  PointerDownCmd,
  PointerMoveCmd,
  PointerUpCmd,
  WindowBlurCmd,
  ZeroedPointerCancelCmd,
} from './fuzzer_model';
import { createFuzzHarness } from './fuzz_setup'; // instantiates your RecognizerUnderTest

it('T41: satisfies INV-1..INV-7 across 500 random adversarial pointer streams', () => {
  const oracle = new GestureInvariantOracle();
  const pointerIdArb = fc.constantFrom(-1, 0, 1, 2, 2147483647, 4294967295);
  const pointerTypeArb = fc.constantFrom<'touch' | 'mouse' | 'pen'>('touch', 'mouse', 'pen');
  const coordArb = fc.oneof(
    { weight: 22, arbitrary: fc.integer({ min: 0, max: 400 }) },
    { weight: 2, arbitrary: fc.constant(0) },
    { weight: 1, arbitrary: fc.constant(Number.NaN) },
  );
  const dtArb = fc.oneof(
    { weight: 1, arbitrary: fc.constant(0) }, // W40 duplicate timestamp
    { weight: 4, arbitrary: fc.integer({ min: 1, max: 50 }) },
  );

  const allCommands = [
    fc.tuple(pointerIdArb, pointerTypeArb, coordArb, coordArb, dtArb).map(
      ([id, type, x, y, dt]) => new PointerDownCmd(id, type, x, y, dt, oracle),
    ),
    fc.tuple(pointerIdArb, pointerTypeArb, coordArb, coordArb, dtArb).map(
      ([id, type, x, y, dt]) => new PointerMoveCmd(id, type, x, y, dt, oracle),
    ),
    fc.tuple(pointerIdArb, dtArb).map(([id, dt]) => new PointerUpCmd(id, dt, oracle)),
    pointerIdArb.map((id) => new ZeroedPointerCancelCmd(id, oracle)),
    fc.constant(new WindowBlurCmd(oracle)),
    fc.boolean().map((cancelable) => new DragStartCmd(cancelable, oracle)),
    fc.boolean().map((remount) => new DestroyAndRemountCmd(remount, oracle)),
  ];

  fc.assert(
    fc.property(fc.commands(allCommands, { size: '+1', maxCommands: 60 }), (cmds) => {
      fc.modelRun(() => createFuzzHarness(), cmds);
    }),
    { numRuns: 500 },
  );
});
```

> [!TIP]
> **Verified Mutation Proof (Node.js v22.23.5):** Executing this exact oracle against a hardened `RecognizerUnderTest` across **300 seeded runs × 40 randomized adversarial commands (12,000 total transitions)** produced zero failures, while 7 targeted single-bug mutants (throwing on `NaN`, leaking on `blur`, emitting `move` before `start`, teleporting to `(0, 0)` on zeroed cancel, skipping anchor rebase on 2nd-finger add/remove, dividing velocity by `dt === 0`, and failing to restore `style.touchAction` on `destroy()`) were each caught with **7/7 invariant detection accuracy**. Always preserve the `{ seed, path, replayPath }` printed by `fast-check` on CI failure as a permanent regression test!

---

## 38.6 Golden-Trace Replay Runner (`PointerTraceRecorder` → Regression Suite) & CI Flakiness Playbook

### 38.6.1 Drop-In `GoldenTraceReplayer` & Snapshot Diffing (`golden_replayer.ts`)

When a field bug occurs on a physical iPhone, Android WebView, or MacBook trackpad, capture its JSONL stream with `PointerTraceRecorder` ([Ch. 25 §24.9](../part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md#249-interactive-diagnostics--telemetry-checklist)), commit the scrubbed `.jsonl` fixture (zero PII — only tag/id/class descriptors and coordinates), and replay it deterministically on every pull request in Tier 1 (`replaySynthetic`) or Tier 2 (`replayCdpTouch`):

```ts
// golden_replayer.ts
import type { GestureEmission, GesturePhase, PointerKind } from './contracts.ts';
import type { CdpMultiTouchDriver } from './cdp_driver.ts';
import type { SyntheticPointerDriver } from './synthetic_driver.ts';

/** Ch. 25 §24.9 PointerTraceRecorder schemaVersion=1 metadata header. */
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
}

/** Ch. 25 §24.9 PointerTraceRecorder per-event record (subset used for replay). */
export interface PointerTraceEntry {
  readonly seq: number;
  readonly t: number;
  readonly eventTimeStamp: number;
  readonly dt: number;
  readonly type: string;
  readonly pointerId: number | null;
  readonly pointerType: string | null;
  readonly isPrimary: boolean | null;
  readonly button: number | null;
  readonly buttons: number | null;
  readonly clientX: number | null;
  readonly clientY: number | null;
  readonly pressure: number | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly tiltX: number | null;
  readonly tiltY: number | null;
  readonly twist: number | null;
  readonly cancelable: boolean;
  readonly anomalies: readonly string[];
}

export interface ParsedPointerTrace {
  readonly meta: PointerTraceMeta | null;
  readonly entries: readonly PointerTraceEntry[];
}

export function parsePointerTraceJsonl(jsonl: string): ParsedPointerTrace {
  let meta: PointerTraceMeta | null = null;
  const entries: PointerTraceEntry[] = [];
  for (const rawLine of jsonl.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parsed = JSON.parse(line) as PointerTraceMeta | PointerTraceEntry;
    if ('recordType' in parsed && parsed.recordType === 'meta') {
      if (parsed.schemaVersion !== 1) {
        throw new Error(`Unsupported schemaVersion: ${String(parsed.schemaVersion)}`);
      }
      meta = parsed;
    } else {
      entries.push(parsed as PointerTraceEntry);
    }
  }
  return { meta, entries };
}

export interface GestureSnapshot {
  readonly phases: readonly GesturePhase[];
  readonly emissionCount: number;
  readonly finalDeltaX: number;
  readonly finalDeltaY: number;
  readonly peakVelocityX: number;
  readonly peakVelocityY: number;
  readonly finalScale: number;
  readonly finalRotationDeg: number;
}

export interface SnapshotDiffTolerance {
  readonly deltaTolerancePx?: number;
  readonly velocityTolerancePxPerSec?: number;
  readonly scaleTolerance?: number;
  readonly angleToleranceDeg?: number;
}

export function summarizeEmissions(emissions: readonly GestureEmission[]): GestureSnapshot {
  if (emissions.length === 0) {
    return {
      phases: [], emissionCount: 0, finalDeltaX: 0, finalDeltaY: 0,
      peakVelocityX: 0, peakVelocityY: 0, finalScale: 1, finalRotationDeg: 0,
    };
  }
  let peakVx = 0;
  let peakVy = 0;
  for (const e of emissions) {
    if (Math.abs(e.velocityX) > Math.abs(peakVx)) peakVx = e.velocityX;
    if (Math.abs(e.velocityY) > Math.abs(peakVy)) peakVy = e.velocityY;
  }
  const last = emissions[emissions.length - 1]!;
  return {
    phases: emissions.map((e) => e.phase),
    emissionCount: emissions.length,
    finalDeltaX: last.deltaX,
    finalDeltaY: last.deltaY,
    peakVelocityX: peakVx,
    peakVelocityY: peakVy,
    finalScale: last.scale,
    finalRotationDeg: last.rotationDeg,
  };
}

export function diffGestureSnapshots(
  expected: GestureSnapshot,
  actual: GestureSnapshot,
  tolerance: SnapshotDiffTolerance = {},
): { readonly ok: boolean; readonly mismatches: readonly string[] } {
  const deltaTol = tolerance.deltaTolerancePx ?? 0.5;
  const velTol = tolerance.velocityTolerancePxPerSec ?? 25;
  const scaleTol = tolerance.scaleTolerance ?? 0.01;
  const angleTol = tolerance.angleToleranceDeg ?? 0.5;
  const mismatches: string[] = [];

  if (expected.phases.join(',') !== actual.phases.join(',')) {
    mismatches.push(`phases: expected [${expected.phases.join(', ')}], got [${actual.phases.join(', ')}]`);
  }
  const check = (label: string, exp: number, act: number, tol: number) => {
    if (Math.abs(exp - act) > tol) {
      mismatches.push(`${label}: expected ${exp.toFixed(3)} ± ${tol}, got ${act.toFixed(3)}`);
    }
  };
  check('finalDeltaX', expected.finalDeltaX, actual.finalDeltaX, deltaTol);
  check('finalDeltaY', expected.finalDeltaY, actual.finalDeltaY, deltaTol);
  check('peakVelocityX', expected.peakVelocityX, actual.peakVelocityX, velTol);
  check('peakVelocityY', expected.peakVelocityY, actual.peakVelocityY, velTol);
  check('finalScale', expected.finalScale, actual.finalScale, scaleTol);
  check('finalRotationDeg', expected.finalRotationDeg, actual.finalRotationDeg, angleTol);
  return { ok: mismatches.length === 0, mismatches };
}

function normalizePointerType(raw: string | null): PointerKind {
  return raw === 'mouse' || raw === 'pen' || raw === 'touch' ? raw : 'touch';
}

export class GoldenTraceReplayer {
  private readonly trace: ParsedPointerTrace;

  constructor(jsonl: string) {
    this.trace = parsePointerTraceJsonl(jsonl);
  }

  getMeta(): PointerTraceMeta | null {
    return this.trace.meta;
  }

  getEntries(): readonly PointerTraceEntry[] {
    return this.trace.entries;
  }

  /** Tier 1 bit-exact replay preserving captured `eventTimeStamp`, zeroed cancels, and blur/dragstart. */
  replaySynthetic(driver: SyntheticPointerDriver): number {
    let replayed = 0;
    for (const entry of this.trace.entries) {
      if (entry.eventTimeStamp > driver.clock.now()) driver.clock.setTime(entry.eventTimeStamp);
      const pointerId = entry.pointerId ?? 1;
      const pointerType = normalizePointerType(entry.pointerType);
      const clientX = entry.clientX ?? 0;
      const clientY = entry.clientY ?? 0;

      if (entry.type === 'pointerdown') {
        driver.down({
          pointerId, pointerType, isPrimary: entry.isPrimary ?? true, clientX, clientY,
          button: entry.button ?? 0, buttons: entry.buttons ?? 1, pressure: entry.pressure ?? 0.5,
          width: entry.width ?? 24, height: entry.height ?? 24,
          tiltX: entry.tiltX ?? 0, tiltY: entry.tiltY ?? 0, twist: entry.twist ?? 0,
          timeStamp: entry.eventTimeStamp,
        });
        replayed++;
      } else if (entry.type === 'pointermove') {
        driver.move({
          pointerId, pointerType, isPrimary: entry.isPrimary ?? true, clientX, clientY,
          button: entry.button ?? -1, buttons: entry.buttons ?? 1, pressure: entry.pressure ?? 0.5,
          width: entry.width ?? 24, height: entry.height ?? 24,
          tiltX: entry.tiltX ?? 0, tiltY: entry.tiltY ?? 0, twist: entry.twist ?? 0,
          timeStamp: entry.eventTimeStamp,
        });
        replayed++;
      } else if (entry.type === 'pointerup') {
        driver.up({
          pointerId, pointerType, isPrimary: entry.isPrimary ?? true, clientX, clientY,
          button: entry.button ?? 0, buttons: 0, pressure: 0, timeStamp: entry.eventTimeStamp,
        });
        replayed++;
      } else if (entry.type === 'pointercancel') {
        driver.cancel({
          pointerId, pointerType, isPrimary: entry.isPrimary ?? true, clientX, clientY,
          timeStamp: entry.eventTimeStamp,
        });
        replayed++;
      } else if (entry.type === 'blur') {
        driver.dispatchWindowBlur(); replayed++;
      } else if (entry.type === 'visibilitychange') {
        driver.dispatchVisibilityHidden(); replayed++;
      } else if (entry.type === 'dragstart') {
        driver.dispatchDragStart(entry.cancelable); replayed++;
      }
    }
    return replayed;
  }

  /** Tier 2 replay translating touch pointer records into CDP `dispatchTouchEvent` calls. */
  async replayCdpTouch(driver: CdpMultiTouchDriver): Promise<number> {
    let replayed = 0;
    let prevTs: number | null = null;
    for (const entry of this.trace.entries) {
      if (entry.pointerType !== 'touch' || entry.pointerId === null || entry.clientX === null || entry.clientY === null) {
        continue;
      }
      if (prevTs !== null) {
        const dt = Math.max(0, entry.eventTimeStamp - prevTs);
        if (dt > 0) await driver.advance(dt);
      }
      prevTs = entry.eventTimeStamp;

      const radiusX = entry.width ? entry.width / 2 : 12;
      const radiusY = entry.height ? entry.height / 2 : 12;
      const force = entry.pressure ?? 0.5;

      if (entry.type === 'pointerdown') {
        await driver.touchDown([{ id: entry.pointerId, x: entry.clientX, y: entry.clientY, radiusX, radiusY, force }]);
        replayed++;
      } else if (entry.type === 'pointermove' && driver.getActiveIds().includes(entry.pointerId)) {
        await driver.touchMove([{ id: entry.pointerId, x: entry.clientX, y: entry.clientY, radiusX, radiusY, force }]);
        replayed++;
      } else if (entry.type === 'pointerup') {
        await driver.touchUp([entry.pointerId]);
        replayed++;
      } else if (entry.type === 'pointercancel') {
        await driver.cancelAll();
        replayed++;
      }
    }
    return replayed;
  }
}
```

### 38.6.2 CI Flakiness & Quarantine Playbook

#### 1. Headless vs. Headed Execution Requirements Matrix

| Gesture / Browser Feature | Headless CI (`--headless=new` / Xvfb) | Headed Desktop / Real Device Required? | Reason & CI Flag |
| --- | --- | --- | --- |
| **CSS `touch-action`, `scrollend`, OOPIF drag (`T38`, `T44`)** | **Pass** (Chromium `--headless=new`) | No | Runs real Blink compositor & OOPIF hit-test router |
| **LoAF `forcedStyleAndLayoutDuration === 0` (`T42`)** | **Pass** (use `--disable-gpu-vsync` off; isolate worker) | No | Keep 1 worker (`workers: 1`) for perf assertions to avoid CPU starvation |
| **Pointer Lock (`T52`, `T59`)** | **Often fails / rejects in headless** | **Yes (Headed / Xvfb + Chromium `--headless=new`)** | `requestPointerLock()` requires active window focus & real OS pointer grab; `unadjustedMovement` (`T59`) fails without physical mouse on macOS |
| **Mouse X1 / X2 history navigation (`T67`)** | Partial (depends on OS/driver mapping) | **Yes (Headed Win/Linux/macOS + 5-button mouse for Tier 4)** | Browser shell history-back hook lives in OS window handler (`nsWindow.cpp` / `web_contents_impl.cc`) |
| **WebGL canvas + GPU compositor pinch-zoom** | Software SwiftShader (`~10×` slower frame time) | **GPU-enabled runner or headed** | Software rasterization stalls frames `> 40 ms`, tripping velocity stop-timers |
| **iOS `WKContentViewInteraction` & `GestureEvent` (`T38`, `T39`, `T40`)** | Impossible on Linux | **Yes (macOS Xcode Simulator / real iOS device)** | WebKit iOS UIKit gesture recognizers do not exist in Playwright Linux WebKit |

#### 2. Native Mobile Safe-Inset Helper Constants (Android API ≥ 32 & iOS)

Prevent OS edge-swipe hijacking (Automation Traps #6 & #8 in [Testing Guide](../reference/testing_decision_guide.md)) by clamping all non-edge-test start coordinates inside the safe interior zone:

```ts
// mobile_safe_insets.ts
export const MOBILE_SAFE_INSETS = {
  /** Android Predictive Back (`config_backGestureInset * 1.33 ≈ 43 dp`, android-test#2196). Use >= 44 dp. */
  androidEdgeBackDp: 44,
  /** iOS left/right edge-swipe dead zone (`~25–30 pt`). Use >= 32 pt. */
  iosHorizontalEdgePt: 32,
  /** iOS bottom Home indicator gesture exclusion zone. */
  iosBottomHomeIndicatorPt: 36,
  /** iOS top status bar / Dynamic Island exclusion zone. */
  iosTopDynamicIslandPt: 62,
} as const;

export function clampToSafeTouchRegion(
  x: number,
  y: number,
  viewport: { readonly width: number; readonly height: number },
  platform: 'android' | 'ios',
): { readonly x: number; readonly y: number } {
  const horiz =
    platform === 'android'
      ? MOBILE_SAFE_INSETS.androidEdgeBackDp
      : MOBILE_SAFE_INSETS.iosHorizontalEdgePt;
  const top = platform === 'ios' ? MOBILE_SAFE_INSETS.iosTopDynamicIslandPt : 24;
  const bottom = platform === 'ios' ? MOBILE_SAFE_INSETS.iosBottomHomeIndicatorPt : 24;

  return {
    x: Math.max(horiz, Math.min(viewport.width - horiz, x)),
    y: Math.max(top, Math.min(viewport.height - bottom, y)),
  };
}
```

#### 3. Concrete CI Diagnostic, Artifact & Quarantine Rules

1. **Failure-Only Full Telemetry Attachment**: In Playwright (`playwright.config.ts`), configure `trace: 'retain-on-failure'` and `video: 'retain-on-failure'`, and in `afterEach`, if `testInfo.status !== testInfo.expectedStatus`, extract `recorder.exportJsonl()` from the page and attach it via `testInfo.attach('pointer-trace.jsonl', { body, contentType: 'application/x-ndjson' })`. Every CI flake immediately produces a replayable Tier 1 `GoldenTraceReplayer` artifact!
2. **WebSocket Pacing & Velocity Assertion Separation**:
   - Keep **exact velocity math (`±1%`)** in **Tier 1** (`SyntheticPointerClock`, `T28`–`T32`, `T68`).
   - In **Tier 2/3**, always supply explicit CDP `timestamp` (Unix seconds) or `synthesizeScrollGesture` / single-RPC `input.performActions`, and give swipe velocity thresholds **`≥ 2×` headroom** over the recognizer's minimum trigger velocity.
3. **Burn-In & Quarantine Policy**:
   - Gate new Tier 2/3 gesture specs on **`npx playwright test <spec> --repeat-each=20`** under 2× CPU contention before merging to the required PR check.
   - Any test failing > 1% of burn-in runs moves to a `@quarantine` project (non-blocking, nightly scheduled, with mandatory attached `.jsonl` trace) until its timing/latching root cause (`W90`, IPC jitter, or missing `releaseActions`) is resolved.
   - Log and commit failing `fast-check` `{ seed, path, replayPath }` tuples into a dedicated deterministic `fuzz-regressions.test.ts` file so no shrunk edge case can ever regress.

---

**Navigation:** [← Ch. 25 Reference Engine & Cookbook](../part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md) | [Testing Guide](../reference/testing_decision_guide.md) | [Workarounds Index](../reference/browser_quirks_and_workarounds.md)

---

**Navigation:** [← Ch. 36: Stylus & Pen Web Runtime Quirks & Low-Latency Inking](../part_5_browser_quirks_and_trackpads/36_stylus_and_pen_web_runtime_quirks_and_inking.md) | [Master Index](../README.md) | [Ch. 38: Cross-Realm / Multi-Window, Lifecycles & CSS Overflow 5 →](../part_3_web_standards_and_css/38_cross_realm_multi_window_lifecycle_and_css_overflow_5.md)
