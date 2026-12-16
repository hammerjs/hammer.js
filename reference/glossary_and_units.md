> **Quick Reference · Glossary & Units** · [Master Index](../README.md) · [Constants Matrix](./master_constants_matrix.md) · [Workarounds Index](./browser_quirks_and_workarounds.md) · [Testing Guide](./testing_decision_guide.md) · [Errata & Engine Bugs](./errata_and_live_engine_bugs.md)

# Glossary, Unit Conversions & Coordinate-Space Conventions

Authoritative definitions of spatial units, velocity/time units, angle sign conventions, coordinate spaces, and core gesture-engineering terminology used across this knowledge base.

---

## 1. Spatial Units & Conversion Table

| Unit | Platform / Spec | Nominal Definition | Metric Equivalent (Nominal) | Conversion Notes |
|---|---|---|---|---|
| **`CSS px`** | W3C CSS Values | Visual angle unit `≈ 0.0213°`; `1/96 in` at `28 in` viewing distance | `0.2646 mm` (desktop @ 96 DPI) | On mobile with `width=device-width`, browsers align `1 CSS px` to `1 dp` (Android) or `1 pt` (iOS) at zoom `1.0` |
| **`dp` / `dip`** | Android / Material | `1/160 in` (`px = dp × (dpi / 160)`) | **`0.15875 mm`** (`1 mm ≈ 6.30 dp`) | `ViewConfiguration` scales hardcoded fields by `1.5×` on `SCREENLAYOUT_SIZE_XLARGE` |
| **`sp`** | Android / Kivy | Scale-independent pixel (`dp × fontScale`) | `0.15875 mm` @ `1.0×` font | Respects user font-size accessibility preference |
| **`pt`** | Apple iOS / iPadOS / macOS | `1/163 in` (orig. iPhone 1×) / `1/160 in` class; `1/72 in` typographic (AppKit `NSTouch.deviceSize`!) | `~0.1558 mm` (iPhone) / `0.3528 mm` (72 ppi) | Retina scales: `@2x`, `@3x` (iPhone Pro downsampling historical) |
| **`lp`** | Flutter | Logical pixel (`~1/160 in` on Android, aligned to `devicePixelRatio`) | `~0.15875 mm` (`~38 lp/cm`) | `kTouchSlop = 18.0 lp ≈ 2.86 mm` |
| **`DIP`** | Chromium / Windows / Avalonia | Device-independent pixel (`1/96 in` Win32/Direct2D; logical px in Chromium Aura) | `0.2646 mm` @ 96 DPI | — |
| **`epx`** | Microsoft WinUI / Fluent | Effective pixel (scales with viewing distance & DPI) | `~0.188 mm` @ 135 PPI (`40 epx ≈ 7.5 mm`) | — |
| **`HIMETRIC`** | Win32 Interaction Context | `0.01 mm` | **`0.01 mm`** (`100 = 1 mm`) | — |
| **`mm` / `in`** | Physical SI / Imperial | `1 in = 25.4 mm` exact | Exact | Used in AOSP `config_minScalingSpan = 27mm`, Gecko `apz.*` prefs (`in`), `libinput`/`libgestures` (`mm`) |
| **Physical `px`** | Raw display / sensor | Hardware pixel (`CSS px × window.devicePixelRatio`) | Varies wildly (`0.055 mm` @ 460 ppi!) | Never use raw physical pixels for gesture thresholds (see Unity `pixelDragThreshold` bug, [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md)) |
| **`ParentLayer px`** | Gecko / Firefox APZ | Post-CSS-transform, pre-async-zoom compositor pixel | — | Internal Gecko APZ coordinate space ([Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md)) |

---

## 2. Velocity, Acceleration & Time Units

