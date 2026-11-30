import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Manager } from '../../src/manager.ts';
import { stateStr } from '../../src/recognizer.ts';
import { PanRecognizer } from '../../src/recognizers/pan.ts';
import { PinchRecognizer } from '../../src/recognizers/pinch.ts';
import { PressRecognizer } from '../../src/recognizers/press.ts';
import { RotateRecognizer } from '../../src/recognizers/rotate.ts';
import { SwipeRecognizer } from '../../src/recognizers/swipe.ts';
import { TapRecognizer } from '../../src/recognizers/tap.ts';
import type { PanOptions } from '../../src/recognizers/pan.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    createSrcEvent,
    dispatchPointerEvent,
    recordEvents,
} from '../helpers/dom.ts';

describe('Recognizer & AttrRecognizer', () => {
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

    it('Recognizer linking (attached/unattached), set(), and stateStr', () => {
        const orphanTap = new TapRecognizer({ event: 'tap' });
        const orphanDouble = new TapRecognizer({ event: 'doubletap', taps: 2 });
        const orphanPan = new PanRecognizer();

        orphanTap.recognizeWith(orphanPan);
        orphanTap.requireFailure(orphanDouble);
        expect(orphanTap.canRecognizeWith(orphanPan)).toBe(true);
        expect(orphanPan.canRecognizeWith(orphanTap)).toBe(true);
        expect(orphanTap.hasRequireFailures()).toBe(true);
        expect(orphanTap.requireFail[0]).toBe(orphanDouble);

        const orphan = new TapRecognizer();
        orphan.recognizeWith('pan');
        orphan.requireFailure('press');
        expect(Object.keys(orphan.simultaneous)).toHaveLength(0);
        expect(orphan.requireFail).toHaveLength(0);

        manager = new Manager(el, { recognizers: [] });
        const tap = manager.add(new TapRecognizer({ event: 'tap' }));
        const doubletap = manager.add(new TapRecognizer({ event: 'doubletap', taps: 2 }));
        const press = manager.add(new PressRecognizer());

        expect(tap.set()).toBe(tap);

        tap.requireFailure(doubletap, press);
        expect(tap.hasRequireFailures()).toBe(true);

        tap.dropRequireFailure('doubletap');
        expect(tap.requireFail).toHaveLength(1);

        tap.dropRequireFailure(press);
        expect(tap.hasRequireFailures()).toBe(false);

        tap.recognizeWith(doubletap, press);
        expect(tap.canRecognizeWith(doubletap)).toBe(true);
        expect(tap.canRecognizeWith(press)).toBe(true);

        tap.dropRecognizeWith(doubletap, press);
        expect(tap.canRecognizeWith(doubletap)).toBe(false);
        expect(tap.canRecognizeWith(press)).toBe(false);

        expect(stateStr('cancelled')).toBe('cancel');
        expect(stateStr('ended')).toBe('end');
        expect(stateStr('changed')).toBe('move');
        expect(stateStr('began')).toBe('start');
        expect(stateStr('possible')).toBe('');
        expect(stateStr('pending')).toBe('');
        expect(stateStr('recognized')).toBe('');
        expect(stateStr('failed')).toBe('');
    });

    it('AttrRecognizer handles INPUT_CANCEL before and after recognition', () => {
        manager = new Manager(el, { recognizers: [] });
        const pan = manager.add(new PanRecognizer({ threshold: 1 }));
        const emitted = recordEvents(manager, 'panstart panmove panend pancancel');

        pan.recognize(createInputData({ phase: 'cancel', distance: 20, deltaX: 20 }));
        expect(emitted).toEqual([]);
        expect(pan.state).toBe('failed');

        pan.recognize(createInputData({ phase: 'move', distance: 15, deltaX: 15 }));
        pan.recognize(createInputData({ phase: 'cancel', distance: 15, deltaX: 15 }));
        expect(emitted).toEqual(['panstart', 'pancancel']);
    });

    it('AttrRecognizer does not emit orphan end events on 1-frame gestures while Swipe still recognizes on INPUT_END', () => {
        manager = new Manager(el, {
            recognizers: [
                [PanRecognizer, { threshold: 10 }],
                [PinchRecognizer, { enable: true, threshold: 0.1 }],
                [RotateRecognizer, { enable: true, threshold: 5 }],
                [SwipeRecognizer, { direction: 'horizontal', threshold: 10, velocity: 0.3 }, ['pan']],
            ],
        });

        const panEvents = recordEvents(manager, 'panstart panmove panend pancancel');
        const pinchEvents = recordEvents(manager, 'pinchstart pinchmove pinchend pinchcancel');
        const rotateEvents = recordEvents(manager, 'rotatestart rotatemove rotateend rotatecancel');
        const swipeEvents = recordEvents(manager, 'swipe swiperight');
        const srcEv = createSrcEvent({ target: el });

        manager.recognize(createInputData({
            phase: 'start',
            direction: 'none',
            speed: 0,
            velocityX: 0,
            velocityY: 0,
            srcEvent: srcEv,
        }));
        manager.recognize(createInputData({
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
        expect(swipeEvents).toEqual(['swiperight', 'swipe']);

        manager.get('pinch')?.recognize(createInputData({
            phase: 'end',
            pointers: [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }],
            scale: 2.0,
            srcEvent: srcEv,
        }));
        manager.get('rotate')?.recognize(createInputData({
            phase: 'end',
            pointers: [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }],
            rotation: 45,
            srcEvent: srcEv,
        }));
        expect(pinchEvents).toEqual([]);
        expect(rotateEvents).toEqual([]);
    });

    it('Recognizer.emit and SwipeRecognizer.emit abort remaining emits on manager.stop(true)', () => {
        let events: string[] = [];
        manager = new Manager(el, {
            recognizers: [
                [PanRecognizer, { threshold: 5 }],
                [SwipeRecognizer, { threshold: 5, velocity: 0.1 }],
            ],
        });

        manager.on('panstart pan panright swiperight swipe', (ev) => {
            events.push(ev.type);
            if (ev.type === 'panstart' || ev.type === 'swiperight') {
                manager!.stop(true);
            }
        });

        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 30, 10);
        expect(events).toEqual(['panstart']);

        events = [];
        manager.session!.stopped = null;
        const swipe = manager.get('swipe')!;
        swipe.state = 'recognized';
        swipe.emit(createInputData({ offsetDirection: 'right', srcEvent: createSrcEvent() }));
        expect(events).toEqual(['swiperight']);

        events = [];
        const pan = manager.get('pan')!;
        pan.state = 'began';
        pan.emit(createInputData({ srcEvent: createSrcEvent() }));
        expect(events).toEqual([]);

        const detachedPan = new PanRecognizer();
        detachedPan.state = 'began';
        expect(() => detachedPan.emit(createInputData({ srcEvent: createSrcEvent() }))).not.toThrow();
    });

    it('Recognizer.set guards null/missing args and preserves defaults on explicit undefined keys', () => {
        const pan = new PanRecognizer({ threshold: 15 });
        expect(pan.set()).toBe(pan);
        expect(pan.set(null as unknown as Partial<PanOptions>)).toBe(pan);
        pan.set({ threshold: undefined, enable: undefined });
        expect(pan.options.threshold).toBe(15);
        expect(pan.options.enable).toBe(true);
    });
});
