> **Quick Reference · Errata & Live Engine Bugs** · [Master Index](../README.md) · [Constants Matrix](./master_constants_matrix.md) · [Workarounds Index](./browser_quirks_and_workarounds.md) · [Testing Guide](./testing_decision_guide.md) · [Glossary & Units](./glossary_and_units.md)

# Upstream Spec Errata, Documentation Errors & Live-Source Engine Bugs

One of the largest sources of subtle bugs in gesture libraries is trusting outdated blog posts, stale header comments, or erroneous compatibility tables instead of reading live engine source code. This registry indexes **every verified live-source bug, upstream specification erratum, MDN / BCD error, Microsoft Docs error, and stale source-code comment** surfaced during primary-source inspection (snapshot: **December 6, 2026**).

---

## 1. Live-Source Bugs in Browser Engines (`HEAD` Dec 2026)

| Engine & Pinned Commit | File & Line | Bug / Divergence | Practical Impact | Source Chapter |
|---|---|---|---|---|
| **Chromium / Blink** `3146de2ee9d3` | `third_party/blink/renderer/core/style/computed_style.h:3322-3327` | `IsDisplayTableRowOrColumnType()` excludes `tr`, `tbody`, `col`, `colgroup` from `touch-action` — **but omits `thead` (`kTableHeaderGroup`) and `tfoot` (`kTableFooterGroup`)** | Spec requires ignoring `touch-action` on all table row/column groups | [Ch. 12](../part_4_browser_engine_internals/12_blink_chromium_source_internals.md) |
| **Chromium / Blink** `3146de2ee9d3` | `third_party/blink/renderer/core/events/pointer_event_factory.cc:429-452` | `CreatePointerCancelEvent()` emits `clientX/Y = 0, screenX/Y = 0, button = 0, buttons = 0, pressure = 0, width = 1, height = 1, view = null` | Synthetic `pointercancel` loses last pointer position — breaks W3C PE L3 rule requiring last event coords | [Ch. 12](../part_4_browser_engine_internals/12_blink_chromium_source_internals.md) |
| **Chromium / Blink** `3146de2ee9d3` | `ObjectPainter::RecordHitTestData` | Emits compositor `TouchActionRect` even for `pointer-events: none` elements (when `visibility: visible`) | Invisible HUD overlays with `touch-action: none` force unnecessary blocking main-thread touch hit-tests | [Ch. 12](../part_4_browser_engine_internals/12_blink_chromium_source_internals.md) |
| **Chromium / Blink** `3146de2ee9d3` | `components/input/touch_action_filter.cc:381-444` | Hit-test geometry is inverse-transformed for CSS `rotate()`, **but `TouchAction` bitmasks are never rotated** — `ShouldSuppressScrolling()` checks raw viewport `delta_x_hint`/`delta_y_hint` | Diverges from WPT `pointerevent_touch-action-rotated-divs_touch-manual.html` | [Ch. 15](../part_4_browser_engine_internals/15_cross_engine_source_verification.md) |
| **Chromium / Blink** `3146de2ee9d3` | `third_party/blink/renderer/core/css/css_properties.json5:10166` | Shorthand `overscroll-behavior` metadata still omits `"chain"` even though `CSSOverscrollBehaviorChain` shipped in M150 (`027d6fd6d245`) and `ParseShorthand` accepts it | Metadata / tooling drift only; runtime CSS parsing works | [Ch. 15](../part_4_browser_engine_internals/15_cross_engine_source_verification.md) |
| **Chromium / Blink** `3146de2ee9d3` | `pointer_event_factory.cc:91` | Dead local `float device_scale_factor = 1;` left over after ZoomForDSF refactor (`317f184eedff`) + `int` truncation on `movementX/Y` | Sub-pixel jitter/loss in `movementX`/`movementY` (`crbug.com/41364801`) | [Ch. 15](../part_4_browser_engine_internals/15_cross_engine_source_verification.md), [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **WebKit / Safari** `61a42e4075d6` | `Source/WebCore/page/PointerCaptureController.cpp:744-752` | Out-of-band `cancelPointer()` calls 4-arg `PointerEvent::create(type, id, pointerType, isPrimary)` with empty `{}` `screenLocation`/`windowLocation` and `view = nullptr` | Causes `(0, 0)` `pointercancel` (and follow-up `pointerout`/`pointerleave` *always* use this 4-arg ctor!) | [Ch. 13](../part_4_browser_engine_internals/13_webkit_safari_source_internals.md) |
| **WebKit / Safari** `61a42e4075d6` | `Source/WebCore/page/PointerCaptureController.cpp:165-183` (L180) | `elementWasRemovedSlow()` **`return`s after the FIRST matching pointer** | Removing an element capturing 2+ simultaneous touches only queues `lostpointercapture` for the 1st pointer! | [Ch. 13](../part_4_browser_engine_internals/13_webkit_safari_source_internals.md) |
| **WebKit / Safari** `61a42e4075d6` | `Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm:371-378` | Collects `coalescedEvents` & `predictedEvents` **only for `touchIndex == 0`** (`FIXME (284852)`) | Secondary multi-touch pointers miss sub-frame samples on iOS | [Ch. 13](../part_4_browser_engine_internals/13_webkit_safari_source_internals.md) |
| **WebKit / Safari** `61a42e4075d6` | `Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm:397-436` | Reads `firstTouch`/`secondTouch` by iterating an **unordered `NSSet`** | With 3+ fingers, proprietary `GestureEvent.scale`/`rotation` can swap pointer pairs or flip `±180°` | [Ch. 18](../part_5_browser_quirks_and_trackpads/18_webkit_proprietary_gesture_and_force.md) |
| **WebKit / Safari** `61a42e4075d6` | `Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm:1840-1842` | Layer 2 directional `UISwipeGestureRecognizer`s check **exact equality** `touchActions == PanY` / `== PanX` | `touch-action: pan-y pinch-zoom` skips Layer 2, loosening axis locking on diagonal iOS drags | [Ch. 13](../part_4_browser_engine_internals/13_webkit_safari_source_internals.md) |
| **WebKit / Safari** `61a42e4075d6` | `Source/WebCore/style/StyleAdjuster.cpp:205-236` | `computeUsedTouchAction()` resets **both** axes to `auto` whenever *either* `overflowX` or `overflowY` is `Auto \| Scroll` | Ancestor `touch-action: none` cleared on cross-axis inside single-axis scrollers | [Ch. 13](../part_4_browser_engine_internals/13_webkit_safari_source_internals.md) |
| **WebKit / Safari** `61a42e4075d6` | `Source/WebCore/platform/TouchAction.h:43` vs `Element.cpp:2923` | Synchronous UIProcess `touchActionAllowsDoubleTapToZoom()` rejects only `None \| Manipulation`, while async `Element::allowsDoubleTapGesture()` rejects **any** non-`auto` value | Subtle inconsistency between synchronous and async double-tap checks | [Ch. 13](../part_4_browser_engine_internals/13_webkit_safari_source_internals.md) |
| **WebKit / Safari** `61a42e4075d6` | `PointerID.h:30-32` & `nextTouchIdentifier()` | Touch ID seeds via `arc4random()` and wraps `UINT_MAX → 1` **without excluding `mousePointerID = 1`** | Rare theoretical collision between mouse ID `1` and touch ID `1` | [Ch. 13](../part_4_browser_engine_internals/13_webkit_safari_source_internals.md) |
| **WebKit / Safari** `61a42e4075d6` | `PlatformWheelEvent.cpp:80` | Literal self-assignment no-op `m_rawPlatformDelta = platformWheelEvent.m_rawPlatformDelta;` | No-op bug in macOS gesture-to-wheel conversion | [Ch. 18](../part_5_browser_quirks_and_trackpads/18_webkit_proprietary_gesture_and_force.md) |
| **WebKit / Safari** `61a42e4075d6` | `NativeWebGestureEventMac.mm:99` & `WebIOSEventFactory.mm:246` | Passes empty `{}` modifiers on macOS trackpad `GestureEvent` and iPadOS `WheelEvent` | `ctrlKey`/`shiftKey`/`altKey`/`metaKey` dropped | [Ch. 18](../part_5_browser_quirks_and_trackpads/18_webkit_proprietary_gesture_and_force.md), [Ch. 19](../part_5_browser_quirks_and_trackpads/19_trackpad_events_across_browsers.md) |
| **WebKit / Safari** `61a42e4075d6` | `WebEventConversion.cpp:260-277` | `forceForEvent()` hardcodes **`0` on `MouseForceUp`** even though finger remains depressed in stage 1 | Misleading `webkitForce === 0` mid-click | [Ch. 18](../part_5_browser_quirks_and_trackpads/18_webkit_proprietary_gesture_and_force.md) |
| **Gecko / Firefox** `3b9fb2f9da7a` | `nsIFrame.cpp:12646-12664` vs `TouchActionHelper.cpp:31-47` | Standalone `touch-action: pinch-zoom`: compositor fast-path disables `PanX \| PanY`, **main-thread fallback leaves both enabled!** | Different scroll behavior depending on whether hit-test stays on compositor vs. falls back to main thread | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) |
| **Gecko / Firefox** `3b9fb2f9da7a` | `gfx/layers/apz/src/InputBlockState.cpp:784-786` | `TouchActionAllowsPinchZoom()` returns `true` on the *first* non-`none` touch point when `force-user-scalable` is on | Skips `touch-action: none` check on subsequent fingers | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) |
| **Gecko / Firefox** `3b9fb2f9da7a` | `APZCTreeManager.cpp:2086-2088` | Multi-touch `GetTouchInputBlockAPZC()` overwrites `hit.mHitResult = hit2.mHitResult` | Last finger overwrites earlier fingers' hit flags | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) |
| **Gecko / Firefox** `3b9fb2f9da7a` | `dom/events/PointerEvent.cpp:510` | `getPredictedEvents()` is a no-op stub returning `[]` (`Bug 1550461`) | Feature check `typeof ev.getPredictedEvents === 'function'` returns `true` even though no native events are populated | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md), [Ch. 17](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md) |
| **Gecko / Firefox** `3b9fb2f9da7a` | `dom/events/WheelEvent.cpp:94-147` | `DeltaModeCheckingState`: reading `deltaY` *before* `deltaMode` mutates `DOM_DELTA_LINE` to pixels and makes subsequent `deltaMode` reads return `0` | Order-dependent event inspection bug in JS handlers | [Ch. 19](../part_5_browser_quirks_and_trackpads/19_trackpad_events_across_browsers.md) |

