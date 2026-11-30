# Changelog

### 3.0.0-alpha.1, 2026-11-29

> **Breaking Release:** Hammer.js `3.0` is rewritten in **TypeScript**, ships as a **pure ES Module (`"type": "module"`)** with first-party `.d.ts` declarations and tree-shakeable named exports (plus an opt-in `dist/hammer.global.min.js` browser global bundle), and targets **Baseline Widely available** browsers (`Chrome >= 111`, `Edge >= 111`, `Firefox >= 114`, `Safari >= 16.4`, `iOS >= 16.4`) with **ES2022** output, **Pointer Events only**, and **native CSS `touch-action` only**. Legacy browser users should stay on `hammerjs@2`.

##### Breaking Changes
- **TypeScript rewrite & pure ESM package (`"type": "module"`):** Moved the entire source tree to strict TypeScript (`src/*.ts`) built with `tsdown` (Rolldown + Oxc), publishing `dist/index.js` + `dist/index.d.ts` via `package.json` `"exports"`. Default (`Hammer`, also exported as the instance type `type Hammer = Manager`) and tree-shakeable named exports (`Hammer`, `VERSION`, `Manager`, `Input`, `TouchAction`, `VelocityTracker`, `Recognizer`, `AttrRecognizer`, `Tap`, `Pan`, `Swipe`, `Pinch`, `Rotate`, `Press`, constants, and TypeScript types) never pollute `window.Hammer`.
- **Opt-in browser global build (`hammerjs/global`):** Standalone `<script>` / CDN global exposure (`window.Hammer` / `self.Hammer`) is now opt-in via `dist/hammer.global.js`, `dist/hammer.global.min.js`, and `dist/hammer.global.d.ts` (`"exports"."./global"`, `"jsdelivr"`, `"unpkg"`, `"sideEffects": ["./dist/hammer.global.js", "./dist/hammer.global.min.js"]`). Dropped AMD/UMD and CommonJS wrapper boilerplate.
- **Clean, immutable-per-emit `HammerEvent` payload:**
  - Every emitted event is now a fresh `HammerEvent` snapshot (fixing shared-object `ev.type` clobbering across multiple emits in the same frame such as `panstart` -> `pan` -> `panright`, and eliminating `additionalEvent` / `direction` leaks between simultaneous recognizers).
  - Replaced numeric `eventType`, `isFirst`, and `isFinal` with a single `phase: 'start' | 'move' | 'end' | 'cancel'` field (`InputPhase`).
  - Replaced numeric `direction` and `offsetDirection` on emitted events with readable strings: `'none' | 'left' | 'right' | 'up' | 'down'` (`GestureDirection`). `Pan` and `Swipe` options also accept readable string directions (`'all' | 'horizontal' | 'vertical' | 'left' | 'right' | 'up' | 'down' | 'none'`) alongside `DIRECTION_*` bitmasks.
  - Replaced the signed dominant-axis `velocity` scalar with unsigned Euclidean `speed` (`Math.hypot(velocityX, velocityY)`), alongside signed `velocityX` and `velocityY`.
  - Uses a consistent monotonic `DOMHighResTimeStamp` clock (`srcEvent.timeStamp` -> `performance.now()`) for `timeStamp` and `deltaTime` across `Input`, `VelocityTracker`, `Tap`, and `Press`.
  - Removed deprecated/internal fields from emitted events: `overallVelocity`, `overallVelocityX`, `overallVelocityY`, `additionalEvent`, `changedPointers`, and `maxPointers` (`maxPointers` remains on internal `HammerInput` for recognizer `process()` implementations).
  - Scoped gesture-specific properties to their respective events with typed `Manager.on()` / `Manager.off()` overloads (`HammerEventMap` + template-literal `HammerEventFor<S>` supporting space-separated strings like `'pinchstart pinchmove'` and `'tap doubletap'`): `tapCount` only on `tap` / `doubletap` (`TapEvent`), `scale` only on `pinch*` (`PinchEvent`) and `hammer.input` (`HammerInputEvent`), and `rotation` only on `rotate*` (`RotateEvent`) and `hammer.input`.
- **Modern lifecycle, ergonomics & TypeScript DX:**
  - **Lazy `window` pointer listeners:** `Input` attaches `pointermove` / `pointerup` / `pointercancel` / `blur` on `window` only while at least one pointer is down, eliminating idle `pointermove` overhead when many Hammer instances exist on a page.
  - **`{ once }` and `Symbol.dispose`:** `mc.on(events, handler, { once: true })` supports one-shot listeners; `Manager` implements `[Symbol.dispose]()` (`using mc = new Hammer(el)`) when `Symbol.dispose` is supported at runtime.
  - **Variadic batch methods (rest parameters):** `Manager.add(...recognizers)`, `Manager.remove(...recognizers)`, `Recognizer.recognizeWith(...others)`, `dropRecognizeWith(...others)`, `requireFailure(...others)`, and `dropRequireFailure(...others)` accept multiple arguments directly (e.g. `mc.add(pan, tap)` / `tap.requireFailure(doubletap, press)` instead of passing arrays), batching `touchAction.update()` once per call.
  - **Strict per-recognizer options & typed `Manager.get()`:** Narrowed `RecognizerOptions` to `{ event?, enable? }` (catching option typos and wrong-recognizer options at compile time), added typed `Manager.get()` overloads (`BuiltinRecognizerMap`), stripped `@internal` fields from `dist/index.d.ts`, and added property-level JSDoc with units and `@default` values across public types.
