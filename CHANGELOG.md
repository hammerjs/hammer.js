# Changelog

### Unreleased (2.1.0)

> **Consolidated migration notes (`2.0.x` → `2.1.0`):**
> - All existing `2.x` instance/session property names are preserved unmangled in `hammer.js`, `hammer.min.js`, `hammer.mjs`, and `hammer.min.mjs`. Removed internal/instance helpers: `TapRecognizer.prototype.failTimeout`, `PanRecognizer.pX`/`pY`, `TouchMouseInput.primaryTouch`, `session.pointerEvents`, and unexported `src/` helpers (`ifUndefined`, `inStr`, `inArray`, `toArray`, `uniqueArray`, `getVelocity`, `getRotation`, `getScale`, `simpleCloneInputData`).
> - Default computed `touch-action` for single-axis `Pan`/`Swipe` (including `new Hammer(el)`) changed from `pan-y`/`pan-x` to `pan-y pinch-zoom`/`pan-x pinch-zoom` when supported natively; `TapRecognizer.getTouchAction()` now returns `['none']` when `options.pointers > 1` (was `['manipulation']`).
> - `Hammer.QuickScale` (`enable: false`) is appended at `Hammer.defaults.preset[7]` (preserving `2.0.x` indices `0..6`); `preset[3]` (`Pan`) and `preset[6]` (`Press`) now include `'quickscale'` in their `requireFailure` tuple slot.
> - `session.curRecognizer` has been replaced by pairwise blocking (`isBlockingRecognizer()` / `isBlocked()`); internal `session.firstInput` → `session.startTime` and `session.lastInterval` → `session.velocitySamples`.
> - `Recognizer.requireFailure()` is strictly one-way (directed), and `Recognizer.dropRecognizeWith()` is symmetric (removes the link from both recognizers).
> - Velocity tracking uses recency-weighted 1st-order least-squares (`LSQ1`) with `PointerEvent.getCoalescedEvents()` sub-frame sampling; `SwipeRecognizer` defaults are `threshold: 30`, `maxVelocity: 80`, supports `pointers: 0`, sets `input.direction = input.offsetDirection` on emit, rejects drags paused `>40ms` before lift (previously used `overallVelocity`), and short-circuits `recognize()` on non-`INPUT_END` events before invoking dynamic `enable` predicates.
> - `TapRecognizer` initializes/resets `pTime` to `null` (was `false`), rejects boomerang drags (`session.maxDistance`), and rejects cross-`pointerType` multi-tap chaining (e.g., `touch` + `mouse`).
> - `MouseInput` and `PointerEventInput` bind start listeners via `evTarget` (was `evEl`) so `options.inputTarget` works across all drivers; `MouseInput` checks `ev.buttons` ahead of legacy `ev.which` when `typeof ev.buttons === 'number'` (synthetic `new MouseEvent('mousemove', { which: 1 })` must also pass `buttons: 1`); `PointerEventInput` drops unused `pointerout` from `POINTER_INPUT_MAP` in favor of `lostpointercapture`; `TouchInput` no longer auto-adopts orphan single-finger `touchmove` without a prior `touchstart`.
> - `getCenter()` returns sub-pixel floats instead of `Math.round()` integers; `Manager.on()` deduplicates identical `(event, handler)` pairs; `Manager.destroy()` clears `recognizers` (`length = 0`) and nulls `recognizer.manager`; `domEvents` now fire via `new win.Event(..., { bubbles: true, cancelable: true, composed: true })` (crossing Shadow DOM boundaries).
> - `Manager.oldCssProps` entries and `TouchAction.oldTouchAction` store `[value, priority]` tuples (preserving `!important`), backed by a `WeakMap` inline-style stack so out-of-order `Manager.destroy()` preserves surviving overlapping managers.
> - UMD export order in `hammer.suffix.js` prefers CommonJS (`module.exports`) before AMD (`define.amd`); `Hammer.on` / `Hammer.off` accept an optional 4th `options` parameter (e.g., `{ passive: true }`); `Hammer.bindFn` delegates directly to ES5 `Function.prototype.bind`; `deprecate()` no longer extracts stack traces.
> - Coordinate `@types/hammerjs` `2.1` definitions: named ESM exports (`import { Manager, Pan, Tap } from 'hammerjs'`), `QuickScale` / `QuickScaleOptions`, `STATE_PENDING`, `pointerTypes`, `maxVelocity`, `recognizers: false`, `cssProps: false`, broadened `EventTarget` constructor element type, optional 4th `options` arg on `Hammer.on`/`Hammer.off`, `TouchAction.destroy()`, `Input.reset()`, and `Recognizer.reset(keepPrimed)`.

