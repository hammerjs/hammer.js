<!-- Part 5 · Browser Quirks & Trackpads | Chapter 19 | Internal Section Prefix: §26 -->
> **Part 5 · Browser Quirks & Trackpads · Chapter 19** *(Internal section prefix: `§26`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 26: Trackpad Events & Indirect Touchpad Gestures Across Browsers

> **Source Verification Basis**
> - **Chromium / Blink:** [`chromium/chromium@3146de2ee9d3b09a22c779734fb1abade20f14aa`](https://github.com/chromium/chromium/commit/3146de2ee9d3b09a22c779734fb1abade20f14aa)
> - **WebKit / Safari:** [`WebKit/WebKit@61a42e4075d6e98346cd096c82cdba41861a1d32`](https://github.com/WebKit/WebKit/commit/61a42e4075d6e98346cd096c82cdba41861a1d32)
> - **Gecko / Firefox:** [`mozilla-firefox/firefox@3b9fb2f9da7aca14f092375a815b3194d58f7607`](https://github.com/mozilla-firefox/firefox/commit/3b9fb2f9da7aca14f092375a815b3194d58f7607)
> - **W3C Pointer Events Level 4 (incl. merged Wheel Events §12):** [`w3c/pointerevents@7affe62fa4`](https://github.com/w3c/pointerevents/commit/7affe62fa4) (published 2026-10-08; [`w3.org/TR/pointerevents/`](https://www.w3.org/TR/pointerevents/))
> - **MDN Browser Compatibility Data (`mdn/browser-compat-data`):** `main` inspected 2026-12-06 (three active BCD inaccuracies discovered against live browser source are called out explicitly below).
>
> **Scope & Cross-Reference:** This chapter covers how **every trackpad gesture on every major OS maps into standard Web DOM events** (`PointerEvent`, `MouseEvent`, `WheelEvent`, `overscroll-behavior`, and OS-consumed interactions) across Chromium, Gecko, and WebKit. Apple's proprietary `GestureEvent` (`gesturestart` / `gesturechange` / `gestureend`) IDL/ABI, `<WebKitAdditions/...>` closed-source boundaries, and Force Touch (`webkitmouseforce*`, `webkitForce`) are cross-referenced concisely here and documented in full depth in **Section 25 (`25_webkit_gesture_and_force_events_deep_dive.md`)**.

---

## Table of Contents

- [26.1 Why Trackpads Are Indirect Pointers (`pointerType: "mouse"`)](#261-why-trackpads-are-indirect-pointers-pointertype-mouse)
- [26.2 Master OS × Browser Exposure Matrix](#262-master-os--browser-exposure-matrix)
- [26.3 `WheelEvent` Deep Dive & Trackpad vs. Mouse-Wheel Heuristics](#263-wheelevent-deep-dive--trackpad-vs-mouse-wheel-heuristics)
- [26.4 Trackpad Pinch-to-Zoom (`wheel` + `ctrlKey: true`) Deep Source Analysis](#264-trackpad-pinch-to-zoom-wheel--ctrlkey-true-deep-source-analysis)
- [26.5 Two-Finger Horizontal Swipe History Navigation & `overscroll-behavior-x`](#265-two-finger-horizontal-swipe-history-navigation--overscroll-behavior-x)
- [26.6 Three- & Four-Finger Gestures, Tap-to-Click, & Unexposed Capabilities](#266-three---four-finger-gestures-tap-to-click--unexposed-capabilities)
- [26.7 Library Engineering, Workaround Matrix & Testing Guide](#267-library-engineering-workaround-matrix--testing-guide)
- [26.8 Summary of Non-Obvious Source-Verified Findings](#268-summary-of-non-obvious-source-verified-findings)

---

## 26.1 Why Trackpads Are Indirect Pointers (`pointerType: "mouse"`)

### W3C Pointer Events Rationale: Indirect Relative Cursor vs. Direct Contact

A capacitive laptop trackpad (or external Magic Trackpad / Bluetooth touchpad) is physically a multi-touch sensor array, yet **on the web platform it is never exposed as `pointerType: "touch"`**. Instead, every major OS and browser presents trackpads through the **mouse / indirect-pointer abstraction** (`pointerType === "mouse"`).

The rationale in **W3C Pointer Events Level 4** ([`w3c/pointerevents@7affe62fa4`](https://github.com/w3c/pointerevents/blob/7affe62fa4/index.html)) rests on interaction topology, not sensor physics:

| Dimension | Direct Pointer (Touchscreen / Display Pen) | Indirect Pointer (Mouse / Trackpad / Trackball) |
| --- | --- | --- |
| **Coordinate mapping** | **Absolute** — finger position maps 1:1 to a pixel on the glass | **Relative** — finger motion integrates (with ballistic pointer acceleration) into a single virtual cursor |
| **Hover capability** | Touch cannot hover (`hover: none`); active stylus can hover | Persistent cursor always hovers (`hover: hover`) without depressing a button |
| **Multi-contact DOM model** | Each finger is an independent `PointerEvent` (`pointerId` per contact) | OS/driver collapses multi-finger contacts into high-level gestures (scroll, secondary click, pinch, workspace swipe); the DOM sees **one** primary pointer (`kMousePointerId`) |
| **Direct manipulation (`touch-action`)** | Governed by CSS `touch-action` (PE L4 lines 1469, 1485) | **Not** governed by `touch-action` (see §26.4) |
| **`pointerType` string** | `"touch"` or `"pen"` | `"mouse"` |

In Blink, [`third_party/blink/renderer/core/events/pointer_event_factory.cc:143-160`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/pointer_event_factory.cc#L143-L160) defines only four web-exposed `pointerType` values (`""`, `"mouse"`, `"pen"`, `"touch"` — mapping `kEraser` to `"pen"`), and [`WebMouseWheelEvent`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/public/common/input/web_mouse_wheel_event.h#L87-L93) always binds `kMousePointerId`:

```cpp
// third_party/blink/public/common/input/web_mouse_wheel_event.h:87-93
WebMouseWheelEvent(Type type, int modifiers, base::TimeTicks time_stamp)
    : WebMouseEvent(type,
                    Type::kMouseWheel,
                    Type::kMouseWheel,
                    modifiers,
                    time_stamp,
                    kMousePointerId) {}
```

### Runtime Capabilities & CSS Interaction Media Queries

On a trackpad-only laptop, or a hybrid device (touchscreen laptop, iPad + Magic Keyboard, Android tablet + keyboard touchpad), DOM and CSS capability checks report the following:

| Property / Media Query | MacBook / Trackpad-Only Laptop | Touch Laptop (e.g. Surface, Chromebook) | iPad + Magic Keyboard / BT Trackpad | Android 14+ Tablet + External Touchpad |
| --- | --- | --- | --- | --- |
| `PointerEvent.pointerType` (from trackpad) | `"mouse"` | `"mouse"` | `"mouse"` | `"mouse"` |
| `PointerEvent.isPrimary` (from trackpad) | `true` | `true` | `true` | `true` |
| `PointerEvent.pointerId` | Constant mouse ID (`1` in Chromium, `0`/`1` engine-dependent) | Constant mouse ID (distinct from touch IDs) | `WebCore::mousePointerID` | Constant mouse ID |
| `PointerEvent.width` / `height` | `1` × `1` CSS px (never finger ellipse) | `1` × `1` CSS px | `1` × `1` CSS px | `1` × `1` CSS px |
| `navigator.maxTouchPoints` | **`0`** (unless touch Mac w/ `APPKIT_GESTURES_SUPPORT`) | `10` (counts touchscreen, **not** trackpad!) | `5` (counts iPad touchscreen) | `10` (counts tablet touchscreen) |
| CSS `(pointer: fine)` | **Matches** (primary is trackpad) | **Matches** (primary is trackpad/mouse on Windows/CrOS) | **Does NOT match** on many configs (`coarse` stays primary touchscreen) | **Does NOT match** (`coarse` remains primary touchscreen) |
| CSS `(any-pointer: fine)` | **Matches** | **Matches** | **Matches** (dynamic while trackpad is connected) | **Matches** (dynamic while touchpad is connected) |
| CSS `(hover: hover)` | **Matches** | **Matches** | Usually `none` (primary = touch); check `any-hover: hover` | Usually `none` (primary = touch); check `any-hover: hover` |
| CSS `(any-hover: hover)` | **Matches** | **Matches** | **Matches** (live-updates when Magic Keyboard attaches/detaches) | **Matches** |

> **Library Trap:** Never use `navigator.maxTouchPoints > 0` or `(pointer: coarse)` to disable `wheel` / trackpad pinch listeners! On iPad + Magic Keyboard, Surface laptops, Pixel Tablets with keyboard touchpads, and Chromebooks, `maxTouchPoints` is `5–10` even when the user is exclusively using a trackpad. Always use `(any-pointer: fine)` / `(any-hover: hover)` for optional hover UI hints (resolved in WebKit via [`Source/WebCore/css/query/MediaQueryFeatures.cpp:925-1020`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/query/MediaQueryFeatures.cpp#L925-L1020)), and classify each **individual event** dynamically rather than classifying the whole device once at startup.

### Android 14+ (API 34) External Touchpad Pipeline (Chrome vs. Firefox)

Android 14 (*Upside Down Cake*, API 34) introduced dedicated `MotionEvent` touchpad gesture classifications (`CLASSIFICATION_TWO_FINGER_SWIPE`, `CLASSIFICATION_PINCH`, and multi-finger swipe handling; see Android IssueTracker [`315527861`](https://issuetracker.google.com/issues/315527861)). Reading Chromium's actual Java/C++ glue reveals a critical distinction that trips up almost every Android documentation summary:

#### 1. `SOURCE_MOUSE` + `TOOL_TYPE_FINGER` vs. `SOURCE_TOUCHPAD`

In [`ui/android/java/src/org/chromium/ui/util/MotionEventUtils.java:143-157`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/android/java/src/org/chromium/ui/util/MotionEventUtils.java#L143-L157), Chromium explicitly documents why **normal (uncaptured) Android trackpad events do NOT use `InputDevice.SOURCE_TOUCHPAD`**:

```java
// ui/android/java/src/org/chromium/ui/util/MotionEventUtils.java:143-157
/**
 * Returns true if a {@link MotionEvent} is detected to be a trackpad event. Note that {@link
 * MotionEvent.TOOL_TYPE_FINGER} is used here along with {@link InputDevice.SOURCE_MOUSE}
 * instead of {@link InputDevice.SOURCE_TOUCHPAD} because {@link InputDevice.SOURCE_TOUCHPAD} is
 * used when an app captures the touchpad meaning that it gets access to the raw finger
 * locations, dimensions etc. reported by the touchpad rather than those being used for pointer
 * movements and gestures.
 */
public static boolean isTrackpadEvent(MotionEvent event) {
    return isTrackpadEvent(event.getSource(), event.getToolType(0));
}

private static boolean isTrackpadEvent(int source, int toolType) {
    return (source == InputDevice.SOURCE_MOUSE) && toolType == MotionEvent.TOOL_TYPE_FINGER;
}
```

When an Android app calls `View.requestPointerCapture()` (used for the Web Pointer Lock API), the captured touchpad switches to `InputDevice.SOURCE_TOUCHPAD` (or `SOURCE_MOUSE_RELATIVE` with `TOOL_TYPE_FINGER`), handled inside [`EventForwarder.java:1070-1086`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/android/java/src/org/chromium/ui/base/EventForwarder.java#L1070-L1086).

#### 2. Chrome Android Gesture Routing (`EventForwarder.java` → `web_input_event_builders_android.cc`)

| Android Touchpad Action | Android `MotionEvent` Signature | Chrome Android Path (`EventForwarder.java`) | Web DOM Event Emitted |
| --- | --- | --- | --- |
| **1-finger hover / move** | `SOURCE_MOUSE` + `TOOL_TYPE_FINGER` + `ACTION_HOVER_MOVE` | `isTrackpadToMouseConversionEvent()` (`lines 759-774`) → `onMouseEvent()` (`line 344`) | `pointermove` (`pointerType: "mouse"`, `isPrimary: true`) + `mousemove` |
| **Tap-to-click / physical press / click-drag** | `SOURCE_MOUSE` + `TOOL_TYPE_FINGER` + `buttonState != 0` or `ACTION_BUTTON_RELEASE` | `isTrackpadToMouseConversionEvent()` (`lines 762-765`) → `onMouseEvent()` | `pointerdown` / `pointermove` / `pointerup` (`pointerType: "mouse"`) + `mousedown`/`mouseup`/`click` (`button: 0` or `2` for 2-finger click/tap) |
| **2-finger scroll (Android 14+ / API 34+)** | `CLASSIFICATION_TWO_FINGER_SWIPE` + fake-finger `ACTION_DOWN` / `MOVE` / `UP` / `CANCEL` (1 pointer, `buttonState == 0`) | `isTrackpadScrollEventFromAtLeastU()` (`lines 777-784`) → `onTrackpadScrollEvent()` (`lines 672-731`) → JNI `EventForwarder::OnMouseWheelEvent()` (`ui/android/event_forwarder.cc:322-356`) | **`wheel`** (`deltaMode: 0`, `delta_units: kScrollByPrecisePixel`). On `ACTION_UP`, `VelocityTracker` checks `MIN_FLING_VELOCITY` (`50 px/s`, capped at `MAX_FLING_VELOCITY = 8000 px/s`, `lines 122-123, 692-711`) and triggers `startFling(..., isTouchpadEvent: true)`! |
| **2-finger scroll (Android ≤ 13 / API ≤ 33)** | Fake-finger `ACTION_DOWN` / `MOVE` / `UP` without `CLASSIFICATION_TWO_FINGER_SWIPE` | Comment at `EventForwarder.java:351-352`: *"handled in the same way as touchscreen swipe"* | **Touchscreen swipe** (`touch*` / `pointer*` with fake finger or scroll gesture, **not** `wheel`!) |
| **2-finger pinch (Android 14+)** | `CLASSIFICATION_PINCH` + **two fake `TOOL_TYPE_FINGER` pointers** straddling the cursor (`buttonState == 0`) | **Verified absent** from `EventForwarder.java` & C++ tree at `3146de2ee9`: neither `CLASSIFICATION_PINCH` nor `CLASSIFICATION_MULTI_FINGER_SWIPE` is intercepted in `touchEventRequiresSpecialHandling()`! | Falls through to Chrome Android's standard two-finger touchscreen pipeline (`touchstart`/`touchmove`/`touchend` + `pointer*` with fake `pointerType: "touch"` points & compositor `GesturePinch`), **NOT** desktop `wheel + ctrlKey`! |
| **3- & 4-finger swipe (Android 14+)** | System-level gestures (`CLASSIFICATION_MULTI_FINGER_SWIPE` if forwarded) | Consumed by Android SystemUI (Home, Recents, Back, app switch); not handled in `EventForwarder.java` | **None** (OS-consumed) |

Two subtle Chromium Android `wheel` quirks in [`components/input/web_input_event_builders_android.cc:225-274`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/web_input_event_builders_android.cc#L225-L274):

1. **`ui::kAndroidTouchpadDetection` (`lines 235-245`):** Sets `kScrollByPrecisePixel` (disabling mouse-wheel smooth-scroll acceleration, which adds severe latency) when `AINPUT_SOURCE_TOUCHPAD` is set **or** when `AINPUT_SOURCE_MOUSE` has `tool_type != ToolType::MOUSE` (note: in `event_forwarder.cc:335`, `OnMouseWheelEvent` constructs its `Pointer` with `tool_type = 0` [`UNKNOWN`], which triggers this branch!).
2. **Horizontal sign-negation asymmetry (`lines 262-271`):** Android's `MotionEvent` historically sends horizontal physical mouse wheel deltas in legacy desktop sign while touchpads (`SOURCE_MOUSE` + `TOOL_TYPE_FINGER` or `SOURCE_TOUCHPAD`) already use natural/Cartesian sign. Therefore Chromium negates `delta_x` / `wheel_ticks_x` **only** when `is_physical_mouse_scroll` (`SOURCE_MOUSE` **and** `ToolType::MOUSE`), leaving touchpad horizontal deltas un-negated.

```cpp
// components/input/web_input_event_builders_android.cc:262-271
bool is_physical_mouse_scroll =
    (motion_event.GetSource() & AINPUT_SOURCE_MOUSE) == AINPUT_SOURCE_MOUSE &&
    motion_event.GetToolType(0) == ui::MotionEvent::ToolType::MOUSE;
if (is_physical_mouse_scroll) {
  result.delta_x = -motion_event.ticks_x() * motion_event.GetTickMultiplier();
  result.wheel_ticks_x = -motion_event.ticks_x();
} else {
  result.delta_x = motion_event.ticks_x() * motion_event.GetTickMultiplier();
  result.wheel_ticks_x = motion_event.ticks_x();
}
```

#### 3. Firefox Android (GeckoView) Comparison

In [`mobile/android/geckoview/src/main/java/org/mozilla/geckoview/PanZoomController.java:599-637`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/mobile/android/geckoview/src/main/java/org/mozilla/geckoview/PanZoomController.java#L599-L637):
- GeckoView has **zero references** to `CLASSIFICATION_TWO_FINGER_SWIPE`, `CLASSIFICATION_PINCH`, or `CLASSIFICATION_MULTI_FINGER_SWIPE`.
- `onMotionEvent()` processes `ACTION_SCROLL` (`AXIS_HSCROLL` / `AXIS_VSCROLL` × `mPointerScrollFactor`, `lines 450-451`), dropping stale `SOURCE_TOUCHPAD` scroll events whose `downTime < mLastDownTime` (`lines 626-630`), and routes `ACTION_HOVER_*` to `handleMouseEvent()`.
- `onMouseEvent()` (`lines 599-606`) skips `TOOL_TYPE_MOUSE` and routes other tool types (including touchpad `TOOL_TYPE_FINGER`) to `handleMotionEvent()`. Fake-finger two-finger scrolls and pinches on Android 14+ therefore pass through GeckoView's touch/APZ path rather than converting `CLASSIFICATION_TWO_FINGER_SWIPE` into `wheel` events.

### iPadOS Magic Keyboard / Bluetooth Trackpad (`WKWebView` & Safari)

Apple added full pointer/trackpad support to iPadOS in **iPadOS 13.4** via `UITouch.TouchType.indirectPointer` (`UITouchTypeIndirectPointer`). WebKit's iOS UIProcess source reveals the entire pipeline:

1. **Indirect Pointer → `pointerType: "mouse"`:**
   [`Source/WebKit/UIProcess/ios/WKMouseInteraction.mm:168-170, 249-255`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKMouseInteraction.mm#L168-L170) binds `WKMouseTouchGestureRecognizer` and `UIHoverGestureRecognizer` (`"WKMouseHover"`) with `allowedTouchTypes = @[ @(UITouchTypeDirect), @(UITouchTypeIndirectPointer) ]`, mapping everything except `UITouchTypePencil` to `WebCore::mousePointerEventType()` (`"mouse"`), with `pointerId = WebCore::mousePointerID` ([`NativeWebMouseEventIOS.mm:60-61`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/ios/NativeWebMouseEventIOS.mm#L60-L61)). `WKContentViewInteraction.mm:1829` excludes `UITouchTypeIndirectPointer` from regular touch gesture recognizers.
   - *Legacy SDK caveat (`WKContentViewInteraction.mm:10988`):* Apps linked prior to iOS 13.4 SDK receive compatibility touch events instead of mouse/pointer events.
2. **Hover Cursor Morphing (`UIPointerInteraction`):**
   [`Source/WebKit/UIProcess/ios/WKPointerInteractionController.mm:66-127`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKPointerInteractionController.mm#L66-L127) registers a UIKit `UIPointerInteraction` that queries WebContent hit-test metadata (`InteractionInformationAtPosition`) to morph the circular iPadOS pointer into an I-beam over text (`lineCaretExtent`), magnetic highlight/lift over links/buttons, or standard CSS `cursor` styles — all while dispatching `pointermove` / `pointerover` / `pointerenter` (`pointerType: "mouse"`).
3. **Two-Finger Scroll → DOM `wheel` (Shipped iPadOS 14.5!):**
   > **MDN BCD Discrepancy #1:** As of December 2026, `mdn/browser-compat-data` (`api/Element.json` → `wheel_event`) still marks `safari_ios: false`. In reality, **iPadOS Safari and `WKWebView` have dispatched `wheel` events since iPadOS 14.5**, fixing [WebKit Bug 210071](https://bugs.webkit.org/show_bug.cgi?id=210071) (*"Trackpad and Mouse scroll events on iPad only fire 'pointermove' -- not 'wheel'"*, `RESOLVED FIXED`).

   In [`Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm:2365-2440`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm#L2365-L2440), `scrollView:handleScrollUpdate:completion:` intercepts `UIScrollView` asynchronous scroll updates (`HAVE(UISCROLLVIEW_ASYNCHRONOUS_SCROLL_EVENT_HANDLING)`) and forwards them through `_page->handleWheelEventWithoutScrolling(...)`:
   - Drops `UIScrollPhaseMayBegin` without emitting a DOM event (`lines 2387-2390`).
   - Short-circuits **completely** if `eventListenerTypesAtPoint` does not include `EventListenerRegionType::Wheel` (`lines 2400-2404`).
   - Forces `overridePhase = WebWheelEvent::Phase::Began` on the **first non-zero-delta** event (`lines 2422-2423`), and **latches** `_currentScrollGestureState` to `Blocking` or `NonBlocking` permanently for the remainder of the scroll gesture based solely on whether that first event called `preventDefault()` (`lines 2436-2437`).

   Look at **four source-verified quirks** inside [`Source/WebKit/Shared/ios/WebIOSEventFactory.mm:246-272`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/ios/WebIOSEventFactory.mm#L246-L272):

   ```objc
   // Source/WebKit/Shared/ios/WebIOSEventFactory.mm:246-272
   WebWheelEventInit WebIOSEventFactory::createWebWheelEvent(
       WKBEScrollViewScrollUpdate *update, UIView *contentView,
       std::optional<WebWheelEvent::Phase> overridePhase)
   {
       WebCore::IntPoint scrollLocation = WebCore::roundedIntPoint([update locationInView:contentView]);
       auto delta = translationInView(update, contentView);
       WebCore::FloatSize wheelTicks = delta;
       wheelTicks.scale(1. / static_cast<float>(WebCore::Scrollbar::pixelsPerLineStep())); // / 40.0
       auto timestamp = MonotonicTime::fromRawSeconds(update.timestamp);
       return {
           { WebEventType::Wheel, OptionSet<WebEventModifier> { }, timestamp }, // (1) ALWAYS empty modifiers!
           {
               .position = scrollLocation,
               .globalPosition = scrollLocation,
               .delta = delta,
               .wheelTicks = wheelTicks,
               .granularity = WebWheelEvent::Granularity::ScrollByPixelWheelEvent,
               .directionInvertedFromDevice = false,                            // (2) ALWAYS false!
               .phase = overridePhase.value_or(toWebPhase(update.phase)),
               .momentumPhase = WebWheelEvent::Phase::None,                     // (3) ALWAYS None!
               .hasPreciseScrollingDeltas = true,                               // (4) ALWAYS true!
               .scrollCount = 1,
               .unacceleratedScrollingDelta = delta,
               .ioHIDEventTimestamp = timestamp,
               .rawPlatformDelta = { },
               .momentumEndType = WebWheelEvent::MomentumEndType::Unknown,
           }
       };
   }
   ```

   1. **Empty modifiers (`line 254`):** `ctrlKey`, `shiftKey`, `altKey`, and `metaKey` are **hardcoded `false`** on iPadOS `wheel` events — even if the user holds a Magic Keyboard modifier key while scrolling!
   2. **`webkitDirectionInvertedFromDevice` is always `false`** (`line 261`).
   3. **`momentumPhase` is always `None`** (`line 263`) — UIKit's `UIScrollView` drives deceleration natively without populating WebKit's momentum phase.
   4. **`hasPreciseScrollingDeltas` is always `true`** (`line 264`), and `wheelTicks = delta / 40.0` (`Scrollbar::pixelsPerLineStep() == 40`), so `wheelDeltaY === -3 * deltaY` on iPadOS even for an external discrete mouse wheel.
4. **Two-Finger Trackpad Pinch on iPadOS:**
   `PlatformWheelEvent::createFromGesture` is guarded strictly by `#if ENABLE(MAC_GESTURE_EVENTS)` ([`PlatformWheelEvent.h:103`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/PlatformWheelEvent.h#L103)). Consequently, **iPadOS Safari does NOT emit `wheel + ctrlKey: true` for trackpad pinch** (`safari_ios: false` in `WheelEvent.pinch_to_zoom_support` is accurate!). Trackpad pinch routes through UIKit's `UIScrollView.pinchGestureRecognizer` (zooming the viewport natively, suppressible only via `gesturestart` when `IOS_GESTURE_EVENTS` fires through closed-source `EventHandlerIOSTouch.cpp` — see Section 25).

---

## 26.2 Master OS × Browser Exposure Matrix

### High-Level Platform-to-Engine Pipeline

```mermaid
flowchart LR
    subgraph OS["OS / Native Trackpad Layer"]
        MAC["macOS AppKit — NSEvent (scrollWheel, magnify, rotate, smartMagnify)"]
        WIN["Windows PTP — DirectManipulation COM / WM_MOUSEWHEEL"]
        WAY["Linux Wayland (libinput) — wl_pointer.axis* + zwp_pointer_gestures_v1"]
        CROS["ChromeOS — libevdev + libgestures (Ozone)"]
        IPAD["iPadOS UIKit — UITouchTypeIndirectPointer + UIScrollView"]
        AND["Android 14+ (API 34+) — SOURCE_MOUSE + TOOL_TYPE_FINGER + CLASSIFICATION_*"]
    end

    subgraph ENG["Browser Engine Normalizer"]
        CR["Chromium / Blink — MouseWheelEventQueue & TouchpadPinchEventQueue"]
        GK["Gecko / Firefox — APZ PanGestureInput & PinchGestureInput"]
        WK["WebKit / Safari — WebEventFactory, WheelEventDeltaFilter & WebIOSEventFactory"]
    end

    subgraph DOM["Web DOM Events"]
        PE["PointerEvent / MouseEvent (pointerType: 'mouse')"]
        WH["WheelEvent (deltaMode: 0 px)"]
        WHC["WheelEvent + ctrlKey: true (synthetic pinch)"]
        GE["WebKit GestureEvent (Safari only — Ch. 25)"]
        NONE["No DOM Event (OS / Browser Chrome)"]
    end

    MAC --> CR & GK & WK
    WIN --> CR & GK
    WAY --> CR & GK
    CROS --> CR
    IPAD --> WK
    AND --> CR & GK

    CR --> PE & WH & WHC & NONE
    GK --> PE & WH & WHC & NONE
    WK --> PE & WH & WHC & GE & NONE
```

### Complete 17-Gesture × 10-Environment Matrix

Abbreviations:
- `ptr(m)` = `pointer*` with `pointerType: "mouse"`, `isPrimary: true` (plus compat `mouse*`).
- `btn=N` = `button: N` (`0` primary, `1` middle/auxiliary, `2` secondary).
- `wheel(px)` = `WheelEvent` with `deltaMode === 0` (`DOM_DELTA_PIXEL`).
- `wheel+ctrl` = synthetic `WheelEvent` with `ctrlKey: true`, `deltaMode === 0`.
- `gest*` = WebKit proprietary `gesturestart` / `gesturechange` / `gestureend` (Section 25).
- `— (OS)` = intercepted by OS compositor/window manager; **zero DOM events**.
- `— (UA)` = handled inside browser UI/chrome; **zero DOM events**.

| # | Trackpad Gesture | macOS Chrome | macOS Firefox | macOS Safari | Win PTP Chrome/Edge | Win PTP Firefox | Linux Wayland Chrome | Linux Wayland Firefox | ChromeOS Chrome | iPadOS Safari (Trackpad) | Android 14+ Chrome (Ext. Touchpad) |
| :-: | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **1-finger move (hover)** | `ptr(m) move` | `ptr(m) move` | `ptr(m) move` | `ptr(m) move` | `ptr(m) move` | `ptr(m) move` | `ptr(m) move` | `ptr(m) move` | `ptr(m) move` + cursor morph | `ptr(m) move` (`ACTION_HOVER_MOVE`) |
| 2 | **Tap-to-click** *(if enabled)* | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` |
| 3 | **Physical press (clickpad)** | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` | `ptr(m) down/up` (`btn=0`) + `click` |
| 4 | **2-finger tap (secondary click)** | `ptr(m) down/up` (`btn=2`) + `contextmenu` + `auxclick` | `ptr(m) down/up` (`btn=2`) + `contextmenu` + `auxclick` | `ptr(m) down/up` (`btn=2`) + `contextmenu` | `ptr(m) down/up` (`btn=2`) + `contextmenu` + `auxclick` | `ptr(m) down/up` (`btn=2`) + `contextmenu` + `auxclick` | `ptr(m) down/up` (`btn=2`) + `contextmenu` + `auxclick` | `ptr(m) down/up` (`btn=2`) + `contextmenu` + `auxclick` | `ptr(m) down/up` (`btn=2`) + `contextmenu` + `auxclick` | `contextmenu` (or UIKit menu; `btn=2`) | `ptr(m) down/up` (`btn=2`) + `contextmenu` |
| 5 | **2-finger physical click** | `ptr(m) down/up` (`btn=2`) + `contextmenu` | `ptr(m) down/up` (`btn=2`) + `contextmenu` | `ptr(m) down/up` (`btn=2`) + `contextmenu` | `ptr(m) down/up` (`btn=2`) + `contextmenu` | `ptr(m) down/up` (`btn=2`) + `contextmenu` | `ptr(m) down/up` (`btn=2`) + `contextmenu` | `ptr(m) down/up` (`btn=2`) + `contextmenu` | `ptr(m) down/up` (`btn=2`) + `contextmenu` | `ptr(m) down/up` (`btn=2`) + `contextmenu` | `ptr(m) down/up` (`btn=2`) + `contextmenu` |
| 6 | **3-finger tap** | `— (UA)` Look Up dictionary (`quickLookWithEvent:`) | `— (UA)` Look Up dictionary (`quickLookWithEvent:`) | `— (UA)` Look Up dictionary | `— (OS)` Search by default; if set to middle-click: `btn=1` + `auxclick` | Same as Win Chrome (middle-click if configured) | `btn=1` + `auxclick` (`libinput` default 3F tap = middle!) | `btn=1` + `auxclick` (`libinput` default 3F tap = middle!) | `btn=1` + `auxclick` (opens link in bg tab) | `— (OS)` (no default DOM event) | `— (OS)` (varies by OEM / middle-click on some configs) |
| 7 | **3-finger drag** *(a11y opt-in)* | `ptr(m) down(0)` → `move` → **delayed `up`** | `ptr(m) down(0)` → `move` → **delayed `up`** | `ptr(m) down(0)` → `move` → **delayed `up`** | N/A (uses double-tap-and-drag) | N/A (uses double-tap-and-drag) | `— (OS)` (opt-in `libinput` 3F drag emits `btn=0` drag) | Same as Wayland Chrome | N/A (tap-dragging uses 1F double-tap) | N/A (uses AssistiveTouch / tap-drag) | N/A (uses tap-and-drag) |
| 8 | **2-finger scroll** | `wheel(px)` (`deltaX`, `deltaY`, natural sign) | `wheel(px)` (`deltaX`, `deltaY`) | `wheel(px)` (`deltaX`, `deltaY`, axis-filtered internally) | `wheel(px)` via `DirectManipulation` *(int truncated!)* | `wheel(px)` via `DirectManipulation` | `wheel(px)` (`AXIS_SOURCE_FINGER`) | `wheel(px)` (`GDK_SCROLL_SMOOTH`) | `wheel(px)` (`libgestures` `kGestureTypeScroll`) | `wheel(px)` *(iPadOS 14.5+, empty modifiers!)* | `wheel(px)` *(API 34+ `CLASSIFICATION_TWO_FINGER_SWIPE`)* |
| 9 | **2-finger horiz. overscroll (back/fwd)** | `wheel(px)` → `overscroll` history nav (blocks via `overscroll-behavior-x` on `html`/`body`) | `wheel(px)` → APZ swipe nav (blocks via `overscroll-behavior-x` on element!) | `wheel(px)` → swipe nav (**ignores** `overscroll-behavior-x`, Bug 240183!) | `wheel(px)` → history nav (when `TouchpadOverscrollHistoryNavigation` on) | `wheel(px)` → APZ swipe nav (`overscroll-behavior-x` works) | `wheel(px)` (history nav off or flag/compositor-dependent) | `wheel(px)` → APZ swipe nav (`widget/gtk` swipe tracker) | `wheel(px)` → ChromeOS history nav | `wheel(px)` → Safari back/fwd swipe | `wheel(px)` → overscroll glow / predictive back |
| 10 | **Momentum / inertia coasting** | `wheel(px)` (`momentum: true` Chrome 151+) | `wheel(px)` *(no JS `momentum` yet)* | `wheel(px)` *(no JS `momentum` yet)* | `wheel(px)` via DM `kFling` (`momentum: true` Chrome 151+) | `wheel(px)` via DM `eInertia` | `wheel(px)` via browser fling *(caveat: see §26.3)* | `wheel(px)` via APZ kinetic fling | `wheel(px)` via `FlingController` | Native `UIScrollView` deceleration (`momentumPhase: None`) | Native fling via `VelocityTracker` → `startFling` |
| 11 | **Resting-fingers momentum cancel** | `—` (`NSEventPhaseMayBegin` cancels fling silently; no DOM event) | `—` (`eWheelOperationStart` / `PANGESTURE_MAYSTART`; no DOM event) | `—` (`PlatformWheelEventPhase::MayBegin`; no DOM event) | `—` (`DM` `OnViewportStatusChanged` stops inertia silently) | `—` (`DM` transitions `eInertia → ePanning`; no DOM event) | `—` (`zwp_pointer_gesture_hold_v1` → `kScrollFlingCancel`) | `—` (`OnTouchpadHoldEvent` → `PANGESTURE_MAYSTART`) | `—` (`kGestureTypeFling` cancel state) | `—` (`UIScrollPhaseMayBegin` dropped at `WKWebViewIOS.mm:2387`) | `—` (`ACTION_DOWN` calls `cancelFling()` silently) |
| 12 | **2-finger pinch-zoom** | `wheel+ctrl` (`-100·ln(s)`) | `wheel+ctrl` (`-100·M`) | `gest*` **then** `wheel+ctrl` (`-100·m`, Safari 15+) | `wheel+ctrl` (`-100·ln(s)`) | `wheel+ctrl` (**additive** `-100·(s−s_prev)`) | `wheel+ctrl` (`-100·ln(s)`, `zwp_pointer_gesture_pinch_v1`) | `wheel+ctrl` (**additive** `-100·(s−s_prev)`) | `wheel+ctrl` (`-100·ln(s)`, `libgestures`) | Native `UIScrollView` zoom / `gest*` (**NO** `wheel+ctrl`!) | **Fake 2-finger touch** (`CLASSIFICATION_PINCH` unintercepted!) |
| 13 | **2-finger twist rotation** | `—` (not implemented in `RWHVCocoa`) | `—` (`eRotateGesture*` is `[ChromeOnly]`) | **`gest*`** (`event.rotation` in deg! **ONLY browser**) | `—` (DM exposes no rotation) | `—` (DM exposes no rotation) | `—` (`rotation` arg dropped in `wayland_zwp_pointer_gestures.cc:119`) | `—` (not exposed to web) | `—` (`libgestures` has no web rotate) | Native / `gest*` (`rotation` if multi-touch GR runs) | `—` |
| 14 | **2-finger double-tap (`smartMagnify`)** | Internal `kGestureDoubleTap` → synthetic `wheel+ctrl` (`deltaY=0`, cancelable) | `— (UA)` APZ double-tap zoom (`eTapGesture` internal) | `— (UA)` Smart Zoom (`smartMagnifyWithEvent:`, **0 DOM events!**) | N/A | N/A | N/A | N/A | N/A | `— (UA)` (or native zoom) | N/A |
| 15 | **3-finger swipe** | `— (OS)` Mission Control / App Exposé / Spaces | `— (OS)` (legacy `swipeWithEvent:` `[ChromeOnly]`) | `— (OS)` | `— (OS)` Task View / Show Desktop / Alt-Tab | `— (OS)` | `— (OS)` compositor workspace switch (GNOME/KDE) | `— (OS)` | `— (OS)` Overview / tab strip scrub (`finger_count=3`) | `— (OS)` Home / App Switcher / Switch App | `— (OS)` SystemUI Home / Recents / Back |
| 16 | **4-finger swipe** | `— (OS)` Spaces / Launchpad | `— (OS)` | `— (OS)` | `— (OS)` Switch Virtual Desktops | `— (OS)` | `— (OS)` | `— (OS)` | `— (OS)` Switch Virtual Desks (`finger_count=4`) | `— (OS)` App Switcher / Switch App | `— (OS)` SystemUI |
| 17 | **Force Touch deep press** | `— (UA)` triggers Look Up (`quickLookWithEvent:`) | `— (UA)` triggers Look Up (`pressureChangeWithEvent:` → `quickLookWithEvent:`) | **`webkitmouseforce*`** + `MouseEvent.webkitForce` (Ch. 25) | N/A *(haptic clickpads act as standard click)* | N/A | N/A | N/A | N/A *(haptic pad handled in `haptic_touchpad_handler.cc`)* | N/A *(Magic Keyboard lacks Force Touch)* | N/A |

> **Notable macOS Chrome `smartMagnify` quirk (Row 14):** Unlike macOS Safari (which emits zero DOM events for `smartMagnifyWithEvent:`, Ch. 25) and Firefox (`nsCocoaWindow.mm:2491-2510`, internal `DispatchDoubleTapGesture`), Chromium maps `NSEventTypeSmartMagnify` to `kGestureDoubleTap` with `SetNeedsWheelEvent(true)` ([`web_input_event_builders_mac.mm:642-650`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/web_input_event_builders_mac.mm#L642-L650)), which `TouchpadPinchEventQueue` turns into a **zero-delta, cancelable** synthetic `wheel` event with `ctrlKey: true` (`deltaY === 0`, `phase: kPhaseNone`, [`touchpad_pinch_event_queue.cc:204-207`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touchpad_pinch_event_queue.cc#L204-L207)) — letting web apps call `preventDefault()` to suppress double-tap Smart Zoom in Chrome on macOS!

---

## 26.3 `WheelEvent` Deep Dive & Trackpad vs. Mouse-Wheel Heuristics

### Standard `WheelEvent` Interface (W3C Pointer Events L4 §12)

On **2026-02-11**, [`w3c/pointerevents` PR #564](https://github.com/w3c/pointerevents/commit/7a3f80d98d) merged Mouse Events and Wheel Events out of UI Events directly into **Pointer Events Level 4** (published 2026-10-08, `§12 Wheel Events and interfaces`, [`index.html:3666-3934`](https://github.com/w3c/pointerevents/blob/7affe62fa4/index.html#L3666-L3934)). The exact normative WebIDL is:

```webidl
// w3c/pointerevents @ 7affe62fa4, §12.1 (index.html:3744-3756)
[Exposed=Window]
interface WheelEvent : MouseEvent {
    constructor(DOMString type, optional WheelEventInit eventInitDict = {});
    // DeltaModeCode
    const unsigned long DOM_DELTA_PIXEL = 0x00;
    const unsigned long DOM_DELTA_LINE  = 0x01;
    const unsigned long DOM_DELTA_PAGE  = 0x02;

    readonly attribute double deltaX;
    readonly attribute double deltaY;
    readonly attribute double deltaZ;
    readonly attribute unsigned long deltaMode;
    readonly attribute boolean momentum;   // Added by PR #643 (2026-05-21)
};

dictionary WheelEventInit : MouseEventInit {
    double deltaX = 0.0;
    double deltaY = 0.0;
    double deltaZ = 0.0;
    unsigned long deltaMode = 0;
    boolean momentum = false;              // Added by PR #645 (2026-06-16)
};
```

#### Non-Standard / Legacy Extensions Still Exposed in Browsers

| Attribute / Event | Chromium (`wheel_event.idl`) | WebKit (`WheelEvent.idl`) | Gecko (`WheelEvent.webidl` / `EventNameList.inc`) | Notes |
| --- | --- | --- | --- | --- |
| `wheelDelta` / `wheelDeltaX` / `wheelDeltaY` (`long`) | **Yes** (`lines 39-41`), `kTickMultiplier = 120` (`wheel_event.h:43`) | **Yes** (`lines 40-42`), `TickMultiplier = 120` (`WheelEvent.h:36`) | **Yes** (since **Firefox 90**, `lines 23-27`), `kNativeTicksToWheelDelta = 120` (`WheelEvent.h:50`) | Inverted sign relative to `deltaX`/`deltaY`! Positive = scroll up/left (`120` per detent convention inherited from Win32 `WHEEL_DELTA`). |
| `webkitDirectionInvertedFromDevice` (`boolean`) | No | **Yes** (`line 44`; always `false` on iPadOS!) | No | `true` on macOS Safari when System Settings → *Natural scrolling* is enabled. |
| `mousewheel` event | Yes (deprecated) | Yes (deprecated) | **Never shipped** (`EventNameList.inc:236-237` commented out) | Replaced by `wheel`. |
| `DOMMouseScroll` / `MozMousePixelScroll` | No | No | **Still present & dispatched!** (Deprecated, **NOT removed**!) | `EventNameList.inc:374-377` (`NON_IDL_EVENT`), dispatched after `wheel` in `EventStateManager.cpp:3397-3431` (`SendLineScrollEvent` / `SendPixelScrollEvent`). Also defaulted to passive on root targets (`EventListenerManager.cpp:881-883`)! |

> **Verification Note on `DOMMouseScroll` / `MozMousePixelScroll`:** Many migration guides assume Firefox already deleted `DOMMouseScroll` and `MozMousePixelScroll`. At `mozilla-firefox/firefox@3b9fb2f9da7aca14f092375a815b3194d58f7607` (Dec 2026), **both remain compiled, registered (`EventNameList.inc:374-377`), and actively dispatched (`EventStateManager.cpp:3397-3431`)**, and MDN BCD marks both `version_added: "1"` / `"6"` with no `version_removed`. However, they are deprecated and non-standard — always bind `wheel` exclusively.

### W3C Pointer Events L4 `WheelEvent.momentum` (PR #643 & PR #645)

After more than **10.5 years** of discussion on [`w3c/pointerevents#587`](https://github.com/w3c/pointerevents/issues/587) (*"Expose 'inertial scrolling state' in wheel events"*, opened 2015-11-12, closed 2026-05-21), the Pointer Events Working Group rejected exposing a full multi-state `phase` enum (due to OS inconsistency and fingerprinting surface) and standardized a single boolean **`WheelEvent.momentum`**:

- **[PR #643](https://github.com/w3c/pointerevents/pull/643)** (merged 2026-05-21, commit [`81d3a6aaa2`](https://github.com/w3c/pointerevents/commit/81d3a6aaa2eabbeaf7a2ecafcaae9c7ef6d8ef40)): adds `readonly attribute boolean momentum` to `WheelEvent`:
  > *"This attribute must be `true` if this event is synthesized by the platform to simulate scroll inertia after the user has ended the physical scroll interaction (e.g. lifted the finger from a trackpad after a fling), and `false` otherwise. The un-initialized value of this attribute MUST be `false`."*
- **[PR #645](https://github.com/w3c/pointerevents/pull/645)** (merged 2026-06-16, commit [`6ce56b3e26`](https://github.com/w3c/pointerevents/commit/6ce56b3e26855c93e0169c6002e73233644597e3)): adds `boolean momentum = false;` to `WheelEventInit` (note: the PR commit message contains the typo `"mementum"`, while the IDL identifier is correctly spelled `momentum`).

| Engine / Browser | IDL Presence (Dec 2026) | Implementation / Status | Platform Caveats |
| --- | --- | --- | --- |
| **Chromium / Chrome / Edge** | **`[RuntimeEnabled=WheelEventMomentum] readonly attribute boolean momentum;`** ([`wheel_event.idl:36`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/wheel_event.idl#L36)) | **Shipped in Chrome 151** (`status: "stable"`, [`runtime_enabled_features.json5:8711-8715`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/platform/runtime_enabled_features.json5#L8711-L8715), `crbug.com/40704952`, landed in [`8770e4eb90`](https://github.com/chromium/chromium/commit/8770e4eb90fa84f541b2e9d1892b525f1ff37423) on 2026-05-29). Computed as `is_momentum_(event.momentum_phase != WebMouseWheelEvent::kPhaseNone)` ([`wheel_event.cc:116`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/wheel_event.cc#L116)). | **Always verify `'momentum' in WheelEvent.prototype`.** As commit `8770e4eb90` explicitly notes, platforms that do not populate `WebMouseWheelEvent::momentum_phase` (e.g., certain Linux paths where fling is compositor-internal or driver-synthesized) report `momentum === false` even during coasting! |
| **Gecko / Firefox** | Absent ([`WheelEvent.webidl:29-33`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/webidl/WheelEvent.webidl#L29-L33)) | Not yet shipped (internal `WidgetWheelEvent::mIsMomentum` already exists at `widget/MouseEvents.h:941`!) | Must use heuristic fallback |
| **WebKit / Safari** | Absent ([`WheelEvent.idl:34-44`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/WheelEvent.idl#L34-L44)) | Not yet shipped (internal `PlatformWheelEvent::isMomentumEvent()` already exists on macOS at `PlatformWheelEvent.h:180`, though always `None` on iPadOS!) | Must use heuristic fallback |

### Exact Engine `wheel` Scaling & Phase Handling in C++ Source

#### 1. Chromium / Blink

- **Internal phases (`WebMouseWheelEvent::Phase`, [`web_mouse_wheel_event.h:17-40, 65-66`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/public/common/input/web_mouse_wheel_event.h#L17-L40)):**
  Bitmask enum: `kPhaseNone = 0`, `kPhaseBegan = 1<<0`, `kPhaseStationary = 1<<1`, `kPhaseChanged = 1<<2`, `kPhaseEnded = 1<<3`, `kPhaseCancelled = 1<<4`, `kPhaseMayBegin = 1<<5`, `kPhaseBlocked = 1<<6` (used only on `momentum_phase` to signal no fling will follow). Both `phase` and `momentum_phase` remain **internal** — only the boolean `momentum_phase != kPhaseNone` is exposed as `WheelEvent.momentum` in Chrome 151+.
- **Sign inversion & `wheelDelta` ([`wheel_event.cc:108-114`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/wheel_event.cc#L108-L114)):**
  `WebMouseWheelEvent` runs positive up/left (inherited from WebKit), then Blink negates and divides by `devicePixelRatio`:
  ```cpp
  wheel_delta_(
      (event.wheel_ticks_x * kTickMultiplier) / window.devicePixelRatio(),
      (event.wheel_ticks_y * kTickMultiplier) / window.devicePixelRatio()),
  delta_x_(-event.DeltaXInRootFrame() / window.devicePixelRatio()),
  delta_y_(-event.DeltaYInRootFrame() / window.devicePixelRatio()),
  ```
  *(Lines 117–129 also divide `delta_x_`/`delta_y_` by `GetExternalPageScaleFactor()` for out-of-process child frames under pinch zoom when `WheelEventDeltaExternalPageScale` is enabled.)*
  `ConvertDeltaMode()` (`wheel_event.cc:48-52`) **never emits `DOM_DELTA_LINE` (`1`)** — Blink only ever exposes `DOM_DELTA_PIXEL` (`0`) or `DOM_DELTA_PAGE` (`2`)!
- **Queueing & non-blocking latching ([`components/input/mouse_wheel_event_queue.cc:170-175, 249-252, 319-325`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/mouse_wheel_event_queue.cc#L249-L325)):**
  On `kPhaseBegan`, `send_wheel_events_async_` resets to `false` (blocking/cancelable). As soon as an unconsumed non-zero `kPhaseBegan` event is acked, Chromium sets `send_wheel_events_async_ = true` (`line 251`) and sends **every subsequent event in that scroll sequence** as `DispatchType::kEventNonBlocking` (`cancelable === false`, `lines 322-324`)! On ChromeOS (`lines 351-355`), `FlingController` terminates touchpad flings with a synthetic `momentum_phase == kPhaseEnded` wheel event.
- **Per-OS Input Scaling in Chromium:**
  - **macOS ([`components/input/web_input_event_builders_mac.mm:600-618`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/web_input_event_builders_mac.mm#L600-L618)):**
    Checks `CGEventGetIntegerValueField(cg_event, kCGScrollWheelEventIsContinuous)`:
    - *Continuous (trackpad / Magic Mouse):* `kScrollByPrecisePixel`, reads `kCGScrollWheelEventPointDeltaAxis1/2`, and divides by `ui::kScrollbarPixelsPerCocoaTick = 40.0` ([`ui/events/cocoa/cocoa_event_utils.h:18`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/cocoa/cocoa_event_utils.h#L18)) for `wheel_ticks_{x,y}`. Because `kTickMultiplier = 120`, `120 / 40 = 3`, producing `wheelDeltaY = -3 * deltaY`!
    - *Discrete mouse wheel:* `delta_{x,y} = [event delta{X,Y}] * 40.0`; `wheel_ticks_{x,y}` comes from unaccelerated integer `kCGScrollWheelEventDeltaAxis1/2`.
    - Maps `[event phase]` and `[event momentumPhase]` bitwise directly to `WebMouseWheelEvent::Phase` (`lines 188-212`).
  - **Windows Precision Touchpad (`DirectManipulation`, [`content/browser/renderer_host/direct_manipulation_event_handler_win.cc:219-287`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/content/browser/renderer_host/direct_manipulation_event_handler_win.cc#L219-L287)):**
    Reads 2×3 affine matrix `xform[6]` from `IDirectManipulationContent::GetContentTransform`:
    ```cpp
    float scale = xform[0];
    int x_offset = xform[4] / device_scale_factor_;   // Integer truncation! TODO(crbug.com/41156440)
    int y_offset = xform[5] / device_scale_factor_;
    if (scale == 0.0f) {
      LOG(ERROR) << "Windows DirectManipulation API pass scale = 0.";
      return hr;
    }
    ```
    Notice **two critical quirks**: (a) Chromium explicitly guards `scale == 0.0f` because Windows' `DirectManipulation` API occasionally emits degenerate zero-scale matrices! (b) `x_offset` and `y_offset` are truncated to **`int`** (`crbug.com/41156440`), so sub-pixel trackpad glides on Windows PTP emit **integer** CSS-pixel deltas (`1`, `2`, `3`, …) rather than fractional floats! Also note `lines 248-261`: a slow pinch may emit several `kScroll` wheel events *before* `scale != 1.0f` transitions `gesture_state_` from `kScroll` → `kPinch` (one-way within a sequence!).
  - **Windows legacy/high-res `WM_MOUSEWHEEL` / `WM_MOUSEHWHEEL` ([`ui/events/blink/web_input_event_builders_win.cc:268-346`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/blink/web_input_event_builders_win.cc#L268-L346)):**
    `num_ticks = GET_WHEEL_DELTA_WPARAM(wparam) / WHEEL_DELTA` (`120`). Multiplies by `SPI_GETWHEELSCROLLLINES` (default `3`) and `kScrollbarPixelsPerLine = 100.0f / 3.0f` (`line 331`) → **1 standard detent = `100 px` `deltaY` and `±120` `wheelDeltaY`** (ratio `−1.2`). Non-precision touchpads and high-res mice send fractional `WHEEL_DELTA` values (e.g., `15`, `30`, `40`), and Chromium leaves `hasPreciseScrollingDeltas` `false` (`crbug.com/545234`).
  - **Linux Wayland (`libinput` via Ozone, [`wayland_pointer.cc:48-54, 202-293`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/ozone/platform/wayland/host/wayland_pointer.cc#L48-L54) & [`wayland_event_source.cc:1298-1359`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/ozone/platform/wayland/host/wayland_event_source.cc#L1298-L1359)):**
    Branches cleanly on `wl_pointer.axis_source`:
    - `WL_POINTER_AXIS_SOURCE_WHEEL` / `WHEEL_TILT`: discrete/high-res (`axis_value120`); non-high-res divides by `kAxisValueScale = 10.0` (Wayland's 10 surface-unit convention per wheel click) × `MouseWheelEvent::kWheelDelta` (`120`).
    - `WL_POINTER_AXIS_SOURCE_FINGER` / `CONTINUOUS`: emits `ui::ScrollEvent(kScroll, ...)` with optional `touchpad_scroll_scaling_factor`, cancelling any active fling. On `wl_pointer.axis_stop`, estimates fling velocity from `pointer_scroll_data_set_` (cleared if `dt > kFlingStartTimeoutMs`, so resting fingers don't carry stale velocity!).

#### 2. WebKit / Safari

- **Path Correction:** In modern WebKit (`61a42e4075`), `WheelEventDeltaFilter` lives in **`Source/WebCore/page/WheelEventDeltaFilter.cpp`** and **`Source/WebCore/page/mac/WheelEventDeltaFilterMac.mm`** (not `Source/WebCore/platform/`).
- **Dominant-Axis Locking:**
  - Generic `BasicWheelEventDeltaFilter` ([`Source/WebCore/page/WheelEventDeltaFilter.cpp:129-179`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/WheelEventDeltaFilter.cpp#L129-L179)) keeps a **3-sample sliding window** (`basicWheelEventDeltaFilterWindowSize = 3`). If all 3 recent deltas are predominantly vertical (`|height| > |width|`), it zeroes `width` (and vice versa).
  - macOS `WheelEventDeltaFilterMac` ([`Source/WebCore/page/mac/WheelEventDeltaFilterMac.mm:41-116`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/mac/WheelEventDeltaFilterMac.mm#L41-L116)) delegates to AppKit's private SPI **`_NSScrollingPredominantAxisFilter`**, resetting on `Began`, `MayBegin`, `Cancelled`, and `Stationary`, and preserving instantaneous velocity from `ioHIDEventTimestamp()` (with a `1_ms` floor to avoid divide-by-zero). **Exception (`lines 84-92`):** direct touchscreen events (`MouseEventInputSource::Touch`) bypass `_NSScrollingPredominantAxisFilter` so intentional diagonal drags aren't flattened!
- **`PlatformWheelEventPhase` ([`Source/WebCore/platform/PlatformWheelEvent.h:60-71`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/PlatformWheelEvent.h#L60-L71)):**
  `None`, `Began`, `Stationary`, `Changed`, `Ended`, `Cancelled`, `MayBegin`, and `WillBegin` (`WebEventFactory.mm:282-283` synthesizes `momentumPhase = WillBegin` on `phase == Ended` when momentum is imminent).
- **macOS Scaling ([`Source/WebKit/Shared/mac/WebEventFactory.mm:229-239`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/mac/WebEventFactory.mm#L229-L239)) & `WheelEvent` (`Source/WebCore/dom/WheelEvent.cpp:38-41, 92-95`):**
  Uses `Scrollbar::pixelsPerLineStep() == 40` ([`Scrollbar.h:53`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/Scrollbar.h#L53)) and `TickMultiplier == 120` ([`WheelEvent.h:36`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/WheelEvent.h#L36)). Like Blink, `determineDeltaMode()` **never emits `DOM_DELTA_LINE` (`1`)** — only `DOM_DELTA_PIXEL` (`0`) or `DOM_DELTA_PAGE` (`2`)! Crucially:
  - Continuous trackpad: `wheelTicks = delta / 40` → `wheelDelta = 120 * (delta / 40) = -3 * domDelta`.
  - Discrete mouse wheel: `wheelTicks = raw`, `delta = raw * 40` → `wheelDelta = 120 * raw = -3 * (-40 * raw) = -3 * domDelta`! *(Notice the ratio is **`−3` for BOTH** trackpad and mouse wheel on macOS Safari!)*

#### 3. Gecko / Firefox

- **`WidgetWheelEvent` ([`widget/MouseEvents.h:766-993`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/widget/MouseEvents.h#L766-L993)):**
  Tracks `mDeltaMode` (`0`/`1`/`2` — **Gecko IS the only engine that emits `DOM_DELTA_LINE = 1`** for discrete mouse wheels!), `mOverflowDeltaX/Y` (unconsumed delta passed up the handoff chain / history swipe), `mIsMomentum` (`line 941`), `mLineOrPageDeltaX/Y` (integer line/page accumulator driving legacy `DOMMouseScroll`), `mWheelTicksX/Y`, `mCustomizedByUserPrefs`, and `mDeltaModeCheckingState`.
- **CRITICAL TRAP — Gecko's `DeltaModeCheckingState` Property-Access-Order Mutation ([`dom/events/WheelEvent.cpp:94-147`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/WheelEvent.cpp#L94-L147)):**
  For web-compatibility with Chromium-biased scripts that ignore `e.deltaMode`, **reading `e.deltaY` (or `e.deltaX`/`e.deltaZ`) BEFORE reading `e.deltaMode` permanently mutates `mDeltaModeCheckingState` from `Unknown` → `Unchecked`**, causing Gecko to **convert `DOM_DELTA_LINE` to CSS pixels AND lie that `e.deltaMode === 0` (`DOM_DELTA_PIXEL`) on subsequent reads!**

  ```cpp
  // dom/events/WheelEvent.cpp:94-110, 131-147
  double WheelEvent::ToWebExposedDelta(WidgetWheelEvent& aWidgetEvent,
                                       double aDelta, nscoord aLineOrPageAmount,
                                       CallerType aCallerType) {
    using DeltaModeCheckingState = WidgetWheelEvent::DeltaModeCheckingState;
    if (aCallerType != CallerType::System) {
      if (aWidgetEvent.mDeltaModeCheckingState == DeltaModeCheckingState::Unknown) {
        aWidgetEvent.mDeltaModeCheckingState = DeltaModeCheckingState::Unchecked;
      }
      if (aWidgetEvent.mDeltaModeCheckingState == DeltaModeCheckingState::Unchecked &&
          aWidgetEvent.mDeltaMode == WheelEvent_Binding::DOM_DELTA_LINE) {
        return aDelta * CSSPixel::FromAppUnits(aLineOrPageAmount).Rounded();
      }
    }
    return DevToCssPixels(aDelta);
  }
  ```
  - **Consequence #1:** `const dy = e.deltaY; if (e.deltaMode === 1) ...` is **ALWAYS FALSE** in Firefox!!
  - **Consequence #2:** Even worse, if *another* earlier listener (e.g., an analytics script, browser extension, or React synthetic event wrapper) reads `e.deltaY` first, your listener will see `e.deltaMode === 0` and pixel-multiplied `e.deltaY` on a discrete mouse wheel!
  - **Rule:** Always read **`const mode = e.deltaMode;`** *before* reading `e.deltaX` / `e.deltaY` / `e.deltaZ`!
- **`WheelHandlingHelper.cpp` ([`dom/events/WheelHandlingHelper.cpp:587-621`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/WheelHandlingHelper.cpp#L587-L621)):**
  Implements `ScrollbarsForWheel` (overlay scrollbar activation) and RAII `WheelDeltaHorizontalizer` (for `Shift + wheel`, swapping `mDeltaY` → `mDeltaX`, `mOverflowDeltaY` → `mOverflowDeltaX`, `mLineOrPageDeltaY` → `mLineOrPageDeltaX`, and restoring them on destruction).
- **Per-OS Widget Paths in Gecko:**
  - **macOS (`widget/cocoa/nsCocoaWindow.mm:3102-3194`):** *Note file rename:* **`widget/cocoa/nsChildView.mm` was removed and merged into `widget/cocoa/nsCocoaWindow.mm` on 2025-04-29** ([Mozilla Bug 1919165](https://bugzilla.mozilla.org/show_bug.cgi?id=1919165), commit [`4cb23bb4af`](https://github.com/mozilla-firefox/firefox/commit/4cb23bb4af)). When `[theEvent hasPreciseScrollingDeltas]` and phase info exist, multiplies `-[theEvent scrollingDelta{X,Y}]` by `BackingScaleFactor()` (`line 3165`) and dispatches APZ `PanGestureInput` (`line 3169`); converts `NSEventPhaseMayBegin` into internal `eWheelOperationStart` (`lines 3120-3124`).
  - **Windows PTP ([`widget/windows/DirectManipulationOwner.cpp:268-340`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/widget/windows/DirectManipulationOwner.cpp#L268-L340)):** Tracks `State { eNone, ePanning, eInertia, ePinching }`. Unlike Chromium's integer truncation, keeps `float xoffset = transform[4];` and accumulates sub-pixel motion until `dx >= 1.f || dy >= 1.f` (`lines 300-304`) before updating `mLastX/YOffset` — preserving fractional remainder! Legacy `WM_MOUSEWHEEL` goes through [`widget/windows/WinMouseScrollHandler.cpp:675-722`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/widget/windows/WinMouseScrollHandler.cpp#L675-L722). **Note:** Unlike Chromium, Gecko's `DManipEventHandler::OnContentUpdated` has **no explicit `if (scale == 0.0f)` guard**!
  - **Linux Wayland / GTK ([`widget/gtk/nsWindow.cpp:3223-3266, 3867-3886`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/widget/gtk/nsWindow.cpp#L3223-L3266)):** Uses `GDK_SCROLL_SMOOTH` + `gdk_event_is_scroll_stop_event` (resolved via `dlsym`) to emit `PanGestureInput`, and maps `zwp_pointer_gesture_hold_v1` via `OnTouchpadHoldEvent()` (`apz.gtk.touchpad_hold.enabled`) directly to `PANGESTURE_MAYSTART` / `PANGESTURE_CANCELLED`.

### Trackpad vs. Discrete Mouse-Wheel Detection Heuristics (and Every Way They Fail)

Because no standard property identifies whether a `wheel` event originated from a trackpad vs. a physical mouse wheel (by design, to prevent device fingerprinting), libraries combine weak signals. **Every single heuristic fails in common real-world setups:**

| Heuristic | Why Developers Think It Works | Exact Failure Modes (Source-Verified) |
| --- | --- | --- |
| **`e.deltaMode === 0`** | Discrete mice emit lines (`1`), trackpads emit pixels (`0`) | 1. **Blink & WebKit NEVER emit `deltaMode === 1`** (`wheel_event.cc:49`, `WheelEvent.cpp:40`) — mice emit `0` too!<br>2. **Firefox `DeltaModeCheckingState` mutation** (`WheelEvent.cpp:99-143`): if *any* earlier listener reads `e.deltaY` before `e.deltaMode`, Firefox mutates mouse-wheel `deltaMode` to `0`! |
| **`e.wheelDeltaY === -3 * e.deltaY`** *(famous "Chrome trick")* | On Windows Chrome, 1 mouse notch has `wheelDeltaY = ±120`, `deltaY = ∓100` (ratio `−1.2`), while macOS trackpad is `−3` (`120 / 40`) | 1. **macOS Safari discrete mouse wheels ALSO equal `−3 * deltaY`** (`WebEventFactory.mm:235-238`: `120*raw` vs `-40*raw`)!<br>2. **iPadOS discrete mice ALSO equal `−3 * deltaY`** (`WebIOSEventFactory.mm:251`)!<br>3. **Firefox 90+ sets `kTrustedDeltaToWheelDelta = 3.0`** (`WheelEvent.h:51`) whenever `mWheelTicksY == 0`!<br>4. **Browser page zoom (`devicePixelRatio !== 1`)** truncates `wheel_delta_` (`long` int) independently of `deltaY` (`double`), breaking exact equality!<br>5. **Windows custom `SPI_GETWHEELSCROLLLINES`** (e.g. `1` line → `deltaY = 33.33`, ratio `−3.6`). |
| **`Math.abs(e.deltaY) % 100 !== 0 && Math.abs(e.deltaY) % 120 !== 0`** | Standard Windows mouse notch = `100` (Chrome) or `120` (`wheelDelta`) | 1. **High-resolution / free-spinning mice** (Logitech MX Master MagSpeed, Microsoft Precision Mouse, Razer hyperscroll) emit fractional `WM_MOUSEWHEEL` increments (`deltaY = 12.5, 25, 37.5, ...`).<br>2. **macOS mouse acceleration** sends `deltaY` like `4.000244`, `16`, `53` for a discrete mouse.<br>3. **Chrome browser zoom** (`110%`, `125%`, `150%`) scales `deltaY = 100 / dpr` to `90.9`, `80`, `66.67`!<br>4. **Fast trackpad flick** occasionally lands on exact `100` or `120`. |
| **`!Number.isInteger(e.deltaY)`** | Trackpads are "smooth / fractional" | 1. **macOS Chrome** uses `CGEventGetIntegerValueField(..., kCGScrollWheelEventPointDeltaAxis1)` (`web_input_event_builders_mac.mm:604`) — **integers** at DPR `1`!<br>2. **Windows PTP Chrome** truncates `xform[5] / dsf` to **`int`** (`direct_manipulation_event_handler_win.cc:227`, `crbug.com/41156440`) — **integers**!<br>3. **Browser zoom** turns discrete mouse integers into floats! |
| **`e.deltaX !== 0 && e.deltaY !== 0`** | Diagonal 2D motion implies trackpad | 1. **WebKit axis-locking** (`WheelEventDeltaFilterMac`) zeroes the minor axis on straight scrolls.<br>2. **Apple Magic Mouse** (touch-surface mouse) and **4D tilt-wheel mice** emit simultaneous `deltaX` + `deltaY` (or horizontal `deltaX`).<br>3. **Straight vertical trackpad flick** legitimately has `deltaX === 0`. |
| **Event cadence ~60–120 Hz (`dt < 25 ms`)** | Mechanical notches click slower than display refresh | **Free-spinning flywheel mice** (Logitech MX Master 3S) and **Windows Smooth Scroll drivers** emit 60–125 Hz streams indistinguishable from a trackpad glide. |
| **`e.momentum === true`** *(Chrome 151+)* | Only inertial devices emit momentum | Reliable **positive** signal for inertial scroll (trackpad or Magic Mouse) on Chrome 151+ macOS/Win, **not** a negative proof (active finger phase has `momentum === false`, and Firefox/Safari lack it). |

> **Architectural Takeaway:** **Never hard-gate features behind `isTrackpad()`.** Treat input as a *continuous spectrum* (discrete detent-like vs. fine continuous stream) using proportional delta consumption (e.g., `Math.exp(-clamp(deltaY) / 100)` for zoom, cumulative pixel budgets for slide snapping) so a Logitech MX Master and a MacBook trackpad both feel native!

### Inertial / Momentum `wheel` Events & Silent Cancellation

#### The Carousel "Double-Page Flip" Problem

When a user flicks two fingers across a trackpad on macOS, Windows PTP, ChromeOS, or Linux Wayland and **lifts their fingers**, the OS (or browser `FlingController`) continues emitting synthetic `wheel` events for **1.0 to 3.5+ seconds** with smoothly decaying `|delta|` (e.g. `48 → 42 → 35 → 28 → … → 2 → 1 → 1`).

In a discrete slide deck, full-page scroller, or horizontal carousel:
1. A naive handler triggers `nextSlide()` on the first `wheel` event, adds a `300 ms` or `500 ms` animation cooldown, and **unlocks while the OS momentum tail is still firing `deltaY = 14, 11, 9…`**, instantly triggering **a second (and sometimes third) unintended slide change!**
2. A naive `setTimeout(unlock, 150)` debounce never fires until *the entire 3-second decay stops*, forcing the user to wait 3 seconds even when they intentionally flick a second time!

#### Canonical Momentum-Tail Detection Algorithms

1. **Native fast path (Chrome 151+):** Check `'momentum' in event && event.momentum === true`. Ignore inertial events immediately once a discrete gesture has snapped — **with a fallback** whenever `momentum` is unsupported (`undefined`) or always `false` (e.g. Linux).
2. **Lethargy-style decaying-delta / re-acceleration detector:** Maintain a short rolling window of `|delta|` magnitudes (e.g., last 8–10 events) and the timestamp of the last sample:
   - **Active flick / new gesture:** `dt > 120 ms` (fresh stream), **OR** sign reversal (`sign(delta) !== sign(prevDelta)`), **OR** `recentAvg > olderAvg * 1.15` (positive acceleration spike — physically impossible during pure OS exponential/polynomial friction decay, proving fingers returned to the pad and pushed again!).
   - **Momentum tail:** `dt <= 120 ms`, same sign, and monotonically non-increasing / decaying smoothed `|delta|` (`|delta| <= prevPeak * 0.85` and negative slope). Lock out until re-acceleration, sign flip, or idle gap (`>= 120–160 ms`).
   - *Smooth-window note:* Because macOS and Windows PTP quantize small tail deltas to integers (`3, 2, 3, 2, 2, 1, 2, 1`), compare **moving averages of 3–4 samples**, never two raw adjacent integers!
3. **`scrollend` timing:** On native scroll containers (not `preventDefault()`-hijacked canvases), CSS Scroll Snap + the standard **`scrollend`** event waits until the browser's *entire* momentum coasting and snap-settle finishes before firing once. When calling `preventDefault()` on `wheel`, **`scrollend` never fires** because no native scroll occurred.

#### Why Momentum Stops Silently (Zero DOM Event!)

When a user **rests two fingers on the trackpad** mid-fling to brake scrolling, the browser **immediately terminates momentum without emitting any standard DOM event**:

| Platform / Engine | Native Signal | Engine Internal Handler | Emits DOM Event? |
| --- | --- | --- | :---: |
| **macOS Safari** | `NSEventPhaseMayBegin` | `PlatformWheelEventPhase::MayBegin` → `WheelEventDeltaFilterMac::reset()` (`WheelEventDeltaFilterMac.mm:72-76`) | **No** |
| **macOS Chrome** | `NSEventPhaseMayBegin` | `WebMouseWheelEvent::kPhaseMayBegin` (`web_input_event_builders_mac.mm:200-201`) | **No** |
| **macOS Firefox** | `NSEventPhaseMayBegin` | Internal `eWheelOperationStart` (`nsCocoaWindow.mm:3120-3124`) | **No** |
| **iPadOS Safari** | `UIScrollPhaseMayBegin` | Dropped early at `WKWebViewIOS.mm:2387-2390` | **No** |
| **Linux Wayland Chrome** | `zwp_pointer_gesture_hold_v1.begin` | `OnHoldBegin` (`wayland_zwp_pointer_gestures.cc:153-165`) → `OnHoldEvent` emits `kScrollFlingCancel` (`wayland_event_source.cc:1011-1049`) | **No** |
| **Linux Wayland Firefox** | `zwp_pointer_gesture_hold_v1.begin` | `OnTouchpadHoldEvent` → `PANGESTURE_MAYSTART` (`widget/gtk/nsWindow.cpp:3867-3886`) | **No** |
| **Android 14+ Chrome** | `CLASSIFICATION_TWO_FINGER_SWIPE` + `ACTION_DOWN` | `cancelFling(event.getEventTime(), true)` (`EventForwarder.java:715-717`) | **No** |

*(In custom JS inertial/physics scrollers, the practical consequence is that you **cannot** let a user "catch and freeze" a synthetic JS coast animation simply by resting two fingers motionless on a trackpad — braking only triggers once a subsequent `wheel` event delivers non-zero displacement, or a `pointerdown` occurs.)*

---

## 26.4 Trackpad Pinch-to-Zoom (`wheel` + `ctrlKey: true`) Deep Source Analysis

Because no standard DOM `pinch` or `zoom` event exists, desktop browsers converged on the **IE10 / Chrome 35 convention**: synthesizing `wheel` events with `ctrlKey: true` and `deltaMode: 0` (`DOM_DELTA_PIXEL`). **Negative `deltaY` always means zoom in; positive `deltaY` always means zoom out.**

However, exact source inspection reveals **three distinct mathematical formulas** — including an under-documented **OS split inside Gecko itself**.

### Engine-by-Engine Source Verification

#### 1. Chromium / Blink (`components/input/touchpad_pinch_event_queue.cc`)

In [`components/input/touchpad_pinch_event_queue.cc:31-73`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touchpad_pinch_event_queue.cc#L31-L73), Chromium converts every platform's `kGesturePinchUpdate` multiplier `scale > 0` into a logarithmic internal `delta_y` (which `WheelEvent` then negates to DOM `deltaY = -100 * ln(scale)`):

```cpp
// components/input/touchpad_pinch_event_queue.cc:41-64
if (pinch_event.GetType() ==
    blink::WebInputEvent::Type::kGesturePinchUpdate) {
  DCHECK_GT(pinch_event.data.pinch_update.scale, 0);
  delta_y = 100.0f * log(pinch_event.data.pinch_update.scale);
  wheel_ticks_y = pinch_event.data.pinch_update.scale > 1 ? 1 : -1;
}

blink::WebMouseWheelEvent wheel_event(
    blink::WebInputEvent::Type::kMouseWheel,
    pinch_event.GetModifiers() | blink::WebInputEvent::kControlKey,
    pinch_event.TimeStamp());
wheel_event.delta_units = ui::ScrollGranularity::kScrollByPrecisePixel;
wheel_event.delta_x = 0;
wheel_event.delta_y = delta_y;
wheel_event.phase = phase;
wheel_event.wheel_ticks_x = 0;
wheel_event.wheel_ticks_y = wheel_ticks_y;
```

**How Chromium computes `pinch_update.scale` on each OS:**
- **macOS ([`web_input_event_builders_mac.mm:637-641`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/web_input_event_builders_mac.mm#L637-L641)):** `scale = event.magnification + 1.0;` (drops `NSEventPhaseMayBegin` in `render_widget_host_view_cocoa.mm:2008-2010`).
- **Windows PTP ([`direct_manipulation_event_handler_win.cc:225-233, 280`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/content/browser/renderer_host/direct_manipulation_event_handler_win.cc#L225-L233)):** guards `if (scale == 0.0f) return hr;`, then calls `ApplyPinchZoomScale(scale / last_scale_)`.
- **Linux Wayland ([`wayland_zwp_pointer_gestures.cc:112-136`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/ozone/platform/wayland/host/wayland_zwp_pointer_gestures.cc#L112-L136)):** `libinput` delivers *cumulative* scale from gesture start (`crbug.com/1283652`), so Chromium divides `scale_delta = new_scale / self->current_scale_` and **ignores the `wl_fixed_t rotation` parameter** completely!
- **ChromeOS ([`gesture_interpreter_libevdev_cros.cc:512-535`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/ozone/evdev/libgestures_glue/gesture_interpreter_libevdev_cros.cc#L512-L535)):** maps `GESTURES_ZOOM_START` / `UPDATE` / `END` (`pinch->dz`).

**Cancelability latching (`touchpad_pinch_event_queue.cc:144-148, 199-219`):**
- `kGesturePinchBegin` is **not** dispatched to JS (`lines 172-193`); the *first* `kGesturePinchUpdate` sends `kPhaseBegan` with `cancelable: true`.
- `first_event_prevented_` records whether that first update was `kConsumed` (`defaultPrevented`).
- Every subsequent `kGesturePinchUpdate` sends `kPhaseChanged` with **`cancelable = first_event_prevented_.value()`**! You **cannot** start cancelling a pinch mid-gesture — and on `window`/`document`/`html`/`body`, you **must** register `{ passive: false }` (required since Chrome 73; see §26.5).
- `kGesturePinchEnd` emits a synthetic `deltaY = 0` wheel event with `kPhaseEnded` and `cancelable: false`.
- **Legacy `wheelDeltaY` trap:** `wheel_ticks_y` is clamped to `+1` or `-1` (`line 45`), so `e.wheelDeltaY` is always `±120` (divided by `dpr`) during Chromium trackpad pinch, **even for tiny `deltaY = -0.4` events!** Never read `wheelDeltaY` for pinch magnitude.

#### 2. Gecko / Firefox (`widget/InputData.cpp`) — The Hidden macOS vs. Windows/Linux Split!

Shipped in **Firefox 55** ([Mozilla Bug 1052253](https://bugzilla.mozilla.org/show_bug.cgi?id=1052253)), [`PinchGestureInput::ToWidgetEvent`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/widget/InputData.cpp#L699-L767) sets `mModifiers = this->modifiers | MODIFIER_CONTROL` and `mDeltaMode = DOM_DELTA_PIXEL`, then branches by OS in `ComputeDeltaY`:

```cpp
// widget/InputData.cpp:720-767
double PinchGestureInput::ComputeDeltaY(nsIWidget* aWidget) const {
#if defined(XP_DARWIN)
  // Chrome implements deltaY using the formula "-100 * log(1 + [event magnification])"
  // which is unfortunately incorrect. All deltas for a single pinch gesture should
  // sum to 0 if the start and end of a pinch gesture end up in the same place.
  // ... The scale factor is instead "pow(ratio, [event magnification])" so
  // "[event magnification]" is already in log space.
  // ... mCurrentSpan == 100.0 and mPreviousSpan == 100.0 * (1.0 - M).
  return (mPreviousSpan - 100.0) *
         (aWidget ? aWidget->GetDefaultScaleInternal() : 1.f);
#else
  // Windows and Linux create PinchGestureInput with mCurrentSpan == 100.0 * currentScale
  // and mPreviousSpan == 100.0 * lastScale.
  return (mPreviousSpan - mCurrentSpan) *
         (aWidget ? aWidget->GetDefaultScaleInternal() : 1.f);
#endif
}
```

- **macOS (`widget/cocoa/nsCocoaWindow.mm:2462-2469`):** passes `mCurrentSpan = 100.0` and `mPreviousSpan = 100.0 * (1.0 - [anEvent magnification])`. After `WheelEvent` divides out backing scale (`AppUnitsPerDevPixel`), DOM `deltaY = -100 * M` (matching WebKit's formula!).
- **Windows PTP (`widget/windows/DirectManipulationOwner.cpp:425-432`) & Linux Wayland/GTK (`widget/gtk/nsWindow.cpp:3846-3856`):** both pass `mCurrentSpan = 100.0 * currentScale` and `mPreviousSpan = 100.0 * lastScale`. Therefore DOM `deltaY` is **`-100 * (currentScale - lastScale)` — an ADDITIVE difference of cumulative OS scale, NOT a relative ratio!**
  - While zooming from `1.0 → 1.05` (+5%), Firefox Win/Linux emits `deltaY = -5`.
  - Within the *same* continuous pinch after reaching `2.0`, zooming `2.0 → 2.10` (still +5%!) emits **`deltaY = -10` (twice as large)**!
  - Inversely, zooming out near `0.5` produces half-sized `deltaY` values unless inverted/clamped cleanly.
- **Interaction with `mousewheel.*.delta_multiplier_y` ([`dom/events/EventStateManager.cpp:7775-7919`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/EventStateManager.cpp#L7775-L7919), [`modules/libpref/init/all.js:1825-1840`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/all.js#L1825-L1840)):**
  Before dispatch, `EventStateManager` calls `WheelPrefs::GetInstance()->ApplyUserPrefsToDelta(wheelEvent)` (`line 1454`). Because `GetIndexFor()` switches on the bitmask `(MODIFIER_ALT | MODIFIER_CONTROL | MODIFIER_META | MODIFIER_SHIFT)`:
  - A **plain** trackpad pinch has *only* `MODIFIER_CONTROL`, so it is scaled by **`mousewheel.with_control.delta_multiplier_y / 100`** (default `100` → `1.0×`).
  - Pinching while also holding **any second modifier** (e.g. `Shift`, `Alt`, or `Meta`) hits `default:` (`lines 7793-7796`: *"If two or more modifier keys are pressed, we should use default settings"*) and is scaled by **`mousewheel.default.delta_multiplier_y / 100`**! If a user boosted `mousewheel.default.delta_multiplier_y` to `300` for faster scrolling, `Shift + trackpad pinch` suddenly zooms 3× faster! (A negative multiplier even flips pinch zoom direction!)

#### 3. WebKit / Safari 15+ macOS (Cross-Reference: Section 25)

Added in Safari 15 ([WebKit Bug 225788](https://bugs.webkit.org/show_bug.cgi?id=225788), `237933@main`) via [`Source/WebCore/platform/PlatformWheelEvent.cpp:40-85`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/PlatformWheelEvent.cpp#L40-L85):
- Dispatched **only on macOS** (`#if ENABLE(MAC_GESTURE_EVENTS)`), and **only if** the preceding `gesturestart` / `gesturechange` / `gestureend` event was **not** `defaultPrevented`.
- Formula: **`deltaY = -100 * m`** where `m = [NSEvent magnification]`, `deltaMode = 0`, `ctrlKey = true`, `wheelTicksY = deltaY / 40` (except on Google Maps via `NeedsGoogleMapsMagnificationWheelDeltaScalingQuirk`, Bug 326298, `31ee0a5b5d1f`).
- Also note the `PlatformWheelEvent.cpp:80` self-assignment no-op (`m_rawPlatformDelta = m_rawPlatformDelta`, Bug 233583) and discarded AppKit modifier flags (`shiftKey`/`altKey`/`metaKey` wiped on `NativeWebGestureEvent` — see Section 25 for full details).

### Numerical Comparison Table Across All 3 Engines

| Physical Pinch Step | Chromium (all OS) `-100 · ln(s)` | WebKit (Safari 15+ macOS) `-100 · m` | Gecko macOS `-100 · M` | Gecko Win/Linux `-100 · (s − s_prev)` |
| --- | ---: | ---: | ---: | ---: |
| `1.00 → 1.05` (+5% from start) | `-4.879` | `-5.000` | `-5.000` | `-5.000` |
| `2.00 → 2.10` (+5% while at 2× in same gesture) | `-4.879` | `-5.000` | `-5.000` | **`-10.000`** *(2×!)* |
| `0.50 → 0.525` (+5% while at 0.5× in same gesture) | `-4.879` | `-5.000` | `-5.000` | **`-2.500`** *(0.5×!)* |
| `1.00 → 1.30` (+30% fast spread) | `-26.236` | `-30.000` | `-30.000` | `-30.000` |
| `1.00 → 0.70` (−30% fast pinch-in) | `+35.667` | `+30.000` | `+30.000` | `+30.000` |
| `1.00 → 2.00` (2× zoom in) | `-69.315` | `-100.000` *(or sum of small `m`)* | `-100.000` *(log-like `M`)* | `-100.000` |
| `1.00 → 0.50` (0.5× zoom out) | `+69.315` | `+50.000` | `+50.000` | `+50.000` |

### Distinguishing Trackpad Pinch from Physical `Ctrl + Mouse Wheel`

Because browsers set the exact same `event.ctrlKey === true` flag for both **trackpad pinch** and **holding physical `Control` while scrolling**, naive code over-zooms massively on discrete `Ctrl + wheel` ticks (`deltaY = ±100` → `Math.exp(1) = 2.72×` per notch!).

#### Reliable Multi-Signal Classification

1. **Track physical `Control` key state via `KeyboardEvent`:**
   Listen on `window` (`capture: true`) for `keydown` / `keyup` where `e.key === 'Control'`, storing `physicalCtrlPressed: boolean`.
   - **Critical pitfall #1 (`blur` / `visibilitychange`):** If a user `Ctrl+Tab`s or `Alt+Tab`s away while holding `Control`, the page **never receives `keyup`**! Always reset `physicalCtrlPressed = false` on `window.blur` and `document.visibilitychange`.
   - **Critical pitfall #2 (`e.ctrlKey` on `pointermove` / `mousemove`):** Re-sync `physicalCtrlPressed = e.ctrlKey` on `pointermove` and `keydown`/`keyup` (safe because synthetic `ctrlKey` is **only** injected on `wheel`, never on `pointermove` or `keydown`!).
   - **Critical pitfall #3 (User holding `Ctrl` while pinching, or Windows/Linux accessibility sticky keys / OS screen magnifier):** Some Linux/Windows screen magnifiers consume `Ctrl+wheel` or synthesize `Ctrl` without `keydown`. Treat `physicalCtrlPressed` as a primary discriminator, then **also clamp / check magnitude** as defense in depth!
2. **Magnitude & `deltaMode` check:**
   - Discrete `Ctrl + mouse wheel`: typically `deltaMode === 1` (Firefox, `±3` lines), `deltaMode === 2` (page scroll), or `|deltaY| >= 50` (Chrome Windows `±100`, macOS `±40–240`).
   - Trackpad pinch: always `deltaMode === 0`, `deltaX === 0`, typically `|deltaY| ∈ (0, 25]` per frame (rarely exceeding `40` even on aggressive flicks), **and zero inertial coasting** (`momentum` stays `false`, whereas `Ctrl + 2-finger trackpad scroll` **does** coast with momentum!).
3. **macOS modifier shortcut asymmetry:**
   - On macOS, desktop zoom shortcuts use **`Cmd` (`metaKey`)**, while trackpad pinch still sets **`ctrlKey: true`**.
   - In **Firefox on macOS**, `all.js:1802-1805` defaults `mousewheel.with_control.action = 3` (zoom), while historically users also trigger **`Option` (`altKey`) + wheel** (history navigation when configured as action `2`) and **`Cmd` (`metaKey`) + wheel** (zoom in/out on some profiles). Call `e.preventDefault()` on your canvas for `e.ctrlKey || e.metaKey` if you want to hijack both pinch and `Cmd + scroll` zoom.
4. **Why `Math.exp(-deltaY / 100)` + discrete step clamping works smoothly:**
   - For **smooth trackpad pinch** (`!physicalCtrlPressed && deltaMode === 0 && |deltaY| < 50`): `stepScale = Math.exp(-deltaY / 100)` is smooth, reversible (`exp(-d) * exp(d) === 1`), and never produces `scale <= 0` even on huge spikes (unlike linear `1 - deltaY / 100`, which turns **negative** whenever `deltaY >= 100`!).
   - For **discrete `Ctrl + wheel`** (`physicalCtrlPressed` or `deltaMode !== 0` or `|deltaY| >= 50` with `deltaY % 100 === 0`): clamp normalized delta or step by a fixed pleasant zoom factor (e.g. `1.12` / `1 / 1.12`, i.e., `Math.exp(-Math.sign(deltaY) * 11.3 / 100)` ≈ ±12% per detent) instead of exploding to `2.72×` per notch!

### Visual Viewport Pinch-Zoom vs. Browser Layout Zoom

When a `wheel + ctrlKey: true` event is **NOT** `defaultPrevented`, what zooms depends on whether the input was a **trackpad pinch** or a **physical `Ctrl + Mouse Wheel`**:

| Property / Effect | Unprevented **Trackpad Pinch** (*Visual / Pinch-Zoom*) | Unprevented **`Ctrl + Mouse Wheel`** / `Ctrl +` (*Browser Layout / Full-Page Zoom*) |
| --- | --- | --- |
| **`window.visualViewport.scale`** | **Changes smoothly** (`1.0 → 1.43 → 2.5`) | Remains `1.0` |
| **`window.devicePixelRatio`** | **Unchanged** (still e.g. `2.0` on Retina) | **Changes** (e.g. `2.0 → 2.2 → 2.5`) |
| **CSS layout reflow (`innerWidth` / media queries)** | **No reflow** — layout viewport stays fixed; GPU magnifies bitmap/layers | **Triggers full reflow** — `innerWidth` shrinks, responsive breakpoints fire |
| **`position: fixed` elements** | Magnified & pan off-screen with the page | Stay pinned to viewport edges, reflowed |
| **Events fired** | `visualViewport` `resize` and `scroll` | `window` `resize` (+ `matchMedia('(resolution: ...)')` change) |
| **How to prevent** | `wheel` `{ passive: false }` → `preventDefault()` (and `gesturestart` on Safari macOS <15 / for rotation) | `wheel` `{ passive: false }` → `preventDefault()` |

### Why `touch-action: none` Does NOT Block Trackpad Scroll or Pinch-Zoom!

One of the single most widespread bugs in production web apps (maps, whiteboards, PDF viewers, 3D WebGL viewports, image croppers) is setting `canvas { touch-action: none; }` and assuming all browser scrolling and pinching are suppressed. **Trackpad two-finger scroll AND trackpad pinch-to-zoom completely ignore `touch-action: none` in every browser!**

1. **Normative Spec Proof — W3C Pointer Events Level 4 ([`index.html:1469, 1485`](https://github.com/w3c/pointerevents/blob/7affe62fa4/index.html#L1469-L1485)):**
   > *"The `touch-action` CSS property determines whether **direct manipulation** interactions (which are not limited to touch, despite the property's name) MAY trigger the user agent's panning and zooming behavior."*
   > *"When a user interacts with an element using a **direct manipulation pointer (such as touch or stylus on a touchscreen)**, the effect of that input is determined by the value of the `touch-action` property…"*
   Trackpads are **indirect** pointers (`wheel`), not direct manipulation pointers.
2. **C++ Engine Proof — Chromium [`components/input/touch_action_filter.cc:61-65`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touch_action_filter.cc#L61-L65):**
   ```cpp
   FilterGestureEventResult TouchActionFilter::FilterGestureEvent(
       WebGestureEvent* gesture_event) {
     TRACE_EVENT0("input", "TouchActionFilter::FilterGestureEvent");
     if (gesture_event->SourceDevice() != blink::WebGestureDevice::kTouchscreen)
       return FilterGestureEventResult::kAllowed;
   ```
   Every `kTouchpad` scroll and pinch gesture short-circuits to **`kAllowed`** on the very first line of `TouchActionFilter::FilterGestureEvent`!
3. **Complete Cross-Device Prevention Recipe:**
   - **Direct touch / pen:** CSS `touch-action: none;` on the interactive element.
   - **Desktop trackpad scroll & pinch (all browsers) + iPadOS trackpad scroll:** `el.addEventListener('wheel', onWheel, { passive: false })` calling `e.preventDefault()`.
   - **Safari macOS <15, Safari macOS rotation, & Safari iOS/iPadOS pinch:** `el.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false })` (plus `gesturechange` / `gestureend`, guarded dynamically against active touch pointers — see Section 25!).

---

## 26.5 Two-Finger Horizontal Swipe History Navigation & `overscroll-behavior-x`

When a user executes a two-finger horizontal trackpad scroll that reaches the left or right scroll boundary (or on a non-horizontally-scrollable page), browsers interpret the unconsumed horizontal overscroll as **Back / Forward history navigation**:

- **macOS (Chrome, Edge, Firefox, Safari):** Enabled by default via System Settings → Trackpad → *Swipe between pages* (*Scroll left or right with one/two fingers*). Shows page-peel / edge-arrow chrome animation.
- **Windows Precision Touchpad (Chrome, Edge, Firefox):** Enabled on horizontal trackpad overscroll (in Chromium gated by `OverscrollConfig::TouchpadOverscrollHistoryNavigationEnabled()` at [`content/browser/renderer_host/overscroll_controller.cc:496-500`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/content/browser/renderer_host/overscroll_controller.cc#L496-L500)).
- **ChromeOS:** Enabled by default with left/right edge chevron overlay.
- **Linux Wayland:** Supported in Firefox (`widget/gtk/nsWindow.cpp:3412` swipe tracker + APZ); Chromium depends on OS/flag configuration.
- **iPadOS Safari:** Supported on two-finger horizontal trackpad swipe.

### `overscroll-behavior-x: contain | none` Effectiveness Matrix

Per **CSS Overscroll Behavior Level 1**, `overscroll-behavior-x: contain` (and `none`) *"MUST NOT perform non-local boundary default actions such as scroll chaining or **navigation**."* Live browser compliance varies dramatically:

| Browser / Engine | `overscroll-behavior-x: contain\|none` on `<html>` / `<body>` | `overscroll-behavior-x: contain\|none` on a **Nested** Scroll Container | Source / Upstream Bug Reference |
| --- | :---: | :---: | --- |
| **Firefox (Gecko)** — macOS, Win, Wayland | **YES** (blocks back/fwd swipe) | **YES** (blocks back/fwd swipe when originating inside container — **spec-compliant!**) | [`AsyncPanZoomController::OverscrollBehaviorAllowsSwipe()`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L4205-L4208): checks `GetAllowedHandoffDirections().contains(eHorizontal)` |
| **Chrome / Edge (Chromium)** — macOS, Win, CrOS | **YES** (blocks back/fwd swipe) | **NO / Partial** — fails when originating below `body` on non-overflowing or inner subtrees unless also on `html`/`body`! | [`overscroll_controller.cc:191`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/content/browser/renderer_host/overscroll_controller.cc#L191); [**Chromium Bug 41483088**](https://issues.chromium.org/issues/41483088) |
| **Safari (WebKit)** — macOS | **NO!** *(still navigates!)* | **NO!** *(still navigates!)* | [`ViewGestureControllerMac.mm:326-368`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/mac/ViewGestureControllerMac.mm#L326-L368) (`trackSwipeGesture` never checks `overscroll-behavior`); [**WebKit Bug 240183**](https://bugs.webkit.org/show_bug.cgi?id=240183) (`<rdar://problem/93266376>`, status `NEW`) |

**Required Cross-Browser Workaround for Horizontal Carousels / Canvases:**
1. Set `overscroll-behavior-x: contain;` on **both** the component **and** `html, body` (covers Firefox + Chromium with zero main-thread scroll-blocking cost).
2. For **macOS Safari** (and Chromium nested subtrees where changing `html` is undesirable), attach a `{ passive: false }` `wheel` listener on the element and call `e.preventDefault()` on the **first** horizontal-dominant event (`Math.abs(e.deltaX) > Math.abs(e.deltaY)`) when the container is already at its horizontal edge (`scrollLeft <= 0 && deltaX < 0`, or `scrollLeft + clientWidth >= scrollWidth && deltaX > 0`) — remember to manually call `el.scrollLeft += e.deltaX` if you prevent every horizontal event on a native scroller!

### Passive Root `wheel` Intervention & Scroll Latching Non-Cancelability

Once a scroll gesture starts and its **first** non-zero `wheel` event is **not** `defaultPrevented`, **all subsequent `wheel` events during that gesture (including during rubber-banding and inertia) are dispatched with `event.cancelable === false`**:
- **Chromium:** `MouseWheelEventQueue` sets `send_wheel_events_async_ = true` (`mouse_wheel_event_queue.cc:251`) → `DispatchType::kEventNonBlocking` (`lines 322-324`).
- **WebKit (macOS & iPadOS):** `_currentScrollGestureState` latches to `WheelScrollGestureState::NonBlocking` (`WKWebViewIOS.mm:2436-2437`, `EventHandlerIOS.mm:138-140`, gated on macOS by `AllowsWheelEventGesturesToBecomeNonBlocking`).
- **W3C PE L4 §12.2.1** ([`index.html:3914-3931`](https://github.com/w3c/pointerevents/blob/7affe62fa4/index.html#L3914-L3931)): explicitly endorses firing `cancelable: false` wheel events once scrolling is in flight or when no non-passive listener exists.

Additionally, all three engines enforce **default `passive: true`** when `addEventListener('wheel', fn)` omits `passive` on **document-level root targets** (`window`, `document`, `document.documentElement`, `document.body`):

| Engine / Browser | First Shipped Version (`wheel` default passive on root) | Also Applies to `touchstart`/`touchmove` Since | Verified Source & Reference |
| --- | --- | --- | --- |
| **Chromium (Chrome / Edge)** | **Chrome 73** (Mar 2019) | Chrome 56 (55 in BCD for doc-level) | [`event_target.cc:529-548`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/dom/events/event_target.cc#L529-L548); [`WICG/interventions#64`](https://github.com/WICG/interventions/issues/64) |
| **Gecko (Firefox)** | **Firefox 84** (Dec 2020) | Firefox 61 | [`EventListenerManager.cpp:880-887`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/EventListenerManager.cpp#L880-L887) (also covers `DOMMouseScroll` & `MozMousePixelScroll`); [Mozilla Bug 1691727](https://bugzilla.mozilla.org/show_bug.cgi?id=1691727) |
| **WebKit (Safari)** | **Safari 14.1** *(macOS 11.3 / iOS 14.5, Apr 2021)* | **Safari 11.1** *(macOS 10.13.4 / iOS 11.3, Mar 2018)* | [`Quirks.cpp:505-538`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/Quirks.cpp#L505-L538), [`UnifiedWebPreferences.yaml:4957-4966`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml#L4957-L4966), [`RuntimeApplicationChecksCocoa.mm:163-171`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WTF/wtf/cocoa/RuntimeApplicationChecksCocoa.mm#L163-L171) |

> **MDN BCD Discrepancy #2 (and Common Myth Correction):**
> 1. Many articles confuse Safari's `touch` passive default (**Safari 11.1**, `dyld_spring_2018_os_versions`, `RuntimeApplicationChecksCocoa.mm:120-122`) with `wheel` passive default — `DefaultsToPassiveWheelListenersOnDocument` and `AllowsWheelEventGesturesToBecomeNonBlocking` actually landed **3 years later** in **`dyld_spring_2021_os_versions`** (`DYLD_IOS_VERSION_14_5`, `DYLD_MACOSX_VERSION_11_3` = **Safari 14.1**, `lines 163-171`)!
> 2. Meanwhile, `mdn/browser-compat-data` (`api/EventTarget.json` → `options_passive_parameter_default_true_wheel`) still marks **`safari: false`**! Always pass `{ passive: false }` explicitly on every `wheel` listener that calls `preventDefault()`, on *all* targets (including non-root elements, for clarity and future-proofing).

*(Reminder on **MDN BCD Discrepancy #3**, noted in Section 25: `api/Element.json` marks `gesturestart_event` / `gesturechange_event` / `gestureend_event` as `safari: false` on macOS desktop even though macOS Safari has dispatched them since Safari 9.1.)*

---

## 26.6 Three- & Four-Finger Gestures, Tap-to-Click, & Unexposed Capabilities

### Why Raw Multi-Touch Trackpad Contacts Are Intentionally Withheld

No W3C standard browser exposes raw per-finger `(x, y, pressure, ellipse)` coordinates from a laptop trackpad to untrusted web pages (except inside OS-level native apps, e.g., macOS `NSTouch` with `allowedTouchTypes`, Android `SOURCE_TOUCHPAD` under native Pointer Capture, or Linux `evdev` directly). Three reasons drive this consensus:

1. **OS Shell Reservation:** 3- and 4-finger gestures are hard-reserved by every desktop OS window manager for trusted shell navigation — macOS Mission Control / App Exposé / Spaces / Launchpad, Windows 10/11 Task View / Show Desktop / Alt-Tab / Virtual Desktops, GNOME/KDE Wayland Overview & Workspace Switching, ChromeOS Overview & Desks (`gesture_interpreter_libevdev_cros.cc:442-510`), iPadOS Home / App Switcher, and Android 14+ SystemUI. Letting websites steal or suppress these gestures would break system escape hatches and enable fullscreen trapping.
2. **Privacy & Fingerprinting:** Raw capacitive touchpad geometry exposes physical trackpad dimensions, sensor resolution, sampling rate, vendor firmware smoothing, and biometric multi-finger spacing/palm profiles — high-entropy cross-site fingerprinting identifiers.
3. **Abstraction Mismatch:** On an indirect relative surface, raw finger coordinates have **no hit-test target in the DOM** (unlike touchscreen fingers directly touching an `<Element>`).

### Standards Proposals History & Current Status

| Proposal / Issue | Status (Dec 2026) | Summary |
| --- | --- | --- |
| [`w3c/pointerevents#206`](https://github.com/w3c/pointerevents/issues/206) — *Extend pointer events to support raw trackpad data* | **Closed (2023-02-01)** — declined | PEWG concluded raw trackpad contacts do not fit Pointer Events' abstraction. |
| [`w3c/uievents#31`](https://github.com/w3c/uievents/issues/31) — *[Proposal] Add "Zoom" event* | **Open (stalled since 2015)** | Proposed a dedicated `zoom` event to replace the `wheel + ctrlKey` hack; no vendor consensus. |
| **Trackpad two-finger `rotate` event** | **No active standard** | Only macOS Safari exposes trackpad twist rotation via proprietary `GestureEvent.rotation` (Ch. 25). Chromium drops Wayland's `wl_fixed_t rotation` (`wayland_zwp_pointer_gestures.cc:119`) and never binds AppKit `rotateWithEvent:`. Gecko maps `rotateWithEvent:` to internal `[ChromeOnly]` `eRotateGesture*` (`nsCocoaWindow.mm:2518-2535`). |
| **`WheelEvent.phase` (full enum)** | **Declined in favor of `momentum`** | Platform differences (`MayBegin` / `WillBegin` / `Ended` / `Cancelled`) lacked cross-OS fidelity. |
| [`w3c/pointerevents#587`](https://github.com/w3c/pointerevents/issues/587) + [PR #643](https://github.com/w3c/pointerevents/pull/643) / [PR #645](https://github.com/w3c/pointerevents/pull/645) — **`WheelEvent.momentum`** | **Merged (May–Jun 2026); shipped Chrome 151** | Single boolean marking platform inertial scroll events! |

### Apple Accessibility "Three-Finger Drag" & Double-Tap-to-Drag Release Delay

On macOS (*System Settings → Accessibility → Pointer Control → Trackpad Options → Use trackpad for dragging*), users can enable three software dragging styles (see [Apple Support HT204609 / 102341](https://support.apple.com/en-us/102341) and [macOS Pointer Control Guide](https://support.apple.com/guide/mac-help/change-pointer-control-settings-accessibility-unac899/mac)):

1. **Three-Finger Drag:** Placing and sliding three fingers anywhere on the trackpad synthesizes a standard primary mouse drag (`pointerdown(button: 0, buttons: 1, pointerType: "mouse")` → `pointermove` → `pointerup(button: 0, buttons: 0)`). No browser API can tell it apart from a physical click-drag.
   - **Release delay quirk (~200–400 ms):** After lifting all three fingers, macOS **delays `NSLeftMouseUp` / `pointerup`** for a fraction of a second (typically ~200–400 ms; Apple intentionally leaves the driver timeout undocumented and unconfigurable) so users who hit the edge of a small trackpad can set their fingers back down and continue dragging seamlessly across multiple strokes!
   - **Immediate cancellation rule:** Moving **one finger** or clicking immediately flushes the pending `pointerup`, **whereas pressing a keyboard key does NOT** — causing keyboard shortcuts pressed immediately after a drag-drop to arrive while `buttons === 1`!
2. **Double-Tap Without Drag Lock** (and Windows PTP double-tap-and-drag): Exhibits an identical brief release hold after finger lift (plus on macOS adds a tap-disambiguation delay before single-tap-to-click fires!).
3. **Double-Tap With Drag Lock:** Holds `pointerdown` / `buttons === 1` **indefinitely** after lifting the finger until the user taps once again.

> **Velocity-Tracker Bug Warning for Swipeable Cards / Drag-to-Dismiss:**
> If your gesture library computes release velocity as `(lastPos - prevPos) / (pointerup.timeStamp - lastMove.timeStamp)`, **macOS Three-Finger Drag kills every fling velocity to ~`0 px/s`** because `pointerup.timeStamp` arrives 250–400 ms *after* the last `pointermove`!
> **Fix:** Ignore stale gaps before `pointerup` by either (a) computing velocity strictly from the timestamps of recent `pointermove` samples (if `upTime - lastMoveTime > 120 ms` on `pointerType === 'mouse'`, decide carefully whether the user truly paused vs. released a 3-finger drag — or expose a slightly wider trailing velocity window for `mouse` drag vs. `touch`!). Also note **tap-to-click** delivers `pointerdown` and `pointerup` at virtually identical coordinates (`dx = dy = 0`) with a very short duration (`~5–40 ms`).

---

## 26.7 Library Engineering, Workaround Matrix & Testing Guide

### Actionability Matrix

| # | Trackpad Quirk / Behavior | Category | Affected Platforms | Recommended Library Strategy |
| :-: | --- | --- | --- | --- |
| 1 | **`touch-action: none` does NOT block trackpad `wheel` scroll or pinch** | `Must workaround (active)` | **All browsers & OSes** | Pair CSS `touch-action: none` with `el.addEventListener('wheel', fn, { passive: false })` + `e.preventDefault()` (and `gesturestart` on Safari). |
| 2 | **Document-level `wheel` listeners default to `passive: true`** | `Must workaround (active)` | Chrome 73+, Edge 79+, Firefox 84+, Safari 14.1+ | Always pass `{ passive: false }` explicitly when calling `preventDefault()`, and guard `if (e.cancelable) e.preventDefault()`. |
| 3 | **Carousel / slide double-flip from 1–3 s OS momentum tail** | `Must workaround (active)` | macOS, Win PTP, CrOS, Wayland | Use `e.momentum === true` fast path (Chrome 151+) **plus** decaying moving-average / re-acceleration classifier (`TrackpadNormalizer` below) for Safari, Firefox, and Linux. |
| 4 | **`wheel + ctrlKey` conflates trackpad pinch with physical `Ctrl + mouse wheel`** | `Must workaround (active)` | All desktop browsers | Track physical `Control` keydown/keyup (reset on `blur`/`visibilitychange`, re-sync on `pointermove`) + clamp discrete large ticks; use `Math.exp(-dy / 100)` for smooth pinch. |
| 5 | **Gecko `DeltaModeCheckingState` property-read-order mutation** | `Must workaround (active)` | All Firefox versions | **Always read `e.deltaMode` BEFORE `e.deltaX` / `e.deltaY` / `e.deltaZ`!** |
| 6 | **macOS Safari `overscroll-behavior-x: contain\|none` does NOT stop history swipe** | `Must workaround (active)` | macOS Safari (Bug 240183) | Set `overscroll-behavior-x: contain` on `html, body` (handles Chrome/Firefox) **plus** call `wheel.preventDefault()` on horizontal-dominant edge deltas for Safari. |
| 7 | **Chromium `overscroll-behavior-x` ignored on nested non-root descendants** | `Must workaround (active)` | Chrome / Edge (`crbug.com/41483088`) | Apply `overscroll-behavior-x: contain` on `html, body` (or toggle it dynamically while cursor hovers an interactive horizontal canvas) or use `wheel.preventDefault()`. |
| 8 | **Safari 15+ macOS dual `GestureEvent` + `wheel + ctrlKey` dispatch** | `Must workaround (active)` | macOS Safari 15+ (Bug 225788) | Calling `e.preventDefault()` in `gesturestart`/`gesturechange` suppresses the paired `wheel+ctrlKey`. Still deduplicate via an `activeGestureEvent` boolean flag so zoom is never applied twice! |
| 9 | **Gecko Win/Linux additive pinch `deltaY` (`-100 · (s − s_prev)`)** | `Must workaround (active)` | Firefox Windows PTP & Linux Wayland | Bound per-event pinch `deltaY` with a soft clamp (e.g. `[-50, 50]`) or track gesture-relative delta; avoid assuming exact multiplicative constancy across `>2×` single-stroke pinches in Firefox Win/Linux. |
| 10 | **Logitech MX Master / free-spinning mice false-positive as trackpad** | `Must workaround (active)` | All desktop OSes | Never lock features behind `isTrackpad()`. Use proportional delta scaling so smooth wheels and trackpads degrade gracefully. |
| 11 | **iPadOS 14.5+ `wheel` has hardcoded empty modifier flags** | `Must workaround (active)` | iPadOS Safari / `WKWebView` | Combine `wheel` with tracked `KeyboardEvent` modifier state if you need `Shift`/`Ctrl`/`Cmd` + wheel on iPadOS Magic Keyboard! |
| 12 | **Android 14+ Chrome trackpad pinch fires fake 2-finger touch, not `wheel+ctrlKey`** | `Must workaround (active)` | Chrome Android 14+ (and Firefox Android) | Support **both** 2-pointer `PointerEvent` pinch **and** `wheel + ctrlKey` simultaneously on every page (never branch on UA or `maxTouchPoints`). |
| 13 | **Windows PTP `DirectManipulation` `scale === 0` degenerate matrix** | `Version-gated` / defensive | Windows PTP (Chromium guards internally; Gecko lacks explicit check!) | Always guard `scale > 0 && Number.isFinite(scale)` and `Number.isFinite(e.deltaY)` before `Math.log` / `Math.exp` or multiplying transforms. |
| 14 | **iPadOS 13.4–14.4 missing `wheel` events** | `Version-gated` | iPadOS < 14.5 (fixed Bug 210071) | Historical only; all supported iPadOS 14.5+ builds emit `wheel`. |
| 15 | **Safari < 15 macOS missing `wheel + ctrlKey` for pinch** | `Version-gated` | macOS Safari 9.1–14.x | Handled automatically when binding `GestureEvent` (`'GestureEvent' in window`). |
| 16 | **Missing trackpad twist rotation in Chrome & Firefox** | `Unfixable OS behavior` | Chrome, Edge, Firefox (all OSes) | Provide fallback UI (e.g. `Shift`/`Alt` + drag, on-canvas rotation handle, or keyboard shortcuts). Only macOS Safari exposes `GestureEvent.rotation`. |
| 17 | **Resting-fingers momentum cancel emits zero DOM event** | `Unfixable OS behavior` | All OSes & browsers | Prefer native scrolling / CSS Scroll Snap where possible; in custom JS momentum scrollers, stop coasting on any `wheel` or `pointerdown`. |
| 18 | **macOS Smart Zoom (`smartMagnifyWithEvent:`) uninterceptable in Safari** | `Unfixable OS behavior` | macOS Safari (Ch. 25) | Cannot be prevented in Safari (in macOS Chrome, `preventDefault()` on the zero-delta `wheel + ctrlKey` suppresses it). |
| 19 | **macOS 3-finger drag ~200–400 ms `pointerup` release delay** | `Unfixable OS behavior` | macOS (all browsers when user enables a11y 3F drag) | Do not divide fling velocity by `pointerup.timeStamp - lastMove.timeStamp` when stale gap hits on `pointerType === 'mouse'`. |
| 20 | **3- and 4-finger swipes / raw touchpad coordinates** | `Unfixable OS behavior` | All OSes & browsers | OS-reserved; impossible to intercept from web content. |

### Standalone TypeScript Helper: `TrackpadNormalizer`

The following zero-dependency, strict TypeScript helper unifies:
- **Pinch-to-zoom** across trackpad `wheel + ctrlKey`, discrete `Ctrl + mouse wheel`, and macOS Safari `GestureEvent` (with dual-dispatch suppression and touch-pointer discrimination),
- **Physical `Control` key tracking** (with `blur`, `visibilitychange`, and `pointermove` re-sync),
- **Gecko `deltaMode`-before-`deltaY` read ordering** (plus line/page pixel conversion),
- **Momentum classification** using native `WheelEvent.momentum` (Chrome 151+) with a Lethargy-style smoothed decaying-slope & re-acceleration fallback for discrete slide snapping,
- **Optional horizontal edge history-swipe prevention** for macOS Safari (Bug 240183).

```ts
/** Extended WheelEvent type reflecting W3C Pointer Events L4 §12 (PR #643, Chrome 151+). */
export interface WheelEventL4 extends WheelEvent {
  readonly momentum?: boolean;
  readonly wheelDeltaX?: number;
  readonly wheelDeltaY?: number;
}

/** Minimal WebKit proprietary GestureEvent shape (see Section 25 for full details). */
export interface WebKitGestureEvent extends UIEvent {
  readonly scale: number;
  readonly rotation: number;
  readonly clientX: number;
  readonly clientY: number;
}

export interface NormalizedPinch {
  /** Multiplicative relative scale step (> 1 zooms in, < 1 zooms out). Always finite and > 0. */
  readonly scaleFactor: number;
  /** Relative rotation step in degrees (non-zero only on macOS Safari GestureEvent). */
  readonly rotationDeltaDeg: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly source: 'trackpad-pinch' | 'ctrl-wheel' | 'webkit-gesture';
  readonly originalEvent: Event;
}

export interface NormalizedPan {
  /** Scroll delta normalized to CSS pixels (positive = scroll right / down). */
  readonly deltaX: number;
  readonly deltaY: number;
  /** True when classified as inertial coasting (via native momentum or decay heuristic). */
  readonly isMomentum: boolean;
  /** True when safe to trigger a single discrete step (carousel slide / full-page snap). */
  readonly isDiscreteGestureTrigger: boolean;
  readonly clientX: number;
  readonly clientY: number;
  readonly originalEvent: WheelEventL4;
}

export interface TrackpadNormalizerOptions {
  /** Line height in CSS px when converting Firefox DOM_DELTA_LINE (default: 40). */
  readonly pixelsPerLine?: number;
  /** Fixed step multiplier for discrete physical Ctrl+wheel notches (default: 1.12). */
  readonly discreteZoomStep?: number;
  /** Idle gap in ms that ends an inertial wheel stream (default: 140). */
  readonly momentumIdleMs?: number;
  /** Minimum cumulative CSS px delta before triggering a discrete snap (default: 24). */
  readonly discreteSnapThresholdPx?: number;
  /** If true, calls preventDefault() on pinch & gesture events to suppress browser zoom. */
  readonly preventBrowserZoom?: boolean;
  /** If true, calls preventDefault() on all pan wheel events (e.g., interactive 2D/3D canvas). */
  readonly preventNativeScroll?: boolean;
  /**
   * If true (and preventNativeScroll is false), prevents horizontal wheel at scroll edges
   * to block macOS Safari history swipe (WebKit Bug 240183).
   */
  readonly preventHorizontalHistorySwipe?: boolean;
  readonly onPinch?: (pinch: NormalizedPinch) => void;
  readonly onPan?: (pan: NormalizedPan) => void;
}

export class TrackpadNormalizer {
  private readonly element: HTMLElement;
  private readonly pixelsPerLine: number;
  private readonly discreteZoomStep: number;
  private readonly momentumIdleMs: number;
  private readonly discreteSnapThresholdPx: number;
  private readonly preventBrowserZoom: boolean;
  private readonly preventNativeScroll: boolean;
  private readonly preventHorizontalHistorySwipe: boolean;
  private readonly onPinch?: (pinch: NormalizedPinch) => void;
  private readonly onPan?: (pan: NormalizedPan) => void;

  private readonly abortController = new AbortController();
  private readonly activeTouchPointerIds = new Set<number>();

  private physicalCtrlPressed = false;
  private physicalMetaPressed = false;

  // WebKit GestureEvent dual-dispatch state
  private webkitGestureActive = false;
  private lastWebKitScale = 1;
  private lastWebKitRotation = 0;

  // Lethargy-style smoothed momentum-tail detector state
  private readonly recentMagnitudes: number[] = [];
  private lastWheelTime = 0;
  private lastPrimarySign = 0;
  private discreteLocked = false;
  private discreteAccumPx = 0;
  private sawNativeMomentum = false;

  private static readonly MAX_SAMPLES = 8;
  private static readonly REACCEL_RATIO = 1.18;
  private static readonly MAX_SMOOTH_PINCH_DELTA = 50;

  constructor(element: HTMLElement, options: TrackpadNormalizerOptions = {}) {
    this.element = element;
    this.pixelsPerLine = options.pixelsPerLine ?? 40;
    this.discreteZoomStep = options.discreteZoomStep ?? 1.12;
    this.momentumIdleMs = options.momentumIdleMs ?? 140;
    this.discreteSnapThresholdPx = options.discreteSnapThresholdPx ?? 24;
    this.preventBrowserZoom = options.preventBrowserZoom ?? true;
    this.preventNativeScroll = options.preventNativeScroll ?? false;
    this.preventHorizontalHistorySwipe = options.preventHorizontalHistorySwipe ?? false;
    this.onPinch = options.onPinch;
    this.onPan = options.onPan;

    this.attach();
  }

  public destroy(): void {
    this.abortController.abort();
    this.activeTouchPointerIds.clear();
  }

  private attach(): void {
    const { signal } = this.abortController;

    // Physical modifier tracking on window (capture) — never trusts wheel.ctrlKey alone.
    window.addEventListener('keydown', this.handleKeyChange, { capture: true, signal });
    window.addEventListener('keyup', this.handleKeyChange, { capture: true, signal });
    window.addEventListener('blur', this.resetModifiers, { signal });
    document.addEventListener('visibilitychange', this.handleVisibilityChange, { signal });

    // Re-sync modifiers on pointermove & track active touch contacts to ignore iOS direct-touch GestureEvents.
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true, signal });
    this.element.addEventListener('pointerdown', this.handlePointerDown, { passive: true, signal });
    window.addEventListener('pointerup', this.handlePointerEnd, { passive: true, signal });
    window.addEventListener('pointercancel', this.handlePointerEnd, { passive: true, signal });

    // MUST pass { passive: false } — Chrome 73+, Firefox 84+, Safari 14.1+ default root wheel to passive.
    this.element.addEventListener('wheel', this.handleWheel as EventListener, {
      passive: false,
      signal,
    });

    // Feature-detect Safari GestureEvent properly ('GestureEvent' in window, NOT 'ongesturestart'!).
    if (typeof window !== 'undefined' && 'GestureEvent' in window) {
      this.element.addEventListener('gesturestart', this.handleGestureStart as EventListener, {
        passive: false,
        signal,
      });
      this.element.addEventListener('gesturechange', this.handleGestureChange as EventListener, {
        passive: false,
        signal,
      });
      this.element.addEventListener('gestureend', this.handleGestureEnd as EventListener, {
        passive: false,
        signal,
      });
    }
  }

  private readonly handleKeyChange = (event: KeyboardEvent): void => {
    this.physicalCtrlPressed = event.ctrlKey;
    this.physicalMetaPressed = event.metaKey;
  };

  private readonly resetModifiers = (): void => {
    this.physicalCtrlPressed = false;
    this.physicalMetaPressed = false;
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.resetModifiers();
      this.activeTouchPointerIds.clear();
      this.webkitGestureActive = false;
    }
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    // Synthetic ctrlKey is injected ONLY on WheelEvent, never PointerEvent — safe to re-sync.
    this.physicalCtrlPressed = event.ctrlKey;
    this.physicalMetaPressed = event.metaKey;
  };

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') {
      this.activeTouchPointerIds.add(event.pointerId);
    }
  };

  private readonly handlePointerEnd = (event: PointerEvent): void => {
    this.activeTouchPointerIds.delete(event.pointerId);
  };

  private readonly handleGestureStart = (event: WebKitGestureEvent): void => {
    // Ignore direct multi-touch gestures (let PointerEvent recognizer handle those).
    if (this.activeTouchPointerIds.size > 0) {
      return;
    }
    if (this.preventBrowserZoom && event.cancelable) {
      event.preventDefault(); // Also suppresses Safari 15+ paired wheel+ctrlKey event!
    }
    this.webkitGestureActive = true;
    this.lastWebKitScale = event.scale > 0 && Number.isFinite(event.scale) ? event.scale : 1;
    this.lastWebKitRotation = Number.isFinite(event.rotation) ? event.rotation : 0;
  };

  private readonly handleGestureChange = (event: WebKitGestureEvent): void => {
    if (!this.webkitGestureActive || this.activeTouchPointerIds.size > 0) {
      return;
    }
    if (this.preventBrowserZoom && event.cancelable) {
      event.preventDefault();
    }
    const nextScale = event.scale;
    if (!Number.isFinite(nextScale) || nextScale <= 0 || this.lastWebKitScale <= 0) {
      return;
    }
    const scaleFactor = nextScale / this.lastWebKitScale;
    const nextRotation = Number.isFinite(event.rotation) ? event.rotation : this.lastWebKitRotation;
    const rotationDeltaDeg = nextRotation - this.lastWebKitRotation;
    this.lastWebKitScale = nextScale;
    this.lastWebKitRotation = nextRotation;

    this.onPinch?.({
      scaleFactor,
      rotationDeltaDeg,
      clientX: event.clientX,
      clientY: event.clientY,
      source: 'webkit-gesture',
      originalEvent: event,
    });
  };

  private readonly handleGestureEnd = (event: WebKitGestureEvent): void => {
    if (!this.webkitGestureActive) {
      return;
    }
    if (this.preventBrowserZoom && event.cancelable) {
      event.preventDefault();
    }
    this.webkitGestureActive = false;
    this.lastWebKitScale = 1;
    this.lastWebKitRotation = 0;
  };

  private readonly handleWheel = (event: WheelEventL4): void => {
    // CRITICAL (Gecko WheelEvent.cpp:94-147): read deltaMode BEFORE deltaX / deltaY!
    const deltaMode = event.deltaMode;
    const rawDx = event.deltaX;
    const rawDy = event.deltaY;

    if (!Number.isFinite(rawDx) || !Number.isFinite(rawDy)) {
      return;
    }

    const modeMultiplier =
      deltaMode === WheelEvent.DOM_DELTA_LINE
        ? this.pixelsPerLine
        : deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? this.element.clientHeight || window.innerHeight || 800
          : 1;

    const deltaX = rawDx * modeMultiplier;
    const deltaY = rawDy * modeMultiplier;

    // 1. Pinch or Ctrl+wheel branch (also catches iPadOS Magic Keyboard physical Ctrl via tracker).
    const isZoomIntent = event.ctrlKey || this.physicalCtrlPressed;
    if (isZoomIntent) {
      if (this.webkitGestureActive) {
        // Deduplicate against Safari 15+ GestureEvent if preventDefault() didn't suppress wheel.
        if (this.preventBrowserZoom && event.cancelable) {
          event.preventDefault();
        }
        return;
      }

      if (this.preventBrowserZoom && event.cancelable) {
        event.preventDefault();
      }

      // Guard zero-delta events (e.g., Chromium kPhaseEnded or macOS smartMagnify synthetic wheel).
      if (deltaY === 0) {
        return;
      }

      const looksDiscrete =
        this.physicalCtrlPressed ||
        deltaMode !== WheelEvent.DOM_DELTA_PIXEL ||
        (Math.abs(rawDy) >= TrackpadNormalizer.MAX_SMOOTH_PINCH_DELTA &&
          (Math.abs(rawDy) % 100 === 0 || Math.abs(rawDy) % 120 === 0));

      const scaleFactor = looksDiscrete
        ? deltaY < 0
          ? this.discreteZoomStep
          : 1 / this.discreteZoomStep
        : Math.exp(
            -Math.max(
              -TrackpadNormalizer.MAX_SMOOTH_PINCH_DELTA,
              Math.min(TrackpadNormalizer.MAX_SMOOTH_PINCH_DELTA, deltaY),
            ) / 100,
          );

      if (Number.isFinite(scaleFactor) && scaleFactor > 0) {
        this.onPinch?.({
          scaleFactor,
          rotationDeltaDeg: 0,
          clientX: event.clientX,
          clientY: event.clientY,
          source: looksDiscrete ? 'ctrl-wheel' : 'trackpad-pinch',
          originalEvent: event,
        });
      }
      return;
    }

    // Also optionally suppress Cmd+wheel zoom on macOS Firefox/Chrome when preventBrowserZoom is set.
    if (this.physicalMetaPressed && this.preventBrowserZoom && event.cancelable) {
      event.preventDefault();
    }

    // 2. Two-finger pan / scroll branch.
    if (this.preventNativeScroll && event.cancelable) {
      event.preventDefault();
    } else if (
      this.preventHorizontalHistorySwipe &&
      event.cancelable &&
      Math.abs(deltaX) > Math.abs(deltaY) &&
      this.isAtHorizontalEdge(deltaX)
    ) {
      event.preventDefault();
    }

    const { isMomentum, isDiscreteGestureTrigger } = this.classifyMomentum(
      event,
      deltaX,
      deltaY,
    );

    this.onPan?.({
      deltaX,
      deltaY,
      isMomentum,
      isDiscreteGestureTrigger,
      clientX: event.clientX,
      clientY: event.clientY,
      originalEvent: event,
    });
  };

  private isAtHorizontalEdge(deltaX: number): boolean {
    const el = this.element;
    if (deltaX < 0) {
      return el.scrollLeft <= 0;
    }
    return el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
  }

  private classifyMomentum(
    event: WheelEventL4,
    deltaX: number,
    deltaY: number,
  ): { isMomentum: boolean; isDiscreteGestureTrigger: boolean } {
    const now = event.timeStamp || performance.now();
    const dt = now - this.lastWheelTime;
    this.lastWheelTime = now;

    const primaryDelta = Math.abs(deltaY) >= Math.abs(deltaX) ? deltaY : deltaX;
    const magnitude = Math.abs(primaryDelta);
    const sign = Math.sign(primaryDelta);

    // Reset sequence on idle gap or direction reversal.
    if (dt > this.momentumIdleMs || (sign !== 0 && this.lastPrimarySign !== 0 && sign !== this.lastPrimarySign)) {
      this.recentMagnitudes.length = 0;
      this.discreteLocked = false;
      this.discreteAccumPx = 0;
    }
    if (sign !== 0) {
      this.lastPrimarySign = sign;
    }

    // Native fast path: W3C Pointer Events L4 WheelEvent.momentum (Chrome 151+).
    if (typeof event.momentum === 'boolean') {
      if (event.momentum) {
        this.sawNativeMomentum = true;
        return { isMomentum: true, isDiscreteGestureTrigger: false };
      }
      // Note: only trust momentum === false completely once we've observed momentum === true
      // on this platform (guards Linux Chromium builds where momentum_phase stays kPhaseNone).
      if (this.sawNativeMomentum && !this.discreteLocked) {
        this.discreteAccumPx += magnitude;
        if (this.discreteAccumPx >= this.discreteSnapThresholdPx) {
          this.discreteLocked = true;
          return { isMomentum: false, isDiscreteGestureTrigger: true };
        }
        return { isMomentum: false, isDiscreteGestureTrigger: false };
      }
    }

    // Smoothed Lethargy-style decay / re-acceleration heuristic fallback.
    if (magnitude > 0) {
      this.recentMagnitudes.push(magnitude);
      if (this.recentMagnitudes.length > TrackpadNormalizer.MAX_SAMPLES) {
        this.recentMagnitudes.shift();
      }
    }

    let isMomentum = false;
    if (this.recentMagnitudes.length >= 6) {
      const half = Math.floor(this.recentMagnitudes.length / 2);
      const olderAvg = average(this.recentMagnitudes.slice(0, half));
      const recentAvg = average(this.recentMagnitudes.slice(half));

      if (recentAvg > olderAvg * TrackpadNormalizer.REACCEL_RATIO) {
        // Positive acceleration spike -> fingers re-engaged and pushed again!
        this.discreteLocked = false;
        this.discreteAccumPx = 0;
        isMomentum = false;
      } else if (recentAvg <= olderAvg * 0.92 && this.discreteLocked) {
        isMomentum = true;
      }
    }

    if (isMomentum || this.discreteLocked) {
      return { isMomentum, isDiscreteGestureTrigger: false };
    }

    this.discreteAccumPx += magnitude;
    if (this.discreteAccumPx >= this.discreteSnapThresholdPx) {
      this.discreteLocked = true;
      return { isMomentum: false, isDiscreteGestureTrigger: true };
    }

    return { isMomentum: false, isDiscreteGestureTrigger: false };
  }
}

function average(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
  }
  return sum / values.length;
}
```

### How to Test Trackpad Events Accurately

#### 1. W3C WebDriver `wheel` Action Source ([W3C WebDriver L2](https://www.w3.org/TR/webdriver2/))

WebDriver exposes a dedicated `"type": "wheel"` input source (used by Selenium, WebdriverIO, and WPT `testdriver.js`):

```json
{
  "actions": [
    {
      "type": "wheel",
      "id": "trackpad",
      "actions": [
        { "type": "scroll", "x": 300, "y": 200, "deltaX": 0, "deltaY": 120, "duration": 100, "origin": "viewport" }
      ]
    }
  ]
}
```
- **Caveat:** Dispatches `WheelEvent` (`deltaMode: 0`), **not** native OS trackpad phases or momentum coasting, and cannot inject Safari `GestureEvent` or `wheel + ctrlKey` without combining a concurrent `"key"` action pressing `Control` (which *does* fire `keydown(Control)`, triggering physical-Ctrl detection!).

#### 2. Chrome DevTools Protocol (CDP — [`Input.pdl`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/public/devtools_protocol/domains/Input.pdl))

1. **`Input.dispatchMouseEvent` with `type: "mouseWheel"`** (`Input.pdl:165-182`):
   - `modifiers` bitmask: `Alt=1`, `Ctrl=2`, `Meta/Command=4`, `Shift=8`.
   - Passing `modifiers: 2` (`Ctrl`) + small `deltaY` **without** sending a preceding `Input.dispatchKeyEvent(Control)` accurately simulates Chromium's synthetic trackpad pinch `wheel + ctrlKey` without setting `physicalCtrlPressed`!
2. **`Input.synthesizePinchGesture`** (`Input.pdl:272-285`, experimental):
   - Parameters: `x`, `y`, `scaleFactor` (`> 1.0` zooms in, `< 1.0` zooms out), optional `relativeSpeed` (default `800` px/s), and **`gestureSourceType: "mouse"`** (`Input.pdl:35-39` enum: `default | touch | mouse`)!
   - With `gestureSourceType: "mouse"`, Chromium routes through the real browser `TouchpadPinchEventQueue` (emitting `kPhaseBegan` / `kPhaseChanged` / `kPhaseEnded` + `first_event_prevented_` cancelability latching + `-100 * ln(scale)`!).

#### 3. Playwright Recipes

```ts
// Basic pixel wheel scroll (dispatches Input.dispatchMouseEvent type='mouseWheel' in Chromium):
await page.mouse.move(300, 200);
await page.mouse.wheel(0, 12); // small continuous-like delta

// True Chromium TouchpadPinchEventQueue exercise via CDP:
const cdp = await page.context().newCDPSession(page);
await cdp.send('Input.synthesizePinchGesture', {
  x: 300,
  y: 200,
  scaleFactor: 1.5,
  relativeSpeed: 400,
  gestureSourceType: 'mouse',
});

// Simulated synthetic trackpad pinch WITHOUT physical Ctrl keydown:
for (const dy of [-4.88, -5.12, -3.95, 0]) {
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: 300,
    y: 200,
    deltaX: 0,
    deltaY: dy,
    modifiers: 2, // Ctrl bit set, NO keydown fired!
  });
}
```

#### 4. Automated Test Coverage vs. Real-Hardware Requirements

| Behavior | Unit / Synthetic `new WheelEvent()` | Playwright `mouse.wheel()` / WebDriver `wheel` | CDP `synthesizePinchGesture('mouse')` | WebKitTestRunner `eventSender` *(Ch. 25)* | Real Hardware Required? |
| --- | :---: | :---: | :---: | :---: | :---: |
| `deltaMode` / `deltaX` / `deltaY` normalization | Yes | Yes | Yes (pinch) | Yes | No |
| `WheelEvent({ momentum: true })` constructor | Yes *(Chrome 151+)* | No | No | No | **Yes** (real OS `momentum_phase`) |
| Decaying momentum tail & carousel double-flip | Synthetic sequence only | Synthetic timed loop | No | No | **Yes** (validate real friction curve!) |
| Passive root `wheel` listener intervention | **No** *(untrusted events skip intervention)* | Yes | Yes | Yes | No |
| `TouchpadPinchEventQueue` cancelability latching | No | No | **Yes** *(Chromium)* | **Yes** *(WebKit macOS)* | Recommended |
| Safari 15+ dual `GestureEvent` + `wheel+ctrlKey` | No | No | No | **Yes** (`scaleGesture*`) | **Yes** (MacBook / Magic Trackpad) |
| Safari `overscroll-behavior-x` history swipe (Bug 240183) | No | No | No | Partial | **Yes** (macOS Safari) |
| Windows PTP `DirectManipulation` int truncation & `scale==0` | No | No | No | No | **Yes** (Windows 10/11 PTP laptop) |
| Resting-fingers silent cancel (`MayBegin` / Wayland `hold`) | No | No | No | No | **Yes** (macOS / Linux Wayland) |
| Android 14+ `CLASSIFICATION_TWO_FINGER_SWIPE` & `PINCH` | No | No | No | No | **Yes** (Android 14+ tablet + touchpad) |
| iPadOS 14.5+ `wheel` empty-modifiers & cursor morph | No | No | No | No | **Yes** (iPad + Magic Keyboard) |
| macOS Accessibility 3-finger drag ~200–400 ms `pointerup` delay | No | No | No | No | **Yes** (macOS Trackpad + a11y toggle) |

---

## 26.8 Summary of Non-Obvious Source-Verified Findings

1. **`WheelEvent.momentum` is already standardized AND shipped in Chrome 151:** Merged into W3C Pointer Events Level 4 §12 via [PR #643](https://github.com/w3c/pointerevents/pull/643) (2026-05-21) and [PR #645](https://github.com/w3c/pointerevents/pull/645) (2026-06-16), closing a 10.5-year issue (`#587`). Enabled as `status: "stable"` in Chromium (`runtime_enabled_features.json5:8711-8715`, `crbug.com/40704952`, commit `8770e4eb90`), though some Linux paths leave `momentum_phase == kPhaseNone`. Absent from Firefox and Safari IDLs as of Dec 2026.
2. **Gecko `DeltaModeCheckingState` mutates `deltaMode` based on property access order** (`dom/events/WheelEvent.cpp:94-147`): reading `e.deltaY` before `e.deltaMode` converts `DOM_DELTA_LINE` to CSS pixels and causes subsequent `e.deltaMode` reads to return `0` (`DOM_DELTA_PIXEL`).
3. **Gecko pinch `deltaY` uses two completely different formulas across OSes** (`widget/InputData.cpp:720-767`): `-100 * M` on macOS (scale-invariant), vs. **additive** `-100 * (currentScale - lastScale)` on Windows PTP and Linux Wayland (doubling `deltaY` at `2×` zoom within a single gesture!).
4. **Gecko `widget/cocoa/nsChildView.mm` no longer exists:** Merged into [`widget/cocoa/nsCocoaWindow.mm`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/widget/cocoa/nsCocoaWindow.mm) on 2025-04-29 ([Mozilla Bug 1919165](https://bugzilla.mozilla.org/show_bug.cgi?id=1919165), `4cb23bb4af`).
5. **Gecko `DOMMouseScroll` and `MozMousePixelScroll` have NOT been removed:** Still registered in `EventNameList.inc:374-377` and dispatched after `wheel` in `EventStateManager.cpp:3397-3431` (though deprecated and defaulted to passive on root targets).
6. **Three active MDN `browser-compat-data` discrepancies verified against live WebKit source:**
   - `Element.wheel_event` marks `safari_ios: false`, yet **iPadOS 14.5+ dispatches `wheel`** ([WebKit Bug 210071](https://bugs.webkit.org/show_bug.cgi?id=210071), `WKWebViewIOS.mm:2365-2440`).
   - `EventTarget.addEventListener` `options_passive_parameter_default_true_wheel` marks `safari: false`, yet **WebKit defaulted root `wheel` listeners to passive in Safari 14.1** (macOS 11.3 / iOS 14.5, `RuntimeApplicationChecksCocoa.mm:163-171` — *not* Safari 11.1, which was touch-only!).
   - `Element.gesture*_event` marks `safari: false` on macOS desktop despite shipping since Safari 9.1 (cross-ref Section 25).
7. **iPadOS `WebIOSEventFactory::createWebWheelEvent` hardcodes empty modifiers** (`WebIOSEventFactory.mm:254`), `momentumPhase: None` (`line 263`), `directionInvertedFromDevice: false` (`line 261`), and `hasPreciseScrollingDeltas: true` (`line 264`).
8. **Android 14+ uncaptured external touchpads emit `SOURCE_MOUSE + TOOL_TYPE_FINGER`, NOT `SOURCE_TOUCHPAD`** (`MotionEventUtils.java:143-157`). Chrome Android converts `CLASSIFICATION_TWO_FINGER_SWIPE` to `wheel` (`EventForwarder.java:672-731`), **but does NOT intercept `CLASSIFICATION_PINCH`** (so Android 14+ trackpad pinch delivers fake 2-finger touch events instead of `wheel + ctrlKey`!).
9. **WebKit moved `WheelEventDeltaFilter` to `Source/WebCore/page/`** (not `platform/`), and `WheelEventDeltaFilterMac.mm:84-92` explicitly bypasses `_NSScrollingPredominantAxisFilter` for direct touchscreen input (`MouseEventInputSource::Touch`).
10. **macOS Safari discrete mouse wheels satisfy `wheelDeltaY === -3 * deltaY` just like trackpads** (`WebEventFactory.mm:229-239`), breaking the famous "Chrome `-3×` trick" — and Firefox 90+ also uses `kTrustedDeltaToWheelDelta = 3.0` (`WheelEvent.h:51`).

---

**Navigation:** [← Ch. 18: WebKit Proprietary GestureEvent & Force Touch Events](18_webkit_proprietary_gesture_and_force.md) | [Master Index](../README.md) | [Ch. 20: Open-Source UI Toolkits, RTOS & Game Engines Source Audit →](../part_6_toolkits_and_domains/20_cross_platform_ui_toolkits_source.md)
