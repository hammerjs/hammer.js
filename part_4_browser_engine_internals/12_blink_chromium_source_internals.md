<!-- Part 4 · Browser Engine Source Internals | Chapter 12 | Internal Section Prefix: §10 -->
> **Part 4 · Browser Engine Source Internals · Chapter 12** *(Internal section prefix: `§10`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 10: Chromium / Blink C++ Source Deep Dive — `touch-action`, Input Pipeline, Pointer Events & Related CSS

> **Source Snapshot**: Every path, enum, line number, constant, and C++ snippet below was verified directly against live Chromium `main` at commit **`3146de2ee9d3b09a22c779734fb1abade20f14aa`** (`2026-12-06T07:57:46Z`) via the official `chromium/chromium` GitHub mirror (`https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/<path>`) — identical byte-for-byte to `https://chromium.googlesource.com/chromium/src/+/3146de2ee9d3b09a22c779734fb1abade20f14aa/<path>`.
>
> *Verification note*: Automated `google:browse` rejects URLs not returned directly in search results, and `google_search` returned mostly commit diffs or older release tags; therefore all full source blobs were fetched verbatim and untruncated via the GitHub GraphQL API (`gh api graphql` against `chromium/chromium` pinned to `3146de2ee9d3b09a22c779734fb1abade20f14aa`). One minor area (`Node::WillRespondToMouseClickEvents` in `node.cc` for `cursor: pointer` tap-highlight heuristics) was not fetched and is explicitly flagged in [§10.5.7](#1057-cursor) and [§10.6](#106-unverified-gaps--caveats).

---

## Legacy Path & Symbol Migration Table

Older Chromium articles, design docs, and blog posts reference paths and identifiers that have moved or been renamed. This table maps legacy names to their exact locations at `3146de2ee9d3`:

| Legacy Path / Symbol | Current Path / Symbol (`3146de2ee9d3`) | Reason / Notes |
| --- | --- | --- |
| `content/browser/renderer_host/input/touch_action_filter.{h,cc}` | `components/input/touch_action_filter.{h,cc}` | Input router extraction to `//components/input` (InputVizard / Viz-browser sharing) |
| `content/browser/renderer_host/input/passthrough_touch_event_queue.{h,cc}` | `components/input/passthrough_touch_event_queue.{h,cc}` + `components/input/touch_timeout_handler.{h,cc}` | Extracted `TouchTimeoutHandler` class and moved to `//components/input` |
| `third_party/blink/renderer/core/input/pointer_event_factory.{h,cc}` | `third_party/blink/renderer/core/events/pointer_event_factory.{h,cc}` | Co-located with `PointerEvent` in `core/events/` |
| `ui/events/blink/input_handler_proxy.{h,cc}` | `third_party/blink/renderer/platform/widget/input/input_handler_proxy.{h,cc}` | Onion Soup consolidation into Blink platform |
| `cc/trees/layer_tree_host_impl.cc` (touch hit-test / `ScrollBegin`) | `cc/input/input_handler.cc` + `cc/trees/layer_tree_impl.cc` | Extracted `cc::InputHandler` out of `LayerTreeHostImpl` |
| `whitelisted_touch_action_` | `compositor_allowed_touch_action_` (`OnSetCompositorAllowedTouchAction`) | Inclusive naming rename in `TouchActionFilter` |
| `TouchActionFilter::ShouldSuppressManipulation` | `TouchActionFilter::ShouldSuppressScrolling` | Pinch suppression moved directly into `case kGesturePinchBegin` |
| `non_fast_scrollable_region` | `main_thread_scroll_hit_test_region_` | Scroll Unification terminology (`paint_chunks_to_cc_layer.cc`, `layer_tree_impl.cc`) |
| `ScrollThread::kScrollOnMainThread` | Removed (`EventDisposition::REQUIRES_MAIN_THREAD_HIT_TEST`) | Scroll Unification shipped; all scrolling executes via `cc::InputHandler` |
| `PointerEventFactory::SetIdTypeButtons` | `PointerEventFactory::ConvertIdTypeButtonsEvent` | Refactor in `pointer_event_factory.cc` |
| `PointerEventManager::IsPreventingMouseEvent` | `prevent_mouse_event_for_pointer_type_` + `PrimaryPointerdownCanceled()` | Split between hovering pointers (array) and touch (FIFO deque of `unique_touch_event_id`) |
| `kDesktopTimeoutMs` / `kMobileTimeoutMs` | `PassthroughTouchEventQueue::Config::desktop_touch_ack_timeout_delay` (`200ms`) / `mobile_touch_ack_timeout_delay` (`1000ms`) | Configurable `base::TimeDelta` fields; enabled only on Android (`input_router_config_helper.cc`) |
| `touch_action_util::ComputeEffectiveTouchActionInTable` | Removed | Table row/column exclusion now happens at style-adjust time (`StyleAdjuster`) and paint time (`BoxFragmentPainter`) |

---

## End-to-End Architecture Overview

```mermaid
flowchart TB
  subgraph BlinkStyle["1. Blink Style & Layout (Main Thread)"]
    CSS["CSS touch-action\n(longhands_custom.cc)\nnon-inherited, 8-bit"] --> SA["StyleAdjuster::AdjustEffectiveTouchAction\n(style_adjuster.cc)\ninherited EffectiveTouchAction"]
    SA --> LO["LayoutObject::StyleDidChange\nregisters EventHandlerRegistry::kTouchAction\nif EffectiveTouchAction != kAuto"]
    LO --> EATA["LayoutObject::EffectiveAllowedTouchAction()\nInsideBlockingTouchEventHandler() ? kNone : EffectiveTouchAction()"]
  end

  subgraph BlinkPaint["2. Blink Paint → CC Commit"]
    EATA --> OP["ObjectPainter::RecordHitTestData\n(object_painter.cc)"]
    OP --> PC["PaintChunker::AddHitTestDataToCurrentChunk\n→ HitTestData::touch_action_rects"]
    PC --> LPU["LayerPropertiesUpdater::UpdateTouchActionRegion\n(paint_chunks_to_cc_layer.cc)\n+ kInternalPanXScrolls check\n+ kNone for scrollbars/resizers"]
    LPU --> TAR["cc::LayerImpl::touch_action_region_\n(flat_map&lt;TouchAction, Region&gt;)"]
  end

  subgraph CompThread["3. Compositor Thread (Speculative)"]
    TS["WebTouchEvent (touchstart)"] --> IHP["InputHandlerProxy::HandleTouchStart\n→ HitTestTouchEvent"]
    TAR --> IHT["cc::InputHandler::EventListenerTypeForTouchStartOrMoveAt\n→ TouchActionRegion::GetAllowedTouchAction(rect)"]
    IHP <--> IHT
    IHP -->|"ACK w/ TouchActionOptionalPtr"| IRI_C["InputRouterImpl::OnSetCompositorAllowedTouchAction"]
  end

  subgraph MainThread["4. Main Thread (Authoritative)"]
    IHP -->|"DID_NOT_HANDLE or\nDID_NOT_HANDLE_NON_BLOCKING"| PEM["PointerEventManager::HandlePointerEvent"]
    PEM --> TAU["touch_action_util::EffectiveTouchActionAtPointerDown\n(+ HasHorizontallyScrollableAncestor,\n+ stylus/pan kInternalNotWritable)"]
    TAU --> TEM["TouchEventManager::UpdateTouchAttributeMapsForPointerDown\n→ ChromeClient::SetTouchAction IPC"]
    PEM -->|"pointerdown (implicit capture!)"| DOM1["DOM PointerEvent Listeners"]
    TEM -->|"FlushEvents() → touchstart"| DOM2["DOM TouchEvent Listeners"]
    TEM -->|"Separate IPC channel"| IRI_M["InputRouterImpl::SetTouchActionFromMain"]
  end

  subgraph Browser["5. Browser / Viz Input Router (components/input)"]
    IRI_C --> TAF["TouchActionFilter\ncompositor_allowed_touch_action_ &amp;= ta\nallowed_touch_action_ &amp;= ta\nactive_touch_action_"]
    IRI_M --> TAF
    TAF -->|"kAllowed / kFiltered / kDelayed"| GEQ["GestureEventQueue → Renderer"]
    PTEQ["PassthroughTouchEventQueue\n+ TouchTimeoutHandler (Android only:\n200ms desktop / 1000ms mobile)"] --> TS
  end
```

---

## 10.1 `cc::TouchAction` Bitmask & Blink `touch-action` Resolution

### 10.1.1 Canonical 8-Bit Bitmask (`cc/input/touch_action.h`)

Source: [`cc/input/touch_action.h#L20-L51`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/cc/input/touch_action.h#L20-L51)

```cpp
const size_t kTouchActionBits = 8;

enum class TouchAction {
  // No scrolling or zooming allowed.
  kNone = 0x0,
  kPanLeft = 0x1,
  kPanRight = 0x2,
  kPanX = kPanLeft | kPanRight,            // 0x03
  kPanUp = 0x4,
  kPanDown = 0x8,
  kPanY = kPanUp | kPanDown,               // 0x0C
  kPan = kPanX | kPanY,                    // 0x0F
  kPinchZoom = 0x10,                       // 0x10
  kManipulation = kPan | kPinchZoom,       // 0x1F
  kDoubleTapZoom = 0x20,                   // 0x20

  // Internal only (not web-visible). Disables swipe-to-move-cursor when set
  // (or when kPanX is cleared). Cleared on editable elements without a
  // horizontally scrollable ancestor (including themselves).
  kInternalPanXScrolls = 0x40,             // 0x40

  // Internal only (not web-visible). Disables stylus handwriting when set.
  // Cleared on non-password editable fields that have full kPan.
  kInternalNotWritable = 0x80,             // 0x80

  kAuto = kManipulation | kDoubleTapZoom |
          kInternalPanXScrolls | kInternalNotWritable, // 0xFF
  kMax = (1 << kTouchActionBits) - 1                   // 0xFF
};
```

| Bit | Hex | Enumerator | Composite / Web-Exposed? | Semantic When **Set (1)** | Semantic When **Cleared (0)** |
| --- | --- | --- | --- | --- | --- |
| — | `0x00` | `kNone` | Web-exposed (`none`) | — | All browser panning, zooming, cursor swipe, stylus writing disabled |
| 0 | `0x01` | `kPanLeft` | Web-exposed (`pan-left`) | Panning content from the left into view (`deltaXHint > 0`, finger moves right) allowed | Blocked |
| 1 | `0x02` | `kPanRight` | Web-exposed (`pan-right`) | Panning content from the right into view (`deltaXHint < 0`, finger moves left) allowed | Blocked |
| 0–1 | `0x03` | `kPanX` | Composite (`pan-x`) | Both horizontal pan directions allowed | — |
| 2 | `0x04` | `kPanUp` | Web-exposed (`pan-up`) | Panning content from above into view (`deltaYHint > 0`, finger moves down) allowed | Blocked |
| 3 | `0x08` | `kPanDown` | Web-exposed (`pan-down`) | Panning content from below into view (`deltaYHint < 0`, finger moves up) allowed | Blocked |
| 2–3 | `0x0C` | `kPanY` | Composite (`pan-y`) | Both vertical pan directions allowed | — |
| 0–3 | `0x0F` | `kPan` | Composite (internal alias) | All 4 pan directions allowed | — |
| 4 | `0x10` | `kPinchZoom` | Web-exposed (`pinch-zoom`) | Multi-finger pinch-zoom (and 2+ finger scroll begin) allowed | Blocked |
| 0–4 | `0x1F` | `kManipulation` | Composite (`manipulation`) | All panning + pinch-zoom allowed; **double-tap zoom disabled** | — |
| 5 | `0x20` | `kDoubleTapZoom` | No direct keyword (only via `auto`) | Double-tap zoom permitted (300ms tap delay on non-mobile-optimized sites) | Double-tap zoom suppressed; `kGestureTapUnconfirmed` immediately becomes `kGestureTap` |
| 6 | `0x40` | `kInternalPanXScrolls` | **Internal only** | Horizontal drag scrolls normally; **swipe-to-move-cursor disabled** | If `kPanX` is also set, horizontal single-finger drag may activate cursor control (`cursor_control = true`) |
| 7 | `0x80` | `kInternalNotWritable` | **Internal only** | **Stylus handwriting disabled** | If full `kPan` is set and pointer is `kPen`/`kEraser`, stylus handwriting may start |
| 0–7 | `0xFF` | `kAuto` | Web-exposed (`auto`) | All 8 bits set (including both internal guard bits!) | — |

Notice `TouchActionToString()` ([`cc/input/touch_action.h#L73-L213`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/cc/input/touch_action.h#L73-L213)) explicitly strips both internal bits (`&= ~kInternalPanXScrolls; &= ~kInternalNotWritable;`) before switching over `0..63`, returning `"AUTO"` for `63` (`0x3F`). Thus trace logs hide internal bit states even when `effective_touch_action != kAuto` solely because a node is editable!

> **Subtlety — Polarity of Internal Bits**: Both internal bits use **inverted (negative-permission) polarity** (`1` = disabled, `0` = enabled for editing features). Why? So that `kAuto = 0xFF` represents a non-editable element cleanly, and bitwise AND (`&`) across ancestors or multiple touches only clears a bit when an editable/writable context explicitly allows the feature — and Wait: when intersecting an editable element (`0xBF`) with a non-editable ancestor (`0xFF`), `0xBF & 0xFF = 0xBF` preserves cursor control; when intersecting with a `touch-action: pan-y` ancestor (`0x8C`), `0xBF & 0x8C = 0x8C` clears `kPanX` (disabling cursor control) while keeping `kInternalNotWritable` set! Conversely, when two fingers go down (one on an editable field `0xBF`, one on `kAuto` `0xFF`), `0xBF & 0xFF = 0xBF`, which is guarded in `SetCursorControlIfNecessary` by checking `pointer_count == 1`.

---

### 10.1.2 Property Definition, Parsing & Serialization

**1. `css_properties.json5`** ([`third_party/blink/renderer/core/css/css_properties.json5#L177-L180`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/css_properties.json5#L177-L180) and [`#L6796-L6807`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/css_properties.json5#L6796-L6807)):

- `inherited` defaults to **`false`** (`parameters.inherited.default: false`).
- `field_size: 8`, `field_template: "primitive"`, `default_value: "TouchAction::kAuto"`, `type_name: "TouchAction"`, `converter: "ConvertFlags<blink::TouchAction>"`.
- `keywords`: `["auto", "none", "pan-x", "pan-left", "pan-right", "pan-y", "pan-up", "pan-down", "pinch-zoom", "manipulation"]`.
- No `valid_for_first_letter`, `valid_for_first_line`, `valid_for_marker`, `valid_for_cue`, or `valid_for_permission_element` flags are set — `touch-action` is invalid in those pseudo/restricted contexts.

**2. Internal Inherited Extra Field** ([`third_party/blink/renderer/core/style/computed_style_extra_fields.json5#L537-L545`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/style/computed_style_extra_fields.json5#L537-L545)):

- `EffectiveTouchAction` is stored separately from the declared `TouchAction` as an **`inherited: true`**, 8-bit `primitive` field on `ComputedStyle` (default `TouchAction::kAuto`).
- Thus **`getComputedStyle(el).touchAction`** returns only `style.GetTouchAction()` (non-inherited!), whereas hit-testing and paint always read `style.EffectiveTouchAction()` (inherited and intersected!).

**3. CSS Parsing** ([`third_party/blink/renderer/core/css/properties/longhands/longhands_custom.cc#L10608-L10670`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/properties/longhands/longhands_custom.cc#L10608-L10670)):

```cpp
// longhands_custom.cc:10608-10662
static bool ConsumePan(CSSParserTokenStream& stream,
                       CSSValue*& pan_x,
                       CSSValue*& pan_y,
                       CSSValue*& pinch_zoom) {
  CSSValueID id = stream.Peek().Id();
  if ((id == CSSValueID::kPanX || id == CSSValueID::kPanRight ||
       id == CSSValueID::kPanLeft) && !pan_x) {
    pan_x = css_parsing_utils::ConsumeIdent(stream);
  } else if ((id == CSSValueID::kPanY || id == CSSValueID::kPanDown ||
              id == CSSValueID::kPanUp) && !pan_y) {
    pan_y = css_parsing_utils::ConsumeIdent(stream);
  } else if (id == CSSValueID::kPinchZoom && !pinch_zoom) {
    pinch_zoom = css_parsing_utils::ConsumeIdent(stream);
  } else {
    return false;
  }
  return true;
}
```

- `auto`, `none`, and `manipulation` are standalone singletons (`ParseSingleValue` returns immediately; trailing tokens cause the caller to reject the declaration).
- Otherwise up to 3 tokens are consumed in **any order**, with **at most one** X-axis keyword (`pan-x` / `pan-left` / `pan-right`), **at most one** Y-axis keyword (`pan-y` / `pan-up` / `pan-down`), and **at most one** `pinch-zoom`.
  - **Parser rejects** `touch-action: pan-left pan-right` (both populate `pan_x`!) and `touch-action: pan-up pan-down` (both populate `pan_y`!) — authors must use `pan-x` / `pan-y`.
- Tokens are canonicalized into `[pan_x, pan_y, pinch_zoom]` order.

**4. Computed Value Serialization** ([`third_party/blink/renderer/core/css/properties/computed_style_utils.cc#L2537-L2569`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/properties/computed_style_utils.cc#L2537-L2569)):

- `ComputedStyleUtils::TouchActionFlagsToCSSValue` checks `kAuto` → `"auto"`, `kNone` → `"none"`, **`kManipulation` → `"manipulation"`** *before* decomposing flags!
- Consequently, declaring `touch-action: pan-x pan-y pinch-zoom` sets bits `0x03 | 0x0C | 0x10 = 0x1F == TouchAction::kManipulation`, so **`getComputedStyle(el).touchAction` returns `"manipulation"`**! (Meanwhile `touch-action: pan-x pan-y` yields `0x0F`, which serializes as `"pan-x pan-y"` and still disables both `pinch-zoom` and `double-tap-zoom`.)

---

### 10.1.3 `StyleAdjuster::AdjustEffectiveTouchAction()` — Exact Resolution Rules

Source: [`third_party/blink/renderer/core/css/resolver/style_adjuster.cc#L158-L185`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/resolver/style_adjuster.cc#L158-L185) (`AdjustTouchActionForElement`), [`#L896-L926`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/resolver/style_adjuster.cc#L896-L926) (`IsEditableElement` / `IsPasswordFieldWithUnrevealedPassword`), [`#L928-L1055`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/resolver/style_adjuster.cc#L928-L1055) (`AdjustEffectiveTouchAction`), called at [`#L1419-L1420`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/resolver/style_adjuster.cc#L1419-L1420).

Note: `AdjustComputedStyle` (`style_adjuster.cc:1154`) passes `parent_style = *state.ParentStyle()` (the **flat-tree parent** including Shadow DOM, via `FlatTreeTraversal::ParentElement` in `style_resolver_state.cc:286` — **not** `layout_parent_style`). Preceding it at line 1366, `AdjustSliderContainerStyle` (`style_adjuster.cc:540-559`) injects `TouchAction::kPanX` on vertical `<input type="range">` sliders (non-horizontal writing mode or `-webkit-appearance: slider-vertical`) and `TouchAction::kPanY` on horizontal range sliders.

```cpp
// Faithful summary of style_adjuster.cc:158-185 & 928-1055
void StyleAdjuster::AdjustEffectiveTouchAction(
    ComputedStyleBuilder& builder,
    const ComputedStyle& parent_style,
    Element* element,
    bool is_svg_root) {  // IsOutermostSVGElement(element)
  TouchAction inherited_action = parent_style.EffectiveTouchAction();
  if (!element) {
    // Pseudo-elements / anonymous styles inherit parent effective touch action.
    builder.SetEffectiveTouchAction(TouchAction::kAuto & inherited_action);
    return;
  }

  TouchAction element_touch_action = builder.GetTouchAction();
  bool ignore_touch_action_property;
  if (element_touch_action == TouchAction::kAuto) {
    ignore_touch_action_property = true;
  } else if (builder.IsDisplayTableRowOrColumnType()) {
    // kTableRow | kTableRowGroup | kTableColumn | kTableColumnGroup
    // NOTE: kTableHeaderGroup (<thead>) & kTableFooterGroup (<tfoot>) are NOT listed!
    ignore_touch_action_property = true;
  } else if (IsA<HTMLImageElement>(element) || is_svg_root) {
    ignore_touch_action_property = false;
  } else if (IsA<HTMLCanvasElement>(element) &&
             element->GetExecutionContext() &&
             element->GetExecutionContext()->CanExecuteScripts(kNotAboutToExecuteScript)) {
    ignore_touch_action_property = false;
  } else {
    // kInline | kInlineListItem | kRuby
    ignore_touch_action_property = builder.IsNonAtomicInlineDisplayType();
  }

  if (ignore_touch_action_property ||
      !element->LayoutObjectIsNeeded(builder.GetDisplayStyle())) {
    element_touch_action = TouchAction::kAuto;
    // Fast path when inherited_action == kAuto, non-root, non-frame-owner,
    // and neither SwipeToMoveCursor nor StylusHandwriting is enabled -> return kAuto.
  } else {
    // Declared GetTouchAction() never carries internal bits; synthesize them
    // so they can be selectively cleared for editable elements below.
    if ((element_touch_action & TouchAction::kPanX) != TouchAction::kNone)
      element_touch_action |= TouchAction::kInternalPanXScrolls;
    if ((element_touch_action & TouchAction::kPan) != TouchAction::kNone)
      element_touch_action |= TouchAction::kInternalNotWritable;
  }

  // 1. Cross-frame inheritance on documentElement (<html>):
  //    Re-enables kPan + internal bits; preserves zoom restrictions from parent frame!
  if (element == element->GetDocument().documentElement() &&
      element->GetDocument().GetFrame()) {
    inherited_action &=
        TouchAction::kPan | TouchAction::kInternalPanXScrolls |
        TouchAction::kInternalNotWritable |
        element->GetDocument().GetFrame()->InheritedEffectiveTouchAction();
  }

  // 2. Scroll container / local child-document panning reset:
  //    AdjustTouchActionForElement() checks:
  //      scrolls_overflow = builder.ScrollsOverflow() &&
  //                         !BodyPropagatesOverflowToViewport(builder, parent_style, element);
  //      is_child_document = (element == documentElement && document.LocalOwner());
  //    If true, ORs into inherited_action:
  //      - (kPanX | kInternalPanXScrolls) if is_child_document || ScrollsOverflow(OverflowX)
  //      - kPanY                          if is_child_document || ScrollsOverflow(OverflowY)
  //      - kInternalNotWritable           always
  inherited_action = AdjustTouchActionForElement(inherited_action, builder,
                                                 parent_style, element);

  // 3. Permissions Policy `vertical-scroll`:
  TouchAction enforced_by_policy = element->GetDocument().IsVerticalScrollEnforced()
                                       ? TouchAction::kPanY
                                       : TouchAction::kNone;

  // 4. Swipe-to-move-cursor (editable elements):
  if (::features::IsSwipeToMoveCursorEnabled() && IsEditableElement(element, builder))
    element_touch_action &= ~TouchAction::kInternalPanXScrolls;

  // 5. Stylus handwriting (non-password editable fields with full kPan):
  if (RuntimeEnabledFeatures::StylusHandwritingEnabled() &&
      (element_touch_action & TouchAction::kPan) == TouchAction::kPan &&
      IsEditableElement(element, builder) &&
      !IsPasswordFieldWithUnrevealedPassword(element)) {
    element_touch_action &= ~TouchAction::kInternalNotWritable;
  }

  // 6. Final intersection + policy override:
  builder.SetEffectiveTouchAction((element_touch_action & inherited_action) |
                                  enforced_by_policy);

  // 7. Propagate into child frame (<iframe>, <frame>, <object>, <embed>):
  if (auto* frame_owner = DynamicTo<HTMLFrameOwnerElement>(element)) {
    if (Frame* content_frame = frame_owner->ContentFrame()) {
      content_frame->SetInheritedEffectiveTouchAction(builder.EffectiveTouchAction());
    }
  }
}
```

#### Exact Edge-Case Matrix

| Element / CSS Case | Behavior in `AdjustEffectiveTouchAction()` | Exact Code Reference |
| --- | --- | --- |
| **Non-replaced inline** (`<span>`, `<a>`, `display: inline`, `inline-list-item`, `ruby`) | Declared `touch-action` is **ignored** (`element_touch_action = kAuto`), because `IsNonAtomicInlineDisplayType()` returns `true` (`computed_style.h:2796-2799`). **Still inherits** ancestor `EffectiveTouchAction`! | `style_adjuster.cc:962`, `computed_style.h:2796-2799` |
| **Replaced inline elements** | Only `<img>`, outermost `<svg>`, and script-enabled `<canvas>` are explicitly exempted (`ignore = false`). Other elements with `display: inline` (e.g., `<video>`, `<iframe>` if inline, `<canvas>` with scripts disabled) fall into `IsNonAtomicInlineDisplayType()` and have their own `touch-action` ignored unless made atomic inline/block! | `style_adjuster.cc:951-963` |
| **`display: contents`** | `LayoutObjectIsNeeded()` returns `false` → its **own** `touch-action` is ignored (`kAuto`), while ancestor `EffectiveTouchAction` still flows through `parent_style` to children. | `style_adjuster.cc:965-967` |
| **Table rows / columns** | `IsDisplayTableRowOrColumnType()` checks `kTableRow` (`<tr>`), `kTableRowGroup` (`<tbody>`), `kTableColumn` (`<col>`), `kTableColumnGroup` (`<colgroup>`) → ignored. `<table>`, `inline-table`, `<td>`/`<th>`, `<caption>` **are supported**. **Chromium quirk**: `kTableHeaderGroup` (`<thead>`) and `kTableFooterGroup` (`<tfoot>`) are **missing** from `IsDisplayTableRowOrColumnType()` (`computed_style.h:3322-3327`), so `touch-action` declared on `<thead>`/`<tfoot>` modifies `EffectiveTouchAction` and inherits into descendant cells, even though `BoxFragmentPainter::ShouldRecordHitTestData` skips painting hit-test rects on table sections! | `style_adjuster.cc:949-950`, `computed_style.h:3322-3327`, `box_fragment_painter.cc:1042-1047` |
| **SVG elements** | Outermost `<svg>` (`IsOutermostSVGElement`, `svg_element->IsOutermostSVGSVGElement()`) gets `is_svg_root = true` → supports `touch-action`. Inner SVG elements (`<rect>`, `<g>`, `<path>`, nested `<svg>`) have `is_svg_root = false` and default `display: inline` → their own `touch-action` is **ignored** unless styled with a non-inline display type, though they inherit the root `<svg>`'s `EffectiveTouchAction`. | `style_adjuster.cc:391-394`, `951-963`, `1419-1420` |
| **Scroll containers** (`overflow: auto \| scroll \| overlay`) | `ScrollsOverflow()` (`computed_style.h:2065-2067`) is `true` → `AdjustTouchActionForElement` **re-enables panning on the scrollable axis** (`kPanX \| kInternalPanXScrolls` for X, `kPanY` for Y) and `kInternalNotWritable`, **before** intersecting with the scroller's *own* `element_touch_action`. **Does NOT re-enable `kPinchZoom` or `kDoubleTapZoom`** (because zoom is handled by the visual viewport, not inner scrollers!). | `style_adjuster.cc:163-183` |
| **`<body>` propagating overflow to viewport** | If `<html>` has `overflow: visible` on both axes and neither `<html>` nor `<body>` applies containment, `BodyPropagatesOverflowToViewport()` is `true` → `<body>` does **NOT** reset ancestor (`<html>`) `touch-action` panning bits! | `style_adjuster.cc:126-156`, `163-165` |
| **`overflow: hidden` / `overflow: clip`** | `ComputedStyle::ScrollsOverflow()` is **`false`** for `kHidden` and `kClip` (`computed_style.h:2061-2067`). Even though `overflow: hidden` makes `IsScrollContainer() == true`, it is **not** user-scrollable and does **NOT** re-enable panning bits for `touch-action`. | `style_adjuster.cc:169-171`, `computed_style.h:2061-2067` |
| **`<iframe>` / `HTMLFrameOwnerElement`** | Parent pushes `builder.EffectiveTouchAction()` via `content_frame->SetInheritedEffectiveTouchAction(...)`. Inside the child document's `<html>`, `inherited_action` retains **only** zoom restrictions (`kPinchZoom`, `kDoubleTapZoom`) from the parent frame while `kPan \| kInternalPanXScrolls \| kInternalNotWritable` are ORed back in (`style_adjuster.cc:1008-1013` and `166-183`). So `touch-action: none` on `<iframe>` blocks pinch/double-tap zoom inside the iframe, but **allows the iframe to pan itself** unless the iframe's own content restricts `touch-action`! | `style_adjuster.cc:166-183`, `1005-1013`, `1048-1054` |
| **`contenteditable`, `<input>`, `<textarea>`, `EditContext`** | `IsEditableElement()` returns `true` if `UserModify() != kReadOnly` (note `AdjustStyleForEditing` sets `kReadWrite` for `EditContext` at line 425), or non-disabled/non-readonly `<textarea>` or text-field `<input>`. Clears `kInternalPanXScrolls` (if `IsSwipeToMoveCursorEnabled()`), and clears `kInternalNotWritable` if `StylusHandwritingEnabled()`, full `kPan` is allowed, and `!IsPasswordFieldWithUnrevealedPassword()`. | `style_adjuster.cc:423-431`, `896-926`, `1029-1041` |
| **`transform` / stacking contexts** | **Neither `transform` nor `z-index` / stacking context formation affects `AdjustEffectiveTouchAction()`**. They have zero effect on `EffectiveTouchAction` inheritance. Transforms only matter later when mapping `TouchActionRect` to cc layer space (`MapVisualRect`) and inverting `ScreenSpaceTransform` during compositor hit-testing. | `style_adjuster.cc:928-1055` |
| **Pseudo-elements** (`::before`, `::after`) | `StyleResolver` passes `element = nullptr` (`style_resolver.cc:1502, 2070`), hitting lines 935–938: inherits parent `EffectiveTouchAction`, ignoring any `touch-action` set directly on the pseudo-element. | `style_adjuster.cc:935-938` |
| **Event handler registry hook** | Whenever a `LayoutObject`'s `EffectiveTouchAction()` flips between `kAuto` and non-`kAuto`, `LayoutObject` registers/unregisters `EventHandlerRegistry::kTouchAction` and calls `MarkEffectiveAllowedTouchActionChanged()` (triggering a pre-paint subtree walk). | `layout_object.cc:3843-3859`, `5853-5856` |

---

### 10.1.4 `touch_action_util.cc` — Runtime Main-Thread Lookup

Source: [`third_party/blink/renderer/core/input/touch_action_util.cc#L13-L55`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/touch_action_util.cc#L13-L55)

`touch_action_util.cc` is now only **59 lines**. It no longer walks `FlatTreeTraversal` or has `ComputeEffectiveTouchActionInTable` — FlatTree and Shadow DOM inheritance already occurred during style resolution (`StyleResolverState` uses `FlatTreeTraversal::ParentElement`).

1. **`ComputeEffectiveTouchAction(const Node& node)`** (lines 13–18):
   ```cpp
   if (LayoutObject* layout_object = node.GetLayoutObject())
     return layout_object->Style().EffectiveTouchAction();
   return TouchAction::kAuto;
   ```
2. **`EffectiveTouchActionAtPointerDown(event, pointerdown_node)`** (lines 20–24): asserts `event.GetType() == kPointerDown` and delegates to `EffectiveTouchActionAtPointer`.
3. **`EffectiveTouchActionAtPointer(event, node_at_pointer)`** (lines 26–55): performs two layout/device checks that cannot be known at style time:
   - **Horizontal scroll check** (lines 33–42): if `kPanX` is set and `LayoutBox::HasHorizontallyScrollableAncestor(layout_object)` returns `true`, ORs back `TouchAction::kInternalPanXScrolls` (disabling swipe-to-move-cursor).
     - `LayoutBox::HasHorizontallyScrollableAncestor` ([`layout_box.cc#L1671-L1696`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/layout/layout_box.cc#L1671-L1696)) walks `layout_object->Parent()` (jumping across same-origin iframe boundaries via `GetDocument().LocalOwner()->GetLayoutObject()`), returns `true` on the first `LayoutBox` with `HasScrollableOverflowX()`, and **breaks early** if `OverscrollBehaviorX()` is neither `kAuto` nor `kChain` (scroll chaining stopped!).
   - **Stylus/full-pan check** (lines 47–52): if any `kPan` bit is set, and either the pointer is **not** `kPen`/`kEraser` *or* `(effective_touch_action & kPan) != kPan` (handwriting requires panning in all 4 directions), ORs back `TouchAction::kInternalNotWritable`.

---

## 10.2 Paint & Compositor Hit-Test Regions (`cc`)

### 10.2.1 Blink Paint: `HitTestData` → `TouchActionRect`

1. **`HitTestData`** ([`third_party/blink/renderer/platform/graphics/paint/hit_test_data.h#L16-L44`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/platform/graphics/paint/hit_test_data.h#L16-L44)):
   - `Vector<TouchActionRect> touch_action_rects` — `{gfx::Rect rect, TouchAction allowed_touch_action}`.
   - `Vector<gfx::Rect> wheel_event_rects`
   - `Vector<CompositorElementId> xr_regions` (Android only)
   - `gfx::Rect scroll_hit_test_rect` + `Member<const TransformPaintPropertyNode> scroll_translation` (`nullptr` marks a region where composited scroll is disallowed).
2. **`BoxFragmentPainter`** ([`third_party/blink/renderer/core/paint/box_fragment_painter.cc#L1042-L1047`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/paint/box_fragment_painter.cc#L1042-L1047), [`#L1634-L1638`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/paint/box_fragment_painter.cc#L1634-L1638)):
   - `ShouldRecordHitTestData` returns `!IsTableRow() && !IsTableSection()` (note: `box_painter.cc` no longer calls `RecordHitTestData`; LayoutNG's `BoxFragmentPainter` does).
   - Calls `ObjectPainter(layout_object).RecordHitTestData(paint_info, ToPixelSnappedRect(paint_rect), *background_client)`.
3. **`ObjectPainter::RecordHitTestData`** ([`third_party/blink/renderer/core/paint/object_painter.cc#L127-L190`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/paint/object_painter.cc#L127-L190)):
   - Skips if `paint_info.ShouldOmitCompositingInfo()` (printing / drag images) or **`Style().Visibility() != EVisibility::kVisible`**.
   - **Important**: Does **NOT** skip `pointer-events: none`! It still passes `layout_object_.EffectiveAllowedTouchAction()` (while passing `GetHitTestOpaqueness() == kTransparent` — see [§10.5.5](#1055-pointer-events-and-interaction-with-touch-action)).
   - `LayoutObject::EffectiveAllowedTouchAction()` ([`layout_object.h#L3069-L3074`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/layout/layout_object.h#L3069-L3074)):
     ```cpp
     TouchAction EffectiveAllowedTouchAction() const {
       if (InsideBlockingTouchEventHandler())
         return TouchAction::kNone;
       return Style().EffectiveTouchAction();
     }
     ```
     **Any non-passive (blocking) `touchstart` or `touchmove` listener forces the recorded compositor rect to `TouchAction::kNone`!** That unifies blocking touch handler hit-testing and CSS `touch-action` hit-testing into a single `cc::TouchActionRegion` data structure!
4. **`PaintController::RecordHitTestData` → `PaintChunker::AddHitTestDataToCurrentChunk`** ([`paint_controller.cc#L164-L179`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/platform/graphics/paint/paint_controller.cc#L164-L179), [`paint_chunker.cc#L155-L173`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/platform/graphics/paint/paint_chunker.cc#L155-L173)):
   - Only appends to `chunk.EnsureHitTestData().touch_action_rects` when `touch_action != TouchAction::kAuto`, skipping duplicates whose `rect` is already contained by the previous entry with identical `allowed_touch_action`.
5. **Commit to `cc::Layer`** — `LayerPropertiesUpdater::UpdateTouchActionRegion` ([`third_party/blink/renderer/platform/graphics/compositing/paint_chunks_to_cc_layer.cc#L1386-L1434`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/platform/graphics/compositing/paint_chunks_to_cc_layer.cc#L1386-L1434)):
   - Maps each `TouchActionRect::rect` into layer space via `chunk_to_layer_mapper_.MapVisualRect()`.
   - If `kPanX` is set, ORs `ShouldDisableCursorControl()` (`kInternalPanXScrolls` if any ancestor `ScrollPaintPropertyNode` before an `overscroll-behavior-x` barrier has `UserScrollableHorizontal() && ContainerRect().width() < ContentsRect().width()`).
   - Calls `touch_action_region_.Union(touch_action, rect)`.
   - Additionally, `UpdateScrollHitTestData` (line 1499–1502) and `UpdateForNonCompositedScrollbar` (line 1662–1672) union **`TouchAction::kNone`** (and `main_thread_scroll_hit_test_region_`) for non-composited scrollbars (`kScrollbarHitTest`) and resizers (`kResizerScrollHitTest`).

### 10.2.2 `cc::TouchActionRegion` Overlap Intersection

Source: [`cc/layers/touch_action_region.h#L15-L50`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/cc/layers/touch_action_region.h#L15-L50), [`cc/layers/touch_action_region.cc#L21-L54`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/cc/layers/touch_action_region.cc#L21-L54)

Backed by `base::flat_map<TouchAction, Region> map_`:
- `Union(TouchAction, const gfx::Rect&)` unions the rect into `map_[touch_action]`.
- `GetAllRegions()` returns the union of all `Region` values across `map_`.
- **`GetAllowedTouchAction(const gfx::Rect& touch_rect)`** computes the conservative **bitwise AND (`&=`)** across every `TouchAction` bucket whose `Region` intersects `touch_rect` (expanding zero-size points to at least `1×1`):

```cpp
// cc/layers/touch_action_region.cc:41-54
TouchAction TouchActionRegion::GetAllowedTouchAction(
    const gfx::Rect& touch_rect) const {
  TouchAction allowed_touch_action = TouchAction::kAuto;
  const gfx::Rect non_empty_touch_rect(
      touch_rect.origin(), gfx::Size(std::max(1, touch_rect.width()),
                                     std::max(1, touch_rect.height())));
  for (const auto& pair : map_) {
    if (!pair.second.Intersects(non_empty_touch_rect))
      continue;
    allowed_touch_action &= pair.first;
  }
  return allowed_touch_action;
}
```

> **Consequence**: Because `cc::TouchActionRegion` flattens paint-order Z-stacking within a single composited layer into a set of `TouchAction → Region` buckets, if a `touch-action: pan-x` element overlaps a `touch-action: pan-y` element on the **same composited layer**, the compositor conservatively computes `kPanX & kPanY = kNone` and defers scrolling to the main thread for an exact DOM hit-test — even if the top element completely covers the bottom element!

### 10.2.3 Compositor Thread Hit-Testing & `EventDisposition`

1. **`cc::LayerTreeImpl::FindLayerThatIsHitByPointInTouchHandlerRegion`** ([`cc/trees/layer_tree_impl.cc#L2850-L2898`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/cc/trees/layer_tree_impl.cc#L2850-L2898)): invokes `FindClosestMatchingLayer` with `FindTouchEventLayerFunctor` checking `layer->has_touch_action_regions()` and `PointHitsRegion(..., layer->GetAllTouchActionRegions(), layer)`.
2. **`cc::InputHandler::EventListenerTypeForTouchStartOrMoveAt`** ([`cc/input/input_handler.cc#L1004-L1060`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/cc/input/input_handler.cc#L1004-L1060)):
   - Scales `viewport_touch_rect` by `device_scale_factor()`.
   - If no layer matches → sets `*out_touch_action = TouchAction::kAuto` and returns `kNoHandler`.
   - Otherwise inverts `layer->ScreenSpaceTransform()` via `GetCheckedInverse()`, maps the quad via `MathUtil::MapQuad().BoundingBox()`, and calls `region.GetAllowedTouchAction(...)`.
   - Returns `kHandler` (or `kHandlerOnScrollingLayer` if `IsCurrentlyScrolling()` and the hit layer belongs to the scrolling subtree).
3. **`InputHandlerProxy::HitTestTouchEvent` & `HandleTouchStart`** ([`third_party/blink/renderer/platform/widget/input/input_handler_proxy.cc#L1472-L1662`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/platform/widget/input/input_handler_proxy.cc#L1472-L1662)):
   - For a single `kPen` pointer, inflates the hit-test rect by `handwriting_radius_` (`hit_test_radius * 2`) for stylus near-miss detection; for fingers (`kTouch`), `hit_test_radius = 0` (`1×1` rect at center point).
   - Iterates `touches[i]` (for `kTouchStart`, only `kStatePressed` points), intersecting `*allowed_touch_action &= touch_action`.
   - On the first point hitting a region (`event_listener_type != kNoHandler`):
     - If `touch_start_or_first_touch_move && *allowed_touch_action != TouchAction::kNone` → **`DID_NOT_HANDLE_NON_BLOCKING`**! (The browser ACK returns **immediately** from the compositor with `compositor_allowed_touch_action`, allowing compositor scrolling in allowed axes without blocking on main thread, while still forwarding the touch to main thread for authoritative `SetTouchActionFromMain`!)
     - Else (i.e., `TouchAction::kNone` — either CSS `touch-action: none`, overlap intersection `kNone`, or a **non-passive touch listener**!) → **`DID_NOT_HANDLE`** (blocks scrolling until main-thread ACK or timeout).
   - If no region was hit (`result == DROP_EVENT`), checks global `EventListenerClass::kTouchStartOrMove`: `kPassive` or `kBlockingAndPassive` → `DID_NOT_HANDLE_NON_BLOCKING`; `kBlocking` or `kNone` → `DROP_EVENT` (unless `kTouchEndOrCancel != kNone`, upgrading to `DID_NOT_HANDLE_NON_BLOCKING` at line 1634).
   - **Touch during active fling** (lines 1641–1654): if `in_inertial_scrolling_ && handling_gesture_on_impl_thread_ && is_touching_scrolling_layer`, overrides `allowed_touch_action = kAuto` and returns **`DID_NOT_HANDLE_NON_BLOCKING_DUE_TO_FLING`**.
   - **Single-touch scrollbar drag** (lines 1609–1618): if `allowed_touch_action != kNone && touches_length == 1` and `HandlePointerDown` returns `kScrollbarScroll`, returns **`DID_HANDLE`** directly on compositor thread.
   - Calls `client_->SetAllowedTouchAction(allowed_touch_action)` on every `touchstart` and first `touchmove` (`touch_start_or_first_touch_move`).

4. **All 6 `InputHandlerProxy::EventDisposition` values** ([`input_handler_proxy.h#L122-L161`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/platform/widget/input/input_handler_proxy.h#L122-L161)):
   - `DID_HANDLE` — consumed on compositor; ACKed immediately, not sent to main thread (used by `HandleGestureScrollBegin` for `kScrollOnImplThread` when viewport can scroll, and compositor scrollbar touch drag).
   - `DID_NOT_HANDLE` — blocking forward to main thread (wait for main-thread ACK).
   - `DID_NOT_HANDLE_NON_BLOCKING` — non-blocking forward to main thread (ACKed immediately from compositor; `cancelable = false` if non-blocking).
   - `DID_NOT_HANDLE_NON_BLOCKING_DUE_TO_FLING` — same as above for a touch interrupting an active impl-thread fling.
   - `DROP_EVENT` — not handled, no consumer on main thread; ACKed immediately as unconsumed.
   - `REQUIRES_MAIN_THREAD_HIT_TEST` — Scroll Unification only (`input_handler_proxy.cc:1267-1270`): `cc::InputHandler::ScrollBegin` hit a `main_thread_scroll_hit_test_region_` or failed reliable hit-test (`kFailedHitTest` / `kMainThreadScrollHitTestRegion` at `cc/input/input_handler.cc:1878-1894`), so `GestureScrollBegin` awaits a Blink hit-test to supply an `ElementId` and is then reinjected to `cc::InputHandler`.

### 10.2.4 Three-Tier Touch Action Model: Authoritative vs Active vs Speculative

In `components/input/touch_action_filter.h#L150-L160` and `components/input/input_router_impl.cc#L416-L461, #L899-L911`:

| Field on `TouchActionFilter` | Type | Source & IPC Channel | Lifecycle / Reset | Role |
| --- | --- | --- | --- | --- |
| **`compositor_allowed_touch_action_`** *(formerly `whitelisted_touch_action_`)* | `cc::TouchAction` (init `kAuto`) | Compositor thread ACK (`TouchActionOptionalPtr` piggybacked on `TouchEventHandled` ACK → `OnSetCompositorAllowedTouchAction`) | Reset to `kAuto` in `ResetTouchAction()` when `num_of_active_touches_ <= 0`. **Not** reset on `GestureScrollEnd` (avoids clobbering a new touch's ACK during fling cancel, line 170). | **Speculative lower bound** of guaranteed-allowed actions. If a gesture *is* permitted by this bitmask, it starts immediately without waiting for main thread! If *not* permitted (and `active_touch_action_` is empty), the gesture is **`kDelayed`** (buffered in `GestureEventQueue`), **never dropped**! |
| **`allowed_touch_action_`** | `std::optional<cc::TouchAction>` | Main thread Blink (`ChromeClient::SetTouchAction` → separate Mojo channel → `InputRouterImpl::SetTouchActionFromMain` → `OnSetTouchAction`) | `std::nullopt` after `ResetTouchAction()` when `has_touch_event_handler_ == true` (or `kAuto` when `false`). Intersected via `&` across concurrent pointers. | **Authoritative** main-thread touch action for the current touch sequence. When received, `InputRouterImpl::SetTouchActionFromMain` also stops the touch ACK timeout monitor and flushes deferred gesture events (`ProcessDeferredGestureEventQueue()`). |
| **`active_touch_action_`** | `std::optional<cc::TouchAction>` | Copied from `allowed_touch_action_` on `kGestureTapDown`, `kGestureScrollBegin` (if no sequence), and `OnSetTouchAction` | **Persists** after `allowed_touch_action_` resets at `touchend`, so an in-progress gesture sequence (e.g., fling) keeps its touch action until `GestureScrollEnd`. | The authoritative value actually consulted by `FilterGestureEvent`. When `active_touch_action_.has_value()` is `true`, disallowed gestures are **`kFiltered`** (dropped); when `false`, `compositor_allowed_touch_action_` is consulted and disallowed gestures are **`kDelayed`**. |

*(Note `InputRouterImpl::OnSetCompositorAllowedTouchAction`, line 454: if `touch_action == cc::TouchAction::kAuto`, it immediately flushes the deferred gesture queue!)*

---

## 10.3 `components/input/touch_action_filter.cc` — Filtering, Multi-Touch & Direction Check

Source: [`components/input/touch_action_filter.h`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touch_action_filter.h) and [`components/input/touch_action_filter.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touch_action_filter.cc).

Non-touchscreen gesture events (`SourceDevice() != WebGestureDevice::kTouchscreen`) immediately bypass filtering and return `FilterGestureEventResult::kAllowed` (lines 64–65). If `has_deferred_events_` is already `true`, all subsequent touchscreen gesture events return `kDelayed` to preserve FIFO ordering (lines 67–70).

### 10.3.1 Multi-Touch Intersection Algorithm

Both the authoritative main-thread path (`OnSetTouchAction`, lines 303–333) and the speculative compositor path (`OnSetCompositorAllowedTouchAction`, lines 370–379) use **order-independent, monotonically subtractive bitwise AND (`&`)**:

```cpp
// components/input/touch_action_filter.cc:322-332
allowed_touch_action_ =
    allowed_touch_action_.value_or(cc::TouchAction::kAuto) & touch_action;

// Accessibility "force enable zoom" always permits pinch-zoom EXCEPT for touch-action: none.
if (force_enable_zoom_ && allowed_touch_action_ != cc::TouchAction::kNone) {
  allowed_touch_action_ =
      allowed_touch_action_.value() | cc::TouchAction::kPinchZoom;
}
active_touch_action_ = allowed_touch_action_;
has_deferred_events_ = false;
```

```cpp
// components/input/touch_action_filter.cc:377-378
compositor_allowed_touch_action_ =
    compositor_allowed_touch_action_ & allowed_touch_action;
```

*(Minor upstream bug noticed at line 374: the `TRACE_EVENT2` call logs `allowed_touch_action` for both `"action"` and `"current"` instead of `compositor_allowed_touch_action_`.)*

**Key consequences for multi-touch**:
- Finger 1 on `pan-x` (`0xC3` incl. internal bits) + Finger 2 on `pan-y` (`0x8C`) → `0xC3 & 0x8C = 0x80` (`kNone` for all web-visible pan/zoom bits!).
- **Lifting Finger 1 does NOT restore Finger 2's permissions!** `ReportAndResetTouchAction()` (lines 347–352) calls `ResetTouchAction()` **only when `num_of_active_touches_ <= 0`** (i.e., after *all* fingers lift).
- **`force_enable_zoom_` quirk**: On `touch-action: pan-x`, `force_enable_zoom_` ORs in `kPinchZoom`. On `touch-action: none`, it does **not**. However, if Finger 1 is on `pan-x` and Finger 2 is on `pan-y`, the internal bit `kInternalNotWritable` (`0x80`) may remain set (Wait: `0xC3 & 0x8C = 0x80 != kNone`!), whereas for `touch-action: none` (`0x00`), `allowed_touch_action_ == kNone` exactly.
- **`GestureScrollBegin` with 2+ fingers** (`ShouldSuppressScrolling`, lines 391–397):
  ```cpp
  if (gesture_event.data.scroll_begin.pointer_count >= 2) {
    // crbug.com/632525: 2+ finger scroll begin is treated like pinch-zoom.
    return (touch_action & cc::TouchAction::kPinchZoom) == cc::TouchAction::kNone;
  }
  ```
  So `touch-action: pan-x pan-y` (no `pinch-zoom`) **blocks two-finger scrolling**!

### 10.3.2 Exact Physical Direction Check (`ShouldSuppressScrolling`)

Source: [`components/input/touch_action_filter.cc#L381-L444`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touch_action_filter.cc#L381-L444)

```cpp
// components/input/touch_action_filter.cc:399-443
const float& deltaXHint = gesture_event.data.scroll_begin.delta_x_hint;
const float& deltaYHint = gesture_event.data.scroll_begin.delta_y_hint;
if (deltaXHint == 0.0 && deltaYHint == 0.0)
  return false;

const float absDeltaXHint = fabs(deltaXHint);
const float absDeltaYHint = fabs(deltaYHint);

// Defer stylus scroll until main-thread touch-action confirms writability.
if ((gesture_event.primary_pointer_type == PointerType::kPen ||
     gesture_event.primary_pointer_type == PointerType::kEraser) &&
    !is_active_touch_action &&
    (touch_action & cc::TouchAction::kInternalNotWritable) !=
        cc::TouchAction::kInternalNotWritable)
  return true;

cc::TouchAction minimal_conforming_touch_action = cc::TouchAction::kNone;
if (absDeltaXHint > absDeltaYHint) {
  // Defer horizontal gesture if compositor-only action might allow cursor control.
  if (!is_active_touch_action &&
      (touch_action & cc::TouchAction::kInternalPanXScrolls) !=
          cc::TouchAction::kInternalPanXScrolls)
    return true;

  if (deltaXHint > 0)
    minimal_conforming_touch_action |= cc::TouchAction::kPanLeft;
  else if (deltaXHint < 0)
    minimal_conforming_touch_action |= cc::TouchAction::kPanRight;
} else {
  if (deltaYHint > 0)
    minimal_conforming_touch_action |= cc::TouchAction::kPanUp;
  else if (deltaYHint < 0)
    minimal_conforming_touch_action |= cc::TouchAction::kPanDown;
}
return (touch_action & minimal_conforming_touch_action) == cc::TouchAction::kNone;
```

| Finger Movement (Physical Screen) | `delta_*_hint` Sign | Required `cc::TouchAction` Bit | Content Effect |
| --- | --- | --- | --- |
| Finger drags **RIGHT** (→) | `delta_x_hint > 0` | **`kPanLeft`** (`0x1`) | Pulls content from the **left** into view (viewport pans left) |
| Finger drags **LEFT** (←) | `delta_x_hint < 0` | **`kPanRight`** (`0x2`) | Pulls content from the **right** into view (viewport pans right) |
| Finger drags **DOWN** (↓) | `delta_y_hint > 0` | **`kPanUp`** (`0x4`) | Pulls content from **above** into view (viewport pans up) |
| Finger drags **UP** (↑) | `delta_y_hint < 0` | **`kPanDown`** (`0x8`) | Pulls content from **below** into view (viewport pans down) |
| Exact 45° diagonal (`\|dx\| == \|dy\|`) | non-zero | **Vertical branch** (`else`) | Strict `>` gives vertical tie-break priority |

- **100% physical, NOT logical**: `TouchActionFilter` runs in the browser/Viz process (`//components/input`) and has **no knowledge of `direction: rtl` or `writing-mode`**. `pan-left` always maps to `delta_x_hint > 0` (finger moving right).
- **Perpendicular axis zeroing during `kGestureScrollUpdate`** (lines 24–32, 130–162):
  - `IsYAxisActionDisallowed(action)` = has any `kPanX` bit AND zero `kPanY` bits → zeros `delta_y` (or returns `kDelayed` if `!active_touch_action_.has_value() && delta_y != 0`).
  - `IsXAxisActionDisallowed(action)` = has any `kPanY` bit AND zero `kPanX` bits → zeros `delta_x` (or returns `kDelayed` if `!active_touch_action_.has_value() && delta_x != 0`).
  - Note: Once a single-axis scroll is permitted at `GestureScrollBegin` (e.g., `pan-left` allowed when starting right), **reversing direction mid-gesture is NOT blocked by `TouchActionFilter`** — direction bits are only tested on `GestureScrollBegin`, whereas `GestureScrollUpdate` only strips the *perpendicular* axis!

### 10.3.3 Double-Tap Zoom Suppression & 300ms Delay Elimination

Source: [`components/input/touch_action_filter.cc#L195-L241`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touch_action_filter.cc#L195-L241)

- Only `touch-action: auto` has `kDoubleTapZoom` (`0x20`) set. **Every** non-`auto` value (`manipulation`, `none`, `pan-x`, `pan-y`, `pinch-zoom`, `pan-left`, etc.) clears `kDoubleTapZoom`!
- On **`kGestureTapUnconfirmed`**:
  - Sets `allow_current_double_tap_event_ = (touch_action & kDoubleTapZoom) != kNone`.
  - If `false`: **mutates the event in place** to `kGestureTap` immediately (eliminating the double-tap disambiguation delay), calls `client_->OnUnconfirmedTapConvertedToTap()`, and sets `drop_current_tap_ending_event_ = true`.
- The subsequent delayed `kGestureTap` or `kGestureTapCancel` sees `drop_current_tap_ending_event_ == true`, clears the flag, and returns `kFiltered`.
- On **`kGestureDoubleTap`**: if `!allow_current_double_tap_event_`, rewrites type to **`kGestureTap` with `tap_count = 2`** so Blink still synthesizes a DOM `dblclick` event! (An upstream `TODO(mustaq)` referencing `crbug.com/874474#c47` notes this produces `GestureTapCancel` → `GestureTap`.)

### 10.3.4 Clarification: `kInternalPanXScrolls` vs Overscroll History Navigation

> **Common misconception corrected**: `kInternalPanXScrolls` (`0x40`) does **NOT** control browser back/forward overscroll history navigation!

- **`kInternalPanXScrolls`** exists exclusively for Android's **swipe-to-move-cursor** text-editing feature (`cc/input/touch_action.h:35-41`, `touch_action_filter.cc:34-50`): when `pointer_count == 1`, `|delta_x_hint| > |delta_y_hint|`, `allow_cursor_control_` is `true` (cleared on `kGestureLongPress` or double-press when `TouchTextEditingRedesign` is enabled), `kPanX` is set, and `kInternalPanXScrolls` is **cleared**, `SetCursorControlIfNecessary` sets `event->data.scroll_begin.cursor_control = true`.
- **Overscroll history navigation (back/forward swipe)** is instead suppressed by two separate mechanisms:
  1. `touch-action` without `kPanLeft` (blocks rightward swipe → back in LTR) or `kPanRight` (blocks leftward swipe → forward in LTR) causes `TouchActionFilter` to filter `GestureScrollBegin`, so no scroll/overscroll deltas are ever sent to the overscroll controller.
  2. `overscroll-behavior-x: contain | none` (`!behavior.PropagatesXScroll()`), checked in `ui/android/overscroll_refresh.cc:144` (Android) and `content/browser/web_contents/aura/gesture_nav_simple.cc:476` (Desktop Aura) — see [§10.5.1](#1051-overscroll-behavior).

### 10.3.5 `ReportAndResetTouchAction` & `ResetTouchAction`

- `ReportAndResetTouchAction()` (`touch_action_filter.cc:347-352`) checks `if (num_of_active_touches_ <= 0)`, calls `ResetTouchAction()`, and resets `allow_cursor_control_ = true` (the legacy UMA mismatch logging described in the header comment has been removed).
- `ResetTouchAction()` (`touch_action_filter.cc:354-368`): if `has_touch_event_handler_` is `true`, calls `allowed_touch_action_.reset()` (`std::nullopt`) and sets `compositor_allowed_touch_action_ = kAuto`; if `false`, calls `SetTouchAction(kAuto)` (setting all three fields to `kAuto`). Note `has_touch_event_handler_` is also `true` whenever *any* element has non-`auto` `EffectiveTouchAction` (via `EventHandlerRegistry::kTouchAction`).

---

## 10.4 Blink Event Dispatch & Pointer Capture C++ Internals

### 10.4.1 `PointerEventManager` (`third_party/blink/renderer/core/input/pointer_event_manager.cc`)

Source: [`third_party/blink/renderer/core/input/pointer_event_manager.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/pointer_event_manager.cc) (1,584 lines).

#### Non-Hovering Touch/Stylus Flow (`HandlePointerEvent`, lines 707–884)

1. **`kPointerRawUpdate` branch** (lines 711–776):
   - Fast-exits with `kHandledSystem` if `!HasEventHandlers(EventHandlerRegistry::kPointerRawUpdateEvent)`.
   - **Secure-context gate** (lines 717–727): checks `domWindow()->IsSecureContext()`. If insecure, counts `WebFeature::kPointerRawUpdateEventsInInsecureContext` and drops the event when `RuntimeEnabledFeatures::PointerRawUpdateOnlyInSecureContextEnabled()` — which has **`status: "stable"`** ([`runtime_enabled_features.json5#L5546-L5548`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/platform/runtime_enabled_features.json5#L5546-L5548)). Same gate applies to chorded-button `pointerrawupdate` inside `SendMousePointerEvent` (lines 1175–1198).
   - Creates `PointerEvent` **before** filtering `kRelativeMotionEvent` (warp events during pointer lock) so `SetLastPosition()` still updates (`crbug.com/1066544`).
2. **`kPointerCausedUaAction` branch** (lines 778–781) → `HandlePointerInterruption()` (lines 380–448):
   - For mouse: creates `pointercancel` for `kMouseId`.
   - For non-mouse (touch/pen): if `!non_hovering_pointers_canceled_`, fetches **all** non-hovering pointer IDs (`GetPointerIdsOfNonHoveringPointers()`, sorted ascending), creates a synthetic `pointercancel` for **every** active touch pointer via `CreatePointerCancelEvent` (zeroed coords!), sets `non_hovering_pointers_canceled_ = true`, dispatches `pointercancel`, calls `ReleasePointerCapture`, dispatches `lostpointercapture` + `pointerout`/`pointerleave` via `ProcessCaptureAndPositionOfPointerEvent(pointer_event, nullptr)`, and calls `RemovePointer`.
   - `non_hovering_pointers_canceled_` resets on the next non-hovering event when `!IsAnyTouchActive()` (lines 860–862).
3. **Touch Adjustment** (`ShouldAdjustPointerEvent` / `AdjustPointerEvent`, lines 450–553, 786–787): runs only on **primary `kPointerDown`** for `kTouch` (clickable target adjustment, cached for gestures) or `kPen`/`kEraser` (stylus writable adjustment using `handwriting_radius_ * (device_scale_factor / page_scale_factor)`, not cached).
4. **Target Computation** (`ComputePointerEventTarget`, lines 576–613):
   - Performs `HitTestResultAtLocation` **only** when `kPointerDown` OR `!pending_pointer_capture_target_.Contains(pointer_id)`.
   - When captured (`pending_pointer_capture_target_` contains `pointer_id`), **skips DOM hit-testing completely** and routes directly to the captured element!
5. **Recently-moved iframe discard** (lines 800–832): anti-clickjacking protection sends synthetic `pointercancel` + `touchcancel`.
6. **Scrollbar & Resizer Touch Drag** (lines 839–843, 886–964): on `kPointerDown` over a scrollbar or resize control, intercepts the stream, sends `ChromeClient::SetTouchAction(frame_, TouchAction::kNone)`, and returns `kHandledSuppressed`.
7. **User Activation** (lines 852–858): notifies transient user activation on **`kPointerUp`** only if `!non_hovering_pointers_canceled_` (so scrolling never grants activation).
8. **Authoritative `touch-action` IPC** (lines 864–875): calls `EffectiveTouchActionAtPointerDown(event, pointerdown_node)` and `touch_event_manager_->UpdateTouchAttributeMapsForPointerDown(...)` **before** firing `pointerdown`!
9. **Dispatch `PointerEvent` then buffer `TouchEvent`** (lines 877–881):
   - `DispatchTouchPointerEvent` → `SendTouchPointerEvent` (`pointerover` → `pointerenter` → `pointerdown`).
   - `touch_event_manager_->HandleTouchPoint` (dispatched when `FlushEvents()` runs right after).

#### Implicit Touch Capture vs `Element::setPointerCapture`

Source: [`pointer_event_manager.cc#L659-L700`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/pointer_event_manager.cc#L659-L700), [`element.cc#L10659-L10700`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/dom/element.cc#L10659-L10700)

```cpp
// pointer_event_manager.cc:666-682
target = ProcessCaptureAndPositionOfPointerEvent(pointer_event, target);

// Setting the implicit capture for touch
if (pointer_event->type() == event_type_names::kPointerdown) {
  SetPointerCapture(pointer_event->pointerId(), target);
}

WebInputEventResult result = DispatchPointerEvent(target, pointer_event);
```

- **Blink literally sets implicit pointer capture for touch by calling `SetPointerCapture(pointerId, target)` BEFORE dispatching `pointerdown`!**
- `SetPointerCapture` (lines 1446–1453) requires `pointer_event_factory_->IsActiveButtonsState(pointer_id)` (silently returns `false` if not active) and inserts into **`pending_pointer_capture_target_`**.
- `HasPointerCapture` (lines 1475–1479) checks **`pending_pointer_capture_target_`** — so inside a touch `pointerdown` listener, `e.target.hasPointerCapture(e.pointerId)` is **already `true`**!
- Inside that `pointerdown` listener, JS can call `e.target.releasePointerCapture(e.pointerId)` (to opt out and receive hit-tested `pointerover`/`pointermove` on other elements!) or `otherEl.setPointerCapture(e.pointerId)` (to redirect before `gotpointercapture` ever fires!).
- `gotpointercapture` fires on the **next** pointer event inside `ProcessPendingPointerCapture` (unless released during `pointerdown`).
- On `pointerup` or `pointercancel` (lines 683–697): calls `ReleasePointerCapture(pointerId)`; if `!hovering`, immediately calls `ProcessCaptureAndPositionOfPointerEvent(pointer_event, nullptr)` (firing `lostpointercapture`, `pointerout`, `pointerleave`) and `RemovePointer(pointer_event)`.
- **JS `Element::setPointerCapture` / `releasePointerCapture` exceptions** (`element.cc:10659-10694`):
  - Throws **`NotFoundError`** if `!IsPointerEventActive(pointer_id)`.
  - `setPointerCapture` throws **`InvalidStateError`** if `!isConnected()` OR if **Pointer Lock is active** (`GetPointerLockController().GetElement() != nullptr`).
  - `releasePointerCapture` only releases if `HasPointerCapture(pointer_id, target)` (i.e., `target` is in `pending_pointer_capture_target_`, `crbug.com/614481`).

#### `ProcessPendingPointerCapture` & DOM Detach Edge Cases

Source: [`pointer_event_manager.cc#L1375-L1444`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/pointer_event_manager.cc#L1375-L1444)

```cpp
// pointer_event_manager.cc:1422-1429 & 1441-1444
void PointerEventManager::RemoveTargetFromPointerCapturingMapping(
    PointerCapturingMap& map, const Element* target) {
  // Linear scan; no reverse Element -> PointerId map maintained.
  map.erase_if([target](const auto& entry) { return entry.value == target; });
}

void PointerEventManager::ElementRemoved(Element* target) {
  // Erases ONLY from pending_pointer_capture_target_ — NOT pointer_capture_target_!
  RemoveTargetFromPointerCapturingMapping(pending_pointer_capture_target_, target);
}
```

Because `ElementRemoved` clears only `pending_pointer_capture_target_`, on the next pointer event `GetPointerCaptureState` detects `pointer_capture_target != pending_pointer_capture_target`:
1. If `pointer_capture_target` is disconnected (`!isConnected()`), **`lostpointercapture` is re-targeted to `pointer_capture_target->ownerDocument()`** (lines 1392–1399) — note: listening only on the detached element will **miss** `lostpointercapture`!
2. If `pending_pointer_capture_target` is connected, calls `SetElementUnderPointer`, dispatches `gotpointercapture`, and **re-checks `isConnected()`** (line 1409): if the `gotpointercapture` handler detached the element, Blink skips inserting into `pointer_capture_target_` and immediately dispatches `lostpointercapture` on `ownerDocument()` (lines 1412–1418)!

#### Compatibility Mouse Event Suppression (`SendMousePointerEvent` vs Touch)

There is no `IsPreventingMouseEvent` method:
- **Mouse / hovering stylus** (`SendMousePointerEvent`, lines 1113–1335): canceling primary `pointerdown` sets `prevent_mouse_event_for_pointer_type_[type_idx] = true` (lines 1203–1208). Cleared on `pointerup`/`pointercancel` (lines 1254–1257), on `pointermove` with `buttons == 0` (released outside page, lines 1151–1161), and on `SendMouseAndPointerBoundaryEvents` with `buttons == 0` (lines 265–268; `TODO(crbug/545647)`). Notice `SendMousePointerEvent` also re-hit-tests on `pointerup` when releasing pointer capture (lines 1266–1274) and passes `captured_click_target` to `DispatchMouseClickIfNeeded` (lines 1244–1248, 1289–1294).
- **Touch** (`DispatchTouchPointerEvent`, lines 648–654; `PrimaryPointerdownCanceled`, lines 1521–1535): canceling primary `pointerdown` pushes `web_pointer_event.unique_touch_event_id` onto `touch_ids_for_canceled_pointerdowns_`. Later, `GestureManager` (`gesture_manager.cc:202`) queries `PrimaryPointerdownCanceled(id)` to suppress compatibility mouse events synthesized from `GestureTap` / `GestureLongPress`.

---

### 10.4.2 `PointerEventFactory` (`third_party/blink/renderer/core/events/pointer_event_factory.cc`)

Source: [`pointer_event_factory.h`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/pointer_event_factory.h) and [`pointer_event_factory.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/pointer_event_factory.cc) (882 lines).

| Constant / Field | Value / Behavior | Line |
| --- | --- | --- |
| `kReservedNonPointerId` | `-1` | `pointer_event_factory.cc:231` |
| `kInvalidId` | `0` | `pointer_event_factory.cc:232` |
| `kMouseId` | `1` (MS Edge compat; inserted in `Clear()`, **never removed**) | `pointer_event_factory.cc:235, 554-558, 611` |
| `current_id_` | Initialized to `kMouseId + 1` (`2`); monotonically incremented (`current_id_++`) with **no overflow handling** | `pointer_event_factory.cc:560, 777-780` |
| `kRemovedPointersCapacity` | `10` — ring-style vector `recently_removed_pointers_` preserving removed touch attributes for async `click` `pointerId`/target lookup | `pointer_event_factory.h:252-254`, `.cc:740-749, 844-860` |
| `current_device_id_` | Per-document monotonic `persistentDeviceId` starting at `1` (browser `-1` maps to `0`) for session-isolated device IDs | `pointer_event_factory.cc:751-775` |
| `GetPointerEventPressure` | `!buttons` → **`0.0f`**; `std::isnan(force)` → **`0.5f`**; else `force` | `pointer_event_factory.cc:65-73` |
| `width` / `height` | Default `1` (`PointerEventInit`); **explicitly reset to default `1` on `pointerup`** even if hardware reports size (`w3c/pointerevents#225`) | `pointer_event_factory.cc:112-126` |
| `pointerType` for `kEraser` | Remapped to **`"pen"`**; if `buttons != 0`, sets `Buttons::kEraser` (`32`) and clears `Buttons::kLeft` (`1`); `Button::kLeft` → `Button::kEraser` (`5`) | `pointer_event_factory.cc:154-157, 261-267, 327-331` |
| Non-hovering `buttons` | Assumes `kNoButton` (`0`) for up/cancel, `kLeft` (`1`) otherwise (`TODO(crbug.com/816504)` notes limitation for non-hovering stylus side buttons) | `pointer_event_factory.cc:247-257` |
| Chorded buttons | `kPointerDown` when another button is already held, or `kPointerUp` while another button remains held, converts `type` to **`pointermove`** | `pointer_event_factory.cc:334-341` |
| Coalesced & Predicted events | `CreateEventSequence` sets `cancelable: false, bubbles: false, isTrusted: true`, computes incremental `movementX/Y` using `base::saturated_cast<int>` screen coords. **Coalesced**: populated on `pointermove` & `pointerrawupdate`. **Predicted**: populated **only on `pointermove`**. | `pointer_event_factory.cc:88-105, 162-229, 360-372` |
| `SetEventSpecificFields` | `bubbles` & `composed` = `false` only for `pointerenter`/`pointerleave`. `cancelable` = `false` for `pointerenter`, `pointerleave`, `pointercancel`, `pointerrawupdate`, `gotpointercapture`, `lostpointercapture`. `detail = 0`. | `pointer_event_factory.cc:287-302` |

#### Critical Trap: `CreatePointerCancelEvent` Emits Zeroed Coordinates!

Source: [`pointer_event_factory.cc#L429-L452`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/pointer_event_factory.cc#L429-L452)

```cpp
PointerEvent* PointerEventFactory::CreatePointerCancelEvent(
    const int pointer_id,
    base::TimeTicks platfrom_time_stamp,  // (upstream typo)
    const int32_t device_id) {
  ...
  PointerEventInit* pointer_event_init = PointerEventInit::Create();
  pointer_event_init->setPointerId(pointer_id);
  pointer_event_init->setPointerType(PointerTypeNameForWebPointPointerType(
      attributes->incoming_id.GetPointerType()));
  pointer_event_init->setIsPrimary(IsPrimary(pointer_id));
  SetEventSpecificFields(pointer_event_init, event_type_names::kPointercancel);
  pointer_event_init->setPersistentDeviceId(device_id);
  return PointerEvent::Create(event_type_names::kPointercancel,
                              pointer_event_init, platfrom_time_stamp);
}
```

When Blink synthesizes `pointercancel` (e.g., on `kPointerCausedUaAction` when browser scroll takes over, or on recently-moved iframe discard), **no coordinates are populated**: `clientX = 0, clientY = 0, screenX = 0, screenY = 0, pageX = 0, pageY = 0, button = 0, buttons = 0, pressure = 0, width = 1, height = 1, view = null`. Gesture libraries **must never** update pointer coordinates or compute velocity/deltas from `pointercancel`!

---

### 10.4.3 `TouchEventManager` & `TouchEvent`

Source: [`third_party/blink/renderer/core/input/touch_event_manager.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/touch_event_manager.cc) (727 lines), [`third_party/blink/renderer/core/events/touch_event.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/touch_event.cc) (193 lines).

- **Document & target locking on `touchstart`** (`GetTouchPointerNode` lines 501–532, `UpdateTouchAttributeMapsForPointerDown` lines 534–578):
  - First finger locks `touch_sequence_document_ = &(touch_node->GetDocument())` so multi-touch never leaks `Node` references across documents (`crbug.com/394339`). If a subsequent finger lands in another same-origin frame, Blink re-hit-tests within `touch_sequence_document_` (retargeting text nodes to `FlatTreeTraversal::Parent(*node)`).
  - Locks `attributes->target_ = touch_node` for the lifetime of that touch ID (no hit-test on `touchmove`/`touchend`). If a `PseudoElement` target is removed, `HandlePseudoElementRemoval` (lines 679–687) reparents it to `ParentOrShadowHostElement()`.
  - Sends `ChromeClient::SetTouchAction(frame_, effective_touch_action)` immediately — **unless** Permissions Policy `vertical-scroll` is active and a blocking touch handler exists on the ancestor path, in which case `delayed_effective_touch_action_` defers the IPC until `EnsureVerticalScrollIsPossible` (lines 700–724), which masks `*delayed_effective_touch_action_ &= TouchAction::kPanY` if `preventDefault()` was called and suppresses `kHandledApplication` to `kNotHandled`!
  - Intersects `current_touch_action_ &= effective_touch_action` for `TouchEvent::preventDefault()` warning suppression.
- **Accumulation & Flush** (`HandleTouchPoint` lines 580–627, `FlushEvents` lines 629–663):
  - `HandleTouchPoint` updates `touch_attribute_map_[event.id]` with `event`, `coalesced_events`, and `stale_ = false`.
  - `FlushEvents` skips dispatch entirely if `!HasTouchHandlers(registry)`. After dispatch, removes `kPointerUp`/`kPointerCancel` points, marks remaining points `stale_ = true` (zeroing `movement_x/y` and clearing `coalesced_events_`), and calls `AllTouchesReleasedCleanup()` when `touch_attribute_map_` becomes empty.
- **TouchList Construction** (`DispatchTouchEventFromAccumulatdTouchPoints` — note upstream typo `Accumulatd`!, lines 348–499):
  - Iterates touch IDs sorted ascending (`std::sort`).
  - `touches` and `targetTouches` include **only** points still on screen (`!= kPointerUp && != kPointerCancel`).
  - `changedTouches` includes **only** points with `!stale_ && known_target`, grouped by pointer event type (`kPointerDown`/`Move`/`Up`/`Cancel`).
  - If a touch point's original target moved to a different document (or missed its `touchstart`), `CreateDomTouch` sets `known_target = false` and assigns `touch_sequence_document_` as `Touch::target` (so `touches.length` stays accurate without dispatching an event for it).
  - **Slop suppression** (lines 371–385, 493–496): if a single-finger `touchstart` returns `kNotHandled` (not `preventDefault()`ed), `suppressing_touchmoves_within_slop_ = true` returns `kHandledSuppressed` for subsequent single-finger `touchmove`s until `moved_beyond_slop_region` is `true`, a second finger lands, or a finger ends/cancels!
- **Non-cancelable `touchmove` handling** (`touch_event.cc:76-77, 110-177`):
  - `TouchEvent::cancelable()` is driven directly by `WebTouchEvent::IsCancelable()` (`dispatch_type == kBlocking`).
  - Calling `preventDefault()` on a trusted `TouchEvent` emits DevTools/Reporting API `Intervention::GenerateReport`:
    - `IgnoredEventCancel` when `!cancelable()` inside a non-passive listener (e.g., scroll already active so `PassthroughTouchEventQueue` switched to `kEventNonBlocking`).
    - `PreventDefaultPassive` when `HandlingPassive() == kPassiveForcedDocumentLevel` — **ONLY when `current_touch_action_ == TouchAction::kAuto`!** Setting any non-`auto` `touch-action` silences this intervention warning so cross-browser libraries can call `preventDefault()` safely.

---

### 10.4.4 `PassthroughTouchEventQueue` & `TouchTimeoutHandler`

Source: [`components/input/passthrough_touch_event_queue.h`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/passthrough_touch_event_queue.h), [`passthrough_touch_event_queue.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/passthrough_touch_event_queue.cc), [`touch_timeout_handler.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touch_timeout_handler.cc), [`input_router_config_helper.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/input_router_config_helper.cc).

- **Default ACK Timeout Constants** (`passthrough_touch_event_queue.h:83-91`, `input_router_config_helper.cc:20-25`):
  - `desktop_touch_ack_timeout_delay = base::Milliseconds(200)` — **desktop sites** (not mobile-optimized, e.g., no mobile viewport meta) get the **shorter** 200ms timeout!
  - `mobile_touch_ack_timeout_delay = base::Milliseconds(1000)` — **mobile-optimized sites** get the **longer** 1000ms timeout!
  - `touch_ack_timeout_supported`: **`true` ONLY on `#if BUILDFLAG(IS_ANDROID)`**, `false` on all desktop platforms ("For historical reasons only Android enables the touch ack timeout").
- **Which events arm the timer** (`ShouldTouchTriggerTimeout`, `touch_timeout_handler.cc:26-30`):
  - Only `kTouchStart` or `kTouchMove` with `dispatch_type == DispatchType::kBlocking`.
  - If an ACK returns `kConsumed`, `enabled_for_current_sequence_ = false` disables the timeout for the rest of that touch sequence (lines 89–90) — preventing slow custom-JS drag handlers from getting canceled mid-drag after consuming `touchstart`!
- **`TouchTimeoutHandler` State Machine** (`touch_timeout_handler.cc:80-191`):
  ```mermaid
  stateDiagram-v2
    [*] --> PENDING_ACK_NONE
    PENDING_ACK_NONE --> PENDING_ACK_ORIGINAL_EVENT : OnTimeOut()\n→ FlushQueue() (drop remaining touches,\nflush deferred gestures, ACK pending as kNoConsumerExists)
    PENDING_ACK_ORIGINAL_EVENT --> PENDING_ACK_CANCEL_EVENT : Late ACK arrives &\nAckedTimeoutEventRequiresCancel()\n→ SendTouchCancelEventForTouchEvent()
    PENDING_ACK_ORIGINAL_EVENT --> PENDING_ACK_NONE : Late ACK is kNoConsumerExists\non initial touchstart (no cancel needed)
    PENDING_ACK_CANCEL_EVENT --> PENDING_ACK_NONE : Cancel ACK arrives
  ```
  - While `pending_ack_state_ != PENDING_ACK_NONE`, **`FilterEvent()` unconditionally returns `true`** (lines 117–127) — dropping all new touches (even **new** touch sequences!) until the unresponsive renderer catches up and ACKs both the timed-out event and its synthetic `kTouchCancel`!
- **Transition to async touches when scroll begins** (`PrependTouchScrollNotification`, `passthrough_touch_event_queue.cc:128-146`, `337-339`):
  - Sets `send_touch_events_async_ = true`, locally ACKs pending in-flight `kTouchMove`s as `kIgnored`, and injects a synthetic `kTouchScrollStarted` (`kEventNonBlocking`).
  - While `send_touch_events_async_` is `true`, all touches **except `kTouchStart`** are marked `kEventNonBlocking` (`cancelable = false`)! `kTouchStart` stays blocking so adding a second finger mid-scroll can still transition into JS pinch handling!
  - `send_touch_events_async_` resets to `false` on `kGestureScrollEnd` or if a `kTouchStart` returns `kConsumed` (lines 205–206, 517–518).
- **Stationary pointer dedup** (`HasPointChanged`, lines 33–46, 357–371, 478–510): rewrites unchanged pointers in `kTouchMove` to `kStateStationary` and filters out `kTouchMove` events where zero pointers changed position, radius, rotation, force, or tilt.

---

## 10.5 Related CSS Properties in Blink Source

### 10.5.1 `overscroll-behavior`

Sources: [`cc/input/overscroll_behavior.h`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/cc/input/overscroll_behavior.h), [`css_properties.json5#L5126-L5177`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/css_properties.json5#L5126-L5177), [`paint_property_tree_builder.cc#L3782-L3797`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/paint/paint_property_tree_builder.cc#L3782-L3797), [`paint_layer_scrollable_area.cc#L2507-L2531`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/paint/paint_layer_scrollable_area.cc#L2507-L2531), [`cc/input/input_handler.cc#L502-L527, #L2352-L2426`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/cc/input/input_handler.cc#L2352-L2426), [`style_resolver.cc#L3882-L3934`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/resolver/style_resolver.cc#L3882-L3934), [`ui/android/overscroll_refresh.cc#L92-L174`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/android/overscroll_refresh.cc#L92-L174), [`content/browser/renderer_host/overscroll_controller.cc#L188-L192, #L445-L514`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/content/browser/renderer_host/overscroll_controller.cc#L445-L514), [`content/browser/web_contents/aura/gesture_nav_simple.cc#L466-L482`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/content/browser/web_contents/aura/gesture_nav_simple.cc#L466-L482).

- **4 Enum Values in `cc::OverscrollBehavior::Type`** (note the addition of **`kChain`** alongside `kNone`, `kAuto`, `kContain`!):

  | `Type` | `HasLocalBorderEffects()` (glow / bounce) | `PropagatesScroll()` (scroll chaining / PTR / history nav) |
  | --- | --- | --- |
  | `kAuto` (default) | `true` | `true` |
  | `kContain` | `true` | `false` |
  | `kNone` | `false` | `false` |
  | `kChain` | `false` | `true` |

- **Longhands**: `overscroll-behavior-x`, `overscroll-behavior-y`, plus logical aliases `overscroll-behavior-inline`, `overscroll-behavior-block`. Non-inherited.
- **Scroll-container axis check (`overflow: hidden` DOES count!)**:
  - `paint_property_tree_builder.cc:3789-3796` resets `state.overscroll_behavior.x/y` to `kAuto` if the axis is not in `scrollable_area->ScrollableAxes()`.
  - `PaintLayerScrollableArea::ScrollableAxes()` checks `style.IsOverflowValueScrollableX/Y()`, which is `overflow != kVisible && overflow != kClip` (`computed_style.h:2025-2027`) — so **`overflow: hidden` and non-overflowing `overflow: auto` both retain `overscroll-behavior`**, unlike `touch-action`'s `ScrollsOverflow()`!
- **Scroll chaining boundary (`cc/input/input_handler.cc:2352-2426`)**:
  - `CanPropagate(scroll_node, x, y)` checks `(x == 0 || PropagatesXScroll()) && (y == 0 || PropagatesYScroll())`.
  - In `FindNodeToLatch`, non-user-scrollable nodes are only skipped if `PropagatesXScroll() && PropagatesYScroll()`. When `!CanPropagate`, it **latches to `cur_node`** and calls `scroll_state->set_is_scroll_chain_cut(true)`.
  - When `is_scroll_chain_cut()` is `true`, `scroll_result.overscroll_behavior` is forced to `OverscrollBehavior(Type::kNone)` (`input_handler.cc:524-527`), forwarded through `InputHandlerProxy::DidOverscroll` (`input_handler_proxy.cc:2075-2086`) so the browser suppresses PTR and history nav even if the root scroller has `auto`.
- **Viewport Propagation — `<html>` ONLY (NOT `<body>`!)**:
  - In `StyleResolver::PropagateStyleToViewport` (`style_resolver.cc:3885-3892`):
    ```cpp
    const ComputedStyle* overscroll_behavior_style =
        RuntimeEnabledFeatures::PropagateOverscrollBehaviorFromRootEnabled()
            ? document_element_style
            : overflow_style;
    ```
  - `PropagateOverscrollBehaviorFromRoot` is **`status: "stable"`** (`runtime_enabled_features.json5:5771-5773`, fixing `crbug.com/954423`). Setting `overscroll-behavior: none` solely on `<body>` **does NOT propagate to the viewport** (unlike `overflow` and `overflow-anchor`, which still fall back to `<body>` when `<html>` has `overflow: visible` on both axes!). Authors **must** set `overscroll-behavior` on `html` (`:root`).
  - Only the outermost main frame calls `ChromeClient::SetOverscrollBehavior` (`style_resolver.cc:3924`).
- **Pull-to-Refresh & History Navigation Swipe**:
  - **Android** (`ui/android/overscroll_refresh.cc:92-174`):
    - Vertical (`|ydelta| > |xdelta|`): requires `behavior.PropagatesYScroll()` and `source_device == kTouchscreen`. `ydelta > 0` → `kPullToRefresh`; `ydelta < 0 && scrolled_to_bottom_` → `kPullFromBottomEdge`.
    - Horizontal (`|ydelta| * kWeightAngle30 < |xdelta|`, `kWeightAngle30 = 1.73f` ≈ 30°): requires `behavior.PropagatesXScroll()` AND either `(scroll_from_edge && !is_gesture_navigation_mode_)` (touchscreen) or touchpad history nav enabled → `kHistoryNavigation`.
    - Fling thresholds: `kMinFlingVelocityForActivation = -500.f`, `kMinFlingVelocityForForceActivation = 1788.f` px/s (1100 dp × 1.625).
  - **Desktop Aura** (`overscroll_controller.cc:490-494`, `gesture_nav_simple.cc:475-479`): horizontal mode triggers when `|dx| > start_threshold` and `|dx| > |dy| * kMinRatio` (`kMinRatio = 2.5f`). `GestureNavSimple::OnOverscrollModeChange` aborts if `!behavior.PropagatesXScroll()`.

---

### 10.5.2 `scroll-snap-type` / `scroll-snap-align` / `scroll-snap-stop`

Sources: [`css_properties.json5#L5973-L6012`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/css_properties.json5#L5973-L6012), [`snap_coordinator.cc#L42, #L149-L155`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/page/scrolling/snap_coordinator.cc#L42), [`cc/input/scroll_snap_data.h`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/cc/input/scroll_snap_data.h), [`cc/input/scroll_snap_data.cc#L378, #L731-L820`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/cc/input/scroll_snap_data.cc#L731-L820).

- **Keywords**:
  - `scroll-snap-type`: `none | x | y | block | inline | both | mandatory | proximity | pair` (note experimental `pair` axis via `CSSScrollSnapTypePair`).
  - `scroll-snap-align`: `none | start | end | center`.
  - `scroll-snap-stop`: `normal | always` (plus runtime-gated `before` under `CSSScrollSnapStopBefore`).
- **`proximity` vs `mandatory` threshold**:
  - In `third_party/blink/renderer/core/page/scrolling/snap_coordinator.cc:42`:
    ```cpp
    constexpr float kProximityRatio = 1.0 / 3.0;
    ```
  - For `SnapStrictness::kProximity`, `proximity_range_` is set to **`1/3` (~33.3%) of the snapport's width and height** *after* subtracting `scroll-padding-*` (`OverflowClipRect()` contracted by `scroll-padding`, lines 121–155).
  - For `SnapStrictness::kMandatory`, `FindClosestValidArea` (`scroll_snap_data.cc:776-786`) performs a **second, direction-relaxed search** (`SnapSelectionStrategy::CreateForEndPosition`) whenever a directional/fling search finds no snap candidate in the gesture direction; `kProximity` returns `std::nullopt` instead.
- **`scroll-snap-stop: always` vs `normal` on flings** (`scroll_snap_data.cc:745-769`):
  - For fling displacement strategies (`strategy.ShouldRespectSnapStop() == true`), after finding `result`, Blink runs an additional `CreateForDirection(..., SnapStopAlwaysFilter::kRequire)` search for `SnapStop::kAlways` areas between `current_position` and `result`, picking the closer one (`ClosestSearchResult`).
  - Under `SnapAxis::kPair`, an unaligned cross-axis `snap-stop: always` area will not preempt a cross-axis-aligned result (lines 757–766).
  - Data is committed to `cc::ScrollNode::snap_container_data` (`paint_property_tree_builder.cc:3802`), enabling compositor-thread snapping without main-thread round-trips.

---

### 10.5.3 `user-select`

Sources: [`css_properties.json5#L8274-L8284`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/css_properties.json5#L8274-L8284), [`computed_style.h#L1900-L1910`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/style/computed_style.h#L1900-L1910), [`runtime_enabled_features.json5#L2445-L2447`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/platform/runtime_enabled_features.json5#L2445-L2447), [`selection_controller.cc#L98, #L217`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/editing/selection_controller.cc#L98).

- `inherited: true`, keywords `["auto", "none", "text", "all"]`.
- **`user-select: contain` is NOT shipped to stable!** It is gated behind `CSSUserSelectContain` with **`status: "test"`** (`runtime_enabled_features.json5:2446`).
- `StyleAdjuster` does not rewrite `user-select` directly; instead, `ComputedStyle::UsedUserSelect()` returns `EUserSelect::kNone` whenever `IsInert()` is `true` (`computed_style.h:1900-1905`).
- `ComputedStyle::IsSelectable()` (`computed_style.h:1907-1910`): `!IsInert() && !(UserSelect() == kNone && UserModify() == kReadOnly)` — meaning **editable (`contenteditable`) elements remain selectable even with `user-select: none`!**
- `SelectionController` operates in the **FlatTree** via `ExpandSelectionToRespectUserSelectAll()` and `AdjustSelectionByUserSelect()` (`selection_controller.cc:98, 217`), expanding any click/drag selection inside `user-select: all` to `EditingInFlatTreeStrategy::RootUserSelectAllForNode(target_node)`.

---

### 10.5.4 `-webkit-user-drag` & `draggable="true"`

Sources: [`css_properties.json5#L8252-L8260`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/css_properties.json5#L8252-L8260), [`html_element.cc#L509-L519`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/html_element.cc#L509-L519), [`drag_controller.cc#L970-L1045`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/page/drag_controller.cc#L970-L1045), [`gesture_manager.cc#L52, #L482-L550`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/gesture_manager.cc#L482-L550).

- Non-inherited, keywords `["auto", "none", "element"]`, default `auto`, invalidates `["paint"]`.
- **HTML `draggable` attribute presentation mapping** (`html_element.cc:509-519`):
  - `draggable="true"` injects **both** **`-webkit-user-drag: element`** AND **`user-select: none`**!
  - `draggable="false"` injects **`-webkit-user-drag: none`** (and does *not* touch `user-select`).
- **`DragController::DraggableNode`** (`drag_controller.cc:970-1026`) walks `LayoutObject::Parent()`:
  1. Unselected selectable text (`SelectTextInsteadOfDrag`) returns `nullptr` immediately (starts text selection instead of parent drag).
  2. `EUserDrag::kNone` → `continue` (skips this element; can still drag a draggable ancestor!).
  3. `layout_object->IsImage()` (with auto image loading) → immediately returns `node` with `kDragSourceActionImage` (even if inside a selection!).
  4. `EUserDrag::kElement` → sets `kDragSourceActionDHTML` and `break`.
  5. Live `HTMLAnchorElement` → sets `kDragSourceActionLink` and `break`.
- **Interaction with mouse/touch pointer events**:
  - For **mouse**: when native HTML5 drag starts, Blink sends `kPointerCausedUaAction` → `pointercancel` (with zeroed coords) and releases pointer capture (`pointer_event_manager.cc:386-391, 1321-1326`; note `SuppressPointerStreamAfterDrag` flag at line 428). Setting `-webkit-user-drag: none` on `<img>`/`<a>` prevents native mouse drag from hijacking custom pointer drag handlers!
  - For **touch**: touch drag-and-drop uses `kTouchDragSlop = 8` (`gesture_manager.cc:52`) and is triggered from `GestureShortPress` (when `TouchDragOnShortPress` is enabled) or `GestureLongPress` (when `GetTouchDragDropEnabled()` is enabled, subject to `TouchDragAndContextMenu` on links/images).

---

### 10.5.5 `pointer-events` and Interaction with `touch-action`

Sources: [`css_properties.json5#L5391-L5403`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/css_properties.json5#L5391-L5403), [`computed_style.h#L1884-L1889, #L2094-L2097`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/style/computed_style.h#L1884-L1889), [`layout_object.h#L2766-L2771`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/layout/layout_object.h#L2766-L2771), [`object_painter.cc#L127-L183`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/paint/object_painter.cc#L127-L183).

- `inherited: true`, `independent: true`, default `auto`, 11 keywords: `none`, `auto`, `stroke`, `fill`, `painted`, `visible`, `visiblestroke`, `visiblefill`, `visiblepainted`, `bounding-box`, `all`.
- `UsedPointerEvents()` returns `EPointerEvents::kNone` if `IsInert()` is `true`.
- `LayoutObject::VisibleToHitTestRequest(request)` requires `Visibility() == kVisible && (request.IgnorePointerEvents() || UsedPointerEvents() != kNone)`.

#### Does `pointer-events: none` Skip `touch-action`? **Three Distinct Cases!**

| Case | Compositor Thread (`cc`) | Main Thread (Authoritative) | Net User-Visible Behavior |
| --- | --- | --- | --- |
| **1. Overlay sibling** has `pointer-events: none; touch-action: none; visibility: visible` over a `touch-action: auto` scroller | `ObjectPainter::RecordHitTestData` (`object_painter.cc:140-147`) only guards on `visibility: visible`, **NOT** `pointer-events: none`! So it **still emits a `TouchActionRect{rect, kNone}`** (while setting `HitTestOpaqueness::kTransparent`). Compositor sees `kNone` → sends blocking `touchstart` (`DID_NOT_HANDLE`) to main thread! | Main-thread `HitTestResultAtLocation` skips the overlay (`VisibleToHitTestRequest == false`) and hits the underlying scroller (`EffectiveTouchAction == kAuto`). Calls `SetTouchActionFromMain(kAuto)`. | **Overlay's `touch-action: none` IS skipped** (scrolling works!), **BUT** it incurs a hidden **main-thread hit-test performance penalty** on every touch! |
| **2. Ancestor** has `pointer-events: none; touch-action: none` wrapping a **child** with `pointer-events: auto` | Child has `EffectiveTouchAction == kNone` and records `TouchActionRect{rect, kNone}`. | `StyleAdjuster::AdjustEffectiveTouchAction` never checks `pointer-events`! Child inherits `kNone` from its `pointer-events: none` ancestor. | **Ancestor's `touch-action: none` IS enforced** on the interactive child! |
| **3. Overlay** has `visibility: hidden; touch-action: none` | `ObjectPainter::RecordHitTestData` returns early at line 140 → **no `TouchActionRect` emitted** (fast-path compositor scroll preserved). | Skipped by hit-test. | Skipped on both threads with zero perf cost. |

---

### 10.5.6 `-webkit-tap-highlight-color`

Sources: [`css_properties.json5#L8076-L8088`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/css_properties.json5#L8076-L8088), [`layout_theme.h#L136, #L256-L257`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/layout/layout_theme.h#L256-L257), [`link_highlight.cc#L48-L72`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/page/link_highlight.cc#L48-L72), [`link_highlight_impl.cc#L72, #L153-L173, #L291-L310`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/paint/link_highlight_impl.cc#L153-L173).

- `inherited: true`, supports `currentColor`.
- Default value (`LayoutTheme::kDefaultTapHighlightColor`): **`0x2e000000`** (**18% opaque black**; neither `layout_theme_mobile.cc` nor `layout_theme_android.cc` overrides it).
- `LinkHighlight::SetTapHighlight(Node*)`: checks `highlight_color.IsFullyTransparent()` (`alpha == 0`, e.g., `transparent` / `rgba(0,0,0,0)`) and returns early without creating `LinkHighlightImpl`.
- `LinkHighlightImpl`: paints rounded rects only when a single outline rect is collected (`rects.size() == 1 && !IsFragmented()`), and animates opacity on the compositor thread (`CompositingReason::kActiveOpacityAnimation`) from `1` → `0` with `kMinPreFadeDuration = 100ms` and `kFadeDuration = 100ms`.

---

### 10.5.7 `overflow-anchor`, `will-change`, `content-visibility`, `contain`, and `cursor`

| Property | `css_properties.json5` Line | Inherited? | Key Blink / CC Mechanism & Touch/Hit-Test Impact |
| --- | --- | --- | --- |
| **`overflow-anchor`** | `#L5015-L5025` | `false` | Keywords `visible \| none \| auto` (default `auto`). Unlike `overscroll-behavior`, **still propagates from `<body>`** when `<html>` has `overflow: visible` (`style_resolver.cc:3940-3958`; `visible` maps to `auto`). `ScrollAnchor` (`scroll_anchor.cc:369, 487`) skips any candidate whose own style or ancestor (up to the scroller) has `EOverflowAnchor::kNone`, preventing scroll jumps during dynamic layout changes while panning. |
| **`will-change`** | `#L8397-L8411` | `false` | Invalidates `["compositing"]`. `will-change: transform` (also `translate`/`scale`/`rotate`/`opacity`/`filter`/`backdrop-filter`/`clip-path`/`mask`/`mix-blend-mode`) grants a **direct compositing reason** (`CompositingReason::kWillChangeTransform`, `compositing_reason_finder.cc:77-120`), isolating the element onto its own `cc::LayerImpl` — which also **separates its `TouchActionRegion`** from sibling elements underneath (avoiding intra-layer `&=` overlap collisions!). `will-change: scroll-position` does **not** directly promote a layer by itself; instead `ShouldForcePreferCompositingToLCDText` (`compositing_reason_finder.cc:542-544`) returns `true`, preferring composited scrolling over subpixel LCD text. |
| **`content-visibility`** | `#L5514-L5521` | `false` | Keywords `visible \| auto \| hidden` (default `visible`). Contributes to `ComputedStyle::EffectiveContainment` (`style_adjuster.cc:147-153`). Locked subtrees (`ChildPaintBlockedByDisplayLock`, `box_fragment_painter.cc:2486`) skip paint (hence emit no `TouchActionRect`s) and hit-testing/scroll-into-view (`DisplayLockUtilities`, `element.cc:2490`). |
| **`contain`** | `#L3257-L3270` | `false` | 5-bit flag (`none \| strict \| content \| size \| layout \| style \| paint \| inline-size`). **Subtle viewport interaction**: applying *any* containment (`ShouldApplyAnyContainment`) to `<html>` or `<body>` stops `<body>` overflow propagation to the viewport (`BodyPropagatesOverflowToViewport`, `style_adjuster.cc:136, 154`; `ShouldStopBodyPropagation`, `style_resolver.cc:3771-3772`), which in turn makes `<body>` with `overflow: auto/scroll` behave as an **independent scroll container** that resets `<html>`'s `touch-action` panning bits! |
| **`cursor`** | `#L3466-L3484` | `true` | `independent: true`. `EventHandler::UpdateCursor` throttles cursor recalculation with `kCursorUpdateInterval = 20ms` (`event_handler.cc:261, 508, 2444`). Has **zero effect** on `EffectiveTouchAction` or `TouchActionFilter`. *(Tap-highlight clickability heuristic in `Node::WillRespondToMouseClickEvents` was not inspected in `node.cc`; see §10.6.)* |

---

## 10.6 Unverified Gaps & Caveats

1. **`cursor: pointer` tap-highlight / clickability heuristic**: `third_party/blink/renderer/core/dom/node.cc` (`WillRespondToMouseClickEvents`) was not downloaded/inspected; while `cursor` is verified to have no effect on `touch-action` or `TouchActionFilter`, its exact condition in `LinkHighlight` target selection was not confirmed line-by-line in this snapshot.
2. **`overscroll-behavior: chain` CSS parser gating**: `chain` appears unconditionally in `cc::OverscrollBehavior::Type` (`cc/input/overscroll_behavior.h:23`) and `css_properties.json5:5142, 5158` (`keywords: ["auto", "chain", "contain", "none"]`) with no `runtime_enabled_keywords` wrapper in `css_properties.json5`; we did not inspect `css_value_keywords.json5` or generated parser files to check if any secondary parser gate restricts `chain`.
3. **Inline replaced elements beyond `<img>`/`<svg>`/`<canvas>`**: We verified `AdjustEffectiveTouchAction` lines 951–963 explicitly exempt only `HTMLImageElement`, outermost `SVGElement`, and script-enabled `HTMLCanvasElement`, falling back to `IsNonAtomicInlineDisplayType()` (`kInline | kInlineListItem | kRuby`). We did not fetch `third_party/blink/renderer/core/html/resources/html.css` to enumerate default UA `display` values for `<video>`, `<iframe>`, `<object>`, `<embed>`, `<input>`, and `<select>`.
4. **Full `third_party/blink/renderer/core/paint/link_highlight_impl.cc` caller chain**: We verified `LinkHighlight::SetTapHighlight` (`link_highlight.cc:48-72`) and `LinkHighlightImpl` animation timings/rounded rect logic (`link_highlight_impl.cc:153-173, 285-315`), not the `WebViewImpl` / `GestureManager` tap-down candidate finder (`BestTapNode`).
5. **Cross-process OOPIF (`RemoteFrame`) `InheritedEffectiveTouchAction` IPC**: We verified `HTMLFrameOwnerElement` calls `content_frame->SetInheritedEffectiveTouchAction(builder.EffectiveTouchAction())` (`style_adjuster.cc:1048-1054`), which is virtual across `LocalFrame` and `RemoteFrame`, without reading the `RemoteFrame` Mojo proxy file.

---

**Navigation:** [← Ch. 11: CSS touch-action Edge Cases, Scrolling, Viewport & Media Queries](../part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md) | [Master Index](../README.md) | [Ch. 13: WebKit / Safari C++, ObjC++ & Swift Source Internals →](13_webkit_safari_source_internals.md)
