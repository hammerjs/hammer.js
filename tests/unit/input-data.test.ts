import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { INPUT_CANCEL, INPUT_END, INPUT_MOVE, INPUT_START } from '../../src/constants.ts';
import { normalizeAngle } from '../../src/geometry.ts';
import { Manager } from '../../src/manager.ts';
import type { PointerFrame, PointerLike } from '../../src/pointer.ts';
import { TapRecognizer } from '../../src/recognizers/tap.ts';
import { GestureSession } from '../../src/session.ts';
import {
    cleanupHitAreas,
    createHitArea,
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
        mgr: { element: EventTarget | null; session: GestureSession | null },
        type: number,
        pointers: PointerLike[],
        changed?: PointerLike[] | null,
        t?: number,
    ): PointerFrame {
        const session = (mgr.session ||= new GestureSession());
        const inp = session.createFrame(type, {
            pointers,
            changedPointers: changed ?? pointers,
            pointerType: 'touch',
            srcEvent: createSrcEvent({ target: el, timeStamp: t }),
        }, mgr.element!);
        session.prevFrame = inp;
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

    it('GestureSession resolves Shadow DOM targets via composedPath and skips it for Light DOM', () => {
        const parent = document.createElement('div');
        const child = document.createElement('span');
        parent.appendChild(child);
        let composedCalls = 0;
        const lightInput = new GestureSession().createFrame(INPUT_MOVE, {
            pointers: [{ clientX: 10, clientY: 10 }],
            changedPointers: [{ clientX: 10, clientY: 10 }],
            pointerType: 'touch',
            srcEvent: createSrcEvent({
                target: child,
                composedPath: () => {
                    composedCalls++;
                    return [child, parent];
                },
            }),
        }, parent);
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
        const inputInside = new GestureSession().createFrame(INPUT_MOVE, {
            pointers: [{ clientX: 10, clientY: 10 }],
            changedPointers: [{ clientX: 10, clientY: 10 }],
            pointerType: 'touch',
            srcEvent: createSrcEvent({ target: host, composedPath: () => fullPath }),
        }, shadowContainer);
        expect(inputInside.target).toBe(shadowLeaf);

        const inputHost = new GestureSession().createFrame(INPUT_MOVE, {
            pointers: [{ clientX: 10, clientY: 10 }],
            changedPointers: [{ clientX: 10, clientY: 10 }],
            pointerType: 'touch',
            srcEvent: createSrcEvent({ target: host, composedPath: () => fullPath }),
        }, host);
        expect(inputHost.target).toBe(shadowLeaf);

        const inputEmptyPath = new GestureSession().createFrame(INPUT_MOVE, {
            pointers: [{ clientX: 10, clientY: 10 }],
            changedPointers: [{ clientX: 10, clientY: 10 }],
            pointerType: 'touch',
            srcEvent: createSrcEvent({ target: shadowLeaf, composedPath: () => [] }),
        }, shadowContainer);
        expect(inputEmptyPath.target).toBe(shadowLeaf);
    });

    it('GestureSession uses monotonic srcEvent.timeStamp and guards zero or backward deltaTime', () => {
        const mgr = { element: el, session: new GestureSession() };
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

    it('GestureSession rebases deltaXY smoothly after partial INPUT_CANCEL and handles missing offsetDelta', () => {
        const session = new GestureSession();
        const stepDelta = (type: number, x: number, y: number) => {
            const pt = [{ clientX: x, clientY: y }];
            const frame = session.createFrame(type, {
                pointers: pt,
                changedPointers: pt,
                pointerType: 'touch',
                srcEvent: createSrcEvent({ timeStamp: 100 }),
            }, el);
            session.prevFrame = frame;
            return frame;
        };

        stepDelta(INPUT_START, 50, 10);
        expect(stepDelta(INPUT_MOVE, 70, 10).deltaX).toBe(20);

        stepDelta(INPUT_CANCEL, 70, 10);
        expect(stepDelta(INPUT_MOVE, 25, 10).deltaX).toBe(20);
        expect(stepDelta(INPUT_MOVE, 30, 10).deltaX).toBe(25);

        const midStream = new GestureSession().createFrame(INPUT_MOVE, {
            pointers: [{ clientX: 40, clientY: 15 }],
            changedPointers: [{ clientX: 40, clientY: 15 }],
            pointerType: 'touch',
            srcEvent: createSrcEvent({ timeStamp: 100 }),
        }, el);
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
        manager.session = new GestureSession();
        const p1 = { pointerId: 1, clientX: 0, clientY: 0 };
        const p2 = { pointerId: 2, clientX: 100, clientY: 0 };
        const p3 = { pointerId: 3, clientX: 0, clientY: 200 };
        feed(manager, INPUT_START, [p1, p2, p3], [p1, p2, p3], 10);
        feed(manager, INPUT_END, [p1, p2, p3], [p1], 20);
        const afterLift = feed(manager, INPUT_MOVE, [p2, p3], [p2], 30);
        expect(Math.abs(afterLift.scale - 1)).toBeLessThan(1e-6);
        expect(Math.abs(afterLift.rotation)).toBeLessThan(1e-6);

        // 3. Lower-ID insertion while zoomed to scale=2 keeps scale smooth without jumping
        manager.session = new GestureSession();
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

    it('session.prevFrame is cleared on final INPUT_END and INPUT_CANCEL', () => {
        manager = new Manager(el, { recognizers: [] });

        dispatchPointerEvent(el, 'start', 10, 10);
        expect(manager.session?.prevFrame).not.toBeNull();
        dispatchPointerEvent(el, 'end', 10, 10);
        expect(manager.session?.prevFrame).toBeNull();

        dispatchPointerEvent(el, 'start', 10, 10);
        dispatchPointerEvent(el, 'cancel', 10, 10);
        expect(manager.session?.prevFrame).toBeNull();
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

    it('3-finger Tap recognizes without distance jump; pointers[1] replacement rebases scale; non-finite coords and throwing gesture listeners are guarded', () => {
        // 1. 3-finger Tap with sequential touchdowns
        manager = new Manager(el, { recognizers: [[TapRecognizer, { pointers: 3 }]] });
        const taps = recordEvents(manager, 'tap');
        const p1 = { pointerId: 1, clientX: 0, clientY: 50 };
        const p2 = { pointerId: 2, clientX: 100, clientY: 50 };
        const p3 = { pointerId: 3, clientX: 200, clientY: 50 };
        feedInput(manager, INPUT_START, [p1], [p1], { target: el, timeStamp: 10 });
        feedInput(manager, INPUT_START, [p1, p2], [p2], { target: el, timeStamp: 15 });
        feedInput(manager, INPUT_START, [p1, p2, p3], [p3], { target: el, timeStamp: 20 });
        expect(manager.session?.prevFrame?.distance).toBe(0);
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
        const replaced = feed(manager, INPUT_MOVE, [a, c], [c], 30);
        expect(Math.abs(replaced.scale - 2)).toBeLessThan(1e-6);
        expect(Math.abs(replaced.rotation)).toBeLessThan(1e-6);

        // 3. Throwing gesture listener still clears session.prevFrame on end phase
        manager.destroy();
        manager = new Manager(el, { recognizers: [[TapRecognizer]] });
        manager.on('tap', () => {
            throw new Error('tap boom');
        });
        feedPoint(manager, INPUT_START, 10, 10, { target: el, timeStamp: 10 });
        expect(() => feedPoint(manager!, INPUT_END, 10, 10, { target: el, timeStamp: 20 })).toThrow('tap boom');
        expect(manager.session?.prevFrame).toBeNull();
    });

    it('re-entrant session replacement inside a listener does not overwrite the new session prevFrame, and overlapping pointers re-anchor once separated', () => {
        manager = new Manager(el, { recognizers: [[TapRecognizer]] });
        let reentrantSession: GestureSession | null = null;
        manager.on('tap', () => {
            // Simulate a synchronous re-entrant pointerdown starting a brand-new session
            feedPoint(manager!, INPUT_START, 80, 80, { target: el, timeStamp: 50 });
            reentrantSession = manager!.session;
        });

        feedPoint(manager, INPUT_START, 10, 10, { target: el, timeStamp: 10 });
        feedPoint(manager, INPUT_END, 10, 10, { target: el, timeStamp: 20 });

        expect(reentrantSession).not.toBeNull();
        expect(manager.session).toBe(reentrantSession);
        expect(manager.session?.prevFrame?.center).toEqual({ x: 80, y: 80 });

        // Overlapping start pointers re-anchor once they separate so subsequent pinch moves scale cleanly
        const session = new GestureSession();
        const overlap = [{ pointerId: 1, clientX: 50, clientY: 50 }, { pointerId: 2, clientX: 50, clientY: 50 }];
        const spread1 = [{ pointerId: 1, clientX: 20, clientY: 50 }, { pointerId: 2, clientX: 80, clientY: 50 }];
        const spread2 = [{ pointerId: 1, clientX: 0, clientY: 50 }, { pointerId: 2, clientX: 120, clientY: 50 }];

        session.prevFrame = session.createFrame(INPUT_START, {
            pointers: overlap, changedPointers: overlap, pointerType: 'touch', srcEvent: createSrcEvent({ timeStamp: 10 }),
        }, el);
        const f1 = session.createFrame(INPUT_MOVE, {
            pointers: spread1, changedPointers: spread1, pointerType: 'touch', srcEvent: createSrcEvent({ timeStamp: 20 }),
        }, el);
        session.prevFrame = f1;
        expect(f1.scale).toBe(1);

        const f2 = session.createFrame(INPUT_MOVE, {
            pointers: spread2, changedPointers: spread2, pointerType: 'touch', srcEvent: createSrcEvent({ timeStamp: 30 }),
        }, el);
        expect(f2.scale).toBe(2);
    });
});
