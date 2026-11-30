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
import { Manager } from '../../../src/manager.ts';
import { PanRecognizer } from '../../../src/recognizers/pan.ts';
import { PressRecognizer } from '../../../src/recognizers/press.ts';
import { TapRecognizer } from '../../../src/recognizers/tap.ts';
import type { HammerInput } from '../../../src/types.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    createSrcEvent,
    feedPoint,
    recordEvents,
} from '../../helpers/dom.ts';

describe('Press Gesture', () => {
    let el: HTMLDivElement;
    let manager: Manager | null = null;

    function makePressInput(overrides?: Partial<HammerInput>): HammerInput {
        return createInputData({
            eventType: INPUT_START,
            pointers: [{ pointerId: 1, clientX: 0, clientY: 0 }],
            distance: 0,
            timeStamp: Date.now(),
            deltaTime: 0,
            srcEvent: createSrcEvent({ target: el }),
            ...overrides,
        });
    }

    beforeEach(() => {
        el = createHitArea();
        manager = null;
    });

    afterEach(() => {
        vi.useRealTimers();
        if (manager) {
            manager.destroy();
            manager = null;
        }
        cleanupHitAreas();
    });

    it('PressRecognizer clears timer on END/CANCEL, guards emit, and ignores movement or 2nd-pointer invalidation', () => {
        vi.useFakeTimers();

        manager = new Manager(el, { recognizers: [] });
        const press = manager.add(new PressRecognizer({ time: 20, threshold: 9 }));
        const events = recordEvents(manager, 'press pressup');

        press.state = STATE_FAILED;
        press.emit(makePressInput({ eventType: INPUT_END }));
        expect(events).toHaveLength(0);

        press.recognize(makePressInput());
        press.recognize(makePressInput({ eventType: INPUT_MOVE, distance: 25, deltaTime: 10 }));
        press.recognize(makePressInput({ eventType: INPUT_MOVE, distance: 2, deltaTime: 30 }));
        press.recognize(makePressInput({ eventType: INPUT_END, distance: 2, deltaTime: 40 }));
        expect(events).toEqual([]);

        press.recognize(makePressInput({ isFirst: true, isFinal: false }));
        press.recognize(makePressInput({
            isFirst: false,
            isFinal: false,
            pointers: [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }],
            distance: 2,
            deltaTime: 5,
        }));
        press.recognize(makePressInput({
            eventType: INPUT_END,
            isFirst: false,
            isFinal: false,
            pointers: [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }],
            distance: 2,
            deltaTime: 10,
        }));
        press.recognize(makePressInput({ eventType: INPUT_END, isFirst: false, isFinal: true, deltaTime: 40 }));
        expect(events).toEqual([]);

        press.recognize(makePressInput());
        press.recognize(makePressInput({ eventType: INPUT_END, deltaTime: 30 }));
        expect(events).toEqual([]);

        press.recognize(makePressInput());
        press.recognize(makePressInput({ eventType: INPUT_CANCEL, deltaTime: 30 }));

        vi.advanceTimersByTime(60);
        expect(events).toEqual([]);
    });

    it('PressRecognizer with time: 0 fires synchronously, enforces threshold and pointers: 2, and respects non-zero time', () => {
        manager = new Manager(el, { recognizers: [[PressRecognizer, { time: 0 }]] });
        const events = recordEvents(manager, 'press pressup');

        manager.recognize(makePressInput({ pointers: [{ clientX: 20, clientY: 20 }] }));
        expect(events).toEqual(['press']);

        manager.recognize(makePressInput({ eventType: INPUT_MOVE, pointers: [{ clientX: 22, clientY: 20 }], distance: 2 }));
        expect(events).toEqual(['press']);

        manager.recognize(makePressInput({ eventType: INPUT_END, pointers: [{ clientX: 22, clientY: 20 }], distance: 2 }));
        expect(events).toEqual(['press', 'pressup']);

        events.length = 0;
        manager.recognize(makePressInput({ pointers: [{ clientX: 20, clientY: 20 }] }));
        manager.recognize(makePressInput({ eventType: INPUT_END, pointers: [{ clientX: 60, clientY: 20 }], distance: 40, deltaTime: 10 }));
        expect(events).toEqual(['press']);

        events.length = 0;
        manager.add(new PressRecognizer({ pointers: 2, time: 0 }));
        manager.recognize(makePressInput());
        expect(events).toEqual([]);
        const twoPtrs = [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }];
        manager.recognize(makePressInput({ pointers: twoPtrs }));
        manager.recognize(makePressInput({ eventType: INPUT_END, pointers: twoPtrs, deltaTime: 10 }));
        expect(events).toEqual(['press', 'pressup']);

        events.length = 0;
        manager.add(new PressRecognizer({ time: 251 }));
        manager.recognize(makePressInput({ pointers: [{ clientX: 20, clientY: 20 }] }));
        expect(events).toEqual([]);
    });

    it('PressRecognizer respects requireFailure, stays active across sub-threshold jitter, and updates deltaTime on timer fire', () => {
        vi.useFakeTimers();

        manager = new Manager(el, { recognizers: [] });
        const pan = manager.add(new PanRecognizer({ threshold: 5 }));
        const events = recordEvents(manager, 'press pressup');

        const pressZero = manager.add(new PressRecognizer({ event: 'press', time: 0, threshold: 9 }));
        pressZero.requireFailure(pan);
        pan.state = STATE_BEGAN;
        pressZero.recognize(makePressInput());
        pan.state = STATE_FAILED;
        pressZero.recognize(makePressInput({ eventType: INPUT_END, deltaTime: 10 }));
        expect(events).toEqual([]);

        const pressTimed = manager.add(new PressRecognizer({ event: 'press', time: 20, threshold: 9 }));
        pressTimed.requireFailure(pan);
        pan.state = STATE_BEGAN;
        pressTimed.recognize(makePressInput());

        const el2 = createHitArea();
        const mgr2 = new Manager(el2, { recognizers: [] });
        try {
            const tap2 = mgr2.add(new TapRecognizer({ time: 250, interval: 30 }));
            const press2 = mgr2.add(new PressRecognizer({ time: 25, threshold: 9 }));
            tap2.recognizeWith(press2);
            tap2.requireFailure(press2);
            const events2: string[] = [];
            let pressDeltaTime: number | null = null;
            mgr2.on('press pressup tap', (ev) => {
                events2.push(ev.type);
                if (ev.type === 'press') {
                    pressDeltaTime = ev.deltaTime;
                }
            });
            feedPoint(mgr2, INPUT_START, 50, 50, { target: el2, timeStamp: 10 });

            vi.advanceTimersByTime(45);
            pan.state = STATE_FAILED;
            pressTimed.recognize(makePressInput({ eventType: INPUT_END, deltaTime: 50 }));
            expect(events).toEqual([]);

            pressTimed.recognize(makePressInput());

            feedPoint(mgr2, INPUT_MOVE, 51, 50, { target: el2, timeStamp: 50 });
            feedPoint(mgr2, INPUT_END, 51, 50, { target: el2, timeStamp: 60 });

            vi.advanceTimersByTime(50);
            pressTimed.recognize(makePressInput({ eventType: INPUT_END, deltaTime: 50 }));
            expect(events).toEqual(['press', 'pressup']);
            expect(pressDeltaTime).toBeGreaterThanOrEqual(20);
            expect(events2).toEqual(['press', 'pressup']);
            expect(press2.state).not.toBe(STATE_FAILED);
        } finally {
            mgr2.destroy();
        }
    });

    it('PressRecognizer timer respects dynamic enable, exclusive curRecognizer, set({enable: false}), and clears _input', () => {
        vi.useFakeTimers();

        let pressAllowed = true;
        manager = new Manager(el, {
            recognizers: [
                [PressRecognizer, { time: 20, enable: () => pressAllowed }],
                [PanRecognizer, { threshold: 5 }],
            ],
        });
        const events = recordEvents(manager, 'press press2');
        const pan = manager.get('pan')!;
        const press = manager.get('press') as PressRecognizer;

        press.recognize(makePressInput());
        pressAllowed = false;

        const press2 = manager.add(new PressRecognizer({ event: 'press2', time: 20 }));
        press2.recognize(makePressInput());
        expect(press2._input).not.toBeNull();
        press2.set({ enable: false });
        expect(press2._input).toBeNull();
        expect(press2.state).toBe(STATE_FAILED);

        press2.set({ enable: true });
        press2.recognize(makePressInput());
        pan.state = STATE_BEGAN;
        manager.session.curRecognizer = pan;

        vi.advanceTimersByTime(50);
        expect(events).toEqual([]);
        expect(press._input).toBeNull();

        manager.session.curRecognizer = null;
        press2.set({ time: 0 });
        press2.recognize(makePressInput());
        expect(press2._input).toBeNull();

        manager.remove(press2);
        press2.state = STATE_RECOGNIZED;
        expect(() => press2.emit()).not.toThrow();
    });

    it('PressRecognizer claims curRecognizer on emit so Tap is blocked and moving past threshold releases Pan', () => {
        vi.useFakeTimers();

        manager = new Manager(el, {
            recognizers: [
                [TapRecognizer, { time: 250 }],
                [PressRecognizer, { time: 0, threshold: 9 }],
            ],
        });
        let events = recordEvents(manager, 'press pressup tap');
        feedPoint(manager, INPUT_START, 50, 50, { target: el, timeStamp: 10 });
        feedPoint(manager, INPUT_END, 50, 50, { target: el, timeStamp: 60 });
        expect(events).toEqual(['press', 'pressup']);
        manager.destroy();

        manager = new Manager(el, {
            recognizers: [
                [PanRecognizer, { threshold: 5 }],
                [PressRecognizer, { time: 0, threshold: 9 }],
            ],
        });
        events = recordEvents(manager, 'press pressup panstart panend');
        feedPoint(manager, INPUT_START, 50, 50, { target: el, timeStamp: 10 });
        feedPoint(manager, INPUT_MOVE, 80, 50, { target: el, timeStamp: 20 });
        feedPoint(manager, INPUT_MOVE, 90, 50, { target: el, timeStamp: 30 });
        feedPoint(manager, INPUT_END, 90, 50, { target: el, timeStamp: 40 });
        expect(events).toEqual(['press', 'panstart', 'panend']);
        manager.destroy();

        manager = new Manager(el, {
            recognizers: [
                [TapRecognizer, { time: 250 }],
                [PressRecognizer, { time: 20, threshold: 9 }],
            ],
        });
        events = recordEvents(manager, 'press pressup tap');
        feedPoint(manager, INPUT_START, 50, 50, { target: el, timeStamp: 10 });
        vi.advanceTimersByTime(40);
        feedPoint(manager, INPUT_END, 50, 50, { target: el, timeStamp: 60 });
        expect(events).toEqual(['press', 'pressup']);
    });

    it('PressRecognizer guards non-finite time, nulls _timer on reset(), and does not retain _input after invalidation', () => {
        manager = new Manager(el, { recognizers: [[PressRecognizer, { time: Number.NaN, threshold: 9 }]] });
        const press = manager.get('press') as PressRecognizer;
        const events = recordEvents(manager, 'press pressup');

        press.recognize(makePressInput());
        expect(events).toEqual([]);
        expect(press._timer).toBeNull();

        press.set({ time: 200 });
        press.recognize(makePressInput());
        expect(press._timer).not.toBeNull();
        press.reset();
        expect(press._timer).toBeNull();
        expect(press._input).toBeNull();

        press.recognize(makePressInput({ eventType: INPUT_MOVE, distance: 2 }));
        expect(press._input).toBeNull();
    });
});
