(function() {
    function feedInterval(session, eventType, timeStamp, deltaX, deltaY, extra) {
        var inp = $H.assign({
            eventType: eventType,
            timeStamp: timeStamp,
            deltaX: deltaX,
            deltaY: deltaY
        }, extra);
        $H.computeIntervalInputData(session, inp);
        session.prevInput = inp;
        return inp;
    }

    function makePointerFrame(eventType, timeStamp, deltaX, deltaY, x, y, domTimeStamp, coalesced, pointers) {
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
        return {
            eventType: eventType,
            timeStamp: timeStamp,
            deltaX: deltaX,
            deltaY: deltaY,
            pointers: pointers || [{clientX: x, clientY: y}],
            srcEvent: srcEvent
        };
    }

    QUnit.module('Velocity Tracker');

    QUnit.test('weighted velocity tracker: constant speed, late flick, pause stop, peel-off, 1-frame flick, cancel, and buffer cap', function(assert) {
        // 1. Constant velocity (0.8 px/ms X, -0.4 px/ms Y) with uneven intervals -> exact slope
        var s1 = {};
        var times = [0, 8, 21, 33, 50, 66, 85, 100];
        var out;
        for (var i = 0; i < times.length; i++) {
            out = feedInterval(s1, i === 0 ? Hammer.INPUT_START : Hammer.INPUT_MOVE, times[i], times[i] * 0.8, times[i] * -0.4);
        }
        assert.ok(Math.abs(out.velocityX - 0.8) < 1e-6, 'exact velocityX (0.8 px/ms) on uneven intervals');
        assert.ok(Math.abs(out.velocityY - (-0.4)) < 1e-6, 'exact velocityY (-0.4 px/ms) on uneven intervals');
        assert.ok(Math.abs(out.velocity - 0.8) < 1e-6, 'dominant axis velocity matches velocityX');
        assert.equal(out.direction, Hammer.DIRECTION_RIGHT, 'direction derived from weighted velocity');

        // 2. Liftoff peel-off shift on INPUT_END is ignored when >= 2 move samples exist
        out = feedInterval(s1, Hammer.INPUT_END, 108, 72, -35);
        assert.ok(Math.abs(out.velocityX - 0.8) < 1e-6, 'capacitive peel-off shift on INPUT_END does not corrupt release velocity');

        // 3. Pausing > 40ms before INPUT_END zeroes velocity cleanly (no phantom swipe after stop)
        var s2 = {};
        feedInterval(s2, Hammer.INPUT_START, 0, 0, 0);
        feedInterval(s2, Hammer.INPUT_MOVE, 10, 15, 0);
        feedInterval(s2, Hammer.INPUT_MOVE, 20, 30, 0);
        out = feedInterval(s2, Hammer.INPUT_END, 80, 30, 0);
        assert.equal(out.velocityX, 0, 'velocityX resets to 0 when pointer pauses > 40ms before lift');
        assert.equal(out.velocity, 0, 'velocity resets to 0 after pause');

        // 4. Slow drag followed by fast late flick (> 100ms total) reflects recent flick velocity
        var s3 = {};
        var slowPts = [[0, 0], [20, 2], [40, 4], [60, 6], [80, 8], [100, 10], [120, 12], [130, 22], [140, 32], [150, 42]];
        for (var j = 0; j < slowPts.length; j++) {
            feedInterval(s3, j === 0 ? Hammer.INPUT_START : Hammer.INPUT_MOVE, slowPts[j][0], slowPts[j][1], 0);
        }
        out = feedInterval(s3, Hammer.INPUT_END, 155, 42, 0);
        assert.ok(out.velocityX > 0.5, 'recency-weighted LSQ1 captures late flick velocity (' + out.velocityX.toFixed(3) + ' px/ms)');

        // 5. Fast 1-frame flick (INPUT_START -> INPUT_END with no INPUT_MOVE) still computes velocity
        var s4 = {};
        feedInterval(s4, Hammer.INPUT_START, 0, 0, 0);
        out = feedInterval(s4, Hammer.INPUT_END, 20, 40, 0);
        assert.ok(Math.abs(out.velocityX - 2.0) < 1e-6, '1-frame flick computes exact velocity');

        // 6. INPUT_CANCEL clears samples and zeroes velocity
        var s5 = {};
        feedInterval(s5, Hammer.INPUT_START, 0, 0, 0);
        feedInterval(s5, Hammer.INPUT_MOVE, 15, 30, 0);
        out = feedInterval(s5, Hammer.INPUT_CANCEL, 25, 30, 0);
        assert.equal(out.velocity, 0, 'INPUT_CANCEL zeroes velocity');
        assert.equal(s5.velocitySamples.length, 0, 'INPUT_CANCEL clears velocity sample buffer');

        // 7. velocitySamples buffer stays bounded at 32 samples under >250Hz continuous drags
        var s6 = {};
        for (var k = 0; k < 50; k++) {
            var t = k * 3;
            out = feedInterval(s6, k === 0 ? Hammer.INPUT_START : Hammer.INPUT_MOVE, t, t * 1.0, 0);
        }
        assert.equal(s6.velocitySamples.length, 32, 'velocitySamples capped at VELOCITY_HISTORY_CAPACITY (32)');
        assert.ok(Math.abs(out.velocityX - 1.0) < 1e-6, 'velocity remains exact (1.0 px/ms) after ring buffer eviction');
    });

    QUnit.test('coalesced PointerEvent sub-frame samples, out-of-order guards, and multi-pointer centroid scaling', function(assert) {
        var session = {};

        // Start at t=1000 (Date.now() clock domain, whereas DOMHighResTimeStamp is ~5000ms)
        var startInput = makePointerFrame(Hammer.INPUT_START, 1000, 0, 0, 100, 100, 5000);
        $H.computeIntervalInputData(session, startInput);
        session.prevInput = startInput;

        // Pause > 40ms, then 60Hz frame carries 3 coalesced sub-frame flick samples at 2.0 px/ms
        var moveInput = makePointerFrame(Hammer.INPUT_MOVE, 1068, 16, 0, 116, 100, 5068, [
            {timeStamp: 5060, clientX: 100, clientY: 100},
            {timeStamp: 5064, clientX: 108, clientY: 100},
            {timeStamp: 5068, clientX: 116, clientY: 100}
        ]);
        $H.computeIntervalInputData(session, moveInput);

        assert.equal(session.velocitySamples.length, 3, 'all 3 sub-frame coalesced samples recorded after pause reset');
        assert.ok(Math.abs(moveInput.velocityX - 2.0) < 1e-6, 'exact 2.0 px/ms flick velocity recovered from coalesced events');

        // Out-of-order coalesced sample before last sample does not wipe buffer
        var moveInput2 = makePointerFrame(Hammer.INPUT_MOVE, 1076, 32, 0, 132, 100, 5076, [
            {timeStamp: 5067, clientX: 114, clientY: 100},
            {timeStamp: 5072, clientX: 124, clientY: 100},
            {timeStamp: 5076, clientX: 132, clientY: 100}
        ]);
        $H.computeIntervalInputData(session, moveInput2);

        assert.equal(session.velocitySamples.length, 5, 'older coalesced sample skipped without wiping prior samples');
        assert.ok(Math.abs(moveInput2.velocityX - 2.0) < 1e-6, 'velocity remains exact across frames with coalesced events');

        // Multi-pointer coalesced move scales delta by 1 / pointers.length (centroid velocity)
        var multiSession = {};
        $H.computeIntervalInputData(multiSession, makePointerFrame(
            Hammer.INPUT_START, 2000, 0, 0, 0, 0, 6000, null, [{clientX: 0, clientY: 0}, {clientX: 100, clientY: 0}]
        ));
        var mMove = makePointerFrame(
            Hammer.INPUT_MOVE, 2010, 10, 0, 20, 0, 6010,
            [{timeStamp: 6005, clientX: 10, clientY: 0}, {timeStamp: 6010, clientX: 20, clientY: 0}],
            [{clientX: 20, clientY: 0}, {clientX: 100, clientY: 0}]
        );
        $H.computeIntervalInputData(multiSession, mMove);
        assert.ok(Math.abs(mMove.velocityX - 1.0) < 1e-6, '2-pointer coalesced centroid velocity is 1.0 px/ms');
    });

    QUnit.test('multi-pointer coalesced events, staggered hardware timestamps, and stationary-move flick', function(assert) {
        // 1. Two fingers moving smoothly right at 1.0 px/ms across frames with per-finger coalesced events
        var session = {};
        $H.computeIntervalInputData(session, makePointerFrame(
            Hammer.INPUT_START, 100, 0, 0, 0, 0, 100, null, [{clientX: 0, clientY: 0}, {clientX: 0, clientY: 100}]
        ));

        $H.computeIntervalInputData(session, makePointerFrame(
            Hammer.INPUT_MOVE, 116, 8, 0, 16, 0, 116,
            [
                {timeStamp: 104, clientX: 4, clientY: 0},
                {timeStamp: 108, clientX: 8, clientY: 0},
                {timeStamp: 112, clientX: 12, clientY: 0},
                {timeStamp: 116, clientX: 16, clientY: 0}
            ],
            [{clientX: 16, clientY: 0}, {clientX: 0, clientY: 100}]
        ));

        var f2Frame1 = makePointerFrame(
            Hammer.INPUT_MOVE, 116, 16, 0, 16, 100, 116,
            [
                {timeStamp: 104, clientX: 4, clientY: 100},
                {timeStamp: 108, clientX: 8, clientY: 100},
                {timeStamp: 112, clientX: 12, clientY: 100},
                {timeStamp: 116, clientX: 16, clientY: 100}
            ],
            [{clientX: 16, clientY: 0}, {clientX: 16, clientY: 100}]
        );
        $H.computeIntervalInputData(session, f2Frame1);
        assert.ok(Math.abs(f2Frame1.velocityX - 1.0) < 1e-6, '2-finger frame 1 velocityX stays exact 1.0 px/ms');

        // Frame 2: staggered hardware timestamps (132.0ms then 131.5ms) skip without wiping velocity
        $H.computeIntervalInputData(session, makePointerFrame(
            Hammer.INPUT_MOVE, 132, 24, 0, 32, 0, 132.0, null, [{clientX: 32, clientY: 0}, {clientX: 16, clientY: 100}]
        ));
        var f2Frame2 = makePointerFrame(
            Hammer.INPUT_MOVE, 132, 32, 0, 32, 100, 131.5, null, [{clientX: 32, clientY: 0}, {clientX: 32, clientY: 100}]
        );
        $H.computeIntervalInputData(session, f2Frame2);
        assert.ok(f2Frame2.velocityX > 0.5, 'small staggered negative dt skips sample without wiping velocity to 0');
        assert.ok(session.velocitySamples.length >= 2, 'velocity sample buffer preserved across staggered hardware timestamp');

        // 2. INPUT_START + stationary 0px INPUT_MOVE + fast INPUT_END still computes flick velocity
        var flickSession = {};
        $H.computeIntervalInputData(flickSession, makePointerFrame(Hammer.INPUT_START, 0, 0, 0, 0, 0, 1000));
        $H.computeIntervalInputData(flickSession, makePointerFrame(Hammer.INPUT_MOVE, 5, 0, 0, 0, 0, 1005));
        var flickEnd = makePointerFrame(Hammer.INPUT_END, 20, 60, 0, 60, 0, 1020);
        $H.computeIntervalInputData(flickSession, flickEnd);
        assert.ok(flickEnd.velocityX > 1.0, 'fast flick on INPUT_END after single stationary move computes positive velocity');
    });

    QUnit.test('1000Hz coalesced PointerEvents preserve full 100ms velocity horizon and skip malformed/non-finite entries', function(assert) {
        var session = {};
        var t0 = 3000;
        var domT0 = 7000;

        $H.computeIntervalInputData(session, makePointerFrame(Hammer.INPUT_START, t0, 0, 0, 0, 0, domT0));

        // 5 frames at 60Hz (80ms total), each carrying 16 coalesced 1000Hz samples at (1.5, -0.5) px/ms
        var out;
        for (var frame = 1; frame <= 5; frame++) {
            var frameEnd = frame * 16;
            var coalesced = [];
            for (var dt = (frame - 1) * 16 + 1; dt <= frameEnd; dt++) {
                coalesced.push({timeStamp: domT0 + dt, clientX: dt * 1.5, clientY: dt * -0.5});
            }
            if (frame === 3) {
                coalesced.splice(4, 0, {timeStamp: domT0 + frameEnd - 8});
            }
            out = makePointerFrame(
                Hammer.INPUT_MOVE, t0 + frameEnd, frameEnd * 1.5, frameEnd * -0.5,
                frameEnd * 1.5, frameEnd * -0.5, domT0 + frameEnd, coalesced
            );
            $H.computeIntervalInputData(session, out);
        }

        var samples = session.velocitySamples;
        var span = samples[samples.length - 1].t - samples[0].t;
        assert.ok(span >= 70, '1000Hz coalesced input preserves full window span (span=' + span + 'ms)');
        assert.ok(Math.abs(out.velocityX - 1.5) < 1e-6, 'exact 1.5 px/ms velocityX preserved under 1000Hz decimation');
        assert.ok(Math.abs(out.velocityY - (-0.5)) < 1e-6, 'exact -0.5 px/ms velocityY preserved under 1000Hz decimation');

        // NaN and Infinity coalesced coordinates are ignored without poisoning velocity or direction
        var nanSession = {};
        $H.computeIntervalInputData(nanSession, makePointerFrame(Hammer.INPUT_START, 1000, 0, 0, 100, 100, 5000));
        var nanMove = makePointerFrame(Hammer.INPUT_MOVE, 1016, 32, 0, 132, 100, 5016, [
            {timeStamp: 5004, clientX: 108, clientY: 100},
            {timeStamp: 5008, clientX: NaN, clientY: 100},
            {timeStamp: 5012, clientX: Infinity, clientY: 100},
            {timeStamp: 5016, clientX: 132, clientY: 100}
        ]);
        $H.computeIntervalInputData(nanSession, nanMove);
        assert.ok(isFinite(nanMove.velocityX) && Math.abs(nanMove.velocityX - 2.0) < 1e-6, 'NaN/Infinity coalesced coords do not poison velocityX');
        assert.equal(nanMove.direction, Hammer.DIRECTION_RIGHT, 'direction stays DIRECTION_RIGHT instead of DIRECTION_DOWN');

        // srcEvent with NaN clientX safely skips coalesced reconstruction
        var nanSrcSession = {};
        $H.computeIntervalInputData(nanSrcSession, makePointerFrame(Hammer.INPUT_START, 2000, 0, 0, 0, 0, 6000));
        var nanSrcMove = makePointerFrame(
            Hammer.INPUT_MOVE, 2010, 20, 0, NaN, 0, 6010,
            [{timeStamp: 6005, clientX: 10, clientY: 0}, {timeStamp: 6010, clientX: 20, clientY: 0}],
            [{clientX: 20, clientY: 0}]
        );
        $H.computeIntervalInputData(nanSrcSession, nanSrcMove);
        assert.ok(isFinite(nanSrcMove.velocityX) && Math.abs(nanSrcMove.velocityX - 2.0) < 1e-6, 'NaN srcEvent.clientX skips coalesced loop cleanly');
    });

    QUnit.test('velocity tracker uses hardware srcEvent.timeStamp, skips stale samples, handles backward jumps, and skips rebase coalesced events', function(assert) {
        // 1. Hardware srcEvent.timeStamp avoids main-thread frame jitter skew
        var jitterSession = {};
        $H.computeIntervalInputData(jitterSession, makePointerFrame(Hammer.INPUT_START, 1000, 0, 0, 0, 0, 5000));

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
            lastFrame = makePointerFrame(Hammer.INPUT_MOVE, f.wall, f.x, 0, f.x, 0, f.hw, sub);
            $H.computeIntervalInputData(jitterSession, lastFrame);
        }
        assert.ok(Math.abs(lastFrame.velocityX - 1.0) < 1e-6, 'main-thread stall does not spike velocity');

        // 2. Stale coalesced events older than VELOCITY_HORIZON_MS (100ms) are skipped before buffering
        var staleSession = {};
        var staleMove = makePointerFrame(Hammer.INPUT_MOVE, 5020, 170, 0, 170, 0, 5020, [
            {timeStamp: 4850, clientX: 0, clientY: 0},
            {timeStamp: 4880, clientX: 30, clientY: 0},
            {timeStamp: 4910, clientX: 60, clientY: 0},
            {timeStamp: 4940, clientX: 90, clientY: 0},
            {timeStamp: 4980, clientX: 130, clientY: 0},
            {timeStamp: 5020, clientX: 170, clientY: 0}
        ]);
        $H.computeIntervalInputData(staleSession, staleMove);
        assert.equal(staleSession.velocitySamples[0].t, 4940, 'stale coalesced events >100ms old are skipped before buffering');
        assert.ok(Math.abs(staleMove.velocityX - 1.0) < 1e-6, 'velocityX computed cleanly from in-horizon coalesced samples');

        // 3. Large backward timestamp jump (> 100ms) resets velocitySamples so new samples are tracked
        var jumpSession = {};
        $H.computeIntervalInputData(jumpSession, makePointerFrame(Hammer.INPUT_START, 5000, 0, 0, 0, 0, 5000));
        $H.computeIntervalInputData(jumpSession, makePointerFrame(Hammer.INPUT_MOVE, 5010, 10, 0, 10, 0, 5010));
        $H.computeIntervalInputData(jumpSession, makePointerFrame(Hammer.INPUT_MOVE, 4700, 20, 0, 20, 0, 4700));
        var afterJump = makePointerFrame(Hammer.INPUT_MOVE, 4710, 40, 0, 40, 0, 4710);
        $H.computeIntervalInputData(jumpSession, afterJump);
        assert.equal(jumpSession.velocitySamples.length, 2, 'large backward timestamp jump resets buffer and tracks new samples');
        assert.ok(Math.abs(afterJump.velocityX - 2.0) < 1e-6, 'velocityX reflects new clock domain (2.0 px/ms) after backward jump');

        // 4. Coalesced PointerEvents are skipped on rebase INPUT_MOVE immediately after partial liftoff
        var rebaseSession = {};
        var sStart = makePointerFrame(Hammer.INPUT_START, 1000, 0, 0, 0, 0, 5000, null, [{clientX: 0, clientY: 0}, {clientX: 100, clientY: 0}]);
        $H.computeIntervalInputData(rebaseSession, sStart);
        rebaseSession.prevInput = sStart;

        var partialEnd = makePointerFrame(Hammer.INPUT_END, 1016, 0, 0, 100, 0, 5016, null, [{clientX: 0, clientY: 0}, {clientX: 100, clientY: 0}]);
        $H.computeIntervalInputData(rebaseSession, partialEnd);
        rebaseSession.prevInput = partialEnd;

        var coalescedCalled = 0;
        var rebasedMove = makePointerFrame(
            Hammer.INPUT_MOVE, 1032, 0, 0, 12, 0, 5032,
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
        $H.computeIntervalInputData(rebaseSession, rebasedMove);
        assert.equal(coalescedCalled, 0, 'getCoalescedEvents is skipped on rebase frame after INPUT_END');
        assert.ok(Math.abs(rebasedMove.velocityX) < 1e-6, 'rebased move does not inject false velocity from coalesced pre-liftoff samples');

        // 5. Empty or 1-element getCoalescedEvents() falls back cleanly to main event sample
        var singleCoalSession = {};
        $H.computeIntervalInputData(singleCoalSession, makePointerFrame(Hammer.INPUT_START, 1000, 0, 0, 0, 0, 5000));
        var emptyCoalMove = makePointerFrame(Hammer.INPUT_MOVE, 1010, 10, 0, 10, 0, 5010, []);
        $H.computeIntervalInputData(singleCoalSession, emptyCoalMove);
        assert.ok(Math.abs(emptyCoalMove.velocityX - 1.0) < 1e-6, 'empty getCoalescedEvents() falls back to main sample');

        var oneCoalMove = makePointerFrame(Hammer.INPUT_MOVE, 1020, 20, 0, 20, 0, 5020, [{timeStamp: 5020, clientX: 20, clientY: 0}]);
        $H.computeIntervalInputData(singleCoalSession, oneCoalMove);
        assert.ok(Math.abs(oneCoalMove.velocityX - 1.0) < 1e-6, 'single-entry getCoalescedEvents() falls back to main sample');

        // 6. Zero-delta stationary move preserves prevInput.direction
        var stationarySession = {};
        feedInterval(stationarySession, Hammer.INPUT_START, 0, 0, 0);
        feedInterval(stationarySession, Hammer.INPUT_MOVE, 10, 20, 0);
        var zeroPause = feedInterval(stationarySession, Hammer.INPUT_MOVE, 70, 20, 0);
        assert.equal(zeroPause.velocity, 0, 'paused move zeroes velocity');
        assert.equal(zeroPause.direction, Hammer.DIRECTION_RIGHT, 'stationary move preserves previous direction');
    });

    QUnit.test('guards sub-ms dt spikes, high-Hz stationary-then-flick, post-pause peel-off, VSync coalesced dupes, and clock/finite edge cases', function(assert) {
        // 1. Sub-millisecond 2-finger PointerEvent skew (0.05ms) does not spike velocity > maxVelocity
        var twoFingerSession = {};
        $H.computeIntervalInputData(twoFingerSession, makePointerFrame(
            Hammer.INPUT_START, 1000, 0, 0, 0, 0, 5000.0, null, [{clientX: 0, clientY: 0}, {clientX: 0, clientY: 100}]
        ));
        $H.computeIntervalInputData(twoFingerSession, makePointerFrame(
            Hammer.INPUT_MOVE, 1016, 16, 0, 32, 0, 5016.0, null, [{clientX: 32, clientY: 0}, {clientX: 0, clientY: 100}]
        ));
        var skewed = makePointerFrame(
            Hammer.INPUT_MOVE, 1016, 32, 0, 32, 100, 5016.05, null, [{clientX: 32, clientY: 0}, {clientX: 32, clientY: 100}]
        );
        $H.computeIntervalInputData(twoFingerSession, skewed);
        assert.ok(Math.abs(skewed.velocityX - 2.0) < 1e-6, '0.05ms 2-finger PointerEvent skew computes exact 2.0 px/ms instead of spiking');

        // 2. High-Hz stationary samples (>= 3 at 0,0) followed by 1-frame flick still computes positive flick velocity
        var highHzSession = {};
        feedInterval(highHzSession, Hammer.INPUT_START, 0, 0, 0);
        feedInterval(highHzSession, Hammer.INPUT_MOVE, 4, 0, 0);
        feedInterval(highHzSession, Hammer.INPUT_MOVE, 8, 0, 0);
        var highHzEnd = feedInterval(highHzSession, Hammer.INPUT_END, 20, 60, 0);
        assert.ok(highHzEnd.velocityX > 2.0, '1-frame flick after >= 2 stationary high-Hz samples still computes positive velocity');

        // 3. Post-pause tiny 2px capacitive peel-off does not fire false swipe velocity, while genuine 50px flick still works
        var peelSession = {};
        feedInterval(peelSession, Hammer.INPUT_START, 0, 0, 0);
        feedInterval(peelSession, Hammer.INPUT_MOVE, 10, 20, 0);
        feedInterval(peelSession, Hammer.INPUT_MOVE, 20, 40, 0);
        feedInterval(peelSession, Hammer.INPUT_MOVE, 80, 40, 0);
        var peelEnd = feedInterval(peelSession, Hammer.INPUT_END, 82, 42, 0);
        assert.strictEqual(peelEnd.velocityX, 0, '2px post-pause liftoff peel-off keeps velocityX === 0');

        var postPauseFlick = {};
        feedInterval(postPauseFlick, Hammer.INPUT_START, 0, 0, 0);
        feedInterval(postPauseFlick, Hammer.INPUT_MOVE, 10, 20, 0);
        feedInterval(postPauseFlick, Hammer.INPUT_MOVE, 80, 20, 0);
        var flickEnd = feedInterval(postPauseFlick, Hammer.INPUT_END, 95, 70, 0);
        assert.ok(flickEnd.velocityX > 2.0, 'genuine 50px flick after pause still computes positive velocity');

        // 4. Duplicate-position VSync srcEvent after coalesced samples preserves true hardware velocity
        var vsyncSession = {};
        $H.computeIntervalInputData(vsyncSession, makePointerFrame(Hammer.INPUT_START, 1000, 0, 0, 100, 100, 5000));
        var vsyncMove = makePointerFrame(Hammer.INPUT_MOVE, 1016, 16, 0, 116, 100, 5016, [
            {timeStamp: 5004, clientX: 108, clientY: 100},
            {timeStamp: 5008, clientX: 116, clientY: 100}
        ]);
        $H.computeIntervalInputData(vsyncSession, vsyncMove);
        assert.ok(Math.abs(vsyncMove.velocityX - 2.0) < 1e-6, 'stale VSync timestamp at same position as last coalesced event does not halve velocity');

        // 5. Infinity srcEvent.timeStamp and timeStamp === 0 -> 16 clock transitions do not poison or drop velocity
        var infTsSession = {};
        $H.computeIntervalInputData(infTsSession, makePointerFrame(Hammer.INPUT_START, 1000, 0, 0, 0, 0, 5000));
        var infTsMove = makePointerFrame(Hammer.INPUT_MOVE, 1010, 20, 0, 20, 0, Infinity);
        $H.computeIntervalInputData(infTsSession, infTsMove);
        assert.ok(isFinite(infTsMove.velocityX) && Math.abs(infTsMove.velocityX - 2.0) < 1e-6, 'Infinity srcEvent.timeStamp falls back to consistent session clock');

        var zeroTsSession = {};
        $H.computeIntervalInputData(zeroTsSession, makePointerFrame(Hammer.INPUT_START, 1700000000000, 0, 0, 0, 0, 0));
        var zeroTsMove = makePointerFrame(Hammer.INPUT_MOVE, 1700000000016, 32, 0, 32, 0, 16);
        $H.computeIntervalInputData(zeroTsSession, zeroTsMove);
        assert.ok(Math.abs(zeroTsMove.velocityX - 2.0) < 1e-6, 'srcEvent.timeStamp 0 -> 16 preserves first-frame velocity without clock domain reset');
    });
})();