| Quantity | Common Variants | Exact Conversion | Trap to Watch |
|---|---|---|---|
| **Linear Velocity** | `px/ms` vs `px/s` | `1 px/ms = 1,000 px/s` | **1000× trap**: `UIPanGestureRecognizer` uses `pt/s`, `UIScrollView.scrollViewWillEndDragging` uses `pt/ms`! AOSP/Flutter/Avalonia use `dp/s`; Vaul/Embla/Hammer use `px/ms` |
| **Deceleration (WinRT)** | `DIP/ms²` | `1 DIP/ms² = 1,000,000 DIP/s²` | `1,000²` scaling factor! |
| **Deceleration Rate (iOS)** | Per-ms retention `r` vs per-s `r¹⁰⁰⁰` | `0.998¹⁰⁰⁰ ≈ 0.135065` (`.normal`); `0.99¹⁰⁰⁰ ≈ 4.3×10⁻⁵` (`.fast`) | Discrete 1 ms sum `r / (1 - r)` (`499.0`) vs continuous `-1 / ln(r)` (`499.5`) |
| **Timestamps (`timeStamp`)** | `DOMHighResTimeStamp` (monotonic ms since `timeOrigin`) vs `Date.now()` (Unix epoch ms) | **Never subtract `Date.now() - ev.timeStamp`!** | Coarsened against Spectre: `100 µs` Chrome, **`1 ms` Firefox & Safari**, `16.667 ms` Firefox RFP |
| **HID `Scan Time` (`0x56`)** | 16-bit unsigned counter in `100 µs` ticks | `10 ticks = 1 ms`; wraps every **`6.5536 s`** | Must handle 16-bit modular wraparound |

---

## 3. Angle & Direction Sign Conventions

| API / Platform | Zero Angle (`0°` / `0 rad`) | Positive Rotation Direction | Range / Units |
|---|---|---|---|
| **DOM / CSS / `atan2(dy, dx)`** (`+X` right, `+Y` down) | `+X` (right) | **Clockwise (CW)** | `(-π, π]` rad (`(-180°, 180°]`) |
| **W3C Pointer Events `azimuthAngle`** | `+X` (right) | **Clockwise (CW)** in X-Y plane | `[0, 2π]` rad |
| **W3C Pointer Events `altitudeAngle`** | Parallel to surface (`0`) | Toward perpendicular (`π/2` = vertical!) | `[0, π/2]` rad; **default `π/2` in PE L3 vs. `0` in TE L2!** |
| **W3C Pointer Events `twist`** | Neutral barrel roll | **Clockwise (CW)** | `[0, 359]` deg |
| **W3C Touch Events `rotationAngle`** | Major axis aligned | **Clockwise (CW)** | **`[0, 90)` deg** (strictly `< 90`!) |
| **WebKit `GestureEvent.rotation`** | Initial finger/trackpad angle | **Clockwise (CW)** | Unbounded float degrees |
| **macOS AppKit `NSEvent.rotation`** | Incremental delta | **Counterclockwise (CCW)** *(opposite WebKit!)* | Float degrees |
| **Windows `POINTER_TOUCH_INFO.orientation`** | **`+X`** axis | **Clockwise (CW)** | `[0, 359]` deg |
| **Wayland `wl_touch.orientation`** | **`+Y`** axis *(90° offset from Windows!)* | **Clockwise (CW)** | `[-180°, +180°]` |
| **Wayland `zwp_pointer_gesture_pinch_v1`** | Incremental relative delta | **Clockwise (CW)** | Degrees (whereas `scale` is **absolute**!) |
| **CSS `touch-action: pan-left`** | Viewport scroll direction | Reveals content to the **left** (**finger moves RIGHT!**) | Physical screen axis (does **not** flip in RTL!) |
| **Synthetic trackpad pinch `WheelEvent.deltaY`** | `0` = no change | **`deltaY < 0` = zoom IN**, `deltaY > 0` = zoom OUT | Pixels (`deltaMode = 0`) |

---

## 4. Web Coordinate Spaces

