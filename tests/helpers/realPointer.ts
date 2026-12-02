import { commands, server } from 'vitest/browser';
import type { RealMouseStep, RealPenStep, RealTouchStep, TouchPointInput } from '../commands/pointer.ts';

export function isChromium(): boolean {
    return server.browser === 'chromium';
}

export function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Resolve element-local `(dx, dy)` (defaulting to element center) into iframe viewport coordinates.
 */
function elementPoint(el: Element, dx?: number, dy?: number): { x: number; y: number } {
    const rect = el.getBoundingClientRect();
    return {
        x: Math.round(rect.left + (dx ?? rect.width / 2)),
        y: Math.round(rect.top + (dy ?? rect.height / 2)),
    };
}

/**
 * Real browser-trusted single touch tap across Chromium, Firefox, and WebKit.
 */
export async function realTap(el: Element, dx?: number, dy?: number): Promise<void> {
    const pt = elementPoint(el, dx, dy);
    await commands.realTap(pt.x, pt.y);
}

/**
 * Real browser-trusted touch double-tap across Chromium, Firefox, and WebKit.
 */
export async function realTapDouble(
    el: Element,
    opts: { at?: [number, number]; gapMs?: number; settleMs?: number } = {},
): Promise<void> {
    const pt = elementPoint(el, opts.at?.[0], opts.at?.[1]);
    await commands.realTap(pt.x, pt.y);
    await sleep(opts.gapMs ?? 60);
    await commands.realTap(pt.x + 1, pt.y + 1);
    if (opts.settleMs) {
        await sleep(opts.settleMs);
    }
}

/**
 * Real browser-trusted mouse click across Chromium, Firefox, and WebKit.
 */
export async function realMouseClick(el: Element, dx?: number, dy?: number): Promise<void> {
    const pt = elementPoint(el, dx, dy);
    await commands.realMouse([{ type: 'click', x: pt.x, y: pt.y }]);
}

/**
 * Real browser-trusted mouse double-click across Chromium, Firefox, and WebKit.
 */
export async function realMouseDoubleClick(
    el: Element,
    opts: { at?: [number, number]; gapMs?: number; settleMs?: number } = {},
): Promise<void> {
    const pt = elementPoint(el, opts.at?.[0], opts.at?.[1]);
    const chain: RealMouseStep[] = [
        { type: 'click', x: pt.x, y: pt.y },
        { type: 'wait', ms: opts.gapMs ?? 60 },
        { type: 'click', x: pt.x + 1, y: pt.y + 1 },
    ];
    if (opts.settleMs) {
        chain.push({ type: 'wait', ms: opts.settleMs });
    }
    await commands.realMouse(chain);
}

/**
 * Real browser-trusted mouse press-and-hold (optionally dragging away to cancel) across all engines.
 */
export async function realMousePress(
    el: Element,
    opts: {
        at?: [number, number];
        holdMs?: number;
        dragAwayTo?: [number, number];
        settleMs?: number;
    } = {},
): Promise<void> {
    const start = elementPoint(el, opts.at?.[0], opts.at?.[1]);
    const chain: RealMouseStep[] = [
        { type: 'move', x: start.x, y: start.y },
        { type: 'down', button: 'left' },
        { type: 'wait', ms: opts.holdMs ?? 300 },
    ];
    if (opts.dragAwayTo) {
        const end = elementPoint(el, opts.dragAwayTo[0], opts.dragAwayTo[1]);
        chain.push({ type: 'move', x: end.x, y: end.y, steps: 4 });
        chain.push({ type: 'wait', ms: 20 });
    }
    chain.push({ type: 'up', button: 'left' });
    if (opts.settleMs) {
        chain.push({ type: 'wait', ms: opts.settleMs });
    }
    await commands.realMouse(chain);
}

/**
 * Real browser-trusted mouse drag across Chromium, Firefox, and WebKit.
 */
export async function realMouseDrag(
    el: Element,
    opts: { from: [number, number]; to: [number, number]; steps?: number; stepMs?: number; settleMs?: number },
): Promise<void> {
    const start = elementPoint(el, opts.from[0], opts.from[1]);
    const end = elementPoint(el, opts.to[0], opts.to[1]);

    const chain: RealMouseStep[] = [
        { type: 'move', x: start.x, y: start.y },
        { type: 'down', button: 'left' },
    ];
    if (opts.stepMs !== undefined && opts.stepMs > 0) {
        const count = opts.steps ?? 4;
        for (let i = 1; i <= count; i++) {
            chain.push({ type: 'wait', ms: opts.stepMs });
            chain.push({
                type: 'move',
                x: Math.round(start.x + ((end.x - start.x) * i) / count),
                y: Math.round(start.y + ((end.y - start.y) * i) / count),
            });
        }
    } else {
        const midX = (start.x + end.x) / 2;
        const midY = (start.y + end.y) / 2;
        const halfSteps = Math.max(2, Math.ceil((opts.steps ?? 10) / 2));
        chain.push({ type: 'move', x: midX, y: midY, steps: halfSteps });
        chain.push({ type: 'move', x: end.x, y: end.y, steps: halfSteps });
    }
    chain.push({ type: 'up', button: 'left' });
    if (opts.settleMs) {
        chain.push({ type: 'wait', ms: opts.settleMs });
    }
    await commands.realMouse(chain);
}

