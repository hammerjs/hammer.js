<!-- Part 3 · Web Standards & CSS | Chapter 27 | Internal Section Prefix: §28 -->
> **Part 3 · Web Standards & CSS · Chapter 27** *(Internal section prefix: `§28`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 28 (Chapter 27): DOM Boundaries & Platform Primitives — Shadow DOM, Iframes/OOPIFs, Top-Layer (`<dialog>`/`popover`), Focus/Blur & HTML5 Drag-and-Drop

> **Source Verification Basis**
> - **WHATWG DOM Living Standard:** [`whatwg/dom@c970de8d8f9a5353f00074271aced123fd1b5948`](https://github.com/whatwg/dom/commit/c970de8d8f9a5353f00074271aced123fd1b5948) (`dom.bs`, 2026-12-08)
> - **WHATWG HTML Living Standard:** [`whatwg/html@1c556c5897b7448c6dd1b9adc20305547168499a`](https://github.com/whatwg/html/commit/1c556c5897b7448c6dd1b9adc20305547168499a) (`source`, 2026-12-11)
> - **W3C Pointer Events Level 4:** [`w3c/pointerevents@7affe62fa4332543f8b13c56292104e4e9dfa517`](https://github.com/w3c/pointerevents/commit/7affe62fa4332543f8b13c56292104e4e9dfa517) (`index.html`, published 2026-10-08; [`w3.org/TR/pointerevents/`](https://www.w3.org/TR/pointerevents/))
> - **W3C Touch Events:** [`w3c/touch-events@163ad3168058ce786ad3ce65dc09f76c4ff381a3`](https://github.com/w3c/touch-events/commit/163ad3168058ce786ad3ce65dc09f76c4ff381a3) (`index.html`, 2024-07-06)
> - **W3C CSSOM View & Selectors Level 4:** [`w3c/csswg-drafts@35ceacb13fbcfd73d313e9db364bd254e9d8f7ef`](https://github.com/w3c/csswg-drafts/commit/35ceacb13fbcfd73d313e9db364bd254e9d8f7ef) (`cssom-view-1/Overview.bs`, `selectors-4/Overview.bs`, 2026-12-12)
> - **W3C UI Events:** [`w3c/uievents@8c1b80982c16b10f28a210e4541ac799dbe39a51`](https://github.com/w3c/uievents/commit/8c1b80982c16b10f28a210e4541ac799dbe39a51) (`index.bs`, 2026-02-21)
> - **Chromium / Blink:** [`chromium/chromium@81385fb2a4c714b5594d13d3bdcc8c7017241643`](https://github.com/chromium/chromium/commit/81385fb2a4c714b5594d13d3bdcc8c7017241643) (2026-12-12)
> - **WebKit / Safari:** [`WebKit/WebKit@741227ecb3ea0ecb14d19808eeed958c34cbc203`](https://github.com/WebKit/WebKit/commit/741227ecb3ea0ecb14d19808eeed958c34cbc203) (2026-12-12)
> - **Gecko / Firefox:** [`mozilla-firefox/firefox@6db35b8f6d30d573a2814f1e9bf91e6464e519f2`](https://github.com/mozilla-firefox/firefox/commit/6db35b8f6d30d573a2814f1e9bf91e6464e519f2) (2026-12-11)
>
> **Scope & Cross-Reference:** Touch and pointer gesture recognizers rarely execute inside an isolated flat document. Real applications embed gesture surfaces inside Web Components (open and closed Shadow DOM with `<slot>` projection), adjacent to or inside same-origin and out-of-process `<iframe>`s (OOPIFs / Fission / Site Isolation), beneath or inside Top-Layer modal `<dialog>` and `[popover]` overlays, alongside virtual keyboards and focusable form controls, and over natively draggable HTML elements (`<a>`, `<img>`, selected text, `[draggable="true"]`). This chapter documents the exact specification algorithms, live C++/ObjC++ browser internals, cross-engine divergences, and production engineering workarounds across all five platform boundaries.

---

## Table of Contents

- [28.1 Shadow DOM, Event Retargeting & Slot Composition](#281-shadow-dom-event-retargeting--slot-composition)
- [28.2 Same-Origin & Cross-Origin `<iframe>` / OOPIF Boundaries](#282-same-origin--cross-origin-iframe--oopif-boundaries)
- [28.3 Top Layer (`<dialog>.showModal()`, `[popover]`, `::backdrop`, `inert`)](#283-top-layer-dialogshowmodal-popover-backdrop-inert)
- [28.4 Focus, Blur, `:focus-visible`, `tabindex` & Virtual Keyboard Interactions](#284-focus-blur-focus-visible-tabindex--virtual-keyboard-interactions)
- [28.5 HTML5 Drag-and-Drop (`draggable`, `dragstart`..`drop`) Full Lifecycle vs. Pointer Events](#285-html5-drag-and-drop-draggable-dragstartdrop-full-lifecycle-vs-pointer-events)
- [28.6 Workaround Matrix & Regression Test Checklist](#286-workaround-matrix--regression-test-checklist)

---

## 28.1 Shadow DOM, Event Retargeting & Slot Composition

### 28.1.1 WHATWG DOM Dispatch, Retargeting & Open vs. Closed `ShadowRoot` Rules

When a pointer or touch event fires on a node inside a shadow tree, the browser executes the **WHATWG DOM `dispatch` algorithm** ([`whatwg/dom@c970de8d8f`, `dom.bs:1375-1577`](https://github.com/whatwg/dom/blob/c970de8d8f9a5353f00074271aced123fd1b5948/dom.bs#L1375-L1577)), building a flat **event path** up through assigned `<slot>` elements, shadow roots, shadow hosts, `Document`, and `Window`, while encapsulating shadow-tree identity via **`retarget(A, B)`** ([`dom.bs:6944-6961`](https://github.com/whatwg/dom/blob/c970de8d8f9a5353f00074271aced123fd1b5948/dom.bs#L6944-L6961)):

```text
retarget(A, B):
  loop:
    1. If A is not a node, OR A's root is not a shadow root,
       OR (B is a node AND A's root is a shadow-including inclusive ancestor of B):
         return A
    2. Set A = A's root's host   // walk outward one shadow boundary
```

For each item appended to `event`'s internal `path` ([`append to an event path`, `dom.bs:1580-1606`](https://github.com/whatwg/dom/blob/c970de8d8f9a5353f00074271aced123fd1b5948/dom.bs#L1580-L1606)), the browser stores:
- **`invocation target`** (the node whose listeners will run — i.e., `event.currentTarget`),
- **`shadow-adjusted target`** (the `event.target` visible at that scope: inside the shadow tree it is the inner shadow node; once propagation crosses out past the `ShadowRoot` to the host and outer document, it is **retargeted to the shadow host** for *both* `open` and `closed` shadow roots!),
- **`relatedTarget`** (retargeted against each `parent` — critical for `pointerover`/`pointerout`/`pointerenter`/`pointerleave` and `focus`/`blur`! If retargeting `target` and `relatedTarget` at the host produces the **same** host element, `dom.bs:1470` sets `parent = null` and **stops propagation at the shadow boundary** so internal pointer transitions inside a component never fire spurious `pointerover`/`pointerout` on outer listeners!),
- **`touch target list`** (every `Touch.target` in `TouchEvent.touches`/`targetTouches`/`changedTouches` is individually retargeted against each `parent`, `dom.bs:1404-1406, 1451-1453`!),
- **`root-of-closed-tree`** (`true` iff `invocationTarget` is a `ShadowRoot` with `mode === "closed"`, `dom.bs:1594-1595`),
- **`slot-in-closed-tree`** (`true` iff the previous step traversed a slottable into a `<slot>` whose root is a `closed` `ShadowRoot`, `dom.bs:1438-1440`).

| Property / Method Observed at Listener Scope | Inside Open Shadow Tree | At Host / Outer Document (Open Shadow) | Inside Closed Shadow Tree | At Host / Outer Document (Closed Shadow) |
| --- | --- | --- | --- | --- |
| **`ev.target`** (during sync dispatch) | Inner shadow element | **Shadow host** (retargeted!) | Inner shadow element | **Shadow host** (retargeted!) |
| **`ev.target`** (after dispatch finishes) | **Shadow host** (or `null` if non-composed shadow target triggered `clearTargets`, `dom.bs:1494-1500, 1553-1561`!) | **Shadow host** | **Shadow host** (or `null` if `clearTargets`) | **Shadow host** |
| **`ev.composedPath()`** (during sync dispatch) | `[inner, ..., shadowRoot, host, ..., document, window]` | **`[inner, ..., shadowRoot, host, ..., document, window]`** (includes open shadow nodes!) | `[inner, ..., closedRoot, host, ..., document, window]` | **`[host, ..., document, window]`** (**omits** closed shadow nodes & closed-root `<slot>`s!) |
| **`ev.composedPath()`** (asynchronously: `setTimeout`, `rAF`, `Promise.then`) | **`[]` (ALWAYS EMPTY!)** | **`[]` (ALWAYS EMPTY!)** | **`[]` (ALWAYS EMPTY!)** | **`[]` (ALWAYS EMPTY!)** |
| **`host.shadowRoot`** | `ShadowRoot` | `ShadowRoot` | `null` (external callers cannot query) | `null` |

#### The Async `composedPath() === []` Trap (Critical Gesture-Engine Bug!)

Look at the end of WHATWG DOM `dispatch` ([`dom.bs:1543-1548`](https://github.com/whatwg/dom/blob/c970de8d8f9a5353f00074271aced123fd1b5948/dom.bs#L1543-L1548)) and the first three steps of `Event.prototype.composedPath()` ([`dom.bs:604-611`](https://github.com/whatwg/dom/blob/c970de8d8f9a5353f00074271aced123fd1b5948/dom.bs#L604-L611)):

```text
dispatch() cleanup (lines 1543-1548):
  1. Set event.eventPhase = Event.NONE (0).
  2. Set event.currentTarget = null.
  3. Set event's path to the empty list [].

composedPath() (lines 607-611):
  1. Let composedPath = [].
  2. Let path = this's path.
  3. If path is empty, then return composedPath.  // <-- returns []!
```

Blink enforces this verbatim in [`third_party/blink/renderer/core/dom/events/event.cc:371-382`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/dom/events/event.cc#L371-L382):

```cpp
// third_party/blink/renderer/core/dom/events/event.cc:371-382
HeapVector<Member<EventTarget>> Event::composedPath(
    ScriptState* script_state) const {
  if (!current_target_) {
    DCHECK_EQ(Event::PhaseType::kNone, event_phase_);
    if (!event_path_) {
      // Before dispatching the event
      return HeapVector<Member<EventTarget>>();
    }
    DCHECK(!event_path_->IsEmpty());
    // After dispatching the event
    return HeapVector<Member<EventTarget>>();
  }
```

**Why this destroys gesture libraries:** Gesture engines routinely save `srcEvent` on `pointerdown` / `pointerup` and inspect it later inside:
- a `Press` / long-press `setTimeout` (`251–500 ms`),
- a `Tap` vs. `DoubleTap` disambiguation timeout (`250–300 ms`),
- a `requestAnimationFrame`-throttled `Pan` / `Pinch` emitter, or
- an `async` microtask handler (`await` before checking `ev.composedPath()`).

In **every** one of those cases, `ev.composedPath()` silently returns **`[]`**, and for non-composed shadow events (`clearTargets === true`, `dom.bs:1497-1500, 1553-1561`), `ev.target`, `ev.relatedTarget`, and `Touch.target` are even nulled out after dispatch!

**Mandatory Rule:** Capture the real shadow target and composed path **synchronously inside the native event listener** before yielding control:

```ts
// Inside synchronous pointerdown / touchstart / pointerup listener:
const composedPath = typeof ev.composedPath === 'function' ? ev.composedPath() : [];
// First entry is the deepest open-shadow element (or shadow host if closed):
const realTarget = (composedPath[0] as EventTarget | undefined) ?? ev.target;
```

> **Closed Shadow Root Omission Mechanism (`dom.bs:621-695`):** `composedPath()` computes `currentTargetHiddenSubtreeLevel` by walking `path` from the top down to `currentTarget` (incrementing on `root-of-closed-tree`, decrementing on `slot-in-closed-tree`), then walks outward in both directions only including items whose `currentHiddenLevel <= maxHiddenLevel`. Therefore, a document-level listener (`currentTargetHiddenSubtreeLevel === 0`) **never** sees nodes inside a `mode: "closed"` `ShadowRoot` — `composedPath()[0]` stops at the closed shadow host, unless the event originated on a light-DOM element *slotted into* that closed shadow tree (in which case the light-DOM node IS visible in `composedPath()` while the closed `<slot>` and closed `ShadowRoot` wrapper nodes are stripped!).

---

### 28.1.2 `composed` Flag Matrix Across Pointer, Touch, Mouse & Focus Events

An event only crosses a `ShadowRoot` boundary to reach the shadow host and outer document when `event.composed === true` (or when the target is already in the outer tree and merely slotted through a shadow tree). A historic W3C spec flip in **Pointer Events Level 3** ([`w3c/pointerevents#461`](https://github.com/w3c/pointerevents/pull/461), matching [`w3c/uievents#210`](https://github.com/w3c/uievents/pull/210)) changed `pointerenter` and `pointerleave` from `composed: true` to **`composed: false`** (shipped in **Chrome 116**, fixing double/triple host dispatch bugs; already `false` in Firefox and Safari).

In W3C Pointer Events Level 4 ([`w3c/pointerevents@7affe62fa4`, `index.html:554`](https://github.com/w3c/pointerevents/blob/7affe62fa4332543f8b13c56292104e4e9dfa517/index.html#L554)):
> *"For `pointerenter` and `pointerleave` events, the `composed` [DOM] attribute SHOULD be `false`; for all other pointer events in the table above, the attribute SHOULD be `true`."*

Verified in Blink [`third_party/blink/renderer/core/events/pointer_event_factory.cc:290-300`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/events/pointer_event_factory.cc#L290-L300):

```cpp
// third_party/blink/renderer/core/events/pointer_event_factory.cc:290-300
bool is_pointer_enter_or_leave = type == event_type_names::kPointerenter ||
                                 type == event_type_names::kPointerleave;
...
pointer_event_init->setComposed(!is_pointer_enter_or_leave);
```

| Event Family | Event Type | `bubbles` | `cancelable` | **`composed`** | Spec Reference | Shadow Boundary Crossing Behavior |
| --- | --- | :---: | :---: | :---: | --- | --- |
| **Pointer** | `pointerdown`, `pointermove`, `pointerup`, `pointerover`, `pointerout` | Yes | Yes | **`true`** | PE L4 `index.html:554` | Crosses Shadow DOM; `target` retargeted to host outside shadow tree |
| **Pointer** | `pointercancel`, `gotpointercapture`, `lostpointercapture` | Yes | No | **`true`** | PE L4 `index.html:554, 1208, 1246` | Crosses Shadow DOM; host/document listeners receive them (retargeted) |
| **Pointer** | `pointerrawupdate` | Yes | No | **`true`** | PE L4 `index.html:554` | Crosses Shadow DOM (secure contexts only; Chromium) |
| **Pointer** | **`pointerenter`, `pointerleave`** | **No** | **No** | **`false`** | PE L4 `index.html:554, 1161` (`#461`) | **Does NOT cross Shadow DOM!** Separate enter/leave dispatched at host when pointer enters/leaves host bounds |
| **Touch** | `touchstart`, `touchmove`, `touchend`, `touchcancel` | Yes | Varies | **`true`** | Touch Events `index.html:509, 521-584` (`#67`) | Crosses Shadow DOM; every `Touch.target` in lists is retargeted (`dom.bs:1404-1406`) |
| **Mouse** | `mousedown`, `mousemove`, `mouseup`, `click`, `auxclick`, `contextmenu`, `mouseover`, `mouseout` | Yes | Yes | **`true`** | PE L4 / UI Events | Crosses Shadow DOM; `target` & `relatedTarget` retargeted |
| **Mouse** | **`mouseenter`, `mouseleave`** | **No** | **No** | **`false`** | UI Events `#210`, PE L4 `index.html:2609, 2643` | **Does NOT cross Shadow DOM!** |
| **Focus** | `focus`, `blur` | No | No | **`true`** | HTML `source:88562-88566` | Crosses Shadow DOM (captured by outer capture listeners; `relatedTarget` retargeted) |
| **Focus** | `focusin`, `focusout` | Yes | No | **`true`** | UI Events / HTML | Crosses Shadow DOM & bubbles to host/document |

> **Trap with Capture-Phase `pointerenter`/`pointerleave` Delegation:** Because `pointerenter` and `pointerleave` are `composed: false` AND `bubbles: false`, registering `document.addEventListener('pointerenter', fn, true)` (capture phase) will **NEVER** observe `pointerenter` events targeting elements inside an open or closed shadow tree! Only the shadow host's own `pointerenter` (fired directly at the host when the pointer enters the host's hit-test area) is visible in the outer document.

---

### 28.1.3 `setPointerCapture` Across Shadow DOM & Detached Shadow Element `lostpointercapture`

Calling `shadowEl.setPointerCapture(pointerId)` on a connected element inside a shadow tree (open or closed) is fully legal under W3C Pointer Events Level 4 ([`index.html:1579-1591`](https://github.com/w3c/pointerevents/blob/7affe62fa4332543f8b13c56292104e4e9dfa517/index.html#L1579-L1591)): `shadowEl` is **connected** (its shadow-including root is the active `Document`), and `shadowEl.ownerDocument` is the pointer's active document.

1. **What Host & Document Listeners Observe During Capture:**
   - Because `gotpointercapture`, `pointermove`, `pointerup`, `pointercancel`, and `lostpointercapture` are all **`bubbles: true, composed: true`**, they dispatch at `shadowEl`, propagate out of the `ShadowRoot`, and reach listeners on the shadow host, `document`, and `window`.
   - At the shadow host and outer `document` listeners:
     - `ev.target` is **retargeted to the shadow host** (for both open and closed shadow trees).
     - `ev.composedPath()` exposes `[shadowEl, ..., shadowRoot, host, ..., document, window]` for **open** shadow trees, and `[host, ..., document, window]` for **closed** shadow trees.
   - `host.hasPointerCapture(pointerId)` returns **`false`**! Only `shadowEl.hasPointerCapture(pointerId)` returns `true`, because `hasPointerCapture` tests exact identity against `pending pointer capture target override`.

2. **Detached Shadow Element → `lostpointercapture` Retargeted to `document` (3-Engine Divergence!):**
   What happens if the capturing shadow element `shadowEl` (or its shadow host!) is removed from the DOM mid-drag (e.g., virtualized list unmounts a row, or a framework re-renders using `removeChild`/`insertBefore` instead of `Element.prototype.moveBefore()`)?

   W3C Pointer Events Level 4 ([`index.html:1622-1630`](https://github.com/w3c/pointerevents/blob/7affe62fa4332543f8b13c56292104e4e9dfa517/index.html#L1622-L1630)) specifies:
   > *"When the pointer capture target override is no longer connected [DOM], the pointer capture target override SHOULD be set to the document. When the pending pointer capture target override is no longer connected [DOM], the pending pointer capture target override node SHOULD be cleared. [Note:] This results in a `lostpointercapture` event corresponding to the captured pointer being fired at the document during the next Process pending pointer capture after the capture node is removed."*

   **Because `lostpointercapture` fires directly at `document` (NOT at `shadowEl` and NOT at the shadow host!), any listener attached ONLY to `shadowEl`, `shadowRoot`, or the shadow host will NEVER hear `lostpointercapture` when the captured node detaches!**

   Furthermore, live browser source reveals significant **3-engine timing and multi-touch divergences**:

| Engine | Source Reference | When `lostpointercapture` Fires on Detach | Target & Event Properties | Notable Quirks / Bugs |
| --- | --- | --- | --- | --- |
| **Chromium / Blink** | [`pointer_event_manager.cc:1560-1589`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/input/pointer_event_manager.cc#L1560-L1589), [`event_handler.cc:1707-1710`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/input/event_handler.cc#L1707-L1710) | **Synchronously** during the next `ProcessPendingPointerCapture` (next pointer event), OR immediately if removed during `gotpointercapture` (`lines 1579-1588`) | Dispatched at `pointer_capture_target->ownerDocument()` with full cloned `PointerEvent` coords | **`moveBefore()` preserves pointer capture!** (`!target->IsInAtomicMoveSubtree()` skips `ElementRemoved` at `event_handler.cc:1708`). Standard `before()`/`append()`/`insertBefore()` drops capture. |
| **Gecko / Firefox** | [`PointerEventHandler.cpp:1594-1608`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/events/PointerEventHandler.cpp#L1594-L1608) | **Synchronously** during next `ProcessPointerCapture` when `!aCaptureTarget->IsInComposedDoc()` | Dispatched at `targetDoc` via `PointerEvent::Constructor` (`bubbles: true`, `composed: true`, `pointerId`, `pointerType`, `isPrimary`) | Minimal `PointerEventInit` leaves `clientX`/`clientY` at `0, 0` (do not read coordinates from detached `lostpointercapture`!). |
| **WebKit / Safari** | [`PointerCaptureController.cpp:165-183, 773-776`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/PointerCaptureController.cpp#L165-L183) | **Asynchronously queued task** (`TaskSource::UserInteraction`) **immediately upon DOM removal** inside `elementWasRemovedSlow()`, NOT waiting for next pointer event | Dispatched at `element.document()` via `PointerEvent::create(lostpointercaptureEvent, pointerId, pointerType)` | **Two live bugs in source:** (1) `releasePointerCapture()` leaves `targetOverride` set ([`webkit.org/b/221342`](https://bugs.webkit.org/show_bug.cgi?id=221342), line 130); (2) `elementWasRemovedSlow()` executes `return;` after the **first** matching `pointerId` in the map (`line 180`), dropping `lostpointercapture` for a 2nd simultaneous captured touch on the same element! |

---

### 28.1.4 `document.elementFromPoint(x, y)` vs. `shadowRoot.elementFromPoint(x, y)` (Recursive Shadow Hit-Testing)

During custom pointer-based drag-and-drop (especially while `setPointerCapture` locks `ev.target` to the dragged handle!), hit-testing the drop zone underneath `(ev.clientX, ev.clientY)` requires `elementFromPoint(x, y)` or `elementsFromPoint(x, y)`.

Although CSSOM View ([`w3c/csswg-drafts@35ceacb13f`, `cssom-view-1/Overview.bs:1073-1075`](https://github.com/w3c/csswg-drafts/blob/35ceacb13fbcfd73d313e9db364bd254e9d8f7ef/cssom-view-1/Overview.bs#L1073-L1075)) still lists these methods on `partial interface Document`, **all three browser engines** expose them on the `DocumentOrShadowRoot` mixin:
- **Blink:** [`third_party/blink/renderer/core/dom/document_or_shadow_root.idl:15-16`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/dom/document_or_shadow_root.idl#L15-L16) → [`TreeScope::ElementFromPoint` (`tree_scope.cc:291-325`)](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/dom/tree_scope.cc#L291-L325)
- **WebKit:** [`Source/WebCore/dom/DocumentOrShadowRoot.idl:37-38`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/dom/DocumentOrShadowRoot.idl#L37-L38)
- **Gecko:** [`dom/webidl/DocumentOrShadowRoot.webidl:14-15`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/webidl/DocumentOrShadowRoot.webidl#L14-L15)

In Blink `TreeScope::ElementForHitTest` (`tree_scope.cc:322-323`), every web-exposed call performs `return &Retarget(*element);` against the receiver (`document` or `shadowRoot`):
- `document.elementFromPoint(x, y)` returns the **outermost shadow host** if the hit lands inside a shadow tree (unless the hit lands on a **slotted light-DOM child**, whose tree root is already `document`, in which case it returns that light-DOM child directly!).
- `host.shadowRoot.elementFromPoint(x, y)` descends one **open** shadow layer.
- **Infinite-loop trap:** If `(x, y)` hits the shadow host's own padding/border (or a slotted child whose root is outside `shadowRoot`), `host.shadowRoot.elementFromPoint(x, y)` returns **`host` itself** (or an element already visited)! Always guard recursion with `if (!next || next === el || visited.has(next)) break;`.
- **Closed shadow roots (`mode: "closed"`):** `host.shadowRoot` is `null` — external drop-zone hit-testing **cannot** pierce a closed shadow root unless the component cooperates (e.g., registers itself in a `WeakMap<Element, ShadowRoot>` or handles custom drop queries).

```ts
/**
 * Recursively resolves the deepest open-Shadow-DOM Element at viewport coords (x, y).
 * Safe against host-border self-return loops and slotted light-DOM projections.
 */
export function deepElementFromPoint(
  clientX: number,
  clientY: number,
  root: Document | ShadowRoot = document
): Element | null {
  let el: Element | null = root.elementFromPoint(clientX, clientY);
  const visited = new Set<Element>();

  while (el && el.shadowRoot && !visited.has(el)) {
    visited.add(el);
    const inner = el.shadowRoot.elementFromPoint(clientX, clientY);
    // Stop when hitting the host's own padding/border or when no deeper node exists.
    if (!inner || inner === el) break;
    el = inner;
  }
  return el;
}
```

---

### 28.1.5 `<slot>` Forwarding, `display: contents` & `ShadowRoot.delegatesFocus`

1. **`<slot>` Forwarding & Flat-Tree Event Propagation:**
   - By default, `<slot>` elements carry `display: contents` in the UA stylesheet (`CSS Shadow Module Level 1`, §3.1) — they generate **no CSS layout box**, so hit-testing (`elementFromPoint` and pointer hit tests) **never** hits a `<slot>` directly; it hits either the slotted light-DOM child (or fallback content inside `<slot>`).
   - However, during DOM event dispatch ([`dom.bs:1418-1444`](https://github.com/whatwg/dom/blob/c970de8d8f9a5353f00074271aced123fd1b5948/dom.bs#L1418-L1444)), `get the parent` walks from a slotted light-DOM child → its assigned `<slot>` → the `<slot>`'s shadow ancestors → `ShadowRoot` → shadow host → outer DOM!
   - **Subtle `ev.target` behavior:** When tapping a light-DOM `<button slot="action">` projected into `<my-card>`, `ev.target` in the outer document is **`<button>` (NOT `<my-card>`)**, because `<button>`'s tree root is already `document` (so `retarget(<button>, document)` returns `<button>` immediately!). Yet shadow-internal listeners on `<slot>` or wrappers around `<slot>` DO receive the event as it bubbles through the flat tree!

2. **`display: contents` Hit-Testing & `touch-action` Hazards:**
   - Any element with `display: contents` generates **no layout box**: `getBoundingClientRect()` returns an empty `0×0` rect, `elementFromPoint(x, y)` never returns it, and pointer events never directly target it (they hit its box-generating children and bubble through it in the DOM tree).
   - **Critical Cross-Engine `touch-action` Hazard (cross-ref §12.5):** In Gecko, [`TouchActionHelper.cpp:114-116`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/gfx/layers/apz/util/TouchActionHelper.cpp#L114-L116) walks layout frames (`GetInFlowParent()`), **completely skipping elements with `display: contents`**! Putting `touch-action: none` on a `<slot>` or `display: contents` gesture wrapper silently fails to disable native scrolling in Firefox. Always apply `touch-action` to a box-generating element (`display: block` / `inline-block` / `flex` / `grid`).

3. **`ShadowRoot.delegatesFocus = true` Interaction with Touch Taps & Mouse Down:**
   - Defined in WHATWG DOM ([`dom.bs:6810, 8114`](https://github.com/whatwg/dom/blob/c970de8d8f9a5353f00074271aced123fd1b5948/dom.bs#L6810)) and WHATWG HTML ([`source:88208-88245, 88398-88403`](https://github.com/whatwg/html/blob/1c556c5897b7448c6dd1b9adc20305547168499a/source#L88208-L88245)):
     - Tapping or clicking any **non-focusable** region of a shadow host (or non-focusable node inside its shadow tree) when `delegatesFocus === true` automatically delegates focus to the **first focusable descendant** inside the shadow tree!
     - **Blink (`mouse_event_manager.cc:593-650`):** Inside `MouseEventManager::HandleMouseFocus`, if `!element->IsMouseFocusable()` and `element->GetFocusableArea()` resolves a delegated shadow target that is not already focused, Blink focuses it with `mojom::blink::FocusType::kMouse` (*"in order to prevent `:focus-visible` from being set"*, `lines 646-650`)!
     - **WebKit (`EventHandler.cpp:3577-3581, 3623-3624`):** Calls `Element::findFocusDelegateForTarget(*shadowRoot, FocusTrigger::Click)`, sets `m_mouseDownDelegatedFocus = true`, and invokes `findTargetAndUpdateFocusAppearance(SelectionRestorationMode::SelectAll)`.
     - **Mobile Touch Trap:** If a custom gesture container (`<swipe-card>`) sets `attachShadow({ mode: 'open', delegatesFocus: true })` and contains an `<input>` inside its shadow tree, tapping **anywhere** on the non-interactive card background delegates focus into the `<input>` and **summons the virtual keyboard** — unless the tap is turned into a scroll/drag or `pointerdown.preventDefault()` suppresses `HandleMouseFocus` (subject to iOS 26 Safari caveats in §28.4.2)! Furthermore, `document.activeElement` returns the **shadow host** (`html:88954-88978` retargets `activeElement`), while `host.shadowRoot.activeElement` returns the inner focused element.

---

## 28.2 Same-Origin & Cross-Origin `<iframe>` / OOPIF Boundaries

### 28.2.1 The `<iframe>` Black-Hole Problem & Exact Multi-Process Routing Architecture

A classic failure in web gesture libraries occurs when a user presses down on a draggable splitter, slider, or canvas in a parent document (which registers `window.addEventListener('pointermove', ...)` and `window.addEventListener('pointerup', ...)` **without** calling `setPointerCapture`), and drags the cursor over a child `<iframe>` (such as an embedded map, video player, rich-text editor, or cross-origin ad/payment frame):

1. The instant the cursor enters the `<iframe>` rectangle, the parent `window` receives `pointerout` / `pointerleave`, and **`pointermove` and `pointerup` stop firing in the parent document altogether**.
2. If the user releases the mouse button while over the `<iframe>`, the parent document **never receives `pointerup`** — leaving the drag state permanently stuck ("sticky drag")!

#### Exact Root Cause in Browser Engine Source (Why Subframes Capture Implicitly, but Outermost Main Frames Do NOT!)

Inspecting live browser source reveals a deliberate **asymmetry** between drags starting in the **outermost main frame** vs. drags starting inside a **child `<iframe>`**:

1. **Chromium / Blink (`EventHandler` + `RenderWidgetHostInputEventRouter`):**
   - Inside [`third_party/blink/renderer/core/input/event_handler.cc:1051-1056`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/input/event_handler.cc#L1051-L1056):
     ```cpp
     // third_party/blink/renderer/core/input/event_handler.cc:1051-1056
     if (event_result == WebInputEventResult::kNotHandled || mev.GetScrollbar()) {
       // Outermost main frames don't implicitly capture mouse input on MouseDown,
       // all subframes do (regardless of whether local or remote or fenced).
       if (frame_->IsAttached() && !frame_->IsOutermostMainFrame())
         CaptureMouseEventsToWidget(true);
     }
     ```
   - On an uncaptured `mousedown` in the **outermost main frame**, `CaptureMouseEventsToWidget(true)` is **NOT** called, so in the browser process [`components/input/render_widget_host_input_event_router.cc:549-582`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/components/input/render_widget_host_input_event_router.cc#L549-L582), `mouse_capture_target_` remains `nullptr`! On every subsequent `mousemove` and `mouseup`, `FindViewAtLocation(root_view, ...)` hit-tests the Viz surface tree and routes the input directly to the cross-origin OOPIF's `RenderWidgetHostViewChildFrame` process — the parent renderer process never sees those IPC messages at all!
   - By contrast, when a drag starts inside an **embedded `<iframe>`** (motivated by embedded Google Maps dragging outside the iframe bounds, [`crbug.com/40077901`](https://issues.chromium.org/40077901) / `crbug.com/485892`), Blink calls `CaptureMouseEventsToWidget(true)` on unprevented `mousedown`, setting `mouse_capture_target_` in the browser process — **unless** the iframe called `mousedown.preventDefault()` without `setPointerCapture()` (since `event_result != kNotHandled` skips line 1051!).
   - **Security Guard (`render_widget_host_input_event_router.cc:2375-2383`):** `SetMouseCaptureTarget(target, true)` rejects capture unless `target == last_mouse_down_target_`, preventing malicious cross-origin OOPIFs or Fenced Frames from hijacking mouse streams belonging to another frame! Also note Chromium's `RootViewReceivesMouseUpIfNecessary` (`lines 719-722, 2390-2408`) only forwards an extra `MouseUp` to the root view when specifically requested by root-view state, not for arbitrary JS listeners.

2. **WebKit / Safari (`EventHandler` + Site Isolation `RemoteFrame`):**
   - In [`Source/WebCore/page/EventHandler.cpp:2142-2175`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/EventHandler.cpp#L2142-L2175), `mousedown` inside a `LocalFrame` or Site-Isolated `RemoteFrame` sets `m_capturingMouseEventsElement = remoteSubframe->ownerElement()` (or `localSubframe->ownerElement()`), keeping drags starting inside a subframe routed to that subframe.
   - When `mousedown` starts in the **parent** frame without `setPointerCapture`, `m_capturingMouseEventsElement` stays `nullptr`, so `handleMouseMoveEvent` (`EventHandler.cpp:2516`) evaluates `subframeForHitTestResult(mouseEvent)` and forwards all moves/releases into the child `<iframe>`/`RemoteFrame`!

3. **Gecko / Firefox (Fission Out-of-Process Iframes):**
   - Uncaptured `mousemove`/`mouseup` events are hit-tested per event against the WebRender / APZ tree (`WRHitTester`), routing into the cross-process `BrowserParent` whenever the cursor hovers over a cross-origin `<iframe>`.

---

### 28.2.2 Solving the Black-Hole Problem: Explicit `setPointerCapture` vs. Fallback Shield

#### Solution 1 (Primary): Explicit `element.setPointerCapture(pointerId)`

Calling `handle.setPointerCapture(ev.pointerId)` synchronously inside `pointerdown` solves the `<iframe>` / OOPIF black-hole problem **across all three engines** for active drags (including over cross-origin OOPIFs, and even outside the browser viewport window on desktop!):

| Engine | Exact Source Mechanism for Cross-Origin `setPointerCapture` | Cross-Origin OOPIF Drag Routing | Limits & Failure Modes |
| --- | --- | --- | --- |
| **Chromium / Blink** | [`EventHandler::SetPointerCapture` (`event_handler.cc:1664-1677`)](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/input/event_handler.cc#L1664-L1677) calls `CaptureMouseEventsToWidget(true)` → IPC to [`RenderWidgetHostInputEventRouter::SetMouseCaptureTarget` (`render_widget_host_input_event_router.cc:2367-2388`)](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/components/input/render_widget_host_input_event_router.cc#L2367-L2388) | **Works reliably** (routes all `mousemove`/`mouseup` to `mouse_capture_target_` until `kMouseUp` or `!IsMouseButtonDown`, `lines 549-552, 731-737`) | Released on Pointer Lock (`InvalidStateError`), element detach (`lostpointercapture` at `document`), or `pointercancel` (e.g., native DnD). Works even if `pointerdown.preventDefault()` was called! |
| **Gecko / Firefox (Fission)** | [`PointerEventHandler::RequestPointerCaptureById` (`PointerEventHandler.cpp:488-503`)](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/events/PointerEventHandler.cpp#L488-L503) sends IPC `browserChild->SendRequestPointerCapture(aPointerId)` → parent-process [`SetPointerCaptureRemoteTarget` (`lines 551-569`)](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/events/PointerEventHandler.cpp#L551-L569) | **Works reliably** across Fission OOPIFs (parent process routes pointer to `sPointerCaptureRemoteTargetTable`) | Rejected if `PointerLockManager::GetLockedRemoteTarget()` is active (`line 557`), or if another `BrowserParent` already holds capture for that `pointerId` (`lines 561-565`). |
| **WebKit / Safari** | [`PointerCaptureController::processPendingPointerCapture` (`PointerCaptureController.cpp:786-788`)](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/PointerCaptureController.cpp#L786-L788) calls [`EventHandler::pointerCaptureElementDidChange` (`EventHandler.cpp:3158-3175`)](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/EventHandler.cpp#L3158-L3175) → sets `m_capturingMouseEventsElement` | **Works reliably** across same-origin & Site-Isolated `RemoteFrame`s (`EventHandler.cpp:2516, 2729` bypasses `subframeForHitTestResult`) | Capture only engages on the next `ProcessPendingPointerCapture` (`pointermove` after `setPointerCapture`); fails if `pointerLockController().isLocked()` (`PointerCaptureController.cpp:92-95`). |

> **Subtle Caveat:** Calling `setPointerCapture` suppresses native `pointerover`/`pointerenter`/`pointerout`/`pointerleave` hit-testing on elements underneath the pointer during the drag (all pointer events target the capturing element). If you need drop-zone hover detection across same-origin elements while dragging over iframes, either keep capture and use `deepElementFromPoint(ev.clientX, ev.clientY)` (§28.1.4), OR combine uncaptured dragging with the fallback iframe shield below.

#### Solution 2 (Fallback): The `iframe` Pointer-Events Shield Technique

For legacy `MouseEvent` drag implementations, uncaptured drags (e.g., split-pane resizers that rely on CSS `:hover` or drop-zone `pointerenter`), or when the capturing element might be detached mid-drag, toggle a CSS class on `document.documentElement` during the active drag session:

```css
/* Applied only while a drag session is active; ALWAYS remove on pointerup/pointercancel/blur/visibilitychange! */
html.is-dragging iframe,
html.is-dragging object,
html.is-dragging embed {
  pointer-events: none !important;
}
```

- **When `<iframe>`s live inside open/closed Shadow DOMs:** A global `html.is-dragging iframe` selector **cannot pierce Shadow DOM**! In component architectures, instead mount a transient full-viewport transparent overlay (`position: fixed; inset: 0; z-index: 2147483647; cursor: col-resize; background: transparent;`) — or render it in the Top Layer via a `popover="manual"` transparent shield — for the exact duration of the drag, guaranteeing coverage over shadow-nested iframes as well.

---

### 28.2.3 Touch Sequences, `sandbox`, `allow`, and `touch-action` Across `<iframe>` Boundaries

1. **Touch Events Starting Inside Child `<iframe>` vs. Parent Frame (Implicit Frame Latching):**
   - Unlike uncaptured mouse drags, **touch sequences never suffer the `<iframe>` black-hole problem mid-drag!**
   - In Chromium [`RenderWidgetHostInputEventRouter::DispatchTouchEvent` (`render_widget_host_input_event_router.cc:985-1079`)](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/components/input/render_widget_host_input_event_router.cc#L985-L1079):
     > *"Only the event that starts a touch sequence is hit tested. The rest of the sequence is routed to `|touch_target_|`."*
   - When the first finger (`IsTouchSequenceStart()`) touches down inside the **parent frame**, `touch_target_` latches to the parent `RenderWidgetHostViewInput` until **all** fingers lift (`IsTouchSequenceEnd()`, `lines 1076-1078`). Even if that finger — or a **second** multi-touch finger! — moves or lands over a child OOPIF, all `touchmove`/`touchend`/`pointermove`/`pointerup` events stay routed to the parent frame!
   - Conversely, if the first finger touches down inside a **child `<iframe>`**, `touch_target_` latches to the child frame for the entire multi-touch sequence (preventing the parent document from observing those touch coordinates at all — an intentional cross-origin security isolation boundary).
   - **Browser-Side Security Discard (Clickjacking Protection, cross-ref §10):** In Blink [`event_handler.cc:967-971`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/input/event_handler.cc#L967-L971), if a cross-origin `<iframe>` recently moved/resized just before input (`ShouldDiscardEventTargetingFrame`), Chromium silently discards `mousedown`/`touchstart` and synthesizes `pointercancel` + `touchcancel` (with zeroed coordinates!).

2. **`<iframe sandbox>` and `allow` (Permissions Policy) Gesture Interactions:**
   - **`sandbox` ([`whatwg/html@1c556c5897`, `source:36362, 97858`](https://github.com/whatwg/html/blob/1c556c5897b7448c6dd1b9adc20305547168499a/source#L36362)):**
     - Without `allow-scripts`: no JS gesture handlers run at all.
     - Without **`allow-pointer-lock`**: `element.requestPointerLock()` rejects with `SecurityError` (affects 3D viewport / infinite-drag controls inside embedded sandboxes).
     - Without `allow-same-origin`: opaque origin forces OOPIF isolation (same cross-origin capture/DOM rules as third-party embeds).
     - Without `allow-modals`: `alert()`/`confirm()`/`prompt()` are blocked (note: `<dialog>.showModal()` is **still allowed** even without `allow-modals`).
     - Without `allow-top-navigation-by-user-activation`: tap-activated top-level navigations are blocked.
   - **`allow` Permissions Policy ([`html:36519-36547`](https://github.com/whatwg/html/blob/1c556c5897b7448c6dd1b9adc20305547168499a/source#L36519-L36547)):**
     - Cross-origin iframes require explicit `allow="fullscreen"`, `allow="accelerometer; gyroscope"` (for tilt/shake gestures), or `allow="xr-spatial-tracking"` to access gesture-adjacent platform APIs.

3. **Why `touch-action` NEVER Cascades Across `<iframe>` Boundaries (Cross-Ref §10–§13):**
   - W3C Pointer Events Level 4 ([`w3c/pointerevents@7affe62fa4`, `index.html:1480`](https://github.com/w3c/pointerevents/blob/7affe62fa4332543f8b13c56292104e4e9dfa517/index.html#L1480), [`w3c/pointerevents#334`](https://github.com/w3c/pointerevents/pull/334)) explicitly states:
     > *"`touch-action` does not apply/cascade through to embedded browsing contexts."*
   - **Engine-Specific Nuances (see §10, §11, §12, §13 for full source walkthroughs):**
     - **Blink (`style_adjuster.cc:166-183, 1005-1013, 1048-1054`, §10):** `HTMLFrameOwnerElement` pushes `InheritedEffectiveTouchAction` into the child `LocalFrame`/`RemoteFrame`, **but** the child document's `<html>` strips parent pan restrictions (re-ORing `kPan | kInternalPanXScrolls`) and retains **only** zoom restrictions (`kPinchZoom`, `kDoubleTapZoom`). Thus setting `touch-action: none` on `<iframe style="touch-action: none">` blocks pinch-zoom inside the iframe in Chrome, **but the iframe still pans itself** unless the iframe's own document sets `touch-action`!
     - **Gecko / Fission (`WRHitTester.cpp:73-260`, `TouchActionHelper.cpp`, §12):** `WRHitTester::GetAPZCAtPoint()` hit-tests the unified compositor-side WebRender scene spanning all Fission pipelines (`result.mLayersId`), while content-process `TouchActionHelper` stops at `BrowserChild`'s root frame and never walks into a cross-process parent document.
     - **WebKit (§11) & CSS Scrolling (§13):** Same rule — panning control inside an `<iframe>` MUST be declared inside the iframe's own document (`touch-action` + `overscroll-behavior`), never solely on the host `<iframe>` element.

---

## 28.3 Top Layer (`<dialog>.showModal()`, `[popover]`, `::backdrop`, `inert`)

Elements promoted to the **Document Top Layer** (modal `<dialog>`, open `[popover]`, and Fullscreen elements) render above every `z-index` stacking context, escape ancestor `overflow: hidden`/`clip` and CSS `transform` containment, and introduce dedicated pointer-interaction state machines in the HTML Living Standard.

### 28.3.1 Modal `<dialog>.showModal()`, `inert` Subtrees, `::backdrop` & `CloseWatcher`

Inspecting the exact **`show a modal dialog`** algorithm in WHATWG HTML ([`whatwg/html@1c556c5897`, `source:67832-67909`](https://github.com/whatwg/html/blob/1c556c5897b7448c6dd1b9adc20305547168499a/source#L67832-L67909)) reveals four critical gesture-engine consequences:

1. **Immediate `inert` Marking of All Outside DOM (`source:67880-67890, 86830-86857`):**
   - `showModal()` fires a cancelable `beforetoggle` event (`lines 67853-67859`), adds `open`, sets `is modal = true`, adds `<dialog>` to the top layer (`lines 67892-67894`), hides unrelated open popovers (`lines 67901-67905`), and sets the document **`blocked by a modal dialog`** (`line 67881`):
     > *"While `document` is so blocked, every node that is connected to `document`, with the exception of the `subject` element and its flat tree descendants, must become **inert**."* (`source:86832-86835`)
   - Note that a modal `<dialog>` **escapes ancestor `inert`** (`source:86839-86843`) — if a parent wrapper has `[inert]` and a descendant `<dialog>` calls `showModal()`, the dialog itself is interactive unless `[inert]` is set directly on `<dialog>`!
   - **Mid-Gesture Opening Hazard:** If a timer, async response, or keyboard shortcut calls `dialog.showModal()` while a user is mid-drag on an underlying canvas/slider:
     - All outside elements immediately become `inert` (blocking new hit-tests and resetting focus to the viewport / dialog focusing steps, `note-dialog-plus-focus-fixup`, `lines 67884-67889`).
     - Per W3C Pointer Events Level 4 (`index.html:582`), opening a *UA* modal dialog triggers `suppress a pointer event stream`, **but calling HTML `dialog.showModal()` does NOT consistently synthesize `pointercancel` across browsers for an already-captured outside pointer**! Always listen for `beforetoggle`/`toggle` (or wrap modal open triggers) and abort any active outside gesture recognizers cleanly.
   - **WebKit `:focus-within` Top-Layer Cut-Off:** In WebKit [`Source/WebCore/dom/Element.cpp:1160-1164`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/dom/Element.cpp#L1160-L1164), `:focus-within` stops propagating outward once it hits `element->isInTopLayer()`.

2. **Clicking `::backdrop` Targets `<dialog>` Itself (Bounding-Box Hit-Check!):**
   - Because `::backdrop` is a CSS pseudo-element originating on `<dialog>`, pointer events hitting the dimmed backdrop report **`ev.target === dialog`**!
   - Therefore, naive click-outside checks like `if (!dialog.contains(ev.target))` **NEVER trigger on `::backdrop` clicks**, while naive `if (ev.target === dialog)` falsely triggers when clicking `<dialog>`'s own padding!
   - WHATWG HTML's **`nearest clicked dialog`** algorithm ([`source:68340-68375`](https://github.com/whatwg/html/blob/1c556c5897b7448c6dd1b9adc20305547168499a/source#L68340-L68375), mirrored in Blink [`html_dialog_element.cc:282-304`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/html/html_dialog_element.cc#L282-L304)) explicitly resolves this via a **bounding-box test** (`clientX`/`clientY` outside `<dialog>`'s border box → returns `null`).
   - **Native Declarative Solution (`closedby` attribute, HTML Living Standard `source:68270-68322`):** Setting `<dialog closedby="any">` enables built-in light-dismiss on backdrop click using the exact `dialog pointerdown target` drag-safe algorithm (see §28.3.2); `closedby="closerequest"` (default for `showModal()`) responds only to close requests (Escape / Android Back); `closedby="none"` disables both.
   - **Manual Backdrop-Dismiss Pattern (for older browsers / custom animations — drag-safe!):**
     ```ts
     let pointerDownOnBackdrop = false;

     function isOutsideDialogBox(dialog: HTMLDialogElement, ev: PointerEvent): boolean {
       const r = dialog.getBoundingClientRect();
       return (
         ev.clientX < r.left || ev.clientX > r.right ||
         ev.clientY < r.top  || ev.clientY > r.bottom
       );
     }

     dialog.addEventListener('pointerdown', (ev) => {
       pointerDownOnBackdrop = ev.target === dialog && isOutsideDialogBox(dialog, ev);
     });

     dialog.addEventListener('pointerup', (ev) => {
       if (pointerDownOnBackdrop && ev.target === dialog && isOutsideDialogBox(dialog, ev)) {
         dialog.close('backdrop');
       }
       pointerDownOnBackdrop = false;
     });

     dialog.addEventListener('pointercancel', () => {
       pointerDownOnBackdrop = false;
     });
     ```

3. **Escape, Android Back Gesture & `CloseWatcher` API (`source:67912-67947`):**
   - Every open modal `<dialog>` (and auto/hint `[popover]`) establishes a **`CloseWatcher`** (`set the dialog close watcher`, `source:67912-67947`, Blink [`html_dialog_element.cc:517-565`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/html/html_dialog_element.cc#L517-L565)).
   - Platform **close requests** — desktop `Escape`, **Android hardware/edge-swipe Back gesture**, and iOS VoiceOver two-finger Z-scrub — invoke the topmost active `CloseWatcher`, firing a cancelable `cancel` event (subject to user-activation abuse throttling when multiple unactivated watchers are nested) followed by `close`.
   - **Direct `new CloseWatcher()` Browser Support (Dec 2026):** Shipped in **Chrome/Edge 126+** (desktop & Android), **Firefox 149+** (desktop & Android, March 2026); **Safari / Safari on iOS** remains preview-only (Safari Technology Preview / iOS 27.3 preview). Always feature-detect `typeof CloseWatcher === 'function'` and fall back to `keydown` (`Escape`) for custom non-`<dialog>` overlays (bottom sheets, gesture drawers).

---

### 28.3.2 Popover API (`auto` / `hint` / `manual`) & Exact Light-Dismiss Algorithm

The HTML Popover API defines three attribute states ([`whatwg/html@1c556c5897`](https://github.com/whatwg/html/blob/1c556c5897b7448c6dd1b9adc20305547168499a/source), §6.12):

| State | Closes Other Open Popovers? | Light-Dismiss on Outside Pointer? | Responds to Close Requests (`Esc` / Android Back)? | Browser Support (Dec 2026) |
| --- | --- | :---: | :---: | --- |
| **`popover="auto"`** (or bare `popover`) | Closes other `auto` & `hint` popovers (except ancestor popovers in DOM/invoker hierarchy) | **Yes** | **Yes** | **Baseline Widely Available** (Chrome 114+, Firefox 125+, Safari 17+; *iOS Safari tap light-dismiss fixed in **iOS 18.3**!*). |
| **`popover="hint"`** | Closes other `hint` popovers only; **leaves open `auto` popovers open** (designed for tooltips inside menus) | **Yes** | **Yes** | **Chrome/Edge 151+** (revised spec; initial earlier prototype in 133), **Firefox 153+** (Jul 2026), **Safari 27.3 preview / not yet stable** (unsupported engines coerce invalid value default → **`"manual"`**!). |
| **`popover="manual"`** (also invalid-value default!) | **No** (multiple manual popovers can coexist) | **No** | **No** | **Baseline Widely Available** (Chrome 114+, Firefox 125+, Safari 17+). |

#### Exact HTML Living Standard `light dismiss open popovers` Algorithm

In [`whatwg/html@1c556c5897`, `source:94928-95008`](https://github.com/whatwg/html/blob/1c556c5897b7448c6dd1b9adc20305547168499a/source#L94928-L95008), light dismiss is deliberately split across **`pointerdown`** and **`pointerup`** (citing WCAG 2.1 SC 2.5.2 Pointer Cancellation in Blink `html_element.cc:3443-3452`!):

```text
light dismiss open popovers(PointerEvent event)  [html/source:94928-94968]:
  1. Assert: event.isTrusted is true.
  2. Let target = event.target; document = target's node document.
  3. If topmost auto or hint popover(document) is null, return.
  4. If event.type === "pointerdown":
       document.[[popover pointerdown target]] = topmost clicked popover(target)
       return
  5. If event.type === "pointerup":
       a. Let ancestor = topmost clicked popover(target)
       b. Let sameTarget = (ancestor === document.[[popover pointerdown target]])
       c. Set document.[[popover pointerdown target]] = null
       d. If sameTarget is false, return.        // <--- STRICT IDENTITY CHECK!
       e. Run hide popovers until(document, ancestor, focusPreviousElement=false, fireEvents=true).
```

Where `topmost clicked popover(node)` (`source:94971-95008`) takes the higher stack position between:
1. `nearest inclusive open popover(node)` (walking `parent in the flat tree` across Shadow DOM slots!), and
2. `nearest inclusive target popover(node)` (walking `popovertarget` / invoker elements!).

#### Critical Verification: Strict Identity (`sameTarget`), NOT Lowest Common Ancestor!

Notice step 5b–5d: the spec does **NOT** compute a lowest common ancestor between `pointerdown` and `pointerup` — it checks **strict object identity** (`ancestor === popover pointerdown target`)! Trace every gesture scenario:

| User Gesture Scenario (with Open Auto Popover `P1`, Optional Nested Child Popover `P2`) | `popover pointerdown target` (`pointerdown`) | `ancestor` (`pointerup`) | `sameTarget` | Outcome |
| --- | --- | --- | :---: | --- |
| **Tap/click outside** (`body` → `body`) | `null` | `null` | `true` | `hide popovers until(null)` → **Closes `P2` and `P1`** |
| **Drag starting inside `P1`, releasing outside on `body`** (e.g., slider thumb drag, text selection, swipe-to-dismiss gesture!) | `P1` | `null` | **`false`** | **Returns early — `P1` stays OPEN!** *(Eliminates the #1 bug of legacy `click`-outside libraries that closed dropdowns whenever dragging a slider or selecting text overshot the popover edge!)* |
| **Drag starting outside on `body`, releasing inside `P1`** | `null` | `P1` | **`false`** | **Returns early — `P1` stays OPEN!** |
| **Tap inside `P1` (outside nested child `P2`)** | `P1` | `P1` | `true` | `hide popovers until(P1)` → **Closes `P2`, keeps `P1` OPEN!** |
| **Drag starting inside nested `P2`, releasing inside parent `P1`** | `P2` | `P1` | **`false`** | **Returns early — BOTH `P2` and `P1` stay OPEN!** |
| **Drag inside `P1` WITH `el.setPointerCapture(pointerId)` releasing outside** | `P1` | `P1` *(retargeted to capturing `el`!)* | `true` | `hide popovers until(P1)` → **Keeps `P1` OPEN** (note: *would* close a child `P2` if `P2` was open above `P1`!) |
| **Drag outside on `body` WITH `bodyEl.setPointerCapture(pointerId)` releasing over `P1`** | `null` | `null` *(retargeted to `bodyEl`!)* | `true` | **`hide popovers until(null)` → Closes `P1`!** |
| **`pointercancel` mid-gesture** (e.g., touch scroll takeover) | `P1` or `null` | *(no `pointerup`)* | N/A | **Does NOT dismiss!** *(Warning: `popover pointerdown target` is not cleared by `pointercancel` in the spec — overwritten on next `pointerdown`.)* |

#### Three Real-World Light-Dismiss Engine Traps & Chromium's 2026 `LightDismissFromClick` Shift

1. **Touch-Scroll False Light-Dismiss (`crbug.com/408010435`) & Blink's `LightDismissFromClick` (`status: "stable"`, Aug 2026):**
   - When a page had **no** `pointerdown` event listener, Chromium's input optimization skipped `pointerdown` dispatch during a touch scroll, causing subsequent touch-up light-dismiss checks to compare `null === null` and **close open popovers whenever the user scrolled the page** ([`crbug.com/408010435`](https://issues.chromium.org/issues/408010435), [`w3c/pointerevents#542`](https://github.com/w3c/pointerevents/issues/542))!
   - To fix both touch scrolling AND `contextmenu` premature dismissal, Chromium shipped **`LightDismissFromClick`** (`status: "stable"` in [`runtime_enabled_features.json5:4610-4613`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/platform/runtime_enabled_features.json5#L4610-L4613)): inside [`MouseEventManager` (`mouse_event_manager.cc:294-304`)](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/input/mouse_event_manager.cc#L294-L304), Blink now runs [`HTMLElement::HandlePopoverLightDismissForClick` (`html_element.cc:3465-3477`)](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/html/html_element.cc#L3465-L3477) and [`HTMLDialogElement::HandleDialogLightDismissForClick` (`html_dialog_element.cc:362-380`)](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/html/html_dialog_element.cc#L362-L380) **right before dispatching `click`**, comparing `FindTopmostRelatedPopover(pointer_down_target)` against `FindTopmostRelatedPopover(pointer_up_target)`!
   - **Cross-Engine Timing Divergence:** In **Chrome (with `LightDismissFromClick`)**, popover light-dismiss runs just before `click` (after `pointerup` + `mouseup`), whereas in **Safari** ([`PointerCaptureController.cpp:641`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/PointerCaptureController.cpp#L641), [`Document.cpp:12004-12031`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/dom/Document.cpp#L12004-L12031)) and **Firefox** ([`EventStateManager.cpp:1619-1673`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/events/EventStateManager.cpp#L1619-L1673)), light-dismiss still runs on **`pointerup`**! Never assume a `pointerup` listener runs before or after `beforetoggle`/`toggle` across engines.

2. **`contextmenu` Opening a `popover="auto"` Immediately Self-Dismisses on macOS/Linux ([`whatwg/html#10905`](https://github.com/whatwg/html/issues/10905)):**
   - On macOS and Linux, right-clicking fires `contextmenu` **between `pointerdown` and `pointerup`** (whereas Windows fires `contextmenu` *after* `pointerup`).
   - On engines running pointerup-based light dismiss (Firefox, Safari, older Chrome): right-`pointerdown` sees no open popover (`target = null`), `contextmenu` calls `popover.showPopover()`, and then releasing the right mouse button fires `pointerup` outside the popover (`ancestor = null === null`) → **immediately light-dismissing the context menu**!
   - **Clean Workaround:** If `ev.buttons !== 0` inside `contextmenu`, call `popover.setPointerCapture(ev.pointerId)` so the pending `pointerup` retargets to `popover` (`ancestor = popover !== null`), preventing immediate light-dismiss without losing `popover="auto"` ergonomics!

3. **`preventDefault()` Does NOT Cancel Popover Light-Dismiss (Except Gecko `<dialog>`!):**
   - Calling `pointerdown.preventDefault()` or `pointerup.preventDefault()` does **not** suppress `light dismiss open popovers` in Blink (`html_element.cc:3433-3436` runs before dispatch!), WebKit (`PointerCaptureController.cpp:641`), or Gecko (`EventStateManager.cpp:1625` ignores `mDefaultPrevented`).
   - **Gecko `<dialog>` Asymmetry:** In Gecko [`EventStateManager::LightDismissOpenDialogs` (`EventStateManager.cpp:1686`)](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/events/EventStateManager.cpp#L1686), Firefox explicitly checks `if (aEvent->mFlags.mDefaultPrevented) return;`, so canceling `pointerdown`/`pointerup` *does* block `<dialog closedby="any">` light dismiss in Firefox but NOT in Chrome or Safari.

---

## 28.4 Focus, Blur, `:focus-visible`, `tabindex` & Virtual Keyboard Interactions

### 28.4.1 Exact Cross-Engine Focus/Blur Event Ordering (Desktop Pointer vs. Mobile Touch)

#### Scenario A: Desktop Mouse / Pen Clicking Focusable Element `B` While `A` (`<input>`) Is Focused

Verified verbatim across WHATWG HTML (`focus update steps`, [`source:88523-88567`](https://github.com/whatwg/html/blob/1c556c5897b7448c6dd1b9adc20305547168499a/source#L88523-L88567)) and Blink [`EventHandler::HandleMousePressEvent` (`event_handler.cc:1010-1070`)](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/input/event_handler.cc#L1010-L1070) → [`Document::SetFocusedElement` (`document.cc:6130-6235`)](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/dom/document.cc#L6130-L6235):

```text
1. pointerdown       on B   (bubbles: true,  composed: true, cancelable: true)
2. mousedown         on B   (bubbles: true,  composed: true, cancelable: true)  [suppressed if #1 preventDefault()]
   ── Default action of mousedown (skipped if #1 OR #2 called preventDefault()!) ──
3. blur              on A   (bubbles: false, composed: true, relatedTarget: B)  [document.activeElement is now body/null]
4. focusout          on A   (bubbles: true,  composed: true, relatedTarget: B)
5. focus             on B   (bubbles: false, composed: true, relatedTarget: A)  [document.activeElement is now B]
6. focusin           on B   (bubbles: true,  composed: true, relatedTarget: A)
   ── Later, on button release ──
7. pointerup         on B
8. mouseup           on B   [suppressed if #1 preventDefault()]
9. click             on B   [NOTE: pointerdown.preventDefault() does NOT suppress click!]
```

- **Tapping/clicking a NON-focusable element `C` while `<input> A` is focused:** Steps 3–4 fire `blur` and `focusout` on `A` with **`relatedTarget: null`**, `document.activeElement` resets to `document.body`, and steps 5–6 do **not** fire.
- **Note on `relatedTarget` across Shadow DOM:** `blur`/`focusout`/`focus`/`focusin` are `composed: true`, and `relatedTarget` is retargeted via `dom.bs:1392` so external listeners see the shadow host instead of internal shadow nodes.

#### Scenario B: Mobile Touch — Tapping to Focus vs. Tapping to Scroll (Deferred Focus!)

On mobile browsers (Chrome Android, Safari iOS, Firefox Android), **`touchstart` / `pointerdown` NEVER immediately moves focus or opens the virtual keyboard** — otherwise simply resting a finger on an `<input>` to begin scrolling the page would summon the OSK and blur the current field!

Verified in Blink [`GestureManager::HandleGestureTap` (`gesture_manager.cc:306-345`)](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/input/gesture_manager.cc#L306-L345):

```text
Mobile Touch Tap (no scroll):
  touchstart → pointerdown → touchend → pointerup → [UA confirms GestureTap]
  → compat mousedown → HandleMouseFocus() (blur → focusout → focus → focusin + OSK!) → compat mouseup → click

Mobile Touch Scroll (finger moves past touch slop):
  touchstart → pointerdown → touchmove → pointercancel → (compositor scrolls!)
  → kGestureTap is NEVER emitted → focus stays intact & OSK never opens or thrashes!
```

And critically, look at `gesture_manager.cc:327-338`: if `pointerdown.preventDefault()` (or `touchstart.preventDefault()`) sets `suppress_mouse_events_from_gestures_ = true`, Blink skips **both** synthetic `mousedown` AND `HandleMouseFocus()` — preventing focus shift and OSK display even on a clean tap!

---

### 28.4.2 Critical Cross-Browser Focus Divergences (Safari `Bug 22261` & iOS 26 `Bug 316402`)

| Interaction / Element | Chrome / Edge (Desktop & Android) | Firefox (Desktop & Android) | Safari macOS | Safari iOS / iPadOS |
| --- | --- | --- | --- | --- |
| **Click/tap `<button>`, `<input type="checkbox\|radio\|range\|file">`, `<a href>`** | Focuses control (`blur` old → `focus` control) | Focuses control (macOS matches Chrome since FF 88+ for buttons/controls in web compat, except macOS system-pref caveats) | **DOES NOT FOCUS control!** Blurs old `<input>` to `document.body` ([`webkit.org/b/22261`](https://bugs.webkit.org/show_bug.cgi?id=22261), [`webkit.org/b/229895`](https://bugs.webkit.org/show_bug.cgi?id=229895), [`webkit.org/b/299087`](https://bugs.webkit.org/show_bug.cgi?id=299087)) | **DOES NOT FOCUS control!** Blurs old `<input>` to `document.body` (`HTMLFormControlElement::isMouseFocusable()`) |
| **Click/tap `<button tabindex="0">` (explicit `tabindex`)** | Focuses control | Focuses control | **Focuses control** (`tabIndexSetExplicitly()` returns `true`!) | **Focuses control** |
| **`mousedown.preventDefault()` on focusable element** | Suppresses focus shift & blur | Suppresses focus shift & blur | Suppresses focus shift & blur | Suppresses focus shift on compat `mousedown` (except synthetic iOS edge cases) |
| **`pointerdown.preventDefault()` on focusable element / `[tabindex]`** | Suppresses compat `mousedown` **and focus shift** (`event_handler.cc:1046`, `gesture_manager.cc:327`) | Suppresses compat `mousedown` **and focus shift** | Suppresses compat `mousedown` & focus shift | **BROKEN on iOS 26 for `[tabindex]`!** ([`webkit.org/b/316402`](https://bugs.webkit.org/show_bug.cgi?id=316402), **OPEN/NEW**, June 2026): `pointerdown.preventDefault()` fails to prevent focus moving to elements with `tabindex`! |

The exact root cause of Safari's 18-year non-text form control focus divergence lives in [`Source/WebCore/html/HTMLFormControlElement.cpp:229-240`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/html/HTMLFormControlElement.cpp#L229-L240):

```cpp
// Source/WebCore/html/HTMLFormControlElement.cpp:229-240
bool HTMLFormControlElement::isMouseFocusable() const
{
#if (PLATFORM(GTK) || PLATFORM(WPE))
    return HTMLElement::isMouseFocusable();
#else
    if (!!tabIndexSetExplicitly() || protect(document())->quirks().needsFormControlToBeMouseFocusable())
        return HTMLElement::isMouseFocusable();
    return false;
#endif
}
```

**Why this breaks custom gesture widgets & focus-managed popups on Safari:**
- If your custom slider wraps `<input type="range">` or toolbar buttons and tracks `focusin`/`focusout` on a container to keep a popup/inspector open, tapping a `<button>` inside the container on Safari blurs the previous element to `document.body` (with `relatedTarget: null`!), **closing your toolbar**!
- **Workarounds:**
  1. For Safari `Bug 22261`: either explicitly call `el.focus({ preventScroll: true })` inside `click` when focus continuity is required, OR add explicit `tabindex="-1"`/`tabindex="0"` when testing `relatedTarget` in `focusout`.
  2. For iOS 26 Safari `Bug 316402`: never rely *solely* on `pointerdown.preventDefault()` to keep focus out of `[tabindex]` gesture handles — also prevent default on `mousedown` (for desktop/compat) and `touchstart` (with `{ passive: false }` **only** on non-scrollable gesture handles like toolbar buttons, never on scrollable containers!).

---

### 28.4.3 `element.focus({ preventScroll: true })` & `:focus-visible` Heuristics

1. **`focus({ preventScroll: true })` (`whatwg/html@1c556c5897`, `source:88854, 89023-89045`):**
   - Plain `element.focus()` scrolls the focused element to the **center** of every scrollable ancestor (`scroll a target into view` with `"auto"`, `"center"`, `"center"`, `source:89039-89043`).
   - Calling plain `focus()` mid-gesture (e.g., when grabbing a tall canvas, drag handle, or off-center modal) causes an **abrupt viewport jump** that invalidates cached pointer start coordinates and injects a massive false velocity spike!
   - Always pass **`element.focus({ preventScroll: true })`** during gesture start/end (Baseline Widely Available across Chrome 64+, Firefox 68+, Safari 15.4+ / iOS 15.4+).

2. **`:focus-visible` Heuristics Across Touch, Mouse, Keyboard & Script (CSS Selectors 4, [`selectors-4/Overview.bs:3089-3145`](https://github.com/w3c/csswg-drafts/blob/35ceacb13fbcfd73d313e9db364bd254e9d8f7ef/selectors-4/Overview.bs#L3089-L3145)):**
   - **Rule 1 (Text/Editable Controls ALWAYS Match `:focus-visible`):** Tapping or clicking `<input type="text">` (or other text-accepting `<input>`), `<textarea>`, or `[contenteditable]` **ALWAYS** matches `:focus-visible` even via mouse or touch!
     - **Gecko** ([`dom/base/nsFocusManager.cpp:1518-1528`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/base/nsFocusManager.cpp#L1518-L1528)): `textarea`, `IsEditable()`, or `input->IsSingleLineTextControl()`.
     - **WebKit** ([`Source/WebCore/dom/Element.cpp:1141-1144`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/dom/Element.cpp#L1141-L1144)): `isTextField() || isContentEditable() || is<HTMLSelectElement>(element)` *(WebKit uniquely includes `<select>`!)*.
   - **Rule 2 (Non-Text Controls on Pointer/Touch Do NOT Match `:focus-visible`):** Tapping or clicking a `<button>` or `[tabindex="0"]` gesture canvas does **NOT** match `:focus-visible` (`nsFocusManager.cpp:1541-1547`: `CAUSE_MOUSE`/`CAUSE_TOUCH`/`CAUSE_LONGPRESS` return `false`; Blink `element.cc:9014-9016` calls `SetHadKeyboardEvent(false)`).
     - Note WebKit's special workaround for `Bug 22261` in [`EventHandler.cpp:3603-3615`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/EventHandler.cpp#L3603-L3615) ([`webkit.org/b/236782`](https://bugs.webkit.org/show_bug.cgi?id=236782)): clicking a non-mouse-focusable form control still calls `document->setLatestFocusTrigger(FocusTrigger::Click)` so subsequent programmatic `.focus()` doesn't falsely show a keyboard focus ring!
   - **Rule 3 (Keyboard Navigation & Scripted Focus Transfer):** Tabbing or pressing non-shortcut keys sets `:focus-visible` (`CAUSE_KEY`), AND calling `el.focus()` from script **inherits** the previous modality (if the user was previously keyboard-navigating, `el.focus()` shows `:focus-visible`; if previously tapping/clicking, it hides `:focus-visible`). Note: `el.focus({ focusVisible: true })` (HTML `source:89033-89037`) is currently shipped in Firefox (`nsFocusManager.cpp:4139`) and gated/non-Baseline elsewhere — do not rely on `focusVisible: false` to hide rings; style with `:focus-visible` in CSS instead.

---

### 28.4.4 `inputmode`, `enterkeyhint`, `virtualkeyboardpolicy="manual"` & Preventing OSK Resize Thrash

When building rich-text editors, spreadsheets, mobile drawing tools, or custom numeric keypads, tapping a floating formatting toolbar or gesture handle while an `<input>`/`[contenteditable]` is focused can accidentally blur the input, **dismissing the On-Screen Keyboard (OSK)**, triggering a `visualViewport` resize jump, and causing the user to lose their caret!

| Platform Primitive | Values & Spec Reference | Support (Dec 2026) | Gesture / OSK Engineering Use Case |
| --- | --- | --- | --- |
| **`inputmode`** | `none`, `text`, `tel`, `url`, `email`, `numeric`, `decimal`, `search` ([`html:90492-90560`](https://github.com/whatwg/html/blob/1c556c5897b7448c6dd1b9adc20305547168499a/source#L90492-L90560)) | **Baseline Widely Available** (Chrome Android, Safari iOS, Firefox Android) | **`inputmode="none"`** suppresses the OS virtual keyboard entirely while keeping the `<input>`/`[contenteditable]` focused for custom on-screen keypads, scrubbers, or Bluetooth keyboards! |
| **`enterkeyhint`** | `enter`, `done`, `go`, `next`, `previous`, `search`, `send` ([`html:90578-90630`](https://github.com/whatwg/html/blob/1c556c5897b7448c6dd1b9adc20305547168499a/source#L90578-L90630)) | **Baseline Widely Available** | Sets OSK action key glyph/label without affecting gesture focus. |
| **`virtualkeyboardpolicy="manual"` + `navigator.virtualKeyboard`** | `auto` \| `manual`; `overlaysContent = true`, `.show()`, `.hide()`, `geometrychange`, CSS `env(keyboard-inset-height)` (W3C VirtualKeyboard API) | **Chromium only** (Chrome/Edge Android 94+, ChromeOS, Windows touch); **NOT supported** in Safari iOS or Firefox! | Decouples `focus`/tap from OSK visibility on `[contenteditable]` (e.g., single-tap selects a spreadsheet cell for drag-fill without popping OSK; double-tap calls `navigator.virtualKeyboard.show()`); `overlaysContent = true` stops layout viewport resizing when OSK opens. |

#### Cross-Platform Recipe: Tapping a Custom Gesture Toolbar Without Dismissing the OSK

```ts
// Attach to custom toolbar buttons (e.g., Bold, Color Slider, Scrub Handle)
// that sit above the virtual keyboard while a <div contenteditable> or <input> is focused:
toolbarButton.addEventListener('pointerdown', (ev) => {
  // Desktop Chrome/Firefox/Safari + Chrome Android: suppresses compat mousedown -> suppresses HandleMouseFocus() -> keeps input focused & OSK open!
  ev.preventDefault();
});

toolbarButton.addEventListener('mousedown', (ev) => {
  // Defensive belt-and-suspenders for desktop browsers & iOS compat mouse fallback
  ev.preventDefault();
});

// Note for iOS Safari: avoid putting tabindex on toolbar buttons (hits WebKit Bug 316402 on iOS 26).
// For non-scrollable action buttons on iOS where OSK still blurs on touchend, calling
// touchstart.preventDefault() ({ passive: false }) keeps focus on the editor, then invoke the
// toolbar action manually on pointerup (because touchstart.preventDefault() suppresses click!).
```

---

## 28.5 HTML5 Drag-and-Drop (`draggable`, `dragstart`..`drop`) Full Lifecycle vs. Pointer Events

### 28.5.1 Full HTML5 DnD Lifecycle & Why It Destructively Collides with Pointer Gestures

WHATWG HTML's **drag-and-drop processing model** ([`whatwg/html@1c556c5897`, `source:92581-92980`](https://github.com/whatwg/html/blob/1c556c5897b7448c6dd1b9adc20305547168499a/source#L92581-L92980)) defines seven `DragEvent` types (all `bubbles: true, composed: true`):

```text
1. dragstart  (target: source node; cancelable: YES)
     └─ If NOT preventDefault()ed:
          • UA MUST run "suppress a pointer event stream" (html:92973-92975, PE L4:587-606)!
          • OS takes over the pointer into a modal native drag session!
          • ALL subsequent pointermove / mousemove / pointerup / mouseup STOP FIRING!
2. drag       (target: source node; cancelable: YES; fires periodically ~50–350 ms)
3. dragenter  (target: candidate drop target; cancelable: YES)
4. dragover   (target: candidate drop target; cancelable: YES)
     └─ MUST call event.preventDefault() inside dragover (and dragenter for legacy IE/Edge)
        to designate a valid drop target; otherwise drop will NEVER fire!
5. dragleave  (target: previous drop target; cancelable: NO)
6. drop       (target: current drop target; cancelable: YES; fires on release if dragover prevented)
7. dragend    (target: source node; cancelable: NO; fires after drop or Esc cancel)
```

**Why HTML5 DnD silently wrecks Pointer-Event gesture engines:**
1. **Default-draggable elements exist everywhere without `[draggable="true"]`:** Per [`html:92794-92803`](https://github.com/whatwg/html/blob/1c556c5897b7448c6dd1b9adc20305547168499a/source#L92794-L92803), **`<img src>`**, **`<a href>`**, and **any selected text range** have `draggable === true` by default! A user attempting to pan a carousel of linked product cards or drag an image on a canvas exceeds the OS drag hysteresis (`~3–5 px`), triggering native `dragstart`.
2. **OS drag takeover kills the active `PointerEvent` stream:** Once an unprevented `dragstart` launches the native OS drag session, the browser stops emitting `pointermove` and **`pointerup` never arrives**! Unless the browser cleanly suppresses the pointer stream *and* the library handles `pointercancel`, the gesture engine remains stuck in an active-pointer leak forever.
3. **Hostile visual & UX overrides:** Native DnD takes over the OS cursor (`cursor: grabbing` is ignored; only `copy`/`move`/`link`/`none` badges render), draws a translucent bitmap ghost image with no 60–120 Hz spring physics, and on desktop macOS/Windows can block JS/rAF frames during modal OS drag loops.

---

### 28.5.2 Cross-Engine HTML5 DnD × Pointer Event Collision Matrix

Live source inspection across Blink, Gecko, and WebKit (plus [`w3c/pointerevents#555`](https://github.com/w3c/pointerevents/issues/555), [`crbug.com/452372355`](https://issues.chromium.org/issues/452372355), ChromeStatus [`6732314958757888`](https://chromestatus.com/feature/6732314958757888), [`Mozilla Bug 1994552`](https://bugzilla.mozilla.org/show_bug.cgi?id=1994552), and [`WebKit/standards-positions#598`](https://github.com/WebKit/standards-positions/issues/598)) exposes **dramatic cross-engine inconsistencies** when `dragstart` is NOT prevented:

| Engine & Platform | Exact Source / Tracking Bug | Trigger Mechanism | Events Fired After Unprevented `dragstart` | Pointer Stream Fate / Stuck-State Risk |
| --- | --- | --- | --- | --- |
| **Desktop Chrome `< 148`** | `pointer_event_manager.cc:476-490`, `mouse_event_manager.cc:1042-1054` (flag off) | Mouse move past OS drag hysteresis on `<a>`, `<img>`, selection, `[draggable="true"]` | `dragstart` → `pointercancel` → `lostpointercapture` *(**NO `pointerout` / `pointerleave`**; non-mouse gesture drags omitted!)* | **Partial suppression:** `:hover` and `pointerleave` state leak; touch-on-desktop drags left pointers dangling! |
| **Desktop Chrome `148+`** | **`SuppressPointerStreamAfterDrag`** (`status: "stable"`, [`runtime_enabled_features.json5:7306-7309`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/platform/runtime_enabled_features.json5#L7306-L7309), [`mouse_event_manager.cc:1030-1041`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/input/mouse_event_manager.cc#L1030-L1041), [`pointer_event_manager.cc:473-475`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/input/pointer_event_manager.cc#L473-L475), `crbug.com/452372355`, ChromeStatus `6732314958757888`) | Mouse, touch, or pen drag initiation | **Spec-compliant:** `dragstart` → **`pointercancel`** (zeroed coords!) → **`lostpointercapture`** → **`pointerout`** → **`pointerleave`** | **Clean termination** (first desktop browser to implement full PE L4 stream suppression!). |
| **Desktop Firefox (Windows/Linux)** | [`EventStateManager.cpp:3014-3028, 4333-4355`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/events/EventStateManager.cpp#L3014-L3028); [`Mozilla Bug 1994552`](https://bugzilla.mozilla.org/show_bug.cgi?id=1994552) | Mouse move `>= 5 px` (`IsEventOutsideDragThreshold`, `lines 2806-2810`); *Windows `WM_POINTER` pen disables DnD ([`PointerEventHandler.cpp:1542-1548`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/events/PointerEventHandler.cpp#L1542-L1548), `Bug 1692277`)* | `dragstart` → `pointercancel` → `lostpointercapture` → `pointerout`/`pointerleave` — **BUT `Bug 1994552` fires extraneous `pointerover`/`pointerenter` after `dragstart`** | Pointer canceled, though hover state can thrash (`Bug 1994552`). |
| **Desktop Firefox (macOS)** | [`EventStateManager.cpp:1295-1299, 3015-3027`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/events/EventStateManager.cpp#L1295-L1299) | Mouse move past threshold | `DoDefaultDragStart` can block in a nested AppKit drag loop, **delaying `MaybeDispatchPointerCancel` until AFTER the drag ends**! | Active pointer remains "live" in JS state for the entire duration of the drag unless cleaned up on `dragstart`! |
| **Desktop Safari (macOS)** | [`EventHandler.cpp:5149-5157`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/EventHandler.cpp#L5149-L5157); [`WebKit/standards-positions#598`](https://github.com/WebKit/standards-positions/issues/598) | Mouse move past drag hysteresis | `dragstart` → native AppKit drag starts; **`PointerCaptureController::cancelPointer()` is NOT called**! | **SILENT ORPHANING!** Neither `pointercancel` nor `pointerup` fires! Gesture library **permanently leaks** active pointer unless listening to `dragstart`. |
| **Mobile Safari (iOS / iPadOS 15+)** | [`WKDragDropController.mm:117, 171, 746-807`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebKit/UIProcess/ios/WKDragDropController.mm#L746-L807), [`WebPageIOS.mm:952-971`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebKit/WebProcess/WebPage/ios/WebPageIOS.mm#L952-L971) | **Long-press** (`_UIDragInteractionDefaultLiftDelay`) on `<a>`, `<img>`, selected text, or `[draggable="true"]` triggers native UIKit **`UIDragInteraction`** | Floating **lift preview** animates; `requestDragStart` fires `dragstart`; `_cancelLongPressGestureRecognizer` cancels competing touch recognizers, firing `touchcancel`/`pointercancel` (or dropping pointer stream!) | **Destroys custom `Press`/long-press-to-reorder gestures** on iOS 15+ unless suppressed with `-webkit-user-drag: none` + `-webkit-touch-callout: none` + `draggable="false"`! |
| **Mobile Chrome (Android)** | [`GestureManager::HandleGestureLongPress` (`gesture_manager.cc:489-554`)](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/input/gesture_manager.cc#L489-L554), [`MouseEventManager::HandleDragDropIfPossible` (`mouse_event_manager.cc:818-849`)](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/input/mouse_event_manager.cc#L818-L849), `TouchDragAndDrop` (`runtime_enabled_features.json5:7756-7761`) | **Long-press** (or short-press under `TouchDragOnShortPress`) on `[draggable="true"]`, `<a>`, `<img>`, or selected text | Synthesizes compatibility `MouseMove` (`DragAndDropToolType::kFinger`) → `dragstart` → Android OS drag + **`pointercancel` → `lostpointercapture` → `pointerout` → `pointerleave`** | Cancels active touch pointer stream cleanly, but hijacks custom long-press drags unless `dragstart` is prevented! |

---

### 28.5.3 Architectural Decision Guide: HTML5 DnD vs. Pointer Events

| Requirement / Capability | HTML5 Drag-and-Drop (`draggable`) | Custom Pointer Events (`setPointerCapture`) |
| --- | --- | --- |
| **OS file drop (`FileList` / desktop → browser)** | **Required** (only web API receiving OS file drops) | Cannot read OS drag payloads |
| **Cross-window / cross-tab / cross-app data transfer** | **Required** (`DataTransfer` bridges OS pasteboard) | Limited to single browsing context (`postMessage` needed for same-app tabs) |
| **In-app list / Kanban / grid reordering** | Poor (clunky bitmap ghost, broken scroll-edge auto-pan, inconsistent mobile long-press) | **Strongly Recommended** (60–120 Hz `transform`, spring physics, `moveBefore()` state preservation) |
| **Canvas drawing, sliders, splitters, map pan/pinch** | Unusable (no continuous sub-pixel coords, no multi-touch, no pressure/tilt) | **Required** (`getCoalescedEvents()`, multi-touch `pointerId`, `touch-action`) |
| **Mobile touch ergonomics** | Requires awkward ~500 ms long-press (`UIDragInteraction` / Android `GestureLongPress`); broken on Firefox Android | **Instant drag** with explicit drag handles (`touch-action: none`) or directional axis lock (`touch-action: pan-y`) |
| **Accessibility — WCAG 2.2 SC 2.5.7 (*Dragging Movements*, AA)** | Native DnD alone **FAILS** SC 2.5.7 (requires single-pointer non-dragging alternative!) | Pair pointer drag with single-tap Move Up/Down / keyboard Space+Arrow controls (full ARIA live-region announcements) |

---

### 28.5.4 Four-Layer Defense Against Native Drag Hijacking

Every custom pointer-gesture library MUST apply all four layers together:

```html
<!-- Layer 1 (HTML): Explicitly disable native drag on <a> and <img> inside gesture surfaces -->
<div class="gesture-carousel" style="touch-action: pan-y; user-select: none;">
  <a href="/item/42" draggable="false">
    <img src="/thumb.jpg" draggable="false" alt="Item 42" />
  </a>
</div>
```

```css
/* Layer 2 (CSS): Suppress WebKit/Blink native image/link drag & iOS long-press lift preview */
.gesture-surface,
.gesture-surface img,
.gesture-surface a {
  -webkit-user-drag: none;        /* Checked directly in Blink drag_controller.cc:1004 & WebKit DragController.cpp:839 */
  -webkit-touch-callout: none;    /* Suppresses iOS long-press link/image preview sheet */
  user-select: none;              /* Prevents selection-range drag initiation */
  -webkit-user-select: none;
}
```

```ts
// Layer 3 (JS Prevention): Cancel native dragstart while a custom gesture surface is pressed
gestureSurface.addEventListener('dragstart', (ev) => {
  if (gestureController.shouldSuppressNativeDrag(ev)) {
    ev.preventDefault();
  }
});

// Layer 4 (JS Fail-Safe Recovery): Treat ANY unprevented dragstart on window as pointer cancellation!
// Essential for Desktop Safari (WebKit/standards-positions#598), Chrome < 148, and macOS Firefox!
window.addEventListener('dragstart', (ev) => {
  if (!ev.defaultPrevented && gestureController.hasActivePointers()) {
    gestureController.cancelAllActivePointers('native-dragstart');
  }
}, { capture: false }); // Bubble phase guarantees target handlers had a chance to call preventDefault()!
```

---

## 28.6 Workaround Matrix & Regression Test Checklist

### 28.6.1 Cross-Engine Workaround Matrix

| ID | Boundary Hazard / Failure Mode | Root Cause (Verified Source / Spec) | Affected Engines | Production Workaround | Status | Test Tier |
| --- | --- | --- | --- | --- | --- | --- |
| **B1** | `ev.composedPath()` returns `[]` inside `Tap`/`Press` timer or `rAF` | WHATWG DOM `dom.bs:611, 1545-1547`; Blink `event.cc:371-382` clears `currentTarget` & `path` after sync dispatch | **All engines** | Snapshot `const path = ev.composedPath(); const realTarget = path[0] ?? ev.target;` **synchronously** inside the native listener | `Spec-mandated (permanent)` | `Unit` / `Playwright` |
| **B2** | Capture-phase `document` listener misses `pointerenter`/`pointerleave` inside Shadow DOM | Pointer Events L3/L4 `index.html:554` (`#461`), Blink `pointer_event_factory.cc:290-300` (`composed: false`) | **All engines** (Chrome 116+, Firefox, Safari) | Use `pointerover`/`pointerout` (`composed: true`) for document-level shadow delegation, or attach `pointerenter`/`pointerleave` directly inside the `ShadowRoot` | `Spec-mandated (permanent)` | `Playwright` / `WPT` |
| **B3** | Detached shadow capturing element never fires `lostpointercapture` on host/element (and WebKit drops 2nd multi-touch capture) | PE L4 `index.html:1622-1630` retargets to `document`; WebKit `PointerCaptureController.cpp:165-183` queues task & `return`s after 1st match (`webkit.org/b/221342`) | **All engines** (retarget); **WebKit** (async + multi-touch leak) | Always attach `lostpointercapture` fallback listener on `document` (not just the handle); use `Element.prototype.moveBefore()` when reordering to preserve capture; clean up on `pointerup`/`pointercancel` too | `Spec-mandated` / `Active bug (WebKit)` | `Playwright` / `WPT` |
| **B4** | `document.elementFromPoint()` stops at Shadow Host; naive recursion infinite-loops on host padding | Blink `tree_scope.cc:291-325` runs `Retarget(*element)`; `shadowRoot.elementFromPoint()` returns host on host border/padding | **All engines** | Use `deepElementFromPoint()` walking `el.shadowRoot.elementFromPoint(x, y)` with `visited` Set & `inner === el` break guard; closed shadows require component cooperation | `Spec-mandated (permanent)` | `Playwright` |
| **B5** | `touch-action: none` on `<slot>` or `display: contents` wrapper fails to block scrolling | Gecko `TouchActionHelper.cpp:114-116` skips frameless elements (`display: contents`) | **Firefox / Gecko** | Never put `touch-action` on `<slot>` or `display: contents` wrappers; apply it to a box-generating child or host (`display: block`) | `Active (must workaround)` | `Real Device` / `WPT` |
| **B6** | Parent drag goes silent ("black hole") over child `<iframe>` / OOPIF | Blink `event_handler.cc:1051-1056` skips implicit mouse capture on outermost main frame; `render_widget_host_input_event_router.cc:568-582` routes to OOPIF; WebKit `EventHandler.cpp:2516` | **All engines** (mouse/pen drags) | Call **`handle.setPointerCapture(ev.pointerId)`** on `pointerdown`; for uncaptured/legacy drags, toggle `iframe { pointer-events: none }` or a Top-Layer transparent drag shield | `Spec-mandated (permanent)` | `Playwright (Cross-Origin Server)` |
| **B7** | `touch-action: none` on `<iframe>` fails to stop scrolling inside iframe | PE L4 `index.html:1480` (`#334`); Blink `style_adjuster.cc:166-183, 1008-1013` strips pan restrictions across frame boundary | **All engines** | Declare `touch-action` and `overscroll-behavior` **inside the iframe's own document**, never solely on the host `<iframe>` tag | `Spec-mandated (permanent)` | `Real Device` / `CDP` |
| **B8** | Clicking modal `<dialog>` `::backdrop` reports `ev.target === dialog` | HTML `source:68347-68356`, Blink `html_dialog_element.cc:282-304` | **All engines** | Use `<dialog closedby="any">` where supported, or pair `pointerdown` + `pointerup` bounding-box checks (`isOutsideDialogBox`) so dragging from inside out never closes the dialog | `Spec-mandated` / `Progressive (closedby)` | `Playwright` |
| **B9** | `contextmenu` opening `popover="auto"` immediately light-dismisses on mouseup (macOS/Linux); touch scroll falsely dismisses popovers (older Chrome) | `whatwg/html#10905` (`contextmenu` fires between `pointerdown` and `pointerup`); `crbug.com/408010435` fixed in Chrome via `LightDismissFromClick` (`status: "stable"`) | **Firefox, Safari, Chrome `< LightDismissFromClick`** | In `contextmenu`, if `ev.buttons !== 0`, call `popover.setPointerCapture(ev.pointerId)` so `pointerup` retargets into the popover (`ancestor !== null`) | `Version-gated (Chrome)` / `Active (FF & Safari)` | `Playwright` / `Real Device` |
| **B10** | Clicking `<button>`, checkbox, or range slider on Safari blurs `<input>` to `body` instead of focusing control | WebKit `HTMLFormControlElement.cpp:229-240` (`isMouseFocusable()` returns `false` without explicit `tabindex`; `webkit.org/b/22261`, `229895`, `299087`) | **Safari macOS & iOS** | Add explicit `tabindex` on custom toolbar controls needing `focusin`/`relatedTarget` tracking, or explicitly call `el.focus({ preventScroll: true })` | `Active (wontfix / platform convention)` | `Playwright (WebKit)` / `Real Device` |
| **B11** | `pointerdown.preventDefault()` fails to prevent focus shift onto `[tabindex]` on iOS 26 | [`webkit.org/b/316402`](https://bugs.webkit.org/show_bug.cgi?id=316402) (**OPEN/NEW**, June 2026) | **Safari iOS 26** | Avoid unnecessary `[tabindex]` on non-focusable drag handles; add `mousedown.preventDefault()` + (on non-scrollable toolbar buttons) `{ passive: false }` `touchstart.preventDefault()` | `Active bug (OPEN)` | `Real Device (iOS 26)` |
| **B12** | Unprevented HTML5 `dragstart` silently orphans active Pointer stream or hijacks long-press on mobile | Chrome `< 148` omits leave/out (`SuppressPointerStreamAfterDrag` fixed in Chrome 148, `crbug.com/452372355`); Safari omits `cancelPointer` (`WebKit/standards-positions#598`); macOS FF delays cancel (`EventStateManager.cpp:1295`); iOS 15+ `UIDragInteraction` (`WKDragDropController.mm:746-807`) | **Safari (macOS & iOS), Firefox (macOS / `Bug 1994552`), Chrome `< 148`, Android Chrome** | Apply 4-layer defense (§28.5.4): `draggable="false"`, `-webkit-user-drag: none` + `-webkit-touch-callout: none`, `dragstart.preventDefault()` on gesture surfaces, AND bubble-phase `window` `dragstart` failsafe canceling active pointers if `!ev.defaultPrevented` | `Version-gated (Chrome 148)` / `Active (Safari, FF, Mobile)` | `Playwright` / `CDP` / `Real Device` |

---

### 28.6.2 Regression Test Checklist

| # | Area | Test Scenario & Pass Criteria | Status | Test Tier |
| :---: | --- | --- | --- | --- |
| **1** | §28.1 Shadow DOM | Tap inside an **open** `ShadowRoot`; verify gesture recognizer resolves inner shadow element via synchronously captured `composedPath()[0]` even inside a `300 ms` `Tap`/`Press` callback (when live `ev.composedPath()` is `[]`). | `Required` | `Playwright` |
| **2** | §28.1 Shadow DOM | Tap inside a **closed** `ShadowRoot`; verify `ev.composedPath()` contains host (not internal nodes) and gesture recognizer does not throw or crash on `host.shadowRoot === null`. | `Required` | `Playwright` |
| **3** | §28.1 Shadow DOM | Detach a capturing element inside a shadow tree mid-drag via `remove()` AND via `moveBefore()`; verify `document` `lostpointercapture` cleans up state on `remove()` (including 2-finger WebKit case), while `moveBefore()` preserves active drag in Chromium. | `Required` | `Playwright` / `WPT` |
| **4** | §28.1 Shadow DOM | Run `deepElementFromPoint(x, y)` over (a) nested open shadow trees, (b) shadow host border/padding, (c) slotted light-DOM child; verify zero infinite loops and exact target resolution. | `Required` | `Playwright` |
| **5** | §28.1 Shadow DOM | Tap non-interactive background of `<custom-card>` with `delegatesFocus: true` containing an `<input>`, and drag on a `<slot>`/`display: contents` child in Firefox; verify expected focus delegation and working `touch-action` on box-generating wrapper. | `Required` | `Playwright` + `Real Device` |
| **6** | §28.2 OOPIF | Start a mouse drag on a parent-frame handle calling `setPointerCapture()`, sweep cursor across a **cross-origin `<iframe>`** (distinct host/port to force OOPIF/Fission/Site Isolation), and release over the iframe; verify continuous `pointermove` and clean `pointerup`. | `Required` | `Playwright (Cross-Origin Server)` |
| **7** | §28.2 OOPIF | Repeat #6 **without** `setPointerCapture` using the fallback `iframe { pointer-events: none }` shield (including an iframe inside Shadow DOM with a Top-Layer shield); verify no sticky drag on release over iframe. | `Required` | `Playwright (Cross-Origin Server)` |
| **8** | §28.2 OOPIF | Start a 1-finger touch drag in parent frame and sweep over a child cross-origin `<iframe>`, then start inside the `<iframe>` and sweep out; verify `touch_target_` isolation and that `touch-action: none` inside the iframe (not host tag) blocks iframe scroll. | `Required` | `CDP` / `Real Device` |
| **9** | §28.3 Top Layer | Open modal `<dialog>` mid-drag on an underlying canvas; verify outside gesture recognizer aborts cleanly and does not leak active pointers. | `Required` | `Playwright` |
| **10** | §28.3 Top Layer | Start a drag **inside** a modal `<dialog closedby="any">` or `[popover="auto"]` (e.g., slider or text select) and release **outside** on `::backdrop` / `body`; verify the dialog/popover **stays open**. Repeat with tap starting AND ending outside; verify it **closes**. | `Required` | `Playwright` |
| **11** | §28.3 Top Layer | On mobile touch, open a `[popover="auto"]` on a page with **no** `pointerdown` listener and touch-scroll outside it; verify scroll does **not** light-dismiss the popover (`crbug.com/408010435`). | `Required` | `CDP` / `Real Device` |
| **12** | §28.3 Top Layer | Right-click on macOS/Linux to open a `popover="auto"` context menu inside `contextmenu` listener; verify releasing the right mouse button does **not** immediately dismiss it (`whatwg/html#10905`). | `Required` | `Playwright (macOS/Linux)` |
| **13** | §28.4 Focus / OSK | Focus an `<input>`, tap a custom gesture toolbar button with `pointerdown.preventDefault()` + `mousedown.preventDefault()`; verify `<input>` stays focused, OSK stays open without viewport jump, and `:focus-visible` does not falsely appear on non-text buttons. | `Required` | `Real Device (iOS 26 + Android)` |
| **14** | §28.4 Focus / OSK | Tap a gesture handle off-center in a scrolled container calling `handle.focus({ preventScroll: true })`; verify `window.scrollY` / `scrollTop` does not change mid-gesture. | `Required` | `Playwright` |
| **15** | §28.5 HTML5 DnD | Drag over an `<a href>` and `<img src>` inside a gesture surface with the 4-layer prevention recipe; verify `dragstart` never launches native drag and `pointermove`/`pointerup` complete continuously on desktop Chrome/Firefox/Safari + iOS 15+ + Android Chrome. | `Required` | `Playwright` + `Real Device` |
| **16** | §28.5 HTML5 DnD | Allow an **unprevented** `dragstart` on a `[draggable="true"]` child inside a gesture container; verify the gesture engine cleanly releases all active pointers on Chrome 148+ (`pointercancel`), Chrome `< 148`, Firefox (incl. macOS), and Safari (bubble-phase `dragstart` failsafe) with zero sticky-drag leaks. | `Required` | `Playwright` (Chromium/Firefox/WebKit) |

#### Playwright Cross-Origin OOPIF & Unprevented `dragstart` Regression Harness Snippet

```ts
import { test, expect } from '@playwright/test';

test('captured drag survives sweep across cross-origin OOPIF', async ({ page }) => {
  // Page embeds <iframe src="http://127.0.0.1:4002/child.html"> from origin http://127.0.0.1:4001
  await page.goto('http://127.0.0.1:4001/drag-over-oopif.html');
  const handle = page.locator('#drag-handle');
  const iframeBox = await page.locator('#cross-origin-frame').boundingBox();
  const handleBox = await handle.boundingBox();
  if (!handleBox || !iframeBox) throw new Error('Missing bounding boxes');

  await page.mouse.move(handleBox.x + 10, handleBox.y + 10);
  await page.mouse.down();
  // Sweep directly across the cross-origin OOPIF and release inside its rectangle
  await page.mouse.move(iframeBox.x + iframeBox.width / 2, iframeBox.y + iframeBox.height / 2, { steps: 10 });
  await page.mouse.up();

  const state = await page.evaluate(() => (window as any).__gestureLog);
  expect(state.gotCapture).toBe(true);
  expect(state.moveCountOverIframe).toBeGreaterThan(0);
  expect(state.endedCleanly).toBe(true);
  expect(state.activePointerCount).toBe(0);
});

test('popover stays open when drag starts inside and releases outside', async ({ page }) => {
  await page.goto('http://127.0.0.1:4001/popover-drag.html');
  await page.click('#open-popover');
  const sliderBox = await page.locator('#popover-slider').boundingBox();
  if (!sliderBox) throw new Error('Missing slider box');

  await page.mouse.move(sliderBox.x + 10, sliderBox.y + 10);
  await page.mouse.down();
  // Drag far outside the popover and release on body
  await page.mouse.move(10, 10, { steps: 8 });
  await page.mouse.up();

  await expect(page.locator('#my-popover')).toBeVisible();
});
```

---

**Navigation:** [← Ch. 26: Event Timing API, INP, Frame Scheduling & Zero-Jank Performance](../part_4_browser_engine_internals/26_event_timing_inp_scheduling_and_perf.md) | [Master Index](../README.md) | [Ch. 28: Embedded WebViews, In-App Browsers & Hybrid Runtimes →](../part_5_browser_quirks_and_trackpads/28_webview_hybrid_containers_and_inapp_browsers.md)
