<!-- Part 2 · OS & Native Input Stacks | Chapter 09 | Internal Section Prefix: §17 -->
> **Part 2 · OS & Native Input Stacks · Chapter 09** *(Internal section prefix: `§17`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# 17. Desktop Touch Stacks, USB HID Digitizers, Windows Input, ChromeOS `libgestures`, Wayland, and X11

Desktop operating systems bridge the gap between capacitive/inductive digitizer silicon and application gesture recognizers through four layered contracts:

1. **Wire-level firmware reporting**: USB HID Usage Tables **Digitizers Page (`0x0D`)** (carried over USB, I2C, SPI, Bluetooth, or BLE), defining contact coordinates, bounding geometry, pen tilt/twist, `Scan Time` (`100 µs` ticks), multi-contact framing (Parallel vs. Hybrid vs. Serial), and firmware palm rejection (`Touch Valid` / `Confidence`, usage `0x47`).
2. **Windows Input Stack**: Exclusive kernel opening of Touchscreen (`0x000D/0x0004`) and Precision Touchpad (`0x000D/0x0005`) top-level collections through `hidclass.sys` / `hidparse.sys` into `win32k`, surfaced to applications via unified `WM_POINTER*` messages, coalesced frame history APIs, off-thread `DirectManipulation` (used by Chromium and Firefox for smooth touchpad/touch pan, pinch, and inertia), legacy `WM_TOUCH`/`WM_GESTURE` and mouse promotion (`MI_WP_SIGNATURE`), and WinRT/WinUI `GestureRecognizer`.
3. **ChromeOS `libgestures` (`chromiumos/platform/gestures`)**: A bidirectional C++ filter-chain interpreter that converts raw multi-touch touchpad `HardwareState` frames into high-level `Gesture` events — powering both **ChromeOS** and **Android 14+** external/integrated touchpads via `InputFlinger`'s `TouchpadInputMapper`.
4. **Linux/Unix Display Protocols**: **Wayland** core `wl_touch`, `pointer-gestures-unstable-v1` (`zwp_pointer_gestures_v1`), and stable `tablet-v2` (`zwp_tablet_tool_v2`), contrasted with **X11 XInput 2.2+** multi-touch (`XI_Touch*`, `XI_TouchOwnership`, synchronous passive grabs, and direct-touch pointer emulation) and **XI 2.4** touchpad gestures.

> **Verification baseline**: Every hexadecimal Usage ID, Win32 flag/message constant, WHCP/HLK threshold, `libgestures` C++ property default, Wayland XML signature, and XInput2 constant in this section is verified directly against primary specifications and upstream source trees cited inline and in [§17.6](#176-verified-primary-references). Where official documentation contains known contradictions or omits a numeric system default, the discrepancy is flagged explicitly.

```mermaid
flowchart LR
    HW["Digitizer Firmware<br/>HID Page 0x0D<br/>(USB / I2C / SPI / BT / BLE)"]

    subgraph WIN["Windows Stack"]
        W_HID["Transport Minidriver<br/>hidclass.sys + hidparse.sys"]
        W_K["win32k Exclusive TLCs<br/>0x0D/0x04 & 0x0D/0x05"]
        W_API["WM_POINTER* + History APIs<br/>DirectManipulation COM<br/>WinRT GestureRecognizer<br/>Legacy WM_TOUCH / WM_GESTURE"]
        W_HID --> W_K --> W_API
    end

    subgraph CROS["ChromeOS & Android 14+ Touchpad"]
        L_HID1["Linux hid-multitouch<br/>evdev ABS_MT_*"]
        L_GEST["libgestures Filter Stack<br/>16 stages (v2) / 21 stages (v1)<br/>ImmediateInterpreter"]
        L_OUT["Ozone/ChromeOS Events<br/>or Android TouchpadInputMapper<br/>AMOTION_EVENT_AXIS_GESTURE_*"]
        L_HID1 --> L_GEST --> L_OUT
    end

    subgraph WAY["Wayland Desktop Stack"]
        L_HID2["Linux hid-multitouch<br/>evdev -> libinput"]
        W_COMP["Wayland Compositor"]
        W_PROTO["wl_touch (core v11)<br/>zwp_pointer_gestures_v1 (v3)<br/>zwp_tablet_tool_v2 (v2)"]
        L_HID2 --> W_COMP --> W_PROTO
    end

    subgraph X11["X11 / X.Org Stack"]
        L_HID3["evdev -> xf86-input-libinput"]
        X_SRV["X Server DIX<br/>Touch Listener & Grab Tree"]
        X_PROTO["XI 2.2 XI_Touch* / Ownership<br/>XI 2.4 XI_Gesture*<br/>Emulated Core/XI Pointer"]
        L_HID3 --> X_SRV --> X_PROTO
    end

    HW --> W_HID
    HW --> L_HID1
    HW --> L_HID2
    HW --> L_HID3
```

---

## 17.1 USB HID Usage Tables — Digitizers Page (`0x0D`)

Defined in the USB-IF *HID Usage Tables for Universal Serial Bus (HUT)* — currently **HUT 1.7** (January 2026; [hut1_7.pdf](https://www.usb.org/sites/default/files/hut1_7.pdf), [document page](https://usb.org/document-library/hid-usage-tables-17)) and **HUT 1.6** ([hut1_6.pdf](https://www.usb.org/sites/default/files/hut1_6.pdf)), §16 *Digitizers Page (`0x0D`)* — Usage Page `0x0D` standardizes pens, touchscreens, precision touchpads, whiteboards, capacitive heat maps, and digitizer configuration interfaces.

### 17.1.1 Complete Digitizers Page (`0x0D`) Usage ID Reference

Usage types follow USB-IF HUT conventions: **CA** (Application Collection), **CL** (Logical Collection), **DV** (Dynamic Value), **SV** (Static Value), **MC** (Momentary Control), **DF** (Dynamic Flag), **SF** (Static Flag), **OSC** (One-Shot Control). Linux kernel macros are cross-verified directly from [`include/linux/hid.h`](https://github.com/torvalds/linux/blob/master/include/linux/hid.h) (`HID_UP_DIGITIZER = 0x000d0000`).

| Hex ID | USB HUT Name | Type | HUT § | Linux `include/linux/hid.h` | Semantics & OS Requirements |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `0x01` | Digitizer | CA | §16.1 | `HID_DG_DIGITIZER` | Generic digitizer TLC; used by Windows for external/opaque pen tablets. |
| `0x02` | Pen | CA | §16.1 | `HID_DG_PEN` | Integrated pen (display-mounted stylus) TLC on Windows. |
| `0x03` | Light Pen | CA | §16.1 | `HID_DG_LIGHTPEN` | Optical CRT/screen pen TLC. |
| `0x04` | Touch Screen | CA | §16.1 | `HID_DG_TOUCHSCREEN` | Direct-input touchscreen TLC. Opened **exclusively** by Windows for system use. |
| `0x05` | Touch Pad | CA | §16.1 | `HID_DG_TOUCHPAD` | Indirect-input touchpad TLC (Windows Precision Touchpad when meeting PTP descriptor rules). Opened **exclusively** by Windows. |
| `0x06` | White Board | CA | §16.1 | `HID_DG_WHITEBOARD` | Large-format interactive whiteboard TLC. |
| `0x0C` | Multiple Point Digitizer | CA | §16.1 | — | Multi-point generic digitizer collection. |
| `0x0E` | Device Configuration | CA | §16.7 | `HID_DG_DEVICECONFIG` | Feature-report TLC for switching Input Mode (`0x52`) and Selective Reporting (`0x57`/`0x58`). |
| `0x0F` | Capacitive Heat Map Digitizer | CA | §16.9 | — | Raw 2D capacitive frame reporting TLC (used for host-side touch/ML processing). |
| `0x20` | Stylus | CA/CL | §16.2 | `HID_DG_STYLUS` | Logical collection wrapping per-stylus transducer usages (or CA for stylus subsystem). |
| `0x21` | Puck | CL | §16.2 | `HID_DG_PUCK` | Digitizer tablet puck / cursor transducer. |
| `0x22` | Finger | CL | §16.2 | `HID_DG_FINGER` | Logical collection wrapping one touch contact's X, Y, `Tip Switch`, `Confidence`, `Contact ID`, `Width`, `Height`, `Tip Pressure`. |
| `0x23` | Device Settings | CL | §16.7 | `HID_DG_DEVICESETTINGS` | Logical collection nested inside `Device Configuration` (`0x0E`). |
| `0x30` | Tip Pressure | DV | §16.3.1 | `HID_DG_TIPPRESSURE` | Force exerted by stylus tip or finger normal to surface. Windows normalizes pen & touch pressure to `0..1024`. |
| `0x31` | Barrel Pressure | DV | §16.3.1 | `HID_DG_BARRELPRESSURE` | Force applied to side barrel sensor/squeeze zone on a stylus. |
| `0x32` | In Range | MC | §16.3.1 | `HID_DG_INRANGE` | `1` when transducer is within sensing/hover volume; `0` when exiting range. Maps to `POINTER_FLAG_INRANGE`. |
| `0x33` | Touch | MC | §16.3.1 | `HID_DG_TOUCH` | Indicates finger/transducer touching a non-tip sensing zone (distinct from `Tip Switch` `0x42`). |
| `0x34` | Untouch | OSC | §16.3.1 | `HID_DG_UNTOUCH` | One-shot liftoff event. |
| `0x35` | Tap | OSC | §16.3.1 | `HID_DG_TAP` | One-shot firmware tap pulse. |
| `0x36` | Quality | DV | §16.3.1 | — | Transducer signal quality metric. |
| `0x37` | Data Valid | MC | §16.3.1 | — | Transducer report validity flag. |
| `0x38` | Transducer Index | DV | §16.3.1 | `HID_DG_TRANSDUCER_INDEX` | Identifier distinguishing multiple transducers in one collection. |
| `0x3B` | Battery Strength | DV | §16.3.1 | `HID_DG_BATTERYSTRENGTH` | Active stylus battery level. |
| `0x3C` | Invert | MC | §16.3.1 | `HID_DG_INVERT` | `1` when stylus is inverted (eraser end toward surface). Maps to `PEN_FLAG_INVERTED` (`0x2`). |
| `0x3D` | X Tilt | DV | §16.3.2 | `HID_DG_TILT_X` | Plane angle between Y-Z plane and plane containing transducer + Y axis (Windows: `-90°..+90°`, `+` right). |
| `0x3E` | Y Tilt | DV | §16.3.2 | `HID_DG_TILT_Y` | Plane angle between X-Z plane and plane containing transducer + X axis (Windows: `-90°..+90°`, `+` toward user). |
| `0x3F` | Azimuth | DV | §16.3.3 | `HID_DG_AZIMUTH` | Counter-clockwise rotation of transducer projection about the Z-axis (polar alternative to X/Y Tilt). |
| `0x40` | Altitude | DV | §16.3.3 | — | Angle of transducer relative to the X-Y digitizer plane (polar complement to `Azimuth`). |
| `0x41` | Twist | DV | §16.3.3 | `HID_DG_TWIST` | Clockwise rotation of transducer around its own major/longitudinal axis (`POINTER_PEN_INFO.rotation`, `0..359`). |
| `0x42` | Tip Switch | MC | §16.4 | `HID_DG_TIPSWITCH` | Primary contact bit: `1` = finger/pen touching surface, `0` = lifted/hovering. Mandatory per contact. |
| `0x43` | Secondary Tip Switch | MC | §16.4 | `HID_DG_TIPSWITCH2` | Secondary switch on transducer tip. |
| `0x44` | Barrel Switch | MC | §16.4 | `HID_DG_BARRELSWITCH` | Primary side button on stylus barrel. Maps to `PEN_FLAG_BARREL` (`0x1`). |
| `0x45` | Eraser | MC | §16.4 | `HID_DG_ERASER` | `1` when inverted eraser tip contacts surface. Maps to `PEN_FLAG_ERASER` (`0x4`). |
| `0x46` | Tablet Pick | MC | §16.4 | `HID_DG_TABLETPICK` | Tablet puck/stylus pick action switch. |
| `0x47` | **Touch Valid** (*Confidence*) | MC | §16.5 | `HID_DG_CONFIDENCE` | **Firmware palm rejection bit** (`1` = intentional/valid finger, `0` = accidental/palm). See [§17.1.3](#1713-usage-0x47-touch-valid--confidence-firmware-palm-rejection). |
| `0x48` | Width | DV | §16.5 | `HID_DG_WIDTH` | Contact bounding-box width (X-axis). Must be non-zero while down and **`0` on lift (UP) report**. |
| `0x49` | Height | DV | §16.5 | `HID_DG_HEIGHT` | Contact bounding-box height (Y-axis). Must be non-zero while down and **`0` on lift (UP) report**. |
| `0x51` | Contact Identifier | DV | §16.6 | `HID_DG_CONTACTID` | Stable per-contact ID across the lifetime from `Tip Switch 0→1` through `1→0`. Mandatory for multi-touch. |
| `0x52` | Device Mode (*Input Mode*) | DV | §16.7 | `HID_DG_INPUTMODE` | Feature report switching PTP mode: `0` = Mouse TLC, `3` = Windows Precision Touchpad TLC. **Volatile** across power cycle / USB reset / I2C or SPI Host-Initiated Reset (HIR). |
| `0x53` | Device Identifier | DV/SV | §16.7 | `HID_DG_DEVICEINDEX` | Selects which logical digitizer instance a `Device Mode` feature report configures. |
| `0x54` | Contact Count | DV | §16.6 | `HID_DG_CONTACTCOUNT` | Total contacts reported in the current frame (including lifting contacts). Must be `0` on continuation packets in Hybrid mode. |
| `0x55` | Contact Count Maximum | SV | §16.6 | `HID_DG_CONTACTMAX` | Feature report in TLC declaring maximum concurrent contacts. Omitting makes Windows treat device as single-touch; exceeding discards the **entire frame**. |
| `0x56` | **Scan Time** | DV | §16.5 | `HID_DG_SCANTIME` | Relative frame capture timestamp in **`100 µs` ticks** (2-byte rolling counter on Win10/11). See [§17.1.6](#1716-scan-time-0x56-100-µs-hardware-timestamps). |
| `0x57` | Surface Switch | DF | §16.5 | `HID_DG_SURFACESWITCH` | Feature flag enabling/disabling touch-contact reporting in Selective Reporting. Default `1` on cold boot. |
| `0x58` | Button Switch | DF | §16.5 | `HID_DG_BUTTONSWITCH` | Feature flag enabling/disabling physical button reporting in Selective Reporting. Default `1` on cold boot. |
| `0x59` | Pad Type (*Button Type*) | SF | §16.5 | `HID_DG_BUTTONTYPE` | Feature report classifying PTP mechanics: `0` = Depressible (Click-pad), `1` = Non-Depressible (Pressure-pad), `2` = Non-Clickable (Discrete-pad). |
| `0x5A` | Secondary Barrel Switch | MC | §16.4 | `HID_DG_BARRELSWITCH2` | Second side button on a stylus barrel. |
| `0x5B` | Transducer Serial Number | SV | §16.3.1 | `HID_DG_TOOLSERIALNUMBER` | Unique 32-bit/64-bit active stylus identifier. |
| `0x60` | Latency Mode | DF | §16.5 | `HID_DG_LATENCYMODE` | Feature flag allowing host to lower report frequency for power saving: `0` = Normal, `1` = High latency. |

*Sources: USB-IF [HUT 1.7](https://www.usb.org/sites/default/files/hut1_7.pdf), [Linux `include/linux/hid.h`](https://github.com/torvalds/linux/blob/master/include/linux/hid.h), cross-checked table at [usbzh.com](https://www.usbzh.com/article/detail-983.html), Microsoft [Supporting Usages in Digitizer Report Descriptors](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/supporting-usages-in-digitizer-report-descriptors), [Touchscreen Required HID TLCs](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchscreen-required-hid-top-level-collections), [Windows Precision Touchpad Collection](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchpad-windows-precision-touchpad-collection), [Touchpad Configuration Collection](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchpad-configuration-collection).*

### 17.1.2 Companion Non-`0x0D` Usages in Digitizer Descriptors

| Usage Page | Usage ID | Name | Role |
| :---: | :---: | :--- | :--- |
| `0x01` (Generic Desktop) | `0x30`, `0x31` | `X`, `Y` | Logical coordinates scaled via `Physical Minimum`/`Maximum` + `Unit` / `Unit Exponent` (cm or inches) so OS derives exact DPI and mm geometry. |
| `0x09` (Button) | `0x01` | `Button 1` | Integrated click-pad / pressure-pad depression switch. |
| `0x09` (Button) | `0x02`, `0x03` | `Button 2`, `Button 3` | Discrete external primary and secondary buttons (for discrete pads). |
| `0x20` (Sensors) | `0x494` | `Mechanical Force` | Total force measured on a haptic/pressure pad; Windows requires it to equal the **sum of individual contact pressures regardless of `Confidence` bit**. |
| `0xFF00` (or `0xFF`, Vendor) | `0xC5` | `THQA` / `PTPHQA` Blob | 256-byte feature report containing the vendor's Microsoft hardware quality certification cryptographic blob. |

### 17.1.3 Usage `0x47`: `Touch Valid` / `Confidence` (Firmware Palm Rejection)

In **USB HUT 1.6/1.7**, usage `0x47` is officially named **`Touch Valid`**, defined as: *"Indicates the device's confidence that the touch contact was an intended, valid contact. The device should report 0 if the contact is not a [valid contact]."* Microsoft Windows guidelines call the exact same usage **`Confidence`**, and Linux defines `HID_DG_CONFIDENCE` (`0x000d0047`).

* **True polarity**:
  * `1` = Confident / intentional finger contact → forwarded to apps with `POINTER_FLAG_CONFIDENCE` (`0x00004000`) set.
  * `0` = Non-confident / accidental contact (palm, wrist, cheek) → suppressed/canceled by OS. On Precision Touchpads, firmware **must clear `Confidence` to `0` when contact `Width` or `Height` exceeds 25 mm** (within **50 ms** per HLK certification; see [§17.2.7](#1727-whcp--hlk-hardware-compatibility-requirements)).
* **Known Microsoft Docs Erratum**: The summary tables in Microsoft's Learn pages for both [Touchscreen Required HID TLCs](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchscreen-required-hid-top-level-collections) and [Windows Precision Touchpad Collection](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchpad-windows-precision-touchpad-collection) invert the polarity in their one-line table descriptions (*"Set when a contact is too large to be a finger"*), contradicting the normative prose on those exact same pages, [Supporting Usages in Digitizer Report Descriptors](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/supporting-usages-in-digitizer-report-descriptors), and USB HUT 1.7. **Always encode `1` = valid finger, `0` = palm.**
* **Windows 11 24H2 Confidence Re-entry**: Historically, once a contact cleared `Confidence` (`1 → 0`), firmware could keep it cleared until lift. Starting with **Windows 11 24H2**, a Precision Touchpad contact may transition freely between confident (`1`) and non-confident (`0`) during a single physical contact lifetime. Windows treats each contiguous `Confidence = 1` segment as an independent logical contact lifetime, **while preserving the original first-report timestamp** so a delayed transition from `0 → 1` followed by lift cannot spuriously trigger a tap.

### 17.1.4 Selective Reporting, Dual Touch Points (`T`/`C`), and Pen Hover `NullState`

1. **Selective Reporting Matrix (`0x0E` Configuration TLC)** — controlled by host writing `Surface Switch` (`0x57`) and `Button Switch` (`0x58`); both default to `1` on cold boot ([Touchpad Configuration Collection](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchpad-configuration-collection)):

   | `Surface Switch` (`0x57`) | `Button Switch` (`0x58`) | Device Behavior |
   | :---: | :---: | :--- |
   | `0` | `0` | Suppress both contact reports and button reports (touchpad disabled). |
   | `0` | `1` | Report physical button presses only (surface suppressed, e.g., typing lock). |
   | `1` | `0` | Report touch surface contacts only (physical buttons suppressed). |
   | `1` | `1` | Report both surface contacts and physical buttons (**default at cold boot**). |

2. **Dual X/Y Coordinates (`T` vs. `C`)**: A touchscreen `Finger` collection may declare `REPORT_COUNT (2)` for `X` and `Y` (only permitted if `Width` and `Height` are also reported). The first pair encodes **T** (intended ergonomic touch target compensated for finger angle/parallax) and the second encodes **C** (geometric center of the capacitive contact bounding box).
3. **Pen High-Hover `NullState` Palm Suppression**: Active pens whose hovering height is sufficient to infer an imminent writing palm — before accurate X/Y lock is established — declare the HID Input item `NullState` flag (`0x81, 0x42` instead of `0x81, 0x02`) on `X`/`Y`, allowing the firmware to emit `In Range = 1` with out-of-range NULL coordinates so the host engages palm rejection early without jumping the cursor.
4. **Exclusive System TLCs**: Per Microsoft's [Top-Level Collections Opened by Windows for System Use](https://learn.microsoft.com/en-us/windows-hardware/drivers/hid/top-level-collections-opened-by-windows-for-system-use), both Touchscreen (`0x000D/0x0004`) and Precision Touchpad (`0x000D/0x0005`) are opened **exclusively** by the OS. User-mode applications cannot call `CreateFile`/`ReadFile` directly on those TLCs to read raw Input reports (though Raw Input `WM_INPUT` may inspect permitted devices, and Feature reports have restricted access).

### 17.1.5 Multi-Contact Packet Reporting Modes: Parallel vs. Hybrid vs. Serial

Per Microsoft's [Selecting Packet Reporting Modes in Multitouch Devices](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/selecting-packet-reporting-modes-in-multitouch-devices), [Touchscreen Packet Reporting Modes](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchscreen-packet-reporting-modes), and legacy Windows 7 [Multitouch Driver Modes](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/selecting-packet-reporting-modes-in-multitouch-drivers):

| Mode | Contacts per HID Input Report | `Contact Count` (`0x54`) Encoding | `Scan Time` (`0x56`) | Certification Status |
| :--- | :--- | :--- | :--- | :--- |
| **Parallel Mode** | All concurrent contacts up to `Contact Count Maximum` (`0x55`) packed as identical embedded `Finger` (`0x22`) logical collections in **1 report**. | Carries total active contacts `N` in frame (or marks unused slots with HID `NULL` values — **never mix both strategies**). | Single timestamp for entire frame. | Supported & preferred for `≤ 5–10` contacts when packet fits transport MTU (e.g., 64 B USB FS interrupt pipe). |
| **Hybrid Mode** *(incl. Single-Finger Hybrid)* | Fewer `Finger` slots `K` per report than `Contact Count Maximum` `M` (e.g., `M = 48` sent as `4 × 12`, or `M = 4` sent as `2 × 2`, or `K = 1` single-finger hybrid). | **First packet** of frame carries total `Contact Count = N`; **every subsequent packet** of the same frame carries **`Contact Count = 0`**. | **Identical `Scan Time`** across all packets belonging to the same frame! | Supported & required when `M` contacts exceed one interrupt transfer; minimizes wasted bandwidth on 1–2 finger touches. |
| **Serial Mode** | 1 contact per packet inside a single physical collection without Hybrid framing. | No split-frame `N / 0` batching contract. | Legacy Win7. | **Deprecated — fails Windows HLK certification starting with Windows 8.** |

```text
Example: Hybrid Mode (K = 2 slots per packet, M = 5 max) reporting 3 active contacts in Frame #10,
then Contact #2 lifting in Frame #11:

Frame #10 (3 contacts: IDs 1, 2, 3 down):
  Packet 10a: [ScanTime=0x1000] [ContactCount=3] | Slot0(ID=1, Tip=1, Conf=1, X, Y) | Slot1(ID=2, Tip=1, Conf=1, X, Y)
  Packet 10b: [ScanTime=0x1000] [ContactCount=0] | Slot0(ID=3, Tip=1, Conf=1, X, Y) | Slot1(unused/0)

Frame #11 (ID 2 lifts; MUST still be counted in ContactCount=3 with last down X,Y and Width=Height=0):
  Packet 11a: [ScanTime=0x1050] [ContactCount=3] | Slot0(ID=1, Tip=1, Conf=1, X, Y) | Slot1(ID=2, Tip=0, Conf=1, X_prev, Y_prev, W=0, H=0)
  Packet 11b: [ScanTime=0x1050] [ContactCount=0] | Slot0(ID=3, Tip=1, Conf=1, X, Y) | Slot1(unused/0)

Frame #12 (2 contacts remaining: IDs 1, 3):
  Packet 12a: [ScanTime=0x10A0] [ContactCount=2] | Slot0(ID=1, Tip=1, Conf=1, X, Y) | Slot1(ID=3, Tip=1, Conf=1, X, Y)
```

**Critical lift-frame & overflow invariants**:
* On a contact lift (`Tip Switch: 1 → 0`), `X`/`Y` should repeat the **last position reported while `Tip Switch = 1`** (avoiding capacitive centroid drift during finger release), `Width`/`Height` must drop to `0`, and the lifted contact **is still counted in `Contact Count`** for that frame before disappearing (not reported, `NR`) on the next frame.
* If a frame reports `Contact Count > Contact Count Maximum` (`0x55`), Windows **discards the entire frame**.

### 17.1.6 `Scan Time` (`0x56`): `100 µs` Hardware Timestamps

`Scan Time` is the single most important field for jitter-free velocity estimation, flick/fling physics, and motion prediction because USB polling jitter, I2C bus contention, DPC queuing, and Windows thread scheduling skew host arrival timestamps (`GetMessageTime` / `dwTime`).

* **Unit**: Strictly **`100 µs` (`0.0001 s`) per tick** on Windows (`UNIT (SI Lin:Time)` = `0x66, 0x01, 0x10`, `UNIT_EXPONENT (-4)` = `0x55, 0x0C`). Unlike `X`/`Y`, Microsoft allows **no unit flexibility** for `Scan Time`.
* **Width & rollover**: Windows 10/11 specs mandate a **2-byte (16-bit) unsigned rolling counter** (`0..65535`), wrapping every $65{,}536 \times 100\,\mu\text{s} = 6.5536\text{ s}$.
  * *Legacy doc erratum*: The archived Windows 8 page [Supporting Usages in Multitouch Digitizer Drivers](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/supporting-usages-in-multitouch-digitizer-drivers-win8) erroneously mentions 1 byte in one passage; Windows 10/11 Touchscreen and Precision Touchpad TLC specs mandate 2 bytes (16-bit `REPORT_SIZE (16)`).
* **Frame identity**: In Hybrid mode, every sub-packet of a logical sensor scan **must** carry the exact same `Scan Time`. If the digitizer drops into idle between touches, `Scan Time` is allowed to pause or reset arbitrarily once zero contacts remain, because the spec treats `Scan Time` as a *relative* delta counter between consecutive active frames.
* **OS integration**: Windows `win32k` maps consecutive `Scan Time` deltas onto the monotonic high-resolution `QueryPerformanceCounter` clock exposed in `POINTER_INFO.PerformanceCount`.

---

## 17.2 Windows Input Stack (`WM_POINTER`, Precision Touchpad, `DirectManipulation`, WinRT)

### 17.2.1 Kernel-to-User Transport Pipeline

Per Microsoft's [HID Transport Overview](https://learn.microsoft.com/en-us/windows-hardware/drivers/hid/hid-transports) (June 2024), Windows ships inbox HID transport minidrivers for **USB HID 1.11+** (Win2000+), **Bluetooth HID 1.1+** (Vista+), **Bluetooth LE GATT HID** (Win8+), **HID over I2C** (Win8+), **GPIO buttons** (Win10+), and **HID over SPI** (Win11+). Every minidriver feeds `hidclass.sys` paired with the stateless descriptor/report parser `hidparse.sys` ([`HidP_GetCollectionDescription`](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/hidpddi/nf-hidpddi-hidp_getcollectiondescription)):

| `hidclass.sys` / `hidparse.sys` Architectural Limit | Exact Value |
| :--- | :--- |
| Max Report Descriptor Length | **65,535 bytes** |
| Max Top-Level Collections (TLCs) per Descriptor | **21,845** (min 3 bytes/TLC: 2 B begin + 1 B end) |
| Max Input / Output / Feature Report Length | **8 KB − 1 bit** (reports ≥ 8 KB fail transfer) |

`win32k` opens `0x000D/0x0004` (Touchscreen) and `0x000D/0x0005` (Precision Touchpad) TLCs exclusively, applies firmware calibration, palm rejection (for touch, pen proximity, and PTP Curtain/AAP zones), hit-testing, and motion prediction (for `PT_TOUCH`), then routes unified pointer frames into either:
* An application's HWND message queue (`WM_POINTER*`, or down-leveled to `WM_TOUCH`, `WM_GESTURE`, or promoted `WM_MOUSEMOVE`/`WM_LBUTTON*` via `DefWindowProc`), or
* **DirectManipulation** (`DM_POINTERHITTEST` → `IDirectManipulationViewport::SetContact`) for off-thread hardware-composited panning, zooming, and inertia.

### 17.2.2 Unified `WM_POINTER*` Message Catalog & `WPARAM` Macros

Message IDs verified against Win32 `winuser.h` ([Microsoft Pointer Input Messages](https://learn.microsoft.com/en-us/windows/win32/inputmsg/messages); header constants cross-checked via [`LiberNT/winuser.h`](https://github.com/LiberNT/LiberNT/blob/master/sdk/include/psdk/winuser.h)):

| Message | Hex ID | Scope / Trigger |
| :--- | :---: | :--- |
| `WM_POINTERDEVICECHANGE` | `0x0238` | Pointer device attached, detached, or configuration changed (opt-in via `RegisterPointerDeviceNotifications`). |
| `WM_POINTERDEVICEINRANGE` | `0x0239` | Pointer device entered detection range. |
| `WM_POINTERDEVICEOUTOFRANGE` | `0x023A` | Pointer device left detection range. |
| `WM_NCPOINTERUPDATE` | `0x0241` | Non-client area pointer update (hover or contact move). |
| `WM_NCPOINTERDOWN` | `0x0242` | Non-client area contact down. |
| `WM_NCPOINTERUP` | `0x0243` | Non-client area contact lift. |
| `WM_POINTERUPDATE` | `0x0245` | Client area pointer move, hover, pressure/tilt update, or button change. |
| `WM_POINTERDOWN` | `0x0246` | Client area contact made (`INCONTACT` transition `0 → 1`). |
| `WM_POINTERUP` | `0x0247` | Client area contact broken (`INCONTACT` transition `1 → 0`). |
| `WM_POINTERENTER` | `0x0249` | Pointer entered window bounds (new contact or hover entry). |
| `WM_POINTERLEAVE` | `0x024A` | Pointer departed window or lifted without hover. |
| `WM_POINTERACTIVATE` | `0x024B` | Sent to inactive window when a pointer makes contact (analog of `WM_MOUSEACTIVATE`). |
| `WM_POINTERCAPTURECHANGED` | `0x024C` | Window lost pointer capture (e.g., handed off to `DirectManipulation` via `SetContact`, palm cancel, or system gesture). |
| `WM_TOUCHHITTESTING` | `0x024D` | Sent to allow apps to adjust touch contact polygon hit-test targeting (`TOUCH_HIT_TESTING_PROXIMITY_CLOSEST = 0x0`, `FARTHEST = 0xFFF`). |
| `WM_POINTERWHEEL` | `0x024E` | Vertical wheel delta associated with pointer (requires `EnableMouseInPointer` for mouse wheel). |
| `WM_POINTERHWHEEL` | `0x024F` | Horizontal wheel delta associated with pointer. |
| `DM_POINTERHITTEST` | `0x0250` | Sent by Windows on touch/PTP contact so window can delegate contact to `IDirectManipulationViewport::SetContact`. |
| `WM_POINTERROUTEDTO` | `0x0251` | Cross-process pointer input chaining: contact routed to this process. |
| `WM_POINTERROUTEDAWAY` | `0x0252` | Cross-process pointer input chaining: contact routed away to another process. |
| `WM_POINTERROUTEDRELEASED` | `0x0253` | Cross-process chained contact terminated. |

Fast `WPARAM` inspection macros (avoiding a `GetPointerInfo` syscall on simple checks):
* `GET_POINTERID_WPARAM(wParam)` → `LOWORD(wParam)` (16-bit transient pointer ID, recycled after pointer leave/up).
* `IS_POINTER_NEW_WPARAM`, `IS_POINTER_INRANGE_WPARAM`, `IS_POINTER_INCONTACT_WPARAM`, `IS_POINTER_FIRSTBUTTON_WPARAM` .. `IS_POINTER_FIFTHBUTTON_WPARAM`, `IS_POINTER_PRIMARY_WPARAM`, `IS_POINTER_CANCELED_WPARAM` (all inspect `HIWORD(wParam)`).
* `LPARAM` holds predicted screen coordinates (`GET_X_LPARAM(lParam)`, `GET_Y_LPARAM(lParam)`).

### 17.2.3 Core Win32 Structs, Enums, Flags & Masks

#### `POINTER_INPUT_TYPE` ([docs](https://learn.microsoft.com/en-us/windows/win32/api/winuser/ne-winuser-tagpointer_input_type))
`PT_POINTER = 1`, `PT_TOUCH = 2`, `PT_PEN = 3`, `PT_MOUSE = 4`, `PT_TOUCHPAD = 5` *(added in Windows 8.1)*.

#### `POINTER_FLAGS` ([docs](https://learn.microsoft.com/en-us/windows/win32/inputmsg/pointer-flags-contants))

| Constant | Hex Value | Meaning |
| :--- | :---: | :--- |
| `POINTER_FLAG_NONE` | `0x00000000` | Default empty flags. |
| `POINTER_FLAG_NEW` | `0x00000001` | Arrival of a new pointer. |
| `POINTER_FLAG_INRANGE` | `0x00000002` | Pointer is within detection range (hovering or in contact). |
| `POINTER_FLAG_INCONTACT` | `0x00000004` | Pointer is in physical contact with digitizer (or mouse button pressed). |
| `POINTER_FLAG_FIRSTBUTTON` | `0x00000010` | Primary action (left mouse / touch contact / pen tip). |
| `POINTER_FLAG_SECONDBUTTON` | `0x00000020` | Secondary action (right mouse / pen barrel switch). |
| `POINTER_FLAG_THIRDBUTTON` | `0x00000040` | Third mouse button. |
| `POINTER_FLAG_FOURTHBUTTON` | `0x00000080` | Fourth mouse button (XBUTTON1). |
| `POINTER_FLAG_FIFTHBUTTON` | `0x00000100` | Fifth mouse button (XBUTTON2). |
| `POINTER_FLAG_PRIMARY` | `0x00002000` | Designated primary pointer (eligible for mouse promotion). |
| `POINTER_FLAG_CONFIDENCE` | `0x00004000` | Intentional contact (**maps from HID `0x47`**; cleared when palm/accidental). *Note: MS Learn page prints a typo with an extra leading zero (`0x000004000`), numerically identical to `0x00004000`.* |
| `POINTER_FLAG_CANCELED` | `0x00008000` | Pointer departed abnormally (palm rejection, hardware error, system override). *Note: spelled with **single `L`** in final Windows 8+ SDK (was `CANCELLED` in 2011 developer preview).* |
| `POINTER_FLAG_DOWN` | `0x00010000` | Transitioned to down state. |
| `POINTER_FLAG_UPDATE` | `0x00020000` | Simple update (no down/up transition). |
| `POINTER_FLAG_UP` | `0x00040000` | Transitioned to up state. |
| `POINTER_FLAG_WHEEL` | `0x00080000` | Vertical wheel delta present in `InputData`. |
| `POINTER_FLAG_HWHEEL` | `0x00100000` | Horizontal wheel delta present in `InputData`. |
| `POINTER_FLAG_CAPTURECHANGED` | `0x00200000` | Lost capture (`WM_POINTERCAPTURECHANGED`). |
| `POINTER_FLAG_HASTRANSFORM` | `0x00400000` | Pointer has an associated coordinate transform. |

#### `POINTER_INFO`, `POINTER_TOUCH_INFO`, and `POINTER_PEN_INFO`

Verified from [`POINTER_INFO`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/ns-winuser-pointer_info), [`POINTER_TOUCH_INFO`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/ns-winuser-pointer_touch_info), [`POINTER_PEN_INFO`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/ns-winuser-pointer_pen_info), [`TOUCH_MASK`](https://learn.microsoft.com/en-us/windows/win32/inputmsg/touch-mask-constants), [`PEN_FLAGS`](https://learn.microsoft.com/en-us/windows/win32/inputmsg/pen-flags-constants), and [`PEN_MASK`](https://learn.microsoft.com/en-us/windows/win32/inputmsg/pen-mask-constants):

```c
typedef struct tagPOINTER_INFO {
  POINTER_INPUT_TYPE         pointerType;          // PT_TOUCH(2), PT_PEN(3), PT_MOUSE(4), PT_TOUCHPAD(5)
  UINT32                     pointerId;            // Unique active pointer ID
  UINT32                     frameId;              // Shared by all pointers in one HID scan frame
  POINTER_FLAGS              pointerFlags;         // Bitmask of POINTER_FLAG_*
  HANDLE                     sourceDevice;         // Opaque handle for GetPointerDevice*
  HWND                       hwndTarget;           // Target window for this message
  POINT                      ptPixelLocation;      // PREDICTED screen coordinates (px) for PT_TOUCH
  POINT                      ptHimetricLocation;   // PREDICTED coordinates (0.01 mm / HIMETRIC)
  POINT                      ptPixelLocationRaw;   // UNPREDICTED raw screen coordinates (px)
  POINT                      ptHimetricLocationRaw;// UNPREDICTED raw HIMETRIC coordinates
  DWORD                      dwTime;               // 32-bit ms timestamp (GetTickCount domain)
  UINT32                     historyCount;         // Count of coalesced samples available
  INT32                      InputData;            // Wheel delta (when WHEEL/HWHEEL flag set)
  DWORD                      dwKeyStates;          // POINTER_MOD_SHIFT (0x0004), POINTER_MOD_CTRL (0x0008)
  UINT64                     PerformanceCount;     // 64-bit QPC value calibrated by HID Scan Time (0x56)
  POINTER_BUTTON_CHANGE_TYPE ButtonChangeType;     // First/Second/... button down/up transition enum
} POINTER_INFO;

typedef struct tagPOINTER_TOUCH_INFO {
  POINTER_INFO pointerInfo;
  TOUCH_FLAGS  touchFlags;    // Currently none (0)
  TOUCH_MASK   touchMask;     // CONTACTAREA=0x1, ORIENTATION=0x2, PRESSURE=0x4
  RECT         rcContact;     // Predicted contact bounding rectangle (screen px)
  RECT         rcContactRaw;  // Unpredicted raw contact bounding rectangle (screen px)
  UINT32       orientation;   // 0..359 deg CW from +X (left-to-right); default 0 (some HW reports 0..180)
  UINT32       pressure;      // Normalized 0..1024; *** DEFAULT = 512 *** when unsupported!
} POINTER_TOUCH_INFO;

typedef struct tagPOINTER_PEN_INFO {
  POINTER_INFO pointerInfo;
  PEN_FLAGS    penFlags;      // BARREL=0x1, INVERTED=0x2, ERASER=0x4
  PEN_MASK     penMask;       // NONE=0x0, PRESSURE=0x1, ROTATION=0x2, TILT_X=0x4, TILT_Y=0x8
  UINT32       pressure;      // Normalized 0..1024; *** DEFAULT = 0 *** when unsupported!
  UINT32       rotation;      // 0..359 deg CW twist around longitudinal axis; default 0
  INT32        tiltX;         // -90..+90 deg along X (+ = right); default 0
  INT32        tiltY;         // -90..+90 deg along Y (+ = toward user); default 0
} POINTER_PEN_INFO;
```

> **Subtle default asymmetry & injection rule**: When hardware lacks a pressure sensor, `POINTER_TOUCH_INFO.pressure` defaults to **`512`** (`0.5` of `1024`, matching W3C Pointer Events' `0.5` for active touch), whereas `POINTER_PEN_INFO.pressure` defaults to **`0`**. Separately, when synthesizing touch with `InjectTouchInput`, consecutive frames must be spaced by at least **`0.1 ms`** (`100 µs`, matching one `Scan Time` tick) or the call fails with `ERROR_NOT_READY`.

### 17.2.4 Coalesced History & Multi-Touch Frame APIs

When a 120–250 Hz digitizer outruns a 60 Hz UI message pump, Windows coalesces intermediate samples into a per-message history ring (`POINTER_INFO.historyCount`). Applications can retrieve single-pointer or synchronized multi-pointer frames ([Pointer Input Functions](https://learn.microsoft.com/en-us/windows/win32/inputmsg/functions)):

| API | Scope | Array Ordering & Notes |
| :--- | :--- | :--- |
| [`GetPointerInfoHistory`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getpointerinfohistory) | Single pointer, generic `POINTER_INFO` | Reverse chronological (`[0]` = most recent sample matching current message). |
| [`GetPointerTouchInfoHistory`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getpointertouchinfohistory) | Single touch pointer, `POINTER_TOUCH_INFO` | Fails with `ERROR_DATATYPE_MISMATCH` if `pointerType != PT_TOUCH`. |
| [`GetPointerFrameTouchInfo`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getpointerframetouchinfo) | All active touch pointers in the **current** `frameId` | Returns current snapshot only. Pair with `SkipPointerFrameMessages`. |
| [`GetPointerFrameTouchInfoHistory`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getpointerframetouchinfohistory) | All active touch pointers across **all coalesced frames** | Flat 2D array `POINTER_TOUCH_INFO[*entriesCount][*pointerCount]`. |
| `SkipPointerFrameMessages(pointerId)` | Frame deduplication | Discards remaining queued `WM_POINTER*` messages sharing the same `frameId` after the app has already consumed the entire frame at once — preventing redundant `N×` gesture evaluations for `N` fingers. |

**Invalidation & error contract**: History buffers are only valid until the thread retrieves the **next** pointer message (`GetMessage`/`PeekMessage`). Querying stale or foreign-window pointers yields `ERROR_NO_DATA`, `ERROR_ACCESS_DENIED`, or `ERROR_DATATYPE_MISMATCH`.

### 17.2.5 Mouse Promotion, `MI_WP_SIGNATURE`, and `EnableMouseInPointer`

When an application passes unhandled `WM_POINTER*` messages to `DefWindowProc`, Windows synthesizes legacy `WM_MOUSEMOVE`, `WM_LBUTTONDOWN`, `WM_RBUTTONDOWN` (press-and-hold), etc. for the `POINTER_FLAG_PRIMARY` contact. To distinguish real hardware mouse events from promoted touch/pen events inside legacy mouse handlers, call `GetMessageExtraInfo()` ([System Events and Mouse Messages](https://learn.microsoft.com/en-us/windows/win32/tablet/system-events-and-mouse-messages)):

```c
#define MI_WP_SIGNATURE  0xFF515700u
#define SIGNATURE_MASK   0xFFFFFF00u
#define IsPenOrTouchMouseEvent(extra) (((extra) & SIGNATURE_MASK) == MI_WP_SIGNATURE)
#define IsTouchMouseEvent(extra)      (IsPenOrTouchMouseEvent(extra) && (((extra) & 0x80u) != 0))
#define GetPromotedCursorId(extra)    ((extra) & 0x7Fu)  // Lower 7 bits = cursor ID
```

* Bit 7 (`0x80`, introduced in Windows Vista): **`0` = pen**, **`1` = touch**.
* Lower 7 bits (`0x7F`): cursor identifier.
* **[`EnableMouseInPointer(BOOL fEnable)`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-enablemouseinpointer)**: Unifies hardware mouse input (`PT_MOUSE = 4`) into `WM_POINTER*` instead of `WM_MOUSE*`.
  * **Once-per-process rule**: `EnableMouseInPointer` can be called **only once during the entire lifetime of a process** (before the first window processes mouse input); subsequent calls fail.
  * **Defaults**: Enabled by default in Microsoft Store (UWP) apps and desktop processes loading `mshtml.dll`; **disabled** by default in standard Win32 desktop apps. Query runtime state with `IsMouseInPointerEnabled()`.

### 17.2.6 Legacy `WM_TOUCH` & `WM_GESTURE` vs. Modern `DirectManipulation`

| API Generation | Era | Key Characteristics & Trade-offs |
| :--- | :---: | :--- |
| **`WM_GESTURE`** ([docs](https://learn.microsoft.com/en-us/windows/win32/wintouch/wm-gesture)) | Win7 | Default legacy desktop touch handler if `RegisterTouchWindow` is NOT called. Recognizes `GID_BEGIN (1)`, `GID_END (2)`, `GID_ZOOM (3)`, `GID_PAN (4)`, `GID_ROTATE (5)`, `GID_TWOFINGERTAP (6)`, `GID_PRESSANDTAP (7)` (alias `GID_ROLLOVER = 7`). Flags: `GF_BEGIN (0x1)`, `GF_INERTIA (0x2)`, `GF_END (0x4)`. Rotation angle decoded via `GID_ROTATE_ANGLE_FROM_ARGUMENT(arg) = ((arg / 65535.0) * 4π) - 2π`. First `ZOOM`/`PAN`/`ROTATE` packet starts the gesture **without transforming**; the second supplies the first relative delta. **Leak hazard**: caller *must* invoke `CloseGestureInfoHandle((HGESTUREINFO)lParam)` or forward to `DefWindowProc`. |
| **`WM_TOUCH`** ([`TOUCHINPUT`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/ns-winuser-touchinput), [`RegisterTouchWindow`](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-registertouchwindow)) | Win7 | Opt-in raw multi-touch via `RegisterTouchWindow(hwnd, ulFlags)` (`TWF_FINETOUCH = 0x1` disables coalescing/buffering; `TWF_WANTPALM = 0x2` disables palm rejection for lowest latency). **Calling `RegisterTouchWindow` suppresses `WM_GESTURE` on that HWND.** Query via `GetTouchInputInfo` and release with `CloseTouchInputHandle`. `dwFlags`: `TOUCHEVENTF_MOVE (0x1)`, `DOWN (0x2)`, `UP (0x4)`, `INRANGE (0x8)`, `PRIMARY (0x10)`, `NOCOALESCE (0x20)`, `PEN (0x40)`, `PALM (0x80)`. `dwMask`: `TIMEFROMSYSTEM (0x1)`, `EXTRAINFO (0x2)`, `CONTACTAREA (0x4)`. `x`, `y`, `cxContact`, `cyContact` are in **hundredths of a pixel**. |
| **`DirectManipulation`** ([portal](https://learn.microsoft.com/en-us/windows/win32/directmanipulation/direct-manipulation-portal)) | Win8+ | COM-based off-thread manipulation & physics engine (`directmanipulation.h`). Core factory: [`IDirectManipulationManager`](https://learn.microsoft.com/en-us/windows/win32/api/directmanipulation/nn-directmanipulation-idirectmanipulationmanager) (`CLSID_DirectManipulationManager`). Runs input on a dedicated delegate thread (plus optional Independent Hit Test thread via `RegisterHitTestTarget`) to maintain 60–120+ FPS pan/pinch/inertia even when the app's UI thread stalls. Essential on Windows 10/11 to receive **smooth high-resolution Precision Touchpad 2-finger pan, pinch-to-zoom, and OS-native fling inertia** (whereas legacy wheel fallback quantizes to `WM_MOUSEWHEEL` / `Ctrl+Wheel`!). |
| **Precision Touchpad Win32 APIs** ([portal](https://learn.microsoft.com/en-us/windows/win32/input-precisiontouchpad/precision-touchpad-portal)) | Win11 (Apr 2026) | Newly documented dedicated Win32 surface including `GetPointerTouchpadInfo` and `CreateSyntheticPointerDevice2`, exposing native touchpad pointer contact data beyond `DirectManipulation`. |

#### `DIRECTMANIPULATION_CONFIGURATION` Bitflags ([docs](https://learn.microsoft.com/en-us/windows/win32/api/directmanipulation/ne-directmanipulation-directmanipulation_configuration))

| Flag | Hex Value | Purpose |
| :--- | :---: | :--- |
| `DIRECTMANIPULATION_CONFIGURATION_NONE` | `0x0000` | No interaction configured. |
| `DIRECTMANIPULATION_CONFIGURATION_INTERACTION` | `0x0001` | Base flag required to enable input processing. |
| `DIRECTMANIPULATION_CONFIGURATION_TRANSLATION_X` | `0x0002` | Horizontal pan. |
| `DIRECTMANIPULATION_CONFIGURATION_TRANSLATION_Y` | `0x0004` | Vertical pan. |
| `DIRECTMANIPULATION_CONFIGURATION_SCALING` | `0x0010` | Two-finger pinch zoom (`scale`). |
| `DIRECTMANIPULATION_CONFIGURATION_TRANSLATION_INERTIA` | `0x0020` | Panning fling inertia after lift. |
| `DIRECTMANIPULATION_CONFIGURATION_SCALING_INERTIA` | `0x0080` | Zoom inertia after lift. |
| `DIRECTMANIPULATION_CONFIGURATION_RAILS_X` | `0x0100` | Axis-lock snapping near horizontal. |
| `DIRECTMANIPULATION_CONFIGURATION_RAILS_Y` | `0x0200` | Axis-lock snapping near vertical. |

DirectManipulation separates four 2D affine (`float[6]`) transforms: **Content** (manipulation position/scale), **Output** (what compositor draws), **Sync** (synchronized snapshot pushed to app), and **Display** (DPI/orientation mapping).

```mermaid
stateDiagram-v2
    [*] --> READY : Viewport enabled
    READY --> RUNNING : DM_POINTERHITTEST -> SetContact(pointerId)<br/>(or DeferContact on Win10+)<br/>HWND receives WM_POINTERCAPTURECHANGED
    RUNNING --> INERTIA : Fingers lift with velocity
    RUNNING --> READY : Fingers lift stationary / cancel
    INERTIA --> RUNNING : New finger down interrupts fling
    INERTIA --> READY : Velocity reaches zero<br/>(App calls ZoomToRect(0,0,w,h,FALSE) to reset!)
```

#### How Chromium & Firefox Use `DirectManipulation` in Production

Verified directly from Chromium's [`direct_manipulation_helper_win.cc`](https://github.com/chromium/chromium/blob/main/content/browser/renderer_host/direct_manipulation_helper_win.cc) / [`direct_manipulation_event_handler_win.cc`](https://github.com/chromium/chromium/blob/main/content/browser/renderer_host/direct_manipulation_event_handler_win.cc) and Firefox's [`widget/windows/DirectManipulationOwner.cpp`](https://github.com/mozilla-firefox/firefox/blob/main/widget/windows/DirectManipulationOwner.cpp) ([Bug 1568676](https://bugzilla.mozilla.org/show_bug.cgi?id=1568676)):

1. **Identical configuration mask**: Both browsers activate:
   ```cpp
   DIRECTMANIPULATION_CONFIGURATION_INTERACTION |
   DIRECTMANIPULATION_CONFIGURATION_TRANSLATION_X |
   DIRECTMANIPULATION_CONFIGURATION_TRANSLATION_Y |
   DIRECTMANIPULATION_CONFIGURATION_TRANSLATION_INERTIA |
   DIRECTMANIPULATION_CONFIGURATION_RAILS_X |
   DIRECTMANIPULATION_CONFIGURATION_RAILS_Y |
   DIRECTMANIPULATION_CONFIGURATION_SCALING
   ```
   (Notice **`SCALING_INERTIA` is deliberately omitted** so pinch zoom stops instantaneously on finger lift.)
2. **Manual update mode (no DComp coupling needed)**: Both browsers call `viewport->SetViewportOptions(DIRECTMANIPULATION_VIEWPORT_OPTIONS_MANUALUPDATE)` and pump `update_manager_->Update(nullptr)` explicitly on each vsync/animation tick so they can feed raw pan/zoom deltas into their own compositors (Blink/Viz in Chromium; APZ/WebRender in Firefox).
3. **Contact handoff**: On receiving `DM_POINTERHITTEST` (`0x0250`) for a Precision Touchpad contact, both call `viewport_->SetContact(pointer_id)`.
4. **Affine matrix delta extraction (`OnContentUpdated`)**: Calling `content->GetContentTransform(xform, 6)` returns a 3×2 row-major affine matrix where:
   * `scale = xform[0]` (guarded against a real Windows quirk: Chromium explicitly checks `if (scale == 0.0f)` and ignores invalid zero-scale updates!).
   * `x_offset = xform[4] / device_scale_factor_`, `y_offset = xform[5] / device_scale_factor_`.
   * Relative deltas emitted per frame are `x_offset - last_x_offset_`, `y_offset - last_y_offset_`, and `scale / last_scale_`.
5. **Scroll-to-Pinch promotion**: Slow pinches often emit small pure-translation transforms before `scale` diverges from `1.0f` (within `epsilon_scale = 0.00001f`). Chromium allows `kScroll → kPinch` (ending the active scroll cleanly and emitting `ApplyPinchZoomBegin()`), while forbidding `kPinch → kScroll` or `kPinch → kFling` within the same contact sequence.
6. **Virtual viewport reset & double-`READY` trap**: Because the browser scrolls its own document rather than DirectManipulation's dummy content rectangle, on transitioning back to `DIRECTMANIPULATION_READY` (when `last_scale_ != 1.0f || last_x_offset_ != 0 || last_y_offset_ != 0`), both Chromium and Firefox call:
   ```cpp
   viewport->ZoomToRect(0.0f, 0.0f, width, height, FALSE);
   ```
   That synchronous reset triggers a **second `RUNNING → READY` status cycle** with identity transform; both browsers guard against resetting again on the empty second `READY` to prevent infinite recursion.

### 17.2.7 WHCP / HLK Hardware Compatibility Requirements

Side-by-side comparison of verified Windows Hardware Compatibility Program (WHCP) / Hardware Lab Kit (HLK) requirements from Microsoft Learn ([Touch displays](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/display-touch), [Five Point Minimum](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/five-point-minimum), [Simultaneous Pen & Touch Validation](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/simultaneous-pen-and-touch-validation), and the Precision Touchpad HCK/HLK test suite):

| Metric | Touchscreen (Win10/11 HLK) | Precision Touchpad (HCK Design / HLK Pass) |
| :--- | :--- | :--- |
| **Simultaneous Contacts** | **≥ 5** (`Device.Input.Digitizer.Touch.MinContactCount`, `5TouchPointMinimum.json`)¹ | **3 to 5** (min 3, max 5 concurrent contacts) |
| **Report Rate** | **≥ Display Refresh Rate** and **≤ 250 Hz** | HCK design: **≥ 125 Hz** (1 contact), **≥ 100 Hz** (multi). HLK multi-contact: **`≥ refresh_rate + 10`** (capped at 125 Hz), **≤ 250 Hz**. |
| **Touch-Down Latency** | **≤ 35 ms** (active); **≤ 150 ms** (idle wake) | HCK target: **25 ms** down. HLK pass: **≤ 35.0 ms** average. |
| **Panning / Move Latency** | **≤ 35 ms** (`< 7"`), **≤ 25 ms** (`≥ 7"`); *(Win8.1 HLK panning target was ≤ 15 ms)* | HCK target: **15 ms** update. HLK pass: **≤ 70.0 ms** average (`Test.StepMotor.json`, 12 mm circle radius). |
| **Sensor Resolution & Size** | Must declare physical dims matching panel | **≥ 300 DPI**; **width ≥ 64 mm**, **height ≥ 32 mm** (cover sheet may overhang reported sensor by ≤ 4 mm). |
| **Stationary Jitter** | **≤ 0.5 mm** | **≤ 0.5 mm** over 10 s (10/10 iterations). |
| **Moving Jitter / Linearity** | **≤ ±1.0 mm** interior (`> 3.5 mm` from edge); **≤ ±2.0 mm** within `3.5 mm` of edges | Linearity: **≤ 0.5 mm** interior, **≤ 1.5 mm** within `3.5 mm` of any edge (30/30). Moving jitter: **≤ 0.45 mm** (`0.4 + 0.05` tolerance; `≥ 0.5 mm` fails whole test, 7/8 pass). |
| **Min Finger Separation** | **≤ 8 mm** edge-to-edge (7 mm finger slugs; 16 mm thumb slug) | Aliasing: **10 mm** H/V, **13 mm** diagonal (`240 taps/min`; jump `> 2.7 mm` / 270 HIMETRIC fails). Multi-linearity: 7 mm slugs, 8 mm edge-to-edge (15 mm center-to-center). |
| **Edge Detection** | Full display active area | **≤ 2 mm** from sensor edge. |
| **Z-Height False Touch** | N/A (hover excluded unless supported) | Zero false contacts at **1 mm** above surface for **1 minute**. |
| **`Confidence` Palm Clearing** | Must clear `0x47` on non-finger contacts | **27–29 mm** diameter slug (140 g / 190 g), **> 25 mm** dimension threshold; **must clear `Confidence` within 50 ms** (`[30] confidence bit set too long`). |
| **Buffering / Button Force** | **≥ 100 ms** buffered touch data | Physical button activation force: **> 150 g – 180 g**. |
| **Driver / Gesture Policy** | Third-party drivers & custom UI gestures **prohibited** on desktop | Standard inbox HID PTP driver required. |

> ¹ *Verification note*: While consumer Windows laptops routinely ship 10-point touchscreens, the published Microsoft HLK requirement `Device.Input.Digitizer.Touch.MinContactCount` (`5TouchPointMinimum.json`) enforces a **minimum of 5 simultaneous contacts** (not 10). Note also two operational HLK facts from [Simultaneous Pen & Touch Validation](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/simultaneous-pen-and-touch-validation): (a) starting in Windows 10 1607, simultaneous pen + touch is supported, with Windows' built-in palm rejection potentially suppressing fingers passing within **12 cm** of the active pen; (b) on **Windows 11**, enabling *Bluetooth & devices → Touch → Three- and four-finger touch gestures* adds buffering delay and must be turned **Off** during HLK touch latency measurements.

**Precision Touchpad OS Tuning Zones** ([Touchpad Tuning Guidelines](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchpad-tuning-guidelines)):
* Windows divides a Precision Touchpad into three software palm-rejection sensitivity regions: **High sensitivity** (interior), **Curtain** (perimeter strip), and **Supercurtain** (outermost palm-resting strip), parameterized via OEM registry values such as `SpaceBarOffset` and `HorizontalOffset` relative to the keyboard.
* **Accidental Activation Prevention (AAP)** applies post-keystroke suppression timeouts (dropped to `0` at "Most sensitive").
* User-facing cursor speed ranges `1..20` internally (exposed in Settings UI as `2..20` in steps of `2`).

### 17.2.8 WinRT / WinUI `GestureRecognizer` & Native `InteractionContext`

Both UWP ([`Windows.UI.Input.GestureRecognizer`](https://learn.microsoft.com/en-us/uwp/api/windows.ui.input.gesturerecognizer?view=winrt-28000)) and Windows App SDK / WinUI 3 (`Microsoft.UI.Input.GestureRecognizer`) wrap the native Win32 **Interaction Context** engine (`ninput.dll` / `interactioncontext.h`):

* **`PointerPoint` & `PointerPointProperties`**: Expose DIP coordinates, `ContactRect`, `ContactRectRaw`, `Pressure` (`0.0..1.0` float), `Orientation`, `XTilt`, `YTilt`, `Twist`, `IsInRange`, `IsInverted`, `IsEraser`, `IsBarrelButtonPressed`, `IsConfidence` (via palm rejection upstream), and `Timestamp` (microseconds).
* **`ManipulationDelta`** ([docs](https://learn.microsoft.com/en-us/uwp/api/windows.ui.input.manipulationdelta?view=winrt-26100)):
  * `Translation` (`Point`): change in **DIPs** (`1 DIP = 1/96 inch`).
  * `Scale` (`float`): multiplicative ratio (e.g., `2.0` = doubled size).
  * `Expansion` (`float`): additive diameter change in **DIPs**.
  * `Rotation` (`float`): angle change in **degrees**.
* **Constructor Defaults & Inertia Deceleration** (verified from [`MicrosoftDocs/winrt-api`](https://github.com/MicrosoftDocs/winrt-api/blob/docs/windows.ui.input/gesturerecognizer_gesturerecognizer_1221375020.md)):
  * `AutoProcessInertia = true`, `ShowGestureFeedback = true`, `GestureSettings = None`, `CrossSlideHorizontally = false`, `CrossSlideExact = false`, `CrossSlideThresholds = {0,0,0,0}`, `ManipulationExact = false`, `PivotCenter = (0,0)`, `PivotRadius = 0`.
  * **`InertiaTranslationDeceleration`**: **`DIP / ms²`**, default **`0.0`** (*uses undocumented internal OS system default*). Ignored if `InertiaTranslationDisplacement` is set.
  * **`InertiaExpansionDeceleration`**: **`DIP / ms²`**, default **`0.0`** (*system default*). Ignored if `InertiaExpansion` is set.
  * **`InertiaRotationDeceleration`**: **`degrees / ms²`**, default **`0.0`** (*system default*). Ignored if `InertiaRotationAngle` is set.
  * *Legacy Win32 [`SetInertiaParameterInteractionContext`](https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/interactioncontext/nf-interactioncontext-setinertiaparameterinteractioncontext.md)* restores system defaults when passed `INERTIA_PARAMETER_INVALID_VALUE` (`FLT_MAX`). **Documentation discrepancy**: [`ne-interactioncontext-inertia_parameter.md`](https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/interactioncontext/ne-interactioncontext-inertia_parameter.md) contains a copy-paste error listing `degrees/ms²` for *all three* deceleration enums (`TRANSLATION`, `ROTATION`, `EXPANSION`), whereas `SetInertiaParameterInteractionContext` documents `radians/ms²` and `HIMETRIC` displacements. Note that Microsoft does **not** publish the exact numeric internal default deceleration constants used when WinRT properties are `0.0` (only example values appear in WPF's `ManipulationInertiaStartingEventArgs` docs, such as `10 * 96 / (1000²)` DIP/ms² for translation and `0.1 * 96 / (1000²)` DIP/ms² for expansion).

---

## 17.3 ChromeOS `libgestures` (`chromiumos/platform/gestures` — and Android 14+ Touchpads)

[`chromiumos/platform/gestures`](https://chromium.googlesource.com/chromiumos/platform/gestures/+/HEAD/) is Google's BSD-licensed C++ touchpad & mouse gesture recognition library. Originally built for ChromeOS (where it runs inside `ui/events/ozone/evdev`), it also includes a root `Android.bp` and has powered **Android 14+ touchpad gestures** inside AOSP `InputFlinger` (`external/libchrome-gestures`).

> **Source verification anchor**: All filter chains, enums, and C++ property defaults below were extracted verbatim from upstream commit **`b1640b40fe62f9ae9a991e8a4674ee9e991dbc99`** (upgraded 2024-08-30 in AOSP `METADATA`), mirrored at [`msft-mirror-aosp/platform.external.libchrome-gestures`](https://github.com/msft-mirror-aosp/platform.external.libchrome-gestures) (`src/gestures.cc`, `src/immediate_interpreter.cc`, `src/palm_classifying_filter_interpreter.cc`, and sibling filter files). Property names cross-match ChromeOS 130 `gesture_prop list` output ([reference](https://qiita.com/htnk/items/20b32a395ee58b6906b2)). Note that per-device ChromeOS board configs (`xorg-conf` / udev hwdb) can override any default at runtime.

### 17.3.1 Bidirectional Filter-Chain Architecture & `GestureType`

`GestureInterpreter` wires a singly-linked stack of `Interpreter` subclasses wrapping a single leaf interpreter (`ImmediateInterpreter` for touchpads; `MouseInterpreter` or `MultitouchMouseInterpreter` for mice):

* **Upward flow (`SyncInterpret` / `HandleTimer`)**: Raw `HardwareState` structs (timestamp `stime_t` in seconds, `FingerState[]` contacts with mm coordinates after scaling, pressure, `touch_major`/`width_major`, button mask) enter at the outermost filter (`LoggingFilterInterpreter`) and travel **up** to `ImmediateInterpreter`. Each filter may mutate coordinates, suppress contacts (e.g., setting `GESTURES_FINGER_PALM`), delay/interpolate frames, or synthesize virtual haptic button presses.
* **Downward flow (`ConsumeGesture`)**: Emitted `Gesture` structs travel **down** the exact same stack back to the host callback, allowing filters such as `AccelFilterInterpreter`, `FlingStopFilterInterpreter`, and `StuckButtonInhibitorFilterInterpreter` to transform velocities, cancel active flings, or balance button up/down events.
* **Configuration (`PropRegistry`)**: Every parameter is registered as a typed, human-readable `BoolProperty`, `IntProperty`, `DoubleProperty`, or `StringProperty` (see [`docs/gesture_properties.md`](https://chromium.googlesource.com/chromiumos/platform/gestures/+/HEAD/docs/gesture_properties.md)).

**`enum GestureType`** (`include/gestures.h`):
`kGestureTypeNull (-1, internal)`, `kGestureTypeContactInitiated (0, unused)`, `kGestureTypeMove`, `kGestureTypeScroll`, `kGestureTypeButtonsChange`, `kGestureTypeFling`, `kGestureTypeSwipe` (3-finger), `kGestureTypePinch`, `kGestureTypeSwipeLift`, `kGestureTypeMetrics`, `kGestureTypeFourFingerSwipe`, `kGestureTypeFourFingerSwipeLift`, `kGestureTypeMouseWheel`.

### 17.3.2 Touchpad Filter Stack: Version 2 (Default) vs. Version 1

In `GestureInterpreter::InitializeTouchpad()` (`src/gestures.cc`), the property **`"Touchpad Stack Version"`** defaults to **`2`**, dispatching to `InitializeTouchpad2()`. **Version 2 removes 5 legacy hardware-workaround filters** (marked `[v1 only]` below) that modern precision-grade touchpads no longer require:

```mermaid
flowchart TB
    IN["Input: HardwareState (evdev / TouchpadInputMapper)"]
    F1["1. LoggingFilterInterpreter (ring buffer & activity log)"]
    F2["2. TimestampFilterInterpreter (monotonic/fake dt repair)"]
    F3["[v1 only] NonLinearityFilterInterpreter (sensor warp LUT)"]
    F4["[v1 only] T5R2CorrectingFilterInterpreter (Synaptics T5R2 >2-finger fix)"]
    F5["3. HapticButtonGeneratorFilterInterpreter (force -> virtual click)"]
    F6["4. StuckButtonInhibitorFilterInterpreter (guarantees button release)"]
    F7["5. FingerMergeFilterInterpreter (flags merged close contacts)"]
    F8["6. ScalingFilterInterpreter (counts -> mm, pressure cal, Australian scroll)"]
    F9["7. MetricsFilterInterpreter (telemetry: noisy ground, jump rates)"]
    F10["8. TrendClassifyingFilterInterpreter (Kendall/Z-test motion trend)"]
    F11["[v1 only] SplitCorrectingFilterInterpreter (re-joins split fat contacts)"]
    F12["9. AccelFilterInterpreter (piecewise pointer & scroll accel curves)"]
    F13["[v1 only] SensorJumpFilterInterpreter (suppresses 1-frame sensor warps)"]
    F14["10. StationaryWiggleFilterInterpreter (energy + hysteresis jitter gate)"]
    F15["11. BoxFilterInterpreter (box-window deadzone smoothing)"]
    F16["12. LookaheadFilterInterpreter (input queue delay + drumroll suppression)"]
    F17["[v1 only] IirFilterInterpreter (2nd-order Butterworth low-pass IIR)"]
    F18["13. PalmClassifyingFilterInterpreter (pressure/width/edge-zone palm model)"]
    F19["14. ClickWiggleFilterInterpreter (suppresses jitter around clickpress)"]
    F20["15. FlingStopFilterInterpreter (emits fling-stop on new finger down)"]
    F21["16. ImmediateInterpreter (core state machine: move, tap, scroll, pinch, swipe, fling)"]

    IN --> F1 --> F2 --> F3 --> F4 --> F5 --> F6 --> F7 --> F8 --> F9 --> F10 --> F11 --> F12 --> F13 --> F14 --> F15 --> F16 --> F17 --> F18 --> F19 --> F20 --> F21
```

* **Other stacks in `src/gestures.cc`**:
  * `InitializeMouse`: `Logging → IntegralGesture → Metrics → Scaling → Accel → MouseInterpreter` (6 stages).
  * `InitializeMultitouchMouse` (e.g., Apple Magic Mouse): `Logging → NonLinearity → StuckButtonInhibitor → IntegralGesture → Metrics → Scaling → Accel → Box → Lookahead → ClickWiggle → FlingStop → MultitouchMouseInterpreter` (12 stages).
* **Clarification on `HysteresisFilterInterpreter`**: No standalone `HysteresisFilterInterpreter` class exists in upstream `chromiumos/platform/gestures` (`src/` contains 37 non-test `.cc` files at commit `b1640b40fe62`). Instead, motion hysteresis is implemented inside:
  * `StationaryWiggleFilterInterpreter` (`"Finger Moving Energy"` / `"Finger Moving Hysteresis"`),
  * `ImmediateInterpreter` (`"Max Stationary Move Speed Hysteresis"`, `"Max Hysteresis Pressure Per Sec"`, `"Hysteresis Pinch Scale Resolution Squared"`), and
  * `BoxFilterInterpreter` (`"Box Width"` / `"Box Height"`).
  *(By contrast, `libinput` implements a dedicated touchpad pointer hysteresis filter, which is frequently confused with `libgestures`.)*

### 17.3.3 Exact `libgestures` Property Defaults (by Subsystem)

Units throughout `libgestures` (post-`ScalingFilterInterpreter`): **distances in `mm`**, **times in `s`**, **speeds in `mm/s`**, and **pressure in scaled touch units** (mapped from device `ABS_MT_PRESSURE` via `Pressure Calibration Slope` / `Offset`).

#### A. Tap-to-Click, Inter-Tap & Tap-Drag (`src/immediate_interpreter.cc`)

| C++ Member | Property String | Default | Unit | Role |
| :--- | :--- | :---: | :---: | :--- |
| `tap_enable_` | `"Tap Enable"` | `true` | bool | Enables tap-to-click recognition. |
| `tap_paused_` | `"Tap Paused"` | `false` | bool | Temporarily pauses tap recognition (e.g., during typing). |
| `tap_timeout_` | `"Tap Timeout"` | **`0.2`** | s | Max contact duration (200 ms) for a finger down→up to qualify as a tap. |
| `inter_tap_timeout_` | `"Inter-Tap Timeout"` | **`0.15`** | s | Max gap (150 ms) between consecutive taps (double-tap / tap-drag onset). |
| `tap_drag_delay_` | `"Tap Drag Delay"` | **`0`** | s | Extra delay before entering tap-and-drag after second finger touch-down. |
| `tap_drag_timeout_` | `"Tap Drag Timeout"` | **`0.3`** | s | Hold timeout (300 ms) before releasing drag button after finger lifts (when drag-lock enabled). |
| `tap_drag_enable_` | `"Tap Drag Enable"` | `false` | bool | Enables tap-and-drag (`double-tap-hold`). |
| `drag_lock_enable_` | `"Tap Drag Lock Enable"` | `false` | bool | Keeps button latched across short lifts during tap-drag. |
| `tap_drag_stationary_time_` | `"Tap Drag Stationary Time"` | **`0`** | s | Required stationary duration to be considered dragging. |
| `tap_move_dist_` | `"Tap Move Distance"` | **`2.0`** | mm | Max total finger displacement allowed while still registering a tap. |
| `tap_min_pressure_` | `"Tap Minimum Pressure"` | **`25.0`** | pressure | Minimum peak pressure required to trigger a tap click. |
| `tap_max_movement_` | `"Tap Maximum Movement"` | **`0.0001`** | mm | Max per-frame movement to be considered stationary for tap evaluation. |
| `tap_max_finger_age_` | `"Tap Maximum Finger Age"` | **`1.2`** | s | Max total age for a finger to participate in tapping. |
| `tapping_finger_min_separation_` | `"Tap Min Separation"` | **`10.0`** | mm | Min distance between simultaneous tapping fingers (filters accidental split contacts). |
| `motion_tap_prevent_timeout_` | `"Motion Tap Prevent Timeout"` | **`0.05`** | s | Suppresses tap for 50 ms after cursor motion. |
| `keyboard_palm_prevent_timeout_` | `"Keyboard Palm Prevent Timeout"` | **`0.5`** | s | Suppresses taps/palms for 500 ms after last keystroke (`Keyboard Touched Timeval High`/`Low`). |

#### B. Palm Classification & Edge Zone Geometry (`src/palm_classifying_filter_interpreter.cc`)

`PalmClassifyingFilterInterpreter` constructs a two-tier perimeter **palm envelope** around the left and right (and optionally top) borders of the touchpad:

```text
Touchpad Left Edge                                                       Interior
0 mm                    8.0 mm                   14.0 mm                 ->
|<- Tap Exclusion ----->|<- Linear Pressure ---->|<- Full-Pad Interior ->|
|   Border Width        |   Ramp Zone            |                       |
|   (any pressure may   |   threshold scales     |   palm if pressure    |
|    be classified as   |   0 -> 200.0 linearly  |   >= 200.0 OR         |
|    palm / no tap)     |   toward 14.0 mm line  |   width >= 21.2 mm    |
```

| C++ Member | Property String | Default | Unit | Role |
| :--- | :--- | :---: | :---: | :--- |
| `palm_pressure_` | `"Palm Pressure"` | **`200.0`** | pressure | Pressure above which an interior contact is classified as a palm. |
| `palm_width_` | `"Palm Width"` | **`21.2`** | mm | `width_major` above which a single contact is classified as a palm. |
| `multi_palm_width_` | `"Multiple Palm Width"` | **`75.0`** | mm | `width_major` threshold when multiple contacts are present. |
| `fat_finger_pressure_ratio_` | `"Fat Finger Pressure Ratio"` | **`1.4`** | ratio | If a palm's lifetime max pressure `< 1.4 × palm_pressure_` (`280.0`), ... |
| `fat_finger_width_ratio_` | `"Fat Finger Width Ratio"` | **`1.3`** | ratio | ... and max width `< 1.3 × palm_width_` (`27.56 mm`), ... |
| `fat_finger_min_dist_` | `"Fat Finger Min Move Distance"` | **`15.0`** | mm | ... and moves `> 15.0 mm`, reclassify as an intentional **fat finger**! |
| `palm_edge_min_width_` | `"Tap Exclusion Border Width"` | **`8.0`** | mm | Inner edge strip width; contacts here may be palms regardless of pressure. |
| `palm_edge_width_` | `"Palm Edge Zone Width"` | **`14.0`** | mm | Outer edge strip width; palm pressure threshold ramps `0 → palm_pressure_` across `[8, 14]` mm. |
| `palm_top_edge_min_width_` | `"Top Edge Tap Exclusion Border Width"` | **`3.0`** | mm | Top-edge exclusion zone (active only when `filter_top_edge_ = true`). |
| `filter_top_edge_` | `"Palm Filter Top Edge Enable"` | **`false`** | bool | Enables palm envelope along the top edge. |
| `palm_edge_point_speed_` | `"Palm Edge Zone Min Point Speed"` | **`100.0`** | mm/s | Speed override allowing edge contacts to point immediately. |
| `palm_eval_timeout_` | `"Palm Eval Timeout"` | **`0.1`** | s | Time window after touch-down during which a finger can enter the palm envelope. |
| `palm_stationary_time_` | `"Palm Stationary Time"` | **`2.0`** | s | Edge contact moving `< 4.0 mm` after `2.0 s` is permanently marked palm. |
| `palm_stationary_distance_` | `"Palm Stationary Distance"` | **`4.0`** | mm | Distance paired with `palm_stationary_time_`. |
| `palm_pointing_min_dist_` | `"Palm Pointing Min Move Distance"` | **`8.0`** | mm | Monotonic move required for an edge-envelope finger to graduate to pointing... |
| `palm_pointing_max_reverse_dist_` | `"Palm Pointing Max Reverse Move Distance"` | **`0.3`** | mm | ... while reversing no more than `0.3 mm` in the opposite direction. |
| `palm_split_max_distance_` | `"Palm Split Maximum Distance"` | **`4.0`** | mm | Two edge contacts closer than `4.0 mm` are treated as a low-pressure split palm. |

#### C. Pinch-to-Zoom & Thumb Pinch (`src/immediate_interpreter.cc`)

| C++ Member | Property String | Default | Unit | Role |
| :--- | :--- | :---: | :---: | :--- |
| `pinch_enable_` | `"Pinch Enable"` | **`true`** | bool | Enables two-finger pinch gesture emission. |
| `pinch_evaluation_timeout_` | `"Pinch Evaluation Timeout"` | **`0.1`** | s | Window (100 ms) for initial scroll-vs-pinch disambiguation. |
| `pinch_noise_level_sq_` | `"Pinch Noise Level Squared"` | **`2.0`** | mm² | Sum of squared motions considered sensor noise. |
| `pinch_guess_min_movement_` | `"Pinch Guess Minimum Movement"` | **`2.0`** | mm | Minimum movement to *tentatively* guess a pinch. |
| `pinch_thumb_min_movement_` | `"Pinch Thumb Minimum Movement"` | **`1.41`** | mm | Min movement ($\approx\sqrt{2}\text{ mm}$) for thumb-anchored pinch detection. |
| `pinch_certain_min_movement_` | `"Pinch Certain Minimum Movement"` | **`8.0`** | mm | Distance threshold where pinch classification becomes certain. |
| `pinch_zoom_max_angle_` | `"Pinch Zoom Maximum Angle"` | **`-0.4`** | $\cos(\theta)$ | Max cosine between the two finger velocity vectors ($\cos\theta \le -0.4 \implies \theta \ge 113.6^\circ$, opposing motion). |
| `scroll_min_angle_` | `"Scroll Minimum Angle"` | **`-0.2`** | $\cos(\theta)$ | Min cosine required to classify as scroll ($\cos\theta \ge -0.2 \implies \theta \le 101.5^\circ$). |
| `inward_pinch_min_angle_` | `"Inward Pinch Minimum Angle"` | **`0.3`** | threshold | Minimum angle metric between lower finger and downward vertical vector for inward pinch. |
| `pinch_guess_consistent_mov_ratio_` | `"Pinch Guess Consistent Movement Ratio"` | **`0.4`** | ratio | Required consistency ratio during tentative pinch guess. |
| `pinch_zoom_min_events_` | `"Pinch Zoom Minimum Events"` | **`3`** | count | Minimum consistent hardware frames before confirming pinch zoom. |
| `pinch_initial_scale_time_inv_` | `"Pinch Initial Scale Time Inverse"` | **`3.33`** | s⁻¹ | Initial scale ramp factor ($\approx 1 / 0.3\text{ s}$). |
| `pinch_res_` | `"Minimum Pinch Scale Resolution Squared"` | **`1.005`** | ratio² | Min squared scale change to emit a pinch update. |
| `pinch_stationary_res_` | `"Stationary Pinch Scale Resolution Squared"` | **`1.05`** | ratio² | Stricter squared scale change required when fingers appear stationary. |
| `pinch_stationary_time_` | `"Stationary Pinch Time"` | **`0.10`** | s | Time window classifying a pinch as stationary. |
| `pinch_hysteresis_res_` | `"Hysteresis Pinch Scale Resolution Squared"` | **`1.05`** | ratio² | Hysteresis band squared scale ratio preventing scale chatter. |
| `thumb_pinch_evaluation_timeout_` | `"Thumb Pinch Evaluation Timeout"` | **`0.25`** | s | Extended window for single-thumb + moving-index pinch. |
| `thumb_pinch_min_movement_` | `"Thumb Pinch Minimum Movement"` | **`0.8`** | mm | Min thumb movement threshold during thumb pinch. |
| `thumb_pinch_movement_ratio_` | `"Thumb Pinch Movement Ratio"` | **`20`** | ratio | Max ratio between moving finger and stationary thumb. |
| `thumb_slow_pinch_similarity_ratio_` | `"Thumb Slow Pinch Similarity Ratio"` | **`5`** | ratio | Similarity ratio for slow thumb pinches. |
| `thumb_pinch_delay_factor_` | `"Thumb Pinch Delay Factor"` | **`9.0`** | factor | Delay multiplier for thumb-pinch locking. |
| `thumb_pinch_threshold_ratio_` | `"Thumb Pinch Threshold Ratio"` | **`0.25`** | ratio | Threshold ratio for thumb-anchored pinch transitions. |

#### D. Two-Finger Scroll, 3-/4-Finger Swipe & Fling Buffer (`src/immediate_interpreter.cc` & `src/fling_stop_filter_interpreter.cc`)

| C++ Member | Property String | Default | Unit | Role |
| :--- | :--- | :---: | :---: | :--- |
| `two_finger_scroll_distance_thresh_` | `"Two Finger Scroll Distance Thresh"` | **`1.5`** | mm | Min movement to disambiguate 2-finger scroll vs. pointing. |
| `two_finger_move_distance_thresh_` | `"Two Finger Move Distance Thresh"` | **`7.0`** | mm | Movement threshold allowing 2-finger fallback to cursor move (e.g., resting thumb). |
| `vertical_scroll_snap_slope_` | `"Vertical Scroll Snap Slope"` | **`tanf(DegToRad(50.0))`** (`≈ 1.192`) | slope | If `|dy| > 1.192 * |dx|`, snap scroll purely vertical. |
| `horizontal_scroll_snap_slope_` | `"Horizontal Scroll Snap Slope"` | **`tanf(DegToRad(30.0))`** (`≈ 0.577`) | slope | If `|dy| < 0.577 * |dx|`, snap scroll purely horizontal. |
| `damp_scroll_min_movement_factor_` | `"Damp Scroll Min Move Factor"` | **`0.2`** | factor | Damping factor for small off-axis scroll jitter. |
| `three_finger_swipe_enable_` | `"Three Finger Swipe Enable"` | **`true`** | bool | Enables 3-finger swipe gestures. |
| `three_finger_swipe_distance_thresh_` | `"Three Finger Swipe Distance Thresh"` | **`1.5`** | mm | Min finger displacement to enter 3-finger swipe. |
| `three_finger_swipe_distance_ratio_` | `"Three Finger Swipe Distance Ratio"` | **`0.2`** | ratio | Min displacement ratio between least-moving and most-moving finger (3-finger). |
| `four_finger_swipe_distance_thresh_` | `"Four Finger Swipe Distance Thresh"` | **`1.5`** | mm | Min finger displacement to enter 4-finger swipe. |
| `four_finger_swipe_distance_ratio_` | `"Four Finger Swipe Distance Ratio"` | **`0.2`** | ratio | Min displacement ratio between least- and most-moving finger (4-finger). |
| `fling_buffer_depth_` | `"Fling Buffer Depth"` | **`10`** | frames | Circular scroll-sample history length used to estimate release fling velocity. *(Comment notes legacy default was 3, or 6 at 2× interpolation; now 10 for higher-rate pads.)* |
| `fling_buffer_suppress_zero_length_scrolls_` | `"Fling Buffer Suppress Zero Length Scrolls"` | **`true`** | bool | Ignores zero-delta scroll frames when filling the fling velocity ring buffer. |
| `fling_buffer_min_avg_speed_` | `"Fling Buffer Min Avg Speed"` | **`10.0`** | mm/s | Minimum mean scroll speed required to trigger a post-lift fling. |
| `fling_stop_timeout_` | `"Fling Stop Timeout"` | **`0.03`** | s | `FlingStopFilterInterpreter`: 30 ms timer to issue fling-stop on touch contact. |
| `fling_stop_extra_delay_` | `"Fling Stop Extra Delay"` | **`0.055`** | s | `FlingStopFilterInterpreter`: extra 55 ms delay before emitting fling-stop. |

#### E. Motion Locks, Thumb Detection, Physical Clicks & Click-Wiggle (`immediate_interpreter.cc` & `click_wiggle_filter_interpreter.cc`)

| Property String | Default | Unit | Source |
| :--- | :---: | :---: | :--- |
| `"Change Min Move Distance"` / `"Move Report Distance"` | `3.0` / `0.35` | mm | `immediate_interpreter.cc` |
| `"Move Lock Speed"` / `"Move Change Lock Speed"` / `"Move Change Lock Ratio"` | `10.0` / `20.0` / `2.0` | mm/s, ratio | `immediate_interpreter.cc` |
| `"Change Timeout"` / `"Evaluation Timeout"` | `0.2` / `0.15` | s | `immediate_interpreter.cc` |
| `"Minimum Movement Direction Detection"` | `0.003` | mm | `immediate_interpreter.cc` |
| `"Two Finger Pressure Diff Thresh"` / `"Factor"` | `32.0` / `1.65` | pressure, ratio | `immediate_interpreter.cc` |
| `"Click Drag Pressure Diff Thresh"` / `"Factor"` / `"Min Slope"` | `10.0` / `1.20` / `2.22` | press, ratio, slope | `immediate_interpreter.cc` |
| `"Thumb Movement Factor"` / `"Thumb Speed Factor"` | `0.5` / `0.5` | factor | `immediate_interpreter.cc` |
| `"Thumb Evaluation Timeout"` / `"Thumb Click Prevention Timeout"` | `0.06` / `0.15` | s | `immediate_interpreter.cc` |
| `"Three Finger Click Enable"` / `"Zero Finger Click Enable"` / `"T5R2 Three Finger Click Enable"` | `true` / `false` / `false` | bool | `immediate_interpreter.cc` |
| `"Bottom Zone Size"` / `"Button Move Distance"` / `"Button Max Distance From Expected"` | `10.0` / `10.0` / `20.0` | mm | `immediate_interpreter.cc` |
| `"Button Evaluation Timeout"` / `"Button Finger Timeout"` | `0.05` / `0.03` | s | `immediate_interpreter.cc` |
| `"Button Right Click Zone Enable"` / `"Button Right Click Zone Size"` | `false` / `20.0` | bool, mm | `immediate_interpreter.cc` |
| `"Right Click Start Time Diff Thresh"` / `"Second Finger Age Thresh"` | `0.1` / `0.5` | s | `immediate_interpreter.cc` |
| `"Quick Acceleration Factor"` | `0.0` | factor | `immediate_interpreter.cc` |
| `"Wiggle Max Distance"` / `"Wiggle Timeout"` | `5.5` / `0.075` | mm, s | `click_wiggle_filter_interpreter.cc` |
| `"Wiggle Button Down Timeout"` / `"One Finger Click Wiggle Timeout"` | `0.25` / `0.2` | s | `click_wiggle_filter_interpreter.cc` |

#### F. Lookahead Queue & Drumroll Suppression (`src/lookahead_filter_interpreter.cc`)

When a user alternates two fingers rapidly ("drumrolling"), cheap capacitive controllers sometimes assign the *same* `tracking_id` to the newly landed finger, causing a giant single-frame teleport. `LookaheadFilterInterpreter` buffers incoming frames briefly and splits the tracking ID whenever velocity spikes above thresholds:

| C++ Member | Property String | Default | Unit | Role |
| :--- | :--- | :---: | :---: | :--- |
| `min_delay_` | `"Input Queue Delay"` | **`0.0`** | s | Base lookahead queue delay (0 ms default; adds latency only when triggered or overridden). |
| `max_delay_` | `"Input Queue Max Delay"` | **`0.017`** | s | Upper cap on lookahead buffering (~1 frame at 60 Hz = 17 ms). |
| `min_nonsuppress_speed_` | `"Input Queue Min Nonsuppression Speed"` | **`200.0`** | mm/s | Speed above which suppression bypasses. |
| `split_min_period_` | `"Min Interpolate Period"` | **`0.021`** | s | Gap `> 21 ms` triggers frame interpolation. |
| `drumroll_suppression_enable_` | `"Drumroll Suppression Enable"` | **`true`** | bool | Enables single-ID fast-alternation tracking-ID split. |
| `drumroll_speed_thresh_` | `"Drumroll Speed Thresh"` | **`400.0`** | mm/s | Instantaneous speed jump flagging a suspected drumroll. |
| `drumroll_max_speed_ratio_` | `"Drumroll Max Speed Change Factor"` | **`15.0`** | ratio | Speed-ratio multiplier confirming sudden discontinuity. |
| `quick_move_thresh_` | `"Quick Move Distance Thresh"` | **`3.0`** | mm | Distance threshold for fast intentional flick vs. drumroll. |
| `co_move_ratio_` | `"Drumroll Co Move Ratio"` | **`1.2`** | ratio | Ratio guarding against splitting when two fingers genuinely move together. |
| `suppress_immediate_tapdown_` | `"Suppress Immediate Tapdown"` | **`true`** | bool | Suppresses immediate tap-down callback until lookahead resolves. |
| `delay_on_possible_liftoff_` | `"Delay On Possible Liftoff"` | **`false`** | bool | Delays dispatch on sharp speed jump preceding liftoff. |
| `liftoff_speed_increase_threshold_` | `"Liftoff Speed Factor"` | **`5.0`** | ratio | Speed-increase factor marking possible liftoff jump. |

#### G. Remaining Signal-Conditioning Filters (Exact Verified Defaults)

* **Stationary Wiggle & Hysteresis (`src/stationary_wiggle_filter_interpreter.cc`)**: `"Stationary Wiggle Filter Enabled" = false`, **`"Finger Moving Energy" = 0.012`**, **`"Finger Moving Hysteresis" = 0.006`**. (In `immediate_interpreter.cc`: `"Max Stationary Move Speed" = 0.0`, `"Max Stationary Move Speed Hysteresis" = 0.0`, `"Max Stationary Move Suppress Distance" = 1.0`, `"Max Allowed Pressure Change Per Sec" = 800.0`, `"Max Hysteresis Pressure Per Sec" = 600.0`, `"Max Pressure Change Duration" = 0.016`, `"Max Finger Stationary Speed" = 0.0`.)
* **Box Filter (`src/box_filter_interpreter.cc`)**: `"Box Width" = 0.0` mm, `"Box Height" = 0.0` mm (disabled unless tuned per board).
* **Scaling (`src/scaling_filter_interpreter.cc`)**: `"Australian Scrolling" = false`, `"Invert Scrolling" = false`, `"Compute Surface Area from Pressure" = true`, `"Compute Surface Area from Touch Size for Haptic Pads" = false`, `"Pressure Calibration Slope" = 1.0`, `"Pressure Calibration Offset" = 0.0`, `"Pressure Minimum Threshold" = 0.0`, `"Filter Low Pressure" = false`, `"Mouse CPI" = 1000.0`.
* **Acceleration (`src/accel_filter_interpreter.cc`)**: `"Pointer Acceleration" = true`, `"Pointer Sensitivity" = 3`, `"Scroll Sensitivity" = 3` (1–5 scale), `"Point X/Y Out Scale" = 1.0`, **`"Scroll X/Y Out Scale" = 2.5`**, **`"Accel Min dt" = 0.003` s**, **`"Accel Max dt" = 0.050` s**, `"Smooth Accel" = false`.
* **Trend Classifying (`src/trend_classifying_filter_interpreter.cc`)**: `"Trend Classifying Filter Enabled" = true`, `"Trend Classifying 2nd-order Motion Enabled" = false`, `"Trend Classifying Min Num of Samples" = 6`, **`"Trend Classifying Z Threshold" = 2.5758293035489004`** ($z_{0.995}$, two-sided 99% confidence!).
* **Haptic Button Generator (`src/haptic_button_generator_filter_interpreter.cc`)**: `"Enable Haptic Button Generation" = false`, `"Haptic Button Sensitivity" = 3`, `"Custom Haptic Button Force Threshold Down" = 150.0`, `"Up" = 130.0` (force units), `"Haptic Complete Release Suppression Speed" = 200.0`, `"Dynamic Haptic Down Ratio" = 1.2`, `"Up Ratio" = 0.5`, `"Max Dynamic Up Force" = 350.0`.
* **Finger Merge (`src/finger_merge_filter_interpreter.cc`)**: `"Finger Merge Filter Enabled" = false`, `"Finger Merge Distance Thresh" = 140.0`, `"Maximum Pressure" = 83.0`, `"Min Pressure" = 51.0`, `"Minimum Touch Major" = 280.0`, `"Merged Finger Touch Major Thresh" = 380.0`, `"Touch Major Pressure Ratio" = 5.0`, `"Max Age" = 0.350` s.
* **Legacy v1-Only Filters**:
  * `SensorJumpFilterInterpreter`: `"Sensor Jump Filter Enable" = false`, non-move/move min `0.9` mm, max `7.5` mm, similar multiplier `0.9`, no-warp min `0.21` mm.
  * `SplitCorrectingFilterInterpreter`: `"Split Corrector Enabled" = false`, `"Split Merge Max Separation" = 17.0` mm, `"Split Merge Max Movement" = 3.0` mm, `"Merge Max Ratio" = sinf(DegToRad(19.0))` (`≈ 0.3256`).
  * `IirFilterInterpreter`: 2nd-order low-pass Butterworth coefficients `b0 = 0.0674552738890719`, `b1 = 0.134910547778144`, `b2 = 0.0674552738890719`, `b3 = 0.0`, `a1 = -1.1429805025399`, `a2 = 0.412801598096189`, `"IIR Distance Threshold" = 10` mm, `"Adjust IIR History On Warp" = false`.
* **Stuck Button Inhibitor (`src/stuck_button_inhibitor_filter_interpreter.cc`)**: Stateless-property safety filter (zero configurable properties) ensuring every physical/tap button-down is paired with a button-up if contacts abruptly vanish.
* **Timestamp Filter (`src/timestamp_filter_interpreter.cc`)**: `"Fake Timestamp Delta" = 0.0` s.

### 17.3.4 Android 14+ Touchpad Integration (`InputFlinger`)

Starting in Android 14, AOSP embeds `libgestures` directly inside `frameworks/native/services/inputflinger/reader/mapper/` (verified from [`TouchpadInputMapper.cpp`](https://github.com/GrapheneOS/platform_frameworks_native/blob/17-qpr2/services/inputflinger/reader/mapper/TouchpadInputMapper.cpp) and [`gestures/UncapturedGestureConverter.cpp`](https://github.com/GrapheneOS/platform_frameworks_native/blob/17-qpr2/services/inputflinger/reader/mapper/gestures/UncapturedGestureConverter.cpp)):

1. `TouchpadInputMapper` instantiates `NewGestureInterpreter()`, calls `Initialize(GESTURES_DEVCLASS_TOUCHPAD)`, registers `SetHardwareProperties`, `SetPropProvider`, `SetTimerProvider`, and `SetCallback`, and pushes each evdev sync batch via `PushHardwareState(&state)`.
2. Because `GestureInterpreter` exposes no dedicated reset API, `TouchpadInputMapper::resetGestureInterpreter` pushes a synthetic empty `HardwareState` (zero fingers, zero buttons) to flush in-flight gestures cleanly.
3. `UncapturedGestureConverter` synthesizes Android `MotionEvent` streams using `MotionClassification` and gesture axes so existing Android views/WebView/Chromium receive rich touchpad semantics without re-implementing palm rejection:

| `libgestures` `GestureType` | Android `MotionClassification` | Key `AMOTION_EVENT_AXIS_*` Populated |
| :--- | :--- | :--- |
| `kGestureTypeScroll` / `kGestureTypeFling` | `TWO_FINGER_SWIPE` | `AMOTION_EVENT_AXIS_GESTURE_SCROLL_X_DISTANCE` (`-dx`), `Y_DISTANCE` (`-dy`) |
| `kGestureTypeSwipe` (3-finger) & `kGestureTypeFourFingerSwipe` | `MULTI_FINGER_SWIPE` | `AMOTION_EVENT_AXIS_GESTURE_X_OFFSET` / `Y_OFFSET` (`[-1.0, 1.0]`), `AMOTION_EVENT_AXIS_GESTURE_SWIPE_FINGER_COUNT` (**axis `53`**) |
| `kGestureTypePinch` | `PINCH` | `AMOTION_EVENT_AXIS_GESTURE_PINCH_SCALE_FACTOR` (**axis `52`**; `1.0` at start/end, cleared to `0` on idle) |
| `kGestureTypeSwipeLift` / `FourFingerSwipeLift` | Resets to `NONE` | Clears `X_OFFSET`, `Y_OFFSET`, `SWIPE_FINGER_COUNT` to `0` |

---

## 17.4 Wayland & X11 Touch and Gesture Protocols

### 17.4.1 Wayland Core `wl_touch`

Verified directly against [`wayland.xml`](https://github.com/libsdl-org/SDL/blob/main/wayland-protocols/wayland.xml) (`<interface name="wl_touch" version="11">`; docs at [wayland.app/protocols/wayland](https://wayland.app/protocols/wayland)). Coordinates use Wayland's 24.8 signed fixed-point (`wl_fixed_t`, `fixed`) in **surface-local** logical units; `time` is a wrapping `uint` millisecond timestamp with undefined epoch.

| Kind | Name | Since | Exact Wire Signature | Normative Contract |
| :---: | :--- | :---: | :--- | :--- |
| Event | `down` | v1 | `down(serial: uint, time: uint, surface: wl_surface, id: int, x: fixed, y: fixed)` | New touch point `id` enters on `surface`. Implicitly grabs that `id` to `surface` until `up` or `cancel`. Guaranteed to precede first `shape`/`orientation` for `id`. |
| Event | `up` | v1 | `up(serial: uint, time: uint, id: int)` | Touch point `id` lifted; `id` may be reused by subsequent `down` events. |
| Event | `motion` | v1 | `motion(time: uint, id: int, x: fixed, y: fixed)` | Updates surface-local position of active touch `id`. |
| Event | `frame` | v1 | `frame()` | **Atomic multi-touch transaction boundary.** Groups all preceding `down`/`up`/`motion`/`shape`/`orientation` events since the previous `frame` into one simultaneous logical hardware scan. Ordering of `motion`, `shape`, and `orientation` *within* a single `frame` is **not guaranteed**. |
| Event | `cancel` | v1 | `cancel()` | **Global cancellation.** Sent when the compositor claims the touch stream for a global gesture (e.g., edge swipe, 3-finger overview). Cancels **ALL active touch points currently belonging to this client's surface** — no `id` argument exists! **No `frame` event is required after `cancel`.** IDs may be reused afterward. |
| Request | `release` | **v3** | `release()` *(destructor)* | Destroys the client's `wl_touch` object. |
| Event | `shape` | **v6** | `shape(id: int, major: fixed, minor: fixed)` | Contact ellipse `major` and `minor` axis lengths in surface-local coords, centered at `down`/`motion` `(x, y)`. Omitted if device lacks shape data. |
| Event | `orientation` | **v6** | `orientation(id: int, orientation: fixed)` | **Clockwise angle** of the contact's major axis relative to the **positive surface Y-axis**, normalized to **`[-180, +180]` degrees**. Some hardware reports only binary `0°`/`90°`. |

```mermaid
sequenceDiagram
    participant C as Wayland Compositor
    participant A as Client (wl_touch v6+)
    C->>A: down(serial, t0, surf, id=0, x0, y0)
    C->>A: shape(id=0, major, minor)
    C->>A: orientation(id=0, angle_cw_from_posY)
    C->>A: down(serial, t0, surf, id=1, x1, y1)
    C->>A: frame()  %% Client commits BOTH touches atomically
    C->>A: motion(t1, id=0, x0', y0')
    C->>A: motion(t1, id=1, x1', y1')
    C->>A: frame()
    alt Normal release
        C->>A: up(serial, t2, id=0)
        C->>A: frame()
    else Compositor steals global gesture
        C->>A: cancel()  %% Cancels BOTH id=0 AND id=1; NO frame() required!
    end
```

### 17.4.2 Wayland `pointer-gestures-unstable-v1` (`zwp_pointer_gestures_v1`, v3)

For **indirect touchpads**, compositors do not send `wl_touch`; instead they run `libinput` (or `libgestures`) internally and forward structured gestures bound to a `wl_pointer` ([wayland.app/protocols/pointer-gestures-unstable-v1](https://wayland.app/protocols/pointer-gestures-unstable-v1)). **Only one gesture (swipe, pinch, or hold) may be active on a given seat/pointer at a time.**

* **Manager `zwp_pointer_gestures_v1` requests**:
  * `get_swipe_gesture(id: new_id<zwp_pointer_gesture_swipe_v1>, pointer: wl_pointer)` *(v1)*
  * `get_pinch_gesture(id: new_id<zwp_pointer_gesture_pinch_v1>, pointer: wl_pointer)` *(v1)*
  * `release()` *(since v2)*
  * `get_hold_gesture(id: new_id<zwp_pointer_gesture_hold_v1>, pointer: wl_pointer)` *(since v3)*

| Interface | Events & Exact Wire Arguments | Semantics & Units |
| :--- | :--- | :--- |
| **`zwp_pointer_gesture_swipe_v1`** | `begin(serial: uint, time: uint, surface: wl_surface, fingers: uint)`<br/>`update(time: uint, dx: fixed, dy: fixed)`<br/>`end(serial: uint, time: uint, cancelled: int)` | Multi-finger touchpad swipe. `dx`/`dy` are relative surface-local logical deltas. `cancelled = 1` if cancelled (e.g., extra finger added / compositor grab), `0` on normal end. |
| **`zwp_pointer_gesture_pinch_v1`** | `begin(serial: uint, time: uint, surface: wl_surface, fingers: uint)`<br/>`update(time: uint, dx: fixed, dy: fixed, scale: fixed, rotation: fixed)`<br/>`end(serial: uint, time: uint, cancelled: int)` | **Mixed absolute/relative contract!**<br/>• `dx`, `dy`: **relative** logical translation since last event.<br/>• **`scale`**: **ABSOLUTE** ratio relative to `begin` (`1.0` = initial finger separation, `2.0` = doubled).<br/>• **`rotation`**: **RELATIVE** angle in **degrees clockwise** compared to the *previous* `begin` or `update`! |
| **`zwp_pointer_gesture_hold_v1`** *(since v3)* | `begin(serial: uint, time: uint, surface: wl_surface, fingers: uint)`<br/>`end(serial: uint, time: uint, cancelled: int)` | **Two-stage only (no `update` event).** Fires when fingers rest on touchpad without moving; primary purpose is **canceling kinetic (inertial) scrolling** in toolkits/browsers without triggering a click or scroll jump. |

### 17.4.3 Wayland `tablet-v2` (`zwp_tablet_tool_v2`, Stable v2)

Active styluses and drawing tablets use `tablet-v2.xml` ([wayland.app/protocols/tablet-v2](https://wayland.app/protocols/tablet-v2)), bound via `zwp_tablet_manager_v2::get_tablet_seat(wl_seat)` → `zwp_tablet_seat_v2` (emitting `tablet_added`, `tool_added`, `pad_added`):

* **Static tool descriptors** (sent once on announcement, terminated by `done()`):
  * `type`: `pen (0x140)`, `eraser (0x141)`, `brush (0x142)`, `pencil (0x143)`, `airbrush (0x144)`, `finger (0x145)`, `mouse (0x146)`, `lens (0x147)`.
  * `hardware_serial(hi: uint, lo: uint)` (64-bit unique stylus serial).
  * `hardware_id_wacom(hi: uint, lo: uint)` (e.g., Wacom Grip Pen `0x802`).
  * `capability`: `tilt (1)`, `pressure (2)`, `distance (3)`, `rotation (4)`, `slider (5)`, `wheel (6)`.
* **Dynamic tool events** (atomically committed by **`frame(time: uint)`** in milliseconds):

| Event | Arguments | Exact Range & Units |
| :--- | :--- | :--- |
| `proximity_in` / `proximity_out` | `(serial, tablet, surface)` / `()` | Stylus enters/leaves hover detection above `surface`. |
| `down` / `up` | `(serial)` / `()` | Logical surface contact (compositor may apply a minimum pressure threshold before sending `down`). |
| `motion` | `(x: fixed, y: fixed)` | Surface-local coordinates. |
| `pressure` | `(pressure: uint)` | **`[0, 65535]`** — *may be non-zero even outside logical `down`/`up` contact!* |
| `distance` | `(distance: uint)` | **`[0, 65535]`** (hover distance above digitizer). |
| `tilt` | `(tilt_x: fixed, tilt_y: fixed)` | Degrees relative to Z-axis; positive when top of stylus tilts toward `+X` / `+Y`. |
| `rotation` | `(degrees: fixed)` | Clockwise Z-axis twist in degrees. |
| `slider` | `(position: int)` | **`[-65535, 65535]`** (`0` = neutral center, e.g., Wacom Airbrush wheel). |
| `wheel` | `(degrees: fixed, clicks: int)` | Relative angular rotation and discrete detent clicks. |
| `button` | `(serial: uint, button: uint, state: uint)` | `released = 0`, `pressed = 1`. |
| `frame` | `(time: uint)` | Atomic commit barrier for all tool state changes in this packet. |

* Cursor request: `set_cursor(serial, surface, hotspot_x, hotspot_y)` (raises protocol error `role = 0` if `surface` already has another role).

### 17.4.4 X11 XInput 2.2+ Multi-Touch & XI 2.4 Gestures

Verified directly from [`XI2.h`](https://codebrowser.dev/gtk/include/X11/extensions/XI2.h.html), [`xorgproto/specs/XI2proto.txt`](https://github.com/rwiggins/xorgproto/blob/explicit-sync/specs/XI2proto.txt), [`libXi/include/X11/extensions/XInput2.h`](https://github.com/openbsd/xenocara/blob/master/lib/libXi/include/X11/extensions/XInput2.h), and [X.Org Multitouch Server Internals](https://www.x.org/Development/Documentation/Multitouch/).

#### `XI2.h` Constants Reference (XI 2.2, 2.3, 2.4)

| Category | Constant | Value | Introduced |
| :--- | :--- | :---: | :---: |
| **Event Types** | `XI_TouchBegin` / `XI_TouchUpdate` / `XI_TouchEnd` / `XI_TouchOwnership` | `18` / `19` / `20` / `21` | XI 2.2 |
| **Raw Touch Events** | `XI_RawTouchBegin` / `XI_RawTouchUpdate` / `XI_RawTouchEnd` | `22` / `23` / `24` | XI 2.2 |
| **Pointer Barriers** | `XI_BarrierHit` / `XI_BarrierLeave` | `25` / `26` | XI 2.3 |
| **Gesture Pinch** | `XI_GesturePinchBegin` / `Update` / `End` | `27` / `28` / `29` | XI 2.4 |
| **Gesture Swipe** | `XI_GestureSwipeBegin` / `Update` / `End` | `30` / `31` / `32` | XI 2.4 |
| **Device Classes** | `XITouchClass` / `XIGestureClass` | `8` / `9` | XI 2.2 / 2.4 |
| **Touch Modes** | `XIDirectTouch` (touchscreen) / `XIDependentTouch` (touchpad) | `1` / `2` | XI 2.2 |
| **Grab Modes** | `XIGrabModeSync` / `XIGrabModeAsync` / `XIGrabModeTouch` | `0` / `1` / `2` | XI 2.0 / 2.2 |
| **Grab Types** | `XIGrabtypeTouchBegin` / `GesturePinchBegin` / `GestureSwipeBegin` | `4` / `5` / `6` | XI 2.2 / 2.4 |
| **Allow Touch Modes** | `XIAcceptTouch` / `XIRejectTouch` | `6` / `7` | XI 2.2 |
| **Event Flags** | `XIPointerEmulated` *(on pointer `DeviceEvent`s)* | `1 << 16` (`0x10000`) | XI 2.1 / 2.2 |
| | `XITouchPendingEnd` *(on `TouchUpdate` while grabbed)* | `1 << 16` (`0x10000`) | XI 2.2 |
| | `XITouchEmulatingPointer` *(on `Touch*` events)* | `1 << 17` (`0x20000`) | XI 2.2 |
| | `XIGesturePinchEventCancelled` / `XIGestureSwipeEventCancelled` | `1 << 0` (`0x1`) | XI 2.4 |

#### Key `XInput2.h` Structs & Functions

```c
typedef struct {
    int           type;
    unsigned long serial;
    Bool          send_event;
    Display      *display;
    int           extension;
    int           evtype;      // XI_TouchOwnership (21)
    Time          time;
    int           deviceid;
    int           sourceid;
    unsigned int  touchid;     // Globally unique touch sequence ID
    Window        root, event, child;
    int           flags;
} XITouchOwnershipEvent;

int XIGrabTouchBegin(Display *display, int deviceid, Window grab_window,
                     int owner_events, XIEventMask *mask,
                     int num_modifiers, XIGrabModifiers *modifiers_inout);

int XIAllowTouchEvents(Display *display, int deviceid, unsigned int touchid,
                       Window grab_window, int event_mode); // XIAcceptTouch(6) | XIRejectTouch(7)
```

XI 2.4 adds `XIGesturePinchEvent` (`detail`, `root_x/y`, `event_x/y`, `delta_x/y`, `delta_unaccel_x/y`, `scale`, `delta_angle`, `flags`, `mods`, `group`) and `XIGestureSwipeEvent` (same minus `scale` and `delta_angle`), plus `XIGrabPinchGestureBegin` / `XIGrabSwipeGestureBegin`.

#### Synchronous Passive Grabs, Ownership State Machine & `XITouchPendingEnd`

Unlike mouse grabs (which freeze the entire pointer), XInput 2.2 solves global compositor/WM multi-touch gesture arbitration **per touch ID** without losing intermediate motion samples:

1. **Static Listener List at `XI_TouchBegin`**: The X server walks the window hierarchy from **root → sprite child** collecting passive grabs (`LISTENER_GRAB`, `LISTENER_POINTER_GRAB`), then stops at the first **child → root** regular event selection (`LISTENER_REGULAR`, `LISTENER_POINTER_REGULAR`). This list is frozen for the lifetime of `touchid`.
2. **Parallel vs. Deferred Delivery**:
   * The **first listener** is the initial **owner** (`LISTENER_IS_OWNER`).
   * Downstream clients that selected **`XI_TouchOwnership`** *in addition to* `TouchBegin`/`Update`/`End` receive live `XI_TouchBegin` and `XI_TouchUpdate` events **in parallel** while awaiting ownership (`LISTENER_AWAITING_OWNER`), allowing speculative rendering (e.g., scrolling preview).
   * Downstream clients that did **not** select `XI_TouchOwnership` wait in `LISTENER_AWAITING_BEGIN`; the server buffers the touch history and **replays the entire history** if every upstream owner calls `XIRejectTouch`.
3. **Owner Decision (`XIAllowTouchEvents`)**:
   * **`XIAcceptTouch (6)`**: The owner claims the touch exclusively; every downstream ownership-aware listener receives a synthetic `XI_TouchEnd` and sees no further events.
   * **`XIRejectTouch (7)`**: Ownership transfers to the next listener in the list (which receives `XI_TouchOwnership` if ownership-aware, or full replayed history if not).
4. **`XITouchPendingEnd` (`1 << 16`)**: If the user **physically lifts their finger** *while an upstream grabber has not yet decided*, the server must NOT finalize downstream listeners prematurely (since the grabber might reject and pass the completed tap downstream!). Instead, non-owner ownership-aware listeners receive an **`XI_TouchUpdate`** tagged with **`XITouchPendingEnd`**. Only when ownership is resolved do they receive the real `XI_TouchEnd`.

```mermaid
stateDiagram-v2
    [*] --> AWAITING_BEGIN : Downstream client<br/>(no XI_TouchOwnership mask)
    [*] --> AWAITING_OWNER : Downstream client<br/>(with XI_TouchOwnership mask)<br/>receives live TouchBegin/Update
    [*] --> IS_OWNER : Top listener at TouchBegin<br/>(gets TouchBegin [+ TouchOwnership])

    AWAITING_OWNER --> AWAITING_OWNER : Physical lift before decision<br/>-> TouchUpdate (XITouchPendingEnd)
    AWAITING_OWNER --> IS_OWNER : Upstream calls XIRejectTouch<br/>-> receives XI_TouchOwnership
    AWAITING_OWNER --> HAS_END : Upstream calls XIAcceptTouch<br/>-> receives synthetic XI_TouchEnd

    AWAITING_BEGIN --> IS_OWNER : All upstream reject<br/>-> full touch history replayed
    AWAITING_BEGIN --> HAS_END : Upstream accepts<br/>(client never saw touch!)

    IS_OWNER --> HAS_END : XIAcceptTouch + physical lift<br/>OR XIRejectTouch (ends for this client)
```

#### Pointer Emulation Rules (`XI2proto.txt` `[[multitouch-emulation]]`)

* **Device restriction**: Only **`XIDirectTouch` (`1`)** devices (touchscreens) emulate pointer events; **`XIDependentTouch` (`2`)** devices (touchpads) never perform XI2 touch-to-pointer emulation.
* **Single active emulator**: At most **one** touch sequence per device may emulate pointer events at a time (`XITouchEmulatingPointer = 1 << 17` on touch events; `XIPointerEmulated = 1 << 16` on resulting pointer `DeviceEvent`s).
* **Translation sequence**:
  * `TouchBegin` → pointer motion to touch `(x, y)` (with axis valuators) + **Button 1 Press**.
  * `TouchUpdate` → pointer motion (Button 1 set in protocol button state).
  * `TouchEnd` → pointer motion (if changed) + **Button 1 Release** (Button 1 still set in the event's pre-release mask).
* **Legacy passive pointer grab acceptance**: An emulated Button 1 press activating a pointer grab makes the grabbing client the **owner** of the touch sequence. The touch is deemed **accepted** if the grab is `Async` or if a `Sync` grab calls `AllowEvents(AsyncPointer / AsyncDevice)`; calling `ReplayPointer` **rejects** the touch and cascades it to the next listener.
* **Subtle selection shadowing gotcha**: Grab traversal evaluates root-to-child (touch grab beats pointer grab on the *same* window). Selection traversal evaluates child-to-root: if a **descendant child window selects pointer events** (e.g., a legacy Xt/Motif button) and does not select touch events, it captures the pointer-emulating touch as a pointer event and **blocks an ancestor window's `XI_TouchBegin` selection**!
* **Raw events (`XI_RawTouchBegin`/`Update`/`End`)**: Sent exclusively to **all root windows** containing both raw driver valuators (`axisvalues_raw`) and server-transformed valuators (`axisvalues`) in `FP3232` fixed point. Since **XI 2.1**, clients receive raw events **at all times, even while another client holds a grab** (unlike XI 2.0). Note that smooth-scroll legacy emulation sets `XIRawEmulated` on emulated raw events (`XI2proto.txt` L179).

---

## 17.5 Cross-Platform Synthesis Matrix & Engineering Gotchas

### 17.5.1 Cross-Platform Protocol Comparison Matrix

| Dimension | USB HID `0x0D` | Windows `WM_POINTER` / DM | ChromeOS / Android 14+ `libgestures` | Wayland (`wl_touch` / `pointer-gestures` / `tablet-v2`) | X11 XInput 2.2 / 2.4 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Firmware / OS Palm Rejection** | `0x47` `Touch Valid` / `Confidence` (`1`=valid, `0`=palm) | `POINTER_FLAG_CONFIDENCE` (`0x4000`); HLK clears within `≤ 50 ms` for `> 25 mm` slug; PTP Curtain/Supercurtain + 12 cm pen radius | `PalmClassifyingFilterInterpreter` (`200.0` pressure, `21.2 mm` width, `8/14 mm` edge ramp, fat-finger rescue) | Handled in compositor / `libinput` (suppressed or `wl_touch::cancel`) | Handled in driver (`xf86-input-libinput`); no per-event confidence bit in XI2 |
| **Multi-Touch Atomicity** | Parallel (1 packet) or Hybrid (`ContactCount = N`, then `0`, same `Scan Time`) | Shared `frameId` + `GetPointerFrameTouchInfo[History]` + `SkipPointerFrameMessages` | Whole-frame `HardwareState` (`FingerState[]` array) | Explicit **`wl_touch::frame()`** barrier (and `zwp_tablet_tool_v2::frame()`) | None (per-finger `XI_Touch*` events serialized sequentially with same `time`) |
| **Cancellation Scope** | Contact transitions `Confidence: 1 → 0` (Win11 24H2 allows re-entry) | **Per-pointer**: `POINTER_FLAG_CANCELED` (`0x8000`) + `WM_POINTERCAPTURECHANGED` | Per-finger `GESTURES_FINGER_PALM` or `kGestureTypeFling` stop | **`wl_touch::cancel()`**: **ALL active touches** on client's surface; per-gesture `cancelled=1` on swipe/pinch/hold | Per-touch `XI_TouchEnd` when upstream grab accepts (`XIAcceptTouch`); `XIGesture*EventCancelled` (`1 << 0`) |
| **Mouse / Pointer Emulation** | PTP boots/resets to Mouse (`0x52 = 0`) until host writes `3` | `DefWindowProc` promotes `PRIMARY`; `MI_WP_SIGNATURE` (`0xFF515700`), `0x80` = touch | Outputs `kGestureTypeMove` / `ButtonsChange` directly | Compositor does **not** mandate core pointer emulation for touch | First active `XIDirectTouch` sequence emulates motion + Button 1 (`XIPointerEmulated` / `XITouchEmulatingPointer`) |
| **Coalesced History** | Firmware buffers `≥ 100 ms` (HLK touchscreen) | `GetPointer*History` (`historyCount` reverse-chronological; invalidated on next msg) | Lookahead ring (`0..17 ms`), fling ring (`10` frames) | Every event arrives on Wayland socket (client batches per `wl_surface::frame`) | Every event on X11 wire; no coalescing inside `XI_TouchUpdate` |
| **Hardware Timestamps** | `Scan Time` (`0x56`): **`100 µs`**, 16-bit (`6.5536 s` wrap) | `PerformanceCount` (64-bit QPC calibrated by `Scan Time`); `dwTime` (ms) | `stime_t` (`double` seconds from kernel `evdev` `CLOCK_MONOTONIC`) | `time: uint` (ms, wrapping); optional `wp_tablet` / input-timestamps protocol for ns | `Time` (`CARD32` ms, wrapping X server time) |
| **Touchpad Gesture Delegation** | Raw contacts (`0x05` PTP TLC) | **`DirectManipulation`** COM (`MANUALUPDATE` + `GetContentTransform` + `ZoomToRect` reset) + Apr 2026 PTP APIs | Native `libgestures` stack → ChromeOS Ozone or Android `MotionClassification` + axes `52`/`53` | `zwp_pointer_gestures_v1` (`swipe`, `pinch`, `hold`) | XI 2.4 `XI_GesturePinch*` / `XI_GestureSwipe*` (no `hold` event) |
| **Pressure Range & Default** | Arbitrary logical min/max (`0x30`) | `0..1024` (**touch default `512`**, **pen default `0`**) | Calibrated float (`Slope`/`Offset`), `Tap Min Pressure = 25.0` | `wl_touch`: none in core; `tablet-v2`: **`0..65535`** (may be `> 0` out of contact) | Device valuator (`ABS_MT_PRESSURE` raw min/max via `XIValuatorClassInfo`) |
| **Contact Orientation Zero** | `X/Y Tilt` or `Azimuth`/`Altitude`/`Twist` | `0..359°` **CW from `+X`** (left-to-right) | Device-dependent (`evdev`) | **`[-180°, +180°]` CW from `+Y`** (surface downward axis!) | Device valuator (`ABS_MT_ORIENTATION`) |

### 17.5.2 Twelve High-Impact Specification Traps & Field Errata

1. **HID `0x47` (`Touch Valid` / `Confidence`) table inversion**: Microsoft Learn summary tables say *"set when too large to be a finger"*, but the real polarity is **`1` = valid finger, `0` = palm**. Reversing it suppresses every finger touch on Windows and Linux!
2. **HID `Scan Time` (`0x56`) unit & rollover**: Must be **`100 µs`** ticks in a 16-bit unsigned counter (`6.5536 s` rollover). Never diff raw `Scan Time` without modulo-`65536` wraparound arithmetic, and disregard the archived Win8 doc's 1-byte reference.
3. **Hybrid mode `Contact Count` (`0x54`) zeroing**: Only the **first** sub-packet of a Hybrid frame carries `Contact Count = N`; subsequent sub-packets carry `0` with **identical `Scan Time`**. Sending `N` on every sub-packet duplicates frames.
4. **`POINTER_TOUCH_INFO.pressure` (`512`) vs. `POINTER_PEN_INFO.pressure` (`0`)**: Always inspect `touchMask & TOUCH_MASK_PRESSURE` / `penMask & PEN_MASK_PRESSURE` before assuming non-zero touch pressure means hardware force sensing.
5. **`POINTER_FLAG_CANCELED` single-`L` & `CONFIDENCE` typo**: Final Windows SDK spells `CANCELED` with one `L`; `POINTER_FLAG_CONFIDENCE` is `0x00004000` (despite the extra zero on Microsoft Learn).
6. **`EnableMouseInPointer` once-per-process trap**: Any third-party DLL initializing a window or calling `EnableMouseInPointer` first locks the process mode permanently. Always check `IsMouseInPointerEnabled()`.
7. **`RegisterTouchWindow` kills `WM_GESTURE`**, and forgetting `CloseGestureInfoHandle` / `CloseTouchInputHandle` leaks handle memory on every gesture/frame.
8. **`DirectManipulation` virtual viewport double-`READY` & `scale == 0.0f`**: Calling `ZoomToRect(0, 0, w, h, FALSE)` on `READY` triggers a second synthetic `RUNNING → READY` cycle, and Windows can occasionally report `xform[0] == 0.0f` during malformed updates. Guard both (exactly as Chromium and Firefox do).
9. **WinRT `InteractionContext` inertia unit doc mismatch**: `ne-interactioncontext-inertia_parameter.md` erroneously labels all deceleration enums `degrees/ms²`; trust WinRT `GestureRecognizer` (`DIP/ms²` for translation/expansion, `degrees/ms²` for rotation) and verify empirical units when calling `SetInertiaParameterInteractionContext`.
10. **Wayland `wl_touch::cancel()` is global-to-client, with no trailing `frame()`**: Toolkits expecting a per-ID cancel (like Win32 `POINTER_FLAG_CANCELED` or W3C `pointercancel`) must synthesize individual `pointercancel` events for **every** currently active touch ID on that client's surface immediately upon receiving `cancel()`.
11. **Wayland `zwp_pointer_gesture_pinch_v1::update` mixes absolute `scale` with relative `rotation`**: Multiply cumulative zoom directly by `scale` (or divide `scale / prev_scale` for a per-frame delta, like Chromium does for DirectManipulation), while **summing** `rotation` deltas!
12. **Wayland vs. Windows orientation axis offset of `90°`**: `POINTER_TOUCH_INFO.orientation` is `0..359°` CW from **`+X`**, while `wl_touch::orientation` is `-180..+180°` CW from **`+Y`**. Convert explicitly (`angle_from_posY = angle_from_posX - 90°` normalized) when mapping to W3C Pointer Events `twist` or cross-platform recognizers.

---

## 17.6 Verified Primary References

### USB HID Digitizers (`0x0D`)
* USB-IF HID Usage Tables 1.7 (Jan 2026): https://www.usb.org/sites/default/files/hut1_7.pdf (overview: https://usb.org/document-library/hid-usage-tables-17; v1.6: https://www.usb.org/sites/default/files/hut1_6.pdf)
* Linux kernel `include/linux/hid.h` (`HID_DG_*` definitions): https://github.com/torvalds/linux/blob/master/include/linux/hid.h
* Microsoft Learn — Touchscreen Required HID Top-Level Collections: https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchscreen-required-hid-top-level-collections
* Microsoft Learn — Windows Precision Touchpad Collection: https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchpad-windows-precision-touchpad-collection
* Microsoft Learn — Touchpad Configuration Collection: https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchpad-configuration-collection
* Microsoft Learn — Supporting Usages in Digitizer Report Descriptors: https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/supporting-usages-in-digitizer-report-descriptors
* Microsoft Learn — Supporting Usages in Multitouch Digitizer Drivers (Win8): https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/supporting-usages-in-multitouch-digitizer-drivers-win8
* Microsoft Learn — Selecting Packet Reporting Modes in Multitouch Devices: https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/selecting-packet-reporting-modes-in-multitouch-devices
* Microsoft Learn — Touchscreen Packet Reporting Modes: https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchscreen-packet-reporting-modes
* Microsoft Learn — Selecting Packet Reporting Modes in Multitouch Drivers (Win7 legacy): https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/selecting-packet-reporting-modes-in-multitouch-drivers
* Microsoft Learn — Top-Level Collections Opened by Windows for System Use: https://learn.microsoft.com/en-us/windows-hardware/drivers/hid/top-level-collections-opened-by-windows-for-system-use
* Cross-checked HID `0x0D` usage table: https://www.usbzh.com/article/detail-983.html

### Windows Input Stack (`WM_POINTER`, `DirectManipulation`, WHCP/HLK, WinRT)
* HID Transport Overview (`hidclass.sys`/`hidparse.sys`): https://learn.microsoft.com/en-us/windows-hardware/drivers/hid/hid-transports
* `HidP_GetCollectionDescription`: https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/hidpddi/nf-hidpddi-hidp_getcollectiondescription
* Pointer Input Messages & Functions: https://learn.microsoft.com/en-us/windows/win32/inputmsg/messages | https://learn.microsoft.com/en-us/windows/win32/inputmsg/functions
* `POINTER_INFO`, `POINTER_TOUCH_INFO`, `POINTER_PEN_INFO`, `POINTER_INPUT_TYPE`:
  * https://learn.microsoft.com/en-us/windows/win32/api/winuser/ns-winuser-pointer_info
  * https://learn.microsoft.com/en-us/windows/win32/api/winuser/ns-winuser-pointer_touch_info
  * https://learn.microsoft.com/en-us/windows/win32/api/winuser/ns-winuser-pointer_pen_info
  * https://learn.microsoft.com/en-us/windows/win32/api/winuser/ne-winuser-tagpointer_input_type
* Pointer/Touch/Pen Constants:
  * https://learn.microsoft.com/en-us/windows/win32/inputmsg/pointer-flags-contants
  * https://learn.microsoft.com/en-us/windows/win32/inputmsg/touch-mask-constants
  * https://learn.microsoft.com/en-us/windows/win32/inputmsg/pen-flags-constants
  * https://learn.microsoft.com/en-us/windows/win32/inputmsg/pen-mask-constants
* History APIs:
  * https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getpointerinfohistory
  * https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getpointertouchinfohistory
  * https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getpointerframetouchinfo
  * https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getpointerframetouchinfohistory
* `EnableMouseInPointer` & `MI_WP_SIGNATURE`:
  * https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-enablemouseinpointer
  * https://learn.microsoft.com/en-us/windows/win32/tablet/system-events-and-mouse-messages
* Legacy `WM_TOUCH` & `WM_GESTURE`:
  * https://learn.microsoft.com/en-us/windows/win32/api/winuser/ns-winuser-touchinput
  * https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-registertouchwindow
  * https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-gettouchinputinfo
  * https://learn.microsoft.com/en-us/windows/win32/wintouch/architectural-overview
  * https://learn.microsoft.com/en-us/windows/win32/wintouch/wm-gesture
* `DirectManipulation`:
  * https://learn.microsoft.com/en-us/windows/win32/directmanipulation/direct-manipulation-portal
  * https://learn.microsoft.com/en-us/windows/win32/api/directmanipulation/nn-directmanipulation-idirectmanipulationmanager
  * https://learn.microsoft.com/en-us/windows/win32/api/directmanipulation/nn-directmanipulation-idirectmanipulationviewport
  * https://learn.microsoft.com/en-us/windows/win32/api/directmanipulation/ne-directmanipulation-directmanipulation_configuration
  * Chromium: https://github.com/chromium/chromium/blob/main/content/browser/renderer_host/direct_manipulation_helper_win.cc & https://github.com/chromium/chromium/blob/main/content/browser/renderer_host/direct_manipulation_event_handler_win.cc
  * Firefox: https://github.com/mozilla-firefox/firefox/blob/main/widget/windows/DirectManipulationOwner.cpp (Bugzilla: https://bugzilla.mozilla.org/show_bug.cgi?id=1568676)
* Precision Touchpad Win32 APIs (April 2026): https://learn.microsoft.com/en-us/windows/win32/input-precisiontouchpad/precision-touchpad-portal
* WHCP / HLK Requirements & PTP Tuning:
  * https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/display-touch
  * https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/five-point-minimum
  * https://learn.microsoft.com/en-us/windows-hardware/test/hlk/testref/20f7fc85-e206-432d-be66-668b0d37be26
  * https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/simultaneous-pen-and-touch-validation
  * https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchpad-tuning-guidelines
  * https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchpad-module-design-for-windows-hck-requirements
  * https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchpad-confidence-reporting
* WinRT / `InteractionContext` & Header Verification:
  * https://learn.microsoft.com/en-us/uwp/api/windows.ui.input.gesturerecognizer?view=winrt-28000
  * https://learn.microsoft.com/en-us/uwp/api/windows.ui.input.manipulationdelta?view=winrt-26100
  * https://github.com/MicrosoftDocs/winrt-api/blob/docs/windows.ui.input/gesturerecognizer_gesturerecognizer_1221375020.md
  * https://github.com/MicrosoftDocs/winrt-api/blob/docs/windows.ui.input/gesturerecognizer_inertiatranslationdeceleration.md
  * https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/interactioncontext/ne-interactioncontext-inertia_parameter.md
  * https://github.com/MicrosoftDocs/sdk-api/blob/docs/sdk-api-src/content/interactioncontext/nf-interactioncontext-setinertiaparameterinteractioncontext.md
  * https://github.com/LiberNT/LiberNT/blob/master/sdk/include/psdk/winuser.h

### ChromeOS `libgestures` & Android 14+ Touchpad Stack
* Upstream repo: https://chromium.googlesource.com/chromiumos/platform/gestures/+/HEAD/
* Upstream `docs/gesture_properties.md`: https://chromium.googlesource.com/chromiumos/platform/gestures/+/HEAD/docs/gesture_properties.md
* Verified AOSP mirror (upstream commit `b1640b40fe62f9ae9a991e8a4674ee9e991dbc99`): https://github.com/msft-mirror-aosp/platform.external.libchrome-gestures
* ChromeOS Input Stack docs: https://chromium.googlesource.com/chromiumos/docs/+/24b90a3c3352cf05c6e002c1bc5be0bcedb443c4/input_stack.md
* ChromeOS 130 `gesture_prop list`: https://qiita.com/htnk/items/20b32a395ee58b6906b2
* Android `InputFlinger` `TouchpadInputMapper.cpp`: https://github.com/GrapheneOS/platform_frameworks_native/blob/17-qpr2/services/inputflinger/reader/mapper/TouchpadInputMapper.cpp
* Android `UncapturedGestureConverter.cpp`: https://github.com/GrapheneOS/platform_frameworks_native/blob/17-qpr2/services/inputflinger/reader/mapper/gestures/UncapturedGestureConverter.cpp
* Android AOSP gesture axis commit: https://android.googlesource.com/platform/frameworks/native/+/9602328c9ac31fc7f0d58f040617c127b26b7601%5E2..9602328c9ac31fc7f0d58f040617c127b26b7601/

### Wayland & X11 Protocols
* Wayland core protocol (`wl_touch`): https://wayland.app/protocols/wayland | https://wayland.freedesktop.org/docs/html/apa.html | XML: https://github.com/libsdl-org/SDL/blob/main/wayland-protocols/wayland.xml
* Wayland `pointer-gestures-unstable-v1` (v3): https://wayland.app/protocols/pointer-gestures-unstable-v1
* Wayland `tablet-v2` (stable v2): https://wayland.app/protocols/tablet-v2
* X11 XInput2 (`XI2.h`, v2.0–2.4): https://codebrowser.dev/gtk/include/X11/extensions/XI2.h.html
* X.Org `XI2proto.txt` specification: https://github.com/rwiggins/xorgproto/blob/explicit-sync/specs/XI2proto.txt
* `libXi` `XInput2.h`: https://github.com/openbsd/xenocara/blob/master/lib/libXi/include/X11/extensions/XInput2.h
* X.Org Multitouch Server Internals: https://www.x.org/Development/Documentation/Multitouch/

---

**Navigation:** [← Ch. 08: Apple Darwin, IOKit, ProMotion, Haptics, AppKit & visionOS](08_apple_darwin_iokit_deep_internals.md) | [Master Index](../README.md) | [Ch. 10: W3C Touch Events (L1–L2) & Pointer Events (L1–L4) Specs →](../part_3_web_standards_and_css/10_w3c_touch_and_pointer_events_specs.md)
