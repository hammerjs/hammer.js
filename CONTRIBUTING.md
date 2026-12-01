# Contributing to Hammer.js

Thanks for helping improve Hammer.js!

## Scope (`3.x`)

Hammer.js `3.x` is a strict TypeScript, pure-ESM library targeting **Baseline Widely available** browsers (`Chrome >= 111`, `Edge >= 111`, `Firefox >= 114`, `Safari >= 16.4`, `iOS >= 16.4`) using standard **Pointer Events** and native CSS **`touch-action`** only. Legacy Touch/Mouse fallback drivers, ES5 builds, and the JS `touch-action` polyfill are out of scope for `3.x`.

## Reporting Issues

Before opening a bug report or feature request:

1. Check [README.md](./README.md), [MIGRATION.md](./MIGRATION.md), and existing [GitHub Issues](https://github.com/hammerjs/hammer.js/issues) to avoid duplicates.
2. Provide a minimal, isolated reproduction (for example, a small HTML page, StackBlitz, or a failing Vitest test case).
3. Include OS, browser engine + version, Hammer.js version, whether you are using ESM or `hammerjs/global`, and exact steps to reproduce.

## Local Development Setup

Requires **Node.js >= 22.18.0**:

```bash
npm ci
npx playwright install chromium          # fast local runs (or add `firefox webkit` for full matrix)
```

Useful commands:

```bash
npm run check:fast     # oxlint --deny-warnings + tsc + Chromium unit tests
npm run test:watch     # interactive Vitest browser watch mode
npm run test:e2e       # real browser-trusted Pointer Events E2E tests
npm run test:perf      # hot-path microbenchmarks with regression ceilings
npm run test:coverage  # V8 coverage report on src/**/*.ts
npm run test:browsers  # Chromium, Firefox, and WebKit matrix
npm run check:task     # full pre-PR gate: floor guard + lint + dist + typecheck + publint + all tests
```

## Pull Requests

1. Read [CONSTRAINTS.md](./CONSTRAINTS.md) before making changes — PRs must keep linting (`oxlint --deny-warnings`), strict TypeScript, `publint`, API snapshots, bundle-size budgets, and tests green without adding suppressions or disabling tests.
2. Edit files in `src/` and `tests/` only; **do not** commit generated `dist/` or `coverage/` output.
3. Keep pull requests focused and small, and add or update unit/E2E tests for every bug fix or behavior change.
4. If a change intentionally alters the public API or `.d.ts` surface, rebuild `dist/` (`npm run dist`), update the snapshots (`npx vitest run -u tests/node/package.test.ts`), and explain the API change in your PR description.
5. Use [Angular-style commit messages](https://github.com/angular/angular.js/blob/v1.4.8/CONTRIBUTING.md#commit) (for example, `fix(pan): ...`, `feat(tap): ...`, `refactor(core): ...`, `docs: ...`).
6. Run `npm run check:task` locally and note which browser engines you tested in your PR description.