---

## 2. Live-Source Bugs in OS & Native Toolkits

| Platform / Toolkit | File / Symbol | Issue | Source Chapter |
|---|---|---|---|
| **Android AOSP** | `GestureDetector.java` | Does **not** check `MotionEvent.FLAG_CANCELED` (API 33 single-pointer palm rejection) | [Ch. 04](../part_2_os_and_native_stacks/04_android_aosp_core_gestures.md) |
| **Android AOSP** | `ScaleGestureDetector.java` | Axis-wise MAD span yields **+3.26%** spurious scale on rotating equilateral triangle ($N=3$) and **+41.42%** ($\sqrt{2}$) on rotating square ($N=4$); `addTouchHistory()` removed leaving dead `TOUCH_STABILIZE_TIME = 128` constant | [Ch. 02](../part_1_foundations/02_math_algorithms_signal_processing.md), [Ch. 04](../part_2_os_and_native_stacks/04_android_aosp_core_gestures.md) |
| **Android AOSP** | `GestureDetector.isConsideredDoubleTap()` | Strict `<` comparison against `mDoubleTapSlopSquare` causes `0 < 0` rejection for `FLAG_IS_GENERATED_GESTURE` when slop is `0` | [Ch. 04](../part_2_os_and_native_stacks/04_android_aosp_core_gestures.md) |
| **Jetpack Compose** | `TapGestureDetector.kt` (`awaitSecondDown`) | Performs **no spatial distance check** between 1st and 2nd tap (only time `[40, 300] ms`) | [Ch. 15](../part_4_browser_engine_internals/15_cross_engine_source_verification.md) |
| **Qt 6** (`6.13.0-alpha1`) | `QPlatformTheme` Android | Overrides `MouseDoubleClickDistance` to `3.81 mm`, but `TouchDoubleTapDistance` statically calls `defaultThemeHint(...) * 2`, leaving Android touch double-tap stuck at `10 px` | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **GTK 4** (`4.25.2`) | `gtkgestureswipe.c` & `gtkkineticscrolling.c` | `GtkGestureSwipe` truncates `double → int`, misses `begin` handler, has `guint32` underflow when `evtime < 150`; `gtkkineticscrolling.c:221-224` compares boundary-relative `pos` against absolute `lower`/`upper` | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Godot 4** (`4.8.0-rc`) | `Input::VelocityTrack`, `ScrollContainer`, iOS | Disjoint `100 ms` buckets return `(0, 0)` for drags `< 100 ms`; diagonal decel sign-reversal; timer-less iOS `long_press` only checked inside `touchesMoved:` | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Unity** (`1.20.3` / `uGUI 7.1`) | `EventSystem.pixelDragThreshold` | Hardcoded `10` raw **physical** px (`0.55 mm` @ 460 ppi vs `2.65 mm` @ 96 ppi — unscaled by DPI!) | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Avalonia UI** (`12.3`) | `PinchGestureRecognizer`, `ScrollGestureRecognizer` | Missing `initialDistance == 0` guard and `±360°` angle unwrapping; dual-axis `// NO-OP` scroll loop bug | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **Kivy** (`3.0.0.dev0`) | `KineticEffect` | Forward Euler `v -= v * 0.05 * dt / 0.017` reverses velocity sign if `dt > 0.34 s` | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |
| **LVGL** (`10.0.0-dev`) | `lv_indev_scroll_throw_predict()` | Overestimates un-snapped throw distance by `v₀` | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |

