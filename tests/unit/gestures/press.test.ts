import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Manager } from '../../../src/manager.ts';
import { Pan } from '../../../src/recognizers/pan.ts';
import { Press } from '../../../src/recognizers/press.ts';
import { Tap } from '../../../src/recognizers/tap.ts';
import { GestureSession } from '../../../src/gesture_session.ts';
import type { GestureFrame } from '../../../src/gesture_session.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    createSrcEvent,
    feedInput,
    feedPoint,
    recordEvents,
} from '../../helpers/dom.ts';

describe('Press Gesture', () => {
    let el: HTMLDivElement;
    let manager: Manager | null = null;

    function makePressInput(overrides?: Parameters<typeof createInputData>[0]): GestureFrame {
        return createInputData({
            phase: 'start',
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

    it('Press clears timer on END/CANCEL, guards emit, and ignores movement or 2nd-pointer invalidation', () => {
        vi.useFakeTimers();

        manager = new Manager(el, { recognizers: [] });
        const press = new Press({ time: 20, threshold: 9 });
        manager.add(press);
        const events = recordEvents(manager, 'press pressup');

        press.state = 'failed';
        press.emit(makePressInput({ phase: 'end' }));
        expect(events).toHaveLength(0);

        press.recognize(makePressInput());
        press.recognize(makePressInput({ phase: 'move', distance: 25, deltaTime: 10 }));
        press.recognize(makePressInput({ phase: 'move', distance: 2, deltaTime: 30 }));
        press.recognize(makePressInput({ phase: 'end', distance: 2, deltaTime: 40 }));
        expect(events).toEqual([]);

        press.recognize(makePressInput());
        press.recognize(makePressInput({
            pointers: [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }],
            distance: 2,
            deltaTime: 5,
        }));
        press.recognize(makePressInput({
            phase: 'end',
            pointers: [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }],
            changedPointers: [{ clientX: 10, clientY: 0 }],
            distance: 2,
            deltaTime: 10,
        }));
        press.recognize(makePressInput({ phase: 'end', deltaTime: 40 }));
        expect(events).toEqual([]);

        press.recognize(makePressInput());
        press.recognize(makePressInput({ phase: 'end', deltaTime: 30 }));
        expect(events).toEqual([]);

        press.recognize(makePressInput());
        press.recognize(makePressInput({ phase: 'cancel', deltaTime: 30 }));

        vi.advanceTimersByTime(60);
        expect(events).toEqual([]);
    });

    it('Press with time: 0 fires synchronously, enforces threshold and pointers: 2, and respects non-zero time', () => {
        manager = new Manager(el, { recognizers: [new Press({ time: 0 })] });
        const events = recordEvents(manager, 'press pressup');

        manager.recognize(makePressInput({ pointers: [{ clientX: 20, clientY: 20 }] }));
        expect(events).toEqual(['press']);

        manager.recognize(makePressInput({ phase: 'move', pointers: [{ clientX: 22, clientY: 20 }], distance: 2 }));
        expect(events).toEqual(['press']);

        manager.recognize(makePressInput({ phase: 'end', pointers: [{ clientX: 22, clientY: 20 }], distance: 2 }));
        expect(events).toEqual(['press', 'pressup']);

        events.length = 0;
        manager.recognize(makePressInput({ pointers: [{ clientX: 20, clientY: 20 }] }));
        manager.recognize(makePressInput({ phase: 'end', pointers: [{ clientX: 60, clientY: 20 }], distance: 40, deltaTime: 10 }));
        expect(events).toEqual(['press']);

        events.length = 0;
        manager.add(new Press({ pointers: 2, time: 0 }));
        manager.recognize(makePressInput());
        expect(events).toEqual([]);
        const twoPtrs = [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }];
        manager.recognize(makePressInput({ pointers: twoPtrs }));
        manager.recognize(makePressInput({ phase: 'end', pointers: twoPtrs, deltaTime: 10 }));
        expect(events).toEqual(['press', 'pressup']);

        events.length = 0;
        manager.add(new Press({ time: 251 }));
        manager.recognize(makePressInput({ pointers: [{ clientX: 20, clientY: 20 }] }));
        expect(events).toEqual([]);
    });

    it('Press respects requireFailure, stays active across sub-threshold jitter, and updates deltaTime on timer fire', () => {
        vi.useFakeTimers();

        manager = new Manager(el, { recognizers: [] });
        const pan = new Pan({ threshold: 5 });
        manager.add(pan);
        const events = recordEvents(manager, 'press pressup');

        const pressZero = new Press({ event: 'press', time: 0, threshold: 9 });
        manager.add(pressZero);
        pressZero.requireFailure(pan);
        pan.state = 'began';
        pressZero.recognize(makePressInput());
        pan.state = 'failed';
        pressZero.recognize(makePressInput({ phase: 'end', deltaTime: 10 }));
        expect(events).toEqual([]);

        const pressTimed = new Press({ event: 'press', time: 20, threshold: 9 });
        manager.add(pressTimed);
        pressTimed.requireFailure(pan);
        pan.state = 'began';
        pressTimed.recognize(makePressInput());

        const el2 = createHitArea();
        const mgr2 = new Manager(el2, { recognizers: [] });
        try {
            const tap2 = new Tap({ time: 250, interval: 30 });
            mgr2.add(tap2);
            const press2 = new Press({ time: 25, threshold: 9 });
            mgr2.add(press2);
            tap2.recognizeWith(press2);
            tap2.requireFailure(press2);
            const events2: string[] = [];
            let pressDeltaTime: number | null = null;
            for (const name of ['press', 'pressup', 'tap'] as const) {
                mgr2.on(name, (ev) => {
                    events2.push(ev.type);
                    if (ev.type === 'press') {
                        pressDeltaTime = ev.deltaTime;
                    }
                });
            }
            feedPoint(mgr2, 'start', 50, 50, { target: el2, timeStamp: 10 });

            vi.advanceTimersByTime(45);
            pan.state = 'failed';
            pressTimed.recognize(makePressInput({ phase: 'end', deltaTime: 50 }));
            expect(events).toEqual([]);

            pressTimed.recognize(makePressInput());

            feedPoint(mgr2, 'move', 51, 50, { target: el2, timeStamp: 50 });
            feedPoint(mgr2, 'end', 51, 50, { target: el2, timeStamp: 60 });

            vi.advanceTimersByTime(50);
            pressTimed.recognize(makePressInput({ phase: 'end', deltaTime: 50 }));
            expect(events).toEqual(['press', 'pressup']);
            expect(pressDeltaTime).toBeGreaterThanOrEqual(20);
            expect(events2).toEqual(['press', 'pressup']);
            expect(press2.state).not.toBe('failed');
        } finally {
            mgr2.destroy();
        }
    });

    it('Press timer respects dynamic enable, exclusive curRecognizer, set({enable: false}), and clears _input', () => {
        vi.useFakeTimers();

        let pressAllowed = true;
        manager = new Manager(el, {
            recognizers: [
                new Press({ time: 20, enable: () => pressAllowed }),
                new Pan({ threshold: 5 }),
            ],
        });
        const events = recordEvents(manager, 'press press2');
        const pan = manager.get('pan')!;
        const press = manager.get('press') as Press;

        press.recognize(makePressInput());
        pressAllowed = false;

        const press2 = new Press({ event: 'press2', time: 20 });
        manager.add(press2);
        press2.recognize(makePressInput());
        expect(vi.getTimerCount()).toBe(2);
        press2.set({ enable: false });
        expect(vi.getTimerCount()).toBe(1);
        expect(press2.state).toBe('failed');

        press2.set({ enable: true });
        press2.recognize(makePressInput());
        pan.state = 'began';
        manager.session = new GestureSession();
        manager.curRecognizer = pan;

        vi.advanceTimersByTime(50);
        expect(events).toEqual([]);
        expect(vi.getTimerCount()).toBe(0);

        manager.curRecognizer = null;
        press2.set({ time: 0 });
        press2.recognize(makePressInput());
        expect(events).toEqual(['press2']);
        expect(vi.getTimerCount()).toBe(0);

        manager.remove(press2);
        press2.state = 'recognized';
        expect(() => press2.emit(makePressInput())).not.toThrow();
    });

    it('Press claims curRecognizer on emit so Tap is blocked and moving past threshold releases Pan', () => {
        vi.useFakeTimers();

        manager = new Manager(el, {
            recognizers: [
                new Tap({ time: 250 }),
                new Press({ time: 0, threshold: 9 }),
            ],
        });
        let events = recordEvents(manager, 'press pressup tap');
        feedPoint(manager, 'start', 50, 50, { target: el, timeStamp: 10 });
        feedPoint(manager, 'end', 50, 50, { target: el, timeStamp: 60 });
        expect(events).toEqual(['press', 'pressup']);
        manager.destroy();

        manager = new Manager(el, {
            recognizers: [
                new Pan({ threshold: 5 }),
                new Press({ time: 0, threshold: 9 }),
            ],
        });
        events = recordEvents(manager, 'press pressup panstart panend');
        feedPoint(manager, 'start', 50, 50, { target: el, timeStamp: 10 });
        feedPoint(manager, 'move', 80, 50, { target: el, timeStamp: 20 });
        feedPoint(manager, 'move', 90, 50, { target: el, timeStamp: 30 });
        feedPoint(manager, 'end', 90, 50, { target: el, timeStamp: 40 });
        expect(events).toEqual(['press', 'panstart', 'panend']);
        manager.destroy();

        manager = new Manager(el, {
            recognizers: [
                new Tap({ time: 250 }),
                new Press({ time: 20, threshold: 9 }),
            ],
        });
        events = recordEvents(manager, 'press pressup tap');
        feedPoint(manager, 'start', 50, 50, { target: el, timeStamp: 10 });
        vi.advanceTimersByTime(40);
        feedPoint(manager, 'end', 50, 50, { target: el, timeStamp: 60 });
        expect(events).toEqual(['press', 'pressup']);
    });

    it('Press clears its hold timer on reset() and ignores subsequent moves after invalidation', () => {
        vi.useFakeTimers();

        manager = new Manager(el, { recognizers: [new Press({ time: 200, threshold: 9 })] });
        const press = manager.get('press') as Press;
        const events = recordEvents(manager, 'press pressup');

        press.recognize(makePressInput());
        expect(vi.getTimerCount()).toBe(1);
        press.reset();
        expect(vi.getTimerCount()).toBe(0);

        press.recognize(makePressInput({ phase: 'move', distance: 2 }));
        vi.advanceTimersByTime(300);
        expect(events).toEqual([]);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('Press preserves pressup across held pointermove with requireFailure and sets failed/clears curRecognizer on inactive timer', () => {
        vi.useFakeTimers();

        // 1. Held pointermove does not call tryEmit() and kill pressup if a required recognizer is temporarily non-failed
        manager = new Manager(el, { recognizers: [] });
        const blocker = new Pan({ threshold: 100 });
        manager.add(blocker);
        const press = new Press({ time: 20, threshold: 20 });
        manager.add(press);
        press.recognizeWith(blocker);
        press.requireFailure(blocker);
        const events = recordEvents(manager, 'press pressup');

        press.recognize(makePressInput({ phase: 'start', distance: 0 }));
        vi.advanceTimersByTime(30);
        expect(events).toEqual(['press']);
        expect(press.state).toBe('began');

        blocker.state = 'began';
        press.recognize(makePressInput({ phase: 'move', distance: 5 }));
        expect(press.state).toBe('began');

        blocker.state = 'failed';
        press.recognize(makePressInput({ phase: 'end', distance: 5 }));
        expect(events).toEqual(['press', 'pressup']);
        expect(press.state).toBe('ended');
        manager.destroy();

        // 2. Inactive timer fire transitions Press to 'failed' and clears session.curRecognizer
        let enabled = true;
        manager = new Manager(el, { recognizers: [] });
        const press2 = new Press({ time: 20, enable: () => enabled });
        manager.add(press2);
        manager.session = new GestureSession();
        press2.recognize(makePressInput({ phase: 'start', distance: 0 }));
        press2.state = 'possible';
        manager.curRecognizer = press2;
        enabled = false;

        vi.advanceTimersByTime(30);
        expect(press2.state).toBe('failed');
        expect(manager.curRecognizer).toBeNull();
    });

    it('Press reports possible while waiting on timer and cancelled when invalidated after emitting', () => {
        vi.useFakeTimers();

        const press = new Press({ time: 30, threshold: 9 });
        const pan = new Pan({ threshold: 10 }).requireFailure(press);
        manager = new Manager(el, { recognizers: [press, pan] });
        const events = recordEvents(manager, 'press panstart');

        feedPoint(manager, 'start', 50, 50, { target: el, timeStamp: 10 });
        expect(press.state).toBe('possible');

        vi.advanceTimersByTime(40);
        expect(events).toEqual(['press']);

        // Moving past threshold after press already fired cancels press (does not allow pan.requireFailure(press))
        feedPoint(manager, 'move', 80, 50, { target: el, timeStamp: 60 });
        expect(press.state).toBe('cancelled');
        expect(events).toEqual(['press']);
    });

    it('Press with pointers: 0 supports multi-pointer hold, staggered liftoff, and ignores post-recognition pointerdown', () => {
        vi.useFakeTimers();

        const f1 = { pointerId: 1, clientX: 50, clientY: 50 };
        const f2 = { pointerId: 2, clientX: 54, clientY: 50 };

        // 1. 2nd finger down while waiting does not restart timer; staggered liftoff before timer keeps hold alive
        manager = new Manager(el, { recognizers: [new Press({ pointers: 0, time: 40, threshold: 9 })] });
        let events = recordEvents(manager, 'press pressup');
        feedInput(manager, 'start', [f1], [f1], { target: el, timeStamp: 10 });
        vi.advanceTimersByTime(20);
        feedInput(manager, 'start', [f1, f2], [f2], { target: el, timeStamp: 30 });
        vi.advanceTimersByTime(10);
        feedInput(manager, 'end', [f1, f2], [f2], { target: el, timeStamp: 40 });
        vi.advanceTimersByTime(15);
        expect(events).toEqual(['press']);
        feedInput(manager, 'end', [f1], [f1], { target: el, timeStamp: 60 });
        expect(events).toEqual(['press', 'pressup']);
        manager.destroy();

        // 2. Post-recognition 2nd pointerdown does not emit duplicate press, and staggered liftoff waits for last pointer
        manager = new Manager(el, { recognizers: [new Press({ pointers: 0, time: 0, threshold: 9 })] });
        events = recordEvents(manager, 'press pressup');
        feedInput(manager, 'start', [f1], [f1], { target: el, timeStamp: 10 });
        feedInput(manager, 'start', [f1, f2], [f2], { target: el, timeStamp: 20 });
        expect(events).toEqual(['press']);
        feedInput(manager, 'end', [f1, f2], [f2], { target: el, timeStamp: 30 });
        expect(events).toEqual(['press']);
        feedInput(manager, 'end', [f1], [f1], { target: el, timeStamp: 40 });
        expect(events).toEqual(['press', 'pressup']);
    });

    it('promotes active Press to curRecognizer when a simultaneous recognizer disables, and suppresses empty event names', () => {
        const pan = new Pan({ threshold: 0, pointers: 1 });
        const press = new Press({ time: 0, threshold: 20, pointers: 1 });
        pan.recognizeWith(press);
        manager = new Manager(el, { recognizers: [pan, press] });

        feedPoint(manager, 'start', 50, 50, { target: el, timeStamp: 10 });
        feedPoint(manager, 'move', 52, 50, { target: el, timeStamp: 20 });
        expect(press.isActive()).toBe(true);
        manager.curRecognizer = pan;

        pan.set({ enable: false });
        expect(manager.curRecognizer).toBe(press);
        manager.destroy();

        const domEvents: string[] = [];
        const onUp = (ev: Event) => domEvents.push(ev.type);
        el.addEventListener('up', onUp);
        try {
            const silentPress = new Press({ event: '', time: 0 });
            manager = new Manager(el, {
                domEvents: true,
                recognizers: [silentPress],
            });
            feedPoint(manager, 'start', 50, 50, { target: el, timeStamp: 10 });
            expect(silentPress.isActive()).toBe(true);
            expect(silentPress.state).toBe('began');
            expect(manager.curRecognizer).toBe(silentPress);
            feedPoint(manager, 'end', 50, 50, { target: el, timeStamp: 20 });
            expect(silentPress.state).toBe('ended');
            expect(domEvents).toEqual([]);
        } finally {
            el.removeEventListener('up', onUp);
        }
    });
});
