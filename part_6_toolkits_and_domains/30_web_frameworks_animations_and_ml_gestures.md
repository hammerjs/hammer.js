<!-- Part 6 · Cross-Platform Toolkits & Specialized Domains | Chapter 30 | Internal Section Prefix: §31 -->
> **Part 6 · Cross-Platform Toolkits & Specialized Domains · Chapter 30** *(Internal section prefix: `§31`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 31: Frontend Framework Event Systems, Gesture-Driven Animation Pipelines & Probabilistic/ML Gesture Recognition

*(Chapter 30 — Internal Prefix `§31`)*

> **Source Verification Basis (Inspected December 2026)**
> - **React (`facebook/react`):** `v19.3.1` (`main@`[`bd1b10d824`](https://github.com/facebook/react/commit/bd1b10d8245dafb4aa78bd459ea546464fd0faa0)) — `DOMPluginEventSystem.js`, `DOMEventProperties.js`, `EventListener.js`, `ReactDOMEventListener.js`, `EnterLeaveEventPlugin.js`, `ReactStartTransition.js`.
> - **Angular (`angular/angular`):** `v22.3.3` (`main@`[`5dd2c450a1`](https://github.com/angular/angular/commit/5dd2c450a1caaaadb11ccdb9b323b3f152883375)) — `zoneless_scheduling_impl.ts`, `dom_events.ts`, `ng_zone.ts`, `render3/instructions/listener.ts`, `render3/view/listeners.ts`, `render3/instructions/mark_view_dirty.ts`, `zone.js/lib/browser/event-target.ts`, `zone.js/lib/zone.configurations.api.ts`.
> - **Vue 3 (`vuejs/core`):** `v3.5.47` (`main@`[`c38f697f17`](https://github.com/vuejs/core/commit/c38f697f17840716c2ce6cdaba26ed7853b1c1e3)) — `runtime-dom/src/modules/events.ts`, `compiler-dom/src/transforms/vOn.ts`.
> - **Svelte 5 (`sveltejs/svelte`):** `svelte@5.60.2` (`main@`[`d404d7ac04`](https://github.com/sveltejs/svelte/commit/d404d7ac04e577cb0c2f8acd44a19c685ce8cb82)) — `packages/svelte/src/utils.js`, `packages/svelte/src/internal/client/dom/elements/events.js`.
> - **SolidJS (`ryansolid/dom-expressions` & `solidjs/solid`):** `dom-expressions` `main@`[`c80c6289b7`](https://github.com/ryansolid/dom-expressions/commit/c80c6289b7945505e98b62bcae0a90414bb0770e) (`constants.js`, `client.js`); `solidjs/solid` (`@solidjs/universal@2.0.5`).
> - **Lit (`lit/lit`):** `main@`[`b17fb14470`](https://github.com/lit/lit/commit/b17fb14470c69a68205c10b69451883da07f4dde) — `packages/reactive-element/src/decorators/event-options.ts`.
> - **Chromium / ChromeOS / Android Palm Rejection (`chromium/chromium`):** `main@`[`81385fb2a4`](https://github.com/chromium/chromium/commit/81385fb2a4c714b5594d13d3bdcc8c7017241643) — `ui/events/ozone/evdev/touch_filter/neural_stylus_palm_detection_filter*.cc/.h`, `heatmap_palm_detection_filter.h`, `palm_detection_filter_factory.cc`, `palm_model/onedevice_train_palm_detection_filter_*.cc/.h`.
> - **Android AOSP SystemUI (`aosp-mirror/platform_frameworks_base`):** `main@`[`1cdfff555f`](https://github.com/aosp-mirror/platform_frameworks_base/commit/1cdfff555f4a21f71ccc978290e2e212e2f8b168) — `EdgeBackGestureHandler.java`, `BackGestureTfClassifierProvider.java`.
> - **W3C / WHATWG Specs & Baseline Compatibility (December 2026):** `w3c/csswg-drafts@`[`35ceacb13f`](https://github.com/w3c/csswg-drafts/commit/35ceacb13fbcfd73d313e9db364bd254e9d8f7ef) (Web Animations L1/L2, Scroll-Driven Animations L1, CSS View Transitions L1/L2), `whatwg/html@`[`1c556c5897`](https://github.com/whatwg/html/commit/1c556c5897b7448c6dd1b9adc20305547168499a) (`NavigateEvent.hasUAVisualTransition`, `PopStateEvent.hasUAVisualTransition`, `PageSwapEvent`, `PageRevealEvent`, `connectedMoveCallback`), MDN Web Docs & Web Platform Status.
> - **Peer-Reviewed Literature & Official Hardware Docs:** Sakoe & Chiba (1978), Itakura (1975), Rabiner (1989), Lee & Kim (1999), Keogh & Ratanamahatana (2005), Wobbrock et al. (2007), Vatavu et al. (2018), Nishida, Ikematsu et al. (*PredicTaps*, PACMHCI / MobileHCI 2023, DOI [`10.1145/3604271`](https://doi.org/10.1145/3604271), [`arXiv:2408.02525`](https://arxiv.org/abs/2408.02525)), Apple Newsroom (Series 9 Double Tap, Sept 2023), Google AI Edge LiteRT Docs (Dec 2026).

---

## Table of Contents

- [31.1 Frontend Framework Event Systems & Gesture Integration Traps](#311-frontend-framework-event-systems--gesture-integration-traps)
  - [31.1.1 React (17 / 18 / 19 — `facebook/react`)](#3111-react-17--18--19--facebookreact)
  - [31.1.2 Angular (`angular/angular` — `Zone.js` to Zoneless v18–v22+)](#3112-angular-angularangular--zonejs-to-zoneless-v18v22)
  - [31.1.3 Vue 3 (`vuejs/core`)](#3113-vue-3-vuejscore)
  - [31.1.4 Svelte 5 (`sveltejs/svelte`) & SolidJS (`dom-expressions`)](#3114-svelte-5-sveltejssvelte--solidjs-dom-expressions)
  - [31.1.5 Web Components & Lit (`lit/lit`)](#3115-web-components--lit-litlit)
  - [31.1.6 Framework Gesture Integration Comparison Matrix](#3116-framework-gesture-integration-comparison-matrix)
- [31.2 Gesture-Driven Modern Web Animation Pipelines](#312-gesture-driven-modern-web-animation-pipelines)
  - [31.2.1 Web Animations API (WAAPI — `Element.animate()`) Gesture Scrubbing](#3121-web-animations-api-waapi--elementanimate-gesture-scrubbing)
  - [31.2.2 CSS Scroll-Driven Animations (`ScrollTimeline` / `ViewTimeline`) + `scroll-snap` + `scrollend`](#3122-css-scroll-driven-animations-scrolltimeline--viewtimeline--scroll-snap--scrollend)
  - [31.2.3 View Transitions API (`document.startViewTransition` & MPA `@view-transition`)](#3123-view-transitions-api-documentstartviewtransition--mpa-view-transition)
- [31.3 Probabilistic, Statistical & Production OS ML Gesture Recognition](#313-probabilistic-statistical--production-os-ml-gesture-recognition)
  - [31.3.1 Why Deterministic Thresholds & `$1`/`$Q` Fail in Production](#3131-why-deterministic-thresholds--1q-fail-in-production)
  - [31.3.2 Classical Probabilistic & Sequence Algorithms (DTW, HMM, Bayesian Early Prediction)](#3132-classical-probabilistic--sequence-algorithms-dtw-hmm-bayesian-early-prediction)
  - [31.3.3 Production OS On-Device ML Gesture Models (Source-Verified)](#3133-production-os-on-device-ml-gesture-models-source-verified)
  - [31.3.4 Web On-Device ML Options & The 120 Hz Latency Budget](#3134-web-on-device-ml-options--the-120-hz-latency-budget)
- [31.4 Engineering Decision Checklist & Test Matrix](#314-engineering-decision-checklist--test-matrix)
  - [31.4.1 Engineering Decision Checklist](#3141-engineering-decision-checklist)
  - [31.4.2 Verification & Deterministic Replay Test Matrix](#3142-verification--deterministic-replay-test-matrix)

---

## 31.1 Frontend Framework Event Systems & Gesture Integration Traps

A pointer or touch gesture engine that works flawlessly in vanilla DOM frequently breaks—silently dropping `preventDefault()`, reordering `stopPropagation()`, triggering 120 Hz full-tree re-renders, or leaking listeners—the moment it is mounted inside a modern frontend framework. These failures stem from **four architectural divergences** across frameworks: (1) where native DOM listeners are attached (global delegation vs. root delegation vs. direct element binding), (2) whether touch/wheel listeners are forced `{ passive: true }`, (3) how synthetic propagation interacts with Portals, Shadow DOM, and native `addEventListener`, and (4) how the framework schedules rendering and lifecycle teardown.

---

### 31.1.1 React (17 / 18 / 19 — `facebook/react`)

#### 1. Root Event Delegation Migration (React 17+) & `stopPropagation()` Asymmetry

Prior to React 17, React attached its single delegated event listener per event type to `document`. Starting in React 17 (and continuing unchanged through React 18 and React 19.3.1), [`listenToAllSupportedEvents(rootContainerElement)`](https://github.com/facebook/react/blob/bd1b10d8245dafb4aa78bd459ea546464fd0faa0/packages/react-dom-bindings/src/events/DOMPluginEventSystem.js#L432-L459) attaches both bubble and capture listeners directly to the **React root container element** (typically `#root`), leaving only `selectionchange` on `ownerDocument`:

```js
// facebook/react @ bd1b10d824 — packages/react-dom-bindings/src/events/DOMPluginEventSystem.js:432-444
export function listenToAllSupportedEvents(rootContainerElement: EventTarget) {
  if (!(rootContainerElement as any)[listeningMarker]) {
    (rootContainerElement as any)[listeningMarker] = true;
    allNativeEvents.forEach(domEventName => {
      if (domEventName !== 'selectionchange') {
        if (!nonDelegatedEvents.has(domEventName)) {
          listenToNativeEvent(domEventName, false, rootContainerElement);
        }
        listenToNativeEvent(domEventName, true, rootContainerElement);
      }
    });
    // ... selectionchange attached separately to ownerDocument
```

This creates a **two-way `stopPropagation()` asymmetry** whenever a gesture library mixes native DOM listeners with React JSX handlers:

| Direction | Mechanism | Failure Mode |
| --- | --- | --- |
| **React JSX handler calls `e.stopPropagation()`** | React's synthetic `stopPropagation()` also calls `nativeEvent.stopPropagation()` while the native bubble phase is paused at `rootContainerElement`. | Native bubble listeners on `document` or `window` (e.g., global gesture cancellation, drag-end `window.addEventListener('pointerup', ...)` without pointer capture) **never fire**! Capture listeners on `window`/`document` still fire first. |
| **Inner native listener calls `nativeEvent.stopPropagation()`** | Stops native bubbling *inside* the React subtree before the event reaches `rootContainerElement`. | **All React bubble handlers (`onPointerDown`, `onClick`) on that element and its React ancestors are silently starved.** However, React capture handlers (`onPointerDownCapture`) attached to `rootContainerElement` *already fired* during the native capture phase. |
| **Nested React roots or micro-frontends** | Each `createRoot()` calls `listenToAllSupportedEvents` on its own container. | Stopping propagation in a child React root prevents bubbling to a parent React root—the intended React 17 isolation fix—but breaks libraries assuming a single `document`-wide event stream. |

**Mitigation:** For gesture drag lifecycles (`pointermove` / `pointerup` / `pointercancel`), prefer **`el.setPointerCapture(e.pointerId)`** over global `window` listeners; when a global fallback listener on `window` is unavoidable (e.g., third-party outside-click dismissal), attach it with `{ capture: true }`.

#### 2. The Infamous Passive `onTouchStart` / `onTouchMove` / `onWheel` Trap

In [`addTrappedEventListener()`](https://github.com/facebook/react/blob/bd1b10d8245dafb4aa78bd459ea546464fd0faa0/packages/react-dom-bindings/src/events/DOMPluginEventSystem.js#L461-L490), React explicitly forces **`{ passive: true }`** on both capture and bubble root listeners for `touchstart`, `touchmove`, and `wheel`:

```js
// facebook/react @ bd1b10d824 — packages/react-dom-bindings/src/events/DOMPluginEventSystem.js:475-490
let isPassiveListener: void | boolean = undefined;
if (passiveBrowserEventsSupported) {
  // Browsers introduced an intervention, making these events
  // passive by default on document. React doesn't bind them
  // to document anymore, but changing this now would undo
  // the performance wins from the change. So we emulate
  // the existing behavior manually on the roots now.
  // https://github.com/facebook/react/issues/19651
  if (
    domEventName === 'touchstart' ||
    domEventName === 'touchmove' ||
    domEventName === 'wheel'
  ) {
    isPassiveListener = true;
  }
}
```

Those flags flow directly into [`addEventCaptureListenerWithPassiveFlag`](https://github.com/facebook/react/blob/bd1b10d8245dafb4aa78bd459ea546464fd0faa0/packages/react-dom-bindings/src/events/EventListener.js#L28-L39) and [`addEventBubbleListenerWithPassiveFlag`](https://github.com/facebook/react/blob/bd1b10d8245dafb4aa78bd459ea546464fd0faa0/packages/react-dom-bindings/src/events/EventListener.js#L41-L51) (`target.addEventListener(eventType, listener, { passive: true })`).

**Consequence:** Calling `e.preventDefault()` inside React JSX props `onTouchStart`, `onTouchMove`, `onTouchStartCapture`, `onTouchMoveCapture`, `onWheel`, or `onWheelCapture` **always fails** and emits Chromium's console intervention error:

> `Unable to preventDefault inside passive event listener invocation.`

React provides **no JSX syntax** to declare a non-passive listener. There are only two valid production solutions:
1. **For touch gestures (recommended):** Declare CSS `touch-action: none` (or `pan-y` / `pan-x`) on the gesture surface and listen to **Pointer Events** (`onPointerDown` / `onPointerMove`) instead of canceling `touchmove` in JS. (Pointer Events cannot cancel scrolling via `preventDefault()` anyway—scroll arbitration is owned by `touch-action`, see §4 & §13.)
2. **When dynamic JS cancellation is mandatory** (e.g., trackpad pinch-zoom `wheel` with `e.ctrlKey`, or conditional directional touch lock in Safari where `touch-action` is insufficient): attach a **native listener via `useEffect` + `ref`** with `{ passive: false }`:

```tsx
useEffect(() => {
  const el = surfaceRef.current;
  if (!el) return;
  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey) {
      e.preventDefault(); // Legal: non-passive native listener
      applyTrackpadPinchZoom(e.deltaY, e.clientX, e.clientY);
    }
  };
  el.addEventListener('wheel', onWheel, { passive: false });
  return () => el.removeEventListener('wheel', onWheel);
}, []);
```

#### 3. Pointer Events, Synthetic Fiber Bubbling & Portals

React added native Pointer Events in **React 16.4**. Contrary to legacy lore about a standalone `PointerEventPlugin`, modern React (`17`–`19`) registers all core pointer events through **`SimpleEventPlugin`** ([`DOMEventProperties.js:68-93`](https://github.com/facebook/react/blob/bd1b10d8245dafb4aa78bd459ea546464fd0faa0/packages/react-dom-bindings/src/events/DOMEventProperties.js#L68-L93))—generating both bubble and capture props (`onPointerDown` / `onPointerDownCapture`, `onPointerMove`, `onPointerUp`, `onPointerCancel`, `onPointerOver`, `onPointerOut`, `onGotPointerCapture`, `onLostPointerCapture`)—while **`EnterLeaveEventPlugin`** ([`EnterLeaveEventPlugin.js:34-39`](https://github.com/facebook/react/blob/bd1b10d8245dafb4aa78bd459ea546464fd0faa0/packages/react-dom-bindings/src/events/plugins/EnterLeaveEventPlugin.js#L34-L39)) synthesizes `onPointerEnter` and `onPointerLeave` directly from `pointerover`/`pointerout`.

Two subtle integration traps arise in pointer-driven React UIs:
1. **React Portals bubble through the Fiber tree, NOT the DOM tree:** [`getParent()`](https://github.com/facebook/react/blob/bd1b10d8245dafb4aa78bd459ea546464fd0faa0/packages/react-dom-bindings/src/events/DOMPluginEventSystem.js#L881-L898) and [`accumulateSinglePhaseListeners`](https://github.com/facebook/react/blob/bd1b10d8245dafb4aa78bd459ea546464fd0faa0/packages/react-dom-bindings/src/events/DOMPluginEventSystem.js#L860-L879) traverse `instance.return` (React's Fiber parent pointer) rather than `node.parentNode`. Consequently:
   - A `pointerdown` inside `createPortal(<Modal />, document.body)` bubbles up to JSX `onPointerDown` handlers on the React parent that rendered the Portal—even though the `<Modal />` DOM node sits outside that parent's DOM subtree!
   - Conversely, a **native DOM gesture listener** attached to the parent's `ref.current` via `addEventListener` does **not** see events originating inside the Portal, whereas a React `onPointerDown` on the exact same element **does**. Always guard parent gesture handlers with `if (!e.currentTarget.contains(e.target as Node)) return;` when Portals may be descendants.
2. **`setPointerCapture` target identity:** Inside `onPointerDown`, always call `e.currentTarget.setPointerCapture(e.pointerId)` (not `e.target`, which may be an inner `<svg>` or text-wrapping `<span>` that unmounts mid-drag!). Because React 17+ removed event pooling, accessing `e.pointerId` and `e.currentTarget` synchronously is safe, though `e.currentTarget` is still cleared to `null` after dispatch—capture a local `const target = e.currentTarget` before any async continuation.

#### 4. React 18/19 Event Priorities, Concurrent Rendering (`startTransition`, `flushSync`) & `StrictMode`

In [`getEventPriority()`](https://github.com/facebook/react/blob/bd1b10d8245dafb4aa78bd459ea546464fd0faa0/packages/react-dom-bindings/src/events/ReactDOMEventListener.js#L312-L392), React assigns different scheduler priorities to gesture phases:

- **`DiscreteEventPriority`** (`ReactDOMEventListener.js:339-350`): `pointerdown`, `pointerup`, `pointercancel`, `touchstart`, `touchend`, `touchcancel`, `mousedown`, `mouseup`, `click`.
- **`ContinuousEventPriority`** (`ReactDOMEventListener.js:372-392`): `pointermove`, `touchmove`, `mousemove`, `wheel`, `scroll`, `drag`, `pointerover`/`out`/`enter`/`leave`.

**Why `startTransition` ruins continuous gesture tracking:** Wrapping drag coordinates inside `startTransition(() => setOffset(dx))` ([`ReactStartTransition.js:45-118`](https://github.com/facebook/react/blob/bd1b10d8245dafb4aa78bd459ea546464fd0faa0/packages/react/src/ReactStartTransition.js#L45-L118)) schedules updates on an interruptible `TransitionLane` that yields to the browser every ~5 ms time slice and is repeatedly pre-empted by subsequent `ContinuousEventPriority` `pointermove` events. On a 120 Hz screen, the dragged element visibly rubber-bands 2–5 frames behind the finger or freezes until `pointerup`.

**Correct React 18/19 architecture for 120–240 Hz gestures:**
- **During active drag (`pointermove`):** Bypass React reconciliation entirely! Mutate `ref.current.style.transform` directly (or scrub a WAAPI `Animation.currentTime`, §31.2.1).
- **On discrete gesture transitions (`pointerdown`, detent snap, `pointerup`):** Commit React state normally (`setActiveIndex(idx)`), or wrap heavy secondary UI updates (e.g., filtering a large list revealed by a swipe) in `startTransition`.
- **When synchronous DOM commit is mandatory** (e.g., calling `document.startViewTransition(() => flushSync(() => setRoute(next)))` or measuring newly mounted DOM geometry before starting a spring): use `flushSync()` from `react-dom` sparingly—it forces immediate synchronous reconciliation and layout, and must never be called inside a lifecycle/render or per `pointermove` frame.
- *Emerging React 19+ primitive:* `facebook/react` `main` includes experimental [`startGestureTransition(provider, scope)`](https://github.com/facebook/react/blob/bd1b10d8245dafb4aa78bd459ea546464fd0faa0/packages/react/src/ReactStartTransition.js#L120-L165) (behind `enableGestureTransition`), designed to bind a React `<ViewTransition>` directly to a continuous `GestureProvider` / scroll timeline without committing state prematurely.

**The `StrictMode` Mount → Unmount → Remount Teardown Contract:**
In React 18/19 development builds, `<StrictMode>` intentionally invokes every `useEffect` / `useLayoutEffect` twice (`setup() → cleanup() → setup()`). Any imperative gesture manager attached inside an effect **must** guarantee:
1. **Strictly idempotent `destroy()`:** Calling `destroy()` once or twice removes every listener (element, `document`, `window`), cancels pending `requestAnimationFrame` IDs, `setTimeout` long-press timers, and active WAAPI animations, and releases any active pointer capture (`if (el.hasPointerCapture(id)) el.releasePointerCapture(id)`).
2. **Exact inline-style restoration:** Save `const prevTouchAction = el.style.touchAction; const prevUserSelect = el.style.userSelect;` prior to mutation and restore them verbatim in `destroy()` (instead of unconditionally blanking `el.style.touchAction = ''`, which destroys consumer-specified styles on the second StrictMode mount!).

---

### 31.1.2 Angular (`angular/angular` — `Zone.js` to Zoneless v18–v22+)

#### 1. The `Zone.js` Monkey-Patching Storm

In traditional Zone-based Angular apps, `Zone.js` monkey-patches `EventTarget.prototype.addEventListener` ([`packages/zone.js/lib/browser/event-target.ts:9-35`](https://github.com/angular/angular/blob/5dd2c450a1caaaadb11ccdb9b323b3f152883375/packages/zone.js/lib/browser/event-target.ts#L9-L35)). Every time a DOM listener registered inside the Angular zone fires—whether bound via template `(pointermove)="..."` or via raw `el.addEventListener('pointermove', ...)` inside a component or third-party gesture library—`Zone.js` intercepts the callback and triggers `NgZone.onMicrotaskEmpty`, invoking **`ApplicationRef.tick()`** across the entire component tree. At 120–240 Hz touch sampling, this triggers **120–240 full change-detection cycles per second**, saturating the main thread and dropping frames.

Three verified Zone-based escape hatches exist in `angular/angular`:
1. **`NgZone.runOutsideAngular()`** ([`packages/core/src/zone/ng_zone.ts:78-84`](https://github.com/angular/angular/blob/5dd2c450a1caaaadb11ccdb9b323b3f152883375/packages/core/src/zone/ng_zone.ts#L78-L84)): Attach high-frequency gesture listeners outside the zone and re-enter via `ngZone.run()` only on discrete gesture recognition (`swipe`, `dragEnd`):
   ```ts
   this.ngZone.runOutsideAngular(() => {
     el.addEventListener('pointermove', this.onMove, { passive: true });
     el.addEventListener('pointerup', (e) => {
       if (this.didCommitSwipe(e)) {
         this.ngZone.run(() => this.swiped.emit(this.direction));
       }
     });
   });
   ```
2. **Pre-bootstrap `Zone.js` global configuration flags** ([`packages/zone.js/lib/zone.configurations.api.ts:508-569`](https://github.com/angular/angular/blob/5dd2c450a1caaaadb11ccdb9b323b3f152883375/packages/zone.js/lib/zone.configurations.api.ts#L508-L569)), set before importing `zone.js`:
   ```js
   window.__zone_symbol__UNPATCHED_EVENTS = ['pointermove', 'touchmove', 'scroll', 'mousemove'];
   window.__zone_symbol__PASSIVE_EVENTS = ['touchstart', 'touchmove', 'wheel'];
   ```
3. **Custom `EventManagerPlugin`** complementing [`DomEventsPlugin`](https://github.com/angular/angular/blob/5dd2c450a1caaaadb11ccdb9b323b3f152883375/packages/platform-browser/src/dom/events/dom_events.ts#L28-L43) to support declarative `.outside` or `.passive` event modifiers in templates.

#### 2. Modern Zoneless Angular (v18 → v20.2 → v21+ Default) & The Hidden Template-Listener Trap

Angular's migration off `Zone.js` progressed through `provideExperimentalZonelessChangeDetection()` (v18), developer preview (v20.0), stable [`provideZonelessChangeDetection()`](https://github.com/angular/angular/blob/5dd2c450a1caaaadb11ccdb9b323b3f152883375/packages/core/src/change_detection/scheduling/zoneless_scheduling_impl.ts#L342-L407) (`@publicApi 20.2`), and **zoneless enabled by default in Angular v21+** (binding `NgZone` to `NoopNgZone` and setting `ZONELESS_ENABLED = true`; a dev warning fires if `zone.js` is still loaded in polyfills).

**Critical Non-Obvious Trap in Zoneless Angular:** Removing `Zone.js` stops raw `addEventListener('pointermove', ...)` from scheduling change detection, **but template and `@HostListener` bindings STILL schedule change detection on every single event!** Look directly at [`wrapListener()`](https://github.com/angular/angular/blob/5dd2c450a1caaaadb11ccdb9b323b3f152883375/packages/core/src/render3/view/listeners.ts#L46-L79) (`wrapListenerIn_markDirtyAndPreventDefault`):

```ts
// angular/angular @ 5dd2c450a1 — packages/core/src/render3/view/listeners.ts:53-68
return function wrapListenerIn_markDirtyAndPreventDefault(event: any) {
  // ...
  const startView = isComponentHost(tNode) ? getComponentLViewByIndex(tNode.index, lView) : lView;
  markViewDirty(startView, NotificationSource.Listener);
  const context = lView[CONTEXT];
  let result = executeListenerWithErrorHandling(lView, context, listenerFn, event);
```

[`markViewDirty()`](https://github.com/angular/angular/blob/5dd2c450a1caaaadb11ccdb9b323b3f152883375/packages/core/src/render3/instructions/mark_view_dirty.ts#L26-L52) walks up the view tree setting `LViewFlags.RefreshView | LViewFlags.Dirty` and calls `changeDetectionScheduler?.notify(NotificationSource.Listener)`. Therefore, even in Zoneless Angular v21/v22:
- **Never** bind high-frequency `pointermove` / `touchmove` via `(pointermove)="onMove($event)"` in templates if the handler only updates transforms.
- **Do** attach native listeners inside `afterNextRender()` / a directive (cleaned up via `DestroyRef.onDestroy()`), mutate DOM transforms directly on every frame, and write to an Angular **Signal** (`this.snapIndex.set(idx)`) only when reactive template state actually changes.

---

### 31.1.3 Vue 3 (`vuejs/core`)

Unlike React, Svelte 5, and SolidJS, **Vue 3 performs zero global event delegation**: every `v-on` / `@event` binding attaches directly to the target DOM element via [`patchEvent()`](https://github.com/vuejs/core/blob/c38f697f17840716c2ce6cdaba26ed7853b1c1e3/packages/runtime-dom/src/modules/events.ts#L36-L68).

- **Reusable Invokers (`_vei`):** Vue caches a single `Invoker` function per `(element, rawName)` on `el[Symbol('_vei')]`. When a reactive handler closure changes across renders, Vue swaps `existingInvoker.value = nextValue` in-place without calling `removeEventListener` / `addEventListener`.
- **Bubble Timestamp Guard (`e._vts`):** [`createInvoker()`](https://github.com/vuejs/core/blob/c38f697f17840716c2ce6cdaba26ed7853b1c1e3/packages/runtime-dom/src/modules/events.ts#L95-L116) stamps `e._vts = Date.now()` on first dispatch and skips any invoker whose `attached >= e._vts`—preventing a newly mounted outer handler (created synchronously during an inner click/tap patch) from firing on the same bubbling event (`vuejs/vue#6566`).
- **Compiler vs. Native Options Modifiers:** In [`packages/compiler-dom/src/transforms/vOn.ts:20-28,125-148`](https://github.com/vuejs/core/blob/c38f697f17840716c2ce6cdaba26ed7853b1c1e3/packages/compiler-dom/src/transforms/vOn.ts#L20-L28):
  - **`.passive`, `.capture`, `.once`** (`isEventOptionModifier`) compile into prop-name suffixes (`onTouchmovePassive`, `onPointerdownCapture`) parsed at runtime by [`parseName()`](https://github.com/vuejs/core/blob/c38f697f17840716c2ce6cdaba26ed7853b1c1e3/packages/runtime-dom/src/modules/events.ts#L70-L86) directly into `el.addEventListener(event, invoker, { passive: true, capture: true, once: true })`.
  - **`.stop`, `.prevent`, `.self`** (`isNonKeyModifier`) compile into runtime `withModifiers(handler, [...])` wrappers.
  - **Subtlety:** Vue passes `options = undefined` when no option modifier is given. On ordinary elements (`<div>`, `<canvas>`), `@touchmove.prevent` is therefore **non-passive** and works cleanly—unlike React! However, on `window`, `document`, or `document.body`, the browser's root passive intervention still applies when `options` is omitted, and Vue has no `.non-passive` modifier (combining `.passive.prevent` silently ignores `preventDefault()`).
- **Custom Directive Lifecycle for Gesture Controllers:** Prefer a custom directive storing controller instances in a `WeakMap<HTMLElement, GestureController>`, initializing in `mounted(el, binding)`, updating config in `updated(el, binding)`, and tearing down in `beforeUnmount(el)` (which runs while `el` is still connected, allowing clean `releasePointerCapture` and style restoration).

---

### 31.1.4 Svelte 5 (`sveltejs/svelte`) & SolidJS (`dom-expressions`)

Both Svelte 5 and SolidJS use **compile-time event delegation** for common bubbling events to minimize per-node `addEventListener` overhead, creating nearly identical traps—plus several critical implementation differences verified directly in their source code.

#### Svelte 5 (`sveltejs/svelte@d404d7ac04`)

- **Exact `DELEGATED_EVENTS` (24 events, [`packages/svelte/src/utils.js:110-134`](https://github.com/sveltejs/svelte/blob/d404d7ac04e577cb0c2f8acd44a19c685ce8cb82/packages/svelte/src/utils.js#L110-L134)):**
  - *Delegated:* `beforeinput`, `click`, `change`, `dblclick`, `contextmenu`, `focusin`, `focusout`, `input`, `keydown`, `keyup`, `mousedown`, `mousemove`, `mouseout`, `mouseover`, `mouseup`, **`pointerdown`, `pointermove`, `pointerout`, `pointerover`, `pointerup`, `touchend`, `touchmove`, `touchstart`**.
  - *NOT delegated (attached directly to the element):* **`pointercancel`, `pointerenter`, `pointerleave`, `gotpointercapture`, `lostpointercapture`, `touchcancel`, `wheel`, `scroll`**.
- **Capture-Name Exemption:** [`is_capture_event()`](https://github.com/sveltejs/svelte/blob/d404d7ac04e577cb0c2f8acd44a19c685ce8cb82/packages/svelte/src/utils.js#L105-L107) explicitly checks `name.endsWith('capture') && name !== 'gotpointercapture' && name !== 'lostpointercapture'` so `ongotpointercapture` and `onlostpointercapture` are never misclassified as capture-phase handlers!
- **Svelte 5's Passive Touch Trap (`PASSIVE_EVENTS`):** In [`packages/svelte/src/utils.js:261-269`](https://github.com/sveltejs/svelte/blob/d404d7ac04e577cb0c2f8acd44a19c685ce8cb82/packages/svelte/src/utils.js#L261-L269), Svelte 5 explicitly marks **`['touchstart', 'touchmove']`** as passive by default and registers their delegated listeners with `{ passive: true }` ([`events.js:205,224`](https://github.com/sveltejs/svelte/blob/d404d7ac04e577cb0c2f8acd44a19c685ce8cb82/packages/svelte/src/internal/client/dom/elements/events.js#L205-L224)). Thus `<div ontouchmove={(e) => e.preventDefault()}>` fails silently just like React! (By contrast, `onwheel` is *not* delegated and *not* in `PASSIVE_EVENTS`, so `onwheel` on an element is non-passive.)
- **Dual-Root Delegation & Shadow DOM:** [`listen_to_delegated_events(target)`](https://github.com/sveltejs/svelte/blob/d404d7ac04e577cb0c2f8acd44a19c685ce8cb82/packages/svelte/src/internal/client/dom/elements/events.js#L193-L231) attaches `handle_event_propagation` to **both `target` (mount root) and `document`** (catching both stopped-outside subtrees and manually portaled nodes), walks `event.composedPath()` across open Shadow DOM boundaries, and defines a configurable `event.currentTarget` getter (cleaned up in `finally` to prevent V8 descriptor leaks).
- **`on:pointermove` (Svelte 4) vs. `onpointermove` vs. `on()` from `svelte/events`:** Legacy `on:touchmove|nonpassive` used direct `addEventListener`. In Svelte 5, mixing a raw `el.addEventListener('pointerdown', ...)` on a parent with delegated `onpointerdown` on a child **inverts bubbling order** (the parent's direct native listener runs *before* the event reaches the delegated root listener that dispatches the child's `onpointerdown`!). Svelte 5 ships **`on(element, type, handler, { passive: false })`** from `svelte/events` ([`events.js:114-120`](https://github.com/sveltejs/svelte/blob/d404d7ac04e577cb0c2f8acd44a19c685ce8cb82/packages/svelte/src/internal/client/dom/elements/events.js#L114-L120)), which calls `handle_event_propagation` before invoking the direct handler—preserving exact DOM order while enabling `{ passive: false }`!

#### SolidJS (`ryansolid/dom-expressions@c80c6289b7`)

- **Exact `DelegatedEvents` (23 events, [`packages/dom-expressions/src/constants.js:189-212`](https://github.com/ryansolid/dom-expressions/blob/c80c6289b7945505e98b62bcae0a90414bb0770e/packages/dom-expressions/src/constants.js#L189-L212)):** Identical to Svelte 5's list minus `change`—delegates `pointerdown`, `pointermove`, `pointerout`, `pointerover`, `pointerup`, `touchend`, `touchmove`, `touchstart`, `mousedown`, `mousemove`, `mouseup`, `click`, `dblclick`, etc., and does **not** delegate `pointercancel`, `pointerenter`, `pointerleave`, `wheel`, or `touchcancel`.
- **Document-Only Delegation & Implicit Passive Trap:** [`delegateEvents()`](https://github.com/ryansolid/dom-expressions/blob/c80c6289b7945505e98b62bcae0a90414bb0770e/packages/dom-expressions/src/client.js#L96-L105) calls `document.addEventListener(name, eventHandler)` with **no options object**. Because the listener sits on `document`, browser passive-by-default intervention automatically makes delegated `onTouchStart` and `onTouchMove` **passive**!
- **Direct Binding & Capture Escapes:** SolidJS provides two explicit non-delegated JSX namespaces ([`client.js:365-378`](https://github.com/ryansolid/dom-expressions/blob/c80c6289b7945505e98b62bcae0a90414bb0770e/packages/dom-expressions/src/client.js#L365-L378)):
  - `on:touchmove={handler}` (or passing an `EventListenerObject` `{ handleEvent, passive: false }` — note `addEventListener`'s 3rd arg in `client.js:367` passes `typeof value !== "function" && value`!) attaches directly to `node.addEventListener`, bypassing `document` delegation and enabling `preventDefault()`.
  - `oncapture:pointerdown={handler}` attaches a direct capture listener (`node.addEventListener(e, value, true)`).
- **Shadow DOM & `<Portal>`:** [`eventHandler()`](https://github.com/ryansolid/dom-expressions/blob/c80c6289b7945505e98b62bcae0a90414bb0770e/packages/dom-expressions/src/client.js#L430-L486) traverses `e.composedPath()`, retargets `e.target` at ShadowRoot hosts, and jumps across `node._$host` for `<Portal>` synthetic bubbling. As in Svelte 5, calling `e.stopPropagation()` inside a direct `on:pointerdown` or raw `addEventListener` on a child will block delegated `onPointerDown` ancestors on `document`—never mix `on:*` and `on*` within the same gesture hierarchy!

---

### 31.1.5 Web Components & Lit (`lit/lit`)

- **Shadow DOM Retargeting & `composedPath()`:** Standard `PointerEvent`, `TouchEvent`, and `WheelEvent` instances are dispatched with `composed: true`, so they cross shadow boundaries—**but the browser retargets `event.target` to the shadow host** whenever the listener sits outside the shadow root.
  - Gesture recognizers inspecting drag handles or interactive exclusions (e.g., *"ignore drags starting inside `<input>` or `[data-no-drag]`"*) **must** read `event.composedPath()` (checking `path[0]` and iterating the composed ancestor chain rather than relying on `event.target.closest(...)`, which stops at `ShadowRoot` boundaries).
  - *Closed Shadow DOM caveat:* If a component attaches `attachShadow({ mode: 'closed' })`, external listeners outside the shadow root see only the shadow host in `composedPath()`, never internal nodes. Gesture surfaces that must inspect internal handles should either live *inside* the shadow root or use open shadow roots.
- **Lit `@eventOptions` Decorator:** Lit (`lit-html`) binds `@pointermove=${this._onMove}` directly via `addEventListener` (zero delegation). To configure `{ passive: false }`, `{ capture: true }`, or `{ once: true }` declaratively, Lit provides [`@eventOptions(options)`](https://github.com/lit/lit/blob/b17fb14470c69a68205c10b69451883da07f4dde/packages/reactive-element/src/decorators/event-options.ts#L65-L79), which assigns the options directly onto the handler method object consumed by `EventPart`.
- **Lifecycle Teardown & DOM Reparenting (`appendChild()` vs. `moveBefore()` / `connectedMoveCallback()`):**
  - Moving a custom element during a **drag-to-reorder** operation via `parent.insertBefore(el, ref)` or `parent.appendChild(el)` synchronously removes and re-inserts the node, firing `disconnectedCallback()` followed by `connectedCallback()`. If `disconnectedCallback()` tears down the gesture manager, **reordering a node mid-drag destroys the active drag session and drops pointer capture**!
  - The modern WHATWG DOM atomic-move primitive **`Element.prototype.moveBefore()`** (Chrome 133+, Firefox 144+, Interop 2026 focus; see [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_custom_elements) & [HTML Living Standard §4.13](https://html.spec.whatwg.org/multipage/custom-elements.html)) relocates a connected node within the same document while preserving animations, focus, and state.
  - **Backward-compatibility trap:** If a custom element does **not** define **`connectedMoveCallback()`**, calling `moveBefore()` falls back to firing `disconnectedCallback()` then `connectedCallback()` (both with `this.isConnected === true`!) to preserve legacy component assumptions. Gesture-bearing custom elements MUST define `connectedMoveCallback()`—even an empty or bounds-refreshing implementation—to opt out of teardown churn during atomic moves:
    ```js
    class DragCard extends HTMLElement {
      connectedCallback() { this.#attachGestures(); }
      connectedMoveCallback() { this.#refreshAncestorScrollContainers(); }
      disconnectedCallback() { this.#destroyGestures(); }
    }
    ```

---

### 31.1.6 Framework Gesture Integration Comparison Matrix

| Dimension | React 17–19 (`v19.3.1`) | Angular (Zone.js) | Angular (Zoneless v20.2 / v21+ default) | Vue 3 (`v3.5.47`) | Svelte 5 (`v5.60.2`) | SolidJS (`dom-expressions`) | Web Components / Lit |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Listener Binding** | Root container delegation (`#root`); `selectionchange` on `document` | Direct `addEventListener` (patched by `Zone.js`) | Direct `addEventListener` (`NoopNgZone`) | Direct `addEventListener` via reusable `_vei` invoker | Dual-root delegation (`[target, document]`) for 24 events; direct for rest | `document` delegation for 23 events; direct for `on:*` / `oncapture:*` | Direct `addEventListener` (no delegation) |
| **Delegated Touch / Pointer Events** | All (`SimpleEventPlugin` + `EnterLeaveEventPlugin`) | None | None | None | `pointer{down,move,up,over,out}`, `touch{start,move,end}` (*not* `pointercancel`, `wheel`) | Same as Svelte 5 (`pointer{down,move,up,over,out}`, `touch{start,move,end}`) | None |
| **Passive Default Trap** | **Yes:** `touchstart`, `touchmove`, `wheel` forced `{ passive: true }` on root | Only browser root defaults unless `__zone_symbol__PASSIVE_EVENTS` set | Only browser root defaults | **No** on elements (`options = undefined`); browser default on root only | **Yes:** delegated `touchstart`, `touchmove` forced `{ passive: true }` | **Yes:** `document` delegation triggers browser passive default on `touchstart`/`touchmove` | Browser default only (`window`/`document`/`body`) |
| **Non-Passive Escape Hatch** | Native `ref.current.addEventListener(..., { passive: false })` or `touch-action` | Native `addEventListener(..., { passive: false })` inside `runOutsideAngular` | Native `addEventListener(..., { passive: false })` | Omit `.passive` on elements; native `addEventListener` on `window`/`document` | `on(el, 'touchmove', fn, { passive: false })` from `svelte/events` | `on:touchmove` (direct) or native `addEventListener` | Native `addEventListener` or Lit `@eventOptions({ passive: false })` |
| **Portal / Shadow DOM Bubbling** | Portals bubble via **Fiber tree** (`inst.return`), diverging from DOM! | Standard DOM / `composedPath()` | Standard DOM / `composedPath()` | Standard DOM; `<Teleport>` does not alter DOM bubbling | `composedPath()` across open Shadow DOM; `document` catches portals | `composedPath()` + `node._$host` Portal bubbling + Shadow retargeting | `composed: true`; `e.target` retargeted—use `e.composedPath()[0]` |
| **`stopPropagation()` Pitfall** | Native child `stopPropagation()` starves React bubble; React `stopPropagation()` blocks `window` | Standard DOM | Standard DOM | Standard DOM (+ `e._vts` timestamp guard) | Mixing raw `addEventListener` + delegated `on*` inverts order; use `on()` | Mixing `on:*` / raw `addEventListener` + delegated `on*` breaks order | Standard DOM across composed path |
| **High-Freq Render Trap (120–240 Hz)** | `setState` / `startTransition` lags drag; mutate `ref.current.style` directly | Every `pointermove` triggers full `ApplicationRef.tick()` unless outside zone | **Template `(pointermove)` still calls `markViewDirty()`!** Use native `addEventListener` | Reactive `ref` updates batch per microtask; bypass via template ref for 120 Hz | Fine-grained signals; avoid reactive DOM churn inside `pointermove` | Fine-grained signals; mutate DOM ref directly for 120 Hz transforms | Reactive property re-renders; mutate shadow node style directly |
| **Lifecycle / Teardown Trap** | `StrictMode` double-mount requires idempotent `destroy()` + style restoration | `DestroyRef` / `ngOnDestroy` must remove outside-zone listeners | `DestroyRef` + `afterNextRender` | Directive `mounted` / `beforeUnmount` | `$effect` cleanup return or `svelte:action` `destroy()` | `onCleanup()` inside `onMount` / directive | `appendChild` triggers disconnect+connect; define `connectedMoveCallback()` for `moveBefore()` |

---

## 31.2 Gesture-Driven Modern Web Animation Pipelines

Gesture recognition only determines *what* the user is doing; perceived fluidity ("direct manipulation") depends on how gesture progress drives pixels at 60–240 Hz without main-thread stalls, jump cuts on re-grab, or conflicting browser animations. Modern web platforms expose three complementary animation pipelines—each with strict architectural boundaries.

---

### 31.2.1 Web Animations API (WAAPI — `Element.animate()`) Gesture Scrubbing

The **Web Animations API** ([W3C Web Animations Level 1](https://drafts.csswg.org/web-animations-1/)) is the primary JS-driven animation engine for interactive gestures that require **1:1 finger scrubbing followed by velocity-projected free-flight completion** (dismissible drawers, swipe-to-delete rows, expandable bottom sheets, card-stack flings).

#### Canonical Scrub → Release → Commit Pattern

```ts
// 1. On pointerdown / drag start: instantiate paused linear timeline
const DURATION = 300; // ms (logical timeline domain for scrubbing)
const anim = sheetEl.animate(
  [
    { transform: 'translate3d(0, 0px, 0)', opacity: 1 },
    { transform: `translate3d(0, ${maxTravelPx}px, 0)`, opacity: 0.4 },
  ],
  {
    duration: DURATION,
    fill: 'both',      // Required on older engines for commitStyles() after finish
    easing: 'linear',  // Mandatory during drag so finger displacement maps 1:1
  }
);
anim.pause();

// 2. On pointermove: scrub normalized progress [0, 1] directly onto timeline
function onPointerMove(progress: number) {
  const clamped = Math.max(0, Math.min(1, progress));
  anim.currentTime = clamped * DURATION;
}

// 3. On pointerup / pointercancel: velocity-projected handoff to compositor
async function onPointerUp(progress: number, velocityPxPerMs: number) {
  const projectedProgress = progress + (velocityPxPerMs * 150) / maxTravelPx;
  const shouldDismiss = projectedProgress >= 0.5;

  // Scale playback speed from release velocity (clamped to sane bounds)
  const speedScale = Math.max(0.75, Math.min(2.5, Math.abs(velocityPxPerMs) * 1.2 + 0.8));
  anim.playbackRate = shouldDismiss ? speedScale : -speedScale;
  anim.play(); // Offloads free-flight frames onto compositor thread!

  try {
    await anim.finished;
    // Persist final visual values into inline style, then release animation object
    anim.commitStyles();
    anim.cancel();
  } catch (err) {
    // Rejects with AbortError if user re-grabs mid-flight and calls anim.cancel()
  }
}
```

#### Why `fill: 'both'` + `commitStyles()` + `cancel()` Matters

- **Cascade trap of persistent `fill`:** An animation with `fill: 'forwards'` or `'both'` stays in the CSS **Animations origin**, which has **higher cascade precedence than normal inline styles**! Leaving finished `fill: 'both'` animations attached leaks memory and silently blocks subsequent `el.style.transform = ...` assignments.
- **The `commitStyles()` spec evolution:** Per [W3C CSSWG Issue #5394](https://github.com/w3c/csswg-drafts/issues/5394) and [MDN `Animation.commitStyles()`](https://developer.mozilla.org/en-US/docs/Web/API/Animation/commitStyles), newer browsers allow `commitStyles()` after `finished` without specifying `fill`, even after automatic removal of replaced animations. However, **there is no runtime feature check** for this behavior, and older engines drop the end state without `fill`. Production gesture engines must therefore retain the `fill: 'both'` → `await anim.finished` → `anim.commitStyles()` → `anim.cancel()` sequence (and wrap `commitStyles()` in `try/catch` in case the element was disconnected from the DOM before finishing, which throws `InvalidStateError`).

#### Compositor-Thread Offload vs. Main-Thread Scrubbing & Seamless Re-Grab Interruption

| Phase | Thread Execution | Key Constraint |
| --- | --- | --- |
| **Active Scrub (`anim.currentTime = ...`)** | **Main thread** schedules timeline updates per `pointermove` → synced to compositor commit | Keep keyframes strictly on **compositor-eligible properties** (`transform`, `translate`, `scale`, `rotate`, `opacity`, `clip-path`, `filter`). Animating `height`, `top`, or `margin` forces main-thread layout/paint every frame! |
| **Free-Flight Release (`anim.play()`)** | **Compositor thread** (zero JS frames required until `finished`!) | Even if React/Angular triggers a heavy state update right on `pointerup`, the sheet smoothly finishes sliding at 120 Hz on the compositor. |
| **Mid-Flight Re-Grab (Interruption)** | Main thread intercepts `pointerdown` while `anim.playState === 'running'` | **Never snap to end or start.** Read live compositor position immediately via `anim.commitStyles()` (or `new DOMMatrix(getComputedStyle(el).transform)` extracting `m41`/`m42`, or `anim.effect.getComputedTiming().progress`), call `anim.cancel()`, and rebase the new drag origin to that live coordinate! |

```ts
// Seamless mid-flight interruption on pointerdown
if (activeAnim && activeAnim.playState === 'running') {
  const liveMatrix = new DOMMatrix(getComputedStyle(sheetEl).transform);
  const currentY = liveMatrix.m42; // Live compositor-synced translateY in px
  activeAnim.cancel();
  sheetEl.style.transform = `translate3d(0, ${currentY}px, 0)`;
  dragStartOffsetY = currentY;
}
```

---

### 31.2.2 CSS Scroll-Driven Animations (`ScrollTimeline` / `ViewTimeline`) + `scroll-snap` + `scrollend`

#### Verified 2025–2026 Baseline Status

As of **December 2026**, the entire native scroll-gesture animation stack is interoperable across all three browser engines:

| Feature / Specification | Baseline Status | Chrome / Edge | Safari (macOS & iOS) | Firefox |
| --- | --- | --- | --- | --- |
| **CSS Scroll Snap L1** (`scroll-snap-type`, `scroll-snap-align`, `scroll-snap-stop`) | **Baseline Widely Available** (Jan 2020) | 69 / 79 | 11 | 68 |
| **`scrollend` Event** ([CSSOM View](https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollend_event)) | **Baseline 2025 Newly Available** (Dec 12, 2025) | 114 (May 2023) | **26.2** (Dec 12, 2025) | 109 (Jan 2023) |
| **CSS Scroll-Driven Animations** (`animation-timeline: scroll()` / `view()`, `scroll-timeline`, `view-timeline`, `animation-range`, JS `ScrollTimeline` / `ViewTimeline`) ([`scroll-animations-1`](https://drafts.csswg.org/scroll-animations-1/)) | **Baseline 2026 Newly Available** (Oct 27, 2026) | 115 (Jul 2023) | **26.0** (Sep 2025) | **159** (Oct 27, 2026) |
| **CSS Scroll Snap L2 Events** (`scrollsnapchange`, `scrollsnapchanging`) | **Limited Availability** (Chromium-first) | 129 | Not yet shipped | Not yet shipped |

#### Zero-JS-Drag Native 120 Hz Patterns

Because scrolling runs natively on the **browser compositor thread** with OS-authentic rubber-banding, momentum physics, and accessibility support (keyboard, wheel, touch, trackpad, assistive switch scrolling), combining `scroll-snap` + `animation-timeline` + `scrollend` eliminates entire classes of JS drag handlers:

1. **Swipeable Carousel with Active-Slide Scale & Scroll-Linked Indicator:**
   ```css
   @supports (animation-timeline: view()) {
     .carousel {
       display: flex;
       overflow-x: auto;
       scroll-snap-type: x mandatory;
       overscroll-behavior-x: contain;
       scroll-timeline: --carousel inline;
     }
     .carousel__slide {
       flex: 0 0 100%;
       scroll-snap-align: center;
       scroll-snap-stop: always; /* Prevents fast flick from skipping slides */
       animation: slide-focus 1ms linear both; /* Non-zero duration for Firefox compat */
       animation-timeline: view(inline);
       animation-range: entry 0% exit 100%;
     }
     .carousel__progress-bar {
       transform-origin: left center;
       animation: grow-x 1ms linear both;
       animation-timeline: --carousel;
     }
     @keyframes slide-focus {
       0%, 100% { transform: scale(0.92); opacity: 0.65; }
       50%      { transform: scale(1);    opacity: 1; }
     }
     @keyframes grow-x {
       from { transform: scaleX(0); }
       to   { transform: scaleX(1); }
     }
   }
   ```
   Sync discrete React/Vue/Angular state **once** when momentum settles using `scrollend` (noting that `scrollend` on an element does *not* bubble and waits until both momentum deceleration and finger release complete):
   ```js
   carousel.addEventListener('scrollend', () => {
     const index = Math.round(carousel.scrollLeft / carousel.clientWidth);
     setActiveSlide(index);
   });
   ```
2. **Pull-to-Refresh Progress Indicator:** Place a collapsible top snap region (`scroll-snap-align: start`) above the content region (`scroll-snap-type: y mandatory`, initial `scrollTop` resting on the content stop); attach `animation-timeline: view(block)` to the spinner so pulling downward scrubs rotation/scale at 120 Hz off the main thread, and trigger the fetch inside `scrollend` if `scrollTop === 0`.
3. **Collapsible Sticky Header:** Bind the header transform/shadow to `animation-timeline: scroll(root block)` with `animation-range: 0px 140px`, animating only `transform` and `opacity`.
4. **Native Scroll-Snap Bottom Sheet:** Build the sheet inside a fixed full-viewport vertical scroll container (`scroll-snap-type: y mandatory`) containing a `100dvh` transparent dismiss stop followed by the sheet panel; link the dimmed backdrop's opacity to the sheet's `view()` timeline so swiping the sheet up/down scrubs the backdrop at native compositor fps!

> **Three Essential Production Gotchas:**
> 1. **CSS Declaration Order:** The `animation` shorthand resets `animation-timeline` to `auto`. **Always** declare `animation-timeline` and `animation-range` *after* `animation`.
> 2. **Firefox Duration Quirk & Linear Timing:** MDN documents that Firefox requires a non-zero `animation-duration` (e.g., `1ms` or `1s`, even though scroll progress—not wall-clock time—drives the timeline), and `animation-timing-function: linear` is required for 1:1 scrub linearity.
> 3. **Progressive Enhancement & Reduced Motion:** Gate effects behind `@supports (animation-timeline: scroll())` and wrap large-field parallax/scale animations in `@media (prefers-reduced-motion: no-preference)`.

#### Architectural Decision Boundary: Scroll-Driven Animations vs. JS Pointer Events

| Interaction Pattern | Native Scroll-Driven (`scroll-snap` + `scroll()`/`view()` + `scrollend`) | JS Pointer Events (+ WAAPI / Physics) | Engineering Rationale |
| --- | --- | --- | --- |
| **1D Carousel / Story Pager / Tab Swipe** | **Recommended** | Fallback only | Native compositor 120 Hz, OS momentum, automatic keyboard/trackpad/a11y support |
| **Sticky Shrinking Header / Reading Progress / Parallax** | **Recommended** | Obsolete | Zero main-thread scroll listener jank; 100% compositor-offloaded |
| **Simple 2-Stop Sheet / Swipe-to-Reveal Action Row** | **Viable** (via `scroll-snap-type` + `scrollend`) | Preferred if dynamic physics or nested scroll handoff needed | Native scroll works well when stops are fixed layout boxes and no gesture-conflict arbitration is needed |
| **Multi-Touch Pinch-to-Zoom & Two-Finger Rotate** | **Impossible** | **Strictly Required** | Scroll containers expose 1D/2D translation offsets only—no multi-pointer centroid, distance ratio, or twist angle |
| **2D Freeform Infinite Canvas (Maps, Figma, CAD)** | **Impossible** | **Strictly Required** | Arbitrary focal-point zoom + simultaneous 2D pan + inertia + zoom-to-cursor cannot be modeled by bounded CSS scrollports |
| **Custom Spring Physics & Asymmetric Velocity-Projected Multi-Detents** | **Insufficient** | **Strictly Required** | CSS `scroll-snap` uses opaque OS-dependent deceleration curves; apps cannot inject custom spring stiffness/damping or directional velocity thresholds |
| **Drag-and-Drop / Drag-to-Reorder Across Containers** | **Impossible** | **Strictly Required** | Requires hit-testing drop zones, sibling layout displacement (FLIP / `moveBefore()`), auto-scrolling edges, and cross-container transfer |
| **Custom Gesture Conflict Graphs** (Tap vs. Double-Tap vs. Long-Press vs. Pan vs. Edge-Swipe) | **Impossible** | **Strictly Required** | Requires explicit `requireFailureOf` / Arena / probabilistic disambiguation (§8, §31.3) |
| **Low-Latency Stylus Inking / Pressure / Tilt / Azimuth** | **Impossible** | **Strictly Required** | Requires `PointerEvent.getCoalescedEvents()`, `getPredictedEvents()`, `pressure`, `tiltX`/`tiltY`, `altitudeAngle`/`azimuthAngle`, and `<canvas>`/`WebGPU` rendering |

---

### 31.2.3 View Transitions API (`document.startViewTransition` & MPA `@view-transition`)

#### Verified Browser Support Status (December 2026)

| API Surface | Baseline Status (Dec 2026) | Chrome / Edge | Safari (macOS & iOS) | Firefox |
| --- | --- | --- | --- | --- |
| **Same-Document SPA** (`document.startViewTransition()`) | **Baseline 2025 Newly Available** (Oct 2025) | 111 | 18.0 | **144** (Oct 2025) |
| **Cross-Document MPA** (`@view-transition { navigation: auto; }`) | **Limited Availability** (Interop 2026 focus) | 126 | 18.2 (Dec 2024) | Not yet in stable 159 (Preview in 162 for `pageswap`/`pagereveal`) |
| **`PageSwapEvent` / `PageRevealEvent`** | **Limited Availability** | 124 / 123 (`viewTransition` prop: 126) | 18.2 | Preview in 162 |
| **`NavigateEvent.hasUAVisualTransition`** | **Baseline 2026 Newly Available** (Jan 2026) | 118 | **26.2** (Dec 2025) | **147** (Jan 2026) |
| **`PopStateEvent.hasUAVisualTransition`** | **Baseline 2026 Newly Available** (Mar 2026) | 118 | **18.0** (Sep 2024) | **149** (Mar 2026) |

#### The Swipe-Back Double-Animation Conflict

On iOS Safari (left-edge swipe back), macOS Safari (two-finger trackpad swipe), and Chrome on Android (predictive back-forward transitions), the **user agent already renders a live swipe-to-navigate visual transition** during history traversal. If a web application unconditionally triggers a CSS View Transition on `popstate` or `navigate`, the user suffers a **jarring double animation**: the browser slides the old page away, and then the site immediately replays its own slide or crossfade on top.

**1. Same-Document SPA Guard (`hasUAVisualTransition` — Baseline 2026):**
Always check `event.hasUAVisualTransition` on [`NavigateEvent`](https://developer.mozilla.org/en-US/docs/Web/API/NavigateEvent/hasUAVisualTransition) (Navigation API) and [`PopStateEvent`](https://developer.mozilla.org/en-US/docs/Web/API/PopStateEvent/hasUAVisualTransition) (History API), bypassing `document.startViewTransition()` whenever `true`:

```js
// Navigation API (SPA)
navigation.addEventListener('navigate', (event) => {
  if (!event.canIntercept || event.hashChange || event.downloadRequest !== null) return;
  event.intercept({
    async handler() {
      const nextState = await fetchRoute(event.destination.url, { signal: event.signal });
      // Skip author View Transition if UA already ran swipe-back visual transition!
      if (!document.startViewTransition || event.hasUAVisualTransition) {
        renderState(nextState);
        return;
      }
      const types = event.navigationType === 'traverse' ? ['slide-back'] : ['slide-forward'];
      document.startViewTransition({
        update: () => renderState(nextState),
        types,
      });
    },
  });
});

// History API fallback (SPA)
window.addEventListener('popstate', (event) => {
  if (!document.startViewTransition || event.hasUAVisualTransition) {
    renderFromLocation();
    return;
  }
  document.startViewTransition(() => renderFromLocation());
});
```

**2. Cross-Document MPA Guard (`PageSwapEvent.activation` & `PageRevealEvent.viewTransition`):**
For same-origin multi-page navigations opting in via `@view-transition { navigation: auto; }` (place early in an inline `<style>` inside `<head>` so Chromium does not miss it while waiting on external stylesheets):
- **Outgoing page (`pageswap`, [`PageSwapEvent`](https://developer.mozilla.org/en-US/docs/Web/API/PageSwapEvent)):** Exposes `event.activation` (`NavigationActivation`: `navigationType`, `from`, `entry`) and `event.viewTransition` (`ViewTransition | null`). Assign dynamic `viewTransitionName` to the clicked card here, and **clean it up after `await event.viewTransition.finished`** so BFCache restores do not collide with duplicate `view-transition-name` values on future navigations!
- **Inbound page (`pagereveal`, [`PageRevealEvent`](https://developer.mozilla.org/en-US/docs/Web/API/PageRevealEvent)):** Fires just before the first rendered frame (including BFCache restores) and exposes `event.viewTransition` (also readable via `document.activeViewTransition`).
- **Swipe-back suppression in MPA (WHATWG HTML [#10831](https://github.com/whatwg/html/issues/10831)):** Modern UAs automatically suppress cross-document View Transitions when a UA swipe-back visual transition occurred (delivering `event.viewTransition === null` in `pagereveal`). Because `NavigationActivation` historically lacked a dedicated `hasUAVisualTransition` boolean across older engines, defensive MPA routers that want guaranteed double-animation immunity on legacy mobile UAs can additionally call `event.viewTransition?.skipTransition()` inside `pageswap` / `pagereveal` when `event.activation?.navigationType === 'traverse'` on touch devices.

#### Limitations on Interactive Gesture Scrubbing of View Transitions

View Transitions are **snapshot-based discrete state transitions**, not a live continuous gesture-scrubbing engine:
1. **Frozen old snapshot + top-layer interception:** `::view-transition-old(*)` is a static rasterized image of the previous state, while `::view-transition-new(*)` captures the live new state inside a top-layer pseudo-element tree. While the `update` callback promise is pending, **page rendering is frozen**; while the transition animates, the `::view-transition` pseudo-element overlay intercepts hit-testing unless `pointer-events: none` is explicitly styled on `::view-transition` / groups.
2. **No native cancel-and-rollback:** Once `update()` mutates the DOM, scrubbing backward to 0% and cancelling requires manually reverting application state and DOM, unlike WAAPI or `scroll-snap` where the real DOM stays continuously interactive.
3. **Timeout & duplicate-name aborts:** Chromium automatically skips cross-document transitions if the next document takes longer than ~4 seconds to reach render readiness, and skips *any* transition if two rendered elements simultaneously declare the same `view-transition-name`.
4. **Scoped styling via `types` & `skipTransition()`:** Use `document.startViewTransition({ update, types: ['back'] })` with CSS `:active-view-transition-type(back)` to branch animations cleanly without polluting `<html>` classes, and call `transition.skipTransition()` immediately if a new pointer gesture interrupts an active transition.

---

## 31.3 Probabilistic, Statistical & Production OS ML Gesture Recognition

### 31.3.1 Why Deterministic Thresholds & `$1`/`$Q` Fail in Production

Deterministic state machines (`Math.hypot(dx, dy) > touchSlop`, `velocity > vMin`) and geometric template matchers (`$1` [Wobbrock et al., UIST 2007](https://dl.acm.org/doi/10.1145/1294211.1294238); `$Q` [Vatavu et al., MobileHCI 2018](https://dl.acm.org/doi/10.1145/3229434.3229465) — see §8) work well for isolated, clean, single-purpose gestures. They fail systematically in four production regimes:

1. **Context-Dependent Boundary Conflicts:** On modern edge-to-edge phones, an Android system **edge-back swipe** and an **in-app navigation drawer / horizontal carousel swipe** start at virtually identical `(x, y)` coordinates with identical horizontal kinematics. No fixed pixel threshold (`x < 24 dp`) avoids both false-positive back exits and missed back gestures across diverse apps and thumb grips.
2. **Morphological & Multi-Contact Ambiguity (Palm vs. Thumb vs. Fingertip):** A resting palm during stylus writing or one-handed thumb wrap can initially report a small contact radius before flattening over 30–80 ms, or split into multiple small islands near the screen bezel. Static area thresholds (`major > 20 mm`) fail to catch early-stage palms without falsely rejecting wide thumbs.
3. **Early Prediction Prior to Gesture Completion:** `$1`/`$Q` require the **complete stroke** (`pointerup`) before resampling to $N$ equidistant points and computing Procrustes/cloud distances. Similarly, conventional single- vs. double-tap recognizers impose a **150–500 ms wait timer** on *every* single tap before emitting a click—a latency well above the 69 ms human Just Noticeable Difference (JND) for direct touchscreen tapping.
4. **Continuous, Unsegmented, or Multimodal Streams:** Continuous cursive handwriting, continuous air/IMU gestures, and wearable sensor fusion (accelerometer + gyroscope + optical PPG) lack clean `pointerdown`/`pointerup` segmentation boundaries and exhibit nonlinear temporal warping across users, fatigue levels, and ages.

---

### 31.3.2 Classical Probabilistic & Sequence Algorithms (DTW, HMM, Bayesian Early Prediction)

#### 1. Dynamic Time Warping (DTW) & Real-Time Lower-Bound Pruning

DTW aligns a live query trajectory $Q = (q_1, \dots, q_N)$ against a template $C = (c_1, \dots, c_M)$ under nonlinear elastic time stretching via dynamic programming:

$$D(i, j) = d(q_i, c_j) + \min\bigl\{D(i-1, j),\; D(i, j-1),\; D(i-1, j-1)\bigr\}$$

Naive DTW requires $O(NM)$ time and space—too slow for scanning dozens of templates every frame. Production real-time DTW combines three classical optimizations:

| Optimization | Mathematical Constraint / Mechanism | Complexity | Reference |
| --- | --- | --- | --- |
| **Sakoe–Chiba Band** | Restrict warping path to $|i - j| \le w$ (typically $w \approx 0.1 N$) | $O(Nw)$ | Sakoe & Chiba, *IEEE Trans. ASSP* (1978) |
| **Itakura Parallelogram** | Constrain local warping slope to $[1/2, 2]$, tapering band near endpoints | $O(Nw)$ | Itakura, *IEEE Trans. ASSP* (1975) |
| **`LB_Keogh` Lower-Bound Pruning** | Precompute template envelope $U_i = \max_{k \in [i-w, i+w]} q_k$, $L_i = \min_{k \in [i-w, i+w]} q_k$; compute exact lower bound $\text{LB}_{\text{Keogh}}(Q, C) = \sqrt{\sum_i \bigl((c_i - U_i)^2 \mathbb{1}_{c_i > U_i} + (c_i - L_i)^2 \mathbb{1}_{c_i < L_i}\bigr)}$ | $O(N)$ per template; prunes $>90\%$ of exact DTW calls | Keogh & Ratanamahatana, *KAIS* (2005) |
| **Subsequence DTW (Open-Begin/End)** | Initialize $D(0, j) = 0$ for all $j$ so templates can match anywhere inside an unsegmented stream | $O(M)$ per incoming frame | Müller, *Information Retrieval for Music & Motion* (2007) |

#### 2. Hidden Markov Models (HMM) & Online Partial-Gesture Likelihoods

An HMM $\lambda = (\pi, A, B)$ ([Rabiner, *Proc. IEEE* 1989](https://ieeexplore.ieee.org/document/18626)) models each gesture class $G_k$ as a **left-to-right (Bakis) Markov chain** of $S$ hidden kinematic states (e.g., acceleration → curved apex → deceleration), emitting discrete quantized motion vectors or continuous Gaussian Mixture observations $\mathbf{o}_t = (\Delta x_t, \Delta y_t, \theta_t, \kappa_t, v_t)$:

- **Online streaming likelihood (Forward algorithm):** At every incoming `pointermove` frame $t$, update the forward variable in $O(S^2)$ time:
  $$\alpha_t^{(k)}(j) = \left[\sum_{i=1}^{S} \alpha_{t-1}^{(k)}(i)\, a_{ij}^{(k)}\right] b_j^{(k)}(\mathbf{o}_t)$$
  giving the exact partial-gesture log-likelihood $\log P(\mathbf{O}_{1:t} \mid \lambda_k)$ **before `pointerup`** (rescaled in log-space to avoid floating-point underflow).
- **Viterbi decoding** recovers the maximum-likelihood state sequence for sub-stroke segmentation.
- **Continuous Gesture Spotting (Threshold / Garbage Model):** Following [Lee & Kim (*IEEE TPAMI*, 1999)](https://ieeexplore.ieee.org/document/799904), construct an ergodic *threshold model* $\lambda_{\text{thresh}}$ pooling all gesture states with uniform self/exit transitions; a continuous stroke is spotted as gesture $k$ only when $\log P(\mathbf{O}_{t_0:t} \mid \lambda_k) > \log P(\mathbf{O}_{t_0:t} \mid \lambda_{\text{thresh}})$.

#### 3. Bayesian Intent Inference & Early Prediction (`PredicTaps`)

Rather than waiting for deterministic completion, Bayesian intent inference maintains a posterior distribution across candidate hypotheses $G_1, \dots, G_K$ updated recursively at every frame:

$$P(G_k \mid \mathbf{x}_{1:t}) = \frac{P(\mathbf{x}_t \mid G_k, \mathbf{x}_{1:t-1})\, P(G_k \mid \mathbf{x}_{1:t-1})}{\sum_{j=1}^{K} P(\mathbf{x}_t \mid G_j, \mathbf{x}_{1:t-1})\, P(G_j \mid \mathbf{x}_{1:t-1})}$$

Critically, **gesture error costs are asymmetric**: committing a false-positive single tap during an intended double tap triggers an unintended action, whereas falsely predicting a double tap merely falls back to the legacy timeout. Decision-theoretic gating therefore requires an asymmetric **confidence activation threshold** $\tau_{\text{act}} > 0.5$.

**Source-Verified Case Study — *PredicTaps* (Nishida, Ikematsu, Sato, Yamanaka & Tsubouchi, PACMHCI Vol. 7, No. MHCI, Article 224, Sept 2023; DOI [`10.1145/3604271`](https://doi.org/10.1145/3604271), [`arXiv:2408.02525`](https://arxiv.org/abs/2408.02525)):**
- **Biomechanical Principle:** Human visuomotor reaction time is **260–290 ms**, whereas a double tap must finish within **200–300 ms**. Therefore, a double tap is a **predetermined motor program** planned *before* the first contact lands, altering the dwell duration and contact mechanics of Tap #1!
- **Model & Asymmetric Gate (`PAT`):** Uses **L1-regularized Logistic Regression** (`LIBLINEAR v1.94`) outputting $s \in [0, 1]$ ($s \to 1$: single tap; $s \to 0$: first contact of a double tap). Instead of a symmetric `0.5` cutoff, PredicTaps enforces a tunable **PredicTaps Activation Threshold (`PAT`, e.g., `0.6–0.7`)**:
  $$\text{Decision}(s) = \begin{cases} \text{Execute Single Tap Immediately} & \text{if } \text{PAT} \le s \le 1 \\ \text{Wait for Conventional Timeout} & \text{if } 0 \le s < \text{PAT} \end{cases}$$
- **Extracted Features (standard OS/Web Touch APIs only—no kernel hacks):**
  - *Laptop Touchpad (90 Hz, 114,196 daily-use taps):* tapping completion time (`down → up`, strongest weight `+5.615`), maximum contact size (`-0.1186` — larger/quicker impact correlates with double tap), mean finger velocity `(X, Y)`, down-to-up displacement `(X, Y)`, touchdown/touchup coordinates `(X, Y)`, AC/battery status (zeroed by L1).
  - *Smartphone Touchscreen (60 Hz via Web Touch API):* **tapping completion time (`down → up`)** and **maximum contact size** (raw screen coordinates deliberately omitted because UI target placement varies across screens).
- **Verified Results:** Cuts single-tap latency from the conventional **150–500 ms** wait window down to **`12 ms` on laptops** and **`17.6 ms` on smartphones**—achieving **100% classification accuracy** on the top 50% general / top 60% within-user confidence slices on smartphones (and `>98.75%` on the top 80% within-user), with a positive `5.588 / 7` user usefulness rating and zero latency regression on ambiguous taps.

---

### 31.3.3 Production OS On-Device ML Gesture Models (Source-Verified)

#### 1. Chromium / ChromeOS / Android 13+ Neural Palm Rejection (`NeuralStylusPalmDetectionFilter` / `libpalmrejection`)

Chromium's Ozone evdev neural palm detector ([`chromium/chromium@81385fb2a4`](https://github.com/chromium/chromium/tree/81385fb2a4c714b5594d13d3bdcc8c7017241643/ui/events/ozone/evdev/touch_filter)) ships in ChromeOS **and is embedded directly inside Android 13+'s `InputFlinger` (`UnwantedInteractionBlocker.cpp`, cross-ref Ch. 05)**. Rather than a heavy runtime, its TensorFlow graph is AOT-compiled to zero-dependency C++ via `tf.native`.

**Hardware Feature Preprocessing ([`neural_stylus_palm_detection_filter_util.cc:107-135`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/ui/events/ozone/evdev/touch_filter/neural_stylus_palm_detection_filter_util.cc#L107-L135)):**
- Requires Linux evdev `ABS_MT_POSITION_X`, `ABS_MT_POSITION_Y`, `ABS_MT_TOUCH_MAJOR` (and optionally `ABS_MT_TOUCH_MINOR`).
- Normalizes `major_radius` and `minor_radius` by sensor resolution plus an optional per-board calibration polynomial (`radius_polynomial_resize`, e.g., calibrated coefficients for `hatch`, `reef`, and `Elan Touchscreen` in [`palm_detection_filter_factory.cc:77-88`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/ui/events/ozone/evdev/touch_filter/palm_detection_filter_factory.cc#L77-L88)).
- Computes nearest screen-edge distance in millimeters:
  ```cpp
  float nearest_x_edge = std::min(touch.x, dev_info.max_x - touch.x);
  float nearest_y_edge = std::min(touch.y, dev_info.max_y - touch.y);
  sample.edge = std::min(nearest_x_edge / dev_info.x_res, nearest_y_edge / dev_info.y_res);
  ```

**Exact Feature Vector Construction ([`neural_stylus_palm_detection_filter.cc:380-530`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/ui/events/ozone/evdev/touch_filter/neural_stylus_palm_detection_filter.cc#L380-L530)):**
- **`kFeaturesPerSample = 5`** (repeated for up to `max_sample_count` chronological or fixed-period resampled frames, zero-padded for shorter strokes):
  1. `sample.major_radius` (mm)
  2. `sample.minor_radius <= 0.0 ? sample.major_radius : sample.minor_radius` (mm)
  3. `distance` — Euclidean displacement in mm from the previous sample (`0` for sample `0`)
  4. `sample.edge` — nearest bezel distance in mm
  5. `1.0` — sample existence indicator (`0.0` in padded slots)
- **+ 3 stroke-level summaries** appended after the sample slots:
  1. `fill_proportion` (`sample_count / max_sample_count`)
  2. Total endpoint displacement `EuclideanDistance(front().point, back().point)`
  3. Start sequence number `max(0, samples_seen - max_sample_count)`
- **+ Neighbor context:** Finds the `biggest_near_neighbor_count = 4` largest concurrent/recent strokes (within `max_neighbor_distance_in_mm` and `max_dead_neighbor_time = 100 ms`), prepending **`kExtraFeaturesForNeighbor = 2`** (`1.0` existence + centroid Euclidean distance) before each neighbor's full stroke feature block (zero-padded if fewer than 4 neighbors exist).

**Exact Compiled MLP Architectures ([`onedevice_train_palm_detection_filter_model.cc:69-101`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/ui/events/ozone/evdev/touch_filter/palm_model/onedevice_train_palm_detection_filter_model.cc#L69-L101), [`inference.cc:13884-13953`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/ui/events/ozone/evdev/touch_filter/palm_model/onedevice_train_palm_detection_filter_inference.cc#L13884-L13953), [`inference_beta.cc:2429-2470`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/ui/events/ozone/evdev/touch_filter/palm_model/onedevice_train_palm_detection_filter_inference_beta.cc#L2429-L2470)):**

| Model Variant | Input Vector Breakdown | Exact MLP Topology (`tf.native`) | Logit Threshold | Notable Runtime Rules |
| --- | --- | --- | --- | --- |
| **Alpha Model** (default) | `max_sample_count = 6` → `33` target + `4 × (2 + 33)` neighbors = **`173` floats** | `173 → 117 (ReLU) → 115 (ReLU) → 59 (ReLU) → 1` | `0.90271` | Neighbor radius `100 mm`; early-stage evaluation at `2` samples (`nn_delay_start_if_palm = true`) holds delivery if palm suspected! |
| **Beta Model** | `max_sample_count = 12` → `63` target + `4 × (2 + 63)` neighbors + `tracking_ids_count_within_session_` + `active_tracking_ids_.size()` = **`325` floats** | **`325 → 20 (ReLU) → 1`** (single 20-unit hidden layer!) | `4.465` | Neighbor radius `200 mm`; `min_sample_count = 5`; ultra-fast ~6.5K MACs |
| **Fast-Path Heuristic** (both) | Single-sample radius/area check | Deterministic gate before NN | `touch_limit = 20.0`, `area_limit = 400.0` | Immediately suppresses unambiguous massive palms |
| **`HeatmapPalmDetectionFilter`** | Raw 2D capacitive heatmap frames ([`heatmap_palm_detection_filter.h`](https://github.com/chromium/chromium/blob/81385fb2a4c714b5594d13d3bdcc8c7017241643/ui/events/ozone/evdev/touch_filter/heatmap_palm_detection_filter.h)) | External ML heatmap detector (CNN) | Model-defined | Suspends heatmap model ~100 ms after last new tracking ID to save power |

#### 2. Android SystemUI Edge Back Disambiguation (`EdgeBackGestureHandler` + `BackGestureTfClassifierProvider` / TFLite)

Verified directly in AOSP [`EdgeBackGestureHandler.java:905-1024`](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/packages/SystemUI/src/com/android/systemui/navigationbar/gestural/EdgeBackGestureHandler.java#L905-L1024) and [`BackGestureTfClassifierProvider.java:27-66`](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/packages/SystemUI/src/com/android/systemui/navigationbar/gestural/BackGestureTfClassifierProvider.java#L27-L66) (overridden by Google/vendor SystemUI's TFLite classifier implementation, commonly referenced as `BackGestureTfLiteClassifier` / `BackGestureTfClassifierProviderGoogle`):

- **Dual-Zone Gating (`isWithinTouchRegion`, lines 985–998):**
  1. Touchdowns inside the tightest inner bezel (`x < mMLEnableWidth + mLeftInset` or mirrored right edge) **unconditionally allow** the system back gesture without running inference.
  2. Touchdowns in the **ambiguous transition band** between `mMLEnableWidth` and `mEdgeWidthLeft`/`mEdgeWidthRight` invoke `getBackGesturePredictionsCategory(x, y, app)`—provided the foreground app package is present in the privacy-preserving top-100 app vocabulary `mVocab` (`app != -1`).
- **Exact 5-Feature Input Tensor (`featuresVector`, lines 920–926):**
  ```java
  // aosp-mirror/platform_frameworks_base @ 1cdfff555f — EdgeBackGestureHandler.java:920-932
  Object[] featuresVector = {
      new long[]{(long) mDisplaySize.x},   // 1. Screen width (px)
      new long[]{(long) distanceFromEdge}, // 2. Horizontal distance from nearest bezel (px)
      new long[]{(long) location},         // 3. Edge side: 1 = left, 2 = right
      new long[]{(long) app},              // 4. Foreground app vocab ID (mVocab lookup)
      new long[]{(long) y},                // 5. Vertical touchdown coordinate (px)
  };
  mMLResults = provider.predict(featuresVector);
  return mMLResults >= mMLModelThreshold ? 1 : 0;
  ```
- **Conflict Resolution:** If the TFLite model outputs `< mMLModelThreshold`, `withinRange` flips to `false` and the foreground app receives the swipe unimpeded (e.g., opening a navigation drawer or scrubbing a slider near the edge). Explicit app `View.setSystemGestureExclusionRects` (`mExcludeRegion`, capped at 200 dp per edge) still overrides a positive ML prediction unless sticky immersive nav bars are transiently shown.

#### 3. Android 14 `MotionPredictor` (Cross-Ref Ch. 05) & Apple Watch Series 9 Double Tap

- **Android 14 `MotionPredictor` (brief cross-ref to Ch. 05 / `../part_2_os_and_native_stacks/05_android_velocity_pipeline_physics.md` §2.4):** Native `TfLiteMotionPredictorModel` (`frameworks/native/libs/input/MotionPredictor.cpp`) predicting single-pointer `ToolType::STYLUS` strokes at **240 Hz** (`12500000 / 3 ≈ 4.167 ms` intervals) from relative polar coordinates $(r, \phi)$ plus `pressure`, `tilt`, and `orientation`, skipping resampled input points (`isResampled == true`).
- **Apple Watch Series 9 / Ultra 2 Double Tap (Multimodal Wearable ML):** Verified in [Apple Newsroom (Sept 12, 2023)](https://www.apple.com/newsroom/2023/09/apple-introduces-the-advanced-new-apple-watch-series-9/)—runs an always-awake machine learning classifier on the **S9 SiP's 4-core Neural Engine** that fuses **accelerometer + gyroscope** (micro-wrist-movement signature) with the **optical heart sensor (PPG)** (distinct wrist blood-flow pulse waveform caused by flexing the flexor pollicis longus & flexor digitorum muscles when tapping index finger and thumb together), operating with zero touchscreen contact and minimal impact on 18-hour battery life.

---

### 31.3.4 Web On-Device ML Options & The 120 Hz Latency Budget

At **120 Hz** (8.33 ms total frame budget) or **240 Hz** (4.17 ms), any ML gesture classifier running synchronously in the `pointermove` input pipeline—before layout, style, and paint—must stay strictly under **`< 0.5 ms` per frame** with **zero per-frame heap allocations** (to avoid V8/JSC GC pauses).

| Runtime / Approach (Dec 2026) | Backends & Support | Bundle / Startup Cost | Per-Frame Inference (Small Gesture MLP / 1D-CNN) | Best Use Case |
| --- | --- | --- | --- | --- |
| **Hand-Rolled Quantized / `Float32Array` MLP in Pure JS** | Universal (every JS engine) | **`< 5 KB` gzipped**; `0 ms` startup | **`0.01–0.15 ms`** (sync, zero GC) | **Recommended default** for palm rejection, tap/double-tap (`PredicTaps`), swipe vs. scroll disambiguation, and `< 20K`-param tabular/sequence MLPs |
| **LiteRT.js (`@litertjs/core`)** ([Google AI Edge](https://developers.google.com/edge/litert/overview), released Jul 2026) | XNNPACK (WASM CPU), ML Drift (WebGPU), experimental WebNN | ~0.5–2 MB WASM + `.tflite` weights; manual `.delete()` tensor cleanup | `0.2–2 ms` WASM (sync-like); WebGPU async readback adds frame latency | Sharing `.tflite` models across Android/iOS/Web (e.g., multi-stroke handwriting CNN/RNN or capacitive heatmap models) in a Web Worker |
| **ONNX Runtime Web (`onnxruntime-web`)** | WASM (SIMD/Threads), WebGPU, WebGL | Multi-MB WASM + 100–400 ms WebGPU shader warmup | `0.5–5 ms` WASM; `6–18 ms` WebGPU for vision-scale nets | Heavy PyTorch/ONNX models (camera hand-pose, Transformer handwriting recognition) offloaded to a Web Worker |
| **W3C WebNN API (`navigator.ml`)** | Behind flags / dev trials in Chrome & Edge; **not shipped in Safari/Firefox** (as of Dec 2026) | `0 KB` (browser native) | NPU-accelerated (async `dispatch`) | Future compilation target behind LiteRT.js / ORT Web—**do not depend on directly in production yet** |

#### Production Zero-Allocation Tiny Int8-Quantized MLP in Pure JS (`< 1 KB`, `< 0.05 ms`)

Mirrors Chromium Beta's `325 → 20 → 1` topology (or smaller `32 → 16 → 1` web gesture classifiers) using pre-allocated `Float32Array` scratch buffers and dequantized `Int8Array` weights:

```ts
export class TinyGestureMLP {
  private readonly h1: Float32Array;
  constructor(
    private readonly inDim: number,
    private readonly hiddenDim: number,
    private readonly w1: Int8Array,    // [hiddenDim * inDim], quantized int8
    private readonly s1: number,       // weight dequantization scale
    private readonly b1: Float32Array, // [hiddenDim]
    private readonly w2: Int8Array,    // [hiddenDim]
    private readonly s2: number,
    private readonly b2: number,
  ) {
    this.h1 = new Float32Array(hiddenDim); // Pre-allocated: zero GC during pointermove!
  }

  /** Returns sigmoid probability in [0, 1]; runs in < 0.05 ms for 325→20→1 */
  predict(features: Float32Array): number {
    const { inDim, hiddenDim, w1, s1, b1, w2, s2, b2, h1 } = this;
    for (let j = 0; j < hiddenDim; j++) {
      let acc = 0;
      const row = j * inDim;
      for (let i = 0; i < inDim; i++) {
        acc += w1[row + i] * features[i];
      }
      const val = acc * s1 + b1[j];
      h1[j] = val > 0 ? val : 0; // ReLU
    }
    let logit = 0;
    for (let j = 0; j < hiddenDim; j++) {
      logit += w2[j] * h1[j];
    }
    logit = logit * s2 + b2;
    return 1 / (1 + Math.exp(-logit));
  }
}
```

---

## 31.4 Engineering Decision Checklist & Test Matrix

### 31.4.1 Engineering Decision Checklist

1. **Framework Integration Hygiene**
   - [ ] **Passive Audit:** Never call `e.preventDefault()` inside React `onTouchMove`/`onWheel`, Svelte 5 `ontouchmove`, or SolidJS `onTouchMove` JSX/template props. Use CSS `touch-action` + Pointer Events, or attach an explicit non-passive escape hatch (`ref.addEventListener(..., { passive: false })`, Svelte `on()`, Solid `on:touchmove`, Lit `@eventOptions({ passive: false })`).
   - [ ] **Render-Loop Isolation:** Keep 60–240 Hz `pointermove` handlers completely out of React `setState`/`startTransition` and Angular template `(pointermove)` bindings (even in Zoneless Angular v21+, where `wrapListener` still calls `markViewDirty()`!). Mutate DOM transforms/WAAPI directly and sync framework state only on discrete phase boundaries (`start`, `snap`, `end`).
   - [ ] **Teardown & Reparenting Safety:** Verify `destroy()` is strictly idempotent under React `StrictMode` double-mount and restores exact prior inline `touch-action`/`user-select`. For Web Components participating in drag-to-reorder, use `moveBefore()` + `connectedMoveCallback()` and inspect `e.composedPath()[0]` across Shadow DOM.
   - [ ] **Propagation Consistency:** Do not mix delegated (`onPointer*`) and direct native `addEventListener` handlers across parent/child boundaries in Svelte 5 or SolidJS; guard React parents with `e.currentTarget.contains(e.target)` against Portal Fiber-tree bubbling.
2. **Animation Pipeline Selection**
   - [ ] **Default to Native Scroll First:** If the gesture is a 1D carousel, sticky header, progress indicator, or simple snap sheet, use Baseline CSS Scroll-Driven Animations (`animation-timeline: scroll()`/`view()`) + `scroll-snap` + `scrollend` (declaring `animation-timeline` *after* `animation`, with non-zero duration for Firefox and `@media (prefers-reduced-motion: no-preference)`).
   - [ ] **Use WAAPI Scrubbing for Interactive JS Drags:** Pause a `linear` + `fill: 'both'` animation during drag, hand off to compositor via `playbackRate` + `play()` on release, finalize with `commitStyles()` + `cancel()`, and read live `DOMMatrix(getComputedStyle(el).transform)` on mid-flight re-grab.
   - [ ] **Guard View Transitions Against Swipe-Back Double Animations:** Always check `event.hasUAVisualTransition` on `NavigateEvent` and `PopStateEvent` before calling `document.startViewTransition()`, clean up temporary `viewTransitionName` after `finished` for BFCache safety, and call `skipTransition()` if a live pointer gesture interrupts an active transition.
3. **Probabilistic & ML Gesture Recognizers**
   - [ ] **Justify ML Over Heuristics:** Upgrade from deterministic state machines to DTW/HMM/ML only when context-dependent boundary ambiguity, morphological noise (palm/thumb), continuous unsegmented strokes, or early prediction (`PredicTaps`) demonstrably outperform tuned thresholds.
   - [ ] **Enforce Asymmetric Risk Gating:** Apply a calibrated confidence threshold (`PAT` / logit threshold) so uncertain predictions safely degrade to the conventional fallback path rather than emitting false-positive destructive actions.
   - [ ] **Stay Within the `< 0.5 ms` Synchronous Budget:** Prefer pure-JS pre-allocated `Float32Array`/`Int8Array` MLPs (`< 5 KB`) for per-frame touch/pointer classification; push heavier LiteRT.js / ONNX Runtime Web models off the main thread into a Web Worker.

---

### 31.4.2 Verification & Deterministic Replay Test Matrix

| Category | Test Case | Setup / Stimulus | Pass / Fail Assertion |
| --- | --- | --- | --- |
| **React Passive & Portal** | Non-passive wheel pinch + Portal isolation | Mount draggable parent with `createPortal` modal; fire `wheel` (`ctrlKey: true`) + `pointerdown` inside modal | Zero `"Unable to preventDefault inside passive event listener"` console warnings; parent drag does not trigger from Portal `pointerdown` |
| **React `StrictMode`** | Double-mount idempotency & style restoration | Render component with existing `style="touch-action: pan-y"` inside `<StrictMode>`; mount → unmount → remount → unmount | Exactly 1 active listener set after mount; `el.style.touchAction === 'pan-y'` restored on unmount; zero leaked `window` listeners |
| **Angular Zone / Zoneless** | Zero CD ticks during 120 Hz drag | Spy on `ApplicationRef.tick` / `ChangeDetectionScheduler.notify`; dispatch 120 synthetic `pointermove` events over 1 s | `0` change-detection ticks during `pointermove`; exactly `1` tick on `pointerup` commit |
| **Svelte 5 / SolidJS Delegation** | Propagation order & non-passive touch | Nest child (`onpointerdown` + `stopPropagation`) inside parent (`on()` / `on:pointerdown`); fire `touchmove` calling `preventDefault()` | Child fires strictly before parent; `defaultPrevented === true` on non-passive `touchmove` |
| **Web Components** | Shadow DOM handle hit-test & `moveBefore()` reorder | Drag handle inside open `ShadowRoot`; call `parent.moveBefore(card, sibling)` mid-drag | `composedPath()[0]` identifies inner handle; `connectedMoveCallback` runs, `disconnectedCallback` does **not** run, pointer capture stays intact |
| **WAAPI Re-Grab & Cleanup** | Mid-flight interruption & cascade hygiene | Release swipe (free-flight running at 50%), dispatch new `pointerdown` mid-flight, then finish | Zero visual jump (`|newStartY - liveMatrix.m42| < 1 px`); `el.getAnimations().length === 0` after `commitStyles()` + `cancel()` |
| **Scroll-Driven Animations** | Cross-engine progress & `scrollend` sync | Scroll snap carousel across Chromium, Safari 26.2+, Firefox 159+; toggle `prefers-reduced-motion: reduce` | Progress bar `scaleX` tracks `scrollLeft / maxScroll` with 0 JS scroll listeners; `scrollend` fires once after momentum stops; animations disable cleanly under reduced motion |
| **View Transitions** | Swipe-back double-animation guard | Dispatch `PopStateEvent` / `NavigateEvent` with `hasUAVisualTransition: true` (and test real iOS Safari edge-swipe + BFCache back/forward) | `document.startViewTransition` is **not** called when `hasUAVisualTransition === true`; temporary `viewTransitionName` cleared after `finished` |
| **ML / Probabilistic Replay** | Deterministic golden-corpus replay & threshold gate | Replay recorded raw touch/pointer traces (with exact timestamps, `width`/`height`, coordinates) through DTW / HMM / `TinyGestureMLP` in Node, Chromium, WebKit, Gecko | Bit-consistent output probability (`|p - p_ref| < 1e-5`); false-positive early-commit rate `≤ 0.5%` at configured `PAT`; 99th-percentile per-frame inference `< 0.5 ms` under 4× CPU throttling and `0` heap allocations per frame |
| **ML Adversarial Fuzzing** | Synthetic palm, bezel graze & high-jitter streams | Inject 1,000 fuzzed traces (expanding edge ellipses, dropped frames, 240 Hz jitter, 0-duration taps, `NaN`/negative radii) | Zero `NaN` logits or unhandled exceptions; palm rejection precision/recall within regression bounds; graceful fallback on unknown/truncated inputs |

---

**Navigation:** [← Ch. 29: Transformed Coordinates, Nested Arbitration & Pointer Lock](../part_1_foundations/29_css_transforms_coordinate_geometry_and_pointer_lock.md) | [Master Index](../README.md) | [Ch. 31: Trackpad Web API Mechanics, Latching & Lifecycles →](../part_5_browser_quirks_and_trackpads/31_trackpad_web_api_mechanics_latching_and_lifecycle.md)