/**
 * Real browser-trusted mouse QuickScale (click + wait + vertical drag) in a single IPC command.
 */
export async function realMouseQuickScale(
    el: Element,
    opts: { at?: [number, number]; deltaY: number; gapMs?: number; steps?: number; settleMs?: number },
): Promise<void> {
    const start = elementPoint(el, opts.at?.[0], opts.at?.[1]);
    const end = { x: start.x, y: Math.round(start.y + opts.deltaY) };
    const chain: RealMouseStep[] = [
        { type: 'click', x: start.x, y: start.y },
        { type: 'wait', ms: opts.gapMs ?? 50 },
        { type: 'down', button: 'left' },
        { type: 'move', x: end.x, y: end.y, steps: opts.steps ?? 8 },
        { type: 'up', button: 'left' },
    ];
    if (opts.settleMs) {
        chain.push({ type: 'wait', ms: opts.settleMs });
    }
    await commands.realMouse(chain);
}

/**
 * Low-level Chromium CDP multi-touch sequence using element-local coordinates.
 */
export async function realTouchSequence(el: Element, steps: RealTouchStep[]): Promise<void> {
    const rect = el.getBoundingClientRect();
    const translated: RealTouchStep[] = steps.map((step) => {
        if ('points' in step && step.points) {
            return {
                ...step,
                points: step.points.map((p): TouchPointInput => ({
                    ...p,
                    x: rect.left + p.x,
                    y: rect.top + p.y,
                })),
            };
        }
        return step;
    });
    await commands.realTouch(translated);
}

export async function realTouchTap(
    el: Element,
    opts: { x?: number; y?: number; holdMs?: number; settleMs?: number; id?: number } = {},
): Promise<void> {
    const rect = el.getBoundingClientRect();
    const x = opts.x ?? rect.width / 2;
    const y = opts.y ?? rect.height / 2;
    const id = opts.id ?? 1;
    const steps: RealTouchStep[] = [
        { type: 'start', points: [{ id, x, y }] },
        { type: 'wait', ms: opts.holdMs ?? 25 },
        { type: 'end' },
    ];
    if (opts.settleMs) {
        steps.push({ type: 'wait', ms: opts.settleMs });
    }
    await realTouchSequence(el, steps);
}

export async function realTouchDoubleTap(
    el: Element,
    opts: { x?: number; y?: number; gapMs?: number; settleMs?: number } = {},
): Promise<void> {
    const rect = el.getBoundingClientRect();
    const x = opts.x ?? rect.width / 2;
    const y = opts.y ?? rect.height / 2;
    const steps: RealTouchStep[] = [
        { type: 'start', points: [{ id: 1, x, y }] },
        { type: 'wait', ms: 20 },
        { type: 'end' },
        { type: 'wait', ms: opts.gapMs ?? 60 },
        { type: 'start', points: [{ id: 2, x: x + 2, y: y + 1 }] },
        { type: 'wait', ms: 20 },
        { type: 'end' },
    ];
    if (opts.settleMs) {
        steps.push({ type: 'wait', ms: opts.settleMs });
    }
    await realTouchSequence(el, steps);
}

export async function realTouchDrag(
    el: Element,
    opts: {
        from: [number, number];
        to: [number, number];
        steps?: number;
        stepMs?: number;
        holdBeforeEndMs?: number;
        settleMs?: number;
        id?: number;
    },
): Promise<void> {
    const id = opts.id ?? 1;
    const count = opts.steps ?? 8;
    const stepMs = opts.stepMs ?? 20;
    const [x0, y0] = opts.from;
    const [x1, y1] = opts.to;

    const chain: RealTouchStep[] = [{ type: 'start', points: [{ id, x: x0, y: y0 }] }];
    for (let i = 1; i <= count; i++) {
        chain.push({ type: 'wait', ms: stepMs });
        chain.push({
            type: 'move',
            points: [{
                id,
                x: x0 + ((x1 - x0) * i) / count,
                y: y0 + ((y1 - y0) * i) / count,
            }],
        });
    }
    if (opts.holdBeforeEndMs) {
        chain.push({ type: 'wait', ms: opts.holdBeforeEndMs });
    }
    chain.push({ type: 'end' });
    if (opts.settleMs) {
        chain.push({ type: 'wait', ms: opts.settleMs });
    }
    await realTouchSequence(el, chain);
}

