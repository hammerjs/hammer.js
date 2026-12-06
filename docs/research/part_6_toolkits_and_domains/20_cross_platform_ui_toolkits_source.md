<!-- Part 6 · UI Toolkits & Specialized Domains | Chapter 20 | Internal Section Prefix: §21 -->
> **Part 6 · UI Toolkits & Specialized Domains · Chapter 20** *(Internal section prefix: `§21`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 21 — Open-Source UI Toolkits, Embedded RTOS & Game Engine Gesture Source Audit

Outside the dominant mobile OS vendors and web browsers (covered in Sections 1–3, 10–12, and 15–17), millions of production touch interfaces run on cross-platform native toolkits, Linux desktop stacks, microcontroller graphics libraries, and real-time game engines. Inspecting their upstream source code side by side exposes a striking spectrum of architectural philosophies—from Qt 6's bilateral grab-permission bitmasks and GTK 4's monotonic three-state sequence lattice with analytical ODE scrolling, down to LVGL's strictly integer Q9-weighted polling loop designed for 32-bit microcontrollers without an FPU, and game engines (`Godot 4`, `Unity`) where touch events bypass desktop widget trees altogether in favor of frame-rate-coupled loops and raw physical pixels.

Every constant, enum value, equation, and source excerpt in this section is verified directly from upstream source trees pinned to the exact Git commits listed below. Cross-reference rows in [§21.6](#216-master-cross-toolkit-comparison-table) align with Sections 1, 2, 3, and 17 of this manual.

### Pinned Upstream Repository Snapshot

| Toolkit / Engine | GitHub Repository | Branch | Version at Commit | Exact Pinned Commit SHA | Primary Language | Coordinate Unit |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Qt 6 (Base / Gui / QPA)** | [`qt/qtbase`](https://github.com/qt/qtbase) | `dev` | `6.13.0-alpha1` | [`0410419a4a9c895888174f484159495616d2f9e4`](https://github.com/qt/qtbase/commit/0410419a4a9c895888174f484159495616d2f9e4) | C++ / Obj-C++ | Device-independent logical `px` (via `QHighDpi`) |
| **Qt 6 (Qt Quick / QML)** | [`qt/qtdeclarative`](https://github.com/qt/qtdeclarative) | `dev` | `6.13.0-alpha1` | [`2459ddab0d7e9614b26d8568210368f24d784bbb`](https://github.com/qt/qtdeclarative/commit/2459ddab0d7e9614b26d8568210368f24d784bbb) | C++ | Device-independent scene / item `px` |
| **GTK 4** | [`GNOME/gtk`](https://github.com/GNOME/gtk) | `main` | `4.25.2` | [`e64640ba6e86053bdd5fd562e57fdca78c2cf612`](https://github.com/GNOME/gtk/commit/e64640ba6e86053bdd5fd562e57fdca78c2cf612) | C (GNU11) | Logical surface / widget `px` (fractional scale via GDK) |
| **LVGL** | [`lvgl/lvgl`](https://github.com/lvgl/lvgl) | `master` | `10.0.0-dev` | [`ddf73f1159664439613b8a9d2c18e3c25e607869`](https://github.com/lvgl/lvgl/commit/ddf73f1159664439613b8a9d2c18e3c25e607869) | C | Raw framebuffer `px` (`int32_t`) |
| **Godot 4** | [`godotengine/godot`](https://github.com/godotengine/godot) | `master` | `4.8.0-rc` | [`5ba7e0ac415f3c73859c42241a0c4c174f7d29a1`](https://github.com/godotengine/godot/commit/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1) | C++ / Obj-C++ / Kotlin | Viewport `px` (plus `screen_relative` / `screen_velocity`) |
| **Unity Input System** | [`Unity-Technologies/InputSystem`](https://github.com/Unity-Technologies/InputSystem) | `develop` | `1.20.3` (Unity 6000.0) | [`2fdaceac36f14640cfd84705f6a1066ea8fcc1a8`](https://github.com/Unity-Technologies/InputSystem/commit/2fdaceac36f14640cfd84705f6a1066ea8fcc1a8) | C# | Raw physical screen `px` |
| **Unity uGUI** | [`Unity-Technologies/uGUI`](https://github.com/Unity-Technologies/uGUI) | `main` | `7.1.0` | [`3f3cc29177deb7d252fd3abfe523611b2454853b`](https://github.com/Unity-Technologies/uGUI/commit/3f3cc29177deb7d252fd3abfe523611b2454853b) | C# | Raw screen `px` (Canvas `CanvasScaler` does **not** scale `EventSystem.pixelDragThreshold`) |
| **Unity C# Reference** | [`Unity-Technologies/UnityCsReference`](https://github.com/Unity-Technologies/UnityCsReference) | `master` | snapshot | [`8e8c216c04ca7eea8b7433e800926be39317fd4d`](https://github.com/Unity-Technologies/UnityCsReference/commit/8e8c216c04ca7eea8b7433e800926be39317fd4d) | C# | UI Toolkit panel coordinates |
| **Avalonia UI** | [`AvaloniaUI/Avalonia`](https://github.com/AvaloniaUI/Avalonia) | `main` | `12.3.999` | [`b90a75d728a5e5714e561e52f000a66ff251bc41`](https://github.com/AvaloniaUI/Avalonia/commit/b90a75d728a5e5714e561e52f000a66ff251bc41) | C# | Device-independent `px` (`1/96 in` nominal DIP) |
| **Kivy** | [`kivy/kivy`](https://github.com/kivy/kivy) | `master` | `3.0.0.dev0` | [`68f325d119d9bbf2f9a2cfb8cd34eb6f42869e81`](https://github.com/kivy/kivy/commit/68f325d119d9bbf2f9a2cfb8cd34eb6f42869e81) | Python | `sp`/`dp` in `ScrollView`; **normalized `[0, 1]` screen coords** in `postproc` |

---

## 21.1 Qt 6 (`qt/qtbase` & `qt/qtdeclarative`)

Qt 6 unifies mouse, touch, and stylus input inside `QtGui` (`QEventPoint` + `QPointerEvent`) and introduces a declarative, composable gesture layer in Qt Quick (`QQuickPointerHandler` subclasses) that operates alongside legacy `QQuickItem` event handlers such as `QQuickFlickable` and `MouseArea`.

### 21.1.1 `QStyleHints` Resolution Chain & Hardcoded Defaults

Every gesture timing and distance hint exposed by [`QStyleHints`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qstylehints.cpp#L96-L750) resolves through a four-tier fallback hierarchy:

1. **Runtime programmatic override** stored in `QStyleHintsPrivate` (e.g., `d->m_startDragDistance >= 0`, `d->m_wheelScrollLines > 0`).
2. **Active `QPlatformTheme::themeHint(ThemeHint)`** provided by the desktop/OS theme plugin (`android`, `ios`, `windows`, `cocoa`, `gtk3`, `kde`, `xdgdesktopportal`, `ohos`).
3. **Active `QPlatformIntegration::styleHint(StyleHint)`** (for hints mapped across both enums in [`qplatformtheme.cpp#L588-L607`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L588-L607) — note **`TouchDoubleTapDistance` only queries `QPlatformTheme::TouchDoubleTapDistance`**, bypassing `QPlatformIntegration::styleHint()`, per [`qstylehints.cpp#L124-L130`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qstylehints.cpp#L124-L130)!).
4. **`QPlatformTheme::defaultThemeHint(ThemeHint)`** fallback in [`qplatformtheme.cpp#L610-L734`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L610-L734) (also called by base [`QPlatformIntegration::styleHint()`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformintegration.cpp#L400-L460)).

| `QStyleHints` Property / `QPlatformTheme::ThemeHint` | Default Value | Unit | Env Variable Override | Source Reference |
| :--- | :--- | :--- | :--- | :--- |
| `startDragDistance` (`StartDragDistance`) | **`10`** | logical `px` | None | [`qplatformtheme.cpp#L621-L622`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L621-L622) |
| `startDragTime` (`StartDragTime`) | **`500`** | `ms` | None | [`qplatformtheme.cpp#L623-L624`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L623-L624) |
| `startDragVelocity` (`StartDragVelocity`) | **`0`** *(no limit)* | `px/s` | None | [`qplatformtheme.cpp#L629-L630`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L629-L630) |
| `mouseDoubleClickInterval` (`MouseDoubleClickInterval`) | **`400`** | `ms` | None | [`qplatformtheme.cpp#L619-L620`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L619-L620) |
| `mouseDoubleClickDistance` (`MouseDoubleClickDistance`) | **`5`** | logical `px` | `QT_DBL_CLICK_DIST` | [`qplatformtheme.cpp#L677-L682`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L677-L682) |
| `touchDoubleTapDistance` (`TouchDoubleTapDistance`) | **`10`** *(`2 × defaultThemeHint(MouseDoubleClickDistance)`)* | logical `px` | `QT_DBL_TAP_DIST` | [`qplatformtheme.cpp#L685-L692`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L685-L692) |
| `mousePressAndHoldInterval` (`MousePressAndHoldInterval`) | **`800`** | `ms` | None | [`qplatformtheme.cpp#L675-L676`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L675-L676) |
| `wheelScrollLines` (`WheelScrollLines`) | **`3`** | lines | None | [`qplatformtheme.cpp#L683-L684`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L683-L684) |
| `mouseQuickSelectionThreshold` (`MouseQuickSelectionThreshold`) | **`10`** | logical `px` | None | [`qplatformtheme.cpp#L693-L694`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L693-L694) |
| `FlickStartDistance` *(QPA hint, not on `QStyleHints`)* | **`15`** | logical `px` | None | [`qplatformtheme.cpp#L705-L706`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L705-L706) |
| `FlickMaximumVelocity` *(QPA hint)* | **`2500`** | `px/s` | None | [`qplatformtheme.cpp#L707-L708`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L707-L708) |
| `FlickDeceleration` *(QPA hint)* | **`1500`** | `px/s²` | None | [`qplatformtheme.cpp#L709-L710`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L709-L710) |
| `ScrollSingleStepDistance` *(QPA hint)* | **`20`** | logical `px` | None | [`qplatformtheme.cpp#L725-L726`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L725-L726) |

> [!WARNING]
> **Subtle `TouchDoubleTapDistance` Derivation Bug:** Notice [`qplatformtheme.cpp#L690`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qplatformtheme.cpp#L690) calls the *static* `defaultThemeHint(MouseDoubleClickDistance) * 2`—**not** the polymorphic platform theme's `themeHint(MouseDoubleClickDistance) * 2`. Consequently, even on Android where `QAndroidPlatformTheme` overrides `MouseDoubleClickDistance` to `0.15 × physicalDotsPerInch` (`~69 px` at 460 ppi!), `touchDoubleTapDistance()` silently falls back to **`10 px`** unless `QT_DBL_TAP_DIST` or `QT_DBL_CLICK_DIST` is exported! Moreover, Qt's default `mousePressAndHoldInterval` of **`800 ms`** is **1.6× slower than iOS/GTK/Flutter (`500 ms`) and 2× slower than Android AOSP (`400 ms`)**.

### 21.1.2 Platform Theme & Integration Overrides Matrix

Inspecting every major QPA plugin in `qt/qtbase` reveals that far fewer gesture hints are actually wired to native OS settings than developers commonly assume:

| Platform / QPA Plugin | `StartDragDistance` | `StartDragTime` | `MouseDoubleClickInterval` | `MouseDoubleClickDistance` | `TouchDoubleTapDistance` | `MousePressAndHoldInterval` | `WheelScrollLines` | `Flick*` Hints | Source |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Android** (`QAndroidPlatformTheme` / `Integration`) | *default (`10`)* | *default (`500`)* | *default (`400`)* | `max(env, qRound(physicalDPI * 0.15))` *(3.81 mm; e.g. `69` at 460 ppi; env: `QT_ANDROID_MINIMUM_MOUSE_DOUBLE_CLICK_DISTANCE`)* | *default (`10`!)* | *default (`800`!)* | *default (`3`)* | *defaults* | [`qandroidplatformtheme.cpp#L619-L643`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platforms/android/qandroidplatformtheme.cpp#L619-L643), [`qandroidplatformintegration.cpp#L496-L506`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platforms/android/qandroidplatformintegration.cpp#L496-L506) |
| **iOS / visionOS** (`QIOSTheme` / `QIOSIntegration`) | *default (`10`)* | **`300 ms`** | *default (`400`)* | *default (`5`)* | *default (`10`)* | *default (`800`!)* | *default (`3`)* | *defaults* | [`qiosintegration.mm#L244-L260`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platforms/ios/qiosintegration.mm#L244-L260), [`qiostheme.mm#L149-L161`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platforms/ios/qiostheme.mm#L149-L161) |
| **Windows** (`QWindowsTheme` / `QWindowsIntegration`) | *default (`10` — `// Not implemented`!)* | *default (`500` — `// Not implemented`!)* | **`GetDoubleClickTime()`** *(Win32 default `500 ms`)* | **`GetSystemMetrics(SM_CXDOUBLECLK)`** *(Win32 default `4 px`)* | *default (`10`)* | *default (`800`)* | **`SPI_GETWHEELSCROLLLINES`** *(fallback `3`; ignores `DWORD(-1)` page mode)* | *defaults* | [`qwindowstheme.cpp#L635-L644`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platforms/windows/qwindowstheme.cpp#L635-L644), [`qwindowsintegration.cpp#L521-L533`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platforms/windows/qwindowsintegration.cpp#L521-L533) |
| **macOS** (`QCocoaTheme` / `QCocoaIntegration`) | *default (`10`)* | *default (`500`)* | **`NSEvent.doubleClickInterval * 1000`** | *default (`5`)* | *default (`10`)* | **`NSPressGestureRecognizer.minimumPressDuration * 1000`** *(cached `static const`, `NSTouchTypeMaskDirect`, default `500 ms`)* | *default (`3`)* | *defaults* | [`qcocoatheme.mm#L463-L477`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platforms/cocoa/qcocoatheme.mm#L463-L477) |
| **Wayland** (`QWaylandIntegration`) | Delegates to `QGenericUnixTheme` (`gtk3` / `kde` / `xdgdesktopportal` → base theme) | Delegates | Delegates | Delegates | *default (`10`)* | Delegates | Delegates | *defaults* | [`qwaylandintegration.cpp#L249-L310`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platforms/wayland/qwaylandintegration.cpp#L249-L310), [`qxdgdesktopportaltheme.cpp#L241-L245`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platformthemes/xdgdesktopportal/qxdgdesktopportaltheme.cpp#L241-L245) |
| **Linux GTK3 Theme** (`QGtk3Theme`) | `gtk-dnd-drag-threshold` *(`8`)* | *default (`500`)* | `gtk-double-click-time` *(`400`)* | `gtk-double-click-distance` *(`5`)* | *default (`10`)* | `gtk-long-press-time` *(`500`)* | *default (`3`)* | *defaults* | [`qgtk3theme.cpp#L111-L141`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platformthemes/gtk3/qgtk3theme.cpp#L111-L141) |
| **Linux KDE Theme** (`QKdeTheme`) | `StartDragDist` *(fallback `10`)* | `StartDragTime` *(fallback `500`)* | `DoubleClickInterval` *(fallback `400`)* | *default (`5`)* | *default (`10`)* | *default (`800`)* | `WheelScrollLines` *(fallback `3`)* | *defaults* | [`qkdetheme.cpp#L103-L107`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/platform/unix/qkdetheme.cpp#L103-L107), [`#L637-L645`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/platform/unix/qkdetheme.cpp#L637-L645) |
| **Linux X11 / XCB** (`QXcbIntegration`) | XSettings `Net/DndDragThreshold`, else **`10 × dpi / 100`** | *default (`500`)* | XSettings `Net/DoubleClickTime` | XSettings `Net/DoubleClickDistance` | *default (`10`)* | *default (`800`)* | *default (`3`)* | `FlickStartDistance`: `Net/DndDragThreshold`, else **`15 × dpi / 100`** | [`qxcbintegration.cpp#L451-L481`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platforms/xcb/qxcbintegration.cpp#L451-L481) |
| **OpenHarmony** (`QOhosPlatformTheme`) | *default (`10`)* | *default (`500`)* | **`300 ms`** | **`60`** *(DPI-scaled via `pixelScalingCoefficient`)* | **`60`** *(same as mouse!)* | *default (`800`)* | `m_wheelScrollLines` | *defaults* | [`qohosplatformtheme.cpp#L442-L443`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platforms/ohos/qohosplatformtheme.cpp#L442-L443), [`#L1162-L1180`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platforms/ohos/qohosplatformtheme.cpp#L1162-L1180) |

Note also that `QIOSIntegration::styleHint()` sets `SetFocusOnTouchRelease = true` ([`qiosintegration.mm#L255-L256`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/plugins/platforms/ios/qiosintegration.mm#L255-L256)) so flicking over a text field does not pop open the software keyboard until a tap completes. Notice `QWindowsIntegration` explicitly does **not** query `SM_CXDRAG` (`StartDragDistance` hits `break; // Not implemented`), leaving `startDragDistance = 10` on Windows despite Win32's `4 px` mouse drag threshold!

### 21.1.3 `QEventPoint` & `QPointerEvent` Unified Pointer Model

Introduced in Qt 6.0, [`QEventPoint`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qeventpoint.h#L20-L132) (implicitly/explicitly shared via `QExplicitlySharedDataPointer<QEventPointPrivate>`) replaces `QTouchEvent::TouchPoint` and stores a unified record for every mouse button, touch finger, or stylus tip inside [`QPointerEvent::m_points`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qevent.h#L73-L107):

- **States (`QEventPoint::State`)**: `Unknown`, `Stationary`, `Pressed`, `Updated` (`Qt::TouchPointMoved`), `Released` ([`qeventpoint.h#L49-L55`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qeventpoint.h#L49-L55)).
- **Four coordinate snapshots × three frames**: `position`, `pressPosition`, `grabPosition`, `lastPosition` — each mirrored in `scene*` and `global*` coordinates, plus `normalizedPosition()`, `ellipseDiameters`, `pressure`, `rotation`, `timestamp`, `lastTimestamp`, `pressTimestamp`, `timeHeld`, and `uniqueId` (for TUIO/hardware tokens).
- **Persistent tracking & velocity filter**: `QPointingDevicePrivate::activePoints` maps each active `point.id()` to an `EventPointData` holding the persistent `QEventPoint`, its single `exclusiveGrabber`, and its `QList<QPointer<QObject>> passiveGrabbers` ([`qpointingdevice.cpp#L464-L610`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qpointingdevice.cpp#L464-L610)). When the device lacks `QInputDevice::Capability::Velocity`, [`QMutableEventPoint::setTimestamp()`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qeventpoint.cpp#L564-L608) computes velocity in global `px/s` using a fixed-gain first-order exponential moving average (commented as *"VERY simple kalman filter"*):

```cpp
// qt/qtbase src/gui/kernel/qeventpoint.cpp:592-596
QVector2D newVelocity = QVector2D(pd->globalPos - pd->globalLastPos) / (t - pd->lastTimestamp) * 1000;
static const float KalmanGain = 0.7f;
pd->velocity = newVelocity * KalmanGain + pd->velocity * (1.0f - KalmanGain);
```

Mathematically, this produces geometric sample weights $w_k = 0.7 \times 0.3^k$ ($0.700, 0.210, 0.063, 0.019, 0.006$ for lags $k = 0, 1, 2, 3, 4$) — **independent of sampling interval $\Delta t$** (a high-rate 240 Hz digitizer forgets older motion 4× faster in wall-clock time than a 60 Hz panel!). Note also the subtle workaround in `setTimestamp()` lines 566–577: if `processMouseEvent()` emits a synthetic move and press with identical millisecond timestamp `t == p.d->timestamp`, `pressTimestamp` and `globalPressPos` are still updated before returning early to avoid dividing by zero.

#### `exclusiveGrabber` vs. `passiveGrabbers` — Compared to W3C `setPointerCapture()`

Qt 6 splits pointer capture into **two orthogonal tiers** stored per-point on `QPointingDevicePrivate` and accessed via [`QPointerEvent`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qevent.cpp#L352-L439):

```mermaid
flowchart LR
    Press["Pointer Press (QEventPoint)"] --> Deliver["Reverse paint-order delivery"]
    Deliver -->|"addPassiveGrabber()"| Passive["Passive Grabber List (0..N handlers)"]
    Deliver -->|"setExclusiveGrabber()"| Excl["Single Exclusive Grabber (0..1 Item or Handler)"]
    Update["Subsequent Update / Release"] --> Filter{"Parent childMouseEventFilter?"}
    Filter -->|"Not filtered"| DeliverP["Deliver to ALL passiveGrabbers (no event stopping)"]
    Update --> DeliverE["Deliver to exclusiveGrabber"]
    DeliverP -->|"Threshold crossed + bilateral approveGrabTransition()"| Takeover["Steal Exclusive Grab: emit CancelGrabExclusive to old owner"]
    Takeover --> Excl
```

| Dimension | Qt 6 `exclusiveGrabber` | Qt 6 `passiveGrabbers` | W3C Pointer Events `setPointerCapture(pointerId)` |
| :--- | :--- | :--- | :--- |
| **Cardinality per pointer** | **At most 1** `QObject*` (Item or PointerHandler) | **Unbounded list** (`QList<QPointer<QObject>>`, no duplicates) | **At most 1** `Element` per active `pointerId` |
| **Stops propagation / hit-testing?** | Yes — future updates route straight to grabber (skipping sibling hit-test, still subject to ancestor filters) | **No** — parallel observers receive all future updates & release even after another object owns the exclusive grab | Yes — retargets subsequent pointer events to capturing element (still bubbles up from that element in DOM) |
| **Lifecycle transitions** | `GrabExclusive`, `UngrabExclusive`, `CancelGrabExclusive` (stolen) via `QPointingDevice::grabChanged` | `GrabPassive`, `UngrabPassive`, `CancelGrabPassive` (canceled); `OverrideGrabPassive` unused ([`qpointingdevice.cpp#L126-L141`](https://github.com/qt/qtbase/blob/0410419a4a9c895888174f484159495616d2f9e4/src/gui/kernel/qpointingdevice.cpp#L126-L141)) | `gotpointercapture` / `lostpointercapture` (fired asynchronously before next pointer event, pending-vs-active slots) |
| **Takeover / theft arbitration** | **Bilateral negotiation** (`canGrab()` asks *both* requester and existing `QQuickPointerHandler` via `approveGrabTransition()`; honors `Item.keepMouseGrab` / `keepTouchGrab`) | **Non-exclusive** — any handler may add itself without displacing existing passive or exclusive grabbers | **Unilateral last-writer-wins** — any element calling `setPointerCapture(id)` immediately overrides the previous target with no veto hook |
| **Implicit touch capture?** | No (must grab explicitly or accept press in `QQuickItem`) | Opt-in (e.g., `TapHandler` in default `DragThreshold` mode, `PinchHandler` pre-activation) | **Yes** — browsers apply implicit pointer capture on `touch` contacts (Section 4) |
| **Why passive grabs matter** | Equivalent to owning an active gesture | Enables simultaneous gesture observation (e.g., `TapHandler` + parent `Flickable` + `DragHandler` + `PinchHandler`) without canceling child presses or requiring `capture`-phase DOM listeners | Web libraries must attach global `window`/`document` listeners or manually fan out events to emulate passive grabs! |

### 21.1.4 Qt Quick Input Handlers (`src/quick/handlers/`)

All handlers inherit `QQuickPointerHandler`, whose `dragThreshold` defaults to `-1` (sentinel delegating to `qApp->styleHints()->startDragDistance()`, i.e. **`10 px`**; [`qquickpointerhandler.cpp#L125-L131`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/handlers/qquickpointerhandler.cpp#L125-L131), [`qquickpointerhandler_p_p.h#L52`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/handlers/qquickpointerhandler_p_p.h#L52)). Threshold checking in [`QQuickDeliveryAgentPrivate::dragOverThreshold()`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/util/qquickdeliveryagent.cpp#L3236-L3261) uses strict `>` (`qAbs(d) > threshold`) **OR** velocity exceeding `startDragVelocity()` when non-zero.

#### `grabPermissions` Bitmask ([`qquickpointerhandler_p.h#L62-L75`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/handlers/qquickpointerhandler_p.h#L62-L75))

| Flag | Hex Value | Meaning |
| :--- | :--- | :--- |
| `TakeOverForbidden` | `0x00` | Neither takes nor relinquishes grabs |
| `CanTakeOverFromHandlersOfSameType` | `0x01` | Requester may steal from same C++ handler class *(OFF by default!)* |
| `CanTakeOverFromHandlersOfDifferentType` | `0x02` | Requester may steal from different handler class *(ON by default)* |
| `CanTakeOverFromItems` | `0x04` | Requester may steal from `QQuickItem` (e.g. `MouseArea`, `Flickable`) *(ON by default)* |
| `CanTakeOverFromAnything` | `0x0F` | Mask of all requester permissions |
| `ApprovesTakeOverByHandlersOfSameType` | `0x10` | Current owner allows same-type theft *(ON by default)* |
| `ApprovesTakeOverByHandlersOfDifferentType` | `0x20` | Current owner allows cross-type theft *(ON by default)* |
| `ApprovesTakeOverByItems` | `0x40` | Current owner allows `QQuickItem` theft *(ON by default)* |
| `ApprovesCancellation` | `0x80` | Current owner allows another handler to ungrab it to `nullptr` *(ON by default)* |
| `ApprovesTakeOverByAnything` | `0xF0` | Mask of all owner-approval flags |

The constructor default in [`qquickpointerhandler.cpp#L919-L922`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/handlers/qquickpointerhandler.cpp#L919-L922) is **`0xF6`** (`CanTakeOverFromItems | CanTakeOverFromHandlersOfDifferentType | ApprovesTakeOverByAnything`): it permits cross-type upgrades (e.g., `DragHandler` or `PinchHandler` taking over from a `TapHandler` or `Flickable`), while **preventing two nested handlers of the same class** (e.g., two `PinchHandler`s) from stealing each other's points. Crucially, [`canGrab()`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/handlers/qquickpointerhandler.cpp#L341-L346) requires **both** `this->approveGrabTransition(ev, pt, this)` and `existingPhGrabber->approveGrabTransition(ev, pt, this)` to return `true`.

#### Handler-by-Handler Semantics

- **`QQuickTapHandler`** ([`qquicktaphandler_p.h`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/handlers/qquicktaphandler_p.h#L31-L119), [`qquicktaphandler.cpp`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/handlers/qquicktaphandler.cpp#L57-L459)):
  - **`longPressThreshold`**: exposed to QML in **seconds** (`m_longPressThreshold / 1000.0`), initialized from `QStyleHints::mousePressAndHoldInterval()` (`0.8 s` default; `0` disables timer).
  - **Four `GesturePolicy` modes** (default: **`DragThreshold`**):
    - `DragThreshold`: acquires a **passive grab** on press (`point.setAccepted(false)` for touch at line 147–148 so events pass through to stacked handlers and parent `Flickable`); cancels tap & long-press immediately if `dragOverThreshold` or pointer exits parent bounds.
    - `WithinBounds`: acquires **exclusive grab** on press; cancels on drag threshold (stops long-press) or leaving parent bounds.
    - `ReleaseWithinBounds`: acquires **exclusive grab** on press and retains it outside bounds; fires tap if released inside parent bounds (classic desktop button feel).
    - `DragWithinBounds`: acquires **exclusive grab** on press; **does not cancel `m_longPressTimer` when dragging past `dragThreshold`** ([`qquicktaphandler.cpp#L82`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/handlers/qquicktaphandler.cpp#L82)), enabling press-hold-drag-release menus.
  - **Multi-tap check** ([`qquicktaphandler.cpp#L398-L410`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/handlers/qquicktaphandler.cpp#L398-L410)): Euclidean squared distance (`<`) from previous tap's **release** `scenePosition` against `mouseDoubleClickDistance²` (mouse) or `touchDoubleTapDistance²` (touch/stylus), strict `< m_multiTapInterval` **release-to-release** (`ts - m_lastTapTimestamp`), and matching button.
  - **Delayed single-tap disambiguation**: `exclusiveSignals` defaults to `NotExclusive` (emits `singleTapped` immediately on tap 1 *and* `doubleTapped` on tap 2). Setting `TapHandler.SingleTap | TapHandler.DoubleTap` starts `m_doubleTapTimer` for `m_multiTapInterval` (`400 ms`) before emitting `singleTapped` ([`qquicktaphandler.cpp#L431-L435`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/handlers/qquicktaphandler.cpp#L431-L435)).
  - **Static caching caveat** ([`qquicktaphandler.cpp#L58-L67`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/handlers/qquicktaphandler.cpp#L58-L67)): `m_multiTapInterval`, `m_mouseMultiClickDistanceSquared`, and `m_touchMultiTapDistanceSquared` are process-wide `static` fields populated **once** on the first `QQuickTapHandler` construction (`if (m_mouseMultiClickDistanceSquared < 0)`). Changing `QStyleHints` dynamically at runtime (or across tests!) never updates them.
- **`QQuickDragHandler`** ([`qquickdraghandler.cpp`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/handlers/qquickdraghandler.cpp#L12-L280)):
  - Subclasses `QQuickMultiPointHandler(parent, /*min=*/1, /*max=*/1)`. Default `snapMode = SnapAuto`.
  - **Axis lock guard** (lines 230–243): if `xAxis` is disabled and `|dx| > |dy|`, it zeroes *both* `x` and `y` in `accumulatedDragDelta` so a horizontal swipe never accidentally activates a vertical `DragHandler`.
  - **Multi-finger parallelism check** (lines 12, 244–276): when configured for `> 1` finger, **all** points must exceed `dragThreshold` AND their wrapped drag-direction spread `angleDiff` must be **`< DragAngleToleranceDegrees` (`10°`)** before activating and grabbing!
  - **Mouse-vs-touch workaround** (lines 262–267): explicitly calls `point->setAccepted(true)` on `isBeginEvent()` **only for mouse events** to keep a parent `Flickable` from grabbing early via `childMouseEventFilter`, because `deliverToPassiveGrabbers()` interacts differently with `Flickable`'s mouse path than its touch path.
- **`QQuickPinchHandler`** ([`qquickpinchhandler.cpp`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/handlers/qquickpinchhandler.cpp#L65-L627)):
  - Subclasses `QQuickMultiPointHandler(parent, /*min=*/2)` (no upper cap unless `maximumPointCount` set; sets `acceptedButtons = Qt::NoButton`).
  - Handles **both** OS trackpad `QEvent::NativeGesture` (`BeginNativeGesture`, `ZoomNativeGesture` multiplicative `1 + value`, `RotateNativeGesture` additive degrees, `EndNativeGesture` — lines 510–533) and raw multi-touch points.
  - On touch, acquires passive grabs on press (`point.setAccepted(false)` — lines 604–609) and separates **rigid translation** (parallel hand drag) from **scale/rotation** by computing each point's centroid-relative movement vector $\Delta \mathbf{r}_i = (\mathbf{p}_i - \mathbf{c}) - (\mathbf{p}_{i,0} - \mathbf{c}_0)$ and averaging $\|\Delta \mathbf{r}_i\|$ across all tracked fingers (lines 596–619). *(Note: variable names `pressCentroidRelativePosition` and `currentCentroidRelativePosition` at lines 596–597 are inverted relative to their RHS, though the norm of their difference is unaffected!)*

### 21.1.5 `QQuickFlickable` Velocity, Fling Physics, Overshoot & `pressDelay`

`QQuickFlickable` separates compile-time mechanics in [`qquickflickablebehavior_p.h`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickablebehavior_p.h#L26-L71) from runtime theme-backed properties in [`qquickflickable.cpp`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L239-L265):

| Parameter / Macro | Default Value | Unit | Notes / Source |
| :--- | :--- | :--- | :--- |
| `flickDeceleration` (`deceleration`) | **`1500`** | `px/s²` | Read from `QPlatformTheme::FlickDeceleration` ([`qquickflickable.cpp#L251`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L251)) |
| `wheelDeceleration` | **`15000`** | `px/s²` | `> _q_MaximumWheelDeceleration` (`14999`) disables wheel accel; env `QT_QUICK_FLICKABLE_WHEEL_DECELERATION` ([`#L252`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L252), [`#L262-L264`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L262-L264)) |
| `maximumFlickVelocity` (`maxVelocity`) | **`2500`** | `px/s` | Read from `QPlatformTheme::FlickMaximumVelocity` ([`#L253`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L253)) |
| `_q_MinimumFlickVelocity` | **`75.0`** | `px/s` | Strict `qAbs(v) > 75.0` AND `qAbs(pos - pressPos) > FlickStartDistance` (`15 px`) ([`qquickflickablebehavior_p.h#L67`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickablebehavior_p.h#L67), [`qquickflickable.cpp#L1578-L1591`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L1578-L1591)) |
| `pressDelay` | **`0`** | `ms` | When `> 0`, holds child press via `delayedPressTimer.start(pressDelay, q)` until timeout or drag steals grab ([`#L254`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L254), [`#L2000`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L2000)) |
| `fixupDuration` | **`400`** | `ms` | Overshoot rebound duration: `InQuad` (`100 ms`, half distance) + `OutExpo` (`300 ms`, remaining half) ([`#L254`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L254), [`#L492-L494`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L492-L494)) |
| `boundsBehavior` | **`DragAndOvershootBounds`** (`0x3`) | flags | `StopAtBounds = 0x0`, `DragOverBounds = 0x1`, `OvershootBounds = 0x2`, `DragAndOvershootBounds = 0x3` ([`qquickflickable_p.h#L97-L102`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable_p.h#L97-L102)) |
| `QML_FLICK_SAMPLEBUFFER` | **`3`** | samples | Per-axis ring buffer size ([`qquickflickablebehavior_p.h#L32`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickablebehavior_p.h#L32)) |
| `QML_FLICK_DISCARDSAMPLES` | **`0`** | samples | Compile-time hook to drop *newest* finger-lift samples ([`#L38`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickablebehavior_p.h#L38)) |
| `QML_FLICK_OVERSHOOT` | **`150`** | `px` | Max flick overshoot (`min(150, v / 3)`) ([`#L27`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickablebehavior_p.h#L27), [`qquickflickable.cpp#L295`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L295)) |
| `QML_FLICK_OVERSHOOTFRICTION` | **`8`** | divisor | Speed divisor / damping factor during overshoot ([`#L43`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickablebehavior_p.h#L43)) |
| `QML_FLICK_VELOCITY_DECAY_TIME` | **`50`** | `ms` | Header macro; note `handleReleaseEvent()` hardcodes **`elapsed < 100` ms**! ([`qquickflickable.cpp#L1540`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L1540)) |
| `QML_FLICK_MULTIFLICK_THRESHOLD` | **`1250`** | `px/s` | Min velocity for consecutive flick boost ([`#L48`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickablebehavior_p.h#L48)) |
| `QML_FLICK_MULTIFLICK_RATIO` | **`10`** | ratio | Requires `contentSize / viewSize > 10` for flick boost ([`#L58`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickablebehavior_p.h#L58)) |
| `QML_FLICK_MULTIFLICK_MAXBOOST` | **`3.0`** | multiplier | Increments `+0.25` per consecutive fast flick within `600 ms` (`-0.5` if `300 < t ≤ 600 ms`) ([`#L63`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickablebehavior_p.h#L63), [`qquickflickable.cpp#L1178-L1189`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L1178-L1189), [`#L1569`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L1569)) |
| `RetainGrabVelocity` | **`100`** | `px/s` | If a touch lands while flicking faster than `100 px/s`, `Flickable` steals the grab immediately so a stop-tap does not click a child item ([`qquickflickable.cpp#L41`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L41), [`#L1172-L1177`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L1172-L1177)) |

**Kinematics (constant deceleration, NOT exponential!):** Unlike iOS, GTK 4, Unity, and Avalonia, `QQuickFlickable` uses **classic constant-acceleration Newtonian kinematics** ([`qquickflickable.cpp#L411-L424`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L411-L424), [`qquicktimeline.cpp#L197-L204`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/util/qquicktimeline.cpp#L197-L204)):

$$d_{\text{raw}} = \frac{v^2}{2 a}, \qquad p_{\text{target}} = \operatorname{round}\!\bigl(p_0 + \operatorname{sgn}(v)\, d_{\text{raw}}\bigr), \qquad a_{\text{adj}} = \frac{v^2}{2 |p_{\text{target}} - p_0|}$$

$$p(t) = p_0 + v\, t - \tfrac{1}{2} \operatorname{sgn}(v)\, a_{\text{adj}}\, t^2, \qquad T_{\text{ms}} = \left\lfloor \frac{1000\, |v|}{a_{\text{adj}}} \right\rfloor$$

Rounding `target` to an integer pixel and back-solving `a_adj` eliminates sub-pixel blurry text at rest without an extra snap animation. When dragging past bounds with direct touch (`velocitySensitiveOverBounds == false`), resistance is a simple linear **0.5×** (`minY + (newY - minY) / 2`); for velocity-sensitive wheel/momentum overshoot, Qt uses **`atan` compression**: `O * dpr * atan(overshoot / (O * dpr))` where `O = QML_FLICK_OVERSHOOT = 150` ([`qquickflickable.cpp#L43-L45`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L43-L45), [`#L1324-L1330`](https://github.com/qt/qtdeclarative/blob/2459ddab0d7e9614b26d8568210368f24d784bbb/src/quick/items/qquickflickable.cpp#L1324-L1330)). Note also line 1291: dragging activates if `overThreshold || elapsedSincePress > 200` ms, letting slow, deliberate sub-threshold drags eventually scroll without jumping.

---

## 21.2 GTK 4 (`GNOME/gtk`)

GTK 4 removed GTK 3's legacy `button-press-event` / `touch-event` widget signals entirely: **all** input handling runs through `GtkEventController` objects attached to widgets, with `GtkGesture` subclasses encapsulating touch, mouse, stylus, and `GDK_TOUCHPAD_*` state machines.

### 21.2.1 `GtkEventController` 3-Phase Propagation

Defined in [`gtk/gtkenums.h#L1037-L1043`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkenums.h#L1037-L1043) and dispatched by [`gtk_widget_run_controllers()`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkwidget.c#L4940-L4975) and [`gtk_widget_event()`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkwidget.c#L5149-L5184):

1. **`GTK_PHASE_NONE` (`0`)**: Events are not delivered automatically (controller paused or fed manually).
2. **`GTK_PHASE_CAPTURE` (`1`)**: Top-down from the `GtkRoot` toplevel to the target widget — used by containers (such as `GtkScrolledWindow`) that may intercept gestures before children.
3. **`GTK_PHASE_TARGET` (`3`)**: Runs **only when `widget == target`** (`gtkwidget.c#L5177-L5178`), *before* `GTK_PHASE_BUBBLE` on the target widget itself! *(Note the enum value is `3`, after `BUBBLE = 2`, for ABI stability; execution order is strictly **Capture → Target → Bubble**.)*
4. **`GTK_PHASE_BUBBLE` (`2`, **default**)**: Bottom-up from the target widget to the toplevel ([`gtkeventcontroller.c#L215-L218`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkeventcontroller.c#L215-L218)). Skipped on the target widget if a `GTK_PHASE_TARGET` controller already returned `TRUE` (`gtkwidget.c#L5180-L5181`).

`GtkPropagationLimit` (`GTK_LIMIT_NONE` vs. `GTK_LIMIT_SAME_NATIVE`, [`gtkenums.h#L1046-L1052`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkenums.h#L1046-L1052)) further restricts whether a controller receives events originating in nested popovers or `limit-events` subtrees.

### 21.2.2 `GtkEventSequenceState` Lattice & `gtk_gesture_group()`

GTK 4 models conflict resolution as a **strictly monotonic three-state lattice** over each `GdkEventSequence` (touch finger slot or `NULL` for mouse; [`gtkenums.h#L1071-L1076`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkenums.h#L1071-L1076), [`gtkgesture.c#L75-L103`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesture.c#L75-L103), [`#L1028-L1069`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesture.c#L1028-L1069)):

```mermaid
stateDiagram-v2
    [*] --> NONE: GDK_TOUCH_BEGIN / GDK_BUTTON_PRESS
    NONE --> CLAIMED: gtk_gesture_set_state(CLAIMED)
    NONE --> DENIED: gtk_gesture_set_state(DENIED)
    CLAIMED --> DENIED: relinquishes claim (replays synthetic press if captured early!)
    DENIED --> [*]: sequence ends (slot stays occupied until lift)
    CLAIMED --> [*]: sequence ends
    NONE --> [*]: sequence ends
```

- **Four legal lifetimes**: `None`, `None → Denied`, `None → Claimed`, and `None → Claimed → Denied`. Once a sequence leaves `NONE`, it can never return to `NONE`; once `DENIED`, it can never become un-denied (`gtkgesture.c#L1049-L1056`). Note `gtk_gesture_set_sequence_state()` was deprecated in GTK 4.10 in favor of [`gtk_gesture_set_state()`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesture.h#L47-L56), which updates all active sequences in the gesture atomically.
- **Side effects of `GTK_EVENT_SEQUENCE_CLAIMED`** (`gtkgesture.c#L84-L93`):
  1. Transitions the same sequence to `DENIED` on every **other gesture group** within the same widget and every gesture on **ancestor** widgets in the propagation chain.
  2. Emits `GtkGesture::cancel` on every gesture on **descendant** widgets underneath in the propagation chain.
  3. Stops further event propagation after the claiming gesture group finishes handling the event.
- **Early capture claim replay (`gtkgesture.c#L94-L99`)**: If a `GTK_PHASE_CAPTURE` gesture claims a `GDK_TOUCH_BEGIN` / `GDK_BUTTON_PRESS` before descendants ever saw it, and later transitions `CLAIMED → DENIED` (e.g., `GtkScrolledWindow`'s `GtkGestureLongPress` calling `gtk_gesture_set_state(gesture, GTK_EVENT_SEQUENCE_DENIED)` in [`gtkscrolledwindow.c#L1058-L1064`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkscrolledwindow.c#L1058-L1064)), GTK **emulates a synthetic press event** downward so child state machines maintain press/release coherence.
- **`gtk_gesture_group(gesture, group_gesture)`** ([`gtkgesture.c#L1583-L1611`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesture.c#L1583-L1611)): Links multiple `GtkGesture` instances **attached to the exact same `GtkWidget`** (enforced by `g_return_if_fail`) into an intrusive doubly-linked `GList` (`priv->group_link`). Grouped gestures **share sequence state** (`gtk_gesture_get_group_state()`), so claiming one simultaneously claims the group without denying siblings — the standard idiom used by `GtkScrolledWindow` to group `pan_gesture`, `drag_gesture`, and `swipe_gesture` ([`gtkscrolledwindow.c#L2147-L2164`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkscrolledwindow.c#L2147-L2164)).

### 21.2.3 Built-In `GtkGesture` Subclasses Deep-Dive

| Subclass | Base / Points | Threshold / Trigger Rule | Key Implementation Details & Source Quirks | Source |
| :--- | :--- | :--- | :--- | :--- |
| **`GtkGestureClick`** | `GtkGestureSingle` (1) | Timeout: `gtk-double-click-time` (`400 ms`).<br>Move update: strict Chebyshev `<` against `gtk-dnd-drag-threshold` (`8 px`).<br>Multi-press spatial check: strict `<` against `gtk-double-click-distance` (`5 px`). | **Two subtle discoveries**: (1) Coordinates are checked in **surface coordinates** (`gdk_event_get_position`) so if click 1 scrolls a list item under the cursor, click 2 still counts (Nautilus `#3614`). (2) The `gtk-double-click-distance` check on press is guarded by **`gdk_device_get_source(device) == GDK_SOURCE_MOUSE`** — **touch double-taps have NO spatial distance limit in `GtkGestureClick` beyond staying on the widget!** Emits `pressed(n_press, x, y)`, `released`, `stopped`, `unpaired-release`. | [`gtkgestureclick.c#L146-L260`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgestureclick.c#L146-L260) |
| **`GtkGestureLongPress`** | `GtkGestureSingle` (1) | `delay = (int)(delay_factor * gtk_long_press_time)` (`delay-factor ∈ [0.5, 2.0]`, default **`1.0`** → **`500 ms`**; range `250–1000 ms` at default setting). | Cancels via `gtk_drag_check_threshold_double()` (`|dx| > 8 || |dy| > 8`). Emits `pressed(x, y)` on `g_timeout_add_once` expiration, or `cancelled` if moved/released early. | [`gtkgesturelongpress.c#L118-L176`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesturelongpress.c#L118-L176), [`#L284-L287`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesturelongpress.c#L284-L287) |
| **`GtkGestureDrag`** | `GtkGestureSingle` (1) | **Zero threshold!** Emits `drag-begin` immediately on `begin`, then `drag-update(dx, dy)` and `drag-end(dx, dy)` relative to `start_x, start_y`. | Does **not** call `gtk_drag_check_threshold()`. Callers (e.g., `GtkDragSource`) invoke `gtk_drag_check_threshold()` / `gtk_drag_check_threshold_double()`, which returns `ABS(cx - sx) > drag_threshold \|\| ABS(cy - sy) > drag_threshold` (strict Chebyshev `>`, default **`8 px`**). | [`gtkgesturedrag.c#L84-L128`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesturedrag.c#L84-L128), [`gtkdragsource.c#L814-L845`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkdragsource.c#L814-L845) |
| **`GtkGestureSwipe`** | `GtkGestureSingle` (1; or touchpad `n-points`) | Window: `CAPTURE_THRESHOLD_MS = 150 ms`. No min velocity gate; emits `swipe(vx, vy)` on lift even if `(0, 0)`! | **See exact algorithm walkthrough below** (contains integer coordinate truncation, omitted `begin` sample, unsigned underflow, and stale-backlog bugs). | [`gtkgestureswipe.c#L45-L231`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgestureswipe.c#L45-L231) |
| **`GtkGestureZoom`** | `GtkGesture` (2) | Immediate (no span slop). | Computes Euclidean distance $d = \sqrt{\Delta x^2 + \Delta y^2}$ and emits `scale-changed(d / d_0)` if `d != 0 && initial_distance != 0` (`get_scale_delta()` skips the `initial_distance == 0` guard at line 259!). Also handles 2-finger `GDK_TOUCHPAD_PINCH`. | [`gtkgesturezoom.c#L118-L186`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesturezoom.c#L118-L186), [`#L254-L260`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesturezoom.c#L254-L260) |
| **`GtkGestureRotate`** | `GtkGesture` (2) | Immediate (no angle slop). | Computes `angle = fmod(2*G_PI - atan2(dx, dy), 2*G_PI)` in `[0, 2π)` radians. **Inconsistency**: `angle-changed` signal wraps `if (delta < 0) delta += 2*G_PI` (always **`[0, 2π)`**), whereas `gtk_gesture_rotate_get_angle_delta()` returns raw unwrapped `angle - initial_angle` (**`(-2π, 2π)`**)! | [`gtkgesturerotate.c#L118-L150`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesturerotate.c#L118-L150), [`#L291-L297`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesturerotate.c#L291-L297) |
| **`GtkGesturePan`** | `GtkGestureDrag` (1) | Axis cone `#define FACTOR 2` (`|dx| > 2|dy|` for horizontal, `|dy| > 2|dx|` for vertical → **$\pm \arctan(0.5) \approx \pm 26.57^\circ$** lock cone; no pixel distance threshold!). | Default orientation: `GTK_ORIENTATION_HORIZONTAL`. If first unambiguous step violates `orientation`, immediately calls `gtk_gesture_set_state(DENIED)`. Emits `pan(direction, ABS(offset))`. | [`gtkgesturepan.c#L131-L203`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesturepan.c#L131-L203), [`#L233-L238`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesturepan.c#L233-L238) |
| **`GtkGestureStylus`** | `GtkGestureSingle` (1) | Property `stylus-only` defaults to **`TRUE`** (added GTK 4.10). | Exposes `proximity`, `down`, `motion`, `up`; `get_axis()` / `get_axes()`; and **`gtk_gesture_stylus_get_backlog()`**, which calls `gdk_event_get_history(event, &n_coords)` on `GDK_MOTION_NOTIFY` events and transforms coalesced `GdkTimeCoord` samples into controller-widget space (analogous to W3C `getCoalescedEvents()`). | [`gtkgesturestylus.c#L160-L162`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesturestylus.c#L160-L162), [`#L432-L467`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgesturestylus.c#L432-L467) |

#### Exact `GtkGestureSwipe` Velocity Algorithm ([`gtk/gtkgestureswipe.c`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkgestureswipe.c#L45-L194))

Contrary to assumptions that GTK 4 runs regression or exponential smoothing for swipes, `GtkGestureSwipe` maintains a `GArray` of **integer-truncated** `(evtime, x, y)` samples pruned to `CAPTURE_THRESHOLD_MS = 150` ms and computes a **two-point endpoint secant** between `events[0]` and `events[len - 1]`:

```c
// GNOME/gtk gtk/gtkgestureswipe.c:45-55, 107-129, 161-194
#define CAPTURE_THRESHOLD_MS 150

struct _EventData {
  guint32 evtime;
  int x;   // <-- double truncated to int in gtk_gesture_swipe_append_event()!
  int y;
};

static void _gtk_gesture_swipe_clear_backlog (GtkGestureSwipe *gesture, guint32 evtime) {
  int i, length = 0;
  for (i = 0; i < (int) priv->events->len; i++) {
    EventData *data = &g_array_index (priv->events, EventData, i);
    if (data->evtime >= evtime - CAPTURE_THRESHOLD_MS) { // <-- unsigned underflow if evtime < 150!
      length = i - 1;                                    // <-- keeps 1 sample BEFORE window boundary
      break;
    }
  }
  if (length > 0)                                        // <-- if ALL samples expired, length stays 0: NONE removed!
    g_array_remove_range (priv->events, 0, length);
}

// Velocity (px/s):
diff_time = end->evtime - start->evtime;
if (diff_time == 0) return; // (0, 0)
*velocity_x = (double)(end->x - start->x) * 1000 / diff_time;
*velocity_y = (double)(end->y - start->y) * 1000 / diff_time;
```

Four implementation hazards jump directly off the page:
1. **No `gesture_class->begin` handler** (`gtkgestureswipe.c#L244-L245`): only `update` and `end` append points. A ultra-fast single-update flick computes velocity only between that one `update` and `end` (dropping the initial press displacement entirely).
2. **`double → int` coordinate truncation** (lines 53–54, 144–145): fractional HiDPI or slow motion loses sub-pixel precision and suffers quantization spikes over short `diff_time`.
3. **Stale-backlog retention bug** (lines 115–129): if a user drags, pauses stationary for `> 150 ms`, and lifts, `gtk_gesture_swipe_end()` appends the lift point first (`evtime`), then `_clear_backlog` matches `end` at `i = len - 1`, sets `length = len - 2`, and deletes `0 .. len - 3` — **keeping `events[len - 2]` from *before* the pause**! Conversely, calling `gtk_gesture_swipe_get_velocity()` during a pause where *no* event meets `>= evtime - 150` leaves `length = 0` and deletes **nothing**.
4. **Unsigned `guint32` wraparound** (line 121): synthetic test timestamps starting at `evtime = 0..149 ms` wrap `evtime - 150` to `~4.29 × 10⁹`, breaking pruning completely.

### 21.2.4 `GtkSettings` Gesture Defaults ([`gtk/gtksettings.c`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtksettings.c))

| Property Name | GType / Range | Default | Unit | Source Line |
| :--- | :--- | :--- | :--- | :--- |
| `gtk-double-click-time` | `int` `[0, G_MAXINT]` | **`400`** | `ms` | [`gtksettings.c#L331-L333`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtksettings.c#L331-L333) |
| `gtk-double-click-distance` | `int` `[0, G_MAXINT]` | **`5`** | logical `px` | [`gtksettings.c#L341-L343`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtksettings.c#L341-L343) |
| `gtk-dnd-drag-threshold` | `int` `[1, G_MAXINT]` | **`8`** | logical `px` | [`gtksettings.c#L428-L430`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtksettings.c#L428-L430) |
| `gtk-long-press-time` | `uint` `[0, G_MAXINT]` | **`500`** | `ms` | [`gtksettings.c#L941-L943`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtksettings.c#L941-L943) |
| `gtk-enable-animations` | `boolean` | **`TRUE`** | bool | [`gtksettings.c#L565-L567`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtksettings.c#L565-L567) |

### 21.2.5 `GtkKineticScrolling` Analytical ODE Physics & `GtkScrolledWindow` Constants

`GtkScrolledWindow` instantiates `GtkKineticScrolling` with hardcoded constants in [`gtk/gtkscrolledwindow.c#L181-L186`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkscrolledwindow.c#L181-L186):

- `MAX_OVERSHOOT_DISTANCE = 100` (`px`)
- `DECELERATION_FRICTION = 4` ($m_d = 4\,\text{s}^{-1}$, retention per second $e^{-4} \approx 0.01832$, velocity half-life $\frac{\ln 2}{4} \approx 173.3\,\text{ms}$)
- `OVERSHOOT_FRICTION = 20` ($m_o = 20\,\text{s}^{-1}$, implying critically damped stiffness $k = m_o^2 / 4 = 100\,\text{s}^{-2}$ and $\omega_0 = 10\,\text{rad/s}$)
- **Consecutive-flick velocity accumulation** ([`gtkscrolledwindow.c#L184-L186`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkscrolledwindow.c#L184-L186), [`#L3421-L3431`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkscrolledwindow.c#L3421-L3431)): `VELOCITY_ACCUMULATION_FLOOR = 0.33`, `CEIL = 1.0`, `MAX = 6.0`. If a new flick has the same sign as remaining `last_velocity` and $|v| \ge 0.33\,|v_{\text{last}}|$, GTK boosts $v \leftarrow v + v_{\text{last}} \min\!\bigl(\frac{v - 0.33 v_{\text{last}}}{0.67 v_{\text{last}}},\, 6.0\bigr)$.

Unlike Euler-stepped engines, [`gtk/gtkkineticscrolling.c`](https://github.com/GNOME/gtk/blob/e64640ba6e86053bdd5fd562e57fdca78c2cf612/gtk/gtkkineticscrolling.c#L24-L261) solves **both** phases analytically against `GdkFrameClock` microsecond timestamps (`t = (frame_time - data->t) / 1e6`), guaranteeing frame-rate invariance:

1. **Deceleration phase** (`y'' = -m_d y'`, lines 120–125, 190–210):
   $$c_1 = p_0 + \frac{v_0}{m_d}, \qquad c_2 = -\frac{v_0}{m_d}$$
   $$p(t) = c_1 + c_2\, e^{-m_d t} = p_0 + \frac{v_0}{m_d}\!\left(1 - e^{-m_d t}\right), \qquad v(t) = -m_d c_2\, e^{-m_d t} = v_0\, e^{-m_d t}$$
   Total unclipped coast distance is $v_0 / 4$ pixels. Stops when $|v(t)| < 0.1\,\text{px/s}$ and snaps `data->position = round(data->position)` (`gtkkineticscrolling.c#L206-L209`, `#L259`).
2. **Overshoot phase — critically damped harmonic oscillator** (`y'' = -m_o y' - k y`, $k = m_o^2 / 4 = 100$, lines 167–178, 213–238):
   Let $p_{\text{eq}} \in \{\text{lower}, \text{upper}\}$ be the crossed boundary. With relative offset $x(t) = p(t) - p_{\text{eq}}$:
   $$c_1 = p_0 - p_{\text{eq}}, \qquad c_2 = v_0 + \frac{m_o}{2} c_1$$
   $$x(t) = (c_1 + c_2\, t)\, e^{-m_o t / 2}, \qquad v(t) = c_2\, e^{-m_o t / 2} - \frac{m_o}{2} x(t), \qquad p(t) = x(t) + p_{\text{eq}}$$
   Terminates when $|x(t)| < 0.1\,\text{px}$, clamping `position = equilibrium_position`, `velocity = 0`.

> [!WARNING]
> **Real Coordinate-Frame Bug in `gtkkineticscrolling.c#L221-L224`:** Inside `GTK_KINETIC_SCROLLING_PHASE_OVERSHOOTING`, `pos` is a **boundary-relative offset** (`equilibrium_position` is added at line 229), yet lines 221–224 compare `pos` directly against *absolute* bounds:
> ```c
> if (pos < data->lower - half_overshoot_width || pos > data->upper + half_overshoot_width) {
>   pos = CLAMP (pos, data->lower - half_overshoot_width, data->upper + half_overshoot_width);
>   gtk_kinetic_scrolling_init_overshoot (data, frame_time, data->equilibrium_position, pos, 0);
> }
> ```
> When `lower == 0`, top overshoot clamping (`pos < -50`) happens to work numerically because `lower == 0`; at the **bottom** bound (`upper > 0`), `pos` is never clamped until it exceeds `upper + 50` (not `+50`!), and if it did clamp, passing relative `pos` into `init_overshoot()` (which subtracts `equilibrium_position` at line 175!) would double-subtract `upper`. (`GtkScrolledWindow` masks the visual artifact by clamping its rendered overshoot glow separately to `±MAX_OVERSHOOT_DISTANCE` at line 2024.)

---

## 21.3 Embedded RTOS Graphics — LVGL (`lvgl/lvgl`)

LVGL targets resource-constrained bare-metal and RTOS microcontrollers (Cortex-M0/M4, ESP32, RISC-V) where hardware floating-point units (`FPU`) may be absent or expensive. Consequently, LVGL's entire core pointer, click, long-press, scroll, elastic resistance, kinetic throw, and single-finger swipe pipeline is written in **100% integer / fixed-point arithmetic** (`int32_t`, `uint16_t`, `uint8_t`), with no `sqrt()`, `exp()`, or `atan2()`.

> [!NOTE]
> **LVGL v10 Path & Field Evolution:** At pinned commit [`ddf73f11`](https://github.com/lvgl/lvgl/commit/ddf73f1159664439613b8a9d2c18e3c25e607869) (`10.0.0-dev`, [`include/lvgl/lv_version.h#L9-L12`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/lv_version.h#L9-L12)), the internal config header moved from `src/lv_conf_internal.h` (LVGL v8/v9) to [`include/lvgl/config/lv_conf_internal.h`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/config/lv_conf_internal.h#L1220-L1342), and the runtime struct member previously named `gesture_limit` was renamed to **`gesture_min_distance`** ([`lv_indev_private.h#L73`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev_private.h#L73), setter `lv_indev_set_gesture_min_distance()`), while the compile-time macro remains `LV_INDEV_DEF_GESTURE_LIMIT`.

### 21.3.1 Compile-Time Defaults & Runtime `lv_indev_t` Initialization

All defaults are defined identically across [`include/lvgl/config/lv_conf_internal.h`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/config/lv_conf_internal.h), [`lv_conf_template.h`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/lv_conf_template.h), and [`src/indev/Kconfig`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/Kconfig), and copied into each device inside [`lv_indev_create()`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev.c#L89-L130):

| Compile-Time Macro | `lv_indev_t` Field (C Type) | Default | Unit | Valid Range (`Kconfig`) | `lv_conf_internal.h` / `lv_conf_template.h` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `LV_DEF_REFR_PERIOD` | `read_timer` period *(shared with display & anim refresh!)* | **`33`** | `ms` (~30.30 Hz) | — | [`#L342-L348`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/config/lv_conf_internal.h#L342-L348) / `#L153` |
| `LV_INDEV_DEF_SCROLL_LIMIT` | `scroll_limit` (`uint8_t`) | **`10`** | `px` | `0–255` | [`#L1224-L1230`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/config/lv_conf_internal.h#L1224-L1230) / `#L671` |
| `LV_INDEV_DEF_SCROLL_THROW` | `scroll_throw` (`uint8_t`) | **`10`** | `%` per tick | `1–100` *(warns if `<= 0`)* | [`#L1232-L1238`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/config/lv_conf_internal.h#L1232-L1238) / `#L674` |
| `LV_INDEV_DEF_SCROLL_ELASTIC_FACTOR` | `ELASTIC_SLOWNESS_FACTOR` macro | **`4`** | integer divisor | `1–255` | [`#L1240-L1246`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/config/lv_conf_internal.h#L1240-L1246) / `#L677` |
| `LV_INDEV_DEF_LONG_PRESS_TIME` | `long_press_time` (`uint16_t`) | **`400`** | `ms` | `0–65535` | [`#L1248-L1254`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/config/lv_conf_internal.h#L1248-L1254) / `#L680` |
| `LV_INDEV_DEF_LONG_PRESS_REP_TIME` | `long_press_repeat_time` (`uint16_t`) | **`100`** | `ms` | `0–65535` | [`#L1256-L1262`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/config/lv_conf_internal.h#L1256-L1262) / `#L683` |
| `LV_INDEV_DEF_DOUBLE_CLICK_TIME` | `double_click_time` (`uint16_t`) | **`400`** | `ms` | `0–65535` | [`#L1264-L1270`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/config/lv_conf_internal.h#L1264-L1270) / `#L686` |
| `LV_INDEV_DEF_GESTURE_LIMIT` | `gesture_min_distance` (`uint8_t`) | **`50`** | `px` | `0–255` | [`#L1272-L1278`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/config/lv_conf_internal.h#L1272-L1278) / `#L689` |
| `LV_INDEV_DEF_GESTURE_MIN_VELOCITY` | `gesture_min_velocity` (`uint8_t`) | **`3`** | **`px / read tick`** | `0–255` | [`#L1280-L1286`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/config/lv_conf_internal.h#L1280-L1286) / `#L692` |
| `LV_INDEV_DEF_ROTARY_SENSITIVITY` | `rotary_sensitivity` (`int32_t`) | **`256`** | Q8 (`1.0×`) | `1–65535` | [`#L1288-L1294`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/config/lv_conf_internal.h#L1288-L1294) / `#L695` |
| `LV_INDEV_VECT_HIST_SIZE` | `vect_hist[8]` | **`8`** | samples | hardcoded | [`lv_indev_private.h#L23`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev_private.h#L23) |
| `LV_USE_GESTURE_RECOGNITION` | `recognizers[]` *(multi-touch; **`select LV_USE_FLOAT`**!)* | **`0`** *(off)* | bool | `0 / 1` | [`#L1304-L1310`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/include/lvgl/config/lv_conf_internal.h#L1304-L1310) / [`Kconfig#L72-L77`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/Kconfig#L72-L77) |

When `indev->mode == LV_INDEV_MODE_TIMER` (default), `lv_indev_create()` spawns `indev->read_timer = lv_timer_create(lv_indev_read_timer_cb, LV_DEF_REFR_PERIOD, indev)` ([`lv_indev.c#L106`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev.c#L106)) polling the touch driver every **`33 ms`** (drivers can alternatively switch to `LV_INDEV_MODE_EVENT`).

### 21.3.2 Integer-Only Pointer Velocity, Long Press & Multi-Click Streak

1. **Q9 Fixed-Point Velocity Accumulator (`indev_scroll_throw_decay`, [`lv_indev.c#L1286-L1291`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev.c#L1286-L1291), [`#L1408-L1420`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev.c#L1408-L1420)):**
   Each read tick stores the per-tick delta `vect = act_point - last_point` and `timestamp` into the 8-slot circular buffer `vect_hist[8]`, then sums all 8 entries weighted by a **triangular linear age ramp** over a **`99 ms` horizon** (`3 × LV_DEF_REFR_PERIOD`!) scaled in **Q9 (`512 = 2⁹`)**:
   ```c
   static int32_t indev_scroll_throw_decay(int32_t x, int32_t t) {
       if(t <= 0) return x;
       if(t >= 99) return 0;
       return x * (512 - (512 * t) / 99) / 512;
   }
   ```
   Wait — notice this produces a **weighted sum of deltas** (`px / ~3 ticks`), *not* normalized by elapsed seconds or sample count! Doubling the touch polling frequency doubles the number of samples fitting inside `99 ms` (up to the 8-sample cap), which keeps the sum roughly proportional to displacement per `~50 ms` average window (the integral of `1 - t/99` from `0` to `99` is `49.5 ms`), making release velocity much less sensitive to polling rate than a single-sample delta—*until* the per-tick throw loop executes!
2. **Short-Click / Multi-Click Streak ([`lv_indev.c#L1641-L1674`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev.c#L1641-L1674)):**
   Evaluated on release (when `long_pr_sent == 0`):
   - Resets `short_click_streak = 1` if `lv_tick_diff(timestamp, last_short_click_timestamp) > double_click_time` (`400 ms`, **release-to-release**) **OR** if `dx*dx + dy*dy > scroll_limit * scroll_limit` (`10² = 100 px²`, exact integer squared Euclidean distance without `sqrt()`, **reusing `scroll_limit`** as double-tap slop!).
   - Always fires `LV_EVENT_SHORT_CLICKED`, then cycles `(short_click_streak - 1) % 3` → `LV_EVENT_SINGLE_CLICKED` (0), `LV_EVENT_DOUBLE_CLICKED` (1), `LV_EVENT_TRIPLE_CLICKED` (2). A 4th rapid tap wraps back to `LV_EVENT_SINGLE_CLICKED`.
3. **Long Press ([`lv_indev.c#L1473-L1480`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev.c#L1473-L1480)):**
   Suppressed if `scroll_obj != NULL`; fires `LV_EVENT_LONG_PRESSED` once `lv_tick_diff(timestamp, pr_timestamp) >= long_press_time` (`400 ms`), followed by `LV_EVENT_LONG_PRESSED_REPEAT` every `long_press_repeat_time` (`100 ms`).

### 21.3.3 Per-Tick Exponential Integer Scroll-Throw Formula & Frame-Rate Dependence

On pointer release after scrolling, [`indev_scroll_throw_anim_start()`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev.c#L2040-L2056) starts an infinite `lv_anim_t` whose callback [`indev_scroll_throw_anim_cb()`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev.c#L2016-L2030) invokes [`lv_indev_scroll_throw_handler()`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev_scroll.c#L125-L235) **once per refresh tick** (ignoring `v` / elapsed `dt`!). On each tick, the locked axis (`LV_DIR_VER` or `LV_DIR_HOR`) executes:

$$v_{k+1} = \operatorname{trunc}\!\left(\frac{v_k \cdot (100 - \text{scroll\_throw})}{100}\right)$$

where $\operatorname{trunc}(\cdot)$ is C integer division toward zero (`lv_indev_scroll.c#L144-L146`, `#L171-L172`).

- **Guaranteed finite termination without epsilon check:** As soon as $|v_k| \le \lfloor 99 / \text{scroll\_throw} \rfloor$ (for `scroll_throw = 10`, $|v_k| \le 9$), multiplying by `90 / 100` shrinks $|v_k|$ by at least `1` every single tick (`9 → 8 → 7 → ... → 1 → 0`)! The animation stops cleanly at `scroll_throw_vect.x == 0 && scroll_throw_vect.y == 0` (`lv_indev_scroll.c#L195`).
- **Off-by-$v_0$ discrepancy in `lv_indev_scroll_throw_predict()`:** When scroll snapping is enabled, [`lv_indev_scroll_throw_predict()`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev_scroll.c#L237-L260) runs the exact integer loop `while (v) { sum += v; v = v * (100 - scroll_throw) / 100; }`. Because `predict()` accumulates `v` **before** decaying whereas `handler()` decays **before** calling `lv_obj_scroll_by_raw()`, `predict()` overestimates the free-throw distance by **exactly $v_0$ px**! Meanwhile, integer truncation causes both to fall well short of the real geometric series $\sum v_0 (1 - p)^k = v_0 / p$:

| Initial $v_0$ (`px/tick`, `scroll_throw = 10`) | `predict()` Integer Sum (ticks) | `handler()` Actual Sum (ticks) | Ideal Real Geometric $v_0 / 0.1$ | Ideal Shifted $9 v_0$ | Integer Truncation Loss vs. $9 v_0$ |
| :---: | :---: | :---: | :---: | :---: | :---: |
| `10` | `55 px` (`10`) | `45 px` (`9`) | `100.0 px` | `90.0 px` | **−50.0%** |
| `25` | `167 px` (`16`) | `142 px` (`15`) | `250.0 px` | `225.0 px` | **−36.9%** |
| `50` | `398 px` (`22`) | `348 px` (`21`) | `500.0 px` | `450.0 px` | **−22.7%** |
| `100` | `863 px` (`28`) | `763 px` (`27`) | `1000.0 px` | `900.0 px` | **−15.2%** |

- **Severe frame-rate coupling (`LV_DEF_REFR_PERIOD`):** Because decay runs per tick rather than per second, changing `LV_DEF_REFR_PERIOD` radically alters both scroll friction and swipe velocity thresholds:

| `LV_DEF_REFR_PERIOD` | Tick Rate | 1-Second Retention $0.9^{f}$ | Effective Continuous $\lambda = -f \ln(0.9)$ | `gesture_min_velocity = 3 px/tick` in `px/s` |
| :---: | :---: | :---: | :---: | :---: |
| **`33 ms`** *(default)* | `30.30 Hz` | `0.04106` | `3.193 s⁻¹` | **`90.9 px/s`** |
| `20 ms` | `50.00 Hz` | `0.00515` | `5.268 s⁻¹` | `150.0 px/s` |
| `16 ms` | `62.50 Hz` | `0.00138` | `6.585 s⁻¹` | `187.5 px/s` |
| `10 ms` | `100.00 Hz` | `0.00003` | `10.536 s⁻¹` | `300.0 px/s` |
| `8 ms` | `125.00 Hz` | `< 10⁻⁵` | `13.170 s⁻¹` | `375.0 px/s` |

- **Elastic overscroll (`elastic_diff`, [`lv_indev_scroll.c#L647-L682`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev_scroll.c#L647-L682)):** Past either scroll edge (when `LV_OBJ_FLAG_SCROLL_ELASTIC` is set and snapping is off), deltas are divided with integer symmetric rounding by `ELASTIC_SLOWNESS_FACTOR = 4` (`(diff ± 2) / 4` → **0.25×** speed during both manual drag and throw); transform-aware scrolling uses **Q8** fixed-point scales (`scale = 256`, right-shift `>> 8`, `lv_indev_scroll.c#L76-L92`).

### 21.3.4 Single-Touch Gestures vs. Optional Multi-Touch Recognizers

- **Core integer swipe (`indev_gesture()`, [`lv_indev.c#L1843-L1893`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev.c#L1843-L1893)):** Immediately returns if `scroll_obj != NULL` (scrolling preempts swipes) or `gesture_sent != 0`. Walks up ancestors while `lv_obj_is_gesture_bubble()` is set. If **both** `|vect.x| < gesture_min_velocity` (`3 px/tick`) and `|vect.y| < gesture_min_velocity`, **`gesture_sum` resets to `(0, 0)`** — meaning any single slow tick clears prior drag progress. Fires `LV_EVENT_GESTURE_{UP,DOWN,LEFT,RIGHT}` mid-drag as soon as `|gesture_sum.x| > 50` or `|gesture_sum.y| > 50` (strict Chebyshev `>`). *(Minor code smell at lines 1858–1869: reads `indev_act->gesture_min_*` global instead of parameter `indev`!)*
- **Optional multi-touch recognizers (`LV_USE_GESTURE_RECOGNITION = 1`, [`lv_indev_gesture.c`](https://github.com/lvgl/lvgl/blob/ddf73f1159664439613b8a9d2c18e3c25e607869/src/indev/lv_indev_gesture.c#L22-L131)):** Explicitly selects `LV_USE_FLOAT` in `Kconfig#L74`. Registers `pinch`, `rotate`, and `two_fingers_swipe` (`lv_indev_gesture.c#L72-L76`) with defaults:
  - `LV_INDEV_DEF_GESTURE_PINCH_DOWN_THRESHOLD = 75` (`0.75f` scale)
  - `LV_INDEV_DEF_GESTURE_PINCH_UP_THRESHOLD = 150` (`1.50f` scale)
  - `LV_INDEV_DEF_GESTURE_PINCH_MAX_INITIAL_SCALE = 250` (`2.50f` — compile-time `#error` if `<= UP_THRESHOLD`, rejects accidental spread-apart initial contact!)
  - `LV_INDEV_DEF_GESTURE_ROTATION_THRESHOLD = 200` (`0.200 rad` ≈ **`11.46°`**)

---

## 21.4 Game Engines — Godot 4 & Unity

Unlike desktop/mobile UI toolkits that wrap touch streams in competing stateful gesture recognizers, real-time game engines prioritize **deterministic per-frame low-latency contact access** for gameplay (virtual joysticks, camera orbit, simultaneous aiming + firing) and layer minimal widget scrolling on top.

### 21.4.1 Godot 4 (`godotengine/godot` — 4.8.0-rc)

#### Touch & Gesture Event Taxonomy ([`core/input/input_event.h`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/core/input/input_event.h#L372-L539))

| Event Class | Base Class | Fields & Defaults | Delivery / Focus Semantics |
| :--- | :--- | :--- | :--- |
| **`InputEventScreenTouch`** | `InputEventFromWindow` | `index = 0`, `pos` (`Vector2`), `pressed`, `canceled`, `double_tap = false`, `long_press = false` (`#L372-L396`) | `Viewport` maps `gui.touch_focus[touch_index] = over->get_instance_id()` on press ([`viewport.cpp#L2233-L2241`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/scene/main/viewport.cpp#L2233-L2241)) — implicit per-finger capture for `Control` nodes. |
| **`InputEventScreenDrag`** | `InputEventFromWindow` | `index = 0`, `pos`, `relative`, `screen_relative`, `velocity`, `screen_velocity`, `tilt`, `pressure = 0`, `pen_inverted = false` (`#L405-L433`) | Routes to `gui.touch_focus[drag_event_index]`, falling back to `gui_find_control(pos)` (`viewport.cpp#L2282-L2290`). Note dual **viewport vs. screen** relative/velocity pairs to handle canvas stretch transforms cleanly. |
| **`InputEventMagnifyGesture`** | `InputEventGesture` (`InputEventWithModifiers`) | `pos`, `factor = 1.0` (`#L505-L521`) | Multiplicative pinch zoom factor emitted by macOS/Wayland trackpads and Android `ScaleGestureDetector` (when opted in). |
| **`InputEventPanGesture`** | `InputEventGesture` | `pos`, `delta` (`Vector2`) (`#L523-L539`) | 2D smooth scroll/pan delta emitted by trackpads and Android 2-finger scroll (when opted in). |

Godot supports bidirectional synthetic emulation controlled by `Input.emulate_mouse_from_touch` (locks single `mouse_from_touch_index`, [`input.cpp#L991-L1057`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/core/input/input.cpp#L991-L1057)) and `Input.emulate_touch_from_mouse` (`#L932-L976`). Synthetic events carry `device == InputEvent::DEVICE_ID_EMULATION` (`-1`), which `ScrollContainer` explicitly filters out (`event_device_id != InputEvent::DEVICE_ID_EMULATION`, [`scroll_container.cpp#L201`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/scene/gui/scroll_container.cpp#L201), `#L257`, `#L288`) to prevent double-handling!

#### `gui/timers/` & Pointing Project Settings ([`core/config/project_settings.cpp`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/core/config/project_settings.cpp#L1861-L1906))

| Project Setting Key | Default | Type / Unit | Notes |
| :--- | :--- | :--- | :--- |
| `gui/timers/incremental_search_max_interval_msec` | **`2000`** | `int` (`ms`) | `Tree` / `ItemList` type-ahead reset (`#L1861`) |
| `gui/timers/tooltip_delay_sec` | **`0.5`** | `float` (`s`) | Loaded into `Viewport::gui.tooltip_delay`; `ignore_time_scale = true` (`#L1862`, `viewport.cpp#L2164-L2165`) |
| `gui/common/drag_threshold` | **`10`** | `int` (`px`) | Strict Euclidean `drag_accum.length() > gui.drag_threshold` ([`viewport.cpp#L2070-L2072`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/scene/main/viewport.cpp#L2070-L2072)) — checked **only on `InputEventMouseMotion`**, relying on `emulate_mouse_from_touch` for touch DnD! |
| `input_devices/pointing/android/enable_long_press_as_right_click` | **`false`** | `bool` | Opt-in Android long-press → mouse right click (`#L1902`) |
| `input_devices/pointing/android/enable_pan_and_scale_gestures` | **`false`** | `bool` | Opt-in Android 2-finger `PanGesture` & `MagnifyGesture` (`#L1903`) |
| `input_devices/pointing/android/disable_scroll_deadzone` | **`false`** | `bool` | Bypasses Android `GestureDetector.onScroll` initial touch-slop delay (`#L1906`) |

Notice Godot exposes **no** global `gui/timers/` settings for double-tap timeout, long-press duration, or touch slop—instead delegating `double_tap` and `long_press` flags to individual platform backends!

#### `ScrollContainer` (`scroll_deadzone` & Fling Physics, [`scene/gui/scroll_container.cpp`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/scene/gui/scroll_container.cpp))

- **`scroll_deadzone`**: defaults to **`0` px** ([`scroll_container.h#L92`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/scene/gui/scroll_container.h#L92), bound as `scroll_deadzone` at `scroll_container.cpp#L1064`). Checked with strict Chebyshev `>`: `(h_scroll_enabled && abs(drag_accum.x) > deadzone) || (v_scroll_enabled && abs(drag_accum.y) > deadzone)` (`#L293`). On crossing, `drag_accum` resets to `-motion` (`#L300`) to eliminate an initial jump.
- **Velocity & Deceleration (`#L686-L749`):** Ignores `InputEventScreenDrag::velocity` entirely! Instead, inside `NOTIFICATION_INTERNAL_PROCESS`, whenever `time_since_motion == 0 || time_since_motion > 0.1` s, it computes `drag_speed = (drag_accum - last_drag_accum) / dt` (`#L742-L745`). On release, it decelerates linearly at a hardcoded **`1000 px/s²`** (`val -= 1000 * dt`, `#L721`, `#L729`) with **hard clamp to `[0, max - page]`** (no overscroll/bounce).
- **Diagonal sign-reversal bug (`#L719-L735`):** `val_x` is subtracted by `1000 * dt`, sets `turnoff_h = true` if `val_x < 0`, **but is NOT clamped to `0`** before writing `drag_speed = Vector2(sgn_x * val_x, sgn_y * val_y)`! During a diagonal flick where one axis stops before the other, `turnoff_h && turnoff_v` stays false while the stopped axis reverses sign and drifts backward by up to `1000 * dt` on the remaining ticks!

#### Centralized Touch Velocity (`Input::VelocityTrack`) & Platform Backends

All desktop, web, Android, and iOS backends construct `InputEventScreenDrag` **without** setting velocity; instead, [`Input::_parse_input_event_impl()`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/core/input/input.cpp#L981-L1038) maintains a `HashMap<int, VelocityTrack> touch_velocity_track` keyed by touch `index` (erased on release to prevent fossil entries if an OS does not reuse pointer IDs):

```cpp
// godotengine/godot core/input/input.cpp:276-321
// Defaults: min_ref_frame = 0.1f (100 ms), max_ref_frame = 3.0f (3000 ms)
uint64_t tick = OS::get_singleton()->get_ticks_usec();
float delta_t = (uint32_t)(tick - last_tick) / 1000000.0;
last_tick = tick;
if (delta_t > max_ref_frame) { velocity = {}; accum = p_delta_p; accum_t = 0; return; }
accum += p_delta_p;
accum_t += delta_t;
if (accum_t < min_ref_frame) return;   // <-- holds stale velocity (0,0 on first 100 ms!)
velocity = accum / accum_t;            // <-- staircase update every >= 100 ms
accum = {}; accum_t = 0;               // <-- hard bucket reset!
```

This **disjoint fixed-bucket accumulator** produces two major pitfalls: (1) any brisk swipe lasting **`< 100 ms`** finishes with **`velocity == (0, 0)`** on every single `InputEventScreenDrag` event; and (2) uses ingestion wall-clock `OS::get_ticks_usec()` rather than hardware event timestamps, causing jitter under event batching.

| Godot 4 Backend | `InputEventScreenDrag` Source | `double_tap` & `long_press` Source | Notable Backend Quirk |
| :--- | :--- | :--- | :--- |
| **Android** | [`android_input_handler.cpp#L216-L225`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/platform/android/android_input_handler.cpp#L216-L225) | [`GodotGestureHandler.kt#L98-L267`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/platform/android/java/lib/src/main/java/org/godotengine/godot/input/GodotGestureHandler.kt#L98-L267) (Android `GestureDetector` & `ScaleGestureDetector`) | Explicitly disables Android long-press during `onDoubleTap` (`setIsLongpressEnabled(false)`, re-enabled on `ACTION_UP`). Clamps `ScaleGestureDetector.scaleFactor` to **`[0.8f, 1.2f]`** (`#L263`) to reject sudden pinch spikes! |
| **iOS / visionOS** | [`display_server_apple_embedded.mm#L302-L312`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/drivers/apple_embedded/display_server_apple_embedded.mm#L302-L312) | [`godot_view_apple_embedded.mm#L369-L411`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/drivers/apple_embedded/godot_view_apple_embedded.mm#L369-L411) (`touch.tapCount > 1` for double-tap) | **Double bug in iOS `long_press` (`#L387-L396`)**: (a) checked *only* inside `touchesMoved:` (no timer — a motionless finger never triggers `long_press`!), and (b) tracks `fmax(begin_delta, abs(curr - prev))` (max **single-frame** step, not cumulative distance!) against `10.0 pt` over `>= 0.5 s` — slowly dragging `2 pt/frame` for `60 pt` still fires `long_press`! |
| **Web / Win / X11 / Wayland** | `display_server_{web,windows,x11}.cpp`, `wayland_thread.cpp` | Centralized `Input::touch_velocity_track` | Wayland passes compositor `wl_pointer` gesture `scale` / `delta` directly to `MagnifyGesture` / `PanGesture` ([`wayland_thread.cpp#L3098-L3136`](https://github.com/godotengine/godot/blob/5ba7e0ac415f3c73859c42241a0c4c174f7d29a1/platform/linuxbsd/wayland/wayland_thread.cpp#L3098-L3136)). |

---

### 21.4.2 Unity (`InputSystem` 1.20.3 & `uGUI` 7.1.0)

#### `UnityEngine.InputSystem.EnhancedTouch`

Disabled by default to avoid per-frame unmanaged history allocation; applications call `EnhancedTouchSupport.Enable()` once at startup. Under the hood, `Touch` ([`Touch.cs#L83-L729`](https://github.com/Unity-Technologies/InputSystem/blob/2fdaceac36f14640cfd84705f6a1066ea8fcc1a8/Packages/com.unity.inputsystem/InputSystem/Runtime/Plugins/EnhancedTouch/Touch.cs#L83-L729)) attaches one circular unmanaged `InputStateHistory<TouchState>` buffer per `<Touchscreen>/touch*` control:

- **`Touch` (value `struct`)**: exposes `phase`, `began`, `startTime`, `time` (`InputEvent.time` on `Time.realtimeSinceStartup` timeline — monotonic, unaffected by `Time.timeScale`), `delta` (accumulated since previous update; cleared in `Touchscreen.OnNextUpdate()`), `isTap`, `tapCount`, `history`, plus static callback hooks `onFingerDown`, `onFingerMove`, `onFingerUp` (`onFingerTap` remains commented out as `NotImplementedException`, `#L587-L593`).
- **`TouchPhase` enum** ([`Touchscreen.cs#L395-L437`](https://github.com/Unity-Technologies/InputSystem/blob/2fdaceac36f14640cfd84705f6a1066ea8fcc1a8/Packages/com.unity.inputsystem/InputSystem/Runtime/Devices/Touchscreen.cs#L395-L437)): `None`, `Began`, `Moved`, `Ended`, `Canceled`, `Stationary`. Crucially, raw `Touchscreen` / `TouchControl.phase` **never emits `Stationary`** — only `EnhancedTouch.Touch` synthesizes `Stationary` for an active finger that received no new events during the current frame (`#L433-L436`).
- **`Touch.history` (`TouchHistory`, [`TouchHistory.cs#L14-L76`](https://github.com/Unity-Technologies/InputSystem/blob/2fdaceac36f14640cfd84705f6a1066ea8fcc1a8/Packages/com.unity.inputsystem/InputSystem/Runtime/Plugins/EnhancedTouch/TouchHistory.cs#L14-L76))**:
  - Backed by a fixed-size circular buffer whose default capacity **`maxHistoryLengthPerFinger = 64`** ([`Touch.cs#L722`](https://github.com/Unity-Technologies/InputSystem/blob/2fdaceac36f14640cfd84705f6a1066ea8fcc1a8/Packages/com.unity.inputsystem/InputSystem/Runtime/Plugins/EnhancedTouch/Touch.cs#L722), setter commented out as `////TODO` at `#L607-L608`!).
  - Internally appended oldest-first, but **indexed newest-first** (`this[0]` = newest, `this[Count - 1]` = oldest via `m_History[m_StartIndex - index]`, `#L65`).
  - Captures `m_Version = history.version` at creation and throws `InvalidOperationException` if enumerated after the next input update mutates the ring buffer (`#L72-L76`).

#### `InputSettings` Defaults ([`InputSettings.cs#L783-L795`](https://github.com/Unity-Technologies/InputSystem/blob/2fdaceac36f14640cfd84705f6a1066ea8fcc1a8/Packages/com.unity.inputsystem/InputSystem/Runtime/InputSettings.cs#L783-L795))

| Property | Serialized Field | Default | Unit | Consumed By |
| :--- | :--- | :--- | :--- | :--- |
| **`defaultTapTime`** | `m_DefaultTapTime` | **`0.2f`** (`200 ms`) | `s` | `TapInteraction`, `MultiTapInteraction`, `Touchscreen.OnStateEvent` |
| **`defaultSlowTapTime`** | `m_DefaultSlowTapTime` | **`0.5f`** (`500 ms`) | `s` | `SlowTapInteraction` *(fires on **release** if held `>= 0.5 s`)* |
| **`defaultHoldTime`** | `m_DefaultHoldTime` | **`0.4f`** (`400 ms`) | `s` | `HoldInteraction` *(fires **while held** at `>= 0.4 s` via `PerformedAndStayPerformed()`)* |
| **`tapRadius`** | `m_TapRadius` | **`5`** | **raw `px`** | `Touchscreen.OnStateEvent` (`sqrMagnitude <= tapRadius²`) — **NOT `TapInteraction`!** |
| **`multiTapDelayTime`** | `m_MultiTapDelayTime` | **`0.75f`** (`750 ms`) | `s` | `MultiTapInteraction`, `Touchscreen.OnNextUpdate` (`tapCount` reset) |
| `defaultButtonPressPoint` | `m_DefaultButtonPressPoint` | **`0.5f`** | `[0, 1]` | Analog actuation threshold |
| `buttonReleaseThreshold` | `m_ButtonReleaseThreshold` | **`0.75f`** | ratio of pressPoint | Hysteresis release (`0.5 × 0.75 = 0.375`) preventing chatter |
| `defaultDeadzoneMin` / `Max` | `m_DefaultDeadzone{Min,Max}` | **`0.125f` / `0.925f`** | `[0, 1]` | Stick deadzone defaults |

Three critical source findings in Unity's `InputSystem`:
1. **Endpoint-only tap radius in `Touchscreen.cs#L714-L725`:** On release (`Ended`/`Canceled`!), `isTap` tests `(eventPtr.time - startTime) <= tapTime && (position - startPosition).sqrMagnitude <= tapRadiusSquared`. A `////REVIEW` comment notes that a finger dragged 300 px away and snapped back within 5 px in `< 200 ms` still qualifies as a tap—and `isNoneEndedOrCanceled` means even a **`Canceled` touch** passes the predicate if within time & radius! Taps synthesize a 1-frame `isTapPress = true` immediately followed by `isTapRelease = true` (`TriggerTap`, `#L1020-L1038`). `tapCount` resets in `OnNextUpdate()` once `currentTime >= startTime + tapTime + tapDelayTime` (`0.2 + 0.75 = 0.95 s` from previous press, `#L620`).
2. **`TapInteraction` lacks 2D movement slop (`TapInteraction.cs#L40`):** Literally carries `////TODO: make sure 2d doesn't move too far`. It adds a clever **`+ 0.00001f` timeout epsilon** (`context.SetTimeout(durationOrDefault + 0.00001f)`, `#L61`) so a release arriving at *exact* `durationOrDefault` succeeds instead of racing timer expiration, and caches `canceledFromTimerExpired` (`#L48-L55`, bug `ISXB-627`) so a held analog control does not immediately restart a second tap after timing out.
3. **`MultiTapInteraction` XML doc vs. code bug:** The XML doc comment at [`MultiTapInteraction.cs#L40`](https://github.com/Unity-Technologies/InputSystem/blob/2fdaceac36f14640cfd84705f6a1066ea8fcc1a8/Packages/com.unity.inputsystem/InputSystem/Runtime/Actions/Interactions/MultiTapInteraction.cs#L40) claims `tapDelay <= 0` falls back to `tapTime` (`0.2 s`), while line 65 actually uses **`InputSystem.settings.multiTapDelayTime` (`0.75 s`)**!

#### uGUI `EventSystem.pixelDragThreshold` (DPI-Scaling Caveat) & `ScrollRect` Physics

- **`EventSystem.pixelDragThreshold`** ([`EventSystem.cs#L74-L84`](https://github.com/Unity-Technologies/uGUI/blob/3f3cc29177deb7d252fd3abfe523611b2454853b/com.unity.ugui/Runtime/UGUI/EventSystem/EventSystem.cs#L74-L84)): Serialized integer `m_DragThreshold = 10` (**raw physical screen pixels**, inclusive Euclidean `(pressPos - currentPos).sqrMagnitude >= threshold * threshold` in [`PointerInputModule.cs#L397-L403`](https://github.com/Unity-Technologies/uGUI/blob/3f3cc29177deb7d252fd3abfe523611b2454853b/com.unity.ugui/Runtime/UGUI/EventSystem/InputModules/PointerInputModule.cs#L397-L403) and [`InputSystemUIInputModule.cs#L760-L766`](https://github.com/Unity-Technologies/InputSystem/blob/2fdaceac36f14640cfd84705f6a1066ea8fcc1a8/Packages/com.unity.inputsystem/InputSystem/Runtime/Plugins/UI/InputSystemUIInputModule.cs#L760-L766)). **Unity NEVER scales `pixelDragThreshold` or `InputSettings.tapRadius` (`5 px`) by `Screen.dpi` or `CanvasScaler`!** On high-density smartphones, buttons inside a `ScrollRect` become notoriously hard to tap because sub-millimeter finger roll trips drag immediately:

| Target Display | Typical PPI | `pixelDragThreshold = 10 px` (mm) | `InputSettings.tapRadius = 5 px` (mm) | Android `8 dp` Equivalent (px) |
| :--- | :---: | :---: | :---: | :---: |
| Desktop monitor (`1×`) | `96 ppi` | **`2.65 mm`** | `1.32 mm` | `5 px` |
| Android `mdpi` baseline (`1×`) | `160 ppi` | **`1.59 mm`** | `0.79 mm` | `8 px` |
| HiDPI laptop (`2×`) | `220 ppi` | **`1.15 mm`** | `0.58 mm` | `11 px` |
| iPhone Retina (`2×`) | `326 ppi` | **`0.78 mm`** | `0.39 mm` | `16 px` |
| Flagship OLED phone (`3×`) | `460 ppi` | **`0.55 mm`** | **`0.28 mm`** | `23 px` |
| QHD+ phone (`3.5×`) | `560 ppi` | **`0.45 mm`** | **`0.23 mm`** | `28 px` |

Standard production workaround: `eventSystem.pixelDragThreshold = Mathf.CeilToInt(defaultThreshold * Screen.dpi / 160f);` (guarded for `Screen.dpi == 0` when headless/unknown).
- **UI double-click speed:** Both `StandaloneInputModule` (`doubleClickTime = 0.3f`, [`StandaloneInputModule.cs#L27`](https://github.com/Unity-Technologies/uGUI/blob/3f3cc29177deb7d252fd3abfe523611b2454853b/com.unity.ugui/Runtime/UGUI/EventSystem/InputModules/StandaloneInputModule.cs#L27)) and `InputSystemUIInputModule` (`kClickSpeed = 0.3f`, [`InputSystemUIInputModule.cs#L632`](https://github.com/Unity-Technologies/InputSystem/blob/2fdaceac36f14640cfd84705f6a1066ea8fcc1a8/Packages/com.unity.inputsystem/InputSystem/Runtime/Plugins/UI/InputSystemUIInputModule.cs#L632)) hardcode **`300 ms`** — completely ignoring `InputSettings.multiTapDelayTime` (`750 ms`)! `InputSystemUIInputModule` explicitly fixes two `StandaloneInputModule` bugs by incrementing `clickCount` on valid *release* rather than press (`#L699-L719`).
- **`ScrollRect` physics** ([`ScrollRect.cs#L205-L246`](https://github.com/Unity-Technologies/uGUI/blob/3f3cc29177deb7d252fd3abfe523611b2454853b/com.unity.ugui/Runtime/UGUI/UI/Core/ScrollRect.cs#L205-L246), [`#L878-L911`](https://github.com/Unity-Technologies/uGUI/blob/3f3cc29177deb7d252fd3abfe523611b2454853b/com.unity.ugui/Runtime/UGUI/UI/Core/ScrollRect.cs#L878-L911), [`#L1107-L1110`](https://github.com/Unity-Technologies/uGUI/blob/3f3cc29177deb7d252fd3abfe523611b2454853b/com.unity.ugui/Runtime/UGUI/UI/Core/ScrollRect.cs#L1107-L1110)):
  - **Drag velocity**: `Vector3.Lerp(m_Velocity, (pos - prevPos) / dt, dt * 10)` — note `dt * 10` clamps to `1.0` if `dt >= 0.1 s` (frame-rate dependent smoothing!).
  - **Inertial decay**: `m_DecelerationRate = 0.135f` ($\approx e^{-2} = 0.13534$, matching iOS `UIScrollView.DecelerationRate.normal = 0.998^{1000} \approx 0.13506$! Half-life **`346.1 ms`**, $\lambda = -\ln(0.135) \approx 2.0025\,\text{s}^{-1}$); applied per frame as `v *= Mathf.Pow(0.135f, dt)`, snapped to `0` when `|v| < 1` unit/s.
  - **Elastic rubber band & rebound**: `RubberDelta(x, d) = (1 - 1 / (|x| * 0.55f / d + 1)) * d * sign(x)` (verbatim iOS/WebKit `c = 0.55` formula!); rebound calls `Mathf.SmoothDamp` with `m_Elasticity = 0.1f` s (`0.3f` s during mouse wheel `m_Scrolling`).

---

## 21.5 Avalonia UI (`AvaloniaUI/Avalonia`) & Kivy (`kivy/kivy`)

### 21.5.1 Avalonia UI (`AvaloniaUI/Avalonia` — 12.3.999)

#### `IPlatformSettings` Defaults & OS Overrides

Defined in [`IPlatformSettings.cs`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Avalonia.Base/Platform/IPlatformSettings.cs#L14-L40) and [`DefaultPlatformSettings.cs`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Avalonia.Base/Platform/DefaultPlatformSettings.cs#L16-L40) in device-independent pixels (`DIP`):

| Setting | `DefaultPlatformSettings` | `Win32PlatformSettings` | `AndroidPlatformSettings` | `iOS PlatformSettings` |
| :--- | :--- | :--- | :--- | :--- |
| **`GetTapSize(Touch / Pen)`** | **`10 × 10`** DIP (`#L18, #L24`) | Inherits `10 × 10` | `ScaledTouchSlop * 2 / density` (`16 × 16` at default `8 dp`; fallback `10 × 10`, [`#L159-L160`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Android/Avalonia.Android/Platform/AndroidPlatformSettings.cs#L159-L160)) | Inherits `10 × 10` ([`PlatformSettings.cs`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/iOS/Avalonia.iOS/PlatformSettings.cs#L10-L95) has **no** input overrides!) |
| **`GetTapSize(Mouse)`** | **`4 × 4`** DIP (`#L25`) | `SM_CXDRAG × SM_CYDRAG` ([`Win32PlatformSettings.cs#L25`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Windows/Avalonia.Win32/Win32PlatformSettings.cs#L25)) | Inherits `4 × 4` | Inherits `4 × 4` |
| **`GetDoubleTapSize(Touch / Pen)`** | **`50 × 50`** DIP *(comment: Win32 `TouchModeN_DtapDist`, `#L19`)* | Inherits `50 × 50` | `ScaledDoubleTapSlop * 2 / density` (`200 × 200` at default `100 dp`; fallback `16 × 16`, `#L157-L158`) | Inherits `50 × 50` |
| **`GetDoubleTapSize(Mouse)`** | **`4 × 4`** DIP (`#L34`) | `SM_CXDOUBLECLK × SM_CYDOUBLECLK` (`#L34`) | Inherits `4 × 4` | Inherits `4 × 4` |
| **`GetDoubleTapTime(type)`** | **`500 ms`** (`#L38`) | `GetDoubleClickTime()` (`#L39`) | `ViewConfiguration.MultiPressTimeout` on API 31+ (`300 ms`), else fallback `500 ms` (`#L149-L152`) | Inherits `500 ms` |
| **`HoldWaitDuration`** | **`300 ms`** (`#L40`) | Inherits `300 ms` | `ViewConfiguration.LongPressTimeout` (`400 ms` default; fallback `300 ms`, `#L147`) | Inherits `300 ms` |

Notice the clever Android workaround in [`AndroidPlatformSettings.cs#L183-L204`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Android/Avalonia.Android/Platform/AndroidPlatformSettings.cs#L183-L204): on `ACTION_CONFIGURATION_CHANGED`, Android's `Context` may still return stale `ViewConfiguration` values synchronously inside `OnReceive`, so Avalonia postpones `UpdateInputConfigValues()` by **`100 ms`** via `DispatcherTimer`. Also beware a **`2×` inflation quirk** in `Gestures.cs#L124-L125`: `new Rect(origin, new Size()).Inflate(new Thickness(tapSize.Width, tapSize.Height))` adds `tapSize` to **both** left/right and top/bottom edges—producing a **`20 × 20` DIP box** (`±10` DIP) for default touch tap, and **`32 × 32` dp** (`±16 dp` = **2× Android's `8 dp` touch slop!**) on Android!

#### `GestureRecognizer` Architecture & Built-In Recognizers

Each `InputElement` owns a lazy [`GestureRecognizerCollection`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Avalonia.Base/Input/GestureRecognizers/GestureRecognizerCollection.cs#L10-L126) holding [`GestureRecognizer`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Avalonia.Base/Input/GestureRecognizers/GestureRecognizer.cs#L3-L45) subclasses. When a recognizer activates, `Capture(pointer)` calls `Pointer.CaptureGestureRecognizer(this)` (a separate capture slot from `Pointer.Captured`, managed in [`Pointer.cs#L70-L128`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Avalonia.Base/Input/Pointer.cs#L70-L128) with a **cancellable `PointerCaptureChangingEventArgs`** routed event along the ancestor chain up to the common parent!) and calls `_currentPointerEventArgs?.PreventGestureRecognition()`, halting sibling recognizer iteration (`GestureRecognizerCollection.cs#L103, #L119`).

> [!IMPORTANT]
> **There is NO `HoldingGestureRecognizer` class or `HoldingDuration` property in Avalonia 12 (`b90a75d7`):** Tap, DoubleTap, RightTap, and Holding are **not** `GestureRecognizer` subclasses at all—they are synthesized by the internal static class [`Avalonia.Input.Gestures`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Avalonia.Base/Input/Gestures.cs#L10-L190) listening to `RouteFinished` on `PointerPressedEvent`, `PointerReleasedEvent`, and `PointerMovedEvent` in the `Bubble` route, using `IPlatformSettings.HoldWaitDuration` (**`300 ms`** default — the shortest default long-press timeout of any UI toolkit audited in this manual!).

| Component | Pointer Types | Threshold / Timing | Velocity / Physics | Notable Source Quirks |
| :--- | :--- | :--- | :--- | :--- |
| **`ScrollGestureRecognizer`** ([`ScrollGestureRecognizer.cs`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Avalonia.Base/Input/GestureRecognizers/ScrollGestureRecognizer.cs#L10-L342)) | `Touch` or `Pen` (left button) | `ScrollStartDistance = GetTapSize(Touch).Height / 2` (**`5` DIP** default, strict `>` per axis; subtracts slop from `_trackedRootPoint` at `#L212-L214` to avoid start jump). | Uses **`VelocityTracker`** (LSQ2 quadratic fit, see below). Pause guard: `e.Timestamp - _lastMoveTimestamp > 200 ms` cancels inertia (`#L278`). Decay: `v(t) = v_0 * 0.15^t` (`InertialResistance = 0.15`, $\lambda \approx 1.897\,\text{s}^{-1}$, half-life **`365.4 ms`**); `InertialScrollSpeedEnd = 5 px/s` (`#L13-L14`, `#L310`). `ScrollViewer.IsScrollInertiaEnabled` defaults `true` ([`ScrollViewer.cs#L138-L141`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Avalonia.Controls/ScrollViewer.cs#L138-L141)). | **Two major bugs**: (1) `s_defaultScrollStartDistance` is frozen in a `static readonly int` field (`#L22`) at type initialization time. (2) **Dual-axis `// NO-OP` inertia bug (`#L322-L335`)**: when *both* `CanVerticallyScroll` and `CanHorizontallyScroll` are `true`, when *both* speeds fall below `5 px/s`, it executes `// NO-OP` and reschedules `RequestAnimationFrame` indefinitely instead of calling `EndGesture()`, while if only *one* axis is slow it falls into `else if` and terminates inertia prematurely! Also `ScrollContentPresenter.cs#L735-L748` integrates remaining distance via a `0.016f` Riemann loop instead of closed-form $\frac{v_0(0.15^T - 1)}{\ln 0.15}$. |
| **`VelocityTracker`** *(internal, Flutter/Android LSQ2 port)* ([`VelocityTracker.cs`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Avalonia.Base/Input/GestureRecognizers/VelocityTracker.cs#L61-L238)) | Used by `ScrollGestureRecognizer` | `HistorySize = 20`, `HorizonMilliseconds = 100`, `AssumePointerMoveStoppedMilliseconds = 40`, `MinSampleSize = 3`. | Unweighted (`w = 1.0`) degree-2 polynomial least squares (`LeastSquaresSolver.Solve(2, ...)`, tolerance `1e-10`), `v = c_1 * 1000` `px/s`. Clamped by `GetFlingVelocity()` to **`[50.0, 8000.0]` DIP/s** (`#L67-L68`, `#L202`). | Uses a live `Stopwatch _sinceLastSample` (`#L99`) to check the 40 ms stop timeout — non-deterministic in synthetic headless unit tests that inject fake `TimeSpan` timestamps without sleeping! |
| **`PinchGestureRecognizer`** ([`PinchGestureRecognizer.cs`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Avalonia.Base/Input/GestureRecognizers/PinchGestureRecognizer.cs#L5-L138)) | `Touch` or `Pen` (2 fingers) | Immediate on 2nd `PointerPressed` (no span/angle slop); captures *both* pointers immediately (`#L82-L84`). | `scale = distance / _initialDistance`; `angle = atan2(dx, -dy) * 180/π + 180` (`[0°, 360°]`); `angleDelta = _previousAngle - degree`. | (1) No `_initialDistance == 0` guard (`NaN`/`Infinity` if two pointers share exact coordinates). (2) **`_previousAngle - degree` has NO `±360°` wrap-around** (`#L44`), emitting a spurious `±360°` angle jump whenever the finger vector crosses vertical! (3) `_origin` midpoint is frozen at press (`#L78`). |
| **`PullGestureRecognizer`** ([`PullGestureRecognizer.cs`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Avalonia.Base/Input/GestureRecognizers/PullGestureRecognizer.cs#L6-L136)) | `Touch` or `Pen` (1 finger) | Edge initiation strip: `max(MinPullDetectionSize, 0.1 * dim)` where **`MinPullDetectionSize = 50` DIP** (`#L8`, `#L98-L108`). Supports 4 `PullDirection` values. | None (raw monotonic displacement from `_initialPosition`). | Captures pointer on **very first `PointerMoved`** (`#L46`) even if movement is `0.1 px` or in the *opposite* direction (`delta = default`)! |
| **`SwipeGestureRecognizer`** ([`SwipeGestureRecognizer.cs`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Avalonia.Base/Input/GestureRecognizers/SwipeGestureRecognizer.cs#L15-L224)) | `Touch`, `Pen` (optional `IsMouseEnabled = false`) | `Threshold = 0` → dynamically reads `GetTapSize(Touch).Height / 2` (**`5` DIP** default, `#L213-L223`), subtracts threshold on start (`#L145-L151`). | Discrete paging (no inertia): **50/50 EMA** `_velocity = _velocity * 0.5 + (delta / elapsedSec) * 0.5` timed with `Stopwatch.GetTimestamp()` (`#L161-L168`). | Unlike `ScrollGestureRecognizer`, queries `IPlatformSettings` dynamically instead of freezing in a `static readonly` field. |
| **`Gestures` *(static: Tap / DoubleTap / RightTap / Holding)*** ([`Gestures.cs`](https://github.com/AvaloniaUI/Avalonia/blob/b90a75d728a5e5714e561e52f000a66ff251bc41/src/Avalonia.Base/Input/Gestures.cs#L10-L190)) | All (`IsHoldWithMouseEnabled` opt-in for mouse) | Hold timer: `settings.HoldWaitDuration` (**`300 ms`**). Hold move rect: **hardcoded `Size(4, 4)`** inflated to **`8 × 8` DIP** (`±4`, `#L168-L176`)! Tap rect: `Inflate(GetTapSize)` (`±10` DIP touch). | N/A | (1) Hardcoded `4 × 4` hold slop ignores `GetTapSize(PointerType.Touch)` (`10 × 10`). (2) Completing `Holding` on release **automatically emits `RightTapped`** (`#L137-L139`). (3) **Process-wide `static s_gestureState`** (`#L29`): a second simultaneous finger cancels the first finger's pending hold (`#L59-L76`). (4) Fires `DoubleTapped` on even `ClickCount % 2 == 0` **press** (not release) and suppresses subsequent `Tapped` on release (matching UWP, `#L101-L144`). |

---

### 21.5.2 Kivy (`kivy/kivy` — 3.0.0.dev0)

#### `kivy/config.py` Migration-Aware Defaults

Kivy initializes its configuration inside a sequential schema-migration loop (`version = 0 .. 28` in [`kivy/config.py#L866-L1016`](https://github.com/kivy/kivy/blob/68f325d119d9bbf2f9a2cfb8cd34eb6f42869e81/kivy/config.py#L866-L1016)). Reading only the `version == 3` block without tracing `version == 7` and `version == 8` yields outdated values (most famously `scroll_timeout = 55`, which was superseded by **`250`** in v8!):

| INI Section | Key | Effective Default (v28) | Unit / Scale | Introduced / Migrated | Docstring Discrepancy / Source |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `[widgets]` | **`scroll_timeout`** | **`250`** | `ms` | Added `55` in v3 (`#L860`); **upgraded `55 → 250` in v8** (`#L893-L894`) | Time window in which finger must move `scroll_distance` before `ScrollView` forwards touch to child |
| `[widgets]` | **`scroll_distance`** | **`20`** | `sp` *(formatted `"{}sp"` in `scrollview.py#L478`)* | Added v3 (`#L861`) | `ScrollView.scroll_wheel_distance` also defaults to `'20sp'` (`scrollview.py#L524`) |
| `[widgets]` | `scroll_friction` | **`1.`** (`1.0`) | float *(legacy)* | Added v3 (`#L862`) | Retained for config compatibility; `KineticEffect.friction` defaults to **`0.05`** |
| `[widgets]` | `scroll_stoptime` | **`300`** | `ms` *(legacy)* | Added v6 (`#L882`) | Legacy scroll config key |
| `[widgets]` | `scroll_moves` | **`5`** | count *(legacy)* | Added v6 (`#L883`) | Legacy scroll config key |
| `[postproc]` | **`double_tap_time`** | **`250`** | `ms` | v0 (`#L868`) | **Press-to-press** (`time_start - prev.time_start`) |
| `[postproc]` | **`double_tap_distance`** | **`20`** | **normalized `0–1000` (`÷ 1000 = 0.02` of window!)** | v0 (`#L867`) | Anisotropic ellipse on non-square displays! |
| `[postproc]` | **`triple_tap_time`** | **`375`** | `ms` | Added v7 (`#L890`) | **`tripletap.py#L26` docstring erroneously shows `250`!** |
| `[postproc]` | **`triple_tap_distance`** | **`20`** | normalized `0–1000` (`0.02`) | Added v7 (`#L889`) | Compared in `(sx, sy) ∈ [0, 1]²` |
| `[postproc]` | **`retain_time`** | **`0`** *(disabled)* | `ms` | v0 (`#L874`) | When `> 0`, delays `'end'` to revive dropped touches |
| `[postproc]` | **`retain_distance`** | **`50`** | normalized `0–1000` (`0.05` of window!) | v0 (`#L873`) | Euclidean in `(sx, sy)` |
| `[postproc]` | `jitter_distance` | **`0`** *(disabled)* | float `[0, 1]` *(NOT `0–1000`!)* | v0 (`#L870`) | **Scale bug vs. docs!** `config.py#L174` says `0–1000`, `dejitter.py#L39` reads raw `getfloat` in `[0, 1]`! |
| `[postproc]` | `jitter_ignore_devices` | `'mouse,mactouch,'` | CSV string | v0 (`#L871-L872`) | Exempts precise pointing devices from dejittering |

#### Input Post-Processors (`kivy/input/postproc/`)

- **`InputPostprocDoubleTap`** ([`doubletap.py#L15-L101`](https://github.com/kivy/kivy/blob/68f325d119d9bbf2f9a2cfb8cd34eb6f42869e81/kivy/input/postproc/doubletap.py#L15-L101)) & **`InputPostprocTripleTap`** ([`tripletap.py#L17-L106`](https://github.com/kivy/kivy/blob/68f325d119d9bbf2f9a2cfb8cd34eb6f42869e81/kivy/input/postproc/tripletap.py#L17-L106)):
  - Compute Euclidean distance in **aspect-ratio-distorted normalized `[0, 1]` coordinates** `(sx, sy)` against previous touch's *origin* `(osx, osy)` (`distance > dist / 1000.0`). On a `1080 × 2400` 460 ppi phone, `double_tap_distance = 20` (`0.02`) yields **`21.6 px` (`1.19 mm`) horizontally** vs. **`48.0 px` (`2.65 mm`) vertically**! On a `1920 × 1080` 96 ppi desktop monitor, it balloons to **`38.4 px` (`10.16 mm`) horizontally** vs. **`21.6 px` (`5.71 mm`) vertically**!
  - Measure **`time.time()`** (non-monotonic wall clock — vulnerable to NTP clock adjustments!) from `touch.time_start` (**press-to-press**). `TripleTap` clears `touch.is_double_tap = False` when setting `touch.is_triple_tap = True` (`tripletap.py#L82-L83`).
- **`InputPostprocRetainTouch`** ([`retaintouch.py#L15-L93`](https://github.com/kivy/kivy/blob/68f325d119d9bbf2f9a2cfb8cd34eb6f42869e81/kivy/input/postproc/retaintouch.py#L15-L93)): Buffers `'end'` events for `retain_time` ms (when `> 0`); if a new `'begin'` of the same provider class arrives within `retain_distance / 1000` (`0.05` normalized), suppresses both `'end'` and `'begin'` and aliases subsequent `'update'` events to the original touch object — an embedded/optical-tabletop anti-dropout filter (Section 22).
- **`InputPostprocDejitter`** ([`dejitter.py#L20-L74`](https://github.com/kivy/kivy/blob/68f325d119d9bbf2f9a2cfb8cd34eb6f42869e81/kivy/input/postproc/dejitter.py#L20-L74)): Drops `'update'` events whose **taxicab ($L_1$) distance** `|sx - last_sx| + |sy - last_sy|` is `<= jitter_distance`.

#### Kinetic Scrolling, `ScrollView` & Kivy 3.0's `DampedScrollEffect`

- **`ScrollView`** ([`scrollview.py#L761`](https://github.com/kivy/kivy/blob/68f325d119d9bbf2f9a2cfb8cd34eb6f42869e81/kivy/uix/scrollview.py#L761), [`#L1578-L1586`](https://github.com/kivy/kivy/blob/68f325d119d9bbf2f9a2cfb8cd34eb6f42869e81/kivy/uix/scrollview.py#L1578-L1586)): Defaults `effect_cls = DampedScrollEffect`. Crucially, inside touch handling, `ScrollView` accumulates **total path length** (`ud["dx"] += abs(touch.dx); ud["dy"] += abs(touch.dy)`) rather than net displacement from press — so high-frequency oscillating jitter (`+2, -2, +2, -2...`) eventually trips `scroll_distance` (`20sp`) even if the finger stays stationary on a button! (The same cumulative path length is used in [`ScrollEffect.update()`](https://github.com/kivy/kivy/blob/68f325d119d9bbf2f9a2cfb8cd34eb6f42869e81/kivy/effects/scroll.py#L117-L126) against `drag_threshold = '20sp'`.)
- **`KineticEffect`** ([`kinetic.py#L53-L199`](https://github.com/kivy/kivy/blob/68f325d119d9bbf2f9a2cfb8cd34eb6f42869e81/kivy/effects/kinetic.py#L53-L199)):
  - **Defaults**: `friction = 0.05`, `max_history = 5` (`deque`), `min_distance = 0.1`, `min_velocity = 0.5`, `std_dt = 0.017` (`s`).
  - **Velocity on `stop()`** (`#L168-L177`): 2-point secant `distance / max(|duration|, 0.0001)` from the oldest entry inside (or immediately prior to) a **`10 / 60 s ≈ 166.7 ms`** window, across at most 5 samples.
  - **Forward-Euler friction hazard** (`#L196`):
    $$v_{k+1} = v_k - v_k \cdot \text{friction} \cdot \frac{\Delta t}{\text{std\_dt}} = v_k \left(1 - \frac{0.05}{0.017}\,\Delta t\right)$$
    At 60 Hz ($\Delta t = 1/60\,\text{s}$), the per-frame multiplier is `0.95098` (1-second retention $\approx 0.04901$, continuous equivalent $\lambda \approx 2.941\,\text{s}^{-1}$). However, because it is **explicit forward Euler** rather than `exp(-λ * dt)`, any GC pause or frame stall with **$\Delta t > 0.017 / 0.05 = 0.340\,\text{s}$** causes $(1 - 2.941\,\Delta t) < 0$, **reversing scroll direction** (and diverging exponentially for $\Delta t > 0.680\,\text{s}$)!
- **`DampedScrollEffect` (Kivy 3.0.0 rewrite, [`dampedscroll.py#L40-L199`](https://github.com/kivy/kivy/blob/68f325d119d9bbf2f9a2cfb8cd34eb6f42869e81/kivy/effects/dampedscroll.py#L40-L199)):** Replaced the numerically unstable Kivy 1.7–2.x spring with:
  - **Overscroll resistance**: `rubber_band_coeff = 0.55`, implementing `(1.0 - 1.0 / (x * 0.55 / dim + 1.0)) * dim` *(commented as "logarithmic" though mathematically **rational / hyperbolic** — the exact iOS/WebKit formula!)* scaled by an extra `0.5×` differential multiplier during manual drag (`#L197`).
  - **Bounce-back spring**: `spring_mass = 1.0`, `spring_stiffness = 100.0`, `min_overscroll = 0.5`, critically damped $c = 2\sqrt{km} = 20.0$ — remarkably, the **exact same ODE** $y'' + 20 y' + 100 y = 0$ ($\omega_0 = 10\,\text{rad/s}$) as GTK 4's `GtkKineticScrolling` overshoot (`m = 20, k = 100`), except integrated via semi-implicit Euler (`v += a * dt; x += v * dt`, unstable if $\Delta t > 0.1\,\text{s}$!) instead of GTK 4's closed-form $(c_1 + c_2 t)e^{-10t}$.

---

## 21.6 Master Cross-Toolkit Comparison Table

The table below places all **7 upstream-audited toolkits** directly alongside **9 cross-referenced platform/framework baselines** (verified against Sections 1, 2, 3, and 17 of this manual).

| Toolkit / Platform | Unit | Touch / Scroll Slop *(norm)* | Drag Slop (Mouse / DnD) | Tap Max Duration | Double-Tap Max / Min Time | Double-Tap Spatial Slop | Long-Press Timeout & Slop | Min / Max Fling Velocity | Velocity Tracker Algorithm | Fling Physics & Overscroll | Conflict-Resolution / Grab Model |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Qt 6** (`6.13.0-alpha1`) | logical `px` | `10 px` (`TapHandler` / `DragHandler`); `15 px` `FlickStartDistance` (`>` per-axis) | `10 px` (`startDragDistance`; `startDragTime = 500 ms`; iOS `300 ms`) | `< 800 ms` (`longPressThreshold`; unbounded if `0`) | **`400 ms`** *(release→release)* / none *(Win: `GetDoubleClickTime`, macOS: `NSEvent`, OHOS: `300 ms`)* | **`10 px`** touch *(`2 × 5`; static-default bug on Android!)*; **`5 px`** mouse *(Android mouse: `0.15 in`)* (`<` $L_2$) | **`800 ms`** *(macOS/GTK3: `500 ms`)*; `10 px` *(disabled in `DragWithinBounds`)* | **`75`** / **`2500`** `px/s` *(boost up to `3.0×`)* | `QEventPoint`: 1st-order EMA (`α = 0.7`, sample-index); `Flickable`: 3-sample ring avg (drops newest `DISCARDSAMPLES = 0`), `100 ms` pause cutoff | **Constant accel** (`1500 px/s²`, pixel-rounded target); drag `0.5×` / `atan` overshoot (`max 150 px`); `InQuad` + `OutExpo` `400 ms` rebound | Per-point **1 `exclusiveGrabber` + N `passiveGrabbers`**; bilateral `grabPermissions` bitmask (default `0xF6`) |
| **GTK 4** (`4.25.2`) | logical `px` | `8 px` DnD (`>` $L_\infty$); **`0 px`** in `GtkGestureDrag`; `GtkGesturePan` `FACTOR = 2` (`±26.57°`) | **`8 px`** (`gtk-dnd-drag-threshold`, `>` $L_\infty$) | Unbounded | **`400 ms`** (`gtk-double-click-time`) / none | **`5 px`** mouse (`<` $L_\infty$, surface coords); **unbounded for touch** in `GtkGestureClick`! | **`500 ms`** × `delay-factor` (`0.5–2.0`, def `1.0`); `8 px` (`>` $L_\infty$) | None (`0` emitted) / Unbounded *(accum boost up to `6.0×`)* | `GtkGestureSwipe`: **2-pt secant** over `150 ms` `GArray` *(int-truncated coords, no `begin`)* | **Analytical ODE**: exp decay $m = 4\,\text{s}^{-1}$ ($0.0183$/s), stop `< 0.1 px/s`; **critically damped spring** $m = 20, k = 100$ (`max 100 px`) | 3-phase `Capture → Target → Bubble`; monotonic `NONE → CLAIMED → DENIED` lattice + `gtk_gesture_group()` + press replay |
| **LVGL** (`10.0.0-dev`) | raw `px` (`int32`) | **`10 px`** (`scroll_limit`); swipe **`50 px`** (`gesture_min_distance`, `>` $L_\infty$) | `10 px` (same as touch) | `< 400 ms` (`long_press_time`) | **`400 ms`** *(release→release)* / none *(cycles 1/2/3 mod 3)* | **`10 px`** *(reuses `scroll_limit`, `<=` $L_2^2$)* | **`400 ms`** (`repeat = 100 ms`); cancels if `scroll_obj != NULL` | Swipe: **`3 px/tick`** (`90.9 px/s` @ 33 ms) / Unbounded | **Q9 fixed-point linear age sum** (`vect_hist[8]`, `99 ms` horizon): `x*(512 - 512*t/99)/512` | **Per-tick integer geo decay** `trunc(v * 90 / 100)` @ `33 ms` *(frame-rate coupled!)*; elastic `diff / 4` | Single active `act_obj` / `scroll_obj`; scroll preempts swipe & long-press; `GESTURE_BUBBLE` ancestor walk |
| **Godot 4** (`4.8.0-rc`) | viewport `px` | `ScrollContainer`: **`0 px`** (`scroll_deadzone`, `>` $L_\infty$) | **`10 px`** (`gui/common/drag_threshold`, `>` $L_2$, mouse-only) | Platform backend | Platform backend (Android `GestureDetector`, iOS `tapCount > 1`) | Platform backend | Android: OS; iOS: **`500 ms`**, `10 pt` *per-step* (`touchesMoved:` only!) | None / Unbounded | `Input::VelocityTrack`: **disjoint `100 ms` bucket** (`max 3.0 s`) *(`0` for `< 100 ms`!)*; `ScrollContainer`: `diff / dt` | **Constant accel** `1000 px/s²` (`ScrollContainer`), hard clamp (no overscroll; diagonal sign bug) | Implicit `gui.touch_focus[index]` capture + `accept_event()` + `DEVICE_ID_EMULATION` filter |
| **Unity** (`InputSystem 1.20.3` / `uGUI 7.1.0`) | **raw physical `px`** | `tapRadius`: **`5 px`** (`<=` $L_2$); uGUI **`10 px`** (`>=` $L_2$, **no DPI scaling!**) | **`10 px`** (`EventSystem.pixelDragThreshold`, raw `px`) | **`200 ms`** (`defaultTapTime`); `SlowTap`: **`≥ 500 ms`** | `InputSettings`: **`750 ms`**; uGUI: **`300 ms`** *(hardcoded!)* / none | **`5 px`** endpoint-only in `Touchscreen`; same `GameObject` in uGUI | **`400 ms`** (`defaultHoldTime`); no built-in 2D slop | Stop `< 1` unit/s / Unbounded | `ScrollRect`: `Lerp(v, Δp/dt, 10·dt)` (frame-rate dependent); no tracker in `EnhancedTouch` | **Exp decay** `0.135^dt` ($\approx e^{-2 dt}$); WebKit `RubberDelta` ($c = 0.55$); `SmoothDamp` (`elasticity = 0.1 s`) | `EventSystem` raycast + `IDragHandler` / `IPointerClickHandler`; `EnhancedTouch` raw polling + `TouchHistory[64]` |
| **Avalonia UI** (`12.3.999`) | DIP (`1/96 in`) | `Scroll` / `Swipe`: **`5 DIP`** (`GetTapSize/2`, `>` axis); Tap box: **`±10 DIP`** | **`4 × 4` DIP** *(Win32: `SM_CXDRAG`)* | Unbounded | **`500 ms`** *(Win32: OS; Android API 31+: `300 ms`)* / none | **`50 × 50` DIP** *(Android: `200 dp`)*; mouse `4 × 4` | **`300 ms`** (`HoldWaitDuration`; Android: `400 ms`); **`±4 DIP`** *(hardcoded!)* | **`50`** / **`8000`** DIP/s (`VelocityTracker`) | `Scroll`: **LSQ2** (20 buf, `100 ms`, min 3, `40 ms` stop); `Swipe`: **50/50 EMA** | **Exp decay** `0.15^t` ($\lambda \approx 1.897\,\text{s}^{-1}$), stop `≤ 5 DIP/s` *(2D `// NO-OP` bug!)*; `200 ms` pause cutoff | `Pointer.CaptureGestureRecognizer()` + cancellable `PointerCaptureChanging` + `PreventGestureRecognition()` |
| **Kivy** (`3.0.0.dev0`) | `sp` / norm `[0,1]` | **`20 sp`** (`scroll_distance`, **path length** `Σ\|Δ\|`!) | `20 sp` (`ScrollEffect.drag_threshold`) | Unbounded *(scroll gate `250 ms`)* | **`250 ms`** dbl / **`375 ms`** tpl *(press→press)* / none | **`0.02`** normalized `[0, 1]` (`double/triple_tap_distance = 20`, **anisotropic!**) | None built-in | Stop `≤ 0.5` px/s / Unbounded | `KineticEffect`: **2-pt secant** (`deque(5)`, `10/60 ≈ 166.7 ms` window) | **Forward Euler** `v*(1 - 0.05·dt/0.017)` *(unstable `dt > 0.34 s`!)*; Kivy 3 `DampedScrollEffect`: $c = 0.55$ + spring $k = 100, c = 20$ | `ScrollView` delayed child dispatch (`scroll_timeout = 250 ms`) + `touch.grab(widget)` + postproc chain |
| *Cross-Ref: Android AOSP* *(§1–2)* | `dp` (`1/160 in`) | `8 dp` (`TOUCH_SLOP`); `16 dp` paging | `8 dp` | `100 ms` (`TAP_TIMEOUT` press confirm) | `300 ms` / **`40 ms`** (`DOUBLE_TAP_MIN_TIME`) | `100 dp` (`DOUBLE_TAP_SLOP`, `1.5×` on `XLARGE`); per-tap `8 dp` | `400 ms` (`DEFAULT_LONG_PRESS_TIMEOUT`); `8 dp` | `50` / `8000` dp/s | `VelocityTracker`: **LSQ2** (deg 2) / **IMPULSE** (kinetic energy, axis-dependent) | `OverScroller` spline (`DECELERATION_RATE ≈ 2.3582`) + edge stretch | `onInterceptTouchEvent` top-down + `requestDisallowInterceptTouchEvent` |
| *Cross-Ref: Jetpack Compose* *(§1)* | `dp` | `8 dp` (via `AndroidViewConfiguration`) | `8 dp` | Inherits `ViewConfiguration` | `300 ms` / `40 ms` | `100 dp` (via `ViewConfiguration`) | `400 ms`; `8 dp` | `50` / `8000` dp/s | Android `VelocityTracker` / Compose LSQ2 | `SplineBasedFloatDecayAnimationSpec` (`OverScroller` spline) | 3-pass `Initial` → `Main` → `Final` coroutine `consume()` |
| *Cross-Ref: Apple UIKit* *(§3, §16)* | `pt` | `~10 pt` pan hysteresis `[empirical]` | N/A (touch) | `[closed-source]` | `~350 ms` `[empirical]` / none | `[closed-source]` | **`500 ms`** (`0.5 s`); **`10 pt`** (`allowableMovement`) | `[closed-source]` | 3-interval weighted avg `[empirical]` (`0.6 / 0.35 / 0.05` in Flutter clone) | Exp `0.998/ms` (`0.135/s` normal), `0.99/ms` fast; rational rubber-band $c = 0.55$ | Distributed `UIGestureRecognizer` state machines; pairwise `require(toFail:)` / delegate |
| *Cross-Ref: Apple SwiftUI* *(§3)* | `pt` | `10 pt` (`DragGesture.minimumDistance`) | `10 pt` | Inherits system | Inherits system | Inherits system | **`500 ms`**; **`10 pt`** (`LongPressGesture`) | Inherits `UIScrollView` | Platform native | Inherits `UIScrollView` / `ScrollView` | Declarative `Simultaneous`, `Sequence`, `Exclusive` value structs |
| *Cross-Ref: Windows Win32 / WinRT* *(§3, §17)* | `px` / DIP / `HIMETRIC` | Cross-slide `2.7 mm` (~10 px) | **`4 px`** (`SM_CXDRAG` / `SM_CYDRAG`) | `[closed-source]` | **`500 ms`** (`GetDoubleClickTime`, max `5000 ms`) / none | Mouse **`4 px`** (`SM_CXDOUBLECLK`) | `[closed-source]` | Native `DirectManipulation` | Native `InteractionContext` / `DirectManipulation` | Off-thread `DirectManipulation` inertia & overpan elasticity | `InteractionContext` (`Ninput.dll`) + `DirectManipulation` compositor handoff |
| *Cross-Ref: Flutter* *(§3)* | `lp` (`~1/160 in`) | **`18.0 lp`** (`kTouchSlop`); 2D pan **`36.0 lp`** | **`1.0 lp`** (`2.0 lp` 2D pan) | `150 ms` (`kHoverTapTimeout`, *unused*) | **`300 ms`** *(down→down)* / **`40 ms`** *(up→down)* | **`100.0 lp`** (`kDoubleTapSlop`); per-tap `18.0 lp` | **`500 ms`** (`kLongPressTimeout`); `18.0 lp` | **`50`** / **`8000`** lp/s | **LSQ2** (20 buf, `100 ms`, min 3, `40 ms` stop); iOS clone `0.6/0.35/0.05` | `BouncingScrollSimulation` (`0.135^t`, diff rubber-band $c = 0.52$) / Android `Clamping` | Per-pointer **Gesture Arena** (`GestureArenaManager`, first accept / deepest on sweep) |
| *Cross-Ref: RNGH (`v2.29` / `v3.5.1`)* *(§3)* | `pt` / `dp` | Platform (`8 dp` Android / UIKit) | Platform | **`500 ms`** (`maxDurationMs`) | **`200 ms`** *(source `DEFAULT_MAX_DELAY_MS`)* / none | Unbounded unless `maxDist` / `maxDelta*` set | **`500 ms`**; **`10 pt` / `10 dp`** | Platform | iOS `UIPan` / Android `VelocityTracker` | Delegates to native scroll / Reanimated | Synchronous UI-thread `Simultaneous`, `Exclusive`, `Race` |
| *Cross-Ref: Linux `libinput`* *(§3)* | `mm` | **`1.3 mm`** tap move; `1.5 mm` pinch; `5 mm` 3fg *(touchpad only)* | `0.25 mm` jitter margin | **`180 ms`** (`DEFAULT_TAP_TIMEOUT_PERIOD`) | Tap-drag **`160 + 20n` ms** (`180/200/220`) / none | N/A (client toolkit) | **`180 ms`** hold (`40 ms` quick); **`0.5 mm`** | N/A | N/A *(touchscreens forwarded raw)* | Delegated to Wayland/X clients | Internal C touchpad state machine (`evdev`) |
| *Cross-Ref: ChromeOS / Android `libgestures`* *(§17)* | `mm` | **`2.0 mm`** (`tap_move_dist_`) | — | **`200 ms`** (`tap_timeout_`) | **`150 ms`** (`inter_tap_timeout_`) / none | — | `300 ms` (`tap_drag_timeout_`) | **`10.0 mm/s`** (`fling_buffer_min_avg_speed_`) / — | **10-frame** ring buffer (suppresses zero-length frames) | Emits fling gesture to Ozone / Android (`30 + 55 ms` fling-stop) | Filter-interpreter pipeline (`FlingStopFilterInterpreter`, etc.) |

### Physical-Size Normalization Snapshot (Flagship Phone vs. Desktop)

Converting each audited toolkit's default touch/scroll slop and double-tap spatial slop into **physical millimeters** on a `1080 × 2400` flagship smartphone (`460 ppi`, `3.0×` scale factor) versus a `1920 × 1080` desktop monitor (`96 ppi`, `1.0×` scale) reveals a **> 10× physical spread**:

| Toolkit | Touch / Scroll Slop @ 460 ppi Phone (`3×`) | Touch / Scroll Slop @ 96 ppi Desktop (`1×`) | Double-Tap Slop @ 460 ppi Phone (`3×`) | Double-Tap Slop @ 96 ppi Desktop (`1×`) |
| :--- | :---: | :---: | :---: | :---: |
| **Qt 6** (`startDragDistance = 10` logical; `touchDoubleTapDistance = 10`) | `1.66 mm` *(30 phys px)* | `2.65 mm` *(10 px)* | `1.66 mm` *(Android mouse: `3.81 mm`!)* | `1.32 mm` mouse / `2.65 mm` touch |
| **GTK 4** (`gtk-dnd-drag-threshold = 8` logical) | `1.33 mm` *(24 phys px)* | `2.12 mm` *(8 px)* | **∞** *(touch unchecked!)* | `1.32 mm` *(mouse `5 px`)* |
| **LVGL** (`scroll_limit = 10` raw `px`) | **`0.55 mm`** *(raw 10 px)* | `2.65 mm` *(10 px)* | **`0.55 mm`** *(raw 10 px)* | `2.65 mm` *(10 px)* |
| **Godot 4** (`scroll_deadzone = 0`; `drag_threshold = 10`) | **`0.00 mm`** scroll / `0.55–1.66 mm` drag | **`0.00 mm`** scroll / `2.65 mm` drag | OS backend | OS backend |
| **Unity** (`pixelDragThreshold = 10`, `tapRadius = 5` raw `px`) | **`0.55 mm`** drag / **`0.28 mm`** tap | `2.65 mm` drag / `1.32 mm` tap | **`0.28 mm`** *(raw 5 px)* | `1.32 mm` *(raw 5 px)* |
| **Avalonia** (`ScrollStartDistance = 5` DIP; `TouchDoubleTapSize = 50` DIP) | `0.83 mm` *(Android: `1.33 mm`)* | `1.32 mm` | `8.28 mm` *(Android: `~31.8 mm` box!)* | `13.23 mm` touch / `1.06 mm` mouse |
| **Kivy 3** (`20 sp` scroll; `0.02` norm dbl-tap) | `3.31 mm` *(`3×` sp)* | `5.29 mm` *(`1×` sp)* | **`1.19 mm` (X) × `2.65 mm` (Y)** | **`10.16 mm` (X) × `5.71 mm` (Y)** |
| *Baseline: Android `8 dp` / `100 dp`* | `1.33 mm` (`24 px` @ 3×) | — | `16.57 mm` (`300 px` @ 3×) | — |

---

## 21.7 Subtle Source-Level Workarounds, Failure Modes & Design Lessons for Independent Gesture Libraries

When engineering or testing an independent gesture library (such as Hammer.js or a custom web/cross-platform recognizer), the upstream source code inspected across Sections 21.1–21.5 yields concrete **patterns to adopt**, **production bugs to avoid**, and **mandatory edge-case tests**.

### A. Patterns Worth Adopting

1. **Dual-tier passive + exclusive capture (Qt 6 `passiveGrabbers` + bilateral `approveGrabTransition()`):** A pure `setPointerCapture` / single-owner model forces either fragile global `window` listeners or premature cancellation of sibling recognizers. Allowing multiple non-blocking *passive* observers to follow a pointer until one passes its threshold and requests *exclusive* ownership—with **both** the requester and current owner able to approve or veto the takeover (`grabPermissions = 0xF6` blocking same-type fights by default)—cleanly solves nested scrollables, tap-inside-drag, and simultaneous pinch+pan.
2. **Surface-coordinate double-tap checking (GTK 4 `gtkgestureclick.c#L216-L225`):** Measure inter-tap distance in **viewport / surface coordinates**, never widget-local coordinates. If tap 1 triggers a layout shift or auto-scrolls the list item under the finger, widget-local distance falsely rejects tap 2.
3. **Monotonic sequence states + synthetic press replay (GTK 4 `gtkgesture.c#L94-L99, #L1049-L1056`):** Restricting pointer ownership to `NONE → {CLAIMED, DENIED}` and `CLAIMED → DENIED` eliminates oscillation/ping-pong bugs. When a capture-phase recognizer tentatively suppresses `pointerdown` and later transitions `CLAIMED → DENIED`, emit a coherent synthetic press before resuming delivery.
4. **Slop subtraction on drag/scroll onset (Qt 6 `dragStartOffset`, Godot `drag_accum = -motion`, Avalonia `ScrollGestureRecognizer.cs#L212-L214`):** When a gesture crosses `threshold`, shift the drag origin by `threshold` along the direction of motion so the dragged element does not visibly teleport by `10–18 px` on its first moving frame.
5. **Re-grab fast-moving momentum scrolls without clicking children (Qt 6 `RetainGrabVelocity = 100 px/s`, `qquickflickable.cpp#L1172-L1177`):** A touch arriving during a fast kinetic fling intends to brake or boost the scroll, not activate the button passing under the finger.
6. **Exact timer-boundary epsilon pad & expiration lock (Unity `TapInteraction.cs#L48-L61`):** Schedule timeout timers at `duration + ε` (e.g., `+0.01 ms`) so a release event whose timestamp equals `startTime + duration` is not spuriously canceled by timer ordering, and record `canceledFromTimerExpired` so a still-pressed control cannot re-enter `Started` immediately after timing out.
7. **Analytical ODE evaluation over Euler stepping (GTK 4 `gtkkineticscrolling.c#L194-L229` & Qt 6 `QQuickTimeLine` pixel-rounded target `qquickflickable.cpp#L411-L418`):** Evaluating closed-form $p(t)$ against monotonic timestamps is unconditionally stable across arbitrary GC/tab-switch frame stalls and immune to 30/60/120/240 Hz refresh-rate drift. Rounding the coast endpoint to an integer pixel and adjusting $a$ avoids sub-pixel blur at rest.
8. **Newest-sample lift discard & scale spike clamping (Qt 6 `QML_FLICK_DISCARDSAMPLES`, Godot `GodotGestureHandler.kt#L263`):** Dropping the last 1–2 noisy samples right before finger lift (where contact capacitance shrinks and centroid jumps) and clamping per-frame multiplicative pinch factors (Godot uses `[0.8, 1.2]`) prevents backwards flicks and exploding zooms on noisy digitizers.
9. **Multi-finger parallelism check + centroid-relative pinch separation (Qt 6 `DragAngleToleranceDegrees = 10°`, `QQuickPinchHandler` $\Delta\mathbf{r}_i$ decomposition):** Distinguishing 2-finger parallel drag from 2-finger pinch/rotate is dramatically cleaner when measuring average $\|\Delta\mathbf{r}_i\|$ in the moving centroid frame rather than raw inter-finger scalar distance alone.
10. **Integer-only fixed-point fallback without `sqrt()` (LVGL `dx² + dy² > r²` & Q9 decay):** Comparing squared Euclidean distances avoids `sqrt()` everywhere in hot move handlers; on no-FPU targets, fixed-point weights (`1/512`) keep velocity filtering branchless and fast—provided decay is normalized by elapsed `dt`.

### B. Real Bugs & Failure Modes Observed in Upstream Source — Avoid These!

| Failure Mode | Upstream Culprit | Root Cause | Fix in an Independent Library |
| :--- | :--- | :--- | :--- |
| **Dual-axis inertia infinite loop / early kill** | Avalonia `ScrollGestureRecognizer.cs#L322-L335` | `if (canV && canH && \|vx\| < ε && \|vy\| <= ε) { // NO-OP }` followed by single-axis `else if` stops | Stop inertia iff **all** enabled axes satisfy `\|v_axis\| <= ε` (`(!canX \|\| \|vx\| <= ε) && (!canY \|\| \|vy\| <= ε)`). |
| **Diagonal constant-decel axis reversal** | Godot `scroll_container.cpp#L719-L735` | Subtracting `1000 * dt` without `max(0, val)` lets the slower axis invert sign while the faster axis coasts | Clamp each axis magnitude to `>= 0` independently. |
| **Forward-Euler friction blowup / reversal** | Kivy `kinetic.py#L196` | `v -= v * 0.05 * dt / 0.017` reverses sign if `dt > 0.34 s` (background tab / frame hitch!) | Always use exact exponential `v *= Math.exp(-λ * dt)` or closed-form `p(t)` with `dt` clamped. |
| **Per-tick frame-rate-coupled decay & velocity** | LVGL `lv_indev_scroll.c#L145`, `lv_indev.c#L1858`; Unity `ScrollRect.cs#L910`; Qt `qeventpoint.cpp#L596` | Decay `v * 90 / 100`, `3 px/tick`, `α = 0.7`, and `Lerp(..., 10 * dt)` all change behavior across 30 / 60 / 120 / 240 Hz | Express all thresholds in `px/s` (or `mm/s`) and decay via $\exp(-\Delta t / \tau)$. |
| **Stale-backlog retention & `uint32` underflow** | GTK 4 `gtkgestureswipe.c#L121-L129` | `evtime - 150` wraps for `evtime < 150`; if all points are stale, `length = 0` keeps everything; `begin` never logged | Use signed / monotonic `dt = now - sample.t > window`; prune *all* expired entries; record `pointerdown` as sample 0. |
| **Short-flick zero velocity (disjoint buckets)** | Godot `input.cpp#L296-L305` | Holding `velocity = 0` until `accum_t >= 0.1 s` erases every swipe faster than `100 ms` | Use a **sliding** circular window (e.g., `100 ms` LSQ2 or weighted regression), never a disjoint resetting bucket. |
| **Raw physical pixel thresholds without DPI scaling** | Unity `EventSystem.pixelDragThreshold = 10`, `tapRadius = 5`; LVGL `scroll_limit = 10` | `10 px` shrinks from `2.65 mm` (96 ppi) to `0.45 mm` (560 ppi) | Use CSS/logical `px` (`DIP`/`dp`/`pt`) or physical `mm` when resolution is known. |
| **Normalized `[0, 1]` anisotropic slop** | Kivy `doubletap.py#L53-L56`, `tripletap.py`, `retaintouch.py` | Dividing distance by window width & height turns a circular tap zone into a stretched ellipse (`1.19 × 2.65 mm` on phones) | Always compute slop in isotropic units (`px`, `dp`, or `mm`). |
| **Path-length slop fooled by micro-jitter** | Kivy `scrollview.py#L1578-L1582`, `scroll.py#L118` | `dx += abs(touch.dx)` sums oscillation until a stationary jittering finger triggers scroll | Compare **net displacement** `\|pos - startPos\|` (and track max excursion from `startPos` so boomerang drags cannot pass as taps!). |
| **Endpoint-only tap radius + `Canceled` tap** | Unity `Touchscreen.cs#L715-L720` | Checks only `(endPos - startPos)² <= r²` on `Ended` *or* `Canceled`! | Invalidate tap **permanently** (`alwaysInTapRegion = false`) the instant excursion exceeds `r`, and **never** emit tap on `pointercancel`. |
| **Rotation wrap-around spike & `0/0` pinch `NaN`** | Avalonia `PinchGestureRecognizer.cs#L41-L44`; GTK 4 `gtkgesturerotate.c#L145` vs `#L296` | Unwrapped `prevAngle - angle` emits `±360°` jumps crossing `0°/360°`; missing `initialDist == 0` guard yields `NaN` | Normalize incremental angle deltas to `(-π, π]` via `atan2(sin Δ, cos Δ)`; guard `initialDist <= ε`. |
| **No-timer long press & per-step delta** | Godot iOS `godot_view_apple_embedded.mm#L387-L396` | Checked only in `touchesMoved:` using max single-frame step instead of cumulative excursion | Always arm a real timer on `pointerdown` and compare cumulative excursion from `startPos`. |
| **Process-global static state & frozen config caches** | Avalonia `Gestures.cs#L29`, `ScrollGestureRecognizer.cs#L22`; Qt `QQuickTapHandler::m_multiTapInterval` | Multi-touch/multi-window interference; runtime theme changes & test isolation broken | Scope *all* gesture state and resolved thresholds per recognizer/manager instance, never process-wide statics. |
| **Live wall-clock `Stopwatch` / `time.time()`** | Kivy `doubletap.py#L88`, `kinetic.py#L144`; Avalonia `VelocityTracker.cs#L99` | NTP jumps corrupt intervals; headless fake-timestamp tests break | Accept injectable monotonic event timestamps (`event.timeStamp` / `performance.now()`) everywhere. |
| **Boundary-relative vs. absolute overshoot mismatch** | GTK 4 `gtkkineticscrolling.c#L221-L224` | Comparing offset `pos` against absolute `lower`/`upper` breaks clamping at `upper > 0` | Use distinct types/names (`offsetFromBound` vs. `absolutePos`) and unit-test overshoot at **non-zero** bounds (`lower = 500, upper = 2000`). |
| **Off-by-$v_0$ snap prediction** | LVGL `lv_indev_scroll.c#L254-L257` vs `#L145` | `predict()` sums before decay; `handler()` decays before scrolling | Share the single step function or closed-form integral between runtime physics and snap target prediction. |

### C. High-Value Test-Suite Cases Derived From This Audit

When writing unit or property tests for a gesture library, include these regression assertions directly inspired by the real bugs above:

1. **Synthetic timestamps near zero (`t = 0, 16, 32 ms`)** — catches `uint32` underflow like GTK 4 `evtime - 150`.
2. **Sub-100 ms rapid flick (e.g., `down @ 0 ms → move @ 16 ms → up @ 32 ms`, 120 px)** — catches Godot's disjoint `100 ms` bucket returning `0` and GTK 4's missing `begin` sample.
3. **Drag → 250 ms stationary pause → lift** — verifies velocity decays to `0` and stale pre-pause samples are discarded (catches GTK 4's `length = i - 1` stale retention).
4. **Boomerang tap (`down(0,0) → move(200,0) → up(1,0)` in `80 ms`)** — must **NOT** emit tap (catches Unity's endpoint-only check).
5. **Oscillating jitter (`+2, -2, +2, -2` × 20 frames on same button)** — must **NOT** trigger scroll/pan (catches Kivy's `Σ|Δ|` path-length accumulation).
6. **`pointercancel` at `t = 50 ms`, displacement `0 px`** — must **NOT** emit tap (catches Unity's `isNoneEndedOrCanceled`).
7. **Slow constant drift during hold (`1.5 px/frame` for 40 frames = `60 px` over `667 ms`)** — must cancel long-press (catches Godot iOS's per-frame step check), while **zero move events** for `500 ms` **MUST** fire long-press (catches missing timer).
8. **Pinch with coincident pointers (`d_0 = 0`) and rotation crossing `179° → -179°` / `359° → 1°`** — zero `NaN`/`Infinity`, incremental `|Δθ| = 2°` (catches Avalonia's `PinchGestureRecognizer`).
9. **Frame-hitch fling step (`dt = 0.5 s` and `dt = 2.0 s`) + refresh-rate equivalence (`30 Hz` vs `60 Hz` vs `240 Hz`)** — monotonic deceleration with no sign reversal and identical coast distance within tolerance (catches Kivy Euler blowup & LVGL per-tick coupling).
10. **Dual-axis diagonal fling (`vx = 100, vy = 1000`) & non-zero bounds overshoot (`[500, 2000]`)** — verifies neither axis reverses sign, termination fires iff *both* axes settle, and lower/upper overshoot clamps symmetrically (catches Avalonia's 2D `// NO-OP`, Godot's sign reversal, and GTK 4's `upper` clamp bug).
11. **Simultaneous multi-pointer/multi-instance isolation & runtime threshold mutation** — verifies touching instance B does not cancel instance A's hold timer (catches Avalonia's static `s_gestureState`), and updating `doubleTapInterval` takes effect immediately (catches Qt's static `m_multiTapInterval`).
12. **Exact boundary release (`t_up - t_down == maxTapDuration`) & layout-shift double-tap** — validates `<=` vs timer ordering (Unity `+1e-5` epsilon) and viewport-relative inter-tap distance (GTK 4 Nautilus `#3614`).

---

**Navigation:** [← Ch. 19: Trackpad & Indirect Touchpad Events Across Browsers](../part_5_browser_quirks_and_trackpads/19_trackpad_events_across_browsers.md) | [Master Index](../README.md) | [Ch. 21: Domain Architectures (Editors, Canvases, Maps, Sheets, Games) & History →](21_domain_architectures_and_history.md)
