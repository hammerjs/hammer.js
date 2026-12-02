import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Hammer } from '../../../src/hammer.ts';
import type { Manager } from '../../../src/manager.ts';
import { Pan } from '../../../src/recognizers/pan.ts';
import { Pinch } from '../../../src/recognizers/pinch.ts';
import { GestureSession } from '../../../src/gesture_session.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    createSrcEvent,
    feedInput,
    recordEvents,
} from '../../helpers/dom.ts';

describe('Pinch Gesture', () => {
    let el: HTMLDivElement;
    let hammer: Manager;

    beforeEach(() => {
        el = createHitArea();
        hammer = new Hammer(el, { recognizers: [] });
    });

    afterEach(() => {
        hammer.destroy();
        cleanupHitAreas();
    });

    it('Pinch event flow emits start, move, end, and cancel on cancel or pointer count drop', () => {
        const pinch = new Pinch({ enable: true, threshold: 0.1 });
        hammer.add(pinch);
        const srcEv = createSrcEvent();
        const twoPtrs = [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }];

        const events: string[] = [];
        for (const name of ['pinchstart', 'pinchmove', 'pinchend', 'pinchcancel'] as const) {
            hammer.on(name, (ev) => {
                events.push(`${ev.type}:${ev.scale}`);
            });
        }
        pinch.recognize(createInputData({ phase: 'move', pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        pinch.recognize(createInputData({ phase: 'move', pointers: twoPtrs, scale: 0.6, srcEvent: srcEv }));
        pinch.recognize(createInputData({ phase: 'end', pointers: twoPtrs, scale: 0.6, srcEvent: srcEv }));
        expect(events).toEqual(['pinchstart:1.5', 'pinchmove:0.6', 'pinchend:0.6']);

        events.length = 0;
        pinch.recognize(createInputData({ phase: 'move', pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        pinch.recognize(createInputData({ phase: 'cancel', pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        expect(events).toEqual(['pinchstart:1.5', 'pinchcancel:1.5']);

        events.length = 0;
        pinch.recognize(createInputData({ phase: 'move', pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        pinch.recognize(createInputData({ phase: 'move', pointers: [{ clientX: 0, clientY: 0 }], scale: 1.5, srcEvent: srcEv }));
        expect(events).toEqual(['pinchstart:1.5', 'pinchcancel:1.5']);
    });

    it('GestureSession guards overlapping start pointers for scale', () => {
        const overlapping = [{ pointerId: 1, clientX: 50, clientY: 50 }, { pointerId: 2, clientX: 50, clientY: 50 }] as PointerEvent[];
        const spread = [{ pointerId: 1, clientX: 20, clientY: 50 }, { pointerId: 2, clientX: 80, clientY: 50 }] as PointerEvent[];

        let session = new GestureSession();
        const startOverlap = session.createFrame('start', {
            pointers: overlapping,
            changedPointers: overlapping,
            timeStamp: 10,
            srcEvent: createSrcEvent({ target: el, timeStamp: 10 }),
        }, el);
        expect(startOverlap.scale).toBe(1);

        const moveFromOverlap = session.createFrame('move', {
            pointers: spread,
            changedPointers: spread,
            timeStamp: 20,
            srcEvent: createSrcEvent({ target: el, timeStamp: 20 }),
        }, el);
        expect(moveFromOverlap.scale).toBe(1);

        session = new GestureSession();
        const startPair = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: 10, clientY: 0 }] as PointerEvent[];
        const doubledPair = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: 20, clientY: 0 }] as PointerEvent[];
        session.createFrame('start', {
            pointers: startPair,
            changedPointers: startPair,
            timeStamp: 30,
            srcEvent: createSrcEvent({ target: el, timeStamp: 30 }),
        }, el);

        const moveDoubled = session.createFrame('move', {
            pointers: doubledPair,
            changedPointers: doubledPair,
            timeStamp: 40,
            srcEvent: createSrcEvent({ target: el, timeStamp: 40 }),
        }, el);
        expect(moveDoubled.scale).toBe(2);
    });

    it('cancelling 1-finger Pan on 2nd pointer unblocks Pinch', () => {
        const pan = new Pan({ threshold: 5 });
        const pinch = new Pinch({ enable: true, threshold: 0.1 });
        hammer.add(pan, pinch);
        const events = recordEvents(hammer, 'panstart pancancel pinchstart pinchmove pinchend');

        const p1Start = { pointerId: 1, clientX: 10, clientY: 10 };
        const p1Moved = { pointerId: 1, clientX: 30, clientY: 10 };
        const p2Start = { pointerId: 2, clientX: 50, clientY: 10 };
        const p2Spread = { pointerId: 2, clientX: 90, clientY: 10 };

        feedInput(hammer, 'start', [p1Start], undefined, { target: el, timeStamp: 10 });
        feedInput(hammer, 'move', [p1Moved], undefined, { target: el, timeStamp: 20 });
        feedInput(hammer, 'start', [p1Moved, p2Start], [p2Start], { target: el, timeStamp: 30 });
        feedInput(hammer, 'move', [p1Moved, p2Spread], [p2Spread], { target: el, timeStamp: 40 });
        feedInput(hammer, 'end', [p1Moved, p2Spread], [p2Spread], { target: el, timeStamp: 50 });
        expect(pinch.state).toBe('ended');
        feedInput(hammer, 'end', [p1Moved], [p1Moved], { target: el, timeStamp: 55 });

        expect(events).toEqual(['panstart', 'pancancel', 'pinchstart', 'pinchend']);
    });

    it('Pinch with pointers: 0 ignores 1-finger frames and ends when dropping from 2 fingers to 1', () => {
        const pinch = new Pinch({ enable: true, pointers: 0, threshold: 0.1 });
        hammer.add(pinch);
        const events = recordEvents(hammer, 'pinchstart pinchmove pinchend pinchcancel');
        const p1 = { pointerId: 1, clientX: 0, clientY: 0 };
        const p2 = { pointerId: 2, clientX: 10, clientY: 0 };
        const p3 = { pointerId: 3, clientX: 20, clientY: 0 };

        pinch.recognize(createInputData({ phase: 'move', pointers: [p1], scale: 1.5 }));
        expect(events).toEqual([]);

        pinch.recognize(createInputData({ phase: 'move', pointers: [p1, p2, p3], scale: 1.5 }));
        pinch.recognize(createInputData({ phase: 'end', pointers: [p1, p2, p3], changedPointers: [p3], scale: 1.5 }));
        pinch.recognize(createInputData({ phase: 'end', pointers: [p1, p2], changedPointers: [p2], scale: 1.5 }));
        expect(events).toEqual(['pinchstart', 'pinchmove', 'pinchend']);
    });

    it('preserves last valid scale and rotation when end or cancel reports coincident/swapped coordinates (iOS Safari liftoff quirk)', () => {
        const pinch = new Pinch({ enable: true, threshold: 0.08 });
        hammer.add(pinch);
        const scales: Array<{ type: string; scale: number }> = [];
        for (const name of ['pinchstart', 'pinchmove', 'pinchend', 'pinchcancel'] as const) {
            hammer.on(name, (ev) => {
                scales.push({ type: ev.type, scale: ev.scale });
            });
        }

        // Exact iOS 26.2 Safari liftoff sequence: finger 1 lifts reporting finger 2's coordinates (distance === 0)
        const p1Start = { pointerId: 1, clientX: 219, clientY: 200 };
        const p2Start = { pointerId: 2, clientX: 179, clientY: 200 };
        const p1Moved = { pointerId: 1, clientX: 239, clientY: 200 };
        const p2Moved = { pointerId: 2, clientX: 159, clientY: 200 };
        const p1SwappedUp = { pointerId: 1, clientX: 159, clientY: 200 };

        feedInput(hammer, 'start', [p1Start, p2Start], [p1Start, p2Start], { target: el, timeStamp: 10 });
        feedInput(hammer, 'move', [p1Moved, p2Moved], [p1Moved, p2Moved], { target: el, timeStamp: 167 });
        feedInput(hammer, 'end', [p1SwappedUp, p2Moved], [p1SwappedUp], { target: el, timeStamp: 200 });
        feedInput(hammer, 'end', [p2Moved], [p2Moved], { target: el, timeStamp: 234 });

        expect(scales.map((e) => e.type)).toEqual(['pinchstart', 'pinchmove', 'pinchend']);
        expect(scales[0].scale).toBeCloseTo(1.5, 5);
        expect(scales[1].scale).toBeCloseTo(2, 5);
        expect(scales[2].scale).toBeCloseTo(2, 5);

        // Same preservation on cancel (plus direct GestureSession verification for rotation)
        scales.length = 0;
        feedInput(hammer, 'start', [p1Start, p2Start], [p1Start, p2Start], { target: el, timeStamp: 300 });
        feedInput(hammer, 'move', [p1Moved, p2Moved], [p1Moved, p2Moved], { target: el, timeStamp: 350 });
        feedInput(hammer, 'cancel', [p1SwappedUp, p2Moved], [p1SwappedUp, p2Moved], { target: el, timeStamp: 370 });

        expect(scales.map((e) => e.type)).toEqual(['pinchstart', 'pinchmove', 'pinchcancel']);
        expect(scales[2].scale).toBeCloseTo(2, 5);

        const session = new GestureSession();
        const r1 = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: 0, clientY: -100 }] as PointerEvent[];
        const r2 = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: 100, clientY: -100 }] as PointerEvent[];
        const rSwapped = [{ pointerId: 1, clientX: 100, clientY: -100 }, { pointerId: 2, clientX: 100, clientY: -100 }] as PointerEvent[];
        session.createFrame('start', { pointers: r1, changedPointers: r1, timeStamp: 10, srcEvent: createSrcEvent({ target: el, timeStamp: 10 }) }, el);
        const moved = session.createFrame('move', { pointers: r2, changedPointers: r2, timeStamp: 20, srcEvent: createSrcEvent({ target: el, timeStamp: 20 }) }, el);
        const cancelled = session.createFrame('cancel', { pointers: rSwapped, changedPointers: rSwapped, timeStamp: 30, srcEvent: createSrcEvent({ target: el, timeStamp: 30 }) }, el);
        expect(cancelled.scale).toBeCloseTo(moved.scale, 6);
        expect(cancelled.rotation).toBeCloseTo(moved.rotation, 6);
    });
});
