# Changelog

### 3.0.0-alpha.1, 2026-12-01

> **Breaking Release:** Hammer.js `3.0` is rewritten in **TypeScript**, ships as a **pure ES Module (`"type": "module"`)** with first-party `.d.ts` declarations and tree-shakeable named exports (plus an opt-in `hammerjs/global` browser global bundle), and targets **Baseline Widely available** browsers (`Chrome >= 111`, `Edge >= 111`, `Firefox >= 114`, `Safari >= 16.4`, `iOS >= 16.4`) with **ES2022** output, **Pointer Events only**, and **native CSS `touch-action` only**. See [MIGRATION.md](./MIGRATION.md) for the full `2.x` → `3.0` upgrade guide. Users who need ES5 output, CommonJS `require('hammerjs')` on Node `< 22.12`, legacy Touch/Mouse fallbacks, or the JS `touch-action` polyfill should stay on `hammerjs@2`.

##### Breaking Changes
- **TypeScript rewrite & pure ESM package (`"type": "module"`):** Rewrote the entire source tree in strict TypeScript (`src/*.ts`) built with `tsdown` (`rolldown` + `oxc`), publishing `dist/index.js` + `dist/index.d.ts` via `package.json` `"exports"`. Exported runtime surface is strictly lean and tree-shakeable: default (`Hammer`) and named `Hammer`, `Manager`, `Recognizer`, `SimpleRecognizer`, `Tap`, `Pan`, `Swipe`, `Pinch`, `QuickScale`, `Rotate`, `Press`, `VERSION`, plus public TypeScript types. Importing `hammerjs` never mutates `window.Hammer`.
- **Opt-in browser global build (`hammerjs/global`):** Standalone `<script>` / CDN global exposure (`window.Hammer`) is opt-in via `dist/hammer.global.js` (`"exports"."./global"`), `dist/hammer.global.min.js` (`"jsdelivr"` / `"unpkg"`), and `dist/hammer.global.d.ts`, with `"sideEffects": ["./dist/hammer.global.js", "./dist/hammer.global.min.js"]`. Dropped AMD/UMD and CommonJS wrappers.
- **Native ES2022 classes & `new Hammer(el)` required:** `Hammer` (a subclass of `Manager`), `Manager`, `Recognizer`, `SimpleRecognizer` (replacing `AttrRecognizer`), and all built-in recognizers (`Tap`, `Pan`, `Swipe`, `Pinch`, `QuickScale`, `Rotate`, `Press`) are native ES2022 classes and must be constructed with `new`. Dropped tuple syntax in `ManagerOptions.recognizers` (pass recognizer instances directly, e.g. `[new Pan()]`).
- **New `QuickScale` one-handed zoom recognizer (`QuickScale`, `QuickScaleEvent`, `QuickScaleOptions`):** Two-step tap + vertical drag zoom recognizer (disabled by default in the `Hammer` preset like `Pinch`/`Rotate`) that locks `ev.center` to the priming tap anchor, emits cumulative exponential `ev.scale` (`2 ** (dy / sensitivity)`, drag down zooms in, negative `sensitivity` inverts), and dynamically switches `touch-action` (`'manipulation'` while idle → `'pan-x'` only after the priming tap until `interval` expires or scaling finishes) so native vertical page scrolling remains intact.
- **Single event names & no sugar events:**
  - `Manager.on(event, handler, options?)` and `Manager.off(event, handler?)` accept a **single event name** only (no space-separated event lists like `'panstart panmove'`).
  - Removed directional and scale sugar events (`panleft`, `panright`, `panup`, `pandown`, `swipeleft`, `swiperight`, `swipeup`, `swipedown`, `pinchin`, `pinchout`) — inspect `ev.direction` on `pan*`/`swipe` and `ev.scale` on `pinch*` instead.
  - Removed the `hammer.input` meta-event — listen to native DOM Pointer Events (`pointerdown`/`pointermove`/`pointerup`/`pointercancel`) directly when raw pointer frames are needed.
