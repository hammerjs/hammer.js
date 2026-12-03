import { describe, expect, it } from 'vitest';
import type { GesturePhase } from '../../src/pointer_tracker.ts';
import type { GestureFrame } from '../../src/gesture_session.ts';
import { GestureSession } from '../../src/gesture_session.ts';
import { VelocityTracker } from '../../src/velocity_tracker.ts';
import { createSrcEvent } from '../helpers/dom.ts';
import type { TestPointer } from '../helpers/dom.ts';

interface CoalescedSample {
    timeStamp: number;
    clientX?: number;
    clientY?: number;
}

function makeLegacyEv(ts: number, x: number, y: number): PointerEvent {
    const ev = { timeStamp: ts, clientX: x, clientY: y, target: document.body, composedPath: () => [] };
    return ev as unknown as PointerEvent;
}

function feedInterval(
    session: GestureSession,
    phase: GesturePhase,
    timeStamp: number,
    deltaX: number,
    deltaY: number,
): GestureFrame {
    const pointers = [{ pointerId: 1, clientX: deltaX, clientY: deltaY }] as PointerEvent[];
    const ts = timeStamp + 1000;
    return session.createFrame(phase, {
        pointers,
        changedPointers: pointers,
        timeStamp: ts,
        srcEvent: createSrcEvent({ timeStamp: ts, clientX: deltaX, clientY: deltaY }),
    }, document.body);
}

function feedFrame(
    session: GestureSession,
    phase: GesturePhase,
    timeStamp: number,
    _deltaX: number,
    _deltaY: number,
    x: number,
    y: number,
    domTimeStamp?: number,
    coalesced?: CoalescedSample[] | (() => CoalescedSample[]) | null,
    pointers?: TestPointer[],
    changedPointers?: TestPointer[],
): GestureFrame {
    const ts = domTimeStamp !== undefined ? domTimeStamp : timeStamp + 1000;
    const srcExtra: Record<string, unknown> = {
        timeStamp: ts,
        clientX: x,
        clientY: y,
    };
    if (coalesced) {
        srcExtra.getCoalescedEvents = typeof coalesced === 'function' ? coalesced : () => coalesced;
    }
    const activePointers = (pointers ?? [{ clientX: x, clientY: y }]) as PointerEvent[];
    const changed = (changedPointers ?? activePointers) as PointerEvent[];
    return session.createFrame(phase, {
        pointers: activePointers,
        changedPointers: changed,
        timeStamp: ts,
        srcEvent: createSrcEvent(srcExtra),
    }, document.body);
}

