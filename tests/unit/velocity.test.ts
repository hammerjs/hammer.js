import { describe, expect, it } from 'vitest';
import { DIRECTION_RIGHT, INPUT_CANCEL, INPUT_END, INPUT_MOVE, INPUT_START } from '../../src/constants.ts';
import { computeIntervalInputData } from '../../src/input.ts';
import type { HammerInput, HammerSession, PointerLike } from '../../src/types.ts';
import { SampleRingBuffer, VelocityTracker } from '../../src/velocity.ts';
import { createInputData, createSrcEvent } from '../helpers/dom.ts';

interface CoalescedSample {
    timeStamp: number;
    clientX?: number;
    clientY?: number;
}

function feedInterval(
    session: HammerSession,
    eventType: number,
    timeStamp: number,
    deltaX: number,
    deltaY: number,
    extra?: Partial<HammerInput>,
): HammerInput {
    const inp = createInputData({
        eventType,
        timeStamp,
        deltaX,
        deltaY,
        pointers: [{ pointerId: 1, clientX: deltaX, clientY: deltaY }],
        srcEvent: createSrcEvent({ timeStamp, clientX: deltaX, clientY: deltaY }),
        ...extra,
    });
    computeIntervalInputData(session, inp);
    session.prevInput = inp;
    return inp;
}

function feedFrame(
    session: HammerSession,
    eventType: number,
    timeStamp: number,
    deltaX: number,
    deltaY: number,
    x: number,
    y: number,
    domTimeStamp?: number,
    coalesced?: CoalescedSample[] | (() => CoalescedSample[]) | null,
    pointers?: PointerLike[],
): HammerInput {
    const srcExtra: Record<string, unknown> = {
        timeStamp: domTimeStamp !== undefined ? domTimeStamp : timeStamp,
        clientX: x,
        clientY: y,
    };
    if (coalesced) {
        srcExtra.getCoalescedEvents = typeof coalesced === 'function' ? coalesced : () => coalesced;
    }
    const inp = createInputData({
        eventType,
        timeStamp,
        deltaX,
        deltaY,
        pointers: pointers ?? [{ clientX: x, clientY: y }],
        srcEvent: createSrcEvent(srcExtra),
    });
    computeIntervalInputData(session, inp);
    session.prevInput = inp;
    return inp;
}

