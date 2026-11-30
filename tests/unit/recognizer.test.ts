import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    DIRECTION_DOWN,
    DIRECTION_HORIZONTAL,
    DIRECTION_LEFT,
    DIRECTION_NONE,
    DIRECTION_RIGHT,
    DIRECTION_UP,
    INPUT_CANCEL,
    INPUT_END,
    INPUT_MOVE,
    INPUT_START,
    STATE_BEGAN,
    STATE_CANCELLED,
    STATE_CHANGED,
    STATE_ENDED,
    STATE_FAILED,
    STATE_POSSIBLE,
    STATE_RECOGNIZED,
} from '../../src/constants.ts';
import { Manager } from '../../src/manager.ts';
import { directionStr, directionToName, stateStr } from '../../src/recognizer.ts';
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

    it('Recognizer linking (attached/unattached), set(), stateStr, and directionStr', () => {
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

        expect(stateStr(STATE_CANCELLED)).toBe('cancel');
        expect(stateStr(STATE_ENDED)).toBe('end');
        expect(stateStr(STATE_CHANGED)).toBe('move');
        expect(stateStr(STATE_BEGAN)).toBe('start');
        expect(stateStr(STATE_POSSIBLE)).toBe('');

        expect(directionStr(DIRECTION_DOWN)).toBe('down');
        expect(directionStr(DIRECTION_UP)).toBe('up');
        expect(directionStr(DIRECTION_LEFT)).toBe('left');
        expect(directionStr(DIRECTION_RIGHT)).toBe('right');
        expect(directionStr(DIRECTION_NONE)).toBe('');

        expect(directionToName(DIRECTION_DOWN)).toBe('down');
        expect(directionToName(DIRECTION_UP)).toBe('up');
        expect(directionToName(DIRECTION_LEFT)).toBe('left');
        expect(directionToName(DIRECTION_RIGHT)).toBe('right');
        expect(directionToName(DIRECTION_NONE)).toBe('none');
    });

    it('AttrRecognizer handles INPUT_CANCEL before and after recognition', () => {
        manager = new Manager(el, { recognizers: [] });
        const pan = manager.add(new PanRecognizer({ threshold: 1 }));
        const emitted = recordEvents(manager, 'panstart panmove panend pancancel');

        pan.recognize(createInputData({ eventType: INPUT_CANCEL, isFinal: true, distance: 20, deltaX: 20 }));
        expect(emitted).toEqual([]);
        expect(pan.state).toBe(STATE_FAILED);

        pan.recognize(createInputData({ eventType: INPUT_MOVE, distance: 15, deltaX: 15 }));
        pan.recognize(createInputData({ eventType: INPUT_CANCEL, distance: 15, deltaX: 15 }));
        expect(emitted).toEqual(['panstart', 'pancancel']);
    });

    it('AttrRecognizer does not emit orphan end events on 1-frame gestures while Swipe still recognizes on INPUT_END', () => {
        manager = new Manager(el, {
            recognizers: [
                [PanRecognizer, { threshold: 10 }],
                [PinchRecognizer, { enable: true, threshold: 0.1 }],
                [RotateRecognizer, { enable: true, threshold: 5 }],
                [SwipeRecognizer, { direction: DIRECTION_HORIZONTAL, threshold: 10, velocity: 0.3 }, ['pan']],
            ],
        });

        const panEvents = recordEvents(manager, 'panstart panmove panend pancancel');
        const pinchEvents = recordEvents(manager, 'pinchstart pinchmove pinchend pinchcancel');
        const rotateEvents = recordEvents(manager, 'rotatestart rotatemove rotateend rotatecancel');
        const swipeEvents = recordEvents(manager, 'swipe swiperight');
        const srcEv = createSrcEvent({ target: el });

        manager.recognize(createInputData({
            eventType: INPUT_START,
            direction: DIRECTION_NONE,
            speed: 0,
            velocityX: 0,
            velocityY: 0,
            srcEvent: srcEv,
        }));
        manager.recognize(createInputData({
            eventType: INPUT_END,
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
            eventType: INPUT_END,
            pointers: [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }],
            scale: 2.0,
            srcEvent: srcEv,
        }));
        manager.get('rotate')?.recognize(createInputData({
            eventType: INPUT_END,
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
        manager.session.stopped = 0;
        const swipe = manager.get('swipe')!;
        swipe.state = STATE_RECOGNIZED;
        swipe.emit(createInputData({ offsetDirection: DIRECTION_RIGHT, srcEvent: createSrcEvent() }));
        expect(events).toEqual(['swiperight']);

        events = [];
        const pan = manager.get('pan')!;
        pan.state = STATE_BEGAN;
        pan.emit(createInputData({ srcEvent: createSrcEvent() }));
        expect(events).toEqual([]);

        const detachedPan = new PanRecognizer();
        detachedPan.state = STATE_BEGAN;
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