describe('Velocity Tracker', () => {

    it('weighted velocity tracker: constant speed, late flick, pause stop, peel-off, 1-frame flick, cancel, and buffer cap', () => {
        // 1. Constant velocity (0.8 px/ms X, -0.4 px/ms Y) with uneven intervals
        const s1 = new GestureSession();
        const times = [0, 8, 21, 33, 50, 66, 85, 100];
        let out!: GestureFrame;
        for (let i = 0; i < times.length; i++) {
            out = feedInterval(s1, i === 0 ? 'start' : 'move', times[i], times[i] * 0.8, times[i] * -0.4);
        }
        expect(Math.abs(out.velocityX - 0.8)).toBeLessThan(1e-6);
        expect(Math.abs(out.velocityY - -0.4)).toBeLessThan(1e-6);
        expect(Math.abs(out.speed - Math.hypot(0.8, -0.4))).toBeLessThan(1e-6);
        expect(out.direction).toBe('right');

        // 1b. Backward-timestamp sample must be ignored without overwriting the latest sample
        const bt = new VelocityTracker();
        bt.addSample(100, 0, 0);
        bt.addSample(110, 10, 0);
        bt.addSample(120, 20, 0);
        bt.addSample(115, 9999, -9999);
        expect(Math.abs(bt.compute().velocityX - 1)).toBeLessThan(1e-6);
        expect(Math.abs(bt.compute().velocityY)).toBeLessThan(1e-6);

        // 2. Liftoff peel-off shift on INPUT_END is ignored when >= 2 move samples exist
        out = feedInterval(s1, 'end', 108, 72, -35);
        expect(Math.abs(out.velocityX - 0.8)).toBeLessThan(1e-6);

        // 3. Pausing > 40ms before INPUT_END zeroes velocity cleanly
        const s2 = new GestureSession();
        feedInterval(s2, 'start', 0, 0, 0);
        feedInterval(s2, 'move', 10, 15, 0);
        feedInterval(s2, 'move', 20, 30, 0);
        out = feedInterval(s2, 'end', 80, 30, 0);
        expect(out.velocityX).toBe(0);
        expect(out.speed).toBe(0);

        // 4. Slow drag followed by fast late flick (> 100ms total)
        const s3 = new GestureSession();
        const slowPts: Array<[number, number]> = [
            [0, 0], [20, 2], [40, 4], [60, 6], [80, 8],
            [100, 10], [120, 12], [130, 22], [140, 32], [150, 42],
        ];
        for (let j = 0; j < slowPts.length; j++) {
            feedInterval(s3, j === 0 ? 'start' : 'move', slowPts[j][0], slowPts[j][1], 0);
        }
        out = feedInterval(s3, 'end', 155, 42, 0);
        expect(out.velocityX).toBeGreaterThan(0.5);

        // 5. Fast 1-frame flick (INPUT_START -> INPUT_END with no INPUT_MOVE)
        const s4 = new GestureSession();
        feedInterval(s4, 'start', 0, 0, 0);
        out = feedInterval(s4, 'end', 20, 40, 0);
        expect(Math.abs(out.velocityX - 2.0)).toBeLessThan(1e-6);

        // 6. INPUT_CANCEL clears samples and zeroes velocity
        const s5 = new GestureSession();
        feedInterval(s5, 'start', 0, 0, 0);
        feedInterval(s5, 'move', 15, 30, 0);
        out = feedInterval(s5, 'cancel', 25, 30, 0);
        expect(out.speed).toBe(0);
        expect(out.velocityX).toBe(0);
        expect(out.velocityY).toBe(0);
        expect(feedInterval(s5, 'end', 30, 30, 0).speed).toBe(0);

        // 7. velocitySamples buffer stays bounded at 32 samples
        const s6 = new GestureSession();
        for (let k = 0; k < 50; k++) {
            const t = k * 3;
            out = feedInterval(s6, k === 0 ? 'start' : 'move', t, t * 1.0, 0);
        }
        expect(Math.abs(out.velocityX - 1.0)).toBeLessThan(1e-6);
    });

    it('coalesced PointerEvent sub-frame samples, VSync dupes, out-of-order guards, and multi-pointer centroid scaling', () => {
        const session = new GestureSession();

        feedFrame(session, 'start', 1000, 0, 0, 100, 100, 5000);

        const moveInput = feedFrame(session, 'move', 1068, 16, 0, 116, 100, 5068, [
            { timeStamp: 5060, clientX: 100, clientY: 100 },
            { timeStamp: 5064, clientX: 108, clientY: 100 },
            { timeStamp: 5068, clientX: 116, clientY: 100 },
        ]);
        expect(Math.abs(moveInput.velocityX - 2.0)).toBeLessThan(1e-6);

        const moveInput2 = feedFrame(session, 'move', 1076, 32, 0, 132, 100, 5076, [
            { timeStamp: 5067, clientX: 114, clientY: 100 },
            { timeStamp: 5072, clientX: 124, clientY: 100 },
            { timeStamp: 5076, clientX: 132, clientY: 100 },
        ]);
        expect(Math.abs(moveInput2.velocityX - 2.0)).toBeLessThan(1e-6);

        const vsyncSession = new GestureSession();
        feedFrame(vsyncSession, 'start', 1000, 0, 0, 100, 100, 5000);
        const vsyncMove = feedFrame(vsyncSession, 'move', 1016, 16, 0, 116, 100, 5016, [
            { timeStamp: 5004, clientX: 108, clientY: 100 },
            { timeStamp: 5008, clientX: 116, clientY: 100 },
        ]);
        expect(Math.abs(vsyncMove.velocityX - 2.0)).toBeLessThan(1e-6);

        const multiSession = new GestureSession();
        feedFrame(multiSession, 'start', 2000, 0, 0, 0, 0, 6000, null, [
            { clientX: 0, clientY: 0 },
            { clientX: 100, clientY: 0 },
        ]);
        const mMove = feedFrame(
            multiSession, 'move', 2010, 10, 0, 20, 0, 6010,
            [{ timeStamp: 6005, clientX: 10, clientY: 0 }, { timeStamp: 6010, clientX: 20, clientY: 0 }],
            [{ clientX: 20, clientY: 0 }, { clientX: 100, clientY: 0 }],
        );
        expect(Math.abs(mMove.velocityX - 1.0)).toBeLessThan(1e-6);
    });

    it('multi-pointer coalesced events, staggered/sub-ms hardware timestamps, and stationary-move flicks', () => {
        const session = new GestureSession();
        feedFrame(session, 'start', 100, 0, 0, 0, 0, 100, null, [
            { clientX: 0, clientY: 0 },
            { clientX: 0, clientY: 100 },
        ]);
        feedFrame(
            session, 'move', 116, 8, 0, 16, 0, 116,
            [
                { timeStamp: 104, clientX: 4, clientY: 0 },
                { timeStamp: 108, clientX: 8, clientY: 0 },
                { timeStamp: 112, clientX: 12, clientY: 0 },
                { timeStamp: 116, clientX: 16, clientY: 0 },
            ],
            [{ clientX: 16, clientY: 0 }, { clientX: 0, clientY: 100 }],
        );
        const f2Frame1 = feedFrame(
            session, 'move', 116, 16, 0, 16, 100, 116,
            [
                { timeStamp: 104, clientX: 4, clientY: 100 },
                { timeStamp: 108, clientX: 8, clientY: 100 },
                { timeStamp: 112, clientX: 12, clientY: 100 },
                { timeStamp: 116, clientX: 16, clientY: 100 },
            ],
            [{ clientX: 16, clientY: 0 }, { clientX: 16, clientY: 100 }],
        );
        expect(Math.abs(f2Frame1.velocityX - 1.0)).toBeLessThan(1e-6);

        feedFrame(session, 'move', 132, 24, 0, 32, 0, 132.0, null, [
            { clientX: 32, clientY: 0 },
            { clientX: 16, clientY: 100 },
        ]);
        const f2Frame2 = feedFrame(session, 'move', 132, 32, 0, 32, 100, 131.5, null, [
            { clientX: 32, clientY: 0 },
            { clientX: 32, clientY: 100 },
        ]);
        expect(f2Frame2.velocityX).toBeGreaterThan(0.5);

        const skewSession = new GestureSession();
        feedFrame(skewSession, 'start', 1000, 0, 0, 0, 0, 5000.0, null, [
            { clientX: 0, clientY: 0 },
            { clientX: 0, clientY: 100 },
        ]);
        feedFrame(skewSession, 'move', 1016, 16, 0, 32, 0, 5016.0, null, [
            { clientX: 32, clientY: 0 },
            { clientX: 0, clientY: 100 },
        ]);
        const skewed = feedFrame(skewSession, 'move', 1016, 32, 0, 32, 100, 5016.05, null, [
            { clientX: 32, clientY: 0 },
            { clientX: 32, clientY: 100 },
        ]);
        expect(Math.abs(skewed.velocityX - 2.0)).toBeLessThan(1e-6);

        const flickSession = new GestureSession();
        feedFrame(flickSession, 'start', 0, 0, 0, 0, 0, 1000);
        feedFrame(flickSession, 'move', 5, 0, 0, 0, 0, 1005);
        const flickEnd = feedFrame(flickSession, 'end', 20, 60, 0, 60, 0, 1020);
        expect(flickEnd.velocityX).toBeGreaterThan(1.0);

        const highHzSession = new GestureSession();
        feedInterval(highHzSession, 'start', 0, 0, 0);
        feedInterval(highHzSession, 'move', 4, 0, 0);
        feedInterval(highHzSession, 'move', 8, 0, 0);
        const highHzEnd = feedInterval(highHzSession, 'end', 20, 60, 0);
        expect(highHzEnd.velocityX).toBeGreaterThan(2.0);
    });

    it('1000Hz coalesced PointerEvents preserve full 100ms velocity horizon', () => {
        const session = new GestureSession();
        const t0 = 3000;
        const domT0 = 7000;

        feedFrame(session, 'start', t0, 0, 0, 0, 0, domT0);

        let out!: GestureFrame;
        for (let frame = 1; frame <= 5; frame++) {
            const frameEnd = frame * 16;
            const coalesced: CoalescedSample[] = [];
            for (let dt = (frame - 1) * 16 + 1; dt <= frameEnd; dt++) {
                coalesced.push({ timeStamp: domT0 + dt, clientX: dt * 1.5, clientY: dt * -0.5 });
            }
            out = feedFrame(
                session, 'move', t0 + frameEnd, frameEnd * 1.5, frameEnd * -0.5,
                frameEnd * 1.5, frameEnd * -0.5, domT0 + frameEnd, coalesced,
            );
        }

        expect(Math.abs(out.velocityX - 1.5)).toBeLessThan(1e-6);
        expect(Math.abs(out.velocityY - -0.5)).toBeLessThan(1e-6);
    });

    it('velocity tracker uses hardware srcEvent.timeStamp, skips stale samples, and skips rebase coalesced events', () => {
        const jitterSession = new GestureSession();
        feedFrame(jitterSession, 'start', 1000, 0, 0, 0, 0, 5000);

        const frames = [
            { wall: 1016, hw: 5016, x: 16 },
            { wall: 1042, hw: 5032, x: 32 },
            { wall: 1048, hw: 5048, x: 48 },
        ];
        let lastFrame!: GestureFrame;
        for (const f of frames) {
            const sub: CoalescedSample[] = [];
            for (let s = 4; s <= 16; s += 4) {
                sub.push({ timeStamp: f.hw - 16 + s, clientX: f.x - 16 + s, clientY: 0 });
            }
            lastFrame = feedFrame(jitterSession, 'move', f.wall, f.x, 0, f.x, 0, f.hw, sub);
        }
        expect(Math.abs(lastFrame.velocityX - 1.0)).toBeLessThan(1e-6);

        const staleSession = new GestureSession();
        const staleMove = feedFrame(staleSession, 'move', 5020, 170, 0, 170, 0, 5020, [
            { timeStamp: 4850, clientX: 0, clientY: 0 },
            { timeStamp: 4880, clientX: 30, clientY: 0 },
            { timeStamp: 4910, clientX: 60, clientY: 0 },
            { timeStamp: 4940, clientX: 90, clientY: 0 },
            { timeStamp: 4980, clientX: 130, clientY: 0 },
            { timeStamp: 5020, clientX: 170, clientY: 0 },
        ]);
        expect(Math.abs(staleMove.velocityX - 1.0)).toBeLessThan(1e-6);

        const rebaseSession = new GestureSession();
        feedFrame(rebaseSession, 'start', 1000, 0, 0, 0, 0, 5000, null, [
            { clientX: 0, clientY: 0 },
            { clientX: 100, clientY: 0 },
        ]);
        feedFrame(rebaseSession, 'end', 1016, 0, 0, 100, 0, 5016, null, [
            { clientX: 0, clientY: 0 },
            { clientX: 100, clientY: 0 },
        ], [{ clientX: 100, clientY: 0 }]);

        let coalescedCalled = 0;
        const rebasedMove = feedFrame(
            rebaseSession, 'move', 1032, 0, 0, 12, 0, 5032,
            () => {
                coalescedCalled++;
                return [
                    { timeStamp: 5020, clientX: 0, clientY: 0 },
                    { timeStamp: 5026, clientX: 6, clientY: 0 },
                    { timeStamp: 5032, clientX: 12, clientY: 0 },
                ];
            },
            [{ clientX: 12, clientY: 0 }],
        );
        expect(coalescedCalled).toBe(0);
        expect(Math.abs(rebasedMove.velocityX)).toBeLessThan(1e-6);

        const singleCoalSession = new GestureSession();
        feedFrame(singleCoalSession, 'start', 1000, 0, 0, 0, 0, 5000);
        const emptyCoalMove = feedFrame(singleCoalSession, 'move', 1010, 10, 0, 10, 0, 5010, []);
        expect(Math.abs(emptyCoalMove.velocityX - 1.0)).toBeLessThan(1e-6);

        const oneCoalMove = feedFrame(singleCoalSession, 'move', 1020, 20, 0, 20, 0, 5020, [
            { timeStamp: 5020, clientX: 20, clientY: 0 },
        ]);
        expect(Math.abs(oneCoalMove.velocityX - 1.0)).toBeLessThan(1e-6);

        const stationarySession = new GestureSession();
        feedInterval(stationarySession, 'start', 0, 0, 0);
        feedInterval(stationarySession, 'move', 10, 20, 0);
        const zeroPause = feedInterval(stationarySession, 'move', 70, 20, 0);
        expect(zeroPause.speed).toBe(0);
        expect(zeroPause.direction).toBe('right');
    });

    it('VelocityTracker works standalone via addSample, compute, and reset', () => {
        const tracker = new VelocityTracker();
        expect(tracker.compute()).toEqual({ velocityX: 0, velocityY: 0, speed: 0 });

        tracker.addSample(0, 0, 0);
        tracker.addSample(10, 10, -20);
        tracker.addSample(20, 20, -40);

        const est = tracker.compute();
        expect(Math.abs(est.velocityX - 1.0)).toBeLessThan(1e-6);
        expect(Math.abs(est.velocityY - -2.0)).toBeLessThan(1e-6);
        expect(Math.abs(est.speed - Math.hypot(1.0, -2.0))).toBeLessThan(1e-6);

        tracker.reset();
        expect(tracker.compute()).toEqual({ velocityX: 0, velocityY: 0, speed: 0 });
    });

    it('VelocityTracker ring buffer wraps cleanly at 32 samples while evicting oldest entries', () => {
        const tracker = new VelocityTracker();
        expect(tracker.compute()).toEqual({ velocityX: 0, velocityY: 0, speed: 0 });

        // First 8 samples have opposite slope; next 32 samples have constant (2, -1) px/ms.
        // Wrapping at capacity 32 evicts all 8 initial samples cleanly.
        for (let i = 0; i < 8; i++) {
            tracker.addSample(i * 2, -i * 20, i * 20);
        }
        for (let i = 8; i < 40; i++) {
            tracker.addSample(i * 2, i * 4, -i * 2);
        }

        const est = tracker.compute();
        expect(Math.abs(est.velocityX - 2.0)).toBeLessThan(1e-6);
        expect(Math.abs(est.velocityY - -1.0)).toBeLessThan(1e-6);

        tracker.reset();
        expect(tracker.compute()).toEqual({ velocityX: 0, velocityY: 0, speed: 0 });

        // Motion older than 100ms followed by continuous stationary samples (< 40ms apart) across the 100ms horizon returns zero velocity
        tracker.addSample(0, 0, 0);
        tracker.addSample(20, 50, 0);
        tracker.addSample(50, 50, 0);
        tracker.addSample(80, 50, 0);
        tracker.addSample(110, 50, 0);
        tracker.addSample(140, 50, 0);
        expect(tracker.compute()).toEqual({ velocityX: 0, velocityY: 0, speed: 0 });
        // Flick on release after staying stationary for > 100ms records the final jump (breaks at cutoff)
        tracker.endSample(155, 80, 0);
        expect(tracker.compute().velocityX).toBeGreaterThan(0);
    });

    it('replays realistic noisy human touch traces (120Hz jitter, peel-off reversal, frame drop, and Safari < 18.2 without getCoalescedEvents)', () => {
        // 1. Realistic 120Hz flick right with thumb micro-jitter and a backward peel-off tick on pointerup
        const flickSession = new GestureSession();
        feedFrame(flickSession, 'start', 1000, 0, 0, 100, 200, 1000);
        const noisy120Hz: Array<{ t: number; dx: number; dy: number; sub: CoalescedSample[] }> = [
            { t: 1016, dx: 18, dy: 1.4, sub: [{ timeStamp: 1004, clientX: 103.5, clientY: 200.6 }, { timeStamp: 1008, clientX: 108.1, clientY: 199.7 }, { timeStamp: 1012, clientX: 113.0, clientY: 201.1 }, { timeStamp: 1016, clientX: 118.0, clientY: 201.4 }] },
            { t: 1033, dx: 42, dy: -0.8, sub: [{ timeStamp: 1020, clientX: 123.6, clientY: 200.9 }, { timeStamp: 1025, clientX: 130.2, clientY: 199.8 }, { timeStamp: 1029, clientX: 136.4, clientY: 199.1 }, { timeStamp: 1033, clientX: 142.0, clientY: 199.2 }] },
            { t: 1049, dx: 71, dy: 0.9, sub: [{ timeStamp: 1037, clientX: 149.1, clientY: 199.6 }, { timeStamp: 1041, clientX: 156.5, clientY: 200.3 }, { timeStamp: 1045, clientX: 164.0, clientY: 200.8 }, { timeStamp: 1049, clientX: 171.0, clientY: 200.9 }] },
            // Simulated 25ms frame stutter (still < 40ms stop threshold)
            { t: 1074, dx: 116, dy: -1.1, sub: [{ timeStamp: 1058, clientX: 187.2, clientY: 200.2 }, { timeStamp: 1066, clientX: 201.8, clientY: 199.5 }, { timeStamp: 1074, clientX: 216.0, clientY: 198.9 }] },
        ];
        for (const step of noisy120Hz) {
            feedFrame(flickSession, 'move', step.t, step.dx, step.dy, 100 + step.dx, 200 + step.dy, step.t, step.sub);
        }
        // Capacitive finger peel-off shifts backward -9px right at liftoff; tracker must preserve rightward flick velocity
        const flickEnd = feedFrame(flickSession, 'end', 1082, 107, 4, 207, 204, 1082);
        expect(flickEnd.velocityX).toBeGreaterThan(1.2);
        expect(Math.abs(flickEnd.velocityY)).toBeLessThan(0.25);
        expect(flickEnd.direction).toBe('right');

        // 2. Legacy Safari (< 18.2) environment where getCoalescedEvents is undefined
        const legacySession = new GestureSession();
        legacySession.createFrame('start', {
            pointers: [{ clientX: 50, clientY: 100, pointerId: 1, pointerType: 'touch' } as PointerEvent],
            changedPointers: [{ clientX: 50, clientY: 100, pointerId: 1, pointerType: 'touch' } as PointerEvent],
            timeStamp: 2000,
            srcEvent: makeLegacyEv(2000, 50, 100),
        }, document.body);
        for (let i = 1; i <= 5; i++) {
            const ts = 2000 + i * 16.6;
            const y = 100 - i * 18;
            const pt = { clientX: 50 + (i % 2 === 0 ? 1 : -1), clientY: y, pointerId: 1, pointerType: 'touch' } as PointerEvent;
            legacySession.createFrame('move', {
                pointers: [pt],
                changedPointers: [pt],
                timeStamp: ts,
                srcEvent: makeLegacyEv(ts, pt.clientX, pt.clientY),
            }, document.body);
        }
        const legacyEndPt = { clientX: 50, clientY: 10, pointerId: 1, pointerType: 'touch' } as PointerEvent;
        const legacyEnd = legacySession.createFrame('end', {
            pointers: [legacyEndPt],
            changedPointers: [legacyEndPt],
            timeStamp: 2090,
            srcEvent: makeLegacyEv(2090, 50, 10),
        }, document.body);
        expect(legacyEnd.velocityY).toBeLessThan(-0.9);
        expect(legacyEnd.direction).toBe('up');
        expect(Number.isFinite(legacyEnd.speed)).toBe(true);
    });
});
