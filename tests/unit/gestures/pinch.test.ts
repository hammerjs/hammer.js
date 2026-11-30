import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Hammer } from '../../../src/hammer.ts';
import type { Manager } from '../../../src/manager.ts';
import { PanRecognizer } from '../../../src/recognizers/pan.ts';
import { PinchRecognizer } from '../../../src/recognizers/pinch.ts';
import { GestureSession } from '../../../src/session.ts';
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
        pinch.recognize(createInputData({ phase: 'move', pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        pinch.recognize(createInputData({ phase: 'move', pointers: twoPtrs, scale: 0.6, srcEvent: srcEv }));
        pinch.recognize(createInputData({ phase: 'end', pointers: twoPtrs, scale: 0.6, srcEvent: srcEv }));
        expect(events).toEqual(['pinchstart', 'pinchout', 'pinchin', 'pinchin', 'pinchend']);

        events.length = 0;
        pinch.recognize(createInputData({ phase: 'move', pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        pinch.recognize(createInputData({ phase: 'cancel', pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        expect(events).toEqual(['pinchstart', 'pinchout', 'pinchout', 'pinchcancel']);

        events.length = 0;
        pinch.recognize(createInputData({ phase: 'move', pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        pinch.recognize(createInputData({ phase: 'move', pointers: [{ clientX: 0, clientY: 0 }], scale: 1.5, srcEvent: srcEv }));
        expect(events).toEqual(['pinchstart', 'pinchout', 'pinchout', 'pinchcancel']);
    });

    it('GestureSession guards overlapping start pointers for scale, and PinchRecognizer.emit skips pinchin/pinchout on NaN scale', () => {
        const overlapping = [{ pointerId: 1, clientX: 50, clientY: 50 }, { pointerId: 2, clientX: 50, clientY: 50 }];
        const spread = [{ pointerId: 1, clientX: 20, clientY: 50 }, { pointerId: 2, clientX: 80, clientY: 50 }];

        let session = new GestureSession();
        const startOverlap = session.createFrame('start', {
            pointers: overlapping,
            changedPointers: overlapping,
            pointerType: 'touch',
            srcEvent: createSrcEvent({ target: el, timeStamp: 10 }),
        }, el);
        session.prevFrame = startOverlap;
        expect(startOverlap.scale).toBe(1);

        const moveFromOverlap = session.createFrame('move', {
            pointers: spread,
            changedPointers: spread,
            pointerType: 'touch',
            srcEvent: createSrcEvent({ target: el, timeStamp: 20 }),
        }, el);
        expect(moveFromOverlap.scale).toBe(1);

        session = new GestureSession();
        const startPair = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: 10, clientY: 0 }];
        const doubledPair = [{ pointerId: 1, clientX: 0, clientY: 0 }, { pointerId: 2, clientX: 20, clientY: 0 }];
        const startNormal = session.createFrame('start', {
            pointers: startPair,
            changedPointers: startPair,
            pointerType: 'touch',
            srcEvent: createSrcEvent({ target: el, timeStamp: 30 }),
        }, el);
        session.prevFrame = startNormal;

        const moveDoubled = session.createFrame('move', {
            pointers: doubledPair,
            changedPointers: doubledPair,
            pointerType: 'touch',
            srcEvent: createSrcEvent({ target: el, timeStamp: 40 }),
        }, el);
        expect(moveDoubled.scale).toBe(2);

        const pinch = hammer.add(new PinchRecognizer({ enable: true, threshold: 0.1 }));
        const events = recordEvents(hammer, 'pinch pinchin pinchout');
        const srcEv = createSrcEvent();
        const twoPtrs = [{ clientX: 0, clientY: 0 }, { clientX: 10, clientY: 0 }];
        pinch.recognize(createInputData({ phase: 'move', pointers: twoPtrs, scale: 1.5, srcEvent: srcEv }));
        events.length = 0;
        pinch.recognize(createInputData({ phase: 'move', pointers: twoPtrs, scale: Number.NaN, srcEvent: srcEv }));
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

        feedInput(hammer, 'start', [p1Start], undefined, { target: el, timeStamp: 10 });
        feedInput(hammer, 'move', [p1Moved], undefined, { target: el, timeStamp: 20 });
        feedInput(hammer, 'start', [p1Moved, p2Start], [p2Start], { target: el, timeStamp: 30 });
        feedInput(hammer, 'move', [p1Moved, p2Spread], [p2Spread], { target: el, timeStamp: 40 });
        feedInput(hammer, 'end', [p1Moved, p2Spread], undefined, { target: el, timeStamp: 50 });

        expect(events).toEqual(['panstart', 'pancancel', 'pinchstart', 'pinchout', 'pinchout', 'pinchend']);
        expect(hammer.session?.curRecognizer?.options.event).toBe('pinch');
    });
});
