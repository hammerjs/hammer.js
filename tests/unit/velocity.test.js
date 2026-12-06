import { describe, expect, it } from 'vitest';

function feedInterval(session, eventType, timeStamp, deltaX, deltaY, extra) {
    var inp = $H.assign({
        eventType: eventType,
        timeStamp: timeStamp,
        deltaX: deltaX,
        deltaY: deltaY,
        pointers: [{}],
        srcEvent: {}
    }, extra);
    $H.computeIntervalInputData(session, inp);
    session.prevInput = inp;
    return inp;
}

function feedFrame(session, eventType, timeStamp, deltaX, deltaY, x, y, domTimeStamp, coalesced, pointers) {
    var srcEvent = {
        timeStamp: domTimeStamp !== undefined ? domTimeStamp : timeStamp,
        clientX: x,
        clientY: y
    };
    if (coalesced) {
        srcEvent.getCoalescedEvents = typeof coalesced === 'function' ? coalesced : function() {
            return coalesced;
        };
    }
    var inp = {
        eventType: eventType,
        timeStamp: timeStamp,
        deltaX: deltaX,
        deltaY: deltaY,
        pointers: pointers || [{clientX: x, clientY: y}],
        srcEvent: srcEvent
    };
    $H.computeIntervalInputData(session, inp);
    session.prevInput = inp;
    return inp;
}

