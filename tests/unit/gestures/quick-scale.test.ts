import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hammer } from '../../../src/hammer.ts';
import { Manager } from '../../../src/manager.ts';
import { Pan } from '../../../src/recognizers/pan.ts';
import { Pinch } from '../../../src/recognizers/pinch.ts';
import { QuickScale } from '../../../src/recognizers/quick_scale.ts';
import type { QuickScaleEvent } from '../../../src/recognizers/quick_scale.ts';
import {
    cleanupHitAreas,
    createHitArea,
    feedInput,
    feedPoint,
    recordEvents,
} from '../../helpers/dom.ts';

describe('QuickScale Gesture', () => {
    let el: HTMLDivElement;
    let hammer: Manager | null = null;

    beforeEach(() => {
        el = createHitArea();
    });

    afterEach(() => {
        vi.useRealTimers();
        if (hammer) {
            hammer.destroy();
            hammer = null;
        }
        cleanupHitAreas();
    });

    function primeTap(mgr: Manager, x: number, y: number, startTime = 10, duration = 40): void {
        feedPoint(mgr, 'start', x, y, { target: el, timeStamp: startTime });
        feedPoint(mgr, 'end', x, y, { target: el, timeStamp: startTime + duration });
    }

    it('scales exponentially on tap + vertical drag while locking ev.center to the priming tap anchor', () => {
        const qs = new QuickScale();
        hammer = new Manager(el, { recognizers: [qs] });
        const events: Array<{ type: string; scale: number; x: number; y: number }> = [];
        for (const name of ['quickscalestart', 'quickscalemove', 'quickscale', 'quickscaleend'] as const) {
            hammer.on(name, (ev: QuickScaleEvent) => {
                events.push({ type: ev.type, scale: ev.scale, x: ev.center.x, y: ev.center.y });
            });
        }

        // Session 1: priming tap at (120, 200)
        primeTap(hammer, 120, 200, 10, 40);
        expect(events).toEqual([]);

        // Session 2: touch down within interval (50 -> 150ms) and posThreshold ((124, 205), ~6.4px away)
        feedPoint(hammer, 'start', 124, 205, { target: el, timeStamp: 150 });
        expect(qs.state).toBe('pending');
        expect(events).toEqual([]);

        // Below vertical threshold (10px): stays pending
        feedPoint(hammer, 'move', 124, 215, { target: el, timeStamp: 160 });
        expect(qs.state).toBe('pending');
        expect(events).toEqual([]);

        // Cross threshold downward: anchorY = 205 + 10 = 215; at y = 365 -> dy = 150 -> scale = 2.0
        feedPoint(hammer, 'move', 140, 365, { target: el, timeStamp: 170 });
        // Back to anchorY (215) -> scale = 1.0
        feedPoint(hammer, 'move', 145, 215, { target: el, timeStamp: 180 });
        // Up 150px above anchorY (65) -> scale = 0.5
        feedPoint(hammer, 'move', 130, 65, { target: el, timeStamp: 190 });
        // Release at y = 65 -> quickscaleend with final scale 0.5
        feedPoint(hammer, 'end', 130, 65, { target: el, timeStamp: 200 });

        expect(events.map((e) => e.type)).toEqual([
            'quickscalestart', 'quickscale',
            'quickscalemove', 'quickscale',
            'quickscalemove', 'quickscale',
            'quickscale', 'quickscaleend',
        ]);
        expect(events[0].scale).toBeCloseTo(2, 6);
        expect(events[2].scale).toBeCloseTo(1, 6);
        expect(events[4].scale).toBeCloseTo(0.5, 6);
        expect(events[7].scale).toBeCloseTo(0.5, 6);
        // Every emitted event locks center to the priming tap anchor (120, 200)
        for (const ev of events) {
            expect(ev.x).toBe(120);
            expect(ev.y).toBe(200);
        }
    });

    it('supports negative sensitivity (drag up zooms in), threshold: 0, and guards sensitivity: 0', () => {
        // Negative sensitivity inverts direction (up = zoom in, down = zoom out)
        hammer = new Manager(el, { recognizers: [new QuickScale({ sensitivity: -150, threshold: 0 })] });
        const scales: number[] = [];
        hammer.on('quickscale', (ev) => scales.push(ev.scale));

        primeTap(hammer, 100, 300, 10, 30);
        feedPoint(hammer, 'start', 100, 300, { target: el, timeStamp: 100 });
        feedPoint(hammer, 'move', 100, 150, { target: el, timeStamp: 110 }); // up 150px -> 2x
        feedPoint(hammer, 'move', 100, 450, { target: el, timeStamp: 120 }); // down 150px -> 0.5x
        feedPoint(hammer, 'end', 100, 450, { target: el, timeStamp: 130 });

        expect(scales).toHaveLength(3);
        expect(scales[0]).toBeCloseTo(2, 6);
        expect(scales[1]).toBeCloseTo(0.5, 6);
        expect(scales[2]).toBeCloseTo(0.5, 6);
        hammer.destroy();

        // sensitivity: 0 falls back cleanly to 150 without Infinity or NaN
        hammer = new Manager(el, { recognizers: [new QuickScale({ sensitivity: 0, threshold: 0 })] });
        let finalScale = 0;
        hammer.on('quickscaleend', (ev) => {
            finalScale = ev.scale;
        });
        primeTap(hammer, 100, 100, 10, 30);
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 100 });
        feedPoint(hammer, 'move', 100, 250, { target: el, timeStamp: 110 });
        feedPoint(hammer, 'end', 100, 250, { target: el, timeStamp: 120 });
        expect(Number.isFinite(finalScale)).toBe(true);
        expect(finalScale).toBeCloseTo(2, 6);
    });

    it('rejects expired interval, distant second touch, invalid priming gestures, and unprimed drags', () => {
        hammer = new Manager(el, { recognizers: [new QuickScale()] });
        const events = recordEvents(hammer, 'quickscalestart quickscaleend');

        // 1. Normal single drag without priming tap
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 10 });
        feedPoint(hammer, 'move', 100, 260, { target: el, timeStamp: 20 });
        feedPoint(hammer, 'end', 100, 260, { target: el, timeStamp: 30 });

        // 2. Expired interval (>= 300ms after tap end)
        primeTap(hammer, 100, 100, 100, 40); // ends at 140
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 450 }); // 310ms later
        feedPoint(hammer, 'move', 100, 260, { target: el, timeStamp: 460 });
        feedPoint(hammer, 'end', 100, 260, { target: el, timeStamp: 470 });

        // 3. Second touch too far away (>= posThreshold 25px)
        primeTap(hammer, 100, 100, 600, 40);
        feedPoint(hammer, 'start', 130, 100, { target: el, timeStamp: 700 }); // 30px away
        feedPoint(hammer, 'move', 130, 260, { target: el, timeStamp: 710 });
        feedPoint(hammer, 'end', 130, 260, { target: el, timeStamp: 720 });

        // 4. Priming touch held too long (>= time 250ms)
        primeTap(hammer, 100, 100, 900, 260);
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 1200 });
        feedPoint(hammer, 'move', 100, 260, { target: el, timeStamp: 1210 });
        feedPoint(hammer, 'end', 100, 260, { target: el, timeStamp: 1220 });

        // 5. Priming touch moved too far (>= tapThreshold 9px)
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 1400 });
        feedPoint(hammer, 'move', 112, 100, { target: el, timeStamp: 1410 });
        feedPoint(hammer, 'end', 112, 100, { target: el, timeStamp: 1420 });
        feedPoint(hammer, 'start', 112, 100, { target: el, timeStamp: 1480 });
        feedPoint(hammer, 'move', 112, 260, { target: el, timeStamp: 1490 });
        feedPoint(hammer, 'end', 112, 260, { target: el, timeStamp: 1500 });

        // 6. Multi-pointer tap does not prime
        const f1 = { pointerId: 1, clientX: 100, clientY: 100 };
        const f2 = { pointerId: 2, clientX: 140, clientY: 100 };
        feedInput(hammer, 'start', [f1, f2], [f1, f2], { target: el, timeStamp: 1700 });
        feedInput(hammer, 'end', [f1, f2], [f2], { target: el, timeStamp: 1715 });
        feedInput(hammer, 'end', [f1], [f1], { target: el, timeStamp: 1720 });
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 1780 });
        feedPoint(hammer, 'move', 100, 260, { target: el, timeStamp: 1790 });
        feedPoint(hammer, 'end', 100, 260, { target: el, timeStamp: 1800 });

        expect(events).toEqual([]);
    });

    it('cancels cleanly on pointercancel or second pointer and hands off to Pinch', () => {
        const qs = new QuickScale();
        const pinch = new Pinch({ enable: true, threshold: 0.1 });
        hammer = new Manager(el, { recognizers: [qs, pinch] });
        const events: string[] = [];
        let cancelledAnchor: { x: number; y: number } | null = null;
        let cancelledScale = 0;

        for (const name of ['quickscalestart', 'quickscalecancel', 'pinchstart'] as const) {
            hammer.on(name, (ev) => events.push(ev.type));
        }
        hammer.on('quickscalecancel', (ev) => {
            cancelledAnchor = { ...ev.center };
            cancelledScale = ev.scale;
        });

        // 1. Cancel while armed (pending) emits nothing
        primeTap(hammer, 100, 100, 10, 30);
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 100 });
        expect(qs.state).toBe('pending');
        feedPoint(hammer, 'cancel', 100, 100, { target: el, timeStamp: 110 });
        expect(events).toEqual([]);

        // 2. Cancel while active emits quickscalecancel with last scale & tap anchor
        primeTap(hammer, 80, 90, 300, 30);
        feedPoint(hammer, 'start', 80, 90, { target: el, timeStamp: 400 });
        feedPoint(hammer, 'move', 80, 250, { target: el, timeStamp: 410 }); // scale = 2
        feedPoint(hammer, 'cancel', 80, 250, { target: el, timeStamp: 420 });
        expect(events).toEqual(['quickscalestart', 'quickscalecancel']);
        expect(cancelledAnchor).toEqual({ x: 80, y: 90 });
        expect(cancelledScale).toBeCloseTo(2, 6);

        // 3. Adding a second pointer during active QuickScale cancels QuickScale and lets Pinch recognize
        events.length = 0;
        primeTap(hammer, 100, 100, 700, 30);
        const p1Start = { pointerId: 1, clientX: 100, clientY: 100 };
        const p1Moved = { pointerId: 1, clientX: 100, clientY: 180 };
        const p2Down = { pointerId: 2, clientX: 200, clientY: 180 };
        const p2Spread = { pointerId: 2, clientX: 260, clientY: 180 };
        feedInput(hammer, 'start', [p1Start], [p1Start], { target: el, timeStamp: 800 });
        feedInput(hammer, 'move', [p1Moved], [p1Moved], { target: el, timeStamp: 810 });
        feedInput(hammer, 'start', [p1Moved, p2Down], [p2Down], { target: el, timeStamp: 820 });
        feedInput(hammer, 'move', [p1Moved, p2Spread], [p2Spread], { target: el, timeStamp: 830 });
        expect(events).toEqual(['quickscalestart', 'quickscalecancel', 'pinchstart']);

        // 4. Adding a second pointer while armed (pending) disarms cleanly and hands off to Pinch without quickscale events
        events.length = 0;
        feedInput(hammer, 'end', [p1Moved, p2Spread], [p1Moved, p2Spread], { target: el, timeStamp: 850 });
        primeTap(hammer, 100, 100, 1200, 30);
        feedInput(hammer, 'start', [p1Start], [p1Start], { target: el, timeStamp: 1300 });
        expect(qs.state).toBe('pending');
        feedInput(hammer, 'start', [p1Start, p2Down], [p2Down], { target: el, timeStamp: 1310 });
        expect(qs.state).toBe('failed');
        feedInput(hammer, 'move', [p1Start, p2Spread], [p2Spread], { target: el, timeStamp: 1320 });
        expect(events).toEqual(['pinchstart']);

        // 5. stop(true) and set({ enable: false }) while primed cancel timers and restore touch-action cleanly
        vi.useFakeTimers();
        const isolatedEl = createHitArea();
        const isolatedQs = new QuickScale({ interval: 300 });
        const isolated = new Manager(isolatedEl, { recognizers: [isolatedQs] });
        feedPoint(isolated, 'start', 100, 100, { target: isolatedEl, timeStamp: 10 });
        feedPoint(isolated, 'end', 100, 100, { target: isolatedEl, timeStamp: 40 });
        expect(isolated.touchAction).not.toBe('manipulation');
        expect(vi.getTimerCount()).toBe(1);
        isolated.stop(true);
        expect(isolated.touchAction).toBe('manipulation');
        expect(vi.getTimerCount()).toBe(0);

        feedPoint(isolated, 'start', 100, 100, { target: isolatedEl, timeStamp: 100 });
        feedPoint(isolated, 'end', 100, 100, { target: isolatedEl, timeStamp: 130 });
        expect(isolated.touchAction).not.toBe('manipulation');
        expect(vi.getTimerCount()).toBe(1);
        isolatedQs.set({ enable: false });
        expect(isolated.touchAction).toBe('auto');
        expect(vi.getTimerCount()).toBe(0);
        isolated.destroy();
    });

    it('integrates with Hammer preset (disabled by default, touchAction, doubletap, Press, and Pan)', () => {
        vi.useFakeTimers();
        hammer = new Hammer(el);

        // 1. Disabled by default like Pinch/Rotate; preserves native vertical scroll touch-action
        expect(hammer.get('quickscale')?.options.enable).toBe(false);
        expect(hammer.touchAction).toBe('pan-y pinch-zoom');

        // Standalone QuickScale stays 'manipulation' while idle, switches to 'pan-x' only while primed/active, and restores cleanly
        const standaloneEl = createHitArea();
        const standalone = new Manager(standaloneEl, { recognizers: [new QuickScale({ interval: 300 })] });
        const expectedBlocking = CSS.supports('touch-action', 'pan-x pinch-zoom') ? 'pan-x pinch-zoom' : 'pan-x';
        expect(standalone.touchAction).toBe('manipulation');
        // After priming tap: switches to blocking vertical scroll
        feedPoint(standalone, 'start', 100, 100, { target: standaloneEl, timeStamp: 10 });
        feedPoint(standalone, 'end', 100, 100, { target: standaloneEl, timeStamp: 40 });
        expect(standalone.touchAction).toBe(expectedBlocking);
        // After interval expires without 2nd touch: reverts back to 'manipulation'
        vi.advanceTimersByTime(300);
        expect(standalone.touchAction).toBe('manipulation');
        // Distant 2nd touch restores 'manipulation' immediately
        feedPoint(standalone, 'start', 100, 100, { target: standaloneEl, timeStamp: 400 });
        feedPoint(standalone, 'end', 100, 100, { target: standaloneEl, timeStamp: 430 });
        expect(standalone.touchAction).toBe(expectedBlocking);
        feedPoint(standalone, 'start', 200, 100, { target: standaloneEl, timeStamp: 500 });
        expect(standalone.touchAction).toBe('manipulation');
        feedPoint(standalone, 'end', 200, 100, { target: standaloneEl, timeStamp: 530 });
        // Destroy while primed restores inline touch-action cleanly (no re-apply during destroy)
        feedPoint(standalone, 'start', 100, 100, { target: standaloneEl, timeStamp: 600 });
        feedPoint(standalone, 'end', 100, 100, { target: standaloneEl, timeStamp: 630 });
        expect(standalone.touchAction).toBe(expectedBlocking);
        standalone.destroy();
        expect(standaloneEl.style.touchAction).toBe('');

        // Enabling QuickScale on Hammer preset keeps 'pan-y pinch-zoom' while idle and switches to 'none' only after priming tap
        hammer.get('quickscale')?.set({ enable: true });
        expect(hammer.touchAction).toBe('pan-y pinch-zoom');

        const events = recordEvents(hammer, 'quickscalestart quickscaleend doubletap panstart press');

        // 2. Normal doubletap switches touch-action during priming, restores on lift, and does NOT re-prime for immediate Pan
        primeTap(hammer, 100, 100, 10, 30);
        expect(hammer.touchAction).toBe('none');
        primeTap(hammer, 100, 100, 100, 30);
        expect(hammer.touchAction).toBe('pan-y pinch-zoom');
        // Immediate drag right after doubletap (<300ms) triggers Pan, not QuickScale
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 180 });
        feedPoint(hammer, 'move', 160, 140, { target: el, timeStamp: 200 });
        feedPoint(hammer, 'end', 160, 140, { target: el, timeStamp: 210 });
        expect(events).toEqual(['doubletap', 'panstart']);

        // 3. Tap -> touch down -> pause past Press default time (251ms) -> vertical drag: Press yields, QuickScale wins, touchAction restores on end
        events.length = 0;
        primeTap(hammer, 100, 100, 600, 30);
        expect(hammer.touchAction).toBe('none');
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 700 });
        vi.advanceTimersByTime(300);
        expect(hammer.touchAction).toBe('none');
        feedPoint(hammer, 'move', 100, 260, { target: el, timeStamp: 1000 });
        expect(hammer.touchAction).toBe('none');
        feedPoint(hammer, 'end', 100, 260, { target: el, timeStamp: 1020 });
        expect(hammer.touchAction).toBe('pan-y pinch-zoom');
        expect(events).toEqual(['quickscalestart', 'quickscaleend']);

        // 4. Normal 1-finger long press still fires Press normally
        events.length = 0;
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 1500 });
        vi.advanceTimersByTime(260);
        feedPoint(hammer, 'end', 100, 100, { target: el, timeStamp: 1760 });
        expect(events).toEqual(['press']);

        // 5. Works cleanly ahead of Pan({ direction: 'all' }) and with tap.requireFailure('quickscale')
        hammer.destroy();
        hammer = new Hammer(el);
        hammer.get('quickscale')?.set({ enable: true });
        hammer.get('pan')?.set({ direction: 'all' });
        hammer.get('tap')?.requireFailure('quickscale');
        const mapEvents = recordEvents(hammer, 'tap quickscalestart quickscaleend panstart');

        primeTap(hammer, 100, 100, 10, 30);
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 100 });
        feedPoint(hammer, 'move', 100, 260, { target: el, timeStamp: 120 });
        feedPoint(hammer, 'end', 100, 260, { target: el, timeStamp: 140 });
        vi.advanceTimersByTime(400);
        expect(mapEvents).toEqual(['quickscalestart', 'quickscaleend']);

        // Standalone single tap still fires after interval
        mapEvents.length = 0;
        primeTap(hammer, 100, 100, 800, 30);
        vi.advanceTimersByTime(400);
        expect(mapEvents).toEqual(['tap']);

        // Standalone Pan({ direction: 'all' }) still works vertically without a priming tap
        const verticalPan = new Manager(createHitArea(), { recognizers: [new QuickScale(), new Pan({ direction: 'all' })] });
        const verticalEvents = recordEvents(verticalPan, 'quickscalestart panstart');
        feedPoint(verticalPan, 'start', 100, 100, { target: verticalPan.element, timeStamp: 10 });
        feedPoint(verticalPan, 'move', 100, 200, { target: verticalPan.element, timeStamp: 20 });
        feedPoint(verticalPan, 'end', 100, 200, { target: verticalPan.element, timeStamp: 30 });
        expect(verticalEvents).toEqual(['panstart']);
        verticalPan.destroy();
    });

    it('handles soft stop(), center mutation isolation, upward non-zero threshold, stale armed sessions, jank races, and pointerType rules', () => {
        vi.useFakeTimers();

        // 1. Upward drag crossing non-zero threshold computes negative anchorY offset cleanly (no jump)
        hammer = new Manager(el, { recognizers: [new QuickScale({ threshold: 10, sensitivity: 150 })] });
        let upScale = 0;
        hammer.on('quickscaleend', (ev) => {
            upScale = ev.scale;
        });
        primeTap(hammer, 100, 300, 10, 30);
        feedPoint(hammer, 'start', 100, 300, { target: el, timeStamp: 100 });
        feedPoint(hammer, 'move', 100, 140, { target: el, timeStamp: 110 }); // anchorY = 290, dy = -150 -> 0.5x
        feedPoint(hammer, 'end', 100, 140, { target: el, timeStamp: 120 });
        expect(upScale).toBeCloseTo(0.5, 6);
        hammer.destroy();

        // 2. Soft mc.stop() inside quickscalestart, panstart, and priming tap immediately restores touch-action and recovers cleanly
        hammer = new Manager(el, { recognizers: [new QuickScale()] });
        let stopOnce = true;
        const postStopEvents: string[] = [];
        hammer.on('quickscalestart', () => {
            postStopEvents.push('quickscalestart');
            if (stopOnce) {
                stopOnce = false;
                hammer!.stop();
            }
        });
        hammer.on('quickscaleend', () => postStopEvents.push('quickscaleend'));
        primeTap(hammer, 100, 100, 10, 30);
        expect(hammer.touchAction).not.toBe('manipulation');
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 100 });
        feedPoint(hammer, 'move', 100, 160, { target: el, timeStamp: 110 });
        expect(hammer.touchAction).toBe('manipulation');
        expect(el.style.touchAction).toBe('manipulation');
        feedPoint(hammer, 'end', 100, 160, { target: el, timeStamp: 120 });
        expect(hammer.touchAction).toBe('manipulation');
        // Fresh QuickScale session works cleanly after soft stop()
        postStopEvents.length = 0;
        primeTap(hammer, 100, 100, 400, 30);
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 500 });
        feedPoint(hammer, 'move', 100, 260, { target: el, timeStamp: 510 });
        feedPoint(hammer, 'end', 100, 260, { target: el, timeStamp: 520 });
        expect(postStopEvents).toEqual(['quickscalestart', 'quickscaleend']);
        expect(hammer.touchAction).toBe('manipulation');
        hammer.destroy();

        hammer = new Hammer(el);
        hammer.get('quickscale')?.set({ enable: true });
        hammer.on('panstart', () => {
            hammer!.stop();
        });
        primeTap(hammer, 100, 100, 10, 30);
        expect(hammer.touchAction).toBe('none');
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 100 });
        feedPoint(hammer, 'move', 140, 100, { target: el, timeStamp: 110 }); // horizontal pan triggers soft stop while qs armed
        expect(hammer.touchAction).toBe('pan-y pinch-zoom');
        expect(el.style.touchAction).toBe('pan-y pinch-zoom');
        feedPoint(hammer, 'end', 140, 100, { target: el, timeStamp: 120 });
        expect(hammer.touchAction).toBe('pan-y pinch-zoom');
        hammer.destroy();

        hammer = new Hammer(el);
        hammer.get('quickscale')?.set({ enable: true });
        const tapStopEvents = recordEvents(hammer, 'quickscalestart');
        hammer.on('tap', () => {
            hammer!.stop();
        });
        primeTap(hammer, 100, 100, 10, 30);
        expect(hammer.touchAction).toBe('pan-y pinch-zoom');
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 100 });
        feedPoint(hammer, 'move', 100, 260, { target: el, timeStamp: 110 });
        feedPoint(hammer, 'end', 100, 260, { target: el, timeStamp: 120 });
        expect(tapStopEvents).toEqual([]);
        hammer.destroy();

        // 3. Mutating ev.center inside tap and quickscalestart does not corrupt posThreshold or subsequent events
        hammer = new Hammer(el);
        hammer.get('quickscale')?.set({ enable: true });
        hammer.on('tap', (ev) => {
            (ev.center as { x: number; y: number }).x = -999;
        });
        const centers: Array<{ type: string; x: number; y: number }> = [];
        for (const name of ['quickscalestart', 'quickscale', 'quickscalemove', 'quickscaleend'] as const) {
            hammer.on(name, (ev) => {
                centers.push({ type: ev.type, x: ev.center.x, y: ev.center.y });
                (ev.center as { x: number; y: number }).x -= 50;
            });
        }
        primeTap(hammer, 120, 180, 10, 30);
        feedPoint(hammer, 'start', 120, 180, { target: el, timeStamp: 100 });
        feedPoint(hammer, 'move', 120, 260, { target: el, timeStamp: 110 });
        feedPoint(hammer, 'move', 120, 300, { target: el, timeStamp: 120 });
        feedPoint(hammer, 'end', 120, 300, { target: el, timeStamp: 130 });
        expect(centers.length).toBeGreaterThanOrEqual(6);
        for (const c of centers) {
            expect(c.x).toBe(120);
            expect(c.y).toBe(180);
        }
        hammer.destroy();

        // 4. Unexpected phase === 'start' while armed disarms instead of leaking stale anchor across pointerTypes
        const qsStale = new QuickScale();
        hammer = new Manager(el, { recognizers: [qsStale] });
        const staleEvents = recordEvents(hammer, 'quickscalestart');
        primeTap(hammer, 100, 100, 10, 30);
        feedInput(hammer, 'start', [{ pointerId: 1, clientX: 100, clientY: 100, pointerType: 'touch' }], undefined, { target: el, timeStamp: 100 });
        expect(qsStale.state).toBe('pending');
        // Unended touch pointerId 1 followed by mouse pointerId 1 far away
        feedInput(hammer, 'start', [{ pointerId: 1, clientX: 300, clientY: 300, pointerType: 'mouse' }], undefined, { target: el, timeStamp: 5000 });
        feedInput(hammer, 'move', [{ pointerId: 1, clientX: 300, clientY: 460, pointerType: 'mouse' }], undefined, { target: el, timeStamp: 5020 });
        feedInput(hammer, 'end', [{ pointerId: 1, clientX: 300, clientY: 460, pointerType: 'mouse' }], undefined, { target: el, timeStamp: 5040 });
        expect(staleEvents).toEqual([]);
        hammer.destroy();

        // 5. interval <= 0 never primes (and clears blocking touch-action if set dynamically); jank races & backwards clock
        const qsInterval = new QuickScale({ interval: 5000 });
        hammer = new Manager(el, { recognizers: [qsInterval] });
        primeTap(hammer, 100, 100, 10, 30);
        expect(hammer.touchAction).not.toBe('manipulation');
        qsInterval.set({ interval: 0 });
        expect(hammer.touchAction).toBe('manipulation');
        primeTap(hammer, 100, 100, 100, 30);
        expect(hammer.touchAction).toBe('manipulation');
        hammer.destroy();

        hammer = new Manager(el, { recognizers: [new QuickScale({ interval: 0 })] });
        primeTap(hammer, 100, 100, 10, 30);
        expect(hammer.touchAction).toBe('manipulation');
        expect(vi.getTimerCount()).toBe(0);
        hammer.destroy();

        hammer = new Manager(el, { recognizers: [new QuickScale({ interval: 300 })] });
        const jankEvents = recordEvents(hammer, 'quickscalestart quickscaleend');
        primeTap(hammer, 100, 100, 10, 30); // tapTime = 40
        vi.advanceTimersByTime(310); // timer restores touch-action
        expect(hammer.touchAction).toBe('manipulation');
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 290 }); // dt = 250 < 300
        expect(hammer.touchAction).not.toBe('manipulation');
        feedPoint(hammer, 'move', 100, 260, { target: el, timeStamp: 310 });
        feedPoint(hammer, 'end', 100, 260, { target: el, timeStamp: 320 });
        expect(jankEvents).toEqual(['quickscalestart', 'quickscaleend']);
        expect(hammer.touchAction).toBe('manipulation');

        jankEvents.length = 0;
        primeTap(hammer, 100, 100, 500, 30); // tapTime = 530
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 400 }); // dt < 0
        feedPoint(hammer, 'move', 100, 260, { target: el, timeStamp: 410 });
        feedPoint(hammer, 'end', 100, 260, { target: el, timeStamp: 420 });
        expect(jankEvents).toEqual([]);
        hammer.destroy();

        // 6. Mouse priming avoids touch-action churn & timers, while mouse QuickScale still works and mismatched pointerTypes are rejected
        hammer = new Manager(el, { recognizers: [new QuickScale()] });
        const ptEvents = recordEvents(hammer, 'quickscalestart quickscaleend');
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 10, pointerType: 'mouse' });
        feedPoint(hammer, 'end', 100, 100, { target: el, timeStamp: 40, pointerType: 'mouse' });
        expect(hammer.touchAction).toBe('manipulation');
        expect(vi.getTimerCount()).toBe(0);
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 100, pointerType: 'touch' });
        feedPoint(hammer, 'move', 100, 260, { target: el, timeStamp: 110, pointerType: 'touch' });
        feedPoint(hammer, 'end', 100, 260, { target: el, timeStamp: 120, pointerType: 'touch' });
        expect(ptEvents).toEqual([]);
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 500, pointerType: 'mouse' });
        feedPoint(hammer, 'end', 100, 100, { target: el, timeStamp: 530, pointerType: 'mouse' });
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 590, pointerType: 'mouse' });
        expect(hammer.touchAction).toBe('manipulation');
        feedPoint(hammer, 'move', 100, 260, { target: el, timeStamp: 610, pointerType: 'mouse' });
        feedPoint(hammer, 'end', 100, 260, { target: el, timeStamp: 620, pointerType: 'mouse' });
        expect(ptEvents).toEqual(['quickscalestart', 'quickscaleend']);
        hammer.destroy();

        // 7. Hammer preset order ([rotate, pinch, quickscale]) hands off cleanly to Pinch on 2nd pointer
        hammer = new Hammer(el);
        hammer.get('pinch')?.set({ enable: true, threshold: 0.1 });
        hammer.get('quickscale')?.set({ enable: true });
        const handoff = recordEvents(hammer, 'quickscalestart quickscalecancel pinchstart');
        primeTap(hammer, 100, 100, 10, 30);
        const p1a = { pointerId: 1, clientX: 100, clientY: 100 };
        const p1b = { pointerId: 1, clientX: 100, clientY: 180 };
        const p2a = { pointerId: 2, clientX: 200, clientY: 180 };
        const p2b = { pointerId: 2, clientX: 260, clientY: 180 };
        feedInput(hammer, 'start', [p1a], [p1a], { target: el, timeStamp: 100 });
        feedInput(hammer, 'move', [p1b], [p1b], { target: el, timeStamp: 110 });
        feedInput(hammer, 'start', [p1b, p2a], [p2a], { target: el, timeStamp: 120 });
        feedInput(hammer, 'move', [p1b, p2b], [p2b], { target: el, timeStamp: 130 });
        expect(handoff).toEqual(['quickscalestart', 'quickscalecancel', 'pinchstart']);
        hammer.destroy();

        // 8. Angled vertical drags win ahead of Pan({ direction: 'all' }) without scale jump; horizontal drags still Pan
        hammer = new Hammer(el);
        hammer.get('quickscale')?.set({ enable: true });
        hammer.get('pan')?.set({ direction: 'all' });
        const angledEvents: Array<{ type: string; scale?: number }> = [];
        hammer.on('quickscalestart', (ev) => angledEvents.push({ type: ev.type, scale: ev.scale }));
        hammer.on('quickscaleend', (ev) => angledEvents.push({ type: ev.type, scale: ev.scale }));
        hammer.on('panstart', () => angledEvents.push({ type: 'panstart' }));

        // ~17deg downward thumb drag: distance=10.25 > 10 while |deltaY|=9.8 < 10
        primeTap(hammer, 100, 100, 10, 30);
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 100 });
        feedPoint(hammer, 'move', 101, 104, { target: el, timeStamp: 110 });
        feedPoint(hammer, 'move', 103, 109.8, { target: el, timeStamp: 120 });
        feedPoint(hammer, 'move', 106, 259.8, { target: el, timeStamp: 130 });
        feedPoint(hammer, 'end', 106, 259.8, { target: el, timeStamp: 140 });
        expect(angledEvents.map((e) => e.type)).toEqual(['quickscalestart', 'quickscaleend']);
        expect(angledEvents[0].scale).toBeCloseTo(1, 6);
        expect(angledEvents[1].scale).toBeCloseTo(2, 6);

        // ~17deg upward thumb drag: distance=10.25 > 10 while |deltaY|=9.8 < 10
        angledEvents.length = 0;
        primeTap(hammer, 100, 300, 500, 30);
        feedPoint(hammer, 'start', 100, 300, { target: el, timeStamp: 590 });
        feedPoint(hammer, 'move', 97, 290.2, { target: el, timeStamp: 600 });
        feedPoint(hammer, 'move', 94, 140.2, { target: el, timeStamp: 610 });
        feedPoint(hammer, 'end', 94, 140.2, { target: el, timeStamp: 620 });
        expect(angledEvents.map((e) => e.type)).toEqual(['quickscalestart', 'quickscaleend']);
        expect(angledEvents[0].scale).toBeCloseTo(1, 6);
        expect(angledEvents[1].scale).toBeCloseTo(0.5, 6);

        // Predominantly horizontal drag after priming tap yields to Pan
        angledEvents.length = 0;
        primeTap(hammer, 100, 100, 1000, 30);
        feedPoint(hammer, 'start', 100, 100, { target: el, timeStamp: 1090 });
        feedPoint(hammer, 'move', 112, 104, { target: el, timeStamp: 1100 });
        feedPoint(hammer, 'move', 160, 112, { target: el, timeStamp: 1110 });
        feedPoint(hammer, 'end', 160, 112, { target: el, timeStamp: 1120 });
        expect(angledEvents.map((e) => e.type)).toEqual(['panstart']);
    });
});
