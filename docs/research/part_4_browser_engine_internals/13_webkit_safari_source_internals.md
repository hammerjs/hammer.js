<!-- Part 4 · Browser Engine Source Internals | Chapter 13 | Internal Section Prefix: §11 -->
> **Part 4 · Browser Engine Source Internals · Chapter 13** *(Internal section prefix: `§11`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 11: WebKit Source Code Deep Dive (Touch, `touch-action`, `EventRegion`, UIKit Gestures, `PointerCaptureController`, & Related CSS)

> **Source Snapshot**: All source files, line numbers, enums, signatures, and verbatim snippets below were fetched directly from **`WebKit/WebKit`** (`main`) at commit **`61a42e4075d6e98346cd096c82cdba41861a1d32`** (`2026-12-06T07:47:45Z`).
>
> Permalink base: `https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/`
>
> **Closed-Source / Proprietary Gaps**: Items living inside Apple's internal SDK (`<WebKitAdditions/...>`) or closed-source `UIKit.framework` defaults are explicitly tagged `[unverified]`.

---

## Notable Path & Symbol Migrations (vs. Older WebKit Literature)

Many articles and issue trackers still cite pre-2024–2026 WebKit file paths and symbol names. Verified current locations at `61a42e4075d6`:

| Legacy Path / Symbol | Verified Current Path / Symbol (`61a42e4075d6`) |
| --- | --- |
| `Source/WebCore/rendering/TouchAction.h` | `Source/WebCore/platform/TouchAction.h` (+ `Source/WebCore/style/values/pointerevents/StyleTouchAction.{h,cpp}`) |
| `consumeTouchAction` in `CSSPropertyParsing.cpp` | Generated directly from `"grammar"` in `Source/WebCore/css/CSSProperties.json` |
| `computeEffectiveTouchActions()` / `effectiveTouchActions` | `computeUsedTouchAction()` / `style.usedTouchAction()` in `Source/WebCore/style/StyleAdjuster.cpp` |
| `UIWebTouchEventsGestureRecognizer` | `WKTouchEventsGestureRecognizer` (`Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.{h,mm}`) |
| `Source/WebKit/UIProcess/ios/WKDeferringGestureRecognizer.mm` | `Source/WebKit/UIProcess/Cocoa/WKDeferringGestureRecognizer.h` + `.swift` (migrated to Swift in 2026) |
| `Source/WebKit/UIProcess/ios/WebEventFactoryIOS.mm` | `Source/WebKit/Shared/ios/WebIOSEventFactory.{h,mm}` + `NativeWebTouchEventIOS.mm` |
| `Source/WebCore/page/ios/ContentChangeObserver.{h,cpp}` | `Source/WebCore/page/cocoa/ContentChangeObserver.{h,cpp}` (shared with macOS AppKit touch gestures) |
| `enum class ObservedContentChange` | `enum class ContentChange : uint8_t { None, Visibility, Indeterminate }` |
| `Source/WebCore/page/scrolling/AxisScrollSnapOffsets.cpp` | Removed; snap offset & proximity logic resides in `Source/WebCore/page/scrolling/ScrollSnapOffsetsInfo.{h,cpp}` |
| `Source/WebCore/page/ios/TouchAction.mm` | Does not exist in `WebKit/WebKit` |
| `WebPageIOS.mm` synthetic click / tap highlight | Shared in `Source/WebKit/WebProcess/WebPage/Cocoa/WebPageCocoa.mm` |
| Tap highlight overlay in `WKContentViewInteraction.mm` | Extracted to `Source/WebKit/UIProcess/Cocoa/WKClickHighlightController.mm` |
| `UIDragInteraction` delegate in `WKContentViewInteraction.mm` | Extracted to `Source/WebKit/UIProcess/ios/WKDragDropController.mm` |

---

## End-to-End Architecture Overview

```mermaid
flowchart TB
    subgraph WebContent["WebContent Process (WebCore + WebKit)"]
        CSS["CSSProperties.json grammar + StyleTouchAction"]
        ADJ["Style::Adjuster::computeUsedTouchAction & computeEventListenerRegionTypes"]
        PAINT["RenderLayerBacking::updateEventRegion (PaintPhase::EventRegion, NullGraphicsContext)"]
        ER["WebCore::EventRegion (m_region, m_touchActionRegions, m_touchEventListenerRegion)"]
        PCAL["PlatformCALayerRemote::setEventRegion -> LayerChange::EventRegionChanged (bit 40)"]
        EH["EventHandler::handleTouchEvent (WebKitAdditions on iOS)"]
        PCC["PointerCaptureController (implicit capture, cancelPointer, coalesced/predicted)"]
        CCO["ContentChangeObserver (32ms fixed window, 400ms timer, 300ms transition)"]
        CSS --> ADJ --> PAINT --> ER --> PCAL
        EH --> PCC
    end

    subgraph IPC["IPC Boundary"]
        TX["RemoteLayerTreeTransaction (EventRegion serialized via WebCoreArgumentCoders.serialization.in)"]
        TE["Messages::EventDispatcher::TouchEvent (async reply -> handled bool)"]
        CP["Messages::WebPage::CancelPointer(pointerId, documentPoint)"]
    end

    subgraph UIProc["UIProcess (iOS UIKit)"]
        RLN["RemoteLayerTreeNode::m_eventRegion"]
        HIT["WebKit::touchActionsForPoint() (synchronous on UITouchPhaseBegan)"]
        WKT["WKTouchEventsGestureRecognizer (arc4random IDs, scale/rotation, coalesced idx 0)"]
        WKA["WKTouchActionGestureRecognizer (all-or-nothing pan/pinch/double-tap block)"]
        SWP["4x UISwipeGestureRecognizer (exact == PanX / == PanY opposite-axis block)"]
        DEF["8x WKDeferringGestureRecognizer (Swift gate awaiting async IPC reply)"]
        BASE["WKBaseScrollView::_updatePanGestureToPreventScrolling (zeroes disallowed axis)"]
        TAP["WKSyntheticTapGestureRecognizer + DoubleTap + HighlightLongPress + LongPress"]
        RLN --> HIT
        WKT --> HIT
        HIT --> WKA
        HIT --> SWP
        HIT --> BASE
        WKT --> TE
        TE --> DEF
        BASE --> CP
    end

    PCAL --> TX --> RLN
    TE --> EH
    CP --> PCC
    TAP --> CCO
```

---

## 1. `WebCore::TouchAction` & CSS Style Resolution

### 1.1 `enum class TouchAction : uint8_t` & Inline Helpers

**Source**: [`Source/WebCore/platform/TouchAction.h#L33-L51`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/TouchAction.h#L33-L51)

```cpp
enum class TouchAction : uint8_t {
    Auto         = 1 << 0,
    None         = 1 << 1,
    Manipulation = 1 << 2,
    PanX         = 1 << 3,
    PanY         = 1 << 4,
    PinchZoom    = 1 << 5,
};

// https://www.w3.org/TR/pointerevents/#dfn-touch-action-values
inline bool touchActionAllowsDoubleTapToZoom(OptionSet<TouchAction> touchActions)
{
    return !touchActions.containsAny({ TouchAction::None, TouchAction::Manipulation });
}

inline bool touchActionsAllowPinchZoom(OptionSet<TouchAction> touchActions)
{
    return touchActions.containsAny({ TouchAction::Auto, TouchAction::Manipulation, TouchAction::PinchZoom });
}
```

**Key verified findings**:
- **`PanLeft`, `PanRight`, `PanUp`, `PanDown` do NOT exist in WebKit** as of `61a42e4075d6` (only 6 bits `0..5` are defined).
- **Subtle discrepancy in double-tap-to-zoom checks**:
  - Synchronously on touch-down in `WKTouchActionGestureRecognizer`, `touchActionAllowsDoubleTapToZoom()` only rejects `TouchAction::None` and `TouchAction::Manipulation` — meaning `pan-x`, `pan-y`, or `pinch-zoom` alone returns `true` here.
  - Asynchronously when a potential tap is identified (`WebPage::potentialTapAtPosition`, [`WebPageCocoa.mm#L3582-L3583`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/WebProcess/WebPage/Cocoa/WebPageCocoa.mm#L3582-L3583)), WebKit checks **`Element::allowsDoubleTapGesture()`** ([`Source/WebCore/dom/Element.cpp#L2923-L2930`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/Element.cpp#L2923-L2930)):
    ```cpp
    bool Element::allowsDoubleTapGesture() const
    {
        if (renderStyle() && !renderStyle()->touchAction().isAuto())
            return false;

        RefPtr parent = parentElement();
        return !parent || parent->allowsDoubleTapGesture();
    }
    ```
  - Thus **any** non-`auto` `touch-action` disables `_doubleTapGestureRecognizer` during a single tap via `Messages::WebPageProxy::DisableDoubleTapGesturesDuringTapIfNecessary` (and also filters out `dblclick` in `LocalFrame::nodeRespondingToDoubleClickEvent`, [`LocalFrame.cpp#L2099`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/LocalFrame.cpp#L2099)). Notice `allowsDoubleTapGesture()` walks `parentElement()` (light DOM parent, not composed tree) and does **not** reset at scrollable overflow ancestors.

### 1.2 `CSSProperties.json` Definition & Generated Parser

**Source**: [`Source/WebCore/css/CSSProperties.json#L17686-L17739`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/CSSProperties.json#L17686-L17739)

- **Inheritance**: Non-inherited (`"inherited"` is omitted, defaulting to `false`; stored under `["m_nonInheritedData", "rareData"]`).
- **Animation**: `"discrete"`.
- **Initial value**: `"auto"` (`constexpr: true`).
- **Unimplemented keywords**: `"pan-left"`, `"pan-right"`, `"pan-up"`, `"pan-down"` are all explicitly annotated `"status": "unimplemented"`.
- **`"pinch-zoom"`**: Supported in parser & enum, though still tagged `"status": "non-standard"` in `CSSProperties.json#L17716-L17718` (historical Pointer Events Level 1 artifact).
- **Parser grammar** (code-generated; there is no hand-written `consumeTouchAction` in `Source/WebCore/css/parser/`):
  ```json
  "parser": {
      "grammar": "auto | none | [ pan-x || pan-y || pinch-zoom ]@(no-single-item-opt) | manipulation",
      "grammar-comment": "Current spec grammar is 'auto | none | [ [ pan-x | pan-left | pan-right ] || [ pan-y | pan-up | pan-down ] ] | manipulation'"
  }
  ```

### 1.3 Strongly-Typed Style Representation (`Style::TouchAction`)

**Sources**:
- [`Source/WebCore/style/values/pointerevents/StyleTouchAction.h#L32-L66`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/style/values/pointerevents/StyleTouchAction.h#L32-L66)
- [`Source/WebCore/style/values/pointerevents/StyleTouchAction.cpp#L33-L111`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/style/values/pointerevents/StyleTouchAction.cpp#L33-L111)

`WebCore::Style::TouchAction` stores a `Variant<CSS::Keyword::Auto, CSS::Keyword::None, TouchActionValueEnumSet, CSS::Keyword::Manipulation>`, where `TouchActionValueEnumSet = SpaceSeparatedEnumSet<TouchActionValue>` with `enum class TouchActionValue : uint8_t { PanX, PanY, PinchZoom }`. The canonical enum ordering ensures serialization outputs `pan-x pan-y pinch-zoom` (fixed in Safari 18.2, per [`webkit.org/blog/16301`](https://webkit.org/blog/16301/webkit-features-in-safari-18-2/)). `CSSValueConversion<TouchAction>` rejects any other keyword via `state.setCurrentPropertyInvalidAtComputedValueTime()` returning `auto`, and `ToPlatform<TouchAction>` maps `Style::TouchAction` to `OptionSet<WebCore::TouchAction>`.

### 1.4 `Style::Adjuster::computeUsedTouchAction()` Propagation & Skipped-Element Rules

**Source**: [`Source/WebCore/style/StyleAdjuster.cpp#L200-L236`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/style/StyleAdjuster.cpp#L200-L236), invoked at [`line 911`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/style/StyleAdjuster.cpp#L911) (`style.setUsedTouchAction(computeUsedTouchAction(style, m_parentStyle.usedTouchAction()))`):

```cpp
NODELETE static bool isUserScrollableOverflow(Overflow overflow)
{
    return overflow == Overflow::Scroll || overflow == Overflow::Auto;
}

static TouchAction computeUsedTouchAction(const Style::ComputedStyle& style, TouchAction usedTouchAction)
{
    bool hasDefaultTouchBehavior = isUserScrollableOverflow(style.overflowX()) || isUserScrollableOverflow(style.overflowY());
    if (hasDefaultTouchBehavior)
        usedTouchAction = ComputedStyle::initialTouchAction();

    auto touchAction = style.touchAction();
    if (touchAction == ComputedStyle::initialTouchAction())
        return usedTouchAction;

    if (usedTouchAction.isNone() || touchAction.isNone())
        return CSS::Keyword::None { };

    auto usedTouchActionEnumSet = usedTouchAction.tryEnumSet();
    if (!usedTouchActionEnumSet)
        return touchAction;

    auto touchActionEnumSet = touchAction.tryEnumSet();
    if (!touchActionEnumSet)
        return usedTouchAction;

    auto sharedTouchActions = *usedTouchActionEnumSet & *touchActionEnumSet;
    if (sharedTouchActions.isEmpty())
        return CSS::Keyword::None { };

    return sharedTouchActions;
}
```

**Critical edge-case matrix (comparing WebKit source to Pointer Events spec)**:

| Element / Construct | Spec Expectation | Actual WebKit Behavior (`61a42e4075d6`) |
| --- | --- | --- |
| **Scroll containers** (`overflow: auto \| scroll` on X **or** Y) | Only reset along axes with default scroll behavior | Resets `usedTouchAction` completely to `auto` on **both** axes whenever *either* `overflowX` or `overflowY` is `Auto` or `Scroll` (lines 212–214) — **even if the box has no actual overflow or only scrolls on one axis!** `overflow: hidden` and `overflow: clip` do **not** reset `usedTouchAction`. |
| **Combining `manipulation` with `pan-x` / `pan-y` / `pinch-zoom`** | `manipulation` ≡ `pan-x pan-y pinch-zoom` | Since `Manipulation` is NOT an `EnumSet` (`tryEnumSet()` returns `std::nullopt`), intersecting `manipulation` (parent) with `pan-x` (child) returns `pan-x` (line 225), and `pan-x` (parent) with `manipulation` (child) returns `pan-x` (line 229). Disjoint enum sets (e.g., parent `pan-x`, child `pan-y`) intersect to empty → `none` (lines 231–233). |
| **Non-replaced inline elements** (`<span>`) | Spec says `touch-action` does not apply to non-replaced inline elements | **`computeUsedTouchAction()` does NOT skip `display: inline`!** It writes `usedTouchAction` unconditionally at line 911. At paint time, [`LayoutIntegrationInlineContentPainter.cpp#L202-L204`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/layout/integration/inline/LayoutIntegrationInlineContentPainter.cpp#L202-L204) skips `box.isInlineBox()` during `PaintPhase::EventRegion` with the comment *"InlineBoxPainter is a no-op here; text and atomic inlines inherit its style"* — so child text runs and inline-blocks DO carry the inline's `usedTouchAction` into `EventRegion`. |
| **Table rows, row groups, columns, column groups** | Spec excludes `table-row`, `table-row-group`, `table-column`, `table-column-group` | **`computeUsedTouchAction()` does NOT filter `DisplayType::TableRow` / `TableColumn` / etc.** Descendant `<td>` cells inherit the row's `usedTouchAction` via `m_parentStyle.usedTouchAction()`. |
| **`display: contents`** | Does not generate a box | Still participates in `Style::Adjuster` element tree; `m_parentStyle.usedTouchAction()` propagates into children (note comment in [`EventRegion.cpp#L160-L162`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/EventRegion.cpp#L160-L162) regarding anonymous boxes created under `display: contents`). |
| **SVG elements** | Applies to SVG elements supporting width/height or all graphics elements | Not skipped by `computeUsedTouchAction()`; [`RenderSVGShape.cpp#L228-L231`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/svg/RenderSVGShape.cpp#L228-L231) handles `PaintPhase::EventRegion` via `paintSVGEventRegion()`. |
| **`<iframe>`** | Separate document; parent `touch-action` should constrain | `computeUsedTouchAction()` runs per-document starting at each document's root style; cross-document `EventRegion` painting/compositing determines UIProcess hit-testing on the hit `WKCompositingView` ([`RemoteLayerTreeViews.mm#L194-L225`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/RemoteLayerTree/ios/RemoteLayerTreeViews.mm#L194-L225)). Exact cross-frame `touch-action` merging for non-composited vs. composited subframes: `[unverified]`. |
| **Site-specific quirks (`HAVE(APPKIT_GESTURES_SUPPORT)`)** | N/A | [`StyleAdjuster.cpp#L1237-L1247`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/style/StyleAdjuster.cpp#L1237-L1247): on `google.com/maps/embed` (`rdar://184166392`), `pan-x pan-y` is rewritten to `none`; on `box.com` (`rdar://187475153`), `usedTouchAction` is forced to `auto`. |

---

## 2. Paint-Time `EventRegion` & Compositor/UIProcess Hit-Testing

### 2.1 `EventRegion` & `EventRegionContext`

**Sources**:
- [`Source/WebCore/rendering/EventRegion.h#L61-L231`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/EventRegion.h#L61-L231)
- [`Source/WebCore/rendering/EventRegion.cpp#L61-L1068`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/EventRegion.cpp#L61-L1068)

Each `EventRegion` holds:
1. `Region m_region` — hit-testable area of the compositing layer (`pointer-events != none`).
2. `Vector<Region> m_touchActionRegions` (`ENABLE(TOUCH_ACTION_REGIONS)`) — indexed sparsely by `toIndex(TouchAction)` (up to 5 entries; `Auto` is represented by absence from all slots):
   - `0` → `TouchAction::None`
   - `1` → `TouchAction::Manipulation`
   - `2` → `TouchAction::PanX`
   - `3` → `TouchAction::PanY`
   - `4` → `TouchAction::PinchZoom`
3. `Region m_wheelEventListenerRegion`, `Region m_nonPassiveWheelEventListenerRegion` (`ENABLE(WHEEL_EVENT_REGIONS)`).
4. `EventTrackingRegions m_touchEventListenerRegion` (`ENABLE(TOUCH_EVENT_REGIONS)`), defined in [`Source/WebCore/platform/EventTrackingRegions.h#L38-L89`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/EventTrackingRegions.h#L38-L89) with:
   - `enum class TrackingType : uint8_t { NotTracking = 0, Asynchronous = 1, Synchronous = 2 };`
   - `Region asynchronousDispatchRegion` (all touch/pointer/gesture/simulated-mouse listeners, passive or active)
   - `HashMap<EventTrackingRegionsEventType, Region> eventSpecificSynchronousDispatchRegions` (non-passive listeners only)
5. `std::optional<Region> m_editableRegion` (`ENABLE(EDITABLE_REGION)`).
6. `Vector<InteractionRegion> m_interactionRegions` (`ENABLE(INTERACTION_REGIONS_IN_EVENT_REGION)`, used e.g. for visionOS gaze highlights / pointer effects).

**Paint-order `unite()` & `subtract()` semantics** ([`EventRegion.cpp#L653-L813`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/EventRegion.cpp#L653-L813)):
- `EventRegionContext::unite(roundedRect, renderer, style, ...)` transforms and clips `approximateAsRegion(roundedRect)` via `m_transformStack` / `m_clipStack`, then calls `m_eventRegion.unite(...)` (note: `uniteTouchActions` is a **private** method on `EventRegion`, not `EventRegionContext`).
- **Line 655–656**: `if (renderer.usedPointerEvents() == PointerEvents::None) return;` — `pointer-events: none` elements do **not** contribute to `m_region`, `m_touchActionRegions`, or listener regions at all.
- **Lines 661–664**: If `!style.usedTouchAction().isAuto()`, calls `uniteTouchActions(region, Style::toPlatform(touchAction))`. Otherwise, if `!m_touchActionRegions.isEmpty()`, calls `subtractAutoFromTouchActions(region)` so an overlapping higher-z-order element with `touch-action: auto` punches a hole through an underlying `touch-action: none` region!
- **Lines 759–779 (`uniteTouchActions`)**: Grows `m_touchActionRegions` to `index + 1` for each bit set, then loops over *every* slot `0..size-1`: **unites** `touchRegion` into slots present in `touchActions` and **subtracts** `touchRegion` from all other slots (last-painted / topmost wins at each pixel!).
- **Lines 796–813 (`touchActionsForPoint`)**: Iterates `i = 0..m_touchActionRegions.size()-1`; if `m_touchActionRegions[i].contains(point)`, adds `toTouchAction(i)` and immediately **`break`s** if `action == TouchAction::None || action == TouchAction::Manipulation`. Returns `{ TouchAction::Auto }` if `actions.isEmpty()`.
- **Subtree pruning optimization** ([`EventRegion.cpp#L135-L200`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/EventRegion.cpp#L135-L200)): `EventRegionContext::mayHaveDescendantTouchEventTargets()` caches known ancestor renderers when total touch targets ≤ `maximumTouchEventTargetCountForSubtreePruning = 64` (disabled if `document.quirks().mayDispatchSimulatedMouseEvents()` or if a target is `display: contents`).

### 2.2 Complete `EventListenerRegionType : uint64_t` Enum

**Source**: [`Source/WebCore/rendering/style/RenderStyleConstants.h#L994-L1033`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/style/RenderStyleConstants.h#L994-L1033) (populated in `Style::Adjuster::computeEventListenerRegionTypes`, [`StyleAdjuster.cpp#L265-L431`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/style/StyleAdjuster.cpp#L265-L431)):

| Bits | Flags |
| --- | --- |
| `0..1` | `Wheel`, `NonPassiveWheel` |
| `2` | `MouseClick` (added when `shouldBuildInteractionRegions()` and `node->willRespondToMouseClickEventsWithEditability(...)`) |
| `3..11` | `TouchStart`, `NonPassiveTouchStart`, `TouchEnd`, `NonPassiveTouchEnd`, `TouchCancel` *(no non-passive bit — cancelable has no effect!)*, `TouchMove`, `NonPassiveTouchMove`, `TouchForceChange`, `NonPassiveTouchForceChange` |
| `12..25` | `PointerDown`, `NonPassivePointerDown`, `PointerEnter`, `NonPassivePointerEnter`, `PointerLeave`, `NonPassivePointerLeave`, `PointerMove`, `NonPassivePointerMove`, `PointerOut`, `NonPassivePointerOut`, `PointerOver`, `NonPassivePointerOver`, `PointerUp`, `NonPassivePointerUp` |
| `26..31` | `MouseDown`, `NonPassiveMouseDown`, `MouseUp`, `NonPassiveMouseUp`, `MouseMove`, `NonPassiveMouseMove` *(only when `quirks().shouldDispatchSimulatedMouseEvents(&eventTarget)`)* |
| `32..37` | `GestureChange`, `NonPassiveGestureChange`, `GestureEnd`, `NonPassiveGestureEnd`, `GestureStart`, `NonPassiveGestureStart` |

Note also [`StyleAdjuster.cpp#L246-L249`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/style/StyleAdjuster.cpp#L246-L249): when a document has an open popover/dialog needing light-dismiss (`needsPointerEventHandlingForPopoverOrDialog()`), `PointerDown` and `PointerUp` are added to `rootStyle.eventListenerRegionTypes()`.

### 2.3 Building & Serializing `EventRegion` Across IPC (`RemoteLayerTreeTransaction`)

1. **Trigger condition**: `RenderLayerBacking::maintainsEventRegion()` ([`RenderLayerBacking.cpp#L2753-L2778`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/RenderLayerBacking.cpp#L2753-L2778)) returns `true` if the document has `mayHaveElementsWithNonAutoTouchAction()`, editable elements (when enabled), wheel handlers / list boxes, touch event regions, or interaction regions (and does not paint into a composited ancestor).
2. **Null paint pass**: `RenderLayerBacking::updateEventRegion()` ([`RenderLayerBacking.cpp#L2809-L2890`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/RenderLayerBacking.cpp#L2809-L2890)) constructs a `NullGraphicsContext`, runs `paintIntoLayer()` with `PaintPhase::EventRegion` ([`RenderLayer.cpp#L4749`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/RenderLayer.cpp#L4749)), translates by `scrollOffset() - offsetFromRenderer()`, and calls `graphicsLayer.setEventRegion(...)` for `m_graphicsLayer`, `m_scrolledContentsLayer`, `m_foregroundLayer`, and SVG segment layers (and sets layer-bounds regions on `m_scrollContainerLayer` and scrollbar layers).
3. **Dirty bit on `PlatformCALayerRemote`**: `PlatformCALayerRemote::setEventRegion()` ([`PlatformCALayerRemote.mm#L1106-L1113`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/WebProcess/WebPage/RemoteLayerTree/PlatformCALayerRemote.mm#L1106-L1113)) compares equality, stores `m_properties.eventRegion`, and marks `LayerChange::EventRegionChanged` (`LayerChangeIndex::EventRegionChanged = 40`, [`LayerProperties.h#L49,L115,L221`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/RemoteLayerTree/LayerProperties.h#L49)).
4. **Generated IPC encoding**:
   - [`Source/WebKit/Shared/RemoteLayerTree/RemoteLayerTree.serialization.in#L65,L239`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/RemoteLayerTree/RemoteLayerTree.serialization.in#L239):
     ```
     [OptionalTupleBit=WebKit::LayerChange::EventRegionChanged] WebCore::EventRegion eventRegion;
     ```
   - [`Source/WebKit/Shared/WebCoreArgumentCoders.serialization.in#L4342-L4360`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/WebCoreArgumentCoders.serialization.in#L4342-L4360): serializes `m_region`, `m_touchActionRegions`, `m_wheelEventListenerRegion`, `m_nonPassiveWheelEventListenerRegion`, `m_touchEventListenerRegion`, `m_editableRegion`, and `m_interactionRegions`.
5. **UIProcess commit**: `RemoteLayerTreePropertyApplier.mm` ([`lines 607–608`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/RemoteLayerTree/RemoteLayerTreePropertyApplier.mm#L607-L608)) calls `node.setEventRegion(properties.eventRegion)` ([`RemoteLayerTreeNode.mm#L129-L138`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/RemoteLayerTree/RemoteLayerTreeNode.mm#L129-L138)).
6. **Synchronous UIProcess hit-test (zero WebContent IPC on touch-down!)**: `WebKit::touchActionsForPoint(UIView *rootView, const WebCore::IntPoint& point)` ([`RemoteLayerTreeViews.mm#L194-L225`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/RemoteLayerTree/ios/RemoteLayerTreeViews.mm#L194-L225)) calls `collectDescendantViewsAtPoint` (which checks `node->eventRegion().contains(subviewPoint)` on `WKCompositingView`s), iterates in **reverse** paint order, returns `TouchAction::Auto` if it hits a `WKChildScrollView` without a content event region, otherwise converts the point to the topmost `WKCompositingView` and returns `node->eventRegion().touchActionsForPoint(...)`.

---

## 3. iOS UIProcess Gesture Recognizer Stack

### 3.1 Complete `WKContentView` Gesture Recognizers & `UIInteraction`s

**Sources**: [`WKContentViewInteraction.h#L340-L443,L627-L640`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.h#L340-L443) and `setupInteraction` at [`WKContentViewInteraction.mm#L757-L935`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L757-L935):

| Ivar on `WKContentView` | Class | Role |
| --- | --- | --- |
| `_touchEventGestureRecognizer` | `WKTouchEventsGestureRecognizer` | Captures raw `UITouch` events (`requiresExclusiveTouchType = NO`), allocates touch IDs, computes `scale`/`rotation`, sends events to `WebPageProxy`. |
| `_touchActionGestureRecognizer` | `WKTouchActionGestureRecognizer` | Stays in `Recognized` state to prevent pan / pinch / double-tap via `canPreventGestureRecognizer:`. |
| `_touchActionLeftSwipeGestureRecognizer` / `Right` / `Up` / `Down` | `UISwipeGestureRecognizer` (×4) | Enabled on touch-down when `touchActions == PanY` (Left/Right) or `== PanX` (Up/Down) to block scroll start along the disallowed axis. |
| `_touchStartDeferringGestureRecognizerForImmediatelyResettableGestures` | `WKDeferringGestureRecognizer` | Defers immediate-reset gestures (e.g., scroll pan) awaiting `touchstart` reply. |
| `_touchStartDeferringGestureRecognizerForDelayedResettableGestures` | `WKDeferringGestureRecognizer` | Defers delayed-reset gestures (context menu, drag, image analysis, tap-and-a-half, loupe, highlight long press, single-finger multi-tap) awaiting `touchstart`. |
| `_touchStartDeferringGestureRecognizerForSyntheticTapGestures` | `WKDeferringGestureRecognizer` | Defers `WKSyntheticTapGestureRecognizer` awaiting `touchstart` reply. |
| `_touchEndDeferringGestureRecognizerForImmediatelyResettableGestures` | `WKDeferringGestureRecognizer` | Defers non-synthetic, immediate-reset `UITapGestureRecognizer`s awaiting `touchend`. |
| `_touchEndDeferringGestureRecognizerForDelayedResettableGestures` | `WKDeferringGestureRecognizer` | Defers non-synthetic, delayed-reset `UITapGestureRecognizer`s awaiting `touchend`. |
| `_touchEndDeferringGestureRecognizerForSyntheticTapGestures` | `WKDeferringGestureRecognizer` | Defers `WKSyntheticTapGestureRecognizer` awaiting `touchend`. |
| `_touchMoveDeferringGestureRecognizer` | `WKDeferringGestureRecognizer` | Defers `UIPanGestureRecognizer` and `UIPinchGestureRecognizer` awaiting the **first** `touchmove` reply. |
| `_imageAnalysisDeferringGestureRecognizer` | `WKDeferringGestureRecognizer` | Live Text deferral (`immediatelyFailsAfterTouchEnd = YES`, `ENABLE(IMAGE_ANALYSIS)`). |
| `_singleTapGestureRecognizer` | `WKSyntheticTapGestureRecognizer` | Primary synthetic click tap; calls `_singleTapIdentified:` on `Ended` even while waiting for `_doubleTapGestureRecognizer` to fail! |
| `_doubleTapGestureRecognizer` | `WKSyntheticTapGestureRecognizer` | 2-tap smart magnification (zoom); `_singleTapGestureRecognizer` and `_keyboardDismissalGestureRecognizer` require it to fail. |
| `_nonBlockingDoubleTapGestureRecognizer` | `UITapGestureRecognizer` | Enabled when `_doubleTapGestureRecognizer` is temporarily disabled for fast-tap; allows simultaneous recognition with single tap (`_isDoubleTapPending = YES` fallback if click unhandled). |
| `_doubleTapGestureRecognizerForDoubleClick` | `UITapGestureRecognizer` | 2-tap gesture firing DOM `dblclick` (`handleDoubleTapForDoubleClickAtPoint`). |
| `_twoFingerDoubleTapGestureRecognizer` | `UITapGestureRecognizer` | 2-finger, 2-tap magnification reset (`handleResetMagnificationGesture`). |
| `_twoFingerSingleTapGestureRecognizer` | `UITapGestureRecognizer` | 2-finger, 1-tap (`Command`-modified tap; `allowableMovement = 60`, `_allowableSeparation = 150`, `delaysTouchesEnded = NO`). |
| `_highlightLongPressGestureRecognizer` | `WKHighlightLongPressGestureRecognizer` | `0.12s` tap-highlight long press; disabled when `_shouldUseContextMenus && allowsLinkPreview` ([`line 1275`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L1275)). |
| `_longPressGestureRecognizer` | `UILongPressGestureRecognizer` | `0.75s` legacy iOS ≤12 action-sheet long press (`_setRequiresQuietImpulse:YES`); disabled when `_shouldUseContextMenus` ([`line 1279`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L1279)). |
| `_keyboardDismissalGestureRecognizer` | `WKScrollViewTrackingTapGestureRecognizer` | 1-tap keyboard dismissal; requires `_doubleTapGestureRecognizer` to fail, recognizes simultaneously with all others. |
| `_modelInteractionPanGestureRecognizer` | `UIPanGestureRecognizer` | Single-finger 3D `<model>` orbit/pan (`ENABLE(MODEL_PROCESS)`). |
| `_inspectorNodeSearchGestureRecognizer` | `WKInspectorNodeSearchGestureRecognizer` | Web Inspector element picker. |
| `_lookupGestureRecognizer` | `_UILookupGestureRecognizer` | System Look Up gesture (`HAVE(LOOKUP_GESTURE_RECOGNIZER)`). |
| `_gamepadInteractionGestureRecognizer` | `UITapGestureRecognizer` | Menu press only (`allowedTouchTypes = @[]`, `ENABLE(GAMEPAD)`). |
| `_imageAnalysisGestureRecognizer` | `WKImageAnalysisGestureRecognizer` | Live Text interaction (`ENABLE(IMAGE_ANALYSIS)`). |
| `_previewGestureRecognizer` / `_previewSecondaryGestureRecognizer` | `UIGestureRecognizer` | Legacy link preview gestures. |
| `_cachedTextInteractionLoupeGestureRecognizer` / `_cachedTextInteractionTapGestureRecognizer` | `__weak UIGestureRecognizer` | References to UIKit text-interaction loupe & tap gestures. |
| **UIInteractions** | `WKMouseInteraction`, `UIContextMenuInteraction`, `UIDragInteraction` (inside `WKDragDropController`), `WKPointerInteractionController`, `WKScribbleController`, `UIHingeInteraction`, `UIToolTipInteraction`, `VKCImageAnalysisInteraction` | Modern UIKit interaction delegates attached to `WKContentView`. |

### 3.2 Verified Timing, Distance & Threshold Constants

| Constant / Property | Exact Value | Source Location |
| --- | --- | --- |
| `highlightDelay` (`_highlightLongPressGestureRecognizer`) | **`0.12` s** (120 ms) | [`WKContentViewInteraction.mm#L462,L637`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L462) |
| `tapAndHoldDelay` (`_longPressGestureRecognizer`, legacy) | **`0.75` s** (750 ms) | [`WKContentViewInteraction.mm#L463,L645`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L463) |
| `fasterTapSignificantZoomThreshold` | **`0.8`** (`min/max > 0.8` disables double-tap) | [`WKContentViewInteraction.mm#L464,L2117`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L464) |
| `singleTapMovementThreshold` (`WKTouchEventsGestureRecognizer`) | **`45` pt** (per axis `abs(dx) <= 45 && abs(dy) <= 45`) | [`WKTouchEventsGestureRecognizer.mm#L41,L194-L195`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm#L41) |
| `singleTapTimeThreshold` (`WKTouchEventsGestureRecognizer`) | **`0.75` s** (750 ms) | [`WKTouchEventsGestureRecognizer.mm#L42,L193`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm#L42) |
| `_twoFingerSingleTapGestureRecognizer.allowableMovement` | **`60` pt** | [`WKContentViewInteraction.mm#L893`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L893) |
| `_twoFingerSingleTapGestureRecognizer._allowableSeparation` | **`150` pt** | [`WKContentViewInteraction.mm#L894`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L894) |
| `handleHitTestPadding` (selection handle near-touch) | **`44` pt** | [`WKContentViewInteraction.mm#L2823`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L2823) |
| `inputViewDeferralWatchdogTimerDuration` | **`0.5` s** | [`WKContentViewInteraction.mm#L1463`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L1463) |
| Sync position-info timeouts (`maxTimeoutPerReply` / `maxTotalTimeout`) | **`1_s`** / **`2_s`** | [`WKContentViewInteraction.mm#L2725-L2726`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L2725-L2726) |
| `unscaledSearchRadius` (tap target approximation in WebCore) | **`15` px** (`* ppiFactor / pageScaleFactor`) | [`LocalFrame.cpp#L1998-L1999`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/LocalFrame.cpp#L1998-L1999) |
| `UITapGestureRecognizer` inter-tap delay (`_doubleTapGestureRecognizer`) | UIKit default (commonly ~0.35 s) `[unverified]` | Not set explicitly in `WKContentViewInteraction.mm` — inherited from closed-source `UIKit.framework` |
| `WKSyntheticTapGestureRecognizer` `allowableMovement` (`_singleTapGestureRecognizer`) | UIKit default `[unverified]` | Not set explicitly in `WKContentViewInteraction.mm` — inherited from `UITapGestureRecognizer` |
| `UIContextMenuInteraction` / `tapAndAHalf` / `_UIDragInteractionDefaultLiftDelay()` | UIKit internal defaults (`~0.5 s` commonly reported) `[unverified]` | Closed-source `UIKit.framework` ([`WKDragDropController.mm#L189`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKDragDropController.mm#L189)) |

**Failure dependencies & simultaneous recognition** ([`WKContentViewInteraction.mm#L630-L631,L2494-L2632`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L2494-L2632)):
- `_singleTapGestureRecognizer` and `_keyboardDismissalGestureRecognizer` both call `requireGestureRecognizerToFail:_doubleTapGestureRecognizer` (lines 630–631).
- `_touchEventGestureRecognizer` requires `_isNavigationSwipeGestureRecognizer:` (and delegate `_webView:touchEventsMustRequireGestureRecognizerToFail:`) to fail (lines 1676–1685, 2605–2606), so Safari's edge back-swipe can override web touch listeners.
- Every `WKDeferringGestureRecognizer` returns `shouldDeferGestureRecognizer:` symmetrically in both `shouldRequireFailureOfGestureRecognizer:` (line 2609) and `shouldBeRequiredToFailByGestureRecognizer:` (line 2629), while recognizing simultaneously with `_touchEventGestureRecognizer` and with other `WKDeferringGestureRecognizer`s (lines 2506–2512).
- `_singleTapGestureRecognizer` recognizes simultaneously with `UIScrollView.panGestureRecognizer` **unless** interrupting deceleration of a scroll view or ancestor (lines 2522–2526).
- **Double-tap reset workaround**: When re-enabling `_doubleTapGestureRecognizer` after fast-tap suppression ([`_setDoubleTapGesturesEnabled:`, lines 5714–5727](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L5714-L5727)), WebKit **destroys and recreates** `_doubleTapGestureRecognizer` because UIKit otherwise skips waiting for the second tap on the first tap after re-enablement.
- **Fast-tap viewport optimization** (`-[WKWebView _allowsDoubleTapGestures]`, [`WKWebViewIOS.mm#L2158-L2180`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm#L2158-L2180)): disables double-tap zoom when `!isZoomEnabled` or `minimumZoomScale >= maximumZoomScale`, or when `width=device-width` and current scale equals `initialScaleFactor`.

### 3.3 The 3-Layer iOS `touch-action` Enforcement Mechanism

WebKit does **not** enforce single-axis `pan-x` / `pan-y` inside `WKTouchActionGestureRecognizer` alone! It uses **three cooperating mechanisms**:

#### Layer 1: `WKTouchActionGestureRecognizer` (All-or-Nothing Blocker)
**Source**: [`Source/WebKit/UIProcess/ios/WKTouchActionGestureRecognizer.h`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchActionGestureRecognizer.h), [`.mm#L78-L125`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchActionGestureRecognizer.mm#L78-L125)

On every `touchesBegan` / `Moved` / `Ended` / `Cancelled`, it calls `[self setState:UIGestureRecognizerStateRecognized]`, returns `NO` from `canBePreventedByGestureRecognizer:`, and implements `canPreventGestureRecognizer:`:

```objc
if (mayPan && !iterator->value.containsAny({ WebCore::TouchAction::PanX, WebCore::TouchAction::PanY, WebCore::TouchAction::Manipulation }))
    return YES;
if (mayPinchToZoom && !iterator->value.containsAny({ WebCore::TouchAction::PinchZoom, WebCore::TouchAction::Manipulation }))
    return YES;
if (mayDoubleTapToZoom && !WebCore::touchActionAllowsDoubleTapToZoom(iterator->value))
    return YES;
```

- Populated synchronously on touch-down in `-[WKContentView _handleTouchActionsForTouchEvent:]` ([`WKContentViewInteraction.mm#L1776-L1798`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L1776-L1798)), which asserts `!touchActions.contains(TouchAction::Auto)`.
- Delegate checks ([`lines 1855–1887`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L1855-L1887)):
  - `mayPan`: root `scrollView.panGestureRecognizer` OR any gesture attached to a `WKChildScrollView`.
  - `mayPinchToZoom`: root `scrollView.pinchGestureRecognizer` OR another `UIPinchGestureRecognizer` approved by `_webView:gestureRecognizerCouldPinch:`.
  - `mayDoubleTapToZoom`: `_doubleTapGestureRecognizer` OR `_twoFingerDoubleTapGestureRecognizer`.
- **Important**: `pan-x` and `pan-y` pass the `mayPan` check (`containsAny({PanX, PanY, Manipulation})` is true), so `UIScrollView.panGestureRecognizer` is **NOT** blocked by `WKTouchActionGestureRecognizer` for single-axis rules! `none` and `pinch-zoom` block pan here; `none`, `pan-x`, `pan-y`, and `pan-x pan-y` block pinch here.

#### Layer 2: Four Opposite-Axis `UISwipeGestureRecognizer`s (Quirk Alert!)
**Source**: [`WKContentViewInteraction.mm#L757-L779,L1832-L1843`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L1832-L1843)

```objc
auto touchActions = WebKit::touchActionsForPoint(self, WebCore::roundedIntPoint(touchLocation));
if (gestureRecognizer == _touchActionLeftSwipeGestureRecognizer || gestureRecognizer == _touchActionRightSwipeGestureRecognizer)
    return touchActions == WebCore::TouchAction::PanY;
return touchActions == WebCore::TouchAction::PanX;
```

- When an initial single-finger swipe goes along the **disallowed** axis, the matching `UISwipeGestureRecognizer` wins and stops `UIScrollView` from starting a scroll.
- **Exact-equality quirk**: It checks `touchActions == WebCore::TouchAction::PanY` (not `contains(PanY) && !contains(PanX)`). Consequently, **`touch-action: pan-y pinch-zoom` or `touch-action: pan-x pinch-zoom` does NOT enable these four swipe recognizers**, relying solely on Layer 3 (`WKBaseScrollView` translation zeroing)!

#### Layer 3: `WKBaseScrollView` Translation Zeroing & `pointercancel` Dispatch
**Sources**:
- [`Source/WebKit/UIProcess/ios/WKBaseScrollView.mm#L170-L254`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKBaseScrollView.mm#L170-L254)
- Root scroll view delegate: [`WKWebViewIOS.mm#L4610-L4630`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm#L4610-L4630)
- Child scroll view delegate (`WKChildScrollView`): [`ScrollingTreeScrollingNodeDelegateIOS.mm#L273-L299`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/RemoteLayerTree/ios/ScrollingTreeScrollingNodeDelegateIOS.mm#L273-L299)

`WKBaseScrollView` attaches a companion `_axisLockingPanGestureRecognizer` (`"Scroll axis locking"`) and hooks `[self.panGestureRecognizer addTarget:self action:@selector(_updatePanGestureToPreventScrolling)]`. On `Began`/`Changed`, it queries `axesToPreventScrollingForPanGestureInScrollView:` (`_preventsPanningInXAxis` / `_preventsPanningInYAxis` for the root view; `RemoteScrollingCoordinatorProxyIOS::m_touchActionsByTouchIdentifier` for child scroll views):
- If an axis is disallowed and `std::abs(adjustedTranslation.x/y) > CGFLOAT_EPSILON`, it sets that component to **`0`**, sets `_axesToPreventMomentumScrolling |= UIAxis...`, and calls `[panGesture setTranslation:adjustedTranslation inView:nil]`.
- Whenever movement on an **allowed** axis exceeds `CGFLOAT_EPSILON`, it calls `cancelPointersForGestureRecognizer:panGestureRecognizer`, triggering `WebPageProxy::cancelPointer(touchId, locationInView)` → **`pointercancel`**!
- Note a subtle multi-touch detail on the **root** scroll view (`WKContentViewInteraction.mm:1791-1792`): `_preventsPanningInXAxis` and `_preventsPanningInYAxis` are **single booleans** on `WKContentView` overwritten on each new `Pressed` touch point (and only cleared in `_resetPanningPreventionFlags` when `allTouchPointsAreReleased() && !_page->isScrollingOrZooming()`).

### 3.4 `WKDeferringGestureRecognizer` & Async Touch-Event Deferral

**Sources**:
- [`Source/WebKit/UIProcess/Cocoa/WKDeferringGestureRecognizer.h`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/Cocoa/WKDeferringGestureRecognizer.h)
- [`Source/WebKit/UIProcess/Cocoa/WKDeferringGestureRecognizer.swift#L27-L143`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/Cocoa/WKDeferringGestureRecognizer.swift#L27-L143)
- [`WKContentViewInteraction.mm#L1983-L2001,L9887-L10037`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L9887-L10037)
- [`Source/WebKit/UIProcess/WebPageProxy.cpp#L5863-L6120`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/WebPageProxy.cpp#L5863-L6120)

How WebKit blocks native UIKit gestures asynchronously without blocking the UIProcess main thread:
1. On `touchesBegan`, each `WKDeferringGestureRecognizer` stays in `UIGestureRecognizerStatePossible` (unless interrupting momentum scrolling or touching a Live Text item, in which case it immediately sets `state = .failed`). Because other gestures require it to fail, UIKit **holds** them from recognizing while it stays `Possible`.
2. `WebPageProxy::updateTouchEventTracking()` ([`WebPageProxy.cpp#L5863-L5917`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/WebPageProxy.cpp#L5863-L5917)) queries `EventRegion` (or `m_scrollingCoordinatorProxy`) for all touch/pointer/gesture/simulated-mouse `EventTrackingRegionsEventType`s at each touch point:
   - **`TrackingType::NotTracking`**: immediately fails deferrers (`doneDeferringTouchStart/Move/End(false)`); sends **no** IPC.
   - **`TrackingType::Asynchronous`** (all matching listeners are passive): calls `handleUnpreventableTouchEvent(event)` (`canPreventNativeGestures = false`) and immediately fails deferrers (`false`).
   - **`TrackingType::Synchronous`** (at least one non-passive listener): sends `Messages::EventDispatcher::TouchEvent` via `sendWithAsyncReplyToProcessContainingFrame()`.
3. When the WebContent reply `(bool handled, ...)` arrives ([`WebPageProxy.cpp#L6007-L6048`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/WebPageProxy.cpp#L6007-L6048)), WebKit invokes `endDeferralShouldPreventGestures(handled)`:
   ```swift
   func endDeferralShouldPreventGestures(_ shouldPreventGestures: Bool) {
       state = shouldPreventGestures ? .ended : .failed
   }
   ```
   - `handled == true` (`preventDefault()` called) → deferrer transitions to **`.ended`** (recognized!), causing all dependent UIKit gestures (`UIScrollView.panGestureRecognizer`, taps, long-press, etc.) to **fail**!
   - `handled == false` → deferrer transitions to **`.failed`**, releasing the gate so UIKit immediately proceeds with any buffered gesture recognition.
- **First-`touchmove` rule**: `m_touchMovePreventionState` transitions `None → Waiting → Prevented | Allowed` on the **first** preventable `touchmove` reply only ([`WebPageProxy.cpp#L6021-L6024,L6115-L6116`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/WebPageProxy.cpp#L6021-L6024)). `_touchMoveDeferringGestureRecognizer` exclusively defers `UIPanGestureRecognizer` and `UIPinchGestureRecognizer` ([`WKContentViewInteraction.mm#L9981-L9982`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L9981-L9982)).
- **Why split into 3× `touchStart` + 3× `touchEnd` deferrers?** Because UIKit resets gesture recognizers in different cohorts (immediate reset vs. delayed reset like long-press/loupe/multi-tap vs. `WKSyntheticTapGestureRecognizer`); `_failedTouchStartDeferringGestures` ([`WKContentViewInteraction.mm#L9936-L9943`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L9936-L9943)) guards against UIKit silently resetting an already-failed deferrer back to `Possible` mid-touch and accidentally blocking pinch-zoom.

### 3.5 `WKSyntheticTapGestureRecognizer` & `WKTouchEventsGestureRecognizer`

- **`WKSyntheticTapGestureRecognizer`** ([`WKSyntheticTapGestureRecognizer.h`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKSyntheticTapGestureRecognizer.h), [`.mm#L65-L96`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKSyntheticTapGestureRecognizer.mm#L65-L96)): subclasses `WKScrollViewTrackingTapGestureRecognizer`. Intercepts `setState:` **before** `[super setState:]` so when `state == UIGestureRecognizerStateEnded`, it fires `_gestureIdentifiedAction` (`_singleTapIdentified:`) *even while blocked waiting for `_doubleTapGestureRecognizer` to fail* — enabling speculative `potentialTapAtPosition` IPC (tap highlight + smart-magnification zoom check + `allowsDoubleTapGesture` fast-tap disable). On `touchesEnded:`, records `_lastActiveTouchIdentifier` from `WKTouchEventsGestureRecognizer.activeTouchesByIdentifier`.
- **`WKTouchEventsGestureRecognizer`** ([`WKTouchEventsGestureRecognizer.mm`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm)):
  - **Touch ID allocation** ([`lines 46, 67–74, 163–172, 324–337`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm#L67-L74)): seeds `static unsigned incrementingTouchIdentifier` with `arc4random()` (excluding `0` and `UINT_MAX`), associates it on each `UITouch` via `objc_setAssociatedObject`, forces a **fresh** ID on trackpad pointer-touch `Begin` (`touch._isPointerTouch`, comment `62895732` because UIKit reuses `UITouch` across trackpad clicks), and increments, wrapping `UINT_MAX → 1`.
  - **Gesture scale & rotation** ([`lines 414–436`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm#L414-L436)): when `touchesDownCount > 1`, computes `scale = currentDistance / _originalGestureDistance`, `rotation = _originalGestureAngle - atan2f(dx, dy) * 180 / π`, and sets `inJavaScriptGesture = true`.
  - **Stylus telemetry** ([`lines 271–280, 360–369`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm#L271-L280)): detects `UITouchTypeStylus` → `WKTouchPointType::Stylus`, records `altitudeAngle`, `azimuthAngle`, and `rollAngle` (default `π`, mapped to twist `0°`).
  - **Normalized force**: `touch.maximumPossibleForce > 0 ? touch.force / touch.maximumPossibleForce : 0`.
  - **Abnormal sequence cleanup** ([`lines 121–138`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm#L121-L138)): if `reset` runs and `_lastTouchEvent.type != End`, calls `_touchEventsGestureRecognizerReset` → `WebPage::resetPointerCapture()` so `PointerCaptureController` doesn't leak active touch entries.
  - **IPC factory**: `NativeWebTouchEventIOS.mm` ([`lines 75–158`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/Shared/ios/NativeWebTouchEventIOS.mm#L75-L158)) converts `WKTouchEvent` (including `coalescedEvents` and `predictedEvents`) into `WebTouchEvent`.

---

## 4. WebCore `PointerCaptureController` & `PointerEvent` Dispatch

**Sources**:
- [`Source/WebCore/platform/PointerID.h`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/PointerID.h)
- [`Source/WebCore/page/PointerCaptureController.h`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.h)
- [`Source/WebCore/page/PointerCaptureController.cpp`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp)
- [`Source/WebCore/dom/PointerEvent.cpp`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/PointerEvent.cpp)
- [`Source/WebCore/dom/ios/PointerEventIOS.cpp`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/ios/PointerEventIOS.cpp)
- [`Source/WebCore/dom/PointerEventTypeNames.cpp`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/PointerEventTypeNames.cpp)

### 4.1 `PointerID` Allocation & Potential `mousePointerID` Collision

- `PointerID.h#L30-L32`: `using PointerID = uint32_t; static constexpr PointerID mousePointerID = 1;` *(note stale comment in `PointerCaptureController.h#L153` claiming `int32_t`; map key is `int64_t` to reserve HashMap empty/deleted sentinels)*.
- `PointerCaptureController::reset()` ([`line 193`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp#L193)) pre-inserts `mousePointerID` (`1`) with `pointerType = "mouse"`.
- On iOS, `PointerEventIOS.cpp#L113` sets `m_pointerId(event.touchIdentifierAtIndex(index))` verbatim from `WKTouchEventsGestureRecognizer`'s `nextTouchIdentifier()`. Because `arc4random()` initialization (`!= 0 && != UINT_MAX`) and wraparound (`UINT_MAX → 1`) do **not** exclude `1`, a touch ID can theoretically equal `mousePointerID = 1` (probability ~1 in $2^{32}$ per process launch).

### 4.2 Explicit & Implicit Pointer Capture, `releasePointerCapture`, & Detached DOM Nodes

- **`setPointerCapture(Element*, PointerID)`** ([`lines 77–108`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp#L77-L108)):
  1. Throws `NotFoundError` if `pointerId` is not in `m_activePointerIdsToCapturingData`.
  2. Throws `InvalidStateError` if `!capturingTarget->isConnected()` or `pointerLockController().isLocked()`.
  3. Silently returns if `!capturingData->pointerIsPressed` or document mismatch (`&capturingTarget->document() != capturingData->activeDocument`).
  4. Sets `capturingData->pendingTargetOverride = capturingTarget`.
- **`hasPointerCapture(Element*, PointerID)`** ([`lines 136–149`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp#L136-L149)): checks `capturingData->pendingTargetOverride == capturingTarget` (fast-paths to `false` when `!m_haveAnyCapturingElement`).
- **`releasePointerCapture(Element*, PointerID)`** ([`lines 110–134`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp#L110-L134)): clears `pendingTargetOverride = nullptr`, with explicit **`// FIXME: This leaves value.targetOverride set: webkit.org/b/221342.`** (`targetOverride` stays active until the next `processPendingPointerCapture()` runs!).
- **`processPendingPointerCapture(PointerID)`** ([`lines 756–797`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp#L756-L797)): guarded by `m_processingPendingPointerCapture`; fires `lostpointercapture` on old `targetOverride` (if `isConnected()`), fires `gotpointercapture` on `pendingTargetOverride`, then sets `targetOverride = pendingTargetOverride`. For non-mouse pointers, invoked automatically at the start of `dispatchEvent()` ([`lines 595–596`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp#L595-L596)) and immediately after `pointerup` ([`lines 665–668`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp#L665-L668)).
- **Implicit touch capture** ([`pointerEventWillBeDispatched`, lines 625–640](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp#L625-L640)): right before dispatching `pointerdown`, if `event.pointerType() == touchPointerEventType()`, WebKit calls **`setPointerCapture(element.ptr(), event.pointerId())`**. Note: stylus (`"pen"`) does **not** get implicit capture here.
- **Detached DOM node bug (`elementWasRemovedSlow`)** ([`lines 165–183`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp#L165-L183)):
  ```cpp
  for (auto [pointerId, capturingData] : m_activePointerIdsToCapturingData) {
      if (capturingData->pendingTargetOverride == &element || capturingData->targetOverride == &element) {
          ASSERT(isInBounds<PointerID>(pointerId));
          auto pointerType = capturingData->pointerType;
          releasePointerCapture(&element, pointerId);
          // FIXME: Spec doesn't specify which task source to use.
          protect(element.document())->queueTaskToDispatchEvent(TaskSource::UserInteraction, PointerEvent::create(eventNames().lostpointercaptureEvent, pointerId, pointerType));
          return;
      }
  }
  ```
  Two live quirks visible verbatim:
  1. It **returns immediately (`return;` on line 180)** after the *first* matching pointer — if **two** active fingers were captured on the same removed element, the second pointer is NOT released during removal!
  2. It calls `releasePointerCapture()`, which clears `pendingTargetOverride` **but leaves `targetOverride` pointing at the detached element** (`webkit.org/b/221342`) until the next `processPendingPointerCapture()`, and queues `lostpointercapture` on `element.document()` via `TaskSource::UserInteraction` (with zeroed coords from the 4-arg constructor!).

### 4.3 `dispatchEventForTouchAtIndex` & `cancelPointer` (Why `(0, 0)` Coordinates Happen!)

- **`dispatchEventForTouchAtIndex`** ([`lines 305–399`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp#L305-L399)):
  - On `pointermove` when `previousTarget != currentTarget`, dispatches `pointerout`, `pointerleave`, `pointerover`, `pointerenter` via `dispatchBoundaryEvents()` (note `pointerenter`/`pointerleave` copy `coalescedEvents`/`predictedEvents` on line 339, while `pointerover`/`pointerout` pass empty vectors on line 338!).
  - On `pointerdown`, fires `pointerover` then `pointerenter` prior to `pointerdown` (lines 343–349).
  - On iOS `pointercancel` (from a `TouchPhaseCancelled` touch event, lines 351–356), calls **`cancelPointer(pointerId, touchLocation, pointerEvent.ptr())`**, passing `existingCancelEvent`!
  - On `pointerup`, fires `pointerout` then `pointerleave` — optionally deferred via `callAfterPendingSyntheticClick()` if `quirks().shouldDispatchPointerOutAndLeaveAfterHandlingSyntheticClick()` is true (skipped if synthetic click resolves to `Hover` or `PageInvalid`, lines 363–396).
- **`cancelPointer`** ([`lines 686–754`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp#L686-L754)):
  ```cpp
  if (existingCancelEvent)
      target->dispatchEvent(*existingCancelEvent);
  else {
      auto cancelEvent = PointerEvent::create(eventNames.pointercancelEvent, pointerId, capturingData->pointerType, isPrimary);
      target->dispatchEvent(cancelEvent);
  }

  target->dispatchEvent(PointerEvent::create(eventNames.pointeroutEvent, pointerId, capturingData->pointerType, isPrimary));
  target->dispatchEvent(PointerEvent::create(eventNames.pointerleaveEvent, pointerId, capturingData->pointerType, isPrimary));
  processPendingPointerCapture(pointerId);
  ```
  - **Root cause of zeroed `(0, 0)` `pointercancel` coordinates**: Whenever cancellation originates out-of-band in the UIProcess (scroll pan taking over via `WKWebViewIOS.mm:4614,4627`, `ScrollingTreeScrollingNodeDelegateIOS.mm:246,280,296`, pinch zoom via `WKWebViewIOS.mm:2216`), `WebPage::cancelPointer()` ([`WebPage.cpp#L4903-L4906`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/WebProcess/WebPage/WebPage.cpp#L4903-L4906)) calls `cancelPointer(pointerId, documentPoint)` with **`existingCancelEvent = nullptr`**! The `documentPoint` is **only** used to hit-test a fallback target when `targetOverride` is null (line 733) — it is **never passed** to `PointerEvent::create(type, pointerId, pointerType, isPrimary)` ([`PointerEvent.cpp#L247-L275`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/PointerEvent.cpp#L247-L275)), which initializes `screenLocation = { }`, `windowLocation = { }`, `view = nullptr`, `movementX = 0`, `movementY = 0` → **`clientX = 0, clientY = 0, pageX = 0, pageY = 0, screenX = 0, screenY = 0`!**
  - Even when `existingCancelEvent` **is** supplied (iOS `TouchPhaseCancelled`), the follow-up `pointerout` and `pointerleave` (lines 751–752) **still** use the 4-arg constructor and have zeroed `(0, 0)` coordinates (and note `pointerleave` is dispatched only on `target`, not walked up the ancestor chain!).

### 4.4 `preventsCompatibilityMouseEvents`, `pointerType`, & `coalescedEvents` / `predictedEvents`

- **`preventsCompatibilityMouseEvents`**:
  - Stored on `CapturingData::preventsCompatibilityMouseEvents` (`PointerCaptureController.h#L127`); set to `event.defaultPrevented()` after `pointerdown` ([`PointerCaptureController.cpp#L677-L683`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp#L677-L683)); reset on unpressed mouse `pointermove` (lines 672–673). Non-iOS builds also track `m_preventsCompatibilityMouseEventsForPrimaryTouch`.
  - Enforced in **`dispatchPointerEventIfNeeded()`** ([`Source/WebCore/dom/Element.cpp#L505-L575`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/Element.cpp#L505-L575)): when `platformEvent.pointerId() != mousePointerID && !isAnyClick(mouseEvent)` and `preventsCompatibilityMouseEventsForIdentifier(pointerId)` is true, returns `ShouldIgnoreMouseEvent::Yes` — suppressing `mousedown`, `mousemove`, `mouseup`, **and** on non-mouse `pointerId` also `mouseover`/`out`/`enter`/`leave` (while preserving `click`/`auxclick` via `!isAnyClick(mouseEvent)`).
- **`pointerType` mapping**:
  - Strings in [`PointerEventTypeNames.cpp#L34-L50`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/PointerEventTypeNames.cpp#L34-L50): `"mouse"`, `"pen"`, `"touch"`.
  - iOS mapping ([`PointerEventIOS.cpp#L117`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/ios/PointerEventIOS.cpp#L117)): `event.touchTypeAtIndex(index) == PlatformTouchPoint::TouchType::Stylus ? penPointerEventType() : touchPointerEventType()`.
  - Twist conversion ([`PointerEventIOS.cpp#L126-L127`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/ios/PointerEventIOS.cpp#L126-L127)): `std::floor(180 - rad2deg(twist))`; `altitudeAngle` defaults to `π/2` for non-pen touches (line 130).
  - `width = 2 * radiusX`, `height = 2 * radiusY` (lines 114–115).
  - Fractional coordinates are allowed for all `PointerEvent` types **except** `auxclick`, `click`, and `contextmenu` ([`PointerEvent.cpp#L348-L361`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/PointerEvent.cpp#L348-L361)).
- **`coalescedEvents` & `predictedEvents` (multi-touch limitation!)**:
  - In [`WKTouchEventsGestureRecognizer.mm#L371-L378`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKTouchEventsGestureRecognizer.mm#L371-L378):
    ```objc
    // FIXME (284852): Instead of retrieving coalesced and predicted touches from the first touch, we should store them per-touch.
    if (!touchIndex && type == WebKit::WKTouchEventType::Change) {
        for (UITouch *coalescedTouch in [event coalescedTouchesForTouch:touch]) ...
        for (UITouch *predictedTouch in [event predictedTouchesForTouch:touch]) ...
    }
    ```
  - Matching limitation in [`PointerCaptureController.cpp#L313-L320`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/PointerCaptureController.cpp#L313-L320): when `index > 0` (any secondary finger), `mapToPointerEvents` does **not** read `coalescedEvents()`/`predictedEvents()` — it synthesizes a 1-element vector containing only `platformTouchEvent`!
  - In `PointerEvent::getCoalescedEvents()` / `getPredictedEvents()` ([`PointerEvent.cpp#L279-L332`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/PointerEvent.cpp#L279-L332)): debug builds assert non-empty coalesced list on trusted `pointermove`, empty on non-`pointermove`, monotonically increasing timestamps, predicted timestamps `>= this->timeStamp()`, and `!bubbles && !cancelable`. `PointerEvent::receivedTarget()` (lines 334–346) propagates `target` to every coalesced & predicted child event.

### 4.5 `EventHandler` Touch Target Locking & `GestureEvent` (`WebKitAdditions`)

- **Non-iOS (`ENABLE(TOUCH_EVENTS) && !ENABLE(IOS_TOUCH_EVENTS)`)** — [`Source/WebCore/page/EventHandler.cpp#L5705-L5940`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/EventHandler.cpp#L5705-L5940):
  - Keys `m_originatingTouchPointTargets` by `unsigned touchPointTargetKey = point.id() + 1` (avoiding `0` in `HashMap`, line 5784).
  - Hit-tests **only** on `TouchPressed` (fresh touch stores `m_originatingTouchPointDocument`; subsequent concurrent touches hit-test inside that same originating document, lines 5788–5798!).
  - On `TouchMoved` / `TouchStationary`, skips hit-testing completely and retrieves the locked target via `m_originatingTouchPointTargets.get(touchPointTargetKey)` (lines 5831–5834).
  - On `TouchReleased` / `TouchCancelled`, removes via `.take(touchPointTargetKey)` (line 5830). On `TouchCancelled`, `touches` and `targetTouches` are replaced with an empty `TouchList` (lines 5916–5917).
  - On WPE/GTK (lines 5846–5866), `PointerEvent` re-hit-tests when pointer capture is not held (`pointerCaptureElement(...) == nullptr`), unlike `TouchEvent`'s implicit target lock.
- **iOS (`ENABLE(IOS_TOUCH_EVENTS)`) & `GestureEvent` (`gesturestart`/`gesturechange`/`gestureend`)**:
  - The core iOS touch & gesture DOM dispatch files are **not in the open-source `WebKit/WebKit` repository** — Apple includes them from its proprietary internal SDK (`<WebKitAdditions/...>`):
    - [`Source/WebCore/page/ios/EventHandlerIOS.mm#L77`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/ios/EventHandlerIOS.mm#L77): `#import <WebKitAdditions/EventHandlerIOSTouch.cpp>` `[unverified]`
    - [`Source/WebCore/dom/ios/TouchEvents.cpp#L30-L35`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/ios/TouchEvents.cpp#L30-L35): includes `<WebKitAdditions/DocumentIOS.cpp>`, `DocumentTouchIOS.cpp`, `GestureEvent.cpp`, `TouchEventIOS.cpp`, `TouchIOS.cpp`, `TouchListIOS.cpp` `[unverified]`
    - [`Source/WebCore/dom/mac/GestureEvents.cpp#L30`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/mac/GestureEvents.cpp#L30): includes `<WebKitAdditions/GestureEvent.cpp>` `[unverified]`
  - From open-source call sites (`EventHandler.cpp#L491,L5862`), we can confirm Apple's `EventHandlerIOSTouch.cpp` tracks per-touch deltas in `m_touchLastGlobalPositionAndDeltaMap` and calls `PointerCaptureController::dispatchEventForTouchAtIndex()`, while `WKTouchEventsGestureRecognizer.mm#L414-L436` supplies `scale`, `rotation`, and `inJavaScriptGesture`.
- **Synthetic mouse compatibility sequence on iOS tap**: `WebPage::handleSyntheticClick()` dispatches synthetic `mousemove` first ([`WebPageCocoa.mm#L3415`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/WebProcess/WebPage/Cocoa/WebPageCocoa.mm#L3415)); if `ContentChangeObserver` allows clicking, `WebPage::completeSyntheticClick()` ([`WebPageCocoa.mm#L4047-L4072`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/WebProcess/WebPage/Cocoa/WebPageCocoa.mm#L4047-L4072)) synthesizes `MousePressed` (`ForceAtClick`) followed immediately by `MouseReleased` (`0.0` force) with the originating touch's `pointerId` and `SyntheticClickType::OneFingerTap`.

---

## 5. Click Delegation & Sticky Hover (`ContentChangeObserver`)

### 5.1 `willRespondToMouseClickEventsWithEditability()` & the Truth About `cursor: pointer`

**Sources**:
- [`Source/WebCore/dom/Node.cpp#L2990-L3034`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/Node.cpp#L2990-L3034)
- [`Source/WebCore/html/HTMLElement.cpp#L966-L969`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/html/HTMLElement.cpp#L966-L969)
- [`Source/WebCore/html/HTMLImageElement.cpp#L1101-L1109`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/html/HTMLImageElement.cpp#L1101-L1109)
- [`Source/WebCore/dom/EventNames.json#L2,L26,L56,L159,L165`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/EventNames.json#L56)

```cpp
bool Node::willRespondToMouseClickEventsWithEditability(Editability editability) const
{
#if !PLATFORM(COCOA)
    auto* element = dynamicDowncast<Element>(*this);
    if (!element)
        return false;
    if (element->isDisabledFormControl())
        return false;
#endif
    if (editability != Editability::ReadOnly)
        return true;

#if PLATFORM(IOS_FAMILY) && ENABLE(IOS_TOUCH_EVENTS)
    if (document().quirks().shouldAllowNativeTapsOnMediaElements(*this))
        return true;
#endif

    auto& eventNames = WebCore::eventNames();
    return eventTypes().containsIf([&](const auto& type) {
        return eventNames.typeInfoForEvent(type).isInCategory(EventCategory::MouseClickRelated);
    });
}
```

- `EventCategory::MouseClickRelated` consists of exactly **5** events (`EventNames.json`): `DOMActivate`, `auxclick`, `click`, `mousedown`, `mouseup`.
- On iOS (`PLATFORM(IOS_FAMILY)`), `Node::computeEditabilityForMouseClickEvents` ([`Node.cpp#L2993-L2995`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/Node.cpp#L2993-L2995)) passes `UserSelectAllTreatment::Editable`, so `user-select: all` counts as clickable!
- `HTMLElement` gates on `!isDisabledFormControl()` (overriding the `#if !PLATFORM(COCOA)` omission).
- `HTMLImageElement` returns `true` when `ignoreTouchCallout == IgnoreTouchCallout::No && touchCalloutIsDefault` (`-webkit-touch-callout: default`).
- **Notice: `Node::willRespondToMouseClickEventsWithEditability()` does NOT check `cursor: pointer`!** Where did iOS Safari's infamous `cursor: pointer` click delegation requirement actually live?
  1. **Legacy `UIWebView` path** — STILL present verbatim in **`LocalFrame::approximateNodeAtViewportLocationLegacy()`** ([`Source/WebCore/page/ios/FrameIOS.mm#L247-L306`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/ios/FrameIOS.mm#L247-L306), commented `// This function is only used for UIWebView.`):
     - Walks `parentInComposedTree()`, recording the lowest unbroken chain of `cursorType() == CursorType::Pointer` into `pointerCursorNode`.
     - Stops accepting `pointerCursorNode` when reaching `<body>` (or `<table>`/`<tbody>` if one was already recorded).
     - When `LocalFrame::nodeWillRespondToMouseEvents(*node)` matches at `<body>` or higher (`bodyHasBeenReached == true`), it **replaces `node` with `pointerCursorNode` — which is `nullptr` if no descendant had `cursor: pointer`!**
  2. **Modern `WKWebView` / Safari path** — fixed in WebKit Bug [`#151933`](https://bugs.webkit.org/show_bug.cgi?id=151933) (`r237658` / `r237978`); now uses **`LocalFrame::nodeRespondingToClickEvents()`** → `ancestorRespondingToClickEventsNodeQualifier()` ([`Source/WebCore/page/LocalFrame.cpp#L1885-L2083`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/LocalFrame.cpp#L1885-L2083)):
     - Walks `parentInComposedTree()` checking `node.willRespondToMouseClickEvents() || node.willRespondToMouseMoveEvents() || nodeIsMouseFocusable(node)` all the way up through `<body>`, `<html>`, and `Document` **without** requiring `cursor: pointer`!
     - **Remaining gotcha (`window` delegation)**: `window` (`LocalDOMWindow`) is **not** a `Node`, so `window.addEventListener('click', ...)` alone will **NOT** match any node in `ancestorRespondingToClickEventsNodeQualifier()`! Tapping a non-interactive element with only a `window` click listener fails `commitPotentialTap` (whereas `document` or `body` click listeners do match because `Document::renderer()` is `RenderView*`, satisfying `targetRenders` in [`WebPageCocoa.mm#L3601`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/WebProcess/WebPage/Cocoa/WebPageCocoa.mm#L3601)).
     - **Remaining gotcha (desktop-mode fast click)**: `WebPageCocoa.mm#L3573` marks `nodeIsRootLevel = is<Document>(*node) || is<HTMLBodyElement>(*node)`, which keeps double-tap-to-zoom enabled when `zoomOnDoubleTapWhenRoot` is set ([`WKContentViewInteraction.mm#L2095-L2098`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L2095-L2098)).
     - **Tap target fuzzy approximation**: `qualifyingNodeAtViewportLocation()` ([`LocalFrame.cpp#L1998-L2065`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/LocalFrame.cpp#L1998-L2065)) probes concentric offsets at `±0.3`, `±0.6`, and `±1.0 × searchRadius` (`15 * ppiFactor / scale`) and picks the qualifying descendant or largest-intersection candidate (excluding `Document`).

### 5.2 Sticky Hover / Two-Tap Heuristic (`ContentChangeObserver`)

**Sources**:
- [`Source/WebCore/page/cocoa/ContentChangeObserver.h`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/cocoa/ContentChangeObserver.h)
- [`Source/WebCore/page/cocoa/ContentChangeObserver.cpp`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/cocoa/ContentChangeObserver.cpp)
- [`Source/WebKit/WebProcess/WebPage/Cocoa/WebPageCocoa.mm#L3396-L3476,L3923-L3955`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/WebProcess/WebPage/Cocoa/WebPageCocoa.mm#L3396-L3476)

```cpp
enum class ContentChange : uint8_t {
    None,
    Visibility,
    Indeterminate,
};

static const Seconds maximumDelayForTimers { 400_ms };      // line 60
static const Seconds maximumDelayForTransitions { 300_ms }; // line 61
```

**Exact decision flow on tap** (`WebPage::handleSyntheticClick`):
1. If `hiddenTouchTarget() == &nodeRespondingToClick` and it became visible during `touchstart`..`mousemove`, **stay in hover state** (cancel `click`!).
2. Dispatches synthetic `mousemove` inside `ContentChangeObserver::MouseMovedScope`, then flushes `updateStyleIfNeeded()`.
   - RAII `StyleChangeScope` ([`lines 892–941`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/cocoa/ContentChangeObserver.cpp#L892-L941)) snapshots `m_wasHidden = isVisuallyHidden(element)` before style update and compares with `isConsideredVisible(element)` after. Only elements passing **`isConsideredActionableContent()`** (non-UA-shadow, `<iframe>`, `<img>` ignoring touch callout, or self/descendant with `willRespondToMouseClickEvents`) enter `m_visibilityCandidateList`.
   - `MouseMovedScope::~MouseMovedScope()` calls `confirmVisibilityCandidates()` ([`lines 649–684`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/cocoa/ContentChangeObserver.cpp#L649-L684)), which triggers layout (`updateLayout()`) and **discards candidates outside `rootView->layoutViewportRect()`** (unless they have running transitions). Any remaining onscreen candidate promotes `m_observedContentState` to `ContentChange::Visibility`.
3. **Observed async side effects** installed during `TouchEventScope` (`TouchStart` only!) or `MouseMovedScope`:
   - **DOM Timers** (`didInstallDOMTimer`, [`lines 387–405`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/cocoa/ContentChangeObserver.cpp#L387-L405)): tracks any **single-shot** `setTimeout` with **`timeout <= 400_ms`** (`setInterval` and `timeout >= 401_ms` are ignored!). Sets state to `ContentChange::Indeterminate` and **delays `click` until the timer executes** (`DOMTimerScope`) and any resulting style recalc (`setShouldObserveNextStyleRecalc(true)`) finishes!
   - **CSS Transitions** (`didAddTransition`, [`lines 295–337`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/cocoa/ContentChangeObserver.cpp#L295-L337)): tracks **only `left` and `opacity`** (`CSSPropertyID::Left || CSSPropertyID::Opacity`) on currently `isVisuallyHidden` elements whose `max(0, delay) + duration <= 300_ms`.
   - **`mouseout` listener quirk** (`didAddMouseMoveRelatedEventListener`, [`lines 550–565`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/cocoa/ContentChangeObserver.cpp#L550-L565)): when `quirks().shouldTreatAddingMouseOutEventListenerAsContentChange()` is enabled and a `mouseout` listener is added on an ancestor of `m_clickTarget`, forces `observedContentChange()` to return `ContentChange::Visibility`.
4. **Fast-path opt-out** ([`WebPageCocoa.mm#L3428-L3442`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/WebProcess/WebPage/Cocoa/WebPageCocoa.mm#L3428-L3442)): `is<HTMLFormControlElement>(*element)` OR `AccessibilityObject::isARIAControl(ariaRole)` (e.g., `role="button"`) skips the fixed observation window (unless `Visibility` was *already* detected synchronously!).
5. **Fixed observation window** ([`WebPageCocoa.mm#L3443-L3453`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/WebProcess/WebPage/Cocoa/WebPageCocoa.mm#L3443-L3453)): If neither `Visibility` nor fast-path, calls `startContentObservationForDuration(32_ms)`. Once the 32 ms window AND all observed timers/transitions/style recalcs complete, `didFinishContentChangeObserving()` fires `completeSyntheticClick()` **only** if `observedContentChange == ContentChange::None`; otherwise it cancels `click` and calls `didHandleTapAsHover()` (causing the **two-tap hover bug**!).

**Exact `isVisuallyHidden()` / `isConsideredVisible()` thresholds** ([`ContentChangeObserver.cpp#L139-L208`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/cocoa/ContentChangeObserver.cpp#L139-L208)):
- Hidden if: no `renderStyle()`, `display: none`, `visibility: hidden` (unless `IgnoreVisibilityProperty::Yes`), `opacity: 0`, fixed `logicalWidth == 0` or `logicalHeight == 0`, `-left >= width` or `-top >= height`, out-of-flow `left <= -999`, fixed `maxHeight == 0`, **any of the nearest `4` ancestors (`numberOfAncestorsToCheckForOpacity = 4`) has `opacity: 0`** (YouTube bottom bar comment), or `isHiddenBehindFullscreenElement()`.
- `isConsideredVisible()` additionally rejects elements with fixed `logicalWidth <= 1` or `logicalHeight <= 1` (1 px tracking pixels).
- `StyleChangeScope` ignores `visibility: hidden → visible` on a parent if **every** direct child renderer already had `UsedVisibility::Visible` (lines 905–920, 935–936).

---

## 6. Related CSS Properties in WebKit Source

### 6.1 `overscroll-behavior`

- **CSS Definition**: [`CSSProperties.json#L9800-L9927`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/CSSProperties.json#L9800-L9927) — shorthand `overscroll-behavior`, physical longhands `-x`/`-y`, logical `-inline`/`-block`; non-inherited, initial `auto`, values `contain | none | auto`, gated by `overscrollBehaviorEnabled`.
- **Enum**: [`Source/WebCore/platform/ScrollTypes.h#L56-L60`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/platform/ScrollTypes.h#L56-L60): `enum class OverscrollBehavior : uint8_t { Auto, Contain, None };`.
- **Scrolling Tree Mapping**: `AsyncScrollingCoordinator.cpp` ([`lines 1201–1207`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/scrolling/AsyncScrollingCoordinator.cpp#L1201-L1207)) maps `OverscrollBehavior::None → ScrollElasticity::None` and copies `horizontalOverscrollBehavior` / `verticalOverscrollBehavior` into `ScrollableAreaParameters`.
- **iOS `UIScrollView` Enforcement**: `ScrollingTreeScrollingNodeDelegateIOS::updateScrollViewForOverscrollBehavior()` ([`lines 375–387`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/RemoteLayerTree/ios/ScrollingTreeScrollingNodeDelegateIOS.mm#L375-L387)):
  ```objc
  if (RetainPtr wkScrollView = dynamic_objc_cast<WKScrollView>(scrollView))
      [wkScrollView _setBouncesInternal:horizontalOverscrollBehavior != WebCore::OverscrollBehavior::None vertical: verticalOverscrollBehavior != WebCore::OverscrollBehavior::None];
  else {
      scrollView.bouncesHorizontally = horizontalOverscrollBehavior != OverscrollBehavior::None;
      scrollView.bouncesVertically = verticalOverscrollBehavior != OverscrollBehavior::None;
  }
  if (allowPropogation == AllowOverscrollToPreventScrollPropagation::Yes) {
      [scrollView _wk_setTransfersHorizontalScrollingToParent:horizontalOverscrollBehavior == OverscrollBehavior::Auto];
      [scrollView _wk_setTransfersVerticalScrollingToParent:verticalOverscrollBehavior == OverscrollBehavior::Auto];
  }
  ```
  - Root `WKScrollView` initializes `self.alwaysBounceVertical = YES` and `self.directionalLockEnabled = YES` ([`WKScrollView.mm#L185-L186`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKScrollView.mm#L185-L186)), combines client and CSS bounce flags in `_updateBouncability` ([`lines 511–528`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKScrollView.mm#L511-L528)), and is updated with **`AllowOverscrollToPreventScrollPropagation::No`** ([`WKWebViewIOS.mm#L1174`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/API/ios/WKWebViewIOS.mm#L1174)).
  - Child `WKChildScrollView`s are updated with `AllowOverscrollToPreventScrollPropagation::Yes` ([`ScrollingTreeScrollingNodeDelegateIOS.mm#L436`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/RemoteLayerTree/ios/ScrollingTreeScrollingNodeDelegateIOS.mm#L436)), blocking scroll chaining via `_wk_setTransfersHorizontal/VerticalScrollingToParent:` when `Contain` or `None`.
- **Exact source reason why non-scrollable containers IGNORE `overscroll-behavior` in WebKit**:
  - `RenderLayerCompositor::requiresCompositingForOverflowScrolling()` ([`lines 4395–4407`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/RenderLayerCompositor.cpp#L4395-L4407)) delegates to **`RenderLayerScrollableArea::computeHasCompositedScrollableOverflow()`** ([`lines 1209–1250`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/RenderLayerScrollableArea.cpp#L1209-L1250)):
    ```cpp
    hasCompositedScrollableOverflow = canUseCompositedScrolling() && (hasScrollableHorizontalOverflow() || hasScrollableVerticalOverflow());
    ```
  - Where `hasScrollableVerticalOverflow()` is `hasVerticalOverflow() && scrollsOverflowY()`. If content does **not** actually overflow the box (e.g., a modal backdrop or `overflow: auto` div whose children fit inside), **no `ScrollingTreeOverflowScrollingNode` and no `WKChildScrollView` is created** — and in `ScrollingTreeScrollingNode.cpp#L184-L185`, `if (!allowsVerticalScrolling()) return false;` similarly gates non-root rubberbanding. Hence touches fall straight through to the ancestor scroll view, chaining scroll regardless of `overscroll-behavior: contain | none`! (Workaround: add ≥1 px inner overflow or `touch-action: none`.)

### 6.2 `user-select` & `-webkit-user-select`

- **Explicitly NOT an alias** ([`CSSProperties.json#L16150-L16213`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/CSSProperties.json#L16150-L16213)):
  - `user-select`: `"inherited": false`, initial `"auto"`, values `auto | text | none | all` (`contain` is `"status": "unimplemented"`), flag `cssUserSelectEnabled`.
  - `-webkit-user-select`: `"inherited": true`, initial `"text"`, `"status": "obsolete"`, comment: *"Not an alias of 'user-select': this property is inherited, and it only applies when it has been specified and 'user-select' has not (hence the has-explicitly-set flags on both)."*
- **Enum**: [`RenderStyleConstants.h#L527-L532`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/style/RenderStyleConstants.h#L527-L532): `enum class UserSelect : uint8_t { None, Text, All, Auto };`.
- **Resolution**: `Style::Adjuster::adjustUsedUserSelect()` ([`StyleAdjuster.cpp#L984-L1039`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/style/StyleAdjuster.cpp#L984-L1039)):
  - On Cocoa apps linked before `SDKAlignedBehavior::UserSelectSupersedesWebkitUserSelect` (or if `!cssUserSelectEnabled`), ignores unprefixed `user-select` entirely.
  - Otherwise, if `hasExplicitlySetWebkitUserSelect() && !hasExplicitlySetUserSelect()`, folds explicit prefixed `auto → text`; else resolves unprefixed `auto` to `m_parentStyle.usedUserSelectIgnoringEffectivelyInert()`. Editable elements (`userModify() != ReadOnly`) force `UserSelect::Text`.
- **iOS selection/loupe gestures**: `WKContentViewInteraction.mm` gates text interaction gestures in `textInteractionGesture:shouldBeginAtPoint:` ([`lines 3124–3168`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L3124-L3168)) (disabling double-tap text selection on non-editable content, checking `hasSelectablePositionAtPoint:` for force touch, `isOverSelectableText` from [`PositionInformationForWebPage.mm#L598`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/WebProcess/WebPage/Cocoa/PositionInformationForWebPage.mm#L598) using `hitNode->canStartSelection()`).

### 6.3 `-webkit-touch-callout`

- **CSS Definition**: [`CSSProperties.json#L17740-L17760`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/CSSProperties.json#L17740-L17760) — `"inherited": true`, initial `"default"`, values `default | none`, guarded by `ENABLE_WEBKIT_TOUCH_CALLOUT_CSS_PROPERTY`.
- **Enum**: [`StyleWebKitTouchCallout.h#L34-L37`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/style/values/non-standard/StyleWebKitTouchCallout.h#L34-L37): `enum class WebkitTouchCallout : bool { Default, None };`.
- **Enforcement**:
  - Computed into `InteractionInformationAtPosition::touchCalloutEnabled` at [`PositionInformationForWebPage.mm#L319-L320`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/WebProcess/WebPage/Cocoa/PositionInformationForWebPage.mm#L319-L320): `element.renderer()->style().touchCallout() == WebkitTouchCallout::Default`.
  - Checked in **both** modern `UIContextMenuInteraction` (`continueContextMenuInteraction:completion:`, [`WKContentViewInteraction.mm#L13455`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L13455)) and legacy `_actionSheetAssistant` (`_actionForLongPressFromPositionInformation:`, [`WKContentViewInteraction.mm#L2671`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKContentViewInteraction.mm#L2671)).
  - Side effect on `<img>`: `-webkit-touch-callout: default` causes `HTMLImageElement::willRespondToMouseClickEventsWithEditability()` to return `true` ([`HTMLImageElement.cpp#L1101-L1102`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/html/HTMLImageElement.cpp#L1101-L1102)).

### 6.4 `-webkit-user-drag`

- **CSS Definition**: [`CSSProperties.json#L16109-L16128`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/CSSProperties.json#L16109-L16128) — non-inherited, initial `"auto"`, values `auto | none | element`.
- **Enum**: [`RenderStyleConstants.h#L519-L523`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/style/RenderStyleConstants.h#L519-L523): `enum class UserDrag : uint8_t { Auto, None, Element };`.
- **WebCore & iOS `UIDragInteraction`**:
  - `DragController::draggableElement()` ([`DragController.cpp#L828-L890`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/DragController.cpp#L828-L890)): walks `parentOrShadowHostElement()`. `UserDrag::Element` starts a `DragSourceAction::DHTML` drag; `UserDrag::Auto` enables built-in dragging for `<img>`, links, attachments, color inputs, and `<model>`; `UserDrag::None` suppresses dragging on that element (note: for non-attachment elements, the loop continues checking ancestors!).
  - On iOS, `WKDragDropController` ([`WKDragDropController.mm#L117-L215,L721-L936`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/ios/WKDragDropController.mm#L201-L215)) attaches `UIDragInteraction` (or `BEDragInteraction` with BrowserEngineKit), sets `_setLiftDelay:_UIDragInteractionDefaultLiftDelay()`, and sets `_setAllowsPointerDragBeforeLiftDelay:NO`.

### 6.5 `-webkit-tap-highlight-color`

- **CSS Definition**: [`CSSProperties.json#L17641-L17663`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/CSSProperties.json#L17641-L17663) — `"inherited": true`, initial `"@TapHighlightColor"`, parser `<color>`, guarded by `ENABLE_CSS_TAP_HIGHLIGHT_COLOR`.
- **Default color**: `RenderTheme::platformTapHighlightColor()` ([`RenderTheme.cpp#L2242-L2247`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/RenderTheme.cpp#L2242-L2247)) returns **`Color::black.colorWithAlphaByte(102)`** (`rgba(0, 0, 0, 102/255)` ≈ `rgba(0, 0, 0, 0.4)`). (Neither `RenderThemeIOS.mm` nor `RenderThemeCocoa.mm` overrides it.)
- **Highlight geometry & animation**:
  - `WebPage::sendTapHighlightForNodeIfNecessary()` ([`WebPageCocoa.mm#L3865-L3915`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/WebProcess/WebPage/Cocoa/WebPageCocoa.mm#L3865-L3915)): redirects highlight from invisible labelable controls to their visible `<label>`, resolves color via `WebCore::tapHighlightColor(*renderer)` (exact helper body `[unverified]`), sends quads & `borderRadii` to UIProcess.
  - `WKClickHighlightController` ([`Source/WebKit/UIProcess/Cocoa/WKClickHighlightController.mm#L39-L43,L210-L322`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/Cocoa/WKClickHighlightController.mm#L39-L43)):
    - `minimumClickHighlightRadius = 2.0` pt (inflates quads & expands corner radii by 2 pt).
    - `clickHighlightPaintThreshold = 0.3` (30%): for elements **without** built-in click handling (i.e., not form control, `<a>`, `<label>`, `<summary>`, or link), WebKit **suppresses** the tap highlight if any quad's width or height exceeds `30%` of the unobscured viewport dimension OR total area `>= 30%` of unobscured area!
    - Fade-out animation: `CABasicAnimation` on `"opacity"` from `1 → 0`, duration **`0.1_s`** (`0.25_s` when `WebKitShowFastClickDebugTapHighlights` default is set), `kCAMediaTimingFunctionEaseInEaseOut`.

### 6.6 `scroll-snap-type`, `scroll-snap-align`, & `scroll-snap-stop`

- **CSS Definitions**: [`CSSProperties.json#L16734-L16820`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/CSSProperties.json#L16734-L16820) — all non-inherited, discrete:
  - `scroll-snap-type`: initial `none`, parsed by `consumeScrollSnapType()` ([`CSSPropertyParserConsumer+ScrollSnap.cpp#L37-L57`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/parser/CSSPropertyParserConsumer+ScrollSnap.cpp#L37-L57)), omitting explicit `proximity` for canonical serialization.
  - `scroll-snap-align`: initial `none`, grammar `[ none | start | end | center ]{1,2}`.
  - `scroll-snap-stop`: initial `normal`, values `always | normal`.
- **Exact `proximity` threshold** ([`Source/WebCore/page/scrolling/ScrollSnapOffsetsInfo.cpp#L221-L228`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/scrolling/ScrollSnapOffsetsInfo.cpp#L221-L228)):
  ```cpp
  static const float ratioOfScrollPortAxisLengthToBeConsideredForProximity = 0.3;
  return std::abs(float {candidateSnapOffset - scrollDestinationOffset}) <= (viewportLength * ratioOfScrollPortAxisLengthToBeConsideredForProximity);
  ```
  WebKit snaps under `proximity` when the scroll destination lies within **30% of the scrollport length** along that axis.
- **iOS deceleration rate**: [`ScrollingTreeScrollingNodeDelegateIOS.mm#L457-L460`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebKit/UIProcess/RemoteLayerTree/ios/ScrollingTreeScrollingNodeDelegateIOS.mm#L457-L460) switches `UIScrollView.decelerationRate` to **`UIScrollViewDecelerationRateFast`** whenever *either* horizontal or vertical snap offsets are non-empty (with a `FIXME` noting that in 2D scrolling it speeds up deceleration on the non-snapping axis too).
- **Tie-breaking & `scroll-snap-stop: always`**: [`ScrollSnapOffsetsInfo.cpp#L112,L393-L402`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/scrolling/ScrollSnapOffsetsInfo.cpp#L393-L402) merges duplicate offsets by promoting `stop` to `ScrollSnapStop::Always` if any contributing box specifies `always`.

### 6.7 `pointer-events`

- **CSS Definition**: [`CSSProperties.json#L10321-L10353`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/CSSProperties.json#L10321-L10353) — **`"inherited": true`**, initial `"auto"`, 11 values.
- **Enum**: [`RenderStyleConstants.h#L789-L801`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/style/RenderStyleConstants.h#L789-L801): `None`, `Auto`, `Stroke`, `Fill`, `Painted`, `Visible`, `VisibleStroke`, `VisibleFill`, `VisiblePainted`, `BoundingBox`, `All`.
- **Hit-test & `EventRegion` / `touch-action` interaction**:
  - `RenderObject::usedPointerEvents()` ([`RenderObject.cpp#L2619-L2624`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/RenderObject.cpp#L2619-L2624)): returns `PointerEvents::None` for non-root renderers during view-transition rendering suppression; otherwise `style().usedPointerEvents()`.
  - `RenderElement::visibleToHitTesting()` ([`RenderElementStyleInlines.h#L175-L181`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/RenderElementStyleInlines.h#L175-L181)): requires `visibility == Visible`, `!isSkippedContent()`, and `(ignoreCSSPointerEventsProperty || usedPointerEvents() != PointerEvents::None)`. SVG sub-target rules live in [`PointerEventsHitRules.cpp#L25-L65`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/PointerEventsHitRules.cpp#L25-L65).
  - **Because `EventRegion::unite()` returns immediately on `usedPointerEvents() == PointerEvents::None`** ([`EventRegion.cpp#L655-L656`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/EventRegion.cpp#L655-L656)), setting `pointer-events: none; touch-action: none` makes the element completely invisible to `EventRegion` — touches pass through to whatever underlying layer's `touch-action` covers that pixel! However, because `computeUsedTouchAction()` runs on the DOM style tree without checking `pointer-events`, a descendant with `pointer-events: auto` inside a `pointer-events: none; touch-action: none` parent **still inherits `usedTouchAction: none`**!

### 6.8 `cursor` (`cursor: pointer` & `MouseClick` / `InteractionRegion`)

- **CSS Definition & Parser**: [`CSSProperties.json#L6388-L6471`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/CSSProperties.json#L6388-L6471) (`"inherited": true`, initial `"auto"`), parsed by `consumeCursor()` ([`CSSPropertyParserConsumer+UI.cpp#L45-L80`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/parser/CSSPropertyParserConsumer+UI.cpp#L45-L80), including quirks-mode `hand → pointer`).
- **Exact relationship to `EventListenerRegionType::MouseClick`**:
  - `cursor: pointer` does **NOT** directly add `EventListenerRegionType::MouseClick`! Instead, [`StyleAdjuster.cpp#L414-L420`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/style/StyleAdjuster.cpp#L414-L420) adds `EventListenerRegionType::MouseClick` when `shouldBuildInteractionRegions()` and `node->willRespondToMouseClickEventsWithEditability(...)` is true.
  - Then, **`InteractionRegion.cpp`** ([`lines 159–172, 628–629`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/InteractionRegion.cpp#L628-L629)) combines **both**: `hasListener` (`EventListenerRegionType::MouseClick`) and `hasPointer` (`hasInteractiveCursorType` matching `Pointer`, `Move`, `Text`, or `VerticalText`, or `shouldAllowNonInteractiveCursorForElement`, or `<label>` associated with an enabled control).
  - Conversely, when `ENABLE(INTERACTION_REGIONS_IN_EVENT_REGION)` is active, [`StyleAdjuster.cpp#L943-L947`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/style/StyleAdjuster.cpp#L943-L947) **resets `cursor: pointer` back to `auto` on `<body>`** when `<body>` has `EventListenerRegionType::MouseClick`, preventing the entire page from turning into one giant interaction region.

---

## References & Bug Links

- WebKit source snapshot: [`github.com/WebKit/WebKit` @ `61a42e4075d6e98346cd096c82cdba41861a1d32`](https://github.com/WebKit/WebKit/tree/61a42e4075d6e98346cd096c82cdba41861a1d32)
- [WebKit Bug 133112 – Touch-action CSS property support](https://bugs.webkit.org/show_bug.cgi?id=133112)
- [WebKit Bug 149854 – Implement `touch-action: manipulation;` for iOS](https://bugs.webkit.org/show_bug.cgi?id=149854)
- [WebKit Bug 151933 – Tapping on `<body>` doesn't fire click events (`r237658` / `r237978`)](https://bugs.webkit.org/show_bug.cgi?id=151933)
- [WebKit Bug 176454 – Implement CSS `overscroll-behavior`](https://bugs.webkit.org/show_bug.cgi?id=176454)
- [WebKit Bug 221342 – `releasePointerCapture` leaves `targetOverride` set](https://bugs.webkit.org/show_bug.cgi?id=221342) (cited in `PointerCaptureController.cpp:130`)
- [WebKit Bug 284852 – Store coalesced and predicted touches per-touch](https://bugs.webkit.org/show_bug.cgi?id=284852) (cited in `WKTouchEventsGestureRecognizer.mm:371`)
- [WebKit Blog – More Responsive Tapping on iOS (2015)](https://webkit.org/blog/5610/more-responsive-tapping-on-ios/)
- [WebKit Blog – WebKit Features in Safari 16.0 (`overscroll-behavior`)](https://webkit.org/blog/13152/webkit-features-in-safari-16-0/)
- [WebKit Blog – WebKit Features in Safari 18.2 (`touch-action` serialization order)](https://webkit.org/blog/16301/webkit-features-in-safari-18-2/)
- [WebKit CSS Feature Status](https://webkit.org/css-status/)
- [When `setTimeout` is a blocking call after all (analysis of 400 ms `ContentChangeObserver` timer)](https://cldfire.dev/when-settimeout-is-blocking/)

---

**Navigation:** [← Ch. 12: Chromium / Blink C++ Source Internals](12_blink_chromium_source_internals.md) | [Master Index](../README.md) | [Ch. 14: Gecko / Firefox & Stylo Rust Source Internals →](14_gecko_firefox_source_internals.md)
