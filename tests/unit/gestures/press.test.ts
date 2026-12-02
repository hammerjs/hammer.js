import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Manager } from '../../../src/manager.ts';
import { Pan } from '../../../src/recognizers/pan.ts';
import { Press } from '../../../src/recognizers/press.ts';
import { Tap } from '../../../src/recognizers/tap.ts';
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

    it('Press clears timer on END/CANCEL, guards failed end, and ignores movement or 2nd-pointer invalidation', () => {
        vi.useFakeTimers();

        manager = new Manager(el, { recognizers: [] });
        const press = new Press({ time: 20, threshold: 9 });
        manager.add(press);
        const events = recordEvents(manager, 'press pressup');

        press.recognize(makePressInput({ phase: 'end' }));
        expect(press.state).toBe('failed');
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

        feedPoint(manager, 'start', 20, 20, { target: el, timeStamp: 10 });
        expect(events).toEqual(['press']);

        feedPoint(manager, 'move', 22, 20, { target: el, timeStamp: 20 });
        expect(events).toEqual(['press']);

        feedPoint(manager, 'end', 22, 20, { target: el, timeStamp: 30 });
        expect(events).toEqual(['press', 'pressup']);

        events.length = 0;
        feedPoint(manager, 'start', 20, 20, { target: el, timeStamp: 40 });
        feedPoint(manager, 'end', 60, 20, { target: el, timeStamp: 50 });
        expect(events).toEqual(['press']);

        events.length = 0;
        manager.add(new Press({ pointers: 2, time: 0 }));
        const p1 = { pointerId: 1, clientX: 0, clientY: 0 };
        const p2 = { pointerId: 2, clientX: 10, clientY: 0 };
        feedInput(manager, 'start', [p1], [p1], { target: el, timeStamp: 60 });
        expect(events).toEqual([]);
        feedInput(manager, 'start', [p1, p2], [p2], { target: el, timeStamp: 65 });
        feedInput(manager, 'end', [p1, p2], [p1, p2], { target: el, timeStamp: 75 });
        expect(events).toEqual(['press', 'pressup']);

        events.length = 0;
        manager.add(new Press({ time: 251 }));
        feedPoint(manager, 'start', 20, 20, { target: el, timeStamp: 100 });
        expect(events).toEqual([]);
        feedPoint(manager, 'end', 20, 20, { target: el, timeStamp: 110 });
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
        pan.recognize(makePressInput({ phase: 'move', deltaX: 20, distance: 20 }));
        pressZero.recognize(makePressInput());
        pan.recognize(makePressInput({ phase: 'cancel', deltaX: 20, distance: 20 }));
        pressZero.recognize(makePressInput({ phase: 'end', deltaTime: 10 }));
        expect(events).toEqual([]);

        const pressTimed = new Press({ event: 'press', time: 20, threshold: 9 });
        manager.add(pressTimed);
        pressTimed.requireFailure(pan);
        pan.recognize(makePressInput({ phase: 'move', deltaX: 20, distance: 20 }));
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
            pan.recognize(makePressInput({ phase: 'cancel', deltaX: 20, distance: 20 }));
            pan.recognize(makePressInput({ phase: 'move', deltaX: 0, distance: 0 }));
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

    it('Press timer respects dynamic enable, active exclusive recognizers, set({enable: false}), and detached recognize', () => {
        vi.useFakeTimers();

        let pressAllowed = true;
        manager = new Manager(el, {
            recognizers: [
                new Press({ time: 20, enable: () => pressAllowed }),
                new Pan({ threshold: 5 }),
            ],
        });
        const events = recordEvents(manager, 'press press2');
        const press = manager.get('press') as Press;

        press.recognize(makePressInput());
        pressAllowed = false;

        const press2 = new Press({ event: 'press2', time: 20, threshold: 50 });
        manager.add(press2);
        press2.recognize(makePressInput());
        expect(vi.getTimerCount()).toBe(2);
        press2.set({ enable: false });
        expect(vi.getTimerCount()).toBe(1);
        expect(press2.state).toBe('failed');

        press2.set({ enable: true });
        feedPoint(manager, 'start', 10, 10, { target: el, timeStamp: 10 });
        // Move 20px: triggers Pan (threshold 5), while staying within Press2 threshold (50)
        feedPoint(manager, 'move', 30, 10, { target: el, timeStamp: 20 });

        vi.advanceTimersByTime(50);
        expect(events).toEqual([]);
        expect(vi.getTimerCount()).toBe(0);
        feedPoint(manager, 'end', 30, 10, { target: el, timeStamp: 80 });

        press2.set({ time: 0 });
        feedPoint(manager, 'start', 10, 10, { target: el, timeStamp: 100 });
        expect(events).toEqual(['press2']);
        expect(vi.getTimerCount()).toBe(0);
        feedPoint(manager, 'end', 10, 10, { target: el, timeStamp: 110 });

        manager.remove(press2);
        expect(() => press2.recognize(makePressInput())).not.toThrow();
    });

    it('active Press blocks Tap on emit and moving past threshold unblocks Pan', () => {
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

    it('Press preserves pressup across held pointermove with requireFailure and transitions to failed on inactive timer', () => {
        vi.useFakeTimers();

        // 1. Held pointermove does not call tryEmit() and kill pressup if a required recognizer is temporarily non-failed
        manager = new Manager(el, { recognizers: [] });
        const blocker = new Pan({ threshold: 10 });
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

        blocker.recognize(makePressInput({ phase: 'move', deltaX: 20, distance: 20 }));
        press.recognize(makePressInput({ phase: 'move', distance: 5 }));
        expect(press.state).toBe('began');

        blocker.recognize(makePressInput({ phase: 'cancel', deltaX: 20, distance: 20 }));
        blocker.recognize(makePressInput({ phase: 'move', deltaX: 0, distance: 0 }));
        press.recognize(makePressInput({ phase: 'end', distance: 5 }));
        expect(events).toEqual(['press', 'pressup']);
        expect(press.state).toBe('ended');
        manager.destroy();

        // 2. Inactive timer fire transitions Press to 'failed' and does not block subsequent Tap
        let enabled = true;
        const press2 = new Press({ time: 20, enable: () => enabled });
        const tap = new Tap({ time: 250 });
        manager = new Manager(el, { recognizers: [press2, tap] });
        const events2 = recordEvents(manager, 'press tap');

        feedPoint(manager, 'start', 50, 50, { target: el, timeStamp: 10 });
        enabled = false;
        vi.advanceTimersByTime(30);
        expect(press2.state).toBe('failed');

        feedPoint(manager, 'end', 50, 50, { target: el, timeStamp: 50 });
        expect(events2).toEqual(['tap']);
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

    it('promotes active Press to exclusive owner when a simultaneous recognizer disables', () => {
        const pan = new Pan({ threshold: 0, pointers: 1 });
        const press = new Press({ time: 0, threshold: 20, pointers: 1 });
        const tap = new Tap();
        pan.recognizeWith(press);
        manager = new Manager(el, { recognizers: [pan, press, tap] });
        const events = recordEvents(manager, 'press pressup tap');

        feedPoint(manager, 'start', 50, 50, { target: el, timeStamp: 10 });
        feedPoint(manager, 'move', 52, 50, { target: el, timeStamp: 20 });
        expect(press.state).toBe('began');

        pan.set({ enable: false });
        // Promoted Press blocks non-simultaneous Tap on pointer end and completes pressup
        feedPoint(manager, 'end', 52, 50, { target: el, timeStamp: 30 });
        expect(events).toEqual(['press', 'pressup']);
    });

    it('emits presscancel on drag-away, 2nd pointer, pointercancel, and blur, with accurate gesture phases', () => {
        vi.useFakeTimers();

        // 1. Jittered hold still emits press with phase 'start', then drag-away emits presscancel with phase 'cancel'
        manager = new Manager(el, { recognizers: [new Press({ time: 30, threshold: 9 })] });
        const log: string[] = [];
        for (const evName of ['press', 'pressup', 'presscancel'] as const) {
            manager.on(evName, (ev) => log.push(`${ev.type}:${ev.phase}`));
        }
        feedPoint(manager, 'start', 50, 50, { target: el, timeStamp: 10 });
        feedPoint(manager, 'move', 52, 50, { target: el, timeStamp: 20 });
        vi.advanceTimersByTime(35);
        feedPoint(manager, 'move', 80, 50, { target: el, timeStamp: 60 });
        feedPoint(manager, 'end', 80, 50, { target: el, timeStamp: 70 });
        expect(log).toEqual(['press:start', 'presscancel:cancel']);

        // 2. 2nd pointer down during active Press emits presscancel (not pressup)
        log.length = 0;
        const f1 = { pointerId: 1, clientX: 50, clientY: 50 };
        const f2 = { pointerId: 2, clientX: 80, clientY: 50 };
        feedInput(manager, 'start', [f1], [f1], { target: el, timeStamp: 100 });
        vi.advanceTimersByTime(35);
        feedInput(manager, 'start', [f1, f2], [f2], { target: el, timeStamp: 140 });
        feedInput(manager, 'end', [f1, f2], [f1, f2], { target: el, timeStamp: 150 });
        expect(log).toEqual(['press:start', 'presscancel:cancel']);

        // 3. pointercancel and window blur emit presscancel
        log.length = 0;
        feedPoint(manager, 'start', 50, 50, { target: el, timeStamp: 200 });
        vi.advanceTimersByTime(35);
        feedPoint(manager, 'cancel', 50, 50, { target: el, timeStamp: 240 });
        expect(log).toEqual(['press:start', 'presscancel:cancel']);

        log.length = 0;
        feedPoint(manager, 'start', 50, 50, { target: el, timeStamp: 300 });
        vi.advanceTimersByTime(35);
        window.dispatchEvent(new FocusEvent('blur'));
        expect(log).toEqual(['press:start', 'presscancel:cancel']);

        // 4. Press configured with an empty event name transitions cleanly without emitting
        manager.destroy();
        const silentPress = new Press({ event: '', time: 20, threshold: 9 });
        manager = new Manager(el, { recognizers: [silentPress] });
        feedPoint(manager, 'start', 50, 50, { target: el, timeStamp: 400 });
        vi.advanceTimersByTime(30);
        expect(silentPress.state).toBe('began');
        feedPoint(manager, 'end', 50, 50, { target: el, timeStamp: 440 });
        expect(silentPress.state).toBe('ended');

        feedPoint(manager, 'start', 50, 50, { target: el, timeStamp: 500 });
        vi.advanceTimersByTime(30);
        expect(silentPress.state).toBe('began');
        feedPoint(manager, 'cancel', 50, 50, { target: el, timeStamp: 540 });
        expect(silentPress.state).toBe('cancelled');
    });
});
