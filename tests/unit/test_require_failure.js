(function() {
    var el,
        hammer,
        pressPeriod = 40,
        pressThreshold = 20,
        pressCount = 0,
        otherCount = 0;

    function createRequireFailureHooks(createBlocker, blockerEvent) {
        return {
            beforeEach: function() {
                el = utils.createHitArea();
                hammer = new Hammer(el, {recognizers: []});

                var blocker = createBlocker();
                var press = new Hammer.Press({time: pressPeriod, threshold: pressThreshold});

                hammer.add([blocker, press]);
                blocker.recognizeWith(press);
                press.requireFailure(blocker);

                pressCount = 0;
                otherCount = 0;
                hammer.on('press', function() {
                    pressCount++;
                });
                hammer.on(blockerEvent, function() {
                    otherCount++;
                });
            },
            afterEach: function() {
                hammer.destroy();
            }
        };
    }

    QUnit.module('Require Failure ( Swipe & Press )', createRequireFailureHooks(function() {
        return new Hammer.Swipe({threshold: 1});
    }, 'swipe'));

    QUnit.test('When swipe does not recognize the gesture, a press gesture can be fired', function(assert) {
        var done = assert.async();
        assert.expect(1);

        utils.dispatchTouchEvent(el, 'start', 50, 50);

        setTimeout(function() {
            assert.equal(pressCount, 1);
            done();
        }, pressPeriod + 40);
    });

    QUnit.test('When swipe does recognize the gesture, a press gesture cannot be fired', function(assert) {
        var done = assert.async();
        assert.expect(2);

        Simulator.gestures.swipe(el, {duration: 60}, function() {
            assert.ok(otherCount > 0, 'swipe gesture should be recognizing');
            assert.equal(pressCount, 0, 'press gesture should not be recognized because swipe gesture is recognizing');
            done();
        });
    });

    QUnit.module('Require Failure ( Pan & Press )', createRequireFailureHooks(function() {
        return new Hammer.Pan({threshold: 1});
    }, 'panstart'));

    QUnit.test('When pan does not recognize the gesture, a press gesture can be fired', function(assert) {
        var done = assert.async();
        assert.expect(1);

        utils.dispatchTouchEvent(el, 'start', 50, 50);

        setTimeout(function() {
            assert.equal(pressCount, 1);
            done();
        }, pressPeriod + 40);
    });

    QUnit.test('When pan recognizes the gesture, a press gesture cannot be fired', function(assert) {
        var done = assert.async();
        assert.expect(2);

        utils.dispatchTouchEvent(el, 'start', 50, 50);
        utils.dispatchTouchEvent(el, 'move', 50 + pressThreshold / 4, 50);

        setTimeout(function() {
            assert.ok(otherCount > 0, 'pan gesture should be recognizing');
            assert.equal(pressCount, 0, 'press gesture should not be recognized because pan gesture is recognizing');
            done();
        }, pressPeriod + 40);
    });

    QUnit.test('recognizeWith and requireFailure methods ignore unknown recognizer names', function(assert) {
        assert.expect(5);

        var pan = hammer.get('pan');
        var initialSimultaneous = Object.keys(pan.simultaneous).length;
        var initialRequireFail = pan.requireFail.length;

        assert.equal(pan.recognizeWith('nonexistent'), pan, 'recognizeWith returns recognizer for unknown name');
        assert.equal(pan.dropRecognizeWith('nonexistent'), pan, 'dropRecognizeWith returns recognizer for unknown name');
        assert.equal(pan.requireFailure('nonexistent'), pan, 'requireFailure returns recognizer for unknown name');
        assert.equal(pan.dropRequireFailure('nonexistent'), pan, 'dropRequireFailure returns recognizer for unknown name');

        assert.ok(
            Object.keys(pan.simultaneous).length === initialSimultaneous &&
            pan.requireFail.length === initialRequireFail &&
            pan.canEmit(),
            'simultaneous and requireFail are unchanged and canEmit does not throw'
        );
    });

    QUnit.test('Manager.remove resets state and drops both incoming and outgoing requireFail/simultaneous references', function(assert) {
        assert.expect(9);

        var localEl = utils.createHitArea();
        var mgr = new Hammer.Manager(localEl, {recognizers: []});
        var swipe = mgr.add(new Hammer.Swipe());
        var pan = mgr.add(new Hammer.Pan({threshold: 5}));
        var tap = mgr.add(new Hammer.Tap({event: 'tap'}));
        tap.requireFailure(pan);
        pan.requireFailure(swipe);
        tap.recognizeWith(pan);

        var tapCount = 0;
        mgr.on('tap', function() {
            tapCount++;
        });

        try {
            assert.equal(pan.requireFail.length, 1, 'pan has outgoing requireFail before remove');
            assert.equal(Object.keys(pan.simultaneous).length, 1, 'pan has outgoing simultaneous before remove');

            // Put pan into STATE_BEGAN, then remove pan mid-gesture
            utils.dispatchTouchEvent(localEl, 'start', 10, 10);
            utils.dispatchTouchEvent(localEl, 'move', 30, 10);
            mgr.remove('pan');

            assert.equal(pan.state, Hammer.STATE_POSSIBLE, 'removed recognizer state reset to STATE_POSSIBLE');
            assert.equal(pan.requireFail.length, 0, 'Manager.remove clears outgoing requireFail on removed recognizer');
            assert.equal(Object.keys(pan.simultaneous).length, 0, 'Manager.remove clears outgoing simultaneous on removed recognizer');
            assert.equal(tap.requireFail.length, 0, 'dangling requireFailure reference dropped from remaining recognizer');
            assert.equal(tap.canRecognizeWith(pan), false, 'dangling recognizeWith reference dropped from remaining recognizer');
            assert.equal(tap.canEmit(), true, 'remaining dependent recognizer is no longer permanently blocked');

            // Subsequent tap must succeed
            utils.dispatchTap(localEl, 20, 20);
            assert.equal(tapCount, 1, 'dependent tap recognizes after active required recognizer is removed');
        } finally {
            mgr.destroy();
        }
    });

    QUnit.test('requireFailure is directed (works with default Hammer preset and 3 rapid taps) and ignores self-links', function(assert) {
        var done = assert.async();
        assert.expect(6);

        var localEl = utils.createHitArea();
        var mc = new Hammer(localEl);
        mc.get('tap').set({interval: 40});
        mc.get('doubletap').set({interval: 40});
        mc.get('tap').requireFailure('doubletap');

        assert.equal(mc.get('doubletap').requireFail.length, 0, 'tap.requireFailure("doubletap") does not add reverse link onto doubletap');

        // Self-linking requireFailure/recognizeWith must be ignored and never deadlock
        mc.get('tap').requireFailure('tap');
        mc.get('tap').recognizeWith('tap');
        assert.equal(mc.get('tap').requireFail.indexOf(mc.get('tap')), -1, 'requireFailure(self) is ignored');
        assert.strictEqual(mc.get('tap').canRecognizeWith(mc.get('tap')), false, 'recognizeWith(self) is ignored');

        var taps = 0;
        var doubleTaps = 0;
        mc.on('tap', function() {
            taps++;
        });
        mc.on('doubletap', function() {
            doubleTaps++;
        });

        // 2 rapid taps on default preset (tap listed before doubletap) must fire doubletap and suppress tap
        utils.dispatchTap(localEl, 50, 50, 2);
        assert.equal(doubleTaps, 1, 'doubletap fires immediately on default Hammer preset even when tap.requireFailure("doubletap") is set');

        // 3 rapid taps must still emit doubletap on tap 2
        var localEl2 = utils.createHitArea();
        var mc2 = new Hammer.Manager(localEl2, {recognizers: []});
        var dt2 = mc2.add(new Hammer.Tap({event: 'doubletap', taps: 2, interval: 40}));
        var st2 = mc2.add(new Hammer.Tap({event: 'tap', taps: 1, interval: 40}));
        st2.recognizeWith(dt2);
        st2.requireFailure(dt2);
        var dt2Count = 0;
        mc2.on('doubletap', function() {
            dt2Count++;
        });
        utils.dispatchTap(localEl2, 50, 50, 3);
        assert.equal(dt2Count, 1, '3 rapid taps emit doubletap on tap 2 without being swallowed');

        setTimeout(function() {
            assert.equal(taps, 0, 'single tap remains suppressed after doubletap on default Hammer preset');
            mc.destroy();
            mc2.destroy();
            done();
        }, 70);
    });

    QUnit.test('cross-manager requireFailure does not deadlock after prior session ends and cleans up on destroy', function(assert) {
        var outerEl = utils.createHitArea();
        var innerEl = document.createElement('div');
        outerEl.appendChild(innerEl);

        var outerMgr = new Hammer.Manager(outerEl, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10}]]
        });
        var innerMgr = new Hammer.Manager(innerEl, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_VERTICAL, threshold: 10}]]
        });
        outerMgr.get('pan').requireFailure(innerMgr.get('pan'));

        var outerStarts = 0;
        outerMgr.on('panstart', function() {
            outerStarts++;
        });

        try {
            // Session 1: vertical pan on inner finishes in STATE_BEGAN | STATE_ENDED
            utils.feedInput(innerMgr, $H.INPUT_START, [{clientX: 50, clientY: 10}], [{clientX: 50, clientY: 10}], {target: innerEl, timeStamp: 10});
            utils.feedInput(innerMgr, $H.INPUT_MOVE, [{clientX: 50, clientY: 60}], [{clientX: 50, clientY: 60}], {target: innerEl, timeStamp: 25});
            utils.feedInput(innerMgr, $H.INPUT_END, [{clientX: 50, clientY: 60}], [{clientX: 50, clientY: 60}], {target: innerEl, timeStamp: 40});

            // Session 2: horizontal pan on outer (outside inner) must NOT be deadlocked by inner's stale terminal state
            utils.feedInput(outerMgr, $H.INPUT_START, [{clientX: 10, clientY: 50}], [{clientX: 10, clientY: 50}], {target: outerEl, timeStamp: 100});
            utils.feedInput(outerMgr, $H.INPUT_MOVE, [{clientX: 60, clientY: 50}], [{clientX: 60, clientY: 50}], {target: outerEl, timeStamp: 120});
            utils.feedInput(outerMgr, $H.INPUT_END, [{clientX: 60, clientY: 50}], [{clientX: 60, clientY: 50}], {target: outerEl, timeStamp: 135});
            assert.equal(outerStarts, 1, 'outer pan recognizes after inner pan finished in an earlier session');

            // Destroying innerMgr drops cross-manager requireFail links from outerMgr and innerPan
            var innerPan = innerMgr.get('pan');
            innerMgr.destroy();
            assert.equal(outerMgr.get('pan').requireFail.length, 0, 'destroying inner manager drops dangling cross-manager requireFail from outer manager');
            assert.equal(innerPan.requireFail.length, 0, 'destroying manager clears recognizer requireFail');
        } finally {
            innerMgr.destroy();
            outerMgr.destroy();
        }
    });
})();
