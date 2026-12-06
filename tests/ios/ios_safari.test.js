import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import fc from 'fast-check';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
    arbChaoticTrace,
    arbPanIntent,
    arbPinchIntent,
    arbPressIntent,
    arbQuickScaleIntent,
    arbRotateIntent,
    arbSwipeIntent,
    arbTapIntent,
} from '../fuzz/generators.js';
import { HarnessServer } from './harness_server.js';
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
} from './w3c_actions.js';
import { waitForWebDriverReady, WebDriverClient } from './webdriver_client.js';

const execFileAsync = promisify(execFile);

const WEBDRIVER_URL = process.env.IOS_WEBDRIVER_URL || 'http://127.0.0.1:4723';
const SIMULATOR_UDID = process.env.IOS_UDID || '';
const ARTIFACT_DIR = process.env.IOS_ARTIFACT_DIR || '';
function parsePositiveIntEnv(name, fallback) {
    const raw = process.env[name];
    if (raw === undefined || raw.trim() === '') {
        return fallback;
    }
    if (!/^[1-9]\d*$/.test(raw.trim())) {
        throw new Error(`Invalid ${name}="${raw}". Expected a positive integer.`);
    }
    return Number(raw.trim());
}
const FUZZ_RUNS = parsePositiveIntEnv('IOS_FUZZ_RUNS', 12);
const CHAOTIC_RUNS = parsePositiveIntEnv('IOS_CHAOTIC_RUNS', 6);
const FUZZ_SEED = (() => {
    const raw = process.env.FUZZ_SEED;
    if (raw === undefined || raw.trim() === '') {
        return null;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
        throw new Error(`Invalid FUZZ_SEED="${raw}". Expected a finite integer.`);
    }
    return Math.trunc(parsed);
})();
/**
 * Separate XCUITest `POST /actions` segments incur ~600–950ms IPC round-trip on CI macOS runners.
 * Multi-segment touch sequences (double-tap) use an expanded interval so real iOS IPC gaps stay
 * cleanly inside the recognition window while explicit negative timeout gaps still exceed it.
 */
const IOS_INTER_SEGMENT_INTERVAL = 5000;

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function openUrlInSafari(wd, url, preferDeepLink = false) {
    if (SIMULATOR_UDID && !process.env.IOS_USE_DEEPLINK && !preferDeepLink) {
        await execFileAsync('xcrun', ['simctl', 'openurl', SIMULATOR_UDID, url], { timeout: 30_000 });
        return;
    }
    await wd.executeScript('mobile: deepLink', [{ url, bundleId: 'com.apple.mobilesafari' }]);
}

