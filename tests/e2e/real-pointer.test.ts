import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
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
                pointerTypes: ['pen'],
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
    });
});
