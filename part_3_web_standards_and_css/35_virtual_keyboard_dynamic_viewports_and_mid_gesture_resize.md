<!-- Part 3 · Web Standards, CSS & DOM Boundaries | Chapter 35 | Internal Section Prefix: §36 -->
> **Part 3 · Web Standards, CSS & DOM Boundaries · Chapter 35** *(Internal section prefix: `§36`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 36: Soft Keyboards (`VirtualKeyboard` API), Dynamic Viewports (`svh`/`lvh`/`dvh`) & Mid-Gesture Resize Hazards

> **Chapter Cross-References & Scope Boundary:**
> This chapter (Book Chapter 35, internal prefix `§36`) deeply audits the intersection of **mobile virtual keyboards (on-screen keyboards / OSKs)**, **dynamic browser chrome (`svh` / `lvh` / `dvh`)**, and **active touch/pointer gesture sessions** — specifically how live viewport resizes corrupt coordinates, velocity trackers, scroll anchors, and focus state mid-drag.
>
> To avoid duplicating material already verified elsewhere in this knowledge base:
> - **`VisualViewport` pinch-zoom coordinate math, legacy `viewport` meta parsing, and `sv*`/`lv*`/`dv*` unit definitions** are introduced in [Ch. 11 (§13)](../part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md); this chapter drills into the **live 3-engine C++/ObjC++/Java/Rust implementations** of `interactive-widget`, `VirtualKeyboard`, `BrowserControlsOffsetManager`, and continuous vs. discrete `dvh` invalidation.
> - **IME composition events (`compositionstart`/`update`/`end`), RTL keyboards, and CJK flick/glide typing** are covered in [Ch. 23 (§23)](../part_6_toolkits_and_domains/23_i18n_rtl_vertical_scripts_and_ime.md); `§36` focuses on **viewport geometry, keyboard occlusion, floating/undocked keyboards, and focus/blur gesture hazards**.
> - **Embedded WebView safe-area insets (`WEBVIEW_VERSION_WITH_SAFE_AREA_FIX = 140`), `WKWebView` gesture recognizers, and social in-app browser sheet hijacking** are audited in [Ch. 28 (§29)](../part_5_browser_quirks_and_trackpads/28_webview_hybrid_containers_and_inapp_browsers.md).
> - **Top-layer `<dialog>` / `[popover]`, `CloseWatcher` lifecycle, and focus delegation** are detailed in [Ch. 27 (§28)](../part_3_web_standards_and_css/27_shadow_dom_iframes_top_layer_focus_and_dnd.md); `§36.4.4` focuses specifically on **Android Back / Predictive Back IME-first ordering** vs. `CloseWatcher`.
> - **HTML User Activation (`5` exact events)** and **iOS `.focus()` Anti-Pattern `#20` / `100vh`/`100dvh` Anti-Pattern `#42`** are cataloged in [Ch. 24 (§14)](../part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md) and [Ch. 25 (§24)](../part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md); `§36.4.3` verifies the **exact live WebKit `userIsInteracting` gate** behind the iOS keyboard constraint.
> - **iOS 26 Liquid Glass floating pill UI summary** is cataloged in [Ch. 16 (§5)](../part_5_browser_quirks_and_trackpads/16_safari_webkit_quirks_catalog.md); `§36.3` analyzes its dynamic viewport collapse mechanics during vertical gestures.

---

### Source Provenance & Pinned Commits (Verified December 16, 2026)

| Repository | Pinned Commit SHA | Primary Files Verified |
| --- | --- | --- |
| `chromium/chromium` | `682167ae40945e4849990c07213b2f1f7a2ce7a9` | `ui/base/ime/mojom/virtual_keyboard_types.mojom`, `third_party/blink/renderer/core/page/{viewport_description.h,viewport_description.cc}`, `third_party/blink/renderer/core/html/html_meta_element.cc`, `third_party/blink/renderer/core/frame/{viewport_data.cc,visual_viewport.cc,local_frame.cc,local_frame_view.cc,browser_controls.cc}`, `third_party/blink/renderer/modules/virtualkeyboard/{virtual_keyboard.idl,virtual_keyboard.cc}`, `cc/input/browser_controls_offset_manager.cc`, `base/features.cc`, `third_party/blink/common/features.cc`, `ui/android/java/src/org/chromium/ui/base/ApplicationViewportInsetTracker.java`, `chrome/android/java/src/org/chromium/chrome/browser/compositor/CompositorViewHolder.java`, `content/browser/renderer_host/render_widget_host_view_android.cc`, `components/browser_ui/widget/android/java/src/org/chromium/components/browser_ui/widget/gesture/BackPressHandler.java`, `third_party/blink/renderer/core/html/closewatcher/close_watcher.cc` |
| `WebKit/WebKit` | `19c724ed81a685d4ddf598927084094c77ef7331` | `Source/WebCore/dom/{ViewportArguments.h,ViewportArguments.cpp}`, `Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml`, `Source/WebCore/page/{VisualViewport.cpp,LocalFrameView.cpp}`, `Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm`, `Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm` |
| `mozilla-firefox/firefox` | `d5a9ac171453565d163a22c112adadaaf794d8ec` | `modules/libpref/init/StaticPrefList.yaml`, `dom/base/{InteractiveWidget.h,ViewportMetaData.h,ViewportMetaData.cpp,Document.cpp,VisualViewport.cpp}`, `layout/base/{MobileViewportManager.h,MobileViewportManager.cpp,nsPresContext.cpp}`, `servo/components/style/device/gecko.rs` |
| `w3c/csswg-drafts` | `11f4e10fa4ef5de6b627a24d29a1571425b64f7e` | `css-viewport-1/Overview.bs`, `css-values-4/Overview.bs`, `css-env-1/Overview.bs` |
| `w3c/editing` | `85de9ff4a9816139d06fc2dc39d5dacdc456fddc` | `docs/virtualkeyboard/index.html` |
| `MicrosoftEdge/MSEdgeExplainers` | `f253d3ace6c380717b8c6b98fdc149f57f3350af` | `VirtualKeyboardAPI/explainer.md` |
| `mdn/browser-compat-data` | `e80a913af8b5a3b1ad126ec5ea1bc325d6d2dd30` | `browsers/safari_ios.json`, `html/elements/meta/name/viewport/interactive-widget.json`, `api/{VirtualKeyboard,HTMLElement,VisualViewport,CloseWatcher}.json`, `css/types/{env,length}.json` |
| `emilkowalski/vaul` | `3e97aac6a38e4481bade71d7233ed6002e80f9b0` | `src/{index.tsx,use-position-fixed.ts,use-prevent-scroll.ts}` |

---

## Table of Contents

- [36.1 The Three Viewport Resize Models & `interactive-widget` (Live 3-Engine Source)](#361-the-three-viewport-resize-models--interactive-widget-live-3-engine-source)
- [36.2 `VirtualKeyboard` API, `env(keyboard-inset-*)` & Cross-Browser Reality](#362-virtualkeyboard-api-envkeyboard-inset--cross-browser-reality)
- [36.3 Mobile Browser Chrome (URL Bar / Bottom Toolbar) Collapse & `svh` / `lvh` / `dvh` During Gestures](#363-mobile-browser-chrome-url-bar--bottom-toolbar-collapse--svh--lvh--dvh-during-gestures)
- [36.4 Mid-Gesture Keyboard Open/Close, Bottom-Sheet Dragging & iOS `.focus()` Scroll Fights](#364-mid-gesture-keyboard-openclose-bottom-sheet-dragging--ios-focus-scroll-fights)
- [36.5 Standalone TypeScript Reference: `ViewportKeyboardStabilizer`](#365-standalone-typescript-reference-viewportkeyboardstabilizer)
- [36.6 Workaround Triage Matrix (`WVK01`–`WVK12`) & Verification Test Matrix (`TVK01`–`TVK10`)](#366-workaround-triage-matrix-wvk01wvk12--verification-test-matrix-tvk01tvk10)

---

## 36.1 The Three Viewport Resize Models & `interactive-widget` (Live 3-Engine Source)

When a mobile user taps a text input inside a draggable bottom sheet, canvas editor, or chat composer, the operating system slides a docked on-screen keyboard (OSK) upward over the bottom `35%–50%` of the display. How the browser reconciles that transient UI overlay with the **Layout Viewport** (the CSS Initial Containing Block / ICB, `100vh`/`100dvh`, `window.innerHeight`, `position: fixed`) versus the **Visual Viewport** (`window.visualViewport.height`, `offsetTop`, `resize`/`scroll` events) is governed by the CSS Viewport Level 1 **`interactive-widget`** meta property ([`w3c/csswg-drafts/css-viewport-1/Overview.bs:382-455`](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/css-viewport-1/Overview.bs#L382-L455)).

Crucially, as of **December 14, 2026**, **Safari 27.3** (`status: "current"`, WebKit `626.1.29`) shipped stable support for `interactive-widget` across Safari on iOS and `WKWebView` — joining **Chrome Android 108+** and **Firefox Android 133+**, and establishing **`resizes-visual`** as the unanimous cross-engine default.

```mermaid
flowchart TB
    OSK["Docked Soft Keyboard Appears (Height K, e.g. 320 px)"] --> MODE{"Viewport Resize Policy<br/>meta interactive-widget / overlaysContent"}

    MODE -->|"Default: resizes-visual<br/>(Chrome And 108+, FF And 133+, Safari iOS)"| RV["1. resizes-visual"]
    MODE -->|"Opt-in: resizes-content<br/>(Legacy Chrome <108; meta opt-in)"| RC["2. resizes-content"]
    MODE -->|"Opt-in: overlays-content<br/>(meta OR navigator.virtualKeyboard.overlaysContent = true)"| OC["3. overlays-content"]

    RV --> RV_L["Layout Viewport / ICB: UNCHANGED (H)<br/>100vh / 100dvh / fixed:bottom STAY behind OSK<br/>window.resize does NOT fire"]
    RV --> RV_V["Visual Viewport: SHRINKS (H - K)<br/>visualViewport.resize fires<br/>OS pans visualViewport.offsetTop to reveal input"]

    RC --> RC_L["Layout Viewport / ICB: SHRINKS (H - K)<br/>100vh / 100svh / 100dvh / fixed:bottom SHRINK above OSK<br/>window.resize + layout reflow fire"]
    RC --> RC_V["Visual Viewport: SHRINKS (H - K)<br/>Derived from ICB; visualViewport.resize fires"]

    OC --> OC_L["Layout Viewport / ICB: UNCHANGED (H)<br/>Zero reflow; fixed:bottom stays at screen bottom"]
    OC --> OC_V["Visual Viewport: UNCHANGED (H)<br/>visualViewport.resize does NOT fire!<br/>Chromium-only: virtualKeyboard.geometrychange +<br/>env(keyboard-inset-height) expose K"]
```

### 36.1.1 Normative Specification (`w3c/csswg-drafts` `css-viewport-1`)

In [`w3c/csswg-drafts/css-viewport-1/Overview.bs:382-455`](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/css-viewport-1/Overview.bs#L382-L455) (`11f4e10fa4`), the specification defines three normative keywords for `<meta name="viewport" content="..., interactive-widget=<value>">`:

1. **`resizes-visual`** (lines `411-419`): Interactive UI widgets **MUST** resize the visual viewport and **MUST NOT** resize the initial viewport (ICB). If `interactive-widget` is omitted or invalid, `resizes-visual` is the required default.
2. **`resizes-content`** (lines `402-410`): Interactive UI widgets **MUST** resize the initial viewport (which in turn shrinks the visual viewport, `window.innerHeight`, all viewport-percentage units `vh`/`svh`/`lvh`/`dvh`, and `position: fixed` containing blocks, firing `window` `resize` and triggering a full document relayout).
3. **`overlays-content`** (lines `395-401`): Interactive UI widgets **MUST NOT** resize either the initial viewport or the visual viewport. The UA must behave identically to `navigator.virtualKeyboard.overlaysContent = true`.
4. **Precedence rule (`css-viewport-1/Overview.bs:432-455`)**: Setting `navigator.virtualKeyboard.overlaysContent = true` **shadows** any `<meta name="viewport" content="interactive-widget=...">` value; setting it back to `false` restores the meta tag's policy (or default `resizes-visual`). Importantly, reading `navigator.virtualKeyboard.overlaysContent` returns **`false`** even when `<meta name="viewport" content="interactive-widget=overlays-content">` is present, unless JavaScript explicitly set `overlaysContent = true`!
5. **Non-rectangular keyboards (`css-viewport-1/Overview.bs:421-430`)**: Subtracting a floating or split keyboard from a rectangular viewport produces a non-rectangular region, which the specification explicitly declares **UA-defined** — all three engines leave both viewports unshrunk (see `§36.2.3`).

### 36.1.2 Blink / Chromium Live Source (`chromium/chromium@682167ae40`)

Chromium splits virtual-keyboard resize policy across Blink (meta parsing & JS API), Mojo IPC (`VirtualKeyboardMode`), and the Chrome Android compositor view host:

1. **Mojo Enum & Platform Defaults ([`ui/base/ime/mojom/virtual_keyboard_types.mojom:24-43`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/base/ime/mojom/virtual_keyboard_types.mojom#L24-L43))**:
   - Defines `kUnset`, `kResizesVisual`, `kResizesContent`, and `kOverlaysContent`.
   - Comments explicitly pin the platform defaults: `Android/ChromeOS - resizes-visual: only the visual viewport is resized. Other - no virtual keyboard interaction.` Furthermore, `kResizesContent` notes: `Currently works only on Android Chrome.`
2. **Meta Tag Parsing & `ViewportDescription` ([`third_party/blink/renderer/core/page/viewport_description.h:100-101`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/page/viewport_description.h#L100-L101), [`third_party/blink/renderer/core/html/html_meta_element.cc:423-448`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/html/html_meta_element.cc#L423-L448))**:
   - `ViewportDescription::virtual_keyboard_mode` defaults to `VirtualKeyboardMode::kUnset`.
   - `HTMLMetaElement::ProcessViewportKeyValuePair` matches `"interactive-widget"`, parses via `ParseVirtualKeyboardValueAsEnum`, increments UseCounters (`kInteractiveWidgetOverlaysContent`, `kInteractiveWidgetResizesContent`, `kInteractiveWidgetResizesVisual`), and falls back to `kUnset` on unrecognized strings.
3. **`VirtualKeyboard.overlaysContent` Override ([`third_party/blink/renderer/core/frame/viewport_data.cc:65-85, 182-188`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/frame/viewport_data.cc#L65-L85))**:
   ```cpp
   // Setting `navigator.virtualKeyboard.overlaysContent` should override the
   // virtual-keyboard mode set from the viewport meta tag.
   if (virtual_keyboard_overlays_content_) {
     applied_viewport_description.virtual_keyboard_mode =
         ui::mojom::blink::VirtualKeyboardMode::kOverlaysContent;
   }
   ```
   `ViewportData::UpdateViewportDescription()` (`lines 143-147`) dispatches `DispatchViewportPropertiesDidChange()` across IPC only when the document is the main frame and `VisualViewport::IsActiveViewport()` is true.
4. **Chrome Android Inset Calculation ([`ui/android/java/src/org/chromium/ui/base/ApplicationViewportInsetTracker.java:66-75, 194-228`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/android/java/src/org/chromium/ui/base/ApplicationViewportInsetTracker.java#L194-L228))**:
   - Line `74` initializes `private int mVirtualKeyboardMode = VirtualKeyboardMode.RESIZES_VISUAL;` (the post-Chrome-108 Android default!).
   - Inside `computeInsets()` (`lines 194-228`), Android's `WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE` has already shrunk the host `View` by `keyboardInset`. Chrome Android therefore performs a clever **negative outset** to keep the layout viewport stationary under `RESIZES_VISUAL` and `OVERLAYS_CONTENT`:
     ```java
     int keyboardInset = isKeyboardInOverlayMode() ? 0 : intFromSupplier(mKeyboardInsetSupplier);
     int accessoryInset = intFromSupplier(mKeyboardAccessoryInsetSupplier);
     int totalKeyboardInset = keyboardInset + accessoryInset;
     newValues.visualViewportBottomInset =
             mVirtualKeyboardMode == VirtualKeyboardMode.RESIZES_VISUAL ? totalKeyboardInset : 0;

     boolean vkModeOutsetsWebContentsHeight =
             mVirtualKeyboardMode == VirtualKeyboardMode.OVERLAYS_CONTENT
                     || mVirtualKeyboardMode == VirtualKeyboardMode.RESIZES_VISUAL;
     int webContentsInset = vkModeOutsetsWebContentsHeight ? -keyboardInset : accessoryInset;
     ```
   - **Subtle finding**: Notice `accessoryInset` (`mKeyboardAccessoryInsetSupplier` — Chrome's autofill/password/credit-card bar above the IME!) is added into `totalKeyboardInset`. Thus, when a password or address autofill strip pops open above the keyboard, `visualViewport.height` shrinks by an *additional* `~48–56 CSS px`, firing a **second** `visualViewport` `resize` event after the keyboard animation starts!
5. **Blink Visual Viewport & Browser Controls Coupling ([`third_party/blink/renderer/core/frame/visual_viewport.cc:525-540, 574-586, 1051-1065`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/frame/visual_viewport.cc#L1051-L1065), [`cc/input/browser_controls_offset_manager.cc:484-574`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/cc/input/browser_controls_offset_manager.cc#L484-L574))**:
   - `VisualViewport::SetBrowserControlsAdjustment()` (`visual_viewport.cc:1051-1065`) stores `browser_controls_adjustment_`, enlarges `VisibleRect()` by that adjustment (`line 582`), and immediately calls `EnqueueResizeEvent()` — so **both** soft keyboards (under `resizes-visual`) and top/bottom browser chrome collapse feed the exact same `window.visualViewport` `resize` event stream!

### 36.1.3 WebKit / Safari iOS Live Source (`WebKit/WebKit@19c724ed81`)

A major **December 2026 milestone**: WebKit implemented and shipped `<meta name="viewport" content="interactive-widget=...">` in **Safari 27.3** (released **December 14, 2026**, WebKit `626.1.29`), while the `VirtualKeyboard` JS API (`navigator.virtualKeyboard`) and `env(keyboard-inset-*)` remain **completely unimplemented** ([`webkit.org/b/230225`](https://bugs.webkit.org/show_bug.cgi?id=230225)).

1. **Feature Flag & Default ([`Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml:4599-4609`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml#L4599-L4609))**:
   - `MetaViewportInteractiveWidgetEnabled` is marked `status: stable` with `defaultValue: WebKit: "PLATFORM(COCOA)": true`.
2. **Parsing & Default Enum ([`Source/WebCore/dom/ViewportArguments.h:70-74, 149`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/dom/ViewportArguments.h#L70-L74), [`Source/WebCore/dom/ViewportArguments.cpp:324-336, 435-447`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/dom/ViewportArguments.cpp#L324-L336))**:
   - `ViewportArguments::interactiveWidgetValue` defaults to `InteractiveWidgetValue::ResizesVisual`.
   - `parseInteractiveWidgetValue()` matches `"resizes-visual"`, `"resizes-content"`, and `"overlays-content"` case-insensitively, logging a console warning and returning `ResizesVisual` for unknown values.
   - Line `443` gates parsing with `document.settings().metaViewportInteractiveWidgetEnabled() && !document.quirks().shouldIgnoreViewportInteractiveWidget()`, giving WebKit a site-quirk kill switch for broken legacy pages.
3. **iOS UIProcess Implementation ([`Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm:1410-1418, 2753-2806, 3179-3189, 3852-3890`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm#L2753-L2806))**:
   - When `UIKeyboardWillChangeFrameNotification` / `UIKeyboardWillShowNotification` / `UIKeyboardWillHideNotification` fires (`lines 319-326`), `-[WKWebView _keyboardChangedWithInfo:adjustScrollView:]` (`lines 3852-3890`) updates `_inputViewBoundsInWindow`, then branches on `_perProcessState.viewportMetaTagInteractiveWidget`:
     - **`OverlaysContent`**: `-[WKWebView _inputViewBoundsForViewportCalculations]` (`lines 3179-3184`) returns `CGRectZero`, and line `3878` skips `[self _adjustScrollViewForKeyboardCoalescingAdjustmentsIfNeeded:keyboardInfo]`, so **neither** the layout viewport **nor** `visualViewport` shrinks!
     - **`ResizesContent`**: Lines `3884-3887` dispatch `_dispatchSetViewLayoutSize:` and `_dispatchSetActiveUnobscuredSizes`. Every layout/unobscured size setter (`lines 2767-2806`) passes through `-[WKWebView _sizeResizedByInteractiveWidget:]` (`lines 2753-2765`):
       ```objc
       CGFloat maxHeight = CGRectGetMinY(keyboardInView) - [self _computedObscuredInset].top;
       size.setHeight(std::max<float>(0, std::min<float>(size.height(), maxHeight)));
       ```
       This shrinks the ICB, `window.innerHeight`, `100vh`/`100dvh`/`100svh`, and `position: fixed; bottom: 0` right to the top edge of the keyboard (including the `inputAccessoryView` form bar!).
     - **`ResizesVisual`** (default, and sole behavior on iOS Safari `<= 27.2`): `_sizeResizedByInteractiveWidget:` is a no-op; `_updateVisibleContentRects` computes `visualViewportRect` excluding `_inputViewBoundsInWindow` (`Source/WebCore/page/VisualViewport.cpp:145-187`), firing `visualViewport` `resize` and (whenever Safari scrolls to reveal the focused input) `visualViewport` `scroll` (`offsetTop = (visualViewportRect.y() - layoutViewportRect.y()) / pageZoomFactor`, `line 163`).
4. **Form Accessory View Height ([`Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm:3672-3705`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L3672-L3705))**:
   - iOS Safari's `formAccessoryView` (prev/next arrows + "Done" / checkmark button, `~44 pt` tall) is bundled inside `UIKeyboardFrameEndUserInfoKey` (`_inputViewBoundsInWindow`), so it is automatically included in `visualViewport.height` shrinkage — and on `WKWebView` embedders that supply a `customInputAccessoryView` (`line 3704`), that height shifts `visualViewport.height` too.

### 36.1.4 Gecko / Firefox Android Live Source (`mozilla-firefox/firefox@d5a9ac1714`)

Firefox for Android shipped `interactive-widget` in **Firefox Android 133** (not 132 — verified in MDN BCD below) and switched its default to `resizes-visual` via a static pref:

1. **Default Static Pref & Enum ([`modules/libpref/init/StaticPrefList.yaml:3719-3722`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/modules/libpref/init/StaticPrefList.yaml#L3719-L3722), [`dom/base/InteractiveWidget.h:12-25`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/base/InteractiveWidget.h#L12-L25))**:
   ```yaml
   - name: dom.interactive_widget_default_resizes_visual
     type: RelaxedAtomicBool
     value: true
     mirror: always
   ```
   `InteractiveWidgetUtils::DefaultInteractiveWidgetMode()` returns `InteractiveWidget::ResizesVisual` whenever this pref is `true`.
2. **Meta Tag Parsing ([`dom/base/ViewportMetaData.cpp:61-63`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/base/ViewportMetaData.cpp#L61-L63), [`dom/base/Document.cpp:1653-1654, 12049-12068`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/base/Document.cpp#L12049-L12068))**:
   - `ProcessViewportToken()` extracts `nsGkAtoms::interactive_widget` into `mInteractiveWidgetMode`, and `ParseInteractiveWidget()` resolves `"resizes-visual"`, `"resizes-content"`, or `"overlays-content"` (falling back to `DefaultInteractiveWidgetMode()`).
3. **The Cleanest 27-Line Proof of All Three Modes ([`layout/base/MobileViewportManager.cpp:793-819`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/layout/base/MobileViewportManager.cpp#L793-L819))**:
   Because Android passes `mDisplaySize` *already shrunk* by `mKeyboardHeight` (updated via `UpdateKeyboardHeight()` at `lines 783-791`), Gecko adds `mKeyboardHeight` back selectively for layout vs. visual viewports:
   ```cpp
   ScreenIntSize MobileViewportManager::GetLayoutDisplaySize() const {
     ScreenIntSize displaySize = ViewAs<ScreenPixel>(mDisplaySize, ...);
     switch (mContext->GetInteractiveWidgetMode()) {
       case InteractiveWidget::ResizesContent:
         break; // Layout viewport stays shrunk
       case InteractiveWidget::OverlaysContent:
       case InteractiveWidget::ResizesVisual:
         displaySize.height += mKeyboardHeight; // Restore unshrunk layout height
         break;
     }
     return displaySize;
   }

   ScreenIntSize MobileViewportManager::GetDisplaySizeForVisualViewport() const {
     ScreenIntSize displaySize = ViewAs<ScreenPixel>(mDisplaySize, ...);
     switch (mContext->GetInteractiveWidgetMode()) {
       case InteractiveWidget::ResizesContent:
       case InteractiveWidget::ResizesVisual:
         break; // Visual viewport stays shrunk
       case InteractiveWidget::OverlaysContent:
         displaySize.height += mKeyboardHeight; // Restore unshrunk visual height
         break;
     }
     return displaySize;
   }
   ```
4. **APZ Dynamic Toolbar & `VisualViewport` Event Coalescing ([`layout/base/MobileViewportManager.cpp:541-559`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/layout/base/MobileViewportManager.cpp#L541-L559), [`dom/base/VisualViewport.cpp:33-55, 235-274`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/base/VisualViewport.cpp#L235-L274))**:
   - `VisualViewportScrollEvent::Run()` (`VisualViewport.cpp:254-273`) explicitly verifies at the refresh driver tick whether the **relative** offset `curRelativeOffset = visualOffset - layoutOffset` actually changed before firing DOM `visualViewport` `scroll` — avoiding spurious `scroll` events when layout and visual viewports scroll in lockstep.
   - `nsPresContext::UpdateDynamicToolbarOffset()` (`nsPresContext.cpp:3014-3020`) explicitly bails out when `IsKeyboardVisibleOnOverlaysContent()` is true, preventing Firefox's dynamic address bar (which can sit mid-screen above the OSK) from corrupting `visualViewport.height` under `overlays-content`.

### 36.1.5 Verified December 2026 Cross-Browser Compatibility Matrix (`mdn/browser-compat-data@e80a913af8`)

| Feature / API | Spec | Chrome Desktop | Chrome Android / WebView | Firefox Desktop | Firefox Android | Safari Desktop | Safari iOS / `WKWebView` | Notes (Verified Dec 16, 2026) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `<meta name="viewport" content="interactive-widget=...">` | CSS Viewport 1 | No | **108+** | No | **133+** | **27.3+** | **27.3+** *(Dec 14, 2026)* | All 3 mobile engines default to `resizes-visual`. Older iOS Safari (`<= 27.2`) ignores the key (always `resizes-visual`). |
| `navigator.virtualKeyboard` (`overlaysContent`, `boundingRect`, `show()`, `hide()`, `geometrychange`) | W3C VirtualKeyboard | **94+** | **94+** | **No** (`bugzil.la/1730568`) | **No** (`bugzil.la/1730568`) | **No** (`webkit.org/b/230225`) | **No** (`webkit.org/b/230225`) | **Chromium-only** (Android, ChromeOS, Windows tablets). Requires `SecureContext` (`HTTPS` / `localhost`). |
| `env(keyboard-inset-{top,right,bottom,left,width,height})` | W3C VirtualKeyboard | **94+** | **94+** | **No** | **No** | **No** | **No** | **Chromium-only**. Populated only when `overlaysContent = true` (or `interactive-widget=overlays-content`). |
| `virtualkeyboardpolicy="auto" \| "manual"` | W3C VirtualKeyboard | **94+** | **94+** | **No** (`bugzil.la/1730568`) | **No** (`bugzil.la/1730568`) | **No** (`webkit.org/b/230225`) | **No** (`webkit.org/b/230225`) | **Chromium-only**; spec currently targets `[contenteditable]` hosts, not `<input>`/`<textarea>`. |
| `svh`/`lvh`/`dvh` (and `sv*`/`lv*`/`dv*`) | CSS Values 4 | **108+** | **108+** | **101+** | **101+** | **15.4+** | **15.4+** | **Baseline Widely Available**. Under default `resizes-visual`, **`100dvh` does NOT shrink for the OSK**! |
| `window.visualViewport` (`resize`, `scroll`, `height`, `offsetTop`, `scale`) | CSSOM View | **61+** | **61+** | **91+** | **68+** | **13+** | **13+** | **Universal fallback** for OSK height & pan tracking across all mobile browsers. |
| `visualViewport` `scrollend` event | CSSOM View | **126+** *(114 partial)* | **126+** | **150+** | **150+** | **No** (`webkit.org/b/300493`) | **No** (`webkit.org/b/300493`) | Do **not** rely solely on `visualViewport.onscrollend` to detect keyboard settle on iOS Safari! |
| `CloseWatcher` API (`new CloseWatcher()`) | HTML Living Std | **126+** | **126+** | **149+** | **149+** | **27.3+** | **27.3+** *(Dec 14, 2026)* | Newly cross-engine as of Dec 14, 2026; feature-detect for iOS `<= 27.2`. |

---

## 36.2 `VirtualKeyboard` API, `env(keyboard-inset-*)` & Cross-Browser Reality

### 36.2.1 Exact API Surface & Hidden Chromium Quirks

The W3C VirtualKeyboard API ([`w3c/editing/docs/virtualkeyboard/index.html:173-324`](https://github.com/w3c/editing/blob/85de9ff4a9816139d06fc2dc39d5dacdc456fddc/docs/virtualkeyboard/index.html#L173-L324), Blink [`third_party/blink/renderer/modules/virtualkeyboard/virtual_keyboard.idl:9-22`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/modules/virtualkeyboard/virtual_keyboard.idl#L9-L22)) exposes:

```webidl
[Exposed=Window, SecureContext]
interface VirtualKeyboard : EventTarget {
  void show();
  void hide();
  readonly attribute DOMRect boundingRect;
  attribute boolean overlaysContent;
  attribute EventHandler ongeometrychange;
};

partial interface ElementContentEditable {
  [CEReactions] attribute DOMString virtualKeyboardPolicy; // "" | "auto" | "manual"
};
```

Auditing Blink's live implementation ([`virtual_keyboard.cc:28-160`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/modules/virtualkeyboard/virtual_keyboard.cc#L28-L160), [`local_frame.cc:3971-4018`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/frame/local_frame.cc#L3971-L4018), [`CompositorViewHolder.java:1465-1512`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/chrome/android/java/src/org/chromium/chrome/browser/compositor/CompositorViewHolder.java#L1465-L1512)) reveals **five non-obvious traps** that routinely bite production teams:

1. **`SecureContext` Gate (`virtual_keyboard.idl:11`)**: `navigator.virtualKeyboard` is `undefined` on plain `http://` LAN test URLs (such as `http://192.168.x.x:3000` during mobile device debugging), even on Chrome Android!
2. **Top-Level Browsing Context Restriction (`virtual_keyboard.cc:76-77, 96-108`)**: Setting `navigator.virtualKeyboard.overlaysContent = true` inside an `<iframe>` silently fails (`!window->GetFrame()->IsOutermostMainFrame()`) and logs `"Setting overlaysContent is only supported from the top level browsing context"`. An embedded editor inside an iframe cannot opt itself into `overlaysContent` — the host top-level document must opt in, after which Chromium propagates `boundingRect` (intersected with the iframe's own viewport) down the focus chain.
3. **`show()` Activation Subtlety vs. `hide()` (`virtual_keyboard.cc:28-29, 127-160`)**: Although the inline comment at `line 133` mentions transient activation, Blink actually checks **`HasStickyUserActivation()`** (or `HadStickyUserActivationBeforeNavigation()` under `kShowKeyboardIfLastPageHadGesture`, enabled by default!). On Windows tablets, OS heuristics additionally require the triggering pointer to be touch or pen ([`virtualkeyboard/index.html:186-188`](https://github.com/w3c/editing/blob/85de9ff4a9816139d06fc2dc39d5dacdc456fddc/docs/virtualkeyboard/index.html#L186-L188)). Conversely, `navigator.virtualKeyboard.hide()` (`lines 152-160`) requires **no** user activation.
4. **THE `env(keyboard-inset-bottom)` VS. `env(keyboard-inset-height)` TRAP (`local_frame.cc:3971-4018`, `base/features.cc:190`, `CompositorViewHolder.java:1494-1507`)**:
   - Many developers assume `env(keyboard-inset-bottom)` behaves like `env(safe-area-inset-bottom)` and write `padding-bottom: env(keyboard-inset-bottom)`. **That is WRONG!**
   - Per [`w3c/editing/docs/virtualkeyboard/index.html:319-322`](https://github.com/w3c/editing/blob/85de9ff4a9816139d06fc2dc39d5dacdc456fddc/docs/virtualkeyboard/index.html#L319-L322), the four edge variables (`top`, `right`, `bottom`, `left`) define the **keyboard rectangle's insets from each viewport edge** (whereas `width` and `height` are its dimensions).
   - For a bottom-docked keyboard occupying `[x=0, y=520, width=390, height=324]` in a `390×844` viewport:
     - **Before `kVirtualKeyboardGeometryAndInsetFixes`** (historical Chromium 94–2025 bug!): `CompositorViewHolder.java:1503-1506` passed `appRect.top` (the status bar top!) as `y`, AND `local_frame.cc:3987-3988` passed `visible_rect.bottom()` (distance from TOP = `844px`!) into `keyboard-inset-bottom`!
     - **With `kVirtualKeyboardGeometryAndInsetFixes`** (enabled by default in [`base/features.cc:189-190`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/base/features.cc#L189-L190) and [`local_frame.cc:3989-4014`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/frame/local_frame.cc#L3989-L4014)):
       - `env(keyboard-inset-top)` = `520px`
       - `env(keyboard-inset-bottom)` = `max(0, viewport_height - visible_rect.bottom())` = **`0px`**!
       - `env(keyboard-inset-height)` = **`324px`**!
   - **Rule**: Always size bottom spacers, composers, and sticky toolbars with **`env(keyboard-inset-height, 0px)`** (never `env(keyboard-inset-bottom)`!).
5. **Opt-In Required for Populated `boundingRect` (`render_widget_host_view_android.cc:834-840`)**:
   ```cpp
   if (GetVirtualKeyboardMode() != ui::mojom::VirtualKeyboardMode::kOverlaysContent) {
     return;
   }
   ```
   If you forget to set `navigator.virtualKeyboard.overlaysContent = true` (or `<meta name="viewport" content="interactive-widget=overlays-content">`), **`geometrychange` NEVER FIRES** and `boundingRect` stays `0×0` permanently!

### 36.2.2 Cross-Browser Fallback Strategy (`window.visualViewport` + `resize` / `scroll`)

Because **iOS Safari / `WKWebView`** and **Firefox Android** do **not** implement `navigator.virtualKeyboard` or `env(keyboard-inset-*)` (`§36.1.5`), any cross-browser gesture or bottom-sheet UI must adopt a **tiered detection & layout strategy**:

| Tier | Target Browsers | Mechanism | Layout / CSS Binding |
| --- | --- | --- | --- |
| **Tier 1 (Native Overlay)** | Chrome / Edge Android `94+`, ChromeOS, Windows touch | `navigator.virtualKeyboard.overlaysContent = true` + `geometrychange` | `env(keyboard-inset-height, 0px)` or `--vks-keyboard-inset-bottom` synced from `boundingRect.height` |
| **Tier 2 (`resizes-visual` Fallback)** | iOS Safari `13–27.3+`, Firefox Android `68–133+`, HTTP Chrome Android | `window.visualViewport` **`resize` + `scroll`** listeners | Compute `inset = (window.innerHeight / vv.scale) - vv.height`; gate against pinch-zoom (`vv.scale`) and small browser-chrome deltas (`< 100 CSS px`) |
| **Tier 3 (`resizes-content` Opt-In)** | Chrome Android `108+`, Firefox Android `133+`, Safari iOS `27.3+` | `<meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content">` | Browser shrinks ICB & `100vh`/`100dvh`/`position: fixed; bottom: 0` natively — **caveat**: triggers full-document relayout on keyboard open/close (hazardous for heavy canvases and still unsupported on iOS `<= 27.2`!) |

**Critical Pinch-Zoom Guard**: Naive fallback code (`const kbd = window.innerHeight - window.visualViewport.height`) catastrophically misclassifies **2× pinch-zoom** as a `422 px` phantom keyboard (since zooming 2× on an `844 px` viewport shrinks `visualViewport.height` to `422 CSS px`!). Always normalize by `visualViewport.scale`:
```ts
const expectedUnoccludedHeight = window.innerHeight / Math.max(vv.scale, 0.01);
const rawInset = expectedUnoccludedHeight - vv.height;
const keyboardInsetBottom = rawInset >= 100 ? rawInset : 0;
```

### 36.2.3 Floating, Split & Undocked Keyboards (The Zero-Shrink Trap)

On **iPadOS** (pinch-to-shrink floating keyboard or split thumb keyboard), **Android tablets / foldables** (Gboard floating mode, Samsung One UI floating keyboard), and **Windows touch tablets** (undocked touch keyboard), the OSK floats freely over the window instead of docking to the bottom edge.

All three primary sources confirm that **floating keyboards produce `keyboardInsetBottom === 0` everywhere**:

1. **WebKit iOS / iPadOS ([`Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm:3861-3863, 3194`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm#L3861-L3863))**:
   ```objc
   _inputViewBoundsInWindow = ([&] {
       if (UIPeripheralHost.sharedInstance.isUndocked)
           return CGRectZero;
       ...
   ```
   And at `line 3194` inside `-[WKWebView _contentRectForUserInteraction]`: `// FIXME: handle split keyboard.` Because `_inputViewBoundsInWindow` is forced to `CGRectZero`, **neither** `visualViewport.height` (under `resizes-visual`) **nor** `viewLayoutSize` (under Safari 27.3 `resizes-content`, `line 2759: if (CGRectIsEmpty(keyboardInView)) return size;`) shrinks by even 1 pixel!
2. **Chromium / Android (`CompositorViewHolder.java:1467-1486`, [`MSEdgeExplainers/VirtualKeyboardAPI/explainer.md:29-31`](https://github.com/MicrosoftEdge/MSEdgeExplainers/blob/f253d3ace6c380717b8c6b98fdc149f57f3350af/VirtualKeyboardAPI/explainer.md#L29-L31))**:
   - Android's `WindowInsets.Type.ime().bottom` returns `0` for floating IMEs, so `KeyboardVisibilityDelegate.calculateTotalKeyboardHeight()` returns `0` — meaning **both** `window.innerHeight - visualViewport.height` AND `navigator.virtualKeyboard.boundingRect.height` are **`0`**!
   - The official Edge Explainer (`lines 29-31`) makes this an explicit **Non-Goal**: *"This proposal is currently scoped to exposing information about docked virtual keyboards... we decided to not extend `geometrychange` event to the floating keyboards because we believe it is not practical or useful for the app to process and reflow continually as the keyboard is dragged around."*
3. **Architectural consequence**: Never conflate **"is a docked bottom space occluded?"** (`isDockedKeyboardOpen: keyboardInsetBottom >= 100`) with **"is the user currently editing with a keyboard?"** (`isEditableFocused && coarsePointer`). For layout offsets (`padding-bottom`, sheet height), use `keyboardInsetBottom` (which is rightly `0` for a floating keyboard so you don't waste `320 px` at the bottom!). For gesture policies (e.g., whether to call `activeElement.blur()` on swipe-down or avoid toggling a stateful `keyboardIsOpen` boolean via `height` delta!), track `isEditableFocused` independently (see `§36.4.1` and `ViewportKeyboardStabilizer` in `§36.5`).

---

## 36.3 Mobile Browser Chrome (URL Bar / Bottom Toolbar) Collapse & `svh` / `lvh` / `dvh` During Gestures

Even when no soft keyboard is open, mobile browsers dynamically collapse and expand their URL bars and bottom navigation toolbars during vertical scrolling — shifting the viewport dimensions by `~48–112 CSS px` **mid-gesture**.

### 36.3.1 Three-Engine Dynamic Chrome Mechanics

1. **Chrome Android (`cc/input/browser_controls_offset_manager.cc`)**:
   - In [`BrowserControlsOffsetManager::ScrollBy()`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/cc/input/browser_controls_offset_manager.cc#L484-L574) (`lines 484-574`), Chromium intercepts vertical compositor scroll deltas **before** scrolling the document root!
   - Look at `ScrollByPrecise()` (`lines 568-573`):
     ```cpp
     // applied_delta will negate any scroll on the content if the top browser
     // controls are showing in favor of hiding the controls and resizing the
     // content. If the top controls have no height, the content should scroll
     // immediately.
     gfx::Vector2dF applied_delta(0.0f, old_top_offset - ContentTopOffset());
     return pending_delta - applied_delta;
     ```
   - On `ScrollEnd()` (`lines 634-681`), if the URL bar is partially retracted, Chromium runs a snap animation bounded by `kShowHideMinDurationMs = 75` and `kShowHideMaxDurationMs = 200` (`lines 37-43`), returning per-frame `top_offset_delta` from `Animate()` (`lines 784-785`).
   - Notice `PinchBegin()` (`lines 683-687`) locks browser controls during pinch-zoom (`pinch_gesture_active_ = true`), preventing URL bar jumps during 2-finger scaling.
   - **Crucial interaction with `touch-action: none`**: Because `BrowserControlsOffsetManager::ScrollBy()` is driven exclusively by the compositor's **root scroll gesture** (`GestureScrollUpdate`), placing **`touch-action: none`** on a full-screen gesture canvas or bottom-sheet drag handle suppresses root scrolling entirely — **freezing browser chrome in place** so top/bottom URL bars never retract mid-drag! By contrast, **`touch-action: pan-y`** (e.g., on a vertically scrollable sheet or feed) *allows* the browser compositor to retract the URL bar while your `pointermove` listener is running!
2. **Safari iOS & iOS 26/27 Liquid Glass (`WKWebViewIOS.mm`, `LocalFrameView.cpp`)**:
   - Since iOS 15, Safari moved the address bar to the bottom by default, and starting in **iOS 26 / Safari 26–27** ([Ch. 16 (§5)](../part_5_browser_quirks_and_trackpads/16_safari_webkit_quirks_catalog.md)), Apple's **Liquid Glass** translucent floating tab/address pill sits overlaid near the bottom safe area (`_obscuredInsets`, `WKWebViewIOS.mm:1864, 2746-2750`).
   - Scrolling down collapses the Liquid Glass pill into a minimal compact bar (shrinking `_obscuredInsets.bottom` and expanding `unobscuredContentRect`), while scrolling up or tapping near the bottom edge expands it back. Because Safari's default bar is **bottom-anchored**, collapsing it expands `visualViewport.height` downward without shifting the top `clientY = 0` origin — *except* when the user opts into Safari's **"Top Address Bar"** setting (where top bar collapse shifts `clientY` exactly like Chrome Android!).
3. **Firefox Android (`nsPresContext.cpp`, `MobileViewportManager.cpp`)**:
   - Gecko tracks `mDynamicToolbarMaxHeight` and live `mDynamicToolbarHeight` in [`layout/base/nsPresContext.cpp:719-729, 2956-3045`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/layout/base/nsPresContext.cpp#L2956-L3045).
   - Firefox Android lets users dock the toolbar at either the **top** or **bottom** (default bottom on phones, top on tablets). As the toolbar moves, `nsPresContext::UpdateDynamicToolbarOffset()` (`lines 2999-3045`) updates `mDynamicToolbarHeight`, notifies `MobileViewportManager::UpdateVisualViewportSizeByDynamicToolbar()` (`MobileViewportManager.cpp:541-559`) to fire `visualViewport.resize`, and — at the `0` and `-mDynamicToolbarMaxHeight` endpoints (`lines 3029-3034`) — forces reflow of `position: fixed` and `position: sticky` frames and schedules `window.resize`.

### 36.3.2 The Coordinate-Jump & Velocity-Spike Bug During Top Chrome Collapse

Consider a user dragging a card or hybrid `pan-y` list upward on Chrome Android (or Firefox/Safari with top URL bar) while the `56 CSS px` top URL bar is visible:

1. **Frame $t_0$ (`t = 0 ms`)**: Top URL bar occupies physical screen $y_{\text{glass}} \in [0, 56)$. The layout viewport origin ($clientY = 0$) starts at $y_{\text{glass}} = 56$. User's finger rests at $y_{\text{glass}} = 300$, so `PointerEvent.clientY = 300 - 56 = 244`.
2. **Frame $t_1$ (`t = 16 ms`)**: User moves finger **upward** by `10 px` on physical glass ($y_{\text{glass}} = 290$). Because the element permits vertical scroll (`touch-action: pan-y`) or the compositor snaps the URL bar (`BrowserControlsOffsetManager::ScrollByPrecise:572-573`), the top URL bar retracts completely (`56 -> 0 px`).
3. **The coordinate inversion**: The layout viewport origin leaps **upward** to $y_{\text{glass}} = 0$! Now the finger at $y_{\text{glass}} = 290$ reports **`clientY = 290 - 0 = 290`**!
4. **Resulting corruption**:
   - True finger displacement on glass: **$-10\text{ px}$** (upward).
   - Raw `clientY` delta (`290 - 244`): **$+46\text{ px}$** (**downward** — opposite sign!).
   - Instantaneous velocity fed into a velocity tracker: $+46\text{ px} / 16\text{ ms} = +2,875\text{ px/s}$ **downward** — falsely triggering a swipe-down dismiss or pull-to-refresh while the user was swiping *up*!

**Exact Defenses**:
- On dedicated gesture canvases, sliders, and drag handles where page scrolling is not desired: apply **`touch-action: none`** (eliminates compositor browser-chrome movement completely).
- On hybrid scroll+drag surfaces (e.g., `touch-action: pan-y` carousels or scrollable bottom sheets): subscribe to `visualViewport` `resize`, detect small chrome-range height deltas (`0 < |Δvv.height| < 100 px` with `scale === 1` and no docked OSK), **rebase** the drag anchor by `-Δvv.height` (for top-anchored chrome), and **suppress velocity sampling** across the transition frame (`ViewportKeyboardStabilizer`, `§36.5`).

### 36.3.3 Live 3-Engine Audit of `svh` / `lvh` / `dvh` Mid-Drag Reflow Storms

CSS Values and Units Level 4 ([`w3c/csswg-drafts/css-values-4/Overview.bs:2227-2255`](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/css-values-4/Overview.bs#L2227-L2255)) explicitly warns authors that `dv*` units *"are not stable even while the viewport itself is unchanged. Using these units can cause content to resize e.g. while the user scrolls the page... costly in terms of performance"*, and allows UAs to either animate `dvh` continuously or snap discretely.

Auditing all three engines' live source reveals **dramatically different `100dvh` update cadences**:

| Engine & Pinned Source | `100svh` | `100lvh` | `100dvh` Update Cadence During Chrome Collapse | Mid-Drag Reflow Hazard on `height: 100dvh` |
| --- | --- | --- | --- | --- |
| **Blink** ([`local_frame_view.cc:1058-1125`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/frame/local_frame_view.cc#L1058-L1125)) | `layout_view->GetLayoutSize()` (static min) | `Small + (TotalHeight - TotalMinHeight) / scale` (static max) | **Discrete binary switch!** `browser_controls.ShrinkViewport() ? SmallViewportSize : LargeViewportSize` (`lines 1122-1124`) | Low per-frame thrash during slide, **but** causes a sudden `~56–100 px` snap-reflow the instant the toolbar finishes collapsing/expanding! |
| **Gecko** ([`nsPresContext.cpp:3036-3044`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/layout/base/nsPresContext.cpp#L3036-L3044), [`gecko.rs:323-355`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/servo/components/style/device/gecko.rs#L323-L355)) | `pc.mVisibleArea` (static min) | `mVisibleArea.height + mDynamicToolbarMaxHeight` (static max) | **Continuous per-frame invalidation!** Every `UpdateDynamicToolbarOffset()` computes `mVisibleArea + (MaxHeight - CurrentHeight)` and calls `StyleSet()->InvalidateForViewportUnits(OnlyDynamic::Yes)` (`line 3043`)! | **Severe layout thrashing on every single frame** of vertical scroll/drag on Firefox Android! Destroys 60/120 fps gesture frame budgets and spikes INP. |
| **WebKit** ([`LocalFrameView.cpp:7365-7498`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/page/LocalFrameView.cpp#L7472-L7498)) | `m_smallViewportSizeOverride` (static min) | `m_largeViewportSizeOverride` (static max) | Tracks `m_layoutViewportOverrideRect->size()` / `sizeForUnobscuredContent()` (`lines 7482-7494`), updating as Safari top/bottom bars or Liquid Glass pill collapse/expand | Triggers main-thread relayout + `ResizeObserver` / `getBoundingClientRect()` shifts during scroll/drag transitions; also shrinks with OSK under Safari 27.3 `resizes-content`. |

**Production CSS Rule for Gesture Surfaces**:
- **Never** set `height: 100dvh` on a full-screen gesture canvas, map container, WebGL viewport, or draggable bottom sheet.
- Use **`height: 100svh`** (guaranteed visible even with expanded toolbars, **zero** mid-scroll relayout on all 3 engines) for interactive canvases and bottom-sheet max-height constraints, **or** use **`height: 100lvh` + `transform: translate3d(...)`** driven by `visualViewport.height` (or `env(keyboard-inset-height, 0px)`) so all per-frame resizing stays on the GPU compositor without invalidating layout!

---

## 36.4 Mid-Gesture Keyboard Open/Close, Bottom-Sheet Dragging & iOS `.focus()` Scroll Fights

### 36.4.1 Production Audit: Bottom Sheets With `<input>` Inside (`emilkowalski/vaul@3e97aac6a3`)

Bottom sheets containing search inputs, comments, or checkout forms expose the hardest compound viewport-gesture bugs on the mobile web. Auditing the widely deployed open-source drawer [`emilkowalski/vaul`](https://github.com/emilkowalski/vaul/tree/3e97aac6a38e4481bade71d7233ed6002e80f9b0) (also examined for general drag physics in [Ch. 21 (§19)](../part_6_toolkits_and_domains/21_domain_architectures_and_history.md)) alongside live WebKit source reveals exactly what goes wrong when an `<input>` inside a `position: fixed; bottom: 0` sheet receives focus on iOS Safari:

```mermaid
sequenceDiagram
    participant U as User Finger
    participant DOM as Bottom Sheet (fixed; bottom: 0)
    participant WK as WebKit (WKWebViewIOS.mm)
    participant VV as window.visualViewport

    U->>DOM: Tap <input> inside bottom sheet
    DOM->>WK: focus (userIsInteracting = YES)
    WK->>WK: UIKeyboardWillShow (~250-350 ms slide)
    WK->>VV: Resize visualViewport (height: 844 -> 508)
    Note over WK: WKWebViewIOS.mm:1939-1973<br/>Centers input in visible area above OSK!<br/>Scrolls window.scrollY AND pans visualViewport.offsetTop!
    WK->>VV: Scroll visualViewport (offsetTop: 0 -> +180)
    Note over DOM: position: fixed stays anchored to LAYOUT viewport!<br/>Sheet detaches, floats off-screen or hides behind OSK
    VV-->>DOM: resize + scroll events (multiple frames)
    Note over DOM: If drag starts now and calls activeElement.blur():<br/>offsetTop snaps +180 -> 0 mid-drag -> sheet TELEPORTS!
```

1. **Why iOS Safari detaches `position: fixed` bottom sheets (`WKWebViewIOS.mm:1859-1974`)**:
   - When an `<input>` focuses, WebKit's `-[WKWebView _zoomToRevealFocusedElement]` / scroll-reveal routine (`WKWebViewIOS.mm:1859-1974`, constants `minimumHeightToShowContentAboveKeyboard = 106`, `caretOffsetFromWindowEdge = 8`) calculates `verticalSpaceInWebViewCoordinates = (visibleSize.height - focusedElementRectInNewScale.height()) / 2.0` (`line 1946`) and aggressively scrolls the root `WKScrollView` (`window.scrollY` AND `visualViewport.offsetTop`) to vertically center the input above the keyboard!
   - Under `resizes-visual`, `position: fixed; bottom: 0` remains pinned to the **layout viewport** bottom (now `336 px` *below* the visual viewport), while panning `visualViewport.offsetTop` lifts the page underneath — visibly detaching fixed backdrops, headers, and bottom sheets.
2. **Three real-world mitigations in `emilkowalski/vaul` (and their subtle failure modes)**:
   - **Body lock + `300 ms` toolbar shift correction ([`src/use-position-fixed.ts:33-71, 126-142`](https://github.com/emilkowalski/vaul/blob/3e97aac6a38e4481bade71d7233ed6002e80f9b0/src/use-position-fixed.ts#L33-L71))**: On Safari (excluding standalone PWAs, `line 131`), Vaul forces `document.body.style.setProperty('position', 'fixed', 'important')` with `top: -${scrollPos}px` to force Safari's bottom bar to appear *before* the drawer opens, then runs a `setTimeout(..., 300)` (`line 68`) to measure `bottomBarHeight = innerHeight - window.innerHeight` and nudge `document.body.style.top` up if the toolbar appeared.
   - **Pre-focus `translateY(-2000px)` Safari scroll-suppression trick ([`src/use-prevent-scroll.ts:157-209`](https://github.com/emilkowalski/vaul/blob/3e97aac6a38e4481bade71d7233ed6002e80f9b0/src/use-prevent-scroll.ts#L157-L209))**: Inside a non-passive `touchend` capture listener on inputs, Vaul calls `e.preventDefault()`, applies `target.style.transform = 'translateY(-2000px)'`, synchronously invokes `target.focus()` (preserving iOS `userIsInteracting`!), and clears the transform inside `requestAnimationFrame` — tricking WebKit's `CGRectContainsRect` visibility check (`WKWebViewIOS.mm:1931`) so Safari skips its violent root scroll, then scrolls the nested container manually after `visualViewport` `resize` (`line 198`).
   - **`visualViewport.resize` drawer repositioning ([`src/index.tsx:476-534`](https://github.com/emilkowalski/vaul/blob/3e97aac6a38e4481bade71d7233ed6002e80f9b0/src/index.tsx#L476-L534))**: Computes `diffFromInitial = window.innerHeight - window.visualViewport.height` (`lines 482-485`), toggles `keyboardIsOpen.current = !keyboardIsOpen.current` whenever `Math.abs(previousDiffFromInitial - diffFromInitial) > 60` (`lines 496-498`), and rewrites `drawerRef.current.style.bottom` and `.height`.
3. **Four concrete bugs exposed by auditing `vaul/src/index.tsx`**:
   - **Bug A — XOR toggle desync (`index.tsx:496-498`)**: Toggling `keyboardIsOpen.current = !keyboardIsOpen.current` whenever `|Δheight| > 60` inverts permanently if the OSK height changes by `> 60 px` while already open (e.g., switching from QWERTY to Emoji/GIF picker, or autofill suggestion strip appearing, or rotating device!). Always compute keyboard openness as a **stateless predicate** (`inset >= threshold`), never a boolean XOR flip!
   - **Bug B — Missing `visualViewport.scroll` listener (`index.tsx:532`)**: Vaul listens only to `visualViewport` `resize`, not `scroll`. When iOS pans `visualViewport.offsetTop` without changing `visualViewport.height` (e.g., tapping the keyboard's Next/Previous form arrows between two inputs), the bottom sheet stays stranded at the wrong vertical offset!
   - **Bug C — `event.pageY` anchor drift (`index.tsx:278, 366, 614`)**: Vaul tracks `pointerStart.current` and `draggedDistance` using **`event.pageY`**. If iOS Safari or the keyboard dismiss animation shifts `window.scrollY` or `visualViewport.offsetTop` during an active drag, `event.pageY` leaps instantaneously, corrupting both the sheet transform and the release velocity (`Math.abs(distMoved) / timeTaken`, `line 615`)!
   - **Bug D — Pinch-zoom false positive (`index.tsx:485`)**: `window.innerHeight - window.visualViewport.height` does not divide by `visualViewport.scale`, so pinching to zoom while an input is focused shrinks and lifts the drawer as if a giant keyboard opened.

### 36.4.2 Dismiss-Keyboard-on-Drag (`activeElement.blur()` in `pointermove`)

A ubiquitous mobile UX pattern is **"swipe down on the bottom sheet or message list to dismiss the keyboard"** (matching iOS Messages / WhatsApp `UIScrollViewKeyboardDismissModeInteractive`). Naive web implementations call `(document.activeElement as HTMLElement)?.blur()` inside `pointermove` as soon as `dy > 16 px`. Here is the exact cascade that breaks the gesture:

1. Finger drags down `18 px` (`sheetBottom = 524 + 18 = 542 px`, `keyboardInsetBottom = 320 px`, `visualViewport.offsetTop = 60 px`).
2. `pointermove` calls `activeElement.blur()`.
3. Immediately (within `1–3` animation frames, *while the finger is still pressed and moving downward*), the browser starts collapsing the `320 px` keyboard:
   - `visualViewport.offsetTop` snaps from `60 → 0` (shifting `clientY` by `-60 px` for a stationary finger).
   - `keyboardInsetBottom` drops from `320 → 0` (under `resizes-content`, or when the sheet is positioned via `bottom: var(--vks-keyboard-inset-bottom)`, the sheet's resting CSS bottom teleports **downward by `320 px`**, from `524 → 844 px`!).
4. Without coordinate rebasing:
   - A bottom-anchored sheet teleports `320 px` below the user's fingertip (`542 → 862 px`), slamming off-screen!
   - The `clientY` discontinuity injects a synthetic `-60 px / 16 ms = -3,750 px/s` (or `+320 px / 16 ms = +20,000 px/s`) velocity spike into the gesture recognizer's velocity tracker — either aborting the drag or triggering an unintended high-velocity dismiss fling!

**Exact Solution (verified mathematically in `§36.5`)**:
- Track drag positions in **visual-viewport space**: $y_{\text{visual}} = \text{clientY} - \text{visualViewport.offsetTop}$ (automatically invariant to `visualViewport.offsetTop` snaps!).
- Maintain a **per-drag rebase accumulator** (`accumulatedRebaseY`):
  - For **`anchorEdge = 'top'`** (full-screen canvas / top-anchored drawer): bottom keyboard collapse adds `rebaseDeltaY = 0` (`visualY` already cancelled `offsetTop`!).
  - For **`anchorEdge = 'bottom'`** (bottom-anchored sheet whose resting CSS bottom moves by `-ΔkeyboardInsetBottom`): add `rebaseDeltaY = ΔkeyboardInsetBottom` (e.g., `-320 px`) to `accumulatedRebaseY` on the exact frame the inset changes, keeping `restingBottom + dy` **invariant to 0.0 px**!
- Open a **velocity-suppression window** (`suppressVelocityUntilMs = now + 300..350 ms` on explicit `dismissKeyboardWithoutJump()`, and `+80 ms` on any unexpected `visualViewport` geometry jump) during which `stepDx = 0, stepDy = 0`, preventing any corrupted inter-frame derivative from poisoning `LSQ2` / EMA velocity trackers!

### 36.4.3 The iOS Programmatic `.focus()` User-Activation Trap (Live WebKit Proof)

Gesture libraries that distinguish single-tap from double-tap using a `250–300 ms` `setTimeout` delay — or UI frameworks that mount a modal `<input>` asynchronously after a `Promise` / `requestAnimationFrame` / animation tick — consistently fail to raise the iOS software keyboard even though `document.activeElement === input` becomes `true`!

Live WebKit source in [`Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm:7985-8057`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L7985-L8057) (`19c724ed81`) proves why. Inside `-[WKContentView _elementDidFocus:userIsInteracting:...]`, under Safari's default `_WKFocusStartsInputSessionPolicyAuto`:

```objc
case _WKFocusStartsInputSessionPolicyAuto:
    if (userIsInteracting)
        return YES;
    if (_keyboardDismissedInCurrentPresentationUpdate && !_editingEndedByUser)
        return YES;
    if (self.isFirstResponder || _becomingFirstResponder) {
        if (activityStateChanges && activityStateChanges != WebCore::ActivityState::IsFocused)
            return YES;
        if (_isChangingFocus)
            return YES;
        if ([self _shouldShowKeyboardForElementIgnoringInputMode:information] && UIKeyboard.isInHardwareKeyboardMode)
            return YES;
    }
    return NO;
```

If `shouldShowInputView` evaluates to `NO`, line `8054-8056` executes `page->setIsShowingInputViewForFocusedElement(information.frameID(), false); return;` — leaving DOM focus on the element **without raising the software keyboard**!

**Three critical deductions directly from `WKContentViewInteraction.mm:8002-8026`**:
1. **`userIsInteracting` is synchronous**: It is `YES` **only** during the synchronous dispatch stack of a trusted user gesture (`touchend`, `pointerup`, or `click` — **not** `touchstart` alone if the gesture later cancels, and **never** inside `setTimeout`, `requestAnimationFrame`, `MutationObserver`, or `await` continuations!). Note that even if HTML's 5-second transient `navigator.userActivation.isActive` is `true` ([Ch. 24 (§14)](../part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md)), iOS WebKit's `userIsInteracting` flag has **already cleared** by the next task turn!
2. **Focus-transfer exception (`line 8019: if (_isChangingFocus) return YES;`)**: If the user ALREADY has another input focused (so `self.isFirstResponder` is `YES` and the keyboard is already open), transferring `.focus()` asynchronously to a second input *does* keep the keyboard open — which is why developers sometimes use a pre-mounted hidden/proxy `<input>` focused synchronously in `pointerup`/`click`, then hand off focus once async modal content mounts!
3. **`inputmode="none"` bypass (`line 7834`)**: `_shouldShowKeyboardForElement:` immediately returns `NO` when `inputmode="none"`, giving cross-browser parity with `virtualkeyboardpolicy="manual"` for custom numeric keypads or canvas formulas without needing the Chromium-only `VirtualKeyboard` API.

### 36.4.4 Android Back Button, Predictive Back & `CloseWatcher` Ordering

On Android 13–16+ (including Android 15/16 Predictive Back animations), pressing the system Back button or performing an edge-back swipe while an `<input>` inside a bottom sheet is focused follows a strict **two-layer priority stack** verified in Chromium's [`BackPressHandler.java:59-90`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/components/browser_ui/widget/android/java/src/org/chromium/components/browser_ui/widget/gesture/BackPressHandler.java#L59-L90) and [`close_watcher.cc:44-90`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/html/closewatcher/close_watcher.cc#L44-L90):

| Back Gesture Sequence | Consuming Layer | Exact Priority / Mechanism | Observable Effect in Web App |
| --- | --- | --- | --- |
| **Back #1 (OSK open)** | **Android OS `WindowManager` / `InputMethodService`** | OS intercepts Back *before* Chrome's `Activity` receives `OnBackInvokedCallback` (Predictive Back animates IME downward!) | Soft keyboard collapses (`visualViewport.resize` / `geometrychange` fires). **`CloseWatcher` does NOT fire! `popstate` does NOT fire!** **Quirk**: `document.activeElement` frequently **remains** on the `<input>` even though the keyboard is now closed! |
| **Back #2 (selection/autofill open)** | Chrome `BackPressManager` | `SELECTION_POPUP = 9`, `MANUAL_FILLING = 10` (`BackPressHandler.java:71-72`) | Dismisses floating Copy/Paste toolbar or autofill accessory sheet before web content sees Back. |
| **Back #3 (bottom sheet / `<dialog>` / `[popover]` open)** | Chrome `BackPressManager` → Blink `CloseWatcher` | `CLOSE_WATCHER = 17` (`BackPressHandler.java:79`), strictly higher priority than `TAB_HISTORY = 20` (`line 82`)! | Fires cancelable `cancel` event then `close` event on the topmost `CloseWatcher` (dismissing the bottom sheet cleanly without navigating away!). |
| **Back #4 (all overlays closed)** | Chrome `BackPressManager` | `TAB_HISTORY = 20` (`BackPressHandler.java:82`) | Navigates back in session history (`popstate` / page unload). |

**Critical Hazard on Back #1**: Because Android Back #1 dismisses the IME *without blurring `document.activeElement`*, tapping the same `<input>` again won't trigger a fresh `focus` event (it is already focused!), and if your bottom-sheet gesture logic checks `document.activeElement === input` to assume the keyboard is open, it will be **wrong** until you also verify `isDockedKeyboardOpen` via `ViewportKeyboardStabilizer`! (Always `blur()` the active element when `keyboardInsetBottom` transitions from `>= 100` back to `0` if your UX expects keyboard dismissal to end editing — being careful **not** to blur floating keyboards whose inset was `0` all along!)

With **Safari 27.3** shipping `CloseWatcher` on December 14, 2026 (`§36.1.5`), custom draggable bottom sheets should register a `new CloseWatcher()` when opened (feature-detected, with `Escape` `keydown` fallback for Safari `<= 27.2`) so Android Back #2/#3 dismisses the sheet instead of popping browser history — and never hijack `history.pushState()` for modals unless supporting pre-2026 browsers.

---

## 36.5 Standalone TypeScript Reference: `ViewportKeyboardStabilizer`

The following zero-dependency, strict TypeScript module unifies `navigator.virtualKeyboard` (`overlaysContent` + `geometrychange`) with a pinch-zoom-safe `window.visualViewport` (`resize` + `scroll`) fallback, distinguishes docked vs. floating/hardware keyboards, provides exact **top-anchored and bottom-anchored mid-drag coordinate rebasing + velocity-spike suppression**, and includes iOS-safe `focusInputSynchronously()` and `dismissKeyboardWithoutJump()` helpers. Verified end-to-end under Node.js v22 (`node --experimental-strip-types`) across 7 deterministic simulation tests (VirtualKeyboard overlays, iOS `resizes-visual` + 2× pinch-zoom immunity + floating keyboard, bottom-sheet mid-drag blur rebase, top-chrome collapse rebase, `resizes-content`, synchronous focus scroll-rollback, and top-anchored canvas drag).

```ts
// Standalone, zero-dependency TypeScript reference implementation:
// ViewportKeyboardStabilizer — unified VirtualKeyboard + VisualViewport
// observer, floating-keyboard-safe detector, mid-drag coordinate rebaser,
// and iOS-safe synchronous focus / jump-free keyboard dismissal helpers.

export type KeyboardResizeMode =
  | 'resizes-visual'
  | 'resizes-content'
  | 'overlays-content'
  | 'unknown';

export type KeyboardPresentation = 'closed' | 'docked' | 'floating-or-hardware';

export type ViewportShiftKind =
  | 'keyboard'
  | 'chrome'
  | 'pan'
  | 'zoom'
  | 'orientation';

export type DragAnchorEdge = 'top' | 'bottom';

export interface RectLike {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ViewportKeyboardSnapshot {
  readonly timestamp: number;
  readonly resizeMode: KeyboardResizeMode;
  readonly usesVirtualKeyboardApi: boolean;
  readonly keyboardInsetBottom: number;
  readonly keyboardRect: RectLike;
  readonly visualWidth: number;
  readonly visualHeight: number;
  readonly visualOffsetLeft: number;
  readonly visualOffsetTop: number;
  readonly scale: number;
  readonly layoutWidth: number;
  readonly layoutHeight: number;
  readonly scrollX: number;
  readonly scrollY: number;
  readonly isEditableFocused: boolean;
  readonly isDockedKeyboardOpen: boolean;
  readonly isKeyboardLikelyOpen: boolean;
  readonly keyboardPresentation: KeyboardPresentation;
  readonly isChromeResizing: boolean;
}

export interface ViewportShiftEvent {
  readonly kind: ViewportShiftKind;
  readonly anchorEdge: DragAnchorEdge;
  readonly previous: ViewportKeyboardSnapshot;
  readonly current: ViewportKeyboardSnapshot;
  readonly deltaOffsetLeft: number;
  readonly deltaOffsetTop: number;
  readonly deltaVisualHeight: number;
  readonly deltaLayoutHeight: number;
  readonly deltaKeyboardInsetBottom: number;
  /**
   * Exact compensation added to drag displacement (dx, dy) when viewport
   * geometry shifts mid-drag so the dragged surface remains locked to the
   * user's fingertip with zero teleportation.
   */
  readonly rebaseDeltaX: number;
  readonly rebaseDeltaY: number;
  /**
   * True when velocity trackers must discard the current interval's sample
   * because the coordinate frame itself moved during the frame.
   */
  readonly shouldSuppressVelocitySample: boolean;
}

export interface DragRebaseSession {
  readonly pointerId: number;
  readonly anchorEdge: DragAnchorEdge;
  readonly startVisualX: number;
  readonly startVisualY: number;
  readonly lastVisualX: number;
  readonly lastVisualY: number;
  readonly accumulatedRebaseX: number;
  readonly accumulatedRebaseY: number;
  readonly suppressedVelocityFrames: number;
}

export interface StabilizerOptions {
  /** Opt into navigator.virtualKeyboard.overlaysContent = true when supported. */
  readonly preferOverlaysContent?: boolean;
  /** Minimum height delta (CSS px) to classify a viewport shrink as a docked OSK. Default: 100. */
  readonly keyboardHeightThresholdPx?: number;
  /** Assume mobile browser chrome collapses at the top edge (Chrome Android) vs bottom (Safari iOS). */
  readonly chromeAnchorEdge?: 'top' | 'bottom';
  /** Mirror computed metrics to CSS custom properties on documentElement. */
  readonly syncCssVariables?: boolean;
  /** Optional window/document injection for SSR or deterministic unit tests. */
  readonly env?: StabilizerEnvironment;
  /** Callback fired whenever keyboard or viewport geometry changes. */
  readonly onChange?: (snapshot: ViewportKeyboardSnapshot) => void;
  /** Callback fired when viewport shifts while a pointer drag session is active. */
  readonly onViewportShift?: (event: ViewportShiftEvent) => void;
}

export interface VirtualKeyboardLike extends EventTarget {
  overlaysContent: boolean;
  readonly boundingRect: RectLike;
  show(): void;
  hide(): void;
}

export interface VisualViewportLike extends EventTarget {
  readonly width: number;
  readonly height: number;
  readonly offsetLeft: number;
  readonly offsetTop: number;
  readonly pageLeft: number;
  readonly pageTop: number;
  readonly scale: number;
}

export interface ElementLike {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
  readonly style?: { setProperty?(k: string, v: string): void; transform?: string };
  getAttribute?(name: string): string | null;
  focus?(options?: { preventScroll?: boolean }): void;
  blur?(): void;
}

export interface StabilizerEnvironment {
  readonly window: EventTarget & {
    readonly innerWidth: number;
    readonly innerHeight: number;
    readonly scrollX: number;
    readonly scrollY: number;
    readonly visualViewport?: VisualViewportLike | null;
    scrollTo?(x: number, y: number): void;
    matchMedia?(query: string): { readonly matches: boolean };
  };
  readonly document: EventTarget & {
    readonly activeElement: ElementLike | null;
    readonly documentElement?: {
      readonly clientWidth: number;
      readonly clientHeight: number;
      readonly style?: { setProperty(name: string, value: string): void };
    } | null;
    querySelector?(selector: string): ElementLike | null;
  };
  readonly navigator?: {
    readonly virtualKeyboard?: VirtualKeyboardLike;
    readonly maxTouchPoints?: number;
  };
  readonly now?: () => number;
  readonly requestAnimationFrame?: (cb: () => void) => number;
}

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

export function isEditableElement(el: ElementLike | null | undefined): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = (el.tagName ?? '').toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = (el.getAttribute?.('type') ?? 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

export function parseInteractiveWidgetMeta(content: string | null | undefined): KeyboardResizeMode {
  if (!content) return 'resizes-visual';
  const match = content.match(/(?:^|[,;\s])interactive-widget\s*=\s*([a-z-]+)/i);
  if (!match) return 'resizes-visual';
  const value = match[1].toLowerCase();
  if (value === 'resizes-visual' || value === 'resizes-content' || value === 'overlays-content') {
    return value;
  }
  return 'resizes-visual';
}

export class ViewportKeyboardStabilizer {
  private readonly env: StabilizerEnvironment;
  private readonly now: () => number;
  private readonly keyboardHeightThresholdPx: number;
  private readonly chromeAnchorEdge: 'top' | 'bottom';
  private readonly syncCssVariables: boolean;
  private readonly onChange?: (snapshot: ViewportKeyboardSnapshot) => void;
  private readonly onViewportShift?: (event: ViewportShiftEvent) => void;

  private readonly ac = new AbortController();
  private readonly vk: VirtualKeyboardLike | null;
  private readonly vv: VisualViewportLike | null;

  private baselineLayoutHeight: number;
  private baselineOrientationWidth: number;
  private snapshot: ViewportKeyboardSnapshot;

  private activeDrag: {
    pointerId: number;
    anchorEdge: DragAnchorEdge;
    startVisualX: number;
    startVisualY: number;
    lastVisualX: number;
    lastVisualY: number;
    accumulatedRebaseX: number;
    accumulatedRebaseY: number;
    suppressVelocityUntilMs: number;
    suppressedVelocityFrames: number;
  } | null = null;

  constructor(options: StabilizerOptions = {}) {
    const resolvedEnv: StabilizerEnvironment =
      options.env ?? {
        window: globalThis.window as unknown as StabilizerEnvironment['window'],
        document: globalThis.document as unknown as StabilizerEnvironment['document'],
        navigator: globalThis.navigator as unknown as StabilizerEnvironment['navigator'],
        now: () => performance.now(),
        requestAnimationFrame: (cb) => globalThis.requestAnimationFrame(cb),
      };

    this.env = resolvedEnv;
    this.now = resolvedEnv.now ?? (() => performance.now());
    this.keyboardHeightThresholdPx = options.keyboardHeightThresholdPx ?? 100;
    this.chromeAnchorEdge = options.chromeAnchorEdge ?? 'top';
    this.syncCssVariables = options.syncCssVariables ?? false;
    this.onChange = options.onChange;
    this.onViewportShift = options.onViewportShift;

    this.vk = resolvedEnv.navigator?.virtualKeyboard ?? null;
    this.vv = resolvedEnv.window.visualViewport ?? null;

    if (this.vk && options.preferOverlaysContent) {
      try {
        this.vk.overlaysContent = true;
      } catch {
        // Ignored inside cross-origin or non-top-level browsing contexts.
      }
    }

    this.baselineLayoutHeight = this.readLayoutHeight();
    this.baselineOrientationWidth = this.readLayoutWidth();
    this.snapshot = this.computeSnapshot();
    this.writeCssVariables(this.snapshot);
    this.attachListeners();
  }

  public getSnapshot(): ViewportKeyboardSnapshot {
    return this.snapshot;
  }

  /**
   * Starts a viewport-stabilized drag session.
   * - Use `anchorEdge = 'top'` for canvases or top-positioned elements.
   * - Use `anchorEdge = 'bottom'` for bottom sheets positioned via
   *   `bottom: var(--vks-keyboard-inset-bottom)` or `bottom: 0` under `resizes-content`.
   */
  public beginDrag(
    pointerId: number,
    clientX: number,
    clientY: number,
    anchorEdge: DragAnchorEdge = 'top',
  ): DragRebaseSession {
    const vx = clientX - this.snapshot.visualOffsetLeft;
    const vy = clientY - this.snapshot.visualOffsetTop;
    this.activeDrag = {
      pointerId,
      anchorEdge,
      startVisualX: vx,
      startVisualY: vy,
      lastVisualX: vx,
      lastVisualY: vy,
      accumulatedRebaseX: 0,
      accumulatedRebaseY: 0,
      suppressVelocityUntilMs: 0,
      suppressedVelocityFrames: 0,
    };
    return this.getDragSession()!;
  }

  /**
   * Projects raw PointerEvent (clientX, clientY) into viewport-shift-stabilized
   * drag coordinates. Returns cumulative displacement (dx, dy) and velocity-safe
   * per-frame deltas (stepDx, stepDy).
   */
  public projectDragPoint(
    pointerId: number,
    clientX: number,
    clientY: number,
  ): {
    readonly dx: number;
    readonly dy: number;
    readonly stepDx: number;
    readonly stepDy: number;
    readonly suppressVelocity: boolean;
  } {
    const drag = this.activeDrag;
    if (!drag || drag.pointerId !== pointerId) {
      return { dx: 0, dy: 0, stepDx: 0, stepDy: 0, suppressVelocity: true };
    }

    const vx = clientX - this.snapshot.visualOffsetLeft;
    const vy = clientY - this.snapshot.visualOffsetTop;

    const nowMs = this.now();
    const suppressVelocity = nowMs <= drag.suppressVelocityUntilMs;
    const stepDx = suppressVelocity ? 0 : vx - drag.lastVisualX;
    const stepDy = suppressVelocity ? 0 : vy - drag.lastVisualY;
    if (suppressVelocity) {
      drag.suppressedVelocityFrames += 1;
    }

    drag.lastVisualX = vx;
    drag.lastVisualY = vy;

    const dx = vx - drag.startVisualX + drag.accumulatedRebaseX;
    const dy = vy - drag.startVisualY + drag.accumulatedRebaseY;

    return { dx, dy, stepDx, stepDy, suppressVelocity };
  }

  public endDrag(pointerId: number): void {
    if (this.activeDrag && this.activeDrag.pointerId === pointerId) {
      this.activeDrag = null;
    }
  }

  public getDragSession(): DragRebaseSession | null {
    if (!this.activeDrag) return null;
    return {
      pointerId: this.activeDrag.pointerId,
      anchorEdge: this.activeDrag.anchorEdge,
      startVisualX: this.activeDrag.startVisualX,
      startVisualY: this.activeDrag.startVisualY,
      lastVisualX: this.activeDrag.lastVisualX,
      lastVisualY: this.activeDrag.lastVisualY,
      accumulatedRebaseX: this.activeDrag.accumulatedRebaseX,
      accumulatedRebaseY: this.activeDrag.accumulatedRebaseY,
      suppressedVelocityFrames: this.activeDrag.suppressedVelocityFrames,
    };
  }

  /**
   * Synchronously focuses an editable element inside a trusted user gesture
   * (touchend / pointerup / click) so iOS WebKit's `userIsInteracting` gate
   * raises the soft keyboard without jumping the layout viewport.
   */
  public focusInputSynchronously(
    input: ElementLike,
    options: { readonly preventIosScrollJump?: boolean } = {},
  ): void {
    const win = this.env.window;
    const savedX = win.scrollX;
    const savedY = win.scrollY;

    if (options.preventIosScrollJump && input.style) {
      const prevTransform = input.style.transform ?? '';
      input.style.transform = 'translateY(-2000px)';
      input.focus?.({ preventScroll: true });
      const raf = this.env.requestAnimationFrame ?? ((cb: () => void) => { cb(); return 0; });
      raf(() => {
        if (input.style) input.style.transform = prevTransform;
        if (win.scrollX !== savedX || win.scrollY !== savedY) {
          win.scrollTo?.(savedX, savedY);
        }
      });
    } else {
      input.focus?.({ preventScroll: true });
      if (win.scrollX !== savedX || win.scrollY !== savedY) {
        win.scrollTo?.(savedX, savedY);
      }
    }

    if (this.vk && input.getAttribute?.('virtualkeyboardpolicy') === 'manual') {
      this.vk.show();
    }

    this.refresh();
  }

  /**
   * Dismisses the soft keyboard during an active drag without causing a sheet
   * teleport or a velocity-tracker spike on the ensuing visualViewport resize.
   */
  public dismissKeyboardWithoutJump(settleWindowMs = 350): void {
    const active = this.env.document.activeElement;
    if (this.activeDrag) {
      this.activeDrag.suppressVelocityUntilMs = this.now() + settleWindowMs;
    }
    if (this.vk) {
      try {
        this.vk.hide();
      } catch {
        // Ignore on unsupported hosts.
      }
    }
    if (isEditableElement(active)) {
      active?.blur?.();
    }
    this.refresh();
  }

  /** Forces an immediate recomputation (also triggered by viewport/focus events). */
  public refresh(): ViewportKeyboardSnapshot {
    const previous = this.snapshot;
    const current = this.computeSnapshot();
    this.snapshot = current;

    const changed =
      previous.keyboardInsetBottom !== current.keyboardInsetBottom ||
      previous.visualWidth !== current.visualWidth ||
      previous.visualHeight !== current.visualHeight ||
      previous.visualOffsetTop !== current.visualOffsetTop ||
      previous.visualOffsetLeft !== current.visualOffsetLeft ||
      previous.layoutHeight !== current.layoutHeight ||
      previous.scale !== current.scale ||
      previous.isEditableFocused !== current.isEditableFocused ||
      previous.isDockedKeyboardOpen !== current.isDockedKeyboardOpen ||
      previous.keyboardPresentation !== current.keyboardPresentation;

    if (!changed) {
      return current;
    }

    this.writeCssVariables(current);
    this.onChange?.(current);

    const deltaOffsetLeft = current.visualOffsetLeft - previous.visualOffsetLeft;
    const deltaOffsetTop = current.visualOffsetTop - previous.visualOffsetTop;
    const deltaVisualHeight = current.visualHeight - previous.visualHeight;
    const deltaLayoutHeight = current.layoutHeight - previous.layoutHeight;
    const deltaKeyboardInsetBottom =
      current.keyboardInsetBottom - previous.keyboardInsetBottom;
    const deltaScale = current.scale - previous.scale;
    const deltaLayoutWidth = current.layoutWidth - previous.layoutWidth;

    const geometryChanged =
      deltaOffsetLeft !== 0 ||
      deltaOffsetTop !== 0 ||
      deltaVisualHeight !== 0 ||
      deltaLayoutHeight !== 0 ||
      deltaKeyboardInsetBottom !== 0 ||
      deltaScale !== 0 ||
      deltaLayoutWidth !== 0;

    if (this.activeDrag && geometryChanged) {
      const kind = this.classifyShift(
        previous,
        current,
        deltaVisualHeight,
        deltaLayoutHeight,
        deltaOffsetTop,
        deltaKeyboardInsetBottom,
      );
      const anchorEdge = this.activeDrag.anchorEdge;
      let rebaseDeltaX = 0;
      let rebaseDeltaY = 0;

      if (kind === 'chrome' && this.chromeAnchorEdge === 'top') {
        // When top browser chrome collapses (+deltaVisualHeight), the viewport
        // origin moves UP on physical glass, shifting clientY/visualY positively
        // for a stationary finger. Subtract deltaVisualHeight to stay glass-locked.
        rebaseDeltaY = -deltaVisualHeight;
      } else if (kind === 'keyboard' && anchorEdge === 'bottom') {
        // When a bottom-anchored sheet's resting CSS bottom moves down by
        // -deltaKeyboardInsetBottom (e.g. keyboard dismisses: -320px), offset
        // translateY by +deltaKeyboardInsetBottom so restingBottom + dy stays fixed.
        rebaseDeltaY = deltaKeyboardInsetBottom;
      }

      const shouldSuppressVelocitySample =
        kind === 'keyboard' ||
        kind === 'chrome' ||
        kind === 'orientation' ||
        kind === 'zoom' ||
        Math.abs(deltaOffsetTop) > 1 ||
        Math.abs(deltaOffsetLeft) > 1;

      if (shouldSuppressVelocitySample) {
        this.activeDrag.accumulatedRebaseX += rebaseDeltaX;
        this.activeDrag.accumulatedRebaseY += rebaseDeltaY;
        this.activeDrag.suppressVelocityUntilMs = Math.max(
          this.activeDrag.suppressVelocityUntilMs,
          this.now() + 80,
        );
      }

      this.onViewportShift?.({
        kind,
        anchorEdge,
        previous,
        current,
        deltaOffsetLeft,
        deltaOffsetTop,
        deltaVisualHeight,
        deltaLayoutHeight,
        deltaKeyboardInsetBottom,
        rebaseDeltaX,
        rebaseDeltaY,
        shouldSuppressVelocitySample,
      });
    }

    return current;
  }

  public destroy(): void {
    this.ac.abort();
    this.activeDrag = null;
  }

  private attachListeners(): void {
    const signal = this.ac.signal;
    const handler = () => {
      this.refresh();
    };

    if (this.vv) {
      this.vv.addEventListener('resize', handler, { signal });
      this.vv.addEventListener('scroll', handler, { signal });
    }
    if (this.vk) {
      this.vk.addEventListener('geometrychange', handler, { signal });
    }
    this.env.window.addEventListener('resize', handler, { signal });
    this.env.document.addEventListener('focusin', handler, { signal });
    this.env.document.addEventListener('focusout', handler, { signal });
  }

  private readLayoutWidth(): number {
    return (
      this.env.document.documentElement?.clientWidth ||
      this.env.window.innerWidth ||
      0
    );
  }

  private readLayoutHeight(): number {
    return (
      this.env.window.innerHeight ||
      this.env.document.documentElement?.clientHeight ||
      0
    );
  }

  private detectResizeMode(): KeyboardResizeMode {
    if (this.vk?.overlaysContent) {
      return 'overlays-content';
    }
    const meta = this.env.document.querySelector?.('meta[name="viewport"]');
    return parseInteractiveWidgetMeta(meta?.getAttribute?.('content'));
  }

  private computeSnapshot(): ViewportKeyboardSnapshot {
    const layoutWidth = this.readLayoutWidth();
    const layoutHeight = this.readLayoutHeight();
    const visualWidth = this.vv ? this.vv.width : layoutWidth;
    const visualHeight = this.vv ? this.vv.height : layoutHeight;
    const visualOffsetLeft = this.vv ? this.vv.offsetLeft : 0;
    const visualOffsetTop = this.vv ? this.vv.offsetTop : 0;
    const scale = this.vv ? this.vv.scale : 1;
    const resizeMode = this.detectResizeMode();
    const isEditableFocused = isEditableElement(this.env.document.activeElement);

    if (Math.abs(layoutWidth - this.baselineOrientationWidth) > 50) {
      this.baselineOrientationWidth = layoutWidth;
      this.baselineLayoutHeight = layoutHeight;
    } else if (!isEditableFocused && layoutHeight > this.baselineLayoutHeight) {
      this.baselineLayoutHeight = layoutHeight;
    }

    const usesVirtualKeyboardApi = Boolean(this.vk && this.vk.overlaysContent);
    let keyboardInsetBottom = 0;
    let keyboardRect: RectLike = { x: 0, y: 0, width: 0, height: 0 };

    if (usesVirtualKeyboardApi && this.vk) {
      const r = this.vk.boundingRect;
      keyboardRect = { x: r.x, y: r.y, width: r.width, height: r.height };
      keyboardInsetBottom = Math.max(0, r.height);
    } else if (resizeMode === 'resizes-content') {
      const shrink = Math.max(0, this.baselineLayoutHeight - layoutHeight);
      keyboardInsetBottom =
        isEditableFocused && shrink >= this.keyboardHeightThresholdPx ? shrink : 0;
      keyboardRect =
        keyboardInsetBottom > 0
          ? { x: 0, y: layoutHeight, width: layoutWidth, height: keyboardInsetBottom }
          : { x: 0, y: 0, width: 0, height: 0 };
    } else {
      const expectedUnoccludedVisualHeight = layoutHeight / Math.max(scale, 0.01);
      const rawShrink = expectedUnoccludedVisualHeight - visualHeight;
      keyboardInsetBottom = rawShrink >= this.keyboardHeightThresholdPx ? rawShrink : 0;
      keyboardRect =
        keyboardInsetBottom > 0
          ? { x: 0, y: visualHeight, width: visualWidth, height: keyboardInsetBottom }
          : { x: 0, y: 0, width: 0, height: 0 };
    }

    const isDockedKeyboardOpen = keyboardInsetBottom >= this.keyboardHeightThresholdPx;
    const isCoarsePointer =
      this.env.window.matchMedia?.('(pointer: coarse)').matches ??
      (this.env.navigator?.maxTouchPoints ?? 0) > 0;

    let keyboardPresentation: KeyboardPresentation = 'closed';
    if (isDockedKeyboardOpen) {
      keyboardPresentation = 'docked';
    } else if (isEditableFocused && isCoarsePointer) {
      keyboardPresentation = 'floating-or-hardware';
    }

    const isKeyboardLikelyOpen = keyboardPresentation !== 'closed';
    const heightDeltaFromBaseline = Math.abs(layoutHeight - visualHeight * scale);
    const isChromeResizing =
      !isDockedKeyboardOpen &&
      scale === 1 &&
      heightDeltaFromBaseline > 0 &&
      heightDeltaFromBaseline < this.keyboardHeightThresholdPx;

    return {
      timestamp: this.now(),
      resizeMode,
      usesVirtualKeyboardApi,
      keyboardInsetBottom,
      keyboardRect,
      visualWidth,
      visualHeight,
      visualOffsetLeft,
      visualOffsetTop,
      scale,
      layoutWidth,
      layoutHeight,
      scrollX: this.env.window.scrollX,
      scrollY: this.env.window.scrollY,
      isEditableFocused,
      isDockedKeyboardOpen,
      isKeyboardLikelyOpen,
      keyboardPresentation,
      isChromeResizing,
    };
  }

  private classifyShift(
    prev: ViewportKeyboardSnapshot,
    curr: ViewportKeyboardSnapshot,
    deltaVisualHeight: number,
    deltaLayoutHeight: number,
    deltaOffsetTop: number,
    deltaKeyboardInsetBottom: number,
  ): ViewportShiftKind {
    if (Math.abs(curr.layoutWidth - prev.layoutWidth) > 50) return 'orientation';
    if (Math.abs(curr.scale - prev.scale) > 0.001) return 'zoom';
    if (Math.abs(deltaKeyboardInsetBottom) >= this.keyboardHeightThresholdPx / 2) {
      return 'keyboard';
    }
    if (Math.abs(deltaVisualHeight) > 0 || Math.abs(deltaLayoutHeight) > 0) {
      return 'chrome';
    }
    if (Math.abs(deltaOffsetTop) > 0) {
      return 'pan';
    }
    return 'chrome';
  }

  private writeCssVariables(s: ViewportKeyboardSnapshot): void {
    if (!this.syncCssVariables) return;
    const style = this.env.document.documentElement?.style;
    if (!style) return;
    style.setProperty('--vks-keyboard-inset-bottom', `${Math.round(s.keyboardInsetBottom)}px`);
    style.setProperty('--vks-visual-height', `${Math.round(s.visualHeight)}px`);
    style.setProperty('--vks-visual-offset-top', `${Math.round(s.visualOffsetTop)}px`);
  }
}
```

### 36.5.1 Wiring Example: Jump-Free Bottom Sheet Drag + Synchronous iOS Focus

```ts
const sheet = document.querySelector<HTMLElement>('.bottom-sheet')!;
const searchInput = document.querySelector<HTMLInputElement>('.sheet-search')!;
const openSearchBtn = document.querySelector<HTMLButtonElement>('.open-search-btn')!;

const stabilizer = new ViewportKeyboardStabilizer({
  preferOverlaysContent: true,
  syncCssVariables: true,
  onViewportShift: (ev) => {
    // Optionally flush/reset any external LSQ2 / EMA velocity ring buffer here
    // whenever ev.shouldSuppressVelocitySample is true!
  },
});

// 1. CSS on .bottom-sheet:
//    position: fixed; left: 0; right: 0;
//    bottom: max(env(keyboard-inset-height, 0px), var(--vks-keyboard-inset-bottom, 0px));
//    max-height: min(90svh, var(--vks-visual-height, 90svh));
//    touch-action: none; /* on drag handle! */

// 2. Open sheet & raise iOS keyboard synchronously inside trusted click/pointerup:
openSearchBtn.addEventListener('click', () => {
  sheet.hidden = false;
  stabilizer.focusInputSynchronously(searchInput, { preventIosScrollJump: true });
});

// 3. Swipe down on drag handle -> dismiss keyboard mid-drag without teleporting:
let dismissedDuringDrag = false;
sheet.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('input, textarea')) return;
  sheet.setPointerCapture(e.pointerId);
  dismissedDuringDrag = false;
  stabilizer.beginDrag(e.pointerId, e.clientX, e.clientY, 'bottom');
});

sheet.addEventListener('pointermove', (e) => {
  const pt = stabilizer.projectDragPoint(e.pointerId, e.clientX, e.clientY);
  if (!dismissedDuringDrag && pt.dy > 16 && stabilizer.getSnapshot().isKeyboardLikelyOpen) {
    dismissedDuringDrag = true;
    stabilizer.dismissKeyboardWithoutJump(350);
  }
  sheet.style.transform = `translate3d(0, ${Math.max(0, pt.dy)}px, 0)`;
  // Feed (pt.stepDx, pt.stepDy) into your velocity tracker ONLY when !pt.suppressVelocity!
});

sheet.addEventListener('pointerup', (e) => stabilizer.endDrag(e.pointerId));
sheet.addEventListener('pointercancel', (e) => stabilizer.endDrag(e.pointerId));
```

---

## 36.6 Workaround Triage Matrix (`WVK01`–`WVK12`) & Verification Test Matrix (`TVK01`–`TVK10`)

### 36.6.1 Workaround Triage Matrix (`WVK01`–`WVK12`)

| ID | Failure Mode / Browser Hazard | Root Cause (Verified Engine Source) | Affected Engines | Defensive Workaround | Status | Test Tier |
| --- | --- | --- | --- | --- | --- | --- |
| **`WVK01`** | `position: fixed; bottom: 0` composer or bottom sheet stays hidden behind the OSK | All 3 mobile engines default to `interactive-widget=resizes-visual` (`ApplicationViewportInsetTracker.java:74`, `ViewportArguments.h:149`, `StaticPrefList.yaml:3719`), leaving the layout viewport unshrunk | Chrome Android `108+`, Firefox Android `133+`, Safari iOS `13–27.3+` | Opt into `overlaysContent = true` + `env(keyboard-inset-height, 0px)` on Chromium, paired with `visualViewport` `resize` + `scroll` CSS-var fallback (`--vks-keyboard-inset-bottom`) for Safari/Firefox — or opt into `interactive-widget=resizes-content` for simple non-canvas forms (requires JS fallback on iOS `<= 27.2`). | `Unfixable / by spec` (`resizes-visual` default) | `Real device (XCUITest / Android)` |
| **`WVK02`** | `env(keyboard-inset-bottom)` resolves to `0px` (modern Chromium) or `844px` (legacy Chromium `94–14x`) instead of keyboard height | Per W3C spec & `local_frame.cc:4001`, `keyboard-inset-bottom` is the distance from the **bottom viewport edge** to the keyboard's bottom (`0px` when bottom-docked); legacy Chromium lacked `kVirtualKeyboardGeometryAndInsetFixes` (`base/features.cc:190`) | Chrome / Edge Android `94+` | Always use **`env(keyboard-inset-height, 0px)`** — never `env(keyboard-inset-bottom)` — for bottom offsets, grid tracks, and padding. | `Active (must workaround)` (spec ergonomics + legacy bug) | `Real device (Android)` |
| **`WVK03`** | `navigator.virtualKeyboard` is `undefined` or `geometrychange` never fires | `VirtualKeyboard` is Chromium-only (missing in Safari `webkit.org/b/230225` & Firefox `bugzil.la/1730568`), requires `SecureContext` (`virtual_keyboard.idl:11`), ignores `overlaysContent` in iframes (`virtual_keyboard.cc:96`), and suppresses IPC unless `overlaysContent = true` (`render_widget_host_view_android.cc:837`) | Safari iOS, Firefox Android, HTTP origins, iframes | Feature-detect `'virtualKeyboard' in navigator` inside top-level HTTPS contexts, set `overlaysContent = true`, and always run `window.visualViewport` (`resize` + `scroll`) fallback. | `Active (must workaround)` (missing in Safari/Gecko) | `Playwright` + `Real device` |
| **`WVK04`** | Pinch-zooming to `200%` triggers false "keyboard open" layout shift (`400+ px` bottom gap) | Naive `window.innerHeight - visualViewport.height` ignores `visualViewport.scale`, so 2× zoom looks like a `50%` OSK | All mobile browsers | Normalize expected height by `window.innerHeight / visualViewport.scale` before subtracting `visualViewport.height` (`§36.2.2`, `§36.5`). | `Active (must workaround)` (author math bug) | `Unit` + `CDP / Playwright` |
| **`WVK05`** | Floating / split / undocked keyboard (iPadOS, Gboard floating, foldables) breaks keyboard-open state & wastes `0` vs `320 px` space | `WKWebViewIOS.mm:3862` returns `CGRectZero` when `UIPeripheralHost.isUndocked`; Android IME bottom inset is `0`; `MSEdgeExplainers` declares floating OSKs a Non-Goal | iPadOS Safari, Android tablets/foldables, Windows tablets | Separate **geometric occlusion** (`keyboardInsetBottom >= 100`) from **editing state** (`isEditableFocused && coarsePointer`), exposing `'closed' \| 'docked' \| 'floating-or-hardware'` (`§36.5`). Never toggle a stateful `keyboardIsOpen` boolean with XOR (`!prev`). | `Unfixable / architectural constraint` | `Real device (iPadOS / Android tablet)` |
| **`WVK06`** | `height: 100dvh` causes 60/120 fps layout thrashing during vertical scroll/drag | Gecko invalidates all `dvh` styles on every `UpdateDynamicToolbarOffset` tick (`nsPresContext.cpp:3043`, `gecko.rs:340-355`); WebKit tracks dynamic `m_layoutViewportOverrideRect` (`LocalFrameView.cpp:7482`); Blink snaps discretely at toolbar end (`local_frame_view.cc:1122`) | Firefox Android (severe per-frame), Safari iOS, Chrome Android (end snap) | Use **`100svh`** (stable minimum) on gesture canvases and bottom sheets, or `100lvh` + GPU `transform` driven by `visualViewport.height`. | `Unfixable / by spec` (CSS Values 4 `§2239-2254`) | `Real device (Android / iOS)` + `Performance trace` |
| **`WVK07`** | Top URL bar collapse injects opposite-sign `clientY` displacement and `+2,500+ px/s` velocity spike during drag | `BrowserControlsOffsetManager::ScrollByPrecise` (`cc/input/browser_controls_offset_manager.cc:568-573`) shifts the viewport origin upward on physical glass as top chrome retracts | Chrome Android, Firefox Android (top toolbar), Safari iOS (top address bar) | Apply `touch-action: none` on non-scrollable gesture handles/canvases; on `pan-y` surfaces, rebase drag anchor by `-ΔvisualViewport.height` and suppress velocity samples across chrome-resize frames (`§36.5`). | `Active (must workaround)` | `Real device (Android)` + `Unit` |
| **`WVK08`** | iOS Safari aggressively scrolls `window.scrollY` and pans `visualViewport.offsetTop` when focusing an `<input>` inside a bottom sheet | `WKWebViewIOS.mm:1939-1973` centers focused inputs in the unobscured area above the keyboard, detaching `position: fixed` overlays | Safari iOS / `WKWebView` | Listen to **both** `visualViewport.resize` and `visualViewport.scroll`, lock background scroll cleanly, and use synchronous `focus({ preventScroll: true })` (plus optional `translateY(-2000px)` pre-focus guard on `touchend` for stubborn iOS `< 18` sheets). | `Active (must workaround)` | `Real device (XCUITest)` |
| **`WVK09`** | Calling `activeElement.blur()` inside `pointermove` teleports a bottom sheet off-screen and triggers false fling-dismiss | Keyboard dismissal collapses `visualViewport.offsetTop` and `keyboardInsetBottom` while the finger is still pressed, shifting both `clientY` and resting CSS `bottom` mid-drag | All mobile browsers | Track drag coordinates in visual space (`clientY - visualViewport.offsetTop`), apply `rebaseDeltaY = ΔkeyboardInsetBottom` for bottom-anchored sheets, and suppress velocity samples across the `~350 ms` collapse window (`dismissKeyboardWithoutJump`, `§36.5`). | `Active (must workaround)` | `Unit` + `Real device (XCUITest / Android)` |
| **`WVK10`** | Programmatic `input.focus()` inside a custom Tap `setTimeout`, `requestAnimationFrame`, or `await` fails to open the iOS soft keyboard | `WKContentViewInteraction.mm:8002-8056` rejects keyboard presentation (`_WKFocusStartsInputSessionPolicyAuto`) whenever `userIsInteracting` is `NO` (synchronous gesture stack already unwound) | Safari iOS / `WKWebView` | Invoke `focusInputSynchronously()` inside a trusted `touchend` / `pointerup` / `click` handler (never after `setTimeout` / `await`); if modal content loads asynchronously, focus a mounted proxy input synchronously first (`_isChangingFocus == YES` at `line 8019`). | `Unfixable / architectural constraint` | `Real device (XCUITest)` |
| **`WVK11`** | Android Back / Predictive Back dismisses the OSK without blurring `document.activeElement`, leaving stale "keyboard open" state or requiring two taps to reopen | Android OS `InputMethodService` consumes Back #1 before Chrome's `BackPressManager` (`BackPressHandler.java:59-90`), leaving `activeElement` intact while `keyboardInsetBottom` drops to `0` | Chrome Android, Firefox Android, Android WebView | Detect docked-to-closed transition (`prev.isDockedKeyboardOpen && !curr.isDockedKeyboardOpen`) and optionally blur or sync UI state; register `new CloseWatcher()` (feature-detected; cross-engine since Safari 27.3 on Dec 14, 2026) so Back #2 dismisses the bottom sheet instead of `TAB_HISTORY`. | `Active (must workaround)` (OS IME contract) + `Version-gated` (`CloseWatcher` Safari 27.3+) | `Real device (Android Espresso / UIAutomator)` |
| **`WVK12`** | Chrome Android autofill/password accessory bar or iOS `formAccessoryView` triggers secondary mid-gesture `visualViewport.resize` | `ApplicationViewportInsetTracker.java:198-204` sums `keyboardInset + accessoryInset` into `visualViewportBottomInset`; `WKContentViewInteraction.mm:3704` bundles `formAccessoryView` into `_inputViewBoundsInWindow` | Chrome Android, Safari iOS / `WKWebView` | Treat `keyboardInsetBottom` as a continuous quantity updated on every `resize` / `geometrychange` event (never cache a one-shot height on `focusin`, and never flip a boolean on `> 60 px` deltas). | `Unfixable / architectural constraint` | `Real device (Android / iOS)` |

---

### 36.6.2 Verification Test Matrix (`TVK01`–`TVK10`)

| Test ID | Scenario | Target Devices / Engines | Pass Criteria | Status | Test Tier |
| --- | --- | --- | --- | --- | --- |
| **`TVK01`** | **3-Mode `interactive-widget` Parity** (`resizes-visual`, `resizes-content`, `overlays-content`) | Chrome Android `108+`, Firefox Android `133+`, Safari iOS `27.3+` (plus `<= 27.2` fallback) | Under default `resizes-visual`, `window.innerHeight` is unchanged and `vv.height` shrinks by `K`; under `resizes-content`, both shrink by `K`; under `overlays-content`, neither shrinks (and `vk.boundingRect.height === K` on Chromium). | `Required` | `Real device (XCUITest / Android)` |
| **`TVK02`** | **`env(keyboard-inset-height)` vs. `env(keyboard-inset-bottom)` Verification** | Chrome / Edge Android `94+` (HTTPS) with `overlaysContent = true` | Bottom composer pinned via `env(keyboard-inset-height, 0px)` sits flush (`0 px` gap, `0 px` overlap) atop the docked OSK; confirm `env(keyboard-inset-bottom)` is **not** used. | `Required` | `Real device (Android)` |
| **`TVK03`** | **200% Pinch-Zoom OSK False-Positive Immunity** | iOS Safari, Chrome Android, Firefox Android, Node unit harness | Pinching to `vv.scale === 2.0` (`vv.height === innerHeight / 2`) keeps `isDockedKeyboardOpen === false` and `keyboardInsetBottom === 0`. | `Required` | `Unit` + `CDP / Playwright` |
| **`TVK04`** | **Floating / Split / Undocked Keyboard Handling** | iPadOS Safari (floating & split keyboard), Android tablet (Gboard floating) | `keyboardInsetBottom === 0` (no `320 px` dead void at bottom of sheet), `keyboardPresentation === 'floating-or-hardware'`, `isKeyboardLikelyOpen === true`, typing and sheet gestures remain functional. | `Required` | `Real device (iPadOS / Android tablet)` |
| **`TVK05`** | **Zero Mid-Scroll `dvh` Layout Thrashing** | Firefox Android (continuous `UpdateDynamicToolbarOffset`), Safari iOS 26/27 Liquid Glass, Chrome Android | Swiping vertically across `3×` screen height on a sheet/canvas styled with `100svh` triggers `0` forced `Layout` events per frame in DevTools Performance trace (contrast against `100dvh` baseline on Firefox Android). | `Required` | `Real device (Android / iOS)` |
| **`TVK06`** | **Top Browser Chrome Collapse Mid-Drag Rebase** | Chrome Android, Firefox Android (top bar), Node unit harness | Dragging upward `-10 px` while a `56 px` top URL bar retracts yields exact `-10 px` stabilized displacement (not `+46 px`) and `stepDy === 0` (`suppressVelocity === true`) on the transition frame. | `Required` | `Unit` + `Real device (Android)` |
| **`TVK07`** | **Bottom-Sheet Mid-Drag `blur()` Jump & Velocity Immunity** | iOS Safari, Chrome Android, Node unit harness | Dragging a bottom-anchored sheet down `+20 px`, triggering `dismissKeyboardWithoutJump()` (`keyboardInsetBottom: 320 -> 0`, `vv.offsetTop: 60 -> 0`), and continuing `+5 px` yields exact `+5 px` visual sheet motion (`0.0 px` teleport) and `0` velocity spike. | `Required` | `Unit` + `Real device (XCUITest / Android)` |
| **`TVK08`** | **iOS Synchronous `.focus()` vs. Async Tap-Delay Gate** | Physical iPhone (iOS Safari + `WKWebView`) | Focusing `<input>` synchronously inside `click`/`pointerup` via `focusInputSynchronously()` raises the iOS OSK (`vv.height` shrinks by `> 200 px`) AND keeps `window.scrollY` unchanged; contrast with `setTimeout(..., 50)` failing to raise OSK. | `Required` | `Real device (XCUITest)` |
| **`TVK09`** | **iOS Safari Input Focus Scroll-Fight & Accessory Navigation** | Physical iPhone (iOS Safari, portrait & landscape) | Tapping `<input>` inside a bottom sheet and pressing the iOS keyboard's Next/Prev arrows keeps the sheet pinned inside `visualViewport` (`offsetTop` changes reflected cleanly) with no detached backdrop gap. | `Required` | `Real device (XCUITest)` |
| **`TVK10`** | **Android Back / Predictive Back IME → `CloseWatcher` → History Sequence** | Physical Android 15/16 phone (Chrome Android, Firefox Android) | With `<input>` focused inside an open bottom sheet: Back #1 dismisses IME only (sheet stays open, URL unchanged); Back #2 fires `CloseWatcher` `close` (sheet dismisses, URL unchanged); Back #3 navigates back in browser history. | `Required` | `Real device (Android UIAutomator)` |

---

### Primary References & Normative Links

- **W3C CSS Viewport Module Level 1 (`interactive-widget`)**: [`w3c/csswg-drafts@11f4e10fa4` — `css-viewport-1/Overview.bs`](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/css-viewport-1/Overview.bs#L382-L455)
- **W3C CSS Values and Units Module Level 4 (`sv*`/`lv*`/`dv*`)**: [`w3c/csswg-drafts@11f4e10fa4` — `css-values-4/Overview.bs`](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/css-values-4/Overview.bs#L2158-L2255)
- **W3C VirtualKeyboard API Draft**: [`w3c/editing@85de9ff4a9` — `docs/virtualkeyboard/index.html`](https://github.com/w3c/editing/blob/85de9ff4a9816139d06fc2dc39d5dacdc456fddc/docs/virtualkeyboard/index.html#L173-L324)
- **Microsoft Edge VirtualKeyboard API Explainer (Floating Keyboard Non-Goal)**: [`MicrosoftEdge/MSEdgeExplainers@f253d3ace6` — `VirtualKeyboardAPI/explainer.md`](https://github.com/MicrosoftEdge/MSEdgeExplainers/blob/f253d3ace6c380717b8c6b98fdc149f57f3350af/VirtualKeyboardAPI/explainer.md#L17-L66)
- **MDN Browser Compat Data (Dec 15, 2026 — Safari 27.3 release)**: [`mdn/browser-compat-data@e80a913af8`](https://github.com/mdn/browser-compat-data/tree/e80a913af8b5a3b1ad126ec5ea1bc325d6d2dd30) (`interactive-widget.json`, `VirtualKeyboard.json`, `CloseWatcher.json`, `css/types/env.json`, `css/types/length.json`, `browsers/safari_ios.json`)
- **Upstream Feature Tracking Bugs**: WebKit VirtualKeyboard API ([`webkit.org/b/230225`](https://bugs.webkit.org/show_bug.cgi?id=230225)), Gecko VirtualKeyboard API ([`bugzil.la/1730568`](https://bugzilla.mozilla.org/show_bug.cgi?id=1730568)), WebKit `VisualViewport.onscrollend` ([`webkit.org/b/300493`](https://bugs.webkit.org/show_bug.cgi?id=300493))
- **Open-Source Production Case Study**: [`emilkowalski/vaul@3e97aac6a3`](https://github.com/emilkowalski/vaul/tree/3e97aac6a38e4481bade71d7233ed6002e80f9b0) (`src/use-position-fixed.ts`, `src/use-prevent-scroll.ts`, `src/index.tsx`)

---

**Navigation:** [← Ch. 34: Browser Text Selection, Caret & Touch-Handle Arbitration](./34_text_selection_caret_and_touch_handle_arbitration.md) | [Master Index](../README.md) | [Ch. 36: Stylus & Pen Web Runtime Quirks & Low-Latency Inking →](../part_5_browser_quirks_and_trackpads/36_stylus_and_pen_web_runtime_quirks_and_inking.md)
