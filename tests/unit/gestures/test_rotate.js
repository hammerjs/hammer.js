(function() {
    var el, manager;

    function pairAtDeg(deg) {
        var rad = deg * Math.PI / 180;
        return [
            {pointerId: 1, clientX: 50 + 50 * Math.cos(rad), clientY: 50 + 50 * Math.sin(rad)},
            {pointerId: 2, clientX: 50 - 50 * Math.cos(rad), clientY: 50 - 50 * Math.sin(rad)}
        ];
    }

    QUnit.module('Rotate Gesture', {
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

    QUnit.test('RotateRecognizer enforces threshold and emits start, move, end, and cancel', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: []});
        var rotate = manager.add(new Hammer.Rotate({enable: true, threshold: 5}));
        var events = utils.recordEvents(manager, 'rotatestart rotatemove rotateend rotatecancel');
        var srcEv = utils.createSrcEvent();

        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 2, srcEvent: srcEv});
        assert.equal(events.length, 0, 'Rotate does not trigger below threshold');

        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 15, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 25, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_END, pointers: [{}, {}], rotation: 25, srcEvent: srcEv});
        assert.deepEqual(events, ['rotatestart', 'rotatemove', 'rotateend'], 'Rotate emits start, move, end above threshold');

        events.length = 0;
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 15, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_CANCEL, pointers: [{}, {}], rotation: 15, srcEvent: srcEv});
        assert.deepEqual(events, ['rotatestart', 'rotatecancel'], 'Rotate emits rotatecancel on INPUT_CANCEL');

        events.length = 0;
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 15, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}], rotation: 15, srcEvent: srcEv});
        assert.deepEqual(events, ['rotatestart', 'rotatecancel'], 'Rotate cancels when pointer count drops below 2');
    });

    QUnit.test('multi-touch rotation computes angles, unwraps across +-180deg, and preserves rotation across overlapping pointers', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: []});
        var t = 10;
        function feedPair(type, pair) {
            t += 10;
            var inp = {
                eventType: type,
                pointers: pair,
                changedPointers: pair,
                pointerType: 'touch',
                srcEvent: {target: el, timeStamp: t}
            };
            $H.computeInputData(manager, inp);
            manager.session.prevInput = inp;
            return Math.round(inp.rotation);
        }
        function measureRotation(startPair, endPair) {
            manager.session = {};
            feedPair($H.INPUT_START, startPair);
            return feedPair($H.INPUT_MOVE, endPair);
        }

        var startDiag = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 100, clientY: 100}];
        var startVert = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 0, clientY: -100}];
        var endCW = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 100, clientY: -100}];
        var endCCW = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: -100, clientY: -100}];
        var overlapping = [{pointerId: 1, clientX: 50, clientY: 50}, {pointerId: 2, clientX: 50, clientY: 50}];
        var vertical = [{pointerId: 1, clientX: 50, clientY: 0}, {pointerId: 2, clientX: 50, clientY: 100}];

        assert.equal(measureRotation(startDiag, startDiag), 0, 'stationary diagonal pointers have 0 rotation');
        assert.equal(measureRotation(startVert, endCW), 45, 'clockwise 45-degree rotation returns 45');
        assert.equal(measureRotation(startVert, endCCW), -45, 'counter-clockwise 45-degree rotation returns -45');
        assert.strictEqual(measureRotation(overlapping, vertical), 0, 'returns 0 when start pointers overlap');
        assert.strictEqual(measureRotation(vertical, overlapping), 0, 'returns 0 when end pointers overlap');

        // Horizontal start puts getAngle(p1, p0) right on +180deg; rotating 10deg CW crosses to -170deg
        var startHoriz = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 100, clientY: 0}];
        var cwSmall = [{pointerId: 1, clientX: 100 - 100 * Math.cos(10 * Math.PI / 180), clientY: -100 * Math.sin(10 * Math.PI / 180)}, {pointerId: 2, clientX: 100, clientY: 0}];
        var ccwSmall = [{pointerId: 1, clientX: 100 - 100 * Math.cos(10 * Math.PI / 180), clientY: 100 * Math.sin(10 * Math.PI / 180)}, {pointerId: 2, clientX: 100, clientY: 0}];
        assert.equal(measureRotation(startHoriz, cwSmall), 10, 'small CW turn across +180deg returns +10 instead of -350');
        assert.equal(measureRotation(startHoriz, ccwSmall), -10, 'small CCW turn across +180deg returns -10');

        manager.session = {};

        // Continuous CW unwrap past +180deg and +360deg
        assert.equal(feedPair($H.INPUT_START, pairAtDeg(0)), 0, 'initial rotation is 0');
        feedPair($H.INPUT_MOVE, pairAtDeg(90));
        feedPair($H.INPUT_MOVE, pairAtDeg(170));
        assert.equal(feedPair($H.INPUT_MOVE, pairAtDeg(190)), 190, 'crossing +180deg continues smoothly to +190');
        feedPair($H.INPUT_MOVE, pairAtDeg(280));
        assert.equal(feedPair($H.INPUT_MOVE, pairAtDeg(370)), 370, 'full CW revolution continues smoothly to +370');

        // Fresh CCW session crossing -180deg and -360deg
        manager.session = {};
        assert.equal(feedPair($H.INPUT_START, pairAtDeg(0)), 0, 'CCW initial rotation is 0');
        feedPair($H.INPUT_MOVE, pairAtDeg(-90));
        feedPair($H.INPUT_MOVE, pairAtDeg(-170));
        assert.equal(feedPair($H.INPUT_MOVE, pairAtDeg(-190)), -190, 'crossing -180deg continues smoothly to -190');
        feedPair($H.INPUT_MOVE, pairAtDeg(-280));
        assert.equal(feedPair($H.INPUT_MOVE, pairAtDeg(-370)), -370, 'full CCW revolution continues smoothly to -370');

        // Momentary pointer overlap at +140deg preserves rotation and continues smoothly to +150deg
        manager.session = {};
        feedPair($H.INPUT_START, pairAtDeg(0));
        assert.equal(feedPair($H.INPUT_MOVE, pairAtDeg(140)), 140, 'rotates to +140deg');
        assert.equal(feedPair($H.INPUT_MOVE, [{pointerId: 1, clientX: 50, clientY: 50}, {pointerId: 2, clientX: 50, clientY: 50}]), 140, 'momentary pointer overlap preserves +140deg');
        assert.equal(feedPair($H.INPUT_MOVE, pairAtDeg(150)), 150, 'separating after overlap continues smoothly to +150deg without +-360deg slip');
    });
})();
