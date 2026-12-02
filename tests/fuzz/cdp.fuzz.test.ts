import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { commands, page } from 'vitest/browser';
import fc from 'fast-check';
import { Hammer, Manager, Pan, Pinch, Press, QuickScale, Rotate, Swipe, Tap } from '../../src/index.ts';
import { isChromium } from '../helpers/realPointer.ts';
import { cdpTimeout, fuzzOptions } from './config.ts';
import {
    arbChaoticTrace,
    arbPanIntent,
    arbPinchIntent,
    arbPressIntent,
    arbQuickScaleIntent,
    arbRotateIntent,
    arbSwipeIntent,
    arbTapIntent,
} from './generators.ts';
import { attachOracle, verifyCdpSentinelRecovery, waitUntilQuiescent } from './oracles.ts';
import { runCdpTrace } from './trace.ts';
import type { TraceAction } from './trace.ts';

/**
 * Wait until a scrollable container's scroll offsets stop changing across consecutive
 * animation frames so Chromium's compositor exits any active scroll/fling gesture cleanly.
 */
async function waitForScrollIdle(el: Element, timeoutMs = 450): Promise<void> {
    const deadline = performance.now() + timeoutMs;
    let stableFrames = 0;
    let lastTop = el.scrollTop;
    let lastLeft = el.scrollLeft;
    while (stableFrames < 3 && performance.now() < deadline) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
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
    let root: HTMLDivElement;
    let managers: Manager[];

    function track(mc: Manager): Manager {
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
            managers.pop()!.destroy();
        }
        root.remove();
    });

    it('validates randomized real browser-trusted CDP gestures across all 7 recognizers (positive & negative)', async () => {
        const box = document.createElement('div');
        box.style.cssText = 'width:340px;height:340px;background:#eee;margin:16px;';
        root.appendChild(box);

        // Generous CI timing margins while keeping wall-clock runs fast
        const arbScenario = fc.oneof(
            arbTapIntent({ pointerTypes: ['touch', 'mouse', 'pen'], maxPointers: 3, maxTaps: 2, time: 220, interval: 260 })
                .map((intent) => ({ kind: 'tap' as const, intent })),
            arbPressIntent({ pointerTypes: ['touch', 'mouse', 'pen'], time: 110, allowBlur: false, allowSyncZeroTime: true })
                .map((intent) => ({ kind: 'press' as const, intent })),
            arbPanIntent({ pointerTypes: ['touch', 'mouse', 'pen'], stepMsRange: [10, 14], pauseBeforeUpMs: 0 })
                .map((intent) => ({ kind: 'pan' as const, intent })),
            arbSwipeIntent({ pointerTypes: ['touch', 'mouse', 'pen'], allowTooFast: false, stepMsRange: [2, 4] })
                .map((intent) => ({ kind: 'swipe' as const, intent })),
            arbPinchIntent({ stepMs: 12 })
                .map((intent) => ({ kind: 'pinch' as const, intent })),
            arbRotateIntent({ stepMs: 12, maxSweep: 210 })
                .map((intent) => ({ kind: 'rotate' as const, intent })),
            arbQuickScaleIntent({ pointerTypes: ['touch', 'mouse'], interval: 260, stepMs: 12 })
                .map((intent) => ({ kind: 'quickscale' as const, intent })),
        );

        await fc.assert(
            fc.asyncProperty(arbScenario, async (scenario) => {
                let mc: Manager;
                if (scenario.kind === 'tap') {
                    mc = new Manager(box, {
                        recognizers: [
                            new Tap({
                                event: 'tap',
                                taps: scenario.intent.taps,
                                pointers: scenario.intent.pointers,
                                time: 220,
                                interval: 260,
                            }),
                        ],
                    });
                } else if (scenario.kind === 'press') {
                    mc = new Manager(box, {
                        recognizers: [new Press({ time: scenario.intent.time })],
                    });
                } else if (scenario.kind === 'pan') {
                    mc = new Manager(box, {
                        recognizers: [new Pan({ direction: scenario.intent.allowedDirection })],
                    });
                } else if (scenario.kind === 'swipe') {
                    mc = new Manager(box, {
                        recognizers: [new Swipe({ direction: scenario.intent.allowedDirection })],
                    });
                } else if (scenario.kind === 'pinch') {
                    mc = new Manager(box, {
                        recognizers: [new Pinch({ threshold: 0.08 })],
                    });
                } else if (scenario.kind === 'rotate') {
                    mc = new Manager(box, {
                        recognizers: [new Rotate({ threshold: 5 })],
                    });
                } else {
                    mc = new Hammer(box);
                    mc.get('quickscale')?.set({
                        enable: true,
                        sensitivity: scenario.intent.sensitivity,
                        interval: 260,
                    });
                    mc.get('tap')?.set({ interval: 200 });
                    mc.get('doubletap')?.set({ interval: 200 });
                    mc.get('pan')?.set({ direction: 'all' });
                    mc.get('tap')?.requireFailure('doubletap');
                }

                const oracle = attachOracle(mc, { requireTrusted: true });

                try {
                    await runCdpTrace(box, scenario.intent.actions, { settleMs: 20 });
                    await waitUntilQuiescent(mc, 280);
                    oracle.assertAll({ checkQuiescence: true });

                    switch (scenario.kind) {
                        case 'tap': {
                            const taps = oracle.ofType('tap');
                            if (scenario.intent.positive) {
                                expect(taps).toHaveLength(1);
                                expect(taps[0].event.tapCount).toBe(scenario.intent.taps);
                            } else {
                                expect(taps).toHaveLength(0);
                            }
                            break;
                        }
                        case 'press': {
                            const presses = oracle.ofType('press');
                            const ups = oracle.ofType('pressup');
                            const cancels = oracle.ofType('presscancel');
                            if (scenario.intent.outcome === 'pressup') {
                                expect(presses).toHaveLength(1);
                                expect(ups).toHaveLength(1);
                                expect(cancels).toHaveLength(0);
                            } else if (scenario.intent.outcome === 'presscancel') {
                                expect(presses).toHaveLength(1);
                                expect(cancels).toHaveLength(1);
                                expect(ups).toHaveLength(0);
                            } else {
                                expect(presses).toHaveLength(0);
                            }
                            break;
                        }
                        case 'pan': {
                            const starts = oracle.ofType('panstart');
                            const ends = oracle.ofType('panend');
                            if (scenario.intent.positive) {
                                expect(starts).toHaveLength(1);
                                expect(ends).toHaveLength(1);
                                expect(starts[0].event.direction).toBe(scenario.intent.direction);
                            } else {
                                expect(starts).toHaveLength(0);
                            }
                            break;
                        }
                        case 'swipe': {
                            const swipes = oracle.ofType('swipe');
                            if (scenario.intent.positive) {
                                expect(swipes).toHaveLength(1);
                                expect(swipes[0].event.direction).toBe(scenario.intent.direction);
                            } else {
                                expect(swipes).toHaveLength(0);
                            }
                            break;
                        }
                        case 'pinch': {
                            const starts = oracle.ofType('pinchstart');
                            const ends = oracle.ofType('pinchend');
                            if (scenario.intent.positive) {
                                expect(starts).toHaveLength(1);
                                expect(ends).toHaveLength(1);
                                expect(Math.abs((ends[0].event.scale ?? 0) - scenario.intent.expectedScale)).toBeLessThan(0.25);
                            } else {
                                expect(starts).toHaveLength(0);
                            }
                            break;
                        }
                        case 'rotate': {
                            const starts = oracle.ofType('rotatestart');
                            const ends = oracle.ofType('rotateend');
                            if (scenario.intent.positive) {
                                expect(starts).toHaveLength(1);
                                expect(ends).toHaveLength(1);
                                expect(Math.abs((ends[0].event.rotation ?? 0) - scenario.intent.expectedDegrees)).toBeLessThan(12);
                            } else {
                                expect(starts).toHaveLength(0);
                            }
                            break;
                        }
                        case 'quickscale': {
                            const starts = oracle.ofType('quickscalestart');
                            const ends = oracle.ofType('quickscaleend');
                            const cancels = oracle.ofType('quickscalecancel');
                            if (scenario.intent.positive) {
                                expect(starts).toHaveLength(1);
                                expect(ends).toHaveLength(1);
                                expect(oracle.ofType('panstart')).toHaveLength(0);
                                expect(oracle.ofType('doubletap')).toHaveLength(0);
                                const rect = box.getBoundingClientRect();
                                expect(Math.abs(ends[0].event.center.x - (rect.left + scenario.intent.anchorX))).toBeLessThanOrEqual(4);
                                expect(Math.abs(ends[0].event.center.y - (rect.top + scenario.intent.anchorY))).toBeLessThanOrEqual(4);
                                const ratioErr = Math.abs((ends[0].event.scale ?? 0) - scenario.intent.expectedScale) / scenario.intent.expectedScale;
                                expect(ratioErr).toBeLessThan(0.22);
                            } else if (scenario.intent.reason === 'second_finger_cancel') {
                                if (starts.length > 0) {
                                    expect(cancels).toHaveLength(1);
                                }
                            } else {
                                expect(starts).toHaveLength(0);
                            }
                            break;
                        }
                    }
                } finally {
                    mc.destroy();
                }
            }),
            fuzzOptions(10, { cdp: true, seedOffset: 100 }),
        );
    }, cdpTimeout(10));

    it('chaotic real CDP multi-touch (1–5 fingers) and mixed pen/mouse traces satisfy all invariants and recover on sentinel gestures', async () => {
        const box = document.createElement('div');
        box.style.cssText = 'width:340px;height:340px;background:#eee;margin:16px;';
        root.appendChild(box);

        // Scaled timeouts let short chaotic CDP bursts exercise Press/Tap/QuickScale timers & settle fast
        const mc = track(new Hammer(box));
        mc.get('pinch')?.set({ enable: true, pointers: 0 });
        mc.get('rotate')?.set({ enable: true, pointers: 0 });
        mc.get('quickscale')?.set({ enable: true, interval: 110, time: 140 });
        mc.get('tap')?.set({ interval: 110, time: 140 });
        mc.get('doubletap')?.set({ interval: 110, time: 140 });
        mc.get('press')?.set({ time: 90 });
        mc.get('pan')?.set({ direction: 'all' });
        mc.get('swipe')?.set({ direction: 'all' });
        mc.get('tap')?.requireFailure('doubletap');

        const oracle = attachOracle(mc, { requireTrusted: true });

        await fc.assert(
            fc.asyncProperty(
                arbChaoticTrace({
                    maxPointers: 5,
                    minSteps: 6,
                    maxSteps: 18,
                    pointerTypes: ['touch', 'pen', 'mouse'],
                    allowMalformed: false,
                    maxWaitMs: 20,
                    width: 320,
                    height: 320,
                }),
                async (actions) => {
                    oracle.clear();
                    await runCdpTrace(box, actions, { autoRelease: true, settleMs: 15 });
                    await waitUntilQuiescent(mc, 180);
                    oracle.assertAll({ checkQuiescence: true });
                },
            ),
            fuzzOptions(6, { cdp: true, seedOffset: 101 }),
        );

        await verifyCdpSentinelRecovery(box, mc);
        oracle.assertAll({ checkQuiescence: true });
        expect(oracle.violations).toEqual([]);
    }, cdpTimeout(6));

    it('fuzzes native touch-action scroll handoff for both pan-y (horizontal Pan) and pan-x (vertical Pan) in real scrollable containers', async () => {
        const scroller = document.createElement('div');
        scroller.style.cssText = 'width:340px;height:260px;overflow:auto;margin:16px;border:1px solid #999;';
        const content = document.createElement('div');
        content.style.cssText = 'width:2000px;height:2000px;background:linear-gradient(135deg,#fafafa,#ddd);';
        scroller.appendChild(content);
        root.appendChild(scroller);

        const arbScrollPanCase = fc.record({
            panAxis: fc.constantFrom<'horizontal' | 'vertical'>('horizontal', 'vertical'),
            kind: fc.constantFrom<'native_scroll' | 'hammer_pan' | 'diagonal'>(
                'native_scroll',
                'hammer_pan',
                'diagonal',
            ),
            diagAngleDeg: fc.integer({ min: 20, max: 70 }),
            sign: fc.constantFrom(1, -1),
            dist: fc.integer({ min: 70, max: 130 }),
        });

        await fc.assert(
            fc.asyncProperty(arbScrollPanCase, async (cfg) => {
                const panMgr = new Manager(scroller, {
                    recognizers: [new Pan({ direction: cfg.panAxis })],
                });
                const panOracle = attachOracle(panMgr, { requireTrusted: true });

                try {
                    scroller.scrollTop = 400;
                    scroller.scrollLeft = 400;
                    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
                    const startScrollTop = scroller.scrollTop;
                    const startScrollLeft = scroller.scrollLeft;

                    let dx = 0;
                    let dy = 0;
                    if (cfg.panAxis === 'horizontal') {
                        if (cfg.kind === 'native_scroll') {
                            dy = -cfg.dist;
                        } else if (cfg.kind === 'hammer_pan') {
                            dx = cfg.sign * cfg.dist;
                        } else {
                            const rad = (cfg.diagAngleDeg * Math.PI) / 180;
                            dx = Math.round(cfg.sign * cfg.dist * Math.cos(rad));
                            dy = -Math.round(cfg.dist * Math.sin(rad));
                        }
                    } else {
                        if (cfg.kind === 'native_scroll') {
                            dx = -cfg.dist;
                        } else if (cfg.kind === 'hammer_pan') {
                            dy = cfg.sign * cfg.dist;
                        } else {
                            const rad = (cfg.diagAngleDeg * Math.PI) / 180;
                            dx = -Math.round(cfg.dist * Math.sin(rad));
                            dy = Math.round(cfg.sign * cfg.dist * Math.cos(rad));
                        }
                    }

                    const x0 = cfg.panAxis === 'vertical' && cfg.kind === 'native_scroll' ? 240 : 170;
                    const y0 = cfg.panAxis === 'horizontal' && cfg.kind === 'native_scroll' ? 190 : 130;
                    const steps = 6;
                    const actions: TraceAction[] = [
                        { kind: 'down', id: 1, x: x0, y: y0, pointerType: 'touch' },
                    ];
                    for (let i = 1; i <= steps; i++) {
                        actions.push({ kind: 'wait', ms: 12 });
                        actions.push({
                            kind: 'move',
                            id: 1,
                            x: Math.round(x0 + (dx * i) / steps),
                            y: Math.round(y0 + (dy * i) / steps),
                            pointerType: 'touch',
                        });
                    }
                    // Hold 120ms (> Blink's 100ms fling velocity horizon) before liftoff so native drags do not launch momentum flings
                    actions.push({ kind: 'wait', ms: cfg.kind === 'hammer_pan' ? 12 : 120 });
                    actions.push({ kind: 'up', id: 1, pointerType: 'touch' });

                    await runCdpTrace(scroller, actions, { settleMs: 25 });
                    if (cfg.kind !== 'hammer_pan') {
                        await waitForScrollIdle(scroller);
                    }
                    panOracle.assertAll({ checkQuiescence: true });

                    if (cfg.kind === 'native_scroll') {
                        if (cfg.panAxis === 'horizontal') {
                            expect(scroller.scrollTop).toBeGreaterThan(startScrollTop + 10);
                        } else {
                            expect(scroller.scrollLeft).toBeGreaterThan(startScrollLeft + 10);
                        }
                        expect(panOracle.ofType('panstart')).toHaveLength(0);
                    } else if (cfg.kind === 'hammer_pan') {
                        expect(panOracle.ofType('panstart')).toHaveLength(1);
                        expect(panOracle.ofType('panend')).toHaveLength(1);
                    }
                } finally {
                    panMgr.destroy();
                }
            }),
            fuzzOptions(8, { cdp: true, seedOffset: 102 }),
        );
    }, cdpTimeout(8));

    it('fuzzes dynamic QuickScale touch-action handoff (manipulation <-> pan-x) in a real scrollable container', async () => {
        const scroller = document.createElement('div');
        scroller.style.cssText = 'width:340px;height:260px;overflow-y:auto;margin:16px;border:1px solid #999;';
        const content = document.createElement('div');
        content.style.cssText = 'width:340px;height:2000px;background:linear-gradient(#fafafa,#ddd);';
        scroller.appendChild(content);
        root.appendChild(scroller);

        const qsMgr = track(new Manager(scroller, {
            recognizers: [new QuickScale({ interval: 260 })],
        }));
        const qsOracle = attachOracle(qsMgr, { requireTrusted: true });

        const arbScrollQsCase = fc.record({
            kind: fc.constantFrom<'normal_scroll' | 'quickscale_zoom' | 'tap_then_horiz'>(
                'normal_scroll',
                'quickscale_zoom',
                'tap_then_horiz',
            ),
            dragMag: fc.integer({ min: 80, max: 130 }),
        });

        await fc.assert(
            fc.asyncProperty(arbScrollQsCase, async (cfg) => {
                scroller.scrollTop = 400;
                qsOracle.clear();
                const startScroll = scroller.scrollTop;

                const actions: TraceAction[] = [];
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
                    // Priming tap + 60ms gap (~3.5 VSync frames so Blink commits `touch-action: pan-x` before 2nd touch)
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
