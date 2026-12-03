import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Hammer } from '../../../src/hammer.ts';
import { Manager } from '../../../src/manager.ts';
import { defaultPointerFilter, PointerTracker } from '../../../src/pointer_tracker.ts';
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

describe('Input: Common (pointerFilter, lifecycle & inputTarget)', () => {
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

    it('Manager options.pointerFilter gates pointerdown admission (types, buttons, targets) and resets active state mid-gesture', () => {
        let calls: Array<{ phase: string; pointerType: string }> = [];
        manager = new Manager(el, {
            recognizers: [],
            pointerFilter: (ev) => ev.pointerType === 'touch',
        });

        const pe = new PointerTracker(el, (phase, data) => {
            calls.push({ phase, pointerType: data.changedPointers[0]?.pointerType ?? '' });
        }, (ev) => ev.pointerType === 'touch');

        try {
            el.dispatchEvent(createPointerEvent('start', 10, 10, 1, { pointerType: 'mouse' }));
            el.dispatchEvent(createPointerEvent('move', 20, 10, 1, { pointerType: 'mouse' }));
            expect(calls).toHaveLength(0);

            el.dispatchEvent(createPointerEvent('start', 10, 10, 2, { pointerType: 'touch', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('end', 10, 10, 2, { pointerType: 'touch', isPrimary: true }));
            expect(calls).toHaveLength(2);

            calls = [];
            pe.setPointerFilter((ev) => ev.pointerType === 'touch' || ev.pointerType === 'pen');
            el.dispatchEvent(createPointerEvent('start', 10, 10, 3, { pointerType: 'pen', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('end', 10, 10, 3, { pointerType: 'pen', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('start', 10, 10, 4, { pointerType: 'mouse', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('start', 10, 10, 5, { pointerType: '', isPrimary: true }));
            expect(calls).toHaveLength(2);
            expect(calls[0].pointerType).toBe('pen');

            manager.add(new Tap());
            manager.set({ pointerFilter: (ev) => defaultPointerFilter(ev) && ev.pointerType === 'mouse' });
            const taps = recordEvents(manager, 'tap');
            el.dispatchEvent(createPointerEvent('start', 10, 10, 5, { pointerType: 'touch', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('end', 10, 10, 5, { pointerType: 'touch', isPrimary: true }));
            expect(taps).toHaveLength(0);

            // Restoring defaultPointerFilter accepts touch + primary mouse/pen again
            manager.set({ pointerFilter: defaultPointerFilter });
            expect(manager.options.pointerFilter).toBe(defaultPointerFilter);
            el.dispatchEvent(createPointerEvent('start', 10, 10, 6, { pointerType: 'touch', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('end', 10, 10, 6, { pointerType: 'touch', isPrimary: true }));
            expect(taps).toHaveLength(1);
        } finally {
            pe.destroy();
        }

        // Changing pointerFilter mid-gesture stops and resets the active session cleanly
        manager.destroy();
        let penTaps = 0;
        manager = new Manager(el, {
            recognizers: [new Tap(), new Pan({ threshold: 5 })],
        });
        expect(manager.options.pointerFilter).toBe(defaultPointerFilter);
        manager.on('tap', (ev) => {
            if (ev.pointers[0]?.pointerType === 'pen') {
                penTaps++;
            }
        });
        const panEvents = recordEvents(manager, 'panstart panmove panend');

        el.dispatchEvent(createPointerEvent('start', 10, 10, 1, { pointerType: 'touch', isPrimary: true }));
        el.dispatchEvent(createPointerEvent('move', 30, 10, 1, { pointerType: 'touch', isPrimary: true }));
        expect(panEvents).toEqual(['panstart']);

        manager.set({ pointerFilter: (ev) => ev.pointerType === 'pen' && ev.button === 0 });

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
            expect(frameA.added).toHaveLength(6);
            expect(frameA.removed).toHaveLength(0);

            frameA.target.dispatchEvent(createPointerEvent('end', 10, 10, 1, { isPrimary: true }));
            expect(frameA.removed).toHaveLength(6);

            // Active pointer during set({ inputTarget }) detaches frameA listeners and binds frameB on next pointerdown
            frameA.target.dispatchEvent(createPointerEvent('start', 10, 10, 2, { isPrimary: true }));
            expect(frameA.added).toHaveLength(12);
            manager.set({ inputTarget: frameB.target });
            expect(frameA.removed).toHaveLength(12);
            expect(frameB.added).toHaveLength(0);

            frameB.target.dispatchEvent(createPointerEvent('start', 10, 10, 3, { isPrimary: true }));
            expect(frameB.added).toHaveLength(6);

            manager.destroy();
            manager = null;
            expect(frameB.removed).toHaveLength(6);
        } finally {
            frameA.iframe.remove();
            frameB.iframe.remove();
        }
    });

    it('soak test: 1,000 Hammer create/gesture/destroy cycles leak zero DOM listeners and restore inline styles', () => {
        const frame = makeIframeTarget();
        const doc = frame.iframe.contentDocument!;
        let docAdded = 0;
        let docRemoved = 0;
        const origDocAdd = doc.addEventListener.bind(doc);
        const origDocRemove = doc.removeEventListener.bind(doc);
        doc.addEventListener = ((type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) => {
            docAdded++;
            origDocAdd(type, fn, opts);
        }) as typeof doc.addEventListener;
        doc.removeEventListener = ((type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) => {
            docRemoved++;
            origDocRemove(type, fn, opts);
        }) as typeof doc.removeEventListener;

        let elAdded = 0;
        let elRemoved = 0;
        const origElAdd = frame.target.addEventListener.bind(frame.target);
        const origElRemove = frame.target.removeEventListener.bind(frame.target);
        frame.target.addEventListener = ((type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) => {
            elAdded++;
            origElAdd(type, fn, opts);
        }) as typeof frame.target.addEventListener;
        frame.target.removeEventListener = ((type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) => {
            elRemoved++;
            origElRemove(type, fn, opts);
        }) as typeof frame.target.removeEventListener;

        try {
            frame.target.style.touchAction = 'auto';
            frame.target.style.userSelect = 'text';
            let panEnds = 0;
            let taps = 0;

            for (let i = 0; i < 1000; i++) {
                const mc = new Hammer(frame.target);
                mc.on('panend', () => panEnds++);
                mc.on('tap', () => taps++);

                const pid = i + 1;
                if (i % 3 === 0) {
                    // Complete tap
                    frame.target.dispatchEvent(createPointerEvent('start', 40, 40, pid, { isPrimary: true }));
                    frame.target.dispatchEvent(createPointerEvent('end', 40, 40, pid, { isPrimary: true }));
                } else if (i % 3 === 1) {
                    // Horizontal pan
                    frame.target.dispatchEvent(createPointerEvent('start', 20, 40, pid, { isPrimary: true }));
                    frame.target.dispatchEvent(createPointerEvent('move', 60, 40, pid, { isPrimary: true }));
                    frame.target.dispatchEvent(createPointerEvent('end', 100, 40, pid, { isPrimary: true }));
                } else {
                    // Destroy mid-gesture while window/document listeners are actively bound
                    frame.target.dispatchEvent(createPointerEvent('start', 30, 40, pid, { isPrimary: true }));
                }
                mc.destroy();
            }

            expect(taps).toBe(334);
            expect(panEnds).toBe(333);
            expect(elAdded).toBe(1000);
            expect(elRemoved).toBe(elAdded);
            expect(frame.added.length).toBe(6000);
            expect(frame.removed.length).toBe(frame.added.length);
            expect(docAdded).toBe(1000);
            expect(docRemoved).toBe(docAdded);
            expect(frame.target.style.touchAction).toBe('auto');
            expect(frame.target.style.userSelect).toBe('text');
        } finally {
            frame.iframe.remove();
        }
    });
});
