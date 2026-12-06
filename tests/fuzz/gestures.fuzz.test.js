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
    arbQuickScaleIntent,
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
                    try {
                        mc.get('pinch').set({ enable: true, pointers: useZeroPointers ? 0 : 2 });
                        mc.get('rotate').set({ enable: true, pointers: useZeroPointers ? 0 : 2 });
                        mc.get('quickscale').set({ enable: true });
                        mc.get('pan').set({ direction: Hammer.DIRECTION_ALL, pointers: useZeroPointers ? 0 : 1 });
                        mc.get('swipe').set({ direction: Hammer.DIRECTION_ALL });
                        mc.get('tap').requireFailure('doubletap');

                        const oracle = attachOracle(mc);
                        runSyntheticTrace(el, trace, { allowMalformed: true, autoFinish: true, settleMs: 420 });
                        oracle.assertAll({ checkQuiescence: true });

                        verifySyntheticSentinelRecovery(el, mc);
                    } finally {
                        mc.destroy();
                    }
                },
            ),
            fuzzOptions(80, { seedOffset: 10 }),
        );
    });

    it('chaotic 1–5 finger legacy traces (including time_jump/blur/cancel) preserve all invariants on TouchInput, TouchMouseInput, SingleTouchInput, and MouseInput', () => {
        const arbLegacyDriver = fc.constantFrom(
            { InputClass: Hammer.TouchInput, pointerTypes: ['touch'] },
            { InputClass: Hammer.TouchMouseInput, pointerTypes: ['touch', 'mouse'] },
            { InputClass: Hammer.SingleTouchInput, pointerTypes: ['touch'] },
            { InputClass: Hammer.MouseInput, pointerTypes: ['mouse'] },
        ).chain((cfg) => arbChaoticTrace({
            maxPointers: cfg.InputClass === Hammer.MouseInput ? 1 : 5,
            minSteps: 6,
            maxSteps: 30,
            pointerTypes: cfg.pointerTypes,
            allowMalformed: true,
        }).map((trace) => ({ ...cfg, trace })));

        fc.assert(
            fc.property(arbLegacyDriver, ({ InputClass, trace }) => {
                const mc = track(new Hammer(el, { inputClass: InputClass }));
                try {
                    mc.get('pinch').set({ enable: true });
                    mc.get('rotate').set({ enable: true });
                    mc.get('quickscale').set({ enable: true });
                    mc.get('pan').set({ direction: Hammer.DIRECTION_ALL });
                    mc.get('swipe').set({ direction: Hammer.DIRECTION_ALL });
                    mc.get('tap').requireFailure('doubletap');

                    const oracle = attachOracle(mc);
                    runSyntheticTouchTrace(el, trace, {
                        includeMouse: InputClass === Hammer.TouchMouseInput || InputClass === Hammer.MouseInput,
                        autoFinish: true,
                        settleMs: 420,
                    });
                    oracle.assertAll({ checkQuiescence: true });
                } finally {
                    mc.destroy();
                }
            }),
            fuzzOptions(80, { seedOffset: 25 }),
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
                try {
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
                } finally {
                    mc.destroy();
                }
            }),
            fuzzOptions(70, { seedOffset: 11 }),
        );
    });

    it('validates expected Press (including time: 0 synchronous press) and pressup/cancel behavior', () => {
        fc.assert(
            fc.property(arbPressIntent({ allowSyncZeroTime: true }), (intent) => {
                const mc = track(new Hammer.Manager(el, {
                    recognizers: [[Hammer.Press, { time: intent.time }]],
                }));
                try {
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
                } finally {
                    mc.destroy();
                }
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
                try {
                    const oracle = attachOracle(mc);
                    runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 60 });
                    oracle.assertAll({ checkQuiescence: true });

                    const starts = oracle.ofType('panstart');
                    const ends = oracle.ofType('panend');
                    if (intent.positive) {
                        expect(starts).toHaveLength(1);
                        expect(ends).toHaveLength(1);
                        expect(directionToName(starts[0].snapshot.direction)).toBe(intent.direction);
                        const isHorizOnly = (dirMask & Hammer.DIRECTION_HORIZONTAL) && !(dirMask & Hammer.DIRECTION_VERTICAL);
                        const isVertOnly = (dirMask & Hammer.DIRECTION_VERTICAL) && !(dirMask & Hammer.DIRECTION_HORIZONTAL);
                        for (const rec of oracle.ofType('panmove').concat(oracle.ofType('pan'))) {
                            if (isHorizOnly) {
                                expect(rec.snapshot.direction & Hammer.DIRECTION_VERTICAL).toBe(0);
                            } else if (isVertOnly) {
                                expect(rec.snapshot.direction & Hammer.DIRECTION_HORIZONTAL).toBe(0);
                            }
                        }
                        expect(Math.abs(ends[0].snapshot.deltaX - intent.expectedDeltaX)).toBeLessThan(2);
                        expect(Math.abs(ends[0].snapshot.deltaY - intent.expectedDeltaY)).toBeLessThan(2);
                    } else {
                        expect(starts).toHaveLength(0);
                        expect(ends).toHaveLength(0);
                    }
                } finally {
                    mc.destroy();
                }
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
                try {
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
                } finally {
                    mc.destroy();
                }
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
                try {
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
                } finally {
                    mc.destroy();
                }
            }),
            fuzzOptions(60, { seedOffset: 15 }),
        );

        fc.assert(
            fc.property(arbRotateIntent(), (intent) => {
                const mc = track(new Hammer.Manager(el, {
                    recognizers: [[Hammer.Rotate, { enable: true, threshold: 5 }]],
                }));
                try {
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
                } finally {
                    mc.destroy();
                }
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
                try {
                    mc.add([pan, pinch, rotate]);

                    const oracle = attachOracle(mc);
                    runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 60 });
                    oracle.assertAll({ checkQuiescence: true });
                    // Continuous 3->2 rebase must complete single pinch/rotate lifecycle without spurious cancel/restart
                    expect(oracle.ofType('pinchcancel')).toHaveLength(0);
                    expect(oracle.ofType('rotatecancel')).toHaveLength(0);
                    expect(oracle.ofType('pinchstart').length).toBeLessThanOrEqual(1);
                    expect(oracle.ofType('rotatestart').length).toBeLessThanOrEqual(1);
                    expect(oracle.ofType('pinchend')).toHaveLength(oracle.ofType('pinchstart').length);
                    expect(oracle.ofType('rotateend')).toHaveLength(oracle.ofType('rotatestart').length);
                } finally {
                    mc.destroy();
                }
            }),
            fuzzOptions(50, { seedOffset: 22 }),
        );
    });

    it('validates expected QuickScale anchor locking, exponential scale, and Pan/DoubleTap suppression', () => {
        fc.assert(
            fc.property(arbQuickScaleIntent(), (intent) => {
                const mc = track(new Hammer(el));
                mc.get('quickscale').set({ enable: true, sensitivity: intent.sensitivity });
                mc.get('pan').set({ direction: Hammer.DIRECTION_ALL });
                mc.get('tap').requireFailure('doubletap');
                const oracle = attachOracle(mc);

                try {
                    runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 360 });
                    oracle.assertAll({ checkQuiescence: true });

                    const starts = oracle.ofType('quickscalestart');
                    const ends = oracle.ofType('quickscaleend');
                    const cancels = oracle.ofType('quickscalecancel');

                    if (intent.positive) {
                        expect(starts).toHaveLength(1);
                        expect(ends).toHaveLength(1);
                        expect(cancels).toHaveLength(0);
                        expect(oracle.ofType('panstart')).toHaveLength(0);
                        expect(oracle.ofType('doubletap')).toHaveLength(0);
                        expect(Math.abs(ends[0].snapshot.centerX - intent.anchorX)).toBeLessThanOrEqual(2);
                        expect(Math.abs(ends[0].snapshot.centerY - intent.anchorY)).toBeLessThanOrEqual(2);
                        const ratioErr = Math.abs(ends[0].snapshot.scale - intent.expectedScale) / intent.expectedScale;
                        expect(ratioErr).toBeLessThan(0.15);
                    } else if (intent.reason === 'second_finger_cancel') {
                        expect(starts).toHaveLength(1);
                        expect(cancels).toHaveLength(1);
                        expect(ends).toHaveLength(0);
                    } else {
                        expect(starts).toHaveLength(0);
                        if (intent.reason === 'horizontal_drag') {
                            expect(oracle.ofType('panstart').length).toBeGreaterThanOrEqual(1);
                        }
                    }
                } finally {
                    mc.destroy();
                }
            }),
            fuzzOptions(60, { seedOffset: 17 }),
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
                    try {
                        mc.add([rotate, pinch, swipe, pan, doubletap, tap, press]);
                        const oracle = attachOracle(mc);

                        runSyntheticTrace(el, trace, { autoFinish: true, settleMs: 420 });
                        oracle.assertAll({ checkQuiescence: true });
                    } finally {
                        mc.destroy();
                    }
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
                    try {
                        const parentOracle = attachOracle(parentMc);
                        const childOracle = attachOracle(childMc);

                        runSyntheticTrace(child, trace, { autoFinish: true, settleMs: 420 });
                        parentOracle.assertAll({ checkQuiescence: true });
                        childOracle.assertAll({ checkQuiescence: true });
                    } finally {
                        childMc.destroy();
                        parentMc.destroy();
                        child.remove();
                    }
                },
            ),
            fuzzOptions(40, { seedOffset: 24 }),
        );
    });

    it('metamorphic invariance: translation, time-shift, radial-scale, and requireFailure registration order', () => {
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
        // Radial scale invariance for Pinch & Rotate
        fc.assert(
            fc.property(
                fc.oneof(arbPinchIntent().map((i) => i.actions), arbRotateIntent().map((i) => i.actions)),
                fc.double({ min: 0.7, max: 1.8, noNaN: true, noDefaultInfinity: true }),
                (actions, scaleFactor) => {
                    const runPR = (sf) => {
                        vi.setSystemTime(10_000);
                        const pinch = new Hammer.Pinch({ enable: true, threshold: 0.08 });
                        const rotate = new Hammer.Rotate({ enable: true, threshold: 5 });
                        pinch.recognizeWith(rotate);
                        const mc = new Hammer.Manager(el);
                        mc.add([pinch, rotate]);
                        const oracle = attachOracle(mc);
                        try {
                            runSyntheticTrace(el, actions, {
                                scaleFactor: sf,
                                scaleOriginX: 160,
                                scaleOriginY: 160,
                                autoFinish: true,
                                settleMs: 60,
                            });
                            oracle.assertAll({ checkQuiescence: true });
                            const pEnd = oracle.ofType('pinchend').at(-1)?.snapshot.scale;
                            const rEnd = oracle.ofType('rotateend').at(-1)?.snapshot.rotation;
                            return { pEnd, rEnd };
                        } finally {
                            mc.destroy();
                        }
                    };
                    const base = runPR(1);
                    const scaled = runPR(scaleFactor);
                    expect(scaled.pEnd !== undefined).toBe(base.pEnd !== undefined);
                    expect(scaled.rEnd !== undefined).toBe(base.rEnd !== undefined);
                    if (base.pEnd !== undefined && scaled.pEnd !== undefined) {
                        expect(Math.abs(base.pEnd - scaled.pEnd)).toBeLessThan(0.08);
                    }
                    if (base.rEnd !== undefined && scaled.rEnd !== undefined) {
                        expect(Math.abs(base.rEnd - scaled.rEnd)).toBeLessThan(2);
                    }
                },
            ),
            fuzzOptions(40, { seedOffset: 19 }),
        );

        // requireFailure registration-order permutation invariance
        fc.assert(
            fc.property(
                fc.shuffledSubarray([0, 1, 2, 3], { minLength: 4, maxLength: 4 }),
                fc.oneof(
                    arbTapIntent({ maxPointers: 1, maxTaps: 2, pointerTypes: ['touch'] }).map((i) => i.actions),
                    arbQuickScaleIntent({ pointerTypes: ['touch'] }).map((i) => i.actions),
                    arbPressIntent({ pointerTypes: ['touch'], allowBlur: false }).map((i) => i.actions),
                ),
                (perm, actions) => {
                    const buildAndRun = (order) => {
                        vi.setSystemTime(10_000);
                        const qs = new Hammer.QuickScale();
                        const pan = new Hammer.Pan({ direction: Hammer.DIRECTION_ALL });
                        const dt = new Hammer.Tap({ event: 'doubletap', taps: 2 });
                        const tap = new Hammer.Tap();
                        pan.requireFailure(qs);
                        tap.requireFailure(dt);
                        tap.requireFailure(qs);
                        const all = [qs, pan, dt, tap];
                        const mc = new Hammer.Manager(el);
                        mc.add(order.map((idx) => all[idx]));
                        const oracle = attachOracle(mc);
                        try {
                            runSyntheticTrace(el, actions, { autoFinish: true, settleMs: 360 });
                            oracle.assertAll({ checkQuiescence: true });
                            return oracle.records.map((r) => r.snapshot.type);
                        } finally {
                            mc.destroy();
                        }
                    };
                    expect(buildAndRun(perm)).toEqual(buildAndRun([0, 1, 2, 3]));
                },
            ),
            fuzzOptions(50, { seedOffset: 20 }),
        );
    });

    it('stateful API interleaving (stop, enable predicates, touchAction, pointerTypes, inputTarget, links, add/remove, re-entrant handlers, domEvents) preserves invariants and restores inline styles', () => {
        const arbAction = fc.oneof(
            { weight: 5, arbitrary: fc.record({ kind: fc.constant('trace'), trace: arbChaoticTrace({ maxPointers: 3, minSteps: 2, maxSteps: 10, allowMalformed: true }) }) },
            { weight: 1, arbitrary: fc.record({ kind: fc.constant('stop'), force: fc.boolean() }) },
            { weight: 1, arbitrary: fc.record({ kind: fc.constant('toggle'), mode: fc.constantFrom('true', 'false', 'predicate') }) },
            { weight: 1, arbitrary: fc.record({ kind: fc.constant('touchAction'), value: fc.constantFrom('compute', 'none', 'pan-y', 'auto') }) },
            { weight: 1, arbitrary: fc.record({ kind: fc.constant('pointerTypes'), value: fc.constantFrom(null, ['touch'], ['touch', 'pen']) }) },
            { weight: 1, arbitrary: fc.record({ kind: fc.constant('inputTarget'), useAlt: fc.boolean() }) },
            { weight: 1, arbitrary: fc.record({ kind: fc.constant('togglePinch'), mode: fc.constantFrom('true', 'false', 'predicate') }) },
            { weight: 1, arbitrary: fc.record({ kind: fc.constant('toggleQuickScale'), mode: fc.constantFrom('true', 'false', 'predicate') }) },
            { weight: 1, arbitrary: fc.record({ kind: fc.constant('toggleLink'), mode: fc.constantFrom('requireFailure', 'recognizeWith', 'none') }) },
            { weight: 1, arbitrary: fc.record({ kind: fc.constant('swapSwipe') }) },
            { weight: 1, arbitrary: fc.record({ kind: fc.constant('reentrant'), action: fc.constantFrom('stop', 'disable_pan', 'remove_pan', 'throw') }) },
        );

        const onExpectedFuzzError = (ev) => {
            if (ev.error instanceof Error && ev.error.message === 'fuzz listener boom') {
                ev.preventDefault();
                ev.stopImmediatePropagation();
            }
        };
        window.addEventListener('error', onExpectedFuzzError, true);

        const altTarget = createHitArea(null, { width: '400px', height: '400px' });
        try {
            fc.assert(
                fc.property(fc.array(arbAction, { minLength: 4, maxLength: 14 }), (ops) => {
                    el.style.userSelect = 'text';
                    el.style.touchAction = 'pan-y';
                    let activeTarget = el;
                    let pendingReentrant = null;
                    const sharedActive = new Map();

                    const mc = track(new Hammer(el, { domEvents: true }));
                    mc.get('pinch').set({ enable: true });
                    mc.get('rotate').set({ enable: true });
                    mc.get('quickscale').set({ enable: true });
                    mc.get('pan').set({ direction: Hammer.DIRECTION_ALL });
                    const oracle = attachOracle(mc, { allowMidEmitInterrupt: true });

                    const domMismatches = [];
                    const onDomPan = (domEv) => {
                        if (!domEv.composed || !domEv.gesture || domEv.gesture.type !== 'panstart') {
                            domMismatches.push('Invalid composed DOM event for panstart');
                        }
                    };
                    el.addEventListener('panstart', onDomPan);

                    mc.on('panstart pinchstart rotatestart quickscalestart tap press', (ev) => {
                        const act = pendingReentrant;
                        if (!act) {
                            return;
                        }
                        pendingReentrant = null;
                        if (act === 'stop') {
                            mc.stop(true);
                            oracle.notifyExternalReset();
                        } else if (act === 'disable_pan') {
                            const pan = mc.get('pan');
                            if (pan) {
                                pan.set({ enable: false });
                                oracle.notifyExternalReset(pan);
                            }
                        } else if (act === 'remove_pan') {
                            const pan = mc.get('pan');
                            if (pan) {
                                mc.remove(pan);
                                oracle.notifyExternalReset(pan);
                                oracle.syncRecognizers();
                            }
                        } else if (act === 'throw') {
                            const rec = mc.get(ev.type.replace(/start$/, ''));
                            if (rec) {
                                oracle.notifyMidEmitAbort(rec);
                            }
                            throw new Error('fuzz listener boom');
                        }
                    });

                    try {
                        for (const op of ops) {
                            try {
                                if (op.kind === 'trace') {
                                    runSyntheticTrace(activeTarget, op.trace, {
                                        allowMalformed: true,
                                        autoFinish: false,
                                        active: sharedActive,
                                    });
                                } else if (op.kind === 'stop') {
                                    mc.stop(op.force);
                                    oracle.notifyExternalReset();
                                } else if (op.kind === 'toggle') {
                                    let predEnabled = (sharedActive.size % 2) === 0;
                                    mc.set({
                                        enable: op.mode === 'predicate'
                                            ? () => predEnabled
                                            : op.mode === 'true',
                                    });
                                    if (op.mode === 'predicate' && !predEnabled) {
                                        sharedActive.clear();
                                        oracle.notifyExternalReset();
                                    } else if (op.mode === 'false') {
                                        sharedActive.clear();
                                        oracle.notifyExternalReset();
                                    }
                                    if (op.mode === 'predicate') {
                                        // Flip external state between trace commands (pure read during oracle.assertAll)
                                        predEnabled = !predEnabled;
                                    }
                                } else if (op.kind === 'touchAction') {
                                    mc.set({ touchAction: op.value });
                                } else if (op.kind === 'pointerTypes') {
                                    mc.set({ pointerTypes: op.value });
                                    sharedActive.clear();
                                    oracle.notifyExternalReset();
                                } else if (op.kind === 'inputTarget') {
                                    activeTarget = op.useAlt ? altTarget : el;
                                    mc.set({ inputTarget: activeTarget });
                                    sharedActive.clear();
                                    oracle.notifyExternalReset();
                                } else if (op.kind === 'togglePinch') {
                                    const p = mc.get('pinch');
                                    if (p) {
                                        p.set({
                                            enable: op.mode === 'predicate'
                                                ? (_r, input) => !input || input.pointers.length <= 2
                                                : op.mode === 'true',
                                        });
                                        if (op.mode === 'false') {
                                            oracle.notifyExternalReset(p);
                                        }
                                    }
                                } else if (op.kind === 'toggleQuickScale') {
                                    const q = mc.get('quickscale');
                                    if (q) {
                                        q.set({
                                            enable: op.mode === 'predicate'
                                                ? (_r, input) => !input || input.pointerType !== 'mouse'
                                                : op.mode === 'true',
                                        });
                                        if (op.mode === 'false') {
                                            oracle.notifyExternalReset(q);
                                        }
                                    }
                                } else if (op.kind === 'toggleLink') {
                                    const pan = mc.get('pan');
                                    const pinch = mc.get('pinch');
                                    if (pan && pinch) {
                                        pan.dropRequireFailure(pinch);
                                        pan.dropRecognizeWith(pinch);
                                        if (op.mode === 'requireFailure') {
                                            pan.requireFailure(pinch);
                                        } else if (op.mode === 'recognizeWith') {
                                            pan.recognizeWith(pinch);
                                        }
                                    }
                                } else if (op.kind === 'swapSwipe') {
                                    const existing = mc.get('swipe');
                                    if (existing) {
                                        mc.remove(existing);
                                    } else {
                                        mc.add(new Hammer.Swipe({ direction: Hammer.DIRECTION_ALL }));
                                    }
                                    oracle.syncRecognizers();
                                } else if (op.kind === 'reentrant') {
                                    pendingReentrant = op.action;
                                }
                            } catch (err) {
                                if (!(err instanceof Error && err.message === 'fuzz listener boom')) {
                                    throw err;
                                }
                            }
                        }

                        runSyntheticTrace(activeTarget, [{ kind: 'blur' }], {
                            autoFinish: true,
                            settleMs: 450,
                            active: sharedActive,
                        });
                        // In 2.x, non-forced stop(false) intentionally retains recognizer state until the next INPUT_START
                        if (mc.session.stopped && $H.boolOrFn(mc.options.enable, [mc])) {
                            runSyntheticTrace(activeTarget, [
                                { kind: 'down', id: 99, x: 50, y: 50, pointerType: 'touch' },
                                { kind: 'wait', ms: 16 },
                                { kind: 'up', id: 99, x: 50, y: 50, pointerType: 'touch' },
                            ], { autoFinish: true, settleMs: 450 });
                        }
                        oracle.assertAll({ checkQuiescence: true });
                        expect(domMismatches).toEqual([]);
                    } finally {
                        el.removeEventListener('panstart', onDomPan);
                        mc.destroy();
                    }

                    expect(el.style.userSelect).toBe('text');
                    expect(el.style.touchAction).toBe('pan-y');
                }),
                fuzzOptions(50, { seedOffset: 21 }),
            );
        } finally {
            window.removeEventListener('error', onExpectedFuzzError, true);
            altTarget.remove();
        }
    });
});
