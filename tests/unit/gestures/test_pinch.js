(function() {
    var el,
        hammer;

    QUnit.module('Pinch Gesture', {
        beforeEach: function() {
            el = utils.createHitArea();
            hammer = new Hammer(el, {recognizers: []});
        },
        afterEach: function() {
            hammer.destroy();
        }
    });

    QUnit.test('Pinch event flow emits start, out/in, and end', function(assert) {
        var done = assert.async();
        assert.expect(2);

        var pinch = hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));

        // Synchronous pinchout -> pinchin -> pinchend sequence
        var directEvents = [];
        hammer.on('pinchstart pinchout pinchin pinchend', function(ev) {
            directEvents.push(ev.type);
        });
        var srcEv = utils.createSrcEvent();
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 0.6, srcEvent: srcEv});
        pinch.recognize({eventType: $H.INPUT_END, pointers: [{}, {}], scale: 0.6, srcEvent: srcEv});
        assert.deepEqual(directEvents, ['pinchstart', 'pinchout', 'pinchin', 'pinchin', 'pinchend'], 'Pinch emits start, out, in, end');

        // Simulated pinch-in event ordering: start -> in -> end
        hammer.off('pinchstart pinchout pinchin pinchend');
        var eventflow = '';
        var isFiredPinchin = false;
        hammer.on('pinchstart', function() {
            eventflow += 'start';
        });
        hammer.on('pinchin', function() {
            if (!isFiredPinchin) {
                isFiredPinchin = true;
                eventflow += 'in';
            }
        });
        hammer.on('pinchend', function() {
            eventflow += 'end';
            isFiredPinchin = false;
        });

        Simulator.gestures.pinch(el, {duration: 80, scale: 0.5}, function() {
            assert.equal(eventflow, 'startinend');
            done();
        });
    });

    QUnit.test('getScale returns 1 instead of NaN or Infinity when initial pointers overlap', function(assert) {
        assert.expect(3);

        var overlapping = [{clientX: 50, clientY: 50}, {clientX: 50, clientY: 50}];
        var spread = [{clientX: 20, clientY: 50}, {clientX: 80, clientY: 50}];

        assert.strictEqual($H.getScale(overlapping, overlapping), 1, 'identical overlapping pointers return scale 1 (not NaN)');
        assert.strictEqual($H.getScale(overlapping, spread), 1, 'moving apart from zero initial distance returns scale 1 (not Infinity)');
        assert.strictEqual(
            $H.getScale([{clientX: 0, clientY: 0}, {clientX: 10, clientY: 0}], [{clientX: 0, clientY: 0}, {clientX: 20, clientY: 0}]),
            2,
            'normal scale calculation preserved'
        );
    });

    QUnit.test('cancelling 1-finger Pan on 2nd pointer releases curRecognizer so Pinch can recognize', function(assert) {
        assert.expect(2);

        hammer.add(new Hammer.Pan({threshold: 5}));
        hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));

        var events = [];
        hammer.on('panstart pancancel pinchstart pinchout pinchend', function(ev) {
            events.push(ev.type);
        });

        var p1Start = {clientX: 10, clientY: 10};
        var p1Moved = {clientX: 30, clientY: 10};
        var p2Start = {clientX: 50, clientY: 10};
        var p2Spread = {clientX: 90, clientY: 10};

        // 1-finger pan starts
        utils.feedInput(hammer, $H.INPUT_START, [p1Start], [p1Start], {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, [p1Moved], [p1Moved], {target: el, timeStamp: 20});
        // 2nd finger lands -> cancels Pan
        utils.feedInput(hammer, $H.INPUT_START, [p1Moved, p2Start], [p2Start], {target: el, timeStamp: 30});
        // Spread fingers apart -> Pinch should recognize
        utils.feedInput(hammer, $H.INPUT_MOVE, [p1Moved, p2Spread], [p2Spread], {target: el, timeStamp: 40});
        utils.feedInput(hammer, $H.INPUT_END, [p1Moved, p2Spread], [p1Moved, p2Spread], {target: el, timeStamp: 50});

        assert.deepEqual(
            events,
            ['panstart', 'pancancel', 'pinchstart', 'pinchout', 'pinchout', 'pinchend'],
            'Pinch recognizes cleanly after 1-finger Pan transitions to STATE_CANCELLED'
        );
        assert.equal(hammer.session.curRecognizer.options.event, 'pinch', 'curRecognizer transitions to pinch');
    });

    QUnit.test('PinchRecognizer emits pinchcancel on INPUT_CANCEL or pointer count drop', function(assert) {
        assert.expect(2);

        var pinch = hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        var events = [];
        hammer.on('pinchstart pinchcancel pinchend', function(ev) {
            events.push(ev.type);
        });

        var srcEv = utils.createSrcEvent();
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        pinch.recognize({eventType: $H.INPUT_CANCEL, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        assert.deepEqual(events, ['pinchstart', 'pinchcancel'], 'Pinch emits pinchcancel on INPUT_CANCEL');

        events = [];
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}], scale: 1.5, srcEvent: srcEv});
        assert.deepEqual(events, ['pinchstart', 'pinchcancel'], 'Pinch cancels when pointer count drops below 2');
    });

    QUnit.test('getScale guards Infinity coordinates and PinchRecognizer.emit skips pinchin/pinchout on NaN scale', function(assert) {
        var infPair = [{clientX: 0, clientY: 0}, {clientX: 1e308, clientY: 1e308}];
        assert.strictEqual($H.getScale(infPair, infPair), 1, 'getScale returns 1 instead of NaN when distance overflows to Infinity');

        var pinch = hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        var events = [];
        hammer.on('pinch pinchin pinchout', function(ev) {
            events.push(ev.type);
        });
        var srcEv = utils.createSrcEvent();
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        events = [];
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: NaN, srcEvent: srcEv});
        assert.equal(events.indexOf('pinchout'), -1, 'NaN scale does not falsely emit pinchout');
        assert.equal(events.indexOf('pinchin'), -1, 'NaN scale does not falsely emit pinchin');
    });
})();
