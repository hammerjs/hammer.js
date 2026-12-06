<!-- Part 7 · Testing, Security & Reference Cookbook | Chapter 24 | Internal Section Prefix: §14 -->
> **Part 7 · Testing, Security & Reference Cookbook · Chapter 24** *(Internal section prefix: `§14`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 14: WPT & Interop, Gesture Testing & Automation, Security/Privacy/User Activation, and the Web Gesture Ecosystem

> **Scope & As-Of Date**: Standalone reference covering **(14.1)** W3C Web Platform Tests (WPT) & Interop (2022–2026, plus 2027 mobile proposal), **(14.2)** Touch & Pointer gesture testing and automation protocols, **(14.3)** Security, Privacy, HTML User Activation, tapjacking defenses, and fingerprinting mitigations, **(14.4)** Independent web gesture libraries, landmark engineering postmortems, and Hammer.js evolution context, and **(14.5)** Consolidated reference index & explicit verification gaps. All specifications, release milestones, metrics, and defaults verified as of **December 2026**.

---

## 14.1 W3C Web Platform Tests (WPT) & Interop (2023–2026)

### 14.1.1 Underlying Specification Landscape (as of December 2026)

Cross-browser conformance testing in WPT tracks three distinct W3C specifications spanning pointer, touch, mouse, and wheel input:

| Specification | Status & Publication Date | Canonical URL | Notable Additions / Scope |
| :--- | :--- | :--- | :--- |
| **Pointer Events Level 2** | Superseded W3C Recommendation (April 4, 2019) | https://www.w3.org/TR/pointerevents2/ | Unified mouse/pen/touch `PointerEvent` model, `setPointerCapture()`, `touch-action` |
| **Pointer Events Level 3** | **W3C Recommendation (June 30, 2026)** | https://www.w3.org/TR/pointerevents3/ | Supersedes L2; adds `altitudeAngle`, `azimuthAngle`, `pointerrawupdate`, `[SecureContext] getCoalescedEvents()`, `getPredictedEvents()`; clarifies `pointerId` assignment, suppressing a pointer event stream, layout-induced boundary events, `click`/`auxclick`/`contextmenu` as `PointerEvent`, and factory-calibration fingerprinting guidance |
| **Pointer Events (Level 4)** | W3C Working Draft (October 8, 2026) | https://www.w3.org/TR/pointerevents/ (ED: https://w3c.github.io/pointerevents/) | Merges Mouse and Wheel Events (formerly in UI Events); adds `persistentDeviceId` and directional CSS `touch-action` values `pan-left`, `pan-right`, `pan-up`, `pan-down` |
| **Touch Events Level 2** | W3C Community Group Draft (updated July 4, 2024) | https://w3c.github.io/touch-events/ | Legacy/compatibility touch specification (co-edited by Patrick H. Lauke); documents `radiusX`/`radiusY`, `rotationAngle`, `force`, `Touch` constructor, and compatibility mouse events |

The W3C Pointer Events Working Group published a WPT implementation report snapshot prior to the Level 3 Recommendation at https://w3c.github.io/pointereventswg/implementation-reports/wpt-pointerevents-2026-05-06.html (testing Chrome `150.0.7828.0`, Firefox `152.0a1`, and Safari Preview `242` macOS / `26.4`).

---

### 14.1.2 Structure of `wpt/pointerevents/` and `wpt/touch-events/`

#### `wpt/touch-events/` Directory Layout

The legacy `touch-events/` suite in WPT (mirror: https://chromium.googlesource.com/external/w3c/web-platform-tests/+/refs/heads/master/touch-events/) is compact and focused on IDL surface, compatibility mouse event ordering, and basic multi-touch invariants. Verified files include:

- **Metadata & helpers**: `META.yml`, `WEB_FEATURES.yml`, `support/`
- **Interface / IDL tests**: `idlharness.window.js`, `historical.html`, `expose-legacy-touch-event-apis.html`, `touch-globaleventhandler-interface.html`, `touch-touchevent-constructor.html`
- **Single-touch & compatibility mouse events**:
  - `single-touch.html`
  - `single-touch-vertical-rl.html`
  - `single-tap-when-touchend-listener-use-sync-xhr.html`
  - `hover-state-caused-by-compatibility-mouse-events.tentative.html`
  - `mouseevents-after-touchend.tentative.html`
- **Multi-touch & zoom**:
  - `multi-touch-interactions.html` & `multi-touch-interactions.js`
  - `multi-touch-interfaces.html`
  - `multi-touch-touchmove.html`
  - `pinch-zoom-change.html`
- **Stability / regression & remaining manual test**:
  - `touch-action-document-crash.html`
  - `touch-retargeting-manual.html`

#### `wpt/pointerevents/` Directory Layout & Conventions

The `pointerevents/` suite (dashboard: https://wpt.fyi/pointerevents/) is substantially larger and encodes input modality via **WPT variant query strings** (`?mouse`, `?touch`, `?pen`, `?mouse-auxclick`), optional/tentative suffixes (`.optional.html`, `.tentative.html`), and HTTPS-only context suffixes (`.https.`). Verified test paths include:

- **Core attributes & device variants**:
  - `pointerevents/pointerevent_attributes.optional.html`
  - `pointerevents/pointerevent_disabled_form_control.html` (supports `?pen` and other modality variants)
  - `pointerevents/pointerevent_touch-action-svg-none-test_touch.html`
  - `pointerevents/pointerevent_pointerrawupdate.html`
  - `pointerevents/coalesced_events_attributes_under_load.https.optional.html`
- **Pointer capture & click/boundary semantics**:
  - `pointerevents/pointerevent_element_haspointercapture_release_pending_capture.html`
  - `pointerevents/pointerevent_setpointercapture_inactive_button_mouse.html`
  - `pointerevents/pointerevent_lostpointercapture_for_disconnected_node.html`
  - `pointerevents/pointerevent_lostpointercapture_remove_setcapture_node.html`
  - `pointerevents/pointerevent_pointercapture_in_frame.html?mouse`
  - `pointerevents/pointerevent_click_during_capture.html?mouse-auxclick`
  - `pointerevents/pointerevent_click_on_chorded_mouse_button.tentative.html`
- **DOM mutation & boundary events**:
  - `pointerevents/pointerevent_after_target_removed.html`
  - `pointerevents/pointerevent_pointer_boundary_events_after_removing_last_over_element.html`
  - `pointerevents/pointerevent_pointerout_no_pointer_movement.html`
- **Compatibility subdirectory (`pointerevents/compat/`)**:
  - e.g., `pointerevents/compat/pointerevent_mouseevent_key_pressed.html` (referenced via WebKit expectation path in https://www2.webkit.org/show_bug.cgi?id=234139)
- **Level 4 `persistentDeviceId/` subdirectory** (snapshot: https://chromium.googlesource.com/external/w3c/web-platform-tests/+/refs/tags/merge_pr_58689/pointerevents/persistentDeviceId/):
  - `get-persistendeviceid-from-pointer-event.tentative.html` *(sic: upstream filename omits the `t` in `persistent`)*
  - `get-persistendeviceid-from-pointer-mouse-event.tentative.html`
  - `persistentdeviceid-is-unique-manual.tentative.html`
  - `pointer-event-has-persistentdeviceid-from-pointer-event-init.tentative.html`
  - `WEB_FEATURES.yml`

#### Migration from `*_manual.html` to `test_driver.Actions()`

Historically, WPT pointer and touch tests relied on human execution using `-manual.html` filenames (for example, legacy entries `/pointerevents/pointerevent_touch-action-keyboard-manual.html` and `/pointerevents/pointerevent_touch-action-mouse-manual.html` visible in the historical W3C test report at https://w3c.github.io/test-results/pointerevents/all.html). Because manual tests cannot run continuously in headless CI or feed automated Interop dashboards, the suite underwent a multi-year migration to `testdriver.js` (`new test_driver.Actions()`), whose builder directly wraps the W3C WebDriver Actions wire protocol (documentation: https://web-platform-tests.org/writing-tests/testdriver.html).

```js
// Representative WPT testdriver.js touch gesture using WebDriver Actions semantics
await new test_driver.Actions()
  .addPointer("finger1", "touch")
  .pointerMove(100, 100, { origin: target })
  .pointerDown()
  .pointerMove(100, 250, { origin: target, duration: 100 })
  .pointerUp()
  .send();
```

Tests that require two distinct *physical* pointing devices (such as `persistentdeviceid-is-unique-manual.tentative.html`) or OS-level behaviors not yet exposed uniformly by WebDriver runners (such as `touch-retargeting-manual.html`) remain `*-manual.html`. Furthermore, automating touch actions across engines has lagged mouse actions due to runner architecture gaps (e.g., WebKit `test_driver.Actions()` issues tracked in https://www2.webkit.org/show_bug.cgi?id=234139 and Firefox parent-process touch synthesis limitations detailed below).

---

### 14.1.3 Interop Timeline for Pointer, Mouse & Touch Events (2022–2026 + 2027 Proposal)

| Cycle | Pointer / Mouse / Touch Status | Key Verified Metrics | Headline Browser Shipments & Scope Caveats | Primary Sources |
| :--- | :--- | :--- | :--- | :--- |
| **Interop 2022** | *Investigation Effort* | N/A (investigation phase) | Scoped Pointer & Mouse event gaps and WPT test automation prerequisites | https://webkit.org/blog/13706/interop-2023/ |
| **Interop 2023** | **Focus Area** (`interop-2023-events`) | **34% -> 81%** pass rate (largest gain of any 2023 area) | Promoted from 2022 investigation; major fixes to capture, hit-testing, and mouse compatibility | https://web.dev/blog/interop-2023 <br> https://wpt.fyi/interop-2023?feature=interop-2023-events <br> https://webkit.org/blog/14955/the-web-just-gets-better-with-interop/ |
| **Interop 2024** | **Focus Area** (1 of 17 areas) | Started **31.9%** (expanded suite) -> **87.2%** preview by Jan 2025 ("most improved" area). Overall stable Interop: **46% -> 95%** (preview: 99). Later `wpt.fyi` snapshot: `100% / 100% / 97.2% / 87.7% / 87.7%` | **CRITICAL CAVEAT**: 2024 README explicitly states *"The work does not include touch or pen input."* Shipped `click`/`auxclick`/`contextmenu` as `PointerEvent` in **Firefox 129** and **Safari 18.2** (Dec 9, 2024; Chrome had since 92); Safari 18.2 also added `getCoalescedEvents()`, `getPredictedEvents()`, `altitudeAngle`, `azimuthAngle`. Firefox 131 shipped `azimuthAngle`. Chrome 129 removed `getCoalescedEvents()` from insecure contexts. | https://web.dev/blog/interop-2024 <br> https://github.com/web-platform-tests/interop/blob/main/2024/README.md <br> https://webkit.org/blog/16413/the-success-of-interop-2024/ <br> https://webkit.org/blog/16301/webkit-features-in-safari-18-2/ |
| **Interop 2025** | **Focus Area** (1 of 19 areas; carried over via `#809`) + `scrollend` focus area + Mobile Testing investigation | Overall Interop: **29% -> 97%** experimental (25 -> 95 stable per Mozilla; all 4 experimental browsers reached 99; Safari 43 -> 99, Firefox 46 -> 99). `wpt.fyi` Pointer & Mouse snapshot: **100% / 100% / 100% / 95.7% / 95.7%** | Added 7 targeted WPT tests (see below) covering disconnected capture nodes, boundary events after element removal, `pointerrawupdate`, and inactive mouse button capture. | https://web.dev/blog/interop-2025 <br> https://github.com/web-platform-tests/interop/blob/main/2025/README.md <br> https://github.com/web-platform-tests/interop/issues/809 <br> https://webkit.org/blog/17808/interop-2025-review/ <br> https://hacks.mozilla.org/2025/02/interop-2025/ <br> https://wpt.fyi/interop-2025 |
| **Interop 2026** | **Graduated** (NOT a standalone focus area among 20 areas); Mobile Testing remains an Investigation Effort | N/A (graduated) | Scroll-adjacent 2026 focus areas include Scroll Snap, Scroll-driven Animations, CSS `zoom`, `user-select` edge cases, View Transitions, and Web Compat. | https://web.dev/blog/interop-2026 <br> https://webkit.org/blog/17818/announcing-interop-2026/ <br> https://hacks.mozilla.org/2026/02/launching-interop-2026/ |
| **Interop 2027 (Proposed)** | Proposal `#1427` (*"Pointer Events for Mobile"*, filed Sep 22, 2026) | Pending | Addresses the fact that Interop 2023–2025 only tested desktop mouse events. Blocked on mobile WebDriver/CI automation (`w3c/webdriver#1970`, Firefox touch synthesis `#926`). | https://github.com/web-platform-tests/interop/issues/1427 <br> https://github.com/web-platform-tests/interop/issues/926 <br> https://www.w3.org/2026/10/30-webdriver-minutes.html |

#### The 7 Tests Added in Interop 2025 (`interop#809`)

In https://github.com/web-platform-tests/interop/issues/809, the working group expanded the carried-over Interop 2024 Pointer and Mouse Events suite with exactly seven automated tests:

1. `pointerevents/pointerevent_lostpointercapture_for_disconnected_node.html`
2. `pointerevents/pointerevent_lostpointercapture_remove_setcapture_node.html`
3. `pointerevents/pointerevent_pointer_boundary_events_after_removing_last_over_element.html`
4. `pointerevents/pointerevent_pointerout_no_pointer_movement.html`
5. `uievents/mouse/mousemove_after_mouseover_target_removed.html`
6. `pointerevents/pointerevent_pointerrawupdate.html`
7. `pointerevents/pointerevent_setpointercapture_inactive_button_mouse.html`

An eighth candidate — `pointerevents/pointerevent_click_on_chorded_mouse_button.tentative.html` — was crossed out and deferred pending `w3c/pointerevents#530`.

#### Why Mobile Touch Still Lags in Interop CI

Two documented engineering bottlenecks prevented touch/pen WPT tests from joining Interop 2023–2025:

1. **Firefox TestDriver Process Boundary (`interop#926`, March 2025)**: Mozilla engineer Masayuki Nakano reported in https://github.com/web-platform-tests/interop/issues/926 that Firefox's TestDriver did not synthesize touch events in the parent process, blocking realistic multi-pointer `preventDefault()` and compositor-level testing in Interop.
2. **WebDriver `performActions` Tick Completion Semantics on iOS (`w3c/webdriver#1970`, Oct 2026)**: In Interop 2027 proposal https://github.com/web-platform-tests/interop/issues/1427, `@jgraham` proposed *"Pointer Events for Mobile"* and `@gsnedders` flagged `w3c/webdriver#1970` (discussed at TPAC 2026 on Oct 30: https://www.w3.org/2026/10/30-webdriver-minutes.html) — specifically, iOS `performActions` ambiguity over *"What counts as 'the DOM events generated by the last invocation of the dispatch tick actions steps'?"*.

---

### 14.1.4 Key WPT-Documented Cross-Browser Divergences & Resolutions

| Edge Case | Historical Divergence | Normative Resolution / Current Status | Verification / Tracking |
| :--- | :--- | :--- | :--- |
| **`setPointerCapture()` on detached element** | Inconsistent silent failure vs wrong exception across engines when called on a node not connected to the active document | Throws `InvalidStateError` `DOMException` if element is disconnected; throws `NotFoundError` `DOMException` if `pointerId` does not match an active pointer. Removing the capturing node from the DOM during capture fires `lostpointercapture`. | https://www.w3.org/TR/pointerevents3/ <br> `pointerevent_lostpointercapture_for_disconnected_node.html` |
| **`lostpointercapture` vs `click` ordering** | Spec formerly contradicted itself (*"`click` SHOULD fire before `lostpointercapture`"* vs immediately clearing pending capture after `pointerup`/`pointercancel`). Chromium fired `click` first; Gecko & WebKit fired `lostpointercapture` first. | Resolved to fire **`lostpointercapture` before `click`**. Furthermore, `click`, `auxclick`, and `contextmenu` are explicitly excluded from invoking the *process pending pointer capture* steps. | https://github.com/w3c/pointerevents/issues/357 |
| **`click` target during/after capture** | Disagreement over whether `click` fires at the capture target element vs the lowest common ancestor of `pointerdown`/`pointerup` hit-test targets | Tested via `pointerevent_click_during_capture.html?mouse-auxclick`; captured pointer routes `pointerup` and `click` semantics per Pointer Events L3 `click` target determination rules. | https://www.w3.org/TR/pointerevents3/ |
| **Boundary events after DOM node removal** | When the hovered element was removed mid-interaction, Safari fired `pointerout`/`pointerleave` on the orphaned removed node instead of the ex-parent/next hit-test element. `pointerevent_after_target_removed.html` and `pointerevent_pointerout_no_pointer_movement.html` conflicted. | Spec aligned via `w3c/pointerevents#457` and `#487`; both tests harmonized and included in Interop 2025 (`interop#380`, `interop#809`). | https://github.com/web-platform-tests/interop/issues/380 <br> https://github.com/web-platform-tests/interop/issues/809 |
| **`pointercancel` vs `lostpointercapture` ordering** | Event sequence during stream suppression (e.g., browser taking over touch scroll or drag-and-drop) | Normative suppression sequence MUST execute strictly in order: **(1)** `pointercancel` -> **(2)** `pointerout` -> **(3)** `pointerleave` -> **(4)** implicit pointer capture release (`lostpointercapture`). *(Note: in the May 6, 2026 PEWG report, drag-and-drop initiation subtest showed Chrome/Firefox PASS, Safari NOTRUN.)* | https://w3c.github.io/pointerevents/ <br> https://w3c.github.io/pointereventswg/implementation-reports/wpt-pointerevents-2026-05-06.html |
| **`setPointerCapture()` capturing legacy mouse events** | Firefox historically redirected legacy `mousemove`/`mouseup` compatibility events to the capture target alongside pointer events; Chrome did not. | Interop 2023–2025 worked to align capture target routing with Pointer Events L3. | https://www.w3.org/TR/pointerevents3/ |
| **`preventDefault()` on primary `pointerdown`** | Developers frequently assume `preventDefault()` cancels all mouse events | Sets the internal `PREVENT MOUSE EVENT` flag, suppressing compatibility **`mousedown`**, **`mousemove`**, and **`mouseup`** — it does **NOT** suppress boundary events (`mouseover`, `mouseenter`, `mouseout`, `mouseleave`). | https://www.w3.org/TR/pointerevents3/ |
| **Mouse `pointerId` constancy** | Tests assumed mouse `pointerId` was permanently `1` across separate commands | PEWG clarified (per `interop#809`) that a mouse's `pointerId` does **not** have to remain constant across separate WebDriver `actions.send()` invocations. | https://github.com/web-platform-tests/interop/issues/809 |
| **`click`, `auxclick`, `contextmenu` as `PointerEvent`** | Historically fired `MouseEvent` in Firefox and Safari while Chrome upgraded in v92 | **Chrome/Edge 92**, **Firefox 129** (incl. Firefox Android 129), **Safari 18.2** (Dec 9, 2024; incl. `el.click()`). **iOS Safari gap**: `click` and `auxclick` are `PointerEvent` on iOS 18.2, but **`contextmenu` remains unsupported on Safari on iOS / iOS WebView** (MDN updated Oct 26, 2026). | https://developer.mozilla.org/en-US/docs/Web/API/Element/click_event <br> https://developer.mozilla.org/en-US/docs/Web/API/Element/contextmenu_event <br> https://webkit.org/blog/16301/webkit-features-in-safari-18-2/ |
| **`getCoalescedEvents()` & `getPredictedEvents()`** | Previously missing in Safari; `getCoalescedEvents()` originally exposed in insecure HTTP contexts in Chrome | `getCoalescedEvents()` / `getPredictedEvents()` baseline as of Safari & Safari iOS **18.2** (Chrome **58** / **77**, Firefox **59** [partial Android 79] / **89**). Pointer Events L3 added `[SecureContext]` to `getCoalescedEvents()` (`w3c/pointerevents#472`); **Chrome 129** (Sep 17, 2024) removed it from insecure contexts after M117 Beta telemetry showed only ~`0.00008%` of page visits (~`0.00003%` Windows). *(Note: `getPredictedEvents()` is NOT marked `[SecureContext]` in the L3 WebIDL snippet.)* | https://developer.chrome.com/release-notes/129 <br> https://issues.chromium.org/40928769 <br> https://groups.google.com/a/chromium.org/g/blink-dev/c/eQ5cQA-Fz30 <br> https://github.com/w3c/pointerevents/issues/472 |

---

## 14.2 Touch & Pointer Gesture Testing & Automation Internals

### 14.2.1 Why Synthetic DOM Events Fail to Test Real Gestures

Dispatching `element.dispatchEvent(new PointerEvent("pointerdown", ...))` or `new TouchEvent("touchstart", ...)` enters the browser **at the very end** of the input pipeline — directly on the Blink/Gecko/WebKit main-thread DOM event dispatcher — completely bypassing the OS digitizer, browser process, compositor thread, and hit-test engine.

```
Real / Automated Input:
  [OS / Driver] -> [Browser Process] -> [Compositor Thread (touch-action, passive check, native scroll/fling)]
        -> [Hit Testing + Touch Adjustment] -> [Main Thread DOM Events + Implicit Capture + Compat Mouse + Activation]

Synthetic DOM Event (dispatchEvent):
  [JS Script] -------------------------------------------------------------------> [Main Thread DOM Events ONLY]
```

**Ten concrete behaviors synthetic DOM events fail to reproduce:**

1. **`isTrusted` is `false`**: Guards checking `event.isTrusted` reject them, and browser default actions tied to trusted input do not run.
2. **No compositor `touch-action` enforcement**: Setting `touch-action: pan-y` or forgetting `touch-action: none` has zero effect on synthetic `pointermove` streams; tests will never observe the real browser cancelling a horizontal drag with `pointercancel` when the user drifts vertically.
3. **No passive event listener intervention**: Calling `e.preventDefault()` inside a document/window `touchstart`/`touchmove` listener behaves differently from real browsers that default root-level touch listeners to `{ passive: true }` (WICG intervention) and suppress cancellation warnings/scroll locking.
4. **No implicit touch pointer capture**: On real touch input, browsers automatically attach implicit pointer capture to the `pointerdown` target until `pointerup`/`pointercancel`. Synthetic `PointerEvent` dispatch does not establish capture unless the test manually calls `setPointerCapture()` (which itself rejects fake `pointerId`s with `NotFoundError` because no active pointer exists in the user agent!).
5. **No native scroll, fling, overscroll bounce, or CSS scroll-snap**: Synthetic events will never move `scrollTop`/`scrollLeft`, trigger momentum inertia, emit `scrollend`, or cause rubber-banding on iOS Safari.
6. **No OS double-tap zoom or pinch-to-zoom**: Visual Viewport scaling (`window.visualViewport.scale`) remains untouched.
7. **No touch adjustment (fuzzing)**: Mobile browsers expand touch contact geometry (`width`/`height`) to snap ambiguous taps to nearby interactive controls (`<button>`, `<a>`). Synthetic events only target the single element you pass to `.dispatchEvent()`.
8. **No compatibility mouse event synthesis or `click` generation**: Dispatching `pointerdown` + `pointerup` or `touchstart` + `touchend` will not synthesize `mousedown`/`mouseup`/`click` or trigger legacy ghost-click races.
9. **No HTML User Activation**: Per HTML §6.4, only *trusted* activation-triggering events update `navigator.userActivation`; synthetic events cannot unlock `AudioContext`, `requestFullscreen()`, `window.open()`, or `navigator.clipboard`.
10. **Constructor portability & coalescing gaps**: `getCoalescedEvents()` returns empty unless artificially passed via `PointerEventInit.coalescedEvents`. Worse, **WebKit throws `"Illegal constructor"` on `new Touch()`** in Playwright WebKit (reported in https://github.com/microsoft/playwright/issues/2903), and **Firefox does not expose `Touch`/`TouchEvent` interfaces at all** unless touch emulation (`hasTouch: true` / touch hardware) is enabled.

---

### 14.2.2 W3C WebDriver Classic & WebDriver BiDi `input.performActions`

Both **W3C WebDriver Classic** (Section 15, Actions — WD Nov 26, 2026: https://www.w3.org/TR/webdriver2/) and **W3C WebDriver BiDi** (`input.performActions` — WD Nov 2026: https://www.w3.org/TR/webdriver-bidi/, MDN reference updated Jun 17, 2026: https://developer.mozilla.org/en-US/docs/Web/WebDriver/Reference/BiDi/Modules/input/performActions, full support in Chrome 126+) inject input through the browser's automation pipeline using a **synchronous tick-based action matrix**.

- **Input source types**: `"none"` (null/pause), `"key"`, `"pointer"`, `"wheel"`.
- **Parallel ticks**: Each source entry provides an array of actions; index `i` across *all* sources executes concurrently in **tick `i`**. The duration of tick `i` equals the **maximum `duration`** among all actions in that tick (shorter actions wait at tick end before tick `i + 1` begins).
- **Classic endpoints**: `POST /session/{session id}/actions` (Perform Actions) and `DELETE /session/{session id}/actions` (Release Actions).
- **BiDi commands**: `input.performActions` (`params: { context, actions }`) and `input.releaseActions`. Additionally, the BiDi `emulation` module specifies emulated `maxTouchPoints` steps (https://developer.mozilla.org/en-US/docs/Web/WebDriver/Reference/BiDi/Modules/emulation).
- **Automation signal**: `navigator.webdriver` returns `true` when the browser is under WebDriver control.

#### Pointer Source Parameters & Per-Action Properties

| Field | Applies To | Type / Range | Notes |
| :--- | :--- | :--- | :--- |
| `parameters.pointerType` | Pointer source header | `"mouse" \| "pen" \| "touch"` | Defaults to `"mouse"` if omitted |
| `type` (inner action) | Each tick item | `"pause"`, `"pointerDown"`, `"pointerUp"`, `"pointerMove"` | *Note on `pointerCancel`*: Historically appeared in early WebDriver drafts, but MDN's current WebDriver BiDi `input.performActions` reference omits `"pointerCancel"` from accepted inner pointer action types (see §14.5 gap note). |
| `button` | `pointerDown`, `pointerUp` | Non-negative integer | `0` = primary (touch contact / left mouse), `1` = middle, `2` = secondary |
| `x`, `y` | `pointerMove` | Numbers (CSS pixels) | Interpreted relative to `origin` |
| `origin` | `pointerMove` | `"viewport" \| "pointer" \| { type: "element", element: { sharedId } }` | In Classic, element origin uses the W3C element identifier key rather than BiDi `sharedId`. |
| `duration` | `pointerMove`, `pause` | Non-negative integer (ms) | Moves are interpolated smoothly across `duration` at a browser-defined cadence (typically aligned to display/rAF frames). |
| `width`, `height` | `pointerDown`, `pointerMove` | Non-negative integer (CSS px) | Contact geometry dimensions |
| `pressure` | `pointerDown`, `pointerMove` | Float `0.0` – `1.0` | Normalized contact pressure |
| `tangentialPressure` | `pointerDown`, `pointerMove` | Float `-1.0` – `1.0` | Barrel / airbrush pressure |
| `twist` | `pointerDown`, `pointerMove` | Integer `0` – `359` (deg) | Clockwise rotation around major axis |
| `altitudeAngle` | `pointerDown`, `pointerMove` | Float `0.0` – `π/2` (rad) | Elevation angle above surface plane (spherical) |
| `azimuthAngle` | `pointerDown`, `pointerMove` | Float `0.0` – `2π` (rad) | Azimuth around Z axis (spherical) |
| `tiltX`, `tiltY` | `pointerDown`, `pointerMove` | Integer `-90` – `90` (deg) | Present in WebDriver Classic / PointerEvents; notably, MDN's BiDi `input.performActions` table documents `altitudeAngle`/`azimuthAngle` rather than `tiltX`/`tiltY` (verify target remote end CDDL; see §14.5). |

#### Example: WebDriver BiDi Two-Finger Pinch-Out Across 4 Parallel Ticks

```json
{
  "id": 1,
  "method": "input.performActions",
  "params": {
    "context": "browsing-context-id",
    "actions": [
      {
        "type": "pointer",
        "id": "finger1",
        "parameters": { "pointerType": "touch" },
        "actions": [
          { "type": "pointerMove", "duration": 0, "origin": "viewport", "x": 180, "y": 300 },
          { "type": "pointerDown", "button": 0, "width": 24, "height": 24, "pressure": 0.6 },
          { "type": "pointerMove", "duration": 250, "origin": "viewport", "x": 80, "y": 300, "width": 24, "height": 24, "pressure": 0.6 },
          { "type": "pointerUp", "button": 0 }
        ]
      },
      {
        "type": "pointer",
        "id": "finger2",
        "parameters": { "pointerType": "touch" },
        "actions": [
          { "type": "pointerMove", "duration": 0, "origin": "viewport", "x": 220, "y": 300 },
          { "type": "pointerDown", "button": 0, "width": 24, "height": 24, "pressure": 0.6 },
          { "type": "pointerMove", "duration": 250, "origin": "viewport", "x": 320, "y": 300, "width": 24, "height": 24, "pressure": 0.6 },
          { "type": "pointerUp", "button": 0 }
        ]
      }
    ]
  }
}
```

---

### 14.2.3 Chromium DevTools Protocol (CDP) & Device Mode Divergences

CDP provides both **low-level per-frame touch injection** and **browser-side synthetic gesture generators** (references: https://chromedevtools.github.io/devtools-protocol/tot/Input, Go typed bindings mirroring protocol JSON at https://pkg.go.dev/github.com/chromedp/cdproto/input and https://pkg.go.dev/github.com/chromedp/cdproto/emulation, https://github.com/chromedp/cdproto/blob/master/emulation/emulation.go).

#### Key `Input.*` & `Emulation.*` Commands

| CDP Method | Core Parameters & Verified Constraints / Defaults |
| :--- | :--- |
| **`Input.dispatchTouchEvent`** | `type`: `"touchStart" \| "touchMove" \| "touchEnd" \| "touchCancel"`. **Strict invariant**: `"touchStart"` and `"touchMove"` MUST contain `>= 1` `TouchPoint`; `"touchEnd"` and `"touchCancel"` MUST NOT contain `touchPoints` (for multi-finger sequential lift, pass only the remaining active points in `touchMove`/`touchStart` or check Chromium's diff-based `changedTouches` generation — CDP generates one event per changed point relative to the previous call). Optional `modifiers` bitfield (`Alt=1`, `Ctrl=2`, `Meta=4`, `Shift=8`), `timestamp` (`TimeSinceEpoch`, UTC seconds). |
| **`Input.TouchPoint`** (struct) | `x`, `y` (CSS px); optional `radiusX`/`radiusY` (default `1.0`), `rotationAngle` (default `0.0`), `force` (default `1.0`), `tangentialPressure` (`[-1, 1]`, default `0`), `tiltX`/`tiltY` (`[-90, 90]` deg, default `0`), `twist` (`[0, 359]` deg, default `0`), `id` (unique numeric ID tracking a finger across events). |
| **`Input.synthesizePinchGesture`** | `x`, `y` (CSS px focal point), `scaleFactor` (`> 1.0` zoom in, `< 1.0` zoom out), `relativeSpeed` (px/s, default `800`), `gestureSourceType` (`"default" \| "touch" \| "mouse"`). |
| **`Input.synthesizeScrollGesture`** | `x`, `y`, `xDistance`, `yDistance`, `xOverscroll`, `yOverscroll`, `preventFling` (default `true`), `speed` (px/s, default `800`), `gestureSourceType`, `repeatCount` (default `0`), `repeatDelayMs` (default `250`), `interactionMarkerName`. |
| **`Input.synthesizeTapGesture`** | `x`, `y`, `duration` (ms, default `50`), `tapCount` (default `1`), `gestureSourceType`. |
| **`Input.emulateTouchFromMouseEvent`** | Converts mouse input in DIP coordinates into touch events; supports only `"none"`, `"left"`, and `"right"` button values. |
| **`Emulation.setTouchEmulationEnabled`** | `enabled` (boolean), optional `maxTouchPoints` (integer). |
| **`Emulation.setEmitTouchEventsForMouse`** | `enabled` (boolean), optional `configuration` (`"mobile" \| "desktop"`). |

```js
// Multi-touch pinch sequence via CDP session (Chromium only)
await cdp.send("Input.dispatchTouchEvent", {
  type: "touchStart",
  touchPoints: [
    { x: 180, y: 300, id: 1, radiusX: 12, radiusY: 12, force: 0.5 },
    { x: 220, y: 300, id: 2, radiusX: 12, radiusY: 12, force: 0.5 },
  ],
});
await cdp.send("Input.dispatchTouchEvent", {
  type: "touchMove",
  touchPoints: [
    { x: 110, y: 300, id: 1, radiusX: 12, radiusY: 12, force: 0.5 },
    { x: 290, y: 300, id: 2, radiusX: 12, radiusY: 12, force: 0.5 },
  ],
});
// touchEnd MUST pass an empty touchPoints array when lifting all fingers
await cdp.send("Input.dispatchTouchEvent", {
  type: "touchEnd",
  touchPoints: [],
});
```

#### Where Chrome DevTools Device Mode Diverges from Real Android Devices

Per Chrome's Device Mode documentation (https://developer.chrome.com/docs/devtools/device-mode) and practical testing measurements:

- **Desktop engine & compositor, not Android Chrome / WebView**: Emulation executes desktop Blink, desktop GPU rasterization, desktop font metrics, and the host OS's compositor rather than Android's `InputDispatcher`, SurfaceFlinger, or real Chromium Android overscroll glow/stretch effects.
- **No dynamic browser chrome / URL bar resizing**: Real mobile browsers dynamically shrink and expand the top/bottom toolbar during scroll, mutating `innerHeight`, `100dvh`, and `visualViewport.height` mid-gesture.
- **Digitizer hardware & sampling cadence**: Missing real 60/120/240 Hz capacitive touch controller sampling, VSync coalescing, hardware jitter, finger roll/contact-ellipse deformation, and kernel palm rejection.
- **OS gesture navigation absent**: No Android predictive back-swipe from left/right screen edges (`edgeSwipeThreshold`), no iOS bottom home-indicator bar conflict.
- **`navigator.maxTouchPoints` quirk**: Some DevTools emulation profiles/setups default `maxTouchPoints` to `1` unless explicitly overridden via `Emulation.setTouchEmulationEnabled({ enabled: true, maxTouchPoints: 5 })`, tripping multi-touch feature checks.
- **CDP round-trip timing distortion**: Driving `Input.dispatchTouchEvent` frame-by-frame over WebSocket in headless Chromium incurs **~30 ms per CDP round-trip** — inadvertently stretching a 10-step "fast swipe" into a ~300 ms slow drag that fails velocity thresholds unless timestamps are explicitly supplied or `synthesizeScrollGesture` (which runs inside the browser process) is used!

---

### 14.2.4 Playwright Touch Limitations

Playwright exposes a minimal `Touchscreen` API (https://playwright.dev/docs/api/class-touchscreen):

- A browser context **must** be created with `hasTouch: true` (`browser.newContext({ hasTouch: true })`); calling `page.touchscreen.tap(x, y)` without it throws an error.
- **`Touchscreen` intentionally implements only single-point `tap(x, y)`** (dispatches `touchstart` + `touchend` at main-frame CSS pixel coordinates). There is **no built-in `touchscreen.down()`, `touchscreen.move()`, `touchscreen.up()`, swipe, touch drag, or multi-touch pinch/rotate API**.
- In long-running feature request **Playwright `#2903`** (https://github.com/microsoft/playwright/issues/2903), maintainer `yury-s` confirmed there were no plans to add full native touch gesture emulation beyond `tap()`. Follow-up **Playwright `#39043`** (January 2026, https://github.com/microsoft/playwright/issues/39043) was likewise closed when Playwright retired its `P3-collecting-feedback` label.
- **Workarounds & trade-offs**:
  - *Chromium*: Open a `CDPSession` (`context.newCDPSession(page)`) and call `Input.dispatchTouchEvent` (watch the ~30 ms/event round-trip latency when asserting swipe velocity — pass synthetic `timestamp` values or use `Input.synthesizeScrollGesture` / `Input.synthesizePinchGesture`).
  - *Firefox & WebKit*: CDP is unavailable. Engineers must fall back to either synthetic DOM event dispatch (untrusted, fails on `new Touch()` in WebKit) or switch to WebDriver/Appium/native harnesses for real compositor-level touch verification.

---

### 14.2.5 Native Mobile Test Harnesses

For high-fidelity verification of Safari on iOS, Chrome on Android, and embedded WebViews, teams use native OS instrumentation (directly or bridged via Appium / WebDriverAgent / UiAutomator2):

#### Apple XCUITest / XCUIAutomation & iOS Simulator

Reference: https://developer.apple.com/documentation/xcuiautomation/xcuielement

- Operates on `XCUIElement` and `XCUICoordinate` (created via `element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))`).
- Built-in gesture methods:
  - `tap()`, `doubleTap()`, `twoFingerTap()`, `tap(withNumberOfTaps:numberOfTouches:)`
  - `press(forDuration:thenDragTo:)` (and velocity variants)
  - `swipeLeft()`, `swipeRight()`, `swipeUp()`, `swipeDown()` (with optional `velocity: XCUIGestureVelocity` in px/s)
  - `pinch(withScale:velocity:)` (`scale > 1` zoom in, `0 < scale < 1` zoom out)
  - `rotate(_:withVelocity:)` (radians and rad/s)

```swift
// XCUITest multi-touch & drag examples against a Safari / WKWebView canvas
let webView = app.webViews.firstMatch
let start = webView.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.5))
let end   = webView.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5))

start.press(forDuration: 0.05, thenDragTo: end)
webView.pinch(withScale: 2.0, velocity: 1.5)
webView.rotate(.pi / 4, withVelocity: 1.0)
```

- **iOS Simulator fidelity & quirks**:
  - *Strengths*: Runs **real WebKit** (same layout, compositor, JavaScriptCore, and touch/pointer event pipeline as iOS Safari) and supports attaching Safari Web Inspector (`Develop -> Simulator`).
  - *Divergences*: Runs on the macOS host CPU/GPU with host display timing; lacks physical capacitive digitizer noise/latency, real Force Touch / 3D Touch / Apple Pencil tilt & pressure hardware, cellular/biometric peripherals, and arbitrary asymmetric interactive multi-touch (manual Simulator gestures are constrained to `Option` symmetric pinch and `Option+Shift` parallel pan).

#### Android Native Instrumentation Harnesses

| Tool / Layer | Scope & Synchronization | Multi-Touch? | Key APIs & Known Quirks | Source |
| :--- | :--- | :--- | :--- | :--- |
| **`Instrumentation.sendPointerSync(MotionEvent)`** | Injects into windows owned by the instrumented app; blocks synchronously until processed | **Yes** (full manual control) | Construct multi-touch sequences with `MotionEvent.obtain(...)` passing `MotionEvent.PointerProperties[]` (`id`, `toolType`) and `MotionEvent.PointerCoords[]` (`x`, `y`, `pressure`, `size`, `touchMajor`, `touchMinor`, `orientation`) across `ACTION_DOWN` -> `ACTION_POINTER_DOWN` -> `ACTION_MOVE` -> `ACTION_POINTER_UP` -> `ACTION_UP`. | https://developer.android.com/reference/android/app/Instrumentation <br> https://developer.android.com/reference/android/view/MotionEvent |
| **Espresso (`ViewActions`)** | In-process; auto-synchronizes with Android UI thread & `IdlingResource` | Via custom `ViewAction` / `MotionEvents` | Built-ins: `click()`, `swipeLeft()`, `swipeRight()`, `swipeUp()`, `swipeDown()`, `GeneralSwipeAction`. **Edge-to-edge quirk (`android-test#2196`)**: on **API >= 32**, `ViewActions.swipeRight()` on an edge-to-edge `ViewPager2` triggers Android's **system back gesture** instead of swiping the pager! | https://github.com/android/android-test/issues/2196 |
| **UiAutomator (`UiObject2`)** | Out-of-process / cross-app (can automate Chrome & system UI) | **Yes** (`pinchOpen`/`pinchClose`) | Exposes `drag(Point dest, int speed)`, `pinchOpen(float percent, int speed)`, `pinchClose(float percent, int speed)` (`speed` in px/s). | https://android.googlesource.com/platform/frameworks/uiautomator/+/android-support-test/src/main/java/android/support/test/uiautomator/UiObject2.java |
| **`adb shell input`** | Shell CLI over ADB (`input [<source>] [-d DISPLAY_ID] <command> [<arg>...]`) | **No** (single-pointer only; multi-touch requires raw `/dev/input/eventX` `sendevent`, instrumentation, or UiAutomator) | Sources: `touchscreen`, `stylus`, `mouse`, `touchpad`, `touchnavigation`, `keyboard`, `dpad`, `gamepad`, `joystick`, `trackball`. Commands: `tap <x> <y>`, `swipe <x1> <y1> <x2> <y2> [duration(ms)]` (triggers fling inertia unless held at end), `draganddrop <x1> <y1> <x2> <y2> [duration(ms)]`, `motionevent <DOWN\|UP\|MOVE\|CANCEL> <x> <y>`. | Android platform `input` shell utility |

```kotlin
// Android multi-touch ACTION_POINTER_DOWN construction via MotionEvent.obtain
val props = arrayOf(
    MotionEvent.PointerProperties().apply { id = 0; toolType = MotionEvent.TOOL_TYPE_FINGER },
    MotionEvent.PointerProperties().apply { id = 1; toolType = MotionEvent.TOOL_TYPE_FINGER },
)
val coords = arrayOf(
    MotionEvent.PointerCoords().apply { x = 300f; y = 600f; pressure = 0.8f; size = 0.2f },
    MotionEvent.PointerCoords().apply { x = 700f; y = 600f; pressure = 0.8f; size = 0.2f },
)
val action = MotionEvent.ACTION_POINTER_DOWN or (1 shl MotionEvent.ACTION_POINTER_INDEX_SHIFT)
val ev = MotionEvent.obtain(
    downTime, eventTime, action, 2, props, coords,
    /* metaState = */ 0, /* buttonState = */ 0,
    /* xPrecision = */ 1f, /* yPrecision = */ 1f,
    /* deviceId = */ 0, /* edgeFlags = */ 0,
    InputDevice.SOURCE_TOUCHSCREEN, /* flags = */ 0,
)
instrumentation.sendPointerSync(ev)
ev.recycle()
```

#### Automation Protocol Comparison Matrix

| Dimension | Synthetic DOM (`dispatchEvent`) | WebDriver Classic / BiDi `performActions` | CDP `Input.dispatchTouchEvent` | Playwright `touchscreen.tap()` | XCUITest / Android Instrumentation |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `event.isTrusted` | `false` | `true` | `true` | `true` | `true` |
| Compositor `touch-action` | No | Yes (engine-dependent; see FF `#926`) | Yes | Yes (tap only) | Yes (full native) |
| Native scroll / fling / snap | No | Engine-dependent | Yes (`synthesizeScrollGesture`) | No | Yes |
| Multi-touch pinch / rotate | Fake only | Yes (parallel pointer sources) | Yes (`touchPoints[]` / `synthesizePinchGesture`) | **No** | Yes |
| Cross-engine portability | All (except `new Touch()` WebKit) | Chrome, Firefox, Safari (mobile WIP) | **Chromium only** | Chrome, Firefox, Safari | Platform-specific |
| Grants HTML user activation | No | Yes | Yes | Yes | Yes |
| OS gesture navigation / chrome resize | No | No (desktop) / Partial (mobile) | No | No | **Yes** |

---

## 14.3 Security, Privacy, User Activation & Fingerprinting

### 14.3.1 HTML User Activation Model (§6.4)

Originating from Mustaq Ahmed's **User Activation v2 (UAv2)** redesign shipped in Chrome 72 (https://github.com/mustaqahmed/user-activation-v2, https://github.com/whatwg/html/issues/1903), the **HTML Living Standard §6.4 *Tracking user activation*** (https://html.spec.whatwg.org/multipage/interaction.html; MDN guide: https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/User_activation; WebKit explainer by Marcos Caceres, Feb 15, 2023: https://webkit.org/blog/13862/the-user-activation-api/) standardizes how browsers gate sensitive APIs on genuine user interaction.

The read-only `navigator.userActivation` object (`UserActivation` interface, https://developer.mozilla.org/en-US/docs/Web/API/UserActivation) reached **Baseline in November 2023**: **Chrome 72**, **Edge 79**, **Safari 16.4**, **Firefox 120**.

#### Per-`Window` Internal State & Three Activation Modes

Every `Window` maintains three internal state variables:
- `last activation timestamp`: `DOMHighResTimeStamp` — initialized to `+∞` (never activated); reset to `-∞` when consumed.
- `has sticky activation`: boolean — initialized to `false`; transitions monotonically to `true` upon first activation and stays `true` for the document's lifetime.
- `has history-action activation`: boolean — initialized to `false`; has **no expiry timer**, cleared only when consumed by history manipulation.

| Activation State | Exposed Property | Lifetime / Expiry | Representative Gated APIs |
| :--- | :--- | :--- | :--- |
| **Sticky activation** | `navigator.userActivation.hasBeenActive` | Permanent until reload/navigation (never consumed) | `beforeunload` confirmation prompt, `Navigator.vibrate()`, `VirtualKeyboard.show()`, media / `AudioContext` autoplay, `clipboardchange` |
| **Transient activation** (checked or consumed) | `navigator.userActivation.isActive` | Short UA-defined timer — deliberately unexposed to JS per HTML spec (WebKit notes *"a few seconds, maybe"*); Gecko `dom.user_activation.transient.timeout` defaults to **`5000` ms** (https://bugzilla.mozilla.org/show_bug.cgi?id=1509933); Chromium uses ~5 s (see §14.5 gap note on exact C++ symbol). Reset immediately by **activation-consuming** APIs. | **Gated / consuming**: `window.open()`, `Element.requestFullscreen()`, `Element.requestPointerLock()`, `Clipboard.read()` / `write()`, `Navigator.share()`, `Notification.requestPermission()`, `PaymentRequest.show()`, `showOpenFilePicker()`, `getDisplayMedia()`, `XRSystem.requestSession()` |
| **History-action activation** | *(internal)* | Until consumed (no timer) | Guards `history.back()` / `go()` anti-trap / back-button hijacking protections |

#### Asymmetric Frame-Tree Propagation

- **Activation notification**: When a user activates `Window W`, activation propagates to `W`, its **ancestor** browsing contexts (so clicking inside a third-party `<iframe>` activates the parent page too), and **same-origin** frames as specified — it does **not** grant activation to *other* cross-origin sibling or child iframes (preventing a first-party click from unlocking popups in an embedded third-party ad iframe).
- **Activation consumption**: Calling an activation-consuming API (e.g., `window.open()` or `navigator.share()`) resets `last activation timestamp` to `-∞` across **all inclusive descendant browsing contexts** of the top-level traversable — preventing an attacker from spawning multiple popups across sibling iframes from a single tap.

#### The EXACT List of Activation-Triggering Input Events

Per HTML §6.4 (confirmed verbatim in the WebKit User Activation API guide, https://webkit.org/blog/13862/the-user-activation-api/), an event is an **activation-triggering input event** *only if* `event.isTrusted === true` **and** its `type` matches one of these **exact five** cases:

1. **`"keydown"`** — provided the key is neither `Escape` (`Esc`) nor a shortcut key reserved by the user agent/OS;
2. **`"mousedown"`**;
3. **`"pointerdown"`** — **ONLY when `event.pointerType === "mouse"`**;
4. **`"pointerup"`** — **ONLY when `event.pointerType !== "mouse"`** (i.e., `"touch"` and `"pen"`);
5. **`"touchend"`**.

> **Classic Touch Gesture Pitfall (`whatwg/html#7341`)**: **`touchstart` and `pointerdown` with `pointerType: "touch"` or `"pen"` do NOT trigger user activation!** The specification deliberately defers touch/pen activation until finger lift (`pointerup` / `touchend`) because a touch contact might be the start of a passive scroll or swipe rather than an intentional button press.
>
> As a result, code that triggers `requestFullscreen()`, `window.open()`, `navigator.share()`, `navigator.clipboard.writeText()`, or `audio.play()` inside a `pointerdown` handler **passes 100% of desktop mouse tests** and **silently fails or throws `NotAllowedError` on every phone, tablet, and stylus** (tracking discussion: https://github.com/whatwg/html/issues/7341).
>
> *Historical WebKit quirk*: WebKit previously encountered web-compat resistance when removing activation from `touchstart`, and its legacy `UserGestureIndicator` async forwarding timeout was historically as short as **1 second** (https://github.com/w3c/clipboard-apis/issues/75).

```js
// BAD: Succeeds on desktop mouse (pointerType === "mouse"), FAILS on touch & pen!
el.addEventListener("pointerdown", async () => {
  await el.requestFullscreen(); // NotAllowedError on touch/pen if no prior transient activation
});

// GOOD: Trigger activation-gated APIs on `click` or touch/pen `pointerup` / `touchend`
el.addEventListener("click", async () => {
  if (navigator.userActivation.isActive) {
    await el.requestFullscreen();
  }
});
```

---

### 14.3.2 `event.isTrusted`

Every DOM `Event` exposes the read-only, non-configurable boolean property `event.isTrusted`:
- **`true`** for events generated by the user agent from real hardware input, WebDriver Classic/BiDi `performActions`, CDP `Input.*`, or native OS instrumentation (`XCUITest`, `Instrumentation.sendPointerSync`).
- **`false`** for events created or dispatched by page scripts via `target.dispatchEvent(new PointerEvent(...))` or `HTMLElement.prototype.click()` (note: in Safari 18.2+, `el.click()` emits a `PointerEvent` with `isTrusted: false`).

Because `isTrusted` is an `[LegacyUnforgeable]` own property on `Event` instances, scripts cannot spoof it on real DOM event objects dispatched through `dispatchEvent()`. However, note that **accessibility tools and automation drivers do produce `isTrusted: true` events** — so `isTrusted` is a boundary against *in-page script synthesis*, not against OS-level bots.

---

### 14.3.3 Tapjacking & Clickjacking Defenses

Tapjacking tricks a user into tapping a sensitive UI control (permission prompt, payment confirmation, OAuth button) hidden underneath a visually deceptive transparent or floating overlay window.

#### Android Platform Defenses

References: OWASP MASTG (https://mas.owasp.org/MASTG-TEST-0035/, https://mas.owasp.org/MASTG-KNOW-0022/), Android 12 Behavior Changes (https://developer.android.com/about/versions/12/behavior-changes-all), Android Developers blog *"Untrusted touch events"* (https://medium.com/androiddevelopers/untrusted-touch-events-2c0e0b9c374c).

- **`MotionEvent.FLAG_WINDOW_IS_OBSCURED` (API 9+)**: Set when another visible window obscures the receiving window **at the exact touch coordinates**.
- **`MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED` (API 29 / Android 10+)**: Set when another visible window obscures *some portion* of the receiving window **without covering the touch coordinate itself** (detects partial-overlay attacks that leave a hole over the real "Allow" button while disguising surrounding prompt text).
- **View-level filtering**:
  - Declarative `android:filterTouchesWhenObscured="true"` or programmatic `view.setFilterTouchesWhenObscured(true)` drops touches marked `FLAG_WINDOW_IS_OBSCURED`.
  - Override `View.onFilterTouchEventForSecurity(MotionEvent)` to inspect *both* `FLAG_WINDOW_IS_OBSCURED` and `FLAG_WINDOW_IS_PARTIALLY_OBSCURED` for high-security views.
- **Android 12 (API 31) Untrusted Touch Blocking** *(enforced for ALL apps regardless of `targetSdkVersion`!)*:
  - Blocks pass-through touch events traversing a window owned by a **different app** (e.g., `TYPE_APPLICATION_OVERLAY` / `SYSTEM_ALERT_WINDOW` overlays or `Activity` windows with `FLAG_NOT_TOUCHABLE`).
  - **Pass-through exemptions**:
    1. Window-level `WindowManager.LayoutParams.alpha <= InputManager.getMaximumObscuringOpacityForTouch()`, whose default is **`0.8f`**, **with no other overlapping windows from the same app** (combined opacity check prevents stacking two 0.5-alpha windows to bypass the limit).
    2. Trusted overlay types such as `TYPE_ACCESSIBILITY_OVERLAY`.
    3. Hidden root view (`View.GONE`, `View.INVISIBLE`, `alpha = 0.0`, or removed via `removeView()`).
  - **`HIDE_OVERLAY_WINDOWS` permission (API 31+)**: Apps can declare `android.permission.HIDE_OVERLAY_WINDOWS` and call `Window.setHideOverlayWindows(true)` to forcibly suppress non-system `TYPE_APPLICATION_OVERLAY` windows over sensitive screens (e.g., WebViews rendering banking/payment consent).

#### Web Platform Defenses: `IntersectionObserver` v2

References: https://w3c.github.io/IntersectionObserver/v2/, https://web.dev/articles/intersectionobserver-v2, Interop proposals `#441` and `#1080`.

Standard `IntersectionObserver` v1 reports only geometric rectangle overlap — it returns `isIntersecting: true` even when a target button is covered by an `opacity: 0.99` cross-origin overlay or blurred by a CSS filter. **`IntersectionObserver` v2** adds occlusion verification:

```js
const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      // true ONLY if the browser can prove the target is unoccluded & undistorted
      sensitiveButton.disabled = !entry.isVisible;
    }
  },
  {
    trackVisibility: true,
    delay: 100, // MANDATORY: must be >= 100 ms when trackVisibility is true (throws otherwise)
  },
);
observer.observe(sensitiveButton);
```

- **Conservative false-negative contract**: `entry.isVisible` is forced to `false` if:
  - The effective transform is anything other than a 2D translation or proportional 2D upscaling;
  - Effective `opacity < 1.0`;
  - Any CSS `filter` applies in the containing block chain;
  - The compositor cannot guarantee the element is unoccluded by other content (including cross-origin `<iframe>` stacking contexts).
- **Mandatory throttle**: `delay >= 100` ms prevents expensive per-frame occlusion readbacks and mitigates timing side channels.
- **Browser support caveat (as of Dec 2026)**: **Chromium-only** — neither **Firefox** nor **Safari** implements `IntersectionObserver` v2 (`trackVisibility` / `isVisible`). Production cross-browser defenses must still pair `frame-ancestors` CSP / `X-Frame-Options` with COOP/CORP and confirmation UX.

---

### 14.3.4 Fingerprinting Surfaces & Privacy Mitigations

| Surface | API / Attribute | Privacy / Fingerprinting Risk | Engine & Standard Mitigations | Sources |
| :--- | :--- | :--- | :--- | :--- |
| **Touch point count** | `navigator.maxTouchPoints` | Distinguishes desktop (`0`), touch laptops (`10`/`20`), phones/tablets (`5`/`10`), styluses | • **Tor Browser & Firefox `privacy.resistFingerprinting`**: reports `0` on desktop.<br>• **Firefox 145 (Nov 10, 2025)**: Phase 2 anti-fingerprinting in **Private Browsing & ETP Strict mode** cuts trackable users almost in half and explicitly hides *"the number of simultaneous fingers your touchscreen supports"* *(community sources report bucketing to `0`/`1`/`5`; see §14.5 caveat)*.<br>• **Safari on iPadOS 13+ desktop mode**: sends `Macintosh` User-Agent *combined with* `maxTouchPoints === 5` (notorious anti-bot false-positive trap!). Safari 26.0 restricts known fingerprinting scripts across all browsing.<br>• **Brave**: per-eTLD+1, per-session deterministic noise ("farbling"). | https://developer.mozilla.org/en-US/docs/Web/API/Navigator/maxTouchPoints <br> https://blog.mozilla.org/en/firefox/fingerprinting-protections/ <br> https://fingerprint.com/blog/browser-anti-fingerprinting-techniques/ <br> https://safeguard.sh/resources/blog/browser-fingerprinting-explained-how-sites-identify-you-without-cookies-and-what-reduces-it |
| **Pointer & device IDs** | `PointerEvent.pointerId`, `persistentDeviceId` (PE L4) | Cross-session or cross-origin device tracking (especially paired active styluses) | • **`pointerId`**: ephemeral; PEWG clarified even mouse `pointerId` need not stay constant across sessions/commands.<br>• **`persistentDeviceId`** (Pointer Events L4): integer distinguishing multiple concurrent physical devices (e.g., two pens). `0` reserved for unidentifiable devices (and may start as `0` on `pointerdown` before hardware ID arrives). **Scoped to a single browsing session**; a fresh random ID is generated per session to prevent cross-session/cross-origin tracking. | https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/persistentDeviceId <br> https://www.w3.org/TR/pointerevents/ |
| **High-resolution event timestamps** | `Event.timeStamp` (`DOMHighResTimeStamp`) | Spectre / Meltdown speculative-execution timing channels; cross-event keystroke/touch micro-timing | **HR-TIME Level 3** (WD Nov 6, 2026) caps clock resolution and permits further coarsening + jitter:<br>• Spec max: `100 µs` (`0.1 ms`), or **`5 µs` (`0.005 ms`)** when `crossOriginIsolated` (COOP + COEP).<br>• See exact engine table immediately below! | https://www.w3.org/TR/hr-time-3/ <br> https://developer.mozilla.org/en-US/docs/Web/API/Event/timeStamp |
| **Raw / uncoalesced input streams** | `pointerrawupdate`, `getCoalescedEvents()` | Reveals exact hardware USB/Bluetooth/digitizer polling rate (e.g., 125 Hz vs 1000 Hz mouse vs 240 Hz screen) and sub-frame micro-tremors | • **`pointerrawupdate`**: `[SecureContext]` only (bubbles, composed, non-cancelable).<br>• **`getCoalescedEvents()`**: moved to **`[SecureContext]`** in Pointer Events L3; Chrome removed from insecure HTTP in **Chrome 129** (Sep 17, 2024). | https://developer.mozilla.org/en-US/docs/Web/API/Element/pointerrawupdate_event <br> https://github.com/w3c/pointerevents/issues/472 <br> https://developer.chrome.com/release-notes/129 |
| **Contact geometry, pressure, tilt & calibration** | `width`, `height`, `pressure`, `tangentialPressure`, `altitudeAngle`, `azimuthAngle`, `tiltX`, `tiltY`, `twist` | Distinguishes finger size, digitizer quantization steps, stylus model, and **factory calibration signatures** | Pointer Events L3 explicitly warns against exposing factory calibration information in its revision summary & Security/Privacy appendix. Gesture libraries computing velocity or touch identity must avoid assuming uniform quantization across devices. | https://www.w3.org/TR/pointerevents3/ |
| **Cross-origin iframe `setPointerCapture()` isolation** | `Element.setPointerCapture()` | Prevents a malicious embedded iframe from capturing pointer motion occurring outside its bounds across origins (or parent snooping into child iframe) | Capture can only target connected elements inside the capturing document; historical `whatwg/html#2259` also discussed a sandbox `allow-pointer-capture` flag. *(Note: exact verbatim cross-origin quote from PE3 Appendix not fetched — see §14.5.)* | https://github.com/whatwg/html/issues/2259 <br> https://www.w3.org/TR/pointerevents3/ |

#### Exact `Event.timeStamp` Resolution & Coarsening by Engine (HR-TIME L3 / MDN Sep 1, 2026)

> **Important Correction**: It is widely misquoted that Firefox matches Chrome at `100 µs`. Per MDN (updated Sep 1, 2026: https://developer.mozilla.org/en-US/docs/Web/API/Event/timeStamp), **Firefox defaults to `1 ms`**, matching Safari rather than Chrome!

| Specification / Browser | Standard Context | Cross-Origin Isolated (`COOP` + `COEP`) | Strict Anti-Fingerprinting Mode |
| :--- | :--- | :--- | :--- |
| **W3C HR-TIME L3 (ceiling)** | `0.1 ms` (`100 µs`) | `0.005 ms` (`5 µs`) | Engines may coarsen further + inject jitter |
| **Chrome / Chromium** | **`0.1 ms` (`100 µs`)** | **`0.005 ms` (`5 µs`)** | — |
| **Safari / WebKit** | **`1 ms`** | **`0.02 ms` (`20 µs`)** | — |
| **Firefox / Gecko** (`privacy.reduceTimerPrecision` default `true`) | **`1 ms`** | **`0.02 ms` (`20 µs`)** | `privacy.resistFingerprinting`: **`16.667 ms`** (60 Hz frame quantization, or `privacy.resistFingerprinting.reduceTimerPrecision.microseconds`, whichever is larger) |

*Gesture-engineering impact*: Under Firefox `privacy.resistFingerprinting` (`16.667 ms` ticks), consecutive `pointermove` or coalesced events frequently report **`dt === 0` ms**! Velocity estimators **must** guard against division-by-zero (`dt <= 0`) and apply windowed regression (e.g., recency-weighted least squares across `50–100 ms`) rather than naive single-step `dx / dt`.

#### Behavioral Biometrics ("Touch Dynamics") & Regulatory Context

Continuous authentication and anti-bot systems extract high-dimensional **"touch dynamics"** vectors from standard DOM pointer/touch events — including tap dwell duration, inter-tap flight intervals, pressure envelopes, swipe curvature/arc-length ratio, jerk, velocity, and acceleration profiles (e.g., recent 24-dimensional feature-vector research at https://arxiv.org/html/2604.09574v1; commercial anti-bot overview at https://www.geetest.com/en/article/behavioral-biometrics-bot-detection).

From a compliance perspective, passive collection of terminal/hardware signals for fingerprinting falls under strict privacy guidance in Europe and the UK:
- **EU EDPB Guidelines 2/2023** (v2.0 adopted October 7, 2024) clarifying the technical scope of ePrivacy Directive Article 5(3) over device fingerprinting and local state access.
- **UK ICO** storage and access / fingerprinting guidance (finalized April 29, 2026).

---

## 14.4 Independent Web Gesture Ecosystem & Classic Engineering Literature

### 14.4.1 React Aria (`@react-aria/interactions`) — Devon Govett's "Building a Button" Trilogy

Adobe's React Aria interaction hooks (`usePress`, `useHover`, `useFocusVisible`, `useFocusRing`) remain the canonical reference for accessible, cross-modality button/press engineering, documented in Devon Govett's seminal 3-part series:

1. **Part 1: Press Events** (Aug 11, 2020 — https://react-aria.adobe.com/blog/building-a-button-part-1):
   - Unifies mouse, touch, pen, keyboard (`Enter`/`Space`), and screen-reader **virtual clicks** into `usePress` (`onPressStart`, `onPressEnd`, `onPress`, exposing `pointerType: 'mouse' | 'pen' | 'touch' | 'keyboard' | 'virtual'`).
   - **Virtual click detection (VoiceOver / TalkBack)**: Identifies assistive-tech synthetic clicks via `event.detail === 0` (and legacy `mozInputSource` in Firefox) arriving with no preceding pointer, mouse, or keyboard event.
   - **Ghost click / mouse emulation deduplication**: Suppresses the synthetic mouse events fired after `touchend` so a single tap never double-invokes `onPress`.
   - **iOS 13 `pointerenter`/`pointerleave` bug**: Because early iOS Safari Pointer Events misreported boundary exits during drag-off-button, `usePress` performs **manual bounding-rect hit-testing** on `pointermove` and double-checks containment on `pointerup`.
   - **Cancellation & scroll safety**: Listens for `pointercancel` (scroll start, incoming OS notification, multitasking gesture) to cleanly terminate pressed visual state without firing `onPress`.
   - **iOS long-press text selection escape**: Setting `user-select: none` solely on the button element does **not** prevent iOS Safari from selecting *adjacent* page text during a long press. Workaround: dynamically apply `user-select: none` to the **entire document** on `touchstart`, and remove it after a short delay on release.
   - Ignores key-repeat (`event.repeat`) on `keydown` so holding `Enter`/`Space` doesn't spam press cycles.

2. **Part 2: Hover Interactions** (Aug 24, 2020 — https://react-aria.adobe.com/blog/building-a-button-part-2):
   - **Why CSS `:hover` and Media Queries fail**: Mobile browsers synthesize sticky `:hover` after a tap. Gating styles behind `@media (hover: hover)` or `(any-hover: hover)` fails on **hybrid devices** (Windows touch laptops, iPadOS 13.4+ with Magic Keyboard trackpad + touchscreen), where users dynamically switch between mouse and touch mid-session!
   - **iOS double-`pointerenter` bug**: On iOS, tapping an element fires `pointerenter` **twice** — once with `pointerType: "touch"`, and a second emulated `pointerenter` with **`pointerType: "mouse"`** right after `pointerup` and immediately before `focus`.
   - **The `50ms` global `pointerup` guard** *(frequently misremembered as `500ms`!)*: `useHover` attaches a **global `document`-level `pointerup` listener** that sets a module-wide `ignoreEmulatedMouseEvents` flag for **`50 ms`** after any touch `pointerup`. It *must* be attached globally on `document` (not per-element) because iOS **touch adjustment** can dispatch the emulated `pointerenter`/`focus` on a *nearby* button even when `pointerup` landed outside its bounds!

```js
// Distilled React Aria Part 2 pattern: global 50ms emulated-hover suppression
let ignoreEmulatedMouseEvents = false;

function handleGlobalPointerUp(e) {
  if (e.pointerType === "touch") {
    ignoreEmulatedMouseEvents = true;
    setTimeout(() => {
      ignoreEmulatedMouseEvents = false;
    }, 50); // Verified exact window from React Aria Part 2 blog post
  }
}

document.addEventListener("pointerup", handleGlobalPointerUp, true);

element.addEventListener("pointerenter", (e) => {
  if (e.pointerType === "touch" || ignoreEmulatedMouseEvents) return;
  // Genuine non-emulated hover start
});
```

3. **Part 3: Keyboard Focus Behavior** (Sep 8, 2020 — https://react-aria.adobe.com/blog/building-a-button-part-3):
   - **Safari `<button>` click focus omission**: Safari (per a WebKit bug open since 2008) does not move DOM focus to `<button>` on `mousedown`/`touchstart`; React Aria programmatically focuses the button and coordinates `preventDefault()`.
   - **Firefox iframe focus quirk**: On the very first click inside an `<iframe>`, Firefox fires **two extra `focus` events** (`window`, then `document`, then the element).
   - Pairs with `useFocusVisible` / `useFocusRing` to distinguish keyboard navigation focus rings from touch/mouse activation.

---

### 14.4.2 `@use-gesture` (pmndrs, v10+)

References: https://use-gesture.netlify.app/docs/gestures/, https://use-gesture.netlify.app/docs/options/ (packages `@use-gesture/react` and `@use-gesture/vanilla`).

- **Architecture**: Six discrete recognizers — **`drag`**, **`pinch`**, **`wheel`**, **`move`**, **`scroll`**, **`hover`** — tree-shakeable via `createUseGesture([...])` / `createGesture([...])`. Because the DOM lacks native end events for wheel, mouse move, and historically scroll, `@use-gesture` synthesizes debounced `onWheelEnd`, `onScrollEnd`, and `onMoveEnd`.
- **The Trackpad Pinch Backend Duality**:
  - *Touchscreens*: Two active pointers drive both `scale` (zoom) and `angle` (rotate).
  - *macOS Safari trackpad*: Fires proprietary WebKit **`gesturestart` / `gesturechange` / `gestureend`** events (provides both zoom *and* rotation). Requires binding via a **native `target` DOM ref** (React's synthetic event system ignores WebKit `GestureEvent`s), plus disabling native page zoom via `document.addEventListener('gesturestart', (e) => e.preventDefault())`.
  - *Chrome & Firefox trackpad*: Synthesize **`wheel` events with `ctrlKey: true`** (zoom only, no rotation). **Known pitfall** (https://github.com/pmndrs/use-gesture/discussions/518): attaching both `onPinch` and `onWheel` causes **double-firing** in Chrome/Firefox on a trackpad pinch (whereas Safari fires only `onPinch`).

#### Verified `@use-gesture` Default Configuration Table

| Option | Default Value | Notes |
| :--- | :--- | :--- |
| `swipe.distance` | `[50, 50]` (px) | `[x, y]` minimum displacement to trigger swipe |
| `swipe.velocity` | `[0.5, 0.5]` (px/ms) | `[x, y]` minimum velocity (`500 px/s`) |
| `swipe.duration` | `250` (ms) | Maximum swipe gesture duration |
| `rubberband` | `[0, 0]` (`true` -> `0.15`) | Elastic resistance factor beyond `bounds` |
| `bounds` | `{ top: -Infinity, bottom: Infinity, left: -Infinity, right: Infinity }` | Positional clamp limits |
| `scaleBounds` / `angleBounds` | `{ min: -Infinity, max: Infinity }` | Pinch zoom & rotation bounds |
| `threshold` | `[0, 0]` (px) | Movement deadzone before gesture activates |
| `filterTaps` | `false` | Suppresses click/tap from firing `drag` intent |
| `tapsThreshold` | `3` (px) | Max movement still classified as a tap |
| `delay` | `0` (`true` -> `180` ms) | Long-press delay before `drag` engages |
| `preventScroll` | `false` (`true` -> `250` ms) | Delays scroll takeover on touch devices |
| `preventScrollAxis` | `'y'` | Axis along which native scroll is permitted |
| `axis` | `undefined` (`'x' \| 'y' \| 'lock'`) | Optional directional lock |
| `axisThreshold` | `{ mouse: 0, pen: 8, touch: 0 }` | Movement before `'lock'` picks axis (`pen: 8` set empirically due to stylus micro-jitter; `0` for non-drag XY gestures) |
| `modifierKey` | `'ctrlKey'` | Modifier turning `wheel` into desktop `pinch` |
| `pointer.capture` | `true` | Calls `setPointerCapture()` automatically on drag |
| `pointer.touch` | `false` | Opts into Touch Events so drags can survive scrolling without receiving `pointercancel` |
| `pointer.mouse` | `false` | Opts into legacy Mouse Events |
| `pointer.buttons` | `1` | Active mouse button bitmask (left button) |
| `pointer.lock` | `false` | Enables Pointer Lock API integration |
| `pointer.keys` | `true` | Enables arrow-key drag accessibility |
| `keyboardDisplacement` | `10` (px) | Step size per keypress (`Shift`: 10x, `Alt`: 0.1x) |
| `eventOptions` | `{ capture: false, passive: true }` | Default DOM `addEventListener` options |

---

### 14.4.3 Patrick H. Lauke's Touch & Pointer Compatibility Research

Patrick H. Lauke (W3C Pointer Events Working Group co-editor/chair and Touch Events L2 co-editor) maintains the web's longest-running empirical matrix of cross-device input behavior:

- Landing page & interactive tests: https://patrickhlauke.github.io/touch/
- Source repository: https://github.com/patrickhlauke/touch
- Device test results archive: https://patrickhlauke.github.io/touch/tests/results/
- Reference slide deck (*"Getting Touchy"*): https://patrickhlauke.github.io/getting-touchy-presentation/

Core subjects empirically documented across desktop, Android, iOS, Windows tablets, and assistive tech:
- Complete **event firing order** on tap/activation (`pointerover` -> `pointerenter` -> `pointerdown` -> `touchstart` -> `pointerup` -> `pointerout` -> `pointerleave` -> `touchend` -> compatibility `mouseover`/`mousemove`/`mousedown`/`focus`/`mouseup`/`click`).
- Historical **300 ms click delay** heuristics (`width=device-width`, `touch-action: manipulation`).
- **iOS Safari click-bubbling quirks** (delegated `click` listeners on `document` failing on non-interactive elements unless given `cursor: pointer` or an empty `onclick=""`).
- Implicit vs explicit pointer capture, `touch-action` support matrix, `pointerrawupdate` / `getCoalescedEvents()` / `getPredictedEvents()`, and CSS Media Queries Level 4 interaction features (`pointer`, `hover`, `any-pointer`, `any-hover`).

---

### 14.4.4 Chromium Input Team Architecture Docs & Landmark Articles

| Resource | Author / Source | URL | Core Takeaways |
| :--- | :--- | :--- | :--- |
| **`how_cc_works.md`** | Chromium Compositor (`cc`) team | https://chromium.googlesource.com/chromium/src.git/+/HEAD/docs/how_cc_works.md | Explains `ui::InputHandlerProxy`, `LayerTreeHostImpl`, off-main-thread compositor scrolling & pinch-zoom, and the inner (visual) vs outer (layout) viewport split. |
| **`cc/input/README.md`** | Chromium `cc/input` team | https://chromium.googlesource.com/chromium/src/+/HEAD/cc/input/README.md | Documents compositor vs Blink scroll-snap execution, `scrollsnapchange` / `scrollsnapchanging`, threaded scrollbar dragging, and why Out-of-Process Iframes (OOPIFs) lack root viewport scroll nodes. |
| **ChromeOS `input_stack.md`** | ChromiumOS Input team | https://chromium.googlesource.com/chromiumos/docs/+/master/input_stack.md | Details `GestureInterpreterLibevdevCros`, kernel/userspace palm detection, split-touch handling, and click-wiggle filtering. |
| **Browser Touch/Pointer Comparison (2014)** | Rick Byers (Chromium Input) | https://docs.google.com/a/chromium.org/document/d/12k_LL_Ot9GjF8zGWP9eI_3IMbSizD72susba0frg44Y/edit | Classic cross-engine comparison preceding Chromium's March 2015 reversal to adopt Pointer Events. |
| **Passive Event Listeners (Jun 2016)** | Rick Byers / Chrome Developers | https://developer.chrome.com/blog/passive-event-listeners | Introduces `{ passive: true }` to unblock compositor scrolling by promising never to call `preventDefault()`. |
| **Pointer Events in Chrome (Oct 2016)** | Navid Zolghadr / Chrome Developers | https://developer.chrome.com/blog/pointer-events | Announces Pointer Events shipping in Chrome 55 and unification rationale with `touch-action`. |
| **Lighthouse Passive Listeners Audit** | Chrome Developers | https://developer.chrome.com/docs/lighthouse/best-practices/uses-passive-event-listeners | Historical performance audit flagging blocking `touchstart`/`touchmove`/`wheel` listeners — **removed as of Lighthouse 13**. |

---

### 14.4.5 Real-World Production Touch Quirk Postmortems

| Application / Library | Concrete Touch / Pointer Quirk & Root Cause | Production Workaround / Architecture Lesson | Primary URLs |
| :--- | :--- | :--- | :--- |
| **tldraw** | **iPadOS Apple Pencil blocks all finger events** (Jul 13, 2026 write-up): Once Apple Pencil touches the display, iPadOS OS-level palm rejection **stops delivering all finger touch/pointer DOM events** to the browser entirely — breaking native-style workflows like *"hold a second finger as a virtual `Shift` modifier while drawing with Pencil"*. | Experimental workaround activated an **invisible fullscreen scrollable `<div>`** *only while the stylus was down*, detecting the second finger via the native scroll layer (which bypasses blocked DOM touch events!). | https://tldraw.dev/blog/a-touchy-subject |
| **Excalidraw** | **Capacitive stylus & palm rejection limits**: Passive/capacitive styluses report `pointerType === "touch"` (indistinguishable from a finger/palm). Desktop pinch-zoom also diverges between Safari `GestureEvent` and Chrome/Firefox `ctrl+wheel`. | Implements an explicit **"pen mode"** that rejects `pointerType === "touch"` on canvas/UI until toggled off via non-touch input; handles both trackpad pinch dialects explicitly. | https://github.com/excalidraw/excalidraw/issues/138 <br> https://github.com/excalidraw/excalidraw/issues/4202 <br> https://github.com/excalidraw/excalidraw/issues/9705 <br> https://github.com/excalidraw/excalidraw/pull/12580 |
| **Leaflet** | **Classic v1.x dual-pipeline listener-order race (`#4315`)**: Calling `map.dragging.disable(); map.dragging.enable()` reversed DOM listener registration order. On a two-finger pinch, `Draggable` started dragging on finger 1; `TouchZoom` blocked raw touch events on finger 2, **leaking simulated mouse events** into `Draggable` -> double-transform jump and permanently stuck drag! | **Leaflet 2.0 Alpha** (May 18, 2025) deleted the legacy dual Mouse+Touch pipeline in favor of **unified Pointer Events**, renaming `TouchZoom` -> `PinchZoom`. | https://github.com/Leaflet/Leaflet/issues/4315 <br> https://github.com/Leaflet/Leaflet/issues/7200 <br> https://leafletjs.com/2025/05/18/leaflet-2.0.0-alpha.html |
| **MapLibre GL JS** (and upstream Mapbox GL JS) | **iOS Safari 11.3 passive listener intervention (`mapbox-gl-js#6488`, Apr 2018)**: When iOS 11.3 began defaulting document-level touch listeners to `{ passive: true }` (`WICG/interventions#18`), `preventDefault()` stopped working and pinching a map zoomed the entire web page. | Explicitly bind interactive map touch listeners with `{ passive: false }`. MapLibre's `TwoFingersTouchZoomHandler` uses defaults `zoomRate: 1`, `zoomThreshold: 0.1`, paired with one-finger double-tap-and-drag quick zoom. | https://github.com/mapbox/mapbox-gl-js/issues/6488 <br> https://maplibre.org/maplibre-gl-js/docs/API/classes/TwoFingersTouchZoomHandler/ |
| **ProseMirror** | **iOS block selection & Android Chrome IME lists**: Hiding native selection with `::selection` / `caret-color` fails on iOS block selections (`#878`). Android Chrome virtual-keyboard IME backspace/composition triggers list-splitting selection twitching. | Avoid relying purely on CSS to conceal native iOS selection handles; carefully reconcile DOM mutations with IME composition boundaries on Android Chrome. | https://github.com/ProseMirror/prosemirror/issues/878 <br> https://discuss.prosemirror.net/t/selection-split-join-misbehavior-with-android-chrome-and-lists/7772 |
| **CodeMirror 6** | **iOS Safari Shadow DOM `Selection` gaps & `user-select: all`**: Inside Shadow DOM on iOS Safari, `getSelection()` on shadow roots was unavailable and touch input was initially ignored (`#414`). Setting `user-select: all` breaks iOS tap-to-place caret. | Dedicated Shadow DOM selection reconciliation hooks; avoid `user-select: all` around editable surfaces on iOS. | https://github.com/codemirror/dev/issues/414 <br> https://discuss.codemirror.net/t/touch-on-ios-iphone-not-working-in-codemirror-6/3345 |
| **Swiper** | **OS edge back-swipe interception & Safari flicker**: `edgeSwipeDetection: 'prevent'` **only works with Touch Events, NOT Pointer Events**, for intercepting iOS/Android edge back-swipe gestures. Verified defaults: `longSwipesMs: 300`, `longSwipesRatio: 0.5`, `resistanceRatio: 0.85`, `threshold: 5` px, `edgeSwipeThreshold: 20` px, `passiveListeners` enabled by default. | Offers `maxBackfaceHiddenSlides` (applies `backface-visibility: hidden` to suppress Safari transform flicker) and `cssMode` (delegates scrolling to native CSS Scroll Snap at the cost of disabling Cube effect, `simulateTouch`, `resistance`, `allowSlidePrev/Next`, `swipeHandler`, and transition start/end events). | https://swiperjs.com/swiper-api <br> https://www.swiperjs.net/swiper-api/ |
| **Embla Carousel** | **Misunderstood `dragThreshold` on touch**: Unlike general gesture libraries, Embla's `dragThreshold` **only controls mouse click suppression** — not drag-start deadzone or snap-commit distance. | Relies on the browser's built-in heuristic that already suppresses `click` after a touch sequence containing slight accidental swipe displacement. | https://www.embla-carousel.com/docs/api/options <br> https://github.com/davidjerleke/embla-carousel/discussions/1353 |

---

### 14.4.6 Hammer.js Historical Evolution Context (`v2.0.8` -> `v2.1` -> `v3.0`)

Verified directly from the local repository [`package.json`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/package.json) and [`CHANGELOG.md`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/CHANGELOG.md), Hammer.js illustrates the decade-long industry shift from multi-backend ES5 touch polyfills to Pointer-Events-only TypeScript ESM:

| Release | Date | Input Architecture & `touch-action` | Notable Technical Highlights |
| :--- | :--- | :--- | :--- |
| **`2.0.8`** | 2016-04-22 | Legacy quad-backend (`TouchInput`, `MouseInput`, `TouchMouseInput`, `PointerEventInput` incl. `MSPointer*`) + JS `touch-action` polyfill | Long-frozen ES5/UMD release for ~10 years; `Date.now()` timestamps; contained long-standing `getRotation()` sign bug (`endAngle + startAngle`). |
| **`2.0.9` / `2.0.10`** | Nov 25–26, 2026 | Same v2.0 architecture (drop-in maintenance) | Fixed `getRotation()` (`#1328`), `sourceCapabilities.firesTouchEvents` mouse suppression (`#1310`), SSR guards (`#1324`), non-cancelable `preventDefault()` guard (`#1311`), detached child `targetTouches` retention (`#1345`), and strict ES5 minification (`#1398`). |
| **`2.1.0-rc.3`** | Nov 30, 2026 | Backwards-compatible v2 API with passive touch listeners when native `touch-action` is active | Recency-weighted LSQ1 velocity tracker consuming `getCoalescedEvents()` (capped at 250 Hz); `srcEvent.timeStamp`; `pointerTypes` filtering; `pinch-zoom` in `TouchAction`; Shadow DOM targeting via `composedPath()`; directed one-way `requireFailure()`; continuous `±180°` rotation unwrapping; `SwipeRecognizer` defaults (`threshold: 30`, `maxVelocity: 80`); CDP multi-touch E2E tests. Bundle: `33.3 kB` min (`11.2 kB` gzip). |
| **`3.0.0-alpha.1`** | Dec 1, 2026 | **Pointer Events only & native CSS `touch-action` only** (drops all legacy Touch/Mouse/MSPointer backends and JS `touch-action` polyfill) | Strict TypeScript rewrite; pure ESM (`"type": "module"`) + opt-in `hammerjs/global`; Baseline target (`Chrome/Edge >= 111`, `Firefox >= 114`, `Safari/iOS >= 16.4`); new `QuickScale` one-handed zoom recognizer; immutable-per-emit `RecognizerEvent` snapshots; string unions replacing numeric bitmasks; unsigned `speed`; monotonic `DOMHighResTimeStamp`; topological order-independent `requireFailure`; lazy `window` pointer listeners; Vitest 5 Browser Mode (`@vitest/browser-playwright`). Bundle: global **`26.66 kB` (`8.21 kB` gzip, `-27%`)**; tree-shaken `Manager + Pan` **`19.85 kB` (`6.53 kB` gzip, `-42%`)**. |

---

## 14.5 Consolidated Reference Index & Explicitly Documented Verification Gaps

### Key Specifications & Primary Standards Links
- Pointer Events Level 3 (W3C Rec, Jun 30, 2026): https://www.w3.org/TR/pointerevents3/
- Pointer Events Level 4 (W3C WD, Oct 8, 2026): https://www.w3.org/TR/pointerevents/ (ED: https://w3c.github.io/pointerevents/)
- Pointer Events Level 2 (Superseded Rec, Apr 4, 2019): https://www.w3.org/TR/pointerevents2/
- Touch Events Level 2 (CG Draft, Jul 4, 2024): https://w3c.github.io/touch-events/
- PEWG WPT Implementation Report (May 6, 2026): https://w3c.github.io/pointereventswg/implementation-reports/wpt-pointerevents-2026-05-06.html
- HTML Living Standard §6.4 User Activation: https://html.spec.whatwg.org/multipage/interaction.html
- High Resolution Time Level 3 (W3C WD, Nov 6, 2026): https://www.w3.org/TR/hr-time-3/
- WebDriver Classic Level 2 (W3C WD, Nov 26, 2026): https://www.w3.org/TR/webdriver2/
- WebDriver BiDi (W3C WD, Nov 2026): https://www.w3.org/TR/webdriver-bidi/
- Intersection Observer v2: https://w3c.github.io/IntersectionObserver/v2/

### Explicitly Documented Verification Gaps

Rather than extrapolate or guess unverified constants, the following narrow items could not be confirmed verbatim from primary source text in this research pass and are flagged for direct source lookup if exact citations are required:

| # | Item | What Was Verified | What Remains Unverified / Caveated |
| :--- | :--- | :--- | :--- |
| 1 | **Exact Chromium & WebKit transient activation timer constants** | HTML leaves duration UA-defined and unexposed to JS; Gecko `dom.user_activation.transient.timeout` defaults to `5000` ms (`bugzilla#1509933`); WebKit blog describes *"a few seconds, maybe"* (and historical `UserGestureIndicator` forwarding was `1 s` in `w3c/clipboard-apis#75`). | Exact current C++ constant symbol & value inside Chromium (`user_activation_state.h` `kActivationLifespan`) and WebKit's current `UserActivation` numeric timeout in Safari 16.4+. |
| 2 | **`pointerCancel` and `tiltX`/`tiltY` in WebDriver Classic vs BiDi CDDL** | MDN's WebDriver BiDi `input.performActions` doc lists inner types `"pause"`, `"pointerDown"`, `"pointerUp"`, `"pointerMove"` (omitting `"pointerCancel"`) and lists `altitudeAngle`/`azimuthAngle` (omitting `tiltX`/`tiltY`). | Direct line-by-line CDDL/algorithm diff inside the live `w3c/webdriver2` §15 and `w3c/webdriver-bidi` spec bodies confirming whether `pointerCancel` was removed or remains reserved, and exact BiDi acceptance of `tiltX`/`tiltY`. |
| 3 | **Verbatim cross-origin `setPointerCapture` prose in PE3 Security & Privacy appendix** | Confirmed connected-document capture requirement, `persistentDeviceId` single-session scoping, `[SecureContext]` on `pointerrawupdate` and `getCoalescedEvents()`, factory-calibration warning, and `whatwg/html#2259`. | Full verbatim text of the Pointer Events Level 3 Security & Privacy Considerations appendix regarding cross-origin `<iframe>` capture snooping. |
| 4 | **Firefox 145 `maxTouchPoints` exact bucket values** | Official Mozilla blog (Tom Ritter, Nov 10, 2025: https://blog.mozilla.org/en/firefox/fingerprinting-protections/) confirms Firefox 145 hides simultaneous touchscreen finger count in Private Browsing & ETP Strict mode. | Exact bucket values (`0`, `1`, or `5`) originated in secondary/community reporting and should be verified directly against Firefox's Gecko source / RFP target documentation (`https://support.mozilla.org/en-US/kb/resist-fingerprinting`). |
| 5 | **Swiper `touchAngle` default on current `swiperjs.com`** | Verified on `swiperjs.com/swiper-api`: `longSwipesMs: 300`, `longSwipesRatio: 0.5`, `resistanceRatio: 0.85`, `threshold: 5`, `edgeSwipeThreshold: 20`. | `touchAngle: 45` appeared in a secondary Chinese mirror (`swiper.com.cn`), not directly confirmed inside the current primary `swiperjs.com` / `defaults.mjs` snippet. |
| 6 | **Exact count & tracking PR of remaining `wpt/pointerevents/*-manual.html` tests** | Confirmed `test_driver.Actions()` migration pattern, legacy `-manual.html` examples, `touch-events/touch-retargeting-manual.html`, and `pointerevents/persistentDeviceId/persistentdeviceid-is-unique-manual.tentative.html`. | Exact total count of remaining `*-manual.html` files in `wpt/pointerevents/` as of Dec 2026 and the original umbrella migration tracking issue URL. |
| 7 | **CDP `Emulation` full JSON schema snippet** | Confirmed method names and core parameters (`Emulation.setTouchEmulationEnabled(enabled, maxTouchPoints?)` and `Emulation.setEmitTouchEventsForMouse(enabled, configuration?: 'mobile' \| 'desktop')`) via `cdproto/emulation`. | Full Chromium `browser_protocol.pdl` verbatim comments and experimental deprecation markers, if any. |

---

**Navigation:** [← Ch. 23: i18n, RTL Mirroring, Vertical Scripts, IMEs & Handedness](../part_6_toolkits_and_domains/23_i18n_rtl_vertical_scripts_and_ime.md) | [Master Index](../README.md) | [Ch. 25: Reference TypeScript Gesture Engine, Recipes, CSS & 50 Anti-Patterns →](25_reference_engine_cookbook_antipatterns.md)
