import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Manager } from '../../src/manager.ts';
import { Pan } from '../../src/recognizers/pan.ts';
import { Pinch } from '../../src/recognizers/pinch.ts';
import { Press } from '../../src/recognizers/press.ts';
import { Rotate } from '../../src/recognizers/rotate.ts';
import { Swipe } from '../../src/recognizers/swipe.ts';
import { Tap } from '../../src/recognizers/tap.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    createSrcEvent,
    dispatchPointerEvent,
    recordEvents,
} from '../helpers/dom.ts';

describe('Recognizer & SimpleRecognizer', () => {
    let el: HTMLDivElement;
    let manager: Manager | null = null;

    beforeEach(() => {
        el = createHitArea();
        manager = null;
    });

    afterEach(() => {
        if (manager) {
            manager.destroy();
            manager = null;
        }
        cleanupHitAreas();
    });

    it('Recognizer linking (attached/unattached) and set()', () => {
        const orphanTap = new Tap({ event: 'tap' });
        const orphanDouble = new Tap({ event: 'doubletap', taps: 2 });
        const orphanPan = new Pan();

        orphanTap.recognizeWith(orphanPan);
        orphanTap.requireFailure(orphanDouble);
        expect(orphanTap._canRecognizeWith(orphanPan)).toBe(true);
        expect(orphanPan._canRecognizeWith(orphanTap)).toBe(true);
        expect(orphanTap._requireFail.size).toBe(1);
        expect(orphanTap._requireFail.has(orphanDouble)).toBe(true);

        const orphan = new Tap();
        orphan.recognizeWith('pan');
        orphan.requireFailure('press');
        expect(orphan._simultaneous.size).toBe(0);
        expect(orphan._requireFail.size).toBe(0);

        manager = new Manager(el, { recognizers: [] });
        const tap = new Tap({ event: 'tap' });
        manager.add(tap);
        const doubletap = new Tap({ event: 'doubletap', taps: 2 });
        manager.add(doubletap);
        const press = new Press();
        manager.add(press);

        expect(tap.set({})).toBe(tap);

        tap.requireFailure(doubletap, press);
        expect(tap._requireFail.size).toBe(2);

        tap.dropRequireFailure('doubletap');
        expect(tap._requireFail.size).toBe(1);

        tap.dropRequireFailure(press);
        expect(tap._requireFail.size).toBe(0);

        tap.recognizeWith(doubletap, press);
        expect(tap._canRecognizeWith(doubletap)).toBe(true);
        expect(tap._canRecognizeWith(press)).toBe(true);

        tap.dropRecognizeWith(doubletap, press);
        expect(tap._canRecognizeWith(doubletap)).toBe(false);
        expect(tap._canRecognizeWith(press)).toBe(false);
    });

    it('SimpleRecognizer handles INPUT_CANCEL before and after recognition', () => {
        manager = new Manager(el, { recognizers: [] });
        const pan = new Pan({ threshold: 1 });
        manager.add(pan);
        const emitted = recordEvents(manager, 'panstart panmove panend pancancel');

        pan._recognize(createInputData({ phase: 'cancel', distance: 20, deltaX: 20 }));
        expect(emitted).toEqual([]);
        expect(pan.state).toBe('failed');

        pan._recognize(createInputData({ phase: 'move', distance: 15, deltaX: 15 }));
        pan._recognize(createInputData({ phase: 'cancel', distance: 15, deltaX: 15 }));
        expect(emitted).toEqual(['panstart', 'pancancel']);
    });

    it('SimpleRecognizer does not emit orphan end events on 1-frame gestures while Swipe still recognizes on INPUT_END', () => {
        const pan = new Pan({ threshold: 10 });
        const swipe = new Swipe({ direction: 'horizontal', threshold: 10, velocity: 0.3 });
        swipe.recognizeWith(pan);
        manager = new Manager(el, {
            recognizers: [
                pan,
                new Pinch({ enable: true, threshold: 0.1 }),
                new Rotate({ enable: true, threshold: 5 }),
                swipe,
            ],
        });

        const panEvents = recordEvents(manager, 'panstart panmove panend pancancel');
        const pinchEvents = recordEvents(manager, 'pinchstart pinchmove pinchend pinchcancel');
        const rotateEvents = recordEvents(manager, 'rotatestart rotatemove rotateend rotatecancel');
        const swipeEvents = recordEvents(manager, 'swipe');
        const srcEv = createSrcEvent({ target: el });

        manager._recognize(createInputData({
            phase: 'start',
            direction: 'none',
            speed: 0,
            velocityX: 0,
            velocityY: 0,
            srcEvent: srcEv,
        }));
        manager._recognize(createInputData({
            phase: 'end',
            pointers: [{ clientX: 30, clientY: 0 }],
            distance: 30,
            deltaX: 30,
            speed: 1.5,
            velocityX: 1.5,
            velocityY: 0,
            srcEvent: srcEv,
        }));
        expect(panEvents).toEqual([]);
        expect(swipeEvents).toEqual(['swipe']);

        manager.get('pinch')?._recognize(createInputData({
            phase: 'end',
            pointers: [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }],
            scale: 2.0,
            srcEvent: srcEv,
        }));
        manager.get('rotate')?._recognize(createInputData({
            phase: 'end',
            pointers: [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }],
            rotation: 45,
            srcEvent: srcEv,
        }));
        expect(pinchEvents).toEqual([]);
        expect(rotateEvents).toEqual([]);
    });

    it('Recognizer.emit and Swipe.emit abort remaining emits on manager.stop(true)', () => {
        let events: string[] = [];
        manager = new Manager(el, {
            recognizers: [
                new Pan({ threshold: 5 }),
                new Swipe({ threshold: 5, velocity: 0.1 }),
            ],
        });

        for (const name of ['panstart', 'pan', 'swipe'] as const) {
            manager.on(name, (ev) => {
                events.push(ev.type);
                if (ev.type === 'panstart' || ev.type === 'swipe') {
                    manager!.stop(true);
                }
            });
        }

        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 30, 10);
        expect(events).toEqual(['panstart']);

        events = [];
        manager._stopped = null;
        const swipe = manager.get('swipe')!;
        swipe.state = 'recognized';
        swipe.emit(createInputData({ offsetDirection: 'right', srcEvent: createSrcEvent() }));
        expect(events).toEqual(['swipe']);

        events = [];
        const pan = manager.get('pan')!;
        pan.state = 'began';
        pan.emit(createInputData({ srcEvent: createSrcEvent() }));
        expect(events).toEqual([]);

        const detachedPan = new Pan();
        detachedPan.state = 'began';
        expect(() => detachedPan.emit(createInputData({ srcEvent: createSrcEvent() }))).not.toThrow();
    });

    it('Recognizer.set preserves defaults on explicit undefined keys', () => {
        const pan = new Pan({ threshold: 15 });
        expect(pan.set({})).toBe(pan);
        pan.set({ threshold: undefined, enable: undefined });
        expect(pan.options.threshold).toBe(15);
        expect(pan.options.enable).toBe(true);
    });
});
