<!-- Part 3 · Web Standards, CSS & DOM Boundaries | Chapter 34 | Internal Section Prefix: §35 -->
> **Part 3 · Web Standards, CSS & DOM Boundaries · Chapter 34** *(Internal section prefix: `§35`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 35: Browser Text Selection, Caret Positioning & Touch-Handle Arbitration

> **Chapter Cross-References & Scope Boundary:**
> This chapter (Book Chapter 34, internal prefix `§35`) audits the **browser engine text-selection gesture state machines, `selectstart`/`selectionchange` event lifecycles, OS/browser touch selection handles, `caretPositionFromPoint` / `Selection.getComposedRanges` APIs, and hybrid selectable + draggable component arbitration**.
>
> To avoid duplicating material already verified elsewhere in this knowledge base:
> - **iOS Safari magnifying loupe & callout CSS suppression workarounds (`-webkit-touch-callout`, `-webkit-user-select` quirks on iOS WebViews)** are cataloged in **[Ch. 16 (§5)](../part_5_browser_quirks_and_trackpads/16_safari_webkit_quirks_catalog.md)**; `§35.1.2` and `§35.3` examine the live UIKit/WebKit ObjC++ gesture-arbitration internals (`WKTextInteractionWrapper`, `BETextInteraction`, `_isTouchNearSelectionHandle:`) and unprefixed `user-select` semantics in Safari 27.x.
> - **Rich-text editor domain architectures (ProseMirror, CodeMirror, Slate, TipTap)** are surveyed at a high level in **[Ch. 21 (§19)](../part_6_toolkits_and_domains/21_domain_architectures_and_history.md)**; `§35.2` and `§35.4` cite specific primary-source caret hit-testing and drag-vs-selection state machines from `prosemirror-view` and `@codemirror/view` strictly as library-independent architectural evidence.
> - **IME composition, RTL/vertical writing modes, and CJK word-boundary segmentation** are covered in **[Ch. 23 (§23)](../part_6_toolkits_and_domains/23_i18n_rtl_vertical_scripts_and_ime.md)**.
> - **General Shadow DOM event retargeting, focus/blur lifecycles, and HTML5 Drag-and-Drop (`[draggable="true"]`, `dragstart`..`drop`)** are covered in **[Ch. 27 (§28)](../part_3_web_standards_and_css/27_shadow_dom_iframes_top_layer_focus_and_dnd.md)**; `§35.3.2` isolates the specific interaction where an active non-collapsed text selection converts a plain mouse drag into native HTML5 text DnD.
> - **General desktop mouse slop, post-drag click suppression, and touch-to-mouse compatibility synthesis** are covered in **[Ch. 32 (§33)](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md)**; `§35.4`–`§35.5` layer text-selection arbitration on top of those primitives.

---

### Source Provenance & Pinned Commits (Verified December 16, 2026)

| Repository | Pinned Commit SHA | Commit Date (UTC) | Primary Files Verified |
| --- | --- | --- | --- |
| `chromium/chromium` | `682167ae40945e4849990c07213b2f1f7a2ce7a9` | 2026-12-16 | `third_party/blink/renderer/core/editing/{selection_controller.cc,frame_selection.cc,dom_selection.cc,selection.idl,selection_editor.cc}`, `third_party/blink/renderer/core/input/{event_handler.cc,mouse_event_manager.cc,gesture_manager.cc}`, `third_party/blink/renderer/core/dom/document.cc`, `third_party/blink/renderer/core/html/forms/text_control_element.cc`, `third_party/blink/renderer/core/css/css_properties.json5`, `ui/touch_selection/{touch_selection_controller.cc,touch_handle.cc,longpress_drag_selector.cc}`, `content/browser/renderer_host/{render_widget_host_view_android.cc,input/touch_selection_controller_input_observer.cc,input/touch_selection_controller_client_aura.cc}` |
| `WebKit/WebKit` | `19c724ed81a685d4ddf598927084094c77ef7331` | 2026-12-16 | `Source/WebCore/page/{EventHandler.h,EventHandler.cpp,DOMSelection.cpp}`, `Source/WebCore/editing/FrameSelection.cpp`, `Source/WebCore/dom/Document.cpp`, `Source/WebCore/html/HTMLTextFormControlElement.cpp`, `Source/WebCore/css/CSSProperties.json`, `Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml`, `Source/WebKit/UIProcess/ios/{WKContentViewInteraction.mm,WKTextInteractionWrapper.mm}`, `Source/WebKit/WebProcess/WebPage/ios/WebPageIOS.mm` |
| `mozilla-firefox/firefox` | `d5a9ac171453565d163a22c112adadaaf794d8ec` | 2026-12-15 | `layout/generic/{nsFrameSelection.h,nsFrameSelection.cpp,nsIFrame.cpp}`, `layout/base/{AccessibleCaretEventHub.h,AccessibleCaretEventHub.cpp,AccessibleCaretManager.cpp,PresShell.cpp}`, `dom/base/{Selection.cpp,SelectionChangeEventDispatcher.cpp,Document.cpp}`, `dom/webidl/Document.webidl`, `dom/events/EventStateManager.cpp`, `modules/libpref/init/StaticPrefList.yaml`, `servo/components/style/values/specified/ui.rs` |
| `w3c/selection-api` | `b475d4ba72cbe08f5015040dcd9fb4cf9133dd00` | 2026-06-11 | `index.html` (`getComposedRanges()`, user interactions, `selectstart`, `selectionchange` task coalescing) |
| `w3c/csswg-drafts` | `11f4e10fa4ef5de6b627a24d29a1571425b64f7e` | 2026-12-15 | `cssom-view-1/Overview.bs` (`caretPositionFromPoint`, `CaretPositionFromPointOptions`), `css-ui-4/Overview.bs` (`user-select`) |
| `mdn/browser-compat-data` | `e80a913af8b5a3b1ad126ec5ea1bc325d6d2dd30` | 2026-12-15 | `api/{Document,Selection,CaretPosition,Node,HTMLInputElement,HTMLTextAreaElement,ShadowRoot}.json`, `css/properties/user-select.json` |
| `ProseMirror/prosemirror-view` | `ca4c78e9b56f1b164c0b3758b59d8748f11b7534` | 2026-04-01 | `src/{dom.ts,domcoords.ts,input.ts,selection.ts}` |
| `codemirror/view` | `fbff59ba004d80d8c914f64c42586387b08706ac` | 2026-04-15 | `src/{input.ts,dom.ts}` |

---

## Table of Contents

- [35.1 Live Browser Engine Selection Gesture State Machines (Blink, WebKit, Gecko)](#351-live-browser-engine-selection-gesture-state-machines-blink-webkit-gecko)
- [35.2 Selection Events & Caret Hit-Testing APIs (`selectstart`, `selectionchange`, `caretPositionFromPoint`)](#352-selection-events--caret-hit-testing-apis-selectstart-selectionchange-caretpositionfrompoint)
- [35.3 Touch Selection Handles, Loupe Grippers & Gesture Hijacking](#353-touch-selection-handles-loupe-grippers--gesture-hijacking)
- [35.4 Hybrid Selectable + Draggable Component Architecture](#354-hybrid-selectable--draggable-component-architecture)
- [35.5 Standalone TypeScript Reference: `SelectionGestureArbiter`](#355-standalone-typescript-reference-selectiongesturearbiter)
- [35.6 Workaround Triage Matrix (`WS01`–`WS12`) & Verification Test Matrix (`TS01`–`TS10`)](#356-workaround-triage-matrix-ws01ws12--verification-test-matrix-ts01ts10)

---

## 35.1 Live Browser Engine Selection Gesture State Machines (Blink, WebKit, Gecko)

Native text selection is not a passive CSS layer; it is a **first-class browser gesture recognizer** that competes directly with application pointer gestures at three distinct pipeline stages: **(1) browser-process / UIKit touch-handle pre-filtering**, **(2) pre-DOM `PresShell` / `EventHandler` dispatch**, and **(3) post-DOM default-action handling on `mousedown`, `mousemove`, and `GestureLongPress`**. Understanding which stage owns the input stream in each engine explains why calling `pointerdown.preventDefault()` fails to stop text selection on desktop, why `selectstart.preventDefault()` silently does nothing on iOS Safari touch selection, and why grabbing a selection handle on Android or Firefox delivers *zero* `pointerdown` events to JavaScript.

```mermaid
flowchart TB
    IN["Raw Input Stream<br/>(Mouse / Pen / Touch)"] --> SPLIT{"Modality & Active<br/>Selection State"}

    SPLIT -->|"Touch + Visible Handles<br/>or Long-Press Drag"| PRE["Pre-DOM Handle & Loupe Interceptors"]
    PRE --> BLINK_H["Blink / Chromium<br/>TouchSelectionController::WillHandleTouchEvent<br/>Swallows touch sequence in BrowserMain;<br/>InputVizard RequestInputBack + ResetGestureDetection"]
    PRE --> WK_H["WebKit / iOS<br/>WKTextInteractionWrapper (BETextInteraction)<br/>+ _isTouchNearSelectionHandle (44 pt pad)<br/>Forces handleUnpreventableTouchEvent"]
    PRE --> GECKO_H["Gecko / Firefox<br/>PresShell -> AccessibleCaretEventHub<br/>PressCaretState / DragCaretState returns<br/>eConsumeNoDefault + cancels APZ pan"]

    SPLIT -->|"Desktop Mouse Down<br/>(button === 0)"| MD["DOM Dispatch:<br/>pointerdown -> mousedown"]
    MD -->|"mousedown.preventDefault()"| APP_OWN["App Owns Gesture<br/>Blink: skips SelectionController::HandleMousePressEvent<br/>WebKit: swallowEvent=true, m_mouseDownMayStartSelect=false<br/>Gecko: eConsumeNoDefault aborts nsIFrame::HandlePress"]
    MD -->|"mousedown NOT prevented"| IN_SEL{"Hit Inside Existing<br/>Non-Collapsed Selection?"}

    IN_SEL -->|"Yes + Drag > Hysteresis<br/>(& >= TextDragDelay)"| DND["Native HTML5 Text Drag-and-Drop<br/>Blink: 3 px/150 ms (mac), 4 px/0 ms (Win/Lin)<br/>WebKit: TextDragHysteresis=3 px, 150 ms (Cocoa)<br/>Gecko: DragThresholdX/Y (fallback 5 px)<br/>Fires dragstart + pointercancel"]
    IN_SEL -->|"No (or macOS drag < 150 ms)"| SEL_START["Dispatch Cancelable selectstart<br/>(Except: WebKit iOS touch IPC &<br/>Gecko text controls pref=false)"]
    SEL_START -->|"selectstart.preventDefault()"| APP_DRAG["Selection Aborted;<br/>Custom Pointer Drag Continues"]
    SEL_START -->|"selectstart Allowed"| DRAG_SEL["Native Drag-Selection Active<br/>Blink: SelectionController::UpdateSelectionForMouseDrag<br/>WebKit: EventHandler::updateSelectionForMouseDrag<br/>Gecko: nsFrameSelection::HandleDrag"]

    SPLIT -->|"Touch Stationary Hold<br/>(No Active Handle Hit)"| LP["OS / Engine Long-Press Word Select<br/>Blink: GestureManager -> HandleGestureLongPress<br/>WebKit iOS: BETextInteraction -> WebPageIOS setSelectedRange<br/>Gecko: AccessibleCaretEventHub LongTapState -> SelectWordOrShortcut"]
```

### 35.1.1 Blink / Chromium (`chromium/chromium@682167ae40`)

Blink splits text selection across two processes: a **renderer-side `SelectionController`** (for mouse drag-select, multi-click, and `GestureLongPress`) and a **browser-process `TouchSelectionController`** (for Android and ChromeOS/Aura teardrop handles and long-press-and-drag extension).

#### 1. Renderer `SelectionController` & `MouseEventManager` Gatekeeping

1. **`mousedown.preventDefault()` vs. `pointerdown.preventDefault()`**:
   - In [`third_party/blink/renderer/core/input/event_handler.cc:1013-1072`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/input/event_handler.cc#L1013-L1072), `EventHandler::HandleMousePressEvent` dispatches `pointerdown` (and `mousedown` via `DispatchMousePointerEvent`). Only when `event_result == WebInputEventResult::kNotHandled` (`event_handler.cc:1064-1072`) does Blink invoke `mouse_event_manager_->HandleMousePressEvent(mev)`, which in turn calls `SelectionController::HandleMousePressEvent(event)` ([`mouse_event_manager.cc:776-778`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/input/mouse_event_manager.cc#L776-L778)).
   - Crucially, **`event_handler.cc:1041` calls `GetSelectionController().InitializeSelectionState()` *after* `mousedown` dispatch** (even if `mousedown` was prevented) so a prior drag state does not leak across presses, while skipping `SelectionController::HandleMousePressEvent` leaves `mouse_down_may_start_select_ == false`.
   - Note that for mouse input, `pointerdown.preventDefault()` does **not** suppress `mousedown` (per W3C Pointer Events, `pointerdown.preventDefault()` only suppresses *compatibility mouse events generated from touch/pen*, not primary physical mouse events — see **[Ch. 32 (§33.2)](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md)**). Therefore, on desktop mouse input, `pointerdown.preventDefault()` alone **never** blocks Blink text selection; only `mousedown.preventDefault()`, `selectstart.preventDefault()`, or `user-select: none` stops `SelectionController`.

2. **`mouse_down_may_start_select_` & `HandleMousePressEvent`**:
   - In [`third_party/blink/renderer/core/editing/selection_controller.cc:1227-1268`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/editing/selection_controller.cc#L1227-L1268):
     ```cpp
     mouse_down_may_start_select_ = (CanMouseDownStartSelect(event.InnerNode()) ||
                                     IsSelectionOverLink(event)) &&
                                    !event.GetScrollbar();
     if (mouse_down_may_start_select_) {
       if (auto* pseudo = DynamicTo<PseudoElement>(
               event.GetHitTestResult().InnerPossiblyPseudoNode());
           pseudo && pseudo->HasActivationBehavior()) {
         mouse_down_may_start_select_ = false;
       }
     }
     ```
   - `CanMouseDownStartSelect(Node*)` (`selection_controller.cc:126-136`) queries `node->CanStartSelection()`, which checks computed `user-select` (`LayoutObject::IsSelectable()`). Note lines `1240-1246`: Blink explicitly disables selection initiation on CSS activation-behavior pseudo-elements such as `::scroll-marker` and `::interest-button`.
   - Multi-click gating (`selection_controller.cc:1249-1259`): `mouse_down_allows_multi_click_` is `!event.Event().FromTouch() || IsEditablePosition(...)` — restricting double-tap word selection on touch strictly to editable regions so double-tap-to-zoom and rapid taps on non-editable buttons do not select words.
   - Dispatch branches by `click_count`: `>= 3` → `HandleTripleClick` (`L1168`, `TextGranularity::kParagraph`), `== 2` → `HandleDoubleClick` (`L1129`, `SelectClosestWordFromMouseEvent`), else → `HandleSingleClick` (`L443`).

3. **Existing-Selection Reservation (`HandleSingleClick`) & Drag-Selection (`UpdateSelectionForMouseDrag`)**:
   - In `HandleSingleClick` (`selection_controller.cc:495-510`), if `!extend_selection && Selection().Contains(v_point)`, Blink sets `mouse_down_was_single_click_in_selection_ = true` and **returns `false` without collapsing the selection**. On mouse, this preserves the range so `MouseEventManager::HandleDrag` can initiate HTML5 text drag-and-drop; if the user releases at the exact press coordinate without dragging (`selection_controller.cc:1327-1346`), `HandleMouseReleaseEvent` then collapses or clears the selection on `mouseup`. On touch, `HandleTapInsideSelection` (`L617-650`) repaints the selection endpoints (`MarkSelectionEndpointsForRepaint`) and re-shows floating handles and the context menu.
   - During mouse movement with primary button held, `MouseEventManager::HandleMouseDraggedEvent` (`mouse_event_manager.cc:875-965`) runs `HandleDrag()` **first** (`L896-903`). Only if HTML5 drag does not claim the gesture does Blink set `mouse_down_may_start_drag_ = false` (`L934`) and call `SelectionController::HandleMouseDraggedEvent` (`selection_controller.cc:1270-1289`), which hits-tests `mouse_down_pos_` if `selection_state_ != kExtendedSelection` and calls `UpdateSelectionForMouseDrag` (`L652-747`).
   - Inside `UpdateSelectionForMouseDrag` (`L688-691`), if `selection_state_ == kHaveNotStartedSelection`, Blink dispatches `selectstart` (`DispatchSelectStart(target)`). If canceled (`!= DispatchEventResult::kNotCanceled`), it aborts selection updates immediately (`return WebInputEventResult::kHandledApplication`).

4. **Touch Long-Press (`HandleGestureLongPress`) & Two-Finger Tap (`HandleGestureTwoFingerTap`)**:
   - When Chromium's gesture detector emits `kGestureLongPress`, `GestureManager::HandleGestureLongPress` ([`gesture_manager.cc:495-573`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/input/gesture_manager.cc#L495-L573)) invokes `selection_controller_->HandleGestureLongPress(hit_test_result)` (`L556`).
   - Inside `SelectionController::HandleGestureLongPress` (`selection_controller.cc:1428-1479`), Blink checks `inner_node_is_selectable` (`IsEditable || IsTextNode || CanStartSelection`) and calls `SelectClosestWordFromHitTestResult(..., SelectInputEventType::kTouch)` (`L801-886`), which explicitly rejects whitespace-only or newline-leading ranges (`L843-868`) and routes through `UpdateSelectionForMouseDownDispatchingSelectStart` (`L875-885`) with `.SetShouldShowHandle(true)`.
   - Crucially, lines `1466-1472` enforce strict W3C `selectstart` compliance on touch long-press:
     ```cpp
     if (select_word_result == SelectWordResult::kCanceled) {
       return false;
     }
     ```
     If the page called `selectstart.preventDefault()`, Blink **does not** fall back to `SetCaretAtHitTestResult(hit_test_result)`.
   - `HandleGestureTwoFingerTap` (`gesture_manager.cc:584-590`, `selection_controller.cc:1481-1497`) places a caret via `SetCaretAtHitTestResult` and opens the touch context menu.

5. **Browser-Process Touch Handle Interception (`ui/touch_selection/` & `RenderWidgetHostViewAndroid`)**:
   - Note an architectural evolution in Chromium: the historical `components/input/touch_selection_controller_input_event_filter.cc` no longer exists in the December 2026 tree. Instead, Chromium separates **gesture observation** (`content/browser/renderer_host/input/touch_selection_controller_input_observer.cc:63-115`, observing `GestureLongPress`, `GestureTapDown` double-press, `GestureTap`, and `GestureScrollBegin` acks for Android swipe-to-move-cursor) from **pre-renderer touch interception** in `ui/touch_selection/touch_selection_controller.cc`, `ui/touch_selection/touch_handle.cc`, `ui/touch_selection/longpress_drag_selector.cc`, `content/browser/renderer_host/render_widget_host_view_android.cc`, and `content/browser/renderer_host/input/touch_selection_controller_client_aura.cc`.
   - On Android, `RenderWidgetHostViewAndroid::OnTouchHandleEvent` ([`render_widget_host_view_android.cc:1796-1808`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/content/browser/renderer_host/render_widget_host_view_android.cc#L1796-L1808)) delegates to `touch_selection_controller_->WillHandleTouchEvent(event)` **before** forwarding touches to Blink.
   - Inside `TouchSelectionController::WillHandleTouchEvent` ([`touch_selection_controller.cc:185-198`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/touch_selection/touch_selection_controller.cc#L185-L198)) and `WillHandleTouchEventImpl` (`L403-434`), priority order is:
     1. **`LongPressDragSelector`** (`longpress_drag_selector.cc:27-130`): handles Android's long-press-then-drag continuous selection extension without lifting the finger; once active, consumes all subsequent `Action::MOVE` events in the browser process and hides the teardrop handles (`GetStartVisible() / GetEndVisible()` return `false` while `longpress_drag_selector_.IsActive()`, `L839-851`).
     2. **Insertion handle** (`kInsertionActive`) or **closer selection handle** (`kSelectionActive`, picking whichever of `start_selection_handle_` / `end_selection_handle_` has smaller squared distance from `event_pos`, `L425-430`).
     3. **`TouchHandle::WillHandleTouchEvent`** ([`touch_handle.cc:170-225`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/ui/touch_selection/touch_handle.cc#L170-L225)) hit-tests the handle's visible bounds against a circle of radius `clamp(touchMajor, 1.0f, 36.0f) * 0.5f` (`kMinTouchMajorForHitTesting = 1.0f`, `kMaxTouchMajorForHitTesting = 36.0f`, `L27-33`) — and **only below or at `drawable_bounds.y()`** (`L190-191`) so tapping the line of text *above* a teardrop still hits the text!
   - When `Action::DOWN` is claimed by a handle, `consume_touch_sequence_ = true` (`touch_selection_controller.cc:194-197`) swallows the entire touch stream before Blink sees a single event. Even when Chromium's **InputVizard** has transferred input handling to `VizCompositorThread`, `RenderWidgetHostViewAndroid::OnSelectionEvent` (`render_widget_host_view_android.cc:2371-2391`) reacts to `ui::SELECTION_HANDLES_SHOWN` by calling `input_transfer_handler_->RequestInputBack(kStartTouchSelectionDragGesture)` to pull input back to `BrowserMain` and immediately calls `ResetGestureDetection()`, sending a synthetic `TouchCancel` / `pointercancel` to web content!

---

### 35.1.2 WebKit / Safari (`WebKit/WebKit@19c724ed81`)

WebKit implements two dramatically different selection pipelines: a **WebCore `EventHandler` mouse pipeline** (macOS/desktop Safari) and an **out-of-process UIKit / BrowserEngineKit `WKTextInteractionWrapper` pipeline** (iOS/iPadOS Safari).

#### 1. Desktop WebCore `EventHandler` Pipeline

- **`mousedown.preventDefault()` gate**: In [`Source/WebCore/page/EventHandler.cpp:2228-2255`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/page/EventHandler.cpp#L2228-L2255), `EventHandler::handleMousePressEvent(const PlatformMouseEvent&)` initializes `m_mouseDownMayStartSelect = false` (`L2114`), dispatches DOM `mousedown` (`L2228`), and sets `swallowEvent = !dispatchMouseEvent(...)`. Only when `!swallowEvent` (`L2248-2253`) does it invoke `handleMousePressEvent(mouseEvent)` (`L900`), which sets `m_mouseDownMayStartSelect = canMouseDownStartSelect(event) && !event.scrollbar()` (`L923`).
- **Single-click & existing selection**: `handleMousePressEventSingleClick` ([`EventHandler.cpp:791-865`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/page/EventHandler.cpp#L791-L865)) checks `!extendSelection && frame->selection().contains(vPoint)` (`L806-809`), sets `m_mouseDownWasSingleClickInSelection = true`, and returns `false` to preserve the selection for potential text drag. Before modifying selection, it also consults `editor().client()->shouldAllowSingleClickToChangeSelection(...)` (`L820`) and `FrameSelection::shouldChangeSelection` ([`FrameSelection.cpp:2876-2886`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/editing/FrameSelection.cpp#L2876-L2886)).
- **Mouse-drag & hysteresis**: `EventHandler::handleMouseDraggedEvent` (`EventHandler.cpp:1082-1145`) runs `handleDrag(event, checkDragHysteresis)` (`L1109`) before selection extension. Drag hysteresis constants live in [`Source/WebCore/page/EventHandler.h:135-139`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/page/EventHandler.h#L135-L139):
  - `LinkDragHysteresis = 40`, `ImageDragHysteresis = 5`, **`TextDragHysteresis = 3`**, `GeneralDragHysteresis = 3`.
  - On Cocoa (macOS), `EventHandler::TextDragDelay` is **`150_ms`** (`EventHandler.cpp:205`; `0_s` on non-Cocoa, `L207`). Inside `EventHandler::handleDrag` (`L5034-5064`), if a mouse drag begins inside an existing text selection **within `< 150 ms`** of `mousedown`, WebKit aborts the text drag (`m_mouseDownMayStartDrag = false`) and lets `updateSelectionForMouseDrag` (`L1212-1295`) start a fresh selection instead! If held `>= 150 ms`, dragging `>= 3 px` initiates native text DnD.
  - Inside `updateSelectionForMouseDrag` (`L1251-1254`), if `m_selectionInitiationState == HaveNotStartedSelection`, WebKit calls `dispatchSelectStart(target.get())` (`L562-570`); if prevented, it sets `m_mouseDownMayStartSelect = false` and aborts.

#### 2. iOS / iPadOS UIProcess Pipeline (`WKContentViewInteraction.mm` & `WKTextInteractionWrapper.mm`)

On iOS and iPadOS, **WebCore's mouse-drag selection path is bypassed for touch** (`EventHandler.cpp:1112`: `if (event.event().inputSource() == MouseEventInputSource::Touch) return false;`). Instead, selection gestures live in UIProcess ObjC++:

1. **`WKTextInteractionWrapper` (`BETextInteraction` vs. `UIWKTextInteractionAssistant`)**:
   - In [`Source/WebKit/UIProcess/ios/WKTextInteractionWrapper.mm:110-186`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/UIProcess/ios/WKTextInteractionWrapper.mm#L110-L186), when BrowserEngineKit async text interactions are active (`USE(BROWSERENGINEKIT)` and `view.shouldUseAsyncInteractions`), WebKit installs a **`BETextInteraction`** (`_asyncTextInteraction`, `L131-133`) rather than legacy `UIWKTextInteractionAssistant`. Both expose a **`UITextSelectionDisplayInteraction`** (`L171-184`) that owns the native UIKit `highlightView` (`L204`) and lollipop `handleViews` (`L213`).
2. **Magnifying Loupe & IPC Selection Commands**:
   - In [`Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm:5230-5350, 8623-8630`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L5230-L5350), UIKit's loupe recognizer (`textInteractionLoupeGestureRecognizer`) drives async IPC calls into the WebProcess: `selectTextWithGranularity:atPoint:` (`L5302-5317`), `beginSelectionInDirection:` (`L5319-5327`), `updateSelectionWithExtentPoint:withBoundary:` (`L5334-5350`), `changeSelectionWithTouchAt:` (`L4947-4982`), and `selectWordForReplacement` (`L8623-8630`).
   - **Critical consequence for `selectstart`**: In [`Source/WebKit/WebProcess/WebPage/ios/WebPageIOS.mm:1823-1860`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/WebProcess/WebPage/ios/WebPageIOS.mm#L1823-L1860), these IPC handlers call `frame->selection().setSelectedRange(..., UserTriggered::Yes)` (`FrameSelection.cpp:2397-2433`), which checks `shouldChangeSelection` (native WebKit client delegate) but **never dispatches DOM `selectstart`**. This is why MDN BCD ([`api/Node.json`](https://github.com/mdn/browser-compat-data/blob/e80a913af8b5a3b1ad126ec5ea1bc325d6d2dd30/api/Node.json)) records `Node.selectstart` as **`safari_ios: false`** despite desktop Safari supporting it since 1.3.
3. **44 pt Selection-Handle Unpreventable Touch Override**:
   - Look at [`WKContentViewInteraction.mm:1713-1731, 2797-2830`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L2797-L2830):
     ```objc
     static constexpr float handleHitTestPadding = 44;
     ```
     When a range selection has visible handles (`[self _isTouchNearSelectionHandle:]`) and WebKit's `shouldAllowTouchMoveToChangeSelectionQuirk` is active, any touch landing within **`44 pt` (`88 × 88 pt` inflated rect)** of `caretRectAtStart` or `caretRectAtEnd` sets `_touchStartedNearSelectionHandle = YES` (`L1714`), forcing `nativeWebTouchEvent->setCanPreventNativeGestures(false)` and routing subsequent `touchmove`/`touchend` through `_page->handleUnpreventableTouchEvent(...)` (`L1723-1727`) so page `touchmove.preventDefault()` cannot block handle dragging.

#### 3. `-webkit-user-select` vs. Unprefixed `user-select` in Safari 27.x

Primary-source verification of [`Source/WebCore/css/CSSProperties.json:16205-16265`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/css/CSSProperties.json#L16205-L16265), [`UnifiedWebPreferences.yaml`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml), and [`mdn/browser-compat-data@e80a913af8` (`css/properties/user-select.json`)](https://github.com/mdn/browser-compat-data/blob/e80a913af8b5a3b1ad126ec5ea1bc325d6d2dd30/css/properties/user-select.json) reveals a subtle, high-impact December 2026 divergence:
- Unprefixed `user-select` (`CSSUserSelectEnabled`, `status: stable`, `defaultValue: true`) shipped in **Safari 27.3** (macOS), whereas MDN BCD still lists `safari_ios` as prefixed `-webkit-user-select` only (`version_added: "3"`). Production stylesheets **must still emit both `-webkit-user-select` and `user-select`** for iOS Safari / WKWebView and pre-27.3 Safari!
- **Not an alias — opposite inheritance models (`CSSProperties.json:16230`)**:
  > `"Not an alias of 'user-select': this property is inherited, and it only applies when it has been specified and 'user-select' has not (hence the has-explicitly-set flags on both)."`
  - `-webkit-user-select` (`status: "obsolete"`) is **`inherited: true`** (`m_inheritedRareData`).
  - Unprefixed `user-select` is **`inherited: false`** (`m_nonInheritedData`, matching CSS UI 4's used-value cascade on `auto`).
  - `user-select: contain` has **`"status": "unimplemented"`** (`CSSProperties.json:16244-16246`).

---

### 35.1.3 Gecko / Firefox (`mozilla-firefox/firefox@d5a9ac1714`)

Gecko separates desktop mouse selection (`nsIFrame` + `nsFrameSelection`) from touch selection handles (`AccessibleCaretEventHub` + `AccessibleCaretManager`), which intercept events inside `PresShell` **before** DOM dispatch.

#### 1. Desktop `nsFrameSelection` & `nsIFrame`

- **`mousedown.preventDefault()` gate**: In [`layout/generic/nsIFrame.cpp:5059-5073`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/layout/generic/nsIFrame.cpp#L5059-L5073), `nsIFrame::HandlePress` immediately exits if `*aEventStatus == nsEventStatus_eConsumeNoDefault` (set by `mousedown.preventDefault()`) or if `aEvent->mClass == eTouchEventClass` (`L5067`).
- **`GetDragState()` (formerly `GetMouseDownState()`)**: In December 2026 Gecko ([`layout/generic/nsFrameSelection.h:534-541, 1461`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/layout/generic/nsFrameSelection.h#L534-L541)), the historical `GetMouseDownState()` boolean was renamed to **`GetDragState()` / `SetDragState(bool)`** (`mDragState`). When `nsIFrame::HandleDrag` ([`nsIFrame.cpp:5729-5755`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/layout/generic/nsIFrame.cpp#L5729-L5755)) runs on `eMouseMove`, it aborts immediately if `!frameselection->GetDragState()` (`L5742-5745`).
- **`HandleClick`, `HandleDrag`, `TakeFocus`**:
  - [`layout/generic/nsFrameSelection.cpp:1307-1353`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/layout/generic/nsFrameSelection.cpp#L1307-L1353) (`HandleClick`) updates bidi level, sets `MOUSEDOWN_REASON + DRAG_REASON`, supports Gecko's unique multi-range `Ctrl/Cmd`-click selection (`FocusMode::kMultiRangeSelection`), and delegates to `TakeFocus` (`L1453-1525`).
  - `HandleDrag` (`nsFrameSelection.cpp:1355-1395`) constrains the dragged frame to the anchor subtree (`ConstrainFrameAndPointToAnchorSubtree`), resolves offsets via `GetContentOffsetsFromPoint`, and calls `HandleClick(..., FocusMode::kExtendSelection)`.
  - Inside `TakeFocus` (`L1484-1487`), Gecko constructs `Selection::AutoUserInitiated`, which enables `MaybeDispatchSelectstartEvent` inside [`dom/base/Selection.cpp:1209-1223`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/base/Selection.cpp#L1209-L1223).
- **Desktop text DnD vs. drag-select arbitration**: In [`dom/events/EventStateManager.cpp:2803-2887`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/events/EventStateManager.cpp#L2803-L2887), `GenerateDragGesture` aborts immediately if `frameSel->GetDragState()` is true (`L2871-2874`, meaning drag-selection already claimed the press) or if `!IsOutsideDragThreshold(distance)` (`LookAndFeel::IntID::DragThresholdX/Y`, defaulting to **`5 px`** when OS returns `<= 0`, `L2809-2818`).

#### 2. `AccessibleCaretEventHub` & `AccessibleCaretManager` (Firefox Touch Handles)

Firefox renders its touch selection teardrops as **native anonymous DOM elements** controlled by a 6-state C++ FSM in [`layout/base/AccessibleCaretEventHub.cpp`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/layout/base/AccessibleCaretEventHub.cpp):

- **Pre-DOM interception in `PresShell`**: In [`layout/base/PresShell.cpp:7771-7775, 8385-8475`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/layout/base/PresShell.cpp#L8385-L8475), `MaybeHandleEventWithAccessibleCaret` executes **before** DOM event dispatch (skipping only if `*aEventStatus == nsEventStatus_eConsumeNoDefault`). Whenever `AccessibleCaretEventHub::HandleEvent` returns `nsEventStatus_eConsumeNoDefault`, `PresShell` sets `aGUIEvent->mFlags.mMultipleActionsPrevented = true` (`L8445, L8475`) to cancel APZ panning and returns immediately — **no DOM `touchstart`/`pointerdown` reaches the page**.
- **The 6-state FSM** (`AccessibleCaretEventHub.cpp:45-295`):
  1. **`NoActionState`** (`L45-101`): On press, calls `mManager->PressCaret(aPoint, aEventClass)` ([`AccessibleCaretManager.cpp:554-578`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/layout/base/AccessibleCaretManager.cpp#L554-L578)), hit-testing `mCarets.GetFirst()` and `mCarets.GetSecond()` (`TouchArea::CaretImage`). Hit → transitions to `PressCaretState` and returns **`nsEventStatus_eConsumeNoDefault`**; miss → transitions to `PressNoCaretState` and returns `nsEventStatus_eIgnore`.
  2. **`PressCaretState`** (`L108-139`): Unconditionally returns `nsEventStatus_eConsumeNoDefault` on move, release, and long-tap. Once move distance exceeds **`kMoveStartToleranceInPixel = 5`** CSS px ([`AccessibleCaretEventHub.h:157`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/layout/base/AccessibleCaretEventHub.h#L157)), transitions to `DragCaretState`.
  3. **`DragCaretState`** (`L146-168`): Calls `mManager->DragCaret(aPoint)` (`AccessibleCaretManager.cpp:580-599`), drives edge autoscroll, emits `CaretChangedReason::Dragcaret` for the Android magnifier, and consumes all move/release events.
  4. **`PressNoCaretState`** (`L173-234`): Returns `eIgnore` so web apps receive touch events normally; if movement stays within `5 px` until `eMouseLongTap` fires, transitions to `LongTapState`.
  5. **`LongTapState`** (`L268-295`): Calls `mManager->SelectWordOrShortcut(aPoint)` (`AccessibleCaretManager.cpp:631-680`), which preserves pre-existing selections if the long-press lands inside `GetSelection()->ContainsPoint(aPoint)` (`L635-641`) and deliberately returns `nsEventStatus_eIgnore` (`L281`) so context menus remain higher priority than word selection.
  6. **`ScrollState`** (`L239-263`): Temporarily hides carets during APZ scrolling and restores them on `OnScrollEnd`.

- **Verified `layout.accessiblecaret.*` Preferences** ([`modules/libpref/init/StaticPrefList.yaml:11070-11161`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/modules/libpref/init/StaticPrefList.yaml#L11070-L11161)):

| Preference | Default Value | Behavioral Effect |
| --- | --- | --- |
| `layout.accessiblecaret.enabled` | `false` | Forces handles on even without touch detection (desktop testing). |
| `layout.accessiblecaret.enabled_on_touch` | `true` | Automatically activates `AccessibleCaret` on touch-capable devices. |
| `layout.accessiblecaret.hide_carets_for_mouse_input` | `true` | Keeps teardrops hidden when input source is mouse (prevents touch handles on 2-in-1 mouse clicks). |
| `layout.accessiblecaret.script_change_update_mode` | `0` | `0` = always hide handles on JS selection changes; `1` = update visible handles; `2` = always show. |
| `layout.accessiblecaret.width` / `height` / `margin-left` | `34.0` / `36.0` / `-18.5` CSS px | Exact hit-box & visual footprint of each teardrop handle. |
| `layout.accessiblecaret.transition-duration` | `250.0` ms | Fade animation duration when showing/hiding carets. |
| `layout.accessiblecaret.magnifier.enabled` | `@IS_ANDROID@` (`true` Android, `false` desktop) | Controls `Dragcaret` chrome events driving Android's magnifying loupe. |
| `layout.accessiblecaret.caret_shown_when_long_tapping_on_empty_content` | `false` | Prevents caret teardrop from popping up on long-tap over empty editable areas. |

### 35.1.4 Cross-Engine Selection Architecture Summary

| Dimension | Blink / Chromium (`682167ae40`) | WebKit / Safari (`19c724ed81`) | Gecko / Firefox (`d5a9ac1714`) |
| --- | --- | --- | --- |
| **Desktop drag-select owner** | `SelectionController` (`mouse_down_may_start_select_`) | `EventHandler` (`m_mouseDownMayStartSelect`) | `nsFrameSelection` (`GetDragState()`, formerly `GetMouseDownState()`) |
| **Blocks desktop selection on press** | `mousedown.preventDefault()` (`event_handler.cc:1064`) | `mousedown.preventDefault()` (`EventHandler.cpp:2228, 2248`) | `mousedown.preventDefault()` (`nsIFrame.cpp:5062`) |
| **Desktop text-drag hysteresis & delay** | `3 px` / `150 ms` (macOS); `4 px` / `0 ms` (Win/Linux) | `TextDragHysteresis = 3 px`; `150 ms` (Cocoa) / `0 s` (other) | OS `DragThresholdX/Y` (fallback `5 px`); `0 ms` |
| **Touch handle architecture** | Browser-process `TouchSelectionController` + `TouchHandle` (`[1..36] * 0.5` radius) + `LongPressDragSelector` | UIProcess `WKTextInteractionWrapper` (`BETextInteraction` / `UITextSelectionDisplayInteraction`) + `44 pt` handle pad | In-process `PresShell` → `AccessibleCaretEventHub` (6-state FSM, `34×36 px` handle, `5 px` move tolerance) |
| **Does `selectstart.preventDefault()` block touch long-press?** | **Yes** (`SelectWordResult::kCanceled`, `selection_controller.cc:1470`) | **No on iOS** (`WebPageIOS.mm` calls `setSelectedRange`, bypassing `selectstart`; BCD `safari_ios: false`) | **Yes** on document nodes (`Selection.cpp:1209`); **No** in `<input>`/`<textarea>` (`pref: false`) |
| **Multi-range selections** | Single range only | Single range only | Multiple ranges (`Ctrl/Cmd+Drag`, `FocusMode::kMultiRangeSelection`) |

---

## 35.2 Selection Events & Caret Hit-Testing APIs (`selectstart`, `selectionchange`, `caretPositionFromPoint`)

### 35.2.1 Live December 2026 Cross-Engine Compatibility Matrix

All versions below are verified directly against [`mdn/browser-compat-data@e80a913af8`](https://github.com/mdn/browser-compat-data/tree/e80a913af8b5a3b1ad126ec5ea1bc325d6d2dd30) and the live engine C++ sources pinned above:

| API / Event / Property | Spec Status | Chrome / Edge | Firefox | Safari (macOS) | Safari (iOS) | Critical Engine Caveat |
| --- | --- | --- | --- | --- | --- | --- |
| `Node` `selectstart` event | W3C Selection API | `1` / `12` | `52` | `1.3` | **`false`** | **Never fires on iOS Safari touch selection** (`WebPageIOS.mm`); disabled in Firefox `<input>`/`<textarea>` (`StaticPrefList.yaml:5481`). |
| `Document` `selectionchange` | W3C Selection API | `11` / `12` | `52` | `5.1` | `5.1` | **Does NOT bubble**, non-cancelable, async task-coalesced (`1` per task). |
| `<input>`/`<textarea>` `selectionchange` | W3C Selection API | **`127`** | **`92`** | **`18`** | **`18`** | **Bubbles** (reaches `document`!), except Blink Shadow DOM text controls fire directly on `document` (`frame_selection.cc:467`). |
| `Document.caretPositionFromPoint(x, y)` | CSSOM View (Baseline 2026) | **`128`** | `20` | **`26.2`** | **`26.2`** | Sub-pixel `float`/`double` coords; returns `CaretPosition` (`offsetNode`, `offset`, `getClientRect()`). |
| `caretPositionFromPoint(..., { shadowRoots })` | CSSOM View (Baseline 2026) | **`128`** | **`150`** *(131–133 reverted)* | **`26.2`** | **`26.2`** | Required to pierce closed/open Shadow DOM without collapsing to host index. |
| `Document.caretRangeFromPoint(x, y)` | Legacy (non-standard) | `4` / `12` | **`150`** *(compat shim)* | `5` | `4` | Integer `int`/`long` coords; no `shadowRoots`; Safari returns bogus offsets over `[draggable="true"]`. |
| `Selection.getComposedRanges({ shadowRoots })` | W3C Selection API (Baseline 2026) | **`137`** | **`142`** | **`17`** | **`17`** | Always pass `{ shadowRoots: [...] }` object — Blink rejects Safari 17's legacy variadic `(root1, root2)` syntax (`selection.idl:62`). |
| `ShadowRoot.getSelection()` | Non-standard | `53` | **`false`** | **`false`** | **`false`** | Chromium-only legacy; migrate to `getSelection().getComposedRanges({ shadowRoots })`. |
| `user-select` (unprefixed) | CSS UI 4 | `54` / `79` | `69` | **`27.3`** | **`-webkit-` only** | Must emit `-webkit-user-select` + `user-select`; in WebKit they have **opposite inheritance** (`CSSProperties.json:16230`). |
| `user-select: contain` | CSS UI 4 | **Flag only** (`CSSUserSelectContain`) | **Unshipped** (`#[cfg(feature="servo")]`) | **Unimplemented** | **Unimplemented** | **0 / 3 mainstream browsers ship `contain` in Dec 2026.** |

### 35.2.2 `selectstart`: Exact Trigger Semantics & What `preventDefault()` Does (and Does NOT) Block

Per [`w3c/selection-api@b475d4ba72` (`index.html:1019-1036`)](https://github.com/w3c/selection-api/blob/b475d4ba72cbe08f5015040dcd9fb4cf9133dd00/index.html#L1019-L1036), `selectstart` is a **bubbling, cancelable** event fired at the `startContainer` node *only* when a **user-initiated** action transitions an **empty or collapsed** selection to a new range. If `defaultPrevented`, the UA must not change the selection. The UA must **never** fire `selectstart` when setting the selection empty.

In production across Blink, WebKit, and Gecko, `selectstart.preventDefault()` has sharp, non-obvious boundaries:

| Operation | Fires `selectstart`? | Blocked by `selectstart.preventDefault()`? | Primary Source Verification |
| --- | --- | --- | --- |
| Desktop mouse drag starting from empty/collapsed selection | Yes (all 3) | **Yes** | Blink `selection_controller.cc:688-691`, WebKit `EventHandler.cpp:1251-1254`, Gecko `Selection.cpp:1209-1223` |
| Desktop double-click word / triple-click paragraph | Yes (all 3) | **Yes** | Blink `selection_controller.cc:767, 875, 1209`, WebKit `EventHandler.cpp:567`, Gecko `nsFrameSelection.cpp:1485` |
| `Ctrl+A` / `Cmd+A` Select All | Yes (all 3) | **Yes** | Blink `frame_selection.cc:1150-1153`, WebKit `FrameSelection.cpp:2383-2388`, Gecko `Selection.cpp:1218` |
| Touch long-press word select (Android Chrome / Android Firefox) | Yes | **Yes** | Blink `selection_controller.cc:1470` (`SelectWordResult::kCanceled`), Gecko `AccessibleCaretManager.cpp:631` → `TakeFocus` |
| **Touch long-press word select (iOS Safari)** | **No** | **No** | `WebPageIOS.mm:1841` → `FrameSelection::setSelectedRange` (`FrameSelection.cpp:2397-2433`) never dispatches `selectstart` |
| **Dragging an existing touch selection handle or extending a non-collapsed range** | **No** | **No** | Selection is already non-collapsed; W3C Selection API `L1026-1027` excludes non-collapsed transitions |
| **Programmatic JS (`Selection.setBaseAndExtent`, `addRange`, `selectAllChildren`)** | **No** | **No** | Blink `dom_selection.cc:365-420`, WebKit `DOMSelection.cpp:215`, Gecko `Selection.cpp` (`!mUserInitiated`) |
| **Selection inside `<input>` / `<textarea>`** | Blink/WebKit: Yes; **Gecko: No** | Gecko: **No** | Gecko `StaticPrefList.yaml:5481-5484` (`dom.select_events.textcontrols.selectstart.enabled: false`) |

**Key Engineering Takeaway:** Never rely on `selectstart.preventDefault()` alone to prevent touch text selection on iOS Safari, and never install a permanent `document`-level `selectstart.preventDefault()` (which breaks `Ctrl/Cmd+A`, keyboard Shift+Arrow selection, and copyability across the entire page). Guard `selectstart` **only during an active committed drag gesture** (`§35.5`).

### 35.2.3 `selectionchange`: Async Task Coalescing, Text Controls & Shadow DOM

Per [`w3c/selection-api@b475d4ba72` (`index.html:1040-1097`)](https://github.com/w3c/selection-api/blob/b475d4ba72cbe08f5015040dcd9fb4cf9133dd00/index.html#L1040-L1097):
1. **Per-target async task coalescing**: Every target tracks a boolean flag (`has scheduled selectionchange event`). Mutating a selection 100 times synchronously in one JS turn queues **exactly one task** on the User Interaction task source; the flag clears right before dispatch.
   - **Blink**: [`document.cc:10595-10606`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/dom/document.cc#L10595-L10606) (`has_scheduled_selectionchange_event_on_document_`, `Event::Create` → **non-bubbling**) and [`text_control_element.cc:1457-1468`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/html/forms/text_control_element.cc#L1457-L1468) (`has_scheduled_selectionchange_event_`, `Event::CreateBubble` → **bubbling**).
   - **WebKit**: [`FrameSelection.cpp:490-502`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/editing/FrameSelection.cpp#L490-L502) (`CanBubble::No` on `Document`) and [`HTMLTextFormControlElement.cpp:643-653`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/html/HTMLTextFormControlElement.cpp#L643-L653) (`CanBubble::Yes` on `<input>`/`<textarea>`).
   - **Gecko**: [`dom/base/SelectionChangeEventDispatcher.cpp:73-190`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/base/SelectionChangeEventDispatcher.cpp#L73-L190) diffs `mOldRanges` and `mOldDirection` (suppressing no-op events), checks `target->HasScheduledSelectionChangeEvent()` (`L179`), and dispatches `CanBubble::eYes` on text controls (`dom.select_events.textcontrols.selectionchange.enabled: true`, `StaticPrefList.yaml:5476`) vs. `CanBubble::eNo` on `Document` (`L185`).
2. **Blink Shadow DOM text-control quirk**: In [`frame_selection.cc:465-471`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/editing/frame_selection.cc#L465-L471) and [`selection_editor.cc:237-243`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/editing/selection_editor.cc#L237-L243), Blink explicitly checks `if (text_control && !text_control->IsInShadowTree())` — meaning an `<input>` or `<textarea>` inside a Shadow DOM fires `selectionchange` on **`Document`**, *not* on the `<input>` element!
3. **Why async coalescing matters to gesture arbiters**: Because `selectionchange` is queued asynchronously, a synchronous `pointerdown` handler cannot observe a selection *about to be created* on that press; conversely, during a touch hold (`400–500 ms`), the OS long-press timer fires in a later task and delivers `selectionchange` *before* the user drags past slop, giving a `SelectionGestureArbiter` a clean signal to immediately yield to OS selection handles (`§35.5`).

### 35.2.4 `caretPositionFromPoint` vs. `caretRangeFromPoint` & `Selection.getComposedRanges()`

1. **`Document.caretPositionFromPoint(x, y, { shadowRoots })`** ([`cssom-view-1/Overview.bs:1076-1185`](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/cssom-view-1/Overview.bs#L1076-L1185)):
   - **Baseline across all 3 engines in December 2026**: Chrome 128+, Firefox 20+ (with `{ shadowRoots }` option re-shipped in **Firefox 150** via `dom.shadowdom.new_caretPositionFromPoint_behavior.enabled: true`, `StaticPrefList.yaml:6350`), and **Safari 26.2+**.
   - **Sub-pixel precision & Shadow DOM rescoping**: Takes floating-point viewport CSS coordinates (`float`/`double`) and walks outward from any Shadow DOM node whose root is not listed in `options.shadowRoots`, snapping to `(host.parentNode, hostIndex)` (Blink `document.cc:2147-2193`, WebKit `Document.cpp:2275-2320`, Gecko `Document.cpp:15514-15613`).
   - **Text-control offset hazard** (verified in `ProseMirror/prosemirror-view` [`src/dom.ts:145-159`](https://github.com/ProseMirror/prosemirror-view/blob/ca4c78e9b56f1b164c0b3758b59d8748f11b7534/src/dom.ts#L145-L159) and [`src/domcoords.ts:296-299`](https://github.com/ProseMirror/prosemirror-view/blob/ca4c78e9b56f1b164c0b3758b59d8748f11b7534/src/domcoords.ts#L296-L299)): Per CSSOM View step 4 (`L1159-1171`), when `(x, y)` hits an `<input>` or `<textarea>`, `offsetNode` is the `<input>`/`<textarea>` element itself while `offset` is the **UTF-16 character index into `.value`** (which can be e.g. `42`, far exceeding `input.childNodes.length === 0`). Passing `(pos.offsetNode, pos.offset)` directly to `Range.setStart()` throws `IndexSizeError`! Always check `isTextControl` before constructing a DOM `Range`.
   - **Firefox exception hazard**: As documented in `ProseMirror` (`src/dom.ts:147`), Gecko can occasionally throw from `caretPositionFromPoint` on detached or transiently unlaid-out trees; always wrap calls in `try/catch`.

2. **Legacy `Document.caretRangeFromPoint(x, y)`**:
   - Historically Blink/WebKit-only, **Firefox 150** shipped `Document::CaretRangeFromPoint(int32_t aX, int32_t aY)` ([`dom/base/Document.cpp:15615-15623`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/base/Document.cpp#L15615-L15623), `dom.caretRangeFromPoint.enabled: true` at `StaticPrefList.yaml:2760`) strictly as a web-compatibility wrapper over `CaretPositionFromPoint`.
   - Always prefer `caretPositionFromPoint` first and keep `caretRangeFromPoint` only as a fallback for pre-26.2 Safari / pre-128 Chromium: `caretRangeFromPoint` truncates coordinates to `int`, cannot pierce Shadow DOM, allocates a live `Range`, and suffers from WebKit's **`[draggable="true"]` nonsense-offset bug** (worked around in `ProseMirror` [`src/domcoords.ts:289-293`](https://github.com/ProseMirror/prosemirror-view/blob/ca4c78e9b56f1b164c0b3758b59d8748f11b7534/src/domcoords.ts#L289-L293)).

3. **`Selection.getComposedRanges({ shadowRoots })`** ([`w3c/selection-api` `index.html:213, 405`](https://github.com/w3c/selection-api/blob/b475d4ba72cbe08f5015040dcd9fb4cf9133dd00/index.html#L213)):
   - Now **Baseline across all 3 engines** in December 2026: **Chrome 137+** (`dom_selection.cc:608-675`), **Firefox 142+** (`Selection.cpp:2641-2680`), and **Safari 17+** (`DOMSelection.cpp:354-406`).
   - Returns an array of lightweight `StaticRange` snapshots (which do not incur live-range mutation overhead) rescoped to any ShadowRoot passed in `{ shadowRoots }`.
   - **Signature interop rule**: WebKit (`DOMSelection.cpp:354`) and Gecko (`Selection.cpp:2642`) still accept Safari 17's early variadic `getComposedRanges(root1, root2)` overload alongside the standardized `GetComposedRangesOptions` dictionary, whereas Blink's WebIDL ([`selection.idl:62`](https://github.com/chromium/chromium/blob/682167ae40945e4849990c07213b2f1f7a2ce7a9/third_party/blink/renderer/core/editing/selection.idl#L62)) **only** accepts `getComposedRanges({ shadowRoots: [...] })`. Always use the dictionary form.
   - Conversely, `ShadowRoot.getSelection()` remains **Chromium-only** (Chrome 53+, Firefox `false`, Safari `false`) and should be retired in favor of `document.getSelection().getComposedRanges({ shadowRoots })`.

---

## 35.3 Touch Selection Handles, Loupe Grippers & Gesture Hijacking

### 35.3.1 How OS/Browser Touch Handles Intercept `pointerdown` and Trigger `pointercancel`

When a mobile user has an active text selection (`!sel.isCollapsed`), two visible teardrops (Android Chrome / Firefox) or lollipops (iOS Safari) float directly over the web page. Gesture libraries frequently break here because **the hit area of those handles extends far outside the text bounding box and intercepts touches at a higher privilege level than DOM listeners**:

| Engine / OS | Interception Layer | Effective Hit Zone Beyond Text Bounds | What DOM Listeners Observe When User Grabs Handle | What DOM Listeners Observe When Long-Press Starts Handles |
| --- | --- | --- | --- | --- |
| **Android Chrome / Blink** | BrowserMain `TouchSelectionController::WillHandleTouchEvent` (`touch_selection_controller.cc:185-198, 403-434`) | `TouchHandle` drawable bounds + `clamp(touchMajor, 1, 36) * 0.5` radius strictly at/below `drawable_bounds.y()` (`touch_handle.cc:27-33, 190-191`) | **Zero events** (`consume_touch_sequence_ = true` swallows entire touch stream before renderer). | `RenderWidgetHostViewAndroid::OnSelectionEvent` calls `ResetGestureDetection()` (`L2386`) → **`pointercancel` / `touchcancel`**; `LongPressDragSelector` consumes drag. |
| **iOS Safari / WebKit** | UIProcess `WKTextInteractionWrapper` (`BETextInteraction` / `UITextSelectionDisplayInteraction`) + `_isTouchNearSelectionHandle:` (`WKContentViewInteraction.mm:1713-1731, 2797-2830`) | UIKit handle views + **`44 pt` (`handleHitTestPadding = 44`)** inflated rect around `caretRectAtStart` and `caretRectAtEnd` | Direct handle grab: UIKit intercepts before web touch recognizer (**zero DOM events** or immediate **`pointercancel`**). Near-handle touch (`<= 44 pt`): `touchmove` forced **unpreventable** (`setCanPreventNativeGestures(false)`). | UIKit loupe gesture cancels web touch recognizer (`touchcancel`/`pointercancel`); **`selectstart` never fires**; `selectionchange` fires asynchronously. |
| **Android Firefox / Gecko** | `PresShell::MaybeHandleEventWithAccessibleCaret` (`PresShell.cpp:7771, 8385-8475`) → `AccessibleCaretEventHub` (`PressCaretState` / `DragCaretState`) | Anonymous caret element (`34 × 36 px`, `margin-left: -18.5 px`, `StaticPrefList.yaml:11129-11142`) | **Zero DOM events** (`PresShell` receives `nsEventStatus_eConsumeNoDefault` before DOM dispatch and sets `mMultipleActionsPrevented = true`). | `LongTapState` returns `eIgnore` (`AccessibleCaretEventHub.cpp:281`), selects word (`selectstart` + `selectionchange`), shows handles. |

**Practical Consequence:** A card-swipe or pan recognizer must **never** assume it can steal a touch landing within `44 CSS px` of an active selection on touch screens. Even if the DOM happens to receive `pointerdown` near a handle edge, the browser will either immediately `pointercancel` the stream or override `touchmove.preventDefault()`. Yielding proactively whenever `!sel.isCollapsed` and the touch falls within `44 px` of the selection's `getClientRects()` avoids half-committed drag transforms that snap violently back when OS handle tracking wins.

### 35.3.2 Why Active Non-Collapsed Selections Hijack Desktop Drags (HTML5 Text DnD)

On desktop browsers, an active non-collapsed selection silently switches the browser's `mousedown` → `mousemove` default action from **drag-selection** to **HTML5 Drag-and-Drop of the selected text**:

1. **Both Blink and WebKit explicitly skip collapsing the selection on `mousedown` inside a range** (`selection_controller.cc:500-504`: `mouse_down_was_single_click_in_selection_ = true`; `EventHandler.cpp:806-808`: `m_mouseDownWasSingleClickInSelection = true`).
2. **Once mouse motion exceeds text-drag hysteresis** (`3 px` WebKit `TextDragHysteresis`, `3 px` Blink macOS, `4 px` Blink Win/Linux, `5 px` fallback Gecko) **and satisfies `TextDragDelay`** (`150 ms` on macOS in Blink `mouse_event_manager.cc:125` and WebKit `EventHandler.cpp:205`; **`0 ms`** on Windows/Linux!):
   - The browser calls `TryStartDrag` (`mouse_event_manager.cc:1023`), fires `dragstart` with `text/plain` / `text/html` payload, invalidates the click (`L1031`), and **synthesizes `pointercancel`** (`WebPointerEvent::CreatePointerCausesUaActionEvent`, `mouse_event_manager.cc:1041-1055`), instantly terminating any custom `PointerEvent` drag!
3. **How production editors disambiguate this**:
   - **CodeMirror 6** (`codemirror/view@fbff59ba00` [`src/input.ts:293-351, 618-628`](https://github.com/codemirror/view/blob/fbff59ba004d80d8c914f64c42586387b08706ac/src/input.ts#L293-L351)) models `MouseSelection.dragging` as a **three-state tribool (`null | boolean`)**:
     - `false`: click landed *outside* the primary selection → immediately start new selection.
     - `null`: single click (`detail === 1`) landed *inside* the primary selection → wait up to `10 px` Chebyshev distance (`dist(startEvent, event) < 10`, `L327`) without suppressing native drag!
     - `true`: `dragstart` fired (`L628`) → browser owns text DnD.
     - If `mouseup` arrives while still `null` (`L348`), collapse selection to the click point.
   - **ProseMirror** (`ProseMirror/prosemirror-view@ca4c78e9b5` [`src/input.ts:336-370`](https://github.com/ProseMirror/prosemirror-view/blob/ca4c78e9b56f1b164c0b3758b59d8748f11b7534/src/input.ts#L336-L370)) avoids permanently setting `[draggable="true"]` on selectable block nodes (which triggers Safari's `caretRangeFromPoint` bug and breaks text selection) by dynamically adding `target.draggable = true` **only inside `mousedown`** when dragging an already-selected node, and stripping the attribute immediately in `done()` on `mouseup`!

### 35.3.3 `user-select`: `none` vs. `text` vs. `all` vs. `contain` & The Blanket-`none` Trap

Per [`w3c/csswg-drafts@11f4e10fa4` (`css-ui-4/Overview.bs:2210-2375`)](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/css-ui-4/Overview.bs#L2210-L2375):

| Value | Normative CSS UI 4 Semantics | Dec 2026 Engine Reality (Verified Source + BCD) |
| --- | --- | --- |
| `auto` | Non-inherited; used value is `none` on `::before`/`::after`, `contain` on editable hosts, else inherits `all` or `none` from parent, else `text`. | Blink (`css_properties.json5:8277`) and WebKit `-webkit-user-select` (`CSSProperties.json:16224`) still model `user-select` as **inherited**, whereas Safari 27.3+ unprefixed `user-select` is **non-inherited** (`L16237`). |
| `text` | Imposes no selection constraint; re-enables selection inside a `user-select: none` ancestor. | Shipped in all 3 engines, **but** dragging across a `none` boundary diverges (see below). |
| `none` | Must not start or end selection inside element; clicking inside must not clear an existing selection. | Shipped in all 3 (`-webkit-user-select: none` still required for iOS Safari / pre-27.3 Safari). **Cross-engine bug noted in CSS UI 4 `L2329-2346`**: starting a drag inside `none` and exiting *still creates a selection from the boundary* in Chrome/Safari (Firefox suppresses it); dragging forward into `none` behaves like `all` in Chrome/Safari! |
| `all` | Atomically selects entire subtree on click/drag. | Chrome 53+, Firefox 1+, Safari 16+ (BCD notes `webview_ios: false`). Breaks partial copy of card text. |
| `contain` | Confines any selection started inside the element to stay within its subtree (ideal for Kanban cards or table cells). | **Unshipped across ALL 3 engines in Dec 2026**: Blink behind `CSSUserSelectContain` flag (`css_properties.json5:8282`), WebKit `"status": "unimplemented"` (`CSSProperties.json:16245`), Gecko `#[cfg(feature = "servo")]` only (`ui.rs:159`). |

**Why Permanent Blanket `user-select: none` on Draggable Containers Is an Anti-Pattern:**
1. **Accessibility & copyability breakage**: Putting `user-select: none` on a Kanban card, chat bubble, or data-table row prevents users from copying error messages, order IDs, addresses, or quotes — forcing screenshots or DevTools inspection and frustrating screen-magnifier/cognitive-accessibility workflows.
2. **The "sticky unselectable" trap**: If a developer sets `-webkit-user-select: none` on a parent draggable wrapper (inherited in WebKit & Blink) and forgets to override `user-select: text; -webkit-user-select: text;` on every nested content subtree — or mixes `-webkit-user-select` with unprefixed `user-select` in Safari 27.3+ where unprefixed `user-select` takes precedence whenever explicitly set (`CSSProperties.json:16230`) — descendants become silently unselectable.
3. **Zero protection against Chrome/Safari boundary leaks**: As CSS UI 4 `L2339-2344` explicitly warns, dragging from a `user-select: none` card margin *outward* into a selectable sibling still initiates selection in Chromium and Safari unless root `user-select: none` + `selectstart.preventDefault()` are applied dynamically once the drag actually commits!

---

## 35.4 Hybrid Selectable + Draggable Component Architecture

The hardest recurring gesture arbitration challenge in modern web UIs is **making readable text effortlessly selectable and copyable inside a component that is simultaneously draggable or swipeable** — such as Kanban cards (Jira/Linear/Trello), block editors (Notion), chat messages (swipe-to-reply + long-press copy), sortable data-table rows, and infinite-canvas sticky notes.

Solving this cleanly across Blink, WebKit, and Gecko without sacrificing either interaction requires **four coordinated mechanisms**:

### 35.4.1 Strategy 1: Hit-Zone Separation — Drag Handles vs. Text-Glyph `Range.getClientRects()`

Never assume `event.target` tells you whether a user clicked text or card whitespace! In HTML:
```html
<article class="kanban-card">
  <button class="drag-grip" data-drag-handle aria-label="Reorder card">⋮⋮</button>
  <p class="card-title">Migrate caretPositionFromPoint shadowRoots</p>
</article>
```
A `<p>` block spans `100%` of the card width (plus padding), so clicking `120 px` to the right of a short title still delivers `event.target === p` — AND calling `document.caretPositionFromPoint(x, y)` **still snaps to the end of the `<p>`'s text node** even when `(x, y)` is `120 px` away in empty padding!

The primary-source solution (adapted from how `ProseMirror` `src/domcoords.ts:149, 454` and `CodeMirror` `src/dom.ts:34` measure text nodes) is a **two-step glyph verification**:
1. **Dedicated drag-handle chrome (`[data-drag-handle]`)**: Always drag-eligible immediately; style the handle itself with `user-select: none; -webkit-user-select: none; touch-action: none;` and call `mousedown.preventDefault()` *only* when `ev.target.closest('[data-drag-handle]')` matches.
2. **Exact rendered-glyph hit-test (`isPointDirectlyOnTextGlyph`)**:
   - Query `getCaretPoint(doc, x, y, shadowRoots)`.
   - If the candidate is a `Text` node, trim collapsible leading/trailing whitespace offsets (`start..end`), construct a `Range` over those exact non-whitespace characters, call **`range.getClientRects()`**, and check whether `(x, y)` falls within `±tolerancePx` (`2 px` mouse, `4 px` touch) of any non-empty line-box `DOMRect`.
   - If `(x, y)` hits a glyph box on **mouse/pen**, **yield immediately** so the user gets 100% native drag-selection, double-click word selection, triple-click paragraph selection, and `Shift + Click` extension.
   - If `(x, y)` misses all glyph boxes (card border, header padding, trailing empty line whitespace), **arm the drag candidate** — allowing users to drag the card from *any* whitespace area without needing a tiny grip icon!

### 35.4.2 Strategy 2: Modality-Aware Directional & Temporal Disambiguation

Touch users cannot hover or aim at `6 px` of card padding as easily as mouse users, and on chat messages or mobile list rows the text spans nearly the entire surface:

- **Horizontal swipe-to-reply vs. touch long-press selection**:
  - Set `touch-action: pan-y` on swipeable rows (allowing vertical page scrolling natively on the compositor while permitting horizontal JS pointer tracking — see **[Ch. 11 (§13)](../part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md)**).
  - On `pointerdown(pointerType: "touch")` over text glyphs, enter a **`pending`** state without calling `preventDefault()` and without locking `user-select`.
  - **Fast horizontal motion (`>= 10 px` slop AND `|dx| >= 1.5 × |dy|` before the OS `400–500 ms` long-press timer fires)**: Commit the swipe-to-reply gesture, lock root `user-select: none`, and call `setPointerCapture(pointerId)`.
  - **Vertical motion (`|dx| < 1.5 × |dy|`)**: Reset immediately and yield to native vertical scroll.
  - **Stationary hold (`400–500 ms`)**: Because `preventDefault()` was never called, the OS long-press timer fires, selects the word, displays native handles, and fires `selectionchange` (and/or `pointercancel`). On `selectionchange` while in `pending`, the arbiter resets immediately and yields cleanly to OS text selection!
- **Active selection respect (`!sel.isCollapsed`)**:
  - Whenever a non-collapsed selection already exists anywhere on the surface, check `isPointInOrNearActiveSelection(doc, x, y, isTouch ? 44 : 2, shadowRoots)`.
  - If the pointer lands on the existing selection (mouse) or within `44 CSS px` of it (touch, matching WebKit's `handleHitTestPadding = 44`), yield immediately so desktop HTML5 text dragging and mobile teardrop/lollipop handle dragging work uninterrupted.

### 35.4.3 Strategy 3: Deferred `user-select: none` Toggling & Micro-Selection Hygiene

Applying `user-select: none` permanently on readable content breaks copying; applying it on `pointerdown` breaks clicking/selecting text. The optimal lifecycle is **commit-gated root locking**:

1. **At `pointerdown` (`pending` phase)**: Leave `document.documentElement.style.userSelect` untouched. Record `hadNonCollapsedSelectionAtDown = Boolean(sel && !sel.isCollapsed)`.
2. **At slop threshold (`dragging` commit)**:
   - Save prior inline `userSelect` and `-webkit-user-select` values on `document.documentElement`.
   - Set **both** `documentElement.style.userSelect = 'none'` and `documentElement.style.setProperty('-webkit-user-select', 'none')` (covering Safari 27.3+ non-inherited and iOS Safari/pre-27.3 inherited properties simultaneously).
   - Enable the `document` `selectstart` guard (`if (this.phase === 'dragging') ev.preventDefault()`).
   - **Accidental micro-selection cleanup**: If `!hadNonCollapsedSelectionAtDown` and a micro-selection appeared during the `4 px` mouse slop window (`sel && !sel.isCollapsed`), call `sel.removeAllRanges()`. If the user *already* had a selection elsewhere (`hadNonCollapsedSelectionAtDown === true`, e.g., selected text in Card A and dragged Card B by its handle), leave Card A's selection intact!
3. **At termination (`pointerup`, `pointercancel`, `lostpointercapture`, `window.blur`, `destroy()`)**: Restore exact saved `userSelect` and `-webkit-user-select` values unconditionally so a lost focus event or modal dialog can never leave the entire document permanently unselectable.

### 35.4.4 Strategy 4: Multi-Click (`detail >= 2`) & `Shift + Click` Coexistence

- Never call `mousedown.preventDefault()` on a container that holds readable text: doing so disables Blink's `HandleDoubleClick` / `HandleTripleClick` (`selection_controller.cc:1261-1266`), WebKit's `handleMousePressEventDoubleClick` (`EventHandler.cpp:748`), Gecko's `nsIFrame::HandlePress` (`nsIFrame.cpp:5062`), and `Shift + Click` range extension.
- Gate `mousedown.preventDefault()` **exclusively** on dedicated non-text control chrome (`[data-drag-handle]`, toolbar buttons, stepper arrows) where rapid clicking would otherwise trigger accidental word selection on adjacent labels.
- On non-handle surfaces, explicitly check `ev.shiftKey` and `ev.detail >= 2` in `pointerdown` and yield immediately so double-clicking a word near a card's padding boundary or `Shift + Clicking` to extend an existing highlight never arms the drag arbiter.

---

## 35.5 Standalone TypeScript Reference: `SelectionGestureArbiter`

The zero-dependency strict TypeScript module below implements every rule in `§35.1`–`§35.4` using erasable TypeScript syntax (verified under `node --experimental-strip-types` on Node v22.23.5):

```ts
export interface CaretPoint {
  readonly node: Node;
  readonly offset: number;
  /** True when node is an <input> or <textarea> (offset is a character index into .value, not a childNodes index). */
  readonly isTextControl: boolean;
  readonly rect: DOMRect | null;
}

export type YieldReason =
  | 'editable-target'
  | 'existing-selection'
  | 'shift-extend'
  | 'multi-click'
  | 'text-glyph-mouse'
  | 'text-glyph-touch'
  | 'selection-activated-mid-touch'
  | 'vertical-scroll-axis';

export interface ArbiterCallbacks {
  readonly onDragStart?: (ev: PointerEvent, info: { dx: number; dy: number; fromHandle: boolean }) => void;
  readonly onDragMove?: (ev: PointerEvent, info: { dx: number; dy: number }) => void;
  readonly onDragEnd?: (ev: PointerEvent | null, info: { canceled: boolean; committed: boolean }) => void;
  readonly onYieldToSelection?: (reason: YieldReason, ev: PointerEvent) => void;
}

export interface SelectionGestureArbiterOptions {
  /** CSS selector for dedicated drag-handle chrome (always drag-eligible, blocks double-click text selection). */
  readonly handleSelector?: string;
  /** Shadow roots to pierce when calling caretPositionFromPoint() / Selection.getComposedRanges(). */
  readonly shadowRoots?: readonly ShadowRoot[];
  /** Mouse drag slop in CSS pixels before drag commits (default: 4). */
  readonly mouseSlopPx?: number;
  /** Touch drag slop in CSS pixels before drag commits (default: 10). */
  readonly touchSlopPx?: number;
  /** Allow horizontal touch swipes (e.g. swipe-to-reply) even when touch starts over readable text (default: true). */
  readonly allowTouchHorizontalSwipeOnText?: boolean;
  /** Required |dx| / |dy| ratio for touch horizontal swipe disambiguation over text (default: 1.5). */
  readonly touchHorizontalAxisRatio?: number;
  /** Yield to native HTML5 text drag / OS selection handles when pointer lands on or near an active non-collapsed selection (default: true). */
  readonly yieldToExistingSelection?: boolean;
  /** Hit-test inflation around active selection bounds for touch handles in CSS px (default: 44, matching WebKit handleHitTestPadding). */
  readonly touchSelectionHandlePaddingPx?: number;
  /** Extra padding around text glyph rects when testing pointer-on-text hits (default: 2 for mouse, 4 for touch). */
  readonly glyphTolerancePx?: { readonly mouse: number; readonly touch: number };
  /** Clear accidental micro-selections created between pointerdown and drag commit when drag commits (default: true). */
  readonly clearAccidentalSelectionOnDragCommit?: boolean;
  readonly callbacks?: ArbiterCallbacks;
}

interface CaretPositionLike {
  readonly offsetNode: Node | null;
  readonly offset: number;
  getClientRect?: () => DOMRect | null;
}

interface DocumentWithCaretAPIs extends Document {
  caretPositionFromPoint?: (
    x: number,
    y: number,
    options?: { shadowRoots?: readonly ShadowRoot[] },
  ) => CaretPositionLike | null;
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
}

interface SelectionWithComposedRanges extends Selection {
  getComposedRanges?: (
    options?: { shadowRoots?: readonly ShadowRoot[] },
  ) => StaticRange[];
}

const ELEMENT_NODE_TYPE = 1;
const TEXT_NODE_TYPE = 3;
const DOCUMENT_NODE_TYPE = 9;

function isTextControlElement(node: Node | null): node is HTMLInputElement | HTMLTextAreaElement {
  if (!node || node.nodeType !== ELEMENT_NODE_TYPE) return false;
  const tag = (node as Element).tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA';
}

export function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  let el: Element | null = null;
  if ('nodeType' in target) {
    const n = target as Node;
    el = n.nodeType === ELEMENT_NODE_TYPE ? (n as Element) : n.parentElement;
  }
  while (el) {
    const tag = el.tagName?.toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    const htmlEl = el as HTMLElement;
    if (htmlEl.isContentEditable) return true;
    const attr = el.getAttribute?.('contenteditable');
    if (attr !== null && attr !== undefined && attr.toLowerCase() !== 'false') return true;
    el = el.parentElement;
  }
  return false;
}

function clampDOMOffset(node: Node, rawOffset: number): number {
  const max =
    node.nodeType === TEXT_NODE_TYPE
      ? (node as Text).data.length
      : node.childNodes.length;
  return Math.max(0, Math.min(max, rawOffset));
}

/**
 * Cross-browser caret hit-testing abstracting standard CSSOM View
 * Document.caretPositionFromPoint(x, y, { shadowRoots }) (Chrome 128+, Firefox 20+/150+, Safari 26.2+)
 * with legacy Document.caretRangeFromPoint(x, y) fallback.
 */
export function getCaretPoint(
  doc: Document,
  x: number,
  y: number,
  shadowRoots?: readonly ShadowRoot[],
): CaretPoint | null {
  const extDoc = doc as DocumentWithCaretAPIs;

  if (typeof extDoc.caretPositionFromPoint === 'function') {
    try {
      const pos =
        shadowRoots && shadowRoots.length > 0
          ? extDoc.caretPositionFromPoint(x, y, { shadowRoots })
          : extDoc.caretPositionFromPoint(x, y);
      if (pos && pos.offsetNode) {
        const isCtrl = isTextControlElement(pos.offsetNode);
        const offset = isCtrl
          ? Math.max(0, pos.offset)
          : clampDOMOffset(pos.offsetNode, pos.offset);
        let rect: DOMRect | null = null;
        try {
          rect = typeof pos.getClientRect === 'function' ? pos.getClientRect() : null;
        } catch {
          rect = null;
        }
        return { node: pos.offsetNode, offset, isTextControl: isCtrl, rect };
      }
    } catch {
      // Gecko can throw in detached/unlaid-out edge cases; fall through to caretRangeFromPoint.
    }
  }

  if (typeof extDoc.caretRangeFromPoint === 'function') {
    try {
      const range = extDoc.caretRangeFromPoint(x, y);
      if (range && range.startContainer) {
        const isCtrl = isTextControlElement(range.startContainer);
        const offset = isCtrl
          ? Math.max(0, range.startOffset)
          : clampDOMOffset(range.startContainer, range.startOffset);
        const rects = range.getClientRects?.();
        const rect = rects && rects.length > 0 ? rects[0] : null;
        return { node: range.startContainer, offset, isTextControl: isCtrl, rect };
      }
    } catch {
      return null;
    }
  }

  return null;
}

function rectContainsPoint(rect: DOMRect, x: number, y: number, pad: number): boolean {
  if (rect.width <= 0 && rect.height <= 0) return false;
  return (
    x >= rect.left - pad &&
    x <= rect.right + pad &&
    y >= rect.top - pad &&
    y <= rect.bottom + pad
  );
}

function textNodeGlyphsHitPoint(
  doc: Document,
  textNode: Text,
  x: number,
  y: number,
  tolerancePx: number,
): boolean {
  const raw = textNode.data;
  if (!raw) return false;

  // Trim collapsible formatting whitespace so HTML indentation never registers as text glyphs.
  let start = 0;
  let end = raw.length;
  while (start < end && /\s/.test(raw[start])) start++;
  while (end > start && /\s/.test(raw[end - 1])) end--;
  if (start >= end) return false;

  const range = doc.createRange();
  range.setStart(textNode, start);
  range.setEnd(textNode, end);
  const rects = range.getClientRects();
  for (let i = 0; i < rects.length; i++) {
    if (rectContainsPoint(rects[i], x, y, tolerancePx)) {
      return true;
    }
  }
  return false;
}

/**
 * Returns true iff (x, y) falls directly on rendered text glyph line-boxes rather than
 * container padding, margins, or empty block whitespace.
 */
export function isPointDirectlyOnTextGlyph(
  x: number,
  y: number,
  target: Node | null,
  tolerancePx = 2,
  shadowRoots?: readonly ShadowRoot[],
): boolean {
  if (!target) return false;
  const doc =
    target.ownerDocument ??
    (target.nodeType === DOCUMENT_NODE_TYPE ? (target as Document) : null);
  if (!doc) return false;

  // Fast path: query engine caret hit-tester, then verify against actual glyph rects because
  // caretPositionFromPoint snaps to the nearest text node even across 40px of card padding.
  const caret = getCaretPoint(doc, x, y, shadowRoots);
  if (caret && caret.node.nodeType === TEXT_NODE_TYPE) {
    if (textNodeGlyphsHitPoint(doc, caret.node as Text, x, y, tolerancePx)) {
      return true;
    }
  }

  // Fallback scan of target's own text descendants (covers Safari's draggable caretRangeFromPoint quirk).
  if (target.nodeType === TEXT_NODE_TYPE) {
    return textNodeGlyphsHitPoint(doc, target as Text, x, y, tolerancePx);
  }

  if (target.nodeType === ELEMENT_NODE_TYPE) {
    const stack: Node[] = Array.from(target.childNodes);
    while (stack.length > 0) {
      const n = stack.pop()!;
      if (n.nodeType === TEXT_NODE_TYPE) {
        if (textNodeGlyphsHitPoint(doc, n as Text, x, y, tolerancePx)) {
          return true;
        }
      } else if (n.nodeType === ELEMENT_NODE_TYPE) {
        for (let i = 0; i < n.childNodes.length; i++) {
          stack.push(n.childNodes[i]);
        }
      }
    }
  }

  return false;
}

/**
 * Checks whether (x, y) lies inside or within `paddingPx` of the active non-collapsed selection
 * (including Shadow DOM selections via Selection.getComposedRanges when available).
 */
export function isPointInOrNearActiveSelection(
  doc: Document,
  x: number,
  y: number,
  paddingPx: number,
  shadowRoots?: readonly ShadowRoot[],
): boolean {
  const sel = doc.getSelection?.() as SelectionWithComposedRanges | null;
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return false;

  // Prefer getComposedRanges() (Chrome 137+, Firefox 142+, Safari 17+) when shadowRoots are provided.
  if (shadowRoots && shadowRoots.length > 0 && typeof sel.getComposedRanges === 'function') {
    try {
      const staticRanges = sel.getComposedRanges({ shadowRoots });
      for (const sr of staticRanges) {
        if (sr.collapsed) continue;
        const live = doc.createRange();
        live.setStart(sr.startContainer, sr.startOffset);
        live.setEnd(sr.endContainer, sr.endOffset);
        const rects = live.getClientRects();
        for (let i = 0; i < rects.length; i++) {
          if (rectContainsPoint(rects[i], x, y, paddingPx)) return true;
        }
      }
      return false;
    } catch {
      // Fall through to standard getRangeAt().
    }
  }

  for (let r = 0; r < sel.rangeCount; r++) {
    const range = sel.getRangeAt(r);
    if (range.collapsed) continue;
    const rects = range.getClientRects();
    for (let i = 0; i < rects.length; i++) {
      if (rectContainsPoint(rects[i], x, y, paddingPx)) return true;
    }
  }
  return false;
}

type ArbiterPhase = 'idle' | 'pending' | 'dragging';

export class SelectionGestureArbiter {
  private readonly host: HTMLElement;
  private readonly doc: Document;
  private readonly win: Window;
  private readonly handleSelector: string | null;
  private readonly shadowRoots: readonly ShadowRoot[];
  private readonly mouseSlopPx: number;
  private readonly touchSlopPx: number;
  private readonly allowTouchHorizontalSwipeOnText: boolean;
  private readonly touchHorizontalAxisRatio: number;
  private readonly yieldToExistingSelection: boolean;
  private readonly touchSelectionHandlePaddingPx: number;
  private readonly glyphTolerancePx: { readonly mouse: number; readonly touch: number };
  private readonly clearAccidentalSelectionOnDragCommit: boolean;
  private readonly callbacks: ArbiterCallbacks;

  private phase: ArbiterPhase = 'idle';
  private activePointerId: number | null = null;
  private activePointerType = '';
  private downEvent: PointerEvent | null = null;
  private startX = 0;
  private startY = 0;
  private startedOnHandle = false;
  private startedOnTextGlyph = false;
  private hadNonCollapsedSelectionAtDown = false;

  // Saved root inline user-select state for exact restoration.
  private userSelectLocked = false;
  private prevUserSelect = '';
  private prevWebkitUserSelect = '';

  constructor(host: HTMLElement, options: SelectionGestureArbiterOptions = {}) {
    this.host = host;
    this.doc = host.ownerDocument;
    this.win = this.doc.defaultView ?? (globalThis as unknown as Window);
    this.handleSelector = options.handleSelector ?? null;
    this.shadowRoots = options.shadowRoots ?? [];
    this.mouseSlopPx = options.mouseSlopPx ?? 4;
    this.touchSlopPx = options.touchSlopPx ?? 10;
    this.allowTouchHorizontalSwipeOnText = options.allowTouchHorizontalSwipeOnText ?? true;
    this.touchHorizontalAxisRatio = options.touchHorizontalAxisRatio ?? 1.5;
    this.yieldToExistingSelection = options.yieldToExistingSelection ?? true;
    this.touchSelectionHandlePaddingPx = options.touchSelectionHandlePaddingPx ?? 44;
    this.glyphTolerancePx = options.glyphTolerancePx ?? { mouse: 2, touch: 4 };
    this.clearAccidentalSelectionOnDragCommit = options.clearAccidentalSelectionOnDragCommit ?? true;
    this.callbacks = options.callbacks ?? {};

    this.host.addEventListener('pointerdown', this.onPointerDown);
    this.host.addEventListener('pointermove', this.onPointerMove);
    this.host.addEventListener('pointerup', this.onPointerUp);
    this.host.addEventListener('pointercancel', this.onPointerCancel);
    this.host.addEventListener('lostpointercapture', this.onLostPointerCapture);
    this.host.addEventListener('mousedown', this.onMouseDown);
    this.host.addEventListener('dragstart', this.onDragStart);
    this.doc.addEventListener('selectstart', this.onSelectStart);
    this.doc.addEventListener('selectionchange', this.onSelectionChange);
    this.win.addEventListener('blur', this.onWindowBlur);
  }

  public get isDragging(): boolean {
    return this.phase === 'dragging';
  }

  public destroy(): void {
    this.reset();
    this.host.removeEventListener('pointerdown', this.onPointerDown);
    this.host.removeEventListener('pointermove', this.onPointerMove);
    this.host.removeEventListener('pointerup', this.onPointerUp);
    this.host.removeEventListener('pointercancel', this.onPointerCancel);
    this.host.removeEventListener('lostpointercapture', this.onLostPointerCapture);
    this.host.removeEventListener('mousedown', this.onMouseDown);
    this.host.removeEventListener('dragstart', this.onDragStart);
    this.doc.removeEventListener('selectstart', this.onSelectStart);
    this.doc.removeEventListener('selectionchange', this.onSelectionChange);
    this.win.removeEventListener('blur', this.onWindowBlur);
  }

  private matchesHandle(target: EventTarget | null): boolean {
    if (!this.handleSelector || !target || typeof target !== 'object') return false;
    const node = target as Node;
    const el = node.nodeType === ELEMENT_NODE_TYPE ? (node as Element) : node.parentElement;
    return Boolean(el && typeof el.closest === 'function' && el.closest(this.handleSelector));
  }

  private lockRootUserSelect(): void {
    if (this.userSelectLocked) return;
    const style = this.doc.documentElement?.style;
    if (!style) return;
    this.prevUserSelect = style.userSelect ?? '';
    this.prevWebkitUserSelect = style.getPropertyValue?.('-webkit-user-select') ?? '';
    style.userSelect = 'none';
    style.setProperty?.('-webkit-user-select', 'none');
    this.userSelectLocked = true;
  }

  private unlockRootUserSelect(): void {
    if (!this.userSelectLocked) return;
    const style = this.doc.documentElement?.style;
    if (style) {
      style.userSelect = this.prevUserSelect;
      if (this.prevWebkitUserSelect) {
        style.setProperty?.('-webkit-user-select', this.prevWebkitUserSelect);
      } else {
        style.removeProperty?.('-webkit-user-select');
      }
    }
    this.userSelectLocked = false;
  }

  private readonly onMouseDown = (ev: MouseEvent): void => {
    // Gate mousedown.preventDefault() STRICTLY on dedicated handle chrome so readable
    // card text preserves native double-click word, triple-click paragraph, and Shift+Click selection.
    if (ev.button !== 0) return;
    if (this.matchesHandle(ev.target)) {
      ev.preventDefault();
    }
  };

  private readonly onPointerDown = (ev: PointerEvent): void => {
    if (!ev.isPrimary) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    if (this.phase !== 'idle') return;

    const targetNode =
      ev.target && typeof ev.target === 'object' && 'nodeType' in ev.target
        ? (ev.target as Node)
        : null;

    if (isEditableElement(ev.target)) {
      this.callbacks.onYieldToSelection?.('editable-target', ev);
      return;
    }

    const onHandle = this.matchesHandle(ev.target);
    const isTouch = ev.pointerType === 'touch';

    // Preserve desktop Shift+Click range extension and multi-click word/paragraph selection on non-handle areas.
    if (!onHandle && !isTouch) {
      if (ev.shiftKey) {
        this.callbacks.onYieldToSelection?.('shift-extend', ev);
        return;
      }
      if (ev.detail >= 2) {
        this.callbacks.onYieldToSelection?.('multi-click', ev);
        return;
      }
    }

    const sel = this.doc.getSelection?.();
    const hasActiveRange = Boolean(sel && !sel.isCollapsed && sel.rangeCount > 0);

    // If a non-collapsed selection already exists and the pointer lands inside/near it,
    // yield to desktop HTML5 text-drag or mobile OS teardrop/lollipop selection handles.
    if (!onHandle && this.yieldToExistingSelection && hasActiveRange) {
      const pad = isTouch ? this.touchSelectionHandlePaddingPx : 2;
      if (isPointInOrNearActiveSelection(this.doc, ev.clientX, ev.clientY, pad, this.shadowRoots)) {
        this.callbacks.onYieldToSelection?.('existing-selection', ev);
        return;
      }
    }

    const tol = isTouch ? this.glyphTolerancePx.touch : this.glyphTolerancePx.mouse;
    const onTextGlyph =
      !onHandle &&
      isPointDirectlyOnTextGlyph(ev.clientX, ev.clientY, targetNode, tol, this.shadowRoots);

    // On mouse/pen, pressing directly on text glyphs always yields to native drag-selection.
    if (onTextGlyph && !isTouch) {
      this.callbacks.onYieldToSelection?.('text-glyph-mouse', ev);
      return;
    }

    // On touch over text glyphs, only arm pending state if horizontal swipe disambiguation is opted in.
    if (onTextGlyph && isTouch && !this.allowTouchHorizontalSwipeOnText) {
      this.callbacks.onYieldToSelection?.('text-glyph-touch', ev);
      return;
    }

    this.phase = 'pending';
    this.activePointerId = ev.pointerId;
    this.activePointerType = ev.pointerType;
    this.downEvent = ev;
    this.startX = ev.clientX;
    this.startY = ev.clientY;
    this.startedOnHandle = onHandle;
    this.startedOnTextGlyph = onTextGlyph;
    this.hadNonCollapsedSelectionAtDown = hasActiveRange;
  };

  private readonly onPointerMove = (ev: PointerEvent): void => {
    if (this.activePointerId === null || ev.pointerId !== this.activePointerId) return;

    const dx = ev.clientX - this.startX;
    const dy = ev.clientY - this.startY;

    if (this.phase === 'pending') {
      const slop = this.activePointerType === 'touch' ? this.touchSlopPx : this.mouseSlopPx;
      if (dx * dx + dy * dy < slop * slop) return;

      // For touch initiated over text glyphs, require dominant horizontal swipe; otherwise yield
      // to native vertical scroll or touch long-press selection.
      if (this.activePointerType === 'touch' && this.startedOnTextGlyph) {
        if (Math.abs(dx) < Math.abs(dy) * this.touchHorizontalAxisRatio) {
          this.reset();
          this.callbacks.onYieldToSelection?.('vertical-scroll-axis', ev);
          return;
        }
      }

      // Commit drag: ONLY NOW lock root user-select and capture pointer.
      this.phase = 'dragging';
      this.lockRootUserSelect();

      if (this.clearAccidentalSelectionOnDragCommit && !this.hadNonCollapsedSelectionAtDown) {
        const sel = this.doc.getSelection?.();
        if (sel && !sel.isCollapsed) {
          sel.removeAllRanges();
        }
      }

      try {
        this.host.setPointerCapture?.(ev.pointerId);
      } catch {
        // Ignore if pointer already released or synthetic event.
      }

      this.callbacks.onDragStart?.(ev, { dx, dy, fromHandle: this.startedOnHandle });
      this.callbacks.onDragMove?.(ev, { dx, dy });
      return;
    }

    if (this.phase === 'dragging') {
      this.callbacks.onDragMove?.(ev, { dx, dy });
    }
  };

  private readonly onPointerUp = (ev: PointerEvent): void => {
    if (this.activePointerId === null || ev.pointerId !== this.activePointerId) return;
    const committed = this.phase === 'dragging';
    this.reset();
    if (committed) {
      this.callbacks.onDragEnd?.(ev, { canceled: false, committed: true });
    }
  };

  private readonly onPointerCancel = (ev: PointerEvent): void => {
    if (this.activePointerId === null || ev.pointerId !== this.activePointerId) return;
    const committed = this.phase === 'dragging';
    this.reset();
    if (committed) {
      this.callbacks.onDragEnd?.(ev, { canceled: true, committed: true });
    }
  };

  private readonly onLostPointerCapture = (ev: PointerEvent): void => {
    if (this.activePointerId === null || ev.pointerId !== this.activePointerId) return;
    if (this.phase === 'dragging') {
      this.reset();
      this.callbacks.onDragEnd?.(ev, { canceled: true, committed: true });
    }
  };

  private readonly onSelectStart = (ev: Event): void => {
    // Only block selectstart while a custom drag has actually committed!
    if (this.phase === 'dragging') {
      ev.preventDefault();
    }
  };

  private readonly onDragStart = (ev: DragEvent): void => {
    // Block native HTML5 drag only while our arbiter owns a pending/active drag gesture.
    if (this.phase === 'pending' || this.phase === 'dragging') {
      ev.preventDefault();
    }
  };

  private readonly onSelectionChange = (): void => {
    // If OS touch long-press created a non-collapsed selection while still waiting in
    // 'pending' state (before slop was exceeded), immediately yield to the OS selection UI.
    if (this.phase === 'pending' && this.activePointerType === 'touch') {
      const sel = this.doc.getSelection?.();
      if (sel && !sel.isCollapsed) {
        const downEv = this.downEvent;
        this.reset();
        if (downEv) {
          this.callbacks.onYieldToSelection?.('selection-activated-mid-touch', downEv);
        }
      }
    }
  };

  private readonly onWindowBlur = (): void => {
    if (this.phase !== 'idle') {
      const committed = this.phase === 'dragging';
      this.reset();
      if (committed) {
        this.callbacks.onDragEnd?.(null, { canceled: true, committed: true });
      }
    }
  };

  private reset(): void {
    if (this.activePointerId !== null) {
      try {
        if (this.host.hasPointerCapture?.(this.activePointerId)) {
          this.host.releasePointerCapture?.(this.activePointerId);
        }
      } catch {
        // Ignore detached host.
      }
    }
    this.unlockRootUserSelect();
    this.phase = 'idle';
    this.activePointerId = null;
    this.activePointerType = '';
    this.downEvent = null;
    this.startedOnHandle = false;
    this.startedOnTextGlyph = false;
    this.hadNonCollapsedSelectionAtDown = false;
  }
}
```

#### Minimal Usage Pattern (Hybrid Selectable Kanban Card / Swipeable Chat Row)

```css
.hybrid-card {
  /* Allow vertical page scroll; JS handles horizontal swipe / drag after slop. */
  touch-action: pan-y;
  /* NEVER set permanent user-select: none here! Keep card text copyable. */
}
.hybrid-card [data-drag-handle] {
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  cursor: grab;
}
```

```ts
const arbiter = new SelectionGestureArbiter(cardElement, {
  handleSelector: '[data-drag-handle]',
  shadowRoots: cardElement.shadowRoot ? [cardElement.shadowRoot] : [],
  allowTouchHorizontalSwipeOnText: true,
  callbacks: {
    onDragStart: (_ev, { fromHandle }) => {
      cardElement.classList.add('is-dragging');
      cardElement.dataset.dragOrigin = fromHandle ? 'handle' : 'surface';
    },
    onDragMove: (_ev, { dx, dy }) => {
      cardElement.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    },
    onDragEnd: (_ev, { canceled }) => {
      cardElement.classList.remove('is-dragging');
      if (canceled) cardElement.style.transform = '';
    },
  },
});
```

---

## 35.6 Workaround Triage Matrix (`WS01`–`WS12`) & Verification Test Matrix (`TS01`–`TS10`)

### 35.6.1 Workaround Triage Matrix (`WS01`–`WS12`)

| ID | Quirk / Selection-Arbitration Hazard | Affected Engines & Platforms | Status | Minimal Verified Fix | Test Tier |
| --- | --- | --- | --- | --- | --- |
| **`WS01`** | `pointerdown.preventDefault()` does **not** stop desktop mouse text selection (`event_handler.cc:1064`, `EventHandler.cpp:2228`, `nsIFrame.cpp:5062`) | **All** desktop browsers (Blink, WebKit, Gecko) | **`MUST WORKAROUND`** | Suppress selection via scoped `mousedown.preventDefault()` **only** on dedicated drag-handle chrome, plus deferred root `user-select: none` + `selectstart.preventDefault()` once drag commits past slop. | **Tier 2 (Playwright / CDP)** |
| **`WS02`** | `selectstart` **never fires** for iOS Safari touch selection (`WebPageIOS.mm:1841` → `FrameSelection::setSelectedRange`, BCD `safari_ios: false`) | iOS / iPadOS Safari (`WebKit`) | **`MUST WORKAROUND`** | Never rely on `selectstart.preventDefault()` to suppress iOS touch selection; pair `touch-action` with scoped `-webkit-user-select: none` on active drag/handle chrome and listen to `selectionchange` to yield cleanly. | **Tier 4 (Real iOS Device)** |
| **`WS03`** | Unprefixed `user-select` only arrived in macOS Safari `27.3` (`CSSProperties.json:16234`), BCD `safari_ios` still requires `-webkit-user-select`, and `-webkit-user-select` is **inherited** while `user-select` is **non-inherited** (`CSSProperties.json:16230`) | Safari / WebKit (macOS & iOS) | **`MUST WORKAROUND`** | Always toggle **both** `-webkit-user-select` and unprefixed `user-select` together when locking/unlocking root selection, and never mix inherited `-webkit-user-select: none` on ancestors with unprefixed overrides. | **Tier 3 (WebKit WebDriver)** + **Tier 4 (Real iOS)** |
| **`WS04`** | `user-select: contain` is **unshipped in 0 / 3 engines** in Dec 2026 (Blink flag `CSSUserSelectContain`, WebKit `unimplemented`, Gecko Servo-only) | Blink, WebKit, Gecko | **`MUST WORKAROUND`** | Do not depend on `user-select: contain` to isolate selection inside cards/cells; enforce card-boundary selection isolation in JS via `selectionchange` clamping or hit-zone arbitration (`§35.4`). | **Tier 2 (Playwright)** |
| **`WS05`** | Clicking/dragging inside an active non-collapsed selection triggers **HTML5 text DnD** (`3 px`/`4 px`/`5 px` hysteresis; `0 ms` delay Win/Linux, `150 ms` macOS) and fires `pointercancel` (`mouse_event_manager.cc:1041`) | **All** desktop browsers (Blink, WebKit, Gecko) | **`MUST WORKAROUND`** | Check `isPointInOrNearActiveSelection()` on `pointerdown` and yield to native text DnD on selectable content; prevent `dragstart` only when arbiter owns a pending/committed custom drag. | **Tier 2 (Playwright)** + **Tier 3 (macOS + Win)** |
| **`WS06`** | Mobile OS touch selection handles swallow touches before DOM (`TouchSelectionController`, `AccessibleCaretEventHub`) or force `touchmove` unpreventable within **`44 pt`** (`WKContentViewInteraction.mm:2819`) | Android Chrome, Android Firefox, iOS Safari | **`MUST WORKAROUND`** | When `!sel.isCollapsed`, inflate active selection hit-test rects by **`44 CSS px`** on touch and yield proactively rather than fighting OS handles; always handle `pointercancel` cleanly. | **Tier 4 (Real Android & iOS)** |
| **`WS07`** | `caretPositionFromPoint(x, y)` snaps to nearest text node even when `(x, y)` is in empty card padding (`40–120 px` from glyphs) | **All** browsers (Blink, WebKit, Gecko) | **`MUST WORKAROUND`** | Never treat `caret.node.nodeType === 3` alone as a text hit; always verify `(x, y)` lies inside a trimmed `Range.getClientRects()` box (`isPointDirectlyOnTextGlyph`, `§35.5`). | **Tier 1 (Unit)** + **Tier 2 (Playwright)** |
| **`WS08`** | `caretPositionFromPoint` on `<input>`/`<textarea>` returns the element node with a **character index** into `.value` (`cssom-view-1:1164`), throwing `IndexSizeError` if passed to `Range.setStart()`; Gecko can throw on detached trees (`ProseMirror dom.ts:147`) | Blink, Gecko, WebKit | **`MUST WORKAROUND`** | Wrap `caretPositionFromPoint` in `try/catch`, detect `INPUT`/`TEXTAREA` (`isTextControl: true`), and clamp DOM node offsets to `data.length` / `childNodes.length` (`getCaretPoint`, `§35.5`). | **Tier 1 (Unit)** + **Tier 2 (Playwright)** |
| **`WS09`** | Safari's legacy `caretRangeFromPoint` returns bogus offsets over `[draggable="true"]` elements (`ProseMirror domcoords.ts:289`) | WebKit / Safari (< 26.2 or fallback path) | **`MUST WORKAROUND`** | Prefer `caretPositionFromPoint` first (Safari 26.2+), fall back to scanning element descendant text `Range.getClientRects()`, and avoid permanent `draggable="true"` on selectable text blocks. | **Tier 3 (WebKit WebDriver)** |
| **`WS10`** | `Selection.getComposedRanges(root1, root2)` variadic call throws `TypeError` in Blink (`selection.idl:62`), while `ShadowRoot.getSelection()` is undefined in Firefox & Safari (`BCD@e80a913a`) | Cross-engine Shadow DOM components | **`MUST WORKAROUND`** | Always call `sel.getComposedRanges({ shadowRoots })` using the standardized options dictionary (Chrome 137+, Firefox 142+, Safari 17+); drop `ShadowRoot.getSelection()`. | **Tier 1 (Unit)** + **Tier 2 (Playwright)** |
| **`WS11`** | Firefox disables `selectstart` inside `<input>`/`<textarea>` (`StaticPrefList.yaml:5481`), while Blink fires `selectionchange` on `Document` (not the `<input>`) when a text control lives inside Shadow DOM (`frame_selection.cc:467`) | Gecko (text-control `selectstart`) & Blink (Shadow DOM text-control `selectionchange`) | **`OPT-IN / EDITORS`** | Attach `selectionchange` listeners on `document` (catches bubbling light-DOM text controls + Blink Shadow DOM text controls) and never gate editable-input behavior on `selectstart`. | **Tier 2 (Playwright)** |
| **`WS12`** | Permanent `user-select: none` on draggable cards/lists or leaking root `user-select: none` after `window.blur` breaks copying and accessibility | **All** browsers | **`DROP (ANTI-PATTERN)`** | Replace permanent `user-select: none` with commit-gated root locking (`lockRootUserSelect`) restored unconditionally on `pointerup`, `pointercancel`, `lostpointercapture`, and `window.blur`. | **Tier 1 (Unit)** + **Tier 2 (Playwright)** |

### 35.6.2 Cross-Engine Verification Test Matrix (`TS01`–`TS10`)

| Test ID | Scenario | Exact Assertions | Test Tier |
| --- | --- | --- | --- |
| **`TS01`** | **Glyph vs. card-padding hit-test (`isPointDirectlyOnTextGlyph`)** | Render a `320 px`-wide card containing a `110 px`-wide `<p>` title plus formatting whitespace text nodes (`"\n  "`). Assert `isPointDirectlyOnTextGlyph` returns `true` at `(50, 28)` (over letters) and `false` at `(240, 28)` (trailing `<p>` whitespace where `caretPositionFromPoint` still snaps to the text node). | **Tier 1 (Unit)** & **Tier 2 (Playwright)** |
| **`TS02`** | **Mouse drag-selection preserved on card text vs. card drag from padding** | **(a)** Mouse `pointerdown` directly on card text glyphs → drag `+80 px` → assert arbiter yields (`text-glyph-mouse`), `onDragStart` never fires, `documentElement.style.userSelect === ""`, and `window.getSelection().toString().length > 0`. **(b)** Mouse `pointerdown` on card whitespace → drag `+20 px` → assert `onDragStart` fires after `4 px`, root `user-select` + `-webkit-user-select` lock to `"none"`, `selectstart` is canceled during drag, and both restore to `""` on `pointerup`. | **Tier 2 (Playwright / CDP)** |
| **`TS03`** | **Double-click word, triple-click paragraph & `Shift + Click` coexistence** | Dispatch double-click (`detail: 2`), triple-click (`detail: 3`), and `Shift + Click` on card text and adjacent padding: assert arbiter yields (`multi-click` / `shift-extend`) and native word/paragraph/extended selection succeeds. Repeat double-click on `[data-drag-handle]`: assert `mousedown` is `defaultPrevented` and `window.getSelection().toString() === ""`. | **Tier 2 (Playwright)** |
| **`TS04`** | **Deferred micro-selection cleanup & pre-existing selection preservation** | **(a)** With no selection at `pointerdown`, inject a `2 px` micro-selection during mouse slop before `4 px` commit → assert `removeAllRanges()` clears it on drag commit. **(b)** Pre-select text inside Card A, then drag Card B via its whitespace → assert Card A's selection is **preserved** (`removeAllRanges()` NOT called). | **Tier 1 (Unit)** & **Tier 2 (Playwright)** |
| **`TS05`** | **`window.blur` & `pointercancel` root-style restoration** | Commit a drag (`documentElement.style.userSelect === "none"`), then fire `window.blur` (or `pointercancel` / `lostpointercapture`) without `pointerup`. Assert `arbiter.isDragging === false`, `onDragEnd({ canceled: true, committed: true })` fires, and both `user-select` and `-webkit-user-select` revert to exact pre-drag values. | **Tier 1 (Unit)** & **Tier 2 (Playwright)** |
| **`TS06`** | **Desktop active-selection HTML5 text drag coexistence (`TextDragDelay`)** | Select `"hello world"` inside a card, press primary mouse button *inside* the highlighted word (holding `>= 200 ms` on macOS or `0 ms` on Win/Linux), and drag `+15 px`. Assert arbiter yields (`existing-selection`), `dragstart` is **not** canceled, and native text drag begins cleanly without fighting the card drag transform. | **Tier 3 (WebDriver macOS + Win)** |
| **`TS07`** | **Touch horizontal swipe-to-reply over text vs. vertical scroll vs. long-press selection** | **(a)** Touch down on chat message text → move `(+25, +3) px` → assert horizontal swipe commits (`onDragStart`). **(b)** Touch down on text → move `(+3, +25) px` → assert arbiter yields (`vertical-scroll-axis`). **(c)** Touch down on text, stay within `10 px`, trigger OS long-press (`selectionchange` with non-collapsed range) → assert arbiter yields (`selection-activated-mid-touch`) and never hijacks selection. | **Tier 1 (Unit)** & **Tier 4 (Real Android & iOS)** |
| **`TS08`** | **Touch `44 px` handle exclusion zone** | With a non-collapsed range active on a mobile card, dispatch touch `pointerdown` `32 px` below the selection rect (inside `touchSelectionHandlePaddingPx = 44`). Assert arbiter yields (`existing-selection`) and does not initiate card drag while the user drags Android/iOS/Firefox teardrops or lollipops. | **Tier 1 (Unit)** & **Tier 4 (Real Android & iOS)** |
| **`TS09`** | **Shadow DOM `caretPositionFromPoint` & `Selection.getComposedRanges`** | Place selectable text inside an open ShadowRoot (`shadowRoots: [sr]`). Select text inside `sr` and call `getCaretPoint(doc, x, y, [sr])` and `isPointInOrNearActiveSelection(doc, x, y, 2, [sr])` across Chromium 137+, Firefox 150+, and Safari 26.2+. Assert exact text-node identity and `true` hit detection without touching Chromium-only `ShadowRoot.getSelection()`. | **Tier 2 (Playwright Multi-Engine)** |
| **`TS10`** | **`<input>`/`<textarea>` caret offset safety & editable yield** | Call `getCaretPoint` over `<input value="0123456789">` at character index `7`: assert `{ isTextControl: true, offset: 7 }` without throwing `IndexSizeError`. Dispatch `pointerdown` on `<input>`, `<textarea>`, and `[contenteditable="true"]` inside a draggable card: assert arbiter yields (`editable-target`) and never locks `user-select`. | **Tier 1 (Unit)** & **Tier 2 (Playwright)** |

---

**Navigation:** [← Ch. 33: Assistive Technology & Screen Reader Touch Internals](../part_1_foundations/33_assistive_technology_and_screen_reader_touch_internals.md) | [Master Index](../README.md) | [Ch. 35: Soft Keyboards, Dynamic Viewports & Mid-Gesture Resize →](./35_virtual_keyboard_dynamic_viewports_and_mid_gesture_resize.md)
