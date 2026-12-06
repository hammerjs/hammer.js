# Touch & Pointer Gestures: Comprehensive Source Knowledge Base

An **independent, source-verified, textbook-grade engineering reference** covering the entire touch, stylus, and trackpad gesture stack — from projected-capacitive electric fields and Linux `evdev` packets through Android AOSP, Apple Darwin/UIKit, Windows HID/`DirectManipulation`, ChromeOS `libgestures`, W3C specifications, **live C++/Rust/Objective-C++/Swift browser engine source code** (`Blink`, `WebKit`, `Gecko`), CSS `touch-action` and scrolling primitives, cross-browser quirks, HCI psychophysics, WCAG 2.2 accessibility, signal-processing math, safety-critical standards, internationalization, testing protocols, and a standalone TypeScript reference architecture.

> **Design Goal:** Written as an enduring, **library-independent** reference for engineers authoring gesture libraries, choosing abstractions, tuning constants, deciding which browser quirks genuinely require workarounds, and writing reliable cross-browser tests. Any comparison to Hammer.js (`v2.0 → v2.1 → v3.0`) is cleanly isolated in [Appendix A](./appendices/appendix_a_hammerjs_v2_v3_comparison.md).
>
> **Verification Snapshot:** **December 6, 2026** · **32 linked Markdown files** (`25` core chapters + `1` isolated appendix + `5` quick-reference guides + this index) · **30,753 lines** · **337,741 words** · **2.99 MiB (3,134,141 bytes)** · **40 Mermaid diagrams** · **2,366 unique verified external source URLs** (incl. **90 distinct WebKit/Chromium/Mozilla bug tracker links** and commit-pinned upstream repository permalinks).

---

## Start Here: Quick-Reference Guides

Jump straight here while coding, reviewing PRs, tuning thresholds, or writing tests:

| Guide | What You'll Find |
|---|---|
| **[Master Constants & Physics Matrix](./reference/master_constants_matrix.md)** | Side-by-side timings, slops, velocities, velocity-tracker windows, axis-lock angles, pinch spans, fling/rubber-band/spring physics, hardware ceilings & UA stylesheets across **20+ platforms/engines/toolkits** |
| **[Browser Quirks & Workarounds Triage Registry](./reference/browser_quirks_and_workarounds.md)** | **65 verified quirks** tagged `MUST WORKAROUND`, `VERSION-GATED`, `OPT-IN / TRACKPAD`, `UNFIXABLE`, or `DROP (LEGACY)` with exact version ceilings, minimal fixes & test tiers |
| **[Testing & Automation Decision Guide](./reference/testing_decision_guide.md)** | 4-tier pyramid (Unit vs. CDP vs. WebDriver/BiDi vs. Real Device `XCUITest`/Espresso), automation traps & blind spots, and a **41-item regression test checklist** |
| **[Errata & Live Engine Bugs Registry](./reference/errata_and_live_engine_bugs.md)** | Live C++/ObjC++/Rust/Java bugs caught in `HEAD` snapshots, W3C spec errata, **MDN/BCD discrepancies**, Microsoft Docs errata & stale source comments |
| **[Glossary, Units & Coordinate Spaces](./reference/glossary_and_units.md)** | `dp`/`pt`/`CSS px`/`DIP`/`epx`/`HIMETRIC`/`mm`, `px/ms` vs `px/s` 1000× traps, CW vs CCW angle signs, layout vs visual viewport & canonical definitions |

---

## Task-Based Reading Tracks

Pick a track based on what you are solving right now:

- **Building or refactoring a recognizer (`Tap`, `Pan`, `Swipe`, `Pinch`, `Rotate`, `Press`, `QuickScale`)**
  → [Master Constants](./reference/master_constants_matrix.md) → [Ch. 02 Math & Geometry](./part_1_foundations/02_math_algorithms_signal_processing.md) → [Ch. 04 Android `GestureDetector` & `ScaleGestureDetector`](./part_2_os_and_native_stacks/04_android_aosp_core_gestures.md) → [Ch. 07 UIKit & Flutter Arena](./part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) → [Ch. 25 Reference TS Cookbook](./part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md)
