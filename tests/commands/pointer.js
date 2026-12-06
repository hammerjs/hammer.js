/* global window, document */
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getFrameOffset(ctx) {
    const frame = await ctx.frame();
    const frameEl = await frame.frameElement();
    const box = await frameEl.boundingBox();
    return { x: box?.x ?? 0, y: box?.y ?? 0 };
}

async function withCdpSession(ctx, enableTouch, fn) {
    const cdp = await ctx.context.newCDPSession(ctx.page);
    try {
        if (enableTouch) {
            await cdp.send('Emulation.setTouchEmulationEnabled', {
                enabled: true,
                maxTouchPoints: 5,
            });
        }
        return await fn(cdp);
    } finally {
        await cdp.detach().catch(() => {});
    }
}

function mapTouchPoints(points, offset) {
    return points.map((p) => ({
        id: p.id,
        x: Math.round(p.x + offset.x),
        y: Math.round(p.y + offset.y),
        ...(p.force !== undefined ? { force: p.force } : {}),
        ...(p.radiusX !== undefined ? { radiusX: p.radiusX } : {}),
        ...(p.radiusY !== undefined ? { radiusY: p.radiusY } : {}),
    }));
}

/**
 * Dispatch a real browser-trusted multi-touch sequence via Chromium CDP `Input.dispatchTouchEvent`.
 * Coordinates are relative to the Vitest test iframe viewport and translated automatically.
 */
export const realTouch = async (ctx, steps) => {
    const offset = await getFrameOffset(ctx);

    await withCdpSession(ctx, true, async (cdp) => {
        for (const step of steps) {
            switch (step.type) {
                case 'start':
                    await cdp.send('Input.dispatchTouchEvent', {
                        type: 'touchStart',
                        touchPoints: mapTouchPoints(step.points, offset),
                    });
                    break;
                case 'move':
                    await cdp.send('Input.dispatchTouchEvent', {
                        type: 'touchMove',
                        touchPoints: mapTouchPoints(step.points, offset),
                    });
                    break;
                case 'end':
                    await cdp.send('Input.dispatchTouchEvent', {
                        type: 'touchEnd',
                        touchPoints: mapTouchPoints(step.points ?? [], offset),
                    });
                    break;
                case 'cancel':
                    await cdp.send('Input.dispatchTouchEvent', {
                        type: 'touchCancel',
                        touchPoints: [],
                    });
                    break;
                case 'wait':
                    await sleep(step.ms);
                    break;
            }
        }
    });
};

/**
 * Dispatch a real browser-trusted stylus/pen (`pointerType: 'pen'`) sequence via Chromium CDP
 * `Input.dispatchMouseEvent`. Supports pressure, tilt, and chorded barrel buttons.
 */
export const realPen = async (ctx, steps) => {
    const offset = await getFrameOffset(ctx);

    await withCdpSession(ctx, false, async (cdp) => {
        for (const step of steps) {
            switch (step.type) {
                case 'down':
                    await cdp.send('Input.dispatchMouseEvent', {
                        type: 'mousePressed',
                        x: step.x + offset.x,
                        y: step.y + offset.y,
                        button: step.button ?? 'left',
                        buttons: step.buttons ?? 1,
                        clickCount: 1,
                        force: step.force ?? 0.5,
                        tiltX: step.tiltX ?? 0,
                        tiltY: step.tiltY ?? 0,
                        pointerType: 'pen',
                    });
                    break;
                case 'move':
                    await cdp.send('Input.dispatchMouseEvent', {
                        type: 'mouseMoved',
                        x: step.x + offset.x,
                        y: step.y + offset.y,
                        button: step.button ?? 'none',
                        buttons: step.buttons ?? 1,
                        force: step.force ?? 0.5,
                        tiltX: step.tiltX ?? 0,
                        tiltY: step.tiltY ?? 0,
                        pointerType: 'pen',
                    });
                    break;
                case 'up':
                    await cdp.send('Input.dispatchMouseEvent', {
                        type: 'mouseReleased',
                        x: step.x + offset.x,
                        y: step.y + offset.y,
                        button: step.button ?? 'left',
                        buttons: step.buttons ?? 0,
                        clickCount: 1,
                        pointerType: 'pen',
                    });
                    break;
                case 'wait':
                    await sleep(step.ms);
                    break;
            }
        }
    });
};

