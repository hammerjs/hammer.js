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

    QUnit.test('getScale guards overlapping and Infinity coordinates, and PinchRecognizer.emit skips pinchin/pinchout on NaN scale', function(assert) {
        var overlapping = [{clientX: 50, clientY: 50}, {clientX: 50, clientY: 50}];
        var spread = [{clientX: 20, clientY: 50}, {clientX: 80, clientY: 50}];
        var infPair = [{clientX: -1e308, clientY: 0}, {clientX: 1e308, clientY: 0}];

        assert.strictEqual($H.getScale(overlapping, overlapping), 1, 'identical overlapping pointers return scale 1 (not NaN)');
        assert.strictEqual($H.getScale(overlapping, spread), 1, 'moving apart from zero initial distance returns scale 1 (not Infinity)');
        assert.strictEqual($H.getScale(infPair, infPair), 1, 'getScale returns 1 instead of NaN when distance overflows to Infinity');
        assert.strictEqual(
            $H.getScale([{clientX: 0, clientY: 0}, {clientX: 10, clientY: 0}], [{clientX: 0, clientY: 0}, {clientX: 20, clientY: 0}]),
            2,
            'normal scale calculation preserved'
        );

        var pinch = hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        var events = utils.recordEvents(hammer, 'pinch pinchin pinchout');
        var srcEv = utils.createSrcEvent();
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        events.length = 0;
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: NaN, srcEvent: srcEv});
        assert.equal(events.indexOf('pinchout'), -1, 'NaN scale does not falsely emit pinchout');
        assert.equal(events.indexOf('pinchin'), -1, 'NaN scale does not falsely emit pinchin');
    });

    QUnit.test('cancelling 1-finger Pan on 2nd pointer releases curRecognizer so Pinch can recognize', function(assert) {
        hammer.add(new Hammer.Pan({threshold: 5}));
        hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        var events = utils.recordEvents(hammer, 'panstart pancancel pinchstart pinchout pinchend');

        var p1Start = {pointerId: 1, clientX: 10, clientY: 10};
        var p1Moved = {pointerId: 1, clientX: 30, clientY: 10};
        var p2Start = {pointerId: 2, clientX: 50, clientY: 10};
        var p2Spread = {pointerId: 2, clientX: 90, clientY: 10};

        utils.feedInput(hammer, $H.INPUT_START, [p1Start], null, {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, [p1Moved], null, {target: el, timeStamp: 20});
        utils.feedInput(hammer, $H.INPUT_START, [p1Moved, p2Start], [p2Start], {target: el, timeStamp: 30});
        utils.feedInput(hammer, $H.INPUT_MOVE, [p1Moved, p2Spread], [p2Spread], {target: el, timeStamp: 40});
        utils.feedInput(hammer, $H.INPUT_END, [p1Moved, p2Spread], null, {target: el, timeStamp: 50});

        assert.deepEqual(events, ['panstart', 'pancancel', 'pinchstart', 'pinchout', 'pinchout', 'pinchend'], 'Pinch recognizes cleanly after 1-finger Pan cancels');
        assert.equal(hammer.session.curRecognizer.options.event, 'pinch', 'curRecognizer transitions to pinch');
    });
})();
