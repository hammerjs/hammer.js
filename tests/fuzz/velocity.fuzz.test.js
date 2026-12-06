import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fuzzOptions } from './config.js';
import { arbDirectionOption, resolveDirection } from './generators.js';

function buildRecognizerForSpec(spec, idx) {
    const dir = resolveDirection(spec.direction);
    const event = `${spec.kind}_${idx}`;
    switch (spec.kind) {
        case 'pan': return new Hammer.Pan({ event, enable: spec.enable, direction: dir });
        case 'swipe': return new Hammer.Swipe({ event, enable: spec.enable, direction: dir });
        case 'pinch': return new Hammer.Pinch({ event, enable: spec.enable });
        case 'rotate': return new Hammer.Rotate({ event, enable: spec.enable });
        case 'tap': return new Hammer.Tap({ event, enable: spec.enable });
        case 'press': return new Hammer.Press({ event, enable: spec.enable });
        default: return new Hammer.QuickScale({ event, enable: spec.enable });
    }
}

describe('Fuzz: Velocity tracker, session geometry & TouchAction invariants', () => {
    it('recordVelocitySample + computeWeightedVelocity always produce finite estimates across arbitrary timestamps, pauses, and wraparounds', () => {
        const arbOp = fc.record({
            dt: fc.oneof(
                { weight: 3, arbitrary: fc.constantFrom(-500, -101, -100, -10, -0.5, 0, 0.2, 0.99, 1, 1.0001, 4, 8, 16, 39, 40, 41, 100, 101) },
                { weight: 2, arbitrary: fc.double({ min: -5, max: 150, noNaN: true, noDefaultInfinity: true }) },
            ),
            x: fc.double({ min: -5000, max: 5000, noNaN: true, noDefaultInfinity: true }),
            y: fc.double({ min: -5000, max: 5000, noNaN: true, noDefaultInfinity: true }),
        });

        fc.assert(
            fc.property(
                fc.oneof(fc.constant(1), fc.double({ min: 1, max: 1e8, noNaN: true, noDefaultInfinity: true })),
                fc.array(arbOp, { minLength: 2, maxLength: 80 }),
                (baseTime, ops) => {
                    const samples = [];
                    let t = baseTime;
                    for (const op of ops) {
                        t = Math.max(0, t + op.dt);
                        $H.recordVelocitySample(samples, t, op.x, op.y);
                        expect(samples.length).toBeLessThanOrEqual(32);
                        const out = {};
                        $H.computeWeightedVelocity(samples, out);
                        expect(Number.isFinite(out.velocityX)).toBe(true);
                        expect(Number.isFinite(out.velocityY)).toBe(true);
                        expect(Number.isFinite(out.velocity)).toBe(true);
                        expect(Math.abs(out.velocity)).toBeCloseTo(Math.max(Math.abs(out.velocityX), Math.abs(out.velocityY)), 6);
                    }
                },
            ),
            fuzzOptions(120, { seedOffset: 1 }),
        );
    });

    it('computeWeightedVelocity recovers exact velocity on constant-velocity ramps (including >32 buffer overflow) and is invariant under translation & time-shift', () => {
        fc.assert(
            fc.property(
                fc.double({ min: -5, max: 5, noNaN: true, noDefaultInfinity: true }),
                fc.double({ min: -5, max: 5, noNaN: true, noDefaultInfinity: true }),
                fc.integer({ min: 3, max: 45 }),
                fc.integer({ min: 4, max: 16 }),
                fc.double({ min: -1000, max: 1000, noNaN: true, noDefaultInfinity: true }),
                fc.double({ min: -1000, max: 1000, noNaN: true, noDefaultInfinity: true }),
                fc.double({ min: 10, max: 100_000, noNaN: true, noDefaultInfinity: true }),
                fc.integer({ min: 1, max: 100 }),
                (vx, vy, steps, dt, ox, oy, tShift, backMs) => {
                    const sa = [];
                    const sb = [];
                    let lastT = 200;
                    for (let i = 0; i < steps; i++) {
                        const t = 200 + i * dt;
                        lastT = t;
                        const x = 50 + vx * (i * dt);
                        const y = 80 + vy * (i * dt);
                        $H.recordVelocitySample(sa, t, x, y);
                        $H.recordVelocitySample(sb, t + tShift, x + ox, y + oy);
                    }
                    expect(sa.length).toBeLessThanOrEqual(32);
                    // Out-of-order backward timestamp sample within 100ms horizon is ignored
                    $H.recordVelocitySample(sa, lastT - backMs, 99_999, -99_999);
                    const ea = {};
                    const eb = {};
                    $H.computeWeightedVelocity(sa, ea);
                    $H.computeWeightedVelocity(sb, eb);
                    expect(Math.abs(ea.velocityX - vx)).toBeLessThan(1e-4);
                    expect(Math.abs(ea.velocityY - vy)).toBeLessThan(1e-4);
                    expect(Math.abs(eb.velocityX - ea.velocityX)).toBeLessThan(1e-4);
                    expect(Math.abs(eb.velocityY - ea.velocityY)).toBeLessThan(1e-4);
                },
            ),
            fuzzOptions(100, { seedOffset: 2 }),
        );
    });

    it('computeInputData preserves finite geometry, rotation unwrapping, and pair rebasing across 1–5 pointers and coincident starts', () => {
        const el = document.createElement('div');
        const arbStep = fc.record({
            op: fc.constantFrom('add', 'move', 'move', 'move', 'remove', 'collapse', 'cancel'),
            id: fc.integer({ min: 1, max: 5 }),
            x: fc.double({ min: 0, max: 400, noNaN: true, noDefaultInfinity: true }),
            y: fc.double({ min: 0, max: 400, noNaN: true, noDefaultInfinity: true }),
            dt: fc.integer({ min: 0, max: 60 }),
        });

        fc.assert(
            fc.property(fc.array(arbStep, { minLength: 3, maxLength: 50 }), (steps) => {
                const mc = new Hammer.Manager(el, { recognizers: [] });
                const active = new Map();
                let timeStamp = 100;

                try {
                    for (const s of steps) {
                        timeStamp += s.dt;
                        let evType;
                        let changedId;

                        if ((s.op === 'add' && !active.has(s.id)) || active.size === 0) {
                            active.set(s.id, { x: s.x, y: s.y });
                            evType = $H.INPUT_START;
                            changedId = s.id;
                        } else if (s.op === 'collapse') {
                            const first = active.values().next().value;
                            const targetId = active.has(s.id) ? s.id : active.keys().next().value;
                            active.set(targetId, { x: first.x, y: first.y });
                            evType = $H.INPUT_MOVE;
                            changedId = targetId;
                        } else if (s.op === 'move') {
                            const targetId = active.has(s.id) ? s.id : active.keys().next().value;
                            active.set(targetId, { x: s.x, y: s.y });
                            evType = $H.INPUT_MOVE;
                            changedId = targetId;
                        } else {
                            const targetId = active.has(s.id) ? s.id : active.keys().next().value;
                            evType = s.op === 'cancel' ? $H.INPUT_CANCEL : $H.INPUT_END;
                            changedId = targetId;
                        }

                        const pointers = Array.from(active.entries(), ([id, pt]) => ({
                            pointerId: id,
                            clientX: pt.x,
                            clientY: pt.y,
                        }));
                        const changed = pointers.filter((p) => p.pointerId === changedId);
                        const srcType = evType === $H.INPUT_START
                            ? 'pointerdown'
                            : (evType === $H.INPUT_END ? 'pointerup' : (evType === $H.INPUT_CANCEL ? 'pointercancel' : 'pointermove'));
                        const input = {
                            pointers,
                            changedPointers: changed.length ? changed : [pointers[0]],
                            pointerType: 'touch',
                            srcEvent: {
                                type: srcType,
                                target: el,
                                timeStamp,
                                cancelable: true,
                                preventDefault() {},
                            },
                        };

                        $H.inputHandler(mc, evType, input);

                        expect(Number.isFinite(input.deltaX)).toBe(true);
                        expect(Number.isFinite(input.deltaY)).toBe(true);
                        expect(Number.isFinite(input.distance)).toBe(true);
                        expect(input.distance).toBeGreaterThanOrEqual(0);
                        expect(input.distance).toBeCloseTo(Math.hypot(input.deltaX, input.deltaY), 6);
                        expect(Number.isFinite(input.angle)).toBe(true);
                        expect(input.angle).toBeGreaterThanOrEqual(-180.0001);
                        expect(input.angle).toBeLessThanOrEqual(180.0001);
                        expect(Number.isFinite(input.scale)).toBe(true);
                        expect(input.scale).toBeGreaterThanOrEqual(0);
                        expect(Number.isFinite(input.rotation)).toBe(true);
                        expect(Number.isFinite(input.velocityX)).toBe(true);
                        expect(Number.isFinite(input.velocityY)).toBe(true);
                        expect(Number.isFinite(input.velocity)).toBe(true);
                        expect(input.deltaTime).toBeGreaterThanOrEqual(0);

                        if (evType === $H.INPUT_END || evType === $H.INPUT_CANCEL) {
                            active.delete(changedId);
                        }
                    }
                } finally {
                    mc.destroy();
                }
            }),
            fuzzOptions(120, { seedOffset: 3 }),
        );
    });

    it('TouchAction.compute satisfies lattice dominance and is invariant under recognizer ordering', () => {
        const arbRecSpec = fc.record({
            kind: fc.constantFrom('pan', 'swipe', 'pinch', 'rotate', 'tap', 'press', 'quickscale'),
            enable: fc.boolean(),
            direction: arbDirectionOption,
        });

        const el = document.createElement('div');
        fc.assert(
            fc.property(fc.array(arbRecSpec, { minLength: 0, maxLength: 8 }), (specs) => {
                const fwd = specs.map(buildRecognizerForSpec);
                const rev = specs.slice().reverse().map(buildRecognizerForSpec);
                const mcFwd = new Hammer.Manager(el, { touchAction: 'compute' });
                const mcRev = new Hammer.Manager(el, { touchAction: 'compute' });
                try {
                    mcFwd.add(fwd);
                    mcRev.add(rev);
                    const action = mcFwd.touchAction.compute();
                    expect(mcRev.touchAction.compute()).toBe(action);

                    const hasNone = fwd.some((r) => r.options.enable === true && r.getTouchAction().includes('none'));
                    if (hasNone) {
                        expect(action).toBe('none');
                    }
                    if (fwd.every((r) => r.options.enable === false)) {
                        expect(action).toBe('auto');
                    }
                } finally {
                    mcFwd.destroy();
                    mcRev.destroy();
                }
            }),
            fuzzOptions(100, { seedOffset: 4 }),
        );
    });
});
