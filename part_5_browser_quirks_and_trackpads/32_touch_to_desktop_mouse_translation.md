<!-- Part 5 · Browser Quirks, WebKit GestureEvent & Trackpads | Chapter 32 | Internal Section Prefix: §33 -->
> **Part 5 · Browser Quirks, WebKit GestureEvent & Trackpads · Chapter 32** *(Internal section prefix: `§33`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 33: Touch-to-Desktop Mouse Translation — Compatibility Synthesis, Hybrid Input, Ergonomic Mapping & Adaptive Gesture Libraries

> **Chapter Cross-References & Scope Boundary:**
> This chapter (Book Chapter 32, internal prefix `§33`) bridges the **direct-touch** and **desktop mouse** worlds along two axes: **(A) OS- and browser-level touch → mouse compatibility synthesis and hybrid 2-in-1 modality switching**, and **(B) idiomatic ergonomic translation of touch gesture vocabularies into high-precision desktop mouse, scroll-wheel, chorded-button, modifier-key, hover, and cursor interactions** for gesture library authors.
>
> To avoid duplicating material already verified elsewhere in this knowledge base:
> - **Windows `WM_POINTER*` structs, `MI_WP_SIGNATURE = 0xFF515700`, USB HID Page `0x0D`, and X11 `XI_Touch*` wire constants** are detailed in [**Ch. 09 (`§17`)**](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md); `§33.1` focuses specifically on OS-level **touch → mouse promotion semantics**, cursor hiding/restoration, `EnableMouseInPointer`, XWayland bridging, and hybrid mode transitions.
> - **W3C Pointer Events L1–L4 normative compatibility mouse sequences and the `PREVENT MOUSE EVENT` algorithm** are codified in [**Ch. 10 (`§4`)**](../part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md); `§33.2` traces the **live C++ dispatch paths** in Blink, WebKit, and Gecko, `InputDeviceCapabilities.firesTouchEvents`, and production ghost-click vs. post-drag click suppression.
> - **WebKit iOS `ContentChangeObserver` (`32 ms` / `400 ms` / `300 ms`)** is audited in [**Ch. 13 (`§11`)**](../part_4_browser_engine_internals/13_webkit_safari_source_internals.md); `§33.2.2` summarizes only its interaction with `handleSyntheticClick` / `completeSyntheticClick`.
> - **Trackpad `wheel+ctrlKey` pinch formulas, `WheelEvent.momentum`, scroll latching, and OS `contextmenu` down-vs-up timing** are covered in [**Ch. 19 (`§26`)**](./19_trackpad_events_across_browsers.md) and [**Ch. 31 (`§32`)**](./31_trackpad_web_api_mechanics_latching_and_lifecycle.md); `§33.4` builds on them for desktop mouse buttons `0`–`4`, `Shift + Wheel` horizontalization, post-drag clicks, and `1000–8000 Hz` gaming mice.
> - **Velocity estimation math (`LSQ2`, `1€` filter)** and **WCAG 2.2 SC 2.5.1–2.5.8 foundations** are covered in [**Ch. 02 (`§8`)**](../part_1_foundations/02_math_algorithms_signal_processing.md) and [**Ch. 03 (`§7`)**](../part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md).

---

### Source Provenance & Pinned Commits (Verified December 16, 2026)

| Repository | Pinned Commit SHA | Primary Files Verified |
| --- | --- | --- |
| `chromium/chromium` | `2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df` | `third_party/blink/renderer/core/input/{pointer_event_manager.cc,gesture_manager.cc,event_handler.cc,mouse_event_manager.cc,input_device_capabilities.cc}`, `third_party/blink/renderer/core/dom/node.cc`, `third_party/blink/common/input/web_mouse_wheel_event.cc`, `components/input/{mouse_wheel_event_queue.cc,web_input_event_builders_mac.mm}`, `content/browser/renderer_host/render_widget_host_impl.cc`, `content/browser/web_contents/web_contents_impl.cc`, `chrome/browser/ui/views/frame/browser_view.cc`, `ui/events/win/events_win_utils.cc`, `ui/events/blink/{web_input_event.cc,web_input_event_builders_win.cc,blink_event_util.cc}`, `ui/views/{view.cc,win/hwnd_message_handler.cc}`, `ui/ozone/platform/wayland/host/wayland_touch.cc`, `ash/wm/tablet_mode/tablet_mode_controller.cc` |
| `WebKit/WebKit` | `c5405966b666a1eca8158c5b64eb09ca1b981b8f` | `Source/WebCore/page/{PointerCaptureController.cpp,EventHandler.h,EventHandler.cpp}`, `Source/WebCore/dom/Element.cpp`, `Source/WebCore/platform/mac/PlatformEventFactoryMac.mm`, `Source/WebKit/WebProcess/WebPage/ios/WebPageIOS.mm`, `Source/WebKit/WebProcess/WebPage/Cocoa/WebPageCocoa.mm` |
| `mozilla-firefox/firefox` | `d5a9ac171453565d163a22c112adadaaf794d8ec` | `dom/events/{PointerEventHandler.cpp,EventStateManager.h,EventStateManager.cpp,WheelHandlingHelper.cpp}`, `toolkit/actors/AutoScrollChild.sys.mjs`, `modules/libpref/init/{all.js,StaticPrefList.yaml}`, `widget/BasicEvents.h`, `widget/windows/{nsWindow.cpp,WinPointerEvents.cpp}`, `widget/gtk/nsWindow.cpp`, `widget/cocoa/nsCocoaWindow.mm` |
| `maplibre/maplibre-gl-js` | `ea43bac65df09c44fc3c7ba30ce0e86f630b9f3b` | `src/ui/handler/{mouse.ts,drag_handler.ts,shim/drag_rotate.ts}`, `src/ui/{handler_manager.ts,handler_inertia.ts}` |
| `mrdoob/three.js` | `7332f52c48fc0748187a71fae1f9bd08adab4403` | `examples/jsm/controls/OrbitControls.js` |
| `davidjerleke/embla-carousel` | `edf55d173d392967dd0783d07b40ea038f7bec89` | `packages/embla-carousel/src/components/DragHandler.ts` |
| `adobe/react-spectrum` | `6a96100def273fd2fc3ec3b935a7cf382c92e275` | `packages/react-aria/src/interactions/{useHover.ts,usePress.ts,useLongPress.ts}`, `packages/react-aria/src/utils/isVirtualEvent.ts` |
| `codemirror/view` | `fbff59ba004d80d8c914f64c42586387b08706ac` | `src/input.ts` |
| `hammerjs/hammer.js` | `41c21dfc8457f41417df4413fa58bc20ff142001` | `src/input/touchmouse.js` |
| `flutter/flutter` | `79642b329bf6cc9418ff8397f68fb75733d366f5` | `packages/flutter/lib/src/gestures/constants.dart` |
| `androidx/androidx` | `0f0742bc4db71f81e57bca09a70d5a61d5b846dc` | `compose/foundation/foundation/src/commonMain/kotlin/androidx/compose/foundation/gestures/DragGestureDetector.kt` |
| `qt/qtbase` | `f7c4ce6b6c2e4684a34d1bdceeeba9892364dc13` | `src/gui/kernel/{qplatformtheme.cpp,qplatformintegration.cpp}` |
| `GNOME/gtk` | `09b18c3fcb40f9ded12f38c74918416381866a23` | `gtk/gtksettings.c` |
| `w3c/pointerevents` | `7affe62fa4332543f8b13c56292104e4e9dfa517` | `index.html` (PE L3 REC / L4 WD compatibility mouse mapping & `click`/`auxclick` as `PointerEvent`) |
| `mdn/browser-compat-data` | `e80a913af8b5a3b1ad126ec5ea1bc325d6d2dd30` | `api/{InputDeviceCapabilities,UIEvent,Element,MouseEvent}.json` |

---

## Table of Contents

- [33.1 OS-Level Touch → Mouse Promotion & Hybrid Device Switching](#331-os-level-touch--mouse-promotion--hybrid-device-switching)
- [33.2 Browser-Level Touch → Compatibility Mouse Synthesis (Live Engine Source & Ghost-Click Defenses)](#332-browser-level-touch--compatibility-mouse-synthesis-live-engine-source--ghost-click-defenses)
- [33.3 Complete 18-Gesture Touch → Desktop Mouse (+ Wheel / Modifier / Keyboard) Translation Matrix](#333-complete-18-gesture-touch--desktop-mouse--wheel--modifier--keyboard-translation-matrix)
- [33.4 Mouse-Specific Kinematics, Thresholds & Browser Quirks When Porting Touch Gestures](#334-mouse-specific-kinematics-thresholds--browser-quirks-when-porting-touch-gestures)
- [33.5 Standalone TypeScript Reference: `PointerType`-Adaptive Gesture & Mouse-Fallback Adapter](#335-standalone-typescript-reference-pointertype-adaptive-gesture--mouse-fallback-adapter)
- [33.6 Workaround Matrix & Cross-Device Verification Tests](#336-workaround-matrix--cross-device-verification-tests)

---

## 33.1 OS-Level Touch → Mouse Promotion & Hybrid Device Switching

Before a single DOM `PointerEvent` or `MouseEvent` ever reaches JavaScript, the host operating system's windowing server must solve a fundamental backwards-compatibility problem: **how does a finger on a touchscreen operate legacy desktop applications that only understand mouse cursors, left/right clicks, and hover?** Conversely, on touch-first OSes (iPadOS, Android Desktop / DeX, ChromeOS tablet mode), the OS must solve the mirror-image problem: **how does a Bluetooth mouse or trackpad operate touch-first apps without breaking hover, right-click, or multi-finger gestures?**

```mermaid
flowchart TB
    subgraph OS["OS Window Server Layer"]
        WIN["Windows Win32 / DWM<br/>WM_POINTER* → DefWindowProc promotes primary contact<br/>to WM_MOUSE* tagged MI_WP_SIGNATURE (0xFF515780)"]
        X11["Linux X11 (XI 2.2)<br/>XIDirectTouch primary touch → emulated XI_ButtonPress(1)<br/>flagged XIPointerEmulated if window lacks Touch mask"]
        WL["Linux Wayland<br/>Strict separation: wl_touch vs wl_pointer<br/>Compositor hides cursor; NO auto wl_pointer emulation"]
        XWL["XWayland Bridge<br/>Receives wl_touch → synthesizes XI 2.2 touch<br/>& XIPointerEmulated core mouse for legacy X11 clients"]
        IPAD["iPadOS / macOS<br/>UIPointerInteraction magnetic hover + AssistiveTouch;<br/>WebKit MouseEventInputSource::Touch"]
        AND["Android 15–16 Desktop / DeX & ChromeOS<br/>SOURCE_MOUSE hover/right-click/wheel; Ash TabletModeController"]
    end

    WL -->|"Legacy X11 apps"| XWL
    WIN -->|"Browser filters MI_WP_SIGNATURE<br/>or consumes WM_POINTER"| BR["Browser Input Pipeline<br/>(Blink / WebKit / Gecko)"]
    X11 -->|"XI_Touch* mask disables<br/>X11 emulation"| BR
    WL -->|"Native Wayland client<br/>(Ozone / GTK4)"| BR
    IPAD --> BR
    AND --> BR
    BR -->|"Per-event pointerType +<br/>W3C PE L3 compat mouse"| DOM["Web App / Adaptive Gesture Library"]
```

### 33.1.1 Windows: `WM_POINTER*` Mouse Promotion, Cursor Auto-Hide & `EnableMouseInPointer`

As documented in **Ch. 09 (`§17.2`)**, Windows 8+ unifies touch, pen, touchpad, and optionally mouse under `WM_POINTER*` messages. Crucially, Windows implements **automatic touch-to-mouse promotion inside `DefWindowProc`**:

1. **Promotion trigger**: When a Win32 application does **not** mark `WM_POINTERDOWN` / `WM_POINTERUPDATE` / `WM_POINTERUP` as handled (i.e., passes them to `DefWindowProc`), Windows promotes the **primary** touch contact (`POINTER_FLAG_PRIMARY`) into legacy `WM_MOUSEMOVE`, `WM_LBUTTONDOWN`, and `WM_LBUTTONUP` messages so non-touch-aware applications continue to function.
2. **Origin fingerprinting (`MI_WP_SIGNATURE`)**: Every mouse message promoted from touch or pen carries an extra-info signature returned by `GetMessageExtraInfo()`:
   - Chromium verifies this explicitly in [`ui/events/win/events_win_utils.cc:31-38, 475-480`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/ui/events/win/events_win_utils.cc#L31-L38) (`2c3dcb4c43`):
     ```cpp
     #define MOUSEEVENTF_FROMTOUCHPEN 0xFF515700
     #define MOUSEEVENTF_FROMTOUCH (MOUSEEVENTF_FROMTOUCHPEN | 0x80)
     #define SIGNATURE_MASK 0xFFFFFF00

     bool IsMouseEventFromTouch(UINT message) {
       return IsMouseMessage(message) &&
              (GetMessageExtraInfo() & MOUSEEVENTF_FROMTOUCH) ==
                  MOUSEEVENTF_FROMTOUCH;
     }
     ```
   - Bits `31..8` equal `0xFF515700` (`MI_WP_SIGNATURE`); bit `7` (`0x80`) distinguishes **touch** (`1` → `0xFF515780`) from **pen/stylus** (`0` → `0xFF515700`), while bits `6..0` carry the `cursorId`.
   - Note how Chromium's `HWNDMessageHandler` ([`ui/views/win/hwnd_message_handler.cc:2604-2641, 3594-3606`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/ui/views/win/hwnd_message_handler.cc#L2604-L2641)) consumes `WM_POINTER*` for `PT_PEN` and `PT_TOUCH` directly in the client area (preventing OS mouse promotion there), **except** when `WM_NCHITTEST` hits `HTCAPTION` or `HTSYSMENU` (window titlebars), where Chromium lets `IsMouseEventFromTouch(message)` fall through to `DefWindowProc` so Windows' native titlebar touch drag/snap continues working.
   - By contrast, Gecko's [`widget/windows/WinPointerEvents.cpp:57-75`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/widget/windows/WinPointerEvents.cpp#L57-L75) (`d5a9ac1714`) handles `WM_POINTER*` *only* for `PT_PEN` (`return (pointerType == PT_PEN)`), relying on `WM_TOUCH` for finger input and caching pen info when mouse-message dispatch mode is active.
3. **Press-and-hold right-click synthesis**: When a finger holds stationary in a window that lets `DefWindowProc` promote touch input (or in native Win32 controls), Windows displays the expanding touch press-and-hold square/ring visual feedback and, on release, synthesizes `WM_RBUTTONDOWN` → `WM_RBUTTONUP` → `WM_CONTEXTMENU` (all tagged with `MI_WP_SIGNATURE | 0x80`). In browsers, Chromium intercepts `WM_POINTER*` in client content and instead runs Blink's own gesture detector (`GestureManager::HandleGestureLongTap` → `SendContextMenuEventForGesture`, `gesture_manager.cc:650-680`), which dispatches DOM `contextmenu` directly with `kIsCompatibilityEventForTouch` rather than relying on OS `WM_RBUTTONDOWN` synthesis.
4. **Cursor auto-hide & restore**: On Windows 8/10/11, the DWM cursor manager automatically hides the hardware mouse cursor sprite the instant a `PT_TOUCH` contact lands (replacing it with translucent contact visualizations) and restores the cursor sprite on the first real physical `WM_MOUSEMOVE` (without `MI_WP_SIGNATURE`). Crucially, Blink mirrors cursor visibility into `Page::IsCursorVisible()`: in [`third_party/blink/renderer/core/input/mouse_event_manager.cc:443-446`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/third_party/blink/renderer/core/input/mouse_event_manager.cc#L443-L446), `RecomputeMouseHoverStateIfNeeded()` aborts synthetic hover recalculation whenever `!frame_->GetPage()->IsCursorVisible()` — preventing invisible ghost cursors from re-triggering `:hover` states during touch scrolling.
5. **`EnableMouseInPointer(TRUE)`** ([Microsoft Learn `winuser.h`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-enablemouseinpointer)):
   - Opts physical mouse input into the `WM_POINTER*` stream (`PT_MOUSE`), unifying mouse, touch, and pen into one Win32 message queue.
   - **Process-lifetime lock**: Microsoft's specification explicitly mandates that `EnableMouseInPointer` **can only be called once per process lifetime**. UWP / Windows Store apps and legacy `mshtml.dll` hosts default to `TRUE`; classic Win32 desktop processes (including Chrome, Edge, and Firefox) default to `FALSE`. Once set, subsequent calls with a different boolean fail (`return FALSE`), which is why Chromium and Firefox keep `EnableMouseInPointer` **disabled** and process mice through `WM_MOUSE*` (avoiding regressions in mouse-hook utilities, high-polling-rate gaming mice, and legacy `WM_MOUSEWHEEL` / `WM_XBUTTON*` routing).

### 33.1.2 Linux: X11 / XInput 2.2 Pointer Emulation vs. Wayland Strict Separation & XWayland

Linux exhibits a sharp architectural split between X11 and Wayland:

- **X11 / XInput 2.2 (`XIDirectTouch`)** (cross-ref **Ch. 09 `§17.4`**):
  - For direct-touch screens (`XIDirectTouch`), the X server automatically emulates core and XI2 pointer events (`MotionNotify`, `ButtonPress`, `ButtonRelease` / `XI_ButtonPress`, `XI_Motion`, `XI_ButtonRelease`) for the **first active touch sequence** (the touch that started when zero other touches were active on that device).
  - **Conditions & suppression**: Emulated events are generated **only** if no client has selected `XI_TouchBegin`/`XI_TouchUpdate`/`XI_TouchEnd` on that window or via an active touch grab. A browser that selects XI 2.2 touch events receives native multi-touch and suppresses X11 pointer emulation on its windows.
  - **Flagging & hardcoded button**: Emulated XI2 events carry the **`XIPointerEmulated`** flag in `XIDeviceEvent.flags` and hardcode logical **button `1`** (left button; button state `0x0` on press, `0x100` on motion/release) — the X server performs **no** long-press-to-right-click synthesis (that is left to toolkits/browsers).
  - **Passive grab & bi-manual quirk**: As XInput 2.2 author Peter Hutterer documented, if finger #1 lands (emulating pointer), finger #2 lands, finger #1 lifts, and finger #1 lands *again* while finger #2 is still down, the server **does not resume pointer emulation** for the new touch because another touch sequence is already active — preventing accidental left-clicks during multi-finger gestures.
- **Wayland (`wl_touch` vs. `wl_pointer`)**:
  - Wayland enforces **strict protocol separation** between `wl_pointer` (mice/trackpads) and `wl_touch` (touchscreens) under a `wl_seat`.
  - When a finger touches the screen, the Wayland compositor (Mutter, KWin, wlroots, Sway, Weston) delivers `wl_touch.down` / `motion` / `up` / `frame` / `cancel` (as consumed directly by Chromium's [`ui/ozone/platform/wayland/host/wayland_touch.cc:31-87`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/ui/ozone/platform/wayland/host/wayland_touch.cc#L31-L87)) and **hides the compositor pointer cursor** until physical `wl_pointer` motion resumes.
  - **Zero automatic `wl_pointer` emulation**: Native Wayland compositors do **not** synthesize `wl_pointer.button` / `wl_pointer.motion` for native Wayland clients that fail to bind `wl_touch`. Every modern toolkit (GTK 3/4, Qt 5/6, Chromium Ozone/Wayland, Firefox GTK/Wayland) must handle `wl_touch` natively and run its own touch → mouse compatibility synthesis inside the client/browser.
  - **The XWayland bridge**: Legacy X11 clients running under a Wayland session cannot speak `wl_touch`. Instead, the XWayland rootless X server binds `wl_touch` from the Wayland compositor, translates incoming `wl_touch.down/motion/up` into XI 2.2 `XI_TouchBegin/Update/End` events inside its internal X server, and relies on Xorg's standard XI 2.2 pointer-emulation engine (`XIPointerEmulated`, button `1`) to drive touch-unaware X11 applications (including older Electron/CEF apps still running via `--ozone-platform=x11`).

### 33.1.3 iPadOS, macOS, ChromeOS & Android Desktop (DeX / Android 15–16)

1. **iPadOS (`UIPointerInteraction` & AssistiveTouch)** ([Apple Developer Docs](https://developer.apple.com/documentation/uikit/pointer-interactions), [Apple Support #111775](https://support.apple.com/en-us/111775)):
   - Since iPadOS 13.4, connecting a Bluetooth/USB mouse or Magic Keyboard trackpad renders a translucent circular cursor that **morphs magnetically** into controls opting into `UIPointerInteraction` (`highlight`, `lift`, `hover` effects) and auto-hides after brief inactivity or upon touchscreen contact.
   - In Safari on iPadOS, mouse/trackpad clicks dispatch genuine `PointerEvent` with `pointerType: "mouse"` and real hover (`pointerenter`/`pointermove` with `buttons: 0`), whereas finger taps dispatch `pointerType: "touch"` followed by WebKit's synthetic click pipeline.
   - **AssistiveTouch & Dwell Control** (iOS and iPadOS): Users who connect assistive pointing devices via *Settings → Accessibility → Touch → AssistiveTouch* can remap physical mouse buttons to synthetic multi-finger gestures (e.g., pinch, 3-finger swipe) and enable **Dwell Control** (auto-clicking after holding the pointer stationary). Web apps must never require sustained mouse-button holds or chorded clicks without single-click alternatives (WCAG 2.2 SC 2.5.1 & 2.5.7).
2. **macOS (AppKit + Touch-Capable WebKit Paths)**:
   - Historically mouse/trackpad-only, WebKit HEAD (`c5405966b6`) already includes `HAVE(APPKIT_GESTURES_SUPPORT)` and `MouseEventInputSource::Touch` branches in [`Source/WebCore/page/PointerCaptureController.cpp:404-525`](https://github.com/WebKit/WebKit/blob/c5405966b666a1eca8158c5b64eb09ca1b981b8f/Source/WebCore/page/PointerCaptureController.cpp#L404-L525) and [`Source/WebCore/dom/Element.cpp:526-544`](https://github.com/WebKit/WebKit/blob/c5405966b666a1eca8158c5b64eb09ca1b981b8f/Source/WebCore/dom/Element.cpp#L526-L544), tracking pressed pointers separately so compatibility mouse events synthesized for touch presses do not re-derive duplicate `PointerEvent` instances.
3. **ChromeOS Convertible Tablet ↔ Clamshell Switching**:
   - In Chromium Ash ([`ash/wm/tablet_mode/tablet_mode_controller.cc:208-261`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/ash/wm/tablet_mode/tablet_mode_controller.cc#L208-L261)), `TabletModeController` monitors hinge-angle sensors **and** `observe_pointer_device_events`. Folding a 360° Chromebook back enters tablet mode (`block_internal_input_device = true`, full-screen touch shelf), **but attaching an external USB/Bluetooth mouse automatically exits tablet mode back to clamshell desktop mode** (unless locked via `--force-tablet-mode=touch_view` or user toggle).
   - Inside Chrome on ChromeOS, the display's touchscreen remains active in clamshell mode while the mouse/trackpad is active — meaning a single browser tab routinely receives interleaved `pointerType: "touch"`, `"mouse"`, and `"pen"` (USI stylus) events within seconds, and dynamic CSS Media Queries (`(pointer: coarse)` / `(hover: hover)`) can flip mid-session as peripherals attach or detach!
4. **Android Desktop (Samsung DeX & Android 15–16 Desktop Windowing)**:
   - Android reports connected mice via `InputDevice.SOURCE_MOUSE` (`SOURCE_CLASS_POINTER`), routing cursor hover through `View.onGenericMotionEvent` (`ACTION_HOVER_ENTER` / `ACTION_HOVER_MOVE` / `ACTION_HOVER_EXIT`), scroll wheel through `ACTION_SCROLL`, and secondary/tertiary buttons via `MotionEvent.getActionButton()` / `getButtonState()` ([Android Developer Docs: Mouse input](https://developer.android.com/games/playgames/input-mouse)).
   - **Android 15 QPR1 (Dec 2024)** introduced freeform tablet **Desktop Windowing**; **Android 16 QPR1–QPR2 (2025–2026)** expanded DeX-style external-monitor desktop mode with taskbar, freeform windows, and a **Universal Cursor** toggle allowing seamless pointer crossing between a phone's touchscreen and an external monitor.
   - **Input translation mode trap**: On ChromeOS/Android desktop containers and *Google Play Games on PC*, legacy touch-only Android apps run in an **input translation mode** that turns left-clicks into virtual single-finger taps (no hover, no right-click). Modern web browsers on Android (Chrome, Firefox, Samsung Internet, Edge) bypass translation mode and forward real `SOURCE_MOUSE` events as DOM `pointerType: "mouse"`, `contextmenu`, and `wheel` — **except** when certain Android Accessibility services are enabled (a recurring DeX/Android quirk where accessibility hooks suppress `ACTION_HOVER_MOVE` dispatch in third-party browsers).

### 33.1.4 Hybrid 2-in-1 Devices & WCAG 2.2 SC 2.5.6 (Concurrent Input Mechanisms)

**WCAG 2.2 Success Criterion 2.5.6 — Concurrent Input Mechanisms (Level AAA)** ([W3C Understanding SC 2.5.6](https://www.w3.org/WAI/WCAG22/Understanding/concurrent-input-mechanisms.html)):
> *"Web content does not restrict use of input modalities available on a platform except where the restriction is essential, required to ensure the security of the content, or required to respect user settings."*

Millions of users operate **hybrid 2-in-1 devices** (Windows Surface / ThinkPad Yoga, convertible Chromebooks, iPads with Magic Keyboard + Apple Pencil, Android tablets in DeX/Desktop Windowing, touch-monitor desktops) and switch fluidly between finger, mouse, trackpad, stylus, and keyboard **mid-session — even mid-task**.

**Fatal anti-patterns that violate SC 2.5.6 and break hybrid devices:**

| Anti-Pattern | Why It Fails on Hybrid 2-in-1 Devices | Correct Pattern |
| --- | --- | --- |
| `const isTouch = 'ontouchstart' in window \|\| navigator.maxTouchPoints > 0;` | Permanently evaluates `true` on every Windows touchscreen laptop, Surface, Chromebook, and iPad+mouse — hiding hover menus, disabling mouse drag, or applying bloated `18 px` touch slop to a `1600 DPI` mouse! | **Never** store a sticky global `isTouchDevice` boolean. Branch **per-event** on `ev.pointerType` (`"mouse"` \| `"pen"` \| `"touch"`). |
| Binding `touchstart` **OR** `mousedown` (mutually exclusive `if (isTouch) ... else ...`) | Completely locks out either the mouse or the touchscreen on 2-in-1s; also breaks when a user connects a Bluetooth mouse to an iPad after page load. | Bind unified **Pointer Events** (`pointerdown`/`pointermove`/`pointerup`/`pointercancel`) + `wheel` + keyboard shortcuts simultaneously. |
| Global `@media (hover: none)` disabling tooltips/hover styles | On some Android/ChromeOS hybrid configurations, primary pointer is `coarse`/`hover: none` even when a mouse is connected (`any-hover: hover` is `true`!). | Use `@media (any-hover: hover)` when gating hover-enhanced affordances, and gate per-event JS hover on `ev.pointerType === 'mouse'` (or `'pen'`). |
| Long flat mouse-mute windows after touch (e.g., CodeMirror `2000 ms`) | Touching the screen to scroll, then immediately clicking with a mouse `800 ms` later silently drops the click. | Use Pointer Events (`pointerType`), where touch and mouse have distinct `pointerId`s and require **zero** cross-modality mute window! |

---

## 33.2 Browser-Level Touch → Compatibility Mouse Synthesis (Live Engine Source & Ghost-Click Defenses)

When a user taps a touchscreen in a web browser, the engine must satisfy **three overlapping DOM event models** without double-activating legacy listeners: **Pointer Events**, **Touch Events**, and **Compatibility Mouse Events** (`mousemove` → `mousedown` → `mouseup`) plus high-level activation events (`click`, `auxclick`, `contextmenu`).

```mermaid
sequenceDiagram
    participant Finger as Touchscreen Contact
    participant PE as Pointer Events (Primary)
    participant TE as Touch Events
    participant Flag as PREVENT MOUSE EVENT<br/>(per pointerType)
    participant Mouse as Compat Mouse Events
    participant Click as click (PointerEvent in PE L3)

    Finger->>PE: pointerover → pointerenter → pointerdown
    Note over PE,Flag: If JS calls pointerdown.preventDefault():<br/>Flag = TRUE (suppresses mousedown/move/up)
    PE->>TE: touchstart (if Touch Events enabled)
    Note over TE,Flag: If JS calls touchstart.preventDefault():<br/>also suppresses tap gesture & compat mouse
    Finger->>PE: pointerup → pointerout → pointerleave
    PE->>TE: touchend
    Note over Finger,Mouse: Tap gesture recognized (after touchend!)
    alt Flag == FALSE (not canceled)
        Mouse->>Mouse: mouseover → mouseenter → mousemove → mousedown → mouseup
    else Flag == TRUE (pointerdown canceled)
        Note over Mouse: mousemove / mousedown / mouseup SUPPRESSED<br/>(Blink: suppress_mouse_events_from_gestures_ = true)
    end
    Click->>Click: click ALWAYS FIRES (PE L3 §11.1)<br/>even when pointerdown was defaultPrevented!
```

### 33.2.1 Chromium / Blink (`chromium/chromium@2c3dcb4c43`)

Blink splits touch compatibility synthesis across two cooperating classes:

1. **`PointerEventManager`** ([`third_party/blink/renderer/core/input/pointer_event_manager.cc`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/third_party/blink/renderer/core/input/pointer_event_manager.cc)):
   - Maintains a per-`pointerType` boolean array `prevent_mouse_event_for_pointer_type_` (`lines 130-132`, reset on `Clear()` and cleared on `pointerup`/`pointercancel` or unpressed `pointermove` at `lines 303-306`, `1330-1333`, `1427-1430`).
   - **Touch path**: When a primary touch `pointerdown` is canceled (`result != kNotHandled`), `PointerEventManager` records `web_pointer_event.unique_touch_event_id` via `AppendTouchIdForCanceledPointerDown` ([`lines 695-699`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/third_party/blink/renderer/core/input/pointer_event_manager.cc#L695-L699)) — bridging the asynchronous gap between raw `touchstart`/`pointerdown` and the browser-side `GestureTapDown`/`GestureTap` synthesized later.
   - **Mouse/Pen path (`SendMousePointerEvent`, [`lines 1286-1490`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/third_party/blink/renderer/core/input/pointer_event_manager.cc#L1286-L1490))**:
     - Dispatches the `PointerEvent` (`line 1374`). If `pointerdown` is primary and handled/prevented (`lines 1376-1381`), sets `prevent_mouse_event_for_pointer_type_[pointer_type] = true`.
     - Computes `send_compat_mouse = isPrimary && !prevent_mouse_event_for_pointer_type_[...]` (`lines 1383-1386`), suppressing `mousedown`/`mousemove`/`mouseup`.
     - **Critical PE L3 proof (`lines 1387-1389, 1455-1469`)**: `consider_click_dispatch` is computed **independently** of `send_compat_mouse` (`!skip_click_dispatch && isPrimary && event_type == kPointerUp`). Thus, calling `pointerdown.preventDefault()` suppresses `mousedown`/`mouseup` but **still invokes `MouseEventManager::DispatchMouseClickIfNeeded`**, dispatching `click` / `auxclick`!
2. **`GestureManager::HandleGestureTap`** ([`third_party/blink/renderer/core/input/gesture_manager.cc:199-464`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/third_party/blink/renderer/core/input/gesture_manager.cc#L199-L464)):
   - On `kGestureTapDown` (`lines 202-204`), queries `suppress_mouse_events_from_gestures_ = pointer_event_manager_->PrimaryPointerdownCanceled(gesture_event.unique_touch_event_id)`.
   - On `kGestureTap` (which arrives **after `touchend`**), executes the full tap-to-mouse burst:
     1. If `!suppress_mouse_events_from_gestures_`, synthesizes `kMouseMove` tagged with `WebInputEvent::Modifiers::kIsCompatibilityEventForTouch` (`lines 252-260`) to update `:hover`, then re-runs layout/hit-testing (`lines 279-289`) in case `mousemove` mutated the DOM.
     2. Unconditionally updates `mouse_event_manager_->SetClickCount(gesture_event.TapCount())` (`line 322`, citing `crbug.com/427367148` so canceling `pointerdown` does not break `dblclick` `detail === 2`!).
     3. If `!suppress_mouse_events_from_gestures_`, synthesizes `kMouseDown` (`lines 303-342`), passing `InputDeviceCapabilities::FiresTouchEvents(true)` into `HandleMouseFocus` (`line 333`).
     4. Re-hit-tests (`lines 351-360`), synthesizes `kMouseUp` (`lines 362-378`, suppressed if `suppress_mouse_events_from_gestures_`), and **unconditionally dispatches `click`** (`lines 380-436`) onto the `CommonAncestor` of `tapped_element` and the `mouseup` hit-test node — carrying the original touch's `pointerId` and `primary_pointer_type` (`lines 388-390`) so `click instanceof PointerEvent` reports `pointerType === "touch"`!
   - Likewise, `SendContextMenuEventForGesture` (`lines 650-680`) fires a compatibility `kMouseMove` first (unless suppressed, `crbug.com/485290`), then dispatches `contextmenu` using `kMouseUp` or `kMouseDown` depending on `GetShowContextMenuOnMouseUp()`.

### 33.2.2 WebKit / Safari (`WebKit/WebKit@c5405966b6`)

WebKit implements compatibility mouse synthesis and suppression across three layers:

1. **`PointerCaptureController`** ([`Source/WebCore/page/PointerCaptureController.cpp:185-220, 675-684`](https://github.com/WebKit/WebKit/blob/c5405966b666a1eca8158c5b64eb09ca1b981b8f/Source/WebCore/page/PointerCaptureController.cpp#L675-L684)):
   - Tracks `capturingData->preventsCompatibilityMouseEvents = event.defaultPrevented()` on `pointerdown` (`line 678`), and for non-iOS touch platforms (GTK/WPE) also maintains `m_preventsCompatibilityMouseEventsForPrimaryTouch` (`lines 680-681`, reset on fresh touch contact in `EventHandler.cpp:5748-5751`).
2. **`Element::dispatchMouseEvent` / `dispatchPointerEventIfNeeded`** ([`Source/WebCore/dom/Element.cpp:506-577`](https://github.com/WebKit/WebKit/blob/c5405966b666a1eca8158c5b64eb09ca1b981b8f/Source/WebCore/dom/Element.cpp#L506-L577)):
   - Defines `isCompatibilityMouseEvent` (`lines 506-512`) as every mouse event **except** `isAnyClick` (`click`, `auxclick`, `dblclick`) and transition events (`mouseover`/`mouseout`/`mouseenter`/`mouseleave`), matching PE L3.
   - Before dispatching any mouse event to the DOM, checks `preventsCompatibilityMouseEventsForIdentifier(platformEvent.pointerId())` (`lines 520, 530, 565`); if set, returns `ShouldIgnoreMouseEvent::Yes` — while still allowing `click`, `auxclick`, and `contextmenu` through.
   - Note the live WebKit `FIXME` at [`Element.cpp:536-544`](https://github.com/WebKit/WebKit/blob/c5405966b666a1eca8158c5b64eb09ca1b981b8f/Source/WebCore/dom/Element.cpp#L536-L544) (`webkit.org/b/314881`), which short-circuits double `PointerEvent` derivation when a synthetic click already dispatched pointer events upstream (with a dedicated exception for macOS touchscreens where `inputSource == MouseEventInputSource::Touch`).
3. **iOS / Cocoa Tap Burst & `ContentChangeObserver`** (brief cross-ref to **Ch. 13 `§11.5`**):
   - After `touchend` on iOS, UIProcess invokes `WebPage::attemptSyntheticClick` ([`WebPageIOS.mm:896-925`](https://github.com/WebKit/WebKit/blob/c5405966b666a1eca8158c5b64eb09ca1b981b8f/Source/WebKit/WebProcess/WebPage/ios/WebPageIOS.mm#L896-L925)), which routes into shared Cocoa code [`WebPage::handleSyntheticClick`](https://github.com/WebKit/WebKit/blob/c5405966b666a1eca8158c5b64eb09ca1b981b8f/Source/WebKit/WebProcess/WebPage/Cocoa/WebPageCocoa.mm#L4222) (`WebPageCocoa.mm:4222`).
   - `handleSyntheticClick` dispatches synthetic `mousemove` inside `ContentChangeObserver` (observing DOM visibility changes, single-shot timers `<= 400 ms`, `left`/`opacity` transitions `<= 300 ms`, and a fixed `32 ms` observation window — see Ch. 13 `§11.5.2`). Only if no actionable content appeared does `WebPage::completeSyntheticClick` ([`WebPageCocoa.mm:4837`](https://github.com/WebKit/WebKit/blob/c5405966b666a1eca8158c5b64eb09ca1b981b8f/Source/WebKit/WebProcess/WebPage/Cocoa/WebPageCocoa.mm#L4837)) fire the `mousedown` → `mouseup` → `click` burst; otherwise the first tap stops at `:hover` (the infamous iOS "double-tap-to-click hover menu" behavior).

### 33.2.3 Gecko / Firefox (`mozilla-firefox/firefox@d5a9ac1714`)

Gecko takes an architecture distinct from Blink's and WebKit's event-skipping model:

- **`PointerEventHandler::PostHandlePointerEventsPreventDefault`** ([`dom/events/PointerEventHandler.cpp:1008-1036`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/events/PointerEventHandler.cpp#L1008-L1036)):
  - When a primary `ePointerDown` has `DefaultPreventedByContent() == true`, Gecko sets `pointerInfo->mPreventMouseEventByContent = true` (`line 1035`), **calls `aMouseOrTouchEvent->PreventDefault(false)`** (`line 1033`), and sets **`aMouseOrTouchEvent->mFlags.mOnlyChromeDispatch = true`** (`line 1034`).
- **`PreHandlePointerEventsPreventDefault`** ([`dom/events/PointerEventHandler.cpp:985-1005`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/events/PointerEventHandler.cpp#L985-L1005)):
  - For every subsequent mouse event up to and including `ePointerUp`, if `mPreventMouseEventByContent` is set, Gecko marks the mouse event `PreventDefault(false)` + `mOnlyChromeDispatch = true`, hiding it from web content while still letting internal chrome/system listeners and `EventStateManager` state tracking run, and clears the flag on `ePointerUp` (`lines 1002-1004`).
- **`EventStateManager.cpp`** ([`lines 4185-4192, 4370-4395`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/events/EventStateManager.cpp#L4185-L4192)):
  - Explicitly checks `!aEvent->DefaultPrevented()` before transferring focus on `mousedown` (matching Blink/WebKit focus suppression when `pointerdown` is canceled!), yet still runs `PostHandleMouseUp` (`line 4375`) to dispatch `click` / `auxclick` (as `PointerEvent` since Firefox 129) because `mOnlyChromeDispatch` does not suppress click synthesis!

### 33.2.4 `InputDeviceCapabilities.firesTouchEvents` — History, Support & Supersession

In 2015, Google proposed the WICG **Input Device Capabilities** API (`UIEvent.sourceCapabilities.firesTouchEvents`) specifically to solve the Touch-Events-era problem: inside a `mousedown` or `click` handler, legacy web code had **no reliable way** to tell whether the event came from a physical mouse or was synthesized from a touchscreen tap.

- **Blink implementation** ([`third_party/blink/renderer/core/input/input_device_capabilities.cc:11-30`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/third_party/blink/renderer/core/input/input_device_capabilities.cc#L11-L30)): A trivial singleton pair returning `InputDeviceCapabilities(true)` for events carrying `kIsCompatibilityEventForTouch` (`gesture_manager.cc:333`, `event_handler.cc:1045-1047`) and `InputDeviceCapabilities(false)` for physical mice.
- **Exact MDN Browser Compat Data support** (`mdn/browser-compat-data@e80a913af8`, `api/InputDeviceCapabilities.json` & `api/UIEvent.json`):

| Feature | Chrome / Edge / Android WebView | Firefox (Desktop & Android) | Safari (macOS & iOS) | Standard Status |
| --- | --- | --- | --- | --- |
| `UIEvent.sourceCapabilities` & `InputDeviceCapabilities.firesTouchEvents` | **47+** | **No (`false`)** | **No (`false`)** | Experimental (WICG; stalled) |
| `PointerEvent.pointerType` (`"mouse"` / `"pen"` / `"touch"`) | **55+** | **59+** | **13+** | W3C REC (PE L2/L3) |
| `click` & `auxclick` dispatched as `PointerEvent` (exposing `.pointerType` directly!) | **92+** | **129+** | **18.2+** | W3C REC (PE L3, Jun 2026) |

**Why `PointerEvent.pointerType` superseded `firesTouchEvents`**:
1. `firesTouchEvents` never shipped in Gecko or WebKit, making it unusable as a sole cross-browser discriminator.
2. `firesTouchEvents` is binary (cannot distinguish `pen` from `touch` or `mouse`, nor distinguish a physical mouse on a touchscreen laptop if misused as a device capability check rather than per-event).
3. With **Safari 18.2** joining **Chrome 92+** and **Firefox 129+** in dispatching `click`, `auxclick`, and `contextmenu` as full `PointerEvent` instances (`mdn/browser-compat-data@e80a913af8`, `api/Element.json`), every major engine natively exposes `ev.pointerType` (`"mouse"`, `"pen"`, `"touch"`, or `""` for keyboard/AT virtual clicks!) directly on `click` without ever touching `sourceCapabilities`!

### 33.2.5 Legacy Ghost-Click Suppression vs. Pointer Events (and the Remaining Mouse-Drag `click` Edge Case)

Before Pointer Events achieved universal support (and in libraries still listening to both `touch*` and `mouse*`), libraries had to invent fragile heuristic filters to stop a single finger tap from firing **both** `touchend` and the delayed synthetic `mousedown`/`click`:

| Library / System | Pinned Source & Line | Suppression Mechanism | Failure Mode on Hybrid 2-in-1 / Modern Browsers |
| --- | --- | --- | --- |
| **Hammer.js v2** (`TouchMouseInput`; see [Appendix A](../appendices/appendix_a_hammerjs_v2_v3_comparison.md)) | [`hammerjs/hammer.js@41c21dfc` `src/input/touchmouse.js:11-12, 36-46, 74-110`](https://github.com/hammerjs/hammer.js/blob/41c21dfc8457f41417df4413fa58bc20ff142001/src/input/touchmouse.js#L11-L110) | Checks `srcEvent.sourceCapabilities.firesTouchEvents` first; otherwise suppresses mouse events within **`2500 ms`** (`DEDUP_TIMEOUT`) AND **`25 px`** Chebyshev box (`dx <= 25 && dy <= 25`, `DEDUP_DISTANCE`) of primary touch start/end. | Clicking the mouse near where you tapped within `2.5 s` on Firefox/Safari drops the real mouse click; conversely, iOS synthetic click shifted by scrolling/viewport zoom `> 25 px` leaks through! |
| **CodeMirror 6** | [`codemirror/view@fbff59ba` `src/input.ts:511-528`](https://github.com/codemirror/view/blob/fbff59ba004d80d8c914f64c42586387b08706ac/src/input.ts#L511-L528) | `observers.touchstart` stamps `lastTouchTime = Date.now()`; `handlers.mousedown` ignores **all** mouse downs while `lastTouchTime > Date.now() - 2000` (**`2000 ms`** global window). | On a Surface/Chromebook 2-in-1, touching the screen and clicking the mouse anywhere in the editor within `2 s` silently drops the mouse click! |
| **React Aria** (`useHover` / `usePress`) | [`adobe/react-spectrum@6a96100d` `useHover.ts:35-62`, `usePress.ts:475-508, 685-744`](https://github.com/adobe/react-spectrum/blob/6a96100def273fd2fc3ec3b935a7cf382c92e275/packages/react-aria/src/interactions/useHover.ts#L35-L62) | `useHover` ignores emulated mouse hovers for **`500 ms`** after `pointerup(touch)` specifically for iOS Safari's duplicate `pointerenter(mouse)` ([WebKit Bug 214609](https://bugs.webkit.org/show_bug.cgi?id=214609)); `usePress` sets a per-element `ignoreEmulatedMouseEvents` flag cleared on `click` plus an **`80 ms`** fallback timer (`> 32 ms` iOS `ContentChangeObserver` window) for long-press clicks, and detects screen-reader/keyboard clicks via `isVirtualClick` (`detail === 0 && !pointerType`, [`isVirtualEvent.ts:26-58`](https://github.com/adobe/react-spectrum/blob/6a96100def273fd2fc3ec3b935a7cf382c92e275/packages/react-aria/src/utils/isVirtualEvent.ts#L26-L58)). | Scoped tightly (per-interaction hover suppression only); still required on iOS Safari because of Bug 214609! |
| **Pure Pointer Events L3** | `w3c/pointerevents@7affe62f` `index.html:1874, 1926-1968` | Listen **only** to `pointer*` (never mix `touch*` + `mouse*` for the same recognizer!). Browser never emits `pointerdown(mouse)` for a touch tap (`Element.cpp:541-561`, `pointer_event_manager.cc:676-745`). | **Eliminates touch ghost-clicks completely**, **EXCEPT** for two remaining edge cases: **(1)** iOS Safari duplicate `pointerenter(mouse)` after touch (WebKit Bug 214609), and **(2)** **post-drag `click` still firing after a desktop mouse drag** (`§33.4.2`)! |

---

## 33.3 Complete 18-Gesture Touch → Desktop Mouse (+ Wheel / Modifier / Keyboard) Translation Matrix

Directly porting touch gestures onto a desktop mouse ("just treat `mousedown`/`mousemove` like `touchstart`/`touchmove`") produces awkward, fatiguing, or outright broken desktop UX. A finger is a low-precision, multi-contact, hover-less direct manipulator (`~40–60 px` contact pad); a desktop mouse is a single-contact, sub-pixel (`1 px`), **hover-capable**, **multi-button** (`0`–`4`) instrument paired with a **scroll wheel** and a **modifier keyboard** (`Shift`, `Ctrl`/`Cmd`, `Alt`, `Space`).

The matrix below maps **all 18 touch gesture archetypes** to their idiomatic desktop equivalents across major pro applications and platform HIGs (Apple macOS HIG, Microsoft Fluent/WinUI, Google Material 3 Large-Screen, Figma, MapLibre GL JS, Photoshop, Blender, Three.js `OrbitControls`, VS Code) alongside WCAG 2.2 compliance paths.

| # | Touch Gesture | Why Literal Mouse Port Fails | Canonical Desktop Mouse Equivalent | Secondary / Pro-App Convention | WCAG 2.2 Alternative (SC 2.5.1 / 2.5.7 / 2.1.1) | Desktop Porting Pitfalls |
| --- | --- | --- | --- | --- | --- | --- |
| **1** | **Tap** | Literally maps to click, *except* touch slop (`10–18 px`) makes fast small-target mouse clicking feel laggy or missed, and touch lacks hover previews. | **Left-Click** (`button: 0`, `click`) with immediate `:hover` cursor/visual affordance before press. | Middle-click (`auxclick`, `button: 1`) opens link in background tab (browsers, VS Code). | `Enter` / `Space` on focused interactive control; single-click activation on up-event (SC 2.5.2). | Don't fire actions on `pointerdown` (violates SC 2.5.2 Pointer Cancellation); keep mouse drag slop `<= 4–5 px` so micro-tremors don't cancel clicks. |
| **2** | **Double-Tap** | Touch double-tap uses wide spatial tolerance (`100 dp` in Flutter) and short `300 ms` timeout; applying `300 ms` to mouse breaks users with Windows' `500 ms` double-click setting, while rapid mouse clicks select surrounding text! | **Double-Click** (`dblclick` / `ev.detail === 2`, OS-native `400–500 ms` window & `4–5 px` box). | Word selection (editors), fullscreen toggle (video players), zoom-in (maps), inline rename (Figma/Finder). | Single-click toolbar button or `Enter`/`F2` keyboard shortcut. | Rapid double-clicks on custom widgets highlight adjacent text (`§33.4.4`); waiting `400 ms` to distinguish single- vs. double-click destroys single-click INP! |
| **3** | **Triple-Tap** | Almost impossible to discover via custom timer; competes with native browser paragraph/line selection (`ev.detail === 3`). | **Triple-Click** (`ev.detail === 3` on `click`/`mousedown`) for paragraph/line selection only. | VS Code / Chrome / macOS NSTextView select full logical line/paragraph; Blender/Figma avoid custom triple-click bindings. | Keyboard shortcut (`Ctrl/Cmd + L` select line, `Ctrl/Cmd + A` select all) or context menu item. | Relying on custom 3-tap timers desynchronizes from OS double-click speed; use native `ev.detail === 3` and call `mousedown.preventDefault()` if overriding selection. |
| **4** | **Long-Press** (4 sub-patterns) | Holding left-mouse stationary for `500 ms` feels broken and un-discoverable on desktop — users expect *instant* hover or right-click! | **(a) Context Menu**: **Right-Click** (`contextmenu`, `button: 2`).<br/>**(b) Preview/Tooltip**: **Hover** (`pointerenter` + `300–500 ms` hover intent).<br/>**(c) Reorder**: **Immediate Left-Drag** (`0 ms` hold delay, `4–5 px` slop).<br/>**(d) Tool Sub-Flyout**: Click tiny corner triangle OR **Hold-Left** (Photoshop/Illustrator toolbar flyout). | Photoshop/Figma keep `300–400 ms` left-hold *only* on split tool icons (marked with a bottom-right disclosure triangle) AND also open the flyout instantly on right-click. | `Shift + F10` / Context Menu key; visible `⋯` overflow menu button; focus-triggered tooltip (WCAG 1.4.13 Hover/Focus dismissible). | Never require `500 ms` mouse long-press to open a context menu or start drag-reorder! Remember macOS/Linux fire `contextmenu` on `mousedown` vs. Windows on `mouseup` (`§33.4.3`). |
| **5** | **Single-Finger Scroll / 1D Pan** | Dragging body content with the left mouse button breaks **native text selection** (the #1 desktop web expectation!) and feels alien compared to wheel/scrollbar scrolling. | **Mouse Scroll Wheel** (`wheel` `deltaY`) + **Native Scrollbar** + **Middle-Click Autoscroll** (Windows/Linux). | `Space` / `PageDown` / `PageUp` / Arrow keys; `Shift + Wheel` for horizontal 1D containers (`§33.4.5`). | Native scrollable container (`overflow: auto`), keyboard arrows/PageUp/PageDown, visible scrollbars. | Calling `pointerdown.preventDefault()` on left-drag breaks text selection and `<input>` focus; leave 1D document scrolling to `wheel` + scrollbars! |
| **6** | **Free 2D Canvas Pan** | Left-drag on a design/CAD/node canvas is already needed for **marquee selection** or **object dragging** (Figma, Blender, Miro, node graphs). | **Middle-Button Drag** (`button: 1`) **AND** **`Space + Left-Drag`** (hand tool) — or **Left-Drag** on read-only viewports (maps, image lightboxes). | **Figma / Photoshop / Illustrator / Miro**: `Space + Left-Drag` + `Middle-Drag` + two-finger trackpad scroll.<br/>**Blender**: `Shift + Middle-Drag`.<br/>**MapLibre / Google Maps**: plain `Left-Drag`. | On-screen pan arrow buttons / minimap click-to-pan (SC 2.5.7); Arrow keys (`MapLibre KeyboardHandler`). | Middle-drag triggers **Windows/Linux browser autoscroll** unless `mousedown.preventDefault()` (`§33.4.3`)! `Space` key must NOT hijack typing inside `<input>`/`<textarea>`/`contenteditable`! |
| **7** | **Two-Finger Pinch-Zoom** | A desktop mouse has **only one pointer** (`pointerId: 1`) — multi-touch pinch is physically impossible! | **`Ctrl + Wheel`** (Win/Linux) / **`Cmd` or `Ctrl + Wheel`** (macOS; trackpad pinch also fires `wheel + ctrlKey: true` — Ch. 19 `§26.4`) + plain **`Wheel`** on dedicated map/canvas viewports! | **Photoshop / Figma / After Effects**: `Z + Left-Drag` (**scrubby zoom**) or `Alt/Option + Wheel` (Figma supports both `Ctrl/Cmd + Wheel` and `Space + Cmd + Drag`); **MapLibre**: plain `Wheel` + `Double-Click` (+1) / `Shift + Double-Click` (−1) + `Shift + Left-Drag` box-zoom! | Visible `+` / `−` / `Fit` zoom buttons (SC 2.5.1 — **mandatory**!); `+`/`−`/`0` keyboard shortcuts. | On non-canvas pages, plain `Wheel` must scroll vertically — gate zoom behind `ctrlKey`/`metaKey` or explicit canvas focus; remember `wheel` listener MUST be `{ passive: false }` to prevent browser page-zoom! |
| **8** | **QuickScale** (Tap-and-a-Half Drag Zoom) | Relying on double-click-hold-drag (`mousedown(detail=2)` + `mousemove`) is obscure on desktop mice and collides with double-click-drag word-by-word text selection! | **Scroll Wheel** (anchored at cursor coordinates) or **`Z + Left-Drag` scrubby zoom** (right/down = zoom in, left/up = zoom out). | **Blender**: `Ctrl + Middle-Drag` vertical dolly; **Google Maps / MapLibre**: plain `Wheel` + `Shift + Left-Drag` rubber-band Box Zoom (`box_zoom.ts`). | `+` / `−` zoom buttons + numeric zoom percentage dropdown (SC 2.5.1 & 2.5.7). | If you DO support double-click-hold zoom on a map, suppress native text selection on `mousedown(detail === 2)` and cancel cleanly if no vertical motion occurs before `mouseup`. |
| **9** | **Two-Finger Rotate** | Single mouse pointer cannot establish a two-point angle vector $\operatorname{atan2}(\Delta y, \Delta x)$. | **2D Object Editors (Figma, tldraw, Illustrator)**: Hover outside bounding-box corner → **Corner Rotation Handle** (`Left-Drag` with `Shift` snapping to `15°`).<br/>**Maps (MapLibre / Google Earth)**: **Right-Drag** (`button: 2`) OR **`Ctrl + Left-Drag`** (`mouse.ts:78-82`). | **Photoshop**: `R` (Rotate View Tool) + `Left-Drag`, `Esc` to reset; **MapLibre**: `MouseRotateHandler` supports circular wheel-like drag (`0.8°/px` linear fallback) around center or pointer. | Numeric rotation angle input (`0°–360°`), `↻`/`↺` `15°`/`90°` rotate buttons, Compass reset button (SC 2.5.1 & 2.5.7). | Right-drag conflicts with OS `contextmenu` firing on `mousedown` on macOS/Linux (`§33.4.3`); always offer `Ctrl + Left-Drag` or visible handles too! |
| **10** | **Two-Finger 3D Pitch / Tilt & Orbit** | Single mouse pointer cannot form a parallel two-finger vertical drag. | **Maps (MapLibre)**: **Right-Drag vertical** OR **`Ctrl + Left-Drag` vertical** (`pitchSpeed = -0.5°/px`, `mouse.ts:109-133`).<br/>**3D Viewports (Three.js `OrbitControls`)**: **Left-Drag = Orbit (azimuth + polar pitch)**, **Right-Drag = Pan**, **Middle-Drag / Wheel = Dolly** (`OrbitControls.js:358`). | **Blender**: `Middle-Drag` = Orbit, `Shift + Middle-Drag` = Pan, `Ctrl + Middle-Drag` / `Wheel` = Dolly.<br/>**Autodesk Maya / Unity**: `Alt + Left-Drag` = Orbit, `Alt + Middle-Drag` = Pan, `Alt + Right-Drag` = Dolly.<br/>**MapLibre Roll**: `Ctrl + Right-Drag` (`mouse.ts:141-142`). | 3D ViewCube / Axis Gizmo clickable faces + Pitch/Tilt slider + Arrow / `WASD` / Numpad keys (SC 2.5.1 & 2.5.7). | Three.js `OrbitControls` swaps `Left-Drag` from Orbit → Pan whenever `Ctrl`/`Meta`/`Shift` is held (`OrbitControls.js:1699`) so single-button macOS mice can still pan! |
| **11** | **Swipe-to-Dismiss / Swipe-to-Reveal** (Mail/List Row Actions) | Dragging a desktop list row horizontally with a mouse feels bizarre, conflicts with text selection, and lacks visual discoverability on wide desktop rows. | **Hover-Revealed Inline Action Buttons** (trash, archive, pin icons fading in on `:hover` / `:focus-within`) **+** **Right-Click Context Menu**. | Gmail, Outlook Web, Slack, Linear, VS Code tree rows all reveal inline action icons on hover + support `Delete`/`Backspace` on focused row; Apple Mail macOS also supports two-finger trackpad horizontal swipe (`wheel deltaX`). | Always-accessible inline `⋯` button or keyboard focus-revealed action buttons (`:focus-within`) + `Delete` shortcut (SC 2.5.7, WCAG 1.4.13). | Never hide destructive/primary row actions *exclusively* behind swipe on desktop — mouse users will never think to drag a table row sideways! |
| **12** | **Pull-to-Refresh** | Overscrolling past `scrollTop === 0` with a notched mouse wheel does not produce a continuous rubber-band pull distance; left-dragging page body selects text. | **Explicit Refresh Button** (`↻`) + Browser Reload (`F5` / `Ctrl+R` / `Cmd+R`) + auto-polling / WebSocket live updates ("New items available" pill). | Desktop mail/feed apps (Slack, X, Gmail, Linear) place a clickable reload button or banner; never force mouse drag-down on document body. | Clickable "Refresh" button + keyboard shortcut (SC 2.5.7). | If a touch pull-to-refresh listener is attached via Pointer Events, **explicitly gate it to `ev.pointerType === 'touch'`** so mouse clicks near the top don't accidentally pull the page! |
| **13** | **Horizontal Carousel / Swipeable Tabs** | Dragging a card carousel with a mouse frequently triggers **accidental clicks on child links** on release (`§33.4.2`), triggers **HTML5 `<img>`/`<a>` ghost dragging**, and selects card text. | **Visible Prev / Next Arrow Buttons** + **Pagination Dots** + **`Shift + Wheel`** (or horizontal trackpad `deltaX`) + optional **click-suppressed Left-Drag** (`cursor: grab`/`grabbing`, `dragstart.preventDefault()`). | **Embla Carousel** (`DragHandler.ts:54-55`) lowers mouse fling boost (`300` vs. touch `400`), suppresses `dragstart`, and installs a capture-phase `click` suppressor; **Netflix / YouTube / Amazon** rely primarily on hover-amplified Prev/Next arrows + horizontal scrollbars. | Visible Prev/Next `<button>` controls + Left/Right arrow keys when carousel is focused (SC 2.5.7 — **required** for any drag carousel!). | Failing to disarm the post-drag click suppressor on off-target release swallows the next click (`§33.4.2`); also avoid macOS `Shift + Wheel` double-swap (`§33.4.5`)! |
| **14** | **Edge-Swipe Back / Forward** | Desktop viewports lack screen-bezel physical edges; dragging from `x < 20 px` conflicts with window resize borders and scrollbar/sidebar interaction. | **Browser Back/Forward Toolbar Buttons** + **Mouse Side Buttons X1 (`button: 3`, `buttons: 8`) & X2 (`button: 4`, `buttons: 16`)** + `Alt + ←/→` (Win/Linux) / `Cmd + [/]` (macOS). | On macOS/Windows trackpads, two-finger horizontal overscroll still triggers browser history swipe (controlled via `overscroll-behavior-x: contain` — Ch. 19 `§26.5`). | Standard browser navigation controls, breadcrumb links, `Alt+←/→` / `Cmd+[/]`. | In Chromium and **Firefox 162+ (Dec 2026)**, X1/X2 fire `mousedown`/`mouseup`/`auxclick` (`button: 3/4`); `mouseup.preventDefault()` cancels browser navigation (`§33.4.3`) — never block X1/X2 globally unless inside a fullscreen game/canvas! |
| **15** | **3–5 Finger Gestures** (Undo/Redo, App Switch, Multi-Finger Pinch) | OS compositors reserve 3–4 finger trackpad gestures (`Ch. 19 §26.6`); a mouse has only 1 cursor and cannot perform 3–5 contact gestures at all. | **Keyboard Shortcuts** (`Ctrl/Cmd+Z` Undo, `Ctrl/Cmd+Shift+Z` / `Ctrl+Y` Redo) + **Toolbar / Command Palette** (`Ctrl/Cmd+K`, `Ctrl/Cmd+Shift+P`). | **Procreate / iPadOS** 2F tap Undo / 3F tap Redo → **Photoshop / Figma / VS Code** `Ctrl/Cmd+Z` & History Panel; desktop mouse extra programmable buttons (mapped via Logitech/Razer software). | Keyboard shortcuts, toolbar Undo/Redo buttons, Command Palette (SC 2.5.1). | Never build desktop web workflows that require multi-finger touch or multi-finger trackpad gestures (web APIs don't even expose 3–4F trackpad gestures — Ch. 19 `§26.6`). |
| **16** | **Press-and-Drag Reorder** (Touch Long-Press → Lift → Drag) | Requiring a `400–500 ms` hold before dragging a Kanban card or list item on desktop feels severely broken and unresponsive! | **Immediate Left-Drag** (`0 ms` hold delay, `4–5 px` slop) on the item or its **explicit `⋮⋮` Drag Handle**, with `cursor: grab` → `grabbing`. | **Trello / Linear / Jira / Notion / VS Code Tabs**: `0 ms` delay, `4–5 px` mouse slop; touch keeps `250–500 ms` long-press (or instant drag only on dedicated `⋮⋮` handle with `touch-action: none`). | **Move Up / Move Down** buttons or `Space` to pick up + Arrow keys + `Space` to drop + `Esc` to cancel (SC 2.5.7 — **mandatory**!). | Applying touch's `500 ms` hold delay to `pointerType === 'mouse'` is one of the most common mobile-first port regressions; branch hold delay on `ev.pointerType`! |
| **17** | **Multi-Select** (Touch Long-Press → Selection Mode → Tap Items) | Long-pressing a file/email on desktop to enter a modal checkbox mode breaks decades of desktop muscle memory. | **Marquee Rubber-Band Box Drag** (on empty canvas/background) **+** **`Ctrl/Cmd + Click`** (toggle individual) **+** **`Shift + Click`** (contiguous range from anchor). | **Finder / Windows Explorer / Figma / VS Code / Gmail**: support hover-revealed checkboxes (tables/lists) *in addition* to `Shift+Click` range & `Ctrl/Cmd+Click` toggle; Figma/Miro use empty-space `Left-Drag` marquee selection. | Row checkboxes, "Select All" checkbox, `Shift + Arrow` / `Space` keyboard selection (SC 2.5.7). | `Shift + Click` triggers native browser text selection across items unless `user-select: none` or `mousedown.preventDefault()` is applied on list rows! |
| **18** | **Deep Press / Force Touch / Hover Peek** (iOS Haptic Touch / 3D Touch / Stylus Pressure) | Standard desktop mice have **zero** analog pressure sensors (`ev.pressure` is fixed `0.5` when pressed, `0` when hovering; Safari reports `0` even on `pointerdown` — WebKit Bug 206216!). | **Hover Card / Popover Preview** (`pointerenter` + intent delay) **+** **`Space` Quick-Look** (macOS/web galleries) **+** **Right-Click Menu**; for drawing brushes, **Speed-to-Width / Modifier Step Controls** (`[` / `]` brush size). | macOS Force Touch trackpads expose proprietary `webkitmouseforce*` (`Ch. 18 §25`), never available on USB mice; Figma/Notion/GitHub use hover-cards + `Space` preview + right-click. | Clickable "Preview" button, keyboard focus-triggered popover (WCAG 1.4.13), numeric brush opacity/size sliders. | Never gate features on `ev.pressure > 0.5` when `ev.pointerType === 'mouse'` — desktop mice always report constant `0.5` (or `0` in Safari)! |

### 33.3.1 Verified Pro-App Reference Implementations: MapLibre GL JS & Three.js `OrbitControls`

Two gold-standard open-source spatial libraries demonstrate how desktop mouse mappings diverge cleanly from touch while sharing one camera model:

1. **MapLibre GL JS** (`maplibre/maplibre-gl-js@ea43bac65d`, [`src/ui/handler/mouse.ts:23-160`](https://github.com/maplibre/maplibre-gl-js/blob/ea43bac65df09c44fc3c7ba30ce0e86f630b9f3b/src/ui/handler/mouse.ts#L23-L160) & [`src/ui/handler/shim/drag_rotate.ts:6-90`](https://github.com/maplibre/maplibre-gl-js/blob/ea43bac65df09c44fc3c7ba30ce0e86f630b9f3b/src/ui/handler/shim/drag_rotate.ts#L6-L90)):
   - **Pan (`MousePanHandler`, `lines 50-66`)**: `e.button === 0` (`LEFT_BUTTON`). Critically sets `activateOnStart: (e) => !e.ctrlKey` (`line 61`) so that on macOS, a stationary `Ctrl + Left-Click` does not steal the event from `contextmenu` or rotation!
   - **Rotate (`MouseRotateHandler`, `lines 68-107`)**: `(e.button === 0 && e.ctrlKey) || (e.button === 2 && !e.ctrlKey)` (`lines 79-81`), rotating bearing at `rotateSpeed = 0.8°/px` (or circular wheel angle around map center when `|center.y - lastPoint.y| > 100 px`, `lines 90-98`).
   - **Pitch (`MousePitchHandler`, `lines 109-133`)**: `(e.button === 0 && e.ctrlKey) || (e.button === 2)` (`lines 119-121`), pitching at `pitchSpeed = -0.5°/px` simultaneously with bearing rotation (`pitchWithRotate: true` default).
   - **Roll (`MouseRollHandler`, `lines 135-160`)**: `e.button === 2 && e.ctrlKey` (`line 142`), rolling at `0.3°/px`.
   - **Default `clickTolerance`**: falls back to `1 px` (`drag_handler.ts:96`), with Map constructor default `3 px` (`clickTolerance`).
2. **Three.js `OrbitControls`** (`mrdoob/three.js@7332f52c48`, [`examples/jsm/controls/OrbitControls.js:358, 371, 1564-1740`](https://github.com/mrdoob/three.js/blob/7332f52c48fc0748187a71fae1f9bd08adab4403/examples/jsm/controls/OrbitControls.js#L358-L371)):
   - **Touch**: `{ ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN }` (`line 371`).
   - **Mouse**: `{ LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN }` (`line 358`), plus `wheel` dolly (multiplying `deltaY *= 10` when `event.ctrlKey && !this._controlActive` to normalize trackpad pinch `wheel+ctrlKey` deltas, `lines 1552-1556`!).
   - **Single-button / hybrid ergonomics**: Inside `onMouseDown` (`lines 1697-1738`), holding `ctrlKey || metaKey || shiftKey` dynamically **swaps `MOUSE.ROTATE` ↔ `MOUSE.PAN`**, allowing laptop trackpad / single-button mouse users to pan with `Shift + Left-Drag`.
   - **Per-event modality switching**: `onPointerDown` (`lines 1585-1593`) and `onPointerMove` (`lines 1607-1615`) branch strictly per-event on `event.pointerType === 'touch'`, satisfying WCAG 2.2 SC 2.5.6 seamlessly!

---

## 33.4 Mouse-Specific Kinematics, Thresholds & Browser Quirks When Porting Touch Gestures

### 33.4.1 Per-`pointerType` Slop Scaling: Why `10 px` Feels Sticky on Mouse

Capacitive touchscreens suffer from two physical noise sources that desktop mice do not have: **(1) finger-pad roll/squash** during landing and lift-off (`Ch. 01 §18`), and **(2) visual occlusion** under an `8–12 mm` fingertip (`Ch. 03 §7`). Consequently, touch UI frameworks require `8–18 dp` of deadzone ("touch slop") to avoid converting taps into accidental drags.

A desktop mouse rests on a friction-stabilized desk surface with a zero-size hotspot cursor and `800–3200 DPI` optical tracking. Applying a `10–18 px` touch slop to a desktop mouse causes noticeable **initial-drag deadzone ("stickiness")** — moving the cursor `12 px` with nothing happening violates the `2.38 ms` / sub-pixel direct-manipulation responsiveness JND (`Ch. 03 §7`).

**Source-Verified Cross-Platform Mouse vs. Touch Slop & Double-Click Constants:**

| Platform / Framework | Pinned Source & Line | Touch Drag Slop | Mouse Drag Slop | Mouse Double-Click Slop & Time |
| --- | --- | --- | --- | --- |
| **Windows Win32** | [`GetSystemMetrics` (`SM_CXDRAG = 68`, `SM_CXDOUBLECLK = 36`)](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getsystemmetrics) | `~8–16 dip` (WinUI/DirectManipulation) | **`4 px`** (`SM_CXDRAG` / `SM_CYDRAG` default; `±4 px` box) | **`4 px`** (`SM_CXDOUBLECLK`), **`500 ms`** (`GetDoubleClickTime` default) |
| **Flutter** | [`flutter/flutter@79642b32` `constants.dart:35, 49, 65, 103-109`](https://github.com/flutter/flutter/blob/79642b329bf6cc9418ff8397f68fb75733d366f5/packages/flutter/lib/src/gestures/constants.dart#L65-L109) | **`18.0 lp`** (`kTouchSlop`); `36.0 lp` (`kPanSlop`) | **`1.0 lp`** (`kPrecisePointerHitSlop`); **`2.0 lp`** (`kPrecisePointerPanSlop`) | Touch: `100.0 lp` / `300 ms` (`kDoubleTapSlop`, `kDoubleTapTimeout`) |
| **Jetpack Compose** | [`androidx/androidx@0f0742bc` `DragGestureDetector.kt:1150-1166`](https://github.com/androidx/androidx/blob/0f0742bc4db71f81e57bca09a70d5a61d5b846dc/compose/foundation/foundation/src/commonMain/kotlin/androidx/compose/foundation/gestures/DragGestureDetector.kt#L1150-L1166) | **`18.dp`** (`defaultTouchSlop`) | **`0.125.dp`** (`touchSlop × 1/144` via `mouseToTouchSlopRatio`!) | Uses Android `ViewConfiguration` (`300 ms`) |
| **WebKit (HTML5 DnD)** | [`WebKit/WebKit@c5405966` `EventHandler.h:135-140`](https://github.com/WebKit/WebKit/blob/c5405966b666a1eca8158c5b64eb09ca1b981b8f/Source/WebCore/page/EventHandler.h#L135-L140) | N/A (`UIDragInteraction` on iOS) | **`3 px`** (`GeneralDragHysteresis`, `TextDragHysteresis`), **`5 px`** (`ImageDragHysteresis`), **`40 px`** (`LinkDragHysteresis`) | OS-configured (`500 ms` macOS default) |
| **Qt 6** | [`qt/qtbase@f7c4ce6b` `qplatformtheme.cpp:50-52, 131-134, 621-626`](https://github.com/qt/qtbase/blob/f7c4ce6b6c2e4684a34d1bdceeeba9892364dc13/src/gui/kernel/qplatformtheme.cpp#L50-L52) | `TouchDoubleTapDistance = 10 lp` (`2×` mouse) | **`10 lp`** (`StartDragDistance` cross-platform fallback; Windows plugin queries `SM_CXDRAG = 4`) | **`5 lp`** (`MouseDoubleClickDistance`), **`400 ms`** (`MouseDoubleClickInterval`) |
| **GTK 4** | [`GNOME/gtk@09b18c3f` `gtk/gtksettings.c:331-343, 428-430`](https://github.com/GNOME/gtk/blob/09b18c3fcb40f9ded12f38c74918416381866a23/gtk/gtksettings.c#L331-L343) | Scaled by gesture controller | **`8 px`** (`gtk-dnd-drag-threshold`; Chromium Views matches `8 px`, `view.cc:166`) | **`5 px`** (`gtk-double-click-distance`), **`400 ms`** (`gtk-double-click-time`) |

**Recommended Web Gesture Library Slop Table (per-event `ev.pointerType`):**

| `ev.pointerType` | Drag / Pan Slop (CSS px) | Double-Tap / Click Slop | Long-Press Hold Delay |
| --- | --- | --- | --- |
| `"mouse"` | **`3–5 px`** (`4 px` default; `1–2 px` on drawing/scrubbing canvases) | `5 px` (or defer to native `dblclick`) | **Avoid** for context menu/reorder; `350–400 ms` only for explicit split-tool flyouts |
| `"pen"` | **`5–6 px`** (compensates for nib parallax & button-press tremor) | `12–16 px` | `400–500 ms` (or barrel button for secondary action) |
| `"touch"` | **`8–12 px`** (`10 px` web sweet spot; `18 px` inside scroll-heavy mobile sheets) | `32–48 px` (or `100 px` for quick-tap zoom) | `400–500 ms` |

### 33.4.2 Post-Drag Click Suppression (The #1 Desktop Mouse Drag Bug)

When a touch finger drags a carousel, map, or slider past slop, the browser's native gesture recognizer cancels the tap — **no `click` event fires on `touchend`**. Developers porting that exact Pointer-Events drag handler to desktop immediately hit the **#1 desktop mouse drag bug**:

> **On desktop mouse, dragging `300 px` (`pointerdown` → `pointermove` × 50 → `pointerup`) STILL dispatches a trusted `click` event!**

**Live Blink Proof**:
1. In [`third_party/blink/renderer/core/input/pointer_event_manager.cc:1387-1389, 1455-1469`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/third_party/blink/renderer/core/input/pointer_event_manager.cc#L1387-L1389), `consider_click_dispatch` is `true` for every primary mouse `kPointerUp`, **even if `pointerdown.preventDefault()` was called**!
2. In [`third_party/blink/renderer/core/input/mouse_event_manager.cc:390-416`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/third_party/blink/renderer/core/input/mouse_event_manager.cc#L390-L416), `DispatchMouseClickIfNeeded` checks **zero distance threshold**:
   ```cpp
   const bool should_dispatch_click_event =
       click_count_ > 0 && !context_menu_event && mousedown_element_ &&
       mouse_release_target && mousedown_element_->isConnected();
   ...
   if (captured_click_target) {
     click_target_node = captured_click_target;
   } else if (mousedown_element_->GetDocument() ==
              mouse_release_target->GetDocument()) {
     click_target_node = mouse_release_target->CommonAncestor(
         *mousedown_element_, event_handling_util::ParentForClickEvent);
   }
   ```
3. **The `setPointerCapture` amplifier**: If your carousel container calls `container.setPointerCapture(e.pointerId)` on `pointerdown`, then `captured_click_target` IS `container` (`pointer_event_manager.cc:1419-1420`) — so releasing the mouse **even outside the container** dispatches a synthetic `click` on `container`! Conversely, if you do *not* capture (or capture on a child `<a>` card), dragging from one card and releasing on the same `<a>` navigates the browser!

**Why naive boolean flags fail (Embla Carousel edge case)**:
Look at Embla Carousel [`DragHandler.ts:181, 210-216`](https://github.com/davidjerleke/embla-carousel/blob/edf55d173d392967dd0783d07b40ea038f7bec89/packages/embla-carousel/src/components/DragHandler.ts#L181-L216): it sets `preventClick = true` when `diffScroll > dragThreshold`, and resets `preventClick = false` inside its capture-phase `click` handler. If the user drags past threshold and releases the mouse **outside the carousel** (where no `click` fires on `rootNode`), `preventClick` remains `true` — so if the user subsequently tabs to a link inside the carousel and presses `Enter` (firing a keyboard `click` with no preceding `mousedown` to reset the flag!), the lingering flag swallows that keyboard activation!

**The Bulletproof Post-Drag Click Suppressor**:
1. Only arm the suppressor on `pointerup` **when `dragExceededSlop === true`**.
2. Register a **capture-phase, self-disarming** listener on `window`: `window.addEventListener('click', suppress, { capture: true })` (self-removing only after handling a trusted pointer click, rather than `{ once: true }`, so an intervening keyboard/untrusted click cannot burn the guard prematurely).
3. Inside `suppress(ev)`: call `ev.preventDefault()` AND `ev.stopPropagation()` (and `ev.stopImmediatePropagation()` if sibling capture listeners exist on `window`) — **and guard `if (!ev.isTrusted || ev.detail === 0) return`** so programmatic or keyboard `Enter`/`Space` clicks are never eaten.
4. **Critical disarm (`setTimeout(..., 0)`)**: Because the browser always dispatches `click` synchronously in the same input task (or queued immediately before macrotasks) after `pointerup`/`mouseup`, schedule `const timer = window.setTimeout(() => window.removeEventListener('click', suppress, true), 0)`. If the mouse was released outside the window/target and **no `click` was generated**, the `setTimeout(0)` disarms the suppressor before the user's *next* click can ever occur!

### 33.4.3 Mouse Button Matrix & Native Browser Conflicts (`button` `0`–`4` / `buttons` `1`–`16`)

| `ev.button` | `ev.buttons` Bit | Physical Button | Native Browser Default Actions | Live Engine Source & Exact Suppression Recipe |
| --- | --- | --- | --- | --- |
| **`0`** | `1` (`0b00001`) | Primary (Left) | Text selection; HTML5 DnD on `<a>`, `<img>`, `[draggable="true"]` (WebKit `LinkDragHysteresis = 40 px`, `ImageDragHysteresis = 5 px`, `EventHandler.h:135-136`); **macOS `Ctrl + Left-Click` opens `contextmenu`!** | Apply `user-select: none` on active drag (or canvas); attach `dragstart` → `e.preventDefault()`; on macOS check `!e.ctrlKey` before treating `button === 0` as plain left-drag (MapLibre `mouse.ts:61`). |
| **`1`** | `4` (`0b00100`) | Auxiliary (Middle / Wheel Click) | **(a) Windows & Linux middle-click autoscroll** (4-way compass circle icon); **(b) Linux X11/Wayland primary-selection paste** (`middlemouse.paste = true` in Gecko `all.js:2634, 2654`, `SupportsGlobalSelection()` in Blink `node.cc:3863`); **(c) Open link in new tab** (`auxclick`). | **Call `e.preventDefault()` on `mousedown` (`button === 1`) AND `auxclick` (`button === 1`)!** See deep source proof below — `pointerdown.preventDefault()` alone is **NOT** chord-safe! |
| **`2`** | `2` (`0b00010`) | Secondary (Right) | Native `contextmenu` fires on **`mousedown` / `pointerdown`** on **macOS & Linux**, vs. on **`mouseup` / `pointerup`** on **Windows** (Ch. 31 `§32.3.3`)! | For right-drag rotate/pan: suppress `contextmenu` unconditionally on macOS/Linux (otherwise OS menu steals the mouse grab at `0 px` movement — MapLibre `mouse.ts:36-38, 101-102`) and open a custom menu on `pointerup` if displacement `<= slop`; on Windows you may suppress `contextmenu` conditionally only when `moved > slop`. |
| **`3`** | `8` (`0b01000`) | 4th Button (X1 / Browser Back) | Navigates browser history **Back** on **`mouseup`** (unconsumed). | **Chromium** ([`render_widget_host_impl.cc:2970-2976`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/content/browser/renderer_host/render_widget_host_impl.cc#L2970-L2976) → [`web_contents_impl.cc:5058-5074`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/content/browser/web_contents/web_contents_impl.cc#L5058-L5074)): `GoBack()` runs on unconsumed `kMouseUp`. **Firefox 162+ (Dec 2026)** ([`StaticPrefList.yaml:3129-3132`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/modules/libpref/init/StaticPrefList.yaml#L3129-L3132), [`widget/windows/nsWindow.cpp:5549-5594`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/widget/windows/nsWindow.cpp#L5549-L5594), [`widget/gtk/nsWindow.cpp:2894-3011`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/widget/gtk/nsWindow.cpp#L2894-L3011), [MDN Firefox 162](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/162)): fires `mousedown`/`mouseup`/`auxclick` (`button: 3`) — **calling `mouseup.preventDefault()` (NOT `auxclick.preventDefault()`!) stops navigation!** **Safari/WebKit**: maps `NSEvent.buttonNumber == 3` to `MouseButton::Back` ([`PlatformEventFactoryMac.mm:130-131`](https://github.com/WebKit/WebKit/blob/c5405966b666a1eca8158c5b64eb09ca1b981b8f/Source/WebCore/platform/mac/PlatformEventFactoryMac.mm#L130-L131)); macOS Safari does not navigate history via raw X1 by default unless mapped by mouse driver. |
| **`4`** | `16` (`0b10000`) | 5th Button (X2 / Browser Forward) | Navigates browser history **Forward** on **`mouseup`** (unconsumed). | Identical to Button `3`: call **`mouseup.preventDefault()`** (and `pointerup.preventDefault()` in Chromium) to intercept for custom canvas/game actions; `auxclick.preventDefault()` arrives **too late**! |

**Deep Source Proof — Why `pointerdown.preventDefault()` Alone Is Unsafe for Middle-Click Autoscroll:**
- In **Blink**, middle-click autoscroll starts exclusively inside **`Node::DefaultEventHandler`** on **`kMousedown`** ([`third_party/blink/renderer/core/dom/node.cc:3843-3890`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/third_party/blink/renderer/core/dom/node.cc#L3843-L3890)) → `EventHandler::StartMiddleClickAutoscroll` (`event_handler.cc:397-413`).
- In **Gecko**, middle-click autoscroll starts inside the system actor **`AutoScrollChild.sys.mjs`** on **`mousedown`** ([`toolkit/actors/AutoScrollChild.sys.mjs:382-419`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/toolkit/actors/AutoScrollChild.sys.mjs#L382-L419)), checking `!event.isTrusted || event.defaultPrevented || event.button !== 1 || event.clickEventPrevented()`.
- If middle-click is the **first** button pressed (`buttons: 0 → 4`), calling `pointerdown.preventDefault()` suppresses `mousedown` in Blink (`pointer_event_manager.cc:1376-1410`) and sets `aMouseOrTouchEvent->PreventDefault(false)` in Gecko (`PointerEventHandler.cpp:1033`), so autoscroll happens not to start.
- **HOWEVER, on chorded presses** (e.g., user is holding left or right button and presses middle button, `buttons: 1 → 5` or `2 → 6`), W3C Pointer Events specifies that **NO `pointerdown` fires** — only a **`pointermove`** event with `button: 1` fires (`pointer_event_manager.cc:1348-1355`), which **cannot** set `PREVENT MOUSE EVENT`! Both Blink and Gecko **still dispatch a raw `mousedown(button: 1)`**, triggering middle-click autoscroll unless you explicitly attach a **`mousedown` listener calling `if (e.button === 1) e.preventDefault()`**! Pairing that with `auxclick` (`if (e.button === 1) e.preventDefault()`) also defeats Linux primary-selection paste and accidental new-tab opens on links inside a pannable canvas.

### 33.4.4 Double-Click (`dblclick`), `UIEvent.detail` & Text-Selection Prevention

On desktop mice, `UIEvent.detail` counts consecutive rapid clicks within the OS double-click window and spatial box (`SM_CXDOUBLECLK = 4 px` / `500 ms` on Windows; `5 px` / `400 ms` on GTK & Qt):
- **Exact progression**:
  1. Click #1: `mousedown(detail: 1)` → `mouseup(detail: 1)` → `click(detail: 1)`
  2. Click #2 (within OS time & box): `mousedown(detail: 2)` → `mouseup(detail: 2)` → `click(detail: 2)` → **`dblclick(detail: 2)`**
  3. Click #3: `mousedown(detail: 3)` → `mouseup(detail: 3)` → `click(detail: 3)` (no `dblclick` on odd count; click #4 fires `dblclick(detail: 4)`!)
- **Contrast with touch double-tap**: Touch double-tap uses a **narrower time window (`300 ms`)** and a **20× wider spatial box (`100 dp` in Flutter `constants.dart:49`)** because fingers tap quickly but land imprecisely. Desktop mice reverse the ratio: **wider time (`400–500 ms`)** and **tighter space (`4–5 px`)**.
- **Preventing accidental word highlight on rapid-click custom controls**: When a user rapidly clicks a `+` stepper button, carousel arrow, or custom map control, the second `mousedown(detail: 2)` triggers the browser's default word-selection action, flashing ugly blue highlights over labels. Fix cleanly without breaking copy-paste elsewhere:
  - Apply CSS `user-select: none` on the control button itself, **or**
  - On interactive canvas/list widgets where text must stay selectable on single-drag but not on rapid double-click: `el.addEventListener('mousedown', (e) => { if (e.detail > 1) e.preventDefault(); })` (suppresses browser double/triple-click selection while preserving `dblclick` dispatch!).

### 33.4.5 Desktop `Shift + Wheel` Horizontal Scroll Translation (Live 3-Engine Source!)

Rotating a standard vertical mouse wheel while holding `Shift` is the universal desktop shortcut for horizontal scrolling — **yet the three browser engines disagree fundamentally on whether `deltaX` or `deltaY` is populated inside DOM `wheel` event listeners!**

| Engine & OS | What DOM `wheel` Listener Sees (`Shift + Vertical Wheel`) | Where Horizontal Swap Occurs (Live Source Proof) | Double-Swap Trap? |
| --- | --- | --- | --- |
| **macOS (ALL browsers: Safari, Chrome, Firefox)** | **`deltaX !== 0`, `deltaY === 0`**, `shiftKey: true` (for notched mouse wheels!) | **macOS AppKit itself** swaps Axis 1 → Axis 2 inside `NSEvent` (`-[NSEvent deltaX]` / `scrollingDeltaX`) **before** WebKit ([`PlatformEventFactoryMac.mm:679-691`](https://github.com/WebKit/WebKit/blob/c5405966b666a1eca8158c5b64eb09ca1b981b8f/Source/WebCore/platform/mac/PlatformEventFactoryMac.mm#L679-L691)), Chromium ([`web_input_event_builders_mac.mm:522-531, 608-610`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/components/input/web_input_event_builders_mac.mm#L522-L531)), or Gecko ([`nsCocoaWindow.mm:3330-3336`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/widget/cocoa/nsCocoaWindow.mm#L3330-L3336)) ever constructs a DOM `WheelEvent`! *(Note: Chromium's Mac builder explicitly documents an Apple `CGEvent` quirk at lines 522-530 where `kCGScrollWheelEventPointDeltaAxis*` fails to shift axes on discrete wheels, which is why Chromium reads `-[NSEvent deltaX/Y]` for non-continuous mice!)* | **YES!** If your JS `wheel` handler unconditionally writes `if (e.shiftKey) scrollLeft += e.deltaY`, **`e.deltaY` is `0` on macOS — horizontal scrolling completely breaks on Mac!** |
| **Blink on Windows / Linux / ChromeOS / Android** | **`deltaX === 0`, `deltaY !== 0`**, `shiftKey: true` | `WebMouseWheelEvent::GetPlatformSpecificDefaultEventAction` ([`web_mouse_wheel_event.cc:119-129`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/third_party/blink/common/input/web_mouse_wheel_event.cc#L119-L129)) tags `#if defined(USE_AURA) \|\| BUILDFLAG(IS_ANDROID)` events with `EventAction::kScrollHorizontal`. Only **after** the renderer ACKs the `wheel` event unconsumed does `MouseWheelEventQueue::ProcessMouseWheelAck` ([`mouse_wheel_event_queue.cc:152-161`](https://github.com/chromium/chromium/blob/2c3dcb4c43bc6a57c8702eb8cf5f3ebb978323df/components/input/mouse_wheel_event_queue.cc#L152-L161), guarded `#if !BUILDFLAG(IS_MAC)`) swap `delta_y → scroll_update.delta_x`! | Native CSS overflow containers scroll horizontally automatically, **but** custom JS `wheel` handlers (`preventDefault()`) receive `deltaX === 0, deltaY !== 0` and must swap `deltaY → deltaX` manually! |
| **Gecko on Windows / Linux** | **`deltaX === 0`, `deltaY !== 0`**, `shiftKey: true` | `all.js:1800` sets `mousewheel.with_shift.action = 4` (`ACTION_HORIZONTALIZED_SCROLL`, [`EventStateManager.h:855-861`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/events/EventStateManager.h#L855-L861)). Gecko explicitly documents that **DOM `WheelEvent` deltas stay untouched**; only during default-action handling does RAII `WheelDeltaHorizontalizer::Horizontalize()` ([`EventStateManager.cpp:4456-4459`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/events/EventStateManager.cpp#L4456-L4459), [`WheelHandlingHelper.cpp:587-605`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/events/WheelHandlingHelper.cpp#L587-L605)) temporarily move `mDeltaY → mDeltaX` and restore it on destruction! | Same as Blink Win/Linux: native containers work automatically; custom JS `wheel` handlers must swap `deltaY → deltaX` **only when `deltaX === 0`**! |

**The Universal, Double-Swap-Free Formula (`§33.5`)**:
```ts
const shouldSwap = e.shiftKey && Math.abs(dx) === 0 && Math.abs(dy) > 0;
const horizontalDelta = shouldSwap ? dy : dx;
const verticalDelta   = shouldSwap ? 0  : dy;
```
On macOS (where AppKit already moved the delta into `dx`, leaving `dy === 0`), `shouldSwap` is `false` and `horizontalDelta` uses `dx` untouched. On Windows/Linux/ChromeOS (where Blink/Gecko deliver `dx === 0, dy !== 0, shiftKey: true`), `shouldSwap` is `true` and promotes `dy` cleanly into `horizontalDelta`. On 2D trackpads where `dx !== 0` and `dy !== 0`, it never clobbers real horizontal trackpad motion!

### 33.4.6 Velocity, Fling Inertia & Cursor Affordances on Mouse

1. **When mouse drags SHOULD vs. SHOULD NOT fling**:
   - **Zero fling (deterministic stop on release)**: Native scrollbars, sliders, drag-and-drop reorder, Figma/CAD canvas dragging, marquee boxes, and resize splitters MUST stop dead at the exact pixel where `pointerup` occurs. Applying touch-style fling inertia to a mouse slider or Kanban card makes precision placement impossible.
   - **Attenuated fling (exploratory spatial viewports)**: Geographic maps and card carousels benefit from controlled momentum on mouse — typically **weaker** than touch because mouse wrists accelerate faster and stop more abruptly than fingertips:
     - **Embla Carousel** ([`DragHandler.ts:54-55, 110-114`](https://github.com/davidjerleke/embla-carousel/blob/edf55d173d392967dd0783d07b40ea038f7bec89/packages/embla-carousel/src/components/DragHandler.ts#L54-L55)) scales velocity force down explicitly for mice: `snapForceBoost = { mouse: 300, touch: 400 }` (`-25%`) and `freeForceBoost = { mouse: 500, touch: 600 }` (`-17%`).
     - **MapLibre GL JS** ([`handler_inertia.ts:11-80`](https://github.com/maplibre/maplibre-gl-js/blob/ea43bac65df09c44fc3c7ba30ce0e86f630b9f3b/src/ui/handler_inertia.ts#L11-L80)) measures velocity over a `VELOCITY_WINDOW = 60 ms` buffer (`BUFFER_CUTOFF = 160 ms`) with `linearity: 0.3`, `deceleration: 2500 px/s²`, and `maxSpeed: 1400 px/s` — preventing high-DPI mouse flicks from launching the map across continents.
2. **Root-element cursor locking (`document.documentElement`)**:
   - Setting `target.style.cursor = 'grabbing'` only on the dragged element causes **cursor flicker** whenever fast mouse motion momentarily outruns DOM layout updates or crosses child `<a>`/`<button>` elements (`cursor: pointer`) or iframes!
   - Production pattern: toggle a root class or `document.documentElement.style.cursor = 'grabbing'` (paired with a high-specificity `* { cursor: grabbing !important; }` rule scoped to `html[data-gesture-cursor="grabbing"]`) for the duration of the drag, and restore it unconditionally on `pointerup`, `pointercancel`, and `window.blur`.
   - **Hover preservation on hybrid devices**: Never globally disable hover styles on devices with touchscreens (`@media (hover: hover)` drops hover on some hybrid Android/ChromeOS setups); use `@media (any-hover: hover)` in CSS and branch hover JS per-event (`ev.pointerType !== 'touch'`).

### 33.4.7 Desktop High-Polling-Rate Gaming Mice (`1000–8000 Hz`)

While mobile touchscreens sample at `60–240 Hz` (`4.17–16.67 ms` per sample), modern desktop USB High-Speed gaming mice (Logitech, Razer, Endgame Gear, Wooting) commonly poll at **`1000 Hz` (`1.0 ms`)**, **`4000 Hz` (`0.25 ms`)**, and **`8000 Hz` (`0.125 ms`)**!

**Three severe failure modes when touch-era gesture code encounters a `4000–8000 Hz` mouse:**

1. **`getCoalescedEvents()` burst explosion**: At `60 Hz` display refresh (`16.67 ms` frame), an `8000 Hz` mouse packs up to **`133` coalesced `PointerEvent` samples** into a single `pointermove` frame (`16–17` at `1000 Hz`, `66–67` at `4000 Hz`). Naive loops that run DOM layout reads (`getBoundingClientRect()`), Canvas strokes, or React `setState` per coalesced sample blow the `16.67 ms` frame budget and tank **INP** (`Ch. 26 §27`)!
2. **Finite-difference velocity explosion**: A single `1 px` integer-quantized mouse step delivered `0.125 ms` after the previous sample yields an instantaneous finite-difference velocity of:
   $$v = \frac{1\text{ px}}{0.000125\text{ s}} = 8{,}000\text{ px/s}$$
   even when the user's hand is barely drifting — immediately saturating fling velocity caps or triggering false swipe detections!
3. **Inter-event `pointerrawupdate` storm**: Attaching heavy listeners to `pointerrawupdate` on an `8000 Hz` mouse invokes JS up to `8,000` times per second outside `rAF` alignment.

**Mitigation**:
- Never compute instantaneous 2-point finite-difference velocity across raw coalesced samples; always use a **time-windowed `LSQ2` / `Impulse` / `1€` velocity tracker** (`Ch. 02 §8`, `Ch. 05 §2`, e.g., `60–100 ms` sliding window with `40 ms` stop cutoff).
- When consuming `ev.getCoalescedEvents()` (e.g., for smooth ink curves or drag path hit-testing), **downsample to `<= 250 Hz` (`minIntervalMs = 4 ms`)** while **always preserving the final sample** so the cursor endpoint remains frame-exact and zero-latency!

---

## 33.5 Standalone TypeScript Reference: `PointerType`-Adaptive Gesture & Mouse-Fallback Adapter

The zero-dependency, strict TypeScript (`tsc --strict`) module below consolidates every desktop mouse adaptation established in `§33.1–§33.4`:

1. **Per-`pointerType` kinematics resolver** (`mouse` `4 px` / `pen` `6 px` / `touch` `10 px`, zero sticky global `isTouchDevice` flag — WCAG 2.2 SC 2.5.6 compliant).
2. **Task-disarmed post-drag `click` suppressor** (`capture: true` with self-disarm on first trusted pointer click + `setTimeout(0)` disarm so off-target releases never swallow the user's next real or keyboard click).
3. **Chord-safe middle-button pan** (`mousedown` + `auxclick` `preventDefault()`) **+ `Space + Left-Drag` hand tool** (guarded against editable inputs and `window.blur`).
4. **Right-drag / `Ctrl + Left-Drag` rotate & pitch** with cross-platform `contextmenu` strategy (macOS/Linux unconditional OS-menu suppression + custom-menu fallback on stationary `pointerup`, Windows threshold-gated native menu option).
5. **Double-swap-free `Shift + Wheel` horizontal scroll normalizer** (handling macOS AppKit pre-swapping vs. Blink/Gecko Windows/Linux late-swapping + `deltaMode` normalization).
6. **High-polling-rate (`1000–8000 Hz`) `getCoalescedEvents()` downsampler** (`4 ms` / `250 Hz` cap with exact final-sample preservation) + root-element cursor lock.

```ts
/**
 * §33.5 PointerType-Adaptive Gesture & Desktop Mouse-Fallback Adapter
 * Strict TypeScript, zero external dependencies, WCAG 2.2 SC 2.5.6 compliant.
 */

export type PointerKind = 'mouse' | 'pen' | 'touch';

export interface PointerKinematics {
  readonly pointerType: PointerKind;
  readonly dragSlopPx: number;
  readonly doubleClickSlopPx: number;
  readonly doubleClickWindowMs: number;
  readonly longPressHoldMs: number; // 0 = immediate drag on mouse (no hold delay!)
  readonly flingVelocityScale: number; // Attenuated on mouse vs touch
}

export function normalizePointerKind(raw: string): PointerKind {
  if (raw === 'touch') return 'touch';
  if (raw === 'pen') return 'pen';
  return 'mouse';
}

/** Per-event kinematics resolver — never caches a sticky global isTouchDevice boolean. */
export function resolvePointerKinematics(rawPointerType: string): PointerKinematics {
  const pointerType = normalizePointerKind(rawPointerType);
  switch (pointerType) {
    case 'mouse':
      return {
        pointerType: 'mouse',
        dragSlopPx: 4,            // Matches Windows SM_CXDRAG (4px) & WebKit hysteresis (3-5px)
        doubleClickSlopPx: 5,     // Matches Qt/GTK mouse double-click distance (5px)
        doubleClickWindowMs: 500, // Matches Windows GetDoubleClickTime default (500ms)
        longPressHoldMs: 0,       // Zero hold delay for mouse drag-reorder!
        flingVelocityScale: 0.75, // Embla-style attenuation (300/400)
      };
    case 'pen':
      return {
        pointerType: 'pen',
        dragSlopPx: 6,
        doubleClickSlopPx: 14,
        doubleClickWindowMs: 400,
        longPressHoldMs: 400,
        flingVelocityScale: 0.85,
      };
    case 'touch':
      return {
        pointerType: 'touch',
        dragSlopPx: 10,
        doubleClickSlopPx: 40,
        doubleClickWindowMs: 300, // Android/Flutter kDoubleTapTimeout (300ms)
        longPressHoldMs: 450,
        flingVelocityScale: 1.0,
      };
  }
}

/**
 * Downsamples 1000-8000 Hz gaming-mouse coalesced bursts to <= 250 Hz (4 ms)
 * while always retaining the first and final sample for exact endpoint fidelity.
 */
export function downsampleCoalescedEvents(
  ev: PointerEvent,
  minIntervalMs = 4,
): readonly PointerEvent[] {
  if (typeof ev.getCoalescedEvents !== 'function') return [ev];
  const raw = ev.getCoalescedEvents();
  if (raw.length <= 1) return raw.length === 1 ? raw : [ev];

  const out: PointerEvent[] = [raw[0]];
  let lastKeptTime = raw[0].timeStamp;

  for (let i = 1; i < raw.length - 1; i++) {
    const sample = raw[i];
    if (sample.timeStamp - lastKeptTime >= minIntervalMs) {
      out.push(sample);
      lastKeptTime = sample.timeStamp;
    }
  }
  const finalSample = raw[raw.length - 1];
  if (out[out.length - 1] !== finalSample) {
    out.push(finalSample);
  }
  return out;
}

export interface NormalizedWheelDelta {
  readonly deltaX: number;
  readonly deltaY: number;
  readonly isPinchZoom: boolean;
  readonly horizontalizedByShift: boolean;
}

/**
 * Normalizes WheelEvent deltas across deltaMode (pixel/line/page) and
 * safely translates Shift+Wheel on Win/Linux without double-swapping macOS AppKit.
 */
export function normalizeShiftWheel(
  ev: WheelEvent,
  options: { lineHeightPx?: number; pageHeightPx?: number } = {},
): NormalizedWheelDelta {
  const lineHeightPx = options.lineHeightPx ?? 16;
  const pageHeightPx = options.pageHeightPx ?? (typeof window !== 'undefined' ? window.innerHeight : 800);

  let scale = 1;
  if (ev.deltaMode === WheelEvent.DOM_DELTA_LINE) {
    scale = lineHeightPx;
  } else if (ev.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    scale = pageHeightPx;
  }

  const rawDx = ev.deltaX * scale;
  const rawDy = ev.deltaY * scale;

  // Trackpad pinch (and Ctrl+Wheel zoom on desktop) sets ctrlKey=true.
  if (ev.ctrlKey) {
    return { deltaX: rawDx, deltaY: rawDy, isPinchZoom: true, horizontalizedByShift: false };
  }

  // On macOS, AppKit already moves Shift+vertical-wheel into deltaX (leaving deltaY === 0).
  // Only swap when deltaX is strictly 0 and deltaY is non-zero (Win/Linux Blink & Gecko).
  const horizontalizedByShift = ev.shiftKey && Math.abs(rawDx) === 0 && Math.abs(rawDy) > 0;
  return {
    deltaX: horizontalizedByShift ? rawDy : rawDx,
    deltaY: horizontalizedByShift ? 0 : rawDy,
    isPinchZoom: false,
    horizontalizedByShift,
  };
}

/**
 * Task-disarmed post-drag click suppressor.
 * Guarantees that dragging > slop suppresses the trailing trusted mouse `click`,
 * while disarming via setTimeout(0) so an off-target release (which emits NO click)
 * NEVER swallows the user's subsequent click or keyboard Enter/Space activation.
 */
export class PostDragClickSuppressor {
  private disarmTimer: number | null = null;
  private activeHandler: ((ev: MouseEvent) => void) | null = null;

  arm(ownerWindow: Window = window): void {
    this.disarm(ownerWindow);

    const handler = (ev: MouseEvent): void => {
      // Never swallow keyboard/AT virtual clicks (detail === 0 & empty pointerType).
      const pointerType = (ev as PointerEvent).pointerType;
      if (!ev.isTrusted || (ev.detail === 0 && !pointerType)) {
        return;
      }
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation();
      this.disarm(ownerWindow);
    };

    this.activeHandler = handler;
    ownerWindow.addEventListener('click', handler, { capture: true });
    this.disarmTimer = ownerWindow.setTimeout(() => this.disarm(ownerWindow), 0);
  }

  disarm(ownerWindow: Window = window): void {
    if (this.activeHandler) {
      ownerWindow.removeEventListener('click', this.activeHandler, { capture: true });
      this.activeHandler = null;
    }
    if (this.disarmTimer !== null) {
      ownerWindow.clearTimeout(this.disarmTimer);
      this.disarmTimer = null;
    }
  }
}

export type ActiveDragMode = 'none' | 'pan' | 'rotate-pitch';

export interface DesktopGestureCallbacks {
  onPan?: (dx: number, dy: number, ev: PointerEvent) => void;
  onRotatePitch?: (bearingDeltaDeg: number, pitchDeltaDeg: number, ev: PointerEvent) => void;
  onWheelPan?: (dx: number, dy: number, ev: WheelEvent) => void;
  onWheelZoom?: (deltaY: number, ev: WheelEvent) => void;
  /** Fired on stationary right-click when OS contextmenu had to be suppressed for right-drag rotate. */
  onCustomContextMenu?: (ev: PointerEvent | MouseEvent) => void;
}

export interface DesktopGestureAdapterOptions {
  enableLeftDragPan?: boolean;
  enableMiddleDragPan?: boolean;
  enableSpaceHandPan?: boolean;
  enableRightDragRotate?: boolean;
  enableCtrlLeftDragRotate?: boolean;
  /** True on macOS/Linux where OS fires contextmenu on mousedown (before movement is known). */
  suppressNativeContextMenuOnDown?: boolean;
  rotateDegPerPx?: number;
  pitchDegPerPx?: number;
  callbacks: DesktopGestureCallbacks;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return (target as HTMLElement).isContentEditable === true;
}

/**
 * Unified desktop mouse + hybrid touch/pen canvas adapter.
 */
export class DesktopGestureAdapter {
  private readonly el: HTMLElement;
  private readonly win: Window;
  private readonly opts: Required<Omit<DesktopGestureAdapterOptions, 'callbacks'>> & {
    callbacks: DesktopGestureCallbacks;
  };
  private readonly clickSuppressor = new PostDragClickSuppressor();

  private spaceHeld = false;
  private activePointerId: number | null = null;
  private activeMode: ActiveDragMode = 'none';
  private activeButton = -1;
  private startX = 0;
  private startY = 0;
  private lastX = 0;
  private lastY = 0;
  private slopPx = 4;
  private exceededSlop = false;
  private suppressNextContextMenu = false;
  private contextMenuDisarmTimer: number | null = null;
  private prevRootCursor: string | null = null;

  constructor(element: HTMLElement, options: DesktopGestureAdapterOptions) {
    this.el = element;
    this.win = element.ownerDocument.defaultView ?? window;
    const isWindows =
      typeof navigator !== 'undefined' && /Win/i.test(navigator.platform ?? '');

    this.opts = {
      enableLeftDragPan: options.enableLeftDragPan ?? true,
      enableMiddleDragPan: options.enableMiddleDragPan ?? true,
      enableSpaceHandPan: options.enableSpaceHandPan ?? true,
      enableRightDragRotate: options.enableRightDragRotate ?? true,
      enableCtrlLeftDragRotate: options.enableCtrlLeftDragRotate ?? true,
      suppressNativeContextMenuOnDown:
        options.suppressNativeContextMenuOnDown ?? !isWindows,
      rotateDegPerPx: options.rotateDegPerPx ?? 0.8,
      pitchDegPerPx: options.pitchDegPerPx ?? -0.5,
      callbacks: options.callbacks,
    };

    this.attach();
  }

  private attach(): void {
    this.el.addEventListener('pointerdown', this.onPointerDown);
    this.el.addEventListener('pointermove', this.onPointerMove);
    this.el.addEventListener('pointerup', this.onPointerUp);
    this.el.addEventListener('pointercancel', this.onPointerCancel);
    this.el.addEventListener('mousedown', this.onMouseDown);
    this.el.addEventListener('auxclick', this.onAuxClick);
    this.el.addEventListener('dragstart', this.onDragStart);
    this.el.addEventListener('contextmenu', this.onContextMenu);
    this.el.addEventListener('wheel', this.onWheel, { passive: false });

    this.win.addEventListener('keydown', this.onKeyDown);
    this.win.addEventListener('keyup', this.onKeyUp);
    this.win.addEventListener('blur', this.onWindowBlur);
  }

  destroy(): void {
    this.resetDrag(false);
    this.clearContextMenuSuppression();
    this.clickSuppressor.disarm(this.win);
    this.el.removeEventListener('pointerdown', this.onPointerDown);
    this.el.removeEventListener('pointermove', this.onPointerMove);
    this.el.removeEventListener('pointerup', this.onPointerUp);
    this.el.removeEventListener('pointercancel', this.onPointerCancel);
    this.el.removeEventListener('mousedown', this.onMouseDown);
    this.el.removeEventListener('auxclick', this.onAuxClick);
    this.el.removeEventListener('dragstart', this.onDragStart);
    this.el.removeEventListener('contextmenu', this.onContextMenu);
    this.el.removeEventListener('wheel', this.onWheel);

    this.win.removeEventListener('keydown', this.onKeyDown);
    this.win.removeEventListener('keyup', this.onKeyUp);
    this.win.removeEventListener('blur', this.onWindowBlur);
  }

  private armContextMenuSuppression(): void {
    this.clearContextMenuSuppression();
    this.suppressNextContextMenu = true;
    this.contextMenuDisarmTimer = this.win.setTimeout(
      () => this.clearContextMenuSuppression(),
      0,
    );
  }

  private clearContextMenuSuppression(): void {
    this.suppressNextContextMenu = false;
    if (this.contextMenuDisarmTimer !== null) {
      this.win.clearTimeout(this.contextMenuDisarmTimer);
      this.contextMenuDisarmTimer = null;
    }
  }

  private lockCursor(cursor: string): void {
    const root = this.el.ownerDocument.documentElement;
    if (this.prevRootCursor === null) {
      this.prevRootCursor = root.style.cursor;
    }
    root.style.cursor = cursor;
  }

  private unlockCursor(): void {
    if (this.prevRootCursor !== null) {
      this.el.ownerDocument.documentElement.style.cursor = this.prevRootCursor;
      this.prevRootCursor = null;
    }
  }

  /** Chord-safe suppression of Windows/Linux middle-click autoscroll + double-click text highlight. */
  private readonly onMouseDown = (ev: MouseEvent): void => {
    if (ev.button === 1 && this.opts.enableMiddleDragPan) {
      ev.preventDefault();
    } else if (ev.button === 0 && ev.detail > 1) {
      ev.preventDefault();
    }
  };

  /** Prevents Linux X11/Wayland primary-selection paste & link new-tab open on middle-button pan. */
  private readonly onAuxClick = (ev: MouseEvent): void => {
    if (ev.button === 1 && this.opts.enableMiddleDragPan) {
      ev.preventDefault();
    }
  };

  private readonly onDragStart = (ev: DragEvent): void => {
    ev.preventDefault();
  };

  private readonly onContextMenu = (ev: MouseEvent): void => {
    if (!this.opts.enableRightDragRotate) return;
    // On macOS/Linux contextmenu fires on mousedown before drag movement can be measured;
    // on Windows it fires after mouseup/pointerup, so suppressNextContextMenu bridges the gap.
    if (
      this.opts.suppressNativeContextMenuOnDown ||
      this.exceededSlop ||
      this.suppressNextContextMenu
    ) {
      ev.preventDefault();
      this.clearContextMenuSuppression();
    }
  };

  private readonly onKeyDown = (ev: KeyboardEvent): void => {
    if (!this.opts.enableSpaceHandPan || ev.code !== 'Space') return;
    if (isEditableTarget(ev.target)) return;
    ev.preventDefault(); // Prevent page jump while engaging hand tool
    if (!this.spaceHeld) {
      this.spaceHeld = true;
      if (this.activeMode === 'none') {
        this.lockCursor('grab');
      }
    }
  };

  private readonly onKeyUp = (ev: KeyboardEvent): void => {
    if (ev.code === 'Space' && this.spaceHeld) {
      this.spaceHeld = false;
      if (this.activeMode === 'none') {
        this.unlockCursor();
      }
    }
  };

  private readonly onWindowBlur = (): void => {
    this.spaceHeld = false;
    this.resetDrag(false);
  };

  private resolveDragMode(ev: PointerEvent): ActiveDragMode {
    const kind = normalizePointerKind(ev.pointerType);
    if (kind === 'touch') {
      return this.opts.enableLeftDragPan ? 'pan' : 'none';
    }
    if (ev.button === 1 && this.opts.enableMiddleDragPan) {
      return 'pan';
    }
    if (ev.button === 2 && this.opts.enableRightDragRotate) {
      return 'rotate-pitch';
    }
    if (ev.button === 0) {
      if (this.opts.enableSpaceHandPan && this.spaceHeld) {
        return 'pan';
      }
      if (ev.ctrlKey && this.opts.enableCtrlLeftDragRotate) {
        return 'rotate-pitch';
      }
      if (this.opts.enableLeftDragPan && !ev.ctrlKey) {
        return 'pan';
      }
    }
    return 'none';
  }

  private readonly onPointerDown = (ev: PointerEvent): void => {
    if (!ev.isPrimary || this.activePointerId !== null) return;
    const mode = this.resolveDragMode(ev);
    if (mode === 'none') return;

    const kinematics = resolvePointerKinematics(ev.pointerType);
    this.activePointerId = ev.pointerId;
    this.activeMode = mode;
    this.activeButton = ev.button;
    this.startX = ev.clientX;
    this.startY = ev.clientY;
    this.lastX = ev.clientX;
    this.lastY = ev.clientY;
    this.slopPx = kinematics.dragSlopPx;
    this.exceededSlop = false;

    try {
      this.el.setPointerCapture(ev.pointerId);
    } catch {
      // Synthetic or detached targets may reject capture; fall back gracefully.
    }
  };

  private readonly onPointerMove = (ev: PointerEvent): void => {
    if (ev.pointerId !== this.activePointerId || this.activeMode === 'none') return;

    // Guard against missed pointerup outside window/OS menu (buttons === 0 on mouse).
    if (normalizePointerKind(ev.pointerType) === 'mouse' && ev.buttons === 0) {
      this.resetDrag(false);
      return;
    }

    const samples = downsampleCoalescedEvents(ev, 4);
    for (const sample of samples) {
      if (!this.exceededSlop) {
        const dist = Math.hypot(sample.clientX - this.startX, sample.clientY - this.startY);
        if (dist <= this.slopPx) continue;
        this.exceededSlop = true;
        this.lastX = sample.clientX;
        this.lastY = sample.clientY;
        this.lockCursor(this.activeMode === 'pan' ? 'grabbing' : 'move');
        continue;
      }

      const dx = sample.clientX - this.lastX;
      const dy = sample.clientY - this.lastY;
      this.lastX = sample.clientX;
      this.lastY = sample.clientY;

      if (dx === 0 && dy === 0) continue;

      if (this.activeMode === 'pan') {
        this.opts.callbacks.onPan?.(dx, dy, sample);
      } else if (this.activeMode === 'rotate-pitch') {
        this.opts.callbacks.onRotatePitch?.(
          dx * this.opts.rotateDegPerPx,
          dy * this.opts.pitchDegPerPx,
          sample,
        );
      }
    }
  };

  private readonly onPointerUp = (ev: PointerEvent): void => {
    if (ev.pointerId !== this.activePointerId) return;

    const wasRightDrag = this.activeButton === 2 && this.exceededSlop;
    const wasRightStationary =
      this.activeButton === 2 &&
      !this.exceededSlop &&
      this.opts.suppressNativeContextMenuOnDown;
    const shouldSuppressClick = this.exceededSlop && this.activeButton === 0;

    this.resetDrag(shouldSuppressClick);

    if (wasRightDrag) {
      this.armContextMenuSuppression();
    } else if (wasRightStationary) {
      this.opts.callbacks.onCustomContextMenu?.(ev);
    }
  };

  private readonly onPointerCancel = (ev: PointerEvent): void => {
    if (ev.pointerId !== this.activePointerId) return;
    this.resetDrag(false);
  };

  private readonly onWheel = (ev: WheelEvent): void => {
    const norm = normalizeShiftWheel(ev);
    if (norm.isPinchZoom && this.opts.callbacks.onWheelZoom) {
      if (ev.cancelable) ev.preventDefault();
      this.opts.callbacks.onWheelZoom(norm.deltaY, ev);
      return;
    }
    if (this.opts.callbacks.onWheelPan) {
      if (ev.cancelable) ev.preventDefault();
      this.opts.callbacks.onWheelPan(norm.deltaX, norm.deltaY, ev);
    }
  };

  private resetDrag(armClickSuppression: boolean): void {
    if (this.activePointerId !== null) {
      try {
        if (this.el.hasPointerCapture(this.activePointerId)) {
          this.el.releasePointerCapture(this.activePointerId);
        }
      } catch {
        // Ignore if element was detached mid-drag.
      }
    }
    this.activePointerId = null;
    this.activeMode = 'none';
    this.activeButton = -1;
    this.exceededSlop = false;

    if (this.spaceHeld) {
      this.lockCursor('grab');
    } else {
      this.unlockCursor();
    }

    if (armClickSuppression) {
      this.clickSuppressor.arm(this.win);
    }
  }
}
```

---

## 33.6 Workaround Matrix & Cross-Device Verification Tests

### 33.6.1 Workaround Triage Matrix (`WM01`–`WM14`)

| ID | Quirk / Cross-Device Hazard | Affected Engines & Platforms | Status | Minimal Verified Fix | Test Tier |
| --- | --- | --- | --- | --- | --- |
| **`WM01`** | Sticky global `isTouchDevice` / `'ontouchstart' in window` locks out mouse or bloats mouse slop on 2-in-1s | Windows Surface, ChromeOS, iPadOS+mouse, Android Desktop/DeX | **`MUST WORKAROUND`** | Branch **per-event** on `ev.pointerType`; never persist global touch/mouse booleans (WCAG 2.2 SC 2.5.6). | **Tier 1 (Unit)** + **Tier 4 (2-in-1 Hardware)** |
| **`WM02`** | Trusted `click` still fires after desktop mouse drag (`> slop`), even when `pointerdown.preventDefault()` was called (`pointer_event_manager.cc:1387`, `mouse_event_manager.cc:390`) | **All** desktop browsers (Blink, WebKit, Gecko) | **`MUST WORKAROUND`** | Capture-phase `window` `click` suppressor armed on `pointerup` when `exceededSlop`, disarmed via **`setTimeout(..., 0)`**, ignoring `ev.detail === 0 && !ev.pointerType` virtual clicks. | **Tier 2 (CDP / Playwright)** |
| **`WM03`** | Lingering post-drag `preventClick` boolean swallows next keyboard `Enter`/`Space` or unrelated click when mouse is released off-target (Embla `DragHandler.ts:181, 210`) | All desktop browsers | **`MUST WORKAROUND`** | Always pair capture `click` suppression with a `setTimeout(..., 0)` auto-disarm (`PostDragClickSuppressor`, `§33.5`). | **Tier 1 (Unit)** + **Tier 2 (CDP)** |
| **`WM04`** | Middle-click autoscroll (Win/Linux) hijacks middle-drag canvas pan; chorded middle press bypasses `pointerdown.preventDefault()` (`node.cc:3843`, `AutoScrollChild.sys.mjs:382`) | Blink & Gecko on Windows & Linux | **`MUST WORKAROUND`** | Attach `mousedown` (`if (e.button === 1) e.preventDefault()`) **and** `auxclick` (`if (e.button === 1) e.preventDefault()`) to block autoscroll + Linux primary-selection paste + new-tab link open. | **Tier 3 (WebDriver / BiDi Win+Linux)** |
| **`WM05`** | `Shift + Wheel` double-swap trap: AppKit swaps `deltaY → deltaX` pre-DOM on macOS (`PlatformEventFactoryMac.mm:679`), whereas Blink/Gecko Win/Linux deliver `deltaX === 0, deltaY !== 0` (`mouse_wheel_event_queue.cc:152`, `EventStateManager.h:855`) | macOS vs. Windows/Linux across Blink, Gecko, WebKit | **`MUST WORKAROUND`** | Swap `deltaY → deltaX` **only** when `e.shiftKey && Math.abs(deltaX) === 0 && Math.abs(deltaY) > 0` (`normalizeShiftWheel`). | **Tier 1 (Unit)** + **Tier 3 (macOS + Win WebDriver)** |
| **`WM06`** | Right-drag rotate triggers OS `contextmenu` on `mousedown` on macOS & Linux (`mouse.ts:101-102`), stealing mouse grab before `1 px` of movement | macOS & Linux (Blink, WebKit, Gecko) | **`MUST WORKAROUND`** | Suppress `contextmenu` unconditionally on macOS/Linux when right-drag rotate is active and emit custom menu on stationary `pointerup` (`<= slop`); also expose `Ctrl + Left-Drag`. | **Tier 3 (macOS + Win WebDriver)** |
| **`WM07`** | macOS `Ctrl + Left-Click` triggers `contextmenu` & suppresses `click` (`mouse_event_manager.cc:385-387`) | macOS Blink, WebKit, Gecko | **`MUST WORKAROUND`** | Exclude `ev.ctrlKey` from plain left-drag pan (`!ev.ctrlKey`, MapLibre `mouse.ts:61`) and map `Ctrl + Left-Drag` cleanly to rotate/secondary drag. | **Tier 3 (macOS WebDriver)** |
| **`WM08`** | Native HTML5 DnD (`<a>`/`<img>`) and text selection hijack custom left-drag on desktop (`EventHandler.h:135-139`) | All desktop browsers | **`MUST WORKAROUND`** | Call `dragstart.preventDefault()`, apply `user-select: none` during active drag, and call `mousedown.preventDefault()` when `ev.detail > 1` on rapid-click controls. | **Tier 2 (CDP / Playwright)** |
| **`WM09`** | Mouse X1 (`button: 3`) & X2 (`button: 4`) navigate history on unconsumed `mouseup` — `auxclick.preventDefault()` is too late! (`web_contents_impl.cc:5064`, Firefox 162 `nsWindow.cpp:5572`) | Chromium Desktop + **Firefox 162+ (Dec 2026)** | **`OPT-IN / DESKTOP`** | Only for fullscreen games/pro canvases: call `mouseup.preventDefault()` (and `pointerup.preventDefault()`) for `button === 3 \|\| button === 4`. Never block on normal pages! | **Tier 3 (WebDriver)** + **Tier 4 (5-Button Mouse)** |
| **`WM10`** | iOS Safari fires duplicate `pointerenter(pointerType: "mouse")` immediately after `pointerup(touch)` ([WebKit Bug 214609](https://bugs.webkit.org/show_bug.cgi?id=214609)) | iOS / iPadOS Safari (`WebKit`) | **`MUST WORKAROUND`** | Gate JS hover listeners with a `500 ms` post-touch-`pointerup` hover ignore guard (React Aria `useHover.ts:55`) without blocking real `pointerdown`/`click`! | **Tier 4 (Real iOS/iPadOS)** |
| **`WM11`** | `1000–8000 Hz` gaming mice flood `getCoalescedEvents()` (`16–133` events/frame) and explode finite-difference velocity (`1 px / 0.125 ms = 8000 px/s`) | Windows/Linux/macOS desktop with high-Hz mice | **`MUST WORKAROUND`** | Downsample `getCoalescedEvents()` to `<= 250 Hz` (`4 ms`, preserving final sample) and compute fling velocity exclusively via windowed `LSQ2`/`Impulse` (`60–100 ms`). | **Tier 1 (Unit)** + **Tier 4 (High-Hz Mouse)** |
| **`WM12`** | `cursor: grabbing` flickers back to `pointer`/`default` over child elements during fast drags | All desktop browsers | **`OPT-IN / DESKTOP`** | Lock cursor on `document.documentElement` during active drag and restore unconditionally on `pointerup`, `pointercancel`, and `window.blur`. | **Tier 2 (CDP / Playwright)** |
| **`WM13`** | Using `InputDeviceCapabilities.firesTouchEvents` as cross-browser touch detector | Firefox (`false`) & Safari (`false`) (`BCD@e80a913a`) | **`DROP (LEGACY)`** | Replace with `PointerEvent.pointerType` (universal, including on `click`/`auxclick` in Chrome 92+, Firefox 129+, Safari 18.2+). | **Tier 1 (Unit)** |
| **`WM14`** | `2000–2500 ms` flat coordinate/time ghost-click mutes (Hammer v2 `touchmouse.js`, CodeMirror `input.ts:527`) drop genuine mouse clicks after touch on 2-in-1s | Hybrid 2-in-1 laptops/tablets | **`DROP (LEGACY)`** | Remove dual `touch*`+`mouse*` listeners in favor of unified Pointer Events; retain only scoped iOS hover guard (`WM10`). | **Tier 4 (2-in-1 Hardware)** |

### 33.6.2 Cross-Device Verification Test Suite (`TM01`–`TM12`)

| Test ID | Scenario | Exact Assertions | Test Tier |
| --- | --- | --- | --- |
| **`TM01`** | **Mid-session hybrid switching (SC 2.5.6)** | Dispatch `pointerdown/move/up(touch)` (`12 px` drag), wait `100 ms`, then dispatch `pointerdown/move/up(mouse)` (`5 px` drag) on the same instance. Touch drag activates after `10 px` slop; mouse drag activates after `4 px` slop with **zero** dropped events and **zero** `2000 ms` mute delay. | **Tier 1 (Unit)** & **Tier 4 (Surface/Chromebook)** |
| **`TM02`** | **Post-drag click suppression (on-target release)** | Mouse `pointerdown(button: 0)` on an `<a href="#nav">` inside draggable container → `pointermove` `+25 px` → `pointerup` over same `<a>` → trusted `click(detail: 1)`. Assert `click` is `defaultPrevented`, navigation does NOT fire, and `onPan` received `21 px` post-slop delta. | **Tier 2 (Playwright / CDP)** |
| **`TM03`** | **Post-drag click suppressor off-target disarm** | Mouse drag `+30 px` → release `pointerup` *outside* window (no `click` emitted) → await `setTimeout(0)` → send keyboard `Enter` (`click(detail: 0)`) or click an adjacent `<button>`. Assert the subsequent click is **NOT** swallowed. | **Tier 1 (Unit)** & **Tier 2 (Playwright)** |
| **`TM04`** | **Micro-click within mouse slop (`<= 4 px`)** | Mouse `pointerdown` → `pointermove` `3 px` → `pointerup` → `click`. Assert drag does **not** activate, `onPan` is never called, and native `click` fires normally. | **Tier 1 (Unit)** |
| **`TM05`** | **Chorded middle-button autoscroll suppression** | On Windows/Linux Chromium & Firefox, hold `button: 0` then press `button: 1` (chorded — no `pointerdown` fires!), drag `40 px`, release. Assert `mousedown(button: 1)` is `defaultPrevented`, autoscroll icon never appears, and `auxclick` does not paste Linux primary selection. | **Tier 3 (WebDriver Win+Linux)** |
| **`TM06`** | **`Space + Left-Drag` hand tool + editable-field safety** | Focus `<input>`, press `Space`: assert `' '` is typed and pan mode does NOT engage. Blur `<input>`, hold `Space` + left-drag `50 px`: assert `onPan` fires and root cursor locks to `grabbing`; trigger `window.blur`: assert `spaceHeld` clears and cursor unlocks. | **Tier 2 (Playwright)** |
| **`TM07`** | **Right-drag rotate & stationary right-click menu** | On macOS & Windows: **(a)** right-drag `40 px` → assert `onRotatePitch` fires and native `contextmenu` is suppressed; **(b)** right-click with `1 px` movement → assert Windows opens native menu (or custom callback on macOS/Linux when `suppressNativeContextMenuOnDown: true`). | **Tier 3 (WebDriver macOS+Win)** |
| **`TM08`** | **`Shift + Wheel` cross-OS no-double-swap** | Feed **(a)** Win/Linux payload `{ shiftKey: true, deltaX: 0, deltaY: 120 }` → assert `{ deltaX: 120, deltaY: 0, horizontalizedByShift: true }`; **(b)** macOS AppKit payload `{ shiftKey: true, deltaX: 120, deltaY: 0 }` → assert `{ deltaX: 120, deltaY: 0, horizontalizedByShift: false }`; **(c)** `deltaMode: 1` (`DOM_DELTA_LINE`, `deltaY: 3`) → assert `deltaX: 48` (`3 × 16`). | **Tier 1 (Unit)** & **Tier 3 (macOS+Win)** |
| **`TM09`** | **HTML5 DnD & double-click selection suppression** | Rapidly left-click (`detail: 1`, `detail: 2`) over text inside custom canvas/button and left-drag across an `<img>`/`<a>`. Assert `window.getSelection().toString() === ""` and `dragstart` is `defaultPrevented`. | **Tier 2 (Playwright)** |
| **`TM10`** | **X1/X2 mouse side-button navigation guard** | In Chromium and Firefox 162+, navigate to Page B from Page A; dispatch/press X1 (`button: 3`) with `mouseup.preventDefault()` active vs. inactive. Assert `location.href` stays on Page B when prevented and returns to Page A when unprevented; verify `auxclick.preventDefault()` alone does NOT block navigation. | **Tier 3 (WebDriver)** & **Tier 4 (5-Button Mouse)** |
| **`TM11`** | **`8000 Hz` coalesced burst downsampling & velocity stability** | Construct a `PointerEvent` whose `getCoalescedEvents()` returns `133` samples spaced `0.125 ms` apart (`0..16.5 ms` span) with `1 px` integer quantization jumps. Assert `downsampleCoalescedEvents(ev, 4)` returns `6` samples (`t = 0, 4, 8, 12, 16, 16.5 ms`) including exact `[0]` and `[132]`, and windowed velocity stays within `±5%` of true hand speed (no `8000 px/s` spike). | **Tier 1 (Unit)** |
| **`TM12`** | **iPadOS + Magic Keyboard / Bluetooth Mouse hybrid check** | Tap a hover-card button with finger (verify no sticky hover after `500 ms` WebKit Bug 214609 window), then hover and right-click with paired mouse (verify `pointerType === "mouse"`, hover card opens cleanly, and context menu works). | **Tier 4 (Real iPadOS Device)** |
---

**Navigation:** [← Ch. 31: Trackpad Web API Mechanics, Latching & Lifecycles](./31_trackpad_web_api_mechanics_latching_and_lifecycle.md) | [Master Index](../README.md) | [Ch. 33: Assistive Technology & Screen Reader Touch Internals →](../part_1_foundations/33_assistive_technology_and_screen_reader_touch_internals.md)
