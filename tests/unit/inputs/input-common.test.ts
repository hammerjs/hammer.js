import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { INPUT_TYPE_PEN } from '../../../src/constants.ts';
import { Hammer } from '../../../src/hammer.ts';
import { Input, isAllowedPointerType } from '../../../src/input.ts';
import { Manager } from '../../../src/manager.ts';
import { PanRecognizer } from '../../../src/recognizers/pan.ts';
import { TapRecognizer } from '../../../src/recognizers/tap.ts';
import type { PointerType } from '../../../src/types.ts';
import { cleanupHitAreas, createHitArea, createPointerEvent, recordEvents } from '../../helpers/dom.ts';

function makeIframeTarget() {
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    const win = iframe.contentWindow!;
    const doc = iframe.contentDocument!;
    const target = doc.createElement('div');
    doc.body.appendChild(target);

    const added: string[] = [];
    const removed: string[] = [];
    const origAdd = win.addEventListener.bind(win);
    const origRemove = win.removeEventListener.bind(win);
    win.addEventListener = ((type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) => {
        added.push(type);
        origAdd(type, fn, opts);
    }) as typeof win.addEventListener;
    win.removeEventListener = ((type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) => {
        removed.push(type);
        origRemove(type, fn, opts);
    }) as typeof win.removeEventListener;

    return { iframe, target, added, removed };
}

