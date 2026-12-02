import type { CDPSession } from 'playwright';
import type { BrowserCommand } from 'vitest/node';

export interface TouchPointInput {
    id: number;
    x: number;
    y: number;
    force?: number;
    radiusX?: number;
    radiusY?: number;
}

export type RealTouchStep =
    | { type: 'start'; points: TouchPointInput[] }
    | { type: 'move'; points: TouchPointInput[] }
    | { type: 'end'; points?: TouchPointInput[] }
    | { type: 'cancel' }
    | { type: 'wait'; ms: number };

export type RealPenStep =
    | {
        type: 'down';
        x: number;
        y: number;
        button?: 'left' | 'right' | 'middle';
        buttons?: number;
        force?: number;
        tiltX?: number;
        tiltY?: number;
    }
    | {
        type: 'move';
        x: number;
        y: number;
        button?: 'none' | 'left' | 'right' | 'middle';
        buttons?: number;
        force?: number;
        tiltX?: number;
        tiltY?: number;
    }
    | {
        type: 'up';
        x: number;
        y: number;
        button?: 'left' | 'right' | 'middle';
        buttons?: number;
    }
    | { type: 'wait'; ms: number };

export type RealMouseStep =
    | { type: 'move'; x: number; y: number; steps?: number }
    | { type: 'down'; button?: 'left' | 'right' | 'middle' }
    | { type: 'up'; button?: 'left' | 'right' | 'middle' }
    | { type: 'click'; x: number; y: number; button?: 'left' | 'right' | 'middle' }
    | { type: 'wait'; ms: number };

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getFrameOffset(ctx: Parameters<BrowserCommand<[]>>[0]): Promise<{ x: number; y: number }> {
    const frame = await ctx.frame();
    const frameEl = await frame.frameElement();
    const box = await frameEl.boundingBox();
    return { x: box?.x ?? 0, y: box?.y ?? 0 };
}

