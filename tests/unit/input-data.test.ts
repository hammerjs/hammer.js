import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Manager } from '../../src/manager.ts';
import type { GestureFrame } from '../../src/gesture_session.ts';
import { Tap } from '../../src/recognizers/tap.ts';
import { GestureSession } from '../../src/gesture_session.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createSrcEvent,
    feedInput,
    feedPoint,
} from '../helpers/dom.ts';
import type { TestPointer } from '../helpers/dom.ts';

describe('Input Data & Session', () => {
    let el: HTMLDivElement;
    let manager: Manager | null = null;

    function feedSession(
        session: GestureSession,
        phase: 'start' | 'move' | 'end' | 'cancel',
        pointers: TestPointer[],
        changed?: TestPointer[] | null,
        t?: number,
    ): GestureFrame {
        const timeStamp = t ?? performance.now();
        return session.createFrame(phase, {
            pointers: pointers as PointerEvent[],
            changedPointers: (changed ?? pointers) as PointerEvent[],
            timeStamp,
            srcEvent: createSrcEvent({ target: el, timeStamp }),
        }, el);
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
        const lightInput = new GestureSession().createFrame('move', {
            pointers: [{ clientX: 10, clientY: 10 }] as PointerEvent[],
            changedPointers: [{ clientX: 10, clientY: 10 }] as PointerEvent[],
            timeStamp: 100,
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
        const inputInside = new GestureSession().createFrame('move', {
            pointers: [{ clientX: 10, clientY: 10 }] as PointerEvent[],
            changedPointers: [{ clientX: 10, clientY: 10 }] as PointerEvent[],
            timeStamp: 100,
            srcEvent: createSrcEvent({ target: host, composedPath: () => fullPath }),
        }, shadowContainer);
        expect(inputInside.target).toBe(shadowLeaf);

        const inputHost = new GestureSession().createFrame('move', {
            pointers: [{ clientX: 10, clientY: 10 }] as PointerEvent[],
            changedPointers: [{ clientX: 10, clientY: 10 }] as PointerEvent[],
            timeStamp: 100,
            srcEvent: createSrcEvent({ target: host, composedPath: () => fullPath }),
        }, host);
        expect(inputHost.target).toBe(shadowLeaf);

        const inputEmptyPath = new GestureSession().createFrame('move', {
            pointers: [{ clientX: 10, clientY: 10 }] as PointerEvent[],
            changedPointers: [{ clientX: 10, clientY: 10 }] as PointerEvent[],
            timeStamp: 100,
            srcEvent: createSrcEvent({ target: shadowLeaf, composedPath: () => [] }),
        }, shadowContainer);
        expect(inputEmptyPath.target).toBe(shadowLeaf);
    });

    it('GestureSession uses monotonic PointerSnapshot.timeStamp and guards zero or backward deltaTime', () => {
        const session = new GestureSession();
        const startInput = feedSession(session, 'start', [{ clientX: 10, clientY: 50 }], null, 1000);
        const moveInput = feedSession(session, 'move', [{ clientX: 60, clientY: 20 }], null, 1000);

        expect(startInput.timeStamp).toBe(1000);
        expect(moveInput.timeStamp).toBe(1000);
        expect(moveInput.deltaTime).toBe(0);
        expect(moveInput.velocityX).toBe(0);
        expect(moveInput.velocityY).toBe(0);
        expect(moveInput.speed).toBe(0);

        const forwardMove = feedSession(session, 'move', [{ clientX: 80, clientY: 20 }], null, 1025.5);
        expect(forwardMove.deltaTime).toBe(25.5);

        const backwardMove = feedSession(session, 'move', [{ clientX: 90, clientY: 20 }], null, 990);
        expect(backwardMove.deltaTime).toBe(0);
    });

    it('GestureSession rebases deltaXY smoothly after partial cancel and handles mid-stream start', () => {
        const session = new GestureSession();
        const p1 = { pointerId: 1, clientX: 50, clientY: 10 };
        const p2 = { pointerId: 2, clientX: 90, clientY: 10 };

        feedSession(session, 'start', [p1, p2], [p1, p2], 100);
        expect(feedSession(session, 'move', [{ pointerId: 1, clientX: 70, clientY: 10 }, { pointerId: 2, clientX: 110, clientY: 10 }], null, 110).deltaX).toBe(20);

        // Partial cancel (1 of 2 pointers cancels): deltaX rebases seamlessly around remaining pointer
        feedSession(session, 'cancel', [{ pointerId: 1, clientX: 70, clientY: 10 }, { pointerId: 2, clientX: 110, clientY: 10 }], [{ pointerId: 2, clientX: 110, clientY: 10 }], 120);
        expect(feedSession(session, 'move', [{ pointerId: 1, clientX: 25, clientY: 10 }], null, 130).deltaX).toBe(20);
        expect(feedSession(session, 'move', [{ pointerId: 1, clientX: 30, clientY: 10 }], null, 140).deltaX).toBe(25);

        const midStream = new GestureSession().createFrame('move', {
            pointers: [{ clientX: 40, clientY: 15 }] as PointerEvent[],
            changedPointers: [{ clientX: 40, clientY: 15 }] as PointerEvent[],
            timeStamp: 100,
            srcEvent: createSrcEvent({ timeStamp: 100 }),
        }, el);
        expect(midStream.deltaX).toBe(0);
        expect(midStream.deltaY).toBe(0);
    });

    it('GestureSession clears multi-touch on lift-and-retouch and rebases on 3->2 liftoff and lower-ID insertion', () => {
        // 1. Lift-and-retouch without 1-finger move clears stale multi-touch baseline
        let session = new GestureSession();
        const f1 = { pointerId: 1, clientX: 0, clientY: 0 };
        const f2Start = { pointerId: 2, clientX: 100, clientY: 0 };
        const f2Moved = { pointerId: 2, clientX: 0, clientY: 200 };
        const f3 = { pointerId: 3, clientX: 0, clientY: 200 };
        feedSession(session, 'start', [f1], [f1], 10);
        feedSession(session, 'start', [f1, f2Start], [f2Start], 20);
        feedSession(session, 'move', [f1, f2Moved], [f2Moved], 30);

        const liftOut = feedSession(session, 'end', [f1, f2Moved], [f2Moved], 40);
        expect(liftOut.scale).toBe(2);
        expect(Math.round(liftOut.rotation)).toBe(90);

        const retouchOut = feedSession(session, 'start', [f1, f3], [f3], 50);
        expect(retouchOut.scale).toBe(1);
        expect(retouchOut.rotation).toBe(0);

        // 2. 3 fingers down, lift pointer 0 with 0px movement -> scale stays 1 and rotation stays 0
        session = new GestureSession();
        const p1 = { pointerId: 1, clientX: 0, clientY: 0 };
        const p2 = { pointerId: 2, clientX: 100, clientY: 0 };
        const p3 = { pointerId: 3, clientX: 0, clientY: 200 };
        feedSession(session, 'start', [p1, p2, p3], [p1, p2, p3], 10);
        feedSession(session, 'end', [p1, p2, p3], [p1], 20);
        const afterLift = feedSession(session, 'move', [p2, p3], [p2], 30);
        expect(Math.abs(afterLift.scale - 1)).toBeLessThan(1e-6);
        expect(Math.abs(afterLift.rotation)).toBeLessThan(1e-6);

        // 3. Lower-ID insertion while zoomed to scale=2 keeps scale smooth without jumping
        session = new GestureSession();
        const a = { pointerId: 2, clientX: 0, clientY: 0 };
        const b1 = { pointerId: 3, clientX: 50, clientY: 0 };
        const b2 = { pointerId: 3, clientX: 100, clientY: 0 };
        const low = { pointerId: 1, clientX: 0, clientY: 200 };
        feedSession(session, 'start', [a, b1], [a, b1], 10);
        const zoomed = feedSession(session, 'move', [a, b2], [b2], 20);
        expect(Math.abs(zoomed.scale - 2)).toBeLessThan(1e-6);
        const inserted = feedSession(session, 'start', [low, a, b2], [low], 30);
        expect(Math.abs(inserted.scale - 2)).toBeLessThan(1e-6);
        expect(Math.abs(inserted.rotation)).toBeLessThan(1e-6);
    });

    it('GestureSession.isActive() clears on final end and cancel', () => {
        const session = new GestureSession();
        const pt = [{ pointerId: 1, clientX: 10, clientY: 10 }];

        expect(session.isActive()).toBe(false);
        feedSession(session, 'start', pt, pt, 10);
        expect(session.isActive()).toBe(true);
        feedSession(session, 'end', pt, pt, 20);
        expect(session.isActive()).toBe(false);

        feedSession(session, 'start', pt, pt, 30);
        expect(session.isActive()).toBe(true);
        feedSession(session, 'cancel', pt, pt, 40);
        expect(session.isActive()).toBe(false);
    });

    it('distance and angle remain coherent with rebased deltaX/deltaY after 2->1 liftoff', () => {
        const session = new GestureSession();
        const f1 = { pointerId: 1, clientX: 10, clientY: 50 };
        const f2 = { pointerId: 2, clientX: 200, clientY: 50 };
        feedSession(session, 'start', [f1, f2], [f1, f2], 10);
        feedSession(session, 'end', [f1, f2], [f1], 20);

        const twitch = feedSession(session, 'move', [{ pointerId: 2, clientX: 200.5, clientY: 50 }], null, 30);
        expect(twitch.deltaX).toBe(0);
        expect(twitch.distance).toBe(0);

        const smallMove = feedSession(session, 'move', [{ pointerId: 2, clientX: 201, clientY: 50 }], null, 40);
        expect(Math.abs(smallMove.distance - 0.5)).toBeLessThan(1e-6);

        const backMove = feedSession(session, 'move', [{ pointerId: 2, clientX: 100.5, clientY: 50 }], null, 50);
        expect(Math.abs(backMove.distance - 100)).toBeLessThan(1e-6);
        expect(Math.round(backMove.angle)).toBe(180);

        // Re-anchor frame preserves exact prevFrame.deltaX/deltaY without 1-ULP rounding noise flipping direction
        const rebaseSession = new GestureSession();
        const a = { pointerId: 1, clientX: 0, clientY: 0 };
        const b = { pointerId: 2, clientX: 10, clientY: 0 };
        const c0 = { pointerId: 3, clientX: 20, clientY: 0 };
        const c1 = { pointerId: 3, clientX: 20, clientY: 1 };
        feedSession(rebaseSession, 'start', [a, b, c0], [a, b, c0], 10);
        const moved3 = feedSession(rebaseSession, 'move', [a, b, c1], [c1], 20);
        expect(moved3.deltaY).toBe(1 / 3);
        const lifted3 = feedSession(rebaseSession, 'end', [a, b, c1], [c1], 200);
        expect(lifted3.direction).toBe('none');
        const reanchored = feedSession(
            rebaseSession,
            'move',
            [{ pointerId: 1, clientX: 0, clientY: 100 }, { pointerId: 2, clientX: 10, clientY: 100 }],
            [{ pointerId: 1, clientX: 0, clientY: 100 }],
            210,
        );
        expect(reanchored.deltaY).toBe(lifted3.deltaY);
        expect(reanchored.direction).toBe('none');
        // Subsequent stationary move after re-anchor must also avoid 1-ULP drift into velocity or direction
        const stationaryAfterReanchor = feedSession(
            rebaseSession,
            'move',
            [{ pointerId: 1, clientX: 0, clientY: 100 }, { pointerId: 2, clientX: 10, clientY: 100 }],
            [{ pointerId: 1, clientX: 0, clientY: 100 }],
            220,
        );
        expect(stationaryAfterReanchor.deltaY).toBe(lifted3.deltaY);
        expect(stationaryAfterReanchor.velocityY).toBe(0);
        expect(stationaryAfterReanchor.direction).toBe('none');
    });

    it('3-finger Tap recognizes without distance jump; pointers[1] replacement rebases scale; throwing gesture listeners leave subsequent gestures healthy', () => {
        // 1. 3-finger Tap with sequential touchdowns
        manager = new Manager(el, { recognizers: [new Tap({ pointers: 3 })] });
        const tapDistances: number[] = [];
        manager.on('tap', (ev) => {
            tapDistances.push(ev.distance);
        });
        const p1 = { pointerId: 1, clientX: 0, clientY: 50 };
        const p2 = { pointerId: 2, clientX: 100, clientY: 50 };
        const p3 = { pointerId: 3, clientX: 200, clientY: 50 };
        feedInput(manager, 'start', [p1], [p1], { target: el, timeStamp: 10 });
        feedInput(manager, 'start', [p1, p2], [p2], { target: el, timeStamp: 15 });
        feedInput(manager, 'start', [p1, p2, p3], [p3], { target: el, timeStamp: 20 });
        feedInput(manager, 'end', [p1, p2, p3], [p1, p2, p3], { target: el, timeStamp: 40 });
        expect(tapDistances).toEqual([0]);
        manager.destroy();

        // 2. Mutation-probe coverage: replacing pointers[1] while keeping pointers[0]
        const session = new GestureSession();
        const a = { pointerId: 1, clientX: 0, clientY: 0 };
        const b1 = { pointerId: 2, clientX: 50, clientY: 0 };
        const b2 = { pointerId: 2, clientX: 100, clientY: 0 };
        const c = { pointerId: 3, clientX: 0, clientY: 200 };
        feedSession(session, 'start', [a, b1], [a, b1], 10);
        const zoomed = feedSession(session, 'move', [a, b2], [b2], 20);
        expect(Math.abs(zoomed.scale - 2)).toBeLessThan(1e-6);
        const replaced = feedSession(session, 'move', [a, c], [c], 30);
        expect(Math.abs(replaced.scale - 2)).toBeLessThan(1e-6);
        expect(Math.abs(replaced.rotation)).toBeLessThan(1e-6);

        // 3. Throwing gesture listener leaves session and next gesture clean
        manager = new Manager(el, { recognizers: [new Tap()] });
        let shouldThrow = true;
        let tapCount = 0;
        const uncaught: string[] = [];
        const onError = (ev: ErrorEvent) => {
            if (ev.error instanceof Error && ev.error.message === 'tap boom') {
                uncaught.push(ev.error.message);
                ev.preventDefault();
            }
        };
        window.addEventListener('error', onError);
        try {
            manager.on('tap', () => {
                tapCount++;
                if (shouldThrow) {
                    throw new Error('tap boom');
                }
            });
            feedPoint(manager, 'start', 10, 10, { target: el, timeStamp: 10 });
            feedPoint(manager, 'end', 10, 10, { target: el, timeStamp: 20 });
            expect(uncaught).toEqual(['tap boom']);

            shouldThrow = false;
            feedPoint(manager, 'start', 10, 10, { target: el, timeStamp: 50 });
            feedPoint(manager, 'end', 10, 10, { target: el, timeStamp: 60 });
            expect(tapCount).toBe(2);
        } finally {
            window.removeEventListener('error', onError);
        }
    });

    it('re-entrant session replacement inside a listener stays intact, and overlapping pointers re-anchor once separated', () => {
        manager = new Manager(el, { recognizers: [new Tap()] });
        const tapCenters: Array<{ x: number; y: number; deltaTime: number }> = [];
        let reentered = false;
        manager.on('tap', (ev) => {
            tapCenters.push({ x: ev.center.x, y: ev.center.y, deltaTime: ev.deltaTime });
            if (!reentered) {
                reentered = true;
                // Simulate a synchronous re-entrant pointerdown starting a brand-new session
                feedPoint(manager!, 'start', 80, 80, { target: el, timeStamp: 50 });
            }
        });

        feedPoint(manager, 'start', 10, 10, { target: el, timeStamp: 10 });
        feedPoint(manager, 'end', 10, 10, { target: el, timeStamp: 20 });
        feedPoint(manager, 'end', 80, 80, { target: el, timeStamp: 60 });

        expect(tapCenters).toEqual([
            { x: 10, y: 10, deltaTime: 10 },
            { x: 80, y: 80, deltaTime: 10 },
        ]);

        // Overlapping start pointers re-anchor once they separate so subsequent pinch moves scale cleanly
        const session = new GestureSession();
        const overlap = [{ pointerId: 1, clientX: 50, clientY: 50 }, { pointerId: 2, clientX: 50, clientY: 50 }] as PointerEvent[];
        const spread1 = [{ pointerId: 1, clientX: 20, clientY: 50 }, { pointerId: 2, clientX: 80, clientY: 50 }] as PointerEvent[];
        const spread2 = [{ pointerId: 1, clientX: 0, clientY: 50 }, { pointerId: 2, clientX: 120, clientY: 50 }] as PointerEvent[];

        session.createFrame('start', {
            pointers: overlap, changedPointers: overlap, timeStamp: 10, srcEvent: createSrcEvent({ timeStamp: 10 }),
        }, el);
        const f1 = session.createFrame('move', {
            pointers: spread1, changedPointers: spread1, timeStamp: 20, srcEvent: createSrcEvent({ timeStamp: 20 }),
        }, el);
        expect(f1.scale).toBe(1);

        const f2 = session.createFrame('move', {
            pointers: spread2, changedPointers: spread2, timeStamp: 30, srcEvent: createSrcEvent({ timeStamp: 30 }),
        }, el);
        expect(f2.scale).toBe(2);

        // First-frame cancel without prior frame produces direction 'none' and zero velocity
        const cancelOnly = new GestureSession().createFrame('cancel', {
            pointers: [{ pointerId: 1, clientX: 10, clientY: 10 }] as PointerEvent[],
            changedPointers: [{ pointerId: 1, clientX: 10, clientY: 10 }] as PointerEvent[],
            timeStamp: 10,
            srcEvent: createSrcEvent({ timeStamp: 10 }),
        }, el);
        expect(cancelOnly.direction).toBe('none');
        expect(cancelOnly.speed).toBe(0);

        // Pair swap after pointers collapse to identical coordinates (scale === 0) preserves non-zero baseScale
        const collapseSession = new GestureSession();
        const a0 = { pointerId: 1, clientX: 0, clientY: 0 };
        const b0 = { pointerId: 2, clientX: 100, clientY: 0 };
        const bCollapsed = { pointerId: 2, clientX: 0, clientY: 0 };
        const c0 = { pointerId: 3, clientX: 50, clientY: 0 };
        feedSession(collapseSession, 'start', [a0, b0], [a0, b0], 10);
        const collapsed = feedSession(collapseSession, 'move', [a0, bCollapsed], [bCollapsed], 20);
        expect(collapsed.scale).toBe(0);
        const swapped = feedSession(collapseSession, 'start', [a0, c0, bCollapsed], [c0], 30);
        expect(swapped.scale).toBe(1);
    });
});
