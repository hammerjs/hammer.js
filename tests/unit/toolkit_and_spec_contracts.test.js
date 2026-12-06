import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { utils } from '../helpers/utils.js';

/**
 * Mandatory UI Toolkit Regression Suite (Ch. 20 §21.7.C), HCI/WCAG 2.2 Contracts (Ch. 03),
 * and Recognizer / Core Spec Contracts (T10–T27, Appendix A, QA audit H4 / M6–M11 / L5–L9).
 */

let el;
let trackedManagers = [];

function track(mc) {
    trackedManagers.push(mc);
    return mc;
}

beforeEach(() => {
    el = utils.createHitArea(null, { width: '400px', height: '300px' });
    trackedManagers = [];
});

afterEach(() => {
    while (trackedManagers.length > 0) {
        trackedManagers.pop().destroy();
    }
    vi.useRealTimers();
});

describe('Toolkit & Spec Contracts — A. Passing Browser/OS, Toolkit §21.7.C & HCI Contracts', () => {
    it('§21.7.C #2,#5,#6,#7: sub-100ms flick, ±2px×20 jitter, 50ms 0px pointercancel, and 1.5px×40 slow drift vs 500ms motionless Press', () => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);

        const mc = track(new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, { direction: Hammer.DIRECTION_ALL }],
                [Hammer.Swipe, { direction: Hammer.DIRECTION_ALL }, ['pan']],
                [Hammer.Press],
                [Hammer.Tap],
            ],
        }));
        const events = utils.recordEvents(mc, 'panstart panend pancancel swipe press pressup tap');

        // 1. §21.7.C #2: sub-100ms rapid flick (45ms, 45px -> 1.0 px/ms) triggers swipe
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 100 });
        vi.advanceTimersByTime(15);
        utils.feedPoint(mc, $H.INPUT_MOVE, 115, 100, { target: el, timeStamp: 115 });
        vi.advanceTimersByTime(15);
        utils.feedPoint(mc, $H.INPUT_MOVE, 130, 100, { target: el, timeStamp: 130 });
        vi.advanceTimersByTime(15);
        utils.feedPoint(mc, $H.INPUT_END, 145, 100, { target: el, timeStamp: 145 });
        expect(events).toContain('swipe');

        // 2. §21.7.C #5: stationary oscillating ±2px jitter × 20 frames (cumulative path 80px, displacement ≤ 2px) -> tap, no pan
        events.length = 0;
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 500 });
        for (let i = 1; i <= 20; i++) {
            vi.advanceTimersByTime(8);
            const jitter = (i % 2 === 0) ? 2 : -2;
            utils.feedPoint(mc, $H.INPUT_MOVE, 100 + jitter, 100 - jitter, { target: el, timeStamp: 500 + i * 8 });
        }
        vi.advanceTimersByTime(8);
        utils.feedPoint(mc, $H.INPUT_END, 100, 100, { target: el, timeStamp: 668 });
        expect(events).toEqual(['tap']);

        // 3. §21.7.C #6: pointercancel at 50ms, 0px movement emits neither tap nor press
        events.length = 0;
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 1000 });
        vi.advanceTimersByTime(50);
        utils.feedPoint(mc, $H.INPUT_CANCEL, 100, 100, { target: el, timeStamp: 1050 });
        vi.advanceTimersByTime(500);
        expect(events).toEqual([]);

        // 4. §21.7.C #7: slow 1.5px × 40 drift (60px total) cancels Press; motionless 500ms fires Press before native Android 500ms contextmenu (W12/CR-06)
        events.length = 0;
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 2000 });
        for (let i = 1; i <= 40; i++) {
            vi.advanceTimersByTime(10);
            utils.feedPoint(mc, $H.INPUT_MOVE, 100 + i * 1.5, 100, { target: el, timeStamp: 2000 + i * 10 });
        }
        utils.feedPoint(mc, $H.INPUT_END, 160, 100, { target: el, timeStamp: 2400 });
        expect(events).not.toContain('press');
        expect(events).toContain('panstart');

        events.length = 0;
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 3000 });
        vi.advanceTimersByTime(251);
        expect(events, 'Press fires at 251ms before Android Chrome 500ms contextmenu & without iOS contextmenu').toEqual(['press']);
        vi.advanceTimersByTime(249);
        utils.feedPoint(mc, $H.INPUT_END, 100, 100, { target: el, timeStamp: 3500 });
        expect(events).toEqual(['press', 'pressup']);
    });

    it('§21.7.C #10–#12, Ch.03 (Kulik 2012, Hoober 2017, WCAG 2.2 SC 2.5.2), & 2.x [9,10]px / 45° documented contracts', () => {
        vi.useFakeTimers();
        vi.setSystemTime(20_000);

        // 1. Documented Hammer 2.x [9, 10]px dead band & exact 45° tie-break split
        const mc = track(new Hammer.Manager(el, {
            recognizers: [
                [Hammer.QuickScale],
                [Hammer.Pan, { direction: Hammer.DIRECTION_ALL }, null, ['quickscale']],
                [Hammer.Tap],
            ],
        }));
        const seen = [];
        mc.on('tap panstart quickscalestart', (ev) => seen.push({ type: ev.type, dir: ev.direction }));

        // Distance = 9.5px lies inside [9, 10] dead band -> fails Tap (< 9) and Pan (> 10)
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 10 });
        vi.advanceTimersByTime(20);
        utils.feedPoint(mc, $H.INPUT_MOVE, 109.5, 100, { target: el, timeStamp: 30 });
        vi.advanceTimersByTime(20);
        utils.feedPoint(mc, $H.INPUT_END, 109.5, 100, { target: el, timeStamp: 50 });
        expect(seen).toEqual([]);

        // Exact 45° drag: getDirection (|dx| >= |dy|) resolves horizontally
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 500 });
        vi.advanceTimersByTime(20);
        utils.feedPoint(mc, $H.INPUT_MOVE, 120, 120, { target: el, timeStamp: 520 });
        utils.feedPoint(mc, $H.INPUT_END, 120, 120, { target: el, timeStamp: 540 });
        expect(seen[0]).toEqual({ type: 'panstart', dir: Hammer.DIRECTION_RIGHT });

        // Exact 45° drag on armed QuickScale (|dy| >= |dx|) resolves vertically
        seen.length = 0;
        vi.advanceTimersByTime(400);
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 1000 });
        vi.advanceTimersByTime(30);
        utils.feedPoint(mc, $H.INPUT_END, 100, 100, { target: el, timeStamp: 1030 });
        vi.advanceTimersByTime(80);
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 1110 });
        vi.advanceTimersByTime(20);
        utils.feedPoint(mc, $H.INPUT_MOVE, 120, 120, { target: el, timeStamp: 1130 });
        utils.feedPoint(mc, $H.INPUT_END, 120, 120, { target: el, timeStamp: 1150 });
        expect(seen.map((s) => s.type)).toContain('quickscalestart');

        // 2. Kulik 2012 (Ch. 03 §7.3.5): staggered 2-finger pinch landing 85ms apart promotes cleanly
        const pinchMgr = track(new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, { direction: Hammer.DIRECTION_ALL }],
                [Hammer.Pinch, { enable: true, threshold: 0.05 }, ['pan']],
            ],
        }));
        const pLog = utils.recordEvents(pinchMgr, 'pinchstart pinchend');
        const p1 = { pointerId: 1, clientX: 100, clientY: 100 };
        const p2 = { pointerId: 2, clientX: 200, clientY: 100 };
        utils.feedInput(pinchMgr, $H.INPUT_START, [p1], [p1], { target: el, timeStamp: 2000 });
        vi.advanceTimersByTime(40);
        utils.feedInput(pinchMgr, $H.INPUT_MOVE, [{ pointerId: 1, clientX: 103, clientY: 100 }], null, { target: el, timeStamp: 2040 });
        vi.advanceTimersByTime(45); // 85ms stagger (93% <= 100ms)
        utils.feedInput(pinchMgr, $H.INPUT_START, [{ pointerId: 1, clientX: 103, clientY: 100 }, p2], [p2], { target: el, timeStamp: 2085 });
        vi.advanceTimersByTime(20);
        utils.feedInput(pinchMgr, $H.INPUT_MOVE, [{ pointerId: 1, clientX: 103, clientY: 100 }, { pointerId: 2, clientX: 280, clientY: 100 }], null, { target: el, timeStamp: 2105 });
        utils.feedInput(pinchMgr, $H.INPUT_END, [{ pointerId: 1, clientX: 103, clientY: 100 }, { pointerId: 2, clientX: 280, clientY: 100 }], [{ pointerId: 2, clientX: 280, clientY: 100 }], { target: el, timeStamp: 2125 });
        utils.feedInput(pinchMgr, $H.INPUT_END, [{ pointerId: 1, clientX: 103, clientY: 100 }], null, { target: el, timeStamp: 2145 });
        expect(pLog).toEqual(['pinchstart', 'pinchend']);

        // 3. Hoober 2017 diagonal thumb arc swipe (±35°) recognizes horizontal swipe
        const swipeMgr = track(new Hammer.Manager(el, {
            recognizers: [[Hammer.Swipe, { direction: Hammer.DIRECTION_HORIZONTAL }]],
        }));
        const swipes = utils.recordEvents(swipeMgr, 'swiperight');
        const dx = 80 * Math.cos((35 * Math.PI) / 180);
        const dy = 80 * Math.sin((35 * Math.PI) / 180);
        utils.feedPoint(swipeMgr, $H.INPUT_START, 100, 100, { target: el, timeStamp: 3000 });
        vi.advanceTimersByTime(20);
        utils.feedPoint(swipeMgr, $H.INPUT_MOVE, 100 + dx * 0.5, 100 + dy * 0.5, { target: el, timeStamp: 3020 });
        vi.advanceTimersByTime(20);
        utils.feedPoint(swipeMgr, $H.INPUT_END, 100 + dx, 100 + dy, { target: el, timeStamp: 3040 });
        expect(swipes).toEqual(['swiperight']);

        // 4. WCAG 2.2 SC 2.5.2 (no down-event fire F101; drag-off aborts tap)
        const tapMgr = track(new Hammer.Manager(el, { recognizers: [[Hammer.Tap]] }));
        const taps = utils.recordEvents(tapMgr, 'tap');
        utils.feedPoint(tapMgr, $H.INPUT_START, 100, 100, { target: el, timeStamp: 4000 });
        expect(taps, 'Tap never fires on down-event (WCAG 2.5.2 F101)').toEqual([]);
        utils.feedPoint(tapMgr, $H.INPUT_MOVE, 130, 100, { target: el, timeStamp: 4020 });
        utils.feedPoint(tapMgr, $H.INPUT_MOVE, 100, 100, { target: el, timeStamp: 4040 });
        utils.feedPoint(tapMgr, $H.INPUT_END, 100, 100, { target: el, timeStamp: 4060 });
        expect(taps, 'out-and-back boomerang drag stays aborted').toEqual([]);
    });

    it('T23 & CR-04 & WK-14: non-transitive 3-recognizer recognizeWith, zero-delta pressure pointermove, and orphan touchend', () => {
        const a = new Hammer.Pan({ event: 'pana', direction: Hammer.DIRECTION_ALL, threshold: 5 });
        const b = new Hammer.Pan({ event: 'panb', direction: Hammer.DIRECTION_ALL, threshold: 5 });
        const c = new Hammer.Pan({ event: 'panc', direction: Hammer.DIRECTION_ALL, threshold: 5 });
        a.recognizeWith(b);
        b.recognizeWith(c);
        // Intentionally NOT a.recognizeWith(c)
        const mc = track(new Hammer.Manager(el, { recognizers: [] }));
        mc.add([a, b, c]);

        const fired = utils.recordEvents(mc, 'panastart panbstart pancstart');
        utils.feedPoint(mc, $H.INPUT_START, 10, 10, { target: el, timeStamp: 10 });
        // CR-04 zero-delta pointermove (e.g. finger flattening changing width/pressure)
        utils.feedPoint(mc, $H.INPUT_MOVE, 10, 10, { target: el, timeStamp: 20, pressure: 0.9, width: 34 });
        expect(fired).toEqual([]);
        utils.feedPoint(mc, $H.INPUT_MOVE, 40, 10, { target: el, timeStamp: 36 });
        expect(fired, 'A and B run simultaneously, but C is blocked by non-transitive A').toEqual(['panastart', 'panbstart']);

        // WK-14: orphan release without preceding start does not corrupt subsequent tap
        const tapMgr = track(new Hammer.Manager(el, { recognizers: [[Hammer.Tap]] }));
        const taps = utils.recordEvents(tapMgr, 'tap');
        utils.dispatchTouchEvent(el, 'end', 50, 50, 99);
        utils.dispatchTap(el, 50, 50);
        expect(taps).toEqual(['tap']);
    });
});

