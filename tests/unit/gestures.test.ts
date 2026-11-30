import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Hammer } from '../../src/hammer.ts';
import type { Manager } from '../../src/manager.ts';
import {
    cleanupHitAreas,
    createHitArea,
    simulateDoubleTap,
    simulateHold,
    simulateMotion,
} from '../helpers/dom.ts';

const allGestureEvents = [
    'tap doubletap press',
    'pinch pinchin pinchout pinchstart pinchmove pinchend pinchcancel',
    'rotate rotatestart rotatemove rotateend rotatecancel',
    'pan panstart panmove panup pandown panleft panright panend pancancel',
    'swipe swipeleft swiperight swipeup swipedown',
].join(' ');

const expectedPinchIn = { pinch: true, pinchstart: true, pinchmove: true, pinchend: true, pinchin: true };
const expectedRotate = { rotate: true, rotatestart: true, rotatemove: true, rotateend: true };

describe('Gesture recognition (default Hammer preset)', () => {
    let el: HTMLDivElement;
    let hammer: Manager;
    let events: Record<string, boolean>;

    beforeEach(() => {
        el = createHitArea();
        hammer = new Hammer(el);
        hammer.get('pinch')?.set({ enable: true, threshold: 0.1 });
        hammer.get('rotate')?.set({ enable: true });
        events = {};
        hammer.on(allGestureEvents, (ev) => {
            events[ev.type] = true;
        });
    });

    afterEach(() => {
        hammer.destroy();
        cleanupHitAreas();
    });

    it('recognizes pan, swipe, and rejects vertical swipe when only horizontal is allowed', async () => {
        await simulateMotion(el, { duration: 120, deltaX: 25, deltaY: 0 });
        expect(events).toEqual({ pan: true, panstart: true, panmove: true, panright: true, panend: true });

        events = {};
        await simulateMotion(el, { duration: 80, deltaX: 200, deltaY: 0, easing: 'cubic' });
        expect(events).toEqual({
            pan: true,
            panstart: true,
            panmove: true,
            panright: true,
            panend: true,
            swipe: true,
            swiperight: true,
        });

        events = {};
        await simulateMotion(el, { duration: 80, deltaX: 0, deltaY: 100, easing: 'cubic' });
        expect(events).toEqual({});
    });

    it('recognizes pinch on single element, child elements, and parent-child elements', async () => {
        const el1 = createHitArea(el);
        const el2 = createHitArea(el);

        await simulateMotion(el, { pos: [300, 300], duration: 80, scale: 0.5, radius: 100, touches: 2 });
        expect(events).toEqual(expectedPinchIn);

        events = {};
        await simulateMotion([el1, el2], { pos: [300, 300], duration: 80, scale: 0.5, radius: 100, touches: 2 });
        expect(events).toEqual(expectedPinchIn);

        events = {};
        await simulateMotion([el, el1], { pos: [300, 300], duration: 80, scale: 0.5, radius: 100, touches: 2 });
        expect(events).toEqual(expectedPinchIn);
    });

    it('recognizes rotate, multitouch rotate, and simultaneous pinch+rotate', async () => {
        const el1 = createHitArea(el);

        await simulateMotion(el, { pos: [300, 300], duration: 80, rotation: 180, scale: 1, touches: 2 });
        expect(events).toEqual(expectedRotate);

        events = {};
        await simulateMotion([el, el1], { pos: [300, 300], duration: 80, rotation: 180, scale: 1, touches: 2 });
        expect(events).toEqual(expectedRotate);

        events = {};
        await simulateMotion(el, { pos: [300, 300], duration: 80, rotation: 180, radius: 100, scale: 2, touches: 2 });
        expect(events).toEqual({
            rotate: true,
            rotatestart: true,
            rotatemove: true,
            rotateend: true,
            pinch: true,
            pinchstart: true,
            pinchmove: true,
            pinchend: true,
            pinchout: true,
        });
    });

    it('distinguishes short hold (tap) from long hold (press) and recognizes doubletap', async () => {
        await simulateHold(el, { duration: 150 });
        expect(events).toEqual({ tap: true });

        events = {};
        await simulateHold(el, { duration: 270 });
        expect(events).toEqual({ press: true });

        events = {};
        await simulateDoubleTap(el);
        expect(events.doubletap).toBe(true);
    });
});