- **Extracted `VelocityTracker` class (`src/velocity.ts`):** Moved the recency-weighted 1st-order least-squares (LSQ1) velocity tracker into a standalone exported `VelocityTracker` class (`addSample`, `addInput`, `compute`, `reset`) backed by an O(1) circular buffer (`SampleRingBuffer`) returning `{ velocityX, velocityY, speed }`.
- **Pointer Events only (merged into `Hammer.Input`):** Removed `TouchInput`, `MouseInput`, `TouchMouseInput`, `SingleTouchInput`, and `PointerEventInput` exports, the `inputClass` option, IE10 `MSPointer*` event names, and legacy feature/UA probing. Pointer Events handling is built directly into `Input` as the sole input driver.
- **Native CSS `touch-action` only:** Removed the JavaScript `preventDefault()` `touch-action` polyfill (`TouchAction.prototype.preventDefaults`, `TouchAction.prototype.preventSrc`, `appliedNative`) and vendor-prefixed `touch-action` probing. Hammer sets standard `element.style.touchAction` directly (preserving `CSS.supports('touch-action', ...)` checks so Safari gracefully degrades `pan-x/y pinch-zoom` and `pinch-zoom`).
- **Removed public utility exports:** Dropped `Hammer.on`, `Hammer.off`, `Hammer.each`, `Hammer.merge`, `Hammer.extend`, `Hammer.assign`, `Hammer.inherit`, `Hammer.bindFn`, and `Hammer.prefixed` from the public `Hammer` namespace.
- **ES2022 output & native classes:** `Manager`, `Input`, `TouchAction`, `VelocityTracker`, `Recognizer`, `AttrRecognizer`, and all built-in recognizers (`Tap`, `Pan`, `Swipe`, `Pinch`, `Rotate`, `Press`) are native ES2022 `class` declarations and must be constructed with `new` (and subclassed with `extends` / `super` using `static defaults`). The `Hammer(element, options)` shortcut remains callable with or without `new`.
- **Internal collections (`Map` / `Set`):** `Manager.handlers` is now a native `Map` (mapping event names to handler arrays) instead of a plain object.
- **Dropped legacy DOM/CSS fallbacks:** Removed IE10/Windows Phone `touchSelect` and `contentZooming` and non-standard WebKit-only `userDrag` from `Hammer.defaults.cssProps`, narrowed internal CSS prefixing to `['', 'webkit']`, removed `document.createEvent('Event')` / `initEvent()` fallback in `triggerDomEvent()`, and removed IE8 `document.parentWindow` fallbacks.
- **Runtime / tooling floor:** Raised `engines.node` to `>=22.18.0`, added `browserslist` targeting Baseline Widely available (`Chrome >= 111`, `Edge >= 111`, `Firefox >= 114`, `Safari >= 16.4`, `iOS >= 16.4`), replaced Grunt, Terser, ESLint, QUnit, and Puppeteer with `tsdown`, `oxlint`, `publint`, and Vitest 5 Browser Mode (`@vitest/browser-playwright`), and replaced `hammer-simulator` and `jquery-hammerjs` with an in-repo `PointerEvent` simulator.

