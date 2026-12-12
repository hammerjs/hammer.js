<!-- Part 4 · Live Browser Engine Source Internals | Chapter 26 | Internal Section Prefix: §27 -->
> **Part 4 · Live Browser Engine Source Internals · Chapter 26** *(Internal section prefix: `§27`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Chapter 26 (§27): Event Timing API, Core Web Vitals (INP), Main-Thread Frame Scheduling & Zero-Jank Gesture Performance

> **Scope & Verification Baseline (December 2026)**: Every WebIDL field, scheduling constant, `interactionId` state-machine transition, and browser milestone in this chapter is verified against primary engine source trees and W3C/WICG specifications:
> - **Chromium** (`chromium/chromium` @ [`81385fb`](https://github.com/chromium/chromium/tree/81385fb2a4c714b5594d13d3bdcc8c7017241643))
> - **Gecko / Firefox** (`mozilla-firefox/firefox` @ [`6db35b8`](https://github.com/mozilla-firefox/firefox/tree/6db35b8f6d30d573a2814f1e9bf91e6464e519f2))
> - **WebKit / Safari** (`WebKit/WebKit` @ [`741227e`](https://github.com/WebKit/WebKit/tree/741227ecb3ea0ecb14d19808eeed958c34cbc203))
> - **W3C Event Timing API** (`w3c/event-timing` @ [`a2f18d7`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs)), **W3C Long Animation Frames** (`w3c/long-animation-frames` @ [`0162027`](https://github.com/w3c/long-animation-frames/blob/0162027b1e22c283f3a7763e14be3838ca3f7555/index.bs)), **WICG Prioritized Task Scheduling** (`WICG/scheduling-apis` @ [`0e7fece`](https://github.com/WICG/scheduling-apis/tree/0e7fece76e188c05a9e6f415264acc4423b8de58)), and **`GoogleChrome/web-vitals`** (@ [`94b3b4b`](https://github.com/GoogleChrome/web-vitals/tree/94b3b4bced9d63b4ff6bfb8290bf1f505daa00bb)).

---

## §27.1 Event Timing API & Interaction to Next Paint (INP) Internals

Gesture libraries sit directly on the browser's responsiveness critical path. Because **Interaction to Next Paint (INP)** became a Core Web Vital in March 2024 and achieved **Baseline Newly Available** cross-engine measurement on **December 12, 2025** ([web.dev](https://web.dev/blog/lcp-and-inp-are-now-baseline-newly-available)), a single architectural flaw in a pointer/touch handler now degrades field telemetry across Chrome, Firefox, and Safari alike.

### §27.1.1 W3C Event Timing API Surface & Coarsening Constants

The [W3C Event Timing API](https://www.w3.org/TR/event-timing/) ([`w3c/event-timing/index.bs#L315-L326`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L315-L326)) defines `PerformanceEventTiming` (extending `PerformanceEntry`) along with `performance.eventCounts` and `performance.interactionCount` ([`index.bs#L402-L421`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L402-L421)):

```webidl
[Exposed=Window]
interface PerformanceEventTiming : PerformanceEntry {
    readonly attribute DOMHighResTimeStamp processingStart;
    readonly attribute DOMHighResTimeStamp processingEnd;
    readonly attribute boolean cancelable;
    readonly attribute Node? target;
    readonly attribute DOMString targetSelector;          // Experimental: Chrome 143+ behind flag
    readonly attribute unsigned long long interactionId;
    [Default] object toJSON();
};

[Exposed=Window]
partial interface Performance {
    [SameObject] readonly attribute EventCounts eventCounts;
    readonly attribute unsigned long long interactionCount;
};

partial dictionary PerformanceObserverInit {
    DOMHighResTimeStamp durationThreshold;
};
```

| Field / Constant | Exact Specification & Engine Behavior | Verified Source Citations |
| :--- | :--- | :--- |
| `startTime` | Associated event's hardware creation timestamp (`event.timeStamp`, `OldestPlatformTimeStamp()` for coalesced pointer events in Blink). | W3C [`index.bs#L358,L621`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L621); Blink [`window_performance.cc#L687`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/window_performance.cc#L687) |
| `processingStart` | Monotonic timestamp captured right before the DOM event dispatch algorithm invokes listeners. | W3C [`index.bs#L368-L371`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L368-L371); Blink [`window_performance.cc#L662`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/window_performance.cc#L662) |
| `processingEnd` | Monotonic timestamp captured right as event dispatch finishes (equals `processingStart` if zero listeners ran). | W3C [`index.bs#L372-L375`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L372-L375); Blink [`window_performance.cc#L758-L769`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/window_performance.cc#L758-L769) |
| `duration` & **8 ms rounding** | `(renderingOrPresentationTime - startTime)` **rounded to the nearest multiple of `8 ms`** for timing-attack mitigation (`std::round(ms / 8) * 8`). Allows 120 Hz frame-drop visibility without exposing a high-res paint oracle. | W3C [`index.bs#L700,L736-L741`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L736-L741); Blink [`window_performance.cc#L1271-L1276`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/window_performance.cc#L1271-L1276); WebKit [`PerformanceEventTiming.cpp#L43`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/PerformanceEventTiming.cpp#L43) & [`PerformanceEventTiming.h#L55-L56`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/PerformanceEventTiming.h#L55-L56) |
| `cancelable` | Mirrors `event.cancelable` (distinguishes blocking vs. passive/non-cancelable touch events). | W3C [`index.bs#L376-L379`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L376-L379) |
| `target` | Last retargeted DOM `Node` if still connected and outside closed shadow roots; otherwise `null` (weakly referenced so GC is not blocked). | W3C [`index.bs#L333-L337,L380-L383`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L333-L337); WebKit [`PerformanceEventTiming.cpp#L54-L64`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/PerformanceEventTiming.cpp#L54-L64); Gecko [`PerformanceEventTiming.cpp#L178-L191,L224`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/performance/PerformanceEventTiming.cpp#L178-L191) |
| `interactionId` | Non-zero opaque integer grouping related events of one logical user interaction; `0` for non-interaction events. Seeded randomly in `[100, 10000]` and incremented by **`+7`** per interaction across all 3 engines so callers do not treat it as an interaction counter. | W3C [`index.bs#L461-L464,L527-L535`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L461-L464); Blink [`performance_timeline_entry_id_generator.h#L23-L31`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/performance_timeline_entry_id_generator.h#L23-L31); Gecko [`PerformanceInteractionMetrics.cpp#L20-L24`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/performance/PerformanceInteractionMetrics.cpp#L20-L24); WebKit [`LocalDOMWindow.cpp#L2822-L2838`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/LocalDOMWindow.cpp#L2822-L2838) |
| `durationThreshold` default **`104 ms`** / min **`16 ms`** | Default is **`104 ms`** (the first multiple of 8 greater than 100 ms; pre-rounded duration ≥ 100 ms). `observe({ type: 'event', durationThreshold })` clamps at **`max(16, durationThreshold)`**. Crucially, **only entries ≥ `104 ms` are buffered** (`maxBufferSize = 150`); passing `durationThreshold: 16` with `buffered: true` only lowers the threshold for *future* entries! Exception: `"first-input"` (first non-zero `interactionId` entry) is *always* buffered and delivered regardless of duration. | W3C [`index.bs#L512-L518,L743-L749`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L512-L518); Blink [`performance_observer.h#L42`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/performance_observer.h#L42), [`performance_observer.cc#L323`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/performance_observer.cc#L323), [`performance.cc#L276`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/performance.cc#L276); Gecko [`PerformanceMainThread.h#L138-L140`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/performance/PerformanceMainThread.h#L138-L140); WebKit [`PerformanceEventTiming.h#L57-L58`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/PerformanceEventTiming.h#L57-L58), [`Performance.cpp#L120`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/Performance.cpp#L120) |

---

### §27.1.2 Exact `interactionId` Classification & Pairing State Machine

A widespread misconception among frontend engineers is that `mousedown`/`mouseup` or `touchstart`/`touchend` carry `interactionId` values, or that dragging is completely exempt from INP. Inspecting the actual C++ state machines in Blink ([`responsiveness_metrics.cc`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/responsiveness_metrics.cc)), Gecko ([`PerformanceInteractionMetrics.cpp`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/performance/PerformanceInteractionMetrics.cpp)), and WebKit ([`LocalDOMWindow.cpp`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/LocalDOMWindow.cpp#L2710-L2987)) reveals a strict **3-tier event taxonomy**:

| Tier | Event Types | `PerformanceEventTiming` Entry? | `interactionId` Value | Counts in INP? | Source Verification |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Tier 1: Interaction Events** | `pointerdown`, `pointerup`, `click`, `keydown`, `keyup`, `keypress` (Blink/Gecko/WebKit), `input` *(only when `isComposing === true` / IME)*, `contextmenu` *(engine divergence — see below)* | Yes | **Non-zero** *(when paired / not cancelled)* | **Yes** | Blink [`responsiveness_metrics.cc#L72-L88`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/responsiveness_metrics.cc#L72-L88); Gecko [`PerformanceInteractionMetrics.cpp#L61-L75`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/performance/PerformanceInteractionMetrics.cpp#L61-L75); WebKit [`LocalDOMWindow.cpp#L2721-L2811,L2898-L2958`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/LocalDOMWindow.cpp#L2721-L2811) |
| **Tier 2: Discrete Non-Interaction Events** | `mousedown`, `mouseup`, `auxclick`, `dblclick`, `touchstart`, `touchend`, `touchcancel`, `pointercancel`, `pointerover`/`enter`/`out`/`leave`, `gotpointercapture`/`lostpointercapture`, `mouseover`/`enter`/`out`/`leave`, `beforeinput`, `compositionstart`/`update`/`end`, `dragstart`/`dragend`/`dragenter`/`dragleave`/`dragover`/`drop` | Yes *(if `duration >= threshold`)* | **Always `0`** (`kNone`) | **No** *(except indirectly if their handlers block the same frame as a Tier-1 event!)* | W3C [`index.bs#L194-L215,L546`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L194-L215); Blink [`event_timing.cc#L57-L60`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/event_timing.cc#L57-L60) + [`responsiveness_metrics.cc#L104-L107`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/responsiveness_metrics.cc#L104-L107); Gecko [`PerformanceEventTiming.cpp#L83-L123`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/performance/PerformanceEventTiming.cpp#L83-L123) |
| **Tier 3: Continuous / Excluded Events** | `pointermove`, `pointerrawupdate`, `touchmove`, `mousemove`, `wheel`, `drag`, `scroll` | **No** *(fail-fast rejected)* | **N/A** (no entry created) | **No** | W3C [`index.bs#L217-L219`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L217-L219); Blink [`event_timing.cc#L48-L54`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/event_timing.cc#L48-L54) |

> [!IMPORTANT]
> **Why `mousedown` / `mouseup` / `touchstart` / `touchend` have `interactionId === 0` — yet STILL damage INP!**
> On modern engines, a mouse click dispatches `pointerdown → mousedown → pointerup → mouseup → click`, and a touch tap dispatches `pointerdown → touchstart → pointerup → touchend → mousedown → mouseup → click`. All three engines assign the non-zero `interactionId` strictly on **`pointerdown`, `pointerup`, and `click`** — NEVER on `mousedown`, `mouseup`, `touchstart`, or `touchend` (see Blink [`responsiveness_metrics.cc#L72-L88`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/responsiveness_metrics.cc#L72-L88), Gecko [`PerformanceInteractionMetrics.cpp#L61-L75`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/performance/PerformanceInteractionMetrics.cpp#L61-L75), and WebKit [`LocalDOMWindow.cpp#L2721-L2811`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/LocalDOMWindow.cpp#L2721-L2811)).
> **However**, because `mousedown`/`touchstart` execute inside the *exact same frame* as `pointerdown` (and `mouseup`/`touchend` inside the same frame as `pointerup`/`click`), any slow listener on `touchstart`, `touchend`, `mousedown`, or `mouseup` delays the paint for the accompanying `pointerdown`/`pointerup`/`click` entry and inflates its `duration` (attributed as **Presentation Delay** on the preceding pointer event, or **Input Delay** on the following `click`)!
>
> *(Note: Chromium also has experimental `navigate`, `popstate`, and `hashchange` handling in [`responsiveness_metrics.cc#L85-L87,L204-L265`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/responsiveness_metrics.cc#L204-L265) gated behind `RuntimeEnabledFeatures::NavigationEventTimingEnabled()`.)*

#### Exact Pointer Pairing State Machine (`HandlePointerInteraction`)

In Blink ([`responsiveness_metrics.cc#L364-L484`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/responsiveness_metrics.cc#L364-L484)), Gecko ([`PerformanceInteractionMetrics.cpp#L79-L95,L200-L284`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/performance/PerformanceInteractionMetrics.cpp#L200-L284)), and W3C ([`index.bs#L576-L600,L647-L654`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L576-L600)), every pointer interaction starts **tentatively** on `pointerdown` because the browser does not yet know whether the gesture will become a **tap**, a **custom JS drag/pan**, or a **native browser scroll**:

```mermaid
stateDiagram-v2
    [*] --> PendingPointerDown : "pointerdown (pointerId = P)\nStore in pending_pointerdown_entries_[P]\nDuration locked at next paint after pointerdown;\ninteractionId deferred (unresolved)"

    PendingPointerDown --> PendingPointerDown : "pointermove* (excluded from Event Timing;\nno entry, no state change)"

    PendingPointerDown --> DroppedScroll : "pointercancel (native scroll/zoom takes over)\npending pointerdown -> interactionId = 0\npointercancel -> interactionId = 0\nErase P from both maps"
    DroppedScroll --> [*]

    PendingPointerDown --> PointerUpAssigned : "pointerup (Tap OR Custom JS Drag/Pan!)\nMint NEW ID = gen.IncrementId() (+7)\npending pointerdown -> ID\npointerup -> ID\nStore pointerid_to_interactionid_[P] = ID"

    PointerUpAssigned --> TapCompleted : "click (same pointerId = P)\nclick -> ID (shared with down & up!)\nErase pointerid_to_interactionid_[P]"
    TapCompleted --> [*]

    PointerUpAssigned --> DragCompleted : "No click follows (e.g. finger dragged > slop)\nBOTH pointerdown & pointerup KEEP ID!\nINP latency = max(dur(down), dur(up))"
    DragCompleted --> [*]

    PendingPointerDown --> ContextMenuPath : "contextmenu\nMint NEW ID -> pending pointerdown\nBlink: contextmenu gets 0\nW3C/Gecko/WebKit: contextmenu gets ID"
    ContextMenuPath --> [*]

    PendingPointerDown --> PageHiddenFlush : "visibilitychange -> hidden\nCommitAllPendingPointerdowns()\nAssign ID & fallback endTime = processingEnd"
    PageHiddenFlush --> [*]
```

#### Deep Dive: Tap vs. Custom Drag/Pan vs. Native Scroll

1. **Tap (`pointerdown` → optional sub-slop `pointermove` → `pointerup` → `click`)**:
   - `pointerdown` is parked in `pending_pointerdown_entries_[pointerId]` (`responsiveness_metrics.cc:401`). Its paint duration is still frozen at the very next rendered frame after `pointerdown` (`window_performance.cc:1272-1276`; W3C `index.bs:689-690`), while its `interactionId` remains pending.
   - `pointerup` finds `pending_pointerdown_entry`, calls `AssignNewPointerInteractionId(pointerId)` (`responsiveness_metrics.cc:408`), retroactively writes that ID onto `pending_pointerdown_entry` (releasing it to flush!), writes the same ID onto `pointerup`, and records `pointerid_to_interactionid_[pointerId] = id`.
   - `click` looks up `pointerid_to_interactionid_[pointerId]`, inherits the **exact same `interactionId`**, and deletes the map entry (`responsiveness_metrics.cc:439-442`).
   - Result: `pointerdown`, `pointerup`, and `click` form **one single interaction** in INP, whose latency is `max(duration(pointerdown), duration(pointerup), duration(click))`.
   - *(Edge case: keyboard-activated `click` carries `pointerId === -1` [`kReservedNonPointerId`] and inherits `last_keydown_interaction_id_` at `responsiveness_metrics.cc:432-436`; nested `<label>`-forwarded `click` gets `0` at lines `457-462`; standalone synthetic/accessibility `click` mints a fresh ID at line `464`.)*

2. **Custom Drag / Pan (`pointerdown` → `pointermove`\* → `pointerup`, NO `click`) — HUGE REAL-WORLD INP INSIGHT!**:
   - **Dragging DOES receive a non-zero `interactionId` and IS counted in INP!**
   - The W3C specification explicitly states ([`index.bs#L392`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L392)): *"A `pointerdown`, `pointerup`, or `click`, and belongs to a tap or drag gesture. Note that `pointerdown` that ends in scroll is excluded."*
   - Because `pointermove` never cancels `pending_pointerdown_entries_[pointerId]`, the moment the user releases the mouse button or lifts their finger after dragging a slider, drawer, or carousel (`touch-action: none`), `pointerup` executes [`responsiveness_metrics.cc#L406-L416`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/responsiveness_metrics.cc#L406-L416) and assigns a shared non-zero `interactionId` to **both `pointerdown` and `pointerup`** even though no `click` ever fires!
   - Crucially, the hold/drag wall-clock time between `pointerdown` and `pointerup` is **NOT** counted: `pointerdown`'s duration stopped at the first paint after `pointerdown`, and `pointerup`'s duration starts at `pointerup.timeStamp` and ends at the first paint after `pointerup`. Therefore, **any heavy "snap-to-detent", layout recalculation, or state commit on drag-start (`pointerdown`) or drag-end (`pointerup`) directly hits your site's INP!**

3. **Native Scroll Takeover (`pointerdown` → `pointercancel`)**:
   - When the user scrolls a page or scrollable container (`touch-action: auto` / `pan-y`), the compositor claims the gesture and dispatches **`pointercancel`**.
   - In Blink ([`responsiveness_metrics.cc#L468-L479`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/responsiveness_metrics.cc#L468-L479)), Gecko ([`PerformanceInteractionMetrics.cpp#L267-L281`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/performance/PerformanceInteractionMetrics.cpp#L267-L281)), and WebKit ([`LocalDOMWindow.cpp#L2794-L2801`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/LocalDOMWindow.cpp#L2794-L2801)), `pointercancel` sets the pending `pointerdown`'s `interactionId` to **`0`**, erases it from pending storage, and returns **`0`** for `pointercancel` itself.
   - Result: native scrolls are **completely dropped from INP**.

#### Source-Verified Cross-Engine State-Machine Divergences (Dec 2026)

1. **WebKit Multi-Touch Single-Slot Limitation (Safari 26.2+)**:
   Unlike Blink (`HeapHashMap<PointerId, ...> pending_pointerdown_entries_`) and Gecko (`nsTHashMap<nsUint32HashKey, ...> mPendingPointerDowns`), WebKit currently stores only a **single** pending `pointerdown` slot and scalar `m_pointerMap` — explicitly marked as a `FIXME` in [`Source/WebCore/page/LocalDOMWindow.h#L487-L490`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/LocalDOMWindow.h#L487-L490):
   ```cpp
   // FIXME: support multiple pointers by implementing m_pointerMap
   EventTimingInteractionID m_pointerMap;
   std::optional<PerformanceEventTimingCandidate> m_pendingPointerDown;
   ```
   Consequently, during a two-finger pinch/rotate gesture on iOS/macOS Safari, the second finger's `pointerdown` immediately flushes finger 1's `m_pendingPointerDown` with **`interactionId = 0`** ([`LocalDOMWindow.cpp#L2899-L2908`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/LocalDOMWindow.cpp#L2899-L2908)), and only the final overlapping pointer receives an `interactionId` on `pointerup`.
2. **`contextmenu` `interactionId` Divergence**:
   In W3C ([`index.bs#L592-L600`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L592-L600)), Gecko ([`PerformanceInteractionMetrics.cpp#L256-L283`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/performance/PerformanceInteractionMetrics.cpp#L256-L283)), and WebKit ([`LocalDOMWindow.cpp#L2802-L2808`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/LocalDOMWindow.cpp#L2802-L2808)), `contextmenu` receives the same non-zero `interactionId` as the pending `pointerdown`. In Blink ([`responsiveness_metrics.cc#L419-L428`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/responsiveness_metrics.cc#L419-L428)), `contextmenu` assigns a non-zero `interactionId` to the pending `pointerdown`, **but sets `contextmenu` itself to `0`** (and triggers a paint fallback at [`window_performance.cc#L812-L814`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/window_performance.cc#L812-L814)).
3. **`presentationTime` (Chrome) vs. `paintTime` (Firefox & Safari) End Boundary**:
   Chromium resolves Event Timing end timestamps via Viz GPU presentation feedback (`ChromeClient::NotifyPresentationTime` → `OnPresentationPromiseResolved`, [`window_performance.cc#L825-L835,L919-L920`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/window_performance.cc#L825-L835)), which includes compositor commit + GPU raster + VSync swap latency. By contrast, WebKit flushes entries during `RenderingUpdateStep::EventTiming` right after `PaintTiming` ([`Page.cpp#L2786-L2792`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/Page.cpp#L2786-L2792), [`LocalDOMWindow.cpp#L2961-L2986`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/page/LocalDOMWindow.cpp#L2961-L2986)) and Gecko flushes in its post-refresh driver callback ([`PerformanceMainThread.cpp#L285-L293`](https://github.com/mozilla-firefox/firefox/blob/6db35b8f6d30d573a2814f1e9bf91e6464e519f2/dom/performance/PerformanceMainThread.cpp#L285-L293)). As documented by [web.dev](https://web.dev/blog/lcp-and-inp-are-now-baseline-newly-available), Safari and Firefox stop at main-thread `paintTime`, producing INP values consistently a few milliseconds lower than Chromium for the same frame. **Always segment RUM INP dashboards by browser engine before comparing quarters!**

---

### §27.1.3 Browser Support Status (Verified December 2026)

Data verified directly from [`mdn/browser-compat-data`](https://github.com/mdn/browser-compat-data/blob/main/api/PerformanceEventTiming.json), [Firefox 144 Release Notes](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/144), [WebKit Features for Safari 26.2](https://webkit.org/blog/17640/webkit-features-for-safari-26-2/), and [web.dev Baseline announcement](https://web.dev/blog/lcp-and-inp-are-now-baseline-newly-available):

| Feature / API | Chrome / Edge | Chrome Android | Firefox / FF Android | Safari / Safari iOS (all iOS browsers) | Baseline Status (Dec 2026) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `PerformanceEventTiming` (core fields) | **76** (`target`: 85) | **76** (`target`: 85) | **89** | **26.2** (Dec 12, 2025) | **Baseline Newly Available** (Dec 2025) |
| `PerformanceEventTiming.interactionId` (INP) | **96** | **96** | **144** (Oct 14, 2025, [Bug 1919582](https://bugzilla.mozilla.org/show_bug.cgi?id=1919582)) | **26.2** (Dec 12, 2025) | **Baseline Newly Available** (Dec 2025) |
| `PerformanceEventTiming.targetSelector` | 143 *(behind flag)* | 143 *(behind flag)* | No | No | Experimental (Chromium-only) |
| `PerformanceLongAnimationFrameTiming` (`long-animation-frame`) | **123** (`paintTime`/`presentationTime`: 145) | **123** | No | No | Limited (Chromium-only) |
| `scheduler.postTask()` | **94** | **94** | **142** | No | Limited (Chrome + Firefox) |
| `scheduler.yield()` | **129** | **129** | **142** *(sync-await inherit fix: 156)* | No | Limited (Chrome + Firefox) |
| `navigator.scheduling.isInputPending()` | **87** *(deprecated/avoid)* | **87** | No | No | Deprecated / Chromium-only |
| `pointerrawupdate` event | **77** *(secure context only ≥ 142)* | **77** | **148** *(partial 140–147, [Bug 1987671](https://bugzilla.mozilla.org/show_bug.cgi?id=1987671))* | No | Limited (Chrome + Firefox) |

> [!NOTE]
> **CrUX vs. RUM**: Even though Safari 26.2 and Firefox 144 now emit full Event Timing + `interactionId` data to your first-party RUM / `web-vitals` scripts, Google's **Chrome User Experience Report (CrUX)** and Search Console Core Web Vitals report remain **Chrome-only** (excluding Safari, Firefox, Edge, iOS Chrome/WKWebView, and Android WebView).

---

### §27.1.4 INP 3-Phase Breakdown, Thresholds & 98th-Percentile Rule

Every interaction's latency (`duration`) decomposes into three sequential phases ([web.dev/articles/inp](https://web.dev/articles/inp); W3C [`index.bs#L264-L269`](https://github.com/w3c/event-timing/blob/a2f18d730f34e0866b4f964bf11b97f915e03cdd/index.bs#L264-L269)):

1. **Input Delay** = `processingStart - startTime`: time the physical hardware event sat queued waiting for the compositor hit-test (e.g., blocked by a non-passive `touchstart`) and/or a busy main-thread task to yield.
2. **Processing Duration** = `processingEnd - processingStart` *(across all event callbacks for that interaction in the same animation frame)*: synchronous JS execution inside capture/bubble listeners (`pointerdown`, `touchstart`, `pointerup`, `touchend`, `click`, framework synthetic dispatchers).
3. **Presentation Delay** ≈ `max(0, startTime + duration - processingEnd)`: time after handlers finish until `rAF`, Style, Layout, Paint, Compositor Commit, GPU Raster, and VSync Swap present pixels (approximate in JS because `duration` is rounded to 8 ms).

**Scoring Thresholds** (evaluated at the **75th percentile of page loads**, segmented by mobile and desktop; verified in [`web-vitals/src/onINP.ts#L37`](https://github.com/GoogleChrome/web-vitals/blob/94b3b4bced9d63b4ff6bfb8290bf1f505daa00bb/src/onINP.ts#L37)):
- **Good**: `≤ 200 ms`
- **Needs Improvement**: `> 200 ms` and `≤ 500 ms`
- **Poor**: `> 500 ms`

**High-Percentile (p98) Outlier Rule**: To avoid single-outlier noise on long-lived SPA sessions, INP takes the worst interaction for sessions with `< 50` interactions and **ignores 1 worst interaction per 50 interactions** ([web.dev/articles/inp](https://web.dev/articles/inp)). In Google's reference implementation ([`web-vitals/src/lib/InteractionManager.ts#L32,L79-L85`](https://github.com/GoogleChrome/web-vitals/blob/94b3b4bced9d63b4ff6bfb8290bf1f505daa00bb/src/lib/InteractionManager.ts#L79-L85)), only the top `MAX_INTERACTIONS_TO_CONSIDER = 10` slowest interactions are retained sorted descending, and the p98 candidate is selected via:

```ts
const candidateInteractionIndex = Math.min(
  longestInteractionList.length - 1,
  Math.floor(interactionCountForNavigation / 50),
);
const inp = longestInteractionList[candidateInteractionIndex];
```

*(Note: `web-vitals` sets `durationThreshold: 40` by default in [`onINP.ts#L47,L200`](https://github.com/GoogleChrome/web-vitals/blob/94b3b4bced9d63b4ff6bfb8290bf1f505daa00bb/src/onINP.ts#L47) and also observes `first-input` so fast pages `< 40 ms` still report a value.)*

---

### §27.1.5 Why Gesture Libraries Accidentally Destroy INP (5 Mechanisms & Fixes)

| # | Failure Mechanism in Gesture Libraries | INP Phase Inflated | Root Cause in Browser Engine | Concrete Fix |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Synchronous forced reflow inside `pointerdown` / `pointerup` / `click`** (`getBoundingClientRect()`, `offsetWidth`, `scrollTop`, `getComputedStyle()` right after DOM/class mutation) | **Processing Duration** (+ LoAF `forcedStyleAndLayoutDuration`) | Writing style/DOM (`el.classList.add('active')`) marks the style/layout tree dirty; immediately reading geometry forces Blink/Gecko/WebKit to execute a full synchronous style recalc + layout inside the event handler, then *again* during the frame's real render step (layout thrashing). | Cache bounding boxes on `pointerdown` *before* any DOM write, keep them fresh with `ResizeObserver`, and strictly separate DOM reads from DOM writes (§27.4.3). |
| **2** | **Non-passive `touchstart` / `touchmove` listeners** (`addEventListener('touchstart', fn, { passive: false })` or legacy document-level listeners) | **Input Delay** | Compositor hit-test ([`InputHandlerProxy::HandleTouchStart`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/platform/widget/input/input_handler_proxy.cc#L1530-L1559)) classifies the region as blocking (`DID_NOT_HANDLE`) and stalls scrolling/gesture routing until the main thread finishes any active long task and ACKs whether `preventDefault()` was called. | Use Pointer Events + declarative CSS **`touch-action`** (`pan-y`, `pan-x`, `manipulation`, `none`) instead of non-passive touch listeners; mark every observation-only `touchstart`/`touchmove`/`wheel` listener `{ passive: true }`. |
| **3** | **Heavy state updates or synchronous DOM mutations inside `pointerup` / `click` before next paint** | **Processing Duration** & **Presentation Delay** | Re-rendering a large component tree, re-sorting/re-measuring a virtualized list, or flushing analytics synchronously inside `pointerup` blocks `BeginMainFrame` commit and extends Style/Layout/Paint time before the next VSync swap. | Apply minimal optimistic visual feedback (e.g., CSS class / `transform` snap target) synchronously, then **`await scheduler.yield()`** (with `setTimeout(0)` fallback) before heavy post-gesture state persistence, serialization, or secondary DOM work (§27.3). |
| **4** | **Blanket `touch-action: none` on scrollable surfaces** | **INP Exposure Surface** (converts excluded scrolls into measured interactions!) | With `touch-action: pan-y`, vertical drags fire `pointercancel` → `interactionId = 0` (**excluded from INP**). Putting `touch-action: none` everywhere prevents `pointercancel`, turning every pan/swipe into `pointerdown → pointermove* → pointerup` with a **non-zero `interactionId`** ([`responsiveness_metrics.cc#L406-L416`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/responsiveness_metrics.cc#L406-L416))! | Scope `touch-action: none` strictly to free-2D canvases/drag handles; use directional `touch-action: pan-y` on horizontal carousels/swipe-to-dismiss rows so vertical scrolling stays compositor-driven and INP-exempt. |
| **5** | **Double-tap confirmation delay (`setTimeout(fn, 300)`) — Nuanced INP Reality** | **Does NOT inflate that tap's INP** — *unless* its deferred callback collides with the next tap's **Input Delay**! | **Why `setTimeout(300)` does NOT add 300 ms to `pointerup`/`click`'s INP**: Event Timing stops the clock at the **very next frame painted after synchronous `pointerup`/`click` handlers finish** ([`window_performance.cc#L824-L836`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/window_performance.cc#L824-L836)). Because `setTimeout` returns immediately in <0.1 ms, the next frame paints in ~16 ms even though the UI visibly did nothing for 300 ms! **Two hidden traps**: (1) users perceive a sluggish 300 ms freeze despite a "green" INP score; (2) if the 300 ms timer fires a heavy callback right as the user impatiently rage-taps, that callback blocks the main thread and spikes the *second* tap's **Input Delay**! | Eliminate double-tap wait delays wherever possible using CSS `touch-action: manipulation` (removes the browser's native double-tap-to-zoom delay) and fire single-tap visual feedback optimistically on `pointerup`/`click` (reversing cleanly if a second tap arrives). |

---

## §27.2 Long Animation Frames (LoAF) & `BeginMainFrame` Input-to-Paint Pipeline

Understanding *when* input events execute relative to `requestAnimationFrame`, Style, Layout, and Compositor Commit is essential for diagnosing dropped frames during 120–240 Hz gestures.

### §27.2.1 End-to-End Frame Anatomy (`BeginMainFrame` Pipeline)

In Chromium (with closely analogous architectures in WebKit's `RenderingUpdate` and Gecko's `nsRefreshDriver`), input flows across threads and processes before pixels hit the display ([`cc/trees/proxy_main.cc#L345-L415`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/cc/trees/proxy_main.cc#L345-L415), [`third_party/blink/renderer/platform/widget/widget_base.cc#L1206-L1232`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/platform/widget/widget_base.cc#L1206-L1232), [`third_party/blink/renderer/core/frame/web_frame_widget_impl.cc#L3313-L3350`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/frame/web_frame_widget_impl.cc#L3313-L3350)):

```mermaid
flowchart LR
    HW["1. Hardware IRQ\nTouch/Stylus/Mouse\n120-1000 Hz"] --> BP["2. Browser / UIProcess\nIPC to Renderer"]
    BP --> HT["3. Compositor Hit-Test\nInputHandlerProxy\nCheck touch-action & passive"]
    HT -->|"Passive scroll / pan\ncompositor-only"| COMP_FAST["Compositor Scroll\nZero Main-Thread Wait"]
    HT -->|"Main-thread needed\n(pointerdown / touch-action:none)"| IQ["4. MainThreadEventQueue\nCoalesce move events"]

    IQ -->|"Discrete or pointerrawupdate\nPostTaskToMainThread()"| IMM["Immediate Task\npointerdown / pointerup /\npointerrawupdate"]
    IQ -->|"rAF-aligned move\nSetNeedsMainFrame(kInput)"| BMF["5. BeginMainFrame\nProxyMain -> WidgetBase"]

    BMF --> FLUSH["6. DispatchRafAlignedInput\n1 coalesced pointermove\nper frame (before rAF!)"]
    FLUSH --> RAF["7. WebFrameWidgetImpl::BeginMainFrame\nLoAF renderStart ->\nGetPage()->Animate() (rAF)"]
    RAF --> SLP["8. UpdateLifecycle\nLoAF styleAndLayoutStart ->\nStyle -> Layout -> Paint"]
    SLP --> COMMIT["9. Compositor Commit\nWillCommit -> NotifyReadyToCommitOnImpl"]
    COMMIT --> RASTER["10. GPU Raster\n& Tile Upload"]
    RASTER --> VSYNC["11. Viz Display Compositor\nVSync Swap (presentationTime)"]
```

**Key Pipeline Ordering Invariants (Source-Verified)**:
1. **`WidgetBase::BeginMainFrame`** ([`widget_base.cc#L1222-L1231`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/platform/widget/widget_base.cc#L1222-L1231)) unconditionally executes `input_event_queue()->DispatchRafAlignedInput(args.frame_time)` **before** calling `client_->BeginMainFrame(args)` (which fires `WebFrameWidgetImpl::BeginMainFrame` → `GetPage()->Animate(last_frame_time)` → `requestAnimationFrame` callbacks!).
2. Consequently, inside any single frame, **`pointermove` ALWAYS runs before `requestAnimationFrame`**, and both run before Style/Layout/Paint (`ProxyMain::BeginMainFrame` line `383`: `RequestMainFrameUpdate`). Writing DOM transforms inside `pointermove` vs. deferring to `rAF` in the *same* frame does not add a frame of latency — **provided** you never interleave DOM reads after writes and only apply one write batch per frame.

---

### §27.2.2 `pointerrawupdate` vs. `pointermove` Scheduling

Inspecting [`third_party/blink/renderer/platform/widget/input/main_thread_event_queue.cc`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/platform/widget/input/main_thread_event_queue.cc) reveals the exact mechanism separating `pointermove` from `pointerrawupdate`:

- **`pointermove` is VSync / rAF-aligned**: `MainThreadEventQueue::IsRafAlignedEvent()` ([`main_thread_event_queue.cc#L883-L902`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/platform/widget/input/main_thread_event_queue.cc#L883-L902)) returns `true` for `kMouseMove`, `kTouchMove`, and `kMouseWheel` (unless low-latency mode is active). When queued (`QueueEvent`, lines `826-859`), successive move samples **coalesce into a single `WebCoalescedInputEvent`** and schedule `SetNeedsMainFrame(cc::BeginMainFrameReason::kInput)` rather than posting an immediate main-thread task. They flush **once per frame** inside `DispatchRafAlignedInput()` (lines `733-777`).
- **`pointerrawupdate` is non-frame-aligned and immediate**: When `has_pointerrawupdate_handlers_` is active (`HandleEvent`, lines [`552-577`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/platform/widget/input/main_thread_event_queue.cc#L552-L577)), Chromium synthesizes a `WebInputEvent::Type::kPointerRawUpdate` for every `kMouseMove` or moved `kTouchMove` touch point. Because `IsRafAlignedEvent()` returns **`false`** for `kPointerRawUpdate`, `QueueEvent()` immediately invokes **`PostTaskToMainThread()`** (`DispatchEvents()`, line `845`). Inside `DispatchEvents()` (lines [`660-696`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/platform/widget/input/main_thread_event_queue.cc#L660-L696)), Blink explicitly **skips over queued rAF-aligned `kMouseMove`/`kTouchMove` events to pluck and dispatch `kPointerRawUpdate` immediately**, stopping only at non-rAF-aligned discrete events (`pointerdown`/`pointerup`) to preserve temporal ordering!

| Dimension | `pointermove` | `pointerrawupdate` |
| :--- | :--- | :--- |
| **Dispatch Cadence** | Frame-aligned (`DispatchRafAlignedInput`), **at most 1× per VSync** (60/120/240 Hz). | **Immediate `PostTaskToMainThread()`**, can fire **multiple times between VSyncs** (up to 1000+ Hz gaming mouse / stylus rate). |
| **Coalescing** | Coalesces all samples within the frame; full sub-frame trajectory recoverable via `e.getCoalescedEvents()`. | Only coalesces if the main thread is busy between consecutive tasks (`AreCoalescablePointerRawUpdateEvents`, lines `120-160`). |
| **Browser Support (Dec 2026)** | All browsers (Baseline Widely Available). | Chrome/Edge 77+ (secure context required ≥ 142), Firefox 148+ full (140–147 partial), **Safari: unsupported**. |
| **Gesture Library Rule** | **Default for all DOM gestures** (drag, pan, pinch, swipe). | **Use ONLY for low-latency `<canvas>` / WebGL / `desynchronized: true` ink drawing** or velocity/kalman pre-integration into typed arrays — **NEVER mutate DOM styles or read layout inside `pointerrawupdate`** (wasted work before VSync + floods main-thread task queue). |

---

### §27.2.3 Long Animation Frames API (LoAF, Chrome 123+)

The **Long Animation Frames API** ([W3C Draft](https://w3c.github.io/long-animation-frames/), [`w3c/long-animation-frames/index.bs`](https://github.com/w3c/long-animation-frames/blob/0162027b1e22c283f3a7763e14be3838ca3f7555/index.bs); Chrome/Edge **123+**, `maxBufferSize = 200` in [`performance.cc#L284`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/performance.cc#L284)) replaces the coarse Long Tasks API by measuring the **entire animation frame** (from the start of the first task requiring a render through layout/paint) whenever its duration is **`≥ 50 ms`** (`kLongAnimationFrameDuration = 50 ms`, [`animation_frame_timing_monitor.cc#L41,L250`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/frame/animation_frame_timing_monitor.cc#L41)) and attributing every participating script whose duration is **`≥ 5 ms`** (`kLongScriptDuration = 5 ms`, line `43, 932`).

#### Verified IDL Fields (`PerformanceLongAnimationFrameTiming` & `PerformanceScriptTiming`)

Verified from Chromium [`performance_long_animation_frame_timing.idl`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/performance_long_animation_frame_timing.idl) and [`performance_script_timing.idl`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/timing/performance_script_timing.idl):

- **Frame-level (`PerformanceLongAnimationFrameTiming`, `entryType: "long-animation-frame"`)**:
  - `startTime`, `duration` (up to `paintTime` / `RenderEndTime()`), `paintTime` & `presentationTime` (via `PaintTimingMixin`, Chrome 145+).
  - `firstUIEventTimestamp`: Creation timestamp of the first UI input event handled during the frame (`0` if no UI event occurred — instant filter for interaction-bearing LoAFs!).
  - `renderStart`: Timestamp when rendering (`rAF`, `ResizeObserver`, etc.) began (`0` for non-rendering long tasks).
  - `styleAndLayoutStart`: Timestamp when Style recalculation and Layout began inside the rendering step.
  - `blockingDuration`: Exact sum of `max(0, taskDuration - 50)` across all tasks in the frame, with the frame's `renderDuration` (`renderEnd - renderStart`) added to the **longest task** ([W3C LoAF `index.bs#L215-L229`](https://github.com/w3c/long-animation-frames/blob/0162027b1e22c283f3a7763e14be3838ca3f7555/index.bs#L215-L229); [Chrome for Developers](https://developer.chrome.com/docs/web-platform/long-animation-frames)):
    - *Worked Example*: Two tasks of `55 ms` and `65 ms` followed by a `20 ms` render → total `duration ≈ 140 ms`, `blockingDuration = (55 - 50) + (65 + 20 - 50) = 5 + 35 = 40 ms`.
  - *(Chromium feature-flagged / newer)*: `styleDuration` & `layoutDuration` (`LongAnimationFrameStyleDuration`, shipped Chrome 158 per MDN BCD).
- **Script-level (`entry.scripts[]`, `PerformanceScriptTiming`, `entryType: "script"`)**:
  - `invokerType`: `"classic-script"` | `"module-script"` | `"event-listener"` | `"user-callback"` | `"resolve-promise"` | `"reject-promise"` *(plus Chromium `"user-entry-point"`)*.
  - `invoker`: Human-readable invocation site — for gesture handlers (`invokerType === "event-listener"`), formatted as `TARGET#id.on<eventType>` (e.g., `DIV#carousel.onpointerup`, [`index.bs#L293-L300`](https://github.com/w3c/long-animation-frames/blob/0162027b1e22c283f3a7763e14be3838ca3f7555/index.bs#L293-L300)).
  - `sourceURL`, `sourceFunctionName`, `sourceCharPosition` *(and `sourceLine` / `sourceColumn` behind `LongAnimationFrameSourceLineColumnInterface`)* — same-origin / CORS-permitted script attribution.
  - `executionStart` (after script compile), `pauseDuration` (time blocked in sync XHR / `alert()`), and **`forcedStyleAndLayoutDuration`** — directly exposes the exact milliseconds spent in synchronous forced reflows (`getBoundingClientRect()`, `offsetWidth`, `getComputedStyle()`) inside your gesture listener!

**Field RUM Attribution Pattern**: To diagnose slow gestures in production, correlate every slow `PerformanceEventTiming` entry (`interactionId > 0`) with any overlapping `long-animation-frame` entry where `loaf.startTime < (event.startTime + event.duration) && (loaf.startTime + loaf.duration) > event.processingStart` (the exact intersection method used by `web-vitals/attribution` v4+ — see §27.4.5 for a complete RUM snippet).

---

## §27.3 Main-Thread Scheduling & Cooperative Yielding

### §27.3.1 `scheduler.yield()` vs. `scheduler.postTask()` vs. `isInputPending()`

JavaScript's run-to-completion event loop means any single task exceeding `~50 ms` (or `> 8.33 ms` during a 120 Hz drag) blocks both input dispatch and frame presentation. Modern scheduling provides three distinct primitives:

1. **`scheduler.yield()`** ([WICG Prioritized Task Scheduling](https://wicg.github.io/scheduling-apis/), Chrome/Edge **129+**, Firefox/Firefox Android **142+**, **Safari: unsupported**):
   - Suspends an `async` function and schedules its continuation onto a **boosted continuation queue** (`WebSchedulingQueueType::kContinuationQueue`, Blink [`dom_scheduler.cc#L154-L194`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/scheduler/dom_scheduler.cc#L154-L194)).
   - Look at Blink's exact priority ladder in [`task_priority.h#L14-L31`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/platform/scheduler/common/task_priority.h#L14-L31) and [`frame_scheduler_impl.cc#L1222-L1237`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/platform/scheduler/main_thread/frame_scheduler_impl.cc#L1222-L1237):

   | Blink `TaskPriority` (0 = highest) | Queue / API Source | Preempts Yielded `user-visible` Work? |
   | :--- | :--- | :---: |
   | `0`–`3` (`kControl` … `kVeryHigh`) | Browser control, compositor/input dispatch, frame rendering | **Yes** |
   | `4` (`kHighPriorityContinuation`) | `scheduler.yield()` inside a `user-blocking` `postTask()` | **Yes** |
   | `5` (`kHighPriority`) | `scheduler.postTask(..., { priority: 'user-blocking' })` | **Yes** |
   | **`6` (`kNormalPriorityContinuation`)** | **`scheduler.yield()` default (from event handlers / `user-visible` tasks)** | *Self (FIFO among yields)* |
   | `7` (`kNormalPriority` / default) | `scheduler.postTask(..., { priority: 'user-visible' })`, `setTimeout(0)`, 3P scripts | **No** (yielded work resumes FIRST!) |
   | `8` (`kLowPriorityContinuation`) | `scheduler.yield()` inside `background` `postTask()` or `requestIdleCallback()` | **No** |
   | `9` (`kLowPriority`) | `scheduler.postTask(..., { priority: 'background' })` | **No** |

   - **Why this beats `setTimeout(0)`**: `setTimeout(0)` drops your continuation at the *back* of the `kNormalPriority` queue behind every queued third-party analytics/ad/timer task (risking starvation and 4 ms nested clamping). `scheduler.yield()` yields cleanly to pending user input and frame paint, then resumes at `kNormalPriorityContinuation` **ahead** of unrelated normal tasks. It also inherits both priority and `AbortSignal` from any enclosing `scheduler.postTask()` (with Firefox 156 fixing inheritance across synchronously-settled `await`s).

2. **`scheduler.postTask(cb, { priority, signal, delay })`** (Chrome/Edge **94+**, Firefox **142+**, **Safari: unsupported**):
   - Explicitly assigns `"user-blocking"`, `"user-visible"` (default), or `"background"` priority, supports dynamic re-prioritization via `TaskController.setPriority()`, and cancels queued work via `AbortSignal` (e.g., aborting stale gesture-end indexing if the user starts a new drag!).

3. **`navigator.scheduling.isInputPending({ includeContinuous })`** (Chrome/Edge **87+**, Firefox & Safari **unsupported** — **DEPRECATED / DO NOT USE IN NEW CODE** per [web.dev](https://web.dev/articles/optimize-long-tasks) & [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Scheduling/isInputPending)):
   - In Blink [`scheduling.cc#L32-L48`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/core/frame/scheduling.cc#L32-L48) and [`pending_user_input.cc#L58-L81`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/renderer/platform/scheduler/main_thread/pending_user_input.cc#L58-L81), passing `{ includeContinuous: false }` (the default) only reports discrete events (`pointerdown`, `keydown`, etc.), ignoring active drags/scrolls. Passing **`{ includeContinuous: true }`** additionally checks the 5 continuous types in `PendingUserInput::IsContinuousEventType()`: `kMouseMove`, `kMouseWheel`, `kTouchMove`, `kPointerMove`, and `kPointerRawUpdate`.
   - **Why Chrome & MDN reversed their recommendation in Oct 2024**: (a) `isInputPending()` can return false negatives even when user input occurred (e.g., cross-origin attribution boundaries or events still in OS/compositor transit); (b) input is not the only reason to yield — animations and frame rendering starve when tasks refuse to yield; and (c) `scheduler.yield()` solves the back-of-queue penalty natively without polling.

#### Cross-Browser Cooperative Yield Helper

```ts
export function yieldToMain(): Promise<void> {
  if ('scheduler' in globalThis && typeof globalThis.scheduler?.yield === 'function') {
    return globalThis.scheduler.yield();
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}
```

---

### §27.3.2 When Yielding Helps vs. When Yielding Breaks Correctness

Yielding is a surgical tool — applying it blindly inside gesture handlers causes subtle, browser-specific bugs.

#### When Yielding **Helps**
- **Commit-first / compute-later on `pointerup` or `click`**: Synchronously apply lightweight visual feedback (e.g., pressed/selected state, drawer snap CSS transition, optimistic checkbox toggle), then `await yieldToMain()` so the browser paints the frame (locking in a low INP!) before running heavy state diffing, search filtering, persistence, or analytics serialization.
- **Chunking background post-gesture work**: Inside a loop processing >500 items triggered by a gesture end, check `performance.now() - sliceStart >= 50` (or `>= 4` if an active animation is running) and `await yieldToMain()`.

#### When Yielding **Hurts / Breaks Web Platform Invariants (NEVER Yield Before These!)**

| API / Action | What Breaks If You `await yieldToMain()` First | Verified Engine / Spec Reason |
| :--- | :--- | :--- |
| **`event.preventDefault()`** | **Silent no-op**; browser executes default scroll, link navigation, context menu, or text selection. | DOM event dispatch completes synchronously before any microtask/macrotask continuation runs. |
| **iOS Safari `.focus()` to open On-Screen Keyboard (OSK)** | Focus ring may move, **but the iOS software keyboard silently refuses to open!** | WebKit [`WebPageIOS.mm#L4215-L4217,L2622`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebKit/WebProcess/WebPage/ios/WebPageIOS.mm#L4215-L4217) guards `m_userIsInteracting` with a stack-scoped `SetForScope` RAII object. Yielding unwinds the stack, flipping `m_userIsInteracting = false` before `ElementDidFocus` IPC is sent! |
| **HTML Transient User Activation APIs** (`window.open()`, `requestFullscreen()`, `navigator.clipboard.write()`, `navigator.share()`, `DeviceOrientationEvent.requestPermission()`, `requestPointerLock()`, `document.requestStorageAccess()`) | Calls throw `NotAllowedError` or are popup-blocked, especially on Safari or under main-thread congestion. | [HTML Standard §6.4](https://html.spec.whatwg.org/multipage/interaction.html#tracking-user-activation): transient activation expires quickly (Blink `kActivationLifespan = 5s` [`user_activation_state.h#L23`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/third_party/blink/public/common/frame/user_activation_state.h#L23); WebKit `maximumIntervalForUserGestureForwarding = 1s` [`UserGestureIndicator.h#L85`](https://github.com/WebKit/WebKit/blob/741227ecb3ea0ecb14d19808eeed958c34cbc203/Source/WebCore/dom/UserGestureIndicator.h#L85)), is globally consumed if another handler runs during the yield, and Safari enforces strict synchronous gesture-stack checks on several APIs. |
| **`element.setPointerCapture(pointerId)`** | Throws `DOMException: InvalidStateError` if the pointer already released (`pointerup`) or cancelled while yielded. | Pointer capture requires an active pointer during the synchronous `pointerdown` / `pointermove` turn. |
| **Critical visual feedback for the *current* interaction** | Yielding *before* toggling the visual state splits the interaction across two frames or leaves the user seeing no visual change on the first paint! | Always apply the minimal visual state change *before* yielding. |

---

## §27.4 Zero-Jank JavaScript & DOM Architecture for 120–240 Hz Gestures

### §27.4.1 High-Refresh-Rate Frame Budgets

Modern touchscreens and stylus displays have shrunk total frame budgets by 2×–4× compared to legacy 60 Hz assumptions:

| Display Refresh Rate | Target Devices (2026) | Total Frame Interval | Browser Overhead (IPC + Style + Composite + Swap) | **Safe JS + DOM Budget per `pointermove` Frame** |
| :--- | :--- | :---: | :---: | :---: |
| **60 Hz** | Budget mobile, external monitors, low-power mode | `16.67 ms` | `~6 ms` | **`≤ 10.0 ms`** |
| **120 Hz** | iPhone/iPad Pro (ProMotion), MacBook Pro, flagship Android LTPO | **`8.33 ms`** | `~3.5–4 ms` | **`≤ 4.0–4.5 ms`** |
| **240 Hz** | Gaming monitors, esports mice, high-rate stylus / Apple Pencil sampling | **`4.17 ms`** | `~2 ms` | **`≤ 1.5–2.0 ms`** |

At 120–240 Hz, **a single `3 ms` minor V8 GC pause (Scavenge) or a single `2.5 ms` forced layout read inside `pointermove` drops a frame immediately.**

---

### §27.4.2 Hot-Path GC Discipline Inside `pointermove`

Inside the continuous `pointermove` loop (which executes 120–240 times per second during every drag), enforce **zero-allocation steady state**:

1. **Pre-allocated `Float64Array` Ring Buffers for Velocity & History**:
   Never do `history.push({ x, y, t })` + `history.filter(...)` or `history.shift()` on every move — that allocates 120–240 short-lived objects/sec plus array resizing, triggering frequent young-generation GC pauses. Instead, allocate a fixed-size typed-array ring buffer once per active pointer (e.g., 16 samples × 3 `Float64` slots `[x, y, t]` = 384 bytes total, zero GC pressure).
2. **Avoid Per-Move Closures, Spread Arrays, and Temporary Strings**:
   - Do **not** bind fresh closures (`requestAnimationFrame(() => update(x, y))`) on every `pointermove`; reuse a single pre-bound class method (`this._onRaf`) and read latest coordinates from mutable scalar fields!
   - Do **not** spread `const pts = [...e.getCoalescedEvents()]`; iterate with a plain indexed `for (let i = 0; i < coalesced.length; i++)` loop.
3. **Zero-Cost Event Dispatch Guard**:
   If a recognizer supports optional hooks (`onPanMove`, `onVelocityUpdate`) or custom DOM events, check `if (this._moveListeners === 0) return;` *before* allocating payload objects or constructing `new CustomEvent(...)`.

---

### §27.4.3 Read/Write Batching, Cached Geometry & Compositor-Only Dragging

1. **Compositor-Only Dragging**:
   - **Animate/drag ONLY compositor-promoted properties**: `transform: translate3d(Xpx, Ypx, 0)` (or individual CSS `translate`, `scale`, `rotate`) and `opacity`. These bypass Style→Layout→Paint on the main thread and execute on the GPU compositor thread!
   - **NEVER mutate layout properties during a drag**: `top`, `left`, `right`, `bottom`, `width`, `height`, `margin`, `padding`. Every mutation invalidates layout across siblings/ancestors and triggers full repaint.
   - **Surgical `will-change: transform`**: Apply `el.style.willChange = 'transform'` **only on `pointerdown`** and clear it (`el.style.willChange = ''`) on `pointerup` / `pointercancel` (or after snap animation finishes). Permanently applying `will-change: transform` across dozens of cards explodes GPU texture memory (VRAM) and causes tile-thrashing on mobile GPUs.
2. **Cache `getBoundingClientRect()` on `pointerdown` + `ResizeObserver`**:
   - Never call `el.getBoundingClientRect()` inside `pointermove`!
   - Measure the container/element geometry **once** when a gesture begins (or lazily via `ResizeObserver` + passive `scroll` invalidation), then compute drag bounds and percentages purely from `clientX - cachedRect.left` in pure arithmetic (`< 0.005 ms`, zero reflow!).

#### Production Zero-Allocation, Compositor-Only Drag Controller

```ts
// Fixed-size Float64Array ring buffer: 16 samples x 3 floats (x, y, timeStamp)
const RING_CAP = 16;
const STRIDE = 3;

export class ZeroJankDragController {
  private readonly el: HTMLElement;
  private readonly ring = new Float64Array(RING_CAP * STRIDE);
  private readonly ac = new AbortController();
  private activeAc: AbortController | null = null;
  private readonly ro: ResizeObserver;

  private activePointerId = -1;
  private rectWidth = 0;
  private rectHeight = 0;
  private rectDirty = true;

  private startX = 0;
  private startY = 0;
  private currX = 0;
  private currY = 0;
  private ringHead = 0;
  private ringCount = 0;
  private rafId = 0;

  // Pre-bound once to guarantee zero per-move closure allocations
  private readonly flushFrame = (): void => {
    this.rafId = 0;
    const dx = this.currX - this.startX;
    const dy = this.currY - this.startY;
    // Compositor-only transform write — zero Layout, zero Paint
    this.el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  };

  constructor(el: HTMLElement) {
    this.el = el;
    // Declarative touch-action avoids non-passive touchstart Input Delay
    this.el.style.touchAction = 'none';

    this.ro = new ResizeObserver((entries) => {
      const box = entries[0]?.borderBoxSize?.[0];
      if (box) {
        this.rectWidth = box.inlineSize;
        this.rectHeight = box.blockSize;
        this.rectDirty = false;
      } else {
        this.rectDirty = true;
      }
    });
    this.ro.observe(this.el);

    this.el.addEventListener('pointerdown', this.onDown, { signal: this.ac.signal });
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (!e.isPrimary || this.activePointerId !== -1) return;
    this.activePointerId = e.pointerId;
    this.el.setPointerCapture(e.pointerId); // Synchronous — NEVER yield before this!

    // Read geometry BEFORE any style writes (zero forced reflow)
    if (this.rectDirty) {
      const r = this.el.getBoundingClientRect();
      this.rectWidth = r.width;
      this.rectHeight = r.height;
      this.rectDirty = false;
    }

    this.startX = this.currX = e.clientX;
    this.startY = this.currY = e.clientY;
    this.ringHead = 0;
    this.ringCount = 0;
    this.pushSample(e.clientX, e.clientY, e.timeStamp);

    // Promote layer only for the duration of the active drag
    this.el.style.willChange = 'transform';

    // Lazy window/element listeners attached ONLY while pointer is active
    this.activeAc = new AbortController();
    const sig = this.activeAc.signal;
    this.el.addEventListener('pointermove', this.onMove, { signal: sig });
    this.el.addEventListener('pointerup', this.onEnd, { signal: sig });
    this.el.addEventListener('pointercancel', this.onEnd, { signal: sig });
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;

    // Ingest high-rate coalesced samples without spreading or allocating arrays
    const coalesced = e.getCoalescedEvents?.();
    if (coalesced && coalesced.length > 0) {
      for (let i = 0; i < coalesced.length; i++) {
        const pt = coalesced[i];
        this.pushSample(pt.clientX, pt.clientY, pt.timeStamp);
      }
    } else {
      this.pushSample(e.clientX, e.clientY, e.timeStamp);
    }

    this.currX = e.clientX;
    this.currY = e.clientY;

    // Schedule at most one DOM write per frame (same frame — pointermove runs before rAF!)
    if (this.rafId === 0) {
      this.rafId = requestAnimationFrame(this.flushFrame);
    }
  };

  private readonly onEnd = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;
    this.activePointerId = -1;
    this.activeAc?.abort();
    this.activeAc = null;
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    const { vx, vy } = this.computeVelocity(e.timeStamp);
    // Commit immediate visual end-state before yielding for heavy persistence/analytics
    this.el.style.willChange = '';
    void this.persistDragResultAsync(vx, vy);
  };

  private pushSample(x: number, y: number, t: number): void {
    const base = this.ringHead * STRIDE;
    this.ring[base] = x;
    this.ring[base + 1] = y;
    this.ring[base + 2] = t;
    this.ringHead = (this.ringHead + 1) & (RING_CAP - 1);
    if (this.ringCount < RING_CAP) this.ringCount++;
  }

  private computeVelocity(now: number): { vx: number; vy: number } {
    if (this.ringCount < 2) return { vx: 0, vy: 0 };
    const newestIdx = (this.ringHead - 1 + RING_CAP) & (RING_CAP - 1);
    const nx = this.ring[newestIdx * STRIDE];
    const ny = this.ring[newestIdx * STRIDE + 1];
    const nt = this.ring[newestIdx * STRIDE + 2];

    // Look back up to 100 ms inside the ring buffer
    let oldIdx = newestIdx;
    for (let i = 1; i < this.ringCount; i++) {
      const idx = (newestIdx - i + RING_CAP) & (RING_CAP - 1);
      if (now - this.ring[idx * STRIDE + 2] > 100) break;
      oldIdx = idx;
    }
    const dt = nt - this.ring[oldIdx * STRIDE + 2];
    if (dt <= 0) return { vx: 0, vy: 0 };
    return {
      vx: (nx - this.ring[oldIdx * STRIDE]) / dt,     // px/ms
      vy: (ny - this.ring[oldIdx * STRIDE + 1]) / dt, // px/ms
    };
  }

  private async persistDragResultAsync(vx: number, vy: number): Promise<void> {
    // Allow browser to paint the pointerup frame first (protects INP!)
    if ('scheduler' in globalThis && typeof globalThis.scheduler?.yield === 'function') {
      await globalThis.scheduler.yield();
    } else {
      await new Promise((r) => setTimeout(r, 0));
    }
    // Non-visual analytics / state persistence safely runs in the next task
    void vx; void vy; void this.rectWidth; void this.rectHeight;
  }

  destroy(): void {
    this.activeAc?.abort();
    this.ac.abort();
    this.ro.disconnect();
    if (this.rafId !== 0) cancelAnimationFrame(this.rafId);
  }
}
```

---

### §27.4.4 Listener Lifecycle & Memory Hygiene

- **Lazy Global Listeners (`activePointers.size > 0`)**: Never attach permanent `window.addEventListener('pointermove', ...)` listeners at module load. Even an empty `pointermove` listener on `window` wakes the main thread on every mouse move across the entire page. Attach `window` move/up/cancel listeners *only* when `activePointers.size` transitions `0 → 1`, and detach them immediately on `1 → 0`.
- **Single-Signal `AbortController` Teardown**: Passing `{ signal: controller.signal }` to every `addEventListener` guarantees atomic cleanup on `destroy()` without storing references to bound handler functions or risking mismatched capture/passive options on `removeEventListener`.
- **`WeakMap` / `WeakSet` Element Metadata**: Store per-element gesture recognizer state, cached rects, or recognizer instances in a `WeakMap<Element, ElementGestureState>` (never a `Map<Element, ...>` or global array). When an SPA unmounts a route or virtualized list row without explicitly calling `.destroy()`, detached DOM subtrees garbage-collect cleanly instead of leaking megabytes of DOM + closure retainers.

---

### §27.4.5 Benchmarking, DevTools Profiling & Field Telemetry Snippet

#### Chrome DevTools Performance Panel Workflow
1. **Live Metrics Screen** (Chrome 129+, [DevTools Reference](https://developer.chrome.com/docs/devtools/performance/reference)): Immediately displays real-time local INP with per-interaction 3-phase breakdown table (`Input delay`, `Processing duration`, `Presentation delay`) and optional CrUX field comparison. Always enable **4× or 6× CPU throttling** (calibrated to mid-tier mobile) before recording!
2. **Interactions Track**: Displays every user interaction bar with whiskers for **Input Delay** (left whisker), **Processing Duration** (solid bar), and **Presentation Delay** (right whisker); red warning triangles flag interactions exceeding `200 ms`.
3. **Insights Sidebar** ([Chrome Blog](https://developer.chrome.com/blog/devtools-insights-sidebar)):
   - **`INP by phase`**: Overlays Input/Processing/Presentation subparts directly over the Main thread flame chart.
   - **`Forced reflow`**: Flags exact JS stack frames where interleaved DOM writes + reads (`getBoundingClientRect`, `offsetWidth`) triggered synchronous layout.
   - **`Optimize DOM size`** & **`Enable CSS selector stats`** (Capture Settings): Isolates slow `Recalculate Style` caused by broad selectors during drag class toggles.
4. **Frames Track**: Shows dropped frames (red striped) and partially presented frames during continuous `pointermove` drags.

#### Field RUM Telemetry Snippet (Gesture INP + LoAF Attribution + Drag Frame-Drop Rate)

```ts
// 1. Collect LoAF entries in a rolling buffer (Chrome 123+)
const recentLoafs: PerformanceLongAnimationFrameTiming[] = [];
if (PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) {
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as PerformanceLongAnimationFrameTiming[]) {
      recentLoafs.push(entry);
      if (recentLoafs.length > 50) recentLoafs.shift();
    }
  }).observe({ type: 'long-animation-frame', buffered: true });
}

// 2. Observe Event Timing (Baseline Newly Available: Chrome 96+, Firefox 144+, Safari 26.2+)
if ('PerformanceEventTiming' in globalThis && 'interactionId' in PerformanceEventTiming.prototype) {
  const byInteraction = new Map<number, PerformanceEventTiming>();

  const eventObserver = new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as PerformanceEventTiming[]) {
      if (entry.interactionId === 0) continue; // Ignore non-interaction events (mousedown, touchstart, pointercancel)

      const prev = byInteraction.get(entry.interactionId);
      if (!prev || entry.duration > prev.duration) {
        byInteraction.set(entry.interactionId, entry);
      }

      if (entry.duration >= 104) {
        const inputDelay = entry.processingStart - entry.startTime;
        const processingDuration = entry.processingEnd - entry.processingStart;
        const presentationDelay = Math.max(0, entry.startTime + entry.duration - entry.processingEnd);

        // Correlate intersecting LoAF scripts (if supported)
        const endTime = entry.startTime + entry.duration;
        const culprits = recentLoafs
          .filter((l) => l.startTime < endTime && l.startTime + l.duration > entry.processingStart)
          .flatMap((l) => l.scripts)
          .filter((s) => s.duration >= 5)
          .map((s) => ({
            invokerType: s.invokerType,
            invoker: s.invoker,
            sourceURL: s.sourceURL,
            fn: s.sourceFunctionName,
            dur: Math.round(s.duration),
            forcedLayout: Math.round(s.forcedStyleAndLayoutDuration),
          }));

        // Beacon slow gesture interactions (segment by UA/engine in analytics!)
        console.debug('[Gesture-INP]', {
          event: entry.name, // pointerdown | pointerup | click
          duration: entry.duration,
          inputDelay: Math.round(inputDelay),
          processingDuration: Math.round(processingDuration),
          presentationDelay: Math.round(presentationDelay),
          interactionId: entry.interactionId,
          culprits,
        });
      }
    }
  });

  // Always pair 'event' (min 16ms) with 'first-input' (captures <16ms first interaction)
  eventObserver.observe({ type: 'event', buffered: true, durationThreshold: 16 });
  eventObserver.observe({ type: 'first-input', buffered: true });
}

// 3. Active-Drag Frame Drop Monitor (measures jank during pointermove, which INP excludes!)
export function createDragFrameMeter() {
  let lastTs = 0;
  let totalFrames = 0;
  let droppedFrames = 0; // frames exceeding 1.5x expected interval (e.g. >12.5ms @120Hz or >25ms @60Hz)
  let rafId = 0;
  const expectedFrameMs = 16.67; // or calibrate dynamically from min delta

  const tick = (ts: number) => {
    if (lastTs > 0) {
      totalFrames++;
      if (ts - lastTs > expectedFrameMs * 1.5) droppedFrames++;
    }
    lastTs = ts;
    rafId = requestAnimationFrame(tick);
  };

  return {
    start() { lastTs = 0; totalFrames = 0; droppedFrames = 0; rafId = requestAnimationFrame(tick); },
    stop() {
      cancelAnimationFrame(rafId);
      return { totalFrames, droppedFrames, dropRate: totalFrames ? droppedFrames / totalFrames : 0 };
    },
  };
}
```

---

## §27.5 Workaround & Testing Actionability Summary

### §27.5.1 Actionable Workaround Matrix

| Bottleneck / Spec Hazard | Affected Engines | Root Cause | Actionable Workaround / Architecture | Status (Dec 2026) | Test Tier |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Non-passive `touchstart`/`touchmove` inflating Input Delay** | All engines (especially Chromium Android & Safari iOS) | Compositor waits on main thread for `preventDefault()` ACK before starting scroll (`InputHandlerProxy`). | Use Pointer Events + CSS `touch-action` (`pan-y`, `pan-x`, `manipulation`, `none`); force `{ passive: true }` on all touch/wheel listeners that never cancel. | **Stable Best Practice** | Tier 1 (Unit/Lint) + Tier 2 (Playwright CDP trace) |
| **Custom drags (`touch-action: none`) unexpectedly hitting INP** | Chrome 96+, Firefox 144+, Safari 26.2+ | `pointerdown` + `pointerup` share a non-zero `interactionId` whenever `pointercancel` does NOT fire. | Scope `touch-action: none` strictly to drag handles; keep `pointerdown` & `pointerup` work `< 4 ms`; defer heavy snap/persistence past `scheduler.yield()`. | **Spec-Mandated Behavior** | Tier 2 (Playwright INP gate) + Tier 3 (RUM) |
| **Forced synchronous reflow inside `pointerdown`/`pointermove`/`pointerup`** | All engines | Reading `getBoundingClientRect()` / `offsetWidth` / `getComputedStyle()` after DOM/style writes triggers sync layout (`forcedStyleAndLayoutDuration`). | Cache rects on `pointerdown` *before* writes + update via `ResizeObserver`; batch DOM writes in single pre-bound `rAF` using `transform: translate3d(...)`. | **Stable Best Practice** | Tier 2 (LoAF `forcedStyleAndLayoutDuration === 0` test) |
| **Safari lacks `scheduler.yield()` & `scheduler.postTask()`** | Safari / Safari iOS (all iOS browsers) | WebKit has not shipped Prioritized Task Scheduling as of Dec 2026. | Wrap `scheduler.yield()` with `setTimeout(0)` fallback; NEVER yield before `preventDefault()`, `.focus()` (iOS OSK), `setPointerCapture()`, or transient-activation APIs. | **Active Polyfill Required** | Tier 1 (Unit) + Tier 3 (Physical iOS Safari test) |
| **Safari lacks `long-animation-frame` & `pointerrawupdate`** | Safari / Safari iOS (LoAF also missing in Firefox) | Chromium-only LoAF; Chromium + Firefox 148+ `pointerrawupdate`. | Feature-detect `PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')`; use `pointermove` + `getCoalescedEvents()` as cross-browser baseline. | **Active Feature Guard** | Tier 1 (Feature-detection unit tests) |
| **WebKit multi-touch `interactionId` clobbering** | Safari 26.2+ (macOS & iOS) | Single `std::optional m_pendingPointerDown` slot (`LocalDOMWindow.h:487-490`) flushes earlier finger with `interactionId = 0` on second `pointerdown`. | Do not assert 1:1 `interactionId` parity for concurrent multi-touch pinch gestures on WebKit; track pinch performance separately via `rAF` drag frame-drop meter. | **Open WebKit `FIXME`** | Tier 3 (Real iOS/macOS WebKit awareness) |
| **Cross-engine INP baseline shift (`presentationTime` vs `paintTime`)** | Chrome vs. Firefox 144+ & Safari 26.2+ | Chrome measures to Viz `presentationTime`; Firefox & Safari stop at main-thread `paintTime`. | Always segment RUM INP p75 dashboards by browser engine; maintain a separate Chromium-only series for CrUX correlation. | **Known Spec/Engine Gap** | Tier 3 (Field RUM telemetry validation) |
| **Detached DOM leaks & permanent `window` `pointermove` overhead** | All engines | Global `pointermove` wakes main thread continuously; strong `Map<Element, ...>` pins detached SPA trees. | Attach `window` listeners lazily while `activePointers.size > 0`; tear down via `AbortController`; store element state in `WeakMap`. | **Stable Best Practice** | Tier 2 (Playwright heap-snapshot / GC leak test) |

---

### §27.5.2 Mandatory Performance & INP Regression Test Suite for Gesture Libraries

Every production gesture library should gate CI merges on six concrete automated tests:

1. **CPU-Throttled Tap & Drag INP Gate (Playwright + CDP `Emulation.setCPUThrottlingRate(4)`)**:
   - Register a `PerformanceObserver({ type: 'event', durationThreshold: 16 })` before running synthetic pointer taps AND `touch-action: none` drags (50 steps + release).
   - Assert every `pointerdown`, `pointerup`, and `click` entry with `interactionId > 0` has `duration <= 104 ms` (and `processingEnd - processingStart <= 16 ms` at 4× CPU throttle).
2. **Zero Forced-Reflow LoAF Assertion (Chromium CI)**:
   - Register a `PerformanceObserver({ type: 'long-animation-frame' })` during rapid tap/drag/pinch stress sequences.
   - Assert zero LoAF scripts attributable to the gesture library report `forcedStyleAndLayoutDuration > 0`.
3. **Passive Listener & Compositor Scroll Integrity Check**:
   - Instrument `EventTarget.prototype.addEventListener` in a test harness and assert the gesture library registers **zero** `{ passive: false }` listeners on `touchstart`, `touchmove`, or `wheel` (relying strictly on Pointer Events + CSS `touch-action`).
4. **120 Hz Hot-Path Allocation & Frame-Time Budget Benchmark**:
   - Dispatch 1,000 synthetic `pointermove` events in a tight benchmark loop (with CDP `HeapProfiler.collectGarbage` before/after + `performance.measure`).
   - Assert mean handler execution time `< 0.2 ms` (leaving >95% of the `8.33 ms` 120 Hz budget for application rendering) and near-zero steady-state JS heap delta (`< 50 KB` across 1,000 moves — verifying ring-buffer reuse and zero per-move closure/array churn).
5. **Synchronous Invariant Protection Tests (No Premature Yielding)**:
   - Assert that inside `pointerdown` / `click` handlers: (a) `event.defaultPrevented` is synchronously `true` immediately after dispatch when configured; (b) `el.hasPointerCapture(pointerId)` is synchronously `true` on `pointerdown`; and (c) on real iOS Safari / WebKit, focusing an `<input>` inside a tap gesture raises the software keyboard without an intervening `await`.
6. **Detached-DOM Memory Leak & Lazy-Listener Teardown Test**:
   - Mount 500 gesture-attached elements, perform a pointer gesture on each, remove them from the DOM *without* calling `destroy()`, trigger GC (`--js-flags=--expose-gc` / CDP `HeapProfiler.collectGarbage`), and verify via `FinalizationRegistry` / `WeakRef` that all 500 elements and their gesture states are collected and zero `window` `pointermove` listeners remain active when `activePointers.size === 0`.

---

**Navigation:** [← Ch. 25: Reference TypeScript Gesture Engine, Recipes, CSS & 50 Anti-Patterns](../part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md) | [Master Index](../README.md) | [Ch. 27: Shadow DOM, Iframes/OOPIFs, Top-Layer, Focus & HTML5 DnD →](../part_3_web_standards_and_css/27_shadow_dom_iframes_top_layer_focus_and_dnd.md)
