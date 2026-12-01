import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRecognizerEvent } from '../../src/recognizer_event.ts';
import { Hammer } from '../../src/hammer.ts';
import { Manager } from '../../src/manager.ts';
import { Recognizer } from '../../src/recognizer.ts';
import { SimpleRecognizer } from '../../src/recognizers/simple.ts';
import { Pan } from '../../src/recognizers/pan.ts';
import { Pinch } from '../../src/recognizers/pinch.ts';
import { Press } from '../../src/recognizers/press.ts';
import { Rotate } from '../../src/recognizers/rotate.ts';
import { Swipe } from '../../src/recognizers/swipe.ts';
import { Tap } from '../../src/recognizers/tap.ts';
import type { CssProps } from '../../src/inline_styles.ts';
import type { ManagerOptions } from '../../src/manager.ts';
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

function prefixed(style: CSSStyleDeclaration, prop: string): string | undefined {
    if (prop in style) {
        return prop;
    }
    const webkit = `webkit${prop[0].toUpperCase()}${prop.slice(1)}`;
    return webkit in style ? webkit : undefined;
}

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
        hammer = new Hammer(el);
        expect(hammer).toBeInstanceOf(Hammer);
        expect(hammer).toBeInstanceOf(Manager);
        expect(hammer.touchAction).toBe('pan-y pinch-zoom');
        expect(hammer.recognizers).toHaveLength(7);
        expect(hammer.get('pinch')?.canRecognizeWith(hammer.get('rotate')!)).toBe(true);
        expect(hammer.get('pan')?.canRecognizeWith(hammer.get('swipe')!)).toBe(true);
        expect(hammer.get('doubletap')?.canRecognizeWith(hammer.get('tap')!)).toBe(true);
        hammer.destroy();

        const sharedOptions: ManagerOptions = { touchAction: 'none', enable: undefined };
        hammer = new Hammer(el, sharedOptions);
        expect(hammer.options.enable).toBe(true);
        expect(hammer.touchAction).toBe('none');
        expect(sharedOptions.recognizers).toBeUndefined();
        expect(() => {
            (hammer!.options.cssProps as CssProps).userSelect = 'text';
        }).toThrow(TypeError);
        hammer2 = new Hammer(el2);
        expect((hammer2.options.cssProps as CssProps).userSelect).toBe('none');
        hammer2.destroy();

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

        hammer2 = new Hammer(el2, { recognizers: [] });
        expect(hammer2.recognizers).toHaveLength(0);

        const presetLen = hammer.recognizers.length;
        const tap = hammer.get('tap')!;
        const dt = hammer.get('doubletap')!;
        tap.requireFailure(dt);
        expect(hammer.add(tap)).toBe(hammer);
        expect(tap.canRecognizeWith(dt)).toBe(true);
        expect(tap.requireFail.size).toBe(1);

        expect(hammer.add(new Tap({ time: 1337 }))).toBe(hammer);
        expect(hammer.recognizers).toHaveLength(presetLen);
        expect(hammer.get('tap')?.options.time).toBe(1337);

        const replacedTap = hammer.get('tap')!;
        expect(hammer2.add(replacedTap)).toBe(hammer2);
        expect(hammer.get('tap')).toBeNull();
        hammer.destroy();
        expect(replacedTap.manager).toBe(hammer2);
        hammer2.destroy();

        hammer = new Manager(el, {
            recognizers: [new Swipe(), new Tap(), new Press()],
        });
        hammer.remove('doesnotexist');
        expect(hammer.recognizers).toHaveLength(3);

        hammer.remove('tap', 'press');
        expect(hammer.recognizers).toHaveLength(1);
        expect(hammer.get('swipe')).toBeTruthy();
    });

    it('Manager accepts recognizer instances, chains add(), and detaches links on replacement', () => {
        const swipe = new Swipe();
        const pinch = new Pinch();
        const rotate = new Rotate();
        const pan = new Pan({ direction: 'up' })
            .recognizeWith(swipe, pinch)
            .requireFailure(rotate);

        hammer = new Manager(el, {
            recognizers: [swipe, pinch, rotate, pan],
        });
        expect(hammer.recognizers).toHaveLength(4);
        expect(hammer.get('pan')?.options.direction).toBe('up');
        expect(pan.simultaneous.size).toBe(2);
        expect(pan.requireFail.size).toBe(1);
        hammer.destroy();

        const doubletap = new Tap({ event: 'doubletap', taps: 2 });
        const tap = new Tap();
        const press = new Press();
        hammer = new Manager(el).add(doubletap, tap, press);
        doubletap.recognizeWith('tap').requireFailure('press');
        expect(hammer.get('doubletap')?.canRecognizeWith(hammer.get('tap')!)).toBe(true);
        expect(hammer.get('doubletap')?.requireFail.has(hammer.get('press')!)).toBe(true);
        hammer.destroy();

        const oldTap = new Tap({ event: 'tap', time: 100 });
        const newTap = new Tap({ event: 'tap', time: 500 });
        const pan2 = new Pan();
        const press2 = new Press();
        oldTap.recognizeWith(pan2).requireFailure(press2);
        hammer = new Manager(el, {
            recognizers: [oldTap, newTap, pan2, press2],
        });
        expect(hammer.get('tap')?.options.time).toBe(500);
        expect(hammer.get('pan')!.simultaneous.size).toBe(0);
        expect(hammer.get('tap')?.requireFail.size).toBe(0);
    });

    it('Manager cssProps applies, updates, restores on destroy/disable, and guards unsupported/method/null targets', () => {
        const defaultCssProps: CssProps = {
            userSelect: 'none',
            touchCallout: 'none',
            tapHighlightColor: 'rgba(0,0,0,0)',
        };
        const beforeCssProps: Record<string, string> = {
            userSelect: 'text',
            touchCallout: 'default',
            tapHighlightColor: 'rgba(0, 1, 0, 0)',
        };
        const styleRec = el.style as unknown as Record<string, string>;
        for (const name of Object.keys(defaultCssProps)) {
            const prop = prefixed(el.style, name);
            if (prop) {
                styleRec[prop] = beforeCssProps[name];
            }
        }

        hammer = new Hammer(el);
        expect(hammer.options.cssProps).toEqual(defaultCssProps);
        expect((hammer.options.cssProps as Record<string, unknown>).userDrag).toBeUndefined();
        hammer.destroy();
        for (const name of Object.keys(defaultCssProps)) {
            const prop = prefixed(el.style, name);
            if (prop) {
                expect(styleRec[prop]).toBe(beforeCssProps[name]);
            }
        }

        hammer = new Hammer(el, { cssProps: { unsupportedFakeCssProp: 'none' } });
        expect('undefined' in el.style).toBe(false);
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

        hammer.set({ cssProps: { userSelect: 'all' } });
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
        hammer.set({ cssProps: defaultCssProps });
        expect(el.style.setProperty).toBe(origSetProperty);

        const docManager = new Manager(document, { recognizers: [] });
        expect(docManager).toBeInstanceOf(Manager);
        docManager.destroy();

        hammer.destroy();
        expect(() => hammer!.set({ cssProps: { userSelect: 'text' } })).not.toThrow();
    });

    it('Manager.set updates touchAction, rebinds/resets inputTarget, detects input on target, and is no-op after destroy', () => {
        hammer = new Manager(el, { recognizers: [new Tap()] });
        const taps = recordEvents(hammer, 'tap');

        hammer.set({ touchAction: 'none' });
        expect(hammer.touchAction).toBe('none');

        hammer.set({ inputTarget: el2 });
        dispatchTap(el, 20, 20);
        expect(taps).toHaveLength(0);
        dispatchTap(el2, 20, 20);
        expect(taps).toHaveLength(1);

        hammer.set({ inputTarget: null });
        expect(hammer.options.inputTarget).toBeNull();
        dispatchTap(el2, 20, 20);
        expect(taps).toHaveLength(1);
        dispatchTap(el, 20, 20);
        expect(taps).toHaveLength(2);

        hammer.destroy();
        hammer.set({ inputTarget: el2, touchAction: 'pan-y' });
        expect(hammer.options.inputTarget).toBeNull();
    });

    it('Manager.destroy clears DOM references and session, halts JS listeners, detaches recognizers, and is idempotent', () => {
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
        expect(hammer.options.inputTarget).toBeNull();

        dispatchTap(el2, 20, 20);
        expect(secondCalled).toBe(0);

        expect(() => hammer!.destroy()).not.toThrow();
    });

    it('Manager.remove and Manager.destroy reset pending timers, halt active recognition, and guard touchAction', () => {
        vi.useFakeTimers();

        const pan1 = new Pan({ event: 'pan1', threshold: 1 });
        const pan2 = new Pan({ event: 'pan2', threshold: 1 }).recognizeWith(pan1);
        hammer = new Manager(el, {
            domEvents: true,
            recognizers: [new Press({ time: 20 }), pan1, pan2],
        });

        const press = hammer.get('press')!;
        let pressFired = 0;
        el.addEventListener('press', () => {
            pressFired++;
        });

        dispatchPointerEvent(el, 'start', 50, 50);
        hammer.remove(press);
        expect(press.manager).toBeNull();

        const press2 = new Press({ event: 'press', time: 20 });
        hammer.add(press2);
        const pan2Events = recordEvents(hammer, 'pan2start');
        hammer.on('pan1start', () => {
            hammer!.destroy();
        });

        dispatchPointerEvent(el, 'start', 50, 50);
        dispatchPointerEvent(el, 'move', 70, 50);
        expect(pan2Events).toHaveLength(0);

        expect(() => press2.set({ enable: false })).not.toThrow();

        dispatchPointerEvent(el, 'move', 90, 50);
        expect(pan2Events).toHaveLength(0);

        vi.advanceTimersByTime(60);
        expect(pressFired).toBe(0);
    });

    it('Manager.remove releases active recognizer mid-gesture so another recognizer can take over', () => {
        const pan1 = new Pan({ event: 'pan1', threshold: 5 });
        const pan2 = new Pan({ event: 'pan2', threshold: 5 });
        hammer = new Manager(el, {
            recognizers: [pan1, pan2],
        });

        const pan2Events = recordEvents(hammer, 'pan2start');
        hammer.on('pan1move', () => {
            hammer!.remove('pan1');
        });

        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 25, 10);
        expect(pan1.state).toBe('began');
        expect(pan2Events).toHaveLength(0);

        dispatchPointerEvent(el, 'move', 40, 10);
        expect(pan2Events).toHaveLength(1);
        expect(pan2.state).toBe('began');
    });

    it('Manager safely handles removing later or current recognizers mid-cycle', () => {
        const tap1a = new Tap({ event: 'tap1' });
        const tap2a = new Tap({ event: 'tap2' }).recognizeWith(tap1a);
        hammer = new Manager(el, {
            recognizers: [tap1a, tap2a],
        });
        const removedTap2 = recordEvents(hammer, 'tap2');
        hammer.on('tap1', () => {
            hammer!.remove('tap2');
        });
        dispatchTap(el, 20, 20);
        expect(removedTap2).toHaveLength(0);
        hammer.destroy();

        // Removing the current recognizer mid-cycle must not skip the next recognizer
        const tap1b = new Tap({ event: 'tap1' });
        const tap2b = new Tap({ event: 'tap2' }).recognizeWith(tap1b);
        hammer = new Manager(el, {
            recognizers: [tap1b, tap2b],
        });
        const keptTap2 = recordEvents(hammer, 'tap2');
        hammer.on('tap1', () => {
            hammer!.remove('tap1');
        });
        dispatchTap(el, 20, 20);
        expect(keptTap2).toHaveLength(1);
    });

    it('Manager.emit and Recognizer.emit halt remaining emits after destroy(), remove(), or disabling recognizer', () => {
        const domEventsSeen: string[] = [];
        hammer = new Manager(el, {
            domEvents: true,
            recognizers: [new Pan({ threshold: 5 })],
        });

        const onDomEvent = (ev: Event) => {
            domEventsSeen.push(ev.type);
            if (ev.type === 'panstart') {
                hammer!.destroy();
            }
        };
        for (const name of ['panstart', 'pan']) {
            el.addEventListener(name, onDomEvent, false);
        }
        try {
            dispatchPointerEvent(el, 'start', 10, 10);
            dispatchPointerEvent(el, 'move', 30, 10);
            expect(domEventsSeen).toEqual(['panstart']);
        } finally {
            for (const name of ['panstart', 'pan']) {
                el.removeEventListener(name, onDomEvent, false);
            }
        }

        let emitted: string[] = [];
        hammer = new Manager(el, { recognizers: [new Pan({ threshold: 5 })] });
        for (const name of ['panstart', 'pan'] as const) {
            hammer.on(name, (ev) => {
                emitted.push(ev.type);
                if (ev.type === 'panstart') {
                    hammer!.remove('pan');
                }
            });
        }
        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'move', 30, 10);
        expect(emitted).toEqual(['panstart']);

        hammer.destroy();
        hammer = new Manager(el, { recognizers: [new Pan({ threshold: 5 })] });
        emitted = [];
        for (const name of ['panstart', 'pan'] as const) {
            hammer.on(name, (ev) => {
                emitted.push(ev.type);
                if (ev.type === 'panstart') {
                    hammer!.get('pan')?.set({ enable: false });
                }
            });
        }
        feedPoint(hammer, 'start', 0, 0, { target: el, timeStamp: 10 });
        feedPoint(hammer, 'move', 20, 0, { target: el, timeStamp: 20 });
        expect(emitted).toEqual(['panstart']);
    });

    it('Manager.stop and forced stop halt recognition and do not downgrade forced stop', () => {
        const events: string[] = [];
        const pan1 = new Pan({ event: 'pan1', threshold: 1 });
        const pan2 = new Pan({ event: 'pan2', threshold: 1 }).recognizeWith(pan1);
        hammer = new Manager(el, {
            recognizers: [pan1, pan2],
        });

        hammer.on('pan1start', () => {
            events.push('pan1start');
            hammer!.stop(true);
        });
        hammer.on('pan2start', () => {
            events.push('pan2start');
        });

        feedPoint(hammer, 'start', 0, 0, { target: el, timeStamp: 10 });
        feedPoint(hammer, 'move', 20, 0, { target: el, timeStamp: 20 });
        expect(events).toEqual(['pan1start']);
        expect(hammer.get('pan1')?.state).toBe('possible');

        feedPoint(hammer, 'move', 40, 0, { target: el, timeStamp: 30 });
        feedPoint(hammer, 'end', 40, 0, { target: el, timeStamp: 40 });
        expect(events).toEqual(['pan1start']);

        // Soft stop halts subsequent moves on the active session but resets on next start
        events.length = 0;
        hammer.destroy();
        hammer = new Manager(el, { recognizers: [new Pan({ threshold: 5 })] });
        const softSeen = recordEvents(hammer, 'panstart panmove panend');
        feedPoint(hammer, 'start', 0, 0, { target: el, timeStamp: 50 });
        hammer.stop();
        feedPoint(hammer, 'move', 30, 0, { target: el, timeStamp: 60 });
        feedPoint(hammer, 'end', 30, 0, { target: el, timeStamp: 70 });
        expect(softSeen).toEqual([]);
        hammer.destroy();

        hammer = new Manager(el, { recognizers: [new Pan({ threshold: 5 })] });
        const seen: string[] = [];
        hammer.on('panstart', () => {
            seen.push('panstart-1');
            hammer!.stop(true);
        });
        hammer.on('panstart', () => {
            seen.push('panstart-2');
            hammer!.stop();
        });
        hammer.on('pan', (ev) => seen.push(ev.type));
        feedPoint(hammer, 'start', 0, 0, { target: el, timeStamp: 10 });
        feedPoint(hammer, 'move', 20, 0, { target: el, timeStamp: 20 });
        // Forced stop must not be downgraded to soft stop (so 'pan' never emits)
        expect(seen).toEqual(['panstart-1', 'panstart-2']);
    });

    it('Manager updates exclusive ownership across failed, mid-loop cancel, and simultaneous cancel', () => {
        let pan1Enabled = true;
        const pan1 = new Pan({ event: 'pan1', threshold: 5, enable: () => pan1Enabled });
        const pan2 = new Pan({ event: 'pan2', threshold: 5 });
        hammer = new Manager(el, {
            recognizers: [pan1, pan2],
        });
        const pan2Events = recordEvents(hammer, 'pan2start');

        feedPoint(hammer, 'start', 0, 10, { target: el, timeStamp: 10 });
        feedPoint(hammer, 'move', 20, 10, { target: el, timeStamp: 20 });
        expect(pan1.state).toBe('began');
        expect(pan2Events).toEqual([]);

        pan1Enabled = false;
        feedPoint(hammer, 'move', 35, 10, { target: el, timeStamp: 30 });
        expect(pan1.state).toBe('failed');
        expect(pan2Events).toEqual(['pan2start']);
        expect(pan2.state).toBe('began');

        feedPoint(hammer, 'move', 50, 10, { target: el, timeStamp: 40 });
        expect(pan2Events).toEqual(['pan2start']);
        expect(pan2.state).toBe('changed');
        hammer.destroy();

        hammer = new Manager(el, {
            recognizers: [
                new Pan({ pointers: 1, threshold: 5 }),
                new Press({ pointers: 2, time: 0 }),
            ],
        });
        const pressEvents = recordEvents(hammer, 'press');
        const f1a = { pointerId: 1, clientX: 10, clientY: 50 };
        const f1b = { pointerId: 1, clientX: 16, clientY: 50 };
        const f2 = { pointerId: 2, clientX: 80, clientY: 50 };
        feedInput(hammer, 'start', [f1a], [f1a], { target: el, timeStamp: 10 });
        feedInput(hammer, 'move', [f1b], [f1b], { target: el, timeStamp: 20 });
        feedInput(hammer, 'start', [f1b, f2], [f2], { target: el, timeStamp: 30 });
        expect(pressEvents).toHaveLength(1);
        hammer.destroy();

        const rotate = new Rotate({ pointers: 2, enable: true });
        const pinch = new Pinch({ pointers: 2, enable: true }).recognizeWith(rotate);
        hammer = new Manager(el, {
            recognizers: [
                rotate,
                pinch,
                new Pan({ pointers: 1, threshold: 5 }),
            ],
        });
        const panStarts = recordEvents(hammer, 'panstart');
        feedInput(hammer, 'start', [f1a, f2], [f1a, f2], { target: el, timeStamp: 10 });
        const f2Moved = { pointerId: 2, clientX: 110, clientY: 60 };
        feedInput(
            hammer,
            'move',
            [{ pointerId: 1, clientX: 10, clientY: 40 }, f2Moved],
            [f2Moved],
            { target: el, timeStamp: 20 },
        );
        hammer.get('rotate')?.set({ enable: false });
        // Lift 2nd finger so pinch cancels, then move remaining single finger to trigger Pan
        feedInput(hammer, 'end', [f1a, f2Moved], [f2Moved], { target: el, timeStamp: 25 });
        feedPoint(hammer, 'move', 40, 40, { target: el, timeStamp: 30 });
        expect(panStarts).toHaveLength(1);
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

        hammer = new Manager(el, { recognizers: [], domEvents: true, touchAction: 'pan-y' });
        expect(hammer.set({})).toBe(hammer);
        hammer.set({ enable: undefined, domEvents: undefined, touchAction: undefined });
        expect(hammer.options.enable).toBe(true);
        expect(hammer.options.domEvents).toBe(true);
        expect(hammer.options.touchAction).toBe('pan-y');

        let jsCalledAfterDomDestroy = 0;
        const onDomDestroy = () => {
            hammer!.destroy();
        };
        el.addEventListener('customdestroy', onDomDestroy, false);
        try {
            hammer.on('customdestroy', () => {
                jsCalledAfterDomDestroy++;
            });
            hammer.emit('customdestroy', createRecognizerEvent('customdestroy', createInputData({ target: el, srcEvent: createSrcEvent() })));
            expect(jsCalledAfterDomDestroy).toBe(0);
        } finally {
            el.removeEventListener('customdestroy', onDomDestroy, false);
        }

        const orphanRec = new Tap();
        hammer.add(orphanRec);
        expect(orphanRec.manager).toBeNull();
        expect(hammer.recognizers).toHaveLength(0);
        let called = false;
        expect(hammer.on('tap', () => { called = true; })).toBe(hammer);
        hammer.emit('tap', { ...createRecognizerEvent('tap', createInputData()), tapCount: 1 });
        expect(called).toBe(false);
    });

    it('Manager clears active state on stop(true), resets blocked recognizer state, and restores styles cleanly on destroy', () => {
        // 1. stop(true) resets active recognizer to possible and prevents further events in the session
        const pan = new Pan({ threshold: 5 });
        hammer = new Manager(el, { recognizers: [pan] });
        const events = recordEvents(hammer, 'panstart panmove panend');
        feedPoint(hammer, 'start', 0, 0, { target: el, timeStamp: 10 });
        feedPoint(hammer, 'move', 20, 0, { target: el, timeStamp: 20 });
        expect(pan.state).toBe('began');
        hammer.stop(true);
        expect(pan.state).toBe('possible');
        feedPoint(hammer, 'move', 40, 0, { target: el, timeStamp: 30 });
        feedPoint(hammer, 'end', 40, 0, { target: el, timeStamp: 40 });
        expect(events).toEqual(['panstart']);
        hammer.destroy();

        // 2. Blocked recognizer resets state to 'possible' when exclusive owner blocks it
        const pan1 = new Pan({ event: 'pan1', threshold: 5 });
        const pan2 = new Pan({ event: 'pan2', threshold: 5 });
        hammer = new Manager(el, {
            recognizers: [pan1, pan2],
        });
        feedPoint(hammer, 'start', 0, 0, { target: el, timeStamp: 10 });
        expect(pan2.state).toBe('failed');
        feedPoint(hammer, 'move', 20, 0, { target: el, timeStamp: 20 });
        expect(pan1.state).toBe('began');
        expect(pan2.state).toBe('possible');
        hammer.destroy();

        // 3. LIFO destroy() restores touchAction before cssProps
        el.style.touchAction = 'auto';
        hammer = new Manager(el, {
            recognizers: [],
            touchAction: 'none',
            cssProps: { touchAction: 'pan-x', userSelect: 'none' },
        });
        expect(el.style.touchAction).toBe('none');
        hammer.destroy();
        hammer = null;
        expect(el.style.touchAction).toBe('auto');
    });

    it('Manager.recognize does not skip recognizers when a listener removes multiple earlier recognizers, and Manager.get checks attachment', () => {
        const unattached = new Tap({ event: 'orphan' });
        hammer = new Manager(el, { recognizers: [] });
        expect(hammer.get(unattached)).toBeNull();

        const r0 = new Press({ event: 'p0', time: 0 });
        hammer.add(r0);
        const r1 = new Press({ event: 'p1', time: 0 });
        hammer.add(r1);
        const r2 = new Press({ event: 'p2', time: 0 });
        hammer.add(r2);
        const r3 = new Press({ event: 'p3', time: 0 });
        hammer.add(r3);
        r0.recognizeWith(r1, r2, r3);
        r1.recognizeWith(r2, r3);
        r2.recognizeWith(r3);

        expect(hammer.get(r2)).toBe(r2);

        const fired: string[] = [];
        hammer.on('p0', () => fired.push('p0'));
        hammer.on('p1', () => fired.push('p1'));
        hammer.on('p2', () => {
            fired.push('p2');
            hammer!.remove(r0, r1);
        });
        hammer.on('p3', () => fired.push('p3'));

        feedPoint(hammer, 'start', 10, 10, { target: el, timeStamp: 100 });
        expect(fired).toEqual(['p0', 'p1', 'p2', 'p3']);
        expect(hammer.get(r0)).toBeNull();
        expect(hammer.get(r1)).toBeNull();
        expect(hammer.get(r3)).toBe(r3);
    });

    it('Manager enforces completeAsync exclusivity, simultaneous promotion, add deduplication, re-entrant off(), disable touchAction, and doubletap preset order', () => {
        vi.useFakeTimers();

        // 1. completeAsync does not fire after an exclusive recognizer already won the session
        const tap = new Tap({ event: 'tap', interval: 40 });
        const doubletap = new Tap({ event: 'doubletap', taps: 2, interval: 40 });
        const triple = new Tap({ event: 'triple', taps: 3, interval: 40 });
        tap.requireFailure(triple);
        hammer = new Manager(el, { recognizers: [tap, doubletap, triple] });
        const tapEvents = recordEvents(hammer, 'tap doubletap');
        feedPoint(hammer, 'start', 20, 20, { target: el, timeStamp: 10 });
        feedPoint(hammer, 'end', 20, 20, { target: el, timeStamp: 20 });
        feedPoint(hammer, 'start', 20, 20, { target: el, timeStamp: 30 });
        feedPoint(hammer, 'end', 20, 20, { target: el, timeStamp: 40 });
        vi.advanceTimersByTime(60);
        expect(tapEvents).toEqual(['doubletap']);
        hammer.destroy();

        // 2. Simultaneous partner promoted to curRecognizer when primary ends/cancels
        const pinch = new Pinch({ enable: true, pointers: 2, threshold: 0 });
        const pan = new Pan({ pointers: 0, threshold: 5 }).recognizeWith(pinch);
        const exclusivePan = new Pan({ event: 'exclusive', pointers: 1, threshold: 5 });
        hammer = new Manager(el, { recognizers: [pinch, exclusivePan, pan] });
        const seq = recordEvents(hammer, 'pinchstart panstart pinchend exclusivestart');
        const p1 = { pointerId: 1, clientX: 10, clientY: 10 };
        const p2 = { pointerId: 2, clientX: 50, clientY: 10 };
        const p1m = { pointerId: 1, clientX: 30, clientY: 10 };
        const p2m = { pointerId: 2, clientX: 90, clientY: 10 };
        feedInput(hammer, 'start', [p1, p2], [p1, p2], { target: el, timeStamp: 10 });
        feedInput(hammer, 'move', [p1m, p2m], [p1m, p2m], { target: el, timeStamp: 20 });
        feedInput(hammer, 'end', [p1m, p2m], [p2m], { target: el, timeStamp: 30 });
        feedPoint(hammer, 'move', 45, 10, { target: el, timeStamp: 40 });
        feedPoint(hammer, 'move', 70, 10, { target: el, timeStamp: 50 });
        expect(seq).toContain('pinchstart');
        expect(seq).toContain('panstart');
        expect(seq).toContain('pinchend');
        expect(seq).not.toContain('exclusivestart');
        hammer.destroy();

        // 3. Manager.add does not insert duplicate instances after event rename
        const pA = new Pan({ event: 'pan1' });
        const pB = new Pan({ event: 'pan2' });
        hammer = new Manager(el, { recognizers: [pA, pB] });
        pB.set({ event: 'pan1' });
        hammer.add(pB);
        expect(hammer.recognizers).toEqual([pB]);
        hammer.destroy();

        // 4. Re-entrant off() during multi-listener emit prevents removed listener from running
        hammer = new Manager(el, { recognizers: [new Tap()] });
        const seen: string[] = [];
        const listener2 = () => seen.push('second');
        hammer.on('tap', () => {
            seen.push('first');
            hammer!.off('tap', listener2);
        });
        hammer.on('tap', listener2);
        dispatchTap(el, 20, 20);
        expect(seen).toEqual(['first']);
        hammer.destroy();

        // 5. Disabling Manager restores touch-action and re-enabling reapplies it
        el.style.touchAction = 'auto';
        hammer = new Manager(el, { recognizers: [new Pan({ direction: 'all' })] });
        expect(el.style.touchAction).toBe('none');
        hammer.set({ enable: false });
        expect(el.style.touchAction).toBe('auto');
        hammer.set({ enable: true });
        expect(el.style.touchAction).toBe('none');
        hammer.destroy();

        // 6. Default Hammer preset orders doubletap before tap so tap.requireFailure('doubletap') works cleanly
        hammer = new Hammer(el);
        hammer.get('tap')!.requireFailure('doubletap');
        const presetTaps = recordEvents(hammer, 'tap doubletap');
        feedPoint(hammer, 'start', 20, 20, { target: el, timeStamp: 10 });
        feedPoint(hammer, 'end', 20, 20, { target: el, timeStamp: 20 });
        feedPoint(hammer, 'start', 20, 20, { target: el, timeStamp: 40 });
        feedPoint(hammer, 'end', 20, 20, { target: el, timeStamp: 50 });
        expect(vi.getTimerCount()).toBe(0);
        vi.advanceTimersByTime(400);
        expect(presetTaps).toEqual(['doubletap']);
        hammer.destroy();

        // 7. Subsequent moves/ends on a force-stopped session emit nothing and reset cleanly on next start
        const stoppedPan = new Pan({ threshold: 5 });
        hammer = new Manager(el, { recognizers: [stoppedPan] });
        const stoppedEvents = recordEvents(hammer, 'panstart panmove panend');
        feedPoint(hammer, 'start', 10, 10, { target: el, timeStamp: 10 });
        feedPoint(hammer, 'move', 30, 10, { target: el, timeStamp: 20 });
        hammer.stop(true);
        expect(stoppedPan.state).toBe('possible');
        feedPoint(hammer, 'move', 60, 10, { target: el, timeStamp: 30 });
        feedPoint(hammer, 'end', 60, 10, { target: el, timeStamp: 40 });
        expect(stoppedEvents).toEqual(['panstart']);
        expect(stoppedPan.state).toBe('possible');
    });

    it('freezes static defaults and public views, defensively copies caller options, and validates boundaries', () => {
        // 1. All built-in static defaults are frozen
        for (const ctor of [Recognizer, SimpleRecognizer, Pan, Pinch, Press, Rotate, Swipe, Tap]) {
            expect(Object.isFrozen(ctor.defaults)).toBe(true);
        }

        // 2. Defensively shallow-copies and freezes pointerTypes and cssProps
        const callerPointerTypes: Array<'touch' | 'mouse'> = ['touch'];
        const callerCssProps: CssProps = { userSelect: 'all' };
        hammer = new Manager(el, {
            recognizers: [new Tap()],
            pointerTypes: callerPointerTypes,
            cssProps: callerCssProps,
        });
        callerPointerTypes.push('mouse');
        callerCssProps.userSelect = 'text';
        expect(hammer.options.pointerTypes).toEqual(['touch']);
        expect(Object.isFrozen(hammer.options.pointerTypes)).toBe(true);
        expect(hammer.options.cssProps).toEqual({ userSelect: 'all' });
        expect(Object.isFrozen(hammer.options.cssProps)).toBe(true);
        expect(Object.isFrozen(hammer.recognizers)).toBe(true);

        // Manager.set() also copies/freezes pointerTypes & cssProps and strips runtime `recognizers`
        const nextTypes: Array<'pen' | 'touch'> = ['pen'];
        hammer.set({
            pointerTypes: nextTypes,
            cssProps: { userSelect: 'none' },
            recognizers: [new Pan()],
        } as unknown as Omit<ManagerOptions, 'recognizers'> & { recognizers?: never });
        nextTypes.push('touch');
        expect(hammer.options.pointerTypes).toEqual(['pen']);
        expect('recognizers' in hammer.options).toBe(false);
        expect(hammer.recognizers).toHaveLength(1);
        hammer.destroy();

        // 3. Constructor boundary validations fail fast without side effects on element
        const origTouchAction = el.style.touchAction;
        expect(() => new Manager(null as unknown as EventTarget)).toThrow(TypeError);
        expect(() => new Manager({} as unknown as EventTarget)).toThrow(TypeError);
        expect(() => new Manager(el, { inputTarget: {} as unknown as EventTarget })).toThrow(TypeError);
        expect(() => new Manager(el, { recognizers: [{} as unknown as Recognizer] })).toThrow(TypeError);
        expect(() => new Manager(el, { recognizers: 'bad' as unknown as Recognizer[] })).toThrow(TypeError);
        expect(el.style.touchAction).toBe(origTouchAction);

        // 4. Runtime method boundary validations: set({ inputTarget }), add(), on(), get(''), emit('')
        const silent = new Press({ event: '', time: 0 });
        hammer = new Manager(el, { domEvents: true, recognizers: [silent] });
        expect(() => hammer!.set({ inputTarget: {} as unknown as EventTarget })).toThrow(TypeError);
        expect(hammer.options.inputTarget).toBeNull();

        const validPan = new Pan();
        expect(() => hammer!.add(validPan, {} as unknown as Recognizer)).toThrow(TypeError);
        expect(validPan.manager).toBeNull();
        expect(hammer.recognizers).toEqual([silent]);
        expect(() => hammer!.add([new Pan()] as unknown as Recognizer)).toThrow(TypeError);

        expect(() => hammer!.on('tap', null as unknown as () => void)).toThrow(TypeError);
        expect(hammer.get('')).toBeNull();

        let emptyDomFired = false;
        const onEmpty = () => {
            emptyDomFired = true;
        };
        el.addEventListener('', onEmpty);
        try {
            hammer.emit('', createRecognizerEvent('', createInputData({ target: el })));
            expect(emptyDomFired).toBe(false);
        } finally {
            el.removeEventListener('', onEmpty);
        }
    });
});
