(function() {
    var el, manager, input;

    QUnit.module('Input: SingleTouchInput', {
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

    QUnit.test('handles lifecycle, multi-touch ordering/end, and cancel', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.SingleTouchInput(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                pointersLen: data.pointers.length,
                ids: data.pointers.map(function(p) { return p.identifier; }),
                pointerType: data.pointerType
            });
        });

        var t1 = {identifier: 1, clientX: 10, clientY: 10};
        var t2 = {identifier: 2, clientX: 40, clientY: 40};

        // Move before start ignored
        input.handler({type: 'touchmove', touches: [t1], changedTouches: [t1]});
        assert.equal(calls.length, 0, 'touchmove ignored before touchstart');

        // Start with finger 1, add finger 2, move, lift finger 2, lift finger 1
        input.handler({type: 'touchstart', currentTarget: el, touches: [t1], changedTouches: [t1]});
        assert.equal(input.started, true, 'started set to true on touchstart');

        input.handler({type: 'touchstart', currentTarget: el, touches: [t1, t2], changedTouches: [t2]});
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
        input.handler({type: 'touchstart', currentTarget: el, touches: [t1], changedTouches: [t1]});
        input.handler({type: 'touchcancel', touches: [], changedTouches: [t1]});
        assert.equal(input.started, false, 'started reset on touchcancel');
        assert.equal(calls[1].type, $H.INPUT_CANCEL, 'touchcancel dispatched as INPUT_CANCEL');

        // Sorts multi-touch pointers by identifier on start, move, and end to avoid 180deg end jump
        calls = [];
        var tHigh = {identifier: 10, clientX: 100, clientY: 50};
        var tLow = {identifier: 2, clientX: 20, clientY: 50};
        input.handler({type: 'touchstart', currentTarget: el, touches: [tHigh, tLow], changedTouches: [tHigh, tLow]});
        input.handler({type: 'touchmove', touches: [tHigh, tLow], changedTouches: [tHigh, tLow]});
        input.handler({type: 'touchend', touches: [tHigh], changedTouches: [tLow]});
        assert.deepEqual(
            calls.map(function(c) { return c.ids; }),
            [[2, 10], [2, 10], [2, 10]],
            'pointers stay sorted by identifier across start, move, and end'
        );
    });

    QUnit.test('deduplicates bubbled touchstart, isolates siblings, resists stop(true), and clears _lastEv on reset/non-start', function(assert) {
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
        assert.equal(inputCalls.length, 1, 'bubbled touchstart is still deduplicated after stop(true)');

        // 4. Non-start event clears _lastEv reference, and fresh unrelated touchstart heals stale started state
        var t = {identifier: 4, clientX: 20, clientY: 20};
        manager.input.handler({type: 'touchstart', currentTarget: el, touches: [t], changedTouches: [t]});
        assert.ok(manager.input._lastEv !== null, 'target touchstart records _lastEv for bubble dedupe');
        manager.input.handler({type: 'touchend', touches: [], changedTouches: [t]});
        assert.strictEqual(manager.input._lastEv, null, 'non-start event clears _lastEv reference');

        // Dropped touchend leaves started=true; fresh touchstart on sibling must reset started and stop abandoned session
        shouldStop = false;
        utils.dispatchRawTouchEvent(el, 'start', 20, 20, 5);
        assert.strictEqual(manager.input.started, true, 'target touchstart sets started = true');
        inputCalls = [];
        utils.dispatchRawTouchEvent(sibling, 'start', 80, 80, 6);
        assert.strictEqual(manager.input.started, false, 'fresh unrelated touchstart self-heals stale started = true');
        assert.strictEqual(manager.session.stopped, $H.FORCED_STOP, 'stale-session self-heal stops abandoned manager session');
        assert.equal(inputCalls.length, 0, 'unrelated touchstart after dropped touchend is not dispatched to target');

        // Legitimate 2nd finger touching sibling while 1st finger is held on el still continues multi-touch
        var held = {identifier: 7, clientX: 20, clientY: 20, target: el};
        var second = {identifier: 8, clientX: 90, clientY: 90, target: sibling};
        utils.dispatchRawTouchEvent(el, 'start', 20, 20, 7);
        inputCalls = [];
        manager.input.handler({type: 'touchstart', currentTarget: window, touches: [held, second], changedTouches: [second]});
        assert.strictEqual(manager.input.started, true, '2nd-finger touchstart outside target preserves active multi-touch');
        assert.equal(inputCalls.length, 1, '2nd-finger touchstart outside target dispatches INPUT_START');

        // Starting a fresh gesture on target while another finger rests outside target resets prior stopped session
        manager.input.handler({type: 'touchend', currentTarget: window, touches: [], changedTouches: [held, second]});
        manager.stop();
        var outerResting = {identifier: 9, clientX: 150, clientY: 150, target: sibling};
        var innerStart = {identifier: 10, clientX: 30, clientY: 30, target: el};
        var sawIsFirst = false;
        manager.on('hammer.input', function(ev) {
            if (ev.isFirst) {
                sawIsFirst = true;
            }
        });
        manager.input.handler({type: 'touchstart', currentTarget: el, touches: [outerResting, innerStart], changedTouches: [innerStart]});
        assert.strictEqual(sawIsFirst, true, 'starting on target while another finger rests outside sets isFirst = true');
        assert.strictEqual(manager.session.stopped, undefined, 'prior session.stopped is cleared for the new gesture');

        // Mid-gesture disable/re-enable leaves session.prevInput non-null while resetting started -> next start with resting outer finger still resets session
        manager.set({enable: false});
        manager.set({enable: true});
        sawIsFirst = false;
        manager.input.handler({type: 'touchstart', currentTarget: el, touches: [outerResting, innerStart], changedTouches: [innerStart]});
        assert.strictEqual(sawIsFirst, true, 'fresh start with resting outer finger after mid-gesture disable/re-enable sets isFirst = true');
        assert.strictEqual(manager.session.stopped, undefined, 'FORCED_STOP cleared on new gesture after mid-gesture disable/re-enable');
    });
})();