- **Clean, immutable-per-emit `RecognizerEvent` payload:**
  - Every emitted event is a fresh plain-object `RecognizerEvent` snapshot (fixing shared-object `ev.type` clobbering across emits within a frame and eliminating cross-recognizer mutation leaks).
  - Replaced numeric `eventType`, `isFirst`, and `isFinal` with gesture-lifecycle `phase: 'start' | 'move' | 'end' | 'cancel'` (`GesturePhase`), derived from recognizer state (`began → 'start'`, `changed → 'move'`, `ended | recognized → 'end'`, `cancelled → 'cancel'`).
  - Replaced numeric `DIRECTION_*`, `STATE_*`, `INPUT_*`, and `TOUCH_ACTION_*` constants with string unions: `direction` is `'none' | 'left' | 'right' | 'up' | 'down'` (`GestureDirection`), and `Pan`/`Swipe` `direction` options accept `'all' | 'horizontal' | 'vertical' | 'left' | 'right' | 'up' | 'down'` or a `readonly CardinalDirection[]` array (`DirectionOption`).
  - Replaced signed `velocity` and deprecated `overallVelocity*` with unsigned `speed` (`Math.hypot(velocityX, velocityY)`) alongside signed `velocityX` and `velocityY`.
  - Uses a monotonic `DOMHighResTimeStamp` clock (`srcEvent.timeStamp` → `performance.now()`) for `timeStamp` and `deltaTime` instead of `Date.now()`.
  - Removed `offsetDirection`, `additionalEvent`, `changedPointers`, `maxPointers`, `pointerType`, and `ev.preventDefault()` from emitted `RecognizerEvent` objects (use `ev.pointers[0]?.pointerType` and `ev.srcEvent.preventDefault()`; `offsetDirection`, `changedPointers`, and `maxPointers` remain on `GestureFrame` for custom recognizer subclasses).
  - Scoped gesture-specific properties with typed `Manager.on()` / `Manager.off()` / `Manager.emit()` overloads (`RecognizerEventMap` + `RecognizerEventFor<S>` + `RecognizerMap`): `tapCount` only on `TapEvent` (`tap`, `doubletap`), `scale` only on `PinchEvent` (`pinch*`) and `QuickScaleEvent` (`quickscale*`), and `rotation` only on `RotateEvent` (`rotate*`).
- **Tightened public contract & TypeScript ergonomics:**
  - Made `Manager.element`, `Manager.options`, `Manager.recognizers`, `Manager.touchAction`, `Recognizer.manager`, `Recognizer.state`, `Recognizer.options`, and all built-in `static readonly defaults` read-only, with resolved non-optional option types on built-in recognizers and bivariant `EnableOption<TContext>` context inference.
  - Unified `Press` onto continuous recognizer states (`'possible'` → `'began'` (`press`) → `'ended'` (`pressup`) | `'cancelled'` (`presscancel`)), eliminating emission-time state mutation.
  - Collapsed `Manager.stop(force?: boolean)` to parameterless immediate `Manager.stop()`, removing legacy soft-stop state leakage.
  - Narrowed subclass extension hooks `Recognizer.process`, `Recognizer.emit`, and `SimpleRecognizer.test` (and built-in overrides) to `protected`, exposed `Recognizer.isActive()`, added `Manager.get<T>(name)` / `Manager.emit<TEvent>(event, data)` overloads and `RecognizerRef` autocomplete, and widened `getTouchAction()` to `readonly string[]`.
- **Pointer Events & native CSS `touch-action` only:**
  - Removed `TouchInput`, `MouseInput`, `TouchMouseInput`, `SingleTouchInput`, `PointerEventInput`, `Input`, `TouchAction` class exports, the `inputClass` option, IE10 `MSPointer*` names, and the JS `preventDefault()` `touch-action` polyfill.
  - Internalized `PointerTracker`, `GestureSession`, `VelocityTracker`, `EventEmitter`, and `InlineStyles` as clean single-responsibility internal modules.
- **Modern lifecycle & ergonomics:**
  - **Order-independent `requireFailure` & pairwise `recognizeWith`:** `Manager` caches a topological evaluation order for same-manager `requireFailure` links so required recognizers always run before their dependents regardless of registration order, enforces pairwise `recognizeWith` compatibility across all active recognizers (fixing 3+ recognizer non-transitive simultaneous graphs), cancels pending `requireFailure` dependents (`Tap`, `Press`, `QuickScale`) immediately when a required recognizer commits, and preserves terminal state (`'recognized'`/`'ended'`) if a recognizer disables itself inside its own emit handler.
  - **Lazy `window` pointer listeners:** `PointerTracker` attaches `pointermove` / `pointerup` / `pointercancel` / `blur` on `window` only while at least one pointer is active.
  - **`{ once: true }`:** `mc.on(event, handler, { once: true })` supports one-shot listeners with clean `off()` and `destroy()` teardown.
  - **Variadic batch methods:** `Manager.add(...recognizers)`, `Manager.remove(...recognizers)`, `Recognizer.recognizeWith(...others)`, `dropRecognizeWith(...others)`, `requireFailure(...others)`, and `dropRequireFailure(...others)` accept rest arguments directly and batch `touch-action` updates once per call.
  - **Removed public utility & DOM fallback legacy:** Dropped `Hammer.on`, `Hammer.off`, `Hammer.each`, `Hammer.merge`, `Hammer.extend`, `Hammer.assign`, `Hammer.inherit`, `Hammer.bindFn`, `Hammer.prefixed`, `Hammer.defaults`, and legacy IE/WebKit `cssProps` (`touchSelect`, `contentZooming`, `userDrag`).

