import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { defaultPointerFilter, Hammer, Manager, Pan, Pinch, Press, QuickScale, Rotate, Swipe, Tap } from '../../src/index.ts';
import type { GestureDomEvent } from '../../src/recognizer_event.ts';
import type { EnableOption, Recognizer } from '../../src/recognizer.ts';
import type { GestureFrame } from '../../src/gesture_session.ts';
import { DIR_HORIZONTAL, DIR_VERTICAL, resolveDirection } from '../../src/geometry.ts';
import { cleanupHitAreas, createHitArea } from '../helpers/dom.ts';
import { fuzzOptions } from './config.ts';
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
} from './generators.ts';
import { attachOracle, verifySyntheticSentinelRecovery } from './oracles.ts';
import { runSyntheticTrace } from './trace.ts';
import type { ActivePointerState } from './trace.ts';

function enableAllPresetRecognizers(mc: Hammer): void {
    mc.get('pinch')?.set({ enable: true });
    mc.get('rotate')?.set({ enable: true });
    mc.get('quickscale')?.set({ enable: true });
    mc.get('pan')?.set({ direction: 'all' });
    mc.get('swipe')?.set({ direction: 'all' });
    mc.get('tap')?.requireFailure('doubletap');
}

function isExact45Tie(a: number, b: number): boolean {
    return Math.max(Math.abs(a), Math.abs(b)) > 1e-9 &&
        Math.abs(Math.abs(a) - Math.abs(b)) < 1e-9;
}

