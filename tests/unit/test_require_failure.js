(function() {
    var pressPeriod = 40;
    var pressThreshold = 20;
    var managers;

    function track(mgr) {
        managers.push(mgr);
        return mgr;
    }

    function createPressPair(blocker, blockerEvent) {
        var area = utils.createHitArea();
        var mgr = track(new Hammer(area, {recognizers: []}));
        var press = new Hammer.Press({time: pressPeriod, threshold: pressThreshold});

        mgr.add([blocker, press]);
        blocker.recognizeWith(press);
        press.requireFailure(blocker);

        return {
            el: area,
            hammer: mgr,
            pressEvents: utils.recordEvents(mgr, 'press'),
            blockerEvents: utils.recordEvents(mgr, blockerEvent)
        };
    }

    QUnit.module('Require Failure', {
        beforeEach: function() {
            managers = [];
        },
        afterEach: function() {
            while (managers.length) {
                managers.pop().destroy();
            }
        }
    });

    QUnit.test('Swipe & Press: press fires when swipe fails, pressup blocked when swipe recognizes', function(assert) {
        var done = assert.async();
        assert.expect(4);

        var allowRig = createPressPair(new Hammer.Swipe({threshold: 1}), 'swipe');
        var blockRig = createPressPair(new Hammer.Swipe({threshold: 1}), 'swipe');
        var blockPressUp = utils.recordEvents(blockRig.hammer, 'pressup');

        // Hold without swiping on allowRig -> press should fire
        utils.dispatchTouchEvent(allowRig.el, 'start', 50, 50, 10);

        // Start press on blockRig, let press recognize, then finish with a fast swipe (< pressThreshold)
        utils.feedPoint(blockRig.hammer, $H.INPUT_START, 50, 50, {target: blockRig.el, timeStamp: 10});

        setTimeout(function() {
            utils.feedPoint(blockRig.hammer, $H.INPUT_MOVE, 58, 50, {target: blockRig.el, timeStamp: 60});
            utils.feedPoint(blockRig.hammer, $H.INPUT_END, 65, 50, {target: blockRig.el, timeStamp: 68});

            assert.equal(allowRig.pressEvents.length, 1, 'press fires when swipe does not recognize');
            assert.equal(blockRig.pressEvents.length, 1, 'press recognized before swipe end');
            assert.ok(blockRig.blockerEvents.length > 0, 'swipe gesture recognized');
            assert.equal(blockPressUp.length, 0, 'pressup blocked by requireFailure(swipe) when swipe recognizes');
            done();
        }, pressPeriod + 40);
    });

    QUnit.test('Pan & Press: press fires when pan fails, blocked when pan recognizes', function(assert) {
        var done = assert.async();
        assert.expect(3);

        var allowRig = createPressPair(new Hammer.Pan({threshold: 1}), 'panstart');
        var blockRig = createPressPair(new Hammer.Pan({threshold: 1}), 'panstart');

        utils.dispatchTouchEvent(allowRig.el, 'start', 50, 50, 10);
        utils.dispatchTouchEvent(blockRig.el, 'start', 50, 50, 20);
        utils.dispatchTouchEvent(blockRig.el, 'move', 50 + pressThreshold / 4, 50, 20);

        setTimeout(function() {
            assert.equal(allowRig.pressEvents.length, 1, 'press fires when pan does not recognize');
            assert.ok(blockRig.blockerEvents.length > 0, 'pan gesture recognized');
            assert.equal(blockRig.pressEvents.length, 0, 'press blocked while pan recognizes');
            done();
        }, pressPeriod + 40);
    });

    QUnit.test('recognizeWith and requireFailure ignore unknown names and Manager.remove cleans up links', function(assert) {
        var localEl = utils.createHitArea();
        var mgr = track(new Hammer.Manager(localEl, {recognizers: []}));
        var swipe = mgr.add(new Hammer.Swipe());
        var pan = mgr.add(new Hammer.Pan({threshold: 5}));
        var tap = mgr.add(new Hammer.Tap({event: 'tap'}));
        tap.requireFailure(pan);
        pan.requireFailure(swipe);
        tap.recognizeWith(pan);

        var initialSimultaneous = Object.keys(pan.simultaneous).length;
        var initialRequireFail = pan.requireFail.length;
        assert.strictEqual(pan.recognizeWith('nonexistent'), pan, 'recognizeWith returns recognizer for unknown name');
        assert.strictEqual(pan.dropRecognizeWith('nonexistent'), pan, 'dropRecognizeWith returns recognizer for unknown name');
        assert.strictEqual(pan.requireFailure('nonexistent'), pan, 'requireFailure returns recognizer for unknown name');
        assert.strictEqual(pan.dropRequireFailure('nonexistent'), pan, 'dropRequireFailure returns recognizer for unknown name');
        assert.ok(
            Object.keys(pan.simultaneous).length === initialSimultaneous &&
            pan.requireFail.length === initialRequireFail &&
            pan.canEmit(),
            'unknown recognizer names leave links unchanged and canEmit safe'
        );

        var tapEvents = utils.recordEvents(mgr, 'tap');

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

        utils.dispatchTap(localEl, 20, 20);
        assert.equal(tapEvents.length, 1, 'dependent tap recognizes after active required recognizer is removed');
    });

    QUnit.test('requireFailure is directed (works with default Hammer preset and 3 rapid taps) and cancels armed dependents on commit', function(assert) {
        var done = assert.async();
        assert.expect(8);

        var localEl = utils.createHitArea();
        var mc = track(new Hammer(localEl));
        mc.get('tap').set({interval: 40});
        mc.get('doubletap').set({interval: 40});
        mc.get('tap').requireFailure('doubletap');

        assert.equal(mc.get('doubletap').requireFail.length, 0, 'tap.requireFailure("doubletap") does not add reverse link onto doubletap');

        var taps = utils.recordEvents(mc, 'tap');
        var doubleTaps = utils.recordEvents(mc, 'doubletap');
        mc.on('doubletap', function() {
            // Disabling doubletap inside its handler must not allow a dangling tap timer to fire
            mc.get('doubletap').set({enable: false});
        });

        // 2 rapid taps on default preset (tap listed before doubletap) must fire doubletap and immediately cancel tap timer
        utils.dispatchTap(localEl, 50, 50, 2);
        assert.equal(doubleTaps.length, 1, 'doubletap fires immediately on default Hammer preset even when tap.requireFailure("doubletap") is set');
        assert.strictEqual(mc.get('tap')._timer, null, 'committing doubletap immediately cancels pending tap timer');

        // 3 rapid taps must still emit doubletap on tap 2
        var localEl2 = utils.createHitArea();
        var mc2 = track(new Hammer.Manager(localEl2, {recognizers: []}));
        var dt2 = mc2.add(new Hammer.Tap({event: 'doubletap', taps: 2, interval: 40}));
        var st2 = mc2.add(new Hammer.Tap({event: 'tap', taps: 1, interval: 40}));
        st2.recognizeWith(dt2);
        st2.requireFailure(dt2);
        var dt2Events = utils.recordEvents(mc2, 'doubletap');
        utils.dispatchTap(localEl2, 50, 50, 3);
        assert.equal(dt2Events.length, 1, '3 rapid taps emit doubletap on tap 2 without being swallowed');

        // Reverse order [doubletap, tap]: disabling doubletap in its handler still suppresses tap on that gesture, then allows next tap
        var localEl3 = utils.createHitArea();
        var mc3 = track(new Hammer.Manager(localEl3, {recognizers: []}));
        var dt3 = mc3.add(new Hammer.Tap({event: 'doubletap', taps: 2, interval: 40}));
        var st3 = mc3.add(new Hammer.Tap({event: 'tap', taps: 1, interval: 40}));
        st3.recognizeWith(dt3);
        st3.requireFailure(dt3);
        var dt3Events = utils.recordEvents(mc3, 'doubletap');
        var st3Events = utils.recordEvents(mc3, 'tap');
        mc3.on('doubletap', function() {
            dt3.set({enable: false});
        });
        utils.dispatchTap(localEl3, 50, 50, 2);
        assert.equal(dt3Events.length, 1, 'reverse-ordered doubletap fires on tap 2');
        assert.equal(st3Events.length, 0, 'disabling doubletap in handler suppresses later-ordered tap on same gesture');

        utils.dispatchTap(localEl3, 50, 50, 1);

        setTimeout(function() {
            assert.equal(taps.length, 0, 'single tap remains suppressed even after doubletap disables itself');
            assert.equal(st3Events.length, 1, 'subsequent single tap fires cleanly once doubletap is disabled');
            done();
        }, 70);
    });

    QUnit.test('cross-manager requireFailure does not deadlock after prior session ends and cleans up on destroy', function(assert) {
        var outerEl = utils.createHitArea();
        var innerEl = document.createElement('div');
        outerEl.appendChild(innerEl);

        var outerMgr = track(new Hammer.Manager(outerEl, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10}]]
        }));
        var innerMgr = track(new Hammer.Manager(innerEl, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_VERTICAL, threshold: 10}]]
        }));
        outerMgr.get('pan').requireFailure(innerMgr.get('pan'));

        var outerStarts = utils.recordEvents(outerMgr, 'panstart');

        // Session 1: vertical pan on inner finishes in STATE_ENDED
        utils.feedPoint(innerMgr, $H.INPUT_START, 50, 10, {target: innerEl, timeStamp: 10});
        utils.feedPoint(innerMgr, $H.INPUT_MOVE, 50, 60, {target: innerEl, timeStamp: 25});
        utils.feedPoint(innerMgr, $H.INPUT_END, 50, 60, {target: innerEl, timeStamp: 40});

        // Session 2: horizontal pan on outer (outside inner) must NOT be deadlocked by inner's stale terminal state
        utils.feedPoint(outerMgr, $H.INPUT_START, 10, 50, {target: outerEl, timeStamp: 100});
        utils.feedPoint(outerMgr, $H.INPUT_MOVE, 60, 50, {target: outerEl, timeStamp: 120});
        utils.feedPoint(outerMgr, $H.INPUT_END, 60, 50, {target: outerEl, timeStamp: 135});
        assert.equal(outerStarts.length, 1, 'outer pan recognizes after inner pan finished in an earlier session');

        // Destroying innerMgr drops cross-manager requireFail links from outerMgr and innerPan
        var innerPan = innerMgr.get('pan');
        innerMgr.destroy();
        assert.equal(outerMgr.get('pan').requireFail.length, 0, 'destroying inner manager drops dangling cross-manager requireFail from outer manager');
        assert.equal(innerPan.requireFail.length, 0, 'destroying manager clears recognizer requireFail');
    });

    QUnit.test('requireFailure is order-independent, recovers after cross-manager soft stop(), and ignores STATE_CANCELLED', function(assert) {
        var done = assert.async();
        var localEl = utils.createHitArea();

        // 1. Order-independent: tap added BEFORE doubletap WITHOUT recognizeWith
        var mgr = track(new Hammer.Manager(localEl, {recognizers: []}));
        var tap = mgr.add(new Hammer.Tap({event: 'tap', interval: 40}));
        var doubletap = mgr.add(new Hammer.Tap({event: 'doubletap', taps: 2, interval: 40}));
        tap.requireFailure(doubletap);
        var events = utils.recordEvents(mgr, 'tap doubletap');
        utils.dispatchTap(localEl, 40, 40, 2);
        assert.deepEqual(events, ['doubletap'], 'doubletap recognizes even when tap was added first without recognizeWith');

        // 2. Order-independent: pan added BEFORE pinch with pan.requireFailure(pinch)
        var mgr2 = track(new Hammer.Manager(localEl, {recognizers: []}));
        var pan2 = mgr2.add(new Hammer.Pan({pointers: 0, threshold: 5}));
        var pinch2 = mgr2.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        pan2.requireFailure(pinch2);
        var events2 = utils.recordEvents(mgr2, 'panstart pinchstart');
        var f1 = {pointerId: 1, clientX: 50, clientY: 50};
        var f2 = {pointerId: 2, clientX: 150, clientY: 50};
        utils.feedInput(mgr2, $H.INPUT_START, [f1, f2], [f1, f2], {target: localEl, timeStamp: 10});
        utils.feedInput(mgr2, $H.INPUT_MOVE, [{pointerId: 1, clientX: 70, clientY: 50}, {pointerId: 2, clientX: 220, clientY: 50}], null, {target: localEl, timeStamp: 25});
        assert.deepEqual(events2, ['pinchstart'], 'pinch evaluates before dependent pan regardless of registration order');

        // 3. Cross-manager soft stop() does not permanently deadlock outer requireFailure
        var outerEl = utils.createHitArea();
        var innerEl = document.createElement('div');
        outerEl.appendChild(innerEl);
        var outerMgr = track(new Hammer.Manager(outerEl, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5}]]
        }));
        var innerMgr = track(new Hammer.Manager(innerEl, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5}]]
        }));
        outerMgr.get('pan').requireFailure(innerMgr.get('pan'));
        innerMgr.on('panstart', function() {
            innerMgr.stop();
        });
        utils.feedPoint(innerMgr, $H.INPUT_START, 10, 10, {target: innerEl, timeStamp: 10});
        utils.feedPoint(innerMgr, $H.INPUT_MOVE, 30, 10, {target: innerEl, timeStamp: 20});
        utils.feedPoint(innerMgr, $H.INPUT_END, 30, 10, {target: innerEl, timeStamp: 30});

        var outerStarts = utils.recordEvents(outerMgr, 'panstart');
        utils.feedPoint(outerMgr, $H.INPUT_START, 10, 50, {target: outerEl, timeStamp: 100});
        utils.feedPoint(outerMgr, $H.INPUT_MOVE, 30, 50, {target: outerEl, timeStamp: 115});
        utils.feedPoint(outerMgr, $H.INPUT_END, 30, 50, {target: outerEl, timeStamp: 130});
        assert.equal(outerStarts.length, 1, 'outer pan recovers cleanly after inner manager soft stop()');

        // 4. Cancelling a required recognizer via tryEmit does NOT prematurely abort an armed _requiredBy dependent timer
        var mgr3 = track(new Hammer.Manager(localEl, {recognizers: []}));
        var reqPan = mgr3.add(new Hammer.Pan({pointers: 1, threshold: 5}));
        var depPress = mgr3.add(new Hammer.Press({pointers: 1, time: 25, threshold: 30}));
        depPress.recognizeWith(reqPan);
        depPress.requireFailure(reqPan);
        utils.feedInput(mgr3, $H.INPUT_START, [{pointerId: 1, clientX: 50, clientY: 50}], null, {target: localEl, timeStamp: 10});
        utils.feedInput(mgr3, $H.INPUT_MOVE, [{pointerId: 1, clientX: 60, clientY: 50}], null, {target: localEl, timeStamp: 20});
        // Re-arm a cross-manager dependent timer and emit STATE_CANCELLED on reqPan
        var otherEl = utils.createHitArea();
        var otherMgr = track(new Hammer.Manager(otherEl, {recognizers: []}));
        var crossDep = otherMgr.add(new Hammer.Press({pointers: 1, time: 40, threshold: 30}));
        crossDep.requireFailure(reqPan);
        utils.feedPoint(otherMgr, $H.INPUT_START, 50, 50, {target: otherEl, timeStamp: 22});
        assert.ok(crossDep._timer !== null, 'cross-manager dependent press timer is armed');
        utils.feedInput(mgr3, $H.INPUT_CANCEL, [{pointerId: 1, clientX: 60, clientY: 50}], null, {target: localEl, timeStamp: 25});
        assert.ok(crossDep._timer !== null, 'STATE_CANCELLED on required recognizer does not kill armed _requiredBy timer');

        setTimeout(function() {
            assert.equal(events.length, 1, 'tap remained suppressed after interval');
            done();
        }, 60);
    });
})();
