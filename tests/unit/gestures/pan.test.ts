import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    DIRECTION_ALL,
    DIRECTION_DOWN,
    DIRECTION_HORIZONTAL,
    DIRECTION_LEFT,
    DIRECTION_NONE,
    DIRECTION_RIGHT,
    DIRECTION_UP,
    DIRECTION_VERTICAL,
    INPUT_END,
    INPUT_MOVE,
    INPUT_START,
} from '../../../src/constants.ts';
import { Hammer } from '../../../src/hammer.ts';
import type { Manager } from '../../../src/manager.ts';
import { PanRecognizer } from '../../../src/recognizers/pan.ts';
import type { PointerFrame } from '../../../src/pointer.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    dispatchPointerEvent,
    feedInput,
    feedPoint,
    recordEvents,
} from '../../helpers/dom.ts';

function makePanInput(overrides?: Partial<PointerFrame>): PointerFrame {
    return createInputData({
        eventType: INPUT_MOVE,
        pointers: [{ clientX: 0, clientY: 0 }],
        distance: 20,
        deltaX: 0,
        deltaY: 0,
        direction: DIRECTION_RIGHT,
        ...overrides,
    });
}

describe('Pan Gesture', () => {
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

    it('recognizes panstart, directional event, panmove, and panend in order', () => {
        hammer.add(new PanRecognizer({ threshold: 1 }));
        const events = recordEvents(hammer, 'panstart panleft panmove panend');

        feedPoint(hammer, INPUT_START, 100, 50, { target: el, timeStamp: 1000 });
        feedPoint(hammer, INPUT_MOVE, 80, 50, { target: el, timeStamp: 1016 });
        feedPoint(hammer, INPUT_MOVE, 50, 50, { target: el, timeStamp: 1032 });
        feedPoint(hammer, INPUT_END, 50, 50, { target: el, timeStamp: 1048 });

        expect(events).toEqual(['panstart', 'panleft', 'panmove', 'panleft', 'panleft', 'panend']);
    });

    it('calling manager.stop() inside panstart does not skip panstart on the next gesture', () => {
        hammer.add(new PanRecognizer({ threshold: 5 }));

        let events: string[] = [];
        let shouldStop = true;
        hammer.on('panstart panmove panend', (ev) => {
            events.push(ev.type);
            if (ev.type === 'panstart' && shouldStop) {
                hammer.stop();
            }
        });

        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 30, 10);
        dispatchPointerEvent(el, 'move', 50, 10);
        dispatchPointerEvent(el, 'end', 50, 10);
        expect(events).toEqual(['panstart']);

        events = [];
        shouldStop = false;
        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 30, 10);
        dispatchPointerEvent(el, 'end', 30, 10);
        expect(events).toEqual(['panstart', 'panend']);
    });

    it('consecutive axis-locked pans, vertical locking, and post-start axis lock never emit perpendicular events', () => {
        const pan = hammer.add(new PanRecognizer({ direction: DIRECTION_HORIZONTAL, threshold: 5 }));
        let panStarts = 0;
        hammer.on('panstart', () => {
            panStarts++;
        });

        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 40, 10);
        dispatchPointerEvent(el, 'end', 40, 10);
        expect(panStarts).toBe(1);

        pan.recognize(makePanInput({ distance: 50, deltaX: 30, deltaY: 40, direction: DIRECTION_DOWN }));
        expect(panStarts).toBe(2);

        hammer.off('panstart');
        hammer.add(new PanRecognizer({ direction: DIRECTION_HORIZONTAL, threshold: 10 }));
        const hEvents = recordEvents(hammer, 'panstart panleft panright panup pandown panend');
        feedPoint(hammer, INPUT_START, 10, 50, { target: el, timeStamp: 1000 });
        feedPoint(hammer, INPUT_MOVE, 30, 50, { target: el, timeStamp: 1016 });
        feedPoint(hammer, INPUT_MOVE, 32, 75, { target: el, timeStamp: 1032 });
        feedPoint(hammer, INPUT_MOVE, 17, 77, { target: el, timeStamp: 1048 });
        feedPoint(hammer, INPUT_END, 17, 77, { target: el, timeStamp: 1060 });
        expect(hEvents).not.toContain('panup');
        expect(hEvents).not.toContain('pandown');
        expect(hEvents).toContain('panright');
        expect(hEvents).toContain('panleft');

        hammer.off('panstart panleft panright panup pandown panend');
        const vpan = hammer.add(new PanRecognizer({ direction: DIRECTION_VERTICAL, threshold: 5 }));
        const vEvents = recordEvents(hammer, 'panstart panup pandown panleft panright panend');
        vpan.recognize(makePanInput({ distance: 30, deltaX: 25, deltaY: -12, direction: DIRECTION_RIGHT }));
        vpan.recognize(makePanInput({ distance: 35, deltaX: 30, deltaY: 18, direction: DIRECTION_RIGHT }));
        vpan.recognize(makePanInput({ eventType: INPUT_END, distance: 35, deltaX: 30, deltaY: 18, direction: DIRECTION_DOWN }));
        expect(vEvents).toEqual(['panstart', 'panup', 'pandown', 'pandown', 'panend']);
    });

    it('single-axis and directional Pan enforce axis threshold and reject perpendicular or opposite wiggles', () => {
        const cases: Array<[number, string, Array<{ input: Partial<PointerFrame>; expected: string[] }>]> = [
            [DIRECTION_HORIZONTAL, 'panstart', [
                { input: { distance: 25, deltaX: 1, deltaY: 25, direction: DIRECTION_RIGHT }, expected: [] },
                { input: { distance: 28, deltaX: 12, deltaY: 25, direction: DIRECTION_RIGHT }, expected: ['panstart'] },
            ]],
            [DIRECTION_VERTICAL, 'panstart', [
                { input: { distance: 25, deltaX: 25, deltaY: 1, direction: DIRECTION_DOWN }, expected: [] },
                { input: { distance: 28, deltaX: 25, deltaY: 12, direction: DIRECTION_DOWN }, expected: ['panstart'] },
            ]],
            [DIRECTION_RIGHT, 'panstart panright', [
                { input: { distance: 29, deltaX: -29, deltaY: 0, direction: DIRECTION_RIGHT }, expected: [] },
                { input: { distance: 15, deltaX: 15, deltaY: 0, direction: DIRECTION_LEFT }, expected: ['panstart', 'panright'] },
            ]],
            [DIRECTION_UP, 'panstart panup', [
                { input: { distance: 29, deltaX: 0, deltaY: 29, direction: DIRECTION_UP }, expected: [] },
            ]],
            [DIRECTION_RIGHT | DIRECTION_DOWN, 'panstart panright pandown', [
                { input: { distance: 29, deltaX: -29, deltaY: 0, direction: DIRECTION_RIGHT }, expected: [] },
                { input: { distance: 20, deltaX: 0, deltaY: 20, direction: DIRECTION_DOWN }, expected: ['panstart', 'pandown'] },
            ]],
        ];

        for (const [dirOpt, eventNames, steps] of cases) {
            const rec = hammer.add(new PanRecognizer({ direction: dirOpt, threshold: 10 }));
            const recorded = recordEvents(hammer, eventNames);
            for (const step of steps) {
                rec.recognize(makePanInput(step.input));
                expect(recorded).toEqual(step.expected);
            }
            hammer.off(eventNames);
        }
    });

    it('slow drags (>40ms between moves) recognize vertical Pan(DIRECTION_ALL) and keep emitting directional pan events', () => {
        hammer.add(new PanRecognizer({ direction: DIRECTION_ALL, threshold: 10 }));
        const verticalEvents = recordEvents(hammer, 'panstart panmove pandown panend');

        feedPoint(hammer, INPUT_START, 10, 10, { timeStamp: 1000, target: el });
        feedPoint(hammer, INPUT_MOVE, 10, 25, { timeStamp: 1050, target: el });
        feedPoint(hammer, INPUT_MOVE, 10, 40, { timeStamp: 1100, target: el });
        feedPoint(hammer, INPUT_END, 10, 40, { timeStamp: 1150, target: el });
        expect(verticalEvents).toEqual(['panstart', 'pandown', 'panmove', 'pandown', 'panend']);

        hammer.off('panstart panmove pandown panend');
        hammer.add(new PanRecognizer({ direction: DIRECTION_HORIZONTAL, threshold: 10 }));
        const panRights = recordEvents(hammer, 'panright');

        feedPoint(hammer, INPUT_START, 10, 10, { timeStamp: 2000, target: el });
        feedPoint(hammer, INPUT_MOVE, 25, 10, { timeStamp: 2050, target: el });
        feedPoint(hammer, INPUT_MOVE, 40, 10, { timeStamp: 2100, target: el });
        feedPoint(hammer, INPUT_MOVE, 55, 10, { timeStamp: 2150, target: el });
        feedPoint(hammer, INPUT_MOVE, 70, 10, { timeStamp: 2200, target: el });
        feedPoint(hammer, INPUT_END, 70, 10, { timeStamp: 2250, target: el });
        expect(panRights).toHaveLength(4);

        hammer.off('panright');
        hammer.add(new PanRecognizer({ direction: DIRECTION_ALL, threshold: 10 }));
        const directStarts = recordEvents(hammer, 'panstart');
        hammer.get('pan')?.recognize(makePanInput({ distance: 20, deltaX: 0, deltaY: 20, direction: DIRECTION_NONE }));
        expect(directStarts).toHaveLength(1);
    });

    it('PanRecognizer handles DIRECTION_NONE, vertical deltaY === 0, threshold: 0, and pointers: 0 (including partial liftoff)', () => {
        hammer.add(new PanRecognizer({ direction: DIRECTION_NONE, threshold: 5 }));
        const noneEvents = recordEvents(hammer, 'pan panstart panmove panend');
        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 40, 10);
        dispatchPointerEvent(el, 'move', 40, 40);
        dispatchPointerEvent(el, 'end', 40, 40);
        expect(noneEvents).toHaveLength(0);
        hammer.off('pan panstart panmove panend');

        const vPan = hammer.add(new PanRecognizer({ direction: DIRECTION_VERTICAL, threshold: 0 }));
        const vEvents = recordEvents(hammer, 'panstart');
        vPan.recognize(makePanInput({ distance: 20, deltaX: 20, deltaY: 0, direction: DIRECTION_DOWN }));
        expect(vEvents).toEqual([]);
        vPan.recognize(makePanInput({ distance: 1, deltaX: 0, deltaY: 1, direction: DIRECTION_DOWN }));
        expect(vEvents).toEqual(['panstart']);

        hammer.off('panstart');
        const anyPtrPan = hammer.add(new PanRecognizer({ pointers: 0, threshold: 5 }));
        const starts = recordEvents(hammer, 'panstart');
        anyPtrPan.recognize(makePanInput({ pointers: [{ clientX: 0, clientY: 0 }], deltaX: 20, distance: 20 }));
        anyPtrPan.recognize(makePanInput({ eventType: INPUT_END, isFinal: true, pointers: [{ clientX: 0, clientY: 0 }], deltaX: 20, distance: 20 }));
        expect(starts).toHaveLength(1);

        anyPtrPan.recognize(makePanInput({ pointers: [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }], deltaX: 20, distance: 20 }));
        anyPtrPan.recognize(makePanInput({ eventType: INPUT_END, isFinal: true, pointers: [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }], deltaX: 20, distance: 20 }));
        expect(starts).toHaveLength(2);

        hammer.off('panstart');
        const partialEvents = recordEvents(hammer, 'panstart panmove panend');
        const f1 = { pointerId: 1, clientX: 10, clientY: 10 };
        const f2 = { pointerId: 2, clientX: 50, clientY: 10 };
        const f1Moved = { pointerId: 1, clientX: 30, clientY: 10 };
        const f2Moved = { pointerId: 2, clientX: 70, clientY: 10 };
        feedInput(hammer, INPUT_START, [f1, f2], [f1, f2], { target: el, timeStamp: 10 });
        feedInput(hammer, INPUT_MOVE, [f1Moved, f2Moved], [f1Moved, f2Moved], { target: el, timeStamp: 20 });
        feedInput(hammer, INPUT_END, [f1Moved, f2Moved], [f2Moved], { target: el, timeStamp: 30 });
        expect(partialEvents).toEqual(['panstart', 'panmove']);
        feedInput(hammer, INPUT_END, [f1Moved], [f1Moved], { target: el, timeStamp: 40 });
        expect(partialEvents).toEqual(['panstart', 'panmove', 'panend']);
    });

    it('PanRecognizer accepts readable string direction options alongside numeric bitmasks', () => {
        const pan = hammer.add(new PanRecognizer({ direction: 'horizontal', threshold: 5 }));
        expect(pan.getTouchAction()).toEqual(['pan-y']);

        const events = recordEvents(hammer, 'panstart panleft panright panup pandown');
        // Vertical movement rejected under 'horizontal'
        pan.recognize(makePanInput({ distance: 25, deltaX: 0, deltaY: 25, direction: DIRECTION_DOWN }));
        expect(events).toEqual([]);

        // Horizontal movement recognized
        pan.recognize(makePanInput({ distance: 20, deltaX: 20, deltaY: 0, direction: DIRECTION_RIGHT }));
        expect(events).toEqual(['panstart', 'panright']);

        // Dynamic set() to 'vertical' updates touchAction and locks vertical axis
        pan.set({ direction: 'vertical' });
        expect(pan.getTouchAction()).toEqual(['pan-x']);

        // 'none' and unknown strings fail closed
        pan.set({ direction: 'none' });
        expect(pan.getTouchAction()).toEqual([]);
        pan.set({ direction: 'diagonal' as unknown as 'all' });
        expect(pan.getTouchAction()).toEqual([]);
    });
});
