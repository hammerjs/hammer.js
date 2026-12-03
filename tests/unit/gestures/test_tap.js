(function() {
    var managers = [];

    function track(mgr) {
        managers.push(mgr);
        return mgr;
    }

    function createTripleTapRig() {
        var el = utils.createHitArea();
        var hm = track(new Hammer(el, {recognizers: []}));
        var tap = new Hammer.Tap({interval: 60});
        var doubleTap = new Hammer.Tap({event: 'doubleTap', taps: 2, interval: 60});
        var tripleTap = new Hammer.Tap({event: 'tripleTap', taps: 3, interval: 60});

        hm.add([tripleTap, doubleTap, tap]);
        tripleTap.recognizeWith([doubleTap, tap]);
        doubleTap.recognizeWith(tap);
        doubleTap.requireFailure(tripleTap);
        tap.requireFailure([tripleTap, doubleTap]);

        var counts = {tap: 0, doubleTap: 0, tripleTap: 0};
        hm.on('tap doubleTap tripleTap', function(ev) {
            counts[ev.type]++;
        });
        return {el: el, hammer: hm, counts: counts};
    }

    QUnit.module('Tap Gesture', {
        afterEach: function() {
            while (managers.length) {
                managers.pop().destroy();
            }
        }
    });

    QUnit.test('tripleTap, doubleTap, and single tap are mutually exclusive with requireFailure', function(assert) {
        var done = assert.async();
        assert.expect(3);

        var r3 = createTripleTapRig();
        var r2 = createTripleTapRig();
        var r1 = createTripleTapRig();

        utils.dispatchTap(r3.el, 50, 50, 3);
        utils.dispatchTap(r2.el, 50, 50, 2);
        utils.dispatchTap(r1.el, 50, 50, 1);

        setTimeout(function() {
            assert.deepEqual(r3.counts, {tap: 0, doubleTap: 0, tripleTap: 1}, 'tripleTap suppresses doubleTap and tap');
            assert.deepEqual(r2.counts, {tap: 0, doubleTap: 1, tripleTap: 0}, 'doubleTap suppresses tripleTap and tap');
            assert.deepEqual(r1.counts, {tap: 1, doubleTap: 0, tripleTap: 0}, 'single tap fires after interval without double/triple');
            done();
        }, 90);
    });

    QUnit.test('TapRecognizer does not arm timer on start/move and resets timer on blocked tryEmit', function(assert) {
        var rig = createTripleTapRig();
        var tap = rig.hammer.get('tap');

        assert.strictEqual(tap._timer, null, 'initial tap timer is null');
        utils.dispatchTouchEvent(rig.el, 'start', 50, 50);
        assert.strictEqual(tap._timer, null, 'no timer armed on touchstart');
        utils.dispatchTouchEvent(rig.el, 'move', 52, 50);
        assert.strictEqual(tap._timer, null, 'no timer armed on touchmove');
        utils.dispatchTouchEvent(rig.el, 'end', 52, 50);

        // Second tap causes doubleTap to enter STATE_BEGAN -> tap.tryEmit() fails and resets its orphaned timer
        var resetCalls = 0;
        var origReset = tap.reset;
        tap.reset = function() {
            resetCalls++;
            return origReset.apply(this, arguments);
        };
        utils.dispatchTap(rig.el, 50, 50);
        assert.equal(tap.state, $H.STATE_FAILED, 'tap transitions to STATE_FAILED when doubleTap blocks tryEmit');
        assert.ok(resetCalls >= 3, 'tap.reset() called inside tryEmit() to cancel orphaned timer');
    });

    QUnit.test('TapRecognizer checks maxPointers, preserves tapCount with requireFailure, and resets on stop or intervening Pan', function(assert) {
        var done = assert.async();
        assert.expect(6);

        var localEl = utils.createHitArea();
        function feedTap(mgr, x, y, t) {
            utils.feedPoint(mgr, $H.INPUT_START, x, y, {target: localEl, timeStamp: t});
            utils.feedPoint(mgr, $H.INPUT_END, x, y, {target: localEl, timeStamp: t + 10});
        }

        // 1. 2-finger tap lifting sequentially must not fire a 1-finger tap
        var f1 = {clientX: 50, clientY: 50}, f2 = {clientX: 80, clientY: 50};
        var mgr0 = track(new Hammer.Manager(localEl, {recognizers: [[Hammer.Tap, {pointers: 1}]]}));
        var taps0 = utils.recordEvents(mgr0, 'tap');
        utils.feedInput(mgr0, $H.INPUT_START, [f1], null, {target: localEl, timeStamp: 10});
        utils.feedInput(mgr0, $H.INPUT_START, [f1, f2], [f2], {target: localEl, timeStamp: 15});
        utils.feedInput(mgr0, $H.INPUT_END, [f1, f2], [f2], {target: localEl, timeStamp: 25});
        utils.feedInput(mgr0, $H.INPUT_END, [f1], null, {target: localEl, timeStamp: 35});
        assert.equal(taps0.length, 0, '2-finger tap lifting 10ms apart does not emit 1-finger tap');

        // 2. Tap -> 100px Pan -> Tap must not pair into doubletap regardless of recognizer order
        function runTapPanTap(mgr) {
            var doubles = utils.recordEvents(track(mgr), 'doubletap');
            feedTap(mgr, 50, 50, 100);
            utils.feedPoint(mgr, $H.INPUT_START, 50, 50, {target: localEl, timeStamp: 130});
            utils.feedPoint(mgr, $H.INPUT_MOVE, 150, 50, {target: localEl, timeStamp: 150});
            utils.feedPoint(mgr, $H.INPUT_END, 150, 50, {target: localEl, timeStamp: 160});
            feedTap(mgr, 50, 50, 180);
            return doubles.length;
        }
        assert.equal(runTapPanTap(new Hammer(localEl)), 0, 'intervening Pan resets tap count (Pan before DoubleTap)');
        assert.equal(
            runTapPanTap(new Hammer.Manager(localEl, {
                recognizers: [[Hammer.Tap, {event: 'doubletap', taps: 2}], [Hammer.Pan, {threshold: 10}]]
            })),
            0,
            'intervening Pan resets tap count (DoubleTap before Pan)'
        );

        // 3. With requireFailure: rapid taps preserve tapCount === 2, while stop() or intervening Pan resets to 1
        function createTapReqFail(blocker) {
            var mgr = track(new Hammer.Manager(localEl, {recognizers: []}));
            var b = mgr.add(blocker);
            var tap = mgr.add(new Hammer.Tap({interval: 40}));
            tap.requireFailure(b);
            var counts = [];
            mgr.on('tap', function(ev) { counts.push(ev.tapCount); });
            return {mgr: mgr, counts: counts};
        }

        var rapid = createTapReqFail(new Hammer.Swipe());
        feedTap(rapid.mgr, 50, 50, 10);
        feedTap(rapid.mgr, 50, 50, 30);

        var stopped = createTapReqFail(new Hammer.Swipe());
        feedTap(stopped.mgr, 50, 50, 10);
        stopped.mgr.stop();
        feedTap(stopped.mgr, 50, 50, 30);

        var panned = createTapReqFail(new Hammer.Pan({threshold: 10}));
        feedTap(panned.mgr, 50, 50, 10);
        utils.feedPoint(panned.mgr, $H.INPUT_START, 50, 50, {target: localEl, timeStamp: 30});
        utils.feedPoint(panned.mgr, $H.INPUT_MOVE, 150, 50, {target: localEl, timeStamp: 40});
        utils.feedPoint(panned.mgr, $H.INPUT_END, 150, 50, {target: localEl, timeStamp: 50});
        feedTap(panned.mgr, 50, 50, 60);

        setTimeout(function() {
            assert.deepEqual(rapid.counts, [2], 'rapid taps with requireFailure emit tapCount === 2');
            assert.deepEqual(stopped.counts, [1], 'manager.stop() between taps resets tapCount to 1');
            assert.deepEqual(panned.counts, [1], 'intervening Pan drag still resets tapCount to 1');
            done();
        }, 90);
    });

    QUnit.test('Multi-pointer TapRecognizer handles sequential liftoff, trailing move/cancel/drag, and clears _input', function(assert) {
        var done = assert.async();
        assert.expect(12);

        var localEl = utils.createHitArea();
        var f1 = {clientX: 50, clientY: 50};
        var f2 = {clientX: 80, clientY: 50};

        function feed(mgr, type, pointers, changed, t) {
            utils.feedInput(mgr, type, pointers, changed, {target: localEl, timeStamp: t});
        }

        function feedTwoFingerTap(mgr, t0, firstLift, trailingMove, trailingCancel) {
            var secondLift = firstLift === f1 ? f2 : f1;
            feed(mgr, $H.INPUT_START, [f1], [f1], t0);
            feed(mgr, $H.INPUT_START, [f1, f2], [f2], t0 + 5);
            feed(mgr, $H.INPUT_END, [f1, f2], [firstLift], t0 + 15);
            if (trailingMove) {
                feed(mgr, $H.INPUT_MOVE, [secondLift], [secondLift], t0 + 20);
            }
            feed(mgr, trailingCancel ? $H.INPUT_CANCEL : $H.INPUT_END, [secondLift], [secondLift], t0 + 25);
        }

        // 1. Default single-finger doubletap must not retain _input after a single tap
        var mgr0 = track(new Hammer(localEl));
        feed(mgr0, $H.INPUT_START, [f1], [f1], 10);
        feed(mgr0, $H.INPUT_END, [f1], [f1], 20);
        assert.strictEqual(mgr0.get('doubletap')._input, null, 'default doubletap does not retain _input after a single tap');

        // 2. 2-finger double-tap with f2-first and f1-first liftoff + _input cleanup
        var mgr1 = track(new Hammer.Manager(localEl, {recognizers: [[Hammer.Tap, {event: 'twofingerdouble', pointers: 2, taps: 2}]]}));
        var d1 = utils.recordEvents(mgr1, 'twofingerdouble');
        feedTwoFingerTap(mgr1, 10, f2, false, false);
        feedTwoFingerTap(mgr1, 110, f2, false, false);
        assert.equal(d1.length, 1, '2-finger double-tap recognizes despite f2-first sequential liftoff');
        assert.strictEqual(mgr1.get('twofingerdouble')._input, null, 'TapRecognizer._input is nulled after emitting');

        var mgr2 = track(new Hammer.Manager(localEl, {recognizers: [[Hammer.Tap, {event: 'twofingerdouble', pointers: 2, taps: 2}]]}));
        var d2 = utils.recordEvents(mgr2, 'twofingerdouble');
        feedTwoFingerTap(mgr2, 10, f1, false, false);
        assert.strictEqual(mgr2.get('twofingerdouble')._input, null, 'partial multi-tap does not retain _input between taps');
        feedTwoFingerTap(mgr2, 110, f1, false, false);
        assert.equal(d2.length, 1, '2-finger double-tap recognizes when first finger lifts before second');

        // 3. 2-finger tap with requireFailure across trailing liftoff, move, cancel, and drag past threshold
        function createTwoFingerPair(withPan) {
            var mgr = track(new Hammer.Manager(localEl, {recognizers: []}));
            var dt = mgr.add(new Hammer.Tap({event: 'doubletap', pointers: 2, taps: 2, interval: 40}));
            var st = mgr.add(new Hammer.Tap({event: 'tap', pointers: 2, taps: 1, interval: 40}));
            if (withPan) {
                mgr.add(new Hammer.Pan({pointers: 1, threshold: 10}));
                st.recognizeWith(dt);
            }
            st.requireFailure(dt);
            return {mgr: mgr, dt: dt, st: st};
        }

        var pairA = createTwoFingerPair(false);
        var countsA = [];
        pairA.mgr.on('tap', function(ev) { countsA.push(ev.tapCount); });
        feedTwoFingerTap(pairA.mgr, 10, f2, false, false);

        var pairB = createTwoFingerPair(false);
        var tapsB = utils.recordEvents(pairB.mgr, 'tap');
        feedTwoFingerTap(pairB.mgr, 10, f1, true, false);

        var pairC = createTwoFingerPair(false);
        var tapsC = utils.recordEvents(pairC.mgr, 'tap');
        feedTwoFingerTap(pairC.mgr, 10, f1, false, true);

        // 4. Remaining finger dragging past threshold cancels pending 2-finger tap and releases 1-finger Pan
        var pairD = createTwoFingerPair(true);
        var tapsD = utils.recordEvents(pairD.mgr, 'tap');
        var pansD = utils.recordEvents(pairD.mgr, 'panstart');
        feed(pairD.mgr, $H.INPUT_START, [f1], [f1], 10);
        feed(pairD.mgr, $H.INPUT_START, [f1, f2], [f2], 15);
        feed(pairD.mgr, $H.INPUT_END, [f1, f2], [f2], 25);
        utils.feedPoint(pairD.mgr, $H.INPUT_MOVE, 100, 50, {target: localEl, timeStamp: 35});
        utils.feedPoint(pairD.mgr, $H.INPUT_MOVE, 200, 50, {target: localEl, timeStamp: 45});

        setTimeout(function() {
            assert.deepEqual(countsA, [1], '2-finger tap with requireFailure emits after trailing finger liftoff');
            assert.strictEqual(pairA.st._input, null, 'delayed TapRecognizer._input is nulled after emitting');
            assert.equal(tapsB.length, 1, '2-finger tap with requireFailure survives trailing INPUT_MOVE and f1-first liftoff');
            assert.equal(tapsC.length, 0, 'trailing INPUT_CANCEL still cancels pending multi-pointer tap');
            assert.equal(tapsD.length, 0, 'dragging remaining finger cancels pending 2-finger tap');
            assert.equal(pansD.length, 1, '1-finger Pan is allowed to start once trailing finger drags past threshold');
            assert.equal(pairD.dt.count, 0, 'trailing drag resets partial 2-finger doubletap count');
            done();
        }, 80);
    });

    QUnit.test('TapRecognizer resets multi-tap count when exceeding posThreshold or interval', function(assert) {
        var localEl = utils.createHitArea();
        var mgr = track(new Hammer.Manager(localEl, {
            recognizers: [[Hammer.Tap, {event: 'doubletap', taps: 2, posThreshold: 10, interval: 100}]]
        }));
        var doubles = utils.recordEvents(mgr, 'doubletap');

        function tapAt(x, y, t) {
            utils.feedPoint(mgr, $H.INPUT_START, x, y, {target: localEl, timeStamp: t});
            utils.feedPoint(mgr, $H.INPUT_END, x, y, {target: localEl, timeStamp: t + 10});
        }

        tapAt(50, 50, 100);
        tapAt(100, 50, 130);
        assert.equal(doubles.length, 0, 'taps farther apart than posThreshold do not trigger doubletap');
        assert.equal(mgr.get('doubletap').count, 1, 'count resets to 1 after posThreshold miss');

        mgr.get('doubletap').pTime -= 200;
        tapAt(100, 50, 400);
        assert.equal(doubles.length, 0, 'taps slower than interval do not trigger doubletap');

        tapAt(105, 50, 440);
        assert.equal(doubles.length, 1, 'subsequent close and timely tap completes doubletap');
    });

    QUnit.test('delayed TapRecognizer timer aborts when disabled or blocked by exclusive curRecognizer', function(assert) {
        var done = assert.async();
        assert.expect(5);

        var localEl = utils.createHitArea();
        var tapEnabled = true;
        var mgr1 = track(new Hammer.Manager(localEl, {recognizers: []}));
        var dt1 = mgr1.add(new Hammer.Tap({event: 'doubletap', taps: 2, interval: 25}));
        var st1 = mgr1.add(new Hammer.Tap({event: 'tap', interval: 25, enable: function() { return tapEnabled; }}));
        st1.requireFailure(dt1);
        var fired1 = utils.recordEvents(mgr1, 'tap');
        utils.dispatchTap(localEl, 50, 50);
        tapEnabled = false;

        var localEl2 = utils.createHitArea();
        var mgr2 = track(new Hammer.Manager(localEl2, {recognizers: []}));
        var pan2 = mgr2.add(new Hammer.Pan({threshold: 5}));
        var dt2 = mgr2.add(new Hammer.Tap({event: 'doubletap', taps: 2, interval: 25}));
        var st2 = mgr2.add(new Hammer.Tap({event: 'tap', interval: 25}));
        st2.requireFailure(dt2);
        var fired2 = utils.recordEvents(mgr2, 'tap');
        utils.dispatchTap(localEl2, 50, 50);
        pan2.state = $H.STATE_BEGAN;
        mgr2.session.curRecognizer = pan2;

        setTimeout(function() {
            assert.equal(fired1.length, 0, 'delayed tap timer aborts when recognizer enable callback returns false');
            assert.strictEqual(st1._input, null, 'aborted delayed tap timer resets and clears _input');
            assert.equal(st1.state, $H.STATE_FAILED, 'aborted delayed tap timer transitions state out of STATE_BEGAN');
            assert.strictEqual(mgr1.session.curRecognizer, null, 'aborted delayed tap timer clears session.curRecognizer');
            assert.equal(fired2.length, 0, 'delayed tap timer aborts when exclusive curRecognizer is active');
            done();
        }, 60);
    });

    QUnit.test('TapRecognizer supports pointers: 0, guards backward intervals, and enforces delayed mutual exclusivity', function(assert) {
        var done = assert.async();
        var localEl = utils.createHitArea();

        // 1. pointers: 0 recognizes both 1-finger and 2-finger staggered taps once
        var mgr0 = track(new Hammer.Manager(localEl, {recognizers: [[Hammer.Tap, {pointers: 0}]]}));
        var taps0 = utils.recordEvents(mgr0, 'tap');
        utils.feedPoint(mgr0, $H.INPUT_START, 50, 50, {target: localEl, timeStamp: 10});
        utils.feedPoint(mgr0, $H.INPUT_END, 50, 50, {target: localEl, timeStamp: 20});
        assert.equal(taps0.length, 1, 'Tap({pointers: 0}) recognizes 1-finger tap');

        var f1 = {pointerId: 1, clientX: 50, clientY: 50};
        var f2 = {pointerId: 2, clientX: 60, clientY: 50};
        utils.feedInput(mgr0, $H.INPUT_START, [f1, f2], [f1, f2], {target: localEl, timeStamp: 50});
        utils.feedInput(mgr0, $H.INPUT_END, [f1, f2], [f2], {target: localEl, timeStamp: 60});
        utils.feedInput(mgr0, $H.INPUT_END, [f1], [f1], {target: localEl, timeStamp: 70});
        assert.equal(taps0.length, 2, 'Tap({pointers: 0}) emits once on final liftoff of a 2-finger tap');

        // 2. Backward clock jump (elapsed < 0) does not falsely pair into doubletap
        var mgrBack = track(new Hammer.Manager(localEl, {recognizers: [[Hammer.Tap, {event: 'doubletap', taps: 2, interval: 300}]]}));
        var dtBack = utils.recordEvents(mgrBack, 'doubletap');
        utils.feedPoint(mgrBack, $H.INPUT_START, 50, 50, {target: localEl, timeStamp: 10});
        utils.feedPoint(mgrBack, $H.INPUT_END, 50, 50, {target: localEl, timeStamp: 20});
        mgrBack.get('doubletap').pTime = Date.now() + 5000;
        utils.feedPoint(mgrBack, $H.INPUT_START, 50, 50, {target: localEl, timeStamp: 30});
        utils.feedPoint(mgrBack, $H.INPUT_END, 50, 50, {target: localEl, timeStamp: 40});
        assert.equal(dtBack.length, 0, 'negative elapsed interval does not falsely trigger doubletap');

        // 3. Two mutually exclusive delayed Tap timers in the same session only allow the first to emit
        var mgrEx = track(new Hammer.Manager(localEl, {recognizers: []}));
        var dummy = mgrEx.add(new Hammer.Pan({event: 'dummy', enable: false}));
        var fastTap = mgrEx.add(new Hammer.Tap({event: 'fasttap', interval: 20}));
        var slowTap = mgrEx.add(new Hammer.Tap({event: 'slowtap', interval: 50}));
        fastTap.requireFailure(dummy);
        slowTap.requireFailure(dummy);
        var exEvents = utils.recordEvents(mgrEx, 'fasttap slowtap');
        utils.feedPoint(mgrEx, $H.INPUT_START, 50, 50, {target: localEl, timeStamp: 10});
        utils.feedPoint(mgrEx, $H.INPUT_END, 50, 50, {target: localEl, timeStamp: 20});

        setTimeout(function() {
            assert.deepEqual(exEvents, ['fasttap'], 'second mutually exclusive delayed Tap timer is blocked once first recognized');
            done();
        }, 80);
    });
})();
