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
})();
