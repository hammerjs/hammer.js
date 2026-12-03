# Hammer.js

[![CI](https://github.com/hammerjs/hammer.js/actions/workflows/ci.yml/badge.svg)](https://github.com/hammerjs/hammer.js/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/hammerjs.svg)](https://www.npmjs.com/package/hammerjs)

A TypeScript-authored JavaScript library for multi-touch gestures.

Upgrading from Hammer.js `2.x`? See the [Migration Guide](./MIGRATION.md). *(Note: [hammerjs.github.io](https://hammerjs.github.io) currently documents `2.x`.)*

## Installation

```bash
npm install hammerjs
```

Or load the opt-in browser global bundle (`window.Hammer`) from a CDN or [GitHub Releases](https://github.com/hammerjs/hammer.js/releases):

```html
<script src="https://cdn.jsdelivr.net/npm/hammerjs@3/dist/hammer.global.min.js"></script>
```

## Usage

### ES Modules & TypeScript (default)

Create a `Hammer` instance on a DOM element to listen for the default gestures (`pan`, `swipe`, `tap`, `doubletap`, and `press`). By default, `Pan` and `Swipe` match `'horizontal'` movement (preserving native vertical scroll) and `Pinch`, `Rotate`, and `QuickScale` start disabled (`enable: false`; enable them with `mc.get('pinch')?.set({ enable: true })`):

```ts
import Hammer from 'hammerjs';

const element = document.getElementById('my-element')!;
const mc = new Hammer(element);

mc.on('pan', (ev) => {
    console.log(`${ev.type} (${ev.direction}) detected.`);
});
mc.on('tap', (ev) => {
    console.log(`${ev.type} gesture detected.`);
});
```

For tree-shaking and full control over recognizers and how they interact (such as simultaneous gestures or requiring another gesture to fail), import `Manager` and only the recognizers you need:

```ts
import { Manager, Pan, Tap } from 'hammerjs';

const pan = new Pan({ direction: 'all', threshold: 0 });
const doubletap = new Tap({ event: 'doubletap', taps: 2 });
const tap = new Tap().requireFailure(doubletap); // order-independent on the same Manager

const mc = new Manager(element, {
    recognizers: [pan, tap, doubletap],
});

mc.on('tap', (ev) => {
    console.log(ev.type, ev.tapCount, ev.center);
});
mc.on('doubletap', (ev) => {
    console.log(ev.type, ev.tapCount, ev.center);
}, { once: true });

mc.on('pan', (ev) => {
    console.log(ev.phase, ev.direction, ev.deltaX, ev.deltaY, ev.speed);
});

// Later: mc.destroy() cleans up all listeners and styles
```

### Recognizers

| Recognizer | Events | Notes |
|---|---|---|
| `Pan` | `pan`, `panstart`, `panmove`, `panend`, `pancancel` | Continuous drag; supports `'all'`, `'horizontal'`, `'vertical'`, cardinal strings, or direction arrays. |
| `Swipe` | `swipe` | Fast flick exceeding `threshold` (`30px`) and axis `velocity` (`0.3px/ms`, capped by `maxVelocity`). |
| `Tap` | `tap` *(customizable via `event`, e.g. `'doubletap'`)* | Emits `TapEvent` (`tapCount`); supports multi-tap (`taps`) and multi-finger (`pointers`). |
| `Press` | `press`, `pressup`, `presscancel` | Continuous hold (`time: 251ms`, `0` fires synchronously); emits `presscancel` on drag-away, 2nd finger, `pointercancel`, or `blur`. |
| `Pinch` | `pinch`, `pinchstart`, `pinchmove`, `pinchend`, `pinchcancel` | Two-or-more-finger spread/pinch emitting `PinchEvent` (`scale`). |
| `Rotate` | `rotate`, `rotatestart`, `rotatemove`, `rotateend`, `rotatecancel` | Two-or-more-finger rotation emitting `RotateEvent` (continuously unwrapped `rotation` in degrees). |
| `QuickScale` | `quickscale`, `quickscalestart`, `quickscalemove`, `quickscaleend`, `quickscalecancel` | One-handed zoom: tap, then touch down and drag vertically. Locks `ev.center` to the priming tap anchor, emits exponential `QuickScaleEvent` (`scale = 2 ** (dy / sensitivity)`), and dynamically switches `touch-action` (`'manipulation'` → `'none'` only while primed/scaling) so native vertical scroll stays intact. |

```ts
import { Manager, Pan, QuickScale } from 'hammerjs';

const quickscale = new QuickScale({ sensitivity: 150 }); // drag down zooms in; negative inverts
const pan = new Pan({ direction: 'all' }).requireFailure(quickscale);

const mc = new Manager(element, { recognizers: [quickscale, pan] });
mc.on('quickscale', (ev) => {
    zoomAt(ev.center.x, ev.center.y, ev.scale);
});
```

### Manager Options & Interop

- **`touchAction`** (`'compute'` default): Automatically computes and applies native CSS `touch-action` from enabled recognizers (preserving native `pinch-zoom` on single-axis `pan-x`/`pan-y`).
- **`pointerFilter`** (`defaultPointerFilter` default): Predicate `(event: PointerEvent) => boolean` evaluated on `pointerdown` to accept (`true`) or ignore (`false`) a pointer. Defaults to the exported `defaultPointerFilter` (`ev.pointerType === 'touch' || ev.button === 0`). Compose with `defaultPointerFilter(ev)` to keep primary-button safety while restricting pointer types (`(ev) => defaultPointerFilter(ev) && ev.pointerType !== 'mouse'`), ignoring child controls (`(ev) => defaultPointerFilter(ev) && !(ev.target as Element)?.closest?.('input, [data-no-gesture]')`), checking modifier keys, or rejecting palm touches — or replace it outright for non-primary buttons (middle/right-click pan, stylus eraser `button === 5`).
- **`pointerCapture`** (`false` default): Automatically calls [`Element.setPointerCapture()`](https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture) on `pointerdown` for `Element` targets (and releases on `stop()` / `destroy()` / toggle off). Best for dedicated gesture surfaces (canvases, sliders, drag handles, maps) so drags continue smoothly across `<iframe>` boundaries and outside the browser window, and touch survives child node removal. **Impact:** retargets subsequent `pointermove`/`pointerup` (`ev.target`) to the capturing element, suppresses `:hover` and `pointerenter`/`pointerleave` on sibling elements, and breaks native `click` activation on nested `<button>`, `<a>`, `<input>`, and `<label>` controls. For containers with clickable children (e.g. carousels or drawers), leave `pointerCapture: false` and call `element.setPointerCapture(ev.srcEvent.pointerId)` lazily inside `panstart` instead. **Browser support:** Baseline Widely Available since July 2020 ([Can I use](https://caniuse.com/?search=setPointerCapture): Chrome 55+, Edge 12+, Firefox 59+ / Android 79+, Safari / iOS Safari 13+), covering all Hammer.js `3.x` targets.
- **`cssProps`**: Defaults to `{ userSelect: 'none', touchCallout: 'none', tapHighlightColor: 'rgba(0,0,0,0)' }`, restored on `destroy()`. Pass `cssProps: false` to opt out — note that in Safari/WebKit, `user-select: none` on a container can prevent focusing/selecting text inside nested `<input>`, `<textarea>`, or `[contenteditable]` elements unless overridden (`user-select: text`) on those controls.
- **`domEvents`** (`false` default): Also dispatch composed (`composed: true`) DOM `Event`s (`GestureDomEvent`, with `event.gesture`) that cross Shadow DOM boundaries.
- **`inputTarget`**: Alternate `EventTarget` for `pointerdown` listening (defaults to `element`); target resolution is Shadow DOM and `<slot>` aware via `composedPath()`.
- **Linking recognizers**: `requireFailure(...others)` is strictly one-way and order-independent on the same `Manager`; `recognizeWith(...others)` is bidirectional and enforced pairwise across all active recognizers.

### Opt-in Browser Global (`window.Hammer`)

Importing `hammerjs` as an ES module **does not** pollute `window.Hammer`. If you explicitly want the global script bundle:

```html
<script src="https://cdn.jsdelivr.net/npm/hammerjs@3/dist/hammer.global.min.js"></script>
<script>
    const mc = new Hammer(document.getElementById('my-element'));
    mc.on('tap', (ev) => console.log(ev));
</script>
```

Or import the global side-effect entry in a bundler (typed via `dist/hammer.global.d.ts`):

```js
import 'hammerjs/global';
```

## Browser Support & Module Formats

Hammer.js `3.x` is written in **TypeScript**, ships **pure ESM (`"type": "module"`)** with bundled `.d.ts` declarations (and works with Node `>= 22.12` `require('hammerjs')` via native `require(esm)`), targets **Baseline Widely available** browsers (`ES2022`), and is built exclusively on standard **Pointer Events** and native CSS **`touch-action`** (no legacy Touch/Mouse fallback drivers or JS `touch-action` polyfill):

- **Chrome / Edge** `>= 111`
- **Firefox** `>= 114`
- **Safari / iOS Safari** `>= 16.4`

*(Note: Desktop trackpad pinch-to-zoom dispatches `wheel` events with `ev.ctrlKey === true` rather than multi-touch `PointerEvent`s, so it is outside Hammer's Pointer Events-only scope — attach a separate `wheel` listener if desktop trackpad zoom is needed.)*

Distribution files in `dist/`:

- **`dist/index.js` + `dist/index.d.ts`** — pure ESM default (`Hammer`) and tree-shakeable named exports (`Manager`, `defaultPointerFilter`, `Recognizer`, `SimpleRecognizer`, `Tap`, `Pan`, `Swipe`, `Pinch`, `QuickScale`, `Rotate`, `Press`, `VERSION`, and TypeScript types) with zero `window.Hammer` global side effects
- **`dist/hammer.global.js` / `dist/hammer.global.min.js` + `dist/hammer.global.d.ts`** — opt-in standalone browser/CDN IIFE bundle exposing `window.Hammer` with global TypeScript declarations (`import 'hammerjs/global'`)

If you need ES5 output, CommonJS `require('hammerjs')` on Node `< 22.12`, legacy Touch/Mouse event fallbacks, or the JS `touch-action` polyfill for older browsers, stay on `hammerjs@2` (`npm install hammerjs@^2.0.10`).

## Building & Testing

Requires **Node.js >= 22.18.0** (Node 24 is used in CI). Local development defaults to lightweight headless **Chromium** for fast iteration, while CI (`CI=true`) runs the full **Chromium + Firefox + WebKit** matrix:

```bash
npm ci
npx playwright install chromium          # sufficient for fast local iteration (or add `firefox webkit` for all engines)
npm run typecheck     # TypeScript strict type checking (src/ + tests/)
npm run lint          # oxlint --deny-warnings across src/, tests/, and config files
npm run dist          # tsdown build: dist/index.js, dist/index.d.ts, dist/hammer.global(.min).js, dist/hammer.global.d.ts, and sourcemaps
npm run test:watch    # Fast interactive Vitest watch mode for unit tests in headless Chromium
npm run test:unit     # Unit tests in real browser (Chromium locally, all 3 engines in CI)
npm run test:perf     # Pointer-move and lifecycle microbenchmarks
npm run test:e2e      # Real browser-trusted Pointer Events E2E tests (Playwright + Chromium CDP)
npm run test:node     # Node/SSR, package metadata, global IIFE, typecheck, and Rolldown tree-shaking tests
npm run test:coverage # V8 coverage report across Chromium + Node on src/**/*.ts
npm run test:browsers # Run unit & E2E suites across Chromium, Firefox, and WebKit locally
npm test              # lint, dist, typecheck, publint, and Vitest (Chromium locally; Chromium/Firefox/WebKit in CI)
npm run build         # alias for npm test
```

## Contributing

Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening an issue or pull request.

For pull requests:

- Use [Angular-style commit messages](https://github.com/angular/angular.js/blob/v1.4.8/CONTRIBUTING.md#commit)
- Make changes in `src/` and `tests/` (do not commit generated `dist/` or `coverage/` output)
- Add or update unit tests for any bug fix or behavior change
- Run `npm test` to verify linting, bundling, typechecking, packaging, and all tests pass

For maintainers cutting a release, see [RELEASING.md](./RELEASING.md).

## License

Licensed under the [MIT License](./LICENSE.md).
