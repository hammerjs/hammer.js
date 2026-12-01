import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDirection } from '../../../src/geometry.ts';
import { Hammer } from '../../../src/hammer.ts';
import type { Manager } from '../../../src/manager.ts';
import type { GestureFrame } from '../../../src/gesture_session.ts';
import { SimpleRecognizer } from '../../../src/recognizers/simple.ts';
import { Pan } from '../../../src/recognizers/pan.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    dispatchPointerEvent,
    feedInput,
    feedPoint,
    offEvents,
    onEvents,
    recordEvents,
} from '../../helpers/dom.ts';

function makePanInput(overrides?: Parameters<typeof createInputData>[0]): GestureFrame {
    const deltaX = overrides?.deltaX ?? 0;
    const deltaY = overrides?.deltaY ?? 0;
    return createInputData({
        phase: 'move',
        pointers: [{ clientX: 0, clientY: 0 }],
        distance: 20,
        deltaX,
        deltaY,
        offsetDirection: getDirection(deltaX, deltaY),
        direction: 'right',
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

    it('recognizes panstart, panmove, and panend in order with resolved direction', () => {
        hammer.add(new Pan({ threshold: 1 }));
        const events: string[] = [];
        onEvents(hammer, 'panstart panmove panend', (ev) => {
            events.push(`${ev.type}:${ev.direction}`);
        });

        feedPoint(hammer, 'start', 100, 50, { target: el, timeStamp: 1000 });
        feedPoint(hammer, 'move', 80, 50, { target: el, timeStamp: 1016 });
        feedPoint(hammer, 'move', 50, 50, { target: el, timeStamp: 1032 });
        feedPoint(hammer, 'end', 50, 50, { target: el, timeStamp: 1048 });

        expect(events).toEqual(['panstart:left', 'panmove:left', 'panend:left']);
    });

    it('calling manager.stop() inside panstart does not skip panstart on the next gesture', () => {
        hammer.add(new Pan({ threshold: 5 }));

        let events: string[] = [];
        let shouldStop = true;
        onEvents(hammer, 'panstart panmove panend', (ev) => {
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

    it('consecutive axis-locked pans, vertical locking, and post-start axis lock never emit perpendicular directions', () => {
        const pan = new Pan({ direction: 'horizontal', threshold: 5 });
        hammer.add(pan);
        let panStarts = 0;
        hammer.on('panstart', () => {
            panStarts++;
        });

        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 40, 10);
        dispatchPointerEvent(el, 'end', 40, 10);
        expect(panStarts).toBe(1);

        pan.recognize(makePanInput({ distance: 50, deltaX: 30, deltaY: 40, direction: 'down' }));
        expect(panStarts).toBe(2);

        hammer.off('panstart');
        hammer.add(new Pan({ direction: 'horizontal', threshold: 10 }));
        const hDirs: string[] = [];
        hammer.on('pan', (ev) => {
            hDirs.push(ev.direction);
        });
        feedPoint(hammer, 'start', 10, 50, { target: el, timeStamp: 1000 });
        feedPoint(hammer, 'move', 30, 50, { target: el, timeStamp: 1016 });
        feedPoint(hammer, 'move', 32, 75, { target: el, timeStamp: 1032 });
        feedPoint(hammer, 'move', 17, 77, { target: el, timeStamp: 1048 });
        feedPoint(hammer, 'end', 17, 77, { target: el, timeStamp: 1060 });
        expect(hDirs).not.toContain('up');
        expect(hDirs).not.toContain('down');
        expect(hDirs).toContain('right');
        expect(hDirs).toContain('left');

        hammer.off('pan');
        const vpan = new Pan({ direction: 'vertical', threshold: 5 });
        hammer.add(vpan);
        const vEvents: string[] = [];
        onEvents(hammer, 'panstart panmove panend', (ev) => {
            vEvents.push(`${ev.type}:${ev.direction}`);
        });
        vpan.recognize(makePanInput({ distance: 30, deltaX: 25, deltaY: -12, direction: 'right' }));
        vpan.recognize(makePanInput({ distance: 35, deltaX: 30, deltaY: 18, direction: 'right' }));
        vpan.recognize(makePanInput({ phase: 'end', distance: 35, deltaX: 30, deltaY: 18, direction: 'down' }));
        expect(vEvents).toEqual(['panstart:up', 'panmove:down', 'panend:down']);
    });

    it('single-axis and directional Pan enforce axis threshold and reject perpendicular or opposite wiggles', () => {
        const cases: Array<[import('../../../src/geometry.ts').DirectionOption, Array<{ input: Partial<GestureFrame>; expected: string[] }>]> = [
            ['horizontal', [
                { input: { distance: 25, deltaX: 1, deltaY: 25, direction: 'right' }, expected: [] },
                { input: { distance: 28, deltaX: 12, deltaY: 25, direction: 'right' }, expected: ['panstart:right'] },
            ]],
            ['vertical', [
                { input: { distance: 25, deltaX: 25, deltaY: 1, direction: 'down' }, expected: [] },
                { input: { distance: 28, deltaX: 25, deltaY: 12, direction: 'down' }, expected: ['panstart:down'] },
            ]],
            ['right', [
                { input: { distance: 29, deltaX: -29, deltaY: 0, direction: 'right' }, expected: [] },
                { input: { distance: 15, deltaX: 15, deltaY: 0, direction: 'left' }, expected: ['panstart:right'] },
            ]],
            ['up', [
                { input: { distance: 29, deltaX: 0, deltaY: 29, direction: 'up' }, expected: [] },
            ]],
            [['right', 'down'], [
                { input: { distance: 29, deltaX: -29, deltaY: 0, direction: 'right' }, expected: [] },
                { input: { distance: 20, deltaX: 0, deltaY: 20, direction: 'down' }, expected: ['panstart:down'] },
            ]],
        ];

        for (const [dirOpt, steps] of cases) {
            const rec = new Pan({ direction: dirOpt, threshold: 10 });
            hammer.add(rec);
            const recorded: string[] = [];
            hammer.on('panstart', (ev) => {
                recorded.push(`${ev.type}:${ev.direction}`);
            });
            for (const step of steps) {
                rec.recognize(makePanInput(step.input));
                expect(recorded).toEqual(step.expected);
            }
            hammer.off('panstart');
        }
    });

    it('slow drags (>40ms between moves) recognize vertical Pan(all) and keep emitting pan events with direction', () => {
        hammer.add(new Pan({ direction: 'all', threshold: 10 }));
        const verticalEvents: string[] = [];
        onEvents(hammer, 'panstart panmove panend', (ev) => {
            verticalEvents.push(`${ev.type}:${ev.direction}`);
        });

        feedPoint(hammer, 'start', 10, 10, { timeStamp: 1000, target: el });
        feedPoint(hammer, 'move', 10, 25, { timeStamp: 1050, target: el });
        feedPoint(hammer, 'move', 10, 40, { timeStamp: 1100, target: el });
        feedPoint(hammer, 'end', 10, 40, { timeStamp: 1150, target: el });
        expect(verticalEvents).toEqual(['panstart:down', 'panmove:down', 'panend:none']);

        offEvents(hammer, 'panstart panmove panend');
        hammer.add(new Pan({ direction: 'horizontal', threshold: 10 }));
        const panRightDirs: string[] = [];
        hammer.on('pan', (ev) => {
            if (ev.direction === 'right') {
                panRightDirs.push(ev.direction);
            }
        });

        feedPoint(hammer, 'start', 10, 10, { timeStamp: 2000, target: el });
        feedPoint(hammer, 'move', 25, 10, { timeStamp: 2050, target: el });
        feedPoint(hammer, 'move', 40, 10, { timeStamp: 2100, target: el });
        feedPoint(hammer, 'move', 55, 10, { timeStamp: 2150, target: el });
        feedPoint(hammer, 'move', 70, 10, { timeStamp: 2200, target: el });
        feedPoint(hammer, 'end', 70, 10, { timeStamp: 2250, target: el });
        expect(panRightDirs).toHaveLength(4);

        hammer.off('pan');
        hammer.add(new Pan({ direction: 'all', threshold: 10 }));
        const directStarts = recordEvents(hammer, 'panstart');
        hammer.get('pan')?.recognize(makePanInput({ distance: 20, deltaX: 0, deltaY: 20, direction: 'none' }));
        expect(directStarts).toHaveLength(1);
    });

    it('Pan handles empty direction, vertical deltaY === 0, threshold: 0, and pointers: 0 (including partial liftoff)', () => {
        hammer.add(new Pan({ direction: [], threshold: 5 }));
        const noneEvents = recordEvents(hammer, 'pan panstart panmove panend');
        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 40, 10);
        dispatchPointerEvent(el, 'move', 40, 40);
        dispatchPointerEvent(el, 'end', 40, 40);
        expect(noneEvents).toHaveLength(0);
        offEvents(hammer, 'pan panstart panmove panend');

        const vPan = new Pan({ direction: 'vertical', threshold: 0 });
        hammer.add(vPan);
        const vEvents = recordEvents(hammer, 'panstart');
        vPan.recognize(makePanInput({ distance: 20, deltaX: 20, deltaY: 0, direction: 'down' }));
        expect(vEvents).toEqual([]);
        vPan.recognize(makePanInput({ distance: 1, deltaX: 0, deltaY: 1, direction: 'down' }));
        expect(vEvents).toEqual(['panstart']);

        hammer.off('panstart');
        const anyPtrPan = new Pan({ pointers: 0, threshold: 5 });
        hammer.add(anyPtrPan);
        const starts = recordEvents(hammer, 'panstart');
        anyPtrPan.recognize(makePanInput({ pointers: [{ clientX: 0, clientY: 0 }], deltaX: 20, distance: 20 }));
        anyPtrPan.recognize(makePanInput({ phase: 'end', pointers: [{ clientX: 0, clientY: 0 }], deltaX: 20, distance: 20 }));
        expect(starts).toHaveLength(1);

        anyPtrPan.recognize(makePanInput({ pointers: [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }], deltaX: 20, distance: 20 }));
        anyPtrPan.recognize(makePanInput({ phase: 'end', pointers: [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }], deltaX: 20, distance: 20 }));
        expect(starts).toHaveLength(2);

        hammer.off('panstart');
        const partialEvents = recordEvents(hammer, 'panstart panmove panend');
        const f1 = { pointerId: 1, clientX: 10, clientY: 10 };
        const f2 = { pointerId: 2, clientX: 50, clientY: 10 };
        const f1Moved = { pointerId: 1, clientX: 50, clientY: 10 };
        feedInput(hammer, 'start', [f1, f2], [f1, f2], { target: el, timeStamp: 10 });
        feedInput(hammer, 'move', [f1Moved, f2], [f1Moved], { target: el, timeStamp: 20 });
        feedInput(hammer, 'end', [f1Moved, f2], [f2], { target: el, timeStamp: 30 });
        expect(partialEvents).toEqual(['panstart', 'panmove']);
        feedInput(hammer, 'end', [f1Moved], [f1Moved], { target: el, timeStamp: 40 });
        expect(partialEvents).toEqual(['panstart', 'panmove', 'panend']);
    });

    it('Pan accepts readable string direction options alongside array directions', () => {
        const pan = new Pan({ direction: 'horizontal', threshold: 5 });
        hammer.add(pan);
        expect(pan.getTouchAction()).toEqual(['pan-y']);

        const events: string[] = [];
        hammer.on('panstart', (ev) => {
            events.push(`${ev.type}:${ev.direction}`);
        });
        // Vertical movement rejected under 'horizontal'
        pan.recognize(makePanInput({ distance: 25, deltaX: 0, deltaY: 25, direction: 'down' }));
        expect(events).toEqual([]);

        // Horizontal movement recognized
        pan.recognize(makePanInput({ distance: 20, deltaX: 20, deltaY: 0, direction: 'right' }));
        expect(events).toEqual(['panstart:right']);

        // Dynamic set() to 'vertical' updates touchAction and locks vertical axis
        pan.set({ direction: 'vertical' });
        expect(pan.getTouchAction()).toEqual(['pan-x']);

        // Empty array, unknown strings, prototype keys, and legacy numeric bitmasks fail closed
        pan.set({ direction: [] });
        expect(pan.getTouchAction()).toEqual([]);
        pan.set({ direction: 'diagonal' as unknown as 'all' });
        expect(pan.getTouchAction()).toEqual([]);
        pan.set({ direction: 'toString' as unknown as 'all' });
        expect(pan.getTouchAction()).toEqual([]);
        pan.set({ direction: 6 as unknown as 'all' });
        expect(pan.getTouchAction()).toEqual([]);
        pan.set({ direction: ['left', 'constructor' as unknown as 'left'] });
        expect(pan.getTouchAction()).toEqual(['pan-y']);
    });

    it('SimpleRecognizer re-evaluates test() on active frames (dynamic empty direction and custom subclasses)', () => {
        // 1. Dynamic pan.set({ direction: [] }) mid-pan cancels active gesture
        const pan = new Pan({ direction: 'horizontal', threshold: 5 });
        hammer.add(pan);
        const panEvents = recordEvents(hammer, 'panstart panmove pancancel');
        feedPoint(hammer, 'start', 10, 10, { target: el, timeStamp: 10 });
        feedPoint(hammer, 'move', 30, 10, { target: el, timeStamp: 20 });
        pan.set({ direction: [] });
        feedPoint(hammer, 'move', 50, 10, { target: el, timeStamp: 30 });
        expect(panEvents).toEqual(['panstart', 'pancancel']);

        // 2. Custom SimpleRecognizer subclass overriding test() cancels when test() turns false mid-gesture
        let allowActive = true;
        class BoundedRecognizer extends SimpleRecognizer {
            static override readonly defaults = Object.freeze({ event: 'bounded', pointers: 1 });
            protected override test(frame: GestureFrame): boolean {
                return super.test(frame) && allowActive && frame.distance >= 5;
            }
        }
        hammer.remove(pan);
        hammer.add(new BoundedRecognizer());
        const customEvents = recordEvents(hammer, 'boundedstart boundedmove boundedcancel');
        feedPoint(hammer, 'start', 10, 10, { target: el, timeStamp: 100 });
        feedPoint(hammer, 'move', 25, 10, { target: el, timeStamp: 110 });
        feedPoint(hammer, 'move', 40, 10, { target: el, timeStamp: 120 });
        allowActive = false;
        feedPoint(hammer, 'move', 55, 10, { target: el, timeStamp: 130 });
        expect(customEvents).toEqual(['boundedstart', 'boundedmove', 'boundedcancel']);

        // 3. Built-in recognizer subclasses preserve extra payload via protected super.emit(frame, extra)
        class TaggedPan extends Pan {
            static override readonly defaults = Object.freeze({ ...Pan.defaults, event: 'taggedpan', threshold: 5, direction: 'horizontal' as const });
            protected override emit(frame: GestureFrame): void {
                super.emit(frame, { tag: 'custom' });
            }
        }
        hammer.remove('bounded');
        hammer.add(new TaggedPan());
        let seenTag: unknown;
        let seenDir: string | undefined;
        hammer.on('taggedpanstart', (ev) => {
            seenTag = (ev as unknown as Record<string, unknown>).tag;
            seenDir = ev.direction;
        });
        feedPoint(hammer, 'start', 10, 10, { target: el, timeStamp: 200 });
        feedPoint(hammer, 'move', 30, 10, { target: el, timeStamp: 210 });
        expect(seenTag).toBe('custom');
        expect(seenDir).toBe('right');
    });
});