---

## 3. W3C Spec Errata & WPT Typo

| Specification | Section | Error | Source Chapter |
|---|---|---|---|
| **W3C Pointer Events L3** (`REC-pointerevents3-20260630`) | §10.1 | Typo: prints `getPredictedEvents` where `getCoalescedEvents` is intended | [Ch. 10](../part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md) |
| **W3C Pointer Events L3** | §8.3 | Leftover informative note still mentions `pan-down`/`pan-right` after PR `#558` removed unidirectional keywords to Level 4 | [Ch. 10](../part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md) |
| **W3C Touch Events L2** (CG Final Report Jul 2024) | §3 WebIDL | Type mismatch: `double` in `TouchInit` vs. `float` on `Touch` for `altitudeAngle` / `azimuthAngle` | [Ch. 10](../part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md) |
| **WPT** `pointerevents/persistentDeviceId/` | Filename | Upstream typo: `get-persistendeviceid-from-pointer-event.tentative.html` *(missing `t`)* | [Ch. 24](../part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md) |

---

## 4. MDN, Microsoft Docs, WWDC & Library Documentation Errata

| Source | Location | Erroneous Claim | Actual Verified Truth | Source Chapter |
|---|---|---|---|---|
| **MDN** | `PointerEvent` `azimuthAngle` | Copy-paste summary says "between the Y-Z plane..." | True spherical azimuth clockwise from `+X` in X-Y plane (W3C PE L3 §4.1) | [Ch. 10](../part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md) |
| **MDN** | `Webkit_extensions` (`-webkit-tap-highlight-color`) | Claims iOS-only | Shipped on Chrome 16+, Edge 12+, Samsung 4+, Safari iOS **4+** (not 3.2) | [Ch. 11](../part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md) |
| **MDN BCD** | `Element.gesturestart_event` (and `change`/`end`) | Lists `safari: false` on macOS | `addEventListener('gesturestart')` & inline HTML attrs **DO work** on macOS Safari (only `'ongesturestart' in window` is `false`!) | [Ch. 18](../part_5_browser_quirks_and_trackpads/18_webkit_proprietary_gesture_and_force.md) |
| **MDN BCD** | iPadOS `wheel` event | Lists `false` | iPadOS **fires `wheel`** since iPadOS 14.5 (WebKit Bug `210071`) | [Ch. 19](../part_5_browser_quirks_and_trackpads/19_trackpad_events_across_browsers.md) |
| **MDN BCD** | Safari default passive root `wheel` | Lists `false` (or conflates with Safari 11.1) | Shipped in **Safari 14.1** (macOS 11.3 / iOS 14.5; 11.1 was touch-only!) | [Ch. 19](../part_5_browser_quirks_and_trackpads/19_trackpad_events_across_browsers.md) |
| **Microsoft Learn** | HID Digitizer `0x47` (`Confidence` / `Touch Valid`) | Summary tables invert polarity | `1` = valid finger, `0` = rejected palm! | [Ch. 09](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) |
| **Microsoft Learn** | `POINTER_FLAG_CONFIDENCE` | Prints extra leading zero `0x000004000` | Actual value `0x00004000` (`0x4000`) | [Ch. 09](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) |
| **Microsoft Learn** | `ne-interactioncontext-inertia_parameter.md` | Lists `degrees/ms²` for translation & expansion decel | Actually `DIP/ms²` for translation/expansion; `degrees/ms²` only for rotation | [Ch. 09](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) |
| **Apple WWDC23 Session 10158** | Spring conversion slide | Algebraic typos in slide formulas | Corrected: $k = (2\pi/T)^2$, $c = 4\pi(1-b)/T$ ($b\ge 0$), $c = 4\pi/(T(1+b))$ ($b<0$) | [Ch. 08](../part_2_os_and_native_stacks/08_apple_darwin_iokit_deep_internals.md) |
| **React Native Gesture Handler** | Legacy v2 docs (`Tap.maxDelay`) | States `500 ms` | Both `v2.29.0` & `v3.5.1` native Android/iOS source use **`200 ms`** (`0.2 s`)! | [Ch. 07](../part_2_os_and_native_stacks/07_apple_uikit_swiftui_windows_flutter.md) |
| **Hammer.js (local repo)** | `CHANGELOG.md#L11` | Describes `QuickScale` dynamic `touch-action` as `'pan-x'` | Actual code in `src/` switches `'manipulation' → 'none'` (fixed in `e8660a1`) | [Appendix A](../appendices/appendix_a_hammerjs_v2_v3_comparison.md) |