##### Core Runtime & SemVer Fixes
- **Critical — `Input.domHandler` lifecycle guard:** Check `manager.element` before and after invoking `options.enable()` (restoring `v2.0.9` `#1342`/`#1016` safety) so destroying a manager inside `enable()` or invoking a retained `domHandler` post-`destroy()` never throws (`getRootNode` on `null`) or permanently leaks `window`/`document` listeners
- **Critical — `Hammer.inherit()` recursion fix:** Replace `this._super.*` calls in `Pan`, `Swipe`, `Pinch`, `Rotate`, and `QuickScale` with explicit base prototype calls (`AttrRecognizer.prototype.*` / `Recognizer.prototype.emit`) so `2.x` subclasses built with `Hammer.inherit()` no longer hit `RangeError: Maximum call stack size exceeded`
- **Touch-action & non-native scroll safety:** Clear stale `session.prevented` on `isFinal` and `stop(true)` so `PointerEventInput`'s `_touchFallback` does not block native touch scrolling after a gesture finishes; rebind touch listeners without wiping `targetIds` when `QuickScale` arms Tap 2 after an early `_primeTimer` on `document`/`window`; flush deferred `_pendingTouchSync` downgrades immediately on mid-session disable/reset; guard `syncTouchListeners()` post-`destroy()` and re-read `manager.element` after `this.compute()` in `TouchAction.set()`
- **Null-prototype maps & DOM clobbering:** Keep `TouchInput.targetIds` as `Object.create(null)` on single- and multi-touch starts (and align `visited` / `simultaneous` to null-prototype maps); cache native `Node.prototype.getRootNode`, `HTMLElement.prototype.style`, `Node.prototype.isConnected`, and `Document.prototype.visibilityState` getters via `getElementStyle()` / `isNodeConnected()` and guard `typeof CSS.supports === 'function'` against `<form>`/`document` clobbering
- **Re-entrancy & edge cases:** Reset `order[i]` in `Manager.recognize()` `finally` when `enable()` throws on `isFinal` with an active state or timer (`Press`/`QuickScale`, including `_primeTimer`); roll back `_primeTimer`/`_tap` if priming `touchAction.update()` throws in `QuickScale`; restore `Recognizer.set()` accepting `undefined`/`null` (`v2.0.10` SemVer); guard `Tap.emit()` against null `_input`, `Manager.destroy()` during construction, `QuickScale` `interval <= 0` priming flash, `TouchMouseInput` aborted-cancel cleanup & backward NTP clock jumps, `tryEmit()` live `_requiredBy` / `canContinueEmit()` checks between sibling cancels, and cross-manager `STATE_PENDING` `Tap` deferral
- **Dynamic `enable()`, input recovery & gesture accuracy:** Re-sync `touch-action` in `Input.domHandler` when dynamic `enable()` transitions `false → true` (and `true → false` after `stop()`), downgrade non-passive touch listeners immediately when `session.stopped === FORCED_STOP`, and clear stale `TouchAction._flags` when switching to native `touch-action`; re-check `manager.element`/`input.target` after `enable()` in `canContinueAfterCancel()` and reset `PointerEventInput` when dynamic `enable() → false` aborts after a primary-pointer purge; emit `INPUT_CANCEL` in `MouseInput` when a second left `mousedown` arrives after a missed `mouseup`; require `touch.target === ev.target` for `ShadowRoot` `TouchInput` enrollment so simultaneous foreign touches are excluded; clone `Tap.pCenter` against listener mutation and track `_moved` on `Tap` and `QuickScale` to reject out-and-back drags exceeding threshold; preserve the start anchor in `recordVelocitySample()` on `dt === 0` sole-sample pairs
- **Browser/OS interop, W3C spec & hot-path hardening:** Cancel active gestures on `pagehide` and unprevented `contextmenu` (and add `blur`/`pagehide`/`visibilitychange(hidden)` cancel to `TouchInput`/`SingleTouchInput`); key `PointerEvent`s by composite `(pointerType, pointerId)`; handle detached `document` `lostpointercapture` before `pointerTypes` filtering and cancel disconnected WebKit sibling pointers; support W3C PE L3 §5.2.3 chorded primary left-button press via `pointermove` (incl. coalesced `button: -1`); emit `INPUT_CANCEL` on leaked/duplicate pointer purges and purge stale `targetIds` on empty `ev.touches`; pre-filter delayed compat `mousedown` during active real mouse drags and roll back incoming `TouchMouseInput` children on cancel throws; track simultaneous closed-`ShadowRoot` touches across distinct slotted children; invalidate recycled `firstMultiple` primary-pair IDs on 3→2 end/cancel; stack inline `touch-action` & `cssProps` via `window.WeakMap` (`updateElementStyle`); align `TOUCH_ACTION_FLAG_MAP` to `DIRECTION_*` bits for physical unidirectional `pan-left`/`right`/`up`/`down` and 2F pinch restriction on `pan-x pan-y`; reject 2-sample capacitive lift-off peel and translate `srcEvent.timeStamp === 0` frames into a coherent session clock domain; keep `pointers: 0` `AttrRecognizer`s active across partial palm cancels; enforce `Tap` `maxDistance`, per-session `_matched`, and `pPointerType`; honor monotonic `srcEvent.timeStamp` across stalls, horizontal-disarm `_moved`, scale-exponent clamp, and Tap 2 throw rollback in `QuickScale`; guard detached `recognize()`/`tryEmit()`/`emit()`, throwing `preventDefault()` on `isFinal`, strict `Manager.get()`, explicit `undefined` options, `scheduleRecognize()` session/throw cleanup, and `tryEmit()` dependent-cancel throws
- **`2.0.10` parity & hot-path optimization:** Add `WINDOW_CANCEL_MAP` lookup and zero-allocation `hasAnyKey()` in `TouchInput`; keep lazy `cloneInputData()` for unmodified built-in recognizers (`isPureBuiltIn`, with pure `Pan.directionTest()`) while eagerly cloning `inputData` before `process()` for custom `Recognizer` subclasses and instance overrides; re-evaluate earlier blocked recognizers in topological order when a later active recognizer (such as `Press` on default `Hammer(el)`) cancels on the same frame so `Press` → `Pan` handoff does not drop the first move frame