- **Designing or tuning a `VelocityTracker` / fling inertia**
  → [Ch. 01 Hardware & Lift-Off Peel](./part_1_foundations/01_capacitive_hardware_stylus_haptics.md) → [Ch. 02 Velocity, 1€ & Physics Math](./part_1_foundations/02_math_algorithms_signal_processing.md) → [Ch. 05 Android `VelocityTracker.cpp` & `OverScroller`](./part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) → [Ch. 08 Apple `UIScrollView` & WWDC Springs](./part_2_os_and_native_stacks/08_apple_darwin_iokit_deep_internals.md)
- **Implementing CSS `touch-action`, scrolling & pointer capture**
  → [Ch. 10 W3C Pointer Events L1–L4](./part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md) → [Ch. 11 CSS `touch-action` Edge Cases & `overscroll-behavior`](./part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md) → [Ch. 12 Blink](./part_4_browser_engine_internals/12_blink_chromium_source_internals.md) · [Ch. 13 WebKit](./part_4_browser_engine_internals/13_webkit_safari_source_internals.md) · [Ch. 14 Gecko](./part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) → [Ch. 15 UA Stylesheets & Verification](./part_4_browser_engine_internals/15_cross_engine_source_verification.md)
- **Debugging a Safari / iOS / Chrome / Firefox quirk**
  → [Workarounds Registry](./reference/browser_quirks_and_workarounds.md) → [Ch. 16 Safari/WebKit Quirks](./part_5_browser_quirks_and_trackpads/16_safari_webkit_quirks_catalog.md) → [Ch. 17 Chromium & Gecko Quirks](./part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) → [Errata & Live Bugs](./reference/errata_and_live_engine_bugs.md) → [Ch. 25 §24.8 50 Anti-Patterns](./part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md#248-the-50-entry-touch-gesture-anti-pattern--failure-mode-encyclopedia)
- **Supporting macOS / Windows / Wayland / iPadOS / Android trackpads & WebKit `GestureEvent`**
  → [Ch. 18 WebKit `GestureEvent` & Force Touch](./part_5_browser_quirks_and_trackpads/18_webkit_proprietary_gesture_and_force.md) → [Ch. 19 Trackpad Events Across Browsers](./part_5_browser_quirks_and_trackpads/19_trackpad_events_across_browsers.md) → [Ch. 09 USB HID, `DirectManipulation`, `libgestures`, Wayland](./part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md)
- **Writing reliable cross-browser tests & fuzzers**
  → [Testing Decision Guide](./reference/testing_decision_guide.md) → [Ch. 24 WPT, Interop, WebDriver, CDP & Security](./part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md) → [Ch. 25 §24.9 `PointerTraceRecorder`](./part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md#249-interactive-diagnostics--telemetry-checklist)
- **Accessibility, RTL / i18n & domain patterns (sheets, canvases, maps, editors)**
  → [Ch. 03 HCI & WCAG 2.2](./part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) → [Ch. 21 Domain Architectures](./part_6_toolkits_and_domains/21_domain_architectures_and_history.md) → [Ch. 22 Safety-Critical & Emerging](./part_6_toolkits_and_domains/22_safety_critical_and_emerging_touch.md) → [Ch. 23 i18n, RTL & IMEs](./part_6_toolkits_and_domains/23_i18n_rtl_vertical_scripts_and_ime.md)

---

## Full End-to-End Stack Map

```mermaid
flowchart LR
    P1["Part 1: Foundations (PCAP Hardware, Math, HCI, WCAG)"] --> P2["Part 2: OS & Native Stacks (evdev, HID, AOSP, Darwin, Win32, Wayland)"]
    P2 --> P3["Part 3: Web Standards (TE L1-L2, PE L1-L4, CSS touch-action)"]
    P3 --> P4["Part 4: Browser Engine Source (Blink, WebKit, Gecko)"]
    P4 --> P5["Part 5: Browser Quirks, WebKit GestureEvent & Trackpads"]
    P5 --> P6["Part 6: UI Toolkits, Domains, Safety-Critical & i18n"]
    P6 --> P7["Part 7: WPT, Testing, Security & TS Reference Cookbook"]
```

---

## Complete Chapter Directory

### Part 1 · Foundations (Hardware, Math & HCI)

| Ch. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **01** | `§18` | [Capacitive Hardware, Stylus Protocols, Latency & Haptics](./part_1_foundations/01_capacitive_hardware_stylus_haptics.md) | Self vs. mutual capacitance, TDDI/in-cell stackups, DSP baseline/watershed/`GhostTouch` EMI, lift-off peel, EMR/AES/MPP/USI/Apple Pencil, WALT latency budgets, ERM/LRA/piezo, FF 129 Vibration API removal & iOS 26.5 switch haptics | 712 L · 105 KB · 75 URLs |
| **02** | `§8` | [Mathematical Foundations, Signal Processing & Physics](./part_1_foundations/02_math_algorithms_signal_processing.md) | Python/RK4-verified equations: beat frequencies, centroid-jump proofs, Android MAD rotation anisotropy (`+3.26%`/`+41.42%`), closed-form 2D Procrustes, slop subtraction, `LSQ2`/Impulse/`1€`/Kalman, decay/rubber-band/spring physics, `$1`–`$Q` recognizers | 1,151 L · 119 KB · 60 URLs |
| **03** | `§7` | [Gesture Taxonomy, HCI Ergonomics & WCAG 2.2 Accessibility](./part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) | Complete 1–5F & stylus taxonomy, Fitts/FFitts/Steering laws, Holz & Baudisch fat-finger PIP model, Hoober 2013/2017 grip postures, latency JNDs (`2.38 ms` drag), pinch landing skew, WCAG 2.2 SC 2.5.1–2.5.8, VoiceOver/TalkBack | 721 L · 116 KB · 116 URLs |

### Part 2 · OS & Native Input Stacks

| Ch. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **04** | `§1` | [Android AOSP Core Timing, Slop & Recognizers](./part_2_os_and_native_stacks/04_android_aosp_core_gestures.md) | Pinned `ViewConfiguration.java` (`400 ms` long-press history, `XLARGE` 1.5× asymmetry, API 36.1/37 getters), `GestureDetector.java` FSM (`FLAG_CANCELED` gap, `AMBIGUOUS_GESTURE`/`DEEP_PRESS`), `ScaleGestureDetector.java` QuickScale, Compose defaults | 749 L · 84 KB · 42 URLs |
| **05** | `§2` | [Android `VelocityTracker`, Native Pipeline & Fling Physics](./part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) | All 11 `VelocityTracker.cpp` strategies (`LSQ2` vs. `IMPULSE`, centered 7-sum fast path, `40 ms` stop), `InputTransport.cpp` resampling (`5 ms`/`8 ms`), `MotionPredictor`, `UnwantedInteractionBlocker`, `OverScroller` spline, `EdgeEffect`, `EdgeBackGestureHandler` | 724 L · 80 KB · 46 URLs |
| **06** | `§15` | [Linux `evdev` Multi-Touch & Extended AOSP Systems](./part_2_os_and_native_stacks/06_linux_evdev_and_aosp_systems.md) | Kernel MT Type A vs. Type B (`ABS_MT_*`, `SYN_DROPPED` recovery), `TouchInputMapper`, `TouchpadInputMapper` (`libgestures`), `InputDispatcher` (`pilferPointers`, Android 15 `WindowManager.transferTouchGesture`, `0.8f` occlusion), `View`/`ViewGroup`/`TouchDelegate`/`RecyclerView`, Wear OS, foldables | 1,017 L · 102 KB · 44 URLs |
| **07** | `§3` | [Apple UIKit/SwiftUI, Windows, Flutter, RNGH & `libinput`](./part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) | `UIGestureRecognizer` & `UIScrollView` (`0.998`/`0.99`, `c = 0.55` analytical link to Flutter `0.52·(1-u)²`), SwiftUI defaults, Win32/WinRT cross-slide, Flutter `constants.dart` & `GestureArenaManager`, RNGH `v3.5.1`, `libinput` (Dec 2026) | 648 L · 97 KB · 128 URLs |
| **08** | `§16` | [Apple Darwin, IOKit, ProMotion, Haptics, AppKit & visionOS](./part_2_os_and_native_stacks/08_apple_darwin_iokit_deep_internals.md) | IOKit/`backboardd`, `UIView.hitTest` (`alpha < 0.01`), `UITouch` async estimation backfilling, Apple Pencil `force / sin(altitudeAngle)`, ProMotion & iOS 18 `UIUpdateLink`, WWDC14/18/23 springs, Taptic/`CHHapticEngine`, AppKit `NSEvent.Phase.mayBegin`, watchOS & visionOS | 1,188 L · 133 KB · 138 URLs |
| **09** | `§17` | [USB HID Digitizers, Windows, ChromeOS `libgestures`, Wayland & X11](./part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) | USB HID Page `0x0D` (`0x01`–`0x60`, Parallel/Hybrid, `100 µs` `Scan Time`), `WM_POINTER`, WHCP/HLK certification, browser `DirectManipulation` patterns, `libgestures` 16-stage stack (shared by Android 14+), Wayland `wl_touch`/`zwp_pointer_gestures_v1`/`zwp_tablet_tool_v2`, XInput 2.2/2.4 | 994 L · 114 KB · 78 URLs |

### Part 3 · Web Standards & CSS

| Ch. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **10** | `§4` | [W3C Touch Events (L1–L2) & Pointer Events (L1–L4) Specs](./part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md) | Normative evolution through **PE L3 REC (Jun 30, 2026)** & **PE L4 WD (Oct 8, 2026)**, `spherical2tilt`/`tilt2spherical`, chorded buttons, pointer capture DOM-removal & `click` ordering, coalesced/predicted events, `touch-action` flat-tree algorithm, 8 event-ordering sequences, passive defaults | 1,010 L · 98 KB · 28 URLs |
| **11** | `§13` | [CSS `touch-action` Edge Cases, Scrolling, Viewport & Media Queries](./part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md) | Rotated transforms, RTL/writing modes, iframes, SVG, `pointer-events: none`, stylus handwriting, `overscroll-behavior: chain` & non-scrollable containers, Scroll Snap L2 `pair`, `scrollend`, `overflow-anchor`, `interactivity`, `VisualViewport` pinch-zoom math, MQ4/5, `scroll()`/`view()` timelines | 1,254 L · 119 KB · 85 URLs |

### Part 4 · Live Browser Engine Source Internals

| Ch. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **12** | `§10` | [Chromium / Blink C++ Source Internals](./part_4_browser_engine_internals/12_blink_chromium_source_internals.md) | Pinned `chromium/chromium@3146de2ee9d3` (Dec 2026): `cc::TouchAction` inverted internal bits (`kInternalPanXScrolls`, `kInternalNotWritable`), `StyleAdjuster`, `TouchActionRegion`, 3-tier `TouchActionFilter`, `PointerEventManager`, `(0,0)` `CreatePointerCancelEvent`, `TouchTimeoutHandler`, `overscroll-behavior`, `scroll-snap` (`1/3`) | 896 L · 97 KB · 76 URLs |
| **13** | `§11` | [WebKit / Safari C++, ObjC++ & Swift Source Internals](./part_4_browser_engine_internals/13_webkit_safari_source_internals.md) | Pinned `WebKit/WebKit@61a42e4075d6` (Dec 2026): `TouchAction`, `StyleAdjuster::computeUsedTouchAction`, `EventRegion` IPC, iOS 3-layer stack (`WKContentViewInteraction.mm`, `WKDeferringGestureRecognizer.swift`), `(0,0)` `cancelPointer` proof, `elementWasRemovedSlow` early return, `touchIndex == 0` coalescing, `ContentChangeObserver` | 738 L · 100 KB · 189 URLs |
| **14** | `§12` | [Gecko / Firefox & Stylo Rust Source Internals](./part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) | Pinned `mozilla-firefox/firefox@3b9fb2f9da7a` (Dec 2026): Stylo `TouchAction(u8)`, WebRender inverted disabled bitset, standalone `pinch-zoom` fast-path vs. fallback bug, APZ `TouchBlockState` / `Axis` / `AndroidVelocityTracker` / `GestureEventListener`, `PointerEventHandler`, `PositionedEventTargeting` | 709 L · 91 KB · 135 URLs |
| **15** | `§20` | [Cross-Engine Source Verification & UA Stylesheets](./part_4_browser_engine_internals/15_cross_engine_source_verification.md) | Closes all 25 Wave-1 gaps verbatim: `KalmanPredictor` constants, 3-engine UA `html.css` matrix, `5 s` `UserActivation`, rotated `touch-action` proof, `Navigator::MaxTouchPoints()` dual RFP, AOSP `View.java` / `config.xml` / `TouchInputMapper` / `IInputConstants`, Compose `pointerSlop` (`1/144`) & `RecyclerView.onPointerUp` | 1,109 L · 98 KB · 164 URLs |

### Part 5 · Browser Quirks, WebKit `GestureEvent` & Trackpads

| Ch. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **16** | `§5` | [Safari & WebKit Quirks Catalog (iOS 9.3–26 / Safari 13–27.3)](./part_5_browser_quirks_and_trackpads/16_safari_webkit_quirks_catalog.md) | Full Bugzilla catalog: `touch-action`, 350 ms double-tap, click delegation, sticky hover, stuck pointers, edge dead zones, `setPointerCapture`, iOS 15–26 loupe/selection, `user-select` prefix through Safari 27.2, `contextmenu` gap, Safari 18.2 PE L3, Safari 26.2 fractional coords & `scrollend`, Liquid Glass, `WKWebView`/PWA matrix | 729 L · 108 KB · 142 URLs |
| **17** | `§6` | [Chromium & Gecko Quirks & Internal Gesture Detectors](./part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) | Chrome Android `12 mm` min scaling span override, additive `showpress` long-press (`500`/`650 ms`), `LSQ2_RESTRICTED`, ACK timeout, Chrome 129/142/144/148 milestones, Samsung/WebView, Gecko APZ desktop vs. Android prefs, FF 148/150 milestones, `getPredictedEvents()` stub, 7-browser matrix | 542 L · 98 KB · 213 URLs |
| **18** | `§25` | [WebKit Proprietary `GestureEvent` & Force Touch Events](./part_5_browser_quirks_and_trackpads/18_webkit_proprietary_gesture_and_force.md) | `<WebKitAdditions>` boundaries, `'ongesturestart' in window === false` on macOS, non-passive `gesture*` sync IPC trap, unordered `NSSet` pair swap, `gesture*` `preventDefault()` suppressing `wheel(ctrlKey: true)`, `deltaY = -100·magnification`, dropped modifiers, Force Touch `webkitForce`, Gecko `[ChromeOnly]` `SimpleGestureEvent` & IE `MSGesture` | 905 L · 89 KB · 120 URLs |
| **19** | `§26` | [Trackpad & Indirect Touchpad Events Across Browsers](./part_5_browser_quirks_and_trackpads/19_trackpad_events_across_browsers.md) | Indirect `pointerType: "mouse"`, Android 14+ external touchpad & iPadOS Magic Keyboard, 17×10 OS × Browser matrix, `WheelEvent.momentum` (Chrome 151!), Gecko `deltaMode`-first read mutation, trackpad pinch formulas, `touch-action: none` vs `wheel`, 3-finger drag, `TrackpadNormalizer` TS helper | 1,298 L · 123 KB · 93 URLs |

### Part 6 · Cross-Platform Toolkits & Specialized Domains

| Ch. | Prefix | Title | Scope Highlights | Size |
|---|---|---|---|---|
| **20** | `§21` | [Open-Source UI Toolkits, RTOS & Game Engines Source Audit](./part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) | 10 pinned repos (210 line-verified URLs): Qt 6, GTK 4, LVGL v10, Godot 4, Unity `InputSystem`/`uGUI`, Avalonia UI, Kivy — defaults, physics, 16 real upstream bugs & 12 regression tests | 713 L · 133 KB · 228 URLs |
| **21** | `§19` | [Domain Architectures & Historical Timeline (1965–2026)](./part_6_toolkits_and_domains/21_domain_architectures_and_history.md) | ProseMirror & CodeMirror 6, infinite canvases (wet-ink rollback, `desynchronized`, WICG Ink API), verbatim MapLibre GL JS v6.x, Vaul bottom sheets, Embla Carousel, virtual joysticks & WebXR, 1965–2026 history & `Apple v. Samsung` patents | 980 L · 106 KB · 55 URLs |
| **22** | `§22` | [Safety-Critical Environments & Emerging Touch Modalities](./part_6_toolkits_and_domains/22_safety_critical_and_emerging_touch.md) | Automotive (NHTSA 2 s / 12 s, Euro NCAP 2026 physical controls, AAOS `76 dp`), FAA AC 20-175 flight deck, medical gloves/saline/IEC 60601, ADA/508/EAA 2025 kiosks & PCI PIN-on-glass, TUIO tabletops, ultrasonic & electrovibration surface haptics | 1,034 L · 102 KB · 92 URLs |
| **23** | `§23` | [i18n, RTL Mirroring, Vertical Scripts, IMEs & Handedness](./part_6_toolkits_and_domains/23_i18n_rtl_vertical_scripts_and_ime.md) | Material 3 & Apple HIG RTL mirroring rules, CSSOM negative `scrollLeft` convergence, 10 `direction × writing-mode` delta transforms, Japanese/Chinese/Mongolian vertical reading, 12-key Kana flick, SHARK² glide typing, IME composition, left-handed biomechanics | 876 L · 91 KB · 75 URLs |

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

Internal chapter headings retain their original research-track section prefixes (`§1`–`§26`) so every intra-chapter table of contents and cross-reference link (`e.g. "see §11"` or `"see Section 25"`) remains exact and unbroken:

| Prefix | Chapter File | Prefix | Chapter File | Prefix | Chapter File |
|---|---|---|---|---|---|
| `§1` | [Ch. 04 — AOSP Core](./part_2_os_and_native_stacks/04_android_aosp_core_gestures.md) | `§10` | [Ch. 12 — Blink Source](./part_4_browser_engine_internals/12_blink_chromium_source_internals.md) | `§19` | [Ch. 21 — Domains & History](./part_6_toolkits_and_domains/21_domain_architectures_and_history.md) |
| `§2` | [Ch. 05 — Android Pipeline](./part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) | `§11` | [Ch. 13 — WebKit Source](./part_4_browser_engine_internals/13_webkit_safari_source_internals.md) | `§20` | [Ch. 15 — Source Verification](./part_4_browser_engine_internals/15_cross_engine_source_verification.md) |
| `§3` | [Ch. 07 — UIKit/Win/Flutter](./part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) | `§12` | [Ch. 14 — Gecko Source](./part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) | `§21` | [Ch. 20 — UI Toolkits Source](./part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| `§4` | [Ch. 10 — W3C Specs](./part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md) | `§13` | [Ch. 11 — CSS & Viewport](./part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md) | `§22` | [Ch. 22 — Safety-Critical](./part_6_toolkits_and_domains/22_safety_critical_and_emerging_touch.md) |
| `§5` | [Ch. 16 — Safari Quirks](./part_5_browser_quirks_and_trackpads/16_safari_webkit_quirks_catalog.md) | `§14` | [Ch. 24 — WPT & Testing](./part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md) | `§23` | [Ch. 23 — i18n, RTL & IME](./part_6_toolkits_and_domains/23_i18n_rtl_vertical_scripts_and_ime.md) |
| `§6` | [Ch. 17 — Chrome/FF Quirks](./part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) | `§15` | [Ch. 06 — evdev & AOSP Sys](./part_2_os_and_native_stacks/06_linux_evdev_and_aosp_systems.md) | `§24` | [Ch. 25 — TS Cookbook](./part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md) |
| `§7` | [Ch. 03 — Taxonomy & WCAG](./part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) | `§16` | [Ch. 08 — Apple IOKit](./part_2_os_and_native_stacks/08_apple_darwin_iokit_deep_internals.md) | `§25` | [Ch. 18 — WebKit GestureEvent](./part_5_browser_quirks_and_trackpads/18_webkit_proprietary_gesture_and_force.md) |
| `§8` | [Ch. 02 — Math & Physics](./part_1_foundations/02_math_algorithms_signal_processing.md) | `§17` | [Ch. 09 — HID/Win/Wayland](./part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) | `§26` | [Ch. 19 — Trackpad Events](./part_5_browser_quirks_and_trackpads/19_trackpad_events_across_browsers.md) |
| `§9` | [Appendix A — Hammer.js](./appendices/appendix_a_hammerjs_v2_v3_comparison.md) | `§18` | [Ch. 01 — Hardware](./part_1_foundations/01_capacitive_hardware_stylus_haptics.md) | | |

---

## Pinned Upstream Source Repositories & Specifications

All code snippets, line numbers, enums, and constants in the source-audit chapters trace to these exact upstream commits and publication dates:

| Repository / Specification | Pinned Commit / Version | Snapshot Date |
|---|---|---|
| `chromium/chromium` (`main`) | `3146de2ee9d3b09a22c779734fb1abade20f14aa` | 2026-12-06 |
| `WebKit/WebKit` (`main`) | `61a42e4075d6e98346cd096c82cdba41861a1d32` | 2026-12-06 |
| `mozilla-firefox/firefox` (`main`) | `3b9fb2f9da7aca14f092375a815b3194d58f7607` | 2026-12-05 |
| `w3c/pointerevents` (L3 REC / L4 WD) | `REC-pointerevents3-20260630` · L4 WD `7affe62fa4` | 2026-06-30 / 2026-10-08 |
| `w3c/touch-events` (L2 CG Final Report) | Non-standards-track CG Final Report | 2024-07-04 |
| `mdn/browser-compat-data` | `281833962b094fd19558aaecbeedead57641f395` | 2026-12 |
| `aosp-mirror/platform_frameworks_base` | `1cdfff555f4a21f71ccc978290e2e212e2f8b168` *(+ googlesource blobs)* | 2025-03-27 / `main` |
| `GrapheneOS/platform_frameworks_native` *(unmodified AOSP)* | `6c03d26b7ebba4c041aff4b4bfd48262b38043ad` | 2026-12-01 |
| `aosp-mirror/platform_packages_apps_Settings` | `7c598253ff60f06f8e6fe046f18fd88e9daa72d3` | 2025-03-24 |
| `androidx/androidx` (`compose` / `recyclerview`) | `f40868662ced629bbdf35a988e5a9d3a9606b76f` | 2026-12-05 |
| `flutter/flutter` | `f1b05b46` | 2026 |
| `software-mansion/react-native-gesture-handler` | `v2.29.0` (`56b85271`) & `v3.5.1` | 2026 |
| `mix-mirror/libinput` | `2b2ea5da` | 2026-12-03 |
| `chromiumos/platform/gestures` (`libgestures`) | `b1640b40fe62f9ae9a991e8a4674ee9e991dbc99` | 2026 |
| `qt/qtbase` & `qt/qtdeclarative` (`6.13.0-alpha1`) | `0410419a4a9c` · `2459ddab0d7e` | 2026 |
| `GNOME/gtk` (`4.25.2`) | `e64640ba6e86` | 2026 |
| `lvgl/lvgl` (`10.0.0-dev`) | `ddf73f115966` | 2026 |
| `godotengine/godot` (`4.8.0-rc`) | `5ba7e0ac415f` | 2026 |
| `Unity-Technologies/InputSystem` (`1.20.3`) & `uGUI` (`7.1.0`) | `2fdaceac36f1` · `3f3cc29177de` | 2026 |
| `AvaloniaUI/Avalonia` (`12.3.999`) | `b90a75d728a5` | 2026 |
| `kivy/kivy` (`3.0.0.dev0`) | `68f325d119d9` | 2026 |
| `hammerjs/hammer.js` (`Hammer.css`, Appendix A only) | `795a6c46f26107917e23cc1bbe5aa63a7166000e` | 2026-12-06 |

---

## Verification & Evidence Discipline

- **Primary sources first:** Every numerical constant, timeout, slop, bitmask, bug ID, and algorithm traces to upstream source code, normative W3C/WHATWG/USB-IF/WCAG specifications, regulatory texts, or peer-reviewed HCI papers.
- **Explicit uncertainty tags:** Closed-source platform defaults (e.g., private Apple UIKit constants, Apple `<WebKitAdditions/...>` headers, WinRT internal `ninput.dll` deceleration values) are explicitly tagged `[empirical]`, `[closed-source]`, or `[unverified]` — never fabricated.
- **Independent verification:** Mathematical equations in [Ch. 02](./part_1_foundations/02_math_algorithms_signal_processing.md) were checked numerically with Python + RK4 integration; `PointerTraceRecorder` in [Ch. 25 §24.9](./part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md#249-interactive-diagnostics--telemetry-checklist) was executed on Node 22; 210 commit-pinned blob URLs in [Ch. 20](./part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) were audited against downloaded upstream snapshots.
