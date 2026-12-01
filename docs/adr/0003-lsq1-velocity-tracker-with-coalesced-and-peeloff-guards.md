# ADR 0003: LSQ1 Velocity Tracker with Coalesced Sampling and Peel-Off Guards

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Hammer.js `2.0` estimated velocity by taking a finite difference across two samples separated by ~25 ms. On high-refresh-rate displays (`120 Hz`–`240 Hz`), jittery touch digitizers, or slow finger lifts, 2-point differencing amplified quantization noise, misread late flicks, and frequently reported false zero or inverted velocity on finger lift ("peel-off" drift as touch contact area shrinks).

## Decision

Implement a dedicated `VelocityTracker` (`src/velocity_tracker.ts`) using **recency-weighted 1st-order least squares (LSQ1)** over a bounded `100 ms` horizon in a 32-slot ring buffer:

1. **Coalesced sub-frame sampling:** On single-pointer `move` frames (when not rebasing after a partial liftoff), read `PointerEvent.getCoalescedEvents()` when available, downsampling to at most `250 Hz` (`4 ms` minimum interval) and deduplicating VSync-lagged outer frames within `20 ms`.
2. **Monotonic hardware timestamps:** Prefer `srcEvent.timeStamp` (`DOMHighResTimeStamp`), falling back to `performance.now()`, and reset cleanly on backward clock jumps.
3. **Peel-off and pause protection:** On `end`, suppress tiny terminal lift drift within the final `40 ms` window while still allowing genuine 1-frame fast flicks; if a pointer rests stationary past `40 ms`, report zero velocity.
4. **Expose unsigned `speed` + signed `velocityX`/`velocityY`:** Replace v2's confusing signed dominant-axis `velocity` scalar with Euclidean `speed = Math.hypot(velocityX, velocityY)` alongside signed `velocityX` and `velocityY`. `Swipe` projects `(velocityX, velocityY)` onto `offsetDirection` so reverse-flicks are rejected cleanly.

## Consequences

- **Positive:** Smooth, repeatable flick and swipe detection across `60 Hz` and `120 Hz+` displays without false zero-velocity drops on finger lift, using O(1) fixed memory (32-sample ring buffer) and zero per-sample heap allocations.
- **Negative / Trade-off:** `ev.timeStamp` is monotonic (`DOMHighResTimeStamp`) rather than Unix epoch `Date.now()`, and tests mocking `PointerEvent` timestamps must advance monotonic timestamps rather than wall-clock `Date.now()`.