##### Build, Packaging, CI/CD & Testing
- Extract ESM named-export keys directly from built `hammer.js` in a `vm` sandbox (guaranteeing exact runtime parity and rejecting ES2015 reserved words), normalize CRLF line endings in `readRel()`, append trailing newlines to minified bundles and sourcemaps, and resolve symlinks in `scripts/build.mjs`
- Export `./LICENSE.md` in `package.json`, bump `engines.node` to `>=14.13.0` (matching `"./src/*"` subpath patterns), document Vitest odd-major Node.js exclusion (`^22.13 || ^24 || >=26`) in `README.md` and `RELEASING.md`, prepend `npm run dist` to `test:node`, and sync `package-lock.json`
- Harden `release.yml` with commit-timestamp `SOURCE_DATE_EPOCH`, trailing ` - ` delimiter on banner greps, strict semver/branch regexes, full tarball `.tgz` SHA-256 verification across jobs, `ref: ${{ github.sha }}` in `publish`, and prerelease-safe npm version parsing; filter `fuzz.yml`/`ios.yml` `check-changes` to `event=schedule` and `status !== "ahead"`, inspect `previous_filename` on renames, tighten `vitest[^/]*\.mjs$`, drop unused `eslint.config.js` watches, parse optional iOS runtime patch versions and save the WDA cache only on `success()` in `ios.yml`, bind Appium to `127.0.0.1`, pin exact action version comments, and use `npx --no-install playwright`
- Remove hardcoded `host: true` from `vitest.config.mjs` (`test:manual` already passes `--host`), validate every token in `VITEST_BROWSERS`, restrict `/api/manual-info` to `GET`/`HEAD`, trim whitespace-only `FUZZ_SEED`, wrap E2E bundle loads inside `try`/`finally`, batch `realTapDouble` into a single Playwright command, forward optional deterministic CDP `timestamp`s for swipe fuzzing, assert `harness.browserErrors` and `rawPointerCount > 0` with IPC-safe outcome checks in iOS tests, fix manual pages (`simulator.html` driver remount + `doubleTap` `pos2`, `multitouch_edge.html` deferred 3→2 liftoff badge, `compute_touch_action.html` live `perRec` + 6-bit `_flags`, `multiple.html` `#proxyPad` label, `velocity_swipe.html` empty `getCoalescedEvents()` Hz sampling), and add `browser_os_interop.test.js` (`32` tests) & `toolkit_and_spec_contracts.test.js` (`14` tests)
- Audit and harden unit, fuzz, E2E, Node packaging, and iOS suites: remove impossible synthetic states and unused test helpers, modernize `tests/helpers/utils.js` synthetic DOM events to `composed: true` with W3C `button`/`isPrimary`/`pointerType` semantics, fix `tests/fuzz/oracles.js` `Press` FSM / `_primeTimer` / `session.prevented` quiescence checks and tautological dynamic `enable()` predicates, wrap fuzz `fc.property` blocks in `try`/`finally`, validate iOS harness `/reply` payloads / RPC timeout dequeuing / `_primeTimer` quiescence, and add CSP, exact `npm pack`, subpath export rejection, and `release.yml` dist-list parity checks
- **Built bundles:** `hammer.js` `175.89 kB` → **`hammer.min.js` `43.47 kB` (`14.87 kB` gzip, `13.43 kB` brotli)**; `hammer.mjs` `177.83 kB` → **`hammer.min.mjs` `44.82 kB` (`15.28 kB` gzip, `13.69 kB` brotli)**; `hammer.node.mjs` `2.32 kB` — all with unmangled `2.x` property names

