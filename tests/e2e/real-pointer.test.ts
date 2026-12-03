import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commands, page, server } from 'vitest/browser';
import { Hammer, Manager, Pan, Pinch, Press, QuickScale, Rotate, Tap, VERSION } from '../../src/index.ts';
import type { RecognizerEvent } from '../../src/recognizer_event.ts';
import type { GestureDirection } from '../../src/geometry.ts';
import type { GesturePhase } from '../../src/pointer_tracker.ts';
import {
    isChromium,
    realMouseClick,
    realMouseDoubleClick,
    realMouseDrag,
    realMousePress,
    realMouseQuickScale,
    realPenSequence,
    realTap,
    realTapDouble,
    realTouchDoubleTap,
    realTouchDrag,
    realTouchPinch,
    realTouchQuickScale,
    realTouchRotate,
    realTouchSequence,
    realTouchTap,
    sleep,
} from '../helpers/realPointer.ts';

interface CapturedEvent {
    type: string;
    phase: GesturePhase;
    direction: GestureDirection;
    isTrusted: boolean;
    pointerType: string;
    center: { x: number; y: number };
    deltaX: number;
    deltaTime: number;
    velocityX: number;
    speed: number;
    tapCount?: number;
    scale?: number;
    rotation?: number;
}

type AnyGestureEvent = RecognizerEvent & { tapCount?: number; scale?: number; rotation?: number };

function preventDrag(e: Event): void {
    e.preventDefault();
}

async function waitScrollSettled(el: HTMLElement): Promise<void> {
    let stable = 0;
    let lastTop = el.scrollTop;
    let lastLeft = el.scrollLeft;
    for (let f = 0; f < 60 && stable < 4; f++) {
        await new Promise<void>((r) => requestAnimationFrame(() => r()));
        if (el.scrollTop === lastTop && el.scrollLeft === lastLeft) {
            stable++;
        } else {
            stable = 0;
            lastTop = el.scrollTop;
            lastLeft = el.scrollLeft;
        }
    }
}

function summarize(ev: AnyGestureEvent): CapturedEvent {
    return {
        type: ev.type,
        phase: ev.phase,
        direction: ev.direction,
        isTrusted: Boolean(ev.srcEvent?.isTrusted),
        pointerType: ev.pointers[0]?.pointerType ?? '',
        center: { x: Math.round(ev.center.x), y: Math.round(ev.center.y) },
        deltaX: Math.round(ev.deltaX * 10) / 10,
        deltaTime: ev.deltaTime,
        velocityX: Math.round(ev.velocityX * 100) / 100,
        speed: Math.round(ev.speed * 100) / 100,
        tapCount: ev.tapCount,
        scale: ev.scale !== undefined ? Math.round(ev.scale * 100) / 100 : undefined,
        rotation: ev.rotation !== undefined ? Math.round(ev.rotation * 10) / 10 : undefined,
    };
}

function bindEvents(
    mc: { on(event: string, handler: (ev: AnyGestureEvent) => void): unknown },
    eventNames: string,
    handler: (ev: AnyGestureEvent) => void,
): void {
    for (const name of eventNames.split(' ')) {
        mc.on(name, handler);
    }
}

