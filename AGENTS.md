# Agent Guidelines for Hammer.js

Read [`CONSTRAINTS.md`](CONSTRAINTS.md) before modifying code or tests.

## Workflow & Verification

- Use **snake_case** filenames in `src/` (for example, `gesture_session.ts`, `velocity_tracker.ts`).
- Use **TypeScript `private`** for single-class internals and `/** @internal */` for cross-module internal seams (do not use `#private` syntax or `_`-prefixed names).
- Keep all built-in `static defaults` frozen with `/* @__PURE__ */ Object.freeze(...)` so ESM tree-shaking remains intact.
- Never commit `dist/` or `coverage/`.
- Run `npm run check:fast` while iterating and `npm run check:task` before finishing any task.
- When intentionally changing the public API or `.d.ts` output, rebuild `dist/` (`npm run dist`), update snapshots (`npx vitest run -u tests/node/package.test.ts`), and inspect the snapshot diff carefully.
- Use Angular-style commit messages (`feat(scope): ...`, `fix(scope): ...`, `refactor(scope)!: ...`, `docs: ...`, `chore(build): ...`).
