import { createServer } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { HarnessServer } from '../ios/harness_server.js';
import {
    buildDoubleTapTrace,
    buildMultiFingerTapTrace,
    buildPinchTrace,
    buildQuickScaleTrace,
    buildRotateTrace,
    compileToW3cTouchActions,
    compileToW3cTouchSegments,
    computeViewportTransform,
} from '../ios/w3c_actions.js';
import { waitForWebDriverReady, WebDriverClient } from '../ios/webdriver_client.js';

const RECT = { left: 35, top: 20, width: 320, height: 320 };
const TRANSFORM = { originX: 0, originY: 98, scaleX: 1, scaleY: 1 };

describe('iOS Safari W3C Multi-Touch Driver, Calibration & Harness Server', () => {
    let harness = null;

    afterEach(async () => {
        if (harness) {
            await harness.close();
            harness = null;
        }
    });

    it('computeViewportTransform derives exact origin offset and scale from two calibration taps', () => {
        const tf = computeViewportTransform(
            { x: 120, y: 260 },
            { x: 120, y: 162 },
            { x: 260, y: 420 },
            { x: 260, y: 322 },
        );
        expect(tf.originX).toBeCloseTo(0, 6);
        expect(tf.originY).toBeCloseTo(98, 6);
        expect(tf.scaleX).toBeCloseTo(1, 6);
        expect(tf.scaleY).toBeCloseTo(1, 6);

        const scaled = computeViewportTransform(
            { x: 160, y: 208 },
            { x: 100, y: 160 },
            { x: 310, y: 328 },
            { x: 200, y: 320 },
        );
        expect(scaled.scaleX).toBeCloseTo(1.5, 6);
        expect(scaled.scaleY).toBeCloseTo(0.75, 6);
        expect(scaled.originX).toBeCloseTo(10, 6);
        expect(scaled.originY).toBeCloseTo(88, 6);

        expect(() =>
            computeViewportTransform({ x: 100, y: 100 }, { x: 100, y: 100 }, { x: 105, y: 105 }, { x: 105, y: 105 }),
        ).toThrow(/too close/i);
    });

    it('compileToW3cTouchActions produces synchronized multi-finger ticks for pinch, rotate, 3-finger tap, and double-tap', () => {
        const pinch = compileToW3cTouchActions(
            buildPinchTrace({ center: [160, 160], fromRadius: 30, toRadius: 100, steps: 4, stepMs: 20 }),
            RECT,
            TRANSFORM,
        );
        expect(pinch).toHaveLength(2);
        expect(pinch[0].parameters.pointerType).toBe('touch');
        expect(pinch[1].parameters.pointerType).toBe('touch');
        expect(pinch[0].actions.length).toBe(pinch[1].actions.length);
        expect(pinch[0].actions[0]).toEqual({ type: 'pointerMove', duration: 0, x: 165, y: 278, origin: 'viewport' });
        expect(pinch[1].actions[0]).toEqual({ type: 'pointerMove', duration: 0, x: 225, y: 278, origin: 'viewport' });
        expect(pinch[0].actions[1]).toEqual({ type: 'pointerDown', button: 0 });
        expect(pinch[1].actions[1]).toEqual({ type: 'pointerDown', button: 0 });
        expect(pinch[0].actions[2]).toMatchObject({ type: 'pointerMove', duration: 20, origin: 'viewport' });
        expect(pinch[1].actions[2]).toMatchObject({ type: 'pointerMove', duration: 20, origin: 'viewport' });
        expect(pinch[0].actions[pinch[0].actions.length - 1]).toEqual({ type: 'pointerUp', button: 0 });
        expect(pinch[1].actions[pinch[1].actions.length - 1]).toEqual({ type: 'pointerUp', button: 0 });

        const tap3 = compileToW3cTouchActions(
            buildMultiFingerTapTrace([[70, 150], [160, 150], [250, 150]], 40),
            RECT,
            TRANSFORM,
        );
        expect(tap3).toHaveLength(3);
        expect(new Set(tap3.map((s) => s.actions.length)).size).toBe(1);

        const dbl = compileToW3cTouchActions(buildDoubleTapTrace(120, 120, 80), RECT, TRANSFORM);
        expect(dbl).toHaveLength(2);
        expect(dbl[0].actions.length).toBe(dbl[1].actions.length);
        expect(dbl[0].actions.some((a) => a.type === 'pause' && a.duration === 80)).toBe(true);

        const rot = compileToW3cTouchActions(
            buildRotateTrace({ center: [160, 160], radius: 70, degrees: 90, steps: 4, stepMs: 20 }),
            RECT,
            TRANSFORM,
        );
        expect(rot).toHaveLength(2);
        expect(rot[0].actions.length).toBe(rot[1].actions.length);
    });

    it('compileToW3cTouchSegments splits sequential touches, pins hold-before-move, and coalesces multi-touch down/up staggers', () => {
        const dblSegs = compileToW3cTouchSegments(buildDoubleTapTrace(120, 120, 80), RECT, TRANSFORM);
        expect(dblSegs).toHaveLength(2);
        expect(dblSegs[0].delayBeforeMs).toBe(0);
        expect(dblSegs[0].actions).toHaveLength(1);
        expect(dblSegs[1].delayBeforeMs).toBe(80);
        expect(dblSegs[1].actions).toHaveLength(1);

        const qsSegs = compileToW3cTouchSegments(
            buildQuickScaleTrace({ at: [150, 60], deltaY: 160, gapMs: 85, steps: 4, stepMs: 20 }),
            RECT,
            TRANSFORM,
        );
        expect(qsSegs).toHaveLength(2);
        expect(qsSegs[0].delayBeforeMs).toBe(0);
        expect(qsSegs[0].actions).toHaveLength(1);
        expect(qsSegs[1].delayBeforeMs).toBe(85);
        expect(qsSegs[1].actions).toHaveLength(1);

        const pressCancel = [
            { kind: 'down', id: 1, x: 90, y: 150, pointerType: 'touch' },
            { kind: 'wait', ms: 340 },
            { kind: 'move', id: 1, x: 180, y: 150, pointerType: 'touch' },
            { kind: 'up', id: 1, pointerType: 'touch' },
        ];
        const compiledPressCancel = compileToW3cTouchActions(pressCancel, RECT, TRANSFORM);
        expect(compiledPressCancel[0].actions).toEqual([
            { type: 'pointerMove', duration: 0, x: 125, y: 268, origin: 'viewport' },
            { type: 'pointerDown', button: 0 },
            { type: 'pointerMove', duration: 340, x: 125, y: 268, origin: 'viewport' },
            { type: 'pointerMove', duration: 20, x: 215, y: 268, origin: 'viewport' },
            { type: 'pointerUp', button: 0 },
        ]);

        const staggeredPinch = [
            { kind: 'down', id: 1, x: 120, y: 160, pointerType: 'touch' },
            { kind: 'wait', ms: 20 },
            { kind: 'down', id: 2, x: 200, y: 160, pointerType: 'touch' },
            { kind: 'wait', ms: 20 },
            { kind: 'move', id: 1, x: 100, y: 160, pointerType: 'touch' },
            { kind: 'move', id: 2, x: 220, y: 160, pointerType: 'touch' },
            { kind: 'up', id: 1, pointerType: 'touch' },
            { kind: 'wait', ms: 15 },
            { kind: 'up', id: 2, pointerType: 'touch' },
        ];
        const coalesced = compileToW3cTouchSegments(staggeredPinch, RECT, TRANSFORM, {
            coalesceMultiTouchDownMs: 25,
            coalesceMultiTouchUpMs: 10,
        });
        expect(coalesced).toHaveLength(1);
        expect(coalesced[0].actions[0].actions[1]).toEqual({ type: 'pointerDown', button: 0 });
        expect(coalesced[0].actions[1].actions[1]).toEqual({ type: 'pointerDown', button: 0 });
        const lastIdx0 = coalesced[0].actions[0].actions.findIndex((a) => a.type === 'pointerUp');
        const lastIdx1 = coalesced[0].actions[1].actions.findIndex((a) => a.type === 'pointerUp');
        expect(lastIdx1).toBeGreaterThan(lastIdx0);

        const tightLiftPinch = staggeredPinch.map((a, idx) => (idx === 7 ? { kind: 'wait', ms: 8 } : a));
        const coalescedUp = compileToW3cTouchSegments(tightLiftPinch, RECT, TRANSFORM, {
            coalesceMultiTouchDownMs: 25,
            coalesceMultiTouchUpMs: 10,
        });
        const upIdx0 = coalescedUp[0].actions[0].actions.findIndex((a) => a.type === 'pointerUp');
        const upIdx1 = coalescedUp[0].actions[1].actions.findIndex((a) => a.type === 'pointerUp');
        expect(upIdx0).toBe(upIdx1);
    });

    it('compileToW3cTouchActions enforces minimum tap hold, auto-releases active touches, and filters non-touch inputs', () => {
        const instantTap = [
            { kind: 'down', id: 1, x: 50, y: 50, pointerType: 'touch' },
            { kind: 'up', id: 1, pointerType: 'touch' },
        ];
        const compiledTap = compileToW3cTouchActions(instantTap, RECT, TRANSFORM, { minTapHoldMs: 30 });
        expect(compiledTap[0].actions).toEqual([
            { type: 'pointerMove', duration: 0, x: 85, y: 168, origin: 'viewport' },
            { type: 'pointerDown', button: 0 },
            { type: 'pause', duration: 30 },
            { type: 'pointerUp', button: 0 },
        ]);

        const mixed = [
            { kind: 'down', id: 1, x: 10, y: 10, pointerType: 'mouse' },
            { kind: 'move', id: 1, x: 80, y: 10, pointerType: 'mouse' },
            { kind: 'up', id: 1, pointerType: 'mouse' },
            { kind: 'down', id: 2, x: 100, y: 100, pointerType: 'touch' },
            { kind: 'move', id: 2, x: 150, y: 100, pointerType: 'touch' },
        ];
        const compiledMixed = compileToW3cTouchActions(mixed, RECT, TRANSFORM, { minMoveDurationMs: 12 });
        expect(compiledMixed).toHaveLength(1);
        expect(compiledMixed[0].id).toBe('finger_2');
        expect(compiledMixed[0].actions[2]).toMatchObject({ type: 'pointerMove', duration: 12 });
        expect(compiledMixed[0].actions[compiledMixed[0].actions.length - 1]).toEqual({ type: 'pointerUp', button: 0 });
    });

    it('HarnessServer serves built hammer.min.js and harness_client.js, validates /reply payloads, dequeues timed-out RPCs, and completes long-poll round-trips', async () => {
        harness = await HarnessServer.start('127.0.0.1', 0);

        const htmlRes = await fetch(harness.url);
        expect(htmlRes.status).toBe(200);
        const html = await htmlRes.text();
        expect(html).toContain('/hammer.min.js');
        expect(html).toContain('/harness_client.js');

        const hammerRes = await fetch(`${harness.url}hammer.min.js`);
        expect(hammerRes.status).toBe(200);
        expect((await hammerRes.text()).length).toBeGreaterThan(10_000);

        const clientRes = await fetch(`${harness.url}harness_client.js`);
        expect(clientRes.status).toBe(200);
        const clientJs = await clientRes.text();
        expect(clientJs).toContain('Hammer.js iOS Safari Harness Ready');

        for (const badBody of ['{broken', 'null', '42', '"str"']) {
            const badRes = await fetch(`${harness.url}reply`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: badBody,
            });
            expect(badRes.status, `reply body ${badBody}`).toBe(400);
        }

        // Timed-out RPC must be removed from commandQueue so the next client poll does not receive it.
        await expect(harness.call('staleOp', {}, 25)).rejects.toThrow(/timed out/i);

        const nextPromise = fetch(`${harness.url}next`);
        await harness.waitForClient(5_000);

        const rpcPromise = harness.call('ping', {});
        const nextRes = await nextPromise;
        expect(nextRes.status).toBe(200);
        const cmd = await nextRes.json();
        expect(cmd.op).toBe('ping');

        const replyRes = await fetch(`${harness.url}reply`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                id: cmd.id,
                ok: true,
                value: { userAgent: 'MockSafari/iPhone', maxTouchPoints: 5 },
            }),
        });
        expect(replyRes.status).toBe(204);

        const info = await rpcPromise;
        expect(info.userAgent).toBe('MockSafari/iPhone');
        expect(info.maxTouchPoints).toBe(5);
    });

    it('WebDriverClient speaks W3C REST session, actions, screenshot, ignores {error: null}, skips empty actions, and tears down cleanly', async () => {
        const requests = [];
        const mockServer = createServer(async (req, res) => {
            const chunks = [];
            for await (const chunk of req) {
                chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
            }
            const body = Buffer.concat(chunks).toString('utf8');
            requests.push({ method: req.method ?? '', url: req.url ?? '', body });

            res.writeHead(200, { 'content-type': 'application/json' });
            if (req.url === '/status') {
                res.end(JSON.stringify({ value: { ready: true } }));
            } else if (req.method === 'POST' && req.url === '/session') {
                res.end(JSON.stringify({ value: { sessionId: 'sess-123' } }));
            } else if (req.url === '/session/sess-123/window/rect') {
                res.end(JSON.stringify({ value: { x: 0, y: 0, width: 390, height: 844, error: null } }));
            } else if (req.url === '/session/sess-123/screenshot') {
                res.end(JSON.stringify({ value: Buffer.from('pngbytes').toString('base64') }));
            } else {
                res.end(JSON.stringify({ value: null }));
            }
        });

        await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
        const { port } = mockServer.address();
        const endpoint = `http://127.0.0.1:${port}`;

        try {
            await waitForWebDriverReady(endpoint, 5_000);
            const wd = await WebDriverClient.create(endpoint, { platformName: 'iOS' });
            expect(wd.sessionId).toBe('sess-123');

            const rect = await wd.getWindowRect();
            expect(rect.width).toBe(390);

            await wd.performActions([]);
            const actions = compileToW3cTouchActions(
                [{ kind: 'down', id: 1, x: 50, y: 50, pointerType: 'touch' }, { kind: 'up', id: 1, pointerType: 'touch' }],
                RECT,
                TRANSFORM,
            );
            await wd.performActions(actions);
            const png = await wd.takeScreenshot();
            expect(png.toString('utf8')).toBe('pngbytes');
            await wd.deleteSession();

            expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
                'GET /status',
                'POST /session',
                'GET /session/sess-123/window/rect',
                'POST /session/sess-123/actions',
                'GET /session/sess-123/screenshot',
                'DELETE /session/sess-123',
            ]);
            expect(JSON.parse(requests[1].body)).toEqual({
                capabilities: { alwaysMatch: { platformName: 'iOS' } },
            });
            expect(JSON.parse(requests[3].body)).toEqual({ actions });
        } finally {
            await new Promise((resolve) => mockServer.close(() => resolve()));
        }
    });
});
