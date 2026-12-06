<!-- Part 3 · Web Standards & CSS | Chapter 11 | Internal Section Prefix: §13 -->
> **Part 3 · Web Standards & CSS · Chapter 11** *(Internal section prefix: `§13`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 13: CSS Properties, Scrolling, Viewport APIs & Interaction Media Queries — Deep Dive

> **Scope & Baseline Date:** December 2026. Browser support baselines reflect MDN Browser Compat Data (BCD), Can I Use, W3C/CSSWG specifications, Chrome Platform Status, Microsoft Edge release notes, WebKit Bugzilla, and Web Platform Tests (WPT) verified as of December 2026 (contemporary releases: Chrome/Edge ~156–159, Firefox ~157–161, Safari ~26–27.2 stable / 27.3 preview).
>
> **Notation:** Claims lacking a direct primary spec clause, bug entry, or WPT result are explicitly tagged **`[Unverified]`** and consolidated in [Section 13.9](#139-verified-vs-unverified-gaps-audit).

---

## Table of Contents

- [13.1 `touch-action` Extreme Edge Cases](#131-touch-action-extreme-edge-cases)
  - [13.1.1 Specification Landscape: Pointer Events Level 3 vs Level 4](#1311-specification-landscape-pointer-events-level-3-vs-level-4)
  - [13.1.2 Formal Definition, Grammar & Browser Support](#1312-formal-definition-grammar--browser-support)
  - [13.1.3 Directional Semantics (Content Movement vs. Finger Drag)](#1313-directional-semantics-content-movement-vs-finger-drag)
  - [13.1.4 CSS Transforms (`rotate()`, `scale(-1, 1)`)](#1314-css-transforms-rotate-scale-1-1)
  - [13.1.5 Writing Modes (`writing-mode: vertical-rl`) & Direction (`direction: rtl`)](#1315-writing-modes-writing-mode-vertical-rl--direction-rtl)
  - [13.1.6 Ancestor Intersection, Scroll Container Stopping Rule & Out-of-Flow Boxes](#1316-ancestor-intersection-scroll-container-stopping-rule--out-of-flow-boxes)
  - [13.1.7 Shadow DOM Flat Tree, `<slot>` & `display: contents`](#1317-shadow-dom-flat-tree-slot--display-contents)
  - [13.1.8 Same-Origin & Cross-Origin `<iframe>` Boundaries](#1318-same-origin--cross-origin-iframe-boundaries)
  - [13.1.9 Element Applicability: Non-Replaced Inlines & Table Internal Boxes](#1319-element-applicability-non-replaced-inlines--table-internal-boxes)
  - [13.1.10 SVG Elements (`<svg>`, `<g>`, `<path>`, `<rect>`, `<circle>`)](#13110-svg-elements-svg-g-path-rect-circle)
  - [13.1.11 Native Form Controls, `contenteditable` & Media Elements](#13111-native-form-controls-contenteditable--media-elements)
  - [13.1.12 Hit-Testing Interactions: `pointer-events`, `opacity`, `visibility`, `clip-path`, `overflow`](#13112-hit-testing-interactions-pointer-events-opacity-visibility-clip-path-overflow)
  - [13.1.13 Scroll Latching & Single-Axis Directional Lock](#13113-scroll-latching--single-axis-directional-lock)
  - [13.1.14 Dynamic Mutation Mid-Gesture vs. Between Taps of a Double-Tap](#13114-dynamic-mutation-mid-gesture-vs-between-taps-of-a-double-tap)
  - [13.1.15 Stylus Handwriting & Pen Interaction](#13115-stylus-handwriting--pen-interaction)
- [13.2 `overscroll-behavior` (CSS Overscroll Behavior Module Levels 1 & 2)](#132-overscroll-behavior-css-overscroll-behavior-module-levels-1--2)
- [13.3 CSS Scroll Snap Module Levels 1 & 2 + `scrollend`](#133-css-scroll-snap-module-levels-1--2--scrollend)
- [13.4 Selection, Callouts, Dragging, Tap Highlights & Inertness](#134-selection-callouts-dragging-tap-highlights--inertness)
- [13.5 Overflow, Scrollbars, Anchoring & Compositing Hints](#135-overflow-scrollbars-anchoring--compositing-hints)
- [13.6 Viewport, Visual Viewport, Virtual Keyboard & Safe Areas](#136-viewport-visual-viewport-virtual-keyboard--safe-areas)
- [13.7 Interaction Media Queries, Motion Preferences & Scroll-Driven Animations](#137-interaction-media-queries-motion-preferences--scroll-driven-animations)
- [13.8 Master Cross-Browser Quick Reference Table](#138-master-cross-browser-quick-reference-table)
- [13.9 Verified vs. Unverified Gaps Audit](#139-verified-vs-unverified-gaps-audit)
- [13.10 Full Reference URL Index](#1310-full-reference-url-index)

---

## 13.1 `touch-action` Extreme Edge Cases

`touch-action` is the declarative contract between author CSS and the browser's compositor thread. Unlike calling `event.preventDefault()` inside a non-passive `touchstart` or `touchmove` listener (which forces the compositor to stall scrolling until the main thread responds), `touch-action` lets the browser decide **before dispatching pointer events** whether an active touch contact may initiate native direct manipulation (panning, pinch-zooming, double-tap zoom) and consequently emit `pointercancel`.

### 13.1.1 Specification Landscape: Pointer Events Level 3 vs Level 4

| Specification | Status / Date | Section | Key `touch-action` Differences | URL |
| :--- | :--- | :--- | :--- | :--- |
| **Pointer Events Level 3** | W3C Recommendation (2026-06-30) | §8.1–8.3 | Dropped unidirectional keywords (`pan-left`, `pan-right`, `pan-up`, `pan-down`) due to lack of multi-engine interoperability (Chromium-only). | https://www.w3.org/TR/pointerevents3/ |
| **Pointer Events Level 4** | W3C Editor's Draft (2026-10-08) | §7.1 | Merges Mouse & Wheel Events from UI Events; restores `pan-left`, `pan-right`, `pan-up`, `pan-down`; adds `persistentDeviceId`. | https://www.w3.org/TR/pointerevents/ <br> https://w3c.github.io/pointerevents/ |

### 13.1.2 Formal Definition, Grammar & Browser Support

Source: MDN `touch-action` (modified 2026-04-20): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action

**Formal syntax (Pointer Events Level 4 / MDN):**
```css
touch-action =
  auto |
  none |
  [ [ pan-x | pan-left | pan-right ] || [ pan-y | pan-up | pan-down ] || pinch-zoom ] |
  manipulation
```

**Formal property table:**

| Attribute | Value |
| :--- | :--- |
| **Initial value** | `auto` |
| **Applies to** | All elements **except**: non-replaced inline elements, table rows, row groups, table columns, and column groups |
| **Inherited** | `no` *(effective behavior simulates narrowing inheritance via ancestor intersection; see §13.1.6)* |
| **Computed value** | As specified |
| **Animation type** | Not animatable |

**Syntax rules & invalid combinations:**
- Combining opposing unidirectional keywords on the same axis is **invalid CSS** (the entire declaration is dropped by the parser): e.g., `touch-action: pan-left pan-right` is invalid — write `touch-action: pan-x`. Likewise `pan-up pan-down` is invalid — write `pan-y`.
- `auto`, `none`, and `manipulation` are standalone and cannot be combined with `pan-*` or `pinch-zoom`.
- `manipulation` is functionally equivalent to `pan-x pan-y pinch-zoom` **plus** suppression of non-standard double-tap behaviors (such as double-tap-to-zoom, thereby eliminating the legacy 300 ms synthetic `click` delay on mobile viewports without disabling accessibility pinch-zoom).
- Cross-axis combinations are valid in any order via the CSS `||` combinator: e.g., `touch-action: pan-right pan-down pinch-zoom`.

**Browser Compatibility (MDN BCD, verified 2026-04-20):**

| Feature / Keyword | Chrome | Edge | Firefox | Opera | Safari (macOS) | Chrome Android | Firefox Android | Safari iOS | WebView Android | WebView iOS | Samsung Internet |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `auto`, `manipulation` | 36 | 12 | 52 | 23 | 13 | 36 | 52 | **9.3** | 37 | **9.3** | 3 |
| `none`, `pan-x`, `pan-y` | 36 | 12 | 52 | 23 | 13 | 36 | 52 | **13** | 37 | **13** | 3 |
| `pinch-zoom` | 56 | 12 | 85 | 43 | 13 | 56 | 85 | 13 | 56 | 13 | 6 |
| `pan-left`, `pan-right`, `pan-up`, `pan-down` | 55 | 79 | **No** | 42 | **No** | 55 | **No** | **No** | 55 | **No** | 6 |

> **Historical iOS Note:** Safari iOS 9.3–12.x supported *only* `auto` and `manipulation`. Support for `none`, `pan-x`, `pan-y`, and `pinch-zoom` shipped in **iOS 13 / WebView iOS 13** — one reason legacy gesture libraries retained non-passive `touchmove` fallbacks for older iOS targets.

### 13.1.3 Directional Semantics (Content Movement vs. Finger Drag)

A pervasive source of bugs with unidirectional `touch-action` keywords is confusing **finger travel direction** with **scroll/viewport direction**. In Pointer Events, `pan-left`/`pan-right`/`pan-up`/`pan-down` describe the direction in which the **content/page shifts** (equivalently, dragging to reveal content hidden beyond that edge under natural scrolling), which is **opposite** to the finger drag vector:

| Keyword | Direction User's Finger Moves (Start of Gesture) | Content / Scroll Effect | Typical Gesture Use Case |
| :--- | :--- | :--- | :--- |
| `pan-left` | **Rightward** (`dx > 0`) | Scrolls/reveals content further to the **left** (`scrollLeft` decreases in LTR) | Edge-swipe panel at left edge; custom left-swipe action while still permitting scrolling back left |
| `pan-right` | **Leftward** (`dx < 0`) | Scrolls/reveals content further to the **right** (`scrollLeft` increases in LTR) | Blocking right-drag (e.g. swipe-to-dismiss) while still allowing advancing right |
| `pan-up` | **Downward** (`dy > 0`) | Scrolls/reveals content further **up** (`scrollTop` decreases) | Custom upward-drag sheet while still allowing scrolling up |
| `pan-down` | **Upward** (`dy < 0`) | Scrolls/reveals content further **down** (`scrollTop` increases) | Custom pull-to-refresh at `scrollTop === 0` (allow scrolling down, hijack downward finger drag!) |
| `pan-x` | Leftward or rightward | Bidirectional horizontal panning | Vertical custom slider inside a horizontal carousel |
| `pan-y` | Upward or downward | Bidirectional vertical panning | Horizontal swipe carousel / swipeable list item inside a vertically scrolling page |

**Mid-gesture reversal rule:** Unidirectional restrictions constrain only how a single-finger scroll is **initiated**. Once scrolling has legitimately started in a permitted direction, the user **may reverse direction within the same continuous touch contact** without cancelling native scrolling (e.g., on `pan-down`, dragging the finger up starts scrolling down; while keeping the finger on the glass, dragging back down scrolls back up).

### 13.1.4 CSS Transforms (`rotate()`, `scale(-1, 1)`)

**Normative rule & WPT verification:** `touch-action` directions are evaluated in the **element's local (transformed) coordinate space**, not raw physical screen axes, per WPT `pointerevent_touch-action-rotated-divs_touch-manual.html` (https://chromium.googlesource.com/external/w3c/web-platform-tests/+/refs/tags/merge_pr_57726/pointerevents/pointerevent_touch-action-rotated-divs_touch-manual.html):

- On a `<div>` with `transform: rotate(-90deg)`:
  - `touch-action: pan-x` permits **vertical** finger drags on screen (the element's rotated local X axis), which trigger scrolling and emit `pointercancel`, while blocking horizontal finger drags on screen.
  - `touch-action: pan-y` permits **horizontal** finger drags on screen (the element's rotated local Y axis) and blocks vertical finger drags on screen.

```
Untransformed element:              transform: rotate(-90deg):
  local X ──────► (screen +X)         local X ▲ (screen -Y)
  local Y ▼       (screen +Y)         local Y ──────► (screen +X)
  pan-x = horizontal drag             pan-x = VERTICAL screen drag
  pan-y = vertical drag               pan-y = HORIZONTAL screen drag
```

- **`[Unverified]` Engine pass rates & `scale(-1, 1)` mirroring:** While the WPT test above specifies local rotated coordinates for `rotate(-90deg)` with `pan-x`/`pan-y`, public automated WPT pass-rate matrices for Blink, WebKit, and Gecko on **manual** rotated `touch-action` tests — and whether `transform: scale(-1, 1)` flips Chromium's unidirectional `pan-left`/`pan-right` — were not directly verified in this audit. Because Chromium represents hit-test regions via compositor *Paint Touch-Action Rects* (https://www.chromium.org/teams/rendering/), developers building mirrored or arbitrarily rotated canvases should avoid relying on unidirectional `pan-left`/`pan-right` under negative scales and instead set `touch-action: none` on the interactive canvas surface.

### 13.1.5 Writing Modes (`writing-mode: vertical-rl`) & Direction (`direction: rtl`)

- All existing `touch-action` keywords (`pan-x`, `pan-y`, `pan-left`, `pan-right`, `pan-up`, `pan-down`) are strictly **physical** box axes — they do **not** flip or rotate when `writing-mode: vertical-rl`, `writing-mode: vertical-lr`, or `direction: rtl` is applied.
  - In `writing-mode: vertical-rl`, lines flow vertically (inline axis = Y) and blocks progress right-to-left (block axis = X). Allowing block scrolling requires `touch-action: pan-x`, *not* `pan-y`.
  - In `direction: rtl`, `pan-left` still refers to physical left (finger moving rightward), even though `inline-start` is on the physical right.
- **Logical keywords proposal:** Logical values (`pan-inline`, `pan-block`) were proposed in `w3c/pointerevents#505` (cross-referenced by internationalization working groups in `afrlreq#52`, `alreq#289`, and `hlreq#42`, April 2025), but **no browser implements logical `touch-action` keywords** as of December 2026.

### 13.1.6 Ancestor Intersection, Scroll Container Stopping Rule & Out-of-Flow Boxes

Although `touch-action` has `Inherited: no`, the browser computes an **effective `touch-action`** by taking the **set intersection** of allowed behaviors starting from the hit-tested target element and walking upward **up to and including the nearest inclusive ancestor that is a scroll container** (as defined by CSS Overflow Module Level 3 — i.e., `overflow: hidden | scroll | auto`, *not* `visible` or `clip`):

> *"A direct manipulation interaction for panning is supported if it conforms to the `touch-action` property of each element between the hit tested element and its nearest inclusive ancestor that is a scroll container (as defined in [CSS-OVERFLOW-3])."* — quoted from `w3c/pointerevents#516` (https://github.com/w3c/pointerevents/issues/516)

**Intersection algebra examples** (for a hit-tested child inside an ancestor inside a vertical scroll container):

| Hit-Tested Child | Intermediate Non-Scroll Ancestor | Nearest Scroll Container | Effective Allowed Actions |
| :--- | :--- | :--- | :--- |
| `pan-x` | `auto` | `auto` | `pan-x` (vertical scroll blocked; pinch-zoom blocked!) |
| `pan-x` | `pan-y` | `auto` | **`none`** (`{pan-x} ∩ {pan-y} = ∅`) |
| `auto` | `none` | `auto` | **`none`** (a child **cannot** widen an ancestor's `none`!) |
| `none` | `auto` | `pan-y` | **`none`** |
| `pan-y` | `manipulation` | `auto` | `pan-y` (`{pan-y} ∩ {pan-x, pan-y, pinch-zoom}`) |
| `pan-x` (inside nested scroller with `overflow: auto; touch-action: auto`) | Outer ancestor has `touch-action: none` | Inner scroller stops the walk! | Inner scroller's `pan-x` **is allowed** — once inside the nested scroll container, the walk stops at that scroll container! |

> **Subtle Trap:** Setting `touch-action: pan-y` on a container also **disables `pinch-zoom`** on its descendants because `pinch-zoom` is absent from `{pan-y}`. To preserve accessibility pinch-zoom alongside vertical scrolling, write `touch-action: pan-y pinch-zoom`.

**Historical engine divergence on "capable of scrolling" (`w3c/pointerevents#319`, https://github.com/w3c/pointerevents/issues/319):**
- Gecko treated any `overflow: auto` element as a scroll container for `touch-action` walk termination regardless of whether its content actually overflowed.
- Blink historically checked whether layout actually overflowed before stopping the walk, causing subtle style-recalc timing inconsistencies when content grew across the overflow boundary.

**Out-of-flow positioning (`position: fixed`, `position: absolute`, `position: sticky`):**
- `position: sticky` stays in normal flow inside its nearest scrolling ancestor, so its DOM/flat-tree ancestor chain and containing-block chain align for `touch-action`.
- For `position: absolute` and `position: fixed`, Blink's `EventHandler.cpp` notes `// Scrolling propagates along the containing block chain`, whereas Blink's style-time effective touch-action computation runs along **Flat Tree Order Style Recalc** before producing *Paint Touch-Action Rects* (https://www.chromium.org/teams/rendering/).
- **`[Unverified]`** Exact cross-engine behavior (Blink vs. WebKit vs. Gecko) when an `absolute` or `fixed` child is a DOM descendant of a `touch-action: none` element whose containing block lies *outside* that element (e.g., `position: fixed` escaping to the initial containing block) was not directly confirmed via a dedicated WPT result. Defensive rule: declare `touch-action` explicitly on `position: fixed` / `position: absolute` interactive overlays rather than relying on inherited narrowing from a DOM parent outside the containing-block chain.

### 13.1.7 Shadow DOM Flat Tree, `<slot>` & `display: contents`

- Blink computes style-time effective `touch-action` in **flat tree order** (the composed tree after Shadow DOM slot assignment — https://www.chromium.org/teams/rendering/). Thus, a slotted light-DOM element inherits effective `touch-action` narrowing from its shadow-tree ancestor container (the element surrounding `<slot>`), not solely its light-DOM parent.
- Both `<slot>` (by default in UA stylesheets) and elements styled with `display: contents` generate **no principal CSS box**.
- **`[Unverified]`** Whether setting `touch-action: none` *directly* on a `display: contents` wrapper or directly on a `<slot>` element (as opposed to an element generating a principal box) participates in the ancestor intersection across Blink, WebKit, and Gecko was not directly verified via WPT. Always apply `touch-action` to a box-generating element (`:host`, a wrapper `<div>` with `display: block`, or `::slotted(*)`) rather than directly to `<slot>` or `display: contents`.

### 13.1.8 Same-Origin & Cross-Origin `<iframe>` Boundaries

Per `w3c/pointerevents#325` (https://github.com/w3c/pointerevents/issues/325), WebKit bugs `213846` and `200204`, and Gecko bug `1657479` (WPT PR `24899`):

- **Setting `<iframe style="touch-action: none">` does NOT prevent scrolling inside the child document, NOR does it prevent scroll chaining from the child iframe to the parent document**, across Chrome, Firefox, and Safari (both same-origin and cross-origin).
- Each `<iframe>` establishes a **separate browsing context**; the `touch-action` ancestor walk terminates at the inner document's root and does **not** cross up through the host `<iframe>` element.
- **Sharp contrast with `pointer-events: none`:** Setting `pointer-events: none` on an `<iframe>` *does* block hit-testing into the child document, sending touches straight to the parent layer underneath (useful during active drag operations over embedded maps/videos so a fast drag doesn't get swallowed by a cross-origin iframe!).
- To suppress panning inside an `<iframe>`, `touch-action: none` must be applied **inside the iframe's own document** (impossible for third-party cross-origin iframes without their cooperation; overlay a transparent cover `<div>` or toggle `iframe { pointer-events: none }` while dragging instead).

### 13.1.9 Element Applicability: Non-Replaced Inlines & Table Internal Boxes

Per Pointer Events §7.1 / MDN, `touch-action` is **ignored** on elements that do not satisfy its *Applies to* clause:

| Element / `display` Type | Does `touch-action` Apply? | Workaround if Ignored |
| :--- | :---: | :--- |
| Block / Flex / Grid containers (`<div>`, `<section>`, `<p>`) | **Yes** | — |
| `display: inline-block`, `inline-flex`, `inline-grid` | **Yes** | — |
| Replaced inline elements (`<img>`, `<canvas>`, `<video>`, `<input>`, `<svg>`) | **Yes** | — |
| **Non-replaced inline elements** (`<span>`, `<a>`, `<em>`, `<strong>`, `<label>`) | **No** *(ignored!)* | Change to `display: inline-block` (or `block`), or apply `touch-action` to the enclosing block ancestor. |
| `<table>`, `display: table` / `inline-table` | **Yes** | — |
| Table cells (`<td>`, `<th>`, `display: table-cell`) | **Yes** | — |
| Table caption (`<caption>`, `display: table-caption`) | **Yes** | — |
| **Table internal structural boxes** (`<tr>`, `<tbody>`, `<thead>`, `<tfoot>`, `<col>`, `<colgroup>`) | **No** *(ignored!)* | Apply `touch-action` to `<table>` or individual `<td>` / `<th>` cells! |

> **Common Bug:** Putting `touch-action: none` on a draggable `<a href>` badge or `<span>` drag handle (default `display: inline`) or on a reorderable `<tr>` row **silently does nothing**. Always set `display: inline-block` on inline handles and apply `touch-action: none` on `tr > td` for draggable table rows.

### 13.1.10 SVG Elements (`<svg>`, `<g>`, `<path>`, `<rect>`, `<circle>`)

- `<svg>` as an outer viewport element behaves as a replaced/block-like container where `touch-action: none` is tested and supported across engines, as verified by WPT `pointerevent_touch-action-svg-none-test_touch.html` (https://github.com/web-platform-tests/wpt/blob/master/pointerevents/pointerevent_touch-action-svg-none-test_touch.html), which places `touch-action: none` on the root `<svg>` element rather than on the inner `<circle>`.
- Empirical production testing (Red Blob Games, Jan 2023: https://www.redblobgames.com/making-of/draggable/) demonstrates that setting `touch-action: none` **only on an inner SVG shape** (such as `<circle>`, `<rect>`, `<path>`, or `<g>`) fails inconsistently across browsers ("behaves badly") compared to setting `touch-action: none` on the enclosing `<svg>` root (or calling `event.preventDefault()` on a non-passive `touchstart` listener on the specific shape if the rest of the `<svg>` must remain scrollable).
- **`[Unverified]`** Whether every modern 2026 release of Blink, WebKit, and Gecko now honors `touch-action` on individual inner `<g>`/`<path>`/`<rect>`/`<circle>` elements under all zoom/transform states was not verified by an automated WPT pass matrix. Putting `touch-action: none` on the `<svg>` container (or using a selective non-passive `touchstart` handler on draggable inner shapes) remains the cross-browser safe pattern.

### 13.1.11 Native Form Controls, `contenteditable` & Media Elements

- **`<textarea>`:** A `<textarea>` is itself a **scroll container**. Per §13.1.6, an ancestor's `touch-action: none` stops at the `<textarea>` boundary when scrolling the `<textarea>`'s own text content unless `touch-action: none` is declared directly on the `<textarea>`.
- **`<input type="range">`, `<select>`, `contenteditable`, `<video controls>` — `[Unverified]`:** Exact user-agent stylesheet `touch-action` rules inside Blink, WebKit, and Gecko shadow trees for these native controls were not inspected directly from engine source repositories in this audit. In practice, note that native shadow-DOM controls (such as a range slider's thumb or `<video controls>` scrubber bar) run browser-internal pointer/touch handling that can preempt or conflict with parent swipe gestures unless excluded in JavaScript (`event.target.closest('input, select, textarea, video, [contenteditable]')`).

### 13.1.12 Hit-Testing Interactions: `pointer-events`, `opacity`, `visibility`, `clip-path`, `overflow`

`touch-action` is evaluated **only after hit-testing identifies a target element** (MDN `pointer-events`, https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/pointer-events). Any CSS property that determines whether a box can be hit directly controls whether its `touch-action` is consulted:

#### 2×2 Matrix: `pointer-events` × `touch-action`

| Scenario | Hit-Test Target | Does `touch-action: none` Apply? |
| :--- | :--- | :---: |
| Overlay sibling with `pointer-events: none; touch-action: none` over a scrollable `<div>` | Scrollable `<div>` underneath | **No** — the overlay is skipped by hit-testing, so its `touch-action` is completely ignored! |
| Overlay sibling with `pointer-events: auto; touch-action: none` over a scrollable `<div>` | The overlay | **Yes** — overlay absorbs the hit and blocks scrolling. |
| Parent with `pointer-events: none; touch-action: none`; child with `pointer-events: auto; touch-action: auto` | The child | **Yes!** Hit-test lands on child, then ancestor walk ascends through parent and intersects parent's `touch-action: none`! |
| Parent with `pointer-events: auto; touch-action: auto`; child with `pointer-events: none; touch-action: none` | The parent (through the child) | **No** — child is bypassed during hit-testing. |

#### Visibility, Opacity, Clipping & Masking Summary

| CSS Property | Participates in Hit-Testing? | Effective `touch-action` Impact |
| :--- | :--- | :--- |
| `opacity: 0` | **Yes** (fully transparent boxes are still hit-tested!) | **Still applies!** A forgotten `opacity: 0` overlay with `touch-action: none` silently deadlocks page scrolling unless paired with `pointer-events: none`, `visibility: hidden`, or `display: none`. |
| `visibility: hidden` | **No** (box is invisible, unfocusable, excluded from accessibility tree; descendants with `visibility: visible` opt back in — https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/visibility) | Ignored on hidden leaf boxes; however, a `visibility: visible` descendant inside a `visibility: hidden; touch-action: none` parent is hit-testable (and walks its ancestor chain). |
| `clip-path: <shape>` | **Clipped-out regions do NOT receive pointer events** per CSS Masking Module Level 1 (https://www.w3.org/TR/css-masking-1/) | Only touches *inside* the visible clipped geometry hit the element and trigger its `touch-action`. |
| `mask-image` / `mask` | **Yes — masking does NOT affect hit-testing** per CSS Masking Level 1 (`"The mask-image property has no effect on the geometry or hit-testing of any element's CSS boxes"`) | Transparent masked holes still capture hits and enforce the element's `touch-action`! |
| `overflow: hidden` | Clipped descendants cannot be scrolled by touch, **IS** a scroll container | **Stops** the `touch-action` ancestor walk (same as `scroll`/`auto`)! |
| `overflow: clip` | Clipped descendants are visually clipped, **NOT** a scroll container | Does **NOT** stop the `touch-action` ancestor walk! |

### 13.1.13 Scroll Latching & Single-Axis Directional Lock

Per `w3c/pointerevents#303` (https://github.com/w3c/pointerevents/issues/303; WPT PR `40464`, Gecko bug `1837532`):

- **Disallowed-axis latching:** On a single-axis element (e.g., `touch-action: pan-y` on a horizontal carousel card), if the user starts dragging along the **disallowed** axis (horizontally), Chrome and WebKit lock that finger contact *out* of native vertical scrolling for the remainder of that contact — angling the finger vertically mid-swipe will **not** suddenly trigger vertical scroll and fire `pointercancel`.
- **Root-scroller latching trap:** On the document root scroller with `touch-action: auto`, even when the page has **no horizontal overflow**, starting a horizontal drag can still latch the root scroller in mobile browsers and dispatch `pointercancel` to JavaScript listeners. Therefore, horizontal swipe widgets inside vertical pages **must** explicitly specify `touch-action: pan-y` (or `pan-y pinch-zoom`), never `auto`.

### 13.1.14 Dynamic Mutation Mid-Gesture vs. Between Taps of a Double-Tap

- **Mid-gesture / inside `pointerdown`:** Changing `element.style.touchAction` from `auto` to `none` **inside a `pointerdown` handler (or later in `pointermove`) does NOT affect the currently active touch contact.** Verified by WPT `pointerevent_change-touch-action-onpointerdown_touch.html` (https://github.com/web-platform-tests/wpt/blob/master/pointerevents/pointerevent_change-touch-action-onpointerdown_touch.html): the first touch still scrolls (`scrollReceivedCorrectly === true`), and `touch-action: none` takes effect only starting on the **subsequent** touch contact (`firstTouchCompleted`).
  - *Why:* The compositor latches the effective `touch-action` at hardware touch-down time, before main-thread `pointerdown` executes asynchronously.
  - *Implication:* You cannot implement "conditional scroll blocking based on JS hit logic on `pointerdown`" via `touch-action` mutation alone — either pre-tag DOM subtrees declaratively with `touch-action`, or (as a last resort with scroll-latency cost) attach a `{ passive: false }` `touchstart`/`touchmove` listener.
- **Between taps of a double-tap:** `w3c/pointerevents#171` (https://github.com/w3c/pointerevents/issues/171) records that `click`/`dblclick` dispatch details and browser-specific double-tap-to-zoom heuristics lie outside the normative scope of Pointer Events. Because each tap begins a fresh pointer contact, changing `touch-action` to `manipulation` or `none` *before* the second tap's hardware touch-down suppresses double-tap zoom on the second contact in engines that re-sample per touch-down, though exact cross-browser guarantees between taps remain **`[Unverified]`**.

### 13.1.15 Stylus Handwriting & Pen Interaction

Touch-gesture code frequently breaks OS stylus handwriting (e.g., Android Stylus Handwriting / Direct Writing) when setting overly aggressive `touch-action` rules:

- **Chromium on Android heuristic (`w3c/pointerevents#516`, https://github.com/w3c/pointerevents/issues/516):** Chromium currently requires **both `pan-x` and `pan-y`** to be permitted (`auto`, `manipulation`, or `pan-x pan-y`) in order to initiate stylus handwriting inside or near an editable field. Setting **`touch-action: none` OR even single-axis `touch-action: pan-y` silently disables Android stylus handwriting!**
- **Proposed `touch-action: handwriting` keyword:** Detailed in the Microsoft Edge explainer (https://github.com/MicrosoftEdge/MSEdgeExplainers/blob/main/Handwriting/HandwritingIntentCSSValue.md) and Chrome Status entry `5186620366782464` (https://chromestatus.com/feature/5186620366782464):
  - Explicitly opts into direct stylus handwriting independent of panning.
  - Implied by `auto` and `manipulation`, **NOT** implied by writing `pan-x pan-y pinch-zoom` directly (allowing authors to permit scroll/zoom while explicitly blocking stylus handwriting on drawing canvases!).
- **Separating pen vs. touch `touch-action`:** Tracked in long-standing `w3c/pointerevents#203` (https://github.com/w3c/pointerevents/issues/203). No separate `pen-action` property exists yet; `touch-action` governs *both* touch and direct-manipulation pen input.
- **`[Unverified]` Platform gap:** Exact `touch-action` heuristics for Windows DirectWrite / Shell Handwriting, ChromeOS stylus handwriting, and iPadOS Apple Pencil Scribble were not confirmed from primary vendor documentation in this audit.

---

## 13.2 `overscroll-behavior` (CSS Overscroll Behavior Module Levels 1 & 2)

Specifications:
- CSS Overscroll Behavior Module Level 1: https://www.w3.org/TR/css-overscroll-1/ | https://drafts.csswg.org/css-overscroll-1/
- CSS Overscroll Behavior Module Level 2 (ED, Oct 2026): https://drafts.csswg.org/css-overscroll-2/ *(introduces declarative `overscrollcontainer` / `overscrollarea` HTML attributes for native swipe-to-reveal drawers and actions)*
- MDN reference (modified 2026-10-13): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overscroll-behavior

### 13.2.1 Shorthand, Longhands & Formal Grammar

| Property | Axis Type | Relationship |
| :--- | :--- | :--- |
| `overscroll-behavior` | Physical shorthand | Sets `overscroll-behavior-x` (1st) and `overscroll-behavior-y` (2nd; defaults to 1st) |
| `overscroll-behavior-x` | Physical longhand | Horizontal scroll boundary behavior |
| `overscroll-behavior-y` | Physical longhand | Vertical scroll boundary behavior |
| `overscroll-behavior-inline` | Logical longhand | Inline-axis scroll boundary behavior (maps to `x` or `y` per `writing-mode`) |
| `overscroll-behavior-block` | Logical longhand | Block-axis scroll boundary behavior (maps to `y` or `x` per `writing-mode`) |

```css
overscroll-behavior = [ contain | none | auto | chain ]{1,2}
```

| Attribute | Value |
| :--- | :--- |
| **Initial value** | `auto` (for both longhands) |
| **Applies to** | Scroll container elements |
| **Inherited** | `no` |
| **Computed value** | As specified |
| **Animation type** | `discrete` |

### 13.2.2 Value Semantics: `auto` vs `contain` vs `none` vs `chain`

| Value | Scroll Chaining to Ancestor? | Local Overscroll Effect (rubber-band bounce / Android stretch / glow)? | Viewport Navigation Gestures (pull-to-refresh / swipe history nav)? | Typical Use Case |
| :--- | :---: | :---: | :---: | :--- |
| `auto` | **Yes** | **Yes** | **Yes** | Default document scrolling |
| `contain` | **No** *(blocked)* | **Yes** *(preserved!)* | **No** *(blocked when on root viewport; see Safari exception below!)* | Modals, chat drawers, sidebars, pull-to-refresh disable **while keeping native tactile bounce** |
| `none` | **No** *(blocked)* | **No** *(suppressed!)* | **No** *(blocked when on root viewport; see Safari exception below!)* | Full-screen games, custom canvas apps, infinite lists implementing custom JS rubber-banding |
| `chain` *(2026 ED)* | **Yes** *(preserved!)* | **No** *(suppressed!)* | Follows ancestor / root | Nested sub-scrollers that should hand off scroll seamlessly without showing an inner bounce/glow |

### 13.2.3 Browser Compatibility (MDN BCD, verified 2026-10-13)

| Sub-Feature | Chrome | Edge | Firefox | Opera | Safari (macOS) | Safari iOS | Samsung Internet |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `auto`, `contain`, `none` *(overflowing scroll containers)* | 63 | 79 *(18 legacy)* | 59 | 50 | 16 | 16 | 8 |
| **Non-scrollable scroll containers** *(e.g. `overflow: hidden`, or `overflow: auto` with zero overflow)* | **144** | **144** | **150** | **128** | **No** *(bug `243452`)* | **No** *(bug `243452`)* | **31** |
| **`chain` keyword** | **150** | **150** | **157** | **134** | **No** | **No** | — |

### 13.2.4 Root Viewport Propagation Rule (`<html>` vs. `<body>`)

Per CSSWG issues `w3c/csswg-drafts#6406` and `#6079` (plus Chromium tracking issue `issues.chromium.org/41453796`):

- **`overscroll-behavior` propagates to the viewport ONLY from the root `<html>` (`:root`) element — NEVER from `<body>`!**
- This deliberately differs from legacy `overflow` and `background` propagation: in `w3c/csswg-drafts#6079`, the CSSWG resolved that **no newly standardized CSS properties will propagate from `<body>` to the viewport**.
- *Historical compatibility quirk:* Chromium previously propagated `overscroll-behavior` from `<body>` in some contexts, masking author bugs until tested in Firefox/Safari. Inside `<iframe>` documents, MDN recommends declaring `overscroll-behavior` on `html` (and optionally `body` for legacy WebView/iframe safety):

```css
/* ✅ Correct: target :root / html, NOT body alone */
html {
  overscroll-behavior-y: contain;
}
```

### 13.2.5 The Non-Scrollable Element & Modal Backdrop Scroll-Chaining Trap

Historically, browsers ignored `overscroll-behavior: contain | none` on any element that **lacked actual scrollable overflow** (including `overflow: hidden` backdrops and short `overflow: auto` modal bodies whose content fit vertically). Swiping on a modal backdrop therefore chained straight through to scroll the background page!

- **2026 Modern Behavior (Chrome/Edge 144+, Firefox 150+, Opera 128+, Samsung 31+):** `overscroll-behavior` now works on **non-scrollable scroll containers** (`overflow: hidden`, or `overflow: auto | scroll` with zero overflow).
- **Safari / WebKit Gap:** Still unsupported in Safari & Safari iOS — tracked in WebKit Bug `243452` (https://bugs.webkit.org/show_bug.cgi?id=243452).
- **`overflow: clip` / `overflow: visible` Caveat:** Neither creates a scroll container, so `overscroll-behavior` **never** applies to them in *any* browser — including along the `clip` axis of Chrome 156+ single-axis scroll containers (`overflow: auto clip`; see §13.5.1).

```css
/* Cross-browser modal backdrop scroll-lock pattern (incl. Safari iOS workaround) */
dialog::backdrop {
  overscroll-behavior: contain; /* Works in Chrome 144+, Firefox 150+ */
  overflow: hidden;
  touch-action: none;           /* Essential fallback for Safari iOS (bug 243452) */
}

/* For short scrollable modal content on Safari iOS, legacy 1px spacer hack
   or body scroll-lock may still be needed when scrollHeight === clientHeight. */
.modal-body {
  overflow-y: auto;
  overscroll-behavior-y: contain;
}
```

### 13.2.6 Visual Viewport Panning Resolution (`w3c/csswg-drafts#12919`)

In October 2025 (`w3c/csswg-drafts#12919`), CSSWG affirmed that `overscroll-behavior: contain | none` **must NOT block panning the visual viewport when the user is pinch-zoomed in** — ensuring accessibility zoom users can never become trapped inside a `contain`/`none` region.

### 13.2.7 Pull-to-Refresh & Horizontal Swipe Navigation Divergences

| Browser / Platform | `overscroll-behavior-y: contain \| none` vs. Pull-to-Refresh | `overscroll-behavior-x: contain \| none` vs. Horizontal Back/Forward Swipe |
| :--- | :--- | :--- |
| **Chrome (Desktop / Android)** | **Suppresses** Android pull-to-refresh when set on `html` | **Suppresses** trackpad & touchscreen horizontal history back/forward swipe |
| **Firefox (Desktop / Android)** | **Suppresses** Android pull-to-refresh when set on `html` | **Suppresses** horizontal history swipe navigation |
| **Safari (macOS)** | N/A | **Does NOT suppress** horizontal history swipe navigation! Tracked in WebKit Bug `240183` (https://bugs.webkit.org/show_bug.cgi?id=240183, status `NEW`, modified 2026-07-21, Radar `93266376`, WebKit changeset `291497`) — intentional WebKit stance to preserve user control over navigation. |
| **Safari (iOS)** | Known regression/limitation with `overscroll-behavior-y: contain` on `html` reported in WebKit Bug `240183` Comment 6 (Nov 2025) and WebKit Bug `235851`; verify against target iOS release if relying on pull-to-refresh suppression. | **System bezel edge-swipe back cannot be disabled via CSS** (OS-level gesture; also note `touch-action` cannot override iOS screen-edge system back gestures). |

---

## 13.3 CSS Scroll Snap Module Levels 1 & 2 + `scrollend`

Specifications:
- CSS Scroll Snap Module Level 1: https://www.w3.org/TR/css-scroll-snap-1/ | ED: https://github.com/w3c/csswg-drafts/blob/master/css-scroll-snap-1/Overview.bs
- CSS Scroll Snap Module Level 2 (`scrollsnapchange`, `scrollsnapchanging`)
- CSSOM View Module (`scrollend`)

### 13.3.1 Coordinate Model: Scrollport, Snapport & Snap Area

```
┌────────────────── Scroll Container (overflow: auto/scroll) ──────────────────┐
│  ◄─── scroll-padding-left ───►               ◄─── scroll-padding-right ───►  │
│  ┌─────────────────────────────── Snapport ───────────────────────────────┐  │
│  │  (optimal viewing region = scrollport inset by scroll-padding-*)       │  │
│  │                                                                        │  │
│  │   ┌ - - - - - - - - - - - - Snap Area - - - - - - - - - - - - ┐        │  │
│  │   :  (axis-aligned bbox of transformed border-box             :        │  │
│  │   :   outset by scroll-margin-*)                              :        │  │
│  │   :   ┌───────────────────────────────────────────────────┐   :        │  │
│  │   :   │             Child Element Border Box              │   :        │  │
│  │   :   │          (scroll-snap-align: start|center|end)    │   :        │  │
│  │   :   └───────────────────────────────────────────────────┘   :        │  │
│  │   └ - - - - - - - - - - - - - - - - - - - - - - - - - - - - - ┘        │  │
│  └────────────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────────┘
```

- Snap areas are captured by the **nearest ancestor scroll container on the containing-block chain** (so `position: absolute` / `fixed` elements snap to their containing block's scroller, not necessarily an intermediate DOM scroller).
- **Single-axis scroll container snap propagation (Chrome/Edge 159, Dec 2026):** Per Chrome 159 release notes (https://chromestatus.com/release-notes/159, https://chromestatus.com/feature/5086608215900160, https://learn.microsoft.com/en-us/microsoft-edge/web-platform/release-notes/159), a single-axis scroll container (e.g., `overflow: auto clip`) handles snap alignment **only on the scrollable axis** and propagates the clipped axis upward to the nearest ancestor scroll container capable of scrolling on that axis!

### 13.3.2 `scroll-snap-type` (Including Chrome/Edge 156 `pair`)

Source: MDN `scroll-snap-type` (modified 2026-07-26): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-snap-type

```css
scroll-snap-type =
  none |
  [ x | y | block | inline | both | pair ] [ mandatory | proximity ]?
```

| Attribute | Value |
| :--- | :--- |
| **Initial value** | `none` *(default strictness when axis is given without strictness: `proximity`)* |
| **Applies to** | All elements *(takes effect on scroll containers)* |
| **Inherited** | `no` |
| **Animation type** | `discrete` |

- **`mandatory` vs. `proximity`:**
  - `mandatory`: Visual scroll container **must** come to rest on a valid snap point whenever scrolling finishes (or after layout/resize changes). Danger: if a slide is taller than the viewport, avoid trapping users (see oversized snap area rule below).
  - `proximity` *(default)*: Browser snaps **only if** the natural scroll resting position lands within a UA-defined threshold of a snap point (threshold is intentionally unstandardized and varies by engine and input device).
- **`both` vs. NEW `pair` keyword (Chrome/Edge 156, Oct 2026):**
  - `both` evaluates and snaps the X and Y axes **independently** — meaning the container can simultaneously align X to Element A and Y to Element B (e.g. a spreadsheet grid).
  - **`pair`** (`https://chromestatus.com/feature/5124378896498688`, `https://learn.microsoft.com/en-us/microsoft-edge/web-platform/release-notes/156`) forces 2D snapping to lock **both axes to the exact same element** (ideal for 2D staggered card boards, pinboards, and gallery canvases).

**BCD (`scroll-snap-type`):**
- Base (`x | y | block | inline | both`, `mandatory | proximity` — **Baseline Widely Available, Apr 2022**): Chrome 69, Edge 79, Firefox 68 *(full 99)*, Opera 56, Safari 11 / iOS 11, Samsung Internet 10.
- **`pair` keyword:** Chrome/Edge 156, Opera 140, Chrome Android 156, Opera Android 104, WebView Android 156; **Firefox: No**, **Safari / Safari iOS: No**, **Samsung Internet: No**.

### 13.3.3 `scroll-snap-align`, Oversized Snap Areas & Value-Order History

Source: MDN `scroll-snap-align` (modified 2026-09-14): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-snap-align | Can I Use: https://caniuse.com/mdn-css_properties_scroll-snap-align

```css
scroll-snap-align = [ none | start | end | center ]{1,2}
```

- **Initial value:** `none`. **Applies to:** all elements. **Inherited:** `no`. **Computed value:** as specified. **Animation type:** `discrete`.
- **Two-value axis order:** 1st value = **block axis**, 2nd value = **inline axis** (1 value applies to both).
  - *Historical pitfall:* An earlier 2017 Candidate Recommendation briefly used `inline block` order before the spec standardized on `block inline` (matching CSS Box Alignment). Always remember: `scroll-snap-align: start center` = block `start`, inline `center`.
- **Oversized snap areas (`w3c/csswg-drafts#6863`, https://github.com/w3c/csswg-drafts/issues/6863):** When a snap area is larger than the snapport on a given axis (e.g., a long article section inside a `y mandatory` scroller), the CSSWG resolved (Dec 2021; Gecko bug `1744758`, WPT PR `31930`):
  > *"RESOLVED: any position within the overlarge snap area is a valid snap position, as defined in the (clarified) spec."*
  This allows users to scroll freely inside the oversized element without being violently yanked back to its start edge on finger lift.
- **BCD (Baseline Widely Available, Jan 2020):** Chrome 69, Edge 79, Firefox 68, Opera 56, Safari 11 / iOS 11, Samsung Internet 10.1.

### 13.3.4 `scroll-snap-stop` (`normal | always`)

Source: MDN `scroll-snap-stop` (modified 2026-11-10): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-snap-stop

```css
scroll-snap-stop = normal | always
```

- **Initial value:** `normal`. **Applies to:** all elements. **Inherited:** `no`. **Animation type:** `discrete`.
- `normal`: Fast inertial flings or directional scrolls may **skip past** this element's snap point to a further projected snap point.
- `always`: Acts as a corridor barrier — the browser **must stop** at the first encountered `always` snap position along the scroll vector rather than passing over it during a fast fling (`w3c/csswg-drafts#1552`, `issues.chromium.org/issues/40567965`). Essential for short-form vertical video feeds (TikTok/Reels) and step-by-step onboarding carousels.
- **BCD (Baseline Widely Available, Jul 2022):** Chrome / Chrome Android / WebView Android **75**, Edge **79**, Firefox / Firefox Android **103**, Opera **62** (Android **54**), Safari / Safari iOS / WebView iOS **15**, Samsung Internet **11**.

### 13.3.5 `scroll-padding-*` & `scroll-margin-*`

| Property Shorthand | Formal Syntax | Initial | Applies To | Percentages | Physical & Logical Longhands | BCD (Baseline Widely Available) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`scroll-padding`** <br> *(MDN mod. 2026-09-16)* | `[ auto \| <length-percentage [0,∞]> ]{1,4}` | `auto` *(usually `0px`)* | Scroll containers *(even without `scroll-snap-type`!)* | Relative to scrollport | `-top`, `-right`, `-bottom`, `-left`; `-block`, `-block-start`, `-block-end`, `-inline`, `-inline-start`, `-inline-end` | **Apr 2021:** Chrome 69, Edge 79, FF 68, Opera 56 (Android 48), Safari **14.1** / iOS **14.5** (`auto` 11), Samsung 10 |
| **`scroll-margin`** <br> *(MDN mod. 2026-08-27)* | `<length>{1,4}` *(no percentages!)* | `0` | All elements | N/A | `-top`, `-right`, `-bottom`, `-left`; `-block`, `-block-start`, `-block-end`, `-inline`, `-inline-start`, `-inline-end` | **Jul 2021:** Chrome 69, Edge 79, FF **90**, Opera 56 (Android 48), Safari **14.1** / iOS **14.5**, Samsung 10 |

- URLs: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-padding | https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-margin
- Note: Both `scroll-padding` (on the container) and `scroll-margin` (on target children) are **animatable by computed value type** and apply to **all** scroll containers — affecting `#hash` fragment jumps, `element.scrollIntoView()`, focus scroll, and find-in-page even when `scroll-snap-type: none`.

### 13.3.6 Inertial Fling Landing-Point Projection

CSS Scroll Snap classifies user scroll operations by two properties:
1. **Intended end position** (e.g., an explicit `scrollTo({ left: 600 })`, a direct drag stopped cleanly, or an **inertial touch fling** whose release velocity is integrated through the platform's deceleration curve to compute a *natural projected resting offset*).
2. **Intended direction** (e.g., keyboard arrow scroll or the velocity vector of a directional flick).

During a touch fling:
1. User lifts finger (`touchend` / `pointerup`, if not already `pointercancel`ed when scrolling began).
2. Compositor projects the natural deceleration landing coordinate `(x_proj, y_proj)` using **UA-defined** physics (friction coefficient and curve differ intentionally between iOS `UIScrollView`, Android/Blink, and Gecko).
3. If any snap area between the lift offset and `(x_proj, y_proj)` has `scroll-snap-stop: always`, the candidate range is truncated at the **first** such barrier.
4. The compositor selects the nearest valid snap point (subject to `mandatory` vs. `proximity` corridor and `both` vs. `pair` pairing) and smoothly animates deceleration straight into that target offset rather than bouncing abruptly at the end.

### 13.3.7 Scroll Snap 2 Events (`scrollsnapchanging`, `scrollsnapchange`) & `scrollend`

```
Touch Scroll + Snap Event Timeline (horizontal carousel, Slide 1 ──► Slide 3)
═══════════════════════════════════════════════════════════════════════════════
pointerdown
  │  (finger moves past touch slop on scroll axis)
  ├──► pointercancel          (compositor takes over native scroll; no pointerup!)
  ├──► scroll                 (fires per frame while dragging)
  ├──► scrollsnapchanging     (slow drag: fires eagerly as pending target crosses
  │                            from Slide 1 → Slide 2 → Slide 3;
  │                            fast fling: fires ONCE for final projected target Slide 3!)
  │  (finger lifts; note: touchend fires even though pointercancel already fired)
  ├──► [inertial fling + snap settle animation]
  ├──► scroll                 (continues per frame until resting offset reached)
  ├──► scrollsnapchange       (fires JUST BEFORE scrollend, ONLY if target changed)
  └──► scrollend              (fires once ALL animations settle AND pointer is released;
                               does NOT fire if scroll offset did not change!)
```

- **`SnapEvent` interface** (used by `scrollsnapchanging` and `scrollsnapchange`): exposes read-only `snapTargetBlock: Element | null` and `snapTargetInline: Element | null`.
- **`scrollend`** dispatches a generic `Event`. Crucial guarantee: if the user drags to a new position and holds their finger motionless against the glass, **`scrollend` waits until the finger is released!** (If `scrollLeft`/`scrollTop` snapped back to the exact starting coordinate with zero net movement, `scrollend` does not fire; verify exact zero-delta snap-back behavior per engine if relying on it for drag cleanup.)

**Browser Compatibility (MDN BCD, verified 2026-10-26):**

| Event | Interface | Baseline Status | Chrome / Edge | Firefox | Opera (Android) | Safari / Safari iOS / WebView iOS | Samsung Internet | URL |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `Element` / `Document` **`scrollend`** | `Event` | **Baseline 2025 Newly Available** *(Dec 2025)* | 114 | 109 | 100 (76) | **26.2** | 23 | https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollend_event |
| `VisualViewport` **`scrollend`** | `Event` | Not Baseline | 126 | **150** *(incl. Android 150)* | 112 (83) | **No** | 28 | https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport/scrollend_event |
| **`scrollsnapchange`** | `SnapEvent` | Limited *(Chromium-only)* | 129 | **No** *(footnote)* | 115 (86) | **No** | 28 | https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollsnapchange_event |
| **`scrollsnapchanging`** | `SnapEvent` | Limited *(Chromium-only)* | 129 | **No** *(footnote)* | 115 (86) | **No** | 28 | https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollsnapchanging_event |

---

## 13.4 Selection, Callouts, Dragging, Tap Highlights & Inertness

Gesture handlers (long-press, drag-and-drop, double-tap, rapid multi-tap) directly collide with native text selection, iOS link/image preview sheets, HTML5 image drag ghosts, and tap-highlight flashes.

### 13.4.1 `user-select` & `-webkit-user-select` (CSS UI Level 4)

Source: MDN `user-select` (modified 2026-04-20): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/user-select

```css
user-select = auto | text | none | contain | all
```

- **Initial value:** `auto`.
- **Inheritance discrepancy:** CSS UI Level 4 specifies **`Inherited: no`** (with `auto`'s used-value algorithm dynamically computing `none` inside a `user-select: none` parent, `all` inside `all`, etc.), **however Blink and WebKit historically implement `user-select` as an inherited property** — observable via `getComputedStyle(child).userSelect`.
- **Values:**
  - `auto`: Editable elements behave as `contain`; inside `none` → `none`; inside `all` → `all`; otherwise `text`.
  - `text`: User can select text (explicitly re-enables selection inside a `none` ancestor!).
  - `none`: Prevents initiating text selection on the element. *Copy-across divergence:* Firefox excludes `user-select: none` spans when copying a selection spanning before and after them; WebKit historically still included their text in the clipboard payload.
  - `contain`: Confines selection started inside the element to the element's boundaries — **unsupported in all major browsers**.
  - `all`: Single click/tap atomically selects the entire subtree (supported in Safari 16+ via `-webkit-user-select: all`).
- **Safari prefix requirement (CRITICAL as of late 2026!):**
  - Unprefixed `user-select`: Chrome **54**, Edge **79**, Firefox **69** (Android **79**), Opera **41**, Samsung Internet **6**.
  - **Safari macOS:** Unprefixed is in **Preview in Safari 27.3**.
  - **Safari iOS / WebView iOS:** **STILL requires `-webkit-user-select` in stable!** (Supported prefixed since iOS 3.)
  - **Rule:** Always ship **both** declarations:
    ```css
    .gesture-handle {
      -webkit-user-select: none;
      user-select: none;
    }
    ```

### 13.4.2 `-webkit-touch-callout`

Source: MDN `-webkit-touch-callout` (modified 2026-09-10): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/-webkit-touch-callout

```css
-webkit-touch-callout = default | none
```

- **Status:** Non-standard WebKit extension. **Initial value:** `default`. **Applies to:** all elements. **Inherited:** `yes`. **Animation type:** `discrete`.
- **Effect:** On iOS, suppresses the native long-press link preview / image save / share callout sheet (crucial for custom long-press / press-and-hold gestures on `<a>` and `<img>` elements!).
- **BCD:** **ONLY Safari on iOS 2+ / WebView on iOS 2+**. Chrome, Edge, Firefox, Opera, Safari macOS, Chrome Android, Firefox Android, and Samsung Internet: **No**. (On Android Chrome/Firefox, suppress native long-press context menus via `element.addEventListener('contextmenu', e => e.preventDefault())` when appropriate.)

### 13.4.3 `-webkit-user-drag` vs. HTML `draggable` & `ondragstart`

| Mechanism | Type / Syntax | Support Summary | Key Caveats & Traps |
| :--- | :--- | :--- | :--- |
| **`-webkit-user-drag`** <br> *(Can I Use: https://caniuse.com/webkit-user-drag)* | Non-standard CSS: `auto \| element \| none` | **Safari macOS 3.1+:** Full. <br> **Chrome 16+, Edge 79+, Opera 15+, Opera Mobile 80:** **Partial** (`none` works; `element` has *no effect*!). <br> **Firefox / Firefox Android, Chrome Android, Samsung Internet:** **No** *(mobile WebKit/Blink parse it with no visible effect)*. | Never standardized; no unprefixed `user-drag` planned. Useful only as a desktop Safari/Chromium supplement for suppressing native drag ghosts. |
| **`draggable` attribute** <br> *(MDN mod. 2026-04-17: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/draggable)* | **Enumerated (NOT boolean!)** HTML global attribute: `"true" \| "false"` *(omitted = `auto`: only text selections, `<img>`, and `<a href>` draggable)* | **Baseline Widely Available (Jul 2015):** Chrome 4 (Android 18), Edge 12, Firefox 2 (Android 4), Opera 12 (Android 14), Safari 5 (iOS 4.2), Samsung 1, WebView Android 4.4. | 1. Writing bare `<div draggable>` is **invalid** — you *must* pass `"true"` or `"false"`. <br> 2. **HTML namespace ONLY — cannot be applied to SVG elements!** |
| **`dragstart` event** | `el.addEventListener('dragstart', e => e.preventDefault())` | Universal across all browsers | Necessary backstop for pointer-based custom drag handlers on images, links, and nested elements (remember: native HTML5 drag hijacks `pointermove` and fires **`pointercancel`**!). |

### 13.4.4 `-webkit-tap-highlight-color` & the `cursor: pointer` Quirk

Sources:
- MDN `-webkit-tap-highlight-color` (modified 2026-09-14): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/-webkit-tap-highlight-color
- Can I Use (backed by MDN BCD): https://caniuse.com/mdn-css_properties_-webkit-tap-highlight-color

```css
-webkit-tap-highlight-color = <color>
```

- **Status:** Non-standard. **Initial value:** `black` *(MDN formal definition table)*. **Applies to:** all elements. **Inherited:** `yes`. **Animation type:** `discrete`.
- **BCD (Can I Use / MDN BCD):**
  - **Supported:** Chrome **16+**, Chrome Android (supported), Edge **12+**, Opera **15+**, Opera Mobile **80**, **Safari on iOS 4+** *(NOT 3.2!)*, Safari macOS **Technology Preview only** *(3.1–27.3 stable: No)*, Samsung Internet **4+**, Android Browser **4.4+**, UC Browser **15.5**, KaiOS **2.5+**.
  - **Not supported:** Firefox / Firefox Android (**No**), IE (**No**).
  - *MDN Documentation Discrepancy Note:* MDN's `Webkit_extensions` overview page states this property is *"Only supported in Safari on iOS"*, which **contradicts** MDN's own BCD data showing Blink/Chrome/Edge/Samsung Internet support!
- **Interaction with `cursor: pointer`:** Adding `cursor: pointer` to a non-interactive element (such as a `<div>` card) causes both iOS Safari and Chrome Android to paint the default translucent blue/gray tap-highlight rectangle over the entire box when tapped — and on iOS Safari additionally marks the element as "clickable" for delegated `click` event bubbling up to `document`.
- **Accessibility rule:** Never blindly set `* { -webkit-tap-highlight-color: transparent; }` without providing deliberate `:active` / `:focus-visible` pressed feedback so touch users still see immediate acknowledgment of tap registration.

### 13.4.5 HTML `inert` Attribute & CSS `interactivity` Property

| Feature | Kind & Syntax | Inheritance | Effect | Escape Hatch / Precedence | Browser Compatibility |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **HTML `inert`** <br> *(MDN mod. 2026-04-17: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/inert)* | Boolean HTML global attribute (`<main inert>`) | Subtree (flat-tree descendants!) | Suppresses clicks, pointer/touch interaction, text selection, editing, focus/Tab order, **and removes subtree from the accessibility tree** (no screen-reader cursor!). | A modal `<dialog>` opened via `showModal()` escapes ancestor inertness. | **Baseline Widely Available (Apr 2023):** Chrome/Edge 102, FF 112, Opera 88 (Android 70), Safari 15.5 / iOS 15.5, Samsung 19. <br> *Sub-feature "ignored by find-in-page":* Chrome/Edge 124, FF 120, Opera 110 (82), Samsung 27, **Safari / iOS: No**. |
| **CSS `interactivity`** <br> *(CSS UI 4 `#propdef-interactivity`; MDN mod. 2026-11-10: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/interactivity)* | `auto \| inert` <br> *(Initial: `auto`; Animation: **`discrete`**)* | **`yes`** | Same inert semantics as HTML `inert`, controlled purely from CSS — **and animatable discretely** (e.g., driven by a `view()` scroll-driven timeline to auto-inert offscreen carousel slides!). | **Cannot** override HTML `inert` or modal `<dialog>` top-layer inertness (a child with `interactivity: auto` inside `<div inert>` stays inert!). | **Experimental (Chromium-only):** Chrome/Edge **135**, Chrome Android **135**, WebView Android **135**, Opera **120** (Android **89**), Samsung **29**; **Firefox: No**, **Safari / Safari iOS: No**. |

```css
/* Scroll-driven auto-inertness for offscreen carousel slides (Chrome/Edge 135+) */
@keyframes slide-active {
  0%, 100% { interactivity: inert; }
  40%, 60% { interactivity: auto; }
}
@supports (interactivity: inert) and (animation-timeline: view()) {
  .carousel > .slide {
    animation: slide-active linear both;
    animation-timeline: view(inline);
  }
}
```

### 13.4.6 Production "Clean Touch Surface" CSS Recipe

```css
.touch-gesture-surface {
  /* 1. Declarative compositor gesture routing (adjust to pan-y pinch-zoom for carousels) */
  touch-action: none;

  /* 2. Suppress text selection (keep -webkit- prefix for Safari iOS stable!) */
  -webkit-user-select: none;
  user-select: none;

  /* 3. Suppress iOS long-press link/image preview sheet */
  -webkit-touch-callout: none;

  /* 4. Suppress desktop Safari/Chromium native image/link drag ghost
        (pair with HTML draggable="false" + JS dragstart.preventDefault()) */
  -webkit-user-drag: none;

  /* 5. Remove harsh default mobile tap flash — REPLACE with explicit :active state! */
  -webkit-tap-highlight-color: transparent;
}

.touch-gesture-surface:active {
  opacity: 0.88; /* Explicit tactile press feedback */
}

/* Re-enable selectable text on inner copyable labels if needed */
.touch-gesture-surface .selectable-label {
  -webkit-user-select: text;
  user-select: text;
}
```

---
## 13.5 Overflow, Scrollbars, Anchoring & Compositing Hints

### 13.5.1 `overflow` & 2026 Single-Axis Scroll Containers (`overflow: auto clip`)

Sources:
- MDN `overflow` (modified 2026-11-16): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overflow
- MDN `overflow-clip-margin` (modified 2026-07-17): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overflow-clip-margin
- Chrome single-axis scroll containers: https://developer.chrome.com/blog/single-axis-scroll-containers-ready-for-testing
- Edge 156 release notes: https://learn.microsoft.com/en-us/microsoft-edge/web-platform/release-notes/156

**Shorthand & longhands:** `overflow` (`overflow-x`, `overflow-y`); logical counterparts `overflow-inline`, `overflow-block`.
```css
overflow = [ visible | hidden | clip | scroll | auto ]{1,2}
/* Legacy keyword `overlay` is a deprecated alias computed as `auto`. */
```
Initial: `visible` | Inherited: `no` | Animation type: `discrete`.

**5-Value Semantic Matrix:**

| Value | Clips Overflow Visually? | Creates BFC? | Is a CSS Scroll Container? | Direct User Touch Scroll? | Programmatic Scroll (`scrollLeft`/`scrollTo`/focus)? | Stops `touch-action` Walk? | Supports `overscroll-behavior`? | Traps `scroll(nearest)`? | Breaks Descendant `position: sticky`? |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `visible` | No | No | **No** | No | No | No | No | No | No |
| `clip` | **Yes** *(at `overflow-clip-margin` edge)* | **No** | **No** | No | **No** *(blocked!)* | **No** | **No** | **No** | **No!** *(safe with sticky!)* |
| `hidden` | Yes *(at padding-box)* | **Yes** | **Yes** | **No** | **Yes!** | **Yes** | **Yes** *(Chrome 144+, FF 150+)* | **Yes!** *(common trap!)* | **Yes!** |
| `scroll` | Yes | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** | Establishes sticky scrollport |
| `auto` | Yes | **Yes** | **Yes** | **Yes** *(when overflowing)* | **Yes** | **Yes** | **Yes** | **Yes** | Establishes sticky scrollport |

**Dual-Axis Pairing Rules (CSS Overflow 3 vs. 2026 CSS Overflow 4):**
- **Legacy CSS Overflow 3 rule:** If one axis is `hidden`, `scroll`, or `auto`, the other axis *cannot* stay `visible` or `clip` — `visible` computes to `auto` and `clip` computes to `hidden`. Thus historically `overflow-x: auto; overflow-y: clip` silently became `overflow-x: auto; overflow-y: hidden` (trapping vertical `position: sticky` and vertical `scroll-snap-align`!).
- **NEW 2026 CSS Overflow 4 — Single-Axis Scroll Containers (Chrome/Edge 156, Oct 2026):** Pairing `scroll`, `auto`, or `hidden` with **`clip`** (e.g., `overflow: auto clip`) **preserves `clip` on the second axis** without promoting it to `hidden`! Effects:
  1. Vertical `position: sticky` continues tracking the outer page scroller inside a horizontally scrolling `overflow: auto clip` strip.
  2. Programmatic `scrollTo()` / `scrollTop` stays locked at `0` on the `clip` axis.
  3. `overscroll-behavior` does **not** activate on the `clip` axis.
  4. Starting in **Chrome/Edge 159 (Dec 2026)**, `scroll-snap-align` on the `clip` axis propagates upward to the nearest ancestor scrollable on that axis (§13.3.1).
  5. **Feature test:** Do **NOT** use `@supports (overflow: scroll clip)` — older browsers parse the syntax and silently convert `clip` to `hidden`! Use:
     ```css
     @supports named-feature(single-axis-scroll-container) {
       .sticky-friendly-carousel {
         overflow: auto clip;
       }
     }
     ```
  *(Firefox and Safari support pending as of Dec 2026.)*

**`overflow-clip-margin` (`<visual-box> || <length>`, initial `0px`, default box `padding-box`):**
- Only takes effect when `overflow: clip` is active; expands the paint/clip boundary outward by a non-negative `<length>` from `content-box`, `padding-box`, or `border-box`. Useful for keeping drop shadows or focus rings visible on touch cards clipped by `overflow: clip`.

**BCD (`overflow` & `overflow-clip-margin`):**
- `overflow` base: Chrome 1, Firefox 1, Safari 1. Two-value syntax: Chrome 68, Edge 79, Firefox 61, Safari 13.1 / iOS 13.4.
- `overflow: clip`: Chrome/Edge **90**, Firefox **81**, Opera **76** (Android **64**), Safari **16** / iOS **16**, Samsung Internet **15**.
- `overflow` on replaced elements: Chrome **108**, Firefox **148**, **Safari: No**.
- `overflow-clip-margin`: Chrome/Edge **90** *(partial; `<visual-box>` keywords **104**)*, Firefox **102** *(`<visual-box>` keywords **148**)*, Opera **76** *(**90**)*, Samsung **15** *(**20**)*, **Safari / Safari iOS: No**.

### 13.5.2 `overflow-anchor` (CSS Scroll Anchoring Level 1)

Source: MDN `overflow-anchor` (modified 2026-07-26): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overflow-anchor

```css
overflow-anchor = auto | none
```
Initial: `auto` | Applies to: all elements | Inherited: `no` | Animation type: `discrete`.

- **Purpose:** Browser scroll anchoring automatically picks an in-view DOM anchor node and adjusts `scrollTop` whenever above-the-fold content changes height (images loading, prepended messages). While normally helpful against CLS, it causes **jarring scroll-offset jumps** during interactive touch drags, dynamic DOM prepending, accordion expansion driven by drag, or virtualized list recycling. Set `overflow-anchor: none` on the scroll container (or individual unstable nodes) to disable anchoring inside that subtree.
- **BCD — Baseline 2026 Newly Available (September 2026!):** Chrome **56**, Edge **79**, Firefox **66**, Opera **43**, **Safari 27 / Safari iOS 27 / WebView iOS 27**, Samsung Internet **6**.

### 13.5.3 `scroll-behavior` & the `pointermove` Drag-to-Scroll Trap

Source: MDN `scroll-behavior` (modified 2026-07-21): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-behavior

```css
scroll-behavior = auto | smooth
```
Initial: `auto` | Applies to: scrolling boxes | Inherited: `no` | Animation type: not animatable.

- **Scope:** Applies **ONLY** to navigation (`#fragment`) and CSSOM programmatic scrolls (`scrollTo`, `scrollBy`, `scrollIntoView`, setting `scrollLeft`/`scrollTop`) — **NEVER** to direct user touch dragging or inertial flings.
- **Root propagation:** Propagates to the viewport from **`<html>` ONLY** — **NOT** from `<body>` (same rule as `overscroll-behavior`).
- **Classic `pointermove` Trap:** If a scrollable container has `scroll-behavior: smooth` (e.g., for prev/next carousel buttons) and a custom mouse/touch drag-to-scroll handler writes `el.scrollLeft = startScroll - dx` on every `pointermove`, **every single frame spawns a brand-new animated smooth scroll** that lags behind the pointer, jitters, and snaps weirdly on release!
  ```ts
  // ❌ BROKEN when CSS has `scroll-behavior: smooth`
  scroller.scrollLeft = startLeft - dx;

  // ✅ FIX 1: Explicit `behavior: 'instant'` overrides CSS `scroll-behavior: smooth`
  scroller.scrollTo({ left: startLeft - dx, behavior: 'instant' });

  // ✅ FIX 2: Toggle inline override for the duration of the drag
  // on pointerdown: scroller.style.scrollBehavior = 'auto';
  // on pointerup/pointercancel: scroller.style.scrollBehavior = '';
  ```
- **BCD (Baseline Widely Available, Mar 2022):** Chrome **61**, Edge **79**, Firefox **36**, Opera **48** (Android **45**), Safari **15.4** / iOS **15.4**, Samsung Internet **8**.

### 13.5.4 `scrollbar-gutter`, `scrollbar-width` & Legacy `-webkit-overflow-scrolling`

| Property | Formal Syntax | Initial | Key Touch & Layout Notes | BCD |
| :--- | :--- | :--- | :--- | :--- |
| **`scrollbar-gutter`** <br> *(MDN mod. 2026-04-20: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-gutter)* | `auto \| stable && both-edges?` | `auto` | Reserves space **only for classic (layout-consuming) scrollbars** — has **zero visual effect on mobile overlay scrollbars**! Prevents horizontal layout shift when toggling modal scroll-locks on Windows/Linux desktop. | **Baseline 2024 (Dec 2024):** Chrome/Edge **94**, FF **97**, Opera **80** (Android **66**), Safari **18.2** / iOS **18.2**, Samsung **17**. |
| **`scrollbar-width`** <br> *(MDN mod. 2026-11-12: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-width)* | `auto \| thin \| none` | `auto` | Propagates from root `<html>` to viewport. **Gotcha:** Setting *any* value other than `auto` causes browsers to **ignore legacy `::-webkit-scrollbar` pseudo-elements!** (`none` hides scrollbars while preserving touch/wheel scrollability.) | **Baseline 2024 (Dec 2024):** Chrome/Edge **121**, FF **64**, Opera **107** (Android **81**), Safari **18.2** / iOS **18.2**, Samsung **25**, **WebView Android: No**! |
| **`-webkit-overflow-scrolling`** *(legacy, deprecated)* | `auto \| touch` | `auto` | Non-standard pre-iOS 13 WebKit opt-in for one-finger inertial momentum scrolling inside sub-scrollers. **Disabled on iPad and superseded across iOS in Safari 13 (Sept 2019)**, which enabled accelerated one-finger momentum scrolling on all `overflow: scroll\|auto` boxes and iframes by default *without* the stacking-context side effect that broke `position: fixed`! Still parses in `CSS.supports()` with no visible effect — remove from modern stylesheets. | Safari 13 Release Notes: https://developer.apple.com/documentation/safari-release-notes/safari-13-release-notes <br> WebKit Blog: https://webkit.org/blog/9674/new-webkit-features-in-safari-13/ |

### 13.5.5 `pointer-events`

Source: MDN `pointer-events` (modified 2026-08-14): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/pointer-events

```css
pointer-events =
  auto | bounding-box | visiblePainted | visibleFill | visibleStroke |
  visible | painted | fill | stroke | all | none
```
Initial: `auto` | Applies to: all elements *(only `auto` and `none` apply to HTML; remaining keywords are SVG-specific)* | Inherited: **`yes`** | Animation type: `discrete`.

- **Critical non-blocking traps (contrast with `inert` in §13.4.5!):**
  1. `pointer-events: none` does **NOT** prevent keyboard `Tab` focus or `Enter`/`Space` activation.
  2. Does **NOT** prevent `Ctrl`/`Cmd+A` text selection or screen-reader navigation.
  3. Does **NOT** stop event capture or bubbling phases — if a descendant sets `pointer-events: auto`, events dispatched on that descendant still bubble through the `pointer-events: none` parent (and `pointerenter` / `pointerleave` **still fire** on the parent when entering/leaving the opt-in child!).
  4. See §13.1.12 for the `pointer-events` × `touch-action` 2×2 matrix, and §13.1.8 for temporarily applying `iframe { pointer-events: none }` during drags over cross-origin embeds.
- **BCD (Baseline Widely Available, Jul 2015):**
  - HTML `auto` / `none`: Chrome **2**, Edge **12**, Firefox **3.6**, Opera **15**, Safari **4** / iOS **3.2**.
  - SVG `bounding-box`: Chrome **33**, Edge **79**, Safari **13** / iOS **13**, **Firefox: No**.

### 13.5.6 Compositing, Containment & Containing-Block Side Effects (`will-change`, `contain`, `content-visibility`)

During 60/120 Hz touch drags and flings, layout/paint isolation avoids dropped frames — **but creates subtle containing-block traps that break `position: fixed` modals, sheets, and floating drag previews!**

| Property | Formal Grammar | Initial | Key Touch Gesture Guidance | BCD |
| :--- | :--- | :--- | :--- | :--- |
| **`will-change`** <br> *(MDN mod. 2026-10-07: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/will-change)* | `auto \| <animateable-feature>#` <br> *(`scroll-position \| contents \| <custom-ident>`)* | `auto` | Promotes compositor layer ahead of gesture (`will-change: transform` or `scroll-position`). **Never apply globally or permanently to hundreds of items** (causes GPU tile-memory exhaustion and sluggish rasterization on mobile). Apply on gesture start (or hover/focus hint) and reset to `auto` after settle animation finishes. | **Baseline Widely Available (Jan 2020):** Chrome **36**, Edge **79**, FF **36**, Opera **23** (Android **24**), Safari **9.1** / iOS **9.3**, Samsung **3**, WebView Android **37**. |
| **`contain`** <br> *(MDN mod. 2026-09-07: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/contain)* | `none \| strict \| content \| [ [ size \| inline-size ] \|\| layout \|\| style \|\| paint ]` | `none` | `strict` = `size layout paint style`; `content` = `layout paint style`. Isolates subtree layout/paint recalculation during drag updates. Note `paint` clips overflowing descendants to the overflow clip edge (default `padding-box`). | **Baseline Widely Available (Mar 2022):** Base (`none`/`strict`/`content`/`size`/`layout`/`paint`): Chrome/Android/WebView **52**, Edge **79**, FF **69** (Android **79**), Opera **39** (Android **41**), Safari/iOS **15.4**, Samsung **6**. <br> `inline-size`: Chrome/Edge **105**, FF **101**, Opera **91** (72), Safari/iOS **16**, Samsung **20**. <br> `style`: Chrome **52** *(fn)*, Edge **79** *(fn)*, FF **103**, Opera **39** (41, *fn*), **Safari/iOS 27**, Samsung **6** *(fn)*. |
| **`content-visibility`** <br> *(MDN mod. 2026-11-10: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/content-visibility)* | `visible \| auto \| hidden` | `visible` | `auto` activates `layout`, `style`, and `paint` containment and skips rendering off-screen items while keeping DOM, a11y tree, and find-in-page intact. **MUST pair with `contain-intrinsic-size: auto <height>`** to prevent scrollbar thumb jumping and fling-projection errors when fast-flinging long feeds! Fires `contentvisibilityautostatechange`. | **Baseline 2024 (Sep 2024):** Base (`visible`/`hidden`): Chrome/Edge **85**, FF **125**, Opera **71** (60), Safari/iOS **18**, Samsung **14**. <br> `auto` *(full)*: **Safari 26 / iOS 26**. <br> Discrete animation: Chrome/Edge **117**, Safari **18**, **Firefox: No**. |

**Side-Effects Matrix — Which Properties Trap `position: fixed` Descendants?**

| CSS Declaration on Ancestor | Creates New Stacking Context? | Creates New BFC? | Becomes Containing Block for `position: fixed` Descendants? |
| :--- | :---: | :---: | :---: |
| `transform: <non-none>` (incl. `translate`, `scale`, `rotate`) | **Yes** | No | **Yes** *(breaks viewport-fixed children!)* |
| `will-change: transform` | **Yes** | No | **Yes** *(even while untransformed!)* |
| `will-change: opacity` | **Yes** | No | No |
| `contain: layout` / `paint` / `content` / `strict` | **Yes** | **Yes** | **Yes** *(also traps `position: absolute`!)* |
| `contain: size` / `inline-size` / `style` *(alone)* | No | No | No |
| `content-visibility: auto` | **Yes** | **Yes** | **Yes** *(implies `layout style paint` containment!)* |
| `clip-path: <non-none>` | **Yes** | No | No |
| `overflow: hidden` / `auto` / `scroll` | No | **Yes** | No *(clips `fixed` only if also containing block)* |

---

## 13.6 Viewport, Visual Viewport, Virtual Keyboard & Safe Areas

### 13.6.1 `<meta name="viewport">` (CSS Viewport Module Level 1)

Source: MDN `<meta name="viewport">` (modified 2026-09-23): https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport

| Key | Valid Values | Default | Notes & Browser Support Quirks |
| :--- | :--- | :--- | :--- |
| `width` | `1..10000` \| `device-width` | UA default (~980 px) | Sets layout viewport width (in CSS px). Always include `width=device-width, initial-scale=1` for responsive touch surfaces (also disables 300 ms tap delay on modern mobile browsers). |
| `height` | `1..10000` \| `device-height` | Auto | Supported in Safari iOS 3+ and Opera Android 10.1+; **NOT supported in Chrome Android, Firefox Android, or Samsung Internet**. |
| `initial-scale` | `0.0..10.0` | Auto | Initial zoom factor on first load. |
| `minimum-scale` | `0.0..10.0` | UA default | Lower pinch-zoom bound — **ignored by iOS 10+ Safari!** |
| `maximum-scale` | `0.0..10.0` | UA default | Upper pinch-zoom bound — **ignored by iOS 10+ Safari!** *(WCAG 1.4.4 Resize Text requires at least **2×** zoom; best practice allows **5×**.)* |
| `user-scalable` | `yes` \| `no` *(also `1`\|`0`)* | `yes` | **Accessibility override:** **iOS 10+ Safari ignores `user-scalable=no`** unconditionally; **Android Chrome** lets users override it via *Settings → Accessibility → Force enable zoom*. Never rely on `user-scalable=no` to block pinch on a custom map/canvas — use CSS `touch-action: none` on the specific widget instead! |
| `viewport-fit` | `auto` \| `contain` \| `cover` | `auto` | `cover` extends layout into rounded corners, notches, Dynamic Island, and Android gesture nav bars, enabling non-zero `env(safe-area-inset-*)` values. **BCD:** Safari iOS **11**, Firefox Android **79**, **Chrome Android 135 / WebView Android 135** *(edge-to-edge)*, Opera Android **89**, Samsung Internet **29**. |
| `interactive-widget` | `resizes-visual` \| `resizes-content` \| `overlays-content` | `resizes-visual` | Controls how the on-screen virtual keyboard (OSK) resizes the Layout vs. Visual viewport (see §13.6.2). |

### 13.6.2 `interactive-widget`: Cross-Browser OSK Resize Behavior

```
Mode 1: resizes-visual (DEFAULT)     Mode 2: resizes-content          Mode 3: overlays-content
┌──────────────────────────┐         ┌──────────────────────────┐     ┌──────────────────────────┐
│  Visual Viewport         │         │  Visual Viewport         │     │  Visual Viewport         │
│  (SHRINKS above OSK)     │         │  === Layout Viewport     │     │  === Layout Viewport     │
│                          │         │  (BOTH shrink above OSK; │     │  (NEITHER shrinks;       │
├──────────────────────────┤ ◄ OSK   │   vh / dvh / fixed:bot   │     │   page height unchanged) │
│░░░░ Virtual Keyboard ░░░░│         │   move UP above OSK!)    │     │  ┌────────────────────┐  │
│  (Layout Viewport & ICB  │         ├──────────────────────────┤     │  │░░ Virtual Keyboard ░░│ │
│   stay FULL height behind│         │░░░░ Virtual Keyboard ░░░░│     │  │ (painted over page)  │ │
│   the keyboard!)         │         └──────────────────────────┘     └──┴────────────────────┴──┘
└──────────────────────────┘
```

- **Default values across browsers:**
  - **Chrome Android 108+:** `resizes-visual` *(breaking change from Chrome ≤107, which defaulted to `resizes-content` — https://developer.chrome.com/blog/viewport-resize-behavior)*.
  - **Firefox Android 133+:** `resizes-visual` *(changed default in late 2024; see `issues.chromium.org/issues/40287394`)*.
  - **Safari iOS:** Always `resizes-visual`.
  - **Android WebView caveat:** Historically, Android WebView could still resize the layout viewport unless the host Android `Activity` configures edge-to-edge window insets (`issues.chromium.org/issues/40287394`).
- **`interactive-widget` BCD (MDN mod. 2026-09-23):**
  - Chrome Android **108**, WebView Android **108**, Firefox Android **133**, Opera Android **73**, Samsung Internet **21**.
  - **Safari / Safari iOS / WebView iOS:** **Preview support in Safari 27.3** *(not yet stable as of Nov 2026; see https://www.bram.us/2026/09/11/webkit-supports-interactive-widget-and-hopefully-safari-will-too/)*.

### 13.6.3 Large, Small & Dynamic Viewport Units (`sv*`, `lv*`, `dv*`, `vi`, `vb`)

Sources:
- Can I Use (`viewport-unit-variants`): https://caniuse.com/viewport-unit-variants
- MDN `<length>`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/length

| Unit Family | Toolbar State Represented | Stability During Scroll | Guidance for Touch-Gesture UIs |
| :--- | :--- | :--- | :--- |
| **`sv*`** (`svh`, `svw`, `svi`, `svb`, `svmin`, `svmax`) | **Small viewport** — all dynamic browser address bars & toolbars **expanded** | **Static / Stable** | **Safest choice** for full-screen gesture canvases, bottom sheets, and onboarding slides that must never get clipped on initial load or trigger relayout mid-scroll. |
| **`lv*`** (`lvh`, `lvw`, `lvi`, `lvb`, `lvmin`, `lvmax`) | **Large viewport** — all dynamic toolbars **retracted** | **Static / Stable** | Matches legacy `vh` behavior on modern mobile browsers; use for hero background imagery or elements meant to fill the screen once scrolled. |
| **`dv*`** (`dvh`, `dvw`, `dvi`, `dvb`, `dvmin`, `dvmax`) | **Dynamic viewport** — tracks toolbar expand/retract **live** | **Dynamic (changes!)** | Use sparingly! Setting `height: 100dvh` on complex subtrees causes **relayout thrash & touch scroll stutter** as the URL bar retracts. Note: under default `interactive-widget=resizes-visual`, **`dvh` does NOT shrink when the virtual keyboard opens!** |
| **`vi` / `vb`** | **Logical** viewport inline / block axes (plus `svi`/`lvi`/`dvi`, `svb`/`lvb`/`dvb`) | Mirrors base/variant | Adapts automatically to `writing-mode: vertical-rl`. |

- **BCD — Baseline Widely Available (December 2022):** Chrome **108**, Edge **108**, Firefox **101**, Opera **94**, Safari **15.4** / Safari iOS **15.4**, Samsung Internet **21**.

### 13.6.4 `env()` Safe Areas, Max Insets & Foldable Viewport Segments

Sources:
- MDN `env()` (modified 2026-11-10): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/env
- Chrome 135 release notes (Apr 2025): https://developer.chrome.com/release-notes/135
- Polypane safe-area guide (May 2026): https://polypane.app/blog/using-safe-area-inset-to-build-mobile-safe-layouts/

```css
env() = env( <custom-ident> <integer [0,∞]>*, <declaration-value>? )
```
> **Note:** `env()` variable names are **case-sensitive**, and desktop browsers always report `0px` for `safe-area-inset-*` (including Chrome DevTools responsive mode by default — always test on real hardware!).

| Environment Variable(s) | Dynamic vs. Static | Purpose | Browser Compatibility |
| :--- | :--- | :--- | :--- |
| `safe-area-inset-top`<br>`safe-area-inset-right`<br>`safe-area-inset-bottom`<br>`safe-area-inset-left` | **Dynamic** *(can shrink to `0px` as browser chrome collapses!)* | Keeps interactive touch targets & bottom bars clear of notches, Dynamic Island, rounded corners, and home indicator / Android gesture bars. Requires `viewport-fit=cover` in `<meta name="viewport">`. | **Baseline Widely Available (Jan 2020):** Chrome / Chrome Android **69**, Edge **79**, Firefox **65**, Opera **56** (Android **48**), Safari **11.1** / iOS **11.3** *(iOS 11.0–11.2 used deprecated `constant()`)*, Samsung **10**. |
| `safe-area-max-inset-top`<br>`safe-area-max-inset-right`<br>`safe-area-max-inset-bottom`<br>`safe-area-max-inset-left` | **Static constant** *(never changes during scroll!)* | Reports the maximum possible inset when dynamic browser UI is retracted — lets fixed footers **slide via `transform`** instead of triggering layout resize on every scroll frame! | **Chromium 135+** *(Opera **122**)*; **Firefox: No**, **Safari / Safari iOS: No**. |
| `viewport-segment-width <x> <y>`<br>`viewport-segment-height <x> <y>`<br>`viewport-segment-{top,right,bottom,left} <x> <y>` | Dynamic per posture | 0-indexed logical screen segments for foldable / dual-screen devices so touch split-panes avoid the hinge fold. | Chrome/Edge **138**, Opera **122** (Android **91**), Samsung **30**; **Firefox: No**, Safari iOS **27.1** *(behind flag)*. |
| `keyboard-inset-{top,right,bottom,left,width,height}` | Dynamic *(with `overlaysContent = true`)* | VirtualKeyboard API inset geometry (see §13.6.6). | **Chromium 94+** *(see §13.6.6)*; **Firefox: No**, **Safari: No**. |
| `preferred-text-scale` | User setting | Multiplier reflecting OS preferred font scaling. | Chrome/Edge **138**, Samsung **30**; **Firefox: No**, **Safari: No**. |

```css
/* Gesture-friendly sticky bottom toolbar with fallback + max-inset transform pattern */
.bottom-bar {
  padding-bottom: max(12px, env(safe-area-inset-bottom, 0px));
  padding-inline: max(16px, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px));
}
```

### 13.6.5 `window.visualViewport` & Pinch-Zoom Coordinate Conversion

Source: MDN `VisualViewport` (modified 2026-08-12): https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport

**Read-only Properties (all `double`, in CSS pixels unless noted):**

| Property | Coordinate Origin / Meaning | Behavior Under 2× Pinch-Zoom |
| :--- | :--- | :--- |
| `offsetLeft`, `offsetTop` | Left/top edge of visual viewport **minus** left/top edge of layout viewport | Non-zero when user pans within layout viewport while zoomed in |
| `pageLeft`, `pageTop` | Left/top edge of visual viewport relative to ICB / **document origin** (`≈ window.scrollX + offsetLeft`) | Reflects true top-left document coordinate currently on screen |
| `width`, `height` | Visible width/height inside visual viewport (excluding classic scrollbars) | **Halves** (`layoutWidth / scale`) as `scale` doubles! Also shrinks above OSK under `resizes-visual`! |
| `scale` | Pinch-zoom scale factor relative to initial zoom (`1.0` when unzoomed) | `2.0` |

- **Events:** `resize`, `scroll`, **`scrollend`**.
- **Important `<iframe>` caveat:** Inside a nested `<iframe>`, `window.visualViewport` reflects **only the iframe's own layout viewport** (`clientWidth` × `clientHeight`, `scale: 1`), **NOT** the top-level document's pinch-zoomed visual viewport!
- **BCD — Baseline Widely Available (August 2021):**
  - `VisualViewport` object: Chrome **61** *(`resize`/`scroll` **62**)*, Edge **79**, Firefox **91** *(Firefox Android **68**)*, Opera **48** *(`resize`/`scroll` **49**)*, Safari **13** / Safari iOS **13**, Samsung Internet **8**.
  - `scrollend` event: Chrome/Edge **126**, **Firefox 150 / Firefox Android 150**, Opera **112** (Android **83**), Samsung **28**, **Safari / Safari iOS: No**.

#### Complete Pinch-Zoom Coordinate-Conversion Math & TypeScript Helpers

In top-level windows, `PointerEvent.clientX` / `clientY` (and `Touch.clientX` / `clientY`, and `Element.getBoundingClientRect()`) are expressed in **layout viewport CSS pixels**, whereas `e.pageX` / `e.pageY` are in **document (page) CSS pixels** (`e.clientX + window.scrollX`):

$$\text{visual}_{x} = \text{clientX} - \text{vv.offsetLeft}, \qquad \text{screenCss}_{x} = (\text{clientX} - \text{vv.offsetLeft}) \cdot \text{vv.scale}$$

$$\text{page}_{x} = \text{visual}_{x} + \text{vv.pageLeft} \approx \text{clientX} + \text{window.scrollX}$$

```ts
export interface Point2D {
  x: number;
  y: number;
}

/** Layout viewport CSS px → Visual viewport CSS px (shrinks by 1/scale when zoomed). */
export function clientToVisualViewport(clientX: number, clientY: number): Point2D {
  const vv = window.visualViewport;
  if (!vv) return { x: clientX, y: clientY };
  return {
    x: clientX - vv.offsetLeft,
    y: clientY - vv.offsetTop,
  };
}

/** Layout viewport CSS px → Unscaled physical-equivalent visual screen CSS px (0..innerWidth). */
export function clientToVisualScreenCss(clientX: number, clientY: number): Point2D {
  const vv = window.visualViewport;
  if (!vv) return { x: clientX, y: clientY };
  return {
    x: (clientX - vv.offsetLeft) * vv.scale,
    y: (clientY - vv.offsetTop) * vv.scale,
  };
}

/** Visual viewport CSS px → Document (page) CSS px. */
export function visualViewportToPage(vx: number, vy: number): Point2D {
  const vv = window.visualViewport;
  if (!vv) return { x: vx + window.scrollX, y: vy + window.scrollY };
  return {
    x: vx + vv.pageLeft,
    y: vy + vv.pageTop,
  };
}

/**
 * Layout viewport CSS px → Element-local CSS px (for untransformed axis-aligned boxes).
 * For CSS-transformed elements (rotate/scale/skew), invert the element's cumulative
 * DOMMatrix or divide by rendered scale rather than assuming `rect.width === offsetWidth`.
 */
export function clientToElementLocal(
  el: HTMLElement,
  clientX: number,
  clientY: number,
): Point2D {
  const rect = el.getBoundingClientRect();
  return {
    x: clientX - rect.left,
    y: clientY - rect.top,
  };
}

/**
 * Inverse-transform helper for an element rotated/scaled in 2D via CSS `transform`.
 * Maps a layout-viewport pointer point back into the element's pre-transform local box.
 */
export function clientToTransformedElementLocal(
  el: HTMLElement,
  clientX: number,
  clientY: number,
): Point2D {
  const style = getComputedStyle(el);
  const matrix = new DOMMatrix(style.transform === 'none' ? undefined : style.transform);
  const rect = el.getBoundingClientRect();
  // Shift relative to transformed box center, invert linear part, re-center in layout size
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const inv = matrix.inverse();
  // Zero out translation so we invert only rotation/scale/skew about box center
  inv.e = 0;
  inv.f = 0;
  const localDelta = new DOMPoint(clientX - cx, clientY - cy).matrixTransform(inv);
  return {
    x: localDelta.x + el.offsetWidth / 2,
    y: localDelta.y + el.offsetHeight / 2,
  };
}

/**
 * Pin an overlay to the visual viewport (simulating `position: device-fixed`, per MDN).
 * Target element must have `position: fixed; top: 0; left: 0; transform-origin: 0 0;`.
 */
export function syncDeviceFixedOverlay(overlay: HTMLElement): void {
  const vv = window.visualViewport;
  if (!vv) return;
  overlay.style.transform =
    `translate(${vv.offsetLeft}px, ${vv.offsetTop}px) scale(${1 / vv.scale})`;
}
```

### 13.6.6 `navigator.virtualKeyboard` & `env(keyboard-inset-*)`

Source: MDN VirtualKeyboard API (modified 2025-11-06): https://developer.mozilla.org/en-US/docs/Web/API/VirtualKeyboard_API

Requires a **secure context (HTTPS)** and consists of three coordinated surfaces:
1. **JavaScript API (`navigator.virtualKeyboard`):**
   - `overlaysContent: boolean` — set to `true` to tell the browser *not* to resize viewports automatically when the OSK appears (analogous to `interactive-widget=overlays-content`, controllable dynamically in JS!).
   - `boundingRect: DOMRect` — read-only intersection rectangle of the OSK over the viewport (zero rect unless `overlaysContent === true`).
   - `show()` / `hide()` — programmatically open/dismiss the OSK for a focused editable element.
   - `geometrychange` event — fires whenever the OSK slides in, resizes, or dismisses.
2. **CSS Environment Variables:** `env(keyboard-inset-top, 0px)`, `keyboard-inset-right`, `keyboard-inset-bottom`, `keyboard-inset-left`, `keyboard-inset-width`, `keyboard-inset-height`.
3. **HTML Attribute:** `virtualkeyboardpolicy="auto" | "manual"` (for `contenteditable` editors so tapping to place a cursor or drag a block doesn't pop up the keyboard until you call `navigator.virtualKeyboard.show()`!).

- **BCD (Experimental — Chromium-only!):** Chrome/Edge **94**, Opera **80** (Android **66**), Samsung Internet **17**, WebView Android **94**; **Firefox / Firefox Android: No**, **Safari / Safari iOS: No** (identical across the JS interface and all 6 `keyboard-inset-*` CSS `env()` variables).

---

## 13.7 Interaction Media Queries, Motion Preferences & Scroll-Driven Animations

### 13.7.1 `pointer`, `hover`, `any-pointer`, `any-hover` (Media Queries Level 4)

Sources:
- MDN `@media/pointer`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/pointer
- Patrick H. Lauke empirical test suite: https://patrickhlauke.github.io/touch/pointer-hover-any-pointer-any-hover/results/
- WebKit Bug `209292` (iPadOS mouse/trackpad support, fixed in `r268086`, Oct 2020): https://bugs.webkit.org/show_bug.cgi?id=209292

| Media Feature | Evaluates | Valid Values | Multi-Match Possible? |
| :--- | :--- | :--- | :---: |
| `pointer` | Accuracy of the **primary** pointing device | `none \| coarse \| fine` | No (mutually exclusive) |
| `hover` | Hover capability of the **primary** pointing device | `none \| hover` | No (mutually exclusive) |
| `any-pointer` | Accuracy across **all** connected pointing devices | `none \| coarse \| fine` | **Yes!** (`coarse` AND `fine` can both match on hybrids!) |
| `any-hover` | Hover capability across **all** connected pointing devices | `none \| hover` | No *(see trap below!)* |

- **BCD — Baseline Widely Available (December 2018):** Chrome **41** *(Chrome Android **50**, WebView Android **41**)*, Edge **12**, Firefox **64**, Opera **28**, Safari **9** / Safari iOS **9**, Samsung Internet **5**.
- **CRITICAL Spec Trap — `any-pointer: none` and `any-hover: none`:**
  - `any-pointer: none` matches **ONLY when ZERO pointing devices exist** (e.g., keyboard-only / D-pad TV).
  - `any-hover: none` matches **ONLY when ZERO pointing devices can hover** — it is strictly equivalent to `not (any-hover: hover)`! **It CANNOT detect whether "at least one input lacks hover"** (e.g., on a touchscreen laptop, `any-hover: hover` is `true` and `any-hover: none` is `false`, even while the user is poking the glass with a finger!).
- **Dynamic Runtime Re-evaluation:** All four features can flip mid-session (e.g., detaching a Surface Type Cover into tablet mode, or pairing a Bluetooth mouse to an iPad or Android device). Listen via:
  ```ts
  const mq = window.matchMedia('(any-hover: hover)');
  mq.addEventListener('change', (e) => { /* adapt progressive enhancement */ });
  ```

### 13.7.2 Real-World Device Reporting Matrix & Pitfalls

Measured rows directly from Patrick H. Lauke's published test results (https://patrickhlauke.github.io/touch/pointer-hover-any-pointer-any-hover/results/) + WebKit Bug `209292` (`r268086`):

| Device / OS / Inputs / Browser | `pointer` | `hover` | `any-pointer: coarse` | `any-pointer: fine` | `any-hover: hover` | Known Engine Bugs / Notes |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Desktop** (Win 10 / macOS, mouse only — Chrome/Edge/FF/Safari) | `fine` | `hover` | `false` | `true` | `true` | Baseline desktop reporting |
| **iPhone / iPad** (touch only — Safari iOS 13.4+) | `coarse` | `none` | `true` | `false` | `false` | Baseline touch reporting |
| **iPad + external mouse/trackpad** (iPadOS 13.4 Safari) | `coarse` | `none` | `true` | **`false`** *(bug!)* | **`false`** *(bug!)* | WebKit Bug `209292` (`rdar://60663124`) |
| **iPad + Magic Keyboard / mouse** (post-WebKit `r268086`, Oct 2020) | `coarse` | `none` | `true` | **`true`** | **`true`** | Patched via `WKMouseDeviceObserver` (`BKSMousePointerService`); primary `pointer` stays `coarse`! *(Exact shipping iPadOS minor release **`[Unverified]`**.)* |
| **iPad + Apple Pencil** (iPadOS 13.5 Safari) | `coarse` | `none` | `true` | **`false`** *(bug!)* | `false` | WebKit Bug `212580` — Pencil not exposed as `any-pointer: fine` *(M2+ Apple Pencil Hover status **`[Unverified]`**)*. |
| **Windows 10 Surface + Type Cover** (Chrome 81 / Edge 81 / FF 75) | `fine` | `hover` | `true` | `true` | `true` | **Both** `any-pointer: coarse` and `fine` match simultaneously! |
| **Windows 10 Surface (tablet mode)** (Chrome 81 / Edge 81 / FF 75) | `coarse` | `none` | `true` | **`false`** *(bug!)* | **`false`** *(bug!)* | Ignores hover-capable Surface stylus! |
| **Windows 10 Surface (tablet mode) + mouse** (Chrome 81 / Edge 81) | `coarse` | `none` | `true` | **`false`** *(bug!)* | **`false`** *(bug!)* | Chrome Bug `1088262` — ignored both stylus and mouse in tablet mode! |
| **Windows 10 Surface (tablet mode) + mouse** (Firefox 75) | `coarse` | `none` | `true` | **`true`** | **`true`** | Properly exposes secondary mouse while keeping `pointer: coarse` (still ignores stylus). |
| **Android 10 phone (touch only)** (Chrome 81 / FF 68) | `coarse` | `none` | `true` | `false` | `false` | Baseline Android reporting |
| **Android 10 + external mouse** (Chrome 81) | `coarse` | **`hover`** *(bug!)* | `true` | `true` | `true` | Chrome Bug `1028118` — mismatched `pointer: coarse` with `hover: hover`! |
| **Android 10 + external mouse** (Firefox 68) | `coarse` | `none` | `true` | `true` | `true` | Most spec-faithful: primary stays `coarse`/`none`, `any-*` reflects mouse. |
| **Samsung Galaxy Note 4 (touch + S Pen)** (Chrome 81 / Samsung 11) | `coarse` | `none` | `true` | `true` | **`false`** *(bug!)* | Exposes S Pen as `any-pointer: fine`, but omits `any-hover: hover` despite S Pen supporting hover (Chrome Bug `1028118`). Firefox 68 omitted `any-pointer: fine` too. |
| **Android 10 — Puffin browser** (touch only) | **`fine`** *(bug!)* | **`hover`** *(bug!)* | **`false`** | **`true`** | **`true`** | Cloud-rendered browser completely misreports touch as mouse-only. |
| **Samsung DeX / Foldable phones** *(modern 2025–2026)* | **`[Unverified]`** | **`[Unverified]`** | **`[Unverified]`** | **`[Unverified]`** | **`[Unverified]`** | Not directly verified in public empirical matrices; expect DeX external desktop mode to behave like Windows hybrid or Android+mouse (`pointer` switching depending on window display). |

> **Why Media Queries Can NEVER Replace `PointerEvent.pointerType`:** As WebKit engineer Maciej Stachowiak summarized in WebKit Bug `209292` Comment 7 (https://bugs.webkit.org/show_bug.cgi?id=209292):
> *"None of these media queries can tell you if input was actually performed with a mouse, rather than with touch. On an iPad, the best they can do is tell you that a mouse or trackpad was attached, and thus potentially could have been the source of input... look at the `pointerType` property."*
>
> **Golden Rules:**
> 1. Use `@media (any-pointer: coarse)` to ensure touch-friendly hit targets (≥ 44×44 CSS px) exist on *any* touch-capable device (including hybrid laptops).
> 2. **Never** hide core functionality (drag handles, tooltips, delete buttons, context menus) behind `@media (hover: hover)` or `navigator.maxTouchPoints === 0`.
> 3. Branch runtime gesture logic **per event** on `event.pointerType` (`"mouse" | "pen" | "touch"`), not once at page load via `matchMedia`.

### 13.7.3 `@media (prefers-reduced-motion: reduce)`

Source: MDN `@media/prefers-reduced-motion` (modified 2026-06-10; Media Queries Level 5): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion

- **Values:** `no-preference` *(falsy)* | `reduce` *(truthy — `@media (prefers-reduced-motion)` is equivalent to `@media (prefers-reduced-motion: reduce)`)*.
- **OS mappings:** iOS (*Settings → Accessibility → Motion*), Android 9+ (*Settings → Accessibility → Remove animations*), macOS ≤15 (*Accessibility → Display → Reduce motion*) / macOS 25+ (*Accessibility → Motion → Reduce motion*), Windows 11 (*Accessibility → Visual Effects → Animation Effects*).
- **Touch-Gesture Design Rule:** **Keep direct 1:1 finger tracking intact** (moving a card directly under the user's finger is *direct manipulation*, not non-essential motion, and removing it feels broken). Instead, under `prefers-reduced-motion: reduce`:
  - Replace `scroll-behavior: smooth` with `auto` (instant jumps).
  - Suppress parallax / large-scale zooming / spinning scroll-driven animations (substitute gentle `opacity` cross-fades).
  - Shorten or eliminate spring overshoot bounces on snap/settle animations.
- **BCD — Baseline Widely Available (January 2020):** Chrome / Chrome Android / WebView Android **74**, Edge **79**, Firefox **63** *(Firefox Android **64**)*, Opera **62** *(Android **53**)*, Safari **10.1** / Safari iOS **10.3**, Samsung Internet **11**.

### 13.7.4 CSS Scroll-Driven Animations (`scroll()`, `view()`, `animation-timeline`)

Sources:
- MDN `scroll()` (modified 2026-04-22): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/animation-timeline/scroll
- MDN `view()` (modified 2026-04-27): https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/animation-timeline/view

**Formal Syntaxes:**
```css
/* Scroll progress timeline: tracks 0% → 100% scroll offset of a scroller */
<scroll()> = scroll( [ <scroller> || <axis> ]? )
  <scroller> = root | nearest | self       /* default: nearest */
  <axis>     = block | inline | x | y      /* default: block   */

/* View progress timeline: tracks an element entering/exiting its nearest scroller */
<view()> = view( [ <axis> || <'view-timeline-inset'> ]? )
  <view-timeline-inset> = [ [ auto | <length-percentage> ]{1,2} ]#
```

- **Why this transforms touch gesture UX:** Prior to scroll-driven animations, scroll-linked headers, pull-to-reveal headers, and carousel card scale/opacity transitions required main-thread `scroll` listeners + `requestAnimationFrame`, causing 1–2 frames of **compositor lag / rubber-band desync** during fast touch drags and iOS/Android inertial flings. With `animation-timeline: scroll()` / `view()`, animating compositor-only properties (`transform`, `opacity`, `clip-path`, `filter`) executes **completely off-main-thread on the GPU compositor**, locked 1:1 to 60/120 Hz touch scroll and overscroll physics!
- **Pitfalls:**
  1. **`overflow: hidden` trap:** `scroll(nearest)` and `view()` bind to the nearest ancestor *scroll container*. An intermediate wrapper with `overflow: hidden` (added purely to round corners or hide box overflow) hijacks the timeline with zero scroll range, freezing the animation at 0%! **Fix:** Replace `overflow: hidden` with **`overflow: clip`** (§13.5.1).
  2. **Respect `prefers-reduced-motion`:** Wrap non-essential motion timelines inside `@media (prefers-reduced-motion: no-preference) { ... }`.
  3. **Inactive timeline:** If the chosen axis has no scrollable overflow, the timeline stays inactive (zero progress).
- **BCD (`scroll()` AND `view()`) — Baseline 2026 Newly Available (October 2026!):** Chrome / Edge **115**, Opera **101** *(Android **77**)*, **Safari 26 / Safari iOS 26 / WebView iOS 26**, **Firefox 159 / Firefox Android 159**, Samsung Internet **23**.

```css
/* Compositor-locked carousel card scale, accessible under reduced motion */
@media (prefers-reduced-motion: no-preference) {
  .carousel-slide {
    animation: card-focus linear both;
    animation-timeline: view(inline);
  }
  @keyframes card-focus {
    0%, 100% { transform: scale(0.92); opacity: 0.6; }
    50%      { transform: scale(1);    opacity: 1;   }
  }
}
```

---

## 13.8 Master Cross-Browser Quick Reference Table

*Snapshot verified December 2026 (`—` = unverified / N/A; `TP` = Technology Preview).*

| Feature / Property | Standard / Status | Baseline | Chrome / Edge | Firefox | Safari / Safari iOS |
| :--- | :--- | :--- | :---: | :---: | :---: |
| `touch-action: auto \| manipulation` | PE L3 Rec / L4 ED | Widely Avail. | 36 / 12 | 52 | 13 / **9.3** |
| `touch-action: none \| pan-x \| pan-y` | PE L3 Rec / L4 ED | Widely Avail. | 36 / 12 | 52 | 13 / **13** |
| `touch-action: pinch-zoom` | PE L3 Rec / L4 ED | Widely Avail. | 56 / 12 | 85 | 13 / 13 |
| `touch-action: pan-{left,right,up,down}` | PE L4 ED *(dropped L3)* | No | 55 / 79 | **No** | **No** |
| `overscroll-behavior` *(overflowing)* | CSS Overscroll 1 | Widely Avail. | 63 / 79 | 59 | 16 / 16 |
| `overscroll-behavior` *(non-scrollable)* | CSS Overscroll 1 | No | **144 / 144** | **150** | **No** *(bug `243452`)* |
| `overscroll-behavior: chain` | CSS Overscroll ED | No | **150 / 150** | **157** | **No** |
| `scroll-snap-type` *(base)* | CSS Scroll Snap 1 | Widely Avail. (Apr 2022) | 69 / 79 | 68 *(full 99)* | 11 / 11 |
| `scroll-snap-type: pair` | CSS Scroll Snap | No | **156 / 156** | **No** | **No** |
| `scroll-snap-align` | CSS Scroll Snap 1 | Widely Avail. (Jan 2020) | 69 / 79 | 68 | 11 / 11 |
| `scroll-snap-stop: always` | CSS Scroll Snap 1 | Widely Avail. (Jul 2022) | 75 / 79 | 103 | 15 / 15 |
| `scroll-padding` | CSS Scroll Snap 1 | Widely Avail. (Apr 2021) | 69 / 79 | 68 | 14.1 / 14.5 |
| `scroll-margin` | CSS Scroll Snap 1 | Widely Avail. (Jul 2021) | 69 / 79 | 90 | 14.1 / 14.5 |
| `Element.scrollend` event | CSSOM View | **Baseline 2025** (Dec 2025) | 114 / 114 | 109 | **26.2 / 26.2** |
| `VisualViewport.scrollend` event | CSSOM View | No | 126 / 126 | **150** | **No** |
| `scrollsnapchange` / `scrollsnapchanging` | CSS Scroll Snap 2 | No | 129 / 129 | **No** | **No** |
| `user-select` *(unprefixed)* | CSS UI 4 | No *(prefix iOS!)* | 54 / 79 | 69 *(And 79)* | **27.3 Preview** / **No** *(use `-webkit-`)* |
| `-webkit-touch-callout` | Non-standard | No | No | No | No / **iOS 2+** |
| `-webkit-user-drag` | Non-standard | No | 16 / 79 *(partial)* | **No** | 3.1 / **No** *(ignored mobile)* |
| HTML `draggable="true"\|"false"` | HTML Living Std | Widely Avail. (Jul 2015) | 4 / 12 | 2 | 5 / 4.2 |
| `-webkit-tap-highlight-color` | Non-standard | No | 16 / 12 | **No** | TP / **iOS 4+** |
| HTML `inert` attribute | HTML Living Std | Widely Avail. (Apr 2023) | 102 / 102 | 112 | 15.5 / 15.5 |
| CSS `interactivity: auto \| inert` | CSS UI 4 | No | **135 / 135** | **No** | **No** |
| `overflow: clip` | CSS Overflow 3 | Widely Avail. | 90 / 90 | 81 | 16 / 16 |
| Single-axis `overflow: auto clip` | CSS Overflow 4 | No | **156 / 156** | **No** | **No** |
| `overflow-clip-margin` | CSS Overflow 3 | No | 90 *(104 box)* | 102 *(148 box)* | **No** |
| `overflow-anchor` | CSS Scroll Anchoring 1 | **Baseline 2026** (Sep 2026) | 56 / 79 | 66 | **27 / 27** |
| `scroll-behavior: smooth` | CSS Overflow 3 | Widely Avail. (Mar 2022) | 61 / 79 | 36 | 15.4 / 15.4 |
| `scrollbar-gutter` | CSS Overflow 3 | Baseline 2024 (Dec 2024) | 94 / 94 | 97 | 18.2 / 18.2 |
| `scrollbar-width` | CSS Scrollbars 1 | Baseline 2024 (Dec 2024) | 121 / 121 *(WV And No)* | 64 | 18.2 / 18.2 |
| `pointer-events` *(HTML `auto`/`none`)* | CSS UI 4 / SVG 2 | Widely Avail. (Jul 2015) | 2 / 12 | 3.6 | 4 / 3.2 |
| `will-change` | CSS Will Change 1 | Widely Avail. (Jan 2020) | 36 / 79 | 36 | 9.1 / 9.3 |
| `contain` *(base)* | CSS Containment 2 | Widely Avail. (Mar 2022) | 52 / 79 | 69 *(And 79)* | 15.4 / 15.4 |
| `content-visibility: auto` | CSS Containment 2 | Baseline 2024 (Sep 2024) | 85 / 85 | 125 | **26 / 26** *(full)* |
| `meta viewport` `viewport-fit=cover` | CSS Viewport 1 | Mobile-specific | And **135** | And 79 | iOS 11 |
| `meta viewport` `interactive-widget` | CSS Viewport 1 | No | And 108 | And **133** | **27.3 Preview** |
| `sv*` / `lv*` / `dv*` & `vi` / `vb` units | CSS Values 4 | Widely Avail. (Dec 2022) | 108 / 108 | 101 | 15.4 / 15.4 |
| `env(safe-area-inset-*)` | CSS Env Vars 1 | Widely Avail. (Jan 2020) | 69 / 79 | 65 | 11.1 / 11.3 |
| `env(safe-area-max-inset-*)` | CSS Env Vars 1 | No | **135 / 135** | **No** | **No** |
| `window.visualViewport` | CSSOM View | Widely Avail. (Aug 2021) | 61 *(ev 62)* / 79 | 91 *(And 68)* | 13 / 13 |
| `navigator.virtualKeyboard` & `keyboard-inset-*` | VirtualKeyboard API | No | 94 / 94 | **No** | **No** |
| `pointer` / `hover` / `any-*` | Media Queries 4 | Widely Avail. (Dec 2018) | 41 *(And 50)* / 12 | 64 | 9 / 9 |
| `prefers-reduced-motion` | Media Queries 5 | Widely Avail. (Jan 2020) | 74 / 79 | 63 *(And 64)* | 10.1 / 10.3 |
| `scroll()` / `view()` timelines | Scroll-Driven Anim. | **Baseline 2026** (Oct 2026) | 115 / 115 | **159** | **26 / 26** |

---

## 13.9 Verified vs. Unverified Gaps Audit

To keep this manual strictly evidence-backed with zero speculation, the following specific sub-questions lacked a direct primary engine bug, automated WPT pass-rate matrix, or official vendor documentation during verification and should be tested on physical hardware before relying on them:

1. **`touch-action` under `transform: scale(-1, 1)` & automated WPT pass rates for `rotate(-90deg)`:** WPT `pointerevent_touch-action-rotated-divs_touch-manual.html` confirms local rotated coordinates (`pan-x`/`pan-y` rotate with `-90deg`), but it is a manual test without a scraped cross-engine pass matrix, and Chromium's handling of unidirectional `pan-left`/`pan-right` under negative scaling (`scale(-1, 1)`) was not directly verified.
2. **`touch-action` directly on `<slot>` / `display: contents`:** Flat-tree style recalculation is documented in Blink rendering architecture, but whether `touch-action: none` declared directly on a boxless `<slot>` or `display: contents` element (instead of a box-generating wrapper or `::slotted(*)`) narrows descendant panning across Blink, WebKit, and Gecko lacks a verified WPT test citation.
3. **`position: fixed` / `position: absolute` escaping DOM `touch-action` parent:** Cross-engine parity when an out-of-flow box is a DOM descendant of a `touch-action: none` container whose containing block sits *outside* that container (containing-block chain vs. flat-tree style recalc) was not verified by a dedicated WPT result.
4. **Inner SVG elements (`<g>`, `<path>`, `<rect>`, `<circle>`) on 2026 engines:** WPT tests root `<svg style="touch-action: none">`, and Jan 2023 empirical findings confirm inner `<circle>` `touch-action: none` behaves unreliably; whether all 2026 builds of Blink, WebKit, and Gecko have fixed inner SVG shape support was not verified live.
5. **User-agent stylesheet `touch-action` rules for native form controls:** Exact shadow-DOM UA rules for `<input type="range">`, `<select>`, `contenteditable`, and `<video controls>` were not read directly from Chromium/WebKit/Gecko source repositories.
6. **Dynamic `touch-action` mutation between taps of a double-tap:** Mid-gesture mutation inside `pointerdown` is verified via WPT; between-taps double-tap zoom suppression falls outside Pointer Events' normative scope (`w3c/pointerevents#171`) and varies by engine heuristic.
7. **Non-Android stylus handwriting heuristics:** Chromium's Android heuristic (requiring both `pan-x` and `pan-y`) and the proposed `touch-action: handwriting` keyword are verified via `w3c/pointerevents#516` and the Edge explainer, but exact `touch-action` rules for Windows DirectWrite / Shell Handwriting, ChromeOS stylus handwriting, and iPadOS Apple Pencil Scribble were not found in primary vendor docs.
8. **Recent interaction media query edge cases:** Exact shipping iPadOS minor release carrying WebKit `r268086` (bug `209292`, landed Oct 2020), M2+ Apple Pencil Hover reporting (`any-hover` / bug `212580`), Samsung DeX external desktop mode, and 2025–2026 foldable phone `pointer`/`hover` rows lack verified live measurements in the cited test matrix.
9. **`scrollend` on zero-net-delta snap-back:** Spec states `scrollend` does not fire when the scroll position did not change; exact behavior when a user drags away and immediately drags/snaps back to the exact origin before lift should be verified per engine if used for state cleanup.

---

## 13.10 Full Reference URL Index

### W3C / CSSWG Specifications & Issues
- Pointer Events Level 3 (W3C Rec, 2026-06-30): https://www.w3.org/TR/pointerevents3/
- Pointer Events Level 4 (W3C TR / ED, 2026-10-08): https://www.w3.org/TR/pointerevents/ | https://w3c.github.io/pointerevents/
- Pointer Events Issue `#171` (`dblclick` / double-tap scope): https://github.com/w3c/pointerevents/issues/171
- Pointer Events Issue `#203` (pen vs. touch `touch-action`): https://github.com/w3c/pointerevents/issues/203
- Pointer Events Issue `#303` (single-axis directional lock / latching): https://github.com/w3c/pointerevents/issues/303
- Pointer Events Issue `#319` (`overflow: auto` scroll container walk stopping): https://github.com/w3c/pointerevents/issues/319
- Pointer Events Issue `#325` (`<iframe>` boundary reset): https://github.com/w3c/pointerevents/issues/325
- Pointer Events Issue `#516` (scroll container rule & Android stylus handwriting): https://github.com/w3c/pointerevents/issues/516
- CSS Overscroll Behavior Module Level 1: https://www.w3.org/TR/css-overscroll-1/ | https://drafts.csswg.org/css-overscroll-1/
- CSS Overscroll Behavior Module Level 2 (ED): https://drafts.csswg.org/css-overscroll-2/
- CSS Scroll Snap Module Level 1: https://www.w3.org/TR/css-scroll-snap-1/ | https://github.com/w3c/csswg-drafts/blob/master/css-scroll-snap-1/Overview.bs
- CSSWG Issue `#6863` (oversized snap areas resolution): https://github.com/w3c/csswg-drafts/issues/6863
- CSS Masking Module Level 1 (`clip-path` vs. `mask-image` hit-testing): https://www.w3.org/TR/css-masking-1/
- Edge Explainer — `touch-action: handwriting`: https://github.com/MicrosoftEdge/MSEdgeExplainers/blob/main/Handwriting/HandwritingIntentCSSValue.md

### Web Platform Tests (WPT)
- Rotated `touch-action` manual test: https://chromium.googlesource.com/external/w3c/web-platform-tests/+/refs/tags/merge_pr_57726/pointerevents/pointerevent_touch-action-rotated-divs_touch-manual.html
- SVG `<svg>` `touch-action: none` test: https://github.com/web-platform-tests/wpt/blob/master/pointerevents/pointerevent_touch-action-svg-none-test_touch.html
- Dynamic mutation inside `pointerdown` test: https://github.com/web-platform-tests/wpt/blob/master/pointerevents/pointerevent_change-touch-action-onpointerdown_touch.html

### Browser Engine Bug Trackers, Release Notes & Architecture Docs
- Chromium Rendering Team (`Paint Touch-Action Rects`, Flat Tree Style Recalc): https://www.chromium.org/teams/rendering/
- Chrome viewport resize behavior (`interactive-widget` default change): https://developer.chrome.com/blog/viewport-resize-behavior
- Chrome single-axis scroll containers: https://developer.chrome.com/blog/single-axis-scroll-containers-ready-for-testing
- Chrome 135 release notes (`safe-area-max-inset-*`): https://developer.chrome.com/release-notes/135
- Chrome 159 release notes (single-axis scroll snap propagation): https://chromestatus.com/release-notes/159
- Chrome Status — `touch-action: handwriting`: https://chromestatus.com/feature/5186620366782464
- Chrome Status — `scroll-snap-type: pair`: https://chromestatus.com/feature/5124378896498688
- Chrome Status — single-axis scroll snap propagation: https://chromestatus.com/feature/5086608215900160
- Edge 156 release notes (`pair`, single-axis scroll containers): https://learn.microsoft.com/en-us/microsoft-edge/web-platform/release-notes/156
- Edge 159 release notes: https://learn.microsoft.com/en-us/microsoft-edge/web-platform/release-notes/159
- WebKit Bug `209292` (iPadOS external mouse `any-hover`/`any-pointer`, fixed `r268086`): https://bugs.webkit.org/show_bug.cgi?id=209292
- WebKit Bug `240183` (`overscroll-behavior-x: contain` & Safari swipe history nav): https://bugs.webkit.org/show_bug.cgi?id=240183
- WebKit Bug `243452` (`overscroll-behavior` on non-scrollable containers): https://bugs.webkit.org/show_bug.cgi?id=243452
- Safari 13 release notes (`-webkit-overflow-scrolling: touch`): https://developer.apple.com/documentation/safari-release-notes/safari-13-release-notes
- WebKit Blog — New Features in Safari 13: https://webkit.org/blog/9674/new-webkit-features-in-safari-13/
- Servo Issue `#47801`: https://github.com/servo/servo/issues/47801

### MDN Web Docs & Can I Use
- `touch-action`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action
- `overscroll-behavior`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overscroll-behavior
- `scroll-snap-type`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-snap-type
- `scroll-snap-align`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-snap-align | https://caniuse.com/mdn-css_properties_scroll-snap-align
- `scroll-snap-stop`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-snap-stop
- `scroll-padding`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-padding
- `scroll-margin`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-margin
- `Element: scrollsnapchange`: https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollsnapchange_event
- `Element: scrollsnapchanging`: https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollsnapchanging_event
- `Element: scrollend`: https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollend_event
- `VisualViewport: scrollend`: https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport/scrollend_event
- `user-select`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/user-select
- `-webkit-touch-callout`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/-webkit-touch-callout
- `-webkit-user-drag` (Can I Use): https://caniuse.com/webkit-user-drag
- HTML `draggable`: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/draggable
- `-webkit-tap-highlight-color`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/-webkit-tap-highlight-color | https://caniuse.com/mdn-css_properties_-webkit-tap-highlight-color
- HTML `inert`: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/inert
- CSS `interactivity`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/interactivity
- `overflow`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overflow
- `overflow-clip-margin`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overflow-clip-margin
- `overflow-anchor`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overflow-anchor
- `scroll-behavior`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-behavior
- `scrollbar-gutter`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-gutter
- `scrollbar-width`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-width
- `pointer-events`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/pointer-events
- `visibility`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/visibility
- `will-change`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/will-change
- `contain`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/contain
- `content-visibility`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/content-visibility
- `<meta name="viewport">`: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport
- Viewport unit variants (Can I Use): https://caniuse.com/viewport-unit-variants
- `<length>`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/length
- `env()`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/env
- `VisualViewport`: https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport
- `VirtualKeyboard API`: https://developer.mozilla.org/en-US/docs/Web/API/VirtualKeyboard_API
- `@media/pointer`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/pointer
- `@media/prefers-reduced-motion`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion
- `animation-timeline: scroll()`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/animation-timeline/scroll
- `animation-timeline: view()`: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/animation-timeline/view

### Empirical Studies & Engineering Notes
- Patrick H. Lauke — `pointer`/`hover`/`any-pointer`/`any-hover` test matrix: https://patrickhlauke.github.io/touch/pointer-hover-any-pointer-any-hover/results/
- Red Blob Games — Making of draggable SVG elements (Jan 2023): https://www.redblobgames.com/making-of/draggable/
- Bramus — WebKit `interactive-widget` support (Sep 2026): https://www.bram.us/2026/09/11/webkit-supports-interactive-widget-and-hopefully-safari-will-too/
- Polypane — Using `safe-area-inset` to build mobile-safe layouts (May 2026): https://polypane.app/blog/using-safe-area-inset-to-build-mobile-safe-layouts/

---

**Navigation:** [← Ch. 10: W3C Touch Events (L1–L2) & Pointer Events (L1–L4) Specs](10_w3c_touch_and_pointer_events_specs.md) | [Master Index](../README.md) | [Ch. 12: Chromium / Blink C++ Source Internals →](../part_4_browser_engine_internals/12_blink_chromium_source_internals.md)
