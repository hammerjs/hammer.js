import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    DIRECTION_ALL,
    DIRECTION_DOWN,
    DIRECTION_HORIZONTAL,
    DIRECTION_LEFT,
    DIRECTION_RIGHT,
    DIRECTION_UP,
    DIRECTION_VERTICAL,
    FORCED_STOP,
    INPUT_END,
    INPUT_MOVE,
    INPUT_START,
    STATE_RECOGNIZED,
} from '../../../src/constants.ts';
import { Hammer } from '../../../src/hammer.ts';
import type { Manager } from '../../../src/manager.ts';
import { SwipeRecognizer } from '../../../src/recognizers/swipe.ts';
import type { PointerFrame } from '../../../src/pointer.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    createSrcEvent,
    feedInput,
    recordEvents,
} from '../../helpers/dom.ts';

describe('Swipe Gesture', () => {
    let el: HTMLDivElement;
    let hammer: Manager;
    let swipeCount: number;

    function recognizeSwipe(overrides?: Partial<PointerFrame>): void {
        const pointers = overrides?.pointers ?? [{ clientX: 120, clientY: 50 }];
        hammer.recognize(createInputData({
            pointers,
            changedPointers: overrides?.changedPointers ?? pointers,
            eventType: INPUT_END,
            maxPointers: 1,
            distance: 50,
            offsetDirection: DIRECTION_RIGHT,
            speed: 0.8,
            velocityX: 0.8,
            velocityY: 0,
            srcEvent: createSrcEvent({ target: el }),
            target: el,
            ...overrides,
        }));
    }

    beforeEach(() => {
        el = createHitArea();
        hammer = new Hammer(el, { recognizers: [] });
        swipeCount = 0;
    });

    afterEach(() => {
        hammer.destroy();
        cleanupHitAreas();
    });

    it('swipe can be recognized in all four directions', () => {
        hammer.add(new SwipeRecognizer({ direction: DIRECTION_ALL, threshold: 10, velocity: 0.3 }));
        const swipeEvents = recordEvents(hammer, 'swipeup swipedown swipeleft swiperight');

        for (const dir of [DIRECTION_UP, DIRECTION_DOWN, DIRECTION_LEFT, DIRECTION_RIGHT]) {
            const vx = dir === DIRECTION_LEFT ? -1.0 : dir === DIRECTION_RIGHT ? 1.0 : 0;
            const vy = dir === DIRECTION_UP ? -1.0 : dir === DIRECTION_DOWN ? 1.0 : 0;
            recognizeSwipe({
                distance: 40,
                speed: Math.hypot(vx, vy),
                velocityX: vx,
                velocityY: vy,
                offsetDirection: dir,
            });
        }
        expect(swipeEvents).toEqual(['swipeup', 'swipedown', 'swipeleft', 'swiperight']);
    });

    it('checks axis-specific weighted velocity, triggers on late flick, and rejects drag-then-pause', () => {
        hammer.add(new SwipeRecognizer({ direction: DIRECTION_HORIZONTAL, threshold: 10, velocity: 0.3 }));
        hammer.on('swipe', () => {
            swipeCount++;
        });

        recognizeSwipe({ distance: 20, offsetDirection: DIRECTION_RIGHT, speed: Math.hypot(0.1, 0.9), velocityX: 0.1, velocityY: 0.9 });
        expect(swipeCount).toBe(0);

        recognizeSwipe({ distance: 70, offsetDirection: DIRECTION_RIGHT, speed: 0.6, velocityX: 0.6, velocityY: 0 });
        expect(swipeCount).toBe(1);

        recognizeSwipe({ distance: 50, speed: 0.85, velocityX: 0.85, velocityY: 0 });
        expect(swipeCount).toBe(2);

        recognizeSwipe({ distance: 100, speed: 0, velocityX: 0, velocityY: 0 });
        expect(swipeCount).toBe(2);

        hammer.add(new SwipeRecognizer({ direction: DIRECTION_VERTICAL, threshold: 10, velocity: 0.3 }));
        recognizeSwipe({ distance: 20, offsetDirection: DIRECTION_DOWN, speed: Math.hypot(0.9, 0.1), velocityX: 0.9, velocityY: 0.1 });
        expect(swipeCount).toBe(2);

        recognizeSwipe({ distance: 70, offsetDirection: DIRECTION_DOWN, speed: 0.6, velocityX: 0, velocityY: 0.6 });
        expect(swipeCount).toBe(3);
    });

    it('rejects reverse flicks and cross-axis velocity while accepting curved/diagonal swipes in offsetDirection', () => {
        hammer.add(new SwipeRecognizer({ direction: DIRECTION_HORIZONTAL, threshold: 10, velocity: 0.3 }));
        const events = recordEvents(hammer, 'swipeleft swiperight swipeup swipedown');

        recognizeSwipe({ distance: 60, offsetDirection: DIRECTION_RIGHT, direction: DIRECTION_LEFT, speed: 1.2, velocityX: -1.2, velocityY: 0 });
        expect(events).toEqual([]);

        recognizeSwipe({ distance: 90, offsetDirection: DIRECTION_RIGHT, direction: DIRECTION_RIGHT, speed: 1.2, velocityX: 1.2, velocityY: 0 });
        expect(events).toEqual(['swiperight']);

        events.length = 0;
        const curved: Partial<PointerFrame> = {
            distance: 98,
            deltaX: 92,
            deltaY: 34,
            offsetDirection: DIRECTION_RIGHT,
            direction: DIRECTION_DOWN,
            speed: Math.hypot(0.80, 0.85),
            velocityX: 0.80,
            velocityY: 0.85,
        };
        recognizeSwipe(curved);
        expect(events).toEqual(['swiperight']);

        events.length = 0;
        hammer.add(new SwipeRecognizer({ direction: DIRECTION_ALL, threshold: 10, velocity: 0.3 }));
        recognizeSwipe(curved);
        expect(events).toEqual(['swiperight']);

        events.length = 0;
        recognizeSwipe({ ...curved, speed: Math.hypot(0.10, 0.90), velocityX: 0.10, velocityY: 0.90 });
        expect(events).toEqual([]);
    });

    it('enforces default threshold 30 and maxVelocity 80 with custom or disabled maxVelocity', () => {
        const swipe = new SwipeRecognizer();
        expect(swipe.options.threshold).toBe(30);
        expect(swipe.options.maxVelocity).toBe(80);

        hammer.add(swipe);
        hammer.on('swipe', () => {
            swipeCount++;
        });

        recognizeSwipe({ distance: 25, speed: 1.0, velocityX: 1.0 });
        expect(swipeCount).toBe(0);
        recognizeSwipe({ distance: 30, speed: 1.0, velocityX: 1.0 });
        expect(swipeCount).toBe(0);
        recognizeSwipe({ distance: 31, speed: 1.0, velocityX: 1.0 });
        expect(swipeCount).toBe(1);

        const testVel = (dir: number, vx: number, vy: number) => {
            recognizeSwipe({
                offsetDirection: dir,
                speed: Math.hypot(vx, vy),
                velocityX: vx,
                velocityY: vy,
            });
        };

        swipeCount = 0;
        testVel(DIRECTION_RIGHT, 80, 0);
        expect(swipeCount).toBe(1);
        testVel(DIRECTION_RIGHT, 80.1, 0);
        expect(swipeCount).toBe(1);
        testVel(DIRECTION_LEFT, -85, 0);
        expect(swipeCount).toBe(1);
        testVel(DIRECTION_RIGHT, Number.POSITIVE_INFINITY, 0);
        expect(swipeCount).toBe(1);

        swipe.set({ maxVelocity: 5 });
        testVel(DIRECTION_RIGHT, 5, 0);
        expect(swipeCount).toBe(2);
        testVel(DIRECTION_RIGHT, 5.1, 0);
        expect(swipeCount).toBe(2);

        swipe.set({ maxVelocity: 0 });
        testVel(DIRECTION_RIGHT, 120, 0);
        expect(swipeCount).toBe(3);

        swipe.set({ maxVelocity: null as unknown as number });
        testVel(DIRECTION_RIGHT, 120, 0);
        expect(swipeCount).toBe(4);
    });

    it('enforces pointers: 0/2, staggered multi-finger liftoff, and detached/FORCED_STOP emit guards', () => {
        hammer.add(new SwipeRecognizer({ pointers: 0, threshold: 30, velocity: 0.3 }));
        const events = recordEvents(hammer, 'swipe swiperight');

        recognizeSwipe({ maxPointers: 1 });
        expect(events).toEqual(['swiperight', 'swipe']);

        events.length = 0;
        recognizeSwipe({ pointers: [{ clientX: 120, clientY: 50 }, { clientX: 130, clientY: 60 }], maxPointers: 2 });
        expect(events).toEqual(['swiperight', 'swipe']);

        events.length = 0;
        const f1Start = { clientX: 10, clientY: 50 };
        const f2Start = { clientX: 10, clientY: 90 };
        const f1End = { clientX: 110, clientY: 50 };
        const f2End = { clientX: 110, clientY: 90 };
        feedInput(hammer, INPUT_START, [f1Start, f2Start], undefined, { target: el, timeStamp: 1000 });
        feedInput(hammer, INPUT_MOVE, [f1End, f2End], undefined, { target: el, timeStamp: 1030 });
        feedInput(hammer, INPUT_END, [f1End, f2End], [f2End], { target: el, timeStamp: 1035 });
        feedInput(hammer, INPUT_END, [f1End], undefined, { target: el, timeStamp: 1040 });
        expect(events).toEqual(['swiperight', 'swipe']);

        events.length = 0;
        const swipe = hammer.add(new SwipeRecognizer({ pointers: 2, threshold: 10, velocity: 0.3 }));
        recognizeSwipe({ maxPointers: 1 });
        expect(events).toHaveLength(0);

        recognizeSwipe({ pointers: [{ clientX: 120, clientY: 50 }, { clientX: 130, clientY: 60 }], maxPointers: 2 });
        expect(events).toEqual(['swiperight', 'swipe']);

        events.length = 0;
        hammer.session.stopped = FORCED_STOP;
        swipe.state = STATE_RECOGNIZED;
        swipe.emit(createInputData({ offsetDirection: DIRECTION_RIGHT, srcEvent: createSrcEvent() }));
        expect(events).toHaveLength(0);

        const detachedSwipe = new SwipeRecognizer();
        detachedSwipe.state = STATE_RECOGNIZED;
        expect(() => detachedSwipe.emit(createInputData({ offsetDirection: DIRECTION_RIGHT, srcEvent: createSrcEvent() }))).not.toThrow();
    });

    it('SwipeRecognizer accepts readable string direction options alongside numeric bitmasks', () => {
        const swipe = hammer.add(new SwipeRecognizer({ direction: 'horizontal', threshold: 10, velocity: 0.3 }));
        expect(swipe.getTouchAction()).toEqual(['pan-y']);
        const events = recordEvents(hammer, 'swipeleft swiperight swipeup swipedown');

        recognizeSwipe({ distance: 40, offsetDirection: DIRECTION_DOWN, velocityX: 0, velocityY: 1.0, speed: 1.0 });
        expect(events).toEqual([]);

        recognizeSwipe({ distance: 40, offsetDirection: DIRECTION_RIGHT, velocityX: 1.0, velocityY: 0, speed: 1.0 });
        expect(events).toEqual(['swiperight']);

        swipe.set({ direction: 'vertical' });
        expect(swipe.getTouchAction()).toEqual(['pan-x']);
        recognizeSwipe({ distance: 40, offsetDirection: DIRECTION_DOWN, velocityX: 0, velocityY: 1.0, speed: 1.0 });
        expect(events).toEqual(['swiperight', 'swipedown']);
    });
});
