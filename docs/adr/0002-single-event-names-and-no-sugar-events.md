# ADR 0002: Single Event Names and No Directional/Scale Sugar Events

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Hammer.js `2.x` accepted space-separated event strings in `mc.on('panstart panmove', fn)` / `mc.off(...)`, emitted redundant directional/scale sugar events (`panleft`, `panright`, `panup`, `pandown`, `swipeleft`, `swiperight`, `swipeup`, `swipedown`, `pinchin`, `pinchout`), and emitted a `hammer.input` meta-event on every raw pointer frame.

In practice:
- Space-separated strings prevented simple, fast, strongly typed `EventEmitter` lookup and required recursive TypeScript template-literal parsing across `on()`/`off()`/`emit()`.
- Sugar events forced extra `emit()` calls and object allocations on every move frame, produced subtle ordering surprises when `ev.direction` oscillated mid-pan, and duplicated information already carried on `ev.direction` and `ev.scale`.
- `hammer.input` leaked internal frame data (`scale`/`rotation`/`phase`) onto public listeners when native DOM Pointer Events already serve raw input needs.

## Decision

1. `Manager.on(event, handler, options?)`, `Manager.off(event, handler?)`, and `Manager.emit(event, data)` accept a **single event name** only.
2. Remove all directional/scale sugar events (`panleft`..`pandown`, `swipeleft`..`swipedown`, `pinchin`, `pinchout`) and `hammer.input`. Built-in recognizers emit only lifecycle events (`<event>`, `<event>start`, `<event>move`, `<event>end`, `<event>cancel`, plus `pressup`).
3. Expose `ev.direction` (`'none' | 'left' | 'right' | 'up' | 'down'`) on all `RecognizerEvent`s and `ev.scale` on `PinchEvent` so consumers branch explicitly with full type inference.

## Consequences

- **Positive:** Simpler `EventEmitter` (`O(1)` `Map` lookup, zero string splitting on every `on`/`off`), dramatically fewer allocations per frame on `pan`/`pinch` hot paths, and clean non-recursive TypeScript overloads (`RecognizerEventMap` + `RecognizerEventFor<S>`) across `on()`, `off()`, and `emit()`.
- **Negative / Trade-off:** Migrating plain-JS v2 apps requires replacing space-separated strings and sugar event names (documented in `MIGRATION.md` under Silent JavaScript Traps).
