<!-- Part 5 · Browser Quirks, WebKit GestureEvent & Trackpads | Chapter 36 | Internal Section Prefix: §37 -->
> **Part 5 · Browser Quirks, WebKit GestureEvent & Trackpads · Chapter 36** *(Internal section prefix: `§37`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 37: Stylus & Pen Web Runtime Quirks (`pointerType: "pen"`), OS Handwriting Interception & Low-Latency Inking

> **Chapter Cross-References & Scope Boundary:**
> This chapter (Book Chapter 36, internal prefix `§37`) audits the **browser web-runtime layer for stylus and pen input (`pointerType: "pen"`)**—spanning hover-to-contact lifecycles, eraser and barrel buttons, `twist`/`tangentialPressure` gaps, OS handwriting interception, resting-palm `pointercancel` storms, and end-to-end low-latency inking pipelines across Blink, WebKit, and Gecko.
>
> To avoid duplicating material already verified elsewhere in this knowledge base:
> - **Physical digitizer sensing protocols (Wacom EMR, AES 2.0, Microsoft MPP 2.5, USI 2.0, Apple Pencil active electrostatic)** and stylus haptics are detailed in [Ch. 01 (`§18`)](../part_1_foundations/01_capacitive_hardware_stylus_haptics.md).
> - **Apple native UIKit/IOKit stylus internals (`UITouch.force / sin(altitudeAngle)`, `estimatedProperties`, `UIPencilInteraction`, 12 mm hover)** are audited in [Ch. 08 (`§16`)](../part_2_os_and_native_stacks/08_apple_darwin_iokit_deep_internals.md).
> - **Windows `WM_POINTER*` wire structs, USB HID Digitizers Page `0x0D`, and ChromeOS/Wayland OS layers** are covered in [Ch. 09 (`§17`)](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md); desktop touch-to-mouse synthesis and `EnableMouseInPointer` are covered in [Ch. 32 (`§33`)](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md).
> - **W3C Pointer Events Level 3 normative `spherical2tilt` / `tilt2spherical` trigonometry and compatibility mouse algorithms** are codified in [Ch. 10 (`§4`)](../part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md); **`touch-action` compositor hit-testing** is in [Ch. 11 (`§13`)](../part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md); **`1€` filter and Catmull-Rom math** are in [Ch. 02 (`§8`)](../part_1_foundations/02_math_algorithms_signal_processing.md).
> - **General Safari/Chromium/Gecko quirk catalogs** live in [Ch. 16 (`§5`)](../part_5_browser_quirks_and_trackpads/16_safari_webkit_quirks_catalog.md) and [Ch. 17 (`§6`)](../part_5_browser_quirks_and_trackpads/17_chromium_gecko_quirks_and_detectors.md), and **general palm rejection (`E8`) / secondary coalesced gaps (`#44`)** are triaged in [Ch. 25 (`§24`)](../part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md).

---

### Source Provenance & Pinned Commits (Verified December 16, 2026)

| Repository | Pinned Commit SHA | Primary Files Verified |
| --- | --- | --- |
| `chromium/chromium` | `682167ae40945e4849990c07213b2f1f7a2ce7a9` | `third_party/blink/renderer/core/events/pointer_event_factory.cc`, `third_party/blink/renderer/core/input/{pointer_event_manager.cc,touch_action_util.cc}`, `third_party/blink/renderer/core/editing/ime/stylus_writing_gesture.cc`, `third_party/blink/renderer/core/html/canvas/html_canvas_element.cc`, `third_party/blink/renderer/modules/delegated_ink/{ink.cc,delegated_ink_trail_presenter.cc,delegated_ink_trail_presenter.idl}`, `cc/input/touch_action.h`, `ui/views/win/{pen_event_processor.cc,pen_id_handler.cc}`, `ui/events/win/events_win_utils.cc`, `ui/events/blink/{blink_event_util.cc,web_input_event_builders_win.cc}`, `ui/events/android/{motion_event_android.cc,event_flags_android.cc}`, `components/input/{web_input_event_builders_android.cc,web_input_event_builders_mac.mm}`, `components/stylus_handwriting/{README.md,win/features.cc,android/java/src/org/chromium/components/stylus_handwriting/{StylusWritingController.java,AndroidStylusWritingHandler.java}}`, `ui/ozone/platform/wayland/host/wayland_tablet_tool.cc`, `ui/events/ozone/evdev/touch_filter/neural_stylus_palm_detection_filter.cc` |
| `WebKit/WebKit` | `19c724ed81a685d4ddf598927084094c77ef7331` | `Source/WebKit/UIProcess/ios/{WKTouchEventsGestureRecognizer.mm,WKMouseInteraction.mm,WKContentView.mm,WKContentViewInteraction.mm,WKScribbleController.mm,WKStylusDeviceObserver.mm}`, `Source/WebKit/Shared/ios/NativeWebTouchEventIOS.mm`, `Source/WebCore/dom/{PointerEvent.cpp,ios/PointerEventIOS.cpp}`, `Source/WebCore/page/PointerCaptureController.cpp`, `Source/WebCore/platform/mac/PlatformEventFactoryMac.mm`, `Source/WebCore/html/canvas/{CanvasRenderingContext2DSettings.idl,CanvasRenderingContext2DSettings.h,CanvasRenderingContext2DBase.cpp}`, `Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml` |
| `mozilla-firefox/firefox` | `d5a9ac171453565d163a22c112adadaaf794d8ec` | `widget/windows/{WinPointerEvents.cpp,nsWindow.cpp}`, `widget/cocoa/nsCocoaWindow.mm`, `widget/gtk/nsWindow.cpp`, `dom/events/PointerEvent.cpp` |
| `w3c/pointerevents` | `7affe62fa4332543f8b13c56292104e4e9dfa517` | `index.html` (PE L3 REC / L4 WD: `button` `5` / `buttons` `32`, barrel `2`, `twist`, `tangentialPressure`, `persistentDeviceId`, chorded buttons, hover boundary rules, `[SecureContext]` `getCoalescedEvents` & `pointerrawupdate`) |
| `WICG/ink-enhancement` | `14e2a0a583cf2b69385f6b6c48a1346da6728334` | `index.bs` (`Navigator.ink`, `Ink.requestPresenter()`, `DelegatedInkTrailPresenter.updateInkTrailStartPoint()`, `InkTrailStyle`) |
| `mdn/browser-compat-data` | `e80a913af8b5a3b1ad126ec5ea1bc325d6d2dd30` | `api/{PointerEvent,Ink,DelegatedInkTrailPresenter,Element,HTMLCanvasElement}.json` |
| `tldraw/tldraw` | `4ef85f2787670b6eaaf5e4f94786dac1bac9bd93` | `packages/editor/src/lib/hooks/{useCanvasEvents.ts,useFixSafariDoubleTapZoomPencilEvents.ts}`, `packages/editor/src/lib/utils/{pointer.ts,getPointerInfo.ts}` |
| `excalidraw/excalidraw` | `0d0121807d4ba7ec50b87f70f2cfcb9dc8817a91` | `packages/excalidraw/components/App.tsx` |

---

## Table of Contents

- [37.1 Complete Pen Web-Runtime Event Lifecycle & Hover-to-Contact Quirks](#371-complete-pen-web-runtime-event-lifecycle--hover-to-contact-quirks)
- [37.2 Eraser End (`button: 5` / `buttons: 32`), Barrel Buttons (`button: 2`), `twist`, `tangentialPressure` & Hardware Features](#372-eraser-end-button-5--buttons-32-barrel-buttons-button-2-twist-tangentialpressure--hardware-features)
- [37.3 OS Handwriting Interception & Palm-Rejection Storms During Inking](#373-os-handwriting-interception--palm-rejection-storms-during-inking)
- [37.4 Low-Latency Web Inking Pipeline: `getCoalescedEvents`, `getPredictedEvents`, `desynchronized`, `OffscreenCanvas` & WICG Ink API](#374-low-latency-web-inking-pipeline-getcoalescedevents-getpredictedevents-desynchronized-offscreencanvas--wicg-ink-api)
- [37.5 Standalone TypeScript Reference: `StylusInputNormalizer`](#375-standalone-typescript-reference-stylusinputnormalizer)
- [37.6 Workaround Triage Matrix (`WP01`–`WP12`) & Verification Test Matrix (`TP01`–`TP10`)](#376-workaround-triage-matrix-wp01wp12--verification-test-matrix-tp01tp10)

---

## 37.1 Complete Pen Web-Runtime Event Lifecycle & Hover-to-Contact Quirks

A stylus (`pointerType: "pen"`) is **neither a mouse nor a touch contact**. It sits in an awkward third regime that breaks assumptions baked into almost every mouse-first or touch-first gesture engine:

1. **Like a mouse**, an active digitizer stylus (EMR, AES, MPP, USI, Apple Pencil 2/Pro on M2/M4 iPad Pro & M2 iPad Air) hovers `10–14 mm` above the glass, dispatching `pointerover`, `pointerenter`, and `pointermove` with `buttons: 0` and `pressure: 0` long before contact occurs—and **remains hovering after `pointerup`** without firing `pointerout`/`pointerleave` until the stylus physically exits proximity.
2. **Like a touch**, a direct-display pen triggers OS scroll/pan/handwriting interception (`touch-action`, Android Stylus Handwriting, iPadOS Scribble, Windows DirectManipulation) and coexists with resting-palm capacitive contacts that emit transient `pointerType: "touch"` streams followed by abrupt `pointercancel` storms.
3. **Unlike either**, a pen carries **two physically distinct ends** (nib vs. tail eraser), **barrel side buttons** that can be pressed while hovering *or* chorded mid-stroke, and **five analog telemetry axes** (`pressure`, `tiltX`/`tiltY` ↔ `altitudeAngle`/`azimuthAngle`, `twist`, `tangentialPressure`)—whose engine-level wiring varies dramatically across OSes and browsers.

### 37.1.1 Hover → Barrel Press → Contact → Chord → Liftoff → Proximity Exit Sequence

The diagram below traces the **normative W3C PE L3 hover-capable pen lifecycle** (matched by Windows/Linux/Android Chromium and Windows/Linux Firefox) and highlights the **two critical divergences** on iPadOS Safari (`WKMouseInteraction` vs. `WKTouchEventsGestureRecognizer`) and Windows Firefox (`sLastPenDownButton` ignoring mid-stroke chords):

```mermaid
sequenceDiagram
    autonumber
    participant Stylus as "Physical Stylus"
    participant OS as "OS / Window Server"
    participant Engine as "Browser Engine (Blink / Gecko / WebKit)"
    participant DOM as "Web App DOM Target"

    Note over Stylus,DOM: Phase 1 — Hover Entry (10-14 mm above glass, no contact)
    Stylus->>OS: Enter proximity (in-range, !in-contact)
    OS->>Engine: WM_POINTERENTER / zwp_tablet_tool.proximity_in / UIHoverGestureRecognizer
    Engine->>DOM: pointerover -> pointerenter (pointerType:"pen", buttons:0, pressure:0)
    Stylus->>OS: Move while hovering
    Engine->>DOM: pointermove (button:-1, buttons:0, pressure:0, live tilt on Win/Android/Linux; 0 on iPadOS)

    Note over Stylus,DOM: Phase 2 — Barrel Button Press While Hovering (Windows / Android / Linux)
    Stylus->>OS: Press barrel button in mid-air (no tip contact)
    OS->>Engine: POINTER_FLAG_SECONDBUTTON / BTN_STYLUS2 / BUTTON_STYLUS_SECONDARY
    Engine->>DOM: pointerdown (button:2, buttons:2, pressure:0 or 0.5)
    Stylus->>OS: Release barrel button in mid-air
    Engine->>DOM: pointerup (button:2, buttons:0) + contextmenu (unless prevented)

    Note over Stylus,DOM: Phase 3 — Contact Down (Tip touches glass)
    Stylus->>OS: Nib touches glass (in-contact, pressure > 0)
    Note right of Engine: Blink/Gecko: SAME pointerId continues; iPadOS WebKit: NEW pointerId via WKTouchEventsGestureRecognizer
    Engine->>DOM: pointerdown (button:0, buttons:1, pressure:0.01..1.0)
    Note right of DOM: NO pointerover/pointerenter fired here on Blink/Gecko (already hovering)

    Note over Stylus,DOM: Phase 4 — Barrel Button Chorded Mid-Stroke
    Stylus->>OS: Press barrel button while nib remains on glass
    Engine->>DOM: pointermove (button:2, buttons:3) — NOT pointerdown
    Note right of Engine: Windows Firefox ignores mid-stroke chords (locks button to WM_POINTERDOWN)
    Stylus->>OS: Release barrel button while nib remains on glass
    Engine->>DOM: pointermove (button:2, buttons:1) — NOT pointerup

    Note over Stylus,DOM: Phase 5 — Liftoff Back Into Hover Zone
    Stylus->>OS: Lift nib off glass (stays within 10-14 mm hover range)
    Engine->>DOM: pointerup (button:0, buttons:0, pressure:0)
    Note right of Engine: Blink/Gecko: NO pointerout or pointerleave yet; iPadOS WebKit: fires pointerout+pointerleave then resumes hover on mousePointerID
    Engine->>DOM: pointermove (button:-1, buttons:0, pressure:0)

    Note over Stylus,DOM: Phase 6 — Exit Proximity (>14 mm away from digitizer)
    Stylus->>OS: Leave proximity (out-of-range)
    OS->>Engine: WM_POINTERLEAVE / proximity_out / UIHoverGestureRecognizer Ended
    Engine->>DOM: pointerout -> pointerleave (buttons:0, pressure:0)
```

### 37.1.2 Live 3-Engine Source Audit of `pointerType: "pen"` Mapping

Auditing all three browser engines at December 2026 HEAD exposes subtle architectural divergences that directly govern how web apps observe pen events:

#### A. Blink / Chromium (`chromium/chromium@682167ae40`)

1. **DOM `PointerEvent` Construction (`PointerEventFactory`)**:
   - In [`third_party/blink/renderer/core/events/pointer_event_factory.cc:143-159`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/events/pointer_event_factory.cc#L143-L159), both `WebPointerProperties::PointerType::kPen` and `kEraser` serialize to `pointerType === "pen"` (with an explicit `TODO(mustaq): Fix when the spec starts supporting hovering erasers. See spec https://github.com/w3c/pointerevents/issues/134`).
   - **Pressure normalization** ([`pointer_event_factory.cc:65-72, 127-128`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/events/pointer_event_factory.cc#L65-L72)): `GetPointerEventPressure(force, buttons)` returns **`0`** whenever `buttons === 0` (hovering), **`0.5`** whenever `std::isnan(force)` while `buttons !== 0`, and `force` otherwise.
   - **Spherical angle derivation** ([`pointer_event_factory.cc:129-138`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/events/pointer_event_factory.cc#L129-L138)): Blink stores `tilt_x` and `tilt_y` internally on `WebPointerProperties`, rounds them for `tiltX`/`tiltY`, and computes `altitudeAngle` and `azimuthAngle` via `TiltToSpherical` from the unrounded float `tilt_x`/`tilt_y`! It also copies `tangential_pressure` and `twist` verbatim.
   - **Hovering vs. non-hovering `pointerup` boundary dispatch** ([`third_party/blink/renderer/core/input/pointer_event_manager.cc:728-742`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/input/pointer_event_manager.cc#L728-L742)): On `pointerup` or `pointercancel`, Blink checks `if (!hovering)` before synthesizing `pointerout`/`pointerleave` and removing the `pointerId`. Because hovering pens set `hovering = true` on `pointerup`, `pointerout`/`pointerleave` are **suppressed** until the pen actually leaves digitizer proximity.
   - **Chorded button synthesis** ([`pointer_event_factory.cc:334-341`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/events/pointer_event_factory.cc#L334-L341)): If a `kPointerDown` arrives while another button bit is already set (`(buttons & ~ButtonToButtonsBitfield(button)) != 0`), or `kPointerUp` arrives while `buttons != 0`, Blink rewrites the DOM event type from `pointerdown`/`pointerup` to **`pointermove`**, keeping `button` equal to the button that just transitioned.

2. **Windows (`PenEventProcessor` + `PenIdHandler`)**:
   - In [`ui/views/win/pen_event_processor.cc:40-128`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/views/win/pen_event_processor.cc#L40-L128), Chromium reads `POINTER_PEN_INFO` from `WM_POINTER*`:
     - `pressure = pointer_pen_info.pressure / 1024.0f` (`[0, 1024]` → `[0, 1]`), `rotation_angle = pointer_pen_info.rotation` (`[0, 359]`), `tilt_x = pointer_pen_info.tiltX`, `tilt_y = pointer_pen_info.tiltY`, and **`tangential_pressure = 0.0f`** (Win32 `POINTER_PEN_INFO` lacks a tangential pressure field!).
     - **Dual-route dispatch quirk** ([`pen_event_processor.cc:90-127`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/views/win/pen_event_processor.cc#L90-L127)): When Windows DirectManipulation is enabled (default), Chromium routes pen strokes with **tip-only contact** (no `POINTER_FLAG_SECONDBUTTON`..`FIFTHBUTTON` depressed on contact) through `GenerateTouchEvent` (setting `event->set_hovering(event_type == kTouchReleased)` at line `241` so liftoff stays hovering!), whereas hovering motion OR strokes started with a barrel button pressed are routed through `GenerateMouseEvent`!
     - **`PEN_FLAG_ERASER` disappearance on `WM_POINTERUP`** ([`pen_event_processor.cc:52-64`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/views/win/pen_event_processor.cc#L52-L64)): Windows clears `PEN_FLAG_ERASER` on `WM_POINTERUP`, so Chromium caches `eraser_pointer_id_` to preserve `EventPointerType::kEraser` on release.
     - **Hardware `persistentDeviceId`** ([`ui/views/win/pen_id_handler.cc:64, 82-119`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/views/win/pen_id_handler.cc#L64-L119)): Queries WinRT `IPenDeviceStatics::GetFromPointerId` (requiring Windows 10 build `19041.1503+`); if the pen hardware lacks a `PenDevice` GUID, returns `std::nullopt` → Blink maps `-1` to `persistentDeviceId: 0` ([`pointer_event_factory.cc:762-767`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/events/pointer_event_factory.cc#L762-L767)).

3. **Android (`MotionEventAndroid` + `blink_event_util.cc`)**:
   - In [`ui/events/blink/blink_event_util.cc:123-128, 152-169, 720-749`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/events/blink/blink_event_util.cc#L152-L169) and [`ui/events/android/event_flags_android.cc:88-93`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/events/android/event_flags_android.cc#L88-L93):
     - `ToolType::STYLUS` → `kPen`, `ToolType::ERASER` → `kEraser`.
     - **Two major Android Chromium surprises**:
       1. `MotionEventAndroid::GetTwist()` ([`ui/events/android/motion_event_android.cc:395-397`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/events/android/motion_event_android.cc#L395-L397)) is **hardcoded `return 0.f;`**.
       2. `SetWebPointerPropertiesFromMotionEventData` ([`blink_event_util.cc:734-745`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/events/blink/blink_event_util.cc#L734-L745)) checks `if (tool_type == MotionEvent::ToolType::STYLUS)`—NOT `ERASER`—so Android Chromium **zeroes `tiltX`, `tiltY`, `twist`, and `tangentialPressure` whenever the eraser end is used**!
       3. `BUTTON_STYLUS_PRIMARY` maps to **`kLeft` (`button: 0` / `EF_LEFT_MOUSE_BUTTON`)**, whereas `BUTTON_STYLUS_SECONDARY` maps to **`kRight` (`button: 2` / `EF_RIGHT_MOUSE_BUTTON`)**!

4. **macOS & Linux Wayland Ozone**:
   - **macOS** ([`components/input/web_input_event_builders_mac.mm:414-460`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/components/input/web_input_event_builders_mac.mm#L414-L460)): Reads `NSEventSubtypeTabletPoint` (`pressure`, `tilt.x * 90`, `([view isFlipped] ? 1.0 : -1.0) * tilt.y * 90`, `tangentialPressure`, `rotation % 360`), **and explicitly disables multi-pen** (`id = 0` because macOS `NSEventTypeMouseEntered`/`Exited` omit `deviceID`).
   - **Linux Wayland Ozone** ([`ui/ozone/platform/wayland/host/wayland_tablet_tool.cc:29-57, 339-380`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/ozone/platform/wayland/host/wayland_tablet_tool.cc#L29-L57)): Binds `zwp_tablet_tool_v2` directly—mapping `TYPE_ERASER` → `kEraser`, `pressure / 65535.f`, `tilt_x`/`tilt_y`, `rotation` → `twist`, `slider / 32767.f` → `tangential_pressure`, and mapping **`BTN_STYLUS` → `EF_MIDDLE_MOUSE_BUTTON` (`button: 1`)** and **`BTN_STYLUS2` → `EF_RIGHT_MOUSE_BUTTON` (`button: 2`)**!

#### B. WebKit / Safari (`WebKit/WebKit@19c724ed81`)

Live WebKit HEAD reveals **four non-obvious architectural realities** for Apple Pencil on iPadOS and Wacom tablets on macOS:

1. **Split Hover (`WKMouseInteraction`) vs. Contact (`WKTouchEventsGestureRecognizer`) Pipeline on iPadOS**:
   - **Hover**: [`Source/WebKit/UIProcess/ios/WKMouseInteraction.mm:135-170, 249-329, 364-409`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/UIProcess/ios/WKMouseInteraction.mm#L159-L170) installs a dedicated `UIHoverGestureRecognizer` (`_pencilHoverGestureRecognizer`, named `"WKPencilHover"`, `allowedTouchTypes: @[ @(UITouchTypePencil) ]`). When `#if ENABLE(PENCIL_HOVER)` is active, `pointerType(UITouchTypePencil)` returns `"pen"`, and `_hoverGestureRecognized:` constructs a `WebKit::NativeWebMouseEvent` (lines `314-328`) that carries **coordinates and modifiers ONLY—no `altitudeAngle`, `azimuthAngle`, `tiltX`/`tiltY`, `twist`, or `zOffset`!** Consequently, hovering Apple Pencil in Safari reports `tiltX: 0, tiltY: 0, altitudeAngle: π/2, azimuthAngle: 0, twist: 0` on `mousePointerID`.
   - **Contact Down**: Touching glass enters [`Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm:163-172, 360-369`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm#L360-L369), assigning a **fresh incrementing `nextTouchIdentifier()` (`pointerId`)** and populating `WKTouchPointType::Stylus`, `force / maximumPossibleForce`, `altitudeAngle`, `azimuthAngle`, and `rollAngle` (via `rollAngleOrDefault`).
   - **Contact Up**: [`Source/WebCore/page/PointerCaptureController.cpp:360-399`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/page/PointerCaptureController.cpp#L360-L399) dispatches `pointerup` from `dispatchEventForTouchAtIndex` and **unconditionally fires `pointerout` + `pointerleave`** for that touch `pointerId` (even though Apple Pencil is hover-capable!), after which `_pencilHoverGestureRecognizer` resumes hovering on the `NativeWebMouseEvent` `pointerId`!
2. **Apple Pencil Pro `rollAngle` → `PointerEvent.twist` Is Implemented Behind an Unstable Flag (`defaultValue: false`)**:
   - [`Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml:2534-2541`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml#L2534-L2541) defines `ExposeRollAngleAsTwistEnabled` (`status: unstable`, `condition: HAVE(UITOUCH_ROLLANGLE)`, **`defaultValue: false`**).
   - [`WKContentView.mm:1282-1285`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/UIProcess/ios/WKContentView.mm#L1282-L1285) exposes `- (BOOL)_shouldExposeRollAngleAsTwist`, which [`WKTouchEventsGestureRecognizer.mm:241-251, 275, 364`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm#L241-L251) passes to `rollAngleOrDefault(touch, shouldReadRollAngle)` (falling back to `defaultRollAngle = std::numbers::pi`).
   - [`Source/WebCore/dom/ios/PointerEventIOS.cpp:123-133`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/dom/ios/PointerEventIOS.cpp#L123-L133) converts radians `[-π, π)` to clockwise degrees `[0°, 359°]` via `m_twist = std::floor(180 - rad2deg(event.twistAtIndex(index)))` (so `π → 0°`), and computes `tiltX`/`tiltY` from `altitudeAngle`/`azimuthAngle` via `PointerEvent::tiltFromAngle` ([`Source/WebCore/dom/PointerEvent.cpp:129-135`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/dom/PointerEvent.cpp#L129-L135)).
   - *Implication*: Until Apple flips `ExposeRollAngleAsTwistEnabled` to `true` in a Safari release, production Safari users on M4 iPad Pro + Apple Pencil Pro receive `twist === 0` unless they toggle the WebKit feature flag manually!
3. **Dynamic Stylus Presence & Media Queries (`WKStylusDeviceObserver`)**:
   - [`Source/WebKit/UIProcess/ios/WKStylusDeviceObserver.mm:56-126`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/UIProcess/ios/WKStylusDeviceObserver.mm#L56-L126) KVO-observes `UIScribbleInteraction.isPencilInputExpected` and notifies the WebProcess ([`WebPageIOS.mm:3759-3789`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/WebProcess/WebPage/ios/WebPageIOS.mm#L3759-L3789)), dynamically enabling `@media (any-pointer: fine)` when an Apple Pencil has recently been active.
4. **macOS Safari Wacom / Tablet Gap**:
   - [`Source/WebCore/platform/mac/PlatformEventFactoryMac.mm`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/platform/mac/PlatformEventFactoryMac.mm) contains **zero** `NSEventSubtypeTabletPoint` / `NSEventSubtypeTabletProximity` handling—Wacom/Huion pens on macOS Safari arrive as plain **`pointerType: "mouse"`** with `pressure: 0.5`, `tiltX: 0`, `tiltY: 0`, `twist: 0`, and `tangentialPressure: 0`!

#### C. Gecko / Firefox (`mozilla-firefox/firefox@d5a9ac1714`)

1. **Windows (`WinPointerEvents.cpp` + `widget/windows/nsWindow.cpp`)**:
   - [`widget/windows/WinPointerEvents.cpp:65-75`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/widget/windows/WinPointerEvents.cpp#L65-L75) routes `WM_POINTER*` for `PT_PEN` into [`widget/windows/nsWindow.cpp:8263-8455`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/widget/windows/nsWindow.cpp#L8263-L8455).
   - **Three critical Windows Firefox quirks directly in `nsWindow.cpp`**:
     - `PenFlagsToMouseButton` (lines `8263-8272`) checks `PEN_FLAG_BARREL` → `eSecondary` (`button: 2`), then `PEN_FLAG_ERASER` → `eEraser` (`button: 5`), else `ePrimary` (`button: 0`). It does **not** inspect `PEN_FLAG_INVERTED` during hover.
     - **No chorded pen buttons** (lines `8377-8400`): `// We don't support chorded buttons for pen. Keep the button at WM_POINTERDOWN.` (`static mozilla::MouseButton sLastPenDownButton`). Pressing or releasing the barrel button *after* `WM_POINTERDOWN` is completely ignored for the entire stroke!
     - **`SM_CXDRAG` / `SM_CYDRAG` stroke-start deadzone** (lines `8368-8422`): Between `WM_POINTERDOWN` and `WM_POINTERUP`, Gecko **suppresses `eMouseMove` (`pointermove`)** whenever `|Δx| < GetSystemMetrics(SM_CXDRAG)` and `|Δy| < GetSystemMetrics(SM_CYDRAG)` (`4×4` device px by default) to avoid resetting double-click tracking—causing micro-strokes or tiny calligraphy serifs on Windows Firefox to lose their initial `pointermove` frames!
2. **macOS (`widget/cocoa/nsCocoaWindow.mm` — note `nsChildView.mm` was merged into `nsCocoaWindow.mm`)**:
   - [`widget/cocoa/nsCocoaWindow.mm:3595-3645`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/widget/cocoa/nsCocoaWindow.mm#L3595-L3645) handles `NSEventSubtypeTabletPoint` inside `convertCocoaTabletPointerEvent:toGeckoEvent:` whenever `sIsTabletPointerActivated` (toggled by `tabletProximity:`).
   - It populates `MOZ_SOURCE_PEN`, `pressure`, `tiltX = lround(tilt.x * 90)`, **`tiltY = lround(tilt.y * 90)` (unflipped relative to Cocoa bottom-up Y, opposite to Chromium macOS's sign flip!)**, `tangentialPressure`, and `twist = rotation mod 360`. It does **not** check `NSPointingDeviceTypeEraser`, so Wacom eraser ends on macOS Firefox report `button: 0` instead of `5`.
3. **Linux GTK / Wayland / XWayland (`widget/gtk/nsWindow.cpp`)**:
   - [`widget/gtk/nsWindow.cpp:681-735, 2619-2645, 2877-2898`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/widget/gtk/nsWindow.cpp#L681-L735) detects `GDK_SOURCE_PEN` and `GDK_SOURCE_ERASER` (mapping eraser button 1 → `MouseButton::eEraser`, `button: 5`) plus an **XWayland heuristic** (`GDK_SOURCE_TOUCHSCREEN` with both `GDK_AXIS_XTILT` and `GDK_AXIS_YTILT` → pen).
   - **GTK Quirks**: `FetchAndAdjustPenData` hardcodes `pointerId = 1` and only reads `XTILT`, `YTILT`, and `PRESSURE` (**no `twist` or `tangentialPressure`** on Linux Firefox). It also includes two live workarounds: caching `mLastMotionPressure` whenever GDK spuriously emits `0` pressure mid-stroke (lines `2621-2626`), and OR'ing `gButtonState & (GDK_BUTTON2_MASK | GDK_BUTTON3_MASK)` into `aEvent->state` because GTK omits stylus barrel buttons from motion event modifier masks (lines `2633-2639`)!

### 37.1.3 Hover-to-Contact Pitfalls & `persistentDeviceId` Reality Check

| Lifecycle / Identity Trait | W3C PE L3 Normative Spec | Chromium (`682167ae40`) | Firefox (`d5a9ac1714`) | Safari / WebKit (`19c724ed81`) |
| --- | --- | --- | --- | --- |
| **`pointerover`/`pointerenter` timing** | Fires at **hover entry** (`buttons: 0, pressure: 0`), *not* repeated on `pointerdown` | Matches spec (Win/Android/Linux/macOS) | Matches spec (Win/Linux/macOS) | Fires on hover (`WKMouseInteraction`), **then fires again** on `pointerdown` with a new touch `pointerId`! |
| **`pointerup` → `pointerout`/`pointerleave`** | Suppressed while stylus stays in `10–14 mm` hover zone (`hover` supported) | Suppressed via `if (!hovering)` (`pointer_event_manager.cc:735`, `pen_event_processor.cc:241`) | Suppressed until `WM_POINTERLEAVE` / proximity exit | **Fires `pointerout`+`pointerleave` immediately** on `pointerup` (`PointerCaptureController.cpp:377-395`) before hover resumes |
| **`pointerId` continuity (hover ↔ contact)** | Same `pointerId` while stylus remains in proximity | Continuous (same `pointerId`) on Win/Linux/Android | Continuous on Win; hardcoded `1` on Linux GTK | **Breaks across hover ↔ contact** (`mousePointerID` vs. incrementing `nextTouchIdentifier()`) |
| **`persistentDeviceId`** (MDN BCD: Chrome 128+, Firefox 141+, Safari: `false`) | Unique stable `long` per physical stylus (`0` if unavailable) | **Real per-stylus ID** on Win10 19041.1503+ (`IPenDeviceStatics`), Android `sourceDeviceId`, Wayland; `0` if unsupported | **STUBBED FOR PEN/TOUCH!** [`dom/events/PointerEvent.cpp:420-429`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/events/PointerEvent.cpp#L420-L429) returns **`1` for mouse and hardcoded `0` for ALL pen & touch events!** | **Unsupported (`undefined`)** |

> **Critical `persistentDeviceId` Caveat**: Do **not** rely on `'persistentDeviceId' in PointerEvent.prototype` as proof that dual-stylus identification works! In live Firefox HEAD (`d5a9ac1714`, shipped in Firefox 141), `PointerEvent::PersistentDeviceId()` explicitly comments `// For now the default value is reported for non-mouse based events` and returns `0` for every pen and touch contact—meaning dual-Wacom or dual-Surface pen tool assignment only works on Chromium (Windows/Android/ChromeOS) where `event.persistentDeviceId > 0`.

---

## 37.2 Eraser End (`button: 5` / `buttons: 32`), Barrel Buttons (`button: 2`), `twist`, `tangentialPressure` & Hardware Features

### 37.2.1 Complete Cross-OS × Cross-Browser Hardware Telemetry Matrix

Every cell below is verified against W3C PE L3 (`7affe62fa4`), MDN BCD (`e80a913af8`), and the pinned engine sources:

| Hardware Ecosystem | Engine / Browser | `pointerType` | Hover (`buttons: 0`) | Eraser (`button: 5` / `buttons: 32`) | Barrel Button (`button` / `buttons`) | `pressure` | `tiltX`/`tiltY` & `altitude`/`azimuth` | `twist` (`0–359°`) | `tangentialPressure` (`-1..1`) | `persistentDeviceId` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Windows Ink / Surface Pen / MPP 2.5** | Chrome / Edge | `"pen"` | Yes (live tilt) | Yes on contact (`PEN_FLAG_ERASER` + `eraser_pointer_id_` cache); `0` while hovering | `2` / `2` (`POINTER_FLAG_SECONDBUTTON`); chorded press → `pointermove` | `0..1` (`/1024`) | Both (`tilt` → `spherical`) | Yes (`rotation`) if HW supports | `0` (Win32 lacks field) | Yes (`>0`, WinRT `IPenDevice`, Win10 19041.1503+) |
| **Windows Ink / Surface Pen / MPP 2.5** | Firefox | `"pen"` | Yes (live tilt) | Yes on contact (`PEN_FLAG_ERASER`); `0` while hovering | `2` / `2` (`PEN_FLAG_BARREL`); **mid-stroke chords ignored!** | `0..1` (`/1024`) | Both (FF 131+ spherical) | Yes (`rotation`) | `0` | **`0` (hardcoded)** |
| **Wacom EMR (Windows)** | Chrome / Edge / Firefox | `"pen"` | Yes | Yes (tail eraser → `5`/`32`, if Windows Ink enabled in Wacom driver) | `2` / `2` (lower side switch) | `0..1` (4096–8192 levels) | Both | Yes (Art Pen / Pro Pen 3D) | `0` via WinInk (Wintab-only wheel not exposed by `WM_POINTER`) | Chrome: Yes if WinRT reports GUID; FF: `0` |
| **Wacom EMR (macOS)** | Chrome / Edge | `"pen"` | Yes | Partial (depends on Wacom driver `pointingDeviceType`; `kEraser` not always emitted on macOS `WebMouseEvent`) | `2` / `2` (mapped to right-click by Wacom driver) | `0..1` | Both (`tiltY` sign-flipped for Cocoa!) | Yes (`[event rotation]`) | **Yes** (`[event tangentialPressure]` on Airbrush/Art Pen!) | `0` (`id = 0` multi-pen disabled) |
| **Wacom EMR (macOS)** | Firefox | `"pen"` | Yes | **No** (`tabletProximity:` ignores `NSPointingDeviceTypeEraser`) | `2` / `2` (OS right-click) | `0..1` | Both (**`tiltY` NOT sign-flipped!**) | Yes (`[event rotation]`) | **Yes** (`[event tangentialPressure]`) | **`0`** |
| **Wacom EMR (macOS)** | Safari | **`"mouse"`!** | Yes (as mouse) | **No** (`PlatformEventFactoryMac.mm` lacks tablet subtype code) | `2` / `2` (as mouse) | `0.5` | `0` / `π/2` | `0` | `0` | `undefined` |
| **Wacom EMR (Linux Wayland)** | Chrome (Ozone) | `"pen"` | Yes | Yes (`ZWP_TABLET_TOOL_V2_TYPE_ERASER` → `5`/`32`) | **`1`/`4` (`BTN_STYLUS`)**, **`2`/`2` (`BTN_STYLUS2`)** | `0..1` (`/65535`) | Both | **Yes** (`rotation`) | **Yes** (`slider / 32767`) | Device-dependent |
| **Wacom EMR (Linux GTK/Wayland)** | Firefox | `"pen"` | Yes | Yes (`GDK_SOURCE_ERASER` → `5`/`32`) | `1`/`4` (btn 2), `2`/`2` (btn 3) via `gButtonState` workaround | `0..1` (0-glitch cached) | Both | **`0`** (not read) | **`0`** (not read) | **`0`** |
| **iPadOS Apple Pencil 2 / Pro** | Safari / WKWebView | `"pen"` | Yes on M2/M4 iPad (`WKMouseInteraction`, **0 tilt while hovering!**) | **No** (no hardware eraser; double-tap/squeeze OS-only) | **No** (no barrel button) | `0..1` (`0` on Apple Pencil USB-C!) | Both (Safari 18.2+ spherical) | **`0` default** (`ExposeRollAngleAsTwistEnabled: false`!) | `0` | `undefined` |
| **Android Samsung S-Pen / Active Stylus** | Chrome Android | `"pen"` | Yes (EMR hover) | Yes (`TOOL_TYPE_ERASER` → `5`/`32`; **tilt/twist zeroed on eraser!**) | **`0`/`1` (`BUTTON_STYLUS_PRIMARY`)**, **`2`/`2` (`BUTTON_STYLUS_SECONDARY`)** | `0..1` | Both on tip; **`0` on eraser!** | **`0`** (hardcoded in `MotionEventAndroid::GetTwist`) | `0` | Yes (`sourceDeviceId`) |
| **ChromeOS USI 2.0 Stylus** | Chrome (Ash/Ozone) | `"pen"` | Yes | Yes (USI tail eraser → `5`/`32`) | `2` / `2` (or `1` on Wayland `BTN_STYLUS`) | `0..1` (4096 levels) | Both | HW-dependent | `0` | Yes |

### 37.2.2 Eraser End (`button: 5`, `buttons: 32`) — Spec vs. Engine Reality

Per W3C Pointer Events Level 3 ([`w3c/pointerevents/index.html:394-424`](https://github.com/w3c/pointerevents/blob/7affe62fa4332543f8b13c56292104e4e9dfa517/index.html#L394-L424)):
- **`button: 5`** indicates the pen eraser button transitioned on `pointerdown`, `pointerup`, or a chorded `pointermove`.
- **`buttons: 32`** (`1 << 5`) indicates the pen eraser is currently pressed during `pointerdown` and all subsequent `pointermove` events.

**Four production traps when implementing physical-eraser switching**:
1. **Never detect eraser solely on `event.button === 5`**: During `pointermove`, W3C PE L3 sets `event.button = -1` (unchanged), while some drivers/synthetic paths emit `button: 0` with `buttons: 32`! Always test **`event.button === 5 || (event.buttons & 32) !== 0`**, AND latch the tool per `pointerId` on `pointerdown` so `pointerup` (if a platform clears `PEN_FLAG_ERASER` early) and `pointercancel` (which **always** reports `button: -1, buttons: 0`) still know to restore the user's pre-eraser brush!
   - Both **Excalidraw** ([`packages/excalidraw/components/App.tsx:7784-7835`](https://github.com/excalidraw/excalidraw/blob/0d0121807d4ba7ec50b87f70f2cfcb9dc8817a91/packages/excalidraw/components/App.tsx#L7784-L7835)) and **tldraw** ([`packages/editor/src/lib/hooks/useCanvasEvents.ts:22-24, 43, 51-58, 109-132`](https://github.com/tldraw/tldraw/blob/4ef85f2787670b6eaaf5e4f94786dac1bac9bd93/packages/editor/src/lib/hooks/useCanvasEvents.ts#L22-L58)) explicitly accept `button === 5` on `pointerdown` and record the pressed button in a per-`pointerId` map (`pointerDownButtons`) so `pointercancel` restores the prior tool cleanly.
2. **Hovering eraser cannot be distinguished before contact (`w3c/pointerevents#134`)**: In Blink ([`pointer_event_factory.cc:258-267`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/events/pointer_event_factory.cc#L258-L267)), `buttons |= kEraser` is guarded by `if (buttons != 0)`. Therefore, flipping a Surface Pen or Wacom pen upside down and hovering above the canvas still reports `pointerType: "pen", buttons: 0`—a web app **cannot** swap the hover cursor to an eraser ring until `pointerdown` fires!
3. **Android Chromium zeroes tilt while erasing**: Because [`blink_event_util.cc:734-745`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/events/blink/blink_event_util.cc#L734-L745) only copies `tilt_x`/`tilt_y` for `ToolType::STYLUS` (falling into the `else` zero-out branch for `ToolType::ERASER`), tilt-scaled wide eraser brushes collapse to `tiltX = 0, tiltY = 0` on Android!
4. **Invert-to-erase vs. button-to-erase**: Surface Slim Pen 2 (tail eraser) sets `PEN_FLAG_ERASER | PEN_FLAG_INVERTED`, whereas pens with a side-button eraser mode (Samsung S-Pen button + nib contact on certain OEMs, or Wacom side button bound to Erase) emit `TOOL_TYPE_ERASER` / `PEN_FLAG_ERASER` **without** `PEN_FLAG_INVERTED`—both unify under `button: 5` / `buttons: 32` when supported by the OS driver.

### 37.2.3 Barrel / Side Buttons (`button: 2`, `buttons: 2`) & Chorded Traps

- **Chorded mid-stroke press fires `pointermove`, NOT `pointerdown`**: Per W3C PE L3 ([`index.html:385-388`](https://github.com/w3c/pointerevents/blob/7affe62fa4332543f8b13c56292104e4e9dfa517/index.html#L385-L388)) and Blink ([`pointer_event_factory.cc:334-341`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/events/pointer_event_factory.cc#L334-L341)), holding the nib on glass (`buttons: 1`) and clicking the barrel button fires **`pointermove` with `button: 2, buttons: 3`** (`1 | 2`), followed on release by **`pointermove` with `button: 2, buttons: 1`**. Apps listening only to `pointerdown` miss mid-stroke barrel toggles entirely! (And on **Windows Firefox**, [`nsWindow.cpp:8377-8400`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/widget/windows/nsWindow.cpp#L8377-L8400) ignores mid-stroke chords completely.)
- **Hovering barrel click fires `pointerdown(button: 2)` + `contextmenu`**: Pressing the barrel button in mid-air (hovering) triggers `pointerdown(button: 2, buttons: 2)` → `pointerup(button: 2, buttons: 0)` → `contextmenu` on Windows and Android unless `contextmenu` is `preventDefault()`'d on the canvas.
- **Cross-OS barrel button numbering split**:
  - **Windows / macOS**: Primary barrel button → `button: 2` (`buttons: 2`, right-click).
  - **Android Chrome**: `BUTTON_STYLUS_PRIMARY` → **`button: 0` (`buttons: 1`, `kLeft`!)**; `BUTTON_STYLUS_SECONDARY` → **`button: 2` (`buttons: 2`, `kRight`)** ([`blink_event_util.cc:163-166`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/events/blink/blink_event_util.cc#L163-L166), [`event_flags_android.cc:88-93`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/events/android/event_flags_android.cc#L88-L93)). On single-button Android styluses (e.g., S-Pen), hovering + pressing the side button therefore masquerades as a hovering left-click (`button: 0, pressure: 0`)!
  - **Linux Wayland Ozone**: `BTN_STYLUS` (lower barrel switch) → **`button: 1` (`buttons: 4`, middle)**; `BTN_STYLUS2` (upper barrel switch) → **`button: 2` (`buttons: 2`, right)** ([`wayland_tablet_tool.cc:53-56`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/ozone/platform/wayland/host/wayland_tablet_tool.cc#L53-L56)).

### 37.2.4 Exposed Web Telemetry vs. OS-Only Hardware Features

| Hardware Capability | Web-Exposed? | Web Runtime Behavior |
| --- | --- | --- |
| **Apple Pencil Pro Barrel Roll (`UITouch.rollAngle`)** | **Flagged (`false` default)** | Wired in WebKit HEAD (`PointerEventIOS.cpp:126-127`, `WKTouchEventsGestureRecognizer.mm:244-251`) behind `ExposeRollAngleAsTwistEnabled: defaultValue: false`. Production Safari reports `twist === 0`. |
| **Apple Pencil Pro Squeeze & 2nd-Gen Double-Tap (`UIPencilInteraction`)** | **No (OS-only)** | Handled exclusively by UIKit `UIPencilInteraction` (zero references in `WebKit/WebKit` source). Never dispatched to web `PointerEvent`s or `KeyboardEvent`s. |
| **Apple Pencil Hover Altitude (`zOffset` in `UIHoverGestureRecognizer`)** | **No (OS-only)** | WebKit's `WKMouseInteraction.mm` drops `zOffset`, `altitudeAngle`, `azimuthAngle`, and `rollAngle` when constructing `NativeWebMouseEvent` during hover. |
| **Samsung S-Pen Air Actions (BLE gyro gestures + remote button)** | **No (OS-only)** | Bluetooth Low Energy wand gestures are consumed by Samsung Air Command / Android media/key intents; they do **not** emit `PointerEvent`s. |
| **Wacom Art Pen Barrel Rotation (`twist`) & Airbrush Wheel (`tangentialPressure`)** | **Partial (OS × Engine)** | `twist`: Chrome (Win/macOS/Wayland), Firefox (Win/macOS). `tangentialPressure`: Chrome (macOS/Wayland), Firefox (macOS); **`0` on Windows `WM_POINTER`**, **`0` on Safari macOS**, **`0` on Firefox Linux GTK**. |

### 37.2.5 Pressure, Tilt & Contact-Size Normalization Quirks

1. **Active-contact `pressure === 0` vs. `0.5` fallback**: W3C PE L3 mandates `0.5` for non-pressure hardware during active contact. Blink (`pointer_event_factory.cc:69-71`) honors `0.5` when `force` is `NaN`, **but WebKit iOS (`PointerEventIOS.cpp:116`, `WKTouchEventsGestureRecognizer.mm:355-358`) writes `touch.maximumPossibleForce > 0 ? touch.force / touch.maximumPossibleForce : 0` directly to `m_pressure`**—meaning **Apple Pencil (USB-C)** (which lacks a pressure sensor, so `maximumPossibleForce === 0`) and non-pressure finger touches report **`pressure === 0` while touching the screen**! Always gate contact state on `buttons` / `pointerdown`→`pointerup`, and substitute `0.5` when `isContact && pressure === 0` (see `normalizePenSample` in `§37.5`).
2. **Contact geometry (`width` × `height`)**: W3C PE L3 specifies `1 × 1` CSS px for pointers without contact area (mouse, standard pen). Blink sets `1 × 1` when `HasWidth()` is false and resets to `1 × 1` on `pointerup` (`pointer_event_factory.cc:107-126`). WebKit iOS, however, populates **`width = 2 * touch.majorRadius`, `height = 2 * touch.majorRadius`** (`PointerEventIOS.cpp:114-115`)—even for `UITouchTypeStylus`—so Apple Pencil reports a finite non-`1` contact diameter (typically `~1–5` CSS px) rather than `1 × 1`.
3. **Orientation cross-derivation**: Older Chromium (<86), Firefox (<131), Safari (<18.2), and synthetic WebDriver actions often populate only `(tiltX, tiltY)` OR only `(altitudeAngle, azimuthAngle)`. Always cross-derive the missing pair using the exact PE L3 `tilt2spherical` / `spherical2tilt` equations ([Ch. 10 `§4`](../part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md), implemented in `§37.5`), and remember **Firefox macOS (`nsCocoaWindow.mm:3633`) does not flip Cocoa `tilt.y`**, causing inverted vertical tilt relative to Chromium macOS (`web_input_event_builders_mac.mm:451`).

---

## 37.3 OS Handwriting Interception & Palm-Rejection Storms During Inking

Even when a web canvas correctly decodes `pointerType: "pen"`, two OS-level subsystems routinely hijack or corrupt inking strokes: **OS handwriting-to-text recognizers** and **capacitive palm-rejection cancellation storms**.

### 37.3.1 OS Handwriting Interception Matrix

| OS / Runtime | Intercepting Subsystem | Exact Trigger & Source-Verified Rule | Symptom on Web Canvas | Reliable Web Mitigation |
| --- | --- | --- | --- | --- |
| **Android 14–16 + Chrome / WebView** | `StylusWritingController` → `AndroidStylusWritingHandler` (`InputMethodManager.startStylusHandwriting`) & Samsung `DirectWritingTrigger` | Blink [`touch_action_util.cc:44-52`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/input/touch_action_util.cc#L44-L52) & [`cc/input/touch_action.h:43-46`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/cc/input/touch_action.h#L43-L46): sets internal bit **`TouchAction::kInternalNotWritable = 0x80`** whenever `(effective_touch_action & kPan) != kPan` (e.g. `touch-action: pan-y` or `pan-x`) OR pointer is not pen/eraser. Only **`touch-action: auto` / `manipulation`** (all 4 pan directions enabled) over/near `<input>`, `<textarea>`, or `[contenteditable]` permits handwriting initiation and [`StylusWritingGesture`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/editing/ime/stylus_writing_gesture.cc#L24-L90) (delete, select, remove spaces, split/join). | Drawing over/near an active editable overlay or floating toolbar text box causes Android IME to swallow the pen stroke and fire `pointercancel`. | Set **`touch-action: none`** on the canvas (blocks both `kPan` and handwriting); unmount or `inert` / `pointer-events: none` off-canvas `<input>`/`[contenteditable]` overlays when not actively editing text. Setting `touch-action: pan-y` on a scrollable form container also suppresses handwriting (`kInternalNotWritable`) while preserving vertical scroll! |
| **iPadOS 14–26 + Safari / WKWebView** | **Apple Pencil Scribble** (`WKScribbleController` / `UIIndirectScribbleInteraction`, refactored in WebKit Bug [`333440`](https://bugs.webkit.org/show_bug.cgi?id=333440)) | [`Source/WebKit/UIProcess/ios/WKScribbleController.mm:88-133`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/UIProcess/ios/WKScribbleController.mm#L88-L133): PencilKit queries `indirectScribbleInteraction:requestElementsInRect:` around the pen's landing zone (not just the exact hit-tested pixel!) to find nearby `_WKTextInputContext` boxes, then calls `focusElementIfNeeded:` + `willBeginWritingInElement:`. | Pen strokes started near a search box, label input, or hidden `<textarea>` (even *underneath* or adjacent to a `<canvas>`) get hijacked into Scribble text insertion, firing `pointercancel`/`touchcancel` on the canvas. Also, rapid Pencil double-taps trigger Safari's zoom loupe! | 1. Apply `touch-action: none` + `-webkit-user-select: none` on the canvas.<br>2. Attach non-passive `touchstart` & `touchmove` listeners calling `e.preventDefault()` when `e.touches[0]?.touchType === 'stylus'` (and when not targeting an editable control—note how **tldraw**'s [`useFixSafariDoubleTapZoomPencilEvents.ts:10-42`](https://github.com/tldraw/tldraw/blob/4ef85f2787670b6eaaf5e4f94786dac1bac9bd93/packages/editor/src/lib/hooks/useFixSafariDoubleTapZoomPencilEvents.ts#L10-L42) attaches `touchstart`/`touchend` handlers, though beware: `touchstart` receives a `TouchEvent`, *not* `instanceof PointerEvent`, so inspect `touch.touchType === 'stylus'` rather than `e instanceof PointerEvent`!).<br>3. Keep hidden/offscreen `<textarea>` clipboard or IME proxies unmounted or `readonly`/`disabled` outside text-edit mode so `_requestTextInputContextsInRect:` returns `[]`! |
| **Windows 11 + Chrome / Edge** | **Windows Ink TSF Shell Handwriting** (`DirectInk` / `TextInputHost`) | [`components/stylus_handwriting/win/features.cc:9-27`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/components/stylus_handwriting/win/features.cc#L9-L27) (`kStylusHandwritingWin`, `kStylusHandwritingWinSmallGestureMovementThresholdHm = 75` himetric) & [`pen_event_processor.cc:117-123`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/views/win/pen_event_processor.cc#L117-L123) (`GetHandwritingStrokeId`). | Over editable elements with `touch-action: auto`, Windows Shell Handwriting steals the stroke and converts ink into TSF text input. Over non-editable `<canvas style="touch-action: none">`, strokes stay in the web app. | Apply `touch-action: none` on inking canvases; blur text inputs immediately when the user starts drawing on the canvas. |

### 37.3.2 Resting-Palm `pointercancel` Storms & Pen-Plus-Touch Coexistence

On capacitive + active-stylus combo screens (Windows Surface, Samsung Galaxy Tab/Ultra, ChromeOS USI convertibles, iPad Pro), resting the heel of the writing hand on the display produces two starkly different OS behaviors:

1. **Resting-Palm `pointercancel` Storms (Windows, Android, ChromeOS)**:
   - Hardware palm rejection cannot decide instantaneously at `t = 0 ms` whether a small edge contact is an intentional fingertip or the leading edge of a descending palm.
   - In ChromeOS / Linux Ozone, Chromium's [`NeuralStylusPalmDetectionFilter`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/events/ozone/evdev/touch_filter/neural_stylus_palm_detection_filter.cc#L255-L365) (`ui/events/ozone/evdev/touch_filter/neural_stylus_palm_detection_filter.cc:255-365`) collects multiple touch frames (`max_sample_count` / `resample_period`) evaluating major/minor radius, travel distance, edge proximity, and neighbor clusters (`IsHeuristicPalmStroke` + neural inference `DetectSpuriousStroke`). While `is_delay_` can hold early suspicious strokes on ChromeOS, many Windows HID digitizers (before clearing HID `Confidence = 0`) and Android touch controllers **emit `pointerdown(pointerType: "touch")` followed by 1–3 frames (`~20–50 ms`) of `pointermove` and then a delayed `pointercancel`!**
   - **Visual artifact ("palm dots" & "micro-pan jumps")**: If an inking app paints wet ink or begins a 1-finger pan immediately on `pointerdown(touch)`, those `20–50 ms` phantom contacts visibly flash dots on the canvas or jolt the viewport by `5–20 px` before `pointercancel` arrives.
   - **Secondary corruption bug (caught by `tldraw`)**: As documented in [`tldraw/packages/editor/src/lib/hooks/useCanvasEvents.ts:51-58, 107-133`](https://github.com/tldraw/tldraw/blob/4ef85f2787670b6eaaf5e4f94786dac1bac9bd93/packages/editor/src/lib/hooks/useCanvasEvents.ts#L51-L58), if a rejected palm's `pointerdown`/`pointercancel` shares global pointing state with an *active* stylus stroke, the palm's `pointercancel` can prematurely abort the user's pen stroke or skip restoring the pre-eraser tool! Every active pointer state map **must be strictly isolated by `pointerId`**, and cancelled `touch` pointers in pen mode must be silently ignored without interrupting active `pen` pointers.

2. **iPadOS Touch-Exclusivity vs. Desktop/Android Simultaneous Pen + Touch**:
   - **iPadOS Safari**: While Apple Pencil is actively hovering or touching the display, iPadOS aggressively suppresses simultaneous single-finger `touch` events (hardware/UIKit palm exclusion, cross-ref [Ch. 25 (`§24`, `E8`)](../part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md)).
   - **Windows, Android & ChromeOS**: OS digitizers routinely deliver **simultaneous `pointerType: "pen"` + `pointerType: "touch"`** streams—which powers bimanual workflows (e.g., panning/rotating a canvas or sliding a digital ruler with the non-dominant hand while inking with the dominant hand!).
   - **Direct vs. Indirect Stylus Distinction (`isDirectDisplayPen`)**: Both **Excalidraw** ([`App.tsx:7753-7763`](https://github.com/excalidraw/excalidraw/blob/0d0121807d4ba7ec50b87f70f2cfcb9dc8817a91/packages/excalidraw/components/App.tsx#L7753-L7763)) and **tldraw** ([`packages/editor/src/lib/utils/pointer.ts:22-25`](https://github.com/tldraw/tldraw/blob/4ef85f2787670b6eaaf5e4f94786dac1bac9bd93/packages/editor/src/lib/utils/pointer.ts#L22-L25)) auto-enable **"Pen Mode"** (gating drawing strictly to `pen` while reserving `touch` for 2-finger pan/zoom) upon the first `pointerType === "pen"` contact—but **tldraw** adds a crucial refinement: it only auto-enables pen mode when `isTouchDevice` is true (`isDirectDisplayPen`), because an indirect desktop Wacom Intuos tablet on a non-touch desktop has no palm-rejection conflict!

3. **Production 3-Layer Palm-Dot Suppression Pattern** (implemented in `PalmSafeCanvasGate`, `§37.5`):
   - **Layer 1 (Pen-Priority / Pen-Only Mode)**: Gate single-finger drawing when `penOnlyDraw` is enabled OR within `500 ms` of any `pen` event (`lastPenActivityMs`), while still permitting **2-finger `touch` pan/zoom**!
   - **Layer 2 (`40 ms` Touch-Deferral Ring Buffer)**: When finger-drawing *is* allowed, buffer initial single-touch `pointerdown` + `pointermove` samples in memory for `30–50 ms` (default `40 ms`) and reject any contact whose `Math.max(width, height) > 50` CSS px. If `pointercancel` arrives inside the window, drop the buffer silently (**zero pixels ever painted**!). If `pointerup` arrives early (a crisp `<40 ms` intentional tap), flush and commit cleanly.
   - **Layer 3 (Atomic Wet-Ink Rollback)**: Keep the currently active stroke on a transient wet-ink layer (or command snapshot) until `pointerup`; if a late `pointercancel` arrives *after* `40 ms`, erase only that `pointerId`'s uncommitted stroke without disturbing committed canvas pixels or any concurrent `pen` stroke!

---

## 37.4 Low-Latency Web Inking Pipeline: `getCoalescedEvents`, `getPredictedEvents`, `desynchronized`, `OffscreenCanvas` & WICG Ink API

Glass-to-photon ink latency—the physical gap between a fast-moving stylus nib (`~500–1000 px/s`) and the rendered trail behind it—is dominated by **input buffering, main-thread rAF alignment, browser compositor double/triple buffering, and OS display scanout**. At `60 Hz` (`16.67 ms/frame`), a naive `pointermove` → `rAF` → 2D Canvas pipeline easily accumulates **`45–75 ms`** of latency (`~25–55 px` of visible trailing lag!).

### 37.4.1 Live Audit of WICG Ink Enhancement (`DelegatedInkTrailPresenter`) & MDN BCD Support

The WICG Ink Enhancement API ([`WICG/ink-enhancement/index.bs:48-153`](https://github.com/WICG/ink-enhancement/blob/14e2a0a583cf2b69385f6b6c48a1346da6728334/index.bs#L48-L153)) hands the **last application-rendered `PointerEvent`** to the OS/GPU compositor (`DirectInk` on Windows, Viz Skia overlay on ChromeOS/Linux/Android) so the compositor draws an ephemeral "superwet" ink bridge directly ahead of the main thread's next frame commit, then discards it automatically on the next frame!

Live audit of Chromium's [`third_party/blink/renderer/modules/delegated_ink/ink.cc:1-60`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/modules/delegated_ink/ink.cc#L1-L60) and [`delegated_ink_trail_presenter.cc:37-153`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/modules/delegated_ink/delegated_ink_trail_presenter.cc#L37-L153) exposes **four hard constraints** missed by almost every tutorial (including the WICG spec's own usage example!):

1. **`diameter <= 0` throws `DOMException(NotSupportedError)`** ([`delegated_ink_trail_presenter.cc:52-57`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/modules/delegated_ink/delegated_ink_trail_presenter.cc#L52-L57)): The WICG spec's own example writes `diameter: event.pressure * 4` (`index.bs:150`). If `event.pressure === 0`, Blink **throws `NotSupportedError: "Delegated ink trail diameter must be greater than 0."`**! Always clamp `Math.max(1, diameter)`.
2. **Untrusted events throw `DOMException(NotAllowedError)`** (lines `43-48`): Only genuine `evt.isTrusted === true` events are accepted; synthetic/replayed `PointerEvent`s throw.
3. **Invalid CSS color throws `TypeError`** (lines `59-63`), and **disconnected `presentationArea` or detached window** throws `InvalidStateError` (lines `37-41`) or silently aborts when `!layout_box` (lines `76-77`).
4. **Hover stop detection checks `kLeftButtonDown`** (lines `129-138`): Blink computes `is_hovering = !(evt->GetModifiers() & kLeftButtonDown)` and forwards `gfx::DelegatedInkMetadata(point_visual_viewport, diameter_in_physical_pixels, color.Rgb(), evt->PlatformTimeStamp(), area, is_hovering)` to Viz—meaning **delegated trails only bridge solid-color, constant-diameter round strokes** (no textured brushes, variable-width tapering inside the delegated tail, or eraser blending!).

#### Cross-Browser Low-Latency API Compatibility Matrix (`mdn/browser-compat-data@e80a913af8`)

| API / Capability | Chrome Desktop | Edge | Chrome Android / WebView | Firefox Desktop | Firefox Android | Safari macOS | Safari iOS / iPadOS | Live Source Caveats |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **`getCoalescedEvents()`** | 58+ (`[SecureContext]` enforced 129+) | 79+ | 58+ | 59+ | **79+ (partial: returns `[]`!)** | 18.2+ | 18.2+ | Returns `[]` on non-`pointermove` events; WebKit `WKTouchEventsGestureRecognizer.mm:372` only populates for `touchIndex == 0` (`FIXME 284852`). |
| **`getPredictedEvents()`** | 77+ (`KalmanPredictor`) | 79+ | 77+ | **89+ (STUB: returns `[]`!)** | **89+ (STUB: `[]`!)** | 18.2+ | 18.2+ | Gecko [`PointerEvent.cpp:508-521`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/events/PointerEvent.cpp#L508-L521) explicitly comments `// XXX Add support for native predicted events, bug 1550461`. WebKit populates only for `touchIndex == 0`. |
| **`pointerrawupdate`** | 77+ (`[SecureContext]` enforced 142+) | 79+ | 77+ | 140+ (partial: `movementX/Y: 0`, fixed 148+) | 140+ | **No** | **No** | Blink [`pointer_event_manager.cc:756-772`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/input/pointer_event_manager.cc#L756-L772) gates on `IsSecureContext()`. |
| **`getContext('2d', { desynchronized: true })`** | 81+ (Win & ChromeOS; CrOS 75+) | 79+ | 75+ | **No** | **No** | **15+ (IDL-only no-op!)** | **15+ (IDL-only no-op!)** | **Live WebKit audit**: [`CanvasRenderingContext2DSettings.idl:37`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/html/canvas/CanvasRenderingContext2DSettings.idl#L37) parses `desynchronized`, yet `CanvasRenderingContext2DBase.cpp` & `HTMLCanvasElement.cpp` contain **zero** references to `m_settings.desynchronized`! |
| **`getContext('webgl2', { desynchronized: true })`** | 81+ (Win & ChromeOS) | 79+ | 75+ | **No** | **No** | **No** | **No** | Chromium [`html_canvas_element.cc:615-621, 747-758`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/html/canvas/html_canvas_element.cc#L615-L621) activates `SetNeedsUnbufferedInputEvents(true)` + out-of-band `DispatchFrame`. |
| **`navigator.ink.requestPresenter()` (`DelegatedInkTrailPresenter`)** | 94+ (Win/CrOS/Linux/Android) | 93+ | 94+ | **No** | **No** | **No** | **No** | Progressive enhancement only; Chrome/Edge exclusively. |

### 37.4.2 End-to-End Glass-to-Photon Inking Architecture Comparison

| Pipeline Strategy | Typical Glass-to-Photon Latency (`60 Hz` / `120 Hz`) | Visual / Architectural Trade-offs | Platform Caveats & Failure Modes |
| --- | --- | --- | --- |
| **1. Standard 2D Canvas (`pointermove` → `rAF`)** | `45–75 ms` (`60 Hz`) / `25–40 ms` (`120 Hz`) | Full DOM/CSS compositing sync, alpha blending, crisp anti-aliasing, works everywhere. | Highest lag; main-thread jank stalls ink directly. |
| **2. Standard 2D/WebGL + `getCoalescedEvents()`** | Same frame latency, **zero chordal faceting** | Captures full `120–240 Hz` hardware polyline fidelity (critical for tight loops & signatures) without waiting for extra frames. | Does not reduce display-commit latency by itself; must fall back to `[e]` when `[]` or non-HTTPS. |
| **3. `canvas.getContext('2d', { desynchronized: true })`** | `~20–35 ms` (`60 Hz`) / `~12–20 ms` (`120 Hz`) (saves `1–2` compositor frames!) | Bypasses DOM compositor synchronization; Chromium [`html_canvas_element.cc:618`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/html/canvas/html_canvas_element.cc#L618) automatically enables `SetNeedsUnbufferedInputEvents(true)` + direct `DispatchFrame` to GPU overlay. | **Front-buffer tearing / flicker** if clearing and redrawing full canvas each frame (use incremental dirty-rect drawing + `alpha: false` opaque backing store!); **no-op on Safari/macOS/iOS & Firefox**; CSS overlays/transforms/opacity on the canvas can silently demote out of hardware overlay! |
| **4. `OffscreenCanvas` in Dedicated Worker** | Saves main-thread jank stalls (`0 ms` main-thread blocking); same compositor hop unless paired with `desynchronized` | Isolates heavy brush rasterization / WebGL2 shaders from React/DOM layout work. | Still requires forwarding `PointerEvent` coordinates from the main thread via `postMessage` (adds `~0.3–1 ms` IPC; pair with `SharedArrayBuffer` ring buffer if COOP/COEP isolated). |
| **5. Ephemeral `getPredictedEvents()` Stroke Tail** | **Perceived `~8–16 ms` reduction** (projects `1–2` frames ahead) | Renders predicted tail onto an **overlay/wet canvas** that is cleared and overwritten on the very next real `pointermove`! Works on Chrome, Edge, **and Safari 18.2+ (iPadOS!)**. | **Never commit predicted points to permanent stroke geometry**—sharp reversals cause overshoot hooks; clamp prediction horizon to `<= 24 ms`; returns `[]` on Firefox (`bug 1550461`). |
| **6. `DelegatedInkTrailPresenter` (`navigator.ink`)** | **Lowest possible (`~10–18 ms`)** on Windows DirectInk & ChromeOS | OS compositor draws wet-ink trail ahead of browser frames with zero JS/GC jitter; automatically cleared on next committed frame. | Chrome/Edge only; single flat solid color + circular diameter per `updateInkTrailStartPoint` call (visual mismatch with textured/calligraphic nibs); throws on `diameter <= 0` or untrusted events. |

### 37.4.3 High-Fidelity Stroke Rendering Pattern (`getCoalescedEvents` + `1€` Filter + Catmull-Rom + Wet/Dry Split)

To achieve near-native ink quality across **all** browsers simultaneously, combine four layers:

1. **Two-Layer Canvas Stack (Dry + Wet/Predicted)**:
   - **Dry (Committed) Canvas**: Holds finalized strokes; only painted when a stroke segment is confirmed (post-palm-deferral, post-`1€` filter).
   - **Wet + Ephemeral Predicted Overlay Canvas** (`pointer-events: none` positioned over dry canvas): Cleared each frame; draws the active stroke's uncommitted tail plus any ephemeral `getPredictedEvents()` samples (`<= 24 ms` horizon). On `pointercancel`, clearing the overlay gives **instantaneous atomic rollback**!
2. **Coalesced Input Consumption + `1€` Filtering**:
   - Drain `extractCoalescedSamples(e)` (never assume `dt > 0`; guard Spectre-clamped `dt === 0` timestamps!).
   - Smooth `(x, y)` lightly with a high-cutoff `1€` filter (`minCutoff ≈ 1.5 Hz, beta ≈ 0.01`) for slow precision strokes while keeping near-zero phase lag during fast flicks ([Ch. 02 `§8`](../part_1_foundations/02_math_algorithms_signal_processing.md)). Smooth `pressure` separately with an exponential moving average (`α ≈ 0.4`) so raw ADC quantization doesn't cause beaded stroke widths.
3. **Centripetal Catmull-Rom / Midpoint Quadratic Interpolation with Telemetry**:
   - Interpolate not just `(x, y)` along each coalesced chord, but also **`pressure`, `altitudeAngle`, `azimuthAngle`, and `twist`** (wrapping `twist` on the shortest circular arc mod `360°` so rotating across `359° → 0°` doesn't spin a calligraphic nib backward by `359°`!).
   - For variable-width ribbons, compute perpendicular normals at each interpolated sample using `radius = baseRadius * lerp(minScale, maxScale, Math.pow(pressure, gamma))`, widening into a shading ellipse whenever `altitudeAngle < 0.7 rad` (`~40°` tilt).
4. **Progressive Latency Boosters**:
   - Pass `{ desynchronized: true, alpha: false }` on Chromium (only when drawing incrementally without full-canvas clears).
   - Attach `DelegatedInkBridge` when using solid round pens on Chrome/Edge, calling `bridge.update(ev, strokeColor, Math.max(1, currentDiameter))` at the end of each `pointermove` paint!
   - Do **not** rely exclusively on `pointerrawupdate`—Safari does not support it, and Chrome 142+ restricts it to `[SecureContext]`. Use `pointermove` + `getCoalescedEvents()` as the universal baseline, optionally upgrading to `pointerrawupdate` only to feed a `desynchronized` front-buffer canvas in secure contexts.

---

## 37.5 Standalone TypeScript Reference: `StylusInputNormalizer`

The following zero-dependency, strict TypeScript module has been verified directly under **Node.js v22.23.5 (`node --experimental-strip-types`)** with unit tests exercising every branch (eraser `button: 5`/`buttons: 32`, sticky eraser recovery across `pointerup`/`pointercancel`, barrel buttons `2` and Wayland `1`, Safari `pressure === 0` fallback, W3C PE L3 `tiltToSpherical`/`sphericalToTilt` cross-derivation, `getCoalescedEvents`/`getPredictedEvents` safe fallbacks, `PalmSafeCanvasGate` `40 ms` deferral + resting-palm storm suppression + 2-finger pan/zoom preemption, and `DelegatedInkBridge` `diameter > 0` / `isTrusted` / `isConnected` guards):

```ts
/**
 * Standalone, zero-dependency Stylus & Pen Web Runtime Normalizer,
 * Palm-Safe Canvas Gate, and Progressive Delegated Ink Bridge.
 *
 * Compatible with Node 22+ (`node --experimental-strip-types`) and browsers.
 */

export type PenToolKind = 'tip' | 'eraser';

export interface PointerEventLike {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly type: string;
  readonly timeStamp: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly button: number;
  readonly buttons: number;
  readonly pressure: number;
  readonly tiltX?: number;
  readonly tiltY?: number;
  readonly altitudeAngle?: number;
  readonly azimuthAngle?: number;
  readonly twist?: number;
  readonly tangentialPressure?: number;
  readonly width?: number;
  readonly height?: number;
  readonly persistentDeviceId?: number;
  readonly isPrimary?: boolean;
  readonly isTrusted?: boolean;
  getCoalescedEvents?: () => readonly PointerEventLike[];
  getPredictedEvents?: () => readonly PointerEventLike[];
}

export interface NormalizedPenSample {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly eventType: string;
  readonly timeStamp: number;
  readonly x: number;
  readonly y: number;
  readonly kind: PenToolKind;
  readonly barrelPressed: boolean;
  readonly barrelButtonCode: -1 | 1 | 2;
  readonly pressure: number;
  readonly pressureIsSynthetic: boolean;
  readonly tiltX: number;
  readonly tiltY: number;
  readonly altitudeAngle: number;
  readonly azimuthAngle: number;
  readonly twist: number;
  readonly tangentialPressure: number;
  readonly width: number;
  readonly height: number;
  readonly isHovering: boolean;
  readonly isContact: boolean;
  readonly persistentDeviceId: number;
  readonly isPredicted: boolean;
}

export interface NormalizePenOptions {
  /** Fallback pressure when active contact reports 0 (e.g. Safari non-pressure stylus). Default: 0.5 */
  readonly nonPressureFallback?: number;
  /** Treat middle-button (button 1 / buttons & 4) as barrel button (Linux Wayland BTN_STYLUS). Default: true */
  readonly treatMiddleButtonAsBarrel?: boolean;
  /** Force eraser state (e.g. from sticky pointerId map on pointerup/pointercancel). */
  readonly forceEraser?: boolean;
  /** Mark sample as predicted tail. */
  readonly isPredicted?: boolean;
  /** Override persistentDeviceId when coalesced/predicted child events drop it. */
  readonly fallbackDeviceId?: number;
}

const HALF_PI = Math.PI / 2;
const TWO_PI = Math.PI * 2;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EPSILON = 1e-6;

/**
 * W3C Pointer Events Level 3 normative `tilt2spherical(tiltX, tiltY)`.
 * Returns `{ altitudeAngle, azimuthAngle }` in radians.
 */
export function tiltToSpherical(
  tiltX: number,
  tiltY: number,
): { altitudeAngle: number; azimuthAngle: number } {
  const tx = Math.max(-90, Math.min(90, tiltX));
  const ty = Math.max(-90, Math.min(90, tiltY));
  const txRad = tx * DEG_TO_RAD;
  const tyRad = ty * DEG_TO_RAD;

  let azimuthAngle = 0;
  if (tx === 0) {
    if (ty > 0) azimuthAngle = HALF_PI;
    else if (ty < 0) azimuthAngle = 3 * HALF_PI;
  } else if (ty === 0) {
    if (tx < 0) azimuthAngle = Math.PI;
  } else if (Math.abs(tx) === 90 || Math.abs(ty) === 90) {
    azimuthAngle = 0;
  } else {
    azimuthAngle = Math.atan2(Math.tan(tyRad), Math.tan(txRad));
    if (azimuthAngle < 0) azimuthAngle += TWO_PI;
  }

  let altitudeAngle = HALF_PI;
  if (Math.abs(tx) === 90 || Math.abs(ty) === 90) {
    altitudeAngle = 0;
  } else if (tx === 0) {
    altitudeAngle = HALF_PI - Math.abs(tyRad);
  } else if (ty === 0) {
    altitudeAngle = HALF_PI - Math.abs(txRad);
  } else {
    const tanX = Math.tan(txRad);
    const tanY = Math.tan(tyRad);
    altitudeAngle = Math.atan(1 / Math.sqrt(tanX * tanX + tanY * tanY));
  }

  return { altitudeAngle, azimuthAngle };
}

/**
 * W3C Pointer Events Level 3 normative `spherical2tilt(altitudeAngle, azimuthAngle)`.
 * Returns integer-rounded `{ tiltX, tiltY }` in degrees `[-90, 90]`.
 */
export function sphericalToTilt(
  altitudeAngle: number,
  azimuthAngle: number,
): { tiltX: number; tiltY: number } {
  const alt = Math.max(0, Math.min(HALF_PI, altitudeAngle));
  const az = ((azimuthAngle % TWO_PI) + TWO_PI) % TWO_PI;

  let tiltXRad = 0;
  let tiltYRad = 0;

  if (Math.abs(alt) <= EPSILON) {
    const cosAz = Math.cos(az);
    const sinAz = Math.sin(az);
    tiltXRad = Math.abs(cosAz) <= EPSILON ? 0 : Math.sign(cosAz) * HALF_PI;
    tiltYRad = Math.abs(sinAz) <= EPSILON ? 0 : Math.sign(sinAz) * HALF_PI;
  } else if (Math.abs(alt - HALF_PI) > EPSILON) {
    const tanAlt = Math.tan(alt);
    tiltXRad = Math.atan(Math.cos(az) / tanAlt);
    tiltYRad = Math.atan(Math.sin(az) / tanAlt);
  }

  const clampDeg = (v: number): number => {
    const r = Math.round(v * RAD_TO_DEG);
    return Object.is(r, -0) ? 0 : Math.max(-90, Math.min(90, r));
  };

  return { tiltX: clampDeg(tiltXRad), tiltY: clampDeg(tiltYRad) };
}

/**
 * Normalizes a single `PointerEvent` (or coalesced/predicted child) into a
 * consistent stylus telemetry sample across Blink, WebKit, and Gecko.
 */
export function normalizePenSample(
  ev: PointerEventLike,
  options: NormalizePenOptions = {},
): NormalizedPenSample {
  const fallbackPressure = options.nonPressureFallback ?? 0.5;
  const acceptMiddleBarrel = options.treatMiddleButtonAsBarrel ?? true;

  const isUpOrCancel =
    ev.type === 'pointerup' ||
    ev.type === 'pointercancel' ||
    ev.type === 'pointerout' ||
    ev.type === 'pointerleave';

  const hasEraserFlag =
    Boolean(options.forceEraser) ||
    ev.button === 5 ||
    (ev.buttons & 32) !== 0;

  const hasSecondaryBarrel = ev.button === 2 || (ev.buttons & 2) !== 0;
  const hasMiddleBarrel =
    acceptMiddleBarrel && (ev.button === 1 || (ev.buttons & 4) !== 0);
  const barrelPressed = hasSecondaryBarrel || hasMiddleBarrel;
  const barrelButtonCode: -1 | 1 | 2 = hasSecondaryBarrel
    ? 2
    : hasMiddleBarrel
      ? 1
      : -1;

  const contactButtonsDown = (ev.buttons & (1 | 32)) !== 0;
  const isContact =
    !isUpOrCancel &&
    (contactButtonsDown ||
      (ev.type === 'pointerdown' && (ev.button === 0 || ev.button === 5)));
  const isHovering =
    !isContact && (ev.pointerType === 'pen' || ev.pointerType === 'mouse');

  const rawPressure = Number.isFinite(ev.pressure)
    ? Math.max(0, Math.min(1, ev.pressure))
    : 0;
  let pressure = rawPressure;
  let pressureIsSynthetic = false;
  if (isContact && rawPressure === 0) {
    pressure = fallbackPressure;
    pressureIsSynthetic = true;
  } else if (!isContact && ev.buttons === 0) {
    pressure = 0;
  }

  let tiltX = Number.isFinite(ev.tiltX) ? (ev.tiltX as number) : 0;
  let tiltY = Number.isFinite(ev.tiltY) ? (ev.tiltY as number) : 0;
  let altitudeAngle = Number.isFinite(ev.altitudeAngle)
    ? (ev.altitudeAngle as number)
    : HALF_PI;
  let azimuthAngle = Number.isFinite(ev.azimuthAngle)
    ? (ev.azimuthAngle as number)
    : 0;

  const hasTilt = Math.abs(tiltX) > EPSILON || Math.abs(tiltY) > EPSILON;
  const hasSpherical =
    Math.abs(altitudeAngle - HALF_PI) > EPSILON ||
    Math.abs(azimuthAngle) > EPSILON;

  if (hasTilt && !hasSpherical) {
    const derived = tiltToSpherical(tiltX, tiltY);
    altitudeAngle = derived.altitudeAngle;
    azimuthAngle = derived.azimuthAngle;
  } else if (!hasTilt && hasSpherical) {
    const derived = sphericalToTilt(altitudeAngle, azimuthAngle);
    tiltX = derived.tiltX;
    tiltY = derived.tiltY;
  }

  const rawTwist = Number.isFinite(ev.twist) ? (ev.twist as number) : 0;
  const twist = ((Math.round(rawTwist) % 360) + 360) % 360;

  const rawTangential = Number.isFinite(ev.tangentialPressure)
    ? (ev.tangentialPressure as number)
    : 0;
  const tangentialPressure = Math.max(-1, Math.min(1, rawTangential));

  const width =
    Number.isFinite(ev.width) && (ev.width as number) > 0
      ? (ev.width as number)
      : 1;
  const height =
    Number.isFinite(ev.height) && (ev.height as number) > 0
      ? (ev.height as number)
      : 1;

  const rawDevId =
    Number.isFinite(ev.persistentDeviceId) && (ev.persistentDeviceId as number) > 0
      ? (ev.persistentDeviceId as number)
      : 0;
  const persistentDeviceId = rawDevId || options.fallbackDeviceId || 0;

  return {
    pointerId: ev.pointerId,
    pointerType: ev.pointerType,
    eventType: ev.type,
    timeStamp: ev.timeStamp,
    x: ev.clientX,
    y: ev.clientY,
    kind: hasEraserFlag ? 'eraser' : 'tip',
    barrelPressed,
    barrelButtonCode,
    pressure,
    pressureIsSynthetic,
    tiltX,
    tiltY,
    altitudeAngle,
    azimuthAngle,
    twist,
    tangentialPressure,
    width,
    height,
    isHovering,
    isContact,
    persistentDeviceId,
    isPredicted: Boolean(options.isPredicted),
  };
}

/**
 * Safely extracts coalesced samples on `pointermove`/`pointerrawupdate`,
 * falling back to `[ev]` on insecure HTTP contexts (Chrome 129+),
 * Firefox Android (`[]`), or non-move events.
 */
export function extractCoalescedSamples(
  ev: PointerEventLike,
  options: NormalizePenOptions = {},
): NormalizedPenSample[] {
  const parentDevId =
    Number.isFinite(ev.persistentDeviceId) && (ev.persistentDeviceId as number) > 0
      ? (ev.persistentDeviceId as number)
      : options.fallbackDeviceId;
  const parentEraser =
    Boolean(options.forceEraser) ||
    ev.button === 5 ||
    (ev.buttons & 32) !== 0;

  let rawList: readonly PointerEventLike[] | null = null;
  if (
    (ev.type === 'pointermove' || ev.type === 'pointerrawupdate') &&
    typeof ev.getCoalescedEvents === 'function'
  ) {
    try {
      const candidate = ev.getCoalescedEvents();
      if (candidate && candidate.length > 0) {
        rawList = candidate;
      }
    } catch {
      rawList = null;
    }
  }

  const list = rawList ?? [ev];
  return list.map((sample) =>
    normalizePenSample(sample, {
      ...options,
      forceEraser: parentEraser || sample.button === 5 || (sample.buttons & 32) !== 0,
      fallbackDeviceId: parentDevId,
      isPredicted: false,
    }),
  );
}

/**
 * Safely extracts ephemeral predicted samples (Chromium KalmanPredictor,
 * Safari 18.2+ `predictedTouchesForTouch`), returning `[]` on Firefox
 * (`bug 1550461` stub) and clamping horizon to prevent overshoot artifacts.
 */
export function extractPredictedSamples(
  ev: PointerEventLike,
  options: NormalizePenOptions & { readonly maxHorizonMs?: number } = {},
): NormalizedPenSample[] {
  if (
    ev.type !== 'pointermove' ||
    typeof ev.getPredictedEvents !== 'function'
  ) {
    return [];
  }

  const maxHorizonMs = options.maxHorizonMs ?? 24;
  let rawPredicted: readonly PointerEventLike[] = [];
  try {
    rawPredicted = ev.getPredictedEvents() ?? [];
  } catch {
    return [];
  }

  const out: NormalizedPenSample[] = [];
  for (const sample of rawPredicted) {
    const dt = sample.timeStamp - ev.timeStamp;
    if (dt < 0 || dt > maxHorizonMs) continue;
    out.push(
      normalizePenSample(sample, {
        ...options,
        fallbackDeviceId: ev.persistentDeviceId || options.fallbackDeviceId,
        isPredicted: true,
      }),
    );
  }
  return out;
}

export interface PalmSafeCanvasGateOptions {
  /** If true, only `pointerType === 'pen'` draws; touch routes to pan/zoom or is ignored. */
  penOnlyDraw?: boolean;
  /** Auto-flip `penOnlyDraw` on the first direct-display pen contact (when touch is also supported). */
  autoEnablePenOnlyOnDirectPen?: boolean;
  /** Whether the host device has a touchscreen (e.g. `navigator.maxTouchPoints > 0`). */
  isTouchCapableDisplay?: boolean;
  /** Milliseconds to buffer initial `touch` samples before committing ink. Default: 40 ms. */
  touchDeferralMs?: number;
  /** Reject single-touch contacts whose max(width, height) exceeds this CSS px threshold. Default: 50 px. */
  palmRadiusThresholdPx?: number;
  /** Suppress single-touch ink for this window after recent pen activity. Default: 500 ms. */
  recentPenPriorityMs?: number;
  /** Injectable clock for deterministic tests. Default: `() => performance.now()`. */
  now?: () => number;
  /** Injectable timer scheduler for deterministic tests. */
  scheduleTimer?: (fn: () => void, ms: number) => unknown;
  cancelTimer?: (handle: unknown) => void;
}

export interface PalmSafeCallbacks {
  onStrokeStart: (pointerId: number, samples: readonly NormalizedPenSample[]) => void;
  onStrokeMove: (
    pointerId: number,
    samples: readonly NormalizedPenSample[],
    predicted: readonly NormalizedPenSample[],
  ) => void;
  onStrokeEnd: (pointerId: number, sample: NormalizedPenSample) => void;
  onStrokeRollback: (pointerId: number, originalKind: PenToolKind) => void;
  onHoverMove?: (sample: NormalizedPenSample) => void;
  onTouchPanZoom?: (activeTouchIds: readonly number[], ev: PointerEventLike) => void;
}

interface PendingTouchEntry {
  readonly pointerId: number;
  readonly startedAt: number;
  readonly buffer: NormalizedPenSample[];
  timerHandle: unknown;
  committed: boolean;
  rejectedAsPalm: boolean;
}

/**
 * Eliminates resting-palm dots ("palm-rejection `pointercancel` storms") and
 * protects active pen/eraser state from simultaneous touch cancellations.
 */
export class PalmSafeCanvasGate {
  private penOnlyDraw: boolean;
  private readonly autoEnablePenOnly: boolean;
  private readonly isTouchCapable: boolean;
  private readonly touchDeferralMs: number;
  private readonly palmRadiusThresholdPx: number;
  private readonly recentPenPriorityMs: number;
  private readonly now: () => number;
  private readonly scheduleTimer: (fn: () => void, ms: number) => unknown;
  private readonly cancelTimer: (handle: unknown) => void;
  private readonly cb: PalmSafeCallbacks;

  private readonly activePenTools = new Map<number, PenToolKind>();
  private readonly pendingTouches = new Map<number, PendingTouchEntry>();
  private lastPenActivityMs = -Infinity;
  private inMultiTouchGesture = false;

  constructor(callbacks: PalmSafeCallbacks, options: PalmSafeCanvasGateOptions = {}) {
    this.cb = callbacks;
    this.penOnlyDraw = options.penOnlyDraw ?? false;
    this.autoEnablePenOnly = options.autoEnablePenOnlyOnDirectPen ?? true;
    this.isTouchCapable = options.isTouchCapableDisplay ?? true;
    this.touchDeferralMs = options.touchDeferralMs ?? 40;
    this.palmRadiusThresholdPx = options.palmRadiusThresholdPx ?? 50;
    this.recentPenPriorityMs = options.recentPenPriorityMs ?? 500;
    this.now = options.now ?? (() => performance.now());
    this.scheduleTimer = options.scheduleTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.cancelTimer =
      options.cancelTimer ??
      ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  }

  public isPenOnlyDraw(): boolean {
    return this.penOnlyDraw;
  }

  public setPenOnlyDraw(enabled: boolean): void {
    this.penOnlyDraw = enabled;
  }

  public getActivePenTool(pointerId: number): PenToolKind | undefined {
    return this.activePenTools.get(pointerId);
  }

  public handlePointerEvent(ev: PointerEventLike): void {
    if (ev.pointerType === 'pen') {
      this.handlePenEvent(ev);
      return;
    }
    if (ev.pointerType === 'touch') {
      this.handleTouchEvent(ev);
      return;
    }
    this.handleMouseEvent(ev);
  }

  private handlePenEvent(ev: PointerEventLike): void {
    const t = this.now();
    this.lastPenActivityMs = t;

    if (ev.type === 'pointerdown') {
      if (this.autoEnablePenOnly && this.isTouchCapable) {
        this.penOnlyDraw = true;
      }
      this.discardUncommittedTouches();

      const sample = normalizePenSample(ev);
      if (sample.isContact) {
        this.activePenTools.set(ev.pointerId, sample.kind);
        this.cb.onStrokeStart(ev.pointerId, [sample]);
      }
      return;
    }

    const stickyKind = this.activePenTools.get(ev.pointerId);
    const forceEraser = stickyKind === 'eraser';

    if (ev.type === 'pointermove' || ev.type === 'pointerrawupdate') {
      if (stickyKind !== undefined) {
        const coalesced = extractCoalescedSamples(ev, { forceEraser });
        const predicted = extractPredictedSamples(ev, { forceEraser });
        this.cb.onStrokeMove(ev.pointerId, coalesced, predicted);
      } else {
        this.cb.onHoverMove?.(normalizePenSample(ev));
      }
      return;
    }

    if (ev.type === 'pointerup') {
      if (stickyKind !== undefined) {
        this.activePenTools.delete(ev.pointerId);
        this.cb.onStrokeEnd(ev.pointerId, normalizePenSample(ev, { forceEraser }));
      }
      return;
    }

    if (ev.type === 'pointercancel') {
      if (stickyKind !== undefined) {
        this.activePenTools.delete(ev.pointerId);
        this.cb.onStrokeRollback(ev.pointerId, stickyKind);
      }
    }
  }

  private handleTouchEvent(ev: PointerEventLike): void {
    const t = this.now();

    if (ev.type === 'pointerdown') {
      const sample = normalizePenSample(ev);
      const isOversizedPalm =
        Math.max(sample.width, sample.height) > this.palmRadiusThresholdPx;
      const penIsActiveOrRecent =
        this.activePenTools.size > 0 ||
        t - this.lastPenActivityMs < this.recentPenPriorityMs;

      const entry: PendingTouchEntry = {
        pointerId: ev.pointerId,
        startedAt: t,
        buffer: [sample],
        timerHandle: null,
        committed: false,
        rejectedAsPalm: isOversizedPalm,
      };
      this.pendingTouches.set(ev.pointerId, entry);

      if (this.pendingTouches.size >= 2) {
        this.inMultiTouchGesture = true;
        for (const existing of this.pendingTouches.values()) {
          if (existing.timerHandle !== null) {
            this.cancelTimer(existing.timerHandle);
            existing.timerHandle = null;
          }
          if (existing.committed) {
            existing.committed = false;
            this.cb.onStrokeRollback(existing.pointerId, 'tip');
          }
        }
        this.cb.onTouchPanZoom?.(Array.from(this.pendingTouches.keys()), ev);
        return;
      }

      if (this.penOnlyDraw || penIsActiveOrRecent || isOversizedPalm) {
        entry.rejectedAsPalm = true;
        return;
      }

      if (this.touchDeferralMs <= 0) {
        entry.committed = true;
        this.cb.onStrokeStart(ev.pointerId, entry.buffer.slice());
      } else {
        entry.timerHandle = this.scheduleTimer(() => {
          this.commitPendingTouch(ev.pointerId);
        }, this.touchDeferralMs);
      }
      return;
    }

    const entry = this.pendingTouches.get(ev.pointerId);
    if (!entry) return;

    if (ev.type === 'pointermove') {
      if (this.inMultiTouchGesture) {
        this.cb.onTouchPanZoom?.(Array.from(this.pendingTouches.keys()), ev);
        return;
      }
      if (entry.rejectedAsPalm) return;

      const coalesced = extractCoalescedSamples(ev);
      if (
        coalesced.some(
          (s) => Math.max(s.width, s.height) > this.palmRadiusThresholdPx,
        )
      ) {
        this.rejectTouchAsPalm(entry);
        return;
      }

      if (entry.committed) {
        this.cb.onStrokeMove(ev.pointerId, coalesced, extractPredictedSamples(ev));
      } else {
        entry.buffer.push(...coalesced);
        if (t - entry.startedAt >= this.touchDeferralMs) {
          this.commitPendingTouch(ev.pointerId);
        }
      }
      return;
    }

    if (ev.type === 'pointerup') {
      if (entry.timerHandle !== null) {
        this.cancelTimer(entry.timerHandle);
        entry.timerHandle = null;
      }
      const wasCommitted = entry.committed;
      const wasRejected = entry.rejectedAsPalm;
      const buffered = entry.buffer;
      this.pendingTouches.delete(ev.pointerId);

      if (this.inMultiTouchGesture) {
        if (this.pendingTouches.size === 0) {
          this.inMultiTouchGesture = false;
        }
        return;
      }

      if (!wasRejected) {
        const endSample = normalizePenSample(ev);
        if (!wasCommitted && buffered.length > 0) {
          this.cb.onStrokeStart(ev.pointerId, buffered);
        }
        this.cb.onStrokeEnd(ev.pointerId, endSample);
      }
      return;
    }

    if (ev.type === 'pointercancel') {
      if (entry.timerHandle !== null) {
        this.cancelTimer(entry.timerHandle);
        entry.timerHandle = null;
      }
      const wasCommitted = entry.committed;
      this.pendingTouches.delete(ev.pointerId);

      if (this.pendingTouches.size === 0) {
        this.inMultiTouchGesture = false;
      }
      if (wasCommitted) {
        this.cb.onStrokeRollback(ev.pointerId, 'tip');
      }
    }
  }

  private handleMouseEvent(ev: PointerEventLike): void {
    if (ev.type === 'pointerdown' && ev.button === 0) {
      this.activePenTools.set(ev.pointerId, 'tip');
      this.cb.onStrokeStart(ev.pointerId, [normalizePenSample(ev)]);
    } else if (ev.type === 'pointermove') {
      if (this.activePenTools.has(ev.pointerId)) {
        this.cb.onStrokeMove(
          ev.pointerId,
          extractCoalescedSamples(ev),
          extractPredictedSamples(ev),
        );
      } else {
        this.cb.onHoverMove?.(normalizePenSample(ev));
      }
    } else if (ev.type === 'pointerup' && this.activePenTools.has(ev.pointerId)) {
      this.activePenTools.delete(ev.pointerId);
      this.cb.onStrokeEnd(ev.pointerId, normalizePenSample(ev));
    } else if (ev.type === 'pointercancel' && this.activePenTools.has(ev.pointerId)) {
      this.activePenTools.delete(ev.pointerId);
      this.cb.onStrokeRollback(ev.pointerId, 'tip');
    }
  }

  private commitPendingTouch(pointerId: number): void {
    const entry = this.pendingTouches.get(pointerId);
    if (!entry || entry.committed || entry.rejectedAsPalm || this.inMultiTouchGesture) {
      return;
    }
    if (entry.timerHandle !== null) {
      this.cancelTimer(entry.timerHandle);
      entry.timerHandle = null;
    }
    entry.committed = true;
    this.cb.onStrokeStart(pointerId, entry.buffer.slice());
  }

  private rejectTouchAsPalm(entry: PendingTouchEntry): void {
    if (entry.timerHandle !== null) {
      this.cancelTimer(entry.timerHandle);
      entry.timerHandle = null;
    }
    entry.rejectedAsPalm = true;
    if (entry.committed) {
      entry.committed = false;
      this.cb.onStrokeRollback(entry.pointerId, 'tip');
    }
  }

  private discardUncommittedTouches(): void {
    for (const entry of this.pendingTouches.values()) {
      if (!entry.committed) {
        if (entry.timerHandle !== null) {
          this.cancelTimer(entry.timerHandle);
          entry.timerHandle = null;
        }
        entry.rejectedAsPalm = true;
      }
    }
  }
}

export interface DelegatedInkTrailStyleLike {
  readonly color: string;
  readonly diameter: number;
}

export interface DelegatedInkPresenterLike {
  readonly presentationArea?: { readonly isConnected?: boolean } | null;
  updateInkTrailStartPoint(
    event: PointerEventLike,
    style: DelegatedInkTrailStyleLike,
  ): void;
}

export interface NavigatorInkLike {
  requestPresenter(param?: { presentationArea?: unknown }): Promise<DelegatedInkPresenterLike>;
}

/**
 * Progressive wrapper for WICG `navigator.ink.requestPresenter()` /
 * `DelegatedInkTrailPresenter`. Guards untrusted events, disconnected
 * presentation areas, and `diameter <= 0` (`NotSupportedError` in Blink).
 */
export class DelegatedInkBridge {
  private presenter: DelegatedInkPresenterLike | null = null;
  private disabled = false;
  private readonly minDiameterPx: number;

  constructor(minDiameterPx = 1) {
    this.minDiameterPx = Math.max(0.5, minDiameterPx);
  }

  public isActive(): boolean {
    return this.presenter !== null && !this.disabled;
  }

  public async attach(
    presentationArea: { readonly isConnected?: boolean } | null,
    inkApi?: NavigatorInkLike,
  ): Promise<boolean> {
    const api =
      inkApi ??
      (typeof navigator !== 'undefined'
        ? (navigator as unknown as { ink?: NavigatorInkLike }).ink
        : undefined);
    if (!api || typeof api.requestPresenter !== 'function') {
      return false;
    }
    try {
      this.presenter = await api.requestPresenter(
        presentationArea ? { presentationArea } : undefined,
      );
      this.disabled = false;
      return true;
    } catch {
      this.presenter = null;
      return false;
    }
  }

  public update(
    ev: PointerEventLike,
    color: string,
    diameterPx: number,
  ): boolean {
    if (!this.presenter || this.disabled) return false;
    if (ev.isTrusted === false) return false;
    if (
      this.presenter.presentationArea &&
      this.presenter.presentationArea.isConnected === false
    ) {
      return false;
    }
    const safeDiameter = Number.isFinite(diameterPx)
      ? Math.max(this.minDiameterPx, diameterPx)
      : this.minDiameterPx;

    try {
      this.presenter.updateInkTrailStartPoint(ev, {
        color,
        diameter: safeDiameter,
      });
      return true;
    } catch {
      return false;
    }
  }

  public detach(): void {
    this.presenter = null;
  }
}
```

---

## 37.6 Workaround Triage Matrix (`WP01`–`WP12`) & Verification Test Matrix (`TP01`–`TP10`)

### 37.6.1 Stylus & Inking Workaround Triage Matrix (`WP01`–`WP12`)

| ID | Quirk / Failure Mode | Root Cause (Pinned Source) | Affected Platforms / Engines | Production Workaround | Status | Test Tier |
| --- | --- | --- | --- | --- | --- | --- |
| **WP01** | **Resting-palm dot flicker & micro-pan jumps** (`20–50 ms` phantom `touch` strokes before `pointercancel`) | Hardware/OS palm classifiers (`NeuralStylusPalmDetectionFilter`, HID `Confidence = 0`) emit initial `touch` frames before cancelling (`neural_stylus_palm_detection_filter.cc:255-365`). | Windows, Android, ChromeOS (all browsers) | Buffer initial single-touch strokes for `40 ms` (`PalmSafeCanvasGate`), reject contacts with `max(width, height) > 50` CSS px, auto-enable pen-only draw on direct-display pens, and roll back uncommitted strokes on `pointercancel` without interrupting active `pen` pointers. | `Active (must workaround)` | `Unit` + `Real device` |
| **WP02** | **Eraser end missed on `pointermove` / stuck tool after `pointercancel`** | `pointermove` sets `button: -1` (only `buttons & 32` stays set); Windows clears `PEN_FLAG_ERASER` on `WM_POINTERUP`; `pointercancel` always reports `button: -1, buttons: 0` (`pen_event_processor.cc:52-64`, `tldraw/useCanvasEvents.ts:22-58`). | Windows, Android, Linux (Chrome/Edge/Firefox) | Detect eraser via `button === 5 \|\| (buttons & 32) !== 0`, latch `kind: 'eraser'` per `pointerId` on `pointerdown`, and restore pre-eraser tool from that map on both `pointerup` and `pointercancel`. | `Active (must workaround)` | `Unit` + `WebDriver` |
| **WP03** | **iPadOS Apple Pencil hover ↔ contact `pointerId` split, `0` hover tilt, and premature `pointerout`/`pointerleave`** | Hover uses `WKMouseInteraction` (`NativeWebMouseEvent`, no tilt/azimuth, `mousePointerID`); contact uses `WKTouchEventsGestureRecognizer` (new `nextTouchIdentifier()`), and `PointerCaptureController.cpp:360-399` unconditionally fires `pointerout`/`pointerleave` on `pointerup`. | iPadOS Safari & `WKWebView` (Apple Pencil 2 / Pro) | Never correlate hover cursors and active strokes by `pointerId` on iPadOS; hide hover reticle on any `pointerdown(pen)` and show it on `pointermove(pen, buttons === 0)` regardless of `pointerId`. | `Active (must workaround)` | `Real device (iPadOS + Pencil)` |
| **WP04** | **Safari `pressure === 0` during active non-pressure contact** (Apple Pencil USB-C & touch) | `WKTouchEventsGestureRecognizer.mm:355-358` sets `force = 0` when `maximumPossibleForce === 0` and `PointerEventIOS.cpp:116` omits the PE L3 `0.5` fallback. | iPadOS / iOS Safari (`WKWebView`) | Never test `ev.pressure > 0` for contact; test `(buttons & (1 \| 32)) !== 0` (or active `pointerId` map) and substitute `0.5` when `isContact && pressure === 0`. | `Active (must workaround)` | `Unit` + `Real device` |
| **WP05** | **iPadOS Apple Pencil Scribble & double-tap zoom hijacking canvas strokes** | `WKScribbleController.mm:88-133` (`UIIndirectScribbleInteraction`, WebKit Bug `333440`) queries editable boxes in a *margin* around the landing stroke; double-taps trigger zoom loupe. | iPadOS 14–26 Safari / `WKWebView` | Apply `touch-action: none; -webkit-user-select: none;` on canvas, unmount or mark `disabled`/`readonly` hidden/nearby `<input>`/`<textarea>` proxies outside text-edit mode, and `preventDefault()` non-passive `touchstart`/`touchmove` when `touch.touchType === 'stylus'`. | `Active (must workaround)` | `Real device (iPadOS + Pencil)` |
| **WP06** | **Android 14–16 & Windows Stylus Handwriting stealing pen strokes near inputs** | Blink [`touch_action_util.cc:44-52`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/input/touch_action_util.cc#L44-L52) enables handwriting whenever `(effective_touch_action & kPan) == kPan` (`auto`/`manipulation`) on `kPen`/`kEraser`. | Android 14–16 Chrome/WebView, Windows 11 Chrome/Edge | Enforce `touch-action: none` on canvases; use `touch-action: pan-y` on vertical scroll toolbars to force Blink's `kInternalNotWritable` bit without losing scroll. | `Active (must workaround)` | `Real device (Android + S-Pen / Win11 + Pen)` |
| **WP07** | **Barrel button numbering & mid-stroke chord divergence** | Android `BUTTON_STYLUS_PRIMARY` → `button: 0` (`blink_event_util.cc:163`); Linux Wayland `BTN_STYLUS` → `button: 1` (`wayland_tablet_tool.cc:53`); Windows Firefox ignores mid-stroke chords (`nsWindow.cpp:8377-8400`); chorded presses fire `pointermove`, not `pointerdown`. | Cross-OS (Android, Linux Wayland, Windows Firefox) | Inspect `buttons` bitmask transitions inside `pointermove` (not just `pointerdown`); allow remapping `button: 1` (Wayland) and `button: 2` (Win/Android secondary) to barrel actions, and `preventDefault()` `contextmenu` on canvas. | `Active (must workaround)` | `Unit` + `Real device` |
| **WP08** | **`persistentDeviceId` returns `0` on Firefox pen/touch & `undefined` on Safari** | Gecko [`PointerEvent.cpp:420-429`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/events/PointerEvent.cpp#L420-L429) hardcodes `0` for all non-mouse events; Safari lacks the property; WinRT `IPenDevice` returns `0` for legacy pens without GUIDs. | Firefox 141+, Safari, older AES/MPP pens | Treat `persistentDeviceId > 0` strictly as a progressive enhancement for multi-pen tool binding; fall back to single-pen active tool state when `0` or `undefined`. | `Active (partial engine support)` | `Unit` + `WebDriver` |
| **WP09** | **`Apple Pencil Pro` `twist` (`0` default), Android Chrome `twist` (`0`), Android eraser zeroed tilt, and Firefox macOS unflipped `tiltY`** | WebKit gates `rollAngle` behind `ExposeRollAngleAsTwistEnabled: false`; Chromium Android hardcodes `GetTwist() = 0.f` and zeroes tilt on `ToolType::ERASER` (`blink_event_util.cc:734-745`); Firefox macOS skips Cocoa Y-flip (`nsCocoaWindow.mm:3633`). | iPadOS Safari, Android Chrome, Firefox macOS | Never make brush rotation depend exclusively on `twist` (provide azimuth/velocity-heading fallback); guard zeroed eraser tilt on Android; document macOS Firefox `tiltY` inversion if rendering tilt-directional brushes. | `Unfixable in web JS (graceful degradation)` | `Real device` |
| **WP10** | **`DelegatedInkTrailPresenter.updateInkTrailStartPoint()` throws `NotSupportedError` on `diameter === 0` or `NotAllowedError` on untrusted events** | Blink [`delegated_ink_trail_presenter.cc:43-63`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/modules/delegated_ink/delegated_ink_trail_presenter.cc#L43-L63) rejects `!(diameter > 0)`, `!isTrusted`, and invalid CSS colors; unsupported on Firefox/Safari. | Chrome 94+ / Edge 93+ (throws); Firefox/Safari (missing API) | Wrap in `DelegatedInkBridge` (`§37.5`): feature-detect `navigator.ink?.requestPresenter`, guard `ev.isTrusted`, verify `presentationArea.isConnected`, clamp `Math.max(1, diameter)`, and catch color/detachment exceptions fail-soft. | `Active (must workaround)` | `Unit` + `Browser (Chromium)` |
| **WP11** | **`getCoalescedEvents()` returns `[]` on Firefox Android or throws/vanishes on `http://`; `getPredictedEvents()` always `[]` on Firefox** | `[SecureContext]` removed `getCoalescedEvents` on HTTP in Chrome 129+; Firefox Android returns `[]`; Gecko `PointerEvent.cpp:508-521` stubs `GetPredictedEvents` (`bug 1550461`); WebKit populates only `touchIndex == 0` (`FIXME 284852`). | All engines (context/platform-specific) | Always guard `typeof ev.getCoalescedEvents === 'function'` and fall back to `[ev]` when empty; treat `getPredictedEvents()` strictly as optional ephemeral overlay ink clamped to `<= 24 ms`. | `Active (must workaround)` | `Unit` + `WebDriver` |
| **WP12** | **`getContext('2d', { desynchronized: true })` is a silent no-op on Safari/Firefox and flickers on Chromium if full-canvas cleared** | WebKit parses `desynchronized` in IDL (`CanvasRenderingContext2DSettings.idl:37`) without using it in `CanvasRenderingContext2DBase.cpp`; Firefox unsupported; Chromium front-buffer overlay exposes mid-frame clears. | All engines | Enable `desynchronized: true` + `alpha: false` **only** for incremental dirty-rect drawing canvases (never full-clear animation loops), and layer `DelegatedInkBridge` + ephemeral `getPredictedEvents()` on top for cross-engine low latency. | `Active (architectural constraint)` | `Real device (Win/CrOS/iPadOS)` |

### 37.6.2 Cross-Device Stylus & Inking Verification Test Matrix (`TP01`–`TP10`)

| Test ID | Scenario Under Test | Target Hardware / Environment | Expected Pass Criteria | Test Tier |
| --- | --- | --- | --- | --- |
| **TP01** | **Hover → Contact → Liftoff → Proximity Exit** | Surface Pen (Win11 Chrome & FF), S-Pen (Android Chrome), Apple Pencil 2/Pro (iPadOS Safari) | Hover cursor tracks at `buttons: 0, pressure: 0`; Win/Android keep single `pointerId` with zero `pointerout` on `pointerup`; iPadOS cleanly hides hover reticle on `pointerdown` and restores on post-`pointerup` hover without ghost cursors. | `Real device` + `WebDriver` |
| **TP02** | **Tail Eraser Lifecycle & `pointercancel` Tool Restore** | Surface Pen / Wacom EMR / Android `TOOL_TYPE_ERASER` + unit trace replay | `pointerdown(button: 5, buttons: 32)` switches to eraser; `pointermove(button: -1, buttons: 32)` keeps erasing; both `pointerup(button: 0)` and `pointercancel(button: -1)` restore the pre-eraser brush cleanly. | `Unit` + `WebDriver` + `Real device` |
| **TP03** | **Chorded Barrel Button Press Mid-Stroke & Hovering Barrel Click** | Surface Pen (Win11 Chrome), Wacom Wayland (`BTN_STYLUS` / `BTN_STYLUS2`), Android S-Pen | Mid-stroke barrel press detected on `pointermove` (`buttons` bitmask change) without dropping stroke; hovering barrel click does not open browser `contextmenu` over canvas; Android `BUTTON_STYLUS_PRIMARY` handled cleanly. | `Unit` + `Real device` |
| **TP04** | **Resting-Palm `pointercancel` Storm (20–50 ms)** | Windows 2-in-1, ChromeOS USI, Android tablet + deterministic unit trace replay | Palm `pointerdown(touch)` → 2 `pointermove` frames → `pointercancel` at `25 ms` paints **0 pixels** on dry/wet canvas, triggers **0** pan jumps, and leaves a concurrent active `pen` (or `eraser`) stroke completely uninterrupted. | `Unit` + `Real device` |
| **TP05** | **Simultaneous Pen + 2-Finger Pan/Zoom & Short Intentional Finger Tap** | Direct-display tablet in default mode & `penOnlyDraw` mode | In default mode, `<40 ms` finger tap commits cleanly on `pointerup`, while 2nd finger landing rolls back uncommitted dot and enters pan/zoom; in `penOnlyDraw` mode, 1 finger is ignored while 2-finger pan/zoom stays responsive. | `Unit` + `Real device` |
| **TP06** | **Safari Non-Pressure Contact (`pressure === 0`) & Spherical ↔ Tilt Roundtrip** | iPadOS Safari + Apple Pencil (USB-C) + unit tests | `normalizePenSample` detects contact via `buttons` and substitutes `pressure: 0.5` (`pressureIsSynthetic: true`); `tiltToSpherical` ↔ `sphericalToTilt` roundtrips `(30, 45)` and `(0, 0)` within `±1°` and handles `altitudeAngle === 0` without `NaN`/`Infinity`. | `Unit` + `Real device` |
| **TP07** | **OS Handwriting Interception Immunity (Android Stylus Writing & iPadOS Scribble)** | Android 15/16 Chrome + iPadOS 18–26 Safari with adjacent search `<input>` | Drawing fast strokes across the canvas—including `10 px` from an adjacent `<input>`—never triggers Android handwriting IME or iPadOS Scribble takeover; tapping intentionally inside the `<input>` still focuses and accepts handwriting normally. | `Real device` |
| **TP08** | **Coalesced Polyline Fidelity & Predicted Tail Horizon Clamp** | Chrome/Edge Desktop (`120–240 Hz` tablet), Safari 18.2+ iPadOS, Firefox Desktop & Android | Fast `1000 px/s` spirals render smoothly with all coalesced points (no polygonal chords); Firefox Android `[]` falls back to `[ev]`; Firefox `getPredictedEvents()` `[]` degrades silently; predicted samples `> 24 ms` ahead are discarded and never baked into permanent geometry. | `Unit` + `WebDriver` + `Real device` |
| **TP09** | **`DelegatedInkTrailPresenter` Edge-Case Resilience** | Chrome/Edge on Windows/ChromeOS + Safari/Firefox fallback | Zero uncaught exceptions when `pressure === 0` (`diameter` clamped to `>= 1`), when synthetic untrusted events dispatch, when canvas detaches from DOM, or when `navigator.ink` is absent on Firefox/Safari. | `Unit` + `Browser (Chromium/WebKit/Gecko)` |
| **TP10** | **`persistentDeviceId` Dual-Stylus Graceful Degradation** | Windows 11 Chrome (two MPP/Wacom pens) vs. Firefox 141+ vs. Safari | On Chrome with distinct hardware GUIDs (`persistentDeviceId > 0`), pen A draws ink while pen B erases/highlights independently; on Firefox (`0`) and Safari (`undefined`), gracefully collapses to shared single-pen tool state without key collisions. | `Unit` + `Real device` |

---

**Navigation:** [← Ch. 35: Soft Keyboards, Dynamic Viewports & Mid-Gesture Resize](../part_3_web_standards_and_css/35_virtual_keyboard_dynamic_viewports_and_mid_gesture_resize.md) | [Master Index](../README.md) | [Ch. 37: Runnable Cross-Browser Gesture Test Harnesses →](../part_7_testing_security_and_cookbook/37_runnable_cross_browser_gesture_test_harnesses.md)
