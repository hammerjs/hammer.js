import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DIRECTION_HORIZONTAL } from '../../src/constants.ts';
import { Manager } from '../../src/manager.ts';
import type { Recognizer } from '../../src/recognizer.ts';
import { PanRecognizer } from '../../src/recognizers/pan.ts';
import { PressRecognizer } from '../../src/recognizers/press.ts';
import { SwipeRecognizer } from '../../src/recognizers/swipe.ts';
import { TapRecognizer } from '../../src/recognizers/tap.ts';
import {
    cleanupHitAreas,
    createHitArea,
    dispatchPointerEvent,
    dispatchTap,
    recordEvents,
    simulateMotion,
} from '../helpers/dom.ts';

describe('Nested gesture recognizers', () => {
    let managers: Manager[];

    function track(mgr: Manager): Manager {
        managers.push(mgr);
        return mgr;
    }

    function createNestedPair(childRec: Recognizer, parentRecs: Recognizer[]) {
        const parent = createHitArea();
        const child = createHitArea(parent);
        const hammerParent = track(new Manager(parent, { touchAction: 'none' }));
        const hammerChild = track(new Manager(child, { touchAction: 'none' }));

        hammerChild.add(childRec);
        hammerParent.add(...parentRecs);
        return { parent, child, hammerParent, hammerChild };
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

    it('Tap Child + Pan/Swipe Parent: tap fires only on child; pan/swipe fires only on parent', async () => {
        const pan = new PanRecognizer({ direction: DIRECTION_HORIZONTAL, threshold: 5, pointers: 1 });
        const swipe = new SwipeRecognizer({ direction: DIRECTION_HORIZONTAL, threshold: 20, velocity: 0.3 });
        swipe.recognizeWith(pan);
        const rig = createNestedPair(new TapRecognizer(), [pan, swipe]);

        const childTaps = recordEvents(rig.hammerChild, 'tap');
        const parentEvents = recordEvents(rig.hammerParent, 'tap panstart panleft panend swipe swipeleft');

        dispatchTap(rig.child, 50, 50);
        expect(childTaps).toEqual(['tap']);
        expect(parentEvents).toEqual([]);

        childTaps.length = 0;
        await simulateMotion(rig.child, { duration: 60, deltaX: -180, deltaY: 0, easing: 'cubic' });
        expect(childTaps).toEqual([]);
        expect(parentEvents).toEqual(expect.arrayContaining(['panstart', 'panend', 'swipe', 'swipeleft']));
    });

    it('Press Child + Pan Parent: press stays on child, and press followed by pan fires both', () => {
        vi.useFakeTimers();

        const period = 40;
        const pressOnly = createNestedPair(
            new PressRecognizer({ time: period }),
            [new PanRecognizer({ threshold: 5, pointers: 1 })],
        );
        const pressAndPan = createNestedPair(
            new PressRecognizer({ time: period }),
            [new PanRecognizer({ threshold: 5, pointers: 1 })],
        );

        const childPress1 = recordEvents(pressOnly.hammerChild, 'press');
        const parentPress1 = recordEvents(pressOnly.hammerParent, 'press');
        const childPress2 = recordEvents(pressAndPan.hammerChild, 'press');
        const parentPan2 = recordEvents(pressAndPan.hammerParent, 'panend');

        dispatchPointerEvent(pressOnly.child, 'start', 0, 10, 10);
        dispatchPointerEvent(pressAndPan.child, 'start', 0, 10, 20);

        vi.advanceTimersByTime(period + 30);
        dispatchPointerEvent(pressAndPan.child, 'move', 10, 10, 20);
        dispatchPointerEvent(pressAndPan.child, 'move', 20, 10, 20);
        dispatchPointerEvent(pressAndPan.child, 'move', 30, 10, 20);
        dispatchPointerEvent(pressAndPan.child, 'end', 30, 10, 20);

        expect(childPress1).toEqual(['press']);
        expect(parentPress1).toEqual([]);
        expect(childPress2).toEqual(['press']);
        expect(parentPan2).toEqual(['panend']);
    });
});
