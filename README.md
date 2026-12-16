# Touch & Pointer Gestures: Comprehensive Source Knowledge Base

An **independent, source-verified, textbook-grade engineering reference** covering the entire touch, stylus, trackpad, and desktop-mouse gesture stack — from projected-capacitive electric fields and Linux `evdev` packets through Android AOSP, Apple Darwin/UIKit, Windows HID/`DirectManipulation`, ChromeOS `libgestures`, W3C specifications, **live C++/Rust/Objective-C++/Swift browser engine source code** (`Blink`, `WebKit`, `Gecko`), CSS `touch-action` and transformed coordinate spaces, Event Timing / INP scheduling, DOM boundaries (Shadow DOM, OOPIFs, Top Layer, HTML5 DnD), embedded WebViews & hybrid containers, cross-browser quirks, touch-to-desktop mouse translation, frontend framework event systems, gesture-driven animations, on-device ML gesture models, HCI psychophysics, WCAG 2.2 accessibility, signal-processing math, safety-critical standards, internationalization, testing protocols, and a standalone TypeScript reference architecture.

> **Design Goal:** Written as an enduring, **library-independent** reference for engineers authoring gesture libraries, choosing abstractions, tuning constants, deciding which browser quirks genuinely require workarounds, and writing reliable cross-browser tests. Any comparison to Hammer.js (`v2.0 → v2.1 → v3.0`) is cleanly isolated in [Appendix A](./appendices/appendix_a_hammerjs_v2_v3_comparison.md).
>
> **Verification Snapshot:** **December 16, 2026** · **39 linked Markdown files** (`32` core chapters + `1` isolated appendix + `5` quick-reference guides + this index) · **37,406 lines** · **421,454 words** · **3.74 MiB (3,918,733 bytes)** · **47 Mermaid diagrams** · **3,019 unique verified external source URLs** (incl. **115 distinct WebKit/Chromium/Mozilla bug tracker links** and commit-pinned upstream repository permalinks).

---

## Start Here: Quick-Reference Guides

Jump straight here while coding, reviewing PRs, tuning thresholds, or writing tests:

| Guide | What You'll Find |
|---|---|
| **[Master Constants & Physics Matrix](./reference/master_constants_matrix.md)** | Side-by-side timings, slops, velocities, velocity-tracker windows, axis-lock angles, pinch spans, fling/rubber-band/spring physics, hardware ceilings, UA stylesheets, wheel latching, desktop mouse slop/polling & INP/LoAF/Pointer Lock/OS ML thresholds across **20+ platforms/engines/toolkits** |
| **[Browser Quirks & Workarounds Triage Registry](./reference/browser_quirks_and_workarounds.md)** | **103 verified quirks (`W1`–`W103`)** tagged `MUST WORKAROUND`, `VERSION-GATED`, `OPT-IN / TRACKPAD`, `UNFIXABLE`, or `DROP (LEGACY)` with exact version ceilings, minimal fixes & test tiers |
| **[Testing & Automation Decision Guide](./reference/testing_decision_guide.md)** | 4-tier pyramid (Unit vs. CDP vs. WebDriver/BiDi vs. Real Device `XCUITest`/Espresso), automation traps & blind spots, and a **68-item regression test checklist (`T01`–`T68`)** |
| **[Errata & Live Engine Bugs Registry](./reference/errata_and_live_engine_bugs.md)** | Live C++/ObjC++/Rust/Java/TS bugs caught in `HEAD` snapshots, W3C spec errata, **MDN/BCD discrepancies**, Microsoft Docs errata & stale source comments |
| **[Glossary, Units & Coordinate Spaces](./reference/glossary_and_units.md)** | `dp`/`pt`/`CSS px`/`DIP`/`epx`/`HIMETRIC`/`mm`, `px/ms` vs `px/s` 1000× traps, CW vs CCW angle signs, layout vs visual viewport, INP/LoAF, OOPIFs, wheel latching, OS mouse promotion, post-drag click suppression & canonical definitions |

---

## Task-Based Reading Tracks

Pick a track based on what you are solving right now:

- **Building or refactoring a recognizer (`Tap`, `Pan`, `Swipe`, `Pinch`, `Rotate`, `Press`, `QuickScale`)**
  → [Master Constants](./reference/master_constants_matrix.md) → [Ch. 02 Math & Geometry](./part_1_foundations/02_math_algorithms_signal_processing.md) → [Ch. 04 Android `GestureDetector` & `ScaleGestureDetector`](./part_2_os_and_native_stacks/04_android_aosp_core_gestures.md) → [Ch. 07 UIKit & Flutter Arena](./part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) → [Ch. 25 Reference TS Cookbook](./part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md)
- **Designing or tuning a `VelocityTracker`, fling inertia & 120–240 Hz INP performance**
  → [Ch. 01 Hardware & Lift-Off Peel](./part_1_foundations/01_capacitive_hardware_stylus_haptics.md) → [Ch. 02 Velocity, 1€ & Physics Math](./part_1_foundations/02_math_algorithms_signal_processing.md) → [Ch. 05 Android `VelocityTracker.cpp` & `OverScroller`](./part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) → [Ch. 08 Apple `UIScrollView` & WWDC Springs](./part_2_os_and_native_stacks/08_apple_darwin_iokit_deep_internals.md) → [Ch. 26 Event Timing, INP, LoAF & Scheduling](./part_4_browser_engine_internals/26_event_timing_inp_scheduling_and_perf.md)
