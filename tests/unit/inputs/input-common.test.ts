import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Hammer } from '../../../src/hammer.ts';
import { Manager } from '../../../src/manager.ts';
import { PointerTracker } from '../../../src/pointer_tracker.ts';
import type { PointerType } from '../../../src/pointer_tracker.ts';
import { Pan } from '../../../src/recognizers/pan.ts';
import { Tap } from '../../../src/recognizers/tap.ts';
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

    it('default Hammer(el) recognizes real PointerEvents', () => {
        manager = new Hammer(el);
        const taps = recordEvents(manager, 'tap');
        el.dispatchEvent(createPointerEvent('start', 10, 10, 1));
        el.dispatchEvent(createPointerEvent('end', 10, 10, 1));
        expect(taps).toEqual(['tap']);
    });

    it('Manager ignores events after destroy and clears active pointers on set({inputTarget})', () => {
        const newTarget = createHitArea();

        manager = new Manager(el, {
            domEvents: true,
            recognizers: [new Tap()],
        });
        const taps = recordEvents(manager, 'tap');
        el.dispatchEvent(createPointerEvent('start', 10, 10, 1));
        manager.destroy();
        expect(() => el.dispatchEvent(createPointerEvent('end', 10, 10, 1))).not.toThrow();
        expect(() => el.dispatchEvent(createPointerEvent('start', 20, 20, 2))).not.toThrow();
        expect(taps).toEqual([]);

        manager = new Manager(el, { recognizers: [new Tap()] });
        const reboundTaps = recordEvents(manager, 'tap');
        el.dispatchEvent(createPointerEvent('start', 10, 10, 1));
        manager.set({ inputTarget: newTarget });
        // Lifting the pre-rebind pointer must not trigger a ghost tap
        el.dispatchEvent(createPointerEvent('end', 10, 10, 1));
        expect(reboundTaps).toEqual([]);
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
            recognizers: [new Tap()],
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
        let calls: Array<{ phase: string; pointerType: PointerType }> = [];
        manager = new Manager(el, {
            recognizers: [],
            pointerTypes: ['touch'],
        });

        const pe = new PointerTracker(el, (phase, data) => {
            calls.push({ phase, pointerType: data.changedPointers[0]?.pointerType ?? '' });
        }, ['touch']);

        try {
            el.dispatchEvent(createPointerEvent('start', 10, 10, 1, { pointerType: 'mouse' }));
            el.dispatchEvent(createPointerEvent('move', 20, 10, 1, { pointerType: 'mouse' }));
            expect(calls).toHaveLength(0);

            el.dispatchEvent(createPointerEvent('start', 10, 10, 2, { pointerType: 'touch', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('end', 10, 10, 2, { pointerType: 'touch', isPrimary: true }));
            expect(calls).toHaveLength(2);

            calls = [];
            pe.setPointerTypes(['touch', 'pen']);
            el.dispatchEvent(createPointerEvent('start', 10, 10, 3, { pointerType: 'pen', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('end', 10, 10, 3, { pointerType: 'pen', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('start', 10, 10, 4, { pointerType: 'mouse', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('start', 10, 10, 5, { pointerType: '', isPrimary: true }));
            expect(calls).toHaveLength(2);
            expect(calls[0].pointerType).toBe('pen');

            manager.add(new Tap());
            manager.set({ pointerTypes: ['mouse'] });
            const taps = recordEvents(manager, 'tap');
            el.dispatchEvent(createPointerEvent('start', 10, 10, 5, { pointerType: 'touch', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('end', 10, 10, 5, { pointerType: 'touch', isPrimary: true }));
            expect(taps).toHaveLength(0);
        } finally {
            pe.destroy();
        }

        manager.destroy();
        let penTaps = 0;
        manager = new Manager(el, {
            recognizers: [new Tap(), new Pan({ threshold: 5 })],
        });
        manager.on('tap', (ev) => {
            if (ev.pointers[0]?.pointerType === 'pen') {
                penTaps++;
            }
        });
        const panEvents = recordEvents(manager, 'panstart panmove panend');

        el.dispatchEvent(createPointerEvent('start', 10, 10, 1, { pointerType: 'touch', isPrimary: true }));
        el.dispatchEvent(createPointerEvent('move', 30, 10, 1, { pointerType: 'touch', isPrimary: true }));
        expect(panEvents).toEqual(['panstart']);

        manager.set({ pointerTypes: ['pen'] });

        el.dispatchEvent(createPointerEvent('end', 30, 10, 1, { pointerType: 'touch', isPrimary: true }));
        expect(panEvents).toEqual(['panstart']);

        el.dispatchEvent(createPointerEvent('start', 50, 50, 2, { pointerType: 'pen', isPrimary: true }));
        el.dispatchEvent(createPointerEvent('end', 50, 50, 2, { pointerType: 'pen', isPrimary: true }));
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
            frameA.target.dispatchEvent(createPointerEvent('start', 10, 10, 1, { isPrimary: true }));
            expect(frameA.added).toHaveLength(4);
            expect(frameA.removed).toHaveLength(0);

            frameA.target.dispatchEvent(createPointerEvent('end', 10, 10, 1, { isPrimary: true }));
            expect(frameA.removed).toHaveLength(4);

            // Active pointer during set({ inputTarget }) detaches frameA listeners and binds frameB on next pointerdown
            frameA.target.dispatchEvent(createPointerEvent('start', 10, 10, 2, { isPrimary: true }));
            expect(frameA.added).toHaveLength(8);
            manager.set({ inputTarget: frameB.target });
            expect(frameA.removed).toHaveLength(8);
            expect(frameB.added).toHaveLength(0);

            frameB.target.dispatchEvent(createPointerEvent('start', 10, 10, 3, { isPrimary: true }));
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
