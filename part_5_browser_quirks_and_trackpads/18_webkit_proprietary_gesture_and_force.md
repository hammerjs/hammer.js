<!-- Part 5 · Browser Quirks & Trackpads | Chapter 18 | Internal Section Prefix: §25 -->
> **Part 5 · Browser Quirks & Trackpads · Chapter 18** *(Internal section prefix: `§25`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 25: WebKit Proprietary Gesture, Trackpad & Force Events Deep Dive

> **Source Verification Basis**
> All WebKit line citations and excerpts are pinned to [`WebKit/WebKit@61a42e4075d6e98346cd096c82cdba41861a1d32`](https://github.com/WebKit/WebKit/commit/61a42e4075d6e98346cd096c82cdba41861a1d32) (2026-12-06). Gecko citations are pinned to [`mozilla-firefox/firefox@3b9fb2f9da7aca14f092375a815b3194d58f7607`](https://github.com/mozilla-firefox/firefox/commit/3b9fb2f9da7aca14f092375a815b3194d58f7607) (2026-12-05). Chromium comparison citations are pinned to [`chromium/chromium@8399e4538c0cb8d99c27d8d2fbc5d0b3fd3886e6`](https://github.com/chromium/chromium/commit/8399e4538c0cb8d99c27d8d2fbc5d0b3fd3886e6).
>
> **Open-Source vs. Closed-Source Boundary:** Several WebKit gesture and iOS touch files live outside public `WebKit/WebKit` inside Apple's internal `<WebKitAdditions/...>` headers and SDK-injected IDLs (gated behind `USE(APPLE_INTERNAL_SDK)`). Every such boundary is explicitly documented below; **no closed-source code or IDL lines are fabricated**.

---

## 25.1 Historical Origins, Standards Status & Feature-Detection Traps

### Timeline & Motivation

| Year / Milestone | Platform / Browser | Event / API Introduced | Notes |
| --- | --- | --- | --- |
| **Jul 2008** (iPhone OS 2.0) | Mobile Safari (iOS) | `GestureEvent` (`gesturestart`, `gesturechange`, `gestureend`), `TouchEvent` (incl. `scale`, `rotation`) | High-level two-finger pinch/rotate wrapper shipped alongside `TouchEvent` |
| **Oct 2012** (IE10) | Internet Explorer 10 | `MSGesture` / `MSGestureEvent` **and** `mousewheel`/`wheel` + `ctrlKey: true` for trackpad pinch | First browser to surface multi-touch trackpad pinch via synthetic Ctrl+wheel |
| **May 2014** (Chrome 35) | Chromium / Blink | Synthetic `wheel` with `ctrlKey: true` | Adopted IE10 convention instead of WebKit `GestureEvent` (`deltaY = -100 * ln(scale)`) |
| **Sep 2015** (OS X 10.11 / Safari 9, iOS 9) | Safari (macOS & iOS) | `MouseEvent.webkitForce`, `webkitmouseforce*`, `touchforcechange` | Force Touch trackpad on macOS; 3D Touch on iPhone 6s (later Apple Pencil in iOS 10) |
| **Mar 2016** (OS X 10.11.4 / Safari 9.1) | Desktop Safari (macOS) | `GestureEvent` on macOS trackpads ([WebKit blog](https://webkit.org/blog/6008/new-web-features-in-safari/)) | Exposed `NSEventTypeMagnify` and `NSEventTypeRotate` via `ENABLE(MAC_GESTURE_EVENTS)` |
| **Sep 2016** (iOS 10) | Mobile Safari & `WKWebView` | `user-scalable=no` ignored in Safari; `WKWebViewConfiguration.ignoresViewportScaleLimits` added; Apple Pencil `touchforcechange` | Made `gesturestart` / `touchstart` `preventDefault()` & `touch-action` critical on iOS |
| **Aug 2017** (Firefox 55) | Gecko / Firefox | Synthetic `wheel` with `ctrlKey: true` ([Mozilla Bug 1052253](https://bugzilla.mozilla.org/show_bug.cgi?id=1052253)) | Converged with Chromium; kept `Moz*Gesture*` internal `[ChromeOnly]` |
| **Sep 2021** (Safari 15) | Desktop Safari (macOS) | Synthetic `wheel` with `ctrlKey: true` paired with `GestureEvent` ([WebKit Bug 225788](https://bugs.webkit.org/show_bug.cgi?id=225788), [`237933@main`](https://github.com/WebKit/WebKit/commit/91245aadddde)) | Dispatched *after* `gesture*` if `gesture*` is not `defaultPrevented` |
| **Jan 2024** | WebKit | Removed `ENABLE_MOUSE_FORCE_EVENTS` compile guard ([WebKit Bug 268079](https://bugs.webkit.org/show_bug.cgi?id=268079), [`273603@main`](https://github.com/WebKit/WebKit/commit/5256dc75bf2e7720c233fded2a89fd99eab96825)) | Force Touch IDL attributes are now unconditionally compiled in WebKit |
| **Mar 2024** (Safari 17.4) | Safari (macOS & iOS) | Fixed `gesture*` and derived `wheel` coordinates inside `<iframe>` ([WebKit Bug 266523](https://bugs.webkit.org/show_bug.cgi?id=266523), [`272176@main`](https://github.com/WebKit/WebKit/commit/c8a66bff2703)) | Adopted subframe event-handler coordinate forwarding inside `WebKitAdditions` |
| **Sep–Dec 2026** | WebKit `main` | Site Isolation remote-iframe gesture redispatch ([`13d5142b78`](https://github.com/WebKit/WebKit/commit/13d5142b78)), Google Maps ctrl-wheel scaling quirk ([`31ee0a5b5d1f`](https://github.com/WebKit/WebKit/commit/31ee0a5b5d1f)), Swift `WKAppKitGestureController` for macOS touch ([`92bbbf9bbc5d`](https://github.com/WebKit/WebKit/commit/92bbbf9bbc5d)) | Active engineering continues on top of `WebGestureEvent` |

### Why Chromium and Gecko Never Shipped `GestureEvent`

Neither Blink nor Gecko ever implemented `GestureEvent`:

1. **No open specification or open-source reference:** Apple kept `GestureEvent.idl`, `GestureEvent.cpp`, and both gesture dispatchers (`EventHandlerIOSTouch.cpp` and `EventHandlerMacGesture.cpp`) inside closed-source `WebKitAdditions` (historically tied to early multi-touch IP sensitivities). Even non-Apple WebKit ports (GTK, WPE, Windows) build without `GestureEvent`.
2. **Low-level primitives preferred on touchscreens:** W3C Touch Events and later Pointer Events gave web applications individual contact coordinates (`touches` / `pointerId`), allowing libraries to compute arbitrary N-finger pinch, rotate, and translation math without locking the platform into a fixed 2-finger recognizer.
3. **Existing web compatibility for desktop trackpad pinch:** Mapping trackpad pinch to synthetic `wheel` events with `ctrlKey: true` (pioneered by Windows/IE10 trackpad drivers and adopted in Chrome 35 and Firefox 55) automatically worked with existing mapping and canvas sites (e.g., Google Maps) that already handled `Ctrl + scroll wheel` zooming. Even Chromium's own source admits this is a pragmatic compromise ([`components/input/touchpad_pinch_event_queue.cc:48-50`](https://github.com/chromium/chromium/blob/8399e4538c0cb8d99c27d8d2fbc5d0b3fd3886e6/components/input/touchpad_pinch_event_queue.cc#L48-L50)): *"Ideally we'd someday get a platform 'pinch' event and send that instead."*
4. **Stalled/declined W3C proposals:**
   - [`w3c/uievents#31`](https://github.com/w3c/uievents/issues/31) (*"[Proposal] Add 'Zoom' event"*, opened Oct 2015) remains open with no consensus specification.
   - [`w3c/pointerevents#206`](https://github.com/w3c/pointerevents/issues/206) (*"Extend pointer events to support raw trackpad data"*, opened May 2017) was **closed on 2023-02-01** after the Pointer Events Working Group concluded raw trackpad gestures did not fit Pointer Events' abstraction level.

### Feature-Detection Traps (Critical Source-Verified Distinction!)

A widespread myth is that `'ongesturestart' in window` mirrors `'GestureEvent' in window` on all Safari platforms. **WebKit's own IDL files prove otherwise:**

- In [`Source/WebCore/page/DOMWindow.idl:112-115`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/DOMWindow.idl#L112-L115):
  ```webidl
  // Non-standard: iOS extension - https://developer.apple.com/reference/webkitjs/gestureevent
  [NotEnumerable, Conditional=IOS_GESTURE_EVENTS] attribute EventHandler ongesturechange;
  [NotEnumerable, Conditional=IOS_GESTURE_EVENTS] attribute EventHandler ongestureend;
  [NotEnumerable, Conditional=IOS_GESTURE_EVENTS] attribute EventHandler ongesturestart;
  ```
- In [`Source/WebCore/dom/Element.idl:84-86`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/Element.idl#L84-L86):
  ```webidl
  [NotEnumerable, Conditional=IOS_GESTURE_EVENTS] attribute EventHandler ongesturechange;
  [NotEnumerable, Conditional=IOS_GESTURE_EVENTS] attribute EventHandler ongestureend;
  [NotEnumerable, Conditional=IOS_GESTURE_EVENTS] attribute EventHandler ongesturestart;
  ```
- They are **absent** from [`Source/WebCore/dom/GlobalEventHandlers.idl`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/GlobalEventHandlers.idl#L110-L122) and `Document.idl`.
- **Hidden quirk:** Inline HTML content attributes (`<div ongesturestart="...">`) *are* mapped unconditionally inside [`Source/WebCore/html/HTMLElement.cpp:323-348`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/html/HTMLElement.cpp#L323-L348) via a legacy fallback table (`&ongesturechangeAttr`, `&ongestureendAttr`, `&ongesturestartAttr` declared in [`HTMLAttributeNames.in:272-274`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/html/HTMLAttributeNames.in#L272-L274)), complete with `// FIXME: Remove these special cases. These are not in IDL with [EventHandler] but were historically in this map.`

| Expression | iOS / iPadOS Safari (`IOS_GESTURE_EVENTS`) | macOS Safari (`MAC_GESTURE_EVENTS`) | Chrome / Edge / Firefox |
| --- | :---: | :---: | :---: |
| `'GestureEvent' in window` | **`true`** | **`true`** | `false` |
| `'ongesturestart' in window` | **`true`** | **`false`** *(trap!)* | `false` |
| `'ongesturestart' in document.documentElement` | **`true`** | **`false`** *(trap!)* | `false` |
| `'ongesturestart' in document` | **`false`** *(trap!)* | **`false`** *(trap!)* | `false` |
| `Object.keys(window).includes('ongesturestart')` | **`false`** (`[NotEnumerable]`) | **`false`** | `false` |
| `el.addEventListener('gesturestart', fn)` fires? | **Yes** (2+ touches) | **Yes** (trackpad pinch/rotate) | No |
| `<div ongesturestart="...">` parsed as handler? | **Yes** | **Yes** (`HTMLElement.cpp:332`) | No |

> **Note on MDN Browser Compatibility Data:** As of late 2026, MDN's `api/Element.json` (`mdn/browser-compat-data`) marks `Element.gesturestart_event` / `gesturechange_event` / `gestureend_event` as `safari: false` on desktop while marking `api/GestureEvent.json` as `safari: "9"`. WebKit's own source (`WebViewImpl.mm:5810-5864`) and layout test ([`wheel-from-gesture.html`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/fast/events/gesture/wheel-from-gesture.html)) confirm `gesturestart`/`gesturechange`/`gestureend` **do** fire on macOS Safari (shipped in Safari 9.1, March 2016).

#### How to Safely Distinguish Touch vs. macOS Trackpad

Never use `'GestureEvent' in window` to infer "is a touchscreen" (breaks on macOS Safari) and never use `userAgent` sniffing alone (iPadOS reports a `Macintosh` desktop UA since iPadOS 13, and WebKit's `HAVE(APPKIT_GESTURES_SUPPORT)` introduces direct touch support on macOS). Instead:

1. **Detect `GestureEvent` support** with `const hasWebKitGesture = 'GestureEvent' in window;` (never `'ongesturestart' in window`, which misses macOS Safari).
2. **Track active touch pointers dynamically per gesture:** Maintain a `Set<number>` of active `pointerType === 'touch'` pointer IDs (from `pointerdown` / `pointerup` / `pointercancel`). When `gesturestart` arrives:
   - If `activeTouchPointers.size >= 2` (or `activeTouchCount >= 1` because on iOS `gesturestart` fires *before* finger 2's `touchstart`!), the gesture originates from direct multi-touch on the screen — let the `PointerEvent` (or `TouchEvent`) recognizer drive transform math, and use `gesturestart`/`gesturechange` **only** if you need extra native zoom suppression.
   - If `activeTouchPointers.size === 0` (and no touch contact is active), the gesture is a **macOS trackpad** (or indirect trackpad on iPadOS) pinch/rotate gesture!
3. If you also need a static hint for UI affordances only: `'TouchEvent' in window && navigator.maxTouchPoints > 0` indicates touch hardware capability, whereas `'GestureEvent' in window && !('ontouchstart' in window)` matches classic non-touch macOS Safari.

---

## 25.2 `GestureEvent` Interface, IDL, Passive Defaults & Build Guards

### Public `WebKit/WebKit` vs. Private `<WebKitAdditions/...>` Boundary

[`Source/WebCore/DerivedSources.make:1941-1947`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/DerivedSources.make#L1941-L1947) and lines [`2755-2763`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/DerivedSources.make#L2755-L2763) explicitly explain how Apple overlays proprietary IDL and C++ files at build time:

```makefile
ADDITIONAL_BINDING_IDLS = \
    DocumentTouch.idl \
    GestureEvent.idl \
    Touch.idl \
    TouchEvent.idl \
    TouchList.idl \
#
# * Files such as GestureEvent.idl can be provided by some facility external to
#   the WebKit repository. The file can be made available by appearing in
#   BUILT_PRODUCTS_DIR or SDKROOT. If found in either of those locations, the
#   file will be used, otherwise, there will be no GestureEvent facility.
#
# * Files such as TouchEvent.idl can also be found in BUILT_PRODUCTS_DIR or
#   SDKROOT. However, there is also a version of the file in WebCore/dom. If
#   the file can't be found in either of the first two locations, the version
#   in WebCore/dom will be used.
```

The exact inclusion seams in public `WebKit/WebKit` are:

| Component | Public Wrapper File & Line | Closed-Source `<WebKitAdditions/...>` File |
| --- | --- | --- |
| `GestureEvent` IDL | `DerivedSources.make:1943` (injected from `BUILT_PRODUCTS_DIR`/`SDKROOT`) | `GestureEvent.idl` *(not in public repo)* |
| `GestureEvent` C++ (macOS) | [`Source/WebCore/dom/mac/GestureEvents.cpp:28-32`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/mac/GestureEvents.cpp#L28-L32) | `<WebKitAdditions/GestureEvent.cpp>` |
| `GestureEvent` + iOS Touch C++ | [`Source/WebCore/dom/ios/TouchEvents.cpp:28-37`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/ios/TouchEvents.cpp#L28-L37) | `<WebKitAdditions/GestureEvent.cpp>`, `TouchEventIOS.cpp`, `TouchIOS.cpp`, `TouchListIOS.cpp`, `DocumentIOS.cpp`, `DocumentTouchIOS.cpp` |
| `TouchEvent` header (iOS) | [`Source/WebCore/dom/TouchEvent.h:29-30`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/TouchEvent.h#L29-L30) | `<WebKitAdditions/TouchEventIOS.h>` |
| `Touch` header (iOS) | [`Source/WebCore/dom/Touch.h:28-33`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/Touch.h#L28-L33) | `<WebKitAdditions/TouchIOS.h>` |
| iOS touch/gesture dispatch | [`Source/WebCore/page/ios/EventHandlerIOS.mm:77`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/ios/EventHandlerIOS.mm#L77) | `<WebKitAdditions/EventHandlerIOSTouch.cpp>` |
| macOS gesture dispatch & `wheel` call site | [`Source/WebCore/page/mac/EventHandlerMac.mm:90-91`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/mac/EventHandlerMac.mm#L90-L91) | `<WebKitAdditions/EventHandlerMacGesture.cpp>` |
| `PlatformGestureEvent` (macOS) | Included at `EventHandler.cpp:182` & `PlatformWheelEvent.cpp:33` | `PlatformGestureEventMac.h` *(injected from SDK/additions)* |

Everything **around** those seams — UIProcess gesture capture (`WebViewImpl.mm`, `WKTouchEventsGestureRecognizer.mm`, `WKAppKitGestureController+Transform.swift`), IPC serialization (`WebGestureEvent.h`, `WebTouchEvent.h`, `NativeWebGestureEventMac.mm`, `NativeWebTouchEventIOS.mm`), event queuing (`WebPageProxy.cpp`, `EventDispatcher.cpp`), event conversion (`WebEventConversion.cpp`), `PlatformWheelEvent::createFromGesture`, `EventNames.json`, passive defaults (`EventTarget.cpp`, `Quirks.cpp`), `EventRegion` tracking (`RenderStyleConstants.h`, `StyleAdjuster.cpp`, `EventRegion.cpp`), `WKTouchActionGestureRecognizer.mm`, and all WebKit LayoutTests — is completely **public**.

### Build-Time Feature Guards

From [`Source/WTF/wtf/PlatformEnableCocoa.h:480-521, 956-965`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WTF/wtf/PlatformEnableCocoa.h#L480-L521) and [`Source/WTF/wtf/PlatformEnable.h:315-355, 596-600, 708-709, 1087-1088`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WTF/wtf/PlatformEnable.h#L315-L355):

```cpp
// PlatformEnableCocoa.h
#if !defined(ENABLE_IOS_GESTURE_EVENTS) && PLATFORM(IOS_FAMILY) && USE(APPLE_INTERNAL_SDK)
#define ENABLE_IOS_GESTURE_EVENTS 1
#endif
#if !defined(ENABLE_IOS_TOUCH_EVENTS) && PLATFORM(IOS_FAMILY) && USE(APPLE_INTERNAL_SDK)
#define ENABLE_IOS_TOUCH_EVENTS 1
#endif
#if !defined(ENABLE_MAC_GESTURE_EVENTS) && PLATFORM(MAC) && USE(APPLE_INTERNAL_SDK)
#define ENABLE_MAC_GESTURE_EVENTS 1
#endif
#if !defined(ENABLE_TOUCH_EVENTS) && PLATFORM(IOS_FAMILY) && USE(APPLE_INTERNAL_SDK)
#define ENABLE_TOUCH_EVENTS 1
#endif
#if !defined(ENABLE_TOUCH_EVENT_REGIONS) && PLATFORM(IOS_FAMILY)
#define ENABLE_TOUCH_EVENT_REGIONS 1
#endif
#if !defined(ENABLE_TOUCH_ACTION_REGIONS) && (PLATFORM(IOS_FAMILY) || HAVE(APPKIT_GESTURES_SUPPORT))
#define ENABLE_TOUCH_ACTION_REGIONS 1
#endif
```

Every `ENABLE_*_GESTURE_EVENTS` flag defaults to `0` in `PlatformEnable.h` and is turned on **only** when building with `USE(APPLE_INTERNAL_SDK)`. Open-source local builds of WebKit without Apple's internal SDK have no `GestureEvent` bindings.

### `GestureEvent` Runtime Surface (Verified via LayoutTests, `UIEvent.idl` & Apple Docs)

Because `GestureEvent.idl` is closed-source, below is the **verified runtime surface** attested by [`LayoutTests/fast/events/touch/gesture-event-basic.html`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/fast/events/touch/gesture-event-basic.html#L33-L70), [`LayoutTests/platform/ios/fast/events/touch/gesture-event-basic-expected.txt`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/platform/ios/fast/events/touch/gesture-event-basic-expected.txt), [`LayoutTests/fast/events/gesture/wheel-from-gesture.html`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/fast/events/gesture/wheel-from-gesture.html#L32), [`LayoutTests/fast/events/gesture/resources/gesture-iframe.html`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/fast/events/gesture/resources/gesture-iframe.html#L20-L28), [`Source/WebCore/dom/UIEvent.idl:24-37`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/UIEvent.idl#L24-L37), and [Apple's `GestureEvent` reference](https://developer.apple.com/documentation/webkitjs/gestureevent):

- **Prototype chain:** `GestureEvent` → `UIEvent` → `Event` → `Object`.
- **Constructor:** **None exposed.** Calling `new GestureEvent('gesturestart')` throws `TypeError: Illegal constructor`. Programmatic creation uses the legacy DOM Level 2 pattern verified in `gesture-event-basic.html:34-39`:
  ```js
  const event = document.createEvent("GestureEvent");
  event.initGestureEvent(
    type,       // DOMString ("gesturestart" | "gesturechange" | "gestureend")
    canBubble,  // boolean
    cancelable, // boolean
    view,       // WindowProxy?
    detail,     // long
    screenX,    // long / double
    screenY,    // long / double
    clientX,    // long / double
    clientY,    // long / double
    ctrlKey,    // boolean
    altKey,     // boolean
    shiftKey,   // boolean
    metaKey,    // boolean
    target,     // EventTarget?
    scale,      // float (initial 1.0)
    rotation    // float (initial 0.0, degrees, clockwise positive)
  );
  ```
- **Properties:**

| Property | Type | Initial / Meaning | Notes / Sign Convention |
| --- | --- | --- | --- |
| `scale` | `float` (readonly) | `1.0` on `gesturestart` | Cumulative distance multiplier since `gesturestart` (`< 1.0` pinch in / zoom out; `> 1.0` spread / zoom in) |
| `rotation` | `float` (readonly) | `0.0` on `gesturestart` | Cumulative degrees since `gesturestart`. **Clockwise positive (`+`), counterclockwise negative (`−`).** *Opposite sign from AppKit `NSEvent.rotation`!* |
| `clientX`, `clientY` | `number` (readonly) | Viewport-relative origin | Historical quirk: ancient `gesture-event-basic.html` asserted these were `undefined`; modern iOS baseline (`platform/ios/fast/events/touch/gesture-event-basic-expected.txt`) outputs `FAIL ... Was 4 / 5`, proving exposure! |
| `screenX`, `screenY` | `number` (readonly) | Screen-relative origin | Exposed (same historical test note: `FAIL ... Was 2 / 3`). Note `WebEventConversion.cpp:571-572` sets `m_globalPosition = webEvent.position()` during IPC conversion. |
| `pageX`, `pageY` | `double` (readonly) | Document-relative origin | Inherited from WebKit's [`UIEvent.idl:34-35`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/UIEvent.idl#L34-L35); verified live in `wheel-from-gesture.html:32`. |
| `altKey`, `ctrlKey`, `metaKey`, `shiftKey` | `boolean` (readonly) | Modifier key state | Added in Safari 9 / iOS 9 per MDN BCD. **On macOS trackpad gestures, always `false`!** See quirk in `NativeWebGestureEventMac.mm:99` below. |
| `target` | `EventTarget?` (readonly) | Target element | Inherited from `Event` (also passed as arg 14 to `initGestureEvent`). |
| `view`, `detail`, `layerX`, `layerY`, `which` | inherited | From `UIEvent` | Standard/legacy `UIEvent` members. |

- **Rotation Sign Proof (WebKit DOM vs. AppKit):**
  - On **iOS** ([`WKTouchEventsGestureRecognizer.mm:420-433`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm#L420-L433)), in UIKit/DOM screen coordinates ($+x$ right, $+y$ down):
    $$\theta = \operatorname{atan2}(\Delta x, \Delta y) \cdot \frac{180}{\pi}, \qquad \text{rotation} = \theta_0 - \theta$$
    With finger 1 at $(0, 0)$ and finger 2 starting at $(1, 0)$ ($\Delta x=1, \Delta y=0 \Rightarrow \theta_0 = +90^\circ$), rotating **clockwise** by $30^\circ$ moves finger 2 to $(\cos 30^\circ, \sin 30^\circ) \approx (0.866, 0.5) \Rightarrow \theta = +60^\circ$, giving $\text{rotation} = 90^\circ - 60^\circ = \mathbf{+30^\circ}$ (**clockwise positive**).
  - On **AppKit (macOS)**, [Apple's *Handling Trackpad Events* guide](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/EventOverview/HandlingTouchEvents/HandlingTouchEvents.html) specifies that `NSEvent.rotation` is in **degrees, counterclockwise positive**. [`NativeWebGestureEventMac.mm:74`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/mac/NativeWebGestureEventMac.mm#L74) forwards `static_cast<float>(event.rotation)` unmodified into `WebGestureEvent::gestureRotation`, and [`WKAppKitGestureController+Transform.swift:152`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/mac/AppKitGestures/WKAppKitGestureController+Transform.swift#L152) likewise forwards `NSRotationGestureRecognizer.rotationInDegrees` deltas (also counterclockwise positive); sign inversion and accumulation into DOM `GestureEvent.rotation` (clockwise positive) occur inside closed-source `<WebKitAdditions/EventHandlerMacGesture.cpp>`.
- **Bubbles, Cancelable, Composed:** Real browser-dispatched `gesturestart`, `gesturechange`, and `gestureend` events **bubble** (`bubbles: true`) and are **cancelable** (`cancelable: true`) — as relied on by `window`-level listeners in `gesture-iframe.html` and `event.preventDefault()` in `wheel-from-gesture.html:38`. *(The exact `CanBubble` / `IsCancelable` / `IsComposed` constructor arguments are inside `<WebKitAdditions/GestureEvent.cpp>`.)*

### Passive Listener Defaults (Source-Verified!)

Contrary to common blog posts claiming `gesturestart`/`gesturechange` default to passive on `window`/`document` like `touchstart`/`touchmove`, **WebKit makes `gesture*` listeners NON-PASSIVE by default on ALL targets, including `window`, `document`, `<html>`, and `<body>`!**

1. [`Source/WebCore/dom/EventTarget.cpp:107-111`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/EventTarget.cpp#L107-L111):
   ```cpp
   auto passive = options.passive;

   auto typeInfo = eventNames().typeInfoForEvent(eventType);
   if (!passive.has_value() && Quirks::shouldMakeEventListenerPassive(*this, typeInfo))
       passive = true;
   ```
2. [`Source/WebCore/page/Quirks.cpp:505-541`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/Quirks.cpp#L505-L541) only returns `true` for two categories when the target is `LocalDOMWindow`, `Document`, `documentElement`, or `body`:
   - `EventCategory::TouchScrollBlocking` (when `passiveTouchListenersAsDefaultOnDocument` setting is on)
   - `EventCategory::Wheel` (when `passiveWheelListenersAsDefaultOnDocument` setting is on)
   - Everything else hits `return false;` at line 540.
3. [`Source/WebCore/dom/EventNames.json:118-123, 272-276, 339`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/EventNames.json#L118-L123):
   ```json
   "gesturechange":    { "categories": ["Gesture"] },
   "gestureend":       { "categories": ["Gesture"] },
   "gesturestart":     { "categories": ["Gesture"] },
   "touchforcechange": { "categories": ["TouchRelated", "ExtendedTouchRelated"], "defaultEventHandler": true },
   "touchmove":        { "categories": ["TouchScrollBlocking", "TouchRelated", "ExtendedTouchRelated"], "defaultEventHandler": true },
   "touchstart":       { "categories": ["TouchScrollBlocking", "TouchRelated", "ExtendedTouchRelated", "EventTimingEligible"], "defaultEventHandler": true },
   "wheel":            { "categories": ["Wheel"], "defaultEventHandler": true }
   ```
   Neither `gesture*` (`["Gesture"]`) nor `touchforcechange` (`["TouchRelated", "ExtendedTouchRelated"]`) nor `webkitmouseforce*` (`{ }`, lines 324–327) belongs to `TouchScrollBlocking` or `Wheel`. **Best practice:** Still pass `{ passive: false }` explicitly when calling `preventDefault()` (defending against future browser changes), and **always** pass `{ passive: true }` for observational listeners to avoid forcing synchronous main-thread touch hit-testing!

### `EventRegion` Hit-Test Tracking & Hidden Scroll-Latency Penalty

WebKit tracks both passive and non-passive gesture listeners in compositor-layer `EventRegion` bitmasks on iOS (`ENABLE(TOUCH_EVENT_REGIONS)`):

- **Bitflags** in [`Source/WebCore/rendering/style/RenderStyleConstants.h:994-1033`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/style/RenderStyleConstants.h#L994-L1033):
  - `TouchForceChange = 1LLU << 10`, `NonPassiveTouchForceChange = 1LLU << 11`
  - `GestureChange = 1LLU << 32`, `NonPassiveGestureChange = 1LLU << 33`
  - `GestureEnd = 1LLU << 34`, `NonPassiveGestureEnd = 1LLU << 35`
  - `GestureStart = 1LLU << 36`, `NonPassiveGestureStart = 1LLU << 37`
- **Mapping** in [`Source/WebCore/style/StyleAdjuster.cpp:278-299`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/style/StyleAdjuster.cpp#L278-L299) and [`Source/WebCore/rendering/EventRegion.cpp:819-906`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/EventRegion.cpp#L819-L906) (which includes `GestureStart`/`GestureChange`/`GestureEnd` and `NonPassiveGesture*` inside `touchEventNonPassiveTypes` and maps them to `EventTrackingRegionsEventType::Gesturestart`/`Gesturechange`/`Gestureend`).
- **The hidden performance trap** in [`Source/WebKit/UIProcess/WebPageProxy.cpp:5892-5908`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/WebPageProxy.cpp#L5892-L5908):
  ```cpp
  update(tracking.touchForceChangedTracking, Type::Touchforcechange);
  ...
  update(tracking.touchEndTracking,   Type::Gestureend);
  update(tracking.touchMoveTracking,  Type::Gesturechange);
  update(tracking.touchStartTracking, Type::Gesturestart);
  ```
  Registering a **single non-passive `gesturestart` listener** on `window` or `document` (the default if you omit `{ passive: true }`!) elevates `tracking.touchStartTracking` to `TrackingType::Synchronous` for **every single-finger touch start** across the entire viewport, delaying native scrolling until WebContent responds via IPC (`WebPageProxy.cpp:6081-6122`)! Even worse, a non-passive `touchforcechange` listener merges into `globalTrackingType` unconditionally across **all** touch phases ([`WebPageProxy.cpp:5932`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/WebPageProxy.cpp#L5932)). Always scope non-passive `gesture*` listeners to the specific interactive element, never globally on `window`/`document`.

---

## 25.3 iOS / iPadOS `GestureEvent` Synthesis & Lifecycle

### UIProcess Touch-to-Gesture Math (`WKTouchEventsGestureRecognizer`)

On iOS and iPadOS, `GestureEvent` is **not** transported over a separate `WebGestureEvent` IPC message (that class is `#if ENABLE(MAC_GESTURE_EVENTS)` only). Instead, [`WKTouchEventsGestureRecognizer`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm#L291-L439) computes `scale`, `rotation`, and `inJavaScriptGesture` directly inside `-_recordTouches:ofType:forEvent:` and packs them onto every `WebTouchEvent` ([`NativeWebTouchEventIOS.mm:141-156`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/ios/NativeWebTouchEventIOS.mm#L141-L156), [`WebTouchEvent.h:142-145`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/WebTouchEvent.h#L142-L145), [`WebEventConversion.cpp:535-538`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/WebEventConversion.cpp#L535-L538)):

```objc
// Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm:382-436
if ((touchPoint.phase == UITouchPhaseEnded) || (touchPoint.phase == UITouchPhaseCancelled)) {
    releasedTouchCentroidInWindowCoordinates.x += locationInWindow.x;
    releasedTouchCentroidInWindowCoordinates.y += locationInWindow.y;
    releasedTouchCentroidInRootViewCoordinates.x += locationInRootView.x;
    releasedTouchCentroidInRootViewCoordinates.y += locationInRootView.y;
    continue;
}
touchesDownCount++;
// ... accumulate centroid ...
if (touchesDownCount == 1)
    firstTouch = locationInRootView;
else if (touchesDownCount == 2)
    secondTouch = locationInRootView;
// ...
_lastTouchEvent.scale = 0;
_lastTouchEvent.rotation = 0;
if (touchesDownCount > 1) {
    auto horizontalDistance = secondTouch.x - firstTouch.x;
    auto verticalDistance = secondTouch.y - firstTouch.y;

    auto currentDistance = sqrtf(horizontalDistance * horizontalDistance + verticalDistance * verticalDistance);
    if (isnan(_originalGestureDistance))
        _originalGestureDistance = currentDistance;

    _lastTouchEvent.scale = currentDistance / _originalGestureDistance;

    float currentRotation = atan2f(horizontalDistance, verticalDistance) * 180.0 * std::numbers::inv_pi;
    if (isnan(_originalGestureAngle))
        _originalGestureAngle = currentRotation;

    _lastTouchEvent.rotation = _originalGestureAngle - currentRotation;
    _lastTouchEvent.inJavaScriptGesture = true;
}
```

#### Four Subtle Source-Verified Quirks in `WKTouchEventsGestureRecognizer`

1. **Unordered `NSSet` sampling on 2+ / 3+ fingers (lines 322, 397–400):** `touches` is an `NSSet<UITouch *>` returned by `[event touchesForGestureRecognizer:self]`. `firstTouch` and `secondTouch` are simply the first two non-ended/non-cancelled touches visited by unordered set iteration. If a **3rd finger** touches down (or the set rehashes), a different pair of contacts can be chosen; if fingers 1 and 2 visit in reverse order, `atan2f` flips by **±180°**!
2. **UIProcess baseline only resets when *all* touches leave (lines 116–117):** `_originalGestureDistance = NAN` and `_originalGestureAngle = NAN` are cleared in `-_resetGestureRecognizer`, **not** when `touchesDownCount` drops from 2 → 1 while finger 1 stays down. *(Note: WebCore's `EventHandler` also maintains separate `m_gestureInitialDiameter`, `m_gestureInitialRotation`, `m_gestureLastDiameter`, and `m_gestureLastRotation` fields at [`EventHandler.h:827-834`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/EventHandler.h#L827-L834) for use inside closed-source `<WebKitAdditions/EventHandlerIOSTouch.cpp>`.)*
3. **Zero `scale` when `touchesDownCount <= 1` (line 414):** The raw `WKTouchEvent.scale` sent over IPC is `0` (not `1.0`) when fewer than 2 touches are down (`inJavaScriptGesture = false`). The DOM-visible initial `1.0` normalization happens in `<WebKitAdditions/TouchEventIOS.cpp>` / `EventHandlerIOSTouch.cpp`.
4. **Simultaneous multi-phase coalescing (lines 464–498):** `lastExpectedWKEventTypeForTouches` takes `std::max(lastPhase, touch.phase)` (skipping `Stationary`). If one finger moves and another lifts in the same UIKit frame, WebKit skips the `Change` callback and sends only the `End` packet containing both updated touches (`rdar://8398098`).

### Event Interleaving Order (iOS Multi-Touch)

According to [Apple's `GestureEvent` documentation](https://developer.apple.com/documentation/webkitjs/gestureevent) (the exact dispatch loop resides in closed-source `<WebKitAdditions/EventHandlerIOSTouch.cpp>`), a standard two-finger touch gesture interleaves `GestureEvent`, `TouchEvent`, and `PointerEvent` as follows:

```
1. Finger 1 touches down  ──► pointerdown(id1) ─► touchstart(1)
2. Finger 2 touches down  ──► gesturestart (scale=1.0, rotation=0.0)
                              ─► pointerdown(id2) ─► touchstart(2)
3. Fingers 1 & 2 move     ──► gesturechange (scale, rotation)
                              ─► pointermove(id1/id2) ─► touchmove
4. Finger 3 touches down  ──► pointerdown(id3) ─► touchstart(3)
                              (gesture stays active; no second gesturestart while count >= 2;
                               scale/rotation updated from two active touches — see NSSet quirk!)
5. Finger 3 lifts         ──► pointerup(id3) ─► touchend(3)
                              (2 touches remain; gesture stays active)
6. Finger 2 lifts         ──► gestureend (final scale, rotation)
   (count drops 2 → 1)        ─► pointerup(id2) ─► touchend(2)
7. Finger 1 lifts         ──► pointerup(id1) ─► touchend(1)
```

*(Note: Pointer Events precede their corresponding `touch*` events inside WebCore's iOS touch handling; because `EventHandlerIOSTouch.cpp` is closed-source, verify exact `gesturestart` vs. `pointerdown(id2)` relative ordering on your target iOS version if code depends on sub-frame ordering between them.)*

**What happens on `touchcancel` / `pointercancel` (e.g. native pinch-zoom takes over, Control Center swiped, system alert)?**
- When native pinch-zoom takes over (e.g. on `touch-action: pinch-zoom`), [`LayoutTests/pointerevents/ios/touch-action-pointercancel-pinch-zoom-expected.txt`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/pointerevents/ios/touch-action-pointercancel-pinch-zoom-expected.txt) verifies WebKit fires `pointercancel` for every active touch (alongside `touchcancel`).
- In [`WebPageProxy.cpp:5945-5946`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/WebPageProxy.cpp#L5945-L5946), `WebPlatformTouchPoint::State::Cancelled` is always `TrackingType::Asynchronous` (cannot block native gestures). If the recognizer terminates abnormally (e.g. without `End`), [`WKTouchEventsGestureRecognizer.mm:137-138`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm#L137-L138) calls `_touchEventsGestureRecognizerReset` → `page->resetPointerCapture()`.
- **Exact `gestureend`-on-cancel branching lives inside `<WebKitAdditions/EventHandlerIOSTouch.cpp>`**, and historically iOS has dropped `gestureend` during system interruptions / app backgrounding / native recognizer takeover. **Defensive rule:** Always reset gesture session state on `touchcancel`, `pointercancel`, `visibilitychange`, and `pagehide`/`blur` — never leave state locked waiting solely for `gestureend`.

### Target Selection, Shadow DOM & `<iframe>` Coordinate Fix (Safari 17.4)

- [`EventHandler.h:287, 834`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/EventHandler.h#L287) exposes the signature `bool dispatchGestureEvent(const PlatformTouchEvent&, const AtomString&, const EventTargetSet&, float, float)` and stores `EventTargetSet m_gestureTargets` (cleared in [`EventHandler.cpp:487`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/EventHandler.cpp#L487)). Notice it takes a **set of targets** (`EventTargetSet`) rather than a single node: on iOS, when finger 1 and finger 2 land on different elements, WebCore tracks originating targets in `m_gestureTargets` *(exact target-union / common-ancestor / Shadow DOM retargeting logic resides inside closed-source `EventHandlerIOSTouch.cpp`; `EventTarget` standard dispatch retargets composed events across Shadow DOM boundaries)*.
- Moving a node with `gesturestart`/`gestureend` listeners between an `<iframe>`'s document and the parent document before tearing down the `<iframe>` is regression-tested by [`LayoutTests/fast/events/touch/ios/gesture-node-move-between-documents.html`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/fast/events/touch/ios/gesture-node-move-between-documents.html).
- **Safari 17.4 `<iframe>` coordinate fix ([WebKit Bug 266523](https://bugs.webkit.org/show_bug.cgi?id=266523), [`272176@main`](https://github.com/WebKit/WebKit/commit/c8a66bff2703), Mar 2024):** Before Safari 17.4, `gesture*` events (and derived `wheel` events) dispatched inside a same-origin `<iframe>` carried **parent-frame coordinates** instead of coordinates relative to the child `<iframe>`'s origin. Apple fixed this inside `WebKitAdditions` by forwarding the event to the subframe's `EventHandler` (converting coordinate spaces), verified by [`LayoutTests/fast/events/gesture/wheel-gesture-event-coordinates-in-iframe.html`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/fast/events/gesture/wheel-gesture-event-coordinates-in-iframe.html). On Safari < 17.4, `clientX`/`clientY` inside an offset `<iframe>` are shifted by the frame's offset!
- **Cross-origin `<iframe>` Site Isolation (Sep 2026, [`13d5142b78`](https://github.com/WebKit/WebKit/commit/13d5142b78)):** [`WebPageProxy::gestureEventHandlingCompleted`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/WebPageProxy.cpp#L16403-L16410) rewrites `event->setPosition(roundedIntPoint(remoteUserInputEventData->transformedPoint))` and re-dispatches to the remote frame's process, while `NativeWebGestureEvent::positionInRootView()` ([`NativeWebGestureEvent.h:62-64`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/NativeWebGestureEvent.h#L62-L64)) preserves the original root-view coordinates for the native zoom fallback.

### `touch-action`, `preventDefault()`, `user-scalable=no` & `WKWebView`

1. **CSS `touch-action` (preferred — runs in UIProcess without waiting for JS):**
   [`Source/WebKit/UIProcess/ios/WKTouchActionGestureRecognizer.mm:90-125`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchActionGestureRecognizer.mm#L90-L125) checks every active touch matched to `UIScrollView.pinchGestureRecognizer` (identified at [`WKContentViewInteraction.mm:1868-1882`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L1868-L1882)):
   ```objc
   // Pinch-to-zoom is only allowed if "pinch-zoom" or "manipulation" is specified.
   if (mayPinchToZoom && !iterator->value.containsAny({ WebCore::TouchAction::PinchZoom, WebCore::TouchAction::Manipulation }))
       return YES;
   // Double-tap-to-zoom is disallowed if "none" or "manipulation" is specified.
   if (mayDoubleTapToZoom && !WebCore::touchActionAllowsDoubleTapToZoom(iterator->value))
       return YES;
   ```
   *(Note: `TouchAction::Auto` is skipped at `WKContentViewInteraction.mm:1787` so it allows everything.)*

   | CSS `touch-action` on either finger's target | Native 1-finger pan | Native pinch-zoom | Native double-tap zoom |
   | --- | :---: | :---: | :---: |
   | `auto` (default) | Allowed | Allowed | Allowed |
   | `manipulation` | Allowed | Allowed | **Blocked** |
   | `pinch-zoom` | **Blocked** | Allowed | **Blocked** |
   | `pan-x` / `pan-y` / `pan-x pan-y` | Allowed (axis) | **Blocked** | **Blocked** |
   | `none` | **Blocked** | **Blocked** | **Blocked** |

2. **`preventDefault()` on `touchstart` vs. `gesturestart` vs. `gesturechange`:**
   Because iOS packs gesture data onto `WebTouchEvent`, a single round-trip IPC (`WebPageProxy::sendPreventableTouchEvent`, [`WebPageProxy.cpp:6007-6049`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/WebPageProxy.cpp#L6007-L6049)) returns one combined `bool handled` flag. Calling `preventDefault()` on a **non-passive** `touchstart` (finger 2), `touchmove` (first move), `gesturestart`, or `gesturechange` (before deferral finishes) returns `handled = true`, which invokes:
   - `WKContentViewInteraction._touchEvent:preventsNativeGestures:YES` ([`WKContentViewInteraction.mm:1921-1929`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L1921-L1929)) → sets `_touchEventGestureRecognizer.defaultPrevented = YES` and flips `_touchEventsCanPreventNativeGestures = NO`.
   - `_doneDeferringTouchStart:YES` / `_doneDeferringTouchMove:YES` ([`WKContentViewInteraction.mm:1983-1995`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L1983-L1995)) → ends `WKDeferringGestureRecognizer` deferral and cancels competing UIKit recognizers including `pinchGestureRecognizer`.
   - **Important:** Calling `preventDefault()` on `gesturestart` is much more reliable than waiting for `gesturechange` because once `UIScrollView.pinchGestureRecognizer` transitions to `Began`, subsequent touch moves can no longer retroactively cancel native pinch-zoom (note `touchstart` with `passive: true` allows pinch-zoom, verified in [`pinch-zoom-with-passive-touch-event-listeners.html`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/fast/events/touch/ios/pinch-zoom-with-passive-touch-event-listeners.html)).
3. **`user-scalable=no` (iOS 10+) and `WKWebView.ignoresViewportScaleLimits`:**
   - [`Source/WebCore/page/ViewportConfiguration.cpp:400-408`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/ViewportConfiguration.cpp#L400-L408):
     ```cpp
     bool ViewportConfiguration::allowsUserScaling() const
     {
         return m_forceAlwaysUserScalable || allowsUserScalingIgnoringAlwaysScalable();
     }
     ```
   - Since **iOS 10**, Mobile Safari sets `m_forceAlwaysUserScalable = true` (`ignoresViewportScaleLimits = YES`) for accessibility, ignoring `<meta name="viewport" content="user-scalable=no">` and `maximum-scale=1`.
   - In embedded apps, [`WKWebViewConfiguration.ignoresViewportScaleLimits`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/API/Cocoa/WKWebViewConfiguration.h#L199-L203) (`WK_API_AVAILABLE(ios(10.0))`) **defaults to `NO`** (so `WKWebView` respects `user-scalable=no` unless the host app explicitly opts in to `YES`, mapped via `WebPageProxy.cpp:17607`).
   - Even when `ignoresViewportScaleLimits = YES` (as in Mobile Safari), both `touch-action: none` (on the canvas element) and `preventDefault()` on non-passive `gesturestart` / `touchstart` **do** suppress native viewport pinch-zoom on the targeted interactive surface. Never disable pinch-zoom globally across readable document text (WCAG 2.2 SC 1.4.4).

### Proprietary `TouchEvent.scale` and `TouchEvent.rotation`

- The **open-source fallback** [`Source/WebCore/dom/TouchEvent.idl:28-44`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/TouchEvent.idl#L28-L44) (originally from Android, 2008) defines **only** the standard properties (`touches`, `targetTouches`, `changedTouches`, `ctrlKey`, `shiftKey`, `altKey`, `metaKey`) — **no `scale` and no `rotation`**.
- On iOS/iPadOS Safari builds (`USE(APPLE_INTERNAL_SDK)`), `DerivedSources.make:1945, 2760-2763` substitutes Apple's closed-source `TouchEvent.idl` (backed by `<WebKitAdditions/TouchEventIOS.h>` included at `TouchEvent.h:30`), which adds proprietary readonly **`TouchEvent.scale`** (default `1.0`) and **`TouchEvent.rotation`** (default `0.0`, degrees, clockwise positive) — populated from the exact same `WebTouchEvent` `gestureScale` / `gestureRotation` fields shown above. Neither Blink nor Gecko exposes `TouchEvent.scale` or `TouchEvent.rotation` (both are `undefined` outside iOS WebKit).
- Similarly, the open-source fallback [`Source/WebCore/dom/Touch.idl:41-44`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/Touch.idl#L41-L44) lists prefixed `webkitRadiusX`, `webkitRadiusY`, `webkitRotationAngle`, and `webkitForce`, whereas iOS Safari's overlaid `TouchIOS` IDL exposes unprefixed `force`, `radiusX`, `radiusY`, `rotationAngle` (currently hardcoded to `0` at [`NativeWebTouchEventIOS.mm:115-116`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/ios/NativeWebTouchEventIOS.mm#L115-L116), `FIXME (259068)`), `touchType` (`"direct"` | `"stylus"`), `altitudeAngle`, and `azimuthAngle` (verified in [`pencil-data-change-gives-touchforcechange-expected.txt`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/fast/events/touch/ios/pencil-data-change-gives-touchforcechange-expected.txt)).

---

## 25.4 macOS Safari Trackpad `GestureEvent` + `wheel` (`ctrlKey: true`) Duality

### End-to-End Dispatch Pipeline (UIProcess ↔ WebContent Process)

```mermaid
flowchart TD
    A["AppKit NSEvent: NSEventTypeMagnify / NSEventTypeRotate"] --> B["WebViewImpl::magnifyWithEvent / rotateWithEvent (WebViewImpl.mm:5810-5864)"]
    B --> C{"Magnify AND hasActiveMagnificationGesture()?"}
    C -- "Yes (latched!)" --> Z["ViewGestureController::handleMagnificationGesture (bypasses WebContent!)"]
    C -- "No" --> D["NativeWebGestureEvent::create (NativeWebGestureEventMac.mm:62-112) — modifiers = {}"]
    D --> E["WebPageProxy::handleGestureEvent (WebPageProxy.cpp:5976-5993) — coalesces GestureChange"]
    E --> F["IPC EventDispatcher::GestureEvent (EventDispatcher.cpp:211-214) — hops to main thread"]
    F --> G["WebPage::gestureEvent -> EventHandler::handleGestureEvent (WebKitAdditions/EventHandlerMacGesture.cpp)"]
    G --> H["1. Dispatch DOM gesturestart / gesturechange / gestureend"]
    H --> I{"defaultPrevented()?"}
    I -- "Yes" --> J["Skip wheel dispatch — reply handled = true"]
    I -- "No (Magnify only)" --> K["2. PlatformWheelEvent::createFromGesture (PlatformWheelEvent.cpp:40-85) — ctrlKey=true, deltaY=-100*mag"]
    K --> L["Dispatch DOM wheel (ctrlKey: true)"]
    L --> M["Reply handled = wheel.defaultPrevented"]
    J --> N["WebPageProxy::gestureEventHandlingCompleted (WebPageProxy.cpp:16401-16422)"]
    M --> N
    N --> O{"remoteUserInputEventData?"}
    O -- "Yes (cross-origin iframe)" --> E
    O -- "No, !handled" --> P["WebViewImpl::gestureEventWasNotHandledByWebCore (WebViewImpl.mm:5869-5888)"]
    P --> Z
```

#### Key Source Facts in the macOS Pipeline

1. **AppKit `magnifyWithEvent:` and `rotateWithEvent:` ([`WebViewImpl.mm:5810-5864`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/mac/WebViewImpl.mm#L5810-L5864)):**
   - Even when `m_allowsMagnification` is `false` (e.g. `WKWebView.allowsMagnification == NO`), WebKit **still** forwards `NativeWebGestureEvent` to the web page before calling `_web_superMagnifyWithEvent:`.
   - **Native Zoom Latching Trap (lines 5828–5831):**
     ```objc
     if (gestureController->hasActiveMagnificationGesture()) {
         gestureController->handleMagnificationGesture(magnification, phase, [m_view.get() convertPoint:event.locationInWindow fromView:nil]);
         return;
     }
     ```
     Once an unhandled magnification event initiates a native zoom gesture in `ViewGestureController`, **all subsequent `magnifyWithEvent:` updates short-circuit in UIProcess and are never sent to the DOM!** Calling `preventDefault()` partway through a pinch cannot stop an already-started native page zoom — you **must** call `preventDefault()` on `gesturestart` (or its paired initial `wheel` event).
   - **No rotation fallback:** `gestureEventWasNotHandledByWebCoreFromViewOnly` ([`WebViewImpl.mm:5892-5898`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/mac/WebViewImpl.mm#L5892-L5898)) immediately returns if `event.type != NSEventTypeMagnify`. Unhandled magnification enters [`ViewGestureController::handleMagnificationGesture`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/mac/ViewGestureControllerMac.mm#L128-L176) with elastic rubber-banding bounds `[0.75 * minMagnification, 1.333 * maxMagnification]` (lines 162–163). In Safari.app, pinching inward past minimum scale can also trigger macOS Safari's Tab Overview exit animation if not prevented.
2. **Phase mapping & dropped modifier flags ([`NativeWebGestureEventMac.mm:41-55, 97-106`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/mac/NativeWebGestureEventMac.mm#L41-L55)):**
   - `WebEventPhase::Began` → `GestureStart`
   - `WebEventPhase::Changed` → `GestureChange`
   - `WebEventPhase::Ended` **and** `WebEventPhase::Cancelled` → `GestureEnd` (so unlike iOS touch interruptions, AppKit trackpad cancellation maps cleanly to `gestureend`!)
   - **Modifier-flag drop bug (line 99):**
     ```cpp
     NativeWebGestureEvent::NativeWebGestureEvent(WebEventType type, const Init& init, NSView *view, NSEvent *event)
         : WebGestureEvent {
             WebEventData { type, { }, init.timestamp },
     ```
     `WebEventData`'s second field is `OptionSet<WebEventModifier> modifiers` ([`WebEvent.h:60`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/WebEvent.h#L60)). Passing `{ }` discards `NSEvent.modifierFlags` (`Shift`, `Option`, `Command`, `Control`) on macOS trackpad gestures — even though `PlatformWheelEvent::createFromGesture` later attempts to read `shiftKey`, `altKey`, and `metaKey` from it!
3. **Serialized queue with redundant `GestureChange` coalescing ([`WebPageProxy.cpp:5984-5992`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/WebPageProxy.cpp#L5984-L5992)):**
   - Only one `NativeWebGestureEvent` is in flight to WebContent at a time (serialized in `303122@main`; referenced by commit [`05ec6ecdd8fb`](https://github.com/WebKit/WebKit/commit/05ec6ecdd8fb) / Bug 306241). If WebContent lags, queued redundant `GestureChange` events are dropped via `removeOldRedundantEvent` and counted in `droppedGestureEventCount`.
   - [`EventDispatcher::gestureEvent`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/WebProcess/WebPage/EventDispatcher.cpp#L211-L214) always dispatches to `RunLoop::mainSingleton()` (never handled on the scrolling thread).
4. **New in 2025–2026 (`HAVE(APPKIT_GESTURES_SUPPORT)` — macOS Touch):**
   [`Source/WebKit/UIProcess/mac/AppKitGestures/WKAppKitGestureController+Transform.swift:43-59, 144-184, 224-230`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/mac/AppKitGestures/WKAppKitGestureController+Transform.swift#L43-L59) bridges `NSMagnificationGestureRecognizer` and `NSRotationGestureRecognizer` into the same `NativeWebGestureEvent` pipeline with `inputSource: .Touch`. Because those AppKit recognizers report cumulative values, it converts magnification to relative multiplicative deltas `(1 + magnification) / (1 + lastCumulativeMagnification) - 1` (line 47), converts rotation to additive deltas `rotation - lastCumulativeRotation` (line 56), manually computes the live multi-touch centroid (`rdar://185815023`, lines 193–221), and checks CSS `touch-action` (`allowsPinchZoom`, line 229).

### Safari 15+ Synthetic `wheel` (`ctrlKey: true`) Synthesis ([WebKit Bug 225788](https://bugs.webkit.org/show_bug.cgi?id=225788))

Landed in [`237933@main` (`91245aadddde`)](https://github.com/WebKit/WebKit/commit/91245aadddde), [`Source/WebCore/platform/PlatformWheelEvent.cpp:40-85`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/PlatformWheelEvent.cpp#L40-L85) constructs the synthetic `wheel` event:

```cpp
PlatformWheelEvent PlatformWheelEvent::createFromGesture(
    const PlatformGestureEvent& platformGestureEvent,
    double deltaY,
    std::optional<double> wheelTicksYOverride)
{
    double deltaX = 0;
    double wheelTicksX = 0;
    double wheelTicksY = wheelTicksYOverride.value_or(
        deltaY / static_cast<float>(Scrollbar::pixelsPerLineStep()));
    bool shiftKey = platformGestureEvent.modifiers().contains(PlatformEvent::Modifier::ShiftKey);
    bool ctrlKey = true; // Unconditionally forced true!
    bool altKey = platformGestureEvent.modifiers().contains(PlatformEvent::Modifier::AltKey);
    bool metaKey = platformGestureEvent.modifiers().contains(PlatformEvent::Modifier::MetaKey);
    PlatformWheelEvent platformWheelEvent(
        platformGestureEvent.pos(), platformGestureEvent.globalPosition(),
        deltaX, deltaY, wheelTicksX, wheelTicksY,
        PlatformWheelEventGranularity::ScrollByPixelWheelEvent,
        shiftKey, ctrlKey, altKey, metaKey);

    platformWheelEvent.m_timestamp = platformGestureEvent.timestamp();
    platformWheelEvent.m_hasPreciseScrollingDeltas = true;
    platformWheelEvent.m_inputSource = platformGestureEvent.inputSource();
    // Phase maps: GestureStart -> Began, GestureChange -> Changed, GestureEnd -> Ended
#if PLATFORM(COCOA)
    platformWheelEvent.m_ioHIDEventTimestamp = platformWheelEvent.m_timestamp;
    platformWheelEvent.m_rawPlatformDelta = platformWheelEvent.m_rawPlatformDelta; // self-assignment bug!
    platformWheelEvent.m_unacceleratedScrollingDeltaY = deltaY;
#endif
    return platformWheelEvent;
}
```

Then [`Source/WebCore/dom/WheelEvent.cpp:40, 93-95`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/WheelEvent.cpp#L93-L95) constructs the DOM `WheelEvent` with:
- `m_deltaX(-event.deltaX())` → `0`
- `m_deltaY(-event.deltaY())` → negated sign!
- `m_deltaMode` → `WheelEvent.DOM_DELTA_PIXEL` (`0`), since granularity is `ScrollByPixelWheelEvent`.
- `bubbles: true`, `composed: true`, `isTrusted: true`.

#### Exact Firing Order & `preventDefault()` Interaction Matrix

Verified directly by [`LayoutTests/fast/events/gesture/wheel-from-gesture.html`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/fast/events/gesture/wheel-from-gesture.html) and [`wheel-from-gesture-expected.txt`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/fast/events/gesture/wheel-from-gesture-expected.txt):

```text
Dispatching 'gesturestart'...   (scale = 0.01 magnification delta)
Handling 'gesturestart' event at (59, 59)...
Handling 'wheel' event at (59, 59)...
PASS event.ctrlKey is true
PASS event.deltaY is within 0.01 of -1

--- With event.preventDefault() inside gesturestart / gesturechange / gestureend ---
Dispatching 'gesturestart'...
Handling 'gesturestart' event at (59, 59)...
Calling `preventDefault`...
PASS didDispatchWheel is false
```

| Action Called by Page | Synthetic `wheel` (`ctrlKey: true`) Fired? | `gesture*` Fired? | Native macOS Page Pinch-Zoom |
| --- | :---: | :---: | :---: |
| Neither prevented | **Yes** (immediately after each `gesture*`) | **Yes** (until latched!) | **Zooms** (and latches UIProcess!) |
| `gesture*.preventDefault()` | **NO — suppressed!** | **Yes** (all phases) | **Prevented** |
| `wheel.preventDefault()` (`{ passive: false }`) | **Yes** | **Yes** (`gesture*` fires first!) | **Prevented** |
| `wheel` prevented with *default* passive root listener | **Yes** (`preventDefault()` ignored!) | **Yes** (until latched!) | **Zooms** (console warning!) |

#### `deltaY` Scaling Formula: WebKit vs. Chromium

| Engine | Input Delta | DOM `WheelEvent.deltaY` Formula | Inverse to Step Scale Factor | `deltaMode` |
| --- | --- | --- | --- | --- |
| **WebKit (Safari 15+)** | AppKit `NSEvent.magnification` step $m$ (where $s = 1 + m$) | $\text{deltaY} = -100 \cdot m$ (asserted in [`wheel-from-gesture.html:25`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/fast/events/gesture/wheel-from-gesture.html#L25): `scale * -100`) | $s = 1 - \text{deltaY} / 100$ | `DOM_DELTA_PIXEL` (`0`) |
| **Chromium (Blink)** | Pinch step multiplier $s > 0$ | $\text{deltaY} = -100 \cdot \ln(s)$ ([`touchpad_pinch_event_queue.cc:44`](https://github.com/chromium/chromium/blob/8399e4538c0cb8d99c27d8d2fbc5d0b3fd3886e6/components/input/touchpad_pinch_event_queue.cc#L44)) | $s = \exp(-\text{deltaY} / 100)$ | `DOM_DELTA_PIXEL` (`0`) |

For small per-frame deltas ($|m| \ll 1$), $\ln(1 + m) \approx m$, so WebKit's linear `-100 * m` matches Chromium's logarithmic `-100 * ln(1 + m)` closely (at $m = 0.05$, $-5.0$ vs. $-4.88$; at $m = 0.30$, $-30.0$ vs. $-26.24$). Note also WebKit's site-specific quirk added in October 2026: **`NeedsGoogleMapsMagnificationWheelDeltaScalingQuirk`** ([WebKit Bug 326298](https://bugs.webkit.org/show_bug.cgi?id=326298), commit [`31ee0a5b5d1f`](https://github.com/WebKit/WebKit/commit/31ee0a5b5d1f)), which introduced `wheelTicksYOverride` to `PlatformWheelEvent::createFromGesture` specifically for `google.com/maps/` and `maps.google.com/maps/`.

> **Also noted in `PlatformWheelEvent.cpp:80`:** `platformWheelEvent.m_rawPlatformDelta = platformWheelEvent.m_rawPlatformDelta;` is a self-assignment no-op introduced in commit [`08823cd0dfd7`](https://github.com/WebKit/WebKit/commit/08823cd0dfd7) (Bug 233583), leaving `m_rawPlatformDelta` default-initialized `{ 0, 0 }` on gesture-synthesized wheel events.

### `smartMagnifyWithEvent:` (Two-Finger Double-Tap on macOS Trackpad)

[`Source/WebKit/UIProcess/mac/WebViewImpl.mm:5840-5850`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/mac/WebViewImpl.mm#L5840-L5850):

```objc
void WebViewImpl::smartMagnifyWithEvent(NSEvent *event)
{
    if (!m_allowsMagnification) {
        [m_view.get() _web_superSmartMagnifyWithEvent:event];
        return;
    }
    dismissContentRelativeChildWindowsWithAnimation(false);
    protect(ensureGestureController())->handleSmartMagnificationGesture(
        [m_view.get() convertPoint:event.locationInWindow fromView:nil]);
}
```

**`smartMagnifyWithEvent:` dispatches ZERO DOM events** — no `gesture*`, no `wheel`, and no `dblclick`. It sends `CollectGeometryForSmartMagnificationGesture` straight to WebContent ([`ViewGestureControllerMac.mm:195-287`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/mac/ViewGestureControllerMac.mm#L195-L287)) and smoothly zooms to fit the hit-tested block element (or toggles back to `1.0`). Web content **cannot** intercept or `preventDefault()` macOS Smart Zoom!

### Missing `rotation` in `wheel` Events

Synthetic `wheel` (`ctrlKey: true`) is **strictly 1-dimensional (`deltaY` only; `deltaX === 0`)**. It cannot encode two-finger twist rotation, and `rotateWithEvent:` never emits a `wheel` event. Therefore, on the entire web platform in 2026, **WebKit's `GestureEvent` (`gesturestart` / `gesturechange` / `gestureend`) remains the *only* API that exposes native macOS trackpad two-finger rotation** (Chrome and Firefox on macOS cannot expose trackpad twist rotation to web pages at all).

### Clean Cross-Browser Deduplication Pattern

Choose your strategy based on whether you need **pinch-only** or **pinch + rotate**:

- **Pinch-only (Safari ≥ 15):** You do **not** need `GestureEvent` for macOS trackpad zoom at all! A single `{ passive: false }` `wheel` listener checking `event.ctrlKey` works identically across Chrome, Edge, Firefox, and macOS Safari 15+. *(Only listen to `gesturestart` on iOS if supporting pre-`touch-action` zoom suppression or safeguarding canvas elements.)*
- **Pinch + macOS Trackpad Rotation (or Safari 9.1–14 support):** Listen to `gesture*` on Safari and call `event.preventDefault()` on `gesturestart` / `gesturechange` / `gestureend` for **non-touch** gestures. Because preventing `gesture*` suppresses Safari 15+'s paired synthetic `wheel` (`ctrlKey: true`) event automatically, you get both zero double-zooming **and** native `rotation` + explicit `gesturestart`/`gestureend` boundaries!

```ts
interface WebKitGestureEvent extends UIEvent {
  readonly scale: number;
  readonly rotation: number;
  readonly clientX: number;
  readonly clientY: number;
}

export function attachTrackpadTransform(
  el: HTMLElement,
  callbacks: {
    onStart: (origin: { x: number; y: number }) => void;
    onUpdate: (delta: { scaleRatio: number; rotationDeltaDeg: number; x: number; y: number }) => void;
    onEnd: () => void;
  },
  isTouchActive: () => boolean, // true if any touch pointerId is currently down
  needRotation = true,
): () => void {
  const controller = new AbortController();
  const { signal } = controller;

  let activeWebKitGesture = false;
  let lastScale = 1;
  let lastRotation = 0;
  let wheelEndTimer: ReturnType<typeof setTimeout> | null = null;

  const endWebKitGesture = () => {
    if (!activeWebKitGesture) return;
    activeWebKitGesture = false;
    lastScale = 1;
    lastRotation = 0;
    callbacks.onEnd();
  };

  if (needRotation && "GestureEvent" in window) {
    el.addEventListener(
      "gesturestart",
      (raw) => {
        const e = raw as WebKitGestureEvent;
        if (isTouchActive()) return; // Let PointerEvent/TouchEvent drive direct touchscreen input
        e.preventDefault(); // Suppresses native zoom AND Safari 15+ synthetic wheel+ctrlKey!
        activeWebKitGesture = true;
        lastScale = e.scale || 1;
        lastRotation = e.rotation || 0;
        callbacks.onStart({ x: e.clientX, y: e.clientY });
      },
      { passive: false, signal },
    );

    el.addEventListener(
      "gesturechange",
      (raw) => {
        const e = raw as WebKitGestureEvent;
        if (!activeWebKitGesture) return;
        e.preventDefault();
        const scale = e.scale || 1;
        const rotation = e.rotation || 0;
        callbacks.onUpdate({
          scaleRatio: lastScale > 0 ? scale / lastScale : 1,
          rotationDeltaDeg: rotation - lastRotation, // clockwise positive
          x: e.clientX,
          y: e.clientY,
        });
        lastScale = scale;
        lastRotation = rotation;
      },
      { passive: false, signal },
    );

    el.addEventListener(
      "gestureend",
      (raw) => {
        const e = raw as WebKitGestureEvent;
        if (!activeWebKitGesture) return;
        e.preventDefault();
        endWebKitGesture();
      },
      { passive: false, signal },
    );

    // Defensive cleanup in case gestureend is dropped on focus loss / tab switch
    window.addEventListener("blur", endWebKitGesture, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) endWebKitGesture();
      },
      { signal },
    );
  }

  // Fallback for Chrome/Firefox/Edge AND physical Ctrl+wheel mouse zoom on Safari
  el.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey) return;
      if (activeWebKitGesture) {
        // Guard against stray wheel events (e.g., if gesturestart wasn't caught inside a child)
        e.preventDefault();
        return;
      }
      e.preventDefault();
      // Normalize DOM_DELTA_LINE / DOM_DELTA_PAGE (external mice) into pixel-equivalent delta
      let dy = e.deltaY;
      if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) dy *= 16;
      else if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) dy *= window.innerHeight;

      if (wheelEndTimer === null) callbacks.onStart({ x: e.clientX, y: e.clientY });
      callbacks.onUpdate({
        scaleRatio: Math.exp(-dy / 100), // exact for Chromium; <1% diff for small Safari trackpad deltas
        rotationDeltaDeg: 0,
        x: e.clientX,
        y: e.clientY,
      });
      if (wheelEndTimer !== null) clearTimeout(wheelEndTimer);
      wheelEndTimer = setTimeout(() => {
        wheelEndTimer = null;
        callbacks.onEnd();
      }, 160);
    },
    { passive: false, signal },
  );

  return () => {
    if (wheelEndTimer !== null) clearTimeout(wheelEndTimer);
    controller.abort();
  };
}
```

---

## 25.5 WebKit Proprietary Force Touch & Pressure Events

### `MouseEvent.idl` Constants & `ENABLE_MOUSE_FORCE_EVENTS` Removal

Historically gated behind `#if ENABLE(MOUSE_FORCE_EVENTS)`, that compile flag was **deleted on 2024-01-27** in [`273603@main` (`5256dc75bf2e`)](https://github.com/WebKit/WebKit/commit/5256dc75bf2e7720c233fded2a89fd99eab96825) ([WebKit Bug 268079](https://bugs.webkit.org/show_bug.cgi?id=268079)). Force Touch members are now unconditionally present in WebKit's [`Source/WebCore/dom/MouseEvent.idl:26-27, 45`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/MouseEvent.idl#L26-L45) and [`Source/WebCore/dom/MouseEventTypes.h:36-37`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/MouseEventTypes.h#L36-L37):

```webidl
const double WEBKIT_FORCE_AT_MOUSE_DOWN = 1;       // WebCore::ForceAtClick = 1
const double WEBKIT_FORCE_AT_FORCE_MOUSE_DOWN = 2; // WebCore::ForceAtForceClick = 2
...
[ImplementedAs=force] readonly attribute double webkitForce;
```

Event handler attributes are exposed as `[NotEnumerable]` on [`GlobalEventHandlers.idl:118-121`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/GlobalEventHandlers.idl#L118-L121) and forwarded as `[WindowEventHandler]` on [`HTMLBodyElement.idl:47-50`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/html/HTMLBodyElement.idl#L47-L50) *(note: Bug 268079 specifically noted they are inconsistently omitted from `HTMLFrameSetElement.idl`)*. Because they are compiled unconditionally, `'onwebkitmouseforcewillbegin' in window` and `'webkitForce' in MouseEvent.prototype` return **`true` on iOS Safari and non-Force-Touch WebKit ports too** — they do **not** detect Force Touch hardware!

### macOS Force Value Formula & WebKit2 `forceForEvent()` Quirk

On macOS, [`WebViewImpl::pressureChangeWithEvent`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/mac/WebViewImpl.mm#L3005-L3020) converts `NSEventTypePressure` via [`WebEventFactory::createWebMouseEvent`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/mac/WebEventFactory.mm#L165-L189) (and identically for WebKit1 in [`PlatformEventFactoryMac.mm:727-757`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/mac/PlatformEventFactoryMac.mm#L727-L757)):

```objc
if ([event type] == NSEventTypePressure) {
    if (lastPressureEvent.stage == 1 && event.stage == 2)
        type = WebEventType::MouseForceDown;
    else if (lastPressureEvent.stage == 2 && event.stage == 1)
        type = WebEventType::MouseForceUp;
    else
        type = WebEventType::MouseForceChanged;
}
int stage = [event type] == NSEventTypePressure ? event.stage : lastPressureEvent.stage;
double pressure = [event type] == NSEventTypePressure ? event.pressure : lastPressureEvent.pressure;
double force = pressure + stage; // stage 0 → 0.0, stage 1 → [1.0, 2.0), stage 2 → [2.0, 3.0]
```

**Major Source-Verified Quirk — `forceForEvent()` drops live pressure on transitions!**
When the WebContent process unpacks `WebMouseEvent` inside [`Source/WebKit/Shared/WebEventConversion.cpp:260-277`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/WebEventConversion.cpp#L260-L277):

```cpp
NODELETE static double forceForEvent(const WebMouseEvent& webEvent)
{
    switch (webEvent.type()) {
    case WebEventType::MouseDown:
        return WebCore::ForceAtClick;       // Always hardcoded to 1.0
    case WebEventType::MouseForceDown:
        return WebCore::ForceAtForceClick;  // Always hardcoded to 2.0
    case WebEventType::MouseMove:
    case WebEventType::MouseForceChanged:
        return webEvent.force();            // Live stage + pressure (0.0 .. 3.0)
    case WebEventType::MouseUp:
    case WebEventType::MouseForceUp:
        return 0;                           // ALWAYS 0 — even though stage is 1!
    default:
        ASSERT_NOT_REACHED();
        return 0;
    }
}
```

Because `MouseForceUp` triggers on the `stage 2 → stage 1` transition (the user is *still pressing* stage 1!), hardcoding `return 0` causes a **momentary drop to `webkitForce === 0`** on **both** the paired `webkitmouseforcechanged` and `webkitmouseforceup` events, followed immediately by `1.x` on the next `webkitmouseforcechanged`! Smooth-pressure UIs should ignore `e.webkitForce === 0` during `webkitmouseforcechanged` while `e.buttons & 1` is still set (or debounce across `webkitmouseforceup`).

### macOS Force Touch Events & Exact Firing Order

All four events are `MouseEvent` instances with `bubbles: true`, `cancelable: true`, `composed: true` ([`MouseEvent.cpp:86-95`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/MouseEvent.cpp#L86-L95)), non-passive by default (`EventNames.json:324-327`):

```
1. webkitmouseforcewillbegin
   • Triggered by AppKit NSImmediateActionGestureRecognizer
     → WKImmediateActionController.immediateActionRecognizerWillPrepare:
       (WKImmediateActionController.mm:164-185)
     → WebPage::performImmediateActionHitTestAtLocation (WebPageMac.mm:854-892)
     → Element::dispatchMouseForceWillBegin() (Element.cpp:4662-4680)
   • SKIPPED unless document().hasListenerType(ListenerType::ForceWillBegin)
     (Document.cpp:7647-7649).
   • Calling preventDefault() sets _contentPreventsDefault = YES
     (WKImmediateActionController.mm:144, 235, 344-357), suppressing macOS
     Look Up dictionary popup & Quick Look Link Preview!
   • Quirks in Element.cpp:4671: webkitForce is hardcoded 1.0 (ForceAtClick),
     button state is None, modifiers are empty {}, and coords come from
     lastKnownMousePosition() rather than the recognizer's fresh location.

2. pointerdown → mousedown              (webkitForce === 1.0 via forceForEvent)

3. webkitmouseforcechanged*             (stage 1 pressure updates: 1.0 .. < 2.0)
   [interleaved with pointermove / mousemove carrying live webkitForce if cursor moves]

4. webkitmouseforcechanged              (webkitForce === 2.0 — ALWAYS fires right before!)
   → webkitmouseforcedown               (EventHandler.cpp:2789-2791, stage 1 → 2 haptic click)

5. webkitmouseforcechanged*             (stage 2 pressure updates: 2.0 .. 3.0)

6. webkitmouseforcechanged              (webkitForce === 0.0 — forceForEvent quirk!)
   → webkitmouseforceup                 (EventHandler.cpp:2789-2793, stage 2 → 1 release haptic)

7. webkitmouseforcechanged*             (stage 1 pressure updates: 1.x .. 1.0)

8. pointerup → mouseup                  (webkitForce === 0.0)
   • If an un-prevented Immediate Action began, updated, or completed
     (ImmediateActionStage::ActionUpdated | ActionCancelledAfterUpdate |
      ActionCompleted — ImmediateActionStage.h), EventHandler.cpp:2710-2716
     dispatches mouseup and RETURNS EARLY — SUPPRESSING click and link navigation!
     (Verified by force-click-on-link-navigation.html and
      cancelled-force-click-link-navigation.html.)
```

Note also [`EventHandler::handleMouseForceEvent`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/EventHandler.cpp#L2763-L2796) handles **Pointer Lock** specially (lines 2768–2777), routing all three pressure events through `pointerLockController().dispatchLockedMouseEvent(...)`.

> **Why `PointerEvent.pressure` still does NOT replace `webkitForce` on macOS Force Touch trackpads:**
> [`Source/WebCore/dom/PointerEvent.cpp:238`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/PointerEvent.cpp#L238) explicitly discards `mouseEvent.force()` whenever `pointerType === "mouse"`:
> ```cpp
> , m_pressure(pointerType != mousePointerEventType()
>     ? std::clamp(mouseEvent.force(), 0., 1.)
>     : pressureForPressureInsensitiveInputDevices(buttons()))
> ```
> Because a MacBook Force Touch trackpad emits `pointerType: "mouse"`, `PointerEvent.pressure` stays stuck at `0.5` while clicked (`0` while released). `MouseEvent.webkitForce` and `webkitmouseforce*` remain the only web API for Force Touch trackpad pressure on macOS Safari.

### iOS / iPadOS `touchforcechange` (`Touch.force`)

- **Handler IDL:** `[NotEnumerable, Conditional=TOUCH_EVENTS, EnabledBySetting=TouchEventDOMAttributesEnabled] attribute EventHandler ontouchforcechange;` ([`GlobalEventHandlers.idl:117`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/GlobalEventHandlers.idl#L117)).
- **Normalization:** [`WKTouchEventsGestureRecognizer.mm:268, 355-358`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm#L355-L358) computes:
  ```objc
  touchPoint.force = touch.maximumPossibleForce > 0 ? touch.force / touch.maximumPossibleForce : 0;
  ```
  yielding a `0.0..1.0` float (unlike macOS `webkitForce`'s `0.0..3.0` range!).
- **Hardware support:**
  - *3D Touch (historical):* Shipped on iPhone 6s through iPhone XS (2015–2018); Apple replaced 3D Touch with time-based Haptic Touch starting with iPhone XR / 11 (2018–2019), on which `maximumPossibleForce === 0` and finger `force` is always `0`.
  - *Apple Pencil on iPadOS (active in 2026):* Added in [`179980@main` (`7cbbc4e76efa`)](https://github.com/WebKit/WebKit/commit/7cbbc4e76efa) ([WebKit Bug 161783](https://bugs.webkit.org/show_bug.cgi?id=161783)). When an Apple Pencil changes pressure, `altitudeAngle`, or `azimuthAngle` **without changing (x, y)**, WebKit dispatches `touchforcechange` **without** firing `touchmove` (verified by [`pencil-data-change-gives-touchforcechange.html`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/LayoutTests/fast/events/touch/ios/pencil-data-change-gives-touchforcechange.html) and `pencil-data-change-does-not-give-touchmove.html`).
- **Contrast with `PointerEvent.pressure` on iOS/iPadOS:**
  [`Source/WebCore/dom/ios/PointerEventIOS.cpp:116-117`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/ios/PointerEventIOS.cpp#L116-L117) directly forwards the identical value:
  ```cpp
  , m_pressure(event.forceAtIndex(index))
  , m_pointerType(event.touchTypeAtIndex(index) == PlatformTouchPoint::TouchType::Stylus ? penPointerEventType() : touchPointerEventType())
  ```
  Therefore, for Apple Pencil and stylus drawing apps, **standard `PointerEvent` (`pressure`, `tiltX`/`tiltY`, `altitudeAngle`, `azimuthAngle`, `twist`) completely replaces `touchforcechange`** across Safari, Chrome, and Firefox. (Also watch one iOS quirk: on non-3D-Touch fingers, `PointerEvent.pressure` is `0` rather than `0.5` because `forceAtIndex(index)` is `0` when `maximumPossibleForce == 0`!)
- **Severe performance caveat:** As noted in §25.2, a non-passive `touchforcechange` listener forces `TrackingType::Synchronous` for **every** touch phase via `WebPageProxy.cpp:5892, 5932`. Avoid `touchforcechange` entirely in modern code.

### 2026 Status & Cross-Browser Alternatives Summary

| API | Safari (macOS) | Safari (iOS/iPadOS) | Chrome / Edge / Firefox | Standard Alternative (2026) |
| --- | --- | --- | --- | --- |
| `webkitmouseforce*` + `webkitForce` | Active (Force Touch trackpads only) | IDL exposed; never fires | Not supported | **None** for Force Touch trackpads (`PointerEvent.pressure` ignores mouse force in WebKit) |
| `touchforcechange` | Not supported | Active for Apple Pencil (and legacy 3D Touch iPhones) | Not supported | **`PointerEvent` (`pointermove` + `pressure`, `altitudeAngle`, `azimuthAngle`, `twist`)** |
| `Touch.force` | Not supported | Active (`0..1`) | Chrome 38+, Firefox 52+ (touch devices) | **`PointerEvent.pressure`** |

---

## 25.6 Legacy & Historical Proprietary Gesture Events (Brief Context)

### Gecko `SimpleGestureEvent` (`Moz*Gesture*`)

Introduced in Firefox 3.5 for OS X multi-touch trackpads (and Windows 8 edge swipes), Gecko's proprietary gesture events are **no longer exposed to web content**, but **still exist in 2026 Firefox strictly for privileged browser-chrome UI**!

- [`dom/webidl/SimpleGestureEvent.webidl:104-200`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/webidl/SimpleGestureEvent.webidl#L104-L200) is annotated **`[ChromeOnly, Exposed=Window]`** and inherits from **`MouseEvent`** (unlike WebKit's `GestureEvent : UIEvent`).
- Implementation lives in [`dom/events/SimpleGestureEvent.cpp`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/SimpleGestureEvent.cpp#L12-L71) and [`dom/events/SimpleGestureEvent.h`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/SimpleGestureEvent.h#L16-L55), registered as `NON_IDL_EVENT(..., EventNameType_None, eSimpleGestureEventClass)` in [`dom/events/EventNameList.inc:463-494`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/EventNameList.inc#L463-L494):
  - `MozSwipeGestureMayStart`, `MozSwipeGestureStart`, `MozSwipeGestureUpdate`, `MozSwipeGestureEnd`, `MozSwipeGesture`
  - `MozMagnifyGestureStart`, `MozMagnifyGestureUpdate`, `MozMagnifyGesture`
  - `MozRotateGestureStart`, `MozRotateGestureUpdate`, `MozRotateGesture` (`delta` in degrees, **clockwise positive**; `direction` is `ROTATION_COUNTERCLOCKWISE = 1` or `ROTATION_CLOCKWISE = 2`)
  - `MozTapGesture`, `MozPressTapGesture`
  - `MozEdgeUIStarted`, `MozEdgeUICanceled`, `MozEdgeUICompleted`
- Still consumed internally by Firefox's toolbar/tab/history gesture controller in [`browser/base/content/browser-gestureSupport.js:94-136`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/browser/base/content/browser-gestureSupport.js#L94-L136). Obsolete `document.createEvent("SimpleGestureEvent")` was removed in Mozilla Bug 1251198 (Apr 2017), and `nsIDOMSimpleGestureEvent` in Bug 1436508 (Feb 2018). Web content on macOS receives trackpad pinch solely via `wheel` + `ctrlKey: true` (Firefox 55+).

### IE10 / IE11 & EdgeHTML `MSGesture` / `MSGestureEvent`

Shipped alongside Microsoft's original prefixed Pointer Events (`MSPointerDown`, 2012), IE10, IE11, and EdgeHTML (Edge 12–18) offered an opt-in stateful recognizer object (`new MSGesture()`):
1. Authors instantiated `const g = new MSGesture(); g.target = element;` and fed contacts manually via `g.addPointer(event.pointerId)` inside `pointerdown` / `MSPointerDown`.
2. The engine dispatched `MSGestureEvent` events (`MSGestureStart`, `MSGestureChange`, `MSGestureEnd`, `MSGestureTap`, `MSGestureHold`, and `MSInertiaStart` for post-lift momentum) carrying incremental `scale`, `rotation` (in radians!), `translationX`/`translationY`, and `velocity*` fields.
3. **Removed:** Disappeared with Microsoft Edge's transition to Chromium (Edge 79, Jan 2020) and IE11 desktop end-of-life (June 15, 2022; surviving only in legacy enterprise IE Mode `mshtml.dll`). No modern library targeting evergreen browsers should retain `MSGesture` code.

---

## 25.7 Library Engineering, Workaround Guide & Source-Verified Quirk Catalog

### Actionability Matrix

| Behavior / API | Classification | Recommended Action |
| --- | --- | --- |
| Safari `gesturestart` / `gesturechange` native pinch-zoom suppression on iOS canvases | **Must workaround** *(defense in depth)* | Set `touch-action: none` (handled on UI thread by `WKTouchActionGestureRecognizer`); add scoped `{ passive: false }` `gesturestart` `preventDefault()` if supporting legacy WebViews or Safari < 13.4 where `touch-action` had gaps. Never register non-passive on `window`. |
| Feature-detecting `GestureEvent` via `'ongesturestart' in window` | **Must workaround** | Replace with `'GestureEvent' in window` (`ongesturestart` is `false` on macOS Safari!). Distinguish touch vs. trackpad per interaction via active touch pointer tracking. |
| Deduplicating macOS Safari 15+ `gesture*` and synthetic `wheel` (`ctrlKey: true`) | **Must workaround** *(if using `gesture*`)* | Call `preventDefault()` on `gesturestart`/`gesturechange`/`gestureend` to suppress Safari's paired synthetic `wheel` (`ctrlKey: true`), **or** ignore `gesture*` completely when you only need pinch (not rotation). |
| Safari < 17.4 `gesture*` / derived `wheel` coordinates inside an `<iframe>` | **Must workaround** *(if supporting Safari < 17.4)* | Drop if targeting Safari ≥ 17.4 (fixed in Bug 266523); otherwise track frame offset relative to top viewport or avoid relying on `clientX/Y` inside offset iframes on old Safari. |
| `gesture*` for macOS trackpad two-finger **rotation** | **Opt-in trackpad enhancement** | Only API on the web exposing macOS trackpad twist rotation; gate cleanly behind a config flag and `isTouchActive() === false`. |
| `webkitmouseforcewillbegin` `preventDefault()` to suppress Look Up / Link Preview | **Opt-in trackpad enhancement** | Only attach on macOS canvas/editor elements where deep-press triggers a custom tool (and never assume `'webkitForce' in MouseEvent.prototype` means Force Touch hardware exists). |
| `webkitmouseforcedown` / `changed` / `up` continuous trackpad pressure | **Opt-in trackpad enhancement** | Filter out the `webkitForce === 0` drop on the `stage 2 → 1` `MouseForceUp` transition (`WebEventConversion.cpp:271-272`). |
| `TouchEvent.scale` & `TouchEvent.rotation` | **Legacy — drop for Safari ≥ 16.4** | Compute pinch/rotate from standard `PointerEvent` pairs (eliminates `WKTouchEventsGestureRecognizer`'s unordered `NSSet` 3rd-finger / 180°-flip quirk and works cross-browser). |
| `touchforcechange` | **Legacy — drop for Safari ≥ 16.4** | Use standard `PointerEvent` (`pressure`, `altitudeAngle`, `azimuthAngle`, `twist`). Avoids `WebPageProxy.cpp:5932`'s global synchronous touch slowdown. |
| `document.createEvent("GestureEvent")` / `initGestureEvent` | **Legacy — drop** | Only usable for legacy unit tests; never triggers browser zoom or native synthesis. |
| Gecko `Moz*Gesture*` / IE10 `MSGesture*` | **Legacy — drop** | Dead for web content (`[ChromeOnly]` in Firefox; removed in Edge 79 / IE11 EOL). |

### Testability Notes

Synthetic JavaScript events (`new Event('gesturestart')` or `document.createEvent('GestureEvent')` + `initGestureEvent(...)`) only exercise your own listener callback wiring — they **cannot** verify:
- Real `scale` / `rotation` computation (or the iOS `NSSet` 3-finger ordering bug),
- Safari 15+ `PlatformWheelEvent::createFromGesture` synthesis or suppression when `gesturestart.preventDefault()` is called,
- `WebViewImpl` UIProcess magnification latching (`hasActiveMagnificationGesture()`),
- `WKTouchActionGestureRecognizer` blocking `UIScrollView.pinchGestureRecognizer`,
- `WKImmediateActionController` suppressing Look Up dictionary / Link Preview on `webkitmouseforcewillbegin`, or
- `forceForEvent()` returning `0` on `MouseForceUp`.

**How to test genuinely:**
1. **WebKit LayoutTests (`WebKitTestRunner`):**
   - macOS trackpad pinch: `eventSender.scaleGestureStart(mag)`, `scaleGestureChange(mag)`, `scaleGestureEnd(mag)` ([`Tools/WebKitTestRunner/mac/EventSenderProxy.mm:762-774`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Tools/WebKitTestRunner/mac/EventSenderProxy.mm#L762-L774), seen in `wheel-from-gesture.html`).
   - macOS Force Touch: `eventSender.mouseForceClick()`, `startAndCancelMouseForceClick()`, `mouseForceDown()`, `mouseForceUp()`, `mouseForceChanged(force)` (`EventSenderProxy.mm:316-447`).
   - iOS multi-touch & Apple Pencil: `UIHelper.sendEventStream(...)` and `uiController.stylusDownAtPoint(x, y, azimuth, altitude, pressure, cb)` (`HIDEventGenerator.mm`, seen in `pencil-data-change-gives-touchforcechange.html`).
2. **Automated App / Browser E2E:**
   - **iOS/iPadOS:** XCUITest (`XCUIElement.pinch(withScale:velocity:)` and `rotate(_:withVelocity:)`) driving Mobile Safari or a `WKWebView` harness (verify `visualViewport.scale === 1` after pinch to prove native zoom suppression!). Standard WebDriver / Playwright `mouse.wheel` does **not** exercise AppKit `NSEventTypeMagnify` or `GestureEvent`.
   - **macOS:** Physical Magic Trackpad / MacBook Force Touch trackpad (or `CGEvent` gesture HID synthesis in an accessibility-authorized host harness); test both fast and slow pinches, inward pinch at `scale = 1` (Tab Overview regression), simultaneous pinch+twist, and Force Click cancel-before-release on links.

### Catalog of Subtle Quirks & Unfixable Behaviors Found in WebKit Source

1. **`'ongesturestart' in window` is `false` on macOS Safari** (`DOMWindow.idl:113-115`, `Element.idl:84-86` use `Conditional=IOS_GESTURE_EVENTS`), yet `addEventListener('gesturestart', ...)` *and* inline `<div ongesturestart="...">` (`HTMLElement.cpp:330-332`) both work on macOS.
2. **All keyboard modifiers are stripped from macOS trackpad `GestureEvent`s** (`NativeWebGestureEventMac.mm:99` passes `{ }` to `WebEventData`), so `shiftKey`/`altKey`/`metaKey` are always `false` on both `gesture*` and its derived `wheel` (`ctrlKey: true`) event.
3. **Self-assignment bug in `PlatformWheelEvent::createFromGesture`** (`PlatformWheelEvent.cpp:80`: `m_rawPlatformDelta = platformWheelEvent.m_rawPlatformDelta;`).
4. **Google Maps gets a dedicated ctrl-wheel scaling quirk on macOS** (`NeedsGoogleMapsMagnificationWheelDeltaScalingQuirk`, Bug 326298, `31ee0a5b5d1f`).
5. **Unrecoverable mid-gesture zoom latching on macOS** (`WebViewImpl.mm:5828-5831`): if `gesturestart` / first `wheel` isn't prevented and native zoom starts, WebKit stops sending `magnifyWithEvent:` to WebContent for the remainder of the gesture.
6. **macOS Smart Zoom (`smartMagnifyWithEvent:`) is completely uninterceptable** (`WebViewImpl.mm:5840-5850`): emits zero DOM events.
7. **`gesture*` and `touchforcechange` default to NON-PASSIVE on `window`/`document`** (`Quirks.cpp:505-541`, `EventNames.json:118-123, 274`) — and a single non-passive `gesturestart` on `window` forces synchronous main-thread IPC on **every** single-finger touch start (`WebPageProxy.cpp:5908`), while non-passive `touchforcechange` forces it across **every touch phase** (`WebPageProxy.cpp:5932`).
8. **iOS `WKTouchEventsGestureRecognizer` iterates an unordered `NSSet`** (`WKTouchEventsGestureRecognizer.mm:322, 397-400`) to pick `firstTouch` and `secondTouch`, causing potential pair swaps / 180° flips when 3+ fingers are present; `_originalGestureDistance`/`_originalGestureAngle` only reset when all fingers lift (`lines 116-117`).
9. **`WebEventConversion::forceForEvent()` reports `webkitForce === 0` on `MouseForceUp`** (`WebEventConversion.cpp:271-272`) even though the user released from stage 2 into stage 1 (finger still pressed!), and overwrites live pressure with constants `1.0` (`MouseDown`) and `2.0` (`MouseForceDown`).
10. **`webkitmouseforcechanged` fires twice-over on stage transitions** (`EventHandler.cpp:2789-2793`): once immediately before `webkitmouseforcedown` (with `2.0`) and once immediately before `webkitmouseforceup` (with `0.0`).
11. **`webkitmouseforcewillbegin` ignores recognizer position & modifiers** (`Element.cpp:4671`): uses `lastKnownMousePosition()`, empty modifiers `{}`, `ForceAtClick` (`1.0`), and `MouseButtonState::None` — and only fires if a listener is already attached (`Document::ListenerType::ForceWillBegin`).
12. **Un-prevented Force Click silently swallows `click`** (`EventHandler.cpp:2710-2716`): even a *cancelled* Force Click that reached `ImmediateActionStage::ActionUpdated` suppresses `click` and anchor navigation after dispatching `mouseup`.
13. **`PointerEvent.pressure` ignores `MouseEvent.force()` for `pointerType === "mouse"`** (`PointerEvent.cpp:238`), keeping Force Touch trackpad pressure inaccessible through Pointer Events on macOS Safari.
14. **Apple Pencil stationary pressure/tilt change fires `touchforcechange` without `touchmove`** (`Bug 161783`), and non-3D-Touch fingers on iOS report `Touch.force === 0` and `PointerEvent.pressure === 0` (`PointerEventIOS.cpp:116`).
15. **`HTMLBodyElement.idl:47-50` forwards `onwebkitmouseforce*` as `[WindowEventHandler]`, while `HTMLFrameSetElement.idl` does not** (noted in Bug 268079).

---

**Navigation:** [← Ch. 17: Chromium & Gecko Quirks & Internal Gesture Detectors](17_chromium_gecko_quirks_and_detectors.md) | [Master Index](../README.md) | [Ch. 19: Trackpad & Indirect Touchpad Events Across Browsers →](19_trackpad_events_across_browsers.md)
