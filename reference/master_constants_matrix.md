> **Quick Reference · Master Constants Matrix** · [Master Index](../README.md) · [Workarounds Index](./browser_quirks_and_workarounds.md) · [Testing Guide](./testing_decision_guide.md) · [Errata & Engine Bugs](./errata_and_live_engine_bugs.md) · [Glossary & Units](./glossary_and_units.md)

# Master Cross-Platform Gesture Constants & Physics Matrix

A unified, source-verified side-by-side lookup of timings, spatial slops, velocities, directional lock angles, multi-touch spans, velocity tracker parameters, inertial/spring physics, hardware certification ceilings, and ergonomic target floors across **20+ operating systems, browser engines, UI toolkits, and web gesture libraries**.

> **Unit caution:** Never compare raw numbers without checking units and anchor semantics. `1 dp` = `1 pt` = `1 DIP` = `1 CSS px` = `1/160 in` (Android/Flutter, `0.15875 mm`) vs. `1/96 in` (CSS reference pixel, `0.2646 mm` at nominal desktop viewing distance; scaled to logical `dp`/`pt` on mobile at `width=device-width`). Velocity units vary by **1000×** (`px/s` vs. `px/ms`). Double-tap timeout anchors vary between `up₁ → down₂`, `down₁ → down₂`, and `end₁ → end₂`. See [Glossary & Units](./glossary_and_units.md).

---

## Table of Contents