##### Security, Performance & Bug Fixes
- **Event isolation & immutability:** Eliminated shared-object `ev.type` clobbering across emits within a frame, removed `input.additionalEvent` mutation (preventing simultaneous `Pan` + `Rotate` from emitting stray `pan*` events), kept `PanRecognizer`'s axis-clamped direction local instead of mutating `input.direction`, and tightened `ev.srcEvent` to native `PointerEvent | FocusEvent`.
- **Lean, clobber-safe DOM traversal (`src/dom.ts`):** Extracted DOM containment and window resolution into `src/dom.ts` using native `Node.prototype.contains`, `Node.prototype.getRootNode({ composed: true })`, and `srcEvent.composedPath()` (with a `typeof win?.Event === 'function'` guard), supporting HTML, SVG, Shadow DOM, slotted elements, and cross-realm iframes while resisting named `<form>`/`<img>` DOM clobbering.
- **Hot-path optimizations:** Cached multi-touch `startDist`/`startAngle` on `session.firstMultiple`, skipped `SwipeRecognizer` input cloning on non-`INPUT_END` frames, reused the 1-pointer array in `Input.handler()`, constructed `TouchAction` after initial recognizers (single DOM write on init without `_batching`), and bounded `hasSampleMotion()` to the 100ms velocity horizon.
- **Hardened `toggleCssProps()`:** Rejected non-object `cssProps` before spreading, skipped prototype keys (`__proto__`, `constructor`, `prototype`), numeric indices, and non-string `CSSStyleDeclaration` properties (`length`, `parentRule`, methods).
- **Multi-pointer & pen fixes:** Computed `input.distance` and `input.angle` uniformly from rebased `deltaX`/`deltaY` (fixing 3+ finger `Tap`, `Press`, and `Swipe`), checked `!(ev.buttons & 1)` for chorded pen barrel-button releases, and kept `AttrRecognizer` with `pointers: 0` in `STATE_CHANGED` on partial multi-finger liftoff.
- **Recognizer & Manager lifecycle fixes:** Reset blocked recognizers to `STATE_POSSIBLE` in `Manager.recognize()`, preserved loop index on mid-cycle `remove()`, cleared `session.curRecognizer` in `Manager.stop(true)`, tore down `touchAction` before `cssProps` in LIFO order in `Manager.destroy()`, supported ES2022 `static defaults` in custom `Recognizer` subclasses, made `dropRecognizeWith()` symmetric, prevented cross-manager `requireFailure()` deadlocks after non-forced `Manager.stop()`, guarded `Manager.set()` / `Recognizer.set()` against null/missing arguments and explicit `undefined` keys, guarded post-`destroy()` `add()`/`on()`/`emit()`, guarded `on()`/`off()` against null/non-function arguments, cleared `session.prevInput` reliably in `try/finally` and on `FORCED_STOP`, guarded Safari `pinch-zoom` fallback and SSR `TOUCH_ACTION_MAP` caching, and hardened `PressRecognizer` post-invalidation `_input` handling.

##### Migration Guide (`2.x` -> `3.0`)
- **ESM & browser global loading:**
  - Bundlers / ESM: `import Hammer from 'hammerjs'` or tree-shakeable `import { Manager, Pan, Tap } from 'hammerjs'` (no `window.Hammer` side effect).
  - CDN / `<script>` global: switch from `hammer.min.js` to `dist/hammer.global.min.js` (or `import 'hammerjs/global'`).
- **Emitted event properties (`HammerEvent`):**
  - `ev.isFirst` -> `ev.phase === 'start'`
  - `ev.isFinal` -> `ev.phase === 'end' || ev.phase === 'cancel'`
  - `ev.eventType === Hammer.INPUT_END` -> `ev.phase === 'end'` (values: `'start' | 'move' | 'end' | 'cancel'`)
  - `ev.direction === Hammer.DIRECTION_RIGHT` -> `ev.direction === 'right'` (values: `'none' | 'left' | 'right' | 'up' | 'down'`; same for `ev.offsetDirection`)
  - `ev.velocity` / `ev.overallVelocity*` -> `ev.speed` (unsigned `Math.hypot(velocityX, velocityY)`) or signed `ev.velocityX` / `ev.velocityY`
  - `ev.changedPointers` -> use `ev.pointers` or `ev.srcEvent`
  - `ev.scale` / `ev.rotation` / `ev.tapCount` -> only present on `pinch*` (and `hammer.input`), `rotate*` (and `hammer.input`), and `tap` / `doubletap` events respectively
  - `ev.timeStamp` -> monotonic `DOMHighResTimeStamp` (matching native `Event.timeStamp`) rather than Unix epoch `Date.now()`
- **Custom recognizers (`Hammer.inherit` -> ES2022 `class extends`):**
  ```ts
  import { AttrRecognizer, type AttrRecognizerOptions, type HammerInput } from 'hammerjs';

  interface CustomOptions extends AttrRecognizerOptions {
      threshold?: number;
  }

  class CustomRecognizer extends AttrRecognizer<CustomOptions> {
      static override defaults: CustomOptions = { event: 'custom', pointers: 1, threshold: 5 };

      override attrTest(input: HammerInput): boolean {
          return super.attrTest(input) && input.distance > this.options.threshold!;
      }
  }
  ```
- **Custom `inputClass` / legacy input drivers:** Custom input classes and non-Pointer Events drivers are no longer supported; Hammer `3.0` uses `Input` (standard Pointer Events) exclusively.
- **Removed `Hammer.*` utility helpers:** Replace with standard JS/DOM APIs (`Object.assign` / spread, `for...of`, `fn.bind(ctx)`, `addEventListener` / `removeEventListener`, standard CSS properties).
- **Removed `userDrag` default in `cssProps`:** Use standard HTML `draggable="false"` or pass `cssProps: { ...Hammer.defaults.cssProps, userDrag: 'none' }`.
- **Targets without `.style` (`window`, `document`):** Attach CSS `touch-action` directly to a styled container element if you need to suppress browser scrolling/zooming.

