<!-- Part 6 · UI Toolkits & Specialized Domains | Chapter 21 | Internal Section Prefix: §19 -->
> **Part 6 · UI Toolkits & Specialized Domains · Chapter 21** *(Internal section prefix: `§19`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 19: Domain-Specific Production Touch Architectures, WebXR Handoff & Historical Evolution (1965–2026)

Touch-gesture libraries expose generic primitives (`tap`, `pan`, `pinch`, `rotate`, `press`, `swipe`), yet production user interfaces rarely fail at single-gesture recognition. They fail at **domain-specific arbitration, platform lifecycle seams, latency budgets, and mid-gesture state handoffs**—where browser compositors, IMEs, virtual keyboards, stylus digitizers, and scroll containers collide.

This section synthesizes the production touch architectures behind five demanding application domains—**rich text & code editors**, **infinite canvases & vector drawing apps**, **interactive slippy maps**, **nested scrollable sheets, carousels, pull-to-refresh & reorder lists**, and **mobile web games / WebXR spatial handoff**—followed by an authoritative, primary-source **chronological history of touch interfaces, landmark patent litigation, and web standards from 1965 to October 2026**.

---

## Table of Contents

- [Cross-Domain Architectural Comparison Matrix](#cross-domain-architectural-comparison-matrix)
- [19.1 Rich Text & Code Editors on Touch Devices](#191-rich-text--code-editors-on-touch-devices)
- [19.2 Infinite Canvases & Vector Drawing Applications](#192-infinite-canvases--vector-drawing-applications)
- [19.3 Interactive Slippy Maps](#193-interactive-slippy-maps)
- [19.4 Bottom Sheets, Carousels, Drawers, Pull-to-Refresh & Reorderable Lists](#194-bottom-sheets-carousels-drawers-pull-to-refresh--reorderable-lists)
- [19.5 Mobile Web Games, Virtual Joysticks & WebXR Spatial Touch Handoff](#195-mobile-web-games-virtual-joysticks--webxr-spatial-touch-handoff)
- [19.6 Historical Evolution of Touch Interfaces, Key Patents & Web Standards (1965–2026)](#196-historical-evolution-of-touch-interfaces-key-patents--web-standards-19652026)
- [19.7 Authoritative References & Primary Sources](#197-authoritative-references--primary-sources)

---

## Cross-Domain Architectural Comparison Matrix

| Domain | Primary Event Layer | CSS `touch-action` Strategy | Typical Concurrency | Latency Budget | Primary Architectural Hazard |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Rich Text / Code Editors** (ProseMirror, CodeMirror 6) | Passive `touchstart`/`touchmove` + `selectionchange` + `beforeinput` + `CompositionEvent` + `MutationObserver` | `auto` / `manipulation` (delegate scroll & selection to UA) | 1-finger native scroll/caret, OS handles, keyboard trackpad | Standard frame (16.7 ms); zero scroll-blocking | IME composition corruption, non-cancelable `beforeinput`, async iOS `.focus()` failing to open OSK |
| **Infinite Canvases & Drawing** (Figma, tldraw, Excalidraw) | `PointerEvent` (`getCoalescedEvents`, `getPredictedEvents`) + non-passive `wheel` + Safari `GestureEvent` | `none` on canvas viewport | Simultaneous 2-finger pan + pinch; pen vs. touch arbitration | < 20–50 ms ink-to-photon (`desynchronized` / Ink API) | Accidental dot before 2nd finger lands; palm touches during stylus stroke; trackpad vs. wheel scale jump |
| **Interactive Slippy Maps** (MapLibre GL JS, Mapbox GL JS) | Non-passive `TouchEvent` / `PointerEvent` + non-passive `wheel` | `none` (or `pan-x pan-y` under `cooperativeGestures`) | Allow-listed `touchPan` + `touchZoom` + `touchRotate`; exclusive `touchPitch` | 16.7 ms GPU camera frame; sub-frame inertia recording | Accidental rotation during pinch; scroll trapping on embedded pages; inertia resetting remaining contact |
| **Nested Bottom Sheets** (Vaul, `UISheetPresentationController`, CSS Snap) | Non-passive `touchmove` + `PointerEvent` (JS) or native `scroll` (CSS scroll-snap) | `pan-y` or dynamic scroll chaining (cannot flip mid-gesture!) | Sequential: inner scroll (`scrollTop > 0`) ↔ outer sheet drag (`scrollTop === 0`) | Compositor-locked 60/120 Hz | W3C `touch-action` immutability at `pointerdown`; `cancelable === false` once compositor claims scroll |
| **Carousels & Swipe Rows** (Embla Carousel, Swiper.js) | Non-passive `touchmove` / `PointerEvent` + capture-phase `click` suppressor | `pan-y` (horizontal carousel) / `pan-x` (vertical) | Mutually exclusive axis lock (vertical page scroll vs. horizontal drag) | 16.7 ms spring/friction loop | Back-swipe conflict at OS screen edges; direction reversal right before lift causing unintended dismiss |
| **Mobile Games & Joysticks** | `PointerEvent` keyed strictly by `pointerId` (never `isPrimary`) | `none` + `user-select: none` | Independent N-finger zones (floating stick + chorded action buttons) | Single-frame response on `pointerdown` | `isPrimary` dropping to none when finger 1 lifts; radial dead-zone step jump; accidental text select |
| **WebXR Mobile AR** | `XRSession` `select*` (`screen` / `transient-pointer`) + DOM `beforexrselect` | `none` on AR overlay chrome | 3D raycast hits vs. 2D DOM overlay buttons | HMD/AR frame-locked (60–120 Hz) | Unfiltered DOM button taps leaking through as 3D world placement `select` events |

---

## 19.1 Rich Text & Code Editors on Touch Devices

Custom text editors on the mobile web—such as **ProseMirror** and **CodeMirror 6** (both architected by Marijn Haverbeke)—deliberately avoid reimplementing touch scrolling, caret hit-testing, or selection drag handles in JavaScript. Instead, they run on native `contentEditable` roots, register **passive** touch listeners so the browser compositor scrolls unblocked, and reconcile the authoritative document state asynchronously against browser-mutated DOM selections and input events.

### 19.1.1 Tap-to-Caret vs. Scroll Drag & Multi-Tap Selection Hierarchy

On touchscreens, a single `touchstart` over editable text is inherently ambiguous between placing the caret (tap), initiating vertical/horizontal scroll (drag), opening a context menu / word selection (long-press), or selecting structured units (multi-tap):

| Gesture | Standard Native Behavior | Editor Handling Notes |
| :--- | :--- | :--- |
| **Single tap** (`dx, dy` within touch slop, short dwell) | Places collapsed caret at nearest grapheme/word boundary; raises virtual keyboard if editor is editable. Note: iOS Safari historically snaps single taps inside existing words to the nearest word boundary unless dragged. | Do **not** call `preventDefault()` on `touchstart`/`touchmove`; let the UA resolve tap vs. scroll. |
| **Scroll drag** (exceeds touch slop ~8–10 CSS px) | Cancels pending tap, scrolls nearest ancestor scroll container on compositor thread without focusing/blurring or shifting caret. | Suppresses accidental keyboard summon during reading. |
| **Double-tap** (two taps within ~300–500 ms and proximity radius) | Selects the **word** under the tap (using platform ICU/locale word segmentation rules). | In `prosemirror-view/src/input.ts`, ProseMirror tracks `lastClick` with a `500 ms` window and spatial proximity (`isNear`), cycling `singleClick → doubleClick → tripleClick` for mouse input while deferring touch taps to native selection. |
| **Triple-tap** | Selects the **paragraph** (or visual line / sentence depending on platform; on iOS 13+, triple-tap selects a **sentence** in some contexts or a **paragraph** across UITextView/WebKit, while double-tap selects a word). | On `contentEditable` with virtualized or block-wrapped code lines (CodeMirror 6), triple-tap maps to the logical block (`div.cm-line`). |
| **Quadruple-tap** | Platform-dependent: on iOS 13+ UITextInteraction/WebKit, quadruple-tap expands from sentence/line to the **entire paragraph** (and in some desktop/editor engines such as Sublime/custom ProseMirror plugins, selects the entire document). | Never assume uniform cross-OS 3×/4× semantics; always read the resulting DOM `Selection` on `selectionchange`. |

#### Production Pattern: Suppressing Synthetic Mouse Events After Touch

In both ProseMirror (`prosemirror-view/src/input.ts`) and CodeMirror 6 (`codemirror/view/src/input.ts`), touch listeners are passive observers that timestamp the last touch and tag the selection origin, preventing legacy compatibility `mousedown` handlers from clobbering native mobile selection:

- **ProseMirror** ([`prosemirror-view/src/input.ts`](https://github.com/ProseMirror/prosemirror-view/blob/master/src/input.ts)):
  - Declares `const passiveHandlers: Record<string, boolean> = { touchstart: true, touchmove: true }`.
  - In `handlers.touchstart`, sets `view.input.lastTouch = Date.now()`, invokes `forceDOMFlush(view)` (ensuring any pending composition/DOM mutation is read before the browser moves the caret), and calls `setSelectionOrigin(view, "pointer")`.
  - In `handlers.touchmove`, updates `lastTouch` and `selectionOrigin`.
- **CodeMirror 6** ([`codemirror/view/src/input.ts`](https://github.com/codemirror/view/blob/master/src/input.ts)):
  - Records `lastTouchTime = Date.now()`, `lastTouchX`, and `lastTouchY` on `touchstart` (line 511).
  - At the top of `handlers.mousedown` (line 527), immediately aborts synthetic compatibility mouse events with a **2000 ms** guard window:
    ```ts
    if (view.inputState.lastTouchTime > Date.now() - 2000) return false // Ignore touch interaction
    ```
  - Why 2000 ms rather than 500 ms? Long-press word selection and slow iOS/Android tap disambiguation can emit compatibility `mousedown` well after `touchstart`.

### 19.1.2 Platform Selection Drag Handles & Loupes

Once a non-collapsed selection (or focused caret) exists on a touch device, the browser engine renders OS-level **overlay selection handles** outside the author's DOM tree:

- **Mozilla Gecko / Firefox for Android (`AccessibleCaret`)**: As documented in Mozilla's layout source documentation ([`AccessibleCaret`](https://firefox-source-docs.mozilla.org/layout/AccessibleCaret.html)), Gecko renders a pair of raindrop-shaped handles at both ends of a selection highlight (or a single handle beneath a blinking caret in an editable field), enabled on touch platforms since Firefox 51 (`layout.accessiblecaret.enabled_on_touch`). Its internal `AccessibleCaretEventHub` state machine consumes `eTouchStart`/`eTouchMove`/`eTouchEnd`/`eTouchCancel`, `eMouseLongTap`, `AsyncPanZoomStarted()`/`AsyncPanZoomStopped()` (hiding carets during APZ compositor scrolling!), and `NotifyBlur()`. Because the hub intercepts touch drags directly inside the browser layout engine, dragging a raindrop handle **does not dispatch normal `pointermove` events to author JS**—it mutates the DOM `Selection` and fires `selectionchange`.
- **Chromium / Android (`TouchSelectionController`)**: Renders native Material teardrop handles (plus an optional `android.widget.Magnifier` lens during drag on Android 9+). Handle drags consume the touch stream natively and trigger `selectionchange` as the range snaps by word (expanding forward) or character (shrinking back).
- **WebKit / iOS & iPadOS (`UITextSelectionView`)**: Renders vertical pin handles (lollipop stem with circular knob on top for start, bottom for end) and a floating **magnifying loupe** hovering above the fingertip when dragging the caret or handle.
  - **Critical iOS Safari Programmatic Selection Caveat**: Calling `window.getSelection().addRange(range)` programmatically in iOS Safari highlights the range in the DOM, but **does not summon the native iOS blue drag handles or edit callout bar** unless the user already triggered a manual native selection interaction (long-press / double-tap). Custom mobile editors that expose a "Select Word" button must therefore supply their own fallback floating action toolbar rather than relying on the OS callout menu.

### 19.1.3 Event Streams: `selectionchange` & `beforeinput` vs. `pointermove`

A classic anti-pattern is binding `pointermove` on an editor to update a custom floating formatting toolbar or track caret movement. On touch devices:

1. **During handle dragging**, the browser consumes `touchmove`/`pointermove` at the OS/chrome layer; only `document`'s **`selectionchange`** fires reliably (throttled per engine).
2. **During virtual keyboard typing, autocorrect, voice dictation, and swipe-typing**, zero pointer events occur; mutations arrive via **`beforeinput`** (W3C Input Events Level 2) and **`input`**, carrying `event.inputType` (e.g., `insertText`, `insertCompositionText`, `insertReplacementText`, `deleteContentBackward`, `deleteContentForward`, `insertParagraph`) and `event.getTargetRanges()`.
3. **Fallback DOM Observation**: Because Android IMEs frequently emit empty/late `beforeinput` events or batch multi-character mutations out of order, ProseMirror and CodeMirror 6 pair `beforeinput` with a **`MutationObserver`**. The editor lets the browser mutate the DOM text node natively during typing, diffs the mutated DOM range against its immutable document model, and applies a minimal transaction—avoiding recreating the active text node (which would abruptly abort IME composition).

### 19.1.4 iOS Safari Synchronous Virtual Keyboard Focus Rules

On iOS Safari and `WKWebView` (by default `keyboardDisplayRequiresUserAction = true` at the WebKit layer), **programmatic `element.focus()` only raises the software keyboard if executed synchronously inside the call stack of a trusted user gesture event**—specifically `click` or `touchend` (with `click` being the most reliable across iOS versions; `touchstart` is frequently ignored or dismissed if scrolling might follow).

Calling `.focus()` inside **any asynchronous continuation**—`setTimeout(...)`, `Promise.prototype.then(...)`, `await fetch(...)`, `requestAnimationFrame(...)`, or React deferred `useEffect` hooks running after a microtask/paint—may update `document.activeElement` (or silently fail), **without opening the virtual keyboard**.

#### Verified Workaround: Synchronous Hidden-Input Focus Transfer

When an editor lives inside a lazily loaded modal or opens after an async network/state operation, production apps exploit a WebKit rule: **transferring `.focus()` from an already-focused input to another input keeps the virtual keyboard open even inside an async callback**.

```ts
/**
 * Opens the iOS Safari virtual keyboard synchronously during a user tap,
 * then hands focus off to the real editor once an async mount completes.
 */
export async function focusEditorAcrossAsyncBoundary(
  mountEditorAsync: () => Promise<HTMLElement>,
): Promise<void> {
  // 1. Must execute synchronously inside a trusted `click` or `touchend` listener!
  const proxy = document.createElement('input');
  proxy.type = 'text';
  proxy.setAttribute('aria-hidden', 'true');
  proxy.style.cssText =
    'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;pointer-events:none;';
  // font-size >= 16px prevents iOS Safari's automatic page zoom on focus!
  document.body.appendChild(proxy);
  proxy.focus({ preventScroll: true });

  try {
    // 2. Async work (dynamic import, modal mount, React flush, etc.)
    const editorRoot = await mountEditorAsync();
    // 3. Transfer focus while OSK is already active; keyboard stays raised
    editorRoot.focus({ preventScroll: true });
  } finally {
    proxy.remove();
  }
}
```

> **Note on `font-size: 16px`**: On iOS Safari, focusing an editable element whose computed `font-size` is `< 16px` triggers automatic visual-viewport pinch-zooming toward the input unless the page disables user scaling (which violates accessibility guidelines—WCAG 1.4.4). Always set editable text controls and proxy inputs to `>= 16px` on mobile.

### 19.1.5 iOS Spacebar Trackpad Cursor Mode

Introduced via 3D Touch in iOS 9 and expanded to all iPhones via **long-press on the spacebar** in iOS 12 (and two-finger drag anywhere on the software keyboard on iPadOS), **trackpad cursor mode** blanks all keycaps and converts the entire virtual keyboard into a relative 2D touchpad:

- **Single-finger slide (after spacebar long-press)**: Scrubs the caret across lines and columns with zero `touch*`, `pointer*`, or `key*` events dispatched to the webpage. Only **`selectionchange`** fires on `document`!
- **Second-finger tap while dragging**: Locks the selection anchor and switches the primary finger into **range selection** mode.
- **Editor Implications**:
  1. Custom canvas-rendered editors (e.g., hidden `<textarea>` backing buffers like legacy Monaco/Ace) break badly because iOS inspects the native `contentEditable` DOM layout around the caret to compute vertical line jumps.
  2. During rapid `selectionchange` bursts, editors must **not** overwrite the DOM `Selection` on every transaction if the logical anchor/head already matches (`selectionEquals`), or the caret will fight the OS trackpad gesture and stutter.
  3. Scroll the caret into view with a small margin (e.g., `8 px` clearance inside the visible scrollport) without abruptly resetting `scrollTop` mid-scrub.

### 19.1.6 IME Composition, Autocorrect & Custom Touch Conflicts

Mobile soft keyboards (Gboard, Samsung Keyboard, SwiftKey, CJK Pinyin/Kana/Hangul IMEs) treat **even plain Latin English typing as active composition** so the word currently under the cursor stays underlined for predictive swipe-typing and autocorrect:

- **Missing `keydown` key identifiers**: On Android Chrome/WebView, almost every soft-keystroke reports `event.key === "Unidentified"` and `event.keyCode === 229` (`VK_PROCESSKEY`). Custom key bindings for `Backspace`, `Enter`, or Markdown shortcuts cannot rely on `keydown`; editors inspect `beforeinput.inputType` (`deleteContentBackward`, `insertParagraph`) and DOM mutation diffs instead ([ProseMirror Android analysis](https://discuss.prosemirror.net/t/contenteditable-on-android-is-the-absolute-worst/3810)).
- **Non-cancelable `beforeinput`**: Although W3C Input Events Level 2 specifies many `beforeinput` `inputType`s as cancelable, Chromium Android dispatches `insertCompositionText` and certain autocorrect replacements with `cancelable: false` (or ignores `preventDefault()`). Calling `preventDefault()` naively fails; editors must reconcile or revert post-mutation.
- **Samsung Keyboard WebView quirks**: Under Android WebViews using Samsung Keyboard, predictive next-word suggestions inside `contentEditable` containing `<p>` or `<blockquote>` nodes have historically emitted full-text `beforeinput` payloads ending with duplicated `\n\n` and stripped inline formatting ([ProseMirror forum #5246](https://discuss.prosemirror.net/t/samsung-keyboard-within-android-webview-causes-a-spam-of-new-lines/5246)).
- **Protecting active composition nodes**: If a user taps a formatting button (e.g., **Bold**) mid-word, the button's `touchstart`/`mousedown` handler **must** call `preventDefault()` to avoid blurring the editor and terminating the IME composition unexpectedly—or must explicitly call `blur()`/`focus()` to commit the composition before restructuring DOM inline nodes. ProseMirror preserves pending inline marks on empty lines using a temporary `cursorWrapper` (an empty `<img>` decoration selected when composition starts so the browser overwrites it while inheriting surrounding mark tags like `<strong>`); meta-only plugin transactions must avoid prematurely clearing `cursorWrapper` while `view.composing === true`.

### 19.1.7 Viewport Geometry Under the Virtual Keyboard (`visualViewport`)

Mobile browsers separate the **layout viewport** (the initial containing block against which `position: fixed` is resolved) from the **visual viewport** (the rectangle actually visible above the software keyboard and after pinch-zoom). Prior to iOS 8.2, Safari resized the layout viewport when the keyboard opened; since iOS 8.2, WebKit keeps the layout viewport height fixed and instead **shrinks and scrolls the visual viewport** upward so the caret stays visible—pushing `position: fixed; bottom: 0` formatting toolbars off-screen or leaving them floating mid-page when the user scrolls!

| Mechanism | Supported Platforms | Behavior on Virtual Keyboard Open |
| :--- | :--- | :--- |
| **`window.visualViewport`** (`resize` & `scroll` events) | Baseline (Chrome 61+, Edge 79+, Firefox 91+, **Safari / iOS 13+** since Sep 2019; [MDN `VisualViewport`](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport)) | Exposes live `width`, `height`, `offsetTop`, `offsetLeft`, `pageTop`, `pageLeft`, and `scale`. Lets JS emulate `position: device-fixed`. |
| **`<meta name="viewport" content="..., interactive-widget=resizes-content">`** | Chrome Android 108+, Firefox Android 132+; **not** adopted identically on iOS Safari (`overlays-content` / `resizes-visual` default) | Choices: `resizes-visual` (default on Chrome 108+, matches Safari—only visual viewport shrinks), `resizes-content` (shrinks layout viewport & `dvh`/`100%`), `overlays-content` (neither shrinks; use VirtualKeyboard API `env(keyboard-inset-height)`). |

#### Reference Implementation: Emulating `position: device-fixed` for Editor Toolbars

```ts
export function pinToolbarToVisualViewport(toolbar: HTMLElement): () => void {
  const vv = window.visualViewport;
  if (!vv) return () => {};

  let rafId = 0;
  const sync = () => {
    rafId = 0;
    // Distance from bottom of layout viewport to bottom of visual viewport
    const layoutHeight = document.documentElement.clientHeight;
    const offsetY = vv.offsetTop + vv.height - layoutHeight;
    const offsetX = vv.offsetLeft;
    // Counter-scale when user pinch-zooms the page
    const invScale = 1 / vv.scale;
    toolbar.style.transformOrigin = 'bottom left';
    toolbar.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0) scale(${invScale})`;
  };

  const schedule = () => {
    if (!rafId) rafId = requestAnimationFrame(sync);
  };

  vv.addEventListener('resize', schedule);
  vv.addEventListener('scroll', schedule);
  window.addEventListener('scroll', schedule, { passive: true });
  sync();

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    vv.removeEventListener('resize', schedule);
    vv.removeEventListener('scroll', schedule);
    window.removeEventListener('scroll', schedule);
  };
}
```

---

## 19.2 Infinite Canvases & Vector Drawing Applications

Production vector editors and whiteboards (**Figma**, **tldraw**, **Excalidraw**, **Konva**, **Procreate**) turn the entire viewport into a `touch-action: none` direct-manipulation surface where navigation (pan/zoom), freehand inking, object dragging, and stylus input coexist within milliseconds of each other.

### 19.2.1 Exact Simultaneous Pan + Pinch-Zoom Affine Invariant

Let the 2D camera state be $(p_x, p_y, z)$, where $\mathbf{p} = (p_x, p_y)$ is the world origin's translation in screen CSS pixels and $z > 0$ is the scalar zoom factor. The forward (world → screen) and inverse (screen → world) transforms are:

$$\mathbf{s} = z\,\mathbf{w} + \mathbf{p}, \qquad \mathbf{w} = \frac{\mathbf{s} - \mathbf{p}}{z}$$

In homogeneous $3\times 3$ matrix form (matching `ctx.setTransform(z, 0, 0, z, px, py)` or CSS `transform: translate3d(px, py, 0) scale(z)` with `transform-origin: 0 0`):

$$M = \begin{bmatrix} z & 0 & p_x \\ 0 & z & p_y \\ 0 & 0 & 1 \end{bmatrix}$$

During a two-finger gesture with consecutive contact pairs $(\mathbf{a}_0, \mathbf{b}_0) \to (\mathbf{a}_1, \mathbf{b}_1)$:

1. Compute the previous and current **focal points** (midpoints) and **spans** (Euclidean distances):
   $$\mathbf{c}_0 = \frac{\mathbf{a}_0 + \mathbf{b}_0}{2}, \quad \mathbf{c}_1 = \frac{\mathbf{a}_1 + \mathbf{b}_1}{2}, \quad d_0 = \|\mathbf{a}_0 - \mathbf{b}_0\|, \quad d_1 = \|\mathbf{a}_1 - \mathbf{b}_1\|$$
2. Recover the **world point anchored under the initial focal point**:
   $$\mathbf{w}_f = \frac{\mathbf{c}_0 - \mathbf{p}_0}{z_0}$$
3. Compute the new zoom and **clamp it *before* solving for $\mathbf{p}_1$** (guarding against $d_0 < \varepsilon$, e.g. `1 px`):
   $$z_1 = \operatorname{clamp}\!\left(z_0 \cdot \frac{d_1}{d_0},\; z_{\min},\; z_{\max}\right)$$
4. Enforce the **focal-point invariant** $\mathbf{c}_1 = z_1 \mathbf{w}_f + \mathbf{p}_1$:
   $$\mathbf{p}_1 = \mathbf{c}_1 - \mathbf{w}_f \cdot z_1$$

> **Why clamp $z_1$ *before* computing $\mathbf{p}_1$?** If you compute $\mathbf{p}_1$ using an unclamped $z_1$ and clamp $z_1$ afterward, continuing to pinch outward at $z_{\max}$ causes the canvas to slide sideways away from the user's fingers ("zoom-limit drift"). Substituting the clamped $z_1$ naturally degrades a maxed-out pinch into pure 2-finger panning with zero sliding!

> **Pointer-Count Transition Rule (`1 → 2 → 1`)**: Whenever any pointer goes down (`pointerdown`), lifts (`pointerup`), or cancels (`pointercancel`), immediately **re-snapshot** the remaining pointer positions (`prevPoints`). Never compute a centroid delta across a step where finger count changed, or lifting finger 2 jumps the canvas instantly by $\frac{1}{2}(\mathbf{a} - \mathbf{b})$!

```ts
export interface Camera2D {
  panX: number;
  panY: number;
  zoom: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export function applyPinchPan(
  cam: Camera2D,
  prevA: Point2D,
  prevB: Point2D,
  currA: Point2D,
  currB: Point2D,
  minZoom = 0.05,
  maxZoom = 64,
): Camera2D {
  const prevCx = (prevA.x + prevB.x) * 0.5;
  const prevCy = (prevA.y + prevB.y) * 0.5;
  const currCx = (currA.x + currB.x) * 0.5;
  const currCy = (currA.y + currB.y) * 0.5;

  const prevDist = Math.hypot(prevA.x - prevB.x, prevA.y - prevB.y);
  const currDist = Math.hypot(currA.x - currB.x, currA.y - currB.y);

  // World coordinate locked under the previous midpoint
  const worldX = (prevCx - cam.panX) / cam.zoom;
  const worldY = (prevCy - cam.panY) / cam.zoom;

  const rawZoom = prevDist > 1 ? cam.zoom * (currDist / prevDist) : cam.zoom;
  const zoom = Math.min(maxZoom, Math.max(minZoom, rawZoom));

  return {
    zoom,
    panX: currCx - worldX * zoom,
    panY: currCy - worldY * zoom,
  };
}
```

### 19.2.2 Delayed Stroke Commit & Wet-Ink Rollback

Humans almost never land two fingers on glass in the exact same hardware scan frame: typical inter-finger stagger for a two-finger pinch is **15–70 ms** (occasionally up to 100 ms). In a drawing app where 1 finger draws and 2 fingers pan/zoom, committing a stroke immediately on `pointerdown` litters the document (and multiplayer CRDT / undo stack!) with stray **accidental dots** before every single pinch.

Production canvases solve this with two competing patterns:

1. **Silent Buffer Window (Zero Flicker, +Latency)**: Hold the first `30–60 ms` (or until Euclidean travel exceeds `6–12 CSS px`) in a memory ring buffer without drawing. Simple, but adds perceptible start-of-stroke lag for rapid sketching.
2. **Optimistic Wet-Ink Overlay with Transactional Rollback (Procreate / tldraw / Excalidraw pattern)**:
   - Draw the incoming stroke **immediately** onto a transient "wet-ink" overlay layer on `pointerdown` for zero perceived start lag.
   - Keep the stroke in a `PENDING` state (NOT committed to the scene graph, undo stack, or collaborative sync log) until **either** `elapsed >= GRACE_MS` (typically **50–100 ms**) **or** total arc length `>= COMMIT_DIST_PX` (typically **12–24 CSS px**), **or** `pointerup` fires cleanly with only 1 finger ever present (intentional tap dot!).
   - If a **second touch contact** arrives while `state === 'PENDING'`, immediately **clear the wet-ink overlay** (rolling back the stray dot/stub), discard the buffer, and transition both pointers cleanly into `PINCH_PAN`.
   - Note: For `pointerType === 'pen'`, skip the rollback buffer entirely (or only cancel on OS `pointercancel`)—a stylus stroke never turns into a 2-finger pinch!

```ts
type DrawState =
  | { kind: 'idle' }
  | {
      kind: 'pending_stroke';
      pointerId: number;
      startTime: number;
      arcLength: number;
      points: Array<{ x: number; y: number; pressure: number; t: number }>;
    }
  | { kind: 'committed_stroke'; pointerId: number; strokeId: string }
  | { kind: 'pinch_pan' };

const ROLLBACK_GRACE_MS = 80;
const ROLLBACK_MAX_ARC_PX = 18;

// Called when a second touch pointerdown arrives while one finger is active
function onSecondTouchDown(state: DrawState, clearWetInk: () => void, beginPinch: () => void): DrawState {
  if (state.kind === 'pending_stroke') {
    // Roll back ephemeral wet ink — undo stack & CRDT stay completely clean!
    clearWetInk();
    beginPinch();
    return { kind: 'pinch_pan' };
  }
  return state; // Already committed long stroke: ignore stray 2nd finger or finish stroke first
}
```

### 19.2.3 Software & Hardware Palm Rejection

Operating systems with active styluses (iPadOS Apple Pencil, Windows Ink / MPP, Android S Pen / USI) perform firmware/OS-level palm rejection that suppresses nearby capacitive touches or terminates them mid-flight with **`pointercancel`**. However, OS rejection frequently leaks knuckle/side-of-palm touches right **before** the stylus enters hover range or right **after** the pen lifts. Production drawing apps layer three software defenses:

1. **Active Pen Lock + Trailing Cooldown Window**:
   - Track `penActive = true` while any `pointerType === 'pen'` is down (or hovering, since `pointermove` with `buttons === 0` reveals stylus proximity!).
   - Record `lastPenTimestamp = performance.now()` on every pen event (`pointerdown`, `pointermove`, `pointerup`).
   - Suppress any `touch` event intended for drawing while `penActive || (now - lastPenTimestamp < COOLDOWN_MS)`, using **`COOLDOWN_MS` = 100–500 ms** (typically `300 ms` when the user only lifts between letters while the palm rests on the glass).
2. **Contact Geometry Radius Cutoff**:
   - Inspect `event.width` and `event.height` (in CSS pixels, per W3C Pointer Events). A fingertip is typically ~12–28 CSS px wide; a resting heel-of-hand can report `> 40–60 CSS px` (or very high aspect ratio).
   - **Important Spec Caveat**: Per [W3C Pointer Events](https://www.w3.org/TR/pointerevents/), platforms or digitizers that do not expose contact geometry **must return `1`** for `width` and `height`. Never reject small contacts (`width === 1`), only abnormally large ones (`Math.max(e.width, e.height) > PALM_DIAMETER_PX`).
3. **Latched "Pen Mode" (Excalidraw Pattern)**:
   - As designed in Excalidraw ([issue #4202](https://github.com/excalidraw/excalidraw/issues/4202)), the moment a user draws with `pointerType === 'pen'`, the app automatically latches **Pen Mode** (displaying a toggle pill to exit): `pen` draws, while single/two-finger `touch` is either rejected for drawing or exclusively routed to canvas pan/zoom. This solves the unsolvable heuristic case where a little-finger knuckle produces a fingertip-sized single touch blob right next to the active stroke.

### 19.2.4 End-to-End High-Frequency Inking Pipeline

```mermaid
flowchart LR
  A["pointermove / pointerrawupdate<br/>getCoalescedEvents()"] --> B["Distance Thinning<br/>(live: 1–3 px / zoom)"]
  B --> C["Real-Time Smoothing<br/>(1€ Filter / Streamline / String-Pull)"]
  C --> D["Curve Fitting<br/>(Quadratic Bézier Midpoint / Catmull-Rom)"]
  D --> E["Variable-Width Outline<br/>(pressure + velocity + taper)"]
  E --> F["Confirmed Stroke Buffer"]
  A -. "getPredictedEvents()<br/>(speculative!)" .-> G["Ephemeral Tip Overlay<br/>(overwritten next frame)"]
  B -. "on pointerup" .-> H["Ramer–Douglas–Peucker<br/>Simplification (vector save)"]
```

Each stage has a distinct mathematical job:

1. **Sub-Frame Sample Extraction (`getCoalescedEvents()`)**:
   - Displays refresh at 60–120 Hz while styluses sample at 120–240+ Hz. Without `getCoalescedEvents()`, browsers collapse multiple intermediate samples into one `pointermove` per animation frame, creating polygonal kinks on fast loops.
   - Standardized in **Pointer Events Level 3 REC (June 2026)** (marked `[SecureContext]` in WebIDL; Chrome 58+, Firefox 59+, Safari support added later—always guard with `const samples = e.getCoalescedEvents?.() ?? []; const pts = samples.length ? samples : [e];`).
2. **Point Thinning & Post-Stroke Simplification**:
   - *Live capture*: Reject consecutive samples closer than $\Delta s_{\min} = \text{minScreenPx} / z$ (typically `1.5–3 CSS px` in screen space) to eliminate zero-length tangent vectors and burst noise.
   - *On `pointerup`*: Apply **Ramer–Douglas–Peucker (RDP)** polyline simplification—independently published by Urs Ramer (1972) and David Douglas & Thomas Peucker (1973)—which recursively retains only points whose perpendicular distance from the chord $\overline{P_0 P_n}$ exceeds tolerance $\varepsilon$ (typically `0.5–1.5 px` in world units). Complexity is $O(n \log n)$ average, $O(n^2)$ worst case, often compressing raw 240 Hz strokes by 60–85%.
3. **Real-Time Signal Smoothing**:
   - **1€ Filter ("One Euro Filter")** — Géry Casiez, Nicolas Roussel & Daniel Vogel, ACM CHI 2012 ([CHI 2012 PDF](https://gery.casiez.net/publications/CHI2012-casiez.pdf)): a speed-adaptive first-order low-pass filter that applies heavy smoothing at low speed (killing jitter) and raises the cutoff frequency at high speed (killing lag):
     $$\alpha(f_c) = \frac{1}{1 + \frac{\tau}{T_e}}, \quad \tau = \frac{1}{2\pi f_c}, \quad f_c = f_{c,\min} + \beta \left|\hat{\dot{x}}_i\right|$$
     where $T_e = t_i - t_{i-1}$ is sample period, $\hat{\dot{x}}_i$ is the low-pass-filtered derivative (at fixed cutoff $f_{c,d} \approx 1.0\text{ Hz}$), $f_{c,\min}$ tunes low-speed jitter suppression (e.g., `1.0 Hz`), and $\beta$ tunes high-speed lag reduction (e.g., `0.007–0.05`).
   - **String-Pull ("Lazy Brush")**: Anchor the smoothed brush at distance $r$ behind the raw pointer; the brush only advances along the vector toward the raw point when $\|\mathbf{x}_{\text{raw}} - \mathbf{x}_{\text{brush}}\| > r$. Gives deliberate calligraphic control for inking comics (at the cost of spatial lag $r$).
   - **Exponential Streamlining (`perfect-freehand`)**: In [`getStrokePoints.ts`](https://github.com/steveruizok/perfect-freehand/blob/main/packages/perfect-freehand/src/getStrokePoints.ts) (used by Excalidraw and tldraw), each raw point is linearly interpolated (`lrp`) toward the previous smoothed point using `t = MIN_STREAMLINE_T + (1 - streamline) * STREAMLINE_T_RANGE` (default `streamline = 0.5`).
4. **Curve Fitting**:
   - **Quadratic Bézier Midpoint Fitting**: For smoothed points $P_0, P_1, \dots, P_n$, compute midpoints $M_i = \frac{P_i + P_{i+1}}{2}$ and emit `quadraticCurveTo(P_i.x, P_i.y, M_i.x, M_i.y)`. Guarantees **$C^1$ tangent continuity**, runs strictly online in $O(1)$ per incoming point, and **never overshoots** sharp corners (slightly shrinks tight loops).
   - **Centripetal Catmull–Rom Spline ($\alpha = 0.5$)**: Unlike quadratic midpoints, *interpolates* through every sample point $P_i$ without cusps or self-intersections (unlike uniform Catmull–Rom $\alpha = 0$). Requires 1-point lookahead ($P_{i+2}$).
5. **Variable-Width Stroke Outline Polygonization**:
   - Instead of `ctx.stroke()` (constant line width per subpath), compute local radius $r_i$ from `pressure` (`[0, 1]`; remember W3C Pointer Events sets `pressure === 0.5` for active hardware that lacks pressure sensing!) or simulate pressure inversely from velocity $v_i = \|P_i - P_{i-1}\| / \Delta t_i$.
   - Apply start/end **taper** ramps over running arc length, offset left/right vertices $L_i = P_i + r_i \mathbf{n}_i$ and $R_i = P_i - r_i \mathbf{n}_i$ along unit perpendicular normals $\mathbf{n}_i$, cap both ends with semicircular arcs, concatenate $[L_0 \dots L_n, \text{endCap}, R_n \dots R_0, \text{startCap}]$, and fill the closed polygon (`ctx.fill()`).
6. **Ephemeral Speculative Tip (`getPredictedEvents()`)**:
   - Standardized in **Pointer Events Level 3 REC (June 2026)**. Returns 1–3 user-agent-predicted future `PointerEvent`s extrapolated ~1 frame ahead.
   - **Golden Rule**: Render predicted points *only* on an ephemeral scratch layer (or save/restore the dirty bounding box) and **discard/overwrite them on the very next frame**. Never store predicted points in the confirmed stroke array, because curve bends will diverge from linear/kinematic predictions and leave permanent "horns" or hooks on the artwork.

### 19.2.5 Low-Latency Canvas Presentation (`desynchronized: true`)

In standard browser rendering, a `<canvas>` update must wait for the renderer's DOM lifecycle, the compositor thread commit, and a double/triple-buffered swap chain synced to display VSync—routinely adding **2–4 frames (33–66 ms at 60 Hz)** of ink-to-photon latency. Because latencies above **50 ms** visibly degrade hand-eye coordination ([Chrome `desynchronized` article](https://developer.chrome.com/blog/desynchronized)), the WHATWG HTML Standard defines the `desynchronized` context hint:

```ts
const canvas = document.querySelector<HTMLCanvasElement>('#ink-canvas')!;
const ctx = canvas.getContext('2d', {
  desynchronized: true,
  alpha: false, // Opaque backing store enables direct display-controller scanout
});

// Feature detection MUST happen *after* context creation:
const isLowLatency = Boolean(ctx?.getContextAttributes()?.desynchronized);
```

- **How it works**: Decouples canvas painting from the DOM event loop and renderer compositor swap queue. On hardware/OS combinations supporting overlays (notably ChromeOS, Windows DirectComposition, Android), the buffer is promoted directly to the display controller—in some implementations using **front-buffer (single-buffer) rendering**.
- **Critical Caveats**:
  1. **Scanline Tearing**: Because writes can race against display scanout without waiting for VSync, full-screen scrolling or panning shows horizontal tearing. Best reserved for the incremental **ink overlay canvas**, not the entire panning UI.
  2. **Mid-Frame Clear Flicker**: Calling `ctx.clearRect()` directly on a front-buffered canvas lets the display controller scan out an *empty* frame before redraw completes! If clearing is required, compose into an offscreen buffer and `drawImage()` overwrite atomically. For WebGL/WebGL2, always pass `{ desynchronized: true, preserveDrawingBuffer: true }`.
  3. **Alpha Channel Restriction**: A translucent canvas (`alpha: true`) can remain desynchronized only if **no other DOM elements overlap above it**.
  4. **Immutability**: Context attributes are locked permanently on the first `canvas.getContext()` call; subsequent calls return the same context ignoring new options.
- **Browser Support** (2D `desynchronized`, per [Web Features Explorer](https://web-platform-dx.github.io/web-features-explorer/features/canvas-2d-desynchronized/)):
  - **Chrome Desktop**: 81+ (Apr 2020) | **Chrome Android**: 75+ (Jun 2019) | **Edge**: 79+ (Jan 2020)
  - **Safari / iOS Safari**: 15+ (Sep 2021)
  - **Firefox / Firefox Android**: **Not supported** (Mozilla Bug 1536809).

### 19.2.6 OS-Compositor Delegated Ink (`navigator.ink` / Ink API)

Where `desynchronized` lowers latency of the entire canvas at the risk of tearing, the experimental **Ink API** ([WICG `ink-enhancement`](https://github.com/WICG/ink-enhancement), [MDN Ink API](https://developer.mozilla.org/en-US/docs/Web/API/Ink_API)) delegates only the **last tiny trailing segment** of a stroke directly to the **OS-level compositor** (e.g., Windows DirectComposition delegated ink trails, with a browser-internal fallback when unavailable), completely bypassing the JavaScript event loop between frames:

```ts
let presenter: DelegatedInkTrailPresenter | null = null;

if ('ink' in navigator && typeof navigator.ink.requestPresenter === 'function') {
  // presentationArea is immutable once created (defaults to containing viewport if omitted)
  presenter = await navigator.ink.requestPresenter({ presentationArea: canvas });
}

canvas.addEventListener('pointermove', (evt) => {
  if (!(evt.buttons & 1)) return;
  drawConfirmedSegment(evt);

  // Pass the LAST *trusted* PointerEvent actually painted this frame
  if (presenter && evt.isTrusted) {
    presenter.updateInkTrailStartPoint(evt, {
      color: 'rgb(17 24 39 / 100%)', // Must be a valid CSS color string
      diameter: 4,                    // CSS px; MUST be a number >= 1
    });
  }
});
```

- **Normative Details & Constraints** ([MDN `updateInkTrailStartPoint()`](https://developer.mozilla.org/en-US/docs/Web/API/DelegatedInkTrailPresenter/updateInkTrailStartPoint)):
  - `updateInkTrailStartPoint(event, style)` throws an error (`DOMException`) if `style.color` is not a valid CSS color, `style.diameter` is not a number or is `< 1`, or `presentationArea` has been detached from the document.
  - Exposes read-only `presenter.presentationArea` and `presenter.expectedImprovement` (estimated latency reduction in ms).
  - **Multi-pen conflict policy**: If two or more pens draw concurrently and call `updateInkTrailStartPoint()`, the spec uses a **"last write wins"** strategy—whichever `PointerEvent` has the latest timestamp receives the delegated trail for that frame.
  - Visual limitation: `InkTrailStyle` currently supports only flat `color` and constant `diameter` (CSS px)—not textured brushes, variable pressure ribbons, or blend modes—so the delegated trail should be matched closely to the stroke's live color and current tip width.
- **Browser Compatibility** (verified Oct 2026 via MDN):
  - **Supported**: Edge **93+**, Chrome **94+**, Chrome Android **94+**, Android WebView **94+**, Opera **80+**, Opera Android **66+**, Samsung Internet **17+**.
  - **Not supported**: Firefox, Firefox for Android, Safari, Safari on iOS. (Not Baseline; treat strictly as progressive enhancement.)

### 19.2.7 Desktop Trackpad vs. Mouse Wheel vs. Touchscreen Zoom Disambiguation

Infinite canvases run identically on laptops with multi-touch trackpads, desktops with ratcheted scroll wheels, and touchscreens—yet browsers do **not** emit `touch*` or multi-pointer `PointerEvent`s for laptop trackpads:

| Input Action | Chrome / Edge / Firefox | macOS Safari | Required Listener Options |
| :--- | :--- | :--- | :--- |
| **Trackpad 2-finger pan** | `wheel` with `ctrlKey: false`, fractional `deltaX`/`deltaY` | `wheel` with `ctrlKey: false`, fractional `deltaX`/`deltaY` | `{ passive: false }` |
| **Trackpad pinch-to-zoom** | `wheel` with **synthetic `ctrlKey: true`**, tiny frequent `deltaY` (e.g. `±0.5` to `±5`) | Proprietary **`gesturestart` / `gesturechange` / `gestureend`** (`event.scale`, `event.rotation`)! | `{ passive: false }` on both `wheel` & `gesture*` |
| **Physical `Ctrl` + mouse wheel** | `wheel` with `ctrlKey: true`, large discrete `deltaY` (e.g. `±100`, `±120`, or `deltaMode === 1` lines) | `wheel` with `ctrlKey: true`, discrete `deltaY` | `{ passive: false }` |
| **Touchscreen 2-finger pinch** | Two concurrent `PointerEvent`s (`pointerType: 'touch'`) | Two concurrent `PointerEvent`s **and** `gesture*` events! | CSS `touch-action: none` + `gesturestart.preventDefault()` |

> **Critical Double-Zoom & Browser-Chrome Traps**:
> 1. **Root `wheel` became passive by default in Chrome 73** (Feb 2019; following Chrome 56's touch intervention). You *must* pass `{ passive: false }` to `addEventListener('wheel', ...)` to cancel native browser page zoom.
> 2. **Safari tab-overview trap**: Pinching inward on a macOS trackpad in Safari collapses the window into Tab Overview unless you call `event.preventDefault()` inside `gesturestart` and `gesturechange`!
> 3. **Sensitivity split**: Never feed trackpad pinch (`deltaY ≈ 1.5`) and `Ctrl + mouse wheel` (`deltaY ≈ 120`) through the same linear zoom multiplier. Normalize via exponential zoom `Math.exp(-clamp(deltaY, -MAX_STEP, MAX_STEP) * k)` with separate `k_trackpad` vs `k_wheel` detected via `deltaMode`, integer multiples of `100`/`120`, and inter-event timing (see MapLibre GL JS `scroll_zoom.ts`: `wheelZoomDelta = 4.000244140625`, `defaultZoomRate = 1/100`, `wheelZoomRate = 1/450`, plus a `singleWheel` debounce wait!).
> 4. **Avoiding double-zoom on Safari**: On macOS Safari, trackpad pinch fires `gesturechange` *without* `ctrlKey` wheel, whereas `Ctrl + wheel` fires `wheel` (`ctrlKey: true`). On iOS Safari, touchscreen pinch fires *both* `pointermove` (2 touches) and `gesturechange`; track a `activeTouchCount >= 2` flag to suppress `gesturechange` during touchscreen pinches while still calling `e.preventDefault()`!

---

## 19.3 Interactive Slippy Maps

Slippy map engines (**MapLibre GL JS**, **Mapbox GL JS**, **Leaflet**, **Google Maps**) solve the hardest multi-DOF continuous gesture problem on touch devices: mapping **two fingers** (4 scalar coordinates: $x_1, y_1, x_2, y_2$) cleanly onto **four camera degrees of freedom**—2D translation (`pan`), logarithmic scale (`zoom`), yaw (`bearing`), and 3D tilt (`pitch`)—without letting noisy finger jitter cross-contaminate axes.

The exact thresholds and handler designs below are audited verbatim against **`maplibre/maplibre-gl-js`** (`main` branch, v6.x, [`src/ui/handler/`](https://github.com/maplibre/maplibre-gl-js/blob/main/src/ui/handler/create_map_handlers.ts)).

### 19.3.1 MapLibre GL JS Handler Architecture & Concurrency Allow-Lists

MapLibre GL JS decouples gesture interpretation from camera state: every handler implements `Handler` and returns pure **delta objects** (`HandlerResult`: `{ panDelta, zoomDelta, bearingDelta, pitchDelta, around, pinchAround, easeTo }`). In `create_map_handlers.ts`, handlers are registered in strict priority order with an explicit **`allowed` concurrency list**—when a handler returns `isActive() === true`, `HandlerManager` blocks every other handler *not* in its allow-list:

| Registration Order | Handler Name | Class | Allowed Concurrent Handlers |
| :---: | :--- | :--- | :--- |
| 1 | `boxZoom` | `BoxZoomHandler` | *(none — exclusive)* |
| 2 | `cooperativeGestures` | `CooperativeGesturesHandler` | *(never `isActive()`; gates other handlers)* |
| 3 | `tapZoom` | `TapZoomHandler` | *(none — exclusive)* |
| 4 | `tapDragZoom` | `TapDragZoomHandler` | *(none — exclusive)* |
| 5 | `touchPitch` | `TwoFingersTouchPitchHandler` | *(none — exclusive! Blocks pan, zoom & rotate)* |
| 6 | `touchPan` | `TouchPanHandler` | `['touchZoom', 'touchRotate']` |
| 7 | `touchRotate` | `TwoFingersTouchRotateHandler` | `['touchPan', 'touchZoom']` |
| 8 | `touchZoom` | `TwoFingersTouchZoomHandler` | `['touchPan', 'touchRotate']` |
| 9 | `blockableMapEvent` | `BlockableMapEventHandler` | `['touchPan']` |
| 10 | `scrollZoom` | `ScrollZoomHandler` | `['mousePan']` |

Notice the key insight: **`touchPitch` is registered *before* `touchPan`/`touchZoom`/`touchRotate` and has NO allow-list**. If two horizontal fingers move straight up/down together, `touchPitch` claims the gesture exclusively. Otherwise, `touchPan`, `touchZoom`, and `touchRotate` run **simultaneously** with **independent activation hysteresis**!

### 19.3.2 Independent Activation Hysteresis (`two_fingers_touch.ts`)

Instead of using a single global "pinch started" boolean (which would immediately spin the map every time a user pinches to zoom!), MapLibre instantiates three subclasses of `TwoFingersTouchHandler`, each holding its own `_active` flag:

#### 1. Pinch-Zoom (`TwoFingersTouchZoomHandler`)
- **Zoom Delta**: Logarithmic base-2 map zoom units:
  $$\Delta z = \log_2\!\left(\frac{d_i}{d_{i-1}}\right) = \frac{\ln(d_i / d_{i-1})}{\ln 2}$$
- **Default Constants**: `defaultZoomRate = 1`, `defaultZoomThreshold = 0.1` (configurable via `map.touchZoomRotate.setZoomThreshold(val)`).
- **Activation Gate**: Stays inactive until $|\log_2(d / d_{\text{start}})| \ge 0.1$, corresponding to a finger-span ratio of **`>= 1.0718` (+7.2% spread) or `<= 0.9330` (−6.7% pinch)**.

#### 2. Bearing Rotation (`TwoFingersTouchRotateHandler`) — Circumference-Scaled Threshold!
A naïve fixed angle threshold (e.g. `15°`) feels *too twitchy* when fingers are close together (a 4 px jitter at 30 px spacing is already `15°`!) and *too sluggish* when fingers are spread wide across a tablet. MapLibre solves this with a **constant arc-length threshold along the circumference of the touch circle**:

- **Constant**: `ROTATION_THRESHOLD = 25` (CSS pixels along the circumference!).
- **Shrinking Diameter Guard**: Tracks `_minDiameter = Math.min(_minDiameter, vector.mag())` across the *entire* gesture prior to activation—making accidental rotation harder when the user pinches inward!
- **Dynamic Angular Threshold**:
  $$\theta_{\text{threshold}} = \frac{25}{\pi \cdot d_{\min}} \times 360^\circ$$

| Minimum Finger Separation $d_{\min}$ | Circumference $\pi d_{\min}$ | Effective Activation Threshold $\theta_{\text{threshold}}$ |
| :---: | :---: | :---: |
| `60 px` (tight pinch) | `188.5 px` | **`47.7°`** (strongly resists accidental spin) |
| `100 px` (phone pinch) | `314.2 px` | **`28.6°`** |
| `150 px` | `471.2 px` | **`19.1°`** |
| `200 px` (normal spread) | `628.3 px` | **`14.3°`** |
| `300 px` (tablet wide spread) | `942.5 px` | **`9.5°`** (responsive deliberate twist) |

Once `|bearingDeltaSinceStart| >= threshold`, `_active` latches `true` and every subsequent move returns incremental `bearingDelta = vector.angleWith(lastVector) * (180 / Math.PI)` anchored at `pinchAround`.

### 19.3.3 One-Finger QuickScale, Double-Tap & Two-Finger Tap

All tap-based zoom gestures share `SingleTapRecognizer` / `TapRecognizer` (`tap_recognizer.ts`) with verified constants:
- `MAX_TAP_INTERVAL = 500` ms (max gap between consecutive taps)
- `MAX_TOUCH_TIME = 500` ms (max dwell of a single tap)
- `MAX_DIST = 30` CSS px (max finger travel during a tap, and max distance between tap 1 and tap 2)

| Gesture | MapLibre Handler | Exact Behavior |
| :--- | :--- | :--- |
| **One-finger QuickScale** (double-tap & hold, drag up/down) | `TapDragZoomHandler` (`tap_drag_zoom.ts`) | Tap 1 completes → tap 2 lands within `500 ms` and `30 px` → vertical drag `dist = y_curr - y_prev` emits **`zoomDelta = (dist / 128) * zoomRate`** (dragging **down** increases `y` → zooms **in**, matching Google Maps/Apple Maps; `128 px` = 1 full zoom level, i.e. 2× scale!). |
| **One-finger double-tap** | `TapZoomHandler` (`tap_zoom.ts`) | `TapRecognizer({ numTouches: 1, numTaps: 2 })` → calls `e.preventDefault()`, emits `easeTo({ duration: 300, zoom: zoom + 1, around: locationOnMapAt(tapPoint) })` (respecting `zoomSnap`). |
| **Two-finger single-tap** | `TapZoomHandler` (`tap_zoom.ts`) | `TapRecognizer({ numTouches: 2, numTaps: 1 })` → calls `e.preventDefault()`, emits `easeTo({ duration: 300, zoom: zoom - 1, around: locationOnMapAt(centroid) })`. Essential for one-hand/quick zoom-out! |

### 19.3.4 Two-Finger Vertical Drag for 3D Map Pitch (`TwoFingersTouchPitchHandler`)

```mermaid
stateDiagram-v2
  [*] --> WaitingForOrientation : 2 fingers down
  WaitingForOrientation --> Rejected : |p0.y - p1.y| > |p0.x - p1.x|\n(fingers stacked vertically!)
  WaitingForOrientation --> WaitingForMove : fingers side-by-side\n(more horizontal than vertical)
  WaitingForMove --> WaitingForMove : both |vA|, |vB| < 2 px
  WaitingForMove --> SingleMovedGrace : exactly 1 finger >= 2 px\n(record _firstMove)
  SingleMovedGrace --> Rejected : dt >= 100 ms & 2nd finger < 2 px
  SingleMovedGrace --> CheckParallel : 2nd finger >= 2 px within 100 ms
  WaitingForMove --> CheckParallel : both >= 2 px simultaneously
  CheckParallel --> ActivePitch : isVertical(vA) && isVertical(vB)\n&& sign(vA.y) == sign(vB.y)
  CheckParallel --> Rejected : opposite signs or horizontal
  ActivePitch --> ActivePitch : pitchDelta = -0.5 * (vA.y + vB.y) / 2
```

Verbatim rules in `TwoFingersTouchPitchHandler`:
1. **Cooperative Gestures Override**: If `cooperativeGestures.isEnabled()`, requires **`_currentTouchCount >= 3`** (because 2 fingers are already claimed for panning the map without scrolling the host page!).
2. **Initial Finger Alignment**: Rejects immediately (`_valid = false`) if `Math.abs(v.y) > Math.abs(v.x)` for `v = p0 - p1`. Fingers must be placed **side-by-side** (within `±45°` of horizontal).
3. **Stagger Tolerance**: Each finger must move `>= 2 px`. If one finger reaches `2 px` before the other, waits up to **`ALLOWED_SINGLE_TOUCH_TIME = 100 ms`** before aborting.
4. **Parallel Vertical Test**: Both displacement vectors must satisfy `|dy| > |dx|` and share the same vertical sign (`(vA.y > 0) === (vB.y > 0)`).
5. **Gain**: `pitchDelta = ((vA.y + vB.y) / 2) * (-0.5)` degrees (dragging **up** produces negative `dy` → positive `pitchDelta`, tilting the camera toward the horizon; `120 px` drag = `60°` pitch).

### 19.3.5 Cooperative Gestures for Page-Embedded Maps

Full-width maps embedded inside vertically scrolling articles create a classic **scroll trap** where 1-finger touch drags pan the map infinitely instead of advancing the page. `CooperativeGesturesHandler` (`cooperative_gestures.ts`) resolves this:

- Applies class `.maplibregl-cooperative-gestures` setting CSS **`touch-action: pan-x pan-y`** on the canvas container so 1-finger drags scroll the embedding page on the compositor thread!
- `TouchPanHandler._shouldBePrevented(count)` sets `minTouches = cooperativeGestures.isEnabled() ? 2 : 1`. On a 1-finger `touchmove`, it does **not** call `preventDefault()`, fires `cooperativegestureprevented`, and briefly flashes an `aria-hidden="true"` localized overlay (*"Use two fingers to move the map"*).
- On a **2-finger** `touchmove`, `TouchPanHandler` calls `e.preventDefault()` to pan/zoom/rotate the map.
- On **desktop**, `ScrollZoomHandler._shouldBePrevented(e)` allows wheel zoom only when holding `metaKey` (macOS ⌘) or `ctrlKey` (Windows/Linux Ctrl)—**automatically bypassing for trackpad pinch** (`const isTrackpadPinch = e.ctrlKey`).

### 19.3.6 Multi-Axis Simultaneous Inertia Tuning (`handler_inertia.ts`)

When a user flicks a map while simultaneously panning, pinching, and spinning, MapLibre's `HandlerInertia` maintains a timestamped ring buffer with **`BUFFER_CUTOFF = 160 ms`** and computes release velocity over **`VELOCITY_WINDOW = 60 ms`** (always keeping at least the last 2 entries):

- **Pause-Kills-Inertia Rule**: Velocity duration is measured up to **`now()` (the release time)**, *not* the timestamp of the last `touchmove`. Holding fingers still for 100 ms before lifting cleanly damps speed toward zero!
- **Exact Per-Axis Inertia Defaults**:

| Axis | Model | Key Parameters | Max Displacement / Notes |
| :--- | :--- | :--- | :--- |
| **Pan** | Constant deceleration (`calculateEasing`) | `deceleration = 2500 px/s²`, `maxSpeed = 1400 px/s`, `linearity = 0.3`, `easing = bezier(0, 0, 0.3, 1)` | `speed = clamp(amount * 0.3 / dt, -max, max)`; `duration = |speed| / (decel * 0.3)`; `dist = speed * duration / 2` |
| **Zoom** | Constant deceleration (`calculateEasing`) | `deceleration = 20 zoom/s²`, `maxSpeed = 1400 zoom/s`, `linearity = 0.3` | Snapped via `evaluateZoomSnap` |
| **Bearing** | **Exponential half-life friction** (`calculateFriction`, matching MapLibre Native!) | `halfLife = 140 ms`, `minSpeed = 60 °/s`, `maxSpeed = 1200 °/s`, `stopSpeed = 1 °/s` | Slow twists `< 60 °/s` do not glide; total rotation clamped to **`[-179°, +179°]`**; $d = h \log_2(|v| / v_{\text{stop}})$ |
| **Pitch** | Constant deceleration (`calculateEasing`) | `deceleration = 1000 °/s²`, `maxSpeed = 90 °/s`, `linearity = 0.3` | Clamped to `maxPitch` (default `60°`, up to `85°` experimental) |
| **Roll** | Constant deceleration (`calculateEasing`) | `deceleration = 1000 °/s²`, `maxSpeed = 360 °/s`, `linearity = 0.3` | Clamped to `[-179°, +179°]` |

- **Unified Camera Animation**: Because `camera.easeTo()` executes a single timer and easing curve, `extendDuration()` picks the **longest duration** across all active axes and uses that axis's easing curve for the combined flight, anchored around the last `pinchAround` (unprojected to geographic `LngLat`).
- **Real-World Edge Case (Remaining-Finger Pan Lock)**: Lifting *one* finger after a 2-finger pinch while keeping the other finger down can trigger zoom inertia whose completion callback inadvertently resets touch handlers—disabling subsequent 1-finger panning until the user lifts and touches down again (tracked in [MapLibre GL JS #8809](https://github.com/maplibre/maplibre-gl-js/issues/8809), Oct 2026). Always suppress or defer inertia completion resets while any touch contact remains active!

### 19.3.7 Production Map SDK Comparison

| Engine | Renderer | Rotation / Pitch via Touch | Cooperative Embedded Mode | Touch-Zoom Granularity |
| :--- | :--- | :--- | :--- | :--- |
| **MapLibre GL JS** (v6) | WebGL vector/globe/terrain | 2-finger twist (25 px arc) + 2-finger parallel drag (3-finger in coop) | `cooperativeGestures: true` | Continuous (`log₂` zoom, optional `zoomSnap`) |
| **Mapbox GL JS** | WebGL vector/globe/terrain | Shared lineage (`TouchZoomRotateHandler`, `TouchPitchHandler` + `disableTapDragZoom()`) | `cooperativeGestures: true` | Continuous |
| **Leaflet** | DOM / CSS transforms + Canvas/SVG | None built-in (2D north-up slippy tiles) | Via plugin (`leaflet-gesture-handling`) | Integer or fractional `zoomSnap` |
| **Google Maps JS API** | Raster / WebGL Vector | Vector maps support 2-finger rotate + tilt | `gestureHandling: 'cooperative' \| 'greedy' \| 'none' \| 'auto'` | Continuous on vector maps |

---

## 19.4 Bottom Sheets, Carousels, Drawers, Pull-to-Refresh & Reorderable Lists

### 19.4.1 The Nested Scrollable Bottom Sheet Problem

The single hardest touch-gesture pattern on the web is a **bottom sheet containing an independently scrollable list** (e.g., Google Maps place sheet, Apple Maps, Uber, Vaul) where a user performs **one uninterrupted downward swipe**:

1. Finger starts when `list.scrollTop === 300`.
2. Pulling down smoothly scrolls the inner list from `300 → 0`.
3. The instant `list.scrollTop === 0`, **without lifting the finger**, continuing to pull down seamlessly hands off the gesture to **drag the outer sheet downward** toward the next detent or dismiss.
4. Reversing upward mid-drag first pulls the sheet back up to its expanded detent, and then seamlessly resumes scrolling the inner list down (`scrollTop: 0 → 300`).

#### Why CSS `touch-action` Alone Cannot Solve Mid-Gesture Handoff

In the **W3C Pointer Events specification** ([Section 7.2, *Determining supported direct manipulation behavior*](https://www.w3.org/TR/pointerevents/)), the normative rule explicitly forbids dynamic mid-gesture `touch-action` switching so browsers can execute scrolling off the main thread on the compositor:

> *"Once panning or zooming has been started, and the user agent has already determined whether or not the gesture should be handled as a user agent direct manipulation behavior, any changes to the relevant `touch-action` value will be ignored for the duration of the action. For instance, programmatically changing the `touch-action` value for an element from `auto` to `none` as part of a `pointerdown` handler script will not result in the user agent aborting or suppressing any of the pan or zoom behavior for that input for as long as that pointer is active."*

Even the directional `touch-action: pan-up` / `pan-down` values introduced in Pointer Events Level 4 (WD Oct 2026) explicitly allow reversing direction *once panning has started*. Therefore, toggling `element.style.touchAction = 'none'` inside a `scroll` listener when `scrollTop` hits `0` does **nothing** for the active finger!

#### Comparing the Three Real-World Solutions

| Approach | Mechanism | Seamless Single-Swipe Handoff? | Compositor 120 Hz? | Limitations |
| :--- | :--- | :---: | :---: | :--- |
| **1. Native OS Protocols** | Android **`NestedScrollingParent3`** (`onNestedPreScroll` / `onNestedScroll` with `consumed[]` for both `TYPE_TOUCH` & `TYPE_NON_TOUCH` flings); iOS **`UISheetPresentationController`** (iOS 15+, `.detents`, coordinating `UIScrollView.panGestureRecognizer`) | Yes (both drag & fling momentum) | Yes | Native apps only; no DOM equivalent |
| **2. Web JS Non-Passive `touchmove` + `preventDefault()`** (e.g. **Vaul**) | Walk ancestor DOM checking `scrollHeight > clientHeight && scrollTop !== 0`; call `e.preventDefault()` on `touchmove` *before* native scroll begins to claim sheet drag | Partial: seamless when drag **begins** at `scrollTop === 0`; if drag starts at `scrollTop > 0`, native scroll locks `e.cancelable = false` (true single-swipe requires JS-emulated inner scrolling!) | Main-thread `touchmove` (rAF `translate3d`) | Blocks compositor scroll startup; iOS rubber-band conflicts |
| **3. Pure CSS `scroll-snap` Sheets** (e.g. `pure-web-bottom-sheet`) | Outer `overflow-y: auto; scroll-snap-type: y mandatory` viewport track + invisible snap markers (`top: var(--snap); scroll-snap-align: start`) wrapping inner scrollable content; uses native **scroll chaining** | Yes (where browser chains inner overscroll to outer snapport) | Yes (100% compositor!) | Cannot customize arbitrary spring physics/velocity dismiss; Safari scroll-chaining quirks across iOS releases |

#### Case Study: Verbatim Teardown of Vaul (`emilkowalski/vaul`)

Auditing [`src/index.tsx`](https://github.com/emilkowalski/vaul) and `src/constants.ts` in **Vaul** reveals the exact battle-tested guards required in a production React web drawer:

- **Default Constants**: `TRANSITIONS = { DURATION: 0.5, EASE: [0.32, 0.72, 0, 1] }` (matching iOS sheet cubic-bezier), `VELOCITY_THRESHOLD = 0.4` (px/ms), `CLOSE_THRESHOLD = 0.25` (25% of sheet height), `SCROLL_LOCK_TIMEOUT = 100` ms.
- **`shouldDrag(el, isDraggingInDirection)` Guards**:
  1. Returns `false` for `<SELECT>` elements and `[data-vaul-no-drag]` subtrees.
  2. Returns `false` for the first `500 ms` after opening (`openTime`) so the user can immediately scroll during the enter animation.
  3. Returns `true` immediately if the sheet is already translated (`swipeAmount > 0`).
  4. Returns `false` if `window.getSelection()?.toString().length > 0` (prevents dismissing the sheet while dragging selection handles!).
  5. **Scroll-Lock Cooldown**: If an inner container was scrolled within the last `scrollLockTimeout` (`100 ms`) while `swipeAmount === 0`, returns `false` and refreshes `lastTimeDragPrevented`—preventing jittery scroll-to-top hits from accidentally dragging the sheet.
  6. **Ancestor Walk**: Climbs `element.parentNode` checking `element.scrollHeight > element.clientHeight`; if `element.scrollTop !== 0`, updates `lastTimeDragPrevented` and returns `false` (let native scroll run!). Stops at `role="dialog"`.
  7. **Sticky Latch**: Once `shouldDrag()` returns `true` for a gesture, `isAllowedToDrag.current = true` stays latched until `pointerup`/`touchend` (with a special iOS `window.addEventListener('touchend', ..., { once: true })` reset because iOS suppresses `mouseup` after scroll cancellation).
- **Rubber-Band Overdrag**: When dragging upward past the top detent, Vaul damps travel logarithmically (`src/helpers.ts`): `dampenValue(v) = 8 * (Math.log(v + 1) - 2)`.
- **Virtual Keyboard Handling**: Listens to `window.visualViewport` resize changes to recompute drawer height when `document.activeElement` is a text input (via `usePreventScroll` adapted from Adobe React Aria).

### 19.4.2 Multi-Detent Snapping, Velocity Projection & Rubber-Band Overdrag

To pick the target detent on finger release with natural physical feel (as introduced by Apple in WWDC 2018 *"Designing Fluid Interfaces"*), project the sheet's current position $y$ forward using its release velocity $v$ (`px/s`) under exponential viscous decay with per-millisecond factor $d$ (`0.998` for `UIScrollView.DecelerationRate.normal`, `0.99` for `.fast`):

$$y_{\text{proj}} = y + \int_0^\infty v \, d^{1000 t}\, dt = y + \frac{v}{-1000 \ln d} \approx y + \frac{v}{1000} \cdot \frac{d}{1 - d}$$

For $d = 0.998$, $\frac{d}{1000(1-d)} = 0.499\text{ s}$ (so a flick at $1000\text{ px/s}$ projects $+499\text{ px}$); for $d = 0.990$, $\approx 0.099\text{ s}$ (snappier, better for sheets with tightly spaced detents).

- **Rubber-Band Overdrag Curves** (applied when displacement $x > 0$ past a hard bound of dimension $D$):
  - *Classic iOS Hyperbolic* ($c = 0.55$): $f(x, D, c) = \frac{x \cdot D \cdot c}{D + c \cdot x}$ — asymptotic to $D$, initial slope $= c$.
  - *Logarithmic* (Vaul): $f(x) = \max(0,\, 8(\ln(x + 1) - 2))$ — aggressively flattens large pulls.

```ts
/**
 * Selects the nearest detent (ascending offsets from top; largest offset = dismissed)
 * using exponential velocity projection, dismiss velocity override, and hysteresis.
 */
export function resolveSheetDetent(
  y: number,
  velocityPxPerSec: number,
  currentDetentIndex: number,
  detents: readonly number[],
  opts = { decelerationRate: 0.994, minDismissVelocity: 1200, hysteresisRatio: 0.15 },
): number {
  const lastIdx = detents.length - 1;
  // Fast downward flick directly allows dismissing or stepping down one detent
  if (velocityPxPerSec > opts.minDismissVelocity && currentDetentIndex === lastIdx - 1) {
    return lastIdx;
  }

  const projFactor = -1 / (1000 * Math.log(opts.decelerationRate));
  const yProj = y + velocityPxPerSec * projFactor;

  let bestIdx = currentDetentIndex;
  let bestDist = Infinity;
  for (let i = 0; i < detents.length; i++) {
    let dist = Math.abs(detents[i] - yProj);
    // Apply slight bias (hysteresis) favoring current detent on ambiguous slow releases
    if (i === currentDetentIndex && Math.abs(velocityPxPerSec) < 250) {
      const span = i > 0 ? detents[i] - detents[i - 1] : (detents[1] ?? 100) - detents[0];
      dist -= span * opts.hysteresisRatio;
    }
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}
```

### 19.4.3 Swipeable Carousels: Embla Carousel & Swiper.js Internals

Auditing **Embla Carousel** ([`DragHandler.ts`](https://github.com/davidjerleke/embla-carousel/blob/master/packages/embla-carousel/src/components/DragHandler.ts) and [`DragTracker.ts`](https://github.com/davidjerleke/embla-carousel/blob/master/packages/embla-carousel/src/components/DragTracker.ts)) highlights the exact engineering choices that separate a jittery slider from a fluid 120 Hz carousel:

- **Axis Locking & Multi-Touch Bailout**:
  - Registers non-passive `touchmove` (`{ passive: false }`) and immediately aborts into `up(evt)` if `evt.touches.length >= 2` (yielding to pinch-to-zoom!).
  - On the first move, checks `if (!evt.cancelable) return up(evt)` (if native vertical scrolling already started, don't fight it!), then latches `preventScroll = diffScroll > diffCross`. If cross-axis movement dominates, calls `up(evt)` to release the gesture for native page scrolling.
- **Sliding-Window Velocity Tracker (`DragTracker.ts`)**:
  - Uses `logInterval = 170 ms`: resets `startEvent` whenever `evt.timeStamp - startEvent.timeStamp > 170`.
  - On `pointerup`, marks `expired = readTime(evt) - readTime(lastEvent) > 170` (pause before lift zeroes momentum!), computes `force = diffDrag / diffTime` (`px/ms`), and requires `Math.abs(force) > 0.1` (`100 px/s`) to qualify as a flick.
- **Fast-Flick Pagination vs. Drag-Ratio Commit**:
  - Amplifies velocity via `snapForceBoost = { mouse: 300, touch: 400 }` (or `freeForceBoost = { mouse: 500, touch: 600 }` in `dragFree` mode).
  - `goToNextThreshold = clamp(50, 225, 0.20 * viewSize)` — if `|rawForce| >= goToNextThreshold`, forces advancing at least 1 slide in the flick direction even if the drag covered `< 50%` of the slide width! (Unless `skipSnaps` is enabled and the user already crossed into a new index, allowing multi-slide momentum skips.)
- **Mid-Settle Interruption**: On `down()`, immediately catches the animating track right under the user's finger: `scrollBody.useFriction(0).useDuration(0); target.set(location);`—zero jump, zero ignored tap during animation!
- **Capture-Phase Click Suppression**: Tracks `if (diffScroll > dragThreshold) preventClick = true` and registers a **capture-phase** `click` listener (`add(node, 'click', click, true)`) calling `stopPropagation()` and `preventDefault()` so ending a drag over a product link never navigates.
- **Infinite Loop Wrapping**: Repositions slide elements via CSS `translate3d` across modular loop points (`scrollLooper`) rather than cloning DOM nodes mid-drag, preserving continuous velocity and click handlers seamlessly across the seam.
- **Swiper.js Mobile Extensions**: Adds configurable `touchAngle` (default `45°` cone), `edgeSwipeDetection` / `edgeSwipeThreshold` (ignoring horizontal drags starting within ~20 px of the viewport left/right edge so iOS Safari and Android predictive back-swipe gestures work naturally!), `resistanceRatio`, and `shortSwipes` / `longSwipesRatio`.

### 19.4.4 Swipe-to-Dismiss & Swipe-to-Reveal List Rows

For mail/messaging rows (archive, delete, snooze) and toast dismissals, naive distance thresholds (`|dx| > 0.4 * width`) trigger infuriating accidental deletions when a user drags right to peek and then pushes slightly left before lifting.

**Four Production Invariants**:
1. **Fractional Commit Threshold**: Typically **30–50%** of row width for slow drags (reveal action tray at fixed tray width, e.g., `72–144 px`; dismiss at `35–50%`).
2. **Velocity Override**: A brisk flick (`|v| >= 450–600 px/s`) commits even if `|dx| < 30%`, provided `|dx|` clears a minimum intent floor (~`24 px`).
3. **Direction-Reversal Cancellation**: If the user dragged **right** (`dx > 0`) past the 40% threshold, *changed their mind*, and nudged **left** right before release (`v < -80 px/s`), you **MUST cancel** back to rest!
4. **Two-Stage Sticky Action + Full-Swipe Destructive Detent**: Pulling past `trayWidth` latches open on release; pulling past **65–75% of row width** visually expands the destructive action pill across the entire row and fires a single tactile detent (`navigator.vibrate?.(10)` on Android Chrome; *note: iOS Safari does not implement the W3C Vibration API*). Hysteresis of `~8–12 px` prevents buzzing if the user hovers right on the 70% boundary!

```ts
export type SwipeRowOutcome = 'rest' | 'reveal' | 'full_destructive';

export function resolveSwipeRow(
  dx: number,            // Negative for left-swipe reveal/delete
  vxPxPerSec: number,    // Same sign convention as dx
  rowWidth: number,
  trayWidth: number,
): SwipeRowOutcome {
  const absX = Math.abs(dx);
  const absV = Math.abs(vxPxPerSec);
  const ratio = absX / Math.max(rowWidth, 1);

  // Invariant 3: Direction reversal immediately cancels commit!
  const reversed = (dx < 0 && vxPxPerSec > 80) || (dx > 0 && vxPxPerSec < -80);
  if (reversed) return 'rest';

  // Stage 2: Full-swipe destructive threshold (typically 65–75% of row width)
  if (ratio >= 0.70 || (ratio >= 0.45 && absV >= 900)) {
    return 'full_destructive';
  }

  // Stage 1: Sticky reveal tray (fractional width OR fast flick override)
  if (absX >= trayWidth * 0.5 || ratio >= 0.35 || (absX >= 24 && absV >= 500)) {
    return 'reveal';
  }

  return 'rest';
}
```

### 19.4.5 Pull-to-Refresh Mechanics

1. **Suppress Native Browser PTR First**: Apply **`overscroll-behavior-y: contain`** (or `none`) on the scroll container / `body` so Chrome Android's and Safari's built-in page reload spinner doesn't double-fire alongside your custom indicator.
2. **Activation Distance**: **60–80 CSS px / dp** of *visual* displacement (e.g., Android's classic `SwipeRefreshLayout` targets `64 dp`), requiring `~120–160 px` of raw finger travel after resistance.
3. **Progressive Resistance Curve**: Never pull 1:1 linearly. Common smooth monotonic curves:
   - *Hyperbolic asymptote*: $y_{\text{vis}} = y_{\max} \left(1 - \frac{1}{1 + y_{\text{raw}} / k}\right)$ (e.g., $y_{\max} = 140\text{ px}, k = 120\text{ px}$).
   - *Power-law*: $y_{\text{vis}} = \min(y_{\max},\; c \cdot y_{\text{raw}}^{p})$ with $p \in [0.55, 0.75]$.
4. **Spinner Progress Coupling**: Drive indicator arc sweep, rotation, and scale continuously from $p = \operatorname{clamp}(y_{\text{vis}} / y_{\text{trigger}}, 0, 1)$, firing a single haptic pulse when crossing $p = 1.0$ (with hysteresis downward at `0.92`).
5. **Settle Height**: On release with $y_{\text{vis}} \ge y_{\text{trigger}}$, animate smoothly back to a fixed **refresh resting height** (typically `48–64 px`) while the spinner loops; animate to `0 px` once the fetch resolves.
6. **Rebound Disambiguation**: Only arm PTR when `touchstart` began with **`scrollTop <= 0`** (not when an upward scroll fling bounces off the top edge!).

### 19.4.6 Drag-to-Reorder in Scrollable Lists

Two distinct activation patterns trade discoverability against vertical-scroll interference:

| Pattern | Activation Trigger | `touch-action` | Scroll Conflict | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **Long-Press Anywhere on Row** | Hold **`250–500 ms`** (300 ms sweet spot) while travel **`<= 5–8 CSS px`**; if finger moves beyond slop before timer fires, abort drag and let native scroll win | `pan-y` initially (note: non-passive `touchmove` `preventDefault()` required once timer fires!) | Zero during quick scroll; requires haptic/elevation feedback on arm | Kanban cards, photo grids, dense mobile lists without handles |
| **Dedicated Drag Handle** (`≡` grip icon) | **Immediate (`0 ms`)** on `pointerdown` (or tiny 3 px slop) | **`touch-action: none`** directly on the handle element (minimum `44×44` or WCAG 2.2 `24×24 CSS px` target!) | Zero — touching elsewhere scrolls natively at 120 Hz | Settings lists, playlists, queue reordering |

- **Edge Auto-Scroll Zone**: When the dragged item's pointer enters the top or bottom **`48–80 CSS px`** of its scroll container, run a `requestAnimationFrame` loop advancing `scrollTop` by a smooth **quadratic acceleration curve**:
  $$u = \operatorname{clamp}\!\left(\frac{Z - d_{\text{edge}}}{Z},\; 0,\; 1\right), \qquad v_{\text{scroll}} = v_{\max} \cdot u^2 \cdot \Delta t$$
  (typical $v_{\max} \approx 600\text{–}1000\text{ px/s}$). On every frame that `scrollTop` changes, re-run hit-testing/slot swapping even if the user's finger is completely stationary!
- **Accessibility Requirement (WCAG 2.2 SC 2.5.7 *Dragging Movements*, Level AA)**: Every drag-to-reorder list *must* also provide a **single-pointer, non-dragging alternative** (e.g., "Move Up" / "Move Down" buttons or an action menu, plus keyboard Space/Arrow reordering with `aria-live` announcements).

---

## 19.5 Mobile Web Games, Virtual Joysticks & WebXR Spatial Touch Handoff

### 19.5.1 Multi-Pointer Input Mapping Keyed by `pointerId`

Action games routinely require simultaneous thumbstick steering, camera look, and chorded button presses (e.g., *Move + Jump + Shoot*). Two fatal bugs plague amateur web games:

1. **Keying off `event.isPrimary`**: Per [W3C Pointer Events Section 3.1.2](https://www.w3.org/TR/pointerevents/), `isPrimary` is `true` *only* for the first active finger of each `pointerType`. **If finger 1 lifts while finger 2 stays on screen, there are ZERO primary touch pointers** (`isPrimary === false` for finger 2 until all touches clear!).
2. **Keying off array indices** (`TouchList[0]`, `TouchList[1]` or Android `MotionEvent` pointer indices): When finger 0 lifts, finger 1 shifts down to index 0, silently teleporting the joystick to the fire button!

**Rule**: Store active pointers strictly in a **`Map<number, ActiveControl>` keyed by `event.pointerId`** (or `touch.identifier` under Touch Events). Always clean up on **both** `pointerup` and `pointercancel` (plus `window` `blur` / `visibilitychange` to prevent "stuck joystick" bugs when an incoming notification interrupts a game!).

### 19.5.2 Floating Virtual Joystick & Split Hit-Zone Architecture

Fixed bottom-left thumbsticks fail across phone widths and thumb lengths. **Floating joysticks** place the stick origin wherever the player's left thumb lands inside the left half of the viewport (`clientX < width * 0.5`), optionally implementing a **dynamic leash** (dragging the anchor slightly forward when `dist > maxRadius` so reversing direction always responds instantly without traversing huge dead travel!):

```ts
export interface StickOutput {
  x: number; // [-1, 1]
  y: number; // [-1, 1]
  magnitude: number; // [0, 1] after scaled radial dead zone
  angle: number; // radians
}

export function applyScaledRadialDeadZone(
  dx: number,
  dy: number,
  maxRadius: number,
  deadZone = 0.2,
  responseExponent = 1.0, // 1.0 linear; 1.5–2.2 for precision aim
): StickOutput {
  const nx = dx / maxRadius;
  const ny = dy / maxRadius;
  const rawMag = Math.hypot(nx, ny);

  if (rawMag <= deadZone) {
    return { x: 0, y: 0, magnitude: 0, angle: 0 };
  }

  const clampedMag = Math.min(rawMag, 1);
  // Rescale [deadZone, 1] -> [0, 1] smoothly with zero jump at boundary
  const scaled = (clampedMag - deadZone) / (1 - deadZone);
  const curved = responseExponent === 1 ? scaled : Math.pow(scaled, responseExponent);

  const ux = nx / rawMag;
  const uy = ny / rawMag;
  return {
    x: ux * curved,
    y: uy * curved,
    magnitude: curved,
    angle: Math.atan2(uy, ux),
  };
}
```

### 19.5.3 Dead Zone Geometries: Axial vs. Radial vs. Scaled Radial

As popularized by Josh Sutphin (*"Doing Thumbstick Dead Zones Right"*, [Game Developer, April 16, 2013](https://www.gamedeveloper.com/business/doing-thumbstick-dead-zones-right)), choosing the right dead-zone shape defines aiming feel:

| Geometry | Formula (on normalized $\|\mathbf{v}\| \le 1$, threshold $d$) | Boundary Continuity | Diagonal Behavior | Ideal Genre |
| :--- | :--- | :---: | :--- | :--- |
| **Axial (Cross)** | Zero $x$ if $\|x\| < d$; zero $y$ if $\|y\| < d$ | Discontinuous jump $0 \to d$ | **Snaps diagonals to cardinals** (creates dead cross bands!) | 4-way grid / retro tile movement (Pac-Man, Bomberman) |
| **Unscaled Radial** | If $m = \|\mathbf{v}\| < d \to \mathbf{0}$; else $\mathbf{v}$ | **Discontinuous jump $0 \to d$** ("aim kick" on tiny nudges) | Smooth 360° angles | Twin-stick shooters where only *direction* matters |
| **Scaled Radial** *(Recommended default)* | If $m < d \to \mathbf{0}$; else $\frac{\mathbf{v}}{m} \cdot \frac{\min(m,1) - d}{1 - d}$ | **$C^0$ continuous ($0$ right at boundary $d$!)** | Smooth 360° angles + full `[0, 1]` dynamic range | Action RPGs, stealth movement, analog camera aiming |
| **Bowtie Hybrid** | Scaled radial + axial dead zone proportional to orthogonal magnitude | Continuous | Gently stabilizes near-horizontal/vertical sweeps | Polished FPS sniper / horizon sweeps |

#### Worked Numerical Comparison ($d = 0.25$)

| Raw Normalized Input $(x, y)$ | Raw Length $m$ | Axial Output | Unscaled Radial Output | Scaled Radial Output ($m' = \frac{m - 0.25}{0.75}$) |
| :--- | :---: | :--- | :--- | :--- |
| `(0.20, 0.20)` *(gentle diagonal)* | `0.283` | `(0, 0)` *(dropped!)* | `(0.200, 0.200)` *(jumps to 0.283!)* | **`(0.031, 0.031)`** *(smooth len `0.044`)* |
| `(0.30, 0.10)` *(shallow right-down)* | `0.316` | `(0.300, 0)` *(snapped flat!)* | `(0.300, 0.100)` *(len `0.316`)* | **`(0.084, 0.028)`** *(smooth len `0.088`)* |
| `(0.24, 0.00)` *(inside dead zone)* | `0.240` | `(0, 0)` | `(0, 0)` | **`(0, 0)`** |

### 19.5.4 Down-Event Immediate Response & WCAG 2.2 SC 2.5.2

For **standard UI controls**, **WCAG 2.2 Success Criterion 2.5.2 *Pointer Cancellation* (Level A)** ([W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/)) mandates that single-pointer actions satisfy at least one of four mechanisms to protect users with tremors or accidental touches:
1. **No Down-Event**: The down-event is not used to execute any part of the function (trigger on `pointerup` / `click`).
2. **Abort or Undo**: Completion happens on the up-event with a mechanism to abort before release (dragging pointer off button) or undo afterward.
3. **Up Reversal**: The up-event reverses any outcome of the preceding down-event (e.g., press-and-hold preview popup).
4. **Essential**: Completing the function on the down-event is *essential* to the activity.

**Real-time action games, rhythm games, fire/jump buttons, virtual piano keys, and freehand drawing brushes** fall squarely under the **`Essential`** exception—waiting for `pointerup` adds **60–150 ms** of dwell latency (the duration of a finger tap!), making music timing and platformer jumps unplayable. Conversely, **in-game pause/quit/purchase menus** are *not* essential down-event actions and must still fire on `pointerup`/`click`!

### 19.5.5 WebXR & Spatial Touch Handoff

In handheld mobile AR and spatial computing headsets governed by the **W3C WebXR Device API** ([TR/webxr, Nov 2026](https://www.w3.org/TR/webxr/)), 2D touch events evolve into **transient 3D ray inputs**:

- **Handheld AR (`targetRayMode: "screen"`)**: Touching the phone glass during an `immersive-ar` session spawns a transient `XRInputSource` whose `targetRaySpace` projects from the touch pixel through the camera projection matrix into 3D world space, accompanied by `selectstart` → `select` → `selectend` session events (and 2-finger screen pinch/twist maps to two concurrent transient `screen` input sources, letting apps scale/rotate anchored 3D models!).
- **Headset Eye-Gaze + Indirect Pinch (`targetRayMode: "transient-pointer"`)**: On spatial headsets (e.g., Apple Vision Pro), privacy constraints prevent exposing raw continuous eye-gaze coordinates before interaction. Only when the user pinches thumb and forefinger together does the UA emit a transient `XRInputSource` with `targetRayMode: "transient-pointer"` and the ray at pinch onset!
- **DOM Overlay Arbitration (`beforexrselect`)**: When rendering 2D HTML HUD buttons over an `immersive-ar` session (`dom-overlay` feature), tapping a DOM button fires *both* DOM pointer events and an XR `select` ray into the 3D scene unless the DOM overlay element listens for **`beforexrselect`** and calls `event.preventDefault()`.
- **Spatial Pinch Stability Bubbles**: Mirrors 2D touch slop in 3D space—establishing a small invisible spatial tolerance radius around the initial hand-orientation-adjusted pinch centroid so minor hand tremors register as a **tap** instead of accidentally dragging a floating 3D window (still an active area of spatial input patenting in late 2026).

---

## 19.6 Historical Evolution of Touch Interfaces, Key Patents & Web Standards (1965–2026)

### 19.6.1 Master Chronological Timeline

| Year / Date | Milestone | Creator / Organization | Primary Technical Significance |
| :--- | :--- | :--- | :--- |
| **Oct 1965** | First capacitive touchscreen paper (*Electronics Letters*) | **E. A. Johnson** (Royal Radar Establishment, Malvern, UK) | Finger-driven capacitive copper-wire touch display for air traffic control |
| **1971–1973** | Resistive touch & transparent capacitive touch | **G. Samuel Hurst** (Kentucky) / **F. Beck & B. Stumpe** (CERN) | Early resistive touch (Hurst); transparent capacitive panel for CERN accelerator control room (CERN 73-06, 1973) |
| **1982** | *A Flexible Machine Interface* (M.A.Sc. thesis) | **Nimish Mehta** (University of Toronto, sup. K. C. Smith) | First documented **multi-touch** HCI input device (frosted glass panel + camera optical blob tracking) |
| **1983 / 1985** | *Artificial Reality* / **Videoplace** (CHI '85) | **Myron Krueger** | Unencumbered camera silhouette hand tracking; demonstrated the **pinch gesture** for scaling/manipulation |
| **1984** | Transparent capacitive multi-touch overlay | **Bob Boie** (Bell Labs) | First transparent capacitive multi-touch sensor grid overlaid directly on a CRT display |
| **Nov 1991** | **DigitalDesk** (ACM UIST '91) | **Pierre Wellner** (Rank Xerox EuroPARC, Cambridge, UK) | Overhead projector + camera blending physical paper and bare-finger tactile multi-touch (extended CACM Jul 1993) |
| **1998–1999** | **FingerWorks** founded; Westerman PhD dissertation | **Wayne Westerman & John Elias** (Univ. of Delaware) | *"Hand Tracking, Finger Identification, and Chordic Manipulation on a Multi-Touch Surface"* (1999); RSI-inspired TouchStream & iGesture Pad |
| **Early 2005** | Apple acquires **FingerWorks** | **Apple Computer, Inc.** | Acquired patents, IP, and hired Westerman & Elias (FingerWorks closed June 2005); foundation of iPhone multi-touch |
| **Oct 2005 / Feb 2006** | **FTIR Multi-Touch** (UIST '05 & viral TED talk) | **Jeff Han** (New York University) | Low-cost optical *Frustrated Total Internal Reflection* multi-touch wall; sparked global public awareness (Perceptive Pixel) |
| **Jun 29, 2007** | **iPhone OS 1.0** release | **Apple Inc.** | Brought projected-capacitive multi-touch (pinch-to-zoom, inertial scroll, rubber-band bounce) to mass consumers |
| **Jul 11, 2008** | **iPhone OS 2.0** Safari Touch & Gesture Events | **Apple Inc. (WebKit)** | Introduced `touchstart`/`touchmove`/`touchend`/`touchcancel` and proprietary `gesturestart`/`gesturechange`/`gestureend` |
| **Sep 23, 2008** | **Android 1.0** (API level 1, HTC Dream / T-Mobile G1) | **Google / Open Handset Alliance** | Introduced `GestureDetector` and `VelocityTracker` (single-touch `MotionEvent`) |
| **Dec 23, 2008** | **US 7,469,381 B2** granted ("rubber-banding") | **Bas Ording / Apple Inc.** | Edge bounce-back scrolling patent; drove Android's overscroll "glow" workaround |
| **Jan 20, 2009** | **US 7,479,949 B2** granted ("Steve Jobs patent") | **Steven P. Jobs et al. (25 inventors) / Apple Inc.** | Multi-touch heuristics (1D scroll vs. 2D translation vs. swipe) |
| **Oct 26, 2009** | **Android 2.0 Eclair** (API level 5) | **Google** | Added multi-touch `MotionEvent` (`ACTION_POINTER_DOWN`, `ACTION_POINTER_UP`, `getPointerId()`) |
| **May 20, 2010** | **Android 2.2 Froyo** (API level 8) | **Google** | Added `ScaleGestureDetector` and `ACTION_POINTER_INDEX_MASK` |
| **Nov 30, 2010** | **US 7,844,915 B2** granted ("scroll vs. pinch API") | **Andrew Platzer & Scott Herz / Apple Inc.** | 1-finger scroll vs. 2+-finger scale gesture API distinction |
| **Apr 2011 – Aug 2012** | *Apple Inc. v. Samsung* (N.D. Cal. `5:11-cv-01846`) | **Apple vs. Samsung** | Landmark Aug 24, 2012 jury verdict (>\$1B initial award) over `'381`, `'915`, `'163` + design patents |
| **Sep 7, 2012** | **IE10 `MSPointerEvent`** & W3C Member Submission | **Microsoft Corporation** | Unified mouse/touch/pen event model + declarative `touch-action`; chartered W3C Pointer Events WG (FPWD Dec 11, 2012) |
| **Oct 10, 2013** | **W3C Touch Events (L1) Recommendation** | **W3C Web Events WG** | Standardized iOS-originated `TouchEvent` model (Touch Events L2 CG Final Report later published Jul 4, 2024) |
| **Feb 24, 2015** | **W3C Pointer Events Level 1 REC** | **W3C Pointer Events WG** | First formal W3C standard for unified pointer events (initially shipped in IE/Edge) |
| **Jan 2017** | **Chrome 56** passive touch-listener default | **Google Chrome** | Root `touchstart`/`touchmove` (`window`, `document`, `body`) default to `{ passive: true }`; cut top 1% scroll latency ~38% |
| **Apr 4, 2019** | **W3C Pointer Events Level 2 REC** | **W3C Pointer Events WG** | Adopted across Blink/Gecko/Edge; clarified `touch-action`, pen properties, implicit capture |
| **Sep 19, 2019** | **Safari 13** (iOS/iPadOS/macOS) | **Apple WebKit** | Shipped **Pointer Events**, **Visual Viewport API**, and universal accelerated 1-finger overflow scrolling |
| **Oct 5, 2023** | **W3C WCAG 2.2 Recommendation** | **W3C AG WG** | Added SC 2.5.7 *Dragging Movements* (AA) & SC 2.5.8 *Target Size (Minimum)* (24×24 CSS px, AA) |
| **Jun 30, 2026** | **W3C Pointer Events Level 3 REC** | **W3C Pointer Events WG** | Superseded L2; added `altitudeAngle`, `azimuthAngle`, `pointerrawupdate`, `getCoalescedEvents()`, `getPredictedEvents()` |
| **Oct 8, 2026** | **W3C Pointer Events Level 4 Working Draft** | **W3C Pointer Events WG** | Merged Mouse & Wheel Events; added `persistentDeviceId` & directional `touch-action: pan-left \| pan-right \| pan-up \| pan-down` |

### 19.6.2 Hardware & Academic Pioneers (1965–2006)

- **E. A. Johnson (1965)**: Working at the Royal Radar Establishment in Malvern, UK, Johnson published *"Touch display—a novel input/output device for computers"* in *Electronics Letters* (Vol. 1, Oct 1965, [doi:10.1049/el:19650200](https://digital-library.theiet.org/doi/10.1049/el%3A19650200)), followed by a 1967 ergonomics paper (*"Touch Displays: A Programmed Man-Machine Interface"*). Designed for UK air traffic control, the CRT overlay used copper wires whose capacitance shifted when touched by an operator's bare finger—establishing the capacitive sensing principle still used in every modern smartphone.
- **Nimish Mehta (1982)**: In his M.A.Sc. thesis *A Flexible Machine Interface* at the University of Toronto (supervised by Prof. K. C. Smith; cataloged by Bill Buxton in [*Multi-Touch Systems that I Have Known and Loved*](http://www.billbuxton.com/multitouchOverview.html)), Mehta built the first documented multi-touch human-computer input surface: a frosted-glass panel mounted over a translucent filter and side-lit by a fluorescent lamp, viewed from behind by a video camera. Pressing fingers darkened local spots proportionally to contact pressure, enabling arbitrary simultaneous multi-point drawing.
- **Myron Krueger (1983 / 1985)**: In *Artificial Reality* (1983) and his CHI '85 Videoplace paper (with Gionfriddo & Hinrichsen), Krueger tracked unencumbered human hand silhouettes via video cameras across tabletop and wall formats—pioneering bare-hand direct manipulation, including the **pinch gesture** to grasp, resize, and stretch graphics more than two decades before the iPhone.
- **Bob Boie (1984)**: At Bell Labs, Boie developed the first **transparent capacitive multi-touch overlay** directly on top of a CRT display—avoiding bulky rear cameras by scanning an array of thin capacitive electrodes to report arbitrary concurrent touch coordinates and contact area/pressure.
- **Pierre Wellner (1991)**: At Rank Xerox EuroPARC in Cambridge, UK, Wellner debuted *The DigitalDesk Calculator: Tactile Manipulation on a Desk Top Display* (ACM UIST '91, Nov 11–13, 1991; expanded in *Communications of the ACM*, Vol. 36, No. 7, Jul 1993, [wellner93.pdf](https://www.cl.cam.ac.uk/~pr10/iui/wellner93.pdf)). Combining an overhead projector and video cameras, DigitalDesk tracked bare fingers and pens to bridge physical paper sheets with projected digital controls—an ancestor of both tabletop multi-touch and spatial projection AR.
- **Wayne Westerman & John Elias — FingerWorks (1998–2005)**: Suffering from repetitive strain injury (RSI) during his doctoral studies at the University of Delaware, Westerman published his landmark 1999 PhD dissertation, [*"Hand Tracking, Finger Identification, and Chordic Manipulation on a Multi-Touch Surface"*](https://resenv.media.mit.edu/classarchive/MAS965/readings/Fingerwork.pdf). With advisor Prof. John Elias, he co-founded **FingerWorks** in 1998, shipping zero-force capacitive multi-touch peripherals (*TouchStream* keyboard, *iGesture Pad*) supporting chorded scrolling, zooming, rotating, and palm resting. **Apple acquired FingerWorks' assets, patents, and both founders in early 2005** (FingerWorks formally ceased operations in June 2005), embedding their capacitive tracking and gesture vocabulary directly into the 2007 iPhone and subsequent MacBook trackpads.
- **Jeff Han (2005–2006)**: At NYU, Han presented *"Low-Cost Multi-Touch Sensing through Frustrated Total Internal Reflection"* at ACM UIST 2005—flooding an acrylic sheet edge-on with infrared LEDs so touching fingers *frustrated* total internal reflection and scattered bright IR blobs to a rear camera. His standing-ovation **February 2006 TED talk** transformed multi-touch from an obscure HCI subfield into a household spectacle overnight.

### 19.6.3 The Smartphone Era: iPhone OS & Android Input Architectures (2007–2010)

- **iPhone OS 1.0 (June 29, 2007)** lacked third-party native SDKs, making Mobile Safari the first extensibility target—initially exposing only single-finger simulated mouse events (`mousedown`/`mouseup`/`click`, delayed by ~300 ms to disambiguate double-tap-to-zoom!).
- **iPhone OS 2.0 (July 11, 2008)** introduced the native App Store **and** added **DOM Touch Events** (`touchstart`, `touchmove`, `touchend`, `touchcancel` with `touches`, `targetTouches`, `changedTouches`) plus **proprietary WebKit Gesture Events** (`gesturestart`, `gesturechange`, `gestureend` exposing precomputed `scale` and `rotation`; see [Apple `GestureEvent` docs](https://developer.apple.com/documentation/webkitjs/gestureevent)). That pragmatic event design—where calling `preventDefault()` synchronously on `touchstart`/`touchmove` aborted scrolling—shaped mobile web performance bottlenecks for the next decade!
- **Android 1.0 (September 23, 2008, API level 1)** shipped `android.view.GestureDetector` and `android.view.VelocityTracker` for single-touch screens. **Android 2.0 Eclair (October 26, 2009, API level 5)** introduced multi-touch support into `MotionEvent` (`ACTION_POINTER_DOWN`, `ACTION_POINTER_UP`, stable `getPointerId(index)` vs. fluctuating `pointerIndex`, plus `getHistoricalX`/`getHistoricalY` batching). **Android 2.2 Froyo (May 20, 2010, API level 8)** added `android.view.ScaleGestureDetector` for standardized pinch-to-zoom recognition.

### 19.6.4 Landmark Touch Patent Litigation & Reexaminations

The "Smartphone Patent Wars" (*Apple Inc. v. Samsung Electronics Co.*, N.D. Cal. Case `5:11-cv-01846`, filed April 2011; first jury verdict August 24, 2012 awarding over USD 1 billion, later appealed in *786 F.3d 983* [Fed. Cir. May 18, 2015](https://www.bitlaw.com/source/cases/patent/Apple_v_Samsung_Fed_Cir.html) and *580 U.S. 53* [SCOTUS Dec. 6, 2016] on design-patent damages, concluding in a June 2018 settlement) directly shaped everyday gesture UX—even dictating why Android used a glowing edge instead of rubber-band overscroll for years!

| Patent No. | Official Title & Colloquial Name | Inventors | Filed / Granted | Key Technical Scope (Asserted Claim) | Prior Art Cited & USPTO / Appellate Reexam Outcome |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **US 7,469,381 B2** | *List scrolling and document translation, scaling, and rotation on a touch-screen display* (**"Rubber-banding / bounce-back"**) | Bas Ording (sole named inventor) | Filed: Dec 14, 2007 *(priority Jan 7, 2007)*<br>Granted: Dec 23, 2008 | Translating a document past its edge while a finger drags to reveal an area beyond the edge, then snapping back in the opposite direction upon lift (**Claim 19**). | Ex parte reexam tentatively rejected claims (Oct 2012) citing AOL / Luigi Lira (`WO 03/081458`, Oct 2003) & *LaunchTile*/*XNAV*; final office action rejected claims including Claim 19 (Apr 2013); Apple cancelled most claims to narrow/defend Claim 19. Infringement affirmed at trial/CAFC (2015); directly drove Samsung/Android's **blue edge-glow overscroll** workaround! |
| **US 7,844,915 B2** | *Application programming interfaces for scrolling operations* (**"Pinch-to-zoom / scroll vs. scale API"**) | Andrew Platzer, Scott Herz | Filed: Jan 7, 2007<br>Granted: Nov 30, 2010 | Creating an event object from touch input and distinguishing **1 input point** (invoking a scroll call) from **2+ input points** (invoking a gesture/scaling call) (**Claim 8**). | **Does not patent the pinch gesture per se**, but the single-vs-multi-touch event dispatch API! Ex parte reexam `90/012,332` rejected **all 21 claims** (Jul 26, 2013) over Hillis/Ferren (`US 7,724,242`, filed Nov 23, 2005) & Seiko Epson (`JP 2000-163031`, filed Nov 25, 1998); PTAB affirmed (Dec 2014); CAFC affirmed rejection (Apr 2017); claims ultimately cancelled. Samsung sought ~USD 145.9M restitution prior to the Jun 2018 settlement. |
| **US 7,479,949 B2** | *Touch screen device, method, and graphical user interface for determining commands by applying heuristics* (**"Steve Jobs patent"**) | Steven P. Jobs + 24 co-inventors *(25 total, incl. Scott Forstall, Greg Christie, Bas Ording, Imran Chaudhri)* | Filed: Apr 11, 2008 *(2006/2007 priority)*<br>Granted: Jan 20, 2009 | Applying heuristics to finger contacts to distinguish **1D vertical scroll**, **2D screen translation**, and **next-item transition** swipes. | Asserted against HTC, Motorola Mobility, and at the US ITC against Samsung (Aug 2013 exclusion order on legacy models). Ex parte reexam tentatively rejected all 20 claims (Dec 2012), but the USPTO **reaffirmed all 20 claims in October 2013**. Anticipated expiration: Sep 2027. |

*(Note: A third utility patent in the 2012 N.D. Cal. verdict alongside `'381` and `'915` was **US 7,864,163 B2**, covering "tap-to-zoom" centering of structured webpage blocks on double-tap.)*

### 19.6.5 Evolution of Web Touch & Pointer Standards (2008–2026)

1. **The Fragmentation Years (2008–2012)**: Mobile WebKit/Android adopted Apple's `TouchEvent`s, forcing web libraries (like Hammer.js v1) to maintain separate codepaths for `mouse*`, `touch*`, and later Microsoft's prefixed `MSPointer*`. Because `TouchEvent` required checking whether JavaScript called `preventDefault()` on `touchstart`/`touchmove` before scrolling could begin, a sluggish main thread stalled touch scrolling for hundreds of milliseconds.
2. **Microsoft's Pointer Events Submission (September 7, 2012)**: Shipping `MSPointerEvent` and `-ms-touch-action` in **Internet Explorer 10** (Windows 8), Microsoft submitted the [Pointer Events specification to W3C](https://www.w3.org/submissions/2012/03/) with two decisive architectural breakthroughs: (a) a single hardware-agnostic `PointerEvent` stream (`mouse`, `touch`, `pen`) keyed by `pointerId`, and (b) **decoupling scroll suppression from `preventDefault()`** via declarative CSS `touch-action` evaluated at `pointerdown`. W3C published the First Public Working Draft on December 11, 2012.
3. **W3C Touch Events L1 REC (October 10, 2013)**: Standardized the legacy iOS/Android `TouchEvent` model ([TR/touch-events](https://www.w3.org/TR/touch-events/)). Further extensions (like `rotationAngle`, `force`, `altitudeAngle`, `composed` events) lived in the non-standards-track Touch Events Community Group ([Level 2 CG Final Report, July 4, 2024](https://www.w3.org/community/reports/touchevents/CG-FINAL-touch-events-20240704/)).
4. **Pointer Events Level 1 REC (February 24, 2015)**: Reached W3C Recommendation ([TR/2015/REC-pointerevents-20150224](https://www.w3.org/TR/2015/REC-pointerevents-20150224/)), though initially shipped broadly only by IE and Edge while Chrome and Safari hesitated.
5. **Chrome 56 Passive Touch-Listener Intervention (January 2017)**: Measuring that ~80% of root-level `touchstart`/`touchmove` listeners (`window`, `document`, `body`) were conceptually passive, Chrome 56 flipped them to `{ passive: true }` by default ([Chrome Developers Blog, Jan 10, 2017](https://developer.chrome.com/blog/scrolling-intervention)), slashing top-1% touch scroll startup latency on Android from **>400 ms to ~250 ms (~38% reduction)**. Safari and Firefox later adopted the same intervention; Chrome 73 (Feb 2019) extended it to `wheel` and `mousewheel`.
6. **Universal Interoperability — Pointer Events L2 REC & Safari 13 (2019)**: W3C published **Pointer Events Level 2 REC** on **April 4, 2019** ([TR/pointerevents2](https://www.w3.org/TR/pointerevents2/)). On **September 19, 2019**, **Safari 13** (iOS 13, iPadOS 13, macOS) shipped full **Pointer Events** support alongside the **Visual Viewport API** and universal accelerated 1-finger scrolling ([Apple Safari 13 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-13-release-notes); [WebKit Blog](https://webkit.org/blog/9674/new-webkit-features-in-safari-13/)), joining Chrome 55+, Edge 12+, and Firefox 59+ (Android 79+).
7. **Accessibility Codification — WCAG 2.2 REC (October 5, 2023)**: Building on WCAG 2.1 (June 5, 2018: SC 2.5.1 *Pointer Gestures*, SC 2.5.2 *Pointer Cancellation*), **WCAG 2.2** ([TR/WCAG22](https://www.w3.org/TR/WCAG22/), addendum Dec 12, 2024) added **SC 2.5.7 *Dragging Movements* (AA)** (requiring single-pointer non-dragging alternatives) and **SC 2.5.8 *Target Size (Minimum)* (AA, 24×24 CSS px)**.
8. **Precision Stylus & Low-Latency — Pointer Events Level 3 REC (June 30, 2026)**: Superseding Level 2, [Pointer Events Level 3](https://www.w3.org/TR/pointerevents3/) reached W3C Recommendation ([W3C News, June 30, 2026](https://www.w3.org/news/2026/pointer-events-level-3-is-now-a-w3c-recommendation/)), formally standardizing spherical stylus angles (`altitudeAngle`, `azimuthAngle` plus bidirectional conversion algorithms with `tiltX`/`tiltY`), `pointerrawupdate`, `getCoalescedEvents()`, and `getPredictedEvents()`.
9. **Unified Input Horizon — Pointer Events Level 4 Working Draft (October 8, 2026)**: The active Recommendation-track draft ([WD-pointerevents4-20261008](https://www.w3.org/TR/pointerevents/), edited by Patrick H. Lauke and Robert Flack) consolidates **Mouse Events and Wheel Events** (previously in UI Events) into one unified specification, introduces **`persistentDeviceId`** (session-scoped, anti-fingerprinting hardware identifier for multi-pen collaborative apps), and standardizes directional `touch-action` tokens (`pan-left`, `pan-right`, `pan-up`, `pan-down`).

---

## 19.7 Authoritative References & Primary Sources

### W3C & WHATWG Specifications
- W3C Touch Events (Level 1) Recommendation (10 Oct 2013): https://www.w3.org/TR/touch-events/
- W3C Touch Events Level 2 Community Group Final Report (4 Jul 2024): https://www.w3.org/community/reports/touchevents/CG-FINAL-touch-events-20240704/
- Microsoft Pointer Events Member Submission to W3C (7 Sep 2012): https://www.w3.org/submissions/2012/03/
- W3C Pointer Events Level 1 Recommendation (24 Feb 2015): https://www.w3.org/TR/2015/REC-pointerevents-20150224/
- W3C Pointer Events Level 2 Recommendation (4 Apr 2019, superseded 30 Jun 2026): https://www.w3.org/TR/pointerevents2/
- W3C Pointer Events Level 3 Recommendation (30 Jun 2026): https://www.w3.org/TR/pointerevents3/ and announcement https://www.w3.org/news/2026/pointer-events-level-3-is-now-a-w3c-recommendation/
- W3C Pointer Events Level 4 Working Draft (8 Oct 2026): https://www.w3.org/TR/pointerevents/
- W3C WCAG 2.2 Recommendation (5 Oct 2023, updated 12 Dec 2024): https://www.w3.org/TR/WCAG22/
- W3C WebXR Device API (9 Nov 2026): https://www.w3.org/TR/webxr/
- WHATWG HTML Standard — The `canvas` element (`desynchronized`): https://html.spec.whatwg.org/multipage/canvas.html
- WICG Ink Enhancement (`navigator.ink`): https://github.com/WICG/ink-enhancement

### Browser, Platform & API Documentation
- MDN Ink API & `DelegatedInkTrailPresenter.updateInkTrailStartPoint()`: https://developer.mozilla.org/en-US/docs/Web/API/Ink_API and https://developer.mozilla.org/en-US/docs/Web/API/DelegatedInkTrailPresenter/updateInkTrailStartPoint
- Chrome Developers — Low-latency rendering with `desynchronized` (May 2019): https://developer.chrome.com/blog/desynchronized
- Web Features Explorer — Desynchronized 2D canvas compatibility: https://web-platform-dx.github.io/web-features-explorer/features/canvas-2d-desynchronized/
- Chrome Developers — Making touch scrolling fast by default (Chrome 56, Jan 2017): https://developer.chrome.com/blog/scrolling-intervention
- Chrome Developers — Making wheel scrolling fast by default (Chrome 73, Feb 2019): https://developer.chrome.com/blog/scrolling-intervention-2
- Apple Safari 13 Release Notes (19 Sep 2019): https://developer.apple.com/documentation/safari-release-notes/safari-13-release-notes
- WebKit Blog — New WebKit Features in Safari 13: https://webkit.org/blog/9674/new-webkit-features-in-safari-13/
- Apple WebKit JS `GestureEvent`: https://developer.apple.com/documentation/webkitjs/gestureevent
- Apple `UISheetPresentationController` (iOS 15+): https://developer.apple.com/documentation/uikit/uisheetpresentationcontroller
- Android `NestedScrollingParent3`: https://developer.android.com/reference/androidx/core/view/NestedScrollingParent3
- Android `ScaleGestureDetector` (API level 8): https://developer.android.com/reference/android/view/ScaleGestureDetector
- MDN `VisualViewport` API: https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport
- Mozilla Gecko `AccessibleCaret` Source Docs: https://firefox-source-docs.mozilla.org/layout/AccessibleCaret.html

### Production Open-Source Repositories Audited
- MapLibre GL JS handlers (`two_fingers_touch.ts`, `tap_drag_zoom.ts`, `tap_zoom.ts`, `tap_recognizer.ts`, `touch_pan.ts`, `cooperative_gestures.ts`, `create_map_handlers.ts`, `handler_inertia.ts`): https://github.com/maplibre/maplibre-gl-js/blob/main/src/ui/handler/create_map_handlers.ts
- MapLibre GL JS remaining-finger inertia reset issue (#8809, Oct 2026): https://github.com/maplibre/maplibre-gl-js/issues/8809
- ProseMirror `prosemirror-view/src/input.ts`: https://github.com/ProseMirror/prosemirror-view/blob/master/src/input.ts
- ProseMirror Android `contentEditable` notes: https://discuss.prosemirror.net/t/contenteditable-on-android-is-the-absolute-worst/3810
- CodeMirror 6 `codemirror/view/src/input.ts`: https://github.com/codemirror/view
- Excalidraw Pen Mode / Palm Rejection (#4202): https://github.com/excalidraw/excalidraw/issues/4202
- `perfect-freehand` (`getStrokePoints.ts`): https://github.com/steveruizok/perfect-freehand
- Vaul Bottom Sheet (`src/index.tsx`, `src/constants.ts`, `src/helpers.ts`): https://github.com/emilkowalski/vaul
- Pure CSS Scroll-Snap Bottom Sheet (`pure-web-bottom-sheet`): https://github.com/viliket/pure-web-bottom-sheet and https://viliket.github.io/posts/native-like-bottom-sheets-on-the-web/
- Embla Carousel (`DragHandler.ts`, `DragTracker.ts`): https://github.com/davidjerleke/embla-carousel
- Dan Cătălin Burzo — *Pinch me, I'm zooming: gestures in the DOM*: https://danburzo.ro/dom-gestures/
- Josh Sutphin — *Doing Thumbstick Dead Zones Right* (Game Developer, Apr 2013): https://www.gamedeveloper.com/business/doing-thumbstick-dead-zones-right

### Historical Papers & Patents
- E. A. Johnson (1965), *"Touch display—a novel input/output device for computers"*, *Electronics Letters*: https://digital-library.theiet.org/doi/10.1049/el%3A19650200
- Bill Buxton (2007), *Multi-Touch Systems that I Have Known and Loved* (Mehta 1982, Krueger 1983, Boie 1984): http://www.billbuxton.com/multitouchOverview.html
- Pierre Wellner (1993), *"Interacting with paper on the DigitalDesk"*, *CACM* 36(7) (expanding UIST '91): https://www.cl.cam.ac.uk/~pr10/iui/wellner93.pdf
- Wayne Westerman (1999), *Hand Tracking, Finger Identification, and Chordic Manipulation on a Multi-Touch Surface*, PhD Dissertation, Univ. of Delaware: https://resenv.media.mit.edu/classarchive/MAS965/readings/Fingerwork.pdf
- G. Casiez, N. Roussel, D. Vogel (2012), *"1€ Filter: A Simple Speed-based Low-pass Filter for Noisy Input in Interactive Systems"*, ACM CHI 2012: https://gery.casiez.net/publications/CHI2012-casiez.pdf
- U. Ramer (1972) & D. Douglas, T. Peucker (1973), line simplification overview: https://en.wikipedia.org/wiki/Ramer%E2%80%93Douglas%E2%80%93Peucker_algorithm
- US Patent 7,469,381 B2 (Apple rubber-banding): https://patents.google.com/patent/US7469381B2/en
- US Patent 7,844,915 B2 (Apple scroll vs. gesture API): https://patents.google.com/patent/US7844915B2/en
- US Patent 7,479,949 B2 (Apple touch heuristics / "Steve Jobs patent"): https://patents.google.com/patent/US7479949B2/en
- *Apple Inc. v. Samsung Electronics Co., Ltd.*, 786 F.3d 983 (Fed. Cir. May 18, 2015): https://www.bitlaw.com/source/cases/patent/Apple_v_Samsung_Fed_Cir.html
- CNET (17 Oct 2013), *Apple's touch-screen patent (`'949`) upheld by US Patent Office*: https://www.cnet.com/tech/tech-industry/apples-touch-screen-patent-upheld-by-us-patent-office/

---

**Navigation:** [← Ch. 20: Open-Source UI Toolkits, RTOS & Game Engines Source Audit](20_cross_platform_ui_toolkits_source.md) | [Master Index](../README.md) | [Ch. 22: Safety-Critical Environments & Emerging Touch Modalities →](22_safety_critical_and_emerging_touch.md)