describe('Velocity Tracker', () => {

    it('weighted velocity tracker: constant speed, late flick, pause stop, peel-off, 1-frame flick, cancel, and buffer cap', () => {
        // 1. Constant velocity (0.8 px/ms X, -0.4 px/ms Y) with uneven intervals
        const s1: HammerSession = {};
        const times = [0, 8, 21, 33, 50, 66, 85, 100];
        let out!: HammerInput;
        for (let i = 0; i < times.length; i++) {
            out = feedInterval(s1, i === 0 ? INPUT_START : INPUT_MOVE, times[i], times[i] * 0.8, times[i] * -0.4);
        }
        expect(Math.abs(out.velocityX - 0.8)).toBeLessThan(1e-6);
        expect(Math.abs(out.velocityY - -0.4)).toBeLessThan(1e-6);
        expect(Math.abs(out.speed - Math.hypot(0.8, -0.4))).toBeLessThan(1e-6);
        expect(out.direction).toBe(DIRECTION_RIGHT);

        // 2. Liftoff peel-off shift on INPUT_END is ignored when >= 2 move samples exist
        out = feedInterval(s1, INPUT_END, 108, 72, -35);
        expect(Math.abs(out.velocityX - 0.8)).toBeLessThan(1e-6);

        // 3. Pausing > 40ms before INPUT_END zeroes velocity cleanly
        const s2: HammerSession = {};
        feedInterval(s2, INPUT_START, 0, 0, 0);
        feedInterval(s2, INPUT_MOVE, 10, 15, 0);
        feedInterval(s2, INPUT_MOVE, 20, 30, 0);
        out = feedInterval(s2, INPUT_END, 80, 30, 0);
        expect(out.velocityX).toBe(0);
        expect(out.speed).toBe(0);

        // 4. Slow drag followed by fast late flick (> 100ms total)
        const s3: HammerSession = {};
        const slowPts: Array<[number, number]> = [
            [0, 0], [20, 2], [40, 4], [60, 6], [80, 8],
            [100, 10], [120, 12], [130, 22], [140, 32], [150, 42],
        ];
        for (let j = 0; j < slowPts.length; j++) {
            feedInterval(s3, j === 0 ? INPUT_START : INPUT_MOVE, slowPts[j][0], slowPts[j][1], 0);
        }
        out = feedInterval(s3, INPUT_END, 155, 42, 0);
        expect(out.velocityX).toBeGreaterThan(0.5);

        // 5. Fast 1-frame flick (INPUT_START -> INPUT_END with no INPUT_MOVE)
        const s4: HammerSession = {};
        feedInterval(s4, INPUT_START, 0, 0, 0);
        out = feedInterval(s4, INPUT_END, 20, 40, 0);
        expect(Math.abs(out.velocityX - 2.0)).toBeLessThan(1e-6);

        // 6. INPUT_CANCEL clears samples and zeroes velocity
        const s5: HammerSession = {};
        feedInterval(s5, INPUT_START, 0, 0, 0);
        feedInterval(s5, INPUT_MOVE, 15, 30, 0);
        out = feedInterval(s5, INPUT_CANCEL, 25, 30, 0);
        expect(out.speed).toBe(0);
        expect(s5.velocityTracker!.samples).toHaveLength(0);

        // 7. velocitySamples buffer stays bounded at 32 samples
        const s6: HammerSession = {};
        for (let k = 0; k < 50; k++) {
            const t = k * 3;
            out = feedInterval(s6, k === 0 ? INPUT_START : INPUT_MOVE, t, t * 1.0, 0);
        }
        expect(s6.velocityTracker!.samples).toHaveLength(32);
        expect(Math.abs(out.velocityX - 1.0)).toBeLessThan(1e-6);
    });

    it('coalesced PointerEvent sub-frame samples, VSync dupes, out-of-order guards, and multi-pointer centroid scaling', () => {
        const session: HammerSession = {};

        feedFrame(session, INPUT_START, 1000, 0, 0, 100, 100, 5000);

        const moveInput = feedFrame(session, INPUT_MOVE, 1068, 16, 0, 116, 100, 5068, [
            { timeStamp: 5060, clientX: 100, clientY: 100 },
            { timeStamp: 5064, clientX: 108, clientY: 100 },
            { timeStamp: 5068, clientX: 116, clientY: 100 },
        ]);
        expect(session.velocityTracker!.samples).toHaveLength(3);
        expect(Math.abs(moveInput.velocityX - 2.0)).toBeLessThan(1e-6);

        const moveInput2 = feedFrame(session, INPUT_MOVE, 1076, 32, 0, 132, 100, 5076, [
            { timeStamp: 5067, clientX: 114, clientY: 100 },
            { timeStamp: 5072, clientX: 124, clientY: 100 },
            { timeStamp: 5076, clientX: 132, clientY: 100 },
        ]);
        expect(session.velocityTracker!.samples).toHaveLength(5);
        expect(Math.abs(moveInput2.velocityX - 2.0)).toBeLessThan(1e-6);

        const vsyncSession: HammerSession = {};
        feedFrame(vsyncSession, INPUT_START, 1000, 0, 0, 100, 100, 5000);
        const vsyncMove = feedFrame(vsyncSession, INPUT_MOVE, 1016, 16, 0, 116, 100, 5016, [
            { timeStamp: 5004, clientX: 108, clientY: 100 },
            { timeStamp: 5008, clientX: 116, clientY: 100 },
        ]);
        expect(Math.abs(vsyncMove.velocityX - 2.0)).toBeLessThan(1e-6);

        const multiSession: HammerSession = {};
        feedFrame(multiSession, INPUT_START, 2000, 0, 0, 0, 0, 6000, null, [
            { clientX: 0, clientY: 0 },
            { clientX: 100, clientY: 0 },
        ]);
        const mMove = feedFrame(
            multiSession, INPUT_MOVE, 2010, 10, 0, 20, 0, 6010,
            [{ timeStamp: 6005, clientX: 10, clientY: 0 }, { timeStamp: 6010, clientX: 20, clientY: 0 }],
            [{ clientX: 20, clientY: 0 }, { clientX: 100, clientY: 0 }],
        );
        expect(Math.abs(mMove.velocityX - 1.0)).toBeLessThan(1e-6);
    });

    it('multi-pointer coalesced events, staggered/sub-ms hardware timestamps, and stationary-move flicks', () => {
        const session: HammerSession = {};
        feedFrame(session, INPUT_START, 100, 0, 0, 0, 0, 100, null, [
            { clientX: 0, clientY: 0 },
            { clientX: 0, clientY: 100 },
        ]);
        feedFrame(
            session, INPUT_MOVE, 116, 8, 0, 16, 0, 116,
            [
                { timeStamp: 104, clientX: 4, clientY: 0 },
                { timeStamp: 108, clientX: 8, clientY: 0 },
                { timeStamp: 112, clientX: 12, clientY: 0 },
                { timeStamp: 116, clientX: 16, clientY: 0 },
            ],
            [{ clientX: 16, clientY: 0 }, { clientX: 0, clientY: 100 }],
        );
        const f2Frame1 = feedFrame(
            session, INPUT_MOVE, 116, 16, 0, 16, 100, 116,
            [
                { timeStamp: 104, clientX: 4, clientY: 100 },
                { timeStamp: 108, clientX: 8, clientY: 100 },
                { timeStamp: 112, clientX: 12, clientY: 100 },
                { timeStamp: 116, clientX: 16, clientY: 100 },
            ],
            [{ clientX: 16, clientY: 0 }, { clientX: 16, clientY: 100 }],
        );
        expect(Math.abs(f2Frame1.velocityX - 1.0)).toBeLessThan(1e-6);

        feedFrame(session, INPUT_MOVE, 132, 24, 0, 32, 0, 132.0, null, [
            { clientX: 32, clientY: 0 },
            { clientX: 16, clientY: 100 },
        ]);
        const f2Frame2 = feedFrame(session, INPUT_MOVE, 132, 32, 0, 32, 100, 131.5, null, [
            { clientX: 32, clientY: 0 },
            { clientX: 32, clientY: 100 },
        ]);
        expect(f2Frame2.velocityX).toBeGreaterThan(0.5);
        expect(session.velocityTracker!.samples.length).toBeGreaterThanOrEqual(2);

        const skewSession: HammerSession = {};
        feedFrame(skewSession, INPUT_START, 1000, 0, 0, 0, 0, 5000.0, null, [
            { clientX: 0, clientY: 0 },
            { clientX: 0, clientY: 100 },
        ]);
        feedFrame(skewSession, INPUT_MOVE, 1016, 16, 0, 32, 0, 5016.0, null, [
            { clientX: 32, clientY: 0 },
            { clientX: 0, clientY: 100 },
        ]);
        const skewed = feedFrame(skewSession, INPUT_MOVE, 1016, 32, 0, 32, 100, 5016.05, null, [
            { clientX: 32, clientY: 0 },
            { clientX: 32, clientY: 100 },
        ]);
        expect(Math.abs(skewed.velocityX - 2.0)).toBeLessThan(1e-6);

        const flickSession: HammerSession = {};
        feedFrame(flickSession, INPUT_START, 0, 0, 0, 0, 0, 1000);
        feedFrame(flickSession, INPUT_MOVE, 5, 0, 0, 0, 0, 1005);
        const flickEnd = feedFrame(flickSession, INPUT_END, 20, 60, 0, 60, 0, 1020);
        expect(flickEnd.velocityX).toBeGreaterThan(1.0);

        const highHzSession: HammerSession = {};
        feedInterval(highHzSession, INPUT_START, 0, 0, 0);
        feedInterval(highHzSession, INPUT_MOVE, 4, 0, 0);
        feedInterval(highHzSession, INPUT_MOVE, 8, 0, 0);
        const highHzEnd = feedInterval(highHzSession, INPUT_END, 20, 60, 0);
        expect(highHzEnd.velocityX).toBeGreaterThan(2.0);
    });

    it('1000Hz coalesced PointerEvents preserve full 100ms velocity horizon and skip malformed/non-finite entries', () => {
        const session: HammerSession = {};
        const t0 = 3000;
        const domT0 = 7000;

        feedFrame(session, INPUT_START, t0, 0, 0, 0, 0, domT0);

        let out!: HammerInput;
        for (let frame = 1; frame <= 5; frame++) {
            const frameEnd = frame * 16;
            const coalesced: CoalescedSample[] = [];
            for (let dt = (frame - 1) * 16 + 1; dt <= frameEnd; dt++) {
                coalesced.push({ timeStamp: domT0 + dt, clientX: dt * 1.5, clientY: dt * -0.5 });
            }
            if (frame === 3) {
                coalesced.splice(4, 0, { timeStamp: domT0 + frameEnd - 8 });
            }
            out = feedFrame(
                session, INPUT_MOVE, t0 + frameEnd, frameEnd * 1.5, frameEnd * -0.5,
                frameEnd * 1.5, frameEnd * -0.5, domT0 + frameEnd, coalesced,
            );
        }

        const samples = session.velocityTracker!.samples;
        const span = samples[samples.length - 1].t - samples[0].t;
        expect(span).toBeGreaterThanOrEqual(70);
        expect(Math.abs(out.velocityX - 1.5)).toBeLessThan(1e-6);
        expect(Math.abs(out.velocityY - -0.5)).toBeLessThan(1e-6);

        const nanSession: HammerSession = {};
        feedFrame(nanSession, INPUT_START, 1000, 0, 0, 100, 100, 5000);
        const nanMove = feedFrame(nanSession, INPUT_MOVE, 1016, 32, 0, 132, 100, 5016, [
            { timeStamp: 5004, clientX: 108, clientY: 100 },
            { timeStamp: 5008, clientX: Number.NaN, clientY: 100 },
            { timeStamp: 5012, clientX: Number.POSITIVE_INFINITY, clientY: 100 },
            { timeStamp: 5016, clientX: 132, clientY: 100 },
        ]);
        expect(Number.isFinite(nanMove.velocityX) && Math.abs(nanMove.velocityX - 2.0) < 1e-6).toBe(true);
        expect(nanMove.direction).toBe(DIRECTION_RIGHT);

        const nanSrcSession: HammerSession = {};
        feedFrame(nanSrcSession, INPUT_START, 2000, 0, 0, 0, 0, 6000);
        const nanSrcMove = feedFrame(
            nanSrcSession, INPUT_MOVE, 2010, 20, 0, Number.NaN, 0, 6010,
            [{ timeStamp: 6005, clientX: 10, clientY: 0 }, { timeStamp: 6010, clientX: 20, clientY: 0 }],
            [{ clientX: 20, clientY: 0 }],
        );
        expect(Number.isFinite(nanSrcMove.velocityX) && Math.abs(nanSrcMove.velocityX - 2.0) < 1e-6).toBe(true);

        const infTsSession: HammerSession = {};
        feedFrame(infTsSession, INPUT_START, 1000, 0, 0, 0, 0, 1000);
        const infTsMove = feedFrame(infTsSession, INPUT_MOVE, 1010, 20, 0, 20, 0, Number.POSITIVE_INFINITY);
        expect(Number.isFinite(infTsMove.velocityX) && Math.abs(infTsMove.velocityX - 2.0) < 1e-6).toBe(true);
    });

    it('velocity tracker uses hardware srcEvent.timeStamp, skips stale samples, handles backward jumps, and skips rebase coalesced events', () => {
        const jitterSession: HammerSession = {};
        feedFrame(jitterSession, INPUT_START, 1000, 0, 0, 0, 0, 5000);

        const frames = [
            { wall: 1016, hw: 5016, x: 16 },
            { wall: 1042, hw: 5032, x: 32 },
            { wall: 1048, hw: 5048, x: 48 },
        ];
        let lastFrame!: HammerInput;
        for (const f of frames) {
            const sub: CoalescedSample[] = [];
            for (let s = 4; s <= 16; s += 4) {
                sub.push({ timeStamp: f.hw - 16 + s, clientX: f.x - 16 + s, clientY: 0 });
            }
            lastFrame = feedFrame(jitterSession, INPUT_MOVE, f.wall, f.x, 0, f.x, 0, f.hw, sub);
        }
        expect(Math.abs(lastFrame.velocityX - 1.0)).toBeLessThan(1e-6);

        const staleSession: HammerSession = {};
        const staleMove = feedFrame(staleSession, INPUT_MOVE, 5020, 170, 0, 170, 0, 5020, [
            { timeStamp: 4850, clientX: 0, clientY: 0 },
            { timeStamp: 4880, clientX: 30, clientY: 0 },
            { timeStamp: 4910, clientX: 60, clientY: 0 },
            { timeStamp: 4940, clientX: 90, clientY: 0 },
            { timeStamp: 4980, clientX: 130, clientY: 0 },
            { timeStamp: 5020, clientX: 170, clientY: 0 },
        ]);
        expect(staleSession.velocityTracker!.samples[0].t).toBe(4940);
        expect(Math.abs(staleMove.velocityX - 1.0)).toBeLessThan(1e-6);

        const jumpSession: HammerSession = {};
        feedFrame(jumpSession, INPUT_START, 5000, 0, 0, 0, 0, 5000);
        feedFrame(jumpSession, INPUT_MOVE, 5010, 10, 0, 10, 0, 5010);
        feedFrame(jumpSession, INPUT_MOVE, 4700, 20, 0, 20, 0, 4700);
        const afterJump = feedFrame(jumpSession, INPUT_MOVE, 4710, 40, 0, 40, 0, 4710);
        expect(jumpSession.velocityTracker!.samples).toHaveLength(2);
        expect(Math.abs(afterJump.velocityX - 2.0)).toBeLessThan(1e-6);

        const rebaseSession: HammerSession = {};
        feedFrame(rebaseSession, INPUT_START, 1000, 0, 0, 0, 0, 5000, null, [
            { clientX: 0, clientY: 0 },
            { clientX: 100, clientY: 0 },
        ]);
        feedFrame(rebaseSession, INPUT_END, 1016, 0, 0, 100, 0, 5016, null, [
            { clientX: 0, clientY: 0 },
            { clientX: 100, clientY: 0 },
        ]);

        let coalescedCalled = 0;
        const rebasedMove = feedFrame(
            rebaseSession, INPUT_MOVE, 1032, 0, 0, 12, 0, 5032,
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

        const singleCoalSession: HammerSession = {};
        feedFrame(singleCoalSession, INPUT_START, 1000, 0, 0, 0, 0, 5000);
        const emptyCoalMove = feedFrame(singleCoalSession, INPUT_MOVE, 1010, 10, 0, 10, 0, 5010, []);
        expect(Math.abs(emptyCoalMove.velocityX - 1.0)).toBeLessThan(1e-6);

        const oneCoalMove = feedFrame(singleCoalSession, INPUT_MOVE, 1020, 20, 0, 20, 0, 5020, [
            { timeStamp: 5020, clientX: 20, clientY: 0 },
        ]);
        expect(Math.abs(oneCoalMove.velocityX - 1.0)).toBeLessThan(1e-6);

        const stationarySession: HammerSession = {};
        feedInterval(stationarySession, INPUT_START, 0, 0, 0);
        feedInterval(stationarySession, INPUT_MOVE, 10, 20, 0);
        const zeroPause = feedInterval(stationarySession, INPUT_MOVE, 70, 20, 0);
        expect(zeroPause.speed).toBe(0);
        expect(zeroPause.direction).toBe(DIRECTION_RIGHT);
    });

    it('VelocityTracker works standalone via addSample, compute, and reset', () => {
        const tracker = new VelocityTracker();
        expect(tracker.compute()).toEqual({ velocityX: 0, velocityY: 0, speed: 0 });

        tracker.addSample(0, 0, 0);
        tracker.addSample(10, 10, -20);
        tracker.addSample(20, 20, -40);
        tracker.addSample(Number.NaN, 999, 999);
        tracker.addSample(30, Number.POSITIVE_INFINITY, 0);

        const est = tracker.compute();
        expect(Math.abs(est.velocityX - 1.0)).toBeLessThan(1e-6);
        expect(Math.abs(est.velocityY - -2.0)).toBeLessThan(1e-6);
        expect(Math.abs(est.speed - Math.hypot(1.0, -2.0))).toBeLessThan(1e-6);

        tracker.reset();
        expect(tracker.samples).toHaveLength(0);
        expect(tracker.compute()).toEqual({ velocityX: 0, velocityY: 0, speed: 0 });
    });

    it('SampleRingBuffer wraps in O(1), preserves chronological order, reuses slots, and clears cleanly', () => {
        const ring = new SampleRingBuffer(3);
        expect(ring.length).toBe(0);
        expect(ring.latest).toBeUndefined();
        expect(ring.toArray()).toEqual([]);

        ring.push(1, 10, 20);
        ring.push(2, 30, 40);
        ring.push(3, 50, 60);
        expect(ring.length).toBe(3);
        expect(ring.at(0)).toEqual({ t: 1, x: 10, y: 20 });
        expect(ring.latest).toEqual({ t: 3, x: 50, y: 60 });

        // Overwrite oldest slot in place
        const firstSlotRef = ring.at(0);
        ring.push(4, 70, 80);
        expect(ring.length).toBe(3);
        expect(ring.latest).toBe(firstSlotRef);
        expect(ring.toArray()).toEqual([
            { t: 2, x: 30, y: 40 },
            { t: 3, x: 50, y: 60 },
            { t: 4, x: 70, y: 80 },
        ]);

        // Snapshot returned by toArray() does not alias internal slots
        const snap = ring.toArray();
        snap[0].x = 999;
        expect(ring.at(0).x).toBe(30);

        ring.clear();
        expect(ring.length).toBe(0);
        expect(ring.latest).toBeUndefined();
        ring.push(10, 1, 2);
        expect(ring.toArray()).toEqual([{ t: 10, x: 1, y: 2 }]);
    });
});