### 2.1.0-rc.6, 2026-12-05

> **Migration notes (`2.0.x` → `2.1.0`):**
> - All existing `2.x` instance/session property names are preserved unmangled in `hammer.js` and `hammer.min.js` (the `_`-prefixing and UglifyJS `mangle.properties` changes from `2.1.0-rc.5` were reverted for SemVer compatibility).
> - `session.curRecognizer` has been replaced by pairwise blocking (`isBlockingRecognizer()` / `isBlocked()`).
> - `Recognizer.requireFailure()` is now strictly one-way (directed), and `Recognizer.dropRecognizeWith()` is symmetric (removes the link from both recognizers).
> - Velocity tracking now uses recency-weighted 1st-order least-squares (`LSQ1`) with `PointerEvent.getCoalescedEvents()` sub-frame sampling, and `SwipeRecognizer` defaults are updated (`threshold: 30`, `maxVelocity: 80`).
> - `Hammer.QuickScale` (`enable: false`) is appended at `Hammer.defaults.preset[7]`, preserving `2.0.x` preset indices `0..6`.
> - Coordinate `@types/hammerjs` `2.1` definitions (`QuickScale`, `STATE_PENDING`, `pointerTypes`, `maxVelocity`, `recognizers: false`) when publishing `2.1.0` final.

##### SemVer Compatibility Restored
- Revert the 29 `_`-prefixed internal property renames and disable UglifyJS `mangle.properties` introduced in `2.1.0-rc.5`, restoring `domHandler`, `handlers`, `oldCssProps`, `id`, `simultaneous`, `requireFail`, `pTime`, `pCenter`, `count`, `store`, `pressed`, `lastEv`, `targetIds`, `started`, `lastTouches`, `appliedNative`, `oldTouchAction`, `session.prevInput`, `firstMultiple`, `offsetDelta`, `prevDelta`, `stopped`, `prevented`, `startTime`, `velocitySamples`, `baseScale`, `baseRotation`, `startDist`, and `startAngle` (`7f02714`)
- Move `[QuickScaleRecognizer, { enable: false }]` from `Hammer.defaults.preset[2]` to index `7` so `2.0.x` preset indices `0..6` remain unchanged

