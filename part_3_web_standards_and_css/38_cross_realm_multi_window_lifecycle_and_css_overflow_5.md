<!-- Part 3 · Web Standards, CSS & DOM Boundaries | Chapter 38 | Internal Section Prefix: §39 -->
> **Part 3 · Web Standards, CSS & DOM Boundaries · Chapter 38** *(Internal section prefix: `§39`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 39: Cross-Realm / Multi-Window (`Document Picture-in-Picture`, Popouts, Iframes), Library Lifecycles, SSR/Hydration & Native CSS Overflow Level 5 Carousels

> **Chapter Cross-References & Scope Boundary:**
> This chapter (Book Chapter 38, internal section prefix `§39`) addresses four production-critical architectural domains that gesture recognizers and UI interaction libraries routinely overlook until they break in real multi-window web apps, server-rendered frameworks, long-lived SPAs, or modern declarative CSS layouts:
> 1. **Cross-Realm & Multi-Window Execution** (`Document Picture-in-Picture`, `window.open()` popouts, and same-origin `<iframe>`s) — where global `instanceof` checks silently fail, `window`/`document` listeners orphan, and multi-monitor DPR shifts invalidate geometry.
> 2. **Memory-Safe Lifecycles** — `AbortController` / `AbortSignal.any()` teardown, `WeakMap` / `FinalizationRegistry` GC semantics, Custom Element `adoptedCallback()` / `connectedMoveCallback()`, and atomic `Element.moveBefore()`.
> 3. **SSR, Hydration & Non-DOM Runtime Safety** — zero-crash module evaluation in Node 22+, Edge Workers, Next.js, Nuxt, SvelteKit, and Astro, plus hydration-safe `touch-action` / `user-select` mutation and lazy capability detection.
> 4. **Native CSS Overflow Level 5 Carousels & Declarative Gestures** — knowing **when NOT to ship a JavaScript gesture recognizer**, backed by live W3C spec and Blink/WebKit/Gecko source verification as of December 2026.
>
> To avoid duplicating material already verified elsewhere in this knowledge base:
> - **Shadow DOM event retargeting, `<slot>` projection, cross-origin OOPIFs / Fission / Site Isolation, Top-Layer `<dialog>` / `[popover]`, focus/blur, and HTML5 Drag-and-Drop** are covered in [Ch. 27 (§28)](../part_3_web_standards_and_css/27_shadow_dom_iframes_top_layer_focus_and_dnd.md); `§39.1` focuses strictly on **same-origin cross-realm JS prototype boundaries, `Document Picture-in-Picture`, `window.open()` popouts, `getScreenDetails()`, and DOM adoption across documents**.
> - **Framework event delegation internals (React 19, Angular 22, Vue 3.5, Svelte 5, SolidJS, Lit), View Transitions, and ML gestures** are covered in [Ch. 30 (§31)](../part_6_toolkits_and_domains/30_web_frameworks_animations_and_ml_gestures.md); `§39.3` focuses strictly on **SSR module-import safety, hydration-mismatch avoidance, and framework-agnostic effect-boundary contracts**.
> - **CSS `touch-action`, `overscroll-behavior`, `scroll-snap` Level 1/2 mechanics, and `scrollend` / `scrollsnapchange` / `scrollsnapchanging` event lifecycles** are covered in [Ch. 11 (§13)](../part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md) and [Ch. 31 (§32)](../part_5_browser_quirks_and_trackpads/31_trackpad_web_api_mechanics_latching_and_lifecycle.md); `§39.4` builds on them to audit **CSS Overflow Level 5 (`::scroll-button()`, `::scroll-marker`, `::scroll-marker-group`, `:target-current`, `scroll-target-group`), CSS UI 4 `interactivity: inert`, and CSS Conditional 5 `@container scroll-state(...)`**.
> - **Desktop mouse fallback ergonomics, cursor locking, and pointer-capture mechanics** are detailed in [Ch. 32 (§33)](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md) and [Ch. 29 (§30)](../part_1_foundations/29_css_transforms_coordinate_geometry_and_pointer_lock.md).

---

### Source Provenance & Pinned Commits (Verified December 16, 2026)

| Repository | Pinned Commit SHA | Commit Date (UTC) | Primary Files Verified |
| --- | --- | --- | --- |
| `chromium/chromium` | `6e89e496bcd657a43dbb6b333e52a600e8e613d9` | 2026-12-16 | `third_party/blink/renderer/modules/document_picture_in_picture/{document_picture_in_picture.cc,picture_in_picture_controller_impl.cc}`, `third_party/blink/renderer/modules/screen_details/{screen_details.cc,screen_detailed.cc}`, `third_party/blink/renderer/core/dom/events/event_target.cc`, `third_party/blink/renderer/core/dom/{container_node.cc,document.cc,element.cc,tree_scope_adopter.cc,scroll_button_pseudo_element.cc,scroll_marker_group_data.cc,scroll_marker_pseudo_element.cc}`, `third_party/blink/renderer/core/input/{pointer_event_manager.cc,event_handler.cc}`, `third_party/blink/renderer/core/css/{scroll_button.css,scroll_marker.css,scroll_state_query_snapshot.cc}` |
| `WebKit/WebKit` | `19c724ed81a685d4ddf598927084094c77ef7331` | 2026-12-16 | `Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml`, `Source/WebCore/dom/{EventTarget.cpp,ContainerNode.cpp,CustomElementReactionQueue.cpp}`, `Source/WebCore/css/query/ContainerQueryParser.cpp`, `Source/WebCore/style/ContainerQueryEvaluator.cpp`, `Source/WebCore/css/CSSProperties.json` |
| `mozilla-firefox/firefox` | `d5a9ac171453565d163a22c112adadaaf794d8ec` | 2026-12-15 | `modules/libpref/init/StaticPrefList.yaml`, `dom/documentpip/DocumentPictureInPicture.cpp`, `dom/events/{EventListenerManager.cpp,PointerEventHandler.cpp}`, `dom/base/{nsINode.cpp,Document.cpp}` |
| `w3c/csswg-drafts` | `11f4e10fa4ef5de6b627a24d29a1571425b64f7e` | 2026-12-15 | `css-overflow-5/Overview.bs`, `css-ui-4/Overview.bs`, `css-conditional-5/Overview.bs` |
| `WICG/document-picture-in-picture` | `1142df3bf683fe55b985d297c35f9516a138e89a` | 2026-02-04 | `spec.bs` |
| `whatwg/dom` | `dcd2afda27250eb3e76b1c1b0a80d4ab4625bf56` | 2026-12-15 | `dom.bs` (`addEventListener` `signal`, `AbortSignal.any()`, `moveBefore()` / `move`, `adopt`) |
| `whatwg/html` | `36250a2a85b308a1bf165497ef180b3047814198` | 2026-12-15 | `source` (`connectedMoveCallback`, `adoptedCallback`, `pagehide` unload sequence) |
| `mdn/browser-compat-data` | `e80a913af8b5a3b1ad126ec5ea1bc325d6d2dd30` | 2026-12-15 | `api/{DocumentPictureInPicture,Window,Element,Document,DocumentFragment,AbortSignal,EventTarget,ScreenDetails,ScreenDetailed,CustomElementRegistry}.json`, `javascript/builtins/FinalizationRegistry.json`, `css/selectors/{scroll-button,scroll-marker,scroll-marker-group,target-current}.json`, `css/properties/{scroll-marker-group,scroll-target-group,interactivity,container-type}.json`, `css/at-rules/container.json` |

---

## Table of Contents

- [39.1 Cross-Realm & Multi-Window Hazards (`Document Picture-in-Picture`, `window.open()`, Same-Origin `<iframe>`)](#391-cross-realm--multi-window-hazards-document-picture-in-picture-windowopen-same-origin-iframe)
- [39.2 Memory-Safe Library Lifecycles: `AbortController`, `WeakMap`, `FinalizationRegistry` & `adoptedCallback`](#392-memory-safe-library-lifecycles-abortcontroller-weakmap-finalizationregistry--adoptedcallback)
- [39.3 SSR, Hydration & Module-Evaluation Safety (Next.js / Nuxt / SvelteKit / Astro / Workers)](#393-ssr-hydration--module-evaluation-safety-nextjs--nuxt--sveltekit--astro--workers)
- [39.4 Native CSS Overflow Level 5 Carousels & Declarative Gestures (When NOT to Use JS Gestures!)](#394-native-css-overflow-level-5-carousels--declarative-gestures-when-not-to-use-js-gestures)
- [39.5 Standalone TypeScript Reference: `RealmSafeGestureHost`](#395-standalone-typescript-reference-realmsafegesturehost)
- [39.6 Workaround Triage Matrix (`WCR01`–`WCR10`) & Verification Test Matrix (`TCR01`–`TCR10`)](#396-workaround-triage-matrix-wcr01wcr10--verification-test-matrix-tcr01tcr10)

---

## 39.1 Cross-Realm & Multi-Window Hazards (`Document Picture-in-Picture`, `window.open()`, Same-Origin `<iframe>`)

Modern desktop web applications increasingly run interactive widgets — video scrubbers, live whiteboard palettes, trading charts, conferencing controls, design inspectors, and rich-text canvases — inside **auxiliary same-origin realms**:
1. **`Document Picture-in-Picture` windows** (`await window.documentPictureInPicture.requestWindow(...)`, always-on-top floating windows — now shipped in **Chrome/Edge 116+** *and* **Firefox 151+ Desktop**!),
2. **Popout windows** (`window.open('', 'inspector', 'popup')`), and
3. **Same-origin `<iframe>` sandboxes / preview panes** (`iframe.contentWindow`).

Because all three share the same origin and same-agent event loop as the opener document, application code running in the **opener realm** directly imports one copy of a gesture library and attaches it to DOM nodes that either **originate inside** or get **adopted into** the auxiliary window's `Document`. That single architectural pattern breaks almost every naive gesture engine on the web in four distinct ways.

```mermaid
flowchart LR
    subgraph OPENER["Opener Realm (mainWindow)"]
        direction TB
        MW["mainWindow Global\nPointerEvent.prototype #A\nHTMLElement.prototype #A\nShadowRoot.prototype #A"]
        LIB["Imported Gesture Library\nEvaluated in Opener Realm\n(Never bind global window!)"]
        EL1["Widget Element\nownerDocument = mainDoc\n[[Prototype]] = #A"]
        MW --- LIB
        LIB -. "Binds to el.ownerDocument.defaultView" .-> MW
    end

    subgraph PIP["Auxiliary Realm (pipWindow / Popout / Same-Origin iframe)"]
        direction TB
        PW["pipWindow Global\nPointerEvent.prototype #B\nHTMLElement.prototype #B\nShadowRoot.prototype #B\n(Prototype #A != #B)"]
        PEV["Dispatched PointerEvent\n[[Prototype]] = #B\nview = pipWindow"]
        EL2["Adopted Widget Element\nownerDocument = pipDoc\nBlink [[Prototype]] = #A\nGecko [[Prototype]] = #B"]
        PW --- PEV
        PEV -->|"Fires on"| EL2
    end

    EL1 -->|"pipDoc.adoptNode(el) / pipDoc.body.append(el)\n(moveBefore THROWS HierarchyRequestError!)\ndisconnected -> adoptedCallback -> connected"| EL2
    EL2 -->|"pagehide on pipWindow:\ncancel active gesture + re-adopt back"| EL1
    LIB ==>|"host.adopt() rebinds blur, pagehide,\nvisibilitychange, matchMedia(dppx),\ngetComputedStyle, cursor root to pipWindow"| PW
```

### 39.1.1 The `instanceof` Trap — AND the Post-Adoption Double-Trap!

In ECMAScript, every `Window` creates its own **Realm** with distinct intrinsic constructor objects and prototypes. When a gesture library is imported in `mainWindow` and handles events or elements inside a `Document PiP` window, `window.open()` popout, or same-origin `<iframe>`:

| Naive Check in Opener-Realm Library | Native Node / Event Created Inside `pipWindow` / `iframe` | Node Created in `mainWindow`, Then Adopted via `pipDoc.body.append(el)` (Blink) | Node Created in `mainWindow`, Then Adopted via `pipDoc.body.append(el)` (Gecko 151+) |
| --- | --- | --- | --- |
| `ev instanceof PointerEvent` | **`false`** (`pipWindow.PointerEvent !== mainWindow.PointerEvent`) | **`false`** (event is constructed in `pipWindow`'s realm!) | **`false`** (event is constructed in `pipWindow`'s realm!) |
| `ev instanceof MouseEvent` | **`false`** | **`false`** | **`false`** |
| `el instanceof Element` | **`false`** | `true` (Blink keeps creation wrapper) | **`false`** (Gecko transplants wrapper!) |
| `el instanceof HTMLElement` | **`false`** | `true` (Blink keeps creation wrapper) | **`false`** (Gecko transplants wrapper!) |
| `el instanceof el.ownerDocument.defaultView.HTMLElement` | `true` | **`false`!!** (Blink `[[Prototype]]` is still `mainWindow`!) | `true` (Gecko reparented wrapper to `pipWindow`) |
| `root instanceof ShadowRoot` | **`false`** | `true` (Blink) | **`false`** (Gecko) |

Look closely at row 5 — **the Post-Adoption Double-Trap** verified directly from Blink and Gecko C++ source:
- **Blink** (`third_party/blink/renderer/core/dom/tree_scope_adopter.cc:307-365`, [`chromium/chromium@6e89e496bc`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/third_party/blink/renderer/core/dom/tree_scope_adopter.cc#L307-L365)): `TreeScopeAdopter::MoveNodeToNewDocument()` updates `node`'s owning `Document`, migrates `MutationObserver`s (`L322-324`) and event listeners attached directly to `node` (`node.MoveEventListenersToNewDocument(old_document, new_document)`, `L338-340`), and enqueues `adoptedCallback(old_document, new_document)` (`L351-354`). **It does NOT re-prototype `node`'s V8 JS wrapper.** Therefore, after `pipWin.document.body.append(el)`, `el.ownerDocument.defaultView` is `pipWin`, yet `Object.getPrototypeOf(el)` still inherits from `mainWindow.HTMLElement.prototype` — making **even `el instanceof el.ownerDocument.defaultView.HTMLElement` evaluate to `false`!**
- **Gecko** (`dom/base/nsINode.cpp:4855-4886`, [`mozilla-firefox/firefox@d5a9ac1714`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/base/nsINode.cpp#L4855-L4886)): `nsINode::Adopt()` computes `newScope = afterAdoptDoc->GetScopeObject()` (`L4880`) and passes it into `CloneAndAdopt(...)` (`L4885`), which transplants the SpiderMonkey JS wrapper into `pipWin`'s compartment — making `el instanceof mainWindow.HTMLElement` flip to **`false`** while `el instanceof pipWin.HTMLElement` becomes `true`!

**Consequence:** Neither global `instanceof` nor `ownerWindow`-scoped `instanceof` is safe across Blink + Gecko + WebKit when elements can cross documents. Always use **structural, realm-independent predicates**:

```ts
// 100% cross-realm AND post-adoption-safe predicates (never touch global constructors)
export const getOwnerDocument = (target: unknown): Document | null => {
  if (!target || typeof target !== 'object') return null;
  const o = target as Record<string, unknown>;
  if (o.nodeType === 9) return target as Document;
  if (o.ownerDocument && typeof o.ownerDocument === 'object') return o.ownerDocument as Document;
  if (o.document && typeof o.document === 'object' && o.window === target) return o.document as Document;
  return null;
};

export const getOwnerWindow = (target: unknown): Window | null => {
  if (!target || typeof target !== 'object') return null;
  const o = target as Record<string, unknown>;
  if (o.window === target && typeof o.addEventListener === 'function') return target as Window;
  if (o.view && typeof o.view === 'object' && (o.view as Record<string, unknown>).window === o.view) {
    return o.view as Window;
  }
  const doc = o.target ? getOwnerDocument(o.target) : getOwnerDocument(target);
  return doc?.defaultView ?? null;
};

export const isElement = (n: unknown): n is Element =>
  typeof n === 'object' && n !== null && (n as { nodeType?: unknown }).nodeType === 1 &&
  typeof (n as { tagName?: unknown }).tagName === 'string';

export const isHTMLElement = (n: unknown): n is HTMLElement =>
  isElement(n) &&
  (n as { namespaceURI?: unknown }).namespaceURI === 'http://www.w3.org/1999/xhtml' &&
  typeof (n as { style?: unknown }).style === 'object' && (n as { style?: unknown }).style !== null;

export const isShadowRoot = (n: unknown): n is ShadowRoot =>
  typeof n === 'object' && n !== null && (n as { nodeType?: unknown }).nodeType === 11 &&
  isElement((n as { host?: unknown }).host);

export const isPointerEvent = (ev: unknown): ev is PointerEvent =>
  typeof ev === 'object' && ev !== null &&
  typeof (ev as { pointerId?: unknown }).pointerId === 'number' &&
  typeof (ev as { pointerType?: unknown }).pointerType === 'string';

export const isMouseEvent = (ev: unknown): ev is MouseEvent =>
  typeof ev === 'object' && ev !== null &&
  typeof (ev as { button?: unknown }).button === 'number' &&
  typeof (ev as { clientX?: unknown }).clientX === 'number' &&
  !('pointerId' in ev);

export const isTouchEvent = (ev: unknown): ev is TouchEvent =>
  typeof ev === 'object' && ev !== null &&
  typeof (ev as { touches?: unknown }).touches === 'object' &&
  typeof (ev as { changedTouches?: unknown }).changedTouches === 'object';

export const isWheelEvent = (ev: unknown): ev is WheelEvent =>
  typeof ev === 'object' && ev !== null &&
  typeof (ev as { deltaX?: unknown }).deltaX === 'number' &&
  typeof (ev as { deltaY?: unknown }).deltaY === 'number' &&
  typeof (ev as { deltaMode?: unknown }).deltaMode === 'number';
```

### 39.1.2 The Global `window` / `document` Attachment Bug

Any gesture library that references bare `window` or `document` fails catastrophically inside a `Document PiP` window, popout, or same-origin `<iframe>`:

1. **Missed motion, release, and fail-safe events:** Listeners registered via `window.addEventListener('pointermove' | 'pointerup' | 'blur' | 'keydown' | 'pagehide', ...)` or `document.addEventListener('visibilitychange', ...)` bind to the **opener** realm. Pointer events inside `pipWindow` bubble only up to `pipDocument` → `pipWindow`, never to `mainWindow`. Even worse, Blink's `TreeScopeAdopter::MoveNodeToNewDocument()` (`tree_scope_adopter.cc:338-340`) migrates listeners attached *to the adopted element itself*, **not** listeners attached to `mainWindow` or `mainDocument` — silently splitting a gesture engine in half!
2. **Wrong `getComputedStyle()` & `matchMedia()`:** Calling `window.getComputedStyle(el)` from the opener realm against an element living in `pipWindow` can resolve against the wrong stylesheet/viewport media queries (e.g., `display-mode: picture-in-picture`, `prefers-reduced-motion`, viewport breakpoints, or `resolution: Xdppx`). Always call **`ownerWindow.getComputedStyle(el)`** and **`ownerWindow.matchMedia(...)`**.
3. **Wrong cursor-lock & selection target:** Locking drag cursors via `document.documentElement.style.cursor = 'grabbing'` (see [Ch. 32 (§33.4)](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md)) mutates the *opener* tab instead of `el.ownerDocument.documentElement`, leaving the cursor unlocked in `pipWindow` and stuck as `grabbing` in the opener tab!
4. **Throttled opener timers / `requestAnimationFrame` vs. active PiP window:** When the user switches tabs (so the opener tab is backgrounded while the floating `Document PiP` window remains visible on screen), Chromium explicitly disables undrawn-frame throttling on the opener while PiP is open (`SetMayThrottleIfUndrawnFrames(false)` in `picture_in_picture_controller_impl.cc:501`, restored at `L572`), **yet** `mainWindow.requestAnimationFrame()` may still run at the opener monitor's refresh rate or throttle differently from `pipWindow.requestAnimationFrame()` when `pipWindow` is dragged onto a secondary display (e.g., a 120 Hz ProMotion / external display vs. a 60 Hz laptop panel). Always schedule gesture momentum/inertia frames via **`ownerWindow.requestAnimationFrame()`** (and cancel via `ownerWindow.cancelAnimationFrame()` on realm switch!).
5. **User Activation Propagation (`WICG/document-picture-in-picture`):** Per [`spec.bs:542-622`](https://github.com/WICG/document-picture-in-picture/blob/1142df3bf683fe55b985d297c35f9516a138e89a/spec.bs#L542-L622), user gestures inside a Document PiP window propagate transient user activation bidirectionally to the opener (and consuming activation in either window consumes it in both), which allows a click inside `pipWindow` to invoke opener-owned APIs (e.g., opening a fullscreen or permission prompt) — **whereas** a plain `window.open()` popout does **not** automatically mirror user activation back to its opener.

### 39.1.3 Live Spec, Engine Source & Compatibility Verification: `Document Picture-in-Picture` & Window Management (`getScreenDetails`)

#### December 2026 Support Matrix (`mdn/browser-compat-data@e80a913af8` + Live Engine Source)

| API / Feature | Chrome / Edge | Chrome Android | Firefox Desktop | Firefox Android | Safari / iOS | Live Engine Source Status (Dec 2026) |
| --- | --- | --- | --- | --- | --- | --- |
| `window.documentPictureInPicture` & `requestWindow()` | **116+** | `false` | **151+** | `false` | `false` | **Blink:** `picture_in_picture_controller_impl.cc:436-574` (`6e89e496bc`); **Gecko:** `dom.documentpip.enabled = true` on desktop (`StaticPrefList.yaml:3357-3364`), `dom/documentpip/DocumentPictureInPicture.cpp:54-390` (`d5a9ac1714`); **WebKit:** `DocumentPictureInPictureAPIEnabled` (`status: testable`, `defaultValue: false`, `UnifiedWebPreferences.yaml:2255-2263`, `19c724ed81`) |
| `window.getScreenDetails()` / `ScreenDetails` / `ScreenDetailed` | **100+** | `false` | `false` | `false` | `false` | **Blink:** `third_party/blink/renderer/modules/screen_details/{screen_details.cc,screen_detailed.cc}` (`6e89e496bc`); requires `window-management` permission & transient user activation |

#### Key Engine Mechanics Verified in Source

1. **Blink `PictureInPictureControllerImpl::CreateDocumentPictureInPictureWindow`** ([`picture_in_picture_controller_impl.cc:436-534`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/third_party/blink/renderer/modules/document_picture_in_picture/picture_in_picture_controller_impl.cc#L436-L534)):
   - Requires transient user activation (`LocalFrame::HasTransientUserActivation`, `L452-458`) or a consumed `MediaSession` PiP request token, and rejects with `RangeError` if only one of `width`/`height` is non-zero (`L468-476`, matching [`spec.bs:185-190`](https://github.com/WICG/document-picture-in-picture/blob/1142df3bf683fe55b985d297c35f9516a138e89a/spec.bs#L185-L190)).
   - Calls `opener.openPictureInPictureWindow(...)` (`L478`), instantiates a fresh `WindowProxy` (`L493`), copies the opener's base URL (`pip_document->SetBaseURLOverride(opener.document()->BaseURL())`, `L499`), wires `DocumentPictureInPictureObserver` (`ContextLifecycleObserver`) onto `pip_document`'s `ExecutionContext` (`L503-508`), and posts an asynchronous `enter` event on `TaskType::kDOMManipulation` (`L517-534`).
   - **Opener-close / navigation teardown:** Per [`spec.bs:371-432`](https://github.com/WICG/document-picture-in-picture/blob/1142df3bf683fe55b985d297c35f9516a138e89a/spec.bs#L371-L432), destroying or navigating *either* the opener document or the PiP document automatically closes the PiP window.
2. **Gecko Firefox 151+ `DocumentPictureInPicture`** ([`dom/documentpip/DocumentPictureInPicture.cpp:54-220, 371-390`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/documentpip/DocumentPictureInPicture.cpp#L54-L220)):
   - Opens an auxiliary `about:blank` window via `nsPIWindowWatcher::OpenWindow2` with internal feature string `pictureinpicture,top=...,left=...,width=...,height=...` (and `,disallow_return_to_opener`) inheriting the opener's `NodePrincipal()` (`L146-160`).
   - Enforces `sDefaultSize = {400, 300}`, `sMinSize = {240, 50}` (`L120-121`), and caps maximum PiP size to **80% of the opener's screen** (`CalcMaxDimensions`, `L197-206`).
   - Observes `"domwindowclosed"` and `"docshell-position-size-changed"` via `nsIObserverService` (`L58-60, 71-109`) to persist last window geometry unless `preferInitialWindowPlacement: true` is passed.
3. **Multi-Screen Coordinates & Dynamic `devicePixelRatio` Shifts (`ScreenDetails` + `matchMedia`)**:
   - When a user drags a `Document PiP` or popout window across monitors with different DPI scaling (e.g., a `2.0x` Retina laptop screen onto a `1.0x` or `1.25x` external monitor), `pipWindow.devicePixelRatio` changes dynamically *while the window remains open*, and `screenX`/`screenY` can become **negative** on monitors positioned to the left of or above the primary display (`ScreenDetailed::left()`/`top()` in Blink [`screen_detailed.cc:33-35`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/third_party/blink/renderer/modules/screen_details/screen_detailed.cc#L33-L35)).
   - In Chromium with Window Management permission, `ScreenDetails::UpdateScreenInfosImpl()` ([`screen_details.cc:68-130`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/third_party/blink/renderer/modules/screen_details/screen_details.cc#L68-L130)) dispatches `currentscreenchange` whenever `display_id` changes or any `ScreenDetailed` property (including `devicePixelRatio`, `left`/`top`, or HDR headroom) changes.
   - **Zero-permission, cross-browser DPR observer:** Because `getScreenDetails()` is Chromium-only and permission-gated, every gesture/canvas library should observe DPR changes on `ownerWindow` using a self-rearming one-shot **`ownerWindow.matchMedia(\`(resolution: ${ownerWindow.devicePixelRatio}dppx)\`)`** listener (see `watchDevicePixelRatio()` in `§39.5`) — firing cleanly in Chrome, Firefox, and Safari whenever a window crosses monitors or browser zoom changes, so canvas backing stores and physical-slop calibrations re-sync immediately!

### 39.1.4 Active Pointer Capture & In-Flight Gestures on PiP Close (`pagehide`) or Node Adoption

What happens when a user is mid-drag inside a `Document PiP` window (or main window) and either **(a)** presses `Alt+F4` / clicks the PiP close or "Return to opener" button, or **(b)** application code moves the gesture element between documents (`openerDoc.body.append(el)` / `pipDoc.body.append(el)`)?

1. **Closing the PiP window (`pagehide`):**
   - Per WHATWG HTML [`source:115966-115980`](https://github.com/whatwg/html/blob/36250a2a85b308a1bf165497ef180b3047814198/source#L115966-L115980) and [`WICG/document-picture-in-picture/spec.bs:695, 753-765`](https://github.com/WICG/document-picture-in-picture/blob/1142df3bf683fe55b985d297c35f9516a138e89a/spec.bs#L695), closing the PiP window fires **`pagehide` on `pipWindow`** followed by `visibilityState = "hidden"` — **it does NOT reliably deliver a final `pointerup` or `pointercancel` to the element before the document unloads!**
   - **Mandatory rule:** Every gesture host MUST listen to `pagehide` on `ownerWindow` (NOT `unload`, which is blocked by `Permissions-Policy: unload` in Blink `event_target.cc:678-685` and breaks BFCache) and immediately cancel any in-flight gesture, release pointer capture, and restore locked styles before application code re-adopts the widget back into `openerDoc`.
2. **Adopting a node mid-gesture (`adoptNode` / `append` across documents):**
   - **Pointer capture is strictly per-document / per-frame and NEVER crosses documents.**
   - In **Blink** ([`pointer_event_manager.cc:1562-1573, 1614-1617`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/third_party/blink/renderer/core/input/pointer_event_manager.cc#L1562-L1573)), removing `el` from `oldDocument` triggers `ElementRemoved(el)` (clearing `pending_pointer_capture_target_`), and on the next pointer event `ProcessPendingPointerCapture()` checks `!pointer_capture_target->isConnected()` and **re-targets `lostpointercapture` to `pointer_capture_target->ownerDocument()`**! Notice the subtlety: if `el` was synchronously adopted into `pipDoc`, `el->ownerDocument()` is now `pipDoc`, while the opener's `PointerEventManager` loses its target — leaving the recognizer's `activePointerId` wedged unless the gesture engine explicitly cancels the active gesture during `adoptedCallback()` / `adopt()`.
   - In **Gecko** ([`dom/events/PointerEventHandler.cpp:745-778, 1581-1608`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/events/PointerEventHandler.cpp#L1581-L1608)), `DispatchGotOrLostPointerCaptureEvent` similarly checks `!aCaptureTarget->IsInComposedDoc()` (`L1594`) and fires `lostpointercapture` at `targetDoc` (`L1606`) instead of the detached element, meaning an element-only `lostpointercapture` listener will **never hear it** if the element was detached!
   - **Defense in depth:** Cancel active gestures proactively inside `adopt()` / `adoptedCallback()`, AND treat `onPointerDown` detecting `getOwnerDocument(el) !== boundDoc` as a "silent adoption" trigger that auto-rebinds `ownerWindow`/`ownerDocument` listeners even if the caller forgot to invoke `host.adopt()`.

---

## 39.2 Memory-Safe Library Lifecycles: `AbortController`, `WeakMap`, `FinalizationRegistry` & `adoptedCallback`

Long-lived Single-Page Applications (SPAs), virtualized lists, and slide decks mount and unmount thousands of gesture-enabled elements per session. Even a **single leaked listener on `window` or `document`** retains the listener closure, the gesture state machine, the DOM element reference, and — via `parentNode` / sibling pointers — the **entire detached DOM subtree**!

### 39.2.1 `AbortController` / `AbortSignal` & `AbortSignal.any()` Listener Architecture

Historically, gesture libraries leaked listeners through three classic `removeEventListener` bugs:
1. Passing `{ capture: true }` on `addEventListener` but omitting `true` on `removeEventListener` (causing silent no-op removal!).
2. Binding handlers inline (`this.onMove.bind(this)`) without storing the exact bound function reference.
3. Forgetting to clean up dynamic mid-drag listeners (`window` `pointermove` / `pointerup` / `blur` / `keydown`) on early `destroy()` or exception paths.

Passing `{ signal }` to `addEventListener` eliminates all three failure classes by construction. Both `{ signal }` and `AbortSignal.any()` are **Baseline across all browsers**:

| API | Chrome / Edge | Firefox | Safari / iOS | Normative Spec & Engine Verification |
| --- | --- | --- | --- | --- |
| `EventTarget.addEventListener(type, fn, { signal })` | **90+** | **86+** | **15+** | WHATWG DOM [`dom.bs:1238-1244`](https://github.com/whatwg/dom/blob/dcd2afda27250eb3e76b1c1b0a80d4ab4625bf56/dom.bs#L1238-L1244) |
| `AbortSignal.any(signals)` | **116+** | **124+** | **17.4+** | WHATWG DOM [`dom.bs:2196-2250`](https://github.com/whatwg/dom/blob/dcd2afda27250eb3e76b1c1b0a80d4ab4625bf56/dom.bs#L2196-L2250) |

#### Live Engine Internals of `{ signal }` Teardown
- **Blink** ([`third_party/blink/renderer/core/dom/events/event_target.cc:707-727`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/third_party/blink/renderer/core/dom/events/event_target.cc#L707-L727)): Registers an abort algorithm via `options.Signal()->AddAlgorithm(...)` capturing **`WrapWeakPersistent(this)`**, `event_type`, **`WrapWeakPersistent(listener)`**, and **`options.Capture()`** — guaranteeing the exact matching `capture` boolean is passed to `removeEventListener(event_type, listener, capture)` on abort, without creating a strong reference from the `AbortSignal` back to a detached `EventTarget`!
- **WebKit** ([`Source/WebCore/dom/EventTarget.cpp:106-139`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/dom/EventTarget.cpp#L106-L139)): Early-returns `false` if `options.signal->aborted()` (`L106-107`); otherwise attaches an abort algorithm holding `WeakPtr { *this }` and checking `!registeredListener->wasRemoved()` (`L135-136`) so re-adding an identical listener during an abort callback cannot be mistakenly removed.
- **Gecko** ([`dom/events/EventListenerManager.cpp:285-340`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/events/EventListenerManager.cpp#L285-L340)): Early-returns if `aSignal->Aborted()` (`L285-287`); otherwise attaches a `ListenerSignalFollower` (`L336-340`) directly to the registered `Listener` entry.

#### Critical `AbortSignal.any()` Garbage-Collection Retention Hazard (`dom.bs:2248-2250`)

Read WHATWG DOM's normative GC rule for dependent signals ([`whatwg/dom@dcd2afda27`, `dom.bs:2248-2250`](https://github.com/whatwg/dom/blob/dcd2afda27250eb3e76b1c1b0a80d4ab4625bf56/dom.bs#L2248-L2250)):
> *"A non-aborted dependent `AbortSignal` object must not be garbage collected while its source signals is non-empty and it has registered event listeners for its `abort` event or its abort algorithms is non-empty."*

**What this means for gesture libraries:**
Suppose a caller passes a long-lived `appSignal` (e.g., an application-wide or route-wide `AbortSignal`) into `new GestureHost(el, { signal: appSignal })`, and the library binds listeners with:
```ts
const combined = AbortSignal.any([this.internalController.signal, userSignal]);
ownerWindow.addEventListener('blur', this.onBlur, { signal: combined });
```
- If the component unmounts and calls `host.destroy()` → `this.internalController.abort()` → `combined` becomes **aborted**, immediately runs all removal algorithms on `ownerWindow`/`el`, empties its abort algorithms, and releases every reference even though `userSignal` is still live!
- Conversely, if the caller **forgets** to call `host.destroy()` AND `userSignal` never aborts, `combined` remains non-aborted with active abort algorithms, keeping both `combined` and the `ownerWindow` listeners alive until `userSignal` aborts.
- **Two-tier controller pattern (used in `§39.5`):** Keep a **`lifecycleController`** (aborted once on `destroy()`) separate from a per-realm **`bindingController`** (aborted & recreated on `adopt()`). Composing `AbortSignal.any([lifecycleController.signal, bindingController.signal, externalSignal])` allows atomic realm rebinding without destroying the host, and guarantees single-call full teardown via either `host.destroy()` or `externalController.abort()`.

### 39.2.2 Detached DOM Subtrees, `WeakMap`, Observers & Why `FinalizationRegistry` Cannot Replace `destroy()`

| Mechanism | Role in Gesture Library Lifecycle | Memory / GC Reality |
| --- | --- | --- |
| **Strong `Map<Element, Host>`** | **ANTI-PATTERN — NEVER USE** | Globally pins every mounted DOM element (and its entire ancestor/descendant DOM tree) forever if `destroy()` is missed once. |
| **`WeakMap<Element, Host>`** | **Instance lookup & deduplication** (`Host.forElement(el)`) | Does not prevent GC of detached elements — **provided** no external strong root (`window`/`document` listener, `setInterval`, global array) holds a closure referencing `Host` or `el`! |
| **`el.isConnected` guard** | **Stale-node safety on async callbacks & event reentry** | Always verify `el.isConnected` before calling `setPointerCapture()`, `getBoundingClientRect()`, or starting a new gesture sequence. |
| **`ResizeObserver` / `MutationObserver` cleanup** | **Observer teardown** | Active `MutationObserver` callbacks referencing `Host` keep `Host` alive while the observed subtree is reachable; call `observer.disconnect()` inside `destroy()` (or wire an abort listener on `lifecycleController.signal` to invoke `observer.disconnect()`). |
| **`FinalizationRegistry`** (`Chrome 84+`, `Firefox 79+`, `Safari 14.1+`) | **Dev-mode leak detector ONLY — NEVER deterministic `removeEventListener` cleanup!** | **Two fatal reasons it cannot clean up listeners:** (1) Any active listener on `ownerWindow`/`ownerDocument` holds a strong root reference to the handler closure → `Host` → `el`, so the `FinalizationRegistry` callback will **never even run** while `window` listeners remain attached! (2) Even when no `window` listeners exist, ECMAScript gives zero timing guarantees on GC finalization (it may run minutes later or never before process exit). Register a token on construction, `unregister(token)` inside `destroy()`, and emit a dev warning only if a `Host` without `window` bindings was silently GC'd without `destroy()`. |

### 39.2.3 Custom Elements Lifecycles (`adoptedCallback`, `connectedMoveCallback`) & Atomic `Element.moveBefore()`

When a gesture surface is packaged as a Web Component (Custom Element) or lives inside a draggable/reorderable container, two DOM primitives govern its lifecycle: **cross-document adoption** and **intra-document atomic moves**.

#### Case A: Cross-Document Adoption (e.g., Moving into / out of `Document Picture-in-Picture` or Same-Origin `<iframe>`)

Calling `pipWin.document.body.append(customEl)` or `pipWin.document.adoptNode(customEl)` executes WHATWG DOM `adopt` ([`dom.bs:6286-6367`](https://github.com/whatwg/dom/blob/dcd2afda27250eb3e76b1c1b0a80d4ab4625bf56/dom.bs#L6286-L6367)) and enqueues Custom Element callbacks in this exact order ([`whatwg/html/source:80845-80861`](https://github.com/whatwg/html/blob/36250a2a85b308a1bf165497ef180b3047814198/source#L80845-L80861)):

1. **`disconnectedCallback()`** (element removed from `openerDoc` — step 2 of `adopt`, `dom.bs:6292-6293`)
2. **`adoptedCallback(oldDocument, newDocument)`** (node document updated to `pipDoc` — `dom.bs:6358-6360`, Blink `tree_scope_adopter.cc:351-354`, WebKit `CustomElementReactionQueue.cpp:214-225`)
3. **`connectedCallback()`** (element inserted into `pipDoc.body`)

**Critical architectural pattern:** If `disconnectedCallback()` unconditionally destroys gesture configuration/state and `connectedCallback()` re-initializes from scratch, moving a widget into Document PiP works *only if* `connectedCallback()` binds to `this.ownerDocument.defaultView` (never global `window`). Better still: keep options/recognizer configuration intact across adoption, pause/rebind realm listeners via **`adoptedCallback(oldDoc, newDoc)` → `host.adopt()`**, and only perform full teardown if the element remains `!this.isConnected` after a microtask (or on explicit `destroy()`).

#### Case B: Intra-Document Atomic Reordering with `ParentNode.moveBefore()`

Drag-and-drop sortable lists, Kanban boards, and split-pane docks historically had to call `parent.insertBefore(draggedItem, targetSibling)` to reorder DOM nodes. Because `insertBefore()` is implemented as **remove + insert**, it caused catastrophic state loss mid-drag:
- Destroyed active `setPointerCapture()` and fired `lostpointercapture`!
- Blurred focused controls and fired spurious `focusout` / `blur`!
- Reloaded embedded `<iframe>`s, reset `<video>` playback, cancelled CSS animations/transitions, exited fullscreen / Top Layer, and triggered full `disconnectedCallback()` + `connectedCallback()` teardown storms on every Custom Element inside the dragged item!

**`parent.moveBefore(node, referenceChild)`** solves this via WHATWG DOM's atomic `move` algorithm ([`dom.bs:3083-3210, 3618-3629`](https://github.com/whatwg/dom/blob/dcd2afda27250eb3e76b1c1b0a80d4ab4625bf56/dom.bs#L3083-L3210)):

| Browser Engine | `moveBefore()` & `connectedMoveCallback` Support (Dec 2026) | Verified Source Location |
| --- | --- | --- |
| **Chrome / Edge (Desktop & Android)** | **133+** (Shipped) | `container_node.cc:1133-1268`, `element.cc:4433-4438, 4652-4787`, `event_handler.cc:1719-1725` (`6e89e496bc`) |
| **Firefox (Desktop & Android)** | **144+** (Shipped) | `dom/base/nsINode.cpp:3012-3075` (`d5a9ac1714`) |
| **Safari / WebKit** | **`false`** (Implemented behind `MoveBeforeEnabled`, `status: testable`, `defaultValue: false`) | `UnifiedWebPreferences.yaml:4772-4777`, `ContainerNode.cpp:1588-1650`, `CustomElementReactionQueue.cpp:194-212` (`19c724ed81`) |

#### Four Non-Obvious Primary-Source Traps in `moveBefore()`!

1. **`moveBefore()` CANNOT cross documents (throws `HierarchyRequestError`):**
   - WHATWG DOM `move` Step 1 ([`dom.bs:3089-3091`](https://github.com/whatwg/dom/blob/dcd2afda27250eb3e76b1c1b0a80d4ab4625bf56/dom.bs#L3089-L3091)), Gecko [`nsINode.cpp:3025-3030`](https://github.com/mozilla-firefox/firefox/blob/d5a9ac171453565d163a22c112adadaaf794d8ec/dom/base/nsINode.cpp#L3025-L3030), and WebKit [`ContainerNode.cpp:1594-1595`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/dom/ContainerNode.cpp#L1594-L1595) all verify that `newParent` and `node` share the exact same **shadow-including root** (same `Document` or same detached tree). You **cannot** use `moveBefore()` to move a player into a `Document PiP` window or an `<iframe>`; it is strictly for intra-document (including cross-shadow-root within the same document) reordering!
2. **You MUST define `connectedMoveCallback()` on Custom Elements — or `moveBefore()` STILL fires `disconnectedCallback()` + `connectedCallback()`!**
   - Per WHATWG HTML ([`source:79717-79722, 81005-81030`](https://github.com/whatwg/html/blob/36250a2a85b308a1bf165497ef180b3047814198/source#L81005-L81030)) and WebKit [`CustomElementReactionQueue.cpp:201-211`](https://github.com/WebKit/WebKit/blob/19c724ed81a685d4ddf598927084094c77ef7331/Source/WebCore/dom/CustomElementReactionQueue.cpp#L201-L211): when `moveBefore()` enqueues `"connectedMoveCallback"`, if the custom element class does **not** define `connectedMoveCallback`, the browser **falls back to invoking `disconnectedCallback()` followed by `connectedCallback()`**!
   - Even an empty `connectedMoveCallback() {}` (or one that simply re-reads ancestor scroll containers) opts the gesture Web Component out of tear-down/re-attach storms during sortable list reordering!
3. **What Blink's `moveBefore()` ACTUALLY preserves vs. still resets (Live C++ Audit):**
   - **Preserved:**
     - **Active `setPointerCapture()`**: Blink's `EventHandler::ElementRemoved()` ([`event_handler.cc:1719-1722`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/third_party/blink/renderer/core/input/event_handler.cc#L1719-L1722)) explicitly checks `if (!target->IsInAtomicMoveSubtree()) { pointer_event_manager_->ElementRemoved(target); }` — keeping pointer capture alive across live DOM reordering!
     - **Keyboard focus (no `blur`) & nested `<iframe>` state**: `ContainerNode::MoveNode()` ([`container_node.cc:1142-1150`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/third_party/blink/renderer/core/dom/container_node.cc#L1142-L1150)) holds `IsNodeBeingAtomicallyMoved(node)` so `RemoveFocusedElementOfSubtree` does not fire `blur` and `WillRemoveChild` skips `ChildFrameDisconnector`.
     - **CSS animations & Top Layer / Fullscreen**: `Element::RemovedFrom()` ([`element.cc:4743-4762`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/third_party/blink/renderer/core/dom/element.cc#L4743-L4762)) guards Top Layer removal and CSS animation cancellation with `!is_in_atomic_move_subtree`.
   - **Still notified / reset in Blink (`6e89e496bc`) even during `moveBefore()`:**
     - **`PointerLockController::ElementRemoved(this)`** (`element.cc:4674-4676`) is *not* guarded by `!is_in_atomic_move_subtree` (moving a pointer-locked canvas still releases Pointer Lock!).
     - **`MouseWheelEventManager::ElementRemoved(target)`** (`event_handler.cc:1723-1724`) is *not* guarded (mid-wheel scroll targeting resets on the moved node).
4. **Progressive fallback for Safari (`MoveBeforeEnabled: false`):**
   ```ts
   export function moveNodePreservingState(parent: ParentNode, node: Node, ref: Node | null): void {
     if (
       typeof (parent as { moveBefore?: unknown }).moveBefore === 'function' &&
       node.getRootNode({ composed: true }) === parent.getRootNode({ composed: true })
     ) {
       (parent as ParentNode & { moveBefore(n: Node, r: Node | null): void }).moveBefore(node, ref);
     } else {
       parent.insertBefore(node, ref);
     }
   }
   ```

---

## 39.3 SSR, Hydration & Module-Evaluation Safety (Next.js / Nuxt / SvelteKit / Astro / Workers)

Gesture libraries imported by meta-frameworks (Next.js App Router / RSC client components, Nuxt 3/4, SvelteKit, Astro, Remix / React Router, Qwik) or executed inside Edge / WinterTC Workers (Cloudflare Workers, Deno Deploy, Node.js 22+ SSR) are **evaluated on the server during module graph initialization** — long before any DOM exists.

### 39.3.1 Complete Checklist of Server-Side Module-Import Traps

| Global / Expression Evaluated at Top-Level Import | Result in Node.js 22+ / Edge SSR | Why It Traps Library Authors | Safe Pattern |
| --- | --- | --- | --- |
| `window`, `self`, `document` | **`ReferenceError`** | Top-level `const hasTouch = 'ontouchstart' in window;` crashes SSR immediately on `import`. | Guard with `typeof window !== 'undefined' && typeof document !== 'undefined'` lazily inside attach/effect functions. |
| `typeof navigator !== 'undefined'` as a browser check! | **Returns `true` in Node 21+/22+, Deno, Workers!** (`navigator.userAgent === "Node.js/22"`, `navigator.maxTouchPoints === undefined`) | Classic false-positive! Code assumes `window`/`document` exist because `navigator` is defined, then crashes on `window.matchMedia` or `navigator.maxTouchPoints > 0` (`undefined > 0` silently returns `false`). | **NEVER** use `typeof navigator !== 'undefined'` as a DOM guard. Always check `typeof window !== 'undefined' && typeof document !== 'undefined'`. |
| `CSS.supports('touch-action', 'pan-y')` | **`ReferenceError: CSS is not defined`** | `CSS` namespace does not exist in Node/Workers. | Lazy check: `typeof win.CSS?.supports === 'function' && win.CSS.supports(...)` using `ownerWindow`. |
| `matchMedia('(pointer: coarse)')` | **`ReferenceError`** | Even if guarded at import time, caching the result freezes stale state if user attaches/detaches a mouse or moves a PiP window! | Evaluate per-window inside post-hydration attach or listen to `ownerWindow.matchMedia(...).addEventListener('change', ...)`. |
| `PointerEvent`, `MouseEvent`, `TouchEvent`, `WheelEvent` | **`ReferenceError`** | Top-level `const SUPPORTS_PE = typeof PointerEvent !== 'undefined';` silently caches **`false`** in SSR and, if serialized/shared across server mocks, breaks client detection. | Never read event constructors at module scope; inspect events structurally (`isCrossRealmPointerEvent`) at dispatch time. |
| `class MyGestureEl extends HTMLElement {}` | **`ReferenceError: HTMLElement is not defined`** | Importing a Web Component module during SSR crashes before hydration. | Guard custom-element class definition & `customElements.define()` behind `typeof HTMLElement !== 'undefined'` or export a lazy `defineGestureElement(win)` factory. |
| `ResizeObserver`, `MutationObserver`, `IntersectionObserver` | **`ReferenceError`** | Instantiating shared singleton observers at module scope crashes SSR and leaks across SSR requests! | Instantiate per-host inside post-hydration `attach()` using `ownerWindow.ResizeObserver`. |
| Module-level mutable state (`let activeHost = null;`) | **Cross-request memory leak & data bleed in SSR!** | In Node/Edge SSR, module singletons persist across concurrent user requests. | Keep all runtime registries in instance fields or `WeakMap<Element, Host>` (never strong module arrays/Maps). |

### 39.3.2 Hydration Mismatch Hazards (`touch-action`, `user-select` & Lazy Capability Detection)

Even when a gesture library avoids top-level crashes, mutating the DOM too early during client boot causes **React hydration errors (`#418` / `#423`), Vue hydration mismatches, or Svelte DOM thrashing**:

1. **Inline `style="touch-action: none"` / `style="user-select: none"` during render:**
   - If a component computes `style={isClient && isTouch ? { touchAction: 'none' } : undefined}` during render, the server renders `<div class="carousel">` while the client's first hydration pass renders `<div class="carousel" style="touch-action: none">` — triggering a hydration mismatch warning and potentially blowing away server-rendered DOM nodes (which also destroys early user taps that landed before hydration!).
   - **Preferred Pattern A (Zero-Hydration-Cost Static CSS):** Express baseline `touch-action` and `user-select` declaratively in static CSS classes (`.pan-x-surface { touch-action: pan-y; }` — identical on SSR and client, and active **immediately on first paint before JavaScript even downloads**, preventing the pre-hydration browser scroll hijack!).
   - **Safe Pattern B (Dynamic Post-Hydration Inline Mutation + Clean Restore):** When a gesture library *must* apply dynamic inline `touch-action` (e.g., driven by runtime options), apply it **strictly inside post-hydration lifecycle hooks** (`useEffect` in React, `onMounted` in Vue, `$effect` / `use:action` in Svelte, `connectedCallback` in Custom Elements). Snapshot both `el.style.getPropertyValue('touch-action')` and `el.style.getPropertyPriority('touch-action')` before mutating, and restore the exact prior value on `destroy()` so pre-existing author inline styles are never clobbered.
2. **Zero-Cost Lazy Feature Detection (No SSR/Client Divergence):**
   - Never branch initial rendered JSX/HTML on `'ontouchstart' in window`, `navigator.maxTouchPoints > 0`, or `matchMedia('(pointer: coarse)').matches`. Not only does this guarantee hydration mismatches (SSR cannot know whether the user's laptop has a touchscreen), it also violates WCAG 2.2 SC 2.5.6 on 2-in-1 hybrid devices (see [Ch. 32 (§33.1, §33.3)](../part_5_browser_quirks_and_trackpads/32_touch_to_desktop_mouse_translation.md)).
   - Instead, render identical semantic markup on server and client, use CSS media queries (`@media (any-pointer: coarse)`, `@media (hover: hover)`) for visual sizing/hover affordances, and branch interaction logic **lazily per event on `ev.pointerType`** (`"touch"` vs. `"mouse"` vs. `"pen"`).

---

## 39.4 Native CSS Overflow Level 5 Carousels & Declarative Gestures (When NOT to Use JS Gestures!)

One of the highest-leverage engineering decisions a gesture library author or UI architect can make in late 2026 is recognizing **when JavaScript pointer handling should step aside completely in favor of native compositor-driven CSS primitives**. Native CSS scrolling + `scroll-snap` runs off the main thread on the GPU compositor at full display refresh rate (`60–120 Hz`), preserves OS-native physics (rubber-banding, momentum curves, trackpad latching — see [Ch. 11 (§13)](../part_3_web_standards_and_css/11_css_touch_action_scrolling_viewport.md) and [Ch. 31 (§32)](../part_5_browser_quirks_and_trackpads/31_trackpad_web_api_mechanics_latching_and_lifecycle.md)), works before JS hydrates, and avoids breaking browser swipe-to-navigate and assistive technologies.

**CSS Overflow Level 5** ([`w3c/csswg-drafts@11f4e10fa4`, `css-overflow-5/Overview.bs`](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/css-overflow-5/Overview.bs)), paired with **CSS UI Level 4 `interactivity: inert`** ([`css-ui-4/Overview.bs:2564-2628`](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/css-ui-4/Overview.bs#L2564-L2628)) and **CSS Conditional Level 5 `@container scroll-state(...)`** ([`css-conditional-5/Overview.bs:1649-1848`](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/css-conditional-5/Overview.bs#L1649-L1848)), fills the last historical gaps that previously forced developers to import JS carousel libraries: **prev/next buttons, pagination dots, active-slide styling, roving keyboard focus, and hiding off-screen slides from keyboard/AT focus**.

### 39.4.1 Live Spec, Engine Source & December 2026 Compatibility Audit

| Primitive | Spec Source (`w3c/csswg-drafts@11f4e10fa4`) | Chrome / Edge (`BCD@e80a913af8`) | Firefox (Dec 2026) | Safari / WebKit (Dec 2026) | Live Engine Internals Verified |
| --- | --- | --- | --- | --- | --- |
| `::scroll-button(left\|right\|up\|down\|inline-start\|inline-end\|block-start\|block-end\|prev\|next\|*)` | `css-overflow-5/Overview.bs:564-665` | **135+** | `false` | `false` | Blink `scroll_button_pseudo_element.cc:59-290` + UA `scroll_button.css:1-41` |
| `::scroll-marker` & `::scroll-marker-group` (`before`\|`after` \|\| `links`\|`tabs`) | `css-overflow-5/Overview.bs:298-400` | **135+** | `false` | `false` | Blink `scroll_marker_pseudo_element.cc:27-160`, `scroll_marker_group_data.cc:85-320` + UA `scroll_marker.css:1-17` |
| `:target-current` (`:target-before`, `:target-after`) | `css-overflow-5/Overview.bs:401-455` | **135+** | `false` | `false` | Blink `ScrollMarkerChooser::ChooseInternal()` (`scroll_marker_group_data.cc:205-297`) |
| `scroll-target-group: auto` (TOC / real `<a>` scrollspy) | `css-overflow-5/Overview.bs:233-296` | **140+** | `false` | `false` | Blink `ScrollMarkerGroupData::AddToFocusGroup()` accepts `HTMLAnchorElement` (`scroll_marker_group_data.cc:299-309`) |
| `interactivity: auto \| inert` | `css-ui-4/Overview.bs:2564-2628` | **135+** | `false` | `false` | Forces hit-test as `pointer-events: none`, blocks focus, removes from a11y tree (`css-ui-4/Overview.bs:2576-2607`) |
| `container-type: scroll-state` & `@container scroll-state(snapped \| scrollable \| stuck)` | `css-conditional-5/Overview.bs:659-702, 1649-1833` | **133+** | `false` (`layout.css.scroll-state.enabled = false`, Bugzilla `1931980`) | `false` (`CSSScrollStateContainerQueriesEnabled`, `status: testable`, `defaultValue: false`) | Blink `scroll_state_query_snapshot.cc:20-117`; WebKit `ContainerQueryParser.cpp:224-246`, `ContainerQueryEvaluator.cpp:77, 152-173`, `CSSProperties.json:12505-12515` |
| `@container scroll-state(scrolled: ...)` | `css-conditional-5/Overview.bs:1834-1848` | **144+** | `false` | `false` | Blink `scroll_state_query_snapshot.cc:81-84` (`CSSScrolledContainerQueriesEnabled`) |
| `scrollsnapchange` / `scrollsnapchanging` events | `css-scroll-snap-2` (cross-ref [Ch. 31 (§32)](../part_5_browser_quirks_and_trackpads/31_trackpad_web_api_mechanics_latching_and_lifecycle.md)) | **129+** | `false` | `false` | Complements CSS `scroll-state(snapped)` when JS analytics or lazy data loading must react to snap settlement |

### 39.4.2 Engine Internals of CSS Overflow 5 Carousel Primitives

1. **Auto-Disabled, Writing-Mode-Aware `::scroll-button()`** (Blink [`scroll_button_pseudo_element.cc:59-290`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/third_party/blink/renderer/core/dom/scroll_button_pseudo_element.cc#L59-L290)):
   - Physical directions (`up`, `right`, `down`, `left`) are normalized onto the scroll container's `WritingDirectionMode` (`PhysicalToLogical`, `L78-92, 125-145`), and logical directions (`inline-start`, `inline-end`, `block-start`, `block-end`) automatically mirror in RTL and vertical scripts!
   - Activation (`HandleButtonActivation()`, `L188-212`) calls `scrollable_area->ScrollByPageWithSnap(*direction)` (`L205`), scrolling by one page step (~85% of the scrollport, [`css-overflow-5/Overview.bs:581-585`](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/css-overflow-5/Overview.bs#L581-L585)) and snapping cleanly to the next snap target via `PageScrollSnapStrategy`.
   - **Automatic `:disabled` & focus removal at boundaries:** `ScrollButtonPseudoElement` is a `PostLayoutSnapshotClient` (`L179`). On every post-layout snapshot, `CalculateEnabledState()` (`L238-274`) computes `CalculateSnappedScrollPosition(scrollable_area, *direction)` (`L147-171`) and compares rounded `target_position` against `current_position`. At the start/end scroll boundary, `enabled_` flips to `false`, triggering `:disabled` styling (`scroll_button.css:25-29`) and causing `SupportsFocus()` (`L230-236`) to return `FocusableState::kNotFocusable` — zero JS scroll listeners required!
   - **Accessible naming:** Always provide alt text inside CSS `content` using slash syntax (`content: "›" / "Next slide";`) so screen readers announce a clear button label instead of the raw glyph.

2. **`::scroll-marker`, `::scroll-marker-group`, `links` vs. `tabs` Modes & `ScrollMarkerChooser`**:
   - Setting `scroll-marker-group: after` (or `before`) on a scroll container generates a sibling `::scroll-marker-group` box (`contain: size !important`, [`css-overflow-5/Overview.bs:353-363`](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/css-overflow-5/Overview.bs#L353-L363)) that collects every descendant's `::scroll-marker` (with non-`none` `content`) into an ordered pagination bar.
   - **Two semantic & focus modes ([`css-overflow-5/Overview.bs:382-399`](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/css-overflow-5/Overview.bs#L382-L399)):**
     - **`links` mode** (e.g., `scroll-marker-group: after links`): Roles are `navigation` + `link`; every marker is a tab stop in sequence.
     - **`tabs` mode** (e.g., `scroll-marker-group: after tabs`): Roles become **`tablist`**, **`tab`**, and **`tabpanel`** (on each slide). The browser automatically establishes a **roving-`tabindex` focusgroup** (only the active marker is in the Tab order; arrow keys move logically per `WritingDirectionMode` in Blink [`scroll_marker_pseudo_element.cc:78-112`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/third_party/blink/renderer/core/dom/scroll_marker_pseudo_element.cc#L78-L112)), AND **automatically hides inactive `tabpanel` contents from the accessibility tree** (`scroll_marker_pseudo_element.cc:135-146`)!
   - **Active marker calculation (`:target-current`):** Blink's `ScrollMarkerChooser::ChooseInternal()` ([`scroll_marker_group_data.cc:205-297`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/third_party/blink/renderer/core/dom/scroll_marker_group_data.cc#L205-L297)) sorts markers by normalized scroll offset and compares the largest `before_candidate` (`<= intended_position`) against the closest `after_candidate` within `scrollport_length / 2` (`L248, 275-294`), picking whichever is nearer to the current/intended scroll position.
   - **Real-DOM scrollspy (`scroll-target-group: auto`, Chrome 140+):** Applying `scroll-target-group: auto` to an `<ol>` or `<nav>` containing ordinary `<a href="#section-id">` links enrolls those anchors into Blink's same `ScrollMarkerGroupData` (`scroll_marker_group_data.cc:299-309`), making `a:target-current` highlight the currently scrolled section with **zero `IntersectionObserver` or `scroll` JS**!

3. **CSS `interactivity: inert` & `@container scroll-state(...)`:**
   - In non-`tabs` carousels where off-screen slides remain in the scrollport, combining `container-type: scroll-state` on each slide with `@container not scroll-state(snapped: inline) { .slide-inner { interactivity: inert; } }` prevents keyboard `Tab` focus and assistive technology from jumping into off-screen slides (note: `interactivity: inert` makes an element inert to hit-testing, focus, and a11y, [`css-ui-4/Overview.bs:2576-2607`](https://github.com/w3c/csswg-drafts/blob/11f4e10fa4ef5de6b627a24d29a1571425b64f7e/css-ui-4/Overview.bs#L2576-L2607), and in Blink [`scroll_state_query_snapshot.cc:24-113`](https://github.com/chromium/chromium/blob/6e89e496bcd657a43dbb6b333e52a600e8e613d9/third_party/blink/renderer/core/css/scroll_state_query_snapshot.cc#L24-L113), `ScrollStateQuerySnapshot` also tracks `stuck` sticky headers, `scrollable` scroll-shadow indicators, and `scrolled` last-scroll-direction reveal headers on every post-layout snapshot!).

#### Progressive-Enhancement Carousel Blueprint (Zero JS on Chromium 135+, Clean Fallback Elsewhere)

```css
.carousel {
  display: flex;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scroll-behavior: smooth;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  /* Declarative SSR-identical touch-action: horizontal swipe scrolls natively,
     vertical page scroll remains unblocked. */
  touch-action: pan-x pan-y;

  /* CSS Overflow Level 5 (Chromium 135+); safely ignored by Firefox/Safari */
  scroll-marker-group: after tabs;
}

.carousel::scroll-button(inline-start) {
  content: "‹" / "Previous slide";
}
.carousel::scroll-button(inline-end) {
  content: "›" / "Next slide";
}
.carousel::scroll-button(*):disabled {
  opacity: 0.35;
}

.carousel > .slide {
  flex: 0 0 100%;
  scroll-snap-align: center;
  scroll-snap-stop: always;
  container-type: scroll-state;
}
.carousel > .slide::scroll-marker {
  content: "";
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.carousel > .slide::scroll-marker:target-current {
  background: AccentColor;
}

/* Prevent off-screen slides from stealing focus or clicks in links-mode carousels */
@supports (container-type: scroll-state) and (interactivity: inert) {
  @container not scroll-state(snapped: inline) {
    .carousel > .slide > .slide-content {
      interactivity: inert;
    }
  }
}
```

Feature-detect in JS before mounting any legacy carousel polyfill:
```ts
const hasNativeCarousel =
  typeof win.CSS?.supports === 'function' &&
  win.CSS.supports('selector(::scroll-button(inline-end))') &&
  win.CSS.supports('scroll-marker-group', 'after');
```
Only hydrate fallback prev/next button and pagination-dot JS when `!hasNativeCarousel` (currently Firefox and Safari in Dec 2026!).

### 39.4.3 Decision Matrix: Native CSS Scroll-Snap + Overflow 5 vs. Custom JS Gesture Library

| Interaction Pattern / Requirement | Recommended Engine | Why (Dec 2026 Engineering Rationale) |
| --- | --- | --- |
| **Standard horizontal / vertical carousel** (touch swipe + trackpad scroll + buttons + dots) | **Native CSS Scroll-Snap + Overflow 5** (+ thin JS button/dot fallback for Firefox/Safari) | Zero main-thread jank, native OS momentum/rubber-band physics, pre-hydration responsiveness, built-in `tablist`/`tab` roving focus and `:disabled` boundaries on Chromium 135+. |
| **Sticky header shadow / scroll-direction hide-show / scroll-edge fade** | **Native `@container scroll-state(stuck \| scrollable \| scrolled)`** (+ `IntersectionObserver` fallback for Firefox/Safari) | Eliminates `scroll` event listeners and layout thrashing; WebKit (`CSSScrollStateContainerQueriesEnabled`) and Gecko (`layout.css.scroll-state.enabled`) both have active engine work underway. |
| **Table-of-contents scrollspy (`<nav>` active section highlight)** | **Native `scroll-target-group: auto` + `a:target-current`** (+ `IntersectionObserver` fallback) | Replaces fragile scroll-offset math with browser-native `ScrollMarkerChooser`. |
| **Desktop mouse click-and-drag scrolling on a carousel** | **Hybrid: Native CSS Scroll-Snap + tiny mouse-only JS drag adapter** (`ev.pointerType === 'mouse'`) | Browsers intentionally do **not** pan `overflow: auto` containers on left-mouse-button drag (left-drag selects text). Attach a mouse-only drag-to-`scrollLeft` adapter while leaving `touch` and `wheel`/trackpad 100% native! |
| **Infinite / seamless circular looping or virtualized 10,000-item carousel** | **Custom JS Gesture Engine** (or virtualized transform track) | Native scrollbars have finite `0..maxScrollLeft` bounds; seamless wrap-around teleportation (`scrollLeft` reset) interrupts compositor fling momentum across engines. |
| **Multi-touch 2D/3D canvas pan, pinch-zoom & two-finger rotate** (maps, CAD, image editors, whiteboards) | **Custom JS Gesture Engine** (`touch-action: none` + Pointer Events + `wheel+ctrlKey`) | CSS Overflow cannot handle 2D affine transforms, simultaneous scale+rotate+translate around an arbitrary focal centroid, or custom `minScale`/`maxScale` clamping. |
| **Custom spring physics, interruptible velocity-matched bottom sheets & pull-to-refresh** | **Custom JS Gesture Engine + Web Animations / WAAPI** (or hybrid scroll-driven sheet where feasible) | Requires exact release-velocity transfer (`LSQ2`, see [Ch. 02 (§8)](../part_1_foundations/02_math_algorithms_signal_processing.md)) into underdamped spring ODEs and custom detents with gesture-vs-inner-scroll handoff. |
| **Tinder-style 2D free-throw card stacks & directional swipe-to-dismiss with threshold springs** | **Custom JS Gesture Engine** | Requires free 2D translation coupled with drag-proportional Z-rotation, velocity throw-out thresholds, and non-linear rubber-band resistance. |
| **Drag-and-drop list / Kanban reordering across containers** | **Custom JS Pointer Engine + `parent.moveBefore()`** (with `insertBefore` fallback for Safari) | Native scroll cannot lift, ghost, collision-detect, auto-scroll edges, and atomically reorder DOM siblings while preserving pointer capture and focus. |

---

## 39.5 Standalone TypeScript Reference: `RealmSafeGestureHost`

The zero-dependency strict TypeScript module below implements every invariant established in `§39.1`–`§39.3`:
- **Zero top-level browser global reads** (safe to import in Node 22+, Cloudflare Workers, Next.js/Nuxt/SvelteKit/Astro SSR).
- **Cross-realm & post-adoption-safe predicates** (`isCrossRealmElement`, `isCrossRealmHTMLElement`, `isCrossRealmShadowRoot`, `isCrossRealmPointerEvent`, `getOwnerDocument`, `getOwnerWindow`) immune to *both* standard cross-realm `instanceof` failure and Blink's post-`adoptNode()` wrapper-prototype trap.
- **Two-tier `AbortController` + `AbortSignal.any()`** teardown (`lifecycleController` + per-realm `bindingController` + optional caller `signal`) preventing `AbortSignal.any()` retention leaks.
- **Post-hydration inline style snapshot & exact restore** (`touch-action`, active `user-select`, and `ownerDocument.documentElement` cursor lock).
- **Live cross-document `adopt()`** (plus automatic silent-adoption recovery on `pointerdown`), `pagehide` fail-safe cancellation, and self-rearming `ownerWindow.matchMedia('(resolution: Xdppx)')` DPR tracking.
- **Dev-only `FinalizationRegistry`** leak warning (strictly diagnostic, never used for DOM cleanup).

Verified cleanly under Node.js `v22.23.5` with `node --experimental-strip-types` across genuinely separate V8 realms (`node:vm`).

```ts
export interface GestureSample {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly clientX: number;
  readonly clientY: number;
  readonly dpr: number;
  readonly timeStamp: number;
  readonly isPrimary: boolean;
  readonly buttons: number;
  readonly ownerWindow: Window;
}

export interface GestureHostCallbacks {
  onStart?: (sample: GestureSample, ev: PointerEvent) => void;
  onMove?: (sample: GestureSample, ev: PointerEvent) => void;
  onEnd?: (sample: GestureSample, ev: PointerEvent) => void;
  onCancel?: (
    reason: 'pointercancel' | 'blur' | 'visibilitychange' | 'pagehide' | 'adopt' | 'destroy',
    pointerId: number | null,
  ) => void;
  onRealmChange?: (
    oldWindow: Window | null,
    newWindow: Window | null,
    newDocument: Document | null,
  ) => void;
  onDprChange?: (newDpr: number, oldDpr: number, ownerWindow: Window) => void;
}

export interface RealmSafeGestureHostOptions {
  /** Optional external lifecycle signal (e.g., component unmount or route abort). */
  signal?: AbortSignal;
  /** Optional inline touch-action applied post-hydration and restored on destroy(). */
  touchAction?: string;
  /** Optional inline user-select applied during an active pointer sequence. */
  activeUserSelect?: string;
  /** Optional root documentElement cursor while pointer is active. */
  activeCursor?: string;
  /** Enable setPointerCapture on pointerdown (default: true). */
  capturePointer?: boolean;
  /** Enable dev-only FinalizationRegistry warning if collected without destroy(). */
  devLeakWarning?: boolean;
  callbacks?: GestureHostCallbacks;
}

// ---------------------------------------------------------------------------
// 1. SSR-Safe Environment & Cross-Realm Type Predicates
//    (Zero top-level references to `window`, `document`, `Element`, etc.)
// ---------------------------------------------------------------------------

/** Returns true only in a genuine DOM environment (safe in Node 22+ where `navigator` exists). */
export function isBrowserDom(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    typeof (globalThis as { window?: unknown }).window !== 'undefined' &&
    typeof (globalThis as { document?: unknown }).document !== 'undefined'
  );
}

/** Resolves the owning Document of any Node, Document, or Window across realms. */
export function getOwnerDocument(target: unknown): Document | null {
  if (!target || typeof target !== 'object') return null;
  const obj = target as Record<string, unknown>;
  if (obj.nodeType === 9) return target as Document;
  if (obj.ownerDocument && typeof obj.ownerDocument === 'object') {
    return obj.ownerDocument as Document;
  }
  if (obj.document && typeof obj.document === 'object' && obj.window === target) {
    return obj.document as Document;
  }
  return null;
}

/** Resolves the owning Window (Realm) of any Node, Event, Document, or Window. */
export function getOwnerWindow(target: unknown): Window | null {
  if (!target || typeof target !== 'object') return null;
  const obj = target as Record<string, unknown>;
  if (obj.window === target && typeof obj.addEventListener === 'function') {
    return target as Window;
  }
  if (obj.view && typeof obj.view === 'object') {
    const view = obj.view as Record<string, unknown>;
    if (view.window === view) return view as unknown as Window;
  }
  if (obj.target && typeof obj.target === 'object') {
    const doc = getOwnerDocument(obj.target);
    if (doc?.defaultView) return doc.defaultView;
  }
  const doc = getOwnerDocument(target);
  return doc?.defaultView ?? null;
}

/** Cross-realm-safe Element check (never uses `node instanceof Element`). */
export function isCrossRealmElement(node: unknown): node is Element {
  return (
    typeof node === 'object' &&
    node !== null &&
    (node as { nodeType?: unknown }).nodeType === 1 &&
    typeof (node as { tagName?: unknown }).tagName === 'string'
  );
}

/**
 * Cross-realm AND post-adoption-safe HTMLElement check.
 * Never relies on `node instanceof HTMLElement` OR `node instanceof ownerWindow.HTMLElement`:
 * in Blink, `pipDoc.adoptNode(el)` updates `el.ownerDocument.defaultView` to `pipWindow`
 * without changing `el`'s V8 prototype from `openerWindow.HTMLElement.prototype`, while
 * Gecko reparents the wrapper into `pipWindow`. Structural namespace checking works in both.
 */
export function isCrossRealmHTMLElement(node: unknown): node is HTMLElement {
  if (!isCrossRealmElement(node)) return false;
  const el = node as { namespaceURI?: unknown; style?: unknown };
  return (
    el.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
    typeof el.style === 'object' &&
    el.style !== null
  );
}

/** Cross-realm-safe ShadowRoot check (Node.DOCUMENT_FRAGMENT_NODE === 11 + Element host). */
export function isCrossRealmShadowRoot(node: unknown): node is ShadowRoot {
  return (
    typeof node === 'object' &&
    node !== null &&
    (node as { nodeType?: unknown }).nodeType === 11 &&
    'host' in node &&
    isCrossRealmElement((node as { host?: unknown }).host)
  );
}

/** Cross-realm-safe PointerEvent check (never uses global `ev instanceof PointerEvent`). */
export function isCrossRealmPointerEvent(ev: unknown): ev is PointerEvent {
  if (typeof ev !== 'object' || ev === null) return false;
  const e = ev as Record<string, unknown>;
  return (
    typeof e.type === 'string' &&
    typeof e.pointerId === 'number' &&
    typeof e.pointerType === 'string' &&
    typeof e.clientX === 'number' &&
    typeof e.clientY === 'number'
  );
}

function composeSignals(signals: readonly AbortSignal[]): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const active = signals.filter(Boolean);
  if (active.length === 1) {
    return { signal: active[0], cleanup: () => {} };
  }
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.any === 'function') {
    return { signal: AbortSignal.any(active), cleanup: () => {} };
  }
  const relay = new AbortController();
  const cleanups: Array<() => void> = [];
  for (const s of active) {
    if (s.aborted) {
      relay.abort(s.reason);
      return { signal: relay.signal, cleanup: () => {} };
    }
    const onAbort = () => relay.abort(s.reason);
    s.addEventListener('abort', onAbort, { once: true });
    cleanups.push(() => s.removeEventListener('abort', onAbort));
  }
  return {
    signal: relay.signal,
    cleanup: () => {
      for (const fn of cleanups) fn();
    },
  };
}

// ---------------------------------------------------------------------------
// 2. WeakMap Instance Registry & Dev-Only FinalizationRegistry
// ---------------------------------------------------------------------------

const hostRegistry = new WeakMap<Element, RealmSafeGestureHost>();

const devLeakRegistry: FinalizationRegistry<string> | null =
  typeof FinalizationRegistry === 'function'
    ? new FinalizationRegistry<string>((label) => {
        // Diagnostic ONLY — never performs DOM cleanup (window listeners retain closures).
        if (typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn(
            `[RealmSafeGestureHost] Instance (${label}) was garbage-collected without destroy().`,
          );
        }
      })
    : null;

interface SavedStyleProp {
  value: string;
  priority: string;
}

function saveStyleProp(el: HTMLElement, prop: string): SavedStyleProp {
  return {
    value: el.style.getPropertyValue(prop),
    priority: el.style.getPropertyPriority(prop),
  };
}

function restoreStyleProp(el: HTMLElement, prop: string, saved: SavedStyleProp | null): void {
  if (!saved) return;
  if (saved.value) {
    el.style.setProperty(prop, saved.value, saved.priority);
  } else {
    el.style.removeProperty(prop);
  }
}

// ---------------------------------------------------------------------------
// 3. RealmSafeGestureHost Implementation
// ---------------------------------------------------------------------------

export class RealmSafeGestureHost {
  private el: Element;
  private doc: Document | null = null;
  private win: Window | null = null;

  private readonly externalSignal: AbortSignal | undefined;
  private readonly capturePointer: boolean;
  private readonly touchActionOpt: string | undefined;
  private readonly activeUserSelectOpt: string | undefined;
  private readonly activeCursorOpt: string | undefined;
  private readonly callbacks: GestureHostCallbacks;
  private readonly devLeakToken: object | null;

  private readonly lifecycleController: AbortController;
  private bindingController: AbortController | null = null;
  private bindingRelayCleanup: () => void = () => {};
  private dprMediaCleanup: () => void = () => {};

  private destroyed = false;
  private activePointerId: number | null = null;
  private currentDpr = 1;

  private savedTouchAction: SavedStyleProp | null = null;
  private savedUserSelect: SavedStyleProp | null = null;
  private savedRootCursor: SavedStyleProp | null = null;
  private cursorLockedRoot: HTMLElement | null = null;

  constructor(el: Element, options: RealmSafeGestureHostOptions = {}) {
    if (!isCrossRealmElement(el)) {
      throw new TypeError('RealmSafeGestureHost requires a valid Element (cross-realm safe).');
    }
    this.el = el;
    this.externalSignal = options.signal;
    this.capturePointer = options.capturePointer ?? true;
    this.touchActionOpt = options.touchAction;
    this.activeUserSelectOpt = options.activeUserSelect;
    this.activeCursorOpt = options.activeCursor;
    this.callbacks = options.callbacks ?? {};
    this.lifecycleController = new AbortController();

    this.devLeakToken = options.devLeakWarning && devLeakRegistry ? {} : null;
    if (this.devLeakToken && devLeakRegistry) {
      devLeakRegistry.register(this, el.tagName.toLowerCase(), this.devLeakToken);
    }

    const existing = hostRegistry.get(el);
    if (existing && !existing.isDestroyed) {
      existing.destroy();
    }
    hostRegistry.set(el, this);

    if (this.externalSignal?.aborted) {
      this.destroy();
      return;
    }

    if (this.externalSignal) {
      this.externalSignal.addEventListener(
        'abort',
        () => this.destroy(),
        { once: true, signal: this.lifecycleController.signal },
      );
    }

    if (this.touchActionOpt && isCrossRealmHTMLElement(this.el)) {
      this.savedTouchAction = saveStyleProp(this.el, 'touch-action');
      this.el.style.setProperty('touch-action', this.touchActionOpt);
    }

    this.bindToCurrentRealm();
  }

  static forElement(el: Element): RealmSafeGestureHost | undefined {
    return hostRegistry.get(el);
  }

  get isDestroyed(): boolean {
    return this.destroyed;
  }

  get ownerWindow(): Window | null {
    return this.win;
  }

  get ownerDocument(): Document | null {
    return this.doc;
  }

  get devicePixelRatio(): number {
    return this.currentDpr;
  }

  /**
   * Rebinds realm-scoped listeners after adoption into a new Document/Window
   * (e.g., Document PiP, window.open() popout, or same-origin <iframe>).
   */
  adopt(nextElement?: Element): void {
    if (this.destroyed) return;

    const prevWin = this.win;
    const prevDoc = this.doc;

    if (nextElement && nextElement !== this.el) {
      if (!isCrossRealmElement(nextElement)) {
        throw new TypeError('adopt() target must be a valid Element.');
      }
      if (hostRegistry.get(this.el) === this) {
        hostRegistry.delete(this.el);
      }
      if (isCrossRealmHTMLElement(this.el)) {
        restoreStyleProp(this.el, 'touch-action', this.savedTouchAction);
      }
      this.el = nextElement;
      hostRegistry.set(this.el, this);
      if (this.touchActionOpt && isCrossRealmHTMLElement(this.el)) {
        this.savedTouchAction = saveStyleProp(this.el, 'touch-action');
        this.el.style.setProperty('touch-action', this.touchActionOpt);
      }
    }

    this.cancelActiveGesture('adopt');
    this.unbindCurrentRealm();
    this.bindToCurrentRealm();

    if (prevWin !== this.win || prevDoc !== this.doc) {
      this.callbacks.onRealmChange?.(prevWin, this.win, this.doc);
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.cancelActiveGesture('destroy');
    this.unbindCurrentRealm();
    this.lifecycleController.abort();

    if (isCrossRealmHTMLElement(this.el)) {
      restoreStyleProp(this.el, 'touch-action', this.savedTouchAction);
      this.savedTouchAction = null;
    }

    if (hostRegistry.get(this.el) === this) {
      hostRegistry.delete(this.el);
    }

    if (this.devLeakToken && devLeakRegistry) {
      devLeakRegistry.unregister(this.devLeakToken);
    }
  }

  private bindToCurrentRealm(): void {
    this.doc = getOwnerDocument(this.el);
    this.win = this.doc?.defaultView ?? null;
    if (!this.doc || !this.win) return;

    this.currentDpr =
      typeof this.win.devicePixelRatio === 'number' && this.win.devicePixelRatio > 0
        ? this.win.devicePixelRatio
        : 1;

    this.bindingController = new AbortController();
    const sources: AbortSignal[] = [
      this.lifecycleController.signal,
      this.bindingController.signal,
    ];
    if (this.externalSignal) sources.push(this.externalSignal);

    const { signal, cleanup } = composeSignals(sources);
    this.bindingRelayCleanup = cleanup;

    this.el.addEventListener('pointerdown', this.onPointerDown, { signal });
    this.el.addEventListener('pointermove', this.onPointerMove, { signal });
    this.el.addEventListener('pointerup', this.onPointerUp, { signal });
    this.el.addEventListener('pointercancel', this.onPointerCancel, { signal });
    this.el.addEventListener('lostpointercapture', this.onLostPointerCapture, { signal });

    // Realm-scoped fail-safes MUST bind to `this.win` / `this.doc`, NEVER global `window`.
    this.win.addEventListener('blur', this.onWindowBlur, { signal });
    this.win.addEventListener('pagehide', this.onPageHide, { signal });
    this.doc.addEventListener('visibilitychange', this.onVisibilityChange, { signal });

    this.watchDevicePixelRatio(this.win, signal);
  }

  private unbindCurrentRealm(): void {
    this.dprMediaCleanup();
    this.dprMediaCleanup = () => {};

    if (this.bindingController) {
      this.bindingController.abort();
      this.bindingController = null;
    }
    this.bindingRelayCleanup();
    this.bindingRelayCleanup = () => {};
  }

  private watchDevicePixelRatio(win: Window, signal: AbortSignal): void {
    if (typeof win.matchMedia !== 'function' || signal.aborted) return;

    const bindOnce = (): void => {
      if (signal.aborted || this.win !== win) return;
      const dpr =
        typeof win.devicePixelRatio === 'number' && win.devicePixelRatio > 0
          ? win.devicePixelRatio
          : 1;
      const mql = win.matchMedia(`(resolution: ${dpr}dppx)`);
      const onChange = (): void => {
        if (signal.aborted || this.win !== win) return;
        const prev = this.currentDpr;
        const next =
          typeof win.devicePixelRatio === 'number' && win.devicePixelRatio > 0
            ? win.devicePixelRatio
            : 1;
        this.currentDpr = next;
        if (next !== prev) {
          this.callbacks.onDprChange?.(next, prev, win);
        }
        bindOnce();
      };
      mql.addEventListener('change', onChange, { once: true, signal });
      this.dprMediaCleanup = () => mql.removeEventListener('change', onChange);
    };

    bindOnce();
  }

  private makeSample(ev: PointerEvent, win: Window): GestureSample {
    const dpr =
      typeof win.devicePixelRatio === 'number' && win.devicePixelRatio > 0
        ? win.devicePixelRatio
        : this.currentDpr;
    this.currentDpr = dpr;
    return {
      pointerId: ev.pointerId,
      pointerType: ev.pointerType,
      clientX: ev.clientX,
      clientY: ev.clientY,
      dpr,
      timeStamp: ev.timeStamp,
      isPrimary: Boolean(ev.isPrimary),
      buttons: typeof ev.buttons === 'number' ? ev.buttons : 0,
      ownerWindow: win,
    };
  }

  private readonly onPointerDown = (rawEv: Event): void => {
    if (this.destroyed || !isCrossRealmPointerEvent(rawEv)) return;
    const currentDoc = getOwnerDocument(this.el);
    if (currentDoc && currentDoc !== this.doc) {
      this.adopt();
    }
    const win = this.win ?? getOwnerWindow(rawEv);
    if (!win || !this.el.isConnected) return;
    if (this.activePointerId !== null) return;

    this.activePointerId = rawEv.pointerId;

    if (this.capturePointer && typeof this.el.setPointerCapture === 'function') {
      try {
        this.el.setPointerCapture(rawEv.pointerId);
      } catch {
        // Ignore InvalidPointerId / InvalidStateError on synthetic or detached nodes.
      }
    }

    this.engageActiveStyles();
    this.callbacks.onStart?.(this.makeSample(rawEv, win), rawEv);
  };

  private readonly onPointerMove = (rawEv: Event): void => {
    if (this.destroyed || !isCrossRealmPointerEvent(rawEv)) return;
    if (rawEv.pointerId !== this.activePointerId) return;
    const win = this.win ?? getOwnerWindow(rawEv);
    if (!win) return;
    this.callbacks.onMove?.(this.makeSample(rawEv, win), rawEv);
  };

  private readonly onPointerUp = (rawEv: Event): void => {
    if (this.destroyed || !isCrossRealmPointerEvent(rawEv)) return;
    if (rawEv.pointerId !== this.activePointerId) return;
    const win = this.win ?? getOwnerWindow(rawEv);
    const sample = win ? this.makeSample(rawEv, win) : null;
    this.releaseActivePointer();
    if (sample) {
      this.callbacks.onEnd?.(sample, rawEv);
    }
  };

  private readonly onPointerCancel = (rawEv: Event): void => {
    if (this.destroyed || !isCrossRealmPointerEvent(rawEv)) return;
    if (rawEv.pointerId !== this.activePointerId) return;
    this.cancelActiveGesture('pointercancel');
  };

  private readonly onLostPointerCapture = (rawEv: Event): void => {
    if (this.destroyed || !isCrossRealmPointerEvent(rawEv)) return;
    if (rawEv.pointerId !== this.activePointerId) return;
    if (!this.el.isConnected) {
      this.cancelActiveGesture('pointercancel');
    }
  };

  private readonly onWindowBlur = (): void => {
    if (this.activePointerId !== null) {
      this.cancelActiveGesture('blur');
    }
  };

  private readonly onVisibilityChange = (): void => {
    if (this.doc && this.doc.visibilityState === 'hidden' && this.activePointerId !== null) {
      this.cancelActiveGesture('visibilitychange');
    }
  };

  private readonly onPageHide = (): void => {
    this.cancelActiveGesture('pagehide');
  };

  private engageActiveStyles(): void {
    if (this.activeUserSelectOpt && isCrossRealmHTMLElement(this.el)) {
      this.savedUserSelect = saveStyleProp(this.el, 'user-select');
      this.el.style.setProperty('user-select', this.activeUserSelectOpt);
    }
    if (
      this.activeCursorOpt &&
      this.doc?.documentElement &&
      isCrossRealmHTMLElement(this.doc.documentElement)
    ) {
      this.cursorLockedRoot = this.doc.documentElement;
      this.savedRootCursor = saveStyleProp(this.cursorLockedRoot, 'cursor');
      this.cursorLockedRoot.style.setProperty('cursor', this.activeCursorOpt);
    }
  }

  private disengageActiveStyles(): void {
    if (this.savedUserSelect && isCrossRealmHTMLElement(this.el)) {
      restoreStyleProp(this.el, 'user-select', this.savedUserSelect);
      this.savedUserSelect = null;
    }
    if (this.cursorLockedRoot && this.savedRootCursor) {
      restoreStyleProp(this.cursorLockedRoot, 'cursor', this.savedRootCursor);
      this.cursorLockedRoot = null;
      this.savedRootCursor = null;
    }
  }

  private releaseActivePointer(): void {
    const pid = this.activePointerId;
    this.activePointerId = null;
    if (pid !== null && typeof this.el.hasPointerCapture === 'function') {
      try {
        if (this.el.hasPointerCapture(pid)) {
          this.el.releasePointerCapture(pid);
        }
      } catch {
        // Ignore if element was detached or adopted.
      }
    }
    this.disengageActiveStyles();
  }

  private cancelActiveGesture(
    reason: 'pointercancel' | 'blur' | 'visibilitychange' | 'pagehide' | 'adopt' | 'destroy',
  ): void {
    const pid = this.activePointerId;
    if (pid === null) {
      this.disengageActiveStyles();
      return;
    }
    this.releaseActivePointer();
    this.callbacks.onCancel?.(reason, pid);
  }
}
```

---

## 39.6 Workaround Triage Matrix (`WCR01`–`WCR10`) & Verification Test Matrix (`TCR01`–`TCR10`)

### 39.6.1 Workaround Triage Matrix (`WCR01`–`WCR10`)

| ID | Architectural / Cross-Realm Hazard | Affected Engines & Runtimes | Status | Minimal Verified Fix | Test Tier |
| --- | --- | --- | --- | --- | --- |
| **`WCR01`** | Cross-realm `instanceof` trap (`ev instanceof PointerEvent`, `el instanceof HTMLElement`, `root instanceof ShadowRoot` return `false`) + **Blink/Gecko post-`adoptNode()` divergence** (`el instanceof ownerWindow.HTMLElement` is `false` in Blink `tree_scope_adopter.cc:307-365`, whereas `el instanceof openerWindow.HTMLElement` is `false` in Gecko `nsINode.cpp:4855-4886`) | **All** browsers (`Document PiP`, `window.open()`, same-origin `<iframe>`) | **`MUST WORKAROUND`** | Replace every `instanceof` check with pure structural predicates (`nodeType === 1`, `namespaceURI === XHTML_NS`, `'pointerId' in ev`, `nodeType === 11 && isElement(host)`). | **Tier 1 (Multi-Realm `node:vm` Unit)** + **Tier 2 (Playwright Iframe / Popout)** |
| **`WCR02`** | Bare `window` / `document` listener, `getComputedStyle`, `rAF`, `matchMedia`, and root `cursor` bindings break inside `Document PiP` (Chrome 116+, Firefox 151+), popouts, and iframes | **All** browsers | **`MUST WORKAROUND`** | Resolve `doc = getOwnerDocument(el)` and `win = doc.defaultView` dynamically; attach all window/document listeners, `rAF`, `getComputedStyle`, and `documentElement.style.cursor` to `win`/`doc`, and rebind via `adopt()` on `adoptedCallback` or silent-adoption detection. | **Tier 2 (Playwright / CDP)** + **Tier 3 (Real Document PiP)** |
| **`WCR03`** | Closing a `Document PiP` window (`X` / Return-to-Opener / opener navigate) does not deliver final `pointerup`/`pointercancel` before unload, wedging active drag state | Chrome/Edge **116+**, Firefox **151+** (desktop) | **`MUST WORKAROUND`** | Bind `pagehide` on `ownerWindow` (never `unload`) to immediately cancel in-flight gestures, release pointer capture, and restore locked styles before re-adopting nodes back to the opener. | **Tier 2 (Playwright Popout)** + **Tier 3 (Document PiP)** |
| **`WCR04`** | Dragging a `Document PiP` or popout window across mixed-DPI monitors shifts `devicePixelRatio` silently (`getScreenDetails()` is Chromium-only & permission-gated) | **All** desktop browsers on multi-monitor setups | **`MUST WORKAROUND`** | Attach a self-rearming one-shot `ownerWindow.matchMedia('(resolution: ${dpr}dppx)')` listener (aborted via `{ signal }`) to re-calibrate physical slop and canvas backing stores without requiring Window Management permissions. | **Tier 1 (Unit)** + **Tier 4 (Dual-DPI Monitors)** |
| **`WCR05`** | `removeEventListener` capture-flag / bound-function mismatch & orphaned `window` listeners leak entire detached DOM subtrees; un-aborted `AbortSignal.any([internal, appSignal])` retains dependent signal (`dom.bs:2248-2250`) | **All** browsers | **`MUST WORKAROUND`** | Register every listener with `{ signal }` backed by a per-instance `AbortController` (`AbortSignal.any([lifecycle, binding, external])`); always call `lifecycleController.abort()` inside `destroy()` and store element mappings exclusively in `WeakMap`. | **Tier 1 (Unit)** + **Tier 2 (CDP Heap Snapshot)** |
| **`WCR06`** | Relying on `FinalizationRegistry` to remove `window`/`document` event listeners never triggers because active root listeners strongly retain the handler closure and host | **All** JS engines (V8, SpiderMonkey, JSC) | **`DROP (ANTI-PATTERN)`** | Require deterministic `destroy()` or external `AbortSignal`; restrict `FinalizationRegistry` strictly to dev-mode leak warnings unregistered on `destroy()`. | **Tier 1 (Unit)** |
| **`WCR07`** | `parent.moveBefore(el, ref)` throws `HierarchyRequestError` across documents (`dom.bs:3089-3091`, Gecko `nsINode.cpp:3025-3030`), is still behind `MoveBeforeEnabled: false` in Safari (`UnifiedWebPreferences.yaml:4772`), and still falls back to `disconnectedCallback()` + `connectedCallback()` if `connectedMoveCallback()` is omitted (`html/source:81005-81030`) | Chrome 133+, Firefox 144+, Safari (unsupported) | **`MUST WORKAROUND`** | Feature-detect `moveBefore` + check identical `getRootNode({ composed: true })` (falling back to `insertBefore`), define `connectedMoveCallback()` on gesture Custom Elements, and never assume `moveBefore()` preserves Pointer Lock (`element.cc:4675`) or crosses documents. | **Tier 1 (Unit)** + **Tier 3 (Cross-Browser WebDriver)** |
| **`WCR08`** | SSR import crashes (`window`, `document`, `CSS`, `HTMLElement`, `ResizeObserver`) AND false-positive `typeof navigator !== 'undefined'` browser guards in Node 22+ / Deno / Edge Workers | Node.js **21+/22+**, Deno, Cloudflare Workers, Next.js / Nuxt / SvelteKit / Astro | **`MUST WORKAROUND`** | Eliminate all top-level browser global reads; gate DOM initialization on `typeof window !== 'undefined' && typeof document !== 'undefined'`; instantiate observers lazily per-host. | **Tier 1 (Node 22 SSR Import Test)** |
| **`WCR09`** | Inline `style="touch-action: none"` or `'ontouchstart' in window` branching during initial client render causes React/Vue/Svelte hydration mismatches and destroys pre-hydration touches | All SSR frameworks (React 19, Vue 3.5, Svelte 5, Astro) | **`MUST WORKAROUND`** | Express baseline `touch-action` / `user-select` in SSR-identical static CSS classes; apply dynamic inline overrides strictly inside post-hydration effects with property/priority snapshot & restore on `destroy()`; branch input per event on `ev.pointerType`. | **Tier 2 (SSR + Hydration Playwright)** |
| **`WCR10`** | Shipping CSS Overflow Level 5 carousels (`::scroll-button()`, `::scroll-marker`, `interactivity: inert`, `@container scroll-state(...)`) without fallback leaves Firefox & Safari users with zero pagination/nav buttons as of Dec 2026 (`BCD@e80a913af8`) | Firefox (all), Safari / iOS (all) vs. Chrome/Edge **135+** | **`PROGRESSIVE ENHANCEMENT`** | Use native CSS Scroll-Snap + Overflow 5 as the primary zero-JS layer; gate thin JS button/dot/inert fallback behind `!CSS.supports('selector(::scroll-button(inline-end))')` and reserve full JS gesture engines only for mouse-drag scroll, infinite loops, 2D canvases, springs, or DnD. | **Tier 3 (Chrome + Firefox + WebKit Playwright)** |

### 39.6.2 Cross-Realm, Lifecycle, SSR & CSS Overflow 5 Verification Test Suite (`TCR01`–`TCR10`)

| Test ID | Scenario | Exact Assertions | Test Tier |
| --- | --- | --- | --- |
| **`TCR01`** | **Genuine multi-realm `instanceof` & post-adoption trap** | Execute inside two distinct V8 realms (`node:vm` or Playwright `<iframe>` + opener): construct `widget` in Realm A, adopt into Realm B (`docB.adoptNode(widget)`), dispatch Realm B `PointerEvent`. Assert `ev instanceof realmA.PointerEvent === false`, `widget instanceof docB.defaultView.HTMLElement === false` (Blink model), yet `isCrossRealmPointerEvent(ev) === true`, `isCrossRealmHTMLElement(widget) === true`, and `onStart`/`onMove`/`onEnd` all fire with `sample.ownerWindow === realmB.win`. | **Tier 1 (Node `vm` Unit)** & **Tier 2 (Playwright)** |
| **`TCR02`** | **Mid-gesture `Document PiP` adoption & silent-adoption recovery** | Start drag (`pointerdown` + `setPointerCapture`) in opener window → lock opener root cursor to `grabbing` → move `widget` into `pipWindow.document.body` and invoke `host.adopt()`. Assert active drag cancels with `reason === 'adopt'`, opener root cursor restores to `""`, `host.ownerWindow === pipWindow`, and subsequent drag inside `pipWindow` locks `pipWindow.document.documentElement.style.cursor`. Repeat without calling `adopt()` explicitly and assert first `pointerdown` in `pipWindow` auto-rebinds. | **Tier 1 (Unit)** & **Tier 3 (Real Chrome/Firefox 151+ PiP)** |
| **`TCR03`** | **`Document PiP` close (`pagehide`) fail-safe cleanup** | Start drag inside `pipWindow` (root cursor `grabbing`, active `pointerId`) → close `pipWindow` (dispatch `pagehide` on `pipWindow`) without firing `pointerup`. Assert `onCancel('pagehide', pointerId)` fires synchronously, `pipWindow` cursor restores cleanly, and re-adopting `widget` back into `openerDoc` resumes gestures cleanly. | **Tier 1 (Unit)** & **Tier 3 (Document PiP)** |
| **`TCR04`** | **Multi-monitor `devicePixelRatio` shift observation** | Attach `RealmSafeGestureHost` in `pipWindow` at `dpr = 2` → transition `devicePixelRatio` to `1.5` and trigger `matchMedia('(resolution: 2dppx)')` `change` → transition again to `1`. Assert `onDprChange(1.5, 2, pipWin)` and `onDprChange(1, 1.5, pipWin)` both fire (proving one-shot re-registration) and stop firing immediately after `host.destroy()` or `adopt()`. | **Tier 1 (Unit)** & **Tier 4 (Dual-DPI Displays)** |
| **`TCR05`** | **Unified `AbortController` + `AbortSignal.any()` & external abort teardown** | Construct `RealmSafeGestureHost` with external `ac.signal` and pre-existing inline `style="touch-action: pan-y"` (host overrides to `'none'`). Abort `ac`. Assert `host.isDestroyed === true`, `RealmSafeGestureHost.forElement(el) === undefined`, inline `touch-action` restores to `'pan-y'`, and subsequent `pointerdown`/`blur`/`pagehide` events invoke zero callbacks. | **Tier 1 (Unit)** |
| **`TCR06`** | **Detached DOM subtree heap leak check (SPA churn)** | Mount 500 gesture-hosted `<div>` containers, trigger gestures, remove from DOM, and call `host.destroy()` (or abort shared route `AbortController`), then force GC via CDP `HeapProfiler.collectGarbage`. Assert **0 retained `Detached HTMLDivElement`** nodes and **0 retained `RealmSafeGestureHost`** instances in heap snapshot. | **Tier 2 (Playwright + CDP HeapProfiler)** |
| **`TCR07`** | **Atomic `moveBefore()` vs. `insertBefore()` Custom Element & pointer-capture preservation** | Define a Custom Element `<drag-item>` implementing `connectedCallback`, `disconnectedCallback`, and `connectedMoveCallback`. Begin active drag with `setPointerCapture(id)` and reorder via `list.moveBefore(item, sibling)` in Chrome 133+ & Firefox 144+. Assert `connectedMoveCallback` fires once, `disconnectedCallback` and `connectedCallback` fire **0 times**, `hasPointerCapture(id)` stays `true`, and focused child `<input>` retains `document.activeElement` with zero `blur` events. Verify cross-document `pipDoc.body.moveBefore(item, null)` throws `HierarchyRequestError` and falls back to `adoptNode`/`append`. | **Tier 3 (Chrome + Firefox + Safari WebDriver)** |
| **`TCR08`** | **Zero-crash Node 22+ / Edge SSR import & `navigator` guard** | Import the gesture module in plain Node.js 22+ (`typeof navigator === 'object'`, `typeof window === 'undefined'`, `typeof document === 'undefined'`). Assert module import succeeds with zero `ReferenceError`, `isBrowserDom() === false`, and no global side effects or singleton leaks occur across repeated dynamic imports. | **Tier 1 (Node 22 Unit)** |
| **`TCR09`** | **SSR hydration zero-mismatch & pre-hydration touch safety** | Server-render a React 19 / Vue 3.5 / Svelte 5 gesture carousel component using static CSS `touch-action: pan-y` and post-hydration `RealmSafeGestureHost` attach with runtime `touchAction: 'none'`. Hydrate in Playwright with console error spy. Assert **0 hydration mismatch warnings**, original inline style preserved on unmount, and touch scroll works before JS bundle finishes loading. | **Tier 2 (Playwright SSR Harness)** |
| **`TCR10`** | **CSS Overflow Level 5 native carousel + cross-browser fallback parity** | Render the `§39.4.2` progressive carousel across Chrome 135+, Firefox, and Safari: **(a)** on Chrome 135+, assert `::scroll-button(inline-start)` matches `:disabled` at scroll `0`, clicking `::scroll-button(inline-end)` advances one snap page and updates `:target-current`, arrow keys traverse `::scroll-marker` in `tabs` mode, and fallback JS does not mount; **(b)** on Firefox and Safari, assert `!CSS.supports('selector(::scroll-button(inline-end))')` mounts the thin accessible fallback controls with identical keyboard + touch-swipe behavior. | **Tier 3 (Cross-Browser Playwright)** |

---

**Navigation:** [← Ch. 37: Runnable Cross-Browser Gesture Test Harnesses](../part_7_testing_security_and_cookbook/37_runnable_cross_browser_gesture_test_harnesses.md) | [Master Index](../README.md) | [Ch. 39: Remote Desktop, Cloud Gaming & Streaming Input Pipelines →](../part_6_toolkits_and_domains/39_remote_desktop_cloud_gaming_and_streaming_input_pipelines.md)