- **Implementing CSS `touch-action`, scrolling, transformed coordinates & pointer capture**
  → [Ch. 10 W3C Pointer Events L1–L4](./part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md) → [Ch. 11 CSS `touch-action` Edge Cases & `overscroll-behavior`](./part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md) → [Ch. 12 Blink](./part_4_browser_engine_internals/12_blink_chromium_source_internals.md) · [Ch. 13 WebKit](./part_4_browser_engine_internals/13_webkit_safari_source_internals.md) · [Ch. 14 Gecko](./part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) → [Ch. 15 UA Stylesheets](./part_4_browser_engine_internals/15_cross_engine_source_verification.md) → [Ch. 29 3D/CSS `zoom`/SVG Coords & Nested Arbitration](./part_1_foundations/29_css_transforms_coordinate_geometry_and_pointer_lock.md)
- **Crossing DOM boundaries (Shadow DOM, OOPIFs, `<dialog>`, `popover`, Focus, HTML5 DnD)**
  → [Ch. 27 Shadow DOM, Iframes, Top Layer, Focus & HTML5 DnD](./part_3_web_standards_and_css/27_shadow_dom_iframes_top_layer_focus_and_dnd.md) → [Ch. 29 Nested Arbitration & Pointer Lock](./part_1_foundations/29_css_transforms_coordinate_geometry_and_pointer_lock.md)
- **Debugging a Safari / iOS / Chrome / Firefox / WebView / In-App Browser quirk**
  → [Workarounds Registry (`W1`–`W103`)](./reference/browser_quirks_and_workarounds.md) → [Ch. 16 Safari/WebKit Quirks](./part_5_browser_quirks_and_trackpads/16_safari_webkit_quirks_catalog.md) → [Ch. 17 Chromium & Gecko Quirks](./part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) → [Ch. 28 WebViews, IABs, Electron, Tauri & WebView2](./part_5_browser_quirks_and_trackpads/28_webview_hybrid_containers_and_inapp_browsers.md) → [Errata & Live Bugs](./reference/errata_and_live_engine_bugs.md)
- **Supporting trackpads, desktop mouse gesture translation & hybrid 2-in-1 devices (WCAG 2.2 SC 2.5.6)**
  → [Ch. 32 Touch-to-Desktop Mouse Translation & Hybrid Input](./part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md) → [Ch. 18 WebKit `GestureEvent` & Force Touch](./part_5_browser_quirks_and_trackpads/18_webkit_proprietary_gesture_and_force.md) → [Ch. 19 Trackpad Events Across Browsers](./part_5_browser_quirks_and_trackpads/19_trackpad_events_across_browsers.md) → [Ch. 31 Trackpad Web API Mechanics, Latching & Lifecycles](./part_5_browser_quirks_and_trackpads/31_trackpad_web_api_mechanics_latching_and_lifecycle.md) → [Ch. 09 USB HID, `DirectManipulation`, `libgestures`, Wayland](./part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md)
- **Integrating with React / Angular / Vue / Svelte / Solid / Lit, WAAPI / ScrollTimeline / ViewTransitions & On-Device ML**
  → [Ch. 30 Frameworks, Gesture Animations & ML Models](./part_6_toolkits_and_domains/30_web_frameworks_animations_and_ml_gestures.md) → [Ch. 26 INP & Zero-Jank Patterns](./part_4_browser_engine_internals/26_event_timing_inp_scheduling_and_perf.md)
