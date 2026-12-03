import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hammer } from '../../../src/hammer.ts';
import { Manager } from '../../../src/manager.ts';
import { PointerTracker } from '../../../src/pointer_tracker.ts';
import { Pan } from '../../../src/recognizers/pan.ts';
import { Press } from '../../../src/recognizers/press.ts';
import { Tap } from '../../../src/recognizers/tap.ts';
import { cleanupHitAreas, createHitArea, createPointerEvent } from '../../helpers/dom.ts';

function preventDrag(e: Event): void {
    e.preventDefault();
}

function dispatchPtr(
    target: EventTarget,
    type: string,
    id: number,
    x: number,
    y: number,
    extra?: PointerEventInit & { timeStamp?: number },
): void {
    const { timeStamp, ...init } = extra ?? {};
    const ev = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        pointerId: id,
        pointerType: 'touch',
        isPrimary: id <= 1,
        button: 0,
        buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
        clientX: x,
        clientY: y,
        ...init,
    });
    if (timeStamp !== undefined) {
        Object.defineProperty(ev, 'timeStamp', { value: timeStamp, configurable: true });
    }
    target.dispatchEvent(ev);
}

describe('PointerTracker: lifecycle & edge cases', () => {
    let el: HTMLDivElement;
    let manager: Manager | null = null;
    let input: PointerTracker | null = null;

    beforeEach(() => {
        el = createHitArea();
        manager = null;
        input = null;
    });

    afterEach(() => {
        vi.useRealTimers();
        if (input) {
            input.destroy();
            input = null;
        }
        if (manager) {
            manager.destroy();
            manager = null;
        }
        cleanupHitAreas();
    });

    it('handles lifecycle, multi-pointer, cancel, secondary buttons, and unmapped events', () => {
        let calls: Array<{ type: string; pointerType: string; pointerCount: number; changedId?: number; firstX: number }> = [];
        input = new PointerTracker(el, (type, data) => {
            calls.push({
                type,
                pointerType: data.changedPointers[0]?.pointerType ?? '',
                pointerCount: data.pointers.length,
                changedId: data.changedPointers[0]?.pointerId,
                firstX: data.pointers[0]?.clientX ?? -1,
            });
        });

        dispatchPtr(window, 'pointermove', 1, 10, 10, { pointerType: 'mouse', buttons: 0 });
        dispatchPtr(el, 'pointerdown', 1, 10, 10, { pointerType: 'mouse', button: 2, buttons: 2 });
        expect(calls).toHaveLength(0);

        dispatchPtr(el, 'pointerdown', 1, 10, 20, { pointerType: 'mouse', buttons: 1 });
        dispatchPtr(el, 'pointerdown', 1, 10, 20, { pointerType: 'mouse', button: 2, buttons: 3 });
        expect(calls).toHaveLength(1);

        dispatchPtr(el, 'pointerover', 1, 99, 99, { pointerType: 'mouse' });
        el.dispatchEvent(new Event('pointerdownms', { bubbles: true }));
        el.dispatchEvent(new Event('toString', { bubbles: true }));
        expect(calls).toHaveLength(1);
        expect(calls[0].firstX).toBe(10);

        dispatchPtr(el, 'pointermove', 1, 25, 25, { pointerType: 'mouse' });
        dispatchPtr(el, 'pointerup', 1, 25, 25, { pointerType: 'mouse' });
        expect(calls.map((c) => c.type)).toEqual(['start', 'move', 'end']);

        // Subsequent move after end is ignored (no active pointers)
        dispatchPtr(window, 'pointermove', 1, 35, 35, { pointerType: 'mouse' });
        expect(calls).toHaveLength(3);

        calls = [];
        dispatchPtr(el, 'pointerdown', 10, 10, 10, { pointerType: 'touch', button: -1, isPrimary: true });
        dispatchPtr(el, 'pointerdown', 11, 50, 50, { pointerType: 'pen', isPrimary: true });
        expect(calls[0]).toMatchObject({ pointerType: 'touch', pointerCount: 1 });
        expect(calls[1]).toMatchObject({ pointerType: 'pen', pointerCount: 2 });

        dispatchPtr(el, 'pointercancel', 10, 10, 10, { pointerType: 'touch' });
        expect(calls[2]).toMatchObject({ type: 'cancel', pointerCount: 2 });

        dispatchPtr(el, 'pointercancel', 11, 50, 50, { pointerType: 'pen' });
        expect(calls[3]).toMatchObject({ type: 'cancel', pointerCount: 1 });

        calls = [];
        dispatchPtr(window, 'pointerup', 99, 0, 0);
        el.dispatchEvent(new Event('MSPointerDown', { bubbles: true }));
        expect(calls).toHaveLength(0);
    });

    it('ends stuck mouse, hovering pen, chorded mouse, and chorded pen on lost primary button, and clears state on destroy', () => {
        let calls: string[] = [];
        input = new PointerTracker(el, (type) => {
            calls.push(type);
        });

        // 1. Stuck mouse (buttons === 0)
        dispatchPtr(el, 'pointerdown', 1, 10, 10, { pointerType: 'mouse', buttons: 1 });
        dispatchPtr(el, 'pointermove', 1, 25, 10, { pointerType: 'mouse', buttons: 1 });
        dispatchPtr(el, 'pointermove', 1, 40, 10, { pointerType: 'mouse', buttons: 0 });
        dispatchPtr(el, 'pointermove', 1, 60, 10, { pointerType: 'mouse', buttons: 0 });
        expect(calls).toEqual(['start', 'move', 'end']);

        // 2. Hovering pen (buttons === 0)
        calls = [];
        dispatchPtr(el, 'pointerdown', 2, 10, 10, { pointerType: 'pen', buttons: 1, isPrimary: true });
        dispatchPtr(el, 'pointermove', 2, 25, 10, { pointerType: 'pen', buttons: 1, isPrimary: true });
        dispatchPtr(el, 'pointermove', 2, 40, 10, { pointerType: 'pen', buttons: 0, isPrimary: true });
        dispatchPtr(el, 'pointermove', 2, 55, 10, { pointerType: 'pen', buttons: 0, isPrimary: true });
        expect(calls).toEqual(['start', 'move', 'end']);

        // 3. Chorded mouse buttons (1 -> 3 -> 2)
        calls = [];
        dispatchPtr(el, 'pointerdown', 3, 10, 10, { pointerType: 'mouse', buttons: 1, isPrimary: true });
        dispatchPtr(el, 'pointermove', 3, 25, 10, { pointerType: 'mouse', buttons: 3, isPrimary: true });
        dispatchPtr(el, 'pointermove', 3, 40, 10, { pointerType: 'mouse', buttons: 2, isPrimary: true });
        dispatchPtr(el, 'pointermove', 3, 55, 10, { pointerType: 'mouse', buttons: 2, isPrimary: true });
        expect(calls).toEqual(['start', 'move', 'end']);

        // 3b. Chorded pen buttons (1 -> 3 -> 2)
        calls = [];
        dispatchPtr(el, 'pointerdown', 30, 10, 10, { pointerType: 'pen', buttons: 1, isPrimary: true });
        dispatchPtr(el, 'pointermove', 30, 20, 10, { pointerType: 'pen', buttons: 3, isPrimary: true });
        dispatchPtr(el, 'pointermove', 30, 30, 10, { pointerType: 'pen', buttons: 2, isPrimary: true });
        dispatchPtr(el, 'pointermove', 30, 40, 10, { pointerType: 'pen', buttons: 2, isPrimary: true });
        expect(calls).toEqual(['start', 'move', 'end']);

        // 4. destroy() clears active pointers and stops delivery
        calls = [];
        dispatchPtr(el, 'pointerdown', 4, 15, 15, { isPrimary: true });
        expect(calls).toEqual(['start']);
        input.destroy();
        dispatchPtr(el, 'pointerup', 4, 15, 15, { isPrimary: true });
        dispatchPtr(el, 'pointerdown', 5, 15, 15, { isPrimary: true });
        expect(calls).toEqual(['start']);
    });

    it('snapshots pointers and cleans active pointer state even when a listener throws', () => {
        manager = new Hammer(el);
        let capturedPointers: readonly PointerEvent[] | null = null;
        let shouldThrow = false;
        let tapCount = 0;
        const errors: string[] = [];
        const onError = (ev: ErrorEvent) => {
            if (ev.error instanceof Error && ev.error.message === 'listener failure') {
                errors.push(ev.error.message);
                ev.preventDefault();
            }
        };
        window.addEventListener('error', onError);

        try {
            manager.on('tap', (ev) => {
                capturedPointers = ev.pointers;
                tapCount++;
                if (shouldThrow) {
                    throw new Error('listener failure');
                }
            });

            el.dispatchEvent(createPointerEvent('start', 50, 50, 1, { pointerType: 'mouse', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('end', 50, 50, 1, { pointerType: 'mouse', isPrimary: true }));
            expect(capturedPointers).toHaveLength(1);

            shouldThrow = true;
            el.dispatchEvent(createPointerEvent('start', 50, 50, 2, { pointerType: 'mouse', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('end', 50, 50, 2, { pointerType: 'mouse', isPrimary: true }));
            expect(errors).toEqual(['listener failure']);

            shouldThrow = false;
            el.dispatchEvent(createPointerEvent('start', 50, 50, 3, { pointerType: 'mouse', isPrimary: true }));
            el.dispatchEvent(createPointerEvent('end', 50, 50, 3, { pointerType: 'mouse', isPrimary: true }));
            expect(tapCount).toBe(3);
            expect(capturedPointers).toHaveLength(1);
        } finally {
            window.removeEventListener('error', onError);
        }
    });

    it('prunes leaked pointers on primary pointerdown and cancels on blur', () => {
        let calls: Array<{ type: string; pointerType: string; pointerIds: number[]; changedLen: number; x: number; timeStamp: number }> = [];
        input = new PointerTracker(el, (type, data) => {
            calls.push({
                type,
                pointerType: data.changedPointers[0]?.pointerType ?? '',
                pointerIds: data.pointers.map((p) => p.pointerId),
                changedLen: data.changedPointers.length,
                x: data.pointers[0].clientX,
                timeStamp: data.timeStamp,
            });
        }, (ev) => (ev.pointerType === 'touch' || ev.pointerType === 'pen') && (ev.pointerType === 'touch' || ev.button === 0));

        dispatchPtr(el, 'pointerdown', 10, 10, 10, { isPrimary: true });
        dispatchPtr(el, 'pointerdown', 11, 30, 30, { isPrimary: false });
        dispatchPtr(el, 'pointerup', 10, 10, 10, { isPrimary: true });
        dispatchPtr(el, 'pointerdown', 20, 50, 50, { pointerType: 'pen', isPrimary: true });
        expect(calls[calls.length - 1].pointerIds).toEqual([11, 20]);

        calls = [];
        dispatchPtr(el, 'pointerdown', 12, 70, 70, { isPrimary: true, timeStamp: 1234.5 });
        expect(calls).toHaveLength(2);
        expect(calls[0]).toMatchObject({ type: 'cancel', pointerIds: [11, 20], changedLen: 1, timeStamp: 1234.5 });
        expect(calls[1]).toMatchObject({ type: 'start', pointerIds: [20, 12], changedLen: 1, timeStamp: 1234.5 });

        dispatchPtr(el, 'pointerdown', 13, 90, 90, { isPrimary: false });
        expect(calls[2].pointerIds).toEqual([20, 12, 13]);

        calls = [];
        window.dispatchEvent(new FocusEvent('blur'));
        expect(calls).toHaveLength(1);
        expect(calls[0]).toMatchObject({ type: 'cancel', pointerIds: [20, 12, 13], changedLen: 3, x: 50 });
        expect(calls[0].timeStamp).toBeGreaterThan(0);

        calls = [];
        window.dispatchEvent(new FocusEvent('blur'));
        expect(calls).toHaveLength(0);
    });

    it('blur cancels active Pan and pending Press without NaN coordinates, and fresh primary pointerdown resets leaked Pan', () => {
        vi.useFakeTimers();

        let events: Array<{ type: string; phase: string; x: number; y: number }> = [];
        let pressCount = 0;
        manager = new Manager(el, {
            recognizers: [
                new Pan({ threshold: 5 }),
                new Press({ time: 30 }),
                new Tap(),
            ],
        });
        for (const name of ['panstart', 'panmove', 'panend', 'pancancel', 'tap'] as const) {
            manager.on(name, (ev) => {
                events.push({ type: ev.type, phase: ev.phase, x: ev.center.x, y: ev.center.y });
            });
        }
        manager.on('press', () => {
            pressCount++;
        });

        dispatchPtr(el, 'pointerdown', 10, 10, 10, { isPrimary: true });
        dispatchPtr(el, 'pointermove', 10, 40, 10, { isPrimary: true });
        expect(events.map((e) => e.type)).toEqual(['panstart']);

        events = [];
        dispatchPtr(el, 'pointerdown', 11, 10, 10, { isPrimary: true });
        dispatchPtr(el, 'pointerup', 11, 10, 10, { isPrimary: true });
        expect(events.map((e) => e.type)).toEqual(['pancancel', 'tap']);

        events = [];
        dispatchPtr(el, 'pointerdown', 1, 10, 20, { isPrimary: true });
        dispatchPtr(el, 'pointermove', 1, 30, 20, { isPrimary: true });
        window.dispatchEvent(new FocusEvent('blur'));

        expect(events).toHaveLength(2);
        expect(events[0].type).toBe('panstart');
        expect(events[1]).toEqual({ type: 'pancancel', phase: 'cancel', x: 30, y: 20 });

        dispatchPtr(el, 'pointerdown', 2, 10, 20, { isPrimary: true });
        window.dispatchEvent(new FocusEvent('blur'));

        vi.advanceTimersByTime(60);
        expect(pressCount).toBe(0);

        // Destroying Manager inside a cancel listener triggered by stale primary purge aborts incoming pointerdown
        manager.destroy();
        const seenEvents: string[] = [];
        manager = new Manager(el, { recognizers: [new Pan({ threshold: 5 }), new Tap()] });
        manager.on('pancancel', () => {
            seenEvents.push('pancancel');
            manager!.destroy();
        });
        manager.on('tap', () => {
            seenEvents.push('tap');
        });
        dispatchPtr(el, 'pointerdown', 20, 10, 10, { isPrimary: true });
        dispatchPtr(el, 'pointermove', 20, 40, 10, { isPrimary: true });
        dispatchPtr(el, 'pointerdown', 21, 10, 10, { isPrimary: true });
        dispatchPtr(el, 'pointerup', 21, 10, 10, { isPrimary: true });
        expect(seenEvents).toEqual(['pancancel']);
        manager = null;
    });

    it('cancels active gestures on document visibilitychange to hidden (ignoring visible) and recovers cleanly', () => {
        vi.useFakeTimers();
        const log: Array<{ type: string; srcType: string }> = [];
        manager = new Manager(el, {
            recognizers: [new Pan({ threshold: 5 }), new Press({ time: 50 }), new Tap()],
        });
        for (const name of ['panstart', 'pancancel', 'press', 'presscancel', 'tap'] as const) {
            manager.on(name, (ev) => log.push({ type: ev.type, srcType: ev.srcEvent.type }));
        }

        let visState: DocumentVisibilityState = 'visible';
        const origDesc = Object.getOwnPropertyDescriptor(document, 'visibilityState');
        Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            get: () => visState,
        });

        try {
            // visibilitychange while still 'visible' must NOT cancel active Pan
            dispatchPtr(el, 'pointerdown', 1, 10, 10, { isPrimary: true });
            dispatchPtr(el, 'pointermove', 1, 35, 10, { isPrimary: true });
            document.dispatchEvent(new Event('visibilitychange'));
            expect(log).toEqual([{ type: 'panstart', srcType: 'pointermove' }]);

            // Transitioning to 'hidden' cancels active Pan without requiring window blur
            visState = 'hidden';
            document.dispatchEvent(new Event('visibilitychange'));
            expect(log).toEqual([
                { type: 'panstart', srcType: 'pointermove' },
                { type: 'pancancel', srcType: 'visibilitychange' },
            ]);

            // Stray pointerup after visibility cancel is ignored
            dispatchPtr(window, 'pointerup', 1, 35, 10, { isPrimary: true });
            expect(log).toHaveLength(2);

            // Pending Press timer is also cleared on hidden transition
            visState = 'visible';
            dispatchPtr(el, 'pointerdown', 2, 20, 20, { isPrimary: true });
            visState = 'hidden';
            document.dispatchEvent(new Event('visibilitychange'));
            vi.advanceTimersByTime(100);
            expect(log.some((e) => e.type === 'press')).toBe(false);

            // Subsequent tap works cleanly once visible again
            visState = 'visible';
            dispatchPtr(el, 'pointerdown', 3, 20, 20, { isPrimary: true });
            dispatchPtr(el, 'pointerup', 3, 20, 20, { isPrimary: true });
            expect(log[log.length - 1]).toEqual({ type: 'tap', srcType: 'pointerup' });
        } finally {
            if (origDesc) {
                Object.defineProperty(document, 'visibilityState', origDesc);
            } else {
                delete (document as unknown as Record<string, unknown>).visibilityState;
            }
        }
    });

    it('cancels an active pointer only on document-targeted lostpointercapture with buttons === 0', () => {
        const log: Array<{ type: string; srcType: string }> = [];
        manager = new Manager(el, { recognizers: [new Pan({ threshold: 5 }), new Tap()] });
        for (const name of ['panstart', 'panend', 'pancancel', 'tap'] as const) {
            manager.on(name, (ev) => log.push({ type: ev.type, srcType: ev.srcEvent.type }));
        }

        dispatchPtr(el, 'pointerdown', 7, 10, 10, { isPrimary: true, pointerType: 'touch', buttons: 1 });
        dispatchPtr(el, 'pointermove', 7, 40, 10, { isPrimary: true, pointerType: 'touch', buttons: 1 });
        expect(log).toEqual([{ type: 'panstart', srcType: 'pointermove' }]);

        // Normal capture release on an element is ignored
        el.dispatchEvent(new PointerEvent('lostpointercapture', {
            bubbles: true,
            pointerId: 7,
            pointerType: 'touch',
            buttons: 0,
        }));
        // Detach while the pointer is still pressed (buttons !== 0) is ignored so dragging continues
        document.dispatchEvent(new PointerEvent('lostpointercapture', {
            bubbles: true,
            pointerId: 7,
            pointerType: 'touch',
            buttons: 1,
        }));
        expect(log).toHaveLength(1);

        // Detach followed by swallowed pointerup (target === document && buttons === 0) cancels cleanly
        document.dispatchEvent(new PointerEvent('lostpointercapture', {
            bubbles: true,
            pointerId: 7,
            pointerType: 'touch',
            buttons: 0,
            clientX: 40,
            clientY: 10,
        }));
        expect(log).toEqual([
            { type: 'panstart', srcType: 'pointermove' },
            { type: 'pancancel', srcType: 'lostpointercapture' },
        ]);

        // Any trailing pointerup for the cancelled pointerId is ignored
        dispatchPtr(window, 'pointerup', 7, 40, 10, { isPrimary: true, pointerType: 'touch', buttons: 0 });
        expect(log).toHaveLength(2);

        // Fresh gesture recovers cleanly
        dispatchPtr(el, 'pointerdown', 8, 20, 20, { isPrimary: true, pointerType: 'touch', buttons: 1 });
        dispatchPtr(el, 'pointerup', 8, 20, 20, { isPrimary: true, pointerType: 'touch', buttons: 0 });
        expect(log[log.length - 1]).toEqual({ type: 'tap', srcType: 'pointerup' });
    });

    it('cancels active gestures on unprevented native dragstart while respecting preventDefault()', () => {
        const log: Array<{ type: string; srcType: string }> = [];
        manager = new Manager(el, { recognizers: [new Pan({ threshold: 5 }), new Tap()] });
        for (const name of ['panstart', 'panend', 'pancancel', 'tap'] as const) {
            manager.on(name, (ev) => log.push({ type: ev.type, srcType: ev.srcEvent.type }));
        }

        // 1. User prevents native dragstart -> Pan continues and completes normally
        el.addEventListener('dragstart', preventDrag);
        dispatchPtr(el, 'pointerdown', 1, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        dispatchPtr(el, 'pointermove', 1, 35, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        el.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
        dispatchPtr(window, 'pointerup', 1, 60, 10, { isPrimary: true, pointerType: 'mouse', buttons: 0 });
        el.removeEventListener('dragstart', preventDrag);
        expect(log).toEqual([
            { type: 'panstart', srcType: 'pointermove' },
            { type: 'panend', srcType: 'pointerup' },
        ]);

        // 2. Unprevented native dragstart (e.g. WebKit draggable/img/link without pointercancel) cancels cleanly
        log.length = 0;
        dispatchPtr(el, 'pointerdown', 2, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        dispatchPtr(el, 'pointermove', 2, 35, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        el.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
        expect(log).toEqual([
            { type: 'panstart', srcType: 'pointermove' },
            { type: 'pancancel', srcType: 'dragstart' },
        ]);

        // Subsequent tap works cleanly without leaking prior state
        dispatchPtr(el, 'pointerdown', 3, 20, 20, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        dispatchPtr(el, 'pointerup', 3, 20, 20, { isPrimary: true, pointerType: 'mouse', buttons: 0 });
        expect(log[log.length - 1]).toEqual({ type: 'tap', srcType: 'pointerup' });
    });

    it('preserves last tracked coordinates when pointercancel reports (0, 0) as on iOS Safari, while keeping non-zero cancel coords', () => {
        const cancels: Array<{ centerX: number; centerY: number; deltaX: number; deltaY: number; srcType: string }> = [];
        manager = new Manager(el, { recognizers: [new Pan({ threshold: 5 })] });
        manager.on('pancancel', (ev) => {
            cancels.push({
                centerX: ev.center.x,
                centerY: ev.center.y,
                deltaX: ev.deltaX,
                deltaY: ev.deltaY,
                srcType: ev.srcEvent.type,
            });
        });

        // 1. iOS Safari zeroed (0, 0) pointercancel preserves last real coordinates (125, 150)
        dispatchPtr(el, 'pointerdown', 10, 100, 145, { isPrimary: true, pointerType: 'touch' });
        dispatchPtr(el, 'pointermove', 10, 125, 150, { isPrimary: true, pointerType: 'touch' });
        dispatchPtr(window, 'pointercancel', 10, 0, 0, { isPrimary: true, pointerType: 'touch' });
        expect(cancels[0]).toEqual({
            centerX: 125,
            centerY: 150,
            deltaX: 25,
            deltaY: 5,
            srcType: 'pointercancel',
        });

        // 2. Non-zero pointercancel coordinates (including clientX=0, clientY=80) are preserved as-is
        dispatchPtr(el, 'pointerdown', 11, 50, 80, { isPrimary: true, pointerType: 'touch' });
        dispatchPtr(el, 'pointermove', 11, 20, 80, { isPrimary: true, pointerType: 'touch' });
        dispatchPtr(window, 'pointercancel', 11, 0, 80, { isPrimary: true, pointerType: 'touch' });
        expect(cancels[1]).toEqual({
            centerX: 0,
            centerY: 80,
            deltaX: -50,
            deltaY: 0,
            srcType: 'pointercancel',
        });
    });

    it('supports opt-in pointerCapture (default false), releases on stop/cancel/reset/toggle, avoids nested stealing, and guards non-Element/errors', () => {
        const captured = new Set<number>();
        const setCalls: number[] = [];
        const releaseCalls: number[] = [];
        let throwOnSet = false;
        let throwOnRelease = false;

        const mockCapture = (target: HTMLElement) => {
            vi.spyOn(target, 'setPointerCapture').mockImplementation((id: number) => {
                setCalls.push(id);
                if (throwOnSet) {
                    throw new DOMException('Invalid pointerId', 'NotFoundError');
                }
                captured.add(id);
            });
            vi.spyOn(target, 'hasPointerCapture').mockImplementation((id: number) => captured.has(id));
            vi.spyOn(target, 'releasePointerCapture').mockImplementation((id: number) => {
                releaseCalls.push(id);
                if (throwOnRelease) {
                    throw new DOMException('Already released', 'NotFoundError');
                }
                captured.delete(id);
            });
        };

        mockCapture(el);

        // 1. Default pointerCapture is false — never touches setPointerCapture / releasePointerCapture
        manager = new Manager(el, { recognizers: [new Pan({ threshold: 5 })] });
        expect(manager.options.pointerCapture).toBe(false);
        dispatchPtr(el, 'pointerdown', 1, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        dispatchPtr(window, 'pointerup', 1, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 0 });
        expect(setCalls).toEqual([]);
        expect(releaseCalls).toEqual([]);

        // 2. Enable via set({ pointerCapture: true }) -> captures on pointerdown; normal pointerup/pointercancel rely on implicit browser release
        manager.set({ pointerCapture: true });
        expect(manager.options.pointerCapture).toBe(true);
        dispatchPtr(el, 'pointerdown', 2, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        expect(setCalls).toEqual([2]);
        expect(captured.has(2)).toBe(true);
        dispatchPtr(window, 'pointerup', 2, 30, 10, { isPrimary: true, pointerType: 'mouse', buttons: 0 });
        expect(releaseCalls).toEqual([]);
        captured.clear();

        // 3. Explicit stop() releases active capture immediately
        dispatchPtr(el, 'pointerdown', 3, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        dispatchPtr(window, 'pointermove', 3, 25, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        manager.stop();
        expect(releaseCalls).toEqual([3]);
        expect(captured.size).toBe(0);
        dispatchPtr(window, 'pointerup', 3, 25, 10, { isPrimary: true, pointerType: 'mouse', buttons: 0 });

        // 4. Toggling pointerCapture -> false mid-gesture releases capture while letting window finish the gesture
        const events: string[] = [];
        manager.on('panend', () => events.push('panend'));
        dispatchPtr(el, 'pointerdown', 4, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        dispatchPtr(window, 'pointermove', 4, 30, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        manager.set({ pointerCapture: false });
        expect(releaseCalls).toEqual([3, 4]);
        dispatchPtr(window, 'pointerup', 4, 45, 10, { isPrimary: true, pointerType: 'mouse', buttons: 0 });
        expect(events).toEqual(['panend']);

        // 5. blur, stale primary purge, lost primary button, and destroy() release captured pointers (and swallow release errors)
        manager.set({ pointerCapture: true });
        dispatchPtr(el, 'pointerdown', 5, 10, 10, { isPrimary: true, pointerType: 'touch', buttons: 1 });
        dispatchPtr(el, 'pointerdown', 6, 30, 10, { isPrimary: false, pointerType: 'touch', buttons: 1 });
        window.dispatchEvent(new FocusEvent('blur'));
        expect(releaseCalls).toEqual([3, 4, 5, 6]);

        // Stale primary pointer purge releases purged pointers
        dispatchPtr(el, 'pointerdown', 7, 10, 10, { isPrimary: true, pointerType: 'touch', buttons: 1 });
        dispatchPtr(el, 'pointerdown', 8, 20, 10, { isPrimary: true, pointerType: 'touch', buttons: 1 });
        expect(releaseCalls).toEqual([3, 4, 5, 6, 7]);
        dispatchPtr(window, 'pointercancel', 8, 20, 10, { isPrimary: true, pointerType: 'touch', buttons: 0 });
        captured.clear();

        // Synthetic end on mouse buttons === 0 releases capture even if releasePointerCapture throws
        throwOnRelease = true;
        dispatchPtr(el, 'pointerdown', 9, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        dispatchPtr(window, 'pointermove', 9, 30, 10, { isPrimary: true, pointerType: 'mouse', buttons: 0 });
        expect(releaseCalls).toEqual([3, 4, 5, 6, 7, 9]);
        throwOnRelease = false;
        captured.clear();

        // Already-released capture (hasPointerCapture === false) skips releasePointerCapture
        dispatchPtr(el, 'pointerdown', 10, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        captured.delete(10);
        manager.destroy();
        expect(releaseCalls).toEqual([3, 4, 5, 6, 7, 9]);
        manager = null;

        // 6. Throwing setPointerCapture is swallowed cleanly and does not break recognition
        throwOnSet = true;
        manager = new Manager(el, { pointerCapture: true, recognizers: [new Tap()] });
        let taps = 0;
        manager.on('tap', () => taps++);
        dispatchPtr(el, 'pointerdown', 11, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        dispatchPtr(window, 'pointerup', 11, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 0 });
        expect(taps).toBe(1);
        throwOnSet = false;

        // 7. Nested managers both with pointerCapture: true -> outer does not steal capture from inner on bubble
        const child = document.createElement('div');
        el.appendChild(child);
        const childSetCalls: number[] = [];
        vi.spyOn(child, 'setPointerCapture').mockImplementation((id: number) => childSetCalls.push(id));
        vi.spyOn(child, 'hasPointerCapture').mockReturnValue(false);
        const childMgr = new Manager(child, { pointerCapture: true, recognizers: [new Tap()] });
        setCalls.length = 0;
        dispatchPtr(child, 'pointerdown', 12, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        dispatchPtr(window, 'pointerup', 12, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 0 });
        expect(childSetCalls).toEqual([12]);
        expect(setCalls).toEqual([]);
        childMgr.destroy();

        // 8. Non-Element EventTarget (e.g. window) safely skips capture/release
        const winMgr = new Manager(window, { pointerCapture: true, recognizers: [new Tap()] });
        let winTaps = 0;
        winMgr.on('tap', () => winTaps++);
        dispatchPtr(window, 'pointerdown', 13, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 1 });
        dispatchPtr(window, 'pointerup', 13, 10, 10, { isPrimary: true, pointerType: 'mouse', buttons: 0 });
        expect(winTaps).toBe(1);
        winMgr.destroy();
    });

    it('pointerFilter runs only on pointerdown, supports non-primary buttons with accurate per-button release masks, and handles re-entrant filter swaps', () => {
        const filterCalls: string[] = [];
        const events: string[] = [];
        manager = new Manager(el, {
            recognizers: [new Pan({ threshold: 5 })],
            pointerFilter: (ev) => {
                filterCalls.push(ev.type);
                return ev.pointerType === 'touch' || ev.button === 1 || ev.button === 2 || ev.button === 5 || ev.button === -1;
            },
        });
        for (const name of ['panstart', 'panmove', 'panend', 'pancancel'] as const) {
            manager.on(name, (ev) => events.push(ev.type));
        }

        // 1. Middle-click (button: 1 -> buttons mask 4) pans while bit 4 is held (even chorded with left=1 -> 5) and ends when middle releases (buttons=1)
        dispatchPtr(el, 'pointerdown', 1, 10, 10, { isPrimary: true, pointerType: 'mouse', button: 1, buttons: 4 });
        dispatchPtr(window, 'pointermove', 1, 30, 10, { isPrimary: true, pointerType: 'mouse', button: -1, buttons: 4 });
        dispatchPtr(window, 'pointermove', 1, 50, 10, { isPrimary: true, pointerType: 'mouse', button: 0, buttons: 5 });
        dispatchPtr(window, 'pointermove', 1, 70, 10, { isPrimary: true, pointerType: 'mouse', button: 1, buttons: 1 });
        expect(events).toEqual(['panstart', 'panmove', 'panend']);
        expect(filterCalls).toEqual(['pointerdown']);

        // 2. Right-click (button: 2 -> buttons mask 2) pans while bit 2 is held and ends when right releases
        events.length = 0;
        filterCalls.length = 0;
        dispatchPtr(el, 'pointerdown', 2, 10, 10, { isPrimary: true, pointerType: 'mouse', button: 2, buttons: 2 });
        dispatchPtr(window, 'pointermove', 2, 35, 10, { isPrimary: true, pointerType: 'mouse', button: -1, buttons: 3 });
        dispatchPtr(window, 'pointermove', 2, 60, 10, { isPrimary: true, pointerType: 'mouse', button: 2, buttons: 1 });
        expect(events).toEqual(['panstart', 'panend']);
        expect(filterCalls).toEqual(['pointerdown']);

        // 3. Stylus eraser (button: 5 -> buttons mask 32) pans while bit 32 is held and ends on liftoff (buttons=0)
        events.length = 0;
        dispatchPtr(el, 'pointerdown', 3, 10, 10, { isPrimary: true, pointerType: 'pen', button: 5, buttons: 32 });
        dispatchPtr(window, 'pointermove', 3, 35, 10, { isPrimary: true, pointerType: 'pen', button: -1, buttons: 32 });
        dispatchPtr(window, 'pointermove', 3, 60, 10, { isPrimary: true, pointerType: 'pen', button: -1, buttons: 0 });
        expect(events).toEqual(['panstart', 'panend']);

        // 4. Synthetic non-touch button: -1 skips buttons-mask termination and finishes on pointerup
        events.length = 0;
        dispatchPtr(el, 'pointerdown', 4, 10, 10, { isPrimary: true, pointerType: 'mouse', button: -1, buttons: 0 });
        dispatchPtr(window, 'pointermove', 4, 35, 10, { isPrimary: true, pointerType: 'mouse', button: -1, buttons: 0 });
        dispatchPtr(window, 'pointerup', 4, 50, 10, { isPrimary: true, pointerType: 'mouse', button: -1, buttons: 0 });
        expect(events).toEqual(['panstart', 'panend']);

        // 5. Left-click rejected by custom pointerFilter
        events.length = 0;
        dispatchPtr(el, 'pointerdown', 5, 10, 10, { isPrimary: true, pointerType: 'mouse', button: 0, buttons: 1 });
        dispatchPtr(window, 'pointermove', 5, 50, 10, { isPrimary: true, pointerType: 'mouse', button: -1, buttons: 1 });
        dispatchPtr(window, 'pointerup', 5, 50, 10, { isPrimary: true, pointerType: 'mouse', button: 0, buttons: 0 });
        expect(events).toEqual([]);

        // 6. Re-entrant setPointerFilter during stale primary pointer purge aborts starting the new pointer if now rejected
        manager.destroy();
        manager = null;
        const phases: string[] = [];
        input = new PointerTracker(el, (phase) => {
            phases.push(phase);
            if (phase === 'cancel') {
                input!.setPointerFilter(() => false);
            }
        });
        dispatchPtr(el, 'pointerdown', 10, 10, 10, { isPrimary: true, pointerType: 'touch', buttons: 1 });
        // Leak pointer 10, then dispatch fresh primary touch -> purge cancels 10, callback rejects new pointers -> pointer 11 must not start
        dispatchPtr(el, 'pointerdown', 11, 20, 20, { isPrimary: true, pointerType: 'touch', buttons: 1 });
        expect(phases).toEqual(['start', 'cancel']);
    });
});