| Property | Origin `(0, 0)` | Changes on Layout Scroll? | Changes on Pinch-Zoom? | Notes |
|---|---|---|---|---|
| `clientX / clientY` | Top-left of **layout viewport** | No (stationary point on screen stays fixed if unzoomed) | **Yes** (shifts as visual viewport pans inside layout viewport!) | Standard reference for gesture deltas; matches `getBoundingClientRect()` |
| `pageX / pageY` | Top-left of **document** | **Yes** (`client + scrollLeft/Top`) | Same as layout doc | Avoid for gesture deltas while the container itself scrolls! |
| `screenX / screenY` | Top-left of **physical display** (CSS/DIP) | No | No | Subject to OS multi-monitor & window-position offsets; privacy-clamped in some modes |
| `offsetX / offsetY` | Padding edge of **`event.target`** | Local to target | Local | Jumps wildly when crossing child elements without capture |
| `visualViewport.offsetLeft / Top` | Visual viewport inside layout viewport | No | **Yes** (`scale > 1` or virtual keyboard under `resizes-visual`) | Essential for pinning fixed toolbars above OSK or under pinch-zoom ([Ch. 11](../part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md)) |
| **RTL `scrollLeft`** | Right (`inline-start`) edge = `0` | **Negative** moving leftward (`0 → -maxScroll`) | — | Converged across Chrome 85+, Firefox, Safari ([Ch. 23](../part_6_toolkits_and_domains/23_i18n_rtl_vertical_scripts_and_ime.md)) |

---

## 5. Core Terminology Glossary