/**
 * Dispatch a real browser-trusted mouse sequence (`pointerType: 'mouse'`) across Chromium,
 * Firefox, and WebKit via Playwright `page.mouse`.
 */
export const realMouse = async (ctx, steps) => {
    const offset = await getFrameOffset(ctx);

    for (const step of steps) {
        switch (step.type) {
            case 'move':
                await ctx.page.mouse.move(step.x + offset.x, step.y + offset.y, {
                    steps: step.steps ?? 1,
                });
                break;
            case 'down':
                await ctx.page.mouse.down({ button: step.button ?? 'left' });
                break;
            case 'up':
                await ctx.page.mouse.up({ button: step.button ?? 'left' });
                break;
            case 'click':
                await ctx.page.mouse.click(step.x + offset.x, step.y + offset.y, {
                    button: step.button ?? 'left',
                });
                break;
            case 'wait':
                await sleep(step.ms);
                break;
        }
    }
};

/**
 * Dispatch a real browser-trusted single touch tap (`pointerType: 'touch'`) across Chromium,
 * Firefox, and WebKit via Playwright `page.touchscreen.tap`.
 */
export const realTap = async (ctx, x, y) => {
    const offset = await getFrameOffset(ctx);
    await ctx.page.touchscreen.tap(x + offset.x, y + offset.y);
};

/**
 * Dispatch two real browser-trusted touch taps inside a single command so CI IPC round-trips
 * cannot stretch the inter-tap gap past `doubletap`'s interval.
 */
export const realTapDouble = async (ctx, x, y, gapMs = 60, settleMs = 0) => {
    const offset = await getFrameOffset(ctx);
    await ctx.page.touchscreen.tap(x + offset.x, y + offset.y);
    await sleep(gapMs);
    await ctx.page.touchscreen.tap(x + 1 + offset.x, y + 1 + offset.y);
    if (settleMs > 0) {
        await sleep(settleMs);
    }
};

const cachedCdpSessions = new WeakMap();

async function getCachedCdpSession(ctx, needTouch) {
    let entryPromise = cachedCdpSessions.get(ctx.page);
    if (!entryPromise) {
        entryPromise = ctx.context.newCDPSession(ctx.page).then((cdp) => {
            ctx.page.once('close', () => {
                cachedCdpSessions.delete(ctx.page);
            });
            return { cdp, touchEnabled: false };
        }, (err) => {
            cachedCdpSessions.delete(ctx.page);
            throw err;
        });
        cachedCdpSessions.set(ctx.page, entryPromise);
    }
    const entry = await entryPromise;
    if (needTouch && !entry.touchEnabled) {
        await entry.cdp.send('Emulation.setTouchEmulationEnabled', {
            enabled: true,
            maxTouchPoints: 5,
        });
        entry.touchEnabled = true;
    }
    return entry.cdp;
}

/**
 * Detach any cached `CDPSession` for the current page (call in `afterAll` so touch emulation
 * never leaks into other browser test files under `isolate: false`).
 */
export const releaseCdpSession = async (ctx) => {
    const entryPromise = cachedCdpSessions.get(ctx.page);
    if (!entryPromise) {
        return;
    }
    cachedCdpSessions.delete(ctx.page);
    try {
        const entry = await entryPromise;
        if (entry.touchEnabled) {
            await entry.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => {});
        }
        await entry.cdp.detach().catch(() => {});
    } catch {
        // Ignore teardown errors if the page already closed
    }
};

/**
 * Dispatch a mixed batch of browser-trusted Chromium CDP touch, pen, and mouse events
 * over a reused per-page `CDPSession` (minimizing IPC/session overhead for CDP fuzzing).
 */
