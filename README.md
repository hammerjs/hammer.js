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

Create a `Hammer` instance on a DOM element to listen for the default gestures (`pan`, `swipe`, `tap`, `doubletap`, and `press`). By default, `Pan` and `Swipe` match `'horizontal'` movement (preserving native vertical scroll) and `Pinch`/`Rotate` start disabled (`enable: false`; enable them with `mc.get('pinch')?.set({ enable: true })`):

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

const mc = new Manager(element);

mc.add(
    new Pan({ direction: 'all', threshold: 0 }),
    new Tap({ event: 'doubletap', taps: 2 }),
    new Tap(),
);

mc.get('doubletap')?.recognizeWith('tap');
mc.get('tap')?.requireFailure('doubletap');

mc.on('tap', (ev) => {
    console.log(ev.type, ev.tapCount, ev.center);
});
mc.on('doubletap', (ev) => {
    console.log(ev.type, ev.tapCount, ev.center);
});

mc.on('pan', (ev) => {
    console.log(ev.direction, ev.deltaX, ev.deltaY, ev.speed);
});

// Later: mc.destroy() cleans up all listeners and styles
```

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

Hammer.js `3.x` is written in **TypeScript**, ships **pure ESM (`"type": "module"`)** with bundled `.d.ts` declarations, targets **Baseline Widely available** browsers (`ES2022`), and is built exclusively on standard **Pointer Events** and native CSS **`touch-action`** (no legacy Touch/Mouse fallback drivers or JS `touch-action` polyfill):

- **Chrome / Edge** `>= 111`
- **Firefox** `>= 114`
- **Safari / iOS Safari** `>= 16.4`

Distribution files in `dist/`:

- **`dist/index.js` + `dist/index.d.ts`** — pure ESM default (`Hammer`) and tree-shakeable named exports (`Manager`, `Recognizer`, `SimpleRecognizer`, `Tap`, `Pan`, `Swipe`, `Pinch`, `Rotate`, `Press`, `VERSION`, and TypeScript types) with zero `window.Hammer` global side effects
- **`dist/hammer.global.js` / `dist/hammer.global.min.js` + `dist/hammer.global.d.ts`** — opt-in standalone browser/CDN IIFE bundle exposing `window.Hammer` (or `self.Hammer` in Web Workers) with global TypeScript declarations (`import 'hammerjs/global'`)

If you need ES5 output, CommonJS `require('hammerjs')` on older Node versions, legacy Touch/Mouse event fallbacks, or the JS `touch-action` polyfill for older browsers, stay on `hammerjs@2` (`npm install hammerjs@^2.0.10`).

## Building & Testing

Requires **Node.js >= 22.18.0** (Node 24 is used in CI). Local development defaults to lightweight headless **Chromium** for fast iteration, while CI (`CI=true`) runs the full **Chromium + Firefox + WebKit** matrix:

```bash
npm ci
npx playwright install chromium          # sufficient for fast local iteration (or add `firefox webkit` for all engines)
npm run typecheck     # TypeScript strict type checking (src/ + tests/)
npm run lint          # oxlint --deny-warnings across src/, tests/, scripts/, and config files
npm run dist          # tsdown build: dist/index.js, dist/index.d.ts, dist/hammer.global(.min).js, dist/hammer.global.d.ts, and sourcemaps
npm run test:watch    # Fast interactive Vitest watch mode for unit tests in headless Chromium
npm run test:unit     # Unit tests in real browser (Chromium locally, all 3 engines in CI)
npm run test:perf     # Pointer-move and lifecycle microbenchmarks with regression ceilings
npm run test:e2e      # Real browser-trusted Pointer Events E2E tests (Playwright + Chromium CDP)
npm run test:node     # Node/SSR, package metadata, global IIFE, API snapshots, and Rolldown tree-shaking tests
npm run test:coverage # V8 coverage report across Chromium + Node on src/**/*.ts
npm run test:browsers # Run unit & E2E suites across Chromium, Firefox, and WebKit locally
npm run check:fast    # Fast inner loop: lint + typecheck + Chromium unit tests
npm run check:floor   # Diff-scoped quality floor guard (see CONSTRAINTS.md)
npm run check:task    # Full pre-commit gate: check:floor + npm test
npm test              # lint, dist, typecheck, publint, and Vitest (Chromium locally; Chromium/Firefox/WebKit in CI)
npm run build         # alias for npm test
```

## Contributing

Read [CONTRIBUTING.md](./CONTRIBUTING.md) and [CONSTRAINTS.md](./CONSTRAINTS.md) before opening an issue or pull request.

For pull requests:

- Use [Angular-style commit messages](https://github.com/angular/angular.js/blob/v1.4.8/CONTRIBUTING.md#commit)
- Make changes in `src/` and `tests/` (do not commit generated `dist/` or `coverage/` output)
- Add or update unit tests for any bug fix or behavior change
- Run `npm run check:task` to verify the quality floor, linting, bundling, typechecking, packaging, and all tests pass

For architecture rationale, see [`docs/adr/`](./docs/adr/). For maintainers cutting a release, see [RELEASING.md](./RELEASING.md).

## License

Licensed under the [MIT License](./LICENSE.md).
