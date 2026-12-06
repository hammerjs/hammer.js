import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { utils } from '../../helpers/utils.js';

describe('QuickScale Gesture', () => {
    let el;
    let hammer = null;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        el = utils.createHitArea();
    });

    afterEach(() => {
        if (hammer) {
            hammer.destroy();
            hammer = null;
        }
        vi.useRealTimers();
    });

    function feedAt(mgr, eventType, pointers, changedPointers, opts = {}) {
        const { timeStamp, pointerType = 'touch', target = el } = opts;
        if (timeStamp !== undefined) {
            vi.setSystemTime(10_000 + timeStamp);
        }
        $H.inputHandler(mgr, eventType, {
            pointers,
            changedPointers: changedPointers || pointers,
            pointerType,
            srcEvent: utils.createSrcEvent({ target, timeStamp: timeStamp ?? 0 }),
        });
    }

    function feedPt(mgr, eventType, x, y, opts = {}) {
        feedAt(mgr, eventType, [{ pointerId: 1, clientX: x, clientY: y }], null, opts);
    }

    function primeTap(mgr, x, y, startTime = 10, duration = 40, opts = {}) {
        feedPt(mgr, $H.INPUT_START, x, y, { ...opts, timeStamp: startTime });
        feedPt(mgr, $H.INPUT_END, x, y, { ...opts, timeStamp: startTime + duration });
    }

    it('scales exponentially on tap + vertical drag while locking ev.center to the priming tap anchor', () => {
        const qs = new Hammer.QuickScale();
        hammer = new Hammer.Manager(el);
        hammer.add(qs);
        const events = [];
        for (const name of ['quickscalestart', 'quickscalemove', 'quickscale', 'quickscaleend']) {
            hammer.on(name, (ev) => {
                events.push({ type: ev.type, scale: ev.scale, x: ev.center.x, y: ev.center.y });
            });
        }

        // Session 1: priming tap at (120, 200)
        primeTap(hammer, 120, 200, 10, 40);
        expect(events).toEqual([]);

        // Session 2: touch down within interval (50 -> 150ms) and posThreshold ((124, 205), ~6.4px away)
        feedPt(hammer, $H.INPUT_START, 124, 205, { timeStamp: 150 });
        expect(qs.state).toBe(Hammer.STATE_PENDING);
        expect(events).toEqual([]);

        // Below vertical threshold (10px): stays pending
        feedPt(hammer, $H.INPUT_MOVE, 124, 215, { timeStamp: 160 });
        expect(qs.state).toBe(Hammer.STATE_PENDING);
        expect(events).toEqual([]);

        // Cross threshold downward: anchorY = 205 + 10 = 215; at y = 365 -> dy = 150 -> scale = 2.0
        feedPt(hammer, $H.INPUT_MOVE, 140, 365, { timeStamp: 170 });
        // Back to anchorY (215) -> scale = 1.0
        feedPt(hammer, $H.INPUT_MOVE, 145, 215, { timeStamp: 180 });
        // Up 150px above anchorY (65) -> scale = 0.5
        feedPt(hammer, $H.INPUT_MOVE, 130, 65, { timeStamp: 190 });
        // Release at y = 65 -> quickscaleend with final scale 0.5
        feedPt(hammer, $H.INPUT_END, 130, 65, { timeStamp: 200 });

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

    it('supports negative sensitivity (drag up zooms in) and threshold: 0', () => {
        hammer = new Hammer.Manager(el, {
            recognizers: [[Hammer.QuickScale, { sensitivity: -150, threshold: 0 }]],
        });
        const scales = [];
        hammer.on('quickscale', (ev) => scales.push(ev.scale));

        primeTap(hammer, 100, 300, 10, 30);
        feedPt(hammer, $H.INPUT_START, 100, 300, { timeStamp: 100 });
        feedPt(hammer, $H.INPUT_MOVE, 100, 150, { timeStamp: 110 }); // up 150px -> 2x
        feedPt(hammer, $H.INPUT_MOVE, 100, 450, { timeStamp: 120 }); // down 150px -> 0.5x
        feedPt(hammer, $H.INPUT_END, 100, 450, { timeStamp: 130 });

        expect(scales).toHaveLength(3);
        expect(scales[0]).toBeCloseTo(2, 6);
        expect(scales[1]).toBeCloseTo(0.5, 6);
        expect(scales[2]).toBeCloseTo(0.5, 6);
    });

    it('rejects expired interval, distant second touch, invalid priming gestures, and unprimed drags', () => {
        hammer = new Hammer.Manager(el, { recognizers: [[Hammer.QuickScale]] });
        const events = utils.recordEvents(hammer, 'quickscalestart quickscaleend');

        // 1. Normal single drag without priming tap
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 10 });
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { timeStamp: 20 });
        feedPt(hammer, $H.INPUT_END, 100, 260, { timeStamp: 30 });

        // 2. Expired interval (>= 300ms after tap end)
        primeTap(hammer, 100, 100, 100, 40); // ends at 140
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 450 }); // 310ms later
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { timeStamp: 460 });
        feedPt(hammer, $H.INPUT_END, 100, 260, { timeStamp: 470 });

        // 3. Second touch too far away (>= posThreshold 25px)
        primeTap(hammer, 100, 100, 600, 40);
        feedPt(hammer, $H.INPUT_START, 130, 100, { timeStamp: 700 }); // 30px away
        feedPt(hammer, $H.INPUT_MOVE, 130, 260, { timeStamp: 710 });
        feedPt(hammer, $H.INPUT_END, 130, 260, { timeStamp: 720 });

        // 4. Priming touch held too long (>= time 250ms)
        primeTap(hammer, 100, 100, 900, 260);
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 1200 });
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { timeStamp: 1210 });
        feedPt(hammer, $H.INPUT_END, 100, 260, { timeStamp: 1220 });

        // 5. Priming touch moved too far (>= tapThreshold 9px)
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 1400 });
        feedPt(hammer, $H.INPUT_MOVE, 112, 100, { timeStamp: 1410 });
        feedPt(hammer, $H.INPUT_END, 112, 100, { timeStamp: 1420 });
        feedPt(hammer, $H.INPUT_START, 112, 100, { timeStamp: 1480 });
        feedPt(hammer, $H.INPUT_MOVE, 112, 260, { timeStamp: 1490 });
        feedPt(hammer, $H.INPUT_END, 112, 260, { timeStamp: 1500 });

        // 6. Multi-pointer tap does not prime
        const f1 = { pointerId: 1, clientX: 100, clientY: 100 };
        const f2 = { pointerId: 2, clientX: 140, clientY: 100 };
        feedAt(hammer, $H.INPUT_START, [f1, f2], [f1, f2], { timeStamp: 1700 });
        feedAt(hammer, $H.INPUT_END, [f1, f2], [f2], { timeStamp: 1715 });
        feedAt(hammer, $H.INPUT_END, [f1], [f1], { timeStamp: 1720 });
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 1780 });
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { timeStamp: 1790 });
        feedPt(hammer, $H.INPUT_END, 100, 260, { timeStamp: 1800 });

        expect(events).toEqual([]);
    });

    it('cancels cleanly on cancel or second pointer and hands off to Pinch', () => {
        const qs = new Hammer.QuickScale();
        const pinch = new Hammer.Pinch({ enable: true, threshold: 0.1 });
        hammer = new Hammer.Manager(el);
        hammer.add([qs, pinch]);
        const events = [];
        let cancelledAnchor = null;
        let cancelledScale = 0;

        hammer.on('quickscalestart quickscalecancel pinchstart', (ev) => events.push(ev.type));
        hammer.on('quickscalecancel', (ev) => {
            cancelledAnchor = { ...ev.center };
            cancelledScale = ev.scale;
        });

        // 1. Cancel while armed (pending) emits nothing
        primeTap(hammer, 100, 100, 10, 30);
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 100 });
        expect(qs.state).toBe(Hammer.STATE_PENDING);
        feedPt(hammer, $H.INPUT_CANCEL, 100, 100, { timeStamp: 110 });
        expect(events).toEqual([]);

        // 2. Cancel while active emits quickscalecancel with last scale & tap anchor
        primeTap(hammer, 80, 90, 300, 30);
        feedPt(hammer, $H.INPUT_START, 80, 90, { timeStamp: 400 });
        feedPt(hammer, $H.INPUT_MOVE, 80, 250, { timeStamp: 410 }); // scale = 2
        feedPt(hammer, $H.INPUT_CANCEL, 80, 250, { timeStamp: 420 });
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
        feedAt(hammer, $H.INPUT_START, [p1Start], [p1Start], { timeStamp: 800 });
        feedAt(hammer, $H.INPUT_MOVE, [p1Moved], [p1Moved], { timeStamp: 810 });
        feedAt(hammer, $H.INPUT_START, [p1Moved, p2Down], [p2Down], { timeStamp: 820 });
        feedAt(hammer, $H.INPUT_MOVE, [p1Moved, p2Spread], [p2Spread], { timeStamp: 830 });
        expect(events).toEqual(['quickscalestart', 'quickscalecancel', 'pinchstart']);

        // 4. Adding a second pointer while armed (pending) disarms cleanly and hands off to Pinch
        events.length = 0;
        feedAt(hammer, $H.INPUT_END, [p1Moved, p2Spread], [p1Moved, p2Spread], { timeStamp: 850 });
        primeTap(hammer, 100, 100, 1200, 30);
        feedAt(hammer, $H.INPUT_START, [p1Start], [p1Start], { timeStamp: 1300 });
        expect(qs.state).toBe(Hammer.STATE_PENDING);
        feedAt(hammer, $H.INPUT_START, [p1Start, p2Down], [p2Down], { timeStamp: 1310 });
        expect(qs.state).toBe(Hammer.STATE_FAILED);
        feedAt(hammer, $H.INPUT_MOVE, [p1Start, p2Spread], [p2Spread], { timeStamp: 1320 });
        expect(events).toEqual(['pinchstart']);

        // 5. stop(true) and set({ enable: false }) while primed cancel timers and restore touch-action cleanly
        const isolatedEl = utils.createHitArea();
        const isolatedQs = new Hammer.QuickScale({ interval: 300 });
        const isolated = new Hammer.Manager(isolatedEl);
        isolated.add(isolatedQs);
        feedPt(isolated, $H.INPUT_START, 100, 100, { target: isolatedEl, timeStamp: 1500 });
        feedPt(isolated, $H.INPUT_END, 100, 100, { target: isolatedEl, timeStamp: 1530 });
        expect(isolated.touchAction.actions).toBe('none');
        expect(vi.getTimerCount()).toBe(1);
        isolated.stop(true);
        expect(isolated.touchAction.actions).toBe('manipulation');
        expect(vi.getTimerCount()).toBe(0);

        feedPt(isolated, $H.INPUT_START, 100, 100, { target: isolatedEl, timeStamp: 1600 });
        feedPt(isolated, $H.INPUT_END, 100, 100, { target: isolatedEl, timeStamp: 1630 });
        expect(isolated.touchAction.actions).toBe('none');
        expect(vi.getTimerCount()).toBe(1);
        isolatedQs.set({ enable: false });
        expect(isolated.touchAction.actions).toBe('auto');
        expect(vi.getTimerCount()).toBe(0);
        isolated.destroy();
    });

    it('integrates with Hammer preset (disabled by default, touchAction, doubletap, Press, and Pan)', () => {
        hammer = new Hammer(el);

        // 1. Disabled by default like Pinch/Rotate; preserves native vertical scroll touch-action
        expect(hammer.get('quickscale').options.enable).toBe(false);
        expect(hammer.touchAction.actions).toBe('pan-y pinch-zoom');

        // Standalone QuickScale stays 'manipulation' while idle, switches to 'none' only while primed/active
        const standaloneEl = utils.createHitArea();
        const standalone = new Hammer.Manager(standaloneEl, {
            recognizers: [[Hammer.QuickScale, { interval: 300 }]],
        });
        expect(standalone.touchAction.actions).toBe('manipulation');
        primeTap(standalone, 100, 100, 10, 30, { target: standaloneEl });
        expect(standalone.touchAction.actions).toBe('none');
        vi.advanceTimersByTime(300);
        expect(standalone.touchAction.actions).toBe('manipulation');

        // Distant 2nd touch restores 'manipulation' immediately
        primeTap(standalone, 100, 100, 400, 30, { target: standaloneEl });
        expect(standalone.touchAction.actions).toBe('none');
        feedPt(standalone, $H.INPUT_START, 200, 100, { target: standaloneEl, timeStamp: 500 });
        expect(standalone.touchAction.actions).toBe('manipulation');
        feedPt(standalone, $H.INPUT_END, 200, 100, { target: standaloneEl, timeStamp: 530 });

        // Destroy while primed restores inline touch-action cleanly (no re-apply during destroy)
        primeTap(standalone, 100, 100, 600, 30, { target: standaloneEl });
        expect(standalone.touchAction.actions).toBe('none');
        standalone.destroy();
        expect(standaloneEl.style.touchAction).toBe('');

        // Non-native touch-action target (document with TouchInput) keeps priming across passive listener rebind
        const docMgr = new Hammer.Manager(document, {
            inputClass: Hammer.TouchInput,
            recognizers: [[Hammer.QuickScale, { interval: 300 }]],
        });
        const docEvents = utils.recordEvents(docMgr, 'quickscalestart quickscaleend');
        primeTap(docMgr, 100, 100, 700, 30, { target: el });
        expect(docMgr.touchAction.actions).toBe('none');
        feedPt(docMgr, $H.INPUT_START, 100, 100, { target: el, timeStamp: 780 });
        feedPt(docMgr, $H.INPUT_MOVE, 100, 260, { target: el, timeStamp: 800 });
        feedPt(docMgr, $H.INPUT_END, 100, 260, { target: el, timeStamp: 820 });
        expect(docEvents).toEqual(['quickscalestart', 'quickscaleend']);
        expect(docMgr.touchAction.actions).toBe('manipulation');
        docMgr.destroy();

        // Enabling QuickScale on Hammer preset keeps 'pan-y pinch-zoom' while idle and switches to 'none' after priming tap
        hammer.get('quickscale').set({ enable: true });
        expect(hammer.touchAction.actions).toBe('pan-y pinch-zoom');

        const events = utils.recordEvents(hammer, 'quickscalestart quickscaleend doubletap panstart press');

        // 2. Normal doubletap switches touch-action during priming, restores on lift, and does NOT re-prime for immediate vertical drag
        primeTap(hammer, 100, 100, 1000, 30);
        expect(hammer.touchAction.actions).toBe('none');
        primeTap(hammer, 100, 100, 1090, 30);
        expect(hammer.touchAction.actions).toBe('pan-y pinch-zoom');
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 1170 });
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { timeStamp: 1190 });
        feedPt(hammer, $H.INPUT_END, 100, 260, { timeStamp: 1200 });
        expect(events, 'vertical drag right after doubletap must not trigger quickscalestart').toEqual(['doubletap']);
        // Horizontal drag immediately after also yields to preset Pan
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 1250 });
        feedPt(hammer, $H.INPUT_MOVE, 160, 100, { timeStamp: 1270 });
        feedPt(hammer, $H.INPUT_END, 160, 100, { timeStamp: 1290 });
        expect(events).toEqual(['doubletap', 'panstart']);

        // 3. Tap -> touch down -> pause past Press default time (251ms) -> vertical drag: Press yields, QuickScale wins
        events.length = 0;
        primeTap(hammer, 100, 100, 1600, 30);
        expect(hammer.touchAction.actions).toBe('none');
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 1700 });
        vi.advanceTimersByTime(300);
        expect(hammer.touchAction.actions).toBe('none');
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { timeStamp: 2000 });
        expect(hammer.touchAction.actions).toBe('none');
        feedPt(hammer, $H.INPUT_END, 100, 260, { timeStamp: 2020 });
        expect(hammer.touchAction.actions).toBe('pan-y pinch-zoom');
        expect(events).toEqual(['quickscalestart', 'quickscaleend']);

        // 4. Normal 1-finger long press still fires Press normally
        events.length = 0;
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 2500 });
        vi.advanceTimersByTime(260);
        feedPt(hammer, $H.INPUT_END, 100, 100, { timeStamp: 2760 });
        expect(events).toEqual(['press']);

        // 5. Works cleanly ahead of Pan({ direction: DIRECTION_ALL }) and with tap.requireFailure('quickscale')
        hammer.destroy();
        hammer = new Hammer(el);
        hammer.get('quickscale').set({ enable: true });
        hammer.get('pan').set({ direction: Hammer.DIRECTION_ALL });
        hammer.get('tap').requireFailure('quickscale');
        const mapEvents = utils.recordEvents(hammer, 'tap quickscalestart quickscaleend panstart');

        primeTap(hammer, 100, 100, 3000, 30);
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 3090 });
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { timeStamp: 3110 });
        feedPt(hammer, $H.INPUT_END, 100, 260, { timeStamp: 3130 });
        vi.advanceTimersByTime(400);
        expect(mapEvents).toEqual(['quickscalestart', 'quickscaleend']);

        // Standalone single tap still fires after interval
        mapEvents.length = 0;
        primeTap(hammer, 100, 100, 3800, 30);
        vi.advanceTimersByTime(400);
        expect(mapEvents).toEqual(['tap']);

        // Standalone Pan({ direction: DIRECTION_ALL }) still works vertically without a priming tap
        const verticalEl = utils.createHitArea();
        const verticalPan = new Hammer.Manager(verticalEl, {
            recognizers: [[Hammer.QuickScale], [Hammer.Pan, { direction: Hammer.DIRECTION_ALL }]],
        });
        const verticalEvents = utils.recordEvents(verticalPan, 'quickscalestart panstart');
        feedPt(verticalPan, $H.INPUT_START, 100, 100, { target: verticalEl, timeStamp: 4500 });
        feedPt(verticalPan, $H.INPUT_MOVE, 100, 200, { target: verticalEl, timeStamp: 4520 });
        feedPt(verticalPan, $H.INPUT_END, 100, 200, { target: verticalEl, timeStamp: 4530 });
        expect(verticalEvents).toEqual(['panstart']);
        verticalPan.destroy();
    });

    it('handles soft stop(), upward non-zero threshold, angled/horizontal drags, stale armed sessions, jank races, and pointerType rules', () => {
        // 1. Upward drag crossing non-zero threshold computes negative anchorY offset cleanly (no jump)
        hammer = new Hammer.Manager(el, {
            recognizers: [[Hammer.QuickScale, { threshold: 10, sensitivity: 150 }]],
        });
        let upScale = 0;
        hammer.on('quickscaleend', (ev) => {
            upScale = ev.scale;
        });
        primeTap(hammer, 100, 300, 10, 30);
        feedPt(hammer, $H.INPUT_START, 100, 300, { timeStamp: 100 });
        feedPt(hammer, $H.INPUT_MOVE, 100, 140, { timeStamp: 110 }); // anchorY = 290, dy = -150 -> 0.5x
        feedPt(hammer, $H.INPUT_END, 100, 140, { timeStamp: 120 });
        expect(upScale).toBeCloseTo(0.5, 6);
        hammer.destroy();

        // 2. Non-forced mc.stop() inside quickscalestart, panstart, and priming tap immediately restores touch-action and recovers cleanly
        hammer = new Hammer.Manager(el, { recognizers: [[Hammer.QuickScale]] });
        let stopOnce = true;
        const postStopEvents = [];
        hammer.on('quickscalestart', () => {
            postStopEvents.push('quickscalestart');
            if (stopOnce) {
                stopOnce = false;
                hammer.stop();
            }
        });
        hammer.on('quickscaleend', () => postStopEvents.push('quickscaleend'));
        primeTap(hammer, 100, 100, 300, 30);
        expect(hammer.touchAction.actions).not.toBe('manipulation');
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 390 });
        feedPt(hammer, $H.INPUT_MOVE, 100, 160, { timeStamp: 400 });
        expect(hammer.touchAction.actions).toBe('manipulation');
        expect(el.style.touchAction).toBe('manipulation');
        feedPt(hammer, $H.INPUT_END, 100, 160, { timeStamp: 410 });
        expect(hammer.touchAction.actions).toBe('manipulation');

        // Fresh QuickScale session works cleanly after stop()
        postStopEvents.length = 0;
        primeTap(hammer, 100, 100, 700, 30);
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 790 });
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { timeStamp: 800 });
        feedPt(hammer, $H.INPUT_END, 100, 260, { timeStamp: 810 });
        expect(postStopEvents).toEqual(['quickscalestart', 'quickscaleend']);
        expect(hammer.touchAction.actions).toBe('manipulation');
        hammer.destroy();

        hammer = new Hammer(el);
        hammer.get('quickscale').set({ enable: true });
        hammer.on('panstart', () => {
            hammer.stop();
        });
        primeTap(hammer, 100, 100, 1100, 30);
        expect(hammer.touchAction.actions).toBe('none');
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 1190 });
        feedPt(hammer, $H.INPUT_MOVE, 140, 100, { timeStamp: 1200 });
        expect(hammer.touchAction.actions).toBe('pan-y pinch-zoom');
        expect(el.style.touchAction).toBe('pan-y pinch-zoom');
        feedPt(hammer, $H.INPUT_END, 140, 100, { timeStamp: 1210 });
        expect(hammer.touchAction.actions).toBe('pan-y pinch-zoom');
        hammer.destroy();

        hammer = new Hammer(el);
        hammer.get('quickscale').set({ enable: true });
        const tapStopEvents = utils.recordEvents(hammer, 'quickscalestart');
        hammer.on('tap', () => {
            hammer.stop();
        });
        primeTap(hammer, 100, 100, 1500, 30);
        expect(hammer.touchAction.actions).toBe('pan-y pinch-zoom');
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 1590 });
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { timeStamp: 1600 });
        feedPt(hammer, $H.INPUT_END, 100, 260, { timeStamp: 1610 });
        expect(tapStopEvents).toEqual([]);
        hammer.destroy();

        // 3. Unexpected INPUT_START while armed disarms cleanly
        const qsStale = new Hammer.QuickScale();
        hammer = new Hammer.Manager(el);
        hammer.add(qsStale);
        const staleEvents = utils.recordEvents(hammer, 'quickscalestart');
        primeTap(hammer, 100, 100, 2000, 30);
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 2090, pointerType: 'touch' });
        expect(qsStale.state).toBe(Hammer.STATE_PENDING);
        feedPt(hammer, $H.INPUT_START, 300, 300, { timeStamp: 5000, pointerType: 'mouse' });
        feedPt(hammer, $H.INPUT_MOVE, 300, 460, { timeStamp: 5020, pointerType: 'mouse' });
        feedPt(hammer, $H.INPUT_END, 300, 460, { timeStamp: 5040, pointerType: 'mouse' });
        expect(staleEvents).toEqual([]);
        hammer.destroy();

        // 4. primeTimer expiring before a valid timestamp still arms cleanly
        hammer = new Hammer.Manager(el, { recognizers: [[Hammer.QuickScale, { interval: 300 }]] });
        const jankEvents = utils.recordEvents(hammer, 'quickscalestart quickscaleend');
        primeTap(hammer, 100, 100, 6000, 30); // tapTime = 6030
        vi.advanceTimersByTime(310); // timer restores touch-action
        expect(hammer.touchAction.actions).toBe('manipulation');
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 6280 }); // dt = 250 < 300
        expect(hammer.touchAction.actions).not.toBe('manipulation');
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { timeStamp: 6300 });
        feedPt(hammer, $H.INPUT_END, 100, 260, { timeStamp: 6310 });
        expect(jankEvents).toEqual(['quickscalestart', 'quickscaleend']);
        expect(hammer.touchAction.actions).toBe('manipulation');
        hammer.destroy();

        // 5. Mouse priming avoids touch-action churn & timers, while mouse QuickScale still works and mismatched pointerTypes are rejected
        hammer = new Hammer.Manager(el, { recognizers: [[Hammer.QuickScale]] });
        const ptEvents = utils.recordEvents(hammer, 'quickscalestart quickscaleend');
        primeTap(hammer, 100, 100, 7000, 30, { pointerType: 'mouse' });
        expect(hammer.touchAction.actions).toBe('manipulation');
        expect(vi.getTimerCount()).toBe(0);
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 7090, pointerType: 'touch' });
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { timeStamp: 7100, pointerType: 'touch' });
        feedPt(hammer, $H.INPUT_END, 100, 260, { timeStamp: 7110, pointerType: 'touch' });
        expect(ptEvents).toEqual([]);
        primeTap(hammer, 100, 100, 7500, 30, { pointerType: 'mouse' });
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 7590, pointerType: 'mouse' });
        expect(hammer.touchAction.actions).toBe('manipulation');
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { timeStamp: 7610, pointerType: 'mouse' });
        feedPt(hammer, $H.INPUT_END, 100, 260, { timeStamp: 7620, pointerType: 'mouse' });
        expect(ptEvents).toEqual(['quickscalestart', 'quickscaleend']);
        hammer.destroy();

        // 6. Hammer preset order ([rotate, pinch, quickscale]) hands off cleanly to Pinch on 2nd pointer
        hammer = new Hammer(el);
        hammer.get('pinch').set({ enable: true, threshold: 0.1 });
        hammer.get('quickscale').set({ enable: true });
        const handoff = utils.recordEvents(hammer, 'quickscalestart quickscalecancel pinchstart');
        primeTap(hammer, 100, 100, 8000, 30);
        const p1a = { pointerId: 1, clientX: 100, clientY: 100 };
        const p1b = { pointerId: 1, clientX: 100, clientY: 180 };
        const p2a = { pointerId: 2, clientX: 200, clientY: 180 };
        const p2b = { pointerId: 2, clientX: 260, clientY: 180 };
        feedAt(hammer, $H.INPUT_START, [p1a], [p1a], { timeStamp: 8090 });
        feedAt(hammer, $H.INPUT_MOVE, [p1b], [p1b], { timeStamp: 8100 });
        feedAt(hammer, $H.INPUT_START, [p1b, p2a], [p2a], { timeStamp: 8110 });
        feedAt(hammer, $H.INPUT_MOVE, [p1b, p2b], [p2b], { timeStamp: 8120 });
        expect(handoff).toEqual(['quickscalestart', 'quickscalecancel', 'pinchstart']);
        hammer.destroy();

        // 7. Angled vertical drags and Pan({ direction: DIRECTION_ALL, threshold: 0 }) win cleanly for QuickScale
        hammer = new Hammer(el);
        hammer.get('quickscale').set({ enable: true });
        hammer.get('pan').set({ direction: Hammer.DIRECTION_ALL, threshold: 0 });
        const angledEvents = [];
        hammer.on('quickscalestart', (ev) => angledEvents.push({ type: ev.type, scale: ev.scale }));
        hammer.on('quickscaleend', (ev) => angledEvents.push({ type: ev.type, scale: ev.scale }));
        hammer.on('panstart', () => angledEvents.push({ type: 'panstart' }));

        primeTap(hammer, 100, 100, 9000, 30);
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 9090 });
        feedPt(hammer, $H.INPUT_MOVE, 101, 104, { timeStamp: 9100 });
        feedPt(hammer, $H.INPUT_MOVE, 103, 109.8, { timeStamp: 9110 });
        feedPt(hammer, $H.INPUT_MOVE, 106, 259.8, { timeStamp: 9120 });
        feedPt(hammer, $H.INPUT_END, 106, 259.8, { timeStamp: 9130 });
        expect(angledEvents.map((e) => e.type)).toEqual(['quickscalestart', 'quickscaleend']);
        expect(angledEvents[0].scale).toBeCloseTo(1, 6);
        expect(angledEvents[1].scale).toBeCloseTo(2, 6);

        angledEvents.length = 0;
        primeTap(hammer, 100, 300, 9500, 30);
        feedPt(hammer, $H.INPUT_START, 100, 300, { timeStamp: 9590 });
        feedPt(hammer, $H.INPUT_MOVE, 97, 290.2, { timeStamp: 9600 });
        feedPt(hammer, $H.INPUT_MOVE, 94, 140.2, { timeStamp: 9610 });
        feedPt(hammer, $H.INPUT_END, 94, 140.2, { timeStamp: 9620 });
        expect(angledEvents.map((e) => e.type)).toEqual(['quickscalestart', 'quickscaleend']);
        expect(angledEvents[0].scale).toBeCloseTo(1, 6);
        expect(angledEvents[1].scale).toBeCloseTo(0.5, 6);

        // Predominantly horizontal drag after priming tap yields to Pan
        angledEvents.length = 0;
        primeTap(hammer, 100, 100, 10_000, 30);
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 10_090 });
        feedPt(hammer, $H.INPUT_MOVE, 112, 104, { timeStamp: 10_100 });
        feedPt(hammer, $H.INPUT_MOVE, 160, 112, { timeStamp: 10_110 });
        feedPt(hammer, $H.INPUT_END, 160, 112, { timeStamp: 10_120 });
        expect(angledEvents.map((e) => e.type)).toEqual(['panstart']);
        hammer.destroy();

        // 8. Standalone QuickScale disarms immediately on horizontal drag past threshold
        const qsHoriz = new Hammer.QuickScale();
        hammer = new Hammer.Manager(el);
        hammer.add(qsHoriz);
        const horizEvents = utils.recordEvents(hammer, 'quickscalestart');
        primeTap(hammer, 100, 100, 11_000, 30);
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 11_090 });
        expect(hammer.touchAction.actions).not.toBe('manipulation');
        feedPt(hammer, $H.INPUT_MOVE, 130, 102, { timeStamp: 11_100 });
        expect(qsHoriz.state).toBe(Hammer.STATE_FAILED);
        expect(hammer.touchAction.actions).toBe('manipulation');
        feedPt(hammer, $H.INPUT_MOVE, 130, 260, { timeStamp: 11_110 });
        feedPt(hammer, $H.INPUT_END, 130, 260, { timeStamp: 11_120 });
        expect(horizEvents).toEqual([]);
    });

    it('rejects out-and-back Tap 1 priming, supports pen input, and clears _primeTimer when enable() throws on INPUT_END', () => {
        // 1. Out-and-back drag on Tap 1 must not prime QuickScale
        hammer = new Hammer.Manager(el, {
            recognizers: [[Hammer.QuickScale, { enable: true, interval: 300 }]]
        });
        const qs = hammer.get('quickscale');
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 1000 });
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { timeStamp: 1040 });
        feedPt(hammer, $H.INPUT_MOVE, 100, 102, { timeStamp: 1080 });
        feedPt(hammer, $H.INPUT_END, 100, 102, { timeStamp: 1100 });
        expect(qs._primeTimer, 'out-and-back drag does not arm _primeTimer').toBe(null);
        expect(hammer.touchAction.actions, 'touch-action stays manipulation').toBe('manipulation');

        // 2. Real pen input primes touch-action: none and recognizes zoom; pen<->touch mismatch fails
        const penEvents = [];
        hammer.on('quickscalestart quickscaleend', (ev) => penEvents.push({ type: ev.type, pointerType: ev.pointerType, scale: ev.scale }));
        feedPt(hammer, $H.INPUT_START, 100, 100, { pointerType: 'pen', timeStamp: 2000 });
        feedPt(hammer, $H.INPUT_END, 100, 100, { pointerType: 'pen', timeStamp: 2020 });
        expect(qs._primeTimer, 'pen tap arms _primeTimer').not.toBe(null);
        expect(hammer.touchAction.actions, 'pen tap upgrades touch-action to none').toBe('none');
        feedPt(hammer, $H.INPUT_START, 100, 100, { pointerType: 'pen', timeStamp: 2080 });
        feedPt(hammer, $H.INPUT_MOVE, 100, 260, { pointerType: 'pen', timeStamp: 2110 });
        feedPt(hammer, $H.INPUT_END, 100, 260, { pointerType: 'pen', timeStamp: 2120 });
        expect(penEvents.map((e) => e.type)).toEqual(['quickscalestart', 'quickscaleend']);
        expect(penEvents[0].pointerType).toBe('pen');
        expect(penEvents[1].scale).toBeCloseTo(2, 6);
        hammer.destroy();

        // 3. Throwing enable() during QuickScale priming touchAction.update() on INPUT_END cleans up _primeTimer
        let throwOnUpdate = false;
        hammer = new Hammer.Manager(el, {
            enable: () => {
                if (throwOnUpdate) {
                    throw new Error('enable boom during priming');
                }
                return true;
            },
            recognizers: [[Hammer.QuickScale, { enable: true, interval: 300 }]]
        });
        const qsThrow = hammer.get('quickscale');
        feedPt(hammer, $H.INPUT_START, 100, 100, { timeStamp: 3000 });
        throwOnUpdate = true;
        expect(() => {
            feedPt(hammer, $H.INPUT_END, 100, 100, { timeStamp: 3020 });
        }).toThrow('enable boom during priming');
        throwOnUpdate = false;
        expect(qsThrow._primeTimer, 'finally clears leaked _primeTimer on throw').toBe(null);
        expect(qsThrow._tap, 'finally clears leaked _tap on throw').toBe(null);
        expect(hammer.touchAction.actions, 'touch-action restored to manipulation after reset').toBe('manipulation');
    });
});
