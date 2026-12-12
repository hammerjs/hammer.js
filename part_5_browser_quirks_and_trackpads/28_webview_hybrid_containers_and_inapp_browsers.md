<!-- Part 5 · Browser Quirks, WebKit GestureEvent & Trackpads | Chapter 28 | Internal Section Prefix: §29 -->
> **Part 5 · Browser Quirks, WebKit GestureEvent & Trackpads · Chapter 28** *(Internal section prefix: `§29`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Chapter 28 (Section 29): Embedded WebViews, In-App Browsers & Hybrid Desktop/Mobile Runtimes

> **Source Verification Basis (Inspected 2026-12-12)**
> - **WebKit / `WKWebView` / `WebKitGTK`:** [`WebKit/WebKit@741227ecb3ea0ecb14d19808eeed958c34cbc203`](https://github.com/WebKit/WebKit/commit/741227ecb3ea0ecb14d19808eeed958c34cbc203), Safari 26.4 fix [`7b60c3fdb55b`](https://github.com/WebKit/WebKit/commit/7b60c3fdb55b5f2e81bf69e96b41f6c98ddfe8ca) ([WebKit Bug 306373](https://bugs.webkit.org/show_bug.cgi?id=306373) / `rdar://159227684` / Safari 26.4 release note `169109808`) and regression fix [`fc68d1694ecc`](https://github.com/WebKit/WebKit/commit/fc68d1694ecc9ddc1bded0af04d8408b25932c67) ([WebKit Bug 329600](https://bugs.webkit.org/show_bug.cgi?id=329600) / `rdar://184064741`).
> - **Chromium / Android `WebView` (`AwContents`) / Partial Custom Tabs:** [`chromium/chromium@81385fb2a4c714b5594d13d3bdcc8c7017241643`](https://github.com/chromium/chromium/commit/81385fb2a4c714b5594d13d3bdcc8c7017241643) ([Chromium Issue 40699457](https://issues.chromium.org/issues/40699457), [Chromium Issue 407420295](https://issues.chromium.org/issues/407420295), [Chromium Issue 40423413](https://issues.chromium.org/40423413)).
> - **Capacitor & Keyboard Plugin:** [`ionic-team/capacitor@3b5896e0b3ebeaa470aefd26cd1e92ae76049479`](https://github.com/ionic-team/capacitor/commit/3b5896e0b3ebeaa470aefd26cd1e92ae76049479), [`ionic-team/capacitor-keyboard@fd60164132e496cfb42a9bb1d8c1128adb9226bb`](https://github.com/ionic-team/capacitor-keyboard/commit/fd60164132e496cfb42a9bb1d8c1128adb9226bb).
> - **React Native WebView:** [`react-native-webview/react-native-webview@7b70587c0cacb285f840a2eda9d74f9621a7f142`](https://github.com/react-native-webview/react-native-webview/commit/7b70587c0cacb285f840a2eda9d74f9621a7f142).
> - **Electron:** [`electron/electron@d68d43e19e9024127e0ad4d327b2db755a77053f`](https://github.com/electron/electron/commit/d68d43e19e9024127e0ad4d327b2db755a77053f).
> - **Microsoft `WebView2`:** [`MicrosoftEdge/WebView2Samples@e0f1def59f6e1189ec736b64483915a761c59d45`](https://github.com/MicrosoftEdge/WebView2Samples/commit/e0f1def59f6e1189ec736b64483915a761c59d45), [`MicrosoftEdge/WebView2Feedback`](https://github.com/MicrosoftEdge/WebView2Feedback), and Microsoft Learn Win32 C++ Reference (`ICoreWebView2Settings`–`Settings9`, `ICoreWebView2CompositionController`).
> - **Tauri & `WRY`:** [`tauri-apps/wry@eb9c719f957bb43c5d5507647ee56ebde6d76801`](https://github.com/tauri-apps/wry/commit/eb9c719f957bb43c5d5507647ee56ebde6d76801), [`tauri-apps/tauri@96a0dd9315733607d6f2b2c7c5a2ee8150a110f2`](https://github.com/tauri-apps/tauri/commit/96a0dd9315733607d6f2b2c7c5a2ee8150a110f2).
>
> **Scope & Cross-References:** This chapter documents how **embedded containers, social in-app browsers, mobile hybrid shells, and desktop WebView runtimes** sit *above* the browser engine and alter, hijack, delay, resize, or cancel touch and pointer gestures before (or after) the DOM ever sees them. Core standalone browser engine pipelines are covered in **Section 05** (Safari/WebKit), **Section 06** (Chromium/Gecko), **Section 10** (Blink internals), **Section 11** (WebKit internals), **Section 13** (CSS `touch-action` / `overscroll-behavior` / viewport), **Section 15–17** (Android AOSP, Apple UIKit/IOKit, Windows `WM_POINTER`/`DirectManipulation`), and **Section 25–26** (WebKit `GestureEvent` and cross-browser trackpad events).

---

## Table of Contents

- [29.1 Why Embedded WebViews Break Assumptions Made on Standalone Browsers](#291-why-embedded-webviews-break-assumptions-made-on-standalone-browsers)
- [29.2 Apple Embedded Containers (`WKWebView`, `SFSafariViewController`, Standalone PWA & iOS In-App Browsers)](#292-apple-embedded-containers-wkwebview-sfsafariviewcontroller-standalone-pwa--ios-in-app-browsers)
- [29.3 Android Embedded Containers (`android.webkit.WebView`, Chrome Custom Tabs, TWA)](#293-android-embedded-containers-androidwebkitwebview-chrome-custom-tabs-twa)
- [29.4 Mobile Hybrid Bridges (Capacitor / Cordova / Ionic / React Native WebView)](#294-mobile-hybrid-bridges-capacitor--cordova--ionic--react-native-webview)
- [29.5 Desktop Embedded Runtimes (Electron, Microsoft `WebView2`, Tauri / `WRY`)](#295-desktop-embedded-runtimes-electron-microsoft-webview2-tauri--wry)
- [29.6 Detection, Workarounds & Host-to-Web Testing Checklist](#296-detection-workarounds--host-to-web-testing-checklist)

---

## 29.1 Why Embedded WebViews Break Assumptions Made on Standalone Browsers

A gesture library that passes every WPT test and runs flawlessly in standalone Mobile Safari, Chrome for Android, or desktop Edge routinely breaks inside Instagram, TikTok, a Capacitor app, a React Native screen, Electron, or Tauri. The root cause is architectural: **in a standalone browser, the browser shell owns the entire window and negotiates directly with CSS `touch-action` and `overscroll-behavior`; in an embedded container, a host native application owns the outer view hierarchy and gets first crack at every OS pointer packet.**

Four foundational web assumptions silently collapse inside embedded containers:

1. **CSS `touch-action: none` and `overscroll-behavior: none` do not cross the native host boundary.** An Android `ViewPager` or `SwipeRefreshLayout` calling `ViewGroup.onInterceptTouchEvent()`, an iOS `UISheetPresentationController` modal drag recognizer, a Chromium Partial Custom Tab `ContentGestureListener`, or a Win32 `WM_NCHITTEST` returning `HTCAPTION` intercepts raw OS input *above* Blink/WebKit's compositor hit-test. The DOM either receives an abrupt `pointercancel` / `touchcancel`, receives nothing at all, or—as happened in WebKit prior to Safari 26.4—gets its internal active-pointer map permanently wedged when the host swallows `touchesEnded:`/`touchesCancelled:`.
2. **Engine defaults in embedded controls diverge sharply from the flagship browser built on the same engine.**
   - iOS `WKWebView` defaults to `ignoresViewportScaleLimits = false` (honoring `user-scalable=no`, unlike Safari), `allowsBackForwardNavigationGestures = false`, and `scrollView.alwaysBounceVertical = YES`.
   - Android `WebView` (`AwSettings`) defaults to `mBuiltInZoomControls = false` and `mUseWideViewport = false`, which disables both pinch-to-zoom and double-tap zoom by default—the exact opposite of Chrome for Android.
   - Electron defaults to visual pinch-to-zoom **disabled** (`setVisualZoomLevelLimits(1, 1)`), whereas stock Chromium enables it.
   - Tauri (`WRY`) ships **four different browser engines** across OSes (`WKWebView`, `WebView2`, Android `WebView`, and `WebKitGTK`), meaning a single HTML/JS codebase exhibits completely different gesture physics and `touch-action` quirks per OS.
3. **Host chrome and native modals mutate viewport geometry mid-gesture.** Partial Custom Tabs, `SFSafariViewController` collapsing bars, Instagram/Facebook floating drawers, Android 15/16 edge-to-edge system bars, and iOS keyboard resize modes (`body` vs. `native`) trigger rapid `resize` / `visualViewport` transitions or shift DOM coordinates underneath active touches.
4. **Host apps can inject arbitrary scripts and override gesture recognizers.** Social in-app browsers inject tracking/selection scripts (e.g., Meta's `pcm.js`) and wrap the WebView in dismissible sheets; hybrid bridges swizzle private `WKContentView` methods (e.g., `inputAccessoryView`) or override `UIScrollViewDelegate`.

### Cross-Layer Input Interception Architecture

```mermaid
flowchart TD
    OS["OS Raw Input Driver\nUIEvent (iOS) / MotionEvent (Android)\nWM_POINTER & DirectManipulation (Win32)\nNSEvent (macOS) / GdkEvent & wl_touch (Linux)"]

    HOST["Host Native App Interception Layer\n- iOS: Parent UIView UIGestureRecognizer / UISheetPresentationController\n- Android: ViewGroup.onInterceptTouchEvent (ViewPager / SwipeRefreshLayout / Partial CCT)\n- Win32/macOS: WM_NCHITTEST (HTCAPTION) / FrameViewNonClientHitTest\n- Linux GTK: GtkWidget / GtkGestureZoom / Wayland Compositor"]

    STOLEN["Host Consumes Gesture\n- Sheet Pull-to-Dismiss / Native Pager Swipe\n- Window Drag / Non-Client Titlebar (HTCAPTION)\n- OS Edge-Back / Predictive Back\n-> Web receives pointercancel OR zero events"]

    WV["Embedded WebView Adapter Layer\n- iOS: WKWebView + WKScrollView + ViewGestureControllerIOS\n- Android: android.webkit.WebView (AwContents + EventForwarder)\n- Windows: WebView2 (HWND Controller or CompositionController.SendPointerInput)\n- Linux: WebKitGTK (WebKitWebViewBase + TouchActionPanFilter)"]

    CONFIG["Host Configuration Gates\n- WKWebView: ignoresViewportScaleLimits, allowsBackForwardNavigationGestures, bounces\n- AwSettings: mSupportZoom && mBuiltInZoomControls, mUseWideViewport\n- WebView2: Settings5.IsPinchZoomEnabled, Settings6.IsSwipeNavigationEnabled, Settings9.IsNonClientRegionSupportEnabled\n- Electron/Tauri: setVisualZoomLevelLimits, app-region / data-tauri-drag-region"]

    WEB["Web Engine Compositor & DOM\nCSS touch-action / overscroll-behavior Hit-Test\n-> PointerEvent / TouchEvent / WheelEvent / Click"]

    OS --> HOST
    HOST -- "Intercepted above WebView" --> STOLEN
    HOST -- "Forwarded to WebView" --> WV
    CONFIG -. "Alters defaults & gesture gates" .-> WV
    WV --> WEB
```

### Master Comparison Matrix Across 9 Embedded Containers

| Container | Underlying Engine | Process & Cookie Isolation | Primary Host Gesture Stealing Vectors | Pinch-to-Zoom Default & Gate | Edge-Swipe Back / Forward | Viewport & Safe-Area Volatility | Host JS Injection / Native Control |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **1. iOS `WKWebView`** | System WebKit (iOS-version-locked) | Separate WebContent process; isolated `WKWebsiteDataStore` (not shared with Safari) | Ancestor `UIGestureRecognizer`s; `UIScrollView` `delaysContentTouches` / `bounces`; optional swipe-back | **Enabled**, but honors `user-scalable=no` unless `ignoresViewportScaleLimits = true` | **Off** by default (`allowsBackForwardNavigationGestures = false`) | Stable unless host toggles bars or uses `contentInsetAdjustmentBehavior = .automatic` | Full host control (`WKUserScript`, scrollView delegate) |
| **2. iOS `SFSafariViewController`** | System WebKit (SafariServices) | Out-of-process (`SafariViewService`); isolated from app AND isolated from Safari since iOS 11 | Left-edge `UIScreenEdgePanGestureRecognizer` dismisses entire controller; collapsing top/bottom bars | **Enabled** (ignores `user-scalable=no`, matches Safari) | Left-edge swipe dismisses VC (or navigates back if history exists) | **High** — top URL bar & bottom toolbar collapse on scroll (`dvh` shifts) | **None** — host cannot inject JS or read DOM/cookies |
| **3. iOS Standalone PWA** | System WebKit (`Web.app` shell) | Isolated per home-screen icon storage partition | Home indicator bottom 34pt zone (always reserved); left/right edge swipe active if history > 1 | Safari zoom rules; `touch-action` works normally | Disabled **only** when navigation history stack is empty | Requires `viewport-fit=cover` for non-zero `env(safe-area-inset-*)`; `100vh` traps | None (web manifest + meta tags only) |
| **4. Android `WebView` (`AwContents`)** | Android System WebView / Trichrome (Chromium, independent of Chrome channel on Android 10+) | Sandboxed renderer (Android 8+); isolated cookies/storage from Chrome | Native parent `ViewPager`/`SwipeRefreshLayout` steals drags (`AwContents` never calls `requestDisallowInterceptTouchEvent` for finger!) | **Disabled by default!** Requires `setSupportZoom(true)` **and** `setBuiltInZoomControls(true)` | Not built-in (host handles `OnBackPressedDispatcher` / Predictive Back) | WebView `< 140` broke `env(safe-area-inset-*)`; WebView `>= 139` shrinks visual viewport for IME | Full host control (`addJavascriptInterface`, `evaluateJavascript`) |
| **5. Android Chrome Custom Tabs (Full & Partial CCT)** | User's default CCT browser (typically Chrome Stable) | Runs in browser's own process & shares Chrome cookies/sign-in | **Partial CCT:** `ContentGestureListener` (`MIN_VERTICAL_SCROLL_SLOPE = 2.0f`) steals vertical drags to resize/dismiss sheet & injects synthetic `ACTION_DOWN` mid-drag | **Enabled** (matches Chrome Android) | Android system edge-back / Predictive Back | **Extreme on Partial CCT** — interactive drag handle resizes height between 50%–100% live (`resize`/`visualViewport` storms) | None (intent extras & Custom Tabs toolbar only) |
| **6. Social In-App Browsers (IG / FB / TikTok / WeChat / LinkedIn / X)** | `WKWebView` (iOS); Android `WebView` or WeChat `XWEB` (Android); X iOS historically `SFSafariViewController` | Isolated per host app (except X iOS when using `SFSafariViewController`) | Modal bottom-sheet pull-to-dismiss at `scrollTop === 0`; floating/adaptive header & footer bars; horizontal dismiss swipes | Host-configured (typically enabled, but subject to host viewport overrides) | App-specific (often hijacked by sheet swipe-back or feed dismiss) | **High** — dynamic grabber headers, collapsible bottom pills, half-height ad sheets | **Active JS injection** (e.g., Meta `pcm.js` / selection listeners, TikTok listeners, WeChat `WeixinJSBridge`) |
| **7. Mobile Hybrid Bridges (Capacitor / Cordova / RN WebView)** | `WKWebView` (iOS) + Android `WebView` (Android) | Isolated app data store (`capacitor://` or `https://localhost`) | RN Android `nestedScrollEnabled` binary trap; RN `GestureHandlerRootView`; iOS keyboard scroll/accessory swizzle; Android 15/16 edge-to-edge bars | Capacitor: WebView default; RN WebView Android flips `setBuiltInZoomControls` to **`true`** | Off by default (`allowsBackForwardNavigationGestures = false`), collides with RN stack gestures if enabled | **High** — Android 15/16 mandatory edge-to-edge + Capacitor `SystemBars` / `Keyboard` resize modes (`body`/`ionic`/`native`/`none`) | Full native plugin bridge + custom WebView subclasses |
| **8. Electron (`BrowserWindow` / `WebContentsView`)** | Bundled Chromium (pinned version per app) | App-private Chromium profile (`userData`) | CSS `app-region: drag` → `NonClientHitTest` returns `HTCAPTION` (OS swallows **all** pointer/click/contextmenu events!) | **Disabled by default!** Must call `webFrame.setVisualZoomLevelLimits(1, 3)` to opt in | macOS `swipe` (3-finger legacy); `scroll-touch-*` **removed in Electron 23** (use `webContents` `input-event`) | Desktop window resize + Per-Monitor DPI scaling quirks (`#10862`) | Full main/preload IPC + `setIgnoreMouseEvents` |
| **9. Tauri (`WRY`) & Microsoft `WebView2`** | **4 engines in Tauri:** `WKWebView` (macOS/iOS), `WebView2` (Win), `WebView` (Android), **`WebKitGTK`** (Linux) | App-private UDF (WebView2) / OS WebView store | **WebView2:** `IsNonClientRegionSupportEnabled` (`Settings9`); **Tauri:** `data-tauri-drag-region` (`mousedown`-only JS, breaks touch drag!); **WebKitGTK:** `GtkGestureZoom` claims 2-finger pinch even when `touch-action` forbids it | **WebView2:** `Settings5.IsPinchZoomEnabled`; **WebKitGTK:** **no WRY API to disable** (`tauri#13115`, `wry#544`) | **WebView2:** `Settings6.IsSwipeNavigationEnabled`; `WKWebView` / `WebKitGTK` flag in WRY | Wayland DPI/bounds bugs (`wry#1727`, `tauri#14590`); Win32 Per-Monitor V2 DPI; WebView2 `CompositionController` focus ping-pong (`#4944`) | Rust IPC (`__TAURI_INTERNALS__`) + injected `drag.js` |

---

## 29.2 Apple Embedded Containers (`WKWebView`, `SFSafariViewController`, Standalone PWA & iOS In-App Browsers)

### 29.2.1 `WKWebView` Configuration & `WKScrollView` Properties That Alter Web Gestures

Every iOS app embedding web content outside `SFSafariViewController` (including Capacitor, Cordova, React Native WebView, Instagram, Facebook, TikTok, LinkedIn, and WeChat on iOS) hosts a `WKWebView`. Unlike standalone Mobile Safari, where Apple locks down viewport and gesture policies for web consistency, `WKWebView` exposes host-level Cocoa/UIKit knobs that fundamentally change how WebKit processes touches, pinch-zoom, deceleration, and edge swipes.

#### 1. `WKWebViewConfiguration.ignoresViewportScaleLimits` (Default: `false`)

In standalone Mobile Safari (since iOS 10), Apple ignores `user-scalable=no` and `maximum-scale=1` in `<meta name="viewport">` for accessibility so users can always pinch-to-zoom. **`WKWebView` does the exact opposite by default.**

In [`Source/WebKit/UIProcess/API/APIPageConfiguration.h:329-330, 635`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebKit/UIProcess/API/APIPageConfiguration.h#L635) and [`Source/WebKit/UIProcess/API/Cocoa/WKWebView.mm:714-716`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebKit/UIProcess/API/Cocoa/WKWebView.mm#L714-L716):

```cpp
// Source/WebKit/UIProcess/API/APIPageConfiguration.h:635
bool ignoresViewportScaleLimits { false };

// Source/WebKit/UIProcess/API/Cocoa/WKWebView.mm:714-716
#if ENABLE(META_VIEWPORT)
    _page->setForceAlwaysUserScalable([_configuration ignoresViewportScaleLimits]);
#endif
```

- **Impact on web gesture code:** When a host app leaves `ignoresViewportScaleLimits` at its default `false` (the norm in Capacitor, Cordova, and most custom WebViews), `<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">` **actually suppresses native pinch-to-zoom** on iOS—giving web pages a false sense of security that immediately breaks when the same URL is opened in Safari or `SFSafariViewController` (or in an in-app browser that sets `ignoresViewportScaleLimits = true` for accessibility). Always rely on `touch-action: pan-x pan-y` or `touch-action: none` on gesture surfaces rather than viewport meta tags.

#### 2. `allowsBackForwardNavigationGestures` (Default: `false`)

Verified in [`Source/WebKit/UIProcess/API/Cocoa/WKWebView.mm:1766-1790`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebKit/UIProcess/API/Cocoa/WKWebView.mm#L1766-L1790) and [`Source/WebKit/UIProcess/ios/ViewGestureControllerIOS.mm:44, 140-143, 196-203`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebKit/UIProcess/ios/ViewGestureControllerIOS.mm#L140-L143):

```objc
// Source/WebKit/UIProcess/API/Cocoa/WKWebView.mm:1777-1788
if (allowsBackForwardNavigationGestures && !_gestureController) {
    Ref gestureController = WebKit::ViewGestureController::create(*_page);
    _gestureController = gestureController.ptr();
    gestureController->installSwipeHandler(self, [self scrollView]);
    ...
}
if (_gestureController)
    _gestureController->setSwipeGestureEnabled(allowsBackForwardNavigationGestures);
_page->setShouldRecordNavigationSnapshots(allowsBackForwardNavigationGestures);
```

- When `allowsBackForwardNavigationGestures` is set to `true` (common in in-app browsers and content readers), `ViewGestureController` attaches `UIScreenEdgePanGestureRecognizer` / `_UIParallaxTransitionPanGestureRecognizer` to the `WKWebView` (`ViewGestureControllerIOS.mm:140-143`).
- Any horizontal drag originating near the left or right screen edge is hijacked by UIKit's interactive navigation transition, firing `touchcancel`/`pointercancel` into the web page—even if the element sets `touch-action: none`! Web apps can only partially mitigate this by keeping horizontal drag handles inset at least `24–32 CSS px` from the viewport edges, or in Safari/WKWebView calling `preventDefault()` on a non-passive `touchstart` listener within the edge strip (which still cannot override a host-installed `UIScreenEdgePanGestureRecognizer` outside WebKit).

#### 3. `allowsLinkPreview` (Long-Press Peek/Pop & Context Menu Previews)

Verified in [`Source/WebKit/UIProcess/API/Cocoa/WKWebView.mm:685, 1812-1841`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebKit/UIProcess/API/Cocoa/WKWebView.mm#L1821-L1841):
- Defaults to `YES` on modern iOS SDKs (`linkedOnOrAfterSDKWithBehavior(SDKAlignedBehavior::LinkPreviewEnabledByDefault)`).
- Calls `[_contentView _registerPreview]` to bind UIKit's `UIContextMenuInteraction` / Peek & Pop recognizer on `<a href>` and detected links. Long-pressing a link triggers a native spring preview popup and **cancels** the web pointer sequence (`pointercancel`), whereas setting `allowsLinkPreview = false` (exposed in Capacitor via `allowLinkPreviews` at [`CAPBridgeViewController.swift:308`](https://github.com/ionic-team/capacitor/blob/3b5896e0b3ebeaa470aefd26cd1e92ae76049479/ios/Sources/Capacitor/CAPBridgeViewController.swift#L308)) unregisters the preview interaction so long-press gestures can complete uninterrupted. Note also from Apple's [`SFSafariViewController` docs](https://developer.apple.com/documentation/safariservices/sfsafariviewcontroller): popping a previewed link in `WKWebView` opens Safari by default, whereas in `SFSafariViewController` it navigates in-place.

#### 4. `wkWebView.scrollView` Properties (`delaysContentTouches`, `bounces`, `decelerationRate`, `contentInsetAdjustmentBehavior`, `keyboardDismissMode`)

WebKit wraps the rendered `WKContentView` inside `WKScrollView` (a `UIScrollView` subclass) in [`Source/WebKit/UIProcess/ios/WKScrollView.mm:170-206`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebKit/UIProcess/ios/WKScrollView.mm#L170-L206) and [`Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm:229-270`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm#L229-L270):

| `WKScrollView` Property | Default in `WKWebView` (Source-Verified) | Gesture & Physics Impact on Web Content |
| --- | --- | --- |
| `delaysContentTouches` | Inherits `UIScrollView` default (`YES`) | Delays touch delivery to UIKit subviews while the scroll view tests for pan intent; WebKit coordinates via `WKTouchEventsGestureRecognizer` / `WKDeferringGestureRecognizer`. If a native host flips this to `NO`, touch-vs-scroll arbitration alters for native subviews overlaid on the scroll view. |
| `bounces` / `alwaysBounceVertical` | `_bouncesSetByClient = YES`, `alwaysBounceVertical = YES`, `directionalLockEnabled = YES` (`WKScrollView.mm:181-186`) | Even when a web page fits in 100% of the viewport with no overflow, `WKScrollView` rubber-bands vertically unless `bounces = false` (which Capacitor forces at `CAPBridgeViewController.swift:306`) or CSS sets `overscroll-behavior: none`. Notice `WKScrollView.mm:526-527` combines client and internal flags: `setBouncesVertically:(_bouncesSetByClient && _bouncesVerticalInternal)` — if a host sets `bounces = false`, **rubber-banding and `UIRefreshControl` pull-to-refresh are completely disabled** regardless of CSS! |
| `decelerationRate` | **Changed from `.fast` (`0.990`) to `.normal` (`0.998`) in iOS 11** (`WKWebViewIOS.mm:2232`, `WKScrollView.mm:323-334`) | Pre-iOS 11 `WKWebView` / legacy `UIWebView` felt "heavy" because `.fast` (`0.990`) halted momentum quickly. Modern `WKWebView` uses `.normal` (`0.998`), **except** `RemoteScrollingCoordinatorProxyIOS::shouldSetScrollViewDecelerationRateFast()` (`RemoteScrollingCoordinatorProxyIOS.mm:700-707`) dynamically switches `_scrollView` to `.fast` whenever the main frame uses **CSS Scroll Snap**. **Trap:** if a host app explicitly writes `webView.scrollView.decelerationRate = .normal`, `WKScrollView.mm:325` sets `_decelerationRateSetByClient = YES`, **permanently blocking WebKit's internal CSS Scroll Snap deceleration switch**! |
| `contentInsetAdjustmentBehavior` | `UIScrollViewContentInsetAdjustmentAutomatic` (`WKScrollView.mm:198`) | Automatically insets scroll content for safe areas (notch/Dynamic Island/home indicator) and navigation bars. Setting `.never` prevents UIKit from shifting `contentOffset` and—on SDKs with `UIScrollViewDoesNotApplyKeyboardInsetsUnconditionally` (`WKScrollView.mm:475`)—also stops UIKit from automatically applying keyboard insets to the scroll view! |
| `keyboardDismissMode` | `.none` (UIKit default) | If a host sets `.onDrag` or `.interactive`, dragging anywhere inside the web page while an `<input>` is focused dismisses the keyboard (or interactively drags it down with the finger), shifting `visualViewport.height` continuously mid-pan and colliding with canvas/list drags. |

```cpp
// Source/WebKit/UIProcess/RemoteLayerTree/ios/RemoteScrollingCoordinatorProxyIOS.mm:700-707
bool RemoteScrollingCoordinatorProxyIOS::shouldSetScrollViewDecelerationRateFast() const
{
    RefPtr rootNode = scrollingTree().rootNode();
    if (!rootNode)
        return false;

    return shouldSnapForMainFrameScrolling(*rootNode, ScrollEventAxis::Horizontal)
        || shouldSnapForMainFrameScrolling(*rootNode, ScrollEventAxis::Vertical);
}
```

#### 5. Host `UIView` Custom `UIGestureRecognizer` Collisions & The Safari 26.4 Pointer Blackout Fix

One of the most insidious bugs in embedded iOS `WKWebView` apps occurred whenever a host native app placed a custom `UIGestureRecognizer` on an ancestor `UIView` (such as a drawer swipe, modal dismiss sheet, or native carousel wrapper):

1. The user touches down inside the `WKWebView`. WebKit's `WKTouchEventsGestureRecognizer` receives `touchesBegan:` and inserts the touch into `WebCore::PointerCaptureController`'s active pointer map.
2. The parent native `UIGestureRecognizer` recognizes its gesture and swallows the touch sequence in a way that **blocks `touchesEnded:` and `touchesCancelled:`** from ever reaching WebKit's touch recognizer (UIKit instead calls `-reset` on `WKTouchEventsGestureRecognizer`).
3. **Prior to Safari 26.4 (iOS 26.4, March 2026):** Because WebKit never received `touchesEnded:` or `touchesCancelled:`, the stale touch ID remained trapped in `PointerCaptureController`'s active pointer map forever. While any active touch existed in that map, `PointerCaptureController::pointerEventForMouseEvent()` refused to synthesize new pointer/click events—**leaving the entire web page permanently unresponsive to taps and pointers** even after the parent view stopped blocking gestures!
4. **The Safari 26.4 Fix:** Landed in [`WebKit/WebKit@7b60c3fdb55b5f2e81bf69e96b41f6c98ddfe8ca`](https://github.com/WebKit/WebKit/commit/7b60c3fdb55b5f2e81bf69e96b41f6c98ddfe8ca) (`306362@main`, 2026-01-28, [WebKit Bug 306373](https://bugs.webkit.org/show_bug.cgi?id=306373), `rdar://159227684`; documented in the [Safari 26.4 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_4-release-notes) and [WebKit Features for Safari 26.4](https://webkit.org/blog/17862/webkit-features-for-safari-26-4/) as `(169109808)`): *"Fixed an issue where pointer events would fail to dispatch after a parent view's custom gesture recognizer blocked `touchesEnded:` or `touchesCancelled:`."* `-[WKTouchEventsGestureRecognizer reset]` now invokes `-[WKContentView _touchEventsGestureRecognizerReset]` → `WebPageProxy::resetPointerCapture()` to flush orphaned active pointers.
5. **The Follow-Up Regression (`WebKit Bug 329600`):** Clearing the map unconditionally inside `-reset` broke a core Pointer Events invariant: calling `preventDefault()` on a touch `pointerdown` stopped suppressing compatibility mouse events (`mousedown`/`mouseup`/`click`)! An intermediate fix (`312396@main`) checked `if (_lastTouchEvent.type != WebKit::WKTouchEventType::End)` *after* `-reset` had already reset `_lastTouchEvent.type` back to `WKTouchEventType::Begin` (making the condition always true!). Finally fixed in [`WebKit/WebKit@fc68d1694ecc9ddc1bded0af04d8408b25932c67`](https://github.com/WebKit/WebKit/commit/fc68d1694ecc9ddc1bded0af04d8408b25932c67) (2026-10-30, [WebKit Bug 329600](https://bugs.webkit.org/show_bug.cgi?id=329600), `rdar://184064741`) by recording whether the touch sequence ended normally *before* clearing `_lastTouchEvent`.

> **Production Consequence for Gesture Libraries:** On iOS `< 26.4` inside native sheets/drawers, a wedged `PointerCaptureController` cannot be cleared from JS; the native host must ensure custom ancestor `UIGestureRecognizer`s have `cancelsTouchesInView = YES` (so UIKit dispatches `touchesCancelled:`) rather than silently swallowing touches in `hitTest:withEvent:`. On iOS `26.4` builds between `306362@main` and `fc68d1694ecc`, guard against duplicate synthetic `mousedown`/`click` firing even after `pointerdown.preventDefault()`.

---

### 29.2.2 `SFSafariViewController`

Apple's [`SFSafariViewController`](https://developer.apple.com/documentation/safariservices/sfsafariviewcontroller) (used by apps like X on iOS, Slack/email clients when configured for system browser view, and OAuth/passkey flows) presents a full SafariServices browser chrome inside an out-of-process `SafariViewService` container:

- **Process & Storage Isolation:** Since iOS 11, `SFSafariViewController` does **not** share cookies or `localStorage` with standalone Safari (nor with the host app); each app gets an isolated SafariServices session, while still honoring Safari AutoFill, Content Blockers, and Reader mode. Crucially, the host app has **zero JS injection capability** (confirmed in Felix Krause's 2022 tests where `SFSafariViewController` executed zero injected commands).
- **Left-Edge Swipe-to-Dismiss (`UIScreenEdgePanGestureRecognizer`):** `SFSafariViewController` installs a custom `UIViewControllerTransitioningDelegate` providing a push-style left-edge swipe gesture that interactively **dismisses the entire browser sheet** back to the host app (when at the root history entry) or navigates back. This gesture runs in UIKit outside the web process and unconditionally steals left-edge horizontal drags (breaking edge drawers, full-bleed canvases, and horizontal sliders near `x < 24px`).
- **Collapsing Toolbar Viewport Shifts:** Exactly like Safari, scrolling down collapses the read-only URL bar and hides the bottom toolbar (`Done`, Back/Forward, Share, Open in Safari), dynamically expanding the layout viewport height and firing `visualViewport` / `resize` updates. Avoid `100vh` for bottom-pinned gesture toolbars; use `100dvh` or `100svh`.

---

### 29.2.3 iOS Standalone PWA (`display: standalone`)

When a user adds a web app to the iOS Home Screen with `"display": "standalone"` (note: `"display": "fullscreen"` in Web App Manifest silently falls back to `standalone` on iOS), iOS launches the site in a dedicated `Web.app` `WKWebView` shell without Safari's address bar or bottom toolbar. This introduces four distinct gesture/viewport behaviors:

1. **Mandatory `viewport-fit=cover` + Home Indicator Dead Zone:** Without `viewport-fit=cover` in `<meta name="viewport">`, all `env(safe-area-inset-*)` values resolve to `0px` and iOS letterboxes content in landscape. With `viewport-fit=cover`, content bleeds edge-to-edge behind the Dynamic Island/notch and the bottom Home Indicator (`env(safe-area-inset-bottom)` resolves to `34px` in portrait on Face ID iPhones, whereas in Safari tabs it often resolves to `0px` because Safari's bottom bar occupies that zone). **Critical trap:** In standalone mode, the Home Indicator visually fades out after inactivity, **but iOS permanently reserves that bottom gesture region**—any upward swipe starting in the bottom `~34pt` triggers the system App Switcher / Home gesture and fires `pointercancel` on the page. Always pad interactive bottom gesture controls with `env(safe-area-inset-bottom)`.
2. **Conditional Edge-Swipe Back Navigation:** Unlike Safari tabs (where left/right edge swipe navigation is always active when history exists), in iOS Standalone PWA mode edge-swipe navigation is disabled **only while the session history stack has no back entry**. The moment a multi-page navigation occurs (standard link traversal rather than SPA in-place state), left-edge swipe-back reactivates—often surprising users because there is no visible back/forward chrome. Single-page apps that manage state without hard navigations avoid accidental edge-swipe cancellations.
3. **`100vh` vs. `100dvh` & Keyboard Panning:** Because there is no collapsible Safari toolbar, `100vh` matches the screen height until the software keyboard opens, at which point iOS shifts the visual viewport (`window.visualViewport.offsetTop` / `height`) rather than shrinking `100vh`—causing `position: fixed; bottom: 0` bars to detach or slide under the keyboard unless anchored via `visualViewport` listeners or `interactive-widget` / layout recalculation.
4. **Nested Scroll & Document Rubber-Banding:** Without Safari's top/bottom chrome absorbing overscroll gestures, vertical drags on non-scrollable roots readily bounce the entire standalone shell (`WKScrollView.alwaysBounceVertical = YES`), which can trigger scroll chaining on nested `overflow: auto` panels unless `html, body { overscroll-behavior: none; }` is paired with `touch-action` on interactive surfaces.

---

### 29.2.4 Social In-App Browsers (Instagram, Facebook IAB, TikTok, LinkedIn, X, WeChat)

Social feeds represent a massive share of mobile web traffic, and almost all major platforms (Instagram, Facebook, Messenger, TikTok, LinkedIn, Snapchat, WeChat, LINE; X on Android; WhatsApp testing an iOS IAB in 2026) open links in a **host-owned `WKWebView` (iOS) or Android `WebView` / custom engine (Android)** rather than `SFSafariViewController` or Chrome Custom Tabs.

#### 1. Modal Bottom-Sheet Pull-to-Dismiss Collision (`scrollTop === 0`)

On iOS, Instagram, Facebook, TikTok, and LinkedIn frequently present their in-app browser inside a **modal sheet container** (`UISheetPresentationController` or a custom pan-to-dismiss `UIViewController` wrapper with a top grabber handle):

- **The Failure Mode:** Whenever the web document's vertical scroll offset is at the top (`window.scrollY === 0` / `document.scrollingElement.scrollTop === 0`), a downward vertical drag anywhere on the page is handed to the host sheet's `UIPanGestureRecognizer` to **pull down and dismiss the entire browser sheet**.
- **What Breaks:**
  - Custom web **pull-to-refresh** widgets (user pulls down → entire webpage closes back to Instagram/TikTok feed!).
  - Full-viewport **canvas / map / drawing / 3D viewer** apps (a downward stroke or pan closes the sheet!).
  - **Vertical range sliders / drag-and-drop** elements near the top of a non-scrolling page.
- **Why CSS Fails Alone:** `overscroll-behavior-y: contain` or `none` only stops *browser-internal* scroll chaining and pull-to-refresh; it does **not** instruct an outer native `UISheetPresentationController` pan recognizer to relinquish control when the inner `WKScrollView` cannot scroll upward.
- **Web-Side Mitigations:**
  - On non-scrolling canvas/game pages, attaching a `{ passive: false }` `touchmove` listener calling `event.preventDefault()` can suppress sheet handoff on some custom wrappers (documented as a mitigation for Telegram/WebView sheets in [`flutter/flutter#77883`](https://github.com/flutter/flutter/issues/77883)), **provided** the wrapper respects `WKScrollView`'s `panGestureRecognizer` failure requirement; however, if the host attaches a higher-priority `UIPanGestureRecognizer` on a parent view, web JS cannot block dismissal—the only defensive UX trick is maintaining a `1px` top scroll buffer (`scrollTop = 1` inside a dedicated inner scroll wrapper) or avoiding top-edge downward gestures in IABs.

#### 2. Floating Chrome, Adaptive Bars & Injected Host JavaScript

- **Dynamic Chrome Obscuration:** Meta's Instagram/Facebook IABs render a top grabber/URL header and an adaptive bottom navigation bar that shrinks/expands during vertical scrolling, while TikTok and Instagram ads frequently open in **partial-height sheets** that snap to full height on scroll—causing repeated viewport height jumps and obscuring `position: fixed; bottom: 0` CTAs.
- **Host-Injected JavaScript:** In August 2022, security researcher Felix Krause ([`krausefx.com` Meta analysis](https://krausefx.com/blog/ios-privacy-instagram-and-facebook-can-track-anything-you-do-on-any-website-in-their-in-app-browser) and [InAppBrowser.com report](https://krausefx.com/blog/announcing-inappbrowsercom-see-what-javascript-commands-get-executed-in-an-in-app-browser)) demonstrated that:
  - **Instagram & Facebook (iOS):** Inject Meta's `pcm.js` script (`<script id="iab-pcm-sdk">`, prepended before the site's first `<script>` tag), attach **DOM selection event listeners** (`selectionchange`) to capture text highlights, and query all `<iframe>` elements. Meta confirmed `pcm.js` is injected to aggregate conversion events and enforce ATT opt-out choices.
  - **TikTok (iOS):** Injects JS monitoring taps, keyboard input, and link interactions inside its `WKWebView`.
  - **WeChat:** Injects `WeixinJSBridge` on iOS/Android; on Android, WeChat runs **Tencent's custom `XWEB` Chromium-fork engine** rather than Android System WebView, blocks external app deep links (`intent://` / App Store) unless using `wx-open-launch-app`, and exposes unique scroll/fullscreen quirks.
  - **Gesture Side Effects:** Host-injected global `selectionchange` / `touchstart` / `click` capture listeners can subtly perturb passive-listener heuristics or trigger unexpected host UI popups on long-press text selection.

#### 3. Verified Social In-App Browser `navigator.userAgent` Tokens & 2026 Heuristic Rot

Based on live UA telemetry ([In-App Browser detection audit, Oct 2026](https://dev.to/abdullah_afzal/how-to-detect-in-app-browsers-instagram-tiktok-facebook-1a31) & [Appy In-App Browser Checker](https://appy.to/tools/in-app-browser-checker)):

| Host App | Reliable Primary UA Tokens | Underlying Engine (iOS / Android) | Known Traps & Rot Warnings |
| --- | --- | --- | --- |
| **Instagram** | `Instagram` | `WKWebView` / Android `WebView` | **iOS UA now ends in `Safari/604.1`** — the classic *"iPhone UA without `Safari/`"* check misses modern Instagram iOS! |
| **Facebook / Messenger** | `FBAN/`, `FBAV/`, `FB_IAB/`, `FBIOS` (Messenger: `FBAN/MessengerForiOS`, `FB_IAB/Orca-Android`) | `WKWebView` / Android `WebView` | **Current Facebook for Android no longer sends `; wv)`** — generic Android WebView `; wv)` detection misses Facebook Android! |
| **TikTok** | `musical_ly`, `trill_`, `TikTok`, `AppName/ultralite`, `BytedanceWebview` | `WKWebView` / Android `WebView` | Treat `BytedanceWebview` alone as generic ByteDance (CapCut, Douyin, Lemon8), not TikTok-only; **iOS TikTok also appends `Safari/604.1`**. |
| **WeChat** | `MicroMessenger/` (Android also includes `XWEB` / `WeChat` / `Weixin`) | `WKWebView` / Tencent **`XWEB`** | Android runs `XWEB`, not stock Android System WebView; blocks external app schemes. |
| **LinkedIn** | `LinkedInApp` (e.g. `[LinkedInApp]/9.29.6930`) | `WKWebView` / Android `WebView` | Modal sheet header + custom share/dismiss chrome. |
| **X (Twitter)** | `Twitter for iPhone`, `Twitter for iPad`, `TwitterAndroid` | Often `SFSafariViewController` (iOS) / Chrome Custom Tabs or `WebView` (Android) | When X uses `SFSafariViewController` on iOS, the UA looks identical to Mobile Safari (no `Twitter` token). |
| **Snapchat / LINE** | `Snapchat/`, `Line/` | `WKWebView` / Android `WebView` | Snapchat iOS appends `(like Safari/...)`, also breaking legacy `!Safari/` checks. |

---

## 29.3 Android Embedded Containers (`android.webkit.WebView`, Chrome Custom Tabs, TWA)

### 29.3.1 `android.webkit.WebView` (`AwContents`) Touch & Nested-Scroll Internals

Android's `android.webkit.WebView` delegates rendering and input directly into Chromium's `android_webview` layer (`AwContents.java`). Inspecting [`android_webview/java/src/org/chromium/android_webview/AwContents.java`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/android_webview/java/src/org/chromium/android_webview/AwContents.java) at `81385fb2a4` exposes the exact architectural reason why embedded Android WebViews suffer from severe parent-child gesture conflicts.

#### 1. Why Native `ViewPager` & `SwipeRefreshLayout` Steal Web Carousels and Drags

Look directly at [`AwContents.java:5230-5258`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/android_webview/java/src/org/chromium/android_webview/AwContents.java#L5230-L5258):

```java
// android_webview/java/src/org/chromium/android_webview/AwContents.java:5230-5258
@Override
public boolean onTouchEvent(MotionEvent event) {
    if (TouchEventFilter.hasInvalidToolType(event)) return false;
    if (isDestroyed(NO_WARN)) return false;
    if (event.getActionMasked() == MotionEvent.ACTION_DOWN) {
        mSettings.setSpatialNavigationEnabled(false);
    }

    AwContentsJni.get().onInputEvent(mNativeAwContents);

    mScrollOffsetManager.setProcessingTouchEvent(true);
    boolean rv = mWebContents.getEventForwarder().onTouchEvent(event);
    mScrollOffsetManager.setProcessingTouchEvent(false);

    if (event.getActionMasked() == MotionEvent.ACTION_DOWN) {
        // If the stylus is above an editable element, prevent the parent element from
        // intercepting the scroll event.
        if (event.getPointerCount() == 1
                && event.getToolType(0) == MotionEvent.TOOL_TYPE_STYLUS
                && getLastHitTestResult().hitTestResultType
                        == 9 /* HitTestDataType::kEditText */) {
            mContainerView.getParent().requestDisallowInterceptTouchEvent(true);
        }
    }

    mOverScrollHelper.onTouchEvent(event);

    return rv;
}
```

Three source-verified facts explain the entire `ViewPager` / `SwipeRefreshLayout` failure mode:

1. **Zero finger-touch interception lock:** `AwContents.onTouchEvent()` calls `mContainerView.getParent().requestDisallowInterceptTouchEvent(true)` **exclusively** for a single-pointer `TOOL_TYPE_STYLUS` touching down on an editable field (`HitTestDataType::kEditText`, lines 5247–5252). **For ordinary finger touch (`TOOL_TYPE_FINGER`), stock `WebView` NEVER calls `requestDisallowInterceptTouchEvent(true)`!**
2. **Root-only scroll reporting vs. inner DOM carousels:** `AwContents` exposes `computeHorizontalScrollRange()` / `computeHorizontalScrollOffset()` and `computeVerticalScrollRange()` / `computeVerticalScrollOffset()` (`AwContents.java:5464-5485`) exclusively from `mScrollOffsetManager`, which tracks only the **root document's** scroll range—it knows nothing about nested scrollable `<div>` carousels, CSS `overflow-x: auto` strips, or `<canvas>` widgets! When a `ViewPager` or `ViewPager2` asks `canScrollHorizontally(dx)` on a WebView whose *root* page doesn't scroll horizontally (only an inner carousel does), `ViewPager` concludes the WebView cannot scroll horizontally, returns `true` from `onInterceptTouchEvent()`, dispatches `ACTION_CANCEL` (`pointercancel`) to the WebView, and switches native tabs!
3. **Why CSS `touch-action` cannot rescue a WebView inside `ViewPager`:** `ViewGroup.onInterceptTouchEvent()` executes synchronously on the Android UI thread *before* Chromium's `EventForwarder` / Blink compositor ever evaluates CSS `touch-action`. Setting `touch-action: pan-y` or `touch-action: none` on the HTML carousel has **zero effect** on whether a native `ViewPager` steals the horizontal swipe!

**The Required Native Host Fix (`onOverScrolled` + `requestDisallowInterceptTouchEvent`):**
Because Blink/Chromium reports unconsumed root overscroll back up to Android via `AwContents.didOverscroll()` (`AwContents.java:4764-4771`) → `AwScrollOffsetManagerDelegate.overScrollContainerViewBy()` (`AwContents.java:841-859`) → `View.overScrollBy()` → `View.onOverScrolled(scrollX, scrollY, clampedX, clampedY)`, the native host app must subclass `WebView` to negotiate touch ownership:

```kotlin
// Native Android host fix for WebView inside ViewPager / SwipeRefreshLayout
class GestureAwareWebView(context: Context, attrs: AttributeSet? = null) : WebView(context, attrs) {
    private var overscrolledX = false
    private var overscrolledY = false

    override fun onTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                overscrolledX = false
                overscrolledY = false
                // Lock parent ViewPager / SwipeRefreshLayout until WebView reports clamping.
                // Note: SwipeRefreshLayout requires isNestedScrollingEnabled = true on child
                // or a custom subclass, otherwise it ignores requestDisallowInterceptTouchEvent!
                parent?.requestDisallowInterceptTouchEvent(true)
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                parent?.requestDisallowInterceptTouchEvent(false)
            }
        }
        return super.onTouchEvent(event)
    }

    override fun onOverScrolled(scrollX: Int, scrollY: Int, clampedX: Boolean, clampedY: Boolean) {
        if (clampedX && !overscrolledX) {
            overscrolledX = true
            parent?.requestDisallowInterceptTouchEvent(false) // Hand horizontal overscroll back to ViewPager
        }
        if (clampedY && !overscrolledY) {
            overscrolledY = true
            parent?.requestDisallowInterceptTouchEvent(false) // Hand vertical overscroll back to SwipeRefreshLayout
        }
        super.onOverScrolled(scrollX, scrollY, clampedX, clampedY)
    }
}
```

> **Subtle Caveat:** `SwipeRefreshLayout` in AndroidX ignores `requestDisallowInterceptTouchEvent(true)` if the child view does not support nested scrolling (`isNestedScrollingEnabled == false`) unless the host uses a `NestedScrollView` / `NestedScrollingChild` wrapper or overrides `SwipeRefreshLayout.canChildScrollUp()`. And for inner HTML carousels where `overscroll-behavior-x: contain` suppresses root `didOverscroll`, the web page remains protected from `ViewPager` stealing the drag only while the native subclass holds `requestDisallowInterceptTouchEvent(true)`.

#### 2. `WebSettings` Zoom & Viewport Defaults (`AwSettings.java`)

Inspecting [`android_webview/java/src/org/chromium/android_webview/AwSettings.java:178-246, 2174-2195`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/android_webview/java/src/org/chromium/android_webview/AwSettings.java#L2174-L2195) reveals why pinch-to-zoom and viewport scaling behave completely differently in Android `WebView` compared to Chrome for Android:

```java
// android_webview/java/src/org/chromium/android_webview/AwSettings.java:178-246 (defaults)
private boolean mUseWideViewport;               // default: false
private boolean mLoadWithOverviewMode;          // default: false
private boolean mSupportZoom = true;            // default: true
private boolean mBuiltInZoomControls;           // default: false
private boolean mDisplayZoomControls = true;    // default: true

// AwSettings.java:2174-2195 (actual gating formulas)
@CalledByNative
private boolean supportsDoubleTapZoomLocked() {
    assert Thread.holdsLock(mAwSettingsLock);
    return mSupportZoom && mBuiltInZoomControls && mUseWideViewport;
}

private boolean supportsMultiTouchZoomLocked() {
    assert Thread.holdsLock(mAwSettingsLock);
    return mSupportZoom && mBuiltInZoomControls;
}

boolean shouldDisplayZoomControls() {
    synchronized (mAwSettingsLock) {
        return supportsMultiTouchZoomLocked() && mDisplayZoomControls;
    }
}
```

| `WebSettings` Setter | Default (`AwSettings.java`) | Effect on Touch & Pinch Gestures |
| --- | --- | --- |
| `setSupportZoom(boolean)` | `true` (`L244`) | Master gate for all zoom (pinch, double-tap, programmatic). |
| `setBuiltInZoomControls(boolean)` | **`false`** (`L245`) | **Because this defaults to `false`, multi-touch pinch-to-zoom is OFF by default in stock `android.webkit.WebView`!** (`supportsMultiTouchZoomLocked()` requires `mSupportZoom && mBuiltInZoomControls`). |
| `setDisplayZoomControls(boolean)` | **`true`** (`L246`) | **Classic trap:** Once a host turns on `setBuiltInZoomControls(true)` to enable pinch-zoom, leaving `setDisplayZoomControls` at its default `true` renders archaic floating native `(-)(+)` zoom buttons over the bottom-right corner of the WebView whenever the user scrolls or taps, intercepting touches in that region! Hosts must pair `setBuiltInZoomControls(true)` with `setDisplayZoomControls(false)`. |
| `setUseWideViewPort(boolean)` | **`false`** (`L178`) | When `false`, WebView ignores `<meta name="viewport">` width scaling and disables double-tap zoom (`supportsDoubleTapZoomLocked()` requires all three: `mSupportZoom && mBuiltInZoomControls && mUseWideViewport`). |
| `setLoadWithOverviewMode(boolean)` | **`false`** (`L181`) | When `true`, zooms out wide pages to fit screen width on load; affects initial `visualViewport.scale` and tap target density. |

#### 3. System WebView Packaging: Standalone → Monochrome → Trichrome

Unlike iOS (where `WKWebView` is strictly bound to the OS release), Android decoupled WebView updates from OS releases across three architectural eras documented in Chromium's [`android_webview/docs/legacy-os-behavior.md`](https://chromium.googlesource.com/chromium/src/+/HEAD/android_webview/docs/legacy-os-behavior.md):

- **Android 5–6 (Lollipop/Marshmallow):** Standalone `com.google.android.webview` APK updated via Play Store.
- **Android 7–9 (Nougat–Pie) — Monochrome:** A single combined APK (`MonochromePublic.apk`) supplied both Chrome and System WebView; changing the user's Chrome channel in Developer Options changed WebView.
- **Android 10+ (Q through Android 16) — Trichrome:** Chrome and Android System WebView are split into **three separate APKs**: Chrome, Android System WebView (`com.google.android.webview`), and a shared `TrichromeLibrary` APK holding the native Chromium `.so` binary.
  - **Engineering Impact:** Chrome can no longer serve as the WebView provider on Android 10+. A device can run **Chrome 142 while its Android System WebView sits on version 126** (or an enterprise-frozen/un-updated Play Store build, or an OEM/AOSP WebView fork). Never infer WebView capabilities from the device's Android API level or installed Chrome version; always inspect the WebView Chromium milestone directly (`navigator.userAgent` / `WebViewCompat.getCurrentWebViewPackage()`).

#### 4. Verified `Android WebView` Feature Gaps vs. Chrome for Android

Even at identical Chromium milestones, `android.webkit.WebView` omits or alters features present in Chrome for Android:

- **`scrollbar-width` unsupported:** Verified in [MDN `scrollbar-width` compatibility data](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-width) (`WebView Android: No support`); hiding or styling scrollbars in Android WebView still requires `::-webkit-scrollbar` fallback rules (guarded with `@supports not (scrollbar-width: none)` or dual declarations).
- **`env(safe-area-inset-*)` broken before WebView 140:** Tracked in [Chromium Issue 40699457](https://issues.chromium.org/issues/40699457) (explicitly referenced as `WEBVIEW_VERSION_WITH_SAFE_AREA_FIX = 140` in Capacitor's [`SystemBars.java:42-43`](https://github.com/ionic-team/capacitor/blob/3b5896e0b3ebeaa470aefd26cd1e92ae76049479/android/capacitor/src/main/java/com/getcapacitor/plugin/SystemBars.java#L42-L43)).
- **WebView `>= 139` IME Visual Viewport Shrinking:** Starting in WebView 139, Android WebView shrinks its `visualViewport` in response to received `WindowInsetsCompat.Type.ime()` insets (see [Android Developers: Handle window insets in WebView](https://developer.android.com/develop/ui/views/layout/webapps/understand-window-insets) and Capacitor `SystemBars.java:275-280`), making pages pannable above the software keyboard unless the host strips IME insets.
- **Web-Based Payment Apps / Payment Request API:** Explicitly documented as unsupported in Android WebView ([web.dev: Web-based payment app developer guide](https://web.dev/articles/web-based-payment-apps-overview): *"Web-based payment apps aren't supported in Android WebView"*).
- **WebAuthn / Passkeys & Google OAuth:** Google blocks Google OAuth sign-in inside embedded WebViews; WebAuthn/passkeys inside Android WebView require host opt-in via AndroidX WebKit `1.12.1+` plus verified Digital Asset Links (`/.well-known/assetlinks.json`), whereas Chrome and Custom Tabs support them out of the box.

---

### 29.3.2 Chrome Custom Tabs (CCT) & Partial-Height (Resizable) CCT

Chrome Custom Tabs run inside the user's Chrome process (sharing cookies, Autofill, and Passkeys while preventing host JS injection). Historically, full-screen CCT behaved almost identically to Chrome for Android. **Partial Custom Tabs**—introduced in Chrome 107 as a resizable bottom sheet ([Chrome Developers: Multi-tasking with Partial Custom Tabs](https://developer.chrome.com/docs/android/custom-tabs/guide-partial-custom-tabs)) and extended in Chrome 120 to landscape/tablet side sheets—fundamentally break static viewport and vertical-drag assumptions.

#### 1. Host Configuration & Dynamic Sheet Resizing

Hosts create a Partial Custom Tab via `CustomTabsIntent.Builder.setInitialActivityHeightPx(heightPx, resizeBehavior)` (default `ACTIVITY_HEIGHT_ADJUSTABLE`, or `ACTIVITY_HEIGHT_FIXED` to lock height; Chrome enforces a minimum bottom-sheet height of **50% of screen height**, `MINIMAL_HEIGHT_RATIO = 0.5f` in [`PartialCustomTabBottomSheetStrategy.java:93, 363`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/chrome/android/java/src/org/chromium/chrome/browser/customtabs/features/partialcustomtab/PartialCustomTabBottomSheetStrategy.java#L93), or `0.3` for ephemeral tabs at line 96). On large screens, `setActivitySideSheetBreakpointDp()` switches between bottom sheet and side sheet.

- **Mid-Session `resize` + `visualViewport` Storms:** When the user drags the top toolbar handle (or drags the web content itself!) between the initial 50–80% peek height and 100% full-screen height, the Android `Window` height changes dynamically, firing bursts of `window.onresize` and `visualViewport.onresize` events and invalidating cached `getBoundingClientRect()` / `innerHeight` coordinates mid-session.

#### 2. Source-Verified Content Gesture Hijacking (`ContentGestureListener.java`)

Crucially, Partial Custom Tabs do **not** restrict sheet resizing/dismissal to the top drag handle bar! Inspecting [`chrome/android/java/src/org/chromium/chrome/browser/customtabs/features/partialcustomtab/ContentGestureListener.java:34-160`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/chrome/android/java/src/org/chromium/chrome/browser/customtabs/features/partialcustomtab/ContentGestureListener.java#L34-L160) and [`PartialCustomTabBottomSheetStrategy.java:232-255`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/chrome/android/java/src/org/chromium/chrome/browser/customtabs/features/partialcustomtab/PartialCustomTabBottomSheetStrategy.java#L232-L255) reveals an aggressive native gesture arbiter sitting directly on top of web content:

```java
// chrome/android/java/src/org/chromium/chrome/browser/customtabs/features/partialcustomtab/ContentGestureListener.java:34, 99-160
static final float MIN_VERTICAL_SCROLL_SLOPE = 2.0f;
...
// Content scrolling should stop when the content reaches the top while dragging down.
// Reset the state as we may need to switch to the tab dragging instead.
if (isScrollingContent && draggingDown && contentReachedTop) {
    mState = GestureState.NONE;
    isScrollingContent = false;
    isMovingTab = false;
}

float slope = Math.abs(distanceX) > 0f
        ? Math.abs(distanceY) / Math.abs(distanceX)
        : MIN_VERTICAL_SCROLL_SLOPE;
if (!isMovingTab && slope < MIN_VERTICAL_SCROLL_SLOPE) {
    mVelocityTracker.clear();
    return false;
}
...
if (mIsFullyExpanded.getAsBoolean()) {
    // 1) Sheet fully expands but keep dragging up -> switch to SCROLL_CONTENT.
    if ((draggingUp || !contentReachedTop) && isMovingTab) startContentScrolling(e2);
}
...
private void startContentScrolling(MotionEvent e) {
    // Inject an ACTION_DOWN to content view to make it initiate the content scroll.
    MotionEvent down = MotionEvent.obtain(e);
    down.setAction(MotionEvent.ACTION_DOWN);
    mState = GestureState.SCROLL_CONTENT;
    assumeNonNull(assumeNonNull(mTab.get()).getContentView()).onTouchEvent(down);
}
```

Look closely at what this native state machine does to web gesture recognizers:
1. **Steep vertical drags (`|dy / dx| >= 2.0`) are intercepted by the sheet (`GestureState.DRAG_TAB`)** when pulling up from the peeked state (expanding the sheet) or when pulling down after `isContentScrolledToTop()` becomes `true` (shrinking/dismissing the sheet—directly colliding with web pull-to-refresh and top-of-page canvas drags!).
2. **Mid-drag handoff synthesizes a phantom `ACTION_DOWN`:** If the user drags upward to expand the sheet and keeps dragging after the sheet hits 100% height, `startContentScrolling()` (`L155-160`) **fabricates a brand-new `MotionEvent.ACTION_DOWN` mid-finger-contact** and injects it into `ContentView.onTouchEvent()`, starting a web `pointerdown` stream at a high velocity mid-screen without the user ever lifting their finger!
3. **Horizontal drags (`slope < 2.0`)** pass through safely to web carousels unless the drag already entered `GestureState.DRAG_TAB`.

---

### 29.3.3 Trusted Web Activities (TWA)

Trusted Web Activities (`androidx.browser.trusted`) launch a verified origin full-screen inside the user's Chrome browser engine **without any URL bar or Custom Tab toolbar** (verification requires matching SHA-256 signing fingerprints in `https://<origin>/.well-known/assetlinks.json`).

- **No Host ViewGroup Interception:** Because the TWA runs as a top-level full-screen Chrome Activity, there is no parent `ViewPager` or `SwipeRefreshLayout` stealing touches; web `touch-action`, `overscroll-behavior`, WebAuthn, Payment Request, and Chrome cookies work with full fidelity.
- **Android Predictive Back & Edge Gesture Navigation (Android 13–16):**
  - On Android 10+ gesture navigation, inward swipes from the **left or right screen edges** trigger System Back. With **Predictive Back** (introduced in Android 13 API 33, opt-in via `android:enableOnBackInvokedCallback="true"`, enabled by default for apps targeting Android 16 API 36; see [Android Developers: Ensure compatibility with gesture navigation](https://developer.android.com/develop/ui/views/touch-and-input/gestures/gesturenav)), dragging inward from either horizontal edge previews the previous web history entry or home screen—cancelling web gestures starting near the horizontal edges (`pointercancel`).
  - While native Android views can call `View.setSystemGestureExclusionRects()` (capped by Android at `200dp` vertical height per edge), **web pages inside a TWA cannot call `setSystemGestureExclusionRects()` directly**; interactive horizontal sliders/drawers must remain inset from the left/right edges.
  - Bottom home/quick-switch gestures (`WindowInsets.getMandatorySystemGestureInsets()`) **cannot be excluded by any app** (except temporarily in Android immersive full-screen mode where the first upward swipe reveals system bars).

---

## 29.4 Mobile Hybrid Bridges (Capacitor / Cordova / Ionic / React Native WebView)

Hybrid mobile shells wrap `WKWebView` (iOS) and `android.webkit.WebView` (Android) inside a native Activity/ViewController and layer JS-to-native plugins on top. Because hybrid apps impersonate native UI—full-bleed headers, bottom tab bars, edge-swipe stacks, and keyboard-docked composers—they expose every interaction edge case between native OS insets, soft keyboards, and WebView scroll hierarchies.

### 29.4.1 Safe-Area Insets & Android 15 (API 35) / Android 16 (API 36) Mandatory Edge-to-Edge

Starting with **Android 15 (API 35)** (and continuing with Android 16 API 36, where the temporary `windowOptOutEdgeToEdgeEnforcement` escape hatch is removed), Android enforces edge-to-edge rendering for all apps targeting SDK 35+. Without explicit inset handling, the hybrid WebView slides underneath the system status bar, camera cutout, bottom gesture navigation bar, and software keyboard—making top/bottom touch targets unreachable or hijacked by system gestures.

This triggered a multi-layer breakage tracked across [`ionic-team/capacitor#7804`](https://github.com/ionic-team/capacitor/issues/7804), [`#7908`](https://github.com/ionic-team/capacitor/issues/7908), and [`#8416`](https://github.com/ionic-team/capacitor/issues/8416):

1. **Android System WebView `< 140` did not populate CSS `env(safe-area-inset-*)` correctly** ([Chromium Issue 40699457](https://issues.chromium.org/issues/40699457)). Even with `<meta name="viewport" content="viewport-fit=cover">`, `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` returned `0px` on older WebView builds despite the app drawing behind system bars!
2. **Android System WebView `>= 139` introduced native IME viewport shrinking**, automatically shrinking the WebView's `visualViewport` whenever `WindowInsetsCompat.Type.ime()` is forwarded—causing double-padding or unwanted vertical page panning if a hybrid keyboard plugin *also* resizes the layout.

Inspecting Capacitor's built-in [`android/capacitor/src/main/java/com/getcapacitor/plugin/SystemBars.java`](https://github.com/ionic-team/capacitor/blob/3b5896e0b3ebeaa470aefd26cd1e92ae76049479/android/capacitor/src/main/java/com/getcapacitor/plugin/SystemBars.java) (`3b5896e0b3`) shows how modern Capacitor negotiates all three layers:

```java
// android/capacitor/src/main/java/com/getcapacitor/plugin/SystemBars.java:38-44, 253-316
static final String INSETS_HANDLING_CSS = "css";
static final String INSETS_HANDLING_DISABLE = "disable";
static final String INSETS_HANDLING_NATIVE = "native";

// https://issues.chromium.org/issues/40699457
private static final int WEBVIEW_VERSION_WITH_SAFE_AREA_FIX = 140;
...
// Returning `WindowInsetsCompat.CONSUMED` breaks recalculation of safe area insets
// So we have to explicitly set insets to `0`
WindowInsetsCompat newInsets = withoutOverlayingKeyboard(
    new WindowInsetsCompat.Builder(insets).setInsets(
        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout(),
        Insets.of(0, 0, 0, 0)
    ), ...
).build();
injectSafeAreaCSS(newInsets);
return newInsets;
```

Key source-verified invariants from `SystemBars.java`:
- **`viewport-fit=cover` DOM probe (`L46-57, 97-105`):** On `onPageCommitVisible`, Capacitor executes JS inspecting the last `<meta name="viewport">` tag for `viewport-fit=cover` and calls `requestApplyInsets()`.
- **Three `insetsHandling` strategies (`L38-40, 283-316`):**
  - `"native"` (default): Applies native view margins/padding around the WebView unless `viewport-fit=cover` + WebView `>= 140` handles it natively.
  - `"css"`: Converts `systemBars() | displayCutout()` physical pixels to CSS pixels (rounding up so variables aren't 1px smaller than `env(safe-area-inset-*)`, `L323`) and injects `--safe-area-inset-top/right/bottom/left` onto `document.documentElement.style` via `evaluateJavascript()`.
  - `"disable"`: Leaves inset management to third-party plugins (e.g., `@capawesome/capacitor-android-edge-to-edge-support` or `@capgo/capacitor-edge-to-edge`).
- **`WindowInsetsCompat.CONSUMED` trap (`L253-260`):** Returning `WindowInsetsCompat.CONSUMED` from `OnApplyWindowInsetsListener` breaks subsequent safe-area recalculations on rotation/IME transitions; hosts must instead zero out handled inset types via `WindowInsetsCompat.Builder`.
- **IME double-shrink opt-out (`L270-280, 413-422`):** `withoutOverlayingKeyboard()` explicitly zeroes `WindowInsetsCompat.Type.ime()` and sets IME visibility to `false` before passing insets to WebView `>= 139`, and `getBottomInset()` subtracts `imeInsets.bottom` from `systemBarsInsets.bottom` so docked keyboards don't double-pad the bottom safe area while floating keyboards still clear the nav bar.
- **`Keyboard.resizeOnFullScreen` conflict (`L68-76`):** `SystemBars` explicitly logs a warning if `Keyboard.resizeOnFullScreen: true` is left in `capacitor.config.json` alongside `SystemBars` inset handling.

---

### 29.4.2 iOS `WKWebView` Keyboard Scroll & Accessory-Bar Bugs (`@capacitor/keyboard`)

On iOS, Capacitor's [`CAPBridgeViewController.swift:306-309`](https://github.com/ionic-team/capacitor/blob/3b5896e0b3ebeaa470aefd26cd1e92ae76049479/ios/Sources/Capacitor/CAPBridgeViewController.swift#L306-L309) initializes `WKWebView` with native-app defaults:

```swift
// ios/Sources/Capacitor/CAPBridgeViewController.swift:306-309
aWebView.scrollView.bounces = false
aWebView.scrollView.contentInsetAdjustmentBehavior = configuration.contentInsetAdjustmentBehavior
aWebView.allowsLinkPreview = configuration.allowLinkPreviews
aWebView.scrollView.isScrollEnabled = configuration.scrollingEnabled
```

Even with `bounces = false` and `isScrollEnabled = false`, focusing an `<input>` or `<textarea>` causes UIKit/WebKit to scroll `WKScrollView` upward to reveal the caret, pushing fixed headers off-screen and frequently desynchronizing DOM hit-test coordinates from rendered pixels after keyboard dismissal (requiring `resetScrollView` → `[scrollView setContentInset:UIEdgeInsetsZero]`).

Inspecting [`ionic-team/capacitor-keyboard@fd60164132`](https://github.com/ionic-team/capacitor-keyboard/blob/fd60164132e496cfb42a9bb1d8c1128adb9226bb/ios/Sources/KeyboardPlugin/Keyboard.m) (`Keyboard.m:207-416` and `README.md:385-392`) exposes the exact native implementation of all four resize modes and their gesture side effects:

| `KeyboardResize` Mode | Exact Native Mechanism (`Keyboard.m:325-366`) | Effect on `100vh` / `visualViewport` | Gesture & Hit-Testing Trade-Offs |
| --- | --- | --- | --- |
| **`body`** (`ResizeBody`) | Evaluates JS: `document.body.style.height = (windowHeight - keyboardHeight) + 'px'` (`L332, L349`) | `100vh` **does NOT shrink**; only `<body>` height shrinks | Leaves `position: fixed; bottom: 0` elements anchored to the full viewport (behind keyboard!) unless positioned inside `<body>` flex containers. |
| **`ionic`** (`ResizeIonic`) | Evaluates JS: `document.querySelector('ion-app').style.height = ...` (`L354`) | `100vh` **does NOT shrink**; only `<ion-app>` shrinks | Works only for Ionic Framework apps; no-op if `<ion-app>` is absent. |
| **`native`** (`ResizeNative`) | Resizes the native `WKWebView` frame directly: `[self.webView setFrame:CGRectMake(..., f.size.height - wf.origin.y - self.paddingBottom)]` (`L359`) | **`100vh`, `window.innerHeight`, and `visualViewport.height` ALL shrink** | Triggers full web layout reflow and `resize` events; keeps `position: fixed; bottom: 0` visible above keyboard, but animates after a `duration + 0.2s` delay (`L257`) causing brief jumpiness. |
| **`none`** (`ResizeNone`) | No frame or DOM height mutation (`default: break;`, `L362-363`) | Unchanged (`visualViewport` tracks keyboard only if OS adjusts) | Best for full-screen WebGL/canvas apps managing their own keyboard offset via `keyboardWillShow` (`keyboardHeight`) events. |

Three additional iOS `WKWebView` keyboard workarounds verified in `Keyboard.m`:
1. **Hiding the `< > Done` Form Accessory Bar (`setHideFormAccessoryBar:`, `L374-394`):** UIKit has no public `WKWebView` property to remove the iOS keyboard form accessory bar. Capacitor uses Objective-C runtime method swizzling (`class_getInstanceMethod` + `method_setImplementation` returning `nil` on `WKContentView`'s `inputAccessoryView`). Removing this `~44pt` bar prevents users from accidentally tapping `<`/`>` focus arrows (which force `WKScrollView` jumps) and reclaims vertical viewport space.
2. **Hard Scroll Lock (`setDisableScroll:`, `L398-416`):** Sets `webView.scrollView.scrollEnabled = NO`, assigns `webView.scrollView.delegate = self`, and clamps `[scrollView setContentOffset:CGPointZero]` inside `scrollViewDidScroll:`. **Warning:** Because this hijacks `scrollView.delegate`, it replaces Capacitor's `WebViewDelegationHandler` delegate while active, and requires all scrolling to live inside an inner CSS scroll container (`overflow-y: auto`) rather than the document root!
3. **iPad Stage Manager & QuickType Bar Filtering (`L237-255`):** On iPadOS Stage Manager windows, keyboard height must be computed relative to `webView.convertRect(... toCoordinateSpace: screen.coordinateSpace)` rather than raw `UIKeyboardFrameEndUserInfoKey`; and when an external hardware keyboard is attached, iOS fires `UIKeyboardWillShow` for the tiny floating QuickType/shortcut bar, which `shouldIgnoreResizeForHeight:` (`L251-255`) filters out to prevent spurious viewport collapses.

---

### 29.4.3 `react-native-webview` Native `ScrollView` & `GestureHandlerRootView` Conflicts

When a React Native app embeds `<WebView>` (`react-native-webview`) inside a native `<ScrollView>`, `<FlatList>`, bottom sheet (`@gorhom/bottom-sheet`), or React Navigation stack (`react-native-gesture-handler` / `GestureHandlerRootView`), native touch arbitration breaks down differently on Android vs. iOS. Inspecting [`react-native-webview@7b70587c0c`](https://github.com/react-native-webview/react-native-webview/commit/7b70587c0cacb285f840a2eda9d74f9621a7f142) exposes the exact mechanics:

#### 1. Android: The `nestedScrollEnabled` Binary Trap

Look at [`packages/react-native-webview/android/src/main/java/com/reactnativecommunity/webview/RNCWebView.java:81, 197-202`](https://github.com/react-native-webview/react-native-webview/blob/7b70587c0cacb285f840a2eda9d74f9621a7f142/packages/react-native-webview/android/src/main/java/com/reactnativecommunity/webview/RNCWebView.java#L197-L202):

```java
// packages/react-native-webview/android/src/main/java/com/reactnativecommunity/webview/RNCWebView.java:81, 197-202
protected boolean nestedScrollEnabled = false;
...
public boolean onTouchEvent(MotionEvent event) {
    if (this.nestedScrollEnabled) {
        requestDisallowInterceptTouchEvent(true);
    }
    return super.onTouchEvent(event);
}
```

- **When `nestedScrollEnabled={false}` (default):** Any parent React Native `<ScrollView>`, `PagerView`, or `GestureHandlerRootView` intercepts vertical/horizontal pans directly out from under the Android WebView (`ACTION_CANCEL` → `pointercancel`). Web canvases, carousels, and scrollable divs become completely unusable.
- **When `nestedScrollEnabled={true}`:** `RNCWebView.onTouchEvent()` **unconditionally calls `requestDisallowInterceptTouchEvent(true)` on every `MotionEvent`**, and **never overrides `onOverScrolled()`** to release interception at scroll boundaries! Consequently, the WebView monopolizes all touches and the outer React Native `<ScrollView>` can **never** scroll or pull-to-refresh when the finger starts on the WebView.
- **Other Android Props ([`RNCWebViewManager.kt:579-649`](https://github.com/react-native-webview/react-native-webview/blob/7b70587c0cacb285f840a2eda9d74f9621a7f142/packages/react-native-webview/android/src/main/java/com/reactnativecommunity/webview/RNCWebViewManager.kt#L579-L649)):**
  - `overScrollMode`: Maps `"always"`, `"content"`, `"never"` onto `View.setOverScrollMode()` (controls Android stretch/glow overscroll effect).
  - `setBuiltInZoomControls`: **Defaults to `true`** in `react-native-webview` (opposite of raw Android `AwSettings` default `false`!), paired with `setDisplayZoomControls` defaulting to `false`. Set `setBuiltInZoomControls={false}` if you want to prevent host-level pinch-to-zoom on Android WebView.

#### 2. iOS: `bounces`, `allowsBackForwardNavigationGestures` & `GestureHandlerRootView`

Verified in [`packages/react-native-webview/apple/RNCWebViewImpl.m:163-186, 526-578, 997, 1662-1666`](https://github.com/react-native-webview/react-native-webview/blob/7b70587c0cacb285f840a2eda9d74f9621a7f142/packages/react-native-webview/apple/RNCWebViewImpl.m#L526-L548):

```objc
// packages/react-native-webview/apple/RNCWebViewImpl.m:163, 186, 526-548
_bounces = YES;
_decelerationRate = UIScrollViewDecelerationRateNormal;
...
//For UIRefreshControl to work correctly, the bounces should always be true
_webView.scrollView.bounces = _pullToRefreshEnabled || _bounces;
_webView.allowsBackForwardNavigationGestures = _allowsBackForwardNavigationGestures;
_webView.scrollView.contentInsetAdjustmentBehavior = _savedContentInsetAdjustmentBehavior; // default: "never"
```

- **Forced Bounce Coupling (`L527, L1666`):** Setting `bounces={false}` is **silently ignored** if `pullToRefreshEnabled={true}` is also set, because UIKit's `UIRefreshControl` requires `scrollView.bounces == YES`.
- **Edge-Swipe Collision with React Navigation:** Enabling `allowsBackForwardNavigationGestures={true}` installs `WKWebView`'s `UIScreenEdgePanGestureRecognizer`, which directly competes with React Navigation's native stack pop gesture (`UINavigationController.interactivePopGestureRecognizer` / `GestureHandlerRootView` edge pan). Either the wrong history stack pops, or both recognizers cancel web left-edge drags.
- **`contentInsetAdjustmentBehavior` Defaults to `"never"`:** Unlike raw `WKWebView` (`.automatic`), `react-native-webview` defaults `contentInsetAdjustmentBehavior` to `"never"`, meaning safe areas must be applied by React Native's `<SafeAreaView>` wrapper or CSS `env(safe-area-inset-*)` + `viewport-fit=cover`.

---

## 29.5 Desktop Embedded Runtimes (Electron, Microsoft `WebView2`, Tauri / `WRY`)

Desktop hybrid runtimes introduce a completely different class of gesture traps: OS non-client window hit-testing (`HTCAPTION` / `app-region: drag`), multi-monitor DPI coordinate drift, default-disabled pinch zoom, macOS native gesture hooks, Win32 `WM_POINTER` vs. `DirectManipulation` routing, and—in Tauri—**four incompatible rendering engines inside a single cross-platform app**.

### 29.5.1 Electron (`electron/electron`)

#### 1. `-webkit-app-region: drag` (`app-region: drag`) — The Non-Client Pointer Blackout

Frameless Electron windows (`frame: false` or `titleBarStyle: 'hidden'`) declare draggable custom titlebars using CSS `app-region: drag` (legacy alias `-webkit-app-region: drag`). Inspecting [`shell/browser/api/electron_api_web_contents_view.cc:294-322`](https://github.com/electron/electron/blob/d68d43e19e9024127e0ad4d327b2db755a77053f/shell/browser/api/electron_api_web_contents_view.cc#L294-L322) and [`shell/browser/native_window_mac.mm:1722-1733`](https://github.com/electron/electron/blob/d68d43e19e9024127e0ad4d327b2db755a77053f/shell/browser/native_window_mac.mm#L1722-L1733) shows why draggable regions break DOM events so completely:

```cpp
// shell/browser/api/electron_api_web_contents_view.cc:294-322
int WebContentsViewHost::NonClientHitTest(const gfx::Point& point) {
  ...
  if (auto* web_contents = GetLiveWebContents()) {
    auto* contents_view = inspectable_view->GetContentsView();
    gfx::Point local_point(point);
    views::View::ConvertPointFromWidget(contents_view, &local_point);
    SkRegion* region = web_contents->draggable_region();
    if (region) {
      ...
      const bool hit = region->contains(local_point.x(), local_point.y());
      if (hit)
        return HTCAPTION;
    }
  }
  return HTNOWHERE;
}
```

Whenever Blink paints/layouts elements with `app-region: drag` (minus descendants with `app-region: no-drag`), the renderer sends a union of rectangles (`SkRegion`) over IPC to the Electron main process. On every OS hit-test (`WM_NCHITTEST` on Windows, `FrameViewNonClientHitTest` on macOS):
- If the cursor lies inside `draggable_region()`, Electron returns **`HTCAPTION`**—telling the OS window manager that the pixel belongs to the **OS non-client titlebar**.
- **Consequence ([`docs/tutorial/custom-window-interactions.md:10-62`](https://github.com/electron/electron/blob/d68d43e19e9024127e0ad4d327b2db755a77053f/docs/tutorial/custom-window-interactions.md#L10-L62)):** The OS intercepts pointer input **before Blink ever sees it**. All `pointerdown`, `pointermove`, `pointerup`, `click`, `mouseenter`/`mouseleave`, `contextmenu`, and custom CSS `cursor` values are **completely swallowed** inside `app-region: drag` (long-standing issues [`electron/electron#1354`](https://github.com/electron/electron/issues/1354) and [`#5723`](https://github.com/electron/electron/issues/5723)).
- **Mandatory Rules & Platform Quirks:**
  1. **Explicitly carve out controls:** Every button, tab, search input, or slider overlapping a draggable titlebar **must** declare `app-region: no-drag;` (and `-webkit-app-region: no-drag;`) and draggable containers should set `user-select: none;` to stop text-selection races.
  2. **Built-in visual debugger:** Set environment variable `ELECTRON_DEBUG_DRAGGABLE_REGIONS=1` (unpackaged dev builds, [`docs/api/environment-variables.md`](https://electronjs.org/docs/latest/api/environment-variables)) to overlay translucent red rectangles showing the *main-process* `SkRegion` actually used for hit-testing (yellow tints highlight newly updated rects—exposing IPC lag during CSS transitions!).
  3. **Right-click & double-click quirks:** On Windows, right-clicking an `HTCAPTION` region emits `WM_NCRBUTTONUP`, popping up the native Win32 system window menu (`Restore / Move / Size / Close`) instead of DOM `contextmenu`. Double-clicking an `HTCAPTION` region triggers OS maximize/restore—which historically broke or lacked Windows 11 snap/maximize animations in frameless configurations ([`electron/electron#33845`](https://github.com/electron/electron/issues/33845), [`#33152`](https://github.com/electron/electron/issues/33152)).
  4. **Touch drag inside `app-region: drag`:** Because `HTCAPTION` is routed through Windows non-client mouse/touch caption synthesis, single-finger touch dragging in frameless `app-region: drag` headers behaves inconsistently across Windows touch digitizers and does not deliver DOM `pointerdown`/`pointermove` fallback; avoid placing touch-critical controls near draggable edges.
  5. **Per-Monitor DPI scaling:** Frameless windows straddling mixed-DPI monitors have historical window-bounds and hit-test coordinate drift ([`electron/electron#10862`](https://github.com/electron/electron/issues/10862)).

#### 2. `webFrame.setVisualZoomLevelLimits(minimumLevel, maximumLevel)` — Pinch Zoom Is OFF by Default

A widely misunderstood Electron default verified directly in [`docs/api/web-frame.md:87-112`](https://github.com/electron/electron/blob/d68d43e19e9024127e0ad4d327b2db755a77053f/docs/api/web-frame.md#L87-L112) (added in [PR `#8041`](https://github.com/electron/electron/pull/8041)):

```js
// Visual (pinch-to-zoom) is DISABLED by default in Electron — equivalent to (1, 1)!
// To ENABLE pinch-to-zoom on touchscreens and trackpads, preload/renderer must opt in:
webFrame.setVisualZoomLevelLimits(1, 3)

// To explicitly enforce disabled pinch-to-zoom (e.g. for custom canvas zoom engines):
webFrame.setVisualZoomLevelLimits(1, 1)
```

- **Critical nuance (`web-frame.md:108-112`):** `setVisualZoomLevelLimits` controls **only** pinch-to-zoom visual viewport scaling (touchscreen pinch and trackpad `ctrlKey + wheel` pinch). It does **not** disable `Cmd/Ctrl + +/-/0` layout zoom shortcuts—those are governed separately by the `'zoomIn'`, `'zoomOut'`, and `'resetZoom'` `MenuItem` roles in the application menu!

#### 3. macOS `BrowserWindow` Gesture Events & The Electron 23 Removal

Many outdated guides still recommend listening to `scroll-touch-begin`, `scroll-touch-end`, and `scroll-touch-edge` on Electron's `BrowserWindow`. Checking [`docs/breaking-changes.md:2064-2085`](https://github.com/electron/electron/blob/d68d43e19e9024127e0ad4d327b2db755a77053f/docs/breaking-changes.md#L2064-L2085), [`docs/api/browser-window.md:558-598`](https://github.com/electron/electron/blob/d68d43e19e9024127e0ad4d327b2db755a77053f/docs/api/browser-window.md#L558-L598), and [`docs/api/web-contents.md:710-725`](https://github.com/electron/electron/blob/d68d43e19e9024127e0ad4d327b2db755a77053f/docs/api/web-contents.md#L710-L725) shows the current reality:

- **Removed in Electron 23.0.0:** `BrowserWindow` events `scroll-touch-begin`, `scroll-touch-end`, and `scroll-touch-edge` were deprecated in Electron 22 and **removed in Electron 23.0.0**. Migrate to `webContents.on('input-event', ...)` (added in [PR `#35531`](https://github.com/electron/electron/pull/35531)):
  ```js
  // Replacement in Electron >= 23 (docs/breaking-changes.md:2077-2083)
  win.webContents.on('input-event', (_, event) => {
    if (event.type === 'gestureScrollBegin') { /* ... */ }
    else if (event.type === 'gestureScrollUpdate') { /* ... */ }
    else if (event.type === 'gestureScrollEnd') { /* ... */ }
  })
  ```
- **Still active on macOS `BrowserWindow`:**
  - `swipe` ([PR `#4843`](https://github.com/electron/electron/pull/4843), `browser-window.md:558-578`): Emits `'up' | 'right' | 'down' | 'left'` on 3-finger trackpad swipes—**only** if the user enabled the legacy macOS Trackpad preference *"Swipe between pages: Swipe with two or three fingers"* (disabled by default on modern macOS!).
  - `rotate-gesture` ([PR `#19294`](https://github.com/electron/electron/pull/19294), `browser-window.md:580-598`): Emits continuous trackpad rotation delta in degrees (positive = counter-clockwise, ending with a final `0` event), exposing macOS trackpad rotation that standard web DOM events still lack.

#### 4. `touch-action` & Windows Touchscreen / Precision Touchpad `DirectManipulation`

Because Electron embeds Chromium's Aura/Win32 widget layer directly (see **Section 17** and **Section 26**):
- **Windows Touchscreens** arrive via `WM_POINTER` (`kPointerEventsForTouch`, enabled by default in Chromium `ui/base/ui_base_features.cc`), produce `PointerEvent` (`pointerType: "touch"`), and fully honor CSS `touch-action` (`none`, `pan-x`, `pan-y`, `pinch-zoom`).
- **Windows Precision Touchpads (PTP)** route through Windows **`DirectManipulation`** (`kPrecisionTouchpad`), translating 2-finger pans into smooth `wheel` events and 2-finger pinches into `wheel` + `ctrlKey: true` events (`pointerType` is never `"touch"` and `touch-action` does **not** gate trackpad scroll/pinch!). Note that disabling Electron's visual zoom via `setVisualZoomLevelLimits(1, 1)` blocks the browser's default page-scale zoom on pinch while still allowing web JS to listen to `wheel` (`{ passive: false }`, `e.ctrlKey`) for custom canvas zoom!

---

### 29.5.2 Microsoft `WebView2` (`MicrosoftEdge/WebView2Feedback`)

Microsoft Edge `WebView2` embeds the Evergreen (or Fixed-Version) Chromium Edge runtime inside Win32 C++, .NET (WPF/WinForms), WinUI 3, Flutter Windows, and Tauri apps.

#### 1. Verified `ICoreWebView2Settings` COM Interface Hierarchy

WebView2 distributes gesture and browser-behavior flags across versioned COM interfaces. Verified directly against [`MicrosoftEdge/WebView2Samples/SampleApps/WebView2APISample/SettingsComponent.cpp`](https://github.com/MicrosoftEdge/WebView2Samples/blob/e0f1def59f6e1189ec736b64483915a761c59d45/SampleApps/WebView2APISample/SettingsComponent.cpp#L27-L95) (`e0f1def59f`) and [`tauri-apps/wry/src/webview2/mod.rs:680-715`](https://github.com/tauri-apps/wry/blob/eb9c719f957bb43c5d5507647ee56ebde6d76801/src/webview2/mod.rs#L680-L715):

| COM Interface | Property | Default | Gesture & UX Behavior (Verified via `WebView2Feedback`) |
| --- | --- | --- | --- |
| **`ICoreWebView2Settings`** (base, `L59, L67`) | `IsZoomControlEnabled` | `TRUE` | Gates **only** `Ctrl+Wheel` and `Ctrl +/-/0` zoom controls. **Does NOT block touchscreen pinch-to-zoom!** (Track: [`WebView2Feedback#459`](https://github.com/MicrosoftEdge/WebView2Feedback/issues/459)). |
| **`ICoreWebView2Settings`** (`L59, L838`) | `IsBuiltInErrorPageEnabled` | `TRUE` | Controls whether Edge renders built-in network error pages vs. letting the host handle failed loads. |
| **`ICoreWebView2Settings3`** (`wry:694`) | `AreBrowserAcceleratorKeysEnabled` | `TRUE` | Gates browser keyboard shortcuts (`F5`, `Ctrl+P`, `Ctrl+F`, etc.; note runtime 120 Win32 bug [`#4278`](https://github.com/MicrosoftEdge/WebView2Feedback/issues/4278)). |
| **`ICoreWebView2Settings4`** (`L82-85`) | `IsGeneralAutofillEnabled`, `IsPasswordAutosaveEnabled` | `TRUE` | Controls Edge autofill popups over `<input>` fields (autofill overlays can intercept taps/touches near form controls). |
| **`ICoreWebView2Settings5`** (`L89-90, L816`) | **`IsPinchZoomEnabled`** | `TRUE` | **The actual touchscreen & Precision Touchpad pinch-to-zoom gate** (added in response to [`#459`](https://github.com/MicrosoftEdge/WebView2Feedback/issues/459) and [`#606`](https://github.com/MicrosoftEdge/WebView2Feedback/issues/606)). Setting `FALSE` disables native page pinch-zoom at the host level. |
| **`ICoreWebView2Settings6`** (`L94-95, L948`) | **`IsSwipeNavigationEnabled`** | `TRUE` | Gates **horizontal touchscreen/touchpad overscroll back/forward navigation** (added after [`#606`](https://github.com/MicrosoftEdge/WebView2Feedback/issues/606)). Must be set `FALSE` in kiosk/canvas apps so edge-less horizontal swipes don't navigate away! |
| **`ICoreWebView2Settings9`** (`L1352-1368`) | **`IsNonClientRegionSupportEnabled`** | `FALSE` | Enables CSS `app-region: drag` / `no-drag` (Windows WebView2 equivalent of Electron's draggable regions; enabled by default in WRY at `wry/src/webview2/mod.rs:712`). **Open limitation:** Dragging windows via **direct touchscreen touch** on CSS drag regions remains an open request ([`WebView2Feedback#2243`](https://github.com/MicrosoftEdge/WebView2Feedback/issues/2243)). |

#### 2. Win32 / WinUI `HWND` Hosting vs. Visual (`ICoreWebView2CompositionController`) Hosting

WebView2 supports two fundamentally different Windows hosting topologies with major touch/pointer consequences:

1. **Windowed Hosting (`ICoreWebView2Controller` — child `HWND`):**
   - WebView2 creates its own child Win32 `HWND` (`Chrome_WidgetWin_*`) that directly receives OS `WM_POINTER` and `DirectManipulation` messages.
   - **Quirks:**
     - **Swallows `WM_TOUCH`:** Parent hosts expecting legacy `WM_TOUCH` notifications receive nothing ([`WebView2Feedback#3015`](https://github.com/MicrosoftEdge/WebView2Feedback/issues/3015)).
     - **Airspace problem:** Native WPF/Win32 controls cannot be transparently overlaid on top of the child `HWND` without blocking/clipping ([`WebView2Feedback#286`](https://github.com/MicrosoftEdge/WebView2Feedback/issues/286)).
     - **Multi-WebView2 simultaneous multi-touch cross-contamination:** Hosting two WebView2 controls in one window for dual-user touch tables causes touch pointers aimed at one WebView2 to bleed into the sibling WebView2 ([`WebView2Feedback#5371`](https://github.com/MicrosoftEdge/WebView2Feedback/issues/5371)).
     - **Per-Monitor V2 DPI Awareness:** Hosts without `DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2` suffer mismatched `ICoreWebView2Controller::put_Bounds()` rectangles and pointer hit-test offset drift when dragged between 100% and 150%/200% displays.
2. **Visual / Composition Hosting (`ICoreWebView2CompositionController`):**
   - Used by WinUI 3, DirectComposition apps, and Flutter Windows (`CreateCoreWebView2CompositionController` + `put_RootVisualTarget`).
   - Because WebView2 has **no child `HWND` receiving OS input**, the host app's parent `HWND` receives all raw `WM_POINTER` / `WM_MOUSE*` messages, translates every touch/pen packet into an `ICoreWebView2PointerInfo` COM object, and manually forwards it via [`ICoreWebView2CompositionController::SendPointerInput(COREWEBVIEW2_POINTER_EVENT_KIND, pointerInfo)`](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2compositioncontroller) (or `SendMouseInput`).
   - **Critical Pitfalls:** Any missing pointer field in `ICoreWebView2PointerInfo` (`PointerId`, `PixelLocationRaw`, `PenPressure`, `PenTiltX/Y`, `TouchContact`) silently degrades web `PointerEvent` fidelity (pressure = `0.5`, contact width/height = `1`, or broken multi-touch tracking). Furthermore, forwarding `SendPointerInput`/`SendMouseInput` from a non-WebView2 host window triggers focus-stealing `blur`→`focus` thrashing inside the web page ([`WebView2Feedback#4944`](https://github.com/MicrosoftEdge/WebView2Feedback/issues/4944)).

---

### 29.5.3 Tauri (`tauri-apps/wry` & `tauri-apps/tauri`)

#### 1. Four Completely Different Browser Engines in One Cross-Platform App

Unlike Electron (which ships one pinned Chromium binary across Windows, macOS, and Linux), Tauri's WebView abstraction crate [`tauri-apps/wry`](https://github.com/tauri-apps/wry) binds to **each platform's OS WebView**:

| Target OS | WRY Backend | Source File (`tauri-apps/wry@eb9c719f95`) | Gesture Parity Traps |
| --- | --- | --- | --- |
| **macOS & iOS** | Apple `WKWebView` | `src/wkwebview/mod.rs:584, 1054` | Uses Cocoa `WKWebView`; `setAllowsBackForwardNavigationGestures`; Apple `GestureEvent` & rubber-banding; no `wheel + ctrlKey` synthetic pinch (unless Safari/WebKit path). |
| **Windows** | Microsoft `WebView2` (Chromium) | `src/webview2/mod.rs:680-715` | Chromium Pointer Events, `WM_POINTER`, `DirectManipulation`; WRY explicitly wires `Settings5::SetIsPinchZoomEnabled(zoom_hotkeys_enabled)`, `Settings6::SetIsSwipeNavigationEnabled`, and **`Settings9::SetIsNonClientRegionSupportEnabled(true)`**. |
| **Android** | `android.webkit.WebView` | `src/android/mod.rs` | Android `AwContents` / Trichrome WebView quirks (§29.3). |
| **Linux** | **`WebKitGTK`** (`webkit2gtk-4.1`, GTK3/GTK4, X11 & Wayland) | `src/webkitgtk/mod.rs:448, 861` | **Completely separate gesture engine from Cocoa WebKit!** See deep dive below. |

#### 2. Linux `WebKitGTK` Touch, Pinch, Wayland (`wl_touch`) & Scroll Quirks

Developers often assume Tauri on Linux behaves like macOS `WKWebView` because both are "WebKit." Inspecting WebKit's GTK port at [`Source/WebKit/UIProcess/API/gtk/WebKitWebViewBase.cpp:1927-2476`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebKit/UIProcess/API/gtk/WebKitWebViewBase.cpp#L1927-L2476) proves otherwise—WebKitGTK runs its own GTK-level gesture stack over GDK (`wl_touch` on Wayland, XInput2 on X11):

```cpp
// Source/WebKit/UIProcess/API/gtk/WebKitWebViewBase.cpp:2193-2213
static void webkitWebViewBaseZoomChanged(WebKitWebViewBase* webViewBase, gdouble scale, GtkGesture* gesture)
{
    WebKitWebViewBasePrivate* priv = webViewBase->priv;
    if (priv->pageGrabbedTouch)
        return;

    // A pinch that can't zoom is still claimed, so that it doesn't end in a tap or a drag.
    gtk_gesture_set_state(gesture, GTK_EVENT_SEQUENCE_CLAIMED);
    if (!touchActionsAllowPinchZoom(priv->touchActions))
        return;

    ViewGestureController* controller = webkitWebViewBaseViewGestureController(webViewBase);
    if (!controller)
        return;
    ...
    controller->setMagnification(scale, origin);
}
```

Four source-verified Linux `WebKitGTK` / `WRY` traps:
1. **Unblockable Host-Level Pinch-to-Zoom & GTK Gesture Claiming:** `WebKitWebViewBase` attaches a `GtkGestureZoom` (`gtk_gesture_zoom_new()`, `L2468-2476`). Even when CSS `touch-action` forbids pinch zoom (`!touchActionsAllowPinchZoom(priv->touchActions)`), `webkitWebViewBaseZoomChanged` **still claims the GTK touch sequence (`GTK_EVENT_SEQUENCE_CLAIMED`, `L2200`)** so it won't fall through to GTK tap/drag, and unless the web page actively prevents default on `touchstart` (`priv->pageGrabbedTouch`), GTK intercepts multi-touch pinches and long-press context menus. Unlike Windows WebView2 (`SetIsPinchZoomEnabled(false)`), **Tauri/WRY currently provides no host configuration flag to disable WebKitGTK pinch-to-zoom on Linux touchscreens** (open issues [`tauri-apps/tauri#13115`](https://github.com/tauri-apps/tauri/issues/13115) and [`tauri-apps/wry#544`](https://github.com/tauri-apps/wry/issues/544))!
2. **Separate `TouchActionPanFilter` (`L2327-2384`):** WebKitGTK filters pan axes in GTK UIProcess code (`priv->touchActionPanFilter`) rather than iOS `WKScrollView`, and sets `priv->touchActions = TouchAction::Auto` on each fresh `GDK_TOUCH_BEGIN` (`L1944`), creating edge-case timing differences when multi-touch points land asynchronously on Wayland `wl_touch`.
3. **GTK3 Touchpad Scroll Distance Deficit (`wry#1948`):** On Linux GTK3 (`webkit2gtk-4.1`), two-finger touchpad scrolling in WRY/Tauri moves **2–3× less distance** than native GTK3 apps and Chromium on the same machine while delivering ~4 wheel events per frame ([`tauri-apps/wry#1948`](https://github.com/tauri-apps/wry/issues/1948)).
4. **Wayland Scaling, Bounds & Pointer Lock Gaps:** Fractional/integer Wayland scaling causes resize blur/bounds misalignment ([`tauri-apps/wry#1727`](https://github.com/tauri-apps/wry/issues/1727), [`tauri-apps/tauri#14590`](https://github.com/tauri-apps/tauri/issues/14590)), mispositioned context menus ([`tauri-apps/tauri#13608`](https://github.com/tauri-apps/tauri/issues/13608)), and broken Pointer Lock on Linux/macOS WRY ([`tauri-apps/wry#445`](https://github.com/tauri-apps/wry/issues/445)).

#### 3. `data-tauri-drag-region` (`drag.js`) vs. Native `app-region: drag`

Because `WKWebView` (macOS) and `WebKitGTK` (Linux) have no native equivalent to Chromium's CSS `app-region: drag` / `HTCAPTION`, Tauri implements frameless window dragging by injecting [`crates/tauri/src/window/scripts/drag.js`](https://github.com/tauri-apps/tauri/blob/96a0dd9315733607d6f2b2c7c5a2ee8150a110f2/crates/tauri/src/window/scripts/drag.js) (`96a0dd9315`) into every page:

```js
// crates/tauri/src/window/scripts/drag.js (tauri-apps/tauri@96a0dd9315)
document.addEventListener('mousedown', (e) => {
  if (
    e.button === 0
    && (e.detail === 1 || e.detail === 2)
    && isDragRegion(e.composedPath())
  ) {
    if (osName === 'macos' && e.detail === 2) {
      initialX = e.clientX; initialY = e.clientY;
      return; // macOS maximizes on mouseup if cursor didn't move (tauri#8306)
    }
    e.preventDefault();
    e.stopImmediatePropagation(); // fix tauri#2549
    const cmd = e.detail === 2 ? 'internal_toggle_maximize' : 'start_dragging';
    window.__TAURI_INTERNALS__.invoke('plugin:window|' + cmd);
  }
});
```

Comparing Tauri's `data-tauri-drag-region` against Electron's native `app-region: drag` reveals critical pointer differences:

| Behavior | Electron `app-region: drag` (Native `HTCAPTION`) | Tauri `data-tauri-drag-region` (`drag.js` DOM Listener) |
| --- | --- | --- |
| **Event Interception Layer** | OS Non-Client Hit-Test (`WM_NCHITTEST` / AppKit) *before* Blink | DOM `document` bubble-phase **`mousedown`** listener inside WebView |
| **Interactive Child Controls** | **All blocked** unless explicitly marked `app-region: no-drag` | Automatically excluded via `isClickableElement()` (`A`, `BUTTON`, `INPUT`, `SELECT`, `TEXTAREA`, `LABEL`, `SUMMARY`, `contenteditable`, `tabindex`, ARIA interactive roles) or `data-tauri-drag-region="false"` |
| **Subtree Propagation** | Inherited by rect union unless carved out | Bare `data-tauri-drag-region` / `"true"` matches **direct clicks only** (`el === composedPath[0]`); use `data-tauri-drag-region="deep"` for subtree dragging! |
| **Touchscreen Window Drag** | Routed via OS non-client hit-test (Windows touch quirks) | **DOES NOT WORK via direct touch!** `drag.js` binds ONLY to `mousedown`, which browsers do not emit during an active finger drag (only synthesized post-tap)! |
| **Pointer & Focus Side Effects** | Swallows `pointer*`, `click`, `contextmenu`, CSS `cursor` (`electron#1354`, `#5723`) | Calls `e.preventDefault(); e.stopImmediatePropagation()` on `mousedown`; OS `startDragging()` capture can cause focus toggling and swallowed `mouseup` events ([`tauri#10767`](https://github.com/tauri-apps/tauri/issues/10767)) |
| **macOS Double-Click Maximize** | Handled natively by AppKit titlebar frame | Deferred to `mouseup` verifying `clientX === initialX && clientY === initialY` ([`tauri#8306`](https://github.com/tauri-apps/tauri/issues/8306)) |

---

## 29.6 Detection, Workarounds & Host-to-Web Testing Checklist

### 29.6.1 Reliable 2026 Container Detection (Avoiding Rotted Heuristics)

Legacy WebView detection snippets fail in production in 2026 for two documented reasons ([Oct 2026 UA audit](https://dev.to/abdullah_afzal/how-to-detect-in-app-browsers-instagram-tiktok-facebook-1a31)):
1. **iOS `!Safari/` heuristic has rotted:** Modern Instagram, TikTok, and Snapchat iOS `WKWebView` UAs now append `Safari/604.1` (or `(like Safari/...)`), causing `!/Safari\//.test(ua)` to report false negatives.
2. **Android `; wv)` heuristic has rotted:** Current Facebook for Android no longer includes the `; wv)` WebView token in its User-Agent string.

Always check **runtime bridge globals** and **explicit app UA tokens first**, treating generic WebView heuristics strictly as a fallback:

```ts
export interface EmbeddedContainerInfo {
  isEmbedded: boolean;
  runtime:
    | 'electron'
    | 'tauri'
    | 'capacitor'
    | 'react-native-webview'
    | 'ios-standalone-pwa'
    | 'social-iab'
    | 'generic-webview'
    | 'standalone-browser';
  app: string | null;
  engineHint: 'webkit-ios' | 'webkit-gtk' | 'chromium' | 'xweb' | 'unknown';
}

export function detectEmbeddedContainer(): EmbeddedContainerInfo {
  const ua = navigator.userAgent || '';
  const w = window as unknown as Record<string, unknown>;

  // 1. Explicit hybrid/desktop runtime bridges (highest confidence)
  if (typeof w.__TAURI_INTERNALS__ !== 'undefined' || typeof w.__TAURI__ !== 'undefined') {
    const engineHint = /Linux/i.test(ua) && !/Android/i.test(ua)
      ? 'webkit-gtk'
      : /iPhone|iPad|Macintosh/i.test(ua) && !/Chrome|Edg/i.test(ua)
        ? 'webkit-ios'
        : 'chromium';
    return { isEmbedded: true, runtime: 'tauri', app: 'tauri', engineHint };
  }
  if (/\bElectron\/\d+/i.test(ua)) {
    return { isEmbedded: true, runtime: 'electron', app: 'electron', engineHint: 'chromium' };
  }
  if (typeof w.Capacitor !== 'undefined') {
    const engineHint = /iPhone|iPad|iPod/i.test(ua) ? 'webkit-ios' : 'chromium';
    return { isEmbedded: true, runtime: 'capacitor', app: 'capacitor', engineHint };
  }
  if (typeof w.ReactNativeWebView !== 'undefined') {
    const engineHint = /iPhone|iPad|iPod/i.test(ua) ? 'webkit-ios' : 'chromium';
    return { isEmbedded: true, runtime: 'react-native-webview', app: 'rn-webview', engineHint };
  }

  // 2. Social In-App Browsers: match explicit app tokens FIRST (not !Safari/ or ; wv))
  const iabMatchers: Array<[string, RegExp]> = [
    ['instagram', /\bInstagram\b/i],
    ['facebook', /\b(?:FBAN|FBAV|FB_IAB|FBIOS)\b/i],
    ['tiktok', /\b(?:musical_ly|trill_|TikTok|AppName\/ultralite|BytedanceWebview)\b/i],
    ['wechat', /\bMicroMessenger\//i],
    ['linkedin', /\bLinkedInApp\b/i],
    ['snapchat', /\bSnapchat\//i],
    ['line', /\bLine\//i],
    ['x', /\b(?:Twitter for iPhone|Twitter for iPad|TwitterAndroid)\b/i],
  ];
  for (const [app, re] of iabMatchers) {
    if (re.test(ua)) {
      const engineHint = /\bXWEB\b/i.test(ua)
        ? 'xweb'
        : /iPhone|iPad|iPod/i.test(ua)
          ? 'webkit-ios'
          : 'chromium';
      return { isEmbedded: true, runtime: 'social-iab', app, engineHint };
    }
  }

  // 3. iOS Standalone PWA (Home Screen Web.app)
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS && ((navigator as unknown as { standalone?: boolean }).standalone === true
      || window.matchMedia?.('(display-mode: standalone)').matches)) {
    return { isEmbedded: true, runtime: 'ios-standalone-pwa', app: 'pwa', engineHint: 'webkit-ios' };
  }

  // 4. Generic WebView fallback (best-effort backstop only!)
  const isAndroidWV = /\bAndroid\b/.test(ua) && /;\s*wv\)/.test(ua);
  const isIOSWV = isIOS && /AppleWebKit\//.test(ua) && !/Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  if (isAndroidWV || isIOSWV) {
    return {
      isEmbedded: true,
      runtime: 'generic-webview',
      app: null,
      engineHint: isIOSWV ? 'webkit-ios' : 'chromium',
    };
  }

  return {
    isEmbedded: false,
    runtime: 'standalone-browser',
    app: null,
    engineHint: isIOS ? 'webkit-ios' : 'chromium',
  };
}
```

### 29.6.2 Actionable Workaround & Ownership Matrix (Web vs. Native Host)

This matrix separates defects that web JavaScript/CSS can legitimately mitigate from defects that **strictly require a 1–5 line native host configuration change** (saving engineering teams weeks of futile web-side hacks).

| Issue / Gesture Failure | Container(s) | Status | Layer: Web vs. Native Host | Exact Fix (Web Mitigation or Minimal Native Host Setting) | Test Tier |
| --- | --- | --- | --- | --- | --- |
| **`user-scalable=no` blocks pinch-zoom in `WKWebView` but not Safari** | iOS `WKWebView` | **By Design** (`APIPageConfiguration.h:635`) | **Native Host** (or Web CSS) | **Host:** `config.ignoresViewportScaleLimits = true` (matches Safari accessibility). **Web:** Drop `user-scalable=no` and scope `touch-action: pan-x pan-y` / `none` strictly to gesture surfaces. | Tier 2 (iOS Sim) / Tier 3 |
| **Left/right edge swipes cancel web drags (`pointercancel`)** | iOS `WKWebView` (when enabled), `SFSafariViewController`, TWA | **Active / OS-Enforced** | **Native Host** (`WKWebView`) / **Web UX** (`SFVC`/TWA) | **Host (`WKWebView`):** `webView.allowsBackForwardNavigationGestures = false`. **Web (`SFVC`/TWA/PWA):** Inset horizontal drag handles `>= 24–32 CSS px` from viewport edges. | Tier 3 (Real Device) |
| **Long-press on links cancels pointer & opens native Peek/Pop** | iOS `WKWebView` | **Active** (`WKWebView.mm:685`) | **Native Host** + **Web CSS** | **Host:** `webView.allowsLinkPreview = false` (Capacitor: `ios.allowsLinkPreview = false`). **Web:** `-webkit-touch-callout: none; user-select: none;` on interactive gesture cards. | Tier 3 (Real Device) |
| **Parent `UIGestureRecognizer` permanently wedges web pointer events** | iOS `WKWebView` (`< iOS 26.4`) | **Fixed in Safari 26.4** (`7b60c3fdb55b`); compat-mouse regression fixed `fc68d1694ecc` | **Native Host** (`< iOS 26.4`) | **Host:** Set `parentGestureRecognizer.cancelsTouchesInView = true` (never swallow touches silently in `hitTest:`); upgrade target / guard duplicate `click` after `pointerdown.preventDefault()` on affected 26.4 builds. | Tier 3 (Real iOS Host App) |
| **CSS Scroll Snap feels "floaty" after host sets `decelerationRate`** | iOS `WKWebView` | **Active** (`WKScrollView.mm:325`) | **Native Host** | **Host:** Do **not** explicitly assign `webView.scrollView.decelerationRate = .normal` on iOS 11+ (already the default); setting it locks `_decelerationRateSetByClient = YES` and breaks WebKit's auto-`.fast` Scroll Snap switching! | Tier 3 (Real iOS Device) |
| **Modal sheet pull-to-dismiss closes page on downward drag at `scrollTop === 0`** | Instagram, Facebook, TikTok, LinkedIn iOS IAB | **Active (Host-Controlled)** | **Web UX Workaround** (no host access) | **Web:** Detect IAB via app UA token; disable custom web pull-to-refresh inside IABs; avoid top-of-page downward drags; optionally maintain `1px` scroll buffer inside an inner scroll wrapper or `{ passive: false }` `touchmove` `preventDefault()` on full-screen canvases. | Tier 3 (Real Social App Feed!) |
| **Native `ViewPager` / `SwipeRefreshLayout` steals horizontal web carousel / drags** | Android `WebView` (`AwContents.java:5231`) | **Active** (finger never calls `requestDisallowInterceptTouchEvent`) | **Native Host (Mandatory!)** | **Host:** Subclass `WebView`: call `parent?.requestDisallowInterceptTouchEvent(true)` on `ACTION_DOWN` and release in `onOverScrolled()` when `clampedX` / `clampedY` is `true` (plus `isNestedScrollingEnabled = true` for `SwipeRefreshLayout`). CSS `touch-action` cannot fix this! | Tier 3 (Real Android Host App) |
| **Pinch-to-zoom completely dead in stock Android `WebView` (or floating `+/-` overlay appears)** | Android `WebView` (`AwSettings.java:2175-2195`) | **By Design** (`mBuiltInZoomControls = false`, `mDisplayZoomControls = true`) | **Native Host** | **Host (3 lines):** `settings.setSupportZoom(true); settings.setBuiltInZoomControls(true); settings.setDisplayZoomControls(false);` (+ `setUseWideViewPort(true)` for double-tap zoom). | Tier 2 (Emulator) / Tier 3 |
| **Partial Custom Tab steals vertical drags & injects mid-drag `ACTION_DOWN`** | Android Partial CCT (`ContentGestureListener.java:34-160`) | **Active** (`MIN_VERTICAL_SCROLL_SLOPE = 2.0f`) | **Web Defensive Handling** (or Host `ACTIVITY_HEIGHT_FIXED`) | **Host:** Pass `ACTIVITY_HEIGHT_FIXED` if launching CCT for interactive web apps. **Web:** Handle abrupt `resize`/`visualViewport` storms without dropping active pointer state; never assume every `pointerdown` started at velocity `0`. | Tier 3 (Real Android CCT) |
| **WebView slides under status/nav bars on Android 15/16 (`env(safe-area-inset-*) == 0`)** | Android 15/16 `WebView < 140`, Capacitor | **Fixed in WebView 140** (`crbug/40699457`); active on older WebViews | **Native Host** + **Web CSS** | **Host (Capacitor):** Enable `SystemBars` (`insetsHandling: "css"` fallback for WebView `< 140`) and strip IME insets on WebView `>= 139`. **Web:** Use `viewport-fit=cover` and `env(safe-area-inset-bottom, var(--safe-area-inset-bottom, 0px))`. | Tier 3 (Android 15+ Device w/ WebView 138 & 140+) |
| **iOS keyboard shifts fixed bottom bars or desyncs touch hit-testing** | Capacitor / Cordova iOS `WKWebView` | **Active** (`Keyboard.m`) | **Native Host** + **Web CSS** | **Host:** Choose explicit `@capacitor/keyboard` resize mode (`native` for normal forms, `none` + `keyboardWillShow` for canvases) + `setAccessoryBarVisible({ isVisible: false })`; avoid `setDisableScroll(true)` if root page scrolls. | Tier 3 (Real iOS Device) |
| **RN `<ScrollView>` steals WebView drags (or `nestedScrollEnabled` locks outer scroll forever)** | `react-native-webview` Android (`RNCWebView.java:197`) | **Active** | **Native Host** | **Host:** Avoid nesting scrollable WebViews inside RN `<ScrollView>` altogether; if unavoidable, subclass `RNCWebView` with `onOverScrolled` boundary release instead of relying solely on stock `nestedScrollEnabled={true}`. | Tier 3 (Real Android RN App) |
| **Frameless titlebar swallows ALL `pointer*`/`click`/`contextmenu`/cursor events** | Electron (`app-region: drag`), WebView2 (`Settings9`) | **By Design** (`HTCAPTION`, `electron#1354`) | **Web CSS** (explicit exclusions) | **Web:** Apply `app-region: no-drag` (`-webkit-app-region: no-drag`) to every interactive descendant and `user-select: none` to drag bar; debug exact `SkRegion` with `ELECTRON_DEBUG_DRAGGABLE_REGIONS=1`. | Tier 2 (Desktop E2E) |
| **Pinch-to-zoom silently does nothing in Electron** | Electron (`docs/api/web-frame.md:101`) | **By Design** (disabled by default!) | **Native Host / Preload** (1 line) | **Preload:** `webFrame.setVisualZoomLevelLimits(1, 3)` to opt in (or `(1, 1)` to keep disabled while using `wheel + ctrlKey` for custom canvas zoom). | Tier 2 (Desktop Trackpad/Touch) |
| **Electron `scroll-touch-*` listeners never fire** | Electron `>= 23.0.0` (`breaking-changes.md:2064`) | **Removed in Electron 23** | **Native Host (Main Process)** | **Host:** Replace `win.on('scroll-touch-*')` with `win.webContents.on('input-event', (_, e) => ...)` checking `gestureScrollBegin` / `gestureScrollUpdate` / `gestureScrollEnd`. | Tier 1 / Tier 2 |
| **Touchscreen pinch or horizontal swipe-back ignores `IsZoomControlEnabled = FALSE`** | Microsoft `WebView2` (`#459`, `#606`) | **Fixed via `Settings5` / `Settings6`** | **Native Host** (2 lines) | **Host:** Query `ICoreWebView2Settings5::put_IsPinchZoomEnabled(FALSE)` and `ICoreWebView2Settings6::put_IsSwipeNavigationEnabled(FALSE)` (note: `Settings9::put_IsNonClientRegionSupportEnabled(TRUE)` for CSS drag regions). | Tier 3 (Windows Touchscreen) |
| **`WebView2` Composition hosting drops pressure/multi-touch or causes focus ping-pong** | WinUI 3 / Flutter / DirectComposition `WebView2` (`#4944`) | **Active** | **Native Host** | **Host:** Populate all `ICoreWebView2PointerInfo` fields (`PointerId`, `PixelLocationRaw`, `TouchContact`, `PenPressure`) before `SendPointerInput()`, and gate parent `HWND` focus changes during pointer forwarding. | Tier 3 (Windows Touch/Pen) |
| **Tauri `data-tauri-drag-region` fails on direct touchscreens** | Tauri (`drag.js`) | **Active** (`mousedown`-only listener) | **Web JS / Native Host** | **Windows:** Rely on CSS `app-region: drag` (`WRY` already enables `Settings9::IsNonClientRegionSupportEnabled(true)` at `webview2/mod.rs:712`, subject to `#2243`). **Cross-platform:** Bind `pointerdown` calling `getCurrentWindow().startDragging()` explicitly when needed, noting touch-drag OS limits. | Tier 3 (Touch Laptop) |
| **Linux Tauri (`WebKitGTK`) allows pinch-to-zoom despite Windows disabling it** | Tauri / `WRY` Linux (`tauri#13115`, `wry#544`) | **Open** (no WRY API yet) | **Web JS + Native GTK Workaround** | **Web:** Apply `touch-action: pan-x pan-y` / `none` AND non-passive `touchstart` `preventDefault()` on 2-touch contacts (`e.touches.length > 1`) to set `priv->pageGrabbedTouch` before `GtkGestureZoom` fires; or attach a native GTK gesture blocker in Rust via `with_webview`. | Tier 3 (Linux Touchscreen / Wayland) |

### 29.6.3 Host-to-Web Testing & Verification Checklist

Because Playwright, Puppeteer, and desktop DevTools mobile emulation **cannot reproduce native host `ViewGroup`/`UIGestureRecognizer`/`HTCAPTION`/`GtkGestureZoom` interception**, ship-ready gesture libraries must validate against a 3-tier verification protocol:

1. **Tier 1 (Synthetic / Unit — Automated in CI):**
   - Verify `detectEmbeddedContainer()` against real 2026 UA fixtures (including Instagram/TikTok iOS with `Safari/604.1` and Facebook Android without `; wv)`).
   - Verify pointer state machine cleanly resets on `pointercancel`, abrupt mid-drag `pointerdown` without prior `pointerup` (Partial CCT phantom `ACTION_DOWN`), and duplicate synthetic `mousedown`/`click` after `pointerdown.preventDefault()` (Safari 26.4 `WebKit Bug 329600`).
2. **Tier 2 (OS Simulator / Desktop Headless — Pre-Merge):**
   - **iOS Simulator (`WKWebView` harness):** Test `ignoresViewportScaleLimits` (`false` vs `true`), `allowsBackForwardNavigationGestures` (`false` vs `true`), `bounces` (`false` vs `true`), and `viewport-fit=cover` safe-area insets in portrait & landscape.
   - **Android Emulator:** Test `WebView` with default `AwSettings` (confirm pinch-zoom is off until `setBuiltInZoomControls(true)` + `setDisplayZoomControls(false)`), and test Android 15/16 edge-to-edge on both System WebView `< 140` and `>= 140`.
   - **Desktop Electron & Tauri:** Verify `ELECTRON_DEBUG_DRAGGABLE_REGIONS=1` hit-test overlay covers zero interactive buttons; test `webFrame.setVisualZoomLevelLimits(1, 3)` vs `(1, 1)`; verify `data-tauri-drag-region` vs `"deep"` vs `"false"` on interactive children.
3. **Tier 3 (Real Physical Devices Inside Real Host Containers — Release Gate):**
   - **Social In-App Browsers:** Open a real link from **Instagram DM, Facebook feed, TikTok bio, LinkedIn post, and WeChat chat** on physical iOS and Android devices; test downward drag at `scrollTop === 0`, horizontal carousel swipe, long-press, and bottom fixed-CTA tap clearance.
   - **Android Native Host Wrappers:** Test horizontal web carousels inside a real Android `ViewPager2` + `SwipeRefreshLayout`, and test a **Partial Chrome Custom Tab** dragging up from 50% to 100% and pulling down at `scrollTop === 0`.
   - **Hybrid Bridges:** Test Capacitor iOS keyboard open/close across all 4 resize modes (`body`/`ionic`/`native`/`none`) and check DOM button hit-testing immediately after keyboard dismissal; test `react-native-webview` inside a React Navigation stack on iOS and inside a `<ScrollView>` on Android.
   - **Desktop Touch & Multi-OS Parity:** Test Electron and WebView2 on a physical **Windows 11 touchscreen + Precision Touchpad** across mixed-DPI monitors (100% + 150%), and test Tauri on **Linux Wayland (`webkit2gtk-4.1`)** with both a touchscreen (2-finger pinch) and a touchpad (2-finger scroll distance parity vs. Chromium).

---

**Navigation:** [← Ch. 27: Shadow DOM, Iframes/OOPIFs, Top-Layer, Focus & HTML5 DnD](../part_3_web_standards_and_css/27_shadow_dom_iframes_top_layer_focus_and_dnd.md) | [Master Index](../README.md) | [Ch. 29: Transformed Coordinates, Nested Arbitration & Pointer Lock →](../part_1_foundations/29_css_transforms_coordinate_geometry_and_pointer_lock.md)
