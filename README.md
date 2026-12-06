# Hammer.js

[![CI](https://github.com/hammerjs/hammer.js/actions/workflows/ci.yml/badge.svg)](https://github.com/hammerjs/hammer.js/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/hammerjs.svg)](https://www.npmjs.com/package/hammerjs)

A JavaScript library for multi-touch gestures.

Visit [hammerjs.github.io](https://hammerjs.github.io) for detailed documentation.

## Installation

```bash
npm install hammerjs
```

Or download the pre-built bundle from [GitHub Releases](https://github.com/hammerjs/hammer.js/releases) or load a pinned version from a CDN (add a Subresource Integrity `integrity` hash in production):

```html
<script src="https://cdn.jsdelivr.net/npm/hammerjs@2.1.0/hammer.min.js" crossorigin="anonymous"></script>
<!-- Or as an ES module (supports default and named exports): -->
<script type="module">
  import Hammer, { Pan, QuickScale } from 'https://cdn.jsdelivr.net/npm/hammerjs@2.1.0/hammer.min.mjs';
</script>
```

## Usage

Create a `Hammer` instance on a DOM element to listen for the default gestures (`pan`, `swipe`, `tap`, `doubletap`, and `press`). `pinch`, `rotate`, and `quickscale` (one-handed tap-and-drag zoom, appended at `Hammer.defaults.preset[7]`, locking `ev.center` to the tap anchor and dynamically toggling `touch-action` from `'pan-y pinch-zoom'` in the default preset — or `'manipulation'` standalone — to `'none'` while primed/scaling for non-mouse pointers) are included in the preset disabled by default (`mc.get('quickscale').set({ enable: true })`):

```js
import Hammer from 'hammerjs'; // or: import { Manager, Pan, Tap } from 'hammerjs';

const element = document.getElementById('my-element');
const mc = new Hammer(element);

mc.on('panleft panright tap press', (ev) => {
    console.log(ev.type + ' gesture detected.');
});
```

For full control over recognizers and how they interact (such as simultaneous gestures or requiring another gesture to fail), use `Hammer.Manager`:

```js
const mc = new Hammer.Manager(element);

mc.add(new Hammer.Pan({ direction: Hammer.DIRECTION_ALL, threshold: 0 }));
mc.add(new Hammer.Tap({ event: 'doubletap', taps: 2 }));
mc.add(new Hammer.Tap());

mc.get('doubletap').recognizeWith('tap');
mc.get('tap').requireFailure('doubletap');

mc.on('doubletap', (ev) => {
    console.log('doubletap', ev);
});

mc.on('tap', (ev) => {
    console.log('tap', ev);
});
```

## Building & Testing

Requires **Node.js `^22.13 || ^24 || >=26`** (odd majors such as 23/25 are excluded by Vitest; Node 24 LTS recommended; runtime consumers support Node `>= 14.13.0`).

> **Module resolution note:** In Node.js, `import 'hammerjs'` resolves to `hammer.node.mjs` (wrapping `hammer.js`) so mixed `require()` and `import` share one `Hammer` constructor. In browser bundlers, `import` resolves to standalone `hammer.mjs` and `require` resolves to `hammer.js`; avoid mixing both in the same browser bundle (or alias `hammerjs` to a single entry) to prevent duplicating the bundle.

```bash
npm ci --ignore-scripts
npx playwright install chromium   # or: chromium firefox webkit
npm run dist           # builds hammer.js, hammer.mjs, hammer.node.mjs, hammer.min.js, hammer.min.mjs, and sourcemaps
npm run lint           # builds dist, runs ESLint (ES5 checks on src and dist), and runs tsc --noEmit
npm run typecheck      # runs TypeScript JSDoc type-checking (tsc --noEmit) across src/
npm test               # builds dist/test bundles, runs ESLint, tsc --noEmit, publint, and Vitest (node, pointer, legacy touch, E2E, fuzz)
npm run test:coverage  # verifies Chromium V8 coverage mapped back to src/ (seeded via FUZZ_SEED, default 20261204)
npm run test:browsers  # runs browser suites across Chromium, Firefox, and WebKit
npm run test:manual    # builds dist on watch and serves tests/manual/ on localhost + LAN for iOS/Android
npm run build          # alias for npm test
```

## Contributing

Read the [contributing guidelines](./CONTRIBUTING.md) before opening an issue or pull request.

For pull requests:

- Use [Angular-style commit messages](https://github.com/angular/angular.js/blob/v1.4.8/CONTRIBUTING.md#commit)
- Make changes in `src/` and `tests/` (do not commit rebuilt `hammer.js`, `hammer.mjs`, `hammer.node.mjs`, `hammer.min.js`, `hammer.min.mjs`, or `.map` artifacts)
- Add or update unit tests for any bug fix or behavior change
- Run `npm test` to verify linting and all unit tests pass

For maintainers cutting a release, see [RELEASING.md](./RELEASING.md).

## License

Licensed under the [MIT License](./LICENSE.md).
