(function() {
    var el, hammer, events;
    var allGestureEvents = [
        'tap doubletap press',
        'pinch pinchin pinchout pinchstart pinchmove pinchend pinchcancel',
        'rotate rotatestart rotatemove rotateend rotatecancel',
        'pan panstart panmove panup pandown panleft panright panend pancancel',
        'swipe swipeleft swiperight swipeup swipedown'
    ].join(' ');

    var expectedPinchInEvents = {
        pinch: true,
        pinchstart: true,
        pinchmove: true,
        pinchend: true,
        pinchin: true
    };

    var expectedRotateEvents = {
        rotate: true,
        rotatestart: true,
        rotatemove: true,
        rotateend: true
    };

    QUnit.module('Gesture recognition', {
        beforeEach: function() {
            el = utils.createHitArea();
            hammer = new Hammer(el);
            hammer.get('pinch')
                .set({ // some threshold, since the simulator doesnt stays at scale:1 when rotating
                    enable: true,
                    threshold: 0.1
                });

            hammer.get('rotate')
                .set({enable: true});

            hammer.on(allGestureEvents, function(ev) {
                events[ev.type] = true;
            });
            events = {};
        },
        afterEach: function() {
            hammer && hammer.destroy();
            events = null;
        }
    });

    QUnit.test('recognize pan', function(assert) {
        var done = assert.async();
        assert.expect(1);

        Simulator.gestures.pan(el, {duration: 120, deltaX: 25, deltaY: 0}, function() {
            assert.deepEqual(events, {
                pan: true,
                panstart: true,
                panmove: true,
                panright: true,
                panend: true
            });
            done();
        });
    });

    QUnit.test('recognize press', function(assert) {
        var done = assert.async();
        assert.expect(1);

        Simulator.gestures.press(el, {duration: 290}, function() {
            assert.deepEqual(events, {
                press: true
            });
            done();
        });
    });

    QUnit.test('recognize swipe', function(assert) {
        var done = assert.async();
        assert.expect(1);

        Simulator.gestures.swipe(el, {duration: 80, deltaX: 200, deltaY: 0}, function() {
            assert.deepEqual(events, {
                pan: true,
                panstart: true,
                panmove: true,
                panright: true,
                panend: true,
                swipe: true,
                swiperight: true
            });
            done();
        });
    });

    QUnit.test('recognize pinch', function(assert) {
        var done = assert.async();
        assert.expect(1);

        Simulator.gestures.pinch(el, {duration: 80, scale: 0.5}, function() {
            assert.deepEqual(events, expectedPinchInEvents);
            done();
        });
    });

    QUnit.test('recognize children multitouch pinch', function(assert) {
        var done = assert.async();
        assert.expect(1);

        var el1 = utils.createHitArea(el);
        var el2 = utils.createHitArea(el);

        Simulator.gestures.pinch([el1, el2], {duration: 80, scale: 0.5}, function() {
            assert.deepEqual(events, expectedPinchInEvents);
            done();
        });
    });

    QUnit.test('recognize parent-child multitouch pinch', function(assert) {
        var done = assert.async();
        assert.expect(1);

        var el1 = utils.createHitArea(el);

        Simulator.gestures.pinch([el, el1], {duration: 80, scale: 0.5}, function() {
            assert.deepEqual(events, expectedPinchInEvents);
            done();
        });
    });

    QUnit.test('recognize rotate', function(assert) {
        var done = assert.async();
        assert.expect(1);

        Simulator.gestures.rotate(el, {duration: 80, scale: 1}, function() {
            assert.deepEqual(events, expectedRotateEvents);
            done();
        });
    });

    QUnit.test('recognize multitouch rotate', function(assert) {
        var done = assert.async();
        assert.expect(1);

        var el1 = utils.createHitArea(el);

        Simulator.gestures.rotate([el, el1], {duration: 80, scale: 1}, function() {
            assert.deepEqual(events, expectedRotateEvents);
            done();
        });
    });

    QUnit.test('recognize rotate and pinch simultaneous', function(assert) {
        var done = assert.async();
        assert.expect(1);

        Simulator.gestures.pinchRotate(el, {duration: 80, scale: 2}, function() {
            assert.deepEqual(events, {
                rotate: true,
                rotatestart: true,
                rotatemove: true,
                rotateend: true,
                pinch: true,
                pinchstart: true,
                pinchmove: true,
                pinchend: true,
                pinchout: true
            });
            done();
        });
    });

    QUnit.test('don\'t recognize pan and swipe when moving down, when only horizontal is allowed', function(assert) {
        var done = assert.async();
        assert.expect(1);

        Simulator.gestures.swipe(el, {duration: 80, deltaX: 0, deltaY: 100}, function() {
            assert.deepEqual(events, {});
            done();
        });
    });

    QUnit.test('don\'t recognize press if duration is too short', function(assert) {
        var done = assert.async();
        assert.expect(1);

        Simulator.gestures.press(el, {duration: 150});

        setTimeout(function() {
            assert.deepEqual(events, {tap: true}, 'Tap gesture has been recognized.');
            done();
        }, 190);
    });

    QUnit.test('don\'t recognize tap if duration is too long', function(assert) {
        var done = assert.async();
        assert.expect(1);

        Simulator.gestures.tap(el, {duration: 270});

        setTimeout(function() {
            assert.deepEqual(events, {press: true}, 'Press gesture has been recognized.');
            done();
        }, 300);
    });
})();
