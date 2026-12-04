import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanupHitAreas, createHitArea } from '../helpers/utils.js';
import { fuzzOptions } from './config.js';
import {
    arbChaoticTrace,
    arbMultiPointerRebaseIntent,
    arbPanIntent,
    arbPinchIntent,
    arbPressIntent,
    arbRotateIntent,
    arbSwipeIntent,
    arbTapIntent,
    directionToName,
    resolveDirection,
} from './generators.js';
import { attachOracle, verifySyntheticSentinelRecovery } from './oracles.js';
import { runSyntheticTouchTrace, runSyntheticTrace } from './trace.js';

describe('Fuzz (Tier 1): Synthetic PointerEvent, Legacy TouchEvent & Fake-Timer Property Suite', () => {
    let el;
    let managers;

    function track(mc) {
        managers.push(mc);
        return mc;
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        el = createHitArea(null, { width: '400px', height: '400px' });
        managers = [];
    });

    afterEach(() => {
        while (managers.length) {
            managers.pop().destroy();
        }
        cleanupHitAreas();
        vi.useRealTimers();
    });

    it('chaotic 1–5 finger, mixed-device, pointers:0, and malformed PointerEvent traces preserve all invariants and recover cleanly', () => {
        fc.assert(
            fc.property(
                arbChaoticTrace({ maxPointers: 5, minSteps: 6, maxSteps: 36, allowMalformed: true }),
                fc.boolean(),
                (trace, useZeroPointers) => {
                    const mc = track(new Hammer(el));
                    mc.get('pinch').set({ enable: true, pointers: useZeroPointers ? 0 : 2 });
                    mc.get('rotate').set({ enable: true, pointers: useZeroPointers ? 0 : 2 });
                    mc.get('pan').set({ direction: Hammer.DIRECTION_ALL, pointers: useZeroPointers ? 0 : 1 });
                    mc.get('swipe').set({ direction: Hammer.DIRECTION_ALL });
                    mc.get('tap').requireFailure('doubletap');

                    const oracle = attachOracle(mc);
                    runSyntheticTrace(el, trace, { allowMalformed: true, autoFinish: true, settleMs: 420 });
                    oracle.assertAll({ checkQuiescence: true });

                    verifySyntheticSentinelRecovery(el, mc);
                    mc.destroy();
                },
            ),
            fuzzOptions(80, { seedOffset: 10 }),
        );
    });

    it('chaotic 1–5 finger legacy TouchEvent traces preserve all invariants on TouchInput and TouchMouseInput', () => {
        fc.assert(
            fc.property(
                arbChaoticTrace({ maxPointers: 5, minSteps: 6, maxSteps: 30, pointerTypes: ['touch', 'mouse'] }),
                fc.constantFrom(Hammer.TouchInput, Hammer.TouchMouseInput),
                (trace, InputClass) => {
                    const mc = track(new Hammer(el, { inputClass: InputClass }));
                    mc.get('pinch').set({ enable: true });
                    mc.get('rotate').set({ enable: true });
                    mc.get('pan').set({ direction: Hammer.DIRECTION_ALL });
                    mc.get('swipe').set({ direction: Hammer.DIRECTION_ALL });
                    mc.get('tap').requireFailure('doubletap');

                    const oracle = attachOracle(mc);
                    runSyntheticTouchTrace(el, trace, {
                        includeMouse: InputClass === Hammer.TouchMouseInput,
                        autoFinish: true,
                        settleMs: 420,
                    });
                    oracle.assertAll({ checkQuiescence: true });
                    mc.destroy();
                },
            ),
            fuzzOptions(60, { seedOffset: 25 }),
        );
    });

    it('validates expected Tap & multi-tap detection (positive & negative zones)', () => {
        fc.assert(
            fc.property(arbTapIntent(), (intent) => {
                const mc = track(new Hammer.Manager(el, {
                    recognizers: [[Hammer.Tap, {
                        event: 'tap',
                        taps: intent.taps,
                        pointers: intent.pointers,
                    }]],
                }));
                const oracle = attachOracle(mc);
                runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 420 });
                oracle.assertAll({ checkQuiescence: true });

                const taps = oracle.ofType('tap');
                if (intent.positive) {
                    expect(taps).toHaveLength(1);
                    expect(taps[0].snapshot.tapCount).toBe(intent.taps);
                } else {
                    expect(taps).toHaveLength(0);
                }
                mc.destroy();
            }),
            fuzzOptions(70, { seedOffset: 11 }),
        );
    });

    it('validates expected Press (including time: 0 synchronous press) and pressup/cancel behavior', () => {
        fc.assert(
            fc.property(arbPressIntent(), (intent) => {
                const mc = track(new Hammer.Manager(el, {
                    recognizers: [[Hammer.Press, { time: intent.time }]],
                }));
                const oracle = attachOracle(mc);
                runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: intent.time + 120 });
                oracle.assertAll({ checkQuiescence: true });

                const pressEvs = oracle.ofType('press');
                const pressUpEvs = oracle.ofType('pressup');
                if (intent.outcome === 'pressup') {
                    expect(pressEvs).toHaveLength(1);
                    expect(pressUpEvs).toHaveLength(1);
                } else if (intent.outcome === 'presscancel') {
                    expect(pressEvs).toHaveLength(1);
                    expect(pressUpEvs).toHaveLength(0);
                } else {
                    expect(pressEvs).toHaveLength(0);
                    expect(pressUpEvs).toHaveLength(0);
                }
                mc.destroy();
            }),
            fuzzOptions(70, { seedOffset: 12 }),
        );
    });

    it('validates expected Pan direction (single & combined bitmasks), cross-axis clamping, and displacement', () => {
        fc.assert(
            fc.property(arbPanIntent(), (intent) => {
                const dirMask = resolveDirection(intent.allowedDirection);
                const mc = track(new Hammer.Manager(el, {
                    recognizers: [[Hammer.Pan, { direction: dirMask }]],
                }));
                const oracle = attachOracle(mc);
                runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 60 });
                oracle.assertAll({ checkQuiescence: true });

                const starts = oracle.ofType('panstart');
                const ends = oracle.ofType('panend');
                if (intent.positive) {
                    expect(starts).toHaveLength(1);
                    expect(ends).toHaveLength(1);
                    expect(directionToName(starts[0].snapshot.direction)).toBe(intent.direction);
                    expect(Math.abs(ends[0].snapshot.deltaX - intent.expectedDeltaX)).toBeLessThan(2);
                    expect(Math.abs(ends[0].snapshot.deltaY - intent.expectedDeltaY)).toBeLessThan(2);
                } else {
                    expect(starts).toHaveLength(0);
                    expect(ends).toHaveLength(0);
                }
                mc.destroy();
            }),
            fuzzOptions(70, { seedOffset: 13 }),
        );
    });

    it('validates expected Swipe velocity, direction (single & combined bitmasks), and maxVelocity/pause rejection', () => {
        fc.assert(
            fc.property(arbSwipeIntent(), (intent) => {
                const dirMask = resolveDirection(intent.allowedDirection);
                const mc = track(new Hammer.Manager(el, {
                    recognizers: [[Hammer.Swipe, { direction: dirMask }]],
                }));
                const oracle = attachOracle(mc);
                runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 60 });
                oracle.assertAll({ checkQuiescence: true });

                const swipes = oracle.ofType('swipe');
                if (intent.positive) {
                    expect(swipes).toHaveLength(1);
                    expect(directionToName(swipes[0].snapshot.direction)).toBe(intent.direction);
                } else {
                    expect(swipes).toHaveLength(0);
                }
                mc.destroy();
            }),
            fuzzOptions(70, { seedOffset: 14 }),
        );
    });

    it('validates expected Pinch scale factor, Rotate continuous ±180° unwrapping, and 3-finger pointers:0 rebasing continuity', () => {
        fc.assert(
            fc.property(arbPinchIntent(), (intent) => {
                const mc = track(new Hammer.Manager(el, {
                    recognizers: [[Hammer.Pinch, { enable: true, threshold: 0.08 }]],
                }));
                const oracle = attachOracle(mc);
                runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 40 });
                oracle.assertAll({ checkQuiescence: true });

                const ends = oracle.ofType('pinchend');
                if (intent.positive) {
                    expect(ends.length).toBeGreaterThanOrEqual(1);
                    expect(Math.abs(ends[0].snapshot.scale - intent.expectedScale)).toBeLessThan(0.25);
                } else {
                    expect(ends).toHaveLength(0);
                }
                mc.destroy();
            }),
            fuzzOptions(60, { seedOffset: 15 }),
        );

        fc.assert(
            fc.property(arbRotateIntent(), (intent) => {
                const mc = track(new Hammer.Manager(el, {
                    recognizers: [[Hammer.Rotate, { enable: true, threshold: 5 }]],
                }));
                const oracle = attachOracle(mc);
                runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 40 });
                oracle.assertAll({ checkQuiescence: true });

                const ends = oracle.ofType('rotateend');
                if (intent.positive) {
                    expect(ends.length).toBeGreaterThanOrEqual(1);
                    expect(Math.sign(ends[0].snapshot.rotation)).toBe(Math.sign(intent.expectedDegrees));
                    expect(Math.abs(ends[0].snapshot.rotation - intent.expectedDegrees)).toBeLessThan(20);
                } else {
                    expect(ends).toHaveLength(0);
                }
                mc.destroy();
            }),
            fuzzOptions(60, { seedOffset: 16 }),
        );

        fc.assert(
            fc.property(arbMultiPointerRebaseIntent(), (intent) => {
                const pan = new Hammer.Pan({ pointers: 0, threshold: 5, direction: Hammer.DIRECTION_ALL });
                const pinch = new Hammer.Pinch({ enable: true, pointers: 0, threshold: 0.05 });
                const rotate = new Hammer.Rotate({ enable: true, pointers: 0, threshold: 5 });
                pan.recognizeWith([pinch, rotate]);
                pinch.recognizeWith(rotate);
                const mc = track(new Hammer.Manager(el));
                mc.add([pan, pinch, rotate]);

                const oracle = attachOracle(mc);
                runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 60 });
                oracle.assertAll({ checkQuiescence: true });
                mc.destroy();
            }),
            fuzzOptions(50, { seedOffset: 22 }),
        );
    });

    it('enforces pairwise recognizeWith & directed requireFailure across arbitrary graphs and nested managers', () => {
        const arbEdges = fc.record({
            simPanPinch: fc.boolean(),
            simPinchRotate: fc.boolean(),
            simPanRotate: fc.boolean(),
            simPanSwipe: fc.boolean(),
            tapReqDouble: fc.boolean(),
            tapReqSwipe: fc.boolean(),
            pressReqPan: fc.boolean(),
        });

        fc.assert(
            fc.property(
                arbEdges,
                arbChaoticTrace({ maxPointers: 3, minSteps: 5, maxSteps: 28 }),
                (edges, trace) => {
                    const pan = new Hammer.Pan({ direction: Hammer.DIRECTION_ALL, threshold: 6 });
                    const swipe = new Hammer.Swipe({ direction: Hammer.DIRECTION_ALL });
                    const pinch = new Hammer.Pinch({ enable: true, threshold: 0.05 });
                    const rotate = new Hammer.Rotate({ enable: true, threshold: 5 });
                    const press = new Hammer.Press({ time: 80 });
                    const doubletap = new Hammer.Tap({ event: 'doubletap', taps: 2 });
                    const tap = new Hammer.Tap({ event: 'tap', taps: 1 });

                    if (edges.simPanPinch) { pan.recognizeWith(pinch); }
                    if (edges.simPinchRotate) { pinch.recognizeWith(rotate); }
                    if (edges.simPanRotate) { pan.recognizeWith(rotate); }
                    if (edges.simPanSwipe) { swipe.recognizeWith(pan); }
                    if (edges.tapReqDouble) { tap.requireFailure(doubletap); }
                    if (edges.tapReqSwipe) { tap.requireFailure(swipe); }
                    if (edges.pressReqPan) { press.requireFailure(pan); }

                    const mc = track(new Hammer.Manager(el));
                    mc.add([rotate, pinch, swipe, pan, doubletap, tap, press]);
                    const oracle = attachOracle(mc);

                    runSyntheticTrace(el, trace, { autoFinish: true, settleMs: 420 });
                    oracle.assertAll({ checkQuiescence: true });
                    mc.destroy();
                },
            ),
            fuzzOptions(60, { seedOffset: 23 }),
        );

        fc.assert(
            fc.property(
                arbChaoticTrace({ maxPointers: 3, minSteps: 5, maxSteps: 22 }),
                (trace) => {
                    const child = createHitArea(el, { width: '200px', height: '200px' });
                    const parentMc = track(new Hammer(el));
                    const childMc = track(new Hammer(child));
                    const parentOracle = attachOracle(parentMc);
                    const childOracle = attachOracle(childMc);

                    runSyntheticTrace(child, trace, { autoFinish: true, settleMs: 420 });
                    parentOracle.assertAll({ checkQuiescence: true });
                    childOracle.assertAll({ checkQuiescence: true });
                    childMc.destroy();
                    parentMc.destroy();
                    child.remove();
                },
            ),
            fuzzOptions(40, { seedOffset: 24 }),
        );
    });

    it('metamorphic invariance: translation and time-shift preserve recognized event sequence', () => {
        const runSummary = (trace, opts) => {
            vi.setSystemTime(10_000);
            const mc = new Hammer(el);
            mc.get('pinch').set({ enable: true });
            mc.get('rotate').set({ enable: true });
            mc.get('pan').set({ direction: Hammer.DIRECTION_ALL });
            mc.get('swipe').set({ direction: Hammer.DIRECTION_ALL });
            const log = [];
            mc.on('tap doubletap press pressup panstart panend pancancel swipe pinchstart pinchend rotatestart rotateend', (ev) => {
                log.push(`${ev.type}:${ev.direction}`);
            });
            try {
                runSyntheticTrace(el, trace, { ...opts, autoFinish: true, settleMs: 420 });
            } finally {
                mc.destroy();
            }
            return log;
        };

        fc.assert(
            fc.property(
                arbChaoticTrace({ maxPointers: 3, minSteps: 4, maxSteps: 20, allowMalformed: false }),
                fc.integer({ min: -500, max: 500 }),
                fc.integer({ min: -500, max: 500 }),
                fc.integer({ min: 100, max: 500_000 }),
                (trace, ox, oy, tShift) => {
                    const base = runSummary(trace, {});
                    const shifted = runSummary(trace, { offsetX: ox, offsetY: oy, timeOffsetMs: tShift });
                    expect(shifted).toEqual(base);
                },
            ),
            fuzzOptions(50, { seedOffset: 18 }),
        );
    });

    it('stateful API interleaving (stop, enable toggles, add/remove, domEvents) preserves invariants and restores inline styles', () => {
        const arbAction = fc.oneof(
            fc.record({ kind: fc.constant('trace'), trace: arbChaoticTrace({ maxPointers: 3, minSteps: 2, maxSteps: 10 }) }),
            fc.record({ kind: fc.constant('stop'), force: fc.boolean() }),
            fc.record({ kind: fc.constant('toggle'), enable: fc.boolean() }),
            fc.record({ kind: fc.constant('togglePinch'), enable: fc.boolean() }),
            fc.record({ kind: fc.constant('swapSwipe') }),
        );

        fc.assert(
            fc.property(fc.array(arbAction, { minLength: 3, maxLength: 10 }), (ops) => {
                el.style.userSelect = 'text';
                el.style.touchAction = '';
                const mc = track(new Hammer(el, { domEvents: true }));
                const oracle = attachOracle(mc, { allowMidEmitInterrupt: true });

                for (const op of ops) {
                    if (op.kind === 'trace') {
                        runSyntheticTrace(el, op.trace, { autoFinish: true, settleMs: 50 });
                    } else if (op.kind === 'stop') {
                        mc.stop(op.force);
                        oracle.notifyExternalReset();
                    } else if (op.kind === 'toggle') {
                        mc.set({ enable: op.enable });
                        if (!op.enable) {
                            oracle.notifyExternalReset();
                        }
                    } else if (op.kind === 'togglePinch') {
                        const p = mc.get('pinch');
                        if (p) {
                            p.set({ enable: op.enable });
                            oracle.notifyExternalReset(p);
                        }
                    } else if (op.kind === 'swapSwipe') {
                        const existing = mc.get('swipe');
                        if (existing) {
                            mc.remove(existing);
                        } else {
                            mc.add(new Hammer.Swipe({ direction: Hammer.DIRECTION_ALL }));
                        }
                        oracle.syncRecognizers();
                    }
                }

                vi.advanceTimersByTime(450);
                oracle.assertAll({ checkQuiescence: true });
                mc.destroy();
                expect(el.style.userSelect).toBe('text');
                expect(el.style.touchAction).toBe('');
            }),
            fuzzOptions(50, { seedOffset: 21 }),
        );
    });
});
