(function() {
    var el, manager, input;

    function me(type, x, y, extra) {
        var ev = {type: type, button: 0, which: 1, clientX: x, clientY: y};
        if (extra) {
            for (var key in extra) {
                if (Object.prototype.hasOwnProperty.call(extra, key)) {
                    ev[key] = extra[key];
                }
            }
        }
        return ev;
    }

    QUnit.module('Input: MouseInput', {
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

    QUnit.test('handles lifecycle, buttons bitmask, and lost-button move', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.MouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, data: data});
        });

        // Move before mousedown & right-click mousedown are ignored
        input.handler(me('mousemove', 10, 10));
        input.handler(me('mousedown', 10, 10, {button: 2, which: 3}));
        assert.equal(calls.length, 0, 'unpressed mousemove and non-left mousedown ignored');
        assert.equal(input.pressed, false, 'pressed remains false for non-left button');

        // Left-click start -> move -> end
        input.handler(me('mousedown', 10, 20));
        input.handler(me('mousemove', 30, 40));
        input.handler(me('mouseup', 30, 40));
        assert.deepEqual(
            calls.map(function(c) { return c.type; }),
            [$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END],
            'start, move, end dispatched'
        );
        assert.equal(calls[0].data.pointerType, $H.INPUT_TYPE_MOUSE, 'pointerType is mouse');
        assert.equal(input.pressed, false, 'pressed reset on mouseup');

        // Move with which !== 1 ends an active press (e.g. released outside window)
        calls = [];
        input.handler(me('mousedown', 10, 10));
        input.handler(me('mousemove', 20, 20, {which: 0}));
        assert.deepEqual(
            calls.map(function(c) { return c.type; }),
            [$H.INPUT_START, $H.INPUT_END],
            'mousemove with which !== 1 converted to INPUT_END'
        );
        assert.equal(input.pressed, false, 'pressed reset when which !== 1');

        // Standard W3C MouseEvent buttons bitmask when legacy ev.which === 0
        calls = [];
        input.handler(me('mousedown', 10, 10, {buttons: 1, which: 0}));
        input.handler(me('mousemove', 25, 10, {buttons: 1, which: 0}));
        input.handler(me('mousemove', 40, 10, {buttons: 3, which: 0}));
        input.handler(me('mousemove', 50, 10, {buttons: 0, which: 0}));
        assert.deepEqual(
            calls.map(function(c) { return c.type; }),
            [$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_MOVE, $H.INPUT_END],
            'mousemove with primary button bit stays INPUT_MOVE and buttons === 0 ends gesture'
        );
        assert.equal(input.pressed, false, 'pressed reset once ev.buttons drops primary button');

        // buttons === 0 ends active drag even if legacy ev.which === 1
        calls = [];
        input.handler(me('mousedown', 10, 10, {buttons: 1, which: 1}));
        input.handler(me('mousemove', 25, 10, {buttons: 0, which: 1}));
        assert.deepEqual(
            calls.map(function(c) { return c.type; }),
            [$H.INPUT_START, $H.INPUT_END],
            'mousemove with buttons === 0 ends drag despite which === 1'
        );
        assert.strictEqual(input.pressed, false, 'pressed resets to false');
    });

    QUnit.test('ignores non-primary mousedown/mouseup during an active left-button drag', function(assert) {
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.MouseInput,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
        assert.ok(manager.input instanceof Hammer.MouseInput, 'Manager instantiates specified inputClass');
        var panEvents = utils.recordEvents(manager, 'panstart panmove panend pancancel');
        var base = {buttons: 1, target: el, preventDefault: function() {}};

        manager.input.handler(me('mousedown', 10, 10, base));
        manager.input.handler(me('mousemove', 30, 10, base));
        assert.deepEqual(panEvents, ['panstart'], 'left drag started pan');

        // Right-click down & up while left button remains held must not abort or release drag
        manager.input.handler(me('mousedown', 30, 10, {button: 2, buttons: 3, which: 3, target: el, preventDefault: base.preventDefault}));
        manager.input.handler(me('mouseup', 30, 10, {button: 2, buttons: 1, which: 3, target: el, preventDefault: base.preventDefault}));
        assert.equal(manager.input.pressed, true, 'pressed remains true after right-button release');

        manager.input.handler(me('mousemove', 50, 10, base));
        manager.input.handler(me('mouseup', 50, 10, {buttons: 0, target: el, preventDefault: base.preventDefault}));
        assert.deepEqual(panEvents, ['panstart', 'panmove', 'panend'], 'left drag completes with panmove and panend');
        assert.equal(manager.input.pressed, false, 'pressed clears on primary button release');
    });

    QUnit.test('cancels active press on blur and ignores blur while idle', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.MouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, x: data.pointers[0].clientX});
        });

        input.handler({type: 'blur'});
        assert.equal(calls.length, 0, 'blur ignored when mouse not pressed');

        input.handler(me('mousedown', 15, 25));
        input.handler(me('mousemove', 40, 25));
        input.handler({type: 'blur'});
        assert.equal(input.pressed, false, 'MouseInput.pressed reset on blur');
        assert.equal(input.lastEv, null, 'MouseInput.lastEv cleared on blur');
        assert.equal(calls[2].type, $H.INPUT_CANCEL, 'MouseInput emits INPUT_CANCEL on blur');
        assert.equal(calls[2].x, 40, 'MouseInput cancel preserves last pointer coordinates');

        // Unprevented dragstart cancels; prevented dragstart ignored
        calls = [];
        input.handler(me('mousedown', 15, 25));
        input.handler({type: 'dragstart', defaultPrevented: true});
        assert.equal(input.pressed, true, 'prevented dragstart keeps MouseInput active');
        input.handler({type: 'dragstart', defaultPrevented: false});
        assert.equal(input.pressed, false, 'unprevented dragstart resets MouseInput');
        assert.equal(calls[1].type, $H.INPUT_CANCEL, 'unprevented dragstart emits INPUT_CANCEL');

        // Hidden visibilitychange cancels; visible ignored
        calls = [];
        input.handler(me('mousedown', 15, 25));
        input.handler({type: 'visibilitychange', target: {visibilityState: 'visible'}});
        assert.equal(input.pressed, true, 'visible visibilitychange keeps MouseInput active');
        input.handler({type: 'visibilitychange', target: {visibilityState: 'hidden'}});
        assert.equal(input.pressed, false, 'hidden visibilitychange resets MouseInput');
        assert.equal(calls[1].type, $H.INPUT_CANCEL, 'hidden visibilitychange emits INPUT_CANCEL');
    });
})();
