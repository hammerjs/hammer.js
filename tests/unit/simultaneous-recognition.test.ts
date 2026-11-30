import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Manager } from '../../src/manager.ts';
import { PanRecognizer } from '../../src/recognizers/pan.ts';
import { PinchRecognizer } from '../../src/recognizers/pinch.ts';
import { TapRecognizer } from '../../src/recognizers/tap.ts';
import {
    cleanupHitAreas,
    createHitArea,
    dispatchMultiPointerEvent,
    dispatchTap,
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

        const tap = new TapRecognizer();
        const doubleTap = new TapRecognizer({ event: 'doubletap', taps: 2 });

        hammer.add(doubleTapFirst ? [doubleTap, tap] : [tap, doubleTap]);
        hammer.on('tap doubletap', (ev) => {
            counts[ev.type]++;
        });

        return { counts, tap, doubleTap };
    }

    beforeEach(() => {
        el = createHitArea();
        hammer = null;
    });

    afterEach(() => {
        if (hammer) {
            hammer.destroy();
            hammer = null;
        }
        cleanupHitAreas();
    });

    it('should recognize pinch and pan simultaneously when enabled and stop after dropRecognizeWith', () => {
        hammer = new Manager(el, { touchAction: 'none' });
        hammer.add(new PanRecognizer({ threshold: 5, pointers: 2 }));

        const pinch = hammer.add(new PinchRecognizer({ threshold: 0, pointers: 2 }));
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
        const pan = hammer.add(new PanRecognizer({ threshold: 5, pointers: 2 }));
        const pinch = hammer.add(new PinchRecognizer({ threshold: 0, pointers: 2 }));

        pan.recognizeWith(pinch);
        expect(pan.canRecognizeWith(pinch)).toBe(true);
        expect(pinch.canRecognizeWith(pan)).toBe(true);

        pan.dropRecognizeWith(pinch);
        expect(pan.canRecognizeWith(pinch)).toBe(false);
        expect(pinch.canRecognizeWith(pan)).toBe(false);
        expect(Object.keys(pinch.simultaneous)).toHaveLength(0);
    });
});
