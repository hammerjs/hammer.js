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

    QUnit.test('Recognizer dropRequireFailure, dropRecognizeWith array, stateStr, and directionStr', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: []});
        var tap = manager.add(new Hammer.Tap({event: 'tap'}));
        var doubletap = manager.add(new Hammer.Tap({event: 'doubletap', taps: 2}));
        var press = manager.add(new Hammer.Press());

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
        var emitted = [];
        manager.on('panstart panmove panend pancancel', function(ev) {
            emitted.push(ev.type);
        });

        var srcEv = utils.createSrcEvent();

        // INPUT_CANCEL before recognition emits nothing and marks STATE_FAILED
        pan.recognize({
            eventType: $H.INPUT_CANCEL,
            isFinal: true,
            pointers: [{}],
            distance: 20,
            deltaX: 20,
            deltaY: 0,
            direction: Hammer.DIRECTION_RIGHT,
            srcEvent: srcEv
        });
        assert.deepEqual(emitted, [], 'INPUT_CANCEL before recognition emits no pan events');
        assert.equal(pan.state, $H.STATE_FAILED, 'recognizer transitions to STATE_FAILED');

        // INPUT_CANCEL after beginning emits pancancel
        pan.recognize({
            eventType: $H.INPUT_MOVE,
            pointers: [{}],
            distance: 15,
            deltaX: 15,
            deltaY: 0,
            direction: Hammer.DIRECTION_RIGHT,
            srcEvent: srcEv
        });
        pan.recognize({
            eventType: $H.INPUT_CANCEL,
            pointers: [{}],
            distance: 15,
            deltaX: 15,
            deltaY: 0,
            direction: Hammer.DIRECTION_RIGHT,
            srcEvent: srcEv
        });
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

        var panEvents = [];
        var pinchEvents = [];
        var rotateEvents = [];
        var swipeEvents = [];

        manager.on('panstart panmove panend pancancel', function(ev) {
            panEvents.push(ev.type);
        });
        manager.on('pinchstart pinchmove pinchend pinchcancel', function(ev) {
            pinchEvents.push(ev.type);
        });
        manager.on('rotatestart rotatemove rotateend rotatecancel', function(ev) {
            rotateEvents.push(ev.type);
        });
        manager.on('swipe swiperight', function(ev) {
            swipeEvents.push(ev.type);
        });

        var srcEv = utils.createSrcEvent({target: el});

        // 1-frame Pan + Swipe: INPUT_START (0,0) -> INPUT_END (30,0) with no intervening INPUT_MOVE
        manager.recognize({
            eventType: $H.INPUT_START,
            pointers: [{clientX: 0, clientY: 0}],
            changedPointers: [{clientX: 0, clientY: 0}],
            maxPointers: 1,
            distance: 0,
            deltaX: 0,
            deltaY: 0,
            direction: Hammer.DIRECTION_NONE,
            offsetDirection: Hammer.DIRECTION_NONE,
            velocity: 0,
            velocityX: 0,
            velocityY: 0,
            srcEvent: srcEv
        });
        manager.recognize({
            eventType: $H.INPUT_END,
            pointers: [{clientX: 30, clientY: 0}],
            changedPointers: [{clientX: 30, clientY: 0}],
            maxPointers: 1,
            distance: 30,
            deltaX: 30,
            deltaY: 0,
            direction: Hammer.DIRECTION_RIGHT,
            offsetDirection: Hammer.DIRECTION_RIGHT,
            velocity: 1.5,
            velocityX: 1.5,
            velocityY: 0,
            srcEvent: srcEv
        });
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

    QUnit.test('unattached Recognizer instances can link via recognizeWith and requireFailure before adding to Manager', function(assert) {
        assert.expect(4);

        var tap = new Hammer.Tap({event: 'tap'});
        var doubletap = new Hammer.Tap({event: 'doubletap', taps: 2});
        var pan = new Hammer.Pan();

        tap.recognizeWith(pan);
        tap.requireFailure(doubletap);

        assert.equal(tap.canRecognizeWith(pan), true, 'unattached recognizeWith(instance) links recognizers');
        assert.equal(pan.canRecognizeWith(tap), true, 'unattached recognizeWith(instance) is bidirectional');
        assert.equal(tap.hasRequireFailures(), true, 'unattached requireFailure(instance) links recognizers');
        assert.equal(tap.requireFail[0], doubletap, 'unattached requireFailure stores recognizer instance');
    });
})();
