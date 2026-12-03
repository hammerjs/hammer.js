(function() {
    var el, hammer;

    function makePanInput(overrides) {
        return $H.assign({
            eventType: $H.INPUT_MOVE,
            pointers: [{}],
            distance: 20,
            deltaX: 0,
            deltaY: 0,
            direction: Hammer.DIRECTION_RIGHT,
            srcEvent: utils.createSrcEvent()
        }, overrides);
    }

    QUnit.module('Pan Gesture', {
        beforeEach: function() {
            el = utils.createHitArea();
            hammer = new Hammer(el, {recognizers: []});
        },
        afterEach: function() {
            hammer.destroy();
        }
    });

    QUnit.test('recognizes panstart, directional event, panmove, and panend in order', function(assert) {
        hammer.add(new Hammer.Pan({threshold: 1}));
        var events = utils.recordEvents(hammer, 'panstart panleft panmove panend');

        utils.feedPoint(hammer, $H.INPUT_START, 100, 50, {target: el, timeStamp: 1000});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 80, 50, {target: el, timeStamp: 1016});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 50, 50, {target: el, timeStamp: 1032});
        utils.feedPoint(hammer, $H.INPUT_END, 50, 50, {target: el, timeStamp: 1048});

        assert.deepEqual(events, ['panstart', 'panleft', 'panmove', 'panleft', 'panleft', 'panend'], 'pan emits start -> left -> move -> end');
    });

    QUnit.test('calling manager.stop() inside panstart does not skip panstart on the next gesture', function(assert) {
        hammer.add(new Hammer.Pan({threshold: 5}));

        var events = [];
        var shouldStop = true;
        hammer.on('panstart panmove panend', function(ev) {
            events.push(ev.type);
            if (ev.type === 'panstart' && shouldStop) {
                hammer.stop();
            }
        });

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 30, 10);
        utils.dispatchTouchEvent(el, 'move', 50, 10);
        utils.dispatchTouchEvent(el, 'end', 50, 10);
        assert.deepEqual(events, ['panstart'], 'first gesture stops after panstart');

        events = [];
        shouldStop = false;
        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 30, 10);
        utils.dispatchTouchEvent(el, 'end', 30, 10);
        assert.deepEqual(events, ['panstart', 'panend'], 'next gesture after stop() properly emits panstart');
    });

    QUnit.test('consecutive axis-locked pans, vertical locking, and post-start axis lock never emit perpendicular events', function(assert) {
        var pan = hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5}));
        var panStarts = 0;
        hammer.on('panstart', function() {
            panStarts++;
        });

        // 1. Consecutive horizontal pans at same deltaX
        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 40, 10);
        utils.dispatchTouchEvent(el, 'end', 40, 10);
        assert.equal(panStarts, 1, 'first pan recognized');

        pan.recognize(makePanInput({distance: 50, deltaX: 30, deltaY: 40, direction: Hammer.DIRECTION_DOWN}));
        assert.equal(panStarts, 2, 'second axis-locked pan at same deltaX recognizes cleanly');

        // 2. Horizontal Pan stays axis-locked after panstart on curved move & reversal
        hammer.off('panstart');
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10}));
        var hEvents = utils.recordEvents(hammer, 'panstart panleft panright panup pandown panend');
        utils.feedPoint(hammer, $H.INPUT_START, 10, 50, {target: el, timeStamp: 1000});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 30, 50, {target: el, timeStamp: 1016});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 32, 75, {target: el, timeStamp: 1032});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 17, 77, {target: el, timeStamp: 1048});
        utils.feedPoint(hammer, $H.INPUT_END, 17, 77, {target: el, timeStamp: 1060});
        assert.equal(hEvents.indexOf('panup'), -1, 'horizontal Pan never emits panup');
        assert.equal(hEvents.indexOf('pandown'), -1, 'horizontal Pan never emits pandown');
        assert.ok(hEvents.indexOf('panright') > -1 && hEvents.indexOf('panleft') > -1, 'horizontal Pan emits both panright and reversed panleft');

        // 3. Vertical Pan locks to Y axis when predominantly horizontal movement exceeds Y threshold
        hammer.off('panstart panleft panright panup pandown panend');
        var vpan = hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_VERTICAL, threshold: 5}));
        var vEvents = utils.recordEvents(hammer, 'panstart panup pandown panleft panright panend');
        vpan.recognize(makePanInput({distance: 30, deltaX: 25, deltaY: -12, direction: Hammer.DIRECTION_RIGHT}));
        vpan.recognize(makePanInput({distance: 35, deltaX: 30, deltaY: 18, direction: Hammer.DIRECTION_RIGHT}));
        vpan.recognize(makePanInput({eventType: $H.INPUT_END, distance: 35, deltaX: 30, deltaY: 18, direction: Hammer.DIRECTION_DOWN}));
        assert.deepEqual(vEvents, ['panstart', 'panup', 'pandown', 'pandown', 'panend'], 'vertical Pan locks to Y axis without panright');
    });

    QUnit.test('single-axis and directional Pan enforce axis threshold and reject perpendicular or opposite wiggles', function(assert) {
        function checkDir(dirOpt, eventNames, steps) {
            var rec = hammer.add(new Hammer.Pan({direction: dirOpt, threshold: 10}));
            var recorded = utils.recordEvents(hammer, eventNames);
            steps.forEach(function(step) {
                rec.recognize(makePanInput(step.input));
                assert.deepEqual(recorded, step.expected, step.msg);
            });
            hammer.off(eventNames);
        }

        checkDir(Hammer.DIRECTION_HORIZONTAL, 'panstart', [
            {input: {distance: 25, deltaX: 1, deltaY: 25, direction: Hammer.DIRECTION_RIGHT}, expected: [], msg: 'horizontal Pan rejects 1px wiggle after 25px vertical drag'},
            {input: {distance: 28, deltaX: 12, deltaY: 25, direction: Hammer.DIRECTION_RIGHT}, expected: ['panstart'], msg: 'horizontal Pan starts once abs(deltaX) > threshold'}
        ]);
        checkDir(Hammer.DIRECTION_VERTICAL, 'panstart', [
            {input: {distance: 25, deltaX: 25, deltaY: 1, direction: Hammer.DIRECTION_DOWN}, expected: [], msg: 'vertical Pan rejects 1px wiggle after 25px horizontal drag'},
            {input: {distance: 28, deltaX: 25, deltaY: 12, direction: Hammer.DIRECTION_DOWN}, expected: ['panstart'], msg: 'vertical Pan starts once abs(deltaY) > threshold'}
        ]);
        checkDir(Hammer.DIRECTION_RIGHT, 'panstart panright', [
            {input: {distance: 29, deltaX: -29, deltaY: 0, direction: Hammer.DIRECTION_RIGHT}, expected: [], msg: 'DIRECTION_RIGHT rejects 1px right wiggle at deltaX = -29'},
            {input: {distance: 15, deltaX: 15, deltaY: 0, direction: Hammer.DIRECTION_LEFT}, expected: ['panstart', 'panright'], msg: 'DIRECTION_RIGHT recognizes when cumulative deltaX > threshold'}
        ]);
        checkDir(Hammer.DIRECTION_UP, 'panstart panup', [
            {input: {distance: 29, deltaX: 0, deltaY: 29, direction: Hammer.DIRECTION_UP}, expected: [], msg: 'DIRECTION_UP rejects 1px upward wiggle at deltaY = +29'}
        ]);
        checkDir(Hammer.DIRECTION_RIGHT | Hammer.DIRECTION_DOWN, 'panstart panright pandown', [
            {input: {distance: 29, deltaX: -29, deltaY: 0, direction: Hammer.DIRECTION_RIGHT}, expected: [], msg: 'asymmetric RIGHT|DOWN rejects 1px right wiggle at deltaX = -29'},
            {input: {distance: 20, deltaX: 0, deltaY: 20, direction: Hammer.DIRECTION_DOWN}, expected: ['panstart', 'pandown'], msg: 'asymmetric RIGHT|DOWN recognizes downward drag'}
        ]);
    });

    QUnit.test('slow drags (>40ms between moves) recognize vertical Pan(DIRECTION_ALL) and keep emitting directional pan events', function(assert) {
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_ALL, threshold: 10}));
        var verticalEvents = utils.recordEvents(hammer, 'panstart panmove pandown panend');

        // 1. Slow vertical drag (>40ms between moves) with DIRECTION_ALL
        utils.feedPoint(hammer, $H.INPUT_START, 10, 10, {timeStamp: 1000, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 10, 25, {timeStamp: 1050, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 10, 40, {timeStamp: 1100, target: el});
        utils.feedPoint(hammer, $H.INPUT_END, 10, 40, {timeStamp: 1150, target: el});
        assert.deepEqual(verticalEvents, ['panstart', 'pandown', 'panmove', 'pandown', 'panend'], 'slow vertical drag with DIRECTION_ALL emits directional events');

        // 2. Slow horizontal drag (>40ms between moves) keeps emitting panright on every panmove
        hammer.off('panstart panmove pandown panend');
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10}));
        var panRights = utils.recordEvents(hammer, 'panright');

        utils.feedPoint(hammer, $H.INPUT_START, 10, 10, {timeStamp: 2000, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 25, 10, {timeStamp: 2050, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 40, 10, {timeStamp: 2100, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 55, 10, {timeStamp: 2150, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 70, 10, {timeStamp: 2200, target: el});
        utils.feedPoint(hammer, $H.INPUT_END, 70, 10, {timeStamp: 2250, target: el});
        assert.equal(panRights.length, 4, 'panright emitted on panstart and every subsequent slow panmove');

        // 3. Direct DIRECTION_ALL pan recognition when input.direction is DIRECTION_NONE
        hammer.off('panright');
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_ALL, threshold: 10}));
        var directStarts = utils.recordEvents(hammer, 'panstart');
        hammer.get('pan').recognize(makePanInput({distance: 20, deltaX: 0, deltaY: 20, direction: Hammer.DIRECTION_NONE}));
        assert.equal(directStarts.length, 1, 'DIRECTION_ALL recognizes vertical displacement when input.direction is DIRECTION_NONE');
    });

    QUnit.test('PanRecognizer handles DIRECTION_NONE, vertical deltaY === 0, threshold: 0, and pointers: 0', function(assert) {
        // 1. DIRECTION_NONE never recognizes pans
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_NONE, threshold: 5}));
        var noneEvents = utils.recordEvents(hammer, 'pan panstart panmove panend');
        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 40, 10);
        utils.dispatchTouchEvent(el, 'move', 40, 40);
        utils.dispatchTouchEvent(el, 'end', 40, 40);
        assert.equal(noneEvents.length, 0, 'no pan events fired when direction is DIRECTION_NONE');
        hammer.off('pan panstart panmove panend');

        // 2. Vertical-only Pan with deltaY === 0 rejects pure horizontal move; threshold: 0 starts on 1px move
        var vPan = hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_VERTICAL, threshold: 0}));
        var vEvents = utils.recordEvents(hammer, 'panstart');
        vPan.recognize(makePanInput({distance: 20, deltaX: 20, deltaY: 0, direction: Hammer.DIRECTION_DOWN}));
        assert.deepEqual(vEvents, [], 'vertical Pan with deltaY === 0 computes DIRECTION_NONE and does not start');
        vPan.recognize(makePanInput({distance: 1, deltaX: 0, deltaY: 1, direction: Hammer.DIRECTION_DOWN}));
        assert.deepEqual(vEvents, ['panstart'], 'Pan with threshold: 0 starts on 1px move');

        // 3. pointers: 0 accepts both 1-pointer and 2-pointer drags
        hammer.off('panstart');
        var anyPtrPan = hammer.add(new Hammer.Pan({pointers: 0, threshold: 5}));
        var starts = utils.recordEvents(hammer, 'panstart');
        anyPtrPan.recognize(makePanInput({pointers: [{}], deltaX: 20, distance: 20}));
        anyPtrPan.recognize(makePanInput({eventType: $H.INPUT_END, pointers: [{}], deltaX: 20, distance: 20}));
        assert.equal(starts.length, 1, 'pointers: 0 recognizes 1-pointer pan');

        anyPtrPan.recognize(makePanInput({pointers: [{}, {}], deltaX: 20, distance: 20}));
        anyPtrPan.recognize(makePanInput({eventType: $H.INPUT_END, pointers: [{}, {}], deltaX: 20, distance: 20}));
        assert.equal(starts.length, 2, 'pointers: 0 recognizes 2-pointer pan');

        // 4. pointers: 0 stays continuous on 2->1 partial liftoff and only emits panend when final finger lifts
        var panLifecycle = utils.recordEvents(hammer, 'panstart panmove panend');
        var f1 = {pointerId: 1, clientX: 10, clientY: 10};
        var f2 = {pointerId: 2, clientX: 30, clientY: 10};
        utils.feedInput(hammer, $H.INPUT_START, [f1, f2], [f1, f2], {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{pointerId: 1, clientX: 30, clientY: 10}, {pointerId: 2, clientX: 50, clientY: 10}], null, {target: el, timeStamp: 20});
        utils.feedInput(hammer, $H.INPUT_END, [{pointerId: 1, clientX: 30, clientY: 10}, {pointerId: 2, clientX: 50, clientY: 10}], [{pointerId: 2, clientX: 50, clientY: 10}], {target: el, timeStamp: 30});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{pointerId: 1, clientX: 50, clientY: 10}], null, {target: el, timeStamp: 40});
        utils.feedInput(hammer, $H.INPUT_END, [{pointerId: 1, clientX: 50, clientY: 10}], null, {target: el, timeStamp: 50});
        assert.deepEqual(panLifecycle, ['panstart', 'panmove', 'panmove', 'panend'], 'pointers: 0 continues across 2->1 partial liftoff without spurious panend');
    });
})();
