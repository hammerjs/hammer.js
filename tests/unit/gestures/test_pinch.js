(function() {
    var el, hammer;

    QUnit.module('Pinch Gesture', {
        beforeEach: function() {
            el = utils.createHitArea();
            hammer = new Hammer(el, {recognizers: []});
        },
        afterEach: function() {
            hammer.destroy();
        }
    });

    QUnit.test('Pinch event flow emits start, out/in, end, and cancel on INPUT_CANCEL or pointer count drop', function(assert) {
        var pinch = hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        var srcEv = utils.createSrcEvent();

        var events = utils.recordEvents(hammer, 'pinchstart pinchout pinchin pinchend pinchcancel');
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 0.6, srcEvent: srcEv});
        pinch.recognize({eventType: $H.INPUT_END, pointers: [{}, {}], scale: 0.6, srcEvent: srcEv});
        assert.deepEqual(events, ['pinchstart', 'pinchout', 'pinchin', 'pinchin', 'pinchend'], 'Pinch emits start, out, in, end');

        events.length = 0;
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        pinch.recognize({eventType: $H.INPUT_CANCEL, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        assert.deepEqual(events, ['pinchstart', 'pinchout', 'pinchout', 'pinchcancel'], 'Pinch emits pinchcancel on INPUT_CANCEL');

        events.length = 0;
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}], scale: 1.5, srcEvent: srcEv});
        assert.deepEqual(events, ['pinchstart', 'pinchout', 'pinchout', 'pinchcancel'], 'Pinch cancels when pointer count drops below 2');
    });

    QUnit.test('multi-touch scale guards overlapping pointers and computes scale factor', function(assert) {
        var overlapping = [{pointerId: 1, clientX: 50, clientY: 50}, {pointerId: 2, clientX: 50, clientY: 50}];
        var spread = [{pointerId: 1, clientX: 20, clientY: 50}, {pointerId: 2, clientX: 80, clientY: 50}];

        function measureScale(startPair, endPair) {
            hammer.session = {};
            var startIn = {eventType: $H.INPUT_START, pointers: startPair, changedPointers: startPair, pointerType: 'touch', srcEvent: utils.createSrcEvent({target: el})};
            $H.computeInputData(hammer, startIn);
            hammer.session.prevInput = startIn;
            var moveIn = {eventType: $H.INPUT_MOVE, pointers: endPair, changedPointers: endPair, pointerType: 'touch', srcEvent: utils.createSrcEvent({target: el})};
            $H.computeInputData(hammer, moveIn);
            return moveIn.scale;
        }

        assert.strictEqual(measureScale(overlapping, overlapping), 1, 'identical overlapping pointers return scale 1 (not NaN)');
        assert.strictEqual(measureScale(overlapping, spread), 1, 'moving apart from zero initial distance returns scale 1 (not Infinity)');
        assert.strictEqual(
            measureScale(
                [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 10, clientY: 0}],
                [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 20, clientY: 0}]
            ),
            2,
            'normal scale calculation preserved'
        );
    });

    QUnit.test('cancelling 1-finger Pan on 2nd pointer releases curRecognizer so Pinch can recognize', function(assert) {
        hammer.add(new Hammer.Pan({threshold: 5}));
        hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        var events = utils.recordEvents(hammer, 'panstart pancancel pinchstart pinchout pinchend');

        var p1Start = {clientX: 10, clientY: 10};
        var p1Moved = {clientX: 30, clientY: 10};
        var p2Start = {clientX: 50, clientY: 10};
        var p2Spread = {clientX: 90, clientY: 10};

        utils.feedInput(hammer, $H.INPUT_START, [p1Start], null, {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, [p1Moved], null, {target: el, timeStamp: 20});
        utils.feedInput(hammer, $H.INPUT_START, [p1Moved, p2Start], [p2Start], {target: el, timeStamp: 30});
        utils.feedInput(hammer, $H.INPUT_MOVE, [p1Moved, p2Spread], [p2Spread], {target: el, timeStamp: 40});
        utils.feedInput(hammer, $H.INPUT_END, [p1Moved, p2Spread], null, {target: el, timeStamp: 50});

        assert.deepEqual(events, ['panstart', 'pancancel', 'pinchstart', 'pinchout', 'pinchout', 'pinchend'], 'Pinch recognizes cleanly after 1-finger Pan cancels');
        assert.equal(hammer.session.curRecognizer.options.event, 'pinch', 'curRecognizer transitions to pinch');
    });

    QUnit.test('Pinch with pointers: 0 enforces minimum 2 pointers and continues across 3->2 partial liftoff', function(assert) {
        hammer.add(new Hammer.Pinch({enable: true, pointers: 0, threshold: 0.1}));
        var events = utils.recordEvents(hammer, 'pinchstart pinchmove pinchend pinchcancel');

        var p1 = {pointerId: 1, clientX: 0, clientY: 0};
        var p2 = {pointerId: 2, clientX: 100, clientY: 0};
        var p3 = {pointerId: 3, clientX: 100, clientY: 100};
        // 1-pointer move must not start Pinch even with pointers: 0
        utils.feedInput(hammer, $H.INPUT_START, [p1], null, {target: el, timeStamp: 5});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{pointerId: 1, clientX: 40, clientY: 0}], null, {target: el, timeStamp: 10});
        assert.deepEqual(events, [], '1-pointer input does not trigger Pinch({pointers: 0})');

        // 3-finger pinch -> lift 3rd finger (stays pinching) -> lift 2nd finger (ends pinch)
        utils.feedInput(hammer, $H.INPUT_START, [p1, p2, p3], [p1, p2, p3], {target: el, timeStamp: 20});
        utils.feedInput(hammer, $H.INPUT_MOVE, [p1, {pointerId: 2, clientX: 150, clientY: 0}, p3], null, {target: el, timeStamp: 30});
        utils.feedInput(hammer, $H.INPUT_END, [p1, {pointerId: 2, clientX: 150, clientY: 0}, p3], [p3], {target: el, timeStamp: 40});
        utils.feedInput(hammer, $H.INPUT_END, [p1, {pointerId: 2, clientX: 150, clientY: 0}], [{pointerId: 2, clientX: 150, clientY: 0}], {target: el, timeStamp: 50});
        assert.deepEqual(events, ['pinchstart', 'pinchmove', 'pinchend'], '3->2 liftoff continues pinching and 2->1 liftoff ends cleanly');
    });
})();
