import fc from 'fast-check';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { commands, page } from 'vitest/browser';
import { isChromium } from '../helpers/realPointer.js';
import { cdpTimeout, fuzzOptions } from './config.js';
import {
    arbChaoticTrace,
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
import { attachOracle, verifyCdpSentinelRecovery, waitUntilQuiescent } from './oracles.js';
import { runCdpTrace } from './trace.js';

async function waitForScrollIdle(el, timeoutMs = 450) {
    const deadline = performance.now() + timeoutMs;
    let stableFrames = 0;
    let lastTop = el.scrollTop;
    let lastLeft = el.scrollLeft;
    while (stableFrames < 3 && performance.now() < deadline) {
        await new Promise((resolve) => requestAnimationFrame(() => resolve()));
        if (el.scrollTop === lastTop && el.scrollLeft === lastLeft) {
            stableFrames++;
        } else {
            stableFrames = 0;
            lastTop = el.scrollTop;
            lastLeft = el.scrollLeft;
        }
    }
}

describe.runIf(isChromium())('Fuzz (Tier 2): Real Chromium CDP Multi-Touch, Pen/Mouse & Scroll Suite', () => {
    let root;
    let managers;

    function track(mc) {
        managers.push(mc);
        return mc;
    }

    beforeAll(async () => {
        await page.viewport(420, 760);
    });

    afterAll(async () => {
        await commands.releaseCdpSession();
    });

    beforeEach(() => {
        document.body.style.margin = '0';
        document.body.style.padding = '0';
        root = document.createElement('div');
        document.body.appendChild(root);
        managers = [];
    });

    afterEach(() => {
        while (managers.length) {
            managers.pop().destroy();
        }
        root.remove();
    });

    it('validates randomized real browser-trusted CDP gestures across all 7 recognizers (positive & negative)', async () => {
        const box = document.createElement('div');
        box.style.cssText = 'width:340px;height:340px;background:#eee;margin:16px;';
        root.appendChild(box);

        const arbScenario = fc.oneof(
            arbTapIntent({ pointerTypes: ['touch', 'mouse', 'pen'], maxPointers: 3, maxTaps: 2, time: 220, interval: 260 })
                .map((intent) => ({ kind: 'tap', intent })),
            arbPressIntent({ pointerTypes: ['touch', 'mouse', 'pen'], time: 110, allowBlur: false, allowSyncZeroTime: true })
                .map((intent) => ({ kind: 'press', intent })),
            arbPanIntent({ pointerTypes: ['touch', 'mouse', 'pen'], stepMsRange: [10, 14], pauseBeforeUpMs: 0 })
                .map((intent) => ({ kind: 'pan', intent })),
            arbSwipeIntent({ pointerTypes: ['touch', 'mouse', 'pen'], allowTooFast: false, stepMsRange: [2, 4] })
                .map((intent) => ({ kind: 'swipe', intent })),
            arbPinchIntent({ stepMs: 12 }).map((intent) => ({ kind: 'pinch', intent })),
            arbRotateIntent({ stepMs: 12, maxSweep: 210 }).map((intent) => ({ kind: 'rotate', intent })),
            arbQuickScaleIntent({ pointerTypes: ['touch', 'mouse'], interval: 260, stepMs: 12 })
                .map((intent) => ({ kind: 'quickscale', intent })),
        );

        await fc.assert(
            fc.asyncProperty(arbScenario, async (scenario) => {
                let mc;
                if (scenario.kind === 'tap') {
                    mc = new Hammer.Manager(box, {
                        recognizers: [[Hammer.Tap, {
                            event: 'tap',
                            taps: scenario.intent.taps,
                            pointers: scenario.intent.pointers,
                            time: 220,
                            interval: 260,
                        }]],
                    });
                } else if (scenario.kind === 'press') {
                    mc = new Hammer.Manager(box, {
                        recognizers: [[Hammer.Press, { time: scenario.intent.time }]],
                    });
                } else if (scenario.kind === 'pan') {
                    mc = new Hammer.Manager(box, {
                        recognizers: [[Hammer.Pan, { direction: resolveDirection(scenario.intent.allowedDirection) }]],
                    });
                } else if (scenario.kind === 'swipe') {
                    mc = new Hammer.Manager(box, {
                        recognizers: [[Hammer.Swipe, { direction: resolveDirection(scenario.intent.allowedDirection) }]],
                    });
                } else if (scenario.kind === 'pinch') {
                    mc = new Hammer.Manager(box, {
                        recognizers: [[Hammer.Pinch, { enable: true, threshold: 0.08 }]],
                    });
                } else if (scenario.kind === 'rotate') {
                    mc = new Hammer.Manager(box, {
                        recognizers: [[Hammer.Rotate, { enable: true, threshold: 5 }]],
                    });
                } else {
                    mc = new Hammer(box);
                    mc.get('quickscale').set({
                        enable: true,
                        sensitivity: scenario.intent.sensitivity,
                        interval: 260,
                    });
                    mc.get('tap').set({ interval: 200 });
                    mc.get('doubletap').set({ interval: 200 });
                    mc.get('pan').set({ direction: Hammer.DIRECTION_ALL });
                    mc.get('tap').requireFailure('doubletap');
                }

                track(mc);
                const oracle = attachOracle(mc, { requireTrusted: true });
                try {
                    await runCdpTrace(box, scenario.intent.actions, {
                        clampToElement: true,
                        settleMs: 25,
                        deterministicTimestamps: scenario.kind === 'swipe',
                    });
                    await waitUntilQuiescent(mc, 340);
                    oracle.assertAll({ checkQuiescence: true });

                    if (scenario.kind === 'tap') {
                        const taps = oracle.ofType('tap');
                        if (scenario.intent.positive) {
                            expect(taps).toHaveLength(1);
                            expect(taps[0].snapshot.tapCount).toBe(scenario.intent.taps);
                        } else {
                            expect(taps).toHaveLength(0);
                        }
                    } else if (scenario.kind === 'swipe') {
                        const swipes = oracle.ofType('swipe');
                        if (scenario.intent.positive) {
                            expect(swipes).toHaveLength(1);
                            expect(directionToName(swipes[0].snapshot.direction)).toBe(scenario.intent.direction);
                        } else {
                            expect(swipes).toHaveLength(0);
                        }
                    } else if (scenario.kind === 'pan') {
                        const starts = oracle.ofType('panstart');
                        if (scenario.intent.positive) {
                            expect(starts).toHaveLength(1);
                            expect(directionToName(starts[0].snapshot.direction)).toBe(scenario.intent.direction);
                        } else {
                            expect(starts).toHaveLength(0);
                        }
                    } else if (scenario.kind === 'press') {
                        if (scenario.intent.outcome === 'pressup') {
                            expect(oracle.ofType('press')).toHaveLength(1);
                            expect(oracle.ofType('pressup')).toHaveLength(1);
                        } else if (scenario.intent.outcome === 'presscancel') {
                            expect(oracle.ofType('press')).toHaveLength(1);
                            expect(oracle.ofType('pressup')).toHaveLength(0);
                        } else {
                            expect(oracle.ofType('press')).toHaveLength(0);
                            expect(oracle.ofType('pressup')).toHaveLength(0);
                        }
                    } else if (scenario.kind === 'pinch') {
                        if (scenario.intent.positive) {
                            expect(oracle.ofType('pinchend')).toHaveLength(1);
                        } else {
                            expect(oracle.ofType('pinchstart')).toHaveLength(0);
                        }
                    } else if (scenario.kind === 'rotate') {
                        if (scenario.intent.positive) {
                            const ends = oracle.ofType('rotateend');
                            expect(ends).toHaveLength(1);
                            expect(Math.sign(ends[0].snapshot.rotation)).toBe(Math.sign(scenario.intent.expectedDegrees));
                        } else {
                            expect(oracle.ofType('rotatestart')).toHaveLength(0);
                        }
                    } else if (scenario.kind === 'quickscale') {
                        const starts = oracle.ofType('quickscalestart');
                        const ends = oracle.ofType('quickscaleend');
                        const cancels = oracle.ofType('quickscalecancel');
                        if (scenario.intent.positive) {
                            expect(starts).toHaveLength(1);
                            expect(ends).toHaveLength(1);
                            expect(oracle.ofType('panstart')).toHaveLength(0);
                            expect(oracle.ofType('doubletap')).toHaveLength(0);
                            const rect = box.getBoundingClientRect();
                            expect(Math.abs(ends[0].snapshot.centerX - (rect.left + scenario.intent.anchorX))).toBeLessThanOrEqual(4);
                            expect(Math.abs(ends[0].snapshot.centerY - (rect.top + scenario.intent.anchorY))).toBeLessThanOrEqual(4);
                            const ratioErr = Math.abs(ends[0].snapshot.scale - scenario.intent.expectedScale) / scenario.intent.expectedScale;
                            expect(ratioErr).toBeLessThan(0.22);
                        } else if (scenario.intent.reason === 'second_finger_cancel') {
                            expect(starts).toHaveLength(1);
                            expect(cancels).toHaveLength(1);
                            expect(ends).toHaveLength(0);
                        } else {
                            expect(starts).toHaveLength(0);
                            if (scenario.intent.reason === 'horizontal_drag') {
                                expect(oracle.ofType('panstart').length).toBeGreaterThanOrEqual(1);
                            }
                        }
                    }
                } finally {
                    mc.destroy();
                }
            }),
            fuzzOptions(10, { cdp: true, seedOffset: 100 }),
        );
    }, cdpTimeout(10));

    it('chaotic real browser-trusted multi-touch/pen/mouse CDP traces preserve invariants and recover via sentinel probe', async () => {
        const box = document.createElement('div');
        box.style.cssText = 'width:340px;height:340px;background:#eee;margin:16px;';
        root.appendChild(box);

        await fc.assert(
            fc.asyncProperty(
                arbChaoticTrace({
                    maxPointers: 4,
                    minSteps: 5,
                    maxSteps: 18,
                    pointerTypes: ['touch', 'pen', 'mouse'],
                    maxWaitMs: 35,
                    width: 300,
                    height: 300,
                }),
                async (trace) => {
                    const mc = track(new Hammer(box));
                    mc.get('pinch').set({ enable: true });
                    mc.get('rotate').set({ enable: true });
                    mc.get('quickscale').set({ enable: true, interval: 110, time: 140 });
                    mc.get('pan').set({ direction: Hammer.DIRECTION_ALL });
                    mc.get('swipe').set({ direction: Hammer.DIRECTION_ALL });
                    mc.get('tap').requireFailure('doubletap');

                    const oracle = attachOracle(mc, { requireTrusted: true });
                    try {
                        await runCdpTrace(box, trace, { clampToElement: true, autoRelease: true, settleMs: 25 });
                        await waitUntilQuiescent(mc, 360);
                        oracle.assertAll({ checkQuiescence: true });
                        await verifyCdpSentinelRecovery(box, mc);
                    } finally {
                        mc.destroy();
                    }
                },
            ),
            fuzzOptions(6, { cdp: true, seedOffset: 101 }),
        );
    }, cdpTimeout(6));

    it('preserves native touch-action scrolling on allowed axis under randomized drags', async () => {
        const scroller = document.createElement('div');
        scroller.style.cssText = 'width:320px;height:240px;overflow:auto;margin:16px;border:1px solid #999;';
        const content = document.createElement('div');
        content.style.cssText = 'width:1600px;height:1600px;background:#fafafa;';
        scroller.appendChild(content);
        root.appendChild(scroller);

        await fc.assert(
            fc.asyncProperty(
                fc.constantFrom('horizontal', 'vertical'),
                fc.integer({ min: 80, max: 140 }),
                fc.constantFrom(-1, 1),
                async (panAxis, dist, sign) => {
                    scroller.scrollTop = 400;
                    scroller.scrollLeft = 400;
                    const mc = track(new Hammer.Manager(content, {
                        recognizers: [[Hammer.Pan, {
                            direction: panAxis === 'horizontal' ? Hammer.DIRECTION_HORIZONTAL : Hammer.DIRECTION_VERTICAL,
                            threshold: 10,
                        }]],
                    }));
                    const oracle = attachOracle(mc, { requireTrusted: true });
                    try {
                        // Drag along the allowed scroll axis
                        const steps = 6;
                        const trace = [{ kind: 'down', id: 1, x: 160, y: 120, pointerType: 'touch' }];
                        for (let i = 1; i <= steps; i++) {
                            trace.push({ kind: 'wait', ms: 14 });
                            const d = (dist * sign * i) / steps;
                            trace.push({
                                kind: 'move',
                                id: 1,
                                x: panAxis === 'vertical' ? 160 + d : 160,
                                y: panAxis === 'horizontal' ? 120 + d : 120,
                                pointerType: 'touch',
                            });
                        }
                        trace.push({ kind: 'up', id: 1, pointerType: 'touch' });

                        await runCdpTrace(scroller, trace, { clampToElement: true, settleMs: 60 });
                        await waitForScrollIdle(scroller);
                        await waitUntilQuiescent(mc, 200);
                        oracle.assertAll({ checkQuiescence: true });

                        const moved = panAxis === 'horizontal'
                            ? Math.abs(scroller.scrollTop - 400)
                            : Math.abs(scroller.scrollLeft - 400);
                        expect(moved).toBeGreaterThan(10);
                        expect(oracle.ofType('panstart')).toHaveLength(0);
                    } finally {
                        mc.destroy();
                    }
                },
            ),
            fuzzOptions(6, { cdp: true, seedOffset: 102 }),
        );
    }, cdpTimeout(6));

    it('fuzzes dynamic QuickScale touch-action handoff (manipulation <-> none) in a real scrollable container', async () => {
        const scroller = document.createElement('div');
        scroller.style.cssText = 'width:340px;height:260px;overflow-y:auto;margin:16px;border:1px solid #999;';
        const content = document.createElement('div');
        content.style.cssText = 'width:340px;height:2000px;background:linear-gradient(#fafafa,#ddd);';
        scroller.appendChild(content);
        root.appendChild(scroller);

        const qsMgr = track(new Hammer.Manager(scroller, {
            recognizers: [[Hammer.QuickScale, { interval: 260 }]],
        }));
        const qsOracle = attachOracle(qsMgr, { requireTrusted: true });

        const arbScrollQsCase = fc.record({
            kind: fc.constantFrom('normal_scroll', 'quickscale_zoom', 'tap_then_horiz'),
            dragMag: fc.integer({ min: 80, max: 130 }),
        });

        await fc.assert(
            fc.asyncProperty(arbScrollQsCase, async (cfg) => {
                scroller.scrollTop = 400;
                qsOracle.clear();
                const startScroll = scroller.scrollTop;

                const actions = [];
                if (cfg.kind === 'normal_scroll') {
                    actions.push({ kind: 'down', id: 1, x: 170, y: 200, pointerType: 'touch' });
                    for (let i = 1; i <= 6; i++) {
                        actions.push({ kind: 'wait', ms: 12 });
                        actions.push({ kind: 'move', id: 1, x: 170, y: Math.round(200 - (cfg.dragMag * i) / 6), pointerType: 'touch' });
                    }
                    // Hold 120ms (> Blink's 100ms fling velocity horizon) so liftoff never triggers compositor momentum fling
                    actions.push({ kind: 'wait', ms: 120 });
                    actions.push({ kind: 'up', id: 1, pointerType: 'touch' });
                } else {
                    actions.push({ kind: 'down', id: 1, x: 170, y: 70, pointerType: 'touch' });
                    actions.push({ kind: 'wait', ms: 18 });
                    actions.push({ kind: 'up', id: 1, pointerType: 'touch' });
                    actions.push({ kind: 'wait', ms: 60 });
                    actions.push({ kind: 'down', id: 2, x: 171, y: 71, pointerType: 'touch' });
                    for (let i = 1; i <= 6; i++) {
                        actions.push({ kind: 'wait', ms: 12 });
                        if (cfg.kind === 'quickscale_zoom') {
                            actions.push({ kind: 'move', id: 2, x: 171, y: Math.round(71 + (cfg.dragMag * i) / 6), pointerType: 'touch' });
                        } else {
                            actions.push({ kind: 'move', id: 2, x: Math.round(171 + (cfg.dragMag * i) / 6), y: 71, pointerType: 'touch' });
                        }
                    }
                    actions.push({ kind: 'wait', ms: 12 });
                    actions.push({ kind: 'up', id: 2, pointerType: 'touch' });
                }

                await runCdpTrace(scroller, actions, { settleMs: 25 });
                if (cfg.kind === 'normal_scroll') {
                    await waitForScrollIdle(scroller);
                }
                await waitUntilQuiescent(qsMgr, 280);
                qsOracle.assertAll({ checkQuiescence: true });
                expect(scroller.style.touchAction).toBe('manipulation');

                if (cfg.kind === 'normal_scroll') {
                    expect(scroller.scrollTop).toBeGreaterThan(startScroll + 10);
                    expect(qsOracle.ofType('quickscalestart')).toHaveLength(0);
                } else if (cfg.kind === 'quickscale_zoom') {
                    expect(qsOracle.ofType('quickscalestart')).toHaveLength(1);
                    expect(qsOracle.ofType('quickscaleend')).toHaveLength(1);
                    expect(scroller.scrollTop).toBe(startScroll);
                } else {
                    expect(qsOracle.ofType('quickscalestart')).toHaveLength(0);
                }
            }),
            fuzzOptions(6, { cdp: true, seedOffset: 103 }),
        );
    }, cdpTimeout(6));
});
