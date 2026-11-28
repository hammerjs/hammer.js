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
        var pan = mgr.add(new Hammer.Pan({threshold: 5}));
        var tap = mgr.add(new Hammer.Tap({event: 'tap'}));
        tap.requireFailure(pan);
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
})();