##### Security, Performance & Bug Fixes
- **Event isolation & immutability:** Eliminated shared-object `ev.type` clobbering across emits within a frame, kept `Pan`'s axis-clamped direction local to `Pan` without mutating simultaneous `Rotate` frames, and tightened `ev.srcEvent` to `PointerEvent | FocusEvent`.
- **Lean DOM target resolution (`src/dom.ts`):** Consolidated `getWindowForElement()` and Shadow DOM/slot/iframe-aware `resolveEventTarget()` using native `Node.prototype.contains`, `getRootNode({ composed: true })`, and `srcEvent.composedPath()`.
- **CSS inline style management (`src/inline_styles.ts`):** Uses guarded `CSS.supports()` (jsdom-safe) and `CSSStyleDeclaration.setProperty()` / `removeProperty()`, preserving original inline values and `!important` priorities on restore.
- **Hot-path optimizations:** Copy-on-write `recognizers` list during recognition, skips event allocation when no listeners and `domEvents: false`, bounds velocity motion checks to the 100 ms horizon, and keeps plain `static readonly defaults` literals so ESM tree-shaking works with zero annotations.
- **Multi-pointer & pen fixes:** Uniform rebased `distance`/`angle` across 3+ fingers, chorded pen barrel-button checks via `!(ev.buttons & 1)`, and `SimpleRecognizer` `pointers: 0` continuity across partial liftoff.

##### Build, Tests & Bundle Size
- Replaced Grunt, ESLint, UglifyJS/Terser, QUnit, Puppeteer, `hammer-simulator`, and `jquery-hammerjs` with `tsdown` (`rolldown`), `oxlint --deny-warnings`, `publint`, TypeScript 7, and **Vitest 5 Browser Mode** (`@vitest/browser-playwright` + `@vitest/coverage-v8`), running in headless Chromium locally and across **Chromium, Firefox, and WebKit** in CI.
- Uses `"default"` export condition (enabling Node `>= 22.12` `require('hammerjs')` alongside pure ESM), ships `MIGRATION.md` in `"files"`, and drops consumer `"engines.node"` restrictions.
- Added package tests verifying ESM/SSR safety, `require('hammerjs')` interop, `HammerGlobal` `.d.ts` key parity, Rolldown tree-shaking, bundle-size budgets, stale-`dist/` detection, and external TypeScript consumer checks (`NodeNext` + `Bundler`).
- Measured bundle sizes vs `2.1.0-rc.3` (`33.3 kB` min / `11.2 kB` gzip):
  - Full browser global (`dist/hammer.global.min.js`): `26.66 kB` raw | `8.21 kB` gzip (`-27%`) | `7.47 kB` brotli
  - Tree-shaken ESM (`import { Manager, Pan }`, minified): `19.85 kB` raw | `6.53 kB` gzip (`-42%`) | `5.94 kB` brotli
  - TypeScript declarations (`dist/index.d.ts`): `27.07 kB` raw | `6.59 kB` gzip | `5.73 kB` brotli


### 2.1.0-rc.3, 2026-11-30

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
- Self-heal leaked pointers on primary `pointerdown` / fresh multi-touch start (including multi-touch `TouchInput` pruning and `TouchMouseInput` `_touchActive` timeout recovery) and cancel active `MouseInput` / `PointerEventInput` pointers on window `blur`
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
- Skip cloning `inputData` when a recognizer is statically disabled (and on non-end events in `SwipeRecognizer`) and guard async timers and secondary emits via `isRecognizerActive()` / `canContinueEmit()`

##### Manager
- Deduplicate identical handler registrations in `Manager.on()` and avoid per-emit closure/slice allocations in `Manager.emit()`
- Clear `session.curRecognizer` on cancel/fail/forced stop and reset blocked recognizers to `STATE_POSSIBLE`
- Construct `TouchAction` once after adding preset recognizers and resolve forward `recognizeWith`/`requireFailure` references in a second pass during `Manager` construction
- Clean up all incoming and outgoing `requireFailure` and `recognizeWith` links on `Manager.remove()` and `Manager.destroy()`, and guard emits/sets after `destroy()`

##### Touch-action
- Fast-path `TouchAction.preventDefaults()` when native `touch-action` is applied, cache parsed polyfill flags, and restore the element's original inline `touch-action` on `destroy()`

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