describe('Real iOS Safari Multi-Touch, Native Scroll & Fuzz Suite (Appium XCUITest)', () => {
    let harness;
    let wd;
    let viewportTransform;
    let lastCollect = null;

    async function collectEvents(waitQuiescentMs = 350) {
        const res = await harness.call('collect', { waitQuiescentMs });
        lastCollect = res;
        return res;
    }

    async function dispatchTrace(rect, trace, opts) {
        const segments = compileToW3cTouchSegments(trace, rect, viewportTransform, {
            minMoveDurationMs: opts?.minMoveDurationMs ?? 12,
            minTapHoldMs: opts?.minTapHoldMs ?? 25,
            coalesceMultiTouchDownMs: 25,
            coalesceMultiTouchUpMs: 10,
        });
        for (let idx = 0; idx < segments.length; idx++) {
            const seg = segments[idx];
            if (seg.delayBeforeMs > 0) {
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

    async function saveFailureScreenshot(name) {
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

        const capabilities = {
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

        const navStart = Date.now();
        for (let attempt = 1; attempt <= 3; attempt++) {
            const targetUrl = attempt === 1 ? harness.url : `${harness.url}?attempt=${attempt}`;
            console.info(`[ios-safari] Opening harness ${targetUrl} in Mobile Safari (attempt ${attempt}/3)...`);
            const navPromise = openUrlInSafari(wd, targetUrl, attempt === 3).catch((err) => {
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

        const winRect = await wd.getWindowRect();
        const tap1Screen = { x: Math.round(winRect.width * 0.3), y: Math.round(winRect.height * 0.25) };
        const tap2Screen = { x: Math.round(winRect.width * 0.7), y: Math.round(winRect.height * 0.52) };

        const sendScreenTap = async (pt) => {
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

        // Dismiss any first-run iOS Safari tip popover
        await sendScreenTap({ x: Math.round(winRect.width * 0.5), y: Math.round(winRect.height * 0.22) });
        await sleep(350);

        const calibrateTap = async (label, pt) => {
            for (let attempt = 1; attempt <= 3; attempt++) {
                await harness.call('startCalibration', { label: `${label} (#${attempt})` });
                const hitPromise = harness.call('readCalibration', { timeoutMs: 5_000 });
                // Prevent unhandledRejection if sendScreenTap() throws before hitPromise is awaited.
                hitPromise.catch(() => {});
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
            `  transform=origin(${viewportTransform.originX.toFixed(1)}, ${viewportTransform.originY.toFixed(1)}) scale(${viewportTransform.scaleX.toFixed(3)}, ${viewportTransform.scaleY.toFixed(3)})`,
        );
    }, 480_000);

    afterEach(async (ctx) => {
        if (ctx.task.result?.state === 'fail') {
            if (lastCollect) {
                console.error(
                    `[ios-safari] FAILURE DIAG (${ctx.task.name}):\n` +
                    `  events=${JSON.stringify(lastCollect.events)}\n` +
                    `  states=${JSON.stringify(lastCollect.states)} touchAction=${lastCollect.touchAction} scroll=(${lastCollect.scrollLeft},${lastCollect.scrollTop}) vvScale=${lastCollect.viewportScale}\n` +
                    `  rawTrace=${JSON.stringify(lastCollect.rawTrace)}`,
                );
            }
            await saveFailureScreenshot(ctx.task.name);
        }
        lastCollect = null;
        if (harness && harness.browserErrors.length > 0) {
            const errs = harness.browserErrors.splice(0, harness.browserErrors.length);
            expect(errs, `Uncaught Safari browser errors during "${ctx.task.name}"`).toEqual([]);
        }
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

    it('verifies real iOS Mobile Safari environment, touch-action, and -webkit CSS protection restoration', async () => {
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

        expect(setup.touchAction).toContain('pan-y');
        expect(setup.inlineStyles['-webkit-touch-callout']).toBe('none');

        const destroyed = await harness.call('destroyStage', {});
        expect(destroyed.touchAction).toBe('');
        expect(destroyed.inlineStyles['-webkit-touch-callout']).toBe('default');
        expect(destroyed.inlineStyles['-webkit-user-select']).toBe('text');
    });

    it('recognizes real iOS touch tap and doubletap (suppressing single tap and QuickScale)', async () => {
        const setup = await harness.call('setupStage', {
            label: 'tap-doubletap',
            stageKind: 'box',
            useHammerPreset: true,
            tapRequireDoubleTapFailure: true,
            presetOverrides: {
                quickscale: { enable: true, interval: IOS_INTER_SEGMENT_INTERVAL },
                tap: { interval: IOS_INTER_SEGMENT_INTERVAL },
                doubletap: { interval: IOS_INTER_SEGMENT_INTERVAL },
            },
        });
        const { rect } = setup;
        const cx = Math.round(rect.width / 2);
        const cy = Math.round(rect.height / 2);

        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildTapTrace(cx, cy, 35), { settleMs: 60 });
        let res = await collectEvents(IOS_INTER_SEGMENT_INTERVAL + 600);
        expect(res.violations).toEqual([]);
        expect(res.events.filter((e) => e.type === 'tap')).toHaveLength(1);
        expect(res.events.find((e) => e.type === 'tap')?.tapCount).toBe(1);
        expect(res.events.find((e) => e.type === 'tap')?.isTrusted).toBe(true);
        expect(res.events.some((e) => e.type === 'quickscalestart')).toBe(false);

        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildDoubleTapTrace(cx, cy, 80), { settleMs: 60 });
        res = await collectEvents(IOS_INTER_SEGMENT_INTERVAL + 600);
        expect(res.violations).toEqual([]);
        expect(res.events.filter((e) => e.type === 'doubletap')).toHaveLength(1);
        expect(res.events.find((e) => e.type === 'doubletap')?.tapCount).toBe(2);
        expect(res.events.filter((e) => e.type === 'tap')).toHaveLength(0);
        expect(res.events.some((e) => e.type === 'quickscalestart')).toBe(false);
    });

    it('recognizes real iOS touch press/pressup and drag-away cancel without native callout interruption', async () => {
        const setup = await harness.call('setupStage', {
            label: 'press-lifecycle',
            stageKind: 'box',
            useHammerPreset: true,
        });
        const { rect } = setup;
        const cx = Math.round(rect.width / 2);
        const cy = Math.round(rect.height / 2);

        await harness.call('clearEvents', {});
        await dispatchTrace(rect, buildTapTrace(cx, cy, 340), { settleMs: 60 });
        let res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'press' && e.isTrusted)).toBe(true);
        expect(res.events.some((e) => e.type === 'pressup' && e.isFinal)).toBe(true);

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
        expect(res.events.some((e) => e.type === 'pinchstart')).toBe(true);
        expect(res.events.find((e) => e.type === 'pinchend')?.scale).toBeGreaterThan(1.4);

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

    it('preserves real iOS Safari native scroll for both pan-y (horizontal Pan) and pan-x (vertical Pan)', async () => {
        const ySetup = await harness.call('setupStage', {
            label: 'scroll-y-pan-h',
            stageKind: 'scroll-y',
            recognizers: [{ kind: 'pan', direction: 'horizontal', threshold: 10 }],
        });
        expect(ySetup.touchAction).toContain('pan-y');
        await harness.call('resetScroll', { scrollTop: 300 });
        await harness.call('clearEvents', {});

        await dispatchTrace(ySetup.rect, buildDragTrace({
            from: [150, 210],
            to: [150, 60],
            steps: 6,
            stepMs: 18,
            holdBeforeEndMs: 60,
        }), { settleMs: 80 });
        await harness.call('waitScrollIdle', {});
        let res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.scrollTop).toBeGreaterThan(320);

        await harness.call('clearEvents', {});
        await dispatchTrace(ySetup.rect, buildDragTrace({
            from: [55, 130],
            to: [240, 130],
            steps: 6,
            stepMs: 20,
        }), { settleMs: 50 });
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'panstart' && e.direction === 'right')).toBe(true);

        const xSetup = await harness.call('setupStage', {
            label: 'scroll-x-pan-v',
            stageKind: 'scroll-x',
            recognizers: [{ kind: 'pan', direction: 'vertical', threshold: 10 }],
        });
        expect(xSetup.touchAction).toContain('pan-x');
        await harness.call('resetScroll', { scrollLeft: 300 });
        await harness.call('clearEvents', {});

        await dispatchTrace(xSetup.rect, buildDragTrace({
            from: [230, 130],
            to: [60, 130],
            steps: 6,
            stepMs: 18,
            holdBeforeEndMs: 60,
        }), { settleMs: 80 });
        await harness.call('waitScrollIdle', {});
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.scrollLeft).toBeGreaterThan(320);

        await harness.call('clearEvents', {});
        await dispatchTrace(xSetup.rect, buildDragTrace({
            from: [150, 50],
            to: [150, 220],
            steps: 6,
            stepMs: 20,
        }), { settleMs: 50 });
        res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.events.some((e) => e.type === 'panstart' && e.direction === 'down')).toBe(true);
    });

    it('recognizes real iOS touch gestures across open/closed Shadow DOM, SVG, nested managers, and CSS-transformed targets', async () => {
        for (const variant of ['shadow-open', 'shadow-closed', 'svg', 'transformed']) {
            const setup = await harness.call('setupStage', {
                label: `dom-${variant}`,
                stageKind: 'box',
                domVariant: variant,
                recognizers: [{ kind: 'tap' }, { kind: 'pan', direction: 'horizontal', threshold: 10 }],
            });
            const cx = Math.round(setup.rect.width / 2);
            const cy = Math.round(setup.rect.height / 2);

            await dispatchTrace(setup.rect, buildTapTrace(cx, cy, 35), { settleMs: 50 });
            let res = await collectEvents(300);
            expect(res.violations).toEqual([]);
            expect(res.events.filter((e) => e.type === 'tap')).toHaveLength(1);

            await harness.call('clearEvents', {});
            await dispatchTrace(setup.rect, buildDragTrace({
                from: [35, cy],
                to: [setup.rect.width - 35, cy],
                steps: 6,
                stepMs: 20,
            }), { settleMs: 50 });
            res = await collectEvents(300);
            expect(res.violations).toEqual([]);
            expect(res.events.some((e) => e.type === 'panstart')).toBe(true);
            expect(res.events.some((e) => e.type === 'panend')).toBe(true);
        }

        const nested = await harness.call('setupStage', {
            label: 'dom-nested',
            stageKind: 'box',
            domVariant: 'nested',
            recognizers: [{ kind: 'pan', direction: 'horizontal', threshold: 10 }],
        });
        const cx = Math.round(nested.rect.width / 2);
        const cy = Math.round(nested.rect.height / 2);
        await dispatchTrace(nested.rect, buildTapTrace(cx, cy, 35), { settleMs: 50 });
        const res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.childEvents).toEqual(['tap']);
        expect(res.events).toHaveLength(0);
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

    it('dynamically toggles QuickScale touch-action on real iOS Safari and flushes WebKit EventRegion silently on timeout', async () => {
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

        // 2. Tap + vertical drag dynamically toggles touch-action to block scroll and scale cleanly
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

        // 3. After release, native vertical scroll resumes
        await dispatchTrace(setup.rect, buildDragTrace({
            from: [150, 220],
            to: [150, 60],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 250,
        }));
        const resumedScroll = await harness.call('waitScrollIdle', { timeoutMs: 3000 });
        expect(resumedScroll.scrollTop).toBeGreaterThan(scrollBefore + 15);

        // 4. Silent priming timeout (zero DOM writes) still flushes WebKit EventRegion via rAF
        const silentInterval = 1200;
        const silentSetup = await harness.call('setupStage', {
            label: 'quickscale-silent-timeout',
            stageKind: 'scroll-y',
            silentStatus: true,
            recognizers: [{ kind: 'quickscale', interval: silentInterval }],
        });
        expect(silentSetup.touchAction).toBe('manipulation');
        await harness.call('resetScroll', { scrollTop: 300 });
        await dispatchTrace(silentSetup.rect, buildTapTrace(150, 140, 30));
        await sleep(silentInterval + 350);
        await dispatchTrace(silentSetup.rect, buildDragTrace({
            from: [150, 220],
            to: [150, 60],
            steps: 8,
            stepMs: 28,
            holdBeforeEndMs: 250,
        }));
        const afterTimeoutScroll = await harness.call('waitScrollIdle', { timeoutMs: 3000 });
        res = await collectEvents(400);
        expect(res.violations).toEqual([]);
        expect(res.touchAction).toBe('manipulation');
        expect(res.events.some((e) => e.type === 'quickscalestart')).toBe(false);
        expect(afterTimeoutScroll.scrollTop).toBeGreaterThan(315);
    });

    it('preserves root-document page scroll (window.scrollY) for horizontal Pan and dynamically toggled QuickScale', async () => {
        const setup = await harness.call('setupStage', {
            label: 'page-scroll',
            stageKind: 'page-scroll',
            recognizers: [{ kind: 'pan', direction: 'horizontal', threshold: 10 }],
        });
        await harness.call('resetScroll', { scrollTop: 300 });
        await harness.call('clearEvents', {});

        await dispatchTrace(setup.rect, buildDragTrace({
            from: [150, 220],
            to: [150, 60],
            steps: 6,
            stepMs: 18,
            holdBeforeEndMs: 60,
        }), { settleMs: 100 });
        await harness.call('waitScrollIdle', {});
        let res = await collectEvents(300);
        expect(res.violations).toEqual([]);
        expect(res.scrollTop).toBeGreaterThan(320);

        const qsSetup = await harness.call('setupStage', {
            label: 'page-scroll-quickscale',
            stageKind: 'page-scroll',
            recognizers: [{ kind: 'quickscale', interval: IOS_INTER_SEGMENT_INTERVAL }],
        });
        expect(qsSetup.touchAction).toBe('manipulation');
        const qsReset = await harness.call('resetScroll', { scrollTop: 400 });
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
    });

    it('fuzzes randomized real iOS Safari touch gestures across all 7 recognizers and chaotic multi-touch traces', async () => {
        const arbScenario = fc.oneof(
            arbTapIntent({ pointerTypes: ['touch'], maxPointers: 3, maxTaps: 2, time: 240, interval: IOS_INTER_SEGMENT_INTERVAL })
                .map((intent) => ({ kind: 'tap', intent })),
            arbPressIntent({ pointerTypes: ['touch'], time: 180, allowBlur: false, allowSyncZeroTime: true })
                .filter((i) => i.outcome !== 'presscancel' || !i.actions.some((a) => a.kind === 'cancel' || (a.kind === 'down' && a.id > 1)))
                .map((intent) => ({ kind: 'press', intent })),
            arbPanIntent({ pointerTypes: ['touch'], stepMsRange: [16, 22], pauseBeforeUpMs: 0 })
                .map((intent) => ({ kind: 'pan', intent })),
            arbSwipeIntent({ pointerTypes: ['touch'], allowTooFast: false, stepMsRange: [24, 30] })
                .map((intent) => ({ kind: 'swipe', intent })),
            arbPinchIntent({ stepMs: 20 }).map((intent) => ({ kind: 'pinch', intent })),
            arbRotateIntent({ stepMs: 20, maxSweep: 180 }).map((intent) => ({ kind: 'rotate', intent })),
            arbQuickScaleIntent({ pointerTypes: ['touch'], interval: IOS_INTER_SEGMENT_INTERVAL, stepMs: 20 })
                .map((intent) => ({ kind: 'quickscale', intent })),
        );

        await fc.assert(
            fc.asyncProperty(arbScenario, async (scenario) => {
                let stage;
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
                expect(res.rawPointerCount).toBeGreaterThan(0);
                if (scenario.kind === 'pan') {
                    const starts = res.events.filter((e) => e.type === 'panstart');
                    if (scenario.intent.positive) {
                        expect(starts).toHaveLength(1);
                    } else {
                        expect(starts).toHaveLength(0);
                    }
                } else if (scenario.kind === 'pinch') {
                    const starts = res.events.filter((e) => e.type === 'pinchstart');
                    if (scenario.intent.positive) {
                        expect(starts).toHaveLength(1);
                    } else {
                        expect(starts).toHaveLength(0);
                    }
                } else if (scenario.kind === 'rotate') {
                    const starts = res.events.filter((e) => e.type === 'rotatestart');
                    if (scenario.intent.positive) {
                        expect(starts).toHaveLength(1);
                    } else {
                        expect(starts).toHaveLength(0);
                    }
                } else if (scenario.kind === 'tap' && !scenario.intent.positive) {
                    expect(res.events.filter((e) => e.type === 'tap')).toHaveLength(0);
                } else if (scenario.kind === 'swipe' && !scenario.intent.positive) {
                    expect(res.events.filter((e) => e.type === 'swipe')).toHaveLength(0);
                }
            }),
            { numRuns: FUZZ_RUNS, ...(FUZZ_SEED !== null ? { seed: FUZZ_SEED } : {}) },
        );

        const chaoticStage = await harness.call('setupStage', {
            label: 'fuzz-chaotic',
            stageKind: 'box',
            useHammerPreset: true,
            presetOverrides: {
                pan: { direction: 'all' },
                swipe: { direction: 'all' },
                pinch: { enable: true },
                rotate: { enable: true },
                quickscale: { enable: true, interval: 140, time: 180 },
            },
        });

        await fc.assert(
            fc.asyncProperty(
                arbChaoticTrace({
                    maxPointers: 3,
                    minSteps: 4,
                    maxSteps: 14,
                    pointerTypes: ['touch'],
                    maxWaitMs: 40,
                    width: Math.round(chaoticStage.rect.width - 20),
                    height: Math.round(chaoticStage.rect.height - 20),
                }),
                async (trace) => {
                    await harness.call('clearEvents', {});
                    await dispatchTrace(chaoticStage.rect, trace, { minMoveDurationMs: 12, settleMs: 40 });
                    const res = await collectEvents(420);
                    expect(res.violations).toEqual([]);

                    // Sentinel tap proves Mobile Safari & Hammer recover cleanly
                    await harness.call('clearEvents', {});
                    await dispatchTrace(
                        chaoticStage.rect,
                        buildTapTrace(Math.round(chaoticStage.rect.width / 2), Math.round(chaoticStage.rect.height / 2), 35),
                        { settleMs: 40 },
                    );
                    const sentinel = await collectEvents(420);
                    expect(sentinel.violations).toEqual([]);
                    expect(sentinel.events.some((e) => e.type === 'tap')).toBe(true);
                },
            ),
            { numRuns: CHAOTIC_RUNS, ...(FUZZ_SEED !== null ? { seed: FUZZ_SEED + 1 } : {}) },
        );
    }, 600_000);
});
