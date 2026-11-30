(function() {
    var el, hammer, events;
    var allGestureEvents = [
        'tap doubletap press',
        'pinch pinchin pinchout pinchstart pinchmove pinchend pinchcancel',
        'rotate rotatestart rotatemove rotateend rotatecancel',
        'pan panstart panmove panup pandown panleft panright panend pancancel',
        'swipe swipeleft swiperight swipeup swipedown'
    ].join(' ');

    var expectedPinchIn = {pinch: true, pinchstart: true, pinchmove: true, pinchend: true, pinchin: true};
    var expectedRotate = {rotate: true, rotatestart: true, rotatemove: true, rotateend: true};

    function runSteps(assert, steps) {
        var done = assert.async();
        assert.expect(steps.length);
        var idx = 0;
        function next() {
            if (idx >= steps.length) {
                done();
                return;
            }
            var step = steps[idx++];
            events = {};
            Simulator.gestures[step.gesture](step.target, step.opts, function() {
                assert.deepEqual(events, step.expected, step.msg);
                next();
            });
        }
        next();
    }

    QUnit.module('Gesture recognition', {
        beforeEach: function() {
            el = utils.createHitArea();
            hammer = new Hammer(el);
            hammer.get('pinch').set({enable: true, threshold: 0.1});
            hammer.get('rotate').set({enable: true});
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

    QUnit.test('recognize pan, swipe, and reject vertical swipe when only horizontal is allowed', function(assert) {
        runSteps(assert, [
            {
                gesture: 'pan', target: el, opts: {duration: 120, deltaX: 25, deltaY: 0},
                expected: {pan: true, panstart: true, panmove: true, panright: true, panend: true},
                msg: 'recognize pan'
            },
            {
                gesture: 'swipe', target: el, opts: {duration: 80, deltaX: 200, deltaY: 0},
                expected: {pan: true, panstart: true, panmove: true, panright: true, panend: true, swipe: true, swiperight: true},
                msg: 'recognize swipe'
            },
            {
                gesture: 'swipe', target: el, opts: {duration: 80, deltaX: 0, deltaY: 100},
                expected: {},
                msg: 'ignore vertical swipe when only horizontal is allowed'
            }
        ]);
    });

    QUnit.test('recognize pinch on single element, child elements, and parent-child elements', function(assert) {
        var el1 = utils.createHitArea(el);
        var el2 = utils.createHitArea(el);
        runSteps(assert, [
            {gesture: 'pinch', target: el, opts: {duration: 80, scale: 0.5}, expected: expectedPinchIn, msg: 'recognize pinch'},
            {gesture: 'pinch', target: [el1, el2], opts: {duration: 80, scale: 0.5}, expected: expectedPinchIn, msg: 'recognize children multitouch pinch'},
            {gesture: 'pinch', target: [el, el1], opts: {duration: 80, scale: 0.5}, expected: expectedPinchIn, msg: 'recognize parent-child multitouch pinch'}
        ]);
    });

    QUnit.test('recognize rotate, multitouch rotate, and simultaneous pinch+rotate', function(assert) {
        var el1 = utils.createHitArea(el);
        runSteps(assert, [
            {gesture: 'rotate', target: el, opts: {duration: 80, scale: 1}, expected: expectedRotate, msg: 'recognize rotate'},
            {gesture: 'rotate', target: [el, el1], opts: {duration: 80, scale: 1}, expected: expectedRotate, msg: 'recognize multitouch rotate'},
            {
                gesture: 'pinchRotate', target: el, opts: {duration: 80, scale: 2},
                expected: {
                    rotate: true, rotatestart: true, rotatemove: true, rotateend: true,
                    pinch: true, pinchstart: true, pinchmove: true, pinchend: true, pinchout: true
                },
                msg: 'recognize rotate and pinch simultaneous'
            }
        ]);
    });

    QUnit.test('press and tap duration thresholds: short hold emits tap, long hold emits press', function(assert) {
        var done = assert.async();
        assert.expect(2);

        Simulator.gestures.press(el, {duration: 150});
        setTimeout(function() {
            assert.deepEqual(events, {tap: true}, 'short press duration recognizes tap instead of press');
            events = {};
            Simulator.gestures.tap(el, {duration: 270});
            setTimeout(function() {
                assert.deepEqual(events, {press: true}, 'long tap duration recognizes press instead of tap');
                done();
            }, 300);
        }, 190);
    });

    QUnit.test('Simulator.gestures.doubleTap recognizes doubletap with default options', function(assert) {
        var done = assert.async();
        assert.expect(1);

        Simulator.gestures.doubleTap(el, {}, function() {
            assert.strictEqual(events.doubletap, true, 'Simulator.gestures.doubleTap triggers doubletap with default timing');
            done();
        });
    });
})();
