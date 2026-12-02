import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Manager } from '../../src/manager.ts';
import { Pan } from '../../src/recognizers/pan.ts';
import { Pinch } from '../../src/recognizers/pinch.ts';
import { Press } from '../../src/recognizers/press.ts';
import { Rotate } from '../../src/recognizers/rotate.ts';
import { Tap } from '../../src/recognizers/tap.ts';
import {
    cleanupHitAreas,
    createHitArea,
    dispatchMultiPointerEvent,
    dispatchTap,
    feedInput,
    recordEvents,
} from '../helpers/dom.ts';

describe('Simultaneous recognition', () => {
    let el: HTMLDivElement;
    let hammer: Manager | null = null;

    function setupTapDoubleTap(doubleTapFirst: boolean) {
        if (hammer) {
            hammer.destroy();
        }
        const counts: Record<string, number> = { tap: 0, doubletap: 0 };
        hammer = new Manager(el, { touchAction: 'none' });

        const tap = new Tap();
        const doubleTap = new Tap({ event: 'doubletap', taps: 2 });

        hammer.add(...(doubleTapFirst ? [doubleTap, tap] : [tap, doubleTap]));
        const onTap = (ev: { type: string }) => {
            counts[ev.type]++;
        };
        hammer.on('tap', onTap);
        hammer.on('doubletap', onTap);

        return { counts, tap, doubleTap };
    }

    beforeEach(() => {
        el = createHitArea();
        hammer = null;
    });

    afterEach(() => {
        vi.useRealTimers();
        if (hammer) {
            hammer.destroy();
            hammer = null;
        }
        cleanupHitAreas();
    });

    it('should recognize pinch and pan simultaneously when enabled and stop after dropRecognizeWith', () => {
        hammer = new Manager(el, { touchAction: 'none' });
        hammer.add(new Pan({ threshold: 5, pointers: 2 }));

        const pinch = new Pinch({ threshold: 0, pointers: 2 });
        hammer.add(pinch);
        pinch.recognizeWith(hammer.get('pan')!);

        const panEnds = recordEvents(hammer, 'panend');
        const pinchEnds = recordEvents(hammer, 'pinchend');

        const executeGesture = () => {
            dispatchMultiPointerEvent(el, 'start', [
                { clientX: 0, clientY: 10, identifier: 0, target: el },
                { clientX: 10, clientY: 10, identifier: 1, target: el },
            ]);
            dispatchMultiPointerEvent(el, 'move', [
                { clientX: 10, clientY: 20, identifier: 0, target: el },
                { clientX: 20, clientY: 20, identifier: 1, target: el },
            ]);
            const finalTouches = [
                { clientX: 20, clientY: 30, identifier: 0, target: el },
                { clientX: 40, clientY: 30, identifier: 1, target: el },
            ];
            dispatchMultiPointerEvent(el, 'move', finalTouches);
            dispatchMultiPointerEvent(el, 'end', finalTouches);
        };

        executeGesture();
        expect(panEnds).toHaveLength(1);
        expect(pinchEnds).toHaveLength(1);

        pinch.dropRecognizeWith(hammer.get('pan')!);
        executeGesture();
        expect(panEnds).toHaveLength(2);
        expect(pinchEnds).toHaveLength(1);
    });

    it('first gesture blocks following gestures unless simultaneous or disabled (both Tap/DoubleTap orders)', () => {
        let ctx = setupTapDoubleTap(false);
        dispatchTap(el, 0, 10, 2);
        expect(ctx.counts.tap).toBe(2);
        expect(ctx.counts.doubletap).toBe(0);

        ctx.doubleTap.recognizeWith(ctx.tap);
        dispatchTap(el, 0, 10, 2);
        expect(ctx.counts.tap).toBe(4);
        expect(ctx.counts.doubletap).toBe(1);

        ctx.doubleTap.dropRecognizeWith(ctx.tap);
        ctx.tap.set({ enable: false });
        dispatchTap(el, 0, 10, 2);
        expect(ctx.counts.tap).toBe(4);
        expect(ctx.counts.doubletap).toBe(2);

        ctx = setupTapDoubleTap(true);
        dispatchTap(el, 0, 10, 2);
        expect(ctx.counts.doubletap).toBe(1);
        expect(ctx.counts.tap).toBe(1);

        ctx.doubleTap.recognizeWith(ctx.tap);
        ctx.counts.doubletap = 0;
        ctx.counts.tap = 0;
        dispatchTap(el, 0, 10, 2);
        expect(ctx.counts.doubletap).toBe(1);
        expect(ctx.counts.tap).toBe(2);
    });

    it('dropRecognizeWith removes links symmetrically on both recognizers regardless of registration order', () => {
        hammer = new Manager(el, { touchAction: 'none' });
        const pan = new Pan({ threshold: 5, pointers: 2 });
        hammer.add(pan);
        const pinch = new Pinch({ threshold: 0, pointers: 2 });
        hammer.add(pinch);

        pan.recognizeWith(pinch);
        expect(pan.canRecognizeWith(pinch)).toBe(true);
        expect(pinch.canRecognizeWith(pan)).toBe(true);

        pan.dropRecognizeWith(pinch);
        expect(pan.canRecognizeWith(pinch)).toBe(false);
        expect(pinch.canRecognizeWith(pan)).toBe(false);
        expect(pinch.simultaneous.size).toBe(0);
    });

    it('simultaneous Pan + Rotate never leaks Pan directional events or clamped direction onto Rotate', () => {
        hammer = new Manager(el, { touchAction: 'none' });
        const pan = new Pan({ direction: 'horizontal', threshold: 5, pointers: 2 });
        hammer.add(pan);
        const rotate = new Rotate({ threshold: 0, pointers: 2 });
        hammer.add(rotate);
        rotate.recognizeWith(pan);

        const panDirections: string[] = [];
        const rotateDirections: string[] = [];

        hammer.on('panmove', (ev) => panDirections.push(ev.direction));
        hammer.on('rotatemove', (ev) => rotateDirections.push(ev.direction));

        // Start two fingers horizontally separated
        feedInput(hammer, 'start', [
            { pointerId: 1, clientX: 100, clientY: 100 },
            { pointerId: 2, clientX: 200, clientY: 100 },
        ], undefined, { target: el, timeStamp: 1000 });

        // Move right + rotate slightly in a single pointermove to start both Pan (horizontal) and Rotate
        const p2StartMove = { pointerId: 2, clientX: 230, clientY: 110 };
        feedInput(hammer, 'move', [
            { pointerId: 1, clientX: 100, clientY: 100 },
            p2StartMove,
        ], [p2StartMove], { target: el, timeStamp: 1016 });

        // Now move predominantly downward while rotating: horizontal Pan clamps direction to 'right',
        // whereas simultaneous Rotate must still observe raw 'down' direction.
        const p2DownMove = { pointerId: 2, clientX: 235, clientY: 220 };
        feedInput(hammer, 'move', [
            { pointerId: 1, clientX: 100, clientY: 100 },
            p2DownMove,
        ], [p2DownMove], { target: el, timeStamp: 1032 });

        expect(panDirections).toEqual(['right']);
        expect(rotateDirections).toEqual(['down']);
    });

    it('enforces pairwise recognizeWith compatibility across all active recognizers regardless of order', () => {
        const cases: Array<[('pinch' | 'rotate' | 'pan')[], string[]]> = [
            // Both [pinch, rotate, pan] and [rotate, pinch, pan] activate pinch + rotate and block unlinked pan
            [['pinch', 'rotate', 'pan'], ['pinchstart', 'rotatestart']],
            [['rotate', 'pinch', 'pan'], ['rotatestart', 'pinchstart']],
            // [pinch, pan, rotate] activates pinch + pan and blocks unlinked rotate
            [['pinch', 'pan', 'rotate'], ['pinchstart', 'panstart']],
        ];

        for (const [order, expected] of cases) {
            const pinch = new Pinch({ threshold: 0, pointers: 2 });
            const rotate = new Rotate({ threshold: 0, pointers: 2 });
            const pan = new Pan({ threshold: 5, pointers: 2 });
            // pinch <-> rotate and pinch <-> pan, but NOT rotate <-> pan
            pinch.recognizeWith(rotate, pan);

            const map = { pinch, rotate, pan };
            hammer = new Manager(el, { touchAction: 'none', recognizers: order.map((k) => map[k]) });
            const started = recordEvents(hammer, 'pinchstart rotatestart panstart');

            const p1 = { pointerId: 1, clientX: 100, clientY: 100 };
            const p2 = { pointerId: 2, clientX: 200, clientY: 100 };
            const p2Move = { pointerId: 2, clientX: 250, clientY: 160 };

            feedInput(hammer, 'start', [p1, p2], [p1, p2], { target: el, timeStamp: 1000 });
            // Single pointermove spreads + rotates + translates so all three cross threshold on the same frame
            feedInput(hammer, 'move', [p1, p2Move], [p2Move], { target: el, timeStamp: 1016 });

            expect(started).toEqual(expected);
            hammer.destroy();
            hammer = null;
        }

        // Staggered multi-frame: pinch starts on frame 1, pan on frame 2, then rotation on frame 3
        // must still be blocked by later-registered active pan even though rotate is compatible with pinch
        const pinch = new Pinch({ threshold: 0, pointers: 2 });
        const rotate = new Rotate({ threshold: 0, pointers: 2 });
        const pan = new Pan({ threshold: 5, pointers: 2 });
        pinch.recognizeWith(rotate, pan);
        hammer = new Manager(el, { touchAction: 'none', recognizers: [pinch, rotate, pan] });
        const started = recordEvents(hammer, 'pinchstart rotatestart panstart');

        const p1 = { pointerId: 1, clientX: 100, clientY: 100 };
        const p2 = { pointerId: 2, clientX: 200, clientY: 100 };
        // Frame 1: small horizontal spread (scale changes, center shifts 2px < pan threshold, rotation = 0) -> pinch starts
        const p2Spread = { pointerId: 2, clientX: 204, clientY: 100 };
        // Frame 2: pure horizontal slide (distance > 5, rotation still 0) -> pan starts alongside pinch
        const p2Pan = { pointerId: 2, clientX: 230, clientY: 100 };
        // Frame 3: vertical deflection adds rotation -> rotate (index 1) must be blocked by active pan (index 2)
        const p2Rotate = { pointerId: 2, clientX: 230, clientY: 160 };

        feedInput(hammer, 'start', [p1, p2], [p1, p2], { target: el, timeStamp: 1000 });
        feedInput(hammer, 'move', [p1, p2Spread], [p2Spread], { target: el, timeStamp: 1016 });
        feedInput(hammer, 'move', [p1, p2Pan], [p2Pan], { target: el, timeStamp: 1032 });
        feedInput(hammer, 'move', [p1, p2Rotate], [p2Rotate], { target: el, timeStamp: 1048 });

        expect(started).toEqual(['pinchstart', 'panstart']);
        hammer.destroy();
        hammer = null;

        // Async completeAsync() also checks all active recognizers: pinch <-> pan and pinch <-> press,
        // NOT pan <-> press; once pan activates alongside pinch, pending press timer must be blocked
        vi.useFakeTimers();
        const asyncPinch = new Pinch({ threshold: 0, pointers: 2 });
        const asyncPress = new Press({ pointers: 0, time: 30, threshold: 50 });
        const asyncPan = new Pan({ threshold: 5, pointers: 2 });
        asyncPinch.recognizeWith(asyncPan, asyncPress);
        hammer = new Manager(el, { touchAction: 'none', recognizers: [asyncPinch, asyncPress, asyncPan] });
        const asyncEvents = recordEvents(hammer, 'pinchstart panstart press');

        feedInput(hammer, 'start', [p1, p2], [p1, p2], { target: el, timeStamp: 1000 });
        feedInput(hammer, 'move', [p1, p2Spread], [p2Spread], { target: el, timeStamp: 1010 });
        feedInput(hammer, 'move', [p1, p2Pan], [p2Pan], { target: el, timeStamp: 1020 });
        vi.advanceTimersByTime(40);
        expect(asyncEvents).toEqual(['pinchstart', 'panstart']);
        expect(asyncPress.state).toBe('failed');
    });
});
