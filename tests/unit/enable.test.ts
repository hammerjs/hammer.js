import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STATE_FAILED } from '../../src/constants.ts';
import { Manager } from '../../src/manager.ts';
import { PanRecognizer } from '../../src/recognizers/pan.ts';
import { PressRecognizer } from '../../src/recognizers/press.ts';
import { TapRecognizer } from '../../src/recognizers/tap.ts';
import type { PointerFrame } from '../../src/pointer.ts';
import {
    cleanupHitAreas,
    createHitArea,
    dispatchPointerEvent,
    dispatchTap,
    recordEvents,
} from '../helpers/dom.ts';

describe('Recognizer & Manager enable', () => {
    let el: HTMLDivElement;
    let hammer: Manager;
    let managers: Manager[];

    function track(mgr: Manager): Manager {
        managers.push(mgr);
        return mgr;
    }

    beforeEach(() => {
        el = createHitArea();
        managers = [];
        hammer = track(new Manager(el, { recognizers: [] }));
    });

    afterEach(() => {
        vi.useRealTimers();
        while (managers.length) {
            managers.pop()!.destroy();
        }
        cleanupHitAreas();
    });

    it('enables and disables via constructor, manager.set, and recognizer.set (boolean or function)', () => {
        let count = 0;
        hammer.on('tap', () => {
            count++;
        });

        hammer.add(new TapRecognizer({ enable: false }));
        dispatchTap(el, 50, 50);
        expect(count).toBe(0);

        hammer.get('tap')?.set({ enable: true });
        hammer.set({ enable: false });
        dispatchTap(el, 50, 50);
        expect(count).toBe(0);

        hammer.set({ enable: true });
        dispatchTap(el, 50, 50);
        expect(count).toBe(1);

        hammer.get('tap')?.set({ enable: false });
        dispatchTap(el, 50, 50);
        expect(count).toBe(1);

        let canRecognizeTap = false;
        hammer.get('tap')?.set({ enable: () => canRecognizeTap });
        dispatchTap(el, 50, 50);
        expect(count).toBe(1);

        canRecognizeTap = true;
        dispatchTap(el, 50, 50);
        expect(count).toBe(2);
    });

    it('enable constructor callback toggles recognition and receives recognizer and optional input', () => {
        let canRecognize = false;
        const seenCalls: Array<{ recognizer: unknown; input: PointerFrame | null | undefined }> = [];
        let count = 0;

        const tap = new TapRecognizer({
            enable(recognizer, input) {
                seenCalls.push({ recognizer, input });
                return canRecognize;
            },
        });
        hammer.add(tap);
        hammer.on('tap', () => {
            count++;
        });

        expect(seenCalls).toHaveLength(1);
        expect(seenCalls[0].recognizer).toBe(tap);
        expect(seenCalls[0].input).toBeUndefined();

        dispatchTap(el, 50, 50);
        expect(count).toBe(0);
        expect(seenCalls.length).toBeGreaterThanOrEqual(2);
        expect(seenCalls[1].recognizer).toBe(tap);
        expect(seenCalls[1].input).toBeTruthy();

        canRecognize = true;
        dispatchTap(el, 50, 50);
        expect(count).toBe(1);
    });

    it('disabling manager mid-gesture cancels pending timers and resets active recognizers', () => {
        vi.useFakeTimers();

        hammer.add(new PanRecognizer({ threshold: 5 }), new PressRecognizer({ time: 30 }));
        const pressEvents = recordEvents(hammer, 'press');
        const panEvents = recordEvents(hammer, 'panstart panmove panend');

        dispatchPointerEvent(el, 'start', 50, 50);
        hammer.set({ enable: false });

        vi.advanceTimersByTime(60);
        expect(pressEvents).toHaveLength(0);

        hammer.set({ enable: true });
        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 30, 10);
        expect(panEvents).toEqual(['panstart']);

        hammer.set({ enable: false });
        dispatchPointerEvent(el, 'end', 30, 10);

        panEvents.length = 0;
        hammer.set({ enable: true });
        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 30, 10);
        dispatchPointerEvent(el, 'end', 30, 10);
        expect(panEvents).toEqual(['panstart', 'panend']);
    });

    it('statically disabled recognizer exits without reading or cloning inputData properties', () => {
        let getterReads = 0;
        const input = {} as PointerFrame;
        Object.defineProperty(input, 'distance', {
            enumerable: true,
            get() {
                getterReads++;
                return 20;
            },
        });

        const pan = new PanRecognizer({ enable: false });
        hammer.add(pan);
        pan.recognize(input);

        expect(pan.state).toBe(STATE_FAILED);
        expect(getterReads).toBe(0);
    });

    it('dynamic enable: () => false and manager.stop(true) cancel Press and Tap timers', () => {
        vi.useFakeTimers();

        let enabled = true;
        const mgr1 = track(new Manager(el, {
            enable: () => enabled,
            recognizers: [[PressRecognizer, { time: 20 }]],
        }));
        const pressEvents = recordEvents(mgr1, 'press');
        mgr1.pointers!.handler({
            type: 'pointerdown',
            pointerId: 1,
            pointerType: 'touch',
            button: 0,
            clientX: 10,
            clientY: 10,
            target: el,
        } as unknown as PointerEvent);
        enabled = false;

        const elPress = createHitArea();
        const elTap = createHitArea();
        const mgr2Press = track(new Manager(elPress, {
            recognizers: [[PressRecognizer, { time: 20 }]],
        }));
        const stopPressEvents = recordEvents(mgr2Press, 'press');
        dispatchPointerEvent(elPress, 'start', 20, 20);
        mgr2Press.stop(true);

        const mgr2Tap = track(new Manager(elTap, {
            recognizers: [
                [TapRecognizer, { event: 'doubletap', taps: 2, interval: 30 }],
                [TapRecognizer, { event: 'tap', interval: 30 }, ['doubletap'], ['doubletap']],
            ],
        }));
        const stopTapEvents = recordEvents(mgr2Tap, 'tap');
        dispatchTap(elTap, 20, 20);
        mgr2Tap.stop(true);

        vi.advanceTimersByTime(60);
        expect(pressEvents).toHaveLength(0);
        expect(stopPressEvents).toHaveLength(0);
        expect(stopTapEvents).toHaveLength(0);
    });

    it('Manager stops once while disabled, prevents ghost taps, and clears store on static disable', () => {
        let enabled = false;
        let stopCalls = 0;
        const mgr = track(new Manager(el, {
            enable: () => enabled,
            recognizers: [[TapRecognizer], [PanRecognizer]],
        }));
        const tapEvents = recordEvents(mgr, 'tap');

        const origStop = mgr.stop;
        mgr.stop = function (...args) {
            stopCalls++;
            return origStop.apply(this, args);
        };

        const sendPtr = (type: string, id: number, x: number, pointerType = 'mouse', buttons = 0) => {
            mgr.pointers!.handler({
                type,
                pointerId: id,
                pointerType,
                button: 0,
                buttons,
                clientX: x,
                clientY: 10,
                target: el,
            } as unknown as PointerEvent);
        };

        sendPtr('pointerdown', 1, 10, 'mouse', 1);
        sendPtr('pointerdown', 1, 20, 'mouse', 1);
        sendPtr('pointermove', 1, 30);
        expect(stopCalls).toBe(1);
        expect(mgr.pointers!.store).toHaveLength(0);

        enabled = true;
        sendPtr('pointerdown', 2, 10, 'mouse', 1);
        expect(mgr.pointers!.store).toHaveLength(1);

        enabled = false;
        sendPtr('pointerup', 2, 10);
        sendPtr('pointermove', 2, 30);
        expect(stopCalls).toBe(2);
        expect(mgr.pointers!.store).toHaveLength(0);

        enabled = true;
        sendPtr('pointermove', 2, 30);
        expect(tapEvents).toHaveLength(0);

        sendPtr('pointerdown', 3, 10, 'touch', 1);
        mgr.set({ enable: false });
        expect(mgr.pointers!.store).toHaveLength(0);
    });
});
