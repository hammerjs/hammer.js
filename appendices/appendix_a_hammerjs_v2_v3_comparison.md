<!-- Appendix A · Comparative Library Audit | Chapter A | Internal Section Prefix: §9 -->
> **Appendix A · Comparative Library Audit · Chapter A** *(Internal section prefix: `§9`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 9: Hammer.js v3 (`Hammer.css` Branch) — Production Pointer-Events Gesture Engine Audit

> **Isolation Note:** All core chapters (`Part 1`–`Part 7`) are standalone, library-independent references. This appendix isolates the concrete comparison against **Hammer.js** across its `v2.0.x` legacy line, `v2.1.0-rc.3` (2026-11-30), and the `v3.0.0-alpha.1` TypeScript / Pointer Events rewrite (`Hammer.css` branch, 2026-12-01) so maintainers can evaluate defaults, abstractions, and browser-quirk guards without coupling the reference manual to a single API.

### Evolution Snapshot: Hammer.js `v2.0.8` → `v2.1.0-rc.3` → `v3.0.0-alpha.1`

*Sources: [CHANGELOG.md](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/CHANGELOG.md), [MIGRATION.md](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/MIGRATION.md), and [package.json](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/package.json).*

| Dimension | `v2.0.8` (Legacy Baseline) | `v2.1.0-rc.3` (2026-11-30) | `v3.0.0-alpha.1` (`Hammer.css`, 2026-12-01) |
|---|---|---|---|
| **Module / Language** | ES5 JS, UMD / CJS / AMD, mutates `window.Hammer` | ES5 JS, UMD / CJS / AMD (`"sideEffects": true`, Node `>= 14`) | Strict TypeScript 7, ES2022 **pure ESM** + first-party `.d.ts` + opt-in `hammerjs/global` IIFE |
| **Browser Target** | Legacy IE9/10+, iOS 5+, Android 4+ | Same legacy fallback compatibility | **Baseline Widely available**: `Chrome/Edge >= 111`, `Firefox >= 114`, `Safari/iOS >= 16.4` |
| **Input Pipeline** | `TouchInput`, `MouseInput`, `TouchMouseInput`, `PointerEventInput` (incl. `MSPointer*`) | Same drivers + chorded `buttons`, Shadow DOM `composedPath()`, passive listeners when native `touch-action` active | **Pointer Events only** (`PointerTracker`); dropped all legacy Touch/Mouse/IE10 drivers |
| **`touch-action`** | Native CSS + JS `preventDefault()` polyfill | Adds `pinch-zoom` preservation & dynamic `CSS.supports('touch-action', ...)` validation | **Native CSS `touch-action` only**; dropped JS polyfill |
| **Velocity Tracker** | 25 ms delta slice (`Date.now()`) | Recency-weighted **LSQ1** linear regression + `getCoalescedEvents()` (capped 250 Hz) + `srcEvent.timeStamp` | Same recency-weighted **LSQ1** in 32-slot `Float64Array` (`100 ms` horizon, `40 ms` stop reset, `endSample()` peel-off filter) |
| **Clock / `timeStamp`** | `Date.now()` (wall clock, non-monotonic) | `srcEvent.timeStamp` fallback | Monotonic `DOMHighResTimeStamp` (`srcEvent.timeStamp` → `performance.now()`) |
| **Swipe Defaults** | `threshold: 10 px`, `velocity: 0.3 px/ms`, no `maxVelocity` | `threshold: 30 px`, `velocity: 0.3 px/ms`, **`maxVelocity: 80 px/ms`**, projected onto `offsetDirection` | Same (`30 px`, `0.3 px/ms`, `80 px/ms`); removed `swipeleft`/sugar events |
| **Recognizers** | `Tap`, `Pan`, `Swipe`, `Pinch`, `Rotate`, `Press` | Same + sync `Press` (`time: 0`), rotation `±180°` unwrap & midpoint pair rebasing | Adds **`QuickScale`** (one-handed tap-and-drag exponential zoom); unified `Press` continuous states (`press`/`pressup`/`presscancel`) |
| **`requireFailure` Semantics** | Bidirectional coupling, order-sensitive | Strictly **one-way (directed)** (`_requiredBy` cleanup) | One-way + cached **DFS topological evaluation order** + immediate pending-dependent cancel |
| **Event Payload** | Shared mutable object, numeric `DIRECTION_*`/`STATE_*`/`INPUT_*` bitmasks | Same public shape + sub-pixel `getCenter()` | Fresh plain-object immutable snapshot per emit, string unions (`phase`, `direction`), unsigned `speed`, typed per-gesture payloads |
| **Bundle Size (min / gzip)** | — | `33.3 kB` / `11.2 kB` | Global `26.66 kB` / `8.21 kB` (`-27%`); tree-shaken `Manager + Pan` `19.85 kB` / `6.53 kB` (`-42%`) |
| **Test Infrastructure** | Grunt, QUnit, Puppeteer, `hammer-simulator` | QUnit 3 + CDP real multi-touch E2E (`test-cdp-touch`) + SSR test | Vitest 5 Browser Mode (Playwright Chromium/Firefox/WebKit), `fast-check` fuzzing, **real iOS 26 XCTest** suite |

---

> **Audit Metadata**
> - **Repository:** repository root (`hammer.js`)
> - **Branch:** `Hammer.css`
> - **Commit:** `795a6c46f26107917e23cc1bbe5aa63a7166000e` (`feat(manager): export defaultPointerFilter as default for pointerFilter`, 2026-12-03)
> - **Package Version:** `3.0.0-alpha.1` ([`package.json`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/package.json#L5))
> - **Source Footprint:** 24 TypeScript files (`3,145` total lines via `wc -l`) under [`src/`](https://github.com/hammerjs/hammer.js/tree/795a6c46f26107917e23cc1bbe5aa63a7166000e/src)
> - **Mode:** Strictly read-only technical audit; zero repository files modified.

---

## 9.1 High-Level Overview & v3 (`Hammer.css`) Scope

Hammer.js `3.0.0-alpha.1` is a ground-up strict TypeScript rewrite of Hammer.js `2.x` targeting **Baseline Widely available** browsers with pure **ES Modules** (`"type": "module"`), bundled first-party `.d.ts` declarations (`stripInternal: true`), standard **W3C Pointer Events only**, and **native CSS `touch-action` only** ([`package.json`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/package.json#L8-L15), [`README.md`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/README.md#L121-L136), [`MIGRATION.md`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/MIGRATION.md#L1-L12)).

| Dimension | Exact Specification | Source |
|---|---|---|
| Browser targets (`browserslist`) | `Chrome >= 111`, `Edge >= 111`, `Firefox >= 114`, `Safari >= 16.4`, `iOS >= 16.4` | [`package.json`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/package.json#L9-L15) |
| Language & TS flags | ES2022 target, `strict`, `noImplicitOverride`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `allowImportingTsExtensions`, `isolatedModules`, `stripInternal` | [`tsconfig.json`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tsconfig.json#L2-L19) |
| Module exports | `"."` → `./dist/index.js` + `./dist/index.d.ts` (zero `window.Hammer` side effect; supports Node `>= 22.12` `require(esm)` via `"default"` condition); `"./global"` → opt-in IIFE `./dist/hammer.global.js` + `./dist/hammer.global.d.ts` | [`package.json`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/package.json#L39-L57), [`tsdown.config.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tsdown.config.ts#L67-L95) |
| Toolchain | `tsdown` (`rolldown`), TypeScript 7, `oxlint --deny-warnings`, `publint`, Vitest 5 Browser Mode (`@vitest/browser-playwright` + `fast-check`), V8 coverage | [`package.json`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/package.json#L63-L93) |
| Legacy removals vs v2 | Removed `TouchInput`, `MouseInput`, `TouchMouseInput`, `SingleTouchInput`, `PointerEventInput`, `MSPointer*`, JS `preventDefault()` `touch-action` polyfill, AMD/UMD/CJS, numeric `DIRECTION_*`/`STATE_*`/`INPUT_*`/`TOUCH_ACTION_*` constants, sugar events (`panleft`, `swipeup`, `pinchin`, `hammer.input`), space-separated event lists, and `ev.preventDefault()` | [`MIGRATION.md`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/MIGRATION.md#L27-L76), [`CHANGELOG.md`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/CHANGELOG.md#L7-L38) |
| Out of scope | Desktop trackpad pinch-to-zoom (`wheel` events with `ev.ctrlKey === true`) — requires a separate `wheel` listener | [`README.md`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/README.md#L129) |
| Enforced bundle-size budgets | ESM raw ≤ `62,000 B` (gzip ≤ `16,500 B`, brotli ≤ `14,500 B`); global min IIFE raw ≤ `30,500 B` (gzip ≤ `9,200 B`, brotli ≤ `8,500 B`); `index.d.ts` raw ≤ `28,000 B` (brotli ≤ `6,000 B`); tree-shaken `Manager + Pan` brotli `< 0.92 ×` global min | [`tests/node/package.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/node/package.test.ts#L264-L274) |
| Enforced V8 coverage thresholds | Statements `96%`, branches `95%`, functions `98%`, lines `96%` (excluding `src/global.ts` and `*.d.ts`) | [`vitest.config.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/vitest.config.ts#L37-L50) |
| CI test matrix | Chromium, Firefox, WebKit via Playwright on `ubuntu-latest` + real iOS Simulator Mobile Safari via Appium XCUITest on `macos-15` + nightly `fast-check` synthetic & CDP fuzzing | [`.github/workflows/ci.yml`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/.github/workflows/ci.yml#L44-L55), [`.github/workflows/ios.yml`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/.github/workflows/ios.yml#L99-L150) |

---

## 9.2 Core Architecture & Module Inventory

### End-to-End Event Pipeline

```mermaid
flowchart LR
    DOM["DOM Events<br/>(target: pointerdown;<br/>lazy window: pointermove/up/cancel,<br/>lostpointercapture, dragstart, blur;<br/>document: visibilitychange)"]
    PT["PointerTracker<br/>src/pointer_tracker.ts"]
    MGR["Manager / Hammer<br/>src/manager.ts, src/hammer.ts"]
    GS["GestureSession<br/>src/gesture_session.ts"]
    VT["VelocityTracker<br/>src/velocity_tracker.ts"]
    GEO["geometry.ts & dom.ts"]
    REC["Recognizer Graph<br/>topological evalOrder +<br/>pairwise isBlocked()"]
    RE["createRecognizerEvent()<br/>src/recognizer_event.ts"]
    EE["EventEmitter & optional<br/>composed DOM Event"]
    TA["computeTouchAction() +<br/>InlineStyles (+ iOS rAF flush)"]

    DOM --> PT
    PT -->|"PointerSnapshot + GesturePhase"| MGR
    MGR --> GS
    GS <--> VT
    GS --> GEO
    GS -->|"immutable GestureFrame"| MGR
    MGR --> REC
    REC -->|"tryEmit() / completeAsync()"| MGR
    MGR --> RE --> EE
    REC -.->|"getTouchAction() / set()"| TA
    MGR -.->|"updateTouchAction()"| TA
```

### Complete `src/` Module Table

| File | Lines | Visibility / Exports | Single Responsibility |
|---|---:|---|---|
| [`src/index.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/index.ts#L1-L52) | 51 | Public ESM entry | Re-exports default `Hammer` + named `Hammer`, `Manager`, `defaultPointerFilter`, `Recognizer`, `SimpleRecognizer`, `Pan`, `Pinch`, `Press`, `QuickScale`, `Rotate`, `Swipe`, `Tap`, `VERSION`, and all public TS types. Zero global side effects. |
| [`src/global.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/global.ts#L1-L32) | 31 | Opt-in IIFE entry | Subclasses `Hammer` as `HammerGlobal` attaching static namespace mirrors (`VERSION`, `Manager`, `defaultPointerFilter`, `Recognizer`, `SimpleRecognizer`, all 7 recognizers) to `window.Hammer` when `typeof window !== 'undefined'`. |
| [`src/hammer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/hammer.ts#L1-L45) | 44 | Public class `Hammer` | Thin subclass of `Manager` that injects `createDefaultRecognizers()` when `options?.recognizers === undefined` (`L12-L44`). |
| [`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L1-L580) | 579 | Public class `Manager` + types | Orchestrates `PointerTracker`, `GestureSession`, `InlineStyles`, `EventEmitter`, cached topological evaluation order (`requireFailure`), pairwise exclusivity (`recognizeWith`), async completion (`completeAsync`), dynamic `touch-action` (+ iOS WebKit rAF flush), and full teardown (`destroy`). |
| [`src/pointer_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L1-L334) | 333 | Internal class `PointerTracker`; exports `defaultPointerFilter`, `GesturePhase`, `PointerFilter` | Pure Pointer Events listener manager: admission filtering, lazy `window`/`document` binding, opt-in `setPointerCapture` without nested stealing, primary-pointer leak purging, W3C `button` → `buttons` bitmask termination, zeroed `pointercancel` coord recovery, `dragstart`/`blur`/`visibilitychange`/`lostpointercapture` cancellation. |
| [`src/gesture_session.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L1-L235) | 234 | Internal class `GestureSession`; exports `GestureFrame` | Cross-frame session state for one interaction (first pointer down until last pointer up/cancel). Computes rebased `deltaX`/`deltaY`, `center`, `distance`, `angle`, `offsetDirection`, primary-pair rebased `scale` & unwrapped `rotation`, `maxPointers`, `deltaTime`, and velocity via `VelocityTracker`. |
| [`src/velocity_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L1-L241) | 240 | Internal class `VelocityTracker` | 32-slot `Float64Array` ring buffer computing recency-weighted 1st-order least-squares (`LSQ1`) velocity in `px/ms`, with guarded `getCoalescedEvents()` ingestion, VSync duplicate suppression, pause reset, and liftoff peel-off protection. |
| [`src/recognizer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L1-L305) | 304 | Public abstract class `Recognizer` + types | Base 8-state FSM, `set()`, `recognizeWith`/`dropRecognizeWith` (bidirectional), `requireFailure`/`dropRequireFailure` (directed), `canEmit()`, `tryEmit()` (including cancelling pending dependents and self-disable preservation), paired event emission order, and subclass hooks (`process`, `emit`, `emitEvent`, `completeAsync`, `getTouchAction`, `reset`). |
| [`src/recognizer_event.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer_event.ts#L1-L106) | 105 | Public types `RecognizerEvent`, `GestureDomEvent`, etc. | `createRecognizerEvent()` builds a fresh immutable plain-object snapshot per emit (`L66-L95`); `triggerDomEvent()` dispatches `{ bubbles: true, cancelable: true, composed: true }` DOM `Event` using the target's realm `Event` constructor with `event.gesture = data` (`L19-L23`, `L100-L105`). |
| [`src/touch_action.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/touch_action.ts#L1-L81) | 80 | Internal helpers; exports `TouchAction` type | `computeTouchAction()` merges enabled recognizer tokens with `CSS.supports()` checks (`L19-L66`); `getDirectionTouchAction()` maps internal direction bitmasks to inverted CSS scroll-allow tokens (`L71-L80`). |
| [`src/geometry.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/geometry.ts#L1-L119) | 118 | Internal math; exports `Point`, `CardinalDirection`, `GestureDirection`, `DirectionOption` | Internal bitmasks (`DIR_LEFT=1`, `DIR_RIGHT=2`, `DIR_UP=4`, `DIR_DOWN=8`), sub-pixel `getCenter()`, `getDirection()`, `pointerDistance()`, `pointerAngle()`, `normalizeAngle()`, `matchesDirection()`, `resolveDirection()`. |
| [`src/inline_styles.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/inline_styles.ts#L1-L112) | 111 | Internal class `InlineStyles`; exports `CssProps` | Applies inline CSS via `setProperty()` with `''` / `'-webkit-'` probing guarded by `CSS.supports()`, snapshots `[value, priority]` once on first write, restores single or all properties cleanly including `!important`. |
| [`src/event_emitter.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/event_emitter.ts#L1-L87) | 86 | Internal class `EventEmitter` | Deduplicated `Map<string, ListenerEntry[]>` supporting `{ once: true }`, copy-on-write mutation on `on`/`off`, `active` flags for re-entrancy-safe zero-allocation `emit()`. |
| [`src/dom.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/dom.ts#L1-L51) | 50 | Internal DOM helpers | Cross-iframe `getWindowForElement()` (`L8-L13`) and Shadow DOM / `<slot>`-aware `resolveEventTarget()` (`L18-L50`). |
| [`src/utils.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/utils.ts#L1-L35) | 34 | Internal helpers | `isEnabled()` (allocation-free boolean/predicate evaluator), `assignDefined()` (`Object.hasOwn` shallow copy skipping `undefined`), `supportsCss()` (`CSS.supports` guard for jsdom/SSR). |
| [`src/env.d.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/env.d.ts#L1-L2) | 1 | Build-time ambient type | Declares `const __PKG_VERSION__: string` replaced by `tsdown`/`vitest`. |
| `src/recognizers/*.ts` (8 files) | 744 | Public classes | `SimpleRecognizer` (`simple.ts`) plus 7 concrete recognizers (`pan.ts`, `pinch.ts`, `press.ts`, `quick_scale.ts`, `rotate.ts`, `swipe.ts`, `tap.ts`). |

### `ManagerOptions` Defaults ([`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L81-L112), [`#L150-L158`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L150-L158))

| Option | Default | Notes |
|---|---|---|
| `domEvents` | `false` | When `true`, also dispatches composed `GestureDomEvent` on `frame.target` before firing `EventEmitter` listeners (`L546-L549`). |
| `touchAction` | `'compute'` | Automatic computation via `computeTouchAction()`, or explicit CSS `touch-action` string. |
| `enable` | `true` | Boolean or `(manager: Manager) => boolean`. |
| `pointerFilter` | `defaultPointerFilter` | `(ev) => ev.pointerType === 'touch' || ev.button === 0`; evaluated on `pointerdown` only. |
| `pointerCapture` | `false` | Opt-in `Element.setPointerCapture()` on `pointerdown`. |
| `inputTarget` | `null` | Falls back to `element` for `pointerdown` binding (`opts.inputTarget \|\| element`). |
| `cssProps` | `{ userSelect: 'none', touchCallout: 'none', tapHighlightColor: 'rgba(0,0,0,0)' }` | Pass `false` to opt out; restored on `destroy()` or `set({ cssProps })`. |
| `recognizers` | `undefined` (empty `[]` in `Manager`; preset in `Hammer`) | Rejected by `Manager.set()` (`recognizers?: never`, `L228`); mutate via `add()` / `remove()`. |

### `Hammer` Default Preset ([`src/hammer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/hammer.ts#L12-L29))

Registration order is `[rotate, pinch, quickscale, pan, swipe, doubletap, tap, press]` (`L28`). Note commit `ec15a10` explicitly ordered `Pan` before `Swipe`.

- **Disabled by default (`enable: false`):** `rotate`, `pinch`, `quickscale` (`L13-L15`).
- **Direction override:** `pan` and `swipe` are instantiated with `direction: 'horizontal'` (overriding their standalone default `'all'`) so native vertical page scroll (`pan-y pinch-zoom` or `pan-y`) stays intact (`L16-L17`).
- **Default `doubletap`:** `new Tap({ event: 'doubletap', taps: 2 })` (`L19`).
- **Default links (`L22-L26`):**
  - `pinch.recognizeWith(rotate)` (bidirectional)
  - `pan.recognizeWith(swipe)` (bidirectional)
  - `doubletap.recognizeWith(tap)` (bidirectional — **not** `tap.requireFailure(doubletap)`, so single `tap` emits with zero delay on both taps of a double-tap unless the caller opts in!)
  - `pan.requireFailure(quickscale)` (one-way: `pan` waits for armed `quickscale` to fail)
  - `press.requireFailure(quickscale)` (one-way: `press` waits for armed `quickscale` to fail)

### `RecognizerEvent` Allocation & Property Surface ([`src/recognizer_event.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer_event.ts#L28-L95))

`Manager.emitFrame()` (`src/manager.ts#L524-L528`) skips creating `RecognizerEvent` objects entirely when `!this.options.domEvents && !this.events.has(event)`. When emitted, every event gets a fresh plain object with 16 base fields: `type`, `target`, `srcEvent`, `phase`, `timeStamp`, `deltaTime`, `pointers`, `center`, `deltaX`, `deltaY`, `distance`, `angle`, `velocityX`, `velocityY`, `speed`, `direction`. Gesture-specific fields are strictly scoped:
- `TapEvent`: `tapCount` (`tap`, `doubletap`)
- `PinchEvent`: `scale` (`pinch*`)
- `QuickScaleEvent`: `scale` (`quickscale*`), plus `center` overridden to the priming tap anchor
- `RotateEvent`: `rotation` (`rotate*`)

---

## 9.3 Complete Recognizer Catalog & Exact Default Options

All built-in recognizers inherit `enable: true` from [`Recognizer.defaults`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L49) via `{ enable: true, ...ctor.defaults }` ([`src/recognizer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L74)).

### Master Default Options Table

| Class (Base) | File & Lines | Option | Default | Unit / Type | `Hammer` Preset Override |
|---|---|---|---:|---|---|
| **`Recognizer`** *(abstract)* | [`src/recognizer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L48-L49) | `enable` | `true` | `boolean \| fn` | — |
| **`SimpleRecognizer`** (`Recognizer`) | [`src/recognizers/simple.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/simple.ts#L13-L19) | `pointers` | `1` | count (`0` = `>= minPointers`, `minPointers = 1`) | — |
| **`Pan`** (`SimpleRecognizer`) | [`src/recognizers/pan.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/pan.ts#L50-L56) | `event` | `'pan'` | `string` | `'pan'` |
| | | `threshold` | `10` | CSS `px` | `10` |
| | | `pointers` | `1` | count (`0` = `>= 1`) | `1` |
| | | `direction` | `'all'` | `DirectionOption` | `'horizontal'` |
| **`Swipe`** (`Recognizer`) | [`src/recognizers/swipe.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/swipe.ts#L26-L34) | `event` | `'swipe'` | `string` | `'swipe'` |
| | | `threshold` | `30` | CSS `px` | `30` |
| | | `velocity` | `0.3` | `px/ms` (`= 300 px/s`) | `0.3` |
| | | `maxVelocity` | `80` | `px/ms` (`= 80,000 px/s`; `0` disables cap) | `80` |
| | | `direction` | `'all'` | `DirectionOption` | `'horizontal'` |
| | | `pointers` | `1` | count (`0` = any count) | `1` |
| **`Tap`** (`Recognizer`) | [`src/recognizers/tap.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/tap.ts#L33-L42) | `event` | `'tap'` | `string` | `'tap'` / `'doubletap'` |
| | | `pointers` | `1` | count (`0` = any count) | `1` |
| | | `taps` | `1` | count | `1` / `2` |
| | | `interval` | `300` | `ms` | `300` |
| | | `time` | `250` | `ms` | `250` |
| | | `threshold` | `9` | CSS `px` | `9` |
| | | `posThreshold` | `10` | CSS `px` | `10` |
| **`Press`** (`Recognizer`) | [`src/recognizers/press.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/press.ts#L20-L26) | `event` | `'press'` | `string` | `'press'` |
| | | `pointers` | `1` | count (`0` = any count) | `1` |
| | | `time` | `251` | `ms` (`<= 0` fires synchronously) | `251` |
| | | `threshold` | `9` | CSS `px` | `9` |
| **`Pinch`** (`SimpleRecognizer`) | [`src/recognizers/pinch.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/pinch.ts#L24-L31) | `event` | `'pinch'` | `string` | `'pinch'` (`enable: false`) |
| | | `threshold` | `0` | ratio delta `\|scale - 1\|` | `0` |
| | | `pointers` | `2` | count (`0` = `>= 2`; `minPointers = 2`) | `2` |
| **`Rotate`** (`SimpleRecognizer`) | [`src/recognizers/rotate.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/rotate.ts#L24-L31) | `event` | `'rotate'` | `string` | `'rotate'` (`enable: false`) |
| | | `threshold` | `0` | degrees (`deg`) | `0` |
| | | `pointers` | `2` | count (`0` = `>= 2`; `minPointers = 2`) | `2` |
| **`QuickScale`** (`Recognizer`) | [`src/recognizers/quick_scale.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/quick_scale.ts#L39-L48) | `event` | `'quickscale'` | `string` | `'quickscale'` (`enable: false`) |
| | | `threshold` | `10` | CSS `px` (Euclidean distance) | `10` |
| | | `interval` | `300` | `ms` (tap1 `end` → tap2 `start`) | `300` |
| | | `time` | `250` | `ms` (priming tap duration) | `250` |
| | | `tapThreshold` | `9` | CSS `px` (priming tap slop) | `9` |
| | | `posThreshold` | `25` | CSS `px` (tap1 → tap2 distance) | `25` |
| | | `sensitivity` | `150` | CSS `px` per `2×` scale (`< 0` inverts) | `150` |

### Exact Recognition Predicates, Inequalities, Emitted Events & `touch-action`

| Recognizer | Kind | Exact Activation / Match Inequalities | Emitted Events (Exact Order) | `getTouchAction()` |
|---|---|---|---|---|
| **`Pan`** | Continuous | `optDirection !== 0`, pointer count matches, `distance > threshold` (where `distance` is `\|deltaX\|` for horizontal-only, `\|deltaY\|` for vertical-only, else Euclidean `frame.distance`), `matchesDirection(optDirection, offsetDir)` ([`pan.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/pan.ts#L62-L83)) | `began`: `panstart`, `pan`<br/>`changed`: `panmove`, `pan`<br/>`ended`: `pan`, `panend`<br/>`cancelled`: `pan`, `pancancel` | `getDirectionTouchAction(direction)`: horiz → `['pan-y']`, vert → `['pan-x']`, both → `['pan-y', 'pan-x']` (merges to `'none'`), empty → `[]` ([`pan.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/pan.ts#L58-L60)) |
| **`Swipe`** | Discrete (`phase === 'end'` only) | `pointers === 0 ? pointers.length === changedPointers.length : (pointers.length === pointers && maxPointers === pointers)`, `matchesDirection(optDir, offsetDirection)`, `frame.distance > threshold`, `axisVelocity > velocity`, `(!maxVelocity \|\| axisVelocity <= maxVelocity)` where `axisVelocity` is signed projection onto `offsetDirection` ([`swipe.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/swipe.ts#L40-L71)) | `recognized`: `swipe` (with `direction: frame.offsetDirection` override if different from `frame.direction`) | Same as `Pan` via `getDirectionTouchAction()` ([`swipe.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/swipe.ts#L36-L38)) |
| **`Tap`** | Discrete (sync, or async via `setTimeout(interval)` when `requireFail.size > 0`) | On `phase === 'end'`: `frame.distance < threshold`, `frame.deltaTime < time`, pointer count + `maxPointers` match; consecutive tap continues iff `elapsed >= 0 && elapsed < interval` (measured `prevEnd → curEnd`) and `hypot(dx, dy) < posThreshold`; fires when `count % taps === 0` ([`tap.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/tap.ts#L60-L122)) | `recognized`: `${event}` (`tap` / `doubletap`) with `{ tapCount: this.count }` | `pointers > 1 ? ['none'] : ['manipulation']` ([`tap.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/tap.ts#L49-L51)) |
| **`Press`** | Continuous (timed) | `frame.distance < threshold`, `pointers === 0 \|\| pointers.length === pointers`. On `phase === 'start'`: if `time <= 0`, synchronous `'began'`; else arms `setTimeout(time)` returning `'possible'` (and overrides `isPending()` to `this.timer !== null`). Subsequent moves/partial ends update cached `this.frame` & `this.startNow` (`L71-L77`). ([`press.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/press.ts#L33-L79)) | `began`: `press` (with `timeStamp` & `deltaTime` shifted by `performance.now() - startNow`)<br/>`ended`: `pressup`<br/>`cancelled`: `presscancel` (does **not** emit base `press` on end/cancel!) | `[]` (inherits default → `'auto'`) ([`recognizer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L286-L288)) |
| **`Pinch`** | Continuous | `super.test(frame)` (`minPointers = 2`) and `(isActive() \|\| Math.abs(frame.scale - 1) > threshold)` ([`pinch.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/pinch.ts#L37-L40)) | `pinchstart`/`pinch`, `pinchmove`/`pinch`, `pinch`/`pinchend`, `pinch`/`pinchcancel` (`+ { scale }`) | `['none']` ([`pinch.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/pinch.ts#L33-L35)) |
| **`Rotate`** | Continuous | `super.test(frame)` (`minPointers = 2`) and `(isActive() \|\| Math.abs(frame.rotation) > threshold)` ([`rotate.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/rotate.ts#L37-L40)) | `rotatestart`/`rotate`, `rotatemove`/`rotate`, `rotate`/`rotateend`, `rotate`/`rotatecancel` (`+ { rotation }`) | `['none']` ([`rotate.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/rotate.ts#L33-L35)) |
| **`QuickScale`** | 2-session Continuous | **Prime (`end`):** 1 pointer, `maxPointers === 1`, `distance < tapThreshold`, `deltaTime < time`.<br/>**Arm (`start`):** 1 pointer, same `pointerType`, `timeStamp >= tapTime`, `timeStamp - tapTime < interval`, `hypot(center - tapCenter) < posThreshold` → `'pending'`.<br/>**Begin (`move` while armed):** `distance > threshold` and `\|deltaY\| >= \|deltaX\|` (45° vertical cone; horizontal drags disarm immediately → `'failed'`). ([`quick_scale.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/quick_scale.ts#L87-L178)) | `quickscalestart`/`quickscale`, `quickscalemove`/`quickscale`, `quickscale`/`quickscaleend`, `quickscale`/`quickscalecancel` (`+ { scale, center: anchor }`) | **Dynamic:** `isBlockingTouch() ? ['none'] : ['manipulation']`, where `isBlockingTouch()` is `primeTimer !== null \|\| (armed && tapPointerType !== 'mouse')` ([`quick_scale.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/quick_scale.ts#L59-L65)) |

### Subtle Recognizer Mechanics Worth Highlighting

- **`Pan` single-axis direction clamping** ([`src/recognizers/pan.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/pan.ts#L28-L45), [`#L85-L88`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/pan.ts#L85-L88)): On `panstart` (`state === 'began'`), `useOffset = true` derives direction from cumulative `deltaX`/`deltaY`. On `panmove`/`panend`, if a horizontal-only `Pan` receives an instantaneous velocity direction of `'up'` or `'down'`, it projects onto `frame.velocityX || frame.deltaX` (returning `'left'`/`'right'`/`'none'`); symmetrically for vertical-only. The override is passed via `extra` so simultaneous recognizers (e.g. `Rotate`) never see a mutated `GestureFrame`. After a `> 40 ms` pause, `frame.direction` is `'none'` and is preserved as `'none'`.
- **`SimpleRecognizer` `pointers: 0` partial-liftoff continuity** ([`src/recognizers/simple.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/simple.ts#L40-L42)): When `options.pointers === 0` and one of several pointers lifts (`phase === 'end'`), it stays `'changed'` (emitting `*move`) as long as `(pointers.length - changedPointers.length) >= minPointers` (`1` for `Pan`, `2` for `Pinch`/`Rotate`).
- **`Tap` trailing-finger guard for multi-pointer taps** ([`src/recognizers/tap.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/tap.ts#L70-L80)): On a 2- or 3-finger tap with staggered `pointerup` events, the *first* liftoff has `pointers.length === reqPointers` and recognizes (or enters `'pending'`). Subsequent liftoffs of the remaining fingers (`pointers.length < reqPointers && maxPointers === reqPointers`) preserve `'pending'` if still within `validTouchTime && validMovement`, rather than clearing the pending timer.
- **`QuickScale` exponential scale & slop-subtracted `anchorY`** ([`src/recognizers/quick_scale.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/quick_scale.ts#L83-L85), [`#L114-L117`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/quick_scale.ts#L114-L117)):
  ```ts
  this.anchorY = (frame.center.y - frame.deltaY) + Math.sign(frame.deltaY) * Math.min(absY, threshold);
  this.scale = 2 ** ((frame.center.y - this.anchorY) / this.options.sensitivity);
  ```
  Using `Math.min(absY, threshold)` handles angled vertical drags (e.g., 17° off vertical where Euclidean `distance = 10.25 > 10` while `|deltaY| = 9.8 < 10`) without overshooting the finger position and causing an inverted initial scale (`scale` starts cleanly at `1.0`!). Notice `ev.center` is locked to `this.anchor` (the priming tap's release center) on every emitted event, including `quickscalecancel`. Also, mouse priming skips `primeTimer` and `updateTouchAction()` completely (`L168`) to avoid needless style churn while still supporting mouse QuickScale. And if `primeTimer` fires early due to main-thread jank while a hardware `pointerdown` timestamp is still `< interval`, `tapTime`/`tapCenter` are intentionally *not* cleared by the timer callback (`L169-L172`), so the second touch still arms cleanly!
- **Note on `CHANGELOG.md` drift:** [`CHANGELOG.md`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/CHANGELOG.md#L11) still describes `QuickScale` switching `touch-action` to `'pan-x'`, whereas commit `e8660a1` updated [`src/recognizers/quick_scale.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/quick_scale.ts#L64) to return `['none']` (documented accurately in [`README.md`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/README.md#L79)).

---

## 9.4 Exact `VelocityTracker` Algorithm ([`src/velocity_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L1-L241))

### Configuration Constants & Storage

| Constant | Value | Meaning | Line |
|---|---:|---|---|
| `VELOCITY_HORIZON_MS` | `100` ms | Lookback window `[newestTime - 100, newestTime]` included in regression & motion checks | [`L10`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L10) |
| `VELOCITY_ASSUME_STOPPED_MS` | `40` ms | Gap `dt > 40 ms` between consecutive samples resets the buffer (pointer assumed stopped) | [`L11`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L11) |
| `VELOCITY_MIN_COALESCED_INTERVAL_MS` | `4` ms | Minimum spacing between ingested `getCoalescedEvents()` samples (`≤ 250 Hz` cap so 1000 Hz gaming mice/screens don't evict the 100 ms horizon out of the 32-slot buffer) | [`L12`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L12) |
| `VELOCITY_MIN_SAMPLE_INTERVAL_MS` | `1` ms | Minimum spacing between stored adjacent samples | [`L13`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L13) |
| `VSYNC_DUPLICATE_WINDOW_MS` | `20` ms | Max lag where an outer `pointermove` with identical `(x, y)` to the last recorded coalesced point is suppressed as a VSync-delayed duplicate | [`L15`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L15) |
| `CAPACITY` | `32` (`MASK = 31`) | Power-of-two ring buffer (`Float64Array` × 3: `t`, `x`, `y`); zero-allocation bitmask indexing | [`L17-L27`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L17-L27) |

- **Units:** Signed `velocityX`, `velocityY`, and unsigned `speed = Math.sqrt(vx*vx + vy*vy)` are all in **`px/ms`** (CSS pixels per millisecond; **multiply by `1000`** to compare against `px/s` engines like Android/Chromium/Gecko/UIKit/Flutter).
- **Reused output object:** `this.estimate` (`L30`) is mutated in place by `compute()` (`L216-L220`) to eliminate per-frame heap allocations; `GestureSession.createFrame()` destructures primitives out immediately.

### Sample Ingestion Rules

1. **`addSample(timeStamp, x, y)`** ([`L44-L72`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L44-L72)):
   - Note inputs are **rebased session `deltaX`, `deltaY`** (not raw `clientX`/`clientY`) so pointer-count centroid shifts never produce fake velocity spikes!
   - Computes `dt = timeStamp - t[lastIdx]`:
     - `dt > 40` → `reset()` and write as fresh sample `size = 1`.
     - `dt < 0` → discard (backward clock jump / out-of-order hardware timestamp).
     - `0 <= dt < 1` → sub-ms deduplication: if `dt === 0 || size > 1`, overwrite `x[lastIdx], y[lastIdx]` in place keeping `t[lastIdx]` fixed (preserves initial anchor when `size === 1 && 0 < dt < 1`, while collapsing same-frame staggered multi-pointer ticks like `5016.0` and `5016.05`).
     - Otherwise `1 <= dt <= 40`: append to ring buffer, advancing `head` when `size === 32`.
   - **Invariant:** Every stored pair of adjacent samples satisfies `1 <= t[i] - t[i-1] <= 40` (strictly increasing).

2. **`addMoveSample(srcEvent, singlePointer, timeStamp, x, y)`** ([`L78-L123`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L78-L123)):
   - Invoked by `GestureSession` only when `phase === 'move'` **and** `!(prevFrame && (prevFrame.phase === 'end' || prevFrame.phase === 'cancel'))` ([`src/gesture_session.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L143-L146)) so the first re-anchored move after a partial liftoff/cancel skips stale pre-rebase coalesced points.
   - Guarded sub-frame ingestion runs only when `singlePointer === true && srcEvent.timeStamp > 0` and `pe.getCoalescedEvents?.()` (Safari 18.2+) returns `length > 1`.
   - Reconstructs session-space coordinates via `cx = x + (c.clientX - pe.clientX)`, `cy = y + (c.clientY - pe.clientY)` (`L103-L104`).
   - Admits coalesced entry `c` iff:
     - `c.timeStamp > 0`
     - `1 <= (timeStamp - c.timeStamp) <= 100`
     - `(c.timeStamp - latestT) >= 4`
   - Skips recording the outer `(timeStamp, x, y)` sample iff `lastRecordedT !== -1 && lastRecordedX === x && lastRecordedY === y && (timeStamp - lastRecordedT) <= 20` (`L113-L119`).

3. **`endSample(timeStamp, x, y)` — Capacitive Peel-Off Protection** ([`L130-L149`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L130-L149), [`L223-L239`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L223-L239)):
   - If `dt > 40 ms`: calls `reset()` → velocity is `0` (user paused before lifting).
   - Else appends the liftoff sample **only if** all three hold:
     1. `dt >= 1 ms`
     2. `x !== lastX || y !== lastY`
     3. `this.size < 3 || !this.hasRecentMotion(lastT, lastX, lastY)` (scans backward down to `cutoff = lastT - 100 ms`).
   - **Effect:** Normal drags/flicks with `≥ 3` samples and prior motion **ignore the `pointerup` coordinate**, preventing capacitive fingertip peel-off reversals (e.g. a −9 px backward tick at liftoff) from corrupting flick velocity. Meanwhile, 1-frame flicks (`start → end`), 2-sample flicks (`start → move → end`), and stationary-hold-then-flick liftoffs (`size >= 3` with zero prior displacement inside the 100 ms horizon) *are* recorded accurately.

### Recency-Weighted LSQ1 Regression ([`L155-L221`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L155-L221))

- If `size < 2`: returns `{ velocityX: 0, velocityY: 0, speed: 0 }`.
- Walks backward from `len - 1` to find the earliest `startOffset` with `t_newest - t[startOffset] <= 100`. By the ingestion invariant (`1 <= dt <= 40`), `startOffset <= len - 2` and $\text{span} = t_{\text{newest}} - t_{\text{oldest}} \ge 1$.
- **2 samples (`len - startOffset === 2`):** Exact secant slope:
  $$v_x = \frac{x_{\text{newest}} - x_{\text{oldest}}}{\text{span}}, \qquad v_y = \frac{y_{\text{newest}} - y_{\text{oldest}}}{\text{span}}$$
- **$\ge 3$ samples:** Translates origin to the newest sample $(t_n, x_n, y_n)$ and normalizes time onto $[-1, 0]$ for numerical conditioning:
  $$\tau_i = \frac{t_i - t_n}{\text{span}} \in [-1, 0], \qquad u_i = 1 + \tau_i \in [0, 1], \qquad w_i = 0.1 + 0.9\,u_i^2 \in [0.1, 1.0]$$
  Notice the newest sample ($i = n$) contributes $w_n = 1, \tau_n = 0, \Delta x_n = 0, \Delta y_n = 0$, so sums are seeded with `sw = 1` and all other accumulators `0` (`L184-L190`). Accumulating for $i \in [\text{startOffset}, n-1]$:
  $$S_w = \sum w_i, \quad S_t = \sum w_i \tau_i, \quad S_{tt} = \sum w_i \tau_i^2, \quad S_x = \sum w_i (x_i - x_n), \quad S_{tx} = \sum w_i \tau_i (x_i - x_n)$$
  and solving the 2×2 weighted linear least-squares normal equations (strictly positive denominator $S_w S_{tt} - S_t^2 > 0$ by Cauchy–Schwarz because $w_i \ge 0.1$ and $\tau_i$ are strictly increasing):
  $$v_x = \frac{S_w S_{tx} - S_t S_x}{\text{span}\cdot(S_w S_{tt} - S_t^2)}, \qquad v_y = \frac{S_w S_{ty} - S_t S_y}{\text{span}\cdot(S_w S_{tt} - S_t^2)}$$

*(Note: Commit `f7b4041` removed `Number.isFinite` input guards and `denom > 1e-12` checks as redundant for real browser `PointerEvent`s with strictly increasing timestamps.)*

---

## 9.5 `PointerTracker`, `GestureSession` & Geometry Math

### `PointerTracker` ([`src/pointer_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L1-L334))

- **Admission (`defaultPointerFilter`, `L15-L16`):**
  ```ts
  export const defaultPointerFilter: PointerFilter = (ev) =>
      ev.pointerType === 'touch' || ev.button === 0;
  ```
  Evaluated **only on `pointerdown`** (`L254`). Replaces v2/early-v3 `pointerTypes` array (commits `b0a0557`, `795a6c4`), allowing callers to admit middle-click (`button === 1`), right-click (`button === 2`), stylus eraser (`button === 5`), filter child elements via `closest()`, check modifiers, or reject palms.
- **W3C `button` → `buttons` bitmask (`L32-L40`, `L275`):**
  - `touch` pointers always store mask `0` (skip bitmask release checks).
  - Non-touch pointers store: `button === 1 → 4` (middle), `button === 2 → 2` (right), `button >= 0 → 1 << button` (e.g. left `0 → 1`, eraser `5 → 32`), `button < 0 → 0` (synthetic).
  - On `pointermove`, if `mask !== 0 && !(pe.buttons & mask)`, `PointerTracker` promotes `phase = 'end'`, removes the pointer, and calls `releaseCapturedPointers([pe])` (`L283-L288`).
- **Lazy global listener lifecycle (`L50-L57`, `L161-L183`, `L306-L310`):** Only `pointerdown` is permanently attached to `target`. While `store.length > 0`, `pointermove`, `pointerup`, `pointercancel`, `lostpointercapture`, `dragstart`, and `blur` are attached to the target's owning `Window` (`getWindowForElement`), plus `visibilitychange` on `win.document`. All are removed immediately once `store.length === 0`.
- **Opt-in `pointerCapture` (`L59`, `L105-L128`, `L149-L159`, `L312-L314`, commit `307fb78`):**
  - Default `false` so clickable nested controls (`<button>`, `<a>`, `<input>`, `<label>`) keep native `click` and `:hover` intact ([`README.md`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/README.md#L97)).
  - Uses a module-level `CAPTURED_EVENTS = new WeakSet<Event>()` so when nested `Manager`s both enable `pointerCapture: true`, the inner manager captures on `pointerdown` first and the outer manager **does not steal capture** during bubble.
  - Explicitly releases via `hasPointerCapture(id)` + `releasePointerCapture(id)` (inside `try/catch`) on `stop()`, `set({ pointerCapture: false })`, `blur`/`visibilitychange`/`dragstart`, stale primary purge, lost button-mask synthetic `'end'`, `reset()`, and `destroy()`. Normal `pointerup`/`pointercancel` rely on implicit browser release.
  - Duck-types `typeof (target as Element).setPointerCapture === 'function'` (`L61-L63`) so `window`/`document` targets safely skip capture.
- **Primary pointer leak purging (`purgeStalePrimaryPointers`, `L185-L216`, `L259`):** Per W3C Pointer Events, a primary `pointerdown` (`pe.isPrimary === true`) cannot coexist with another active pointer of the *same* `pointerType`. Any leaked pointers of that `pointerType` are spliced out, released from capture, and emitted as a synthetic `'cancel'` frame before processing the new `pointerdown`, while leaving active pointers of *other* `pointerType`s (e.g., simultaneous pen + touch) intact. Re-checks `this.destroyed`, `this.target !== target`, and whether a newly swapped `this.pointerFilter` now rejects `pe` (`L211-L215`).
- **Snapshot-before-splice & exception safety (`L297-L321`):** `store` removes ending/cancelling pointers and unbinds window listeners *before* invoking `this.callback(phase, snapshot)`, while `pointers` holds a shallow copy (or reuses the 1-element `changed` array) including the ending/cancelling pointer. Thus a throwing listener never leaves stuck pointers behind.
- **Monotonic timestamps (`L27-L29`):** `ev.timeStamp > 0 ? ev.timeStamp : performance.now()`.

### `GestureSession` & `geometry.ts` Math ([`src/gesture_session.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L64-L234), [`src/geometry.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/geometry.ts#L41-L100))

| Quantity | Formula / Exact Behavior | Notes / Edge Cases |
|---|---|---|
| **Centroid (`center`)** | Single pointer: `{ x: p0.clientX, y: p0.clientY }`; Multi-pointer: `{ x: (Σ clientX) / n, y: (Σ clientY) / n }` | Preserves full IEEE-754 sub-pixel precision (no `Math.round`). Frozen to `prevFrame.center` when `isMultiEnd` (`prevFrame !== null && pointers.length > 1 && (phase === 'end' \|\| phase === 'cancel')`, [`L107-L108`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L107-L108)). |
| **Delta re-anchoring (`deltaX`, `deltaY`)** | On `!prevFrame \|\| phase === 'start' \|\| prevFrame.phase === 'end' \|\| prevFrame.phase === 'cancel'`: set `anchor = center`, `baseDelta = prevFrame ? prevFrame.delta : 0`. Then `delta = isMultiEnd ? prevFrame.delta : baseDelta + (center - anchor)` | Storing `baseDelta` separately from `anchor` (commit `2d17e2e`, [`L69-L72`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L69-L72), [`L111-L118`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L111-L118)) guarantees exact preservation across re-anchor without `100 - (100 - 1/3) !== 1/3` 1-ULP drift. |
| **Slop subtraction** | **None** in `GestureSession` (`deltaX`/`deltaY`/`distance` remain cumulative from start). | Only **`QuickScale`** subtracts slop via `anchorY` ([`src/recognizers/quick_scale.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/quick_scale.ts#L115)). |
| **`distance` & `angle`** | `Math.sqrt(dx*dx + dy*dy)` and `Math.atan2(dy, dx) * (180 / Math.PI)` ∈ `[-180, 180]` (`0°` = right, `+90°` = down) | Computed from rebased `(deltaX, deltaY)` so multi-finger down/up sequences (e.g. 3-finger tap) see `distance = 0` ([`L171-L172`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L171-L172)). |
| **Direction tie-breaking** | `x === 0 && y === 0` → `'none'`; `Math.abs(x) >= Math.abs(y)` → `x < 0 ? 'left' : 'right'`; else `y < 0 ? 'up' : 'down'` | Exact `45°` diagonal ties resolve horizontally (`>=`, [`src/geometry.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/geometry.ts#L64-L72)). |
| **Frame `direction` fallback** | `getDirection(vx, vy)`. On `phase === 'move'` if `'none'`, falls back to `getDirection(dx - prev.dx, dy - prev.dy)`, then `prev.direction`. On `'cancel'`, `prev?.direction ?? 'none'`. On `'end'`, remains `'none'` after a `> 40 ms` pause. | `offsetDirection` always uses cumulative `(deltaX, deltaY)`. ([`L136-L158`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L136-L158), [`L170`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L170)). |
| **Elapsed time (`deltaTime`)** | `Math.max(0, timeStamp - this.startTime)` | Clamped at `0` against backward timestamps ([`L109`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L109)). |
| **Multi-touch `scale`** | Tracks primary two-pointer pair `(pointers[0], pointers[1])` by `pointerId` (`L197-L201`). Same pair (`move`/`start`): `baseScale * (endDist / startDist)`. Single pointer: resets to `1`. | Pair change (3→2 lift or lower-ID insertion) rebases `baseScale = multiActive ? (scale \|\| baseScale) : 1` (guarding `scale === 0` collapse!). If `startDist === 0` (overlapping touchdowns), re-anchors once fingers separate (`L217-L222`). If `endDist === 0` after `startDist > 0`, `scale` becomes `0` (`L215-L216`). Frozen on `end`/`cancel` (`L213`). |
| **Multi-touch `rotation`** | Same pair: `raw = baseRotation + (pointerAngle(p1, p0) - startAngle)`; `rotation += normalizeAngle(raw - rotation)` where `normalizeAngle` wraps to `[-180, 180]`. | Continuously unwrapped across `±180°` (clockwise positive in viewport Y-down coordinates). Frozen on `end`/`cancel` (`L213`). Resets to `0` when `pointers.length <= 1`. |
| **Multi-touch reset** | If `(phase === 'end' \|\| phase === 'cancel') && (pointers.length - changedPointers.length) < 2`, sets `this.multiActive = false`. | Prevents stale `baseScale`/`baseRotation` from carrying over across a 2→1→2 lift-and-retouch with no intervening 1-finger move ([`L230-L232`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L230-L232)). |
| **Target resolution** | Light-DOM fast path skips `composedPath()` unless `target.shadowRoot` exists or `managerElement` is inside a `ShadowRoot` (`nodeType === 11`, `<slot>` case). Walks `ShadowRoot.host` chain with `Node.contains()`. | Falls back to `managerElement` when closed `ShadowRoot` retargets `window` `pointerup` to the host ([`src/dom.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/dom.ts#L18-L50)). |

---

## 9.6 Exact `Recognizer` State Machine & Coordination

### State Set (v2 → v3 Mapping)

Hammer.js v3 replaces numeric bitmasks (`STATE_POSSIBLE`, etc.) with an **8-member string union** `RecognizerState` ([`src/recognizer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L8-L16)), adding **`'pending'`** for deferred recognition:

| v3 State | v2 Equivalent | `STATE_PHASES` → `ev.phase` | Terminal? | Active (`isActive()`)? | Used By |
|---|---|---|:-:|:-:|---|
| `'possible'` | `STATE_POSSIBLE` | *(none)* | No | No | Initial/reset state; also `Press` while hold timer is armed |
| `'pending'` | *(new in v3)* | *(none)* | No | No | `Tap` awaiting `requireFailure` timer; `QuickScale` armed after priming tap |
| `'began'` | `STATE_BEGAN` | `'start'` | No | **Yes** | `Pan`, `Pinch`, `Rotate`, `QuickScale`, `Press` (holds `'began'` across moves without re-emitting!) |
| `'changed'` | `STATE_CHANGED` | `'move'` | No | **Yes** | `Pan`, `Pinch`, `Rotate`, `QuickScale` |
| `'ended'` | `STATE_ENDED` | `'end'` | **Yes** | No | `Pan`, `Pinch`, `Rotate`, `QuickScale`, `Press` (`pressup`) |
| `'recognized'` | `STATE_RECOGNIZED` | `'end'` | **Yes** | No | `Tap`, `Swipe` |
| `'cancelled'` | `STATE_CANCELLED` | `'cancel'` | **Yes** | No | `Pan`, `Pinch`, `Rotate`, `QuickScale`, `Press` (`presscancel`) |
| `'failed'` | `STATE_FAILED` | *(none)* | **Yes** | No | Any recognizer not matching, disabled, blocked in `completeAsync`, or cancelled pending dependent |

```mermaid
stateDiagram-v2
    [*] --> possible
    possible --> pending : Tap (requireFail timer)<br/>or QuickScale (armed)
    possible --> began : Continuous threshold met<br/>or Press time elapsed
    possible --> recognized : Discrete sync match<br/>(Tap w/o requireFail, Swipe)
    possible --> failed : Disabled / mismatch / cancel

    pending --> recognized : Tap async timer fires<br/>& canEmit() & !isBlocked()
    pending --> began : QuickScale vertical drag<br/>exceeds threshold
    pending --> failed : Required recognizer emits,<br/>cancel, mismatch, or blocked

    began --> began : Press still holding<br/>(no re-emit, recognizer.ts L271)
    began --> changed : Continuous next move<br/>(or pointers=0 partial end)
    began --> ended : Release (end)
    began --> cancelled : Cancel / invalid pointers /<br/>Press drag-away

    changed --> changed : Next move / partial end
    changed --> ended : Release (end)
    changed --> cancelled : Cancel / invalid pointers

    recognized --> possible : Next frame or isFirst
    ended --> possible : Next frame or isFirst
    cancelled --> possible : Next frame or isFirst
    failed --> possible : Next frame or isFirst
```

### Key Coordination Semantics

1. **`recognizeWith(...others)` — Bidirectional, Pairwise Exclusivity** ([`src/recognizer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L117-L127), [`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L348-L361)):
   - Symmetrically populates `simultaneous: Set<Recognizer>` on both recognizers.
   - Replaces v2's single `curRecognizer` slot (commit `be27cc1`). `Manager.isBlocked(recognizer, order, processedCount)` scans *every* other attached recognizer in `order`: `other` blocks `recognizer` iff `!recognizer.canRecognizeWith(other)` and either:
     - `other.isActive()` (`'began'` or `'changed'`), **or**
     - `i < processedCount && (other.currentState === 'ended' || other.currentState === 'recognized')` (committed earlier in the same frame — or on *any* recognizer when called from `completeAsync`, where `processedCount` defaults to `order.length`!).
   - Fixes non-transitive 3+ recognizer graphs (e.g. `A ~ B` and `B ~ C`, but `A !~ C` now properly blocks `C` while `A` is active).
   - Blocked recognizers are immediately `reset()` and moved to `'possible'` ([`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L384-L388)).

2. **`requireFailure(...others)` — One-Way (Directed) & Order-Independent** ([`src/recognizer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L134-L144), [`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L318-L346)):
   - Adds `resolved` to `this.requireFail` and `this` to `resolved.requiredBy` (strictly one-way; does not make `resolved` wait on `this`).
   - Same-manager evaluation order is cached via DFS post-order topological sort in `Manager.getEvalOrder()`, invalidated on `add()`, `remove()`, `destroy()`, and `requireFailure()`/`dropRequireFailure()`. Registration order therefore does not matter on the same `Manager`. *(Note: cycles in `requireFailure` do not throw; `visited` breaks recursion and yields DFS order.)*
   - **`canEmit()`** ([`src/recognizer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L239-L249)): Returns `true` iff every `req` in `requireFail` has `currentState === 'failed' || currentState === 'possible'`. Any `req` in `'pending'`, `'began'`, `'changed'`, `'ended'`, `'recognized'`, or `'cancelled'` blocks emission — causing `tryEmit()` to `reset()` and set `currentState = 'failed'` (`L234-L235`).
   - **Cancelling pending dependents on commit** ([`src/recognizer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L220-L227), commit `3b15090`): Whenever a recognizer emits a non-`'cancelled'` state inside `tryEmit()`, it iterates `this.requiredBy` and calls `dep.reset(); dep.currentState = 'failed'` for every `dep` where `dep.isPending()` is `true`. Because `Press` stays in `'possible'` while armed (so it doesn't stall unrelated `canEmit()` checks) yet still needs to be cancelled when a required recognizer (like `QuickScale`) commits, `Press` overrides `isPending()` to return `this.timer !== null` ([`src/recognizers/press.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/press.ts#L33-L35)).
   - **Self-disable terminal-state preservation** ([`src/recognizer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L229-L231), commit `3b15090`): If a listener calls `rec.set({ enable: false })` inside `rec`'s own `'recognized'` or `'ended'` callback (which flips `currentState` to `'failed'`), `tryEmit()` restores `currentState = state` while `this.owner` is still attached so later `requireFailure` dependents in the same frame still see it recognized.
   - **Cross-manager `requireFailure` reset** ([`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L293-L302)): On `isFirst`, if a required recognizer belongs to a *different* `Manager` whose session is inactive and is stuck in a non-`'failed'` terminal state (`'recognized'`, `'ended'`, `'cancelled'`), it is reset to `'possible'`.

3. **Paired Event Order & Re-Entrancy Guards** ([`src/recognizer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L195-L211)):
   - `began`: emits `${event}start` → re-checks `this.currentState === state` → emits `${event}`.
   - `changed`: emits `${event}move` → re-checks `this.currentState === state` → emits `${event}`.
   - `ended`: emits `${event}` → re-checks `this.currentState === state` → emits `${event}end`.
   - `cancelled`: emits `${event}` → re-checks `this.currentState === state` → emits `${event}cancel`.
   - In `Manager.recognize()` (`L377-L383`), the loop aborts immediately if `this.session !== session || this.stopped` (e.g. a listener called `stop()`, `destroy()`, or triggered a re-entrant `pointerdown`), and skips recognizers detached mid-frame (`recognizer.owner !== this`).

4. **Reset Semantics:**
   - **New gesture (`isFirst`, [`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L285-L304)):** Only calls `recognizer.reset()` if `recognizer.isActive()`, then sets `currentState = 'possible'`. This intentionally **preserves cross-session state** (multi-tap `Tap.count`/`pTime`/`pCenter` and `QuickScale.tapTime`/`tapCenter`/`primeTimer`).
   - **Per-frame `recognize()` ([`src/recognizer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L262-L265)):** Transitions any terminal `prevState` back to `'possible'` before calling `process(frame)`.
   - **`Manager.stop()` ([`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L264-L275)):** Parameterless immediate stop: sets `stopped = true`, calls `session.end()`, releases captured pointers, and unconditionally calls `reset()` + `currentState = 'possible'` on *all* recognizers.
   - **`Recognizer.set({ enable: false })` ([`src/recognizer.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer.ts#L83-L86)):** Calls `reset()`, sets `currentState = 'failed'`, updates `touch-action`.
   - **`Manager.remove()` / `destroy()` ([`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L363-L370), [`#L555-L578`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L555-L578)):** Detaches all incoming/outgoing `requireFail`, `requiredBy`, and `simultaneous` links (`detachLinks()`), sets `owner = null`, calls `reset()`, and resets `currentState = 'possible'`.

---

## 9.7 CSS `touch-action` Computation & `InlineStyles`

### `computeTouchAction()` Precedence Lattice ([`src/touch_action.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/touch_action.ts#L19-L66))

Iterates all recognizers where `isEnabled(recognizer.options.enable, recognizer)` is `true` (evaluated without a `frame`), collecting boolean flags for recognized tokens (`'none'`, `'pan-x'`, `'pan-y'`, `'pinch-zoom'`, `'manipulation'`; unknown tokens ignored):

| Priority | Condition | Returned CSS `touch-action` | Rationale |
|---:|---|---|---|
| 1 | Any token is `'none'` | `'none'` *(immediate return)* | Blocks all native scroll & zoom. |
| 2 | `hasPanX && hasPanY` | `'none'` | Horizontal + vertical recognizers together leave no free scroll axis. |
| 3 | `hasPinchZoom && CSS.supports('touch-action', 'pinch-zoom')` | `'pinch-zoom'` | Strictly narrower than `pan-x`/`pan-y` because it blocks panning while allowing pinch-zoom. |
| 4 | `hasPanX \|\| hasPanY` (`panAction`) | `` `${panAction} pinch-zoom` `` if supported via `CSS.supports()`, else `panAction` | Preserves native browser pinch-zoom on single-axis pan/swipe surfaces when no multi-touch recognizer blocked it; degrades gracefully on Safari/engines without compound `pan-* pinch-zoom`. |
| 5 | `hasManipulation` | `'manipulation'` | Disables double-tap-to-zoom delay while allowing pan & pinch-zoom. |
| 6 | Otherwise | `'auto'` | No restrictions. |

- **Axis inversion (`getDirectionTouchAction`, [`L71-L80`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/touch_action.ts#L71-L80)):** `DIR_HORIZONTAL` pushes `'pan-y'` (allow vertical scroll while Hammer handles horizontal); `DIR_VERTICAL` pushes `'pan-x'`; both push `['pan-y', 'pan-x']`, which priority 2 collapses to `'none'`.
- **Disabled manager / invalid explicit override ([`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L201-L222)):** Disabled manager sets `currentTouchAction = ''` and calls `styles.restore('touch-action')`. An invalid custom `touchAction` string (failing `CSS.supports`) restores the original inline `touch-action` while retaining `mc.touchAction === action`.
- **iOS WebKit dynamic flush ([`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L182-L195)):** When `this.pointers` exists (i.e., after initial mount) and `prevAction !== action`, `scheduleTouchActionCommit()` schedules a single coalesced `requestAnimationFrame` on engines matching `supportsCss('-webkit-touch-callout', 'none')`. Cancelled on `destroy()` (`L556-L559`).

### `InlineStyles` & Default `cssProps` ([`src/inline_styles.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/inline_styles.ts#L1-L112))

- **Default `cssProps` ([`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L108-L112)):**
  - `userSelect: 'none'` → resolves to `user-select` or `-webkit-user-select`
  - `touchCallout: 'none'` → resolves to `-webkit-touch-callout` (prevents iOS long-press link/image callout menu during `Press`)
  - `tapHighlightColor: 'rgba(0,0,0,0)'` → resolves to `-webkit-tap-highlight-color` (suppresses iOS/Android tap flash)
  - **Removed from v2 defaults:** `userDrag` (`-webkit-user-drag`), `touchSelect`, `contentZooming` ([`MIGRATION.md`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/MIGRATION.md#L182-L190), [`CHANGELOG.md`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/CHANGELOG.md#L37)). Use standard HTML `draggable="false"` for image/link drag suppression.
- **Name resolution & prefix probing (`L6-L27`):**
  - Custom properties (`--*`) skip kebab-casing to preserve exact case.
  - CamelCase converted to kebab-case; leading `webkit-` normalized to `-webkit-`.
  - Vendor probe list is strictly `['', '-webkit-']` (no `-moz-`/`-ms-`). Properties already starting with `-` are validated once without double-prefixing.
  - Every property+value pair is verified via guarded `supportsCss(prop, value)` (also neutralizes hostile object keys like `__proto__`, `length`, `parentRule` — tested in [`tests/unit/css.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/css.test.ts#L91-L110)).
- **Non-destructive snapshot & restore (`L29-L36`, `L52-L65`, `L85-L102`):** Saves `[style.getPropertyValue(prop), style.getPropertyPriority(prop)]` on **first write only**, skips writes when `current === value && !priority`, supports single-property `restore('touch-action')` (so toggling `touchAction` never disturbs `cssProps` and vice versa), restores `!important` priorities verbatim, and clears `this.style = null` on `destroy()`. No-ops safely on `window`/`document`.

---

## 9.8 Complete Inventory of Browser & Engine Quirks

### A. Production Mitigations in `src/`

| # | Engine / Platform | Quirk / Failure Mode | Exact Mitigation in Code | Source Lines & Commit | Tests |
|---:|---|---|---|---|---|
| 1 | **iOS Mobile Safari** | Native `pointercancel` (e.g. `UIScrollView` takeover) reports zeroed `clientX: 0, clientY: 0`, making `pancancel`/`center`/`delta` jump to the viewport origin. | If `phase === 'cancel' && pe.clientX === 0 && pe.clientY === 0`, substitute `store[storeIndex]` (last tracked `PointerEvent`) into `pointers`/`changedPointers` while keeping `srcEvent: pe`. Non-zero `(0, y)` / `(x, 0)` pass through unchanged. | [`src/pointer_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L292-L296) (`03629a4`) | [`pointerevent.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/inputs/pointerevent.test.ts#L454-L490), [`ios_safari.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/ios_safari.test.ts#L701-L721) |
| 2 | **WebKit (Safari / desktop)** | Native HTML5 drag (`draggable`, `<img>`, `<a href>`) starts without dispatching `pointercancel`, leaving active pointers leaked and gestures stuck open. | Listen to `dragstart` on `window` while pointers are active; if `!ev.defaultPrevented`, cancel and release all active pointers (`srcEvent: ev`). Respects author `e.preventDefault()`. | [`src/pointer_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L55), [`#L222-L241`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L222-L241) (`03629a4`) | [`pointerevent.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/inputs/pointerevent.test.ts#L419-L452), [`real-pointer.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/e2e/real-pointer.test.ts#L471-L550) |
| 3 | **Mobile & Desktop Browsers** | Switching tabs / backgrounding apps fires `document` `visibilitychange` (`visibilityState === 'hidden'`) without always firing `window` `blur` or `pointercancel`. | Attach `visibilitychange` on `win.document` lazily while pointers are active; cancel all pointers when `visibilityState === 'hidden'` (ignoring `'visible'`). | [`src/pointer_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L170), [`#L181`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L181), [`#L222-L241`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L222-L241) (`7d24873`) | [`pointerevent.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/inputs/pointerevent.test.ts#L310-L366), [`real-pointer.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/e2e/real-pointer.test.ts#L1407-L1446) |
| 4 | **Chromium (iframes)** | Removing a touch-captured target node mid-gesture causes implicit touch capture to swallow `pointerup` and instead deliver `lostpointercapture` targeted at `document` with `buttons === 0` after liftoff. | Map `lostpointercapture` to `'cancel'` **only** when `pe.target === this.evWinTarget!.document && pe.buttons === 0` (ignores normal element releases and still-pressed detaches with `buttons !== 0`). | [`src/pointer_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L47), [`#L244-L249`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L244-L249) (`7d24873`) | [`pointerevent.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/inputs/pointerevent.test.ts#L368-L417), [`real-pointer.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/e2e/real-pointer.test.ts#L1344-L1375) |
| 5 | **iOS WebKit** | `RenderLayer::invalidateEventRegion(Style)` dirties the layer's hit/touch-action `EventRegion` without scheduling a rendering update; dynamic `touch-action` changes (e.g. `QuickScale` prime/timeout) go stale in UIProcess when nothing visual paints! | Feature-detect iOS WebKit via `supportsCss('-webkit-touch-callout', 'none')`; on post-mount `touch-action` changes, schedule a single coalesced `requestAnimationFrame(() => { this.touchActionRaf = null; })` to force a commit frame. | [`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L182-L195), [`#L206-L208`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L206-L208), [`#L219-L221`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L219-L221), [`#L556-L559`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L556-L559) (`e8660a1`) | [`touchaction.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/touchaction.test.ts#L225-L284), [`ios_safari.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/ios_safari.test.ts#L833-L862) |
| 6 | **iOS WebKit (`QuickScale`)** | Dynamic `touch-action: pan-x` while `QuickScale` was primed/armed still allowed scroll/axis-drift cancellation on iOS Safari. | Changed `QuickScale.getTouchAction()` while primed/armed from `['pan-x']` to `['none']` (restoring `['manipulation']` on timeout/end/cancel/disarm/stop). | [`src/recognizers/quick_scale.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/quick_scale.ts#L59-L65) (`e8660a1`) | [`quick-scale.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/gestures/quick-scale.test.ts#L247-L282), [`ios_safari.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/ios_safari.test.ts#L607-L658) |
| 7 | **iOS 26.2 Safari** | On staggered multi-touch liftoff, finger 1's `pointerup` reports finger 2's coordinates (swapped/coincident coords, distance `0`), collapsing `pinchend.scale` to `0`, corrupting `rotation`, and injecting a huge centroid jump that fails 2-finger `Tap`! | (a) Skip recalculating `scale`/`rotation` when `phase === 'end' \|\| phase === 'cancel'`; (b) freeze `center`, `deltaX`, and `deltaY` to `prevFrame` when `prevFrame !== null && pointers.length > 1 && (phase === 'end' \|\| phase === 'cancel')`. | [`src/gesture_session.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L107-L118) (`b541cdc`), [`#L213`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L213) (`cf53d50`) | [`pinch.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/gestures/pinch.test.ts#L137-L182), [`tap.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/gestures/tap.test.ts#L436-L456) |
| 8 | **Safari / older browsers** | Lack of support for `touch-action: pinch-zoom` or compound `pan-x pinch-zoom` / `pan-y pinch-zoom`. | Gate both via `CSS.supports('touch-action', ...)`, degrading compound values cleanly to bare `pan-x` / `pan-y` and `pinch-zoom` to `manipulation` / `auto`. | [`src/touch_action.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/touch_action.ts#L50-L59) | [`touchaction.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/touchaction.test.ts#L176-L223), [`real-pointer.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/e2e/real-pointer.test.ts#L408-L438) |
| 9 | **Safari < 18.2** | `PointerEvent.prototype.getCoalescedEvents` is undefined (landed in Safari 18.2, Baseline Newly available, whereas Hammer targets Safari ≥ 16.4). | Optional chaining `pe.getCoalescedEvents?.()` falling back to outer `pointermove` samples. | [`src/velocity_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L85-L89) | [`velocity.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/velocity.test.ts#L418-L447), [`real-pointer.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/e2e/real-pointer.test.ts#L419-L438) |
| 10 | **VSync Compositors (Blink/Gecko/WebKit)** | Outer `pointermove` can carry a VSync delivery timestamp slightly after the last identical coalesced hardware sample, artificially lowering computed velocity. | Drop the outer sample if `lastRecordedX === x && lastRecordedY === y && (timeStamp - lastRecordedT) <= 20 ms`. | [`src/velocity_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L14-L15), [`#L113-L119`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L113-L119) | [`velocity.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/velocity.test.ts#L162-L168) |
| 11 | **1000 Hz Mice / High-Hz Touchscreens** | Ingesting every 1 ms coalesced event overflows the 32-sample ring buffer in 32 ms instead of spanning the 100 ms horizon. | Downsample coalesced events to `≥ 4 ms` spacing (`≤ 250 Hz`, covering up to 128 ms in 32 slots). | [`src/velocity_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L12), [`#L101`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L101) | [`velocity.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/velocity.test.ts#L250-L272) |
| 12 | **Capacitive Touchscreens** | Fingertip peel-off at liftoff causes a sudden backward centroid shift on `pointerup`, reversing or damping flick velocity. | `endSample()` ignores `pointerup` displacement when `size >= 3` and `hasRecentMotion()` finds any movement within 100 ms. | [`src/velocity_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L125-L149), [`#L223-L239`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L223-L239) | [`velocity.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/velocity.test.ts#L93-L95), [`#L398-L416`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/velocity.test.ts#L398-L416) |
| 13 | **Hardware / Multi-Pointer Clocks** | Sub-ms staggered timestamps (`5016.0` vs `5016.05`) and out-of-order / backward timestamp jumps across pointers or synthetic events. | `VelocityTracker` drops `dt < 0` and updates `(x, y)` in place for `0 <= dt < 1` (if `dt === 0 \|\| size > 1`); `GestureSession` clamps `deltaTime >= 0`; `Tap` & `QuickScale` require `elapsed >= 0`. | [`src/velocity_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/velocity_tracker.ts#L50-L58), [`src/gesture_session.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L109), [`src/recognizers/tap.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/tap.ts#L85-L86), [`src/recognizers/quick_scale.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/quick_scale.ts#L140) (`7ef0c85`) | [`velocity.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/velocity.test.ts#L84-L91), [`#L211-L235`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/velocity.test.ts#L211-L235), [`quick-scale.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/gestures/quick-scale.test.ts#L151-L155) |
| 14 | **Multi-Touch Native Pinch Competition** | 2+-finger `Tap` with `touch-action: manipulation` lets native pinch-zoom intercept the gesture. | `Tap.getTouchAction()` returns `['none']` when `options.pointers > 1`. | [`src/recognizers/tap.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/tap.ts#L49-L51) (`7ef0c85`) | [`touchaction.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/touchaction.test.ts#L130-L136) |
| 15 | **IEEE-754 Re-Anchoring** | Re-anchoring via `anchor = center - prevDelta` loses precision on 1/3 fractions (e.g. 3-finger centroid), flipping `direction` from `'none'` to spurious `'up'`/`'down'` on stationary moves. | Separate `baseDeltaX`/`baseDeltaY` from `anchorX`/`anchorY`. | [`src/gesture_session.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L69-L72), [`#L111-L118`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L111-L118) (`7ef0c85`, `2d17e2e`) | [`input-data.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/input-data.test.ts#L223-L253) |
| 16 | **Desktop Mouse & Stylus / Pen** | Mouse released outside window or inside iframe (`pointerup` missed), hovering pen (`buttons === 0`), chorded mouse buttons (`1 → 3 → 2`), or chorded pen barrel button (tip lifts while barrel stays held, emitting `pointermove` instead of `pointerup` per W3C spec). | Per-pointer W3C `buttons` bitmask check on `pointermove` (`mask !== 0 && !(pe.buttons & mask)`) synthesizes `'end'` and releases capture; plus `blur` cancellation and `isPrimary` stale-pointer purge. | [`src/pointer_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L31-L40), [`#L185-L216`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L185-L216), [`#L283-L288`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L283-L288) (`b0a0557`) | [`pointerevent.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/inputs/pointerevent.test.ts#L118-L154), [`#L618-L669`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/inputs/pointerevent.test.ts#L618-L669), [`real-pointer.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/e2e/real-pointer.test.ts#L1044-L1075) |
| 17 | **Overlapping / Collapsed Multi-Touch** | Two pointers touching down at identical `(x, y)` (`startDist === 0`) or pinching to `(0, 0)` distance (`scale === 0`) followed by a 3rd finger pair-swap would cause `NaN`/`Infinity` or lock `baseScale` at `0`. | Re-anchor once `startDist === 0` separates; allow `scale = 0` cleanly when `endDist === 0`; use `this.scale \|\| this.baseScale` on pair swap. | [`src/gesture_session.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L204), [`#L215-L222`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/gesture_session.ts#L204-L222) (`4af0da9` relaxed oracle to `scale >= 0` for `Pinch`) | [`input-data.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/input-data.test.ts#L340-L380) |
| 18 | **Nested `setPointerCapture`** | Bubbling `pointerdown` through nested `Manager`s both using `pointerCapture: true` would let the outer element steal capture from the inner element. | Shared `CAPTURED_EVENTS` `WeakSet<Event>` marks `PointerEvent` once captured; `try/catch` swallows `NotFoundError`/`InvalidStateError` on synthetic or detached targets. | [`src/pointer_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L59), [`#L149-L159`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L149-L159) (`307fb78`) | [`pointerevent.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/inputs/pointerevent.test.ts#L594-L606), [`real-pointer.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/e2e/real-pointer.test.ts#L694-L718) |
| 19 | **Shadow DOM (open, closed, `<slot>`) & iframes** | Events retarget across shadow boundaries; closed shadow roots hide inner nodes from `window` `pointerup`; cross-iframe `new Event()` needs the target realm's `Event` constructor. | `resolveEventTarget()` handles `shadowRoot`, `composedPath()`, `<slot>`, and falls back to `managerElement`; `getWindowForElement()` finds owning `Window` for listeners and `EventCtor`. | [`src/dom.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/dom.ts#L8-L50), [`src/recognizer_event.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizer_event.ts#L100-L105) | [`input-data.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/input-data.test.ts#L48-L101), [`real-pointer.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/e2e/real-pointer.test.ts#L164-L202), [`#L342-L381`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/e2e/real-pointer.test.ts#L342-L381) |
| 20 | **Safari `user-select: none` & `-webkit-` prefixing** | Safari needs `-webkit-user-select` / `-webkit-touch-callout` / `-webkit-tap-highlight-color`; `user-select: none` on a container can block focus/selection in nested `<input>`, `<textarea>`, `[contenteditable]`. | `InlineStyles` probes `''` then `'-webkit-'` via `CSS.supports()`; README documents overriding `user-select: text` on nested form controls or setting `cssProps: false`. | [`src/inline_styles.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/inline_styles.ts#L6-L27), [`README.md`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/README.md#L98) | [`css.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/css.test.ts#L58-L89), [`ios_safari.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/ios_safari.test.ts#L276-L308) |
| 21 | **jsdom / SSR / Synthetic Events** | Missing `CSS.supports`, missing `window`, or `ev.timeStamp === 0` on synthetic events. | `supportsCss()` checks `typeof CSS !== 'undefined'`; `global.ts` guards `typeof window !== 'undefined'`; `getTimeStamp()` falls back to `performance.now()`. | [`src/utils.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/utils.ts#L32-L34), [`src/global.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/global.ts#L29), [`src/pointer_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L27-L29) | [`css.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/unit/css.test.ts#L175-L187), [`package.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/node/package.test.ts#L112-L125) |

### B. Unmitigated Native Engine & Automation Quirks Documented in Tests

| # | Engine / Tool | Documented Quirk | Source & Commit |
|---:|---|---|---|
| 1 | **iOS Safari (`WKContentViewInteraction`)** | Exact equality check `touchActions == PanY` (without `pinch-zoom`): with compound `pan-y pinch-zoom`, `UIScrollView` may steal vertical scroll on a slight `~7°` diagonal horizontal drag (`~3 px` vertical drift) and emit a zeroed `(0, 0)` `pointercancel`. Test accepts either `panend` or coordinate-preserved `pancancel`. | [`ios_safari.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/ios_safari.test.ts#L701-L721) |
| 2 | **iOS Safari top status bar & scroller attachment** | Taps near the top edge hit iOS Safari's status-bar scroll-to-top tap zone (page-scroll QuickScale starts at `y = 100`). Also, attaching `Manager` to scrolled inner content (as well as outer scroller) is explicitly tested across WebKit & Blink. | [`ios_safari.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/ios_safari.test.ts#L1225) (`63407e4`), [`harness_client.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/harness_client.ts#L532) (`31dae9d`) |
| 3 | **iOS `UIScrollView` deceleration tail** | Sub-pixel deceleration continues well past initial scroll events; `waitScrollIdle` requires `18` consecutive identical `rAF` frames (`~300 ms`). | [`harness_client.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/harness_client.ts#L655-L665) (`a7df12a`) |
| 4 | **iOS 26 / Xcode 26 XCTest (`XCSynthesizedEventRecord`)** | Drops secondary `XCPointerEventPath` touches beginning at `offset > 0` inside a single event record (breaking both `mobile: doubleTap` and single-call W3C double-tap/QuickScale). Worked around by splitting at `active === 0` boundaries via `compileToW3cTouchSegments()` and raising `IOS_INTER_SEGMENT_INTERVAL = 5000 ms` to absorb `~600–950 ms` CI macOS IPC gaps. | [`w3c_actions.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/w3c_actions.ts#L444-L452), [`ios_safari.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/ios_safari.test.ts#L41-L46), [`#L865-L867`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/ios_safari.test.ts#L865-L867) (`fc41b69`, `a7df12a`, `95517ce`, `63407e4`) |
| 5 | **XCUITest `XCPointerEventPath` interpolation & staggers** | Linearly interpolates a finger across a long hold before a move unless pinned with a stationary `pointerMove` (`holdBeforeMoveThresholdMs = 50`); non-zero initial multi-touch down staggers glitch (`coalesceMultiTouchDownMs = 25`); sub-frame multi-touch liftoff staggers swap touch identities (`coalesceMultiTouchUpMs = 10`). | [`w3c_actions.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/w3c_actions.ts#L50-L68), [`#L283-L306`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/w3c_actions.ts#L283-L306) (`fc41b69`, `31dae9d`) |
| 6 | **iOS 26 Simulator Safari harness** | First-run tip popover (*"View Bookmarks, Share Menu, and Open Tabs"*) dismissed via calibration pre-tap; mid-suite `<meta name="viewport">` mutation avoided; `xcrun simctl openurl` must be async (`execFileAsync`) to avoid deadlocking the in-process HTTP harness server. | [`ios_safari.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/ios_safari.test.ts#L54-L56), [`#L204-L206`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/ios/ios_safari.test.ts#L204-L206) (`bce3eac`, `4af0da9`, `1f1bfd4`) |
| 7 | **Playwright Linux WebKit** | Renderer crashes when snapshotting an `<img>` drag preview; dropping links/images triggers navigation unless `dragover`/`drop` are prevented; needs a synthetic click/pointerup resync after native `dragend` before dispatching `pointerdown`. | [`real-pointer.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/e2e/real-pointer.test.ts#L487-L526) |
| 8 | **Chromium Blink compositor** | `100 ms` fling velocity horizon (scroll tests hold `120 ms` before liftoff to suppress momentum fling) and `~60 ms` (`~3.5` VSync frames) needed for Blink to commit dynamic `touch-action: none` before the 2nd touch of `QuickScale`. Rapid iframe teardown triggers `crbug/530892387` (`isolate: false`, full `channel: 'chromium'`). | [`cdp.fuzz.test.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/fuzz/cdp.fuzz.test.ts#L378), [`#L442-L446`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/tests/fuzz/cdp.fuzz.test.ts#L442-L446), [`vitest.config.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/vitest.config.ts#L65-L87) |

---

## 9.9 Objective Technical Observations & Cross-Engine Comparison

| Parameter / Mechanism | Hammer.js v3 | Typical Native / Browser Counterparts (AOSP, UIKit, Chromium, Gecko, Flutter) | Engineering Implication |
|---|---|---|---|
| **Spatial units** | CSS `px` (viewport logical px) | Android `dp` (`160 dpi` baseline), UIKit `pt`, Flutter logical `px`, Blink/Gecko DIPs/CSS `px` | Matches web layout coordinates directly; note CSS `zoom` and pinch-zoom scaling change physical mm per CSS px (`real-pointer.test.ts` explicitly tests `zoom: 1.5`). |
| **Velocity units** | **`px/ms`** | Usually **`px/s`** / `dp/s` / `pt/s` (`1000×` larger numbers) | Hammer's `Swipe` `velocity: 0.3 px/ms` = `300 px/s`; `maxVelocity: 80 px/ms` = `80,000 px/s` (generous hardware-glitch ceiling vs AOSP `8,000 dp/s`). |
| **Drag / Tap / Press slop** | `Pan`: `10 px`, `Tap`: `9 px`, `Press`: `9 px`, `Swipe`: `30 px` | AOSP `8 dp` (`ViewConfiguration`), Chromium `8 DIP` (`max_touch_move_in_pixels_for_click` `15 DIP`), UIKit `~10 pt`, Flutter `18.0` (`kTouchSlop`) | Deliberate `1 px` separation (`< 9` vs `> 10` leaves a small `[9, 10]` dead band between `Tap`/`Press` failure and `Pan` start). |
| **Double-tap slop (`posThreshold`)** | **`10 px`** (`Tap`), **`25 px`** (`QuickScale`) | AOSP `100 dp`, Flutter `100.0`, UIKit `~45 pt` | **`Tap`'s `10 px` default is unusually tight** for real thumb double-taps (4–10× smaller than native platforms); `QuickScale` uses a slightly looser `25 px`, still tighter than AOSP's `100 dp`. |
| **Double-tap `minTime` debounce** | **None** (`elapsed >= 0`) | AOSP `40 ms` (`DOUBLE_TAP_MIN_TIME`), Flutter `40 ms` (`kDoubleTapMinTime`) | No hardware-bounce rejection between consecutive taps; two taps `1 ms` apart register as `doubletap` (unlike AOSP/Flutter). |
| **Double-tap interval anchor** | `tap1 end → tap2 end` (`300 ms`) | AOSP `tap1 up → tap2 down` (`300 ms`), Flutter `tap1 down → tap2 down` (`300 ms`) | Measuring `end → end` means `tap2`'s hold time eats into the `300 ms` budget. Notably, **`QuickScale` differs internally** and measures `tap1 end → tap2 start` (`300 ms`). |
| **Single-tap vs double-tap latency** | `Hammer` preset uses `doubletap.recognizeWith(tap)` (0 ms latency) | UIKit/AOSP wait on `require(toFail:)` / double-tap timeout (`300 ms`) when double-tap is installed | Zero single-tap lag by default, at the cost of firing `tap` twice before `doubletap`. Authors must call `mc.get('tap')?.requireFailure('doubletap')` to suppress single-tap (incurring `300 ms` delay). |
| **Long-press timeout** | **`251 ms`** (`Tap.time = 250 ms`) | AOSP `400 ms`, UIKit `500 ms`, Chromium `500 ms`, Flutter `500 ms` | Deliberately half native duration (`250 ms` + `1 ms` tie-break against `Tap`). Fast for web UI, though shorter than iOS/Android callout/long-press muscle memory. |
| **Slop subtraction** | **Absent** in `Pan` / `GestureSession`; **present** in `QuickScale` | AOSP/Chromium/UIKit/Flutter typically subtract touch slop on scroll start (or anchor at threshold crossing) | `panstart` jumps immediately from `0` to `> 10 px` unless application code subtracts initial offset; `QuickScale` explicitly subtracts `min(\|deltaY\|, threshold)` so `quickscalestart` starts smoothly near `scale = 1.0`. |
| **Pinch / Rotate default slop** | **`0`** (`threshold: 0` ratio / `0°`) | AOSP `ScaleGestureDetector` `mMinSpan` (`27 mm` / span slop `16–32 dp`); UIKit internal deadband | Any microscopic two-finger jitter triggers `pinchstart`/`rotatestart` unless authors configure explicit thresholds (as Hammer's own E2E/iOS suites do: `pinch: 0.08`, `rotate: 5°`). |
| **Multi-touch span model** | Primary pair `(pointers[0], pointers[1])` | AOSP `ScaleGestureDetector` mean/RMS distance to centroid across *all* pointers | Simple, deterministic, and supports seamless pair rebasing on 3→2 lift; ignores 3rd+ finger movement while the first two remain down. |
| **Velocity estimation** | Recency-weighted **LSQ1** (100 ms horizon, 40 ms stop, 32 samples, $w = 0.1 + 0.9u^2$, 250 Hz coalesced cap, peel-off filter) | AOSP `Impulse` (default) / LSQ2; Flutter LSQ2 (100 ms, 20 samples, 40 ms stop); Chromium LSQ2 / Impulse | Weighted LSQ1 avoids quadratic overshoot/ringing on sparse or jittery 60 Hz browser frames while still weighting late flick acceleration heavily (10:1 newest-to-oldest weight ratio). |
| **Single-axis `Pan` locking** | Axis distance (`\|deltaX\| > threshold`) with no angle-cone guard | Chromium/Gecko/AOSP/UIKit rail-lock using angle cones or `\|dx\| > \|dy\|` | Delegates orthogonal axis arbitration to native CSS `touch-action: pan-y` / `pan-x`. When no scrollable ancestor exists (or `touch-action: none`), a steep diagonal drag can still fire horizontal `Pan` once `\|deltaX\| > 10`. By contrast, `QuickScale` *does* enforce a `45°` cone (`\|deltaY\| >= \|deltaX\|`). |
| **Browser quirk hardening** | Handles zeroed `pointercancel`, `dragstart`, `visibilitychange`, detached `lostpointercapture`, iOS `EventRegion` rAF flush, iOS 26.2 swapped liftoff coords | Native OS toolkits operate below the browser IPC layer and don't see DOM/WebKit EventRegion hazards | Represents unusually deep, real-device-verified Pointer Events hardening relative to typical JS gesture libraries. |

### Minor Edge Cases & Design Tradeoffs Noted During Audit

1. **Zeroed `(0, 0)` `pointercancel` ambiguity** ([`src/pointer_tracker.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/pointer_tracker.ts#L294)): Cannot distinguish a genuine cancel occurring at exact viewport coordinate `(0, 0)` from an iOS Safari zeroed cancel, and note `ev.srcEvent.clientX/Y` remains `(0, 0)` while `ev.pointers` / `ev.center` / `ev.deltaX` / `ev.deltaY` carry the preserved last tracked event.
2. **`Tap` cross-`pointerType` chaining** ([`src/recognizers/tap.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/tap.ts#L84-L97)): Unlike `QuickScale` (which enforces `frame.pointers[0].pointerType === tapPointerType` at [`quick_scale.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/quick_scale.ts#L139)), `Tap` does not verify `pointerType` equality across consecutive taps in a multi-tap sequence.
3. **`Tap` with `pointers: 0` `touch-action`** ([`src/recognizers/tap.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/tap.ts#L50)): Returns `['manipulation']` (only `pointers > 1` returns `['none']`), so native 2-finger pinch-zoom remains enabled when listening for arbitrary-pointer-count taps.
4. **`Tap` monotonic `tapCount`** ([`src/recognizers/tap.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/tap.ts#L97-L99)): `count` is not reset upon emission; 4 rapid taps on a `taps: 2` recognizer emit `tapCount: 2` then `tapCount: 4` (intentional for continuous multi-tap chains).
5. **Unchecked numeric edge inputs (post-`f7b4041`)**: `QuickScale.computeScale()` divides directly by `this.options.sensitivity` (`sensitivity: 0` yields `Infinity`/`NaN`, [`quick_scale.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/recognizers/quick_scale.ts#L84)), and `VelocityTracker.addSample()` trusts callers to supply finite timestamps/coordinates.
6. **`requireFailure` cycles** ([`src/manager.ts`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/src/manager.ts#L329-L343)): Cyclic `requireFailure` graphs (e.g. `A → B → A`) do not throw; DFS `visited` breaks the cycle silently using registration order.
7. **Stale `CHANGELOG.md` bullet** ([`CHANGELOG.md`](https://github.com/hammerjs/hammer.js/blob/795a6c46f26107917e23cc1bbe5aa63a7166000e/CHANGELOG.md#L11)): Still mentions `'pan-x'` for `QuickScale` dynamic `touch-action` instead of `'none'` (changed in commit `e8660a1`).

---

**Navigation:** [← Ch. 25: Reference TypeScript Gesture Engine, Recipes, CSS & 50 Anti-Patterns](../part_7_testing_security_and_cookbook/25_reference_engine_cookbook_antipatterns.md) | [Master Index](../README.md) | *(End of book)*
