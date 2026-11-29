(function() {
    var el,
        hammer,
        tripleTapCount = 0,
        doubleTapCount = 0,
        tapCount = 0;

    QUnit.module('Tap Gesture', {
        beforeEach: function() {
            el = utils.createHitArea();
            hammer = new Hammer(el, {recognizers: []});

            var tap = new Hammer.Tap({interval: 60});
            var doubleTap = new Hammer.Tap({event: 'doubleTap', taps: 2, interval: 60});
            var tripleTap = new Hammer.Tap({event: 'tripleTap', taps: 3, interval: 60});

            hammer.add([tripleTap, doubleTap, tap]);

            tripleTap.recognizeWith([doubleTap, tap]);
            doubleTap.recognizeWith(tap);

            doubleTap.requireFailure(tripleTap);
            tap.requireFailure([tripleTap, doubleTap]);

            tripleTapCount = 0;
            doubleTapCount = 0;
            tapCount = 0;

            hammer.on('tap', function() {
                tapCount++;
            });
            hammer.on('doubleTap', function() {
                doubleTapCount++;
            });
            hammer.on('tripleTap', function() {
                tripleTapCount++;
            });
        },
        afterEach: function() {
            hammer.destroy();
        }
    });

    QUnit.test('When a tripleTap is fired, doubleTap and Tap should not be recognized', function(assert) {
        var done = assert.async();
        assert.expect(3);

        utils.dispatchTap(el, 50, 50, 3);

        setTimeout(function() {
            assert.equal(tripleTapCount, 1, 'one tripletap event');
            assert.equal(doubleTapCount, 0, 'no doubletap event');
            assert.equal(tapCount, 0, 'no singletap event');
            done();
        }, 90);
    });

    QUnit.test('When a doubleTap is fired, tripleTap and Tap should not be recognized', function(assert) {
        var done = assert.async();
        assert.expect(3);

        utils.dispatchTap(el, 50, 50, 2);

        setTimeout(function() {
            assert.equal(tripleTapCount, 0);
            assert.equal(doubleTapCount, 1);
            assert.equal(tapCount, 0);
            done();
        }, 90);
    });

    QUnit.test('When a tap is fired, tripleTap and doubleTap should not be recognized', function(assert) {
        var done = assert.async();
        assert.expect(3);

        utils.dispatchTap(el, 50, 50, 1);

        setTimeout(function() {
            assert.equal(tripleTapCount, 0);
            assert.equal(doubleTapCount, 0);
            assert.equal(tapCount, 1);
            done();
        }, 90);
    });

    QUnit.test('TapRecognizer does not arm a timer on pointer start/move and detached emit does not throw', function(assert) {
        assert.expect(4);

        var tap = hammer.get('tap');
        assert.strictEqual(tap._timer, null, 'initial tap timer is null');

        utils.dispatchTouchEvent(el, 'start', 50, 50);
        assert.strictEqual(tap._timer, null, 'no timer armed on touchstart');

        utils.dispatchTouchEvent(el, 'move', 52, 50);
        assert.strictEqual(tap._timer, null, 'no timer armed on touchmove');

        var detachedTap = new Hammer.Tap();
        detachedTap.state = $H.STATE_RECOGNIZED;
        detachedTap.emit();
        assert.ok(true, 'calling emit() on detached Tap does not throw');
    });

    QUnit.test('tryEmit resets failing recognizer timer when requireFailure blocks emission', function(assert) {
        assert.expect(2);

        var tap = hammer.get('tap');
        var resetCalls = 0;
        var origReset = tap.reset;
        tap.reset = function() {
            resetCalls++;
            return origReset.apply(this, arguments);
        };

        utils.dispatchTap(el, 50, 50);
        resetCalls = 0;

        // Second tap causes doubleTap to enter STATE_BEGAN, so tap.tryEmit() must fail and reset its timer
        utils.dispatchTap(el, 50, 50);

        assert.equal(tap.state, $H.STATE_FAILED, 'tap transitions to STATE_FAILED when doubleTap blocks tryEmit');
        assert.ok(resetCalls >= 3, 'tap.reset() called inside tryEmit() to cancel orphaned timer');
    });

    QUnit.test('TapRecognizer checks maxPointers and resets tap count across intervening Pan gestures', function(assert) {
        assert.expect(3);

        var localEl = utils.createHitArea();
        var f1 = {clientX: 50, clientY: 50};
        var f2 = {clientX: 80, clientY: 50};

        // 1. 2-finger tap lifting sequentially must not fire a 1-finger tap
        var mgr1 = new Hammer.Manager(localEl, {recognizers: [[Hammer.Tap, {pointers: 1}]]});
        var taps = 0;
        mgr1.on('tap', function() {
            taps++;
        });
        utils.feedInput(mgr1, $H.INPUT_START, [f1], [f1], {target: localEl, timeStamp: 10});
        utils.feedInput(mgr1, $H.INPUT_START, [f1, f2], [f2], {target: localEl, timeStamp: 15});
        utils.feedInput(mgr1, $H.INPUT_END, [f1, f2], [f2], {target: localEl, timeStamp: 25});
        utils.feedInput(mgr1, $H.INPUT_END, [f1], [f1], {target: localEl, timeStamp: 35});
        assert.equal(taps, 0, '2-finger tap lifting 10ms apart does not emit 1-finger tap');
        mgr1.destroy();

        function runTapPanTap(mgr) {
            var count = 0;
            mgr.on('doubletap', function() {
                count++;
            });
            var p50 = [{clientX: 50, clientY: 50}];
            var p150 = [{clientX: 150, clientY: 50}];
            utils.feedInput(mgr, $H.INPUT_START, p50, p50, {target: localEl, timeStamp: 100});
            utils.feedInput(mgr, $H.INPUT_END, p50, p50, {target: localEl, timeStamp: 110});
            utils.feedInput(mgr, $H.INPUT_START, p50, p50, {target: localEl, timeStamp: 130});
            utils.feedInput(mgr, $H.INPUT_MOVE, p150, p150, {target: localEl, timeStamp: 150});
            utils.feedInput(mgr, $H.INPUT_END, p150, p150, {target: localEl, timeStamp: 160});
            utils.feedInput(mgr, $H.INPUT_START, p50, p50, {target: localEl, timeStamp: 180});
            utils.feedInput(mgr, $H.INPUT_END, p50, p50, {target: localEl, timeStamp: 190});
            mgr.destroy();
            return count;
        }

        // 2. Tap -> 100px Pan -> Tap must not pair into doubletap regardless of recognizer order
        assert.equal(runTapPanTap(new Hammer(localEl)), 0, 'intervening Pan resets tap count (Pan before DoubleTap)');
        assert.equal(
            runTapPanTap(new Hammer.Manager(localEl, {
                recognizers: [
                    [Hammer.Tap, {event: 'doubletap', taps: 2}],
                    [Hammer.Pan, {threshold: 10}]
                ]
            })),
            0,
            'intervening Pan resets tap count (DoubleTap before Pan)'
        );
    });

    QUnit.test('TapRecognizer with requireFailure preserves tapCount across rapid taps and resets when stopped or panned', function(assert) {
        var done = assert.async();
        assert.expect(3);

        var localEl = utils.createHitArea();
        function feedPt(mgr, type, x, y, t) {
            var pt = [{clientX: x, clientY: y}];
            utils.feedInput(mgr, type, pt, pt, {target: localEl, timeStamp: t});
        }

        // 1. Two rapid taps with tap.requireFailure(swipe) preserve tapCount === 2
        var mgr1 = new Hammer.Manager(localEl, {recognizers: []});
        var swipe1 = mgr1.add(new Hammer.Swipe());
        var tap1 = mgr1.add(new Hammer.Tap({interval: 40}));
        tap1.requireFailure(swipe1);
        var counts1 = [];
        mgr1.on('tap', function(ev) {
            counts1.push(ev.tapCount);
        });
        feedPt(mgr1, $H.INPUT_START, 50, 50, 10);
        feedPt(mgr1, $H.INPUT_END, 50, 50, 20);
        feedPt(mgr1, $H.INPUT_START, 50, 50, 30);
        feedPt(mgr1, $H.INPUT_END, 50, 50, 40);

        // 2. Calling manager.stop() between taps still clears tapCount
        var mgr2 = new Hammer.Manager(localEl, {recognizers: []});
        var swipe2 = mgr2.add(new Hammer.Swipe());
        var tap2 = mgr2.add(new Hammer.Tap({interval: 40}));
        tap2.requireFailure(swipe2);
        var counts2 = [];
        mgr2.on('tap', function(ev) {
            counts2.push(ev.tapCount);
        });
        feedPt(mgr2, $H.INPUT_START, 50, 50, 10);
        feedPt(mgr2, $H.INPUT_END, 50, 50, 20);
        mgr2.stop();
        feedPt(mgr2, $H.INPUT_START, 50, 50, 30);
        feedPt(mgr2, $H.INPUT_END, 50, 50, 40);

        // 3. Intervening Pan drag still clears tapCount even with requireFailure
        var mgr3 = new Hammer.Manager(localEl, {recognizers: []});
        var pan3 = mgr3.add(new Hammer.Pan({threshold: 10}));
        var tap3 = mgr3.add(new Hammer.Tap({interval: 40}));
        tap3.requireFailure(pan3);
        var counts3 = [];
        mgr3.on('tap', function(ev) {
            counts3.push(ev.tapCount);
        });
        feedPt(mgr3, $H.INPUT_START, 50, 50, 10);
        feedPt(mgr3, $H.INPUT_END, 50, 50, 20);
        feedPt(mgr3, $H.INPUT_START, 50, 50, 30);
        feedPt(mgr3, $H.INPUT_MOVE, 150, 50, 40);
        feedPt(mgr3, $H.INPUT_END, 150, 50, 50);
        feedPt(mgr3, $H.INPUT_START, 50, 50, 60);
        feedPt(mgr3, $H.INPUT_END, 50, 50, 70);

        setTimeout(function() {
            assert.deepEqual(counts1, [2], 'rapid taps with requireFailure emit tapCount === 2');
            assert.deepEqual(counts2, [1], 'manager.stop() between taps resets tapCount to 1');
            assert.deepEqual(counts3, [1], 'intervening Pan drag still resets tapCount to 1');
            mgr1.destroy();
            mgr2.destroy();
            mgr3.destroy();
            done();
        }, 90);
    });

    QUnit.test('Multi-pointer TapRecognizer handles sequential liftoff (either order), trailing move/cancel, and clears _input', function(assert) {
        var done = assert.async();
        assert.expect(9);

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
        var mgr0 = new Hammer(localEl);
        feed(mgr0, $H.INPUT_START, [f1], [f1], 10);
        feed(mgr0, $H.INPUT_END, [f1], [f1], 20);
        assert.strictEqual(mgr0.get('doubletap')._input, null, 'default doubletap does not retain _input after a single tap');
        mgr0.destroy();

        // 2. 2-finger double-tap with f2-first liftoff
        var mgr1 = new Hammer.Manager(localEl, {
            recognizers: [[Hammer.Tap, {event: 'twofingerdouble', pointers: 2, taps: 2}]]
        });
        var doubleCount1 = 0;
        mgr1.on('twofingerdouble', function() {
            doubleCount1++;
        });
        feedTwoFingerTap(mgr1, 10, f2, false, false);
        feedTwoFingerTap(mgr1, 110, f2, false, false);
        assert.equal(doubleCount1, 1, '2-finger double-tap recognizes despite f2-first sequential liftoff');
        assert.strictEqual(mgr1.get('twofingerdouble')._input, null, 'TapRecognizer._input is nulled after emitting');

        // 3. 2-finger double-tap with f1-first liftoff (distance against firstInput >= threshold) & partial tap _input check
        var mgr2 = new Hammer.Manager(localEl, {
            recognizers: [[Hammer.Tap, {event: 'twofingerdouble', pointers: 2, taps: 2}]]
        });
        var doubleCount2 = 0;
        mgr2.on('twofingerdouble', function() {
            doubleCount2++;
        });
        feedTwoFingerTap(mgr2, 10, f1, false, false);
        assert.strictEqual(mgr2.get('twofingerdouble')._input, null, 'partial multi-tap does not retain _input between taps');
        feedTwoFingerTap(mgr2, 110, f1, false, false);
        assert.equal(doubleCount2, 1, '2-finger double-tap recognizes when first finger lifts before second');

        // 4. 2-finger tap with requireFailure preserves timer across trailing liftoff (both orders + trailing move)
        function createTwoFingerPair() {
            var mgr = new Hammer.Manager(localEl, {recognizers: []});
            var dt = mgr.add(new Hammer.Tap({event: 'doubletap', pointers: 2, taps: 2, interval: 40}));
            var st = mgr.add(new Hammer.Tap({event: 'tap', pointers: 2, taps: 1, interval: 40}));
            st.requireFailure(dt);
            return {mgr: mgr, st: st};
        }

        var pairA = createTwoFingerPair();
        var countsA = [];
        pairA.mgr.on('tap', function(ev) {
            countsA.push(ev.tapCount);
        });
        feedTwoFingerTap(pairA.mgr, 10, f2, false, false);

        var pairB = createTwoFingerPair();
        var countB = 0;
        pairB.mgr.on('tap', function() {
            countB++;
        });
        feedTwoFingerTap(pairB.mgr, 10, f1, true, false);

        // 5. Trailing INPUT_CANCEL still cancels pending multi-pointer tap
        var pairC = createTwoFingerPair();
        var countC = 0;
        pairC.mgr.on('tap', function() {
            countC++;
        });
        feedTwoFingerTap(pairC.mgr, 10, f1, false, true);

        setTimeout(function() {
            assert.deepEqual(countsA, [1], '2-finger tap with requireFailure emits after trailing finger liftoff');
            assert.strictEqual(pairA.st._input, null, 'delayed TapRecognizer._input is nulled after emitting');
            assert.equal(countB, 1, '2-finger tap with requireFailure survives trailing INPUT_MOVE and f1-first liftoff');
            assert.equal(countC, 0, 'trailing INPUT_CANCEL still cancels pending multi-pointer tap');
            mgr1.destroy();
            mgr2.destroy();
            pairA.mgr.destroy();
            pairB.mgr.destroy();
            pairC.mgr.destroy();
            done();
        }, 80);
    });

    QUnit.test('TapRecognizer resets multi-tap count when exceeding posThreshold or interval', function(assert) {
        assert.expect(4);

        var localEl = utils.createHitArea();
        var mgr = new Hammer.Manager(localEl, {
            recognizers: [[Hammer.Tap, {event: 'doubletap', taps: 2, posThreshold: 10, interval: 100}]]
        });
        var doubleCount = 0;
        mgr.on('doubletap', function() {
            doubleCount++;
        });

        function tapAt(x, y, t) {
            var pt = [{clientX: x, clientY: y}];
            utils.feedInput(mgr, $H.INPUT_START, pt, pt, {target: localEl, timeStamp: t});
            utils.feedInput(mgr, $H.INPUT_END, pt, pt, {target: localEl, timeStamp: t + 10});
        }

        try {
            // 1. Second tap outside posThreshold (50px > 10px) resets count to 1
            tapAt(50, 50, 100);
            tapAt(100, 50, 130);
            assert.equal(doubleCount, 0, 'taps farther apart than posThreshold do not trigger doubletap');
            assert.equal(mgr.get('doubletap').count, 1, 'count resets to 1 after posThreshold miss');

            // 2. Second tap after interval (> 100ms) resets count to 1
            mgr.get('doubletap').pTime -= 200;
            tapAt(100, 50, 400);
            assert.equal(doubleCount, 0, 'taps slower than interval do not trigger doubletap');

            // 3. Follow-up tap within both posThreshold and interval completes doubletap
            tapAt(105, 50, 440);
            assert.equal(doubleCount, 1, 'subsequent close and timely tap completes doubletap');
        } finally {
            mgr.destroy();
        }
    });

    QUnit.test('delayed TapRecognizer timer aborts when disabled or blocked by exclusive curRecognizer', function(assert) {
        var done = assert.async();
        assert.expect(5);

        var localEl = utils.createHitArea();
        var tapEnabled = true;
        var mgr1 = new Hammer.Manager(localEl, {recognizers: []});
        var dt1 = mgr1.add(new Hammer.Tap({event: 'doubletap', taps: 2, interval: 25}));
        var st1 = mgr1.add(new Hammer.Tap({
            event: 'tap',
            interval: 25,
            enable: function() {
                return tapEnabled;
            }
        }));
        st1.requireFailure(dt1);

        var fired1 = 0;
        mgr1.on('tap', function() {
            fired1++;
        });
        utils.dispatchTap(localEl, 50, 50);
        // Flip dynamic enable to false before the requireFailure timer fires
        tapEnabled = false;

        // Second manager: an exclusive recognizer becomes active before the delayed tap timer fires
        var localEl2 = utils.createHitArea();
        var mgr2 = new Hammer.Manager(localEl2, {recognizers: []});
        var pan2 = mgr2.add(new Hammer.Pan({threshold: 5}));
        var dt2 = mgr2.add(new Hammer.Tap({event: 'doubletap', taps: 2, interval: 25}));
        var st2 = mgr2.add(new Hammer.Tap({event: 'tap', interval: 25}));
        st2.requireFailure(dt2);

        var fired2 = 0;
        mgr2.on('tap', function() {
            fired2++;
        });
        utils.dispatchTap(localEl2, 50, 50);
        pan2.state = $H.STATE_BEGAN;
        mgr2.session.curRecognizer = pan2;

        setTimeout(function() {
            assert.equal(fired1, 0, 'delayed tap timer aborts when recognizer enable callback returns false');
            assert.strictEqual(st1._input, null, 'aborted delayed tap timer resets and clears _input');
            assert.equal(st1.state, $H.STATE_FAILED, 'aborted delayed tap timer transitions state out of STATE_BEGAN');
            assert.strictEqual(mgr1.session.curRecognizer, null, 'aborted delayed tap timer clears session.curRecognizer');
            assert.equal(fired2, 0, 'delayed tap timer aborts when exclusive curRecognizer is active');
            mgr1.destroy();
            mgr2.destroy();
            done();
        }, 60);
    });

    QUnit.test('multi-pointer TapRecognizer cancels pending tap and releases Pan when remaining finger drags past threshold', function(assert) {
        var done = assert.async();
        assert.expect(3);

        var localEl = utils.createHitArea();
        var mgr = new Hammer.Manager(localEl, {recognizers: []});
        var dt = mgr.add(new Hammer.Tap({event: 'twofingerdouble', pointers: 2, taps: 2, interval: 40}));
        var st = mgr.add(new Hammer.Tap({event: 'twofingertap', pointers: 2, taps: 1, interval: 40}));
        mgr.add(new Hammer.Pan({pointers: 1, threshold: 10}));
        st.recognizeWith(dt);
        st.requireFailure(dt);

        var tapFired = 0;
        var panStarts = 0;
        mgr.on('twofingertap', function() {
            tapFired++;
        });
        mgr.on('panstart', function() {
            panStarts++;
        });

        var f1 = {clientX: 50, clientY: 50};
        var f2 = {clientX: 80, clientY: 50};
        utils.feedInput(mgr, $H.INPUT_START, [f1], [f1], {target: localEl, timeStamp: 10});
        utils.feedInput(mgr, $H.INPUT_START, [f1, f2], [f2], {target: localEl, timeStamp: 15});
        utils.feedInput(mgr, $H.INPUT_END, [f1, f2], [f2], {target: localEl, timeStamp: 25});
        // Remaining finger drags 150px
        utils.feedInput(mgr, $H.INPUT_MOVE, [{clientX: 100, clientY: 50}], [{clientX: 100, clientY: 50}], {target: localEl, timeStamp: 35});
        utils.feedInput(mgr, $H.INPUT_MOVE, [{clientX: 200, clientY: 50}], [{clientX: 200, clientY: 50}], {target: localEl, timeStamp: 45});

        setTimeout(function() {
            assert.equal(tapFired, 0, 'dragging remaining finger cancels pending 2-finger tap');
            assert.equal(panStarts, 1, '1-finger Pan is allowed to start once trailing finger drags past threshold');
            assert.equal(dt.count, 0, 'trailing drag resets partial 2-finger doubletap count');
            mgr.destroy();
            done();
        }, 70);
    });
})();
