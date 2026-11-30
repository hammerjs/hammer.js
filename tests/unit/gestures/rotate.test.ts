import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { INPUT_CANCEL, INPUT_END, INPUT_MOVE, INPUT_START } from '../../../src/constants.ts';
import { Manager } from '../../../src/manager.ts';
import { RotateRecognizer } from '../../../src/recognizers/rotate.ts';
import { GestureSession } from '../../../src/session.ts';
import type { PointerLike } from '../../../src/pointer.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    createSrcEvent,
    recordEvents,
} from '../../helpers/dom.ts';

function pairAtDeg(deg: number): PointerLike[] {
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

    it('RotateRecognizer enforces threshold and emits start, move, end, and cancel', () => {
        manager = new Manager(el, { recognizers: [] });
        const rotate = manager.add(new RotateRecognizer({ enable: true, threshold: 5 }));
        const events = recordEvents(manager, 'rotatestart rotatemove rotateend rotatecancel');
        const srcEv = createSrcEvent();
        const twoPtrs = [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }];

        rotate.recognize(createInputData({ eventType: INPUT_MOVE, pointers: twoPtrs, rotation: 2, srcEvent: srcEv }));
        expect(events).toHaveLength(0);

        rotate.recognize(createInputData({ eventType: INPUT_MOVE, pointers: twoPtrs, rotation: 15, srcEvent: srcEv }));
        rotate.recognize(createInputData({ eventType: INPUT_MOVE, pointers: twoPtrs, rotation: 25, srcEvent: srcEv }));
        rotate.recognize(createInputData({ eventType: INPUT_END, pointers: twoPtrs, rotation: 25, srcEvent: srcEv }));
        expect(events).toEqual(['rotatestart', 'rotatemove', 'rotateend']);

        events.length = 0;
        rotate.recognize(createInputData({ eventType: INPUT_MOVE, pointers: twoPtrs, rotation: 15, srcEvent: srcEv }));
        rotate.recognize(createInputData({ eventType: INPUT_CANCEL, pointers: twoPtrs, rotation: 15, srcEvent: srcEv }));
        expect(events).toEqual(['rotatestart', 'rotatecancel']);

        events.length = 0;
        rotate.recognize(createInputData({ eventType: INPUT_MOVE, pointers: twoPtrs, rotation: 15, srcEvent: srcEv }));
        rotate.recognize(createInputData({ eventType: INPUT_MOVE, pointers: [{ clientX: 0, clientY: 0 }], rotation: 15, srcEvent: srcEv }));
        expect(events).toEqual(['rotatestart', 'rotatecancel']);
    });

    it('GestureSession computes rotation angles, unwraps across +-180deg, and preserves rotation across overlapping pointers', () => {
        manager = new Manager(el, { recognizers: [] });
        let t = 10;
        const feedPair = (type: number, pair: PointerLike[]) => {
            t += 10;
            const inp = manager!.session.createFrame(type, {
                pointers: pair,
                changedPointers: pair,
                pointerType: 'touch',
                srcEvent: createSrcEvent({ target: el, timeStamp: t }),
            }, el);
            manager!.session.prevFrame = inp;
            return Math.round(inp.rotation);
        };

        const startVert = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: 0, clientY: -100 }];
        const endCW = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: 100, clientY: -100 }];
        const endCCW = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: -100, clientY: -100 }];
        const overlapping = [{ pointerId: 1, clientX: 50, clientY: 50 }, { pointerId: 2, clientX: 50, clientY: 50 }];
        const vertical = [{ pointerId: 1, clientX: 50, clientY: 0 }, { pointerId: 2, clientX: 50, clientY: 100 }];

        expect(feedPair(INPUT_START, startVert)).toBe(0);
        expect(feedPair(INPUT_MOVE, endCW)).toBe(45);
        manager.session = new GestureSession();
        expect(feedPair(INPUT_START, startVert)).toBe(0);
        expect(feedPair(INPUT_MOVE, endCCW)).toBe(-45);
        manager.session = new GestureSession();
        expect(feedPair(INPUT_START, overlapping)).toBe(0);
        expect(feedPair(INPUT_MOVE, vertical)).toBe(0);
        manager.session = new GestureSession();
        expect(feedPair(INPUT_START, vertical)).toBe(0);
        expect(feedPair(INPUT_MOVE, overlapping)).toBe(0);
        manager.session = new GestureSession();

        expect(feedPair(INPUT_START, pairAtDeg(0))).toBe(0);
        feedPair(INPUT_MOVE, pairAtDeg(90));
        feedPair(INPUT_MOVE, pairAtDeg(170));
        expect(feedPair(INPUT_MOVE, pairAtDeg(190))).toBe(190);
        feedPair(INPUT_MOVE, pairAtDeg(280));
        expect(feedPair(INPUT_MOVE, pairAtDeg(370))).toBe(370);

        manager.session = new GestureSession();
        expect(feedPair(INPUT_START, pairAtDeg(0))).toBe(0);
        feedPair(INPUT_MOVE, pairAtDeg(-90));
        feedPair(INPUT_MOVE, pairAtDeg(-170));
        expect(feedPair(INPUT_MOVE, pairAtDeg(-190))).toBe(-190);
        feedPair(INPUT_MOVE, pairAtDeg(-280));
        expect(feedPair(INPUT_MOVE, pairAtDeg(-370))).toBe(-370);

        manager.session = new GestureSession();
        feedPair(INPUT_START, pairAtDeg(0));
        expect(feedPair(INPUT_MOVE, pairAtDeg(140))).toBe(140);
        expect(feedPair(INPUT_MOVE, [{ pointerId: 1, clientX: 50, clientY: 50 }, { pointerId: 2, clientX: 50, clientY: 50 }])).toBe(140);
        expect(feedPair(INPUT_MOVE, pairAtDeg(150))).toBe(150);
    });
});
