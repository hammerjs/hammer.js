import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Hammer } from '../../../src/hammer.ts';
import type { Manager } from '../../../src/manager.ts';
import { Swipe } from '../../../src/recognizers/swipe.ts';
import type { GestureFrame } from '../../../src/gesture_session.ts';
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

    function recognizeSwipe(overrides?: Parameters<typeof createInputData>[0]): void {
        const pointers = overrides?.pointers ?? [{ clientX: 120, clientY: 50 }];
        hammer.get('swipe')!.recognize(createInputData({
            pointers,
            changedPointers: overrides?.changedPointers ?? pointers,
            phase: 'end',
            maxPointers: 1,
            distance: 50,
            offsetDirection: 'right',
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
        hammer.add(new Swipe({ direction: 'all', threshold: 10, velocity: 0.3 }));
        const swipeDirs: string[] = [];
        hammer.on('swipe', (ev) => {
            swipeDirs.push(ev.direction);
        });

        for (const dir of ['up', 'down', 'left', 'right'] as const) {
            const vx = dir === 'left' ? -1.0 : dir === 'right' ? 1.0 : 0;
            const vy = dir === 'up' ? -1.0 : dir === 'down' ? 1.0 : 0;
            recognizeSwipe({
                distance: 40,
                speed: Math.hypot(vx, vy),
                velocityX: vx,
                velocityY: vy,
                offsetDirection: dir,
            });
        }
        expect(swipeDirs).toEqual(['up', 'down', 'left', 'right']);
    });

    it('checks axis-specific weighted velocity, triggers on late flick, and rejects drag-then-pause', () => {
        hammer.add(new Swipe({ direction: 'horizontal', threshold: 10, velocity: 0.3 }));
        hammer.on('swipe', () => {
            swipeCount++;
        });

        recognizeSwipe({ distance: 20, offsetDirection: 'right', speed: Math.hypot(0.1, 0.9), velocityX: 0.1, velocityY: 0.9 });
        expect(swipeCount).toBe(0);

        recognizeSwipe({ distance: 70, offsetDirection: 'right', speed: 0.6, velocityX: 0.6, velocityY: 0 });
        expect(swipeCount).toBe(1);

        recognizeSwipe({ distance: 50, speed: 0.85, velocityX: 0.85, velocityY: 0 });
        expect(swipeCount).toBe(2);

        recognizeSwipe({ distance: 100, speed: 0, velocityX: 0, velocityY: 0 });
        expect(swipeCount).toBe(2);

        hammer.add(new Swipe({ direction: 'vertical', threshold: 10, velocity: 0.3 }));
        recognizeSwipe({ distance: 20, offsetDirection: 'down', speed: Math.hypot(0.9, 0.1), velocityX: 0.9, velocityY: 0.1 });
        expect(swipeCount).toBe(2);

        recognizeSwipe({ distance: 70, offsetDirection: 'down', speed: 0.6, velocityX: 0, velocityY: 0.6 });
        expect(swipeCount).toBe(3);
    });

    it('rejects reverse flicks and cross-axis velocity while accepting curved/diagonal swipes in offsetDirection', () => {
        hammer.add(new Swipe({ direction: 'horizontal', threshold: 10, velocity: 0.3 }));
        const dirs: string[] = [];
        hammer.on('swipe', (ev) => {
            dirs.push(ev.direction);
        });

        recognizeSwipe({ distance: 60, offsetDirection: 'right', direction: 'left', speed: 1.2, velocityX: -1.2, velocityY: 0 });
        expect(dirs).toEqual([]);

        recognizeSwipe({ distance: 90, offsetDirection: 'right', direction: 'right', speed: 1.2, velocityX: 1.2, velocityY: 0 });
        expect(dirs).toEqual(['right']);

        dirs.length = 0;
        const curved: Partial<GestureFrame> = {
            distance: 98,
            deltaX: 92,
            deltaY: 34,
            offsetDirection: 'right',
            direction: 'down',
            speed: Math.hypot(0.80, 0.85),
            velocityX: 0.80,
            velocityY: 0.85,
        };
        recognizeSwipe(curved);
        expect(dirs).toEqual(['right']);

        dirs.length = 0;
        hammer.add(new Swipe({ direction: 'all', threshold: 10, velocity: 0.3 }));
        recognizeSwipe(curved);
        expect(dirs).toEqual(['right']);

        dirs.length = 0;
        recognizeSwipe({ ...curved, speed: Math.hypot(0.10, 0.90), velocityX: 0.10, velocityY: 0.90 });
        expect(dirs).toEqual([]);
    });

    it('enforces default threshold 30 and maxVelocity 80 with custom or disabled maxVelocity', () => {
        const swipe = new Swipe();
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

        const testVel = (dir: 'none' | 'left' | 'right' | 'up' | 'down', vx: number, vy: number) => {
            recognizeSwipe({
                offsetDirection: dir,
                speed: Math.hypot(vx, vy),
                velocityX: vx,
                velocityY: vy,
            });
        };

        swipeCount = 0;
        testVel('right', 80, 0);
        expect(swipeCount).toBe(1);
        testVel('right', 80.1, 0);
        expect(swipeCount).toBe(1);
        testVel('left', -85, 0);
        expect(swipeCount).toBe(1);
        testVel('right', Number.POSITIVE_INFINITY, 0);
        expect(swipeCount).toBe(1);

        swipe.set({ maxVelocity: 5 });
        testVel('right', 5, 0);
        expect(swipeCount).toBe(2);
        testVel('right', 5.1, 0);
        expect(swipeCount).toBe(2);

        swipe.set({ maxVelocity: 0 });
        testVel('right', 120, 0);
        expect(swipeCount).toBe(3);

        swipe.set({ maxVelocity: null as unknown as number });
        testVel('right', 120, 0);
        expect(swipeCount).toBe(4);
    });

    it('enforces pointers: 0/2, staggered multi-finger liftoff, and detached/FORCED_STOP emit guards', () => {
        hammer.add(new Swipe({ pointers: 0, threshold: 30, velocity: 0.3 }));
        const events = recordEvents(hammer, 'swipe');

        recognizeSwipe({ maxPointers: 1 });
        expect(events).toEqual(['swipe']);

        events.length = 0;
        recognizeSwipe({ pointers: [{ clientX: 120, clientY: 50 }, { clientX: 130, clientY: 60 }], maxPointers: 2 });
        expect(events).toEqual(['swipe']);

        events.length = 0;
        const f1Start = { clientX: 10, clientY: 50 };
        const f2Start = { clientX: 10, clientY: 90 };
        const f1End = { clientX: 110, clientY: 50 };
        const f2End = { clientX: 110, clientY: 90 };
        feedInput(hammer, 'start', [f1Start, f2Start], undefined, { target: el, timeStamp: 1000 });
        feedInput(hammer, 'move', [f1End, f2End], undefined, { target: el, timeStamp: 1030 });
        feedInput(hammer, 'end', [f1End, f2End], [f2End], { target: el, timeStamp: 1035 });
        feedInput(hammer, 'end', [f1End], undefined, { target: el, timeStamp: 1040 });
        expect(events).toEqual(['swipe']);

        events.length = 0;
        const swipe = new Swipe({ pointers: 2, threshold: 10, velocity: 0.3 });
        hammer.add(swipe);
        recognizeSwipe({ maxPointers: 1 });
        expect(events).toHaveLength(0);

        recognizeSwipe({ pointers: [{ clientX: 120, clientY: 50 }, { clientX: 130, clientY: 60 }], maxPointers: 2 });
        expect(events).toEqual(['swipe']);

        events.length = 0;
        feedInput(hammer, 'start', [f1Start, f2Start], undefined, { target: el, timeStamp: 2000 });
        hammer.stop(true);
        feedInput(hammer, 'move', [f1End, f2End], undefined, { target: el, timeStamp: 2020 });
        feedInput(hammer, 'end', [f1End, f2End], undefined, { target: el, timeStamp: 2030 });
        expect(events).toHaveLength(0);

        const detachedSwipe = new Swipe();
        expect(() => detachedSwipe.recognize(createInputData({
            phase: 'end',
            distance: 60,
            velocityX: 1,
            speed: 1,
            offsetDirection: 'right',
            srcEvent: createSrcEvent(),
        }))).not.toThrow();
    });

    it('Swipe accepts readable string direction options alongside array directions', () => {
        const swipe = new Swipe({ direction: 'horizontal', threshold: 10, velocity: 0.3 });
        hammer.add(swipe);
        expect(swipe.getTouchAction()).toEqual(['pan-y']);
        const dirs: string[] = [];
        hammer.on('swipe', (ev) => {
            dirs.push(ev.direction);
        });

        recognizeSwipe({ distance: 40, offsetDirection: 'down', velocityX: 0, velocityY: 1.0, speed: 1.0 });
        expect(dirs).toEqual([]);

        recognizeSwipe({ distance: 40, offsetDirection: 'right', velocityX: 1.0, velocityY: 0, speed: 1.0 });
        expect(dirs).toEqual(['right']);

        swipe.set({ direction: 'vertical' });
        expect(swipe.getTouchAction()).toEqual(['pan-x']);
        recognizeSwipe({ distance: 40, offsetDirection: 'down', velocityX: 0, velocityY: 1.0, speed: 1.0 });
        expect(dirs).toEqual(['right', 'down']);
    });
});