- **ACK Timeout (Touch ACK Timeout):** Maximum time a browser compositor waits for a non-passive main-thread `touchstart`/`touchmove` handler to reply (`200 ms` desktop / `1000 ms` mobile viewport on Chrome Android; `400/600 ms` in Firefox APZ) before forcibly assuming uncanceled scrolling.
- **Anchor Rebasing:** Saving cumulative delta (`baseDelta`) and resetting the reference centroid/span/angle whenever active pointer count changes ($N \to N \pm 1$) so adding or lifting a finger never causes a discontinuous jump.
- **Async Touchmove (Scroll Intervention):** Chromium mechanism setting `cancelable: false` on `touchmove`/`touchend` once scrolling commits, so main-thread JS can no longer block compositor frames.
- **Beat-Frequency Aliasing:** Periodic stutter caused by non-integer ratios between touch sampling rate $f_s$ and display refresh rate $f_d$: $f_{\text{beat}} = |f_s - \operatorname{round}(f_s / f_d)\,f_d|$, creating alternating 1-sample and 2-sample frames unless resampled.
- **Chorded Button Interaction:** Pressing a second button (e.g. right mouse button or stylus barrel button) while another button is already pressed. Under W3C Pointer Events, fires `pointermove` (updating `buttons` bitmask), **not** `pointerdown`/`pointerup`.
- **Coalesced Events (`getCoalescedEvents()`):** Sub-frame raw pointer samples merged into a single frame-aligned `pointermove` event (`[SecureContext]` in PE L3).
- **Compatibility Mouse Events:** Legacy `mousedown`/`mousemove`/`mouseup` events synthesized by a browser after a primary touch/pen interaction for compatibility with mouse-only websites. Suppressed via `PREVENT MOUSE EVENT` flag (set by `pointerdown.preventDefault()`). Note: `click`/`auxclick`/`contextmenu` are `PointerEvent`s in PE L3 and are **not** suppressed by `pointerdown.preventDefault()`.
- **Continuous vs. Discrete Recognizer:** Discrete recognizers emit once upon completion (`tap`, `doubletap`, `swipe`); continuous recognizers track an evolving gesture through lifecycle phases (`start` → `move`* → `end` | `cancel`: `pan`, `pinch`, `rotate`, `press`, `quickscale`).
- **Dead-Zone / Slop Subtraction:** Subtracting the activation threshold $r$ from the initial reported displacement once a continuous gesture begins (`d_eff = d - r`), preventing a visible initial `8–18 px` snap/pop.
- **Fat-Finger Parallax (Perceived Input Point):** Systematic visual offset (`~1–4 mm`, typically downward/toward palm) between the physical capacitive centroid of an angled fingertip and the point the user perceives they are targeting (Holz & Baudisch, CHI 2010/2011).
- **Fling vs. Swipe:** A **fling** is the ballistic inertial tail of a continuous pan/scroll (`OverScroller` / `UIScrollView` decay); a **swipe** is a discrete directional command fired upon meeting minimum distance, velocity, and angle constraints.
- **Gesture Arena:** Competitive disambiguation algorithm (pioneered by Flutter) where candidate recognizers register per pointer; the first to declare victory (`accept`) rejects all competitors, or the lone survivor wins by default on `sweep`.
- **Ghost Touch:** False touch coordinate generated either by self-capacitance row/column ambiguity with $\ge 2$ contacts at $(x_1, y_2)$ and $(x_2, y_1)$, or by common-mode charger EMI / moisture drops.
- **Implicit Pointer Capture:** Browser behavior (normatively allowed by PE L2+) automatically capturing direct `touch` pointers to the `pointerdown` target until `pointerup`/`pointercancel`, mimicking Touch Events target locking.
- **Inter-Tap Interval (ITI):** Time gap between consecutive taps of a double-/multi-tap gesture. Check anchor semantics carefully: `up₁ → down₂` (Android/Compose/iOS), `down₁ → down₂` (Flutter/Win32), or `end₁ → end₂` (Hammer `Tap`).
- **Lift-Off Peel / Roll Artifact:** Capacitive centroid shift (`1–10+ px` during the last `10–30 ms` before liftoff) as soft finger pad tissue detaches asymmetrically from glass, injecting spurious velocity spikes or sign reversals unless filtered out.
- **Mutual vs. Self Capacitance:** In **mutual capacitance** (all modern multi-touch screens), a grounded finger steals fringe electric field between orthogonal Tx/Rx electrodes, *decreasing* $C_m$ (immune to multi-touch ghosting; water drops *increase* $C_m$). In **self capacitance**, capacitance to ground *increases* along entire rows/columns (enables hover sensing and moisture discrimination).
- **Pilfering (`pilferPointers`):** Android `InputDispatcher` mechanism allowing a trusted spy window (e.g. SystemUI edge-back gesture handler) to steal an active touch stream mid-gesture and dispatch `ACTION_CANCEL` to competing app windows.
- **Primary Pointer (`isPrimary`):** Per-`pointerType` master contact (the first active touch while no other touch is active). Note: if the primary finger lifts while a 2nd finger stays down, **zero** pointers have `isPrimary === true` until all fingers lift!
- **QuickScale (Tap-and-a-Half):** One-handed zoom gesture triggered by tapping once, immediately pressing down a second time within the double-tap interval, and dragging vertically (drag down zooms in, up zooms out).
- **Rail-Locking / Axis-Locking:** Constraining a 2D pan gesture to horizontal or vertical travel once initial motion falls inside a lock cone (often with a sticky breakout angle & threshold, e.g. Gecko APZ `30°` lock / `22.5°–30°` breakout).
- **Resampling:** Interpolating (or briefly extrapolating, e.g. Android `RESAMPLE_LATENCY = 5 ms`, max `+8 ms`) raw touch samples onto a frame-aligned timestamp to eliminate beat-frequency jitter without adding noticeable lag.
- **Rubber-Banding:** Progressive nonlinear resistance applied when dragging past a scroll boundary (e.g. iOS hyperbolic $b(x) = \frac{cdx}{d + cx}$, $c = 0.55$), paired with a damped spring snap-back on release.
- **Touch Slop:** Minimum physical or logical displacement a contact must travel from its down-point before being classified as a drag/scroll rather than an imprecise tap.
- **User Activation (Transient / Sticky):** HTML §6.4 gate required before privileged APIs (audio, fullscreen, popups, vibration, clipboard). Granted on touch **only** by `pointerup` (`pointerType !== "mouse"`) and `touchend` — **never** `touchstart` or touch `pointerdown`!
- **INP (Interaction to Next Paint) & `interactionId`:** Core Web Vital (Event Timing API, Baseline Dec 2025) measuring worst-case latency (`Input Delay + Processing + Presentation Delay`; Good ≤ `200 ms`) across discrete interactions. Non-zero `interactionId` is assigned to `pointerdown`, `pointerup`, `click`, `keydown`, `keyup`, `keypress`, IME `input`, and `contextmenu` (except `0` in Chromium) — **never** `touchstart`/`touchend`/`mousedown`/`mouseup`/`pointermove`/`pointercancel`. Custom JS drags *do* count toward INP!
- **LoAF (Long Animation Frame):** Chrome 123+ `PerformanceLongAnimationFrameTiming` entry emitted when a rendering frame exceeds `50 ms`, attributing script invokers and `forcedStyleAndLayoutDuration`.
- **Event Retargeting & `composedPath()`:** WHATWG DOM encapsulation replacing `ev.target` with the host element outside a `ShadowRoot`. `ev.composedPath()` returns the full flat propagation chain **only synchronously during dispatch** (`[]` asynchronously afterward!) and omits `closed` shadow nodes.
- **OOPIF (Out-of-Process Iframe):** Cross-origin `<iframe>` isolated into its own OS renderer process (Chromium Site Isolation, Gecko Fission, WebKit Site Isolation). Parent main frames do not implicitly capture mouse pointers crossing into an OOPIF without `setPointerCapture()`.
- **Top Layer & Light Dismiss:** Browser-managed stacking layer above all `z-index` contexts (`<dialog>.showModal()`, `[popover]`, fullscreen). HTML `popover="auto"` light-dismiss verifies strict target identity between `pointerdown` and `pointerup` so dragging out of a popover does not falsely dismiss it.
- **Planar Homography ($3 \times 3$ Unprojection):** Projective mapping between viewport `(clientX, clientY)` and a 3D CSS-transformed element's $z = 0$ plane obtained by dropping column 3 and row 3 of $M_{4\times 4}$ and multiplying by its $3 \times 3$ adjugate — accurate under `perspective()` and nonsingular even when `scaleZ(0)` breaks `DOMMatrix.inverse()`.
- **`Element.currentCSSZoom`:** Standardized cumulative CSS `zoom` multiplier (Baseline Mar 2026 via Safari 26.4 + Chrome 128 + Firefox 126). Required when normalizing zoom-scaled `PointerEvent.offsetX/Y` against unscaled `clientWidth`/`offsetWidth`.
- **`hasUAVisualTransition`:** Boolean on `NavigateEvent` (Baseline Jan 2026) and `PopStateEvent` (Baseline Mar 2026) indicating the browser already rendered a native edge-swipe back/forward visual transition so apps can skip redundant `document.startViewTransition()`.
- **`HTCAPTION` / `-webkit-app-region: drag`:** OS non-client window-drag hit-test region (Electron, WebView2 `IsNonClientRegionSupportEnabled`) that intercepts pointers at the OS layer, completely suppressing DOM `pointer*`/`mouse*`/`click` events unless overridden with `no-drag`.
- **Wheel Scroll Latching (Wheel Transaction):** Compositor timer (`500 ms` Chromium, `100 ms` WebKit, `1,500 ms` Gecko) pinning an active trackpad/wheel gesture to its initial scroll container so passing over nested scrollable elements mid-momentum does not hijack scrolling.
- **Async Wheel Intervention (`kEventNonBlocking`):** Blink/WebKit mechanism flipping `WheelEvent.cancelable` from `true` on Tick #1 to `false` on Tick #2+ and momentum once the first wheel tick goes uncanceled (Gecko keeps `cancelable === true` while silently ignoring late `preventDefault()`).
- **`PointerEvent.persistentDeviceId`:** Pointer Events L4 session-scoped device ID (`Chrome 128+`, `Firefox 141+`, `Safari: No`) distinguishing multiple pens/digitizers — **not** capable of separating a built-in laptop trackpad from an external mouse in Blink or Gecko.
- **OS Mouse Promotion (`MI_WP_SIGNATURE` / `XIPointerEmulated`):** Automatic window-server translation of primary touchscreen contacts into legacy mouse messages for touch-unaware apps (`DefWindowProc` `0xFF515780` on Windows; XI 2.2 `XIPointerEmulated` button `1` on X11/XWayland; absent on native Wayland `wl_touch`).
- **`InputDeviceCapabilities.firesTouchEvents`:** Chromium-only (`Chrome/Edge 47+`; `false` in Firefox & Safari) WICG API flagging mouse events synthesized from touch taps; superseded by `PointerEvent.pointerType` (universal, including on `click`/`auxclick` in Chrome 92+, Firefox 129+, Safari 18.2+).
- **Post-Drag Click Suppression:** Capture-phase, task-disarmed (`setTimeout(..., 0)`) `window` `click` suppressor required on desktop mice because browsers still dispatch a trusted `click` after dragging past slop — even when `pointerdown.preventDefault()` was called.
- **Middle-Click Autoscroll:** Windows/Linux browser scroll mode started on unprevented `mousedown(button: 1)`. Because chorded middle-button presses fire `pointermove` rather than `pointerdown`, blocking it safely requires `mousedown.preventDefault()` + `auxclick.preventDefault()`.
- **`Shift + Wheel` Axis Swap (Horizontalization):** Cross-OS divergence where macOS AppKit moves `Shift + vertical wheel` into `deltaX` *before* DOM dispatch (`deltaY === 0`), whereas Blink and Gecko on Windows/Linux deliver `deltaX === 0, deltaY !== 0` to JS and swap only during default action.
- **Explore-by-Touch & Pass-Through Mode:** Mobile screen-reader interception (iOS VoiceOver / Android TalkBack `TouchExplorer`) that consumes single-finger touches above the browser for focus traversal and activates elements via synthetic `click` on double-tap; raw touches reach custom canvases only after double-tap-and-hold Pass-Through (`PASS_THROUGH_IDLE_MS = 4000 ms` on TalkBack).
- **Selection Handle Hit Padding (`handleHitTestPadding` / `AccessibleCaret`):** OS/browser priority zone around visible text-selection teardrop grippers (`44 pt` unpreventable padding on iOS WebKit; `clamp(touchMajor, 1, 36) * 0.5` on Chromium Android) that preempts DOM touch prevention so users can drag selection endpoints cleanly.
- **`interactive-widget` (`resizes-visual` / `resizes-content` / `overlays-content`):** Viewport `<meta>` directive (Baseline across Chrome Android `108+`, Firefox Android `133+`, Safari iOS `27.3+`; defaults to `resizes-visual`) controlling whether the soft keyboard shrinks the visual viewport, layout viewport, or overlays content via `env(keyboard-inset-height)`.
- **`DelegatedInkTrailPresenter` (WICG Ink API):** Chromium API letting the OS compositor draw a 1-frame wet-ink trail directly ahead of JS `rAF` canvas commits (`updateInkTrailStartPoint(ev, style)` — throws `NotSupportedError` unless `diameter > 0`).
- **Cross-Realm Adoption & `Element.moveBefore()`:** Moving a DOM node between documents (`Document Picture-in-Picture`, `window.open()`, same-origin `<iframe>`) via `adoptNode()` triggers opposite JS prototype behavior in Blink vs. Gecko (breaking `instanceof`); within the *same* document, atomic `moveBefore()` preserves state (`connectedMoveCallback()`) and Blink `setPointerCapture()`.
- **CSS Overflow Level 5 (`::scroll-button()` / `::scroll-marker`):** Declarative browser-generated carousel prev/next buttons, pagination markers (`:target-current`), `scroll-target-group`, and `interactivity: inert` (Chrome/Edge `135+`), paired with `scroll-state()` container queries.
- **`[MS-RDPEI]` & Dual-Channel Streaming Input:** Remote desktop / cloud gaming input architecture combining reliable/ordered channels for state transitions and frame-paced relative mouse deltas with unreliable/sequenced channels (or application-drained reliable buffers) for coalesced absolute motion, plus bounded `ContactSlotPool` remapping and host-side `100 ms` Windows touch keep-alive.

---

**Navigation:** [← Errata & Engine Bugs](./errata_and_live_engine_bugs.md) | [Master Index](../README.md) | [Part 1 · Ch. 01 →](../part_1_foundations/01_capacitive_hardware_stylus_haptics.md)
