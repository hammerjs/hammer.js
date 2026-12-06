import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { simulateGesture, utils } from '../helpers/utils.js';

describe('Nested gesture recognizers', () => {
    let managers;

    function track(mgr) {
        managers.push(mgr);
        return mgr;
    }

    function createNestedPair(childRec, parentRecs) {
        const parent = utils.createHitArea();
        const child = utils.createHitArea(parent);
        const hammerParent = track(new Hammer.Manager(parent, { touchAction: 'none' }));
        const hammerChild = track(new Hammer.Manager(child, { touchAction: 'none' }));

        hammerChild.add(childRec);
        hammerParent.add(parentRecs);
        return { parent, child, hammerParent, hammerChild };
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        managers = [];
    });

    afterEach(() => {
        while (managers.length) {
            managers.pop().destroy();
        }
        vi.useRealTimers();
    });

    it('Tap Child + Pan/Swipe Parent: tap fires only on child; swipe/pan fires only on parent with child target', async () => {
        const pan = new Hammer.Pan({ direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5, pointers: 1 });
        const swipe = new Hammer.Swipe({ direction: Hammer.DIRECTION_HORIZONTAL, threshold: 20, velocity: 0.3 });
        swipe.recognizeWith(pan);
        const rig = createNestedPair(new Hammer.Tap(), [pan, swipe]);

        const childTaps = [];
        const parentEvents = [];
        rig.hammerChild.on('tap', (ev) => childTaps.push({ type: ev.type, target: ev.target }));
        rig.hammerParent.on('panstart panleft panend swipe swipeleft', (ev) => {
            parentEvents.push({ type: ev.type, target: ev.target });
        });

        // 1. Tap on child fires child tap without triggering parent pan/swipe
        utils.dispatchTap(rig.child, 50, 50);
        expect(childTaps, 'tap on child fires child tap with target === child').toEqual([{ type: 'tap', target: rig.child }]);
        expect(parentEvents, 'tap on child does not trigger parent pan or swipe').toEqual([]);

        // 2. Fast leftward swipe starting on child fires parent pan + swipeleft before swipe without child tap
        childTaps.length = 0;
        await simulateGesture('swipe', rig.child, { duration: 60, deltaX: -180, deltaY: 0 });
        expect(childTaps, 'swipe/pan starting on child does not fire child tap').toEqual([]);
        const types = parentEvents.map((e) => e.type);
        expect(types[0], 'parent starts with panstart').toBe('panstart');
        expect(types, 'parent receives panleft').toContain('panleft');
        expect(types, 'parent emits swipeleft before swipe').toContain('swipeleft');
        expect(types.indexOf('swipeleft'), 'swipeleft precedes base swipe').toBeLessThan(types.indexOf('swipe'));
        expect(types, 'parent finishes pan lifecycle with panend').toContain('panend');
        expect(parentEvents[0].target, 'parent panstart retains originating child target').toBe(rig.child);
    });

    it('Press Child + Pan Parent: hold stays silent on parent Pan, and press followed by drag triggers both without child pressup', () => {
        const period = 40;
        const pressOnly = createNestedPair(new Hammer.Press({ time: period }), [new Hammer.Pan({ threshold: 5, pointers: 1 })]);
        const pressAndPan = createNestedPair(new Hammer.Press({ time: period }), [new Hammer.Pan({ threshold: 5, pointers: 1 })]);

        const childPress1 = utils.recordEvents(pressOnly.hammerChild, 'press pressup');
        const parentPan1 = utils.recordEvents(pressOnly.hammerParent, 'panstart panmove panend');
        const childPress2 = utils.recordEvents(pressAndPan.hammerChild, 'press pressup');
        const parentPan2 = utils.recordEvents(pressAndPan.hammerParent, 'panstart panright panmove panend');

        utils.dispatchTouchEvent(pressOnly.child, 'start', 0, 10, 10);
        utils.dispatchTouchEvent(pressAndPan.child, 'start', 0, 10, 20);

        vi.advanceTimersByTime(period + 30);

        utils.dispatchTouchEvent(pressOnly.child, 'end', 0, 10, 10);

        utils.dispatchTouchEvent(pressAndPan.child, 'move', 10, 10, 20);
        utils.dispatchTouchEvent(pressAndPan.child, 'move', 20, 10, 20);
        utils.dispatchTouchEvent(pressAndPan.child, 'move', 30, 10, 20);
        utils.dispatchTouchEvent(pressAndPan.child, 'end', 30, 10, 20);

        expect(childPress1, 'stationary hold emits press and pressup on child').toEqual(['press', 'pressup']);
        expect(parentPan1, 'stationary hold does not trigger parent pan').toEqual([]);
        expect(childPress2, 'dragging after press suppresses child pressup').toEqual(['press']);
        expect(parentPan2[0], 'parent pan starts once drag exceeds threshold').toBe('panstart');
        expect(parentPan2[parentPan2.length - 1], 'parent pan ends on pointer release').toBe('panend');
        expect(parentPan2, 'parent receives panright').toContain('panright');
    });

    it('isolates child stop() from parent manager and composes nested managers across an open ShadowRoot', () => {
        // 1. child.stop(true) does not stop parent manager
        const rig = createNestedPair(
            new Hammer.Pan({ direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5 }),
            [new Hammer.Pan({ direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5 })],
        );
        const childEvents = [];
        const parentEvents = utils.recordEvents(rig.hammerParent, 'panstart panmove panend');
        rig.hammerChild.on('panstart panmove panend', (ev) => {
            childEvents.push(ev.type);
            if (ev.type === 'panstart') {
                rig.hammerChild.stop(true);
            }
        });
        utils.dispatchTouchEvent(rig.child, 'start', 10, 10);
        utils.dispatchTouchEvent(rig.child, 'move', 30, 10);
        utils.dispatchTouchEvent(rig.child, 'move', 60, 10);
        utils.dispatchTouchEvent(rig.child, 'end', 60, 10);
        expect(childEvents, 'child stops immediately after panstart').toEqual(['panstart']);
        expect(parentEvents, 'parent completes pan lifecycle independently').toEqual(['panstart', 'panmove', 'panend']);

        // 2. Open Shadow DOM: child inside shadowRoot and parent on host both receive composed tap in child-then-host order
        const host = utils.createHitArea();
        const shadow = host.attachShadow({ mode: 'open' });
        const inner = document.createElement('div');
        shadow.appendChild(inner);
        const hostMgr = track(new Hammer.Manager(host, { recognizers: [[Hammer.Tap]] }));
        const innerMgr = track(new Hammer.Manager(inner, { recognizers: [[Hammer.Tap]] }));
        const order = [];
        innerMgr.on('tap', (ev) => order.push(['inner', ev.target]));
        hostMgr.on('tap', (ev) => order.push(['host', ev.target]));

        utils.dispatchTap(inner, 25, 25);
        expect(order, 'composed tap fires inner then host with resolved inner target').toEqual([
            ['inner', inner],
            ['host', inner],
        ]);
    });
});