- **Writing reliable cross-browser tests & fuzzers**
  → [Testing Decision Guide (`T01`–`T68`)](./reference/testing_decision_guide.md) → [Ch. 24 WPT, Interop, WebDriver, CDP & Security](./part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md) → [Ch. 25 §24.9 `PointerTraceRecorder`](./part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md#249-interactive-diagnostics--telemetry-checklist)
- **Accessibility, RTL / i18n & domain patterns (sheets, canvases, maps, editors, safety-critical)**
  → [Ch. 03 HCI & WCAG 2.2](./part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) → [Ch. 21 Domain Architectures](./part_6_toolkits_and_domains/21_domain_architectures_and_history.md) → [Ch. 22 Safety-Critical & Emerging](./part_6_toolkits_and_domains/22_safety_critical_and_emerging_touch.md) → [Ch. 23 i18n, RTL & IMEs](./part_6_toolkits_and_domains/23_i18n_rtl_vertical_scripts_and_ime.md)

---

## Full End-to-End Stack Map

```mermaid
flowchart LR
    P1["Part 1: Foundations (PCAP Hardware, Math, 3D Coords, HCI, WCAG)"] --> P2["Part 2: OS & Native Stacks (evdev, HID, AOSP, Darwin, Win32, Wayland)"]
    P2 --> P3["Part 3: Web Standards (TE/PE L1-L4, CSS touch-action, Shadow DOM, Top Layer, DnD)"]
    P3 --> P4["Part 4: Browser Engine Source (Blink, WebKit, Gecko, Event Timing / INP)"]
    P4 --> P5["Part 5: Browser Quirks, WebKit GestureEvent, Trackpads, Mouse Translation & WebViews"]
    P5 --> P6["Part 6: Toolkits, Frameworks, Animations, ML, Domains, Safety & i18n"]
    P6 --> P7["Part 7: WPT, Testing, Security & TS Reference Cookbook"]
```

---

## Complete Chapter Directory

### Part 1 · Foundations (Hardware, Math, Coordinate Geometry & HCI)

| Ch. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **01** | `§18` | [Capacitive Hardware, Stylus Protocols, Latency & Haptics](./part_1_foundations/01_capacitive_hardware_stylus_haptics.md) | Self vs. mutual capacitance, TDDI/in-cell stackups, DSP baseline/watershed/`GhostTouch` EMI, lift-off peel, EMR/AES/MPP/USI/Apple Pencil, WALT latency budgets, ERM/LRA/piezo, FF 129 Vibration API removal & iOS 26.5 switch haptics | 712 L · 105 KB · 75 URLs |
| **02** | `§8` | [Mathematical Foundations, Signal Processing & Physics](./part_1_foundations/02_math_algorithms_signal_processing.md) | Python/RK4-verified equations: beat frequencies, centroid-jump proofs, Android MAD rotation anisotropy (`+3.26%`/`+41.42%`), closed-form 2D Procrustes, slop subtraction, `LSQ2`/Impulse/`1€`/Kalman, decay/rubber-band/spring physics, `$1`–`$Q` recognizers | 1,151 L · 119 KB · 60 URLs |
| **03** | `§7` | [Gesture Taxonomy, HCI Ergonomics & WCAG 2.2 Accessibility](./part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) | Complete 1–5F & stylus taxonomy, Fitts/FFitts/Steering laws, Holz & Baudisch fat-finger PIP model, Hoober 2013/2017 grip postures, latency JNDs (`2.38 ms` drag), pinch landing skew, WCAG 2.2 SC 2.5.1–2.5.8, VoiceOver/TalkBack | 721 L · 116 KB · 116 URLs |
| **29** | `§30` | [Transformed Coordinate Spaces, Nested Arbitration & Pointer Lock](./part_1_foundations/29_css_transforms_coordinate_geometry_and_pointer_lock.md) | Python-verified 3D `perspective()` ray-casting & $3\times 3$ planar homography (handles singular `scaleZ(0)`), standardized CSS `zoom` (`Element.currentCSSZoom`, Safari 26.4), `offsetX/Y` zoom scaling trap, SVG `getScreenCTM()` (`Bug 209220`), `GeometryUtils` disabled in all 3 engines, `GestureArenaCoordinator`, Pointer Lock (`1250 ms` cooldown, Chrome Android 144, FF 152 `unadjustedMovement`), Fullscreen & Screen Orientation | 1,468 L · 105 KB |

### Part 2 · OS & Native Input Stacks

| Ch. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **04** | `§1` | [Android AOSP Core Timing, Slop & Recognizers](./part_2_os_and_native_stacks/04_android_aosp_core_gestures.md) | Pinned `ViewConfiguration.java` (`400 ms` long-press history, `XLARGE` 1.5× asymmetry, API 36.1/37 getters), `GestureDetector.java` FSM (`FLAG_CANCELED` gap, `AMBIGUOUS_GESTURE`/`DEEP_PRESS`), `ScaleGestureDetector.java` QuickScale, Compose defaults | 749 L · 84 KB · 42 URLs |
| **05** | `§2` | [Android `VelocityTracker`, Native Pipeline & Fling Physics](./part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) | All 11 `VelocityTracker.cpp` strategies (`LSQ2` vs. `IMPULSE`, centered 7-sum fast path, `40 ms` stop), `InputTransport.cpp` resampling (`5 ms`/`8 ms`), `MotionPredictor`, `UnwantedInteractionBlocker`, `OverScroller` spline, `EdgeEffect`, `EdgeBackGestureHandler` | 724 L · 80 KB · 46 URLs |
| **06** | `§15` | [Linux `evdev` Multi-Touch & Extended AOSP Systems](./part_2_os_and_native_stacks/06_linux_evdev_and_aosp_systems.md) | Kernel MT Type A vs. Type B (`ABS_MT_*`, `SYN_DROPPED` recovery), `TouchInputMapper`, `TouchpadInputMapper` (`libgestures`), `InputDispatcher` (`pilferPointers`, Android 15 `WindowManager.transferTouchGesture`, `0.8f` occlusion), `View`/`ViewGroup`/`TouchDelegate`/`RecyclerView`, Wear OS, foldables | 1,017 L · 102 KB · 44 URLs |
| **07** | `§3` | [Apple UIKit/SwiftUI, Windows, Flutter, RNGH & `libinput`](./part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) | `UIGestureRecognizer` & `UIScrollView` (`0.998`/`0.99`, `c = 0.55` analytical link to Flutter `0.52·(1-u)²`), SwiftUI defaults, Win32/WinRT cross-slide, Flutter `constants.dart` & `GestureArenaManager`, RNGH `v3.5.1`, `libinput` (Dec 2026) | 648 L · 97 KB · 128 URLs |
| **08** | `§16` | [Apple Darwin, IOKit, ProMotion, Haptics, AppKit & visionOS](./part_2_os_and_native_stacks/08_apple_darwin_iokit_deep_internals.md) | IOKit/`backboardd`, `UIView.hitTest` (`alpha < 0.01`), `UITouch` async estimation backfilling, Apple Pencil `force / sin(altitudeAngle)`, ProMotion & iOS 18 `UIUpdateLink`, WWDC14/18/23 springs, Taptic/`CHHapticEngine`, AppKit `NSEvent.Phase.mayBegin`, watchOS & visionOS | 1,188 L · 133 KB · 138 URLs |
| **09** | `§17` | [USB HID Digitizers, Windows, ChromeOS `libgestures`, Wayland & X11](./part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) | USB HID Page `0x0D` (`0x01`–`0x60`, Parallel/Hybrid, `100 µs` `Scan Time`), `WM_POINTER`, WHCP/HLK certification, browser `DirectManipulation` patterns, `libgestures` 16-stage stack (shared by Android 14+), Wayland `wl_touch`/`zwp_pointer_gestures_v1`/`zwp_tablet_tool_v2`, XInput 2.2/2.4 | 994 L · 114 KB · 78 URLs |

### Part 3 · Web Standards, CSS & DOM Boundaries

| Ch. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **10** | `§4` | [W3C Touch Events (L1–L2) & Pointer Events (L1–L4) Specs](./part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md) | Normative evolution through **PE L3 REC (Jun 30, 2026)** & **PE L4 WD (Oct 8, 2026)**, `spherical2tilt`/`tilt2spherical`, chorded buttons, pointer capture DOM-removal & `click` ordering, coalesced/predicted events, `touch-action` flat-tree algorithm, 8 event-ordering sequences, passive defaults | 1,010 L · 98 KB · 28 URLs |
| **11** | `§13` | [CSS `touch-action` Edge Cases, Scrolling, Viewport & Media Queries](./part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md) | Rotated transforms, RTL/writing modes, iframes, SVG, `pointer-events: none`, stylus handwriting, `overscroll-behavior: chain` & non-scrollable containers, Scroll Snap L2 `pair`, `scrollend`, `overflow-anchor`, `interactivity`, `VisualViewport` pinch-zoom math, MQ4/5, `scroll()`/`view()` timelines | 1,254 L · 119 KB · 85 URLs |
| **27** | `§28` | [Shadow DOM, Iframes/OOPIFs, Top-Layer (`<dialog>`/`popover`), Focus & HTML5 DnD](./part_3_web_standards_and_css/27_shadow_dom_iframes_top_layer_focus_and_dnd.md) | Open/closed `ShadowRoot` retargeting, async `composedPath() === []` trap, `pointerenter`/`leave` `composed: false`, OOPIF black-hole & subframe mouse-capture asymmetry, HTML `popover="auto"` strict-identity light-dismiss (`LightDismissFromClick`), `CloseWatcher`, Safari `<button>` focus (`Bug 22261`), Chrome 148 & iOS `UIDragInteraction` HTML5 DnD collision matrix | 779 L · 96 KB · 108 URLs |

### Part 4 · Live Browser Engine Source Internals & Performance

| Ch. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **12** | `§10` | [Chromium / Blink C++ Source Internals](./part_4_browser_engine_internals/12_blink_chromium_source_internals.md) | Pinned `chromium/chromium@3146de2ee9d3` (Dec 2026): `cc::TouchAction` inverted internal bits (`kInternalPanXScrolls`, `kInternalNotWritable`), `StyleAdjuster`, `TouchActionRegion`, 3-tier `TouchActionFilter`, `PointerEventManager`, `(0,0)` `CreatePointerCancelEvent`, `TouchTimeoutHandler`, `overscroll-behavior`, `scroll-snap` (`1/3`) | 896 L · 97 KB · 76 URLs |
| **13** | `§11` | [WebKit / Safari C++, ObjC++ & Swift Source Internals](./part_4_browser_engine_internals/13_webkit_safari_source_internals.md) | Pinned `WebKit/WebKit@61a42e4075d6` (Dec 2026): `TouchAction`, `StyleAdjuster::computeUsedTouchAction`, `EventRegion` IPC, iOS 3-layer stack (`WKContentViewInteraction.mm`, `WKDeferringGestureRecognizer.swift`), `(0,0)` `cancelPointer` proof, `elementWasRemovedSlow` early return, `touchIndex == 0` coalescing, `ContentChangeObserver` | 738 L · 100 KB · 189 URLs |
| **14** | `§12` | [Gecko / Firefox & Stylo Rust Source Internals](./part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) | Pinned `mozilla-firefox/firefox@3b9fb2f9da7a` (Dec 2026): Stylo `TouchAction(u8)`, WebRender inverted disabled bitset, standalone `pinch-zoom` fast-path vs. fallback bug, APZ `TouchBlockState` / `Axis` / `AndroidVelocityTracker` / `GestureEventListener`, `PointerEventHandler`, `PositionedEventTargeting` | 709 L · 91 KB · 135 URLs |
| **15** | `§20` | [Cross-Engine Source Verification & UA Stylesheets](./part_4_browser_engine_internals/15_cross_engine_source_verification.md) | Closes all 25 Wave-1 gaps verbatim: `KalmanPredictor` constants, 3-engine UA `html.css` matrix, `5 s` `UserActivation`, rotated `touch-action` proof, `Navigator::MaxTouchPoints()` dual RFP, AOSP `View.java` / `config.xml` / `TouchInputMapper` / `IInputConstants`, Compose `pointerSlop` (`1/144`) & `RecyclerView.onPointerUp` | 1,109 L · 98 KB · 164 URLs |
| **26** | `§27` | [Event Timing API, INP, Main-Thread Frame Scheduling & Zero-Jank Performance](./part_4_browser_engine_internals/26_event_timing_inp_scheduling_and_perf.md) | Baseline Dec 2025 Event Timing + `interactionId` state machines across Blink, Gecko & WebKit (custom drags count toward INP; WebKit scalar `m_pendingPointerDown` multi-touch bug), `BeginMainFrame` & `pointerrawupdate` alignment, LoAF (`Chrome 123+`), `scheduler.yield()` (`Chrome 129+`/`FF 142+`), zero-GC 120–240 Hz patterns | 705 L · 76 KB · 110 URLs |

### Part 5 · Browser Quirks, WebKit `GestureEvent`, Trackpads, Desktop Mouse Translation & Embedded WebViews

| Ch. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **16** | `§5` | [Safari & WebKit Quirks Catalog (iOS 9.3–26 / Safari 13–27.3)](./part_5_browser_quirks_and_trackpads/16_safari_webkit_quirks_catalog.md) | Full Bugzilla catalog: `touch-action`, 350 ms double-tap, click delegation, sticky hover, stuck pointers, edge dead zones, `setPointerCapture`, iOS 15–26 loupe/selection, `user-select` prefix through Safari 27.2, `contextmenu` gap, Safari 18.2 PE L3, Safari 26.2 fractional coords & `scrollend`, Liquid Glass, `WKWebView`/PWA matrix | 729 L · 108 KB · 142 URLs |
| **17** | `§6` | [Chromium & Gecko Quirks & Internal Gesture Detectors](./part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) | Chrome Android `12 mm` min scaling span override, additive `showpress` long-press (`500`/`650 ms`), `LSQ2_RESTRICTED`, ACK timeout, Chrome 129/142/144/148 milestones, Samsung/WebView, Gecko APZ desktop vs. Android prefs, FF 148/150 milestones, `getPredictedEvents()` stub, 7-browser matrix | 542 L · 98 KB · 213 URLs |
| **18** | `§25` | [WebKit Proprietary `GestureEvent` & Force Touch Events](./part_5_browser_quirks_and_trackpads/18_webkit_proprietary_gesture_and_force.md) | `<WebKitAdditions>` boundaries, `'ongesturestart' in window === false` on macOS, non-passive `gesture*` sync IPC trap, unordered `NSSet` pair swap, `gesture*` `preventDefault()` suppressing `wheel(ctrlKey: true)`, `deltaY = -100·magnification`, dropped modifiers, Force Touch `webkitForce`, Gecko `[ChromeOnly]` `SimpleGestureEvent` & IE `MSGesture` | 905 L · 89 KB · 120 URLs |
| **19** | `§26` | [Trackpad & Indirect Touchpad Events Across Browsers](./part_5_browser_quirks_and_trackpads/19_trackpad_events_across_browsers.md) | Indirect `pointerType: "mouse"`, Android 14+ external touchpad & iPadOS Magic Keyboard, 17×10 OS × Browser matrix, `WheelEvent.momentum` (Chrome 151!), Gecko `deltaMode`-first read mutation, trackpad pinch formulas, `touch-action: none` vs `wheel`, 3-finger drag, `TrackpadNormalizer` TS helper | 1,298 L · 123 KB · 93 URLs |
| **28** | `§29` | [Embedded WebViews, In-App Browsers & Hybrid Desktop/Mobile Runtimes](./part_5_browser_quirks_and_trackpads/28_webview_hybrid_containers_and_inapp_browsers.md) | 9-container matrix: `WKWebView` (Safari 26.4 parent-recognizer fix + `Bug 329600`), `SFSafariViewController`, Standalone PWA, Social IABs (sheet hijack & 2026 UA rot), Android `AwContents`/`AwSettings`/Partial CCT phantom `ACTION_DOWN`, Capacitor (`WEBVIEW_VERSION_WITH_SAFE_AREA_FIX = 140`), `react-native-webview`, Electron (`HTCAPTION`, v23 `scroll-touch-*` removal), `WebView2` `Settings5/6/9`, Tauri (`WebKitGTK` `GtkGestureZoom` ignoring `touch-action`) | 922 L · 110 KB · 97 URLs |
| **31** | `§32` | [Trackpad Web API Mechanics: Cancelability, Latching, Hover, `scrollend` & WebHID](./part_5_browser_quirks_and_trackpads/31_trackpad_web_api_mechanics_latching_and_lifecycle.md) | 3-engine `WheelEvent.cancelable` mid-gesture flip (`kEventNonBlocking` / `NonBlocking` / Gecko `SetContentResponse`), scroll latching (`500 ms` Blink / `100 ms` WebKit / `1500 ms` Gecko), tap-to-click vs. physical click & OS `contextmenu` split, `persistentDeviceId` mouse collision, hover-on-scroll synthesis, `scrollsnap*`/`scrollend` rubber-band timelines, `webkitDirectionInvertedFromDevice`, WebHID `hid_blocklist.cc`, Pointer Lock `unadjustedMovement`, Gamepad touchpads & W3C archaeology | 884 L · 110 KB |
| **32** | `§33` | [Touch-to-Desktop Mouse Translation, Compatibility Synthesis & Hybrid Input](./part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md) | OS touch→mouse promotion (`MI_WP_SIGNATURE = 0xFF515780`, XI 2.2 `XIPointerEmulated`, Wayland `wl_touch` vs. XWayland, iPadOS/ChromeOS/Android 15–16 Desktop), WCAG 2.2 SC 2.5.6 hybrid switching, live Blink/WebKit/Gecko compatibility mouse synthesis & `InputDeviceCapabilities.firesTouchEvents`, 18-gesture touch→mouse translation matrix (MapLibre, Three.js `OrbitControls`, Figma, Blender), per-`pointerType` slop (`4 px` mouse), task-disarmed post-drag `click` suppression, chord-safe middle-click autoscroll, X1/X2 (`button: 3/4`, Firefox 162+), `Shift+Wheel` macOS vs. Win/Linux double-swap fix, `1000–8000 Hz` gaming-mouse downsampling & strict TS `DesktopGestureAdapter` | 1,018 L · 114 KB · 63 URLs |

### Part 6 · Toolkits, Frameworks, Animations, ML & Specialized Domains

| Ch. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **20** | `§21` | [Open-Source UI Toolkits, RTOS & Game Engines Source Audit](./part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) | 10 pinned repos (210 line-verified URLs): Qt 6, GTK 4, LVGL v10, Godot 4, Unity `InputSystem`/`uGUI`, Avalonia UI, Kivy — defaults, physics, 16 real upstream bugs & 12 regression tests | 713 L · 133 KB · 228 URLs |
| **21** | `§19` | [Domain Architectures & Historical Timeline (1965–2026)](./part_6_toolkits_and_domains/21_domain_architectures_and_history.md) | ProseMirror & CodeMirror 6, infinite canvases (wet-ink rollback, `desynchronized`, WICG Ink API), verbatim MapLibre GL JS v6.x, Vaul bottom sheets, Embla Carousel, virtual joysticks & WebXR, 1965–2026 history & `Apple v. Samsung` patents | 980 L · 106 KB · 55 URLs |
| **22** | `§22` | [Safety-Critical Environments & Emerging Touch Modalities](./part_6_toolkits_and_domains/22_safety_critical_and_emerging_touch.md) | Automotive (NHTSA 2 s / 12 s, Euro NCAP 2026 physical controls, AAOS `76 dp`), FAA AC 20-175 flight deck, medical gloves/saline/IEC 60601, ADA/508/EAA 2025 kiosks & PCI PIN-on-glass, TUIO tabletops, ultrasonic & electrovibration surface haptics | 1,034 L · 102 KB · 92 URLs |
| **23** | `§23` | [i18n, RTL Mirroring, Vertical Scripts, IMEs & Handedness](./part_6_toolkits_and_domains/23_i18n_rtl_vertical_scripts_and_ime.md) | Material 3 & Apple HIG RTL mirroring rules, CSSOM negative `scrollLeft` convergence, 10 `direction × writing-mode` delta transforms, Japanese/Chinese/Mongolian vertical reading, 12-key Kana flick, SHARK² glide typing, IME composition, left-handed biomechanics | 876 L · 91 KB · 75 URLs |
| **30** | `§31` | [Frontend Framework Event Systems, Gesture Animations & ML Recognition](./part_6_toolkits_and_domains/30_web_frameworks_animations_and_ml_gestures.md) | React 19.3 passive root delegation & `StrictMode`, Angular 22.3 zoneless `markViewDirty` trap, Vue 3.5, Svelte 5.60, SolidJS, Lit `moveBefore()`; WAAPI scrubbing, Baseline Oct 2026 Scroll-Driven Animations vs. Pointer Events, View Transitions `hasUAVisualTransition` Baseline 2026; DTW/HMM/Bayesian (*PredicTaps*), Chromium `NeuralStylusPalmDetectionFilter` & AOSP `EdgeBackGestureHandler` TFLite architectures | 733 L · 85 KB · 74 URLs |

### Part 7 · Testing, Security & Standalone Reference Cookbook

| Ch. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **24** | `§14` | [WPT/Interop, Automation Protocols, Security & Ecosystem](./part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md) | WPT & Interop 2022–2027 (`#1427`), 10 failures of synthetic DOM events, WebDriver Classic/BiDi, CDP, Playwright, XCUITest, Espresso, HTML User Activation (`5` exact events), tapjacking, fingerprinting, React Aria / `@use-gesture` / tldraw / Leaflet postmortems | 721 L · 82 KB · 124 URLs |
| **25** | `§24` | [Reference TypeScript Gesture Engine, Recipes, CSS & 50 Anti-Patterns](./part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md) | Standalone strict TS engine (`PointerSession`, 2D Procrustes, multi-strategy `VelocityTracker`, `OneEuroFilter`, analytical `Spring`, FSMs), **6 WCAG-compliant UI recipes**, **7 defensive CSS reset profiles**, **50 anti-patterns + E1–E8** (`Status` + `Test Tier`), runtime-verified **`PointerTraceRecorder`** | 7,963 L · 351 KB · 2 URLs |

### Appendices (Library-Specific)

| App. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **A** | `§9` | [Hammer.js Evolution (`v2.0 → v2.1 → v3.0`) & Codebase Audit](./appendices/appendix_a_hammerjs_v2_v3_comparison.md) | Isolated comparative audit: `v2.0.8` → `v2.1.0-rc.3` → `v3.0.0-alpha.1` (`Hammer.css` commit `795a6c4`), all 7 concrete recognizers, `VelocityTracker`, `touch-action` lattice, 29 documented quirks, and forward-looking cross-engine takeaways | 509 L · 81 KB |

---

## Internal Section Prefix Cross-Reference Map

Internal chapter headings retain their original research-track section prefixes (`§1`–`§33`) so every intra-chapter table of contents and cross-reference link (`e.g. "see §11"` or `"see Section 33"`) remains exact and unbroken:

| Prefix | Chapter File | Prefix | Chapter File | Prefix | Chapter File |
|---|---|---|---|---|---|
| `§1` | [Ch. 04 — AOSP Core](./part_2_os_and_native_stacks/04_android_aosp_core_gestures.md) | `§12` | [Ch. 14 — Gecko Source](./part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) | `§23` | [Ch. 23 — i18n, RTL & IME](./part_6_toolkits_and_domains/23_i18n_rtl_vertical_scripts_and_ime.md) |
| `§2` | [Ch. 05 — Android Pipeline](./part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) | `§13` | [Ch. 11 — CSS & Viewport](./part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md) | `§24` | [Ch. 25 — TS Cookbook](./part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md) |
| `§3` | [Ch. 07 — UIKit/Win/Flutter](./part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) | `§14` | [Ch. 24 — WPT & Testing](./part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md) | `§25` | [Ch. 18 — WebKit GestureEvent](./part_5_browser_quirks_and_trackpads/18_webkit_proprietary_gesture_and_force.md) |
| `§4` | [Ch. 10 — W3C Specs](./part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md) | `§15` | [Ch. 06 — evdev & AOSP Sys](./part_2_os_and_native_stacks/06_linux_evdev_and_aosp_systems.md) | `§26` | [Ch. 19 — Trackpad Events](./part_5_browser_quirks_and_trackpads/19_trackpad_events_across_browsers.md) |
| `§5` | [Ch. 16 — Safari Quirks](./part_5_browser_quirks_and_trackpads/16_safari_webkit_quirks_catalog.md) | `§16` | [Ch. 08 — Apple IOKit](./part_2_os_and_native_stacks/08_apple_darwin_iokit_deep_internals.md) | `§27` | [Ch. 26 — Event Timing & INP](./part_4_browser_engine_internals/26_event_timing_inp_scheduling_and_perf.md) |
| `§6` | [Ch. 17 — Chrome/FF Quirks](./part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) | `§17` | [Ch. 09 — HID/Win/Wayland](./part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) | `§28` | [Ch. 27 — Shadow/OOPIF/DnD](./part_3_web_standards_and_css/27_shadow_dom_iframes_top_layer_focus_and_dnd.md) |
| `§7` | [Ch. 03 — Taxonomy & WCAG](./part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) | `§18` | [Ch. 01 — Hardware](./part_1_foundations/01_capacitive_hardware_stylus_haptics.md) | `§29` | [Ch. 28 — WebViews & Hybrid](./part_5_browser_quirks_and_trackpads/28_webview_hybrid_containers_and_inapp_browsers.md) |
| `§8` | [Ch. 02 — Math & Physics](./part_1_foundations/02_math_algorithms_signal_processing.md) | `§19` | [Ch. 21 — Domains & History](./part_6_toolkits_and_domains/21_domain_architectures_and_history.md) | `§30` | [Ch. 29 — 3D/Zoom/PtrLock](./part_1_foundations/29_css_transforms_coordinate_geometry_and_pointer_lock.md) |
| `§9` | [Appendix A — Hammer.js](./appendices/appendix_a_hammerjs_v2_v3_comparison.md) | `§20` | [Ch. 15 — Source Verification](./part_4_browser_engine_internals/15_cross_engine_source_verification.md) | `§31` | [Ch. 30 — Frameworks/Anim/ML](./part_6_toolkits_and_domains/30_web_frameworks_animations_and_ml_gestures.md) |
| `§10` | [Ch. 12 — Blink Source](./part_4_browser_engine_internals/12_blink_chromium_source_internals.md) | `§21` | [Ch. 20 — UI Toolkits Source](./part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) | `§32` | [Ch. 31 — Trackpad Web APIs](./part_5_browser_quirks_and_trackpads/31_trackpad_web_api_mechanics_latching_and_lifecycle.md) |
| `§11` | [Ch. 13 — WebKit Source](./part_4_browser_engine_internals/13_webkit_safari_source_internals.md) | `§22` | [Ch. 22 — Safety-Critical](./part_6_toolkits_and_domains/22_safety_critical_and_emerging_touch.md) | `§33` | [Ch. 32 — Touch-to-Mouse](./part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md) |

---

## Pinned Upstream Source Repositories & Specifications

All code snippets, line numbers, enums, and constants in the source-audit chapters trace to these exact upstream commits and publication dates:

| Repository / Specification | Pinned Commit / Version | Snapshot Date |
|---|---|---|
| `chromium/chromium` (`main`) | `3146de2ee9d3` (Ch. 12–19) · `81385fb2a4` (Ch. 26–30) · `2ef011aa12` (Ch. 31) · `2c3dcb4c43` (Ch. 32) | 2026-12-06 / 2026-12-16 |
| `WebKit/WebKit` (`main`) | `61a42e4075d6` (Ch. 13–19) · `741227ecb3` (Ch. 26–29) · `96a8957d8b` (Ch. 31) · `c5405966b6` (Ch. 32) | 2026-12-06 / 2026-12-16 |
| `mozilla-firefox/firefox` (`main`) | `3b9fb2f9da7a` (Ch. 14–19) · `6db35b8f6d` (Ch. 26–29) · `935724ec42` (Ch. 31) · `d5a9ac1714` (Ch. 32) | 2026-12-05 / 2026-12-16 |
| `w3c/pointerevents` (L3 REC / L4 WD) | `REC-pointerevents3-20260630` · L4 WD `7affe62fa4` | 2026-06-30 / 2026-10-08 |
| `w3c/touch-events` (L2 CG Final Report) | `163ad31680` (Non-standards-track CG Final Report) | 2024-07-04 |
| `whatwg/dom`, `whatwg/html`, `whatwg/fullscreen` | `c970de8d8f` · `1c556c5897` · `8ddc5e5a19` | 2026-12-12 |
| `w3c/csswg-drafts`, `w3c/event-timing`, `w3c/pointerlock`, `w3c/screen-orientation`, `w3c/gamepad`, `WICG/webhid` | `35ceacb13f` · `a2f18d7` · `c2692a6b60` · `3ac81744dc` · `ee8c1dd960` · `3c85c594f3` | 2026-12-12 |
| `mdn/browser-compat-data` | `281833962b09` · `5ffb51db7f` · `e80a913af8` | 2026-12 |
| `aosp-mirror/platform_frameworks_base` | `1cdfff555f4a21f71ccc978290e2e212e2f8b168` *(+ googlesource blobs)* | 2025-03-27 / `main` |
| `GrapheneOS/platform_frameworks_native` *(unmodified AOSP)* | `6c03d26b7ebba4c041aff4b4bfd48262b38043ad` | 2026-12-01 |
| `aosp-mirror/platform_packages_apps_Settings` | `7c598253ff60f06f8e6fe046f18fd88e9daa72d3` | 2025-03-24 |
| `androidx/androidx` (`compose` / `recyclerview`) | `f40868662ced629bbdf35a988e5a9d3a9606b76f` · `0f0742bc4d` | 2026-12 |
| `flutter/flutter` & `react-native-gesture-handler` | `f1b05b46` · `79642b329b` · `v2.29.0` (`56b85271`) & `v3.5.1` | 2026-12 |
| `mix-mirror/libinput` & `chromiumos/platform/gestures` | `2b2ea5da` · `b1640b40fe62` | 2026-12 |
| `qt/qtbase` & `qt/qtdeclarative` (`6.13.0-alpha1`) | `0410419a4a9c` · `f7c4ce6b6c` · `2459ddab0d7e` | 2026-12 |
| `GNOME/gtk` (`4.25.2`), `lvgl/lvgl` (`10.0.0-dev`), `godotengine/godot` (`4.8.0-rc`) | `e64640ba6e86` · `09b18c3fcb` · `ddf73f115966` · `5ba7e0ac415f` | 2026-12 |
| `Unity` (`InputSystem 1.20.3` / `uGUI 7.1.0`), `Avalonia` (`12.3`), `Kivy` (`3.0.0.dev0`) | `2fdaceac36f1` · `3f3cc29177de` · `b90a75d728a5` · `68f325d119d9` | 2026 |
| `electron/electron`, `tauri-apps/wry`, `tauri-apps/tauri`, `ionic-team/capacitor`, `react-native-webview` | `d68d43e19e` · `eb9c719f95` · `96a0dd9315` · `3b5896e0b3` · `7b70587c0c` | 2026-12 |
| `facebook/react` (`19.3.1`), `angular/angular` (`22.3.3`), `vuejs/core` (`3.5.47`), `sveltejs/svelte` (`5.60.2`), `lit/lit` | `bd1b10d824` · `5dd2c450a1` · `c38f697f17` · `d404d7ac04` · `b17fb14470` | 2026-12 |
| `maplibre/maplibre-gl-js`, `mrdoob/three.js`, `davidjerleke/embla-carousel`, `adobe/react-spectrum`, `codemirror/view` | `ea43bac65d` · `7332f52c48` · `edf55d173d` · `6a96100def` · `fbff59ba00` | 2026-12-16 |
| `hammerjs/hammer.js` (`Hammer.css`, Appendix A only) | `795a6c46f26107917e23cc1bbe5aa63a7166000e` | 2026-12-06 |

---

## Verification & Evidence Discipline

- **Primary sources first:** Every numerical constant, timeout, slop, bitmask, bug ID, and algorithm traces to upstream source code, normative W3C/WHATWG/USB-IF/WCAG specifications, regulatory texts, or peer-reviewed HCI papers.
- **Explicit uncertainty tags:** Closed-source platform defaults (e.g., private Apple UIKit constants, Apple `<WebKitAdditions/...>` headers, WinRT internal `ninput.dll` deceleration values) are explicitly tagged `[empirical]`, `[closed-source]`, or `[unverified]` — never fabricated.
- **Independent verification:** Mathematical equations in [Ch. 02](./part_1_foundations/02_math_algorithms_signal_processing.md) and 3D planar homography unprojection in [Ch. 29](./part_1_foundations/29_css_transforms_coordinate_geometry_and_pointer_lock.md) were checked numerically with Python + RK4 integration (`< 3×10⁻¹³ px` error); `PointerTraceRecorder` in [Ch. 25 §24.9](./part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md#249-interactive-diagnostics--telemetry-checklist) and `DesktopGestureAdapter` in [Ch. 32 §33.5](./part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md#335-standalone-typescript-reference-pointertype-adaptive-gesture--mouse-fallback-adapter) were executed on Node 22; 210 commit-pinned blob URLs in [Ch. 20](./part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) were audited against downloaded upstream snapshots.
