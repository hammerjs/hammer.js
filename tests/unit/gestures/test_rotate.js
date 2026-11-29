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

    QUnit.test('overlapping pointers preserve rotation without +-180deg jumps or +-360deg unwrap slips', function(assert) {
        var overlapping = [{clientX: 50, clientY: 50}, {clientX: 50, clientY: 50}];
        var vertical = [{clientX: 50, clientY: 0}, {clientX: 50, clientY: 100}];
        assert.strictEqual($H.getRotation(overlapping, vertical), 0, 'getRotation returns 0 when start pointers overlap');
        assert.strictEqual($H.getRotation(vertical, overlapping), 0, 'getRotation returns 0 when end pointers overlap');

        manager = new Hammer.Manager(el, {recognizers: []});
        function feed(type, p0, p1, t) {
            var inp = {
                eventType: type,
                pointers: [p0, p1],
                changedPointers: [p0, p1],
                pointerType: 'touch',
                srcEvent: {target: el, timeStamp: t}
            };
            $H.computeInputData(manager, inp);
            manager.session.prevInput = inp;
            return Math.round(inp.rotation);
        }

        // Start horizontal (p0 left, p1 right), rotate CW to +140deg, momentarily overlap, then continue to +150deg
        var rad140 = 140 * Math.PI / 180;
        var rad150 = 150 * Math.PI / 180;
        feed($H.INPUT_START, {pointerId: 1, clientX: 100, clientY: 50}, {pointerId: 2, clientX: 0, clientY: 50}, 10);
        var r140 = feed($H.INPUT_MOVE,
            {pointerId: 1, clientX: 50 + 50 * Math.cos(rad140), clientY: 50 + 50 * Math.sin(rad140)},
            {pointerId: 2, clientX: 50 - 50 * Math.cos(rad140), clientY: 50 - 50 * Math.sin(rad140)},
            20
        );
        assert.equal(r140, 140, 'rotates to +140deg');

        var rOverlap = feed($H.INPUT_MOVE, {pointerId: 1, clientX: 50, clientY: 50}, {pointerId: 2, clientX: 50, clientY: 50}, 30);
        assert.equal(rOverlap, 140, 'momentary pointer overlap preserves +140deg instead of jumping to 0deg or +-180deg');

        var r150 = feed($H.INPUT_MOVE,
            {pointerId: 1, clientX: 50 + 50 * Math.cos(rad150), clientY: 50 + 50 * Math.sin(rad150)},
            {pointerId: 2, clientX: 50 - 50 * Math.cos(rad150), clientY: 50 - 50 * Math.sin(rad150)},
            40
        );
        assert.equal(r150, 150, 'separating after overlap continues smoothly to +150deg without +-360deg slip');
    });
})();
