(function() {
    var el, manager, input;

    function pe(type, id, x, y, extra) {
        var ev = {
            type: type,
            pointerId: id,
            pointerType: 'touch',
            button: 0,
            buttons: (type === 'pointerup' || type === 'pointercancel') ? 0 : 1,
            clientX: x,
            clientY: y
        };
        if (extra) {
            Object.assign(ev, extra);
        }
        return ev;
    }

    QUnit.module('Input: Pointer Events', {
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

    QUnit.test('handles lifecycle, multi-pointer, cancel, secondary buttons, and unmapped events', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new Hammer.Input(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                pointerType: data.pointerType,
                pointerCount: data.pointers.length,
                changedId: data.changedPointers[0].pointerId
            });
        });

        // Hover pointermove and right-button mouse pointerdown are ignored
        input.handler(pe('pointermove', 1, 10, 10, {pointerType: 'mouse', buttons: 0}));
        input.handler(pe('pointerdown', 1, 10, 10, {pointerType: 'mouse', button: 2, buttons: 2}));
        assert.equal(calls.length, 0, 'hover pointermove and non-left mouse pointerdown ignored');

        // Mouse left-button lifecycle + secondary button & unmapped event types on active pointerId ignored
        input.handler(pe('pointerdown', 1, 10, 20, {pointerType: 'mouse', buttons: 1}));
        input.handler(pe('pointerdown', 1, 10, 20, {pointerType: 'mouse', button: 2, buttons: 3}));
        assert.equal(calls.length, 1, 'secondary-button pointerdown on already-tracked pointerId does not emit bogus INPUT_START');

        input.handler(pe('pointerover', 1, 99, 99, {pointerType: 'mouse'}));
        input.handler(pe('pointerdownms', 1, 95, 95, {pointerType: 'mouse'}));
        input.handler(pe('toString', 1, 88, 88, {pointerType: 'mouse'}));
        input.handler(pe('', 1, 77, 77, {pointerType: 'mouse'}));
        input.handler({pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: 66, clientY: 66});
        assert.equal(calls.length, 1, 'unmapped and missing event types do not invoke callback while pointer is active');
        assert.equal(input.store.length, 1, 'active pointer remains in store');
        assert.equal(input.store[0].clientX, 10, 'stored pointer event is not overwritten by unmapped event');

        input.handler(pe('pointermove', 1, 25, 25, {pointerType: 'mouse'}));
        input.handler(pe('pointerup', 1, 25, 25, {pointerType: 'mouse'}));
        assert.deepEqual(
            calls.map(function(c) { return c.type; }),
            [$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END],
            'mouse pointerdown/move/up dispatched cleanly'
        );
        assert.equal(input.store.length, 0, 'pointer removed from store after pointerup');

        // Multi-pointer touch + pen lifecycle and standard pointercancel
        calls = [];
        input.handler(pe('pointerdown', 10, 10, 10, {pointerType: 'touch', button: -1}));
        input.handler(pe('pointerdown', 11, 50, 50, {pointerType: 'pen'}));
        assert.equal(input.store.length, 2, 'both pointers tracked in store');
        assert.equal(calls[0].pointerType, $H.INPUT_TYPE_TOUCH, 'touch pointerType preserved');
        assert.equal(calls[1].pointerType, $H.INPUT_TYPE_PEN, 'pen pointerType preserved');

        input.handler(pe('pointercancel', 10, 10, 10, {pointerType: 'touch'}));
        assert.equal(calls[2].type, $H.INPUT_CANCEL, 'pointercancel maps to INPUT_CANCEL');
        assert.equal(input.store.length, 1, 'cancelled pointer removed from store');

        input.handler(pe('pointercancel', 11, 50, 50, {pointerType: 'pen'}));
        assert.equal(calls[3].type, $H.INPUT_CANCEL, 'second pointercancel maps to INPUT_CANCEL');
        assert.equal(input.store.length, 0, 'store empty after all pointers removed');

        // Unknown pointerup and legacy MS-prefixed events are ignored
        calls = [];
        input.handler(pe('pointerup', 99, 0, 0));
        input.handler(pe('MSPointerDown', 12, 10, 10, {pointerType: 'touch'}));
        assert.equal(calls.length, 0, 'untracked pointerup and legacy MSPointerDown ignored');
    });

    QUnit.test('ends stuck mouse, hovering pen, and chorded mouse on lost primary button, and clears store on destroy', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new Hammer.Input(manager, function(mgr, type) {
            calls.push(type);
        });

        // 1. Mouse released outside window/iframe -> subsequent pointermove arrives with buttons === 0
        input.handler(pe('pointerdown', 1, 10, 10, {pointerType: 'mouse', buttons: 1}));
        input.handler(pe('pointermove', 1, 25, 10, {pointerType: 'mouse', buttons: 1}));
        input.handler(pe('pointermove', 1, 40, 10, {pointerType: 'mouse', buttons: 0}));
        input.handler(pe('pointermove', 1, 60, 10, {pointerType: 'mouse', buttons: 0}));
        assert.deepEqual(calls, [$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END], 'mouse pointermove with buttons === 0 converts to INPUT_END');
        assert.equal(input.store.length, 0, 'stuck mouse pointer removed from store');

        // 2. Hovering stylus (pen) with buttons === 0 ends active pointer
        calls = [];
        input.handler(pe('pointerdown', 2, 10, 10, {pointerType: 'pen', buttons: 1}));
        input.handler(pe('pointermove', 2, 25, 10, {pointerType: 'pen', buttons: 1}));
        input.handler(pe('pointermove', 2, 40, 10, {pointerType: 'pen', buttons: 0}));
        assert.deepEqual(calls, [$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END], 'hovering pen with buttons === 0 converts to INPUT_END');
        assert.equal(input.store.length, 0, 'hovering pen removed from store');

        // 3. Chorded mouse buttons: left down (1) -> right also down (3) -> left released while right held (2)
        calls = [];
        input.handler(pe('pointerdown', 3, 10, 10, {pointerType: 'mouse', buttons: 1}));
        input.handler(pe('pointermove', 3, 25, 10, {pointerType: 'mouse', buttons: 3}));
        input.handler(pe('pointermove', 3, 40, 10, {pointerType: 'mouse', buttons: 2}));
        assert.deepEqual(calls, [$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END], 'mouse releasing primary button while right held converts to INPUT_END');
        assert.equal(input.store.length, 0, 'chorded mouse removed from store when primary button released');

        // 3b. Chorded pen buttons: tip down (1) -> barrel also held (3) -> tip lifts while barrel still held (2)
        calls = [];
        input.handler(pe('pointerdown', 30, 10, 10, {pointerType: 'pen', buttons: 1}));
        input.handler(pe('pointermove', 30, 20, 10, {pointerType: 'pen', buttons: 3}));
        input.handler(pe('pointermove', 30, 30, 10, {pointerType: 'pen', buttons: 2}));
        assert.deepEqual(calls, [$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END], 'pen lifting tip while barrel button remains pressed converts to INPUT_END');
        assert.equal(input.store.length, 0, 'chorded pen removed from store when tip contact bit clears');

        // 4. destroy() clears active pointers from store
        input.handler(pe('pointerdown', 4, 15, 15));
        assert.equal(input.store.length, 1, 'touch pointer stored while active');
        input.destroy();
        assert.equal(input.store.length, 0, 'destroy() clears pointer store');
    });

    QUnit.test('snapshots pointers and cleans store even when a listener throws', function(assert) {
        assert.expect(4);

        manager = new Hammer(el);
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

        function mousePtr(name, id) {
            return utils.createPointerEvent(name, 50, 50, id, {pointerType: 'mouse'});
        }

        manager.input.handler(mousePtr('start', 1));
        manager.input.handler(mousePtr('end', 1));
        assert.equal(capturedPointers && capturedPointers.length, 1, 'ev.pointers snapshot is not mutated after pointerup');

        shouldThrow = true;
        var caught = false;
        manager.input.handler(mousePtr('start', 2));
        try {
            manager.input.handler(mousePtr('end', 2));
        } catch (err) {
            caught = true;
        }
        assert.ok(caught, 'listener error propagated synchronously');
        assert.equal(manager.input.store.length, 0, 'store is cleaned up even when a listener throws');

        shouldThrow = false;
        manager.input.handler(mousePtr('start', 3));
        manager.input.handler(mousePtr('end', 3));
        assert.equal(tapCount, 3, 'subsequent gestures still recognize after listener throw');
    });

    QUnit.test('prunes leaked pointers on primary pointerdown and cancels on blur', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {
            recognizers: [],
            pointerTypes: ['touch', 'pen']
        });
        input = new Hammer.Input(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                pointerType: data.pointerType,
                pointersLen: data.pointers.length,
                changedLen: data.changedPointers.length,
                x: data.pointers[0].clientX
            });
        });

        input.handler(pe('pointerdown', 10, 10, 10, {isPrimary: true}));
        input.handler(pe('pointerdown', 11, 30, 30, {isPrimary: false}));
        input.handler(pe('pointerup', 10, 10, 10, {isPrimary: true}));
        input.handler(pe('pointerdown', 20, 50, 50, {pointerType: 'pen', isPrimary: true}));
        assert.equal(input.store.length, 2, 'leaked touch 11 and active pen 20 are in store');

        // New primary touchstart evicts leaked touch 11 without touching pen 20
        calls = [];
        input.handler(pe('pointerdown', 12, 70, 70, {isPrimary: true}));
        assert.equal(input.store.length, 2, 'leaked touch evicted, active pen preserved, new touch stored');
        assert.equal(input.store[0].pointerId, 20, 'pen pointer remains in store');
        assert.equal(input.store[1].pointerId, 12, 'new primary touch stored');

        // Non-primary secondary touch does not evict existing touch
        input.handler(pe('pointerdown', 13, 90, 90, {isPrimary: false}));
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
    });

    QUnit.test('blur cancels active Pan and pending Press without NaN coordinates, and fresh primary pointerdown resets leaked Pan', function(assert) {
        var done = assert.async();
        var events = [];
        var pressCount = 0;
        manager = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {threshold: 5}],
                [Hammer.Press, {time: 30}],
                [Hammer.Tap]
            ]
        });
        manager.on('panstart panmove panend pancancel tap', function(ev) {
            events.push({type: ev.type, isFinal: ev.isFinal, x: ev.center.x, y: ev.center.y});
        });
        manager.on('press', function() {
            pressCount++;
        });

        // 1. Fresh primary pointerdown resets active Pan state after a leaked pointer
        manager.input.handler(pe('pointerdown', 10, 10, 10, {isPrimary: true, target: el}));
        manager.input.handler(pe('pointermove', 10, 40, 10, {isPrimary: true, target: el}));
        assert.deepEqual(events.map(function(e) { return e.type; }), ['panstart'], 'pan started on first pointer');

        events = [];
        manager.input.handler(pe('pointerdown', 11, 10, 10, {isPrimary: true, target: el}));
        manager.input.handler(pe('pointerup', 11, 10, 10, {isPrimary: true, target: el}));
        assert.deepEqual(events.map(function(e) { return e.type; }), ['tap'], 'subsequent tap succeeds without bogus panmove');

        // 2. Blur cancels active Pan without NaN coordinates
        events = [];
        manager.input.handler(pe('pointerdown', 1, 10, 20, {isPrimary: true, target: el}));
        manager.input.handler(pe('pointermove', 1, 30, 20, {isPrimary: true, target: el}));
        manager.input.handler({type: 'blur', target: window});

        assert.equal(events.length, 2, 'panstart and pancancel fired');
        assert.equal(events[0].type, 'panstart', 'pan started');
        assert.equal(events[1].type, 'pancancel', 'blur emitted pancancel');
        assert.equal(events[1].isFinal, true, 'blur cancel marks session as isFinal');
        assert.equal(events[1].x, 30, 'cancel center.x stays finite from last pointer');
        assert.equal(events[1].y, 20, 'cancel center.y stays finite from last pointer');

        // 3. Blur cancels pending Press timer
        manager.input.handler(pe('pointerdown', 2, 10, 20, {isPrimary: true, target: el}));
        manager.input.handler({type: 'blur', target: window});

        setTimeout(function() {
            assert.equal(pressCount, 0, 'blur cancelled pending press timer');
            done();
        }, 60);
    });
})();
