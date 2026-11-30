import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    INPUT_CANCEL,
    INPUT_END,
    INPUT_MOVE,
    INPUT_START,
    INPUT_TYPE_PEN,
    INPUT_TYPE_TOUCH,
} from '../../../src/constants.ts';
import { Hammer } from '../../../src/hammer.ts';
import { Manager } from '../../../src/manager.ts';
import { PointerTracker } from '../../../src/pointer.ts';
import { PanRecognizer } from '../../../src/recognizers/pan.ts';
import { PressRecognizer } from '../../../src/recognizers/press.ts';
import { TapRecognizer } from '../../../src/recognizers/tap.ts';
import type { PointerLike } from '../../../src/pointer.ts';
import { cleanupHitAreas, createHitArea, createPointerEvent } from '../../helpers/dom.ts';

function pe(type: string, id: number, x: number, y: number, extra?: Record<string, unknown>): PointerEvent {
    return {
        type,
        pointerId: id,
        pointerType: 'touch',
        button: 0,
        buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
        clientX: x,
        clientY: y,
        ...extra,
    } as unknown as PointerEvent;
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
        let calls: Array<{ type: number; pointerType: string; pointerCount: number; changedId?: number }> = [];
        manager = new Manager(el, { recognizers: [] });
        input = new PointerTracker(manager, (_mgr, type, data) => {
            calls.push({
                type,
                pointerType: data.pointerType,
                pointerCount: data.pointers.length,
                changedId: data.changedPointers[0]?.pointerId,
            });
        });

        input.handler(pe('pointermove', 1, 10, 10, { pointerType: 'mouse', buttons: 0 }));
        input.handler(pe('pointerdown', 1, 10, 10, { pointerType: 'mouse', button: 2, buttons: 2 }));
        expect(calls).toHaveLength(0);

        input.handler(pe('pointerdown', 1, 10, 20, { pointerType: 'mouse', buttons: 1 }));
        input.handler(pe('pointerdown', 1, 10, 20, { pointerType: 'mouse', button: 2, buttons: 3 }));
        expect(calls).toHaveLength(1);

        input.handler(pe('pointerover', 1, 99, 99, { pointerType: 'mouse' }));
        input.handler(pe('pointerdownms', 1, 95, 95, { pointerType: 'mouse' }));
        input.handler(pe('toString', 1, 88, 88, { pointerType: 'mouse' }));
        input.handler(pe('', 1, 77, 77, { pointerType: 'mouse' }));
        input.handler({ pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: 66, clientY: 66 } as unknown as PointerEvent);
        expect(calls).toHaveLength(1);
        expect(input.store).toHaveLength(1);
        expect(input.store[0].clientX).toBe(10);

        input.handler(pe('pointermove', 1, 25, 25, { pointerType: 'mouse' }));
        input.handler(pe('pointerup', 1, 25, 25, { pointerType: 'mouse' }));
        expect(calls.map((c) => c.type)).toEqual([INPUT_START, INPUT_MOVE, INPUT_END]);
        expect(input.store).toHaveLength(0);

        calls = [];
        input.handler(pe('pointerdown', 10, 10, 10, { pointerType: 'touch', button: -1 }));
        input.handler(pe('pointerdown', 11, 50, 50, { pointerType: 'pen' }));
        expect(input.store).toHaveLength(2);
        expect(calls[0].pointerType).toBe(INPUT_TYPE_TOUCH);
        expect(calls[1].pointerType).toBe(INPUT_TYPE_PEN);

        input.handler(pe('pointercancel', 10, 10, 10, { pointerType: 'touch' }));
        expect(calls[2].type).toBe(INPUT_CANCEL);
        expect(input.store).toHaveLength(1);

        input.handler(pe('pointercancel', 11, 50, 50, { pointerType: 'pen' }));
        expect(calls[3].type).toBe(INPUT_CANCEL);
        expect(input.store).toHaveLength(0);

        calls = [];
        input.handler(pe('pointerup', 99, 0, 0));
        input.handler(pe('MSPointerDown', 12, 10, 10, { pointerType: 'touch' }));
        expect(calls).toHaveLength(0);
    });

    it('ends stuck mouse, hovering pen, chorded mouse, and chorded pen on lost primary button, and clears store on destroy', () => {
        let calls: number[] = [];
        manager = new Manager(el, { recognizers: [] });
        input = new PointerTracker(manager, (_mgr, type) => {
            calls.push(type);
        });

        // 1. Stuck mouse (buttons === 0)
        input.handler(pe('pointerdown', 1, 10, 10, { pointerType: 'mouse', buttons: 1 }));
        input.handler(pe('pointermove', 1, 25, 10, { pointerType: 'mouse', buttons: 1 }));
        input.handler(pe('pointermove', 1, 40, 10, { pointerType: 'mouse', buttons: 0 }));
        input.handler(pe('pointermove', 1, 60, 10, { pointerType: 'mouse', buttons: 0 }));
        expect(calls).toEqual([INPUT_START, INPUT_MOVE, INPUT_END]);
        expect(input.store).toHaveLength(0);

        // 2. Hovering pen (buttons === 0)
        calls = [];
        input.handler(pe('pointerdown', 2, 10, 10, { pointerType: 'pen', buttons: 1 }));
        input.handler(pe('pointermove', 2, 25, 10, { pointerType: 'pen', buttons: 1 }));
        input.handler(pe('pointermove', 2, 40, 10, { pointerType: 'pen', buttons: 0 }));
        expect(calls).toEqual([INPUT_START, INPUT_MOVE, INPUT_END]);
        expect(input.store).toHaveLength(0);

        // 3. Chorded mouse buttons (1 -> 3 -> 2)
        calls = [];
        input.handler(pe('pointerdown', 3, 10, 10, { pointerType: 'mouse', buttons: 1 }));
        input.handler(pe('pointermove', 3, 25, 10, { pointerType: 'mouse', buttons: 3 }));
        input.handler(pe('pointermove', 3, 40, 10, { pointerType: 'mouse', buttons: 2 }));
        expect(calls).toEqual([INPUT_START, INPUT_MOVE, INPUT_END]);
        expect(input.store).toHaveLength(0);

        // 3b. Chorded pen buttons (1 -> 3 -> 2)
        calls = [];
        input.handler(pe('pointerdown', 30, 10, 10, { pointerType: 'pen', buttons: 1 }));
        input.handler(pe('pointermove', 30, 20, 10, { pointerType: 'pen', buttons: 3 }));
        input.handler(pe('pointermove', 30, 30, 10, { pointerType: 'pen', buttons: 2 }));
        expect(calls).toEqual([INPUT_START, INPUT_MOVE, INPUT_END]);
        expect(input.store).toHaveLength(0);

        // 4. destroy() clears active pointers from store
        input.handler(pe('pointerdown', 4, 15, 15));
        expect(input.store).toHaveLength(1);
        input.destroy();
        expect(input.store).toHaveLength(0);
    });

    it('snapshots pointers and cleans store even when a listener throws', () => {
        manager = new Hammer(el);
        let capturedPointers: readonly PointerLike[] | null = null;
        let shouldThrow = false;
        let tapCount = 0;

        manager.on('tap', (ev) => {
            capturedPointers = ev.pointers;
            tapCount++;
            if (shouldThrow) {
                throw new Error('listener failure');
            }
        });

        manager.pointers!.handler(createPointerEvent('start', 50, 50, 1, { pointerType: 'mouse' }));
        manager.pointers!.handler(createPointerEvent('end', 50, 50, 1, { pointerType: 'mouse' }));
        expect(capturedPointers).toHaveLength(1);

        shouldThrow = true;
        manager.pointers!.handler(createPointerEvent('start', 50, 50, 2, { pointerType: 'mouse' }));
        expect(() => manager!.pointers!.handler(createPointerEvent('end', 50, 50, 2, { pointerType: 'mouse' }))).toThrow('listener failure');
        expect(manager.pointers!.store).toHaveLength(0);

        shouldThrow = false;
        manager.pointers!.handler(createPointerEvent('start', 50, 50, 3, { pointerType: 'mouse' }));
        manager.pointers!.handler(createPointerEvent('end', 50, 50, 3, { pointerType: 'mouse' }));
        expect(tapCount).toBe(3);
    });

    it('prunes leaked pointers on primary pointerdown and cancels on blur', () => {
        let calls: Array<{ type: number; pointerType: string; pointersLen: number; changedLen: number; x: number }> = [];
        manager = new Manager(el, {
            recognizers: [],
            pointerTypes: ['touch', 'pen'],
        });
        input = new PointerTracker(manager, (_mgr, type, data) => {
            calls.push({
                type,
                pointerType: data.pointerType,
                pointersLen: data.pointers.length,
                changedLen: data.changedPointers.length,
                x: data.pointers[0].clientX,
            });
        });

        input.handler(pe('pointerdown', 10, 10, 10, { isPrimary: true }));
        input.handler(pe('pointerdown', 11, 30, 30, { isPrimary: false }));
        input.handler(pe('pointerup', 10, 10, 10, { isPrimary: true }));
        input.handler(pe('pointerdown', 20, 50, 50, { pointerType: 'pen', isPrimary: true }));
        expect(input.store).toHaveLength(2);

        calls = [];
        input.handler(pe('pointerdown', 12, 70, 70, { isPrimary: true }));
        expect(input.store).toHaveLength(2);
        expect(input.store[0].pointerId).toBe(20);
        expect(input.store[1].pointerId).toBe(12);

        input.handler(pe('pointerdown', 13, 90, 90, { isPrimary: false }));
        expect(input.store).toHaveLength(3);

        calls = [];
        input.handler({ type: 'blur' } as FocusEvent);
        expect(input.store).toHaveLength(0);
        expect(calls).toHaveLength(1);
        expect(calls[0]).toMatchObject({ type: INPUT_CANCEL, pointersLen: 3, changedLen: 3, x: 50 });

        calls = [];
        input.handler({ type: 'blur' } as FocusEvent);
        expect(calls).toHaveLength(0);
    });

    it('blur cancels active Pan and pending Press without NaN coordinates, and fresh primary pointerdown resets leaked Pan', () => {
        vi.useFakeTimers();

        let events: Array<{ type: string; phase: string; x: number; y: number }> = [];
        let pressCount = 0;
        manager = new Manager(el, {
            recognizers: [
                [PanRecognizer, { threshold: 5 }],
                [PressRecognizer, { time: 30 }],
                [TapRecognizer],
            ],
        });
        manager.on('panstart panmove panend pancancel tap', (ev) => {
            events.push({ type: ev.type, phase: ev.phase, x: ev.center.x, y: ev.center.y });
        });
        manager.on('press', () => {
            pressCount++;
        });

        manager.pointers!.handler(pe('pointerdown', 10, 10, 10, { isPrimary: true, target: el }));
        manager.pointers!.handler(pe('pointermove', 10, 40, 10, { isPrimary: true, target: el }));
        expect(events.map((e) => e.type)).toEqual(['panstart']);

        events = [];
        manager.pointers!.handler(pe('pointerdown', 11, 10, 10, { isPrimary: true, target: el }));
        manager.pointers!.handler(pe('pointerup', 11, 10, 10, { isPrimary: true, target: el }));
        expect(events.map((e) => e.type)).toEqual(['tap']);

        events = [];
        manager.pointers!.handler(pe('pointerdown', 1, 10, 20, { isPrimary: true, target: el }));
        manager.pointers!.handler(pe('pointermove', 1, 30, 20, { isPrimary: true, target: el }));
        manager.pointers!.handler({ type: 'blur', target: window } as unknown as FocusEvent);

        expect(events).toHaveLength(2);
        expect(events[0].type).toBe('panstart');
        expect(events[1]).toEqual({ type: 'pancancel', phase: 'cancel', x: 30, y: 20 });

        manager.pointers!.handler(pe('pointerdown', 2, 10, 20, { isPrimary: true, target: el }));
        manager.pointers!.handler({ type: 'blur', target: window } as unknown as FocusEvent);

        vi.advanceTimersByTime(60);
        expect(pressCount).toBe(0);
    });
});
