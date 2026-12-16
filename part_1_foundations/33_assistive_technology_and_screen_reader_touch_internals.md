<!-- Part 1 · Foundations | Chapter 33 | Internal Section Prefix: §34 -->
> **Part 1 · Foundations · Chapter 33** *(Internal section prefix: `§34`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 34: Assistive Technology & Screen Reader Touch Remapping Internals

> **Chapter Cross-References & Scope Boundary:**
> This chapter (Book Chapter 33, internal prefix `§34`) dissects the **exact operating-system touch interception pipelines, browser C++/ObjC++/Java accessibility bridges, and DOM event streams** produced when assistive technologies (screen readers, OS screen magnifiers, voice control, and switch access) sit between a user's physical input and a web page.
>
> To avoid duplicating foundational material covered elsewhere in this knowledge base:
> - **WCAG 2.2 Success Criteria 2.5.1–2.5.8 (Pointer Gestures, Pointer Cancellation, Label in Name, Motion Actuation, Target Size, Concurrent Input Mechanisms, Dragging Movements) and touch-target ergonomics** are specified in [Ch. 03 (§7)](../part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md); this chapter drills down into the **engine internals** that make those criteria succeed or fail at runtime.
> - **OS touch → desktop mouse compatibility synthesis, hybrid 2-in-1 modality switching (SC 2.5.6), and post-drag click suppression** are verified in [Ch. 32 (§33)](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md); `§34.4` extends that analysis specifically to **virtual/AT click synthesis** and focus-vs-pointer divergence.
> - **Closed-source platform behavior** (iOS/iPadOS `backboardd`, `VoiceOverTouch`, iOS Zoom, Voice Control, Switch Control, and Windows JAWS/Narrator/Voice Access internals) is explicitly tagged `[Apple Docs]`, `[Microsoft Docs]`, `[Google Docs]`, or `[empirical]`; every open-source engine claim is pinned to a verified commit SHA, file path, and line range below.

---

### Source Provenance & Pinned Commits (Verified December 16, 2026)

| Repository | Pinned Commit SHA | Primary Files Verified |
| --- | --- | --- |
| `aosp-mirror/platform_frameworks_base` (`android16-qpr1-release`) | `33b96ce8a122757002e5040ac59824bd7a262e00` | `services/accessibility/java/com/android/server/accessibility/AccessibilityInputFilter.java`, `.../gestures/{TouchExplorer.java,TouchState.java,GestureManifold.java,EventDispatcher.java,MultiTap.java,MultiTapAndHold.java,Swipe.java}`, `.../magnification/{FullScreenMagnificationGestureHandler.java,MagnificationGestureMatcher.java}`, `core/java/android/view/ViewConfiguration.java`, `core/res/res/values/config.xml` |
| `google/talkback` | `229212fdf5842191d0a93fc95d9ca1423b346866` | `talkback/src/main/java/com/google/android/accessibility/talkback/{actor/PassThroughModeActor.java,interpreters/PassThroughModeInterpreter.java,gesture/GestureController.java,gesture/GestureShortcutMapping.java}` |
| `WebKit/WebKit` | `19c724ed81a685d4ddf598927084094c77ef7331` | `Source/WebCore/accessibility/{AccessibilityObject.cpp,AccessibilityNodeObject.cpp,AccessibilitySlider.cpp}`, `Source/WebCore/accessibility/ios/{WebAccessibilityObjectWrapperIOS.mm,AccessibilityObjectIOS.mm}`, `Source/WebCore/accessibility/cocoa/WebAccessibilityObjectWrapperBase.mm`, `Source/WebCore/dom/{SimulatedClick.cpp,PointerEvent.cpp}`, `Source/WebCore/page/{EventHandler.cpp,ios/EventHandlerIOS.mm}`, `Source/WebCore/platform/ios/PlatformEventFactoryIOS.mm`, `Source/WebCore/html/closewatcher/CloseWatcherManager.cpp` |
| `chromium/chromium` | `682167ae40945e4849990c07213b2f1f7a2ce7a9` | `content/public/android/java/src/org/chromium/content/browser/accessibility/WebContentsAccessibilityImpl.java`, `content/browser/accessibility/{web_contents_accessibility_base.cc,browser_accessibility_android.cc,browser_accessibility_manager_android.cc}`, `third_party/blink/renderer/modules/accessibility/{ax_object.cc,ax_node_object.cc,ax_slider.cc}`, `third_party/blink/renderer/core/dom/{node.cc,events/event_dispatcher.cc}`, `third_party/blink/renderer/core/events/{simulated_event_util.cc,pointer_event_factory.cc,pointer_event_init.idl}`, `third_party/blink/renderer/core/html/closewatcher/close_watcher.cc`, `third_party/blink/renderer/core/input/keyboard_event_manager.cc`, `third_party/blink/renderer/platform/runtime_enabled_features.json5` |
| `mozilla-firefox/firefox` | `d5a9ac171453565d163a22c112adadaaf794d8ec` | `accessible/generic/LocalAccessible.cpp`, `accessible/base/nsCoreUtils.cpp`, `accessible/android/SessionAccessibility.cpp`, `accessible/html/HTMLFormControlAccessible.cpp`, `dom/events/{MouseEvent.cpp,PointerEvent.cpp,PointerEventHandler.cpp}` |
| `nvaccess/nvda` | `614945e916857719fdfc1c32c673261bc3294515` | `source/touchHandler.py` |
| `adobe/react-spectrum` | `6a96100def273fd2fc3ec3b935a7cf382c92e275` | `packages/react-aria/src/utils/isVirtualEvent.ts`, `packages/react-aria/src/interactions/usePress.ts` |
| `w3c/aria` | `54c3d0e428b1db26498813d4db071ed9719a84d4` | `index.html` (`#slider`, `#aria-roledescription`; plus ARIA WG Oct 2026 minutes on `aria-actions`) |
| `mdn/browser-compat-data` | `e80a913af8b5a3b1ad126ec5ea1bc325d6d2dd30` | `api/CloseWatcher.json` |

---

## Table of Contents

- [34.1 OS Accessibility Interception Architecture (Why Standard Touch Listeners Go Silent)](#341-os-accessibility-interception-architecture-why-standard-touch-listeners-go-silent)
- [34.2 Exact DOM Event Streams Under VoiceOver (iOS/iPadOS) & TalkBack (Android)](#342-exact-dom-event-streams-under-voiceover-iosipados--talkback-android)
- [34.3 Screen Magnifiers (iOS Zoom & Android Magnification), Voice Control & Switch Control](#343-screen-magnifiers-ios-zoom--android-magnification-voice-control--switch-control)
- [34.4 Live Engine Source Deep Dive: Virtual Click Detection & Focus-vs-Pointer Divergence](#344-live-engine-source-deep-dive-virtual-click-detection--focus-vs-pointer-divergence)
- [34.5 Standalone TypeScript Reference: Assistive-Tech-Safe Gesture Bridge (`AccessibleGestureBridge`)](#345-standalone-typescript-reference-assistive-tech-safe-gesture-bridge-accessiblegesturebridge)
- [34.6 Workaround Triage Matrix (`WAT01`–`WAT12`) & Verification Test Matrix (`TAT01`–`TAT10`)](#346-workaround-triage-matrix-wat01wat12--verification-test-matrix-tat01tat10)

---

## 34.1 OS Accessibility Interception Architecture (Why Standard Touch Listeners Go Silent)

A recurring shock for gesture-engine authors testing a web app with a screen reader for the first time is **total silence on `pointerdown`, `pointermove`, `touchstart`, and `touchmove`**. Swiping across a custom carousel, pinching a map, or dragging a bottom sheet emits **zero** raw touch events to the page.

This is not a browser bug—it is a structural OS security and interaction boundary. Every major touch operating system intercepts raw digitizer events **upstream of application window delivery** whenever touch exploration or screen magnification is active, reinterpreting single-finger touches into accessibility-tree navigation and translating only explicit semantic actions (or explicit pass-through gestures) back into the browser's accessibility bridge.

```mermaid
flowchart TB
    HW["Capacitive Touch Digitizer / HID Hardware"]

    subgraph IOS["iOS / iPadOS (VoiceOver) [Apple Docs / empirical]"]
        direction TB
        BB["backboardd (HID Event Router)"]
        VOT["VoiceOverTouch Daemon<br/>Intercepts 1-finger touch, swipes, rotor, Z-scrub"]
        UIA["AXRuntime / UIAccessibility IPC<br/>accessibilityHitTest / _accessibilityActivate /<br/>accessibilityIncrement / accessibilityScroll / Escape"]
        WKC["WebKit WKContentView &<br/>WebAccessibilityObjectWrapperIOS.mm"]
        BB -->|"Consumes raw touches"| VOT
        VOT -->|"Semantic AX calls"| UIA
        UIA --> WKC
        VOT -.->|"Double-tap + Hold (~1 s)<br/>Pass-through raw touches"| WKC
    end

    subgraph AND["Android (TalkBack / AOSP system_server)"]
        direction TB
        ID["InputDispatcher (native)"]
        AIF["AccessibilityInputFilter.java<br/>FLAG_FEATURE_TOUCH_EXPLORATION |<br/>FLAG_FEATURE_MAGNIFICATION_*"]
        TE["TouchExplorer.java + GestureManifold.java<br/>6-state TouchState FSM (CLEAR..GESTURE_DETECTING)"]
        TB["TalkBack Service<br/>ACTION_CLICK / ACTION_SCROLL_* / PassThroughModeActor"]
        WCA["Chromium WebContentsAccessibilityImpl.java →<br/>web_contents_accessibility_base.cc → Blink AXObject"]
        ID --> AIF
        AIF --> TE
        TE -->|"ACTION_HOVER_ENTER/MOVE"| WCA
        TE -->|"AccessibilityGestureEvent"| TB
        TB -->|"performAction(ACTION_*)"| WCA
        TE -.->|"STATE_DRAGGING / STATE_DELEGATING /<br/>PassThrough Region / clickWithTouchEvents"| WCA
    end

    subgraph DESK["Desktop Touch & Virtual Cursor (Windows / macOS)"]
        direction TB
        NVDA["Windows NVDA / Narrator / JAWS<br/>RegisterPointerInputTarget(HWND_MESSAGE, PT_TOUCH)<br/>+ AccSetRunningUtilityState(ANRUS_TOUCH_MODIFICATION_ACTIVE)"]
        MACVO["macOS VoiceOver / AXUIElement<br/>Virtual cursor + AXPress / AXIncrement"]
        BR["Browser AX Bridge (Blink / WebKit / Gecko)<br/>DoDefaultAction / press() / DoAction(0)"]
        NVDA -->|"UIA / IA2 doAction"| BR
        MACVO -->|"NSAccessibility"| BR
    end

    HW --> BB
    HW --> ID
    HW --> NVDA
    HW --> MACVO

    WKC --> DOM["Web Page DOM<br/>SimulatedClick / keydown / input / scroll<br/>(NO raw touchstart/pointermove during exploration)"]
    WCA --> DOM
    BR --> DOM
```

### 34.1.1 iOS / iPadOS VoiceOver Pipeline (`backboardd` → `VoiceOverTouch` → WebKit)

On iOS and iPadOS, touch routing splits inside `backboardd` before UIKit ever delivers `UITouch` objects to Safari or `WKWebView` `[Apple Docs / empirical]`:

1. **Pre-app capture**: When VoiceOver is active, the `VoiceOverTouch` system daemon registers an exclusive HID touch tap above application windows `[empirical]`. Single-finger taps, drags, flicks, 2-finger Z-scrubs, and 3-finger swipes are consumed by `VoiceOverTouch` and **never reach `WKContentView`'s `UIResponder` touch callbacks** (`touchesBegan:withEvent:`).
2. **AXRuntime hit-testing & semantic actions**: Instead of delivering raw touches, `VoiceOverTouch` communicates over Mach IPC (`AXRuntime`) with WebKit's Objective-C++ accessibility wrapper [`Source/WebCore/accessibility/ios/WebAccessibilityObjectWrapperIOS.mm`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/accessibility/ios/WebAccessibilityObjectWrapperIOS.mm) (`19c724ed81`):
   - **Explore-by-Touch**: Calls `-accessibilityHitTest:` (`WebAccessibilityObjectWrapperIOS.mm:412-420`), which queries the `AXObjectCache` using a fuzzy accessibility hit-test and moves the VoiceOver cursor without dispatching any DOM pointer or touch event.
   - **Double-Tap Activation**: Invokes `-_accessibilityActivate` (`WebAccessibilityObjectWrapperIOS.mm:2291-2306`), which delegates to `AccessibilityObject::press()` ([`AccessibilityObject.cpp:1693-1760`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/accessibility/AccessibilityObject.cpp#L1693-L1760)).
   - **3-Finger Scroll**: Invokes `-accessibilityScroll:` (`WebAccessibilityObjectWrapperIOS.mm:1861-1870`), calling `AccessibilityObject::scrollByPage()` (`AccessibilityObject.cpp:4441-4449`) on the nearest native `ScrollableArea`.
   - **Adjustable Slider Swipe Up/Down**: Invokes `-accessibilityIncrement` / `-accessibilityDecrement` (`WebAccessibilityObjectWrapperIOS.mm:2505-2519`), routing to `AccessibilityNodeObject::alterRangeValue()` ([`AccessibilityNodeObject.cpp:1814-1879`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/accessibility/AccessibilityNodeObject.cpp#L1814-L1879)).
   - **2-Finger Z-Scrub Escape**: Invokes `-accessibilityPerformEscape` (`WebAccessibilityObjectWrapperIOS.mm:2284-2289`), delegating to `AccessibilityNodeObject::performDismissAction()` (`AccessibilityNodeObject.cpp:1915-1924`).
   - **Rotor Custom Actions**: Queries `-accessibilityCustomActions` (`WebAccessibilityObjectWrapperIOS.mm:3640-3660`), exposing `aria-actions` targets as `UIAccessibilityCustomAction` entries that invoke `Accessibility::performCustomActionPress()`.

### 34.1.2 Android AOSP `AccessibilityInputFilter` → `TouchExplorer` → `TalkBack` → Chromium

Android's entire interception stack is open-source in AOSP `system_server` (`aosp-mirror/platform_frameworks_base`, pinned at `android16-qpr1-release` `33b96ce8a1`):

1. **Input Filter Hook (`AccessibilityInputFilter.java`)**: When any service enables `FLAG_FEATURE_TOUCH_EXPLORATION` (`0x00000002`, [`AccessibilityInputFilter.java:107`](https://github.com/aosp-mirror/platform_frameworks_base/blob/33b96ce8a122757002e5040ac59824bd7a262e00/services/accessibility/java/com/android/server/accessibility/AccessibilityInputFilter.java#L107)) or magnification (`FLAG_FEATURE_MAGNIFICATION_SINGLE_FINGER_TRIPLE_TAP` / `TWO_FINGER_TRIPLE_TAP`, lines `191-197`), `AccessibilityManagerService` installs `AccessibilityInputFilter` directly in front of native `InputDispatcher`. Every `MotionEvent` enters `onInputEventInternal()` (`lines 435-440`) and is diverted into `processMotionEvent()` rather than proceeding to application windows.
2. **Six-State Finite State Machine (`TouchState.java`)**: [`TouchState.java:50-62`](https://github.com/aosp-mirror/platform_frameworks_base/blob/33b96ce8a122757002e5040ac59824bd7a262e00/services/accessibility/java/com/android/server/accessibility/gestures/TouchState.java#L50-L62) defines the exact states of `TouchExplorer`:

| Constant | Value | Meaning & App Delivery Behavior |
| --- | :---: | --- |
| `STATE_CLEAR` | `0` | No fingers touching screen. |
| `STATE_TOUCH_INTERACTING` | `1` | Finger landed; `TouchExplorer` buffers events for up to `mDetermineUserIntentTimeout` (`300 ms`) while `GestureManifold` evaluates swipe/tap vs. exploration. **Zero events sent to app yet.** |
| `STATE_TOUCH_EXPLORING` | `2` | Confirmed slow 1-finger exploration; `EventDispatcher` translates finger motion into **`ACTION_HOVER_ENTER` / `ACTION_HOVER_MOVE` / `ACTION_HOVER_EXIT`** (`TouchExplorer.java:505-516, 1122-1160`), **never `ACTION_DOWN`**. |
| `STATE_DRAGGING` | `3` | Two close fingers moving in parallel (`isDraggingGesture`, `TouchExplorer.java:1168-1183`); `TouchExplorer` collapses the two fingers into a **single injected `ACTION_DOWN`/`MOVE`/`UP`** using the pointer closest to a screen edge (`computeDraggingPointerIdIfNeeded`, lines `1189-1211`) so apps receive standard 1-finger scroll/drag! |
| `STATE_DELEGATING` | `4` | Multi-finger gesture diverging (e.g., pinch-zoom) or service-requested delegation (`requestDelegating()`, lines `1452-1486`); all uninjected pointers are sent straight through to the app via `sendDownForAllNotInjectedPointers()`. |
| `STATE_GESTURE_DETECTING` | `5` | Fast 1-finger stroke recognized as a TalkBack gesture; `ExitGestureDetectionModeDelayed` aborts after `EXIT_GESTURE_DETECTION_TIMEOUT = 2000 ms` (`TouchExplorer.java:98, 1489-1505`). |

3. **Verified AOSP Timing & Geometry Constants**:
   - **`mDetermineUserIntentTimeout`**: `ViewConfiguration.getDoubleTapTimeout()` = **`300 ms`** ([`TouchExplorer.java:192`](https://github.com/aosp-mirror/platform_frameworks_base/blob/33b96ce8a122757002e5040ac59824bd7a262e00/services/accessibility/java/com/android/server/accessibility/gestures/TouchExplorer.java#L192), [`ViewConfiguration.java:148`](https://github.com/aosp-mirror/platform_frameworks_base/blob/33b96ce8a122757002e5040ac59824bd7a262e00/core/java/android/view/ViewConfiguration.java#L148)). Used as the delay before `SendHoverEnterAndMoveDelayed` (`TouchExplorer.java:1549`) commits to touch exploration.
   - **Swipe vs. Explore-by-Touch speed gate (`Swipe.java`)**: [`Swipe.java:55-74`](https://github.com/aosp-mirror/platform_frameworks_base/blob/33b96ce8a122757002e5040ac59824bd7a262e00/services/accessibility/java/com/android/server/accessibility/gestures/Swipe.java#L55-L74) requires the first `GESTURE_CONFIRM_CM = 1 cm` of travel to complete within **`MAX_TIME_TO_START_SWIPE_MS = 150 ms`** (comment: *"all gestures started with the initial movement taking less than 100ms. When touch exploring, the first movement almost always takes longer than 200ms"*), with continuation segments allowed up to **`MAX_TIME_TO_CONTINUE_SWIPE_MS = 350 ms`** per centimeter and point sampling every `MIN_CM_BETWEEN_SAMPLES = 0.25 cm`.
   - **Double-Tap-and-Hold (`MultiTapAndHold.java`)**: On the 2nd tap's `onDown`, schedules completion at `ViewConfiguration.DEFAULT_LONG_PRESS_TIMEOUT` = **`400 ms`** ([`MultiTapAndHold.java:39-44`](https://github.com/aosp-mirror/platform_frameworks_base/blob/33b96ce8a122757002e5040ac59824bd7a262e00/services/accessibility/java/com/android/server/accessibility/gestures/MultiTapAndHold.java#L39-L44), [`ViewConfiguration.java:84`](https://github.com/aosp-mirror/platform_frameworks_base/blob/33b96ce8a122757002e5040ac59824bd7a262e00/core/java/android/view/ViewConfiguration.java#L84)).
   - **Two-Finger Parallel Drag Angle (`TouchExplorer.java:95`)**: `MAX_DRAGGING_ANGLE_COS = 0.525321989f` (accompanied by the historical AOSP comment `// cos(pi/4)`—actually `cos(45 rad) ≈ 0.5253`, corresponding to an effective cone half-angle of `~58.3°` rather than `45°` (`0.7071`), making 2-finger parallel drag slightly more forgiving of finger splay than the comment implies).
   - **Pass-Through Regions (`TouchExplorer.java:1353-1360` & `PassThroughModeActor.java`)**: When TalkBack activates touch-explore pass-through (Android 11 / API 30+), [`PassThroughModeActor.java:48, 90-107`](https://github.com/google/talkback/blob/229212fdf5842191d0a93fc95d9ca1423b346866/talkback/src/main/java/com/google/android/accessibility/talkback/actor/PassThroughModeActor.java#L48-L107) calls `service.setTouchExplorationPassthroughRegion(Display.DEFAULT_DISPLAY, getRegionOfFullScreen(service))`, plays `R.raw.chime_up`, and arms a **`PASS_THROUGH_IDLE_MS = 4000 ms`** timeout. `TouchExplorer::shouldPerformGestureDetection()` (`line 1356`) sees the touch coordinate inside `mTouchExplorationPassthroughRegion` and routes the entire raw touch stream straight through to the browser until `TYPE_TOUCH_INTERACTION_END` fires (`PassThroughModeInterpreter.java:58-62`), at which point TalkBack resets the region to empty and plays `R.raw.chime_down`.
   - **Multi-Finger Gesture Manifold (`GestureManifold.java:123-175`)**: Registers `MultiTap` (double-tap), `MultiTapAndHold`, `SecondFingerMultiTap` (split-tap), 4 cardinal 1-finger `Swipe`s, 12 L-shaped/back-and-forth 2-direction `Swipe`s, and optional 2-, 3-, and 4-finger `MultiFingerMultiTap` / `MultiFingerSwipe` matchers.

4. **Chromium Android Bridge (`WebContentsAccessibilityImpl.java` → Blink)**:
   - Hover events from `TouchExplorer` enter [`WebContentsAccessibilityImpl.java:2014-2035`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/content/public/android/java/src/org/chromium/content/browser/accessibility/WebContentsAccessibilityImpl.java#L2014-L2035) (`onHoverEvent` / `onHoverEventNoRenderer`), which **consumes the hover event (`return true`)** and runs an accessibility hit-test (`web_contents_accessibility_base.cc:1500-1520`) instead of dispatching DOM hover/pointer events.
   - Semantic actions (`ACTION_CLICK`, `ACTION_SCROLL_FORWARD`, `ACTION_SCROLL_BACKWARD`, `ACTION_SET_PROGRESS`) enter `performAction()` (`WebContentsAccessibilityImpl.java:1708-1915`), cross JNI into [`web_contents_accessibility_base.cc:2400-2425, 2648-2669, 3090-3128`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/content/browser/accessibility/web_contents_accessibility_base.cc#L2400-L2425), and dispatch `ax::mojom::Action` IPCs to Blink's [`AXObject::PerformAction()`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/modules/accessibility/ax_object.cc#L8195-L8394).

### 34.1.3 Desktop Touch & Virtual-Cursor Screen Readers (NVDA, JAWS, macOS VoiceOver)

Desktop screen readers intercept input through two distinct mechanisms:

1. **Windows Touchscreen Interception (NVDA / Narrator / JAWS)**:
   - Verified directly in NVDA [`source/touchHandler.py:459-478, 496-505`](https://github.com/nvaccess/nvda/blob/614945e916857719fdfc1c32c673261bc3294515/source/touchHandler.py#L459-L478) (`614945e916`): NVDA spawns a dedicated thread owning a message-only window (`HWND_MESSAGE`), calls Win32 **`user32.RegisterPointerInputTarget(self._touchWindow, PT_TOUCH)`** (which requires UIAccess privileges and diverts **all** global `WM_POINTER*` touch messages away from browsers and desktop apps), and notifies OLE Accessibility via **`oleacc.AccSetRunningUtilityState(hwnd, ANRUS_TOUCH_MODIFICATION_ACTIVE, ANRUS_TOUCH_MODIFICATION_ACTIVE)`**.
   - NVDA's `TouchHandler` classifies taps, multi-finger flicks, sequential L-flicks (`_flickSequenceMap`, lines `248-301`), and hover-explore (`TouchMode.BROWSE` / `OBJECT` / `TEXT`), translating double-taps into UI Automation / IAccessible2 `doDefaultAction()` calls rather than forwarding `WM_POINTER*` touch packets to the browser.
2. **Keyboard Browse / Virtual-Cursor Mode (NVDA, JAWS, macOS VoiceOver)**:
   - On non-touch desktops (or when using arrow keys in Browse Mode / Quick Nav), the screen reader intercepts arrow keys and navigation shortcuts (`H`, `B`, `K`, `VO + Right`) inside an off-DOM virtual buffer, moving only the screen-reader cursor—often **without moving `document.activeElement`** until the user activates an interactive control via `Enter`/`Space`/`VO + Space`.
   - When activated, the screen reader invokes `IAccessible::accDoDefaultAction` / `UIA InvokePattern::Invoke` (Windows) or `NSAccessibilityPressAction` (macOS), which routes into the exact same browser C++ handlers (`Blink AXObject::OnNativeClickAction`, `WebKit AccessibilityObject::press`, `Gecko LocalAccessible::DoAction(0)`) as mobile VoiceOver and TalkBack!

---

## 34.2 Exact DOM Event Streams Under VoiceOver (iOS/iPadOS) & TalkBack (Android)

Most gesture bugs under assistive technologies occur because developers assume an outdated mental model of what events fire (e.g., assuming VoiceOver only emits `click` with `detail: 0`, or assuming custom `role="slider"` widgets work the same as `<input type="range">`). Live December 2026 browser source code reveals sharp, non-obvious divergences across engines.

### 34.2.1 Master Gesture-to-DOM Event Trace Comparison

| Assistive Gesture | iOS / iPadOS VoiceOver (`WebKit 19c724ed81`) | Android TalkBack + Chrome (`AOSP 33b96ce8a1` + `Blink 682167ae40`) | Android TalkBack + Firefox (`Gecko d5a9ac1714`) |
| --- | --- | --- | --- |
| **1. Explore-by-Touch** (1-finger drag across page) | **`0` DOM touch/pointer/mouse events.** `VoiceOverTouch` calls `-accessibilityHitTest:` (`WebAccessibilityObjectWrapperIOS.mm:412`). Only VoiceOver focus ring moves; `document.activeElement` does **not** change `[empirical]`. | **`0` DOM touch/pointer/mouse events.** `TouchExplorer` sends Android `ACTION_HOVER_ENTER/MOVE/EXIT`, consumed in `WebContentsAccessibilityImpl.onHoverEvent()` (`:2014-2035`) → AX hit-test only. | **`0` DOM touch/pointer/mouse events.** `SessionAccessibility::ExploreByTouch()` (`:371-389`) updates Android AX hover focus only. |
| **2. Swipe Left / Right** (linear focus traversal) | **`0` DOM touch/pointer/mouse/key events.** Moves AX cursor to prev/next node; may trigger native `scroll` via `scrollToMakeVisible()` (`AccessibilityObject.cpp:4270`) if off-screen. | **`0` DOM touch/pointer/mouse/key events.** TalkBack requests next/prev AX node; `scrollToMakeNodeVisible()` (`WebContentsAccessibilityImpl.java:2224`) scrolls native scroller if off-screen. | **`0` DOM touch/pointer/mouse/key events.** `SessionAccessibility::Pivot()` (`:334-352`) moves AX focus and scrolls node into view. |
| **3. Double-Tap Anywhere** (activate focused element) | **Path A (no `touch*` listener on node/ancestors):** `pointerdown` → `mousedown` → `pointerup` → `mouseup` → **`click`** (`SimulatedClick.cpp:203-229`) with `pointerType: "mouse"`, `pointerId: 1`, `detail: 1`, `buttons: 1` (down) / `0` (up & click), `clientX/Y = element center`.<br>**Path B (`touch*` listener on node or composed ancestor):** `touchstart` + `pointerdown(touch)` → `touchend` + `pointerup(touch)` at `clickPoint()` (`EventHandlerIOS.mm:150-155`). If `preventDefault()` called on touch: **stops (`0` `click`!)** (`AccessibilityObject.cpp:1735-1744`). Otherwise: `mousedown` → `mouseup` → `click` (no 2nd pointer pair). | **Primary Path (`ACTION_CLICK` succeeds):** Focuses element (`FocusType::kMouse`), then `pointerdown` → `mousedown` → `pointerup` → `mouseup` → **`click`** (`event_dispatcher.cc:193-229`, `simulated_event_util.cc:48-175`) at **element center**, `pointerType: "mouse"`, `pointerId: 1`, `width: 1`, `height: 1`, `pressure: 0`, `detail: 0` (down/up) / `1` (`click`), and **`buttons: 1` ON `click`!**<br>**Fallback Path (`ACTION_CLICK` returns `false`):** `EventDispatcher.clickWithTouchEvents()` (`:444-483`) injects real `MotionEvent` `ACTION_DOWN`+`ACTION_UP` at element center → genuine `pointerdown/up/click` with **`pointerType: "touch"`, `buttons: 0`, `detail: 1`**! | `LocalAccessible::DispatchClickEvent()` (`:2647-2699`) computes center `(x, y)` and dispatches `touchstart` (`Touch.identifier = -1`, `nsCoreUtils.cpp:161`) → `mousedown` (`MOZ_SOURCE_UNKNOWN = 0`, `detail = 1`) → `touchend` → `mouseup` → `click` (`pointerType: ""`, `mozInputSource: 0`). |
| **4. Double-Tap & Hold / Pass-Through** | Hold 2nd tap `~1 s` until **3 rising tones** `[Apple Docs]`. Subsequent drag/gesture bypasses `VoiceOverTouch` and delivers **raw `pointerdown` → `pointermove` → `pointerup`** (`touchstart/move/end`) directly to DOM until finger lifts, when VoiceOver resumes. | **Two mechanisms:** (a) Double-tap & hold (`400 ms`, `MultiTapAndHold.java:42`) → `LONG_CLICK_CURRENT` or offset drag (`EventDispatcher.java:426-434`); (b) Explicit **Pass-Through Next Gesture** (`PassThroughModeActor.java:48, 90-107`, `chime_up`, **`4000 ms` idle guard**) sets full-screen `TouchExplorationPassthroughRegion` → next entire multi-touch/single-touch gesture delivers **raw `pointer*`/`touch*`** until `TYPE_TOUCH_INTERACTION_END` (`chime_down`). | Same Android OS `TouchExplorer` / `PassThroughModeActor` pass-through; raw `MotionEvent` stream reaches GeckoView directly. |
| **5. Page / Container Scroll** (VO 3-finger swipe; TB 2-finger drag or swipe) | 3-finger swipe calls `-accessibilityScroll:` (`WebAccessibilityObjectWrapperIOS.mm:1861`) → `AccessibilityObject::scrollByPage()` (`AccessibilityObject.cpp:4441`). Fires DOM **`scroll` / `scrollend`**, **`0` `touchmove`/`pointermove`**. | **2-finger parallel drag** enters `TouchExplorer` `STATE_DRAGGING` (`TouchExplorer.java:952-1020`) and injects a **1-finger `ACTION_DOWN/MOVE/UP`** → native compositor scroll (or DOM `pointermove` if `touch-action: none`!).<br>**Focus-scroll / pagination (`ACTION_SCROLL_FORWARD/BACKWARD`)** calls `BrowserAccessibilityAndroid::Scroll()` (`:2031-2075`, scrolls **80%** of container bounds, or **100%** for page scroll) → DOM **`scroll`**, `0` pointer events. | 2-finger drag via `TouchExplorer` `STATE_DRAGGING` → 1-finger drag; `ACTION_SCROLL_*` scrolls Gecko native scroll frame directly. |
| **6. Adjustable Control** (VO 1-finger swipe up/down; TB swipe up/down or volume keys) | **`<input type="range">`:** `AccessibilitySlider::setValue()` (`:144-152`) sets value directly (`5%` or `step`), fires **`input` + `change`** (`0` `keydown`!).<br>**`<div role="slider">`:** `setValue()` returns `false` → `postKeyboardKeysForValueChange()` (`AccessibilityNodeObject.cpp:1927-1956`) fires synchronous trusted **`keydown` + `keyup`** (`ArrowUp`/`ArrowDown` if vertical, `ArrowRight`/`ArrowLeft` if horizontal LTR, flipped in RTL!). | **`<input type="range">` (stable):** `AXSlider::OnNativeSetValueAction()` (`ax_slider.cc:80-90`) fires **`input` + `change`** (`0` `keydown`); if `>= 40` stops (`kNumStopsForFivePercentRule`, `ax_node_object.cc:5011`), exposes no step so TalkBack moves 5% via `ACTION_SET_PROGRESS`.<br>**`<div role="slider">` (stable):** `AlterSliderOrSpinButtonValue()` (`ax_node_object.cc:740-850`) fires trusted **`keydown`** (`Arrow*`, RTL-aware) + **`keyup` delayed `100 ms`** (`base::Milliseconds(100)`, `:849`). | **`<input type="range">`:** `HTMLRangeAccessible::SetCurValue()` (`HTMLFormControlAccessible.cpp:633-639`) calls `SetUserInput()` → fires **`input` + `change`** (`0` `keydown`).<br>**`<div role="slider">`:** `LocalAccessible::SetCurValue()` (`:1908`) returns **`false`** (no synthetic `keydown` emitted — custom ARIA sliders must also provide +/- buttons or native `<input type="range">`!). |
| **7. Escape / Back Scrub** (VO 2-finger Z-scrub; TB L-gesture down-then-left) | `-accessibilityPerformEscape` (`WebAccessibilityObjectWrapperIOS.mm:2284`) → `performDismissAction()` (`AccessibilityNodeObject.cpp:1915-1924`) → trusted **`keydown("Escape")` + `keyup("Escape")`** (`keyCode: 27`). Default handler (`EventHandler.cpp:4814-4823`) invokes **`CloseWatcherManager::processCloseWatchers()`** (Safari 27.3+) or cancels `<dialog>` / hides `popover="auto"`. | TalkBack maps `GESTURE_SWIPE_DOWN_AND_LEFT` (`GestureShortcutMapping.java:170, 1073` → `GestureController.java:337-340`) to **`GLOBAL_ACTION_BACK`** (Android system Back). In Chrome 126+ (`CloseWatcher`), Android Back fires **`CloseWatcher` `cancel` + `close`** (closing `<dialog>`/`popover`/custom sheets) without navigating away; **`0` `keydown("Escape")` fires**! | TalkBack `GLOBAL_ACTION_BACK` triggers Android Back → Firefox 149+ invokes **`CloseWatcher` `cancel` + `close`** (`CloseWatcher.json`); older Firefox navigates history back. |
| **8. Custom Actions / Rotor** (`aria-actions` / TalkBack Actions menu) | WebKit exposes `aria-actions` targets via `-accessibilityCustomActions` (`WebAccessibilityObjectWrapperIOS.mm:3640-3660`), invoking `Accessibility::performCustomActionPress()` (same `press()` event trace as double-tap, preserving focus where possible via `pressPreservingFocus()`, `AccessibilityObject.cpp:1762`). | Blink `AriaActions` is **`status: stable` on Win/Mac/Linux (M151) ONLY** — **explicitly disabled on Chrome for Android and Android WebView** (`runtime_enabled_features.json5:832-839`). TalkBack relies on native focusable buttons or custom Android accessibility actions. | Gecko parses `aria-actions` into `RelationType::ACTION_FOR` (`LocalAccessible.cpp:2628-2630`); desktop/mobile AT adoption remains partial — always render focusable action buttons as primary fallback. |

### 34.2.2 Deep Dive: Four Non-Obvious Event Stream Traps

#### Trap A: WebKit's `hasTouchEventListener()` Ancestor Branch Kills VoiceOver `click`
Inspecting [`AccessibilityObject.cpp:1732-1760`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/accessibility/AccessibilityObject.cpp#L1732-L1760) alongside [`AccessibilityObjectIOS.mm:120-133`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/accessibility/ios/AccessibilityObjectIOS.mm#L120-L133) exposes one of the nastiest hidden traps on iOS Safari:

```cpp
// Source/WebCore/accessibility/AccessibilityObject.cpp:1735-1744 (WebKit 19c724ed81)
#if PLATFORM(IOS_FAMILY)
    if (hasTouchEventListener()) {
#if ENABLE(IOS_TOUCH_EVENTS)
        dispatchedSimulatedTouch = !!localMainFrame();
#endif
        dispatchedEvent = dispatchTouchEvent();
    }
#endif
    if (dispatchedEvent)
        return true; // <-- EARLY RETURN: NO click event is dispatched!
```

`hasTouchEventListener()` walks the **entire composed-tree ancestor chain** (`node->parentInComposedTree()`). If *any* ancestor (even `document` or a root gesture container) registers a non-passive `touchstart` or `touchend` listener and calls `e.preventDefault()`, then `EventHandler::dispatchSimulatedTouchEvent(clickPoint())` (`EventHandlerIOS.mm:150-155`) returns `true`, `AccessibilityObject::press()` returns early on line `1744`, and **every `<button>` and `<a>` inside that ancestor silently loses its `click` event under iOS VoiceOver!**

#### Trap B: Custom JS-Only `overflow: hidden` Scrollers Break Assistive Scrolling
Both WebKit (`AccessibilityObject::scrollByPage`, `AccessibilityObject.cpp:4441-4449`) and Chromium Android (`BrowserAccessibilityAndroid::Scroll`, `browser_accessibility_android.cc:2031-2075`) inspect the browser's **native `ScrollableArea` / `kScrollXMax` / `kScrollYMax` attributes** exposed by layout. If a virtual list, carousel, or canvas sheet sets `overflow: hidden` and translates content solely via `transform: translate3d(...)` driven by `pointermove` listeners:
- **iOS VoiceOver 3-finger swipe** finds no scrollable ancestor and plays the "bonk" boundary sound—the user cannot scroll the container at all.
- **Android TalkBack `ACTION_SCROLL_FORWARD` / `BACKWARD`** sees `x_max == x_min` and `y_max == y_min` and refuses to scroll.
- **Fix**: Keep native `overflow: auto` / `scroll` (using CSS `scroll-snap-type` for carousels or a real scroll-height spacer for virtualized lists) OR expose explicit Prev/Next buttons and `aria-controls` pagination controls.

#### Trap C: Adjustable Sliders (`<input type="range">` vs. `<div role="slider">`)
Because WebKit (`AccessibilitySlider.cpp:144-152`), stable Blink (`ax_slider.cc:80-90`), and Gecko (`HTMLFormControlAccessible.cpp:633-639`) mutate native `<input type="range">` directly via `input` + `change` **without firing `keydown`**, while WebKit (`AccessibilityNodeObject.cpp:1927-1956`) and Blink (`ax_node_object.cc:740-850`) mutate custom `<div role="slider">` **exclusively via synthetic `keydown` (`Arrow*`)** (and Firefox Android emits **neither** for custom `role="slider"`, `LocalAccessible.cpp:1908` returning `false`!):
- A custom slider built on `<div role="slider">` that only listens to `pointerdown`/`pointermove` (forgetting `keydown` for `ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight`) is **completely frozen** under VoiceOver and TalkBack.
- Conversely, a gesture wrapper overlaying a native `<input type="range">` that only listens to `keydown` misses direct VoiceOver/TalkBack value mutations unless it also subscribes to `input`!
- Notice also **Blink's `100 ms` `keyup` delay** (`ax_node_object.cc:836-849`): any custom slider that commits state only on `keyup` incurs a `100 ms` lag on TalkBack adjustments; always update state on `keydown`!
- **Best practice**: Prefer a real `<input type="range">` (styled or visually synchronized with the custom track) whenever possible, and when a custom `role="slider"` is unavoidable, implement full RTL-aware `keydown` support (`§34.5`).

#### Trap D: VoiceOver Double-Tap Split-Tap & TalkBack Two-Finger Passthrough Conflicts
- Both iOS VoiceOver ("split-tap": hold finger 1 on element, tap with finger 2 `[Apple Docs]`) and Android TalkBack (`SecondFingerMultiTap`, `GestureManifold.java:126`) allow activating the explored element with a second finger without lifting the first. These resolve cleanly to `_accessibilityActivate` / `ACTION_CLICK`—never to a DOM 2-finger `PointerEvent` chord.
- On Android, when TalkBack enables multi-finger gestures (`mMultiFingerGesturesEnabled`), `TouchExplorer.java:954-958` disables 2-finger dragging unless `mTwoFingerPassthroughEnabled` is also set; when active, 2-finger parallel drag enters `STATE_DRAGGING` and delivers a **1-finger** `ACTION_DOWN`/`MOVE`/`UP` to the web page (scrolling native containers or dragging single-pointer canvases), whereas diverging 2-finger pinch enters `STATE_DELEGATING` and passes both fingers through.

---

## 34.3 Screen Magnifiers (iOS Zoom & Android Magnification), Voice Control & Switch Control

Screen readers are only one of four major touch-remapping assistive technology families. Magnifiers, voice control, and switch control each distort touch timing, hit-testing, or gesture feasibility in fundamentally different ways.

### 34.3.1 Screen Magnifiers: Android Triple-Tap `250 ms` Latency Tax & iOS 3-Finger Zoom

#### Android Full-Screen Magnification (`FullScreenMagnificationGestureHandler.java`)
When a user enables *Settings → Accessibility → Magnification* with the triple-tap shortcut, `AccessibilityInputFilter` routes **all** display touches through [`FullScreenMagnificationGestureHandler.java`](https://github.com/aosp-mirror/platform_frameworks_base/blob/33b96ce8a122757002e5040ac59824bd7a262e00/services/accessibility/java/com/android/server/accessibility/magnification/FullScreenMagnificationGestureHandler.java) **above the browser process**.

Exact verified AOSP timeout arithmetic (`33b96ce8a1`):
1. `ViewConfiguration.DOUBLE_TAP_TIMEOUT = 300 ms` ([`ViewConfiguration.java:148`](https://github.com/aosp-mirror/platform_frameworks_base/blob/33b96ce8a122757002e5040ac59824bd7a262e00/core/java/android/view/ViewConfiguration.java#L148)).
2. `R.integer.config_screen_magnification_multi_tap_adjustment = -50 ms` ([`core/res/res/values/config.xml:4192`](https://github.com/aosp-mirror/platform_frameworks_base/blob/33b96ce8a122757002e5040ac59824bd7a262e00/core/res/res/values/config.xml#L4192)).
3. [`MagnificationGestureMatcher.getMagnificationMultiTapTimeout()`](https://github.com/aosp-mirror/platform_frameworks_base/blob/33b96ce8a122757002e5040ac59824bd7a262e00/services/accessibility/java/com/android/server/accessibility/magnification/MagnificationGestureMatcher.java#L80-L83) returns `300 + (-50) =` **`250 ms`**.

**Operational consequence for web gesture engines**:
- Every single tap inside the magnification region (except taps over the on-screen IME, which AOSP explicitly fast-paths to `DelegatingState` at `FullScreenMagnificationGestureHandler.java:930-935, 1054-1061` so typing `"www"` does not lag or toggle zoom) is **cached in `mDelayedEventQueue`** while `DetectingState` waits `mMultiTapMaxDelay` (`250 ms`, lines `1159-1163`) to confirm the user is not starting a triple-tap!
- **CSS `touch-action: manipulation` does NOT eliminate this delay!** `touch-action` only instructs the *browser compositor* to disable double-tap-to-zoom; `AccessibilityInputFilter` sits in `system_server` above the browser and has zero visibility into CSS `touch-action`.
- When the `250 ms` timer expires, `DelegatingState` flushes the queued `ACTION_DOWN` and `ACTION_UP` burst to Chrome/Firefox with `event.setDownTime(mLastDelegatedDownEventTime)` (`line 834`). As a result:
  - Tap latency (and field INP metrics) gains a `~250 ms` OS floor on devices with triple-tap magnification enabled (users can switch to the floating Magnification Button shortcut to avoid it).
  - Rapid double-tap or triple-tap gestures built into web games/editors (e.g., "triple-tap to select paragraph" or rapid tap-to-shoot) **collide directly with the OS magnifier** and inadvertently zoom the entire screen instead of reaching the DOM!

#### iOS / iPadOS Zoom `[Apple Docs]`
- Activated and toggled by **3-finger double-tap**; holding the 2nd tap and dragging up/down adjusts zoom level; **3-finger drag** pans the magnified viewport; **3-finger triple-tap** opens the Zoom menu `[Apple Docs]`.
- Because iOS Zoom keys off **3-finger** chords rather than 1-finger triple-taps, it adds **zero** delay to 1-finger taps—unlike Android's single-finger triple-tap magnifier—but it **steals all 3-finger touch gestures** from web canvases (e.g., 3-finger undo/redo or 3-finger swipe) whenever enabled.
- Note an interaction quirk documented by Apple: when **both** VoiceOver and Zoom are enabled simultaneously, VoiceOver's Screen Curtain gesture shifts from 3-finger triple-tap to **3-finger quadruple-tap** `[Apple Docs]`.
- Under both iOS Zoom (Full Screen or Window Zoom) and Android Magnification, the user sees only a cropped viewport (`2x`–`15x`). Edge-anchored gestures (pulling from screen left/right bezel) or spatially distant drag-and-drop targets (dragging an item from top-left to bottom-right) become severely disorienting because the destination lies outside the magnified lens; provide single-click "Move to..." / action-menu alternatives alongside drag gestures.

### 34.3.2 Voice Control (iOS / macOS) & Voice Access (Windows 11 / Android)

Voice control systems operate in two distinct dispatch modes `[Apple Docs / Microsoft Docs]`:

1. **Named / Numbered Semantic Overlay (`"Tap [name]"`, `"Show Numbers"`, `"Click [number]"`)**:
   - The OS queries the browser's accessibility tree for **interactive roles with non-empty accessible names** (`<button>`, `<a>`, `<input>`, `[role="button"]`, `[role="slider"]`, etc.) and overlays name/number badges on each bounding box (iOS/iPadOS additionally supports Apple Intelligence *Flexible Item Names*, allowing descriptive commands like `"Tap the button at the bottom right"` `[Apple Docs]`).
   - Depending on the command and target, Voice Control either invokes the accessibility action (`_accessibilityActivate` / UIA `Invoke`) or synthesizes a **HID/UIA tap or mouse click at the element's bounding-box center** `[Apple Docs / empirical]`.
   - **Critical failure mode — invisible gesture surfaces**: A `<div class="swipe-card">` or `<canvas>` with pointer listeners but **no semantic role (`button`/`listitem`) and no accessible name** receives **NO badge** in `"Show Names"` or `"Show Numbers"` mode!
2. **Spatial Grid Overlay (`"Show Grid"` / Windows `"Mouse Grid"`)**:
   - When an element lacks a semantic role/name, or when the user must perform a custom swipe/drag (`"Swipe left on 4"`, `"Drag 12 to 18"`, Windows multi-display `"Mouse grid A 114"` `[Apple Docs / Microsoft Docs]`), the user must fall back to a recursive numbered coordinate grid—speaking 3–6 sequential commands just to synthesize one `pointerdown → pointermove → pointerup` stroke!
   - **Design mandate**: Never hide actions behind unlabeled swipe-only or canvas-only hit regions. Expose every gesture action as a semantically labeled control whose **accessible name contains its visible label** (WCAG 2.2 SC 2.5.3 *Label in Name*, [Ch. 03 (§7)](../part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md)) so a single `"Tap Archive"` or `"Click Zoom In"` command executes immediately.

### 34.3.3 Switch Control (iOS / iPadOS) & Switch Access (Android)

Switch users operate their entire device with 1–2 binary physical switches (sip-and-puff, head/cheek switch, adaptive button, or camera head-tracking):

- **Item Mode (iOS) / Row-Column & Group Scanning (Android)** `[Apple Docs / Google Docs]`: The OS walks the **accessibility tree**, highlighting focusable groups and interactive items sequentially. When the user activates their switch on an item, Switch Control opens the Scanner Menu (offering *Tap*, *Scroll*, *Gestures*, or *Auto Tap* after a configurable interval `[Apple Docs]`) and sends a standard accessibility activation (`ACTION_CLICK` / `_accessibilityActivate`).
- **Point Mode (iOS) / Point Scan (Android)** `[Apple Docs / Google Docs]`: Sweeps a coarse vertical crosshair, then a fine vertical crosshair, then coarse/fine horizontal crosshairs across the screen so the user can pick an arbitrary `(x, y)` coordinate and synthesize a single tap or preset linear swipe.
- **Why sustained-hold, velocity-gated, and multi-point gestures are physically impossible**:
  - A binary switch cannot hold a finger continuously while simultaneously moving another finger (pinch-to-zoom, 2-finger rotate, press-and-drag-with-momentum).
  - Any gesture requiring rapid timing (double-tap within `300 ms`, fling velocity `> 0.5 px/ms`) fails because each switch scan step takes `0.5–2.0 s`.
- **How to support Switch users cleanly**:
  - Ensure every interactive operation is reachable via standard **`click`** on a focusable semantic control in the AX tree (zero reliance on `pointerdown`-only activation).
  - Expose explicit single-tap action buttons (`Zoom In`, `Zoom Out`, `Move Up`, `Move Down`, `Archive`, `Delete`) inside a focused item's menu or toolbar.
  - Use **`aria-roledescription`** (defined in [`w3c/aria` `index.html:15366`](https://github.com/w3c/aria/blob/54c3d0e428b1db26498813d4db071ed9719a84d4/index.html#L15366)) sparingly and only on genuinely novel composite widgets (e.g., `aria-roledescription="slide"` on a carousel item)—never overwrite standard button/slider roles—so Switch Control and screen readers still recognize standard actions.

---

## 34.4 Live Engine Source Deep Dive: Virtual Click Detection & Focus-vs-Pointer Divergence

Gesture libraries routinely try to distinguish "real physical pointer clicks" from "virtual keyboard or screen-reader clicks" (for example, to avoid suppressing a keyboard `Enter` click after a drag, or to skip pointer-ripple coordinates at `(0, 0)`). Cross-checking **Blink**, **WebKit**, **Gecko**, **AOSP TalkBack**, and **React Aria (`isVirtualEvent.ts`)** reveals why naive heuristics (`ev.detail === 0` or `ev.clientX === 0`) **fail catastrophically in 2026**.

### 34.4.1 Cross-Engine Synthetic Click Property Matrix (Verified Live Source)

| Activation Path (Source Reference) | Preceding `pointerdown/up`? | `click` `detail` | `click` `pointerType` | `click` `pointerId` | `click` `buttons` | `pointerdown` `width×height` & `pressure` | `clientX, clientY` | `mozInputSource` |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Blink: Keyboard `Enter`/`Space`** (`kFromUserAgent`, `event_dispatcher.cc:193`, `simulated_event_util.cc:159`) | **No** (`click` only) | `0` | `""` | `-1` (`kReservedNonPointerId`) | `0` | N/A | `(0, 0)` | N/A |
| **Blink: AT `DoDefaultAction` / TalkBack `ACTION_CLICK`** (`kFromAccessibility`, `simulated_event_util.cc:48-175`, `event_dispatcher.cc:193-229`) | **Yes** (`pointerdown` → `mousedown` → `pointerup` → `mouseup` → `click`) | **`1`** (down/up: `0`) | **`"mouse"`** | **`1`** (`kMouseId`) | **`1`** (bug/quirk: left bit set ON `click`!) | `1×1`, **`pressure: 0`** | **Element center** (`PhysicalBorderBoxRect().Center()`) | N/A |
| **Android TalkBack `clickWithTouchEvents` fallback** (`TouchExplorer.java:430-433`, `EventDispatcher.java:444-483`) | **Yes** (real OS `ACTION_DOWN`+`ACTION_UP`) | **`1`** | **`"touch"`** | touch ID (`>= 2`) | `0` | Real touch default (`>= 1×1`) | **AX focus center** (or last hover point) | N/A |
| **WebKit: Keyboard `Enter`/`Space`** (`SimulatedPointingDevice::None`, `SimulatedClick.cpp:117, 144-155, 206`) | **No** (`click` only) | `0` | `""` | `-1` | `0` | N/A | **Element center** (`UserAgent`) or `(0, 0)` (`Bindings`) | N/A |
| **WebKit iOS/macOS VoiceOver `_accessibilityActivate`** (`SendMouseUpDownEvents`, `AccessibilityObject.cpp:1759`, `SimulatedClick.cpp:113-229`) | **Yes** (or simulated `touchstart/end` first if `hasTouchEventListener()`, `EventHandlerIOS.mm:150`) | **`1`** | **`"mouse"`** | **`1`** (`mousePointerID`) | `0` (down: `1`) | `1×1`, `pressure: 0.5` (down, `PointerEvent.cpp:238`) / `0` (up) | **Element center** (`boundingClientRect().center()`) | N/A |
| **Gecko: Keyboard `Enter`/`Space`** (`PointerEvent.cpp:44, 109-110`) | **No** (`click` only) | `0` | `""` | `-1` | `0` | N/A | `(0, 0)` | `6` (`KEYBOARD`) |
| **Gecko: AT `DoAction(0)`** (`LocalAccessible.cpp:2647-2699`, `nsCoreUtils.cpp:129-167`) | **Yes** (`eTouchStart(id=-1)` → `eMouseDown` → `eTouchEnd` → `eMouseUp` → `click`) | **`1`** (`mClickCount = 1`) | `""` (`MOZ_SOURCE_UNKNOWN`) | `-1` | `0` | Touch radius `1×1` (`nsCoreUtils.cpp:162`) | **Element center** (`rect.x + w/2, rect.y + h/2`) | **`0`** (`MOZ_SOURCE_UNKNOWN`) |

### 34.4.2 Auditing React Aria's `isVirtualEvent.ts` Against 2026 Live Engine C++

Adobe's React Aria ([`packages/react-aria/src/utils/isVirtualEvent.ts:26-58`](https://github.com/adobe/react-spectrum/blob/6a96100def273fd2fc3ec3b935a7cf382c92e275/packages/react-aria/src/utils/isVirtualEvent.ts#L26-L58), `6a96100def`) is the industry's most battle-tested virtual-event detector. Comparing it line-by-line against the live C++ above reveals **why each check exists—and two crucial edge cases**:

1. **Line `28` (`event.pointerType === '' && event.isTrusted`)**: Catches Gecko `MOZ_SOURCE_UNKNOWN` (NVDA/JAWS + Firefox), Blink `kFromUserAgent` (keyboard), and WebKit `SimulatedPointingDevice::None`.
2. **Lines `35-37` (`isAndroid() && event.pointerType ? event.type === 'click' && event.buttons === 1`)**: Directly exploits Blink [`simulated_event_util.cc:136-144`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/events/simulated_event_util.cc#L136-L144), where Blink sets `buttons = 1` **on the `click` event itself** for `kFromAccessibility` (whereas physical clicks fire after release with `buttons === 0`). Notice this actually holds on **desktop Chrome/Edge** too when NVDA/JAWS triggers `DoDefaultAction`—not only on Android!
3. **Lines `49-57` (`isVirtualPointerEvent`)**:
   - Non-Android: `event.width === 0 && event.height === 0` (catches zero-area virtual pointers synthesized by Windows screen readers / UIA bridges).
   - Android: `event.width === 1 && event.height === 1 && event.pressure === 0 && event.detail === 0 && event.pointerType === 'mouse'` — an **exact 5-tuple fingerprint** of Blink's `PointerEventInit` defaults (`pointer_event_init.idl:9-11`) combined with `simulated_event_util.cc:160-163`!
4. **Two critical edge cases that NO heuristic can catch via `isVirtualClick` alone**:
   - **WebKit 2026 VoiceOver `SendMouseUpDownEvents`**: As verified in [`SimulatedClick.cpp:113-229`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/dom/SimulatedClick.cpp#L113-L229), WebKit deliberately mimics a genuine mouse click (`detail: 1`, `pointerType: "mouse"`, `buttons: 0` on `click`, `pressure: 0.5` on `pointerdown`, element-center coords). `isVirtualClick()` returns **`false`**!
   - **Android TalkBack `clickWithTouchEvents` fallback**: When a custom `<div>` lacks `ACTION_CLICK` or returns `false` from `WebContentsAccessibilityBase::Click`, `EventDispatcher.java:444-483` synthesizes a genuine OS `MotionEvent` tap (`pointerType: "touch"`, `detail: 1`, `buttons: 0`) at element center. `isVirtualClick()` also returns **`false`**!
   - **Architectural takeaway**: Use virtual-click classification ONLY for **progressive enhancements** (preventing post-drag click suppression from swallowing keyboard/AT clicks, or adjusting focus-ring styling)—**NEVER gate core activation on `isVirtualClick === true` or on `isVirtualClick === false`!**

### 34.4.3 Focus-vs-Pointer Divergence & Why `pointerdown`-Only Libraries Break AT

A pervasive anti-pattern in custom touch libraries is wiring "Tap" exclusively to `pointerdown → pointerup` while ignoring `click` (or calling `pointerdown.preventDefault()` on interactive buttons to "eliminate mobile tap delay"):

1. **Keyboard `Enter`/`Space` and orphan AT clicks emit ZERO `pointerdown`/`pointerup` events**: If activation lives exclusively in `pointerup`, keyboard users, macOS VoiceOver users pressing `VO + Space` on certain controls, Switch Control users, and `element.click()` automation get **dead controls**. Look at how React Aria's [`usePress.ts:473-485`](https://github.com/adobe/react-spectrum/blob/6a96100def273fd2fc3ec3b935a7cf382c92e275/packages/react-aria/src/interactions/usePress.ts#L473-L485) explicitly recovers from orphan `click` events when `!state.isPressed`!
2. **`pointerdown.preventDefault()` cancels compatibility `mousedown`/`mouseup` and blocks focus transfer**: In both Blink (`event_dispatcher.cc:199-206`) and WebKit (`SimulatedClick.cpp:211-225`), canceling `pointerdown` suppresses `mousedown` and `mouseup` (and in real pointer flows suppresses default focus placement), breaking focus-dependent menus, popovers, and AT state announcements.
3. **`touchstart.preventDefault()` on an ancestor breaks iOS VoiceOver completely**: As proven in `§34.2.2 (Trap A)`, a single non-passive `touchstart` handler calling `preventDefault()` on an ancestor suppresses WebKit's `AccessibilityObject::press()` fallback click (`AccessibilityObject.cpp:1735-1744`).
4. **AX Focus ≠ DOM Focus (`document.activeElement`)**: During Explore-by-Touch and linear swipe traversal on both iOS VoiceOver and Android TalkBack, **accessibility focus moves independently of DOM keyboard focus**. A widget that lazily attaches `keydown` or `click` listeners *only* inside a `focus` event handler will fail when a screen reader user double-taps or swipes-up on an element that holds AX focus before DOM `focus` fires! Always attach activation and `keydown` listeners eagerly (or via event delegation on the container).

---

## 34.5 Standalone TypeScript Reference: Assistive-Tech-Safe Gesture Bridge (`AccessibleGestureBridge`)

The following zero-dependency, strict TypeScript module (verified cleanly under Node 22 `--experimental-strip-types`) provides four composable primitives—unified behind `AccessibleGestureBridge`—that make any custom gesture surface safe for VoiceOver, TalkBack, NVDA/JAWS, Voice Control, Switch Control, and keyboard users:

1. **`classifyActivationSource`**: Cross-engine virtual/AT activation classifier accounting for Blink `kFromAccessibility` (`click.buttons === 1` and Android `1×1 / pressure: 0` mouse pointers), Gecko `MOZ_SOURCE_UNKNOWN`, zero-area Windows screen-reader pointers, and standard W3C PE L3 `pointerType === ""` / `pointerId === -1`—without falsely suppressing Android TalkBack `clickWithTouchEvents` or WebKit VoiceOver taps.
2. **`ActivationSafeTapRecognizer`**: Never calls `pointerdown.preventDefault()`, never swallows orphan AT/keyboard `click` events, deduplicates physical `pointerup → click` pairs, and auto-disarms post-drag suppression on the next macrotask (`setTimeout(..., 0)`).
3. **`AdjustableControlAdapter`**: Synchronizes custom gesture state with `role="slider"`, RTL-aware `keydown` (`Arrow*`/`PageUp`/`PageDown`/`Home`/`End`), and an optional native `<input type="range">` fallback so VoiceOver, TalkBack, and Gecko all adjust cleanly.
4. **`PoliteAnnouncer` & `DismissBridge`**: Dual-slot `aria-live="polite"` announcer (with progressive `ariaNotify` support for Chromium) so repeated gesture outcomes always re-announce, paired with `CloseWatcher` (Chrome 126+, Firefox 149+, Safari 27.3+) + `Escape` fallback for TalkBack L-gesture Back and VoiceOver 2-finger Z-scrub dismissal.

```ts
export type ActivationSource = 'mouse' | 'pen' | 'touch' | 'keyboard-or-at';

export interface ActivationEnv {
  readonly isAndroid: boolean;
}

export interface ActivationEventLike {
  readonly type: string;
  readonly isTrusted: boolean;
  readonly detail: number;
  readonly buttons: number;
  readonly pointerType?: string;
  readonly pointerId?: number;
  readonly width?: number;
  readonly height?: number;
  readonly pressure?: number;
  readonly mozInputSource?: number;
}

export interface ActivationClassification {
  readonly source: ActivationSource;
  readonly isVirtualOrAT: boolean;
  readonly reason: string;
}

const DEFAULT_ENV: ActivationEnv = {
  isAndroid:
    typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent),
};

/**
 * Classifies whether a click or pointer activation came from physical mouse,
 * pen, touch, or keyboard / assistive technology (VoiceOver, TalkBack, NVDA,
 * JAWS, Switch Control), accounting for live Blink, WebKit, and Gecko quirks.
 */
export function classifyActivationSource(
  ev: ActivationEventLike,
  env: ActivationEnv = DEFAULT_ENV,
): ActivationClassification {
  const pointerType = ev.pointerType;

  // 1. W3C PE L3 / Blink kFromUserAgent / WebKit SimulatedPointingDevice::None / Gecko:
  //    Trusted event with empty pointerType or pointerId === -1.
  if (ev.isTrusted && (pointerType === '' || ev.pointerId === -1)) {
    return {
      source: 'keyboard-or-at',
      isVirtualOrAT: true,
      reason: 'non-pointing-pointer-metadata',
    };
  }

  // 2. Gecko nsCoreUtils::DispatchMouseEvent sets MOZ_SOURCE_UNKNOWN (0).
  if (ev.isTrusted && ev.mozInputSource === 0) {
    return {
      source: 'keyboard-or-at',
      isVirtualOrAT: true,
      reason: 'gecko-moz-source-unknown',
    };
  }

  // 3. Blink SimulatedClickCreationScope::kFromAccessibility (simulated_event_util.cc:136-144):
  //    Sets buttons = 1 on the 'click' event itself (physical clicks fire after release with buttons === 0).
  if (ev.isTrusted && ev.type === 'click' && ev.buttons === 1) {
    return {
      source: 'keyboard-or-at',
      isVirtualOrAT: true,
      reason: 'blink-ax-click-buttons-1',
    };
  }

  // 4. Blink kFromAccessibility pointerdown/pointerup (especially Android TalkBack):
  //    Synthesizes pointerType='mouse', width=1, height=1, pressure=0, detail=0.
  if (
    env.isAndroid &&
    ev.isTrusted &&
    (ev.type === 'pointerdown' || ev.type === 'pointerup') &&
    pointerType === 'mouse' &&
    ev.width === 1 &&
    ev.height === 1 &&
    ev.pressure === 0 &&
    ev.detail === 0
  ) {
    return {
      source: 'keyboard-or-at',
      isVirtualOrAT: true,
      reason: 'android-blink-ax-virtual-pointer',
    };
  }

  // 5. Non-Android zero-area PointerEvent synthesized by screen readers (NVDA/JAWS/UIA).
  if (
    !env.isAndroid &&
    ev.isTrusted &&
    typeof ev.width === 'number' &&
    typeof ev.height === 'number' &&
    ev.width === 0 &&
    ev.height === 0
  ) {
    return {
      source: 'keyboard-or-at',
      isVirtualOrAT: true,
      reason: 'zero-area-virtual-pointer',
    };
  }

  // 6. Legacy non-PointerEvent MouseEvent: detail === 0 with no pointerType.
  if (ev.detail === 0 && !pointerType) {
    return {
      source: 'keyboard-or-at',
      isVirtualOrAT: true,
      reason: 'zero-detail-click',
    };
  }

  // 7. Genuine pointing device — including Android TalkBack clickWithTouchEvents
  //    center-tap fallback (pointerType:'touch', buttons:0, detail:1) and WebKit
  //    SendMouseUpDownEvents VoiceOver taps (pointerType:'mouse', detail:1), both
  //    of which MUST remain activatable rather than suppressed.
  if (pointerType === 'touch' || pointerType === 'pen' || pointerType === 'mouse') {
    return {
      source: pointerType,
      isVirtualOrAT: false,
      reason: 'pointing-device',
    };
  }

  return {
    source: 'mouse',
    isVirtualOrAT: false,
    reason: 'legacy-mouse-fallback',
  };
}

export interface TapActivationDetail {
  readonly source: ActivationSource;
  readonly isVirtualOrAT: boolean;
  readonly event: MouseEvent | PointerEvent;
}

export interface ActivationSafeTapOptions {
  readonly slopPx?: number;
  readonly maxDurationMs?: number;
  readonly env?: ActivationEnv;
  readonly onActivate: (detail: TapActivationDetail) => void;
}

/**
 * Tap/activation recognizer that NEVER swallows screen-reader, keyboard,
 * Switch Control, or Voice Control synthetic `click` events when no preceding
 * `pointerdown` occurred, while deduplicating physical tap + click pairs and
 * safely suppressing post-drag physical clicks.
 */
export class ActivationSafeTapRecognizer {
  private readonly el: HTMLElement;
  private readonly slopPx: number;
  private readonly maxDurationMs: number;
  private readonly env: ActivationEnv;
  private readonly onActivate: (detail: TapActivationDetail) => void;

  private activePointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private startTime = 0;
  private exceededSlop = false;
  private activeWasVirtual = false;
  private suppressNextPhysicalClick = false;
  private suppressTimer: ReturnType<typeof setTimeout> | null = null;
  private lastActivatedAt = -Infinity;
  private lastActivatedViaPointerUp = false;

  constructor(el: HTMLElement, options: ActivationSafeTapOptions) {
    this.el = el;
    this.slopPx = options.slopPx ?? 10;
    this.maxDurationMs = options.maxDurationMs ?? 500;
    this.env = options.env ?? DEFAULT_ENV;
    this.onActivate = options.onActivate;

    // Never call pointerdown.preventDefault() on activation targets: doing so
    // breaks focus transfer and compatibility click/mouse synthesis for AT bridges.
    this.el.addEventListener('pointerdown', this.handlePointerDown);
    this.el.addEventListener('pointermove', this.handlePointerMove);
    this.el.addEventListener('pointerup', this.handlePointerUp);
    this.el.addEventListener('pointercancel', this.handlePointerCancel);
    this.el.addEventListener('click', this.handleClick);
  }

  destroy(): void {
    this.clearSuppressTimer();
    this.el.removeEventListener('pointerdown', this.handlePointerDown);
    this.el.removeEventListener('pointermove', this.handlePointerMove);
    this.el.removeEventListener('pointerup', this.handlePointerUp);
    this.el.removeEventListener('pointercancel', this.handlePointerCancel);
    this.el.removeEventListener('click', this.handleClick);
  }

  private clearSuppressTimer(): void {
    if (this.suppressTimer !== null) {
      clearTimeout(this.suppressTimer);
      this.suppressTimer = null;
    }
    this.suppressNextPhysicalClick = false;
  }

  private armPostDragClickSuppression(): void {
    this.clearSuppressTimer();
    this.suppressNextPhysicalClick = true;
    // Always disarm on the next macrotask so an off-target release never
    // swallows a subsequent keyboard, Switch Control, or screen-reader click.
    this.suppressTimer = setTimeout(() => {
      this.suppressNextPhysicalClick = false;
      this.suppressTimer = null;
    }, 0);
  }

  private readonly handlePointerDown = (ev: PointerEvent): void => {
    if (!ev.isPrimary) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;

    const cls = classifyActivationSource(ev, this.env);
    this.activePointerId = ev.pointerId;
    this.startX = ev.clientX;
    this.startY = ev.clientY;
    this.startTime = ev.timeStamp;
    this.exceededSlop = false;
    this.activeWasVirtual = cls.isVirtualOrAT;
  };

  private readonly handlePointerMove = (ev: PointerEvent): void => {
    if (ev.pointerId !== this.activePointerId) return;
    const dist = Math.hypot(ev.clientX - this.startX, ev.clientY - this.startY);
    if (dist > this.slopPx) {
      this.exceededSlop = true;
    }
  };

  private readonly handlePointerUp = (ev: PointerEvent): void => {
    if (ev.pointerId !== this.activePointerId) return;
    const elapsed = ev.timeStamp - this.startTime;
    const wasDrag = this.exceededSlop;
    const wasVirtual = this.activeWasVirtual;
    this.activePointerId = null;

    if (wasDrag) {
      this.armPostDragClickSuppression();
      return;
    }

    // Defer virtual/AT pointerup to the upcoming click event so native
    // activation semantics and single-fire behavior are preserved.
    if (wasVirtual) {
      return;
    }

    if (elapsed <= this.maxDurationMs) {
      const cls = classifyActivationSource(ev, this.env);
      this.lastActivatedAt = ev.timeStamp;
      this.lastActivatedViaPointerUp = true;
      this.onActivate({
        source: cls.source,
        isVirtualOrAT: cls.isVirtualOrAT,
        event: ev,
      });
    }
  };

  private readonly handlePointerCancel = (ev: PointerEvent): void => {
    if (ev.pointerId !== this.activePointerId) return;
    this.activePointerId = null;
    this.exceededSlop = false;
    this.activeWasVirtual = false;
  };

  private readonly handleClick = (ev: MouseEvent): void => {
    const cls = classifyActivationSource(ev as ActivationEventLike, this.env);

    // Never suppress keyboard or AT clicks even if a drag just ended.
    if (this.suppressNextPhysicalClick && !cls.isVirtualOrAT) {
      this.clearSuppressTimer();
      ev.preventDefault();
      return;
    }

    // Deduplicate physical pointerup -> click pair fired for the same tap.
    if (
      this.lastActivatedViaPointerUp &&
      !cls.isVirtualOrAT &&
      Math.abs(ev.timeStamp - this.lastActivatedAt) < 120
    ) {
      this.lastActivatedViaPointerUp = false;
      return;
    }
    this.lastActivatedViaPointerUp = false;

    // Orphan clicks (keyboard Enter/Space, VoiceOver/TalkBack/NVDA/JAWS virtual
    // activation, Switch Control, Voice Control) ALWAYS activate here.
    this.onActivate({
      source: cls.source,
      isVirtualOrAT: cls.isVirtualOrAT,
      event: ev,
    });
  };
}

export interface AdjustableControlOptions {
  readonly element: HTMLElement;
  readonly nativeRangeInput?: HTMLInputElement | null;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly pageStep?: number;
  readonly initialValue: number;
  readonly orientation?: 'horizontal' | 'vertical';
  readonly dir?: 'ltr' | 'rtl';
  readonly formatValueText?: (value: number) => string;
  readonly onChange: (value: number, via: 'gesture' | 'keyboard-or-at' | 'native-input') => void;
}

/**
 * Bridges custom gesture-driven adjustable controls (`role="slider"`) with
 * VoiceOver vertical-swipe increments, TalkBack volume/swipe adjustments,
 * keyboard arrows (RTL-aware), and optional native `<input type="range">` sync.
 */
export class AdjustableControlAdapter {
  private readonly el: HTMLElement;
  private readonly rangeInput: HTMLInputElement | null;
  private readonly min: number;
  private readonly max: number;
  private readonly step: number;
  private readonly pageStep: number;
  private readonly orientation: 'horizontal' | 'vertical';
  private readonly dir: 'ltr' | 'rtl';
  private readonly formatValueText?: (value: number) => string;
  private readonly onChange: AdjustableControlOptions['onChange'];
  private value: number;

  constructor(options: AdjustableControlOptions) {
    this.el = options.element;
    this.rangeInput = options.nativeRangeInput ?? null;
    this.min = options.min;
    this.max = options.max;
    this.step = options.step ?? 1;
    this.pageStep = options.pageStep ?? Math.max(this.step, (this.max - this.min) / 10);
    this.orientation = options.orientation ?? 'horizontal';
    this.dir = options.dir ?? 'ltr';
    this.formatValueText = options.formatValueText;
    this.onChange = options.onChange;
    this.value = this.clampAndSnap(options.initialValue);

    this.el.setAttribute('role', 'slider');
    if (!this.el.hasAttribute('tabindex')) {
      this.el.setAttribute('tabindex', '0');
    }
    this.el.setAttribute('aria-valuemin', String(this.min));
    this.el.setAttribute('aria-valuemax', String(this.max));
    this.el.setAttribute('aria-orientation', this.orientation);
    this.syncAttributes();

    this.el.addEventListener('keydown', this.handleKeyDown);
    if (this.rangeInput) {
      this.rangeInput.min = String(this.min);
      this.rangeInput.max = String(this.max);
      this.rangeInput.step = String(this.step);
      this.rangeInput.value = String(this.value);
      this.rangeInput.addEventListener('input', this.handleNativeInput);
    }
  }

  getValue(): number {
    return this.value;
  }

  setValueFromGesture(rawValue: number): number {
    const next = this.clampAndSnap(rawValue);
    if (next !== this.value) {
      this.value = next;
      this.syncAttributes();
      this.onChange(this.value, 'gesture');
    }
    return this.value;
  }

  destroy(): void {
    this.el.removeEventListener('keydown', this.handleKeyDown);
    if (this.rangeInput) {
      this.rangeInput.removeEventListener('input', this.handleNativeInput);
    }
  }

  private clampAndSnap(raw: number): number {
    const clamped = Math.min(this.max, Math.max(this.min, raw));
    const steps = Math.round((clamped - this.min) / this.step);
    const snapped = this.min + steps * this.step;
    return Math.min(this.max, Math.max(this.min, Number(snapped.toFixed(6))));
  }

  private syncAttributes(): void {
    this.el.setAttribute('aria-valuenow', String(this.value));
    if (this.formatValueText) {
      this.el.setAttribute('aria-valuetext', this.formatValueText(this.value));
    }
    if (this.rangeInput && this.rangeInput.value !== String(this.value)) {
      this.rangeInput.value = String(this.value);
    }
  }

  private readonly handleKeyDown = (ev: KeyboardEvent): void => {
    const rtlFactor = this.orientation === 'horizontal' && this.dir === 'rtl' ? -1 : 1;
    let delta: number | null = null;
    let absolute: number | null = null;

    switch (ev.key) {
      case 'ArrowUp':
        delta = this.step;
        break;
      case 'ArrowDown':
        delta = -this.step;
        break;
      case 'ArrowRight':
        delta = this.step * rtlFactor;
        break;
      case 'ArrowLeft':
        delta = -this.step * rtlFactor;
        break;
      case 'PageUp':
        delta = this.pageStep;
        break;
      case 'PageDown':
        delta = -this.pageStep;
        break;
      case 'Home':
        absolute = this.min;
        break;
      case 'End':
        absolute = this.max;
        break;
      default:
        return;
    }

    ev.preventDefault();
    const target = absolute !== null ? absolute : this.value + (delta ?? 0);
    const next = this.clampAndSnap(target);
    if (next !== this.value) {
      this.value = next;
      this.syncAttributes();
      this.onChange(this.value, 'keyboard-or-at');
    }
  };

  private readonly handleNativeInput = (): void => {
    if (!this.rangeInput) return;
    const parsed = Number(this.rangeInput.value);
    if (Number.isNaN(parsed)) return;
    const next = this.clampAndSnap(parsed);
    if (next !== this.value) {
      this.value = next;
      this.syncAttributes();
      this.onChange(this.value, 'native-input');
    }
  };
}

interface AriaNotifyCapable {
  ariaNotify?: (message: string, options?: { priority?: 'normal' | 'high' }) => void;
}

/**
 * Announces non-visual gesture outcomes (swipe-to-archive, reorder, zoom level)
 * using progressive `ariaNotify` when supported or a dual-slot `aria-live="polite"`
 * visually-hidden region so repeated identical strings re-announce reliably.
 */
export class PoliteAnnouncer {
  private readonly doc: Document;
  private readonly slots: [HTMLElement, HTMLElement];
  private slotIndex = 0;
  private readonly preferAriaNotify: boolean;

  constructor(doc: Document, preferAriaNotify = true) {
    this.doc = doc;
    this.preferAriaNotify = preferAriaNotify;
    this.slots = [this.createSlot(), this.createSlot()];
    this.doc.body.appendChild(this.slots[0]);
    this.doc.body.appendChild(this.slots[1]);
  }

  announce(message: string, priority: 'normal' | 'high' = 'normal'): void {
    const trimmed = message.trim();
    if (!trimmed) return;

    const host = this.doc.body as unknown as AriaNotifyCapable;
    if (this.preferAriaNotify && typeof host.ariaNotify === 'function') {
      host.ariaNotify(trimmed, { priority });
      return;
    }

    const active = this.slots[this.slotIndex];
    const inactive = this.slots[1 - this.slotIndex];
    this.slotIndex = 1 - this.slotIndex;

    active.setAttribute('aria-live', priority === 'high' ? 'assertive' : 'polite');
    inactive.textContent = '';
    active.textContent = trimmed;
  }

  destroy(): void {
    this.slots[0].remove();
    this.slots[1].remove();
  }

  private createSlot(): HTMLElement {
    const el = this.doc.createElement('div');
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    el.style.position = 'fixed';
    el.style.width = '1px';
    el.style.height = '1px';
    el.style.overflow = 'hidden';
    el.style.clipPath = 'inset(50%)';
    el.style.whiteSpace = 'nowrap';
    return el;
  }
}

interface CloseWatcherLike {
  addEventListener(type: 'cancel' | 'close', listener: (ev: Event) => void): void;
  close(): void;
  destroy(): void;
}

interface CloseWatcherCtor {
  new (): CloseWatcherLike;
}

/**
 * Unifies dismissal across VoiceOver 2-finger Z-scrub (trusted Escape keydown),
 * TalkBack L-gesture Back (Android GLOBAL_ACTION_BACK -> CloseWatcher), and
 * hardware Escape key presses.
 */
export class DismissBridge {
  private readonly win: Window;
  private readonly onDismiss: () => void;
  private readonly usingCloseWatcher: boolean;
  private watcher: CloseWatcherLike | null = null;
  private closed = false;

  constructor(win: Window, onDismiss: () => void) {
    this.win = win;
    this.onDismiss = onDismiss;

    const Ctor = (win as unknown as { CloseWatcher?: CloseWatcherCtor }).CloseWatcher;
    if (typeof Ctor === 'function') {
      this.usingCloseWatcher = true;
      this.watcher = new Ctor();
      this.watcher.addEventListener('close', this.handleCloseWatcherClose);
    } else {
      this.usingCloseWatcher = false;
      this.win.addEventListener('keydown', this.handleEscapeKeyDown);
    }
  }

  destroy(): void {
    this.closed = true;
    if (this.usingCloseWatcher) {
      if (this.watcher) {
        this.watcher.destroy();
        this.watcher = null;
      }
    } else {
      this.win.removeEventListener('keydown', this.handleEscapeKeyDown);
    }
  }

  private readonly handleCloseWatcherClose = (): void => {
    if (this.closed) return;
    this.closed = true;
    this.watcher = null;
    this.onDismiss();
  };

  private readonly handleEscapeKeyDown = (ev: KeyboardEvent): void => {
    if (this.closed || ev.defaultPrevented || ev.key !== 'Escape') return;
    ev.preventDefault();
    this.destroy();
    this.onDismiss();
  };
}

/**
 * Facade coordinating activation-safe tap recognition, adjustable-control
 * bridging, polite announcements, and CloseWatcher/Escape dismissal with
 * unified teardown.
 */
export class AccessibleGestureBridge {
  readonly announcer: PoliteAnnouncer;
  private readonly cleanups: Array<() => void> = [];
  private readonly win: Window;

  constructor(win: Window, doc: Document, preferAriaNotify = true) {
    this.win = win;
    this.announcer = new PoliteAnnouncer(doc, preferAriaNotify);
  }

  bindActivation(el: HTMLElement, options: ActivationSafeTapOptions): ActivationSafeTapRecognizer {
    const rec = new ActivationSafeTapRecognizer(el, options);
    this.cleanups.push(() => rec.destroy());
    return rec;
  }

  bindAdjustable(options: AdjustableControlOptions): AdjustableControlAdapter {
    const adapter = new AdjustableControlAdapter(options);
    this.cleanups.push(() => adapter.destroy());
    return adapter;
  }

  bindDismiss(onDismiss: () => void, announceMessage?: string): DismissBridge {
    const bridge = new DismissBridge(this.win, () => {
      if (announceMessage) this.announcer.announce(announceMessage);
      onDismiss();
    });
    this.cleanups.push(() => bridge.destroy());
    return bridge;
  }

  destroy(): void {
    while (this.cleanups.length > 0) {
      this.cleanups.pop()!();
    }
    this.announcer.destroy();
  }
}
```

---

## 34.6 Workaround Triage Matrix (`WAT01`–`WAT12`) & Verification Test Matrix (`TAT01`–`TAT10`)

### 34.6.1 Workaround Triage Matrix (`WAT01`–`WAT12`)

| ID | Assistive-Tech Hazard / Engine Quirk | Affected Engines & Platforms | Status | Minimal Verified Fix | Test Tier |
| --- | --- | --- | --- | --- | --- |
| **`WAT01`** | Standard `touchstart`/`pointerdown`/`pointermove` listeners receive **zero** events during Explore-by-Touch & linear swipe traversal (`TouchExplorer.java:505-516`, `WebAccessibilityObjectWrapperIOS.mm:412`) | iOS VoiceOver, Android TalkBack, Windows NVDA (`RegisterPointerInputTarget`) | **`UNFIXABLE`** (by OS design) | Never require raw touch drags as the sole path to core functionality; mirror every swipe/pinch/drag action with native `click`, semantic buttons, or adjustable controls (WCAG 2.2 SC 2.5.1 & 2.5.7). | **Tier 4 (Real iOS/Android AT)** |
| **`WAT02`** | Gating activation on `pointerdown → pointerup` (or ignoring `click`) breaks keyboard, Switch Control, and orphan screen-reader clicks | **All** browsers & AT | **`MUST WORKAROUND`** | Always activate on `click` when no preceding physical `pointerdown` occurred, deduplicating physical tap+click pairs (`ActivationSafeTapRecognizer`, `§34.5`). | **Tier 1 (Unit)** + **Tier 2 (Playwright)** |
| **`WAT03`** | Non-passive `touchstart.preventDefault()` on *any* composed-tree ancestor kills iOS VoiceOver `click` synthesis (`AccessibilityObject.cpp:1735-1744`, `AccessibilityObjectIOS.mm:120-133`) | iOS / iPadOS Safari & `WKWebView` (`WebKit`) | **`MUST WORKAROUND`** | Migrate gesture containers to Pointer Events + CSS `touch-action` instead of non-passive `touchstart` listeners; never call `touchstart.preventDefault()` on ancestors containing interactive controls. | **Tier 4 (Real iOS VoiceOver)** |
| **`WAT04`** | Blink `kFromAccessibility` sets `buttons === 1` ON `click` (`simulated_event_util.cc:136-144`) and `detail === 1, pointerType === "mouse"`, while WebKit VoiceOver sets `detail === 1, pointerType === "mouse"` (`SimulatedClick.cpp:113-155`) | Blink (Chrome/Edge/Android) & WebKit (Safari/iOS) | **`MUST WORKAROUND`** | Never detect AT clicks via `ev.detail === 0` or `ev.clientX === 0` alone; use `classifyActivationSource()` (`§34.5`) and never gate core activation on virtual-vs-physical classification. | **Tier 1 (Unit)** + **Tier 4 (VoiceOver/TalkBack)** |
| **`WAT05`** | Android TalkBack `ACTION_CLICK` fallback (`EventDispatcher.java:444-483`) injects real `pointerType: "touch"` `MotionEvent`s at element center | Android TalkBack (Chrome, WebView, Firefox) | **`MUST WORKAROUND`** | Ensure tap recognizers accept `0 ms` duration (`downTime === eventTime`) taps with `0 px` movement and never discard `pointerType: "touch"` center clicks on interactive targets. | **Tier 1 (Unit)** + **Tier 4 (Android TalkBack)** |
| **`WAT06`** | Custom JS-only `overflow: hidden` scroll containers break VoiceOver 3-finger swipe (`AccessibilityObject.cpp:4441`) and TalkBack `ACTION_SCROLL_*` (`browser_accessibility_android.cc:2031`) | iOS VoiceOver, Android TalkBack, Switch Control | **`MUST WORKAROUND`** | Use native `overflow: auto`/`scroll` (with CSS `scroll-snap-type` or virtual scroll spacers) so the layout engine exposes real `ScrollableArea` bounds, plus explicit Prev/Next buttons. | **Tier 2 (Playwright AX Tree)** + **Tier 4 (iOS/Android AT)** |
| **`WAT07`** | Custom `<div role="slider">` receives synthetic `keydown` (`Arrow*`, RTL-aware) in WebKit/Blink (`AccessibilityNodeObject.cpp:1927`, `ax_node_object.cc:812`) but **nothing** in Firefox Android (`LocalAccessible.cpp:1908`), whereas `<input type="range">` fires `input`+`change` (`0` `keydown`!) | Blink, WebKit, Gecko across iOS & Android | **`MUST WORKAROUND`** | Prefer a native `<input type="range">` synchronized with the custom gesture track; if using `<div role="slider">`, bind RTL-aware `keydown` on `keydown` (not `keyup`—Blink delays `keyup` `100 ms`!) and include fallback step buttons for Gecko Android. | **Tier 1 (Unit)** + **Tier 4 (VoiceOver/TalkBack)** |
| **`WAT08`** | Android triple-tap Magnification injects a **`250 ms`** delay (`300 - 50 ms`, `MagnificationGestureMatcher.java:80-83`, `config.xml:4192`) on every tap outside the IME, ignoring CSS `touch-action: manipulation` | Android OS (`AccessibilityInputFilter`) across all Android browsers | **`UNFIXABLE`** (OS layer above browser) | Never bind critical features to rapid 1-finger triple-tap or sub-`300 ms` multi-tap cadences; keep tap timeouts `>= 500 ms` and surface explicit single-tap buttons. | **Tier 4 (Android Magnification)** |
| **`WAT09`** | iOS Zoom (3-finger double-tap / 3-finger drag) steals all 3-finger touch gestures `[Apple Docs]` | iOS / iPadOS Safari & `WKWebView` | **`UNFIXABLE`** (OS layer above browser) | Never make 3-finger web gestures (e.g., 3-finger swipe undo) the sole trigger for any action; always provide visible toolbar/keyboard equivalents. | **Tier 4 (iOS Zoom)** |
| **`WAT10`** | VoiceOver 2-finger Z-scrub dispatches trusted `keydown("Escape")` (`AccessibilityNodeObject.cpp:1915`), whereas TalkBack L-gesture Back sends Android `GLOBAL_ACTION_BACK` (`GestureController.java:340`) with **`0` `Escape` keydown** | iOS VoiceOver vs. Android TalkBack | **`MUST WORKAROUND`** | Use native `<dialog>` / `popover="auto"` or `CloseWatcher` (`DismissBridge`, `§34.5`, Chrome 126+, Firefox 149+, Safari 27.3+) with an `Escape` `keydown` fallback + an explicit visible Close `<button>`. | **Tier 2 (Playwright)** + **Tier 4 (iOS/Android AT)** |
| **`WAT11`** | Unlabeled `<div class="swipe-card">` or `<canvas>` gesture zones disappear from Voice Control `"Show Names"`/`"Show Numbers"` and Switch Control Item Mode | iOS/macOS Voice Control, Windows Voice Access, iOS/Android Switch | **`MUST WORKAROUND`** | Give every actionable target a native interactive element (`<button>`, `<a>`, `<input>`) or valid ARIA widget role with an accessible name matching its visible label (WCAG SC 2.5.3). | **Tier 2 (Playwright AX Snapshot)** + **Tier 4 (Voice/Switch)** |
| **`WAT12`** | `aria-actions` (ARIA 1.3 ED) works in WebKit iOS/macOS (`WebAccessibilityObjectWrapperIOS.mm:3640`) and Chromium desktop M151+, but is **explicitly disabled on Chrome for Android & Android WebView** (`runtime_enabled_features.json5:832-839`) | Android Chrome, Android WebView, older browsers | **`OPT-IN`** | Treat `aria-actions` strictly as progressive enhancement; always keep focusable action buttons (or an explicit "Actions" menu button) reachable in standard DOM/AX tab order. | **Tier 2 (Playwright AX Tree)** + **Tier 4 (iOS/Android AT)** |

### 34.6.2 Assistive Technology Verification Test Suite (`TAT01`–`TAT10`)

| Test ID | Scenario | Exact Assertions | Test Tier |
| --- | --- | --- | --- |
| **`TAT01`** | **Cross-engine virtual-click classification** | Feed `classifyActivationSource()` all 7 verified payloads (`Blink kFromAccessibility click buttons:1`, `Android Blink pointerdown 1×1 pressure:0`, `TalkBack clickWithTouchEvents touch`, `Keyboard pointerType:"" pointerId:-1`, `Gecko mozInputSource:0`, `Desktop 0×0 pointer`, `Real mouse click`). Assert exact `source` and `isVirtualOrAT` outputs with zero false positives on TalkBack touch fallback or real mouse clicks. | **Tier 1 (Unit)** |
| **`TAT02`** | **Orphan AT/keyboard `click` activation & physical tap deduplication** | Dispatch **(a)** orphan `click(pointerType: "", detail: 0)` with zero preceding `pointerdown` → assert `onActivate` fires once; **(b)** full Blink AT sequence (`pointerdown` → `pointerup` → `click(buttons: 1)`) → assert `onActivate` fires **once**; **(c)** real touch tap (`pointerdown` → `pointerup` → `click`) → assert `onActivate` fires **once**. | **Tier 1 (Unit)** + **Tier 2 (Playwright)** |
| **`TAT03`** | **Post-drag suppression AT safety** | Drag `> slopPx` with mouse and release: **(a)** same-tick physical `click(detail: 1, buttons: 0)` is `defaultPrevented`; **(b)** same-tick AT `click(pointerType: "", detail: 0)` is **NOT** suppressed; **(c)** after `setTimeout(0)` off-target release, next physical `click` is **NOT** suppressed. | **Tier 1 (Unit)** + **Tier 2 (Playwright)** |
| **`TAT04`** | **iOS VoiceOver `touchstart.preventDefault()` ancestor regression check** | Place a `<button>` inside a gesture container on real iOS Safari; enable VoiceOver, focus button, double-tap. Assert `click` fires reliably and no ancestor holds a non-passive `touchstart` listener calling `preventDefault()`. | **Tier 4 (Real iOS VoiceOver)** |
| **`TAT05`** | **Adjustable slider RTL & native `<input type="range">` bidirectional sync** | Mount `AdjustableControlAdapter` in `dir="rtl"` horizontal mode paired with `<input type="range">`: **(a)** `keydown("ArrowLeft")` increments by `+step` and updates `aria-valuenow`, `aria-valuetext`, and `rangeInput.value`; **(b)** programmatic `input` event on `<input type="range">` updates custom gesture state; **(c)** `setValueFromGesture()` clamps/snaps and syncs both DOM attributes and range value. | **Tier 1 (Unit)** + **Tier 4 (VoiceOver/TalkBack)** |
| **`TAT06`** | **Native scrollability under VoiceOver 3-finger swipe & TalkBack scroll** | Inspect container computed `overflow` and AX scroll attributes; on real iOS VoiceOver (3-finger swipe) and Android TalkBack (2-finger drag + scroll action), assert scroll offset advances and off-screen items become focusable without bonking at boundary. | **Tier 2 (Playwright)** + **Tier 4 (iOS/Android AT)** |
| **`TAT07`** | **Escape / Back dismissal parity (`DismissBridge`)** | Open custom sheet/drawer: **(a)** trigger `CloseWatcher` `close` (simulating TalkBack L-gesture `GLOBAL_ACTION_BACK` on Chrome 126+/Firefox 149+/Safari 27.3+) → assert sheet closes cleanly without navigating history; **(b)** without `CloseWatcher`, dispatch trusted `keydown("Escape")` (simulating VoiceOver 2-finger Z-scrub) → assert sheet closes and `PoliteAnnouncer` speaks dismissal message. | **Tier 1 (Unit)** + **Tier 4 (iOS VO + Android TB)** |
| **`TAT08`** | **Dual-slot `PoliteAnnouncer` repeated outcome speech** | Call `announcer.announce("Zoom 100%")` twice consecutively (fallback live-region mode). Assert slot `0` receives text and slot `1` clears on call 1, and slot `1` receives text while slot `0` clears on call 2, guaranteeing AT re-announcement of identical strings. | **Tier 1 (Unit)** + **Tier 4 (VO/TB/NVDA)** |
| **`TAT09`** | **Voice Control `"Show Numbers"` & Switch Control Item Mode discoverability** | Audit Playwright accessibility tree snapshot: assert every gesture-triggered action (archive, reorder, zoom, dismiss) has a corresponding interactive AX node (`button`/`slider`/`link`) with non-empty accessible name matching visible text (SC 2.5.3). Verify badges appear on real iOS Voice Control `"Show Numbers"` and Windows Voice Access. | **Tier 2 (Playwright AX Tree)** + **Tier 4 (Voice/Switch)** |
| **`TAT10`** | **Android triple-tap Magnification & iOS Zoom coexistence** | Enable Android Magnification (triple-tap shortcut) and perform single taps and drag gestures on interactive controls: assert zero broken tap timeouts (`>= 500 ms`), zero conflicts with 1-finger triple-tap shortcuts, and full usability of single-tap action alternatives under `4x` viewport zoom on both Android and iOS. | **Tier 4 (Android Mag + iOS Zoom)** |

---

**Navigation:** [← Ch. 32: Touch-to-Desktop Mouse Translation & Hybrid Input](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md) | [Master Index](../README.md) | [Ch. 34: Browser Text Selection, Caret & Touch-Handle Arbitration →](../part_3_web_standards_and_css/34_text_selection_caret_and_touch_handle_arbitration.md)
