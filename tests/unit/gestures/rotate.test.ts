import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { INPUT_CANCEL, INPUT_END, INPUT_MOVE, INPUT_START } from '../../../src/constants.ts';
import { computeInputData, getRotation } from '../../../src/input.ts';
import { Manager } from '../../../src/manager.ts';
import { RotateRecognizer } from '../../../src/recognizers/rotate.ts';
import type { PointerLike } from '../../../src/types.ts';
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

    it('getRotation computes angles, unwraps across +-180deg, and preserves rotation across overlapping pointers', () => {
        const startDiag = [{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 100 }];
        const startVert = [{ clientX: 0, clientY: 0 }, { clientX: 0, clientY: -100 }];
        const endCW = [{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: -100 }];
        const endCCW = [{ clientX: 0, clientY: 0 }, { clientX: -100, clientY: -100 }];
        const overlapping = [{ clientX: 50, clientY: 50 }, { clientX: 50, clientY: 50 }];
        const vertical = [{ clientX: 50, clientY: 0 }, { clientX: 50, clientY: 100 }];

        expect(getRotation(startDiag, startDiag)).toBe(0);
        expect(Math.round(getRotation(startVert, endCW))).toBe(45);
        expect(Math.round(getRotation(startVert, endCCW))).toBe(-45);
        expect(getRotation(overlapping, vertical)).toBe(0);
        expect(getRotation(vertical, overlapping)).toBe(0);

        const startHoriz = [{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }];
        const cwSmall = [
            { clientX: 100 - 100 * Math.cos((10 * Math.PI) / 180), clientY: -100 * Math.sin((10 * Math.PI) / 180) },
            { clientX: 100, clientY: 0 },
        ];
        const ccwSmall = [
            { clientX: 100 - 100 * Math.cos((10 * Math.PI) / 180), clientY: 100 * Math.sin((10 * Math.PI) / 180) },
            { clientX: 100, clientY: 0 },
        ];
        expect(Math.round(getRotation(startHoriz, cwSmall))).toBe(10);
        expect(Math.round(getRotation(startHoriz, ccwSmall))).toBe(-10);

        manager = new Manager(el, { recognizers: [] });
        let t = 10;
        const feedPair = (type: number, pair: PointerLike[]) => {
            t += 10;
            const inp = createInputData({
                eventType: type,
                pointers: pair,
                changedPointers: pair,
                pointerType: 'touch',
                srcEvent: createSrcEvent({ target: el, timeStamp: t }),
            });
            computeInputData(manager!, inp);
            manager!.session.prevInput = inp;
            return Math.round(inp.rotation);
        };

        expect(feedPair(INPUT_START, pairAtDeg(0))).toBe(0);
        feedPair(INPUT_MOVE, pairAtDeg(90));
        feedPair(INPUT_MOVE, pairAtDeg(170));
        expect(feedPair(INPUT_MOVE, pairAtDeg(190))).toBe(190);
        feedPair(INPUT_MOVE, pairAtDeg(280));
        expect(feedPair(INPUT_MOVE, pairAtDeg(370))).toBe(370);

        manager.session = {};
        expect(feedPair(INPUT_START, pairAtDeg(0))).toBe(0);
        feedPair(INPUT_MOVE, pairAtDeg(-90));
        feedPair(INPUT_MOVE, pairAtDeg(-170));
        expect(feedPair(INPUT_MOVE, pairAtDeg(-190))).toBe(-190);
        feedPair(INPUT_MOVE, pairAtDeg(-280));
        expect(feedPair(INPUT_MOVE, pairAtDeg(-370))).toBe(-370);

        manager.session = {};
        feedPair(INPUT_START, pairAtDeg(0));
        expect(feedPair(INPUT_MOVE, pairAtDeg(140))).toBe(140);
        expect(feedPair(INPUT_MOVE, [{ pointerId: 1, clientX: 50, clientY: 50 }, { pointerId: 2, clientX: 50, clientY: 50 }])).toBe(140);
        expect(feedPair(INPUT_MOVE, pairAtDeg(150))).toBe(150);
    });
});