describe('Real browser-trusted Pointer Events E2E', () => {
    let root: HTMLDivElement;
    let managers: Manager[];

    function track(mc: Manager): Manager {
        managers.push(mc);
        return mc;
    }

    beforeEach(async () => {
        await page.viewport(420, 760);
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

    it('recognizes real browser-trusted mouse click, mouse drag, and single touch tap across all engines', async () => {
        const box = document.createElement('div');
        box.style.cssText = 'width:320px;height:320px;background:#eee;margin:16px;';
        root.appendChild(box);

        const mc = track(new Hammer(box));
        mc.get('pan')?.set({ direction: 'all' });

        const events: CapturedEvent[] = [];
        bindEvents(mc, 'tap panstart panmove panend', (ev) => events.push(summarize(ev)));

        // 1. Real mouse tap
        await realMouseClick(box, 120, 120);
        await sleep(30);
        const mouseTaps = events.filter((e) => e.type === 'tap');
        expect(mouseTaps).toHaveLength(1);
        expect(mouseTaps[0].isTrusted).toBe(true);
        expect(mouseTaps[0].pointerType).toBe('mouse');
        expect(mouseTaps[0].phase).toBe('end');
        expect(mouseTaps[0].tapCount).toBe(1);
        expect(mouseTaps[0].scale).toBeUndefined();

        // 2. Real mouse horizontal drag
        events.length = 0;
        await realMouseDrag(box, { from: [60, 160], to: [220, 160], steps: 10, settleMs: 30 });
        const panMove = events.find((e) => e.type === 'panmove');
        const panEnd = events.find((e) => e.type === 'panend');
        expect(events.some((e) => e.type === 'panstart')).toBe(true);
        expect(panMove?.direction).toBe('right');
        expect(panEnd?.isTrusted).toBe(true);
        expect(panEnd?.pointerType).toBe('mouse');
        expect(panEnd?.phase).toBe('end');
        expect(panEnd?.deltaX).toBeGreaterThanOrEqual(100);
        expect(panEnd?.scale).toBeUndefined();

        // 3. Real touch tap (Chromium, Firefox, WebKit)
        events.length = 0;
        await realTap(box, 140, 140);
        await sleep(30);
        const touchTaps = events.filter((e) => e.type === 'tap');
        expect(touchTaps).toHaveLength(1);
        expect(touchTaps[0].isTrusted).toBe(true);
        expect(touchTaps[0].pointerType).toBe('touch');
        expect(touchTaps[0].tapCount).toBe(1);
    });

    it('recognizes real Shadow DOM slotted hit-testing and composed DOM tap events across all engines', async () => {
        const host = document.createElement('div');
        host.style.cssText = 'width:260px;height:140px;margin:16px;';
        const slotted = document.createElement('div');
        slotted.style.cssText = 'width:200px;height:100px;background:#ccc;';
        slotted.textContent = 'Slotted';
        host.appendChild(slotted);
        root.appendChild(host);

        const shadow = host.attachShadow({ mode: 'open' });
        const inner = document.createElement('div');
        inner.style.cssText = 'width:100%;height:100%;background:#ddd;';
        inner.innerHTML = '<slot></slot>';
        shadow.appendChild(inner);

        const composedEvents: Array<{ type: string; composed: boolean; target: EventTarget | null }> = [];
        host.addEventListener('tap', (e) => {
            composedEvents.push({
                type: e.type,
                composed: e.composed,
                target: (e as Event & { gesture?: RecognizerEvent }).gesture?.target ?? null,
            });
        });

        const shadowEvents: Array<{ captured: CapturedEvent; target: EventTarget | null }> = [];
        const mc = track(new Hammer(inner, { domEvents: true }));
        mc.on('tap', (ev) => shadowEvents.push({ captured: summarize(ev), target: ev.target }));

        // Tap directly inside the slotted Light-DOM element (exercises composedPath() slotted branch)
        await realTap(slotted, 40, 40);
        await sleep(40);

        expect(shadowEvents).toHaveLength(1);
        expect(shadowEvents[0].captured.isTrusted).toBe(true);
        expect(shadowEvents[0].target).toBe(slotted);
        expect(composedEvents).toHaveLength(1);
        expect(composedEvents[0].composed).toBe(true);
        expect(composedEvents[0].target).toBe(slotted);
    });

    it('recognizes real mouse doubletap, press/pressup, presscancel, swipe, touch doubletap, and CSS restoration across all engines', async () => {
        const box = document.createElement('div');
        box.style.cssText = 'width:340px;height:280px;background:#eee;margin:16px;';
        box.style.userSelect = 'text';
        root.appendChild(box);

        const mc = track(new Hammer(box));
        mc.get('pan')?.set({ direction: 'all' });
        mc.get('swipe')?.set({ direction: 'all', velocity: 0.2 });
        mc.get('tap')?.requireFailure('doubletap');

        // Default CSS protections & touch-action are applied in the live engine
        const expectedUserSelect = CSS.supports('user-select', 'none') ? 'user-select' : '-webkit-user-select';
        expect(box.style.getPropertyValue(expectedUserSelect)).toBe('none');
        expect(box.style.touchAction).toBe('none');

        const events: CapturedEvent[] = [];
        bindEvents(mc, 'tap doubletap press pressup presscancel swipe panstart panend', (ev) => events.push(summarize(ev)));

        // 1. Real mouse double-click suppresses single tap
        await realMouseDoubleClick(box, { at: [140, 140], gapMs: 60, settleMs: 340 });
        expect(events.filter((e) => e.type === 'doubletap')).toHaveLength(1);
        expect(events.find((e) => e.type === 'doubletap')?.isTrusted).toBe(true);
        expect(events.find((e) => e.type === 'doubletap')?.tapCount).toBe(2);
        expect(events.filter((e) => e.type === 'tap')).toHaveLength(0);

        // 2. Real mouse press + pressup
        events.length = 0;
        await realMousePress(box, { at: [150, 140], holdMs: 310, settleMs: 40 });
        expect(events.some((e) => e.type === 'press' && e.isTrusted && e.pointerType === 'mouse')).toBe(true);
        expect(events.some((e) => e.type === 'pressup' && e.isTrusted && e.phase === 'end')).toBe(true);
        expect(events.some((e) => e.type === 'presscancel')).toBe(false);

        // 3. Real mouse press followed by drag-away emits presscancel (not pressup)
        events.length = 0;
        await realMousePress(box, { at: [100, 140], holdMs: 310, dragAwayTo: [220, 140], settleMs: 40 });
        expect(events.some((e) => e.type === 'press' && e.isTrusted)).toBe(true);
        expect(events.some((e) => e.type === 'presscancel' && e.phase === 'cancel')).toBe(true);
        expect(events.some((e) => e.type === 'pressup')).toBe(false);

        // 4. Real mouse fast swipe (~6 px/ms: well above minVelocity 0.2 and well below maxVelocity 80)
        events.length = 0;
        await realMouseDrag(box, { from: [40, 140], to: [280, 140], steps: 4, stepMs: 10, settleMs: 40 });
        const swipe = events.find((e) => e.type === 'swipe');
        expect(swipe?.isTrusted).toBe(true);
        expect(swipe?.pointerType).toBe('mouse');
        expect(swipe?.direction).toBe('right');
        expect(swipe?.velocityX).toBeGreaterThan(0.2);

        // 5. Real touch double-tap via Playwright touchscreen.tap
        events.length = 0;
        await realTapDouble(box, { at: [160, 140], gapMs: 60, settleMs: 340 });
        expect(events.filter((e) => e.type === 'doubletap')).toHaveLength(1);
        expect(events.find((e) => e.type === 'doubletap')?.pointerType).toBe('touch');
        expect(events.filter((e) => e.type === 'tap')).toHaveLength(0);

        // 6. destroy() restores original inline CSS properties & touch-action
        mc.destroy();
        expect(box.style.userSelect).toBe('text');
        expect(box.style.touchAction).toBe('');
    });

    it('imports built dist/index.js ESM cleanly in the browser without polluting window.Hammer', async () => {
        const box = document.createElement('div');
        box.style.cssText = 'width:240px;height:240px;background:#eee;margin:16px;';
        root.appendChild(box);

        const distMod = await import('../../dist/index.js');
        expect('Hammer' in window).toBe(false);
        expect(distMod.VERSION).toBe(VERSION);
        expect(distMod.default).toBe(distMod.Hammer);

        const events: CapturedEvent[] = [];
        const mc = new distMod.Manager(box, {
            recognizers: [
                new distMod.Pan({ direction: 'all' }),
                new distMod.Tap(),
            ],
        });
        try {
            bindEvents(mc, 'tap panend', (ev) => events.push(summarize(ev)));
            await realTap(box, 100, 100);
            await sleep(30);
            await realMouseDrag(box, { from: [40, 120], to: [190, 120], steps: 8, settleMs: 30 });

            expect(events.some((e) => e.type === 'tap' && e.isTrusted)).toBe(true);
            expect(events.some((e) => e.type === 'panend' && e.isTrusted && e.deltaX >= 100)).toBe(true);
        } finally {
            mc.destroy();
        }
    });

    it('runs built dist/hammer.global.min.js (minified IIFE) cleanly across real gestures', async () => {
        const box = document.createElement('div');
        box.style.cssText = 'width:240px;height:240px;background:#eee;margin:16px;';
        root.appendChild(box);

        const script = document.createElement('script');
        script.src = new URL('../../dist/hammer.global.min.js', import.meta.url).href;
        await new Promise<void>((resolve, reject) => {
            script.addEventListener('load', () => resolve(), { once: true });
            script.addEventListener('error', () => reject(new Error('Failed to load dist/hammer.global.min.js')), { once: true });
            document.head.appendChild(script);
        });

        try {
            const GlobalHammer = (window as unknown as { Hammer: typeof Hammer }).Hammer;
            expect(typeof GlobalHammer).toBe('function');

            const mc = new GlobalHammer(box);
            try {
                mc.get('pan')?.set({ direction: 'all' });
                mc.get('quickscale')?.set({ enable: true });
                mc.get('tap')?.requireFailure('doubletap');
                const events: CapturedEvent[] = [];
                bindEvents(mc, 'tap panend quickscalestart quickscaleend', (ev) => events.push(summarize(ev)));

                await realTap(box, 100, 100);
                await sleep(340);
                await realMouseDrag(box, { from: [40, 120], to: [190, 120], steps: 8, settleMs: 30 });
                // Real browser-trusted mouse QuickScale (click + quick vertical drag down)
                await realMouseQuickScale(box, { at: [120, 60], deltaY: 150, steps: 8, settleMs: 30 });

                expect(events.some((e) => e.type === 'tap' && e.isTrusted)).toBe(true);
                expect(events.some((e) => e.type === 'panend' && e.isTrusted && e.deltaX >= 100)).toBe(true);
                const qsEnd = events.find((e) => e.type === 'quickscaleend');
                expect(events.some((e) => e.type === 'quickscalestart' && e.isTrusted)).toBe(true);
                expect(qsEnd?.isTrusted).toBe(true);
                expect(qsEnd?.scale).toBeGreaterThan(1.5);
            } finally {
                mc.destroy();
            }
        } finally {
            script.remove();
            delete (window as unknown as { Hammer?: unknown }).Hammer;
        }
    });

    it('handles closed Shadow DOM (host and inner), SVG targets, and legacy Safari (< 18.2) capability fallback across all engines', async () => {
        // 1. Closed Shadow DOM: Manager attached inside a closed ShadowRoot and on its host
        const host = document.createElement('div');
        host.style.cssText = 'width:260px;height:140px;margin:16px;';
        const closed = host.attachShadow({ mode: 'closed' });
        const inner = document.createElement('div');
        inner.style.cssText = 'width:100%;height:100%;padding:20px;box-sizing:border-box;background:#dbeafe;';
        const innerBtn = document.createElement('div');
        innerBtn.style.cssText = 'width:120px;height:80px;background:#93c5fd;';
        inner.appendChild(innerBtn);
        closed.appendChild(inner);
        root.appendChild(host);

        const innerTapTargets: EventTarget[] = [];
        const innerPressTargets: EventTarget[] = [];
        const hostTargets: EventTarget[] = [];
        const innerPress = new Press({ time: 0 });
        const innerTap = new Tap();
        innerPress.recognizeWith(innerTap);
        const innerMgr = track(new Manager(inner, {
            recognizers: [innerPress, innerTap, new Pan({ direction: 'horizontal', threshold: 8 })],
        }));
        const hostMgr = track(new Manager(host, { recognizers: [new Tap()] }));
        innerMgr.on('press', (ev) => innerPressTargets.push(ev.target));
        innerMgr.on('tap', (ev) => innerTapTargets.push(ev.target));
        const innerPans: string[] = [];
        bindEvents(innerMgr, 'panstart panend', (ev) => innerPans.push(ev.type));
        hostMgr.on('tap', (ev) => hostTargets.push(ev.target));

        await realMouseClick(host, 60, 60);
        // pointerdown runs inside the closed shadow root and resolves the inner element
        expect(innerPressTargets).toEqual([innerBtn]);
        // pointerup is observed on window where closed shadow roots retarget to host; Hammer safely falls back to manager element
        expect(innerTapTargets).toEqual([inner]);
        // Host manager outside closed shadow root cannot pierce closed internals -> stays at host
        expect(hostTargets).toEqual([host]);

        await realMouseDrag(host, { from: [30, 70], to: [190, 70], steps: 6, settleMs: 20 });
        expect(innerPans).toEqual(['panstart', 'panend']);

        // 2. SVG container + nested <rect> target
        const svgNs = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNs, 'svg');
        svg.setAttribute('width', '260');
        svg.setAttribute('height', '140');
        svg.style.cssText = 'display:block;margin:16px;background:#f1f5f9;';
        const group = document.createElementNS(svgNs, 'g');
        const rectEl = document.createElementNS(svgNs, 'rect');
        rectEl.setAttribute('x', '20');
        rectEl.setAttribute('y', '20');
        rectEl.setAttribute('width', '200');
        rectEl.setAttribute('height', '100');
        rectEl.setAttribute('fill', '#60a5fa');
        group.appendChild(rectEl);
        svg.appendChild(group);
        root.appendChild(svg);

        const svgMgr = track(new Hammer(svg));
        const svgEvents: Array<{ type: string; target: EventTarget }> = [];
        bindEvents(svgMgr, 'tap panstart panend', (ev) => svgEvents.push({ type: ev.type, target: ev.target }));
        await realMouseClick(svg, 100, 70);
        await realMouseDrag(svg, { from: [40, 70], to: [190, 70], steps: 6, settleMs: 20 });
        expect(svgEvents.some((e) => e.type === 'tap' && e.target === rectEl)).toBe(true);
        expect(svgEvents.some((e) => e.type === 'panstart')).toBe(true);
        expect(svgEvents.some((e) => e.type === 'panend')).toBe(true);

        // 3. Legacy Safari (< 18.2) fallback: no compound `pan-* pinch-zoom` and no `getCoalescedEvents`
        const legacyBox = document.createElement('div');
        legacyBox.style.cssText = 'width:260px;height:140px;background:#fef3c7;margin:16px;';
        root.appendChild(legacyBox);
        const origSupports = window.CSS.supports.bind(window.CSS);
        const supportsSpy = vi.spyOn(window.CSS, 'supports').mockImplementation((prop: string, val?: string) => {
            if (prop === 'touch-action' && (val === 'pan-y pinch-zoom' || val === 'pan-x pinch-zoom' || val === 'pinch-zoom')) {
                return false;
            }
            return val !== undefined ? origSupports(prop, val) : origSupports(prop);
        });
        const origCoalesced = Object.getOwnPropertyDescriptor(PointerEvent.prototype, 'getCoalescedEvents');
        Object.defineProperty(PointerEvent.prototype, 'getCoalescedEvents', {
            configurable: true,
            value: undefined,
        });
        try {
            const legacyMgr = track(new Hammer(legacyBox));
            expect(legacyMgr.touchAction).toBe('pan-y');
            expect(legacyBox.style.touchAction).toBe('pan-y');
            const legacyLog: string[] = [];
            bindEvents(legacyMgr, 'tap panstart panend', (ev) => legacyLog.push(ev.type));
            await realMouseDrag(legacyBox, { from: [30, 70], to: [200, 70], steps: 6, settleMs: 20 });
            await realMouseClick(legacyBox, 120, 70);
            expect(legacyLog).toEqual(['panstart', 'panend', 'tap']);
        } finally {
            supportsSpy.mockRestore();
            if (origCoalesced) {
                Object.defineProperty(PointerEvent.prototype, 'getCoalescedEvents', origCoalesced);
            }
        }
    });

    it('recovers cleanly across detached targets, native draggable/img/link dragstart, right-click chords, and iframe boundaries across all engines', async () => {
        // 1. Target element removed from DOM mid-drag -> window mouse release still closes pan lifecycle cleanly
        const detachBox = document.createElement('div');
        detachBox.style.cssText = 'width:260px;height:120px;background:#dcfce7;margin:16px;';
        root.appendChild(detachBox);
        const detachMgr = track(new Manager(detachBox, { recognizers: [new Pan({ direction: 'horizontal', threshold: 8 }), new Tap()] }));
        const detachLog: string[] = [];
        bindEvents(detachMgr, 'panstart panend pancancel tap', (ev) => {
            detachLog.push(ev.type);
            if (ev.type === 'panstart') {
                detachBox.remove();
            }
        });
        const dRect = detachBox.getBoundingClientRect();
        await commands.realMouse([
            { type: 'move', x: dRect.left + 30, y: dRect.top + 60 },
            { type: 'down', button: 'left' },
            { type: 'move', x: dRect.left + 120, y: dRect.top + 60, steps: 5 },
            { type: 'move', x: dRect.left + 180, y: dRect.top + 60, steps: 3 },
            { type: 'up', button: 'left' },
            { type: 'wait', ms: 20 },
        ]);
        expect(detachLog[0]).toBe('panstart');
        expect(detachLog[detachLog.length - 1]).toMatch(/^(panend|pancancel)$/);
        // Re-attaching the element immediately handles fresh gestures cleanly
        root.appendChild(detachBox);
        detachLog.length = 0;
        await realMouseClick(detachBox, 80, 60);
        expect(detachLog).toEqual(['tap']);

        // 2. Native draggable element, <img>, and <a href> dragstart + right-click chord never leave PointerTracker stuck
        const dragHost = document.createElement('div');
        dragHost.style.cssText = 'width:280px;height:120px;background:#fee2e2;margin:16px;display:flex;gap:8px;align-items:center;padding:8px;';
        const draggableDiv = document.createElement('div');
        draggableDiv.draggable = true;
        draggableDiv.style.cssText = 'width:76px;height:80px;background:#fca5a5;';
        const link = document.createElement('a');
        link.href = '#noop';
        link.textContent = 'link';
        link.style.cssText = 'display:inline-block;width:76px;height:80px;background:#fdba74;';
        link.addEventListener('click', (e) => e.preventDefault());
        const img = document.createElement('img');
        img.src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        img.style.cssText = 'width:76px;height:80px;display:block;';
        dragHost.append(draggableDiv, link, img);
        root.appendChild(dragHost);
        // Suppress native contextmenu popup and drop-to-navigate on link/img drops (WebKit navigates on drop)
        dragHost.addEventListener('contextmenu', preventDrag);
        dragHost.addEventListener('dragover', preventDrag);
        dragHost.addEventListener('drop', preventDrag);

        const dragMgr = track(new Hammer(dragHost));
        const activeLifecycles = new Set<string>();
        const dragEvents: string[] = [];
        bindEvents(dragMgr, 'panstart panend pancancel tap', (ev) => {
            dragEvents.push(ev.type);
            if (ev.type === 'panstart') {
                activeLifecycles.add('pan');
            } else if (ev.type === 'panend' || ev.type === 'pancancel') {
                activeLifecycles.delete('pan');
            }
        });
        // Playwright's headless Linux WebKit crashes its renderer when snapshotting an <img> drag preview;
        // test draggableDiv + <a href> across all 3 engines and <img> on Chromium + Firefox.
        const dragTargets: HTMLElement[] = server.browser === 'webkit'
            ? [draggableDiv, link]
            : [draggableDiv, link, img];
        for (const child of dragTargets) {
            const r = child.getBoundingClientRect();
            await commands.realMouse([
                { type: 'move', x: r.left + 12, y: r.top + 40 },
                { type: 'down', button: 'left' },
                { type: 'move', x: r.left + 70, y: r.top + 40, steps: 5 },
                { type: 'up', button: 'left' },
                { type: 'wait', ms: 25 },
            ]);
            // Native dragstart cancels any started pan immediately on all engines (including WebKit)
            expect(activeLifecycles.size).toBe(0);

            // Recovery tap must fire after native drag interaction (Playwright Linux WebKit needs one synthetic
            // pointerup after native dragend to resync its internal mouse-down state before dispatching pointerdown).
            dragEvents.length = 0;
            await realMouseClick(dragHost, 250, 100);
            if (!dragEvents.includes('tap')) {
                await realMouseClick(dragHost, 250, 100);
            }
            expect(dragEvents).toContain('tap');
            expect(activeLifecycles.size).toBe(0);
        }

        // Preventing native dragstart keeps Hammer Pan active through completion
        draggableDiv.addEventListener('dragstart', preventDrag);
        try {
            dragEvents.length = 0;
            const r = draggableDiv.getBoundingClientRect();
            await commands.realMouse([
                { type: 'move', x: r.left + 10, y: r.top + 40 },
                { type: 'down', button: 'left' },
                { type: 'move', x: r.left + 68, y: r.top + 40, steps: 5 },
                { type: 'up', button: 'left' },
                { type: 'wait', ms: 25 },
            ]);
            expect(dragEvents).toContain('panstart');
            expect(dragEvents).toContain('panend');
            expect(dragEvents).not.toContain('pancancel');
            expect(activeLifecycles.size).toBe(0);
        } finally {
            draggableDiv.removeEventListener('dragstart', preventDrag);
        }

        // Right-click button chord during active left-button pan
        const hRect = dragHost.getBoundingClientRect();
        dragEvents.length = 0;
        await commands.realMouse([
            { type: 'move', x: hRect.left + 20, y: hRect.top + 108 },
            { type: 'down', button: 'left' },
            { type: 'move', x: hRect.left + 90, y: hRect.top + 108, steps: 4 },
            { type: 'down', button: 'right' },
            { type: 'move', x: hRect.left + 140, y: hRect.top + 108, steps: 3 },
            { type: 'up', button: 'left' },
            { type: 'up', button: 'right' },
            { type: 'wait', ms: 20 },
        ]);
        expect(dragEvents).toContain('panstart');
        expect(activeLifecycles.size).toBe(0);

        // 3. Same-origin iframe: gestures inside iframe AND parent drag crossing into iframe recover cleanly
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;gap:8px;margin:16px;';
        const outerBox = document.createElement('div');
        outerBox.style.cssText = 'width:130px;height:110px;background:#e9d5ff;';
        const iframe = document.createElement('iframe');
        iframe.style.cssText = 'width:160px;height:110px;border:1px solid #64748b;';
        wrap.append(outerBox, iframe);
        root.appendChild(wrap);

        const iframeDoc = iframe.contentDocument!;
        iframeDoc.body.style.margin = '0';
        const innerTarget = iframeDoc.createElement('div');
        innerTarget.style.cssText = 'width:160px;height:110px;background:#c7d2fe;';
        iframeDoc.body.appendChild(innerTarget);

        const outerMgr = track(new Manager(outerBox, { recognizers: [new Pan({ direction: 'horizontal', threshold: 8 }), new Tap()] }));
        const iframeMgr = track(new Manager(innerTarget, { recognizers: [new Pan({ direction: 'horizontal', threshold: 8 }), new Tap()] }));
        const outerLog: string[] = [];
        const iframeLog: string[] = [];
        bindEvents(outerMgr, 'panstart panend pancancel tap', (ev) => outerLog.push(ev.type));
        bindEvents(iframeMgr, 'panstart panend tap', (ev) => iframeLog.push(ev.type));

        // Gesture directly inside the same-origin iframe
        const ifRect = iframe.getBoundingClientRect();
        await commands.realMouse([
            { type: 'click', x: ifRect.left + 40, y: ifRect.top + 55 },
            { type: 'move', x: ifRect.left + 20, y: ifRect.top + 55 },
            { type: 'down', button: 'left' },
            { type: 'move', x: ifRect.left + 130, y: ifRect.top + 55, steps: 6 },
            { type: 'up', button: 'left' },
            { type: 'wait', ms: 20 },
        ]);
        expect(iframeLog).toEqual(['tap', 'panstart', 'panend']);

        // Drag starting on outerBox and releasing inside iframe (where parent window may miss pointerup)
        const oRect = outerBox.getBoundingClientRect();
        await commands.realMouse([
            { type: 'move', x: oRect.left + 20, y: oRect.top + 55 },
            { type: 'down', button: 'left' },
            { type: 'move', x: oRect.left + 100, y: oRect.top + 55, steps: 4 },
            { type: 'move', x: ifRect.left + 80, y: ifRect.top + 55, steps: 4 },
            { type: 'up', button: 'left' },
            { type: 'wait', ms: 20 },
        ]);
        expect(outerLog).toContain('panstart');
        // Next primary tap on outerBox must either complete cleanly (or purge stale pointer then emit tap)
        outerLog.length = 0;
        await realMouseClick(outerBox, 60, 55);
        expect(outerLog).toContain('tap');
    });

    it('supports opt-in pointerCapture across iframe boundaries, prevents nested capture stealing, and preserves child clicks by default', async () => {
        // 1. Default pointerCapture: false keeps native <button> clicks working inside a Hammer container
        const btnContainer = document.createElement('div');
        btnContainer.style.cssText = 'width:220px;height:90px;padding:16px;background:#f1f5f9;margin:16px;';
        const childBtn = document.createElement('button');
        childBtn.type = 'button';
        childBtn.textContent = 'Click me';
        childBtn.style.cssText = 'width:120px;height:48px;';
        btnContainer.appendChild(childBtn);
        root.appendChild(btnContainer);

        let nativeClicks = 0;
        let hammerTaps = 0;
        childBtn.addEventListener('click', () => nativeClicks++);
        const defaultMgr = track(new Hammer(btnContainer));
        expect(defaultMgr.options.pointerCapture).toBe(false);
        defaultMgr.on('tap', () => hammerTaps++);
        await realMouseClick(childBtn, 60, 24);
        expect(nativeClicks).toBe(1);
        expect(hammerTaps).toBe(1);

        // 2. Opt-in pointerCapture: true keeps Pan tracking across an adjacent <iframe> and finishes with panend
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;gap:8px;margin:16px;';
        const captureBox = document.createElement('div');
        captureBox.style.cssText = 'width:130px;height:110px;background:#dbeafe;';
        const iframe = document.createElement('iframe');
        iframe.style.cssText = 'width:160px;height:110px;border:1px solid #64748b;';
        wrap.append(captureBox, iframe);
        root.appendChild(wrap);

        const iframeDoc = iframe.contentDocument!;
        iframeDoc.body.style.margin = '0';
        const frameBox = iframeDoc.createElement('div');
        frameBox.style.cssText = 'width:160px;height:110px;background:#e0e7ff;';
        iframeDoc.body.appendChild(frameBox);

        let gotCapture = false;
        captureBox.addEventListener('gotpointercapture', () => {
            gotCapture = true;
        });
        const captureMgr = track(new Manager(captureBox, {
            pointerCapture: true,
            recognizers: [new Pan({ direction: 'horizontal', threshold: 8 })],
        }));
        const frameMgr = track(new Manager(frameBox, {
            recognizers: [new Pan({ direction: 'horizontal', threshold: 8 }), new Tap()],
        }));

        const panLog: string[] = [];
        let maxPanX = 0;
        bindEvents(captureMgr, 'panstart panmove panend pancancel', (ev) => {
            panLog.push(ev.type);
            maxPanX = Math.max(maxPanX, ev.center.x);
        });
        const frameLog: string[] = [];
        bindEvents(frameMgr, 'panstart panend tap', (ev) => frameLog.push(ev.type));

        const cRect = captureBox.getBoundingClientRect();
        const fRect = iframe.getBoundingClientRect();
        await commands.realMouse([
            { type: 'move', x: cRect.left + 20, y: cRect.top + 55 },
            { type: 'down', button: 'left' },
            { type: 'move', x: cRect.left + 100, y: cRect.top + 55, steps: 4 },
            { type: 'move', x: fRect.left + 100, y: fRect.top + 55, steps: 6 },
            { type: 'up', button: 'left' },
            { type: 'wait', ms: 20 },
        ]);

        expect(gotCapture).toBe(true);
        expect(panLog[0]).toBe('panstart');
        expect(panLog[panLog.length - 1]).toBe('panend');
        expect(maxPanX).toBeGreaterThanOrEqual(fRect.left + 60);
        expect(frameLog).toEqual([]);

        // 3. Nested managers both with pointerCapture: true -> outer does not steal capture from inner
        const outerWrap = document.createElement('div');
        outerWrap.style.cssText = 'width:220px;height:110px;padding:16px;background:#fef3c7;margin:16px;';
        const innerBox = document.createElement('div');
        innerBox.style.cssText = 'width:160px;height:78px;background:#fde68a;';
        outerWrap.appendChild(innerBox);
        root.appendChild(outerWrap);

        let innerCaptured = false;
        let outerCaptured = false;
        innerBox.addEventListener('gotpointercapture', () => {
            innerCaptured = true;
        });
        outerWrap.addEventListener('gotpointercapture', (ev) => {
            if (ev.target === outerWrap) {
                outerCaptured = true;
            }
        });
        track(new Manager(innerBox, { pointerCapture: true, recognizers: [new Pan({ direction: 'horizontal', threshold: 8 })] }));
        track(new Manager(outerWrap, { pointerCapture: true, recognizers: [new Pan({ direction: 'horizontal', threshold: 8 })] }));

        await realMouseDrag(innerBox, { from: [20, 40], to: [130, 40], steps: 5, settleMs: 20 });
        expect(innerCaptured).toBe(true);
        expect(outerCaptured).toBe(false);
    });

    it('supports pointerFilter for non-primary mouse buttons (middle/right-click pan) and child element exclusion across all engines', async () => {
        const box = document.createElement('div');
        box.style.cssText = 'width:300px;height:140px;padding:12px;background:#e0f2fe;margin:16px;';
        const ignoredChild = document.createElement('div');
        ignoredChild.dataset.noGesture = 'true';
        ignoredChild.style.cssText = 'width:100px;height:50px;background:#fca5a5;';
        box.appendChild(ignoredChild);
        root.appendChild(box);
        box.addEventListener('contextmenu', preventDrag);
        box.addEventListener('auxclick', preventDrag);

        // Accept middle-click (button 1) and right-click (button 2), ignore left-click and [data-no-gesture] descendants
        const mc = track(new Manager(box, {
            pointerFilter: (ev) =>
                (ev.button === 1 || ev.button === 2) &&
                !(ev.target as Element | null)?.closest?.('[data-no-gesture]'),
            recognizers: [new Pan({ direction: 'horizontal', threshold: 8 })],
        }));

        const log: Array<{ type: string; button: number }> = [];
        bindEvents(mc, 'panstart panend pancancel', (ev) => {
            log.push({ type: ev.type, button: (ev.srcEvent as PointerEvent).button });
        });

        const rect = box.getBoundingClientRect();
        const childRect = ignoredChild.getBoundingClientRect();

        // 1. Left-click drag is ignored by pointerFilter
        await commands.realMouse([
            { type: 'move', x: rect.left + 20, y: rect.top + 100 },
            { type: 'down', button: 'left' },
            { type: 'move', x: rect.left + 160, y: rect.top + 100, steps: 5 },
            { type: 'up', button: 'left' },
            { type: 'wait', ms: 20 },
        ]);
        expect(log).toEqual([]);

        // 2. Right-click drag started inside [data-no-gesture] is ignored by pointerFilter
        await commands.realMouse([
            { type: 'move', x: childRect.left + 15, y: childRect.top + 25 },
            { type: 'down', button: 'right' },
            { type: 'move', x: rect.left + 180, y: childRect.top + 25, steps: 5 },
            { type: 'up', button: 'right' },
            { type: 'wait', ms: 20 },
        ]);
        expect(log).toEqual([]);

        // 3. Middle-click drag on box pans cleanly from panstart to panend
        await commands.realMouse([
            { type: 'move', x: rect.left + 20, y: rect.top + 100 },
            { type: 'down', button: 'middle' },
            { type: 'move', x: rect.left + 180, y: rect.top + 100, steps: 6 },
            { type: 'up', button: 'middle' },
            { type: 'wait', ms: 20 },
        ]);
        expect(log.map((e) => e.type)).toEqual(['panstart', 'panend']);

        // 4. Right-click drag on box pans cleanly from panstart to panend
        log.length = 0;
        await commands.realMouse([
            { type: 'move', x: rect.left + 20, y: rect.top + 100 },
            { type: 'down', button: 'right' },
            { type: 'move', x: rect.left + 180, y: rect.top + 100, steps: 6 },
            { type: 'up', button: 'right' },
            { type: 'wait', ms: 20 },
        ]);
        expect(log.map((e) => e.type)).toEqual(['panstart', 'panend']);
    });

    describe.runIf(isChromium())('Chromium CDP real multi-touch, native touch-action scroll, and stylus/pen', () => {
        it('recognizes real touch tap, doubletap, press/pressup, pan, swipe, pinch, rotate, quickscale, and 3-finger tap', async () => {
            const box = document.createElement('div');
            box.style.cssText = 'width:360px;height:360px;background:#eee;margin:16px;';
            root.appendChild(box);

            const mc = track(new Hammer(box));
            mc.get('pinch')?.set({ enable: true });
            mc.get('rotate')?.set({ enable: true });
            mc.get('quickscale')?.set({ enable: true });
            mc.get('pan')?.set({ direction: 'all' });
            mc.get('swipe')?.set({ direction: 'all' });
            mc.get('tap')?.requireFailure('doubletap');

            const events: CapturedEvent[] = [];
            const allTypes = [
                'tap doubletap press pressup',
                'panstart panmove panend',
                'swipe',
                'pinchstart pinchmove pinchend',
                'quickscalestart quickscalemove quickscaleend quickscalecancel',
                'rotatestart rotatemove rotateend',
            ].join(' ');
            bindEvents(mc, allTypes, (ev) => events.push(summarize(ev)));

            // 1. Single touch tap (no duplicate synthetic mouse tap, no spurious quickscale)
            await realTouchTap(box, { x: 120, y: 120, settleMs: 340 });
            const singleTaps = events.filter((e) => e.type === 'tap');
            expect(singleTaps).toHaveLength(1);
            expect(singleTaps[0].isTrusted).toBe(true);
            expect(singleTaps[0].pointerType).toBe('touch');
            expect(singleTaps[0].tapCount).toBe(1);
            expect(events.some((e) => e.type === 'quickscalestart')).toBe(false);

            // 2. Double tap suppresses single tap without triggering quickscale
            events.length = 0;
            await realTouchDoubleTap(box, { x: 140, y: 140, settleMs: 340 });
            const doubleTaps = events.filter((e) => e.type === 'doubletap');
            expect(doubleTaps).toHaveLength(1);
            expect(doubleTaps[0].tapCount).toBe(2);
            expect(events.filter((e) => e.type === 'tap')).toHaveLength(0);
            expect(events.some((e) => e.type === 'quickscalestart')).toBe(false);

            // 3. Press + Pressup
            events.length = 0;
            await realTouchTap(box, { x: 150, y: 150, holdMs: 300, settleMs: 40 });
            const press = events.find((e) => e.type === 'press');
            const pressup = events.find((e) => e.type === 'pressup');
            expect(press?.isTrusted).toBe(true);
            expect(press?.deltaTime).toBeGreaterThanOrEqual(240);
            expect(pressup?.phase).toBe('end');

            // 4. Slow horizontal pan
            events.length = 0;
            await realTouchDrag(box, {
                from: [60, 180],
                to: [180, 180],
                steps: 8,
                stepMs: 25,
                holdBeforeEndMs: 60,
                settleMs: 30,
            });
            const panMove = events.find((e) => e.type === 'panmove');
            const panEnd = events.find((e) => e.type === 'panend');
            expect(events.some((e) => e.type === 'panstart')).toBe(true);
            expect(panMove?.direction).toBe('right');
            expect(panEnd?.isTrusted).toBe(true);
            expect(panEnd?.phase).toBe('end');
            expect(panEnd?.direction).toBe('none');
            expect(panEnd?.deltaX).toBeGreaterThanOrEqual(100);

            // 5. Fast swipe right (recency-weighted velocity)
            events.length = 0;
            await realTouchDrag(box, {
                from: [40, 200],
                to: [220, 200],
                steps: 3,
                stepMs: 10,
                settleMs: 30,
            });
            const swipe = events.find((e) => e.type === 'swipe');
            expect(swipe?.isTrusted).toBe(true);
            expect(swipe?.velocityX).toBeGreaterThan(0.3);
            expect(swipe?.speed).toBeGreaterThan(0.3);
            expect(swipe?.direction).toBe('right');

            // 6. 2-finger pinch out
            events.length = 0;
            await realTouchPinch(box, {
                center: [180, 180],
                fromRadius: 30,
                toRadius: 102,
                steps: 6,
                stepMs: 16,
                settleMs: 30,
            });
            const pinchEvents = events.filter((e) => e.type === 'pinchmove' || e.type === 'pinchend');
            const maxScale = Math.max(0, ...pinchEvents.map((e) => e.scale ?? 0));
            expect(maxScale).toBeGreaterThan(1.5);
            expect(pinchEvents.every((e) => e.rotation === undefined)).toBe(true);

            // 7. 2-finger rotate (~90deg CW)
            events.length = 0;
            await realTouchRotate(box, {
                center: [180, 180],
                radius: 70,
                degrees: 90,
                steps: 6,
                stepMs: 16,
                settleMs: 30,
            });
            const rotateEvents = events.filter((e) => e.type === 'rotatemove' || e.type === 'rotateend');
            const maxRot = Math.max(0, ...rotateEvents.map((e) => Math.abs(e.rotation ?? 0)));
            expect(maxRot).toBeGreaterThanOrEqual(65);
            expect(maxRot).toBeLessThanOrEqual(115);
            expect(rotateEvents.every((e) => e.scale === undefined)).toBe(true);

            // 8. 1-finger QuickScale zoom in (drag down) and zoom out (drag up) with locked tap-anchor center
            const rect = box.getBoundingClientRect();
            events.length = 0;
            await realTouchQuickScale(box, { at: [160, 100], deltaY: 160, steps: 8, stepMs: 16, settleMs: 40 });
            const qsInEvents = events.filter((e) => e.type.startsWith('quickscale'));
            const qsInEnd = qsInEvents.find((e) => e.type === 'quickscaleend');
            expect(qsInEvents.some((e) => e.type === 'quickscalestart' && e.isTrusted && e.pointerType === 'touch')).toBe(true);
            expect(qsInEvents.some((e) => e.type === 'quickscalemove')).toBe(true);
            expect(qsInEnd?.isTrusted).toBe(true);
            expect(qsInEnd?.scale).toBeGreaterThan(1.7);
            expect(qsInEvents.every((e) => e.rotation === undefined && e.tapCount === undefined)).toBe(true);
            expect(events.some((e) => e.type === 'panstart' || e.type === 'doubletap')).toBe(false);
            // Focal point stays locked to the priming tap anchor (160, 100) in viewport coordinates
            for (const ev of qsInEvents) {
                expect(Math.abs(ev.center.x - Math.round(rect.left + 160))).toBeLessThanOrEqual(2);
                expect(Math.abs(ev.center.y - Math.round(rect.top + 100))).toBeLessThanOrEqual(2);
            }

            events.length = 0;
            await realTouchQuickScale(box, { at: [160, 260], deltaY: -160, steps: 8, stepMs: 16, settleMs: 40 });
            const qsOutEnd = events.find((e) => e.type === 'quickscaleend');
            expect(qsOutEnd?.isTrusted).toBe(true);
            expect(qsOutEnd?.scale).toBeLessThan(0.6);
            expect(qsOutEnd?.scale).toBeGreaterThan(0.35);
            expect(Math.abs((qsOutEnd?.center.y ?? 0) - Math.round(rect.top + 260))).toBeLessThanOrEqual(2);

            // 9. 3-finger touch tap (verifies uniform rebased distance with real browser pointers)
            mc.destroy();
            const tap3Box = document.createElement('div');
            tap3Box.style.cssText = 'width:360px;height:160px;background:#ddd;margin:16px;';
            root.appendChild(tap3Box);
            const tap3Mgr = track(new Manager(tap3Box, { recognizers: [new Tap({ pointers: 3 })] }));
            const tap3Events: CapturedEvent[] = [];
            tap3Mgr.on('tap', (ev) => tap3Events.push(summarize(ev)));

            await realTouchSequence(tap3Box, [
                { type: 'start', points: [{ id: 1, x: 40, y: 80 }] },
                { type: 'wait', ms: 10 },
                { type: 'start', points: [{ id: 1, x: 40, y: 80 }, { id: 2, x: 140, y: 80 }] },
                { type: 'wait', ms: 10 },
                { type: 'start', points: [{ id: 1, x: 40, y: 80 }, { id: 2, x: 140, y: 80 }, { id: 3, x: 240, y: 80 }] },
                { type: 'wait', ms: 20 },
                { type: 'end' },
                { type: 'wait', ms: 30 },
            ]);
            expect(tap3Events).toHaveLength(1);
            expect(tap3Events[0].isTrusted).toBe(true);
        });

        it('preserves native touch-action: pan-y vertical scroll while recognizing horizontal pan', async () => {
            const scroller = document.createElement('div');
            scroller.style.cssText = 'width:360px;height:220px;overflow-y:auto;margin:16px;border:1px solid #999;';
            const content = document.createElement('div');
            content.style.cssText = 'width:360px;height:1200px;background:#fafafa;';
            scroller.appendChild(content);
            root.appendChild(scroller);

            const smc = track(new Manager(scroller, {
                recognizers: [new Pan({ direction: 'horizontal' })],
            }));
            const scrollEvents: string[] = [];
            bindEvents(smc, 'panstart panmove panend', (ev) => scrollEvents.push(`${ev.type}:${ev.direction}`));

            expect(scroller.style.touchAction).toContain('pan-y');

            await realTouchDrag(scroller, {
                from: [180, 180],
                to: [180, 60],
                steps: 6,
                stepMs: 16,
                settleMs: 100,
            });
            expect(scroller.scrollTop).toBeGreaterThan(10);

            await realTouchDrag(scroller, {
                from: [60, 120],
                to: [200, 120],
                steps: 6,
                stepMs: 16,
                settleMs: 40,
            });
            expect(scrollEvents).toContain('panstart:right');
        });

        it('dynamically toggles QuickScale touch-action to preserve native vertical scroll while idle and scale without scrolling after tap', async () => {
            const scroller = document.createElement('div');
            scroller.style.cssText = 'width:360px;height:240px;overflow-y:auto;margin:16px;border:1px solid #999;';
            const content = document.createElement('div');
            content.style.cssText = 'width:360px;height:1400px;background:#fafafa;';
            scroller.appendChild(content);
            root.appendChild(scroller);

            const qmc = track(new Manager(scroller, {
                recognizers: [new QuickScale()],
            }));
            const qsEvents: CapturedEvent[] = [];
            bindEvents(qmc, 'quickscalestart quickscalemove quickscaleend quickscalecancel', (ev) => qsEvents.push(summarize(ev)));

            // 1. Idle: touch-action is 'manipulation', so normal vertical touch drag scrolls natively
            expect(scroller.style.touchAction).toBe('manipulation');
            await realTouchDrag(scroller, {
                from: [180, 200],
                to: [180, 60],
                steps: 6,
                stepMs: 16,
                holdBeforeEndMs: 80,
                settleMs: 100,
            });
            expect(scroller.scrollTop).toBeGreaterThan(10);
            expect(qsEvents).toHaveLength(0);

            // 2. Tap + vertical drag: priming tap dynamically switches touch-action to block vertical scroll so QuickScale scales cleanly
            const scrollBeforeQuickScale = scroller.scrollTop;
            await realTouchQuickScale(scroller, {
                at: [180, 50],
                deltaY: 160,
                steps: 8,
                stepMs: 16,
                settleMs: 60,
            });
            const qsEnd = qsEvents.find((e) => e.type === 'quickscaleend');
            expect(qsEvents.some((e) => e.type === 'quickscalestart' && e.isTrusted)).toBe(true);
            expect(qsEnd?.isTrusted).toBe(true);
            expect(qsEnd?.scale).toBeGreaterThan(1.7);
            expect(scroller.scrollTop).toBe(scrollBeforeQuickScale);

            // 3. After release: touch-action reverts to 'manipulation' and native vertical scrolling works again
            expect(scroller.style.touchAction).toBe('manipulation');
            await realTouchDrag(scroller, {
                from: [180, 200],
                to: [180, 60],
                steps: 6,
                stepMs: 16,
                settleMs: 100,
            });
            expect(scroller.scrollTop).toBeGreaterThan(scrollBeforeQuickScale + 10);
        });

        it('recognizes real trusted stylus/pen drag and chorded barrel-button release', async () => {
            const box = document.createElement('div');
            box.style.cssText = 'width:320px;height:200px;background:#eee;margin:16px;';
            root.appendChild(box);

            const mc = track(new Manager(box, {
                pointerFilter: (ev) => ev.pointerType === 'pen' && ev.button === 0,
                recognizers: [new Pan({ direction: 'all', threshold: 5 }), new Tap()],
            }));
            const events: CapturedEvent[] = [];
            bindEvents(mc, 'tap panstart panmove panend', (ev) => events.push(summarize(ev)));

            // Stylus pan with chorded barrel button: tip down (1) -> barrel held too (3) -> tip lifts while barrel held (2)
            await realPenSequence(box, [
                { type: 'down', x: 40, y: 100, button: 'left', buttons: 1, force: 0.6 },
                { type: 'wait', ms: 16 },
                { type: 'move', x: 90, y: 100, buttons: 3, force: 0.6 },
                { type: 'wait', ms: 16 },
                { type: 'move', x: 140, y: 100, buttons: 2, force: 0 },
                { type: 'wait', ms: 16 },
                { type: 'up', x: 140, y: 100, button: 'right', buttons: 0 },
                { type: 'wait', ms: 20 },
            ]);

            const panStart = events.find((e) => e.type === 'panstart');
            const panEnd = events.find((e) => e.type === 'panend');
            expect(panStart?.isTrusted).toBe(true);
            expect(panStart?.pointerType).toBe('pen');
            expect(panEnd?.isTrusted).toBe(true);
            expect(panEnd?.pointerType).toBe('pen');
            expect(mc.get('pan')?.state).toBe('ended');
        });

        it('preserves native touch-action: pan-x horizontal scroll while recognizing vertical pan', async () => {
            const scroller = document.createElement('div');
            scroller.style.cssText = 'width:340px;height:240px;overflow-x:auto;margin:16px;border:1px solid #999;';
            const content = document.createElement('div');
            content.style.cssText = 'width:1400px;height:240px;background:#fafafa;';
            scroller.appendChild(content);
            root.appendChild(scroller);

            const smc = track(new Manager(scroller, {
                recognizers: [new Pan({ direction: 'vertical' })],
            }));
            const panEvents: string[] = [];
            bindEvents(smc, 'panstart panmove panend', (ev) => panEvents.push(`${ev.type}:${ev.direction}`));

            expect(scroller.style.touchAction).toContain('pan-x');
            await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

            // Horizontal drag scrolls natively without triggering vertical Pan
            await realTouchDrag(scroller, {
                from: [260, 120],
                to: [80, 120],
                steps: 6,
                stepMs: 16,
                holdBeforeEndMs: 100,
                settleMs: 100,
            });
            expect(scroller.scrollLeft).toBeGreaterThan(10);
            expect(panEvents).toHaveLength(0);

            // Vertical drag triggers vertical Pan cleanly
            await realTouchDrag(scroller, {
                from: [160, 60],
                to: [160, 200],
                steps: 6,
                stepMs: 16,
                settleMs: 40,
            });
            expect(panEvents).toContain('panstart:down');
            expect(panEvents.some((e) => e.startsWith('panend:'))).toBe(true);
        });

        it('handles real browser-trusted touchCancel mid-gesture across Pan, Press, and Pinch and recovers cleanly', async () => {
            const box = document.createElement('div');
            box.style.cssText = 'width:340px;height:280px;background:#eee;margin:16px;';
            root.appendChild(box);

            const mc = track(new Manager(box, {
                recognizers: [
                    new Pan({ direction: 'all', threshold: 5 }),
                    new Press({ time: 80 }),
                    new Pinch({ enable: true, threshold: 0.08 }),
                    new Tap(),
                ],
            }));
            const log: Array<{ type: string; phase: GesturePhase; isTrusted: boolean }> = [];
            bindEvents(mc, 'panstart pancancel press presscancel pinchstart pinchcancel tap', (ev) => {
                log.push({ type: ev.type, phase: ev.phase, isTrusted: Boolean(ev.srcEvent?.isTrusted) });
            });

            // 1. Pan cancelled mid-drag by browser touchCancel
            await realTouchSequence(box, [
                { type: 'start', points: [{ id: 1, x: 60, y: 120 }] },
                { type: 'wait', ms: 16 },
                { type: 'move', points: [{ id: 1, x: 140, y: 120 }] },
                { type: 'wait', ms: 16 },
                { type: 'cancel' },
                { type: 'wait', ms: 30 },
            ]);
            expect(log.map((e) => `${e.type}:${e.phase}`)).toEqual(['panstart:start', 'pancancel:cancel']);
            expect(log.every((e) => e.isTrusted)).toBe(true);

            // 2. Press cancelled after activating by browser touchCancel
            log.length = 0;
            await realTouchSequence(box, [
                { type: 'start', points: [{ id: 2, x: 140, y: 120 }] },
                { type: 'wait', ms: 120 },
                { type: 'cancel' },
                { type: 'wait', ms: 30 },
            ]);
            expect(log.map((e) => `${e.type}:${e.phase}`)).toEqual(['press:start', 'presscancel:cancel']);

            // 3. 2-finger Pinch cancelled mid-pinch by browser touchCancel
            log.length = 0;
            await realTouchSequence(box, [
                { type: 'start', points: [{ id: 3, x: 130, y: 140 }] },
                { type: 'wait', ms: 16 },
                { type: 'start', points: [{ id: 3, x: 130, y: 140 }, { id: 4, x: 190, y: 140 }] },
                { type: 'wait', ms: 16 },
                { type: 'move', points: [{ id: 3, x: 90, y: 140 }, { id: 4, x: 230, y: 140 }] },
                { type: 'wait', ms: 16 },
                { type: 'cancel' },
                { type: 'wait', ms: 30 },
            ]);
            expect(log.map((e) => `${e.type}:${e.phase}`)).toEqual(['pinchstart:start', 'pinchcancel:cancel']);

            // 4. Clean recovery on subsequent tap
            log.length = 0;
            await realTouchTap(box, { x: 160, y: 140, settleMs: 30 });
            expect(log.map((e) => e.type)).toEqual(['tap']);
        });

        it('recognizes real CDP gestures on scrolled/CSS-transformed targets, nested managers, and simultaneous pinch+rotate+pan', async () => {
            // 1. Scrolled document + CSS-scaled target
            const spacer = document.createElement('div');
            spacer.style.cssText = 'width:100%;height:500px;';
            const scaled = document.createElement('div');
            scaled.style.cssText = 'width:220px;height:220px;background:#e0e7ff;margin:40px;transform:scale(1.2);transform-origin:top left;';
            const tail = document.createElement('div');
            tail.style.cssText = 'width:100%;height:600px;';
            root.append(spacer, scaled, tail);

            window.scrollTo(0, 480);
            await new Promise<void>((r) => requestAnimationFrame(() => r()));

            try {
                const pan = new Pan({ pointers: 0, threshold: 5 });
                const pinch = new Pinch({ enable: true, threshold: 0.08 });
                const rotate = new Rotate({ enable: true, threshold: 5 });
                pan.recognizeWith(pinch, rotate);
                pinch.recognizeWith(rotate);
                const mc = track(new Manager(scaled, { recognizers: [pan, pinch, rotate] }));

                const simEvents: CapturedEvent[] = [];
                bindEvents(mc, 'panstart panend pinchstart pinchend rotatestart rotateend', (ev) => {
                    simEvents.push(summarize(ev));
                });

                // Single 2-finger simultaneous translate + spread + 60deg CW rotation on scaled, scrolled target
                const cx0 = 110;
                const cy0 = 110;
                const steps = 6;
                const chain: Parameters<typeof realTouchSequence>[1] = [
                    { type: 'start', points: [{ id: 1, x: cx0 - 35, y: cy0 }] },
                    { type: 'wait', ms: 16 },
                    { type: 'start', points: [{ id: 1, x: cx0 - 35, y: cy0 }, { id: 2, x: cx0 + 35, y: cy0 }] },
                ];
                for (let i = 1; i <= steps; i++) {
                    const t = i / steps;
                    const cx = cx0 + 45 * t;
                    const cy = cy0 + 25 * t;
                    const r = 35 + 45 * t;
                    const rad = (60 * t * Math.PI) / 180;
                    chain.push({ type: 'wait', ms: 16 });
                    chain.push({
                        type: 'move',
                        points: [
                            { id: 1, x: cx - r * Math.cos(rad), y: cy - r * Math.sin(rad) },
                            { id: 2, x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) },
                        ],
                    });
                }
                chain.push({ type: 'end' });
                chain.push({ type: 'wait', ms: 30 });

                await realTouchSequence(scaled, chain);

                expect(simEvents.some((e) => e.type === 'panstart' && e.isTrusted)).toBe(true);
                expect(simEvents.some((e) => e.type === 'panend')).toBe(true);
                expect(simEvents.find((e) => e.type === 'pinchend')?.scale).toBeGreaterThan(1.5);
                expect(simEvents.find((e) => e.type === 'rotateend')?.rotation).toBeGreaterThan(35);

                // 2. Nested parent (Pan) + child (Tap) managers with real browser touch
                const parent = document.createElement('div');
                parent.style.cssText = 'width:320px;height:220px;background:#eee;margin:16px;display:flex;align-items:center;justify-content:center;';
                const child = document.createElement('div');
                child.style.cssText = 'width:160px;height:120px;background:#ccc;';
                parent.appendChild(child);
                root.replaceChildren(parent);
                window.scrollTo(0, 0);
                await new Promise<void>((r) => requestAnimationFrame(() => r()));

                const parentMgr = track(new Manager(parent, { recognizers: [new Pan({ direction: 'horizontal', threshold: 8 })] }));
                const childMgr = track(new Manager(child, { recognizers: [new Tap()] }));
                const parentLog: string[] = [];
                const childLog: string[] = [];
                bindEvents(parentMgr, 'panstart panend', (ev) => parentLog.push(ev.type));
                bindEvents(childMgr, 'tap', (ev) => childLog.push(ev.type));

                await realTouchTap(child, { x: 80, y: 60, settleMs: 30 });
                expect(childLog).toEqual(['tap']);
                expect(parentLog).toEqual([]);

                childLog.length = 0;
                await realTouchDrag(child, { from: [20, 60], to: [140, 60], steps: 6, stepMs: 16, settleMs: 30 });
                expect(childLog).toEqual([]);
                expect(parentLog).toEqual(['panstart', 'panend']);
            } finally {
                window.scrollTo(0, 0);
            }
        });

        it('isolates blocked scroll axes in 2D and RTL scroll containers, survives detached touch targets, handles CSS zoom, and cancels on visibilitychange', async () => {
            // 1. 2D scroll container (overflow: auto, 1600x1600) — pan-y* (horizontal Pan)
            const scroller2d = document.createElement('div');
            scroller2d.style.cssText = 'width:320px;height:220px;overflow:auto;margin:16px;border:1px solid #999;';
            const content2d = document.createElement('div');
            content2d.style.cssText = 'width:1600px;height:1600px;background:#fafafa;';
            scroller2d.appendChild(content2d);
            root.appendChild(scroller2d);

            scroller2d.scrollTop = 300;
            scroller2d.scrollLeft = 300;
            const hMgr = track(new Manager(content2d, { recognizers: [new Pan({ direction: 'horizontal', threshold: 8 })] }));
            const hLog: string[] = [];
            bindEvents(hMgr, 'panstart panend pancancel', (ev) => hLog.push(`${ev.type}:${ev.direction}`));
            expect(content2d.style.touchAction).toContain('pan-y');

            await realTouchDrag(scroller2d, { from: [160, 180], to: [160, 50], steps: 6, stepMs: 16, settleMs: 100 });
            await waitScrollSettled(scroller2d);
            expect(scroller2d.scrollTop).toBeGreaterThan(315);
            expect(hLog).toEqual([]);

            const leftBeforeHorizPan = scroller2d.scrollLeft;
            await realTouchDrag(scroller2d, { from: [60, 110], to: [240, 110], steps: 6, stepMs: 16, settleMs: 60 });
            expect(hLog).toContain('panstart:right');
            expect(hLog.some((e) => e.startsWith('panend:'))).toBe(true);
            expect(Math.abs(scroller2d.scrollLeft - leftBeforeHorizPan)).toBeLessThanOrEqual(2);
            hMgr.destroy();

            // 1b. Same 2D scroll container — pan-x* (vertical Pan)
            scroller2d.scrollTop = 300;
            scroller2d.scrollLeft = 300;
            const vMgr = track(new Manager(content2d, { recognizers: [new Pan({ direction: 'vertical', threshold: 8 })] }));
            const vLog: string[] = [];
            bindEvents(vMgr, 'panstart panend pancancel', (ev) => vLog.push(`${ev.type}:${ev.direction}`));
            expect(content2d.style.touchAction).toContain('pan-x');

            await realTouchDrag(scroller2d, { from: [240, 110], to: [60, 110], steps: 6, stepMs: 16, settleMs: 100 });
            await waitScrollSettled(scroller2d);
            expect(scroller2d.scrollLeft).toBeGreaterThan(315);
            expect(vLog).toEqual([]);

            const topBeforeVertPan = scroller2d.scrollTop;
            await realTouchDrag(scroller2d, { from: [160, 40], to: [160, 185], steps: 6, stepMs: 16, settleMs: 60 });
            expect(vLog).toContain('panstart:down');
            expect(vLog.some((e) => e.startsWith('panend:'))).toBe(true);
            expect(Math.abs(scroller2d.scrollTop - topBeforeVertPan)).toBeLessThanOrEqual(2);
            vMgr.destroy();

            // 2. RTL horizontal scroll container preserves native RTL scroll while recognizing vertical Pan
            const rtlScroller = document.createElement('div');
            rtlScroller.dir = 'rtl';
            rtlScroller.style.cssText = 'width:320px;height:180px;overflow-x:auto;overflow-y:hidden;margin:16px;border:1px solid #999;';
            const rtlContent = document.createElement('div');
            rtlContent.style.cssText = 'width:1400px;height:180px;background:#f5f5f5;';
            rtlScroller.appendChild(rtlContent);
            root.replaceChildren(rtlScroller);
            rtlScroller.scrollLeft = -300;
            const rtlInitialLeft = rtlScroller.scrollLeft;

            const rtlMgr = track(new Manager(rtlContent, { recognizers: [new Pan({ direction: 'vertical', threshold: 8 })] }));
            const rtlLog: string[] = [];
            bindEvents(rtlMgr, 'panstart panend', (ev) => rtlLog.push(`${ev.type}:${ev.direction}`));
            expect(rtlContent.style.touchAction).toContain('pan-x');

            await realTouchDrag(rtlScroller, { from: [80, 90], to: [250, 90], steps: 6, stepMs: 16, settleMs: 100 });
            await waitScrollSettled(rtlScroller);
            expect(Math.abs(rtlScroller.scrollLeft - rtlInitialLeft)).toBeGreaterThan(15);
            expect(rtlLog).toEqual([]);

            const rtlBeforePan = rtlScroller.scrollLeft;
            await realTouchDrag(rtlScroller, { from: [160, 35], to: [160, 150], steps: 6, stepMs: 16, settleMs: 60 });
            expect(rtlLog).toContain('panstart:down');
            expect(rtlLog.some((e) => e.startsWith('panend:'))).toBe(true);
            expect(Math.abs(rtlScroller.scrollLeft - rtlBeforePan)).toBeLessThanOrEqual(2);
            rtlMgr.destroy();

            // 3. Detached touch target mid-gesture terminates cleanly and recovers after re-attach
            const detachBox = document.createElement('div');
            detachBox.style.cssText = 'width:320px;height:160px;background:#eee;margin:16px;';
            root.replaceChildren(detachBox);

            const dMgr = track(new Manager(detachBox, { recognizers: [new Pan({ threshold: 8 }), new Tap()] }));
            const dLog: string[] = [];
            bindEvents(dMgr, 'panstart panend pancancel tap', (ev) => {
                dLog.push(ev.type);
                if (ev.type === 'panstart') {
                    detachBox.remove();
                }
            });
            const dRect = detachBox.getBoundingClientRect();
            await commands.realTouch([
                { type: 'start', points: [{ id: 1, x: dRect.left + 40, y: dRect.top + 80 }] },
                { type: 'wait', ms: 16 },
                { type: 'move', points: [{ id: 1, x: dRect.left + 90, y: dRect.top + 80 }] },
                { type: 'wait', ms: 16 },
                { type: 'move', points: [{ id: 1, x: dRect.left + 160, y: dRect.top + 80 }] },
                { type: 'wait', ms: 16 },
                { type: 'end' },
                { type: 'wait', ms: 30 },
            ]);
            expect(dLog[0]).toBe('panstart');
            expect(dLog.includes('panend') || dLog.includes('pancancel')).toBe(true);

            root.appendChild(detachBox);
            dLog.length = 0;
            await realTouchTap(detachBox, { x: 100, y: 80, settleMs: 30 });
            expect(dLog).toEqual(['tap']);
            dMgr.destroy();

            // 4. CSS zoom: 1.5 coordinate scaling with real touch pan
            const zoomBox = document.createElement('div');
            zoomBox.style.cssText = 'width:200px;height:140px;background:#e5e7eb;margin:16px;zoom:1.5;';
            root.replaceChildren(zoomBox);
            await new Promise<void>((r) => requestAnimationFrame(() => r()));

            const zMgr = track(new Manager(zoomBox, { recognizers: [new Pan({ direction: 'horizontal', threshold: 8 })] }));
            const zEvents: CapturedEvent[] = [];
            bindEvents(zMgr, 'panstart panend', (ev) => zEvents.push(summarize(ev)));

            const zRect = zoomBox.getBoundingClientRect();
            const zStartX = zRect.left + zRect.width * 0.2;
            const zEndX = zRect.left + zRect.width * 0.8;
            const zY = zRect.top + zRect.height * 0.5;
            await commands.realTouch([
                { type: 'start', points: [{ id: 1, x: zStartX, y: zY }] },
                { type: 'wait', ms: 16 },
                { type: 'move', points: [{ id: 1, x: zStartX + (zEndX - zStartX) * 0.5, y: zY }] },
                { type: 'wait', ms: 16 },
                { type: 'move', points: [{ id: 1, x: zEndX, y: zY }] },
                { type: 'wait', ms: 16 },
                { type: 'end' },
                { type: 'wait', ms: 30 },
            ]);
            expect(zEvents.some((e) => e.type === 'panstart' && e.direction === 'right' && e.isTrusted)).toBe(true);
            const zEnd = zEvents.find((e) => e.type === 'panend');
            expect(Number.isFinite(zEnd?.deltaX)).toBe(true);
            expect(zEnd?.deltaX).toBeGreaterThan(80);
            zMgr.destroy();

            // 5. visibilitychange -> hidden cancels an active browser-trusted touch drag without blur
            const visBox = document.createElement('div');
            visBox.style.cssText = 'width:320px;height:160px;background:#eee;margin:16px;';
            root.replaceChildren(visBox);

            const visMgr = track(new Manager(visBox, { recognizers: [new Pan({ threshold: 8 }), new Tap()] }));
            const visLog: Array<{ type: string; srcType: string }> = [];
            bindEvents(visMgr, 'panstart panmove panend pancancel tap', (ev) => {
                visLog.push({ type: ev.type, srcType: ev.srcEvent.type });
                if (ev.type === 'panstart') {
                    document.dispatchEvent(new Event('visibilitychange'));
                }
            });

            const visSpy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
            try {
                const vRect = visBox.getBoundingClientRect();
                await commands.realTouch([
                    { type: 'start', points: [{ id: 1, x: vRect.left + 40, y: vRect.top + 80 }] },
                    { type: 'wait', ms: 16 },
                    { type: 'move', points: [{ id: 1, x: vRect.left + 120, y: vRect.top + 80 }] },
                    { type: 'wait', ms: 16 },
                    { type: 'move', points: [{ id: 1, x: vRect.left + 190, y: vRect.top + 80 }] },
                    { type: 'wait', ms: 16 },
                    { type: 'end' },
                    { type: 'wait', ms: 30 },
                ]);
                // Trailing physical move and end after visibilitychange cancel must not emit panmove or panend
                expect(visLog).toEqual([
                    { type: 'panstart', srcType: 'pointermove' },
                    { type: 'pancancel', srcType: 'visibilitychange' },
                ]);
            } finally {
                visSpy.mockRestore();
            }

            visLog.length = 0;
            await realTouchTap(visBox, { x: 120, y: 80, settleMs: 30 });
            expect(visLog.map((e) => e.type)).toEqual(['tap']);
        });
    });
});
