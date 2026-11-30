import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Manager } from '../../../src/manager.ts';
import { Rotate } from '../../../src/recognizers/rotate.ts';
import { GestureSession } from '../../../src/gesture_session.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    createSrcEvent,
    recordEvents,
} from '../../helpers/dom.ts';
import type { TestPointer } from '../../helpers/dom.ts';

function pairAtDeg(deg: number): TestPointer[] {
    const rad = (deg * Math.PI) / 180;
    return [
        { pointerId: 1, clientX: 50 + 50 * Math.cos(rad), clientY: 50 + 50 * Math.sin(rad) },
        { pointerId: 2, clientX: 50 - 50 * Math.cos(rad), clientY: 50 - 50 * Math.sin(rad) },
    ];
}

describe('Rotate Gesture', () => {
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

    it('Rotate enforces threshold and emits start, move, end, and cancel', () => {
        manager = new Manager(el, { recognizers: [] });
        const rotate = new Rotate({ enable: true, threshold: 5 });
        manager.add(rotate);
        const events = recordEvents(manager, 'rotatestart rotatemove rotateend rotatecancel');
        const srcEv = createSrcEvent();
        const twoPtrs = [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }];

        rotate._recognize(createInputData({ phase: 'move', pointers: twoPtrs, rotation: 2, srcEvent: srcEv }));
        expect(events).toHaveLength(0);

        rotate._recognize(createInputData({ phase: 'move', pointers: twoPtrs, rotation: 15, srcEvent: srcEv }));
        rotate._recognize(createInputData({ phase: 'move', pointers: twoPtrs, rotation: 25, srcEvent: srcEv }));
        rotate._recognize(createInputData({ phase: 'end', pointers: twoPtrs, rotation: 25, srcEvent: srcEv }));
        expect(events).toEqual(['rotatestart', 'rotatemove', 'rotateend']);

        events.length = 0;
        rotate._recognize(createInputData({ phase: 'move', pointers: twoPtrs, rotation: 15, srcEvent: srcEv }));
        rotate._recognize(createInputData({ phase: 'cancel', pointers: twoPtrs, rotation: 15, srcEvent: srcEv }));
        expect(events).toEqual(['rotatestart', 'rotatecancel']);

        events.length = 0;
        rotate._recognize(createInputData({ phase: 'move', pointers: twoPtrs, rotation: 15, srcEvent: srcEv }));
        rotate._recognize(createInputData({ phase: 'move', pointers: [{ clientX: 0, clientY: 0 }], rotation: 15, srcEvent: srcEv }));
        expect(events).toEqual(['rotatestart', 'rotatecancel']);
    });

    it('GestureSession computes rotation angles, unwraps across +-180deg, and preserves rotation across overlapping pointers', () => {
        let session = new GestureSession();
        let t = 10;
        const feedPair = (phase: 'start' | 'move' | 'end' | 'cancel', pair: TestPointer[]) => {
            t += 10;
            const pointers = pair as PointerEvent[];
            const inp = session.createFrame(phase, {
                pointers,
                changedPointers: pointers,
                timeStamp: t,
                srcEvent: createSrcEvent({ target: el, timeStamp: t }),
            }, el);
            session.prevFrame = inp;
            return Math.round(inp.rotation);
        };

        const startVert = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: 0, clientY: -100 }];
        const endCW = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: 100, clientY: -100 }];
        const endCCW = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: -100, clientY: -100 }];
        const overlapping = [{ pointerId: 1, clientX: 50, clientY: 50 }, { pointerId: 2, clientX: 50, clientY: 50 }];
        const vertical = [{ pointerId: 1, clientX: 50, clientY: 0 }, { pointerId: 2, clientX: 50, clientY: 100 }];

        expect(feedPair('start', startVert)).toBe(0);
        expect(feedPair('move', endCW)).toBe(45);
        session = new GestureSession();
        expect(feedPair('start', startVert)).toBe(0);
        expect(feedPair('move', endCCW)).toBe(-45);
        session = new GestureSession();
        expect(feedPair('start', overlapping)).toBe(0);
        expect(feedPair('move', vertical)).toBe(0);
        session = new GestureSession();
        expect(feedPair('start', vertical)).toBe(0);
        expect(feedPair('move', overlapping)).toBe(0);
        session = new GestureSession();

        expect(feedPair('start', pairAtDeg(0))).toBe(0);
        feedPair('move', pairAtDeg(90));
        feedPair('move', pairAtDeg(170));
        expect(feedPair('move', pairAtDeg(190))).toBe(190);
        feedPair('move', pairAtDeg(280));
        expect(feedPair('move', pairAtDeg(370))).toBe(370);

        session = new GestureSession();
        expect(feedPair('start', pairAtDeg(0))).toBe(0);
        feedPair('move', pairAtDeg(-90));
        feedPair('move', pairAtDeg(-170));
        expect(feedPair('move', pairAtDeg(-190))).toBe(-190);
        feedPair('move', pairAtDeg(-280));
        expect(feedPair('move', pairAtDeg(-370))).toBe(-370);

        session = new GestureSession();
        feedPair('start', pairAtDeg(0));
        expect(feedPair('move', pairAtDeg(140))).toBe(140);
        expect(feedPair('move', [{ pointerId: 1, clientX: 50, clientY: 50 }, { pointerId: 2, clientX: 50, clientY: 50 }])).toBe(140);
        expect(feedPair('move', pairAtDeg(150))).toBe(150);
    });
});
