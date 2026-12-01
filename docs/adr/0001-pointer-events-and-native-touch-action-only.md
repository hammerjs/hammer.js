# ADR 0001: Pointer Events and Native CSS `touch-action` Only

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Hammer.js `2.x` maintained five input drivers (`TouchInput`, `MouseInput`, `TouchMouseInput`, `SingleTouchInput`, `PointerEventInput`), IE10 `MSPointer*` compatibility, UA/feature probing, and a JavaScript `preventDefault()` polyfill for browsers lacking CSS `touch-action`. That machinery accounted for a large share of bundle size, subtle synthetic-mouse race conditions, and non-passive scroll listener penalties.

All **Baseline Widely available** browsers (`Chrome/Edge >= 111`, `Firefox >= 114`, `Safari/iOS >= 16.4`) natively implement W3C Pointer Events and standard CSS `touch-action`.

## Decision

1. Build Hammer.js `3.0` exclusively on standard DOM Pointer Events via a single internal `PointerTracker` (`src/pointer_tracker.ts`), dropping `inputClass` and all legacy Touch/Mouse drivers.
2. Rely exclusively on native CSS `touch-action` applied through `InlineStyles` (`src/inline_styles.ts`) with `CSS.supports('touch-action', value)` validation (gracefully handling engines such as Safari that reject compound `pan-x/y pinch-zoom` tokens).
3. Attach `pointermove`, `pointerup`, `pointercancel`, and `blur` listeners on `window` lazily only while at least one pointer is active.

## Consequences

- **Positive:** Eliminates synthetic mouse deduplication heuristics, removes non-passive `touchmove` scroll-blocking penalties, enables true stylus/pen support (`pressure`, `tiltX`/`tiltY`, chorded barrel buttons via `ev.buttons`), cuts idle page overhead to a single `pointerdown` listener per `Manager`, and reduces minified+brotli bundle size significantly (`7.89 kB` brotli).
- **Negative / Trade-off:** Browsers without Pointer Events or CSS `touch-action` are unsupported; users needing legacy fallback drivers must remain on `hammerjs@2`. Targets without `.style` (`window`, `document`) require consumers to apply CSS `touch-action` to a styled ancestor/element directly.