describe('Input: Common (pointerTypes, lifecycle & inputTarget)', () => {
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

    it('default Hammer(el) instantiates Input', () => {
        manager = new Hammer(el);
        expect(manager.input).toBeInstanceOf(Input);
    });

    it('Input domHandler ignores events after destroy and resets Input store on set({inputTarget})', () => {
        const newTarget = createHitArea();

        manager = new Manager(el, {
            domEvents: true,
            recognizers: [[TapRecognizer]],
        });
        const domHandler = manager.input!.domHandler;
        domHandler(createPointerEvent('start', 10, 10, 1));
        manager.destroy();
        expect(() => domHandler(createPointerEvent('end', 10, 10, 1))).not.toThrow();

        manager = new Manager(el, { recognizers: [] });
        manager.input!.handler(createPointerEvent('start', 10, 10, 1));
        expect(manager.input!.store).toHaveLength(1);
        manager.set({ inputTarget: newTarget });
        expect(manager.input!.store).toHaveLength(0);
    });

    it('Input binds to options.inputTarget and rebinds on Manager.set({inputTarget})', () => {
        let pointerId = 1;
        const targetA = createHitArea();
        const targetB = createHitArea();
        let tapCount = 0;

        const tap = (target: EventTarget) => {
            const id = pointerId++;
            target.dispatchEvent(createPointerEvent('start', 40, 40, id));
            target.dispatchEvent(createPointerEvent('end', 40, 40, id));
        };

        manager = new Manager(el, {
            inputTarget: targetA,
            recognizers: [[TapRecognizer]],
        });
        manager.on('tap', () => {
            tapCount++;
        });

        tap(el);
        expect(tapCount).toBe(0);
        tap(targetA);
        expect(tapCount).toBe(1);

        manager.set({ inputTarget: targetB });
        tap(targetA);
        expect(tapCount).toBe(1);
        tap(targetB);
        expect(tapCount).toBe(2);
    });

    it('Manager options.pointerTypes filters disallowed pointer types and resets active state mid-gesture', () => {
        let calls: Array<{ type: number; pointerType: PointerType }> = [];
        manager = new Manager(el, {
            recognizers: [],
            pointerTypes: ['touch'],
        });

        const pe = new Input(manager, (_mgr, type, data) => {
            calls.push({ type, pointerType: data.pointerType });
        });

        try {
            pe.handler({ type: 'pointerdown', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: 10, clientY: 10 } as unknown as PointerEvent);
            pe.handler({ type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: 20, clientY: 10 } as unknown as PointerEvent);
            expect(calls).toHaveLength(0);
            expect(pe.store).toHaveLength(0);

            pe.handler({ type: 'pointerdown', pointerId: 2, pointerType: 'touch', button: 0, buttons: 1, clientX: 10, clientY: 10 } as unknown as PointerEvent);
            pe.handler({ type: 'pointerup', pointerId: 2, pointerType: 'touch', button: 0, buttons: 0, clientX: 10, clientY: 10 } as unknown as PointerEvent);
            expect(calls).toHaveLength(2);

            calls = [];
            manager.set({ pointerTypes: ['touch', 'pen'] });
            pe.handler({ type: 'pointerdown', pointerId: 3, pointerType: 'pen', button: 0, buttons: 1, clientX: 10, clientY: 10 } as unknown as PointerEvent);
            pe.handler({ type: 'pointerup', pointerId: 3, pointerType: 'pen', button: 0, buttons: 0, clientX: 10, clientY: 10 } as unknown as PointerEvent);
            pe.handler({ type: 'pointerdown', pointerId: 4, pointerType: 'mouse', button: 0, buttons: 1, clientX: 10, clientY: 10 } as unknown as PointerEvent);
            expect(calls).toHaveLength(2);
            expect(calls[0].pointerType).toBe(INPUT_TYPE_PEN);

            expect(isAllowedPointerType(manager, '')).toBe(false);
            manager.set({ pointerTypes: 'touch' as unknown as PointerType[] });
            expect(isAllowedPointerType(manager, 'touch')).toBe(false);
            expect(isAllowedPointerType(manager, 't')).toBe(false);
            manager.set({ pointerTypes: ['touch'] });
            expect(isAllowedPointerType(manager, 'touch')).toBe(true);

            manager.set({ pointerTypes: ['mouse'] });
            const inputEvents: PointerType[] = [];
            manager.on('hammer.input', (ev) => {
                inputEvents.push(ev.pointerType);
            });
            manager.input!.handler(createPointerEvent('start', 10, 10, 5, { pointerType: 'touch' }));
            expect(inputEvents).toHaveLength(0);
        } finally {
            pe.destroy();
        }

        manager.destroy();
        let penTaps = 0;
        manager = new Manager(el, {
            recognizers: [[TapRecognizer], [PanRecognizer, { threshold: 5 }]],
        });
        manager.on('tap', (ev) => {
            if (ev.pointerType === 'pen') {
                penTaps++;
            }
        });
        const panEvents = recordEvents(manager, 'panstart panmove panend');

        manager.input!.handler({ type: 'pointerdown', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: 10, clientY: 10, target: el } as unknown as PointerEvent);
        manager.input!.handler({ type: 'pointermove', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: 30, clientY: 10, target: el } as unknown as PointerEvent);
        expect(manager.input!.store).toHaveLength(1);

        manager.set({ pointerTypes: ['pen'] });
        expect(manager.input!.store).toHaveLength(0);

        manager.input!.handler({ type: 'pointerup', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 0, clientX: 30, clientY: 10, target: el } as unknown as PointerEvent);
        expect(manager.input!.store).toHaveLength(0);

        manager.input!.handler({ type: 'pointerdown', pointerId: 2, pointerType: 'pen', isPrimary: true, button: 0, buttons: 1, clientX: 50, clientY: 50, target: el } as unknown as PointerEvent);
        manager.input!.handler({ type: 'pointerup', pointerId: 2, pointerType: 'pen', isPrimary: true, button: 0, buttons: 0, clientX: 50, clientY: 50, target: el } as unknown as PointerEvent);
        expect(penTaps).toBe(1);
        expect(panEvents).toEqual(['panstart']);
    });

    it('Input binds window listeners lazily only while pointers are active, rebinds on set({inputTarget}), and unbinds on end/destroy', () => {
        const frameA = makeIframeTarget();
        const frameB = makeIframeTarget();
        try {
            manager = new Manager(el, {
                inputTarget: frameA.target,
                recognizers: [],
            });

            // Idle: zero window listeners attached before any pointerdown
            expect(frameA.added).toHaveLength(0);

            // Pointer down attaches window listeners lazily; pointer up detaches them
            manager.input!.handler(createPointerEvent('start', 10, 10, 1));
            expect(frameA.added).toHaveLength(4);
            expect(frameA.removed).toHaveLength(0);

            manager.input!.handler(createPointerEvent('end', 10, 10, 1));
            expect(frameA.removed).toHaveLength(4);

            // Active pointer during set({ inputTarget }) detaches frameA listeners and binds frameB on next pointerdown
            manager.input!.handler(createPointerEvent('start', 10, 10, 2));
            expect(frameA.added).toHaveLength(8);
            manager.set({ inputTarget: frameB.target });
            expect(frameA.removed).toHaveLength(8);
            expect(frameB.added).toHaveLength(0);

            manager.input!.handler(createPointerEvent('start', 10, 10, 3));
            expect(frameB.added).toHaveLength(4);

            manager.destroy();
            manager = null;
            expect(frameB.removed).toHaveLength(4);
        } finally {
            frameA.iframe.remove();
            frameB.iframe.remove();
        }
    });
});
