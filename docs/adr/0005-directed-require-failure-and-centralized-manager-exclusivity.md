# ADR 0005: Directed `requireFailure` and Centralized `Manager` Exclusivity

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

In Hammer.js `2.0`, `tap.requireFailure(doubletap)` was implemented symmetrically/bidirectionally, which caused subtle registration-order dependencies and prevented repeated 3+ taps from firing reliably. Separately, recognizer exclusivity (`curRecognizer`) was partly driven by recognizers mutating manager state from inside `emit()` (e.g. `Press` claiming ownership and overloading `'pending'` during emission), which led to silent-recognizer bugs and re-entrancy hazards.

## Decision

1. **Strictly directed `requireFailure`:** `A.requireFailure(B)` records a one-way dependency (`A.requireFail` → `B`, with an internal reverse index `B.requiredBy` → `A` solely for O(1) teardown on `Manager.remove()` / `destroy()`). `B` is never blocked by `A`, and cross-manager `requireFailure` links reset cleanly on new gesture sessions.
2. **Symmetric `recognizeWith`:** `A.recognizeWith(B)` and `A.dropRecognizeWith(B)` remain strictly symmetric on both recognizers.
3. **Centralized exclusivity in `Manager`:** Only `Manager.recognize()` and `Manager.completeAsync(recognizer, frame, state)` mutate `curRecognizer` (promoting any remaining simultaneous active recognizer when the current owner finishes, cancels, disables, or is removed). Recognizer `emit()` methods are pure event emitters that never mutate `this.state` or claim ownership.
4. **Uniform state vocabulary:** `'pending'` exclusively means *"waiting asynchronously to see if a required recognizer fails before emitting"* (`Tap`), while `'began'` → `'changed'` / `'ended'` / `'cancelled'` uniformly represent active continuous gestures (`Pan`, `Pinch`, `Rotate`, and `Press`).

## Consequences

- **Positive:** Eliminates registration-order surprises on `tap` + `doubletap` and nested carousels, removes circular `Recognizer` ↔ `Manager` claim hooks, and guarantees exclusive ownership stays consistent across async timers, dynamic `set({ enable: false })`, and mid-emit `remove()` / `destroy()`.
- **Negative / Trade-off:** `Press` now reports `state === 'began'` while held and `'ended'` on `pressup` (instead of overloading `'pending'`/`'recognized'`), which is documented in `CHANGELOG.md` and `MIGRATION.md`.
