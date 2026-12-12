<!-- Part 5 · Browser Quirks, WebKit GestureEvent & Trackpads | Chapter 31 | Internal Section Prefix: §32 -->
> **Part 5 · Browser Quirks, WebKit GestureEvent & Trackpads · Chapter 31** *(Internal section prefix: `§32`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 32: Trackpad Web API Mechanics — `WheelEvent` Cancelability, Scroll Latching, Hover/Coalescing, `scrollend`/Snap Lifecycles, `persistentDeviceId`, WebHID & Standards Archaeology

> **Chapter Cross-References & Scope Boundary:**
> This chapter (Book Chapter 31, internal prefix `§32`) is the engine-level and Web API companion to **Section 26 (Ch. 19)** (`26_trackpad_events_across_browsers.md`), which already covers why trackpads report `pointerType: "mouse"`, the 17×10 OS×Browser gesture exposure matrix, `WheelEvent.momentum` (Chrome 151+), Gecko's `DeltaModeCheckingState` property-read-order mutation, trackpad pinch `wheel+ctrlKey` formulas across Blink/Gecko/WebKit, `overscroll-behavior-x`, and the `TrackpadNormalizer` TypeScript helper. For macOS/iPadOS WebKit `GestureEvent` and Force Touch (`webkitmouseforce*`), see **Section 25 (Ch. 18)**. For general Event Timing / INP internals, see **Section 27**. For general Pointer Lock mechanics (`unadjustedMovement`, Escape cooldown, fullscreen ordering), see **Section 30 (§30.3.1)**.
>
> Everything below focuses strictly on the **remaining live-engine C++ mechanics, DOM event lifecycles, OS security walls, and W3C standards archaeology** governing trackpad input on the web.

### Source Provenance & Pinned Commits (Verified December 12, 2026)

| Repository | Pinned Commit SHA | Commit Date (UTC) | Primary Files Verified |
| --- | --- | --- | --- |
| `chromium/chromium` | `2ef011aa1245f6f5f8f4c53c12941a210d73e7f3` | 2026-12-12 | `components/input/mouse_wheel_event_queue.{h,cc}`, `components/input/fling_controller.cc`, `content/browser/renderer_host/input/mouse_wheel_phase_handler.{h,cc}`, `third_party/blink/public/mojom/input/input_event.mojom`, `third_party/blink/public/common/input/web_mouse_wheel_event.h`, `third_party/blink/renderer/core/events/{wheel_event.cc,wheel_event.idl,pointer_event_factory.cc}`, `third_party/blink/renderer/platform/widget/input/{input_handler_proxy.cc,main_thread_event_queue.cc,elastic_overscroll_controller.cc}`, `cc/input/{input_handler.cc,snap_fling_controller.cc}`, `third_party/blink/renderer/core/input/{event_handler.cc,mouse_event_manager.cc,mouse_wheel_event_manager.cc}`, `services/device/public/cpp/hid/{hid_blocklist.cc,hid_report_utils.cc}`, `services/device/hid/{hid_service_win.cc,hid_service_mac.cc,hid_service_linux.cc}` |
| `WebKit/WebKit` | `96a8957d8b076824b77778a320c22fa601ee06df` | 2026-12-12 | `Source/WebCore/page/{EventHandler.cpp,PointerLockController.cpp,LocalFrameView.cpp}`, `Source/WebCore/page/mac/EventHandlerMac.mm`, `Source/WebCore/platform/{PlatformWheelEvent.h,ScrollAnimator.cpp}`, `Source/WebCore/platform/mac/{PlatformEventFactoryMac.mm,ScrollingEffectsController.mm}`, `Source/WebCore/dom/{WheelEvent.idl,WheelEvent.cpp}`, `Source/WebCore/page/scrolling/{ScrollLatchingController.cpp,ScrollingTreeLatchingController.cpp,ScrollingTree.cpp,ScrollingTreeScrollingNode.cpp,AsyncScrollingCoordinator.cpp}`, `Source/WebCore/page/scrolling/mac/ScrollingTreeScrollingNodeDelegateMac.mm`, `Source/WebKit/UIProcess/RemoteLayerTree/{RemoteScrollingCoordinatorProxy.cpp,RemoteScrollingTree.cpp}`, `Source/WebKit/WebProcess/WebPage/EventDispatcher.cpp` |
| `mozilla-firefox/firefox` | `935724ec422abe78319df96b43da22a28b2f6b7d` | 2026-12-12 | `gfx/layers/apz/src/{InputBlockState.cpp,InputQueue.cpp,AsyncPanZoomController.cpp,APZCTreeManager.cpp}`, `gfx/layers/apz/util/APZEventState.cpp`, `dom/events/{EventStateManager.cpp,WheelHandlingHelper.cpp,WheelEvent.cpp,PointerEvent.cpp,Event.cpp}`, `dom/webidl/{WheelEvent.webidl,MouseScrollEvent.webidl}`, `widget/{InputData.cpp,MouseEvents.h}`, `layout/base/PresShell.cpp`, `layout/generic/ScrollContainerFrame.cpp`, `modules/libpref/init/StaticPrefList.yaml` |
| `w3c/pointerevents` | `7affe62fa4332543f8b13c56292104e4e9dfa517` | 2026-10-08 | Issues `#206`, `#462`, `#587`; PRs `#643`, `#645` |
| `w3c/csswg-drafts` | `35ceacb13fbcfd73d313e9db364bd254e9d8f7ef` | 2026-12-12 | `cssom-view-1/Overview.bs`, `css-scroll-snap-2/Overview.bs` (PRs `#8205`, `#9515`, `#10215`, `#10288`) |
| `WICG/webhid` (`whatwg/hid`) | `3c85c594f30f89b3d4a35042926b3326ae4ddfab` | 2026-11-14 | `index.bs`, `blocklist.txt`, Issue `#125` |
| `mdn/browser-compat-data` | `5ffb51db7fe9e202154b881da5238a33c9cdb482` | 2026-12-11 | `api/{WheelEvent,PointerEvent,Element,Navigator,HID,Gamepad}.json` |
| `w3c/uievents` | `8c1b80982c16b10f28a210e4541ac799dbe39a51` | 2026-02-21 | Issue `#31` |
| `w3c/pointerlock` | `c2692a6b6016d67dd6b1e311e130f17a384826e8` | 2026-02-25 | `unadjustedMovement` & wheel targeting |
| `w3c/gamepad` | `ee8c1dd960618d4f2c18e53d8e0854bc45fa2817` | 2026-11-19 | PRs `#142`, `#198`; Issue `#239` |

---

## Table of Contents

- [32.1 `WheelEvent.cancelable` Flipping Mid-Gesture & Momentum Non-Cancelability](#321-wheeleventcancelable-flipping-mid-gesture--momentum-non-cancelability)
- [32.2 Wheel & Trackpad Scroll Latching (Wheel Transactions) Across All 3 Engines](#322-wheel--trackpad-scroll-latching-wheel-transactions-across-all-3-engines)
- [32.3 Wire-Level DOM Event Sequences: Tap-to-Click, Physical Click, Secondary Click, Drag, `persistentDeviceId` & INP](#323-wire-level-dom-event-sequences-tap-to-click-physical-click-secondary-click-drag-persistentdeviceid--inp)
- [32.4 Hover Synthesis During Trackpad Scroll, Coalesced Events & `pointerrawupdate` on Trackpads](#324-hover-synthesis-during-trackpad-scroll-coalesced-events--pointerrawupdate-on-trackpads)
- [32.5 Trackpad Scroll, `scrollsnapchanging`/`scrollsnapchange` & `scrollend` Lifecycles](#325-trackpad-scroll-scrollsnapchangingscrollsnapchange--scrollend-lifecycles)
- [32.6 Natural Scrolling, `webkitDirectionInvertedFromDevice` & Legacy Wheel APIs](#326-natural-scrolling-webkitdirectioninvertedfromdevice--legacy-wheel-apis)
- [32.7 Alternative & Edge Web APIs Touching Trackpads (`WebHID`, Pointer Lock, Gamepad Touchpads, Standards Archaeology)](#327-alternative--edge-web-apis-touching-trackpads-webhid-pointer-lock-gamepad-touchpads-standards-archaeology)
- [32.8 Workaround Matrix & Verification Tests](#328-workaround-matrix--verification-tests)

---

## 32.1 `WheelEvent.cancelable` Flipping Mid-Gesture & Momentum Non-Cancelability

A notorious class of trackpad gesture bugs happens when a web app attaches a non-passive `wheel` listener (`{ passive: false }`), inspects the first tick of a two-finger trackpad scroll, lets the browser scroll natively for a few frames (for example, while waiting for a nested pane to reach `scrollTop === 0`, or while accumulating a direction-lock threshold), and then calls `event.preventDefault()` on a **subsequent** `wheel` event in the same gesture — only to discover that **the browser ignores `preventDefault()` completely and keeps scrolling**.

The root cause is not a passive-listener mistake: **both Chromium and WebKit intentionally mutate `WheelEvent.cancelable` from `true` to `false` mid-gesture**, and **Gecko decouples compositor scrolling from late `preventDefault()` via its APZ input-block response contract**. Once a trackpad scroll gesture has begun scrolling on the compositor thread, waiting synchronously on the renderer main thread for every 60–120 Hz trackpad `wheel` event would re-introduce main-thread jank; therefore, all three engines lock in the "blocking vs. async" decision at the very start of the gesture.

### 32.1.1 Chromium / Blink: `DispatchType`, `send_wheel_events_async_` & `FlingController`

In Chromium, DOM `WheelEvent.cancelable` is derived **directly and exclusively** from `WebMouseWheelEvent::IsCancelable()`:

- **`third_party/blink/public/mojom/input/input_event.mojom:21-31`** (`2ef011aa12`):
  ```mojom
  enum DispatchType {
    // Event can be canceled.
    kBlocking,
    // Event can not be canceled.
    kEventNonBlocking,
    // All listeners are passive; not cancelable.
    kListenersNonBlockingPassive,
    // This value represents a state which would have normally blocking
    // but was forced to be non-blocking during fling; not cancelable.
    kListenersForcedNonBlockingDueToFling,
  };
  ```
- **`third_party/blink/public/common/input/web_mouse_wheel_event.h:110`** (`2ef011aa12`):
  ```cpp
  bool IsCancelable() const { return dispatch_type == DispatchType::kBlocking; }
  ```
- **`third_party/blink/renderer/core/events/wheel_event.cc:54-58`** (`2ef011aa12`):
  ```cpp
  initializer->setCancelable(event.IsCancelable());
  ```

Four distinct mechanisms transition a trackpad `wheel` event out of `DispatchType::kBlocking` (`cancelable: true`) into a non-cancelable state (`cancelable: false`):

1. **Mid-Gesture Flip (`send_wheel_events_async_` → `kEventNonBlocking`) — `components/input/mouse_wheel_event_queue.cc:249-259, 319-325`:**
   - When the first wheel event of a sequence (`phase == kPhaseBegan`) is dequeued in `MouseWheelEventQueue::TryForwardNextEventToRenderer()` (`:319-321`), Chromium resets `send_wheel_events_async_ = false;` so that the **first** event is dispatched as `kBlocking` (`cancelable: true`) and the browser waits for its renderer ACK.
   - When `ProcessMouseWheelAck()` runs (`:124-288`), if the renderer did **not** consume the event (`CanGenerateGestureScroll(ack_result)` returns `true`, i.e., `ack_result != kConsumed`, not `kPageZoom`, not touchscreen/autoscroll) and the event has non-zero delta (`needs_update`) with `phase == kPhaseBegan`:
     ```cpp
     // components/input/mouse_wheel_event_queue.cc:249-259
     if (needs_update && event_sent_for_gesture_ack_->event.phase ==
                             blink::WebMouseWheelEvent::kPhaseBegan) {
       send_wheel_events_async_ = true;
       if (!client_->IsWheelScrollInProgress()) {
         SendScrollBegin(scroll_update, synthetic);
       }
     }
     ```
   - For **every subsequent event** in that scroll sequence — including all `phase == kPhaseChanged`, `phase == kPhaseEnded`, and (on macOS) all OS-generated `momentum_phase == kPhaseBegan / kPhaseChanged / kPhaseEnded` events — `TryForwardNextEventToRenderer()` (`:322-325`) executes:
     ```cpp
     } else if (send_wheel_events_async_) {
       event_sent_for_gesture_ack_->event.dispatch_type =
           WebInputEvent::DispatchType::kEventNonBlocking;
     }
     ```
   - Result: Tick #1 (`kPhaseBegan`) arrives with `ev.cancelable === true`. Because your listener did not call `preventDefault()` on Tick #1, Tick #2 (`kPhaseChanged`) through the entire momentum tail arrive with **`ev.cancelable === false`**.
   - **Important Edge Case — Zero-Delta `kPhaseBegan` (`:244-259`):** If a platform emits `kPhaseBegan` with `delta_x == 0 && delta_y == 0`, `needs_update` is `false`, so Chromium does *not* flip `send_wheel_events_async_` yet and does not send `GestureScrollBegin` until the first non-zero delta arrives.
   - **Important Edge Case — Consumed `kPhaseBegan`:** If your listener *does* call `ev.preventDefault()` on Tick #1 (`kPhaseBegan`), `ack_result == kConsumed` → `CanGenerateGestureScroll` returns `false` → `send_wheel_events_async_` stays `false`, so subsequent active `kPhaseChanged` events remain **`cancelable: true`**! However, if you later let a `kPhaseChanged` tick go unconsumed, notice line 249 checks `phase == kPhaseBegan` — so `SendScrollBegin` fires at `:264-265` while `send_wheel_events_async_` remains `false` for that phase (keeping subsequent active ticks cancelable until a new gesture or browser-side fling starts).

2. **Browser-Side Touchpad Fling Generation (`FlingController` → `kEventNonBlocking`) — `components/input/fling_controller.cc:284-305`:**
   - On Windows Precision Touchpad, ChromeOS, and Linux Wayland/X11 (where Chromium runs browser-side fling physics rather than receiving OS `NSEvent` momentum ticks), `FlingController::ProcessGestureFlingStart()` (`:151-159`) first aborts the fling completely if `last_wheel_event_consumed_` is `true`.
   - When the fling *does* start, every synthetic momentum `WebMouseWheelEvent` generated by `FlingController::GenerateAndSendWheelEvents()` (`:284-305`) hardcodes:
     ```cpp
     // components/input/fling_controller.cc:295-302
     synthetic_wheel.event.momentum_phase = phase;
     synthetic_wheel.event.has_synthetic_phase = true;
     // Send wheel events nonblocking.
     synthetic_wheel.event.dispatch_type =
         WebInputEvent::DispatchType::kEventNonBlocking;
     ```
   - Thus, on Windows/Linux/ChromeOS, momentum wheel events are **unconditionally `cancelable: false`** (`ev.momentum === true` in Chrome 151+).
   - Similarly, synthetic latching-end wheel events emitted by `MouseWheelPhaseHandler::SendSyntheticWheelEventWithPhaseEnded()` (`content/browser/renderer_host/input/mouse_wheel_phase_handler.cc:196-197`) are always `kEventNonBlocking` (and have zero deltas, so Blink's `MouseWheelEventManager::HandleWheelEvent` at `mouse_wheel_event_manager.cc:54-57` clears `wheel_target_` and does not dispatch a DOM `wheel` event for `kPhaseEnded`/`kPhaseCancelled`).

3. **All-Passive Hit-Test Region (`kListenersNonBlockingPassive`) — `input_handler_proxy.cc:1155-1244` & `main_thread_event_queue.cc:533-544`:**
   - On the compositor thread, `InputHandlerProxy::HandleMouseWheel()` checks `input_handler_->HasBlockingWheelEventHandlerAt(position)`. If no non-passive `wheel` listener covers that hit-test region (e.g., only passive listeners, or a document/window listener forced passive by Chrome 73+'s document-level passive intervention), it returns `DID_NOT_HANDLE_NON_BLOCKING` (`kSetNonBlocking`).
   - `MainThreadEventQueue::HandleEvent()` (`third_party/blink/renderer/platform/widget/input/main_thread_event_queue.cc:533-544`) then rewrites `wheel_event->dispatch_type = WebInputEvent::DispatchType::kListenersNonBlockingPassive`, making even Tick #1 **`cancelable: false`**.
   - Calling `ev.preventDefault()` inside a document-level listener treated as passive triggers `WheelEvent::preventDefault()` (`wheel_event.cc:170-180`) to emit a DevTools/Reporting API `"PreventDefaultPassive"` intervention warning (`https://www.chromestatus.com/feature/6662647093133312`).

4. **Nuance on `kListenersForcedNonBlockingDueToFling` (`main_thread_event_queue.cc:500-518` vs. `:533-544`):**
   - Although `DispatchType::kListenersForcedNonBlockingDueToFling` sits in the shared `blink.mojom.DispatchType` enum used by both `WebTouchEvent` and `WebMouseWheelEvent`, inspecting live `MainThreadEventQueue::HandleEvent` (`main_thread_event_queue.cc:500-544`) and `InputHandlerProxy::HandleTouchStart` (`input_handler_proxy.cc:1661-1674`) reveals that `kListenersForcedNonBlockingDueToFling` is **only assigned inside the `if (is_touch)` branch** (forcing a `touchstart` + `touchmove` arriving during an active impl-thread fling to be non-cancelable). Trackpad `wheel` events during momentum instead become non-cancelable via **`kEventNonBlocking`** (via `send_wheel_events_async_` or `FlingController`) or **`kListenersNonBlockingPassive`** (via passive hit-test regions).

### 32.1.2 WebKit / Safari: `WheelEventProcessingSteps`, `WheelScrollGestureState` & `EventRegion` Sync/Async IPC

WebKit implements an almost isomorphic — yet architecturally distinct — mid-gesture cancelability state machine spanning UIProcess/ScrollingThread (`ScrollingTree`) and WebContent Main Thread (`EventHandler`):

- **DOM `cancelable` Binding — `Source/WebCore/page/EventHandler.cpp:3858-3859` (`96a8957d8b`):**
  ```cpp
  auto isCancelable = processingSteps.contains(WheelEventProcessingSteps::BlockingDOMEventDispatch)
      ? Event::IsCancelable::Yes : Event::IsCancelable::No;
  if (!element->dispatchWheelEvent(event, handling, isCancelable)) { ... }
  ```
  `WheelEvent::create(event, view, isCancelable)` (`Source/WebCore/dom/WheelEvent.cpp:66-103`) stores this directly as DOM `Event.cancelable`.

- **Step 1 — EventRegion Hit Test (`ScrollingTree::computeWheelProcessingSteps`, `Source/WebCore/page/scrolling/ScrollingTree.cpp:102-137`):**
  When a `PlatformWheelEvent` arrives in the UIProcess (`RemoteScrollingCoordinatorProxy::handleWheelEvent`, `Source/WebKit/UIProcess/RemoteLayerTree/RemoteScrollingCoordinatorProxy.cpp:276-302`) or WebProcess `EventDispatcher` (`Source/WebKit/WebProcess/WebPage/EventDispatcher.cpp:121-178`):
  1. **Legacy Synchronous Tracking Region (`eventTrackingRegions`)**: If the point hits a `TrackingType::Synchronous` wheel/mousewheel tracking region (`ScrollingTree.cpp:110-120`), WebKit returns `{ SynchronousScrolling, BlockingDOMEventDispatch }` (forces synchronous IPC round-trip to main thread; `cancelable: true`).
  2. **Modern `ENABLE(WHEEL_EVENT_REGIONS)` (`EventListenerRegionType`, `ScrollingTree.cpp:122-135`)**:
     - If the point has `EventListenerRegionType::NonPassiveWheel`:
       - If `m_treeState.gestureState == WheelScrollGestureState::NonBlocking`, WebKit downgrades to **`{ AsyncScrolling, NonBlockingDOMEventDispatch }`** (`cancelable: false`!).
       - Otherwise (`std::nullopt` or `Blocking`), WebKit returns **`{ SynchronousScrolling, BlockingDOMEventDispatch }`** (`cancelable: true`, main-thread sync IPC).
     - If the point has only `EventListenerRegionType::Wheel` (passive listeners): returns **`{ AsyncScrolling, NonBlockingDOMEventDispatch }`** (`cancelable: false`, async IPC — UIProcess scrolls immediately!).
     - If no listener covers the point: returns **`{ AsyncScrolling }`** (no DOM `wheel` IPC at all!).

- **Step 2 — Gesture-Start Latching of `WheelScrollGestureState` (`EventHandler::updateWheelGestureState`, `Source/WebCore/page/EventHandler.cpp:4023-4035`):**
  ```cpp
  std::optional<WheelScrollGestureState> EventHandler::updateWheelGestureState(
      const PlatformWheelEvent& wheelEvent, OptionSet<EventHandling> eventHandling)
  {
  #if ENABLE(KINETIC_SCROLLING)
      if (!m_wheelScrollGestureState && wheelEvent.isGestureStart()
          && eventHandling.contains(EventHandling::DispatchedToDOM))
          m_wheelScrollGestureState = eventHandling.contains(EventHandling::DefaultPrevented)
              ? WheelScrollGestureState::Blocking
              : WheelScrollGestureState::NonBlocking;

      return m_wheelScrollGestureState;
  #endif
  }
  ```
  - On macOS, `wheelEvent.isGestureStart()` (`PlatformWheelEvent.h:275-278`) is `phase == Began || phase == MayBegin`.
  - When Tick #1 (`Began`) runs on the main thread with a non-passive listener and is **not** `preventDefault()`ed, `m_wheelScrollGestureState` locks to **`WheelScrollGestureState::NonBlocking`**, which is reported back via `scrollingCoordinator->wheelEventWasProcessedByMainThread(wheelEvent, m_wheelScrollGestureState)` (`EventHandler.cpp:3693`) to `ScrollingTree` (`m_treeState.gestureState`).
  - Furthermore, in `ScrollingTree::determineWheelEventProcessing()` (`ScrollingTree.cpp:144-148`), once `ScrollingTreeLatchingController` latches onto a scrolling node with `AsyncScrolling | NonBlockingDOMEventDispatch`, **all subsequent `phase == Changed`, `phase == Ended`, and `momentumPhase == Began/Changed/Ended` events reuse `latchedNodeAndSteps->processingSteps`** — so they fire asynchronously with **`cancelable: false`**.
  - On the synchronous macOS WebKit1/fallback path (`Source/WebCore/page/mac/EventHandlerMac.mm:160-165`), WebKit enforces the exact same rule: if `wheelEventGesturesBecomeNonBlocking()` is enabled and `m_wheelScrollGestureState == NonBlocking`, any `phase == Changed || momentumPhase == Changed` event is downgraded to `NonBlockingDOMEventDispatch` (`cancelable: false`).
  - **iPadOS Trackpad Nuance:** On iPadOS Safari (`WKWebView`), UIKit drives trackpad scrolling via `UIScrollView` (`UIPanGestureRecognizer` with `allowedScrollTypesMask = UIScrollTypeMaskContinuous`), synthesizing `WebWheelEvent`s (`PlatformWheelEventPhase::Began` / `Changed` / `Ended`, and `momentumPhase` during deceleration) with empty modifier flags (see §26.1). Because iPadOS shares `ScrollingTree::computeWheelProcessingSteps` and `EventHandler::handleWheelEventInternal` (`EventHandler.cpp:3858`), once the first tick is uncanceled or hits an async/passive region, `UIScrollView` takes over scrolling natively and subsequent/momentum `wheel` events arrive with **`cancelable: false`**.

### 32.1.3 Gecko / Firefox: `WheelBlockState`, `PanGestureBlockState`, `apz.content_response_timeout` & `mCancelable`

Gecko behaves **fundamentally differently** from Chromium and WebKit on `WheelEvent.cancelable` — a critical cross-browser trap!

1. **Two Separate APZ Input Block Classes (`gfx/layers/apz/src/InputBlockState.cpp` & `InputQueue.cpp`):**
   - **Trackpads on macOS, Windows Precision Touchpad, and Linux Wayland** enter APZ as **`PanGestureInput`** (`PANGESTURE_MAYSTART`, `START`, `PAN`, `END`, `MOMENTUMSTART`, `MOMENTUMPAN`, `MOMENTUMEND`) managed by **`PanGestureBlockState`** (`InputBlockState.cpp:547-620`, `InputQueue.cpp:486-625`), and are converted to DOM `WidgetWheelEvent` via `PanGestureInput::ToWidgetEvent()` (`widget/InputData.cpp:583-613`).
   - **Discrete mouse wheels and legacy trackpad drivers (X11/Synaptics)** enter APZ as **`ScrollWheelInput`** managed by **`WheelBlockState`** (`InputBlockState.cpp:307-545`, `InputQueue.cpp:384-431`).

2. **DOM `WheelEvent.cancelable` Remains `true` Even During Momentum and After APZ Scrolls! (`widget/InputData.cpp:583-613`):**
   - Inspecting `PanGestureInput::ToWidgetEvent()` (`widget/InputData.cpp:584, 593`) shows:
     ```cpp
     WidgetWheelEvent wheelEvent(true, eWheel, aWidget);
     ...
     wheelEvent.mMayHaveMomentum = true;
     wheelEvent.mIsMomentum = IsMomentum();
     ```
     Neither `PanGestureInput::ToWidgetEvent()`, nor `BrowserChild::DispatchWheelEvent()` (`dom/ipc/BrowserChild.cpp:1875-1906`), nor `dom/events/WheelEvent.cpp` flips `mFlags.mCancelable` to `false` for subsequent ticks or momentum ticks!
   - Therefore, in Firefox, **`ev.cancelable` remains `true` on subsequent ticks AND on momentum ticks** (unless the listener itself is passive, in which case `Event::PreventDefaultInternal()` at `dom/events/Event.cpp:486-495` ignores the call and logs a console warning).

3. **How APZ Actually Enforces Non-Blocking Scrolling (`CancelableBlockState` & `apz.content_response_timeout`):**
   - Both `WheelBlockState` and `PanGestureBlockState` inherit from `CancelableBlockState` (`InputBlockState.cpp:193-230`).
   - When a new input block begins (`START` for `PanGestureBlockState`, or the first event of a new transaction for `WheelBlockState`), if the hit-test target has a non-passive `wheel` listener, `InputQueue::MaybeRequestContentResponse()` holds APZ scrolling and starts a timer bounded by **`apz.content_response_timeout = 400 ms`** (`modules/libpref/init/StaticPrefList.yaml:506-509`).
   - Once content responds via `APZEventState::ProcessWheelEvent()` (`gfx/layers/apz/util/APZEventState.cpp:420-426`) → `CancelableBlockState::SetContentResponse(defaultPrevented)` (`InputBlockState.cpp:202-211`):
     ```cpp
     bool CancelableBlockState::SetContentResponse(bool aPreventDefault) {
       if (mContentResponded) {
         return false; // FIRST response wins for the entire block!
       }
       mPreventDefault = aPreventDefault;
       mContentResponded = true;
       return true;
     }
     ```
   - **Critical consequence:** Even though Firefox reports **`ev.cancelable === true`** on Tick #2..N and on momentum ticks, **APZ ignores `SetContentResponse` after `mContentResponded` is already `true` (or after the `400 ms` `apz.content_response_timeout` expires in `TimeoutContentResponse()` at `:213-224`)!** Thus:
     - If Tick #1 is **not** `preventDefault()`ed (or takes `> 400 ms`), APZ starts scrolling the entire `PanGestureBlockState` (active pan + momentum coast) asynchronously. Calling `ev.preventDefault()` on Tick #2 sets `ev.defaultPrevented = true` in JS, **yet APZ keeps scrolling anyway**!
     - Conversely, if Tick #1 **is** `preventDefault()`ed within `400 ms`, `PanGestureBlockState::SetContentResponse(true)` sets `mInterrupted = true` (`InputBlockState.cpp:594-598`), and `InputQueue::ReceivePanGestureInput()` (`InputQueue.cpp:520-529`) explicitly **discards all subsequent `MOMENTUMSTART`/`MOMENTUMPAN`/`MOMENTUMEND` events** on that interrupted block! (While any new non-momentum `PAN` event transmogrifies into a new `PANGESTURE_START` block at `:530-564`, giving JS another chance to decide!)

### 32.1.4 3-Engine `WheelEvent.cancelable` & Mid-Gesture Interception Matrix

| Gesture Moment (with `{ passive: false }` listener) | Chromium / Blink (`2ef011aa12`) | WebKit / Safari (`96a8957d8b`) | Gecko / Firefox (`935724ec42`) |
| --- | --- | --- | --- |
| **Tick #1 (`Began` / `START`)** | `cancelable: true` (`DispatchType::kBlocking`); browser waits for renderer ACK | `cancelable: true` (`BlockingDOMEventDispatch`); UIProcess waits on main thread | `cancelable: true`; APZ waits up to `apz.content_response_timeout` (**400 ms**) |
| **Tick #2+ after Tick #1 uncanceled** | **`cancelable: false`** (`send_wheel_events_async_ = true` → `kEventNonBlocking`) | **`cancelable: false`** (`WheelScrollGestureState::NonBlocking` → `NonBlockingDOMEventDispatch`) | **`cancelable: true`** in DOM, **but APZ ignores `preventDefault()`** (`mContentResponded == true`)! |
| **Tick #2+ after Tick #1 `preventDefault()`ed** | `cancelable: true` (`send_wheel_events_async_` stays `false`) | `cancelable: true` (`WheelScrollGestureState::Blocking`) | `cancelable: true` (each new non-momentum `PAN` after `mInterrupted` starts a fresh block) |
| **Momentum tail after uncanceled scroll** | **`cancelable: false`** (`kEventNonBlocking` via `send_wheel_events_async_` on Mac or `FlingController` on Win/Linux/CrOS) | **`cancelable: false`** (`NonBlockingDOMEventDispatch` reused via latched steps) | **`cancelable: true`** in DOM, **but APZ ignores `preventDefault()`** |
| **Momentum tail after Tick #1 `preventDefault()`ed** | Win/Linux/CrOS: no fling generated (`last_wheel_event_consumed_`). macOS: OS momentum still dispatched with `cancelable: true` (since `send_wheel_events_async_ == false`) | macOS: OS momentum dispatched; `WheelScrollGestureState::Blocking` keeps it cancelable unless latched | APZ discards momentum (`mInterrupted == true` at `InputQueue.cpp:520-529`); DOM still receives events if forwarded from widget |
| **All listeners passive (or root passive intervention)** | **`cancelable: false`** (`kListenersNonBlockingPassive`) from Tick #1 | **`cancelable: false`** (`NonBlockingDOMEventDispatch`) from Tick #1 | `cancelable: true`, but `Event::PreventDefaultInternal` blocks & warns (`mInPassiveListener`) |
| **Main-thread stall > timeout on Tick #1** | No hard wheel ACK timeout in `MouseWheelEventQueue` (stalls scroll until main thread ACKs, hurting INP/scroll latency) | Main-thread wait in `EventDispatcher` / UIProcess wheel queue | **`400 ms`** (`apz.content_response_timeout`): APZ proceeds to scroll anyway; late `preventDefault()` ineffective |

### 32.1.5 Concrete Library Engineering Implication

> **Golden Rule of Trackpad `wheel` Interception:**
> **Decide on Tick #1 — NEVER "wait and see" after letting Tick #1 scroll!**
> If your canvas, map, carousel, or nested scroll splitter lets Tick #1 go uncanceled and tries to call `ev.preventDefault()` on Tick #3 (e.g., once `Math.abs(accumX) > 10` or once a child `<div>` hits its bottom boundary):
> - In **Chrome & Safari**, `ev.cancelable` has already flipped to `false`, so `ev.preventDefault()` is a silent no-op (and fails any `defaultPrevented` assertion).
> - In **Firefox**, `ev.cancelable` misleadingly stays `true` and `ev.defaultPrevented` becomes `true`, yet APZ has already locked in `mPreventDefault = false` and continues scrolling the page asynchronously!

**Clean Architectural Patterns:**
1. **Immediate Boundary / Mode Decision on Tick #1:** Check eligibility synchronously on the very first `wheel` event (e.g., `isOverCanvas`, `ev.ctrlKey`, or `canScrollChild(el, ev.deltaX, ev.deltaY)`). If the gesture may need custom handling (such as a zoomable map or custom horizontal carousel), call `if (ev.cancelable) ev.preventDefault()` **unconditionally on Tick #1**, and if you later decide not to consume it, manually forward scroll via `scrollBy()` rather than relying on the browser's aborted native gesture.
2. **Delegate Nested Boundary Blocking to CSS, Not Conditional `preventDefault()`:** To stop a nested scrollable `<div>` from chaining scroll to the outer page once it hits an edge, use **`overscroll-behavior: contain`** (remembering §26.5's macOS Safari horizontal history-swipe caveat) instead of calling `preventDefault()` conditionally when `scrollTop === 0`.
3. **Never Trust `ev.defaultPrevented` Alone to Detect Whether Native Scroll Was Stopped:** Always check `if (ev.cancelable)` before calling `ev.preventDefault()`, and if `ev.cancelable === false` on Chrome/Safari (or if an un-prevented tick already passed in the last `150 ms` on Firefox), assume native scrolling owns the remainder of the gesture!

---

## 32.2 Wheel & Trackpad Scroll Latching (Wheel Transactions) Across All 3 Engines

Every desktop user has experienced **scroll latching** (also called **wheel transactions**): you start a two-finger trackpad scroll down a long page, and as the page scrolls beneath your stationary cursor, a nested scrollable `<div>`, an embedded Google Map, or an `<iframe>` slides directly under the pointer — yet **the outer page keeps scrolling smoothly** instead of abruptly trapping your scroll inside the inner box!

While scroll latching is essential UX, its **exact timeout constants, cursor-movement breakouts, modifier/direction resets, and iframe/element handoff rules diverge dramatically** across Blink, WebKit, and Gecko — and it is the #1 hidden reason automated tests that fire synthetic `wheel` events fail unexpectedly!

### 32.2.1 Chromium / Blink: `MouseWheelPhaseHandler` & `cc::InputHandler`

Chromium implements scroll latching across **two cooperating layers**:

1. **Browser-Process Phase & Transaction Generator (`content/browser/renderer_host/input/mouse_wheel_phase_handler.{h,cc}`, `2ef011aa12`):**
   - **Native-Phase Trackpads (macOS `NSEventPhase`, Windows PTP / Wayland / ChromeOS with explicit phases):**
     - `has_phase == true` (`mouse_wheel_phase_handler.cc:35-69`).
     - When `phase == kPhaseEnded` arrives (fingers lifted), Chromium does **not** end the latch immediately unless `momentum_phase == kPhaseBlocked` (which signals a pinch or suppressed momentum, `:50-52`). Otherwise, it starts a timer for **`max_time_between_phase_ended_and_momentum_phase_began_ = 100 ms`** (`mouse_wheel_phase_handler.h:149-150`, `.cc:54-56`).
     - If `momentum_phase == kPhaseBegan` arrives within `100 ms`, `IgnorePendingWheelEndEvent()` (`:63-68`) cancels the timer so the **same latched scroller** seamlessly receives the entire momentum coast!
     - Only when `momentum_phase == kPhaseEnded` (or `kPhaseCancelled`, or the `100 ms` wait expires with no momentum, or a fresh `phase == kPhaseBegan` arrives) does `MouseWheelEventQueue::ProcessMouseWheelAck()` (`components/input/mouse_wheel_event_queue.cc:277-283`) call `SendScrollEnd()`, releasing the latch!
   - **Phaseless / Timer-Based Devices (Discrete Mouse Wheels, X11, Synthetic WebDriver `wheel` Events) — `TOUCHPAD_SCROLL_STATE_UNKNOWN` (`mouse_wheel_phase_handler.cc:71-102`):**
     - Synthesizes `kPhaseBegan` on the first wheel event (`has_synthetic_phase = true`) and schedules a one-shot end timer:
       - **`kDefaultMouseWheelLatchingTransaction = 500 ms`** (`mouse_wheel_phase_handler.h:20-21`)!
       - Every subsequent wheel event resets the `500 ms` timer (`mouse_wheel_end_dispatch_timer_.Reset()`, `:99`).
     - **Three Early Latch-Break Triggers (`mouse_wheel_phase_handler.cc:77-81`):**
       1. **Cursor-Move Slop Breakout (`IsWithinSlopRegion`, `:224-235`):** Breaks latching immediately if Euclidean cursor displacement from `first_wheel_location_` reaches **`kWheelLatchingSlopRegion = 10.0` CSS px** (`LengthSquared() >= 100.0`, `mouse_wheel_phase_handler.h:25`).
       2. **Modifier Change (`HasDifferentModifiers`, `:237-245`):** Pressing or releasing `Ctrl`/`Shift`/`Alt`/`Meta` breaks the latch immediately so `Ctrl+wheel` zoom can take over cleanly.
       3. **Unconsumed Direction/Axis Reversal (`ShouldBreakLatchingDueToDirectionChange`, `:247-269`):** If the first `GestureScrollUpdate` of the sequence was **not consumed** (`first_scroll_update_ack_state_ == kNotConsumed`, e.g., already pinned at the top/bottom edge) and the user reverses scroll direction or switches dominant axis (X ↔ Y), Chromium breaks the latch immediately — this applies to **both** timer-based wheels AND phase-based touchpad scrolling (`:114-120`)!

2. **Compositor-Thread Scroller Latching (`cc/input/input_handler.cc:136-327`, `2ef011aa12`) & Device Arbitration (`MouseWheelEventQueue::OnGestureScrollEvent`, `mouse_wheel_event_queue.cc:290-304`):**
   - On `GestureScrollBegin`, `cc::InputHandler::ScrollBegin()` hit-tests the viewport point, walks up the scroll tree via `FindNodeToLatch()` (`:285`) to find the first node capable of consuming delta in that direction, and stores it via `ActiveTree().SetCurrentlyScrollingNode(scrolling_node)` (`:321`).
   - All subsequent `GestureScrollUpdate` events until `GestureScrollEnd` target `CurrentlyScrollingNode()` exclusively — **no re-hit-testing occurs even if a nested scroller or `<iframe>` scrolls under the cursor**!
   - If a touchscreen scroll or middle-click autoscroll starts concurrently, `MouseWheelEventQueue::OnGestureScrollEvent()` (`:290-304`) tracks `scrolling_device_` and blocks wheel scroll generation (`CanGenerateGestureScroll`, `:106-111`) until the competing device's `GestureScrollEnd` completes.
   - Similarly, on the Blink main thread, `MouseWheelEventManager::HandleWheelEvent()` (`third_party/blink/renderer/core/input/mouse_wheel_event_manager.cc:60-79`) latches `wheel_target_` on `kPhaseBegan`/`kPhaseMayBegin` and reuses it for DOM `wheel` dispatch until `kPhaseEnded`/`kPhaseCancelled` (`:54-58`) — preventing DOM `wheel` target flicker as elements slide under the cursor!

### 32.2.2 WebKit / Safari: `ScrollLatchingController` & `ScrollingTreeLatchingController`

WebKit maintains **two parallel latching controllers** — one on the main thread (`ScrollLatchingController`) and one on the scrolling/UI thread (`ScrollingTreeLatchingController`) — with a **significantly shorter timeout than Chromium and Gecko**:

- **Exact Timeout Constants (`96a8957d8b`):**
  - Main thread (`Source/WebCore/page/scrolling/ScrollLatchingController.cpp:49`):
    ```cpp
    static const Seconds resetLatchedStateTimeout { 100_ms };
    ```
  - Scrolling thread (`Source/WebCore/page/scrolling/ScrollingTreeLatchingController.cpp:40`):
    ```cpp
    static const Seconds scrollingTreeResetLatchedStateTimeout { 100_ms };
    ```
  - Note the verbatim `FIXME` at `ScrollLatchingController.cpp:76`: *"This logic is different from `ScrollingTreeLatchingController`, which simply lets the latching state elapse after 100ms."*

- **Phase-Based Reset Rules (`Source/WebCore/platform/PlatformWheelEvent.h:234-257`):**
  - `useLatchedEventElement()` returns `true` for `phase ∈ { Began, Changed }`, `momentumPhase ∈ { Began, Changed }`, `Ended` (non-momentum), and `momentumPhase == Ended`.
  - `shouldResetLatching()` returns `true` on **`PlatformWheelEventPhase::Cancelled`**, **`PlatformWheelEventPhase::MayBegin`**, non-gesture events (`phase == None && momentumPhase == None`), and **`isEndOfMomentumScroll()`** (`phase == None && momentumPhase == Ended`).
  - **Key `MayBegin` behavior:** Simply resting two fingers on a macOS trackpad (`MayBegin`) immediately triggers `shouldResetLatching() == true` on the main thread (and `isGestureStart()` on the scrolling thread, where if `>= 100 ms` elapsed since `m_lastLatchedNodeInterationTime`, the latched node is cleared; if `< 100 ms` elapsed — i.e., rapid consecutive trackpad flicks — `ScrollingTreeLatchingController` **preserves the latched node across gestures**!).
  - **Non-momentum end (`ScrollLatchingController.cpp:98-101`):** When fingers lift (`isEndOfNonMomentumScroll()`), WebKit arms a `100 ms` one-shot `m_clearLatchingStateTimer`. If momentum starts (`isTransitioningToMomentumScroll()`) within `100 ms`, the timer is stopped (`:91-94`) and latching stays active for the full momentum glide. If another `isGestureStart()` arrives while the timer is pending, the main-thread controller clears latching immediately (`:87-90`).
  - **Unscrollable Root Latching (`ScrollingTree.cpp:223-229` & `ScrollingTreeLatchingController.cpp:139-151`):** On macOS (`#if PLATFORM(MAC)`), if a scroll gesture begins on an unscrollable root frame (`isUnscrollableRoot`), WebKit latches to the root with `LatchedToUnscrollableRoot::Yes` and resets `m_lastLatchedNodeInterationTime = { }` so the next gesture doesn't stay stuck for `100 ms`.
  - **DOM `preventDefault()` Unlatch (`EventHandler.cpp:3861-3866`):** If a web developer calls `ev.preventDefault()` on a `wheel` event, WebKit calls `clearLatchedState()` so custom JS scroll handlers are not locked to a stale native scroller.
  - **Nested Scroller Handoff (`ScrollLatchingController.cpp:221-253` & `ScrollingTree.cpp:238-274`):** When a gesture starts over a nested scroller that is already pinned on the target edge (e.g., `scrolledToBottom()`), `shouldLatchToScrollableArea()` returns `false`, and `ScrollingTree::handleWheelEventWithNode()` propagates upward through ancestor scrolling nodes (unless blocked by `overscroll-behavior`) until it finds an ancestor that can scroll and latches there. Once latched to a nested scroller, **no mid-gesture handoff occurs** even when that scroller hits its boundary, until latching resets!

### 32.2.3 Gecko / Firefox: `WheelTransaction`, `WheelBlockState` & `PanGestureBlockState`

Firefox enforces the **longest timer-based wheel transaction window of any browser engine**, while handling macOS/Windows PTP/Wayland trackpads via explicit pan-gesture blocks:

- **Exact Preference Constants (`modules/libpref/init/StaticPrefList.yaml`, `935724ec42`):**
  - **`mousewheel.transaction.timeout = 1500` ms** (`StaticPrefList.yaml:15120-15123`) — **3× Chromium's 500 ms and 15× WebKit's 100 ms!**
  - **`mousewheel.transaction.ignoremovedelay = 100` ms** (`StaticPrefList.yaml:15114-15117`) — grace window during which minor cursor jitter inside the target frame does *not* end the transaction!
  - **`mousewheel.scroll_series_timeout = 80` ms** (`InputBlockState.cpp:387-397`, `WheelHandlingHelper.cpp:189-193`) — sub-transaction timer for wheel acceleration (`mScrollSeriesCounter`).

- **Timer-Based Wheel Transactions (`WheelBlockState` in `gfx/layers/apz/src/InputBlockState.cpp:307-545` & main-thread mirror `WheelTransaction` in `dom/events/WheelHandlingHelper.cpp:119-390`):**
  - `WheelBlockState::ShouldAcceptNewEvent()` (`InputBlockState.cpp:426-438`) continues routing all incoming `ScrollWheelInput` events to the same APZC (`sLastWheelBlockId`) as long as `InTransaction()` is true and the APZC has not been destroyed.
  - **`WheelBlockState::AllowScrollHandoff()` (`:536-540`):** Returns `!IsTargetConfirmed() || !InTransaction()` — meaning **while a wheel transaction is active, Gecko completely disables overscroll handoff to ancestor scrollers!**
  - **Exact Breakout Conditions (`InputBlockState.cpp:440-509` & `WheelHandlingHelper.cpp:260-333`):**
    1. **Idle Timeout (`MaybeTimeout`, `:462-482`):** `aTimeStamp - mLastEventTime >= 1500 ms` (`mousewheel.transaction.timeout`). Note: at `:406-408`, if the latched APZC hits its scroll boundary (`!apzc->CanScroll(aEvent)`), Gecko **stops refreshing `mLastEventTime`** — so continuous scrolling against a boundary still times out after `1500 ms` and hands off to the parent!
    2. **Cursor Leaves Target Frame (`OnMouseMove`, `:489-496`):** Moving the cursor outside the bounding box of `GetTargetApzc()` ends the transaction **immediately** (`0 ms`).
    3. **Cursor Moves *Inside* Target Frame (`OnMouseMove` + `MaybeTimeout`, `:447-457, 498-508`):** A two-stage `100 ms` + `100 ms` dance! If you move the cursor inside the same frame *more than `100 ms` after the last wheel tick*, Gecko stamps `mLastMouseMove = now`. Then if the next wheel tick arrives *at least `100 ms` after `mLastMouseMove`*, `MaybeTimeout()` ends the transaction early (`ignoremovedelay = 100 ms`).
    4. **Any Click, Key, ContextMenu, or Drop Event (`WheelHandlingHelper.cpp:317-329`):** `eKeyDown`, `eKeyUp`, `eKeyPress`, `eMouseDown`, `eMouseUp`, `ePointerClick`, `ePointerAuxClick`, `eContextMenu`, `eDrop` all call `EndTransaction()` immediately.
    5. **`preventDefault()` (`WheelBlockState::SetContentResponse`, `InputBlockState.cpp:340-345`):** Calling `preventDefault()` calls `EndTransaction()` immediately!

- **Phase-Based Trackpad Gestures (`PanGestureBlockState`, `InputBlockState.cpp:547-620` & `InputQueue.cpp:486-625`):**
  - On macOS, Windows PTP, and Linux Wayland, Firefox routes two-finger trackpad scrolls as `PanGestureInput` rather than `ScrollWheelInput`.
  - A `PanGestureBlockState` latches on `PANGESTURE_MAYSTART` or `PANGESTURE_START` (`InputQueue.cpp:501-507`), stays latched to its confirmed `TargetApzc` through `PANGESTURE_PAN`, `PANGESTURE_END`, `PANGESTURE_MOMENTUMSTART`, `PANGESTURE_MOMENTUMPAN`, and `PANGESTURE_MOMENTUMEND` — and immediately ends upon a new `MAYSTART`/`START` (resting fingers or starting a fresh swipe), `PANGESTURE_INTERRUPTED`, or `preventDefault()` (`mInterrupted = true`). It does **not** carry the `1500 ms` `WheelBlockState` timeout between separate trackpad swipes!

### 32.2.4 Side-by-Side 3-Engine Wheel Scroll Latching Comparison Table

| Dimension | Chromium / Blink (`2ef011aa12`) | WebKit / Safari (`96a8957d8b`) | Gecko / Firefox (`935724ec42`) |
| --- | --- | --- | --- |
| **Core Latching Classes** | `MouseWheelPhaseHandler` + `cc::InputHandler` (`CurrentlyScrollingNode`) + `MouseWheelEventManager::wheel_target_` | `ScrollLatchingController` (main) + `ScrollingTreeLatchingController` (scrolling thread) | `WheelBlockState` (APZ) + `WheelTransaction` (main) for wheels; `PanGestureBlockState` for trackpads |
| **Timer-Based Transaction Timeout** | **`500 ms`** (`kDefaultMouseWheelLatchingTransaction`) | **`100 ms`** (`resetLatchedStateTimeout` / `scrollingTreeResetLatchedStateTimeout`) | **`1500 ms`** (`mousewheel.transaction.timeout`) |
| **Phase-End → Momentum Wait Window** | **`100 ms`** (`max_time_between_phase_ended_and_momentum_phase_began_`) | **`100 ms`** (`m_clearLatchingStateTimer`) | Trackpad momentum stays in same `PanGestureBlockState` until `MOMENTUMEND` or new `MAYSTART`/`START` |
| **Cursor-Move Breakout Rule** | Euclidean **`>= 10.0 px`** from `first_wheel_location_` (`kWheelLatchingSlopRegion`) | No cursor-slop threshold; relies on `MayBegin`/`Cancelled`/momentum end + `100 ms` window | Leaving frame rect breaks **immediately**; moving *inside* frame breaks after `100 ms` post-scroll + `100 ms` post-move (`ignoremovedelay`) |
| **Direction Reversal at Boundary** | Breaks latch immediately if first GSU was unconsumed (`ShouldBreakLatchingDueToDirectionChange`) | Does not latch to already-pinned scroller at gesture start (`shouldLatchToScrollableArea`); no mid-gesture unlatch | Stops refreshing `mLastEventTime` when `!apzc->CanScroll()` → times out after `1500 ms` |
| **Modifier Key Change Breakout** | Immediate (`HasDifferentModifiers`) | Resets via non-gesture/new phase | Key events (`eKeyDown`/`eKeyUp`) call `WheelTransaction::EndTransaction()` immediately |
| **`preventDefault()` Effect on Latch** | Prevents `GestureScrollBegin` / scroll latching on Tick #1 | Calls `clearLatchedState()` (`EventHandler.cpp:3864`) | Calls `EndTransaction()` (`WheelBlockState`) or sets `mInterrupted = true` (`PanGestureBlockState`) |
| **Nested Scroller Mid-Gesture Handoff** | **No** (stays latched to outer scroller while inner scroller passes under cursor) | **No** (stays latched to outer scroller; `ScrollingTree` skips hit-test when latched) | **No** (`AllowScrollHandoff() == false` while `InTransaction()`) |

### 32.2.5 Automated Testing Pitfall: Why Fast Synthetic `wheel` Tests Break!

When Playwright (`page.mouse.wheel(0, 200)`), WebDriver Actions (`wheel` source), or CDP (`Input.dispatchMouseEvent` type `mouseWheel`) fire two synthetic `wheel` dispatches against **different targets** (e.g., scroll outer page, move pointer `< 10 px` or scroll over an inner `<div>` that just scrolled into view):
- Because synthetic WebDriver/Playwright wheel events lack native OS gesture phases (`phase == kPhaseNone`), **Chromium activates its `500 ms` timer-based latch** and **Firefox activates its `1500 ms` `WheelBlockState` transaction**!
- If your test fires Tick #2 at `t = 200 ms` without moving the pointer out of the slop radius / frame, **Tick #2 silently scrolls the OLD container**, causing flaky assertions ("inner container never scrolled!").
- **Deterministic Test Reset Recipes:**
  1. Wait `> 1600 ms` between independent wheel gestures across targets (clears Blink `500 ms`, WebKit `100 ms`, and Gecko `1500 ms`), **or**
  2. Dispatch a `mousemove` outside the old container (and `>= 12 px` away from `first_wheel_location_`) followed by a `> 120 ms` pause (breaks Blink `10 px` slop immediately and Gecko `100 ms` `ignoremovedelay`), **or**
  3. In Firefox automated suites, set `mousewheel.transaction.timeout = 0` only when testing non-latched scroll mechanics (and keep default `1500` when testing real-world latching!).

---

## 32.3 Wire-Level DOM Event Sequences: Tap-to-Click, Physical Click, Secondary Click, Drag, `persistentDeviceId` & INP

Because trackpads report `pointerType: "mouse"` (see §26.1), web libraries receive identical event *types* from trackpads and physical mice — yet the **timing envelopes, `pressure`, `buttons`, `detail`, and OS-dependent `contextmenu` ordering** differ starkly across gestures and operating systems.

### 32.3.1 Trace 1: Trackpad Tap-to-Click vs. Physical Mechanical / Haptic Click

| Seq | Event | `pointerType` | `button` / `buttons` | `pressure` | `detail` | Tap-to-Click Timing & Delta | Physical / Force Touch Click Timing |
| :-: | --- | --- | --- | --- | --- | --- | --- |
| 1 | `pointerover` / `pointerenter` (if needed) | `"mouse"` | `-1` / `0` | `0` | `0` | Prior cursor hover | Prior cursor hover |
| 2 | `pointerdown` | `"mouse"` | `0` / `1` | `0.5` | `0` | `t = 0 ms` (synthesized by OS **after** tap-release & double-tap/palm filter!) | `t = 0 ms` (real physical actuation / Force Touch Stage 1 click!) |
| 3 | `mousedown` | `"mouse"` | `0` / `1` | — | `1` | `t ≈ 0 ms` (synchronous compat event if `pointerdown` uncanceled) | `t ≈ 0 ms` |
| 4 | *(hold phase)* | — | — | — | — | **`0`–`16 ms`!** (Zero `pointermove`; exact `(x, y)` identical between down & up!) | **`50`–`150 ms`** typical hold; micro-jitter `pointermove` (`1`–`4 px`) common; macOS Safari also emits `webkitmouseforcechanged` (see §25.5) |
| 5 | `pointerup` | `"mouse"` | `0` / `0` | `0` | `0` | `t ≈ 0`–`16 ms` (`dx === 0 && dy === 0`) | `t ≈ 50`–`150 ms` |
| 6 | `mouseup` | `"mouse"` | `0` / `0` | — | `1` | `t ≈ 0`–`16 ms` | `t ≈ 50`–`150 ms` |
| 7 | `click` | `"mouse"` (PE L3+) | `0` / `0` | `0` | `1` | Fires immediately after `mouseup` | Fires immediately after `mouseup` |

> **Engineering Pitfall — Press-Hold Visual Feedback & `:active` Flashing:**
> On a trackpad tap-to-click, macOS/Windows/libinput synthesize the `down` and `up` pair back-to-back within a single display frame (`0–16 ms`, often `< 2 ms` on Windows PTP and `~8–16 ms` on macOS). Consequently, CSS `:active` press animations or JS long-press timers never visually paint during a tap-to-click, and any anti-bot heuristic that rejects clicks with `up.timeStamp - down.timeStamp < 20 ms` will **falsely ban legitimate trackpad tap-to-click users**!

### 32.3.2 Trace 2: Secondary Click (Two-Finger Tap / Bottom-Right Corner Click) & OS `contextmenu` Divergence

Two-finger tap and trackpad bottom-right corner click both emit `button: 2`. **Crucially, `contextmenu` fires at OPPOSITE lifecycle points on macOS/Linux vs. Windows** — verified directly in all three engines:

- **Chromium (`third_party/blink/public/common/web_preferences/web_preferences.h:64`, `web_frame_widget_impl.cc:1270-1346`, `2ef011aa12`):**
  ```cpp
  // web_preferences.h:64
  bool context_menu_on_mouse_up = BUILDFLAG(IS_WIN);
  ```
  - **macOS & Linux (`!GetShowContextMenuOnMouseUp()`):** `WebFrameWidgetImpl::HandleMouseDown()` (`:1271-1283`) calls `MouseContextMenu(event)` **immediately after `mousedown`** (and on macOS, also for `Control + Left Click` at `:1274-1276`, which suppresses `click` in `MouseEventManager::DispatchMouseClickIfNeeded()` at `mouse_event_manager.cc:382-385`!).
  - **Windows (`GetShowContextMenuOnMouseUp() == true`):** `WebFrameWidgetImpl::HandleMouseUp()` (`:1339-1345`) calls `MouseContextMenu(event)` **after `mouseup` / `auxclick`**!
- **WebKit (`Source/WebCore/page/EventHandler.cpp:4229-4233`, `96a8957d8b`):** `#if OS(WINDOWS)` dispatches on `MouseReleased`; `#else` (macOS/GTK/WPE) dispatches on `MousePressed`!
- **Gecko (`widget/windows/nsWindow.cpp:4275-4293` vs. `widget/gtk/nsWindow.cpp:2746-2755`, `935724ec42`):** Windows waits for `WM_CONTEXTMENU` (synthesized by Win32 `DefWindowProc` upon `WM_RBUTTONUP`), whereas macOS (`rightMouseDown:`) and Linux GTK (`button-press-event` → `DispatchContextMenuEventFromMouseEvent`) dispatch `eContextMenu` on **mouse down**!

| Seq | macOS & Linux (`pointerdown`-triggered `contextmenu`) | Windows (`pointerup`-triggered `contextmenu`) |
| :-: | --- | --- |
| 1 | `pointerdown` (`button: 2, buttons: 2, pressure: 0.5`) | `pointerdown` (`button: 2, buttons: 2, pressure: 0.5`) |
| 2 | `mousedown` (`button: 2, buttons: 2`) | `mousedown` (`button: 2, buttons: 2`) |
| 3 | **`contextmenu`** (`button: 2, buttons: 2` — fires while button is DOWN!) | *(user holds or drags; if native menu isn't up yet, right-button drag works!)* |
| 4 | *(If `contextmenu` is NOT prevented, native OS menu opens and **swallows `pointerup`/`mouseup`/`auxclick`**!)* | `pointerup` (`button: 2, buttons: 0, pressure: 0`) |
| 5 | *(Only if `contextmenu` WAS `preventDefault()`ed:)* `pointerup` (`button: 2, buttons: 0`) → `mouseup` → `auxclick` (`button: 2`) | `mouseup` (`button: 2, buttons: 0`) |
| 6 | — | `auxclick` (`button: 2, buttons: 0`) |
| 7 | — | **`contextmenu`** (`button: 2, buttons: 0` — fires after button UP!) |

> **3D Viewport / CAD Right-Drag Orbit Bug Warning:**
> On **macOS & Linux**, because `contextmenu` fires on `pointerdown`, if you do not call `e.preventDefault()` on `contextmenu`, the native menu steals focus immediately and **your `pointerup` / `pointermove` right-drag handler never completes** (leaving stuck button state!). On **Windows**, `contextmenu` fires on `pointerup`, so a right-drag orbit works during the drag, then pops open the browser menu on release unless `contextmenu` is prevented! Always prevent `contextmenu` on custom right-drag surfaces and clean up on `pointercancel` / `blur`.

### 32.3.3 Trace 3: Trackpad Dragging Modes (Click-and-Drag vs. Double-Tap-to-Drag vs. macOS 3-Finger Drag)

*(Cross-reference: §26.6 covers the macOS Accessibility 3-finger drag & double-tap drag-lock UX rationale and velocity-tracker bug; below is the exact wire-level DOM trace comparison.)*

| Phase / Property | Physical Click-and-Drag (1F Press + Drag or 1F Hold + 2nd Finger Move) | Double-Tap-to-Drag (Win PTP / macOS / libinput) | macOS Accessibility Three-Finger Drag |
| --- | --- | --- | --- |
| **Start Sequence** | `pointerdown(button: 0, buttons: 1)` → `mousedown` | Tap 1 (`down`/`up`/`click` suppressed if OS delays, or emitted on some drivers) → Tap 2 hold emits `pointerdown(button: 0, buttons: 1)` → `mousedown` | 3 fingers touch & slide → OS synthesizes `pointerdown(button: 0, buttons: 1)` → `mousedown` immediately |
| **Drag Cadence** | `pointermove(button: -1, buttons: 1, movementX/Y)` at VSync (60/120 Hz); `getCoalescedEvents()` carries 120–250 Hz sub-frame samples | Identical `pointermove(buttons: 1)` stream while 2nd tap finger stays down | Identical `pointermove(buttons: 1)` stream while 3 fingers glide |
| **Finger Lift Behavior** | Immediate `pointerup(button: 0, buttons: 0)` → `mouseup` → `click` (`0–8 ms` after last move) | **Without Drag Lock:** `pointerup` fires `~0–16 ms` on lift. **With Drag Lock:** `buttons === 1` stays **latched open indefinitely** after lift so user can re-clutch across trackpad; `pointerup` only fires on a subsequent single tap or after OS drag-lock timeout (`~300–500 ms` on macOS without lock, indefinite with lock) | **Always delayed ~200–400 ms!** After 3 fingers lift, macOS holds `buttons === 1` open for a re-clutch window; zero `pointermove` events arrive during the gap, then `pointerup` fires with a stale timestamp `200–400 ms` after the final `pointermove`! |
| **Native HTML5 DnD (`draggable="true"`)** | Triggers `dragstart` → `pointercancel` once drag threshold (`~3–5 px`) crossed | Identical (`dragstart` → `pointercancel`) | Identical; if user lifts fingers during HTML5 drag, OS holds drop until `200–400 ms` re-clutch expires |

### 32.3.4 `PointerEvent.persistentDeviceId` (PE L4): Can Web Code Distinguish Trackpad vs. External Mouse?

**Short Answer: NO — verified directly in both Blink and Gecko C++ source!**

Per MDN BCD (`5ffb51db7f`, `api/PointerEvent.json`), `PointerEvent.persistentDeviceId` shipped in **Chrome/Edge 128** and **Firefox 141** (Safari: **unsupported**). Developers frequently hope `persistentDeviceId` will let them tell a built-in laptop trackpad apart from an external USB/Bluetooth mouse (so they can disable trackpad-only gestures when a real mouse is used). **Both shipping engines explicitly prevent this:**

1. **Chromium / Blink (`third_party/blink/renderer/core/events/pointer_event_factory.cc:561-562, 751-775`, `2ef011aa12`):**
   ```cpp
   int32_t PointerEventFactory::GetBlinkDeviceId(
       const WebPointerEvent& web_pointer_event) {
     if (web_pointer_event.pointer_type ==
         WebPointerProperties::PointerType::kMouse) {
       if (device_id_for_mouse_ == 0) {
         device_id_for_mouse_ = current_device_id_++;
       }
       return device_id_for_mouse_;
     }
     const int32_t incoming_id = web_pointer_event.device_id;
     if (incoming_id == -1) {
       return 0;
     }
     auto result = device_id_browser_to_blink_mapping_.insert(incoming_id, 0);
     if (result.is_new_entry) {
       result.stored_value->value = current_device_id_++;
     }
     return result.stored_value->value;
   }
   ```
   - Every `WebPointerProperties::PointerType::kMouse` event — **whether from an internal MacBook trackpad, a Windows Precision Touchpad, a Logitech USB mouse, a Bluetooth Magic Trackpad, or a ThinkPad TrackPoint** — is mapped to the **exact same single document-scoped scalar `device_id_for_mouse_`** (typically `1` if the mouse/trackpad is the first pointer observed in the document, and never `0`)!
   - Distinct non-zero per-device IDs are only assigned for non-mouse pointers (primarily **multi-pen / dual-stylus** setups on tablets/interactive displays where the OS supplies distinct `device_id`s).

2. **Gecko / Firefox (`dom/events/PointerEvent.cpp:407-432`, `935724ec42`):**
   ```cpp
   int32_t PointerEvent::PersistentDeviceId(CallerType aCallerType) {
     const auto MaybeNonZero = [&]() {
       return mEvent->IsTrusted() && IsPointerEventMessage(mEvent->mMessage) &&
              !IsPointerEventMessageOriginallyMouseEventMessage(mEvent->mMessage);
     };
     if (ShouldResistFingerprinting(aCallerType)) {
       return MaybeNonZero() && ResistantInputSource(aCallerType) ==
                                    MouseEvent_Binding::MOZ_SOURCE_MOUSE
                  ? 1 : 0;
     }
     if (mPersistentDeviceId.isNothing()) {
       if (MaybeNonZero() && mEvent->AsPointerEvent()->mInputSource ==
                                 MouseEvent_Binding::MOZ_SOURCE_MOUSE) {
         // Follow the behavior which Chrome has for mouse.
         mPersistentDeviceId.emplace(1);
       } else {
         // For now the default value is reported for non-mouse based events.
         mPersistentDeviceId.emplace(0);
       }
     }
     return mPersistentDeviceId.value();
   }
   ```
   - Gecko literally hardcodes **`1`** for ALL trusted `MOZ_SOURCE_MOUSE` pointer events (both trackpad and external mouse) to match Chrome, **`0`** for touch/pen (currently unimplemented per-device tracking), and **`0`** for legacy `click`/`auxclick`/`contextmenu` events (`IsPointerEventMessageOriginallyMouseEventMessage` returns `true`!).
   - **Privacy Scoping:** Even for styluses in Chrome, IDs are sequential document-local integers (`current_device_id_++` starting at `1`, reset on navigation via `PointerEventFactory::Clear()`), never raw OS hardware serials or USB VID/PIDs — eliminating cross-origin fingerprinting.

### 32.3.5 Trackpad INP / `Event Timing` (`interactionId`) Mapping

*(Cross-reference: §27.1 details the W3C Event Timing API & `HandlePointerInteraction` pairing state machine. Below is the exact mapping for every trackpad gesture.)*

| Trackpad Gesture | Primary DOM Events Fired | `PerformanceEventTiming.interactionId` | Counts Toward INP? | Why / Engine Detail |
| --- | --- | --- | :-: | --- |
| **Tap-to-Click (1F)** | `pointerdown` → `mousedown` → `pointerup` → `mouseup` → `click` | **`> 0`** (single shared ID across down/up/click) | **Yes** | Discrete pointer tap paired by `pointerId` (`1`). Note: because down→up is `0–16 ms`, both handlers often run in the **same frame**, combining their processing duration! |
| **Physical / Haptic Click (1F)** | `pointerdown` → `mousedown` → `pointerup` → `mouseup` → `click` | **`> 0`** | **Yes** | Standard pointer interaction. |
| **Two-Finger Tap / Right Click** | `pointerdown(2)` → `mousedown(2)` → `contextmenu` → (`pointerup` → `mouseup` → `auxclick`) | **`> 0`** (on down/up/auxclick; `contextmenu` has `interactionId === 0` in Event Timing) | **Yes** | `pointerdown`/`pointerup` assign an `interactionId`; `contextmenu` is a non-interaction event type (`interactionId: 0`). |
| **Two-Finger Scroll** | `wheel` (×N) → `scroll` → `scrollend` | **`0`** (`wheel` is NOT an INP interaction type!) | **No** | Per W3C Event Timing, continuous scrolling (`wheel`, `scroll`, `scrollend`) is excluded from `interactionId` & INP (measured instead by smoothness/checkerboarding metrics). |
| **Trackpad Pinch-to-Zoom** | `wheel` (`ctrlKey: true`) [and `gesturestart/change/end` on Safari] | **`0`** | **No** | Synthetic `wheel` with `ctrlKey: true` is still a `wheel` event → `interactionId === 0`! |
| **Trackpad Click-and-Drag / 3F Drag** | `pointerdown` → `pointermove` (×N) → `pointerup` → (`click`) | **`> 0`** on `pointerdown` + `pointerup` (`pointermove` itself has `interactionId === 0`) | **Yes** | Unlike touch scrolling (where `pointercancel` drops the interaction), trackpad drag stays a pointer interaction and emits `pointerup`, assigning a non-zero `interactionId` (both the initial `pointerdown` frame and the release `pointerup` frame contribute to INP!). |
| **Cursor Hover Movement** | `pointermove` / `mousemove` / `pointerover` / `pointerenter` | **`0`** | **No** | Continuous hover movement never creates an `interactionId`. |

---

## 32.4 Hover Synthesis During Trackpad Scroll, Coalesced Events & `pointerrawupdate` on Trackpads

### 32.4.1 Fake `mousemove` / `pointermove` & `:hover` Updates During Two-Finger Trackpad Scroll

When a user scrolls a page with two fingers on a trackpad while keeping the cursor stationary, DOM elements continuously slide underneath the pointer. Should CSS `:hover` and DOM boundary events (`pointerout`, `pointerleave`, `pointerover`, `pointerenter`, `mouseout`, `mouseover`, `mousemove`) fire **on every scroll frame** (potentially causing expensive style recalcs and layout thrashing at 120 Hz!), or wait until scrolling settles?

All three engines synthesize **fake mouse/pointer move events** — with dramatically different cadences and throttling strategies verified straight from C++:

1. **Chromium / Blink — `BeginMainFrame` Dirty-Flag Recompute + `0 ms` Hover Timer (`2ef011aa12`):**
   - **Mechanism A — `MouseEventManager::MarkHoverStateDirty()` → `RecomputeMouseHoverStateIfNeeded()`:**
     - Layout/scroll updates call `EventHandler::MarkHoverStateDirty()` (`local_frame_view.cc:2233`, `mouse_event_manager.cc:472-475`).
     - At the start of the next compositor-driven main frame (`WebFrameWidgetImpl::BeginMainFrame()`, `third_party/blink/renderer/core/frame/web_frame_widget_impl.cc:3327-3330`), Blink calls `RecomputeMouseHoverStateIfNeeded()` (`third_party/blink/renderer/core/input/mouse_event_manager.cc:416-470`).
     - It skips synthesis if the cursor position is unknown, the page is inactive (unless `SyntheticMouseHoverOverInactivePageEnabled`), the cursor is hidden (`!IsCursorVisible()`), **pointer is locked (`GetPointerLockController().GetElement()`, `:446-447`)**, or a drag is active (`:450-453`).
     - Otherwise, it constructs a synthetic `WebMouseEvent` with `WebInputEvent::Type::kMouseMove` and the special **`WebInputEvent::kRelativeMotionEvent`** modifier (`:457`, defined at `web_input_event.h:131-133`: *"Represents movement as a result of content changing under the cursor, not actual physical movement of the pointer"*), and routes it through `EventHandler::HandleMouseMoveEvent()` — which updates `:hover`, cursor shape, and emits `pointerout`/`pointerleave`/`pointerover`/`pointerenter`/`mouseout`/`mouseover` (and `mousemove` / `pointermove`!).
   - **Mechanism B — `EventHandler::ScheduleHoverStateUpdate()` & `ScheduleCursorUpdate()` (`third_party/blink/renderer/core/input/event_handler.cc:2480-2544`):**
     - `ScheduleHoverStateUpdate()` starts a `0 ms` one-shot `hover_timer_` (`:2484`), whose callback `HoverTimerFired()` (`:2526-2544`) performs a `HitTestRequest::kMove` hit test and calls `Document::UpdateHoverActiveState()` **without** dispatching DOM `mousemove` events (updating CSS `:hover` only).
     - `ScheduleCursorUpdate()` uses `cursor_update_timer_` (`kCursorUpdateInterval`, `:2494`) on the local frame root to avoid cross-frame cursor flicker.
   - **Trackpad Scroll Effect:** Because compositor-driven trackpad scrolling commits scroll offsets to the main thread on `BeginMainFrame`, `:hover` and boundary events in Chromium update **actively during scrolling** (throttled to main-frame commit rate, NOT suppressed until scrollend) — which is why hovering over heavy `:hover` cards during fast 120 Hz trackpad scrolling can trigger main-thread style recalculation frames unless `pointer-events: none` or lightweight hover rules are used!

2. **WebKit / Safari — Adaptive Debounced Fake `mousemove` Timer (`100 ms` / `250 ms`) (`96a8957d8b`):**
   - Every scroll offset change invokes `LocalFrameView::scheduleScrollEvent()` (`Source/WebCore/page/LocalFrameView.cpp:6885-6890`), which calls `m_frame->eventHandler().dispatchFakeMouseMoveEventSoon()`.
   - **`Source/WebCore/page/EventHandler.cpp:217-224, 4262-4323`:**
     ```cpp
     const double fakeMouseMoveDurationThreshold = 0.01; // 10 ms
     const Seconds fakeMouseMoveShortInterval = { 100_ms };
     const Seconds fakeMouseMoveLongInterval = { 250_ms };
     ```
   - Each call **stops and restarts** `m_fakeMouseMoveEventTimer` (`EventHandler.cpp:4280-4282`)!
     - Because `dispatchFakeMouseMoveEventSoon()` resets the timer on every scroll frame (`~8.3 ms` at 120 Hz / `~16.7 ms` at 60 Hz), **while active trackpad scrolling or momentum coasting continues, the timer NEVER fires** — WebKit **suppresses `:hover` and synthetic `pointerover`/`mousemove` churn during active continuous scroll**!
     - Once scrolling pauses or ends for `100 ms` (or `250 ms` if any prior `mousemove` handler on the page ever took `> 10 ms` as tracked by `MaximumDurationTracker`!), `fakeMouseMoveEventTimerFired()` (`:4308-4323`) dispatches a synthetic `PlatformMouseEvent` (`MouseMoved`) at `m_lastKnownMousePosition`, updating `:hover`, cursor, and boundary events in one clean shot!
     - **Side effect:** On macOS Safari, moving a trackpad list under a stationary cursor leaves `:hover` **frozen** during fast scrolling and updates it `100 ms` (or `250 ms`) after the scroll stops!

3. **Gecko / Firefox — `100 ms` `mScrollActivityTimer` → `PresShell::SynthesizeMouseMove(true)` (`935724ec42`):**
   - During scrolling, `ScrollContainerFrame::ScheduleSyntheticMouseMove()` (`layout/generic/ScrollContainerFrame.cpp:2978-2989`) resets a **`100 ms`** one-shot `mScrollActivityTimer`:
     ```cpp
     mScrollActivityTimer->InitWithNamedFuncCallback(
         ScrollActivityCallback, this, 100, nsITimer::TYPE_ONE_SHOT,
         "ScrollContainerFrame::ScheduleSyntheticMouseMove"_ns);
     ```
   - Like WebKit, resetting a `100 ms` one-shot timer on every scroll frame means **Gecko suppresses synthetic hover/boundary events during active continuous trackpad scrolling**!
   - `100 ms` after scrolling stops, `ScrollActivityCallback()` (`:2968-2976`) calls `PresShell::SynthesizeMouseMove(true)` (`layout/base/PresShell.cpp:6015-6054`), which registers an `nsSynthMouseMoveEvent` refresh observer on `RefreshDriver` (`FlushType::Display`).
   - On the next display tick, `PresShell::ProcessSynthMouseMoveEvent(true)` (`PresShell.cpp:6064-6210`) skips if a drag session is active (`:6077`), and otherwise dispatches synthesized `ePointerMove` (if `dom.event.pointer.boundary.dispatch_when_layout_change` is enabled and pointer isn't captured, `:6097-6118`) and `eMouseMove` (`WidgetMouseEvent::eSynthesized`, `:6208-6209`) — firing `pointerout`/`pointerover`/`pointerenter`/`pointerleave` and updating `:hover`!

| Hover-on-Scroll Dimension | Chromium / Blink (`2ef011aa12`) | WebKit / Safari (`96a8957d8b`) | Gecko / Firefox (`935724ec42`) |
| --- | --- | --- | --- |
| **Updates `:hover` during active scroll?** | **Yes** (every `BeginMainFrame` commit while scrolling!) | **No** (debounced until scroll pauses/ends!) | **No** (debounced until scroll pauses/ends!) |
| **Debounce / Timer Constant** | Per-frame (`BeginMainFrame` dirty flag) + `0 ms` `hover_timer_` | **`100 ms`** (`fakeMouseMoveShortInterval`), escalating to **`250 ms`** (`fakeMouseMoveLongInterval`) if any `mousemove` handler exceeds **`10 ms`** | **`100 ms`** (`mScrollActivityTimer` → next `RefreshDriver` `FlushType::Display` tick) |
| **Synthetic Event Flag / Mechanism** | `WebInputEvent::kRelativeMotionEvent` (`MouseEventManager::RecomputeMouseHoverStateIfNeeded`) | `fakeMouseMoveEventTimerFired()` (`PlatformMouseEvent::MouseMoved`) | `WidgetMouseEvent::eSynthesized` (`PresShell::ProcessSynthMouseMoveEvent`) |
| **Suppressed While Pointer Locked / Dragging?** | **Yes** (both Pointer Lock & active drag explicitly checked at `mouse_event_manager.cc:446-453`) | **Yes** (`m_mousePressed` checked at `EventHandler.cpp:4265`; Pointer Lock bypasses hit-test) | **Yes** (`GetDragSession` checked at `PresShell.cpp:6076-6082`; captured pointers skipped at `:6111-6115`) |
| **Perf / UX Implication** | Risk of main-thread `:hover` recalc jank during fast 120 Hz trackpad scroll; immediate visual hover feedback | Zero hover jank during scroll; `100–250 ms` hover lag after momentum stops | Zero hover jank during scroll; `100 ms` + 1 frame hover lag after momentum stops |

### 32.4.2 High-Frequency Trackpad Reporting: `getCoalescedEvents()` & `pointerrawupdate`

Modern trackpads sample capacitive finger position far faster than a legacy 60 Hz display:
- **macOS Force Touch / Magic Trackpad:** `90`–`120 Hz` (synced with 120 Hz ProMotion displays on MacBook Pro).
- **Windows Precision Touchpad (HID over I²C / USB):** `125`–`250 Hz` (`4–8 ms` inter-report interval).
- **Linux Wayland / libinput:** Hardware polling rate (`100`–`250 Hz`), forwarded unthrottled by compositors or VSync-aligned per client.

Because `pointermove` is coalesced **once per animation frame** (VSync — `16.67 ms` at 60 Hz, `8.33 ms` at 120 Hz) to prevent main-thread saturation, web apps requiring sub-frame cursor fidelity (whiteboards, freehand curves, low-latency canvas painting) have two APIs — verified against MDN BCD (`5ffb51db7f`):

| API | Delivery Timing | Chrome / Edge | Firefox | Safari (macOS & iPadOS) | Key Trackpad Caveats |
| --- | --- | --- | --- | --- | --- |
| **`ev.getCoalescedEvents()`** (on `pointermove`) | **VSync-aligned** (delivers array of all raw sub-frame points accumulated since last `pointermove`) | **58+** (desktop & Android) | **59+** desktop (**Android 79+ partial:** always returns `[]`) | **18.2+** (macOS & iOS/iPadOS) | Each coalesced entry has `bubbles: false, cancelable: false, isTrusted: true` (`pointer_event_factory.cc:202-225`); `movementX/Y` is `0` on coalesced entries in some specs/engines — compute deltas from consecutive `clientX/Y` or `screenX/Y`! |
| **`pointerrawupdate`** event | **Unaligned / immediate** (fires ahead of VSync as soon as OS input arrives via `MainThreadEventQueue::HandleEvent` at `main_thread_event_queue.cc:552-560`!) | **77+** (requires **Secure Context / HTTPS** starting **Chrome 142+**) | **148+** full (**140–147 partial:** `movementX/Y` always `0`, [bug 1987671](https://bugzil.la/1987671)) | **No** (unimplemented) | Only fires for cursor movement (`kMouseMove` / `kTouchMove`), **never for 2-finger trackpad `wheel` scroll**! Do NOT run DOM layout/style writes inside `pointerrawupdate` (defeats VSync batching); buffer points into a `Float32Array` / WebGL/Canvas2D offscreen path and render on `rAF` or `desynchronized` canvas. |

---

## 32.5 Trackpad Scroll, `scrollsnapchanging`/`scrollsnapchange` & `scrollend` Lifecycles

### 32.5.1 Verified Browser Support Matrix (MDN BCD `5ffb51db7f`, December 2026)

| Event | Specification | Chrome / Edge | Firefox | Safari (macOS & iOS/iPadOS) | Baseline Status |
| --- | --- | --- | --- | --- | --- |
| **`scrollend`** | CSSOM View L1 (`cssom-view-1/Overview.bs:462, 2610-2615`) | **114+** | **109+** | **26.2+** (Dec 2025) | **Baseline Newly Available (Dec 2025)** |
| **`scrollsnapchange`** | CSS Scroll Snap L2 (`css-scroll-snap-2/Overview.bs:304-355`, `SnapEvent`) | **129+** (`crbug.com/40286359`) | **No** ([bug 1843961](https://bugzil.la/1843961)) | **No** | Chromium-only |
| **`scrollsnapchanging`** | CSS Scroll Snap L2 (`css-scroll-snap-2/Overview.bs:311-316, 421-455`, `SnapEvent`) | **129+** (`crbug.com/40286359`) | **No** ([bug 1843961](https://bugzil.la/1843961)) | **No** | Chromium-only |

### 32.5.2 Normative Ordering & Trackpad Timing Semantics

Per `w3c/csswg-drafts/cssom-view-1/Overview.bs:462` (`35ceacb13f`):
> *"Scroll is **completed** when the scroll position has no more pending updates or translations and the user has completed their gesture. Scroll position updates include smooth or instant mouse wheel scrolling, keyboard scrolling, scroll-snap events, or other APIs and gestures which cause the scroll position to update and possibly interpolate. **User gestures like touch panning or trackpad scrolling aren't complete until pointers or keys have released.**"*

Per `w3c/csswg-drafts/css-scroll-snap-2/Overview.bs:304-316, 346-348` (`35ceacb13f`):
- **`scrollsnapchanging`** (`SnapEvent` with `.snapTargetBlock` & `.snapTargetInline`) fires **before** the frame's `scroll` event whenever the snap target the container *would* settle on changes:
  - During a **slow two-finger trackpad drag** (fingers on pad), `scrollsnapchanging` fires **eagerly** as the scroll position crosses the midpoint between snap areas.
  - During a **fast trackpad fling** (momentum coast), Chromium's `cc::SnapFlingController` (`cc/input/snap_fling_controller.cc:89-105` & `cc/input/input_handler.cc:1201-1310`) predicts the natural ending displacement up front (`GetSnapFlingInfoAndSetAnimatingSnapTarget()`), chooses the **final landing snap target immediately**, and fires **`scrollsnapchanging` ONCE for the final destination** (rather than spamming intermediate cards passed along the way!).
- **`scrollsnapchange`** fires **only once** upon scroll completion if the final snapped element differs from the previously snapped element — and is strictly ordered **BEFORE `scrollend`**!

### 32.5.3 Complete Trackpad Scroll & Snap Lifecycle Diagram (Cases A, B, C & D)

```mermaid
sequenceDiagram
    autonumber
    participant TP as Trackpad / OS Driver
    participant Comp as Compositor / APZ / ScrollingTree
    participant DOM as Renderer Main Thread (DOM)

    Note over TP,DOM: Case A — 2-Finger Scroll -> Lift -> Momentum Coast -> Natural Stop
    TP->>Comp: Phase::Began + Changed (active 2F swipe)
    Comp->>DOM: wheel (cancelable: true on tick 1 -> false on tick 2+) + scroll (per frame)
    TP->>Comp: Phase::Ended (fingers lifted)
    Note right of Comp: Latching holds (100ms window); NO scrollend yet!
    TP->>Comp: MomentumPhase::Began + Changed (inertial glide)
    Comp->>DOM: wheel (momentum: true, cancelable: false) + scroll (per frame)
    TP->>Comp: MomentumPhase::Ended (velocity decays to 0)
    Comp->>DOM: scroll (final offset) -> scrollend

    Note over TP,DOM: Case B — Momentum Interrupted Mid-Flight by Resting 2 Fingers
    TP->>Comp: MomentumPhase::Changed (coasting at velocity v > 0)
    Comp->>DOM: wheel (momentum: true) + scroll
    TP->>Comp: Phase::MayBegin / PANGESTURE_MAYSTART / Wayland hold (2 fingers rest)
    Note right of Comp: ZERO DOM wheel event emitted for MayBegin/hold!
    Comp->>Comp: Immediately halts momentum animation & cancels fling
    TP->>Comp: Phase::Cancelled (fingers lift without moving)
    Comp->>DOM: scrollend (fires immediately after halt & finger release!)

    Note over TP,DOM: Case C — scroll-snap-type Container (Slow Drag vs. Fast Fling, Chrome 129+)
    TP->>Comp: Slow 2F drag crossing card 1 -> card 2 midpoint
    Comp->>DOM: scrollsnapchanging (target: Card 2) -> scroll
    TP->>Comp: Fast 2F flick toward Card 5 -> Phase::Ended
    Comp->>Comp: SnapFlingController predicts final target = Card 5
    Comp->>DOM: scrollsnapchanging (target: Card 5, skips 3 & 4!) -> scroll (N frames)
    Comp->>Comp: SnapFlingCurve finishes at Card 5
    Comp->>DOM: scroll (final) -> scrollsnapchange (target: Card 5) -> scrollend

    Note over TP,DOM: Case D — Overscroll Rubber-Band Bounce at scrollTop === 0
    TP->>Comp: 2F swipe up while pinned at top (overhang stretch < 0)
    Comp->>Comp: Stretches scroller via ElasticOverscroll / ScrollAnimationRubberBand / APZ Overscroll
    TP->>Comp: Phase::Ended (fingers lift while stretched)
    Note right of Comp: Blink (cc/input/input_handler.cc:698-705) & Gecko (OVERSCROLL_ANIMATION) DEFER scrollend!
    Comp->>Comp: Spring animation rebounds stretch -> 0 px
    Comp->>DOM: scrollend (ONLY after rubber-band spring settles to 0; see WebKit quirk below!)
```

### 32.5.4 Case D Source Verification: Rubber-Band Bounce & `scrollend` Across All 3 Engines

| Engine | Source Location (Pinned) | Exact Rubber-Band → `scrollend` Behavior |
| --- | --- | --- |
| **Chromium / Blink** | `cc/input/input_handler.cc:689-714` (`2ef011aa12`); `elastic_overscroll_controller.cc:128-140` | `InputHandler::ScrollEnd()` explicitly checks `!scroll_elasticity_helper_->StretchAmount(latched_node->element_id).IsZero()`. If stretched, it inserts the node into **`deferred_scroll_ends_`** and returns early — **`scrollend` ONLY fires after the elastic rebound animation settles to `0`** (and after any snap animation finishes, `:710-714`). Furthermore, `:720-722` gates `InsertPendingScrollendContainer` on `did_scroll_x_for_scroll_gesture_ || did_scroll_y_for_scroll_gesture_` so a pure overscroll at `scrollTop === 0` that never moved the layout scroll offset does **not** fire spurious `scrollend`. |
| **Gecko / Firefox** | `gfx/layers/apz/src/AsyncPanZoomController.cpp:1612-1617, 6788-6803` & `layout/generic/ScrollContainerFrame.cpp:2374-2384` (`935724ec42`) | When a trackpad swipe ends while overscrolled, APZ transitions into **`OVERSCROLL_ANIMATION`** (still an `IsTransformingState() == true` state!). `NotifyAPZStateChange(eTransformEnd)` → `ScrollContainerFrame::SetTransformingByAPZ(false)` → `PostOrDeferScrollEndEvent()` is **NOT** invoked until the overscroll spring finishes and APZ transitions to `NOTHING`. |
| **WebKit / Safari 26.2+** | `Source/WebCore/platform/mac/ScrollingEffectsController.mm:161-165, 181-182, 223-228, 700-748`, `ScrollingTreeScrollingNode.cpp:365-382`, `AsyncScrollingCoordinator.cpp:771-843`, `LocalFrameView.cpp:6874-6890` (`96a8957d8b`) | `ScrollAnimationRubberBand` runs as an animated scroll whose completion fires `AnimatedScrollDidEnd` → `notifyScrollableAreasForScrollEnd()` → `scrollDidEnd()` (`scrollend` fires after rebound!). **Subtle Safari macOS Quirk:** Because `ScrollingEffectsController::handleWheelEvent()` calls `m_client.didStopWheelEventScroll()` at line `182` *before* launching `startRubberBandAnimationIfNecessary(wheelEvent)` at line `225`, and `ScrollingTreeScrollingNode::didStopWheelEventScroll()` (`:378-382`) only guards `if (!isScrollSnapInProgress())`, a non-momentum drag-into-rubberband-and-release can emit an early `scrollend` upon finger lift (if `isAwaitingScrollend` was already set by scroll updates) followed by the final `scrollend` once `ScrollAnimationRubberBand` settles (whereas a momentum fling into the boundary sets `m_ignoreMomentumScrolls = true` at `:162` and fires cleanly once rubber-banding stops). |

---

## 32.6 Natural Scrolling, `webkitDirectionInvertedFromDevice` & Legacy Wheel APIs

### 32.6.1 `WheelEvent.webkitDirectionInvertedFromDevice` (macOS Safari Only)

- **Exact WebKit IDL (`Source/WebCore/dom/WheelEvent.idl:44`, `96a8957d8b`):**
  ```webidl
  readonly attribute boolean webkitDirectionInvertedFromDevice;
  ```
- **Exact WebKit macOS Population (`Source/WebCore/platform/mac/PlatformEventFactoryMac.mm:805`):**
  ```objc
  m_directionInvertedFromDevice = [event isDirectionInvertedFromDevice];
  ```
  `-[NSEvent isDirectionInvertedFromDevice]` returns `YES` when macOS **System Settings → Trackpad → Scroll & Zoom → Natural scrolling** is enabled (the default since OS X 10.7 Lion), and `NO` when disabled.
- **Cross-Platform / MDN BCD Status (`5ffb51db7f`):**
  - **macOS Safari:** Exposed (`true` when Natural Scrolling is on, `false` when off).
  - **iPadOS Safari / `WKWebView`:** Attribute exists on `WheelEvent.prototype`, **hardcoded to `false`** (`PlatformWheelEvent.h:206` default member initializer `m_directionInvertedFromDevice { false }`, never populated from UIKit — see §26.1).
  - **Chrome / Edge (`third_party/blink/renderer/core/events/wheel_event.idl`) & Firefox (`dom/webidl/WheelEvent.webidl`):** **Not implemented (`undefined`)**; omitted completely from W3C Pointer Events L4 and removed from `mdn/browser-compat-data/api/WheelEvent.json`!

### 32.6.2 Why You Should NEVER Invert `deltaY` / `deltaX` Based on Natural Scrolling

All desktop OSes (macOS "Natural Scrolling", Windows Settings → Touchpad → "Drag two fingers to scroll" direction, GNOME/KDE "Natural Scrolling") flip the sign of trackpad scroll deltas **at the OS/compositor layer before the browser ever builds a `WheelEvent`**:
- Under **Natural Scrolling** (default on macOS/Windows/ChromeOS), pushing two fingers **up** moves the viewport **down** (revealing lower content, increasing `scrollTop`) → **`deltaY > 0`**.
- Under **Traditional / Reversed Scrolling**, pulling two fingers **down** moves the viewport **down** (increasing `scrollTop`) → **`deltaY > 0`**.

In **both** configurations, **`deltaY > 0` ALWAYS means "scroll viewport down / advance toward bottom content"** and **`deltaX > 0` ALWAYS means "scroll viewport right / advance toward right content"**. Attempting to read `webkitDirectionInvertedFromDevice` to "undo" Natural Scrolling breaks macOS users' muscle memory (making your app scroll backwards relative to every other app on their laptop) and creates an inconsistent UX because Chrome and Firefox intentionally refuse to expose the OS preference.

The **only** legitimate niche use of `webkitDirectionInvertedFromDevice` is inside a physical-dial / 3D-camera / musical-jog-wheel UI on macOS Safari where the app explicitly wants raw finger-swipe direction on the glass rather than viewport scroll direction — and even there, you must provide an explicit user-facing "Invert scroll/zoom direction" toggle because Chrome/Firefox/iPadOS cannot report it!

### 32.6.3 Complete Legacy Wheel API Compatibility Reference

All modern code should listen **strictly to the standard `wheel` event** (`deltaX`, `deltaY`, `deltaZ`, `deltaMode`). However, legacy libraries (including older Hammer.js plugins, Three.js forks, and PDF viewers) still reference deprecated APIs whose exact 2026 browser status is verified below against live IDLs and MDN BCD (`5ffb51db7f`):

| Legacy Event / Property | Defining IDL / Source (Pinned) | Chrome / Edge | Firefox | Safari (macOS / iOS) | Sign & Scaling Semantics |
| --- | --- | --- | --- | --- | --- |
| **`mousewheel` event** | Non-standard (IE/WebKit/Blink) | **1+** (Edge 12+) | **No (`false`)** | **3+** (iOS 1+) | Superseded by `wheel`. Never attach both `wheel` and `mousewheel` without deduplicating (fires twice in Chrome & Safari!). |
| **`WheelEvent.wheelDelta`** / **`wheelDeltaY`** / **`wheelDeltaX`** | Blink `wheel_event.idl:39-41`, WebKit `WheelEvent.idl:40-42`, Gecko `WheelEvent.webidl:22-27` | **1+** (Edge 12+) | **90+** (properties added on standard `WheelEvent` for web compat!) | **3+** (iOS 1+) | **Inverted sign** relative to `deltaY`/`deltaX`! `wheelDeltaY > 0` = scroll UP (`deltaY < 0`). Discrete mouse notch = `±120` (`kTickMultiplier = 120` in Blink `wheel_event.cc:109` & WebKit `WheelEvent.cpp:92`; Gecko `WheelEvent.cpp:60-92` multiplies ticks by `120` or trusted CSS pixels by `-3`). Trackpad ticks produce small non-multiples of `120` (e.g., `±3`, `±12`). |
| **`DOMMouseScroll` event** | Gecko `MouseScrollEvent.webidl:7-29` | **No** | **1+** (deprecated) | **No** | Legacy Gecko line-scroll event. Scroll magnitude stored in **`UIEvent.detail`** (positive = down/right, typically `±3` lines per notch); axis stored in `ev.axis` (`HORIZONTAL_AXIS = 1`, `VERTICAL_AXIS = 2`). |
| **`MozMousePixelScroll` event** | Gecko `MouseScrollEvent.webidl:7-29` | **No** | **6+** (deprecated) | **No** | Legacy Gecko pixel-scroll companion to `DOMMouseScroll`. `UIEvent.detail` holds integer pixels; `ev.axis` is `1` (horizontal) or `2` (vertical). |
| **`UIEvent.detail`** on standard `wheel` | Blink `wheel_event.cc:66`, WebKit `WheelEvent.cpp:75` | **`0`** | **`0`** | **`0`** | Always `0` on standard `wheel` events (non-zero `detail` only existed on `DOMMouseScroll`/`MozMousePixelScroll`). |

---

## 32.7 Alternative & Edge Web APIs Touching Trackpads (`WebHID`, Pointer Lock, Gamepad Touchpads, Standards Archaeology)

### 32.7.1 WebHID API (`navigator.hid`): Why Raw Multi-Touch Trackpad Access Hits Exact OS & Browser Security Walls

**MDN BCD Status (`5ffb51db7f`):** `navigator.hid` shipped in **Chrome / Edge 89+** on desktop (Windows, macOS, Linux, ChromeOS); **unsupported** on Chrome Android (`crbug.com/40628009`), Android WebView (`crbug.com/40163407`), **Firefox (No)**, and **Safari (No)**.

In theory, **WebHID is the only Web API capable of reading raw multi-touch HID Digitizer (`UsagePage 0x000D`) input reports** — including individual finger contact IDs, absolute `(X, Y)` coordinates on the glass, contact width/height (`0x000D/0x0048`, `0x000D/0x0049`), and raw force/pressure. In practice, **four layered security walls block standard laptop trackpads from WebHID**:

1. **Layer 1 — Chromium Built-In Protected Usages (`IsAlwaysProtected` & `IsProtectedReportType`) + `whatwg/hid/blocklist.txt`:**
   - Verified in **`services/device/public/cpp/hid/hid_report_utils.cc:36-67`** (`2ef011aa12`), **`third_party/blink/renderer/modules/hid/hid_device.cc:45-78`**, and **`whatwg/hid/blocklist.txt`** (`3c85c594f3`):
     - **Blocked across all OSes (Input & Output reports; `Feature` reports allowed by `IsAlwaysProtected`, blocked for Mouse/Keyboard/Keypad in `blocklist.txt`):**
       - `0xF1D0` (`kPageFido` — FIDO/U2F security keys, also reinforced by vendor/product entries in `services/device/public/cpp/hid/hid_blocklist.cc:38-111` covering YubiKey, Google Titan `0x18d1:0x5026`, Feitian, Nitrokey, OnlyKey, etc.)
       - `0x0007` (`kPageKeyboard` — Keyboard/Keypad page)
       - `0x0001 / 0x0001` (`kGenericDesktopPointer`), `0x0001 / 0x0002` (`kGenericDesktopMouse`), `0x0001 / 0x0006` (`kGenericDesktopKeyboard`), `0x0001 / 0x0007` (`kGenericDesktopKeypad`)
       - `0x0001 / 0x0080`–`0x008F` (`SystemControl`..`SystemWarmRestart`) & `0x00A0`–`0x00AF` (`SystemDock`..`SystemDisplaySwap`)
     - **Crucial Source-Verified Fact:** `kPageDigitizer` (**`0x000D`**) — including `0x000D / 0x0004` (**Touch Screen**) and `0x000D / 0x0005` (**Windows Precision Touchpad**) — is **NOT** yet listed in `IsAlwaysProtected()` or `hid_blocklist.cc` `kStaticEntries`! Instead, OS kernel policies enforce the block, and Chromium's WebHID maintainer explicitly documented in **[`whatwg/hid#125`](https://github.com/whatwg/hid/issues/125)** (March 2025) that Digitizers pose the exact same password/PIN virtual-keyboard snooping risk as mice and would be added to the blocklist if OS-level opening were ever bypassed!

2. **Layer 2 — Windows OS Exclusive Lock (`hidparse.sys` / Raw Input Manager):**
   - Windows opens standard `0x000D / 0x0004` (Touchscreen) and `0x000D / 0x0005` (Precision Touchpad) Top-Level Collections **exclusively** inside the kernel Raw Input Manager (just like `0x0001 / 0x0002` Mouse and `0x0001 / 0x0006` Keyboard).
   - Chromium's `HidServiceWin::OpenDevice()` (`services/device/hid/hid_service_win.cc:707-724`, `2ef011aa12`) opens HID paths via `CreateFile(..., FILE_SHARE_READ | FILE_SHARE_WRITE, ...)` attempting `GENERIC_WRITE | GENERIC_READ`, then `GENERIC_READ`, then `0`.
   - For a Precision Touchpad TLC, both `GENERIC_WRITE | GENERIC_READ` and `GENERIC_READ` fail with **`ERROR_ACCESS_DENIED`**, forcing fallback to `desired_access = 0` (which can only query descriptor metadata, **never read `inputreport` packets**!). Because Chromium WebHID intentionally does not bridge Windows `WM_INPUT` Raw Input API (`whatwg/hid#125`), Windows PTPs are **unreadable via WebHID** (except any separate vendor-defined `0xFF00` configuration TLC that Windows does not seize exclusively).

3. **Layer 3 — macOS IOKit Seizure & Apple Magic Trackpad `UsagePage 0xFF00`:**
   - Chromium's `HidServiceMac` opens HID devices with `IOHIDDeviceOpen(hid_device, kIOHIDOptionsTypeNone)` (`services/device/hid/hid_service_mac.cc:175`, `2ef011aa12`).
   - Standard Apple/USB mouse & keyboard TLCs are blocked by macOS TCC **Input Monitoring** privacy gates + Chromium's `IsAlwaysProtected()` filter.
   - Apple's external **Magic Trackpad** (USB/Bluetooth) exposes a **vendor-defined multitouch TLC (`UsagePage 0xFF00`)** alongside its standard mouse TLC (`0x0001/0x0002`). While the mouse collection is stripped by `IsAlwaysProtected()`, the `0xFF00` vendor collection is *not* in `hid_blocklist.cc` — however, on macOS it is claimed by Apple's `AppleMultitouchDevice` driver and gated by macOS TCC Input Monitoring permissions, whereas on **Linux** (with user udev permissions on `/dev/hidraw*`), WebHID *can* sometimes read non-blocked vendor `0xFF00` or Digitizer `0x000D` collections (e.g., external USB Magic Trackpad or Sony DualSense touchpad!).

4. **Layer 4 — Linux `/dev/hidraw*` Permissions & `udev`:**
   - `HidServiceLinux` (`services/device/hid/hid_service_linux.cc:52-89`) enumerates `/dev/hidraw*` via `udev`. By default, Linux distros restrict `/dev/hidraw*` nodes for internal I²C/PS2/USB touchpads to `root:root` (`0600`) without `uaccess` ACL tags — so Chrome cannot open them unless the user manually installs a custom `/etc/udev/rules.d/` rule (and even then, `IsAlwaysProtected()` strips `0x0001/0x0002` Mouse reports).

### 32.7.2 Pointer Lock + Trackpads (`requestPointerLock({ unadjustedMovement: true })`)

*(Cross-reference: §30.3.1 covers the Pointer Lock spec, promise API, Escape cooldown, and generic `movementX/Y` quirks. Below are the **trackpad-specific** behaviors under Pointer Lock.)*

1. **Trackpad Acceleration vs. `unadjustedMovement: true` (MDN BCD `5ffb51db7f`):**
   - **Browser Support:** Chrome/Edge **88+** (macOS 10.15.1+, Windows, ChromeOS; **not Linux**), Chrome Android **144+**, Safari **18.4+** (macOS only; iOS/iPadOS: No), Firefox **152+** (desktop; Android: No).
   - **macOS Safari Critical Caveat (`Source/WebCore/page/PointerLockController.cpp:106-111, 329-336`, `96a8957d8b`):**
     ```cpp
     bool PointerLockController::supportsUnadjustedMovement() const {
     #if HAVE(MOUSE_UNACCELERATED_MOVEMENT) || PLATFORM(IOS_FAMILY)
         return m_page->chrome().client().hasAccessoryMousePointingDevice();
     #else
         return false;
     #endif
     }
     ```
     If `options.unadjustedMovement: true` is requested on a MacBook with **no external mouse** or unsupported OS state, Safari rejects the promise with **`NotSupportedError`**! Always catch `NotSupportedError` and fall back to `el.requestPointerLock()` without `unadjustedMovement` (see §30.3.1).
   - **Trackpad Ballistics:** Even when `unadjustedMovement: true` succeeds on a laptop trackpad, macOS (`CGAssociateMouseAndMouseCursorPosition(false)` + unaccelerated delta) and Windows (`WM_INPUT` raw relative deltas) bypass **pointer-acceleration curves**, making slow 1-finger drags feel much slower on a small trackpad than on a gaming mouse — games should expose a separate "Trackpad sensitivity" multiplier rather than assuming uniform mouse DPI.

2. **Two-Finger `wheel` Scrolling While Pointer-Locked — YES, It Still Dispatches!**
   - **Chromium (`third_party/blink/renderer/core/input/mouse_wheel_event_manager.cc:60-62`, `components/input/render_widget_host_input_event_router.cc:599-607`, `input_handler_proxy.cc:1194-1275`, `2ef011aa12`):**
     - When pointer-locked, `FindMouseWheelEventTarget()` routes all `wheel` events directly to `GetPointerLockView()`, and `MouseWheelEventManager::HandleWheelEvent()` forces `UpdateWheelTarget(pointer_locked_element)`.
     - Furthermore, Chromium's `features::kPointerLockWheelScrollTarget` (`input_handler_proxy.cc:1194-1208, 1268-1275`) caches the locked element's wheel listener properties and scroll target so uncanceled trackpad `wheel` events can even scroll a locked scrollable container without hit-testing the hidden cursor!
   - **WebKit (`Source/WebCore/page/EventHandler.cpp:3796-3801` → `PointerLockController.cpp:287-294`, `96a8957d8b`):**
     - `EventHandler::handleWheelEventInternal()` intercepts locked wheel events and calls `pointerLockController().dispatchLockedWheelEvent(event)` → `m_element->dispatchWheelEvent(event, defaultHandling)`. Note: WebKit returns `true` immediately after dispatching to `m_element`, bypassing native page scroll!
   - **Gecko (`dom/events/EventStateManager.cpp:1051-1065, 1141-1145`):**
     - Retargets `wheel` events to `document.pointerLockElement` while explicitly suppressing `eContextMenu` (`:1142-1144`) and drag events (`:1051-1055`).

3. **Trackpad Pinch & Context Menu Under Pointer Lock:**
   - **`contextmenu`:** Explicitly suppressed while pointer-locked in WebKit (`EventHandler.cpp:4112`) and Gecko (`EventStateManager.cpp:1142`); Chromium suppresses cursor position updates (`RenderWidgetHostImpl::ForwardMouseEvent`, `render_widget_host_impl.cc:1840`).
   - **Trackpad Pinch (`wheel + ctrlKey` / `GestureEvent`):** In Chromium on macOS (`content/app_shim_remote_cocoa/render_widget_host_view_cocoa.mm:2069-2081` → `RenderWidgetHostViewMac::PinchEvent`, `render_widget_host_view_mac.mm:2308-2336`), `magnifyWithEvent:` does **not** check `IsPointerLocked()`! Consequently, an accidental 2-finger pinch on a trackpad during a pointer-locked WebGL FPS game will still dispatch synthetic `wheel` (`ctrlKey: true`) events and can **pinch-zoom the locked canvas** unless your locked element attaches a `{ passive: false }` `wheel` listener that calls `if (ev.ctrlKey && ev.cancelable) ev.preventDefault()` (plus `gesturestart` `preventDefault()` on Safari)!

### 32.7.3 Gamepad API Controller Touchpads (DualShock 4 / DualSense)

Sony PlayStation **DualShock 4** (VID `0x054C`, PID `0x05C4`/`0x09CC`) and **DualSense** (VID `0x054C`, PID `0x0CE6`/`0x0DF2`) controllers feature 2-point capacitive touchpads (1920×943 / 1920×1080 resolution) that act as built-in mini-trackpads:

- **Standard W3C Gamepad API Mapping (Shipped Everywhere):**
  - Only the **mechanical click** of the touchpad is exposed — as **`gamepad.buttons[17]`** (a non-standard extension index beyond the 17-button `0..16` `"standard"` mapping, exposed by Chrome/Firefox/Safari for DS4/DualSense).
  - **Zero X/Y touch coordinates** are exposed in standard `Gamepad.axes` or `Gamepad.buttons`!
- **`Gamepad.touches` / `GamepadTouch` Status (`w3c/gamepad` at `ee8c1dd960`, Verified Dec 2026):**
  - Originally proposed as a multitouch extension (`w3c/gamepad#142`, Oct 2020) and folded into the main spec (`w3c/gamepad#198`, Apr 2024).
  - **At-Risk / Unshipped in Every Browser (`w3c/gamepad#239`, Nov 10, 2026 — *"Gamepad.touches is at risk?"*):** As documented in issue `#239` and confirmed by MDN BCD (`api/Gamepad.json` has **no `touches` entry**!), **zero browsers ship `Gamepad.touches` enabled by default** — Chromium hides it behind `GamepadMultiTouch` (disabled on release), Firefox hides it behind `dom.gamepad.extensions.multitouch` (disabled on release), and Safari does not implement it.
- **Practical Way to Read DualShock 4 / DualSense Multi-Touch Coordinates on the Web:**
  - Because game controllers declare `UsagePage 0x0001 / Usage 0x0005` (**Generic Desktop / Game Pad**) — which is **NOT** blocked by `IsAlwaysProtected()` or `whatwg/hid/blocklist.txt`! — **WebHID (`navigator.hid`, Chrome/Edge 89+ desktop)** can open DS4/DualSense directly and parse the 2-finger 12-bit packed X/Y touchpad bytes right out of HID Input Report `0x01` (USB) or `0x31` (Bluetooth)!

### 32.7.4 W3C / WICG Trackpad API Standards Archaeology (2015–2026)

| Date | Spec / Issue / PR | Proposal / Topic | Outcome & Status (Dec 2026) |
| --- | --- | --- | --- |
| **2015-10-07** | [`w3c/uievents#31`](https://github.com/w3c/uievents/issues/31) | *`[Proposal] Add "Zoom" event`* (replace `wheel + ctrlKey` trackpad pinch hack with a dedicated `ZoomEvent`) | **Still open** (11+ years; untouched functionally as browsers standardized around `wheel + ctrlKey` + Safari `GestureEvent`). |
| **2015-11-12 → 2026-06-16** | [`w3c/pointerevents#587`](https://github.com/w3c/pointerevents/issues/587) → PRs [`#643`](https://github.com/w3c/pointerevents/pull/643) & [`#645`](https://github.com/w3c/pointerevents/pull/645) | *Expose inertial scrolling state in `WheelEvent`* (`readonly attribute boolean momentum` + `WheelEventInit.momentum`) | **Merged May–June 2026** into Pointer Events L4; **shipped in Chrome/Edge 151** (MDN BCD verified); Firefox & Safari pending (see §26.3). |
| **2017-05-11 → 2019-07-10** | [`w3c/pointerevents#206`](https://github.com/w3c/pointerevents/issues/206) | *Extend pointer events to support raw trackpad data* (`TrackpadTouchEvent` / raw multi-finger surface coordinates) | **Closed / Rejected (PEWG 2019-07-10, reaffirmed 2023-02-01):** deemed too low-level for Pointer Events, misaligned with indirect cursor semantics, security/fingerprinting risk, and lacking cross-OS kernel APIs. |
| **2020-10-15 → 2026-11-10** | [`w3c/gamepad#142`](https://github.com/w3c/gamepad/pull/142) → [`#198`](https://github.com/w3c/gamepad/pull/198) → [`#239`](https://github.com/w3c/gamepad/issues/239) | *`Gamepad.touches` / `GamepadTouch`* for controller capacitive touchpads (DS4/DualSense) | Folded into W3C Gamepad spec (Apr 2024), **flagged At-Risk (Nov 2026)** — 0 browsers ship enabled by default. |
| **2022-06-22 → 2025-12** | `w3c/csswg-drafts` (`cssom-view-1` commit `a8955e554a`, PR `#8205`) | *`scrollend` event* (detecting end of trackpad scroll + momentum + snap + overscroll bounce) | **Baseline Newly Available (Dec 2025):** Firefox 109, Chrome 114, Safari 26.2. |
| **2022-11-29** | [`w3c/pointerevents#462`](https://github.com/w3c/pointerevents/issues/462) | *API to determine difference between trackpad and mouse events* (filed for 3D CAD/DCC web apps) | **Closed same day (2022-11-29):** browsers declined to expose a mouse-vs-trackpad discriminator due to OS opacity & fingerprinting; directed developers toward semantic gesture features (`momentum`, `scrollend`). |
| **2023-10-23 → 2024-05-14** | `w3c/csswg-drafts` PRs [`#9515`](https://github.com/w3c/csswg-drafts/pull/9515), `#10215`, `#10288` | *`SnapEvent`: `scrollsnapchange` & `scrollsnapchanging`* (`css-scroll-snap-2`) | **Merged** into CSS Scroll Snap L2; **shipped in Chrome/Edge 129**; Firefox (`bugzil.la/1843961`) & Safari pending. |
| **2025-03-01** | [`whatwg/hid#125`](https://github.com/whatwg/hid/issues/125) | *Device access blocking: consider making way for touchpads/digitizers* in WebHID | **Open (Maintainer pushback):** Windows Raw Input Manager locks Digitizer `0x000D/0x0005` exclusively; Chrome WebHID team warned digitizers enable virtual-keyboard PIN/password logging and should likely be added to the WebHID blocklist instead. |

**Why Browsers Unanimously Rejected a Raw `TrackpadTouchEvent` / `TouchpadEvent` API (Summary of PEWG & Security Consensus):**
1. **Cross-OS Kernel Opacity:** Windows `WM_POINTER` / Win32 does not expose Precision Touchpad finger contacts to standard desktop apps (requiring `WM_INPUT` Raw Input); macOS hides raw capacitive frames behind private `MultitouchSupport.framework` (`NSTouch` only reports normalized 0..1 coordinates when explicitly opted into per `NSView`, without force geometry); Wayland separates pointer/gesture protocols from raw `libinput` touch slots.
2. **System Gesture Ownership:** 3- and 4-finger swipes control OS Spaces, Mission Control, Task View, and Overview — letting web pages hijack or suppress raw surface touches breaks OS escape hatches.
3. **Biometric Fingerprinting & Credential Snooping:** Trackpad dimensions, capacitive noise profiles, finger contact ellipse geometry, and raw coordinates enable cross-site hardware fingerprinting and (if leaked across focus boundaries as in `whatwg/hid#125`) keystroke/PIN reconstruction.
4. **Indirect Pointer Semantics:** Unlike touchscreens where a finger's `(x, y)` maps directly to a DOM element at `(clientX, clientY)`, trackpad fingers live in a **disconnected millimeter coordinate space** with no inherent DOM hit-test target.

---

## 32.8 Workaround Matrix & Verification Tests

### 32.8.1 Production Workaround Matrix

| # | Trackpad Web API Quirk / Failure Mode | Status | Affected Engines / OSes | Recommended Engineering Workaround | Test Tier |
| :-: | --- | --- | --- | --- | --- |
| 1 | **`WheelEvent.cancelable` flips `true` → `false` after Tick #1 (Blink/WebKit) or APZ ignores late `preventDefault()` (Gecko)** | `Must workaround (active)` | All 3 engines (all OSes) | Make the native-vs-custom scroll decision **synchronously on Tick #1** (`if (ev.cancelable) ev.preventDefault()`); never let Tick #1 scroll and try to cancel Tick #2+. Use CSS `overscroll-behavior: contain` for edge chaining. | `Tier 1 (Unit/Synthetic)` + `Tier 2 (Playwright/CDP)` |
| 2 | **Wheel scroll latching traps rapid synthetic/nested `wheel` events (`100 ms` WebKit, `500 ms` Blink, `1500 ms` Gecko)** | `Must workaround (active)` | All 3 engines | In apps: design nested scrollers with `overscroll-behavior` rather than expecting mid-swipe handoff. In tests: move cursor `>= 12 px` outside old scroller + wait `> 120 ms` (or wait `> 1600 ms`) between independent wheel gestures! | `Tier 2 (Playwright/WebDriver)` |
| 3 | **Secondary-click `contextmenu` fires on `pointerdown` (macOS/Linux) vs. `pointerup` (Windows)** | `Must workaround (active)` | All browsers (OS split) | Always call `ev.preventDefault()` in `contextmenu` for custom right-drag surfaces (3D orbit / canvas pan), and clean up drag state on `pointercancel`/`blur` if `contextmenu` wasn't prevented. | `Tier 2 (Cross-OS CI: Mac + Win + Linux)` |
| 4 | **Trackpad tap-to-click delivers `0–16 ms` down→up duration with `dx = dy = 0`** | `Must workaround (active)` | All browsers (all OSes) | Never treat `< 20 ms` click hold duration as synthetic/bot traffic; never rely on `:active` CSS hold states for tap feedback (trigger visual feedback on `click` / `pointerdown` with a minimum CSS transition). | `Tier 3 (Real Trackpad Hardware)` |
| 5 | **`PointerEvent.persistentDeviceId` returns the SAME ID for laptop trackpad and external mouse** | `Unfixable engine policy` | Chrome 128+, Firefox 141+ (Safari: No) | **Never** use `persistentDeviceId` to distinguish trackpad from mouse. Detect scroll characteristics via `WheelEvent.momentum` (Chrome 151+) + proportional delta scaling (§26.7). | `Tier 1 (Unit)` + `Tier 3 (Dual-Device Hardware)` |
| 6 | **Hover-on-scroll divergence: Blink updates `:hover` every scroll frame; WebKit (`100/250 ms`) & Gecko (`100 ms`) debounce until scroll stops** | `Must workaround (active)` | Cross-engine divergence | Keep `:hover` styles compositor-friendly (`color`, `opacity`, `background-color`) and avoid triggering layout reflows inside `:hover` or `pointerover` handlers; never assume `pointerover` fires mid-scroll on Safari/Firefox! | `Tier 2 (Playwright 3-Engine)` |
| 7 | **`pointerrawupdate` unsupported in Safari & partial (`movementX/Y === 0`) in Firefox 140–147; requires Secure Context in Chrome 142+** | `Version-gated` / `Must workaround` | Safari (all), Firefox `< 148`, HTTP origins in Chrome 142+ | Feature-detect `'onpointerrawupdate' in window && window.isSecureContext`; fall back cleanly to `pointermove` + `ev.getCoalescedEvents()` (Baseline via Chrome 58+, Firefox 59+, Safari 18.2+), computing deltas from `clientX/Y` rather than `movementX/Y`. | `Tier 1 (Unit)` + `Tier 2 (Playwright)` |
| 8 | **`scrollsnapchange` / `scrollsnapchanging` Chromium-only (129+); missing in Firefox & Safari** | `Version-gated` | Firefox (`bugzil.la/1843961`), Safari | Feature-detect `'onscrollsnapchange' in window`; fall back to **`scrollend`** (Baseline Dec 2025 via Safari 26.2) + checking nearest snap child's `getBoundingClientRect()` (or `IntersectionObserver`) for Firefox & Safari! | `Tier 2 (Playwright 3-Engine)` |
| 9 | **Safari macOS rubber-band release edge case on `scrollend` (possible early `scrollend` on non-momentum release before rebound settles)** | `Browser quirk` | macOS Safari 26.2+ | Inside `scrollend` handlers on macOS Safari, verify `el.scrollTop >= 0 && el.scrollTop <= el.scrollHeight - el.clientHeight` (ignore overhang offsets `< 0` or `> maxScroll`) before committing post-scroll state! | `Tier 3 (Real macOS Trackpad)` |
| 10 | **Safari `requestPointerLock({ unadjustedMovement: true })` rejects with `NotSupportedError` without external mouse; Chrome macOS lets trackpad pinch zoom under Pointer Lock** | `Must workaround (active)` | Safari 18.4+, Chrome macOS | Wrap `requestPointerLock({ unadjustedMovement: true })` in `try/catch` falling back to `requestPointerLock()` on `NotSupportedError`; while locked, attach `{ passive: false }` `wheel` (`if (e.ctrlKey && e.cancelable) e.preventDefault()`) + `gesturestart` `preventDefault()`. | `Tier 2 (Playwright)` + `Tier 3 (Real MacBook Trackpad)` |
| 11 | **WebHID blocked on Windows Precision Touchpad (`0x000D/0x0005` exclusive) & standard mouse/keyboard TLCs (`IsAlwaysProtected`)** | `Unfixable OS/security wall` | Windows / macOS / Linux (Chrome 89+); Firefox/Safari: No WebHID | Do not attempt WebHID for laptop trackpads. Use WebHID **only** for non-blocked peripherals like DualShock 4 / DualSense controller touchpads (`0x0001/0x0005`) with standard `Gamepad` (`buttons[17]`) fallback. | `Tier 3 (Physical Peripheral)` |
| 12 | **Legacy `wheelDelta` inverted sign & Firefox lacking `mousewheel` event** | `Must workaround (active)` | Cross-browser legacy migration | Remove all `mousewheel`, `DOMMouseScroll`, `MozMousePixelScroll`, and `wheelDelta` listeners; standardize 100% on `wheel` (`deltaMode` read **first**, then `deltaX`/`deltaY`). | `Tier 1 (Unit)` |

### 32.8.2 Automated Verification Test Suite (Playwright / CDP)

The following Playwright test recipes verify the three most common regression surfaces (mid-gesture `cancelable` flipping, cross-container latching timeout, and `scrollend`/`scrollsnapchange` ordering):

```typescript
import { test, expect } from '@playwright/test';

// Test Tier 2: Verify Chromium mid-gesture WheelEvent.cancelable flip
test('32.1 WheelEvent.cancelable flips false on tick 2 when tick 1 is uncanceled (Chromium)', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'CDP phase-based wheel dispatch is Chromium-specific');
  await page.setContent(`
    <div id="scroller" style="height:200px;overflow-y:scroll">
      <div style="height:2000px">Scrollable content</div>
    </div>
    <script>
      window.__log = [];
      document.getElementById('scroller').addEventListener('wheel', (e) => {
        window.__log.push({ cancelable: e.cancelable, deltaY: e.deltaY, momentum: e.momentum ?? null });
        // Intentionally do NOT preventDefault() on tick 1; try on tick 2!
        if (window.__log.length > 1) e.preventDefault();
      }, { passive: false });
    </script>
  `);

  const cdp = await page.context().newCDPSession(page);
  // Tick 1 (synthetic phase began) -> uncanceled -> flips send_wheel_events_async_ = true
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel', x: 50, y: 50, deltaX: 0, deltaY: 40,
  });
  // Tick 2 within 500ms latching window -> arrives with cancelable: false!
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel', x: 50, y: 50, deltaX: 0, deltaY: 40,
  });
  await page.waitForTimeout(100);

  const log = await page.evaluate(() => (window as any).__log);
  expect(log.length).toBeGreaterThanOrEqual(2);
  expect(log[0].cancelable).toBe(true);
  expect(log[1].cancelable).toBe(false);
});

// Test Tier 2: Verify Wheel Latching holds outer scroller vs. breaks after cursor move + timeout
test('32.2 Wheel scroll latching resets after moving pointer >= 12px and waiting > 1600ms', async ({ page }) => {
  await page.setContent(`
    <style>
      body { margin: 0; height: 2000px; }
      #inner { margin-top: 220px; height: 150px; overflow-y: scroll; border: 1px solid #000; }
      #inner > div { height: 800px; }
    </style>
    <div id="inner"><div>Inner scrollable box</div></div>
  `);

  await page.mouse.move(100, 100);
  // Start scrolling outer window so #inner slides underneath (100, 100)
  await page.mouse.wheel(0, 180);
  // Immediate second wheel (< 100ms) remains latched to outer window!
  await page.mouse.wheel(0, 80);
  await page.waitForTimeout(150);
  const innerDuringLatch = await page.evaluate(() => document.getElementById('inner')!.scrollTop);
  expect(innerDuringLatch).toBe(0);

  // Break latch across all 3 engines (Blink 500ms, WebKit 100ms, Gecko 1500ms)
  await page.mouse.move(120, 120);
  await page.waitForTimeout(1600);
  await page.mouse.wheel(0, 100);
  await page.waitForTimeout(200);

  const innerAfterBreak = await page.evaluate(() => document.getElementById('inner')!.scrollTop);
  expect(innerAfterBreak).toBeGreaterThan(0);
});

// Test Tier 2: Verify scrollsnapchange precedes scrollend & Pointer Lock keeps wheel alive
test('32.5 scrollsnapchange fires strictly before scrollend on snap container', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'scrollsnapchange is Chromium 129+ only as of Dec 2026');
  await page.setContent(`
    <style>
      #snap { height: 200px; overflow-y: scroll; scroll-snap-type: y mandatory; }
      .card { height: 200px; scroll-snap-align: start; }
    </style>
    <div id="snap">
      <div class="card" id="c1">1</div>
      <div class="card" id="c2">2</div>
    </div>
    <script>
      window.__events = [];
      const el = document.getElementById('snap');
      el.addEventListener('scrollsnapchanging', (e) => window.__events.push('changing:' + e.snapTargetBlock?.id));
      el.addEventListener('scrollsnapchange', (e) => window.__events.push('change:' + e.snapTargetBlock?.id));
      el.addEventListener('scrollend', () => window.__events.push('scrollend'));
    </script>
  `);

  await page.mouse.move(50, 50);
  await page.mouse.wheel(0, 160);
  await page.waitForFunction(() => (window as any).__events.includes('scrollend'));

  const events: string[] = await page.evaluate(() => (window as any).__events);
  const changeIdx = events.indexOf('change:c2');
  const endIdx = events.indexOf('scrollend');
  expect(changeIdx).toBeGreaterThanOrEqual(0);
  expect(endIdx).toBeGreaterThan(changeIdx);
});
```

---

### Summary of Non-Obvious Source-Verified Findings (Section 32)

1. **`WheelEvent.cancelable` flips mid-gesture in Blink & WebKit, while Gecko keeps `cancelable: true` and silently ignores late `preventDefault()`:** Chromium (`mouse_wheel_event_queue.cc:249-251, 319-325`) flips `send_wheel_events_async_ = true` → `kEventNonBlocking` after Tick #1 goes unconsumed; WebKit (`EventHandler.cpp:4026-4027`, `ScrollingTree.cpp:125-128`) latches `WheelScrollGestureState::NonBlocking`; Gecko (`InputBlockState.cpp:202-211`) keeps `mCancelable == true` in DOM (`InputData.cpp:584`) but APZ ignores all `SetContentResponse()` calls after the first response or after `apz.content_response_timeout` (**400 ms**).
2. **`kListenersForcedNonBlockingDueToFling` is touch-only in Blink (`main_thread_event_queue.cc:500-544`):** Trackpad momentum wheel events become non-cancelable via `kEventNonBlocking` (`fling_controller.cc:301-302` or `send_wheel_events_async_`) or `kListenersNonBlockingPassive`, never `kListenersForcedNonBlockingDueToFling`.
3. **Wheel latching timeouts span a 15× range across engines:** **`100 ms`** in WebKit (`ScrollLatchingController.cpp:49` & `ScrollingTreeLatchingController.cpp:40`), **`500 ms`** + **`10.0 px`** cursor slop in Chromium (`mouse_wheel_phase_handler.h:20-25`), and **`1500 ms`** + **`100 ms`** `ignoremovedelay` in Firefox (`StaticPrefList.yaml:15114-15123`).
4. **`PointerEvent.persistentDeviceId` CANNOT separate trackpads from external mice in ANY browser:** Blink (`pointer_event_factory.cc:751-759`) maps every `kMouse` pointer to a single `device_id_for_mouse_`; Gecko (`dom/events/PointerEvent.cpp:420-428`) hardcodes `1` for all `MOZ_SOURCE_MOUSE` events.
5. **Hover-on-scroll splits 1-vs-2 across engines:** Blink recomputes `:hover` and fires `kRelativeMotionEvent` synthetic mousemoves on every `BeginMainFrame` during scroll, whereas WebKit (`100 ms` / `250 ms` adaptive timer) and Gecko (`100 ms` `mScrollActivityTimer`) debounce hover updates until trackpad scrolling stops.
6. **WebHID blocks laptop touchpads via OS exclusivity rather than `hid_blocklist.cc`:** `kPageDigitizer` (`0x000D`) is not in Chromium's `IsAlwaysProtected()` (`hid_report_utils.cc:36-67`), yet Windows Raw Input Manager locks `0x000D/0x0005` Precision Touchpads exclusively so `CreateFile` fails with `ERROR_ACCESS_DENIED` (`hid_service_win.cc:707-724`), while `whatwg/hid#125` confirms digitizer snooping risks preclude bypassing it.
7. **`Gamepad.touches` is At-Risk (zero browsers ship it enabled by default as of Nov 2026, `w3c/gamepad#239`):** Reading DualShock 4 / DualSense multi-touch coordinates still requires WebHID (`0x0001/0x0005` is unblocked!), while standard Gamepad API only exposes press-only `buttons[17]`.

---

**Navigation:** [← Ch. 30: Frontend Frameworks, Gesture Animations & ML Recognition](../part_6_toolkits_and_domains/30_web_frameworks_animations_and_ml_gestures.md) | [Master Index](../README.md) | [Ch. A: Hammer.js Evolution (v2.0 → v2.1 → v3.0) & Codebase Audit →](../appendices/appendix_a_hammerjs_v2_v3_comparison.md)
