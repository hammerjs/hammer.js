import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import fc from 'fast-check';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { TraceAction } from '../fuzz/trace.ts';
import {
    arbChaoticTrace,
    arbPanIntent,
    arbPinchIntent,
    arbPressIntent,
    arbQuickScaleIntent,
    arbRotateIntent,
    arbSwipeIntent,
    arbTapIntent,
} from '../fuzz/generators.ts';
import { HarnessServer } from './harness_server.ts';
import type { CollectResult } from './harness_protocol.ts';
import type { ElementRect, ViewportTransform } from './w3c_actions.ts';
import {
    buildDoubleTapTrace,
    buildDragTrace,
    buildMultiFingerTapTrace,
    buildPinchTrace,
    buildQuickScaleTrace,
    buildRotateTrace,
    buildTapTrace,
    compileToW3cTouchSegments,
    computeViewportTransform,
} from './w3c_actions.ts';
import { waitForWebDriverReady, WebDriverClient } from './webdriver_client.ts';

const execFileAsync = promisify(execFile);

const WEBDRIVER_URL = process.env.IOS_WEBDRIVER_URL || 'http://127.0.0.1:4723';
const SIMULATOR_UDID = process.env.IOS_UDID || '';
const ARTIFACT_DIR = process.env.IOS_ARTIFACT_DIR || '';
const FUZZ_RUNS = Number(process.env.IOS_FUZZ_RUNS) || 12;
const CHAOTIC_RUNS = Number(process.env.IOS_CHAOTIC_RUNS) || 6;
/**
 * Separate XCUITest `POST /actions` segments incur ~600–950ms IPC round-trip on CI macOS runners.
 * Multi-segment touch sequences (double-tap, QuickScale) use an expanded interval so real iOS IPC
 * gaps stay cleanly inside the recognition window while explicit negative timeout gaps still exceed it.
 */
const IOS_INTER_SEGMENT_INTERVAL = 5000;

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function openUrlInSafari(wd: WebDriverClient, url: string, preferDeepLink = false): Promise<void> {
    if (SIMULATOR_UDID && !process.env.IOS_USE_DEEPLINK && !preferDeepLink) {
        // Must be async: HarnessServer runs on this same Node event loop, so execFileSync
        // deadlocks HTTP responses while `simctl openurl` waits for Mobile Safari to load the URL.
        await execFileAsync('xcrun', ['simctl', 'openurl', SIMULATOR_UDID, url], { timeout: 30_000 });
        return;
    }
    await wd.executeScript('mobile: deepLink', [{ url, bundleId: 'com.apple.mobilesafari' }]);
}