---

## 5. Stale / Misleading Comments Inside Upstream Source Code

| Repo | File | Stale Comment | Actual Executing Code | Source Chapter |
|---|---|---|---|---|
| **AOSP** | `VelocityTracker.cpp` (`Legacy`) | `// 100 ms` | Actual `HORIZON = 200 ms`! | [Ch. 05](../part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) |
| **AOSP** | `VelocityTracker.cpp` (`LeastSquares` docstring) | Mentions `abs(...)` residuals | Minimizes **squared** residuals ($L_2$) | [Ch. 05](../part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md) |
| **AOSP** | `InputManager.cpp` docblock | Lists `InputFilter` right after `UnwantedInteractionBlocker` | Sink-to-source wrapping places `InputFilter` *right before* `InputDispatcher` (after `PointerChoreographer` & `InputProcessor`!) | [Ch. 06](../part_2_os_and_native_stacks/06_linux_evdev_and_aosp_systems.md) |
| **Gecko** | `PositionedEventTargeting.cpp` header | Claims Manhattan distance + `visitedWeight` | Computes **Euclidean `NS_hypot(dx, dy)`** with **no `visitedWeight`** | [Ch. 14](../part_4_browser_engine_internals/14_gecko_firefox_source_internals.md) |
| **Gecko** | `Navigator.cpp` (`MaxTouchPoints`) | Stale comment says `0` | `RFPTarget::MaxTouchPoints` returns `10` Win / `0` macOS / `5` Android / `5` Linux | [Ch. 15](../part_4_browser_engine_internals/15_cross_engine_source_verification.md) |
| **Kivy** | `kivy/config.py` (`triple_tap_time`) | Docstring states `250` | Actual default is **`375 ms`** | [Ch. 20](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md) |

---

**Navigation:** [← Testing Guide](./testing_decision_guide.md) | [Master Index](../README.md) | [Glossary & Units →](./glossary_and_units.md)