1. [Tap, Double-Tap, Press & Long-Press Timings](#1-tap-double-tap-press--long-press-timings)
2. [Spatial Slops & Distance Thresholds](#2-spatial-slops--distance-thresholds)
3. [Velocity Bounds & Swipe Thresholds](#3-velocity-bounds--swipe-thresholds)
4. [Velocity Tracker Algorithms & Windows](#4-velocity-tracker-algorithms--windows)
5. [Axis-Lock, Breakout & Cone Angles](#5-axis-lock-breakout--cone-angles)
6. [Multi-Touch Pinch / Scale & Rotate Thresholds](#6-multi-touch-pinch--scale--rotate-thresholds)
7. [Inertial Decay, Fling Spline, Rubber-Band & Spring Physics](#7-inertial-decay-fling-spline-rubber-band--spring-physics)
8. [Input Resampling, Prediction & Compositor Timeouts](#8-input-resampling-prediction--compositor-timeouts)
9. [Touch Target Size, Ergonomics & Human Timing Floors](#9-touch-target-size-ergonomics--human-timing-floors)
10. [Hardware Certification & Physical Sensing Ceilings](#10-hardware-certification--physical-sensing-ceilings)
11. [Cross-Engine UA Stylesheet Defaults](#11-cross-engine-ua-stylesheet-defaults)
12. [Event Timing / INP, LoAF, Pointer Lock, WebViews & OS ML Thresholds](#12-event-timing--inp-loaf-pointer-lock-webviews--os-ml-thresholds)

---

## 1. Tap, Double-Tap, Press & Long-Press Timings

| Platform / Engine / Toolkit | Press / ShowPress Delay | Pressed Visual Min | Single-Tap Max Duration | Double-Tap Min Time | Double-Tap Max Timeout | Double-Tap Anchor | Long-Press Default | Accessibility / User Range | Source Chapter |
|---|---|---|---|---|---|---|---|---|---|
| **Android AOSP (`ViewConfiguration` `main`)** | `100 ms` (`TAP_TIMEOUT`) | `64 ms` (`PRESSED_STATE_DURATION`) | — (unbounded if in slop & before LP) | `40 ms` (`DOUBLE_TAP_MIN_TIME`, `@hide`) | `300 ms` (`DOUBLE_TAP_TIMEOUT`) | `up₁ → down₂` (inclusive `[40, 300]`) | `400 ms` *(was `1000 ms` v1.0, `500 ms` pre-2016)* | `400` / `1000` / `1500 ms` (`Settings.Secure`) | [Ch. 04](../part_2_os_and_native_stacks/04_android_aosp_core_gestures.md), [Ch. 15](../part_4_browser_engine_internals/15_cross_engine_source_verification.md) |
| **Jetpack Compose (`AndroidViewConfiguration`)** | `100 ms` | — | — | `40 ms` | `300 ms` | `up₁ → down₂` (`awaitSecondDown`) | `400 ms` (follows OS setting) | Same as Android OS | [Ch. 04](../part_2_os_and_native_stacks/04_android_aosp_core_gestures.md), [Ch. 15](../part_4_browser_engine_internals/15_cross_engine_source_verification.md) |
| **Chromium Android (`gesture_detector.cc`)** | `100 ms` (`showpress_timeout`) | — | — | `40 ms` | `300 ms` | `up₁ → down₂` | **`500 ms` effective** *(adds `showpress`: `400 + 100`)* | Follows OS + `100 ms` | [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Chromium Aura Desktop / ChromeOS** | `150 ms` | — | — | `40 ms` | `300 ms` | `up₁ → down₂` | **`650 ms` effective** *(`500 + 150`)* | — | [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Gecko / Firefox APZ (`StaticPrefList.yaml`)** | — | — | `300 ms` (`apz.max_tap_time`) | — | `300 ms` (`apz.max_tap_time`) | `up₁ → down₂` (subtracts content wait) | `500 ms` (`ui.click_hold_context_menus.delay`) | OS-configurable | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md), [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Apple iOS UIKit (`UIGestureRecognizer`)** | `~150 ms` `[empirical]` (`UIScrollView.delaysContentTouches`) | — | `[closed-source]` | — | `~350 ms` `[empirical]` | `up₁ → down₂` | `500 ms` (`minimumPressDuration = 0.5 s`) | Haptic Touch: `~200 ms` Fast / `~500 ms` Default; Touch Accomm. `0.10–4.00 s` | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md), [Ch. 08](../part_2_os_and_native_stacks/08_apple_darwin_iokit_deep_internals.md) |
| **Apple SwiftUI** | — | — | — | — | OS default | OS default | `500 ms` (`LongPressGesture`) | Same as iOS | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **WebKit iOS (`WKContentViewInteraction.mm`)** | `120 ms` (`highlightDelay = 0.12 s`) | `100 ms` fade (`0.1_s`) | `750 ms` (`singleTapTimeThreshold`) | — | `350 ms` (`Bug 122212`) | UIKit recognizer | `500 ms` (`750 ms` legacy iOS ≤12 `tapAndHoldDelay`) | Same as iOS | [Ch. 13](../part_4_browser_engine_internals/13_webkit_safari_source_internals.md), [Ch. 16](../part_5_browser_quirks_and_trackpads/16_safari_webkit_quirks_catalog.md) |
| **Windows Win32** | — | — | — | — | `500 ms` (`GetDoubleClickTime`, max `5000 ms`) | `down₁ → down₂` | `[closed-source]` (`TouchMode_hold`) | `100–900 ms` Control Panel | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md), [Ch. 09](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) |
| **Flutter (`constants.dart`)** | `100 ms` (`kPressTimeout`) | — | — | `40 ms` (`kDoubleTapMinTime`) | `300 ms` (`kDoubleTapTimeout`) | **`down₁ → down₂`** *(differs from Android!)* | `500 ms` (`kLongPressTimeout`) | — | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **React Native Gesture Handler (`v2.29` / `v3.5.1`)** | — | — | `500 ms` (`maxDuration`) | — | **`200 ms`** *(native src; legacy docs say `500 ms`!)* | `up₁ → down₂` | `500 ms` (`minDurationMs`) | — | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **Linux `libinput` (touchpads, Dec 2026)** | — | — | `180 ms` (`DEFAULT_TAP_TIMEOUT_PERIOD`) | — | `160 + 20·n ms` tap-drag (`300 ms` drag-lock) | `up₁ → down₂` | `180 ms` hold (`40 ms` quick) | — | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **ChromeOS `libgestures` (touchpads / Android 14+)** | — | — | `200 ms` (`Tap Timeout = 0.2 s`) | — | `150 ms` (`Inter-Tap Timeout`), `300 ms` (`Tap Drag Timeout`) | `up₁ → down₂` | — | — | [Ch. 09](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) |
| **Qt 6 (`QPlatformTheme`)** | — | — | — | — | `400 ms` (`MouseDoubleClickInterval`) | OS override | `800 ms` (`500 ms` macOS/GTK3) | — | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **GTK 4 (`GtkSettings`)** | — | — | — | — | `400 ms` (`gtk-double-click-time`) | — | `500 ms` (`delay-factor ∈ [0.5, 2.0]`) | — | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **LVGL (`v10.0.0-dev`)** | — | — | — | — | `400 ms` (`double_click_time`, mod 3) | — | `400 ms` (`repeat = 100 ms`) | — | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Unity (`InputSystem 1.20.3` / `uGUI`)** | — | — | `200 ms` (`defaultTapTime`; `500 ms` slow tap) | — | `750 ms` (`InputSystem`) / `300 ms` (`uGUI`) | — | `400 ms` (`defaultHoldTime`) | — | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Avalonia UI (`12.3`)** | — | — | — | — | OS platform setting | — | `300 ms` (`HoldWaitDuration`) | — | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Kivy (`3.0.0.dev0`)** | — | — | `250 ms` (`scroll_timeout`) | — | `250 ms` (`375 ms` triple-tap) | — | — | — | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **MapLibre GL JS (`v6.x`)** | — | — | `500 ms` (`MAX_TOUCH_TIME`) | — | `500 ms` (`MAX_TAP_INTERVAL`) | — | — | — | [Ch. 21](../part_6_toolkits_and_domains/21_domain_architectures_and_history.md) |
| **ProseMirror (`prosemirror-view`)** | — | — | — | — | `500 ms` (`lastClick` single→double→triple) | — | — | — | [Ch. 21](../part_6_toolkits_and_domains/21_domain_architectures_and_history.md) |
| *Hammer.js `v3.0.0-alpha.1` (ref. only)* | — | — | `250 ms` (`Tap.time`) | **None (`0 ms`)** | `300 ms` (`Tap.interval` / `QuickScale.interval`) | `end₁ → end₂` (`Tap`); `end₁ → start₂` (`QuickScale`) | `251 ms` (`Press.time`) | — | [Appendix A](../appendices/appendix_a_hammerjs_v2_v3_comparison.md) |

---

## 2. Spatial Slops & Distance Thresholds

| Platform / Engine / Toolkit | Touch / Drag Slop | Paging / Pan Slop | Double-Tap Touch Slop (single tap drift) | Double-Tap Inter-Tap Slop (`tap₁ → tap₂`) | Mouse / Precise Slop | Stylus Handwriting Slop | Metric Shape | Source |
|---|---|---|---|---|---|---|---|---|
| **Android AOSP (`ViewConfiguration`)** | `8 dp` (`config_viewConfigurationTouchSlop`) | `16 dp` (`PAGING_TOUCH_SLOP`) | `8 dp` (`DOUBLE_TAP_TOUCH_SLOP`) | `100 dp` *(×1.5 on `XLARGE`!)* | — | `2 dp` (API 34; line margin `16 dp`) | $L_2$ circle (`dx² + dy² > slop²`) | [Ch. 04](../part_2_os_and_native_stacks/04_android_aosp_core_gestures.md) |
| **Android `AMBIGUOUS_GESTURE` (API 29+)** | `16 dp` (`× 2.0` linear, `× 4.0` squared) | — | **`8 dp` (not scaled!)** | — | — | — | $L_2$ | [Ch. 04](../part_2_os_and_native_stacks/04_android_aosp_core_gestures.md) |
| **Jetpack Compose** | `8 dp` (Android OS) | — | `8 dp` | **None (`awaitSecondDown` skips distance!)** | `touchSlop × (0.125 / 18)` = **`1/144`** | `2 dp` (`2 px` fallback pre-API 34) | $L_2$ | [Ch. 15](../part_4_browser_engine_internals/15_cross_engine_source_verification.md) |
| **Chromium Android** | `8 dp` *(doubles to `16 dp` when `touch_major == 0`!)* | — | `8 dp` | `100 dp` | — | `2 dp` | $L_2$ (`×4` sq for zero radius) | [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Chromium Aura Desktop / ChromeOS** | `15 DIP` (Desktop) / `6 DIP` (ChromeOS) | — | — | `20 DIP` | — | — | $L_2$ | [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Gecko / Firefox APZ** | `0.1 in` (Desktop) / **`0.06 in` (Android ≈ `9.6 dp`)** | `touch_move_tolerance`: `0.1 in` / `0.03 in` (Android) | — | `0.5 in` (Desktop) / **`0.3 in` (Android)** | — | — | $L_2$ (inches × DPI) | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md), [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Apple UIKit / SwiftUI** | `~10 pt` `[empirical]` (`DragGesture = 10 pt`, `LongPress = 10 pt`) | — | — | `~45 pt` *(WebKit `singleTapMovementThreshold = 45 pt`)* | — | — | $L_2$ | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md), [Ch. 13](../part_4_browser_engine_internals/13_webkit_safari_source_internals.md) |
| **Windows Win32 / Cross-Slide** | Cross-slide: `2.7 mm` (~`10 px`) | — | — | `SM_CXDOUBLECLK = 4 px` (mouse, 100% DPI) | `SM_CXDRAG = 4 px` | — | $L_\infty$ rectangle | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **Flutter (`constants.dart`)** | **`18.0 lp`** *(raised from `8.0`)* | **`36.0 lp`** (`kPanSlop = 2×`) | `18.0 lp` | `100.0 lp` | `1.0 lp` (mouse only; trackpad uses `18.0`) | — | $L_2$ | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **Linux `libinput`** | `1.3 mm` (`DEFAULT_TAP_MOVE_THRESHOLD`) | `0.5 mm` hold+motion | `1.3 mm` | — | — | — | $L_2$ (mm) | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **ChromeOS `libgestures`** | `2.0 mm` (`Tap Move Distance`) | `1.5 mm` (2F/3F/4F scroll/swipe) | `2.0 mm` | — | — | — | $L_2$ (mm) | [Ch. 09](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) |
| **Qt 6** | `10 px` (`StartDragDistance`) | `15 px` (`FlickStartDistance`) | — | `10 px` *(bug leaves Android at `10 px`)* | `5 px` (`MouseDoubleClickDistance`) | — | — | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **GTK 4** | `8 px` (`gtk-dnd-drag-threshold`; `GtkGestureDrag = 0 px`!) | — | — | `5 px` (mouse only) | `8 px` | — | Strict $L_\infty$ (`>`) | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **LVGL (`v10`)** | `10 px` (`scroll_limit`) | `50 px` (`gesture_min_distance`) | `10 px` | `10 px` (reuses `scroll_limit²`) | — | — | $L_2$ squared int | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Godot 4 / Unity** | Godot `10 px` (`ScrollContainer = 0 px`); Unity `10 raw physical px`! | — | Unity `tapRadius = 5 px` | — | — | — | $L_2$ (Godot) | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Avalonia UI / Kivy** | Avalonia `5 DIP`; Kivy **`20 sp` cumulative path** | — | — | Avalonia `4×4` (inflated `8×8`); Kivy `0.02` norm | — | — | Path length (Kivy) | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **MapLibre / Swiper / Embla** | MapLibre tap `30 px`; Swiper `5 px` | Embla `clamp(50, 225, 0.2·W)` | — | MapLibre `30 px` | — | — | — | [Ch. 21](../part_6_toolkits_and_domains/21_domain_architectures_and_history.md), [Ch. 24](../part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md) |
| *Hammer.js `v3.0.0-alpha.1` (ref. only)* | `10 px` (`Pan.threshold`) | `30 px` (`Swipe.threshold`) | `9 px` (`Tap.threshold`) | **`10 px` (`Tap.posThreshold`)** / `25 px` (`QuickScale`) | Same (`10 px`) | — | $L_2$ | [Appendix A](../appendices/appendix_a_hammerjs_v2_v3_comparison.md) |

---

## 3. Velocity Bounds & Swipe Thresholds

| Platform / Component | Native Unit | Min Fling / Swipe Velocity | Max Fling / Swipe Velocity | Min Distance / Ratio | Source |
|---|---|---|---|---|---|
| **Android AOSP `ViewConfiguration`** | `dp/s` | `50 dp/s` (`0.05 dp/ms`) | `8,000 dp/s` (`8.0 dp/ms`) | — | [Ch. 04](../part_2_os_and_native_stacks/04_android_aosp_core_gestures.md) |
| **Android `ViewPager`** | `dp/s` | `400 dp/s` | `8,000 dp/s` | `25 dp` (`16 dp` gutter) | [Ch. 05](../part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) |
| **Android `ItemTouchHelper`** | `dp/s` | `120 dp/s` escape velocity | `800 dp/s` max escape | `0.5f` width ratio | [Ch. 05](../part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md), [Ch. 15](../part_4_browser_engine_internals/15_cross_engine_source_verification.md) |
| **Flutter `constants.dart`** | `lp/s` | `50.0 lp/s` | `8,000.0 lp/s` | `5,000 lp/s` spring transfer cap | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **React Native Gesture Handler (`Fling`, Android)** | `px/s` | `2,000 px/s` | — | `800 ms` max duration, `30°` cone | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **Apple `UIPanGestureRecognizer` vs `UIScrollView`** | `pt/s` vs **`pt/ms`**! | — | — | **1000× unit split** between `pan.velocity(in:)` and `scrollViewWillEndDragging`! | [Ch. 08](../part_2_os_and_native_stacks/08_apple_darwin_iokit_deep_internals.md) |
| **Qt 6 `QQuickFlickable`** | `px/s` | `StartDragVelocity = 0` | `2,500 px/s` | `15 px` | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Avalonia UI `ScrollGestureRecognizer`** | `DIP/s` | `50 DIP/s` (stops at `5 DIP/s`) | `8,000 DIP/s` | `5 DIP` | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **LVGL (`v10`)** | `px/tick` (`33 ms`) | `3 px/tick` (`~90.9 px/s`) | — | `50 px` | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Vaul (bottom sheet)** | `px/ms` | `0.4 px/ms` (`400 px/s`) | — | `0.25` height ratio (`CLOSE_THRESHOLD`) | [Ch. 21](../part_6_toolkits_and_domains/21_domain_architectures_and_history.md) |
| **Embla Carousel** | `px/ms` | `0.1 px/ms` (`100 px/s`) | — | `clamp(50, 225, 0.20 · W)` | [Ch. 21](../part_6_toolkits_and_domains/21_domain_architectures_and_history.md) |
| **MapLibre GL JS `HandlerInertia`** | `px/s` / `°/s` | Bearing `60 °/s` (stops `1 °/s`) | Pan `1,400 px/s`, Bearing `1,200 °/s` | — | [Ch. 21](../part_6_toolkits_and_domains/21_domain_architectures_and_history.md) |
| **ChromeOS `libgestures` drumroll guard** | `mm/s` | `400.0 mm/s` (`Drumroll Speed Thresh`) | — | `Max Speed Change Factor = 15.0` | [Ch. 09](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) |
| *Hammer.js `v3.0.0-alpha.1` (ref. only)* | **`px/ms`** | `0.3 px/ms` (`300 px/s`) | **`80 px/ms` (`80,000 px/s`)** | `30 px` | [Appendix A](../appendices/appendix_a_hammerjs_v2_v3_comparison.md) |

---

## 4. Velocity Tracker Algorithms & Windows

| Engine / Framework | Default Strategy | History Buffer | Time Horizon | Assume-Stopped Gap | `UP` Coordinate Handling | Special Notes | Source |
|---|---|---|---|---|---|---|---|
| **Android AOSP (planar X/Y)** | **Unweighted `LSQ2`** *(11 strategies in enum)* | `20` samples | `100 ms` *(Legacy: `200 ms`)* | `40 ms` | **Skipped** (`ACTION_UP` only runs `>40 ms` check) | Skips `isResampled` samples; centered 7-sum fast path; auto-downgrades to linear at `m = 2` | [Ch. 05](../part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) |
| **Android AOSP (differential `AXIS_SCROLL`)** | **`IMPULSE`** (sole allowed) | `20` samples | `100 ms` | `40 ms` | N/A | Signed kinetic energy $v = \operatorname{sgn}(W)\sqrt{2\|W\|}$; duplicate coords add zero work | [Ch. 05](../part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) |
| **Chromium Android** | **`LSQ2`** *(NO `IMPULSE` in Chromium!)* | `20` samples | `100 ms` | `40 ms` (move) / **`80 ms` (up)** | — | — | [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Chromium Aura Desktop / ChromeOS** | **`LSQ2_RESTRICTED`** | `20` samples | `100 ms` | `40 ms` / `80 ms` | — | Zeroes velocity if $v \cdot d < 0$ vs. net displacement (prevents lift-off whiplash!) | [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Gecko / Firefox Desktop APZ** | `SimpleVelocityTracker` (unweighted mean) | `5` samples | `100 ms` | — | — | `MIN_VELOCITY_SAMPLE_TIME = 5 ms` | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) |
| **Gecko / Firefox Android APZ** | `AndroidVelocityTracker` (unweighted `LSQ2`) | `20` samples | `100 ms` | `40 ms` | — | Gram-Schmidt QR; ported from Chromium | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) |
| **Flutter (default / Android)** | Unweighted `LSQ2` | `20` samples | `100 ms` (`minSamples = 3`) | `40 ms` | — | — | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **Flutter iOS / macOS emulation** | 3-sample weighted FIR | `3` segments | — | — | — | iOS: `0.60·v[-2] + 0.35·v[-1] + 0.05·v[0]`; macOS: `0.15 / 0.65 / 0.20` | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **Qt 6 `QQuickFlickable`** | Sample-index EMA | — | — | — | — | `KalmanGain = 0.7f` | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **GTK 4 `GtkGestureSwipe`** | 2-point secant | — | `150 ms` | — | — | Truncates `double → int`; `guint32` underflow if `evtime < 150` | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **LVGL (`v10`)** | Q9 linear-age weighted integer average | `8` samples | — | — | — | Zero floating point | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Godot 4 `Input::VelocityTrack`** | Disjoint fixed buckets | — | `100 ms` | — | — | Returns `(0, 0)` for drags `< 100 ms`! | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **MapLibre GL JS / Embla** | Sliding buffer average | — | `60 ms` (`160 ms` cutoff) / `170 ms` | — | — | — | [Ch. 21](../part_6_toolkits_and_domains/21_domain_architectures_and_history.md) |
| *Hammer.js `v3.0.0-alpha.1` (ref. only)* | **Recency-weighted `LSQ1`** (`w = 0.1 + 0.9u²`) | `32` (`Float64Array`) | `100 ms` | `40 ms` | **`endSample()` drops peel shift** (`size >= 3`) | Coalesced events capped at `250 Hz` (`4 ms`); `20 ms` VSync outer dupe filter | [Appendix A](../appendices/appendix_a_hammerjs_v2_v3_comparison.md) |

---

## 5. Axis-Lock, Breakout & Cone Angles

| Engine / Component | Lock Ratio / Inequality | Equivalent Half-Angle | Breakout / Rail-Free Rule | Source |
|---|---|---|---|---|
| **Android `ViewPager`** | `xDiff > slop && xDiff * 0.5f > yDiff` | **±26.57°** ($\arctan 0.5$) | Locked for gesture *(narrowed from legacy ±45°)* | [Ch. 05](../part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) |
| **Android `OverscrollRefresh` (Chromium)** | `kWeightAngle30 = 1.73f` | **±30°** ($\tan 60^\circ$) | Desktop Aura uses `kMinRatio = 2.5f` (±21.8°) | [Ch. 12](../part_4_browser_engine_internals/12_blink_chromium_source_internals.md) |
| **Chromium `snap_scroll_controller.cc`** | `kMinSnapRatio = 1.25f` | **±38.66°** ($\arctan 0.8$) | Channel clamped to `[1.5·slop, 4.5·slop]` scaled by `screen / 480 DIP` | [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Chromium `TouchActionFilter` 45° tie** | `abs(dx) == abs(dy)` | **45°** | Exact 45° tie takes the **vertical** branch! | [Ch. 12](../part_4_browser_engine_internals/12_blink_chromium_source_internals.md) |
| **Gecko / Firefox APZ (`STICKY`, mode `2`)** | `lock_angle = π/6` | **±30°** (`±60°` for `pan-x`/`pan-y` `direct_pan_angle`) | Breakout: `22.5°` (Desktop) / **`30°` (Android)** after `1/32 in` (`0.03125 in`) | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md), [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Windows Cross-Slide** | Perpendicular cone | **±45°** (90° full cone) | `2.7 mm` disambiguation distance | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **RNGH Android `Fling`** | — | **±30°** | — | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **Embla Carousel** | `diffScroll > diffCross` | **±45°** | — | [Ch. 21](../part_6_toolkits_and_domains/21_domain_architectures_and_history.md) |
| *Hammer.js `QuickScale` (ref. only)* | `|dy| >= |dx|` | **±45°** vertical cone | — | [Appendix A](../appendices/appendix_a_hammerjs_v2_v3_comparison.md) |

---

## 6. Multi-Touch Pinch / Scale & Rotate Thresholds

| Platform / Engine | Min Scaling Span | Span / Scale Activation Slop | Rotation Activation Slop | Span Metric ($N \ge 3$ Note) | Source |
|---|---|---|---|---|---|
| **Android AOSP `ScaleGestureDetector`** | **`27 mm`** (`config_minScalingSpan`) | `16 dp` (`2 × scaledTouchSlop`) | — | `hypot(2·MAD_x, 2·MAD_y)` *(**+3.26%** err at $N=3$, **+41.42%** at $N=4$!)* | [Ch. 02](../part_1_foundations/02_math_algorithms_signal_processing.md), [Ch. 04](../part_2_os_and_native_stacks/04_android_aosp_core_gestures.md) |
| **Chromium Android** | **`12.0 mm`** *(overrides AOSP `27 mm`!)* | `2 × touchSlop` | — | Axis MAD | [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Gecko / Firefox APZ (`GestureEventListener`)** | — | `35.0 px` (`PINCH_START_THRESHOLD`) | — | Euclidean | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) |
| **Apple SwiftUI (iOS 17+)** | — | `0.01` (`MagnifyGesture.minimumScaleDelta`) | `1°` (`RotateGesture.minimumAngleDelta`) | — | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **Flutter** | — | `18.0 lp` (`kScaleSlop`) | — | Mean distance | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **Linux `libinput`** | — | `1.5 mm` (`300 ms` window) | — | — | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **ChromeOS `libgestures`** | — | `2.0 mm` guess / `8.0 mm` certain; `cos(θ) ≤ -0.4` | — | — | [Ch. 09](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) |
| **MapLibre GL JS (`v6.x`)** | — | `|log₂(d/d₀)| ≥ 0.1` (`1.0718×` / `0.9330×`) | **`25 px` arc** (`25 / (π·minDiam) · 360°`, e.g. `14.3°` @ 200 px) | Pairwise Euclidean | [Ch. 21](../part_6_toolkits_and_domains/21_domain_architectures_and_history.md) |
| **Capacitive Hardware Physical Merge Floor** | **~8–15 mm** *(4–5 mm electrode pitch)* | — | — | Dual-finger blobs merge below this spacing | [Ch. 01](../part_1_foundations/01_capacitive_hardware_stylus_haptics.md) |
| *Hammer.js `v3.0.0-alpha.1` (ref. only)* | None (guard `0`) | `0` (`Pinch.threshold`) | `0°` (`Rotate.threshold`) | Primary pair `(pointers[0], pointers[1])` | [Appendix A](../appendices/appendix_a_hammerjs_v2_v3_comparison.md) |

---

## 7. Inertial Decay, Fling Spline, Rubber-Band & Spring Physics

| Platform / Engine | Fling / Decay Model | Key Constants | Overscroll / Rubber-Band Formula | Scroll-Snap Proximity Ratio | Source |
|---|---|---|---|---|---|
| **Android `OverScroller` (also Gecko Android)** | 100-sample cubic spline power-law | `DECELERATION_RATE = ln(0.78)/ln(0.9) ≈ 2.3582`, `INFLEXION = 0.35`, `P1 = 0.175`, `P2 = 0.35`, `friction = 0.015`, `d ∝ |v|^1.7363` | Android 12+ `EdgeEffect` stretch spring: $\omega_0 = 24.657\text{ rad/s}$, $\zeta = 0.98$, intensity `0.016f` | — | [Ch. 05](../part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md), [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) |
| **Apple `UIScrollView` (iOS / WebKit)** | Exponential decay $v(t) = v_0 r^{1000t}$ | `.normal = 0.998`/ms (`0.135`/s), `.fast = 0.99`/ms; projection `(v₀/1000)·r/(1-r)` (`499.0 pt` @ `1000 pt/s`) | Hyperbolic: $b(x) = \frac{c \cdot d \cdot x}{d + c \cdot x}$ with $c = 0.55$ `[empirical]` (inv: $\frac{b d}{c(d - b)}$) | `0.3` (30% of scrollport) | [Ch. 02](../part_1_foundations/02_math_algorithms_signal_processing.md), [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md), [Ch. 13](../part_4_browser_engine_internals/13_webkit_safari_source_internals.md) |
| **Apple SwiftUI `Spring` (WWDC23)** | Damped harmonic oscillator `(duration T, bounce b)` | $m=1$, $k=(2\pi/T)^2$, $c = 4\pi(1-b)/T$ ($b\ge 0$), $c = 4\pi/(T(1+b))$ ($b<0$); `.smooth` `0`, `.snappy` `0.15`, `.bouncy` `0.30` | — | — | [Ch. 02](../part_1_foundations/02_math_algorithms_signal_processing.md), [Ch. 08](../part_2_os_and_native_stacks/08_apple_darwin_iokit_deep_internals.md) |
| **Chromium / Blink** | Spline / platform fling | — | — | **`1/3` (`0.3333`)** (`kProximityRatio`) | [Ch. 12](../part_4_browser_engine_internals/12_blink_chromium_source_internals.md) |
| **Gecko / Firefox APZ** | Desktop friction / Android spline | `AxisPhysicsModel` 120 Hz RK4; Android `0.015 / 0.35 / 0.1 / 2.3582018` | Resistance `(1 - |o|/L)/16` clamped `±8 px`; MSD snap `k = 200, ζ = 1.1` | **`0.3`** *(old `200px` pref removed!)*; snap MSD `k = 250, ζ = 1.0` | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) |
| **Flutter `BouncingScrollPhysics`** | Exponential (`FrictionSimulation(0.135)`) | `0.135 ≈ 0.998^1000` | `frictionFactor(u) = 0.52 · (1 - u)²` *(exact derivative form of Apple's hyperbolic curve!)* | — | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **GTK 4 `GtkKineticScrolling`** | Exponential ODE | `DECELERATION_FRICTION = 4 s⁻¹` | Critically damped `c = 20 s⁻¹, k = 100 s⁻²`, max `100 px` | — | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Unity `ScrollRect`** | Exponential | `m_DecelerationRate = 0.135f` | `c = 0.55f`, `elasticity = 0.1 s` | — | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Vaul (bottom sheet)** | CSS cubic-bezier `[0.32, 0.72, 0, 1]`, `0.5 s` | — | `8 * (ln(v + 1) - 2)` | — | [Ch. 21](../part_6_toolkits_and_domains/21_domain_architectures_and_history.md) |

---

## 8. Input Resampling, Prediction & Compositor Timeouts

| Mechanism | Constant / Value | Notes | Source |
|---|---|---|---|
| **Android `InputTransport.cpp` resampling** | `RESAMPLE_LATENCY = 5 ms`, `MIN_DELTA = 2 ms`, `MAX_DELTA = 20 ms`, `MAX_PREDICTION = min(8 ms, dt/2)` | Only `ACTION_MOVE` on `FINGER`/`UNKNOWN`; skipped by `VelocityTracker` | [Ch. 05](../part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) |
| **Android `MotionPredictor` (API 34)** | `240 Hz` step (`4.167 ms`) TFLite polar model | Single-pointer `STYLUS` | [Ch. 05](../part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) |
| **Chromium `KalmanPredictor` (`getPredictedEvents`)** | 3-state 1D (`x`, `y`, `t`), `kSigmaProcess = 0.01`, `kSigmaMeasurement = 1.0`, `kStableIterNum = 4`, `kMaxPredictionTime = 25 ms`, `kMaxTimeInQueue = 40 ms` | `kVelocityInfluence = 1.0`, `kAccelerationInfluence = 0.5` | [Ch. 15](../part_4_browser_engine_internals/15_cross_engine_source_verification.md) |
| **Chromium `OneEuroFilter` defaults** | `freq = 60`, `mincutoff = 4.7`, `beta = 0.01`, `dcutoff = 1.0` | — | [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Chromium Touch ACK timeout** | `200 ms` (desktop viewport) / **`1000 ms` (mobile viewport)** | **Enabled ONLY on Android** (`false` on desktop!) | [Ch. 12](../part_4_browser_engine_internals/12_blink_chromium_source_internals.md), [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Gecko APZ `content_response_timeout`** | `400 ms` (Desktop) / **`600 ms` (Android)** | Max wait for non-passive `touchstart` ACK | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md), [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Android `InputDispatcher` ANR timeout** | `5,000 ms` (`STALE_EVENT_TIMEOUT = 10 s × mult`) | `SLOW_INTERCEPTION_THRESHOLD = 50 ms` | [Ch. 06](../part_2_os_and_native_stacks/06_linux_evdev_and_aosp_systems.md) |
| **HTML Transient User Activation lifespan** | **`5 s`** in **all 3 engines** | Blink `kActivationLifespan = 5s`, WebKit `5_s`, Gecko `5000 ms` | [Ch. 15](../part_4_browser_engine_internals/15_cross_engine_source_verification.md), [Ch. 24](../part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md) |
| **`Event.timeStamp` resolution (anti-Spectre)** | Chrome `100 µs` (`5 µs` COI); **Firefox & Safari `1 ms`** (`20 µs` FF COI; `16.667 ms` RFP) | Never assume sub-millisecond deltas on Firefox/Safari! | [Ch. 24](../part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md) |
| **WebKit `ContentChangeObserver` (two-tap hover)** | `32 ms` observation window; timers ≤ `400 ms`; transitions ≤ `300 ms` (`left`/`opacity` only) | Cancels `click` if hover reveals content | [Ch. 13](../part_4_browser_engine_internals/13_webkit_safari_source_internals.md) |
| **Android untrusted-touch occlusion cap (API 31+)** | `0.8f` (`1 - ∏(1 - αᵢ) ≤ 0.8`) | Blocks obscured touches regardless of `targetSdkVersion` | [Ch. 06](../part_2_os_and_native_stacks/06_linux_evdev_and_aosp_systems.md), [Ch. 24](../part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md) |
| **Android `EdgeBackGestureHandler` inset** | `30 dp` (`NavigationBarModeGesturalOverlay`), `32 dp` (`WideBack`), scales `[0.60, 1.00, 1.33]` | `0.75 × touchSlop` advantage; max `200 dp` exclusion per edge | [Ch. 05](../part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md), [Ch. 15](../part_4_browser_engine_internals/15_cross_engine_source_verification.md) |

---

## 9. Touch Target Size, Ergonomics & Human Timing Floors

| Standard / Study | Minimum Target Size | Spacing / Notes | Source |
|---|---|---|---|
| **WCAG 2.2 SC 2.5.8 (Level AA)** | **`24 × 24 CSS px`** | Or `24 px` diameter spacing circle around center | [Ch. 03](../part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) |
| **WCAG 2.2 SC 2.5.5 (Level AAA)** | **`44 × 44 CSS px`** | — | [Ch. 03](../part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) |
| **Apple HIG (iOS / iPadOS / CarPlay)** | **`44 × 44 pt`** | visionOS: **`60 × 60 pt`** (centers ≥ 60 pt apart) | [Ch. 03](../part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md), [Ch. 08](../part_2_os_and_native_stacks/08_apple_darwin_iokit_deep_internals.md) |
| **Google Material Design 3** | **`48 × 48 dp`** (~`9 mm`) | Min `8 dp` gap (`44 dp` pointer); AAOS automotive: **`76 × 76 dp`**! | [Ch. 03](../part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md), [Ch. 22](../part_6_toolkits_and_domains/22_safety_critical_and_emerging_touch.md) |
| **Microsoft WinUI / Fluent** | **`40 × 40 epx`** (~`7.5 mm` @ 135 PPI) | — | [Ch. 03](../part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) |
| **Flight-Deck Turbulence (Aviation)** | **~`15–19 mm`** (`0.6–0.75 in`) | Plus bezel finger-rest ledges & lift-off / guarded confirm | [Ch. 22](../part_6_toolkits_and_domains/22_safety_critical_and_emerging_touch.md) |
| **Human Finger Pad (Dandekar 2003)** | `16–20 mm` index width (`~25 mm` thumb) | Oblique ellipse ~`14 × 20 mm`; perceived input point parallax ~`1–4 mm` | [Ch. 03](../part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) |
| **Human Tap Contact Duration** | `~80 ms` mean (`16–250 ms` ballistic) | Intentional onset ≥ `70 ms`; gross motor disability `+129%` dwell | [Ch. 03](../part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) |
| **2-Finger Pinch Landing Skew (Kulik 2012)** | **93% ≤ `100 ms`**, **7% > `100 ms`** | Justifies `80–150 ms` chord admission / seamless promotion | [Ch. 03](../part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) |
| **Direct-Touch Drag Latency JND** | **`2.38 ms`** (Ng et al. UIST 2012) / **`11 ms`** (Deber CHI 2015) | Direct tap JND: `69 ms`; indirect drag: `55 ms` | [Ch. 03](../part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) |
| **Touch Adjustment / Hit Fluffing** | Blink `[20, 32] DIP` clamped; Gecko **`2/3/2/3 mm`** (Android) vs **`12/8/4/8 mm`** (T/R/B/L desktop) | Gecko desktop `3:1` top:bottom ratio compensates fat-finger parallax | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md), [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |

---

## 10. Hardware Certification & Physical Sensing Ceilings

| Metric | Value | Source |
|---|---|---|
| **Windows HLK Min Simultaneous Contacts** | Touchscreen **≥ 5** (`5TouchPointMinimum.json`, *not* 10!); Precision Touchpad **3–5** | [Ch. 09](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) |
| **Windows HLK Jitter** | `≤ 0.5 mm` stationary, `≤ 0.45 mm` moving | [Ch. 09](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) |
| **Windows HLK Palm `Confidence` (`0x47`) Clearing** | **≤ `50 ms`** for `27–29 mm` slug | [Ch. 09](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) |
| **USB HID `Scan Time` (`0x56`)** | **`100 µs`** ticks, 16-bit rolling counter (`6.5536 s` wrap) | [Ch. 09](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) |
| **Apple Pencil Scan Rate & Hover** | **`240 Hz`** scan; up to **`12 mm`** hover (`zOffset` `1.0 → 0.0`) | [Ch. 01](../part_1_foundations/01_capacitive_hardware_stylus_haptics.md), [Ch. 08](../part_2_os_and_native_stacks/08_apple_darwin_iokit_deep_internals.md) |
| **Touch-to-Photon Latency Budgets** | 60 Hz legacy `65–110 ms`; 120 Hz/240 Hz flagship `30–55 ms`; front-buffered stylus `9–20 ms` | [Ch. 01](../part_1_foundations/01_capacitive_hardware_stylus_haptics.md) |
| **Haptic Actuator Rise Times** | ERM `40 ms` lag / `87 ms` rise; LRA `11 ms` / `37 ms` (Taptic `<10 ms` active brake); Piezo `0.3–1.5 ms` | [Ch. 01](../part_1_foundations/01_capacitive_hardware_stylus_haptics.md) |
| **AOSP `MAX_POINTERS` / `MAX_POINTER_ID`** | `16` simultaneous pointers / IDs `0..31` | [Ch. 06](../part_2_os_and_native_stacks/06_linux_evdev_and_aosp_systems.md) |

---

## 11. Cross-Engine UA Stylesheet Defaults

Verified directly against `chromium/chromium@3146de2`, `WebKit/WebKit@61a42e4`, and `mozilla-firefox/firefox@3b9fb2f` ([Ch. 15](../part_4_browser_engine_internals/15_cross_engine_source_verification.md)):

| Property in UA `html.css` | Blink / Chromium | WebKit / Safari | Gecko / Firefox |
|---|---|---|---|
| `touch-action` | **`0` rules** *(slider `kPanX`/`kPanY` injected in C++ `StyleAdjuster::AdjustSliderContainerStyle`)* | **`0` rules** | **`0` rules** |
| `overscroll-behavior` | `0` rules | `1` rule (`:-internal-select-popover: contain`) | `0` rules |
| `user-select` / `-webkit-user-select` | `13` unprefixed (`+1` in `capability_element.css`) | `11` **prefixed `-webkit-user-select` only** | `4` `html.css` + `14` `forms.css` + `4` `ua.css` + `1` `scrollbars.css` |
| `-webkit-tap-highlight-color` | Default `0x2e000000` (`rgba(0,0,0,0.18)`) in C++ | `3` iOS rules; default `rgba(0,0,0,0.4)` (`alpha 102`) in `RenderTheme` | Not supported |
| `-webkit-user-drag` | `0` rules (`draggable="true"` injects `-webkit-user-drag: element` + `user-select: none`!) | — | Not supported |
| `-webkit-touch-callout` | Not supported | `0` rules in `html.css` (defaults to `default`) | Not supported |

---

## 12. Event Timing / INP, LoAF, Pointer Lock, WebViews, OS ML, Trackpad & Desktop Mouse Thresholds

| Mechanism / System | Exact Constant / Threshold | Notes | Source |
|---|---|---|---|
| **Event Timing API (`durationThreshold`)** | Default `104 ms`, min `16 ms`, `8 ms` rounding granularity | Baseline Newly Available **Dec 12, 2025** (Chrome 96+, FF 144+, Safari/iOS 26.2+) | [Ch. 26](../part_4_browser_engine_internals/26_event_timing_inp_scheduling_and_perf.md) |
| **INP Core Web Vital Thresholds** | Good `≤ 200 ms` · Needs Improvement `200–500 ms` · Poor `> 500 ms` | 98th percentile (worst up to 50 interactions, drop 1 worst per 50); custom JS drags count! | [Ch. 26](../part_4_browser_engine_internals/26_event_timing_inp_scheduling_and_perf.md) |
| **Long Animation Frames (LoAF)** | Frame `≥ 50 ms` · Script `≥ 5 ms` · Buffer `200` entries | Chrome 123+; attributes `forcedStyleAndLayoutDuration` & `firstUIEventTimestamp` | [Ch. 26](../part_4_browser_engine_internals/26_event_timing_inp_scheduling_and_perf.md) |
| **Frame Budgets (60 / 120 / 240 Hz)** | `16.67 ms` · `8.33 ms` · `4.17 ms` | Target JS gesture hot-path budget `< 0.5–1.5 ms` | [Ch. 26](../part_4_browser_engine_internals/26_event_timing_inp_scheduling_and_perf.md), [Ch. 30](../part_6_toolkits_and_domains/30_web_frameworks_animations_and_ml_gestures.md) |
| **Chromium Pointer Lock Escape Cooldown** | **`1,250 ms`** (`kUserEscapeCooldown`) + **`10` locks / `2 s`** Blink rate limit | Physical Escape only (`SecurityError`); bypassed by `document.exitPointerLock()` or fullscreen | [Ch. 29](../part_1_foundations/29_css_transforms_coordinate_geometry_and_pointer_lock.md) |
| **Android Partial CCT Vertical Slope** | `MIN_VERTICAL_SCROLL_SLOPE = 2.0f` (`63.4°`) | Sheet drag vs. web content handoff (`ContentGestureListener.java`) | [Ch. 28](../part_5_browser_quirks_and_trackpads/28_webview_hybrid_containers_and_inapp_browsers.md) |
| **Capacitor Android WebView Safe-Area Fix** | `WEBVIEW_VERSION_WITH_SAFE_AREA_FIX = 140` | Android WebView `< 140` safe-area bug (`crbug/40699457`) | [Ch. 28](../part_5_browser_quirks_and_trackpads/28_webview_hybrid_containers_and_inapp_browsers.md) |
| **Chromium/Android Neural Palm MLP** | Alpha `173→117→115→59→1` (thresh `0.90271`); Beta `325→20→1` (thresh `4.465`) | `NeuralStylusPalmDetectionFilter` (`tf.native`, 5 per-sample features + 3 summaries + 4 neighbors) | [Ch. 30](../part_6_toolkits_and_domains/30_web_frameworks_animations_and_ml_gestures.md) |
| **Android `EdgeBackGestureHandler` TFLite** | 5-feature input `[displayWidth, distanceFromEdge, location, appVocabId, y]` | Dual-zone gating via `mMLEnableWidth` | [Ch. 30](../part_6_toolkits_and_domains/30_web_frameworks_animations_and_ml_gestures.md) |
| ***PredicTaps* Double-Tap Early Prediction** | Single-tap wait cut to `12 ms` (laptop) / **`17.6 ms` (smartphone)** | L1 logistic regression + asymmetric `PAT` (MobileHCI 2023) | [Ch. 30](../part_6_toolkits_and_domains/30_web_frameworks_animations_and_ml_gestures.md) |
| **Wheel / Trackpad Scroll Latching Timeouts** | Blink **`500 ms`** (`10.0 px` slop, `100 ms` momentum gap) · WebKit **`100 ms`** · Gecko **`1,500 ms`** (`100 ms` `ignoremovedelay`, `80 ms` `scroll_series_timeout`) | Controls nested scroller handoff & synthetic `wheel` test isolation | [Ch. 31](../part_5_browser_quirks_and_trackpads/31_trackpad_web_api_mechanics_latching_and_lifecycle.md) |
| **Hover-on-Scroll Synthesis Debounce** | Blink `0 ms` (every `BeginMainFrame`) · WebKit `100 ms` (`250 ms` if handler `> 10 ms`) · Gecko `100 ms` (`mScrollActivityTimer`) | Synthetic `pointerover`/`mousemove` while content scrolls under stationary cursor | [Ch. 31](../part_5_browser_quirks_and_trackpads/31_trackpad_web_api_mechanics_latching_and_lifecycle.md) |
| **Desktop Mouse Drag Slop Defaults** | Win32 `SM_CXDRAG = 4 px` · WebKit `3 px` (`General`/`Text`), `5 px` (`Image`), `40 px` (`Link`) · Flutter `1.0 lp` (`2.0 lp` pan) · Compose `0.125 dp` (`1/144`) · GTK 4 `8 px` · Qt 6 `10 lp` (`4 px` Win) | Recommended web per-`pointerType` slop: `mouse = 4 px`, `pen = 6 px`, `touch = 10 px` | [Ch. 32](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md) |
| **Desktop Mouse Double-Click Defaults** | Win32 **`500 ms` / `4 px`** (`SM_CXDOUBLECLK`) · GTK 4 & Qt 6 **`400 ms` / `5 px`** | Reversed ratio vs. touch (`300 ms` / `40–100 dp`) | [Ch. 32](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md) |
| **Windows Touch/Pen Mouse Promotion Signature** | `MI_WP_SIGNATURE = 0xFF515700` (pen) · `0xFF515780` (touch, bit `0x80`) · mask `0xFFFFFF00` | Returned by `GetMessageExtraInfo()` (`ui/events/win/events_win_utils.cc:31-38`) | [Ch. 32](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md) |
| **Legacy Ghost-Click Mute Windows** | Hammer v2 `2,500 ms` / `25 px` Chebyshev · CodeMirror 6 `2,000 ms` flat · React Aria iOS hover guard `500 ms` (`Bug 214609`) & `80 ms` press guard | Drop flat `2000–2500 ms` mutes on Pointer Events; keep scoped `500 ms` iOS hover guard | [Ch. 32](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md) |
| **Desktop Mouse Fling Attenuation** | Embla `snapForceBoost`: `300` mouse vs `400` touch (`-25%`), `freeForceBoost`: `500` vs `600` (`-17%`); MapLibre `60 ms` window, `2,500 px/s²` decel, `1,400 px/s` max | Zero fling for sliders/reorder/CAD; attenuated fling for exploratory maps/carousels | [Ch. 32](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md) |
| **High-Polling Gaming Mouse Ceilings** | `1000–8000 Hz` (`1.0–0.125 ms`), up to **`133` coalesced events / `60 Hz` frame** (`1 px / 0.125 ms = 8,000 px/s`) | Downsample `getCoalescedEvents()` to `≤ 250 Hz` (`4 ms`, preserving final sample) | [Ch. 32](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md) |

---

## 13. Assistive Tech, Selection, VirtualKeyboard, Stylus, Cross-Realm & Streaming Thresholds

| Mechanism / System | Exact Constant / Threshold | Notes | Source |
|---|---|---|---|
| **Android Triple-Tap Magnification Latency** | **`250 ms`** (`DOUBLE_TAP_TIMEOUT 300 ms` + `multi_tap_adjustment -50 ms`) | Enforced in `AccessibilityInputFilter` above browser (`MagnificationGestureMatcher.java:80-83`) | [Ch. 33](../part_1_foundations/33_assistive_technology_and_screen_reader_touch_internals.md) |
| **TalkBack Pass-Through Mode Idle Window** | **`4,000 ms`** (`PASS_THROUGH_IDLE_MS`) | Full-screen `TouchExplorationPassthroughRegion` (`PassThroughModeActor.java:48`) | [Ch. 33](../part_1_foundations/33_assistive_technology_and_screen_reader_touch_internals.md) |
| **Blink AX Slider Step & Keyup Delay** | `kNumStopsForFivePercentRule = 40` · **`100 ms`** delayed synthetic `keyup` | Custom `role="slider"` AX adjustments (`ax_node_object.cc:836, 5011`) | [Ch. 33](../part_1_foundations/33_assistive_technology_and_screen_reader_touch_internals.md) |
| **iOS Selection Handle Unpreventable Padding** | **`44 pt`** (`handleHitTestPadding = 44`) | Forces `setCanPreventNativeGestures(false)` around visible handles (`WKContentViewInteraction.mm:1713`) | [Ch. 34](../part_3_web_standards_and_css/34_text_selection_caret_and_touch_handle_arbitration.md) |
| **macOS Selected-Text Drag Delay** | **`150 ms`** (`TextDragDelay`, macOS Blink & WebKit) vs. **`0 ms`** (Win/Linux) | `< 150 ms` restarts selection; `≥ 150 ms` initiates HTML5 text DnD (`mouse_event_manager.cc:125`) | [Ch. 34](../part_3_web_standards_and_css/34_text_selection_caret_and_touch_handle_arbitration.md) |
| **Chromium Android Touch Handle Hit Radius** | `clamp(touchMajor, 1, 36) * 0.5` | Strictly at/below `drawable_bounds.y()` (`ui/touch_selection/touch_handle.cc`) | [Ch. 34](../part_3_web_standards_and_css/34_text_selection_caret_and_touch_handle_arbitration.md) |
| **`interactive-widget` Default Mode (All 3 Engines)** | **`resizes-visual`** (Chrome Android `108+`, Firefox Android `133+`, Safari iOS **`27.3+`**) | Use `env(keyboard-inset-height, 0px)` (not `-bottom`, which is `0px` under modern Chromium) | [Ch. 35](../part_3_web_standards_and_css/35_virtual_keyboard_dynamic_viewports_and_mid_gesture_resize.md) |
| **Resting-Palm `pointercancel` Deferral Window** | **`30–50 ms`** (`40 ms` recommended `PalmSafeCanvasGate`) | Eliminates brief resting-palm touch dots before OS palm rejection cancels the contact | [Ch. 36](../part_5_browser_quirks_and_trackpads/36_stylus_and_pen_web_runtime_quirks_and_inking.md) |
| **WebKit Apple Pencil Pro `rollAngle` Default** | `defaultRollAngle = π` → `std::floor(180 - rad2deg(twist))` | Wired behind `ExposeRollAngleAsTwistEnabled: false` (`UnifiedWebPreferences.yaml:2534`) | [Ch. 36](../part_5_browser_quirks_and_trackpads/36_stylus_and_pen_web_runtime_quirks_and_inking.md) |
| **Mobile Test Automation Safe Edge Insets** | Android **`≥ 44 dp`** · iOS **`≥ 32 pt`** side / **`≥ 62 pt`** top / **`≥ 36 pt`** bottom | Avoids OS Predictive Back, Dynamic Island & Home indicator steals (`MOBILE_SAFE_INSETS`) | [Ch. 37](../part_7_testing_security_and_cookbook/37_runnable_cross_browser_gesture_test_harnesses.md) |
| **Firefox `DocumentPictureInPicture` Bounds** | Min **`240 × 50 px`**, max **`80%`** of opener screen (`Firefox 151+` desktop) | `dom/documentpip/DocumentPictureInPicture.cpp:54-390` | [Ch. 38](../part_3_web_standards_and_css/38_cross_realm_multi_window_lifecycle_and_css_overflow_5.md) |
| **Windows Remote `InjectTouchInput` Keep-Alive** | **`100 ms`** re-injection interval (auto-cancels stationary contact after `~1 s`) | Required by Win32 `InjectTouchInput` (`remoting/host/touch_injector_win.h:75`) | [Ch. 39](../part_6_toolkits_and_domains/39_remote_desktop_cloud_gaming_and_streaming_input_pipelines.md) |
| **Streaming Double-Tap Snap & Host Watchdog** | noVNC **`1,000 ms` / `50 px`** snap · Moonlight `1 ms` batch · Host watchdog **`1.5–5 s`** | Bridges finger jitter to remote `4 px` `SM_CXDOUBLECLK` & prevents stuck remote inputs | [Ch. 39](../part_6_toolkits_and_domains/39_remote_desktop_cloud_gaming_and_streaming_input_pipelines.md) |

---

**Navigation:** [Master Index](../README.md) | [Workarounds Index →](./browser_quirks_and_workarounds.md)
