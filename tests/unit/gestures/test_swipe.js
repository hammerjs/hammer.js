(function() {
    var el,
        hammer,
        swipeCount = 0;

    function recognizeSwipe(overrides) {
        var pointer = {clientX: 120, clientY: 50};
        hammer.recognize($H.assign({
            pointers: [pointer],
            changedPointers: [pointer],
            eventType: Hammer.INPUT_END,
            maxPointers: 1,
            distance: 50,
            offsetDirection: Hammer.DIRECTION_RIGHT,
            velocity: 0.8,
            velocityX: 0.8,
            velocityY: 0,
            srcEvent: utils.createSrcEvent({target: el}),
            target: el
        }, overrides));
    }

    QUnit.module('Swipe Gesture', {
        beforeEach: function() {
            el = utils.createHitArea();
            hammer = new Hammer(el, {recognizers: []});
            swipeCount = 0;
        },
        afterEach: function() {
            hammer.destroy();
        }
    });

    QUnit.test('swipe can be recognized in all four directions', function(assert) {
        var done = assert.async();
        assert.expect(2);

        hammer.add(new Hammer.Swipe({direction: Hammer.DIRECTION_ALL, threshold: 10, velocity: 0.3}));

        var swipeEvents = [];
        hammer.on('swipeup swipedown swipeleft swiperight', function(ev) {
            swipeEvents.push(ev.type);
        });

        [Hammer.DIRECTION_UP, Hammer.DIRECTION_DOWN, Hammer.DIRECTION_LEFT, Hammer.DIRECTION_RIGHT].forEach(function(dir) {
            var vx = (dir === Hammer.DIRECTION_LEFT) ? -1.0 : (dir === Hammer.DIRECTION_RIGHT) ? 1.0 : 0;
            var vy = (dir === Hammer.DIRECTION_UP) ? -1.0 : (dir === Hammer.DIRECTION_DOWN) ? 1.0 : 0;
            var v = vx || vy;
            recognizeSwipe({
                distance: 40,
                velocity: v,
                velocityX: vx,
                velocityY: vy,
                overallVelocity: v,
                overallVelocityX: vx,
                overallVelocityY: vy,
                offsetDirection: dir
            });
        });
        assert.deepEqual(swipeEvents, ['swipeup', 'swipedown', 'swipeleft', 'swiperight'], 'Swipe emits all 4 directional events');

        hammer.on('swipe', function() {
            assert.ok(true, 'simulated swipe recognized');
            done();
        });
        Simulator.gestures.swipe(el, {duration: 60});
    });

    QUnit.test('single-axis swipe checks velocity along configured axis', function(assert) {
        assert.expect(4);

        hammer.add(new Hammer.Swipe({
            direction: Hammer.DIRECTION_HORIZONTAL,
            threshold: 10,
            velocity: 0.3
        }));
        hammer.on('swipe', function() {
            swipeCount++;
        });

        recognizeSwipe({distance: 20, offsetDirection: Hammer.DIRECTION_RIGHT, velocity: 0.9, velocityX: 0.1, velocityY: 0.9});
        assert.equal(swipeCount, 0, 'horizontal swipe rejected when velocityX is below threshold');

        recognizeSwipe({distance: 70, offsetDirection: Hammer.DIRECTION_RIGHT, velocity: 0.6, velocityX: 0.6, velocityY: 0});
        assert.equal(swipeCount, 1, 'horizontal swipe accepted when velocityX exceeds threshold');

        hammer.add(new Hammer.Swipe({
            direction: Hammer.DIRECTION_VERTICAL,
            threshold: 10,
            velocity: 0.3
        }));

        recognizeSwipe({distance: 20, offsetDirection: Hammer.DIRECTION_DOWN, velocity: 0.9, velocityX: 0.9, velocityY: 0.1});
        assert.equal(swipeCount, 1, 'vertical swipe rejected when velocityY is below threshold');

        recognizeSwipe({distance: 70, offsetDirection: Hammer.DIRECTION_DOWN, velocity: 0.6, velocityX: 0, velocityY: 0.6});
        assert.equal(swipeCount, 2, 'vertical swipe accepted when velocityY exceeds threshold');
    });

    QUnit.test('SwipeRecognizer triggers on late flick and rejects drag-then-pause using weighted velocity', function(assert) {
        assert.expect(2);

        hammer.add(new Hammer.Swipe({
            direction: Hammer.DIRECTION_HORIZONTAL,
            threshold: 10,
            velocity: 0.3
        }));
        hammer.on('swiperight', function() {
            swipeCount++;
        });

        // Case 1: Slow drag then fast flick at the end (overallVelocityX = 0.25 < 0.3, weighted velocityX = 0.85 > 0.3)
        recognizeSwipe({
            distance: 50,
            overallVelocity: 0.25,
            overallVelocityX: 0.25,
            overallVelocityY: 0,
            velocity: 0.85,
            velocityX: 0.85,
            velocityY: 0
        });
        assert.equal(swipeCount, 1, 'late flick triggers swipe even when overallVelocityX is below threshold');

        // Case 2: Fast drag followed by pause before lift (overallVelocityX = 0.8 > 0.3, weighted velocityX = 0)
        recognizeSwipe({
            distance: 100,
            overallVelocity: 0.8,
            overallVelocityX: 0.8,
            overallVelocityY: 0,
            velocity: 0,
            velocityX: 0,
            velocityY: 0
        });
        assert.equal(swipeCount, 1, 'drag followed by pause before lift does not trigger swipe');
    });

    QUnit.test('SwipeRecognizer rejects reverse flick opposing offsetDirection', function(assert) {
        assert.expect(2);

        var events = [];
        hammer.add(new Hammer.Swipe({
            direction: Hammer.DIRECTION_HORIZONTAL,
            threshold: 10,
            velocity: 0.3
        }));
        hammer.on('swipeleft swiperight', function(ev) {
            events.push(ev.type);
        });

        // Dragged right +100px then flicked back left -40px (ends at +60px: offsetDirection=RIGHT, direction=LEFT)
        recognizeSwipe({
            distance: 60,
            offsetDirection: Hammer.DIRECTION_RIGHT,
            direction: Hammer.DIRECTION_LEFT,
            velocity: -1.2,
            velocityX: -1.2,
            velocityY: 0
        });
        assert.deepEqual(events, [], 'reverse leftward flick does not falsely emit swiperight');

        // Dragged right and flicked right -> emits swiperight
        recognizeSwipe({
            distance: 90,
            offsetDirection: Hammer.DIRECTION_RIGHT,
            direction: Hammer.DIRECTION_RIGHT,
            velocity: 1.2,
            velocityX: 1.2,
            velocityY: 0
        });
        assert.deepEqual(events, ['swiperight'], 'matching rightward flick still emits swiperight');
    });

    QUnit.test('SwipeRecognizer accepts curved/diagonal swipes moving in offsetDirection and rejects cross-axis velocity', function(assert) {
        assert.expect(3);

        var events = [];
        hammer.add(new Hammer.Swipe({
            direction: Hammer.DIRECTION_HORIZONTAL,
            threshold: 10,
            velocity: 0.3
        }));
        hammer.on('swipeleft swiperight swipeup swipedown', function(ev) {
            events.push(ev.type);
        });

        // Curved rightward thumb swipe arcing slightly down near liftoff
        var curved = {
            distance: 98,
            deltaX: 92,
            deltaY: 34,
            offsetDirection: Hammer.DIRECTION_RIGHT,
            direction: Hammer.DIRECTION_DOWN,
            velocity: 0.85,
            velocityX: 0.80,
            velocityY: 0.85
        };
        recognizeSwipe(curved);
        assert.deepEqual(events, ['swiperight'], 'curved horizontal swipe arcing downward still emits swiperight');

        // Diagonal swipe under DIRECTION_ALL
        events = [];
        hammer.add(new Hammer.Swipe({direction: Hammer.DIRECTION_ALL, threshold: 10, velocity: 0.3}));
        recognizeSwipe(curved);
        assert.deepEqual(events, ['swiperight'], 'diagonal swipe under DIRECTION_ALL emits swiperight when velocityX exceeds threshold');

        // Vertical velocity alone must not trigger swiperight under DIRECTION_ALL
        events = [];
        recognizeSwipe($H.assign({}, curved, {velocity: 0.90, velocityX: 0.10, velocityY: 0.90}));
        assert.deepEqual(events, [], 'vertical velocity below velocityX threshold does not trigger swiperight under DIRECTION_ALL');
    });

    QUnit.test('SwipeRecognizer defaults to threshold 30 and rejects shorter swipes', function(assert) {
        assert.expect(4);

        var swipe = new Hammer.Swipe();
        assert.equal(swipe.options.threshold, 30, 'default swipe threshold is 30');

        hammer.add(swipe);
        hammer.on('swipe', function() {
            swipeCount++;
        });

        recognizeSwipe({distance: 25, velocity: 1.0, velocityX: 1.0});
        assert.equal(swipeCount, 0, 'swipe with distance 25 is rejected under default threshold 30');

        recognizeSwipe({distance: 30, velocity: 1.0, velocityX: 1.0});
        assert.equal(swipeCount, 0, 'swipe with distance equal to 30 is rejected (strictly > threshold)');

        recognizeSwipe({distance: 31, velocity: 1.0, velocityX: 1.0});
        assert.equal(swipeCount, 1, 'swipe with distance 31 is accepted under default threshold 30');
    });

    QUnit.test('SwipeRecognizer enforces default maxVelocity 80 and supports custom or disabled maxVelocity', function(assert) {
        assert.expect(9);

        var swipe = new Hammer.Swipe();
        assert.equal(swipe.options.maxVelocity, 80, 'default swipe maxVelocity is 80');

        hammer.add(swipe);
        hammer.on('swipe', function() {
            swipeCount++;
        });

        function testVel(dir, vx, vy) {
            recognizeSwipe({
                offsetDirection: dir,
                velocity: Math.abs(vx) > Math.abs(vy) ? vx : vy,
                velocityX: vx,
                velocityY: vy
            });
        }

        // 1. Default maxVelocity: 80 accepts up to 80 and rejects weird peaks above 80
        testVel(Hammer.DIRECTION_RIGHT, 80, 0);
        assert.equal(swipeCount, 1, 'velocity equal to default maxVelocity (80) is accepted');

        testVel(Hammer.DIRECTION_RIGHT, 80.1, 0);
        assert.equal(swipeCount, 1, 'velocity peak above default maxVelocity (80.1) is rejected');

        testVel(Hammer.DIRECTION_LEFT, -85, 0);
        assert.equal(swipeCount, 1, 'leftward velocity peak (-85) exceeding default maxVelocity is rejected');

        testVel(Hammer.DIRECTION_RIGHT, Infinity, 0);
        assert.equal(swipeCount, 1, 'Infinite velocity peak is rejected');

        // 2. Custom maxVelocity option
        swipe.set({maxVelocity: 5});
        testVel(Hammer.DIRECTION_RIGHT, 5, 0);
        assert.equal(swipeCount, 2, 'velocity equal to custom maxVelocity (5) is accepted');

        testVel(Hammer.DIRECTION_RIGHT, 5.1, 0);
        assert.equal(swipeCount, 2, 'velocity above custom maxVelocity (5.1) is rejected');

        // 3. Disabling maxVelocity with 0 or null
        swipe.set({maxVelocity: 0});
        testVel(Hammer.DIRECTION_RIGHT, 120, 0);
        assert.equal(swipeCount, 3, 'maxVelocity: 0 disables the upper velocity cap');

        swipe.set({maxVelocity: null});
        testVel(Hammer.DIRECTION_RIGHT, 120, 0);
        assert.equal(swipeCount, 4, 'maxVelocity: null disables the upper velocity cap');
    });

    QUnit.test('SwipeRecognizer with pointers: 0 accepts any pointer count', function(assert) {
        assert.expect(2);

        hammer.add(new Hammer.Swipe({pointers: 0, threshold: 10, velocity: 0.3}));
        hammer.on('swipe', function() {
            swipeCount++;
        });

        recognizeSwipe({maxPointers: 1});
        assert.equal(swipeCount, 1, 'pointers: 0 recognizes 1-pointer swipe');

        recognizeSwipe({
            pointers: [{clientX: 120, clientY: 50}, {clientX: 130, clientY: 60}],
            maxPointers: 2
        });
        assert.equal(swipeCount, 2, 'pointers: 0 recognizes 2-pointer swipe');
    });

    QUnit.test('SwipeRecognizer enforces pointers > 1 and guards detached or pre-stopped emit', function(assert) {
        assert.expect(4);

        var swipe = hammer.add(new Hammer.Swipe({pointers: 2, threshold: 10, velocity: 0.3}));
        hammer.on('swipe swiperight', function() {
            swipeCount++;
        });

        recognizeSwipe({maxPointers: 1});
        assert.equal(swipeCount, 0, '1-pointer swipe rejected when pointers: 2');

        recognizeSwipe({
            pointers: [{clientX: 120, clientY: 50}, {clientX: 130, clientY: 60}],
            maxPointers: 2
        });
        assert.equal(swipeCount, 2, '2-pointer swipe emits both swiperight and swipe');

        // Pre-stopped manager (FORCED_STOP) skips SwipeRecognizer.emit immediately
        swipeCount = 0;
        hammer.session.stopped = $H.FORCED_STOP;
        swipe.state = $H.STATE_RECOGNIZED;
        swipe.emit({offsetDirection: Hammer.DIRECTION_RIGHT, srcEvent: utils.createSrcEvent()});
        assert.equal(swipeCount, 0, 'SwipeRecognizer.emit exits early when session is FORCED_STOP');

        // Detached SwipeRecognizer.emit does not throw
        var detachedSwipe = new Hammer.Swipe();
        detachedSwipe.state = $H.STATE_RECOGNIZED;
        detachedSwipe.emit({offsetDirection: Hammer.DIRECTION_RIGHT, srcEvent: utils.createSrcEvent()});
        assert.ok(true, 'calling emit() on detached SwipeRecognizer does not throw');
    });

    QUnit.test('SwipeRecognizer with pointers: 0 emits only once across staggered multi-finger liftoff', function(assert) {
        hammer.add(new Hammer.Swipe({pointers: 0, threshold: 30, velocity: 0.3}));
        var events = [];
        hammer.on('swipe swiperight', function(ev) {
            events.push(ev.type);
        });

        var f1Start = {clientX: 10, clientY: 50};
        var f2Start = {clientX: 10, clientY: 90};
        var f1End = {clientX: 110, clientY: 50};
        var f2End = {clientX: 110, clientY: 90};

        utils.feedInput(hammer, $H.INPUT_START, [f1Start, f2Start], [f1Start, f2Start], {target: el, timeStamp: 1000});
        utils.feedInput(hammer, $H.INPUT_MOVE, [f1End, f2End], [f1End, f2End], {target: el, timeStamp: 1030});
        utils.feedInput(hammer, $H.INPUT_END, [f1End, f2End], [f2End], {target: el, timeStamp: 1035});
        utils.feedInput(hammer, $H.INPUT_END, [f1End], [f1End], {target: el, timeStamp: 1040});

        assert.deepEqual(events, ['swiperight', 'swipe'], 'staggered 2-finger liftoff emits swipe once on final liftoff');
    });
})();
