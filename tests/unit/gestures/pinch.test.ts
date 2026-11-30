import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { INPUT_CANCEL, INPUT_END, INPUT_MOVE, INPUT_START } from '../../../src/constants.ts';
import { Hammer } from '../../../src/hammer.ts';
import { computeInputData } from '../../../src/input.ts';
import type { Manager } from '../../../src/manager.ts';
import { PanRecognizer } from '../../../src/recognizers/pan.ts';
import { PinchRecognizer } from '../../../src/recognizers/pinch.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    createSrcEvent,
    feedInput,
    recordEvents,
} from '../../helpers/dom.ts';

describe('Pinch Gesture', () => {
    let el: HTMLDivElement;
    let hammer: Manager;

    beforeEach(() => {
        el = createHitArea();
        hammer = new Hammer(el, { recognizers: [] });
    });

    afterEach(() => {
        hammer.destroy();
        cleanupHitAreas();
    });

    it('Pinch event flow emits start, out/in, end, and cancel on INPUT_CANCEL or pointer count drop', () => {
        const pinch = hammer.add(new PinchRecognizer({ enable: true, threshold: 0.1 }));
        const srcEv = createSrcEvent();
        const twoPtrs = [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }];

        const events = recordEvents(hammer, 'pinchstart pinchout pinchin pinchend pinchcancel');
        pinch.recognize(createInputData({ eventType: INPUT_MOVE, pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        pinch.recognize(createInputData({ eventType: INPUT_MOVE, pointers: twoPtrs, scale: 0.6, srcEvent: srcEv }));
        pinch.recognize(createInputData({ eventType: INPUT_END, pointers: twoPtrs, scale: 0.6, srcEvent: srcEv }));
        expect(events).toEqual(['pinchstart', 'pinchout', 'pinchin', 'pinchin', 'pinchend']);

        events.length = 0;
        pinch.recognize(createInputData({ eventType: INPUT_MOVE, pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        pinch.recognize(createInputData({ eventType: INPUT_CANCEL, pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        expect(events).toEqual(['pinchstart', 'pinchout', 'pinchout', 'pinchcancel']);

        events.length = 0;
        pinch.recognize(createInputData({ eventType: INPUT_MOVE, pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        pinch.recognize(createInputData({ eventType: INPUT_MOVE, pointers: [{ clientX: 0, clientY: 0 }], scale: 1.5, srcEvent: srcEv }));
        expect(events).toEqual(['pinchstart', 'pinchout', 'pinchout', 'pinchcancel']);
    });

    it('computeInputData guards overlapping start pointers for scale, and PinchRecognizer.emit skips pinchin/pinchout on NaN scale', () => {
        const overlapping = [{ pointerId: 1, clientX: 50, clientY: 50 }, { pointerId: 2, clientX: 50, clientY: 50 }];
        const spread = [{ pointerId: 1, clientX: 20, clientY: 50 }, { pointerId: 2, clientX: 80, clientY: 50 }];

        const startOverlap = createInputData({
            eventType: INPUT_START,
            pointers: overlapping,
            changedPointers: overlapping,
            srcEvent: createSrcEvent({ target: el, timeStamp: 10 }),
        });
        computeInputData(hammer, startOverlap);
        hammer.session.prevInput = startOverlap;
        expect(startOverlap.scale).toBe(1);

        const moveFromOverlap = createInputData({
            eventType: INPUT_MOVE,
            pointers: spread,
            changedPointers: spread,
            srcEvent: createSrcEvent({ target: el, timeStamp: 20 }),
        });
        computeInputData(hammer, moveFromOverlap);
        expect(moveFromOverlap.scale).toBe(1);

        hammer.session = {};
        const startPair = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: 10, clientY: 0 }];
        const doubledPair = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: 20, clientY: 0 }];
        const startNormal = createInputData({
            eventType: INPUT_START,
            pointers: startPair,
            changedPointers: startPair,
            srcEvent: createSrcEvent({ target: el, timeStamp: 30 }),
        });
        computeInputData(hammer, startNormal);
        hammer.session.prevInput = startNormal;

        const moveDoubled = createInputData({
            eventType: INPUT_MOVE,
            pointers: doubledPair,
            changedPointers: doubledPair,
            srcEvent: createSrcEvent({ target: el, timeStamp: 40 }),
        });
        computeInputData(hammer, moveDoubled);
        expect(moveDoubled.scale).toBe(2);

        const pinch = hammer.add(new PinchRecognizer({ enable: true, threshold: 0.1 }));
        const events = recordEvents(hammer, 'pinch pinchin pinchout');
        const srcEv = createSrcEvent();
        const twoPtrs = [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }];
        pinch.recognize(createInputData({ eventType: INPUT_MOVE, pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        events.length = 0;
        pinch.recognize(createInputData({ eventType: INPUT_MOVE, pointers: twoPtrs, scale: Number.NaN, srcEvent: srcEv }));
        expect(events).not.toContain('pinchout');
        expect(events).not.toContain('pinchin');
    });

    it('cancelling 1-finger Pan on 2nd pointer releases curRecognizer so Pinch can recognize', () => {
        hammer.add(new PanRecognizer({ threshold: 5 }));
        hammer.add(new PinchRecognizer({ enable: true, threshold: 0.1 }));
        const events = recordEvents(hammer, 'panstart pancancel pinchstart pinchout pinchend');

        const p1Start = { pointerId: 1, clientX: 10, clientY: 10 };
        const p1Moved = { pointerId: 1, clientX: 30, clientY: 10 };
        const p2Start = { pointerId: 2, clientX: 50, clientY: 10 };
        const p2Spread = { pointerId: 2, clientX: 90, clientY: 10 };

        feedInput(hammer, INPUT_START, [p1Start], undefined, { target: el, timeStamp: 10 });
        feedInput(hammer, INPUT_MOVE, [p1Moved], undefined, { target: el, timeStamp: 20 });
        feedInput(hammer, INPUT_START, [p1Moved, p2Start], [p2Start], { target: el, timeStamp: 30 });
        feedInput(hammer, INPUT_MOVE, [p1Moved, p2Spread], [p2Spread], { target: el, timeStamp: 40 });
        feedInput(hammer, INPUT_END, [p1Moved, p2Spread], undefined, { target: el, timeStamp: 50 });

        expect(events).toEqual(['panstart', 'pancancel', 'pinchstart', 'pinchout', 'pinchout', 'pinchend']);
        expect(hammer.session.curRecognizer?.options.event).toBe('pinch');
    });
});