export async function realTouchPinch(
    el: Element,
    opts: {
        center?: [number, number];
        fromRadius: number;
        toRadius: number;
        steps?: number;
        stepMs?: number;
        settleMs?: number;
    },
): Promise<void> {
    const rect = el.getBoundingClientRect();
    const [cx, cy] = opts.center ?? [rect.width / 2, rect.height / 2];
    const count = opts.steps ?? 6;
    const stepMs = opts.stepMs ?? 16;

    const pair = (r: number): TouchPointInput[] => [
        { id: 1, x: cx - r, y: cy },
        { id: 2, x: cx + r, y: cy },
    ];

    const chain: RealTouchStep[] = [
        { type: 'start', points: [pair(opts.fromRadius)[0]] },
        { type: 'wait', ms: stepMs },
        { type: 'start', points: pair(opts.fromRadius) },
    ];
    for (let i = 1; i <= count; i++) {
        const r = opts.fromRadius + ((opts.toRadius - opts.fromRadius) * i) / count;
        chain.push({ type: 'wait', ms: stepMs });
        chain.push({ type: 'move', points: pair(r) });
    }
    chain.push({ type: 'end', points: [pair(opts.toRadius)[1]] });
    chain.push({ type: 'wait', ms: stepMs });
    chain.push({ type: 'end' });
    if (opts.settleMs) {
        chain.push({ type: 'wait', ms: opts.settleMs });
    }
    await realTouchSequence(el, chain);
}

export async function realTouchRotate(
    el: Element,
    opts: {
        center?: [number, number];
        radius: number;
        degrees: number;
        steps?: number;
        stepMs?: number;
        settleMs?: number;
    },
): Promise<void> {
    const rect = el.getBoundingClientRect();
    const [cx, cy] = opts.center ?? [rect.width / 2, rect.height / 2];
    const count = opts.steps ?? 6;
    const stepMs = opts.stepMs ?? 16;

    const pt = (deg: number, id: number): TouchPointInput => {
        const rad = (deg * Math.PI) / 180;
        return {
            id,
            x: cx + opts.radius * Math.cos(rad),
            y: cy + opts.radius * Math.sin(rad),
        };
    };

    const chain: RealTouchStep[] = [
        { type: 'start', points: [pt(0, 1)] },
        { type: 'wait', ms: stepMs },
        { type: 'start', points: [pt(0, 1), pt(180, 2)] },
    ];
    for (let i = 1; i <= count; i++) {
        const deg = (opts.degrees * i) / count;
        chain.push({ type: 'wait', ms: stepMs });
        chain.push({ type: 'move', points: [pt(deg, 1), pt(180 + deg, 2)] });
    }
    chain.push({ type: 'end', points: [pt(180 + opts.degrees, 2)] });
    chain.push({ type: 'wait', ms: stepMs });
    chain.push({ type: 'end' });
    if (opts.settleMs) {
        chain.push({ type: 'wait', ms: opts.settleMs });
    }
    await realTouchSequence(el, chain);
}

export async function realTouchQuickScale(
    el: Element,
    opts: {
        at?: [number, number];
        deltaY: number;
        gapMs?: number;
        steps?: number;
        stepMs?: number;
        settleMs?: number;
    },
): Promise<void> {
    const rect = el.getBoundingClientRect();
    const [x, y] = opts.at ?? [rect.width / 2, rect.height / 2];
    const count = opts.steps ?? 8;
    const stepMs = opts.stepMs ?? 16;
    const x2 = x + 2;
    const y2 = y + 1;

    const chain: RealTouchStep[] = [
        { type: 'start', points: [{ id: 1, x, y }] },
        { type: 'wait', ms: 20 },
        { type: 'end' },
        { type: 'wait', ms: opts.gapMs ?? 60 },
        { type: 'start', points: [{ id: 2, x: x2, y: y2 }] },
    ];
    for (let i = 1; i <= count; i++) {
        chain.push({ type: 'wait', ms: stepMs });
        chain.push({
            type: 'move',
            points: [{
                id: 2,
                x: x2,
                y: y2 + (opts.deltaY * i) / count,
            }],
        });
    }
    chain.push({ type: 'end' });
    if (opts.settleMs) {
        chain.push({ type: 'wait', ms: opts.settleMs });
    }
    await realTouchSequence(el, chain);
}

/**
 * Real browser-trusted stylus/pen (`pointerType: 'pen'`) sequence using element-local coordinates
 * via Chromium CDP `Input.dispatchMouseEvent`.
 */
export async function realPenSequence(el: Element, steps: RealPenStep[]): Promise<void> {
    const rect = el.getBoundingClientRect();
    const translated: RealPenStep[] = steps.map((step) => {
        if ('x' in step) {
            return {
                ...step,
                x: rect.left + step.x,
                y: rect.top + step.y,
            };
        }
        return step;
    });
    await commands.realPen(translated);
}
