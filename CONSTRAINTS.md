# Project Quality Constraints

This file is the written quality contract for `hammerjs` (`3.0.0`). Changes must keep every bar below green without weakening thresholds, adding lint/type suppressions, or disabling tests.

## 1. Lint & Type Safety (Hard Gates)

- **Linter:** `npm run lint` (`oxlint --deny-warnings src tests scripts tsdown.config.ts vitest.config.ts`) — **0 errors, 0 warnings**.
- **TypeScript:** `npm run typecheck` (`tsc --noEmit && tsc -p tsconfig.test.json --noEmit`) — **0 errors** under `strict`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noImplicitReturns`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `stripInternal`.
- **Zero suppressions:** No `@ts-ignore`, `@ts-nocheck`, `oxlint-disable`, `eslint-disable`, `v8 ignore`, `istanbul ignore`, or `console.*` in `src/`. (`@ts-expect-error` with an explanatory comment is allowed only in negative type tests.)
- **Zero disabled/focused tests:** No `.skip`, `.only`, `.todo`, `xit`, or `fit` in committed tests.
- **No `#private` or `_`-prefixed internals:** Use standard TypeScript `private` for single-class internals and `/** @internal */` (stripped by `stripInternal: true`) for cross-module seams.

## 2. Public API & Packaging Surface (Hard Gates)

- **Packaging:** `npx publint` must pass with **0 warnings and 0 errors**.
- **Snapshots:** `dist/index.d.ts`, `dist/hammer.global.d.ts`, and runtime ESM + `window.Hammer` shapes are locked via Vitest file snapshots in [`tests/node/package.test.ts`](tests/node/package.test.ts). Any public API change requires an intentional snapshot update (`vitest run -u tests/node/package.test.ts`).
- **External TypeScript consumer verification:** `tests/node/package.test.ts` typechecks external consumers against `dist/index.d.ts` and `dist/hammer.global.d.ts` under both `NodeNext` and `Bundler` resolution.
- **Tree-shaking:** Bundling `{ Manager, Pan }` with Rolldown must exclude unused recognizers (`Pinch`, `Rotate`, `Swipe`, `Tap`, `Press`).
- **Stale-`dist` protection:** `tests/node/package.test.ts` fails if any `src/**/*.ts` file is newer than built `dist/` outputs.

## 3. Bundle Size Budgets (Hard Gates, Measured in `tests/node/package.test.ts`)

| Artifact | Measured Baseline (`3.0.0`) | Hard Ceiling |
|---|---:|---:|
| `dist/hammer.global.min.js` (raw) | `28.27 kB` | `≤ 30.5 kB` |
| `dist/hammer.global.min.js` (brotli) | `7.89 kB` (`8.69 kB` gzip) | `≤ 8.5 kB` |
| `dist/index.d.ts` (raw) | `23.29 kB` | `≤ 26.0 kB` |
| `dist/index.d.ts` (brotli) | `4.89 kB` (`5.64 kB` gzip) | `≤ 5.5 kB` |
| Tree-shaken `{ Manager, Pan }` (brotli) | `6.84 kB` (`86.8%` of global min) | `< 92%` of global min |

## 4. Runtime Performance Ceilings (Hard Gates, Measured in `tests/unit/performance.test.ts`)

- Hot-path pointer move scenarios (1-finger and 2-finger): **< 5% of a 120 Hz frame (`< 416 µs/op`)** (measured baseline: `3–17 µs/op`).
- `new Hammer(el) + destroy()` cycle: **< 10 ms/op** (measured baseline: `~60 µs/op`).

## 5. Test & Coverage Floor

- **Cross-browser suite:** Unit + real-browser Playwright E2E + Node package tests must pass across Chromium locally (`npm test`) and Chromium, Firefox, WebKit in CI (`npm run test:browsers`).
- **V8 coverage baseline (`npm run test:coverage`, Chromium + Node on `src/**/*.ts`):**
  - Statements: **96.8%** · Branches: **94.2%** · Functions: **100%** · Lines: **96.8%**
  - Floor: keep overall line coverage **≥ 95%**, branch coverage **≥ 90%**, and new/changed lines in `src/` **≥ 80%**.

## 6. Verification Commands

- Fast inner loop: `npm run check:fast` (`lint` + `typecheck` + Chromium unit tests)
- Diff floor guard: `npm run check:floor` (`node scripts/floor-guard.mjs`)
- Full pre-commit / task gate: `npm run check:task` (`check:floor` + full `npm test`)
- Coverage report: `npm run test:coverage`
