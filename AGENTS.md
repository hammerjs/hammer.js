# Agent Guidelines for Hammer.js

## Workflow & Verification

- Use **snake_case** filenames in `src/` (for example, `gesture_session.ts`, `velocity_tracker.ts`).
- Use **TypeScript `private`** for single-class internals and `/** @internal */` for cross-module internal seams (do not use `#private` syntax or `_`-prefixed names).
- Never commit `dist/` or `coverage/`.
- Run `npm test` (lint, dist, typecheck, `publint`, and Vitest) before finishing any task.
- Use Angular-style commit messages (`feat(scope): ...`, `fix(scope): ...`, `refactor(scope)!: ...`, `docs: ...`, `chore(build): ...`).
