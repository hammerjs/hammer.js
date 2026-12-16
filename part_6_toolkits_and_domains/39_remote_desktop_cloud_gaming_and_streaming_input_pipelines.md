<!-- Part 6 · Toolkits, Frameworks, Animations, ML & Domains | Chapter 39 | Internal Section Prefix: §40 -->
> **Part 6 · Toolkits, Frameworks, Animations, ML & Domains · Chapter 39** *(Internal section prefix: `§40`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 40: Remote Desktop, Cloud Gaming & Streaming Input Pipelines (WebRTC, RDP `RDPEI`, VNC/RFB, Moonlight/Sunshine & Chrome Remote Desktop)

> **Chapter Cross-References & Scope Boundary:**
> This chapter (Book Chapter 39, internal prefix `§40`) audits the **end-to-end networked input pipeline** for browser-based remote desktop, virtual desktop infrastructure (VDI), and cloud gaming clients. It covers **binary wire serialization, multi-touch vs. relative-mouse transport semantics over WebRTC / WebTransport / WebSocket / RDP / VNC / ENet, letterboxed video coordinate geometry, double-cursor and round-trip-time (RTT) feedback loops, host OS input injection constraints, and client-side gesture translation for remote hosts**.
>
> To avoid duplicating material already verified elsewhere in this knowledge base:
> - **Pointer Lock lifecycle, Fullscreen activation rules, CSS transform matrix inversion, and `getBoundingClientRect()` coordinate geometry** are established in **[Ch. 29 (§30)](../part_1_foundations/29_css_transforms_coordinate_geometry_and_pointer_lock.md)**; `§40.3` builds directly on them for `object-fit: contain` letterboxed `<video>` streams, `unadjustedMovement` + `Keyboard.lock()` remote capture, and `1000–8000 Hz` network rate limiting.
> - **Local OS touch-to-mouse promotion (`WM_POINTER*`, `MI_WP_SIGNATURE`, X11/Wayland), browser compatibility mouse synthesis, and local desktop mouse kinematics** are covered in **[Ch. 32 (§33)](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md)**; `§40.2` and `§40.4` focus specifically on **networked touch-to-mouse translation**, **double-slop / double-latency interference** with a remote host OS recognizer, and **remote stuck-contact recovery** across lossy links.
> - **Windows `WM_POINTER*` / `POINTER_TOUCH_INFO`, USB HID Page `0x0D`, and Linux `uinput` / `EV_ABS` fundamentals** are audited in **Ch. 09 (`§17`)**; this chapter audits how production streaming hosts invoke `SendInput`, `InjectTouchInput`, `InjectSyntheticPointerInput`, Windows Virtual HID Framework (VHF/UMDF2), Linux `/dev/uhid`, `/dev/uinput`, `libei`, and macOS `CGEventPost`.

---

### Source Provenance & Pinned Commits (Verified December 16, 2026)

| Repository / Specification | Pinned Commit SHA / Edition | Primary Files & Sections Verified |
| --- | --- | --- |
| `chromium/chromium` | `6e89e496bcd657a43dbb6b333e52a600e8e613d9` | `remoting/proto/{event.proto,coordinates.proto,control.proto}`, `remoting/protocol/{webrtc_transport.cc,webrtc_data_stream_adapter.cc,webrtc_connection_to_client.cc,fractional_input_filter.cc,input_event_tracker.cc}`, `remoting/host/{input_injector_win.cc,touch_injector_win.h,touch_injector_win.cc,input_injector_mac.cc,mouse_shape_pump.cc}`, `remoting/host/linux/{ei_input_injector.cc,ei_sender_session.cc}` |
| `FreeRDP/FreeRDP` | `ebdfe5cb753625b256a3e62c5baad64b424bc69f` | `include/freerdp/channels/rdpei.h`, `channels/rdpei/{rdpei_common.h,rdpei_common.c}`, `channels/rdpei/client/rdpei_main.c`, `channels/rdpei/server/rdpei_main.c` |
| Microsoft `[MS-RDPEI]` | Open Specifications (Rev. 2024–2026) | `§2.1` Transport (`Microsoft::Windows::RDS::Input`), `§2.2.3.1` `RDPINPUT_SC_READY_PDU`, `§2.2.3.2` `RDPINPUT_CS_READY_PDU`, `§2.2.3.3` `RDPINPUT_TOUCH_EVENT_PDU`, `§3.1.1.1` Touch Contact State Transitions |
| `novnc/noVNC` | `6f686ebc7c14b6009119d492778a7193d5f19c3d` | `core/rfb.js`, `core/input/gesturehandler.js`, `core/display.js` |
| IETF `RFC 6143` | March 2011 (Informational) | `§7.5.5` RFB `PointerEvent` wire format (8-bit button mask + wheel buttons 4–7) |
| `apache/guacamole-client` | `ec7a4b46903a1c0867c3ab9d7eccd6c8d58955a1` | `guacamole-common-js/src/main/webapp/modules/{Touch.js,Mouse.js,Client.js}`, `guacamole/src/main/frontend/src/app/client/directives/guacClient.js` |
| `LizardByte/Sunshine` | `9ddaadcd2dd2b30b16aa48191b992dfd44fe4bb2` | `src/input.cpp`, `src/stream.cpp`, `src/platform/{virtualhid_input.cpp,windows/input.cpp,linux/input/virtualhid.cpp,macos/input.cpp}` |
| `LizardByte/libvirtualhid` | `2830a61c3d945ee71a1fff97f971a1a107436887` | `src/platform/windows/{windows_backend.cpp,driver/libvirtualhid_umdf.cpp}`, `src/platform/linux/uhid_backend.cpp`, `src/platform/macos/macos_backend.cpp` |
| `moonlight-stream/moonlight-common-c` | `10f876bf14af75a18e43d4ff71c3724139b466a2` | `src/InputStream.c`, `src/ControlStream.c`, `src/Limelight-internal.h` |
| `mdn/browser-compat-data` | `e80a913af8b5a3b1ad126ec5ea1bc325d6d2dd30` | `api/{Keyboard,Element,WebTransport,RTCDataChannel}.json` |
| W3C Pointer Lock 2.0 | Working Draft (Feb 25, 2026) | `§2.2` `PointerLockOptions.unadjustedMovement`, `§2.4` Exit Pointer Lock |

---

## Table of Contents

- [40.1 End-to-End Streaming Input Architecture & Transport Layer Tradeoffs](#401-end-to-end-streaming-input-architecture--transport-layer-tradeoffs)
- [40.2 Live Protocol Source Audits: Chrome Remote Desktop, `[MS-RDPEI]`, noVNC, Apache Guacamole & Moonlight/Sunshine](#402-live-protocol-source-audits-chrome-remote-desktop-ms-rdpei-novnc-apache-guacamole--moonlightsunshine)
- [40.3 Coordinate Mapping Under Letterboxed Video, DPI Scaling & Pointer Lock (`unadjustedMovement`)](#403-coordinate-mapping-under-letterboxed-video-dpi-scaling--pointer-lock-unadjustedmovement)
- [40.4 Double-Cursor Hazards, RTT Feedback Loops & Touch-on-Remote-Desktop Ergonomics](#404-double-cursor-hazards-rtt-feedback-loops--touch-on-remote-desktop-ergonomics)
- [40.5 Standalone TypeScript Reference: `StreamingInputBridge`](#405-standalone-typescript-reference-streaminginputbridge)
- [40.6 Workaround Triage Matrix (`WST01`–`WST10`) & Verification Test Matrix (`TST01`–`TST10`)](#406-workaround-triage-matrix-wst01wst10--verification-test-matrix-tst01tst10)

---

## 40.1 End-to-End Streaming Input Architecture & Transport Layer Tradeoffs

A local web application closes the **hand-to-photon** loop inside a single machine (`~8–25 ms`). A remote desktop or cloud gaming client splits that loop across a lossy IP network: every pointer movement, touch contact, scroll tick, and key transition must be captured in the browser, normalized out of DOM layout space, serialized into compact frames, transported over a congestion-controlled link, injected into a remote OS kernel or compositor, rendered by the remote application, hardware-encoded into H.264/HEVC/AV1, transmitted back as video frames, decoded, and finally scanned out on the client display.

```mermaid
flowchart LR
    subgraph Client["Client Browser Pipeline"]
        DOM["DOM Input Capture\nPointerEvent / WheelEvent\nPointer Lock movementX,Y\nKeyboard.lock Escape"]
        COAL["Client Input Coalescer & Codec\nLetterbox Unscaling\nTouch-to-Mouse Translator\n120-250 Hz Delta Summing\n8-24 B Binary Framing"]
        DOM --> COAL
    end

    subgraph Net["Network Transport Layer"]
        REL["Reliable Ordered Channel\nRTCDataChannel ordered:true\nWebTransport Stream / ENet Reliable\nButtons, Keys, Rel-Deltas, Down/Up/Cancel"]
        UNREL["Unordered / Partial-Reliability Channel\nRTCDataChannel maxRetransmits:0\nWebTransport Datagrams / ENet Unreliable\nReplaceable Abs-Moves & Touch Moves + Seq"]
        TCP["TCP WebSocket Legacy\nSingle Ordered Byte Stream\nHoL Blocking on 1-2% Loss"]
    end

    subgraph Host["Remote Host Pipeline"]
        INJ["Host OS Input Injector\nWin: SendInput / InjectTouchInput / SyntheticPointer / VHF\nLinux: uinput / uhid / libei\nmacOS: CGEventPost"]
        APP["Remote OS Recognizer & App\nCursor / Game Camera / UI"]
        ENC["GPU Capture & Video Encoder\nH.264 / HEVC / AV1"]
        CUR["Out-of-Band Cursor Pump\nCursorShapeInfo + Hotspot"]
        INJ --> APP --> ENC
        APP --> CUR
    end

    COAL -->|"State transitions & deltas"| REL
    COAL -->|"Replaceable abs moves"| UNREL
    COAL -.->|"Fallback only"| TCP
    REL --> INJ
    UNREL --> INJ
    TCP -.-> INJ
    ENC -->|"RTP / WebRTC Video Track"| DEC["Client Video Decoder & Display\n1 RTT + Encode + Decode = 30-120 ms"]
    CUR -->|"Control DataChannel"| SPR["Client-Side Cursor Sprite\n0 ms Local Tracking"]
    DEC -.->|"Visual Feedback Loop"| DOM
```

### 40.1.1 The Ordered vs. Unordered / Unreliable Transport Trap

A recurring architectural mistake in browser streaming clients is copying game-engine UDP folklore ("always send input over an unordered, unreliable `RTCDataChannel` with `{ ordered: false, maxRetransmits: 0 }`") without distinguishing **idempotent state snapshots** from **stateful deltas and edge transitions**.

1. **Why relative mouse deltas (`movementX`, `movementY`) over unreliable channels cause permanent cursor/camera drift:**
   - Relative deltas are **non-idempotent differential updates**: if packet `seq=41` carrying `(dx=+180, dy=-40)` is dropped on a Wi-Fi burst, packet `seq=42` carrying `(dx=+4, dy=0)` cannot recover the missing `180` counts.
   - In a remote desktop operating in relative mode (or a 3D editor / FPS game with precision flicks), losing a `maxRetransmits: 0` delta permanently desynchronizes physical hand displacement from remote camera yaw/pitch, producing unpredictable "dead spots" during flick shots.
   - This is why `moonlight-common-c` explicitly keeps `LiSendMouseMoveEvent` on **`ENET_PACKET_FLAG_RELIABLE`** in [`src/InputStream.c:628-633`](https://github.com/moonlight-stream/moonlight-common-c/blob/10f876bf14af75a18e43d4ff71c3724139b466a2/src/InputStream.c#L628-L633) (`10f876bf14`), with an explicit `TODO` warning that unreliable sequenced mouse deltas would require a delayed reliable retransmission thread and drop-detection protocol updates to avoid drift.

2. **Why button/key/touch state transitions over unreliable/unordered channels cause stuck inputs:**
   - A `pointerdown` (`buttons: 1`) followed by a dropped `pointerup` (`buttons: 0`) leaves the remote OS holding the left mouse button down indefinitely — dragging desktop icons, firing weapons continuously, or locking modal menus.
   - Even with `maxRetransmits > 0` but `ordered: false`, packet reordering can deliver `pointerup(seq=11)` *before* `pointerdown(seq=10)`: the host releases an unpressed button and then presses it permanently!
   - Touch injection APIs (`InjectTouchInput`, `[MS-RDPEI]`, Linux `ABS_MT_SLOT`) are strict finite-state machines (`DOWN → UPDATE* → UP | CANCEL`): dropping a `TOUCH_POINT_START` causes all subsequent `MOVE` frames to fail or be ignored; dropping a `TOUCH_POINT_END` orphans the contact slot until a host timeout fires.

3. **Why sending high-frequency absolute pointer/touch moves over TCP WebSocket causes multi-hundred-ms HoL blocking:**
   - A WebSocket runs over a **single ordered TCP byte stream**. If a client sends absolute cursor or touch positions at `120–250 Hz` (`4–8 ms` spacing) and **one** TCP segment is lost on a `30 ms` RTT link with `1–2%` packet loss:
     - Standard TCP fast retransmit waits for 3 duplicate ACKs (`~1.5 RTT ≈ 45 ms`), or worse, hits a retransmission timeout (`RTO >= 200 ms` on Linux/Windows defaults when tail loss occurs).
     - During that stall, **25 to 50 newer absolute move packets** queue in the kernel receive buffer behind the single lost stale position. When the retransmission arrives, the OS dumps the entire stale burst into the input injector at once — creating classic **multi-hundred-ms freeze followed by violent rubber-banding**.
   - Worse still, when a single WebSocket multiplexes both input and video/framebuffer updates (as in standard **noVNC** and **Apache Guacamole** over WebSocket), a single dropped input or screen-tile TCP packet stalls the entire bidirectional stream.

### 40.1.2 Production Dual-Channel & Multi-Stream Transport Architectures

Production streaming stacks resolve the reliability-vs.-latency tension by matching transport semantics to message semantics:

| Transport Option | Browser Support (BCD `e80a913a`, Dec 2026) | Reliable Ordered Transitions | Replaceable Absolute Moves | HoL Isolation Across Modalities | Production Examples |
| --- | --- | --- | --- | --- | --- |
| **Dual WebRTC `RTCDataChannel` (SCTP over DTLS/UDP)** | Chrome 30+, Firefox 22+/62+, Safari 11+ (all engines) | Channel A: `{ ordered: true }` (default reliable) | Channel B: `{ ordered: false, maxRetransmits: 0 }` + monotonic `uint32 seq` | Separate SCTP streams avoid cross-channel HoL; beware single SCTP congestion window! | WebRTC cloud gaming (GeForce NOW, Xbox Cloud), custom VDI |
| **Single Reliable WebRTC `RTCDataChannel` + App-Level Send Queue** | All engines | `{ ordered: true }` (`maxRetransmits` unset) | Coalesced in app queue; drained only when `bufferedAmount === 0` | Separate `control` & `event` DataChannels | **Chrome Remote Desktop** (`webrtc_transport.cc:458-463`, `webrtc_data_stream_adapter.cc:96-123`) |
| **WebTransport (HTTP/3 QUIC Streams + Unreliable Datagrams)** | **Chrome 97+, Firefox 114+, Safari 26.4+ / iOS 26.4+** | Bidirectional/unidirectional QUIC stream per modality | `transport.datagrams.writable` (true zero-HoL UDP datagrams) | True QUIC stream independence — loss on touch stream never stalls keyboard stream | Next-gen browser cloud gaming & low-latency VDI (cross-browser as of Safari 26.4) |
| **Multi-Channel ENet over UDP (Native Clients)** | Native C/C++ (non-browser) | `ENET_PACKET_FLAG_RELIABLE` per device channel (`0x00`–`0x2F`) | `enetPacketFlags = 0` (unreliable sequenced) for touch/pen `MOVE`/`HOVER` | `0x30` (`48`) independent ENet channels (`KEYBOARD`, `MOUSE`, `PEN`, `TOUCH`, `GAMEPAD_BASE+i`, `SENSOR_BASE+i`) | **Moonlight / Sunshine** (`Limelight-internal.h:67-75`, `InputStream.c:1276-1334`) |
| **TCP WebSocket** | Universal | Inherently reliable/ordered | Must throttle client-side (`17 ms` in noVNC) to avoid queue bloat | None — single TCP byte stream suffers full HoL blocking | **noVNC** (`rfb.js:47`), **Apache Guacamole** (`Tunnel.js`) |

**Live-source verification of Chromium's WebRTC DataChannel discipline:**
- In [`remoting/protocol/webrtc_transport.cc:458-463`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/protocol/webrtc_transport.cc#L458-L463) (`6e89e496bc`), Chrome Remote Desktop creates both `control` and `event` DataChannels with a default-initialized `webrtc::DataChannelInit config;` — explicitly commenting *"We don't set maxRetransmits or maxRetransmitTime, so the channel is reliable."*
- Rather than blindly pushing high-rate events into SCTP's internal send buffer, [`remoting/protocol/webrtc_data_stream_adapter.cc:96-123`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/protocol/webrtc_data_stream_adapter.cc#L96-L123) maintains an application-level `pending_outgoing_messages_` queue and only calls `channel_->Send()` while **`channel_->buffered_amount() == 0`**, resuming via `OnBufferedAmountChange()` (`lines 171-177`). This prevents deep SCTP bufferbloat and allows application-layer coalescing under congestion.

**Rule of Thumb for Dual-Channel Browser Streaming Clients:**
1. **Reliable + Ordered Channel (`ordered: true`)**: Carries **all** state transitions (`pointerdown`, `pointerup`, `pointercancel`, button-mask changes, `keydown`/`keyup`, `wheel`, touch `DOWN`/`UP`/`CANCEL`, `releaseAll`, and heartbeat/RTT probes) **plus** summed **relative mouse deltas (`movementX`/`movementY`)** (paced at `120–250 Hz`).
2. **Unordered + Unreliable Channel (`ordered: false, maxRetransmits: 0` or WebTransport Datagrams)**: Carries **only** replaceable absolute coordinate updates (`MOUSE_ABS` moves without button changes, `TOUCH_MOVE` / `PEN_HOVER` updates) stamped with a monotonic `uint32 seq`. The host drops any unreliable packet whose `seq <= lastAppliedSeq` (using modular wrap-safe comparison `((int32_t)(seq - lastSeq)) <= 0`) and enforces a **host-side inactivity watchdog** (releasing all synthetic buttons/touches if no packet or heartbeat arrives within the session timeout).

---

## 40.2 Live Protocol Source Audits: Chrome Remote Desktop, `[MS-RDPEI]`, noVNC, Apache Guacamole & Moonlight/Sunshine

Every major remote-input stack encodes a distinct contract between client, wire protocol, and remote OS injector. The table below summarizes the five architectures audited verbatim from December 2026 upstream source:

| Protocol / Stack | Wire Codec & Transport | Native Multi-Touch Support | Coordinate Space | Mouse Move Pacing / Batching | Cursor Architecture | Verified Source Quirk / Caveat |
| --- | --- | --- | --- | --- | --- | --- |
| **Chrome Remote Desktop (`chromium/chromium`)** | Protobuf (`event.proto`, `control.proto`) over reliable WebRTC `RTCDataChannel` (`event` + `control`) | **Windows** (`InjectTouchInput`, max 10 contacts + `100 ms` keep-alive); **Linux `libei`: `NOTIMPLEMENTED()`** | `[0, 1]` `FractionalCoordinate` + `screen_id` (legacy DIP/px dropped in multi-stream) | App-level queue gated on `buffered_amount() == 0` | Out-of-band `CursorShapeInfo` (32-bit BGRA + hotspot + DPI) + `HostCursorPosition` | `EiSenderSession` divides `ei_device_scroll_delta` by `-12.0` to work around Mutter 12× overscroll (`ei_sender_session.cc:297-300`) |
| **RDP `[MS-RDPEI]` (`FreeRDP/FreeRDP`)** | Binary varint PDUs (`1/2/4/8 B` prefix-coded) over DVC `"Microsoft::Windows::RDS::Input"` | **Full multi-touch + multi-pen** (`V100`–`V300`, up to `64` contacts in FreeRDP, `256` max Win32) | Signed 32-bit remote desktop pixels (`INT32 x, y`) + signed 16-bit `contactRect` | Multi-frame PDU batching (`encodeTime` + `frameOffset`) | Separate RDP Pointer Update (`[MS-RDPBCGR]`) | Must re-emit all active contacts per frame; `rdpei_touch_end` emits `UPDATE` then `UP` (`client/rdpei_main.c:1193-1207`) |
| **noVNC / RFB (`novnc/noVNC`, RFC 6143)** | Fixed 6-byte `PointerEvent` (msg type `5`) over TCP WebSocket | **None** — 100% client-side touch-to-mouse gesture translation (`gesturehandler.js`) | Remote framebuffer pixels via `Display.absX/Y` (`x / scale + viewport.x`) | `MOUSE_MOVE_DELAY = 17 ms` (~59 Hz) + `WHEEL_STEP = 50 px` | `Cursor` pseudo-encoding sprite (ambiguous initial state on TightVNC) | `rfb.js:1447` sends `Control_L` key-up on *every* pinch `gesturemove`, even when no zoom threshold fired |
| **Apache Guacamole (`apache/guacamole-client`)** | Text length-prefixed instructions (`mouse`, `touch`) over WebSocket / HTTP tunnel | Optional native `touch` (`sendTouchState`) when backend supports RDP `RDPEI`; dual mouse emulators otherwise | Remote display pixels (`coord / display.getScale()`) | Immediate per-event send; `Mouse.Touchpad` velocity gain `1 + velocity` | Client software cursor (`display.moveCursor`), hidden on native touch | **Zero `touchcancel` listeners** in `Touch.js`, `Mouse.Touchpad`, or `Mouse.Touchscreen` — OS gesture interruption can orphan touches |
| **Moonlight / Sunshine (`LizardByte/Sunshine` + `libvirtualhid`)** | AES-GCM encrypted binary packets over 48-channel ENet UDP | **Full multi-touch + pen + gamepad touchpad** (`SS_TOUCH_MAGIC`, `SS_PEN_MAGIC`, `SS_CONTROLLER_TOUCH_MAGIC`) | Normalized `[0, 1]` netfloat → `65535` → monitor-local `touch_port` unscaling | Client: `1 ms` batching (`InputStream.c:37-38`); Server: `batch()` queue | Host-rendered or KMS/WGC cursor capture | **Verified bug** in `Sunshine/src/input.cpp:1890, 1893, 1930, 1950`: inverted `!__builtin_add_overflow` terminates server delta batching on non-overflow! |

---

### 40.2.1 Chrome Remote Desktop (`chromium/chromium`)

Chrome Remote Desktop (Chromoting) separates session control from input events over dedicated reliable WebRTC DataChannels (`control` and `event`, wired in [`remoting/protocol/webrtc_connection_to_client.cc:205-262`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/protocol/webrtc_connection_to_client.cc#L205-L262)).

#### Wire Protocol (`event.proto`, `coordinates.proto`, `control.proto`)
- **`MouseEvent`** ([`remoting/proto/event.proto:50-89`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/proto/event.proto#L50-L89)):
  - Supports 5 buttons (`BUTTON_LEFT = 1`, `BUTTON_MIDDLE = 2`, `BUTTON_RIGHT = 3`, `BUTTON_BACK = 4`, `BUTTON_FORWARD = 5`, `BUTTON_MAX = 6`) via `optional MouseButton button = 5` and `optional bool button_down = 6` (transition-based, not a bitmask).
  - Carries dual wheel representations: pixel deltas (`wheel_delta_x = 7`, `wheel_delta_y = 8`) **and** discrete wheel ticks (`wheel_ticks_x = 9`, `wheel_ticks_y = 10`).
  - Separates **relative motion** (`optional int32 delta_x = 11`, `optional int32 delta_y = 12` — populated only under Pointer Lock) from **absolute positioning** (`optional FractionalCoordinate fractional_coordinate = 13`, superseding legacy `int32 x = 1, y = 2`).
- **`FractionalCoordinate`** ([`remoting/proto/coordinates.proto:15-19`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/proto/coordinates.proto#L15-L19)):
  - Encodes `float x`, `float y` in `[0, 1]` scoped to an explicit `int64 screen_id` matching the latest `VideoLayout` message — eliminating multi-monitor DPI and origin-offset desyncs.
  - On the host, [`remoting/protocol/fractional_input_filter.cc:23-84`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/protocol/fractional_input_filter.cc#L23-L84) enforces two strict invariants: **(1)** absolute mouse/touch events lacking `fractional_coordinate` are **dropped** in multi-stream mode because legacy `(x, y)` lacks a `screen_id`, and **(2)** mouse events containing *both* `fractional_coordinate` and `delta_x`/`delta_y` are **dropped** (`lines 36-40`) because absolute and relative modes are mutually exclusive.
- **`TouchEvent` & `TouchEventPoint`** ([`remoting/proto/event.proto:101-154`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/proto/event.proto#L101-L154)):
  - `TouchEventPoint` carries `uint32 id = 1`, `float x = 2`, `float y = 3`, `float radius_x = 4`, `float radius_y = 5`, `float angle = 6` (degrees from y-axis), `float pressure = 7` (`[0.0, 1.0]`), and `FractionalCoordinate fractional_coordinate = 8`.
  - `TouchEvent::TouchEventType` defines `TOUCH_POINT_UNDEFINED = 0`, `TOUCH_POINT_START = 1`, `TOUCH_POINT_MOVE = 2`, `TOUCH_POINT_END = 3`, and `TOUCH_POINT_CANCEL = 4`. Crucially, the wire format sends **only changed touch points** (`lines 149-153`), shifting the burden of full-frame contact re-emission onto the Windows host injector.

#### Host-Side Injection & Stuck-Input Protection
- **Windows Touch Injection & the `100 ms` Keep-Alive Mandate** ([`remoting/host/touch_injector_win.h:68-135`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/host/touch_injector_win.h#L68-L135), [`remoting/host/touch_injector_win.cc:33-86, 183-184, 239-377`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/host/touch_injector_win.cc#L33-L86)):
  - Calls `InitializeTouchInjection(kMaxSimultaneousTouchCount /* 10 */, TOUCH_FEEDBACK_DEFAULT)`.
  - Scales `[0.0, 1.0]` pressure into Win32's `[0, 1024]` range (`kWindowsMaxTouchPressure = 1024`, `line 76`) and constructs `rcContact` from `(x ± radius_x, y ± radius_y)` (`lines 60-65`).
  - **Two critical Windows invariants**: **(1)** `AppendMapValuesToVector()` (`lines 40-47, 245, 293, 313, 335`) re-injects *every* unchanged currently-down finger as `POINTER_FLAG_INRANGE | POINTER_FLAG_INCONTACT | POINTER_FLAG_UPDATE` on every `InjectTouchInput()` call — without this, Windows cancels stationary fingers during one-finger-anchored pinch/zoom! **(2)** A repeating `keep_alive_timer_` running every **`kKeepAliveInterval = 100 ms`** (`touch_injector_win.h:75`, `touch_injector_win.cc:354-377`) re-injects stationary contacts because Win32 `InjectTouchInput` automatically terminates any injected touch point that receives no update for ~1 second (breaking long-press and press-and-hold!).
- **Windows Mouse Injection** ([`remoting/host/input_injector_win.cc:75-165, 464-483`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/host/input_injector_win.cc#L75-L165)):
  - Maps absolute coordinates across the entire virtual desktop via `SendInput` with `MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK` and `dx = (x * 65535) / (width - 1)`, `dy = (y * 65535) / (height - 1)` (`lines 89-92`).
  - Un-swaps left/right buttons if the remote host has `GetSystemMetrics(SM_SWAPBUTTON)` enabled (`lines 113-119`), and injects horizontal wheel with `MOUSEEVENTF_HWHEEL | MOUSEEVENTF_WHEEL` (`line 150`).
- **Linux Wayland `libei` & macOS `CGEventPost`**:
  - On modern Wayland hosts, [`remoting/host/linux/ei_input_injector.cc:185-246`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/host/linux/ei_input_injector.cc#L185-L246) routes mouse events to `EiSenderSession` (`ei_device_pointer_motion_absolute`, `ei_device_pointer_motion`, `ei_device_button_button`, `ei_device_scroll_delta` — dividing by `-12.0` at [`ei_sender_session.cc:297-300`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/host/linux/ei_sender_session.cc#L297-L300) to work around GNOME Mutter's 12× scroll interpretation bug), while **`EiInputInjector::InjectTouchEvent` remains `NOTIMPLEMENTED()`** (`line 245`) as of December 2026!
  - On macOS, [`remoting/host/input_injector_mac.cc:136-167`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/host/input_injector_mac.cc#L136-L167) injects via `CGEventPost(kCGSessionEventTap, ...)`.
- **Stuck-State Cleanup (`InputEventTracker`)**: [`remoting/protocol/input_event_tracker.cc:55-158`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/protocol/input_event_tracker.cc#L55-L158) tracks every active key, mouse button bit, and `touch_point_ids_` set; `ReleaseAll()` synthesizes `key_up`, `button_down = false`, and a batched `TouchEvent::TOUCH_POINT_CANCEL` for every tracked touch ID on focus loss or disconnection.

---

### 40.2.2 Microsoft `[MS-RDPEI]` & FreeRDP (`FreeRDP/FreeRDP`)

The **Remote Desktop Protocol: Input Virtual Channel Extension (`[MS-RDPEI]`)** is the industry standard for native multi-touch and stylus remoting over RDP. It operates over an `[MS-RDPEDYC]` Dynamic Virtual Channel named **`"Microsoft::Windows::RDS::Input"`** (`[MS-RDPEI] §2.1`; [`include/freerdp/channels/rdpei.h:43`](https://github.com/FreeRDP/FreeRDP/blob/ebdfe5cb753625b256a3e62c5baad64b424bc69f/include/freerdp/channels/rdpei.h#L43)). Per `[MS-RDPEI] §2.1`, clients SHOULD NOT open this DVC unless a touch/pen digitizer is present.

#### Wire PDUs, Versioning & Variable-Length Integer Coding
Every PDU begins with a 6-byte `RDPINPUT_HEADER` (`UINT16 eventId`, `UINT32 pduLength`; `RDPINPUT_HEADER_LENGTH = 6`, [`rdpei.h:32`](https://github.com/FreeRDP/FreeRDP/blob/ebdfe5cb753625b256a3e62c5baad64b424bc69f/include/freerdp/channels/rdpei.h#L32)):

| `eventId` Constant | Wire Opcode | Direction | Payload & Protocol Role (Verified in [`rdpei_common.h:31-40`](https://github.com/FreeRDP/FreeRDP/blob/ebdfe5cb753625b256a3e62c5baad64b424bc69f/channels/rdpei/rdpei_common.h#L31-L40)) |
| --- | --- | --- | --- |
| `EVENTID_SC_READY` | `0x0001` | Server → Client | `protocolVersion` (`V100=0x00010000`, `V101=0x00010001`, `V200=0x00020000` adds pen, `V300=0x00030000` adds `supportedFeatures`) + optional `SC_READY_MULTIPEN_INJECTION_SUPPORTED` (`0x0001`, up to 4 simultaneous pens). |
| `EVENTID_CS_READY` | `0x0002` | Client → Server | `flags` (`SHOW_TOUCH_VISUALS=0x1`, `DISABLE_TIMESTAMP_INJECTION=0x2`, `ENABLE_MULTIPEN_INJECTION=0x4`), `protocolVersion` (4 B), `maxTouchContacts` (2 B; FreeRDP sets `MAX_CONTACTS = 64` at [`client/rdpei_main.c:68, 1511`](https://github.com/FreeRDP/FreeRDP/blob/ebdfe5cb753625b256a3e62c5baad64b424bc69f/channels/rdpei/client/rdpei_main.c#L68)). |
| `EVENTID_TOUCH` | `0x0003` | Client → Server | Varint `encodeTime` (elapsed ms since oldest frame), varint `frameCount`, followed by `RDPINPUT_TOUCH_FRAME[]` (`contactCount`, `frameOffset`, `RDPINPUT_CONTACT_DATA[]`). |
| `EVENTID_SUSPEND_TOUCH` | `0x0004` | Server → Client | Instructs client to halt touch PDU transmission (e.g., session lock / UAC desktop switch). |
| `EVENTID_RESUME_TOUCH` | `0x0005` | Server → Client | Resumes touch frame transmission. |
| `EVENTID_DISMISS_HOVERING_CONTACT` | `0x0006` | Client → Server | Dismisses a single hovering touch contact (`contactId`). |
| `EVENTID_PEN` | `0x0008` | Client → Server | `V200+` pen frames (`deviceId`, `fieldsPresent`, `x`, `y`, `contactFlags`, `penFlags` barrel/eraser/inverted, `rotation [0-359]`, `pressure [0-1024]`, `tiltX/tiltY [-90, 90]`). |

To minimize bandwidth without generic compression overhead, `[MS-RDPEI]` packs coordinates and flags with **prefix-encoded variable-length integers** (verified in [`channels/rdpei/rdpei_common.c:65-156`](https://github.com/FreeRDP/FreeRDP/blob/ebdfe5cb753625b256a3e62c5baad64b424bc69f/channels/rdpei/rdpei_common.c#L65-L156)):
- `TWO_BYTE_UNSIGNED_INTEGER`: MSB `0` → 1 byte (`0..127`), MSB `1` → 2 bytes (`0..32767`).
- `TWO_BYTE_SIGNED_INTEGER`: bit 7 = continuation, bit 6 (`0x40`) = sign, bits `5..0` (+ optional byte 2) = magnitude (`±16383`).
- `FOUR_BYTE_*` / `EIGHT_BYTE_*`: top 2–3 bits select byte length (`1–4` or `1–8` bytes).

#### `RDPINPUT_CONTACT_DATA` & Strict Contact State Machine
Verified in [`include/freerdp/channels/rdpei.h:63-121`](https://github.com/FreeRDP/FreeRDP/blob/ebdfe5cb753625b256a3e62c5baad64b424bc69f/include/freerdp/channels/rdpei.h#L63-L121), [`channels/rdpei/client/rdpei_main.c:660-703`](https://github.com/FreeRDP/FreeRDP/blob/ebdfe5cb753625b256a3e62c5baad64b424bc69f/channels/rdpei/client/rdpei_main.c#L660-L703), and [`channels/rdpei/server/rdpei_main.c:422-466`](https://github.com/FreeRDP/FreeRDP/blob/ebdfe5cb753625b256a3e62c5baad64b424bc69f/channels/rdpei/server/rdpei_main.c#L422-L466):
- **Fields**: `UINT8 contactId`, `fieldsPresent` (`CONTACT_DATA_CONTACTRECT_PRESENT = 0x0001`, `ORIENTATION_PRESENT = 0x0002` `[0..359°]`, `PRESSURE_PRESENT = 0x0004` `[0..1024]`), signed `INT32 x, y`, `contactFlags`, and optional `contactRect{Left,Top,Right,Bottom}`, `orientation`, `pressure`.
- **Contact Flags**: `DOWN = 0x0001`, `UPDATE = 0x0002`, `UP = 0x0004`, `INRANGE = 0x0008`, `INCONTACT = 0x0010`, `CANCELED = 0x0020`.
- **Only 8 flag combinations are legal** (`[MS-RDPEI] §3.1.1.1`, `rdpei.h:76-89`):
  - Active touch: `DOWN | INRANGE | INCONTACT`, `UPDATE | INRANGE | INCONTACT`
  - Hovering touch: `UPDATE | INRANGE`, `UP | INRANGE`
  - Termination: `UP`, `UP | CANCELED`, `UPDATE`, `UPDATE | CANCELED`
- **Two subtle FreeRDP implementation details that prevent host injection failures**:
  1. **Full active-set re-emission** ([`client/rdpei_main.c:160-200`](https://github.com/FreeRDP/FreeRDP/blob/ebdfe5cb753625b256a3e62c5baad64b424bc69f/channels/rdpei/client/rdpei_main.c#L160-L200)): `rdpei_add_frame()` includes *every* active contact in every frame, automatically demoting unchanged `DOWN` contacts to `UPDATE | INRANGE | INCONTACT` on the next frame and clearing `active = FALSE` after `UP`.
  2. **Two-phase lift** ([`client/rdpei_main.c:1193-1207`](https://github.com/FreeRDP/FreeRDP/blob/ebdfe5cb753625b256a3e62c5baad64b424bc69f/channels/rdpei/client/rdpei_main.c#L1193-L1207)): `rdpei_touch_end()` first dispatches `UPDATE | INRANGE | INCONTACT` at the lift coordinate `(x, y)` and *immediately* follows it with `RDPINPUT_CONTACT_FLAG_UP`, ensuring the final displacement delta is registered by Windows gesture recognizers before pointer-up!
  3. **Strict server state gating** ([`server/rdpei_main.c:772-803`](https://github.com/FreeRDP/FreeRDP/blob/ebdfe5cb753625b256a3e62c5baad64b424bc69f/channels/rdpei/server/rdpei_main.c#L772-L803)): Any `EVENTID_TOUCH` or `EVENTID_PEN` arriving before `EVENTID_CS_READY` completes (or while suspended) is silently ignored.

#### Native `[MS-RDPEI]` Redirection vs. Client-Side Gesture-to-Mouse Emulation
If the remote OS does not open `"Microsoft::Windows::RDS::Input"` (e.g., Windows 7 / Server 2008 R2, legacy xrdp builds, or policy-disabled touch redirection), the server never sends `EVENTID_SC_READY` (`[MS-RDPEI] §3.2.5.1`). A resilient client **must negotiate dynamically**:
- **When `SC_READY` arrives**: Switch to **native touch passthrough** (zero client-side slop, zero client-side scroll/pinch synthesis) so the remote Windows compositor handles pinch-zoom, inertia, ink, and multi-touch natively.
- **When `SC_READY` is absent (or `EVENTID_SUSPEND_TOUCH` is active)**: Fall back automatically to a **client-side touch-to-mouse translator** emitting standard `[MS-RDPBCGR]` Fast-Path mouse/wheel events (`PTRFLAGS_MOVE`, `PTRFLAGS_BUTTON1/2`, `PTRFLAGS_WHEEL`).

---

### 40.2.3 noVNC / RFB (`novnc/noVNC`)

The **RFB (Remote Framebuffer) Protocol (`RFC 6143 §7.5.5`)** has **no native multi-touch message**. Its client-to-server `PointerEvent` message (type `5`) is a fixed 6-byte frame: `[u8 type=5, u8 buttonMask, u16be x, u16be y]` (verified in [`core/rfb.js:3127-3140`](https://github.com/novnc/noVNC/blob/6f686ebc7c14b6009119d492778a7193d5f19c3d/core/rfb.js#L3127-L3140), with an optional `extendedPointerEvent` at `line 3142` for extended buttons `> 7`). Scroll wheels are encoded as instantaneous button-press/button-release pairs on bits `3–6` (RFB buttons `4–7`): `0x08` (wheel up), `0x10` (wheel down), `0x20` (wheel left), and `0x40` (wheel right).

Because RFB only speaks mouse and keyboard, `noVNC` implements a complete client-side **touch-to-RFB-mouse** pipeline across [`core/input/gesturehandler.js`](https://github.com/novnc/noVNC/blob/6f686ebc7c14b6009119d492778a7193d5f19c3d/core/input/gesturehandler.js) and [`core/rfb.js`](https://github.com/novnc/noVNC/blob/6f686ebc7c14b6009119d492778a7193d5f19c3d/core/rfb.js):

1. **Bitmask Gesture State Elimination (`gesturehandler.js:10-35, 112-433`)**:
   - Starts with `GH_INITSTATE = 127` (all 7 candidate gesture bits set: `GH_ONETAP=1`, `GH_TWOTAP=2`, `GH_THREETAP=4`, `GH_DRAG=8`, `GH_LONGPRESS=16`, `GH_TWODRAG=32`, `GH_PINCH=64`) and eliminates impossible candidates until `(_state & (_state - 1)) === 0` (exactly one bit remaining, `line 358`).
   - Exact thresholds (`lines 21-34`): `GH_MOVE_THRESHOLD = 50 px`, `GH_ANGLE_THRESHOLD = 90°`, `GH_MULTITOUCH_TIMEOUT = 250 ms`, `GH_TAP_TIMEOUT = 1000 ms`, `GH_LONGPRESS_TIMEOUT = 1000 ms`, `GH_TWOTOUCH_TIMEOUT = 50 ms`.
   - **Pinch vs. Two-Finger Drag disambiguation (`lines 207-240, 408-433`)**: Once both touches exceed `50 px`, if the angle between their displacement vectors exceeds `90°`, `GH_TWODRAG` is cleared (leaving `GH_PINCH`); otherwise `GH_PINCH` is cleared (leaving `GH_TWODRAG`). If only one finger moves past `50 px`, a `50 ms` timer (`_twoTouchTimeout`) breaks the tie by comparing average centroid translation against inter-finger distance change (`avgMoveV < deltaTouchDistance && avgMoveH < deltaTouchDistance` → `GH_PINCH`).
2. **Exact RFB Mapping (`core/rfb.js:47-58, 1295-1491`)**:
   - **1-finger tap (`onetap`)** → RFB left click `0x1` → `0x0` (`line 1335`).
   - **2-finger tap (`twotap`)** → RFB right click `0x4` → `0x0` (`line 1338`).
   - **3-finger tap (`threetap`)** → RFB middle click `0x2` → `0x0` (`line 1341`).
   - **1-finger drag (`drag`)** → left-button hold `0x1` + move + release `0x0` (`lines 1343-1352, 1460-1467`) — or local viewport pan when `this.dragViewport === true`.
   - **Long-press (`longpress`, `1000 ms`)** → RFB right-button press `0x4` (allowing right-drag until release `0x0`, `lines 1353-1364, 1468-1487`).
   - **2-finger drag (`twodrag`)** → emits discrete RFB wheel button pulses every `GESTURE_SCRLSENS = 50 px`: `0x8` (up), `0x10` (down), `0x20` (left), `0x40` (right), each followed immediately by `0x0` (`lines 1407-1427`).
   - **Pinch (`pinch`)** → synthesizes `Control_L` key-down (`KeyTable.XK_Control_L`), emits `0x8` (zoom in) or `0x10` (zoom out) every `GESTURE_ZOOMSENS = 75 px`, and releases `Control_L` (`lines 1428-1448`). *(Audit note: `line 1447` executes `_handleKeyEvent(KeyTable.XK_Control_L, "ControlLeft", false)` outside the `if (Math.abs(...) > GESTURE_ZOOMSENS)` block, sending redundant `ControlLeft` key-up packets on every sub-threshold pinch move!)*
   - **Double-Tap Coordinate Snapping (`_handleTapEvent`, `rfb.js:1295-1324`)**: Desktop OSes reject double-clicks if two clicks land more than `~4 px` apart (`SM_CXDOUBLECLK`). Human fingers jitter `10–35 px` between taps. `noVNC` caches the first tap and, if a second tap of the same type arrives within `DOUBLE_TAP_TIMEOUT = 1000 ms` and `DOUBLE_TAP_THRESHOLD = 50 px`, **snaps the second tap to the exact `(clientX, clientY)` of the first tap**!
   - **TCP Move Pacing & Letterbox Scaling**: Mouse moves are throttled to `MOUSE_MOVE_DELAY = 17 ms` (`rfb.js:47`), and [`core/display.js:175-187, 432-472`](https://github.com/novnc/noVNC/blob/6f686ebc7c14b6009119d492778a7193d5f19c3d/core/display.js#L175-L187) scales the `<canvas>` CSS width/height (`autoscale()`) to preserve framebuffer aspect ratio, inverting canvas coordinates via `absX(x) = toSigned32bit(x / this._scale + this._viewportLoc.x)`.

---

### 40.2.4 Apache Guacamole (`apache/guacamole-client`)

Apache Guacamole is unique among web remote-desktop clients because it implements **three distinct touchscreen strategies** side by side: native multi-touch passthrough (`Touch.js`), **Absolute Direct Touch-to-Mouse** (`Mouse.Touchscreen`), and **Relative Trackpad Emulation** (`Mouse.Touchpad`).

1. **Native Touch Redirection (`Touch.js:115-251`, `Client.js:433-452`)**:
   - [`Touch.js:115-162`](https://github.com/apache/guacamole-client/blob/ec7a4b46903a1c0867c3ab9d7eccd6c8d58955a1/guacamole-common-js/src/main/webapp/modules/Touch.js#L115-L162) wraps browser `Touch.identifier` values through an `IntegerPool` (`mapIdentifier` / `unmapIdentifier`). As the source comment explains, browsers do not guarantee small sequential touch IDs (WebKit and Chromium can emit large or negative integers that overflow remote RDP `RDPEI` or `uinput` contact tables).
   - `sendTouchState()` ([`Client.js:433-452`](https://github.com/apache/guacamole-client/blob/ec7a4b46903a1c0867c3ab9d7eccd6c8d58955a1/guacamole-common-js/src/main/webapp/modules/Client.js#L433-L452)) divides coordinates by `display.getScale()` and emits the Guacamole protocol instruction: `touch(id, floor(x), floor(y), floor(radiusX), floor(radiusY), angle, force)`, encoding touch start/move as `force = changedTouch.force || 1.0` and lift as `force = 0.0` (`Touch.js:181, 242`). Note that `Touch.js:187` dispatches `'touchmove'` even inside the `touchstart` handler, relying on `id` appearance + `force > 0` to signal contact birth.
   - In [`guacClient.js:361-377`](https://github.com/apache/guacamole-client/blob/ec7a4b46903a1c0867c3ab9d7eccd6c8d58955a1/guacamole/src/main/frontend/src/app/client/directives/guacClient.js#L361-L377), native touch explicitly calls `display.showCursor(false)` to prevent a phantom cursor from sticking under the user's finger.
2. **Relative Trackpad Emulation (`Guacamole.Mouse.Touchpad`, [`Mouse.js:852-1068`](https://github.com/apache/guacamole-client/blob/ec7a4b46903a1c0867c3ab9d7eccd6c8d58955a1/guacamole-common-js/src/main/webapp/modules/Mouse.js#L852-L1068))**:
   - Solves **finger occlusion of tiny remote desktop targets** (e.g., `12×12 px` Windows close buttons, scrollbars, and resize borders) by treating the entire viewport as a relative laptop trackpad steering a visible software cursor (`display.showCursor(true)` in `guacClient.js:322`).
   - Computes Manhattan pointer velocity `velocity = pixels_moved / dt` and applies acceleration `scale = 1 + velocity`, updating `position.x += delta_x * scale` clamped to `[0, offsetWidth - 1]` (`Mouse.js:1020-1033`).
   - Maps `1`-finger tap → `left`, `2`-finger tap → `right`, `3`-finger tap → `middle` (`clickTimingThreshold = 250 ms`, `clickMoveThreshold = 10 * dpr`, `lines 885-914`).
   - **Tap-and-drag via delayed release (`lines 946-985`)**: On a qualifying tap `touchend`, Guacamole presses the button immediately and delays `release` by `250 ms` (`click_release_timeout`). If the user touches down again within `250 ms`, `touchstart` cancels the release timer — seamlessly turning tap-then-drag into a held left-drag!
   - Maps 2-finger vertical drag into wheel `up`/`down` clicks every `scrollThreshold = 20 * dpr` (`lines 877, 1045-1064`).
3. **Absolute Direct Touch-to-Mouse (`Guacamole.Mouse.Touchscreen`, [`Mouse.js:1098-1330`](https://github.com/apache/guacamole-client/blob/ec7a4b46903a1c0867c3ab9d7eccd6c8d58955a1/guacamole-common-js/src/main/webapp/modules/Mouse.js#L1098-L1330))**:
   - Single-finger tap (`< 16 * dpr`) moves the cursor to the tap location and clicks `LEFT` (with the same `250 ms` tap-and-drag release delay, `lines 1252-1271`); stationary hold for `longPressThreshold = 500 ms` emits a `RIGHT` click (`lines 1186, 1292-1297`). Any multi-touch (`e.touches.length !== 1`) aborts via `end_gesture()` so the browser/viewport can handle local pinch-zoom.
4. **Verified Gap — Missing `touchcancel` Handling**:
   - Across `Touch.js`, `Mouse.Touchpad`, and `Mouse.Touchscreen` (`ec7a4b4690`), there are **zero `touchcancel` listeners**. If iOS/Android interrupts an active touch (Edge swipe, notification shade, palm rejection, incoming call), `guacTouch.touches[id]` and held drag states remain active until the user touches again or the session resets.

---

### 40.2.5 Moonlight / Sunshine (`LizardByte/Sunshine`, `LizardByte/libvirtualhid` & `moonlight-common-c`)

Moonlight (client) and Sunshine (host) represent the state of the art for low-latency **cloud gaming and desktop streaming**, running encrypted binary input packets over a **48-channel ENet UDP control stream** (`CTRL_CHANNEL_COUNT = 0x30`, [`Limelight-internal.h:67-75`](https://github.com/moonlight-stream/moonlight-common-c/blob/10f876bf14af75a18e43d4ff71c3724139b466a2/src/Limelight-internal.h#L67-L75)):

- **Dedicated Per-Modality ENet Channels**: `CTRL_CHANNEL_GENERIC (0x00)`, `URGENT (0x01)` (IDR/LTR video recovery), `KEYBOARD (0x02)`, `MOUSE (0x03)`, `PEN (0x04)`, `TOUCH (0x05)`, `GAMEPAD_BASE (0x10..0x1F)` (1 channel per controller), and `SENSOR_BASE (0x20..0x2F)` (1 channel per controller IMU/gyro). Isolating each modality onto its own ENet channel prevents a retransmitted keyboard packet from HoL-blocking touch or gamepad frames!
- **Per-Event Selective Reliability (`InputStream.c`)**:
  - Mouse moves (`LiSendMouseMoveEvent`, `LiSendMousePositionEvent`), mouse buttons, scrolls, and keyboard packets use **`ENET_PACKET_FLAG_RELIABLE`** (`lines 628-633, 698-702, 793-794, 843-844, 1236-1237`).
  - Native touch (`LiSendTouchEvent`), pen (`LiSendPenEvent`), and controller-touchpad (`LiSendControllerTouchEvent2`) packets inspect `TOUCH_EVENT_IS_BATCHABLE(eventType)` (`LI_TOUCH_EVENT_HOVER || LI_TOUCH_EVENT_MOVE`, `line 41`): pure moves/hovers with unchanged button/tool state go **unreliable sequenced (`enetPacketFlags = 0`)**, while `DOWN`, `UP`, `CANCEL`, `HOVER_LEAVE`, and pen tool/button transitions automatically upgrade to **`ENET_PACKET_FLAG_RELIABLE`** (`lines 1278-1280, 1327-1333, 1432-1434`)!
  - Even IMU gyro sensors follow this rule: continuous samples send unreliable (`0`), but the zero-velocity halt packet on focus loss upgrades to `ENET_PACKET_FLAG_RELIABLE` (`lines 438-442`).
- **Client-Side `1 ms` Batching Paradox (`InputStream.c:33-38, 315-382`)**:
  - `MOUSE_BATCHING_INTERVAL_MS = 1` and `PEN_BATCHING_INTERVAL_MS = 1` intentionally pace motion packets to `<= 1000 Hz` — as the source comment explains, waiting up to `1 ms` to coalesce 4000–8000 Hz bursts *"paradoxically decreases effective input latency by avoiding packet queuing in ENet"*. Relative sums exceeding `int16_t` are split across sequential packets (`lines 315-343`).
- **Sunshine Server-Side Geometry, Touch/Pen Unscaling & Quirks (`LizardByte/Sunshine/src/input.cpp`)**:
  - **Letterbox & DPI Coordinate Unscaling** ([`src/input.cpp:841-884, 1462-1537`](https://github.com/LizardByte/Sunshine/blob/9ddaadcd2dd2b30b16aa48191b992dfd44fe4bb2/src/input.cpp#L841-L884)): `client_to_touchport()` strips client letterbox margins (`client_offsetX`, `client_offsetY`), applies `scalar_inv` and `scalar_tpcoords` for high-DPI scaling, and `prepare_absolute_pointer_data()` maps Moonlight's `[0, 1]` netfloats (`× 65535`) into monitor-local normalized coordinates while scaling elliptical contact areas in polar coordinates (`scale_client_contact_area()`, `lines 906-917`).
  - **Absolute-Mode Left-Button Release Delay (`src/input.cpp:980-1020`)**: When mobile Moonlight clients translate touch into absolute mouse events, releasing `BUTTON_LEFT` immediately before `BUTTON_RIGHT` can accidentally click hyperlinks before opening a context menu. Sunshine delays `BUTTON_LEFT` release by **`10 ms`** (`task_pool.pushDelayed(..., 10ms)`) *only* while absolute mouse mode is active (`mouse_left_button_timeout == ENABLE_LEFT_BUTTON_DELAY`), disabling the `10 ms` penalty (`DISABLE_LEFT_BUTTON_DELAY`, `line 820`) the instant a relative gaming mouse packet arrives!
  - **Verified Upstream Bug — Inverted Server-Side Batching Condition (`src/input.cpp:1884-1957`)**: In `batch(PNV_REL_MOUSE_MOVE_PACKET, ...)`, `batch(PNV_SCROLL_PACKET, ...)`, and `batch(PSS_HSCROLL_PACKET, ...)` (`lines 1890, 1893, 1930, 1950` at commit `9ddaadcd2`), Sunshine checks `if (!__builtin_add_overflow(..., &deltaX)) { return terminate_batch; }`. Because GCC/Clang's `__builtin_add_overflow` returns **`false` (`0`) when addition does NOT overflow** and **`true` (`1`) on overflow**, the leading `!` inverts the guard — terminating server-side relative-mouse and scroll coalescing on every normal non-overflowing delta! (Absolute mouse batching at `lines 1909-1918` is unaffected.)
- **2026 Cross-Platform Virtual HID Injection (`LizardByte/libvirtualhid`)**:
  - As of late 2026, Sunshine delegates host mouse, keyboard, touchscreen, pen tablet, and gamepad injection across all three OSes to **`libvirtualhid`** ([`src/platform/virtualhid_input.cpp`](https://github.com/LizardByte/Sunshine/blob/9ddaadcd2dd2b30b16aa48191b992dfd44fe4bb2/src/platform/virtualhid_input.cpp), [`LizardByte/libvirtualhid`](https://github.com/LizardByte/libvirtualhid/tree/2830a61c3d945ee71a1fff97f971a1a107436887)):
    - **Windows**: Installs a UMDF2 **Virtual HID Framework (VHF)** kernel driver ([`libvirtualhid_umdf.cpp:292, 592`](https://github.com/LizardByte/libvirtualhid/blob/2830a61c3d945ee71a1fff97f971a1a107436887/src/platform/windows/driver/libvirtualhid_umdf.cpp#L292) — `VhfCreate` / `VhfReadReportSubmit`) so injected touchscreens, pen tablets, mice, and gamepads appear as genuine hardware HID devices (bypassing Win32 UIPI restrictions and working across UAC/secure desktops), falling back to Win32 `SendInput` ([`windows_backend.cpp:110`](https://github.com/LizardByte/libvirtualhid/blob/2830a61c3d945ee71a1fff97f971a1a107436887/src/platform/windows/windows_backend.cpp#L110)) and `CreateSyntheticPointerDevice` / `InjectSyntheticPointerInput` (`lines 158-159`) when the VHF driver is unavailable.
    - **Linux**: Uses kernel **`/dev/uhid`** for virtual HID gamepads/devices and **`/dev/uinput`** (`EV_ABS` with `ABS_MT_SLOT` multi-touch protocol B and `ABS_X`/`ABS_Y` absolute pointers, [`uhid_backend.cpp:80-85, 1236-1294`](https://github.com/LizardByte/libvirtualhid/blob/2830a61c3d945ee71a1fff97f971a1a107436887/src/platform/linux/uhid_backend.cpp#L1236-L1294)).
    - **macOS**: Injects mouse and pixel scroll via `CGEventPost(kCGHIDEventTap, ...)` and keyboard via `CGEventPost(kCGSessionEventTap, ...)` ([`macos_backend.cpp:657, 889, 950`](https://github.com/LizardByte/libvirtualhid/blob/2830a61c3d945ee71a1fff97f971a1a107436887/src/platform/macos/macos_backend.cpp#L889)).
  - **Mobile Touchscreens → Remote Desktop vs. Virtual Gamepad**: Cloud gaming clients on phones/tablets expose three modes on top of this pipeline: **(a)** native touchscreen (`SS_TOUCH_MAGIC`), **(b)** relative trackpad mouse (`NV_REL_MOUSE_MOVE_PACKET`) for navigating game launchers and desktop UIs, and **(c)** on-screen touch overlays synthesized into `NV_MULTI_CONTROLLER_PACKET` + `SS_CONTROLLER_TOUCH_MAGIC` (mapped to DS4/DualSense 2-finger controller touchpads via `touch_ids[2]` in `virtualhid_input.cpp:39` and `ViGEm` `DS4_REPORT_EX` in `windows/input.cpp:1044`) so console-ported PC games receive native analog sticks and triggers with zero desktop cursor contention.

---

## 40.3 Coordinate Mapping Under Letterboxed Video, DPI Scaling & Pointer Lock (`unadjustedMovement`)

As established in **[Ch. 29 (§30)](../part_1_foundations/29_css_transforms_coordinate_geometry_and_pointer_lock.md)**, browser `PointerEvent` coordinates arrive in CSS viewport pixels (`clientX`, `clientY`) relative to the layout box returned by `getBoundingClientRect()`. In a streaming client, however, the `<video>` or `<canvas>` element's CSS box rarely matches the aspect ratio or resolution of the remote host framebuffer (e.g., streaming a `16:9` `1920×1080` host monitor onto a `4:3` iPad, a `19.5:9` phone, or a resized desktop browser window using `object-fit: contain`).

### 40.3.1 Exact Math for `object-fit: contain` Letterboxed & Pillarboxed Streams

Let the DOM element's bounding box be $(L, T, W_e, H_e)$ from `el.getBoundingClientRect()` and the decoded remote video dimensions be $(W_s, H_s)$ from `videoEl.videoWidth` / `videoEl.videoHeight` (or negotiated stream metadata). Define the aspect ratios $A_e = W_e / H_e$ and $A_s = W_s / H_s$.

Under CSS `object-fit: contain` (default `object-position: 50% 50%`), the rendered video content rectangle $(O_x, O_y, W_c, H_c)$ inside the element is:

$$
(W_c, H_c) = \begin{cases}
\left(W_e,\; \dfrac{W_e}{A_s}\right) & \text{if } A_s \ge A_e \quad \text{(letterboxed: horizontal bars top \& bottom)} \\[8pt]
\left(H_e \cdot A_s,\; H_e\right) & \text{if } A_s < A_e \quad \text{(pillarboxed: vertical bars left \& right)}
\end{cases}
$$

$$
O_x = \frac{W_e - W_c}{2}, \qquad O_y = \frac{H_e - H_c}{2}
$$

Given a client pointer at `(clientX, clientY)`, its raw normalized coordinates $(u, v)$ within the rendered video stream are:

$$
u = \frac{\text{clientX} - L - O_x}{W_c}, \qquad v = \frac{\text{clientY} - T - O_y}{H_c}
$$

**Black-bar classification, rejection, and the `pointerup` survival rule:**
1. The pointer lies inside active video pixels if and only if `0 <= u <= 1 && 0 <= v <= 1`.
2. **Presses and hover moves inside black bars** (`u < 0 || u > 1 || v < 0 || v > 1`): **Reject** on `pointerdown`, idle `pointermove` (`buttons === 0`), and `wheel` so accidental taps on letterbox margins do not click edge taskbars or close buttons on the remote OS.
3. **Active drags and `pointerup` exiting into black bars**: **NEVER drop** `pointermove` (when dragging) or `pointerup` when the user drags off the video into a black bar! Instead, **clamp** $u' = \operatorname{clamp}(u, 0, 1)$, $v' = \operatorname{clamp}(v, 0, 1)$ and forward the clamped move/release reliably — paired with `el.setPointerCapture(ev.pointerId)` on `pointerdown`. Dropping a `pointerup` that occurs over a letterbox bar is one of the top causes of permanently stuck mouse buttons in web remote desktops.
4. **Target remote coordinate projections**:
   - **Fractional `[0, 1]` space** (Chrome Remote Desktop `FractionalCoordinate`, Moonlight `SS_TOUCH_PACKET`): send $(u', v')$ directly alongside `screen_id`.
   - **16-bit normalized HID / Win32 space `[0, 65535]`** (`SendInput` with `MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK`, USB HID digitizers): $x_{\text{hid}} = \operatorname{round}(u' \cdot 65535)$, $y_{\text{hid}} = \operatorname{round}(v' \cdot 65535)$.
   - **Host pixel space `[0, W_h - 1] × [0, H_h - 1]`** (RFB `PointerEvent`, `[MS-RDPEI]`, Guacamole): $x_h = \operatorname{round}(u' \cdot (W_h - 1))$, $y_h = \operatorname{round}(v' \cdot (H_h - 1))$.

### 40.3.2 DPI Scaling & Multi-Monitor Virtual Desktop Alignment

Naively sending local CSS pixels scaled by `window.devicePixelRatio` fails whenever the **host DPI** (`125%`, `150%`, `200%`), **stream encode resolution** (e.g., `1080p` downscaled from a `4K` desktop), or **multi-monitor virtual screen origin** (e.g., a left-hand secondary display at `(-1920, 0)`) differs from the client's viewport.

- **Never assume client `devicePixelRatio` equals host DPI**: Because $(u', v')$ is computed purely in CSS pixel ratios (`localCss / contentCss`), client `devicePixelRatio` cancels out identically!
- **Host virtual screen offsets**: On Windows, `GetSystemMetrics(SM_XVIRTUALSCREEN)` / `SM_YVIRTUALSCREEN` can be negative when a secondary monitor sits left of or above the primary display. Chromium's `TouchInjectorWin` explicitly adds `GetScreenRect(kFullDesktopScreenId).top_left()` (`touch_injector_win.cc:94-105`), and modern CRD (`coordinates.proto:15-19`, `fractional_input_filter.cc:42-49`) avoids client-side virtual-screen math altogether by sending `[0, 1]` fractional coordinates tagged with `screen_id` and letting the host resolve monitor offsets and DIP-vs.-physical scaling (`control.proto:137-146`).
- **Stream downscaling**: When the host encodes a `3840×2160` monitor at `1920×1080`, `videoEl.videoWidth` is `1920`, NOT `3840`. Sending `[0, 1]` or `[0, 65535]` normalized coordinates makes the client completely invariant to dynamic bitrate/resolution adaptation (WebRTC adaptive resolution scaling during network congestion)!

### 40.3.3 Absolute vs. Relative Mode Switching, Pointer Lock (`unadjustedMovement`) & Keyboard Lock

Remote sessions operate in two mutually exclusive pointer regimes (enforced explicitly in Chromium's [`fractional_input_filter.cc:36-40`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/protocol/fractional_input_filter.cc#L36-L40)):

1. **Desktop Productivity Mode (Absolute Positioning)**:
   - Sends normalized `(u', v')` positions + button transitions; hides server-rendered cursor in the video stream and renders a zero-latency local OS or custom sprite cursor (`§40.4.1`).
   - Fails immediately for 3D viewports, CAD orbit tools, and first-person shooters because the OS cursor clamps at the browser window or monitor boundary, halting continuous 360° yaw rotation.
2. **Cloud Gaming & 3D Camera Mode (Relative Pointer Lock + Keyboard Lock)**:
   - Acquires Pointer Lock with OS mouse acceleration disabled: `await videoEl.requestPointerLock({ unadjustedMovement: true })` (W3C Pointer Lock 2.0 `§2.2`), falling back to `videoEl.requestPointerLock()` if `NotSupportedError` is thrown (e.g., Chrome on Linux, where `unadjustedMovement` remains unsupported).
   - **Transient Activation Ordering Trap**: Per W3C Pointer Lock 2.0 and MDN, if entering Fullscreen and Pointer Lock from the same click gesture, call **`requestPointerLock()` BEFORE `requestFullscreen()`** (or request Pointer Lock after `fullscreenchange` on the next interaction), because `requestFullscreen()` consumes transient user activation!
   - **Capturing `Escape`, `Alt+Tab`, and System Shortcuts (`navigator.keyboard.lock()`)**: Without Keyboard Lock, pressing `Esc` in a remote FPS/IDE immediately **exits both Fullscreen and Pointer Lock** in the local browser instead of opening the remote game's pause menu! Calling `await navigator.keyboard.lock(['Escape'])` (or `navigator.keyboard.lock()` with no arguments to capture all system chords like `Alt+Tab` / `Meta` in fullscreen) routes `Escape` into the remote session while keeping a browser-enforced **long-press `Esc` (~2 s)** safety hatch to break out locally.

#### Verified December 2026 Browser Compatibility Matrix (MDN BCD `e80a913a`)

| Web API Feature | Chrome / Edge Desktop | Chrome Android | Firefox Desktop | Firefox Android | Safari macOS | Safari iOS / iPadOS | Streaming Implication |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `Element.requestPointerLock()` (Promise) | Chrome 37+ (Promise: 92+) / Edge 13+ | **Chrome Android 144+** | Firefox 50+ | Firefox Android 50+ | Safari 10.1+ (**Promise: 18.4+**) | **No (`false`)** | Wrap with `Promise.resolve(...)` + `pointerlockchange`/`pointerlockerror` listeners; on iPadOS Safari, no relative Pointer Lock exists — offer absolute/trackpad or Gamepad API. |
| `PointerLockOptions.unadjustedMovement` | Chrome 88+ (Win/macOS/CrOS; **Linux unsupported**) | **Chrome Android 144+** | **Firefox 152+** | **No (`false`)** | **Safari 18.4+** | **No (`false`)** | Catch `NotSupportedError` and retry `requestPointerLock()` without `unadjustedMovement` so Linux Chrome and older browsers still lock cleanly. |
| `navigator.keyboard.lock(['Escape'])` | **Chrome 68+ / Edge 79+** | **Chrome Android 68+** | **No (`false`)** | **No (`false`)** | **No (`false`)** | **No (`false`)** | **Chromium-only in Dec 2026!** On Firefox & Safari, show an explicit HUD remap banner (e.g., `~` or hold-`Tab` for remote `Esc`) because single-press `Esc` unconditionally breaks lock. |
| `WebTransport` (QUIC Streams + Datagrams) | Chrome 97+ / Edge 97+ | Chrome Android 97+ | Firefox 114+ | Firefox Android 114+ | **Safari 26.4+** | **Safari iOS 26.4+** | Cross-engine as of Safari 26.4 — viable replacement for dual `RTCDataChannel` without SDP/ICE complexity when streaming from an edge PoP. |

### 40.3.4 High-Polling-Rate (`1000–8000 Hz`) Network Flood & Frame-Paced Delta Summation

Modern wired and wireless gaming mice report USB HID movement at **`1000 Hz` (`1 ms`), `4000 Hz` (`0.25 ms`), or `8000 Hz` (`0.125 ms`)**. As analyzed for local gesture kinematics in **[Ch. 32 (§33.4.5)](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md)**, forwarding every `pointerrawupdate` or `getCoalescedEvents()` sample as an individual network packet catastrophically degrades streaming input:

- **Packet-rate & wire overhead explosion**:
  - A 16-byte relative mouse payload wrapped in IPv4 (`20 B`) + UDP (`8 B`) + DTLS (`~29 B`) + SCTP (`28 B`) = **~101 bytes per packet** on the wire.
  - At `8000 Hz`, sending one packet per hardware sample produces **`8,000 packets/s`** (`~6.5 Mbps` of pure mouse upload traffic!) and forces `8,000` DTLS-GCM encryptions, `8,000` SCTP chunks, `8,000` kernel syscalls, and `8,000` remote `SendInput()` calls per second — starving the browser main thread, filling Wi-Fi airtime aggregation queues, and inducing **`30–100 ms` of SCTP bufferbloat**!
- **Why frame-paced delta summation at `120–250 Hz` cuts packet rate `32×–66×` with ZERO accuracy loss**:
  - Relative mouse displacement is **strictly additive**: $\sum_{i=1}^{N} (\Delta x_i, \Delta y_i)$ produces the exact same remote camera angle as delivering all $N$ individual `(±1, 0)` ticks, while adding at most `2–4 ms` of half-interval pacing (which is *less* than a single `240 Hz` video frame's `4.17 ms` scanout period, and far smaller than the `15–50 ms` SCTP queuing delay eliminated!).
  - At `125 Hz` (`8 ms` cadence) or `250 Hz` (`4 ms` cadence), an `8000 Hz` mouse drops from `8,000 pkt/s` to **`125–250 pkt/s`** (`32×–64×` packet reduction, `< 200 Kbps` total wire overhead!).
- **Two mandatory correctness invariants for delta aggregators**:
  1. **Motion-before-transition ordering invariant**: Whenever a mouse button changes state (`pointerdown` / `pointerup` / `buttons` mask changes), the aggregator MUST flush all accumulated `(ΣmovementX, ΣmovementY)` **immediately before** sending the button transition packet. Otherwise a flick-shot click lands at the *pre-flick* aim coordinate!
  2. **Fractional remainder preservation & `int16_t` overflow splitting**: Preserve any sub-integer fractional remainder after `Math.trunc()` for the next flush tick (avoiding systematic truncation drag on low-sensitivity mice), and split accumulated totals exceeding `[-32768, 32767]` into consecutive reliable packets (mirroring `moonlight-common-c` [`InputStream.c:315-343`](https://github.com/moonlight-stream/moonlight-common-c/blob/10f876bf14af75a18e43d4ff71c3724139b466a2/src/InputStream.c#L315-L343)).

---

## 40.4 Double-Cursor Hazards, RTT Feedback Loops & Touch-on-Remote-Desktop Ergonomics

### 40.4.1 End-to-End RTT Latency Budget & The Three Cursor Architectures

Every visual confirmation from a remote host traverses a full closed loop before the user's eye sees a pixel move:

| Pipeline Stage | LAN / Edge PoP (`RTT = 8 ms`) | Typical Cloud Gaming (`RTT = 30 ms`) | Cross-Region / Cellular (`RTT = 80 ms`) |
| --- | --- | --- | --- |
| Client input capture + delta pacing (`125–250 Hz`) | `2–4 ms` | `2–4 ms` | `2–4 ms` |
| Uplink transmission (`RTT / 2`) | `4 ms` | `15 ms` | `40 ms` |
| Host injection + OS compose + GPU frame wait (`60–120 fps`) | `6–12 ms` | `8–16 ms` | `8–16 ms` |
| Hardware video encode (NVENC/AMF/QuickSync/VideoToolbox) | `4–8 ms` | `5–10 ms` | `6–12 ms` |
| Downlink video RTP transmission (`RTT / 2`) | `4 ms` | `15 ms` | `40 ms` |
| Client jitter buffer + hardware decode + display scanout | `10–16 ms` | `14–24 ms` | `20–35 ms` |
| **Total Hand-to-Photon Closed-Loop Latency** | **`~30–48 ms`** | **`~59–89 ms`** | **`~116–147 ms`** |

If the host bakes the remote OS cursor into the H.264/AV1 video stream *while* the client browser still displays the local OS cursor, the user sees **two cursors separated by `30–147 ms` of motion** — at a modest `800 px/s` hand swipe, the video-baked cursor trails **`25–118 px` behind** the local cursor! This triggers immediate visual splitting, target overshooting, and motion fatigue.

Production systems resolve this through **three distinct cursor architectures**:

1. **Architecture 1 — Out-of-Band Client-Side Cursor Sprite (Best for Desktop Productivity)**:
   - The host desktop capturer **suppresses** the cursor from the captured video frames and runs a dedicated cursor monitor (e.g., Chromium [`remoting/host/mouse_shape_pump.cc:56-119`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/host/mouse_shape_pump.cc#L56-L119), noVNC `Cursor` pseudo-encoding, RDP Pointer Update).
   - Whenever the remote application changes the cursor bitmap (arrow → I-beam → resize handle → hidden), the host sends a `CursorShapeInfo` message (`control.proto:81-94`: 32-bit BGRA pixmap + `hotspot_x`, `hotspot_y`, `dpi`) over the control DataChannel.
   - The client renders that bitmap as a local CSS `cursor: url(...) hx hy, auto` (or GPU-composited sprite layer), achieving **`0 ms` network latency** for cursor positioning!
   - **Mode handoff (`HostCursorPosition`)**: When the remote host warps the cursor programmatically (e.g., entering a relative-mode 3D game or local host mouse activity), Chromium's `MouseShapePump::OnMouseCursorFractionalPosition()` (`mouse_shape_pump.cc:108-119`) transmits `HostCursorPosition { fractional_coordinate }` so the client draws the cursor at the host's authoritative position; sending an *empty* `HostCursorPosition` (`lines 48-53`) tells the client to revert to zero-latency local cursor tracking.
   - **Hazard**: Legacy VNC servers like TightVNC 2.8.11 send *no* initial cursor shape until the pointer crosses a window border (documented verbatim in [`noVNC/core/rfb.js:239-248`](https://github.com/novnc/noVNC/blob/6f686ebc7c14b6009119d492778a7193d5f19c3d/core/rfb.js#L239-L248)), leaving users blind until first move unless the client renders a fallback dot/arrow cursor (`showDotCursor`).

2. **Architecture 2 — Server-Only Cursor Under Pointer Lock (Required for FPS / 3D Games & Custom In-Game Cursors)**:
   - Under `requestPointerLock()`, the local OS cursor is hidden and all pointer movement is relative (`movementX/Y`). The cursor or crosshair is rendered exclusively inside the remote game's video stream.
   - **The `~35 ms` RTT perceptual cliff**: Because the user only sees the video-stream crosshair/cursor after a full closed loop (`RTT + encode + decode`), relative-mode menus and RTS cursor navigation feel crisp below `~35 ms` total latency, noticeably spongy at `50–70 ms`, and prone to target oscillation above `~90 ms`. Whenever a cloud game enters a 2D pause menu or launcher, switching out of Pointer Lock (or delivering host cursor-shape metadata for an unlocked sprite) dramatically improves perceived responsiveness.

3. **Architecture 3 — Touch-to-Remote-Mouse Dual Modes (Direct Touch vs. Relative Trackpad Mode)**:
   - On touchscreens controlling desktop OSes (Windows/macOS/Linux), there is no hover cursor on the client hardware. Choosing between **Direct Touch** and **Relative Trackpad** directly determines whether desktop productivity is usable on a `6–11"` screen.

### 40.4.2 Touch-on-Remote-Desktop Ergonomics: Direct Touch vs. Relative Trackpad

A `1920×1080` Windows desktop scaled onto a `6.1"` phone (`~390×219 CSS px` content box) shrinks a standard `16×16 px` Win32 close button or scrollbar arrow to **`3.2×3.2 CSS px` (~`0.5 mm`)** — while an adult fingertip contact patch averages **`9–12 mm` (`44–56 CSS px`)**.

| Ergonomic Factor | Direct Touch Mode (`Guacamole.Mouse.Touchscreen` / `noVNC` default) | Relative Trackpad Mode (`Guacamole.Mouse.Touchpad` / CRD Trackpad Mode) | Native Multi-Touch Passthrough (`[MS-RDPEI]` / Sunshine `SS_TOUCH`) |
| --- | --- | --- | --- |
| **Target acquisition on `12–16 px` desktop icons** | **Poor without pinch-zoom or loupe**: finger physically occludes target (`3.2 px` button hidden under `48 px` fingertip) | **Excellent**: finger drags anywhere on screen; visible cursor sprite sits un-occluded above/beside finger with sub-pixel slow-move precision | **Host-dependent**: works well on touch-aware Win11 / tablet UIs; poor on legacy Win32 menus |
| **Hover states & tooltips** | Impossible without synthetic hover mode | Native — dragging 1 finger moves cursor with `buttons === 0`, triggering hover menus & tooltips | Impossible (touch digitizers lack hover unless stylus/in-range) |
| **Double-click reliability** | Fails on remote `4 px` `SM_CXDOUBLECLK` unless client implements **double-tap coordinate snapping** (`noVNC rfb.js:1295-1324`) | Naturally reliable — stationary cursor receives two clicks at identical `(x, y)` | Remote OS applies its own touch double-tap tolerance (`~40–60 px`) |
| **Right-click / Middle-click** | `500–1000 ms` long-press or 2F/3F tap | Instant 2F tap = right, 3F tap = middle (zero long-press wait) | Remote OS long-press-to-right-click (`~500–800 ms` square animation) |
| **Zooming remote apps vs. zooming the viewport** | Ambiguity: local viewport zoom (to hit tiny buttons) conflicts with remote `Ctrl+Wheel` zoom | Clean separation: 2F drag = scroll, 2F pinch = `Ctrl+Wheel` (or toggleable local loupe) | Remote OS/app handles native pinch-zoom directly |

**Production UX Design Rule**: Always provide a one-tap toolbar toggle between **Trackpad Mode** (default on phones `< 768 px` where desktop targets are microscopic), **Direct Touch Mode** (with `48–50 px` double-tap coordinate snapping + optional local magnifying loupe), and **Native Touch Passthrough** (only when the server advertises `[MS-RDPEI] SC_READY` or `LI_FF_PEN_TOUCH_EVENTS`!).

### 40.4.3 Host-Side OS Recognizer Interference: Double-Slop, Double-Latency & Keep-Alive

A critical architectural boundary separates **raw multi-touch forwarding** from **mouse-only remote protocols**:

1. **The Double-Slop & Double-Latency Trap (Raw Multi-Touch Protocols: `[MS-RDPEI]`, CRD `TouchEvent`, Sunshine `SS_TOUCH`)**:
   - When forwarding raw touch contacts to Windows (`InjectTouchInput` / `InjectSyntheticPointerInput` / VHF HID) or Linux (`uinput` `ABS_MT_SLOT`), the **remote host OS runs its own full gesture recognizer**: touch slop (`8–12 px` / `~2.5 mm`), double-tap timeout, long-press-to-right-click (`~500–800 ms`), scroll locking, palm rejection, and fling velocity smoothing.
   - If the browser client *also* applies a `10–16 px` slop deadzone, a `1€` low-pass filter, or long-press buffering before sending `TOUCH_DOWN`/`TOUCH_MOVE`, the user experiences **double-slop** (`20–32 px` before a remote drag starts!), **double-latency** (client filter lag + RTT + host filter lag), and **corrupted fling velocity** (because suppressed slop samples vanish from the host's velocity window, followed by a sudden jump!).
   - **Rule**: In native `passthrough` touch mode, forward `pointerdown`/`pointermove`/`pointerup`/`pointercancel` **immediately with zero client-side slop and zero client-side smoothing** — perform *only* letterbox coordinate unscaling and bounded contact-slot ID remapping (`ContactSlotPool`, matching Guacamole `Touch.js:115-162`).
2. **Windows `InjectTouchInput` `~1 s` Idle Contact Timeout**:
   - As verified in Chromium [`remoting/host/touch_injector_win.h:70-75, 110-113`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/host/touch_injector_win.h#L70-L75), Windows automatically cancels any injected touch contact that goes ~1 second without an update frame. Because browsers emit *zero* `pointermove` events when a user holds a finger perfectly still (e.g., holding a long-press or a virtual joystick), **either the host injector (`100 ms` `keep_alive_timer_` in CRD) or the client (`RDPEI` periodic frame re-emission)** must re-inject stationary active contacts!
3. **Mouse-Only Remote Protocols (`VNC/RFB`, Legacy RDP without `RDPEI`)**:
   - The remote OS sees only mouse packets and runs *zero* touch recognition. Here, the **client MUST run a complete touch-to-mouse gesture translator** (1F tap/drag, double-tap coordinate snap, 2F tap = right-click, 3F tap = middle-click, 2F drag = wheel, 2F pinch = `Ctrl+Wheel`, and clean modifier release).

### 40.4.4 Network Stall, Packet Loss & Tab-Backgrounding Stuck-Contact Recovery

If a browser tab is backgrounded (`Alt+Tab`, iOS home swipe, incoming phone call), Pointer Lock breaks (`Esc`), the OS steals a gesture (`pointercancel`), or the WebRTC ICE / WebSocket connection drops mid-drag or mid-touch, the remote host has no way of knowing the physical finger or mouse button was released — leaving button `0`, `ControlLeft`, or touch slot `N` **permanently depressed** on the remote desktop.

A production streaming pipeline requires a **bilateral client + host safety contract**:

1. **Client-Side Mandatory `releaseAll()` Triggers** (sent over the reliable channel whenever still open):
   - `window.addEventListener('blur', ...)`
   - `document.addEventListener('visibilitychange', ...)` when `document.hidden === true`
   - `document.addEventListener('pointerlockchange', ...)` when `document.pointerLockElement` becomes `null`
   - `surface.addEventListener('pointercancel', ...)` (specifically fixing the missing-`touchcancel` bug observed in `apache/guacamole-client`)
   - `dataChannel.onclosing` / `dataChannel.onclose` and `beforeunload` / `pagehide`
   - Exact emission sequence (mirroring Chromium `InputEventTracker::ReleaseAll()` in [`input_event_tracker.cc:55-68`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/remoting/protocol/input_event_tracker.cc#L55-L68)): **(a)** flush any pending relative deltas, **(b)** emit `TOUCH_CANCEL` for every active contact slot, **(c)** release any synthetic modifier keys (such as `Ctrl` from an interrupted pinch), **(d)** emit `buttons: 0` if any mouse button is held, and **(e)** transmit an explicit `RELEASE_ALL` sentinel PDU.
2. **Host-Side Watchdog & Disconnect Cleanup** (mandatory because an abrupt Wi-Fi drop or browser crash prevents client cleanup packets from ever arriving):
   - On ICE `disconnected` / `failed`, ENet peer timeout (`Sunshine/src/stream.cpp:419-424, 780`), or WebSocket close, immediately invoke `reset_input_state()` (`Sunshine/src/input.cpp:2400-2415`) / `InputEventTracker::ReleaseAll()` to release all tracked buttons, keys, virtual gamepads, and active touch contacts.
   - During active sessions, run a **host-side heartbeat / inactivity watchdog**: if any button, key, or touch contact is held and no client packet or periodic keep-alive heartbeat arrives within `1.5–5.0 s`, auto-cancel all held inputs rather than holding down mouse button 0 or deleting files via stuck `Backspace` key-repeat!

---

## 40.5 Standalone TypeScript Reference: `StreamingInputBridge`

The zero-dependency, strict TypeScript module below implements every invariant audited in `§40.1`–`§40.4`:
1. **Exact letterbox / pillarbox geometry** (`computeVideoContentRect` & `projectClientPoint`) handling CSS `object-fit: contain | cover | fill`, black-bar rejection on press/hover, clamping (never dropping!) on `pointerup`, and projection into `[0, 1]`, `[0, 65535]` HID/Win32, and `[0, hostW - 1]` host pixel spaces.
2. **Compact `8–24` byte little-endian binary codec** (`ArrayBuffer` / `DataView`) vs. `120–200` byte JSON payloads:

| Packet Type | Opcode | Size | Routing Channel | Wire Layout (Little-Endian) |
| --- | --- | --- | --- | --- |
| `MOUSE_ABS` | `1` | `16 B` | Unreliable for move; **Reliable** for button change | `u8 type`, `u8 flags`, `u16 buttons`, `u32 seq`, `u16 hidX`, `u16 hidY`, `u32 tsMs` |
| `MOUSE_REL` | `2` | `16 B` | **Reliable** (prevents drift & stuck buttons) | `u8 type`, `u8 flags`, `u16 buttons`, `u32 seq`, `i16 dx`, `i16 dy`, `u32 tsMs` |
| `MOUSE_WHEEL` | `3` | `20 B` | **Reliable** | `u8 type`, `u8 flags`, `u16 buttons`, `u32 seq`, `u16 hidX`, `u16 hidY`, `i16 wheelX`, `i16 wheelY`, `u32 tsMs` |
| `TOUCH_CONTACT` | `4` | `24 B` | Unreliable for `MOVE`; **Reliable** for `DOWN`/`UP`/`CANCEL` | `u8 type`, `u8 phase`, `u16 slotId`, `u32 seq`, `u16 hidX`, `u16 hidY`, `u16 rx`, `u16 ry`, `u16 angle`, `u16 pressure1024`, `u32 tsMs` |
| `KEY_MODIFIER` | `5` | `12 B` | **Reliable** | `u8 type`, `u8 pressed`, `u16 modMask`, `u32 seq`, `u32 tsMs` |
| `RELEASE_ALL` | `6` | `8 B` | **Reliable** | `u8 type`, `u8 reason`, `u16 reserved`, `u32 seq` |

3. **Frame-paced delta aggregator** summing `1000–8000 Hz` bursts at `120–250 Hz`, flushing prior deltas immediately before button transitions, preserving sub-pixel fractional remainders, and splitting `int16_t` overflows.
4. **Triple-mode touch engine** (`direct`, `trackpad`, and `passthrough` with bounded `ContactSlotPool` remapping and zero client-side slop) plus double-tap coordinate snapping, 1F/2F/3F taps, 2F scroll, 2F pinch (`Ctrl+Wheel`), and unconditional `releaseAll()` cleanup on `blur`, `visibilitychange`, `pointercancel`, `pointerlockchange`, and teardown.

```typescript
/**
 * StreamingInputBridge — Zero-dependency strict TypeScript input bridge
 * for WebRTC / WebTransport / WebSocket remote desktop & cloud gaming clients.
 * Verified with: node --experimental-strip-types
 */

export const PACKET_TYPE = {
  MOUSE_ABS: 1,
  MOUSE_REL: 2,
  MOUSE_WHEEL: 3,
  TOUCH_CONTACT: 4,
  KEY_MODIFIER: 5,
  RELEASE_ALL: 6,
} as const;
export type PacketType = (typeof PACKET_TYPE)[keyof typeof PACKET_TYPE];

export const TOUCH_PHASE = { DOWN: 1, MOVE: 2, UP: 3, CANCEL: 4 } as const;
export type TouchPhase = (typeof TOUCH_PHASE)[keyof typeof TOUCH_PHASE];

export const RELEASE_REASON = {
  MANUAL: 0,
  BLUR: 1,
  VISIBILITY_HIDDEN: 2,
  POINTER_LOCK_LOST: 3,
  TRANSPORT_DISCONNECT: 4,
  POINTER_CANCEL: 5,
} as const;
export type ReleaseReason = (typeof RELEASE_REASON)[keyof typeof RELEASE_REASON];

export const MODIFIER_KEY = { CTRL_LEFT: 0x01, SHIFT_LEFT: 0x02, ALT_LEFT: 0x04, META_LEFT: 0x08 } as const;

export type ObjectFitMode = 'contain' | 'cover' | 'fill';
export type TouchInputMode = 'direct' | 'trackpad' | 'passthrough';

export interface ContentRect {
  offsetX: number; offsetY: number;
  width: number; height: number;
  scaleX: number; scaleY: number;
}

export interface ProjectedPoint {
  insideContent: boolean;
  normX: number; normY: number;
  hidX: number; hidY: number;
  hostX: number; hostY: number;
}

export interface StreamTransport {
  /** Ordered + reliable channel (state transitions, relative mouse deltas, keys, releaseAll). */
  sendReliable(packet: ArrayBuffer): void;
  /** Unordered / partial-reliability channel for replaceable absolute pointer/touch moves. */
  sendUnreliable?(packet: ArrayBuffer): void;
  /** Optional send buffer depth in bytes for backpressure-aware coalescing. */
  getBufferedAmount?(): number;
}

export interface BridgeConfig {
  streamWidth: number;
  streamHeight: number;
  objectFit?: ObjectFitMode;
  relativeSendHz?: number;        // 120-250 Hz recommended (default 125 Hz -> 8 ms)
  rejectLetterboxInput?: boolean; // Drop presses/moves in black bars (default true)
  maxBufferedBytes?: number;      // Backpressure drop threshold for replaceable moves (default 16384)
  touchMode?: TouchInputMode;     // 'direct' | 'trackpad' | 'passthrough' (default 'trackpad')
  maxTouchContacts?: number;      // Bounded contact slot count for passthrough (default 10)
  tapSlopPx?: number;             // Default 12 CSS px
  tapMaxMs?: number;              // Default 250 ms
  longPressMs?: number;           // Default 500 ms (direct mode right-click)
  doubleTapSnapMs?: number;       // Default 600 ms
  doubleTapSnapPx?: number;       // Default 48 CSS px
  scrollStepPx?: number;          // Default 36 CSS px per 120-unit wheel step
  pinchStepPx?: number;           // Default 48 CSS px per Ctrl+Wheel step
  trackpadAccelGain?: number;     // Velocity gain multiplier in trackpad mode (default 0.9)
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

export interface MinimalElementRect {
  left: number; top: number; width: number; height: number;
}

export interface PointerSample {
  pointerId: number;
  pointerType: 'mouse' | 'touch' | 'pen';
  clientX: number; clientY: number;
  movementX?: number; movementY?: number;
  buttons: number;
  width?: number; height?: number; twist?: number; pressure?: number;
  timeStamp?: number;
}

export type DecodedPacket =
  | { type: typeof PACKET_TYPE.MOUSE_ABS; flags: number; buttons: number; seq: number; hidX: number; hidY: number; timestampMs: number }
  | { type: typeof PACKET_TYPE.MOUSE_REL; flags: number; buttons: number; seq: number; dx: number; dy: number; timestampMs: number }
  | { type: typeof PACKET_TYPE.MOUSE_WHEEL; flags: number; buttons: number; seq: number; hidX: number; hidY: number; wheelX: number; wheelY: number; timestampMs: number }
  | { type: typeof PACKET_TYPE.TOUCH_CONTACT; phase: TouchPhase; contactId: number; seq: number; hidX: number; hidY: number; radiusX: number; radiusY: number; angleDeg: number; pressure1024: number; timestampMs: number }
  | { type: typeof PACKET_TYPE.KEY_MODIFIER; modifierMask: number; pressed: boolean; seq: number; timestampMs: number }
  | { type: typeof PACKET_TYPE.RELEASE_ALL; reason: ReleaseReason; seq: number };

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);

/** Compute rendered video box inside an element for CSS object-fit (contain/cover/fill). */
export function computeVideoContentRect(
  elementWidth: number,
  elementHeight: number,
  streamWidth: number,
  streamHeight: number,
  fit: ObjectFitMode = 'contain',
): ContentRect {
  if (elementWidth <= 0 || elementHeight <= 0 || streamWidth <= 0 || streamHeight <= 0) {
    return { offsetX: 0, offsetY: 0, width: 0, height: 0, scaleX: 0, scaleY: 0 };
  }
  if (fit === 'fill') {
    return { offsetX: 0, offsetY: 0, width: elementWidth, height: elementHeight, scaleX: elementWidth / streamWidth, scaleY: elementHeight / streamHeight };
  }
  const elemAspect = elementWidth / elementHeight;
  const streamAspect = streamWidth / streamHeight;
  const widthFirst = fit === 'contain' ? streamAspect >= elemAspect : streamAspect < elemAspect;
  const width = widthFirst ? elementWidth : elementHeight * streamAspect;
  const height = widthFirst ? elementWidth / streamAspect : elementHeight;
  return {
    offsetX: (elementWidth - width) * 0.5,
    offsetY: (elementHeight - height) * 0.5,
    width,
    height,
    scaleX: width / streamWidth,
    scaleY: height / streamHeight,
  };
}

/** Project viewport (clientX, clientY) into normalized [0,1], 16-bit HID [0,65535], and host pixels. */
export function projectClientPoint(
  clientX: number,
  clientY: number,
  elementRect: MinimalElementRect,
  streamWidth: number,
  streamHeight: number,
  fit: ObjectFitMode = 'contain',
): ProjectedPoint {
  const c = computeVideoContentRect(elementRect.width, elementRect.height, streamWidth, streamHeight, fit);
  if (c.width <= 0 || c.height <= 0) {
    return { insideContent: false, normX: 0, normY: 0, hidX: 0, hidY: 0, hostX: 0, hostY: 0 };
  }
  const rawX = (clientX - elementRect.left - c.offsetX) / c.width;
  const rawY = (clientY - elementRect.top - c.offsetY) / c.height;
  const insideContent = rawX >= 0 && rawX <= 1 && rawY >= 0 && rawY <= 1;
  const normX = clamp(rawX, 0, 1);
  const normY = clamp(rawY, 0, 1);
  return {
    insideContent,
    normX,
    normY,
    hidX: Math.round(normX * 65535),
    hidY: Math.round(normY * 65535),
    hostX: Math.round(normX * Math.max(0, streamWidth - 1)),
    hostY: Math.round(normY * Math.max(0, streamHeight - 1)),
  };
}

/* ==================== Compact Little-Endian Binary Codec (8-24 B) ==================== */

export function encodeMouseAbsPacket(seq: number, buttons: number, hidX: number, hidY: number, timestampMs: number, flags = 0): ArrayBuffer {
  const buf = new ArrayBuffer(16);
  const v = new DataView(buf);
  v.setUint8(0, PACKET_TYPE.MOUSE_ABS);
  v.setUint8(1, flags & 0xff);
  v.setUint16(2, buttons & 0xffff, true);
  v.setUint32(4, seq >>> 0, true);
  v.setUint16(8, clamp(Math.round(hidX), 0, 65535), true);
  v.setUint16(10, clamp(Math.round(hidY), 0, 65535), true);
  v.setUint32(12, timestampMs >>> 0, true);
  return buf;
}

export function encodeMouseRelPacket(seq: number, buttons: number, dx: number, dy: number, timestampMs: number, flags = 0): ArrayBuffer {
  const buf = new ArrayBuffer(16);
  const v = new DataView(buf);
  v.setUint8(0, PACKET_TYPE.MOUSE_REL);
  v.setUint8(1, flags & 0xff);
  v.setUint16(2, buttons & 0xffff, true);
  v.setUint32(4, seq >>> 0, true);
  v.setInt16(8, clamp(Math.round(dx), -32768, 32767), true);
  v.setInt16(10, clamp(Math.round(dy), -32768, 32767), true);
  v.setUint32(12, timestampMs >>> 0, true);
  return buf;
}

export function encodeMouseWheelPacket(seq: number, buttons: number, hidX: number, hidY: number, wheelX: number, wheelY: number, timestampMs: number, flags = 0): ArrayBuffer {
  const buf = new ArrayBuffer(20);
  const v = new DataView(buf);
  v.setUint8(0, PACKET_TYPE.MOUSE_WHEEL);
  v.setUint8(1, flags & 0xff);
  v.setUint16(2, buttons & 0xffff, true);
  v.setUint32(4, seq >>> 0, true);
  v.setUint16(8, clamp(Math.round(hidX), 0, 65535), true);
  v.setUint16(10, clamp(Math.round(hidY), 0, 65535), true);
  v.setInt16(12, clamp(Math.round(wheelX), -32768, 32767), true);
  v.setInt16(14, clamp(Math.round(wheelY), -32768, 32767), true);
  v.setUint32(16, timestampMs >>> 0, true);
  return buf;
}

export function encodeTouchContactPacket(
  seq: number, phase: TouchPhase, contactId: number,
  hidX: number, hidY: number, radiusX: number, radiusY: number,
  angleDeg: number, pressure: number, timestampMs: number,
): ArrayBuffer {
  const buf = new ArrayBuffer(24);
  const v = new DataView(buf);
  v.setUint8(0, PACKET_TYPE.TOUCH_CONTACT);
  v.setUint8(1, phase);
  v.setUint16(2, contactId & 0xffff, true);
  v.setUint32(4, seq >>> 0, true);
  v.setUint16(8, clamp(Math.round(hidX), 0, 65535), true);
  v.setUint16(10, clamp(Math.round(hidY), 0, 65535), true);
  v.setUint16(12, clamp(Math.round(radiusX), 0, 65535), true);
  v.setUint16(14, clamp(Math.round(radiusY), 0, 65535), true);
  v.setUint16(16, ((Math.round(angleDeg) % 360) + 360) % 360, true);
  v.setUint16(18, clamp(Math.round(pressure * 1024), 0, 1024), true);
  v.setUint32(20, timestampMs >>> 0, true);
  return buf;
}

export function encodeKeyModifierPacket(seq: number, modifierMask: number, pressed: boolean, timestampMs: number): ArrayBuffer {
  const buf = new ArrayBuffer(12);
  const v = new DataView(buf);
  v.setUint8(0, PACKET_TYPE.KEY_MODIFIER);
  v.setUint8(1, pressed ? 1 : 0);
  v.setUint16(2, modifierMask & 0xffff, true);
  v.setUint32(4, seq >>> 0, true);
  v.setUint32(8, timestampMs >>> 0, true);
  return buf;
}

export function encodeReleaseAllPacket(seq: number, reason: ReleaseReason): ArrayBuffer {
  const buf = new ArrayBuffer(8);
  const v = new DataView(buf);
  v.setUint8(0, PACKET_TYPE.RELEASE_ALL);
  v.setUint8(1, reason);
  v.setUint16(2, 0, true);
  v.setUint32(4, seq >>> 0, true);
  return buf;
}

export function decodePacket(buf: ArrayBuffer): DecodedPacket {
  const v = new DataView(buf);
  const type = v.getUint8(0);
  switch (type) {
    case PACKET_TYPE.MOUSE_ABS:
      return { type, flags: v.getUint8(1), buttons: v.getUint16(2, true), seq: v.getUint32(4, true), hidX: v.getUint16(8, true), hidY: v.getUint16(10, true), timestampMs: v.getUint32(12, true) };
    case PACKET_TYPE.MOUSE_REL:
      return { type, flags: v.getUint8(1), buttons: v.getUint16(2, true), seq: v.getUint32(4, true), dx: v.getInt16(8, true), dy: v.getInt16(10, true), timestampMs: v.getUint32(12, true) };
    case PACKET_TYPE.MOUSE_WHEEL:
      return { type, flags: v.getUint8(1), buttons: v.getUint16(2, true), seq: v.getUint32(4, true), hidX: v.getUint16(8, true), hidY: v.getUint16(10, true), wheelX: v.getInt16(12, true), wheelY: v.getInt16(14, true), timestampMs: v.getUint32(16, true) };
    case PACKET_TYPE.TOUCH_CONTACT:
      return { type, phase: v.getUint8(1) as TouchPhase, contactId: v.getUint16(2, true), seq: v.getUint32(4, true), hidX: v.getUint16(8, true), hidY: v.getUint16(10, true), radiusX: v.getUint16(12, true), radiusY: v.getUint16(14, true), angleDeg: v.getUint16(16, true), pressure1024: v.getUint16(18, true), timestampMs: v.getUint32(20, true) };
    case PACKET_TYPE.KEY_MODIFIER:
      return { type, pressed: v.getUint8(1) !== 0, modifierMask: v.getUint16(2, true), seq: v.getUint32(4, true), timestampMs: v.getUint32(8, true) };
    case PACKET_TYPE.RELEASE_ALL:
      return { type, reason: v.getUint8(1) as ReleaseReason, seq: v.getUint32(4, true) };
    default:
      throw new Error(`Unknown packet type: ${type}`);
  }
}

class ContactSlotPool {
  private readonly maxSlots: number;
  private readonly pointerToSlot = new Map<number, number>();
  private readonly usedSlots = new Set<number>();

  constructor(maxSlots: number) { this.maxSlots = Math.max(1, maxSlots); }

  allocate(pointerId: number): number | null {
    const existing = this.pointerToSlot.get(pointerId);
    if (existing !== undefined) return existing;
    for (let slot = 0; slot < this.maxSlots; slot++) {
      if (!this.usedSlots.has(slot)) {
        this.usedSlots.add(slot);
        this.pointerToSlot.set(pointerId, slot);
        return slot;
      }
    }
    return null;
  }
  get(pointerId: number): number | undefined { return this.pointerToSlot.get(pointerId); }
  release(pointerId: number): number | undefined {
    const slot = this.pointerToSlot.get(pointerId);
    if (slot !== undefined) { this.pointerToSlot.delete(pointerId); this.usedSlots.delete(slot); }
    return slot;
  }
  activeEntries(): Array<[number, number]> { return Array.from(this.pointerToSlot.entries()); }
  clear(): void { this.pointerToSlot.clear(); this.usedSlots.clear(); }
}

interface ActiveTouch {
  id: number; startX: number; startY: number; lastX: number; lastY: number; startTime: number; lastTime: number;
}

export class StreamingInputBridge {
  private readonly transport: StreamTransport;
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (id: unknown) => void;

  private streamWidth: number;
  private streamHeight: number;
  private objectFit: ObjectFitMode;
  private readonly rejectLetterboxInput: boolean;
  private readonly maxBufferedBytes: number;
  private readonly relFlushIntervalMs: number;

  private touchMode: TouchInputMode;
  private readonly tapSlopPx: number;
  private readonly tapMaxMs: number;
  private readonly longPressMs: number;
  private readonly doubleTapSnapMs: number;
  private readonly doubleTapSnapPx: number;
  private readonly scrollStepPx: number;
  private readonly pinchStepPx: number;
  private readonly trackpadAccelGain: number;

  private seq = 0;
  private pointerLocked = false;
  private remoteButtons = 0;
  private virtualCtrlDown = false;

  private pendingRelDx = 0;
  private pendingRelDy = 0;
  private lastRelFlushMs = 0;
  private relFlushTimer: unknown = null;

  private cursorNormX = 0.5;
  private cursorNormY = 0.5;

  private readonly contactPool: ContactSlotPool;
  private readonly activeTouches = new Map<number, ActiveTouch>();
  private maxConcurrentTouches = 0;
  private gestureMovedBeyondSlop = false;
  private longPressTimer: unknown = null;
  private longPressTriggered = false;
  private directDragging = false;
  private twoFingerKind: 'undecided' | 'scroll' | 'pinch' = 'undecided';
  private twoFingerScrollAccumX = 0;
  private twoFingerScrollAccumY = 0;
  private twoFingerPinchRefDist = 0;
  private twoFingerPinchAccum = 0;

  private lastDirectTapTime = 0;
  private lastDirectTapClientX = 0;
  private lastDirectTapClientY = 0;
  private lastDirectTapHidX = 0;
  private lastDirectTapHidY = 0;

  constructor(transport: StreamTransport, config: BridgeConfig) {
    this.transport = transport;
    this.streamWidth = config.streamWidth;
    this.streamHeight = config.streamHeight;
    this.objectFit = config.objectFit ?? 'contain';
    this.rejectLetterboxInput = config.rejectLetterboxInput ?? true;
    this.maxBufferedBytes = config.maxBufferedBytes ?? 16_384;
    this.relFlushIntervalMs = Math.max(2, Math.round(1000 / clamp(config.relativeSendHz ?? 125, 30, 500)));

    this.touchMode = config.touchMode ?? 'trackpad';
    this.contactPool = new ContactSlotPool(config.maxTouchContacts ?? 10);
    this.tapSlopPx = config.tapSlopPx ?? 12;
    this.tapMaxMs = config.tapMaxMs ?? 250;
    this.longPressMs = config.longPressMs ?? 500;
    this.doubleTapSnapMs = config.doubleTapSnapMs ?? 600;
    this.doubleTapSnapPx = config.doubleTapSnapPx ?? 48;
    this.scrollStepPx = config.scrollStepPx ?? 36;
    this.pinchStepPx = config.pinchStepPx ?? 48;
    this.trackpadAccelGain = config.trackpadAccelGain ?? 0.9;

    this.now = config.now ?? (() => performance.now());
    this.setTimer = config.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = config.clearTimer ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
  }

  setStreamGeometry(width: number, height: number, objectFit?: ObjectFitMode): void {
    this.streamWidth = width;
    this.streamHeight = height;
    if (objectFit) this.objectFit = objectFit;
  }

  setTouchMode(mode: TouchInputMode): void {
    if (mode !== this.touchMode) {
      this.releaseAll(RELEASE_REASON.MANUAL);
      this.touchMode = mode;
    }
  }

  setPointerLocked(locked: boolean): void {
    if (this.pointerLocked === locked) return;
    if (this.pointerLocked && !locked) {
      this.flushRelativeDeltas();
      this.releaseAll(RELEASE_REASON.POINTER_LOCK_LOST);
    }
    this.pointerLocked = locked;
  }

  getVirtualCursorNorm(): { x: number; y: number } {
    return { x: this.cursorNormX, y: this.cursorNormY };
  }

  private nextSeq(): number {
    this.seq = (this.seq + 1) >>> 0;
    return this.seq;
  }

  private sendReplaceable(packet: ArrayBuffer): void {
    if (this.transport.getBufferedAmount && this.transport.getBufferedAmount() > this.maxBufferedBytes) return;
    if (this.transport.sendUnreliable) this.transport.sendUnreliable(packet);
    else this.transport.sendReliable(packet);
  }

  private sendReliable(packet: ArrayBuffer): void {
    this.transport.sendReliable(packet);
  }

  /** Sum high-Hz relative deltas (1000-8000 Hz) and flush at 120-250 Hz reliably. */
  queueRelativeDelta(dx: number, dy: number, buttons: number): void {
    if (buttons !== this.remoteButtons) {
      this.pendingRelDx += dx;
      this.pendingRelDy += dy;
      this.flushRelativeDeltas(this.remoteButtons);
      this.remoteButtons = buttons;
      this.sendReliable(encodeMouseRelPacket(this.nextSeq(), this.remoteButtons, 0, 0, this.now()));
      return;
    }
    if (dx === 0 && dy === 0) return;
    this.pendingRelDx += dx;
    this.pendingRelDy += dy;

    const nowMs = this.now();
    if (nowMs - this.lastRelFlushMs >= this.relFlushIntervalMs) {
      this.flushRelativeDeltas();
    } else if (this.relFlushTimer === null) {
      const waitMs = Math.max(1, this.relFlushIntervalMs - (nowMs - this.lastRelFlushMs));
      this.relFlushTimer = this.setTimer(() => {
        this.relFlushTimer = null;
        this.flushRelativeDeltas();
      }, waitMs);
    }
  }

  flushRelativeDeltas(buttonsOverride?: number): void {
    if (this.relFlushTimer !== null) {
      this.clearTimer(this.relFlushTimer);
      this.relFlushTimer = null;
    }
    let remX = Math.trunc(this.pendingRelDx);
    let remY = Math.trunc(this.pendingRelDy);
    this.pendingRelDx -= remX;
    this.pendingRelDy -= remY;
    if (remX === 0 && remY === 0) return;

    const btn = buttonsOverride ?? this.remoteButtons;
    const ts = this.now();
    this.lastRelFlushMs = ts;
    while (remX !== 0 || remY !== 0) {
      const stepX = clamp(remX, -32768, 32767);
      const stepY = clamp(remY, -32768, 32767);
      this.sendReliable(encodeMouseRelPacket(this.nextSeq(), btn, stepX, stepY, ts));
      remX -= stepX;
      remY -= stepY;
    }
  }

  handlePointerDown(sample: PointerSample, rect: MinimalElementRect): void {
    if (sample.pointerType === 'touch') { this.handleTouchDown(sample, rect); return; }
    const ts = sample.timeStamp ?? this.now();
    if (this.pointerLocked) {
      this.flushRelativeDeltas();
      this.remoteButtons = sample.buttons;
      this.sendReliable(encodeMouseRelPacket(this.nextSeq(), this.remoteButtons, 0, 0, ts));
      return;
    }
    const proj = projectClientPoint(sample.clientX, sample.clientY, rect, this.streamWidth, this.streamHeight, this.objectFit);
    if (this.rejectLetterboxInput && !proj.insideContent) return;
    this.cursorNormX = proj.normX;
    this.cursorNormY = proj.normY;
    this.remoteButtons = sample.buttons;
    this.sendReliable(encodeMouseAbsPacket(this.nextSeq(), this.remoteButtons, proj.hidX, proj.hidY, ts));
  }

  handlePointerMove(sample: PointerSample, rect: MinimalElementRect): void {
    if (sample.pointerType === 'touch') { this.handleTouchMove(sample, rect); return; }
    if (this.pointerLocked) {
      this.queueRelativeDelta(sample.movementX ?? 0, sample.movementY ?? 0, sample.buttons);
      return;
    }
    const proj = projectClientPoint(sample.clientX, sample.clientY, rect, this.streamWidth, this.streamHeight, this.objectFit);
    if (this.rejectLetterboxInput && !proj.insideContent) return;
    this.cursorNormX = proj.normX;
    this.cursorNormY = proj.normY;
    const buttonChanged = sample.buttons !== this.remoteButtons;
    this.remoteButtons = sample.buttons;
    const pkt = encodeMouseAbsPacket(this.nextSeq(), this.remoteButtons, proj.hidX, proj.hidY, sample.timeStamp ?? this.now());
    if (buttonChanged) this.sendReliable(pkt);
    else this.sendReplaceable(pkt);
  }

  handlePointerUp(sample: PointerSample, rect: MinimalElementRect): void {
    if (sample.pointerType === 'touch') { this.handleTouchUpOrCancel(sample, rect, false); return; }
    const ts = sample.timeStamp ?? this.now();
    if (this.pointerLocked) {
      this.flushRelativeDeltas();
      this.remoteButtons = sample.buttons;
      this.sendReliable(encodeMouseRelPacket(this.nextSeq(), this.remoteButtons, 0, 0, ts));
      return;
    }
    // Never drop pointerup inside black bars — prevents permanently stuck remote buttons.
    const proj = projectClientPoint(sample.clientX, sample.clientY, rect, this.streamWidth, this.streamHeight, this.objectFit);
    this.cursorNormX = proj.normX;
    this.cursorNormY = proj.normY;
    this.remoteButtons = sample.buttons;
    this.sendReliable(encodeMouseAbsPacket(this.nextSeq(), this.remoteButtons, proj.hidX, proj.hidY, ts));
  }

  handlePointerCancel(sample: PointerSample, rect: MinimalElementRect): void {
    if (sample.pointerType === 'touch') { this.handleTouchUpOrCancel(sample, rect, true); return; }
    this.releaseAll(RELEASE_REASON.POINTER_CANCEL);
  }

  handleWheel(deltaX: number, deltaY: number, clientX: number, clientY: number, rect: MinimalElementRect): void {
    let hidX = Math.round(this.cursorNormX * 65535);
    let hidY = Math.round(this.cursorNormY * 65535);
    if (!this.pointerLocked) {
      const proj = projectClientPoint(clientX, clientY, rect, this.streamWidth, this.streamHeight, this.objectFit);
      if (this.rejectLetterboxInput && !proj.insideContent) return;
      hidX = proj.hidX;
      hidY = proj.hidY;
    }
    this.sendReliable(encodeMouseWheelPacket(this.nextSeq(), this.remoteButtons, hidX, hidY, deltaX, deltaY, this.now()));
  }

  private handleTouchDown(sample: PointerSample, rect: MinimalElementRect): void {
    const ts = sample.timeStamp ?? this.now();
    if (this.touchMode === 'passthrough') {
      const proj = projectClientPoint(sample.clientX, sample.clientY, rect, this.streamWidth, this.streamHeight, this.objectFit);
      if (this.rejectLetterboxInput && !proj.insideContent) return;
      const slot = this.contactPool.allocate(sample.pointerId);
      if (slot === null) return;
      this.sendReliable(encodeTouchContactPacket(
        this.nextSeq(), TOUCH_PHASE.DOWN, slot, proj.hidX, proj.hidY,
        (sample.width ?? 16) * 0.5, (sample.height ?? 16) * 0.5, sample.twist ?? 0, sample.pressure ?? 1.0, ts,
      ));
      return;
    }

    if (this.activeTouches.size === 0) {
      this.maxConcurrentTouches = 0;
      this.gestureMovedBeyondSlop = false;
      this.longPressTriggered = false;
      this.directDragging = false;
      this.twoFingerKind = 'undecided';
      this.twoFingerScrollAccumX = 0;
      this.twoFingerScrollAccumY = 0;
      this.twoFingerPinchAccum = 0;
    }
    this.activeTouches.set(sample.pointerId, {
      id: sample.pointerId, startX: sample.clientX, startY: sample.clientY,
      lastX: sample.clientX, lastY: sample.clientY, startTime: ts, lastTime: ts,
    });
    this.maxConcurrentTouches = Math.max(this.maxConcurrentTouches, this.activeTouches.size);

    if (this.activeTouches.size === 1 && this.touchMode === 'direct') {
      const proj = projectClientPoint(sample.clientX, sample.clientY, rect, this.streamWidth, this.streamHeight, this.objectFit);
      if (this.rejectLetterboxInput && !proj.insideContent) { this.activeTouches.delete(sample.pointerId); return; }
      this.cursorNormX = proj.normX;
      this.cursorNormY = proj.normY;
      this.cancelLongPressTimer();
      this.longPressTimer = this.setTimer(() => {
        this.longPressTimer = null;
        if (this.activeTouches.size === 1 && !this.gestureMovedBeyondSlop) {
          this.longPressTriggered = true;
          this.emitVirtualClick(2, Math.round(this.cursorNormX * 65535), Math.round(this.cursorNormY * 65535));
        }
      }, this.longPressMs);
    } else {
      this.cancelLongPressTimer();
      if (this.activeTouches.size === 2) {
        this.twoFingerPinchRefDist = this.computeTwoFingerDistance();
        this.twoFingerKind = 'undecided';
      }
    }
  }

  private handleTouchMove(sample: PointerSample, rect: MinimalElementRect): void {
    const ts = sample.timeStamp ?? this.now();
    if (this.touchMode === 'passthrough') {
      const slot = this.contactPool.get(sample.pointerId);
      if (slot === undefined) return;
      const proj = projectClientPoint(sample.clientX, sample.clientY, rect, this.streamWidth, this.streamHeight, this.objectFit);
      this.sendReplaceable(encodeTouchContactPacket(
        this.nextSeq(), TOUCH_PHASE.MOVE, slot, proj.hidX, proj.hidY,
        (sample.width ?? 16) * 0.5, (sample.height ?? 16) * 0.5, sample.twist ?? 0, sample.pressure ?? 1.0, ts,
      ));
      return;
    }

    const touch = this.activeTouches.get(sample.pointerId);
    if (!touch) return;
    const dx = sample.clientX - touch.lastX;
    const dy = sample.clientY - touch.lastY;
    const dt = Math.max(1, ts - touch.lastTime);
    touch.lastX = sample.clientX;
    touch.lastY = sample.clientY;
    touch.lastTime = ts;

    if (Math.hypot(touch.lastX - touch.startX, touch.lastY - touch.startY) >= this.tapSlopPx) {
      this.gestureMovedBeyondSlop = true;
      this.cancelLongPressTimer();
    }

    if (this.activeTouches.size === 1 && this.maxConcurrentTouches === 1) {
      if (this.longPressTriggered) return;
      if (this.touchMode === 'trackpad') {
        const c = computeVideoContentRect(rect.width, rect.height, this.streamWidth, this.streamHeight, this.objectFit);
        if (c.width <= 0 || c.height <= 0) return;
        const gain = 1 + Math.min(3.0, (Math.hypot(dx, dy) / dt) * this.trackpadAccelGain);
        this.cursorNormX = clamp(this.cursorNormX + (dx * gain) / c.width, 0, 1);
        this.cursorNormY = clamp(this.cursorNormY + (dy * gain) / c.height, 0, 1);
        this.sendReplaceable(encodeMouseAbsPacket(this.nextSeq(), this.remoteButtons, Math.round(this.cursorNormX * 65535), Math.round(this.cursorNormY * 65535), ts));
      } else {
        const proj = projectClientPoint(sample.clientX, sample.clientY, rect, this.streamWidth, this.streamHeight, this.objectFit);
        this.cursorNormX = proj.normX;
        this.cursorNormY = proj.normY;
        if (this.gestureMovedBeyondSlop && !this.directDragging) {
          this.directDragging = true;
          this.remoteButtons |= 1;
          const start = projectClientPoint(touch.startX, touch.startY, rect, this.streamWidth, this.streamHeight, this.objectFit);
          this.sendReliable(encodeMouseAbsPacket(this.nextSeq(), this.remoteButtons, start.hidX, start.hidY, ts));
        }
        if (this.directDragging) {
          this.sendReplaceable(encodeMouseAbsPacket(this.nextSeq(), this.remoteButtons, proj.hidX, proj.hidY, ts));
        }
      }
      return;
    }

    if (this.activeTouches.size === 2) {
      this.handleTwoFingerMove(dx, dy, ts);
    }
  }

  private handleTwoFingerMove(dx: number, dy: number, ts: number): void {
    const curDist = this.computeTwoFingerDistance();
    const pinchDelta = curDist - this.twoFingerPinchRefDist;

    if (this.twoFingerKind === 'undecided') {
      const [t0, t1] = Array.from(this.activeTouches.values());
      const v0x = t0.lastX - t0.startX, v0y = t0.lastY - t0.startY;
      const v1x = t1.lastX - t1.startX, v1y = t1.lastY - t1.startY;
      const d0 = Math.hypot(v0x, v0y), d1 = Math.hypot(v1x, v1y);
      if (d0 >= this.tapSlopPx && d1 >= this.tapSlopPx) {
        this.twoFingerKind = (v0x * v1x + v0y * v1y) / (d0 * d1) < 0 ? 'pinch' : 'scroll';
      } else {
        const centroidMove = Math.hypot((v0x + v1x) * 0.5, (v0y + v1y) * 0.5);
        if (Math.abs(pinchDelta) < this.tapSlopPx * 2 && centroidMove < this.tapSlopPx * 2) return;
        this.twoFingerKind = Math.abs(pinchDelta) > centroidMove ? 'pinch' : 'scroll';
      }
    }

    const hidX = Math.round(this.cursorNormX * 65535);
    const hidY = Math.round(this.cursorNormY * 65535);

    if (this.twoFingerKind === 'scroll') {
      this.twoFingerScrollAccumX += dx * 0.5;
      this.twoFingerScrollAccumY += dy * 0.5;
      while (Math.abs(this.twoFingerScrollAccumY) >= this.scrollStepPx) {
        const sign = this.twoFingerScrollAccumY > 0 ? 1 : -1;
        this.twoFingerScrollAccumY -= sign * this.scrollStepPx;
        this.sendReliable(encodeMouseWheelPacket(this.nextSeq(), this.remoteButtons, hidX, hidY, 0, sign * 120, ts));
      }
      while (Math.abs(this.twoFingerScrollAccumX) >= this.scrollStepPx) {
        const sign = this.twoFingerScrollAccumX > 0 ? 1 : -1;
        this.twoFingerScrollAccumX -= sign * this.scrollStepPx;
        this.sendReliable(encodeMouseWheelPacket(this.nextSeq(), this.remoteButtons, hidX, hidY, sign * 120, 0, ts));
      }
    } else if (this.twoFingerKind === 'pinch') {
      this.twoFingerPinchAccum += curDist - this.twoFingerPinchRefDist;
      this.twoFingerPinchRefDist = curDist;
      while (Math.abs(this.twoFingerPinchAccum) >= this.pinchStepPx) {
        const sign = this.twoFingerPinchAccum > 0 ? 1 : -1;
        this.twoFingerPinchAccum -= sign * this.pinchStepPx;
        this.setVirtualCtrl(true, ts);
        this.sendReliable(encodeMouseWheelPacket(this.nextSeq(), this.remoteButtons, hidX, hidY, 0, sign * 120, ts));
        this.setVirtualCtrl(false, ts);
      }
    }
  }

  private handleTouchUpOrCancel(sample: PointerSample, rect: MinimalElementRect, canceled: boolean): void {
    const ts = sample.timeStamp ?? this.now();
    if (this.touchMode === 'passthrough') {
      const slot = this.contactPool.release(sample.pointerId);
      if (slot === undefined) return;
      const proj = projectClientPoint(sample.clientX, sample.clientY, rect, this.streamWidth, this.streamHeight, this.objectFit);
      this.sendReliable(encodeTouchContactPacket(
        this.nextSeq(), canceled ? TOUCH_PHASE.CANCEL : TOUCH_PHASE.UP, slot, proj.hidX, proj.hidY, 0, 0, sample.twist ?? 0, 0, ts,
      ));
      return;
    }

    const touch = this.activeTouches.get(sample.pointerId);
    this.activeTouches.delete(sample.pointerId);
    this.cancelLongPressTimer();
    if (canceled) { this.releaseAll(RELEASE_REASON.POINTER_CANCEL); return; }
    if (this.activeTouches.size > 0) return;

    this.setVirtualCtrl(false, ts);
    if (this.directDragging) {
      this.directDragging = false;
      this.remoteButtons &= ~1;
      const proj = projectClientPoint(sample.clientX, sample.clientY, rect, this.streamWidth, this.streamHeight, this.objectFit);
      this.sendReliable(encodeMouseAbsPacket(this.nextSeq(), this.remoteButtons, proj.hidX, proj.hidY, ts));
      return;
    }
    if (this.longPressTriggered) { this.longPressTriggered = false; return; }

    if (!this.gestureMovedBeyondSlop && touch && ts - touch.startTime <= this.tapMaxMs) {
      const btnMask = this.maxConcurrentTouches === 1 ? 1 : this.maxConcurrentTouches === 2 ? 2 : this.maxConcurrentTouches === 3 ? 4 : 0;
      if (btnMask !== 0) {
        let hidX = Math.round(this.cursorNormX * 65535);
        let hidY = Math.round(this.cursorNormY * 65535);
        if (this.touchMode === 'direct' && btnMask === 1) {
          const dt = ts - this.lastDirectTapTime;
          const dist = Math.hypot(sample.clientX - this.lastDirectTapClientX, sample.clientY - this.lastDirectTapClientY);
          if (dt <= this.doubleTapSnapMs && dist <= this.doubleTapSnapPx) {
            hidX = this.lastDirectTapHidX;
            hidY = this.lastDirectTapHidY;
          } else {
            this.lastDirectTapClientX = sample.clientX;
            this.lastDirectTapClientY = sample.clientY;
            this.lastDirectTapHidX = hidX;
            this.lastDirectTapHidY = hidY;
          }
          this.lastDirectTapTime = ts;
        }
        this.emitVirtualClick(btnMask, hidX, hidY);
      }
    }
  }

  private emitVirtualClick(buttonMask: number, hidX: number, hidY: number): void {
    const ts = this.now();
    this.sendReliable(encodeMouseAbsPacket(this.nextSeq(), this.remoteButtons | buttonMask, hidX, hidY, ts));
    this.sendReliable(encodeMouseAbsPacket(this.nextSeq(), this.remoteButtons & ~buttonMask, hidX, hidY, ts));
  }

  private setVirtualCtrl(pressed: boolean, ts: number): void {
    if (this.virtualCtrlDown === pressed) return;
    this.virtualCtrlDown = pressed;
    this.sendReliable(encodeKeyModifierPacket(this.nextSeq(), MODIFIER_KEY.CTRL_LEFT, pressed, ts));
  }

  private computeTwoFingerDistance(): number {
    const touches = Array.from(this.activeTouches.values());
    return touches.length < 2 ? 0 : Math.hypot(touches[1].lastX - touches[0].lastX, touches[1].lastY - touches[0].lastY);
  }

  private cancelLongPressTimer(): void {
    if (this.longPressTimer !== null) { this.clearTimer(this.longPressTimer); this.longPressTimer = null; }
  }

  /** Release all held buttons, virtual modifiers, and active touch contacts cleanly. */
  releaseAll(reason: ReleaseReason = RELEASE_REASON.MANUAL): void {
    this.cancelLongPressTimer();
    this.flushRelativeDeltas();
    const ts = this.now();
    for (const [, slot] of this.contactPool.activeEntries()) {
      this.sendReliable(encodeTouchContactPacket(
        this.nextSeq(), TOUCH_PHASE.CANCEL, slot, Math.round(this.cursorNormX * 65535), Math.round(this.cursorNormY * 65535), 0, 0, 0, 0, ts,
      ));
    }
    this.contactPool.clear();
    this.activeTouches.clear();
    this.directDragging = false;
    this.longPressTriggered = false;
    if (this.virtualCtrlDown) this.setVirtualCtrl(false, ts);
    if (this.remoteButtons !== 0) {
      this.remoteButtons = 0;
      this.sendReliable(this.pointerLocked
        ? encodeMouseRelPacket(this.nextSeq(), 0, 0, 0, ts)
        : encodeMouseAbsPacket(this.nextSeq(), 0, Math.round(this.cursorNormX * 65535), Math.round(this.cursorNormY * 65535), ts));
    }
    this.sendReliable(encodeReleaseAllPacket(this.nextSeq(), reason));
  }

  dispose(): void { this.releaseAll(RELEASE_REASON.TRANSPORT_DISCONNECT); }
}

export interface DomEventTargetLike {
  addEventListener(type: string, listener: (ev: any) => void, options?: any): void;
  removeEventListener(type: string, listener: (ev: any) => void, options?: any): void;
}

/** Attach <video>/<canvas>, window, and document lifecycle listeners to a StreamingInputBridge. */
export function attachStreamingInputBridge(
  surface: DomEventTargetLike & { getBoundingClientRect(): MinimalElementRect },
  bridge: StreamingInputBridge,
  win: DomEventTargetLike,
  doc: DomEventTargetLike & { hidden?: boolean; pointerLockElement?: unknown },
): () => void {
  const toSample = (ev: any): PointerSample => ({
    pointerId: ev.pointerId ?? 1,
    pointerType: ev.pointerType === 'touch' ? 'touch' : ev.pointerType === 'pen' ? 'pen' : 'mouse',
    clientX: ev.clientX ?? 0, clientY: ev.clientY ?? 0,
    movementX: ev.movementX ?? 0, movementY: ev.movementY ?? 0,
    buttons: ev.buttons ?? 0,
    width: ev.width, height: ev.height, twist: ev.twist, pressure: ev.pressure, timeStamp: ev.timeStamp,
  });

  const onPointerDown = (ev: any): void => {
    ev.preventDefault?.();
    if ('setPointerCapture' in surface && typeof (surface as any).setPointerCapture === 'function') {
      try { (surface as any).setPointerCapture(ev.pointerId); } catch { /* ignore */ }
    }
    bridge.handlePointerDown(toSample(ev), surface.getBoundingClientRect());
  };
  const onPointerMove = (ev: any): void => {
    const rect = surface.getBoundingClientRect();
    const coalesced = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : null;
    if (Array.isArray(coalesced) && coalesced.length > 0 && ev.pointerType === 'mouse' && doc.pointerLockElement === surface) {
      for (const sample of coalesced) bridge.handlePointerMove(toSample(sample), rect);
      return;
    }
    bridge.handlePointerMove(toSample(ev), rect);
  };
  const onPointerUp = (ev: any): void => bridge.handlePointerUp(toSample(ev), surface.getBoundingClientRect());
  const onPointerCancel = (ev: any): void => bridge.handlePointerCancel(toSample(ev), surface.getBoundingClientRect());
  const onWheel = (ev: any): void => {
    ev.preventDefault?.();
    const scale = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 480 : 1;
    bridge.handleWheel((ev.deltaX ?? 0) * scale, (ev.deltaY ?? 0) * scale, ev.clientX ?? 0, ev.clientY ?? 0, surface.getBoundingClientRect());
  };
  const onContextMenu = (ev: any): void => ev.preventDefault?.();
  const onPointerLockChange = (): void => bridge.setPointerLocked(doc.pointerLockElement === surface);
  const onBlur = (): void => bridge.releaseAll(RELEASE_REASON.BLUR);
  const onVisibilityChange = (): void => { if (doc.hidden) bridge.releaseAll(RELEASE_REASON.VISIBILITY_HIDDEN); };

  surface.addEventListener('pointerdown', onPointerDown);
  surface.addEventListener('pointermove', onPointerMove);
  surface.addEventListener('pointerup', onPointerUp);
  surface.addEventListener('pointercancel', onPointerCancel);
  surface.addEventListener('wheel', onWheel, { passive: false });
  surface.addEventListener('contextmenu', onContextMenu);
  doc.addEventListener('pointerlockchange', onPointerLockChange);
  doc.addEventListener('visibilitychange', onVisibilityChange);
  win.addEventListener('blur', onBlur);

  return () => {
    surface.removeEventListener('pointerdown', onPointerDown);
    surface.removeEventListener('pointermove', onPointerMove);
    surface.removeEventListener('pointerup', onPointerUp);
    surface.removeEventListener('pointercancel', onPointerCancel);
    surface.removeEventListener('wheel', onWheel, { passive: false });
    surface.removeEventListener('contextmenu', onContextMenu);
    doc.removeEventListener('pointerlockchange', onPointerLockChange);
    doc.removeEventListener('visibilitychange', onVisibilityChange);
    win.removeEventListener('blur', onBlur);
    bridge.dispose();
  };
}
```

---

## 40.6 Workaround Triage Matrix (`WST01`–`WST10`) & Verification Test Matrix (`TST01`–`TST10`)

### 40.6.1 Workaround Triage Matrix (`WST01`–`WST10`)

| ID | Streaming Input Hazard / Protocol Quirk | Affected Stacks & Platforms | Status | Minimal Verified Fix | Test Tier |
| --- | --- | --- | --- | --- | --- |
| **`WST01`** | Sending relative mouse deltas (`movementX/Y`) or button/key/touch edge transitions over `{ ordered: false, maxRetransmits: 0 }` causes permanent camera/cursor drift and stuck buttons (`moonlight-common-c InputStream.c:628-633`) | WebRTC `RTCDataChannel`, WebTransport Datagrams, custom UDP clients | **`MUST WORKAROUND`** | Route **all** relative deltas, button/key transitions, touch `DOWN`/`UP`/`CANCEL`, and `RELEASE_ALL` over an **ordered, reliable** channel; reserve unreliable channels strictly for replaceable absolute moves tagged with monotonic `uint32 seq`. | **Tier 1 (Unit)** + **Tier 3 (Netem 2% Loss)** |
| **`WST02`** | Sending high-frequency (`120–250 Hz`) absolute pointer/touch moves over a single TCP WebSocket triggers HoL blocking and `200+ ms` freeze/rubber-banding on `1–2%` packet loss | noVNC, Apache Guacamole, WebSocket VDI gateways | **`MUST WORKAROUND`** | Migrate replaceable absolute moves to WebRTC `RTCDataChannel` (`maxRetransmits: 0`) or `WebTransport` Datagrams (cross-engine in Safari 26.4+); when forced onto WebSocket, throttle moves (`~17 ms`, noVNC `rfb.js:47`) and drop queued moves above a `bufferedAmount` ceiling. | **Tier 3 (Netem 2% Loss + 50 ms RTT)** |
| **`WST03`** | Unthrottled `1000–8000 Hz` gaming mouse `pointerrawupdate` / coalesced bursts flood `RTCDataChannel` (`~8,000 pkt/s`, `> 6 Mbps`) and cause SCTP bufferbloat; Sunshine `src/input.cpp:1890, 1893, 1930, 1950` also has an inverted `!__builtin_add_overflow` guard breaking server-side delta batching | Desktop Chromium/Firefox/Safari + high-Hz USB mice; Sunshine `9ddaadcd2` | **`MUST WORKAROUND`** | Sum `movementX`/`movementY` client-side and flush at `120–250 Hz` (`4–8 ms`), flushing immediately before any button transition, preserving fractional remainders, and splitting sums outside `[-32768, 32767]`. | **Tier 1 (Unit)** + **Tier 4 (8000 Hz Mouse)** |
| **`WST04`** | Rejecting `pointerup` inside `object-fit: contain` letterbox/pillarbox black bars leaves remote mouse button permanently held after an edge drag | All browser `<video>` / `<canvas>` streaming clients | **`MUST WORKAROUND`** | Reject `pointerdown`, idle `pointermove`, and `wheel` outside `[0, 1]²`, but **always clamp and forward** active drag moves and `pointerup` reliably alongside `setPointerCapture(pointerId)`. | **Tier 1 (Unit)** + **Tier 2 (Playwright)** |
| **`WST05`** | Server-rendered cursor baked into H.264/AV1 stream trails `30–147 ms` behind local OS cursor (double-cursor visual split); TightVNC 2.8.11 emits no initial cursor shape (`noVNC rfb.js:239-248`) | WebRTC / VNC / RDP web viewers | **`MUST WORKAROUND`** | Suppress cursor in host video capture and render out-of-band `CursorShapeInfo` + hotspot client-side (`mouse_shape_pump.cc:56-106`); provide a fallback dot/arrow cursor until first server shape arrives, and honor `HostCursorPosition` handoff on server warp. | **Tier 2 (Playwright)** + **Tier 4 (Visual RTT Rig)** |
| **`WST06`** | Single-press `Escape` exits Pointer Lock & Fullscreen on Firefox and Safari because `navigator.keyboard.lock()` is Chromium-only (BCD `e80a913a`); `requestPointerLock({ unadjustedMovement: true })` rejects with `NotSupportedError` on Chrome Linux and iOS Safari | Firefox Desktop, Safari macOS, Chrome Linux, iPadOS Safari | **`MUST WORKAROUND`** | Call `requestPointerLock({ unadjustedMovement: true })` **before** `requestFullscreen()`, catch `NotSupportedError` to retry plain `requestPointerLock()`, feature-detect `navigator.keyboard?.lock?.(['Escape'])`, and display a fallback remote-`Esc` remap HUD on Firefox/Safari. | **Tier 3 (Cross-Browser WebDriver)** |
| **`WST07`** | Client-side touch slop or `1€` smoothing stacked ahead of native `[MS-RDPEI]` / CRD `TouchEvent` / Sunshine `SS_TOUCH` creates double-slop (`20–32 px`) and double-latency; Windows `InjectTouchInput` cancels stationary contacts after `~1 s` (`touch_injector_win.h:75`) | Windows hosts receiving native multi-touch (`RDPEI`, CRD, Sunshine) | **`MUST WORKAROUND`** | Bypass all client slop/smoothing in native `passthrough` mode; on Windows hosts, re-inject all unchanged active contacts as `POINTER_FLAG_UPDATE` on every frame and run a `100 ms` keep-alive re-injection timer for stationary touches. | **Tier 3 (Win Host Integration)** + **Tier 4 (Touch Hardware)** |
| **`WST08`** | Large/negative browser `Touch.identifier` / `pointerId` overflows bounded remote contact slot tables (`[MS-RDPEI]`, `uinput` `ABS_MT_SLOT`); `apache/guacamole-client` omits `touchcancel` listeners across `Touch.js` and `Mouse.js` | Mobile Safari/Chrome -> RDP `RDPEI`, Linux `uinput`, Guacamole | **`MUST WORKAROUND`** | Remap browser pointer IDs through a bounded `ContactSlotPool` (`0..maxContacts-1`, mirroring Guacamole `Touch.js:115-162`) and bind `pointercancel` / `touchcancel` unconditionally to emit `TOUCH_CANCEL` and release active slots. | **Tier 1 (Unit)** + **Tier 4 (iOS/Android)** |
| **`WST09`** | Fingertip occlusion hides `12–16 px` Win32 targets on phones (`~3.2 CSS px`), finger tap jitter (`10–35 px`) fails remote `4 px` double-click (`SM_CXDOUBLECLK`), and `noVNC rfb.js:1447` sends redundant `ControlLeft` key-ups during pinch | Mobile browsers controlling desktop OSes over VNC / RDP / WebRTC | **`MUST WORKAROUND`** | Default phones to **Relative Trackpad Mode** (visible cursor + velocity acceleration), snap direct-mode double-taps within `48–50 px` / `600 ms` to Tap 1's coordinates (`noVNC rfb.js:1295-1324`), and emit `Ctrl` down/up strictly around discrete pinch wheel steps. | **Tier 1 (Unit)** + **Tier 4 (Phone / Tablet)** |
| **`WST10`** | Tab `blur`, `visibilitychange(hidden)`, Pointer Lock loss, or abrupt ICE/WebSocket disconnect mid-drag leaves mouse buttons, `Ctrl`, keys, or touch contacts permanently held on the remote host | All browser streaming clients & remote hosts | **`MUST WORKAROUND`** | Emit `releaseAll()` (`TOUCH_CANCEL` + modifier up + `buttons: 0` + `RELEASE_ALL` PDU) on `blur`, `visibilitychange`, `pointerlockchange`, `pointercancel`, and channel close, paired with a host-side disconnect reset (`reset_input_state`) and `1.5–5 s` inactivity watchdog. | **Tier 1 (Unit)** + **Tier 2 (Playwright)** + **Tier 3 (Host Disconnect)** |

### 40.6.2 Streaming Input Verification Test Matrix (`TST01`–`TST10`)

| Test ID | Scenario | Exact Assertions | Test Tier |
| --- | --- | --- | --- |
| **`TST01`** | **Letterbox & pillarbox `object-fit: contain` projection + black-bar `pointerup` survival** | Map a `1920×1080` stream inside a `1000×1000` element (`offsetY = 218.75`, `height = 562.5`) and a `1200×900` stream inside `1600×900` (`offsetX = 200`). Assert presses inside black bars are rejected (`insideContent === false`), center projects to `(hidX=32768, hidY=32768)`, and dragging from center into a black bar + releasing `pointerup` still emits a clamped reliable `buttons: 0` packet. | **Tier 1 (Unit)** & **Tier 2 (Playwright)** |
| **`TST02`** | **Dual-channel reliability & ordering invariant under simulated packet loss** | Inject `2%` random drop + `10 ms` jitter on the unreliable channel while keeping the reliable channel intact. Execute 500 absolute moves, 20 clicks, 10 drags, and 100 relative Pointer Lock flicks. Assert **zero** stuck buttons, **zero** dropped clicks, **zero** relative delta drift (`Σdx_host === Σdx_client`), and monotonic `seq` gating drops stale reordered absolute moves. | **Tier 1 (Unit)** & **Tier 3 (tc-netem Harness)** |
| **`TST03`** | **`8000 Hz` coalesced relative mouse burst pacing & `int16_t` overflow splitting** | Feed `64` `pointermove` samples over `8 ms` (`0.125 ms` spacing, `movementX = +1.5, movementY = -0.5`) followed immediately by `pointerdown(buttons: 1)` after a `+10, +5` move; then feed `+40000, -40000`. Assert <= `2` 16-byte reliable packets for the `64`-sample burst summing to exact `(+96, -32)`, motion flushed *before* `buttons: 1`, and `+40000/-40000` cleanly split into two `int16_t`-safe packets summing to `(+40000, -40000)`. | **Tier 1 (Unit)** & **Tier 4 (8000 Hz Mouse)** |
| **`TST04`** | **Backpressure-aware coalescing without dropping state transitions** | Set `transport.getBufferedAmount() > maxBufferedBytes` (`16 KiB`). Dispatch 20 idle absolute moves followed by `pointerdown(buttons: 1)` and `pointerup(buttons: 0)`. Assert replaceable moves are suppressed while buffered, but both `pointerdown` and `pointerup` traverse `sendReliable` with zero drops. | **Tier 1 (Unit)** |
| **`TST05`** | **Relative Trackpad Mode ergonomics (1F move, 1F/2F/3F taps, 2F scroll, 2F pinch)** | In `touchMode: 'trackpad'`: **(a)** 1F drag moves `cursorNorm` smoothly without emitting clicks; **(b)** 1F/2F/3F taps emit `buttons: 1 / 2 / 4` down+up pairs; **(c)** 2F parallel drag emits `MOUSE_WHEEL` `±120` ticks; **(d)** 2F opposite-direction spread emits `KEY_MODIFIER(CTRL_LEFT, true)` → `MOUSE_WHEEL(+120)` → `KEY_MODIFIER(CTRL_LEFT, false)` with zero stray `Ctrl` releases on sub-threshold moves. | **Tier 1 (Unit)** & **Tier 2 (Playwright Mobile)** |
| **`TST06`** | **Direct Touch Mode double-tap coordinate snap & long-press right-click** | In `touchMode: 'direct'`: **(a)** dispatch Tap 1 at `(500, 280)` and Tap 2 `180 ms` later at `(514, 285)` (`14.8 px` jitter) — assert Tap 2's emitted `(hidX, hidY)` equals Tap 1's exact coordinates; **(b)** hold stationary finger for `500 ms` — assert `buttons: 2` down+up fires once and lifting finger does not emit a duplicate left-click. | **Tier 1 (Unit)** & **Tier 4 (Touch Tablet)** |
| **`TST07`** | **Native `passthrough` touch mode: zero client slop & bounded `ContactSlotPool` remapping** | In `touchMode: 'passthrough'` (`maxTouchContacts: 10`), dispatch `pointerdown(pointerId: 987654)` → `pointermove(+1 px)` → `pointerup`. Assert `24`-byte `TOUCH_CONTACT` packets with `contactId === 0` (remapped from `987654`), `+1 px` move forwarded immediately with zero client slop suppression, and slot `0` freed on `UP` for reuse. | **Tier 1 (Unit)** & **Tier 3 (Win/Linux Host)** |
| **`TST08`** | **Pointer Lock `unadjustedMovement` fallback & `Keyboard.lock` graceful degradation** | Mock `requestPointerLock({ unadjustedMovement: true })` rejecting with `NotSupportedError` (Chrome Linux) and `navigator.keyboard === undefined` (Firefox/Safari). Assert client falls back to `requestPointerLock()` cleanly, enters relative mode on `pointerlockchange`, and enables the non-Chromium `Esc`-remap banner without uncaught exceptions. | **Tier 2 (Playwright)** & **Tier 3 (Firefox/Safari/Linux)** |
| **`TST09`** | **Windows host stationary touch `100 ms` keep-alive & full active-set re-injection** | Inject Finger A (`DOWN`) at `(200, 200)` and hold stationary for `1500 ms` while dragging Finger B (`400, 200 → 500, 200`). Verify the Windows host injector (`InjectTouchInput` / `[MS-RDPEI]`) re-emits Finger A as `UPDATE | INRANGE | INCONTACT` in every frame alongside Finger B and fires keep-alive updates every `~100 ms` so Windows does not cancel Finger A at `t ≈ 1000 ms`. | **Tier 3 (Windows Host CI)** |
| **`TST10`** | **Mid-drag / mid-touch stuck-input recovery (`blur`, `visibilitychange`, `pointercancel`, disconnect)** | Hold left mouse button (or 2 active `passthrough` touches) and trigger **(a)** `window.blur`, **(b)** `document.hidden = true` + `visibilitychange`, **(c)** `pointercancel`, and **(d)** abrupt transport drop. Assert client emits `TOUCH_CONTACT(CANCEL)` for every slot, clears virtual `Ctrl`, sends `buttons: 0`, and transmits `RELEASE_ALL(reason)`; assert host watchdog cancels all held inputs within `<= 5 s` when the transport severs silently. | **Tier 1 (Unit)**, **Tier 2 (Playwright)** & **Tier 3 (Host Disconnect)** |

---

**Navigation:** [← Ch. 38: Cross-Realm / Multi-Window, Lifecycles & CSS Overflow 5](../part_3_web_standards_and_css/38_cross_realm_multi_window_lifecycle_and_css_overflow_5.md) | [Master Index](../README.md) | [Ch. A: Hammer.js Evolution (v2.0 → v2.1 → v3.0) & Codebase Audit →](../appendices/appendix_a_hammerjs_v2_v3_comparison.md)
