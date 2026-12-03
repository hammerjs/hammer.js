import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hammer } from '../../../src/hammer.ts';
import { Manager } from '../../../src/manager.ts';
import type { Recognizer } from '../../../src/recognizer.ts';
import { Pan } from '../../../src/recognizers/pan.ts';
import { Swipe } from '../../../src/recognizers/swipe.ts';
import { Tap } from '../../../src/recognizers/tap.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    dispatchPointerEvent,
    dispatchTap,
    feedInput,
    feedPoint,
    recordEvents,
} from '../../helpers/dom.ts';
import type { TestPointer } from '../../helpers/dom.ts';

function feedTap(mgr: Manager, x: number, y: number, t: number): void {
    feedPoint(mgr, 'start', x, y, { target: mgr.element, timeStamp: t });
    feedPoint(mgr, 'end', x, y, { target: mgr.element, timeStamp: t + 10 });
}

function feedMgrInput(
    mgr: Manager,
    phase: 'start' | 'move' | 'end' | 'cancel',
    pointers: TestPointer[],
    changed: TestPointer[],
    t: number,
): void {
    feedInput(mgr, phase, pointers, changed, { target: mgr.element, timeStamp: t });
}

describe('Tap Gesture', () => {
    let managers: Manager[];

    function track(mgr: Manager): Manager {
        managers.push(mgr);
        return mgr;
    }

    function createTripleTapRig() {
        const el = createHitArea();
        const hm = track(new Hammer(el, { recognizers: [] }));
        const tap = new Tap({ interval: 500 });
        const doubleTap = new Tap({ event: 'doubleTap', taps: 2, interval: 500 });
        const tripleTap = new Tap({ event: 'tripleTap', taps: 3, interval: 500 });

        hm.add(tripleTap, doubleTap, tap);
        tripleTap.recognizeWith(doubleTap, tap);
        doubleTap.recognizeWith(tap);
        doubleTap.requireFailure(tripleTap);
        tap.requireFailure(tripleTap, doubleTap);

        const counts: Record<string, number> = { tap: 0, doubleTap: 0, tripleTap: 0 };
        for (const name of ['tap', 'doubleTap', 'tripleTap']) {
            hm.on(name, (ev) => {
                counts[ev.type]++;
            });
        }
        return { el, hammer: hm, counts };
    }

    beforeEach(() => {
        managers = [];
    });

    afterEach(() => {
        vi.useRealTimers();
        while (managers.length) {
            managers.pop()!.destroy();
        }
        cleanupHitAreas();
    });

    it('tripleTap, doubleTap, and single tap are mutually exclusive with requireFailure', () => {
        vi.useFakeTimers();

        const r3 = createTripleTapRig();
        const r2 = createTripleTapRig();
        const r1 = createTripleTapRig();

        dispatchTap(r3.el, 50, 50, 3);
        dispatchTap(r2.el, 50, 50, 2);
        dispatchTap(r1.el, 50, 50, 1);

        vi.advanceTimersByTime(550);
        expect(r3.counts).toEqual({ tap: 0, doubleTap: 0, tripleTap: 1 });
        expect(r2.counts).toEqual({ tap: 0, doubleTap: 1, tripleTap: 0 });
        expect(r1.counts).toEqual({ tap: 1, doubleTap: 0, tripleTap: 0 });
    });

    it('Tap does not arm timer on start/move, resets timer on blocked tryEmit, and guards detached emit', () => {
        vi.useFakeTimers();

        const rig = createTripleTapRig();
        const tap = rig.hammer.get('tap') as Tap;

        expect(vi.getTimerCount()).toBe(0);
        dispatchPointerEvent(rig.el, 'start', 50, 50);
        expect(vi.getTimerCount()).toBe(0);
        dispatchPointerEvent(rig.el, 'move', 52, 50);
        expect(vi.getTimerCount()).toBe(0);
        dispatchPointerEvent(rig.el, 'end', 52, 50);
        expect(vi.getTimerCount()).toBe(1);

        let resetCalls = 0;
        const origReset = tap.reset;
        tap.reset = function (...args) {
            resetCalls++;
            return origReset.apply(this, args);
        };
        dispatchTap(rig.el, 50, 50);
        expect(tap.state).toBe('failed');
        // Only doubleTap's pending timer remains; tap's timer was cleared on blocked tryEmit
        expect(vi.getTimerCount()).toBe(1);
        expect(resetCalls).toBe(1);

        const detachedTap = new Tap();
        expect(() => detachedTap.recognize(createInputData({ phase: 'end', distance: 0, deltaTime: 10 }))).not.toThrow();
    });

    it('Tap checks maxPointers, preserves tapCount with requireFailure, and resets on stop or intervening Pan', () => {
        vi.useFakeTimers();

        const f1 = { pointerId: 1, clientX: 50, clientY: 50 };
        const f2 = { pointerId: 2, clientX: 80, clientY: 50 };
        const el0 = createHitArea();
        const mgr0 = track(new Manager(el0, { recognizers: [new Tap({ pointers: 1 })] }));
        const taps0 = recordEvents(mgr0, 'tap');
        feedInput(mgr0, 'start', [f1], undefined, { target: el0, timeStamp: 10 });
        feedInput(mgr0, 'start', [f1, f2], [f2], { target: el0, timeStamp: 15 });
        feedInput(mgr0, 'end', [f1, f2], [f2], { target: el0, timeStamp: 25 });
        feedInput(mgr0, 'end', [f1], undefined, { target: el0, timeStamp: 35 });
        expect(taps0).toHaveLength(0);

        const runTapPanTap = (mgr: Manager) => {
            const doubles = recordEvents(track(mgr), 'doubletap');
            feedTap(mgr, 50, 50, 100);
            feedPoint(mgr, 'start', 50, 50, { target: mgr.element, timeStamp: 130 });
            feedPoint(mgr, 'move', 150, 50, { target: mgr.element, timeStamp: 150 });
            feedPoint(mgr, 'end', 150, 50, { target: mgr.element, timeStamp: 160 });
            feedTap(mgr, 50, 50, 180);
            return doubles.length;
        };
        expect(runTapPanTap(new Hammer(createHitArea()))).toBe(0);
        expect(
            runTapPanTap(new Manager(createHitArea(), {
                recognizers: [new Tap({ event: 'doubletap', taps: 2 }), new Pan({ threshold: 10 })],
            })),
        ).toBe(0);

        const createTapReqFail = (blocker: Recognizer) => {
            const mgr = track(new Manager(createHitArea(), { recognizers: [] }));
            const b = blocker;
            mgr.add(b);
            const tap = new Tap({ interval: 40 });
            mgr.add(tap);
            tap.requireFailure(b);
            const counts: Array<number | undefined> = [];
            mgr.on('tap', (ev) => {
                counts.push(ev.tapCount);
            });
            return { mgr, counts };
        };

        const rapid = createTapReqFail(new Swipe());
        feedTap(rapid.mgr, 50, 50, 10);
        feedTap(rapid.mgr, 50, 50, 30);

        const stopped = createTapReqFail(new Swipe());
        feedTap(stopped.mgr, 50, 50, 10);
        stopped.mgr.stop();
        feedTap(stopped.mgr, 50, 50, 30);

        const panned = createTapReqFail(new Pan({ threshold: 10 }));
        feedTap(panned.mgr, 50, 50, 10);
        feedPoint(panned.mgr, 'start', 50, 50, { target: panned.mgr.element, timeStamp: 30 });
        feedPoint(panned.mgr, 'move', 150, 50, { target: panned.mgr.element, timeStamp: 40 });
        feedPoint(panned.mgr, 'end', 150, 50, { target: panned.mgr.element, timeStamp: 50 });
        feedTap(panned.mgr, 50, 50, 60);

        vi.advanceTimersByTime(90);
        expect(rapid.counts).toEqual([2]);
        expect(stopped.counts).toEqual([1]);
        expect(panned.counts).toEqual([1]);
    });

    it('Multi-pointer Tap handles sequential liftoff and trailing move/cancel/drag', () => {
        vi.useFakeTimers();

        const f1 = { pointerId: 1, clientX: 50, clientY: 50 };
        const f2 = { pointerId: 2, clientX: 80, clientY: 50 };

        const feedTwoFingerTap = (
            mgr: Manager,
            t0: number,
            firstLift: TestPointer,
            trailingMove: boolean,
            trailingCancel: boolean,
        ) => {
            const secondLift = firstLift === f1 ? f2 : f1;
            feedMgrInput(mgr, 'start', [f1], [f1], t0);
            feedMgrInput(mgr, 'start', [f1, f2], [f2], t0 + 5);
            feedMgrInput(mgr, 'end', [f1, f2], [firstLift], t0 + 15);
            if (trailingMove) {
                feedMgrInput(mgr, 'move', [secondLift], [secondLift], t0 + 20);
            }
            feedMgrInput(mgr, trailingCancel ? 'cancel' : 'end', [secondLift], [secondLift], t0 + 25);
        };

        const mgr1 = track(new Manager(createHitArea(), { recognizers: [new Tap({ event: 'twofingerdouble', pointers: 2, taps: 2 })] }));
        const d1 = recordEvents(mgr1, 'twofingerdouble');
        feedTwoFingerTap(mgr1, 10, f2, false, false);
        feedTwoFingerTap(mgr1, 110, f2, false, false);
        expect(d1).toHaveLength(1);

        const mgr2 = track(new Manager(createHitArea(), { recognizers: [new Tap({ event: 'twofingerdouble', pointers: 2, taps: 2 })] }));
        const d2 = recordEvents(mgr2, 'twofingerdouble');
        feedTwoFingerTap(mgr2, 10, f1, false, false);
        feedTwoFingerTap(mgr2, 110, f1, false, false);
        expect(d2).toHaveLength(1);

        const createTwoFingerPair = (withPan: boolean) => {
            const mgr = track(new Manager(createHitArea(), { recognizers: [] }));
            const dt = new Tap({ event: 'doubletap', pointers: 2, taps: 2, interval: 40 });
            mgr.add(dt);
            const st = new Tap({ event: 'tap', pointers: 2, taps: 1, interval: 40 });
            mgr.add(st);
            if (withPan) {
                mgr.add(new Pan({ pointers: 1, threshold: 10 }));
                st.recognizeWith(dt);
            }
            st.requireFailure(dt);
            return { mgr, dt, st };
        };

        const pairA = createTwoFingerPair(false);
        const countsA: Array<number | undefined> = [];
        pairA.mgr.on('tap', (ev) => {
            countsA.push(ev.tapCount);
        });
        feedTwoFingerTap(pairA.mgr, 10, f2, false, false);

        const pairB = createTwoFingerPair(false);
        const tapsB = recordEvents(pairB.mgr, 'tap');
        feedTwoFingerTap(pairB.mgr, 10, f1, true, false);

        const pairC = createTwoFingerPair(false);
        const tapsC = recordEvents(pairC.mgr, 'tap');
        feedTwoFingerTap(pairC.mgr, 10, f1, false, true);

        const pairD = createTwoFingerPair(true);
        const tapsD = recordEvents(pairD.mgr, 'tap');
        const pansD = recordEvents(pairD.mgr, 'panstart');
        feedMgrInput(pairD.mgr, 'start', [f1], [f1], 10);
        feedMgrInput(pairD.mgr, 'start', [f1, f2], [f2], 15);
        feedMgrInput(pairD.mgr, 'end', [f1, f2], [f2], 25);
        feedPoint(pairD.mgr, 'move', 100, 50, { target: pairD.mgr.element, timeStamp: 35 });
        feedPoint(pairD.mgr, 'move', 200, 50, { target: pairD.mgr.element, timeStamp: 45 });

        vi.advanceTimersByTime(80);
        expect(countsA).toEqual([1]);
        expect(tapsB).toHaveLength(1);
        expect(tapsC).toHaveLength(0);
        expect(tapsD).toHaveLength(0);
        expect(pansD).toHaveLength(1);
        // Confirm pairD's doubletap counter was reset by the intervening pan (a single 2-finger tap must not complete doubletap)
        const doublesD = recordEvents(pairD.mgr, 'doubletap');
        feedTwoFingerTap(pairD.mgr, 60, f2, false, false);
        expect(doublesD).toHaveLength(0);
    });

    it('Tap resets multi-tap count when exceeding posThreshold or interval', () => {
        const localEl = createHitArea();
        const mgr = track(new Manager(localEl, {
            recognizers: [new Tap({ event: 'doubletap', taps: 2, posThreshold: 10, interval: 100 })],
        }));
        const doubles = recordEvents(mgr, 'doubletap');

        const tapAt = (x: number, y: number, t: number) => {
            feedPoint(mgr, 'start', x, y, { target: localEl, timeStamp: t });
            feedPoint(mgr, 'end', x, y, { target: localEl, timeStamp: t + 10 });
        };

        tapAt(50, 50, 100);
        tapAt(100, 50, 130);
        expect(doubles).toHaveLength(0);

        // Exceed interval (400 - 140 > 100ms): resets count to 1 instead of firing doubletap
        tapAt(100, 50, 400);
        expect(doubles).toHaveLength(0);

        // Within posThreshold (5px < 10px) and interval (440 - 410 < 100ms): completes doubletap
        tapAt(105, 50, 440);
        expect(doubles).toHaveLength(1);

        // Backward timestamp jump (210 - 610 = -400 < 100ms) must not satisfy interval
        tapAt(105, 50, 600);
        tapAt(105, 50, 200);
        expect(doubles).toHaveLength(1);
    });

    it('delayed Tap timer aborts when disabled or blocked by an active exclusive recognizer', () => {
        vi.useFakeTimers();

        const localEl = createHitArea();
        let tapEnabled = true;
        const mgr1 = track(new Manager(localEl, { recognizers: [] }));
        const dt1 = new Tap({ event: 'doubletap', taps: 2, interval: 25 });
        mgr1.add(dt1);
        const st1 = new Tap({ event: 'tap', interval: 25, enable: () => tapEnabled });
        mgr1.add(st1);
        st1.requireFailure(dt1);
        const fired1 = recordEvents(mgr1, 'tap');
        dispatchTap(localEl, 50, 50);
        tapEnabled = false;

        const localEl2 = createHitArea();
        const mgr2 = track(new Manager(localEl2, { recognizers: [] }));
        const dt2 = new Tap({ event: 'doubletap', pointers: 2, taps: 2, interval: 25, threshold: 50 });
        mgr2.add(dt2);
        const st2 = new Tap({ event: 'tap', pointers: 2, interval: 25, threshold: 50 });
        mgr2.add(st2);
        const pan2 = new Pan({ pointers: 1, threshold: 5 });
        mgr2.add(pan2);
        st2.recognizeWith(dt2);
        st2.requireFailure(dt2);
        const fired2 = recordEvents(mgr2, 'tap');
        const p1 = { pointerId: 1, clientX: 50, clientY: 50 };
        const p2 = { pointerId: 2, clientX: 80, clientY: 50 };
        feedInput(mgr2, 'start', [p1], [p1], { target: localEl2, timeStamp: 10 });
        feedInput(mgr2, 'start', [p1, p2], [p2], { target: localEl2, timeStamp: 15 });
        feedInput(mgr2, 'end', [p1, p2], [p2], { target: localEl2, timeStamp: 20 });
        // Trailing single finger rebases on first move after liftoff, then drags past Pan threshold while staying within st2 threshold
        feedPoint(mgr2, 'move', 55, 50, { target: localEl2, timeStamp: 22 });
        feedPoint(mgr2, 'move', 70, 50, { target: localEl2, timeStamp: 25 });

        vi.advanceTimersByTime(60);
        expect(fired1).toHaveLength(0);
        expect(st1.state).toBe('failed');
        expect(fired2).toHaveLength(0);
        expect(pan2.state).toBe('began');
    });

    it('multi-pointer Tap preserves its pending timer on valid trailing moves even when a required recognizer is not yet failed', () => {
        vi.useFakeTimers();

        const localEl = createHitArea();
        const mgr = track(new Manager(localEl, { recognizers: [] }));
        const dt = new Tap({ event: 'doubletap', pointers: 2, taps: 2, interval: 40 });
        mgr.add(dt);
        const st = new Tap({ event: 'tap', pointers: 2, taps: 1, interval: 40 });
        mgr.add(st);
        st.recognizeWith(dt);
        st.requireFailure(dt);
        const taps = recordEvents(mgr, 'tap');

        const f1 = { pointerId: 1, clientX: 50, clientY: 50 };
        const f2 = { pointerId: 2, clientX: 80, clientY: 50 };
        feedInput(mgr, 'start', [f1], [f1], { target: localEl, timeStamp: 10 });
        feedInput(mgr, 'start', [f1, f2], [f2], { target: localEl, timeStamp: 15 });
        feedInput(mgr, 'end', [f1, f2], [f2], { target: localEl, timeStamp: 25 });
        expect(st.state).toBe('pending');
        expect(vi.getTimerCount()).toBe(1);

        // Simulate required recognizer temporarily non-failed during a valid trailing move
        dt.currentState = 'began';
        st.recognize({
            phase: 'move',
            pointers: [f1] as PointerEvent[],
            changedPointers: [f1] as PointerEvent[],
            center: { x: 51, y: 50 },
            timeStamp: 30,
            deltaTime: 20,
            deltaX: 1,
            deltaY: 0,
            offsetDirection: 'right',
            angle: 0,
            distance: 1,
            scale: 1,
            rotation: 0,
            maxPointers: 2,
            target: localEl,
            velocityX: 0,
            velocityY: 0,
            speed: 0,
            direction: 'right',
            srcEvent: new PointerEvent('pointermove'),
        });
        expect(st.state).toBe('pending');
        expect(vi.getTimerCount()).toBe(1);

        dt.currentState = 'failed';
        feedInput(mgr, 'end', [f1], [f1], { target: localEl, timeStamp: 35 });
        vi.advanceTimersByTime(60);
        expect(taps).toEqual(['tap']);
    });

    it('Tap with pointers: 0 preserves multi-tap state across staggered liftoff and blocks other async Taps on emit', () => {
        vi.useFakeTimers();

        const localEl = createHitArea();
        const f1 = { pointerId: 1, clientX: 50, clientY: 50 };
        const f2 = { pointerId: 2, clientX: 60, clientY: 50 };

        // 1. pointers: 0 double-tap with staggered 2-finger liftoff on both taps
        const mgr1 = track(new Manager(localEl, {
            recognizers: [new Tap({ event: 'doubletap', pointers: 0, taps: 2, interval: 200, posThreshold: 20 })],
        }));
        const doubles = recordEvents(mgr1, 'doubletap');
        const feedTwoFinger = (t0: number) => {
            feedInput(mgr1, 'start', [f1], [f1], { target: localEl, timeStamp: t0 });
            feedInput(mgr1, 'start', [f1, f2], [f2], { target: localEl, timeStamp: t0 + 5 });
            feedInput(mgr1, 'end', [f1, f2], [f2], { target: localEl, timeStamp: t0 + 15 });
            feedInput(mgr1, 'end', [f1], [f1], { target: localEl, timeStamp: t0 + 25 });
        };
        feedTwoFinger(10);
        feedTwoFinger(80);
        expect(doubles).toEqual(['doubletap']);

        // 2. Two non-simultaneous pending async Taps: first to emit blocks second
        const blocker = new Pan({ threshold: 20 });
        const tapA = new Tap({ event: 'tapa', interval: 20 }).requireFailure(blocker);
        const tapB = new Tap({ event: 'tapb', interval: 40 }).requireFailure(blocker);
        const mgr2 = track(new Manager(localEl, { recognizers: [blocker, tapA, tapB] }));
        const fired = recordEvents(mgr2, 'tapa tapb');

        feedPoint(mgr2, 'start', 50, 50, { target: localEl, timeStamp: 10 });
        feedPoint(mgr2, 'end', 50, 50, { target: localEl, timeStamp: 20 });
        vi.advanceTimersByTime(60);
        expect(fired).toEqual(['tapa']);
    });

    it('2-finger Tap recognizes without distance jump when staggered liftoff reports swapped coordinates (iOS Safari quirk)', () => {
        const localEl = createHitArea();
        const mgr = track(new Manager(localEl, {
            recognizers: [new Tap({ pointers: 2, threshold: 9 })],
        }));
        const taps: Array<{ x: number; y: number; distance: number }> = [];
        mgr.on('tap', (ev) => {
            taps.push({ x: ev.center.x, y: ev.center.y, distance: ev.distance });
        });

        // Exact iOS 26.2 Safari trace: finger 1 at (127, 76) lifts reporting finger 2's coordinate (99, 76)
        const p1Down = { pointerId: 1, clientX: 127, clientY: 76 };
        const p2Down = { pointerId: 2, clientX: 99, clientY: 76 };
        const p1SwappedUp = { pointerId: 1, clientX: 99, clientY: 76 };

        feedInput(mgr, 'start', [p1Down, p2Down], [p1Down, p2Down], { target: localEl, timeStamp: 10 });
        feedInput(mgr, 'end', [p1SwappedUp, p2Down], [p1SwappedUp], { target: localEl, timeStamp: 44 });
        feedInput(mgr, 'end', [p2Down], [p2Down], { target: localEl, timeStamp: 44 });

        expect(taps).toEqual([{ x: 113, y: 76, distance: 0 }]);
    });
});
