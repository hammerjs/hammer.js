(function() {
    var el, manager;

    QUnit.module('Input: Common (pointerTypes, lifecycle & inputTarget)', {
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

    QUnit.test('default Hammer(el) instantiates Hammer.Input', function(assert) {
        manager = new Hammer(el);
        assert.ok(manager.input instanceof Hammer.Input, 'default Hammer(el) instantiates Hammer.Input');
    });

    QUnit.test('Input domHandler ignores events after destroy and resets Input store on set({inputTarget})', function(assert) {
        var newTarget = utils.createHitArea();

        manager = new Hammer.Manager(el, {
            domEvents: true,
            recognizers: [[Hammer.Tap]]
        });
        var domHandler = manager.input.domHandler;
        domHandler(utils.createPointerEvent('start', 10, 10, 1, {target: el}));
        manager.destroy();
        domHandler(utils.createPointerEvent('end', 10, 10, 1, {target: el}));
        assert.ok(true, 'domHandler does not throw after manager.destroy()');

        manager = new Hammer.Manager(el, {recognizers: []});
        manager.input.handler(utils.createPointerEvent('start', 10, 10, 1, {target: el}));
        assert.equal(manager.input.store.length, 1, 'Input tracked pointer before inputTarget change');
        manager.set({inputTarget: newTarget});
        assert.equal(manager.input.store.length, 0, 'Input.store reset when inputTarget is updated');
    });

    QUnit.test('Input binds to options.inputTarget and rebinds on Manager.set({inputTarget})', function(assert) {
        var pointerId = 1;
        var targetA = utils.createHitArea();
        var targetB = utils.createHitArea();
        var tapCount = 0;

        function tap(target) {
            var id = pointerId++;
            target.dispatchEvent(utils.createPointerEvent('start', 40, 40, id));
            target.dispatchEvent(utils.createPointerEvent('end', 40, 40, id));
        }

        manager = new Hammer.Manager(el, {
            inputTarget: targetA,
            recognizers: [[Hammer.Tap]]
        });
        manager.on('tap', function() {
            tapCount++;
        });

        tap(el);
        assert.equal(tapCount, 0, 'manager.element ignored when inputTarget is targetA');
        tap(targetA);
        assert.equal(tapCount, 1, 'initial inputTarget recognizes tap');

        manager.set({inputTarget: targetB});
        tap(targetA);
        assert.equal(tapCount, 1, 'previous inputTarget ignored after set({inputTarget})');
        tap(targetB);
        assert.equal(tapCount, 2, 'new inputTarget recognizes tap after set({inputTarget})');
    });

    QUnit.test('Manager options.pointerTypes filters disallowed pointer types and resets active state mid-gesture', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {
            recognizers: [],
            pointerTypes: ['touch']
        });

        var record = function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        };
        var pe = new Hammer.Input(manager, record);

        try {
            // Mouse events are ignored and never pollute store
            pe.handler({type: 'pointerdown', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: 10, clientY: 10});
            pe.handler({type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: 20, clientY: 10});
            assert.equal(calls.length, 0, 'mouse events ignored when pointerTypes is ["touch"]');
            assert.equal(pe.store.length, 0, 'ignored mouse pointer never enters Input.store');

            // Touch events are accepted
            pe.handler({type: 'pointerdown', pointerId: 2, pointerType: 'touch', button: 0, buttons: 1, clientX: 10, clientY: 10});
            pe.handler({type: 'pointerup', pointerId: 2, pointerType: 'touch', button: 0, buttons: 0, clientX: 10, clientY: 10});
            assert.equal(calls.length, 2, 'touch events accepted when pointerTypes is ["touch"]');

            // Updating pointerTypes via Manager.set()
            calls = [];
            manager.set({pointerTypes: ['touch', 'pen']});
            pe.handler({type: 'pointerdown', pointerId: 3, pointerType: 'pen', button: 0, buttons: 1, clientX: 10, clientY: 10});
            pe.handler({type: 'pointerup', pointerId: 3, pointerType: 'pen', button: 0, buttons: 0, clientX: 10, clientY: 10});
            pe.handler({type: 'pointerdown', pointerId: 4, pointerType: 'mouse', button: 0, buttons: 1, clientX: 10, clientY: 10});
            assert.equal(calls.length, 2, 'pen accepted and mouse rejected with pointerTypes: ["touch", "pen"]');
            assert.equal(calls[0].pointerType, $H.INPUT_TYPE_PEN, 'pen pointerType preserved');

            // Non-array string pointerTypes and empty pointerType never match
            assert.equal($H.isAllowedPointerType(manager, ''), false, 'empty pointerType rejected');
            manager.set({pointerTypes: 'touch'});
            assert.strictEqual($H.isAllowedPointerType(manager, 'touch'), false, 'non-array string pointerTypes is not substring-matched');
            assert.strictEqual($H.isAllowedPointerType(manager, 't'), false, 'non-array string pointerTypes rejects single-char substring');
            manager.set({pointerTypes: ['touch']});
            assert.strictEqual($H.isAllowedPointerType(manager, 'touch'), true, 'array pointerTypes matches allowed type');

            // Disallowed pointerType does not emit hammer.input
            manager.set({pointerTypes: ['mouse']});
            var inputEvents = [];
            manager.on('hammer.input', function(ev) {
                inputEvents.push(ev.pointerType);
            });
            manager.input.handler(utils.createPointerEvent('start', 10, 10, 5, {pointerType: 'touch', target: el}));
            assert.equal(inputEvents.length, 0, 'Input drops disallowed pointerType before hammer.input');
        } finally {
            pe.destroy();
        }

        // Manager.set({pointerTypes}) mid-gesture resets active input store and recognizers
        manager.destroy();
        var penTaps = 0;
        manager = new Hammer.Manager(el, {
            recognizers: [[Hammer.Tap], [Hammer.Pan, {threshold: 5}]]
        });
        manager.on('tap', function(ev) {
            if (ev.pointerType === 'pen') {
                penTaps++;
            }
        });
        var panEvents = utils.recordEvents(manager, 'panstart panmove panend');

        manager.input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: 10, clientY: 10, target: el});
        manager.input.handler({type: 'pointermove', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: 30, clientY: 10, target: el});
        assert.equal(manager.input.store.length, 1, 'touch pointer active before set({pointerTypes})');

        manager.set({pointerTypes: ['pen']});
        assert.equal(manager.input.store.length, 0, 'set({pointerTypes}) clears active pointer store immediately');

        manager.input.handler({type: 'pointerup', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 0, clientX: 30, clientY: 10, target: el});
        assert.equal(manager.input.store.length, 0, 'store stays empty after ignored touch pointerup');

        manager.input.handler({type: 'pointerdown', pointerId: 2, pointerType: 'pen', isPrimary: true, button: 0, buttons: 1, clientX: 50, clientY: 50, target: el});
        manager.input.handler({type: 'pointerup', pointerId: 2, pointerType: 'pen', isPrimary: true, button: 0, buttons: 0, clientX: 50, clientY: 50, target: el});
        assert.equal(penTaps, 1, 'pen tap recognizes cleanly after mid-gesture pointerTypes change');
        assert.deepEqual(panEvents, ['panstart'], 'reset Pan recognizer does not leak into subsequent pen gesture');
    });

    QUnit.test('Input binds evWin to inputTarget window, rebinds on set({inputTarget}), and unbinds on destroy', function(assert) {
        function makeFakeWindow() {
            var win = {
                added: [],
                removed: [],
                addEventListener: function(type, fn) { this.added.push({type: type, fn: fn}); },
                removeEventListener: function(type, fn) { this.removed.push({type: type, fn: fn}); }
            };
            win.window = win;
            return win;
        }
        function makeFakeTarget(win) {
            return {ownerDocument: {defaultView: win}, addEventListener: function() {}, removeEventListener: function() {}};
        }

        var winA = makeFakeWindow();
        var winB = makeFakeWindow();
        manager = new Hammer.Manager(el, {
            inputTarget: makeFakeTarget(winA),
            recognizers: []
        });
        assert.strictEqual(manager.input._evWinTarget, winA, 'evWin resolves window from initial inputTarget');
        assert.ok(winA.added.length > 0, 'evWin listeners bound on inputTarget window');

        manager.set({inputTarget: makeFakeTarget(winB)});
        assert.equal(winA.removed.length, winA.added.length, 'old inputTarget window listeners removed on set({inputTarget})');
        assert.strictEqual(manager.input._evWinTarget, winB, 'evWin rebound to new inputTarget window');
        assert.ok(winB.added.length > 0, 'evWin listeners bound on new inputTarget window');

        var inputRef = manager.input;
        manager.destroy();
        manager = null;
        assert.equal(winB.removed.length, winB.added.length, 'new inputTarget window listeners removed on destroy()');
        assert.strictEqual(inputRef._evWinTarget, null, 'destroy() clears _evWinTarget reference');
    });
})();
