<!-- Part 2 · OS & Native Input Stacks | Chapter 06 | Internal Section Prefix: §15 -->
> **Part 2 · OS & Native Input Stacks · Chapter 06** *(Internal section prefix: `§15`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 15 — Linux Kernel Multi-Touch (`evdev`) & Extended Android AOSP Input / Widget Internals

> **Scope & Complementarity**: This section documents the lowest-level Linux kernel multi-touch protocol (`evdev`) through Android's native `InputFlinger` C++ pipeline (`EventHub`, `InputReader` / mappers, `UnwantedInteractionBlocker`, `InputDispatcher`) up into the Java `View` / `ViewGroup` touch dispatch state machines, `RecyclerView` multi-finger tracking, `NestedScrollingParent3`, and specialized form factors (stylus, external touchpad, Wear OS, foldables, waterfall displays). It complements earlier sections covering `ViewConfiguration`, `GestureDetector`, and `VelocityTracker` APIs.
>
> **Verification Discipline**: Hex constants, file paths, class/method symbols, API levels, and behavioral rules below are verified directly against Linux kernel documentation/UAPI headers (`/usr/include/linux/input-event-codes.h`, `docs.kernel.org`), `libevdev` docs, `android.googlesource.com` blobs/diffs, `source.android.com`, and `developer.android.com`. Where a specific private line-level equation or implementation block inside a multi-megabyte AOSP file could not be inspected verbatim at `HEAD`, it is explicitly tagged `[PARTIALLY VERIFIED]` and itemized in **Section 15.8**.

---

## 15.0 End-to-End Hardware-to-Widget Pipeline

Every touch on an Android device traverses **two IPC boundaries** (kernel ring buffer → `system_server` `InputFlinger` → app UI thread `ViewRootImpl`) and multiple C++ decorator stages connected via `InputListenerInterface`.

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ HARDWARE & LINUX KERNEL SPACE                                              │
│  Touch IC / Stylus Digitizer / HID Touchpad (I2C / SPI / USB / BT)         │
│        │  IRQ + firmware scan                                              │
│        ▼                                                                   │
│  Kernel Input Driver (Protocol B slots via input_mt_slot / tracking ID)    │
│        │  struct input_event { timeval, type, code, value }                │
│        ▼                                                                   │
│  evdev Per-Client Ring Buffer (/dev/input/eventN)                          │
│    • SYN_REPORT (0) terminates atomic hardware frame                       │
│    • SYN_DROPPED (3) signals client ring-buffer overflow                   │
└────────┼───────────────────────────────────────────────────────────────────┘
         │  epoll_wait() + read()  (plus EVIOCG* / EVIOCGMTSLOTS on resync)
         ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ ANDROID system_server — InputFlinger (frameworks/native/services/          │
│ inputflinger/InputManager.cpp, blob b1551227... on main)                   │
│                                                                            │
│  [InputReaderThread]                                                       │
│    EventHub ──► InputReader ──► InputMapper                                │
│                                  ├── TouchInputMapper / MultiTouchInputMapper
│                                  ├── SingleTouchInputMapper                │
│                                  ├── TouchpadInputMapper (libchrome-gestures)
│                                  ├── ExternalStylusInputMapper             │
│                                  └── RotaryEncoderInputMapper / Cursor...  │
│        │  NotifyMotionArgs (via TracedInputListener decorator chain)       │
│        ▼                                                                   │
│    UnwantedInteractionBlocker                                              │
│      ├── PreferStylusOverTouchBlocker (suppress touch while stylus down)   │
│      └── PalmRejector (per-device, external/libpalmrejection Ozone ML)     │
│        ▼                                                                   │
│    PointerChoreographer ──► InputProcessor (formerly InputClassifier)      │
│        ▼                                                                   │
│    InputDeviceMetricsCollector ──► InputFilter (IInputFlingerRust via FFI) │
│        │  (See wiring note below!)                                         │
│        ▼                                                                   │
│  [InputDispatcherThread]                                                   │
│    mInboundQueue ──► findTouchedWindowTargetsLocked()                      │
│                        • TouchState / TouchedWindow / InputConfig::SPY     │
│                        • isTouchTrustedLocked() (0.8f opacity occlusion)   │
│                        • pilferPointers() / transferTouchGesture()         │
│                        • HmacKeyManager (HMAC-SHA256 VerifiedMotionEvent)  │
│        │                                                                   │
│        ├──► Connection::outboundQueue ──► InputChannel (Unix socketpair)   │
│        └──► Connection::waitQueue ◄── finishInputEvent() ack (5s ANR)      │
└────────┼───────────────────────────────────────────────────────────────────┘
         │  LocalSocket (AF_UNIX SEQPACKET) + Choreographer VSYNC batching
         ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ APPLICATION PROCESS (UI Main Thread)                                       │
│  BatchedInputEventReceiver (or unbuffered via requestUnbufferedDispatch()) │
│        ▼                                                                   │
│  ViewRootImpl (WindowInputEventReceiver) ──► DecorView                     │
│        ▼                                                                   │
│  ViewGroup.dispatchTouchEvent()                                            │
│    • onFilterTouchEventForSecurity()                                       │
│    • onInterceptTouchEvent() (bypassed by FLAG_DISALLOW_INTERCEPT)         │
│    • TouchTarget linked list + pointerIdBits (FLAG_SPLIT_TOUCH)            │
│    • dispatchTransformedTouchEvent() (offset / split / inverse Matrix)     │
│        ▼                                                                   │
│  View.onTouchEvent() / TouchDelegate / RecyclerView / NestedScrolling3     │
└────────────────────────────────────────────────────────────────────────────┘
```

> **Source Nuance — `InputManager.cpp` Docblock vs. Constructor Wiring**: In AOSP `main` ([`InputManager.cpp`](https://android.googlesource.com/platform/frameworks/native/+/master/services/inputflinger/InputManager.cpp), blob `b155122749c606ba15d8251923ab0ffea3735583`), the docblock comment above `InputManager::InputManager()` lists `InputFilter` immediately after `UnwantedInteractionBlocker`. However, the constructor wraps stages from sink to source using `TracedInputListener`: `InputDispatcher` ← `InputFilter` (gated by `input_flags::enable_input_filter_rust_impl()`, invoking Rust `IInputFlingerRust` bootstrapped via `cxxbridge` `create_inputflinger_rust()`) ← `InputDeviceMetricsCollector` (gated by `InputProperties::enable_input_device_usage_metrics().value_or(true)`) ← `InputProcessor` ← `PointerChoreographer` ← `UnwantedInteractionBlocker` ← `InputReader`. Thus events actually traverse `InputFilter` *last* before `InputDispatcher`.

---

## 15.1 Linux Kernel Multi-Touch (`evdev`) Protocol

Primary specifications:
- Kernel Multi-Touch Protocol (`Documentation/input/multi-touch-protocol.rst`): https://docs.kernel.org/input/multi-touch-protocol.html
- Kernel Input Event Codes (`Documentation/input/event-codes.rst`): https://docs.kernel.org/input/event-codes.html
- UAPI header (`include/uapi/linux/input-event-codes.h`): https://github.com/torvalds/linux/blob/master/include/uapi/linux/input-event-codes.h (also cross-checked against local `/usr/include/linux/input-event-codes.h` and `/usr/include/linux/input.h`)
- `libevdev` `SYN_DROPPED` specification: https://www.freedesktop.org/software/libevdev/doc/latest/syn_dropped.html

### 15.1.1 Type A (Stateless) vs. Type B (Stateful Hardware Slots)

The Linux kernel defines two multi-touch protocols. **Per current upstream kernel documentation (v7.4 docs), MT Protocol Type A is obsolete and all mainline kernel drivers have been converted to Type B**, though userspace consumers such as Android's `MultiTouchInputMapper` retain Type A compatibility for legacy/out-of-tree drivers.

| Dimension | Protocol Type A (Obsolete) | Protocol Type B (Standard) |
| :--- | :--- | :--- |
| **State model** | Stateless, anonymous contacts | Stateful, indexed hardware slots (`0 .. N-1`) |
| **Contact delimiter** | `EV_SYN` / `SYN_MT_REPORT` (`2`) emitted **after** each contact packet via `input_mt_sync(dev)` | `EV_ABS` / `ABS_MT_SLOT` (`0x2f`) emitted **before** changes for that slot via `input_mt_slot(dev, slot)` |
| **Frame delimiter** | `EV_SYN` / `SYN_REPORT` (`0`) via `input_sync(dev)` | `EV_SYN` / `SYN_REPORT` (`0`) via `input_sync(dev)` |
| **Duplicate suppression** | All finger packets bypass input-core duplicate filtering; every active contact is re-sent every frame in arbitrary order | Only delta updates are sent; unchanged slots omit `ABS_MT_SLOT` entirely |
| **Contact identity** | None in protocol (or optional `ABS_MT_TRACKING_ID`); userspace must solve Euclidean bipartite matching (e.g., `mtdev` or AOSP `assignPointerIds`) | Mandatory `ABS_MT_TRACKING_ID` (`0x39`): non-negative integer (`>= 0`) = active contact; **`-1` (`0xffffffff`)** = slot unused / contact lifted |
| **Contact lift** | Omit contact from next frame. When the **last** contact lifts, emit empty `SYN_MT_REPORT` + `SYN_REPORT` (may omit final `SYN_MT_REPORT` only if reporting `BTN_TOUCH` or `ABS_PRESSURE`, otherwise input core drops the empty `SYN_REPORT`) | Select slot with `ABS_MT_SLOT`, emit `ABS_MT_TRACKING_ID = -1`, close with `SYN_REPORT` |
| **Slot minimum** | N/A | `absinfo.minimum` of `ABS_MT_SLOT` **must** be `0` |
| **Kernel helper** | `input_mt_sync()` | `input_mt_slot()`, `input_mt_report_slot_state()` (implicitly manages `ABS_MT_TOOL_TYPE` & `ABS_MT_TRACKING_ID`) |

#### Minimal Packet Sequences

**Type A — Two simultaneous contacts, then lift all:**
```text
ABS_MT_POSITION_X   x[0]
ABS_MT_POSITION_Y   y[0]
SYN_MT_REPORT                # closes contact 0
ABS_MT_POSITION_X   x[1]
ABS_MT_POSITION_Y   y[1]
SYN_MT_REPORT                # closes contact 1
SYN_REPORT                   # commits 2-finger frame

# Lift contact 0 (only contact 1 remains):
ABS_MT_POSITION_X   x[1]
ABS_MT_POSITION_Y   y[1]
SYN_MT_REPORT
SYN_REPORT

# Lift last contact:
SYN_MT_REPORT                # empty MT report prevents input core dropping SYN_REPORT
SYN_REPORT
```

**Type B — Two slots (0 and 1), move slot 1 only, lift slot 0:**
```text
# Initial 2-finger frame:
ABS_MT_SLOT         0
ABS_MT_TRACKING_ID  45
ABS_MT_POSITION_X   x[0]
ABS_MT_POSITION_Y   y[0]
ABS_MT_SLOT         1
ABS_MT_TRACKING_ID  46
ABS_MT_POSITION_X   x[1]
ABS_MT_POSITION_Y   y[1]
SYN_REPORT

# Next frame: only slot 1 moves (ABS_MT_SLOT 1 is already active, so omitted!):
ABS_MT_POSITION_X   x[1]'
SYN_REPORT

# Lift slot 0 (tracking ID -1 destroys contact 45):
ABS_MT_SLOT         0
ABS_MT_TRACKING_ID  -1
SYN_REPORT
```

**Hardware tracking more fingers than reportable slots**: If a touchpad detects 4 fingers but only reports 2 hardware slots, the driver emits `BTN_TOOL_*TAP` (e.g., `BTN_TOOL_QUADTAP = 1`) and invokes `input_mt_report_pointer_emulation(dev, /*use_count=*/false)`. Userspace recognizes this capability mismatch whenever the highest supported `BTN_TOOL_*TAP` count exceeds `absinfo(ABS_MT_SLOT).maximum + 1`.

### 15.1.2 Complete `evdev` Event Type & Multi-Touch Code Table

Verified against local `/usr/include/linux/input-event-codes.h` and `Documentation/input/multi-touch-protocol.rst`.

#### Top-Level Event Types (`EV_*`) & Sync Codes (`SYN_*`)

| Symbol | Hex / Value | Role |
| :--- | :--- | :--- |
| `EV_SYN` | `0x00` | Packet synchronization markers (`SYN_REPORT = 0`, `SYN_CONFIG = 1`, `SYN_MT_REPORT = 2`, `SYN_DROPPED = 3`, `SYN_MAX = 0xf`) |
| `EV_KEY` | `0x01` | Keys, buttons, tool proximity (`BTN_TOUCH`, `BTN_TOOL_*`, `BTN_STYLUS*`) |
| `EV_REL` | `0x02` | Relative axes (`REL_X`, `REL_Y`, `REL_WHEEL`, `REL_WHEEL_HI_RES`, `REL_HWHEEL_HI_RES`) |
| `EV_ABS` | `0x03` | Absolute axes (`ABS_X`, `ABS_Y`, `ABS_TILT_X/Y`, `ABS_MT_*`) |
| `EV_MSC` | `0x04` | Misc events; notably `MSC_TIMESTAMP` (hardware timestamp in µs, unsigned 32-bit wrap-around allowed) |
| `EV_SW` | `0x05` | Binary switches (lid/hinge/tablet mode) |
| `EV_LED` / `EV_SND` / `EV_REP` | `0x11` / `0x12` / `0x14` | LEDs, sound, autorepeat |
| `EV_FF` / `EV_PWR` / `EV_FF_STATUS` | `0x15` / `0x16` / `0x17` | Force feedback (including `FF_HAPTIC` on pressurepads), power |

#### Multi-Touch Absolute Axes (`EV_ABS` / `ABS_MT_*`)

| Code Symbol | Hex | Required (Type B) | Physical Meaning & Unit / Range Rules |
| :--- | :--- | :--- | :--- |
| `ABS_MT_SLOT` | `0x2f` | Yes | Active hardware slot index being modified. `min` **must** be `0`; slot count = `max + 1`. |
| `ABS_MT_TOUCH_MAJOR` | `0x30` | Optional | Length of major axis of the **contact** ellipse on the sensor surface. Surface units; theoretical max is $\sqrt{X_{\max}^2 + Y_{\max}^2}$. |
| `ABS_MT_TOUCH_MINOR` | `0x31` | Optional | Length of minor axis of the contact ellipse. **Omit if contact is circular.** |
| `ABS_MT_WIDTH_MAJOR` | `0x32` | Optional | Length of major axis of the **approaching tool** ellipse (e.g., finger pad above/around contact patch). |
| `ABS_MT_WIDTH_MINOR` | `0x33` | Optional | Length of minor axis of the approaching tool ellipse. **Omit if circular.** |
| `ABS_MT_ORIENTATION` | `0x34` | Optional | Orientation of contact ellipse: signed **quarter-revolution** clockwise from Y (north). `0` = aligned with Y-axis; negative = turned left; positive = turned right; `+max` = aligned with `+X`; `-max` = aligned with `-X`. Full 360° devices may exceed `±max` (`2 * max` = upside down). Axis-only (rectangular) devices use range `[0, 1]`. |
| `ABS_MT_POSITION_X` | `0x35` | Yes | X coordinate of **contact ellipse center** $a$. |
| `ABS_MT_POSITION_Y` | `0x36` | Yes | Y coordinate of **contact ellipse center** $a$. |
| `ABS_MT_TOOL_TYPE` | `0x37` | Optional | Type of approaching tool (see `MT_TOOL_*` below). **May change mid-contact** as touch IC firmware reclassifies a touch (e.g., `FINGER` → `PALM`). |
| `ABS_MT_BLOB_ID` | `0x38` | Optional | Groups several anonymous Type A packets into a single arbitrary non-elliptical polygon. Rarely used in Type B. |
| `ABS_MT_TRACKING_ID` | `0x39` | Yes | Unique lifecycle identifier per initiated contact (`>= 0`). Setting `-1` terminates the contact and releases the slot. |
| `ABS_MT_PRESSURE` | `0x3a` | Optional | Contact pressure. If `absinfo.resolution == 0`: arbitrary units. If `absinfo.resolution != 0`: units per gram. |
| `ABS_MT_DISTANCE` | `0x3b` | Optional | Distance between contact and surface. `0` = touching; positive = hovering above sensor. |
| `ABS_MT_TOOL_X` | `0x3c` | Optional | X coordinate of **approaching tool center** $b$. Vector $a - b$ indicates tool direction; `TOOL_X - POSITION_X` models tilt when distinct from `POSITION_X`. |
| `ABS_MT_TOOL_Y` | `0x3d` | Optional | Y coordinate of **approaching tool center** $b$. |

#### `ABS_MT_TOOL_TYPE` Values

| Symbol | Hex | Meaning |
| :--- | :--- | :--- |
| `MT_TOOL_FINGER` | `0x00` | Human finger |
| `MT_TOOL_PEN` | `0x01` | Stylus / pen |
| `MT_TOOL_PALM` | `0x02` | Palm (in-firmware classification) |
| `MT_TOOL_DIAL` | `0x0a` | Rotary dial on capacitive surface (`MT_TOOL_MAX = 0x0f`) |

#### Kernel Ellipse Computation Recipes (`multi-touch-protocol.rst`)
- **Rectangular hardware bounding box $(X, Y)$**:
  $$\text{ABS\_MT\_TOUCH\_MAJOR} = \max(X, Y), \quad \text{ABS\_MT\_TOUCH\_MINOR} = \min(X, Y), \quad \text{ABS\_MT\_ORIENTATION} = \mathbb{1}[X > Y] \in [0, 1]$$
- **Windows 8 HID touch center $T$ + tool center $C$ with box $(X, Y)$**:
  $$\text{POSITION} = T, \quad \text{TOOL} = C, \quad \text{TOUCH\_MAJOR} = \min(X, Y), \quad \text{WIDTH\_MAJOR} = \min(X, Y) + \|T - C\|, \quad \text{WIDTH\_MINOR} = \min(X, Y)$$

### 15.1.3 Device Properties (`EVIOCGPROP`) & Hi-Res Scroll

| Property Symbol | Hex | Semantics |
| :--- | :--- | :--- |
| `INPUT_PROP_POINTER` | `0x00` | Indirect pointing device (needs on-screen cursor; e.g., laptop touchpad) |
| `INPUT_PROP_DIRECT` | `0x01` | Direct mapping onto attached display (touchscreen, pen display) |
| `INPUT_PROP_BUTTONPAD` | `0x02` | Clickpad: button(s) integrated beneath the touch surface |
| `INPUT_PROP_SEMI_MT` | `0x03` | Only reports bounding box of 2+ contacts, not individual positions |
| `INPUT_PROP_TOPBUTTONPAD` | `0x04` | Soft buttons along top edge (typically paired with pointing stick) |
| `INPUT_PROP_POINTING_STICK` | `0x05` | TrackPoint-style isometric stick |
| `INPUT_PROP_ACCELEROMETER` | `0x06` | Device reports accelerometer axes |
| `INPUT_PROP_PRESSUREPAD` | *(see kernel 7.4 docs)* | Haptic forcepad (set **alongside** `INPUT_PROP_BUTTONPAD`): ≥5 fingers, valid X/Y resolution, Type B, force in N/g, `FF_HAPTIC` |

- **`REL_WHEEL_HI_RES` / `REL_HWHEEL_HI_RES`**: Accumulated value of **`120`** represents **1 physical detent** (sub-detent smooth scrolling sends fractions such as `15` or `30`).

### 15.1.4 Legacy Single-Touch & Tool Emulation (`EV_KEY` / `EV_ABS`)

| Code Symbol | Hex | Semantics / Framing Rules |
| :--- | :--- | :--- |
| `ABS_X` / `ABS_Y` | `0x00` / `0x01` | Legacy single-touch pointer coordinates |
| `BTN_TOOL_PEN` | `0x140` | Pen in proximity |
| `BTN_TOOL_RUBBER` | `0x141` | Eraser end in proximity |
| `BTN_TOOL_BRUSH` | `0x142` | Brush tool |
| `BTN_TOOL_PENCIL` | `0x143` | Pencil tool |
| `BTN_TOOL_AIRBRUSH` | `0x144` | Airbrush tool |
| `BTN_TOOL_FINGER` | `0x145` | 1 finger touching/hovering |
| `BTN_TOOL_MOUSE` | `0x146` | Puck/mouse on tablet |
| `BTN_TOOL_LENS` | `0x147` | Lens cursor on tablet |
| `BTN_TOOL_QUINTTAP` | `0x148` | 5 fingers present *(note out-of-order hex code!)* |
| `BTN_STYLUS3` | `0x149` | Third stylus barrel/tail button |
| `BTN_TOUCH` | `0x14a` | Physical contact active (`1` = touching, `0` = hovering/lifted). **Must be the first code in a sync frame** for legacy `mousedev` consumers |
| `BTN_STYLUS` | `0x14b` | Primary stylus barrel button |
| `BTN_STYLUS2` | `0x14c` | Secondary stylus barrel button |
| `BTN_TOOL_DOUBLETAP` | `0x14d` | 2 fingers present |
| `BTN_TOOL_TRIPLETAP` | `0x14e` | 3 fingers present |
| `BTN_TOOL_QUADTAP` | `0x14f` | 4 fingers present |

**Strict Tool-Reporting Rules (`event-codes.rst`)**:
1. **At most one** `BTN_TOOL_*` code should hold value `1` in any single frame (managed via `input_mt_report_finger_count()`).
2. When switching between tools (e.g., `BTN_TOOL_PEN` → `BTN_TOOL_RUBBER`), emit `old = 0`, commit with `SYN_REPORT`, and **only in the next frame** emit `new = 1`.

### 15.1.5 `SYN_DROPPED` Ring-Buffer Overflow Recovery

Each open `/dev/input/eventN` fd owns a fixed-size **kernel ring buffer**. If userspace stalls and the buffer overflows when a new event arrives:

1. **Kernel behavior**: Discards **all** unread buffered events in that client queue, inserts `EV_SYN` / `SYN_DROPPED` (`3`), and appends the new incoming events.
2. **Mandatory client discard rule**: The client must discard all un-committed events accumulated since the *previous* `SYN_REPORT`, ignore everything from `SYN_DROPPED` up to and including the *next* `SYN_REPORT`, and resynchronize full device state via ioctls:
   - `EVIOCGKEY` (key/button bitmap)
   - `EVIOCGSW` (switch bitmap)
   - `EVIOCGABS(code)` (scalar `input_absinfo` per axis)
   - `EVIOCGMTSLOTS(len)` (snapshot of every Type B slot axis value)
3. **`libevdev` sync state machine** (`syn_dropped.html`, v1.13.1):
   - Upon reading `SYN_DROPPED`, `libevdev_next_event()` returns **`LIBEVDEV_READ_STATUS_SYNC`**.
   - The caller loops with **`LIBEVDEV_READ_FLAG_SYNC`** to drain synthesized delta events (`ABS_MT_SLOT`, changed axes, ending with the currently active `ABS_MT_SLOT` + `SYN_REPORT`).
   - **Mid-drop tracking-ID replacement** (valid ID `A` lifted and replaced by valid ID `B` in the same slot during the drop): `libevdev` splits the transition into **two** frames — first emitting `ABS_MT_TRACKING_ID = -1` + `SYN_REPORT`, then `ABS_MT_TRACKING_ID = B` + new coordinates + `SYN_REPORT`, preserving 1-to-1 contact lifecycle semantics.
   - **Invisible-tap trap**: If a finger touches down *and* lifts completely inside the `SYN_DROPPED` window on an unused slot, the slot's `ABS_MT_POSITION_X/Y` values still change while `ABS_MT_TRACKING_ID` remains `-1`. **Clients must NOT spawn a new contact solely from axis deltas when `TRACKING_ID == -1`.**
4. **Android `EventHub` / `InputReader` handling** `[PARTIALLY VERIFIED]`: In Android's `InputReader` pipeline (verified log string `"Detected input event buffer overrun for device %s."` in AOSP `InputReader.cpp`), `SYN_DROPPED` triggers a device reset (`DEVICE_RESET` / `notifyDeviceReset`), propagating downstream through `UnwantedInteractionBlocker::notifyDeviceReset()` (which destroys and re-creates the device's `PalmRejector` and resets `PreferStylusOverTouchBlocker`) and `InputDispatcher` (synthesizing `ACTION_CANCEL` for broken pointer streams). Modern AOSP `EventHub` / `MultiTouchMotionAccumulator` resyncs slot state using `EVIOCGMTSLOTS`, though the exact current `EventHub.cpp` helper signature was not fetched verbatim at `HEAD` (see Section 15.8).

---

## 15.2 AOSP `TouchInputMapper`, `MultiTouchInputMapper`, & `TouchpadInputMapper`

Primary sources:
- Touch Devices Guide: https://source.android.com/docs/core/interaction/input/touch-devices
- `services/inputflinger/reader/Android.bp`: https://android.googlesource.com/platform//frameworks/native/+/fee02e7d1720078fa02cee45c6f251e62368627e/services/inputflinger/reader/Android.bp
- `TouchInputMapper.cpp`: https://android.googlesource.com/platform//frameworks/native/+/b51a9cc926a8f49db6c2c65a47ec4ea7d72b510b/services/inputflinger/reader/mapper/TouchInputMapper.cpp
- `TouchpadInputMapper.cpp`: https://android.googlesource.com/platform//frameworks/native/+/6929a0e5d92023f66b695adfedf46dd210e7e1db/services/inputflinger/reader/mapper/TouchpadInputMapper.cpp
- `include/input/Input.h`: https://android.googlesource.com/platform/frameworks/native/+/master/include/input/Input.h

### 15.2.1 Module Inventory & Core Constants

Verified directory layout under `frameworks/native/services/inputflinger/reader/`:
- **Core**: `EventHub.cpp`, `InputDevice.cpp`, `InputReader.cpp`, `TouchVideoDevice.cpp`
- **Mappers (`mapper/`)**: `TouchInputMapper.cpp`, `MultiTouchInputMapper.cpp`, `SingleTouchInputMapper.cpp`, `TouchpadInputMapper.cpp`, `CapturedTouchpadEventConverter.cpp`, `ExternalStylusInputMapper.cpp`, `RotaryEncoderInputMapper.cpp`, `CursorInputMapper.cpp`
- **Accumulators (`mapper/accumulator/`)**: `MultiTouchMotionAccumulator.cpp`, `SingleTouchMotionAccumulator.cpp`, `TouchButtonAccumulator.cpp`, `CursorButtonAccumulator.cpp`, `CursorScrollAccumulator.cpp`, `HidUsageAccumulator.cpp`
- **Touchpad gesture bridge (`mapper/gestures/`)**: `GestureConverter.cpp`, `GesturesLogging.cpp`, `HardwareStateConverter.cpp`, `PropertyProvider.cpp` (plus `HardwareProperties.h`, `TimerProvider.h`)

Key verified native constants:
- **`MAX_POINTERS = 16`** — maximum simultaneous contacts reported in a single `MotionEvent` (`include/input/Input.h`).
- **`MAX_POINTER_ID = 31`** — pointer IDs lie in `[0, 31]`, allowing O(1) bitmask operations with `std::bitset<MAX_POINTER_ID + 1>` (legacy `BitSet32`).
- **`EXTERNAL_STYLUS_DATA_TIMEOUT = ms2ns(72)`** — max window to fuse external Bluetooth stylus pressure data with capacitive touch contacts (`TouchInputMapper.cpp`).
- **`AMOTION_EVENT_AXIS_GESTURE_PINCH_SCALE_FACTOR = 52`** and **`AMOTION_EVENT_AXIS_GESTURE_SWIPE_FINGER_COUNT = 53`** (set only on the first pointer; verified in commit [`9602328c...`](https://android.googlesource.com/platform/frameworks/native/+/9602328c9ac31fc7f0d58f040617c127b26b7601%5E2..9602328c9ac31fc7f0d58f040617c127b26b7601/)).

### 15.2.2 Device Classification Rules

1. **Multi-touch vs. Single-touch** (mutually exclusive):
   - **Multi-touch** iff device reports both `ABS_MT_POSITION_X` and `ABS_MT_POSITION_Y` **AND** has **no gamepad buttons** (disambiguating gamepads whose axes overlap MT codes). If a device reports both ST and MT axes, MT wins and ST axes (`ABS_X`/`ABS_Y`) are ignored.
   - **Single-touch** iff not MT and reports `ABS_X`, `ABS_Y`, and `BTN_TOUCH`.
2. **Device type priority order** (direct vs. indirect):
   1. Explicit `.idc` `touch.deviceType` (`touchScreen` | `touchPad` | `pointer` | `default`)
   2. `INPUT_PROP_DIRECT` (via `EVIOCGPROP`) → `touchScreen` (assumes attached display)
   3. `INPUT_PROP_POINTER` → `pointer` (indirect cursor + gesture touchpad)
   4. `REL_X` or `REL_Y` present → `touchPad` (disambiguates combo mouse+touchpad so touchpad does not fight mouse cursor)
   5. Fallback → `pointer`

### 15.2.3 Input Device Configuration (`.idc`) Calibration Table

Built-in touch devices require `.idc` files because raw sensor counts (e.g., triggered capacitive nodes) are hardware-specific. Defaults only suit generic external USB/BT HID peripherals.

| `.idc` Property | Valid Values | Default Resolution | Semantics |
| :--- | :--- | :--- | :--- |
| `touch.deviceType` | `touchScreen` \| `touchPad` \| `pointer` \| `default` | Classification tree above | Direct display touch, raw absolute pad (e.g., drawing tablet), or indirect cursor pad |
| `touch.orientationAware` | `0` \| `1` | `1` for `touchScreen`, else `0` | Rotates touch coordinates when associated display rotates |
| `touch.gestureMode` | `pointer` \| `spots` \| `default` | `pointer` if `INPUT_PROP_SEMI_MT`, else `spots` | Presentation mode for indirect `pointer` touchpads (single cursor vs. centroid anchor + finger spots) |
| `touch.size.calibration` | `none` \| `geometric` \| `diameter` \| `area` \| `default` | `geometric` if `raw.touchMajor` or `raw.toolMajor` exists, else `none` | How raw major/minor axes map to display pixels and normalized `AXIS_SIZE` |
| `touch.size.scale` | float | `1.0` | Constant multiplicative factor for `diameter`/`area` calibration |
| `touch.size.bias` | float | `0.0` | Constant additive offset |
| `touch.size.isSummed` | `0` \| `1` | `0` | If `1` (common on `INPUT_PROP_SEMI_MT`), divides reported size by active contact count (`size /= touchingCount`) before calibration |
| `touch.pressure.calibration` | `none` \| `physical` \| `amplitude` \| `default` | `physical` if pressure axis exists, else `none` | `none` sets `1.0` touching / `0.0` hovering; `physical` = force; `amplitude` = capacitive signal strength |
| `touch.pressure.scale` | float | `1.0 / raw.pressure.max` | Multiplicative factor for pressure normalization |
| `touch.orientation.calibration` | `none` \| `interpolated` \| `vector` \| `default` | `interpolated` if orientation axis exists, else `none` | Linear radians interpolation vs. packed Atmel OBP vector |
| `touch.distance.calibration` | `none` \| `scaled` \| `default` | `scaled` if distance axis exists, else `none` | Hover distance conversion (`none` → `0`) |
| `touch.distance.scale` | float | *(axis-dependent)* | Constant multiplier for `ABS_MT_DISTANCE` |

### 15.2.4 `cookPointerData()` Transformations

`TouchInputMapper::cookPointerData()` transforms raw sensor structs (`RawPointerData`) into display-space `PointerCoords` (`AMOTION_EVENT_AXIS_*`):

- **Position (`AXIS_X`, `AXIS_Y`)** — linear interpolation from `[minX, maxX]` onto display dimensions (or `raw.width` / `raw.height` for unassociated `touchPad`s):
  $$\text{displayX} = \frac{(x - \min_X) \cdot \text{displayWidth}}{\max_X - \min_X + 1}, \qquad \text{displayY} = \frac{(y - \min_Y) \cdot \text{displayHeight}}{\max_Y - \min_Y + 1}$$
  **Driver contract**: Drivers **must not clamp** coordinates outside the active display area — negative/overflow values are required for edge gestures and off-screen virtual keys (`.kl`/virtual key map files).
- **Ellipse Size (`AXIS_TOUCH_MAJOR`, `AXIS_TOUCH_MINOR`, `AXIS_TOOL_MAJOR`, `AXIS_TOOL_MINOR`, `AXIS_SIZE`)**:
  - If only `touchMajor` is available, `toolMajor` mirrors `touchMajor` (and vice versa). If circular (`*Minor` absent), `*Minor = *Major`.
  - If `touch.size.isSummed == 1`, `size /= touchingCount` (verified snippet in `TouchInputMapper.cpp`).
  - `geometric`: raw units equal surface position units; scaled by `mGeometricScale` (`touchMajor *= mGeometricScale`, derived from output diagonal $\sqrt{W^2 + H^2}$ over raw diagonal).
  - `diameter`: proportional to linear width (`diameter * scale + bias`).
  - `area`: proportional to contact area; converted to linear axis via square root (`sqrt(area) * scale + bias` — verified example `sqrt(area) * 28 + 0` on `source.android.com`).
  - `AXIS_SIZE`: normalized to `[0.0, 1.0]` (`0.0` = no/unmeasurable contact, `1.0` = saturated sensor). `[PARTIALLY VERIFIED]` — exact `TouchInputMapper.cpp` `SizeCalibration::DIAMETER`/`AREA` and `SIZE` denominator lines were not fetched verbatim (see Section 15.8).
- **Pressure (`AXIS_PRESSURE`)**: `none` → `1.0f` (touching) / `0.0f` (hovering); `physical` / `amplitude` → scaled by `touch.pressure.scale` (default `1.0 / raw.pressure.max`). Nominal `[0, 1]`, though values `> 1.0` are permitted on stylus/force hardware.
- **Orientation (`AXIS_ORIENTATION`) & Tilt (`AXIS_TILT`)**:
  - `interpolated`: linearly maps `[raw.orientation.min, raw.orientation.max]` to $[-\pi/2, +\pi/2]$ with center `(min + max) / 2` mapped to `0`.
  - `vector`: unpacks two signed 4-bit fields (Atmel Object Based Protocol) into an orientation angle and confidence magnitude (confidence modulates non-geometric size).
  - `libs/input/Input.cpp` (verified on `main`) transforms orientation vectors clockwise from vertical (`+Y` down, `+X` right), restricting `atan2f` to $[-\pi/2, \pi/2]$ for symmetric ellipses or $[-\pi, \pi]$ for directional styluses.
  - `[PARTIALLY VERIFIED]` — exact `ABS_TILT_X` / `ABS_TILT_Y` spherical-projection equations in `TouchInputMapper.cpp` (`sinf`/`cosf`/`atan2f`) were not inspected verbatim at `HEAD`.
- **Distance (`AXIS_DISTANCE`)**: `none` → `0`; `scaled` → `raw.distance * touch.distance.scale` (`0.0` = in contact, `> 0` = hovering).
- **Resampling flag**: `PointerCoords::isResampled` (`bool`, `static_assert(sizeof(bool) == 1)`) records whether coordinates were synthesized by frame-aligned input resampling (`include/input/Input.h`).

### 15.2.5 Pointer ID Assignment & Reuse Policy

- **Type B (slot-based)**: Each active slot carries a stable `ABS_MT_TRACKING_ID`; `MultiTouchInputMapper` maps slot tracking IDs deterministically onto `mPointerIdBits` (`[0, 31]`).
- **Type A (anonymous contacts)**: `TouchInputMapper::assignPointerIds(const RawState* last, RawState* current)` constructs `PointerDistanceHeapElement heap[MAX_POINTERS * MAX_POINTERS]` (at most `256` pairs) and performs **greedy minimum-squared-distance bipartite matching** between the previous frame's contacts and the current frame's contacts. Unmatched new contacts claim the lowest free bit in the 32-bit pointer ID set; lifted contacts release their bit, meaning **pointer IDs are recycled across gestures** (and even within a multi-finger gesture if finger 0 lifts and a new finger lands while finger 1 stays down).

### 15.2.6 Hover-to-Touch & Touch-to-Hover Transitions

- Hovering tools produce generic motion events (`ACTION_HOVER_ENTER`, `ACTION_HOVER_MOVE`, `ACTION_HOVER_EXIT`), while touching tools produce touch events (`ACTION_DOWN`, `ACTION_POINTER_DOWN`, `ACTION_MOVE`, `ACTION_POINTER_UP`, `ACTION_UP`).
- **Classification rule** (`source.android.com/docs/core/interaction/input/touch-devices`):
  - A tool is **never** considered hovering if it is `BTN_TOOL_MOUSE` or `BTN_TOOL_LENS`.
  - Otherwise, an active in-range tool is **hovering** when (`pressure == 0` if a pressure axis is reported) **OR** (`BTN_TOUCH == 0` if `BTN_TOUCH` is supported).
  - Hover events are emitted **only when there are no touching tools** and at least one hovering tool. As soon as the stylus touches down, hover exits (`ACTION_HOVER_EXIT`) and touch begins (`ACTION_DOWN`); lifting back into RF proximity exits touch (`ACTION_UP`) and re-enters hover (`ACTION_HOVER_ENTER`).

### 15.2.7 Stylus Tools, Buttons & Axes Mapping

- **Tool type precedence**: `ABS_MT_TOOL_TYPE` supersedes `BTN_TOOL_*`; fallback is `MotionEvent.TOOL_TYPE_FINGER`.
  - `BTN_TOOL_FINGER`, `MT_TOOL_FINGER`, `BTN_TOOL_DOUBLETAP/TRIPLETAP/QUADTAP` → `TOOL_TYPE_FINGER`
  - `BTN_TOOL_PEN`, `MT_TOOL_PEN`, `BTN_TOOL_BRUSH`, `BTN_TOOL_PENCIL`, `BTN_TOOL_AIRBRUSH` → `TOOL_TYPE_STYLUS`
  - `BTN_TOOL_RUBBER` → `TOOL_TYPE_ERASER`
  - `BTN_TOOL_MOUSE`, `BTN_TOOL_LENS` → `TOOL_TYPE_MOUSE`
- **Button mapping nuance**:
  - `BTN_LEFT` → `BUTTON_PRIMARY`, `BTN_RIGHT` → `BUTTON_SECONDARY`, `BTN_MIDDLE` → `BUTTON_MIDDLE`
  - `BTN_BACK` / `BTN_SIDE` → `BUTTON_BACK` (also synthesizes `KEYCODE_BACK`)
  - `BTN_FORWARD` / `BTN_EXTRA` → `BUTTON_FORWARD` (also synthesizes `KEYCODE_FORWARD`)
  - **`BTN_STYLUS` / `BTN_STYLUS2`**: Legacy `source.android.com` touch-devices documentation still lists `BTN_STYLUS` → `BUTTON_SECONDARY` and `BTN_STYLUS2` → `BUTTON_TERTIARY`. In Android 6.0 (**API 23**), Android introduced dedicated **`MotionEvent.BUTTON_STYLUS_PRIMARY`** and **`MotionEvent.BUTTON_STYLUS_SECONDARY`** constants (and Android 14 / newer `Input.h` added `AKEYCODE_STYLUS_BUTTON_PRIMARY/SECONDARY/TERTIARY/TAIL`, with `AKEYCODE_STYLUS_BUTTON_TAIL = 311`). `[PARTIALLY VERIFIED]` — exact `TouchButtonAccumulator.cpp` conditional lines mapping `BTN_STYLUS`/`BTN_STYLUS2`/`BTN_STYLUS3` (including `stylusButtonMotionEventsEnabled`) were not fetched verbatim (see Section 15.8).
- **Stylus axes**: `AXIS_PRESSURE` (`[0, 1]` nominal, may exceed `1`), `AXIS_ORIENTATION` ($[-\pi, \pi]$ rad from vertical), `AXIS_TILT` ($[0, \pi/2]$ rad from perpendicular; `0` = upright), `AXIS_DISTANCE` (`0.0` = contact, `> 0` = hover).

### 15.2.8 External Touchpad Gesture Mapping (`TouchpadInputMapper.cpp`, Android 14+)

**Verified in full** against `TouchpadInputMapper.cpp` (commit `6929a0e5d92023f66b695adfedf46dd210e7e1db`) and `reader/Android.bp` (`fee02e7d...`):

- **ChromeOS `libgestures` integration**: Android 14 integrated ChromeOS's `libgestures`, vendored in AOSP at **`https://android.googlesource.com/platform/external/libchrome-gestures/`** (linked via `static_libs: ["libchrome-gestures"]` in `Android.bp`, tagged in `android-14.0.0_r27`).
- **Source & requirement**: Exposes `AINPUT_SOURCE_MOUSE | AINPUT_SOURCE_TOUCHPAD`. Requires a valid **Type B** `ABS_MT_SLOT` axis and configures `MultiTouchMotionAccumulator` with `slotAxisInfo.maxValue + 1` slots.
- **Interpreter setup**: `mGestureInterpreter(NewGestureInterpreter(), DeleteGestureInterpreter)` initialized with `GESTURES_DEVCLASS_TOUCHPAD`, wired with:
  1. `SetHardwareProperties(createHardwareProperties(deviceContext))`
  2. `SetPropProvider(...)` (`PropertyProvider`)
  3. `SetTimerProvider(...)` (gated by `enable_gestures_library_timer_provider()`)
  4. `SetCallback(gestureInterpreterCallback, this)`
- **Event processing flow**:
  - When `mPointerCaptured` is true: bypasses `libgestures` and delegates directly to `mCapturedEventConverter` (`CapturedTouchpadEventConverter.cpp`).
  - Otherwise: `mStateConverter.processRawEvent(rawEvent)` → `SelfContainedHardwareState` → `mGestureInterpreter->PushHardwareState(&schs.state)` → callback `consumeGesture()` → `mGestureConverter.handleGesture(when, readTime, mGestureStartTime, gesture)`.
- **Acceleration curve translation**: ChromeOS's `AccelFilterInterpreter` evaluates quadratic segments $v_{\text{out}}(x) = a x^2 + b x + c$ (`sqr_`, `mul_`, `int_`). Android's `createAccelerationCurveForPointerSensitivity` produces gain segments $g(x) = \text{baseGain} + \frac{\text{reciprocal}}{x}$, so $v_{\text{out}}(x) = x \cdot g(x) = \text{baseGain} \cdot x + \text{reciprocal}$. `TouchpadInputMapper` emits 4 `double`s per segment:
  `[maxPointerSpeedMmPerS, 0.0, baseGain, reciprocal]`.
- **Runtime `TOUCHPAD_SETTINGS` property keys**:
  - `"Use Custom Touchpad Pointer Accel Curve"`, `"Pointer Accel Curve"`
  - `"Use Custom Touchpad Scroll Accel Curve"`, `"Scroll Accel Curve"`
  - `"Scroll X Out Scale"`, `"Scroll Y Out Scale"`, `"Invert Scrolling"`
  - `"Tap Enable"`, `"Tap Drag Enable"`, `"Button Right Click Zone Enable"`
  - User speed preference ranges from **`-7` (slowest) to `7` (fastest)** (verified in `com_android_server_input_InputManagerService.cpp`).
- **Telemetry**: `MetricsAccumulator` feeds the `android::util::TOUCHPAD_USAGE` pull atom tracking `fingers`, `palms` (`ToolType::PALM`), `twoFingerSwipeGestures` (`kGestureTypeFling` w/ `GESTURES_FLING_START`), `threeFingerSwipeGestures` (`kGestureTypeSwipeLift`), `fourFingerSwipeGestures` (`kGestureTypeFourFingerSwipeLift`), and `pinchGestures` (`kGestureTypePinch` w/ `GESTURES_ZOOM_END`).
- **Reset quirk & lifetime safeguard**: Because `libgestures`' `GestureInterpreter` exposes no reset API, `resetGestureInterpreter()` pushes an empty `HardwareState` while `mResettingInterpreter = true` to suppress spurious gesture callbacks. The destructor explicitly clears `PropProvider` and `TimerProvider` prior to member teardown to prevent use-after-free.
- **Debugging**: `adb shell setprop log.tag.TouchpadInputMapperGestures DEBUG`.

### 15.2.9 In-Pipeline ML Palm Rejection (`UnwantedInteractionBlocker.cpp`)

Verified directly from AOSP commit [`4e6109a52729dc127ab41c94bcac5ab027ef450e`](https://android.googlesource.com/platform/frameworks/native/+/4e6109a52729dc127ab41c94bcac5ab027ef450e%5E1..4e6109a52729dc127ab41c94bcac5ab027ef450e/) and [`platform/external/libpalmrejection/`](https://android.googlesource.com/platform/external/libpalmrejection/):

- Positioned immediately downstream of `InputReader` (`services/inputflinger/UnwantedInteractionBlocker.cpp`).
- Contains **two** sequential filters guarded by `std::mutex mLock`:
  1. **`PreferStylusOverTouchBlocker`**: Suppresses finger touch contacts while a stylus is actively down (`mPreferStylusOverTouchBlocker.processMotion(*args)`).
  2. **Per-device `PalmRejector` map** (`std::map<int32_t /*deviceId*/, PalmRejector> mPalmRejectors`): Active only for touchscreen sources (`isFromTouchscreen(args->source)`) when `mEnablePalmRejection` is true. Wraps Chromium/ChromeOS Ozone's neural palm detector vendored in `external/libpalmrejection` (`ui/events/ozone/evdev/touch_filter/neural_stylus_palm_detection_filter_util.h`, `palm_detection_filter.h`), adapting `NotifyMotionArgs` into `::ui::InProgressTouchEvdev` via bidirectional `SlotState` (`mSlotsByPointerId` / `mPointerIdsBySlot`) and tracking suppressed contacts in `mSuppressedPointerIds`.
- **Deadlock avoidance**: Uses `QueuedInputListener mQueuedListener` so `mLock` is released **before** `mQueuedListener.flush()` invokes downstream stages — preventing deadlocks when `dump()` or watchdog `monitor()` runs concurrently on a Binder thread.
- **Reset behavior**: On `notifyDeviceReset()` (e.g., `SYN_DROPPED`), `PalmRejector` is erased and re-constructed in-place from its saved `AndroidPalmFilterDeviceInfo` rather than reset mutably.

---

## 15.3 AOSP `InputDispatcher` (`services/inputflinger/dispatcher/`)

Primary sources:
- `InputDispatcher.cpp` (`main`): https://android.googlesource.com/platform/frameworks/native/+/refs/heads/main/services/inputflinger/dispatcher/InputDispatcher.cpp
- `InputTarget::DispatchMode` refactor (`4b09c1f9...`): https://android.googlesource.com/platform/frameworks/native/+/4b09c1f9b58b5029b0360eadb0654b512be69a6b%5E%21/
- Multi-device streams refactor (`2899c55f...`): https://android.googlesource.com/platform/frameworks/native/+/2899c55fc54fc13089396eb41b0c919612b1c16a%5E%21/
- Android 15 API 35 `WindowManager` diff: https://developer.android.com/sdk/api_diff/35/changes/android.view.WindowManager
- Android 12 behavior changes: https://developer.android.com/about/versions/12/behavior-changes-all

### 15.3.1 Threading, Queues & Timeout Constants

`InputDispatcher` runs a dedicated looper thread (`InputDispatcherThread`) managing four queues plus `AnrTracker`:

| Queue / Structure | Scope | Purpose |
| :--- | :--- | :--- |
| `mInboundQueue` | Global | Incoming `EventEntry` items flushed from `InputReader` / upstream `InputListener` stages |
| `Connection::outboundQueue` | Per `InputChannel` | `DispatchEntry` items waiting to be serialized onto the Unix domain `socketpair` |
| `Connection::waitQueue` | Per `InputChannel` | `DispatchEntry` items already written to the socket, awaiting app `finishInputEvent()` ack |
| `mCommandQueue` | Global | Deferred policy callbacks (ANR triggers, user-activity pokes, focus changes) drained via `runCommandsLockedInterruptible()` without holding `mLock` |
| `AnrTracker mAnrTracker` | Global | Priority queue tracking expiration deadlines of unacknowledged `waitQueue` entries |

| Constant | Verified Value | Semantics |
| :--- | :--- | :--- |
| `DEFAULT_INPUT_DISPATCHING_TIMEOUT` | **`5s`** (`5000ms`) | Default ANR trigger if a connection fails to ack an event or no focused window exists for a key event |
| `STALE_EVENT_TIMEOUT` | **`10s * HwTimeoutMultiplier()`** | Drop threshold for overly delayed events |
| `SLOW_INTERCEPTION_THRESHOLD` | **`50ms`** | Logs warning when `WindowManagerPolicy` interception exceeds 50 ms |
| `KEY_WAITING_FOR_EVENTS_TIMEOUT` | **`500ms`** | Extra grace window letting in-flight motion events finish before routing a key event (e.g., button opening a new window) |
| `DEFAULT_USER_ACTIVITY_POKE_INTERVAL` | **`100ms`** | Minimum gap between `PowerManager` user-activity pokes |
| `RECENT_QUEUE_MAX_SIZE` | **`10`** | Ring buffer of recent events retained for `dumpsys input` diagnostics |

### 15.3.2 Window Hit-Testing, `TouchState`, Pointer Splitting & `DispatchMode`

Every `SurfaceControl` bearing an `InputWindowHandle` (synced from SurfaceFlinger in **top-down Z-order**) participates in hit-testing via its independent `TouchableRegion` (distinct from visual `frame`). `findTouchedWindowTargetsLocked()` executes two primary branches:

1. **New touch (`ACTION_DOWN`, or `ACTION_POINTER_DOWN` when splitting is enabled)**:
   - Hit-tests `findTouchedWindowAtLocked(displayId, x, y, isStylus)` top-down for the first non-SPY foreground window.
   - On `ACTION_DOWN`, collects higher-Z windows requesting `FLAG_WATCH_OUTSIDE_TOUCH` (`OUTSIDE` targets).
   - Determines **`isSplit`**: `true` if the newly touched window supports `FLAG_SPLIT_TOUCH` (disallowing mouse splitting).
   - Collects all overlapping spy windows above the foreground window via `findTouchedSpyWindowsAtLocked(displayId, x, y, isStylus)`.
   - Validates each target via `canWindowReceiveMotionLocked()` and records active `std::bitset<MAX_POINTER_ID + 1>` per `deviceId` in `TouchState` / `TouchedWindow`.
2. **Continuing gesture (`ACTION_MOVE`, `ACTION_UP`, `ACTION_CANCEL`, or non-split `ACTION_POINTER_DOWN`)**:
   - Verifies `tempTouchState.isDown(entry.deviceId)` (otherwise fails, except `ACTION_HOVER_EXIT`).
   - **`FLAG_SLIPPERY` transition**: For a single-pointer `ACTION_MOVE` leaving the sole slippery foreground window into another window, synthesizes `SLIPPERY_EXIT` (`ACTION_CANCEL`) to the old window and `SLIPPERY_ENTER` (`ACTION_DOWN`) to the new window (classic use: pulling down the status bar into the shade).
   - **Non-split `ACTION_POINTER_DOWN`**: Adds the new pointer to *all* existing `TouchedWindow`s in `tempTouchState`.

- **`InputTarget::DispatchMode` Refactor (Dec 2023, commit `4b09c1f9...`)**: Replaced bitmask dispatch-mode overloading with an explicit `DispatchMode` enum separated from orthogonal `InputTarget::Flags`:
  - `DispatchMode`: `AS_IS`, `OUTSIDE` (`ACTION_OUTSIDE`), `HOVER_ENTER`, `HOVER_EXIT`, `SLIPPERY_EXIT` (`ACTION_CANCEL`), `SLIPPERY_ENTER` (`ACTION_DOWN`).
  - `InputTarget::Flags`: `FOREGROUND`, `SPLIT`, `ZERO_COORDS` (`1 << 3`), `WINDOW_IS_OBSCURED`, `WINDOW_IS_PARTIALLY_OBSCURED` (`1 << 14`).
- **Simultaneous Multi-Device Streams (Oct 2023, commit `2899c55f...`)**: `TouchState` permits independent devices to touch *different* windows simultaneously (e.g., finger holding Window A while stylus writes on Window B). However, per-connection `InputState` still enforces at most **one active device per connection** (latest wins, except **stylus takes precedence** over non-stylus devices).

### 15.3.3 Spy Windows (`InputConfig::SPY`) & `pilferPointers()`

SystemUI gesture navigation (edge back via `EdgeBackGestureHandler`, bottom home-bar swipe-up, notification shade) cannot wait for apps to decline touches, nor can it block normal app clicks before the gesture commits. Android solves this via **spy windows + pointer pilfering**:

1. **Spy registration**: SystemUI invokes `InputManager.monitorGestureInput()`, creating a `GestureMonitorSpyWindow` container `SurfaceControl` under `DisplayContent.mInputOverlayLayer` with flags **`InputConfig::SPY`**, `NOT_FOCUSABLE`, and **`TRUSTED_OVERLAY`** (mandatory — a non-trusted `SPY` window causes a fatal error in `InputDispatcher`). This supersedes legacy global monitors (`monitorInput()` / `createInputMonitor()`).
2. **Parallel observation**: During hit-testing, `findTouchedSpyWindowsAtLocked()` walks top-down and adds every hit `SPY` window **without** terminating the search, stopping only at the first non-SPY touchable window (the `FOREGROUND` window). Both the spy window and the app window receive the initial `ACTION_DOWN` and early `ACTION_MOVE` events simultaneously (spy windows lack the `FOREGROUND` flag).
3. **Stealing the gesture (`pilferPointers`)**:
   - Once SystemUI's recognizer classifies the stroke (e.g., horizontal drag from screen edge exceeding slop), it calls `InputMonitor.pilferPointers()` → IPC → **`InputDispatcher::pilferPointers(token)`** → `pilferPointersLocked()`.
   - `InputDispatcher` locates all pointers currently active on that spy window, records them via `window.addPilferingPointers(deviceId, pointerIds)`, synthesizes **`ACTION_CANCEL`** (logged with reason **`"input channel stole pointer stream"`**) to **every other window** receiving those pointers, and strips those pointers via `tempTouchState.cancelPointersForNonPilferingWindows()`.
   - Any *subsequent* new pointer landing on a window already in a pilfering state is automatically marked as pilfering too.

```text
User Edge Swipe    Spy Window (SystemUI)            App Foreground Window
───────────────    ─────────────────────            ─────────────────────
ACTION_DOWN   ───► ACTION_DOWN (no FOREGROUND) ───► ACTION_DOWN (FOREGROUND)
ACTION_MOVE   ───► ACTION_MOVE                 ───► ACTION_MOVE
                   [edge drag detected]
                   pilferPointers(token) ──► InputDispatcher
                                               ├──► ACTION_CANCEL ("stole pointer stream")
ACTION_MOVE   ───► ACTION_MOVE                      (no further events)
ACTION_UP     ───► ACTION_UP                        (no further events)
```

### 15.3.4 Android 15 (API 35) Cross-Process Touch Transfer (`InputTransferToken`)

> **Important API Name Clarification**: Informal references sometimes call this `SurfaceControl.transferTouchGesture`. Verified against the official API 35 diff ([`android.view.WindowManager`](https://developer.android.com/sdk/api_diff/35/changes/android.view.WindowManager)), the public Java method lives on **`android.view.WindowManager`**, not `SurfaceControl`:
> ```java
> public boolean transferTouchGesture(
>     @NonNull InputTransferToken transferFromToken,
>     @NonNull InputTransferToken transferToToken
> )
> ```

- **Token class**: `android.window.InputTransferToken` (opaque `Parcelable` safe to pass across Binder between host and embedded processes).
- **Obtaining tokens**:
  - `AttachedSurfaceControl.getInputTransferToken()` (host window)
  - `SurfaceControlViewHost.SurfacePackage.getInputTransferToken()` (embedded cross-process UI, e.g., Privacy Sandbox / remote widgets)
  - `WindowManager.registerBatchedSurfaceControlInputReceiver(...)` / `unregisterSurfaceControlInputReceiver(...)` (receiving input directly on a `SurfaceControl`)
  - NDK equivalents: `AInputReceiver_getInputTransferToken`, `AInputTransferToken_fromJava`, `AInputTransferToken_toJava` (Android NDK API 35).
- **Transfer semantics**:
  - Returns `true` if `InputDispatcher` successfully reassigned the active gesture.
  - **Originating window**: receives synthesized **`ACTION_CANCEL`** and no further events for that gesture.
  - **Destination window**: receives synthesized **`ACTION_DOWN`** followed by the remainder of the active stream. **Prior events from before the handoff are NOT replayed.**
  - **Scope**: Applies **strictly to the current in-progress gesture**; the next `ACTION_DOWN` performs normal Z-order hit-testing.

### 15.3.5 Touch Occlusion & Untrusted Touches (Android 12 / API 31+)

To defeat tapjacking attacks using `FLAG_NOT_TOUCHABLE` overlays, Android 12 introduced system-enforced untrusted-touch blocking inside `InputDispatcher::isTouchTrustedLocked(const TouchOcclusionInfo& occlusionInfo)` (verified in `InputDispatcher.cpp` on `main`):

- **Blocked by default**: Pass-through touches arriving at a window through an obscuring window belonging to a **different app** (including `TYPE_APPLICATION_OVERLAY`, which is untrusted).
- **Combined multi-overlay opacity formula** (verified verbatim comment/code fragment in `InputDispatcher.cpp`: `opacity(A)] * [1 - opacity(B)]`):
  $$\alpha_{\text{total}} = 1 - \prod_{i=1}^{k} (1 - \alpha_i)$$
  Implemented iteratively as `opacity = 1 - (1 - opacity) * (1 - windowAlpha)`.
- **Maximum threshold**: Default **`0.8f`** (`80%` combined opacity), queryable at runtime via **`InputManager.getMaximumObscuringOpacityForTouch()`** (API 31+).
- **Exemptions (touch allowed)**:
  1. Same-app windows (matching UID / package ownership).
  2. Trusted overlays (`InputConfig::TRUSTED_OVERLAY`: accessibility services, IMEs, Assistant, system windows).
  3. Invisible windows (`View.GONE` / `View.INVISIBLE`) or fully transparent windows (`alpha == 0.0f`).
  4. `SYSTEM_ALERT_WINDOW` overlays whose combined $\alpha_{\text{total}} \le 0.8$ (when targeting standard policy).
- **Flags & diagnostics**:
  - `isWindowObscuredAtPointLocked()` populates `MotionEvent.FLAG_WINDOW_IS_OBSCURED` (touch point itself covered) and `FLAG_WINDOW_IS_PARTIALLY_OBSCURED` (API 29+, another region of the window covered).
  - Blocked events log to Logcat: `ALOGW("Untrusted touch due to occlusion by %s/%d", ...)`.
  - Individual views can opt into stricter rejection via `android:filterTouchesWhenObscured="true"` (`View.setFilterTouchesWhenObscured(true)`), checked in `View.onFilterTouchEventForSecurity()`.

### 15.3.6 Verified Input Events (API 30+)

- Sensitive transactions (payments, permission grants, cross-process touch delegation) can call **`InputManager.verifyInputEvent(InputEvent)`** → `InputDispatcher::verifyInputEvent()`.
- `InputFlinger`'s `HmacKeyManager` generates a per-boot random secret via Linux `getrandom()` (falling back to `/dev/urandom` only if unavailable) and signs immutable original event fields with **HMAC-SHA256** (returning `INVALID_HMAC` on error).
- Returns a `VerifiedMotionEvent` (or `VerifiedKeyEvent`), or `null` if the event was forged, injected without verification, or altered after dispatch. `[PARTIALLY VERIFIED]` — the exact full list of Java getters on `VerifiedMotionEvent` was not browsed verbatim due to sidebar truncation on `developer.android.com` (see Section 15.8).

---

## 15.4 AOSP `View.java` Built-in Touch State Machine & `ViewConfiguration`

Primary sources:
- `ViewConfiguration.java` (`master`): https://android.googlesource.com/platform/frameworks/base/+/master/core/java/android/view/ViewConfiguration.java
- `View.java` (`android-15.0.0_r5`): https://android.googlesource.com/platform/frameworks/base/+/refs/tags/android-15.0.0_r5/core/java/android/view/View.java
- `TouchDelegate.java` (`main`): https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/TouchDelegate.java?autodive=0%2F%2F
- `core/res/res/values/config.xml`: https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml

### 15.4.1 `ViewConfiguration.java` Verified Constants Table

| Constant | Verified Value | Unit | Notes / Resource Override |
| :--- | :--- | :--- | :--- |
| `PRESSED_STATE_DURATION` | **`64`** | ms | Minimum visible press flash for fast taps (`UnsetPressedState`) |
| `TAP_TIMEOUT` | **`100`** | ms | Delay before `PREPRESSED` → `PRESSED` inside scrolling containers (`CheckForTap`) |
| `DEFAULT_LONG_PRESS_TIMEOUT` | **`400`** | ms | Overridden by `Settings.Secure.LONG_PRESS_TIMEOUT` |
| `DEFAULT_MULTI_PRESS_TIMEOUT` | **`300`** | ms | Multi-press (triple-click/key) timeout |
| `DOUBLE_TAP_TIMEOUT` | **`300`** | ms | Max gap between first up and second down |
| `DOUBLE_TAP_MIN_TIME` | **`40`** | ms | Min gap rejecting accidental hardware bounce |
| `JUMP_TAP_TIMEOUT` | **`500`** | ms | Legacy jump-tap timeout |
| `HOVER_TAP_TIMEOUT` / `HOVER_TAP_SLOP` | **`150`** ms / **`20`** px | ms / px | Accessibility/hover tap timing & slop |
| `TOUCH_SLOP` | **`8`** | dp | `config_viewConfigurationTouchSlop` |
| `HANDWRITING_SLOP` | **`2`** | dp | `config_viewConfigurationHandwritingSlop` (`<dimen>2dp</dimen>` in `config.xml` — 4× tighter than finger touch!) |
| `HANDWRITING_GESTURE_LINE_MARGIN` | **`16`** | dp | Stylus handwriting gesture line margin |
| `mHoverSlop` fallback | **`4`** (`TOUCH_SLOP / 2`) | dp | `config_viewConfigurationHoverSlop` |
| `PAGING_TOUCH_SLOP` | **`16`** (`TOUCH_SLOP * 2`) | dp | Used by paging containers (`ViewPager`) |
| `DOUBLE_TAP_SLOP` | **`100`** | dp | Max distance between two taps of a double-tap |
| `WINDOW_TOUCH_SLOP` | **`16`** | dp | Out-of-window slop |
| `EDGE_SLOP` | **`12`** | dp | Multiplied by `1.5×` on `SCREENLAYOUT_SIZE_XLARGE` |
| `MINIMUM_FLING_VELOCITY` | **`50`** | dp/s | Floor velocity for fling initiation |
| `MAXIMUM_FLING_VELOCITY` | **`8000`** | dp/s | Cap velocity passed to `OverScroller` |
| `SCROLL_FRICTION` | **`0.015f`** | — | Dimensionless spline deceleration friction |
| `HORIZONTAL_SCROLL_FACTOR` / `VERTICAL_SCROLL_FACTOR` | **`64`** | dp | Scroll distance per 1.0 unit of `AXIS_HSCROLL` / `AXIS_VSCROLL` / `AXIS_SCROLL` |
| `AMBIGUOUS_GESTURE_MULTIPLIER` | **`2f`** | × | `config_ambiguousGestureMultiplier`, clamped `Math.max(1.0f, ...)` |
| `HOVER_TOOLTIP_SHOW_TIMEOUT` | **`500`** | ms | Delay before hover tooltip opens |
| `LONG_PRESS_TOOLTIP_HIDE_TIMEOUT` | **`1500`** | ms | Auto-hide after long-press release |
| `HOVER_TOOLTIP_HIDE_TIMEOUT` | **`15000`** | ms | Auto-hide for non-short hover tooltip |
| `HOVER_TOOLTIP_HIDE_SHORT_TIMEOUT` | **`3000`** | ms | Auto-hide for short hover tooltip |

- **API 34+ Device/Axis-Scoped Fling Velocity**: `getScaledMinimumFlingVelocity(inputDeviceId, axis, source)` and `getScaledMaximumFlingVelocity(...)` return `mMinimumRotaryEncoderFlingVelocity` / `mMaximumRotaryEncoderFlingVelocity` for `SOURCE_ROTARY_ENCODER`, or sentinel bounds `NO_FLING_MIN_VELOCITY = Integer.MAX_VALUE` / `NO_FLING_MAX_VELOCITY = Integer.MIN_VALUE` if the source/axis cannot fling. Haptic scroll ticks expose `isHapticScrollFeedbackEnabled()` and `getHapticScrollFeedbackTickInterval()` (`config_rotaryEncoderAxisScrollTickInterval`).

### 15.4.2 `View.onTouchEvent(MotionEvent)` State Machine

`View` manages interactive press/click/long-press transitions using two private flag bits (`PFLAG_PREPRESSED`, `PFLAG_PRESSED`), two booleans (`mHasPerformedLongPress`, `mIgnoreNextUpEvent`), and four lazily allocated `Runnable`s (`mPendingCheckForTap`, `mPendingCheckForLongPress`, `mUnsetPressedState`, `mPerformClick`).

```text
                           ┌──────────────────────────────────────────┐
                           │                   IDLE                   │
                           │ (PREPRESSED=0, PRESSED=0, longPress=0)   │
                           └─────────┬──────────────────────┬─────────┘
                                     │ ACTION_DOWN          │ ACTION_DOWN
                    isInScrollingContainer() == true        │ isInScrollingContainer() == false
                                     ▼                      ▼
                         ┌───────────────────────┐   ┌───────────────────────┐
                         │      PREPRESSED       │   │        PRESSED        │
                         │ postDelayed(          │   │ setPressed(true,x,y)  │
                         │  CheckForTap, 100ms)  │   │ checkForLongClick(    │
                         └────┬─────┬───────┬────┘   │  0, x, y, classif.)   │
                              │     │       │        └───┬──────┬───────┬────┘
            CheckForTap fires │     │       │            │      │       │
            (after 100ms):    │     │       │            │      │       │
            setPressed(true)  │     │       │            │      │       │
            checkForLongClick(│     │       │            │      │       │
             100ms, ...)      │     │       │            │      │       │
            ──────────────────┼─────┼───────┼───────────►│      │       │
                              │     │       │            │      │       │
     ACTION_MOVE outside      │     │       │  ACTION_UP │      │       │ CheckForLongPress
     pointInView(x,y,slop)    │     │       │            │      │       │ (at 400ms - offset,
     or ACTION_CANCEL         │     │       │            ▼      │       │  ×2 if AMBIGUOUS,
     ─────────────────────────┘     │       │   ┌─────────────┐ │       │  or immediate on
               │                    │       │   │ FLASH+CLICK │ │       │  DEEP_PRESS)
               │          ACTION_UP │       │   │ setPressed  │ │       ▼
               │          (fast tap)▼       │   │ (true) if   │ │  ┌──────────────┐
               │       ┌──────────────────┐ │   │ prepressed; │ │  │ LONG_PRESSED │
               │       │ setPressed(true) │ │   │ post(       │ │  │ performLong- │
               │       │ postDelayed(     │ │   │  Perform-   │ │  │ Click() == T │
               │       │  UnsetPressed,   │ │   │  Click)     │ │  │ mHasPerfLP=T │
               │       │  64ms)           │ │   └──────┬──────┘ │  └──────┬───────┘
               │       │ post(PerformClick│ │          │        │         │
               │       └────────┬─────────┘ │          │        │         │ ACTION_UP
               │                │           │          │        │         │ (NO click!)
               ▼                ▼           ▼          ▼        ▼         ▼
             ┌──────────────────────────────────────────────────────────────┐
             │  Remove pending callbacks, clear PREPRESSED / PRESSED → IDLE │
             │  (MOVE outside slop or ACTION_CANCEL cancels click & LP)     │
             └──────────────────────────────────────────────────────────────┘
```

### 15.4.3 Step-by-Step Execution Rules

1. **Clickability guard**: Only runs state machine if the view is `CLICKABLE`, `LONG_CLICKABLE`, `CONTEXT_CLICKABLE`, or shows a long-press tooltip. Crucially, a **disabled** clickable view **still returns `true` (consumes events)** without firing callbacks — preventing touches from leaking through disabled buttons to siblings below.
2. **`ACTION_DOWN`**:
   - Clears `mHasPerformedLongPress = false`.
   - Calls `isInScrollingContainer()` (walks ancestors checking `ViewGroup.shouldDelayChildPressedState()`).
     - **`true`**: Sets `PFLAG_PREPRESSED`, allocates/posts `CheckForTap` with `ViewConfiguration.getTapTimeout()` (`100ms`). If the user starts scrolling within 100 ms, the parent intercepts with `ACTION_CANCEL` before the button ever flashes pressed. When `CheckForTap` fires at `t = 100ms`, it clears `PFLAG_PREPRESSED`, calls `setPressed(true, x, y)`, and calls `checkForLongClick(ViewConfiguration.getTapTimeout(), x, y, TOUCH_GESTURE_CLASSIFIED__CLASSIFICATION__UNKNOWN_CLASSIFICATION)` so total time-to-long-press remains **400 ms** (`400 - 100 = 300ms` remaining), NOT 500 ms!
     - **`false`**: Immediately calls `setPressed(true, x, y)` and `checkForLongClick(0, x, y, classification)`.
3. **`checkForLongClick(long delayOffset, float x, float y, int classification)`** `[PARTIALLY VERIFIED]`:
   - Schedules `CheckForLongPress` at `ViewConfiguration.getLongPressTimeout() - delayOffset`.
   - **Gesture classification (API 29+ `MotionEvent.getClassification()`)**:
     - `CLASSIFICATION_AMBIGUOUS_GESTURE`: Multiplies long-press timeout by `ViewConfiguration.getAmbiguousGestureMultiplier()` (default **`2.0f`**, e.g., `800ms`) when `InputProcessor` marks the touch ambiguous.
     - `CLASSIFICATION_DEEP_PRESS`: Accelerates/triggers pending long-press early on intentional firm press (note: exact `View.java` line-level branch for `DEEP_PRESS` removal/repost was not fetched verbatim; see Section 15.8).
   - When `CheckForLongPress.run()` succeeds (`performLongClick(x, y)` returns `true`), it sets **`mHasPerformedLongPress = true`**, suppressing the click on `ACTION_UP`.
4. **`ACTION_MOVE`**:
   - Updates drawable hotspot (`drawableHotspotChanged(x, y)`).
   - Evaluates forgiving hit box **`pointInView(localX, localY, mTouchSlop)`**:
     ```java
     // Forgiving half-open bounds expanded by mTouchSlop on all 4 sides
     localX >= -slop && localY >= -slop
         && localX < ((mRight - mLeft) + slop)
         && localY < ((mBottom - mTop) + slop);
     ```
     `[PARTIALLY VERIFIED]` — exact `View.java` expression matches longstanding AOSP specification and `TouchDelegate`'s `-(slop * 2)` ejection math (verified directly in `TouchDelegate.java`).
   - Once the pointer leaves this expanded box: removes `CheckForTap` and `CheckForLongPress`, calls `setPressed(false)` (if pressed), and clears `PFLAG_PREPRESSED`. Moving *back* inside on the same gesture does **not** re-arm press or click!
5. **`ACTION_UP`**:
   - Checks `boolean prepressed = (mPrivateFlags & PFLAG_PREPRESSED) != 0`.
   - If `PFLAG_PRESSED` or `prepressed`:
     - Requests focus if `isFocusable() && isFocusableInTouchMode() && !isFocused()` (`boolean focusTaken`).
     - If **`prepressed`**, calls **`setPressed(true, x, y)`** so a sub-100ms tap inside a scrolling list still renders its pressed ripple/state!
     - If `!mHasPerformedLongPress && !mIgnoreNextUpEvent`: cancels pending `CheckForLongPress`; if `!focusTaken`, **posts `mPerformClick` via `post(mPerformClick)`** (so the pressed visual frame paints before the click handler runs; falls back to synchronous `performClickInternal()` only if `post()` returns `false`, e.g., detached view).
     - Unsetting pressed state: If `prepressed` (or `!post(mUnsetPressedState)` fallback), calls **`postDelayed(mUnsetPressedState, ViewConfiguration.getPressedStateDuration())`** (`64ms`); otherwise posts immediately (`post(mUnsetPressedState)`).
   - Resets `mIgnoreNextUpEvent = false`.
6. **`ACTION_CANCEL`**: Removes tap/long-press callbacks, clears `PFLAG_PREPRESSED`, calls `setPressed(false)`, resets `mHasPerformedLongPress` / `mIgnoreNextUpEvent`.

### 15.4.4 `TouchDelegate` (Verified in Full)

Verified verbatim against [`TouchDelegate.java`](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/TouchDelegate.java?autodive=0%2F%2F) (`main`):

- Expands a child view's hit region beyond its layout bounds by attaching a `TouchDelegate(Rect bounds, View delegateView)` on an ancestor view (`parent.setTouchDelegate(delegate)`).
- Stores `mBounds` (in parent coordinates) and **`mSlopBounds`**, computed by inflating `mBounds` outward via `mSlopBounds.inset(-mSlop, -mSlop)` where `mSlop = ViewConfiguration.get(delegateView.getContext()).getScaledTouchSlop()`.
- **Event routing**:
  - `ACTION_DOWN`: unconditionally sets **`mDelegateTargeted = mBounds.contains(x, y)`** (fixing the classic legacy AOSP bug where an `ACTION_DOWN` outside `mBounds` left `mDelegateTargeted = true`, breaking composite multi-child `TouchDelegate` lists).
  - `ACTION_MOVE`, `ACTION_UP`, `ACTION_POINTER_DOWN`, `ACTION_POINTER_UP`: if `mDelegateTargeted`, checks `mSlopBounds.contains(x, y)`; if outside, sets `hit = false`.
  - `ACTION_CANCEL`: forwards once and resets `mDelegateTargeted = false`.
- **Coordinate rewriting trick**:
  - If `hit == true`: rewrites **`event.setLocation(mDelegateView.getWidth() / 2, mDelegateView.getHeight() / 2)`** (always guarantees `pointInView()` succeeds on the child!).
  - If `hit == false`: rewrites **`event.setLocation(-(slop * 2), -(slop * 2))`** (strictly outside `-slop`, forcing the child's `pointInView(x, y, mTouchSlop)` to return `false` and clear its pressed state!).
- Also implements `onTouchExplorationHoverEvent()` (TalkBack) and `getTouchDelegateInfo()` (`AccessibilityNodeInfo.TouchDelegateInfo`, API 29+).

### 15.4.5 Context Clicks & Tooltips

- **Context click** (API 23+): Triggered by mouse right-click (`BUTTON_SECONDARY`) or primary stylus button (`BUTTON_STYLUS_PRIMARY`) via `ACTION_BUTTON_PRESS` / `ACTION_BUTTON_RELEASE` (`MotionEvent.getActionButton()`), invoking `performContextClick(x, y)` / `OnContextClickListener`.
- **Tooltips** (`android:tooltipText` / `TooltipCompat`, API 26+): Controlled by `ViewConfiguration` constants verified above — hovering shows after **`500ms`** (`HOVER_TOOLTIP_SHOW_TIMEOUT`) and hides after **`15000ms`** (`3000ms` short); long-pressing shows on long-press and hides **`1500ms`** after `ACTION_UP` (`LONG_PRESS_TOOLTIP_HIDE_TIMEOUT`).

---

## 15.5 AOSP `ViewGroup.java` Event Routing & Multi-Touch Splitting

Primary source: [`core/java/android/view/ViewGroup.java`](https://android.googlesource.com/platform/frameworks/base/+/master/core/java/android/view/ViewGroup.java) (`master` & `android-13.0.0_r12`).

### 15.5.1 `dispatchTouchEvent(MotionEvent ev)` Algorithm

```text
dispatchTouchEvent(ev):
  1. Security check: if !onFilterTouchEventForSecurity(ev) → return false
     (drops if FILTER_TOUCHES_WHEN_OBSCURED && FLAG_WINDOW_IS_OBSCURED)

  2. ACTION_DOWN reset:
     if actionMasked == ACTION_DOWN:
       cancelAndClearTouchTargets(ev)   // defensive ACTION_CANCEL to stale targets
       resetTouchState()                // clears mFirstTouchTarget AND FLAG_DISALLOW_INTERCEPT!

  3. Interception check:
     if actionMasked == ACTION_DOWN || mFirstTouchTarget != null:
       disallowIntercept = (mGroupFlags & FLAG_DISALLOW_INTERCEPT) != 0
       intercepted = disallowIntercept ? false : onInterceptTouchEvent(ev)
     else:
       // No child claimed ACTION_DOWN → parent owns stream; onInterceptTouchEvent NOT called!
       intercepted = true

  4. New pointer assignment (when !canceled && !intercepted &&
     (actionMasked == ACTION_DOWN || (split && actionMasked == ACTION_POINTER_DOWN)
      || actionMasked == ACTION_HOVER_MOVE)):
     idBitsToAssign = split ? (1 << ev.getPointerId(actionIndex)) : TouchTarget.ALL_POINTER_IDS
     preorderedList = buildTouchDispatchChildList()   // Z-ordered copy (or null)
     for i = childrenCount - 1 down to 0:             // reverse drawing order (topmost first)
       child = getChild(preorderedList, i, customOrder)
       if !child.canReceivePointerEvents() || !isTransformedTouchPointInView(x, y, child, null):
         continue
       if existingTarget = getTouchTarget(child) != null:
         existingTarget.pointerIdBits |= idBitsToAssign
         break
       if dispatchTransformedTouchEvent(ev, cancel=false, child, idBitsToAssign):
         newTouchTarget = addTouchTarget(child, idBitsToAssign)
         alreadyDispatchedToNewTouchTarget = true
         break
     if newTouchTarget == null && mFirstTouchTarget != null:
       // Pointer missed all siblings → assign to least-recently added target
       target = tail(mFirstTouchTarget)
       target.pointerIdBits |= idBitsToAssign

  5. Dispatch to self or active TouchTargets:
     if mFirstTouchTarget == null:
       handled = dispatchTransformedTouchEvent(ev, canceled, child=null, ALL_POINTER_IDS)
     else:
       for target in mFirstTouchTarget (singly linked list):
         if alreadyDispatchedToNewTouchTarget && target == newTouchTarget:
           handled = true
         else:
           cancelChild = resetCancelNextUpFlag(target.child) || intercepted
           if dispatchTransformedTouchEvent(ev, cancelChild, target.child, target.pointerIdBits):
             handled = true
           if cancelChild:
             unlinkAndRecycle(target)   // child canceled on mid-gesture intercept!
         if actionMasked == ACTION_POINTER_UP && split:
           removePointerIdFromTargets(1 << ev.getPointerId(actionIndex))

  6. Terminal cleanup:
     if canceled || actionMasked == ACTION_UP || actionMasked == ACTION_HOVER_MOVE:
       resetTouchState()
```

**Three subtle invariants that trip up gesture implementations**:
1. **`FLAG_DISALLOW_INTERCEPT` is ALWAYS cleared on `ACTION_DOWN`**: A child calling `getParent().requestDisallowInterceptTouchEvent(true)` only suppresses `onInterceptTouchEvent` for the *remainder of the current gesture*. Every new `ACTION_DOWN` resets it in `resetTouchState()` (so `onInterceptTouchEvent(ACTION_DOWN)` always runs!).
2. **`onInterceptTouchEvent` is NOT called once the parent owns the stream**: If no child accepted `ACTION_DOWN` (`mFirstTouchTarget == null`), subsequent `ACTION_MOVE`/`ACTION_UP` events go straight to `super.dispatchTouchEvent(ev)` (`ViewGroup`'s own `onTouchEvent`) without re-entering `onInterceptTouchEvent`.
3. **Mid-gesture interception cancels children *without* dropping parent pointer tracking**: On the first `ACTION_MOVE` where `onInterceptTouchEvent` returns `true`, `ViewGroup` sets `cancelChild = true`, dispatches a synthesized `ACTION_CANCEL` to every `TouchTarget` in `mFirstTouchTarget`, and unlinks them. On that *exact* `ACTION_MOVE`, the parent's own `onTouchEvent` is **not** called yet; the **next** `ACTION_MOVE` sees `mFirstTouchTarget == null` and enters the parent's `onTouchEvent` directly.

### 15.5.2 Reverse Z-Order Hit-Testing & Inverse Matrix Transform

- **`buildTouchDispatchChildList()`**: Sorts children by `View.getZ()` (`elevation + translationZ`, API 21+) combined with drawing order (`getChildDrawingOrder()` when `isChildrenDrawingOrderEnabled()` is true). Hit-testing iterates **backwards** (`childrenCount - 1` → `0`) so the topmost painted child gets first crack.
- **`isTransformedTouchPointInView(x, y, child, outLocalPoint)`**: Translates `(x, y)` by `(mScrollX - child.mLeft, mScrollY - child.mTop)`, applies `child.getInverseMatrix()` if `!child.hasIdentityMatrix()` (handling `rotation`, `scaleX/Y`, `translationX/Y`, and animation matrices), and tests `child.pointInView(localX, localY)` (with `slop = 0`).

### 15.5.3 `TouchTarget` Linked List & Multi-Touch Splitting (`FLAG_SPLIT_TOUCH`)

`TouchTarget` is a pooled singly linked list (`mFirstTouchTarget` → `next`) pairing `View child` with an `int pointerIdBits` 32-bit mask (enabled by default since API 11 via `android:splitMotionEvents="true"`, i.e., `FLAG_SPLIT_TOUCH`):

```text
Example: Two-button toolbar with FLAG_SPLIT_TOUCH = true
  t0: Finger A (pointerId = 0) touches ButtonLeft
      mFirstTouchTarget ──► [child: ButtonLeft,  pointerIdBits: 0b0001]
      ButtonLeft receives: ACTION_DOWN (id=0)

  t1: Finger B (pointerId = 1) touches ButtonRight (while Finger A stays down)
      mFirstTouchTarget ──► [child: ButtonRight, pointerIdBits: 0b0010]
                        ──► [child: ButtonLeft,  pointerIdBits: 0b0001]
      ButtonRight receives: ACTION_DOWN (id=1)   ◄── MotionEvent.split(0b0010) rewrites POINTER_DOWN → DOWN!
      ButtonLeft  receives: ACTION_MOVE (id=0)   ◄── pointer 1 filtered out!

  t2: Finger C (pointerId = 2) also touches ButtonLeft
      ButtonLeft's existing TouchTarget is updated: pointerIdBits = 0b0101
      ButtonLeft  receives: ACTION_POINTER_DOWN (ids=0,2)
      ButtonRight receives: ACTION_MOVE (id=1)
```

### 15.5.4 `dispatchTransformedTouchEvent()` Fast Path vs. Slow Path

Verified from `ViewGroup.java`:
1. **Cancellation**: If `cancel || oldAction == ACTION_CANCEL`, temporarily sets action to `ACTION_CANCEL`, dispatches to `super.dispatchTouchEvent(event)` (if `child == null`) or `child.dispatchTouchEvent(event)`, restores `oldAction`, and returns.
2. **Bitmask intersection**: `newPointerIdBits = oldPointerIdBits & desiredPointerIdBits`. If `0`, returns `false` immediately (pointer does not belong to this child).
3. **Zero-allocation fast path**: If `newPointerIdBits == oldPointerIdBits` **AND** `(child == null || child.hasIdentityMatrix())`, mutates `event` in-place via `event.offsetLocation(mScrollX - child.mLeft, mScrollY - child.mTop)`, dispatches, and restores `event.offsetLocation(-offsetX, -offsetY)` — **zero heap allocation per `ACTION_MOVE`!**
4. **Slow path (split or transformed)**: Clones via `MotionEvent.obtain(event)` (if same pointer bits) or **`event.split(newPointerIdBits)`** (if subset — rewrites `ACTION_POINTER_DOWN`→`ACTION_DOWN` and `ACTION_POINTER_UP`→`ACTION_UP` when transitioning to/from 1 pointer in the subset), offsets by scroll/position, applies `transformedEvent.transform(child.getInverseMatrix())` when `!hasIdentityMatrix()`, dispatches, and calls `transformedEvent.recycle()`.

---

## 15.6 `RecyclerView`, `NestedScrollingParent3`, & Form Factors

### 15.6.1 `RecyclerView` Multi-Finger Scroll Tracking

Source: `androidx/recyclerview/widget/RecyclerView.java` ([`androidx-main`](https://android.googlesource.com/platform/frameworks/support/+/refs/heads/androidx-master-dev/recyclerview/recyclerview/src/main/java/androidx/recyclerview/widget/RecyclerView.java), and framework copy [`core/java/com/android/internal/widget/RecyclerView.java`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/java/com/android/internal/widget/RecyclerView.java)).

- **Scroll states**: `SCROLL_STATE_IDLE` (`0`), `SCROLL_STATE_DRAGGING` (`1`), `SCROLL_STATE_SETTLING` (`2`).
- **Active pointer tracking**: Rather than averaging fingers (which causes a jarring jump when a finger lifts) or locking blindly to pointer index `0`, `RecyclerView` tracks a single **`mScrollPointerId`** alongside integer anchors `mInitialTouchX` / `mInitialTouchY` (for slop comparison before `DRAGGING`) and `mLastTouchX` / `mLastTouchY` (for per-frame scroll deltas) (`[PARTIALLY VERIFIED]` — exact rounding `(int)(e.getX() + 0.5f)` pattern; `onPointerUp` signature verified from AOSP snippet):
  - **`ACTION_DOWN`**: Sets `mScrollPointerId = e.getPointerId(0)`; initializes `mInitialTouchX/Y` and `mLastTouchX/Y`; calls `startNestedScroll(nestedScrollAxis, TYPE_TOUCH)`.
  - **`ACTION_POINTER_DOWN`**: Switches `mScrollPointerId = e.getPointerId(actionIndex)` (**newest finger takes control** for relay/infinite scrolling!), resetting `mInitialTouchX/Y` and `mLastTouchX/Y` to that pointer's position so zero jump occurs.
  - **`ACTION_POINTER_UP` → `onPointerUp(MotionEvent e)`**:
    ```java
    private void onPointerUp(MotionEvent e) {
        final int actionIndex = e.getActionIndex();
        if (e.getPointerId(actionIndex) == mScrollPointerId) {
            // Pick a new pointer to pick up the slack and reset anchors to avoid jumps
            final int newIndex = actionIndex == 0 ? 1 : 0;
            mScrollPointerId = e.getPointerId(newIndex);
            mInitialTouchX = mLastTouchX = (int) (e.getX(newIndex) + 0.5f);
            mInitialTouchY = mLastTouchY = (int) (e.getY(newIndex) + 0.5f);
        }
    }
    ```
    *(Note: `final int actionIndex = e.getActionIndex(); if (e.getPointerId(actionIndex) == mScrollPointerId)` verified verbatim in AOSP snippet; interior lines marked `[PARTIALLY VERIFIED]` in Section 15.8.)*
  - **Window offset compensation for `VelocityTracker`**: Because a `NestedScrollingParent` (e.g., `CoordinatorLayout` + `AppBarLayout`) can move the `RecyclerView` inside the window during `dispatchNestedPreScroll`/`dispatchNestedScroll`, `RecyclerView` adds accumulated `mNestedOffsets[0/1]` to a cloned `MotionEvent` (`vtev.offsetLocation(...)`) before feeding `VelocityTracker.addMovement(vtev)`, preventing feedback oscillation.

### 15.6.2 `NestedScrollingChild3` / `NestedScrollingParent3` Protocol

Verified verbatim from [`NestedScrollingChildHelper.java`](https://android.googlesource.com/platform/frameworks/support/+/refs/heads/androidx-main/core/core/src/main/java/androidx/core/view/NestedScrollingChildHelper.java?source=post_page---------------------------%2F%2F%2F%2F%2F%2F%2F&autodive=0%2F%2F%2F%2F%2F%2F%2F%2F%2F%2F) (`blob: 9936b772ade7a7fc99a32c5e3c46058ddd3f01ec`, `androidx-main`).

#### Evolution (V1 → V2 → V3)
- **V1 (`NestedScrollingChild` / `Parent`, API 21+)**: Only `TYPE_TOUCH` drags; `onNestedScroll` returned `void` with no way for parent to tell child how much *unconsumed* delta the parent actually used.
- **V2 (`NestedScrollingChild2` / `Parent2`)**: Added `@NestedScrollType int type` distinguishing **`ViewCompat.TYPE_TOUCH`** (`0`, direct finger drag) vs. **`ViewCompat.TYPE_NON_TOUCH`** (`1`, post-lift fling driven by `OverScroller`). `NestedScrollingChildHelper` tracks two **independent** parent pointers: `mNestedScrollingParentTouch` and `mNestedScrollingParentNonTouch`!
- **V3 (`NestedScrollingChild3` / `Parent3`)**: Added **`int[] consumed`** out-parameter to `dispatchNestedScroll` / `onNestedScroll`, allowing **3+ level nested hierarchies** (e.g., `RecyclerView` inside `NestedScrollView` inside `CoordinatorLayout`) to report exact partial consumption of unconsumed scroll without double-consuming overscroll/glow effects!

#### Verified Java Signatures (`androidx.core.view`)

| Phase | Child (`NestedScrollingChildHelper` / `Child3`) | Parent (`ViewParentCompat` → `Parent3`) |
| :--- | :--- | :--- |
| **Start** | `boolean startNestedScroll(@ScrollAxis int axes, @NestedScrollType int type)` | `boolean onStartNestedScroll(View child, View target, int axes, int type)` → if `true`: `void onNestedScrollAccepted(View child, View target, int axes, int type)` |
| **Pre-Scroll** | `boolean dispatchNestedPreScroll(int dx, int dy, int @Nullable [] consumed, int @Nullable [] offsetInWindow, @NestedScrollType int type)` | `void onNestedPreScroll(View target, int dx, int dy, int[] consumed, int type)` |
| **Post-Scroll (V3)** | `void dispatchNestedScroll(int dxConsumed, int dyConsumed, int dxUnconsumed, int dyUnconsumed, int @Nullable [] offsetInWindow, @NestedScrollType int type, int @Nullable [] consumed)` | `void onNestedScroll(View target, int dxConsumed, int dyConsumed, int dxUnconsumed, int dyUnconsumed, int type, int[] consumed)` |
| **Pre-Fling** | `boolean dispatchNestedPreFling(float velocityX, float velocityY)` *(uses `TYPE_TOUCH` parent)* | `boolean onNestedPreFling(View target, float velocityX, float velocityY)` |
| **Post-Fling** | `boolean dispatchNestedFling(float velocityX, float velocityY, boolean consumed)` *(uses `TYPE_TOUCH` parent)* | `boolean onNestedFling(View target, float velocityX, float velocityY, boolean consumed)` |
| **Stop** | `void stopNestedScroll(@NestedScrollType int type)` | `void onStopNestedScroll(View target, int type)` |

#### Protocol Sequence & `offsetInWindow` Tracking

```text
Child (e.g., RecyclerView)                    Ancestor Parent3 (e.g., CoordinatorLayout)
──────────────────────────                    ──────────────────────────────────────────
ACTION_DOWN
  └─► startNestedScroll(AXIS_VERTICAL, TYPE_TOUCH)
        └─ walks getParent() chain ─────────► onStartNestedScroll(child, target, axes, TYPE_TOUCH)
                                              ◄── returns true
        └─ caches mNestedScrollingParentTouch ► onNestedScrollAccepted(...)

ACTION_MOVE (delta = dx, dy)
  1. [Pre-Scroll: parent gets FIRST dibs, e.g. collapsing toolbar]
     record getLocationInWindow() → startX, startY
     dispatchNestedPreScroll(dx, dy, consumed, offsetInWindow, TYPE_TOUCH)
                                            ─► onNestedPreScroll(target, dx, dy, consumed, TYPE_TOUCH)
     compute offsetInWindow = newLoc - startLoc
     remaining = (dx - consumed[0], dy - consumed[1])

  2. [Child scrolls its own content by remaining]
     childConsumed = scrollSelf(remaining)
     unconsumed    = remaining - childConsumed

  3. [Post-Scroll: parent gets SECOND dibs on unconsumed, e.g. SwipeRefresh / outer list]
     dispatchNestedScroll(childConsumed, unconsumed, offsetInWindow, TYPE_TOUCH, consumed)
                                            ─► onNestedScroll(..., TYPE_TOUCH, consumed)
     // Parent ADDS (not overwrites!) what it consumed into consumed[0/1]
     finalUnconsumed = unconsumed - consumed  // fed to EdgeEffect stretch overscroll!

ACTION_UP (fling velocity vx, vy)
  ├─► dispatchNestedPreFling(vx, vy)        ─► onNestedPreFling(...)  [if true, parent stole fling]
  ├─► dispatchNestedFling(vx, vy, canScroll)─► onNestedFling(...)
  ├─► stopNestedScroll(TYPE_TOUCH)          ─► onStopNestedScroll(target, TYPE_TOUCH)
  └─► startNestedScroll(axes, TYPE_NON_TOUCH)
        [each VSYNC tick of OverScroller repeats steps 1–3 with TYPE_NON_TOUCH!]
      stopNestedScroll(TYPE_NON_TOUCH) when OverScroller finishes
```

> **Note from `NestedScrollingChildHelper.java`**: Notice that if `dx == 0 && dy == 0` (or all 4 deltas are `0`), no parent callback is fired, yet `offsetInWindow[0/1]` is still explicitly zeroed out to prevent stale offsets from corrupting the child's coordinate math. Also notice `dispatchNestedPreFling` and `dispatchNestedFling` always look up `getNestedScrollingParentForType(TYPE_TOUCH)`.

### 15.6.3 Stylus Handwriting, Palm Rejection & Low-Latency Rendering

Verified against:
- https://developer.android.com/develop/ui/views/touch-and-input/stylus-input/stylus-input-in-text-fields
- https://developer.android.com/develop/ui/views/touch-and-input/stylus-input/custom-text-editors
- https://developer.android.com/develop/ui/views/touch-and-input/stylus-input/advanced-stylus-features
- https://developer.android.com/develop/adaptive-apps/cookbook/stylus-palm-rejection
- [`MotionPredictor.java`](https://android.googlesource.com/platform//frameworks/base/+/6fd031f92d5cfdee9707199b9bdbdb47f692d673/core/java/android/view/MotionPredictor.java)

| Capability | Min API | Key Classes / Methods / Constants |
| :--- | :--- | :--- |
| **Stylus handwriting** | API 34 (Android 14) | Enabled by default on `EditText` & `WebView` (`HandwritingInitiator.java`). Default hit bounds include **40 dp vertical** and **10 dp horizontal** padding around the view (`setHandwritingBoundsOffsets()`). Opt out with `View.setAutoHandwritingEnabled(false)`. Initiates once stylus moves beyond **`config_viewConfigurationHandwritingSlop = 2dp`** (vs. `8dp` finger touch slop). Custom editors call `InputMethodManager.restartInput()` + `startStylusHandwriting()` and use `requestDisallowInterceptTouchEvent(true)` inside scrollers. |
| **Multi-pointer palm rejection** | API 33 (Android 13) | Single-pointer: `ACTION_CANCEL` (all APIs). Multi-pointer: **`ACTION_POINTER_UP`** with **`MotionEvent.FLAG_CANCELED`** (identify canceled pointer via `getPointerId(getActionIndex())`). Apps on API ≤ 32 receive plain `ACTION_POINTER_UP` *without* `FLAG_CANCELED` and cannot distinguish palm cancellation from intentional lift. |
| **Unbuffered input dispatch** | API 21 | `view.requestUnbufferedDispatch(motionEvent)` — disables VSYNC batching for the active gesture so raw stylus samples (often 120–240+ Hz) arrive immediately. |
| **Front-buffered rendering** | API 29+ (`androidx.graphics:graphics-core`) | `GLFrontBufferedRenderer<T>` + `Callback` (`onDrawFrontBufferedLayer` for immediate ink bypassing compositor swapchain; `onDrawMultiDoubleBufferedLayer` / `onDrawDoubleBufferedLayer` for committed permanent strokes). Methods: `renderFrontBufferedLayer()`, `commit()`, `cancel()`. |
| **Platform motion prediction** | API 34 (Android 14) | `android.view.MotionPredictor` (JNI wrapper, enabled via `config_enableMotionPrediction`, offset `config_motionPredictionOffsetNanos`): `record(MotionEvent)`, `predict(long predictionTimeNanos)` (`uptimeMillis` ns base), `isPredictionAvailable(deviceId, source)`. |
| **Jetpack motion prediction** | API 19 / ChromeOS API 28 | `androidx.input:input-motionprediction`: `MotionEventPredictor.newInstance(view)`, `record()`, `predict()`. **Always iterate historical samples** on the predicted `MotionEvent` and **discard** predicted strokes once real samples arrive. |
| **Lock-screen note-taking** | API 34 (Android 14) | `Intent.ACTION_CREATE_NOTE`. |

### 15.6.4 Wear OS Gestures & Rotary Input

Verified against:
- https://developer.android.com/training/wearables/views/exit
- [`SwipeDismissLayout.java`](https://android.googlesource.com/platform/frameworks/base/+/625ec48/core/java/com/android/internal/widget/SwipeDismissLayout.java)
- https://developer.android.com/training/wearables/compose/rotary-input

- **Swipe-to-dismiss**:
  - `androidx.wear.widget.SwipeDismissFrameLayout` (replaced by **`DismissibleFrameLayout`** in `androidx.wear:wear:1.2.0` to support both back button and swipe-to-dismiss).
  - Dismiss commit ratio: **`DISMISS_MIN_DRAG_WIDTH_RATIO = 0.33f`** (`DEFAULT_DISMISS_DRAG_WIDTH_RATIO = 0.33f` — dragging ≥ 33% of screen width commits dismissal; also uses `VelocityTracker` for fast flings).
  - **Edge-swipe threshold**: When the view or a descendant returns `true` from `canScrollHorizontally()`, swipe-to-dismiss activates **only in the leftmost 10% of the screen**.
  - **Slop angle gate** (`SwipeDismissLayout.updateSwiping()`): Once $\Delta x^2 + \Delta y^2 > \text{mSlop}^2$, sets `mSwiping = deltaX > mSlop * 2 && Math.abs(deltaY) < mSlop * 2` (requires horizontal displacement > `2×` slop and vertical < `2×` slop). Transitions host `Activity` via `convertToTranslucent()` / `convertFromTranslucent()`.
- **Rotary input (`InputDevice.SOURCE_ROTARY_ENCODER`)**:
  - Covers rotating side buttons (RSB), physical bezels, and touch bezels. Target view **must hold input focus**.
  - Emits `ACTION_SCROLL` generic motion events on **`MotionEvent.AXIS_SCROLL`**. Note the **mandatory sign negation** for scrolling content:
    ```kotlin
    val delta = -event.getAxisValue(MotionEvent.AXIS_SCROLL) *
        ViewConfiguration.get(context).getScaledVerticalScrollFactor()
    ```
  - Android 14 (API 34)+ adds native `VelocityTracker` tracking on `AXIS_SCROLL`, device/axis-aware fling bounds (`ViewConfiguration.getScaledMinimumFlingVelocity(deviceId, AXIS_SCROLL, SOURCE_ROTARY_ENCODER)`), and AndroidX **`DifferentialMotionFlingController`** (`androidx.core.view`).

### 15.6.5 Android Foldables & Curved Waterfall Edges

Verified against:
- https://developer.android.com/develop/adaptive-apps/guides/foldables/make-your-app-fold-aware
- https://developer.android.com/reference/android/view/DisplayCutout

- **Jetpack WindowManager `FoldingFeature`** (for gesture/hit-target layout around hinges):

| Property | Values / Type | Touch & Gesture Implication |
| :--- | :--- | :--- |
| `state` | `FLAT` \| `HALF_OPENED` | `HALF_OPENED` splits interactive plane into two ergonomic zones |
| `orientation` | `HORIZONTAL` (tabletop) \| `VERTICAL` (book) | Keep gesture controls on the lower half (tabletop) or reachable side (book) |
| `occlusionType` | `NONE` (flexible OLED crease) \| `FULL` (physical dual-screen hinge) | When `FULL`, swipes crossing the hinge experience a blind dead-zone gap |
| `isSeparating` | `boolean` | `true` when `HALF_OPENED` **or** spanning a dual-screen hinge |
| `bounds` | `Rect` | Bounding rectangle of hinge/crease; avoid placing small tap targets inside |

  *Note*: `FoldingFeature` deliberately does **not** expose the exact hinge angle; continuous angle sensing requires hardware `Sensor.TYPE_HINGE_ANGLE` (API 30+).
- **Curved / Waterfall Display Edges**: `DisplayCutout.getWaterfallInsets()` (API 30+) returns `Insets` describing curved wrap-around side areas prone to accidental grip/palm touches; keep critical edge-tap controls inset inside safe bounds (and combine with `UnwantedInteractionBlocker` palm rejection + `FLAG_CANCELED`).

---

## 15.7 Cross-Platform & Web Gesture Engine Implications

Mapping kernel/AOSP concepts onto W3C Pointer Events and web gesture libraries (e.g., Hammer.js):

| Kernel / AOSP Primitive | Web / Pointer Events Equivalent | Practical Engineering Hazard |
| :--- | :--- | :--- |
| `SYN_DROPPED` / `DEVICE_RESET` | `pointercancel` | Ring-buffer overrun cancels *all* active pointers simultaneously; gesture recognizers must reset state without firing `tap`/`click` or spurious `swipe` velocity |
| `InputConfig::SPY` + `pilferPointers()` | Browser edge-back swipe → `pointercancel` | SystemUI receives `ACTION_DOWN` in parallel and steals the stream mid-drag; never assume `touchstart`/`pointerdown` guarantees `pointerup` |
| `ACTION_POINTER_UP` + `FLAG_CANCELED` (API 33+) | `pointercancel` (single pointer in multi-touch) | A palm can be rejected *while* a stylus or valid finger remains active; rollback only the canceled `pointerId`, not the entire multi-touch session |
| `mPointerIdBits` (`0..31`) recycling | `PointerEvent.pointerId` reuse | Never use `pointerId` alone as a globally unique stroke key across gestures; pair with gesture-start timestamp or monotonic counter |
| `TOUCH_SLOP` (`8dp`) vs `HANDWRITING_SLOP` (`2dp`) | Threshold tuning by `pointerType` (`touch` vs `pen`) | Stylus tips have ~4× lower unintentional jitter than finger pads; apply tighter drag/tap slop for `pointerType === "pen"` |
| `FLAG_SPLIT_TOUCH` + `TouchTarget` | Multi-target simultaneous Pointer Events | Two sibling controls can own independent active pointers concurrently unless an ancestor captures/locks the pointer set |
| `NestedScrollingParent3` `consumed[2]` | CSS `overscroll-behavior` / custom delta propagation | Prevents double-scrolling and ghost overscroll glows in 3+ level nested scrollers |
| `RecyclerView.onPointerUp` handoff | Multi-finger drag anchor reset | Reset `lastX`/`lastY` whenever the primary tracked finger lifts so remaining fingers do not cause a coordinate teleport spike |

---

## 15.8 Verification Ledger & Explicit Unverified Gaps

The following specific line-level implementation details could **not** be read verbatim from upstream AOSP `HEAD` due to file size truncation (~46 KB browse limit on multi-megabyte files) or unindexed internal lines, and are therefore flagged explicitly rather than fabricated:

1. **`EventHub.cpp` `SYN_DROPPED` → `EVIOCGMTSLOTS` exact C++ lines**: Kernel & `libevdev` recovery rules are verified in full; `"Detected input event buffer overrun for device %s."` in `InputReader.cpp` and `notifyDeviceReset()` in `UnwantedInteractionBlocker.cpp` are verified verbatim; the exact current `EventHub::getMtSlotValues()` / `MultiTouchMotionAccumulator::reset()` helper body at `HEAD` was not browsed directly.
2. **`TouchInputMapper::cookPointerData()` exact private equations**: `.idc` property definitions, X/Y interpolation formula, `size /= touchingCount`, `touchMajor *= mGeometricScale`, and `sqrt(area) * 28 + 0` example are verified verbatim. Exact line-level C++ expressions for `SizeCalibration::DIAMETER` / `AREA` normalized `AXIS_SIZE` denominator and `ABS_TILT_X` / `ABS_TILT_Y` → `AXIS_TILT` / `AXIS_ORIENTATION` spherical conversion were not read verbatim.
3. **`TouchButtonAccumulator.cpp` stylus button branch**: Legacy `source.android.com` mapping (`BTN_STYLUS` → `BUTTON_SECONDARY`), API 23 introduction of `BUTTON_STYLUS_PRIMARY` / `BUTTON_STYLUS_SECONDARY`, and `AKEYCODE_STYLUS_BUTTON_*` are verified. Exact `TouchButtonAccumulator.cpp` mapping lines (including `stylusButtonMotionEventsEnabled` and `BTN_STYLUS3`) were not fetched verbatim.
4. **`VerifiedMotionEvent` complete Java getter list**: `InputManager.verifyInputEvent()`, `HmacKeyManager` (`getrandom()` + HMAC-SHA256 + `INVALID_HMAC`) are verified; `developer.android.com/reference/android/view/VerifiedMotionEvent` truncated inside its left navigation sidebar before listing method signatures.
5. **`View.java` `checkForLongClick()` `CLASSIFICATION_DEEP_PRESS` branch & `pointInView()` exact line**: `AMBIGUOUS_GESTURE_MULTIPLIER = 2f`, `CheckForTap`/`CheckForLongPress`/`UnsetPressedState`/`PerformClick` runnables, `ACTION_UP` 64 ms flash, and `TouchDelegate`'s `-(slop * 2)` ejection are verified verbatim; the exact `checkForLongClick` body for `CLASSIFICATION_DEEP_PRESS` and `pointInView` body inside 30,000-line `View.java` were not retrieved verbatim.
6. **`RecyclerView.java` interior lines of `onPointerUp(MotionEvent e)`**: Method signature `private void onPointerUp(MotionEvent e)`, `actionIndex = e.getActionIndex()`, and `if (e.getPointerId(actionIndex) == mScrollPointerId)` are verified verbatim from AOSP snippet; the `newIndex = actionIndex == 0 ? 1 : 0` and `(int)(e.getX(newIndex) + 0.5f)` body lines reflect canonical AOSP `RecyclerView` logic without verbatim `HEAD` line verification.

---

## 15.9 Authoritative References

### Linux Kernel & `libevdev`
- Linux Kernel Multi-Touch Protocol (`Documentation/input/multi-touch-protocol.rst`, v7.4 docs): https://docs.kernel.org/input/multi-touch-protocol.html
- Linux Kernel Input Event Codes (`Documentation/input/event-codes.rst`, v7.4 docs): https://docs.kernel.org/input/event-codes.html
- Linux Kernel UAPI Event Codes Header (`include/uapi/linux/input-event-codes.h`): https://github.com/torvalds/linux/blob/master/include/uapi/linux/input-event-codes.h
- Android Common Kernel UAPI Header: https://android.googlesource.com/kernel/common/+/96985edde9df/include/uapi/linux/input-event-codes.h
- `libevdev` `SYN_DROPPED` Handling (v1.13.1): https://www.freedesktop.org/software/libevdev/doc/latest/syn_dropped.html

### Android AOSP Native / `InputFlinger`
- Touch Devices Official Configuration Guide: https://source.android.com/docs/core/interaction/input/touch-devices
- Touch Devices Historical HTML Source (`platform/docs/source.android.com`): https://android.googlesource.com/platform/docs/source.android.com/+/e55b3193405187e091a4ac7730ef04360ec04504/en/devices/input/touch-devices.html
- `InputManager.cpp` (Pipeline wiring & Rust `InputFilter` bootstrap, `main`): https://android.googlesource.com/platform/frameworks/native/+/master/services/inputflinger/InputManager.cpp
- `services/inputflinger/reader/Android.bp`: https://android.googlesource.com/platform//frameworks/native/+/fee02e7d1720078fa02cee45c6f251e62368627e/services/inputflinger/reader/Android.bp
- `TouchInputMapper.cpp`: https://android.googlesource.com/platform//frameworks/native/+/b51a9cc926a8f49db6c2c65a47ec4ea7d72b510b/services/inputflinger/reader/mapper/TouchInputMapper.cpp
- `TouchpadInputMapper.cpp` (ChromeOS `libgestures` integration): https://android.googlesource.com/platform//frameworks/native/+/6929a0e5d92023f66b695adfedf46dd210e7e1db/services/inputflinger/reader/mapper/TouchpadInputMapper.cpp
- Vendored ChromeOS `libgestures` repository: https://android.googlesource.com/platform/external/libchrome-gestures/
- Vendored Chromium/Ozone ML palm rejection repository: https://android.googlesource.com/platform/external/libpalmrejection/
- `UnwantedInteractionBlocker` & `InputClassifier` lock/flush diff (`4e6109a5...`): https://android.googlesource.com/platform/frameworks/native/+/4e6109a52729dc127ab41c94bcac5ab027ef450e%5E1..4e6109a52729dc127ab41c94bcac5ab027ef450e/
- `include/input/Input.h` (`main`): https://android.googlesource.com/platform/frameworks/native/+/master/include/input/Input.h
- `libs/input/Input.cpp` (`main`): https://android.googlesource.com/platform/frameworks/native/+/master/libs/input/Input.cpp
- Touchpad gesture axes diff (`9602328c...`): https://android.googlesource.com/platform/frameworks/native/+/9602328c9ac31fc7f0d58f040617c127b26b7601%5E2..9602328c9ac31fc7f0d58f040617c127b26b7601/
- `InputDispatcher.cpp` (`main`): https://android.googlesource.com/platform/frameworks/native/+/refs/heads/main/services/inputflinger/dispatcher/InputDispatcher.cpp
- `InputDispatcher.h`: https://android.googlesource.com/platform//frameworks/native/+/f6a0133bbf7c538554f5ee8eb3ad3f58e19675c3/services/inputflinger/dispatcher/InputDispatcher.h
- `InputTarget::DispatchMode` refactor (`4b09c1f9...`): https://android.googlesource.com/platform/frameworks/native/+/4b09c1f9b58b5029b0360eadb0654b512be69a6b%5E%21/
- Multi-device multi-window streams refactor (`2899c55f...`): https://android.googlesource.com/platform/frameworks/native/+/2899c55fc54fc13089396eb41b0c919612b1c16a%5E%21/

### Android Framework Java & AndroidX
- `ViewConfiguration.java`: https://android.googlesource.com/platform/frameworks/base/+/master/core/java/android/view/ViewConfiguration.java
- `core/res/res/values/config.xml`: https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml
- `View.java` (`android-15.0.0_r5`): https://android.googlesource.com/platform/frameworks/base/+/refs/tags/android-15.0.0_r5/core/java/android/view/View.java
- `TouchDelegate.java` (`main`): https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/TouchDelegate.java?autodive=0%2F%2F
- `ViewGroup.java` (`master`): https://android.googlesource.com/platform/frameworks/base/+/master/core/java/android/view/ViewGroup.java
- `MotionPredictor.java`: https://android.googlesource.com/platform//frameworks/base/+/6fd031f92d5cfdee9707199b9bdbdb47f692d673/core/java/android/view/MotionPredictor.java
- `SwipeDismissLayout.java`: https://android.googlesource.com/platform/frameworks/base/+/625ec48/core/java/com/android/internal/widget/SwipeDismissLayout.java
- `com_android_server_input_InputManagerService.cpp`: https://android.googlesource.com/platform/frameworks/base/+/master/services/core/jni/com_android_server_input_InputManagerService.cpp
- `NestedScrollingChildHelper.java` (`androidx-main`): https://android.googlesource.com/platform/frameworks/support/+/refs/heads/androidx-main/core/core/src/main/java/androidx/core/view/NestedScrollingChildHelper.java?source=post_page---------------------------%2F%2F%2F%2F%2F%2F%2F&autodive=0%2F%2F%2F%2F%2F%2F%2F%2F%2F%2F
- `RecyclerView.java` (`androidx-master-dev`): https://android.googlesource.com/platform/frameworks/support/+/refs/heads/androidx-master-dev/recyclerview/recyclerview/src/main/java/androidx/recyclerview/widget/RecyclerView.java
- `RecyclerView.java` (`frameworks/base` internal copy): https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/java/com/android/internal/widget/RecyclerView.java

### Android Developers Official Guides & API References
- Android 15 (API 35) `WindowManager` API Diff (`transferTouchGesture`): https://developer.android.com/sdk/api_diff/35/changes/android.view.WindowManager
- Android 12 Behavior Changes (Untrusted Touches): https://developer.android.com/about/versions/12/behavior-changes-all
- `VerifiedInputEvent` / `VerifiedMotionEvent`: https://developer.android.com/reference/android/view/VerifiedInputEvent and https://developer.android.com/reference/android/view/VerifiedMotionEvent
- Stylus Input in Text Fields (Handwriting): https://developer.android.com/develop/ui/views/touch-and-input/stylus-input/stylus-input-in-text-fields
- Custom Text Editors (Handwriting Initiation): https://developer.android.com/develop/ui/views/touch-and-input/stylus-input/custom-text-editors
- Advanced Stylus Features (Low-Latency & Prediction): https://developer.android.com/develop/ui/views/touch-and-input/stylus-input/advanced-stylus-features
- Stylus Palm Rejection Cookbook (`FLAG_CANCELED`): https://developer.android.com/develop/adaptive-apps/cookbook/stylus-palm-rejection
- Wear OS Swipe-to-Dismiss (`SwipeDismissFrameLayout` / `DismissibleFrameLayout`): https://developer.android.com/training/wearables/views/exit
- Wear OS Rotary Input (`SOURCE_ROTARY_ENCODER`): https://developer.android.com/training/wearables/compose/rotary-input
- Foldables (`FoldingFeature`): https://developer.android.com/develop/adaptive-apps/guides/foldables/make-your-app-fold-aware
- `DisplayCutout` (`getWaterfallInsets`): https://developer.android.com/reference/android/view/DisplayCutout

---

**Navigation:** [← Ch. 05: Android VelocityTracker, Native Pipeline & Fling Physics](05_android_velocity_pipeline_physics.md) | [Master Index](../README.md) | [Ch. 07: Apple UIKit/SwiftUI, Windows, Flutter, RNGH & libinput →](07_apple_uikit_swiftui_windows_flutter.md)