describe('Toolkit & Spec Contracts — B. Core & Recognizer Regression Contracts', () => {
    it('H4: throwing inside dependent cancel listener in tryEmit() still resets dependent and avoids stranding winner in STATE_BEGAN', () => {
        const qs = new Hammer.QuickScale();
        const pan = new Hammer.Pan({ pointers: 0, direction: Hammer.DIRECTION_ALL, threshold: 5 });
        const pinch = new Hammer.Pinch({ enable: true, threshold: 0.05 });
        pan.recognizeWith(pinch);
        pan.requireFailure(pinch);
        qs.requireFailure(pinch);

        const mc = track(new Hammer.Manager(el, { recognizers: [] }));
        mc.add([pinch, pan, qs]);

        const events = [];
        mc.on('pancancel', () => {
            events.push('pancancel');
            throw new Error('dep cancel boom');
        });
        mc.on('pinchstart pinchmove pinchend', (ev) => events.push(ev.type));

        // Start 1-finger pan so pan is in STATE_BEGAN
        const p1 = { pointerId: 1, clientX: 100, clientY: 100 };
        const p1Moved = { pointerId: 1, clientX: 140, clientY: 100 };
        const p2 = { pointerId: 2, clientX: 240, clientY: 100 };
        const p2Spread = { pointerId: 2, clientX: 340, clientY: 100 };
        utils.feedInput(mc, $H.INPUT_START, [p1], [p1], { target: el, timeStamp: 10 });
        utils.feedInput(mc, $H.INPUT_MOVE, [p1Moved], [p1Moved], { target: el, timeStamp: 20 });
        utils.feedInput(mc, $H.INPUT_START, [p1Moved, p2], [p2], { target: el, timeStamp: 30 });

        expect(() => {
            utils.feedInput(mc, $H.INPUT_MOVE, [p1Moved, p2Spread], [p2Spread], { target: el, timeStamp: 40 });
        }).toThrow('dep cancel boom');

        expect(pan.state, 'dependent pan is marked STATE_FAILED despite throwing cancel listener').toBe($H.STATE_FAILED);
        // Next pinch move must NOT emit an orphan pinchmove without a prior pinchstart
        utils.feedInput(mc, $H.INPUT_MOVE, [p1Moved, { pointerId: 2, clientX: 400, clientY: 100 }], null, { target: el, timeStamp: 50 });
        const firstPinch = events.find((e) => e.startsWith('pinch'));
        expect(firstPinch === undefined || firstPinch === 'pinchstart', `expected no orphan pinchmove, got ${JSON.stringify(events)}`).toBe(true);
    });

    it('T11 / M6: mutating ev.center or ev.pointers inside tap listener on default Hammer(el) must NOT corrupt doubletap', () => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        const mc = track(new Hammer(el));
        let doubleTaps = 0;
        mc.on('tap', (ev) => {
            ev.center.x = 9999;
            ev.pointers.length = 0;
        });
        mc.on('doubletap', () => {
            doubleTaps++;
        });

        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 10 });
        vi.advanceTimersByTime(30);
        utils.feedPoint(mc, $H.INPUT_END, 100, 100, { target: el, timeStamp: 40 });
        vi.advanceTimersByTime(80);
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 120 });
        vi.advanceTimersByTime(30);
        utils.feedPoint(mc, $H.INPUT_END, 100, 100, { target: el, timeStamp: 150 });
        expect(doubleTaps, 'doubletap still recognizes when earlier tap listener mutates ev.center/ev.pointers').toBe(1);
    });

    it('§21.7.C #4 / M7: QuickScale horizontal disarm past threshold sets _moved so boomerang return inside tapThreshold does not prime a new window', () => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        const mc = track(new Hammer.Manager(el, {
            recognizers: [[Hammer.QuickScale, { threshold: 10, tapThreshold: 9 }]],
        }));
        const qs = mc.get('quickscale');

        // Tap 1 primes QuickScale
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 10 });
        vi.advanceTimersByTime(20);
        utils.feedPoint(mc, $H.INPUT_END, 100, 100, { target: el, timeStamp: 30 });
        expect(qs._tap).not.toBe(null);

        // Tap 2 moves horizontally past threshold (disarms) then boomerangs back to origin (distance = 0) before release
        vi.advanceTimersByTime(60);
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 90 });
        vi.advanceTimersByTime(20);
        utils.feedPoint(mc, $H.INPUT_MOVE, 130, 100, { target: el, timeStamp: 110 });
        vi.advanceTimersByTime(20);
        utils.feedPoint(mc, $H.INPUT_MOVE, 100, 100, { target: el, timeStamp: 130 });
        vi.advanceTimersByTime(20);
        utils.feedPoint(mc, $H.INPUT_END, 100, 100, { target: el, timeStamp: 150 });
        expect(qs._tap, 'horizontally disarmed boomerang drag must NOT prime a new QuickScale tap').toBe(null);
    });

    it('M8: QuickScale Tap 2 INPUT_START rolls back _ptrType and _anchor if touchAction.update() throws', () => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        let boom = false;
        const mc = track(new Hammer.Manager(el, {
            recognizers: [
                [Hammer.QuickScale],
                [Hammer.Tap, {
                    enable() {
                        if (boom) {
                            throw new Error('compute boom');
                        }
                        return true;
                    },
                }],
            ],
        }));
        const qs = mc.get('quickscale');

        // Tap 1 primes QuickScale, then let primeTimer expire so Tap 2 transitions wasBlocking false -> true
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 10 });
        utils.feedPoint(mc, $H.INPUT_END, 100, 100, { target: el, timeStamp: 20 });
        qs._primeTimer && clearTimeout(qs._primeTimer);
        qs._primeTimer = null;
        mc.touchAction.update();

        boom = true;
        expect(() => {
            utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 80 });
        }).toThrow('compute boom');
        expect(qs._ptrType, '_ptrType rolled back after compute throw').toBe(null);
        expect(qs._anchor, '_anchor rolled back after compute throw').toBe(null);
    });

    it('§21.7.C #4 / M9: blocked Tap preserves _moved across mid-session reset, and 2-finger doubletap cannot fire without lifting held finger', () => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);

        // 1. Blocked 1F Tap resets when Pan starts, then returns to origin + 2nd finger? Wait: 100px boomerang while Pan active -> lift
        const mc1 = track(new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, { threshold: 10 }],
                [Hammer.Tap, { pointers: 0 }],
            ],
        }));
        const taps1 = utils.recordEvents(mc1, 'tap');
        utils.feedPoint(mc1, $H.INPUT_START, 100, 100, { target: el, timeStamp: 10 });
        utils.feedPoint(mc1, $H.INPUT_MOVE, 200, 100, { target: el, timeStamp: 20 }); // pan starts & blocks Tap (calling reset())
        mc1.get('pan').set({ enable: false }); // unblocks Tap mid-session
        utils.feedPoint(mc1, $H.INPUT_END, 100, 100, { target: el, timeStamp: 40 }); // boomerang back to origin
        expect(taps1, 'boomerang 100px drag must not emit tap after mid-session block reset').toEqual([]);

        // 2. Multi-pointer piano-roll doubletap: holding finger 2 while tapping finger 1 twice in ONE session
        const mc2 = track(new Hammer.Manager(el, {
            recognizers: [[Hammer.Tap, { event: 'doubletap2', pointers: 2, taps: 2 }]],
        }));
        const dt2 = utils.recordEvents(mc2, 'doubletap2');
        const f1 = { pointerId: 1, clientX: 50, clientY: 50 };
        const f2 = { pointerId: 2, clientX: 150, clientY: 50 };
        utils.feedInput(mc2, $H.INPUT_START, [f1, f2], [f1, f2], { target: el, timeStamp: 10 });
        vi.advanceTimersByTime(30);
        utils.feedInput(mc2, $H.INPUT_END, [f1, f2], [f1], { target: el, timeStamp: 40 }); // count = 1, f2 stays down!
        vi.advanceTimersByTime(30);
        utils.feedInput(mc2, $H.INPUT_START, [f1, f2], [f1], { target: el, timeStamp: 70 }); // f1 retouches in SAME session
        vi.advanceTimersByTime(30);
        utils.feedInput(mc2, $H.INPUT_END, [f1, f2], [f1], { target: el, timeStamp: 100 });
        expect(dt2, '2-finger doubletap requires lifting all fingers between taps').toEqual([]);
    });

    it('M10 & M11: scheduleRecognize enable() throw/re-entrancy and tryEmit() synchronous new-session isolation', () => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);

        // M10a: throwing enable() in deferred Tap timer must not strand Tap in STATE_BEGAN
        let shouldThrow = false;
        const mcA = track(new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap, { event: 'doubletap', taps: 2 }],
                [Hammer.Tap, {
                    event: 'tap',
                    enable() {
                        if (shouldThrow) {
                            throw new Error('timer enable boom');
                        }
                        return true;
                    },
                }, null, ['doubletap']],
            ],
        }));
        utils.feedPoint(mcA, $H.INPUT_START, 50, 50, { target: el, timeStamp: 10 });
        utils.feedPoint(mcA, $H.INPUT_END, 50, 50, { target: el, timeStamp: 30 });
        expect(mcA.get('tap').state).toBe($H.STATE_BEGAN);
        shouldThrow = true;
        expect(() => { vi.advanceTimersByTime(300); }).toThrow('timer enable boom');
        expect(mcA.get('tap').state, 'deferred Tap cleaned up to STATE_FAILED after timer enable() throw').toBe($H.STATE_FAILED);

        // M11: synchronously starting a new session inside tap listener must not overwrite tap.state to STATE_RECOGNIZED
        const mcB = track(new Hammer.Manager(el, {
            recognizers: [[Hammer.Tap]],
        }));
        const tapRec = mcB.get('tap');
        let restarted = false;
        mcB.on('tap', () => {
            if (!restarted) {
                restarted = true;
                utils.feedPoint(mcB, $H.INPUT_START, 60, 60, { target: el, timeStamp: 50 });
            }
        });
        utils.feedPoint(mcB, $H.INPUT_START, 50, 50, { target: el, timeStamp: 10 });
        utils.feedPoint(mcB, $H.INPUT_END, 50, 50, { target: el, timeStamp: 30 });
        expect(tapRec.state, 'outer tryEmit must not stamp STATE_RECOGNIZED onto synchronously started new session').toBe($H.STATE_FAILED);
    });

    it('Appendix A §9.9 #2 (R-TAP-PT): Tap({ taps: 2 }) rejects cross-pointerType chaining (touch + mouse within 300ms)', () => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        const mc = track(new Hammer.Manager(el, {
            recognizers: [[Hammer.Tap, { event: 'doubletap', taps: 2 }]],
        }));
        const hits = utils.recordEvents(mc, 'doubletap');

        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, pointerType: 'touch', timeStamp: 10 });
        vi.advanceTimersByTime(30);
        utils.feedPoint(mc, $H.INPUT_END, 100, 100, { target: el, pointerType: 'touch', timeStamp: 40 });
        vi.advanceTimersByTime(80);
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, pointerType: 'mouse', timeStamp: 120 });
        vi.advanceTimersByTime(30);
        utils.feedPoint(mc, $H.INPUT_END, 100, 100, { target: el, pointerType: 'mouse', timeStamp: 150 });
        expect(hits, 'touch tap followed by mouse click must not chain into doubletap').toEqual([]);
    });

    it('Appendix A §9.3/§9.5 (R-JANK): QuickScale honors monotonic srcEvent.timeStamp across a 310ms main-thread stall (Tap 2 hw dt = 200ms < 300ms)', () => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        const mc = track(new Hammer.Manager(el, {
            recognizers: [[Hammer.QuickScale, { interval: 300 }]],
        }));
        const starts = utils.recordEvents(mc, 'quickscalestart');

        // Tap 1 ends at hw=1000, Date.now()=10020
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 980 });
        vi.advanceTimersByTime(20);
        utils.feedPoint(mc, $H.INPUT_END, 100, 100, { target: el, timeStamp: 1000 });

        // Main thread stalls 310ms (_primeTimer expires at 300ms while retaining _tap)
        vi.advanceTimersByTime(310);
        // Hardware Tap 2 actually landed at hw=1200 (200ms < 300ms interval!)
        utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: el, timeStamp: 1200 });
        utils.feedPoint(mc, $H.INPUT_MOVE, 100, 160, { target: el, timeStamp: 1230 });
        utils.feedPoint(mc, $H.INPUT_END, 100, 160, { target: el, timeStamp: 1260 });
        expect(starts, 'QuickScale arms from hardware timeStamp despite main-thread stall').toEqual(['quickscalestart']);
    });

    it('L5–L9: undefined touchAction/enable, throwing preventDefault on isFinal, detached rec.emit(), get(null), and QuickScale tiny sensitivity overflow', () => {
        // L5: explicit { touchAction: undefined } and set({ touchAction: undefined, enable: undefined })
        expect(() => {
            const m = track(new Hammer.Manager(el, { touchAction: undefined, recognizers: [] }));
            m.set({ touchAction: undefined });
            expect(m.options.touchAction).toBe(Hammer.defaults.touchAction);
            m.set({ enable: undefined });
            expect(m._wasDisabled).toBe(true);
            m.destroy();
        }).not.toThrow();

        // L6: throwing srcEvent.preventDefault() on isFinal still resets active recognizers
        const pdMgr = track(new Hammer.Manager(document, {
            inputClass: Hammer.TouchInput,
            touchAction: 'none',
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const pan = pdMgr.get('pan');
        utils.feedPoint(pdMgr, $H.INPUT_START, 10, 10, { target: el, timeStamp: 10 });
        utils.feedPoint(pdMgr, $H.INPUT_MOVE, 40, 10, { target: el, timeStamp: 20 });
        expect(pan.state).toBe($H.STATE_BEGAN);
        const throwingEnd = {
            eventType: $H.INPUT_END,
            pointerType: 'touch',
            pointers: [{ clientX: 40, clientY: 10, identifier: 1, target: el }],
            changedPointers: [{ clientX: 40, clientY: 10, identifier: 1, target: el }],
            isFirst: false,
            isFinal: true,
            deltaX: 30,
            deltaY: 0,
            distance: 30,
            direction: Hammer.DIRECTION_RIGHT,
            offsetDirection: Hammer.DIRECTION_RIGHT,
            center: { x: 40, y: 10 },
            srcEvent: {
                cancelable: true,
                preventDefault() {
                    throw new Error('preventDefault boom');
                },
            },
        };
        expect(() => { pdMgr.recognize(throwingEnd); }).toThrow('preventDefault boom');
        expect(pan.state, 'L6: throwing preventDefault on isFinal still resets recognizer state').toBe($H.STATE_POSSIBLE);

        // L7: calling recognize() / tryEmit() / emit() on detached recognizers must not throw TypeError
        for (const detached of [new Hammer.Tap(), new Hammer.Press(), new Hammer.Swipe()]) {
            detached.state = $H.STATE_RECOGNIZED;
            detached._input = { center: { x: 0, y: 0 } };
            expect(() => { detached.recognize(throwingEnd); }).not.toThrow();
            expect(() => { detached.tryEmit(throwingEnd); }).not.toThrow();
            expect(() => { detached.emit(throwingEnd); }).not.toThrow();
        }

        // L8: Manager.get(null) must not match nameless custom recognizer via loose ==
        const mc = track(new Hammer.Manager(el, { recognizers: [] }));
        const nameless = new Hammer.Recognizer();
        delete nameless.options.event;
        mc.add(nameless);
        expect(mc.get(null)).toBe(null);

        // L9: QuickScale with tiny sensitivity (0.1) clamps scale instead of overflowing to Infinity
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        const qsMgr = track(new Hammer.Manager(el, {
            recognizers: [[Hammer.QuickScale, { sensitivity: 0.1 }]],
        }));
        const scales = [];
        qsMgr.on('quickscalestart quickscalemove', (ev) => scales.push(ev.scale));
        utils.feedPoint(qsMgr, $H.INPUT_START, 100, 100, { target: el, timeStamp: 10 });
        utils.feedPoint(qsMgr, $H.INPUT_END, 100, 100, { target: el, timeStamp: 20 });
        utils.feedPoint(qsMgr, $H.INPUT_START, 100, 100, { target: el, timeStamp: 60 });
        utils.feedPoint(qsMgr, $H.INPUT_MOVE, 100, 400, { target: el, timeStamp: 90 });
        expect(scales.length).toBeGreaterThan(0);
        expect(Number.isFinite(scales[0]), `expected finite scale, got ${scales[0]}`).toBe(true);
    });

    it('2.0.10 parity: custom Recognizer subclass and instance overrides mutating input inside process() stay isolated from siblings and session.prevInput', () => {
        function MutatingRec(opts) {
            Hammer.Recognizer.call(this, opts);
        }
        Hammer.inherit(MutatingRec, Hammer.Recognizer, {
            defaults: { event: 'mut' },
            process(input) {
                input.direction = Hammer.DIRECTION_UP;
                input.center.x = -9999;
                input.pointers.length = 0;
                return $H.STATE_FAILED;
            },
        });

        function MutatingPan(opts) {
            Hammer.Pan.call(this, opts);
        }
        Hammer.inherit(MutatingPan, Hammer.Pan, {
            defaults: { event: 'mpan', threshold: 10, pointers: 1, direction: Hammer.DIRECTION_ALL },
            directionTest(input) {
                input.center.y = -8888;
                return false;
            },
        });

        const overriddenPan = new Hammer.Pan({ event: 'opan' });
        overriddenPan.process = function(input) {
            input.deltaX = -7777;
            return $H.STATE_FAILED;
        };

        const mc = track(new Hammer.Manager(el, {
            recognizers: [
                [MutatingRec],
                [MutatingPan],
                [Hammer.Pan, { event: 'realpan', threshold: 5 }],
            ],
        }));
        mc.add(overriddenPan);
        // Move overriddenPan ahead of realpan so realpan sees any leaked mutation
        mc.recognizers.splice(2, 0, mc.recognizers.pop());
        mc._evalOrder = null;

        const panEvents = [];
        mc.on('realpanstart', (ev) => panEvents.push({ x: ev.center.x, y: ev.center.y, dx: ev.deltaX, dir: ev.direction, len: ev.pointers.length }));
        utils.feedPoint(mc, $H.INPUT_START, 10, 20, { target: el, timeStamp: 10 });
        utils.feedPoint(mc, $H.INPUT_MOVE, 40, 20, { target: el, timeStamp: 25 });

        expect(panEvents).toEqual([{ x: 40, y: 20, dx: 30, dir: Hammer.DIRECTION_RIGHT, len: 1 }]);
        expect(mc.session.prevInput.center).toEqual({ x: 40, y: 20 });
        expect(mc.session.prevInput.pointers).toHaveLength(1);
    });

    it('2.0.10 parity: default Hammer(el) hands off from active Press to Pan on the first move past threshold without dropping a frame', () => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        const mc = track(new Hammer(el));
        const events = utils.recordEvents(mc, 'press pressup panstart panend tap');

        utils.feedPoint(mc, $H.INPUT_START, 50, 50, { target: el, timeStamp: 10 });
        vi.advanceTimersByTime(300);
        expect(events, 'press emits once hold timer expires').toEqual(['press']);

        // Single move past both Press (9px) and Pan (10px) thresholds, followed immediately by lift
        utils.feedPoint(mc, $H.INPUT_MOVE, 80, 50, { target: el, timeStamp: 310 });
        expect(events, 'panstart fires immediately on the move that cancels active Press').toEqual(['press', 'panstart']);

        utils.feedPoint(mc, $H.INPUT_END, 80, 50, { target: el, timeStamp: 325 });
        expect(events).toEqual(['press', 'panstart', 'panend']);
    });
});