describe('Fuzz (Tier 1): Synthetic PointerEvent & Fake-Timer Property Suite', () => {
    let el: HTMLDivElement;

    beforeEach(() => {
        vi.useFakeTimers();
        el = createHitArea();
    });

    afterEach(() => {
        vi.useRealTimers();
        cleanupHitAreas();
    });

    it('chaotic 1–5 finger, mixed-device, pointers:0, and malformed DOM traces preserve all invariants and recover cleanly', () => {
        fc.assert(
            fc.property(
                fc.boolean(),
                arbChaoticTrace({
                    maxPointers: 5,
                    minSteps: 5,
                    maxSteps: 35,
                    pointerTypes: ['touch', 'pen', 'mouse'],
                    allowMalformed: true,
                }),
                (dynamicPointers, actions) => {
                    const mc = new Hammer(el);
                    enableAllPresetRecognizers(mc);
                    if (dynamicPointers) {
                        mc.get('pan')?.set({ pointers: 0 });
                        mc.get('pinch')?.set({ pointers: 0 });
                        mc.get('rotate')?.set({ pointers: 0 });
                        mc.get('press')?.set({ pointers: 0 });
                    }
                    const oracle = attachOracle(mc);

                    try {
                        runSyntheticTrace(el, actions, {
                            allowMalformed: true,
                            autoFinish: true,
                            settleMs: 400,
                        });
                        oracle.assertAll({ checkQuiescence: true });
                        verifySyntheticSentinelRecovery(el, mc);
                        oracle.assertAll({ checkQuiescence: true });
                    } finally {
                        mc.destroy();
                    }

                    expect(mc.element).toBeNull();
                    expect(mc.recognizers).toHaveLength(0);
                    expect(mc.touchAction).toBe('');
                },
            ),
            fuzzOptions(80, { seedOffset: 10 }),
        );
    });

    it('validates expected Tap & multi-tap detection (positive & negative zones)', () => {
        fc.assert(
            fc.property(arbTapIntent({ maxPointers: 4, maxTaps: 3 }), (intent) => {
                const mc = new Manager(el, {
                    recognizers: [
                        new Tap({ event: 'tap', taps: intent.taps, pointers: intent.pointers }),
                    ],
                });
                const oracle = attachOracle(mc);

                try {
                    runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 360 });
                    oracle.assertAll({ checkQuiescence: true });

                    const taps = oracle.ofType('tap');
                    if (intent.positive) {
                        expect(taps).toHaveLength(1);
                        expect(taps[0].event.tapCount).toBe(intent.taps);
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

    it('validates expected Press (including time: 0 synchronous press), pressup, and presscancel', () => {
        fc.assert(
            fc.property(arbPressIntent({ allowBlur: true, allowSyncZeroTime: true }), (intent) => {
                const mc = new Manager(el, { recognizers: [new Press({ time: intent.time })] });
                const oracle = attachOracle(mc);

                try {
                    runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 40 });
                    oracle.assertAll({ checkQuiescence: true });

                    const presses = oracle.ofType('press');
                    const ups = oracle.ofType('pressup');
                    const cancels = oracle.ofType('presscancel');

                    if (intent.outcome === 'pressup') {
                        expect(presses).toHaveLength(1);
                        expect(ups).toHaveLength(1);
                        expect(cancels).toHaveLength(0);
                        if (intent.time === 0) {
                            expect(presses[0].event.deltaTime).toBe(0);
                        }
                    } else if (intent.outcome === 'presscancel') {
                        expect(presses).toHaveLength(1);
                        expect(cancels).toHaveLength(1);
                        expect(ups).toHaveLength(0);
                    } else {
                        expect(presses).toHaveLength(0);
                        expect(ups).toHaveLength(0);
                        expect(cancels).toHaveLength(0);
                    }
                } finally {
                    mc.destroy();
                }
            }),
            fuzzOptions(70, { seedOffset: 12 }),
        );
    });

    it('validates expected Pan direction (including single & array options), cross-axis clamping, and displacement', () => {
        fc.assert(
            fc.property(arbPanIntent(), (intent) => {
                const mc = new Manager(el, {
                    recognizers: [
                        new Pan({ direction: intent.allowedDirection }),
                        new Swipe({ direction: intent.allowedDirection }),
                        new Tap(),
                    ],
                });
                const oracle = attachOracle(mc);

                try {
                    runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 40 });
                    oracle.assertAll({ checkQuiescence: true });

                    const starts = oracle.ofType('panstart');
                    const moves = oracle.ofType('panmove');
                    const ends = oracle.ofType('panend');

                    if (intent.positive) {
                        expect(starts).toHaveLength(1);
                        expect(ends).toHaveLength(1);
                        expect(starts[0].event.direction).toBe(intent.direction);
                        expect(Math.abs(ends[0].event.deltaX - intent.expectedDeltaX)).toBeLessThanOrEqual(2);
                        expect(Math.abs(ends[0].event.deltaY - intent.expectedDeltaY)).toBeLessThanOrEqual(2);
                        expect(oracle.ofType('swipe')).toHaveLength(0);
                        expect(oracle.ofType('tap')).toHaveLength(0);

                        const mask = resolveDirection(intent.allowedDirection);
                        const horizOnly = Boolean(mask & DIR_HORIZONTAL) && !(mask & DIR_VERTICAL);
                        const vertOnly = Boolean(mask & DIR_VERTICAL) && !(mask & DIR_HORIZONTAL);
                        for (const m of moves) {
                            if (horizOnly) {
                                expect(['left', 'right', 'none']).toContain(m.event.direction);
                            } else if (vertOnly) {
                                expect(['up', 'down', 'none']).toContain(m.event.direction);
                            }
                        }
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

    it('validates expected Swipe velocity, direction (single & array), reverse-flick, and maxVelocity/pause rejection', () => {
        fc.assert(
            fc.property(arbSwipeIntent({ allowTooFast: true }), (intent) => {
                const mc = new Manager(el, {
                    recognizers: [new Swipe({ direction: intent.allowedDirection })],
                });
                const oracle = attachOracle(mc);

                try {
                    runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 40 });
                    oracle.assertAll({ checkQuiescence: true });

                    const swipes = oracle.ofType('swipe');
                    if (intent.positive) {
                        expect(swipes).toHaveLength(1);
                        expect(swipes[0].event.direction).toBe(intent.direction);
                        expect(swipes[0].event.speed).toBeGreaterThan(0.3);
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
                const mc = new Manager(el, { recognizers: [new Pinch({ threshold: 0.08 })] });
                const oracle = attachOracle(mc);

                try {
                    runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 40 });
                    oracle.assertAll({ checkQuiescence: true });

                    const starts = oracle.ofType('pinchstart');
                    const ends = oracle.ofType('pinchend');
                    if (intent.positive) {
                        expect(starts).toHaveLength(1);
                        expect(ends).toHaveLength(1);
                        expect(Math.abs((ends[0].event.scale ?? 0) - intent.expectedScale)).toBeLessThan(0.18);
                    } else {
                        expect(starts).toHaveLength(0);
                    }
                } finally {
                    mc.destroy();
                }
            }),
            fuzzOptions(60, { seedOffset: 15 }),
        );

        fc.assert(
            fc.property(arbRotateIntent(), (intent) => {
                const mc = new Manager(el, { recognizers: [new Rotate({ threshold: 5 })] });
                const oracle = attachOracle(mc);

                try {
                    runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 40 });
                    oracle.assertAll({ checkQuiescence: true });

                    const starts = oracle.ofType('rotatestart');
                    const ends = oracle.ofType('rotateend');
                    if (intent.positive) {
                        expect(starts).toHaveLength(1);
                        expect(ends).toHaveLength(1);
                        expect(Math.abs((ends[0].event.rotation ?? 0) - intent.expectedDegrees)).toBeLessThan(8);
                    } else {
                        expect(starts).toHaveLength(0);
                    }
                } finally {
                    mc.destroy();
                }
            }),
            fuzzOptions(60, { seedOffset: 16 }),
        );

        // 2 -> 3 -> 2 finger join/leave rebasing with `pointers: 0` simultaneous Pinch + Rotate + Pan
        fc.assert(
            fc.property(arbMultiPointerRebaseIntent(), (intent) => {
                const pinch = new Pinch({ pointers: 0, threshold: 0.05 });
                const rotate = new Rotate({ pointers: 0, threshold: 5 });
                const pan = new Pan({ pointers: 0, direction: 'all' });
                pinch.recognizeWith(rotate, pan);
                rotate.recognizeWith(pan);

                const mc = new Manager(el, { recognizers: [pinch, rotate, pan] });
                const oracle = attachOracle(mc);

                try {
                    runSyntheticTrace(el, intent.actions, { autoFinish: true, settleMs: 40 });
                    oracle.assertAll({ checkQuiescence: true });

                    const pinchEnds = oracle.ofType('pinchend');
                    const rotateEnds = oracle.ofType('rotateend');
                    expect(oracle.ofType('pinchstart')).toHaveLength(1);
                    expect(pinchEnds).toHaveLength(1);
                    expect(oracle.ofType('rotatestart')).toHaveLength(1);
                    expect(rotateEnds).toHaveLength(1);

                    const expectedTotalScale = intent.firstScale * intent.secondScale;
                    const expectedTotalRot = intent.firstRotDeg + intent.secondRotDeg;
                    expect(Math.abs((pinchEnds[0].event.scale ?? 0) - expectedTotalScale)).toBeLessThan(0.15);
                    expect(Math.abs((rotateEnds[0].event.rotation ?? 0) - expectedTotalRot)).toBeLessThan(8);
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
                const mc = new Hammer(el);
                mc.get('quickscale')?.set({ enable: true, sensitivity: intent.sensitivity });
                mc.get('pan')?.set({ direction: 'all' });
                mc.get('tap')?.requireFailure('doubletap');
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
                        expect(Math.abs(ends[0].event.center.x - intent.anchorX)).toBeLessThanOrEqual(2);
                        expect(Math.abs(ends[0].event.center.y - intent.anchorY)).toBeLessThanOrEqual(2);
                        const ratioErr = Math.abs((ends[0].event.scale ?? 0) - intent.expectedScale) / intent.expectedScale;
                        expect(ratioErr).toBeLessThan(0.15);
                    } else if (intent.reason === 'second_finger_cancel') {
                        if (starts.length > 0) {
                            expect(cancels).toHaveLength(1);
                            expect(ends).toHaveLength(0);
                        }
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
            fuzzOptions(70, { seedOffset: 17 }),
        );
    });

    it('enforces pairwise recognizeWith & directed requireFailure across arbitrary non-transitive recognizer graphs and nested managers', () => {
        // 1. Random 4-recognizer graphs (including non-transitive A~B, B~C, A!~C triangles)
        fc.assert(
            fc.property(
                fc.tuple(fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean()),
                fc.tuple(fc.boolean(), fc.boolean(), fc.boolean()),
                fc.shuffledSubarray([0, 1, 2, 3], { minLength: 4, maxLength: 4 }),
                fc.oneof(
                    arbMultiPointerRebaseIntent().map((i) => i.actions),
                    arbChaoticTrace({ maxPointers: 4, minSteps: 6, maxSteps: 22, pointerTypes: ['touch'], allowMalformed: false }),
                ),
                (simEdges, reqEdges, perm, actions) => {
                    const recs: Recognizer[] = [
                        new Pinch({ pointers: 0, threshold: 0.05 }),
                        new Rotate({ pointers: 0, threshold: 5 }),
                        new Pan({ pointers: 0, direction: 'all', threshold: 8 }),
                        new Press({ pointers: 0, time: 60 }),
                    ];
                    const pairs: Array<[number, number]> = [[0, 1], [1, 2], [0, 2], [0, 3], [1, 3], [2, 3]];
                    const linkedSim = new Set<string>();
                    pairs.forEach(([a, b], idx) => {
                        if (simEdges[idx]) {
                            recs[a].recognizeWith(recs[b]);
                            linkedSim.add(`${a}:${b}`);
                        }
                    });
                    // Add acyclic requireFailure edges only on non-simultaneous pairs
                    const reqPairs: Array<[number, number]> = [[1, 0], [2, 1], [3, 2]];
                    reqPairs.forEach(([dep, req], idx) => {
                        const key = `${Math.min(dep, req)}:${Math.max(dep, req)}`;
                        if (reqEdges[idx] && !linkedSim.has(key)) {
                            recs[dep].requireFailure(recs[req]);
                        }
                    });

                    const mc = new Manager(el, { recognizers: perm.map((i) => recs[i]) });
                    const oracle = attachOracle(mc);
                    try {
                        runSyntheticTrace(el, actions, { autoFinish: true, settleMs: 300 });
                        oracle.assertAll({ checkQuiescence: true });
                    } finally {
                        mc.destroy();
                    }
                },
            ),
            fuzzOptions(60, { seedOffset: 23 }),
        );

        // 2. Nested parent/child Managers with cross-manager requireFailure + stop()/destroy() recovery
        fc.assert(
            fc.property(
                fc.array(
                    fc.record({
                        target: fc.constantFrom<'child' | 'parent'>('child', 'parent'),
                        stopChildMid: fc.boolean(),
                        actions: fc.oneof(
                            arbTapIntent({ maxPointers: 1, maxTaps: 2, pointerTypes: ['touch'] }).map((i) => i.actions),
                            arbPanIntent({ pointerTypes: ['touch'], directions: ['horizontal', 'vertical'] }).map((i) => i.actions),
                            arbQuickScaleIntent({ pointerTypes: ['touch'] }).map((i) => i.actions),
                        ),
                    }),
                    { minLength: 2, maxLength: 5 },
                ),
                (rounds) => {
                    const childEl = document.createElement('div');
                    childEl.style.cssText = 'width:200px;height:200px;';
                    el.appendChild(childEl);

                    const parentPan = new Pan({ direction: 'all' });
                    const parentTap = new Tap();
                    const childPan = new Pan({ direction: 'vertical' });
                    const childQs = new QuickScale();
                    const childDt = new Tap({ event: 'doubletap', taps: 2 });

                    const parentMgr = new Manager(el, { recognizers: [parentPan, parentTap] });
                    const childMgr = new Manager(childEl, { recognizers: [childQs, childPan, childDt] });

                    parentPan.requireFailure(childPan, childQs);
                    parentTap.requireFailure(childDt);

                    const parentOracle = attachOracle(parentMgr, { allowMidEmitInterrupt: true });
                    const childOracle = attachOracle(childMgr, { allowMidEmitInterrupt: true });

                    try {
                        for (const r of rounds) {
                            const targetEl = r.target === 'child' ? childEl : el;
                            runSyntheticTrace(targetEl, r.actions, { autoFinish: true, settleMs: 360 });
                            if (r.stopChildMid) {
                                childMgr.stop();
                                childOracle.notifyExternalReset();
                            }
                            if (parentPan.state === 'failed') {
                                parentOracle.notifyExternalReset(parentPan);
                            }
                        }
                        parentOracle.assertAll({ checkQuiescence: true });
                        childOracle.assertAll({ checkQuiescence: true });

                        // Destroy child manager -> cross-manager links detach cleanly & parent recovers
                        childMgr.destroy();
                        expect(parentPan.requireFail.size).toBe(0);
                        expect(parentTap.requireFail.size).toBe(0);
                        verifySyntheticSentinelRecovery(el, parentMgr);
                        parentOracle.assertAll({ checkQuiescence: true });
                    } finally {
                        childMgr.destroy();
                        parentMgr.destroy();
                        childEl.remove();
                    }
                },
            ),
            fuzzOptions(40, { seedOffset: 24 }),
        );
    });

    it('metamorphic invariance: translation, time-shift, radial-scale, and requireFailure registration order', () => {
        // 1. Translation & time-shift invariance on arbitrary well-formed traces
        fc.assert(
            fc.property(
                arbChaoticTrace({ maxPointers: 3, minSteps: 4, maxSteps: 20, pointerTypes: ['touch'], allowMalformed: false }),
                fc.integer({ min: -200, max: 200 }),
                fc.integer({ min: -200, max: 200 }),
                fc.integer({ min: 500, max: 50_000 }),
                (actions, ox, oy, tShift) => {
                    const runWith = (opts: { offsetX?: number; offsetY?: number; timeOffsetMs?: number }) => {
                        const mc = new Hammer(el);
                        enableAllPresetRecognizers(mc);
                        const oracle = attachOracle(mc);
                        try {
                            runSyntheticTrace(el, actions, { ...opts, autoFinish: true, settleMs: 400 });
                            oracle.assertAll({ checkQuiescence: true });
                            return oracle.records.map((r) => ({
                                ...r.snapshot,
                                relCenterX: r.snapshot.centerX - (opts.offsetX ?? 0),
                                relCenterY: r.snapshot.centerY - (opts.offsetY ?? 0),
                            }));
                        } finally {
                            mc.destroy();
                        }
                    };

                    const baseline = runWith({ timeOffsetMs: 100 });
                    const shifted = runWith({ offsetX: ox, offsetY: oy, timeOffsetMs: 100 + tShift });
                    expect(shifted).toHaveLength(baseline.length);
                    for (let i = 0; i < baseline.length; i++) {
                        const b = baseline[i];
                        const s = shifted[i];
                        expect(s.type).toBe(b.type);
                        expect(s.phase).toBe(b.phase);
                        expect(s.tapCount).toBe(b.tapCount);
                        // On an exact 45deg diagonal (|x| === |y|), 1-ULP rounding of 1/3 fractions can flip the >= branch cut
                        const on45Tie = b.direction !== 'none' && s.direction !== 'none' &&
                            (isExact45Tie(b.velocityX, b.velocityY) || isExact45Tie(b.deltaX, b.deltaY));
                        if (!on45Tie) {
                            expect(s.direction).toBe(b.direction);
                        }
                        expect(Math.abs(s.deltaX - b.deltaX)).toBeLessThan(1e-9);
                        expect(Math.abs(s.deltaY - b.deltaY)).toBeLessThan(1e-9);
                        expect(Math.abs(s.velocityX - b.velocityX)).toBeLessThan(1e-9);
                        expect(Math.abs(s.velocityY - b.velocityY)).toBeLessThan(1e-9);
                        expect(Math.abs(s.relCenterX - b.relCenterX)).toBeLessThan(1e-9);
                        expect(Math.abs(s.relCenterY - b.relCenterY)).toBeLessThan(1e-9);
                        if (b.scale !== undefined || s.scale !== undefined) {
                            expect(Math.abs((s.scale ?? Number.NaN) - (b.scale ?? Number.NaN))).toBeLessThan(1e-9);
                        }
                        if (b.rotation !== undefined || s.rotation !== undefined) {
                            expect(Math.abs((s.rotation ?? Number.NaN) - (b.rotation ?? Number.NaN))).toBeLessThan(1e-9);
                        }
                    }
                },
            ),
            fuzzOptions(50, { seedOffset: 18 }),
        );

        // 2. Radial-scale invariance for Rotate & Pinch
        fc.assert(
            fc.property(
                fc.oneof(arbRotateIntent(), arbPinchIntent()),
                fc.double({ min: 0.7, max: 1.8, noNaN: true, noDefaultInfinity: true }),
                (intent, k) => {
                    const measure = (scaleFactor: number) => {
                        const pinch = new Pinch({ threshold: 0.08 });
                        const rotate = new Rotate({ threshold: 5 });
                        pinch.recognizeWith(rotate);
                        const mc = new Manager(el, { recognizers: [pinch, rotate] });
                        const oracle = attachOracle(mc);
                        try {
                            runSyntheticTrace(el, intent.actions, {
                                scaleFactor,
                                scaleOriginX: 160,
                                scaleOriginY: 160,
                                autoFinish: true,
                                settleMs: 40,
                            });
                            oracle.assertAll({ checkQuiescence: true });
                            const pEnd = oracle.ofType('pinchend')[0]?.event.scale;
                            const rEnd = oracle.ofType('rotateend')[0]?.event.rotation;
                            return { pEnd, rEnd };
                        } finally {
                            mc.destroy();
                        }
                    };

                    const base = measure(1);
                    const scaled = measure(k);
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

        // 3. requireFailure registration-order permutation invariance
        fc.assert(
            fc.property(
                fc.shuffledSubarray([0, 1, 2, 3], { minLength: 4, maxLength: 4 }),
                fc.oneof(
                    arbTapIntent({ maxPointers: 1, maxTaps: 2, pointerTypes: ['touch'] }).map((i) => i.actions),
                    arbQuickScaleIntent({ pointerTypes: ['touch'] }).map((i) => i.actions),
                    arbPressIntent({ pointerTypes: ['touch'], allowBlur: false }).map((i) => i.actions),
                ),
                (perm, actions) => {
                    const buildAndRun = (order: number[]) => {
                        const qs = new QuickScale();
                        const pan = new Pan({ direction: 'all' });
                        const dt = new Tap({ event: 'doubletap', taps: 2 });
                        const tap = new Tap();
                        pan.requireFailure(qs);
                        tap.requireFailure(dt);
                        tap.requireFailure(qs);

                        const all: Recognizer[] = [qs, pan, dt, tap];
                        const ordered = order.map((idx) => all[idx]);
                        const mc = new Manager(el, { recognizers: ordered });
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

    it('stateful API interleaving, dynamic enable predicates, domEvents, inputTarget, and re-entrant handler chaos preserve invariants and restore inline styles', () => {
        type ApiStep =
            | { kind: 'trace'; actions: ReturnType<typeof arbChaoticTrace> extends fc.Arbitrary<infer T> ? T : never }
            | { kind: 'stop' }
            | { kind: 'toggle_enable'; mode: 'true' | 'false' | 'predicate' }
            | { kind: 'set_touch_action'; action: 'compute' | 'none' | 'pan-y' | 'auto' }
            | { kind: 'set_pointer_types'; types: ('touch' | 'pen' | 'mouse')[] | null }
            | { kind: 'toggle_input_target'; useAlt: boolean }
            | { kind: 'toggle_rec'; name: 'pan' | 'pinch' | 'rotate' | 'quickscale' | 'press' | 'tap'; mode: 'true' | 'false' | 'predicate' }
            | { kind: 'toggle_link'; mode: 'requireFailure' | 'recognizeWith' | 'none' }
            | { kind: 'reentrant_next'; action: 'stop' | 'disable_rec' | 'remove_rec' | 'throw' };

        const arbStep: fc.Arbitrary<ApiStep> = fc.oneof(
            {
                weight: 5,
                arbitrary: fc.record({
                    kind: fc.constant('trace' as const),
                    actions: arbChaoticTrace({
                        maxPointers: 3,
                        minSteps: 2,
                        maxSteps: 8,
                        pointerTypes: ['touch', 'pen', 'mouse'],
                        allowMalformed: true,
                    }),
                }),
            },
            { weight: 1, arbitrary: fc.constant<ApiStep>({ kind: 'stop' }) },
            {
                weight: 1,
                arbitrary: fc.record({
                    kind: fc.constant('toggle_enable' as const),
                    mode: fc.constantFrom<'true' | 'false' | 'predicate'>('true', 'false', 'predicate'),
                }),
            },
            {
                weight: 1,
                arbitrary: fc.record({
                    kind: fc.constant('set_touch_action' as const),
                    action: fc.constantFrom<'compute' | 'none' | 'pan-y' | 'auto'>('compute', 'none', 'pan-y', 'auto'),
                }),
            },
            {
                weight: 1,
                arbitrary: fc.record({
                    kind: fc.constant('set_pointer_types' as const),
                    types: fc.constantFrom<('touch' | 'pen' | 'mouse')[] | null>(null, ['touch'], ['touch', 'pen']),
                }),
            },
            {
                weight: 1,
                arbitrary: fc.record({
                    kind: fc.constant('toggle_input_target' as const),
                    useAlt: fc.boolean(),
                }),
            },
            {
                weight: 1,
                arbitrary: fc.record({
                    kind: fc.constant('toggle_rec' as const),
                    name: fc.constantFrom<'pan' | 'pinch' | 'rotate' | 'quickscale' | 'press' | 'tap'>(
                        'pan',
                        'pinch',
                        'rotate',
                        'quickscale',
                        'press',
                        'tap',
                    ),
                    mode: fc.constantFrom<'true' | 'false' | 'predicate'>('true', 'false', 'predicate'),
                }),
            },
            {
                weight: 1,
                arbitrary: fc.record({
                    kind: fc.constant('toggle_link' as const),
                    mode: fc.constantFrom<'requireFailure' | 'recognizeWith' | 'none'>('requireFailure', 'recognizeWith', 'none'),
                }),
            },
            {
                weight: 1,
                arbitrary: fc.record({
                    kind: fc.constant('reentrant_next' as const),
                    action: fc.constantFrom<'stop' | 'disable_rec' | 'remove_rec' | 'throw'>(
                        'stop',
                        'disable_rec',
                        'remove_rec',
                        'throw',
                    ),
                }),
            },
        );

        window.addEventListener('error', onExpectedFuzzError, true);

        const altTarget = createHitArea();
        try {
            fc.assert(
                fc.property(fc.array(arbStep, { minLength: 4, maxLength: 14 }), (steps) => {
                    // Seed non-empty pre-existing inline styles so destroy() truly proves style restoration
                    el.style.userSelect = 'text';
                    el.style.touchAction = 'pan-y';
                    const origUserSelect = el.style.userSelect;
                    const origTouchAction = el.style.touchAction;

                    const mc = new Hammer(el, { domEvents: true });
                    enableAllPresetRecognizers(mc);
                    const oracle = attachOracle(mc, { allowMidEmitInterrupt: true });

                    // Verify composed DOM events carry the exact gesture payload
                    const domMismatches: string[] = [];
                    const onDomPan = (domEv: Event) => {
                        const g = (domEv as GestureDomEvent).gesture;
                        if (!domEv.composed || !g || g.type !== 'panstart') {
                            domMismatches.push(`Invalid composed DOM event for panstart`);
                        }
                    };
                    el.addEventListener('panstart', onDomPan);

                    let pendingReentrant: 'stop' | 'disable_rec' | 'remove_rec' | 'throw' | null = null;
                    mc.on('panstart', () => {
                        const act = pendingReentrant;
                        pendingReentrant = null;
                        if (act === 'stop') {
                            mc.stop();
                            oracle.notifyExternalReset();
                        } else if (act === 'disable_rec') {
                            const pan = mc.get('pan');
                            pan?.set({ enable: false });
                            if (pan) {
                                oracle.notifyExternalReset(pan);
                            }
                        } else if (act === 'remove_rec') {
                            const pan = mc.get('pan');
                            if (pan) {
                                mc.remove(pan);
                                oracle.notifyExternalReset(pan);
                            }
                        } else if (act === 'throw') {
                            const pan = mc.get('pan');
                            if (pan) {
                                oracle.notifyMidEmitAbort(pan);
                            }
                            throw new Error('fuzz listener boom');
                        }
                    });

                    // Share active pointer table across steps so multi-step pointer lifecycles stay continuous
                    const sharedActive = new Map<number, ActivePointerState>();
                    let currentTarget: HTMLElement = el;

                    try {
                        for (const step of steps) {
                            try {
                                switch (step.kind) {
                                    case 'trace':
                                        runSyntheticTrace(currentTarget, step.actions, {
                                            allowMalformed: true,
                                            autoFinish: false,
                                            active: sharedActive,
                                        });
                                        break;
                                    case 'stop':
                                        mc.stop();
                                        oracle.notifyExternalReset();
                                        break;
                                    case 'toggle_enable':
                                        mc.set({
                                            enable: step.mode === 'predicate'
                                                ? (mgr) => mgr.recognizers.length > 0
                                                : step.mode === 'true',
                                        });
                                        if (step.mode === 'false') {
                                            oracle.notifyExternalReset();
                                        }
                                        break;
                                    case 'set_touch_action':
                                        mc.set({ touchAction: step.action });
                                        break;
                                    case 'set_pointer_types': {
                                        const allowed = step.types;
                                        mc.set({
                                            pointerFilter: allowed
                                                ? (ev) => defaultPointerFilter(ev) && allowed.includes(ev.pointerType as 'touch' | 'pen' | 'mouse')
                                                : defaultPointerFilter,
                                        });
                                        sharedActive.clear();
                                        oracle.notifyExternalReset();
                                        break;
                                    }
                                    case 'toggle_input_target':
                                        currentTarget = step.useAlt ? altTarget : el;
                                        mc.set({ inputTarget: step.useAlt ? altTarget : null });
                                        sharedActive.clear();
                                        oracle.notifyExternalReset();
                                        break;
                                    case 'toggle_rec': {
                                        const rec = mc.get(step.name);
                                        if (!rec && step.name === 'pan' && step.mode !== 'false') {
                                            mc.add(new Pan({ direction: 'all' }));
                                            oracle.syncRecognizers();
                                        } else if (rec) {
                                            const enable: EnableOption = step.mode === 'predicate'
                                                ? (_r: Recognizer, frame?: GestureFrame) => !frame || frame.pointers.length <= 3
                                                : step.mode === 'true';
                                            rec.set({ enable });
                                            if (step.mode === 'false') {
                                                oracle.notifyExternalReset(rec);
                                            }
                                        }
                                        break;
                                    }
                                    case 'toggle_link': {
                                        const pan = mc.get('pan');
                                        const pinch = mc.get('pinch');
                                        if (pan && pinch) {
                                            // Keep requireFailure and recognizeWith mutually exclusive on the same pair
                                            pan.dropRequireFailure(pinch);
                                            pan.dropRecognizeWith(pinch);
                                            if (step.mode === 'requireFailure') {
                                                pan.requireFailure(pinch);
                                            } else if (step.mode === 'recognizeWith') {
                                                pan.recognizeWith(pinch);
                                            }
                                        }
                                        break;
                                    }
                                    case 'reentrant_next':
                                        pendingReentrant = step.action;
                                        break;
                                }
                            } catch (err) {
                                if (!(err instanceof Error && err.message === 'fuzz listener boom')) {
                                    throw err;
                                }
                            }
                        }

                        runSyntheticTrace(currentTarget, [{ kind: 'blur' }], {
                            autoFinish: true,
                            settleMs: 400,
                            active: sharedActive,
                        });
                        oracle.assertAll({ checkQuiescence: true });
                        expect(domMismatches).toEqual([]);
                    } finally {
                        el.removeEventListener('panstart', onDomPan);
                        mc.destroy();
                    }

                    expect(mc.element).toBeNull();
                    expect(mc.recognizers).toHaveLength(0);
                    expect(mc.touchAction).toBe('');
                    expect(el.style.userSelect).toBe(origUserSelect);
                    expect(el.style.touchAction).toBe(origTouchAction);
                }),
                fuzzOptions(50, { seedOffset: 21 }),
            );
        } finally {
            window.removeEventListener('error', onExpectedFuzzError, true);
            altTarget.remove();
        }
    });
});

function onExpectedFuzzError(ev: ErrorEvent): void {
    if (ev.error instanceof Error && ev.error.message === 'fuzz listener boom') {
        ev.preventDefault();
        ev.stopImmediatePropagation();
    }
}
