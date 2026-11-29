(function() {
    var el, manager;

    QUnit.module('Input: PointerEventInput', {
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

    QUnit.test('handles lifecycle, multi-pointer, cancel, IE10 enums, secondary buttons, and prototype keys', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.PointerEventInput(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                pointerType: data.pointerType,
                pointerCount: data.pointers.length,
                changedId: data.changedPointers[0].pointerId
            });
        });

        try {
            // Hover pointermove and right-button mouse pointerdown are ignored
            input.handler({type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 10, clientY: 10});
            input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'mouse', button: 2, clientX: 10, clientY: 10});
            assert.equal(calls.length, 0, 'hover pointermove and non-left mouse pointerdown ignored');

            // Mouse left-button lifecycle + secondary button on tracked pointerId ignored
            input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: 10, clientY: 10});
            input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'mouse', button: 2, buttons: 3, clientX: 10, clientY: 10});
            assert.equal(calls.length, 1, 'secondary-button pointerdown on already-tracked pointerId does not emit bogus INPUT_START');

            input.handler({type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 25, clientY: 25});
            input.handler({type: 'pointerup', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 25, clientY: 25});
            assert.equal(calls.length, 3, 'mouse pointerdown/move/up dispatched');
            assert.equal(calls[0].type, $H.INPUT_START, 'pointerdown maps to INPUT_START');
            assert.equal(calls[1].type, $H.INPUT_MOVE, 'pointermove maps to INPUT_MOVE');
            assert.equal(calls[2].type, $H.INPUT_END, 'pointerup maps to INPUT_END');
            assert.equal(input.store.length, 0, 'pointer removed from store after pointerup');

            // Multi-touch + IE10 MS-prefixed events and numeric pointerType enums
            calls = [];
            input.handler({type: 'MSPointerDown', pointerId: 10, pointerType: 2, button: -1, clientX: 10, clientY: 10});
            input.handler({type: 'MSPointerDown', pointerId: 11, pointerType: 3, button: 0, clientX: 50, clientY: 50});
            assert.equal(input.store.length, 2, 'both pointers tracked in store');
            assert.equal(calls[0].pointerType, $H.INPUT_TYPE_TOUCH, 'IE10 enum 2 normalized to touch');
            assert.equal(calls[1].pointerType, $H.INPUT_TYPE_PEN, 'IE10 enum 3 normalized to pen');

            // Cancel first pointer via MSPointerCancel, second via standard pointercancel
            input.handler({type: 'MSPointerCancel', pointerId: 10, pointerType: 2, clientX: 10, clientY: 10});
            assert.equal(calls[2].type, $H.INPUT_CANCEL, 'MSPointerCancel maps to INPUT_CANCEL');
            assert.equal(input.store.length, 1, 'cancelled pointer removed from store');

            input.handler({type: 'pointercancel', pointerId: 11, pointerType: 3, clientX: 50, clientY: 50});
            assert.equal(calls[3].type, $H.INPUT_CANCEL, 'pointercancel maps to INPUT_CANCEL');
            assert.equal(input.store.length, 0, 'store empty after all pointers removed');

            // Unknown pointerup and prototype property names are ignored
            calls = [];
            input.handler({type: 'pointerup', pointerId: 99, pointerType: 'touch', clientX: 0, clientY: 0});
            input.handler({type: 'toString', pointerId: 2, pointerType: 'toString', button: 0, clientX: 10, clientY: 10});
            assert.equal(calls.length, 0, 'untracked pointerup and prototype method name ev.type ignored');
            assert.strictEqual($H.normalizePointerType('toString'), 'toString', 'normalizePointerType does not match Object.prototype.toString');
        } finally {
            input.destroy();
        }
    });

    QUnit.test('ends stuck mouse, hovering pen, and chorded mouse on lost primary button, and clears store on destroy', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.PointerEventInput(manager, function(mgr, type) {
            calls.push(type);
        });

        try {
            // 1. Mouse released outside window/iframe -> subsequent pointermove arrives with buttons === 0
            input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: 10, clientY: 10});
            input.handler({type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: 25, clientY: 10});
            input.handler({type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, clientX: 40, clientY: 10});
            input.handler({type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, clientX: 60, clientY: 10});
            assert.deepEqual(calls, [$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END], 'mouse pointermove with buttons === 0 converts to INPUT_END');
            assert.equal(input.store.length, 0, 'stuck mouse pointer removed from store');

            // 2. Hovering stylus (pen) with buttons === 0 ends active pointer
            calls = [];
            input.handler({type: 'pointerdown', pointerId: 2, pointerType: 'pen', button: 0, buttons: 1, clientX: 10, clientY: 10});
            input.handler({type: 'pointermove', pointerId: 2, pointerType: 'pen', button: 0, buttons: 1, clientX: 25, clientY: 10});
            input.handler({type: 'pointermove', pointerId: 2, pointerType: 'pen', button: 0, buttons: 0, clientX: 40, clientY: 10});
            assert.deepEqual(calls, [$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END], 'hovering pen with buttons === 0 converts to INPUT_END');
            assert.equal(input.store.length, 0, 'hovering pen removed from store');

            // 3. Chorded mouse buttons: left down (1) -> right also down (3) -> left released while right held (2)
            calls = [];
            input.handler({type: 'pointerdown', pointerId: 3, pointerType: 'mouse', button: 0, buttons: 1, clientX: 10, clientY: 10});
            input.handler({type: 'pointermove', pointerId: 3, pointerType: 'mouse', button: 0, buttons: 3, clientX: 25, clientY: 10});
            input.handler({type: 'pointermove', pointerId: 3, pointerType: 'mouse', button: 0, buttons: 2, clientX: 40, clientY: 10});
            assert.deepEqual(calls, [$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END], 'mouse releasing primary button while right held converts to INPUT_END');
            assert.equal(input.store.length, 0, 'chorded mouse removed from store when primary button released');

            // 4. destroy() clears active pointers from store
            input.handler({type: 'pointerdown', pointerId: 4, pointerType: 'touch', button: 0, clientX: 15, clientY: 15});
            assert.equal(input.store.length, 1, 'touch pointer stored while active');
            input.destroy();
            assert.equal(input.store.length, 0, 'destroy() clears pointer store');
        } finally {
            input.destroy();
        }
    });

    QUnit.test('snapshots pointers and cleans store even when a listener throws', function(assert) {
        assert.expect(4);

        manager = new Hammer(el, {inputClass: Hammer.PointerEventInput});
        var capturedPointers = null;
        var shouldThrow = false;
        var tapCount = 0;

        manager.on('tap', function(ev) {
            capturedPointers = ev.pointers;
            tapCount++;
            if (shouldThrow) {
                throw new Error('listener failure');
            }
        });

        function createPointerEvent(type, id) {
            var ev = document.createEvent('Event');
            ev.initEvent(type, true, true);
            ev.clientX = 50;
            ev.clientY = 50;
            ev.pointerId = id;
            ev.pointerType = 'mouse';
            ev.button = 0;
            return ev;
        }

        manager.input.handler(createPointerEvent('pointerdown', 1));
        manager.input.handler(createPointerEvent('pointerup', 1));
        assert.equal(capturedPointers && capturedPointers.length, 1, 'ev.pointers snapshot is not mutated after pointerup');

        shouldThrow = true;
        var caught = false;
        manager.input.handler(createPointerEvent('pointerdown', 2));
        try {
            manager.input.handler(createPointerEvent('pointerup', 2));
        } catch (err) {
            caught = true;
        }
        assert.ok(caught, 'listener error propagated synchronously');
        assert.equal(manager.input.store.length, 0, 'store is cleaned up even when a listener throws');

        shouldThrow = false;
        manager.input.handler(createPointerEvent('pointerdown', 3));
        manager.input.handler(createPointerEvent('pointerup', 3));
        assert.equal(tapCount, 3, 'subsequent gestures still recognize after listener throw');
    });

    QUnit.test('prunes leaked pointers on primary pointerdown and cancels on blur', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {
            recognizers: [],
            pointerTypes: ['touch', 'pen']
        });
        var input = new $H.PointerEventInput(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                pointerType: data.pointerType,
                pointersLen: data.pointers.length,
                changedLen: data.changedPointers.length,
                x: data.pointers[0].clientX
            });
        });

        try {
            input.handler({type: 'pointerdown', pointerId: 10, pointerType: 'touch', isPrimary: true, button: 0, clientX: 10, clientY: 10});
            input.handler({type: 'pointerdown', pointerId: 11, pointerType: 'touch', isPrimary: false, button: 0, clientX: 30, clientY: 30});
            input.handler({type: 'pointerup', pointerId: 10, pointerType: 'touch', isPrimary: true, button: 0, clientX: 10, clientY: 10});
            input.handler({type: 'pointerdown', pointerId: 20, pointerType: 'pen', isPrimary: true, button: 0, clientX: 50, clientY: 50});
            assert.equal(input.store.length, 2, 'leaked touch 11 and active pen 20 are in store');

            // New primary touchstart evicts leaked touch 11 without touching pen 20
            calls = [];
            input.handler({type: 'pointerdown', pointerId: 12, pointerType: 'touch', isPrimary: true, button: 0, clientX: 70, clientY: 70});
            assert.equal(input.store.length, 2, 'leaked touch evicted, active pen preserved, new touch stored');
            assert.equal(input.store[0].pointerId, 20, 'pen pointer remains in store');
            assert.equal(input.store[1].pointerId, 12, 'new primary touch stored');

            // Non-primary secondary touch does not evict existing touch
            input.handler({type: 'pointerdown', pointerId: 13, pointerType: 'touch', isPrimary: false, button: 0, clientX: 90, clientY: 90});
            assert.equal(input.store.length, 3, 'secondary touch appends normally');

            // Window blur cancels all active pointers even when pointerTypes is restricted
            calls = [];
            input.handler({type: 'blur'});
            assert.equal(input.store.length, 0, 'blur clears pointer store');
            assert.equal(calls.length, 1, 'blur emits one INPUT_CANCEL');
            assert.equal(calls[0].type, $H.INPUT_CANCEL, 'blur maps to INPUT_CANCEL');
            assert.equal(calls[0].pointersLen, 3, 'all cancelled pointers passed in pointers');
            assert.equal(calls[0].changedLen, 3, 'changedPointers matches pointers so isFinal is true');
            assert.equal(calls[0].x, 50, 'stored pointer coordinates preserved for cancel event');

            // Subsequent blur with empty store is a no-op
            calls = [];
            input.handler({type: 'blur'});
            assert.equal(calls.length, 0, 'blur ignored when no pointers are active');
        } finally {
            input.destroy();
        }
    });

    QUnit.test('blur cancels active Pan and pending Press without NaN coordinates', function(assert) {
        var done = assert.async();
        var events = [];
        var pressCount = 0;
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [
                [Hammer.Pan, {threshold: 5}],
                [Hammer.Press, {time: 30}]
            ]
        });
        manager.on('panstart pancancel', function(ev) {
            events.push({type: ev.type, isFinal: ev.isFinal, x: ev.center.x, y: ev.center.y});
        });
        manager.on('press', function() {
            pressCount++;
        });

        manager.input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 10, clientY: 20, target: el});
        manager.input.handler({type: 'pointermove', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 30, clientY: 20, target: el});
        manager.input.handler({type: 'blur', target: window});

        assert.equal(events.length, 2, 'panstart and pancancel fired');
        assert.equal(events[0].type, 'panstart', 'pan started');
        assert.equal(events[1].type, 'pancancel', 'blur emitted pancancel');
        assert.equal(events[1].isFinal, true, 'blur cancel marks session as isFinal');
        assert.equal(events[1].x, 30, 'cancel center.x stays finite from last pointer');
        assert.equal(events[1].y, 20, 'cancel center.y stays finite from last pointer');

        manager.input.handler({type: 'pointerdown', pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0, clientX: 10, clientY: 20, target: el});
        manager.input.handler({type: 'blur', target: window});

        setTimeout(function() {
            assert.equal(pressCount, 0, 'blur cancelled pending press timer');
            done();
        }, 60);
    });

    QUnit.test('fresh primary pointerdown resets active Pan state after a leaked pointer', function(assert) {
        var events = [];
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [
                [Hammer.Pan, {threshold: 5}],
                [Hammer.Tap]
            ]
        });
        manager.on('panstart panmove panend tap', function(ev) {
            events.push(ev.type);
        });

        manager.input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 10, clientY: 10, target: el});
        manager.input.handler({type: 'pointermove', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 40, clientY: 10, target: el});
        assert.deepEqual(events, ['panstart'], 'pan started on first pointer');

        events = [];
        manager.input.handler({type: 'pointerdown', pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0, clientX: 10, clientY: 10, target: el});
        manager.input.handler({type: 'pointerup', pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0, clientX: 10, clientY: 10, target: el});
        assert.deepEqual(events, ['tap'], 'subsequent tap succeeds without bogus panmove');
    });

    QUnit.test('binds to options.inputTarget and rebinds on Manager.set({inputTarget})', function(assert) {
        var targetA = utils.createHitArea();
        var targetB = utils.createHitArea();
        var tapCount = 0;

        manager = new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            inputTarget: targetA,
            recognizers: [[Hammer.Tap]]
        });
        manager.on('tap', function() {
            tapCount++;
        });

        function dispatchPointerTap(target, id) {
            target.dispatchEvent(utils.createPointerEvent('start', 40, 40, id));
            target.dispatchEvent(utils.createPointerEvent('end', 40, 40, id));
        }

        dispatchPointerTap(el, 1);
        assert.equal(tapCount, 0, 'manager.element does not trigger when inputTarget is targetA');

        dispatchPointerTap(targetA, 2);
        assert.equal(tapCount, 1, 'initial options.inputTarget receives pointerdown and recognizes tap');

        manager.set({inputTarget: targetB});
        dispatchPointerTap(targetA, 3);
        assert.equal(tapCount, 1, 'previous inputTarget stops receiving pointerdown after set({inputTarget})');

        dispatchPointerTap(targetB, 4);
        assert.equal(tapCount, 2, 'new inputTarget receives pointerdown after set({inputTarget})');
    });

    QUnit.test('ignores unmapped event types while a pointer is active without corrupting store', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.PointerEventInput(manager, function(mgr, type, data) {
            calls.push({type: type, x: data.changedPointers[0].clientX});
        });

        try {
            input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 10, clientY: 20});
            calls = [];

            input.handler({type: 'pointerover', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 99, clientY: 99});
            input.handler({type: 'pointerdownms', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 95, clientY: 95});
            input.handler({type: 'toString', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 88, clientY: 88});
            input.handler({type: '', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 77, clientY: 77});
            input.handler({pointerId: 1, pointerType: 'mouse', button: 0, clientX: 66, clientY: 66});

            assert.equal(calls.length, 0, 'unmapped and missing event types do not invoke callback while pointer is active');
            assert.equal(input.store.length, 1, 'active pointer remains in store');
            assert.equal(input.store[0].clientX, 10, 'stored pointer event is not overwritten by unmapped event');

            input.handler({type: 'pointerup', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 10, clientY: 20});
            assert.equal(calls.length, 1, 'subsequent pointerup still dispatches cleanly');
            assert.equal(calls[0].type, $H.INPUT_END, 'pointerup maps to INPUT_END');
        } finally {
            input.destroy();
        }
    });
})();
