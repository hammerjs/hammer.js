(function() {
    var el, manager;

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

    QUnit.test('RotateRecognizer enforces threshold and emits start, move, and end', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: []});
        var rotate = manager.add(new Hammer.Rotate({enable: true, threshold: 5}));
        var rotateEvents = [];
        manager.on('rotatestart rotatemove rotateend', function(ev) {
            rotateEvents.push(ev.type);
        });

        var srcEv = utils.createSrcEvent();
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 2, srcEvent: srcEv});
        assert.equal(rotateEvents.length, 0, 'Rotate does not trigger below threshold');

        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 15, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 25, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_END, pointers: [{}, {}], rotation: 25, srcEvent: srcEv});
        assert.deepEqual(rotateEvents, ['rotatestart', 'rotatemove', 'rotateend'], 'Rotate emits start, move, end above threshold');

        // Rotate emits rotatecancel on INPUT_CANCEL and ends cleanly when dropping to 1 pointer
        rotateEvents = [];
        manager.on('rotatecancel', function(ev) {
            rotateEvents.push(ev.type);
        });
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 15, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_CANCEL, pointers: [{}, {}], rotation: 15, srcEvent: srcEv});
        assert.deepEqual(rotateEvents, ['rotatestart', 'rotatecancel'], 'Rotate emits rotatecancel on INPUT_CANCEL');

        rotateEvents = [];
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 15, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}], rotation: 15, srcEvent: srcEv});
        assert.deepEqual(rotateEvents, ['rotatestart', 'rotatecancel'], 'Rotate cancels when pointer count drops below 2');
    });

    QUnit.test('getRotation computes angle differences, returns 0 when stationary, and unwraps across +-180deg', function(assert) {
        assert.expect(11);

        var startDiag = [{clientX: 0, clientY: 0}, {clientX: 100, clientY: 100}];
        assert.equal($H.getRotation(startDiag, startDiag), 0, 'stationary diagonal pointers have 0 rotation');

        var startVert = [{clientX: 0, clientY: 0}, {clientX: 0, clientY: -100}];
        var endCW = [{clientX: 0, clientY: 0}, {clientX: 100, clientY: -100}];
        var endCCW = [{clientX: 0, clientY: 0}, {clientX: -100, clientY: -100}];
        assert.equal(Math.round($H.getRotation(startVert, endCW)), 45, 'clockwise 45-degree rotation returns 45');
        assert.equal(Math.round($H.getRotation(startVert, endCCW)), -45, 'counter-clockwise 45-degree rotation returns -45');

        // Horizontal start puts getAngle(p1, p0) right on +180deg; rotating 10deg CW crosses to -170deg
        var startHoriz = [{clientX: 0, clientY: 0}, {clientX: 100, clientY: 0}];
        var cwSmall = [
            {clientX: 100 - 100 * Math.cos(10 * Math.PI / 180), clientY: -100 * Math.sin(10 * Math.PI / 180)},
            {clientX: 100, clientY: 0}
        ];
        var ccwSmall = [
            {clientX: 100 - 100 * Math.cos(10 * Math.PI / 180), clientY: 100 * Math.sin(10 * Math.PI / 180)},
            {clientX: 100, clientY: 0}
        ];
        assert.equal(Math.round($H.getRotation(startHoriz, cwSmall)), 10, 'small CW turn across +180deg returns +10 instead of -350');
        assert.equal(Math.round($H.getRotation(startHoriz, ccwSmall)), -10, 'small CCW turn across +180deg returns -10');

        // Continuous multi-step rotation past +180deg and -180deg unwraps smoothly
        manager = new Hammer.Manager(el, {recognizers: []});
        var step = function(deg, type) {
            var rad = deg * Math.PI / 180;
            var p0 = {clientX: 50 + 50 * Math.cos(rad), clientY: 50 + 50 * Math.sin(rad)};
            var p1 = {clientX: 50 - 50 * Math.cos(rad), clientY: 50 - 50 * Math.sin(rad)};
            var input = {
                eventType: type,
                pointers: [p0, p1],
                changedPointers: [p0, p1],
                pointerType: 'touch',
                srcEvent: {target: el, timeStamp: 10 + Math.abs(deg)}
            };
            $H.computeInputData(manager, input);
            manager.session.prevInput = input;
            return Math.round(input.rotation);
        };

        assert.equal(step(0, $H.INPUT_START), 0, 'initial rotation is 0');
        step(90, $H.INPUT_MOVE);
        step(170, $H.INPUT_MOVE);
        assert.equal(step(190, $H.INPUT_MOVE), 190, 'crossing +180deg continues smoothly to +190');
        step(280, $H.INPUT_MOVE);
        assert.equal(step(370, $H.INPUT_MOVE), 370, 'full CW revolution continues smoothly to +370');

        // Fresh CCW session crossing -180deg
        manager.session = {};
        assert.equal(step(0, $H.INPUT_START), 0, 'CCW initial rotation is 0');
        step(-90, $H.INPUT_MOVE);
        step(-170, $H.INPUT_MOVE);
        assert.equal(step(-190, $H.INPUT_MOVE), -190, 'crossing -180deg continues smoothly to -190');
        step(-280, $H.INPUT_MOVE);
        assert.equal(step(-370, $H.INPUT_MOVE), -370, 'full CCW revolution continues smoothly to -370');
    });
})();