export const realInputBatch = async (ctx, steps) => {
    const offset = await getFrameOffset(ctx);
    const hasTouch = steps.some(
        (s) => s.type === 'touchStart' || s.type === 'touchMove' || s.type === 'touchEnd' || s.type === 'touchCancel',
    );
    const cdp = await getCachedCdpSession(ctx, hasTouch);

    for (const step of steps) {
        const tsOpt = step.timestamp !== undefined ? { timestamp: step.timestamp } : {};
        switch (step.type) {
            case 'touchStart':
                await cdp.send('Input.dispatchTouchEvent', {
                    type: 'touchStart',
                    touchPoints: mapTouchPoints(step.points, offset),
                    ...tsOpt,
                });
                break;
            case 'touchMove':
                await cdp.send('Input.dispatchTouchEvent', {
                    type: 'touchMove',
                    touchPoints: mapTouchPoints(step.points, offset),
                    ...tsOpt,
                });
                break;
            case 'touchEnd':
                await cdp.send('Input.dispatchTouchEvent', {
                    type: 'touchEnd',
                    touchPoints: mapTouchPoints(step.points, offset),
                    ...tsOpt,
                });
                break;
            case 'touchCancel':
                await cdp.send('Input.dispatchTouchEvent', {
                    type: 'touchCancel',
                    touchPoints: [],
                    ...tsOpt,
                });
                break;
            case 'penDown':
            case 'penMove':
            case 'penUp':
                await cdp.send('Input.dispatchMouseEvent', {
                    type: step.type === 'penDown'
                        ? 'mousePressed'
                        : (step.type === 'penMove' ? 'mouseMoved' : 'mouseReleased'),
                    x: step.x + offset.x,
                    y: step.y + offset.y,
                    button: step.button ?? (step.type === 'penMove' ? 'none' : 'left'),
                    buttons: step.buttons ?? (step.type === 'penUp' ? 0 : 1),
                    clickCount: step.type === 'penMove' ? 0 : 1,
                    ...(step.type !== 'penUp' ? {
                        force: step.force ?? 0.5,
                        tiltX: step.tiltX ?? 0,
                        tiltY: step.tiltY ?? 0,
                    } : {}),
                    pointerType: 'pen',
                    ...tsOpt,
                });
                break;
            case 'mouseDown':
            case 'mouseMove':
            case 'mouseUp':
                await cdp.send('Input.dispatchMouseEvent', {
                    type: step.type === 'mouseDown'
                        ? 'mousePressed'
                        : (step.type === 'mouseMove' ? 'mouseMoved' : 'mouseReleased'),
                    x: step.x + offset.x,
                    y: step.y + offset.y,
                    button: step.button ?? (step.type === 'mouseMove' ? 'none' : 'left'),
                    buttons: step.buttons ?? (step.type === 'mouseUp' ? 0 : 1),
                    clickCount: step.type === 'mouseMove' ? 0 : 1,
                    pointerType: 'mouse',
                    ...tsOpt,
                });
                break;
            case 'wait':
                await sleep(step.ms);
                break;
        }
    }
};

