import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { simulateGesture, utils } from '../helpers/utils.js';

describe('Nested gesture recognizers', () => {
    let managers;

    function track(mgr) {
        managers.push(mgr);
        return mgr;
    }

    function createNestedPair(childRec, parentRecs) {
        const parent = utils.createHitArea();
        const child = utils.createHitArea(parent);
        const hammerParent = track(new Hammer.Manager(parent, { touchAction: 'none' }));
        const hammerChild = track(new Hammer.Manager(child, { touchAction: 'none' }));

        hammerChild.add(childRec);
        hammerParent.add(parentRecs);
        return { parent, child, hammerParent, hammerChild };
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        managers = [];
    });

    afterEach(() => {
        while (managers.length) {
            managers.pop().destroy();
        }
        vi.useRealTimers();
    });

    it('Tap Child + Pan/Swipe Parent: tap fires only on child; pan/swipe fires only on parent', async () => {
        expect.assertions(4);

        const pan = new Hammer.Pan({ direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5, pointers: 1 });
        const swipe = new Hammer.Swipe({ direction: Hammer.DIRECTION_HORIZONTAL, threshold: 20, velocity: 0.3 });
        swipe.recognizeWith(pan);
        const rig = createNestedPair(new Hammer.Tap(), [pan, swipe]);

        const childTaps = utils.recordEvents(rig.hammerChild, 'tap');
        const parentEvents = utils.recordEvents(rig.hammerParent, 'tap panstart panleft panend swipe swipeleft');

        // 1. Tap on child fires only child tap
        utils.dispatchTap(rig.child, 50, 50);
        expect(childTaps, 'tap on child fires child tap').toEqual(['tap']);
        expect(parentEvents, 'tap on child does not trigger parent tap, pan, or swipe').toEqual([]);

        // 2. Fast leftward swipe starting on child fires parent pan + swipe without child tap
        childTaps.length = 0;
        await simulateGesture('swipe', rig.child, { duration: 60, deltaX: -180, deltaY: 0 });
        expect(childTaps, 'swipe/pan starting on child does not fire child tap').toEqual([]);
        expect(
            parentEvents.includes('panstart') &&
            parentEvents.includes('panend') &&
            parentEvents.includes('swipe') &&
            parentEvents.includes('swipeleft'),
            'swipe/pan starting on child triggers parent pan and swipeleft',
        ).toBeTruthy();
    });

    it('Press Child + Pan Parent: press stays on child, and press followed by pan fires both', async () => {
        expect.assertions(4);

        const period = 40;
        const pressOnly = createNestedPair(new Hammer.Press({ time: period }), [new Hammer.Pan({ threshold: 5, pointers: 1 })]);
        const pressAndPan = createNestedPair(new Hammer.Press({ time: period }), [new Hammer.Pan({ threshold: 5, pointers: 1 })]);

        const childPress1 = utils.recordEvents(pressOnly.hammerChild, 'press');
        const parentPress1 = utils.recordEvents(pressOnly.hammerParent, 'press');
        const childPress2 = utils.recordEvents(pressAndPan.hammerChild, 'press');
        const parentPan2 = utils.recordEvents(pressAndPan.hammerParent, 'panend');

        utils.dispatchTouchEvent(pressOnly.child, 'start', 0, 10, 10);
        utils.dispatchTouchEvent(pressAndPan.child, 'start', 0, 10, 20);

        vi.advanceTimersByTime(period + 30);

        utils.dispatchTouchEvent(pressAndPan.child, 'move', 10, 10, 20);
        utils.dispatchTouchEvent(pressAndPan.child, 'move', 20, 10, 20);
        utils.dispatchTouchEvent(pressAndPan.child, 'move', 30, 10, 20);
        utils.dispatchTouchEvent(pressAndPan.child, 'end', 30, 10, 20);

        expect(childPress1, 'press fires on child').toEqual(['press']);
        expect(parentPress1, 'press does not fire on parent').toEqual([]);
        expect(childPress2, 'press fires on child before pan').toEqual(['press']);
        expect(parentPan2, 'pan fires on parent after child press').toEqual(['panend']);
    });
});
