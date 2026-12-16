> **Quick Reference · Testing & Automation Decision Guide** · [Master Index](../README.md) · [Constants Matrix](./master_constants_matrix.md) · [Workarounds Index](./browser_quirks_and_workarounds.md) · [Errata & Engine Bugs](./errata_and_live_engine_bugs.md) · [Glossary & Units](./glossary_and_units.md)

# Gesture Testing & Automation Decision Guide

How to choose the **right test tier** when testing a touch/pointer gesture library, what each automation protocol silently **skips or distorts**, and a concrete **regression test checklist** tied directly to verified browser quirks and OS behavior.

For protocol wire specifications (`WebDriver Classic §15`, `WebDriver BiDi`, `CDP`, `XCUITest`, `Espresso`), see [Ch. 24](../part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md). For drop-in, Node 22-verified TypeScript test harness drivers (Playwright + CDP multi-touch, WebDriver BiDi, Vitest Browser Mode, `fast-check` stateful fuzzer, and Golden-Trace Replayer), see [Ch. 37](../part_7_testing_security_and_cookbook/37_runnable_cross_browser_gesture_test_harnesses.md). For the drop-in field telemetry recorder (`PointerTraceRecorder`), see [Ch. 25 §24.9](../part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md#249-interactive-diagnostics--telemetry-checklist).

---

## 1. The Four-Tier Testing Pyramid

```mermaid
flowchart TD
    T4["Tier 4: Real Device / Simulator Native Harnesses (XCUITest on iOS, Espresso / Instrumentation on Android, real trackpads)"]
    T3["Tier 3: W3C WebDriver Classic / BiDi performActions (cross-browser trusted OS-level input)"]
    T2["Tier 2: Browser Mode + CDP (Vitest Browser / Playwright Chromium Input.dispatchTouchEvent & synthesize*)"]
    T1["Tier 1: Synthetic DOM Events & Fake Timers (Node / jsdom / happy-dom / headless browser new PointerEvent)"]
    T1 --> T2 --> T3 --> T4
```

### Capability Matrix: What Each Tier Can and Cannot Verify

| Behavior / Invariant | Tier 1: Synthetic `new PointerEvent()` | Tier 2: Playwright + CDP (`dispatchTouchEvent`) | Tier 3: WebDriver Actions / BiDi | Tier 4: Real Device (`XCUITest` / Android / Trackpad) |
|---|---|---|---|---|
| **Speed & determinism** | Sub-millisecond, fake timers, fuzzable (`fast-check`) | Fast (`~10–100 ms`), ~30 ms WebSocket round-trip skews raw velocity! | Moderate; cross-browser (`wpt`) | Slowest; flaky across IPC unless carefully paced |
| **`event.isTrusted === true`** | **No** (`false`) | **Yes** | **Yes** | **Yes** |
| **Recognizer FSM, `requireFailure`, `recognizeWith`** | **Yes** (ideal tier!) | Yes | Yes | Overkill |
| **Velocity math, slop, Procrustes, angle unwrapping** | **Yes** (ideal tier!) | Velocity skewed by IPC unless timestamps fixed | Timing-sensitive | Yes (incl. real peel-off noise!) |
| **CSS `touch-action` compositor enforcement** | **No** | **Yes** (Chromium `cc`!) | Partial (check mobile support) | **Yes** (incl. WebKit `EventRegion` + Gecko APZ!) |
| **Default passive root listener intervention** | **No** | **Yes** | **Yes** | **Yes** |
| **Implicit touch pointer capture** | **No** | **Yes** (Chromium) | **Yes** (engine-accurate) | **Yes** |
| **Native scroll, fling, bounce, `scroll-snap`, `overscroll-behavior`** | **No** | **Yes** (Chromium only; no iOS bounce!) | Desktop mostly | **Yes** (exact OS physics!) |
| **Touch adjustment / hit fluffing** | **No** | Yes (Chromium) | Engine-dependent | **Yes** |
| **Compatibility mouse & `click` synthesis** | **No** | **Yes** | **Yes** | **Yes** (incl. iOS sticky hover!) |
| **HTML User Activation (`pointerup`/`touchend` vs `touchstart`)** | **No** | **Yes** | **Yes** | **Yes** |
| **True 2+ finger multi-touch `PointerEvent`s** | **Yes** (manual `pointerId`) | **Yes** via `CDP Input.dispatchTouchEvent` *(NOT `page.touchscreen.tap()` or DevTools Shift-drag!)* | **Yes** (parallel pointer sources) | **Yes** (real `XCUICoordinate` / `MotionEvent.obtain`) |
| **iOS `WKContentViewInteraction` exact `== PanY` bug** | **No** | **No** | **No** | **Yes** (only real iOS WebKit!) |
| **iOS double-tap-and-hold loupe / callout / Liquid Glass** | **No** | **No** | **No** | **Yes** |
| **iOS/macOS `GestureEvent` + `wheel(ctrlKey: true)` duality** | **No** | **No** | **No** | **Yes** |
| **Android 14+ external touchpad / iPadOS Apple Pencil / Scribble** | **No** | **No** | **No** | **Yes** (physical hardware only) |

---

## 2. Critical Automation Traps & Blind Spots

1. **DevTools Device Mode Shift-drag pinch is a lie (`touch_emulator_impl.cc`):** It injects compositor `GesturePinch*` directly from vertical `dy` — it does **NOT** emit two `PointerEvent`s or two `Touch` objects! Always use `CDP Input.dispatchTouchEvent` with two `TouchPoint` entries for real multi-touch in Chromium.
2. **CDP `touchEnd` / `touchCancel` invariant:** `Input.dispatchTouchEvent({ type: 'touchEnd' | 'touchCancel', touchPoints: [] })` **must** pass `touchPoints: []` (only remaining active points belong in `touchPoints` — omit the lifted finger!).
3. **Playwright built-in touch API limitation:** `page.touchscreen` exposes **only** `tap(x, y)` (requires `hasTouch: true` on context) — no built-in swipe, drag, or multi-touch (issues `#2903` and `#39043` closed). Use `context.newCDPSession(page)` on Chromium for multi-touch.
4. **WebSocket round-trip velocity distortion:** Sending incremental `CDP Input.dispatchTouchEvent` calls over Node ↔ Chromium WebSocket adds ~`10–30 ms` jitter per step, skewing `Swipe` velocities under CI load. Prefer explicit `timestamp` fields (seconds since epoch) or generous velocity headroom in E2E tests; keep tight velocity assertions in Tier 1 unit tests with deterministic timestamps!
5. **Safari `new Touch(...)` throws `"Illegal constructor"`** in WebKit, and **desktop Firefox hides `Touch` / `TouchEvent`** when `hasTouch: false` — avoid constructing synthetic `Touch` objects directly in cross-browser unit suites.
6. **iOS screen-edge dead zone (`~200–350 ms`):** In `XCUITest`, start drag coordinates ≥ `25–30 pt` inward from screen edges (and away from the bottom Home indicator and top Dynamic Island / status bar) unless deliberately testing edge-swipe cancellation.
7. **iOS 26 `XCUITest` multi-segment drag quirk:** Segmented manipulation double-taps and `QuickScale` paths need explicit inter-segment pacing and a non-zero page-scroll start offset; avoid mutating `<meta name="viewport">` mid-suite (documented in this repo's iOS 26 XCTest suite — see [Appendix A](../appendices/appendix_a_hammerjs_v2_v3_comparison.md)).
8. **Android Espresso API ≥ 32 edge-to-edge back-gesture conflict (`android-test#2196`):** `swipeRight()` starting at `x = 0` triggers Android Predictive Back (`pilferPointers()` → `ACTION_CANCEL`) instead of app horizontal drag! Start inward past `config_backGestureInset × 1.33` (≥ `43 dp`).
9. **WebDriver `performActions` mobile gaps (`Interop 2027 #1427`):** `w3c/webdriver#1970` (iOS tick completion) and Firefox TestDriver parent-process touch synthesis (`interop#926`) mean WPT mobile touch automation is still maturing.
10. **Synthetic `new Event('gesturestart')` proves nothing about Safari zoom suppression:** It cannot test WebKit's `scale`/`rotation` calculation, `didDispatchWheel` suppression, or iOS page pinch-zoom prevention.

---

## 3. Concrete 84-Item Gesture Library Regression Checklist

### A. Pointer Lifecycle & Leak Recovery
- [ ] **T01** *(Tier 1)*: `pointercancel` with `(clientX: 0, clientY: 0)` preserves last valid pointer coordinates instead of emitting a spike to origin (`W1`).
- [ ] **T02** *(Tier 1)*: `document` `visibilitychange` → `'hidden'`, `window` `blur`, and `pagehide` cleanly cancel all active gestures and emit `cancel` phases (`W2`).
- [ ] **T03** *(Tier 1)*: New `isPrimary: true` `pointerdown` purges leaked stale pointers of the **same** `pointerType` without wiping active pointers of a *different* `pointerType` (`W2`, `W4`).
- [ ] **T04** *(Tier 1)*: Opaque `pointerId` values: `-1` (keyboard), `0` (Firefox mouse), `1` (mouse), `2147483647` / `4294967295` (iOS `arc4random()`), plus iOS touch ID `1` coexisting with mouse ID `1` (`W4`).
- [ ] **T05** *(Tier 1 + Tier 2)*: Unprevented `dragstart` during an active mouse pointer drag cancels the gesture; prevented `dragstart` (`e.preventDefault()`) does **not** (`W3`).
- [ ] **T06** *(Tier 1)*: Chorded mouse/pen buttons — pressing right button while left is held (`pointermove`, `buttons: 3`) does NOT start a second pointer; releasing left while right stays held (`pointermove`, `buttons: 2`) ends the left-button drag (`W7`).
- [ ] **T07** *(Tier 1)*: Active touch with `pressure: 0` is still recognized normally (`W8`).
- [ ] **T08** *(Tier 2 WebKit)*: Removing a DOM element that holds **2+ captured pointers** cleans up *all* pointers, not only the first `lostpointercapture` (`W5`).
- [ ] **T09** *(Tier 2)*: Canceling 1 finger of a 2-finger gesture (e.g. Android palm rejection `pointercancel`) keeps the surviving finger's tracking consistent (`W19`).
- [ ] **T10** *(Tier 1)*: Calling `destroy()` or disabling a recognizer **inside its own emit handler** neither throws nor drops terminal state (`ended`/`recognized`) nor leaks `window` listeners.
- [ ] **T11** *(Tier 1)*: Emitted event snapshots are immutable across multiple recognizers firing in the same frame (mutating `ev` in handler A does not corrupt handler B).
- [ ] **T12** *(Tier 1)*: Shadow DOM & `<slot>` targets resolve properly via `composedPath()` (`pointerenter`/`pointerleave` have `composed: false` in PE L3!).

### B. Multi-Touch Geometry & Math
- [ ] **T13** *(Tier 1)*: Adding a 2nd/3rd finger mid-pan produces **zero centroid jump** (`Δx = 0, Δy = 0` on the add frame).
- [ ] **T14** *(Tier 1)*: Removing 1 finger from a 2- or 3-finger pan/pinch/rotate produces **zero centroid, scale, or rotation jump** (rebase invariant).
- [ ] **T15** *(Tier 1)*: `rotation` crossing the `±180°` (`±π`) branch cut in **both** clockwise and counterclockwise directions stays continuous (no `±360°` spike!).
- [ ] **T16** *(Tier 1)*: Overlapping / coincident 2-finger coordinates (`span === 0`, e.g. iOS 26.2 liftoff swap) never produce `NaN` or `Infinity` (`W10`).
- [ ] **T17** *(Tier 1)*: Rotating an equilateral triangle ($N=3$) or square ($N=4$) at fixed radius produces `scale === 1.000` (catches Android MAD `+3.26%` / `+41.42%` bug if using N-finger span!).
- [ ] **T18** *(Tier 1)*: Zoom-around-focal-point camera clamped at `maxZoom`/`minZoom` does **not** drift when user keeps pinching past the limit.
- [ ] **T19** *(Tier 1)*: Repeated re-anchoring over 1,000+ frames produces zero IEEE-754 cumulative drift.

### C. Timings, Slop & Disambiguation
- [ ] **T20** *(Tier 1)*: Tap fails if held past max duration OR moved past tap slop; dragging out by `> slop` and returning inside before `up` stays failed (hysteresis).
- [ ] **T21** *(Tier 1)*: Double-tap inside `interval` passes; past `interval` fires 2 single taps; check `DOUBLE_TAP_MIN_TIME` (`40 ms`) anti-bounce if implemented.
- [ ] **T22** *(Tier 1)*: `requireFailure` produces identical behavior **regardless of recognizer registration order** (topological evaluation).
- [ ] **T23** *(Tier 1)*: Non-transitive 3-recognizer `recognizeWith` (`A↔B`, `B↔C`, **not** `A↔C`): `A` and `C` never run simultaneously!
- [ ] **T24** *(Tier 1)*: Pending `requireFailure` dependent (`Tap` waiting on `DoubleTap`, `Pan` waiting on `QuickScale`) cancels immediately when the required recognizer commits, and emits cleanly when the required recognizer fails/times out.
- [ ] **T25** *(Tier 1)*: Staggered 2-finger pinch (finger 2 lands `50–90 ms` after finger 1) promotes cleanly from `possible` / `pan` without dropping pinch.
- [ ] **T26** *(Tier 1)*: Exact 45° diagonal drag (`|dx| === |dy|`) exhibits deterministic, documented axis choice.
- [ ] **T27** *(Tier 1)*: Synchronous `Press` (`time: 0`) recognizes without pending timers and handles cancel/up cleanly.

### D. Velocity, Smoothing & Physics
- [ ] **T28** *(Tier 1)*: Constant-velocity synthetic stream (`1000 px/s` at 60/120/240 Hz) yields `1000 px/s` within tight tolerance across `LSQ1`/`LSQ2`/`IMPULSE`.
- [ ] **T29** *(Tier 1)*: Duplicate timestamps (`dt === 0`, simulating Firefox/Safari `1 ms` coarsening) never yield `NaN`/`Infinity` (`W40`).
- [ ] **T30** *(Tier 1)*: Pausing finger for `> 40 ms` (`50 ms`) before `pointerup` resets velocity to `0` (no phantom fling!).
- [ ] **T31** *(Tier 1)*: Capacitive lift-off peel (sudden `-2..5 px` reverse shift on `pointerup` within `8 ms` of a `+1000 px/s` drag) does **not** flip swipe/fling sign!
- [ ] **T32** *(Tier 1)*: Reversing direction right before release (`+120 px` drag right, then brisk `-300 px/s` flick left) cancels swipe-right!
- [ ] **T33** *(Tier 1)*: `getCoalescedEvents()` missing (insecure context), returning `[]`, or containing duplicate outer VSync sample falls back cleanly (`W37`, `W38`).
- [ ] **T34** *(Tier 1)*: `rubberBandInverse(rubberBand(x, d, c), d, c) ≈ x` within `1e-9` (zero jump on mid-overscroll grab).
- [ ] **T35** *(Tier 1)*: Monotonic clock (`DOMHighResTimeStamp`) — negative/non-monotonic timestamp anomaly never hangs timers or corrupts `deltaTime`.

### E. CSS `touch-action`, Browser Engines & Real Devices
- [ ] **T36** *(Tier 2 Chrome/FF/WebKit)*: Inline `touch-action` serialization & restoration on `destroy()` preserves caller's original inline value and `!important` priority.
- [ ] **T37** *(Tier 2 FF/WebKit)*: Unsupported directional values (`pan-left`/`pan-right`) never cause the whole `touch-action` rule to be dropped (`W20`).
- [ ] **T38** *(Tier 2 CDP + Tier 4 iOS)*: Horizontal `Pan` inside a vertical scrolling container permits vertical native scroll (issuing `pointercancel`) and captures horizontal drags (incl. slight diagonal drift on iOS `WKContentViewInteraction`, `W21`!).
- [ ] **T39** *(Tier 4 iOS)*: Long-press on custom target does **not** open callout, text selection, or magnifying loupe (`W33`); `QuickScale` priming tap updates `touch-action` cleanly across `rAF` flush (`W22`).
- [ ] **T40** *(Tier 4 macOS/Windows)*: Trackpad pinch on Safari 15+ does **not** double-zoom (`GestureEvent` + `wheel(ctrlKey: true)`, `W45`), and Gecko `wheel` reads `deltaMode` before `deltaY` (`W48`).
- [ ] **T41** *(Tier 1 + Tier 2)*: **Fuzz / Property-Based Tests (`fast-check`)**: random interleaved `pointerdown`/`pointermove`/`pointerup`/`pointercancel`/`blur`/`visibilitychange`/`dragstart` streams with arbitrary `pointerId`s, duplicate timestamps, `NaN` coords, and mid-stream `destroy()` **never** throw, leave leaked active pointers, emit `move` before `start`, or emit `end` + `cancel` for the same gesture!

### F. INP/Performance, DOM Boundaries, WebViews, Transforms, Frameworks & ML
- [ ] **T42** *(Tier 2 Chromium)*: Custom drag (`pointerdown` → `pointermove` × 120 → `pointerup`) triggers **zero forced synchronous layouts** (`forcedStyleAndLayoutDuration === 0` in LoAF) and stays within the `8.33 ms` 120 Hz frame budget (`W66`).
- [ ] **T43** *(Tier 1 + Tier 2)*: Shadow DOM (`open` & `closed` + `<slot>`): synchronously captured `composedPath()[0]` remains intact in async `Tap`/`Press` timers (`W68`), and `pointerenter`/`pointerleave` crossing a ShadowRoot does not corrupt hover/active state (`W69`).
- [ ] **T44** *(Tier 2 Playwright)*: Dragging across a **cross-origin `<iframe>` (OOPIF)** with `setPointerCapture` (or `pointer-events: none` shield) never stalls `pointermove` or drops `pointerup` (`W70`).
- [ ] **T45** *(Tier 2 Firefox)*: Detached-element `lostpointercapture` preserves last valid coordinates rather than jumping to `(0, 0)` (`W71`).
- [ ] **T46** *(Tier 2 Chrome/FF/WebKit)*: Dragging a slider inside a `popover="auto"` and releasing outside does **not** trigger unintended light-dismiss (`W72`).
- [ ] **T47** *(Tier 2 + Tier 4 iOS)*: `draggable="false"` + `-webkit-user-drag: none` + `dragstart` failsafe prevent `UIDragInteraction` / HTML5 DnD from leaving stuck pointers (`W73`).
- [ ] **T48** *(Tier 2 Chrome/FF/WebKit)*: Inside a `zoom: 2` container, local coordinates divide `offsetX`/`offsetY` by `el.currentCSSZoom` so visual center maps to `0.5 × el.clientWidth` (`W80`).
- [ ] **T49** *(Tier 1)*: 3D `perspective(600px) rotateY(45deg)` and singular `scaleZ(0)` unprojection via $3 \times 3$ planar homography matches exact local coordinates within `1e-9 px` (`W81`).
- [ ] **T50** *(Tier 2 WebKit)*: `<svg>` nested inside `<div style="transform: scale(2)">` maps pointer coordinates accurately despite WebKit `Bug 209220` (`W82`).
- [ ] **T51** *(Tier 1 + Tier 2)*: Nested gesture managers (carousel inside drawer inside pinch canvas) hand off cleanly at scroll boundaries and escalate `1 → 2` fingers without `stopPropagation()` breaking ancestor leak recovery ([Ch. 29 §30.2](../part_1_foundations/29_css_transforms_coordinate_geometry_and_pointer_lock.md)).
- [ ] **T52** *(Tier 2 Headed Desktop)*: Active `document.pointerLockElement` skips `setPointerCapture()` without throwing `InvalidStateError` (`W84`); mid-gesture 90° orientation rotation clears velocity buffers cleanly.
- [ ] **T53** *(Tier 1 + Tier 2)*: Framework mount → unmount → remount (**React StrictMode** double-invocation) leaves zero duplicate listeners and restores original inline styles cleanly (`W85`); Angular `pointermove` executes outside change detection (`W86`).
- [ ] **T54** *(Tier 4 Mobile/WebView)*: Verify target behaviors inside real iOS `WKWebView`, Android `WebView` (`ViewPager` parent), Partial CCT, Social IAB sheet, and (for desktop apps) Electron `app-region: drag` & Tauri Linux `WebKitGTK` (`W75`–`W79`).
- [ ] **T55** *(Tier 1)*: **View Transitions & ML Determinism**: `hasUAVisualTransition === true` skips custom `startViewTransition()` (`W88`); any probabilistic/ML classifier passes bit-exact golden-corpus trace replay with `< 0.5 ms` p99 frame inference latency ([Ch. 30 §31.4](../part_6_toolkits_and_domains/30_web_frameworks_animations_and_ml_gestures.md)).
- [ ] **T56** *(Tier 2 Chrome/FF/WebKit)*: Trackpad `wheel` interception decides on **Tick #1** and checks `if (ev.cancelable)` before calling `preventDefault()` so Tick #2+ / momentum never triggers passive/non-cancelable violations (`W89`).
- [ ] **T57** *(Tier 2 Playwright / WebDriver `wheel`)*: Multi-container wheel tests explicitly break scroll latching (wait `> 500 ms` Chrome / `> 1500 ms` Firefox or move cursor `> 10 px`) between scroll targets (`W90`).
- [ ] **T58** *(Tier 1 + Tier 2)*: Secondary-button (`button: 2`) gesture cancellation handles `contextmenu` arriving **either** after `pointerdown` (macOS/Linux) **or** after `pointerup` (Windows) (`W92`).
- [ ] **T59** *(Tier 4 macOS Trackpad)*: `requestPointerLock({ unadjustedMovement: true })` gracefully falls back to `requestPointerLock()` on `NotSupportedError` when no external mouse is attached (`W93`).
- [ ] **T60** *(Tier 2 + Tier 4)*: Trackpad momentum coast, `MayBegin`/hold interruption, and overscroll rebound emit `scrollend` strictly after motion/rebound settles ([Ch. 31 §32.5](../part_5_browser_quirks_and_trackpads/31_trackpad_web_api_mechanics_latching_and_lifecycle.md)).
- [ ] **T61** *(Tier 1 + Tier 4 2-in-1)*: Mid-session hybrid touch → mouse switching (`100 ms` gap) applies per-`pointerType` slop (`10 px` touch vs. `4 px` mouse) with zero dropped events and zero `2000 ms` mute window (`W103`, WCAG 2.2 SC 2.5.6).
- [ ] **T62** *(Tier 2 Playwright / CDP)*: Desktop mouse drag (`> 4 px`) over a child `<a>` suppresses the trailing trusted `click`, while releasing off-target (where no `click` fires) auto-disarms via `setTimeout(0)` so the next click or keyboard `Enter` (`detail === 0`) is never swallowed (`W96`).
- [ ] **T63** *(Tier 3 WebDriver Win+Linux)*: Chorded middle-button press (`button: 0` held, then `button: 1` pressed — no `pointerdown`!) still executes `mousedown(button: 1).preventDefault()` and `auxclick(button: 1).preventDefault()`, preventing autoscroll and Linux primary-selection paste (`W97`).
- [ ] **T64** *(Tier 1 + Tier 3 macOS+Win)*: `Shift + Wheel` horizontalization swaps `deltaY → deltaX` on Win/Linux (`deltaX === 0, deltaY !== 0`) and never double-swaps macOS AppKit pre-swapped payloads (`deltaX !== 0, deltaY === 0`) (`W98`).
- [ ] **T65** *(Tier 3 macOS+Win)*: Right-drag rotate suppresses native `contextmenu` on drag (`> 4 px`) and preserves menu access on stationary release (`<= 4 px`); macOS `Ctrl + Left-Drag` routes cleanly without triggering plain left-drag pan (`W92`, `W99`).
- [ ] **T66** *(Tier 2 Playwright)*: `Space + Left-Drag` hand tool ignores `Space` inside focused `<input>`/`<textarea>`/`contenteditable`, locks root cursor (`document.documentElement`) to `grabbing` during drag, unlocks on `window.blur`, and suppresses double-click text highlight (`detail > 1`).
- [ ] **T67** *(Tier 3 WebDriver + Tier 4 5-Button Mouse)*: In Chromium and Firefox 162+, X1/X2 (`button: 3/4`) browser history navigation is canceled via `mouseup.preventDefault()` (confirming `auxclick.preventDefault()` alone does not stop navigation) (`W100`).
- [ ] **T68** *(Tier 1)*: `8000 Hz` gaming-mouse coalesced burst (`133` samples at `0.125 ms`) downsamples to `≤ 250 Hz` (`4 ms`, retaining exact `[0]` and `[132]`) with stable windowed velocity (`W101`).

### G. Assistive Tech, Selection, VirtualKeyboard, Stylus, Cross-Realm & Streaming
- [ ] **T69** *(Tier 1 + Tier 4 VoiceOver/TalkBack)*: Synthetic AT `click` arriving with zero preceding `pointerdown` (including Blink `buttons: 1` & WebKit `detail: 1, pointerType: "mouse"`) still activates custom tap controls, and no non-passive ancestor `touchend.preventDefault()` blocks VoiceOver `_accessibilityActivate` (`W104`, `W105`).
- [ ] **T70** *(Tier 2 + Tier 4 AT)*: Custom adjustable controls (`role="slider"`) sync cleanly with synthetic `keydown` (`Arrow*`/`Home`/`End`/`PageUp`/`PageDown`) and `CloseWatcher` / `Escape` handles VoiceOver 2-finger Z-scrub & TalkBack L-gesture Back (`W107`).
- [ ] **T71** *(Tier 1 + Tier 2)*: Hybrid selectable+draggable cards hit-test rendered text glyphs via `caretPositionFromPoint` / `Range.getClientRects()`, yield cleanly when `!getSelection().isCollapsed`, and defer root `user-select: none` until drag commits (`W108`, `W110`).
- [ ] **T72** *(Tier 2 Safari/Chrome/Firefox)*: Both `-webkit-user-select: none` and `user-select: none` are applied on non-selectable gesture handles (accounting for Safari 27.3 `inherited: false`), without depending on `user-select: contain` (`W109`).
- [ ] **T73** *(Tier 1 + Tier 4 Mobile)*: Bottom-sheet drag anchors rebase cleanly (`0.0 px` teleport & zero velocity spike) when `activeElement.blur()` closes the soft keyboard or mobile top-chrome collapses mid-drag (`W111`, `W113`).
- [ ] **T74** *(Tier 4 iPadOS/Android)*: Keyboard spacers use `env(keyboard-inset-height, 0px)` with `visualViewport` fallback (immune to `2×` pinch-zoom and `0 px` floating/split keyboards), and programmatic `.focus()` runs synchronously inside `pointerup`/`click` (`W111`, `W112`).
- [ ] **T75** *(Tier 1 + Tier 4 Stylus)*: Stylus eraser end (`button: 5` or `(buttons & 32) !== 0`), barrel button chord (`pointermove`), spherical↔tilt derivation, and `DelegatedInkTrailPresenter` `diameter >= 1` clamp all handle cross-browser pen quirks cleanly (`W114`, `W115`, `W117`).
- [ ] **T76** *(Tier 1 + Tier 4 Pen+Touch)*: Resting-palm `pointerdown(touch)` → `pointermove` (30 ms) → `pointercancel` rolls back atomically with zero visible palm-dot strokes while concurrent pen strokes continue uninterrupted (`W116`).
- [ ] **T77** *(Tier 1 + Tier 2)*: Drop-in runnable harness suite ([Ch. 37](../part_7_testing_security_and_cookbook/37_runnable_cross_browser_gesture_test_harnesses.md)) passes CDP multi-touch (`touchPoints: []` final lift), WebDriver BiDi parallel pinch/wheel matrix, Golden-Trace replay, and **12,000+** `fast-check` stateful fuzzer transitions verifying all 7 universal invariants (`T41`, `W118`).
- [ ] **T78** *(Tier 1 `node:vm` + Tier 2 Chrome/FF)*: Moving a gesture widget into a `Document Picture-in-Picture` window or same-origin `<iframe>` passes structural cross-realm checks (no `instanceof` failures post-`adoptNode()`), rebinds listeners to `el.ownerDocument.defaultView`, and cleans up cleanly on PiP `pagehide` (`W119`).
- [ ] **T79** *(Tier 1 Node 22 SSR)*: Importing and initializing library modules under Node 22+ (`typeof navigator !== 'undefined'`) throws zero errors, performs zero pre-hydration inline style mutations, and tears down cleanly via `AbortController` + `AbortSignal.any()` (`W120`).
- [ ] **T80** *(Tier 2 Chrome 133+/FF 144+)*: Atomic `Element.moveBefore()` reordering preserves Custom Element state via `connectedMoveCallback()` and handles Blink's capture-preserved vs. pointer-lock-dropped asymmetry cleanly (`W121`).
- [ ] **T81** *(Tier 2 Cross-Browser)*: Native CSS Overflow Level 5 carousels (`::scroll-button()`, `::scroll-marker`) progressively enhance cleanly via `@supports` with accessible fallback controls on Firefox/Safari (`W122`).
- [ ] **T82** *(Tier 1 + Tier 2)*: Streaming input letterbox/pillarbox projection (`object-fit: contain`) rejects black-bar presses, survives drags releasing inside black bars, and splits `int16_t` relative-mouse overflows cleanly (`W123`).
- [ ] **T83** *(Tier 1 + Tier 3 Netem)*: Dual-channel streaming transport produces zero stuck buttons and zero relative-delta drift under `2%` packet loss while capping `8000 Hz` bursts to `120–250 Hz` packets (`W123`).
- [ ] **T84** *(Tier 1 + Tier 3 Host)*: Remote touch passthrough applies zero client slop, remaps `pointerId` via bounded `ContactSlotPool`, runs Windows `100 ms` stationary keep-alive, and emits `RELEASE_ALL` on `blur`/`visibilitychange`/`pointercancel`/disconnect (`W124`, `W125`).

---

**Navigation:** [← Workarounds Index](./browser_quirks_and_workarounds.md) | [Master Index](../README.md) | [Errata & Engine Bugs →](./errata_and_live_engine_bugs.md)