export const runMinifiedDriverE2e = async (ctx, mode) => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const hammerMinCode = readFileSync(path.resolve(__dirname, '..', '..', 'hammer.min.js'), 'utf8');

    const browser = ctx.context.browser();
    const context = await browser.newContext({
        viewport: { width: 412, height: 915 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        userAgent: mode === 'touchmouse-legacy'
            ? 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
            : 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
    });

    const consoleWarnings = [];
    const pageErrors = [];

    try {
        if (mode !== 'pointer-modern') {
            await context.addInitScript(() => {
                delete window.PointerEvent;
            });
        }

        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send('Emulation.setTouchEmulationEnabled', {
            enabled: true,
            maxTouchPoints: 5,
        });
        await page.goto('about:blank');

        page.on('console', (msg) => {
            if (msg.type() === 'warning' || msg.type() === 'error') {
                consoleWarnings.push(`[${msg.type()}] ${msg.text()}`);
            }
        });
        page.on('pageerror', (err) => {
            pageErrors.push(err.message);
        });

        const touchStart = (points, timestamp) => cdp.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: points,
            ...(timestamp !== undefined ? { timestamp } : {}),
        });
        const touchMove = (points, timestamp) => cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: points,
            ...(timestamp !== undefined ? { timestamp } : {}),
        });
        const touchEnd = (remaining = [], timestamp) => cdp.send('Input.dispatchTouchEvent', {
            type: 'touchEnd',
            touchPoints: remaining,
            ...(timestamp !== undefined ? { timestamp } : {}),
        });

        await page.setContent(
            '<!doctype html><html><head><style>' +
            'body { margin: 0; padding: 0; }' +
            '#box { width: 360px; height: 360px; background: #eee; margin: 20px; }' +
            '#scroller { width: 360px; height: 220px; overflow-y: auto; margin: 20px; border: 1px solid #999; }' +
            '#scrollContent { width: 360px; height: 1200px; background: #fafafa; }' +
            '#shadowHost { width: 360px; height: 140px; margin: 20px; }' +
            '</style></head><body>' +
            '<div id="box"></div>' +
            '<div id="scroller"><div id="scrollContent"></div></div>' +
            '<div id="shadowHost"><span id="slottedChild">Slotted</span></div>' +
            '</body></html>',
        );
        await page.addScriptTag({ content: hammerMinCode });

        const driverName = await page.evaluate(() => {
            const el = document.getElementById('box');
            window.__events = [];
            const mc = new window.Hammer(el);
            mc.get('pinch').set({ enable: true });
            mc.get('rotate').set({ enable: true });
            mc.get('pan').set({ direction: window.Hammer.DIRECTION_ALL });
            mc.get('swipe').set({ direction: window.Hammer.DIRECTION_ALL });
            mc.get('tap').requireFailure('doubletap');

            const types = 'tap doubletap press pressup panstart panmove panend panright panleft swipe swipeleft swiperight pinchstart pinchmove pinchend rotatestart rotatemove rotateend';
            mc.on(types, (ev) => {
                window.__events.push({
                    type: ev.type,
                    isTrusted: !!(ev.srcEvent && ev.srcEvent.isTrusted),
                    pointerType: ev.pointerType,
                    deltaX: Math.round(ev.deltaX * 10) / 10,
                    deltaTime: ev.deltaTime,
                    velocityX: Math.round(ev.velocityX * 100) / 100,
                    scale: Math.round(ev.scale * 100) / 100,
                    rotation: Math.round(ev.rotation * 10) / 10,
                });
            });

            const scroller = document.getElementById('scroller');
            window.__scrollEvents = [];
            const smc = new window.Hammer.Manager(scroller, {
                recognizers: [[window.Hammer.Pan, { direction: window.Hammer.DIRECTION_HORIZONTAL }]],
            });
            smc.on('panstart panend panright panleft', (ev) => {
                window.__scrollEvents.push(ev.type);
            });

            const host = document.getElementById('shadowHost');
            const root = host.attachShadow({ mode: 'open' });
            const inner = document.createElement('div');
            inner.id = 'shadowInner';
            inner.style.cssText = 'width:100%;height:100%;background:#ddd;';
            inner.innerHTML = '<slot></slot>';
            root.appendChild(inner);
            window.__shadowEvents = [];
            window.__composedDomEvents = [];
            host.addEventListener('tap', (e) => {
                window.__composedDomEvents.push({ type: e.type, composed: e.composed });
            });
            const shmc = new window.Hammer(inner, { domEvents: true });
            shmc.on('tap', (ev) => {
                window.__shadowEvents.push({
                    type: ev.type,
                    isTrusted: !!(ev.srcEvent && ev.srcEvent.isTrusted),
                });
            });

            if (mc.input instanceof window.Hammer.PointerEventInput) {
                return 'PointerEventInput';
            }
            if (mc.input instanceof window.Hammer.TouchMouseInput) {
                return 'TouchMouseInput';
            }
            if (mc.input instanceof window.Hammer.TouchInput) {
                return 'TouchInput';
            }
            return 'Other';
        });

        const clearEvents = () => page.evaluate(() => { window.__events.length = 0; });
        const getEvents = () => page.evaluate(() => window.__events.slice());

        // 1. Single tap
        await clearEvents();
        await touchStart([{ x: 120, y: 120, id: 1 }]);
        await sleep(25);
        await touchEnd();
        await sleep(360);
        const singleTap = await getEvents();

        // 2. Double tap
        await clearEvents();
        await touchStart([{ x: 140, y: 140, id: 1 }]);
        await sleep(20);
        await touchEnd();
        await sleep(60);
        await touchStart([{ x: 142, y: 141, id: 2 }]);
        await sleep(20);
        await touchEnd();
        await sleep(350);
        const doubleTap = await getEvents();

        // 3. Press + pressup
        await clearEvents();
        await touchStart([{ x: 150, y: 150, id: 1 }]);
        await sleep(310);
        await touchEnd();
        await sleep(40);
        const press = await getEvents();

        // 4. Slow horizontal pan
        await clearEvents();
        await touchStart([{ x: 80, y: 180, id: 1 }]);
        for (let i = 1; i <= 8; i++) {
            await sleep(25);
            await touchMove([{ x: 80 + i * 15, y: 180, id: 1 }]);
        }
        await sleep(60);
        await touchEnd();
        await sleep(30);
        const pan = await getEvents();

        // 5. Fast swipe right (explicit CDP timestamps keep inter-sample dt below 40ms under headless load)
        await clearEvents();
        const swipeT0 = Date.now() / 1000;
        await touchStart([{ x: 60, y: 200, id: 1 }], swipeT0);
        await touchMove([{ x: 130, y: 200, id: 1 }], swipeT0 + 0.012);
        await touchMove([{ x: 220, y: 200, id: 1 }], swipeT0 + 0.024);
        await touchEnd([], swipeT0 + 0.032);
        await sleep(50);
        const swipe = await getEvents();

        // 6. 2-finger pinch out
        await clearEvents();
        await touchStart([{ x: 160, y: 200, id: 1 }]);
        await sleep(16);
        await touchStart([{ x: 160, y: 200, id: 1 }, { x: 220, y: 200, id: 2 }]);
        for (let p = 1; p <= 6; p++) {
            await sleep(16);
            await touchMove([
                { x: 160 - p * 12, y: 200, id: 1 },
                { x: 220 + p * 12, y: 200, id: 2 },
            ]);
        }
        await touchEnd([{ x: 292, y: 200, id: 2 }]);
        await sleep(16);
        await touchEnd();
        await sleep(30);
        const pinch = await getEvents();

        // 7. 2-finger rotate (~90deg CW)
        await clearEvents();
        const pt = (deg, id) => {
            const rad = (deg * Math.PI) / 180;
            return { x: Math.round(200 + 70 * Math.cos(rad)), y: Math.round(200 + 70 * Math.sin(rad)), id };
        };
        await touchStart([pt(0, 1)]);
        await sleep(16);
        await touchStart([pt(0, 1), pt(180, 2)]);
        for (let deg = 15; deg <= 90; deg += 15) {
            await sleep(16);
            await touchMove([pt(deg, 1), pt(180 + deg, 2)]);
        }
        await touchEnd([pt(270, 2)]);
        await sleep(16);
        await touchEnd();
        await sleep(30);
        const rotate = await getEvents();

        // 8. Native touch-action: pan-y vertical scroll + horizontal pan
        const scrollerRect = await page.evaluate(() => {
            const el = document.getElementById('scroller');
            const r = el.getBoundingClientRect();
            return {
                left: r.left,
                top: r.top,
                width: r.width,
                height: r.height,
                touchAction: el.style.touchAction,
            };
        });
        const touchAction = scrollerRect.touchAction;
        const sx = Math.round(scrollerRect.left + scrollerRect.width * 0.5);
        const sy = Math.round(scrollerRect.top + scrollerRect.height * 0.75);
        await touchStart([{ x: sx, y: sy, id: 1 }]);
        for (let s = 1; s <= 6; s++) {
            await sleep(16);
            await touchMove([{ x: sx, y: sy - s * 15, id: 1 }]);
        }
        await sleep(50);
        await touchEnd();
        await sleep(100);
        const scrollTop = await page.evaluate(() => document.getElementById('scroller').scrollTop);

        const hx = Math.round(scrollerRect.left + 40);
        const hy = Math.round(scrollerRect.top + scrollerRect.height * 0.5);
        await touchStart([{ x: hx, y: hy, id: 2 }]);
        for (let h = 1; h <= 6; h++) {
            await sleep(16);
            await touchMove([{ x: hx + h * 18, y: hy, id: 2 }]);
        }
        await touchEnd();
        await sleep(40);
        const scrollEvents = await page.evaluate(() => window.__scrollEvents.slice());

        // 9. Shadow DOM real hit-testing on #slottedChild + composed DOM tap
        const rect = await page.evaluate(() => {
            const r = document.getElementById('slottedChild').getBoundingClientRect();
            return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
        });
        await touchStart([{ x: rect.x, y: rect.y, id: 1 }]);
        await sleep(25);
        await touchEnd();
        await sleep(50);
        const shadow = await page.evaluate(() => ({
            shEvs: window.__shadowEvents.slice(),
            domEvs: window.__composedDomEvents.slice(),
        }));

        await cdp.detach().catch(() => {});

        return {
            driverName,
            singleTap,
            doubleTap,
            press,
            pan,
            swipe,
            pinch,
            rotate,
            touchAction,
            scrollTop,
            scrollEvents,
            shadow,
            consoleWarnings,
            pageErrors,
        };
    } finally {
        await context.close();
    }
};

export const pointerCommands = {
    realTouch,
    realPen,
    realMouse,
    realTap,
    realTapDouble,
    realInputBatch,
    releaseCdpSession,
    runMinifiedDriverE2e,
};
