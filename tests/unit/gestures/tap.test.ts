import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    INPUT_CANCEL,
    INPUT_END,
    INPUT_MOVE,
    INPUT_START,
    STATE_BEGAN,
    STATE_FAILED,
    STATE_RECOGNIZED,
} from '../../../src/constants.ts';
import { Hammer } from '../../../src/hammer.ts';
import { Manager } from '../../../src/manager.ts';
import type { Recognizer } from '../../../src/recognizer.ts';
import { PanRecognizer } from '../../../src/recognizers/pan.ts';
import { SwipeRecognizer } from '../../../src/recognizers/swipe.ts';
import { TapRecognizer } from '../../../src/recognizers/tap.ts';
import type { PointerLike } from '../../../src/types.ts';
import {
    cleanupHitAreas,
    createHitArea,
    dispatchPointerEvent,
    dispatchTap,
    feedInput,
    feedPoint,
    recordEvents,
} from '../../helpers/dom.ts';

describe('Tap Gesture', () => {
    let managers: Manager[];

    function track(mgr: Manager): Manager {
        managers.push(mgr);
        return mgr;
    }

    function createTripleTapRig() {
        const el = createHitArea();
        const hm = track(new Hammer(el, { recognizers: [] }));
        const tap = new TapRecognizer({ interval: 60 });
        const doubleTap = new TapRecognizer({ event: 'doubleTap', taps: 2, interval: 60 });
        const tripleTap = new TapRecognizer({ event: 'tripleTap', taps: 3, interval: 60 });

        hm.add([tripleTap, doubleTap, tap]);
        tripleTap.recognizeWith([doubleTap, tap]);
        doubleTap.recognizeWith(tap);
        doubleTap.requireFailure(tripleTap);
        tap.requireFailure([tripleTap, doubleTap]);

        const counts: Record<string, number> = { tap: 0, doubleTap: 0, tripleTap: 0 };
        hm.on('tap doubleTap tripleTap', (ev) => {
            counts[ev.type]++;
        });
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

        vi.advanceTimersByTime(90);
        expect(r3.counts).toEqual({ tap: 0, doubleTap: 0, tripleTap: 1 });
        expect(r2.counts).toEqual({ tap: 0, doubleTap: 1, tripleTap: 0 });
        expect(r1.counts).toEqual({ tap: 1, doubleTap: 0, tripleTap: 0 });
    });

    it('TapRecognizer does not arm timer on start/move, resets timer on blocked tryEmit, and guards detached emit', () => {
        const rig = createTripleTapRig();
        const tap = rig.hammer.get('tap') as TapRecognizer;

        expect(tap._timer).toBeNull();
        dispatchPointerEvent(rig.el, 'start', 50, 50);
        expect(tap._timer).toBeNull();
        dispatchPointerEvent(rig.el, 'move', 52, 50);
        expect(tap._timer).toBeNull();
        dispatchPointerEvent(rig.el, 'end', 52, 50);

        let resetCalls = 0;
        const origReset = tap.reset;
        tap.reset = function (...args) {
            resetCalls++;
            return origReset.apply(this, args);
        };
        dispatchTap(rig.el, 50, 50);
        expect(tap.state).toBe(STATE_FAILED);
        expect(resetCalls).toBeGreaterThanOrEqual(3);

        const detachedTap = new TapRecognizer();
        detachedTap.state = STATE_RECOGNIZED;
        expect(() => detachedTap.emit()).not.toThrow();
    });

    it('TapRecognizer checks maxPointers, preserves tapCount with requireFailure, and resets on stop or intervening Pan', () => {
        vi.useFakeTimers();

        const localEl = createHitArea();
        const feedTap = (mgr: Manager, x: number, y: number, t: number) => {
            feedPoint(mgr, INPUT_START, x, y, { target: localEl, timeStamp: t });
            feedPoint(mgr, INPUT_END, x, y, { target: localEl, timeStamp: t + 10 });
        };

        const f1 = { pointerId: 1, clientX: 50, clientY: 50 };
        const f2 = { pointerId: 2, clientX: 80, clientY: 50 };
        const mgr0 = track(new Manager(localEl, { recognizers: [[TapRecognizer, { pointers: 1 }]] }));
        const taps0 = recordEvents(mgr0, 'tap');
        feedInput(mgr0, INPUT_START, [f1], undefined, { target: localEl, timeStamp: 10 });
        feedInput(mgr0, INPUT_START, [f1, f2], [f2], { target: localEl, timeStamp: 15 });
        feedInput(mgr0, INPUT_END, [f1, f2], [f2], { target: localEl, timeStamp: 25 });
        feedInput(mgr0, INPUT_END, [f1], undefined, { target: localEl, timeStamp: 35 });
        expect(taps0).toHaveLength(0);

        const runTapPanTap = (mgr: Manager) => {
            const doubles = recordEvents(track(mgr), 'doubletap');
            feedTap(mgr, 50, 50, 100);
            feedPoint(mgr, INPUT_START, 50, 50, { target: localEl, timeStamp: 130 });
            feedPoint(mgr, INPUT_MOVE, 150, 50, { target: localEl, timeStamp: 150 });
            feedPoint(mgr, INPUT_END, 150, 50, { target: localEl, timeStamp: 160 });
            feedTap(mgr, 50, 50, 180);
            return doubles.length;
        };
        expect(runTapPanTap(new Hammer(localEl))).toBe(0);
        expect(
            runTapPanTap(new Manager(localEl, {
                recognizers: [[TapRecognizer, { event: 'doubletap', taps: 2 }], [PanRecognizer, { threshold: 10 }]],
            })),
        ).toBe(0);

        const createTapReqFail = (blocker: Recognizer) => {
            const mgr = track(new Manager(localEl, { recognizers: [] }));
            const b = mgr.add(blocker);
            const tap = mgr.add(new TapRecognizer({ interval: 40 }));
            tap.requireFailure(b);
            const counts: Array<number | undefined> = [];
            mgr.on('tap', (ev) => {
                counts.push(ev.tapCount);
            });
            return { mgr, counts };
        };

        const rapid = createTapReqFail(new SwipeRecognizer());
        feedTap(rapid.mgr, 50, 50, 10);
        feedTap(rapid.mgr, 50, 50, 30);

        const stopped = createTapReqFail(new SwipeRecognizer());
        feedTap(stopped.mgr, 50, 50, 10);
        stopped.mgr.stop();
        feedTap(stopped.mgr, 50, 50, 30);

        const panned = createTapReqFail(new PanRecognizer({ threshold: 10 }));
        feedTap(panned.mgr, 50, 50, 10);
        feedPoint(panned.mgr, INPUT_START, 50, 50, { target: localEl, timeStamp: 30 });
        feedPoint(panned.mgr, INPUT_MOVE, 150, 50, { target: localEl, timeStamp: 40 });
        feedPoint(panned.mgr, INPUT_END, 150, 50, { target: localEl, timeStamp: 50 });
        feedTap(panned.mgr, 50, 50, 60);

        vi.advanceTimersByTime(90);
        expect(rapid.counts).toEqual([2]);
        expect(stopped.counts).toEqual([1]);
        expect(panned.counts).toEqual([1]);
    });

    it('Multi-pointer TapRecognizer handles sequential liftoff, trailing move/cancel/drag, and clears _input', () => {
        vi.useFakeTimers();

        const localEl = createHitArea();
        const f1 = { pointerId: 1, clientX: 50, clientY: 50 };
        const f2 = { pointerId: 2, clientX: 80, clientY: 50 };

        const feed = (mgr: Manager, type: number, pointers: PointerLike[], changed: PointerLike[], t: number) => {
            feedInput(mgr, type, pointers, changed, { target: localEl, timeStamp: t });
        };

        const feedTwoFingerTap = (
            mgr: Manager,
            t0: number,
            firstLift: PointerLike,
            trailingMove: boolean,
            trailingCancel: boolean,
        ) => {
            const secondLift = firstLift === f1 ? f2 : f1;
            feed(mgr, INPUT_START, [f1], [f1], t0);
            feed(mgr, INPUT_START, [f1, f2], [f2], t0 + 5);
            feed(mgr, INPUT_END, [f1, f2], [firstLift], t0 + 15);
            if (trailingMove) {
                feed(mgr, INPUT_MOVE, [secondLift], [secondLift], t0 + 20);
            }
            feed(mgr, trailingCancel ? INPUT_CANCEL : INPUT_END, [secondLift], [secondLift], t0 + 25);
        };

        const mgr0 = track(new Hammer(localEl));
        feed(mgr0, INPUT_START, [f1], [f1], 10);
        feed(mgr0, INPUT_END, [f1], [f1], 20);
        expect((mgr0.get('doubletap') as TapRecognizer)._input).toBeNull();

        const mgr1 = track(new Manager(localEl, { recognizers: [[TapRecognizer, { event: 'twofingerdouble', pointers: 2, taps: 2 }]] }));
        const d1 = recordEvents(mgr1, 'twofingerdouble');
        feedTwoFingerTap(mgr1, 10, f2, false, false);
        feedTwoFingerTap(mgr1, 110, f2, false, false);
        expect(d1).toHaveLength(1);
        expect((mgr1.get('twofingerdouble') as TapRecognizer)._input).toBeNull();

        const mgr2 = track(new Manager(localEl, { recognizers: [[TapRecognizer, { event: 'twofingerdouble', pointers: 2, taps: 2 }]] }));
        const d2 = recordEvents(mgr2, 'twofingerdouble');
        feedTwoFingerTap(mgr2, 10, f1, false, false);
        expect((mgr2.get('twofingerdouble') as TapRecognizer)._input).toBeNull();
        feedTwoFingerTap(mgr2, 110, f1, false, false);
        expect(d2).toHaveLength(1);

        const createTwoFingerPair = (withPan: boolean) => {
            const mgr = track(new Manager(localEl, { recognizers: [] }));
            const dt = mgr.add(new TapRecognizer({ event: 'doubletap', pointers: 2, taps: 2, interval: 40 }));
            const st = mgr.add(new TapRecognizer({ event: 'tap', pointers: 2, taps: 1, interval: 40 }));
            if (withPan) {
                mgr.add(new PanRecognizer({ pointers: 1, threshold: 10 }));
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
        feed(pairD.mgr, INPUT_START, [f1], [f1], 10);
        feed(pairD.mgr, INPUT_START, [f1, f2], [f2], 15);
        feed(pairD.mgr, INPUT_END, [f1, f2], [f2], 25);
        feedPoint(pairD.mgr, INPUT_MOVE, 100, 50, { target: localEl, timeStamp: 35 });
        feedPoint(pairD.mgr, INPUT_MOVE, 200, 50, { target: localEl, timeStamp: 45 });

        vi.advanceTimersByTime(80);
        expect(countsA).toEqual([1]);
        expect(pairA.st._input).toBeNull();
        expect(tapsB).toHaveLength(1);
        expect(tapsC).toHaveLength(0);
        expect(tapsD).toHaveLength(0);
        expect(pansD).toHaveLength(1);
        expect(pairD.dt.count).toBe(0);
    });

    it('TapRecognizer resets multi-tap count when exceeding posThreshold or interval', () => {
        const localEl = createHitArea();
        const mgr = track(new Manager(localEl, {
            recognizers: [[TapRecognizer, { event: 'doubletap', taps: 2, posThreshold: 10, interval: 100 }]],
        }));
        const doubles = recordEvents(mgr, 'doubletap');

        const tapAt = (x: number, y: number, t: number) => {
            feedPoint(mgr, INPUT_START, x, y, { target: localEl, timeStamp: t });
            feedPoint(mgr, INPUT_END, x, y, { target: localEl, timeStamp: t + 10 });
        };

        tapAt(50, 50, 100);
        tapAt(100, 50, 130);
        expect(doubles).toHaveLength(0);
        const dt = mgr.get('doubletap') as TapRecognizer;
        expect(dt.count).toBe(1);

        dt.pTime = (dt.pTime ?? Date.now()) - 200;
        tapAt(100, 50, 400);
        expect(doubles).toHaveLength(0);

        tapAt(105, 50, 440);
        expect(doubles).toHaveLength(1);
    });

    it('delayed TapRecognizer timer aborts when disabled or blocked by exclusive curRecognizer', () => {
        vi.useFakeTimers();

        const localEl = createHitArea();
        let tapEnabled = true;
        const mgr1 = track(new Manager(localEl, { recognizers: [] }));
        const dt1 = mgr1.add(new TapRecognizer({ event: 'doubletap', taps: 2, interval: 25 }));
        const st1 = mgr1.add(new TapRecognizer({ event: 'tap', interval: 25, enable: () => tapEnabled }));
        st1.requireFailure(dt1);
        const fired1 = recordEvents(mgr1, 'tap');
        dispatchTap(localEl, 50, 50);
        tapEnabled = false;

        const localEl2 = createHitArea();
        const mgr2 = track(new Manager(localEl2, { recognizers: [] }));
        const pan2 = mgr2.add(new PanRecognizer({ threshold: 5 }));
        const dt2 = mgr2.add(new TapRecognizer({ event: 'doubletap', taps: 2, interval: 25 }));
        const st2 = mgr2.add(new TapRecognizer({ event: 'tap', interval: 25 }));
        st2.requireFailure(dt2);
        const fired2 = recordEvents(mgr2, 'tap');
        dispatchTap(localEl2, 50, 50);
        pan2.state = STATE_BEGAN;
        mgr2.session.curRecognizer = pan2;

        vi.advanceTimersByTime(60);
        expect(fired1).toHaveLength(0);
        expect(st1._input).toBeNull();
        expect(st1.state).toBe(STATE_FAILED);
        expect(mgr1.session.curRecognizer).toBeNull();
        expect(fired2).toHaveLength(0);
    });
});
