import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { INPUT_CANCEL, INPUT_END, INPUT_MOVE, INPUT_START } from '../../src/constants.ts';
import {
    computeDeltaXY,
    computeInputData,
    hasSamePrimaryPointerPair,
    normalizeAngle,
} from '../../src/input.ts';
import { Manager } from '../../src/manager.ts';
import { TapRecognizer } from '../../src/recognizers/tap.ts';
import type { HammerInput, HammerSession, PointerLike } from '../../src/types.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    createSrcEvent,
    dispatchPointerEvent,
    feedInput,
    feedPoint,
    recordEvents,
} from '../helpers/dom.ts';

describe('Input Data & Session', () => {
    let el: HTMLDivElement;
    let manager: Manager | null = null;

    function feed(
        mgr: { element: EventTarget | null; session: HammerSession },
        type: number,
        pointers: PointerLike[],
        changed?: PointerLike[] | null,
        t?: number,
    ): HammerInput {
        const inp = createInputData({
            eventType: type,
            pointers,
            changedPointers: changed ?? pointers,
            pointerType: 'touch',
            srcEvent: createSrcEvent({ target: el, timeStamp: t }),
        });
        computeInputData(mgr as Manager, inp);
        mgr.session.prevInput = inp;
        return inp;
    }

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

    it('computeInputData resolves Shadow DOM targets via composedPath and skips it for Light DOM', () => {
        const parent = document.createElement('div');
        const child = document.createElement('span');
        parent.appendChild(child);
        let composedCalls = 0;
        const lightInput = createInputData({
            eventType: INPUT_MOVE,
            pointers: [{ clientX: 10, clientY: 10 }],
            changedPointers: [{ clientX: 10, clientY: 10 }],
            srcEvent: createSrcEvent({
                target: child,
                composedPath: () => {
                    composedCalls++;
                    return [child, parent];
                },
            }),
        });
        computeInputData({ element: parent, session: {} } as unknown as Manager, lightInput);
        expect(composedCalls).toBe(0);
        expect(lightInput.target).toBe(child);

        const outer = document.createElement('div');
        const host = document.createElement('div');
        outer.appendChild(host);
        const shadow = host.attachShadow({ mode: 'open' });
        const shadowContainer = document.createElement('div');
        const shadowLeaf = document.createElement('button');
        shadowContainer.appendChild(shadowLeaf);
        shadow.appendChild(shadowContainer);

        const fullPath = [shadowLeaf, shadowContainer, shadow, host, outer];
        const inputInside = createInputData({
            eventType: INPUT_MOVE,
            pointers: [{ clientX: 10, clientY: 10 }],
            changedPointers: [{ clientX: 10, clientY: 10 }],
            srcEvent: createSrcEvent({ target: host, composedPath: () => fullPath }),
        });
        computeInputData({ element: shadowContainer, session: {} } as unknown as Manager, inputInside);
        expect(inputInside.target).toBe(shadowLeaf);

        const inputHost = createInputData({
            eventType: INPUT_MOVE,
            pointers: [{ clientX: 10, clientY: 10 }],
            changedPointers: [{ clientX: 10, clientY: 10 }],
            srcEvent: createSrcEvent({ target: host, composedPath: () => fullPath }),
        });
        computeInputData({ element: host, session: {} } as unknown as Manager, inputHost);
        expect(inputHost.target).toBe(shadowLeaf);

        const inputEmptyPath = createInputData({
            eventType: INPUT_MOVE,
            pointers: [{ clientX: 10, clientY: 10 }],
            changedPointers: [{ clientX: 10, clientY: 10 }],
            srcEvent: createSrcEvent({ target: shadowLeaf, composedPath: () => [] }),
        });
        computeInputData({ element: shadowContainer, session: {} } as unknown as Manager, inputEmptyPath);
        expect(inputEmptyPath.target).toBe(shadowLeaf);
    });

    it('computeInputData uses monotonic srcEvent.timeStamp and guards zero or backward deltaTime', () => {
        const mgr = { element: el, session: {} as HammerSession };
        const startInput = feed(mgr, INPUT_START, [{ clientX: 10, clientY: 50 }], null, 1000);
        const moveInput = feed(mgr, INPUT_MOVE, [{ clientX: 60, clientY: 20 }], null, 1000);

        expect(startInput.timeStamp).toBe(1000);
        expect(moveInput.timeStamp).toBe(1000);
        expect(moveInput.deltaTime).toBe(0);
        expect(moveInput.velocityX).toBe(0);
        expect(moveInput.velocityY).toBe(0);
        expect(moveInput.speed).toBe(0);

        const forwardMove = feed(mgr, INPUT_MOVE, [{ clientX: 80, clientY: 20 }], null, 1025.5);
        expect(forwardMove.deltaTime).toBe(25.5);

        const backwardMove = feed(mgr, INPUT_MOVE, [{ clientX: 90, clientY: 20 }], null, 990);
        expect(backwardMove.deltaTime).toBe(0);
    });

    it('computeDeltaXY rebases smoothly after partial INPUT_CANCEL and handles missing offsetDelta', () => {
        const session: HammerSession = {};
        const stepDelta = (type: number, x: number, y: number) => {
            const inp = createInputData({ eventType: type, center: { x, y } });
            computeDeltaXY(session, inp);
            session.prevInput = inp;
            return inp;
        };

        stepDelta(INPUT_START, 50, 10);
        expect(stepDelta(INPUT_MOVE, 70, 10).deltaX).toBe(20);

        stepDelta(INPUT_CANCEL, 70, 10);
        expect(stepDelta(INPUT_MOVE, 25, 10).deltaX).toBe(20);
        expect(stepDelta(INPUT_MOVE, 30, 10).deltaX).toBe(25);

        const midStream = createInputData({ eventType: INPUT_MOVE, center: { x: 40, y: 15 } });
        computeDeltaXY({}, midStream);
        expect(midStream.deltaX).toBe(0);
        expect(midStream.deltaY).toBe(0);
    });

    it('session.firstMultiple clears on lift-and-retouch, rebases on 3->2 liftoff and lower-ID insertion, and guards empty pointers/normalizeAngle(-0)', () => {
        manager = new Manager(el, { recognizers: [] });

        // 1. Lift-and-retouch without 1-finger move clears stale firstMultiple
        const f1 = { pointerId: 1, clientX: 0, clientY: 0 };
        const f2Start = { pointerId: 2, clientX: 100, clientY: 0 };
        const f2Moved = { pointerId: 2, clientX: 0, clientY: 200 };
        const f3 = { pointerId: 3, clientX: 0, clientY: 200 };
        feed(manager, INPUT_START, [f1], [f1], 10);
        feed(manager, INPUT_START, [f1, f2Start], [f2Start], 20);
        feed(manager, INPUT_MOVE, [f1, f2Moved], [f2Moved], 30);

        const liftOut = feed(manager, INPUT_END, [f1, f2Moved], [f2Moved], 40);
        expect(liftOut.scale).toBe(2);
        expect(Math.round(liftOut.rotation)).toBe(90);

        const retouchOut = feed(manager, INPUT_START, [f1, f3], [f3], 50);
        expect(retouchOut.scale).toBe(1);
        expect(retouchOut.rotation).toBe(0);

        // 2. 3 fingers down, lift pointer 0 with 0px movement -> scale stays 1 and rotation stays 0
        manager.session = {};
        const p1 = { pointerId: 1, clientX: 0, clientY: 0 };
        const p2 = { pointerId: 2, clientX: 100, clientY: 0 };
        const p3 = { pointerId: 3, clientX: 0, clientY: 200 };
        feed(manager, INPUT_START, [p1, p2, p3], [p1, p2, p3], 10);
        feed(manager, INPUT_END, [p1, p2, p3], [p1], 20);
        const afterLift = feed(manager, INPUT_MOVE, [p2, p3], [p2], 30);
        expect(Math.abs(afterLift.scale - 1)).toBeLessThan(1e-6);
        expect(Math.abs(afterLift.rotation)).toBeLessThan(1e-6);

        // 3. Lower-ID insertion while zoomed to scale=2 keeps scale smooth without jumping
        manager.session = {};
        const a = { pointerId: 2, clientX: 0, clientY: 0 };
        const b1 = { pointerId: 3, clientX: 50, clientY: 0 };
        const b2 = { pointerId: 3, clientX: 100, clientY: 0 };
        const low = { pointerId: 1, clientX: 0, clientY: 200 };
        feed(manager, INPUT_START, [a, b1], [a, b1], 10);
        const zoomed = feed(manager, INPUT_MOVE, [a, b2], [b2], 20);
        expect(Math.abs(zoomed.scale - 2)).toBeLessThan(1e-6);
        const inserted = feed(manager, INPUT_START, [low, a, b2], [low], 30);
        expect(Math.abs(inserted.scale - 2)).toBeLessThan(1e-6);
        expect(Math.abs(inserted.rotation)).toBeLessThan(1e-6);

        // 4. Empty pointers array does not throw when firstMultiple was active
        const emptyOut = feed(manager, INPUT_CANCEL, [], [], 40);
        expect(emptyOut.scale).toBe(1);

        // 5. normalizeAngle(-0) returns +0
        expect(1 / normalizeAngle(-0)).toBe(Number.POSITIVE_INFINITY);
    });

    it('session.prevInput is cleared on final INPUT_END and INPUT_CANCEL', () => {
        manager = new Manager(el, { recognizers: [] });

        dispatchPointerEvent(el, 'start', 10, 10);
        expect(manager.session.prevInput).not.toBeNull();
        dispatchPointerEvent(el, 'end', 10, 10);
        expect(manager.session.prevInput).toBeNull();

        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'cancel', 10, 10);
        expect(manager.session.prevInput).toBeNull();
    });

    it('distance and angle remain coherent with rebased deltaX/deltaY after 2->1 liftoff', () => {
        manager = new Manager(el, { recognizers: [] });

        const f1 = { pointerId: 1, clientX: 10, clientY: 50 };
        const f2 = { pointerId: 2, clientX: 200, clientY: 50 };
        feed(manager, INPUT_START, [f1, f2], [f1, f2], 10);
        feed(manager, INPUT_END, [f1, f2], [f1], 20);

        const twitch = feed(manager, INPUT_MOVE, [{ pointerId: 2, clientX: 200.5, clientY: 50 }], null, 30);
        expect(twitch.deltaX).toBe(0);
        expect(twitch.distance).toBe(0);

        const smallMove = feed(manager, INPUT_MOVE, [{ pointerId: 2, clientX: 201, clientY: 50 }], null, 40);
        expect(Math.abs(smallMove.distance - 0.5)).toBeLessThan(1e-6);

        const backMove = feed(manager, INPUT_MOVE, [{ pointerId: 2, clientX: 100.5, clientY: 50 }], null, 50);
        expect(Math.abs(backMove.distance - 100)).toBeLessThan(1e-6);
        expect(Math.round(backMove.angle)).toBe(180);
    });

    it('3-finger Tap recognizes without distance jump; pointers[1] replacement rebases scale; non-finite coords and throwing hammer.input listeners are guarded', () => {
        // 1. 3-finger Tap with sequential touchdowns
        manager = new Manager(el, { recognizers: [[TapRecognizer, { pointers: 3 }]] });
        const taps = recordEvents(manager, 'tap');
        const p1 = { pointerId: 1, clientX: 0, clientY: 50 };
        const p2 = { pointerId: 2, clientX: 100, clientY: 50 };
        const p3 = { pointerId: 3, clientX: 200, clientY: 50 };
        feedInput(manager, INPUT_START, [p1], [p1], { target: el, timeStamp: 10 });
        feedInput(manager, INPUT_START, [p1, p2], [p2], { target: el, timeStamp: 15 });
        feedInput(manager, INPUT_START, [p1, p2, p3], [p3], { target: el, timeStamp: 20 });
        expect(manager.session.prevInput?.distance).toBe(0);
        feedInput(manager, INPUT_END, [p1, p2, p3], [p1, p2, p3], { target: el, timeStamp: 40 });
        expect(taps).toHaveLength(1);
        manager.destroy();

        // 2. Mutation-probe coverage: replacing pointers[1] while keeping pointers[0]
        manager = new Manager(el, { recognizers: [] });
        const a = { pointerId: 1, clientX: 0, clientY: 0 };
        const b1 = { pointerId: 2, clientX: 50, clientY: 0 };
        const b2 = { pointerId: 2, clientX: 100, clientY: 0 };
        const c = { pointerId: 3, clientX: 0, clientY: 200 };
        feed(manager, INPUT_START, [a, b1], [a, b1], 10);
        const zoomed = feed(manager, INPUT_MOVE, [a, b2], [b2], 20);
        expect(Math.abs(zoomed.scale - 2)).toBeLessThan(1e-6);
        expect(hasSamePrimaryPointerPair([a, b2], [a, c])).toBe(false);
        const replaced = feed(manager, INPUT_MOVE, [a, c], [c], 30);
        expect(Math.abs(replaced.scale - 2)).toBeLessThan(1e-6);
        expect(Math.abs(replaced.rotation)).toBeLessThan(1e-6);

        // 3. computeDeltaXY guards non-finite coordinates without poisoning offsetDelta
        const nanSession: HammerSession = {};
        const badStart = createInputData({
            eventType: INPUT_START,
            center: { x: Number.NaN, y: Number.POSITIVE_INFINITY },
        });
        computeDeltaXY(nanSession, badStart);
        nanSession.prevInput = badStart;
        expect(badStart.deltaX).toBe(0);
        expect(badStart.deltaY).toBe(0);
        const nextOk = createInputData({ eventType: INPUT_MOVE, center: { x: 15, y: 20 } });
        computeDeltaXY(nanSession, nextOk);
        expect(Number.isFinite(nextOk.deltaX) && Number.isFinite(nextOk.deltaY)).toBe(true);

        // 4. Overflowing pointer distance keeps rotation finite
        manager.session = {};
        const hugeA = { pointerId: 1, clientX: -1e308, clientY: 0 };
        const hugeB = { pointerId: 2, clientX: 1e308, clientY: 0 };
        feed(manager, INPUT_START, [hugeA, hugeB], [hugeA, hugeB], 10);
        const hugeMove = feed(manager, INPUT_MOVE, [hugeA, { pointerId: 2, clientX: 1e308, clientY: 10 }], null, 20);
        expect(Number.isFinite(hugeMove.rotation)).toBe(true);

        // 5. Throwing hammer.input listener still clears session.prevInput on end phase
        manager.session = {};
        manager.on('hammer.input', (ev) => {
            if (ev.phase === 'end' || ev.phase === 'cancel') {
                throw new Error('hammer.input boom');
            }
        });
        feedPoint(manager, INPUT_START, 10, 10, { target: el, timeStamp: 10 });
        expect(() => feedPoint(manager!, INPUT_END, 10, 10, { target: el, timeStamp: 20 })).toThrow('hammer.input boom');
        expect(manager.session.prevInput).toBeNull();
    });
});
