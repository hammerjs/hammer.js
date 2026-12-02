(function() {
    var el, manager, input;

    function emitTM(tm, mgr, type, pType, ptrs, changed, src) {
        tm.handler(mgr, type, {
            pointerType: pType,
            pointers: ptrs,
            changedPointers: changed || ptrs,
            srcEvent: src || ptrs[0] || {}
        });
    }

    QUnit.module('Input: TouchMouseInput', {
        beforeEach: function() {
            el = utils.createHitArea();
        },
        afterEach: function() {
            if (input) {
                input.destroy();
                input = null;
            }
            if (manager) {
                manager.destroy();
                manager = null;
            }
        }
    });

    QUnit.test('deduplicates synthetic mouse events near touches, respects sourceCapabilities, and forwards genuine mouse', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.TouchMouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        });

        var touchPointer = {identifier: 1, clientX: 100, clientY: 100};
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_TOUCH, [touchPointer]);
        emitTM(input, manager, $H.INPUT_END, $H.INPUT_TYPE_TOUCH, [touchPointer]);
        assert.equal(calls.length, 2, 'touch events forwarded');

        // Synthetic mouse event within DEDUP_DISTANCE (25px) suppressed
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_MOUSE, [{clientX: 110, clientY: 110}]);
        assert.equal(calls.length, 2, 'synthetic mouse event within 25px suppressed');

        // Genuine mouse event far away (> 25px) passes through
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_MOUSE, [{clientX: 250, clientY: 250}]);
        assert.equal(calls.length, 3, 'distant mouse event forwarded');
        assert.equal(calls[2].pointerType, $H.INPUT_TYPE_MOUSE, 'forwarded event keeps mouse pointerType');

        // Expired touch records pruned by timestamp without timers
        input.lastTouches.forEach(function(entry) {
            entry.t -= $H.DEDUP_TIMEOUT + 1;
        });
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_MOUSE, [{clientX: 110, clientY: 110}]);
        assert.equal(calls.length, 4, 'mouse event passes once dedup timestamp expires');
        assert.equal(input.lastTouches.length, 0, 'expired lastTouches entries pruned');

        input.destroy();
        input = null;

        // sourceCapabilities.firesTouchEvents: true suppresses mouse tap; false allows immediate click even at recent touch coords
        manager.destroy();
        manager = new Hammer(el, {inputClass: Hammer.TouchMouseInput});
        var tapCount = 0;
        manager.on('tap', function() {
            tapCount++;
        });
        utils.dispatchRawTap(el, 50, 50);
        assert.equal(tapCount, 1, 'initial touch tap recognized');

        utils.dispatchMouseEvent(el, 'mousedown', 50, 50, {sourceCapabilities: {firesTouchEvents: true}});
        utils.dispatchMouseEvent(window, 'mouseup', 50, 50, {which: 0, sourceCapabilities: {firesTouchEvents: true}});
        assert.equal(tapCount, 1, 'mouse event with firesTouchEvents=true is ignored');

        utils.dispatchMouseEvent(el, 'mousedown', 50, 50, {sourceCapabilities: {firesTouchEvents: false}});
        utils.dispatchMouseEvent(window, 'mouseup', 50, 50, {which: 0, sourceCapabilities: {firesTouchEvents: false}});
        assert.equal(tapCount, 2, 'mouse event with firesTouchEvents=false is recognized immediately even at recent touch coords');
    });

    QUnit.test('resets child MouseInput on suppressed synthetic mousedown so blur emits no phantom cancel', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.TouchMouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        });

        var touchObj = {identifier: 1, clientX: 50, clientY: 50, target: el};
        input.touch.handler({type: 'touchstart', touches: [touchObj], changedTouches: [touchObj], target: el});
        input.touch.handler({type: 'touchend', touches: [], changedTouches: [touchObj], target: el});

        // Case 1: Synthetic mousedown suppressed via sourceCapabilities.firesTouchEvents
        input.mouse.handler({type: 'mousedown', button: 0, which: 1, clientX: 50, clientY: 50, sourceCapabilities: {firesTouchEvents: true}});
        assert.equal(input.mouse.pressed, false, 'child MouseInput.pressed reset when firesTouchEvents mousedown is suppressed');
        calls = [];
        input.mouse.handler({type: 'blur'});
        assert.equal(calls.length, 0, 'window blur after suppressed firesTouchEvents mousedown emits no phantom INPUT_CANCEL');

        // Case 2: Synthetic mousedown suppressed via coordinate dedup without sourceCapabilities
        input.mouse.handler({type: 'mousedown', button: 0, which: 1, clientX: 52, clientY: 52});
        assert.equal(input.mouse.pressed, false, 'child MouseInput.pressed reset when deduped mousedown is suppressed');
        calls = [];
        input.mouse.handler({type: 'blur'});
        assert.equal(calls.length, 0, 'window blur after coordinate-deduped mousedown emits no phantom INPUT_CANCEL');
    });

    QUnit.test('preserves active mouse drag crossing recent touch, suppresses synthetic mouse under pointerTypes: [mouse], and shares disabled state', function(assert) {
        // 1. Active mouse drag crossing within 25px of a recent touch is not aborted
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
        var panEvents = utils.recordEvents(manager, 'panstart panmove panend');

        var t = {identifier: 1, clientX: 100, clientY: 100, target: el};
        manager.input.touch.handler({type: 'touchstart', touches: [t], changedTouches: [t], target: el});
        manager.input.touch.handler({type: 'touchend', touches: [], changedTouches: [t], target: el});

        var noop = function() {};
        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 250, clientY: 100, target: el, preventDefault: noop});
        manager.input.mouse.handler({type: 'mousemove', button: 0, buttons: 1, which: 1, clientX: 200, clientY: 100, target: el, preventDefault: noop});
        manager.input.mouse.handler({type: 'mousemove', button: 0, buttons: 1, which: 1, clientX: 102, clientY: 100, target: el, preventDefault: noop});
        manager.input.mouse.handler({type: 'mouseup', button: 0, buttons: 0, which: 1, clientX: 102, clientY: 100, target: el, preventDefault: noop});

        assert.deepEqual(panEvents, ['panstart', 'panmove', 'panend'], 'active mouse drag crossing recent touch coordinates is not aborted');
        assert.equal(manager.input._activeMouse, false, '_activeMouse resets after mouseup');
        manager.destroy();

        // 2. pointerTypes: ['mouse'] still records touch coords to suppress synthetic mouse events
        var taps = 0;
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            pointerTypes: ['mouse'],
            recognizers: [[Hammer.Tap]]
        });
        manager.on('tap', function() {
            taps++;
        });
        manager.input.touch.handler({type: 'touchstart', touches: [t], changedTouches: [t], target: el});
        manager.input.touch.handler({type: 'touchend', touches: [], changedTouches: [t], target: el});
        assert.equal(taps, 0, 'touch tap blocked by pointerTypes: ["mouse"]');

        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 100, clientY: 100, target: el});
        manager.input.mouse.handler({type: 'mouseup', button: 0, buttons: 0, which: 1, clientX: 100, clientY: 100, target: el});
        assert.equal(taps, 0, 'synthetic mouse event following filtered touch is still deduplicated');
        manager.destroy();

        // 3. Disabling manager via dynamic enable resets sibling child TouchInput and shares wasDisabled across touch/mouse
        var enabled = true;
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            enable: function() {
                return enabled;
            },
            recognizers: []
        });
        manager.input.touch.domHandler({type: 'touchstart', touches: [t], changedTouches: [t], target: el});
        assert.equal(manager.input.touch.targetIds[1], true, 'child touch tracked pointer');
        enabled = false;
        manager.input.mouse.domHandler({type: 'mousemove', button: 0, buttons: 0, which: 0, clientX: 20, clientY: 20, target: el});
        assert.equal(manager.input.touch.targetIds[1], undefined, 'disabling manager resets sibling child TouchInput via manager.input.reset()');

        // Re-enable, start a mouse drag (only mouse.domHandler sees enabled === true), then re-disable and send touch
        utils.dispatchRawTouchEvent(el, 'start', 10, 10);
        assert.strictEqual(manager.input.mouse.pressed, false, 'mouse is not pressed while disabled');
        enabled = true;
        utils.dispatchMouseEvent(el, 'mousedown', 10, 10);
        assert.strictEqual(manager.input.mouse.pressed, true, 'mouse drag started after re-enabling');
        enabled = false;
        utils.dispatchRawTouchEvent(el, 'start', 20, 20);
        assert.strictEqual(manager.input.mouse.pressed, false, 'touch event after re-disabling resets active mouse drag via shared wasDisabled');
        assert.strictEqual(manager.session.stopped, $H.FORCED_STOP, 'manager.stop(true) called when re-disabled via touch');
    });

    QUnit.test('deduplicates multi-touch liftoffs, blocks mouse while touching, and resets _touchActiveAt on passive rebind', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.TouchMouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        });

        // 1. Multi-touch: finger 1 starts, finger 2 starts, finger 1 moves & lifts
        var f1Start = {identifier: 1, clientX: 50, clientY: 50, target: el};
        var f2Start = {identifier: 2, clientX: 200, clientY: 200, target: el};
        var f1Lift = {identifier: 1, clientX: 120, clientY: 50, target: el};

        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_TOUCH, [f1Start], [f1Start], {});
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_TOUCH, [f1Start, f2Start], [f2Start], {});
        emitTM(input, manager, $H.INPUT_END, $H.INPUT_TYPE_TOUCH, [f1Lift, f2Start], [f1Lift], {});
        emitTM(input, manager, $H.INPUT_END, $H.INPUT_TYPE_TOUCH, [f2Start], [f2Start], {});

        var touchCallCount = calls.length;
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_MOUSE, [{clientX: 120, clientY: 50}]);
        assert.equal(calls.length, touchCallCount, 'synthetic mouse at non-primary finger liftoff coordinate is suppressed');

        // 2. Active mouse drag is reset when an allowed touch begins, and distant mouse events are ignored while touching
        calls = [];
        input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 350, clientY: 350, target: el});
        assert.strictEqual(input.mouse.pressed, true, 'genuine distant mouse press starts');
        assert.strictEqual(input._activeMouse, true, '_activeMouse tracks active mouse drag');

        var f3 = {identifier: 3, clientX: 40, clientY: 40, target: el};
        input.touch.handler({type: 'touchstart', touches: [f3], changedTouches: [f3], target: el});
        assert.strictEqual(input.mouse.pressed, false, 'active mouse press is reset when touch takes over');
        assert.strictEqual(input._activeMouse, false, '_activeMouse cleared when touch takes over');

        var countAfterTouchStart = calls.length;
        input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 400, clientY: 400, target: el});
        assert.equal(calls.length, countAfterTouchStart, 'distant mouse events are ignored while a touch is active');
        assert.strictEqual(input.mouse.pressed, false, 'ignored mouse press during touch resets child MouseInput');

        input.touch.handler({type: 'touchend', touches: [], changedTouches: [f3], target: el});
        var countAfterTouchEnd = calls.length;
        input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 400, clientY: 400, target: el});
        assert.equal(calls.length, countAfterTouchEnd + 1, 'distant mouse events resume once all touches end');

        input.destroy();
        input = null;
        manager.destroy();

        // 3. syncTouchListeners rebinding child TouchInput mid-touch resets _touchActiveAt so mouse isn't stuck blocked
        var events = [];
        manager = new Hammer.Manager(document, {
            inputClass: Hammer.TouchMouseInput,
            touchAction: 'auto',
            recognizers: [[Hammer.Tap]]
        });
        manager.on('tap', function(ev) {
            events.push(ev.pointerType);
        });

        var t = {identifier: 9, clientX: 50, clientY: 50, target: el};
        manager.input.touch.handler({type: 'touchstart', touches: [t], changedTouches: [t], target: el});
        assert.ok(manager.input._touchActiveAt > 0, '_touchActiveAt is set during active touch');

        manager.set({touchAction: 'none'});
        assert.strictEqual(manager.input._touchActiveAt, 0, 'syncTouchListeners resets parent TouchMouseInput._touchActiveAt');

        manager.input.touch.handler({type: 'touchend', touches: [], changedTouches: [t], target: el});
        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 300, clientY: 300, target: el});
        manager.input.mouse.handler({type: 'mouseup', button: 0, buttons: 0, which: 1, clientX: 300, clientY: 300, target: el});
        assert.deepEqual(events, ['mouse'], 'subsequent mouse input is not permanently blocked after passive flip mid-touch');

        // 4. Synthetic firesTouchEvents mouse after >2.5s stationary touch does not wipe active TouchInput
        events.length = 0;
        var heldTouch = {identifier: 10, clientX: 60, clientY: 60, target: el};
        manager.input.touch.handler({type: 'touchstart', touches: [heldTouch], changedTouches: [heldTouch], target: el});
        manager.input._touchActiveAt = Date.now() - 3000;
        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 60, clientY: 60, target: el, sourceCapabilities: {firesTouchEvents: true}});
        assert.ok(manager.input._touchActiveAt > 0, 'synthetic firesTouchEvents mouse keeps _touchActiveAt active');
        assert.strictEqual(manager.input.touch.targetIds[10], true, 'synthetic firesTouchEvents mouse does not wipe active touch targetIds');
        manager.input.touch.handler({type: 'touchend', touches: [], changedTouches: [heldTouch], target: el});

        // 5. Dropped touchend/touchcancel expires stale _touchActiveAt after DEDUP_TIMEOUT so genuine mouse recovers
        events.length = 0;
        var leakedTouch = {identifier: 11, clientX: 60, clientY: 60, target: el};
        manager.input.touch.handler({type: 'touchstart', touches: [leakedTouch], changedTouches: [leakedTouch], target: el});
        assert.ok(manager.input._touchActiveAt > 0, '_touchActiveAt set on touchstart');
        manager.input._touchActiveAt = Date.now() - 3000;
        manager.input.lastTouches.forEach(function(entry) { entry.t = Date.now() - 3000; });
        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 250, clientY: 250, target: el});
        manager.input.mouse.handler({type: 'mouseup', button: 0, buttons: 0, which: 1, clientX: 250, clientY: 250, target: el});
        assert.strictEqual(manager.input._touchActiveAt, 0, 'stale _touchActiveAt expires after DEDUP_TIMEOUT');
        assert.deepEqual(events, ['mouse'], 'genuine mouse tap succeeds after dropped touchend expires');
    });
})();
