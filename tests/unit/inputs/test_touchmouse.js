(function() {
    var el, manager;

    QUnit.module('Input: TouchMouseInput', {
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

    QUnit.test('deduplicates synthetic mouse events near touches, respects sourceCapabilities, and forwards genuine mouse', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.TouchMouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        });

        try {
            var touchPointer = {identifier: 1, clientX: 100, clientY: 100};
            input.handler(manager, $H.INPUT_START, {
                pointerType: $H.INPUT_TYPE_TOUCH,
                pointers: [touchPointer],
                changedPointers: [touchPointer],
                srcEvent: {clientX: 100, clientY: 100}
            });
            input.handler(manager, $H.INPUT_END, {
                pointerType: $H.INPUT_TYPE_TOUCH,
                pointers: [touchPointer],
                changedPointers: [touchPointer],
                srcEvent: {clientX: 100, clientY: 100}
            });
            assert.equal(calls.length, 2, 'touch events forwarded');

            // Synthetic mouse event within DEDUP_DISTANCE (25px) suppressed
            input.handler(manager, $H.INPUT_START, {
                pointerType: $H.INPUT_TYPE_MOUSE,
                pointers: [{clientX: 110, clientY: 110}],
                changedPointers: [{clientX: 110, clientY: 110}],
                srcEvent: {clientX: 110, clientY: 110}
            });
            assert.equal(calls.length, 2, 'synthetic mouse event within 25px suppressed');

            // Genuine mouse event far away (> 25px) passes through
            input.handler(manager, $H.INPUT_START, {
                pointerType: $H.INPUT_TYPE_MOUSE,
                pointers: [{clientX: 250, clientY: 250}],
                changedPointers: [{clientX: 250, clientY: 250}],
                srcEvent: {clientX: 250, clientY: 250}
            });
            assert.equal(calls.length, 3, 'distant mouse event forwarded');
            assert.equal(calls[2].pointerType, $H.INPUT_TYPE_MOUSE, 'forwarded event keeps mouse pointerType');

            // Expired touch records pruned by timestamp without timers
            input.lastTouches.forEach(function(entry) {
                entry.t -= $H.DEDUP_TIMEOUT + 1;
            });
            input.handler(manager, $H.INPUT_START, {
                pointerType: $H.INPUT_TYPE_MOUSE,
                pointers: [{clientX: 110, clientY: 110}],
                changedPointers: [{clientX: 110, clientY: 110}],
                srcEvent: {clientX: 110, clientY: 110}
            });
            assert.equal(calls.length, 4, 'mouse event passes once dedup timestamp expires');
            assert.equal(input.lastTouches.length, 0, 'expired lastTouches entries pruned');
        } finally {
            input.destroy();
        }

        // sourceCapabilities.firesTouchEvents: true suppresses mouse tap; false allows it
        manager.destroy();
        manager = new Hammer(el, {inputClass: Hammer.TouchMouseInput});
        var tapCount = 0;
        manager.on('tap', function() {
            tapCount++;
        });
        function dispatchMouse(type, x, y, which, firesTouchEvents) {
            var ev = document.createEvent('Event');
            ev.initEvent(type, true, true);
            ev.clientX = x;
            ev.clientY = y;
            ev.button = 0;
            ev.which = which;
            ev.sourceCapabilities = {firesTouchEvents: firesTouchEvents};
            (type === 'mousedown' ? el : window).dispatchEvent(ev);
        }
        dispatchMouse('mousedown', 50, 50, 1, true);
        dispatchMouse('mouseup', 50, 50, 0, true);
        assert.equal(tapCount, 0, 'mouse event with firesTouchEvents=true is ignored');

        dispatchMouse('mousedown', 100, 100, 1, false);
        dispatchMouse('mouseup', 100, 100, 0, false);
        assert.equal(tapCount, 1, 'mouse event with firesTouchEvents=false is still recognized');
    });

    QUnit.test('rebinds touch and mouse listeners when Manager.set updates inputTarget', function(assert) {
        var newTarget = utils.createHitArea();
        var tapCount = 0;

        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            recognizers: [[Hammer.Tap]]
        });
        manager.on('tap', function() {
            tapCount++;
        });

        manager.set({inputTarget: newTarget});
        assert.strictEqual(manager.input.touch.target, newTarget, 'child TouchInput target updated');
        assert.strictEqual(manager.input.mouse.target, newTarget, 'child MouseInput target updated');

        utils.dispatchRawTap(el, 50, 50);
        assert.equal(tapCount, 0, 'old inputTarget no longer triggers touch tap');

        utils.dispatchRawTap(newTarget, 50, 50);
        assert.equal(tapCount, 1, 'new inputTarget triggers touch tap after set({inputTarget})');

        function dispatchMouseTap(target, x, y) {
            var down = document.createEvent('Event');
            down.initEvent('mousedown', true, true);
            down.button = 0;
            down.buttons = 1;
            down.which = 1;
            down.clientX = x;
            down.clientY = y;
            target.dispatchEvent(down);

            var up = document.createEvent('Event');
            up.initEvent('mouseup', true, true);
            up.button = 0;
            up.buttons = 0;
            up.which = 1;
            up.clientX = x;
            up.clientY = y;
            target.dispatchEvent(up);
        }

        dispatchMouseTap(el, 200, 200);
        assert.equal(tapCount, 1, 'old inputTarget no longer triggers mouse tap');

        dispatchMouseTap(newTarget, 200, 200);
        assert.equal(tapCount, 2, 'new inputTarget triggers mouse tap after set({inputTarget})');
    });

    QUnit.test('resets child MouseInput on suppressed synthetic mousedown so blur emits no phantom cancel', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.TouchMouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        });

        try {
            var touchObj = {identifier: 1, clientX: 50, clientY: 50, target: el};

            // Case 1: Synthetic mousedown suppressed via sourceCapabilities.firesTouchEvents
            input.touch.handler({type: 'touchstart', touches: [touchObj], changedTouches: [touchObj], target: el});
            input.touch.handler({type: 'touchend', touches: [], changedTouches: [touchObj], target: el});
            input.mouse.handler({
                type: 'mousedown',
                button: 0,
                which: 1,
                clientX: 50,
                clientY: 50,
                sourceCapabilities: {firesTouchEvents: true}
            });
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
        } finally {
            input.destroy();
        }
    });

    QUnit.test('preserves active mouse drag crossing recent touch, suppresses synthetic mouse under pointerTypes: [mouse], and shares disabled state', function(assert) {
        // 1. Active mouse drag crossing within 25px of a recent touch is not aborted
        var panEvents = [];
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
        manager.on('panstart panmove panend', function(ev) {
            panEvents.push(ev.type);
        });

        var t = {identifier: 1, clientX: 100, clientY: 100, target: el};
        manager.input.touch.handler({type: 'touchstart', touches: [t], changedTouches: [t], target: el});
        manager.input.touch.handler({type: 'touchend', touches: [], changedTouches: [t], target: el});

        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 250, clientY: 100, target: el, preventDefault: function() {}});
        manager.input.mouse.handler({type: 'mousemove', button: 0, buttons: 1, which: 1, clientX: 200, clientY: 100, target: el, preventDefault: function() {}});
        manager.input.mouse.handler({type: 'mousemove', button: 0, buttons: 1, which: 1, clientX: 102, clientY: 100, target: el, preventDefault: function() {}});
        manager.input.mouse.handler({type: 'mouseup', button: 0, buttons: 0, which: 1, clientX: 102, clientY: 100, target: el, preventDefault: function() {}});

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

        // 3. Disabling manager via dynamic enable resets sibling child TouchInput via manager.input.reset()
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
    });

    QUnit.test('shares wasDisabled state across touch and mouse child inputs', function(assert) {
        var enabled = false;
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            recognizers: [],
            enable: function() {
                return enabled;
            }
        });

        // 1. Disabled touch event marks shared wasDisabled = true
        utils.dispatchRawTouchEvent(el, 'start', 10, 10);
        assert.strictEqual(manager.input.mouse.pressed, false, 'mouse is not pressed initially');

        // 2. Re-enable and start a mouse drag (only mouse.domHandler sees enabled === true)
        enabled = true;
        var downEv = document.createEvent('MouseEvents');
        downEv.initMouseEvent('mousedown', true, true, window, 1, 10, 10, 10, 10, false, false, false, false, 0, null);
        el.dispatchEvent(downEv);
        assert.strictEqual(manager.input.mouse.pressed, true, 'mouse drag started after re-enabling');

        // 3. Disable again and send a touch event: must stop(true) and reset mouse.pressed
        enabled = false;
        utils.dispatchRawTouchEvent(el, 'start', 20, 20);
        assert.strictEqual(manager.input.mouse.pressed, false, 'touch event after re-disabling resets active mouse drag via shared wasDisabled');
        assert.strictEqual(manager.session.stopped, $H.FORCED_STOP, 'manager.stop(true) called when re-disabled via touch');
    });

    QUnit.test('deduplicates multi-touch liftoffs after primaryTouch changes and blocks mouse events while touching', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.TouchMouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        });

        try {
            // 1. Multi-touch: finger 1 starts, finger 2 starts (overwriting primaryTouch), finger 1 moves & lifts
            var f1Start = {identifier: 1, clientX: 50, clientY: 50, target: el};
            var f2Start = {identifier: 2, clientX: 200, clientY: 200, target: el};
            var f1Lift = {identifier: 1, clientX: 120, clientY: 50, target: el};

            input.handler(manager, $H.INPUT_START, {
                pointerType: $H.INPUT_TYPE_TOUCH,
                pointers: [f1Start],
                changedPointers: [f1Start],
                srcEvent: {}
            });
            input.handler(manager, $H.INPUT_START, {
                pointerType: $H.INPUT_TYPE_TOUCH,
                pointers: [f1Start, f2Start],
                changedPointers: [f2Start],
                srcEvent: {}
            });
            input.handler(manager, $H.INPUT_END, {
                pointerType: $H.INPUT_TYPE_TOUCH,
                pointers: [f1Lift, f2Start],
                changedPointers: [f1Lift],
                srcEvent: {}
            });
            input.handler(manager, $H.INPUT_END, {
                pointerType: $H.INPUT_TYPE_TOUCH,
                pointers: [f2Start],
                changedPointers: [f2Start],
                srcEvent: {}
            });

            var touchCallCount = calls.length;
            // Synthetic mouse event near finger 1's moved liftoff position (120, 50) must be suppressed
            input.handler(manager, $H.INPUT_START, {
                pointerType: $H.INPUT_TYPE_MOUSE,
                pointers: [{clientX: 120, clientY: 50}],
                changedPointers: [{clientX: 120, clientY: 50}],
                srcEvent: {clientX: 120, clientY: 50}
            });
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
        } finally {
            input.destroy();
        }
    });

    QUnit.test('resets _touchActive when syncTouchListeners rebinds child TouchInput mid-touch', function(assert) {
        var events = [];
        // Use document (no .style) so touchAction uses JS fallback and flips passive-ness between 'auto' and 'none'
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
        assert.strictEqual(manager.input._touchActive, true, '_touchActive is true during active touch');

        // Flip passive-ness mid-touch ('auto' passive:true -> 'none' passive:false)
        manager.set({touchAction: 'none'});
        assert.strictEqual(manager.input._touchActive, false, 'syncTouchListeners resets parent TouchMouseInput._touchActive');

        // Ending the now-untracked touch and clicking with a distant mouse must still work
        manager.input.touch.handler({type: 'touchend', touches: [], changedTouches: [t], target: el});
        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 300, clientY: 300, target: el});
        manager.input.mouse.handler({type: 'mouseup', button: 0, buttons: 0, which: 1, clientX: 300, clientY: 300, target: el});
        assert.deepEqual(events, ['mouse'], 'subsequent mouse input is not permanently blocked after passive flip mid-touch');
    });
})();