##### Build, Tests & Bundle Size
- Replaced Grunt, ESLint, UglifyJS/Terser, QUnit, Puppeteer, `hammer-simulator`, and `jquery-hammerjs` with `tsdown` (`rolldown`), `oxlint`, `publint`, TypeScript 7, and **Vitest 5 Browser Mode** (`@vitest/browser-playwright`) — running in lightweight headless Chromium locally for fast iteration and across **Chromium, Firefox, and WebKit** in CI
- Migrated all unit, Node/SSR/tree-shaking, and real-browser E2E tests to TypeScript (`tests/unit/`, `tests/node/`, `tests/e2e/`) importing directly from `src/` (removing the `src/test-internals.ts` shim), with custom Vitest browser commands (`tests/commands/pointer.ts`) dispatching real browser-trusted `isTrusted: true` Pointer Events (Playwright mouse & touch tap across Chromium/Firefox/WebKit, plus Chromium CDP multi-touch, native `touch-action` scroll, and stylus/pen with pressure, tilt, and chorded barrel buttons)
- Bundle size vs `2.1.0-rc.2` (`33.3 kB` min / `11.2 kB` gzip):
  - Full browser global (`dist/hammer.global.min.js`): `26.4 kB` (`8.8 kB` gzip, `-21%` gzip)
  - Tree-shaken ESM (`import { Manager, Pan }`): `20.9 kB` (`7.3 kB` gzip, `-35%` gzip)


### 2.1.0-rc.2, 2026-11-29

> **Note:** `2.1.0` introduces a recency-weighted LSQ1 velocity tracker, updates `SwipeRecognizer` defaults (`threshold: 30`, `maxVelocity: 80`), and makes `Recognizer.requireFailure()` strictly one-way (directed) rather than bidirectional. Please test gesture feel and recognizer interactions with this release candidate before `2.1.0` final.

##### Features
- Add recency-weighted 1st-order least-squares (LSQ1) velocity tracker with `PointerEvent.getCoalescedEvents()` sub-frame sampling (capped at 250Hz) and `srcEvent.timeStamp` support
- Preserve sub-pixel pointer positions in `getCenter()` and `simpleCloneInputData()`
- Add optional `pointerTypes` array filtering on `Manager` / `Hammer.defaults` (e.g. `['touch', 'pen']`)
- Support `pinch-zoom` in `TouchAction` (preserving native browser pinch-zoom on `pan-x` / `pan-y`) and dynamic `CSS.supports('touch-action', ...)` validation
- Support synchronous `PressRecognizer` recognition without a timer when `time: 0`
- Support Shadow DOM targets via `srcEvent.composedPath()`, `assignedSlot`/`ShadowRoot.host` traversal in `hasParent()`, and `composed: true` DOM events
- Add `maxVelocity` cap (`80` px/ms) and raise default `threshold` (`30` px) in `SwipeRecognizer`

##### Input
- Continuously unwrap multi-touch `rotation` across the `±180°` boundary and rebase `baseScale`/`baseRotation` when the active pointer pair changes mid-gesture; clear stale `firstMultiple` on lift
- Self-heal leaked pointers on primary `pointerdown` / fresh multi-touch start and cancel active `MouseInput` / `PointerEventInput` pointers on window `blur`
- Ignore non-primary mouse/pen buttons on start, handle chorded mouse/pen button release via `ev.buttons`, and dedupe bubbled `touchstart` / guard empty touches in `SingleTouchInput`
- Use passive `touchstart`/`touchmove` listeners when native `touch-action` handles scrolling, dynamically rebinding to non-passive only when the JS polyfill is active
- Replace per-touch `setTimeout` churn in `TouchMouseInput` with timestamp-based pruning and reset child mouse state on synthetic/overlapping touch
- Reset active input state when a manager is dynamically disabled, and guard `NaN`/non-finite coords and zero `deltaTime`

##### Recognizers
- Make `Recognizer.requireFailure()` one-way (directed) with internal `_requiredBy` cleanup so `tap.requireFailure('doubletap')` works regardless of registration order and rapid 3+ taps keep firing
- Require `STATE_BEGAN` / `STATE_CHANGED` before emitting `STATE_ENDED` in `AttrRecognizer`
- Project swipe velocity onto `offsetDirection` in `SwipeRecognizer` to reject reverse-flicks and handle curved/diagonal swipes cleanly
- Simplify single-axis `PanRecognizer` threshold and direction clamping and remove unused `pX`/`pY` state
- Require `press` to have emitted before firing `pressup`, invalidate on multi-touch/movement, and claim `session.curRecognizer` on press emit
- Remove dead `failTimeout` timer churn in `TapRecognizer`, enforce `maxPointers`, and handle staggered multi-pointer tap liftoff
- Skip cloning `inputData` when a recognizer is statically disabled and guard async timers and secondary emits via `isRecognizerActive()` / `canContinueEmit()`

