<!-- Part 2 · OS & Native Input Stacks | Chapter 07 | Internal Section Prefix: §3 -->
> **Part 2 · OS & Native Input Stacks · Chapter 07** *(Internal section prefix: `§3`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 3: Cross-Platform Touch & Gesture Implementations (Apple iOS/iPadOS, Windows, Flutter, React Native Gesture Handler, and Linux `libinput`)

> **Provenance & Labeling Convention**
> Every threshold, timeout, and formula in this section is verified directly against primary vendor documentation or verbatim open-source code. Values not publicly documented by a closed-source vendor are explicitly tagged:
> - **`[documented]`** — Officially stated in vendor API documentation or verified verbatim in upstream source code.
> - **`[empirical]`** — Reverse-engineered, experimentally measured, or approximated in an open-source clone of a closed-source OS.
> - **`[closed-source / unverified]`** — Internal constant not exposed in official documentation and lacking a verified primary measurement.
>
> **Source Snapshot Dates / Commits** (for reproducible GitHub lookups):
> - Flutter (`flutter/flutter`): commit `f1b05b462f2c830950fa1a6c7531cd8cd7745b12` (2026-12-05)
> - React Native Gesture Handler (`software-mansion/react-native-gesture-handler`): `main` (`2.29.0`) commit `56b85271e28207ad03209cddf9059631395c3ae7` (2026-12-03) and release tag `v3.5.1` (2026-12-01)
> - Linux `libinput` (`mix-mirror/libinput`, mirroring `gitlab.freedesktop.org/libinput/libinput`): commit `2b2ea5da28bfa79308980c97ddc68c954757b540` (2026-12-03)
> - WebKit (`WebKit/WebKit`): commit `61a42e4075d6e98346cd096c82cdba41861a1d32` (2026-12-06)

---

## 1. Executive Cross-Platform Comparison Matrix

| Dimension | Apple UIKit (iOS/iPadOS) | Apple SwiftUI | Windows (Win32 / WinRT / WinUI) | Flutter Gesture Arena | React Native Gesture Handler (`v2.29` / `v3.5.1`) | Linux `libinput` (Touchpad) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Arbitration Architecture** | Distributed `UIGestureRecognizer` state machines attached to views (outside responder chain); observe touches *before* views; explicit pairwise failure/simultaneous delegates | Declarative value-type `Gesture` structs composed via `SimultaneousGesture`, `SequenceGesture`, `ExclusiveGesture` | Imperative `GestureRecognizer` / Interaction Context (`Ninput.dll`) + off-thread `DirectManipulation` compositor handoff | Per-pointer **Gesture Arena** (`GestureArenaManager`): first to accept or last remaining wins; deepest child wins on `sweep` | Synchronous native UI-thread handlers (outside JS thread) + Reanimated worklets; `Simultaneous`, `Exclusive`, `Race` | Kernel `evdev` → internal C state machines for **touchpads only**; **touchscreens forwarded raw** to Wayland/X clients |
| **Coordinate Unit** | Logical points (`pt`) | Logical points (`pt`) | Win32: physical `px` (DPI-unaware unless `*ForDPI`); WinRT/WinUI: `DIP` (`1/96 in`); Interaction Context: `HIMETRIC` (`0.01 mm`) | Logical pixels (`1/160 in` nominal, like Android `dp`) | `pt` (iOS) / `dp` → `px` via `PixelUtil.toPixelFromDIP` (Android) | Physical millimeters (`mm`) converted via device `resolution` (units/mm) |
| **Long-Press Duration** | **`0.5 s` (500 ms)** `[documented]` | **`0.5 s` (500 ms)** `[documented]` | `[closed-source / unverified]` (registry toggle `TouchMode_hold`) | **`500 ms`** (`kLongPressTimeout`) `[documented]` | **`500 ms`** (`minDurationMs` / `minimumPressDuration`) `[documented]` | Hold gesture: **`180 ms`** default, **`40 ms`** quick hold `[documented]` |
| **Long-Press Max Movement** | **`10 pt`** `[documented]` | **`10 pt`** `[documented]` | `[closed-source / unverified]` | **`18.0` lp** (`kTouchSlop`) or `DeviceGestureSettings.touchSlop` `[documented]` | **`10 pt` / `10 dp`** `[documented]` | **`0.5 mm`** (`HOLD_AND_MOTION_THRESHOLD`) `[documented]` |
| **Tap Max Duration** | `[closed-source / unverified]` | Inherits system | `[closed-source / unverified]` | `kHoverTapTimeout = 150 ms` *(unused)* `[documented]` | **`500 ms`** (`maxDuration` / `maxDurationMs`) `[documented]` | **`180 ms`** (`DEFAULT_TAP_TIMEOUT_PERIOD`) `[documented]` |
| **Double-Tap Max Interval** | **`~350 ms`** `[empirical]` (down/up gap measured ~0.34s pass, 0.35s fail) | Inherits system | **`500 ms`** (`GetDoubleClickTime()`, max `5000 ms`) `[documented]` | **`300 ms`** (`kDoubleTapTimeout`, 1st *down* to 2nd *down*); min **`40 ms`** (1st *up* to 2nd *down*) `[documented]` | **`200 ms`** in source (`DEFAULT_MAX_DELAY_MS` / `defaultMaxDelay` in v2.29 & v3.5.1; legacy v2 docs state `500 ms`) `[documented]` | Tap-and-drag window: **`160 + 20 × n` ms** (180 / 200 / 220 ms for 1/2/3 fingers) `[documented]` |
| **Tap / Drag Slop (Touch)** | Pan hysteresis **`~10 pt`** `[empirical]`; `allowableMovement` on tap `[closed-source / unverified]` | `DragGesture`: **`10 pt`** `[documented]` | Cross-slide disambiguation: **`2.7 mm`** (~10 px) `[documented]`; touch drag radius `[closed-source / unverified]` | **`18.0` lp** (`kTouchSlop`); 2D pan **`36.0` lp** (`kPanSlop = 2×`); mouse **`1.0` lp** (`kPrecisePointerHitSlop`) `[documented]` | Android Pan: `ViewConfiguration.scaledTouchSlop`; iOS Pan: UIKit hysteresis; Tap movement unbounded (`NAN` / `MIN_VALUE`) unless configured `[documented]` | Tap move: **`1.3 mm`** (`DEFAULT_TAP_MOVE_THRESHOLD`); Pinch disambig.: **`1.5 mm`**; 3fg drag/swipe: **`5 mm`** `[documented]` |
| **Double-Tap Spatial Slop** | `[closed-source / unverified]` | Inherits system | Mouse `SM_CXDOUBLECLK` / `SM_CYDOUBLECLK`: **`4 px`** default `[documented]` | **`100.0` lp** (`kDoubleTapSlop`); per-tap travel **`18.0` lp** (`kDoubleTapTouchSlop`) `[documented]` | Unbounded unless `maxDeltaX`/`maxDeltaY`/`maxDist` set `[documented]` | N/A (handled in client toolkit) |
| **Mouse Drag Slop** | N/A (touch); `allowedScrollTypesMask` for wheel/trackpad | `DragGesture`: `10 pt` | `SM_CXDRAG` / `SM_CYDRAG`: **`4 px`** default `[documented]` | **`1.0` lp** (1D), **`2.0` lp** (2D pan) `[documented]` | Platform-dependent | Pointer jitter ellipse margin: `fuzz` or **`resolution / 4` (0.25 mm)** `[documented]` |
| **Pinch / Rotate Threshold** | `[closed-source / unverified]` | Magnify: **`0.01`** scale delta; Rotate: **`1°`** `[documented]` | Handled via `GestureRecognizer` manipulation delta subtraction | `kScaleSlop = 18.0` lp (mouse `1.0` lp) `[documented]` | iOS: `UIPinch`/`UIRotation`; Android Pinch: `ScaleGestureDetector` (`spanSlop = scaledTouchSlop`) `[documented]` | Pinch move: **`1.5 mm`**, timeout **`300 ms`** `[documented]` |
| **Velocity Estimator** | 3-interval weighted average `[empirical]` (`0.6, 0.35, 0.05` in Flutter's iOS clone) | Platform native | Native Interaction Context / DirectManipulation | Default: **LSQ2** (quadratic least squares, 20-sample buf, 100 ms horizon, min 3 samples, 40 ms stop); iOS scroll: `0.6 / 0.35 / 0.05`; macOS scroll: `0.15 / 0.65 / 0.20` `[documented]` | iOS: `UIPanGestureRecognizer.velocity(in:)`; Android: `android.view.VelocityTracker` (raw coords) `[documented]` | N/A (no kinetic scrolling in `libinput`) |
| **Inertial Deceleration** | Exponential: `normal = 0.998`/ms (`0.135`/s), `fast = 0.99`/ms (`4.3×10⁻⁵`/s) `[documented]` | Uses `UIScrollView` / ScrollView physics | DirectManipulation / `InertiaTranslationBehavior` | `BouncingScrollSimulation`: `FrictionSimulation(0.135, ...)` (`≈ 0.998¹⁰⁰⁰`) `[documented]` | Delegates to host scroll / Reanimated | Delegated to Wayland/X clients & toolkits |
| **Overscroll / Rubber-Band** | $b(x) = \left(1 - \frac{1}{xc/d + 1}\right)d$, $c = 0.55$ `[empirical]` | Inherits `UIScrollView` | DirectManipulation overpan elasticity | Differential form $\frac{db}{dx} = c(1 - b/d)^2$ with $c = 0.52$ (normal) / $0.26$ (fast) `[documented]` | Delegates to host scroll | N/A |

---

## 2. Apple iOS / iPadOS (UIKit & SwiftUI)

### 2.1 `UIGestureRecognizer` Architecture & State Machine

A [`UIGestureRecognizer`](https://developer.apple.com/documentation/uikit/uigesturerecognizer) is **not part of the responder chain**. Instead, recognizers are attached to a `UIView` via `addGestureRecognizer(_:)`, and `UIWindow` routes touches hit-tested to that view **and any of its subviews** to the recognizer's `touchesBegan(_:with:)`, `touchesMoved(_:with:)`, `touchesEnded(_:with:)`, and `touchesCancelled(_:with:)` **before** delivering them to the hit-tested view itself ([`touchesBegan(_:with:)`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/touchesbegan(_:with:)), [`touchesEnded(_:with:)`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/touchesended(_:with:))). Note that `UIView.isMultipleTouchEnabled` defaults to `false` and must be enabled on views participating in multi-touch handling. Target-action pairs are invoked on each relevant state transition (discrete, not cumulative).

UIKit classifies every concrete recognizer as **discrete** or **continuous**, sharing the [`UIGestureRecognizer.State`](https://developer.apple.com/documentation/uikit/about-the-gesture-recognizer-state-machine) enum (where `.recognized` and `.ended` are synonymous enum constants):

```mermaid
stateDiagram-v2
    [*] --> possible
    state "Discrete Path" as disc {
        possible --> recognized : "pattern matched (fires action)"
    }
    state "Continuous Path" as cont {
        possible --> began : "threshold crossed"
        began --> changed : "0 or more updates"
        changed --> changed : "subsequent updates"
        began --> ended : "touches complete"
        changed --> ended : "touches complete"
        began --> cancelled : "interrupted / gesture lost"
        changed --> cancelled : "interrupted / gesture lost"
    }
    possible --> failed : "constraints violated"
    recognized --> possible : "reset()"
    ended --> possible : "reset()"
    cancelled --> possible : "reset()"
    failed --> possible : "reset()"
```

- **Discrete recognizers** (`UITapGestureRecognizer`, `UISwipeGestureRecognizer`): transition directly `possible → recognized` (aka `.ended`) or `possible → failed`. They never enter `.began` or `.changed`.
- **Continuous recognizers** (`UILongPressGestureRecognizer`, `UIPanGestureRecognizer`, `UIScreenEdgePanGestureRecognizer`, `UIPinchGestureRecognizer`, `UIRotationGestureRecognizer`): transition `possible → began → [changed]* → ended | cancelled`, or `possible → failed`.
  - **Subtlety noted in Apple docs**: Even on [`UITapGestureRecognizer`](https://developer.apple.com/documentation/uikit/uitapgesturerecognizer), action methods should explicitly check `recognizer.state == .ended` before acting.

### 2.2 Touch Delivery Control Flags

Three booleans govern how `UIWindow` mediates raw `UITouch` delivery between a `UIGestureRecognizer` and the underlying hit-tested `UIView`, plus a fourth flag governing heterogeneous `UITouch.TouchType` inputs (e.g., finger `.direct` vs Apple Pencil `.pencil`):

| Property | Default | Behavior When `true` | Behavior When `false` | Primary Source |
| :--- | :--- | :--- | :--- | :--- |
| `cancelsTouchesInView` | **`true`** `[documented]` | Once the recognizer transitions out of `.possible` (recognizes/begins), `UIWindow` withholds pending touches from the view and sends `touchesCancelled(_:with:)` for any touches already delivered. | Touches continue being delivered to the view alongside the active gesture recognizer. | [Apple Docs: `cancelsTouchesInView`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/cancelstouchesinview) |
| `delaysTouchesBegan` | **`false`** `[documented]` | `UIWindow` withholds `.began` (and subsequent `.moved`) touches from the view while the recognizer is `.possible`. If the recognizer fails, withheld touches are flushed (`touchesBegan` + any `touchesMoved`); if it succeeds, the view never sees them. | View receives `touchesBegan(_:with:)` and `touchesMoved(_:with:)` in parallel while the recognizer analyzes the touch stream. | [Apple Docs: `delaysTouchesBegan`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/delaystouchesbegan) |
| `delaysTouchesEnded` | **`true`** `[documented]` | `UIWindow` withholds `.ended` touches while the recognizer is still `.possible` (e.g., waiting for a double-tap window or failure dependency). If recognized, sends `touchesCancelled(_:with:)`; if failed, releases `touchesEnded(_:with:)`. Prevents accidental touch-up actions on views. | View receives `touchesEnded(_:with:)` immediately when a finger lifts, even if recognition is still pending. | [Apple Docs: `delaysTouchesEnded`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/delaystouchesended) *(EN page requires JS; default `true` verified in localized [CN doc](https://developer.apple.com/cn/documentation/uikit/uigesturerecognizer/delaystouchesended): `当此属性的值为 true（默认值）`)* |
| `requiresExclusiveTouchType` *(iOS 9.2+)* | **`true`** *(see note)* | Automatically ignores new touches whose `UITouch.TouchType` differs from the initial touch's type (e.g., prevents finger palm touch mixing with an Apple Pencil gesture). | Receives all touch types listed in `allowedTouchTypes` (whose default contains all `UITouch.TouchType` values). | [Apple Docs: `requiresExclusiveTouchType`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/requiresexclusivetouchtype), [`allowedTouchTypes`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/allowedtouchtypes) |

> **Verification note on `requiresExclusiveTouchType`**: Apple's current web documentation page for [`requiresExclusiveTouchType`](https://developer.apple.com/documentation/uikit/uigesturerecognizer/requiresexclusivetouchtype) states the semantics of `true` vs `false` without explicitly printing the phrase "The default value is `true`" in the rendered body (though historically in `UIGestureRecognizer.h` and iOS 9.2 SDK notes it defaults to `YES`/`true`).

### 2.3 Failure Dependencies & Simultaneous Recognition

UIKit avoids a centralized global numeric priority table; instead, it uses **pairwise failure dependency graphs** and **pairwise simultaneous-recognition predicates** ([`UIGestureRecognizerDelegate`](https://developer.apple.com/documentation/uikit/uigesturerecognizerdelegate)):

- **Static failure dependency** (set once at configuration time):
  - `singleTap.require(toFail: doubleTap)` — forces `singleTap` to remain pending even after matching until `doubleTap` explicitly transitions to `.failed` (which introduces the double-tap timeout latency on single-tap delivery!).
- **Dynamic per-attempt failure dependencies** (iOS 7+, work across unrelated view hierarchies without holding direct references):
  - `gestureRecognizer(_:shouldRequireFailureOf:)` ([Apple Docs](https://developer.apple.com/documentation/uikit/uigesturerecognizerdelegate/gesturerecognizer(_:shouldrequirefailureof:))) — called once per recognition attempt.
  - `gestureRecognizer(_:shouldBeRequiredToFailBy:)` — symmetric counterpart.
  - **Asymmetric OR semantics**: Both default to returning `false`. Returning `true` *guarantees* a failure dependency is established; returning `false` does **not** prevent the *other* recognizer's delegate or subclass method (`shouldRequireFailure(of:)`, `shouldBeRequiredToFail(by:)`) from imposing one.
- **Simultaneous recognition**:
  - `gestureRecognizer(_:shouldRecognizeSimultaneouslyWith:)` ([Apple Docs](https://developer.apple.com/documentation/uikit/uigesturerecognizerdelegate/gesturerecognizer(_:shouldrecognizesimultaneouslywith:))) — defaults to returning `false` (**by default, no two gesture recognizers can recognize simultaneously**; whichever recognizes first prevents the other unless permitted). Same OR semantics: returning `true` on *either* recognizer's delegate enables simultaneous recognition (essential for simultaneous pinch + rotate + pan on image canvases).
- **Additional subclass/delegate hooks**: `gestureRecognizerShouldBegin(_:)` (default `true`, per [UIView doc](https://developer.apple.com/documentation/uikit/uiview/gesturerecognizershouldbegin(_:))), `gestureRecognizer(_:shouldReceive:)` (for `UITouch`, `UIPress`, or `UIEvent`), `canPrevent(_:)`, and `canBePrevented(by:)`.

### 2.4 Concrete UIKit Recognizers & Documented vs. `[empirical]` Defaults

| Recognizer | Type | Public Properties & Defaults | Internal / Private Heuristics & Notes | Primary Sources |
| :--- | :--- | :--- | :--- | :--- |
| **`UILongPressGestureRecognizer`** | Continuous | `minimumPressDuration = 0.5` s `[documented]`<br>`allowableMovement = 10` pt `[documented]`<br>`numberOfTouchesRequired = 1` `[documented]`<br>`numberOfTapsRequired = 0` `[documented]` | Transitions to `.changed` whenever any finger moves after `.began`; transitions to `.ended` when **any** of the required fingers lifts. (`allowableMovement` is checked *before* `.began`.) | [`UILongPressGestureRecognizer`](https://developer.apple.com/documentation/uikit/uilongpressgesturerecognizer), [`minimumPressDuration`](https://developer.apple.com/documentation/uikit/uilongpressgesturerecognizer/minimumpressduration), [`allowableMovement`](https://developer.apple.com/documentation/uikit/uilongpressgesturerecognizer/allowablemovement), [`numberOfTouchesRequired`](https://developer.apple.com/documentation/uikit/uilongpressgesturerecognizer/numberoftouchesrequired) |
| **`UITapGestureRecognizer`** | Discrete | `numberOfTapsRequired = 1` `[documented]`<br>`numberOfTouchesRequired = 1` `[documented]`<br>`buttonMaskRequired` (primary button) | `location(in:)` returns the **first tap's location** for multi-tap and the **centroid** for multi-touch.<br>- Double-tap max interval: **`~0.35 s` (350 ms)** `[empirical]` (measured on iOS 5.1 via Instruments UI Automation: 0.34 s recognized as double tap, 0.35 s as two single taps).<br>- Single-tap max duration & single/double-tap allowable movement: `[closed-source / unverified]`. | [`UITapGestureRecognizer`](https://developer.apple.com/documentation/uikit/uitapgesturerecognizer), [Stack Overflow #10127887](https://stackoverflow.com/questions/10127887/uitapgesturerecognizer-timeout) |
| **`UIPanGestureRecognizer`** | Continuous | `minimumNumberOfTouches = 1` `[documented]`<br>`maximumNumberOfTouches = NSUIntegerMax` (`Int.max`) *(reset value confirmed in RNGH `RNPanHandler.m`)*<br>`allowedScrollTypesMask: UIScrollTypeMask` (enables mouse wheel / 2-finger trackpad scroll without disabling touch; default empty / `0` in RNGH reset) | Exposes `translation(in:)`, `setTranslation(_:in:)`, and `velocity(in:)` in **pt/s**. Ends when **all** fingers lift. Uses centroid across active touches.<br>- Drag hysteresis threshold: **`~10 pt`** `[empirical]` (not exposed in public UIKit API; matches SwiftUI's documented `DragGesture(minimumDistance: 10)`). | [`UIPanGestureRecognizer`](https://developer.apple.com/documentation/uikit/uipangesturerecognizer), [`minimumNumberOfTouches`](https://developer.apple.com/documentation/uikit/uipangesturerecognizer/minimumnumberoftouches), [`allowedScrollTypesMask`](https://developer.apple.com/documentation/uikit/uipangesturerecognizer/allowedscrolltypesmask) |
| **`UISwipeGestureRecognizer`** | Discrete | `direction = .right` `[documented]` (`up`, `down`, `left`, `right` bitmask)<br>`numberOfTouchesRequired = 1` `[documented]` | Apple docs verbatim: *"Swipes can be slow or fast. A slow swipe requires high directional precision but a small distance; a fast swipe requires low directional precision but a large distance."*<br>- Undocumented private properties `[empirical]` (not App Store-safe): `minimumPrimaryMovement`, `maximumPrimaryMovement`, `minimumSecondaryMovement`, `maximumSecondaryMovement`, `maximumDuration`, `rateOfMinimumMovementDecay`, `rateOfMaximumMovementDecay` — numeric defaults `[closed-source / unverified]`. | [`UISwipeGestureRecognizer`](https://developer.apple.com/documentation/uikit/uiswipegesturerecognizer), [`direction`](https://developer.apple.com/documentation/uikit/uiswipegesturerecognizer/direction-swift.property), [`Handling swipe gestures`](https://developer.apple.com/documentation/uikit/handling-swipe-gestures), [Stack Overflow #3115769](https://stackoverflow.com/questions/3115769/uiswipegesturerecognizer-swipe-distance) |
| **`UIPinchGestureRecognizer`** | Continuous (2 touches) | `scale: CGFloat` (relative to two touches in screen coordinates)<br>`velocity: CGFloat` (read-only, **scale factor / s**) | Focal point accessed via `location(in:)` (centroid of the 2 touches). Activation hysteresis threshold: `[closed-source / unverified]`. | [`UIPinchGestureRecognizer`](https://developer.apple.com/documentation/uikit/uipinchgesturerecognizer) |
| **`UIRotationGestureRecognizer`** | Continuous (2 touches) | `rotation: CGFloat` (**radians**, cumulative unless reset to `0.0`; setting resets `velocity`)<br>`velocity: CGFloat` (read-only, **radians / s**) | Focal point accessed via `location(in:)`. Activation angle hysteresis threshold: `[closed-source / unverified]`. Does not run simultaneously with `UIPinchGestureRecognizer` unless delegate permits it. | [`UIRotationGestureRecognizer`](https://developer.apple.com/documentation/uikit/uirotationgesturerecognizer), [`rotation`](https://developer.apple.com/documentation/uikit/uirotationgesturerecognizer/rotation) |
| **`UIScreenEdgePanGestureRecognizer`** | Continuous (`UIPanGestureRecognizer` subclass) | `edges: UIRectEdge` (top, left, bottom, right) | Strictly **ignores any touches beyond the first touch**. Exact activation edge-band width in points is `[closed-source / unverified]`. Also underpins `UINavigationController.interactivePopGestureRecognizer` (leading-edge back swipe). | [`UIScreenEdgePanGestureRecognizer`](https://developer.apple.com/documentation/uikit/uiscreenedgepangesturerecognizer), [`interactivePopGestureRecognizer`](https://developer.apple.com/documentation/uikit/uinavigationcontroller/interactivepopgesturerecognizer) |

### 2.5 System Gesture Gates & `preferredScreenEdgesDeferringSystemGestures`

On iOS and iPadOS, **system screen-edge gestures normally take priority over all app gesture recognizers** — including Control Center (top-right on Face ID iPhones / iPadOS), Notification Center (top), the Home indicator / App Switcher (bottom), leading-edge back navigation (`interactivePopGestureRecognizer`), and iPadOS multitasking / Dock / corner gestures ([HIG: Going Full Screen](https://developer.apple.com/design/human-interface-guidelines/going-full-screen), [`preferredScreenEdgesDeferringSystemGestures`](https://developer.apple.com/documentation/uikit/uiviewcontroller/preferredscreenedgesdeferringsystemgestures)).

- **System gesture deferral (two-swipe gate)**: Full-screen / immersive view controllers may override `preferredScreenEdgesDeferringSystemGestures: UIRectEdge` and invoke `setNeedsUpdateOfScreenEdgesDeferringSystemGestures()` when changing it (container controllers delegate via `childForScreenEdgesDeferringSystemGestures`). On deferred edges, the **first swipe** is delivered to the app's gesture recognizer (and wakes/brightens the Home indicator or shows a grabber tab); a **second swipe** immediately afterward invokes the OS gesture.
- **Home indicator auto-hide**: Controlled separately via `prefersHomeIndicatorAutoHidden` (`childForHomeIndicatorAutoHidden`); when hidden, Apple notes the Home indicator reappears upon interaction near the bottom edge so a single swipe still exits *unless* `preferredScreenEdgesDeferringSystemGestures` includes `.bottom`.

### 2.6 `UIScrollView` Mechanics & Physics

#### Touch Delay & Cancellation
- **`delaysContentTouches`** (`true` by default, [`delaysContentTouches`](https://developer.apple.com/documentation/uikit/uiscrollview/delayscontenttouches)): When a finger touches down inside a `UIScrollView`, it starts an internal disambiguation timer (**`~150 ms`** `[empirical]`, see [Stack Overflow #728014](https://stackoverflow.com/questions/728014/uiscrollview-paging-horizontally-scrolling-vertically) and [SproutCore `SC.Touch` docs](https://docs.sproutcore.com/symbols/SC.Touch.html)).
  - If the finger moves significantly before the timer fires, `UIScrollView` scrolls immediately and **never** forwards `touchesBegan` to the content subview.
  - If the timer expires without significant movement, the touch-down is delivered to the content subview for tracking/highlighting.
- **`canCancelContentTouches`** & **`touchesShouldCancel(in:)`** ([Apple Docs](https://developer.apple.com/documentation/uikit/uiscrollview/touchesshouldcancel(in:))): Once a content subview has started tracking a touch and the user then drags, `UIScrollView` calls `touchesShouldCancel(in:)` (if `canCancelContentTouches == true`).
  - **Default return value** `[documented]`: returns **`true`** if `view` is *not* a `UIControl` (scroll view cancels tracking and scrolls), and **`false`** if `view` *is* a `UIControl` (e.g., `UIButton`, `UISwitch`, `UISlider` — so dragging on a slider inside a scroll view doesn't immediately steal the drag).

#### Inertial Deceleration & WWDC 2018 Session 803 Projection Formula
[`UIScrollView.DecelerationRate`](https://developer.apple.com/documentation/uikit/uiscrollview) defines two official per-millisecond velocity retention multipliers `[documented]`:
- **`.normal` = `0.998`** per millisecond → 1-second retention $0.998^{1000} \approx \mathbf{0.135065}$ (confirmed verbatim in Flutter's [`BouncingScrollSimulation`](https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/widgets/scroll_simulation.dart), which passes `0.135` to `FrictionSimulation`), continuous decay constant $1000 \ln(0.998) \approx -2.002003\text{ s}^{-1}$, time constant $\tau \approx 0.4995\text{ s}$.
- **`.fast` = `0.99`** per millisecond → 1-second retention $0.99^{1000} \approx \mathbf{0.000043}$, continuous decay constant $1000 \ln(0.99) \approx -10.050336\text{ s}^{-1}$, time constant $\tau \approx 0.0995\text{ s}$.

In **WWDC 2018 Session 803 (*"Designing Fluid Interfaces"*)** ([PDF slides](https://devstreaming-cdn.apple.com/videos/wwdc/2018/803lpnlacvg2jsndx/803/803_designing_fluid_interfaces.pdf?dl=1), transcribed at [Break Free Graphics](https://www.breakfreegraphics.com/design-blog/building-fluid-interfaces/) and analyzed in [Medium: *Gestures in Fluid Interfaces*](https://medium.com/ios-os-x-development/gestures-in-fluid-interfaces-on-intent-and-projection-36d158db7395)), Apple presented the canonical **discrete geometric-series inertial projection formula**:

```swift
/// Distance traveled after decelerating to zero velocity at a constant rate.
/// `initialVelocity` is in points/second; `decelerationRate` is per millisecond (0.998 or 0.99).
func project(initialVelocity: CGFloat, decelerationRate: CGFloat) -> CGFloat {
    return (initialVelocity / 1000.0) * decelerationRate / (1.0 - decelerationRate)
}
```

**Mathematical derivation — discrete vs. continuous equivalence**:
- **Discrete (1 ms step geometric series)**: Assuming the scroll view multiplies velocity by $d$ each millisecond and sums displacements for $k = 1, 2, \dots, \infty$:
  $$s_{\text{discrete}} = \sum_{k=1}^{\infty} \frac{v_0}{1000}\, d^k = \frac{v_0}{1000} \cdot \frac{d}{1 - d}$$
- **Continuous exponential integral**: For continuous velocity decay $v(t) = v_0\, d^{1000 t}$ (with $t$ in seconds and $0 < d < 1$):
  $$s_{\text{continuous}} = \int_{0}^{\infty} v_0\, d^{1000 t}\, dt = -\frac{v_0}{1000 \ln(d)}$$
  *(Note: Some secondary blog analyses inadvertently wrote $d^{-1000t}$; because $0 < d < 1$, $\ln(d) < 0$, so the exponent is $+1000t$ and $-1/\ln(d) > 0$.)*

**Exact numerical comparison** (discrete WWDC formula vs. continuous integral, plus time $t_{50}$ until $|v(t)|$ falls to `50 pt/s`):

| Initial Velocity $v_0$ (pt/s) | Mode ($d$ per ms) | $s_{\text{discrete}}$ (pt) | $s_{\text{continuous}}$ (pt) | Relative Diff | $t$ to `50 pt/s` (s) |
| ---: | :--- | ---: | ---: | ---: | ---: |
| 500 | `.normal` (`0.998`) | 249.50 | 249.75 | 0.100% | 1.150 |
| 1,000 | `.normal` (`0.998`) | 499.00 | 499.50 | 0.100% | 1.496 |
| 2,000 | `.normal` (`0.998`) | 998.00 | 999.00 | 0.100% | 1.843 |
| 4,000 | `.normal` (`0.998`) | 1,996.00 | 1,998.00 | 0.100% | 2.189 |
| 8,000 | `.normal` (`0.998`) | 3,992.00 | 3,996.00 | 0.100% | 2.535 |
| 500 | `.fast` (`0.99`) | 49.50 | 49.75 | 0.502% | 0.229 |
| 1,000 | `.fast` (`0.99`) | 99.00 | 99.50 | 0.502% | 0.298 |
| 2,000 | `.fast` (`0.99`) | 198.00 | 199.00 | 0.502% | 0.367 |
| 4,000 | `.fast` (`0.99`) | 396.00 | 398.00 | 0.502% | 0.436 |
| 8,000 | `.fast` (`0.99`) | 792.00 | 795.99 | 0.502% | 0.505 |

#### Rubber-Band / Overscroll Damping Formula `[empirical]`
When dragging past `contentOffset` bounds, iOS applies a bounded hyperbolic damping curve (reverse-engineered from iOS 6 `UIScrollView` by Grant Paul / `@chpwn`; see [archived analysis gist](https://gist.github.com/originell/6961057), [holko.pl](https://holko.pl/2014/07/06/inertia-bouncing-rubber-banding-uikit-dynamics/), and [Medium: *How UIScrollView works*](https://medium.com/@esskeetit/how-uiscrollview-works-e418adc47060)):

$$b(x) = \left(1.0 - \frac{1.0}{\frac{x \cdot c}{d} + 1.0}\right) \cdot d = \frac{c \cdot d \cdot x}{d + c \cdot x}$$

where:
- $x \ge 0$ = raw finger distance dragged past the scroll edge (pt),
- $d > 0$ = viewport dimension along that axis (width or height, pt),
- $c = \mathbf{0.55}$ `[empirical]` = stiffness/resistance constant used by `UIScrollView` (asymptote $\lim_{x \to \infty} b(x) = d$; initial slope $\left.\frac{db}{dx}\right|_{x=0} = c = 0.55$).

**Exact WebKit delegation check**: In upstream WebKit ([`ScrollAnimationRubberBand.mm`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/mac/ScrollAnimationRubberBand.mm) and [`ScrollingEffectsController.mm`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/mac/ScrollingEffectsController.mm)), macOS WebKit delegates rubber-band rebound directly to closed-source AppKit SPI (`_NSElasticDeltaForTimeDelta` and `_NSElasticDeltaForReboundDelta` from `<pal/spi/mac/NSScrollViewSPI.h>`), while defining `scrollVelocityZeroingTimeout = 100_ms`, `rubberbandDirectionLockStretchRatio = 1`, and `rubberbandMinimumRequiredDeltaBeforeStretch = 10`. On iOS, `WKWebView` delegates scrolling and overscroll directly to `UIScrollView`.

**Exact differential relationship to Flutter's `BouncingScrollPhysics`**: Differentiating $b(x)$ and substituting the displayed overscroll fraction $u = b(x)/d$ (so $1 - u = \frac{1}{1 + cx/d}$) yields:

$$\frac{db}{dx} = \frac{c}{\left(1 + \frac{cx}{d}\right)^2} = c\,(1 - u)^2$$

Thus Flutter's `frictionFactor(u) = 0.52 * (1 - u)^2` (see Section 4.4) is the **exact differential form** of Apple's hyperbolic curve, integrated per pointer-move delta with $c = 0.52$ instead of $0.55$!

| Raw Pull $x$ (pt, for $d = 800\text{ pt}$) | iOS Rubber-Band $b(x)$, $c = 0.55$ (pt) | % of Viewport $d$ | Effective Ratio $b/x$ | Analytical $b(x)$ at Flutter $c = 0.52$ (pt) |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 0.00 | 0.00% | 0.550 (limit) | 0.00 |
| 50 | 26.59 | 3.32% | 0.532 | 25.18 |
| 100 | 51.46 | 6.43% | 0.515 | 48.83 |
| 200 | 96.70 | 12.09% | 0.484 | 92.04 |
| 400 | 172.55 | 21.57% | 0.431 | 165.08 |
| 800 | 283.87 | 35.48% | 0.355 | 273.68 |
| 1,600 | 419.05 | 52.38% | 0.262 | 407.84 |

#### iOS Scroll View Velocity Tracking `[empirical]`
Apple does not publish the exact release-velocity filter inside `UIScrollView` (which differs from `UIPanGestureRecognizer.velocity(in:)`, typically slowing down slightly at release). Flutter's reverse-engineered [`IOSScrollViewFlingVelocityTracker`](https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/gestures/velocity_tracker.dart) approximates `scrollViewWillEndDragging(_:withVelocity:targetContentOffset:)` using a **3-interval (4-sample) weighted average** of the most recent adjacent point-pair velocities ($v_0$ = newest interval, $v_{-1}$ = second newest, $v_{-2}$ = third newest):

$$v_{\text{iOS}} = 0.60\, v_{-2} + 0.35\, v_{-1} + 0.05\, v_0$$

Notice the **tiny weight (`0.05`) on the final touch-lift interval $v_0$** and heavy weight (`0.60`) on $v_{-2}$ — this suppresses the involuntary finger deceleration/lift-off artifact immediately before liftoff! (By contrast, Flutter's `MacOSScrollViewFlingVelocityTracker` weights $0.15\, v_{-2} + 0.65\, v_{-1} + 0.20\, v_0$; see Section 4.3.)

### 2.7 Touch Coalescing, Prediction & Hardware Scan Rates

When the digitizer captures touch samples faster than the app's display-frame delivery rate, UIKit delivers only the **most recent** `UITouch` per frame by default, storing intermediate captures inside the `UIEvent`:

- **Coalesced touches** — [`UIEvent.coalescedTouches(for:)`](https://developer.apple.com/documentation/uikit/getting-high-fidelity-input-with-coalesced-touches) `[documented]`:
  - Returns an array of **all** `UITouch` objects recorded since the previous event delivery, **including** the final delivered touch itself.
  - Example from Apple docs: on a 60 Hz frame delivery with a 240 Hz Apple Pencil, each delivered event contains **4 touch positions** (3 intermediate coalesced + 1 delivered).
  - Must be retrieved **immediately** during event handling; UIKit does not guarantee availability afterward.
- **Predicted touches** — [`UIEvent.predictedTouches(for:)`](https://developer.apple.com/documentation/uikit/minimizing-latency-with-predicted-touches) `[documented]`:
  - Returns temporary extrapolated future `UITouch` objects for latency-sensitive drawing (e.g., Apple's Speed Sketch sample, [`Leveraging touch input for drawing apps`](https://developer.apple.com/documentation/uikit/leveraging-touch-input-for-drawing-apps)). Apps **must** discard and overwrite predicted geometry on the next real touch delivery.
- **Estimated Apple Pencil properties** — [`Handling input from Apple Pencil`](https://developer.apple.com/documentation/uikit/handling-input-from-apple-pencil) `[documented]`: Because altitude, azimuth, and tip force arrive over a separate radio/link from capacitive position, UIKit may initially deliver estimated values and later update them asynchronously via `touchesEstimatedPropertiesUpdated(_:)`.
- **Verified hardware scan rates** (`[documented]` from Apple's [iOS Device Compatibility Reference — Displays](https://developer.apple.com/library/archive/documentation/DeviceInformation/Reference/iOSDeviceCompatibility/Displays/Displays.html) & [Apple Pencil docs](https://developer.apple.com/documentation/uikit/handling-input-from-apple-pencil)):
  - Legacy displays (e.g., iPhone 6, iPad Air 2, iPad mini 4): **60 Hz** finger touch sample rate.
  - iPad Pro (1st/2nd gen 9.7″, 10.5″, 12.9″ — including 120 Hz ProMotion): **120 Hz** finger touch sample rate, **240 Hz** Apple Pencil sample rate.
  - iPhone X and subsequent OLED/ProMotion iPhones: **120 Hz** finger touch scan rate (even on 60 Hz display models, yielding 2 coalesced touches per 60 Hz frame or 1 per 120 Hz ProMotion frame; note official modern per-model spec tables for newer iPhones are no longer kept in the archived Compatibility Reference).

### 2.8 SwiftUI Gesture Primitives & Documented Defaults

SwiftUI models gestures as immutable value types composed via `.gesture(_:)`, `.simultaneousGesture(_:)`, `.highPriorityGesture(_:)`, `SimultaneousGesture`, `SequenceGesture`, and `ExclusiveGesture`:

| SwiftUI Gesture | Initializer Signature & Verified Defaults | Availability / Notes | Primary Source |
| :--- | :--- | :--- | :--- |
| **`TapGesture`** | `init(count: Int = 1)` | Discrete; `SpatialTapGesture(count:coordinateSpace:)` adds tap location. | [`TapGesture`](https://developer.apple.com/documentation/swiftui/tapgesture) |
| **`LongPressGesture`** | `init(minimumDuration: Double = 0.5, maximumDistance: CGFloat = 10)` `[documented]` | `minimumDuration` in seconds; `maximumDistance` in **points**. Matches UIKit `UILongPressGestureRecognizer`. | [`LongPressGesture`](https://developer.apple.com/documentation/swiftui/longpressgesture), [`onLongPressGesture`](https://developer.apple.com/documentation/swiftui/view/onlongpressgesture(minimumduration:maximumdistance:inputkinds:perform:onpressingchanged:)) |
| **`DragGesture`** | `init(minimumDistance: CGFloat = 10, coordinateSpace: ...)` `[documented]` | `minimumDistance` in **points** (set to `0` for immediate press-down tracking). | [`DragGesture.init(minimumDistance:coordinateSpace:)`](https://developer.apple.com/documentation/swiftui/draggesture/init(minimumdistance:coordinatespace:)) |
| **`MagnifyGesture`** | `nonisolated init(minimumScaleDelta: CGFloat = 0.01)` `[documented]` | iOS 17.0+ / macOS 14.0+ (replaces deprecated `MagnificationGesture`). Starts once $|1 - \text{scale}| \ge 0.01$. | [`MagnifyGesture.init(minimumScaleDelta:)`](https://developer.apple.com/documentation/swiftui/magnifygesture/init(minimumscaledelta:)) |
| **`RotateGesture`** | `init(minimumAngleDelta: Angle = .degrees(1))` `[documented]` | iOS 17.0+ / macOS 14.0+ (replaces deprecated `RotationGesture`). Starts once $|\Delta\theta| \ge 1^\circ$. | [`RotateGesture.init(minimumAngleDelta:)`](https://developer.apple.com/documentation/swiftui/rotategesture/init(minimumangledelta:)?changes=_5,_5,_5,_5) |

### 2.9 iOS Accessibility: Touch Accommodations & Haptic Touch

- **Touch Accommodations** (*Settings → Accessibility → Touch → Touch Accommodations*; [Apple Support HT 102222](https://support.apple.com/en-us/102222), [iPhone User Guide](https://support.apple.com/guide/iphone/adjust-how-iphone-responds-to-your-touch-iph77bcdd132/ios)):
  - **Hold Duration**: Finger must remain touching the screen for the configured time before iOS registers the touch. Range: **`0.10 s – 4.00 s`**, step **`0.05 s`** ([CALL Scotland iPad Accessibility Guide](https://www.callscotland.org.uk/downloads/posters-and-leaflets/using-the-ipad-to-support-learners-with-physical-difficulties/), [The Speed of Touch](https://sustainablecomputing.net/2023/06/26/the-speed-of-touch/)). Displays a circular countdown indicator when set above **`0.3 s`**.
  - **Swipe Gestures**: Available when Hold Duration + Tap Assistance are enabled; allows executing swipes without waiting for the Hold Duration countdown once a configurable `Required Movement` distance is traversed.
  - **Ignore Repeat**: Collapses multiple involuntary touches within the configured window (**`0.10 s – 4.00 s`**) into a single touch.
  - **Tap Assistance**: Resolves touches that drift across the screen using either **Use Initial Touch Location** or **Use Final Touch Location**, governed by a **Tap Assistance Gesture Delay** timer (starts *after* Hold Duration finishes if both are enabled).
- **Haptic Touch Duration** (*Settings → Accessibility → Touch → Haptic Touch*):
  - Replaced pressure-sensitive 3D Touch starting with iPhone XR (2018) and all iPhone 11+ models.
  - Pre-iOS 17 offered two options: `Fast` and `Slow`. **iOS 17 (2023)** introduced a third option (`Fast`, `Default`, `Slow`), renaming the old iOS 16 `Fast` to `Default` ([9to5Mac, June 2023](https://9to5mac.com/2023/06/22/ios-17-fast-long-press-menu/)):
    - **`Fast`** (iOS 17+): **`~200 ms`** `[empirical]`
    - **`Default`** (iOS 17+, formerly iOS 16 `Fast`): **`~500 ms`** `[empirical]`
    - **`Slow`**: unchanged from iOS 16; exact millisecond value `[closed-source / unverified]`

---

## 3. Windows (`Win32`, `WM_POINTER*`, `Windows.UI.Input`, WinUI & `DirectManipulation`)

### 3.1 Win32 Core System Metrics & Mouse/Click Defaults

| Metric / API | Identifier / Registry Key | Default Value | Unit / Notes | Primary Source |
| :--- | :--- | :--- | :--- | :--- |
| Double-click max interval | `GetDoubleClickTime()` / `SetDoubleClickTime()` / `SPI_SETDOUBLECLICKTIME` (`0x0020`) | **`500 ms`** (max **`5000 ms`**) `[documented]` | Passing `0` to `SetDoubleClickTime` resets to `500 ms`. Values `> 5000 ms` are clamped to `5000 ms`. | [`GetDoubleClickTime`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getdoubleclicktime), [`SetDoubleClickTime`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setdoubleclicktime), [`SystemParametersInfoW`](https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/winuser/nf-winuser-systemparametersinfow.md) |
| Double-click bounding box | `SM_CXDOUBLECLK` (`36`) / `SM_CYDOUBLECLK` (`37`)<br>`SPI_SETDOUBLECLKWIDTH` (`0x001D`) / `HEIGHT` (`0x001E`)<br>`HKCU\Control Panel\Mouse\DoubleClick{Width,Height}` | **`4 px × 4 px`** `[documented]` (at 100% DPI) | Width/height of rectangle around first click inside which second click must land. `GetSystemMetrics` is DPI-unaware; use `GetSystemMetricsForDpi` for per-monitor DPI. | [`GetSystemMetrics`](https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/winuser/nf-winuser-getsystemmetrics.md), [Microsoft Windows Registry Guide](https://flylib.com/books/en/1.271.1.56/1/) |
| Mouse drag threshold | `SM_CXDRAG` (`68`) / `SM_CYDRAG` (`69`)<br>`SPI_SETDRAGWIDTH` (`0x004C`) / `HEIGHT` (`0x004D`)<br>`HKCU\Control Panel\Desktop\Drag{Width,Height}` | **`4 px`** on each side `[documented]` (at 100% DPI) | Pixels on either side of mouse-down point before a drag begins (negative values subtract left / add right). | [`GetSystemMetrics`](https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/winuser/nf-winuser-getsystemmetrics.md), [Microsoft Windows Registry Guide](https://flylib.com/books/en/1.271.1.56/1/) |
| Touch targets (Win 11 HIG) | Guidelines for touch targets | Min **`40 × 40 epx`** (or `32 epx` tall if `≥ 120 epx` wide); optimal **`44 × 44 epx`** with `≥ 4 epx` gap `[documented]` | Effective pixels (`epx`). | [Touch interactions — Windows apps](https://learn.microsoft.com/en-us/windows/apps/develop/input/touch-interactions) |

### 3.2 `WM_POINTER*` Unified Input Model & W3C Pointer Events Lineage

Introduced in Windows 8 ([Pointer Input Messages and Notifications](https://learn.microsoft.com/en-us/windows/win32/api/_inputmsg/)), the **`WM_POINTER*`** message family (`WM_POINTERDOWN`, `WM_POINTERUPDATE`, `WM_POINTERUP`, `WM_POINTERENTER`, `WM_POINTERLEAVE`, `WM_POINTERCAPTURECHANGED`, `WM_POINTERWHEEL`) unified touch, pen/stylus, touchpad, and (optionally via `EnableMouseInPointer`) mouse input under a single pointer-ID abstraction with per-pointer metadata (contact geometry, pressure, tilt/twist, and access to both predicted and unpredicted raw positions via `GetPointerInfo` / `GetUnpredictedMessagePos`).

**Direct ancestor of W3C Pointer Events**: Microsoft exposed this unified Windows 8 pointer model to the web in Internet Explorer 10 (initially prefixed `MSPointer*`) and formally submitted the **Pointer Events Specification** to the W3C as a Member Submission on **September 7, 2012** ([W3C Member Submission](https://www.w3.org/submissions/pointer-events/), [Submission Request 2012/03](https://www.w3.org/submissions/2012/03/), [W3C Pointer Events Level 2](https://www.w3.org/TR/pointerevents2/)). Concepts such as `pointerId`, `pointerType`, `pointercancel` (mirroring `WM_POINTERCAPTURECHANGED`), `setPointerCapture`, and `touch-action` descend directly from Windows 8 `WM_POINTER*` + DirectManipulation.

### 3.3 `GestureRecognizer`, Win32 Interaction Context & `DirectManipulation`

Windows layers gesture recognition across three closely related APIs:

1. **Win32 Interaction Context (`Ninput.dll`, `interactioncontext.h`)** ([Portal](https://learn.microsoft.com/en-us/windows/win32/input_intcontext/interaction-context-portal), [Reference](https://learn.microsoft.com/en-us/windows/win32/api/_input_intcontext/)):
   - Low-level C engine underlying Win32 and UWP gesture recognition; supports multiple independent per-element interaction contexts.
   - Notably uses **HIMETRIC** units (**`0.01 mm`**) for physical precision (with `CROSS_SLIDE_PARAMETER.distance` specified in DIPs).
2. **`Windows.UI.Input.GestureRecognizer` (UWP) / `Microsoft.UI.Input.GestureRecognizer` (WinUI 3 / Windows App SDK)** ([UWP API](https://learn.microsoft.com/en-us/uwp/api/windows.ui.input.gesturerecognizer?view=winrt-28000), [WinAppSDK API](https://learn.microsoft.com/en-us/windows/windows-app-sdk/api/winrt/microsoft.ui.input.gesturerecognizer?view=windows-app-sdk-2.0)):
   - App feeds pointer packets imperatively via `ProcessDownEvent`, `ProcessMoveEvents`, `ProcessUpEvent`, `ProcessInertia`, `ProcessMouseWheelEvent`, `CompleteGesture`, and `CanBeDoubleTap`.
   - Emits: `Tapped`, `RightTapped`, `Holding`, `Dragging` (**mouse and pen only**), `CrossSliding` (**single-axis pannable touch only**), `ManipulationStarted`, `ManipulationUpdated`, `ManipulationInertiaStarting`, and `ManipulationCompleted`.
   - **Slop subtraction**: By default, subtracts a small internal activation distance threshold from the initial manipulation delta to suppress jumpiness; setting the `ManipulationExact` flag disables this subtraction so raw displacement from touch-down is preserved.
3. **DirectManipulation** ([Portal](https://learn.microsoft.com/en-us/windows/win32/directmanipulation/direct-manipulation-portal), [Processing Input](https://learn.microsoft.com/en-us/windows/win32/directmanipulation/directmanipulation-processing-input-with-directmanipulation)):
   - **Off-thread, compositor-coupled** panning/zooming engine integrated directly with DirectComposition (keeping scroll/zoom at display refresh rate even when the UI thread is blocked — similar to Chromium's compositor-thread scrolling).
   - Supports an optional dedicated hit-test thread via `RegisterHitTestTarget`.
   - When DirectManipulation claims a touch contact for panning/zooming, the system transfers pointer capture off the UI thread and sends **`WM_POINTERCAPTURECHANGED`** to the app window. Performs both input and output prediction.

### 3.4 Cross-Slide Gesture (`CrossSlideThresholds`)

Windows defines **cross-slide** as a single-finger touch slide **perpendicular** to a single-axis pannable list/grid to perform inline item selection, speed-bump resistance, and drag-to-rearrange without requiring a timed long-press ([Guidelines for cross-slide](https://learn.microsoft.com/en-us/windows/apps/develop/input/guidelines-for-cross-slide)):

- **Directional cone**: Constrained to a **90° threshold area** perpendicular to the panning axis `[documented]`.
- **Initial disambiguation threshold**: **`2.7 mm`** (~10 px at target reference resolution) before select/drag activates, separating cross-slide from accidental tap jitter or axial panning `[documented]`.
- **`CrossSlideThresholds` struct** (WinRT [`Microsoft.UI.Input.CrossSlideThresholds`](https://github.com/MicrosoftDocs/winapps-winrt-api/blob/docs/microsoft.ui.input/crossslidethresholds.md); Win32 [`CROSS_SLIDE_PARAMETER`](https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/interactioncontext/ns-interactioncontext-cross_slide_parameter.md) & [`CROSS_SLIDE_THRESHOLD`](https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/interactioncontext/ne-interactioncontext-cross_slide_threshold.md)):
  - All four distances are measured in **DIPs** from the initial point of contact and are **disabled by default** until configured (`SetCrossSlideParametersInteractionContext` fails if enabled without specifying thresholds):
    1. `SelectionStart` (`CROSS_SLIDE_THRESHOLD_SELECT_START = 0`) — distance to enter item selection.
    2. `SpeedBumpStart` (`CROSS_SLIDE_THRESHOLD_SPEED_BUMP_START = 1`) — start of high-friction "speed bump" band separating selection from rearrange.
    3. `SpeedBumpEnd` (`CROSS_SLIDE_THRESHOLD_SPEED_BUMP_END = 2`) — end of speed bump.
    4. `RearrangeStart` (`CROSS_SLIDE_THRESHOLD_REARRANGE_START = 3`) — distance to initiate drag-and-drop reordering.
  - **Note on exact per-field defaults**: Microsoft does **not** publish fixed default millimeter/DIP values for these four fields in the `CrossSlideThresholds` or `CROSS_SLIDE_PARAMETER` API references (`[closed-source / unverified]` beyond the `2.7 mm` disambiguation guideline).
- **State enum (`CrossSlidingState`)**: `Started`, `Dragging`, `Selecting` (`2`), `SelectSpeedBumping` (`3`), `SpeedBumping` (`4`), `Rearranging` (`5`), `Completed`.

### 3.5 Touch Press-and-Hold for Right-Click & Visual Feedback

- **Interaction behavior**: By default on Windows touchscreens, holding a finger stationary performs press-and-hold, triggering a visual feedback outline (expanding/completed square on Windows 8–11 desktop, controlled via `SetWindowFeedbackSetting` / [`FEEDBACK_TYPE`](https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/winuser/ne-winuser-feedback_type.md) enum values `FEEDBACK_TOUCH_PRESSANDHOLD = 9` and `FEEDBACK_TOUCH_RIGHTTAP = 10`, plus `FEEDBACK_TOUCH_TAP = 7`, `FEEDBACK_TOUCH_DOUBLETAP = 8`, `FEEDBACK_PEN_PRESSANDHOLD = 5`, `FEEDBACK_GESTURE_PRESSANDTAP = 11`). Lifting after the hold completes emits a right-click (`RightTapped` / `WM_RBUTTONDOWN` + `WM_RBUTTONUP`).
- **Configuration registry keys**:
  - Touch: `HKCU\Software\Microsoft\Wisp\Touch\TouchMode_hold` (`1` = enabled [default], `0` = disabled; note some Windows 10 builds report needing value `3` to override Windows Ink behavior).
  - Pen: `HKCU\Software\Microsoft\Wisp\Pen\SysEventParameters\HoldMode` (`1` = on, `3` = off).
- **Timing & radius constants**: Exact default press-and-hold millisecond duration and allowed touch hold/drag radius are **`[closed-source / unverified]`** in current Microsoft Learn Win32/WinUI API documentation (Microsoft's touch guidelines intentionally avoid hard-coding timed interaction defaults and advise developers to favor direct manipulation over timed gestures; see [Touch interactions developer guide](https://learn.microsoft.com/en-us/windows/apps/develop/input/touch-developer-guide)).

---

## 4. Flutter Gesture Arena (`packages/flutter/lib/src/gestures/`)

Flutter implements its own complete, platform-independent gesture system in Dart, initially *"modeled after Android's `ViewConfiguration`"* (per the header comment in `constants.dart`).

### 4.1 Complete `constants.dart` Reference Table

Verified verbatim from [`packages/flutter/lib/src/gestures/constants.dart`](https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/gestures/constants.dart) (`f1b05b462f2c830950fa1a6c7531cd8cd7745b12`):

| Constant | Type | Exact Value | Unit | Notes / Exact Status from Source Comment |
| :--- | :--- | :--- | :--- | :--- |
| `kPressTimeout` | `Duration` | `Duration(milliseconds: 100)` | ms | Delay before `onTapDown` fires if there is any doubt the gesture is a tap. |
| `kHoverTapTimeout` | `Duration` | `Duration(milliseconds: 150)` | ms | Max down→up time for hover-tap *(currently NOT honored by `TapGestureRecognizer`; `TODO(ianh)` to remove or implement)*. |
| `kHoverTapSlop` | `double` | `20.0` | logical px | Max down→up distance for hover-tap *(currently NOT honored; `PrimaryPointerGestureRecognizer` uses `kTouchSlop`)*. |
| `kLongPressTimeout` | `Duration` | `Duration(milliseconds: 500)` | ms | Time before a long-press gesture attempts to win the arena. |
| `kDoubleTapTimeout` | `Duration` | `Duration(milliseconds: 300)` | ms | Max time from **start** of 1st tap to **start** of 2nd tap. Source notes: *"In Android, this is actually the time from the first's up event to the second's down event, according to the ViewConfiguration docs."* |
| `kDoubleTapMinTime` | `Duration` | `Duration(milliseconds: 40)` | ms | Min time from **end** of 1st tap to **start** of 2nd tap (bounce rejection). |
| `kDoubleTapTouchSlop` | `double` | `kTouchSlop` (**`18.0`**) | logical px | Max travel of 1st touch (and 2nd touch in `DoubleTapGestureRecognizer`) before failing double-tap. |
| `kDoubleTapSlop` | `double` | `100.0` | logical px | Max distance between initial position of 1st touch and initial position of 2nd touch. |
| `kZoomControlsTimeout` | `Duration` | `Duration(milliseconds: 3000)` | ms | Time map-like zoom controls remain displayed after last request. |
| `kTouchSlop` | `double` | **`18.0`** | logical px | Strict `>` check: `delta <= kTouchSlop` is NOT a drag; `delta > kTouchSlop` IS a drag. *(See Section 4.1.1.)* |
| `kPagingTouchSlop` | `double` | `kTouchSlop * 2.0` (**`36.0`**) | logical px | Currently unused (`PageView` uses regular drag gesture with `kTouchSlop`). |
| `kPanSlop` | `double` | `kTouchSlop * 2.0` (**`36.0`**) | logical px | Distance for 2D `PanGestureRecognizer` (via `computePanSlop`). |
| `kScaleSlop` | `double` | `kTouchSlop` (**`18.0`**) | logical px | Distance to recognize a scale gesture. |
| `kWindowTouchSlop` | `double` | `16.0` | logical px | Margin around dialogs/popups where taps don't dismiss *(not currently used)*. |
| `kMinFlingVelocity` | `double` | `50.0` | logical px/s | Minimum pointer velocity to trigger a fling gesture. |
| `kMaxFlingVelocity` | `double` | `8000.0` | logical px/s | Drag fling velocities are clipped to this value. *(Vector magnitude clamp — see Section 4.4.)* |
| `kJumpTapTimeout` | `Duration` | `Duration(milliseconds: 500)` | ms | Max time from start of 1st tap to start of 2nd tap in a jump-tap gesture *(not yet implemented)*. |
| `kPrecisePointerHitSlop` | `double` | `1.0` | logical px | Slop for precise pointers (`PointerDeviceKind.mouse`). |
| `kPrecisePointerPanSlop` | `double` | `kPrecisePointerHitSlop * 2.0` (**`2.0`**) | logical px | 2D pan slop for precise pointers (`PointerDeviceKind.mouse`). |
| `kPrecisePointerScaleSlop` | `double` | `kPrecisePointerHitSlop` (**`1.0`**) | logical px | Scale slop for precise pointers. |

#### 4.1.1 Why Flutter Chose `kTouchSlop = 18.0` (vs. Android `8 dp`)
Although Flutter's logical pixel shares Android's nominal `1/160 in` (`dp`) baseline and `constants.dart` was modeled after Android's `ViewConfiguration` (where `TOUCH_SLOP = 8 dp`), Flutter more than doubled it to **`18.0` logical px** (`~2.86 mm`, versus `~1.27 mm` for `8 dp`!). The verbatim comment in [`constants.dart`](https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/gestures/constants.dart#L59-L61) explains:

```dart
// This value was empirically derived. We started at 8.0 and increased it to
// 18.0 after getting complaints that it was too difficult to hit targets.
const double kTouchSlop = 18.0; // Logical pixels
```

**Important runtime override nuance** ([`events.dart` lines 2550–2561](https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/gestures/events.dart)):
- `computeHitSlop(PointerDeviceKind kind, DeviceGestureSettings? settings)` returns **`kPrecisePointerHitSlop` (`1.0`) ONLY for `PointerDeviceKind.mouse`**.
- For **`touch`, `stylus`, `invertedStylus`, `unknown`, AND `trackpad`**, it returns `settings?.touchSlop ?? kTouchSlop` — allowing platform embeddings (notably Android's `ViewConfiguration.getScaledTouchSlop()`) to inject the OS-native touch slop through `MediaQuery.gestureSettings`, while falling back to `18.0` when unset.

### 4.2 Gesture Arena Resolution Algorithm (`arena.dart` & `team.dart`)

Verified verbatim from [`packages/flutter/lib/src/gestures/arena.dart`](https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/gestures/arena.dart) and [`team.dart`](https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/gestures/team.dart):

Every active `pointer` ID receives an independent `_GestureArena` (`members`, `isOpen = true`, `isHeld = false`, `hasPendingSweep = false`, `eagerWinner = null`). Core invariant: ***"The first member to accept or the last member to not reject wins."*** Every `GestureArenaMember` receives **exactly one** call to either `acceptGesture(pointer)` or `rejectGesture(pointer)`.

```mermaid
flowchart TD
    A["PointerDownEvent: hit-test deepest -> root"] --> B["add(pointer, member) appends to state.members"]
    B --> C{"Did a member call resolve(accepted) while isOpen?"}
    C -- "Yes" --> D["state.eagerWinner ??= member"]
    C -- "No" --> E["Continue hit-test dispatch"]
    D --> E
    E --> F["close(pointer): state.isOpen = false"]
    F --> G{"_tryToResolveArena"}
    G -- "members.length == 1" --> H["scheduleMicrotask -> _resolveByDefault (accepts sole member)"]
    G -- "members.isEmpty" --> I["remove arena"]
    G -- "eagerWinner != null" --> J["_resolveInFavorOf(eagerWinner): reject all others, accept winner"]
    G -- "multiple, no eagerWinner" --> K["Open competition on PointerMoveEvent / timers"]
    K -- "member calls resolve(accepted)" --> L["_resolveInFavorOf(member)"]
    K -- "member calls resolve(rejected)" --> M["remove member, rejectGesture(member), re-run _tryToResolveArena"]
    K -- "PointerUpEvent -> sweep(pointer)" --> N{"state.isHeld?"}
    N -- "Yes" --> O["hasPendingSweep = true (wait for release)"]
    O -- "release(pointer)" --> P["isHeld = false -> call sweep(pointer)"]
    N -- "No" --> Q["remove arena; members.first (deepest child) wins; reject rest"]
```

Key method mechanics in `GestureArenaManager`:
1. **`add(pointer, member)`**: Opens the arena lazily (`putIfAbsent`), appends `member` in hit-test order (deepest child first), and returns a `GestureArenaEntry`. Asserts `state.isOpen`.
2. **`close(pointer)`**: Invoked after dispatching `PointerDownEvent`. Sets `isOpen = false` and runs `_tryToResolveArena`:
   - If `members.length == 1`: schedules a **microtask** (`scheduleMicrotask(() => _resolveByDefault(...))`) rather than resolving synchronously inside `close`.
   - If `members.isEmpty`: removes the arena.
   - If `eagerWinner != null` (first member to call `resolve(accepted)` while `isOpen` was still `true`): immediately calls `_resolveInFavorOf(pointer, state, eagerWinner)` — rejecting all other members *first*, then calling `eagerWinner.acceptGesture(pointer)`.
3. **`resolve(disposition)`** (on `GestureArenaEntry` → `GestureArenaManager._resolve`):
   - `GestureDisposition.accepted`: if `isOpen`, records `state.eagerWinner ??= member` (first eager claim sticks); if `!isOpen`, immediately calls `_resolveInFavorOf(pointer, state, member)`.
   - `GestureDisposition.rejected`: clears `eagerWinner` if it was this member, removes `member`, immediately calls `member.rejectGesture(pointer)`, and if `!isOpen`, calls `_tryToResolveArena`.
4. **`sweep(pointer)`**: Invoked after all processing for `PointerUpEvent` to break stalemates among passive recognizers:
   - If `state.isHeld` is `true`, sets `state.hasPendingSweep = true` and returns without resolving.
   - Otherwise removes the arena, calls **`state.members.first.acceptGesture(pointer)`** (note: `acceptGesture` is called *before* `rejectGesture` during `sweep`, whereas `_resolveInFavorOf` calls `rejectGesture` on losers *before* `acceptGesture` on the winner!), and calls `rejectGesture(pointer)` on indices `1..length-1`.
5. **`hold(pointer)` / `release(pointer)`**: Used by multi-tap recognizers (`DoubleTapGestureRecognizer`) to keep the arena alive past `PointerUpEvent` while waiting for `kDoubleTapTimeout` (300 ms). Calling `release(pointer)` clears `isHeld` and immediately invokes `sweep(pointer)` if `hasPendingSweep` was set.
6. **`GestureArenaTeam`** (`team.dart`): Bundles multiple recognizers behind a single `_CombiningGestureArenaMember` so they compete as one unit:
   - **Without a `captain`**: Once all external competitors leave, `_members[0]` automatically wins (e.g., `Slider` combines `HorizontalDragGestureRecognizer` + `TapGestureRecognizer` so drag doesn't wait to exit tap slop once no parent scroll view competes).
   - **With a `captain`**: When *any* team member calls `resolve(accepted)` or the team wins by default, **`captain`** receives `acceptGesture` and all other teammates receive `rejectGesture`.

### 4.3 Velocity Trackers: LSQ2 vs. iOS vs. macOS (`velocity_tracker.dart`)

Verified verbatim from [`packages/flutter/lib/src/gestures/velocity_tracker.dart`](https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/gestures/velocity_tracker.dart):

| Tracker Class | Algorithm | Buffer Size | Horizon / Min Samples | Stop Timeout | Exact Velocity Formula |
| :--- | :--- | ---: | :--- | ---: | :--- |
| **`VelocityTracker`** (default / Android-style) | **Degree-2 unweighted polynomial least squares (LSQ2)** (`LeastSquaresSolver(time, x, w).solve(2)` with `w[i] = 1.0`) | `_historySize = 20` | `_horizonMilliseconds = 100 ms`<br>`_minSampleSize = 3` | `_assumePointerMoveStoppedMilliseconds = 40 ms` | Fits $p(t) = c_0 + c_1 t + c_2 t^2$ with $t = -\text{age}_{\text{ms}}$ (so $t = 0$ is newest sample); returns $(c_{1,x} \times 1000,\; c_{1,y} \times 1000)$ px/s; `confidence = xFit.confidence * yFit.confidence`. Breaks backward scan if `age > 100 ms` OR inter-sample gap `delta > 40 ms`. |
| **`IOSScrollViewFlingVelocityTracker`** | 3-interval weighted average of adjacent velocities | `_sampleSize = 20` *(only newest 4 samples used for velocity; extra samples keep `offset` large enough for `isFlingGesture`)* | Up to 4 `_PointAtTime` points | `40 ms` (inherits `_assumePointerMoveStoppedMilliseconds`) | $v = \mathbf{0.60}\, v_{-2} + \mathbf{0.35}\, v_{-1} + \mathbf{0.05}\, v_0$<br>where $v_k = \frac{p_{i+k} - p_{i+k-1}}{\Delta t_{\text{ms}}} \times 1000$ (`Offset.zero` if either point is null or $\Delta t = 0$). `confidence = 1.0`. |
| **`MacOSScrollViewFlingVelocityTracker`** | 3-interval weighted average (subclass of iOS tracker) | `20` | Up to 4 `_PointAtTime` points | `40 ms` | $v = \mathbf{0.15}\, v_{-2} + \mathbf{0.65}\, v_{-1} + \mathbf{0.20}\, v_0$ |

> Note: All three trackers check `_sinceLastSample.elapsedMilliseconds > 40` via `GestureBinding.instance.samplingClock.stopwatch()` at `getVelocityEstimate()` time; if a finger pauses for >40 ms before lifting, they immediately return `Offset.zero`.

### 4.4 `BouncingScrollSimulation`, Overscroll Physics & Fling Clamp

- **`BouncingScrollSimulation`** ([`scroll_simulation.dart`](https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/widgets/scroll_simulation.dart)):
  - Models iOS ballistic inertia using `FrictionSimulation(0.135, position, velocity)` — comment: `// Taken from UIScrollView.decelerationRate (.normal = 0.998) // 0.998^1000 = ~0.135`.
  - When crossing `leadingExtent` or `trailingExtent`, switches to `ScrollSpringSimulation`, capping the velocity transferred into the overscroll spring at **`maxSpringTransferVelocity = 5000.0`** logical px/s.
- **`BouncingScrollPhysics.frictionFactor`** ([`scroll_physics.dart` lines 826–862](https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/widgets/scroll_physics.dart)):
  - `frictionFactor(overscrollFraction) = pow(1 - overscrollFraction, 2) * c`, where **`c = 0.52`** for `ScrollDecelerationRate.normal` and **`c = 0.26`** for `ScrollDecelerationRate.fast`.
  - When **tensioning** (pulling deeper past edge), evaluates `overscrollFraction = overscrollPast / viewportDimension`. When **easing** (sliding back toward bounds), evaluates `(overscrollPast - abs(offset)) / viewportDimension` (applying less resistance), or returns unscaled `offset` directly for `ScrollDecelerationRate.fast`.
- **Diagonal fling velocity clamping difference** ([Flutter Issue #120345](https://github.com/flutter/flutter/issues/120345)): Flutter clamps fling velocity by **Euclidean vector magnitude** (`kMaxFlingVelocity = 8000.0` lp/s), whereas Android's `VelocityTracker.computeCurrentVelocity(1000, maxVelocity)` clamps **each axis ($v_x, v_y$) independently**.

---

## 5. React Native Gesture Handler (`react-native-gesture-handler`)

### 5.1 Native UI-Thread Architecture & State Machine

Unlike React Native's legacy JS `PanResponder` (which bounces touch events asynchronously across the JS bridge), `react-native-gesture-handler` (RNGH) executes gesture recognition **synchronously on the native platform UI thread** ([About Handlers](https://docs.swmansion.com/react-native-gesture-handler/docs/1.x/about-handlers/)):
- Handlers do **not** create extra wrapper native views; they register into a native registry hooked directly into the underlying view (`UIGestureRecognizer` subclasses on Apple platforms; `GestureHandlerOrchestrator` + `MotionEvent` interception on Android).
- Recognition remains uninterrupted even when the JavaScript thread is stalled. When `react-native-reanimated` is installed, gesture callbacks are automatically **workletized** to run on the UI thread unless `runOnJS(true)` / `runOnJS: true` is configured ([`useTapGesture`](https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-tap-gesture/), [`usePanGesture`](https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-pan-gesture/)).
- **Composition / relations**: `Simultaneous` (`simultaneousWith`), `Exclusive` (`requireToFail` / `block`), and `Race` (`useCompetingGestures`).

**Six-state machine** ([States & Events docs](https://docs.swmansion.com/react-native-gesture-handler/docs/2.x/fundamentals/states-events/), numeric enum constants verified in [`GestureHandler.kt`](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/packages/react-native-gesture-handler/android/src/main/java/com/swmansion/gesturehandler/core/GestureHandler.kt)):

```mermaid
stateDiagram-v2
    [*] --> UNDETERMINED
    UNDETERMINED : "0 - UNDETERMINED"
    BEGAN : "2 - BEGAN"
    ACTIVE : "4 - ACTIVE"
    FAILED : "1 - FAILED"
    CANCELLED : "3 - CANCELLED"
    END : "5 - END"

    UNDETERMINED --> BEGAN : "touch down"
    BEGAN --> ACTIVE : "activation criteria met"
    BEGAN --> FAILED : "constraint violated / timeout"
    ACTIVE --> END : "gesture finished normally"
    ACTIVE --> CANCELLED : "interrupted / failed external relation"
    FAILED --> UNDETERMINED : "reset"
    CANCELLED --> UNDETERMINED : "reset"
    END --> UNDETERMINED : "reset"
```

### 5.2 Exact Native Handler Defaults (Android Kotlin vs. Apple ObjC)

Verified verbatim against `main` (`2.29.0`, commit `56b85271e28207ad03209cddf9059631395c3ae7`) and `v3.5.1`:

| Gesture | Parameter (v3 / v1–v2 key) | Android Default (`*.kt`) | Apple Default (`*.m`) | Notes & Source-vs-Docs Discrepancies |
| :--- | :--- | :--- | :--- | :--- |
| **Common** | `shouldCancelWhenOutside` | `true` for `Tap`, `LongPress`, `Native`; `false` otherwise | Same (`true` for `Tap`, `LongPress`) | `cancelsTouchesInView` (iOS) defaults to `true`; `cancelsJSResponder` defaults to `true`. |
| **Tap** | `numberOfTaps` | **`1`** | **`1`** | Custom `RNBetterTapGestureRecognizer` on iOS (does *not* wrap `UITapGestureRecognizer` so `maxDelay`/`maxDuration`/`maxDelta` are configurable!). Uses `dispatch_after` rather than `performSelector:afterDelay:` to avoid starvation in `UITrackingRunLoopMode` during sibling `UIScrollView` drags (issue `#3471`). |
| | `minPointers` | **`1`** | **`1`** | |
| | `maxDuration` (`maxDurationMs`) | **`500 ms`** | **`0.5 s` (`500 ms`)** | Max time a single tap may remain down. |
| | `maxDelay` (`maxDelayMs`) | **`200 ms`** (`DEFAULT_MAX_DELAY_MS`) | **`0.2 s` (`200 ms`)** (`defaultMaxDelay`) | **Docs discrepancy**: Verified **`200 ms`** in BOTH `main` (v2.29.0) and `v3.5.1` native code and v3 docs; legacy v2 docs page ([`tap-gesture`](https://docs.swmansion.com/react-native-gesture-handler/docs/legacy-gestures/tap-gesture/)) still reports `500 ms`. |
| | `maxDeltaX`, `maxDeltaY`, `maxDistance` (`maxDist`) | **Unbounded** (`Float.MIN_VALUE` sentinel) | **Unbounded** (`NAN`) | When configured, Android converts DIPs via `PixelUtil.toPixelFromDIP`. |
| **LongPress** | `minDuration` (`minDurationMs`) | **`500 ms`** | **`0.5 s` (`500 ms`)** | |
| | `maxDistance` (`maxDist`) | **`10 dp`** (`10f * density`) | **`10 pt`** (`allowableMovement`) | Matches UIKit / SwiftUI `10 pt`. |
| | `numberOfPointers` | **`1`** | **`1`** | |
| **Pan** | `minDistance` (`minDist`) | **`ViewConfiguration.scaledTouchSlop`** | **UIKit hysteresis** (`minDistSq = NAN` until custom criterion set) | Setting custom `minDist`, `activeOffset*`, or `minVelocity*` holds iOS recognizer in `.possible` until satisfied. |
| | `minPointers` / `maxPointers` | **`1`** / **`10`** | **`1`** / **`NSUIntegerMax`** | **Platform difference**: max pointers is `10` on Android vs `NSUIntegerMax` on iOS. |
| | `averageTouches` | **`false`** (latest/leading pointer) | Always centroid (UIKit default) | **Platform difference**: set `averageTouches: true` for cross-platform parity on multi-touch pans. |
| | `activateAfterLongPress` | **`0 ms`** (disabled) | `NAN` (disabled) | |
| | `allowedScrollTypesMask` | N/A | **`0`** (disabled) | iOS/iPadOS trackpad/wheel mask. |
| | `activeOffset{X,Y}`, `failOffset{X,Y}`, `minVelocity*` | Unset sentinels (`MAX_VALUE` / `MIN_VALUE`) | `NAN` | Android tracks velocity using **raw screen coordinates** (`offsetLocation(rawX - x, rawY - y)`) so moving the target view doesn't distort velocity! |
| **Fling** | `direction` | **`DIRECTION_RIGHT`** | **`DIRECTION_RIGHT`** | Discrete gesture. |
| | `numberOfPointers` | **`1`** | **`1`** | |
| | `maxDurationMs` / `minVelocity` / alignment cone | **`800 ms`** / **`2000 px/s`** / **`30°` cone** (`60°` diagonal) | iOS touch: wraps **`UISwipeGestureRecognizer`** (macOS mouse helper: `maxDuration = 1.0 s`, `minVelocity = 700`) | **Major platform difference**: iOS touch delegates to native `UISwipeGestureRecognizer` heuristics; Android implements custom velocity-vector + cone alignment from scratch! |
| **Pinch** | Scale detector | Custom copy of Android `ScaleGestureDetector`; `spanSlop = ViewConfiguration.scaledTouchSlop` | Wraps **`UIPinchGestureRecognizer`** | Android handler explicitly ignores `onScaleEnd` (source comment: *"ScaleGestureDetector thinks that when fingers are 27mm away that's a sufficiently good reason to trigger this method"*). |
| **Rotation** | Rotation detector | Custom `RotationGestureDetector` using `atan2` (radians, anchor centroid) | Wraps **`UIRotationGestureRecognizer`** | |

*Source files (commit `56b85271e28207ad03209cddf9059631395c3ae7`):*
- Android: [`TapGestureHandler.kt`](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/packages/react-native-gesture-handler/android/src/main/java/com/swmansion/gesturehandler/core/TapGestureHandler.kt), [`LongPressGestureHandler.kt`](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/packages/react-native-gesture-handler/android/src/main/java/com/swmansion/gesturehandler/core/LongPressGestureHandler.kt), [`PanGestureHandler.kt`](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/packages/react-native-gesture-handler/android/src/main/java/com/swmansion/gesturehandler/core/PanGestureHandler.kt), [`FlingGestureHandler.kt`](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/packages/react-native-gesture-handler/android/src/main/java/com/swmansion/gesturehandler/core/FlingGestureHandler.kt), [`PinchGestureHandler.kt`](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/packages/react-native-gesture-handler/android/src/main/java/com/swmansion/gesturehandler/core/PinchGestureHandler.kt), [`RotationGestureDetector.kt`](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/packages/react-native-gesture-handler/android/src/main/java/com/swmansion/gesturehandler/core/RotationGestureDetector.kt).
- Apple: [`RNTapHandler.m`](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/packages/react-native-gesture-handler/apple/Handlers/RNTapHandler.m), [`RNLongPressHandler.m`](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/packages/react-native-gesture-handler/apple/Handlers/RNLongPressHandler.m), [`RNPanHandler.m`](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/packages/react-native-gesture-handler/apple/Handlers/RNPanHandler.m), [`RNFlingHandler.m`](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/packages/react-native-gesture-handler/apple/Handlers/RNFlingHandler.m), [`RNPinchHandler.m`](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/packages/react-native-gesture-handler/apple/Handlers/RNPinchHandler.m), [`RNRotationHandler.m`](https://github.com/software-mansion/react-native-gesture-handler/blob/56b85271e28207ad03209cddf9059631395c3ae7/packages/react-native-gesture-handler/apple/Handlers/RNRotationHandler.m).

---

## 6. Linux `libinput` (Wayland / X11)

### 6.1 Architectural Boundary: Touchpads vs. Touchscreens & Kinetic Scrolling

- **Touchscreens**: `libinput` explicitly does **not** perform gesture recognition on touchscreens; raw multi-touch contact frames (`down`, `motion`, `up`, `cancel`, `frame`) are forwarded directly to the Wayland compositor / X server and client toolkits (GTK, Qt, Chromium, etc.) ([`libinput` Gestures docs](https://wayland.freedesktop.org/libinput/doc/latest/gestures.html)).
- **Kinetic scrolling**: Unlike the legacy `xf86-input-synaptics` X11 driver, `libinput` **does not synthesize inertial/kinetic scroll events**. Instead, it emits `libinput_event_pointer_get_axis_source()` (and zero-delta finger-lift stop notifications) so toolkits compute kinetic scrolling per widget — ensuring that moving the pointer onto another window or holding a modifier (`Ctrl`) mid-coast doesn't hijack zooming or scroll an unintended surface ([`libinput` FAQs](https://wayland.freedesktop.org/libinput/doc/latest/faqs.html)).
- **Physical units**: All spatial thresholds are expressed in **millimeters (`mm`)**, normalized using each device's kernel `ABS_MT_POSITION_{X,Y}` resolution (`units/mm`), making ergonomics hardware-independent across DPIs.

### 6.2 Tap-to-Click, Tap-and-Drag & Drag Lock (`src/evdev-mt-touchpad-tap.c`)

Verified verbatim from [`src/evdev-mt-touchpad-tap.c`](https://github.com/mix-mirror/libinput/blob/2b2ea5da28bfa79308980c97ddc68c954757b540/src/evdev-mt-touchpad-tap.c) (and [`tapping.html`](https://wayland.freedesktop.org/libinput/doc/latest/tapping.html)):

| Macro / Parameter | Exact Current Value | Historical Evolution / Semantics |
| :--- | :--- | :--- |
| `DEFAULT_TAP_TIMEOUT_PERIOD` | **`180 ms`** | Max duration a touch may remain down to qualify as a tap (1, 2, or 3 fingers; 4+ finger taps unsupported). |
| `DEFAULT_TAP_MOVE_THRESHOLD` | **`1.3 mm`** | Max Euclidean travel (`length_in_mm(mm) > 1.3`) before a touch ceases to be a tap. *Historically `3 mm` in early `libinput` ([2015 patch](https://lore.freedesktop.org/wayland-devel/55433768.9080603@redhat.com/t/)), tightened to `1.3 mm` in `libinput` 1.6.0.* |
| `DEFAULT_DRAG_TIMEOUT_PERIOD_BASE` | **`160 ms`** | Base window after tap release waiting for a second touch-down to begin tap-and-drag. *Historically a flat `500 ms` in 2015, now computed per finger count!* |
| `DEFAULT_DRAG_TIMEOUT_PERIOD_PERFINGER` | **`20 ms`** | `tp_tap_set_drag_timer` computes **`160 + 20 × nfingers_tapped` ms**: **180 ms** (1-finger), **200 ms** (2-finger), **220 ms** (3-finger). |
| `DEFAULT_DRAGLOCK_TIMEOUT_PERIOD` | **`300 ms`** | In `timeout` drag-lock mode, duration the virtual button remains held after lifting the drag finger before releasing. (`sticky` mode holds until an explicit tap; **auto drag-lock** also engages when lifting at the very edge of the touchpad.) |

- **Default policy**: Tap-to-click is **disabled by default** on most touchpads (commit `2219c12c3`) and enabled by default only on buttonless touch devices where tapping is the sole click mechanism. Button mapping defaults to **LRM** (1→left, 2→right, 3→middle; configurable to LMR). When tap-to-click is enabled, **tap-and-drag** is enabled by default on most devices (initial tap's finger count picks the button; the subsequent drag is always single-finger).

### 6.3 Multi-Finger Gestures: Hold, Swipe, Pinch & 3-Finger Drag (`src/evdev-mt-touchpad-gestures.c`)

Verified verbatim from [`src/evdev-mt-touchpad-gestures.c`](https://github.com/mix-mirror/libinput/blob/2b2ea5da28bfa79308980c97ddc68c954757b540/src/evdev-mt-touchpad-gestures.c) (and [`gestures.html`](https://wayland.freedesktop.org/libinput/doc/latest/gestures.html), [`drag-3fg.html`](https://wayland.freedesktop.org/libinput/doc/latest/drag-3fg.html)):

| Macro | Exact Value | Purpose |
| :--- | :--- | :--- |
| `DEFAULT_GESTURE_HOLD_TIMEOUT` | **`180 ms`** | Stationary wait before emitting a Hold gesture `begin` (1+ fingers; used to arrest kinetic scroll or trigger hold UI). States: `begin` → `end` or `end(cancelled)`. |
| `QUICK_GESTURE_HOLD_TIMEOUT` | **`40 ms`** | Shortened hold timeout when `tp_gesture_is_quick_hold(tp)` is true (e.g., when tapping is disabled or ambiguity with tap doesn't exist). |
| `DEFAULT_GESTURE_SWITCH_TIMEOUT` | **`100 ms`** | Grace window for finger-count transitions. *(A single active gesture cannot change finger count: adding/removing a finger cancels it and starts a new gesture.)* |
| `DEFAULT_GESTURE_SWIPE_TIMEOUT` | **`150 ms`** | Disambiguation timer for 3+ finger synchronous swipe gestures. |
| `DEFAULT_GESTURE_PINCH_TIMEOUT` | **`300 ms`** | Disambiguation timer for 2+ finger pinch gestures (reports relative scale distance *and* rotation angle simultaneously). |
| `DRAG_3FG_OR_SWIPE_TIMEOUT` | **`80 ms`** | Timer separating 3-finger drag from 3-finger swipe (introduced in `libinput` 1.31). |
| `HOLD_AND_MOTION_THRESHOLD` | **`0.5 mm`** | Movement threshold for `GESTURE_STATE_HOLD_AND_MOTION`. |
| `PINCH_DISAMBIGUATION_MOVE_THRESHOLD` | **`1.5 mm`** | Minimum finger travel to disambiguate 2-finger pinch vs. 2-finger scroll. |
| `DRAG_3FG_OR_SWIPE_MOVE_THRESHOLD` | **`5 mm`** | Movement threshold disambiguating 3-finger drag vs. 3-finger swipe. |

### 6.4 Palm Detection & Thumb Detection (`src/evdev-mt-touchpad.c` & `evdev-mt-touchpad-thumb.c`)

#### Seven-Method Palm Detection Hierarchy
Evaluated per touch frame ([`palm-detection.html`](https://wayland.freedesktop.org/libinput/doc/latest/palm-detection.html), [`src/evdev-mt-touchpad.c`](https://github.com/mix-mirror/libinput/blob/2b2ea5da28bfa79308980c97ddc68c954757b540/src/evdev-mt-touchpad.c)):

1. **Pressure (`PALM_PRESSURE`, non-releasable)**: Default threshold **`130`** (`default_palm_threshold = 130` in `tp_read_palm_pressure_prop`), overridable via `AttrPalmPressureThreshold` device quirk.
2. **Stylus/touch arbitration (`PALM_ARBITRATION`, non-releasable)**: Suppresses touchpad contacts while a paired stylus is in proximity.
3. **Disable-While-Typing (`PALM_TYPING`, releasable)**: Two-tier timeout after non-modifier keypresses (Ctrl/Alt/Shift/Fn excluded):
   - `DEFAULT_KEYBOARD_ACTIVITY_TIMEOUT_1` = **`200 ms`** (short)
   - `DEFAULT_KEYBOARD_ACTIVITY_TIMEOUT_2` = **`500 ms`** (long)
4. **TrackPoint activity (`PALM_TRACKPOINT`, releasable)**:
   - `DEFAULT_TRACKPOINT_ACTIVITY_TIMEOUT` = **`300 ms`**
   - `DEFAULT_TRACKPOINT_EVENT_TIMEOUT` = **`40 ms`**
5. **Firmware tool classification (`PALM_TOOL_PALM`)**: Kernel `ABS_MT_TOOL_TYPE == MT_TOOL_PALM` (follows firmware state).
6. **Touch contact size (`PALM_TOUCH_SIZE`, non-releasable)**: `ABS_MT_TOUCH_MAJOR` / minor exceeding `AttrPalmSizeThreshold` quirk.
7. **Edge exclusion zones (`PALM_EDGE`, releasable within `200 ms`)** — verbatim from `tp_init_palmdetect_edge`:
   - Enabled only on internal touchpads (or external combos below a TrackPoint keyboard) with **`width >= 70.0 mm`**; **explicitly disabled on Apple touchpads** (`QUIRK_MODEL_APPLE_TOUCHPAD` comment: *"Edge palm detection hurts more than it helps on Apple touchpads"*).
   - **Left & right edges**: **`min(8 mm, width × 0.08)`** (`8%` of width, capped at `8 mm` on each side).
   - **Top edge**: **`height × 0.05`** (`5%` of height), enabled only when `!has_topbuttons && height > 55 mm`.
   - **200 ms escape release** (`tp_palm_detect_move_out_of_edge`): If a touch starting in an edge zone exits the edge within **`PALM_TIMEOUT = 200 ms`** moving cleanly inward (side edges: `NE|E|SE|SW|W|NW`; top edge: `S|SE|SW`), `t->palm.state` resets to `PALM_NONE`.

#### Thumb Detection (`src/evdev-mt-touchpad-thumb.c`)
Verified verbatim from [`src/evdev-mt-touchpad-thumb.c`](https://github.com/mix-mirror/libinput/blob/2b2ea5da28bfa79308980c97ddc68c954757b540/src/evdev-mt-touchpad-thumb.c) (and [`touchpad-thumb-detection.html`](https://wayland.freedesktop.org/libinput/doc/latest/touchpad-thumb-detection.html)):
- Enabled **only on clickpads** (`tp->buttons.is_clickpad`) with **`height >= 50 mm`**.
- **Two-tier bottom zones**:
  - `upper_thumb_line = h * 0.85` (bottom **15%** of touchpad height — pressure/size-gated; *note the source comment reads "bottom 15mm", though the implementation calculates `h * 0.85`!*).
  - `lower_thumb_line = h * 0.92` (bottom **8%** of touchpad height — lingering/definitive zone; *comment reads "bottom 8mm"*).
- **Thresholds**:
  - `THUMB_TIMEOUT = 100 ms`
  - `THUMB_IGNORE_SPEED_THRESHOLD = 20 mm/s` (from `evdev-mt-touchpad.c`; touches with `speed.exceeded_count >= 10` break out of thumb jail and become normal fingers).
  - `SCROLL_MM_X = 35 mm`, `SCROLL_MM_Y = 25 mm`
  - Elongated-contact size check: `major > size_threshold && minor < size_threshold * 0.6` (using `AttrThumbSizeThreshold` / `AttrThumbPressureThreshold` quirks).
- **7-state FSM**: `THUMB_STATE_FINGER`, `JAILED`, `PINCH`, `SUPPRESSED`, `REVIVED`, `REVIVED_JAILED`, `DEAD`. Thumbs are excluded from multi-finger gestures/taps while still allowing single-finger cursor movement when appropriate.

### 6.5 Jitter Hysteresis & Elliptical Dead-Zone (`src/evdev.h` & `src/evdev-mt-touchpad.c`)

Verified verbatim from [`touchpad-jitter.html`](https://wayland.freedesktop.org/libinput/doc/latest/touchpad-jitter.html), [`tp_init_hysteresis`](https://github.com/mix-mirror/libinput/blob/2b2ea5da28bfa79308980c97ddc68c954757b540/src/evdev-mt-touchpad.c), and [`evdev_hysteresis`](https://github.com/mix-mirror/libinput/blob/2b2ea5da28bfa79308980c97ddc68c954757b540/src/evdev.h):

- **Activation**: On startup, `libinput` saves and zeroes kernel `ABS_MT_POSITION_{X,Y}` `fuzz` (`LIBINPUT_FUZZ_XX`) to avoid inconsistent kernel-side jumps.
  - If `fuzz > 0`: margin = `fuzz` units; hysteresis starts **`HYSTERESIS_STATE_ACTIVE`**.
  - If `fuzz == 0`: margin = **`resolution / 4`** (i.e., **`0.25 mm`** radius on each axis); starts **`HYSTERESIS_STATE_INACTIVE`** and **auto-enables** upon detecting a rapid right-left-right (`r_l_r`) oscillation wobble in `x_motion_history`.
  - Overridable via device quirk `AttrTouchpadHysteresis=0|1`.
- **Elliptical drag-center filter (`evdev_hysteresis`)**: Rather than a boxy per-axis dead-zone (which introduces axis-bias aliasing on diagonals), `libinput` drags an **ellipse of semi-axes $(a, b) = (\text{margin}_x, \text{margin}_y)$** centered at `center`:
  1. Compute normalized elliptical radius $r = \sqrt{\frac{\Delta x^2}{a^2} + \frac{\Delta y^2}{b^2}}$.
  2. If $r < 1.0$, suppress jitter and return `center` unchanged.
  3. Otherwise, let $d_{\text{finger}} = \sqrt{\Delta x^2 + \Delta y^2}$ and $d_{\text{margin}} = d_{\text{finger}} / r$; shift `center` to trail behind `in` by distance $d_{\text{margin}}$ along the finger gradient vector $(\Delta x, \Delta y)$:
     $$\text{result}_x = \text{in}_x - \operatorname{sgn}(\Delta x)\,\text{lag}_x, \qquad \text{result}_y = \text{in}_y - \operatorname{sgn}(\Delta y)\,\text{lag}_y$$
     so the ellipse slides smoothly whenever the finger exits its perimeter with zero sudden threshold jump!

---

## 7. Explicit Unverified & Closed-Source Gaps

| Platform | Constant / Parameter | Status | Reason / Closest Verified Proxy |
| :--- | :--- | :--- | :--- |
| **Apple UIKit** | `UITapGestureRecognizer` single-tap max duration, single-tap allowable movement, double-tap inter-tap max distance | `[closed-source / unverified]` | Private UIKit ivars; not published in Apple Developer Documentation. |
| **Apple UIKit** | `UITapGestureRecognizer` double-tap max interval (`~350 ms`) | `[empirical]` | Measured on iOS 5.1 (0.34 s pass / 0.35 s fail); may vary across iOS versions or assistive settings. |
| **Apple UIKit** | `UIPanGestureRecognizer` drag hysteresis (`~10 pt`) | `[empirical]` | Private UIKit constant; aligns with documented SwiftUI `DragGesture(minimumDistance: 10)`. |
| **Apple UIKit** | `UISwipeGestureRecognizer` numeric values of 7 private properties (`minimumPrimaryMovement`, `maximumDuration`, etc.) | `[closed-source / unverified]` | Property names exposed via runtime introspection; exact defaults undocumented and vary dynamically with speed/decay. |
| **Apple UIKit** | `UIPinchGestureRecognizer` & `UIRotationGestureRecognizer` activation thresholds | `[closed-source / unverified]` | Private UIKit constants; compare SwiftUI `MagnifyGesture(minimumScaleDelta: 0.01)` and `RotateGesture(minimumAngleDelta: .degrees(1))`. |
| **Apple UIKit** | `UIScreenEdgePanGestureRecognizer` activation edge-band width (pt) | `[closed-source / unverified]` | Not published by Apple. |
| **Apple UIKit** | `UIGestureRecognizer.requiresExclusiveTouchType` explicit default statement | Partially verified | Rendered Apple doc snippet describes `true`/`false` behavior without printing "default value is `true`" (historically `YES` since iOS 9.2). |
| **Apple UIKit** | `UIScrollView` `delaysContentTouches` timer (`~150 ms`), rubber-band `c = 0.55`, fling velocity weights (`0.60 / 0.35 / 0.05`) | `[empirical]` | Closed-source UIKit internals; WebKit macOS also delegates rubber-banding to private AppKit SPI `_NSElasticDeltaFor*`. |
| **Apple iOS** | Haptic Touch `Slow` exact duration (ms); `Fast` (`~200 ms`) & `Default` (`~500 ms`) | `Slow`: `[closed-source / unverified]`; `Fast`/`Default`: `[empirical]` | Apple does not publish exact millisecond timings for Haptic Touch presets. |
| **Windows** | `CrossSlideThresholds` per-field default/recommended DIP/mm values (`SelectionStart`, `SpeedBumpStart`, `SpeedBumpEnd`, `RearrangeStart`) | `[closed-source / unverified]` | Disabled by default in API; only the initial **`2.7 mm`** (~10 px) disambiguation threshold is officially documented. |
| **Windows** | Touch press-and-hold right-click default duration (ms) & touch drag slop radius | `[closed-source / unverified]` | Not published in Win32 `FEEDBACK_TYPE`, `InteractionContext`, or WinUI documentation (unlike mouse `GetDoubleClickTime = 500 ms` and `SM_CXDRAG = 4 px`). |

---

## 8. Primary References

### Apple iOS / iPadOS (UIKit, SwiftUI, WebKit, Accessibility)
- `UIGestureRecognizer`: https://developer.apple.com/documentation/uikit/uigesturerecognizer
- About the Gesture Recognizer State Machine: https://developer.apple.com/documentation/uikit/about-the-gesture-recognizer-state-machine
- `cancelsTouchesInView`: https://developer.apple.com/documentation/uikit/uigesturerecognizer/cancelstouchesinview
- `delaysTouchesBegan`: https://developer.apple.com/documentation/uikit/uigesturerecognizer/delaystouchesbegan
- `delaysTouchesEnded` (EN / CN): https://developer.apple.com/documentation/uikit/uigesturerecognizer/delaystouchesended ; https://developer.apple.com/cn/documentation/uikit/uigesturerecognizer/delaystouchesended
- `requiresExclusiveTouchType` & `allowedTouchTypes`: https://developer.apple.com/documentation/uikit/uigesturerecognizer/requiresexclusivetouchtype ; https://developer.apple.com/documentation/uikit/uigesturerecognizer/allowedtouchtypes
- `UIGestureRecognizerDelegate`: https://developer.apple.com/documentation/uikit/uigesturerecognizerdelegate
- `shouldRequireFailureOf`: https://developer.apple.com/documentation/uikit/uigesturerecognizerdelegate/gesturerecognizer(_:shouldrequirefailureof:)
- `shouldRecognizeSimultaneouslyWith`: https://developer.apple.com/documentation/uikit/uigesturerecognizerdelegate/gesturerecognizer(_:shouldrecognizesimultaneouslywith:)
- `UILongPressGestureRecognizer`: https://developer.apple.com/documentation/uikit/uilongpressgesturerecognizer (`minimumPressDuration`, `allowableMovement`, `numberOfTouchesRequired`)
- `UITapGestureRecognizer`: https://developer.apple.com/documentation/uikit/uitapgesturerecognizer
- `UIPanGestureRecognizer`: https://developer.apple.com/documentation/uikit/uipangesturerecognizer
- `UISwipeGestureRecognizer`: https://developer.apple.com/documentation/uikit/uiswipegesturerecognizer ; https://developer.apple.com/documentation/uikit/uiswipegesturerecognizer/direction-swift.property ; https://developer.apple.com/documentation/uikit/handling-swipe-gestures
- `UIPinchGestureRecognizer` & `UIRotationGestureRecognizer`: https://developer.apple.com/documentation/uikit/uipinchgesturerecognizer ; https://developer.apple.com/documentation/uikit/uirotationgesturerecognizer
- `UIScreenEdgePanGestureRecognizer` & `preferredScreenEdgesDeferringSystemGestures`: https://developer.apple.com/documentation/uikit/uiscreenedgepangesturerecognizer ; https://developer.apple.com/documentation/uikit/uiviewcontroller/preferredscreenedgesdeferringsystemgestures ; https://developer.apple.com/design/human-interface-guidelines/going-full-screen
- `UINavigationController.interactivePopGestureRecognizer`: https://developer.apple.com/documentation/uikit/uinavigationcontroller/interactivepopgesturerecognizer
- `UIScrollView`, `delaysContentTouches`, `touchesShouldCancel(in:)`: https://developer.apple.com/documentation/uikit/uiscrollview ; https://developer.apple.com/documentation/uikit/uiscrollview/delayscontenttouches ; https://developer.apple.com/documentation/uikit/uiscrollview/touchesshouldcancel(in:)
- WWDC 2018 Session 803 (*Designing Fluid Interfaces*) PDF & analyses: https://devstreaming-cdn.apple.com/videos/wwdc/2018/803lpnlacvg2jsndx/803/803_designing_fluid_interfaces.pdf?dl=1 ; https://www.breakfreegraphics.com/design-blog/building-fluid-interfaces/ ; https://medium.com/ios-os-x-development/gestures-in-fluid-interfaces-on-intent-and-projection-36d158db7395
- Rubber-band empirical analyses: https://gist.github.com/originell/6961057 ; https://holko.pl/2014/07/06/inertia-bouncing-rubber-banding-uikit-dynamics/ ; https://medium.com/@esskeetit/how-uiscrollview-works-e418adc47060
- WebKit macOS elastic scroll SPI delegation: https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/mac/ScrollAnimationRubberBand.mm ; https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/mac/ScrollingEffectsController.mm
- Coalesced, predicted & Apple Pencil touches: https://developer.apple.com/documentation/uikit/getting-high-fidelity-input-with-coalesced-touches ; https://developer.apple.com/documentation/uikit/minimizing-latency-with-predicted-touches ; https://developer.apple.com/documentation/uikit/handling-input-from-apple-pencil ; https://developer.apple.com/library/archive/documentation/DeviceInformation/Reference/iOSDeviceCompatibility/Displays/Displays.html
- SwiftUI gestures: https://developer.apple.com/documentation/swiftui/tapgesture ; https://developer.apple.com/documentation/swiftui/longpressgesture ; https://developer.apple.com/documentation/swiftui/draggesture/init(minimumdistance:coordinatespace:) ; https://developer.apple.com/documentation/swiftui/magnifygesture/init(minimumscaledelta:) ; https://developer.apple.com/documentation/swiftui/rotategesture/init(minimumangledelta:)?changes=_5,_5,_5,_5
- Touch Accommodations & Haptic Touch: https://support.apple.com/en-us/102222 ; https://support.apple.com/guide/iphone/adjust-how-iphone-responds-to-your-touch-iph77bcdd132/ios ; https://www.callscotland.org.uk/downloads/posters-and-leaflets/using-the-ipad-to-support-learners-with-physical-difficulties/ ; https://sustainablecomputing.net/2023/06/26/the-speed-of-touch/ ; https://9to5mac.com/2023/06/22/ios-17-fast-long-press-menu/
- Empirical UIKit notes: https://stackoverflow.com/questions/10127887/uitapgesturerecognizer-timeout ; https://stackoverflow.com/questions/3115769/uiswipegesturerecognizer-swipe-distance ; https://stackoverflow.com/questions/728014/uiscrollview-paging-horizontally-scrolling-vertically

### Windows
- `GetDoubleClickTime` / `SetDoubleClickTime`: https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getdoubleclicktime ; https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setdoubleclicktime
- `GetSystemMetrics` & `SystemParametersInfoW` (MicrosoftDocs `sdk-api`): https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getsystemmetrics ; https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/winuser/nf-winuser-getsystemmetrics.md ; https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/winuser/nf-winuser-systemparametersinfow.md
- `WM_POINTER*` & W3C Pointer Events lineage: https://learn.microsoft.com/en-us/windows/win32/api/_inputmsg/ ; https://www.w3.org/submissions/pointer-events/ ; https://www.w3.org/submissions/2012/03/ ; https://www.w3.org/TR/pointerevents2/
- `GestureRecognizer` (UWP & WinAppSDK): https://learn.microsoft.com/en-us/uwp/api/windows.ui.input.gesturerecognizer?view=winrt-28000 ; https://learn.microsoft.com/en-us/windows/windows-app-sdk/api/winrt/microsoft.ui.input.gesturerecognizer?view=windows-app-sdk-2.0
- Interaction Context & `CROSS_SLIDE_PARAMETER`: https://learn.microsoft.com/en-us/windows/win32/input_intcontext/interaction-context-portal ; https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/interactioncontext/ns-interactioncontext-cross_slide_parameter.md ; https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/interactioncontext/ne-interactioncontext-cross_slide_threshold.md
- DirectManipulation: https://learn.microsoft.com/en-us/windows/win32/directmanipulation/direct-manipulation-portal ; https://learn.microsoft.com/en-us/windows/win32/directmanipulation/directmanipulation-processing-input-with-directmanipulation
- Cross-slide & touch guidelines: https://learn.microsoft.com/en-us/windows/apps/develop/input/guidelines-for-cross-slide ; https://github.com/MicrosoftDocs/winapps-winrt-api/blob/docs/microsoft.ui.input/crossslidethresholds.md ; https://learn.microsoft.com/en-us/windows/apps/develop/input/touch-interactions ; https://learn.microsoft.com/en-us/windows/apps/develop/input/touch-developer-guide
- `FEEDBACK_TYPE`: https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/winuser/ne-winuser-feedback_type.md

### Flutter
- `constants.dart`: https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/gestures/constants.dart
- `arena.dart` & `team.dart`: https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/gestures/arena.dart ; https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/gestures/team.dart
- `velocity_tracker.dart`: https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/gestures/velocity_tracker.dart
- `events.dart` (`computeHitSlop`): https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/gestures/events.dart
- `scroll_simulation.dart` & `scroll_physics.dart`: https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/widgets/scroll_simulation.dart ; https://github.com/flutter/flutter/blob/f1b05b462f2c830950fa1a6c7531cd8cd7745b12/packages/flutter/lib/src/widgets/scroll_physics.dart
- Diagonal fling clamp issue: https://github.com/flutter/flutter/issues/120345

### React Native Gesture Handler
- Official docs: https://docs.swmansion.com/react-native-gesture-handler/docs/1.x/about-handlers/ ; https://docs.swmansion.com/react-native-gesture-handler/docs/2.x/fundamentals/states-events/ ; https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-tap-gesture/ ; https://docs.swmansion.com/react-native-gesture-handler/docs/legacy-gestures/tap-gesture/ ; https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-long-press-gesture/ ; https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-pan-gesture/
- Upstream repo (`main` `56b85271e28207ad03209cddf9059631395c3ae7` & tag `v3.5.1`): https://github.com/software-mansion/react-native-gesture-handler

### Linux `libinput`
- Official documentation: https://wayland.freedesktop.org/libinput/doc/latest/tapping.html ; https://wayland.freedesktop.org/libinput/doc/latest/gestures.html ; https://wayland.freedesktop.org/libinput/doc/latest/drag-3fg.html ; https://wayland.freedesktop.org/libinput/doc/latest/palm-detection.html ; https://wayland.freedesktop.org/libinput/doc/latest/touchpad-thumb-detection.html ; https://wayland.freedesktop.org/libinput/doc/latest/touchpad-jitter.html ; https://wayland.freedesktop.org/libinput/doc/latest/faqs.html
- C source (commit `2b2ea5da28bfa79308980c97ddc68c954757b540`):
  - `src/evdev-mt-touchpad-tap.c`: https://github.com/mix-mirror/libinput/blob/2b2ea5da28bfa79308980c97ddc68c954757b540/src/evdev-mt-touchpad-tap.c
  - `src/evdev-mt-touchpad-gestures.c`: https://github.com/mix-mirror/libinput/blob/2b2ea5da28bfa79308980c97ddc68c954757b540/src/evdev-mt-touchpad-gestures.c
  - `src/evdev-mt-touchpad.c`: https://github.com/mix-mirror/libinput/blob/2b2ea5da28bfa79308980c97ddc68c954757b540/src/evdev-mt-touchpad.c
  - `src/evdev-mt-touchpad-thumb.c`: https://github.com/mix-mirror/libinput/blob/2b2ea5da28bfa79308980c97ddc68c954757b540/src/evdev-mt-touchpad-thumb.c
  - `src/evdev.h`: https://github.com/mix-mirror/libinput/blob/2b2ea5da28bfa79308980c97ddc68c954757b540/src/evdev.h
- Historical 2015 tap/drag timeout patch: https://lore.freedesktop.org/wayland-devel/55433768.9080603@redhat.com/t/

---

**Navigation:** [← Ch. 06: Linux evdev Multi-Touch & Extended AOSP Systems](06_linux_evdev_and_aosp_systems.md) | [Master Index](../README.md) | [Ch. 08: Apple Darwin, IOKit, ProMotion, Haptics, AppKit & visionOS →](08_apple_darwin_iokit_deep_internals.md)
