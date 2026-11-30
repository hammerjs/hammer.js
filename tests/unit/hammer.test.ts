import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    DIRECTION_NONE,
    DIRECTION_UP,
    FORCED_STOP,
    INPUT_END,
    INPUT_MOVE,
    INPUT_START,
    STATE_FAILED,
    STATE_POSSIBLE,
    STOP,
} from '../../src/constants.ts';
import { Hammer } from '../../src/hammer.ts';
import { Manager, toggleCssProps } from '../../src/manager.ts';
import { PanRecognizer } from '../../src/recognizers/pan.ts';
import { PinchRecognizer } from '../../src/recognizers/pinch.ts';
import { PressRecognizer } from '../../src/recognizers/press.ts';
import { RotateRecognizer } from '../../src/recognizers/rotate.ts';
import { SwipeRecognizer } from '../../src/recognizers/swipe.ts';
import { TapRecognizer } from '../../src/recognizers/tap.ts';
import type { CssProps, ManagerOptions } from '../../src/types.ts';
import { prefixed } from '../../src/utils.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    createSrcEvent,
    dispatchPointerEvent,
    dispatchTap,
    feedInput,
    feedPoint,
    recordEvents,
} from '../helpers/dom.ts';

describe('Hammer & Manager', () => {
    let el: HTMLDivElement;
    let el2: HTMLDivElement;
    let hammer: Manager | null = null;
    let hammer2: Manager | null = null;

    beforeEach(() => {
        el = createHitArea();
        el2 = createHitArea();
        hammer = null;
        hammer2 = null;
    });

    afterEach(() => {
        vi.useRealTimers();
        if (hammer) {
            hammer.destroy();
            hammer = null;
        }
        if (hammer2) {
            hammer2.destroy();
            hammer2 = null;
        }
        cleanupHitAreas();
    });

    it('Hammer/Manager constructors, defaults, options immutability, and recognizer add/replace/move/remove', () => {
        const origTouchAction = Hammer.defaults.touchAction;
        Hammer.defaults.touchAction = 'pan-y';
        try {
            hammer = Hammer(el);
            expect(hammer).toBeInstanceOf(Manager);
            expect(hammer.touchAction.actions).toBe('pan-y');
            expect(hammer.recognizers).toHaveLength(Hammer.defaults.preset!.length);
        } finally {
            Hammer.defaults.touchAction = origTouchAction;
        }
        hammer.destroy();

        const sharedOptions: ManagerOptions = { touchAction: 'none', enable: undefined };
        hammer = new Hammer(el, sharedOptions);
        expect(hammer.options.enable).toBe(true);
        expect(hammer.touchAction.actions).toBe('none');
        expect(sharedOptions.recognizers).toBeUndefined();
        expect(hammer.options.cssProps).not.toBe(Hammer.defaults.cssProps);
        const origUserSelect = Hammer.defaults.cssProps.userSelect;
        (hammer.options.cssProps as CssProps).userSelect = 'text';
        expect(Hammer.defaults.cssProps.userSelect).toBe(origUserSelect);

        const frozenOptions = Object.freeze({ touchAction: 'pan-y' });
        hammer2 = new Hammer(el2, frozenOptions);
        expect(hammer2.recognizers.length).toBeGreaterThan(0);
        expect(hammer2.options.touchAction).toBe('pan-y');
        hammer2.destroy();

        hammer.destroy();
        hammer = new Hammer(el, { touchAction: undefined });
        expect(hammer.options.touchAction).toBe('compute');

        hammer2 = new Manager(el2, {});
        expect(hammer2.recognizers).toHaveLength(0);
        hammer2.destroy();

        hammer2 = new Hammer(el2, { recognizers: false });
        expect(hammer2.recognizers).toHaveLength(0);

        const presetLen = hammer.recognizers.length;
        const tap = hammer.get('tap')!;
        const dt = hammer.get('doubletap')!;
        tap.requireFailure(dt);
        hammer.add(tap);
        expect(tap.canRecognizeWith(dt)).toBe(true);
        expect(tap.requireFail).toHaveLength(1);

        hammer.add(new TapRecognizer({ time: 1337 }));
        expect(hammer.recognizers).toHaveLength(presetLen);
        expect(hammer.get('tap')?.options.time).toBe(1337);

        const replacedTap = hammer.get('tap')!;
        hammer2.add(replacedTap);
        expect(hammer.get('tap')).toBeNull();
        hammer.destroy();
        expect(replacedTap.manager).toBe(hammer2);
        hammer2.destroy();

        hammer = new Manager(el, {
            recognizers: [[SwipeRecognizer], [TapRecognizer], [PressRecognizer]],
        });
        hammer.remove('doesnotexist');
        expect(hammer.recognizers).toHaveLength(3);

        hammer.remove(['tap', 'press']);
        expect(hammer.recognizers).toHaveLength(1);
        expect(hammer.get('swipe')).toBeTruthy();
    });

    it('Manager accepts recognizers as arrays, wires forward refs, and skips displaced presets', () => {
        hammer = new Manager(el, {
            recognizers: [
                [SwipeRecognizer],
                [PinchRecognizer],
                [RotateRecognizer],
                [PanRecognizer, { direction: DIRECTION_UP }, ['swipe', 'pinch'], ['rotate']],
            ],
        });
        expect(hammer.recognizers).toHaveLength(4);
        const pan = hammer.get('pan')!;
        expect(pan.options.direction).toBe(DIRECTION_UP);
        expect(Object.keys(pan.simultaneous)).toHaveLength(2);
        expect(pan.requireFail).toHaveLength(1);
        hammer.destroy();

        hammer = new Manager(el, {
            recognizers: [
                [TapRecognizer, { event: 'doubletap', taps: 2 }, ['tap'], ['press']],
                [TapRecognizer],
                [PressRecognizer],
            ],
        });
        expect(hammer.get('doubletap')?.canRecognizeWith(hammer.get('tap')!)).toBe(true);
        expect(hammer.get('doubletap')?.requireFail[0]).toBe(hammer.get('press'));
        hammer.destroy();

        hammer = new Manager(el, {
            recognizers: [
                [TapRecognizer, { event: 'tap', time: 100 }, ['pan'], ['press']],
                [TapRecognizer, { event: 'tap', time: 500 }],
                [PanRecognizer],
                [PressRecognizer],
            ],
        });
        expect(hammer.get('tap')?.options.time).toBe(500);
        expect(Object.keys(hammer.get('pan')!.simultaneous)).toHaveLength(0);
        expect(hammer.get('tap')?.requireFail).toHaveLength(0);
    });

    it('Manager cssProps applies, clones, updates, restores on destroy/disable, and guards unsupported/method/null targets', () => {
        expect((Hammer.defaults.cssProps as Record<string, unknown>).userDrag).toBeUndefined();
        expect((Hammer.defaults as unknown as Record<string, unknown>).inputClass).toBeUndefined();

        const beforeCssProps: Record<string, string> = {
            userSelect: 'text',
            touchCallout: 'default',
            tapHighlightColor: 'rgba(0, 1, 0, 0)',
        };
        const styleRec = el.style as unknown as Record<string, string>;
        for (const name of Object.keys(Hammer.defaults.cssProps)) {
            const prop = prefixed(el.style, name);
            if (prop) {
                styleRec[prop] = beforeCssProps[name];
            }
        }

        hammer = Hammer(el);
        hammer.destroy();
        for (const name of Object.keys(Hammer.defaults.cssProps)) {
            const prop = prefixed(el.style, name);
            if (prop) {
                expect(styleRec[prop]).toBe(beforeCssProps[name]);
            }
        }

        hammer = Hammer(el, { cssProps: { unsupportedFakeCssProp: 'none' } });
        expect('undefined' in el.style).toBe(false);
        expect('undefined' in hammer.oldCssProps).toBe(false);
        hammer.destroy();
        expect('undefined' in el.style).toBe(false);

        const userSelectProp = prefixed(el.style, 'userSelect');
        if (userSelectProp) {
            styleRec[userSelectProp] = 'text';
        }
        hammer = new Manager(el, { recognizers: [] });
        if (userSelectProp) {
            expect(styleRec[userSelectProp]).toBe('none');
        }

        const updatedCss = { userSelect: 'all' };
        hammer.set({ cssProps: updatedCss });
        expect(hammer.options.cssProps).not.toBe(updatedCss);
        updatedCss.userSelect = 'auto';
        expect((hammer.options.cssProps as CssProps).userSelect).toBe('all');
        if (userSelectProp) {
            expect(styleRec[userSelectProp]).toBe('all');
        }

        hammer.set({ cssProps: {} });
        if (userSelectProp) {
            expect(styleRec[userSelectProp]).toBe('text');
        }

        hammer.set({ cssProps: { userSelect: 'none' } });
        hammer.set({ cssProps: false });
        expect(hammer.options.cssProps).toBe(false);
        if (userSelectProp) {
            expect(styleRec[userSelectProp]).toBe('text');
        }

        const origSetProperty = el.style.setProperty;
        hammer.set({ cssProps: { setProperty: 'clobbered' } });
        expect(el.style.setProperty).toBe(origSetProperty);
        hammer.set({ cssProps: Hammer.defaults.cssProps });
        expect(el.style.setProperty).toBe(origSetProperty);

        const docManager = new Manager(document, { recognizers: [] });
        expect(docManager).toBeInstanceOf(Manager);
        docManager.destroy();

        hammer.destroy();
        expect(() => hammer!.set({ cssProps: { userSelect: 'text' } })).not.toThrow();
        expect(() =>
            toggleCssProps({ element: null, options: { cssProps: { userSelect: 'none' } }, oldCssProps: {} }, true),
        ).not.toThrow();
    });

    it('Manager.set updates touchAction, rebinds/resets inputTarget, detects input on target, and is no-op after destroy', () => {
        hammer = new Manager(el, { recognizers: [[TapRecognizer]] });
        const taps = recordEvents(hammer, 'tap');

        hammer.set({ touchAction: 'none' });
        expect(hammer.touchAction.actions).toBe('none');

        hammer.set({ inputTarget: el2 });
        expect(hammer.input?.target).toBe(el2);
        dispatchTap(el2, 20, 20);
        expect(taps).toHaveLength(1);

        hammer.set({ inputTarget: null });
        expect(hammer.options.inputTarget).toBe(el);
        expect(hammer.input?.target).toBe(el);

        hammer.destroy();
        hammer.set({ inputTarget: el2, touchAction: 'pan-y' });
        expect(hammer.options.inputTarget).toBeNull();
    });

    it('Manager.destroy clears DOM references and session.prevInput, halts JS listeners, detaches recognizers, and is idempotent', () => {
        hammer = new Hammer(el, { inputTarget: el2 });
        const tapRec = hammer.get('tap')!;
        let secondCalled = 0;

        hammer.on('tap', () => {
            hammer!.destroy();
        });
        hammer.on('tap', () => {
            secondCalled++;
        });

        dispatchTap(el2, 20, 20);

        expect(secondCalled).toBe(0);
        expect(tapRec.manager).toBeNull();
        expect(hammer.element).toBeNull();
        expect(hammer.input).toBeNull();
        expect(hammer.options.inputTarget).toBeNull();
        expect(hammer.session.prevInput).toBeUndefined();

        expect(() => hammer!.destroy()).not.toThrow();
    });

    it('Manager.remove and Manager.destroy reset pending timers, halt active recognition, and guard touchAction', () => {
        vi.useFakeTimers();

        hammer = new Manager(el, {
            domEvents: true,
            recognizers: [
                [PressRecognizer, { time: 20 }],
                [PanRecognizer, { event: 'pan1', threshold: 1 }],
                [PanRecognizer, { event: 'pan2', threshold: 1 }, ['pan1']],
            ],
        });

        const press = hammer.get('press')!;
        let pressFired = 0;
        el.addEventListener('press', () => {
            pressFired++;
        });

        dispatchPointerEvent(el, 'start', 50, 50);
        hammer.remove(press);
        expect(press.manager).toBeNull();

        const press2 = hammer.add(new PressRecognizer({ event: 'press', time: 20 }));
        const pan2Events = recordEvents(hammer, 'pan2start');
        hammer.on('pan1start', () => {
            hammer!.destroy();
        });

        dispatchPointerEvent(el, 'start', 50, 50);
        hammer.recognize(createInputData({
            pointers: [{ clientX: 70, clientY: 50 }],
            distance: 20,
            deltaX: 20,
            deltaTime: 10,
            target: el,
        }));
        expect(pan2Events).toHaveLength(0);

        expect(() => press2.set({ enable: false })).not.toThrow();

        hammer.recognize(createInputData({
            pointers: [{ clientX: 90, clientY: 50 }],
            distance: 40,
            deltaX: 40,
        }));
        expect(pan2Events).toHaveLength(0);

        vi.advanceTimersByTime(60);
        expect(pressFired).toBe(0);
    });

    it('Manager.remove clears session.curRecognizer when removing active recognizer mid-gesture', () => {
        hammer = new Manager(el, {
            recognizers: [
                [PanRecognizer, { event: 'pan1', threshold: 5 }],
                [PanRecognizer, { event: 'pan2', threshold: 5 }],
            ],
        });

        const pan2Events = recordEvents(hammer, 'pan2start');
        hammer.on('pan1move', () => {
            hammer!.remove('pan1');
        });

        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 25, 10);
        expect(hammer.session.curRecognizer?.options.event).toBe('pan1');

        dispatchPointerEvent(el, 'move', 40, 10);
        expect(pan2Events).toHaveLength(1);
        expect(hammer.session.curRecognizer?.options.event).toBe('pan2');
    });

    it('Manager.recognize avoids per-frame slices, handles mid-cycle add/replace/remove, re-entrancy, and throw recovery', () => {
        hammer = new Manager(el, { recognizers: [[TapRecognizer]] });
        let tapCount = 0;
        hammer.on('tap', () => {
            tapCount++;
            if (tapCount < 5) {
                hammer!.add(new TapRecognizer());
            }
        });
        dispatchTap(el, 20, 20);
        expect(tapCount).toBe(1);
        hammer.destroy();

        hammer = new Manager(el, {
            recognizers: [
                [TapRecognizer, { event: 'tap1' }],
                [TapRecognizer, { event: 'tap2' }, ['tap1']],
            ],
        });
        const removedTap2 = recordEvents(hammer, 'tap2');
        hammer.on('tap1', () => {
            hammer!.remove('tap2');
        });
        dispatchTap(el, 20, 20);
        expect(removedTap2).toHaveLength(0);
        hammer.destroy();

        let sliceCalls = 0;
        hammer = new Manager(el, {
            recognizers: [
                [TapRecognizer, { event: 'tap1' }],
                [TapRecognizer, { event: 'tap2' }, ['tap1']],
            ],
        });
        const tap1Events = recordEvents(hammer, 'tap1');

        const origSlice = Array.prototype.slice;
        hammer.recognizers.slice = function (...args) {
            sliceCalls++;
            return origSlice.apply(this, args);
        };

        dispatchTap(el, 20, 20);
        expect(tap1Events).toHaveLength(1);
        expect(sliceCalls).toBe(0);

        const tap3Events = recordEvents(hammer, 'tap3');
        let addNewOnTap1 = true;
        hammer.on('tap1', () => {
            if (addNewOnTap1) {
                addNewOnTap1 = false;
                hammer!.add(new TapRecognizer({ event: 'tap3' })).recognizeWith('tap1');
            }
        });
        dispatchTap(el, 20, 20);
        expect(tap3Events).toHaveLength(0);

        hammer.remove('tap3');
        let nestedRuns = 0;
        let triggerNested = true;
        const tap4Events = recordEvents(hammer, 'tap4');
        hammer.on('tap1', () => {
            if (triggerNested) {
                triggerNested = false;
                nestedRuns++;
                hammer!.recognize(createInputData({
                    pointers: [{ clientX: 20, clientY: 20 }],
                    deltaTime: 5,
                    direction: DIRECTION_NONE,
                }));
                hammer!.add(new TapRecognizer({ event: 'tap4' })).recognizeWith('tap1');
            }
        });
        feedPoint(hammer, INPUT_START, 20, 20, { target: el, timeStamp: 10 });
        feedPoint(hammer, INPUT_END, 20, 20, { target: el, timeStamp: 20 });
        expect(nestedRuns).toBe(1);
        expect(tap4Events).toHaveLength(0);

        let shouldThrow = true;
        const tap2Events = recordEvents(hammer, 'tap2');
        hammer.on('tap1', () => {
            if (shouldThrow) {
                throw new Error('listener boom');
            }
        });

        expect(() => {
            feedPoint(hammer!, INPUT_START, 20, 20, { target: el, timeStamp: 30 });
            feedPoint(hammer!, INPUT_END, 20, 20, { target: el, timeStamp: 40 });
        }).toThrow('listener boom');

        shouldThrow = false;
        const origList = hammer.recognizers;
        hammer.add(new PressRecognizer());
        expect(hammer.recognizers).toBe(origList);
        expect(tap2Events).toHaveLength(0);
    });

    it('Manager.emit and Recognizer.emit halt remaining emits after destroy(), remove(), or disabling recognizer', () => {
        const domEventsSeen: string[] = [];
        hammer = new Manager(el, {
            domEvents: true,
            recognizers: [[PanRecognizer, { threshold: 5 }]],
        });

        const onDomEvent = (ev: Event) => {
            domEventsSeen.push(ev.type);
            if (ev.type === 'panstart') {
                hammer!.destroy();
            }
        };
        for (const name of ['panstart', 'pan', 'panright']) {
            el.addEventListener(name, onDomEvent, false);
        }
        try {
            dispatchPointerEvent(el, 'start', 10, 10);
            dispatchPointerEvent(el, 'move', 30, 10);
            expect(domEventsSeen).toEqual(['panstart']);
        } finally {
            for (const name of ['panstart', 'pan', 'panright']) {
                el.removeEventListener(name, onDomEvent, false);
            }
        }

        let emitted: string[] = [];
        hammer = new Manager(el, { recognizers: [[PanRecognizer, { threshold: 5 }]] });
        hammer.on('panstart pan panright', (ev) => {
            emitted.push(ev.type);
            if (ev.type === 'panstart') {
                hammer!.remove('pan');
            }
        });
        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 30, 10);
        expect(emitted).toEqual(['panstart']);

        hammer.destroy();
        hammer = new Manager(el, { recognizers: [[PanRecognizer, { threshold: 5 }]] });
        emitted = [];
        hammer.on('panstart pan panright', (ev) => {
            emitted.push(ev.type);
            if (ev.type === 'panstart') {
                hammer!.get('pan')?.set({ enable: false });
            }
        });
        feedPoint(hammer, INPUT_START, 0, 0, { target: el, timeStamp: 10 });
        feedPoint(hammer, INPUT_MOVE, 20, 0, { target: el, timeStamp: 20 });
        expect(emitted).toEqual(['panstart']);
    });

    it('Manager.stop and forced stop halt recognition and do not downgrade FORCED_STOP', () => {
        const events: string[] = [];
        hammer = new Manager(el, {
            recognizers: [
                [PanRecognizer, { event: 'pan1', threshold: 1 }],
                [PanRecognizer, { event: 'pan2', threshold: 1 }, ['pan1']],
            ],
        });

        hammer.on('pan1start', () => {
            events.push('pan1start');
            hammer!.stop(true);
        });
        hammer.on('pan2start', () => {
            events.push('pan2start');
        });

        const baseInput = createInputData({
            pointers: [{ clientX: 20, clientY: 0 }],
            distance: 20,
            deltaX: 20,
            deltaTime: 50,
        });

        hammer.recognize(baseInput);
        expect(events).toEqual(['pan1start']);
        expect(hammer.get('pan1')?.state).toBe(STATE_POSSIBLE);

        hammer.recognize(baseInput);
        expect(events).toEqual(['pan1start']);

        hammer.session = {};
        hammer.stop();
        expect(hammer.session.stopped).toBe(STOP);
        hammer.destroy();

        hammer = new Manager(el, { recognizers: [[PanRecognizer, { threshold: 5 }]] });
        const seen: string[] = [];
        hammer.on('panstart', () => {
            seen.push('panstart-1');
            hammer!.stop(true);
        });
        hammer.on('panstart', () => {
            seen.push('panstart-2');
            hammer!.stop();
        });
        hammer.on('pan panright', (ev) => {
            seen.push(ev.type);
        });
        feedPoint(hammer, INPUT_START, 0, 0, { target: el, timeStamp: 10 });
        feedPoint(hammer, INPUT_MOVE, 20, 0, { target: el, timeStamp: 20 });
        expect(hammer.session.stopped).toBe(FORCED_STOP);
        expect(seen).toEqual(['panstart-1', 'panstart-2']);
    });

    it('Manager.recognize updates curRecognizer across STATE_FAILED, mid-loop cancel, simultaneous cancel, and listener throws', () => {
        let pan1Enabled = true;
        hammer = new Manager(el, {
            recognizers: [
                [PanRecognizer, { event: 'pan1', threshold: 5, enable: () => pan1Enabled }],
                [PanRecognizer, { event: 'pan2', threshold: 5 }],
            ],
        });
        const pan2Events = recordEvents(hammer, 'pan2start');

        const movePan = (x: number) => {
            hammer!.recognize(createInputData({
                pointers: [{ clientX: x, clientY: 10 }],
                distance: x,
                deltaX: x,
            }));
        };

        movePan(20);
        expect(hammer.session.curRecognizer).toBe(hammer.get('pan1'));
        expect(pan2Events).toEqual([]);

        pan1Enabled = false;
        movePan(35);
        expect(hammer.get('pan1')?.state).toBe(STATE_FAILED);

        movePan(50);
        expect(pan2Events).toEqual(['pan2start']);
        expect(hammer.session.curRecognizer).toBe(hammer.get('pan2'));
        hammer.destroy();

        hammer = new Manager(el, {
            recognizers: [
                [PanRecognizer, { pointers: 1, threshold: 5 }],
                [PressRecognizer, { pointers: 2, time: 0 }],
            ],
        });
        const pressEvents = recordEvents(hammer, 'press');
        const f1a = { pointerId: 1, clientX: 10, clientY: 50 };
        const f1b = { pointerId: 1, clientX: 16, clientY: 50 };
        const f2 = { pointerId: 2, clientX: 80, clientY: 50 };
        feedInput(hammer, INPUT_START, [f1a], [f1a], { target: el, timeStamp: 10 });
        feedInput(hammer, INPUT_MOVE, [f1b], [f1b], { target: el, timeStamp: 20 });
        feedInput(hammer, INPUT_START, [f1b, f2], [f2], { target: el, timeStamp: 30 });
        expect(pressEvents).toHaveLength(1);
        hammer.destroy();

        hammer = new Manager(el, {
            recognizers: [
                [RotateRecognizer, { pointers: 2, enable: true }],
                [PinchRecognizer, { pointers: 2, enable: true }, ['rotate']],
                [PanRecognizer, { pointers: 1, threshold: 5 }],
            ],
        });
        const panStarts = recordEvents(hammer, 'panstart');
        feedInput(hammer, INPUT_START, [f1a, f2], [f1a, f2], { target: el, timeStamp: 10 });
        feedInput(
            hammer,
            INPUT_MOVE,
            [{ pointerId: 1, clientX: 10, clientY: 40 }, { pointerId: 2, clientX: 110, clientY: 60 }],
            [{ pointerId: 2, clientX: 110, clientY: 60 }],
            { target: el, timeStamp: 20 },
        );
        hammer.get('rotate')?.set({ enable: false });
        feedPoint(hammer, INPUT_MOVE, 40, 40, { target: el, timeStamp: 30 });
        expect(panStarts).toHaveLength(1);
        hammer.destroy();

        hammer = new Manager(el, {
            recognizers: [
                [PanRecognizer, { event: 'panA', threshold: 20 }],
                [PanRecognizer, { event: 'panB', threshold: 5 }],
            ],
        });
        const panAStarts = recordEvents(hammer, 'panAstart');
        hammer.on('panBstart', () => {
            throw new Error('panB boom');
        });
        feedPoint(hammer, INPUT_START, 0, 0, { target: el, timeStamp: 10 });
        expect(() => feedPoint(hammer!, INPUT_MOVE, 10, 0, { target: el, timeStamp: 20 })).toThrow('panB boom');
        expect(hammer.session.curRecognizer).toBe(hammer.get('panB'));
        expect(hammer.session.prevInput).not.toBeNull();
        feedPoint(hammer, INPUT_MOVE, 30, 0, { target: el, timeStamp: 30 });
        expect(panAStarts).toHaveLength(0);
    });

    it('toggleCssProps blocks __proto__/read-only/indexed keys and string cssProps; Manager.set and post-destroy methods guard safely', () => {
        const origProto = Object.getPrototypeOf(el.style);
        el.style.color = 'red';
        const hostileCss = JSON.parse(
            '{"__proto__":{"userSelect":"text"},"length":"99","parentRule":"bad","0":"color","userSelect":"all"}',
        ) as CssProps;
        hammer = new Manager(el, { recognizers: [], cssProps: hostileCss });
        expect(Object.getPrototypeOf(el.style)).toBe(origProto);
        expect(el.style.color).toBe('red');
        const userSelectProp = prefixed(el.style, 'userSelect');
        if (userSelectProp) {
            expect((el.style as unknown as Record<string, string>)[userSelectProp]).toBe('all');
        }
        hammer.destroy();

        hammer = new Manager(el, { recognizers: [], cssProps: 'none' as unknown as CssProps });
        expect(hammer.options.cssProps).toBe('none');
        hammer.destroy();

        hammer = new Manager(el, { recognizers: [], domEvents: true, touchAction: 'pan-y' });
        expect(hammer.set()).toBe(hammer);
        expect(hammer.set(null as unknown as ManagerOptions)).toBe(hammer);
        hammer.set({ enable: undefined, domEvents: undefined, touchAction: undefined });
        expect(hammer.options.enable).toBe(true);
        expect(hammer.options.domEvents).toBe(true);
        expect(hammer.options.touchAction).toBe('pan-y');

        expect(hammer.on(null as unknown as string, () => {})).toBe(hammer);
        expect(hammer.on('tap', null as unknown as () => void)).toBe(hammer);
        expect(hammer.off(null as unknown as string)).toBe(hammer);

        let jsCalledAfterDomDestroy = 0;
        const onDomDestroy = () => {
            hammer!.destroy();
        };
        el.addEventListener('customdestroy', onDomDestroy, false);
        try {
            hammer.on('customdestroy', () => {
                jsCalledAfterDomDestroy++;
            });
            hammer.emit('customdestroy', createInputData({ target: el, srcEvent: createSrcEvent() }));
            expect(jsCalledAfterDomDestroy).toBe(0);
        } finally {
            el.removeEventListener('customdestroy', onDomDestroy, false);
        }

        const orphanRec = new TapRecognizer();
        hammer.add(orphanRec);
        expect(orphanRec.manager).toBeNull();
        expect(hammer.recognizers).toHaveLength(0);
        hammer.on('tap', () => {});
        expect(hammer.handlers.size).toBe(0);
    });

    it('Manager supports AbortSignal (active, pre-aborted, and set()) and Symbol.dispose cleanup', () => {
        // 1. Pre-aborted signal creates an inert manager without touching element styles
        const preAborted = new AbortController();
        preAborted.abort();
        el.style.touchAction = 'auto';
        const inert = new Hammer(el, { signal: preAborted.signal });
        expect(inert.element).toBeNull();
        expect(inert.input).toBeNull();
        expect(inert.recognizers).toHaveLength(0);
        expect(el.style.touchAction).toBe('auto');

        // 2. Aborting signal destroys the manager and stops gesture delivery
        const controller = new AbortController();
        hammer = new Manager(el, {
            recognizers: [[TapRecognizer]],
            signal: controller.signal,
        });
        const taps = recordEvents(hammer, 'tap');
        dispatchTap(el, 20, 20);
        expect(taps).toHaveLength(1);

        controller.abort();
        expect(hammer.element).toBeNull();
        expect(hammer.input).toBeNull();
        dispatchTap(el, 20, 20);
        expect(taps).toHaveLength(1);

        // 3. set({ signal }) replaces the previous signal cleanly
        const c1 = new AbortController();
        const c2 = new AbortController();
        hammer = new Manager(el, { recognizers: [[TapRecognizer]], signal: c1.signal });
        hammer.set({ signal: c2.signal });
        c1.abort();
        expect(hammer.element).toBe(el);
        c2.abort();
        expect(hammer.element).toBeNull();

        // 4. Symbol.dispose destroys the manager and never pollutes Manager.prototype["undefined"]
        expect('undefined' in Manager.prototype).toBe(false);
        if (typeof Symbol.dispose === 'symbol') {
            hammer = new Hammer(el);
            hammer[Symbol.dispose]();
            expect(hammer.element).toBeNull();
            expect(hammer.input).toBeNull();
        }
    });
});