##### Manager
- Deduplicate identical handler registrations in `Manager.on()` and avoid per-emit closure/slice allocations in `Manager.emit()`
- Snapshot `recognizers` on mid-cycle `add()`/`remove()`, keep `session.curRecognizer` consistent in `try/finally`, and clear `curRecognizer` on cancel/fail
- Batch `touchAction.update()` and resolve forward `recognizeWith`/`requireFailure` references in a second pass during `Manager` construction
- Clean up all incoming and outgoing `requireFailure` and `recognizeWith` links on `Manager.remove()` and `Manager.destroy()`, and guard emits/sets after `destroy()`

##### Touch-action
- Fast-path `TouchAction.preventDefaults()` when native `touch-action` is applied and restore the element's original inline `touch-action` on `destroy()`
- Validate `touch-action` tokens against an allowlist and store internal lookup maps in prototype-less `createMap()` dictionaries

##### Packaging, Build, Tests & CI
- Move UMD export wrapper to `src/hammer.suffix.js`, check CommonJS before AMD for CJS+AMD coexistence, guard frozen globals, support Web Worker `self`, and set `"sideEffects": true` and `engines.node >= 14.0.0`
- Apply license banner before UglifyJS so `hammer.min.js.map` line mappings align
- Upgrade to QUnit 3, `grunt-contrib-qunit`, and `grunt-eslint` (linting `src/`, `tests/`, `hammer.js`, and `hammer.min.js`); remove vendored QUnit/jQuery/Blanket
- Add Node/SSR/UMD verification (`test-ssr`) and real browser-trusted CDP multi-touch E2E test suite (`test-cdp-touch`), and consolidate/deduplicate unit tests

### 2.0.10, 2026-11-26