describe('Real iOS Safari Multi-Touch, Native Scroll & Fuzz Suite (Appium XCUITest)', () => {
    let harness: HarnessServer;
    let wd: WebDriverClient;
    let viewportTransform: ViewportTransform;
    let lastCollect: CollectResult | null = null;

    async function collectEvents(waitQuiescentMs = 350): Promise<CollectResult> {
        const res = await harness.call('collect', { waitQuiescentMs });
        lastCollect = res;
        return res;
    }

    async function dispatchTrace(
        rect: ElementRect,
        trace: readonly TraceAction[],
        opts?: { minMoveDurationMs?: number; minTapHoldMs?: number; settleMs?: number },
    ): Promise<void> {
        const segments = compileToW3cTouchSegments(trace, rect, viewportTransform, {
            minMoveDurationMs: opts?.minMoveDurationMs ?? 12,
            minTapHoldMs: opts?.minTapHoldMs ?? 25,
            coalesceMultiTouchDownMs: 25,
            coalesceMultiTouchUpMs: 10,
        });
        for (let idx = 0; idx < segments.length; idx++) {
            const seg = segments[idx];
            if (seg.delayBeforeMs > 0) {
                // Separate XCUITest POST /actions calls already introduce ~600–950ms IPC gap on CI;
                // skip extra sleeping for short in-window gaps (<= 400ms), but preserve long negative timeout gaps.
                const waitMs = idx > 0 && seg.delayBeforeMs <= 400 ? 0 : seg.delayBeforeMs;
                if (waitMs > 0) {
                    await sleep(waitMs);
                }
            }
            if (seg.actions.length > 0) {
                await wd.performActions(seg.actions);
            }
        }
        if (opts?.settleMs) {
            await sleep(opts.settleMs);
        }
    }

    async function saveFailureScreenshot(name: string): Promise<void> {
        if (!ARTIFACT_DIR || !wd) {
            return;
        }
        try {
            mkdirSync(ARTIFACT_DIR, { recursive: true });
            const png = await wd.takeScreenshot();
            const safe = name.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 80);
            writeFileSync(path.join(ARTIFACT_DIR, `fail-${safe}.png`), png);
        } catch {
            // Best-effort diagnostic artifact
        }
    }

    beforeAll(async () => {
        await waitForWebDriverReady(WEBDRIVER_URL, 60_000);
        harness = await HarnessServer.start('127.0.0.1', 0, { verbose: true });

        const capabilities: Record<string, unknown> = {
            platformName: 'iOS',
            'appium:automationName': 'XCUITest',
            'appium:bundleId': 'com.apple.mobilesafari',
            'appium:noReset': true,
            'appium:shouldTerminateApp': false,
            'appium:newCommandTimeout': 240,
            'appium:wdaLaunchTimeout': 360_000,
            'appium:wdaStartupRetries': 3,
            'appium:wdaStartupRetryInterval': 5_000,
            'appium:settings[animationCoolOffTimeout]': 0,
            'appium:settings[waitForIdleTimeout]': 0,
        };
        if (SIMULATOR_UDID) {
            capabilities['appium:udid'] = SIMULATOR_UDID;
        }
        if (process.env.IOS_DEVICE_NAME) {
            capabilities['appium:deviceName'] = process.env.IOS_DEVICE_NAME;
        }
        if (process.env.IOS_PLATFORM_VERSION) {
            capabilities['appium:platformVersion'] = process.env.IOS_PLATFORM_VERSION;
        }
        if (process.env.IOS_PREBUILT_WDA_PATH) {
            capabilities['appium:usePreinstalledWDA'] = true;
            capabilities['appium:prebuiltWDAPath'] = process.env.IOS_PREBUILT_WDA_PATH;
        } else {
            if (process.env.IOS_WDA_DERIVED_DATA) {
                capabilities['appium:derivedDataPath'] = process.env.IOS_WDA_DERIVED_DATA;
            }
            if (process.env.IOS_USE_PREBUILT_WDA === 'true') {
                capabilities['appium:usePrebuiltWDA'] = true;
            }
        }

        const sessionStart = Date.now();
        console.info(`[ios-safari] Creating XCUITest session against ${WEBDRIVER_URL}...`);
        wd = await WebDriverClient.create(WEBDRIVER_URL, capabilities, 480_000);
        await wd.updateSettings({ animationCoolOffTimeout: 0, waitForIdleTimeout: 0 }).catch(() => {});
        console.info(`[ios-safari] XCUITest session ${wd.sessionId} ready in ${((Date.now() - sessionStart) / 1000).toFixed(1)}s`);

        // Open our local HTTP harness page directly inside Mobile Safari.
        // Run waitForClient concurrently with async openUrlInSafari and retry on cold-boot load stalls.
        const navStart = Date.now();
        for (let attempt = 1; attempt <= 3; attempt++) {
            const targetUrl = attempt === 1 ? harness.url : `${harness.url}?attempt=${attempt}`;
            console.info(`[ios-safari] Opening harness ${targetUrl} in Mobile Safari (attempt ${attempt}/3)...`);
            const navPromise = openUrlInSafari(wd, targetUrl, attempt === 3).catch((err: unknown) => {
                console.warn(`[ios-safari] Navigation command warning (attempt ${attempt}/3): ${String(err)}`);
            });
            try {
                await harness.waitForClient(40_000);
                await navPromise;
                break;
            } catch (err) {
                await navPromise;
                if (attempt === 3) {
                    throw err;
                }
                console.warn(`[ios-safari] Safari did not connect on attempt ${attempt}/3; retrying...`);
            }
        }
        console.info(`[ios-safari] Safari connected in ${((Date.now() - navStart) / 1000).toFixed(1)}s`);

        // Auto-calibrate native iOS screen points <-> CSS viewport coordinates with 2 real taps
        const winRect = await wd.getWindowRect();
        const tap1Screen = { x: Math.round(winRect.width * 0.3), y: Math.round(winRect.height * 0.25) };
        const tap2Screen = { x: Math.round(winRect.width * 0.7), y: Math.round(winRect.height * 0.52) };

        const sendScreenTap = async (pt: { x: number; y: number }) => {
            await wd.performActions([{
                type: 'pointer',
                id: 'cal_finger',
                parameters: { pointerType: 'touch' },
                actions: [
                    { type: 'pointerMove', duration: 0, x: pt.x, y: pt.y, origin: 'viewport' },
                    { type: 'pointerDown', button: 0 },
                    { type: 'pause', duration: 30 },
                    { type: 'pointerUp', button: 0 },
                ],
            }]);
        };

        // Dismiss any first-run iOS Safari tip popover (e.g. iOS 26 "View Bookmarks, Share Menu, and Open Tabs")
        await sendScreenTap({ x: Math.round(winRect.width * 0.5), y: Math.round(winRect.height * 0.22) });
        await sleep(350);

        const calibrateTap = async (label: string, pt: { x: number; y: number }) => {
            for (let attempt = 1; attempt <= 3; attempt++) {
                await harness.call('startCalibration', { label: `${label} (#${attempt})` });
                const hitPromise = harness.call('readCalibration', { timeoutMs: 5_000 });
                await sendScreenTap(pt);
                try {
                    const hit = await hitPromise;
                    if (!hit.isTrusted || hit.pointerType !== 'touch') {
                        throw new Error(`Unexpected calibration ${label}: ${JSON.stringify(hit)}`);
                    }
                    return hit;
                } catch (err) {
                    if (attempt === 3) {
                        throw err;
                    }
                    await sleep(300);
                }
            }
            throw new Error(`Calibration ${label} failed`);
        };

        const hit1 = await calibrateTap('tap 1', tap1Screen);
        await sleep(150);
        const hit2 = await calibrateTap('tap 2', tap2Screen);

        viewportTransform = computeViewportTransform(
            tap1Screen,
            { x: hit1.clientX, y: hit1.clientY },
            tap2Screen,
            { x: hit2.clientX, y: hit2.clientY },
        );

        const env = await harness.call('ping', {});
        console.info(
            `[ios-safari] Connected: ${env.userAgent}\n` +
            `  viewport=${env.innerWidth}x${env.innerHeight} dpr=${env.devicePixelRatio} maxTouchPoints=${env.maxTouchPoints}\n` +
            `  transform=origin(${viewportTransform.originX.toFixed(1)}, ${viewportTransform.originY.toFixed(1)}) scale(${viewportTransform.scaleX.toFixed(3)}, ${viewportTransform.scaleY.toFixed(3)})\n` +
            `  CSS.supports: pinch-zoom=${env.supportsPinchZoom}, pan-y pinch-zoom=${env.supportsPanYPinchZoom}, -webkit-touch-callout=${env.supportsTouchCallout}`,
        );
    }, 480_000);

    afterEach(async (ctx) => {
        if (ctx.task.result?.state === 'fail') {
            if (lastCollect) {
                console.error(
                    `[ios-safari] FAILURE DIAG (${ctx.task.name}):\n` +
                    `  events=${JSON.stringify(lastCollect.events)}\n` +
                    `  states=${JSON.stringify(lastCollect.states)} touchAction=${lastCollect.touchAction} scroll=(${lastCollect.scrollLeft},${lastCollect.scrollTop}) vvScale=${lastCollect.viewportScale} innerW=${lastCollect.innerWidth}\n` +
                    `  rawTrace=${JSON.stringify(lastCollect.rawTrace)}`,
                );
            }
            await saveFailureScreenshot(ctx.task.name);
        }
        lastCollect = null;
    });

    afterAll(async () => {
        if (harness) {
            if (harness.isConnected) {
                await harness.call('destroyStage', {}).catch(() => {});
            }
            await harness.close().catch(() => {});
        }
        if (wd) {
            await wd.deleteSession().catch(() => {});
        }
    }, 60_000);

    it('verifies real iOS Mobile Safari environment, touch-action fallback, and -webkit CSS protection restoration', async () => {
        const env = await harness.call('ping', {});
        expect(env.userAgent).toMatch(/iPhone|iPad|Mobile/);
        expect(env.maxTouchPoints).toBeGreaterThanOrEqual(5);
        expect(env.supportsTouchCallout).toBe(true);

        const setup = await harness.call('setupStage', {
            label: 'css-props',
            stageKind: 'box',
            recognizers: [{ kind: 'pan', direction: 'horizontal' }],
            initialInlineStyles: {
                '-webkit-touch-callout': 'default',
                '-webkit-user-select': 'text',
            },
        });

        // Horizontal Pan must emit `pan-y pinch-zoom` if Safari supports it, or graceful `pan-y` fallback otherwise
        const expectedTouchAction = env.supportsPanYPinchZoom ? 'pan-y pinch-zoom' : 'pan-y';
        expect(setup.computedTouchAction).toBe(expectedTouchAction);
        expect(setup.touchAction).toBe(expectedTouchAction);
        expect(setup.inlineStyles['-webkit-touch-callout']).toBe('none');
        if (env.supportsUserSelect) {
            expect(setup.inlineStyles['user-select']).toBe('none');
        } else if (env.supportsWebkitUserSelect) {
            expect(setup.inlineStyles['-webkit-user-select']).toBe('none');
        }

        const destroyed = await harness.call('destroyStage', {});
        expect(destroyed.touchAction).toBe('');
        expect(destroyed.inlineStyles['-webkit-touch-callout']).toBe('default');
        expect(destroyed.inlineStyles['-webkit-user-select']).toBe('text');
        expect(harness.browserErrors).toEqual([]);
    });

    it('recognizes real iOS touch tap and doubletap (suppressing single tap and QuickScale)', async () => {
        const setup = await harness.call('setupStage', {
            label: 'tap-doubletap',
            stageKind: 'box',
            useHammerPreset: true,
            tapRequireDoubleTapFailure: true,
            presetOverrides: {
                tap: { interval: IOS_INTER_SEGMENT_INTERVAL },
                doubletap: { interval: IOS_INTER_SEGMENT_INTERVAL },
                quickscale: { enable: true, interval: IOS_INTER_SEGMENT_INTERVAL },
            },
        });
        const { rect } = setup;
        const cx = Math.round(rect.width / 2);
        const cy = Math.round(rect.height / 2);

        // 1. Single touch tap
        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildTapTrace(cx, cy, 35), { settleMs: 60 });
        let res = await collectEvents(IOS_INTER_SEGMENT_INTERVAL + 600);
        expect(res.violations).toEqual([]);
        expect(res.events.filter((e) => e.type === 'tap')).toHaveLength(1);
        expect(res.events.find((e) => e.type === 'tap')?.tapCount).toBe(1);
        expect(res.events.find((e) => e.type === 'tap')?.isTrusted).toBe(true);
        expect(res.events.some((e) => e.type === 'quickscalestart')).toBe(false);

        // 2. Double tap suppresses single tap without triggering QuickScale
        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildDoubleTapTrace(cx, cy, 80), { settleMs: 60 });
        res = await collectEvents(IOS_INTER_SEGMENT_INTERVAL + 600);
        expect(res.violations).toEqual([]);
        expect(res.events.filter((e) => e.type === 'doubletap')).toHaveLength(1);
        expect(res.events.find((e) => e.type === 'doubletap')?.tapCount).toBe(2);
        expect(res.events.filter((e) => e.type === 'tap')).toHaveLength(0);
        expect(res.events.some((e) => e.type === 'quickscalestart')).toBe(false);
    });

    it('recognizes real iOS touch press/pressup and presscancel without native callout interruption', async () => {
        const setup = await harness.call('setupStage', {
            label: 'press-lifecycle',
            stageKind: 'box',
            useHammerPreset: true,
        });
        const { rect } = setup;
        const cx = Math.round(rect.width / 2);
        const cy = Math.round(rect.height / 2);

        // 1. Long press + pressup (verifies -webkit-touch-callout: none prevents callout interruption)
        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildTapTrace(cx, cy, 340), { settleMs: 60 });
        let res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'press' && e.isTrusted)).toBe(true);
        expect(res.events.some((e) => e.type === 'pressup' && e.phase === 'end')).toBe(true);
        expect(res.events.some((e) => e.type === 'presscancel')).toBe(false);

        // 2. Press followed by drag-away emits presscancel
        await harness.call('clearEvents', {});
        await dispatchTrace(rect, [
            { kind: 'down', id: 1, x: 90, y: cy, pointerType: 'touch' },
            { kind: 'wait', ms: 340 },
            { kind: 'move', id: 1, x: 180, y: cy, pointerType: 'touch' },
            { kind: 'wait', ms: 30 },
            { kind: 'up', id: 1, pointerType: 'touch' },
        ], { settleMs: 60 });
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'press')).toBe(true);
        expect(res.events.some((e) => e.type === 'presscancel' && e.phase === 'cancel')).toBe(true);
        expect(res.events.some((e) => e.type === 'pressup')).toBe(false);
    });

    it('recognizes real iOS touch pan and fast swipe', async () => {
        const setup = await harness.call('setupStage', {
            label: 'pan-swipe',
            stageKind: 'box',
            useHammerPreset: true,
            presetOverrides: {
                pan: { direction: 'all' },
                swipe: { direction: 'all', velocity: 0.25 },
            },
        });
        const { rect } = setup;
        const cy = Math.round(rect.height / 2);

        // 1. Slow horizontal pan
        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildDragTrace({
            from: [55, cy],
            to: [235, cy],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 70,
        }), { settleMs: 50 });
        let res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'panstart' && e.direction === 'right')).toBe(true);
        expect(res.events.find((e) => e.type === 'panend')?.deltaX).toBeGreaterThanOrEqual(110);

        // 2. Fast swipe right (~120ms across 6+ 60Hz VSync frames so velocity is accurately sampled)
        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildDragTrace({
            from: [45, cy],
            to: [275, cy],
            steps: 5,
            stepMs: 24,
        }), { minMoveDurationMs: 20, settleMs: 50 });
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        const swipe = res.events.find((e) => e.type === 'swipe');
        expect(swipe?.isTrusted).toBe(true);
        expect(swipe?.direction).toBe('right');
        expect(swipe?.velocityX).toBeGreaterThan(0.25);
    });

    it('recognizes real iOS 2-finger pinch, 2-finger rotate, and 3-finger tap', async () => {
        const setup = await harness.call('setupStage', {
            label: 'multi-touch',
            stageKind: 'box',
            useHammerPreset: true,
            presetOverrides: {
                pinch: { enable: true, threshold: 0.08 },
                rotate: { enable: true, threshold: 5 },
            },
        });
        const { rect } = setup;
        const cx = Math.round(rect.width / 2);
        const cy = Math.round(rect.height / 2);

        // 1. 2-finger pinch out
        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildPinchTrace({
            center: [cx, cy],
            fromRadius: 32,
            toRadius: 112,
            steps: 8,
            stepMs: 20,
        }), { settleMs: 60 });
        let res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        const pinchEnd = res.events.find((e) => e.type === 'pinchend');
        expect(res.events.some((e) => e.type === 'pinchstart')).toBe(true);
        expect(pinchEnd?.scale).toBeGreaterThan(1.4);

        // 2. 2-finger rotate (~90deg CW)
        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildRotateTrace({
            center: [cx, cy],
            radius: 75,
            degrees: 90,
            steps: 8,
            stepMs: 20,
        }), { settleMs: 60 });
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        const rotateEvents = res.events.filter((e) => e.type === 'rotatemove' || e.type === 'rotateend');
        const maxRot = Math.max(0, ...rotateEvents.map((e) => Math.abs(e.rotation ?? 0)));
        expect(maxRot).toBeGreaterThanOrEqual(50);
        expect(maxRot).toBeLessThanOrEqual(130);

        // 3. 3-finger touch tap
        const tap3Setup = await harness.call('setupStage', {
            label: '3-finger-tap',
            stageKind: 'box',
            recognizers: [{ kind: 'tap', pointers: 3 }],
        });
        await dispatchTrace(
            tap3Setup.rect,
            buildMultiFingerTapTrace([[70, 150], [160, 150], [250, 150]], 45),
            { settleMs: 60 },
        );
        res = await collectEvents(350);
        expect(res.violations).toEqual([]);
        expect(res.events.filter((e) => e.type === 'tap')).toHaveLength(1);
        expect(res.events[0].isTrusted).toBe(true);
    });

    it('recognizes real iOS 1-finger QuickScale zoom in and zoom out with locked focal anchor', async () => {
        const setup = await harness.call('setupStage', {
            label: 'quickscale-box',
            stageKind: 'box',
            useHammerPreset: true,
            tapRequireDoubleTapFailure: true,
            presetOverrides: {
                quickscale: { enable: true, interval: IOS_INTER_SEGMENT_INTERVAL },
                tap: { interval: IOS_INTER_SEGMENT_INTERVAL },
                doubletap: { interval: IOS_INTER_SEGMENT_INTERVAL },
                pan: { direction: 'all' },
            },
        });
        const { rect } = setup;
        const cx = Math.round(rect.width / 2);

        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildQuickScaleTrace({
            at: [cx, 70],
            deltaY: 165,
            gapMs: 80,
            steps: 8,
            stepMs: 20,
        }), { settleMs: 60 });
        let res = await collectEvents(600);
        expect(res.violations).toEqual([]);
        const qsInEnd = res.events.find((e) => e.type === 'quickscaleend');
        expect(res.events.some((e) => e.type === 'quickscalestart')).toBe(true);
        expect(qsInEnd?.scale).toBeGreaterThan(1.5);
        expect(res.events.some((e) => e.type === 'panstart' || e.type === 'doubletap')).toBe(false);
        expect(Math.abs((qsInEnd?.center.x ?? 0) - (rect.left + cx))).toBeLessThanOrEqual(6);
        expect(Math.abs((qsInEnd?.center.y ?? 0) - (rect.top + 70))).toBeLessThanOrEqual(6);

        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildQuickScaleTrace({
            at: [cx, 240],
            deltaY: -165,
            gapMs: 80,
            steps: 8,
            stepMs: 20,
        }), { settleMs: 60 });
        res = await collectEvents(600);
        expect(res.violations).toEqual([]);
        const qsOutEnd = res.events.find((e) => e.type === 'quickscaleend');
        expect(qsOutEnd?.scale).toBeLessThan(0.65);
        expect(qsOutEnd?.scale).toBeGreaterThan(0.3);
    });

    it('preserves real iOS Safari native scroll for both pan-y (horizontal Pan) and pan-x (vertical Pan)', async () => {
        // 1. Vertical native scroll + horizontal Pan (`touch-action: pan-y`)
        const ySetup = await harness.call('setupStage', {
            label: 'scroll-pan-y',
            stageKind: 'scroll-y',
            recognizers: [{ kind: 'pan', direction: 'horizontal' }],
        });
        expect(ySetup.touchAction).toContain('pan-y');
        await harness.call('resetScroll', { scrollTop: 300 });

        await dispatchTrace(ySetup.rect, buildDragTrace({
            from: [150, 210],
            to: [150, 60],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 250,
        }));
        const afterVertScroll = await harness.call('waitScrollIdle', { timeoutMs: 3000 });
        await sleep(250);
        let res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(afterVertScroll.scrollTop).toBeGreaterThan(315);
        expect(res.events.filter((e) => e.type === 'panstart')).toHaveLength(0);

        await harness.call('clearEvents', {});
        await dispatchTrace(ySetup.rect, buildDragTrace({
            from: [60, 140],
            to: [240, 140],
            steps: 8,
            stepMs: 20,
        }), { settleMs: 50 });
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'panstart' && e.direction === 'right')).toBe(true);
        expect(res.events.some((e) => e.type === 'panend')).toBe(true);

        // 2. Horizontal native scroll + vertical Pan (`touch-action: pan-x`)
        const xSetup = await harness.call('setupStage', {
            label: 'scroll-pan-x',
            stageKind: 'scroll-x',
            recognizers: [{ kind: 'pan', direction: 'vertical' }],
        });
        expect(xSetup.touchAction).toContain('pan-x');
        await harness.call('resetScroll', { scrollLeft: 300 });

        await dispatchTrace(xSetup.rect, buildDragTrace({
            from: [240, 140],
            to: [60, 140],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 250,
        }));
        const afterHorizScroll = await harness.call('waitScrollIdle', { timeoutMs: 3000 });
        await sleep(250);
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(afterHorizScroll.scrollLeft).toBeGreaterThan(315);
        expect(res.events.filter((e) => e.type === 'panstart')).toHaveLength(0);

        await harness.call('clearEvents', {});
        await dispatchTrace(xSetup.rect, buildDragTrace({
            from: [150, 50],
            to: [150, 220],
            steps: 8,
            stepMs: 20,
        }), { settleMs: 50 });
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'panstart' && e.direction === 'down')).toBe(true);
        expect(res.events.some((e) => e.type === 'panend')).toBe(true);
    });

    it('dynamically toggles QuickScale touch-action on real iOS Safari to preserve idle vertical scroll and scale without scrolling after tap', async () => {
        const setup = await harness.call('setupStage', {
            label: 'quickscale-scroll',
            stageKind: 'scroll-y',
            recognizers: [{ kind: 'quickscale', interval: IOS_INTER_SEGMENT_INTERVAL }],
        });
        expect(setup.touchAction).toBe('manipulation');
        await harness.call('resetScroll', { scrollTop: 300 });

        // 1. Idle vertical drag scrolls natively
        await dispatchTrace(setup.rect, buildDragTrace({
            from: [150, 220],
            to: [150, 60],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 250,
        }));
        const idleScroll = await harness.call('waitScrollIdle', { timeoutMs: 3000 });
        await sleep(250);
        let res = await collectEvents(400);
        expect(res.violations).toEqual([]);
        expect(idleScroll.scrollTop).toBeGreaterThan(315);
        expect(res.events).toHaveLength(0);

        // 2. Tap + vertical drag dynamically toggles touch-action to block vertical scroll and scale cleanly
        const scrollBefore = idleScroll.scrollTop;
        await harness.call('clearEvents', {});
        await dispatchTrace(setup.rect, buildQuickScaleTrace({
            at: [150, 55],
            deltaY: 170,
            gapMs: 85,
            steps: 8,
            stepMs: 20,
        }), { settleMs: 60 });
        res = await collectEvents(600);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'quickscalestart')).toBe(true);
        expect(res.events.find((e) => e.type === 'quickscaleend')?.scale).toBeGreaterThan(1.4);
        expect(Math.abs(res.scrollTop - scrollBefore)).toBeLessThanOrEqual(2);
        expect(res.touchAction).toBe('manipulation');

        // 3. After release, native vertical scrolling works again
        await dispatchTrace(setup.rect, buildDragTrace({
            from: [150, 220],
            to: [150, 60],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 250,
        }));
        const afterScroll = await harness.call('waitScrollIdle', { timeoutMs: 3000 });
        expect(afterScroll.scrollTop).toBeGreaterThan(scrollBefore + 15);
    });

    it('isolates blocked scroll axes in 2D scroll containers (including slight diagonal drift) and recovers from native pointercancel', async () => {
        // 1. 2D scroll-both with horizontal Pan (`pan-y*`): vertical scrolls Y, horizontal pans without scrolling X
        const hSetup = await harness.call('setupStage', {
            label: 'scroll-both-pan-y',
            stageKind: 'scroll-both',
            recognizers: [{ kind: 'pan', direction: 'horizontal', threshold: 8 }],
        });
        expect(hSetup.touchAction).toContain('pan-y');
        await harness.call('resetScroll', { scrollTop: 300, scrollLeft: 300 });

        await dispatchTrace(hSetup.rect, buildDragTrace({
            from: [150, 220],
            to: [150, 60],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 250,
        }));
        const afterVert = await harness.call('waitScrollIdle', { timeoutMs: 3000 });
        await sleep(250);
        let res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(afterVert.scrollTop).toBeGreaterThan(315);
        expect(res.events.filter((e) => e.type === 'panstart')).toHaveLength(0);
        // iOS UIScrollView takeover emits pointercancel; verify raw pointer stream observed cancellation
        expect(res.rawTrace.some((e) => e.type === 'pointercancel')).toBe(true);

        // Clean recovery + blocked X scroll axis during pure horizontal drag
        const leftBeforePure = afterVert.scrollLeft;
        await harness.call('clearEvents', {});
        await dispatchTrace(hSetup.rect, buildDragTrace({
            from: [60, 140],
            to: [240, 140],
            steps: 8,
            stepMs: 20,
        }), { settleMs: 60 });
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'panstart' && e.direction === 'right')).toBe(true);
        expect(res.events.some((e) => e.type === 'panend')).toBe(true);
        expect(Math.abs(res.scrollLeft - leftBeforePure)).toBeLessThanOrEqual(2);

        // Slight diagonal horizontal drag (~7deg vertical drift): X scroll must remain blocked.
        // Note: WebKit's WKContentViewInteraction checks `touchActions == PanY` (exact equality without `pinch-zoom`),
        // so iOS Safari's UIScrollView may steal vertical scroll at ~3px vertical drift and emit a zeroed (0, 0)
        // `pointercancel`. Verify Pan closes cleanly and preserves last real coordinates instead of jumping to (0, 0).
        const leftBeforeDiag = res.scrollLeft;
        await harness.call('clearEvents', {});
        await dispatchTrace(hSetup.rect, buildDragTrace({
            from: [60, 130],
            to: [240, 152],
            steps: 8,
            stepMs: 20,
        }), { settleMs: 60 });
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'panstart' && e.direction === 'right')).toBe(true);
        const diagEnd = res.events.find((e) => e.type === 'panend' || e.type === 'pancancel');
        expect(diagEnd).toBeDefined();
        expect(diagEnd!.center.x).toBeGreaterThan(20);
        expect(diagEnd!.center.y).toBeGreaterThan(20);
        expect(diagEnd!.deltaX).toBeGreaterThan(0);
        expect(Math.abs(res.scrollLeft - leftBeforeDiag)).toBeLessThanOrEqual(2);

        // 2. 2D scroll-both with vertical Pan (`pan-x*`): horizontal scrolls X, vertical pans without scrolling Y
        const vSetup = await harness.call('setupStage', {
            label: 'scroll-both-pan-x',
            stageKind: 'scroll-both',
            recognizers: [{ kind: 'pan', direction: 'vertical', threshold: 8 }],
        });
        expect(vSetup.touchAction).toContain('pan-x');
        await harness.call('resetScroll', { scrollTop: 300, scrollLeft: 300 });

        await dispatchTrace(vSetup.rect, buildDragTrace({
            from: [240, 140],
            to: [60, 140],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 250,
        }));
        const afterHoriz = await harness.call('waitScrollIdle', { timeoutMs: 3000 });
        await sleep(250);
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(afterHoriz.scrollLeft).toBeGreaterThan(315);
        expect(res.events.filter((e) => e.type === 'panstart')).toHaveLength(0);

        const topBeforeVert = afterHoriz.scrollTop;
        await harness.call('clearEvents', {});
        await dispatchTrace(vSetup.rect, buildDragTrace({
            from: [150, 50],
            to: [150, 225],
            steps: 8,
            stepMs: 20,
        }), { settleMs: 60 });
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'panstart' && e.direction === 'down')).toBe(true);
        expect(res.events.some((e) => e.type === 'panend')).toBe(true);
        expect(Math.abs(res.scrollTop - topBeforeVert)).toBeLessThanOrEqual(2);
    });

    it('handles attaching Manager directly to the outer scroll container for Pan and QuickScale', async () => {
        // 1. Horizontal Pan attached directly on the overflow-y: auto scroller
        const panSetup = await harness.call('setupStage', {
            label: 'outer-scroller-pan',
            stageKind: 'scroll-y',
            attachTo: 'scroller',
            recognizers: [{ kind: 'pan', direction: 'horizontal' }],
        });
        expect(panSetup.touchAction).toContain('pan-y');
        await harness.call('resetScroll', { scrollTop: 300 });

        await dispatchTrace(panSetup.rect, buildDragTrace({
            from: [150, 210],
            to: [150, 60],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 250,
        }));
        const afterScroll = await harness.call('waitScrollIdle', { timeoutMs: 3000 });
        await sleep(250);
        let res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(afterScroll.scrollTop).toBeGreaterThan(315);
        expect(res.events.filter((e) => e.type === 'panstart')).toHaveLength(0);

        await harness.call('clearEvents', {});
        await dispatchTrace(panSetup.rect, buildDragTrace({
            from: [60, 140],
            to: [240, 140],
            steps: 8,
            stepMs: 20,
        }), { settleMs: 50 });
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'panstart' && e.direction === 'right')).toBe(true);
        expect(res.events.some((e) => e.type === 'panend')).toBe(true);

        // 2. QuickScale attached directly on the overflow-y: auto scroller
        const qsSetup = await harness.call('setupStage', {
            label: 'outer-scroller-quickscale',
            stageKind: 'scroll-y',
            attachTo: 'scroller',
            recognizers: [{ kind: 'quickscale', interval: IOS_INTER_SEGMENT_INTERVAL }],
        });
        expect(qsSetup.touchAction).toBe('manipulation');
        await harness.call('resetScroll', { scrollTop: 300 });

        await dispatchTrace(qsSetup.rect, buildQuickScaleTrace({
            at: [150, 55],
            deltaY: 170,
            gapMs: 85,
            steps: 8,
            stepMs: 20,
        }), { settleMs: 60 });
        res = await collectEvents(600);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'quickscalestart')).toBe(true);
        expect(res.events.find((e) => e.type === 'quickscaleend')?.scale).toBeGreaterThan(1.4);
        expect(Math.abs(res.scrollTop - 300)).toBeLessThanOrEqual(2);
        expect(res.touchAction).toBe('manipulation');

        await dispatchTrace(qsSetup.rect, buildDragTrace({
            from: [150, 220],
            to: [150, 60],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 250,
        }));
        const afterQsScroll = await harness.call('waitScrollIdle', { timeoutMs: 3000 });
        expect(afterQsScroll.scrollTop).toBeGreaterThan(315);
    });

    it('flushes iOS WebKit EventRegion silently when QuickScale priming tap times out with zero DOM mutations', async () => {
        const silentInterval = 1200;
        const setup = await harness.call('setupStage', {
            label: 'quickscale-silent-timeout',
            stageKind: 'scroll-y',
            silentStatus: true,
            recognizers: [{ kind: 'quickscale', interval: silentInterval }],
        });
        expect(setup.touchAction).toBe('manipulation');
        await harness.call('resetScroll', { scrollTop: 300 });

        // Prime QuickScale (manipulation -> none), then let the interval expire with ZERO DOM writes
        await dispatchTrace(setup.rect, buildTapTrace(150, 140, 30));
        await sleep(silentInterval + 350);

        // Immediately drag vertically without calling clearEvents/setStatus first
        await dispatchTrace(setup.rect, buildDragTrace({
            from: [150, 220],
            to: [150, 60],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 250,
        }));
        const afterTimeoutScroll = await harness.call('waitScrollIdle', { timeoutMs: 3000 });
        const res = await collectEvents(400);
        expect(res.violations).toEqual([]);
        expect(res.touchAction).toBe('manipulation');
        expect(res.events.some((e) => e.type === 'quickscalestart')).toBe(false);
        expect(afterTimeoutScroll.scrollTop).toBeGreaterThan(315);
    });

    it('recognizes real iOS doubletap on touch-action: manipulation (Pan/Swipe disabled) without triggering native zoom', async () => {
        // Note: Xcode 26 XCTest drops secondary XCPointerEventPath touches at offset > 0 inside a single
        // event record (affecting both `mobile: doubleTap` and single-call W3C double-tap), so multi-tap
        // uses segmented dispatch here; sub-300ms real touch doubletap is covered by Chromium CDP + Playwright.
        const setup = await harness.call('setupStage', {
            label: 'manipulation-doubletap-no-zoom',
            stageKind: 'box',
            useHammerPreset: true,
            tapRequireDoubleTapFailure: true,
            presetOverrides: {
                pan: { enable: false },
                swipe: { enable: false },
                tap: { interval: IOS_INTER_SEGMENT_INTERVAL },
                doubletap: { interval: IOS_INTER_SEGMENT_INTERVAL },
            },
        });
        expect(setup.touchAction).toBe('manipulation');
        const { rect } = setup;
        const cx = Math.round(rect.width / 2);
        const cy = Math.round(rect.height / 2);

        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildDoubleTapTrace(cx, cy, 80), { settleMs: 80 });
        const res = await collectEvents(IOS_INTER_SEGMENT_INTERVAL + 500);
        expect(res.violations).toEqual([]);
        expect(res.events.filter((e) => e.type === 'doubletap')).toHaveLength(1);
        expect(res.events.find((e) => e.type === 'doubletap')?.tapCount).toBe(2);
        expect(res.events.find((e) => e.type === 'doubletap')?.isTrusted).toBe(true);
        expect(res.events.filter((e) => e.type === 'tap')).toHaveLength(0);
        expect(res.viewportScale).toBe(1);
    });

    it('recognizes real iOS touch gestures across open/closed Shadow DOM, SVG, nested managers, and CSS-transformed targets', async () => {
        for (const variant of ['shadow-open', 'shadow-closed', 'svg', 'transformed'] as const) {
            const setup = await harness.call('setupStage', {
                label: `dom-${variant}`,
                stageKind: 'box',
                domVariant: variant,
                recognizers: [
                    { kind: 'pan', direction: 'horizontal', threshold: 8 },
                    { kind: 'tap' },
                ],
            });
            const { rect } = setup;
            const cx = Math.round(rect.width / 2);
            const cy = Math.round(rect.height / 2);

            await dispatchTrace(rect, buildTapTrace(cx, cy, 30), { settleMs: 40 });
            let res = await collectEvents(300);
            expect(res.violations).toEqual([]);
            expect(res.events.filter((e) => e.type === 'tap')).toHaveLength(1);

            await harness.call('clearEvents', {});
            const span = Math.round(rect.width * 0.3);
            await dispatchTrace(rect, buildDragTrace({
                from: [cx - span, cy],
                to: [cx + span, cy],
                steps: 6,
                stepMs: 20,
            }), { settleMs: 50 });
            res = await collectEvents(300);
            expect(res.violations).toEqual([]);
            expect(res.events.some((e) => e.type === 'panstart' && e.direction === 'right')).toBe(true);
            expect(res.events.find((e) => e.type === 'panend')?.deltaX).toBeGreaterThan(50);
        }

        // Nested parent (Pan horizontal) + child (Tap)
        const nestedSetup = await harness.call('setupStage', {
            label: 'dom-nested',
            stageKind: 'box',
            domVariant: 'nested',
            recognizers: [{ kind: 'pan', direction: 'horizontal', threshold: 8 }],
        });
        const { rect } = nestedSetup;
        const cx = Math.round(rect.width / 2);
        const cy = Math.round(rect.height / 2);

        await dispatchTrace(rect, buildTapTrace(cx, cy, 30), { settleMs: 40 });
        let res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.childEvents).toEqual(['tap']);
        expect(res.events).toHaveLength(0);

        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildDragTrace({
            from: [cx - 60, cy],
            to: [cx + 60, cy],
            steps: 6,
            stepMs: 20,
        }), { settleMs: 50 });
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.childEvents).toEqual([]);
        expect(res.events.some((e) => e.type === 'panstart' && e.direction === 'right')).toBe(true);
        expect(res.events.some((e) => e.type === 'panend')).toBe(true);
    });

    it('fuzzes randomized real iOS Safari touch gestures across all 7 recognizers and chaotic multi-touch traces', async () => {
        const arbScenario = fc.oneof(
            arbTapIntent({ pointerTypes: ['touch'], maxPointers: 3, maxTaps: 2, time: 240, interval: IOS_INTER_SEGMENT_INTERVAL })
                .map((intent) => ({ kind: 'tap' as const, intent })),
            arbPressIntent({ pointerTypes: ['touch'], time: 180, allowBlur: false, allowSyncZeroTime: true })
                .filter((i) => i.outcome !== 'presscancel' || !i.actions.some((a) => a.kind === 'cancel' || (a.kind === 'down' && a.id > 1)))
                .map((intent) => ({ kind: 'press' as const, intent })),
            arbPanIntent({ pointerTypes: ['touch'], stepMsRange: [16, 22], pauseBeforeUpMs: 0 })
                .map((intent) => ({ kind: 'pan' as const, intent })),
            arbSwipeIntent({ pointerTypes: ['touch'], allowTooFast: false, stepMsRange: [24, 30] })
                .map((intent) => ({ kind: 'swipe' as const, intent })),
            arbPinchIntent({ stepMs: 20 })
                .map((intent) => ({ kind: 'pinch' as const, intent })),
            arbRotateIntent({ stepMs: 20, maxSweep: 180 })
                .map((intent) => ({ kind: 'rotate' as const, intent })),
            arbQuickScaleIntent({ pointerTypes: ['touch'], interval: IOS_INTER_SEGMENT_INTERVAL, stepMs: 20 })
                .map((intent) => ({ kind: 'quickscale' as const, intent })),
        );

        await fc.assert(
            fc.asyncProperty(arbScenario, async (scenario) => {
                let stage: Awaited<ReturnType<HarnessServer['call']>> & { rect: ElementRect };
                if (scenario.kind === 'tap') {
                    stage = await harness.call('setupStage', {
                        label: `fuzz-tap-${scenario.intent.taps}x${scenario.intent.pointers}`,
                        stageKind: 'box',
                        recognizers: [{
                            kind: 'tap',
                            event: 'tap',
                            taps: scenario.intent.taps,
                            pointers: scenario.intent.pointers,
                            time: 240,
                            interval: IOS_INTER_SEGMENT_INTERVAL,
                        }],
                    });
                } else if (scenario.kind === 'press') {
                    stage = await harness.call('setupStage', {
                        label: `fuzz-press-${scenario.intent.outcome}`,
                        stageKind: 'box',
                        recognizers: [{ kind: 'press', time: scenario.intent.time }],
                    });
                } else if (scenario.kind === 'pan') {
                    stage = await harness.call('setupStage', {
                        label: `fuzz-pan-${scenario.intent.direction}`,
                        stageKind: 'box',
                        recognizers: [{ kind: 'pan', direction: scenario.intent.allowedDirection }],
                    });
                } else if (scenario.kind === 'swipe') {
                    stage = await harness.call('setupStage', {
                        label: `fuzz-swipe-${scenario.intent.reason}`,
                        stageKind: 'box',
                        recognizers: [{ kind: 'swipe', direction: scenario.intent.allowedDirection }],
                    });
                } else if (scenario.kind === 'pinch') {
                    stage = await harness.call('setupStage', {
                        label: 'fuzz-pinch',
                        stageKind: 'box',
                        recognizers: [{ kind: 'pinch', threshold: 0.08 }],
                    });
                } else if (scenario.kind === 'rotate') {
                    stage = await harness.call('setupStage', {
                        label: 'fuzz-rotate',
                        stageKind: 'box',
                        recognizers: [{ kind: 'rotate', threshold: 5 }],
                    });
                } else {
                    stage = await harness.call('setupStage', {
                        label: `fuzz-quickscale-${scenario.intent.reason}`,
                        stageKind: 'box',
                        useHammerPreset: true,
                        tapRequireDoubleTapFailure: true,
                        presetOverrides: {
                            quickscale: { enable: true, sensitivity: scenario.intent.sensitivity, interval: IOS_INTER_SEGMENT_INTERVAL },
                            tap: { interval: IOS_INTER_SEGMENT_INTERVAL },
                            doubletap: { interval: IOS_INTER_SEGMENT_INTERVAL },
                            pan: { direction: 'all' },
                        },
                    });
                }

                await dispatchTrace(stage.rect, scenario.intent.actions, { minMoveDurationMs: 12, settleMs: 40 });
                const res = await collectEvents(scenario.kind === 'quickscale' ? IOS_INTER_SEGMENT_INTERVAL + 500 : 420);
                expect(res.violations).toEqual([]);

                const ofType = (t: string) => res.events.filter((e) => e.type === t);
                switch (scenario.kind) {
                    case 'tap':
                        if (scenario.intent.positive) {
                            expect(ofType('tap')).toHaveLength(1);
                            expect(ofType('tap')[0].tapCount).toBe(scenario.intent.taps);
                        } else {
                            expect(ofType('tap')).toHaveLength(0);
                        }
                        break;
                    case 'press':
                        if (scenario.intent.outcome === 'pressup') {
                            expect(ofType('press')).toHaveLength(1);
                            expect(ofType('pressup')).toHaveLength(1);
                            expect(ofType('presscancel')).toHaveLength(0);
                        } else if (scenario.intent.outcome === 'presscancel') {
                            expect(ofType('press')).toHaveLength(1);
                            expect(ofType('presscancel')).toHaveLength(1);
                            expect(ofType('pressup')).toHaveLength(0);
                        } else {
                            expect(ofType('press')).toHaveLength(0);
                        }
                        break;
                    case 'pan':
                        if (scenario.intent.positive) {
                            expect(ofType('panstart')).toHaveLength(1);
                            expect(ofType('panend')).toHaveLength(1);
                            expect(ofType('panstart')[0].direction).toBe(scenario.intent.direction);
                        } else {
                            expect(ofType('panstart')).toHaveLength(0);
                        }
                        break;
                    case 'swipe':
                        if (scenario.intent.positive) {
                            expect(ofType('swipe')).toHaveLength(1);
                            expect(ofType('swipe')[0].direction).toBe(scenario.intent.direction);
                        } else {
                            expect(ofType('swipe')).toHaveLength(0);
                        }
                        break;
                    case 'pinch':
                        if (scenario.intent.positive) {
                            expect(ofType('pinchstart')).toHaveLength(1);
                            expect(ofType('pinchend')).toHaveLength(1);
                            expect(Math.abs((ofType('pinchend')[0].scale ?? 0) - scenario.intent.expectedScale)).toBeLessThan(0.35);
                        } else {
                            expect(ofType('pinchstart')).toHaveLength(0);
                        }
                        break;
                    case 'rotate':
                        if (scenario.intent.positive) {
                            expect(ofType('rotatestart')).toHaveLength(1);
                            expect(ofType('rotateend')).toHaveLength(1);
                            expect(Math.abs((ofType('rotateend')[0].rotation ?? 0) - scenario.intent.expectedDegrees)).toBeLessThan(18);
                        } else {
                            expect(ofType('rotatestart')).toHaveLength(0);
                        }
                        break;
                    case 'quickscale':
                        if (scenario.intent.positive) {
                            expect(ofType('quickscalestart')).toHaveLength(1);
                            expect(ofType('quickscaleend')).toHaveLength(1);
                            expect(ofType('panstart')).toHaveLength(0);
                            expect(ofType('doubletap')).toHaveLength(0);
                        } else if (scenario.intent.reason === 'second_finger_cancel') {
                            if (ofType('quickscalestart').length > 0) {
                                expect(ofType('quickscalecancel')).toHaveLength(1);
                            }
                        } else {
                            expect(ofType('quickscalestart')).toHaveLength(0);
                        }
                        break;
                }
            }),
            { numRuns: FUZZ_RUNS, endOnFailure: true },
        );

        // Chaotic 1-3 finger real iOS multi-touch traces + sentinel recovery
        const chaosSetup = await harness.call('setupStage', {
            label: 'fuzz-chaos-ios',
            stageKind: 'box',
            useHammerPreset: true,
            tapRequireDoubleTapFailure: true,
            presetOverrides: {
                pinch: { enable: true, pointers: 0 },
                rotate: { enable: true, pointers: 0 },
                quickscale: { enable: true, interval: 140, time: 180 },
                tap: { interval: 140, time: 180 },
                doubletap: { interval: 140, time: 180 },
                press: { time: 120 },
                pan: { direction: 'all' },
                swipe: { direction: 'all' },
            },
        });

        await fc.assert(
            fc.asyncProperty(
                arbChaoticTrace({
                    maxPointers: 3,
                    minSteps: 5,
                    maxSteps: 14,
                    pointerTypes: ['touch'],
                    allowMalformed: false,
                    maxWaitMs: 25,
                    width: Math.floor(chaosSetup.rect.width - 20),
                    height: Math.floor(chaosSetup.rect.height - 20),
                }),
                async (actions) => {
                    await harness.call('clearEvents', {});
                    await dispatchTrace(chaosSetup.rect, actions, { minMoveDurationMs: 12, settleMs: 30 });
                    const res = await collectEvents(300);
                    expect(res.violations).toEqual([]);
                },
            ),
            { numRuns: CHAOTIC_RUNS, endOnFailure: true },
        );

        // Sentinel recovery: single tap + horizontal pan still work cleanly after chaotic multi-touch
        await harness.call('clearEvents', {});
        await dispatchTrace(chaosSetup.rect, buildTapTrace(140, 140, 30), { settleMs: 200 });
        await dispatchTrace(chaosSetup.rect, buildDragTrace({
            from: [55, 140],
            to: [230, 140],
            steps: 6,
            stepMs: 20,
            holdBeforeEndMs: 50,
        }), { settleMs: 40 });
        const sentinel = await collectEvents(300);
        expect(sentinel.violations).toEqual([]);
        expect(sentinel.events.some((e) => e.type === 'tap')).toBe(true);
        expect(sentinel.events.some((e) => e.type === 'panstart')).toBe(true);
        expect(sentinel.events.some((e) => e.type === 'panend')).toBe(true);
        expect(harness.browserErrors).toEqual([]);
    }, 300_000);

    it('preserves root-document page scroll (window.scrollY) for horizontal Pan and dynamically toggled QuickScale', async () => {
        // 1. Horizontal Pan on a root-document scrolling page
        const panSetup = await harness.call('setupStage', {
            label: 'page-scroll-pan',
            stageKind: 'page-scroll',
            recognizers: [{ kind: 'pan', direction: 'horizontal', threshold: 8 }],
        });
        expect(panSetup.touchAction).toContain('pan-y');
        const panReset = await harness.call('resetScroll', { scrollTop: 400 });

        await dispatchTrace(panReset.rect, buildDragTrace({
            from: [150, 220],
            to: [150, 60],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 250,
        }));
        const afterPageScroll = await harness.call('waitScrollIdle', { timeoutMs: 3000 });
        await sleep(250);
        let res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(afterPageScroll.scrollTop).toBeGreaterThan(panReset.scrollTop + 15);
        expect(res.events.filter((e) => e.type === 'panstart')).toHaveLength(0);

        await harness.call('clearEvents', {});
        await dispatchTrace(panReset.rect, buildDragTrace({
            from: [60, 140],
            to: [240, 140],
            steps: 8,
            stepMs: 20,
        }), { settleMs: 60 });
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'panstart' && e.direction === 'right')).toBe(true);
        expect(res.events.some((e) => e.type === 'panend')).toBe(true);

        // 2. QuickScale on a root-document scrolling page
        const qsSetup = await harness.call('setupStage', {
            label: 'page-scroll-quickscale',
            stageKind: 'page-scroll',
            recognizers: [{ kind: 'quickscale', interval: IOS_INTER_SEGMENT_INTERVAL }],
        });
        expect(qsSetup.touchAction).toBe('manipulation');
        const qsReset = await harness.call('resetScroll', { scrollTop: 400 });

        // Start comfortably below iOS Safari's top status-bar scroll-to-top tap zone
        await dispatchTrace(qsReset.rect, buildQuickScaleTrace({
            at: [150, 100],
            deltaY: 145,
            gapMs: 85,
            steps: 8,
            stepMs: 20,
        }), { settleMs: 60 });
        res = await collectEvents(600);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'quickscalestart')).toBe(true);
        expect(res.events.find((e) => e.type === 'quickscaleend')?.scale).toBeGreaterThan(1.4);
        expect(Math.abs(res.scrollTop - qsReset.scrollTop)).toBeLessThanOrEqual(2);
        expect(res.touchAction).toBe('manipulation');

        await dispatchTrace(qsReset.rect, buildDragTrace({
            from: [150, 220],
            to: [150, 60],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 250,
        }));
        const afterQsPageScroll = await harness.call('waitScrollIdle', { timeoutMs: 3000 });
        expect(afterQsPageScroll.scrollTop).toBeGreaterThan(qsReset.scrollTop + 15);
    });

    it('allows native 2-finger iOS Safari pinch-zoom on manipulation and pan-y pinch-zoom surfaces', async () => {
        const env = await harness.call('ping', {});
        const setup = await harness.call('setupStage', {
            label: 'native-pinch-zoom',
            stageKind: 'box',
            allowPinchZoom: true,
            recognizers: env.supportsPanYPinchZoom
                ? [{ kind: 'pan', direction: 'horizontal' }]
                : [{ kind: 'tap' }],
        });
        const expected = env.supportsPanYPinchZoom ? 'pan-y pinch-zoom' : 'manipulation';
        expect(setup.touchAction).toBe(expected);

        const cx = Math.round(setup.rect.width / 2);
        const cy = Math.round(setup.rect.height / 2);
        await dispatchTrace(setup.rect, buildPinchTrace({
            center: [cx, cy],
            fromRadius: 30,
            toRadius: 125,
            steps: 10,
            stepMs: 22,
        }), { settleMs: 250 });
        const res = await collectEvents(400);
        expect(res.violations).toEqual([]);
        expect(res.viewportScale).toBeGreaterThan(1.05);
        expect(harness.browserErrors).toEqual([]);
    });
});
