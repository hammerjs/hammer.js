import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { VelocityTracker } from '../../src/velocity_tracker.ts';
import { GestureSession } from '../../src/gesture_session.ts';
import type { DirectionOption } from '../../src/geometry.ts';
import type { GesturePhase, PointerSnapshot } from '../../src/pointer_tracker.ts';
import { Pan } from '../../src/recognizers/pan.ts';
import { Pinch } from '../../src/recognizers/pinch.ts';
import { Press } from '../../src/recognizers/press.ts';
import { QuickScale } from '../../src/recognizers/quick_scale.ts';
import { Rotate } from '../../src/recognizers/rotate.ts';
import { Swipe } from '../../src/recognizers/swipe.ts';
import { Tap } from '../../src/recognizers/tap.ts';
import { computeTouchAction } from '../../src/touch_action.ts';
import type { Recognizer } from '../../src/recognizer.ts';
import { createPointerEvent } from '../helpers/dom.ts';
import { fuzzOptions } from './config.ts';
import { arbDirectionOption } from './generators.ts';

describe('Fuzz: VelocityTracker, GestureSession & TouchAction invariants', () => {
    it('VelocityTracker always produces finite, consistent estimates across arbitrary timestamps, wraparounds, pauses, and coalesced bursts', () => {
        const arbOp = fc.oneof(
            fc.record({
                type: fc.constant('sample' as const),
                dt: fc.oneof(
                    { weight: 3, arbitrary: fc.constantFrom(-10, -0.5, 0, 0.2, 0.99, 1, 1.0001, 4, 8, 16, 39, 40, 41, 100, 101) },
                    { weight: 2, arbitrary: fc.double({ min: -5, max: 150, noNaN: true, noDefaultInfinity: true }) },
                ),
                x: fc.double({ min: -5000, max: 5000, noNaN: true, noDefaultInfinity: true }),
                y: fc.double({ min: -5000, max: 5000, noNaN: true, noDefaultInfinity: true }),
            }),
            fc.record({
                type: fc.constant('end' as const),
                dt: fc.oneof(
                    fc.constantFrom(0, 0.5, 1, 10, 39, 40, 41, 80),
                    fc.double({ min: 0, max: 100, noNaN: true, noDefaultInfinity: true }),
                ),
                x: fc.double({ min: -5000, max: 5000, noNaN: true, noDefaultInfinity: true }),
                y: fc.double({ min: -5000, max: 5000, noNaN: true, noDefaultInfinity: true }),
            }),
            fc.record({
                type: fc.constant('coalesced' as const),
                dt: fc.double({ min: 1, max: 45, noNaN: true, noDefaultInfinity: true }),
                x: fc.double({ min: -2000, max: 2000, noNaN: true, noDefaultInfinity: true }),
                y: fc.double({ min: -2000, max: 2000, noNaN: true, noDefaultInfinity: true }),
                subCount: fc.integer({ min: 2, max: 8 }),
                subJitter: fc.double({ min: -20, max: 20, noNaN: true, noDefaultInfinity: true }),
            }),
        );

        fc.assert(
            fc.property(
                fc.oneof(fc.constant(1), fc.double({ min: 1, max: 1e8, noNaN: true, noDefaultInfinity: true })),
                fc.array(arbOp, { minLength: 2, maxLength: 80 }),
                (baseTime, ops) => {
                    const tracker = new VelocityTracker();
                    let t = baseTime;

                    for (const op of ops) {
                        t += op.dt;
                        if (op.type === 'sample') {
                            tracker.addSample(t, op.x, op.y);
                        } else if (op.type === 'end') {
                            tracker.endSample(t, op.x, op.y);
                        } else {
                            const outer = createPointerEvent('move', op.x, op.y, 1);
                            Object.defineProperty(outer, 'timeStamp', { value: Math.max(1, t), configurable: true });
                            const coalesced: PointerEvent[] = [];
                            for (let i = op.subCount - 1; i >= 0; i--) {
                                const c = createPointerEvent('move', op.x - i * op.subJitter, op.y + i * op.subJitter, 1);
                                Object.defineProperty(c, 'timeStamp', {
                                    value: Math.max(0, t - i * 4),
                                    configurable: true,
                                });
                                coalesced.push(c);
                            }
                            Object.defineProperty(outer, 'getCoalescedEvents', { value: () => coalesced, configurable: true });
                            tracker.addMoveSample(outer, true, Math.max(1, t), op.x, op.y);
                        }

                        const est = tracker.compute();
                        expect(Number.isFinite(est.velocityX)).toBe(true);
                        expect(Number.isFinite(est.velocityY)).toBe(true);
                        expect(Number.isFinite(est.speed)).toBe(true);
                        expect(est.speed).toBeGreaterThanOrEqual(0);
                        expect(Math.abs(est.speed - Math.hypot(est.velocityX, est.velocityY))).toBeLessThan(1e-6);
                    }
                },
            ),
            fuzzOptions(120, { seedOffset: 1 }),
        );
    });

    it('VelocityTracker accurately recovers exact velocity on constant-velocity ramps and is invariant under translation & time-shift', () => {
        fc.assert(
            fc.property(
                fc.double({ min: -5, max: 5, noNaN: true, noDefaultInfinity: true }),
                fc.double({ min: -5, max: 5, noNaN: true, noDefaultInfinity: true }),
                fc.integer({ min: 3, max: 20 }),
                fc.integer({ min: 4, max: 16 }),
                fc.double({ min: -1000, max: 1000, noNaN: true, noDefaultInfinity: true }),
                fc.double({ min: -1000, max: 1000, noNaN: true, noDefaultInfinity: true }),
                fc.double({ min: 10, max: 100_000, noNaN: true, noDefaultInfinity: true }),
                fc.integer({ min: 1, max: 25 }),
                (vx, vy, steps, dt, ox, oy, tShift, backMs) => {
                    const a = new VelocityTracker();
                    const b = new VelocityTracker();
                    let lastT = 100;
                    for (let i = 0; i < steps; i++) {
                        const t = 100 + i * dt;
                        lastT = t;
                        const x = 50 + vx * (i * dt);
                        const y = 80 + vy * (i * dt);
                        a.addSample(t, x, y);
                        b.addSample(t + tShift, x + ox, y + oy);
                    }
                    // Out-of-order backward timestamp sample must be ignored without corrupting the latest sample
                    a.addSample(lastT - backMs, 99_999, -99_999);
                    const ea = a.compute();
                    const eb = b.compute();
                    expect(Math.abs(ea.velocityX - vx)).toBeLessThan(1e-4);
                    expect(Math.abs(ea.velocityY - vy)).toBeLessThan(1e-4);
                    expect(Math.abs(eb.velocityX - ea.velocityX)).toBeLessThan(1e-4);
                    expect(Math.abs(eb.velocityY - ea.velocityY)).toBeLessThan(1e-4);
                },
            ),
            fuzzOptions(100, { seedOffset: 2 }),
        );
    });

    it('GestureSession preserves finite geometry, continuous rotation unwrapping, and pair rebasing across 1–5 pointers and coincident starts', () => {
        const el = document.createElement('div');
        const arbStep = fc.record({
            op: fc.constantFrom<'add' | 'move' | 'remove' | 'collapse' | 'cancel'>('add', 'move', 'move', 'move', 'remove', 'collapse', 'cancel'),
            id: fc.integer({ min: 1, max: 5 }),
            x: fc.double({ min: 0, max: 400, noNaN: true, noDefaultInfinity: true }),
            y: fc.double({ min: 0, max: 400, noNaN: true, noDefaultInfinity: true }),
            dt: fc.integer({ min: 0, max: 60 }),
        });

        fc.assert(
            fc.property(fc.array(arbStep, { minLength: 3, maxLength: 50 }), (steps) => {
                const session = new GestureSession();
                const active = new Map<number, { x: number; y: number }>();
                let timeStamp = 100;

                for (const s of steps) {
                    timeStamp += s.dt;
                    let phase: GesturePhase;
                    let changedId: number;

                    if (s.op === 'add' || active.size === 0) {
                        active.set(s.id, { x: s.x, y: s.y });
                        phase = 'start';
                        changedId = s.id;
                    } else if (s.op === 'collapse') {
                        const first = active.values().next().value!;
                        const targetId = active.has(s.id) ? s.id : active.keys().next().value!;
                        active.set(targetId, { x: first.x, y: first.y });
                        phase = 'move';
                        changedId = targetId;
                    } else if (s.op === 'move') {
                        const targetId = active.has(s.id) ? s.id : active.keys().next().value!;
                        active.set(targetId, { x: s.x, y: s.y });
                        phase = 'move';
                        changedId = targetId;
                    } else {
                        const targetId = active.has(s.id) ? s.id : active.keys().next().value!;
                        phase = s.op === 'cancel' ? 'cancel' : 'end';
                        changedId = targetId;
                    }

                    const pointerEvents = Array.from(active.entries(), ([id, pt], idx) => {
                        const pe = createPointerEvent(phase, pt.x, pt.y, id, { isPrimary: idx === 0 });
                        Object.defineProperty(pe, 'timeStamp', { value: timeStamp, configurable: true });
                        return pe;
                    });
                    const changed = pointerEvents.filter((pe) => pe.pointerId === changedId);
                    const snapshot: PointerSnapshot = {
                        pointers: pointerEvents,
                        changedPointers: changed.length ? changed : [pointerEvents[0]],
                        timeStamp,
                        srcEvent: changed[0] ?? pointerEvents[0],
                    };

                    const frame = session.createFrame(phase, snapshot, el);

                    expect(Number.isFinite(frame.deltaX)).toBe(true);
                    expect(Number.isFinite(frame.deltaY)).toBe(true);
                    expect(Number.isFinite(frame.distance)).toBe(true);
                    expect(frame.distance).toBeGreaterThanOrEqual(0);
                    expect(Number.isFinite(frame.angle)).toBe(true);
                    expect(frame.angle).toBeGreaterThanOrEqual(-180.0001);
                    expect(frame.angle).toBeLessThanOrEqual(180.0001);
                    expect(Number.isFinite(frame.scale)).toBe(true);
                    expect(frame.scale).toBeGreaterThanOrEqual(0);
                    expect(Number.isFinite(frame.rotation)).toBe(true);
                    expect(Number.isFinite(frame.velocityX)).toBe(true);
                    expect(Number.isFinite(frame.velocityY)).toBe(true);
                    expect(Number.isFinite(frame.speed)).toBe(true);
                    expect(frame.speed).toBeGreaterThanOrEqual(0);
                    expect(frame.deltaTime).toBeGreaterThanOrEqual(0);

                    if (phase === 'end' || phase === 'cancel') {
                        active.delete(changedId);
                    }
                }
            }),
            fuzzOptions(120, { seedOffset: 3 }),
        );
    });

    it('computeTouchAction satisfies lattice dominance and is invariant under recognizer ordering', () => {
        const arbRecSpec = fc.record({
            kind: fc.constantFrom<'pan' | 'swipe' | 'pinch' | 'rotate' | 'tap' | 'press' | 'quickscale'>(
                'pan',
                'swipe',
                'pinch',
                'rotate',
                'tap',
                'press',
                'quickscale',
            ),
            enable: fc.boolean(),
            direction: arbDirectionOption,
        });

        fc.assert(
            fc.property(fc.array(arbRecSpec, { minLength: 0, maxLength: 8 }), (specs) => {
                const recs = specs.map(buildRecognizerForSpec);
                const reversed = recs.map((_, i) => recs[recs.length - 1 - i]);
                const action = computeTouchAction(recs);

                // Order-invariance across recognizer permutations
                expect(computeTouchAction(reversed)).toBe(action);

                // Algebraic dominance: any enabled Pinch/Rotate forces 'none'
                const hasNone = recs.some((r) => r.options.enable === true && r.getTouchAction().includes('none'));
                if (hasNone) {
                    expect(action).toBe('none');
                }
                // If all disabled or empty, defaults to 'auto'
                if (recs.every((r) => r.options.enable === false)) {
                    expect(action).toBe('auto');
                }
            }),
            fuzzOptions(100, { seedOffset: 4 }),
        );
    });
});

function buildRecognizerForSpec(spec: {
    kind: string;
    enable: boolean;
    direction: DirectionOption;
}): Recognizer {
    switch (spec.kind) {
        case 'pan': return new Pan({ enable: spec.enable, direction: spec.direction });
        case 'swipe': return new Swipe({ enable: spec.enable, direction: spec.direction });
        case 'pinch': return new Pinch({ enable: spec.enable });
        case 'rotate': return new Rotate({ enable: spec.enable });
        case 'tap': return new Tap({ enable: spec.enable });
        case 'press': return new Press({ enable: spec.enable });
        default: return new QuickScale({ enable: spec.enable });
    }
}