##### Build
- Disable ES6 arrow-function compression in `uglify:min` so `hammer.min.js` remains strictly ES5-compatible, and lint `hammer.min.js` as ES5 in `grunt lint` ([#1398](https://github.com/hammerjs/hammer.js/pull/1398))

### 2.0.9, 2026-11-25

> **Note:** [#1328](https://github.com/hammerjs/hammer.js/pull/1328) fixes a long-standing sign bug in `getRotation()` (`endAngle - startAngle` instead of `endAngle + startAngle`) so initial two-finger rotation starts at `0°` rather than `2 * startAngle`. If your application previously worked around the old offset, please verify rotation handling when upgrading.

##### Manager
- Guard index before splicing in `Manager.off()` when removing an unregistered handler ([#1308](https://github.com/hammerjs/hammer.js/pull/1308))
- Skip unsupported `cssProps` in `toggleCssProps()` instead of writing `element.style[undefined]` ([#1312](https://github.com/hammerjs/hammer.js/pull/1312))
- Clear `input` and `options.inputTarget` DOM references on `Manager.destroy()` ([#1325](https://github.com/hammerjs/hammer.js/pull/1325))
- Reset recognizers and clear `recognizer.manager` in `Manager.remove()`, halt active `recognize()` cycles and cancel pending timers in `Manager.destroy()`, and guard `TouchAction.set()` after `destroy()` ([#1330](https://github.com/hammerjs/hammer.js/pull/1330))
- Restore previous inline styles and apply updated `cssProps` when changed via `Manager.set({ cssProps })` ([#1333](https://github.com/hammerjs/hammer.js/pull/1333), fixes [#1286](https://github.com/hammerjs/hammer.js/issues/1286))
- Populate `data.type` and `data.preventDefault` before dispatching DOM events when `domEvents: true` ([#1335](https://github.com/hammerjs/hammer.js/pull/1335))
- Stop the active session and reset recognizers when disabling a manager mid-gesture via `Manager.set({ enable: false })` ([#1343](https://github.com/hammerjs/hammer.js/pull/1343))

##### Input
- Check `srcEvent.sourceCapabilities.firesTouchEvents` in `TouchMouseInput` to suppress synthetic mouse events ([#1310](https://github.com/hammerjs/hammer.js/pull/1310))
- Return `DIRECTION_NONE` only when both `x` and `y` are zero in `getDirection()` ([#1313](https://github.com/hammerjs/hammer.js/pull/1313))
- Snapshot `PointerEventInput` `pointers` array and remove ended/cancelled pointers from `store` before invoking the callback ([#1316](https://github.com/hammerjs/hammer.js/pull/1316), fixes [#1213](https://github.com/hammerjs/hammer.js/issues/1213))
- Fix `getRotation()` to subtract the start angle instead of adding ([#1328](https://github.com/hammerjs/hammer.js/pull/1328), fixes [#914](https://github.com/hammerjs/hammer.js/issues/914), [#791](https://github.com/hammerjs/hammer.js/issues/791), [#1208](https://github.com/hammerjs/hammer.js/issues/1208))
- Rebind child `TouchInput` and `MouseInput` targets and listeners in `TouchMouseInput.init()` on `Manager.set({ inputTarget })` ([#1329](https://github.com/hammerjs/hammer.js/pull/1329))
- Reset recognizers (including `PanRecognizer.pX`/`pY`) on the next session after `Manager.stop()` so `panstart` is not skipped ([#1332](https://github.com/hammerjs/hammer.js/pull/1332), fixes [#811](https://github.com/hammerjs/hammer.js/issues/811))
- Guard zero initial pointer distance in `getScale()` to return `1` instead of `NaN`/`Infinity` ([#1334](https://github.com/hammerjs/hammer.js/pull/1334))
- Support standard `MouseEvent.buttons` bitmask alongside legacy `ev.which` on `mousemove` in `MouseInput` ([#1336](https://github.com/hammerjs/hammer.js/pull/1336), fixes [#976](https://github.com/hammerjs/hammer.js/issues/976))
- End stuck mouse pointers in `PointerEventInput` when `pointermove` arrives with `ev.buttons === 0`, and clear `this.store` on `destroy()` ([#1337](https://github.com/hammerjs/hammer.js/pull/1337))
- Avoid re-attaching `manager.session.prevInput` in `inputHandler()` after `Manager.destroy()` ([#1341](https://github.com/hammerjs/hammer.js/pull/1341))
- Ignore `Input.domHandler` events if the manager was already destroyed during the same dispatch ([#1342](https://github.com/hammerjs/hammer.js/pull/1342), fixes [#1016](https://github.com/hammerjs/hammer.js/issues/1016))
- Keep already-tracked touches in `TouchInput` `targetTouches` if their child target element is detached from the DOM mid-gesture ([#1345](https://github.com/hammerjs/hammer.js/pull/1345))

##### Recognizers
- Check axis-specific velocity (`overallVelocityX` / `overallVelocityY`) in `SwipeRecognizer` when only one axis is configured ([#1314](https://github.com/hammerjs/hammer.js/pull/1314))
- Guard null lookups in `Recognizer.recognizeWith()`, `dropRecognizeWith()`, `requireFailure()`, and `dropRequireFailure()` ([#1315](https://github.com/hammerjs/hammer.js/pull/1315))
- Return `STATE_FAILED` in `AttrRecognizer.process()` when `INPUT_CANCEL` arrives before recognition ([#1327](https://github.com/hammerjs/hammer.js/pull/1327), fixes [#1050](https://github.com/hammerjs/hammer.js/issues/1050), [#1132](https://github.com/hammerjs/hammer.js/issues/1132))
- Always clear `PressRecognizer._timer` on `INPUT_END` and `INPUT_CANCEL` regardless of `deltaTime` ([#1331](https://github.com/hammerjs/hammer.js/pull/1331), fixes [#1129](https://github.com/hammerjs/hammer.js/issues/1129))
- Do not recognize pans when `PanRecognizer` `direction` is set to `Hammer.DIRECTION_NONE` ([#1338](https://github.com/hammerjs/hammer.js/pull/1338), fixes [#1257](https://github.com/hammerjs/hammer.js/issues/1257))

##### Touch-action
- Skip `preventDefault()` on non-cancelable events (`srcEvent.cancelable === false`) ([#1311](https://github.com/hammerjs/hammer.js/pull/1311))
- Normalize whitespace and casing in `TouchAction.set()` before `compute` and native CSS `touch-action` lookup ([#1344](https://github.com/hammerjs/hammer.js/pull/1344))

##### Core & Utils
- Return numeric `-1`/`0`/`1` comparator in `uniqueArray()` sort for stable cross-engine pointer ordering ([#1307](https://github.com/hammerjs/hammer.js/pull/1307), fixes [#985](https://github.com/hammerjs/hammer.js/issues/985))
- Return an empty array for empty or whitespace-only strings in `splitStr()` ([#1309](https://github.com/hammerjs/hammer.js/pull/1309))
- Guard `window`, `document`, and `navigator` on module load for SSR / Node.js compatibility ([#1324](https://github.com/hammerjs/hammer.js/pull/1324), fixes [#1060](https://github.com/hammerjs/hammer.js/issues/1060), [#930](https://github.com/hammerjs/hammer.js/issues/930), [#1245](https://github.com/hammerjs/hammer.js/issues/1245), [#1296](https://github.com/hammerjs/hammer.js/issues/1296), [#1290](https://github.com/hammerjs/hammer.js/issues/1290))
- Guard `prefixed()` against `null` or `undefined` target objects ([#1326](https://github.com/hammerjs/hammer.js/pull/1326))
- Shallow-clone caller `options` in `Hammer()` so caller objects are not mutated and `Object.freeze()` options work ([#1339](https://github.com/hammerjs/hammer.js/pull/1339))
- Restore `.constructor` property on `Recognizer`, `Manager`, `Input`, and `TouchAction` prototypes ([#1340](https://github.com/hammerjs/hammer.js/pull/1340), fixes [#881](https://github.com/hammerjs/hammer.js/issues/881))

##### Packaging, Build, Tests & CI
- Add npm `"files"` allowlist (excluding `tests/` from published tarball), update vendored test jQuery to `3.7.1`, and drop unused Lo-Dash `2.4.1` ([#1317](https://github.com/hammerjs/hammer.js/pull/1317))
- Modernize `devDependencies` (0 `npm audit` vulnerabilities), replace JSHint/JSCS with ESLint v10, and run QUnit in headless Chrome via Puppeteer ([#1318](https://github.com/hammerjs/hammer.js/pull/1318))
- Add GitHub Actions CI (`ci.yml`), automated GitHub Release + npm OIDC Trusted Publishing workflow (`release.yml`), untrack compiled `hammer.js` / `hammer.min.js` / `hammer.min.js.map` from git, and add Dependabot config ([#1321](https://github.com/hammerjs/hammer.js/pull/1321), [#1347](https://github.com/hammerjs/hammer.js/pull/1347), [#1350](https://github.com/hammerjs/hammer.js/pull/1350))
- Expand unit test suite coverage, add SSR smoke test, and disable `window.PointerEvent` in `tests/unit/index.html` for direct browser test runs ([#1322](https://github.com/hammerjs/hammer.js/pull/1322), [#1353](https://github.com/hammerjs/hammer.js/pull/1353))
- Add `RELEASING.md`, modernize `README.md`, update `package.json` metadata (`https` homepage, `jsdelivr`/`unpkg`, keywords), and remove obsolete legacy files (`component.json`, `.bowerrc`, `bower.json`, `hammer.min.map`, `changelog.js`) ([#1319](https://github.com/hammerjs/hammer.js/pull/1319), [#1323](https://github.com/hammerjs/hammer.js/pull/1323), [#1346](https://github.com/hammerjs/hammer.js/pull/1346), [#1348](https://github.com/hammerjs/hammer.js/pull/1348), [#1349](https://github.com/hammerjs/hammer.js/pull/1349), [#1351](https://github.com/hammerjs/hammer.js/pull/1351))

### 2.0.8, 2016-04-22

##### Manager
- Added check to ensure that the required parameters are present ([#908](https://github.com/hammerjs/hammer.js/issues/908), [085d3a8](https://github.com/hammerjs/hammer.js/commit/085d3a87eab8674c45e9d3a14c4ca44ad7b97e26))
- Fixed restoration of Hammer.defaults.cssProps on destroy ([#904](https://github.com/hammerjs/hammer.js/issues/904), [7d0e60f](https://github.com/hammerjs/hammer.js/commit/7d0e60f6743517db3c05a38e966fb9fb5052fa03))

##### Input
- Fixed de-duping of mouse events on mouse touch combo devices ([#917](https://github.com/hammerjs/hammer.js/issues/917), [#863](https://github.com/hammerjs/hammer.js/issues/863), [bfeb89a](https://github.com/hammerjs/hammer.js/commit/bfeb89a77f778c527f771150d1e9687bd318ce8d))

##### Touch-action
- Added support map for specific values of touch-action ([#952](https://github.com/hammerjs/hammer.js/issues/952), [fbe9fd7](https://github.com/hammerjs/hammer.js/commit/fbe9fd775fe8cb3d43faa9428bfa56b61b16edc7))

### 2.0.6, 2015-12-23
- Add Assign method and deprecate merge and extend ([#895](https://github.com/hammerjs/hammer.js/pull/895)[fc01eae](https://github.com/hammerjs/hammer.js/commit/fc01eaea678acc430c664eb374555fbe3d403bdd))
- Expose Hammer on window or self if either is defined to avoid issues when AMD is present but not used. ( [356f795](https://github.com/hammerjs/hammer.js/commit/356f7955b01f3679c29d6c45931679256b45036e))
- Add support for PointerEvent instead of MSPointerEvent if supported. ([#754](https://github.com/hammerjs/hammer.js/issues/754), [439c7a6](https://github.com/hammerjs/hammer.js/commit/439c7a6c46978ab387b4b8289399e904d1c49535))
- Fixed moz-prefix, prefix should be Moz not moz. ([3ea47f3](https://github.com/hammerjs/hammer.js/commit/3ea47f3aebadc9d3bb6bf52bc8402cad135ef8a9))
- Removed non-existant recognizer ([f1c2d3b](https://github.com/hammerjs/hammer.js/commit/f1c2d3bf05f530ae092ecfc2335fceeff0e9eec9))
- Fixed config leaking between instances([189098f](https://github.com/hammerjs/hammer.js/commit/189098ff7736f6ed2fce9a3d3e1f5a3afee085ba))
- Fixed gaps in gesture configs and update tests to match ([70c2902](https://github.com/hammerjs/hammer.js/commit/70c2902d773a750e92ce8c423f8a4165c07eab97))
- Fixed Manager off method ([#768](https://github.com/hammerjs/hammer.js/issues/768), [da49a27](https://github.com/hammerjs/hammer.js/commit/da49a2730779ecc3b4dd147cc418a0df7c70fad9))
- Added compatibility with requirejs optimizer namespaces ( [70075f2](https://github.com/hammerjs/hammer.js/commit/70075f2df1b855f7c6d8d3caac49b9276b88c8d6))
- Made touchaction test zoomable ( [50264a7](https://github.com/hammerjs/hammer.js/commit/50264a70251ca88bbaf7b666401e527eee616de5))
- Fixed preventing default when for `pan-x pan-y` case ( [95eaafa](https://github.com/hammerjs/hammer.js/commit/95eaafadad27bd1b25d20cf976811a451922f1c4))
- Fixed incorrect touch action pan direction ( [a81da57](https://github.com/hammerjs/hammer.js/commit/a81da57a82ebf37e695e7c443e4e2715e7f32856))
- Fixed combined pan-x pan-y to resolve to none ( [fdae07b](https://github.com/hammerjs/hammer.js/commit/fdae07bc2ba3c90aad28da6791b3d5df627bc612))
- Fixed inverted touch-action for pan recognizer ([#728](https://github.com/hammerjs/hammer.js/issues/728), [605bd3b](https://github.com/hammerjs/hammer.js/commit/605bd3beca780be91dd43f9da8b809d155a43d1a))
- Fixed dependency on non standard touch list ordering ([#610](https://github.com/hammerjs/hammer.js/issues/610), [#791](https://github.com/hammerjs/hammer.js/issues/791), [287720a](https://github.com/hammerjs/hammer.js/commit/287720a6e5067e7f28be8b8b3b266d22905361c4))
- Fixed swipe to not trigger after multitouch gesture ([#640](https://github.com/hammerjs/hammer.js/issues/640), [711d8a1](https://github.com/hammerjs/hammer.js/commit/711d8a1df1aa5057ecb536454a36257e3c0d6d91))
- Fixed swipe recognizer to use overall gesture direction and velocity ( [963fe69](https://github.com/hammerjs/hammer.js/commit/963fe697515273fee508414bc29e2656465cea55))
- Fixed getDirection returning reversed direction ( [e40dcde](https://github.com/hammerjs/hammer.js/commit/e40dcde43bdac7a74c8ce5c05a4f62121089cd91))
- Fixed detection of tap when multi touch gestures are present ( [c46cbba](https://github.com/hammerjs/hammer.js/commit/c46cbba1c2cbbf874b59913416858d9dae297e64))
- Fixed incorrect event order ([#824](https://github.com/hammerjs/hammer.js/issues/824), [92f2d76](https://github.com/hammerjs/hammer.js/commit/92f2d76188480d967e738a19cd508d0b94a31329))
- Fixed leaking options between recognizer instances ([#813](https://github.com/hammerjs/hammer.js/issues/813), [af32c9b](https://github.com/hammerjs/hammer.js/commit/af32c9bace3f04bb34bee852ff56a33cc8fc27cd))
- Fixed detection when element has no style attribute ( [5ca6d8c](https://github.com/hammerjs/hammer.js/commit/5ca6d8cbead02c71929a8073e95ddf98e11c0e06))

### 2.0.4, 2014-09-28
- Fix IE pointer issue. [#665](https://github.com/hammerjs/hammer.js/pull/665)
- Fix multi-touch at different elements. [#668](https://github.com/hammerjs/hammer.js/pull/668)
- Added experimental [single-user Touch input handler](src/input/singletouch.js). This to improve performance/ux when only a single user has to be supported. Plans are to release 2.1 with this as default, and a settings to enable the multi-user handler.

### 2.0.3, 2014-09-10
- Manager.set improvements. 
- Fix requireFailure() call in Manager.options.recognizers. 
- Make DIRECTION_ALL for pan and swipe gestures less blocking.
- Fix Swipe recognizer threshold option.
- Expose the Input classes.
- Added the option `inputClass` to set the used input handler.

### 2.0.2, 2014-07-26
- Improved mouse and pointer-events input, now able to move outside the window.
- Added the export name (`Hammer`) as an argument to the wrapper.
- Add the option *experimental* `inputTarget` to change the element that receives the events.
- Improved performance when only one touch being active.
- Fixed the jumping deltaXY bug when going from single to multi-touch.
- Improved velocity calculations.

### 2.0.1, 2014-07-15
- Fix issue when no document.body is available
- Added pressup event for the press recognizer
- Removed alternative for Object.create

### 2.0.0, 2014-07-11
- Full rewrite of the library.