##### Security & Runtime Hardening
- **QuickScale & non-native `touch-action` (`document`/`window`):** Defer non-passive → passive touch listener downgrades (`_pendingTouchSync`) until `isFinal` so mid-session `QuickScale` disarming never drops active pointers or swallows distant taps/`Press`; guard null `_anchor` in `emit()`, `sensitivity === 0` (returns scale `1`), and backward `timeStamp` on the second tap
- **Recognizer linking & state machine:** Restore `instanceof Recognizer` check in `getRecognizerByNameIfManager()` (preventing unresolved strings on unattached recognizers from corrupting `requireFail` / `simultaneous`); reject self-links (`other !== this`) in `recognizeWith()` / `requireFailure()`; restore `canContinueEmit()` checks across `Recognizer.emit()` and `SwipeRecognizer.emit()`; emit synthetic `STATE_CANCELLED` (`isFirst: false`, `isFinal: false`, stripping the winner's `additionalEvent`) for active continuous `_requiredBy` dependents before resetting, snapshotting `_requiredBy.slice()` against mutation
- **Re-entrancy & listener throws:** Add `canContinueAfterCancel()` guards after cancel emits in `TouchMouseInput` and `PointerEventInput` primary-pointer purges; wrap `isFinal` recognition and `hammer.input` emits in `try/finally` so throwing listeners still reset unvisited recognizers/timers (`Press`, `QuickScale`) and flush `_pendingTouchSync`; snapshot `manager`/`session` around `enable` callbacks and `process()` in `Recognizer.recognize()` and re-check `manager`/`element`/`stopped` in `isRecognizerActive()`
- **Manager & UMD safety:** Early-return on post-`destroy()` `set()`, `add()`, `on()`, and `emit()`; guard `undefined` arguments in `on()`/`off()`; guard missing `target.dispatchEvent` in `triggerDomEvent()`; restore `try { window[exportName] = Hammer; } catch (e) {}` and null-safe `window`/`document`/`module`/`navigator` checks for frozen globals and non-browser SSR sandboxes
- **DOM clobbering & prototype pollution:** Cache native DOM prototype getters (`nodeType`, `parentNode`, `ownerDocument`, `assignedSlot`, `defaultView`, `host`) in `hasParent()` and `getWindowForElement()` (handling slotted `Text` nodes and same-origin iframes); use null-prototype maps (`Object.create(null)`) for `handlers`, `oldCssProps`, `TOUCH_ACTION_MAP`, `TOUCH_INPUT_MAP`, `POINTER_INPUT_MAP`, `MOUSE_INPUT_MAP`, `targetIds`, and `activeIds`; reject `''` and `Object.prototype` keys in `prefixed()`
- **Touch-action & velocity:** Attach an auxiliary non-passive `touchmove` fallback listener on `PointerEventInput` when `SUPPORT_TOUCH && !appliedNative && _flags`; prioritize `pinch-zoom` over `pan-x`/`pan-y` in `cleanTouchActions()` even without native support; schedule/cancel iOS WebKit `requestAnimationFrame` commits on the element's owning window (`getWindowForElement`) with a function guard; restore `dt < -VELOCITY_HORIZON_MS` backward-jump resets in `src/velocity.js` and non-negative wall-clock clamps (`deltaTime`, `Tap`, `Press`, `QuickScale`)
- **Manual test pages:** Fix `nested.html` cross-manager `requireFailure()`, replace `innerHTML` with safe DOM APIs in `simulator.html` / `input.html`, and drop cleartext `http://` asset URLs
- **Built bundles:** `hammer.js` `144.48 kB` → **`hammer.min.js` `35.80 kB` (`12.31 kB` gzip, `11.11 kB` brotli)**; `hammer.mjs` `146.42 kB` → **`hammer.min.mjs` `37.15 kB` (`12.72 kB` gzip, `11.37 kB` brotli)**; `hammer.node.mjs` `2.32 kB` — all with unmangled `2.x` property names

##### CI/CD, Tooling & Testing
- Harden `.github/workflows/{ci,release,fuzz,ios}.yml` with `npm ci --ignore-scripts`, scoped `permissions`, concurrency group in `fuzz.yml`, 7-day artifact retention, and 7-day Dependabot cooldowns; pin `ios.yml` to `appium@4.0.2`, `xcuitest@13.8.6`, and SHA-256-verified prebuilt `appium-webdriveragent@17.2.1` plus a `fuzz_seed` `workflow_dispatch` input (`3369a4a`)
- Enable `"noUnusedLocals": true` in `tsconfig.json`; reject non-numeric `FUZZ_SEED` values in `vitest.config.mjs` and `tests/ios/ios_safari.test.js`; seed `npm run test:coverage` (`FUZZ_SEED=${FUZZ_SEED:-20261204}`); add `"quickscale"` and `"zoom"` package keywords
- Fix `t=0` timestamp clamping in `runSyntheticTouchTrace()`, `triggerSyntheticPoints()`, and coalesced fuzz events (and forward-port `runSyntheticTrace` timestamp fixes to `3.0.0`); stabilize CDP fast-swipe E2E test with explicit monotonic CDP timestamps; replace unconditional second-click retry in `real_pointer.test.js` with an explicit WebKit omitted-`pointerdown` resync; test all built UMD (`hammer.js`, `hammer.min.js`) and ESM (`hammer.mjs`, `hammer.min.mjs`) bundles across real browser gestures
- Convert all 21 remaining `setTimeout` Promise unit tests (plus `gestures.test.js` and `nested_recognizers.test.js`) to deterministic Vitest fake timers
- Add standalone `hammer.mjs` and minified `hammer.min.mjs` (+ `hammer.min.mjs.map`) ES module bundles (`default` + all static named exports, preserving `window.Hammer` for `2.x` `import 'hammerjs'` compatibility), plus a tiny `hammer.node.mjs` wrapper under `exports['.'].node.import` eliminating Node mixed `require`/`import` dual-package instance splits, wired via `"type": "commonjs"`, `"module"`, and a backwards-compatible `"exports"` map preserving legacy `2.x` subpaths (`./hammer`, `./hammer.js`, `./hammer.min.js`, `./src/*`, `./package.json`)
- Make build banner dates deterministic UTC with strict `SOURCE_DATE_EPOCH` support in `scripts/build.mjs`, normalize `repository.url` to `git+https://...` (0 `publint` errors/warnings/suggestions), and declare `vite` explicitly in `devDependencies` for `npm run test:manual`
- Modernize `tests/manual/` for iOS Safari & Android Chrome (adding `index.html` hub, `quick_scale.html`, `velocity_swipe.html`, `multitouch_edge.html`, `edge_cases.html` with live self-checks, bundle switcher for `hammer.js`/`hammer.min.js`/`hammer.mjs`/`hammer.min.mjs`, driver override, and `npm run test:manual` Vite LAN dev server with `src/` watch rebuilds)
- Add `package-lock.json` sync, unmangled `hammer.min.js` `2.x` property checks, frozen/null global UMD sandbox tests, and `tests/unit/regressions.test.js` covering all hardening fixes and exact boundary/`pen` conditions (`c54da3c`)

### 2.1.0-rc.5, 2026-12-04

##### Features
- Add `Hammer.QuickScale` one-handed double-tap-and-drag zoom recognizer (disabled by default in `Hammer.defaults.preset`, linked ahead of `pan` and `press` via `requireFailure`) and export `Hammer.STATE_PENDING` (`64`), locking `ev.center` to the priming tap anchor and scaling exponentially (`2 ** (dy / sensitivity)`)

##### Recognizers
- Enforce minimum pointer counts (`_minPointers: 2` on `Pinch` and `Rotate`, `1` otherwise) when `pointers: 0`, and stay in `STATE_BEGAN | STATE_CHANGED` on partial multi-finger liftoff while at least `_minPointers` remain active
- Keep `Press` active without redundant `press` re-emits on pointer movement and handle partial liftoff cleanly when `pointers: 0`
- Handle trailing finger movement/liftoff and `pointers: 0` liftoff consistently in `Tap`
- Evaluate same-manager `requireFailure` chains in cached topological order (`getEvalOrder()`) so blockers always run before dependents regardless of registration order
- Set `input.direction = input.offsetDirection` on `Swipe` emit and keep `AttrRecognizer` / `Manager` state-machine blocking driven solely by `isBlocked()` (removing redundant `session.curRecognizer`)

##### Input
- Lazily attach window and `visibilitychange` listeners on `MouseInput` and `PointerEventInput` only while pointers are active (keeping `SingleTouchInput` window listener eager for `window` targets)
- Cancel active gestures on `dragstart` (unless `defaultPrevented`), `visibilitychange` (`hidden`), and document-targeted `lostpointercapture` (detached captured nodes)
- Preserve the last tracked `(clientX, clientY)` on iOS Safari `pointercancel` frames when Safari zeros coordinates to `(0, 0)`
- Emit `INPUT_CANCEL` in `TouchMouseInput` when touch takes over an active mouse session or an abandoned touch session expires past `DEDUP_TIMEOUT`
- Support Shadow DOM retargeting and slotted children via shared `isInShadowTarget()` (`composedPath()` + `getRootNode()`) in both `computeInputData()` and `TouchInput`
- Drop synthetic-only/unreachable guards (duplicate `Touch.identifier` maps already prevented by W3C `TouchList`; backward wall-clock clamps were temporarily dropped here and restored in `2.1.0-rc.6`)
- Use `Date.now()` directly instead of a module-cached reference so fake timers work against the built `hammer.js` / `hammer.min.js` bundles too

##### Manager & Touch-action
- Preserve original inline CSS `!important` priorities when applying and restoring `cssProps` and `touch-action` (using `[value, priority]` backup tuples via `getCssProp()` / `setCssProp()`)
- Flush iOS WebKit's touch event region with a single `requestAnimationFrame` when dynamically toggling native `touch-action`
- Narrow `pinch-zoom` composition order cleanly in `cleanTouchActions()` (preserving native `pinch-zoom` with JS polyfill fallback when unsupported)

##### Bundle Size & Internal Simplification
- *(Reverted in `2.1.0-rc.6` for `2.x` SemVer compatibility)* Prefix internal/private properties with `_` and enable UglifyJS `mangle.properties` (`regex: /^_/`, reserving `_super` and `_timer`) plus `compress.passes: 2` (`compress.passes: 2` kept)
- Extract velocity tracking into `src/velocity.js`, move internal-only prototype helpers to module-private functions, unify `TouchAction.set()`, and deduplicate async timer completion (`scheduleRecognize()`)
- Switch subclass constructors from `Base.apply(this, arguments)` to named-parameter `Base.call(this, ...)`
- **Minified bundle (`rc.5`, superseded in `2.1.0-rc.6`):** `hammer.min.js` trimmed from `37.44 kB` (`38,335 B`, immediately after porting `QuickScale` + `3.0.0` fixes) down to `30.31 kB` (`31,040 B` min, `11.13 kB` gzip, `10.04 kB` brotli); build script now reports brotli size alongside minified and gzipped sizes

##### Tooling, Types & Testing
- Replace Grunt, QUnit, and jQuery test harness with Node build scripts (`scripts/build.mjs` + `magic-string`) and Vitest 5 + Playwright (Chromium, Firefox, WebKit)
- Port cross-browser real-pointer E2E suite, `fast-check` synthetic/legacy/CDP fuzz suites (fixing `t=0..1ms` timestamp clamping in `runSyntheticTrace()`), and live iOS Safari Appium/XCUITest simulator suite (`11/11` passing incl. `QuickScale`)
- Modernize CI, nightly fuzz/iOS, and OIDC Trusted Publishing release workflows
- Add full JSDoc coverage across `src/` with shared compact `@typedef`s in `src/types.js` and TypeScript 7 (`tsc --noEmit` / `checkJs`) verification in `lint` and `test`

### 2.1.0-rc.4, 2026-12-02

##### Recognizers
- Return clean terminal `STATE_ENDED` and `STATE_CANCELLED` states in `AttrRecognizer` without leaking `STATE_BEGAN` / `STATE_CHANGED` bits
- Immediately cancel armed `_requiredBy` dependents when a required recognizer commits in `Recognizer.requireFailure()`
- Preserve terminal `STATE_RECOGNIZED` when a committing recognizer disables itself inside its own handler

##### Input
- Compute `distance` and `angle` consistently from rebased `(deltaX, deltaY)` across single- and multi-touch transitions (fixes 3→2 finger liftoff jumps)
- Unify non-touch release checks in `PointerEventInput` to `!(ev.buttons & 1)`, fixing stylus tip lift while holding a barrel button (`buttons === 2`)
- Drop redundant single-touch `hasParent()` check in `TouchInput` (also fixes single-touch on slotted light-DOM children inside closed Shadow DOM)
- Treat `sourceCapabilities.firesTouchEvents` as authoritative when present in `TouchMouseInput` so explicit `firesTouchEvents: false` mouse clicks are not suppressed for 2.5s
- Self-heal stale `started` state in `SingleTouchInput` on unrelated fresh `touchstart` (stopping the abandoned session), clear stale `session.prevInput` on fresh target starts, and compute `isFirst` cleanly when another finger rests outside the target
- Wrap `hammer.input` emits inside `try ... finally` in `inputHandler()` so `session.prevInput` stays consistent if a listener throws

##### Manager & Touch-action
- Exempt 2-finger pinch-zoom in the JS `TouchAction` polyfill for compound `pan-x pinch-zoom` / `pan-y pinch-zoom` (e.g. `new Hammer(document)` / `new Hammer(window)`)
- Preserve `Hammer.defaults.preset.concat(...)` preset-override compatibility during `Manager` construction and make `Manager.destroy()` idempotent

##### Internal Simplification
- Remove unused internal helpers (`ifUndefined`, `inStr`, `inArray`, `toArray`, `uniqueArray`, `simpleCloneInputData`, `hasSamePrimaryPointerPair`, `canContinueEmit`, `updateInputListeners`, `getTouchActionProps`), redundant state flags (`PressRecognizer._recognized`, `TouchMouseInput._touchActive`), and unreachable/test-only guards (net −250 lines in `src/`)

### 2.1.0-rc.3, 2026-12-01

##### Input
- Self-heal `TouchMouseInput` `_touchActive` mouse deadlock after `DEDUP_TIMEOUT` when a `touchend`/`touchcancel` is dropped, and check synthetic touch events before timeout self-healing
- Prune leaked `targetIds` in `TouchInput` on multi-touch start
- Cache multi-touch `startDist` and `startAngle`, fix `normalizePointerType` string lookup, reuse single-pointer arrays in `MouseInput` / `PointerEventInput`, and align velocity tracker horizon/cap

##### Recognizers
- Skip cloning `inputData` on non-end events in `SwipeRecognizer`, flatten `AttrRecognizer.process()`, simplify `PinchRecognizer.emit()` comparisons, and clear `PressRecognizer._input` after invalidation
- Enforce `canContinueEmit()` against mid-emit recognizer removal, disabling, or reset

##### Manager & Touch-action
- Clear `session.curRecognizer` on forced `Manager.stop(true)`, reset blocked recognizers to `STATE_POSSIBLE`, preserve loop index on mid-cycle `Manager.remove()`, and destroy `TouchAction` before restoring `cssProps` in `Manager.destroy()`
- Construct `TouchAction` once after adding preset recognizers (removing `Manager._batching`) and cache parsed `TouchAction` polyfill flags

##### Internal Simplification
- Replace `createMap()` with plain objects (including `TOUCH_ACTION_MAP`), drop redundant non-loop `hasOwnProperty` and developer-input guards, and deduplicate `TOUCH_INPUT_MAP`

### 2.1.0-rc.2, 2026-11-29
- Re-release of `2.1.0-rc.1` with no code changes (initial `2.1.0-rc.1` release workflow failed)

### 2.1.0-rc.1, 2026-11-29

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
