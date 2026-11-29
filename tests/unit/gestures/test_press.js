(function() {
    var el, manager;

    QUnit.module('Press Gesture', {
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

    QUnit.test('PressRecognizer clears timer on END/CANCEL, guards emit, and ignores movement or 2nd-pointer invalidation', function(assert) {
        var done = assert.async();
        assert.expect(5);

        manager = new Hammer.Manager(el, {recognizers: []});
        var press = manager.add(new Hammer.Press({time: 20, threshold: 9}));
        var events = [];
        manager.on('press pressup', function(ev) {
            events.push(ev.type);
        });

        var srcEv = utils.createSrcEvent();

        // 1. Press.emit does nothing when state !== STATE_RECOGNIZED
        press.state = $H.STATE_FAILED;
        press.emit({eventType: $H.INPUT_END, srcEvent: srcEv});
        assert.equal(events.length, 0, 'Press.emit does nothing when state !== STATE_RECOGNIZED');

        // 2. Movement beyond threshold invalidates pending press even if pointer returns within threshold
        press.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
        press.recognize({eventType: $H.INPUT_MOVE, pointers: [{}], distance: 25, deltaTime: 10, srcEvent: srcEv});
        press.recognize({eventType: $H.INPUT_MOVE, pointers: [{}], distance: 2, deltaTime: 30, srcEvent: srcEv});
        press.recognize({eventType: $H.INPUT_END, pointers: [{}], distance: 2, deltaTime: 40, srcEvent: srcEv});
        assert.deepEqual(events, [], 'pressup is not emitted after movement invalidated the press');

        // 3. Second finger cancels pending press; lifting second finger (isFinal: false) keeps press invalidated
        press.recognize({eventType: $H.INPUT_START, isFirst: true, isFinal: false, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
        press.recognize({eventType: $H.INPUT_START, isFirst: false, isFinal: false, pointers: [{}, {}], distance: 2, deltaTime: 5, srcEvent: srcEv});
        press.recognize({eventType: $H.INPUT_END, isFirst: false, isFinal: false, pointers: [{}, {}], distance: 2, deltaTime: 10, srcEvent: srcEv});
        press.recognize({eventType: $H.INPUT_END, isFirst: false, isFinal: true, pointers: [{}], distance: 0, deltaTime: 40, srcEvent: srcEv});
        assert.deepEqual(events, [], 'pressup is not emitted after a second pointer invalidated the press');

        // 4. INPUT_END and INPUT_CANCEL arriving with deltaTime > time before timer runs clear timer and emit nothing
        press.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
        press.recognize({eventType: $H.INPUT_END, pointers: [{}], distance: 0, deltaTime: 30, srcEvent: srcEv});
        assert.deepEqual(events, [], 'pressup is not emitted if press timer did not fire before end');

        press.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
        press.recognize({eventType: $H.INPUT_CANCEL, pointers: [{}], distance: 0, deltaTime: 30, srcEvent: srcEv});

        setTimeout(function() {
            assert.deepEqual(events, [], 'no stale press event fires after end or cancel');
            done();
        }, 60);
    });

    QUnit.test('PressRecognizer with time: 0 fires press synchronously on INPUT_START and pressup on immediate INPUT_END', function(assert) {
        var events = [];
        manager = new Hammer.Manager(el, {
            recognizers: [[Hammer.Press, {time: 0}]]
        });
        manager.on('press pressup', function(ev) {
            events.push(ev.type);
        });

        var srcEv = utils.createSrcEvent({target: el});
        manager.recognize({
            eventType: $H.INPUT_START,
            pointers: [{clientX: 20, clientY: 20}],
            distance: 0,
            deltaTime: 0,
            srcEvent: srcEv
        });
        assert.deepEqual(events, ['press'], 'press fires synchronously on INPUT_START when time is 0');

        // Small move within threshold does not re-emit press
        manager.recognize({
            eventType: $H.INPUT_MOVE,
            pointers: [{clientX: 22, clientY: 20}],
            distance: 2,
            deltaTime: 0,
            srcEvent: srcEv
        });
        assert.deepEqual(events, ['press'], 'INPUT_MOVE within threshold does not re-emit press');

        // Immediate INPUT_END (deltaTime === 0) emits pressup
        manager.recognize({
            eventType: $H.INPUT_END,
            pointers: [{clientX: 22, clientY: 20}],
            distance: 2,
            deltaTime: 0,
            srcEvent: srcEv
        });
        assert.deepEqual(events, ['press', 'pressup'], 'pressup fires on immediate INPUT_END when time is 0');

        // Moving past threshold before INPUT_END suppresses pressup
        events = [];
        manager.recognize({
            eventType: $H.INPUT_START,
            pointers: [{clientX: 20, clientY: 20}],
            distance: 0,
            deltaTime: 0,
            srcEvent: srcEv
        });
        manager.recognize({
            eventType: $H.INPUT_END,
            pointers: [{clientX: 60, clientY: 20}],
            distance: 40,
            deltaTime: 10,
            srcEvent: srcEv
        });
        assert.deepEqual(events, ['press'], 'moving beyond threshold cancels pressup');

        // Default non-zero time still waits asynchronously
        var delayedEvents = [];
        manager.remove('press');
        manager.add(new Hammer.Press({time: 251}));
        manager.on('press', function(ev) {
            delayedEvents.push(ev.type);
        });
        manager.recognize({
            eventType: $H.INPUT_START,
            pointers: [{clientX: 20, clientY: 20}],
            distance: 0,
            deltaTime: 0,
            srcEvent: srcEv
        });
        assert.deepEqual(delayedEvents, [], 'non-zero time press does not fire synchronously');
    });

    QUnit.test('PressRecognizer never emits pressup when blocked by requireFailure', function(assert) {
        var done = assert.async();
        assert.expect(3);

        manager = new Hammer.Manager(el, {recognizers: []});
        var pan = manager.add(new Hammer.Pan({threshold: 5}));
        var events = [];
        manager.on('press pressup', function(ev) {
            events.push(ev.type);
        });

        var srcEv = utils.createSrcEvent();

        // 1. requireFailure blocks synchronous time: 0 press; blocker later fails before INPUT_END
        var pressZero = manager.add(new Hammer.Press({event: 'press', time: 0, threshold: 9}));
        pressZero.requireFailure(pan);
        pan.state = $H.STATE_BEGAN;
        pressZero.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
        pan.state = $H.STATE_FAILED;
        pressZero.recognize({eventType: $H.INPUT_END, pointers: [{}], distance: 0, deltaTime: 10, srcEvent: srcEv});
        assert.deepEqual(events, [], 'blocked time:0 press does not emit pressup when blocker later fails');

        // 2. requireFailure blocks timed press; blocker fails before release
        var pressTimed = manager.add(new Hammer.Press({event: 'press', time: 20, threshold: 9}));
        pressTimed.requireFailure(pan);
        pan.state = $H.STATE_BEGAN;
        pressTimed.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});

        setTimeout(function() {
            pan.state = $H.STATE_FAILED;
            pressTimed.recognize({eventType: $H.INPUT_END, pointers: [{}], distance: 0, deltaTime: 50, srcEvent: srcEv});
            assert.deepEqual(events, [], 'blocked timed press does not emit pressup after blocker fails');

            // 3. Normal unblocked press fires press then pressup
            pressTimed.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
            setTimeout(function() {
                pressTimed.recognize({eventType: $H.INPUT_END, pointers: [{}], distance: 0, deltaTime: 50, srcEvent: srcEv});
                assert.deepEqual(events, ['press', 'pressup'], 'normal press emits press followed by pressup');
                done();
            }, 40);
        }, 40);
    });

    QUnit.test('PressRecognizer timer respects dynamic enable, exclusive curRecognizer, set({enable: false}), and clears _input', function(assert) {
        var done = assert.async();
        var pressAllowed = true;
        var events = [];

        manager = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Press, {
                    time: 20,
                    enable: function() {
                        return pressAllowed;
                    }
                }],
                [Hammer.Pan, {threshold: 5}]
            ]
        });
        manager.on('press', function(ev) {
            events.push(ev.type);
        });

        var srcEv = utils.createSrcEvent();
        var pan = manager.get('pan');
        var press = manager.get('press');

        // 1. Dynamic enable callback turning false blocks pending timer
        press.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
        pressAllowed = false;

        // 2. Press.set({enable: false}) clears pending timer, _input, and sets STATE_FAILED
        var press2 = manager.add(new Hammer.Press({time: 20}));
        press2.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
        assert.ok(press2._input !== null, 'Press stores _input while pending');
        press2.set({enable: false});
        assert.strictEqual(press2._input, null, 'Press.set({enable: false}) resets and clears _input');
        assert.equal(press2.state, $H.STATE_FAILED, 'Press.set({enable: false}) marks recognizer STATE_FAILED');

        // 3. Active exclusive curRecognizer blocks pending Press timer
        press2.set({enable: true});
        press2.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
        pan.state = $H.STATE_BEGAN;
        manager.session.curRecognizer = pan;

        setTimeout(function() {
            assert.deepEqual(events, [], 'pending Press timer does not fire when disabled or blocked by exclusive curRecognizer');

            // 4. Press._input is nulled after emitting and detached emit() does not throw
            manager.session.curRecognizer = null;
            press2.set({time: 0});
            press2.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
            assert.strictEqual(press2._input, null, 'Press._input is nulled after emitting press');

            manager.remove(press2);
            press2.state = $H.STATE_RECOGNIZED;
            press2.emit();
            assert.ok(true, 'calling emit() on detached Press does not throw');
            done();
        }, 50);
    });

    QUnit.test('PressRecognizer with pointers: 2 requires two pointers', function(assert) {
        assert.expect(2);

        var events = [];
        manager = new Hammer.Manager(el, {
            recognizers: [[Hammer.Press, {pointers: 2, time: 0}]]
        });
        manager.on('press pressup', function(ev) {
            events.push(ev.type);
        });

        var srcEv = utils.createSrcEvent({target: el});
        manager.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
        assert.deepEqual(events, [], '1 pointer does not trigger pointers: 2 press');

        manager.recognize({eventType: $H.INPUT_START, pointers: [{}, {}], distance: 0, deltaTime: 0, srcEvent: srcEv});
        manager.recognize({eventType: $H.INPUT_END, pointers: [{}, {}], distance: 0, deltaTime: 10, srcEvent: srcEv});
        assert.deepEqual(events, ['press', 'pressup'], '2 pointers trigger pointers: 2 press and pressup');
    });

    QUnit.test('PressRecognizer stays active across sub-threshold jitter for requireFailure and updates deltaTime on timer fire', function(assert) {
        var done = assert.async();
        assert.expect(3);

        manager = new Hammer.Manager(el, {recognizers: []});
        var tap = manager.add(new Hammer.Tap({time: 250, interval: 30}));
        var press = manager.add(new Hammer.Press({time: 25, threshold: 9}));
        tap.recognizeWith(press);
        tap.requireFailure(press);

        var events = [];
        var pressDeltaTime = null;
        manager.on('press pressup tap', function(ev) {
            events.push(ev.type);
            if (ev.type === 'press') {
                pressDeltaTime = ev.deltaTime;
            }
        });

        utils.feedInput(manager, $H.INPUT_START, [{clientX: 50, clientY: 50}], [{clientX: 50, clientY: 50}], {target: el, timeStamp: 10});

        setTimeout(function() {
            // 1px finger jitter while holding after press recognized
            utils.feedInput(manager, $H.INPUT_MOVE, [{clientX: 51, clientY: 50}], [{clientX: 51, clientY: 50}], {target: el, timeStamp: 50});
            utils.feedInput(manager, $H.INPUT_END, [{clientX: 51, clientY: 50}], [{clientX: 51, clientY: 50}], {target: el, timeStamp: 60});

            setTimeout(function() {
                assert.ok(pressDeltaTime >= 20, 'timed press updates ev.deltaTime to reflect elapsed hold duration');
                assert.deepEqual(events, ['press', 'pressup'], '1px jitter after press does not let requireFailure(press) tap fire or drop pressup');
                assert.notEqual(press.state, $H.STATE_FAILED, 'press ended cleanly rather than failing');
                done();
            }, 50);
        }, 45);
    });

    QUnit.test('PressRecognizer claims curRecognizer on emit so Tap does not fire alongside press or swallow pressup', function(assert) {
        var done = assert.async();
        assert.expect(3);

        // 1. Synchronous press (time: 0) with Tap earlier in preset and no intermediate INPUT_MOVE
        manager = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap, {time: 250}],
                [Hammer.Press, {time: 0, threshold: 9}]
            ]
        });
        var events = [];
        manager.on('press pressup tap', function(ev) {
            events.push(ev.type);
        });

        utils.feedInput(manager, $H.INPUT_START, [{clientX: 50, clientY: 50}], [{clientX: 50, clientY: 50}], {target: el, timeStamp: 10});
        utils.feedInput(manager, $H.INPUT_END, [{clientX: 50, clientY: 50}], [{clientX: 50, clientY: 50}], {target: el, timeStamp: 60});
        assert.deepEqual(events, ['press', 'pressup'], 'time:0 press without intermediate move emits press + pressup and blocks tap');
        manager.destroy();

        // 2. Timed press (time < tap.time) without intermediate INPUT_MOVE
        manager = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap, {time: 250}],
                [Hammer.Press, {time: 20, threshold: 9}]
            ]
        });
        events = [];
        manager.on('press pressup tap', function(ev) {
            events.push(ev.type);
        });

        utils.feedInput(manager, $H.INPUT_START, [{clientX: 50, clientY: 50}], [{clientX: 50, clientY: 50}], {target: el, timeStamp: 10});
        setTimeout(function() {
            utils.feedInput(manager, $H.INPUT_END, [{clientX: 50, clientY: 50}], [{clientX: 50, clientY: 50}], {target: el, timeStamp: 60});
            assert.deepEqual(events, ['press', 'pressup'], 'timed press without intermediate move emits press + pressup and blocks tap');

            // 3. Moving past threshold after press releases curRecognizer cleanly so Pan can begin
            manager.destroy();
            manager = new Hammer.Manager(el, {
                recognizers: [
                    [Hammer.Pan, {threshold: 5}],
                    [Hammer.Press, {time: 0, threshold: 9}]
                ]
            });
            events = [];
            manager.on('press pressup panstart panend', function(ev) {
                events.push(ev.type);
            });
            utils.feedInput(manager, $H.INPUT_START, [{clientX: 50, clientY: 50}], [{clientX: 50, clientY: 50}], {target: el, timeStamp: 10});
            utils.feedInput(manager, $H.INPUT_MOVE, [{clientX: 80, clientY: 50}], [{clientX: 80, clientY: 50}], {target: el, timeStamp: 20});
            utils.feedInput(manager, $H.INPUT_MOVE, [{clientX: 90, clientY: 50}], [{clientX: 90, clientY: 50}], {target: el, timeStamp: 30});
            utils.feedInput(manager, $H.INPUT_END, [{clientX: 90, clientY: 50}], [{clientX: 90, clientY: 50}], {target: el, timeStamp: 40});
            assert.deepEqual(events, ['press', 'panstart', 'panend'], 'moving past threshold after press fails press and allows Pan');
            done();
        }, 40);
    });
})();
