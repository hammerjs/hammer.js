import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hammer } from '../../src/hammer.ts';
import { Manager } from '../../src/manager.ts';
import type { Recognizer } from '../../src/recognizer.ts';
import { Pan } from '../../src/recognizers/pan.ts';
import { Press } from '../../src/recognizers/press.ts';
import { QuickScale } from '../../src/recognizers/quick_scale.ts';
import { Swipe } from '../../src/recognizers/swipe.ts';
import { Tap } from '../../src/recognizers/tap.ts';
import {
    cleanupHitAreas,
    createHitArea,
    dispatchPointerEvent,
    dispatchTap,
    feedPoint,
    recordEvents,
} from '../helpers/dom.ts';

describe('Require Failure', () => {
    const pressPeriod = 40;
    const pressThreshold = 20;
    let managers: Manager[];

    function track(mgr: Manager): Manager {
        managers.push(mgr);
        return mgr;
    }

    function createPressPair(blocker: Recognizer, blockerEvent: string) {
        const area = createHitArea();
        const mgr = track(new Hammer(area, { recognizers: [] }));
        const press = new Press({ time: pressPeriod, threshold: pressThreshold });

        mgr.add(blocker, press);
        blocker.recognizeWith(press);
        press.requireFailure(blocker);

        return {
            el: area,
            hammer: mgr,
            pressEvents: recordEvents(mgr, 'press'),
            blockerEvents: recordEvents(mgr, blockerEvent),
        };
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

    it('Swipe & Press: press fires when swipe fails, pressup blocked when swipe recognizes', () => {
        vi.useFakeTimers();

        const allowRig = createPressPair(new Swipe({ threshold: 1 }), 'swipe');
        const blockRig = createPressPair(new Swipe({ threshold: 1 }), 'swipe');
        const blockPressUp = recordEvents(blockRig.hammer, 'pressup');

        dispatchPointerEvent(allowRig.el, 'start', 50, 50, 10);
        feedPoint(blockRig.hammer, 'start', 50, 50, { target: blockRig.el, timeStamp: 10 });

        vi.advanceTimersByTime(pressPeriod + 40);
        feedPoint(blockRig.hammer, 'move', 58, 50, { target: blockRig.el, timeStamp: 60 });
        feedPoint(blockRig.hammer, 'end', 65, 50, { target: blockRig.el, timeStamp: 68 });

        expect(allowRig.pressEvents).toHaveLength(1);
        expect(blockRig.pressEvents).toHaveLength(1);
        expect(blockRig.blockerEvents.length).toBeGreaterThan(0);
        expect(blockPressUp).toHaveLength(0);
    });

    it('Pan & Press: press fires when pan fails, blocked when pan recognizes', () => {
        vi.useFakeTimers();

        const allowRig = createPressPair(new Pan({ threshold: 1 }), 'panstart');
        const blockRig = createPressPair(new Pan({ threshold: 1 }), 'panstart');

        dispatchPointerEvent(allowRig.el, 'start', 50, 50, 10);
        dispatchPointerEvent(blockRig.el, 'start', 50, 50, 20);
        dispatchPointerEvent(blockRig.el, 'move', 50 + pressThreshold / 4, 50, 20);

        vi.advanceTimersByTime(pressPeriod + 40);
        expect(allowRig.pressEvents).toHaveLength(1);
        expect(blockRig.blockerEvents.length).toBeGreaterThan(0);
        expect(blockRig.pressEvents).toHaveLength(0);
    });

    it('recognizeWith and requireFailure ignore unknown names and Manager.remove cleans up links', () => {
        const localEl = createHitArea();
        const mgr = track(new Manager(localEl, { recognizers: [] }));
        const swipe = new Swipe();
        mgr.add(swipe);
        const pan = new Pan({ threshold: 5 });
        mgr.add(pan);
        const tap = new Tap({ event: 'tap' });
        mgr.add(tap);
        tap.requireFailure(pan);
        pan.requireFailure(swipe);
        tap.recognizeWith(pan);

        const initialSimultaneous = pan.simultaneous.size;
        const initialRequireFail = pan.requireFail.size;
        expect(pan.recognizeWith('nonexistent')).toBe(pan);
        expect(pan.dropRecognizeWith('nonexistent')).toBe(pan);
        expect(pan.requireFailure('nonexistent')).toBe(pan);
        expect(pan.dropRequireFailure('nonexistent')).toBe(pan);
        expect(pan.simultaneous.size).toBe(initialSimultaneous);
        expect(pan.requireFail.size).toBe(initialRequireFail);
        expect(pan.canEmit()).toBe(true);

        const tapEvents = recordEvents(mgr, 'tap');

        dispatchPointerEvent(localEl, 'start', 10, 10);
        dispatchPointerEvent(localEl, 'move', 30, 10);
        mgr.remove('pan');

        expect(pan.state).toBe('possible');
        expect(pan.requireFail.size).toBe(0);
        expect(pan.simultaneous.size).toBe(0);
        expect(tap.requireFail.size).toBe(0);
        expect(tap.canRecognizeWith(pan)).toBe(false);
        expect(tap.canEmit()).toBe(true);

        dispatchTap(localEl, 20, 20);
        expect(tapEvents).toHaveLength(1);
    });

    it('requireFailure is directed (works with default Hammer preset and 3 rapid taps) and ignores self-links', () => {
        vi.useFakeTimers();

        const localEl = createHitArea();
        const mc = track(new Hammer(localEl));
        mc.get('tap')?.set({ interval: 40 });
        mc.get('doubletap')?.set({ interval: 40 });
        mc.get('tap')?.requireFailure('doubletap');

        expect(mc.get('doubletap')?.requireFail.size).toBe(0);

        const tap = mc.get('tap')!;
        tap.requireFailure('tap');
        tap.recognizeWith('tap');
        expect(tap.requireFail.has(tap)).toBe(false);
        expect(tap.canRecognizeWith(tap)).toBe(false);

        const taps = recordEvents(mc, 'tap');
        const doubleTaps = recordEvents(mc, 'doubletap');

        dispatchTap(localEl, 50, 50, 2);
        expect(doubleTaps).toHaveLength(1);

        const localEl2 = createHitArea();
        const mc2 = track(new Manager(localEl2, { recognizers: [] }));
        const dt2 = new Tap({ event: 'doubletap', taps: 2, interval: 40 });
        mc2.add(dt2);
        const st2 = new Tap({ event: 'tap', taps: 1, interval: 40 });
        mc2.add(st2);
        st2.recognizeWith(dt2);
        st2.requireFailure(dt2);
        const dt2Events = recordEvents(mc2, 'doubletap');
        dispatchTap(localEl2, 50, 50, 3);
        expect(dt2Events).toHaveLength(1);

        vi.advanceTimersByTime(70);
        expect(taps).toHaveLength(0);
    });

    it('cross-manager requireFailure does not deadlock after prior session ends or non-forced stop(), and cleans up on destroy', () => {
        const outerEl = createHitArea();
        const innerEl = document.createElement('div');
        outerEl.appendChild(innerEl);

        const outerMgr = track(new Manager(outerEl, {
            recognizers: [new Pan({ direction: 'horizontal', threshold: 10 })],
        }));
        const innerMgr = track(new Manager(innerEl, {
            recognizers: [new Pan({ direction: 'vertical', threshold: 10 })],
        }));
        outerMgr.get('pan')?.requireFailure(innerMgr.get('pan')!);

        const outerStarts = recordEvents(outerMgr, 'panstart');

        feedPoint(innerMgr, 'start', 50, 10, { target: innerEl, timeStamp: 10 });
        feedPoint(innerMgr, 'move', 50, 60, { target: innerEl, timeStamp: 25 });
        feedPoint(innerMgr, 'end', 50, 60, { target: innerEl, timeStamp: 40 });

        feedPoint(outerMgr, 'start', 10, 50, { target: outerEl, timeStamp: 100 });
        feedPoint(outerMgr, 'move', 60, 50, { target: outerEl, timeStamp: 120 });
        feedPoint(outerMgr, 'end', 60, 50, { target: outerEl, timeStamp: 135 });
        expect(outerStarts).toHaveLength(1);

        // Non-forced stop() on innerMgr leaving inner pan in STATE_BEGAN
        innerMgr.on('panstart', () => {
            innerMgr.stop();
        });
        feedPoint(innerMgr, 'start', 50, 10, { target: innerEl, timeStamp: 200 });
        feedPoint(innerMgr, 'move', 50, 40, { target: innerEl, timeStamp: 210 });
        feedPoint(innerMgr, 'end', 50, 40, { target: innerEl, timeStamp: 220 });

        feedPoint(outerMgr, 'start', 10, 50, { target: outerEl, timeStamp: 300 });
        feedPoint(outerMgr, 'move', 60, 50, { target: outerEl, timeStamp: 320 });
        feedPoint(outerMgr, 'end', 60, 50, { target: outerEl, timeStamp: 335 });
        expect(outerStarts).toHaveLength(2);

        const innerPan = innerMgr.get('pan')!;
        innerMgr.destroy();
        expect(outerMgr.get('pan')?.requireFail).toHaveLength(0);
        expect(innerPan.requireFail).toHaveLength(0);

        // Non-forced stop() leaving an active inner Press gets reset when outer starts a new gesture
        const pressInner = track(new Manager(innerEl, { recognizers: [new Press({ time: 0 })] }));
        const pressOuter = track(new Manager(outerEl, { recognizers: [new Pan({ direction: 'horizontal', threshold: 10 })] }));
        const innerPress = pressInner.get('press')!;
        pressOuter.get('pan')?.requireFailure(innerPress);
        pressInner.on('press', () => {
            pressInner.stop();
        });
        feedPoint(pressInner, 'start', 50, 50, { target: innerEl, timeStamp: 400 });
        feedPoint(pressInner, 'end', 50, 50, { target: innerEl, timeStamp: 410 });
        expect(innerPress.isActive()).toBe(true);

        const outerPressPan = recordEvents(pressOuter, 'panstart');
        feedPoint(pressOuter, 'start', 10, 50, { target: outerEl, timeStamp: 500 });
        expect(innerPress.isActive()).toBe(false);
        expect(innerPress.state).toBe('possible');
        feedPoint(pressOuter, 'move', 60, 50, { target: outerEl, timeStamp: 520 });
        feedPoint(pressOuter, 'end', 60, 50, { target: outerEl, timeStamp: 535 });
        expect(outerPressPan).toEqual(['panstart']);
    });

    it('evaluates same-Manager requireFailure dependencies first regardless of registration order', () => {
        vi.useFakeTimers();

        // 1. [tap, doubletap] reversed (both without and with recognizeWith)
        for (const simultaneous of [false, true]) {
            const area = createHitArea();
            const tap = new Tap({ event: 'tap', interval: 40 });
            const doubletap = new Tap({ event: 'doubletap', taps: 2, interval: 40 });
            if (simultaneous) {
                tap.recognizeWith(doubletap);
            }
            tap.requireFailure(doubletap);
            const mc = track(new Manager(area, { recognizers: [tap, doubletap] }));
            const events = recordEvents(mc, 'tap doubletap');

            dispatchTap(area, 50, 50, 2);
            expect(vi.getTimerCount()).toBe(0);
            vi.advanceTimersByTime(60);
            expect(events).toEqual(['doubletap']);

            events.length = 0;
            dispatchTap(area, 50, 50, 1);
            vi.advanceTimersByTime(60);
            expect(events).toEqual(['tap']);
        }

        // 2. [pan, quickscale] reversed with threshold: 0 Pan
        {
            const area = createHitArea();
            const pan = new Pan({ threshold: 0, direction: 'all' });
            const quickscale = new QuickScale({ threshold: 10 });
            pan.requireFailure(quickscale);
            const mc = track(new Manager(area, { recognizers: [pan, quickscale] }));
            const events = recordEvents(mc, 'panstart quickscalestart');

            // Tap + vertical drag activates QuickScale and blocks Pan
            feedPoint(mc, 'start', 50, 50, { target: area, timeStamp: 10 });
            feedPoint(mc, 'end', 50, 50, { target: area, timeStamp: 30 });
            feedPoint(mc, 'start', 50, 50, { target: area, timeStamp: 100 });
            feedPoint(mc, 'move', 50, 70, { target: area, timeStamp: 120 });
            feedPoint(mc, 'end', 50, 70, { target: area, timeStamp: 140 });
            expect(events).toEqual(['quickscalestart']);

            // Tap + horizontal drag fails QuickScale and hands off to Pan
            events.length = 0;
            feedPoint(mc, 'start', 50, 50, { target: area, timeStamp: 500 });
            feedPoint(mc, 'end', 50, 50, { target: area, timeStamp: 520 });
            feedPoint(mc, 'start', 50, 50, { target: area, timeStamp: 590 });
            feedPoint(mc, 'move', 75, 50, { target: area, timeStamp: 610 });
            feedPoint(mc, 'end', 75, 50, { target: area, timeStamp: 630 });
            expect(events).toEqual(['panstart']);
        }

        // 3. [press, swipe] reversed: swipe suppresses pressup
        {
            const area = createHitArea();
            const press = new Press({ time: pressPeriod, threshold: pressThreshold });
            const swipe = new Swipe({ threshold: 1 });
            press.recognizeWith(swipe);
            press.requireFailure(swipe);
            const mc = track(new Manager(area, { recognizers: [press, swipe] }));
            const events = recordEvents(mc, 'press pressup swipe');

            feedPoint(mc, 'start', 50, 50, { target: area, timeStamp: 10 });
            vi.advanceTimersByTime(pressPeriod + 40);
            feedPoint(mc, 'move', 58, 50, { target: area, timeStamp: 60 });
            feedPoint(mc, 'end', 65, 50, { target: area, timeStamp: 68 });
            expect(events).toEqual(['press', 'swipe']);
        }

        // 4. Transitive chain [tap, doubletap, triple], real cycle safety, and dropRequireFailure cache invalidation
        {
            const area = createHitArea();
            const tap = new Tap({ event: 'tap', interval: 40 });
            const doubletap = new Tap({ event: 'doubletap', taps: 2, interval: 40 });
            const triple = new Tap({ event: 'triple', taps: 3, interval: 40 });
            const mc = track(new Manager(area, { recognizers: [tap, doubletap, triple] }));
            const events = recordEvents(mc, 'tap doubletap triple');

            // Prime cached eval order before adding requireFailure dynamically
            dispatchTap(area, 50, 50, 1);
            expect(events).toEqual(['tap']);

            tap.requireFailure(doubletap);
            doubletap.requireFailure(triple);
            events.length = 0;

            dispatchTap(area, 50, 50, 3);
            expect(vi.getTimerCount()).toBe(0);
            vi.advanceTimersByTime(60);
            expect(events).toEqual(['triple']);

            events.length = 0;
            dispatchTap(area, 50, 50, 2);
            expect(vi.getTimerCount()).toBe(1);
            vi.advanceTimersByTime(60);
            expect(events).toEqual(['doubletap']);

            // Real 3-cycle (tap -> doubletap -> triple -> tap) terminates cleanly without stack overflow
            triple.requireFailure(tap);
            expect(() => dispatchTap(area, 50, 50, 1)).not.toThrow();
            vi.advanceTimersByTime(60);

            // Dropping all links restores registration order [tap, doubletap, triple] (proving cache invalidation)
            tap.dropRequireFailure(doubletap);
            doubletap.dropRequireFailure(triple);
            triple.dropRequireFailure(tap);
            events.length = 0;
            dispatchTap(area, 50, 50, 2);
            expect(events).toEqual(['tap', 'tap']);
        }
    });

    it('preserves terminal state when a recognizer disables itself during emit so dependents and siblings stay blocked', () => {
        vi.useFakeTimers();

        // 1. Self-disabling doubletap during 'doubletap' still blocks tap.requireFailure(doubletap) on tap 2
        {
            const area = createHitArea();
            const doubletap = new Tap({ event: 'doubletap', taps: 2, interval: 40 });
            const tap = new Tap({ event: 'tap', interval: 40 });
            tap.recognizeWith(doubletap);
            tap.requireFailure(doubletap);
            const mc = track(new Manager(area, { recognizers: [doubletap, tap] }));
            const events = recordEvents(mc, 'tap doubletap');
            mc.on('doubletap', () => {
                doubletap.set({ enable: false });
            });

            dispatchTap(area, 50, 50, 2);
            expect(vi.getTimerCount()).toBe(0);
            vi.advanceTimersByTime(60);
            expect(events).toEqual(['doubletap']);

            // Subsequent single tap succeeds now that doubletap is disabled
            events.length = 0;
            dispatchTap(area, 50, 50, 1);
            vi.advanceTimersByTime(60);
            expect(events).toEqual(['tap']);
        }

        // 2. Self-disabling Pan during 'panend' still blocks an exclusive sibling Tap on that same pointerup
        {
            const area = createHitArea();
            const pan = new Pan({ threshold: 5, direction: 'all' });
            const tap = new Tap({ threshold: 50, time: 250 });
            const mc = track(new Manager(area, { recognizers: [pan, tap] }));
            const events = recordEvents(mc, 'panend tap');
            mc.on('panend', () => {
                pan.set({ enable: false });
            });

            feedPoint(mc, 'start', 50, 50, { target: area, timeStamp: 10 });
            feedPoint(mc, 'move', 62, 50, { target: area, timeStamp: 20 });
            feedPoint(mc, 'end', 62, 50, { target: area, timeStamp: 30 });
            expect(events).toEqual(['panend']);

            events.length = 0;
            dispatchTap(area, 50, 50, 1);
            expect(events).toEqual(['tap']);
        }
    });

    it('cancels pending requireFailure dependents (Tap, Press, QuickScale) immediately when a required recognizer commits', () => {
        vi.useFakeTimers();

        // 1. Cross-manager pending child Tap cancelled when parent DoubleTap commits on parent-only tap 2
        {
            const parentEl = createHitArea();
            const childEl = document.createElement('div');
            parentEl.appendChild(childEl);

            const parentMgr = track(new Manager(parentEl, {
                recognizers: [new Tap({ event: 'doubletap', taps: 2, interval: 40 })],
            }));
            const childTap = new Tap({ event: 'tap', interval: 40 });
            const childMgr = track(new Manager(childEl, { recognizers: [childTap] }));
            childTap.requireFailure(parentMgr.get('doubletap')!);

            const parentEvents = recordEvents(parentMgr, 'doubletap');
            const childEvents = recordEvents(childMgr, 'tap');

            // Tap 1 on child bubbles to parent and arms childTap
            dispatchTap(childEl, 50, 50, 1);
            expect(vi.getTimerCount()).toBe(1);

            // Tap 2 on parent only commits doubletap and cancels childTap's timer immediately
            dispatchTap(parentEl, 50, 50, 1);
            expect(parentEvents).toEqual(['doubletap']);
            expect(vi.getTimerCount()).toBe(0);
            expect(childTap.state).toBe('failed');

            vi.advanceTimersByTime(60);
            expect(childEvents).toEqual([]);
        }

        // 2. Pending Press (with recognizeWith + requireFailure) cancelled immediately when Pan commits
        {
            const area = createHitArea();
            const pan = new Pan({ threshold: 10, direction: 'all' });
            const press = new Press({ time: 100, threshold: 25 });
            press.recognizeWith(pan);
            press.requireFailure(pan);
            const mc = track(new Manager(area, { recognizers: [pan, press] }));
            const events = recordEvents(mc, 'panstart press');
            mc.on('panstart', () => {
                pan.set({ enable: false });
            });

            feedPoint(mc, 'start', 50, 50, { target: area, timeStamp: 10 });
            expect(vi.getTimerCount()).toBe(1);

            feedPoint(mc, 'move', 65, 50, { target: area, timeStamp: 20 });
            expect(events).toEqual(['panstart']);
            expect(vi.getTimerCount()).toBe(0);
            expect(press.state).toBe('failed');

            vi.advanceTimersByTime(150);
            expect(events).toEqual(['panstart']);
        }

        // 3. Armed QuickScale disarms immediately when a required Pan commits
        {
            const area = createHitArea();
            const pan = new Pan({ threshold: 5, direction: 'horizontal' });
            const quickscale = new QuickScale({ threshold: 15 });
            quickscale.recognizeWith(pan);
            quickscale.requireFailure(pan);
            const mc = track(new Manager(area, { recognizers: [pan, quickscale] }));

            // Tap 1 primes QuickScale, tap 2 start arms it ('pending')
            feedPoint(mc, 'start', 50, 50, { target: area, timeStamp: 10 });
            feedPoint(mc, 'end', 50, 50, { target: area, timeStamp: 30 });
            feedPoint(mc, 'start', 50, 50, { target: area, timeStamp: 100 });
            expect(quickscale.state).toBe('pending');
            expect(mc.touchAction).toBe('none');

            // Horizontal move triggers Pan (< QuickScale threshold) and immediately disarms QuickScale
            feedPoint(mc, 'move', 60, 50, { target: area, timeStamp: 120 });
            expect(quickscale.state).toBe('failed');
            expect(mc.touchAction).toBe('pan-y pinch-zoom');
        }
    });
});
