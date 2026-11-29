(function() {
    var el, manager;

    QUnit.module('Input: MouseInput', {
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

    QUnit.test('handles left-button lifecycle, lost-button move, and standard buttons bitmask', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.MouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, data: data});
        });

        try {
            // Move before mousedown & right-click mousedown are ignored
            input.handler({type: 'mousemove', button: 0, which: 1, clientX: 10, clientY: 10});
            input.handler({type: 'mousedown', button: 2, which: 3, clientX: 10, clientY: 10});
            assert.equal(calls.length, 0, 'unpressed mousemove and non-left mousedown ignored');
            assert.equal(input.pressed, false, 'pressed remains false for non-left button');

            // Left-click start -> move -> end
            input.handler({type: 'mousedown', button: 0, which: 1, clientX: 10, clientY: 20});
            input.handler({type: 'mousemove', button: 0, which: 1, clientX: 30, clientY: 40});
            input.handler({type: 'mouseup', button: 0, which: 1, clientX: 30, clientY: 40});

            assert.equal(calls.length, 3, 'start, move, end dispatched');
            assert.equal(calls[0].type, $H.INPUT_START, 'first event is INPUT_START');
            assert.equal(calls[0].data.pointerType, $H.INPUT_TYPE_MOUSE, 'pointerType is mouse');
            assert.equal(calls[1].type, $H.INPUT_MOVE, 'second event is INPUT_MOVE');
            assert.equal(calls[2].type, $H.INPUT_END, 'third event is INPUT_END');
            assert.equal(input.pressed, false, 'pressed reset on mouseup');

            // Move with which !== 1 ends an active press (e.g. released outside window)
            calls = [];
            input.handler({type: 'mousedown', button: 0, which: 1, clientX: 10, clientY: 10});
            input.handler({type: 'mousemove', button: 0, which: 0, clientX: 20, clientY: 20});
            assert.equal(calls.length, 2, 'start and synthetic end dispatched');
            assert.equal(calls[1].type, $H.INPUT_END, 'mousemove with which !== 1 converted to INPUT_END');
            assert.equal(input.pressed, false, 'pressed reset when which !== 1');

            // Standard W3C MouseEvent buttons bitmask when legacy ev.which === 0
            calls = [];
            input.handler({type: 'mousedown', button: 0, buttons: 1, which: 0, clientX: 10, clientY: 10});
            input.handler({type: 'mousemove', button: 0, buttons: 1, which: 0, clientX: 25, clientY: 10});
            input.handler({type: 'mousemove', button: 0, buttons: 3, which: 0, clientX: 40, clientY: 10});
            input.handler({type: 'mousemove', button: 0, buttons: 0, which: 0, clientX: 50, clientY: 10});
            assert.deepEqual(
                calls.map(function(c) { return c.type; }),
                [$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_MOVE, $H.INPUT_END],
                'mousemove with primary button bit in ev.buttons stays INPUT_MOVE and buttons === 0 ends gesture'
            );
            assert.equal(input.pressed, false, 'pressed reset once ev.buttons drops primary button');
        } finally {
            input.destroy();
        }
    });

    QUnit.test('ignores non-primary mousedown/mouseup during an active left-button drag', function(assert) {
        var panEvents = [];
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.MouseInput,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
        assert.ok(manager.input instanceof Hammer.MouseInput, 'Manager instantiates specified inputClass');
        manager.on('panstart panmove panend pancancel', function(ev) {
            panEvents.push(ev.type);
        });

        // Left button down + move -> panstart
        manager.input.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 10, clientY: 10, target: el, preventDefault: function() {}});
        manager.input.handler({type: 'mousemove', button: 0, buttons: 1, which: 1, clientX: 30, clientY: 10, target: el, preventDefault: function() {}});
        assert.deepEqual(panEvents, ['panstart'], 'left drag started pan');

        // Right-click down & up while left button remains held must not abort or release drag
        manager.input.handler({type: 'mousedown', button: 2, buttons: 3, which: 3, clientX: 30, clientY: 10, target: el, preventDefault: function() {}});
        manager.input.handler({type: 'mouseup', button: 2, buttons: 1, which: 3, clientX: 30, clientY: 10, target: el, preventDefault: function() {}});
        assert.equal(manager.input.pressed, true, 'pressed remains true after right-button release');

        // Left drag continues and finishes cleanly
        manager.input.handler({type: 'mousemove', button: 0, buttons: 1, which: 1, clientX: 50, clientY: 10, target: el, preventDefault: function() {}});
        manager.input.handler({type: 'mouseup', button: 0, buttons: 0, which: 1, clientX: 50, clientY: 10, target: el, preventDefault: function() {}});
        assert.deepEqual(panEvents, ['panstart', 'panmove', 'panend'], 'left drag completes with panmove and panend');
        assert.equal(manager.input.pressed, false, 'pressed clears on primary button release');
    });

    QUnit.test('cancels active press on blur and ignores blur while idle', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var mi = new $H.MouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, x: data.pointers[0].clientX});
        });

        try {
            mi.handler({type: 'blur'});
            assert.equal(calls.length, 0, 'blur ignored when mouse not pressed');

            mi.handler({type: 'mousedown', button: 0, which: 1, clientX: 15, clientY: 25});
            mi.handler({type: 'mousemove', button: 0, which: 1, clientX: 40, clientY: 25});
            mi.handler({type: 'blur'});
            assert.equal(mi.pressed, false, 'MouseInput.pressed reset on blur');
            assert.equal(mi.lastEv, null, 'MouseInput.lastEv cleared on blur');
            assert.equal(calls[2].type, $H.INPUT_CANCEL, 'MouseInput emits INPUT_CANCEL on blur');
            assert.equal(calls[2].x, 40, 'MouseInput cancel preserves last pointer coordinates');
        } finally {
            mi.destroy();
        }
    });

    QUnit.test('binds to options.inputTarget and rebinds on Manager.set({inputTarget})', function(assert) {
        var targetA = utils.createHitArea();
        var targetB = utils.createHitArea();
        var tapCount = 0;

        manager = new Hammer.Manager(el, {
            inputClass: Hammer.MouseInput,
            inputTarget: targetA,
            recognizers: [[Hammer.Tap]]
        });
        manager.on('tap', function() {
            tapCount++;
        });

        function dispatchMouseClick(target) {
            var down = document.createEvent('Event');
            down.initEvent('mousedown', true, true);
            down.button = 0;
            down.buttons = 1;
            down.which = 1;
            down.clientX = 40;
            down.clientY = 40;
            target.dispatchEvent(down);

            var up = document.createEvent('Event');
            up.initEvent('mouseup', true, true);
            up.button = 0;
            up.buttons = 0;
            up.which = 1;
            up.clientX = 40;
            up.clientY = 40;
            target.dispatchEvent(up);
        }

        dispatchMouseClick(el);
        assert.equal(tapCount, 0, 'manager.element does not trigger when inputTarget is targetA');

        dispatchMouseClick(targetA);
        assert.equal(tapCount, 1, 'initial options.inputTarget receives mousedown and recognizes tap');

        manager.set({inputTarget: targetB});
        dispatchMouseClick(targetA);
        assert.equal(tapCount, 1, 'previous inputTarget stops receiving mousedown after set({inputTarget})');

        dispatchMouseClick(targetB);
        assert.equal(tapCount, 2, 'new inputTarget receives mousedown after set({inputTarget})');
    });

    QUnit.test('ignores unmapped event types while mouse is pressed without corrupting lastEv', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.MouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, x: data.pointers[0].clientX});
        });

        try {
            input.handler({type: 'mousedown', button: 0, which: 1, clientX: 15, clientY: 25});
            calls = [];

            input.handler({type: 'mouseover', button: 0, which: 1, clientX: 99, clientY: 99});
            input.handler({type: 'toString', button: 0, which: 1, clientX: 88, clientY: 88});

            assert.equal(calls.length, 0, 'unmapped event types do not invoke callback while pressed');
            assert.equal(input.pressed, true, 'pressed state remains true');
            assert.equal(input.lastEv && input.lastEv.clientX, 15, 'lastEv is not overwritten by unmapped event');

            input.handler({type: 'mouseup', button: 0, which: 1, clientX: 15, clientY: 25});
            assert.equal(calls.length, 1, 'subsequent mouseup still dispatches cleanly');
            assert.equal(calls[0].type, $H.INPUT_END, 'mouseup maps to INPUT_END');
        } finally {
            input.destroy();
        }
    });

    QUnit.test('ends active drag when ev.buttons === 0 even if legacy ev.which === 1', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.MouseInput(manager, function(mgr, type) {
            calls.push(type);
        });

        try {
            input.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 10, clientY: 10});
            input.handler({type: 'mousemove', button: 0, buttons: 0, which: 1, clientX: 25, clientY: 10});

            assert.deepEqual(calls, [$H.INPUT_START, $H.INPUT_END], 'mousemove with buttons === 0 ends drag despite which === 1');
            assert.strictEqual(input.pressed, false, 'pressed resets to false');
        } finally {
            input.destroy();
        }
    });
})();
