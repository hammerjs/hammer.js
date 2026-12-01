# ADR 0004: Immutable `GestureFrame` and Per-Emit `RecognizerEvent` Snapshots

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

In Hammer.js `2.x`, a single mutable `inputData` object was passed sequentially to every recognizer and reused across every emitted event in the same frame. Recognizers mutated `input.type`, `input.direction`, `input.additionalEvent`, `input.scale`, and `input.rotation` in place. This caused two chronic bug classes:

1. **Cross-recognizer state corruption:** Simultaneous `Pan` (with horizontal axis clamping) and `Rotate` could leak `Pan`'s clamped `direction` or `additionalEvent` onto `Rotate`.
2. **Event clobbering for consumers:** Storing or asynchronously logging `ev` from `panstart` saw `ev.type` overwritten to `'pan'` or `'panmove'` before a microtask ran.

## Decision

1. Separate internal recognizer input (**`GestureFrame`**, built once per pointer event by `GestureSession`) from public emitted payloads (**`RecognizerEvent`**, built per emitted event name by `createRecognizerEvent()`).
2. Treat `GestureFrame` as strictly `readonly` across all recognizers — recognizers compute overrides locally (e.g. `Pan`'s axis-clamped `direction`, `Pinch`'s `scale`, `Rotate`'s `rotation`, `Tap`'s `tapCount`) and pass them as `extra?: RecognizerEventExtra` to `emitEvent()`.
3. Allocate a fresh plain-object `RecognizerEvent` per emitted event name **only** when `domEvents: true` or at least one JS listener is registered for that event (`Manager.emitFrame()` fast-path skips allocation entirely when unobserved).

## Consequences

- **Positive:** Eliminates an entire class of simultaneous-recognizer leaks and async `ev.type` mutation bugs; allows clean scoped TypeScript payload types (`TapEvent`, `PinchEvent`, `RotateEvent`) with zero stray `scale: 1` / `rotation: 0` noise on unrelated events; keeps unobserved frames allocation-free.
- **Negative / Trade-off:** Active listeners receive one small plain object allocation per emitted event name (measured at `< 5 µs/op` total on 1-finger `panmove` in Chromium).
