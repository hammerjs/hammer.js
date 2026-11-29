(function() {
    var el, manager;

    QUnit.module('Input: SingleTouchInput', {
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

    QUnit.test('handles lifecycle, multi-touch end, cancel, and empty touch events', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.SingleTouchInput(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                pointersLen: data.pointers.length,
                changedLen: data.changedPointers.length,
                pointerType: data.pointerType
            });
        });

        try {
            var t1 = {identifier: 1, clientX: 10, clientY: 10};
            var t2 = {identifier: 2, clientX: 40, clientY: 40};

            // Move before start ignored
            input.handler({type: 'touchmove', touches: [t1], changedTouches: [t1]});
            assert.equal(calls.length, 0, 'touchmove ignored before touchstart');

            // Start with finger 1, add finger 2, move, lift finger 2, lift finger 1
            input.handler({type: 'touchstart', touches: [t1], changedTouches: [t1]});
            assert.equal(input.started, true, 'started set to true on touchstart');

            input.handler({type: 'touchstart', touches: [t1, t2], changedTouches: [t2]});
            input.handler({type: 'touchmove', touches: [t1, t2], changedTouches: [t1, t2]});
            input.handler({type: 'touchend', touches: [t1], changedTouches: [t2]});
            assert.equal(input.started, true, 'started remains true while another touch is still active');
            assert.equal(calls[3].pointersLen, 2, 'normalizeSingleTouches merges active and ended touches');

            input.handler({type: 'touchend', touches: [], changedTouches: [t1]});
            assert.equal(input.started, false, 'started reset when final touch ends');
            assert.equal(calls[4].type, $H.INPUT_END, 'final touchend dispatched as INPUT_END');
            assert.equal(calls[4].pointerType, $H.INPUT_TYPE_TOUCH, 'pointerType is touch');

            // Cancel resets started
            calls = [];
            input.handler({type: 'touchstart', touches: [t1], changedTouches: [t1]});
            input.handler({type: 'touchcancel', touches: [], changedTouches: [t1]});
            assert.equal(input.started, false, 'started reset on touchcancel');
            assert.equal(calls[1].type, $H.INPUT_CANCEL, 'touchcancel dispatched as INPUT_CANCEL');

            // Empty touchend/touchcancel reset started without emitting empty pointers
            calls = [];
            input.handler({type: 'touchstart', touches: [t1], changedTouches: [t1]});
            input.handler({type: 'touchend', touches: [], changedTouches: []});
            assert.equal(calls.length, 1, 'empty touchend is not forwarded to callback');
            assert.equal(input.started, false, 'empty touchend still resets started to false');

            input.handler({type: 'touchstart', touches: [t1], changedTouches: [t1]});
            input.handler({type: 'touchcancel', touches: [], changedTouches: []});
            assert.equal(calls.length, 2, 'empty touchcancel is not forwarded to callback');
            assert.equal(input.started, false, 'empty touchcancel still resets started to false');
        } finally {
            input.destroy();
        }
    });

    QUnit.test('deduplicates bubbled touchstart, isolates siblings, resists stop(true), and ignores empty touchstart', function(assert) {
        var sibling = utils.createHitArea();
        var inputCalls = [];
        var pressCount = 0;
        var shouldStop = false;

        manager = new Hammer.Manager(el, {
            inputClass: Hammer.SingleTouchInput,
            recognizers: [[Hammer.Press, {time: 0}]]
        });
        manager.on('hammer.input', function(ev) {
            inputCalls.push(ev.eventType);
            if (shouldStop && ev.eventType === Hammer.INPUT_START) {
                manager.stop(true);
            }
        });
        manager.on('press', function() {
            pressCount++;
        });

        // 1. Touch on unrelated sibling element must not activate SingleTouchInput on el
        utils.dispatchRawTouchEvent(sibling, 'start', 20, 20, 1);
        assert.equal(manager.input.started, false, 'touchstart on sibling does not activate SingleTouchInput');
        assert.equal(inputCalls.length, 0, 'touchstart on sibling does not emit hammer.input on el');

        // 2. Real bubbling touchstart only dispatches hammer.input and Press({time: 0}) once
        utils.dispatchRawTouchEvent(el, 'start', 30, 30, 2);
        assert.equal(inputCalls.length, 1, 'bubbled touchstart only dispatches hammer.input once');
        assert.equal(pressCount, 1, 'Press({time: 0}) only emits press once on a single touchstart');

        // 3. Calling manager.stop(true) inside touchstart does not cause window bubble to re-dispatch
        inputCalls = [];
        shouldStop = true;
        utils.dispatchRawTouchEvent(el, 'start', 20, 20, 3);
        assert.equal(inputCalls.length, 1, 'bubbled touchstart is still deduplicated after stop(true) calls reset()');

        // 4. Empty touchstart does not set started = true; unknown event ignored; non-start clears _lastEv
        manager.input.reset();
        manager.input.handler({type: 'touchstart', touches: [], changedTouches: []});
        assert.equal(manager.input.started, false, 'empty touchstart does not set started = true');
        manager.input.handler({type: 'unknownEvent', touches: [], changedTouches: []});
        assert.equal(manager.input.started, false, 'unknown event type is safely ignored');
        manager.input.handler({type: 'touchend', touches: [], changedTouches: []});
        assert.strictEqual(manager.input._lastEv, null, 'non-start event clears _lastEv reference');
    });

    QUnit.test('sorts multi-touch pointers by identifier on start and move to avoid 180deg end jump', function(assert) {
        var pointerOrders = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.SingleTouchInput(manager, function(mgr, type, data) {
            pointerOrders.push(data.pointers.map(function(p) { return p.identifier; }));
        });

        try {
            var tHigh = {identifier: 10, clientX: 100, clientY: 50};
            var tLow = {identifier: 2, clientX: 20, clientY: 50};

            input.handler({type: 'touchstart', touches: [tHigh, tLow], changedTouches: [tHigh, tLow]});
            input.handler({type: 'touchmove', touches: [tHigh, tLow], changedTouches: [tHigh, tLow]});
            input.handler({type: 'touchend', touches: [tHigh], changedTouches: [tLow]});

            assert.deepEqual(pointerOrders, [[2, 10], [2, 10], [2, 10]], 'pointers stay sorted by identifier across start, move, and end');
        } finally {
            input.destroy();
        }
    });
})();