describe('Velocity Tracker', function() {
    it('weighted velocity tracker: constant speed, late flick, pause stop, peel-off, 1-frame flick, cancel, and buffer cap', function() {
        // 1. Constant velocity (0.8 px/ms X, -0.4 px/ms Y) with uneven intervals -> exact slope
        var s1 = {};
        var times = [0, 8, 21, 33, 50, 66, 85, 100];
        var out;
        for (var i = 0; i < times.length; i++) {
            out = feedInterval(s1, i === 0 ? Hammer.INPUT_START : Hammer.INPUT_MOVE, times[i], times[i] * 0.8, times[i] * -0.4);
        }
        expect(Math.abs(out.velocityX - 0.8) < 1e-6, 'exact velocityX (0.8 px/ms) on uneven intervals').toBeTruthy();
        expect(Math.abs(out.velocityY - (-0.4)) < 1e-6, 'exact velocityY (-0.4 px/ms) on uneven intervals').toBeTruthy();
        expect(Math.abs(out.velocity - 0.8) < 1e-6, 'dominant axis velocity matches velocityX').toBeTruthy();
        expect(out.direction, 'direction derived from weighted velocity').toBe(Hammer.DIRECTION_RIGHT);

        // 2. Liftoff peel-off shift on INPUT_END is ignored when >= 2 move samples exist
        out = feedInterval(s1, Hammer.INPUT_END, 108, 72, -35);
        expect(Math.abs(out.velocityX - 0.8) < 1e-6, 'capacitive peel-off shift on INPUT_END does not corrupt release velocity').toBeTruthy();

        // 3. Pausing > 40ms before INPUT_END zeroes velocity cleanly (no phantom swipe after stop)
        var s2 = {};
        feedInterval(s2, Hammer.INPUT_START, 0, 0, 0);
        feedInterval(s2, Hammer.INPUT_MOVE, 10, 15, 0);
        feedInterval(s2, Hammer.INPUT_MOVE, 20, 30, 0);
        out = feedInterval(s2, Hammer.INPUT_END, 80, 30, 0);
        expect(out.velocityX, 'velocityX resets to 0 when pointer pauses > 40ms before lift').toBe(0);
        expect(out.velocity, 'velocity resets to 0 after pause').toBe(0);

        // 4. Slow drag followed by fast late flick (> 100ms total) reflects recent flick velocity
        var s3 = {};
        var slowPts = [[0, 0], [20, 2], [40, 4], [60, 6], [80, 8], [100, 10], [120, 12], [130, 22], [140, 32], [150, 42]];
        for (var j = 0; j < slowPts.length; j++) {
            feedInterval(s3, j === 0 ? Hammer.INPUT_START : Hammer.INPUT_MOVE, slowPts[j][0], slowPts[j][1], 0);
        }
        out = feedInterval(s3, Hammer.INPUT_END, 155, 42, 0);
        expect(out.velocityX > 0.5, 'recency-weighted LSQ1 captures late flick velocity (' + out.velocityX.toFixed(3) + ' px/ms)').toBeTruthy();

        // 5. Fast 1-frame flick (INPUT_START -> INPUT_END with no INPUT_MOVE) still computes velocity
        var s4 = {};
        feedInterval(s4, Hammer.INPUT_START, 0, 0, 0);
        out = feedInterval(s4, Hammer.INPUT_END, 20, 40, 0);
        expect(Math.abs(out.velocityX - 2.0) < 1e-6, '1-frame flick computes exact velocity').toBeTruthy();

        // 6. INPUT_CANCEL clears samples and zeroes velocity
        var s5 = {};
        feedInterval(s5, Hammer.INPUT_START, 0, 0, 0);
        feedInterval(s5, Hammer.INPUT_MOVE, 15, 30, 0);
        out = feedInterval(s5, Hammer.INPUT_CANCEL, 25, 30, 0);
        expect(out.velocity, 'INPUT_CANCEL zeroes velocity').toBe(0);
        expect(s5.velocitySamples.length, 'INPUT_CANCEL clears velocity sample buffer').toBe(0);

        // 7. velocitySamples buffer stays bounded at 32 samples under >250Hz continuous drags
        var s6 = {};
        for (var k = 0; k < 50; k++) {
            var t = k * 3;
            out = feedInterval(s6, k === 0 ? Hammer.INPUT_START : Hammer.INPUT_MOVE, t, t * 1.0, 0);
        }
        expect(s6.velocitySamples.length, 'velocitySamples capped at VELOCITY_HISTORY_CAPACITY (32)').toBe(32);
        expect(Math.abs(out.velocityX - 1.0) < 1e-6, 'velocity remains exact (1.0 px/ms) after ring buffer eviction').toBeTruthy();
    });

    it('coalesced PointerEvent sub-frame samples, VSync dupes, out-of-order guards, and multi-pointer centroid scaling', function() {
        var session = {};

        // Start at t=1000 (Date.now() clock domain, whereas DOMHighResTimeStamp is ~5000ms)
        feedFrame(session, Hammer.INPUT_START, 1000, 0, 0, 100, 100, 5000);

        // Pause > 40ms, then 60Hz frame carries 3 coalesced sub-frame flick samples at 2.0 px/ms
        var moveInput = feedFrame(session, Hammer.INPUT_MOVE, 1068, 16, 0, 116, 100, 5068, [
            {timeStamp: 5060, clientX: 100, clientY: 100},
            {timeStamp: 5064, clientX: 108, clientY: 100},
            {timeStamp: 5068, clientX: 116, clientY: 100}
        ]);
        expect(session.velocitySamples.length, 'all 3 sub-frame coalesced samples recorded after pause reset').toBe(3);
        expect(Math.abs(moveInput.velocityX - 2.0) < 1e-6, 'exact 2.0 px/ms flick velocity recovered from coalesced events').toBeTruthy();

        // Out-of-order coalesced sample before last sample does not wipe buffer
        var moveInput2 = feedFrame(session, Hammer.INPUT_MOVE, 1076, 32, 0, 132, 100, 5076, [
            {timeStamp: 5067, clientX: 114, clientY: 100},
            {timeStamp: 5072, clientX: 124, clientY: 100},
            {timeStamp: 5076, clientX: 132, clientY: 100}
        ]);
        expect(session.velocitySamples.length, 'older coalesced sample skipped without wiping prior samples').toBe(5);
        expect(Math.abs(moveInput2.velocityX - 2.0) < 1e-6, 'velocity remains exact across frames with coalesced events').toBeTruthy();

        // Duplicate-position VSync srcEvent after coalesced samples preserves true hardware velocity
        var vsyncSession = {};
        feedFrame(vsyncSession, Hammer.INPUT_START, 1000, 0, 0, 100, 100, 5000);
        var vsyncMove = feedFrame(vsyncSession, Hammer.INPUT_MOVE, 1016, 16, 0, 116, 100, 5016, [
            {timeStamp: 5004, clientX: 108, clientY: 100},
            {timeStamp: 5008, clientX: 116, clientY: 100}
        ]);
        expect(Math.abs(vsyncMove.velocityX - 2.0) < 1e-6, 'stale VSync timestamp at same position as last coalesced event does not halve velocity').toBeTruthy();

        // Multi-pointer move skips single-pointer coalesced ingestion and uses centroid delta directly
        var multiSession = {};
        feedFrame(multiSession, Hammer.INPUT_START, 2000, 0, 0, 0, 0, 6000, null, [{clientX: 0, clientY: 0}, {clientX: 100, clientY: 0}]);
        var mMove = feedFrame(
            multiSession, Hammer.INPUT_MOVE, 2010, 10, 0, 20, 0, 6010,
            [{timeStamp: 6005, clientX: 10, clientY: 0}, {timeStamp: 6010, clientX: 20, clientY: 0}],
            [{clientX: 20, clientY: 0}, {clientX: 100, clientY: 0}]
        );
        expect(Math.abs(mMove.velocityX - 1.0) < 1e-6, '2-pointer centroid velocity is 1.0 px/ms').toBeTruthy();
    });

    it('multi-pointer coalesced events, staggered/sub-ms hardware timestamps, and stationary-move flicks', function() {
        // 1. Two fingers moving smoothly right at 1.0 px/ms across frames with per-finger coalesced events
        var session = {};
        feedFrame(session, Hammer.INPUT_START, 100, 0, 0, 0, 0, 100, null, [{clientX: 0, clientY: 0}, {clientX: 0, clientY: 100}]);
        feedFrame(
            session, Hammer.INPUT_MOVE, 116, 8, 0, 16, 0, 116,
            [{timeStamp: 104, clientX: 4, clientY: 0}, {timeStamp: 108, clientX: 8, clientY: 0}, {timeStamp: 112, clientX: 12, clientY: 0}, {timeStamp: 116, clientX: 16, clientY: 0}],
            [{clientX: 16, clientY: 0}, {clientX: 0, clientY: 100}]
        );
        var f2Frame1 = feedFrame(
            session, Hammer.INPUT_MOVE, 116, 16, 0, 16, 100, 116,
            [{timeStamp: 104, clientX: 4, clientY: 100}, {timeStamp: 108, clientX: 8, clientY: 100}, {timeStamp: 112, clientX: 12, clientY: 100}, {timeStamp: 116, clientX: 16, clientY: 100}],
            [{clientX: 16, clientY: 0}, {clientX: 16, clientY: 100}]
        );
        expect(Math.abs(f2Frame1.velocityX - 1.0) < 1e-6, '2-finger frame 1 velocityX stays exact 1.0 px/ms').toBeTruthy();

        // Frame 2: staggered negative hardware timestamps (132.0ms then 131.5ms) skip without wiping velocity
        feedFrame(session, Hammer.INPUT_MOVE, 132, 24, 0, 32, 0, 132.0, null, [{clientX: 32, clientY: 0}, {clientX: 16, clientY: 100}]);
        var f2Frame2 = feedFrame(session, Hammer.INPUT_MOVE, 132, 32, 0, 32, 100, 131.5, null, [{clientX: 32, clientY: 0}, {clientX: 32, clientY: 100}]);
        expect(f2Frame2.velocityX > 0.5, 'small staggered negative dt skips sample without wiping velocity to 0').toBeTruthy();
        expect(session.velocitySamples.length >= 2, 'velocity sample buffer preserved across staggered hardware timestamp').toBeTruthy();

        // 2. Sub-millisecond positive 2-finger PointerEvent skew (0.05ms) does not spike velocity
        var skewSession = {};
        feedFrame(skewSession, Hammer.INPUT_START, 1000, 0, 0, 0, 0, 5000.0, null, [{clientX: 0, clientY: 0}, {clientX: 0, clientY: 100}]);
        feedFrame(skewSession, Hammer.INPUT_MOVE, 1016, 16, 0, 32, 0, 5016.0, null, [{clientX: 32, clientY: 0}, {clientX: 0, clientY: 100}]);
        var skewed = feedFrame(skewSession, Hammer.INPUT_MOVE, 1016, 32, 0, 32, 100, 5016.05, null, [{clientX: 32, clientY: 0}, {clientX: 32, clientY: 100}]);
        expect(Math.abs(skewed.velocityX - 2.0) < 1e-6, '0.05ms 2-finger PointerEvent skew computes exact 2.0 px/ms instead of spiking').toBeTruthy();

        // 3. Single or high-Hz (>= 2) stationary 0px moves followed by 1-frame flick still compute positive flick velocity
        var flickSession = {};
        feedFrame(flickSession, Hammer.INPUT_START, 0, 0, 0, 0, 0, 1000);
        feedFrame(flickSession, Hammer.INPUT_MOVE, 5, 0, 0, 0, 0, 1005);
        var flickEnd = feedFrame(flickSession, Hammer.INPUT_END, 20, 60, 0, 60, 0, 1020);
        expect(flickEnd.velocityX > 1.0, 'fast flick on INPUT_END after single stationary move computes positive velocity').toBeTruthy();

        var highHzSession = {};
        feedInterval(highHzSession, Hammer.INPUT_START, 0, 0, 0);
        feedInterval(highHzSession, Hammer.INPUT_MOVE, 4, 0, 0);
        feedInterval(highHzSession, Hammer.INPUT_MOVE, 8, 0, 0);
        var highHzEnd = feedInterval(highHzSession, Hammer.INPUT_END, 20, 60, 0);
        expect(highHzEnd.velocityX > 2.0, '1-frame flick after >= 2 stationary high-Hz samples still computes positive velocity').toBeTruthy();
    });

    it('1000Hz coalesced PointerEvents preserve full 100ms velocity horizon under decimation', function() {
        var session = {};
        var t0 = 3000;
        var domT0 = 7000;

        feedFrame(session, Hammer.INPUT_START, t0, 0, 0, 0, 0, domT0);

        // 5 frames at 60Hz (80ms total), each carrying 16 coalesced 1000Hz samples at (1.5, -0.5) px/ms
        var out;
        for (var frame = 1; frame <= 5; frame++) {
            var frameEnd = frame * 16;
            var coalesced = [];
            for (var dt = (frame - 1) * 16 + 1; dt <= frameEnd; dt++) {
                coalesced.push({timeStamp: domT0 + dt, clientX: dt * 1.5, clientY: dt * -0.5});
            }
            out = feedFrame(
                session, Hammer.INPUT_MOVE, t0 + frameEnd, frameEnd * 1.5, frameEnd * -0.5,
                frameEnd * 1.5, frameEnd * -0.5, domT0 + frameEnd, coalesced
            );
        }

        var samples = session.velocitySamples;
        var span = samples[samples.length - 1].t - samples[0].t;
        expect(span >= 70, '1000Hz coalesced input preserves full window span (span=' + span + 'ms)').toBeTruthy();
        expect(Math.abs(out.velocityX - 1.5) < 1e-6, 'exact 1.5 px/ms velocityX preserved under 1000Hz decimation').toBeTruthy();
        expect(Math.abs(out.velocityY - (-0.5)) < 1e-6, 'exact -0.5 px/ms velocityY preserved under 1000Hz decimation').toBeTruthy();
    });

    it('velocity tracker uses hardware srcEvent.timeStamp, skips stale samples, handles backward jumps, and skips rebase coalesced events', function() {
        // 1. Hardware srcEvent.timeStamp avoids main-thread frame jitter skew
        var jitterSession = {};
        feedFrame(jitterSession, Hammer.INPUT_START, 1000, 0, 0, 0, 0, 5000);

        var frames = [
            {wall: 1016, hw: 5016, x: 16},
            {wall: 1042, hw: 5032, x: 32}, // delayed 10ms on main thread
            {wall: 1048, hw: 5048, x: 48}
        ];
        var lastFrame;
        for (var i = 0; i < frames.length; i++) {
            var f = frames[i];
            var sub = [];
            for (var s = 4; s <= 16; s += 4) {
                sub.push({timeStamp: f.hw - 16 + s, clientX: f.x - 16 + s, clientY: 0});
            }
            lastFrame = feedFrame(jitterSession, Hammer.INPUT_MOVE, f.wall, f.x, 0, f.x, 0, f.hw, sub);
        }
        expect(Math.abs(lastFrame.velocityX - 1.0) < 1e-6, 'main-thread stall does not spike velocity').toBeTruthy();

        // 2. Stale coalesced events older than VELOCITY_HORIZON_MS (100ms) are skipped before buffering
        var staleSession = {};
        var staleMove = feedFrame(staleSession, Hammer.INPUT_MOVE, 5020, 170, 0, 170, 0, 5020, [
            {timeStamp: 4850, clientX: 0, clientY: 0},
            {timeStamp: 4880, clientX: 30, clientY: 0},
            {timeStamp: 4910, clientX: 60, clientY: 0},
            {timeStamp: 4940, clientX: 90, clientY: 0},
            {timeStamp: 4980, clientX: 130, clientY: 0},
            {timeStamp: 5020, clientX: 170, clientY: 0}
        ]);
        expect(staleSession.velocitySamples[0].t, 'stale coalesced events >100ms old are skipped before buffering').toBe(4940);
        expect(Math.abs(staleMove.velocityX - 1.0) < 1e-6, 'velocityX computed cleanly from in-horizon coalesced samples').toBeTruthy();

        // 3. Coalesced PointerEvents are skipped on rebase INPUT_MOVE immediately after partial liftoff
        var rebaseSession = {};
        feedFrame(rebaseSession, Hammer.INPUT_START, 1000, 0, 0, 0, 0, 5000, null, [{clientX: 0, clientY: 0}, {clientX: 100, clientY: 0}]);
        feedFrame(rebaseSession, Hammer.INPUT_END, 1016, 0, 0, 100, 0, 5016, null, [{clientX: 0, clientY: 0}, {clientX: 100, clientY: 0}]);

        var coalescedCalled = 0;
        var rebasedMove = feedFrame(
            rebaseSession, Hammer.INPUT_MOVE, 1032, 0, 0, 12, 0, 5032,
            function() {
                coalescedCalled++;
                return [
                    {timeStamp: 5020, clientX: 0, clientY: 0},
                    {timeStamp: 5026, clientX: 6, clientY: 0},
                    {timeStamp: 5032, clientX: 12, clientY: 0}
                ];
            },
            [{clientX: 12, clientY: 0}]
        );
        expect(coalescedCalled, 'getCoalescedEvents is skipped on rebase frame after INPUT_END').toBe(0);
        expect(Math.abs(rebasedMove.velocityX) < 1e-6, 'rebased move does not inject false velocity from coalesced pre-liftoff samples').toBeTruthy();

        // 5. Empty or 1-element getCoalescedEvents() falls back cleanly to main event sample
        var singleCoalSession = {};
        feedFrame(singleCoalSession, Hammer.INPUT_START, 1000, 0, 0, 0, 0, 5000);
        var emptyCoalMove = feedFrame(singleCoalSession, Hammer.INPUT_MOVE, 1010, 10, 0, 10, 0, 5010, []);
        expect(Math.abs(emptyCoalMove.velocityX - 1.0) < 1e-6, 'empty getCoalescedEvents() falls back to main sample').toBeTruthy();

        var oneCoalMove = feedFrame(singleCoalSession, Hammer.INPUT_MOVE, 1020, 20, 0, 20, 0, 5020, [{timeStamp: 5020, clientX: 20, clientY: 0}]);
        expect(Math.abs(oneCoalMove.velocityX - 1.0) < 1e-6, 'single-entry getCoalescedEvents() falls back to main sample').toBeTruthy();

        // 6. Zero-delta stationary move preserves prevInput.direction
        var stationarySession = {};
        feedInterval(stationarySession, Hammer.INPUT_START, 0, 0, 0);
        feedInterval(stationarySession, Hammer.INPUT_MOVE, 10, 20, 0);
        var zeroPause = feedInterval(stationarySession, Hammer.INPUT_MOVE, 70, 20, 0);
        expect(zeroPause.velocity, 'paused move zeroes velocity').toBe(0);
        expect(zeroPause.direction, 'stationary move preserves previous direction').toBe(Hammer.DIRECTION_RIGHT);

        // 7. Sub-ms positive dt on sole origin sample does not overwrite start anchor
        var subMsSession = {};
        feedInterval(subMsSession, Hammer.INPUT_START, 1000.0, 0, 0);
        feedInterval(subMsSession, Hammer.INPUT_MOVE, 1000.8, 1.6, 0);
        var subMsNext = feedInterval(subMsSession, Hammer.INPUT_MOVE, 1004.0, 8.0, 0);
        expect(Math.abs(subMsNext.velocityX - 2.0) < 1e-6, 'sub-ms move after start preserves origin anchor (true 2.0 px/ms)').toBeTruthy();

        // 8. Coalesced outer frame arriving > 20ms after last coalesced sample is NOT dropped as VSync duplicate
        var vsyncSession = {};
        feedFrame(vsyncSession, Hammer.INPUT_START, 1000, 0, 0, 0, 0, 5000);
        var stopMove = feedFrame(
            vsyncSession, Hammer.INPUT_MOVE, 1038, 16, 0, 16, 0, 5038,
            [
                {timeStamp: 5004, clientX: 8, clientY: 0},
                {timeStamp: 5008, clientX: 16, clientY: 0}
            ]
        );
        expect(stopMove.velocityX < 0.5, 'outer frame 30ms after last coalesced point is recorded instead of reporting stale 2.0 px/ms').toBeTruthy();

        // 9. Coarse 1ms-quantized dt === 0 move on sole origin sample preserves start anchor
        var coarseSession = {};
        feedInterval(coarseSession, Hammer.INPUT_START, 1000, 0, 0);
        feedInterval(coarseSession, Hammer.INPUT_MOVE, 1000, 50, 0);
        var coarseEnd = feedInterval(coarseSession, Hammer.INPUT_END, 1010, 50, 0);
        expect(coarseEnd.velocityX, 'dt === 0 move after start preserves origin anchor (50px / 10ms = 5.0 px/ms)').toBeCloseTo(5.0, 6);
        expect(coarseEnd.direction, 'coarse flick preserves rightward direction').toBe(Hammer.DIRECTION_RIGHT);

        // 10. Direction reversal flips weighted velocity sign and direction cleanly
        var revSession = {};
        feedInterval(revSession, Hammer.INPUT_START, 0, 0, 0);
        feedInterval(revSession, Hammer.INPUT_MOVE, 10, 30, 0);
        feedInterval(revSession, Hammer.INPUT_MOVE, 20, 60, 0);
        feedInterval(revSession, Hammer.INPUT_MOVE, 30, 30, 0);
        var revMove = feedInterval(revSession, Hammer.INPUT_MOVE, 40, 0, 0);
        expect(revMove.velocityX, 'reversing drag yields negative velocityX').toBeLessThan(-1.0);
        expect(revMove.direction, 'reversing drag switches direction to DIRECTION_LEFT').toBe(Hammer.DIRECTION_LEFT);
    });
});
