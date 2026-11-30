(function() {
    var el, manager;

    QUnit.module('Recognizer & AttrRecognizer', {
        beforeEach: function() {
            el = utils.createHitArea();
        },
        afterEach: function() {
            if (manager) {
                manager.destroy();
                manager = null;
            }
        }
    });

    QUnit.test('Recognizer linking (attached/unattached), set(), stateStr, and directionStr', function(assert) {
        // Unattached Recognizer instances link by instance and ignore string refs
        var orphanTap = new Hammer.Tap({event: 'tap'});
        var orphanDouble = new Hammer.Tap({event: 'doubletap', taps: 2});
        var orphanPan = new Hammer.Pan();

        orphanTap.recognizeWith(orphanPan);
        orphanTap.requireFailure(orphanDouble);
        assert.equal(orphanTap.canRecognizeWith(orphanPan), true, 'unattached recognizeWith(instance) links recognizers');
        assert.equal(orphanPan.canRecognizeWith(orphanTap), true, 'unattached recognizeWith(instance) is bidirectional');
        assert.equal(orphanTap.hasRequireFailures(), true, 'unattached requireFailure(instance) links recognizers');
        assert.strictEqual(orphanTap.requireFail[0], orphanDouble, 'unattached requireFailure stores recognizer instance');

        var orphan = new Hammer.Tap();
        orphan.recognizeWith('pan');
        orphan.requireFailure('press');
        assert.equal(Object.keys(orphan.simultaneous).length, 0, 'unattached recognizeWith(string) does not add undefined key');
        assert.equal(orphan.requireFail.length, 0, 'unattached requireFailure(string) does not push raw string');

        // Attached linking, dropping, and no-arg set()
        manager = new Hammer.Manager(el, {recognizers: []});
        var tap = manager.add(new Hammer.Tap({event: 'tap'}));
        var doubletap = manager.add(new Hammer.Tap({event: 'doubletap', taps: 2}));
        var press = manager.add(new Hammer.Press());

        assert.strictEqual(tap.set(), tap, 'Recognizer.set() with undefined options returns recognizer without throwing');

        tap.requireFailure([doubletap, press]);
        assert.equal(tap.hasRequireFailures(), true, 'requireFailure registered');

        tap.dropRequireFailure('doubletap');
        assert.equal(tap.requireFail.length, 1, 'dropRequireFailure removes link by name');

        tap.dropRequireFailure([press]);
        assert.equal(tap.hasRequireFailures(), false, 'dropRequireFailure accepts array argument');

        tap.recognizeWith([doubletap, press]);
        assert.equal(tap.canRecognizeWith(doubletap), true, 'recognizeWith registered doubletap');
        assert.equal(tap.canRecognizeWith(press), true, 'recognizeWith registered press');

        tap.dropRecognizeWith([doubletap, press]);
        assert.equal(tap.canRecognizeWith(doubletap), false, 'dropRecognizeWith array removed doubletap');
        assert.equal(tap.canRecognizeWith(press), false, 'dropRecognizeWith array removed press');

        assert.equal($H.stateStr($H.STATE_CANCELLED), 'cancel', 'STATE_CANCELLED -> cancel');
        assert.equal($H.stateStr($H.STATE_ENDED), 'end', 'STATE_ENDED -> end');
        assert.equal($H.stateStr($H.STATE_CHANGED), 'move', 'STATE_CHANGED -> move');
        assert.equal($H.stateStr($H.STATE_BEGAN), 'start', 'STATE_BEGAN -> start');
        assert.equal($H.stateStr($H.STATE_POSSIBLE), '', 'STATE_POSSIBLE -> empty string');

        assert.equal($H.directionStr(Hammer.DIRECTION_DOWN), 'down', 'DIRECTION_DOWN -> down');
        assert.equal($H.directionStr(Hammer.DIRECTION_UP), 'up', 'DIRECTION_UP -> up');
        assert.equal($H.directionStr(Hammer.DIRECTION_LEFT), 'left', 'DIRECTION_LEFT -> left');
        assert.equal($H.directionStr(Hammer.DIRECTION_RIGHT), 'right', 'DIRECTION_RIGHT -> right');
        assert.equal($H.directionStr(Hammer.DIRECTION_NONE), '', 'DIRECTION_NONE -> empty string');
    });

    QUnit.test('AttrRecognizer handles INPUT_CANCEL before and after recognition', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: []});
        var pan = manager.add(new Hammer.Pan({threshold: 1}));
        var emitted = utils.recordEvents(manager, 'panstart panmove panend pancancel');

        // INPUT_CANCEL before recognition emits nothing and marks STATE_FAILED
        pan.recognize(utils.createInputData({eventType: $H.INPUT_CANCEL, isFinal: true, distance: 20, deltaX: 20}));
        assert.deepEqual(emitted, [], 'INPUT_CANCEL before recognition emits no pan events');
        assert.equal(pan.state, $H.STATE_FAILED, 'recognizer transitions to STATE_FAILED');

        // INPUT_CANCEL after beginning emits pancancel
        pan.recognize(utils.createInputData({eventType: $H.INPUT_MOVE, distance: 15, deltaX: 15}));
        pan.recognize(utils.createInputData({eventType: $H.INPUT_CANCEL, distance: 15, deltaX: 15}));
        assert.deepEqual(emitted, ['panstart', 'pancancel'], 'AttrRecognizer emits cancel event on INPUT_CANCEL after start');
    });

    QUnit.test('AttrRecognizer does not emit orphan end events on 1-frame gestures while Swipe still recognizes on INPUT_END', function(assert) {
        manager = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {threshold: 10}],
                [Hammer.Pinch, {enable: true, threshold: 0.1}],
                [Hammer.Rotate, {enable: true, threshold: 5}],
                [Hammer.Swipe, {direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10, velocity: 0.3}, ['pan']]
            ]
        });

        var panEvents = utils.recordEvents(manager, 'panstart panmove panend pancancel');
        var pinchEvents = utils.recordEvents(manager, 'pinchstart pinchmove pinchend pinchcancel');
        var rotateEvents = utils.recordEvents(manager, 'rotatestart rotatemove rotateend rotatecancel');
        var swipeEvents = utils.recordEvents(manager, 'swipe swiperight');
        var srcEv = utils.createSrcEvent({target: el});

        // 1-frame Pan + Swipe: INPUT_START (0,0) -> INPUT_END (30,0) with no intervening INPUT_MOVE
        manager.recognize(utils.createInputData({
            eventType: $H.INPUT_START,
            direction: Hammer.DIRECTION_NONE,
            velocity: 0,
            velocityX: 0,
            velocityY: 0,
            srcEvent: srcEv
        }));
        manager.recognize(utils.createInputData({
            eventType: $H.INPUT_END,
            pointers: [{clientX: 30, clientY: 0}],
            distance: 30,
            deltaX: 30,
            velocity: 1.5,
            velocityX: 1.5,
            velocityY: 0,
            srcEvent: srcEv
        }));
        assert.deepEqual(panEvents, [], '1-frame pan does not emit orphan panend without panstart');
        assert.deepEqual(swipeEvents, ['swiperight', 'swipe'], 'SwipeRecognizer still recognizes 1-frame flick on INPUT_END');

        // 1-frame Pinch and Rotate directly on INPUT_END without prior start
        manager.get('pinch').recognize({eventType: $H.INPUT_END, pointers: [{}, {}], scale: 2.0, srcEvent: srcEv});
        manager.get('rotate').recognize({eventType: $H.INPUT_END, pointers: [{}, {}], rotation: 45, srcEvent: srcEv});
        assert.deepEqual(pinchEvents, [], '1-frame pinch does not emit orphan pinchend without pinchstart');
        assert.deepEqual(rotateEvents, [], '1-frame rotate does not emit orphan rotateend without rotatestart');
    });

    QUnit.test('Recognizer.emit and SwipeRecognizer.emit abort remaining emits on manager.stop(true)', function(assert) {
        var events = [];
        manager = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {threshold: 5}],
                [Hammer.Swipe, {threshold: 5, velocity: 0.1}]
            ]
        });

        manager.on('panstart pan panright swiperight swipe', function(ev) {
            events.push(ev.type);
            if (ev.type === 'panstart' || ev.type === 'swiperight') {
                manager.stop(true);
            }
        });

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 30, 10);
        assert.deepEqual(events, ['panstart'], 'Recognizer.emit stops emitting pan/panright after stop(true) in panstart');

        events = [];
        manager.session.stopped = false;
        var swipe = manager.get('swipe');
        swipe.state = $H.STATE_RECOGNIZED;
        swipe.emit({offsetDirection: Hammer.DIRECTION_RIGHT, srcEvent: utils.createSrcEvent()});
        assert.deepEqual(events, ['swiperight'], 'SwipeRecognizer.emit stops emitting swipe after stop(true) in swiperight');

        // Pre-stopped manager (FORCED_STOP) skips Recognizer.emit before first emit
        events = [];
        var pan = manager.get('pan');
        pan.state = $H.STATE_BEGAN;
        pan.emit({srcEvent: utils.createSrcEvent()});
        assert.deepEqual(events, [], 'Recognizer.emit exits early when session is already FORCED_STOP');

        // Detached Recognizer.emit does not throw
        var detachedPan = new Hammer.Pan();
        detachedPan.state = $H.STATE_BEGAN;
        detachedPan.emit({srcEvent: utils.createSrcEvent()});
        assert.ok(true, 'calling emit() on detached Recognizer does not throw');
    });

    QUnit.test('Recognizer.set guards null/missing args and preserves defaults on explicit undefined keys', function(assert) {
        var pan = new Hammer.Pan({threshold: 15});
        assert.strictEqual(pan.set(), pan, 'Recognizer.set() with no args returns recognizer');
        assert.strictEqual(pan.set(null), pan, 'Recognizer.set(null) returns recognizer');
        pan.set({threshold: undefined, enable: undefined});
        assert.strictEqual(pan.options.threshold, 15, 'explicit threshold: undefined preserves existing threshold');
        assert.strictEqual(pan.options.enable, true, 'explicit enable: undefined preserves enable');
    });
})();
