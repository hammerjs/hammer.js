import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { simulateGesture, utils } from '../helpers/utils.js';

const allGestureEvents = [
    'tap doubletap press',
    'pinch pinchin pinchout pinchstart pinchmove pinchend pinchcancel',
    'rotate rotatestart rotatemove rotateend rotatecancel',
    'pan panstart panmove panup pandown panleft panright panend pancancel',
    'swipe swipeleft swiperight swipeup swipedown',
].join(' ');

const expectedPinchIn = { pinch: true, pinchstart: true, pinchmove: true, pinchend: true, pinchin: true };
const expectedRotate = { rotate: true, rotatestart: true, rotatemove: true, rotateend: true };

describe('Gesture recognition', () => {
    let el;
    let hammer;
    let events;

    async function runSteps(steps) {
        expect.assertions(steps.length);
        for (const step of steps) {
            events = {};
            await simulateGesture(step.gesture, step.target, step.opts);
            expect(events, step.msg).toEqual(step.expected);
        }
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        el = utils.createHitArea();
        hammer = new Hammer(el);
        hammer.get('pinch').set({ enable: true, threshold: 0.1 });
        hammer.get('rotate').set({ enable: true });
        hammer.on(allGestureEvents, (ev) => {
            events[ev.type] = true;
        });
        events = {};
    });

    afterEach(() => {
        hammer?.destroy();
        vi.useRealTimers();
        events = null;
    });

    it('recognize pan, swipe, and reject vertical swipe when only horizontal is allowed', async () => {
        await runSteps([
            {
                gesture: 'pan',
                target: el,
                opts: { duration: 120, deltaX: 25, deltaY: 0 },
                expected: { pan: true, panstart: true, panmove: true, panright: true, panend: true },
                msg: 'recognize pan',
            },
            {
                gesture: 'swipe',
                target: el,
                opts: { duration: 80, deltaX: 200, deltaY: 0 },
                expected: { pan: true, panstart: true, panmove: true, panright: true, panend: true, swipe: true, swiperight: true },
                msg: 'recognize swipe',
            },
            {
                gesture: 'swipe',
                target: el,
                opts: { duration: 80, deltaX: 0, deltaY: 100 },
                expected: {},
                msg: 'ignore vertical swipe when only horizontal is allowed',
            },
        ]);
    });

    it('recognize pinch on single element, child elements, and parent-child elements', async () => {
        const el1 = utils.createHitArea(el);
        const el2 = utils.createHitArea(el);
        await runSteps([
            { gesture: 'pinch', target: el, opts: { duration: 80, scale: 0.5 }, expected: expectedPinchIn, msg: 'recognize pinch' },
            { gesture: 'pinch', target: [el1, el2], opts: { duration: 80, scale: 0.5 }, expected: expectedPinchIn, msg: 'recognize children multitouch pinch' },
            { gesture: 'pinch', target: [el, el1], opts: { duration: 80, scale: 0.5 }, expected: expectedPinchIn, msg: 'recognize parent-child multitouch pinch' },
        ]);
    });

    it('recognize rotate, multitouch rotate, and simultaneous pinch+rotate', async () => {
        const el1 = utils.createHitArea(el);
        await runSteps([
            { gesture: 'rotate', target: el, opts: { duration: 80, scale: 1 }, expected: expectedRotate, msg: 'recognize rotate' },
            { gesture: 'rotate', target: [el, el1], opts: { duration: 80, scale: 1 }, expected: expectedRotate, msg: 'recognize multitouch rotate' },
            {
                gesture: 'pinchRotate',
                target: el,
                opts: { duration: 80, scale: 2 },
                expected: {
                    rotate: true, rotatestart: true, rotatemove: true, rotateend: true,
                    pinch: true, pinchstart: true, pinchmove: true, pinchend: true, pinchout: true,
                },
                msg: 'recognize rotate and pinch simultaneous',
            },
        ]);
    });

    it('press and tap duration thresholds: short hold emits tap, long hold emits press', async () => {
        expect.assertions(2);

        await simulateGesture('press', el, { duration: 150, settleMs: 40 });
        expect(events, 'short press duration recognizes tap instead of press').toEqual({ tap: true });

        events = {};
        await simulateGesture('tap', el, { duration: 270, settleMs: 30 });
        expect(events, 'long tap duration recognizes press instead of tap').toEqual({ press: true });
    });
});