async function withCdpSession<T>(
    ctx: Parameters<BrowserCommand<[]>>[0],
    enableTouch: boolean,
    fn: (cdp: CDPSession) => Promise<T>,
): Promise<T> {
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

/**
 * Dispatch a real browser-trusted multi-touch sequence via Chromium CDP `Input.dispatchTouchEvent`.
 * Coordinates are relative to the Vitest test iframe viewport and translated automatically.
 */
export const realTouch: BrowserCommand<[steps: RealTouchStep[]]> = async (ctx, steps) => {
    const offset = await getFrameOffset(ctx);

    const mapPoints = (points: TouchPointInput[]) =>
        points.map((p) => ({
            id: p.id,
            x: Math.round(p.x + offset.x),
            y: Math.round(p.y + offset.y),
            ...(p.force !== undefined ? { force: p.force } : {}),
            ...(p.radiusX !== undefined ? { radiusX: p.radiusX } : {}),
            ...(p.radiusY !== undefined ? { radiusY: p.radiusY } : {}),
        }));

    await withCdpSession(ctx, true, async (cdp) => {
        for (const step of steps) {
            switch (step.type) {
                case 'start':
                    await cdp.send('Input.dispatchTouchEvent', {
                        type: 'touchStart',
                        touchPoints: mapPoints(step.points),
                    });
                    break;
                case 'move':
                    await cdp.send('Input.dispatchTouchEvent', {
                        type: 'touchMove',
                        touchPoints: mapPoints(step.points),
                    });
                    break;
                case 'end':
                    await cdp.send('Input.dispatchTouchEvent', {
                        type: 'touchEnd',
                        touchPoints: mapPoints(step.points ?? []),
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
export const realPen: BrowserCommand<[steps: RealPenStep[]]> = async (ctx, steps) => {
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
export const realMouse: BrowserCommand<[steps: RealMouseStep[]]> = async (ctx, steps) => {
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
export const realTap: BrowserCommand<[x: number, y: number]> = async (ctx, x, y) => {
    const offset = await getFrameOffset(ctx);
    await ctx.page.touchscreen.tap(x + offset.x, y + offset.y);
};

export type CdpBatchStep =
    | { type: 'touchStart'; points: TouchPointInput[] }
    | { type: 'touchMove'; points: TouchPointInput[] }
    | { type: 'touchEnd'; points: TouchPointInput[] }
    | { type: 'touchCancel' }
    | {
        type: 'penDown' | 'penMove' | 'penUp';
        x: number;
        y: number;
        button?: 'none' | 'left' | 'right' | 'middle';
        buttons?: number;
        force?: number;
        tiltX?: number;
        tiltY?: number;
    }
    | {
        type: 'mouseDown' | 'mouseMove' | 'mouseUp';
        x: number;
        y: number;
        button?: 'none' | 'left' | 'right' | 'middle';
        buttons?: number;
    }
    | { type: 'wait'; ms: number };

interface CachedCdpSession {
    cdp: CDPSession;
    touchEnabled: boolean;
}

const cachedCdpSessions = new WeakMap<object, Promise<CachedCdpSession>>();

async function getCachedCdpSession(
    ctx: Parameters<BrowserCommand<[]>>[0],
    needTouch: boolean,
): Promise<CDPSession> {
    let entryPromise = cachedCdpSessions.get(ctx.page);
    if (!entryPromise) {
        entryPromise = ctx.context.newCDPSession(ctx.page).then((cdp) => {
            ctx.page.once('close', () => {
                cachedCdpSessions.delete(ctx.page);
            });
            return { cdp, touchEnabled: false };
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
export const releaseCdpSession: BrowserCommand<[]> = async (ctx) => {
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
export const realInputBatch: BrowserCommand<[steps: CdpBatchStep[]]> = async (ctx, steps) => {
    const offset = await getFrameOffset(ctx);
    const hasTouch = steps.some(
        (s) => s.type === 'touchStart' || s.type === 'touchMove' || s.type === 'touchEnd' || s.type === 'touchCancel',
    );
    const cdp = await getCachedCdpSession(ctx, hasTouch);

    const mapPoints = (points: TouchPointInput[]) =>
        points.map((p) => ({
            id: p.id,
            x: Math.round(p.x + offset.x),
            y: Math.round(p.y + offset.y),
            ...(p.force !== undefined ? { force: p.force } : {}),
            ...(p.radiusX !== undefined ? { radiusX: p.radiusX } : {}),
            ...(p.radiusY !== undefined ? { radiusY: p.radiusY } : {}),
        }));

    for (const step of steps) {
        switch (step.type) {
            case 'touchStart':
                await cdp.send('Input.dispatchTouchEvent', {
                    type: 'touchStart',
                    touchPoints: mapPoints(step.points),
                });
                break;
            case 'touchMove':
                await cdp.send('Input.dispatchTouchEvent', {
                    type: 'touchMove',
                    touchPoints: mapPoints(step.points),
                });
                break;
            case 'touchEnd':
                await cdp.send('Input.dispatchTouchEvent', {
                    type: 'touchEnd',
                    touchPoints: mapPoints(step.points),
                });
                break;
            case 'touchCancel':
                await cdp.send('Input.dispatchTouchEvent', {
                    type: 'touchCancel',
                    touchPoints: [],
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
                });
                break;
            case 'wait':
                await sleep(step.ms);
                break;
        }
    }
};

export const pointerCommands = {
    realTouch,
    realPen,
    realMouse,
    realTap,
    realInputBatch,
    releaseCdpSession,
};

declare module 'vitest/browser' {
    interface BrowserCommands {
        realTouch: (steps: RealTouchStep[]) => Promise<void>;
        realPen: (steps: RealPenStep[]) => Promise<void>;
        realMouse: (steps: RealMouseStep[]) => Promise<void>;
        realTap: (x: number, y: number) => Promise<void>;
        realInputBatch: (steps: CdpBatchStep[]) => Promise<void>;
        releaseCdpSession: () => Promise<void>;
    }
}
