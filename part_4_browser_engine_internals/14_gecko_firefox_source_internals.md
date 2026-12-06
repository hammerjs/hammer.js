<!-- Part 4 · Browser Engine Source Internals | Chapter 14 | Internal Section Prefix: §12 -->
> **Part 4 · Browser Engine Source Internals · Chapter 14** *(Internal section prefix: `§12`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 12: Gecko / Firefox & Stylo Internals — Exhaustive Source Deep Dive

> **Repository & Snapshot Pin**: Mozilla migrated the canonical Firefox repository from Mercurial (`mozilla-central`) to Git (`github.com/mozilla-firefox/firefox`, mirrored on Searchfox under `firefox-main` rather than `mozilla-central`). Every file path, symbol, line range, code snippet, and preference default below was verified directly against `mozilla-firefox/firefox` `main` commit [`3b9fb2f9da7aca14f092375a815b3194d58f7607`](https://github.com/mozilla-firefox/firefox/commit/3b9fb2f9da7aca14f092375a815b3194d58f7607) (`2026-12-05T20:54:41Z`, *"Merge autoland to mozilla-central"*). Searchfox URLs follow `https://searchfox.org/firefox-main/source/<path>`. Items not directly inspected in source are explicitly tagged `[unverified]`.

---

## 12.0 Refactored / Renamed Symbols & Historical Drift Matrix

Several commonly cited Gecko filenames, enums, and prefs have been renamed, relocated, or removed in modern `firefox-main`:

| Legacy / Expected Reference | Current `firefox-main` Reality (`3b9fb2f9da7a`) | Source Link |
|---|---|---|
| `servo/components/style/properties/longhands/box.mako.rs` | Replaced by declarative TOML table `servo/components/style/properties/longhands.toml` | [`longhands.toml#L2098-L2104`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/servo/components/style/properties/longhands.toml#L2098-L2104) |
| `nsLayoutUtils::GetTouchActionFromFrame(nsIFrame*)` | Moved to `nsIFrame::UsedTouchAction()` and top-down `nsIFrame::GetCompositorHitTestInfoWithoutPointerEvents()` | [`nsIFrame.cpp#L6552-L6561`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L6552-L6561) |
| `eTouchActionDoubleTapZoomDisabled` / `eTouchActionMask` | Named `eTouchActionAnimatingZoomDisabled` (`0x0080`) and `CompositorHitTestTouchActionMask` | [`CompositorHitTestInfo.h#L42-L77`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/src/CompositorHitTestInfo.h#L42-L77) |
| `AllowedTouchBehavior` in `APZUtils.h`, `DOUBLE_TAP_ZOOM` | Defined in `gfx/layers/apz/public/IAPZCTreeManager.h`; flag is `ANIMATING_ZOOM = 1 << 3` (no `DOUBLE_TAP_ZOOM`) | [`IAPZCTreeManager.h#L24-L31`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/public/IAPZCTreeManager.h#L24-L31) |
| `gfx/layers/apz/src/GenericOverscrollEffect.cpp` | Header-only class `GenericOverscrollEffect` inside `gfx/layers/apz/src/Overscroll.h` | [`Overscroll.h#L162-L197`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/Overscroll.h#L162-L197) |
| `gfx/layers/apz/src/AxisPhysicsModel.cpp` | Lives one directory up at `gfx/layers/AxisPhysicsModel.cpp` (+ `AxisPhysicsMSDModel.cpp`) | [`AxisPhysicsModel.cpp#L1-L99`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/AxisPhysicsModel.cpp#L1-L99) |
| `apz.android.chrome_fling_physics.enabled` | Removed; Android unconditionally selects `AndroidSpecificState` via `#ifdef MOZ_WIDGET_ANDROID` | [`AsyncPanZoomController.cpp#L131-L138`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L131-L138) |
| `apz.velocity_bias` as exponential smoothing weight | Default `0.0f`; only offsets the painted **displayport** (`displayPort.MoveBy(velocity * paintFactor * bias)`). `SimpleVelocityTracker` uses an unweighted arithmetic mean | [`AsyncPanZoomController.cpp#L4759`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L4759) |
| `TouchBlockState::SingleTapOccurred` / `MustStayOnMainThread` | Tri-state `apz::SingleTapState` (`NotClick`, `WasClick`, `NotYetDetermined`) and `IsReadyForHandling()` / `MustStayActive()` | [`InputBlockState.cpp#L722-L756`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/InputBlockState.cpp#L722-L756) |
| `CanVerticalScrollWithTouch` / `CanHorizontalScrollWithTouch` / `AllowZoom` | Replaced by `OverscrollHandoffChain::CanScrollInDirection()`, `CanVerticalScrollWithDynamicToolbar()`, `ZoomConstraintsAllowZoom()`, `AllowOneTouchPinch()`, `ArePointerEventsConsumable()` | [`AsyncPanZoomController.cpp#L1020-L1058`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L1020-L1058) |
| `PointerEventHandler::mActivePointersIds` / `mPointerCaptureList` / `PostHandleEvent` | File-scope static hash maps `sActivePointersIds` / `sPointerCaptureList`; preventDefault hook is `PostHandlePointerEventsPreventDefault` | [`PointerEventHandler.cpp#L58-L63`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/PointerEventHandler.cpp#L58-L63) |
| `dom.event.passive.default` | Removed; unconditional root-target passive default in `EventListenerManager::MaybeMarkPassive()` | [`EventListenerManager.cpp#L880-L916`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/EventListenerManager.cpp#L880-L916) |
| `dom.w3c_pointer_events.dispatch_click_as_pointer_event` | Removed; `ePointerClick` / `ePointerAuxClick` are unconditionally `WidgetPointerEvent` | [`EventStateManager.cpp#L6429-L6442`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/EventStateManager.cpp#L6429-L6442) |
| `PositionedEventTargeting` Manhattan distance + `visitedWeight` | Code computes **Euclidean** distance (`NS_hypot(dx, dy)`) and has **no** `visitedWeight` (file header comment is stale!) | [`PositionedEventTargeting.cpp#L447-L454`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/PositionedEventTargeting.cpp#L447-L454) |
| `layout.css.scroll-snap.proximity-threshold` (`200px`) / `apz.scrollsnap.*` | Removed; hardcoded `constexpr float proximityRatio = 0.3` (30% of snapport size, matching WebKit) | [`ScrollSnap.cpp#L589-L595`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/ScrollSnap.cpp#L589-L595) |
| `StyleOverscrollBehavior` (3 values: `Auto`, `Contain`, `None`) | Now **4** values: `Auto`, `Contain`, `Chain`, `None` (`chain` allows chaining while disabling local bounce/glow) | [`box.rs#L1117-L1122`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/servo/components/style/values/specified/box.rs#L1117-L1122) |

---

## 12.1 Stylo (Rust) CSS Parsing, Computed Style & WebRender Hit-Testing for `touch-action`

### 12.1.1 Stylo Property Declaration & `TouchAction` Rust Bitflags

In Stylo, `touch-action` is declared as a non-inherited discrete longhand inside the `box` style struct in [`servo/components/style/properties/longhands.toml#L2098-L2104`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/servo/components/style/properties/longhands.toml#L2098-L2104) (Searchfox: [`longhands.toml`](https://searchfox.org/firefox-main/source/servo/components/style/properties/longhands.toml)):

```toml
[touch-action]
type = "TouchAction"
initial = "computed::TouchAction::auto()"
struct = "box"
animation_type = "discrete"
spec = "https://compat.spec.whatwg.org/#touch-action"
affects = "paint"
```

Because `affects = "paint"`, mutating `touch-action` triggers a display-list/WebRender hit-test rebuild without forcing reflow.

The Rust type (exposed to C++ via `cbindgen` as `mozilla::StyleTouchAction`) lives in [`servo/components/style/values/specified/box.rs#L1339-L1365`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/servo/components/style/values/specified/box.rs#L1339-L1365):

```rust
#[css(bitflags(single = "none,auto,manipulation", mixed = "pan-x,pan-y,pinch-zoom"))]
#[repr(C)]
pub struct TouchAction(u8);
bitflags! {
    impl TouchAction: u8 {
        /// `none` variant
        const NONE = 1 << 0;
        /// `auto` variant
        const AUTO = 1 << 1;
        /// `pan-x` variant
        const PAN_X = 1 << 2;
        /// `pan-y` variant
        const PAN_Y = 1 << 3;
        /// `manipulation` variant
        const MANIPULATION = 1 << 4;
        /// `pinch-zoom` variant
        const PINCH_ZOOM = 1 << 5;
    }
}
```

**Status of single-direction keywords (`pan-left`, `pan-right`, `pan-up`, `pan-down`)**:
- **Not implemented in Gecko/Stylo.** None of `PAN_LEFT`, `PAN_RIGHT`, `PAN_UP`, `PAN_DOWN` exist in `TouchAction`'s `bitflags!` or its `#[css(bitflags(...))]` parser attribute. CSS declarations using any of those four keywords fail to parse and are dropped at parse time.
- Confirmed by WPT expectation metadata in the Firefox tree:
  - [`testing/web-platform/meta/pointerevents/pointerevent_touch-action-pan-left-css_touch.html.ini`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/testing/web-platform/meta/pointerevents/pointerevent_touch-action-pan-left-css_touch.html.ini) (`expected: FAIL`).
  - [`testing/web-platform/meta/pointerevents/pointerevent_touch-action-verification.html.ini`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/testing/web-platform/meta/pointerevents/pointerevent_touch-action-verification.html.ini) marks all 12 single-direction subtests (`explicit-pan-left`, `explicit-pan-right`, `explicit-pan-up`, `explicit-pan-down`, and all 8 two-axis combinations) as `expected: FAIL`.
  - Exact Bugzilla tracking bug number for single-direction `pan-*` support: `[unverified]` (not linked inside the `.ini` metadata files).
- **Grammar enforcement**: `single = "none,auto,manipulation"` rejects combining those keywords with anything else; `mixed = "pan-x,pan-y,pinch-zoom"` allows any non-empty subset (order-independent, no duplicates).
- **Contrast with Blink**: Blink's `TouchAction` stores *allowed* gesture bits including directional bits (`kPanLeft`, `kPanRight`, `kPanUp`, `kPanDown`), whereas Stylo stores literal keyword bits (`NONE = 1<<0`, `AUTO = 1<<1`, `PAN_X = 1<<2`, `PAN_Y = 1<<3`, `MANIPULATION = 1<<4`, `PINCH_ZOOM = 1<<5`), which Gecko later translates into *inverted disabled bits* in `CompositorHitTestFlags`.

---

### 12.1.2 `nsIFrame::UsedTouchAction()` — Element Applicability Filtering

The older helper `nsLayoutUtils::GetTouchActionFromFrame()` no longer exists; applicability filtering lives directly on [`nsIFrame::UsedTouchAction()` (`layout/generic/nsIFrame.cpp#L6550-L6561`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L6550-L6561):

```cpp
// The touch-action CSS property applies to: all elements except: non-replaced
// inline elements, table rows, row groups, table columns, and column groups.
StyleTouchAction nsIFrame::UsedTouchAction() const {
  if (IsLineParticipant()) {
    return StyleTouchAction::AUTO;
  }
  auto& disp = *StyleDisplay();
  if (disp.IsInternalTableStyleExceptCell()) {
    return StyleTouchAction::AUTO;
  }
  return disp.mTouchAction;
}
```

Exact frame-class semantics:
- **`IsLineParticipant()`** ([`nsIFrame.h#L3723`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.h#L3723), generated from [`layout/generic/FrameClasses.py#L18-L80`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/FrameClasses.py#L18-L80)):
  - Set on `nsInlineFrame` (non-replaced `display: inline`), `nsFirstLetterFrame` (unless floated: `nsFloatingFirstLetterFrame` subtracts `LINE_PARTICIPANT`), `nsFirstLineFrame`, `nsMathMLmathInlineFrame`, `RUBY_CONTENT`, `TEXT`, and `BRFrame`.
  - **Not** set on replaced inline elements (`<img>`, `<canvas>`, `<video>`, `<input>`), `display: inline-block` / `inline-flex` / `inline-grid`, or SVG elements (`SVGOuterSVGFrame`, `SVGInnerSVGFrame`, `SVGGFrame`, `SVGGeometryFrame`, `SVGTextFrame`, `SVGImageFrame`, `SVGForeignObjectFrame`, `SVGAFrame`, `SVGUseFrame`, etc. — [`FrameClasses.py#L117-L157`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/FrameClasses.py#L117-L157)). Thus SVG elements *do* honor `touch-action` in Gecko!
- **`IsInternalTableStyleExceptCell()`** ([`layout/style/nsStyleStruct.h#L1818-L1820`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/nsStyleStruct.h#L1818-L1820) delegating to `mDisplay.IsInternalTableExceptCell()`): excludes `table-row`, `table-row-group`, `table-header-group`, `table-footer-group`, `table-column`, and `table-column-group`, while allowing `table`, `inline-table`, `table-caption`, and `table-cell`.

---

### 12.1.3 `CompositorHitTestFlags` — Inverted *Disabled* Bitset

Defined in [`gfx/src/CompositorHitTestInfo.h#L21-L84`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/src/CompositorHitTestInfo.h#L21-L84) (wrapped in `using CompositorHitTestInfo = EnumSet<CompositorHitTestFlags, uint32_t>`). Crucially, Gecko uses **inverted *disabled* bits** so the default `touch-action: auto` contributes `0` bits and a completely zero `CompositorHitTestInfo` (`CompositorHitTestInvisibleToHit`) means invisible to hit-testing:

| Enumerator (`CompositorHitTestFlags`) | Enum Index | Bitmask | Meaning |
|---|---:|---|---|
| `eVisibleToHitTest` | `0` | `0x0001` | Frame participates in hit-testing |
| `eIrregularArea` | `1` | `0x0002` | Non-rectangular mask / complex `clip-path`; forces main-thread hit-test & sets `AllowedTouchBehavior::UNKNOWN` |
| `eApzAwareListeners` | `2` | `0x0004` | Ancestor or frame has non-passive APZ-aware listener (or `IsRangeFrame()`) |
| `eInactiveScrollframe` | `3` | `0x0008` | Unlayerized/inactive scrollframe or unlayerized scrollthumb |
| `eTouchActionPanXDisabled` | `4` | `0x0010` | **Horizontal panning disabled** (0 when allowed!) |
| `eTouchActionPanYDisabled` | `5` | `0x0020` | **Vertical panning disabled** (0 when allowed!) |
| `eTouchActionPinchZoomDisabled` | `6` | `0x0040` | **Pinch-zoom disabled** (0 when allowed!) |
| `eTouchActionAnimatingZoomDisabled` | `7` | `0x0080` | **Double-tap / animating zoom disabled** (0 when allowed!) |
| `eScrollbar` | `8` | `0x0100` | Scrollbar or subframe inside scrollbar |
| `eScrollbarThumb` | `9` | `0x0200` | Scrollbar thumb (paired with `eScrollbar`) |
| `eScrollbarVertical` | `10` | `0x0400` | Vertical scrollbar (horizontal when unset) |
| `eRequiresTargetConfirmation` | `11` | `0x0800` | Drop events on timeout if unconfirmed (used e.g. for inactive scrollframes with non-`auto` `overscroll-behavior`) |
| *(Reserved upper 4 bits)* | `12..15` | `0xF000` | Packed `SideBits` (`SideBitsPacked`) for `position: fixed` anchor sides when serialized into WebRender's `uint16_t` item tag |

Composite masks ([`CompositorHitTestInfo.h#L70-L84`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/src/CompositorHitTestInfo.h#L70-L84)):
- `CompositorHitTestInvisibleToHit` = `0x0000`
- `CompositorHitTestTouchActionMask` = `eTouchActionPanXDisabled | eTouchActionPanYDisabled | eTouchActionPinchZoomDisabled | eTouchActionAnimatingZoomDisabled` (`0x00F0`)
- `CompositorHitTestDispatchToContent` = `eIrregularArea | eApzAwareListeners | eInactiveScrollframe` (`0x000E`)

**WebRender 16-bit packing**: `gfx/webrender_bindings/WebRenderAPI.cpp` asserts `DoesCompositorHitTestInfoFitIntoBits<12>()` and packs `uint16_t hitInfoBits = static_cast<uint16_t>(aHitInfo.serialize()) | (static_cast<uint16_t>(aSideBits) << 12)` in [`DisplayListBuilder::PushHitTest` (`WebRenderAPI.cpp#L1562-L1579`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/webrender_bindings/WebRenderAPI.cpp#L1562-L1579), unpacking with `wrResult.hit_info & 0x0fff` and `wrResult.hit_info >> 12` in [`WebRenderAPI::HitTest` (`WebRenderAPI.cpp#L674-L690`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/webrender_bindings/WebRenderAPI.cpp#L674-L690).

---

### 12.1.4 Top-Down Display List Propagation & WebRender Emission

During display-list construction (`nsIFrame::BuildDisplayListForStackingContext` at [`nsIFrame.cpp#L3430`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L3430) and `BuildDisplayListForChild` at [`nsIFrame.cpp#L4264`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L4264)), Gecko calls [`UpdateCurrentHitTestInfo()` (`nsIFrame.cpp#L3042-L3054`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L3042-L3054):

1. Calls `CheckForApzAwareEventHandlers(aBuilder, aFrame)`. Notably, `IsFrameOrAncestorApzAware()` ([`nsIFrame.cpp#L3007-L3029`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L3007-L3029)) walks `node->GetFlattenedTreeParent()` across `display: contents` ancestors and checks `node->GetShadowRoot()->IsNodeApzAware()`.
2. Calls `aFrame->GetCompositorHitTestInfoWithoutPointerEvents(aBuilder)` — deliberately **ignoring** `pointer-events: none` on the parent so that an ancestor with `pointer-events: none; touch-action: none` still propagates its `touch-action` flags down to a descendant with `pointer-events: auto`!
3. Stores the result in `aBuilder->SetInheritedCompositorHitTestInfo(info)`.

Inside [`nsIFrame::GetCompositorHitTestInfoWithoutPointerEvents()` (`nsIFrame.cpp#L12560-L12691`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L12560-L12691):
- Returns `CompositorHitTestInvisibleToHit` if inside a `pointer-events: none` subdocument, view-transition capture, root `ViewportFrame`, or `visibility != visible`.
- Marks `eIrregularArea` if `SVGUtils::DetermineMaskUsage(this, false).UsingMaskOrClipPath()` **and** `!maskUsage.IsSimpleClipShape()` (WebRender natively hit-tests simple clip shapes!).
- Sets `eInactiveScrollframe` for non-layerized scrollbars (Bug 1213324); else `eApzAwareListeners` if `GetAncestorHasApzAwareEventHandler()` or `IsRangeFrame()` (`<input type="range">` handles touch directly without a DOM listener!).
- When `aBuilder->IsTouchEventPrefEnabledDoc()` is true:
  - Copies `inheritedTouchAction = aBuilder->GetInheritedCompositorHitTestInfo() & CompositorHitTestTouchActionMask`.
  - **Scroll-container boundary reset** ([`nsIFrame.cpp#L12619-L12635`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L12619-L12635)): If `this` is the scrolled frame of a `ScrollContainerFrame` whose `mVertical != StyleOverflow::Hidden || mHorizontal != StyleOverflow::Hidden`, clears `eTouchActionPanXDisabled` and `eTouchActionPanYDisabled` from `inheritedTouchAction` (keeping zoom-disabled bits because Gecko only zooms the root scrollframe!), and reads `touchActionFrame = scrollContainerFrame`.
  - Accumulates `touchActionFrame->UsedTouchAction()` ([`nsIFrame.cpp#L12639-L12665`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L12639-L12665)):
    - `AUTO`: no bits added.
    - `MANIPULATION`: adds `eTouchActionAnimatingZoomDisabled`.
    - `else` (`none | [pan-x || pan-y || pinch-zoom]`):
      - Always adds `eTouchActionAnimatingZoomDisabled`.
      - Adds `eTouchActionPinchZoomDisabled` if `!(touchAction & PINCH_ZOOM)`.
      - Adds `eTouchActionPanXDisabled` if `!(touchAction & PAN_X)`.
      - Adds `eTouchActionPanYDisabled` if `!(touchAction & PAN_Y)`.
      - Asserts all 4 bits set when `touchAction & NONE`.

When building the actual display item ([`nsDisplayList.cpp#L2163-L2166`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/painting/nsDisplayList.cpp#L2163-L2166)), `nsIFrame::GetCompositorHitTestInfo()` first checks `if (Style()->PointerEvents() == StylePointerEvents::None) return CompositorHitTestInvisibleToHit;` ([`nsIFrame.cpp#L12551-L12558`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L12551-L12558)), then appends `nsDisplayCompositorHitTestInfo` ([`nsDisplayList.h#L4657-L4663`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/painting/nsDisplayList.h#L4657-L4663)).
- Notably, `nsDisplayCompositorHitTestInfo::CreateWebRenderCommands()` itself is a no-op returning `Ok()` ([`nsDisplayList.cpp#L4424-L4429`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/painting/nsDisplayList.cpp#L4424-L4429))! Actual emission to WebRender is centralized and deduplicated in [`HitTestInfoManager::ProcessItem()` (`gfx/layers/wr/HitTestInfoManager.cpp#L65-L153`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/wr/HitTestInfoManager.cpp#L65-L153):
  - Calls `Reset()` upon hitting `DisplayItemType::TYPE_REMOTE` (out-of-process Fission `<iframe>`) so a following item on top of the iframe cannot be elided against an earlier background item.
  - Skips pushing a duplicate WebRender hit-test primitive when `mViewId`, `mFlags`, and `mSpaceAndClipChain` match the previous item and `mArea.Contains(aArea)` (`HitTestInfoManager::Update`, lines 135–153).
  - Calls `aBuilder.PushHitTest(rect, rect, !aItem->BackfaceIsHidden(), aViewId, aFlags, sideBits)` (lines 47–48).
  - For rasterized fallback items with children (`ProcessItemAsImage`, lines 110–129), sets `eIrregularArea` so APZ defers to main-thread hit-testing.

---

### 12.1.5 `AllowedTouchBehavior` & `WRHitTester` (Cross-Process Fission Hit-Testing)

`TouchBehaviorFlags` is `typedef uint32_t TouchBehaviorFlags;` ([`gfx/layers/LayersTypes.h#L204`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/LayersTypes.h#L204)), storing flags from [`enum AllowedTouchBehavior` (`gfx/layers/apz/public/IAPZCTreeManager.h#L24-L31`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/public/IAPZCTreeManager.h#L24-L31):

```cpp
enum AllowedTouchBehavior {
  NONE = 0,
  VERTICAL_PAN = 1 << 0,
  HORIZONTAL_PAN = 1 << 1,
  PINCH_ZOOM = 1 << 2,
  ANIMATING_ZOOM = 1 << 3,
  UNKNOWN = 1 << 4
};
```

In [`WRHitTester::GetAPZCAtPoint()` (`gfx/layers/apz/src/WRHitTester.cpp#L73-L260`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/WRHitTester.cpp#L73-L260), APZ queries the **compositor-side unified WebRender scene** (`wr->HitTest(wr::ToWorldPoint(aHitTestPoint))`), which natively spans all cross-process **Fission** `<iframe>` pipelines (`result.mLayersId` identifies the owning process's WebRender pipeline and `result.mScrollId` the `ScrollableLayerGuid::ViewID`). For the topmost non-invisible hit:
- Resolves `HitTestingTreeNode` via `GetTargetNode(guid, &ScrollableLayerGuid::EqualsIgnoringPresShell)`, falling back to `FindRootNodeForLayersId(result.mLayersId)` when `mScrollId == NULL_SCROLL_ID`.
- Skips subtrees with `EventRegionsOverride::ForceEmptyHitRegion` or non-invertible (within `1/2048` matrix / `1px` translation precision) `ScreenToApzcTransform` (lines 26–71, 152–164).
- Applies `EventRegionsOverride::ForceDispatchToContent` by adding `eApzAwareListeners` (lines 169–171).

[`ConvertToTouchBehavior()` (`gfx/layers/apz/src/APZCTreeManager.cpp#L2027-L2057`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/APZCTreeManager.cpp#L2027-L2057) inverts the disabled bits back into `AllowedTouchBehavior`:
- `CompositorHitTestInvisibleToHit` → `AllowedTouchBehavior::NONE`.
- `eIrregularArea` → `AllowedTouchBehavior::UNKNOWN` (note `eApzAwareListeners` and `eInactiveScrollframe` do *not* yield `UNKNOWN` for `touch-action`).
- Otherwise starts with `VERTICAL_PAN | HORIZONTAL_PAN | PINCH_ZOOM | ANIMATING_ZOOM` and clears each bit whose `*Disabled` flag is set.

**Multi-touch hit-testing** (`APZCTreeManager::GetTouchInputBlockAPZC()`, [`APZCTreeManager.cpp#L2059-L2092`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/APZCTreeManager.cpp#L2059-L2092)):
- Hit-tests every touch point independently, appending each `TouchBehaviorFlags` to `aOutTouchBehaviors`.
- Combines APZC targets via `GetZoomableTarget(hit.mTargetApzc, hit2.mTargetApzc)`.
- Clears `hit.mLayersId` (`LayersId{0}`) when `mTouches.Length() != 1` and clears `hit.mScrollbarNode`.
- **Quirk (`XXX` in source, lines 2086–2088)**: `hit.mHitResult = hit2.mHitResult;` overwrites the hit result with the *last* touch point's flags rather than bitwise-ORing dispatch-to-content flags across all touch points!
- At [`APZCTreeManager.cpp#L2182-L2190`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/APZCTreeManager.cpp#L2182-L2190), if **any** touch point yields `AllowedTouchBehavior::UNKNOWN`, APZ calls `touchBehaviors.Clear()` and waits for the main thread's `SetAllowedTouchBehavior` IPC notification.

---

### 12.1.6 `TouchActionHelper` — Main-Thread Fallback & Live-Source Divergence Bug

When `touchstart` reaches content (e.g., via [`BrowserChild.cpp#L1985-L1990`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/ipc/BrowserChild.cpp#L1985-L1990) or `widget/nsIWidget.cpp`), the main thread computes exact per-touch flags using [`TouchActionHelper::GetAllowedTouchBehavior()` (`gfx/layers/apz/util/TouchActionHelper.cpp#L17-L126`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/util/TouchActionHelper.cpp#L17-L126):

1. Converts each `touch->mRefPoint` relative to `RelativeTo{rootFrame, ViewportType::Visual}` and runs `nsLayoutUtils::GetFrameForPoint(aRootFrame, relativePoint)`.
2. Finds `nearestScrollContainerFrame = nsLayoutUtils::GetNearestScrollContainerFrame(aFrame, 0)` (which calls `GetNearestScrollableOrOverflowClipFrame` with `aFlags = 0`, matching the first `ScrollContainerFrame` where `mVertical != Hidden || mHorizontal != Hidden`, crossing in-process subdocuments via `GetCrossDocParentFrameInProcess`, [`nsLayoutUtils.cpp#L1438-L1475`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/nsLayoutUtils.cpp#L1438-L1475)).
3. Walks bottom-up via `frame = frame->GetInFlowParent()` (following placeholder parents for out-of-flow `position: absolute` / `fixed` / floated frames!) until `!frame || !frame->GetContent() || !behavior`:
   - Calls `UpdateAllowedBehavior(frame->UsedTouchAction(), considerPanning, behavior)`.
   - Once `frame == nearestScrollContainerFrame`, sets `considerPanning = false` so ancestors above the nearest scrollable element can only restrict `PINCH_ZOOM` and `ANIMATING_ZOOM` (not panning — matching the top-down reset in `nsIFrame.cpp`).

> **Real Source Divergence Bug (`touch-action: pinch-zoom` alone)**:
> Compare [`TouchActionHelper.cpp#L31-L47`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/util/TouchActionHelper.cpp#L31-L47) against [`nsIFrame.cpp#L12646-L12664`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L12646-L12664):
> ```cpp
> // TouchActionHelper.cpp:31-47 (main-thread fallback)
> if (aConsiderPanning) {
>   if (aTouchActionValue == StyleTouchAction::NONE) {
>     aOutBehavior &= ~AllowedTouchBehavior::VERTICAL_PAN;
>     aOutBehavior &= ~AllowedTouchBehavior::HORIZONTAL_PAN;
>   }
>   if ((aTouchActionValue & StyleTouchAction::PAN_X) &&
>       !(aTouchActionValue & StyleTouchAction::PAN_Y)) {
>     aOutBehavior &= ~AllowedTouchBehavior::VERTICAL_PAN;
>   } else if ((aTouchActionValue & StyleTouchAction::PAN_Y) &&
>              !(aTouchActionValue & StyleTouchAction::PAN_X)) {
>     aOutBehavior &= ~AllowedTouchBehavior::HORIZONTAL_PAN;
>   }
> }
> ```
> When an element declares standalone `touch-action: pinch-zoom` (neither `PAN_X` nor `PAN_Y` nor `NONE`):
> - **WebRender compositor fast-path** (`nsIFrame.cpp:12655-12660`) correctly disables both `eTouchActionPanXDisabled` and `eTouchActionPanYDisabled` (leaving only `PINCH_ZOOM` allowed).
> - **Main-thread fallback** (`TouchActionHelper.cpp:31-47`) matches *none* of the three `if` branches and leaves `VERTICAL_PAN | HORIZONTAL_PAN` **set**! This also feeds `APZEventState::mTouchBlockAllowedBehaviors` (see [`helper_bug1682170_pointercancel_on_touchaction_pinchzoom.html`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/test/mochitest/helper_bug1682170_pointercancel_on_touchaction_pinchzoom.html) for how non-passive touch listeners force this path).
> - Note also that cross-process Fission parent documents cannot be walked from inside `BrowserChild`'s `GetTopLevelDocument()` (`TouchActionHelper` stops at the content-process root frame). Cross-process `touch-action` inheritance relies on WebRender/hit-test tree state; parent-document `touch-action: none` on a cross-process `<iframe>` wrapper frame is only seen in the parent pipeline `[unverified whether synced over IPC to OOP iframe's WR hit-test items]`.

---

## 12.2 APZ (Async Pan-Zoom) Input Pipeline & `TouchBlockState`

### 12.2.1 `InputQueue` & `TouchBlockState` Lifecycle

[`InputQueue::ReceiveTouchInput()` (`gfx/layers/apz/src/InputQueue.cpp#L108-L195`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/InputQueue.cpp#L108-L195) creates a new `TouchBlockState` (inheriting `BrowserGesturableBlockState` → `CancelableBlockState` → `InputBlockState`) on every `MULTITOUCH_START`:
- **Fast-fling interception** (`InputQueue.cpp:137-153`): If `mQueuedInputs.IsEmpty()`, single touch, `HasFastFlungApzc()` is true, and previous touch behaviors exist (or timed out), tags the block `SetDuringFastFling()`, confirms its target immediately, copies `currentBehaviors`, and absorbs the tap so content does not receive an accidental click while stopping a fast fling.
- **Fast-path APZ-aware listener registration** (Bug 2031963, [`EventListenerManager.cpp#L244-L248`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/EventListenerManager.cpp#L244-L248), [`APZCTreeManager.cpp#L2200-L2204`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/APZCTreeManager.cpp#L2200-L2204)): When `apz.fastpath_apz_aware_listener.enabled` (`true`) is set, registering a non-passive APZ-aware listener notifies APZ immediately without waiting for the next paint.
- **First `touchmove` wait** (`InputQueue.cpp:184-195`): Even if `touchstart` was not `preventDefault()`-ed, if a `touchstart` listener dynamically installed a non-passive `touchmove` listener, APZ waits again for a content response on the first `touchmove`.
- **Content response timeout** (`InputQueue::ScheduleMainThreadTimeout`, [`InputQueue.cpp#L848-L871`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/InputQueue.cpp#L848-L871)): Defaults to `apz.content_response_timeout = 400` ms (`StaticPrefList.yaml:506-509`). On timeout, `CancelableBlockState::TimeoutContentResponse()` sets `mPreventDefault = false` if no response arrived ([`InputBlockState.cpp#L213-L224`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/InputBlockState.cpp#L213-L224)). Setting `apz.content_response_timeout = 0` runs `mImmediateTimeout` synchronously (used in tests).
- **Readiness gating** (`TouchBlockState::IsReadyForHandling()`, [`InputBlockState.cpp#L722-L736`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/InputBlockState.cpp#L722-L736)): Requires all of:
  1. `IsTargetConfirmed()` (either compositor fast-path confirmed, `SetConfirmedTargetApzc` arrived, or timed out — note `eRequiresTargetConfirmation` drops events on timeout!).
  2. `mContentResponded || mContentResponseTimerExpired`.
  3. `!mIsWaitingLongTapResult`.
  4. `mAllowedTouchBehaviorSet || IsContentResponseTimerExpired()`.
  5. `!mWaitingForBrowserGestureResponse` (e.g., swipe navigation / pull-to-refresh decision).

**How `TouchBlockState` combines multi-touch `AllowedTouchBehavior` flags** ([`InputBlockState.cpp#L768-L830`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/InputBlockState.cpp#L768-L830)):
- **`mAllowedTouchBehaviors`** is stored as a per-touch `nsTArray<TouchBehaviorFlags>` (set once by `SetAllowedTouchBehaviors()` — subsequent calls return `false` once `mAllowedTouchBehaviorSet` is `true`, lines 689–699). It is **not** collapsed into a single pre-ANDed bitmask:
  - `TouchActionAllowsPinchZoom()` (lines 768–793): Loops over **every** touch point (logical AND semantics: every finger must allow `PINCH_ZOOM`). If `browser.ui.zoom.force-user-scalable` is `true`, forces zoom allowed *except* on `touch-action: none` (all 4 bits unset).
    > **Subtle multi-touch quirk (lines 784–786)**: `if (forceUserScalable) { return true; }` returns on the **first** non-`none` touch point inside the loop before inspecting `mAllowedTouchBehaviors[1..n]`, so if touch 0 is `pan-x` and touch 1 is `none` with `force-user-scalable: true`, pinch-zoom is allowed anyway!
  - `TouchActionAllowsDoubleTapZoom()` (lines 795–802): Requires `ANIMATING_ZOOM` on **every** touch point.
  - `TouchActionAllowsPanningX()` / `Y()` / `XY()` (lines 804–830): Inspects **only `mAllowedTouchBehaviors[0]`** (returns `true` if `mAllowedTouchBehaviors.IsEmpty()`).

**Slop tracking** (`TouchBlockState::UpdateSlopState()`, [`InputBlockState.cpp#L832-L865`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/InputBlockState.cpp#L832-L865)):
- Enters slop (`mInSlop = true`, `mSlopOrigin = aInput.mTouches[0].mScreenPoint`) only on single-touch `MULTITOUCH_START`.
- Threshold = `aApzcCanConsumeEvents ? apzc->GetTouchStartTolerance() : apzc->GetTouchMoveTolerance()` (`apz.touch_start_tolerance * GetDPI()` or `apz.touch_move_tolerance * GetDPI()`, both `0.1` inches by default).
- Exits slop permanently for the block once Euclidean displacement `(point - mSlopOrigin).Length() >= threshold`, a second finger touches down, or the touch ends/cancels.
- `GetBestGuessPanDirection()` (`InputBlockState.cpp:871-896`) converts `point - mSlopOrigin` to `ParentLayerPoint` and tests `IsCloseToHorizontal` / `IsCloseToVertical` using `apz.axis_lock.lock_angle` (`30°`) if `TouchActionAllowsPanningXY()`, or `apz.axis_lock.direct_pan_angle` (`60°`) otherwise.

---

### 12.2.2 `AsyncPanZoomController` State Machine & Panning Logic

[`enum PanZoomState` (`gfx/layers/apz/src/AsyncPanZoomController.h#L1472-L1494`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.h#L1472-L1494) has **13 states**:
`NOTHING`, `FLING`, `TOUCHING`, `PANNING`, `PANNING_LOCKED_X`, `PANNING_LOCKED_Y`, `PAN_MOMENTUM`, `PINCHING`, `ANIMATING_ZOOM`, `OVERSCROLL_ANIMATION`, `SMOOTH_SCROLL`, `AUTOSCROLL`, `SCROLLBAR_DRAG`.

```mermaid
stateDiagram-v2
    [*] --> NOTHING
    NOTHING --> TOUCHING : "OnTouchStart"
    FLING --> TOUCHING : "OnTouchStart (cancels anim, ExcludeOverscroll)"
    OVERSCROLL_ANIMATION --> TOUCHING : "OnTouchStart (cancels anim, ExcludeOverscroll)"
    SMOOTH_SCROLL --> TOUCHING : "OnTouchStart (cancels anim)"
    TOUCHING --> PANNING : "StartPanning (free / diagonal)"
    TOUCHING --> PANNING_LOCKED_X : "StartPanning (horizontal lock or pan-x)"
    TOUCHING --> PANNING_LOCKED_Y : "StartPanning (vertical lock or pan-y)"
    TOUCHING --> NOTHING : "StartPanning (touch-action disallowed) / OnTouchEnd (0 touches)"
    TOUCHING --> OVERSCROLL_ANIMATION : "OnTouchEnd (overscrolled, snap back)"
    PANNING_LOCKED_X --> PANNING : "HandlePanningUpdate (breakout in STICKY/BREAKABLE)"
    PANNING_LOCKED_X --> PANNING_LOCKED_Y : "HandlePanningUpdate (STICKY re-lock)"
    PANNING_LOCKED_Y --> PANNING : "HandlePanningUpdate (breakout in STICKY/BREAKABLE)"
    PANNING_LOCKED_Y --> PANNING_LOCKED_X : "HandlePanningUpdate (STICKY re-lock)"
    PANNING --> FLING : "OnTouchEnd -> AttemptFling (no snap)"
    PANNING_LOCKED_X --> FLING : "OnTouchEnd -> AttemptFling"
    PANNING_LOCKED_Y --> FLING : "OnTouchEnd -> AttemptFling"
    PANNING --> SMOOTH_SCROLL : "OnTouchEnd -> ScrollSnapToDestination"
    PANNING --> OVERSCROLL_ANIMATION : "OnTouchEnd -> SnapBackOverscrolledApzc"
    TOUCHING --> PINCHING : "OnScaleBegin (from GestureEventListener)"
    PANNING --> PINCHING : "OnScaleBegin (2nd finger)"
    PINCHING --> NOTHING : "OnScaleEnd (clears overscroll on chain)"
```

Key touch handlers in [`gfx/layers/apz/src/AsyncPanZoomController.cpp`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp):
- **`OnTouchStart()` (`L1404-L1453`)**: Clears `mPanDirRestricted = false`, cancels any active animation across the `OverscrollHandoffChain` with `CancelAnimationFlags::ExcludeOverscroll`, notifies `APZStateChange::eStartTouch` (with `canBePanOrZoom`), transitions to `TOUCHING`, and pushes the event into `mTouchScrollEventBuffer`.
- **`OnTouchMove()` (`L1455-L1563`)**:
  - In `TOUCHING`, compares `PanVector(extPoint).Length()` against `panThreshold = GetTouchStartTolerance()` (`0.1 in * DPI`). Below threshold, feeds `UpdateWithTouchAtDevicePoint()` (including coalesced `SingleTouchData::mHistoricalData` samples at `L3866-L3872`!) and returns `nsEventStatus_eIgnore`.
  - Once crossed, splits the threshold-crossing event via `MaybeSplitTouchMoveEvent()` so the overshoot beyond slop becomes the first real scroll delta (`TrackTouch(splitEvent->second)`).
  - If `TouchActionAllowsPanningXY()`, **always** returns `nsEventStatus_eConsumeNoDefault` even if the frame is non-scrollable, triggering `pointercancel` to content (`L1509-L1526`).
- **`StartPanning()` (`L3836-L3857`)** calls **`HandlePanningWithTouchAction()` (`L3612-L3673`)**:
  - Computes `canScrollHorizontal` / `canScrollVertical` along the full `OverscrollHandoffChain`.
  - If `TouchActionAllowsPanningXY()`: locks to `PANNING_LOCKED_X` if `canScrollVertical && IsCloseToHorizontal(vector, apz.axis_lock.lock_angle)` (`30°`), locks to `PANNING_LOCKED_Y` if `canScrollHorizontal && IsCloseToVertical(vector, lock_angle)` (`30°`), else `PANNING` if either scrolls, else `NOTHING`.
  - If only `TouchActionAllowsPanningX()` (`touch-action: pan-x`): tests `IsCloseToHorizontal(vector, apz.axis_lock.direct_pan_angle)` (**`60°`**, `M_PI / 3.0`, wider than `lock_angle` to match IE's original Pointer Events behavior!). If true, locks `mY`, sets `PANNING_LOCKED_X`, and sets **`mPanDirRestricted = true`** (preventing breakout in `HandlePanningUpdate()`!). Otherwise sets `NOTHING` and **zeros** `mX`/`mY` velocities (`L3666-L3672`).
  - Symmetric logic for `TouchActionAllowsPanningY()` (`touch-action: pan-y`).
  - Otherwise (`touch-action: none` or `pinch-zoom`): `SetState(NOTHING)` and zeroes velocities.
- **`HandlePanningUpdate()` (`L3708-L3740`)**: In `AxisLockMode::STICKY` (default `2`) or `BREAKABLE` (`4`), if `!mPanDirRestricted` and either axis exceeds `apz.axis_lock.breakout_threshold * GetDPI()` (`1/32` inch) outside `apz.axis_lock.breakout_angle` (`22.5°`, `M_PI / 8.0`), unlocks the perpendicular axis (`STICKY` may re-lock to the perpendicular axis if within `30°`; `BREAKABLE` never re-locks).
  - `enum class AxisLockMode` ([`AsyncPanZoomController.h#L1025-L1031`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.h#L1025-L1031)): `0 = FREE`, `1 = STANDARD`, `2 = STICKY` (default), `3 = DOMINANT_AXIS`, `4 = BREAKABLE`.
- **`OnTouchEnd()` (`L1565-L1647`)**: In `TOUCHING` (tap), clears velocity; if `GetActiveTouchCount() == 0`, snaps back any overscrolled APZC and resets `mFlingAccelerator`. In `PANNING*`, calls `EndTouch(timestamp, Axis::ClearAxisLock::Yes)` and `HandleEndOfPan()` → `AttemptFling()` (`L4103-L4160`), which tries `ScrollSnapToDestination()` first before spawning `CreateFlingAnimation()`.
- **`OnTouchCancel()` (`L1649-L1656`)**: Calls `OnTouchEndOrCancel()` and `CancelAnimationAndGestureState()`.
- **`FlingAccelerator`** ([`gfx/layers/apz/src/FlingAccelerator.cpp#L24-L61`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/FlingAccelerator.cpp#L24-L61)): Consecutive flings in the same direction (per-axis) boost velocity by `base * apz.fling_accel_base_mult + prevStart * apz.fling_accel_supplemental_mult` (both `1.0f` by default).

Angle helpers live in [`gfx/layers/apz/src/APZUtils.h#L201-L222`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/APZUtils.h#L201-L222):
- `IsCloseToHorizontal`: `angle = |atan2(v.y, v.x)|`, returns `angle < threshold || angle > π - threshold`.
- `IsCloseToVertical`: returns `|angle - π/2| < threshold`.

---

### 12.2.3 Velocity Trackers & Fling Physics: Desktop vs Android

Platform selection is compile-time via `#ifdef MOZ_WIDGET_ANDROID` in [`AsyncPanZoomController.cpp#L131-L138`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L131-L138), [`AndroidAPZ.cpp#L16-L26`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AndroidAPZ.cpp#L16-L26), and [`AsyncPanZoomController.cpp#L556-L566`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L556-L566):

| Component | Desktop (`PlatformSpecificStateBase`) | Android (`AndroidSpecificState`, `#ifdef MOZ_WIDGET_ANDROID`) |
|---|---|---|
| **Velocity Tracker** | `SimpleVelocityTracker` (`SimpleVelocityTracker.cpp`) | `AndroidVelocityTracker` (`AndroidVelocityTracker.cpp`) |
| **Algorithm** | Unweighted arithmetic mean over recent velocity queue (no exponential smoothing!) | **Unweighted** 2nd-order least squares (**LSQ2**, `w[m] = 1.0f`, *not* WLSQ2!), solved via Gram-Schmidt QR decomposition (`SolveLeastSquares`) |
| **Window / History** | Queue max `apz.max_velocity_queue_size = 5`; min sample gap `MIN_VELOCITY_SAMPLE_TIME = 5 ms`; age `< apz.velocity_relevance_time_ms` (`100 ms`) | `kHistorySize = 20`, `kDegree = 2` (falls back to linear if `m == 2`), `kAssumePointerMoveStoppedTime = 40 ms`, merges samples `< 1.0 ms` apart, horizon `apz.velocity_relevance_time_ms` (`100 ms`) |
| **Velocity Curve** | Optional clamp `apz.max_velocity_inches_per_ms` (`-1.0f` disabled) + cubic-bezier `gVelocityCurveFunction` (`apz.fling_curve_function_{x1,y1,x2,y2}`, default linear `(0,0,1,1)`) above `apz.fling_curve_threshold_inches_per_ms` (`-1.0f` disabled) | None (returns `-xcoeff[1] / 1000.0f` in px/ms) |
| **Fling Animation** | `GenericFlingAnimation<DesktopFlingPhysics>` ([`DesktopFlingPhysics.h#L15-L59`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/DesktopFlingPhysics.h#L15-L59)) | `GenericFlingAnimation<AndroidFlingPhysics>` ([`AndroidFlingPhysics.cpp#L20-L207`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AndroidFlingPhysics.cpp#L20-L207)) |
| **Fling Formula** | Exponential decay per ms: `v *= pow(1.0f - friction, dt_ms)`, stops when `|v| <= threshold` (`0.002f` friction, `0.01f` px/ms threshold) | Adapted from Chromium's Android `Scroller`: 100-sample spline lookup (`kDecelerationRate = 2.3582018f = ln(0.78)/ln(0.9)`, `kGravityEarth = 9.80665`, `kFriction = 0.84`, `friction = 0.015f`, `inflexion = 0.35f`, `stop_threshold = 0.1f` px) |
| **Overscroll Effect** | `GenericOverscrollEffect` (rubber-band spring in `Axis` + `Overscroll.h`) | `WidgetOverscrollEffect` (delegates offset/velocity to Android widget via `GeckoContentController::UpdateOverscrollOffset/Velocity`) |

**Note on `AxisPhysicsModel` (`gfx/layers/AxisPhysicsModel.cpp#L23-L96`) & `AxisPhysicsMSDModel` (`gfx/layers/AxisPhysicsMSDModel.cpp#L29-L74`)**:
- Not a velocity tracker — it is a **120 Hz fixed-timestep RK4 (4th-order Runge-Kutta) integrator** (`kFixedTimestep = 1.0 / 120.0`) with linear interpolation between `mPrevState` and `mNextState`.
- `AxisPhysicsMSDModel` models a unit-mass Hooke's Law mass-spring-damper:
  $$a(p, v) = (p_{\text{dest}} - p) \cdot k - v \cdot \zeta \cdot 2\sqrt{k}$$
  where `k = mSpringConstant` and `ζ = mDampingRatio`. Terminates in `IsFinished(eps)` when `|dest - p| < eps` **and** `|v| <= 2 * eps`. Used by desktop `OverscrollAnimation`, `ScrollSnap` smooth animations, and `SwipeTracker`!

---

### 12.2.4 `GestureEventListener` — Tap, Double-Tap, Long-Tap, Pinch & QuickScale

[`enum GestureState` (`gfx/layers/apz/src/GestureEventListener.h#L86-L138`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/GestureEventListener.h#L86-L138) defines **9 states**:

1. `GESTURE_NONE`
2. `GESTURE_FIRST_SINGLE_TOUCH_DOWN` (starts both `mMaxTapTimeoutTask` and `mLongTapTimeoutTask`)
3. `GESTURE_FIRST_SINGLE_TOUCH_MAX_TAP_DOWN` (`apz.max_tap_time` fired while finger still held)
4. `GESTURE_FIRST_SINGLE_TOUCH_UP` (lifted within `apz.max_tap_time`; waits for 2nd tap unless double-tap zoom disabled)
5. `GESTURE_SECOND_SINGLE_TOUCH_DOWN` (2nd finger-down within window; lifts → double-tap, drags → `GESTURE_ONE_TOUCH_PINCH`)
6. `GESTURE_LONG_TOUCH_DOWN` (`ui.click_hold_context_menus.delay` fired while finger held)
7. `GESTURE_MULTI_TOUCH_DOWN` (≥2 fingers down, below `PINCH_START_THRESHOLD`)
8. `GESTURE_PINCH` (active two-finger pinch/pan)
9. `GESTURE_ONE_TOUCH_PINCH` (double-tap-and-drag QuickScale!)

Exact constants & timers ([`gfx/layers/apz/src/GestureEventListener.cpp#L36-L42, L324-L428, L623-L673`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/GestureEventListener.cpp#L36-L42)):
- **`PINCH_START_THRESHOLD = 35.0f`** (screen pixels, hardcoded!): Transitions `GESTURE_MULTI_TOUCH_DOWN → GESTURE_PINCH` when accumulated `mSpanChange > 35.0f || mFocusChange > 35.0f` (`L362-L366`).
- **`mMaxTapTimeoutTask`**: Delay = `max(0, StaticPrefs::apz_max_tap_time() - block->GetTimeSinceBlockStart())` (`300 ms` default, `StaticPrefList.yaml:719-722`). Crucially subtracts time already spent waiting on main-thread content response (`L668-L672`)!
- **`mLongTapTimeoutTask`**: Delay = `max(0, StaticPrefs::ui_click_hold_context_menus_delay() - block->GetTimeSinceBlockStart())` (`500 ms` default, `StaticPrefList.yaml:20861-20864`, `L633-L638`).
- **`GESTURE_ONE_TOUCH_PINCH` (QuickScale)**:
  - Enabled by `AllowOneTouchPinch()` = `apz.one_touch_pinch.enabled` (`@IS_ANDROID@`) `&& ZoomConstraintsAllowZoom()` ([`AsyncPanZoomController.cpp#L2389-L2392`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L2389-L2392)).
  - `ONE_TOUCH_PINCH_SPEED = 0.005f` (`L42`).
  - Computes `currentSpan = current.y - mOneTouchPinchStartPosition.y` (`L59-L65`) and `effectiveSpan = 1.0f + |currentSpan| * 0.005f`; if `currentSpan < 0` (dragging **up**), inverts to `effectiveSpan = 1.0f / effectiveSpan` (`L408-L416` — dragging down zooms **in**, dragging up zooms **out**, matching Android Maps/Chrome QuickScale!).
- **Pinch locking** (`AsyncPanZoomController::HandlePinchLocking()`, [`AsyncPanZoomController.cpp#L3772-L3827`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L3772-L3827)):
  - Only runs for `PinchGestureInput::TOUCH` (not touchpad/one-touch). Uses a rolling buffer `mPinchEventBuffer` of age `apz.pinch_lock.buffer_max_age = 80 ms`.
  - Locks pinch into a two-finger pan (`mPinchLocked = true`) when `spanDistance < span_lock_threshold * DPI` (`1/32 in`) **and** `focusChange.Length() > scroll_lock_threshold * DPI` (`1/16 in`).
  - In `PINCH_STICKY` (mode `2`, default; `0 = PINCH_FREE`, `1 = PINCH_STANDARD`), unlocks when `spanDistance > span_breakout_threshold * DPI` (`1/32 in`).

---

### 12.2.5 Overscroll Rubber-Band Physics & `OverscrollHandoffState`

In [`gfx/layers/apz/src/Axis.cpp#L136-L245`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/Axis.cpp#L136-L245):
- **Active drag resistance (`Axis::ApplyResistance`, `L136-L149`)**:
  $$\text{resistanceFactor} = \frac{1 - |o| / L_{\text{comp}}}{16}, \quad \Delta o = \operatorname{clamp}\!\left(\Delta_{\text{req}} \cdot \max(0, \text{resistanceFactor}),\; -8.0,\; +8.0\right)$$
  where $o$ is current overscroll and $L_{\text{comp}}$ is `GetCompositionLength()`. Tends to `1/16` near zero overscroll and `0` as overscroll approaches the viewport length, **clamped to ±8 ParentLayer pixels per event**!
- **Diagonal overscroll suppression** ([`AsyncPanZoomController.cpp#L4037-L4044`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L4037-L4044)): Zeros out the minor axis's overscroll when `aPanDistance.x < min_pan_distance_ratio * aPanDistance.y` (`apz.overscroll.min_pan_distance_ratio = 1.0f`).
- **Release snap-back (`Axis::StartOverscrollAnimation`, `L196-L208`)**: Halves incoming velocity and clamps to `±apz.overscroll.max_velocity` (`±10` px/ms), converts to px/s (`* 1000.0`), and runs `AxisPhysicsMSDModel` with `apz.overscroll.spring_stiffness = 200` and `apz.overscroll.damping = 1.1` (slightly **over-damped**, preventing bounce past 0!). Also clamps immediately to `0` if the spring tries to cross the boundary (`L220-L228`) and ends at `mMSDModel.IsFinished(1.0)` (`< 1 px` displacement and `<= 2 px/s` speed). When `OverscrollAnimation::DoSample()` finishes, it queues a deferred `ScrollSnap(IntendedEndPosition)` runnable ([`Overscroll.h#L49-L64`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/Overscroll.h#L49-L64)).
- **Overscroll effect hierarchy** ([`gfx/layers/apz/src/Overscroll.h#L135-L253`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/Overscroll.h#L135-L253)): `OverscrollEffectBase` → `GenericOverscrollEffect` (desktop rubber-band) and `WidgetOverscrollEffect` (Android `EdgeEffect` stretch/glow via `GeckoContentController`).
- **`OverscrollHandoffChain::FindScrollTarget()`** ([`gfx/layers/apz/src/OverscrollHandoffState.cpp#L143-L180`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/OverscrollHandoffState.cpp#L143-L180)): Walks inner→outer intersecting `allowed &= mChain[i]->GetAllowedHandoffDirections()`, stopping immediately when `allowed.isEmpty()`.

---

### 12.2.6 Complete `StaticPrefList.yaml` Defaults Table

All verified verbatim from [`modules/libpref/init/StaticPrefList.yaml`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml):

| Preference | Line | Type | Default Value | Units / Notes |
|---|---:|---|---|---|
| `apz.allow_immediate_handoff` | L418 | `RelaxedAtomicBool` | `false` | Restricts single input block to one APZC |
| `apz.allow_zooming` | L423 | `RelaxedAtomicBool` | `true` | Enables APZ pinch-zoom |
| `apz.max_zoom` / `apz.min_zoom` | L428 / L433 | `AtomicFloat` | `10.0f` / `0.25f` | Resolution scale limits |
| `apz.allow_zooming_out` | L438 | `RelaxedAtomicBool` | `false` | Disallows zooming below initial scale on desktop |
| `apz.android.chrome_fling_physics.friction` | L444 | `AtomicFloat` | `0.015f` | `#ifdef ANDROID` |
| `apz.android.chrome_fling_physics.inflexion` | L449 | `AtomicFloat` | `0.35f` | `#ifdef ANDROID`, clamped `[0, 1]` |
| `apz.android.chrome_fling_physics.stop_threshold` | L454 | `AtomicFloat` | `0.1f` | `#ifdef ANDROID`, ParentLayer px |
| `apz.axis_lock.mode` | L501 | `RelaxedAtomicInt32` | `2` | `AxisLockMode::STICKY` |
| `apz.axis_lock.lock_angle` | L487 | `AtomicFloat` | `float(M_PI / 6.0)` | **30°** (`0.5236 rad`) |
| `apz.axis_lock.direct_pan_angle` | L481 | `AtomicFloat` | `float(M_PI / 3.0)` | **60°** (`1.0472 rad`), for `pan-x` / `pan-y` |
| `apz.axis_lock.breakout_angle` | L470 | `AtomicFloat` | `float(M_PI / 8.0)` | **22.5°** (`0.3927 rad`) |
| `apz.axis_lock.breakout_threshold` | L476 | `AtomicFloat` | `1.0f / 32.0f` | `0.03125` screen inches |
| `apz.content_response_timeout` | L506 | `RelaxedAtomicInt32` | `400` | milliseconds |
| `apz.doubletapzoom.defaultzoomin` | L377 | `AtomicFloat` | `1.2f` | Scale factor |
| `apz.fastpath_apz_aware_listener.enabled` | L548 | `RelaxedAtomicBool` | `true` | Bug 2031963 |
| `apz.fling_accel_base_mult` / `supplemental_mult` | L571 / L576 | `AtomicFloat` | `1.0f` / `1.0f` | Consecutive fling boost multipliers |
| `apz.fling_accel_min_fling_velocity` / `min_pan_velocity` | L581 / L586 | `AtomicFloat` | `1.5f` / `0.8f` | Velocity thresholds |
| `apz.fling_accel_max_pause_interval_ms` | L591 | `RelaxedAtomicInt32` | `50` | milliseconds |
| `apz.fling_curve_function_{x1,y1,x2,y2}` | L596–L614 | `float` | `0.0f, 0.0f, 1.0f, 1.0f` | Linear identity cubic-bezier |
| `apz.fling_curve_threshold_inches_per_ms` | L616 | `AtomicFloat` | `-1.0f` | Disabled when `<= 0` |
| `apz.fling_friction` | L621 | `AtomicFloat` | `0.002f` | Desktop exponential friction |
| `apz.fling_min_velocity_threshold` | L626 | `AtomicFloat` | `0.5f` | Min velocity to initiate fling |
| `apz.fling_stop_on_tap_threshold` | L631 | `AtomicFloat` | `0.05f` | Fast-fling tap-stop threshold |
| `apz.fling_stopped_threshold` | L636 | `AtomicFloat` | `0.01f` | Desktop stop cutoff |
| `apz.max_tap_time` | L719 | `RelaxedAtomicInt32` | `300` | milliseconds |
| `apz.max_velocity_inches_per_ms` | L724 | `AtomicFloat` | `-1.0f` | Disabled when `<= 0` |
| `apz.max_velocity_queue_size` | L729 | `uint32_t` | `5` | `SimpleVelocityTracker` queue cap |
| `apz.one_touch_pinch.enabled` | L749 | `RelaxedAtomicBool` | `@IS_ANDROID@` | QuickScale double-tap-drag zoom |
| `apz.overscroll.enabled` | L754 | `RelaxedAtomicBool` | `true` | Enables rubber-band / widget overscroll |
| `apz.overscroll.min_pan_distance_ratio` | L767 | `AtomicFloat` | `1.0f` | Suppresses minor-axis overscroll |
| `apz.overscroll.stop_distance_threshold` | L772 | `AtomicFloat` | `5.0f` | pixels |
| `apz.overscroll.spring_stiffness` | L777 | `AtomicFloat` | `200` | MSD spring constant `k` |
| `apz.overscroll.damping` | L782 | `AtomicFloat` | `1.1` | MSD damping ratio `ζ` (over-damped) |
| `apz.overscroll.max_velocity` | L787 | `AtomicFloat` | `10` | Max px/ms entering snap-back |
| `apz.pinch_lock.mode` | L803 | `RelaxedAtomicInt32` | `2` | `PINCH_STICKY` |
| `apz.pinch_lock.scroll_lock_threshold` | L808 | `AtomicFloat` | `1.0f / 16.0f` | `0.0625` screen inches |
| `apz.pinch_lock.span_lock_threshold` | L818 | `AtomicFloat` | `1.0f / 32.0f` | `0.03125` screen inches |
| `apz.pinch_lock.span_breakout_threshold` | L813 | `AtomicFloat` | `1.0f / 32.0f` | `0.03125` screen inches |
| `apz.pinch_lock.buffer_max_age` | L823 | `uint32_t` | `80` | milliseconds |
| `apz.second_tap_tolerance` | L849 | `AtomicFloat` | `0.5f` | screen inches |
| `apz.touch_start_tolerance` | L882 | `AtomicFloat` | `0.1f` | screen inches |
| `apz.touch_move_tolerance` | L872 | `AtomicFloat` | `0.1f` | screen inches |
| `apz.velocity_bias` | L887 | `AtomicFloat` | `0.0f` | Displayport bias (NOT tracker smoothing!) |
| `apz.velocity_relevance_time_ms` | L892 | `RelaxedAtomicUint32` | `100` | milliseconds |
| `apz.zoom_animation_duration_ms` | L947 | `RelaxedAtomicInt32` | `250` (Android) / `350` (other) | milliseconds |
| `browser.ui.zoom.force-user-scalable` | L2326 | `RelaxedAtomicBool` | `false` | Accessibility zoom override |
| `ui.click_hold_context_menus.delay` | L20861 | `RelaxedAtomicInt32` | `500` | Long-tap timer (ms) |
| `dom.w3c_pointer_events.implicit_capture` | L6213 | `bool` | `true` | Implicit touch pointer capture |
| `dom.w3c_pointer_events.dispatch_click_on_pointer_capturing_element` | L6221 | `bool` | `true` | PE Level 3 click target |
| `dom.w3c_pointer_events.dispatch_click_on_pointer_capturing_element.except_touch` | L6228 | `bool` | `true` | Chrome-compat exception for touch taps |
| `dom.w3c_touch_events.enabled` | L6245 | `int32_t` | `0` (macOS) / `2` (other) | `0`=off, `1`=on, `2`=autodetect |
| `dom.w3c_touch_events.legacy_apis.enabled` | L6236 | `bool` | `@IS_ANDROID@` | `document.createTouch`, etc. |

---

## 12.3 DOM `PointerEventHandler`, `TouchManager` & Passive Listener Defaults

### 12.3.1 `PointerEventHandler` Architecture & Pointer Capture State Machine

All pointer state in [`dom/events/PointerEventHandler.cpp`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/PointerEventHandler.cpp) and [`PointerEventHandler.h`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/PointerEventHandler.h) is **process-global static**:
- `sPointerCaptureList`: `nsClassHashtable<nsUint32HashKey, PointerCaptureInfo>*` (`L58-L59`) — maps `pointerId → { mPendingElement, mOverrideElement }`.
- `sActivePointersIds`: `nsClassHashtable<nsUint32HashKey, PointerInfo>*` (`L63`) — stores `mIsActive`, `mInputSource`, `mIsPrimary`, `mFromTouchEvent`, `mPreventMouseEventByContent`.

Key methods:
- **`RequestPointerCaptureById()` / `SetPointerCaptureById()` (`L488-L516`)**: Updates `entry.Data()->mPendingElement = aElement` and, inside an OOP content process, notifies `BrowserChild::SendRequestPointerCapture(aPointerId, ...)` (rolling back via `ReleasePointerCaptureById` on failure).
- **`ReleasePointerCaptureById()` (`L527-L538`)**: Sends `BrowserChild::SendReleasePointerCapture(aPointerId)` and nulls `mPendingElement` (`mOverrideElement` stays set until `CheckPointerCaptureState` fires `lostpointercapture`!).
- **`ImplicitlyCapturePointer()` (`L842-L860`)**: Called on `ePointerDown`. Checks `IsPointerEventImplicitCaptureForTouchEnabled()` (`dom.w3c_pointer_events.implicit_capture`, default `true`) and `pointerEvent->mFromTouchEvent`, then calls `RequestPointerCaptureById(pointerEvent->pointerId, target->AsElement())`.
- **`ProcessPointerCaptureForTouch()` (`L708-L727`)**: Iterates all touches where `TouchManager::ShouldConvertTouchToPointer(touch, aEvent)` is true; if `info->mPendingElement != info->mOverrideElement`, synthesizes an `eVoidEvent` `WidgetPointerEvent` and runs `CheckPointerCaptureState()`.
- **`CheckPointerCaptureState()` (`L730-L795`)**:
  1. Updates `captureInfo->mOverrideElement = captureInfo->mPendingElement` **before** dispatching DOM events (re-entrancy safety if a listener mutates capture!); removes entry if `Empty()`.
  2. Fires `lostpointercapture` on old `overrideElement`.
  3. **Re-checks `pendingElement->IsInComposedDoc()` (`L762`)** in case the `lostpointercapture` handler detached the new target — if detached, clears `mOverrideElement` and skips `gotpointercapture`!
  4. Fires `gotpointercapture` on `pendingElement`.
  5. Sets `aEvent->mSynthesizeMoveAfterDispatch = true` (`L790-L794`) when releasing capture on a hovering pointer (skipped for `ePointerCancel` and non-hovering `ePointerUp`).
- **DOM removal handling (`ReleaseIfCaptureByDescendant()`, `L965-L978`)**: When a node is detached from the tree, iterates `sPointerCaptureList` and calls `ReleasePointerCaptureById()` for any `mPendingElement->IsInclusiveDescendantOf(aContent)`. `lostpointercapture` is subsequently dispatched during the next pointer event's `CheckPointerCaptureState()`.
- **Compatibility mouse event suppression (`PreHandlePointerEventsPreventDefault` / `PostHandlePointerEventsPreventDefault`, `L981-L1036`)**: When content calls `preventDefault()` on a primary active `ePointerDown`, sets `pointerInfo->mPreventMouseEventByContent = true`, prevents default on the underlying widget event, and marks `mFlags.mOnlyChromeDispatch = true`. Cleared on `ePointerUp`.
- **Touch `identifier` → `pointerId` conversion (`InitPointerEventFromTouch()`, `L1056-L1095`)**:
  - **Direct 1:1 assignment**: `aPointerEvent.pointerId = aTouch.Identifier();` (`L1080`, zero offset!).
  - `mIsPrimary`: `!HasActiveTouchPointer()` on `eTouchStart`; cached `GetPointerPrimaryState(aTouch.Identifier())` thereafter (`L1075-L1078`).
  - `mWidth = aTouch.RadiusX(CallerType::System)`, `mHeight = aTouch.RadiusY(CallerType::System)`, `mPressure = aTouch.mForce`, `mFromTouchEvent = true`.
- **Touch `DispatchPointerFromMouseOrTouch()` (`L1400-L1484`)**:
  - For `eTouchStart`, reuses the already hit-tested `touch->mTarget` (`shell->HandleEventWithTarget`).
  - For `eTouchMove` / `eTouchEnd` / `eTouchCancel` / `eTouchPointerCancel`, calls `shell->HandleEvent()` so Pointer Events re-hit-test dynamically (unless pointer capture redirects them to `mOverrideElement`!).
- **Click target on touch vs mouse (`ShouldDispatchClickEventOnCapturingElement()`, `L155-L179`)**: Although Pointer Events Level 3 specifies dispatching `click` on the element capturing at `pointerup`, `dom.w3c_pointer_events.dispatch_click_on_pointer_capturing_element.except_touch` defaults to **`true`**, returning `false` for touch taps to match Chrome compatibility (`L169-L178`).
- **`click` as `PointerEvent`**: `ePointerClick` and `ePointerAuxClick` ([`widget/EventMessageList.inc#L105-L106`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/widget/EventMessageList.inc#L105-L106)) are unconditionally constructed as `WidgetPointerEvent` in [`EventStateManager::InitAndDispatchClickEvent()` (`dom/events/EventStateManager.cpp#L6429-L6442, L6599-L6601`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/EventStateManager.cpp#L6429-L6442) and wrapped via `NS_NewDOMPointerEvent` in [`EventDispatcher.cpp#L1590-L1592`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/EventDispatcher.cpp#L1590-L1592). The legacy pref `dom.w3c_pointer_events.dispatch_click_as_pointer_event` has been removed.

---

### 12.3.2 `pointercancel` Construction (`eTouchPointerCancel`) & Coalesced Events

- **`pointercancel` when APZ takes over**: In [`APZEventState::ProcessTouchEvent()` (`gfx/layers/apz/util/APZEventState.cpp#L361-L375`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/util/APZEventState.cpp#L361-L375), when `aApzResponse == nsEventStatus_eConsumeDoDefault && MainThreadAgreesEventsAreConsumableByAPZ()`, Gecko dispatches a synthetic **non-cancelable** `WidgetTouchEvent` with message **`eTouchPointerCancel`** (not `eTouchCancel`, so Touch Events can keep flowing if needed!).
  - [`TouchManager::PreHandleEvent()` (`layout/base/TouchManager.cpp#L425-L445`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/TouchManager.cpp#L425-L445) sets `info.mConvertToPointer = false` in `sCaptureTouchList` so subsequent `touchmove`/`touchend` stop emitting pointer events.
  - [`PointerEventHandler::ToPointerEventMessage()` (`PointerEventHandler.cpp#L1155-L1157`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/PointerEventHandler.cpp#L1155-L1157) maps both `eTouchCancel` and `eTouchPointerCancel` to `ePointerCancel`.
  - `MainThreadAgreesEventsAreConsumableByAPZ()` (`APZEventState.cpp:378-418`) allows 1 touch if `HORIZONTAL_PAN || VERTICAL_PAN`, 2 touches if both allow `PINCH_ZOOM`, and returns `false` for `>= 3` touches.
- **`getCoalescedEvents()` & `getPredictedEvents()`**:
  - Low-level APZ input carries `SingleTouchData::mHistoricalData` (`CopyableTArray<HistoricalTouchData>` with `mTimeStamp`, `mScreenPoint`, `mLocalScreenPoint`, `mRadius`, `mRotationAngle`, `mForce`) in [`widget/InputData.h#L166-L178`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/widget/InputData.h#L166-L178).
  - [`PointerEvent::GetCoalescedEvents()` (`dom/events/PointerEvent.cpp#L434-L506`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/PointerEvent.cpp#L434-L506) reads `widgetEvent->mCoalescedWidgetEvents` (copied from `touch->mCoalescedWidgetEvents` at `PointerEventHandler.cpp:1439`). If empty, `EnsureFillingCoalescedEvents()` populates a single cloned non-cancelable, non-bubbling `WidgetPointerEvent` via `InitCoalescedEventFromPointerEvent()` (`PointerEventHandler.cpp:1098-1126`).
  - `PointerEvent::GetPredictedEvents()` (`PointerEvent.cpp:508-521`) only returns script-constructed `mPredictedEvents` — **native predicted events are not yet implemented** (`XXX bug 1550461`).

---

### 12.3.3 `TouchManager` — Target Retention Across DOM Removal

Per W3C Touch Events, `touchmove`, `touchend`, and `touchcancel` must continue firing on the original `touchstart` target even if JS removes that element from the DOM mid-gesture. Gecko enforces this via `TouchManager::sCaptureTouchList` (`nsTHashMap<nsUint32HashKey, TouchInfo>`) in [`layout/base/TouchManager.cpp`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/TouchManager.cpp) (invoked from [`PresShell.cpp#L9559-L9566`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/PresShell.cpp#L9559-L9566)):
- On single-touch `eTouchStart` (`L266-L279`), calls `EvictTouches()`, caches `sCaptureTouchLayersId` (locking the entire multi-touch session to the first touch's document!), and stores `TouchInfo{ touch, GetNonAnonymousAncestor(touch->mOriginalTarget), /* mConvertToPointer */ true }` (`L295-L297`).
- On `eTouchMove` (`L336-L345`) and `eTouchEnd` / `eTouchCancel` (`L407-L415`):
  ```cpp
  nsCOMPtr<EventTarget> targetPtr = oldTouch->mOriginalTarget;
  nsCOMPtr<nsINode> targetNode(do_QueryInterface(targetPtr));
  if (!targetNode->IsInComposedDoc()) {
    targetPtr = info.mNonAnonymousTarget;
  }
  touch->SetTouchTarget(targetPtr);
  ```
  - For normal (non-anonymous) DOM nodes removed from the document, `info.mNonAnonymousTarget` **is** that detached node itself, keeping the touch stream bound to it (`sCaptureTouchList` holds a strong reference until `eTouchEnd` / `eTouchCancel` removes the entry at `L415`!).
  - For native anonymous content (NAC, e.g., inside `<input>`), `GetNonAnonymousAncestor()` (`L58-L64`) walked out via `FindFirstNonChromeOnlyAccessContent()`, avoiding orphaned NAC dispatch.
- **Zero-delta first `touchmove` guarantee** (`L362-L375`): Even when no touch point coordinates changed (`!haveChanged`), the **first** `touchmove` after `touchstart` (`aTouchIsNew`) is forcibly dispatched with `mTouches[0]->mChanged = true` so listeners still get a chance to call `preventDefault()`; subsequent unchanged `touchmove`s call `InputAPZContext::SetDropped()` and return `false`.

---

### 12.3.4 Document-Level Passive Listener Intervention

Unconditional (no `dom.event.passive.default` pref remains!) in [`EventListenerManager::MaybeMarkPassive()` (`dom/events/EventListenerManager.cpp#L880-L916`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/EventListenerManager.cpp#L880-L916):
- Applies when `aPassive` option was **omitted** on the main thread.
- Events affected (`IsDefaultPassiveWhenOnRoot`): `eTouchStart`, `eTouchMove`, `eWheel`, `eLegacyMouseLineOrPageScroll` (`DOMMouseScroll`), and `eLegacyMousePixelScroll` (`MozMousePixelScroll`).
- Targets affected (`IsRootEventTarget`): `window` (`IsInnerWindow()`), `document`, `document.documentElement` (`GetRootElement()`), and `document.body` (`GetBody()`).
- Note: `touchend` and `touchcancel` are **not** defaulted to passive.

---

## 12.4 Touch Target Inflation (`PositionedEventTargeting.cpp`)

Implemented in [`layout/base/PositionedEventTargeting.cpp`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/PositionedEventTargeting.cpp) (logging via `MOZ_LOG="event.retarget:4"`).

### 12.4.1 Platform Asymmetric Radius Defaults (`StaticPrefList.yaml#L20871-L20971`)

| Preference | `#ifdef ANDROID` | `#else` (Desktop / non-Android) |
|---|---:|---:|
| `ui.touch.radius.enabled` | `true` | `false` |
| `ui.touch.radius.topmm` | **`2` mm** | **`12` mm** |
| `ui.touch.radius.rightmm` | **`3` mm** | **`8` mm** |
| `ui.touch.radius.bottommm` | **`2` mm** | **`4` mm** |
| `ui.touch.radius.leftmm` | **`3` mm** | **`8` mm** |
| `ui.touch.radius.single_touch.treat_clickable_as_touchable` | `true` | `true` |
| `ui.mouse.radius.enabled` | `true` | `false` |
| `ui.mouse.radius.{top,right,bottom,left}mm` | `2, 3, 2, 3` mm | `12, 8, 4, 8` mm |
| `ui.mouse.radius.reposition` | `true` | `false` |
| `ui.mouse.radius.inputSource.touchOnly` | `true` | `true` |

> **Notable difference**: Desktop non-Android defaults preserve the classic **3:1 vertical fat-finger parallax bias** (`topmm = 12` vs `bottommm = 4`, looking upward from the contact point because users visually aim above their finger pad). On modern **Android**, Gecko uses tighter **2 mm vertical / 3 mm horizontal** radii (`#ifdef ANDROID`; any further override in `mobile/android` prefs files is `[unverified]`).
>
> Also note `ui.touch.radius.single_touch.treat_clickable_as_touchable = true` (`PositionedEventTargeting.cpp:125-135`): single-finger `touchstart` uses `SearchType::TouchableOrClickable` (because implicit touch pointer capture will bind the `touchstart` target!), whereas multi-touch falls back to `SearchType::Touchable` only (elements with touch listeners).

### 12.4.2 `FindFrameTargetedByInputEvent()` & `GetClosest()` Scoring

1. **Exact point hit-test** (`L736-L779`): Calls `nsLayoutUtils::GetFrameForPoint()`. Exits early if targeting is disabled, `EventRetargetSuppression::IsActive()`, mouse event isn't from `MOZ_SOURCE_TOUCH` (when `touchOnly`), or `targetContent->IsEditable()`.
2. **Scoping guards**: Restricts candidates to the exact target's document (`restrictToDescendants`, `L766-L771`) and nearest explicit positive `z-index` ancestor (`FindZIndexAncestor()`, `L714-L726`).
3. **Candidate visibility & occlusion (`GetClosest()`, `L556-L710`)**:
   - Computes each candidate's **clipped border box** via `DOMIntersectionObserver::Intersect(aInput, aFrame, BoxToUse::Border)` (`GetClippedBorderBox()`, `L494-L522`).
   - Intersects against a shrinking `nsRegion exposedRegion(aTargetRect)` in front-to-back paint order (`region.And(exposedRegion, clippedBorderBox)`); subtracts `region` from `exposedRegion` whenever `preservesAxisAlignedRectangles` is true, so **occluded elements beneath opaque boxes cannot steal taps**!
   - Filters candidates by `SearchType` (`Clickable` via `GetClickableAncestor`, `Touchable` via `GetTouchableAncestor`, or `TouchableOrClickable`).
   - Prefers nested clickable descendants over enclosing clickable ancestors (`IsProperAncestorFrameCrossDoc`, `L652-L683`), unless the descendant shares the same ancestor handler (e.g., `<span>` inside `<div onclick>`).
4. **Distance scoring (`ComputeDistanceFromRect()` / `ComputeDistanceFromRegion()`, `L447-L470`)**:
   ```cpp
   nscoord dx = std::max(0, std::max(aRect.x - aPoint.x, aPoint.x - aRect.XMost()));
   nscoord dy = std::max(0, std::max(aRect.y - aPoint.y, aPoint.y - aRect.YMost()));
   return NS_hypot(dx, dy);
   ```
   - Pure **Euclidean distance** (`NS_hypot`) in app units (`1/60` CSS px) to the closest exposed sub-rect of `region`. Zero area tie-breaking bonus (unlike Blink's overlap/distance hybrid). Short-circuits immediately on `bestDistance == 0.0`.
   - **Stale comment warning**: The file header comment (`L86-L91`) still claims Manhattan distance and a visited-link weight multiplier (`visitedWeight`), neither of which exists in the current implementation (`visitedWeight` was removed).

---

## 12.5 Related CSS Properties in Gecko / Stylo Source

### 12.5.1 `overscroll-behavior` (`Auto`, `Contain`, `Chain`, `None`), Root Propagation, Pull-to-Refresh & Dynamic Toolbar

- **Stylo enum** ([`servo/components/style/values/specified/box.rs#L1117-L1122`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/servo/components/style/values/specified/box.rs#L1117-L1122); longhands `-x`, `-y`, `-block`, `-inline` in [`longhands.toml#L1604-L1644`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/servo/components/style/properties/longhands.toml#L1604-L1644), `affects = "paint"`):
  ```rust
  pub enum OverscrollBehavior { Auto, Contain, Chain, None }
  ```
- **2×2 Matrix in `Axis.cpp`** ([`gfx/layers/apz/src/Axis.cpp#L514-L526`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/Axis.cpp#L514-L526)):

  | `StyleOverscrollBehavior` | `OverscrollBehaviorAllowsHandoff()` | `OverscrollBehaviorAllowsOverscrollEffect()` |
  |---|---|---|
  | `Auto` | `true` | `true` |
  | `Contain` | `false` | `true` |
  | `Chain` | `true` | `false` |
  | `None` | `false` | `false` |

- **Stored in**: `OverscrollBehaviorInfo{ mBehaviorX, mBehaviorY }` inside `ScrollMetadata` ([`gfx/layers/FrameMetrics.h#L736-L751`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/FrameMetrics.h#L736-L751)). Note `AsyncPanZoomController::GetOverscrollableDirections()` ([`AsyncPanZoomController.cpp#L4049-L4069`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L4049-L4069)) also checks `mX.CanScroll()` / `mY.CanScroll()` and suppresses overscroll on single-line text controls (`mScrollMetadata.GetDisregardedDirection()`).
- **Inactive scrollframe safety (`eRequiresTargetConfirmation`)**: In [`ScrollContainerFrame.cpp#L4361-L4374`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/ScrollContainerFrame.cpp#L4361-L4374), any inactive scrollframe with non-`Auto` `overscroll-behavior` sets `CompositorHitTestFlags::eRequiresTargetConfirmation` so APZ drops events on content-response timeout instead of violating `overscroll-behavior` by scrolling the enclosing scroll container!
- **Propagation from `<html>` vs `<body>`**:
  - [`ScrollContainerFrame::GetOverscrollBehaviorInfo()` (`ScrollContainerFrame.cpp#L4795-L4804`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/ScrollContainerFrame.cpp#L4795-L4804) reads `GetFrameForStyle()` (`L6220-L6228`), which for `mIsRoot` returns `PresContext()->FrameConstructor()->GetRootElementStyleFrame()` — **`<html>` only, NOT `<body>`** (unlike `overflow`, which reads `presContext->GetViewportScrollStylesOverride()` at `L4823`!). Thus setting `overscroll-behavior-y: none` solely on `<body>` does **not** disable pull-to-refresh on the root viewport in Gecko unless also set on `<html>` (matching the CSS Overscroll Behavior spec!).
- **Pull-to-Refresh (`HandoffConsumer::PullToRefresh`)**:
  - [`AsyncPanZoomController::GetAllowedHandoffDirections()` (`AsyncPanZoomController.cpp#L2430-L2454`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L2430-L2454) distinguishes `HandoffConsumer::Scrolling` from `HandoffConsumer::PullToRefresh` ([`APZUtils.h#L192`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/APZUtils.h#L192)). Per **Bug 1902313**, `BlocksPullToRefreshForOverflowHidden()` suppresses pull-to-refresh when `IsRootContent() && mOverflowY == StyleOverflow::Hidden` to match Chrome.
  - Populated into `APZHandledResult::mOverscrollDirections` in [`gfx/layers/apz/src/APZBridge.cpp#L31-L54`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/APZBridge.cpp#L31-L54) for GeckoView / Fenix's pull-to-refresh controller.
- **Dynamic Toolbar (Fenix / Android)**:
  - `AxisY::CanVerticalScrollWithDynamicToolbar()` ([`Axis.cpp#L731-L737`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/Axis.cpp#L731-L737)) compares `GetPageLength()` against `GetCompositionLengthWithoutDynamicToolbar()`; [`ArePointerEventsConsumable()` (`AsyncPanZoomController.cpp#L1023-L1028`)](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L1023-L1028) treats the root APZC as vertically pannable whenever there is room to collapse the dynamic toolbar!
- **History Back/Forward Swipe (`SwipeTracker`)**: [`widget/SwipeTracker.cpp#L21-L50`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/widget/SwipeTracker.cpp#L21-L50) uses an `AxisPhysicsMSDModel` with `kSpringForce = 250.0`, damping ratio `1.0` (critically damped), and `kSwipeSuccessThreshold = 0.25`.

---

### 12.5.2 `scroll-snap-type` / `scroll-snap-align` / `scroll-snap-stop`

- **Stylo types** ([`box.rs#L913-L1096`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/servo/components/style/values/specified/box.rs#L913-L1096), `longhands.toml#L1842-L1866`):
  - `ScrollSnapType{ axis: ScrollSnapAxis, strictness: ScrollSnapStrictness }` (`None`, `Mandatory`, `Proximity`).
  - `ScrollSnapAlign{ block: ScrollSnapAlignKeyword, inline: ScrollSnapAlignKeyword }`.
  - `ScrollSnapStop`: `Normal | Always`.
- **Snap resolution** (`CalcSnapPoints` & `ScrollSnapUtils::GetSnapPointForDestination()` in [`layout/generic/ScrollSnap.cpp#L31-L74, L559-L602`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/ScrollSnap.cpp#L559-L602)):
  - **Proximity threshold**: **NOT `200px`!** Hardcoded `constexpr float proximityRatio = 0.3;` (`L590`, matching WebKit's 30% of `aSnapportSize` along each axis — `scroll-padding`-deflated scrollport from `ScrollContainerFrame::GetSnapportSize()` at [`ScrollContainerFrame.cpp#L6239-L6244`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/ScrollContainerFrame.cpp#L6239-L6244)!).
  - **No `apz.scrollsnap.*` prefs**; scroll-snap animation uses `ScrollAnimationKind::SmoothMsd` ([`APZPublicUtils.h#L86-L90`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/public/APZPublicUtils.h#L86-L90)) controlled by [`StaticPrefList.yaml#L11725-L11769`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L11725-L11769):
    - `layout.css.scroll-snap.damping-ratio = 1.0f` (critically damped)
    - `layout.css.scroll-snap.spring-constant = 250.0f`
    - `layout.css.scroll-snap.prediction-max-velocity = 2000`
    - `layout.css.scroll-snap.prediction-sensitivity = 0.750f`

---

### 12.5.3 `user-select` & `AccessibleCaretEventHub`

- **Stylo enum** ([`servo/components/style/values/specified/ui.rs#L154-L163`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/servo/components/style/values/specified/ui.rs#L154-L163), [`longhands.toml#L2206-L2213`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/servo/components/style/properties/longhands.toml#L2206-L2213)):
  - Unprefixed `user-select` with `extra_prefixes = ["moz", "webkit"]` (supports `-moz-user-select` and `-webkit-user-select`).
  - Variants in Gecko: `Auto`, `Text`, `None` (`#[parse(aliases = "-moz-none")]`), `All`. (`Contain` is gated behind `#[cfg(feature = "servo")]` and **not** parsed in Gecko!)
- **Used-value resolution** (`UsedUserSelectRecurse` / `nsIFrame::IsSelectable()`, [`nsIFrame.cpp#L4999-L5038`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L4999-L5038)):
  - Forces `StyleUserSelect::Text` on `IsTextInputFrame()` and `ContentIsEditable()` (even if `user-select: none` is set, matching Chrome!).
  - Walks `nsLayoutUtils::GetParentOrPlaceholderFor(aFrame)` when `Auto`.
  - Non-editable `<button>` defaults to `StyleUserSelect::None` when `ForSelectionStart::Yes` (prevents accidental selection on tap/drag inside a button while allowing cross-button selection started outside!).
- **Android touch selection handles (`AccessibleCaretEventHub`)**: [`layout/base/AccessibleCaretEventHub.cpp#L45-L275`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/AccessibleCaretEventHub.cpp#L45-L275) implements a 6-state FSM: `NoActionState`, `PressCaretState`, `DragCaretState`, `PressNoCaretState`, `ScrollState`, `LongTapState`. When a touch hits a caret handle (`mManager->PressCaret()`), `PressCaretState` returns `nsEventStatus_eConsumeNoDefault`, consuming both real and synthesized events so dragging a selection handle never scrolls or triggers page pointer handlers. (Exact line inside `AccessibleCaretManager.cpp` invoking `IsSelectable()` is `[unverified]`.)

---

### 12.5.4 `pointer-events` & Interaction with `touch-action`

- **Stylo enum** ([`ui.rs#L274-L293`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/servo/components/style/values/specified/ui.rs#L274-L293); inherited in `inherited_ui`, [`longhands.toml#L1706-L1713`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/servo/components/style/properties/longhands.toml#L1706-L1713)): `Auto`, `None`, plus all 8 SVG values (`Visiblepainted`, `Visiblefill`, `Visiblestroke`, `Visible`, `Painted`, `Fill`, `Stroke`, `All`).
- **Compositor hit-test interaction**:
  - `nsIFrame::GetCompositorHitTestInfo()` returns `CompositorHitTestInvisibleToHit` (`eVisibleToHitTest` unset!) when `Style()->PointerEvents() == StylePointerEvents::None` (`nsIFrame.cpp:12554-12556`).
  - However, `UpdateCurrentHitTestInfo()` (`nsIFrame.cpp:3051-3053`) calls **`GetCompositorHitTestInfoWithoutPointerEvents()`** when updating inherited display-list builder state. Therefore:
    1. A `pointer-events: none; touch-action: none` element itself is **transparent** to touches (passes through to siblings underneath without blocking their `touch-action`).
    2. A **descendant** with `pointer-events: auto` inside a `pointer-events: none; touch-action: none` ancestor **does** inherit `touch-action: none` (both on the WebRender fast-path and in `TouchActionHelper`'s `GetInFlowParent()` walk!).
- **Main-thread hit-testing**: `nsLayoutUtils::GetFrameForPoint()` delegates to `nsLayoutUtils::GetFramesForArea()` using `nsDisplayListBuilderMode::EventDelivery` with a `1×1` app-unit rect ([`nsLayoutUtils.cpp#L2619-L2669`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/nsLayoutUtils.cpp#L2619-L2669)), skipping `pointer-events: none` frames.

---

### 12.5.5 `overflow-anchor` (`ScrollAnchorContainer`)

- **Stylo enum** ([`box.rs#L1143-L1146`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/servo/components/style/values/specified/box.rs#L1143-L1146), [`longhands.toml#L1535-L1543`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/servo/components/style/properties/longhands.toml#L1535-L1543)): `Auto | None`, gated by `layout.css.scroll-anchoring.enabled` (`affects = ""`).
- **`ScrollAnchorContainer`** ([`layout/generic/ScrollAnchorContainer.cpp#L213-L328`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/ScrollAnchorContainer.cpp#L213-L328)):
  - Disables anchoring when `mOverflowAnchor != StyleOverflowAnchor::Auto`, when `mDisabled` (anti-loop `DisablingHeuristic` triggered), or when the scroll container is still at its block-axis logical origin `0` (matches Blink, CSSWG issue #3319).
  - During an APZ async scroll (`AnimationState::APZInProgress`), `UserScrolled()` (`L312-L328`) invalidates the anchor on every refresh tick **without** resetting `mHeuristic`, preventing async touch scrolling from clobbering the anti-thrashing heuristic.

---

### 12.5.6 `touch-action` Edge Cases Matrix

| Layout Construct | Behavior in Gecko (`firefox-main` @ `3b9fb2f9da7a`) | Mechanism / Source |
|---|---|---|
| `display: inline` (non-replaced) | `touch-action` **ignored** (returns `AUTO`) | `IsLineParticipant()` in [`nsIFrame.cpp#L6553-L6555`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L6553-L6555) |
| `display: table-row` / `row-group` / `column` / `column-group` | `touch-action` **ignored** (returns `AUTO`); `table-cell` / `table` / `table-caption` **honored** | `IsInternalTableStyleExceptCell()` in [`nsIFrame.cpp#L6557-L6559`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L6557-L6559) |
| `display: contents` | `touch-action` **skipped** (no frame generated! Neither `GetInFlowParent()` nor `UpdateCurrentHitTestInfo()` visits frameless elements — unlike `IsFrameOrAncestorApzAware()` which walks `GetFlattenedTreeParent()`) | [`TouchActionHelper.cpp#L114-L116`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/util/TouchActionHelper.cpp#L114-L116), [`nsIFrame.cpp#L3025-L3026`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L3025-L3026) |
| SVG (`<svg>`, `<g>`, `<path>`, `<rect>`, `<text>`, etc.) | **Honored** — SVG frame classes do not set `LineParticipant`. Complex `<clipPath>` / `<mask>` sets `eIrregularArea`, triggering `TouchActionHelper` fallback | [`FrameClasses.py#L117-L157`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/FrameClasses.py#L117-L157), [`nsIFrame.cpp#L12582-L12590`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.cpp#L12582-L12590) |
| Shadow DOM (slotted elements) | **Crosses slot boundaries transparently** because Gecko's frame tree is constructed from the flattened DOM tree (`GetInFlowParent()` follows the flattened frame hierarchy; `nsIFrame::GetClosestFlattenedTreeAncestorPrimaryFrame()` also exists at `nsIFrame.h:1043` for 3D contexts) | [`nsIFrame.h#L1036-L1043`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsIFrame.h#L1036-L1043) |
| `position: sticky` | Sticky frames remain in-flow inside their `ScrollContainerFrame`, inheriting and applying `touch-action` normally; WebRender tracks sticky animations via `animationId` → `GetStickyPositionAnimationId()` | [`WRHitTester.cpp#L221-L238`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/WRHitTester.cpp#L221-L238) |
| `position: absolute` / `fixed` (out-of-flow) | `TouchActionHelper` uses `GetInFlowParent()` (jumps through placeholder frame to DOM ancestor rather than containing block); fixed-pos items pack `SideBits` into upper 4 bits of WebRender's `uint16_t` hit tag and install `FixedPosScrollTargetTracker` | [`TouchActionHelper.cpp#L115`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/util/TouchActionHelper.cpp#L115), [`nsDisplayList.cpp#L5919-L5920`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/painting/nsDisplayList.cpp#L5919-L5920) |
| CSS `transform` | Hit-test primitives are pushed inside WebRender's spatial node (`mCurrentSpaceAndClipChain`) so transformed hit regions rotate/scale accurately; `WRHitTester` skips APZCs whose `ScreenToApzcTransform` fails finite-precision invertibility (`1/2048` matrix / `1 px` translation epsilon). Panning vectors are mapped via `ToParentLayerCoordinates()` | [`WRHitTester.cpp#L26-L71, L159-L164`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/WRHitTester.cpp#L26-L71), [`AsyncPanZoomController.cpp#L3838-L3839`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L3838-L3839) |

---

## 12.6 Primary Source References

- **Official Firefox Source Docs — APZ**: <https://firefox-source-docs.mozilla.org/gfx/AsyncPanZoom.html>
- **MDN `touch-action`**: <https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action>
- **MDN `overscroll-behavior`**: <https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overscroll-behavior>
- **Canonical Git Repository (`mozilla-firefox/firefox`, pinned `3b9fb2f9da7aca14f092375a815b3194d58f7607`)**:
  - `servo/components/style/properties/longhands.toml`
  - `servo/components/style/values/specified/box.rs`
  - `servo/components/style/values/specified/ui.rs`
  - `gfx/src/CompositorHitTestInfo.h`
  - `gfx/layers/LayersTypes.h`
  - `gfx/layers/FrameMetrics.h`
  - `gfx/layers/AxisPhysicsModel.cpp` & `gfx/layers/AxisPhysicsMSDModel.cpp`
  - `gfx/layers/wr/HitTestInfoManager.cpp`
  - `gfx/webrender_bindings/WebRenderAPI.cpp`
  - `gfx/layers/apz/public/IAPZCTreeManager.h` & `gfx/layers/apz/public/APZPublicUtils.h`
  - `gfx/layers/apz/src/APZUtils.h`, `APZBridge.cpp`, `APZCTreeManager.cpp`, `WRHitTester.cpp`
  - `gfx/layers/apz/src/InputQueue.cpp`, `InputBlockState.h`, `InputBlockState.cpp`
  - `gfx/layers/apz/src/AsyncPanZoomController.h`, `AsyncPanZoomController.cpp`
  - `gfx/layers/apz/src/Axis.cpp`, `SimpleVelocityTracker.cpp`, `AndroidVelocityTracker.cpp`
  - `gfx/layers/apz/src/AndroidAPZ.cpp`, `AndroidFlingPhysics.cpp`, `DesktopFlingPhysics.h`, `GenericFlingAnimation.h`, `FlingAccelerator.cpp`
  - `gfx/layers/apz/src/GestureEventListener.h`, `GestureEventListener.cpp`
  - `gfx/layers/apz/src/Overscroll.h`, `OverscrollHandoffState.cpp`
  - `gfx/layers/apz/util/TouchActionHelper.cpp`, `APZEventState.cpp`
  - `layout/generic/nsIFrame.h`, `nsIFrame.cpp`, `FrameClasses.py`, `ScrollContainerFrame.cpp`, `ScrollSnap.cpp`, `ScrollAnchorContainer.cpp`
  - `layout/painting/nsDisplayList.h`, `nsDisplayList.cpp`
  - `layout/base/nsLayoutUtils.cpp`, `PresShell.cpp`, `TouchManager.cpp`, `PositionedEventTargeting.cpp`, `AccessibleCaretEventHub.cpp`
  - `layout/style/nsStyleStruct.h`
  - `dom/events/PointerEventHandler.h`, `PointerEventHandler.cpp`, `PointerEvent.cpp`, `EventListenerManager.cpp`, `EventDispatcher.cpp`, `EventStateManager.cpp`, `TouchEvent.cpp`
  - `dom/ipc/BrowserChild.cpp`
  - `widget/InputData.h`, `widget/EventMessageList.inc`, `widget/MouseEvents.h`, `widget/SwipeTracker.cpp`
  - `modules/libpref/init/StaticPrefList.yaml`
  - `testing/web-platform/meta/pointerevents/pointerevent_touch-action-pan-left-css_touch.html.ini`
  - `testing/web-platform/meta/pointerevents/pointerevent_touch-action-verification.html.ini`
  - `gfx/layers/apz/test/mochitest/helper_bug1682170_pointercancel_on_touchaction_pinchzoom.html`

---

**Navigation:** [← Ch. 13: WebKit / Safari C++, ObjC++ & Swift Source Internals](13_webkit_safari_source_internals.md) | [Master Index](../README.md) | [Ch. 15: Cross-Engine Source Verification & UA Stylesheets →](15_cross_engine_source_verification.md)
