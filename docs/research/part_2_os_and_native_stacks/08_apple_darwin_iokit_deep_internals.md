<!-- Part 2 · OS & Native Input Stacks | Chapter 08 | Internal Section Prefix: §16 -->
> **Part 2 · OS & Native Input Stacks · Chapter 08** *(Internal section prefix: `§16`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 16 — Apple Darwin, IOKit, UIKit, AppKit, watchOS & visionOS Deep Input Internals

> **Scope**: This section dissects the low-level touch, stylus, trackpad, haptics, frame-pacing, scroll-physics, and spatial-input architectures across Apple's five primary operating systems — **iOS**, **iPadOS**, **macOS**, **watchOS**, and **visionOS**. It complements high-level UIKit/HIG gesture tables with exact kernel-to-responder delivery ordering, `UITouch` asynchronous property estimation and backfilling, ProMotion VRR/run-loop frame pacing (`CADisplayLink` and `UIUpdateLink`), `UIScrollView` physics and WWDC keynote derivations, Taptic Engine / Core Haptics latency mechanics, AppKit `NSEvent` trackpad and Force Touch phases, and watchOS/visionOS hardware-fused and privacy-isolated gesture paradigms.
>
> **Notation & Verification**: Private Darwin/UIKit daemons (`backboardd`, `BackBoardServices`, `FrontBoard`, internal `UIScrollView` delay recognizer) are explicitly distinguished from public SDK contracts. Every public symbol, enum case, default value, availability version, WWDC session number, and equation is verified against Apple Developer Documentation, Apple Archive guides, WWDC session materials, or official Apple announcements cited inline and collected in [§16.9](#169-authoritative-reference-index).

---

## Table of Contents

- [16.1 iOS / iPadOS Touch Delivery Pipeline](#161-ios--ipados-touch-delivery-pipeline)
  - [16.1.1 Hardware to App Run Loop (`IOHIDEvent` → `backboardd` → Mach IPC)](#1611-hardware-to-app-run-loop-iohidevent--backboardd--mach-ipc)
  - [16.1.2 SpringBoard System Gesture Gates & Edge Deferral](#1612-springboard-system-gesture-gates--edge-deferral)
  - [16.1.3 Hit-Testing: `hitTest(_:with:)` and `point(inside:with:)`](#1613-hit-testing-hittest_with-and-pointinsidewith)
  - [16.1.4 Exact Delivery Ordering: `UIGestureRecognizer` vs. `UIResponder`](#1614-exact-delivery-ordering-uigesturerecognizer-vs-uiresponder)
  - [16.1.5 The `UIControl` Precedence Exception (iOS 6.0+)](#1615-the-uicontrol-precedence-exception-ios-60)
  - [16.1.6 `isMultipleTouchEnabled` vs. `isExclusiveTouch` (and Documentation Nuance)](#1616-ismultipletouchenabled-vs-isexclusivetouch-and-documentation-nuance)
- [16.2 `UITouch` Deep Properties & Asynchronous Property Estimation](#162-uitouch-deep-properties--asynchronous-property-estimation)
  - [16.2.1 Persistence, `phase`, `timestamp`, `tapCount`, and `type`](#1621-persistence-phase-timestamp-tapcount-and-type)
  - [16.2.2 Geometry, Force & Stylus Orientation (`altitudeAngle`, `azimuthAngle`, `rollAngle`)](#1622-geometry-force--stylus-orientation-altitudeangle-azimuthangle-rollangle)
  - [16.2.3 Estimated Properties & Asynchronous Backfilling Pipeline](#1623-estimated-properties--asynchronous-backfilling-pipeline)
  - [16.2.4 Coalesced & Predicted Touches (`UIEvent`)](#1624-coalesced--predicted-touches-uievent)
  - [16.2.5 `UIHoverGestureRecognizer` (Apple Pencil Hover up to 12 mm)](#1625-uihovergesturerecognizer-apple-pencil-hover-up-to-12-mm)
  - [16.2.6 `UIPencilInteraction` (Double-Tap & Squeeze)](#1626-uipencilinteraction-double-tap--squeeze)
- [16.3 ProMotion VRR, Frame Pacing & Touch Latency](#163-promotion-vrr-frame-pacing--touch-latency)
  - [16.3.1 Hardware Refresh Ranges & Discrete ProMotion Cadences](#1631-hardware-refresh-ranges--discrete-promotion-cadences)
  - [16.3.2 Touch Scan Rate Decoupling (120 Hz Finger vs. 240 Hz Pencil)](#1632-touch-scan-rate-decoupling-120-hz-finger-vs-240-hz-pencil)
  - [16.3.3 `CADisplayLink`, `CAFrameRateRange` & `CADisableMinimumFrameDurationOnPhone`](#1633-cadisplaylink-caframeraterange--cadisableminimumframedurationonphone)
  - [16.3.4 Run Loop Touch Coalescing & `UIUpdateLink` Low-Latency Phases (iOS 18+)](#1634-run-loop-touch-coalescing--uiupdatelink-low-latency-phases-ios-18)
- [16.4 `UIScrollView` Internal Architecture & WWDC Physics Keynotes](#164-uiscrollview-internal-architecture--wwdc-physics-keynotes)
  - [16.4.1 Built-In Gesture Recognizers & Subclass Interception Hooks](#1641-built-in-gesture-recognizers--subclass-interception-hooks)
  - [16.4.2 Keyboard Dismissal, Paging, Deceleration & `targetContentOffset`](#1642-keyboard-dismissal-paging-deceleration--targetcontentoffset)
  - [16.4.3 Landmark WWDC Scroll & Touch Sessions (2014–2023)](#1643-landmark-wwdc-scroll--touch-sessions-20142023)
  - [16.4.4 Scroll & Spring Physics Formulas (Projection, Rubber-Banding, `duration`/`bounce`)](#1644-scroll--spring-physics-formulas-projection-rubber-banding-durationbounce)
- [16.5 Taptic Engine & Core Haptics Latency](#165-taptic-engine--core-haptics-latency)
  - [16.5.1 Actuator Landscape Across Apple Hardware](#1651-actuator-landscape-across-apple-hardware)
  - [16.5.2 `UIFeedbackGenerator` Hierarchy & `UICanvasFeedbackGenerator` (iOS 17.5+)](#1652-uifeedbackgenerator-hierarchy--uicanvasfeedbackgenerator-ios-175)
  - [16.5.3 `prepare()` Pre-Warming Lifecycle & Anti-Abuse Throttling](#1653-prepare-pre-warming-lifecycle--anti-abuse-throttling)
  - [16.5.4 Core Haptics (`CHHapticEngine`), Dynamic Parameters & AHAP](#1654-core-haptics-chhapticengine-dynamic-parameters--ahap)
  - [16.5.5 Companion Platform Haptic APIs (macOS, watchOS, SwiftUI)](#1655-companion-platform-haptic-apis-macos-watchos-swiftui)
- [16.6 macOS AppKit `NSEvent` / Trackpad / Force Touch Pipeline](#166-macos-appkit-nsevent--trackpad--force-touch-pipeline)
  - [16.6.1 `NSEvent.Phase` vs. `momentumPhase` & Resting-Finger `mayBegin` Interruption](#1661-nseventphase-vs-momentumphase--resting-finger-maybegin-interruption)
  - [16.6.2 High-Level Trackpad Gesture Events & Elastic Swipe Tracking](#1662-high-level-trackpad-gesture-events--elastic-swipe-tracking)
  - [16.6.3 Force Touch Pressure Pipeline (`stage`, `pressure`, `stageTransition`, `pressureBehavior`)](#1663-force-touch-pressure-pipeline-stage-pressure-stagetransition-pressurebehavior)
  - [16.6.4 Raw Multi-Touch via `NSTouch` (Immutable Snapshots & Normalized Coordinates)](#1664-raw-multi-touch-via-nstouch-immutable-snapshots--normalized-coordinates)
  - [16.6.5 `NSGestureRecognizer` vs. `UIGestureRecognizer` Architectural Comparison](#1665-nsgesturerecognizer-vs-uigesturerecognizer-architectural-comparison)
- [16.7 watchOS & visionOS Gesture Paradigms](#167-watchos--visionos-gesture-paradigms)
  - [16.7.1 watchOS: Digital Crown, Edge Swipes & S9 Double Tap (`handGestureShortcut`)](#1671-watchos-digital-crown-edge-swipes--s9-double-tap-handgestureshortcut)
  - [16.7.2 visionOS: Direct Touch, Indirect Look-and-Pinch & Eye-Gaze Privacy Barrier](#1672-visionos-direct-touch-indirect-look-and-pinch--eye-gaze-privacy-barrier)
  - [16.7.3 visionOS SwiftUI / RealityKit Spatial Gestures & 60 × 60 pt Ergonomics](#1673-visionos-swiftui--realitykit-spatial-gestures--60--60-pt-ergonomics)
- [16.8 Cross-Platform Apple Input Matrix & WebKit / Hammer.js Implications](#168-cross-platform-apple-input-matrix--webkit--hammerjs-implications)
- [16.9 Authoritative Reference Index](#169-authoritative-reference-index)

---

## 16.1 iOS / iPadOS Touch Delivery Pipeline

### 16.1.1 Hardware to App Run Loop (`IOHIDEvent` → `backboardd` → Mach IPC)

Every capacitive finger or active stylus contact on iOS/iPadOS traverses a strict multi-process boundary separating kernel hardware drivers, the system HID/compositor daemon, the system shell (`SpringBoard`), and the sandboxed application process:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ 1. HARDWARE / DIGITIZER                                                      │
│    Projected capacitive XY mutual-capacitance grid + Apple Pencil EM Rx      │
│    • Finger scan: 60 Hz (legacy) or 120 Hz (iPhone X+, ProMotion)            │
│    • Apple Pencil scan: 240 Hz (4.17 ms cadence); force/roll via RF/BLE link │
└──────────────────────────────────┬───────────────────────────────────────────┘
                                   │ SPI / Touch SoC interrupt
┌──────────────────────────────────▼───────────────────────────────────────────┐
│ 2. XNU KERNEL / IOKit                                                        │
│    Multi-touch driver decodes raw capacitance matrices & tip centroids       │
│    Packages immutable timestamped `IOHIDEvent` structures                    │
│    (mach_absolute_time -> seconds since boot while awake)                    │
└──────────────────────────────────┬───────────────────────────────────────────┘
                                   │ IOKit HID Event System
┌──────────────────────────────────▼───────────────────────────────────────────┐
│ 3. `backboardd` (Private System Daemon — BackBoardServices + Render Server)  │
│    • Manages physical sensors, screen dimming, brightness, HID routing       │
│    • Queries `FrontBoard` (`FBScene`) & Core Animation `CAContext` contextID │
│      for cross-process layer-tree hit-testing across visible scenes          │
│    • Evaluates system-wide gesture priority gates with `SpringBoard`         │
└──────────────┬───────────────────────────────────────┬───────────────────────┘
               │ System edge / shell gesture claimed   │ Scene touch routed
               ▼                                       ▼
┌──────────────────────────────┐     ┌─────────────────────────────────────────┐
│ `SpringBoard` (System Shell) │     │ 4. IPC Mach Port → App Process          │
│ Home indicator, App Switcher,│     │    App main `CFRunLoop` wakes on Mach   │
│ Control Center, Notification │     │    port event (Source1), drains queued  │
│ Center, Corner Screenshot,   │     │    HID packets (Source0), coalesces     │
│ Quick Note, Slide Over/Dock  │     │    high-rate samples before frame work  │
└──────────────────────────────┘     └─────────────────┬───────────────────────┘
                                                       │
                                     ┌─────────────────▼───────────────────────┐
                                     │ 5. UIKit Event Dispatch (Main Thread)   │
                                     │    `UIApplication.sendEvent(_:)`        │
                                     │       └─► `UIWindow.sendEvent(_:)`      │
                                     │             ├─► Hit-test (on `.began`)  │
                                     │             ├─► `UIGestureRecognizer`s  │
                                     │             │   (hit view + ancestors)  │
                                     │             └─► `UIResponder` methods   │
                                     │                 (hit view → next chain) │
                                     └─────────────────┬───────────────────────┘
                                                       │ `CATransaction` commit
                                     ┌─────────────────▼───────────────────────┐
                                     │ 6. Render Server (`backboardd` / GPU)   │
                                     │    `CAContext` IPC → rasterize/composite│
                                     │    → swap framebuffer → display scanout │
                                     └─────────────────────────────────────────┘
```

**Historical & Implementation Note (Private Internals)**: Apple deliberately abstracts steps 2–4 and does not publish public headers for `backboardd`, `BackBoardServices`, or `FrontBoard`. Early iOS versions (pre-iOS 7) wrapped touch payloads in `GraphicsServices` (`GSEvent`) structures; starting in iOS 7, modern UIKit consumes `IOHIDEvent` (IOKit HID) payloads directly over Mach IPC before wrapping them into pooled `UIEvent` and `UITouch` instances on the main thread ([Jacob's Tech Tavern: Touch to Pixels](https://blog.jacobstechtavern.com/p/ui-pipeline-internals); [Stack Overflow: iOS 7 `IOHIDEvent`](https://stackoverflow.com/questions/19093619/simulating-system-wide-touches-in-ios-7)). When a touch sequence starts inside a hosted scene (`FBScene`), `backboardd` matches the hit-tested Core Animation layer's `CAContext` `contextID` to locate the target app's Mach port.

### 16.1.2 SpringBoard System Gesture Gates & Edge Deferral

Before an edge-originating touch becomes a durable interaction inside an app, `SpringBoard`'s system-level gesture recognizers monitor it in parallel (via system gesture gates):
- **Bottom edge**: Home indicator swipe-up, App Switcher momentum pause, horizontal bottom-bar app switching, iPad Dock reveal.
- **Top edge**: Notification Center (top-left/center) and Control Center (top-right).
- **Bottom corners (iPadOS / Apple Pencil)**: Corner screenshot and Quick Note.

If a system gesture wins mid-flight, UIKit delivers **`touchesCancelled(_:with:)`** (and transitions active continuous `UIGestureRecognizer`s to `.cancelled`) to the app process.

To prevent accidental exits in full-screen games, drawing canvases, or edge-scrubbing controls, apps override [`UIViewController.preferredScreenEdgesDeferringSystemGestures`](https://developer.apple.com/documentation/uikit/uiviewcontroller/preferredscreenedgesdeferringsystemgestures) (iOS 11.0+, returning a [`UIRectEdge`](https://developer.apple.com/documentation/uikit/uirectedge) mask) and call [`setNeedsUpdateOfScreenEdgesDeferringSystemGestures()`](https://developer.apple.com/documentation/uikit/uiviewcontroller/setneedsupdateofscreenedgesdeferringsystemgestures()) whenever the deferred edges change. SwiftUI exposes the equivalent `.defersSystemGestures(on:)` modifier (see [SwiftUI Input and Event Modifiers](https://developer.apple.com/documentation/swiftui/view-input-and-events)). With deferral enabled, the *first* edge swipe is delivered to the app (while the Home indicator brightens as a visual cue); a *second* consecutive swipe invokes the system gesture.

### 16.1.3 Hit-Testing: `hitTest(_:with:)` and `point(inside:with:)`

When a new contact arrives in `UITouch.Phase.began`, `UIWindow` invokes [`hitTest(_:with:)`](https://developer.apple.com/documentation/uikit/uiview/hittest(_:with:)) at the root of the window's view hierarchy to locate the frontmost (deepest, highest z-order) candidate view — the **hit-test view**.

```swift
// Canonical conceptual behavior of UIView.hitTest(_:with:)
// Ref: https://developer.apple.com/documentation/uikit/uiview/hittest(_:with:)
// Ref: WWDC 2014 Session 235
override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    // 1. Visibility & interaction gate (prunes ENTIRE subtree if rejected!)
    guard isUserInteractionEnabled, !isHidden, alpha >= 0.01 else {
        return nil
    }

    // 2. Bounds containment test (even when clipsToBounds == false!)
    guard self.point(inside: point, with: event) else {
        return nil
    }

    // 3. Reverse-order depth-first search (last subview == frontmost visually)
    for subview in subviews.reversed() {
        let convertedPoint = subview.convert(point, from: self)
        if let hitView = subview.hitTest(convertedPoint, with: event) {
            return hitView
        }
    }

    // 4. No subview claimed the point; receiver is the hit-test view
    return self
}
```

**Critical Hit-Testing Rules & Pitfalls** (verified from [`UIView.hitTest(_:with:)`](https://developer.apple.com/documentation/uikit/uiview/hittest(_:with:)) and [`UIView.isUserInteractionEnabled`](https://developer.apple.com/documentation/uikit/uiview/isuserinteractionenabled)):

| Rule / Edge Case | Exact UIKit Behavior | Practical Consequence |
| :--- | :--- | :--- |
| **`alpha` threshold** | Apple's official documentation states: *"ignores view objects that are hidden, that have disabled user interactions, or that have an alpha level **less than 0.01**."* | Many third-party guides quote `alpha <= 0.01` (from floating-point rounding near `0.01f`). Never rely on exact `0.01` boundary; use `alpha = 0` or `isUserInteractionEnabled = false` to pass through, and `alpha = 0.02`+ if an invisible touch catcher is needed (or better, `backgroundColor = .clear` with `alpha = 1.0`). |
| **Transparent drawn content** | `hitTest(_:with:)` ignores pixel contents (including `backgroundColor = .clear` or transparent PNG pixels). | A `UIView` with `alpha = 1.0` and `backgroundColor = .clear` *still captures hits* across its entire `bounds`. |
| **`clipsToBounds == false` overflow** | Because `point(inside:with:)` checks `bounds` *before* recursing into `subviews`, a child extending outside an unclipped parent's bounds is **not hit-tested** by default. | Must override `hitTest(_:with:)` or `point(inside:with:)` on the parent to forward out-of-bounds touches ([Apple QA1812](https://developer.apple.com/library/archive/qa/qa2013/qa1812.html)). |
| **Subclass defaults for `isUserInteractionEnabled`** | `UIView` defaults to `true`, but `UILabel` and `UIImageView` override it to `false`. | Attaching a `UITapGestureRecognizer` to a `UIImageView` silently fails unless `isUserInteractionEnabled = true` is explicitly set. |
| **Active `UIView` animations** | User interaction is temporarily disabled on animated views regardless of `isUserInteractionEnabled`. | Pass `.allowUserInteraction` in `UIView.AnimationOptions` to keep animating views tappable (note: during animations, test against `layer.presentation()` if hit-testing mid-flight). |
| **Subtree pruning** | Returning `nil` from `isUserInteractionEnabled = false`, `isHidden = true`, or `alpha < 0.01` blocks *all* descendants. | To make a container pass through while keeping its buttons tappable, keep `isUserInteractionEnabled = true` and override `hitTest(_:with:)` to return `nil` when `super.hitTest(...) == self` (the WWDC14 Session 235 overlay technique). |
| **Enlarging tiny touch targets** | Override `point(inside:with:)` to expand `bounds` (e.g. `insetBy(dx:dy:)` to reach at least `44 × 44 pt` / radius `22 pt`) without altering visual layout. | Demonstrated in [WWDC 2014 Session 235](https://wwdcnotes.com/documentation/wwdc14-235-advanced-scrollviews-and-touch-handling-techniques/). |
| **Per-touch latching** | Hit-testing runs **once** on `.began`. The resulting `UITouch.view` stays pinned to the hit-test view for `.moved`, `.stationary`, `.ended`, and `.cancelled`, even if the finger drags completely outside the window bounds. | `UIGestureRecognizer`s collected during `.began` (hit-test view + all ancestors) are bound to `touch.gestureRecognizers` for the touch's lifetime. |

### 16.1.4 Exact Delivery Ordering: `UIGestureRecognizer` vs. `UIResponder`

A fundamental architectural principle of UIKit is that **`UIGestureRecognizer` instances are NOT part of the `UIResponder` chain**, yet **every recognizer attached to the hit-test view AND any of its ancestor views observes touches *BEFORE* the hit-test view's `UIResponder` methods** (`touchesBegan(_:with:)`, `touchesMoved(_:with:)`, `touchesEnded(_:with:)`, `touchesCancelled(_:with:)`) ([`UIGestureRecognizer`](https://developer.apple.com/documentation/uikit/uigesturerecognizer); [`UIGestureRecognizer.touchesEnded(_:with:)`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/touchesended(_:with:))).

```text
                           ┌──────────────────────────────────────┐
                           │        UIWindow.sendEvent(_:)        │
                           └──────────────────┬───────────────────┘
                                              │ (1) First pass: ALL bound UIGestureRecognizers
                                              │     (on hit-test view + every superview up to UIWindow)
                                              ▼
                       ┌──────────────────────────────────────────────┐
                       │ UIGestureRecognizer State Machine Evaluation │
                       │  Discrete:   possible ──► recognized (==ended)│
                       │                      └──► failed             │
                       │  Continuous: possible ──► began ─► [changed] │
                       │                              ├──► ended      │
                       │                              └──► cancelled  │
                       └──────────────────────┬───────────────────────┘
                                              │ (2) Gated by:
                                              │   • delaysTouchesBegan   (default: false)
                                              │   • cancelsTouchesInView (default: true)
                                              │   • delaysTouchesEnded   (default: true)
                                              │   • ignore(_:for:)
                                              │   • UIControl exception  (iOS 6+)
                                              ▼
                       ┌──────────────────────────────────────────────┐
                       │ Hit-Test View (UIResponder)                  │
                       │ touchesBegan / Moved / Ended / Cancelled     │
                       └──────────────────────┬───────────────────────┘
                                              │ If unhandled (calls super)
                                              ▼
                       ┌──────────────────────────────────────────────┐
                       │ UIResponder Chain (`next`)                   │
                       │ superview → ... → UIViewController →         │
                       │ UIWindow → UIWindowScene → UIApplication →   │
                       │ AppDelegate (discarded if unhandled)         │
                       └──────────────────────────────────────────────┘
```

#### State Machine Note
[`UIGestureRecognizer.State`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/state-swift.enum/possible) contains `possible`, `began`, `changed`, `ended`, `cancelled`, `failed`, plus static alias `recognized` (synonymous with `ended`). Subclasses must import `UIKit.UIGestureRecognizerSubclass` (`<UIKit/UIGestureRecognizerSubclass.h>`) to make `state` read-write, and **must implement `reset()`** to clear tracking state — because if another recognizer wins or failure occurs, UIKit silently stops delivering `touchesEnded`/`touchesCancelled` and calls `reset()` directly.

#### Delivery-Control Properties & `ignore(_:for:)`

| Property / Method | Default | Exact Effect on Touch Delivery to the Hit-Test View |
| :--- | :--- | :--- |
| [`cancelsTouchesInView`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/cancelstouchesinview) | **`true`** | When the recognizer transitions to `.recognized` / `.began`, pending touches in the gesture are withheld from the view and **previously delivered touches are cancelled** via `touchesCancelled(_:with:)`. When `false`, the view keeps receiving the full sequence alongside the recognizer. |
| [`delaysTouchesBegan`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/delaystouchesbegan) | **`false`** | When `false`, `touchesBegan` and `touchesMoved` are delivered to the view in the same event turn (immediately *after* recognizers inspect them). When `true`, `UIWindow` withholds `.began` (and subsequent `.moved`) while the recognizer remains `.possible`. If it recognizes, withheld touches are **discarded** (view never sees `touchesBegan` or `touchesCancelled`). If it transitions to `.failed`, `UIWindow` flushes `touchesBegan(_:with:)` (and optionally `touchesMoved(_:with:)` for the latest location). |
| [`delaysTouchesEnded`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/delaystouchesended) | **`true`** | While the recognizer remains `.possible`, `UIWindow` withholds `.ended` from the view. If the recognizer recognizes (e.g., double-tap timeout completes a tap), pending `.ended` becomes `touchesCancelled(_:with:)` (assuming `cancelsTouchesInView == true`). If the recognizer fails, `UIWindow` delivers `touchesEnded(_:with:)`. |
| [`ignore(_:for:)`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/ignore(_:for:)-5f685) | *(method)* | **Called, never overridden** (inside a subclass's `touchesBegan` / `touchesMoved`). Unbinds that specific `UITouch` (or `UIPress` via overload) from the recognizer for the rest of the sequence. **Crucially, `UIGestureRecognizer` does NOT cancel ignored touches on the view**, even if the recognizer later recognizes using other touches. Has the same per-touch exclusion effect as returning `false` from `gestureRecognizer(_:shouldReceive:)`. |

#### Concrete Timeline Traces (e.g., Single-Tap Recognizer + Custom View)

1. **All defaults (`delaysTouchesBegan = false`, `cancelsTouchesInView = true`, `delaysTouchesEnded = true`)**:
   - Touch down → Recognizer `touchesBegan` (stays `.possible`) → View `touchesBegan` (fires immediately; e.g. highlights button).
   - Touch up → Recognizer `touchesEnded` (transitions to `.recognized`!) → Recognizer fires target-action → View receives **`touchesCancelled`** (NOT `touchesEnded`!).
2. **With `delaysTouchesBegan = true` (e.g., `UIScrollView`'s internal delay recognizer)**:
   - Touch down → Recognizer `touchesBegan` (`.possible`) → View receives *nothing*.
   - If Recognizer recognizes → View receives *nothing at all* (zero highlight flash!).
   - If Recognizer fails (e.g. timer expires or gesture invalidated) → View receives delayed `touchesBegan` (+ current `touchesMoved` if finger moved).
3. **With `delaysTouchesEnded = true` + double-tap dependency (`singleTap.require(toFail: doubleTap)`)**:
   - First finger lifts → `doubleTap` stays `.possible` waiting for the double-tap timeout window → View's `touchesEnded` is **delayed** until the window expires. Setting `delaysTouchesEnded = false` removes that lift latency on views at the cost of double-processing if the gesture later recognizes.
4. **Co-existence (`cancelsTouchesInView = false`, `delaysTouchesBegan = false`, `delaysTouchesEnded = false`)**:
   - Both recognizer and view receive the complete `began → moved → ended` stream without cancellation.

#### Inter-Recognizer Arbitration Hooks

- **Mutual exclusivity by default**: Recognizers on the same view or ancestor/descendant chain prevent each other from recognizing simultaneously. Sibling views' recognizers do *not* interact unless their touches share a common ancestor recognizer.
- **Static failure requirements**: `r1.require(toFail: r2)` suspends `r1` from recognizing until `r2` enters `.failed` (it does *not* force `r2` to fail).
- **Dynamic delegate hooks** ([`UIGestureRecognizerDelegate`](https://developer.apple.com/documentation/uikit/uigesturerecognizerdelegate)):
  - `gestureRecognizer(_:shouldReceive:)` (pre-delivery filter before `touchesBegan`)
  - `gestureRecognizerShouldBegin(_:)` (called right as a recognizer attempts to leave `.possible`)
  - `gestureRecognizer(_:shouldRecognizeSimultaneouslyWith:)` (opt-in simultaneous recognition; beware returning `true` unconditionally!)
  - `gestureRecognizer(_:shouldRequireFailureOf:)` & `gestureRecognizer(_:shouldBeRequiredToFailBy:)`
- **Subclass class-level overrides**: `canPrevent(_:)`, `canBePrevented(by:)`, `shouldRequireFailure(of:)`, `shouldBeRequiredToFail(by:)`.

### 16.1.5 The `UIControl` Precedence Exception (iOS 6.0+)

Prior to iOS 6, attaching a `UITapGestureRecognizer` to a parent view (e.g., to dismiss a keyboard) notoriously swallowed taps on child `UIButton` instances because ancestor recognizers observe touches first and cancel the view's touches on recognition.

Starting in **iOS 6.0**, Apple altered built-in `UIControl` subclasses so their **default control actions prevent overlapping gesture recognizers attached to *ancestor* views** (implemented via [`UIView.gestureRecognizerShouldBegin(_:)`](https://developer.apple.com/documentation/uikit/uiview/gesturerecognizershouldbegin(_:)) returning `false` when an ancestor recognizer attempts to transition out of `.possible` on a hit-tested control):

- **Single-finger single tap** on `UIButton`, `UISwitch`, `UIStepper`, `UISegmentedControl`, and `UIPageControl`.
- **Single-finger swipe** on the knob of a `UISlider` in a direction **parallel** to the slider.
- **Single-finger pan** on the knob of a `UISwitch` in a direction **parallel** to the switch.

**Two crucial caveats** (from Apple's *Event Handling Guide for iOS*, archived and quoted in [Stack Overflow](https://stackoverflow.com/questions/41098032/how-does-uigesturerecognizer-works-with-uiresponder-chain) and [Programming iOS Ch. 18](https://www.apeth.com/iOSBook/ch18.html)):
1. **Direct attachment overrides the control**: If a gesture recognizer is attached **directly** to the `UIButton` / `UISlider` itself (rather than a parent/ancestor view), the recognizer *wins* and receives the event first.
2. **Non-overlapping gestures and custom `UIControl` subclasses**: A *double-tap* recognizer on a parent view still overlaps/fires differently, and a custom `UIControl` subclass receives **no** automatic protection unless it overrides `gestureRecognizerShouldBegin(_:)` itself!

### 16.1.6 `isMultipleTouchEnabled` vs. `isExclusiveTouch` (and Documentation Nuance)

| Property on `UIView` | Default | Scope | Behavior When `false` | Behavior When `true` |
| :--- | :--- | :--- | :--- | :--- |
| [`isMultipleTouchEnabled`](https://developer.apple.com/documentation/uikit/uiview/ismultipletouchenabled) | **`false`** | **Single view** (multiple fingers landing inside `self`) | The view's `UIResponder` methods receive **only the first touch** starting inside its bounds; subsequent concurrent touches targeting `self` are ignored until the first ends. Other views in the window can still receive touches. | The view receives **all concurrent touches** starting inside its bounds. |
| [`isExclusiveTouch`](https://developer.apple.com/documentation/uikit/uiview/isexclusivetouch) | **`false`** | **Window-wide** (all other views in the same `UIWindow`) | Touches may start concurrently in sibling/other views while `self` is tracking a touch. | **Bidirectional active-touch mutex**: (a) While `self` has an active touch, touches targeting *other* views in the same `UIWindow` are blocked. (b) While *any other* view in the same `UIWindow` already has an active touch, `self` refuses new touches. |

> **Subtle Apple Documentation Contradiction**:
> - [`UIView.isMultipleTouchEnabled`](https://developer.apple.com/documentation/uikit/uiview/ismultipletouchenabled) explicitly documents: *"This property **does not affect** the gesture recognizers attached to the view. Gesture recognizers receive all touches that occur in the view."* (This is why `UIPinchGestureRecognizer` and `UIRotationGestureRecognizer` work out of the box on a vanilla `UIView` whose `isMultipleTouchEnabled` is `false`.)
> - Conversely, [`UIGestureRecognizer.touchesEnded(_:with:)`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/touchesended(_:with:)) carries a legacy sentence stating you must set `isMultipleTouchEnabled = true` on the attached view to receive multiple touches. In runtime UIKit, `UIView.isMultipleTouchEnabled` governs `UIResponder` touch delivery to that view, while gesture recognizers observe multi-touch events directly from `UIWindow`. (Also, a parent view can still see multiple touches via responder-chain forwarding from two *different* single-touch subviews.)
>
> **Common `isExclusiveTouch` Misconception**: Setting `isExclusiveTouch = true` does **not** make a view modal! If the user is *not* currently touching the exclusive view, touches on other buttons in the window proceed normally. To prevent simultaneous dual-button taps across a toolbar, set `isExclusiveTouch = true` on **every** button in the toolbar.

---

## 16.2 `UITouch` Deep Properties & Asynchronous Property Estimation

### 16.2.1 Persistence, `phase`, `timestamp`, `tapCount`, and `type`

Unlike macOS `NSTouch` (immutable per-event snapshots), a UIKit [`UITouch`](https://developer.apple.com/documentation/uikit/uitouch) instance **persists and mutates in place** throughout an entire multi-touch contact sequence. Apps may hold references to `UITouch` pointers during a sequence (releasing them on `.ended`/`.cancelled`), but **must copy value fields** (`location`, `timestamp`, `force`, etc.) when recording stroke histories.

#### `UITouch.Phase` (8 Cases)

Verified against [`UITouch.Phase`](https://developer.apple.com/documentation/uikit/uitouch/phase-swift.enum/began) and [`regionEntered`](https://developer.apple.com/documentation/uikit/uitouch/phase-swift.enum/regionentered):

| Case | Availability | Semantics |
| :--- | :--- | :--- |
| `.began` | iOS 2.0+ | Finger/stylus pressed down on screen (or indirect pointer button pressed). |
| `.moved` | iOS 2.0+ | Active contact moved since the previous event. |
| `.stationary` | iOS 2.0+ | Contact remains pressed down and has *not* moved since the previous event (present in `event.allTouches` when another finger moves). |
| `.ended` | iOS 2.0+ | Contact lifted from screen (or pointer button released). |
| `.cancelled` | iOS 2.0+ | System aborted tracking (e.g., face proximity sensor during call, incoming alert, palm rejection, SpringBoard system gesture, or recognizer cancellation). |
| `.regionEntered` | iOS/iPadOS 13.4+ | Pointer / touch entered a window's region without pressing down yet. |
| `.regionMoved` | iOS/iPadOS 13.4+ | Pointer / touch is hovering/moving inside a window without pressing down. |
| `.regionExited` | iOS/iPadOS 13.4+ | Pointer / touch exited the window's region. |

#### `UITouch.TouchType`

Verified against [`UITouch.TouchType`](https://developer.apple.com/documentation/uikit/uitouch/touchtype) and [`UIApplicationSupportsIndirectInputEvents`](https://developer.apple.com/documentation/bundleresources/information-property-list/uiapplicationsupportsindirectinputevents):

| Case | Availability | Semantics |
| :--- | :--- | :--- |
| `.direct` | iOS 9.0+ | Direct finger contact on the touchscreen. |
| `.indirect` | iOS 9.0+ | Non-screen indirect touch surface (e.g., Siri Remote touch surface on tvOS). |
| `.pencil` | iOS 9.1+ | Apple Pencil contact (replaced deprecated alias `.stylus`). |
| `.indirectPointer` | iPadOS 13.4+ | Button-based indirect pointing device (mouse / trackpad click from press to release). |

> **`UIApplicationSupportsIndirectInputEvents` Info.plist Caveat**: When this Boolean key is `false` (`NO`), UIKit synthesizes compatibility events on iPadOS: mouse/trackpad clicks arrive as **`UITouch.TouchType.direct`**, and trackpad pinch/rotate gestures generate *fake paired touches* a fixed distance apart, which can unintentionally trigger custom touch-based recognizers!

#### `timestamp` and `tapCount`

- **`timestamp: TimeInterval`** ([`UITouch.timestamp`](https://developer.apple.com/documentation/uikit/uitouch/timestamp)): Seconds since last system startup *while awake* — identical clock domain to [`ProcessInfo.processInfo.systemUptime`](https://developer.apple.com/documentation/foundation/processinfo/systemuptime) (and `CACurrentMediaTime()` / `UIEvent.timestamp`). Never compare against `Date().timeIntervalSince1970` (wall-clock NTP/DST jumps corrupt velocity calculations).
- **`tapCount: Int`**: Number of consecutive taps at approximately the same location for this touch sequence (note: for reliable multi-tap disambiguation, prefer `UITapGestureRecognizer`).

### 16.2.2 Geometry, Force & Stylus Orientation (`altitudeAngle`, `azimuthAngle`, `rollAngle`)

| Member | Type / Units | Availability | Exact Coordinate / Sensor Definition |
| :--- | :--- | :--- | :--- |
| [`location(in:)`](https://developer.apple.com/documentation/uikit/uitouch/location(in:)-8rd36) | `CGPoint` (pt) | iOS 2.0+ | Current touch point in target view (or window coordinates if `view == nil`). Paired with `previousLocation(in:)`. |
| [`preciseLocation(in:)`](https://developer.apple.com/documentation/uikit/uitouch/preciselocation(in:)) | `CGPoint` (pt) | iOS 9.1+ | Sub-pixel precision location (when available, e.g., Apple Pencil). Paired with `precisePreviousLocation(in:)`. **Apple warning**: *Never use for hit-testing* — a hit-tested touch's precise coordinate can lie slightly outside the view's bounds! |
| `majorRadius` | `CGFloat` (pt) | iOS 8.0+ | Estimated capacitive contact ellipse major-axis radius in points. |
| [`majorRadiusTolerance`](https://developer.apple.com/documentation/uikit/uitouch/majorradiustolerance) | `CGFloat` (pt) | iOS 8.0+ | Accuracy bound: true radius lies in `[majorRadius - tolerance, majorRadius + tolerance]`. |
| [`force`](https://developer.apple.com/documentation/uikit/uitouch/force) | `CGFloat` (normalized) | iOS 9.0+ | Contact force on 3D Touch or Apple Pencil devices, where **`1.0` = predetermined average touch force** (system constant, not user-calibrated). `0.0` if unsupported. |
| [`maximumPossibleForce`](https://developer.apple.com/documentation/uikit/uitouch/maximumpossibleforce) | `CGFloat` | iOS 9.0+ | Upper bound of `force` for normalizing relative pressure (`force / maximumPossibleForce`). |
| [`altitudeAngle`](https://developer.apple.com/documentation/uikit/uitouch/altitudeangle) | `CGFloat` (radians) | iOS 9.1+ | Tilt above screen plane: **`0`** = parallel (flat on glass), **`π/2`** = perpendicular (straight up). |
| [`azimuthAngle(in:)`](https://developer.apple.com/documentation/uikit/uitouch/azimuthangle(in:)) | `CGFloat` (radians) | iOS 9.1+ | In-plane compass direction of the **cap end** (opposite the tip): **`0` rad** along **`+x` axis**; increases **clockwise** around the tip in UIKit's y-down coordinate system. |
| [`azimuthUnitVector(in:)`](https://developer.apple.com/documentation/uikit/uitouch/azimuthunitvector(in:)) | `CGVector` | iOS 9.1+ | Unit vector $(\cos\theta, \sin\theta)$ pointing along the azimuth (avoids repeated `cos`/`sin` calls). |
| [`rollAngle`](https://developer.apple.com/documentation/uikit/uitouch/rollangle) | `CGFloat` (radians) | **iOS/iPadOS 17.5+**, visionOS 1.2+ | **Apple Pencil Pro** internal gyroscope barrel-roll angle around the stylus longitudinal axis. Returns `0` on models without barrel-roll support. |

#### Subtle Physics Trap: Axial vs. Perpendicular Apple Pencil Force

```text
          cap end
            ╱
           ╱  Apple Pencil barrel
          ╱   measured axial sensor: `touch.force`
         ╱
        ╱  α = altitudeAngle  (0 = flat, π/2 = upright)
  ─────●────────────────────── iPad glass surface
       │
       ▼  Normal reaction / perpendicular force F_⊥
```

Per [`UITouch.force`](https://developer.apple.com/documentation/uikit/uitouch/force) and Apple's official article [Computing the perpendicular force of Apple Pencil](https://developer.apple.com/documentation/uikit/computing-the-perpendicular-force-of-apple-pencil), Apple Pencil measures compression **along the longitudinal axis of the barrel**, unlike 3D Touch which measures force normal to the display glass. On a low-friction glass surface, a downward perpendicular force $F_\perp$ produces an axial compression component $F_{\text{axial}} = F_\perp \sin(\alpha)$. Therefore, Apple's official conversion to recover the equivalent perpendicular (3D Touch–consistent) force divides by $\sin(\alpha)$:

$$F_\perp = \frac{\text{touch.force}}{\sin(\text{touch.altitudeAngle})}$$

*(Always clamp `altitudeAngle` away from `0` — e.g., `max(altitudeAngle, 0.05)` — to prevent division-by-zero blowups when the Pencil lies nearly flat!)*

### 16.2.3 Estimated Properties & Asynchronous Backfilling Pipeline

**Why Estimation Exists**: When Apple Pencil touches an iPad screen, the display's capacitive/EM digitizer detects the tip's 2D `(x, y)` coordinates *immediately* on-device at up to **240 Hz**. However, tip **`force`** and **`rollAngle`** are sampled by sensors *inside the stylus* and transmitted wirelessly over the air to the iPad ([`UITouch.estimatedProperties`](https://developer.apple.com/documentation/uikit/uitouch/estimatedproperties)). Blocking touch delivery until the wireless packet arrives would add unacceptable ink latency. Instead, UIKit:

1. Immediately dispatches the `UITouch` with **estimated placeholder values** for delayed fields.
2. Tags which properties are currently estimates in `estimatedProperties` and which are **expected to receive a retroactive patch** in `estimatedPropertiesExpectingUpdates` (both of type [`UITouch.Properties`](https://developer.apple.com/documentation/uikit/uitouch/properties) `OptionSet`).
3. Assigns a monotonically increasing key **`estimationUpdateIndex: NSNumber?`** (`nil` if no properties are estimated or updated).
4. Once the wireless packet arrives (often 1–2 frames later) — **or** when the system decides no update will arrive (e.g., near display edges where tilt sensors cannot lock) — UIKit invokes **`touchesEstimatedPropertiesUpdated(_:)`** on both [`UIResponder`](https://developer.apple.com/documentation/uikit/uiresponder/touchesestimatedpropertiesupdated(_:)) and `UIGestureRecognizer`!

```text
Time ──►  t = 0 ms (Frame N)                     t = ~8–16 ms (Frame N+1 or N+2)
          ┌───────────────────────────────┐      ┌────────────────────────────────────────┐
Digitizer │ Tip (x,y) sensed locally      │      │                                        │
          │ → UIKit emits UITouch #42     │      │                                        │
          │   estimatedProperties: [.force│      │                                        │
          │     , .azimuth, .altitude]    │      │                                        │
          │   expectingUpdates: [.force]  │      │                                        │
          │   estimationUpdateIndex: 42   │      │                                        │
          └──────────────┬────────────────┘      │                                        │
                         │ Render immediately    │                                        │
                         │ with estimated width  │                                        │
Pencil RF                │                ... ───► RF packet with true force arrives      │
                         │                       │ → touchesEstimatedPropertiesUpdated    │
                         │                       │   touch.estimationUpdateIndex == 42    │
                         │                       │   touch.expectingUpdates == []         │
                         │                       │   touch.force == <measured true value> │
                         ▼                       └──────────────────┬─────────────────────┘
App Model  pending[42] = strokeSample                               │ Look up pending[42],
                                                                    ▼ patch strokeSample.force,
                                                                      re-tessellate segment,
                                                                      remove pending[42]!
```

#### `UITouch.Properties` OptionSet Flags

Verified against [`UITouch.Properties`](https://developer.apple.com/documentation/uikit/uitouch/properties):

| Flag | Meaning |
| :--- | :--- |
| `.force` | Pressure value is estimated / awaiting stylus telemetry. |
| `.azimuth` | In-plane cap orientation angle is estimated. |
| `.altitude` | Stylus tilt angle is estimated. |
| `.location` | Touch `(x, y)` coordinate is estimated. |
| `.roll` | Apple Pencil Pro barrel-roll angle is estimated (iOS/iPadOS 17.5+). |

#### Distinguishing `estimatedProperties` vs. `estimatedPropertiesExpectingUpdates`

| Check inside `touchesEstimatedPropertiesUpdated(_:)` | Meaning |
| :--- | :--- |
| Flag cleared from **both** `expectingUpdates` and `estimatedProperties` | True measured sensor value arrived; patch stored sample! |
| Flag cleared from `expectingUpdates`, **still set** in `estimatedProperties` | Sensor could not finalize (e.g., Pencil near screen edge); **no further update is coming** — keep final value / apply fallback curve and evict from pending map so memory does not leak! |
| `expectingUpdates.isEmpty` on initial `.began`/`.moved` | No updates expected for this sequence; do not hold dictionary entry (and apply custom force curve if desired per [`UITouch.force`](https://developer.apple.com/documentation/uikit/uitouch/force)). |

```swift
// Canonical backfilling pattern (ref: Apple "Handling input from Apple Pencil")
final class StrokeBuffer {
    private var pendingSamples: [NSNumber: StrokeSample] = [:]

    func record(_ touch: UITouch, in view: UIView) {
        let sample = StrokeSample(
            location: touch.preciseLocation(in: view),
            timestamp: touch.timestamp,
            force: touch.force,
            altitude: touch.altitudeAngle,
            azimuth: touch.azimuthAngle(in: view),
            roll: touch.rollAngle,
            expecting: touch.estimatedPropertiesExpectingUpdates
        )
        if !sample.expecting.isEmpty, let idx = touch.estimationUpdateIndex {
            pendingSamples[idx] = sample
        }
        appendToActiveStroke(sample)
    }

    func applyEstimatedUpdates(_ touches: Set<UITouch>, in view: UIView) {
        for touch in touches {
            guard let idx = touch.estimationUpdateIndex,
                  let sample = pendingSamples[idx] else { continue }
            let remaining = touch.estimatedPropertiesExpectingUpdates
            let resolved = sample.expecting.subtracting(remaining)

            if resolved.contains(.force)    { sample.force = touch.force }
            if resolved.contains(.altitude) { sample.altitude = touch.altitudeAngle }
            if resolved.contains(.azimuth)  { sample.azimuth = touch.azimuthAngle(in: view) }
            if resolved.contains(.location) { sample.location = touch.preciseLocation(in: view) }
            if resolved.contains(.roll)     { sample.roll = touch.rollAngle }

            sample.expecting = remaining
            if remaining.isEmpty {
                pendingSamples.removeValue(forKey: idx)
            }
            markStrokeSegmentDirty(sample)
        }
    }
}
```

### 16.2.4 Coalesced & Predicted Touches (`UIEvent`)

Because digitizer sampling (120 Hz finger / 240 Hz Apple Pencil) outpaces display refresh / main-thread UI delivery (60 Hz or 120 Hz), UIKit exposes two complementary sub-frame APIs on `UIEvent`:

| API | Includes delivered `touch`? | Lifespan / Persistence | Purpose |
| :--- | :--- | :--- | :--- |
| [`event.coalescedTouches(for: touch)`](https://developer.apple.com/documentation/uikit/getting-high-fidelity-input-with-coalesced-touches) | **YES** (last element of returned `[UITouch]?` is the delivered `touch`) | Must be retrieved **immediately during the event callback**; not guaranteed available afterward. | Recover all real intermediate hardware samples (e.g., 4 samples per 60 Hz frame or 2 per 120 Hz frame for 240 Hz Pencil) to eliminate polygonal chord artifacts on fast curves. |
| [`event.predictedTouches(for: touch)`](https://developer.apple.com/documentation/uikit/uievent/predictedtouches(for:)) | **NO** (contains only *future* speculative touches ordered chronologically) | **Strictly temporary** — must be drawn to a throwaway overlay/tail and **discarded** upon receipt of the very next real touch event! | Visually mask input-to-photon pipeline latency during fast drags/strokes. |

**Apple Pencil Latency Evolution**:
- **2017 iPad Pro (ProMotion 120 Hz)**: Apple achieved **20 ms** advertised Pencil latency via 240 Hz scan + 120 Hz display ([Apple Newsroom, June 2017](https://www.apple.com/newsroom/2017/06/ipad-pro-10-5-and-12-9-inch-models-introduces-worlds-most-advanced-display-breakthrough-performance/)).
- **2019 iPadOS 13**: Enhanced trajectory prediction algorithms + `PencilKit` reduced perceived Apple Pencil latency to as low as **9 ms** ([Apple Newsroom, June 2019](https://www.apple.com/sa/newsroom/2019/06/the-new-ipados-powers-unique-experiences-designed-for-ipad/)).

### 16.2.5 `UIHoverGestureRecognizer` (Apple Pencil Hover up to 12 mm)

Introduced on **M2 iPad Pro (2022)** with iPadOS 16 ([Apple Newsroom, Oct 2022](https://www.apple.com/uk/newsroom/2022/10/apple-introduces-next-generation-ipad-pro-supercharged-by-the-m2-chip/)), Apple Pencil hover detects electromagnetic signals emitted by the stylus tip at distances up to **12 mm above the glass** (also supported on M4/M5 iPad Pro, M2/M3/M4 iPad Air, and iPad mini A17 Pro). Tilt and azimuth during hover were added in **iPadOS 16.4**, and barrel-roll during hover arrived in **iPadOS 17.5** (Apple Pencil Pro).

[`UIHoverGestureRecognizer`](https://developer.apple.com/documentation/uikit/uihovergesturerecognizer) operates on **iPadOS and macOS / Mac Catalyst** (it is explicitly a no-op on iPhone/iOS):

- **`zOffset: CGFloat`** ([`zOffset`](https://developer.apple.com/documentation/uikit/uihovergesturerecognizer/zoffset)): Normalized hover height — **`1.0` at maximum distance (~12 mm)**, approaching **`0.0` at screen contact** (`0.0` on devices/trackpads without z-height sensing).
- **`altitudeAngle: CGFloat`**, **`azimuthAngle(in: UIView?) -> CGFloat`**, **`azimuthUnitVector(in: UIView?) -> CGVector`** (iPadOS 16.4+).
- **`rollAngle: CGFloat`** (iPadOS 17.5+ Apple Pencil Pro).
- **Disambiguating Pencil vs. trackpad hover**: By default, `UIHoverGestureRecognizer` fires for *both* trackpad/mouse pointers and Apple Pencil. Configure `allowedTouchTypes` (`[NSNumber(value: UITouch.TouchType.pencil.rawValue)]`) to isolate stylus brush previews.
- **Official hover preview fade formula** ([Adopting hover support for Apple Pencil](https://developer.apple.com/documentation/uikit/adopting-hover-support-for-apple-pencil)):
  ```swift
  previewAlpha = 1.0 - max(zOffset - fadeZOffset, 0.0) / (maxPreviewZOffset - fadeZOffset)
  ```
  where `maxPreviewZOffset = 1.0`; below `fadeZOffset` the preview is fully opaque (`1.0`), fading linearly to `0.0` at `zOffset = 1.0`.

### 16.2.6 `UIPencilInteraction` (Double-Tap & Squeeze)

[`UIPencilInteraction`](https://developer.apple.com/documentation/uikit/uipencilinteraction) (iOS/iPadOS 12.1+, extended in **iPadOS 17.5** for Apple Pencil Pro squeeze) reports non-contact barrel gestures via `view.addInteraction(_:)`:

- **User Settings class properties**:
  - `UIPencilInteraction.preferredTapAction: UIPencilPreferredAction` (double-tap preference)
  - `UIPencilInteraction.preferredSqueezeAction: UIPencilPreferredAction` (squeeze preference, iPadOS 17.5+)
  - `UIPencilInteraction.prefersPencilOnlyDrawing: Bool`
  - `UIPencilInteraction.prefersHoverToolPreview: Bool`
- **[`UIPencilPreferredAction`](https://developer.apple.com/documentation/uikit/uipencilpreferredaction) (all 7 cases)**:
  1. `.ignore` — disabled by user
  2. `.switchEraser` — toggle between active tool and eraser
  3. `.switchPrevious` — toggle between active tool and last-used tool
  4. `.showColorPalette` — toggle color palette
  5. `.showInkAttributes` — toggle selected tool's ink attributes
  6. `.showContextualPalette` — toggle contextual tool palette (or undo/redo if no tools; raw value `5`, iPadOS 17.5+)
  7. `.runSystemShortcut` — invoke user-configured system/app shortcut (raw value `6`, iPadOS 17.5+)
- **[`UIPencilInteractionDelegate`](https://developer.apple.com/documentation/uikit/uipencilinteractiondelegate)**:
  - `pencilInteraction(_:didReceiveTap tap: UIPencilInteraction.Tap)` (replaces deprecated `pencilInteractionDidTap(_:)`)
  - `pencilInteraction(_:didReceiveSqueeze squeeze: UIPencilInteraction.Squeeze)` (iPadOS 17.5+)
- **`UIPencilInteraction.Squeeze`** carries:
  - `phase:` [`UIPencilInteraction.Phase`](https://developer.apple.com/documentation/uikit/uipencilinteraction/phase) — **`.began`**, **`.changed`**, **`.ended`**, **`.cancelled`** (enabling squeeze-and-hold radial palettes!).
  - `hoverPose:` [`UIPencilHoverPose?`](https://developer.apple.com/documentation/uikit/uipencilhoverpose) — exposes `location`, `zOffset`, `altitudeAngle`, `azimuthAngle`, `azimuthUnitVector`, and `rollAngle` so contextual palettes anchor right under the hovering tip (`squeeze.hoverPose?.location`).
- **SwiftUI equivalents**: `.onPencilDoubleTap(perform:)`, `.onPencilSqueeze(perform:)`, and environment values `\.preferredPencilDoubleTapAction` / `\.preferredPencilSqueezeAction` ([SwiftUI Gestures](https://developer.apple.com/documentation/swiftui/gestures)).

---

## 16.3 ProMotion VRR, Frame Pacing & Touch Latency

### 16.3.1 Hardware Refresh Ranges & Discrete ProMotion Cadences

ProMotion is Apple's dynamic variable refresh rate (VRR) display architecture, where **Core Animation arbitrates the global frame rate** based on active UI animations, gesture velocities, video playback, power state, and thermal headroom ([Optimizing iPhone and iPad apps to support ProMotion displays](https://developer.apple.com/documentation/quartzcore/optimizing-iphone-and-ipad-apps-to-support-promotion-displays)):

| Device Family | Panel Backplane | Adaptive Range | Always-On (1 Hz)? |
| :--- | :--- | :--- | :--- |
| Standard legacy iPhones / non-Pro iPads / iPad mini | LTPS LCD / OLED | Fixed **60 Hz** (16.67 ms) | No |
| iPad Pro (2017–2022, LCD & mini-LED XDR) | Oxide TFT LCD | **24–120 Hz** | No |
| iPhone 13 Pro / 13 Pro Max (2021) | LTPO OLED | **10–120 Hz** | No |
| iPhone 14 Pro / 15 Pro / 16 Pro / iPhone 17 family+ | LTPO OLED | **1–120 Hz** | Yes (1 Hz AoD) |
| iPad Pro M4 / M5 (2024+, Tandem OLED Ultra Retina XDR) | LTPO Tandem OLED | **10–120 Hz** ([Apple Specs](https://www.apple.com/ipad-pro/specs/)) | No |
| Apple Watch Series 5+ (Always-On) | LTPO OLED | **1–60 Hz** | Yes (1 Hz AoD) |

Crucially, ProMotion does **not** select arbitrary continuous frequencies during Core Animation updates — it snaps to a table of **discrete integer-divisor refresh rates** (verified directly from Apple's [ProMotion optimization documentation](https://developer.apple.com/documentation/quartzcore/optimizing-iphone-and-ipad-apps-to-support-promotion-displays) and WWDC21 Session 10147):

| Refresh Rate | Frame Interval (Apple Rounded / Exact) | iPhone ProMotion (LTPO 10–120 Hz) | iPad Pro (24–120 Hz LCD baseline) |
| :---: | :---: | :---: | :---: |
| **120 Hz** | 8 ms (8.33 ms) | ✅ | ✅ |
| **80 Hz** | 12 ms (12.50 ms) | ✅ | — |
| **60 Hz** | 16 ms (16.67 ms) | ✅ | ✅ |
| **48 Hz** | 20 ms (20.83 ms) | ✅ | — |
| **40 Hz** | 25 ms (25.00 ms) | ✅ | ✅ |
| **30 Hz** | 33 ms (33.33 ms) | ✅ | ✅ |
| **24 Hz** | 41 ms (41.67 ms) | ✅ | ✅ |
| **20 Hz** | 50 ms (50.00 ms) | ✅ | — |
| **16 Hz** | 62 ms (62.50 ms) | ✅ | — |
| **15 Hz** | 66 ms (66.67 ms) | ✅ | — |
| **12 Hz** | 83 ms (83.33 ms) | ✅ | — |
| **10 Hz** | 100 ms (100.00 ms) | ✅ | — |

*(Note: iPhone 14 Pro+ adds 1 Hz for Always-On Display; M4/M5 iPad Pro Tandem OLED extends down to 10 Hz for static content.)*

### 16.3.2 Touch Scan Rate Decoupling (120 Hz Finger vs. 240 Hz Pencil)

Display refresh rate and capacitive digitizer scan rate are **independent clocks**:
- **60 Hz panel + 120 Hz finger scan**: Introduced on **iPhone X (2017)**, scanning finger touches every **8.33 ms** even though the OLED refreshed every **16.67 ms**. Sampling twice as often reduces average initial touch-detection quantization delay from ~8.3 ms to ~4.2 ms and ensures a fresher touch centroid is available right before the frame commit deadline ([Macworld: iPhone X 120 Hz touch](https://www.macworld.com/article/230654/iphone-x-samples-touch-input-at-120hz-for-faster-smoother-response.html)).
- **120 Hz finger scan vs. 240 Hz Apple Pencil scan**: On iPad Pro, finger touch scans at **120 Hz** (8.33 ms), while active Apple Pencil input scans at **240 Hz** (**4.17 ms** period), as detailed in [WWDC 2016 Session 220 (*Leveraging Touch Input on iOS*)](https://nonstrict.eu/wwdcindex/wwdc2016/220/). Extra sub-frame packets are delivered inside `UIEvent.coalescedTouches(for:)` — yielding up to **4 Pencil samples per 60 Hz frame** or **2 Pencil samples per 120 Hz frame**.

### 16.3.3 `CADisplayLink`, `CAFrameRateRange` & `CADisableMinimumFrameDurationOnPhone`

- **iPhone `Info.plist` Opt-In Gate**: Standard UIKit/SwiftUI scrolling and system transitions automatically ramp up to 120 Hz on ProMotion iPhones, **but custom `CADisplayLink` callbacks and `CAAnimation`s are capped at 60 Hz on iPhone unless the app declares** [`CADisableMinimumFrameDurationOnPhone`](https://developer.apple.com/documentation/bundleresources/information-property-list/cadisableminimumframedurationonphone) (`iOS 15.0+`):
  ```xml
  <key>CADisableMinimumFrameDurationOnPhone</key>
  <true/>
  ```
  **iPad Pro does NOT require this key** to unlock 120 Hz.
- **`CAFrameRateRange` (WWDC21 Session 10147, iOS 15+)**: Replaces legacy `preferredFramesPerSecond` on `CADisplayLink` and `CAAnimation` via `preferredFrameRateRange = CAFrameRateRange(minimum:maximum:preferred:)`. Apple's official hint guide:

| Animation Category | Examples | Recommended `CAFrameRateRange` |
| :--- | :--- | :--- |
| **High-impact / fast full-screen motion** | Photo grid zoom-to-fullscreen, sheet presentation, fast scrolling, 3D games | `CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)` |
| **Alpha/color fades & small transitions** | Toggle switches, spinners, background blur changes | `CAFrameRateRange.default` |
| **Small, low-speed animations** | Clock ticks, progress bars | `(8, 15, 0)`, `(15, 24, 0)`, or `(30, 48, 0)` |

- **Timing & Presentation Rules**:
  1. **Always step physics with `displayLink.targetTimestamp`**, NOT `displayLink.timestamp` (the latter marks the *start* of the previous/current interval, adding variable callback-wakeup jitter).
  2. Compute remaining CPU/commit budget as `let workingTime = sender.targetTimestamp - CACurrentMediaTime()`.
  3. **Missed deadline**: If a `CADisplayLink` callback finishes *after* `targetTimestamp`, **the next refresh interval receives no callback** — callbacks must handle variable `dt` gracefully.
  4. **Never dynamically lower rendering quality when refresh drops**, as oscillating render cost/rate creates a thermal feedback loop. Low Power Mode, thermal throttling, or Accessibility → *Limit Frame Rate* silently cap refresh at 60 Hz (or lower).
  5. **Metal synchronization**: Set `CAMetalLayer.presentsWithTransaction = true` when Metal output must stay locked to UIKit/Core Animation layer changes on the same vsync.

### 16.3.4 Run Loop Touch Coalescing & `UIUpdateLink` Low-Latency Phases (iOS 18+)

Inside each main-thread display update cycle, UIKit buffers and coalesces incoming Mach-port HID touch packets and runs work in deterministic phases. Prior to iOS 18, these phases were private `CFRunLoop` observers; **iOS 18 / WWDC24 Session 10118** exposed them directly via [`UIUpdateLink`](https://developer.apple.com/documentation/uikit/uiupdatelink) and [`UIUpdateActionPhase`](https://developer.apple.com/documentation/uikit/uiupdateactionphase):

```text
Vsync N                                                          Commit Deadline   Vsync N+1
│                                                                       │              │
▼                                                                       ▼              ▼
├─► afterUpdateScheduled        (timing info ready; time-driven physics)
├─► beforeEventDispatch
│     ═══ [ UIKit drains & coalesces standard HID touch events ] ═══
├─► afterEventDispatch
├─► beforeCADisplayLinkDispatch (default phase for UIUpdateLink actions!)
│     ═══ [ CADisplayLink callbacks run ] ═══
├─► afterCADisplayLinkDispatch
├─► beforeCATransactionCommit
│     ═══ [ CATransaction commits layer tree to render server ] ═══
├─► afterCATransactionCommit
│
│   ─── Optional Low-Latency Phase Group (wantsLowLatencyEventDispatch = true) ───
├─► beforeLowLatencyEventDispatch
│     ═══ [ Late-arriving Apple Pencil / low-latency touch samples! ] ═══
├─► afterLowLatencyEventDispatch      (fast Metal ink pass right before scanout!)
├─► beforeLowLatencyCATransactionCommit
└─► afterLowLatencyCATransactionCommit
```

Key `UIUpdateLink` capabilities:
- Automatically activates/deactivates as the bound `UIView` / `UIWindow` joins or leaves a visible window, and automatically adapts when a window moves across displays with different refresh rates.
- `requiresContinuousUpdates`: requests steady frame callbacks (like `CADisplayLink`).
- `wantsLowLatencyEventDispatch`: unlocks the **post-commit low-latency event pass** (reducing Pencil/ink latency for custom Metal drawing pipelines by harvesting touches arriving *after* standard layout/commit).
- `wantsImmediatePresentation`: hints immediate frame presentation rather than deep pipelining.
- `preferredFrameRateRange`: accepts `CAFrameRateRange`.
- Passes `UIUpdateInfo` containing `modelTime` for consistent animation evaluation across all actions in the same update.

---

## 16.4 `UIScrollView` Internal Architecture & WWDC Physics Keynotes

### 16.4.1 Built-In Gesture Recognizers & Subclass Interception Hooks

[`UIScrollView`](https://developer.apple.com/documentation/uikit/uiscrollview) achieves its signature touch mediation using **three public recognizers plus one private internal delay recognizer** (disclosed by Apple in [WWDC 2014 Session 235](https://wwdcnotes.com/documentation/wwdc14-235-advanced-scrollviews-and-touch-handling-techniques/)):

1. **`panGestureRecognizer: UIPanGestureRecognizer`** — drives scrolling and drag velocity calculation. Can be re-attached to an ancestor view (e.g., to extend scroll hit area beyond `scrollView.bounds`!).
2. **`pinchGestureRecognizer: UIPinchGestureRecognizer?`** — drives zooming when `minimumZoomScale != maximumZoomScale` and delegate implements `viewForZooming(in:)`. (Note: pinch gesture can end while one finger remains down.)
3. **`directionalPressGestureRecognizer: UIGestureRecognizer`** — handles directional arrow/D-pad focus presses (tvOS / hardware keyboards).
4. **Private `UIScrollViewDelayedTouchesBeganGestureRecognizer` ("Touch Delay Gesture Recognizer")** — configured with **`delaysTouchesBegan = true`** and an internal **~150 ms (`0.15 s`) timer**. It *never* recognizes! Instead:
   - If the user moves far enough before 150 ms expires, `panGestureRecognizer` recognizes and cancels/suppresses content tracking — **the touched table row or button never even flashes highlighted**.
   - If 150 ms passes with no significant movement (or if the user lifts their finger quickly inside 150 ms, invoking `.ended`), the delay recognizer transitions to **`.failed`**, flushing `touchesBegan` (and `touchesEnded` for quick taps) to the touched subview.

#### Complete Touch-Mediation Property & Hook Matrix

| API | Default | Exact Behavior |
| :--- | :--- | :--- |
| [`isDirectionalLockEnabled`](https://developer.apple.com/documentation/uikit/uiscrollview/isdirectionallockenabled) | **`false`** | When `true`, locks scrolling to either horizontal *or* vertical based on the initial drag vector. **Apple-documented exception**: *"If the drag direction is diagonal, then scrolling doesn't lock and the user can drag in any direction until the drag completes."* |
| [`delaysContentTouches`](https://developer.apple.com/documentation/uikit/uiscrollview/delayscontenttouches) | **`true`** | Enables the ~150 ms touch-down delay gate before delivering `touchesBegan` to subviews. Setting `false` gives instant button highlights, *but* makes scrolling over `UIControl`s hard unless `touchesShouldCancel(in:)` is overridden! |
| [`canCancelContentTouches`](https://developer.apple.com/documentation/uikit/uiscrollview/cancancelcontenttouches) | **`true`** | When `false`, once a content subview begins tracking a touch (after the delay timer fires), dragging **cannot** cancel it to initiate scrolling. |
| [`touchesShouldBegin(_:with:in:)`](https://developer.apple.com/documentation/uikit/uiscrollview/touchesshouldbegin(_:with:in:)) | returns **`true`** | Subclass hook called before forwarding a touch-down to `view`. Return `false` to block `view` from receiving the touch sequence. |
| [`touchesShouldCancel(in:)`](https://developer.apple.com/documentation/uikit/uiscrollview/touchesshouldcancel(in:)) | **`true`** if `!(view is UIControl)`; **`false`** if `view is UIControl` | Subclass hook called when the user drags *after* `view` began tracking (only invoked if `canCancelContentTouches == true`). **Classic gotcha**: because the default returns `false` for *all* `UIControl`s (including `UIButton`!), holding a button for > 150 ms and dragging fails to scroll unless a subclass overrides it to return `true` for `UIButton` (while keeping `false` for `UISlider`/`UISwitch`). |

### 16.4.2 Keyboard Dismissal, Paging, Deceleration & `targetContentOffset`

- **`isPagingEnabled: Bool`** (default `false`): Snaps deceleration to integer multiples of `scrollView.bounds.size` (with faster paging physics and directional threshold bias).
- **[`decelerationRate: UIScrollView.DecelerationRate`](https://developer.apple.com/documentation/uikit/uiscrollview/decelerationrate-swift.struct)** (default `.normal`):
  - **`.normal`** (`UIScrollViewDecelerationRateNormal`) = **`0.998`** per millisecond — retains 99.8% of velocity each ms ($0.998^{1000} \approx 0.135$ retained after 1 second).
  - **`.fast`** (`UIScrollViewDecelerationRateFast`) = **`0.99`** per millisecond — retains 99.0% of velocity each ms ($0.99^{1000} \approx 4.32 \times 10^{-5}$ retained after 1 second). Note: historically `UIWebView` / early `WKWebView` defaulted to `.fast`; Apple switched Safari/`WKWebView` to `.normal` in **iOS 11** to match native scroll feel.
- **[`keyboardDismissMode: UIScrollView.KeyboardDismissMode`](https://developer.apple.com/documentation/uikit/uiscrollview/keyboarddismissmode-swift.enum)** (iOS 7.0+):
  1. `.none` — keyboard remains visible on scroll (default).
  2. `.onDrag` — dismisses immediately when a drag starts.
  3. `.interactive` — keyboard tracks the dragging finger 1:1 offscreen once the finger reaches its top edge, and **can be dragged back upward to cancel dismissal** (rubber-band interruptible!).
  4. `.onDragWithAccessory` — like `.onDrag`, also dismisses `inputAccessoryView`.
  5. `.interactiveWithAccessory` — both keyboard and `inputAccessoryView` follow the dragging finger offscreen with pull-up cancellation.
- **[`scrollViewWillEndDragging(_:withVelocity:targetContentOffset:)`](https://developer.apple.com/documentation/uikit/uiscrollviewdelegate/scrollviewwillenddragging(_:withvelocity:targetcontentoffset:))**:
  - `targetContentOffset: UnsafeMutablePointer<CGPoint>` is pre-populated with UIKit's native projected resting offset. Mutating `targetContentOffset.pointee` snaps scrolling to custom card/item boundaries **while keeping native UIScrollView velocity-matched deceleration physics!**
  - **Unit Trap (1000× mismatch!)**: Per Apple's documentation, `withVelocity` in `scrollViewWillEndDragging` is measured in **points per millisecond** (`pt/ms`), *whereas* `UIPanGestureRecognizer.velocity(in:)` is in **points per second** (`pt/s`)!

```swift
// Native-physics custom card snapping (e.g. horizontal carousel with peek)
func scrollViewWillEndDragging(
    _ scrollView: UIScrollView,
    withVelocity velocity: CGPoint, // ⚠️ points per MILLISECOND!
    targetContentOffset: UnsafeMutablePointer<CGPoint>
) {
    let pageStride: CGFloat = cardWidth + spacing
    let proposedX = targetContentOffset.pointee.x
    let snappedIndex = round(proposedX / pageStride)
    targetContentOffset.pointee.x = max(0, snappedIndex * pageStride)
}
```

### 16.4.3 Landmark WWDC Scroll & Touch Sessions (2014–2023)

| Year / Session | Official Title | Core Architectural Contributions |
| :--- | :--- | :--- |
| **WWDC 2011 · 104** | *Advanced ScrollView Techniques* | Exposing `panGestureRecognizer` / `pinchGestureRecognizer`; infinite scrolling (`StreetScroller` recentering); stationary pinned headers inside `layoutSubviews()`. |
| **WWDC 2013 · 217** | *Exploring Scroll Views on iOS 7* | Nested scroll-view coordination, transforming child views to prevent double-scrolling, ratio handoff inside `scrollViewWillEndDragging`. |
| **WWDC 2014 · 235** | *Advanced Scrollviews and Touch Handling Techniques* | (1) Transparent overlay `UIScrollView` (Spotlight pull-down): reparent `overlayScroll.panGestureRecognizer` onto container view + override `hitTest` to return `nil` when `hitView == self`. (2) Drag-and-drop while simultaneously scrolling with another finger: `shouldRecognizeSimultaneouslyWith` + **toggle `pan.isEnabled = false; pan.isEnabled = true`** when long-press begins to drop *only* the grabbed finger while remaining ready for a second finger! (3) Exact 0.15 s `TouchDelayGestureRecognizer` replica. (4) Enlarging small circular targets (`radius < 22 pt`) in `point(inside:with:)`. |
| **WWDC 2014 · 236** | *Building Interruptible and Responsive Interactions* | **Additive animations by default** (iOS 8): starting a new animation adds a relative delta on top of the running animation, keeping presentation velocity continuous. |
| **WWDC 2016 · 216** | *Advances in UIKit Animations and Transitions* | Introduced `UIViewPropertyAnimator` (scrubbable `fractionComplete`, pause/reverse, velocity-aware continuation via `UISpringTimingParameters`). |
| **WWDC 2016 · 220** | *Leveraging Touch Input on iOS* | 240 Hz Apple Pencil scan rate, coalesced & predicted touches, force/altitude/azimuth, estimated property backfilling. |
| **WWDC 2018 · 803** | *Designing Fluid Interfaces* | Formalized iPhone X gestural architecture: direct 1:1 tracking, **momentum projection formula**, **rubber-banding**, **redirection & interruptibility** (reversing mid-gesture without waiting to complete), **rewarding momentum with overshoot** (flick bounces; tap does not), **velocity-matched spring handoff**, and **timer-free momentum pause** (App Switcher detects sudden velocity drop over a sliding window — fast pause reacts fast, slow pause reacts gently!). |
| **WWDC 2021 · 10147** | *Optimize for variable refresh rate displays* | ProMotion dynamic scroll pacing (ramping 120 → 80 → 60 → 48 → 40 → 30 → 24 Hz as deceleration slows), `CAFrameRateRange`, `CADisableMinimumFrameDurationOnPhone`, `targetTimestamp`. *(Note: WWDC21 had no session titled "Discover interactive scrolling"; dynamic scrolling + list performance were covered in 10147 and 10252.)* |
| **WWDC 2023 · 10158** | *Animate with springs* | Unified two-parameter `(duration, bounce)` spring model across SwiftUI, UIKit, and Core Animation; `perceptualDuration` vs. `settlingDuration`; `.smooth` / `.snappy` / `.bouncy` presets; `Spring` model evaluation (`value` / `velocity`). |
| **WWDC 2023 · 10159** | *Beyond scroll views* | SwiftUI `scrollTargetBehavior(.paging / .viewAligned)`, `scrollTargetLayout()`, `scrollPosition`, `containerRelativeFrame`, and `scrollTransition` offset-driven visual effects. |
| **WWDC 2024 · 10118** | *What's new in UIKit* | `UIUpdateLink` low-latency event dispatch, unified UIKit/SwiftUI gesture coordination, view-bound `UIFeedbackGenerator` + `UICanvasFeedbackGenerator`, Apple Pencil Pro APIs. |

### 16.4.4 Scroll & Spring Physics Formulas (Projection, Rubber-Banding, `duration`/`bounce`)

#### 1. Momentum Projection Formula (WWDC 2018 Session 803)

In WWDC18 Session 803, Apple published the discrete millisecond geometric-series projection formula (`initialVelocity` $v_0$ in **pt/s**, `decelerationRate` $r \in (0, 1)$ per **ms**):

$$\Delta x_{\text{WWDC18}} = \frac{v_0}{1000} \cdot \frac{r}{1 - r} = \sum_{k=1}^{\infty} \frac{v_0}{1000} r^k$$

Comparing against the exact **continuous-time integral** of $v(t) = v_0 \cdot r^{1000t}$ (for $t \ge 0$ in seconds):

$$\Delta x_{\text{cont}} = \int_0^\infty v_0 \, r^{1000t}\,dt = -\frac{v_0}{1000 \ln r}$$

| `DecelerationRate` | $r$ (per ms) | 1-sec Retention ($r^{1000}$) | $v_0 = 1000\text{ pt/s}$ Discrete ($\Delta x_{\text{WWDC18}}$) | $v_0 = 1000\text{ pt/s}$ Continuous ($\Delta x_{\text{cont}}$) | Relative Diff |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `.normal` | `0.998` | `0.1351` (13.5%) | **499.00 pt** | 499.50 pt | 0.10% |
| `.fast` | `0.990` | `0.000043` | **99.00 pt** | 99.50 pt | 0.50% |

*(Use the projected position $x_{\text{release}} + \Delta x$ — NOT raw $x_{\text{release}}$ — to choose snap targets like PiP corners or drawer detents so flicks match `UIScrollView` muscle memory!)*

#### 2. Hyperbolic Rubber-Banding Formula (`UIScrollView` Overscroll)

When a touch pulls distance $x \ge 0$ past a scroll boundary inside a viewport dimension $d$ along that axis, UIKit's asymptotic hyperbolic clamp (with standard constant $c = 0.55$) yields visible displacement $b(x) < d$:

$$b(x) = \left(1 - \frac{1}{\frac{x \cdot c}{d} + 1}\right) \cdot d = \frac{x \cdot c \cdot d}{x \cdot c + d}, \qquad c = 0.55$$

Exact **inverse** (for computing virtual finger position when grabbing an already-rubber-banded surface mid-springback):

$$x(b) = \frac{b \cdot d}{c \cdot (d - b)}, \qquad 0 \le b < d$$

- **Initial slope at boundary**: $b'(0) = c = 0.55$ (immediately offers 45% resistance at the edge, never snaps).
- **Worked example** (`d = 844 pt` portrait iPhone viewport): `x = 100 pt` → **`b ≈ 51.6 pt`**; `x = 400 pt` → **`b ≈ 174.5 pt`**; `x → ∞` → `b → 844 pt`.
- *(Contrast: Flutter's `BouncingScrollPhysics` approximates iOS with a quadratic factor $0.52 (1 - \text{overscroll}/d)^2$ rather than Apple's exact $c = 0.55$ hyperbola.)*

#### 3. Unit-Relative Initial Spring Velocity (UIKit Handoff)

When handing a gesture's release velocity $v$ (`pt/s`, e.g., from `UIPanGestureRecognizer.velocity(in:)`) to [`UIView.animate(withDuration:delay:usingSpringWithDamping:initialSpringVelocity:...)`](https://developer.apple.com/documentation/uikit/uiview/animate(withduration:delay:usingspringwithdamping:initialspringvelocity:options:animations:completion:)) or `UISpringTimingParameters`, UIKit expects a **distance-normalized velocity** ($\text{s}^{-1}$):

$$v_{\text{rel}} = \frac{v_{\text{pt/s}}}{x_{\text{target}} - x_{\text{current}}}$$

For example, if remaining distance is `200 pt` and gesture velocity is `100 pt/s` toward the target, pass `initialSpringVelocity = 0.5`. (Guard against `|x_target - x_current| ≈ 0`!)

#### 4. WWDC 2023 Session 10158 Spring Conversion: `(duration, bounce)` ↔ `(mass, stiffness, damping)`

iOS 17 / macOS 14 unified spring parameterization across:
- **SwiftUI**: [`Spring(duration:bounce:)`](https://developer.apple.com/documentation/swiftui/spring/init(duration:bounce:)), `.spring(duration:bounce:)` (became the default for `withAnimation` in iOS 17!)
- **UIKit**: [`UIView.animate(springDuration:bounce:initialSpringVelocity:delay:options:animations:completion:)`](https://developer.apple.com/documentation/uikit/uiview/animate(springduration:bounce:initialspringvelocity:delay:options:animations:completion:)), [`UISpringTimingParameters(duration:bounce:initialVelocity:)`](https://developer.apple.com/documentation/uikit/uispringtimingparameters)
- **Core Animation**: [`CASpringAnimation(perceptualDuration:bounce:)`](https://developer.apple.com/documentation/quartzcore/caspringanimation/perceptualduration) + `allowsOverdamping`

Here $T$ = `perceptualDuration` (roughly the apparent settle time for low bounce, and the undamped oscillation period $2\pi/\omega_0$ for large bounce — deliberately *not* `settlingDuration`), and $b$ = `bounce` $\in [-1, 1]$ (`0` = critically damped, `> 0` = underdamped/bouncy, `< 0` = overdamped).

**Corrected Conversion Equations** *(Note: the original WWDC23 Session 10158 slide contained typos; the corrected equations verified via Apple Developer Forums and [`kvin.me`](https://www.kvin.me/posts/effortless-ui-spring-animations) are)*:

$$m = 1, \qquad k = \left(\frac{2\pi}{T}\right)^2$$

$$c = \begin{cases} \dfrac{4\pi(1 - b)}{T}, & b \ge 0 \quad (\text{damping ratio } \zeta = 1 - b) \\[10pt] \dfrac{4\pi}{T(1 + b)}, & b < 0 \quad (\text{damping ratio } \zeta = \dfrac{1}{1 + b}) \end{cases}$$

*(Sanity check: damping ratio $\zeta = \frac{c}{2\sqrt{km}} = \frac{c T}{4\pi}$, matching Apple's formula in [`UISpringTimingParameters`](https://developer.apple.com/documentation/uikit/uispringtimingparameters/init(mass:stiffness:damping:initialvelocity:)). At $b=0$, $\zeta=1$ (critical); as $b \to 1$, $\zeta \to 0$ (undamped oscillation); as $b \to -1^+$, $\zeta \to +\infty$ (heavily overdamped).)*

#### Standard SwiftUI Spring Presets (iOS 17+)

| Preset | Default `duration` ($T$) | Default `bounce` ($b$) | Equivalent `dampingFraction` ($\zeta$) | Typical Use |
| :--- | :---: | :---: | :---: | :--- |
| `.smooth(duration:extraBounce:)` | `0.5 s` | `0.0` | `1.0` | General-purpose, no overshoot (app launches, sheets, nav push/pop). |
| `.snappy(duration:extraBounce:)` | `0.5 s` | `0.15` | `0.85` | Subtle crispness, barely perceptible bounce. |
| `.bouncy(duration:extraBounce:)` | `0.5 s` | `0.30` | `0.70` | Playful physical rebound. Apple warns against `bounce > 0.4` in standard UI. |
| `.interactiveSpring()` | `0.15 s` *(response)* | `0.14` | `0.86` | Tight 1:1 gesture tracking during active drag. |

---

## 16.5 Taptic Engine & Core Haptics Latency

### 16.5.1 Actuator Landscape Across Apple Hardware

Apple uses custom **linear resonant actuators (LRAs)** ("Taptic Engine") capable of hitting peak acceleration in a single oscillation cycle without the spin-up/spin-down lag of eccentric rotating mass (ERM) motors:
- **iPhone (iPhone 6s+, 2015)**: Internal Taptic Engine (Core Haptics requires **iPhone 8+** and iOS 13+).
- **iPad**: **No internal Taptic Engine** inside the tablet chassis! However, starting in May 2024 (**iPadOS 17.5+**), UIKit feedback generators route haptics wirelessly/wired to the custom actuator inside **Apple Pencil Pro** and the haptic trackpad of the **Magic Keyboard for iPad Pro (M4)** ([Apple HIG: Playing haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics); [Nutrient.io](https://www.nutrient.io/blog/haptic-feedback-across-ipad-and-iphone/)).
- **Mac**: Force Touch trackpad actuator (MacBook / Magic Trackpad).
- **Apple Watch**: Internal Taptic Engine (synchronized with subtle audio tones and Digital Crown detents).
- **Apple Vision Pro**: **No built-in haptic actuator** (audible spatial sound cues substitute; external game controllers may still play haptics).

### 16.5.2 `UIFeedbackGenerator` Hierarchy & `UICanvasFeedbackGenerator` (iOS 17.5+)

In **iOS/iPadOS 17.5+** (highlighted in [WWDC24 Session 10118](https://wwdcnotes.com/documentation/wwdc24-10118-whats-new-in-uikit/)), `UIFeedbackGenerator` transitioned from viewless instantiation to **view-bound instantiation** (`init(view:)`) and **location-aware trigger methods** (`at: CGPoint`). Providing a `UIView` and location allows UIKit to route the haptic to the exact active peripheral (e.g., Apple Pencil Pro vs. Magic Keyboard trackpad vs. iPhone Taptic Engine)!

| Concrete Class | Availability | Styles / Cases | Trigger Methods |
| :--- | :--- | :--- | :--- |
| [`UIImpactFeedbackGenerator`](https://developer.apple.com/documentation/uikit/uiimpactfeedbackgenerator/feedbackstyle/soft) | iOS 10.0+ (`.soft`/`.rigid` iOS 13.0+; `view:`/`at:` iOS 17.5+) | `.light`, `.medium`, `.heavy`, `.soft` (elastic/compressed), `.rigid` (crisp/stiff) | `impactOccurred()`, `impactOccurred(intensity: CGFloat)` (`0.0...1.0`), `impactOccurred(at: CGPoint)`, `impactOccurred(intensity:at:)` |
| `UISelectionFeedbackGenerator` | iOS 10.0+ (`view:`/`at:` iOS 17.5+) | *(none — single crisp tick)* | `selectionChanged()`, `selectionChanged(at: CGPoint)` |
| `UINotificationFeedbackGenerator` | iOS 10.0+ (`view:`/`at:` iOS 17.5+) | `.success` (2 pulses), `.warning` (2 pulses), `.error` (4 pulses) | `notificationOccurred(_:)`, `notificationOccurred(_:at:)` |
| [`UICanvasFeedbackGenerator`](https://developer.apple.com/documentation/uikit/uicanvasfeedbackgenerator) | **iOS/iPadOS 17.5+** | *(canvas drawing/snapping)* | **`alignmentOccurred(at: CGPoint)`** (guide/grid/ruler snap), **`pathCompleted(at: CGPoint)`** (closed path / shape recognition) |

### 16.5.3 `prepare()` Pre-Warming Lifecycle & Anti-Abuse Throttling

The Taptic Engine spends idle time powered down to save battery. Calling [`prepare()`](https://developer.apple.com/documentation/uikit/uifeedbackgenerator/prepare()) transitions the hardware into the **prepared (pre-warmed) state** so the subsequent haptic fires with minimal latency — essential for aligning tactile sensation with visual collisions or audio transients (within the human cross-modal simultaneity threshold).

```text
          prepare()
┌──────┐ ──────────► ┌──────────┐
│ IDLE │             │ PREPARED │  (Hardware powered & ready; ~1–2 s window,
│      │ ◄────────── │          │   Apple docs: "typically seconds")
└──────┘             └──────────┘
  Returns to IDLE on ANY of:
   1. Feedback is triggered on the generator (must re-call prepare() for back-to-back ticks!)
   2. A short timeout elapses ("typically seconds")
   3. The generator instance is deallocated
```

> **Best Practice & Anti-Abuse Throttling** ([`UIFeedbackGenerator.prepare()`](https://developer.apple.com/documentation/uikit/uifeedbackgenerator/prepare())):
> - Call `prepare()` on gesture start (e.g., `touchesBegan` or `UIPanGestureRecognizer.state == .began`) — **not** continuously on a timer.
> - Re-call `prepare()` immediately *after* triggering feedback if another tick is imminent (e.g., scrubbing across picker detents or snap guides).
> - **Throttling penalty**: *"If you continue calling `prepare()` without ever triggering feedback, the system may eventually place the Taptic Engine back in an idle state and **ignore any further `prepare()` calls** until after you trigger feedback at least once."*

### 16.5.4 Core Haptics (`CHHapticEngine`), Dynamic Parameters & AHAP

Introduced in **iOS 13** (WWDC 2019 Sessions [520 *Introducing Core Haptics*](https://developer.apple.com/videos/play/wwdc2019/520/), 223 *Expanding the Sensory Experience with Core Haptics*, and 810 *Designing Audio-Haptic Experiences*), Core Haptics drives synchronized custom audio + haptic waveforms directly on the Taptic Engine:

- **Lifecycle (`CHHapticEngine`)**:
  - Check `CHHapticEngine.capabilitiesForHardware().supportsHaptics` before assuming vibration capability.
  - Pre-start with `engine.start()` (analogous to `prepare()`). Use `CHHapticTimeImmediate` (`0.0`) to play immediately with lowest latency.
  - [`isAutoShutdownEnabled`](https://developer.apple.com/documentation/corehaptics/chhapticengine/isautoshutdownenabled) (default **`false`**): when `true`, automatically stops the engine after **~2 minutes of inactivity** and restarts on demand (at the cost of cold-start latency on the first play).
  - [`stoppedHandler`](https://developer.apple.com/documentation/corehaptics/chhapticengine/stoppedhandler-swift.typealias): invoked asynchronously on external stops (e.g., audio session interruption, backgrounding, auto-shutdown); *not* called on explicit `stop(completionHandler:)`.
  - [`resetHandler`](https://developer.apple.com/documentation/corehaptics/chhapticengine/resethandler-swift.property): invoked on a **non-main thread** after a media/haptic server crash/reset. Must release and recreate all pattern players and restart the engine (`CHHapticPattern` instances survive).
- **Four `CHHapticEvent.EventType` Constants**:
  - `.hapticTransient` (`"HapticTransient"`) — momentary fixed-length tap/impact (`duration` does *not* stretch the tap!).
  - `.hapticContinuous` (`"HapticContinuous"`) — sustained vibration of configurable duration (up to a documented maximum of **30 seconds** before release envelope).
  - `.audioContinuous` (`"AudioContinuous"`) — synthesized continuous audio.
  - `.audioCustom` (`"AudioCustom"`) — bundled audio waveform (`.caf`/`.wav`), synchronized sample-accurately to haptic events.
- **Event Parameters (`CHHapticEvent.ParameterID`)** — normalized `[0.0, 1.0]` (`0` = system minimum, `1` = system maximum, *not* 1 second!):
  - `.hapticIntensity` (`"HapticIntensity"`): amplitude / strength.
  - `.hapticSharpness` (`"HapticSharpness"`): spectral crispness (`0` = soft/rounded/organic, `1` = crisp/mechanical).
  - `.attackTime`, `.decayTime` (non-sustained only), `.releaseTime` (sustained only), `.sustained` (`0` or `1`).
- **CRITICAL Dynamic Parameter Rule (`CHHapticDynamicParameter` / `CHHapticParameterCurve`)**:
  - `hapticIntensityControl` (`[0, 1]`): applied **MULTIPLICATIVELY** (`effective = base * control`; e.g., `0.5 * 0.5 = 0.25`)!
  - `hapticSharpnessControl` (`[-1, 1]`, continuous haptics only), `hapticAttackTimeControl`, `hapticDecayTimeControl`, `hapticReleaseTimeControl` (`[-1, 1]`): applied **ADDITIVELY** (`effective = clamp(base + delta, 0, 1)`)!
- **AHAP JSON Format** ([Apple AHAP Documentation](https://developer.apple.com/cn/documentation/corehaptics/representing-haptic-patterns-in-ahap-files)): Top-level keys `Version` and `Pattern` (array of `Event`, `Parameter`, or `ParameterCurve` dictionaries using the exact raw string values of the Swift constants).

### 16.5.5 Companion Platform Haptic APIs (macOS, watchOS, SwiftUI)

- **SwiftUI (iOS 17+ / macOS 14+ / watchOS 10+)**: `.sensoryFeedback(_:trigger:)` modifier unifying `.impact`, `.selection`, `.success`, `.warning`, `.error`, `.alignment`, `.pathComplete`, `.levelChange`, `.start`, `.stop`, `.increase`, `.decrease`.
- **macOS AppKit (10.11+)**: [`NSHapticFeedbackManager.defaultPerformer.perform(_:performanceTime:)`](https://developer.apple.com/documentation/appkit/nshapticfeedbackmanager) with [`FeedbackPattern`](https://developer.apple.com/documentation/appkit/nshapticfeedbackmanager/feedbackpattern): **`.alignment`**, **`.levelChange`**, **`.generic`**, plus [`NSAlignmentFeedbackFilter`](https://developer.apple.com/documentation/appkit/nsalignmentfeedbackfilter) for drag-to-guide velocity filtering.
- **watchOS WatchKit (2.0+)**: `WKInterfaceDevice.current().play(_:)` with [`WKHapticType`](https://developer.apple.com/documentation/watchkit/wkhaptictype): `.notification`, `.directionUp`, `.directionDown`, `.success`, `.failure`, `.retry`, `.start`, `.stop`, `.click`, plus (watchOS 7.0+) `.navigationGenericManeuver`, `.navigationLeftTurn`, `.navigationRightTurn`.

---

## 16.6 macOS AppKit `NSEvent` / Trackpad / Force Touch Pipeline

On macOS, capacitive trackpad firmware and kernel HID drivers interpret raw multi-touch contacts into high-level gestures *or* pass raw touch snapshots through `WindowServer` (`CGEvent`) into `NSApplication`'s event queue, dispatching via `NSWindow.sendEvent(_:)` to attached `NSGestureRecognizer`s and the `NSView` under the mouse pointer (then walking the `NSResponder` chain) ([Cocoa Event Handling Guide: Handling Trackpad Events](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/EventOverview/HandlingTouchEvents/HandlingTouchEvents.html)).

### 16.6.1 `NSEvent.Phase` vs. `momentumPhase` & Resting-Finger `mayBegin` Interruption

[`NSEvent.Phase`](https://developer.apple.com/documentation/appkit/nsevent/phase-swift.struct) (macOS 10.7+, `OptionSet`) models lifecycle phases on two *separate* properties of `scrollWheel` events: **`event.phase`** (physical fingers on glass) and **`event.momentumPhase`** (post-flick inertial coasting synthesized by macOS):

| Constant (`NSEvent.Phase`) | Obj-C Constant | Meaning |
| :--- | :--- | :--- |
| `[]` *(empty set)* | `NSEventPhaseNone` (`0`) | No phase active (e.g., traditional notched mouse wheel, or inactive half of `phase`/`momentumPhase` pair). |
| `.began` | `NSEventPhaseBegan` | Active gesture / momentum stream just started. |
| `.stationary` | `NSEventPhaseStationary` | Gesture is in progress with no motion since the previous event. |
| `.changed` | `NSEventPhaseChanged` | Gesture delta changed. |
| `.ended` | `NSEventPhaseEnded` | Gesture or momentum coast finished cleanly. |
| `.cancelled` | `NSEventPhaseCancelled` | Gesture cancelled (e.g., fingers placed for `.mayBegin` then lifted without scrolling; or momentum interrupted!). |
| `.mayBegin` | `NSEventPhaseMayBegin` (`0x1 << 5`) | **Two fingers touched down on the trackpad before any scrolling movement occurred** (`delta == 0`). |

#### Exact `phase` ↔ `momentumPhase` State Timeline (Including Interrupting a Flick!)

```text
User Action                     event.phase      event.momentumPhase   scrollingDeltaX/Y
──────────────────────────────  ───────────────  ────────────────────  ─────────────────
[1] 2 fingers touch trackpad    .mayBegin        [] (.none)            0, 0
    (resting, no motion yet)    ──► If user lifts without moving:
                                .cancelled       [] (.none)            0, 0

[2] Fingers start dragging      .began           [] (.none)            non-zero (precise)
[3] Fingers keep dragging       .changed         [] (.none)            non-zero (precise)
[4] Fingers pause on glass      .stationary      [] (.none)            0, 0
[5] Fingers flick & lift        .ended           [] (.none)            0, 0

[6] Inertial coast starts       [] (.none)       .began                non-zero (decaying)
[7] Inertial coast continues    [] (.none)       .changed              non-zero (decaying)

  Case A — Natural stop:
[8a] Velocity reaches zero      [] (.none)       .ended                0, 0

  Case B — User catches coast by resting 2 fingers on trackpad:
[8b] Fingers touch down         .mayBegin        [] (.none)            0, 0
     (cancels ongoing coast!)   [] (.none)       .cancelled            0, 0
```

**Essential macOS Scroll Rules**:
- **`.mayBegin` immediately stops momentum scrolling**: Even with `delta == 0`, catching a scrolling page with two resting fingers emits `.mayBegin` so `NSScrollView` (and WebKit's scrolling thread) halts momentum instantly without waiting for movement slop!
- **Momentum latching** ([`NSEvent.momentumPhase`](https://developer.apple.com/documentation/appkit/nsevent/momentumphase)): Momentum events remain **attached to the view that was under the cursor when the flick began**, even if the user subsequently moves the pointer over a different pane (though `locationInWindow` reflects the updated cursor coordinates).
- **Discrete wheel mice vs. Magic Mouse vs. Trackpad**:
  - Traditional stepped wheel mouse: `phase == []`, `momentumPhase == []`, and **`hasPreciseScrollingDeltas == false`** (multiply `scrollingDeltaX`/`scrollingDeltaY` by line/row height!).
  - Trackpad & Magic Mouse: `hasPreciseScrollingDeltas == true` (scroll directly by `scrollingDeltaX`/`scrollingDeltaY` points). *Pitfall*: Magic Mouse also emits `phase` (`.began`/`.changed`/`.ended`) and `momentumPhase`, so checking `phase != []` does **not** distinguish a Magic Mouse from a trackpad!
- **`isDirectionInvertedFromDevice`**: `true` when user enables macOS "Natural scrolling" (`scrollingDelta` already reflects the user preference; inspect this flag only when mapping directions for direct visual indicators).

### 16.6.2 High-Level Trackpad Gesture Events & Elastic Swipe Tracking

| `NSEvent.EventType` | `NSResponder` Method | Payload Property & Exact Units / Sign |
| :--- | :--- | :--- |
| `.magnify` | `magnify(with:)` | `event.magnification: CGFloat` — incremental additive magnification delta (scale multiplier increment: `scale *= (1.0 + event.magnification)` or `scale += event.magnification`). |
| `.rotate` | `rotate(with:)` | `event.rotation: Float` — incremental rotation in **degrees, counterclockwise positive**. |
| `.smartMagnify` | `smartMagnify(with:)` | Discrete smart-zoom event: **2-finger double-tap** on trackpad (1-finger double-tap on Magic Mouse). |
| `.swipe` | `swipe(with:)` | 3-finger discrete swipe: `deltaX` (`-1` = right, `+1` = left), `deltaY` (`-1` = down, `+1` = up). |
| `.beginGesture` / `.endGesture` | `beginGesture(with:)` / `endGesture(with:)` | **Legacy** — apps linked against **macOS 10.11+ no longer receive these**; inspect `event.phase` directly ([`NSEvent.EventType.beginGesture`](https://developer.apple.com/documentation/appkit/nsevent/eventtype/begingesture)). |
| `.directTouch` | `touchesBegan(with:)` etc. | Touch Bar direct finger input. |
| `.pressure` | `pressureChange(with:)` | Force Touch pressure event (see §16.6.3). |

- **Fluid Elastic History Swipes**: Call [`event.trackSwipeEvent(options:dampenAmountThresholdMin:max:usingHandler:)`](https://developer.apple.com/documentation/appkit/nsevent/trackswipeevent(options:dampenamountthresholdmin:max:usinghandler:)) (with `NSResponder.wantsScrollEventsForSwipeTracking(on:)` returning `true`) to track 2-finger back/forward page swipes with system physics. `gestureAmount` animates smoothly to `-1`, `0`, or `+1` after lift (delivering callbacks with `phase == []` until `isComplete == true`), and automatically applies elastic over-pull damping beyond `[min, max]` (e.g., physical `0.50` past an unavailable page dampens to `~0.125`).
- **Warning**: Do **not** call `touches(matching:in:)` inside `magnify(with:)` / `rotate(with:)` / `swipe(with:)` — Apple warns the returned `NSTouch` set may be inaccurate outside `touchesBegan/Moved/Ended(with:)`. Never capture gestures inside a manual `nextEvent(matching:...)` tracking loop.

### 16.6.3 Force Touch Pressure Pipeline (`stage`, `pressure`, `stageTransition`, `pressureBehavior`)

Added in **macOS 10.10.3**, Force Touch trackpads deliver `NSEvent.EventType.pressure` events on a **separate event stream running in parallel with mouse events** ([`NSEvent.PressureBehavior`](https://developer.apple.com/documentation/appkit/nsevent/pressurebehavior-swift.enum)):

- **[`stage: Int`](https://developer.apple.com/documentation/appkit/nsevent/stage)**:
  - **`0`**: Insufficient pressure to initiate/continue — effectively occurs only as the gesture ends.
  - **`1`**: Normal click threshold (`mouseDown` equivalent).
  - **`2`**: Deep / **Force Click** threshold (e.g., Quick Look, Look Up, variable-speed scrubbing).
  - *Non-sequential skip warning*: Fast finger release from stage 2 can jump **directly `2 → 0`**, skipping stage 1!
- **[`pressure: Float`](https://developer.apple.com/documentation/appkit/nsevent/pressure)**: Relative value **`0.0...1.0` *within the current stage only*** (resets across stage boundaries — Apple warns **never to sum pressure across stages**). Non-pressure trackpads emit discrete `0.0` / `1.0`.
- **`stageTransition: CGFloat`**: Measures anticipation of a stage crossing (`0.0` while solidly inside a stage; rises **`0.0 → +1.0`** as pressure builds toward entering the next stage; falls **`0.0 → -1.0`** as pressure drops toward exiting downward). Drives pre-click zoom/animation feedback before the click actuation fires.
- **[`pressureBehavior: NSEvent.PressureBehavior`](https://developer.apple.com/documentation/appkit/nsevent/pressurebehavior-swift.enum)** — configured via [`NSPressureConfiguration(pressureBehavior:)`](https://developer.apple.com/documentation/appkit/nspressureconfiguration) on `NSView` or `NSGestureRecognizer`:

| Case | Stages | Deep Click During Drag? | Haptic Actuations & Use Case |
| :--- | :---: | :---: | :--- |
| `.unknown` | — | — | Input device does not support pressure. |
| `.primaryDefault` | *(system)* | — | Default when unconfigured on view/recognizer. |
| `.primaryGeneric` | 1 | No | Single click (`1 → 0`), suppressing Force Click (e.g., standard buttons / continuous variable-pressure drawing). |
| `.primaryAccelerator` | 1 | No | Multi-level speed scrubbing (e.g., QuickTime fast-forward). |
| `.primaryDeepClick` | **2** | **No** (stage 2 disabled once drag begins) | Actuations on mouse-down/up + entering/exiting stage 2. Ideal for Force Click lookups. |
| `.primaryDeepDrag` | **2** | **Yes** | Actuations on mouse-down/up + stage 1 ↔ 2 transitions *during drag* (e.g., spring-loading folders while dragging files). |

### 16.6.4 Raw Multi-Touch via `NSTouch` (Immutable Snapshots & Normalized Coordinates)

[`NSTouch`](https://developer.apple.com/documentation/appkit/nstouch) (macOS 10.6+) differs sharply from `UITouch`:

- **Opt-in on `NSView`**: Views do **not** receive raw touch events by default. Set [`NSView.allowedTouchTypes`](https://developer.apple.com/documentation/appkit/nsview/allowedtouchtypes) (macOS 10.12.2+; replaces deprecated `acceptsTouchEvents`) to `[.indirect]` (trackpad) and/or `[.direct]` (Touch Bar). Set [`wantsRestingTouches`](https://developer.apple.com/documentation/appkit/nsview/wantsrestingtouches) = `true` to include resting thumbs (`touch.isResting`).
- **Immutable snapshot, NOT persistent**: AppKit allocates a **fresh `NSTouch` instance on every event**! Never compare pointer identity; correlate contacts across frames using **`identity: any NSCopying & NSObjectProtocol`** (usable as a dictionary key).
- **No screen coordinates (indirect trackpad)**:
  - [`normalizedPosition: NSPoint`](https://developer.apple.com/documentation/appkit/nstouch/normalizedposition): Scaled **`(0.0, 0.0)` (lower-left) to `(1.0, 1.0)` (upper-right)** on the physical trackpad surface.
  - [`deviceSize: NSSize`](https://developer.apple.com/documentation/appkit/nstouch/devicesize): Physical trackpad span in points (**~72 ppi**). Convert deltas to physical points via:
    $$\Delta x_{\text{pt}} = (p_{1}.x - p_{0}.x) \cdot \text{deviceSize.width}, \qquad \Delta y_{\text{pt}} = (p_{1}.y - p_{0}.y) \cdot \text{deviceSize.height}$$
  - `device: Any?`: Distinguishes touches across multiple simultaneously connected trackpads/Touch Bars.
- **View latching**: The first touch in a multi-touch sequence latches to the view under the cursor; **every subsequent finger touching the same device latches to that *same* view** until all fingers lift or the sequence cancels.
- **`NSTouch.Phase`** (`OptionSet`): `.began`, `.moved`, `.stationary`, `.ended`, `.cancelled`, plus masks `.touching` (`began | moved | stationary`) and `.any`.

### 16.6.5 `NSGestureRecognizer` vs. `UIGestureRecognizer` Architectural Comparison

| Dimension | `UIGestureRecognizer` (iOS / iPadOS) | [`NSGestureRecognizer`](https://developer.apple.com/documentation/appkit/nsgesturerecognizer) (macOS AppKit) |
| :--- | :--- | :--- |
| **State Machine** | `possible`, `began`, `changed`, `ended` (`recognized`), `cancelled`, `failed` | Identical 6 states (`possible`, `began`, `changed`, `ended`/`recognized`, `cancelled`, `failed`) |
| **Responder Chain** | Outside responder chain; receives events before view & subviews | Outside responder chain; receives events before view & subviews |
| **Target-Action Pairs** | **Multiple** (`addTarget(_:action:)`) — discrete, non-cumulative | **Single** `target` and `action` per recognizer instance! |
| **Touch Object Model** | Mutable persistent `UITouch` (screen coordinates) | Immutable snapshot `NSTouch` (trackpad normalized `0...1`) + `NSEvent` mouse/gesture stream |
| **Event Delay Flags** | `delaysTouchesBegan` (`false`), `delaysTouchesEnded` (`true`) | Per-event-type flags (all default **`false`**): `delaysPrimaryMouseButtonEvents`, `delaysSecondaryMouseButtonEvents`, `delaysOtherMouseButtonEvents`, `delaysKeyEvents`, `delaysMagnificationEvents`, `delaysRotationEvents` |
| **Cancellation Flag** | `cancelsTouchesInView` (default **`true`**) | **No equivalent** (`cancelsTouchesInView` does not exist; once recognition begins, delayed events are suppressed until failure) |
| **Key-Event Gating** | `pressesBegan(_:with:)` can start recognition independently | AppKit **waits for a `mouseDown`, `magnify`, or `rotate` event** before calling `keyDown(with:)` on a recognizer! |
| **Built-In Subclasses** | `UITap`, `UIPinch`, `UIRotation`, `UISwipe`, `UIPan`, `UIScreenEdgePan`, `UILongPress`, `UIHover` | `NSClick`, `NSMagnification`, `NSPan`, `NSPress`, `NSRotation` |
| **Force Touch Config** | `UITouch.force` (on 3D Touch / Pencil) | Built-in `pressureConfiguration: NSPressureConfiguration` |
| **SwiftUI Bridge** | `UIGestureRecognizerRepresentable` (iOS 18+) | `NSGestureRecognizerRepresentable` (macOS 15+) |

---

## 16.7 watchOS & visionOS Gesture Paradigms

### 16.7.1 watchOS: Digital Crown, Edge Swipes & S9 Double Tap (`handGestureShortcut`)

Because Apple Watch screens are tiny and frequently operated one-handed in motion, watchOS pairs direct touch with mechanical rotary input and wrist-worn ML sensor fusion:

1. **Digital Crown (`digitalCrownRotation`)**:
   - SwiftUI exposes [`digitalCrownRotation(_:)`](https://developer.apple.com/documentation/swiftui/view/digitalcrownrotation(_:)) (watchOS 6.0+) and rich detent/event overloads (watchOS 9.0+) emitting [`DigitalCrownEvent`](https://developer.apple.com/documentation/swiftui/digitalcrownevent) via `onChange` and `onIdle`:
     - `detent: Binding<V>` / `from:` / `through:` / `by:` (stride multiples for discrete settling).
     - `sensitivity:` [`DigitalCrownRotationalSensitivity`](https://developer.apple.com/documentation/swiftui/digitalcrownrotationalsensitivity) (`.low`, `.medium`, `.high` — rotation required per integer increment).
     - `isContinuous: Bool` (default `false` — clamps at bounds rather than wrapping around).
     - `isHapticFeedbackEnabled: Bool` (default **`true`** — fires synchronized Taptic Engine mechanical-detent clicks per stride).
     - [`digitalCrownAccessory(content:)`](https://developer.apple.com/documentation/swiftui/view/digitalcrownaccessory(content:)) (watchOS 9.0+) pins a status view next to the physical Crown bezel.
2. **Touch & System Edge Swipes**:
   - **Left-edge swipe right**: Interactive back navigation in `NavigationStack`.
   - **Top edge swipe down / Bottom edge swipe up**: Notification Center and Smart Stack (formerly Control Center; since watchOS 10 Control Center moved to the Side Button).
   - **Cover to Mute**: Palm covering the entire capacitive display silences alerts and turns off the display.
3. **Hardware Double Tap Gesture (Apple Watch Series 9 & Ultra 2+)**:
   - **Sensor-Fusion Pipeline** (shipped in **watchOS 10.1**, Oct 2023; [Apple Newsroom](https://www.apple.com/newsroom/2023/09/apple-introduces-the-advanced-new-apple-watch-series-9/)): Powered by the **S9 SiP's 4-core Neural Engine**, an on-device ML model continuously fuses **3-axis accelerometer + gyroscope + optical heart sensor (PPG)** whenever the display is awake, detecting the unique signature of tiny wrist tendon accelerations *and* transient capillary blood-flow shifts when the watch hand's index finger and thumb tap together twice.
   - **Developer API (watchOS 11+)**: Assign a `Button` or `Toggle` as the scene's primary action using **`.handGestureShortcut(.primaryAction, isEnabled:)`** ([`HandGestureShortcut`](https://developer.apple.com/documentation/updates/swiftui); [Apple HIG: Gestures](https://developer.apple.com/design/human-interface-guidelines/gestures)):
     ```swift
     Button(action: togglePlayback) {
         Label("Play / Pause", systemImage: isPlaying ? "pause.fill" : "play.fill")
     }
     .handGestureShortcut(.primaryAction)
     ```
   - Works in non-scrolling app views, Smart Stack widgets, and Live Activities (highlighting the control before firing); in custom notifications, defaults to the first nondestructive action.
   - **HIG Rule**: In views containing `List`, `ScrollView`, or vertical `TabView`, **do NOT set `.primaryAction`** — system Double Tap automatically scrolls lists and advances vertical tabs!

### 16.7.2 visionOS: Direct Touch, Indirect Look-and-Pinch & Eye-Gaze Privacy Barrier

visionOS completely breaks the 2D touchscreen assumption with two distinct spatial input modalities:

| Modality | `SpatialEventCollection.Event.Kind` | Ergonomics & Typical Distance |
| :--- | :--- | :--- |
| **Direct Touch / Direct Pinch** | `.touch` (poke), `.directPinch` (grab near content) | Hand reaches into virtual plane/volume (e.g., virtual keyboard typing, close-range inspection). Best for short sessions due to arm fatigue ("gorilla arm"). |
| **Indirect Look-and-Pinch** | `.indirectPinch` | **Primary modality** (≥ 1 m comfortable viewing distance). High-speed IR eye cameras aim a gaze ray; downward cameras detect a relaxed thumb-index pinch anywhere in the user's lap. |
| **Hardware Pointer** | `.pointer` | Connected Bluetooth trackpad / mouse click sequence. |

#### The Out-of-Process Eye-Gaze Privacy Barrier

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ TRUSTED SYSTEM PROCESS (visionOS Sensor Pipeline + Compositor)               │
│   IR Eye Cameras ──► Continuous 3D Gaze Ray                                  │
│        │                                                                     │
│        ├──► Hit-tests registered `HoverEffectComponent` / `.hoverEffect()`   │
│        │    volumes & renders specular glow / expansion OUT-OF-PROCESS!      │
│        │    ❌ APP PROCESS RECEIVES ZERO GAZE COORDINATES OR HOVER CALLBACKS │
│        │                                                                     │
│        └──► Wait for intentional PINCH / TAP commitment (hand cameras)       │
└──────────────────────────────────┬───────────────────────────────────────────┘
                                   │ ONLY upon pinch commit!
                                   ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ SANDBOXED APP PROCESS                                                        │
│   Receives targeted event (`SpatialTapGesture`, `Button` action,             │
│   `SpatialEventGesture` with hit 3D location & entity — NEVER pre-pinch gaze)│
└──────────────────────────────────────────────────────────────────────────────┘
```

Per [Apple HIG: Eyes](https://developer.apple.com/design/human-interface-guidelines/eyes) and [Adopting best practices for privacy and user preferences](https://developer.apple.com/documentation/visionos/adopting-best-practices-for-privacy):
- **Why**: Continuous eye gaze leaks biometric, emotional, cognitive, and reading-habit data before a user ever intends to act.
- **How hover works without leaking gaze**: Apps declaratively attach `.hoverEffect(...)` (SwiftUI) or [`HoverEffectComponent`](https://developer.apple.com/documentation/realitykit/hovereffectcomponent) (RealityKit — also requires `InputTargetComponent` + `CollisionComponent`). The **system compositor** renders the highlight (including custom hover effects with **no delay**, **short delay** like tab-bar expansion, or **long delay** like tooltips) completely out of process without waking app code!
- **Head pose vs. eye gaze**: In a Full Space, apps may separately request user authorization for *head pose* (ARKit) to anchor 3D content, which is distinct from raw eye gaze.

### 16.7.3 visionOS SwiftUI / RealityKit Spatial Gestures & 60 × 60 pt Ergonomics

#### Core Spatial Gesture APIs ([SwiftUI Gestures](https://developer.apple.com/documentation/swiftui/gestures))

| Gesture Type | Output / Role | RealityKit Entity Binding |
| :--- | :--- | :--- |
| `SpatialTapGesture` | Discrete 1+ taps reporting **full 3D location** of the tap. | `.targetedToAnyEntity()` / `.targetedToEntity(_:)` / `.targetedToEntity(where:)` |
| `DragGesture` | Continuous translation (`location3D` / `translation3D` on visionOS). | `.targetedToAnyEntity()` |
| `MagnifyGesture` | Continuous two-hand magnification (replaces deprecated `MagnificationGesture`). | `.targetedToAnyEntity()` |
| `RotateGesture` / **`RotateGesture3D`** | 2D rotation angle, or **3D rotation angle + unit rotation axis** (`Rotation3D`). | `.targetedToAnyEntity()` |
| [`SpatialEventGesture`](https://developer.apple.com/documentation/swiftui/spatialeventgesture) | Low-level multi-input stream delivering `SpatialEventCollection.Event` with `kind` (`.touch`, `.directPinch`, `.indirectPinch`, `.pointer`), `chirality` (`.left` / `.right`), `phase`, and `inputDevicePose` (3D position & orientation!). | Native SwiftUI + RealityKit |

Modifier **`handActivationBehavior(_:)`** customizes how hand-driven gestures activate on a view.

#### Target Sizing & Saccade Ergonomics ([Apple HIG: Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) & [Eyes](https://developer.apple.com/design/human-interface-guidelines/eyes))

- **Minimum hit region**: **`60 × 60 pt`** in visionOS (vs. **`44 × 44 pt`** on iOS/iPadOS) to accommodate natural involuntary ocular micro-saccades.
- **Spacing**: Place interactive element **centers at least `60 pt` apart**, or enforce at least **`16 pt` margin** between bounds. For buttons measuring `60 pt` or larger, add **`4 pt` padding** around each so system hover glows do not overlap.
- **Shape**: Strongly prefer **circular or capsule shapes** (or rounded rectangles in vertical stacks). Sharp corners visually pull human eye fixation away from button centers!
- **Feedback**: Standard controls automatically play **audible spatial sound cues** — essential because visionOS has **no haptics**. Note also that standard visionOS `Button`s do not support custom hover effects (system-consistent look-and-feel).

---

## 16.8 Cross-Platform Apple Input Matrix & WebKit / Hammer.js Implications

### Master Platform Matrix

| Feature | iOS (iPhone) | iPadOS (iPad) | macOS (AppKit) | watchOS | visionOS |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Transport / Server** | IOKit `IOHIDEvent` → `backboardd` → Mach port | IOKit `IOHIDEvent` → `backboardd` → Mach port | IOKit HID → `WindowServer` (`CGEvent`) → `NSApp` | IOKit HID → `backboardd` / `Carousel` | Out-of-process sensor pipeline + system compositor |
| **Primary Touch Type** | `UITouch` (mutable, persistent) | `UITouch` (mutable, persistent) | `NSTouch` (immutable snapshot; `identity` key) | SwiftUI gestures / `DigitalCrownEvent` | `SpatialEventCollection.Event` (3D) |
| **Display Refresh** | 60 Hz or ProMotion 10–120 / 1–120 Hz LTPO | 60 Hz or ProMotion 24–120 / 10–120 Hz LTPO | 60 Hz or ProMotion up to 120 Hz | 1–60 Hz LTPO | High-rate micro-OLED (90–100 Hz class) |
| **Touch / Stylus Scan** | 60–120 Hz finger | 120 Hz finger / **240 Hz Pencil** | High-rate capacitive trackpad | Touch + optical Crown encoder | IR eye cameras + downward hand cameras |
| **120 Hz Opt-In Key** | **`CADisableMinimumFrameDurationOnPhone`** | *Not required* | *Not required* | N/A | N/A |
| **Min Tap Target** | `44 × 44 pt` | `44 × 44 pt` | Pointer-sized (smaller OK) | Full-width / ~38–44 pt | **`60 × 60 pt`** (centers ≥ 60 pt apart) |
| **Hover Support** | None (`UIHoverGestureRecognizer` no-op) | Trackpad + Pencil up to **12 mm** (`zOffset`) | Cursor `NSTrackingArea` | None | **Out-of-process** (`HoverEffectComponent`, privacy-isolated) |
| **Pressure / Force** | `UITouch.force` (legacy 3D Touch only) | `UITouch.force` (Apple Pencil axial) | `NSEvent.stage` (0/1/2), `pressure`, `stageTransition` | Legacy Force Touch removed watchOS 7 | None |
| **Scroll Phases** | `UIScrollView` delegate + `decelerationRate` | `UIScrollView` + trackpad phases | `NSEvent.phase` (`.mayBegin`!) + `momentumPhase` | Crown detent + `ScrollView` | Direct/indirect drag inertia |
| **Haptics Hardware** | Built-in Taptic Engine | **External only** (Pencil Pro, M4 Magic Keyboard) | Force Touch trackpad actuator | Built-in Taptic Engine | **None** (audio cues only) |
| **Primary Haptics API** | `UIFeedbackGenerator` + `CHHapticEngine` | `UIFeedbackGenerator` (`UICanvasFeedbackGenerator`) | `NSHapticFeedbackManager` | `WKHapticType` / `.sensoryFeedback` | External game controllers only |

### Practical Implications for Web Gesture Engines (WebKit / Safari / Hammer.js)

1. **System Edge Gates Preempt Web Events**: Swiping from the bottom Home indicator or left/right Safari history edge runs in `SpringBoard` / native `UIScreenEdgePanGestureRecognizer` *before* `WKWebView` delivers touches to DOM. A browser gesture recognizer will receive `pointercancel` / `touchcancel` mid-gesture and **must** cleanly reset state (matching `UIGestureRecognizer.reset()`).
2. **Coalesced Events & `UITouch` Backfilling**: In iPadOS Safari, 240 Hz Apple Pencil samples arrive inside `PointerEvent.getCoalescedEvents()` backed by `UIEvent.coalescedTouches(for:)`, and sub-pixel precision (`preciseLocation(in:)`) drives fractional CSS coordinates; however, **DOM Pointer Events have no equivalent to `touchesEstimatedPropertiesUpdated(_:)`** — late wireless force/roll corrections cannot retroactively mutate already-dispatched DOM events.
3. **macOS `mayBegin` & `momentumPhase` Loss in DOM `wheel` Events**: WebKit's macOS scrolling thread uses `NSEvent.phase == .mayBegin` and `event.momentumPhase` natively for instant coast cancellation and rubber-banding, **but the W3C `WheelEvent` spec strips both `phase` and `momentumPhase`!** Web engines treating `wheel` as a synthetic pan/pinch gesture receive a continuous decaying tail of post-lift `wheel` events after the user's fingers leave the trackpad and must use velocity-decay heuristics if distinguishing active drag from inertial coast.
4. **macOS Smart Zoom & Pinch-to-Zoom Mapping**: Trackpad `.magnify` translates in Safari to non-standard `gesturestart`/`gesturechange`/`gestureend` (with `event.scale` / `event.rotation`) as well as synthetic `ctrlKey + wheel` events in modern browsers; `.smartMagnify` triggers Safari's native column zoom.
5. **`UIScrollView` Deceleration Rate in Embedded WebViews**: Since iOS 11, Safari and `WKWebView` default to `UIScrollView.DecelerationRate.normal` (`0.998`), *except* hybrid wrappers (such as older React Native WebView configurations) that explicitly override it to `.fast` (`0.99`), reducing coast distance by ~5× (`499 pt` vs `99 pt` at `1000 pt/s`).
6. **visionOS Safari Gaze Privacy**: Because visionOS enforces the eye-tracking privacy barrier below the browser process, CSS `:hover` effects are animated by the system compositor on eligible interactive elements, while **JavaScript `pointermove` / `mousemove` events do NOT track where the user is looking** prior to a pinch! Never design custom web hover menus that depend on JS `pointermove` coordinates in spatial Safari, and ensure hit regions meet `60 × 60` CSS px/pt spacing for comfortable eye targeting.

---

## 16.9 Authoritative Reference Index

### UIKit Touch Delivery, Hit-Testing & Gesture Recognizers
- Apple Developer — `UIView.hitTest(_:with:)`: https://developer.apple.com/documentation/uikit/uiview/hittest(_:with:)
- Apple Developer — `UIView.isUserInteractionEnabled`: https://developer.apple.com/documentation/uikit/uiview/isuserinteractionenabled
- Apple Developer — `UIView.isMultipleTouchEnabled`: https://developer.apple.com/documentation/uikit/uiview/ismultipletouchenabled
- Apple Developer — `UIView.isExclusiveTouch`: https://developer.apple.com/documentation/uikit/uiview/isexclusivetouch
- Apple Technical Q&A QA1812 — *Delivering touch events to a view outside the bounds of its parent view*: https://developer.apple.com/library/archive/qa/qa2013/qa1812.html
- Apple Developer — `UIViewController.preferredScreenEdgesDeferringSystemGestures`: https://developer.apple.com/documentation/uikit/uiviewcontroller/preferredscreenedgesdeferringsystemgestures
- Apple Developer — `UIGestureRecognizer`: https://developer.apple.com/documentation/uikit/uigesturerecognizer
- Apple Developer — `UIGestureRecognizer.cancelsTouchesInView`: https://developer.apple.com/documentation/uikit/uigesturerecognizer/cancelstouchesinview
- Apple Developer — `UIGestureRecognizer.delaysTouchesBegan`: https://developer.apple.com/documentation/uikit/uigesturerecognizer/delaystouchesbegan
- Apple Developer — `UIGestureRecognizer.delaysTouchesEnded`: https://developer.apple.com/documentation/uikit/uigesturerecognizer/delaystouchesended
- Apple Developer — `UIGestureRecognizer.ignore(_:for:)`: https://developer.apple.com/documentation/uikit/uigesturerecognizer/ignore(_:for:)-5f685
- Apple Developer — `UIGestureRecognizer.touchesEnded(_:with:)`: https://developer.apple.com/documentation/uikit/uigesturerecognizer/touchesended(_:with:)
- Apple Developer — `UIView.gestureRecognizerShouldBegin(_:)`: https://developer.apple.com/documentation/uikit/uiview/gesturerecognizershouldbegin(_:)
- Jacob's Tech Tavern — *Touch to Pixels: UI Pipeline Internals on iOS*: https://blog.jacobstechtavern.com/p/ui-pipeline-internals
- Matt Neuburg — *Programming iOS, Ch. 18: Touches*: https://www.apeth.com/iOSBook/ch18.html

### `UITouch`, Estimated Properties & Apple Pencil
- Apple Developer — `UITouch`: https://developer.apple.com/documentation/uikit/uitouch
- Apple Developer — `UITouch.Phase`: https://developer.apple.com/documentation/uikit/uitouch/phase-swift.enum/began
- Apple Developer — `UITouch.Phase.regionEntered`: https://developer.apple.com/documentation/uikit/uitouch/phase-swift.enum/regionentered
- Apple Developer — `UITouch.TouchType`: https://developer.apple.com/documentation/uikit/uitouch/touchtype
- Apple Developer — `UIApplicationSupportsIndirectInputEvents`: https://developer.apple.com/documentation/bundleresources/information-property-list/uiapplicationsupportsindirectinputevents
- Apple Developer — `UITouch.timestamp`: https://developer.apple.com/documentation/uikit/uitouch/timestamp
- Apple Developer — `ProcessInfo.systemUptime`: https://developer.apple.com/documentation/foundation/processinfo/systemuptime
- Apple Developer — `UITouch.preciseLocation(in:)`: https://developer.apple.com/documentation/uikit/uitouch/preciselocation(in:)
- Apple Developer — `UITouch.majorRadiusTolerance`: https://developer.apple.com/documentation/uikit/uitouch/majorradiustolerance
- Apple Developer — `UITouch.force`: https://developer.apple.com/documentation/uikit/uitouch/force
- Apple Developer — `UITouch.maximumPossibleForce`: https://developer.apple.com/documentation/uikit/uitouch/maximumpossibleforce
- Apple Developer — `UITouch.altitudeAngle`: https://developer.apple.com/documentation/uikit/uitouch/altitudeangle
- Apple Developer — `UITouch.azimuthAngle(in:)`: https://developer.apple.com/documentation/uikit/uitouch/azimuthangle(in:)
- Apple Developer — `UITouch.rollAngle`: https://developer.apple.com/documentation/uikit/uitouch/rollangle
- Apple Developer — *Computing the perpendicular force of Apple Pencil*: https://developer.apple.com/documentation/uikit/computing-the-perpendicular-force-of-apple-pencil
- Apple Developer — `UITouch.Properties`: https://developer.apple.com/documentation/uikit/uitouch/properties
- Apple Developer — `UITouch.estimatedProperties`: https://developer.apple.com/documentation/uikit/uitouch/estimatedproperties
- Apple Developer — `UITouch.estimationUpdateIndex`: https://developer.apple.com/documentation/uikit/uitouch/estimationupdateindex
- Apple Developer — `UIResponder.touchesEstimatedPropertiesUpdated(_:)`: https://developer.apple.com/documentation/uikit/uiresponder/touchesestimatedpropertiesupdated(_:)
- Apple Developer — *Handling input from Apple Pencil*: https://developer.apple.com/documentation/uikit/handling-input-from-apple-pencil
- Apple Developer — *Getting high-fidelity input with coalesced touches*: https://developer.apple.com/documentation/uikit/getting-high-fidelity-input-with-coalesced-touches
- Apple Developer — *Minimizing latency with predicted touches*: https://developer.apple.com/documentation/uikit/minimizing-latency-with-predicted-touches
- Apple Developer — `UIEvent.predictedTouches(for:)`: https://developer.apple.com/documentation/uikit/uievent/predictedtouches(for:)
- Apple Developer — `UIHoverGestureRecognizer` & `zOffset`: https://developer.apple.com/documentation/uikit/uihovergesturerecognizer/zoffset
- Apple Developer — *Adopting hover support for Apple Pencil*: https://developer.apple.com/documentation/uikit/adopting-hover-support-for-apple-pencil
- Apple Developer — `UIPencilInteraction`: https://developer.apple.com/documentation/uikit/uipencilinteraction
- Apple Developer — `UIPencilPreferredAction`: https://developer.apple.com/documentation/uikit/uipencilpreferredaction
- Apple Developer — `UIPencilInteraction.Squeeze` & `Phase`: https://developer.apple.com/documentation/uikit/uipencilinteraction/squeeze
- Apple Developer — `UIPencilHoverPose`: https://developer.apple.com/documentation/uikit/uipencilhoverpose
- Apple Newsroom — M2 iPad Pro 12 mm Hover (Oct 2022): https://www.apple.com/uk/newsroom/2022/10/apple-introduces-next-generation-ipad-pro-supercharged-by-the-m2-chip/
- Apple Newsroom — iPadOS 13 9 ms Apple Pencil Latency (June 2019): https://www.apple.com/sa/newsroom/2019/06/the-new-ipados-powers-unique-experiences-designed-for-ipad/

### ProMotion VRR, Frame Pacing & `UIUpdateLink`
- Apple Developer — *Optimizing iPhone and iPad apps to support ProMotion displays*: https://developer.apple.com/documentation/quartzcore/optimizing-iphone-and-ipad-apps-to-support-promotion-displays
- Apple Developer — `CADisableMinimumFrameDurationOnPhone`: https://developer.apple.com/documentation/bundleresources/information-property-list/cadisableminimumframedurationonphone
- Apple Developer — `UIUpdateLink`: https://developer.apple.com/documentation/uikit/uiupdatelink
- Apple Developer — `UIUpdateActionPhase`: https://developer.apple.com/documentation/uikit/uiupdateactionphase
- Apple WWDC 2021 Session 10147 — *Optimize for variable refresh rate displays*: https://developer.apple.com/videos/play/wwdc2021/10147/
- Apple WWDC 2016 Session 220 — *Leveraging Touch Input on iOS* (PDF/Index): https://nonstrict.eu/wwdcindex/wwdc2016/220/
- Apple iPad Pro Technical Specifications (Tandem OLED 10–120 Hz): https://www.apple.com/ipad-pro/specs/
- Apple Newsroom — 2017 iPad Pro ProMotion (20 ms Pencil latency): https://www.apple.com/newsroom/2017/06/ipad-pro-10-5-and-12-9-inch-models-introduces-worlds-most-advanced-display-breakthrough-performance/

### `UIScrollView`, WWDC Keynotes & Spring Physics
- Apple Developer — `UIScrollView`: https://developer.apple.com/documentation/uikit/uiscrollview
- Apple Developer — `UIScrollView.isDirectionalLockEnabled`: https://developer.apple.com/documentation/uikit/uiscrollview/isdirectionallockenabled
- Apple Developer — `UIScrollView.delaysContentTouches`: https://developer.apple.com/documentation/uikit/uiscrollview/delayscontenttouches
- Apple Developer — `UIScrollView.canCancelContentTouches`: https://developer.apple.com/documentation/uikit/uiscrollview/cancancelcontenttouches
- Apple Developer — `UIScrollView.touchesShouldBegin(_:with:in:)`: https://developer.apple.com/documentation/uikit/uiscrollview/touchesshouldbegin(_:with:in:)
- Apple Developer — `UIScrollView.touchesShouldCancel(in:)`: https://developer.apple.com/documentation/uikit/uiscrollview/touchesshouldcancel(in:)
- Apple Developer — `UIScrollView.KeyboardDismissMode`: https://developer.apple.com/documentation/uikit/uiscrollview/keyboarddismissmode-swift.enum
- Apple Developer — `UIScrollView.DecelerationRate`: https://developer.apple.com/documentation/uikit/uiscrollview/decelerationrate-swift.struct
- Apple Developer — `UIScrollViewDelegate.scrollViewWillEndDragging(_:withVelocity:targetContentOffset:)`: https://developer.apple.com/documentation/uikit/uiscrollviewdelegate/scrollviewwillenddragging(_:withvelocity:targetcontentoffset:)
- WWDC 2014 Session 235 Notes — *Advanced Scrollviews and Touch Handling Techniques*: https://wwdcnotes.com/documentation/wwdc14-235-advanced-scrollviews-and-touch-handling-techniques/
- WWDC 2018 Session 803 — *Designing Fluid Interfaces* (WWDCNotes): https://wwdcnotes.com/documentation/wwdc18-803-designing-fluid-interfaces/
- Nathan Gitter — *Building Fluid Interfaces (WWDC18 Session 803 implementation)*: https://medium.com/@nathangitter/building-fluid-interfaces-ios-swift-9732bb934bf5
- Christian Schnorr — *Gestures in Fluid Interfaces — On Intent and Projection*: https://medium.com/ios-os-x-development/gestures-in-fluid-interfaces-on-intent-and-projection-36d158db7395
- WWDC 2023 Session 10158 — *Animate with springs*: https://developer.apple.com/videos/play/wwdc2023/10158/
- WWDC 2023 Session 10158 Notes: https://wwdcnotes.com/documentation/wwdc23-10158-animate-with-springs/
- WWDC 2023 Session 10159 Notes — *Beyond scroll views*: https://wwdcnotes.com/documentation/wwdc23-10159-beyond-scroll-views/
- WWDC 2024 Session 10118 Notes — *What's new in UIKit*: https://wwdcnotes.com/documentation/wwdc24-10118-whats-new-in-uikit/
- Apple Developer — `Spring.init(duration:bounce:)`: https://developer.apple.com/documentation/swiftui/spring/init(duration:bounce:)
- Apple Developer — `UISpringTimingParameters.init(mass:stiffness:damping:initialVelocity:)`: https://developer.apple.com/documentation/uikit/uispringtimingparameters/init(mass:stiffness:damping:initialvelocity:)
- Apple Developer — `CASpringAnimation.perceptualDuration`: https://developer.apple.com/documentation/quartzcore/caspringanimation/perceptualduration
- Apple Developer — `UIView.animate(springDuration:bounce:initialSpringVelocity:delay:options:animations:completion:)`: https://developer.apple.com/documentation/uikit/uiview/animate(springduration:bounce:initialspringvelocity:delay:options:animations:completion:)
- Kevin — *Effortless UI Spring Animations: A Two-Parameter Approach* (corrected WWDC23 conversion equations): https://www.kvin.me/posts/effortless-ui-spring-animations

### Taptic Engine & Core Haptics
- Apple Developer — `UIFeedbackGenerator.prepare()`: https://developer.apple.com/documentation/uikit/uifeedbackgenerator/prepare()
- Apple Developer — `UIImpactFeedbackGenerator.FeedbackStyle.soft`: https://developer.apple.com/documentation/uikit/uiimpactfeedbackgenerator/feedbackstyle/soft
- Apple Developer — `UICanvasFeedbackGenerator`: https://developer.apple.com/documentation/uikit/uicanvasfeedbackgenerator
- Apple Developer — `CHHapticEngine`: https://developer.apple.com/documentation/corehaptics/chhapticengine
- Apple Developer — `CHHapticEngine.isAutoShutdownEnabled`: https://developer.apple.com/documentation/corehaptics/chhapticengine/isautoshutdownenabled
- Apple Developer — `CHHapticEngine.resetHandler`: https://developer.apple.com/documentation/corehaptics/chhapticengine/resethandler-swift.property
- Apple WWDC 2019 Session 520 — *Introducing Core Haptics*: https://developer.apple.com/videos/play/wwdc2019/520/
- Apple HIG — *Playing haptics*: https://developer.apple.com/design/human-interface-guidelines/playing-haptics
- Apple Developer — `NSHapticFeedbackManager`: https://developer.apple.com/documentation/appkit/nshapticfeedbackmanager
- Apple Developer — `NSAlignmentFeedbackFilter`: https://developer.apple.com/documentation/appkit/nsalignmentfeedbackfilter
- Apple Developer — `WKHapticType`: https://developer.apple.com/documentation/watchkit/wkhaptictype
- Nutrient.io — *Haptic feedback across iPad and iPhone*: https://www.nutrient.io/blog/haptic-feedback-across-ipad-and-iphone/

### macOS AppKit `NSEvent`, Trackpad & Force Touch
- Apple Developer Archive — *Cocoa Event Handling Guide: Handling Trackpad Events*: https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/EventOverview/HandlingTouchEvents/HandlingTouchEvents.html
- Apple Developer — `NSEvent.Phase`: https://developer.apple.com/documentation/appkit/nsevent/phase-swift.struct
- Apple Developer — `NSEvent.momentumPhase`: https://developer.apple.com/documentation/appkit/nsevent/momentumphase
- Apple Developer — `NSEvent.scrollingDeltaY`: https://developer.apple.com/documentation/appkit/nsevent/scrollingdeltay
- Apple Developer — `NSEvent.trackSwipeEvent(options:dampenAmountThresholdMin:max:usingHandler:)`: https://developer.apple.com/documentation/appkit/nsevent/trackswipeevent(options:dampenamountthresholdmin:max:usinghandler:)
- Apple Developer — `NSEvent.EventType`: https://developer.apple.com/documentation/appkit/nsevent/eventtype
- Apple Developer — `NSEvent.stage`: https://developer.apple.com/documentation/appkit/nsevent/stage
- Apple Developer — `NSEvent.pressure`: https://developer.apple.com/documentation/appkit/nsevent/pressure
- Apple Developer — `NSEvent.PressureBehavior`: https://developer.apple.com/documentation/appkit/nsevent/pressurebehavior-swift.enum
- Apple Developer — `NSPressureConfiguration`: https://developer.apple.com/documentation/appkit/nspressureconfiguration
- Apple Developer — `NSTouch`: https://developer.apple.com/documentation/appkit/nstouch
- Apple Developer — `NSTouch.normalizedPosition`: https://developer.apple.com/documentation/appkit/nstouch/normalizedposition
- Apple Developer — `NSTouch.deviceSize`: https://developer.apple.com/documentation/appkit/nstouch/devicesize
- Apple Developer — `NSView.allowedTouchTypes`: https://developer.apple.com/documentation/appkit/nsview/allowedtouchtypes
- Apple Developer — `NSGestureRecognizer`: https://developer.apple.com/documentation/appkit/nsgesturerecognizer
- Apple Developer — `NSGestureRecognizer.delaysPrimaryMouseButtonEvents`: https://developer.apple.com/documentation/appkit/nsgesturerecognizer/delaysprimarymousebuttonevents

### watchOS & visionOS
- Apple Developer — `View.digitalCrownRotation(_:)`: https://developer.apple.com/documentation/swiftui/view/digitalcrownrotation(_:)
- Apple Developer — `DigitalCrownEvent`: https://developer.apple.com/documentation/swiftui/digitalcrownevent
- Apple HIG — *Gestures* (watchOS Double Tap & visionOS): https://developer.apple.com/design/human-interface-guidelines/gestures
- Apple Newsroom — Apple Watch Series 9 S9 SiP Double Tap (Sept 2023): https://www.apple.com/newsroom/2023/09/apple-introduces-the-advanced-new-apple-watch-series-9/
- Apple HIG — *Eyes* (visionOS privacy & ergonomics): https://developer.apple.com/design/human-interface-guidelines/eyes
- Apple HIG — *Buttons* (`60 × 60 pt` visionOS target sizing): https://developer.apple.com/design/human-interface-guidelines/buttons
- Apple Developer — *Adopting best practices for privacy and user preferences (visionOS)*: https://developer.apple.com/documentation/visionos/adopting-best-practices-for-privacy
- Apple Developer — RealityKit `HoverEffectComponent`: https://developer.apple.com/documentation/realitykit/hovereffectcomponent
- Apple Developer — SwiftUI `Gestures` (`SpatialTapGesture`, `MagnifyGesture`, `RotateGesture3D`, `SpatialEventGesture`): https://developer.apple.com/documentation/swiftui/gestures
- Apple Developer — `SpatialEventCollection.Event.Kind.indirectPinch`: https://developer.apple.com/documentation/swiftui/spatialeventcollection/event/kind-swift.enum/indirectpinch

---

**Navigation:** [← Ch. 07: Apple UIKit/SwiftUI, Windows, Flutter, RNGH & libinput](07_apple_uikit_swiftui_windows_flutter.md) | [Master Index](../README.md) | [Ch. 09: USB HID Digitizers, Windows, ChromeOS libgestures, Wayland & X11 →](09_usb_hid_windows_chromeos_wayland_x11.md)
