(function() {
    var el, manager;

    function spyAddEventListener(target) {
        var calls = [];
        var orig = target.addEventListener;
        target.addEventListener = function(type, fn, opts) {
            calls.push({type: type, opts: opts});
            return orig.call(this, type, fn, opts);
        };
        return {
            calls: calls,
            clear: function() {
                calls.length = 0;
            },
            first: function(type) {
                return calls.filter(function(item) { return item.type === type; })[0];
            },
            byType: function() {
                var map = {};
                calls.forEach(function(item) {
                    map[item.type] = item.opts;
                });
                return map;
            },
            restore: function() {
                target.addEventListener = orig;
            }
        };
    }

    QUnit.module('Input: Common (pointerTypes, lifecycle & passive listeners)', {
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

    QUnit.test('default Hammer(el) auto-selects PointerEventInput when PointerEvent is supported and TouchMouseInput otherwise', function(assert) {
        manager = new Hammer(el);
        if (utils.inputMode === 'pointer') {
            assert.ok(manager.input instanceof Hammer.PointerEventInput, 'auto-selects PointerEventInput when window.PointerEvent is present');
        } else {
            assert.ok(manager.input instanceof Hammer.TouchMouseInput, 'auto-selects TouchMouseInput in legacy touch mode');
        }
    });

    QUnit.test('Input unbinds DOM listeners on destroy and resets active Touch/SingleTouch state on set(inputTarget)', function(assert) {
        var newTarget = utils.createHitArea();

        manager = new Hammer.Manager(el, {
            domEvents: true,
            inputClass: Hammer.MouseInput,
            recognizers: [[Hammer.Tap]]
        });
        var taps = utils.recordEvents(manager, 'tap');
        utils.dispatchMouseEvent(el, 'mousedown', 10, 10);
        manager.destroy();
        utils.dispatchMouseEvent(window, 'mouseup', 10, 10);
        utils.dispatchMouseTap(el, 10, 10);
        assert.equal(taps.length, 0, 'DOM listeners are unbound cleanly after manager.destroy()');

        var t1 = {identifier: 1, clientX: 10, clientY: 10, target: el};
        manager = new Hammer.Manager(el, {inputClass: Hammer.SingleTouchInput, recognizers: []});
        manager.input.handler({type: 'touchstart', currentTarget: el, touches: [t1], changedTouches: [t1]});
        assert.equal(manager.input.started, true, 'SingleTouchInput started before inputTarget change');
        manager.set({inputTarget: newTarget});
        assert.equal(manager.input.started, false, 'SingleTouchInput.started reset when inputTarget is updated');
        manager.destroy();

        manager = new Hammer.Manager(el, {inputClass: Hammer.TouchInput, recognizers: []});
        manager.input.handler({type: 'touchstart', touches: [t1], changedTouches: [t1]});
        assert.equal(manager.input.targetIds[1], true, 'TouchInput tracked touch before inputTarget change');
        manager.set({inputTarget: newTarget});
        assert.equal(manager.input.targetIds[1], undefined, 'TouchInput.targetIds reset when inputTarget is updated');
    });

    QUnit.test('MouseInput, PointerEventInput, and TouchMouseInput bind to options.inputTarget and rebind on Manager.set({inputTarget})', function(assert) {
        var pointerId = 1;
        var cases = [
            {
                name: 'MouseInput',
                InputClass: Hammer.MouseInput,
                tap: function(target) { utils.dispatchMouseTap(target, 40, 40); }
            },
            {
                name: 'PointerEventInput',
                InputClass: Hammer.PointerEventInput,
                tap: function(target) {
                    var id = pointerId++;
                    target.dispatchEvent(utils.createPointerEvent('start', 40, 40, id));
                    target.dispatchEvent(utils.createPointerEvent('end', 40, 40, id));
                }
            },
            {
                name: 'TouchMouseInput',
                InputClass: Hammer.TouchMouseInput,
                tap: function(target) { utils.dispatchRawTap(target, 50, 50); },
                extraTap: function(target) { utils.dispatchMouseTap(target, 200, 200); }
            }
        ];

        cases.forEach(function(c) {
            var targetA = utils.createHitArea();
            var targetB = utils.createHitArea();
            var tapCount = 0;

            manager = new Hammer.Manager(el, {
                inputClass: c.InputClass,
                inputTarget: targetA,
                recognizers: [[Hammer.Tap]]
            });
            manager.on('tap', function() {
                tapCount++;
            });

            c.tap(el);
            assert.equal(tapCount, 0, c.name + ': manager.element ignored when inputTarget is targetA');
            c.tap(targetA);
            assert.equal(tapCount, 1, c.name + ': initial inputTarget recognizes tap');

            manager.set({inputTarget: targetB});
            if (c.InputClass === Hammer.TouchMouseInput) {
                assert.strictEqual(manager.input.touch.target, targetB, 'TouchMouseInput updates child TouchInput.target');
                assert.strictEqual(manager.input.mouse.target, targetB, 'TouchMouseInput updates child MouseInput.target');
            }
            c.tap(targetA);
            assert.equal(tapCount, 1, c.name + ': previous inputTarget ignored after set({inputTarget})');
            c.tap(targetB);
            assert.equal(tapCount, 2, c.name + ': new inputTarget recognizes tap after set({inputTarget})');

            if (c.extraTap) {
                c.extraTap(targetA);
                assert.equal(tapCount, 2, c.name + ': previous inputTarget ignores mouse tap after set({inputTarget})');
                c.extraTap(targetB);
                assert.equal(tapCount, 3, c.name + ': new inputTarget recognizes mouse tap after set({inputTarget})');
            }
            manager.destroy();
            manager = null;
        });
    });

    QUnit.test('Manager options.pointerTypes filters disallowed pointer types across input drivers and resets active state mid-gesture', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {
            recognizers: [],
            pointerTypes: ['touch']
        });

        var record = function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        };
        var pe = new $H.PointerEventInput(manager, record);
        var mi = new $H.MouseInput(manager, record);
        var ti = new $H.TouchInput(manager, record);
        var sti = new $H.SingleTouchInput(manager, record);

        try {
            // Mouse events are ignored and never pollute store/pressed
            pe.handler({type: 'pointerdown', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 10, clientY: 10});
            pe.handler({type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 20, clientY: 10});
            mi.handler({type: 'mousedown', button: 0, which: 1, clientX: 10, clientY: 10});
            assert.equal(calls.length, 0, 'mouse events ignored when pointerTypes is ["touch"]');
            assert.equal(pe.store.length, 0, 'ignored mouse pointer never enters PointerEventInput.store');
            assert.equal(mi.pressed, false, 'ignored mouse event never sets MouseInput.pressed');

            // Touch events are accepted
            pe.handler({type: 'pointerdown', pointerId: 2, pointerType: 'touch', button: 0, clientX: 10, clientY: 10});
            pe.handler({type: 'pointerup', pointerId: 2, pointerType: 'touch', button: 0, clientX: 10, clientY: 10});
            assert.equal(calls.length, 2, 'touch events accepted when pointerTypes is ["touch"]');

            // Updating pointerTypes via Manager.set()
            calls = [];
            manager.set({pointerTypes: ['touch', 'pen']});
            pe.handler({type: 'pointerdown', pointerId: 3, pointerType: 'pen', button: 0, clientX: 10, clientY: 10});
            pe.handler({type: 'pointerup', pointerId: 3, pointerType: 'pen', button: 0, clientX: 10, clientY: 10});
            pe.handler({type: 'pointerdown', pointerId: 4, pointerType: 'mouse', button: 0, clientX: 10, clientY: 10});
            assert.equal(calls.length, 2, 'pen accepted and mouse rejected with pointerTypes: ["touch", "pen"]');
            assert.equal(calls[0].pointerType, $H.INPUT_TYPE_PEN, 'pen pointerType preserved');

            assert.equal($H.isAllowedPointerType(manager, ''), false, 'empty pointerType rejected');
            manager.set({pointerTypes: ['touch']});
            assert.strictEqual($H.isAllowedPointerType(manager, 'touch'), true, 'array pointerTypes matches allowed type');

            // TouchInput and SingleTouchInput short-circuit before mutating state when touch is disallowed
            calls = [];
            manager.set({pointerTypes: ['mouse']});
            var touchObj = {identifier: 7, clientX: 10, clientY: 10, target: el};
            ti.handler({type: 'touchstart', touches: [touchObj], changedTouches: [touchObj], target: el});
            sti.handler({type: 'touchstart', touches: [touchObj], changedTouches: [touchObj], target: el});
            assert.equal(calls.length, 0, 'TouchInput and SingleTouchInput ignore touch when pointerTypes is ["mouse"]');
            assert.equal(ti.targetIds[7], undefined, 'TouchInput does not record targetIds for disallowed touch');
            assert.equal(sti.started, false, 'SingleTouchInput does not set started for disallowed touch');

            // inputHandler catch-all filters custom/direct input
            var inputEvents = [];
            manager.on('hammer.input', function(ev) {
                inputEvents.push(ev.pointerType);
            });
            utils.feedPoint(manager, $H.INPUT_START, 10, 10, {target: el});
            assert.equal(inputEvents.length, 0, 'inputHandler drops disallowed pointerType');
        } finally {
            pe.destroy();
            mi.destroy();
            ti.destroy();
            sti.destroy();
        }

        // Manager.set({pointerTypes}) mid-gesture resets active input store and recognizers
        manager.destroy();
        var penTaps = 0;
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Tap], [Hammer.Pan, {threshold: 5}]]
        });
        manager.on('tap', function(ev) {
            if (ev.pointerType === 'pen') {
                penTaps++;
            }
        });
        var panEvents = utils.recordEvents(manager, 'panstart panmove panend');

        manager.input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 10, clientY: 10, target: el});
        manager.input.handler({type: 'pointermove', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 30, clientY: 10, target: el});
        assert.equal(manager.input.store.length, 1, 'touch pointer active before set({pointerTypes})');

        manager.set({pointerTypes: ['pen']});
        assert.equal(manager.input.store.length, 0, 'set({pointerTypes}) clears active pointer store immediately');

        manager.input.handler({type: 'pointerup', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 30, clientY: 10, target: el});
        assert.equal(manager.input.store.length, 0, 'store stays empty after ignored touch pointerup');

        manager.input.handler({type: 'pointerdown', pointerId: 2, pointerType: 'pen', isPrimary: true, button: 0, clientX: 50, clientY: 50, target: el});
        manager.input.handler({type: 'pointerup', pointerId: 2, pointerType: 'pen', isPrimary: true, button: 0, clientX: 50, clientY: 50, target: el});
        assert.equal(penTaps, 1, 'pen tap recognizes cleanly after mid-gesture pointerTypes change');
        assert.deepEqual(panEvents, ['panstart'], 'reset Pan recognizer does not leak into subsequent pen gesture');
    });

    QUnit.test('Input touch listeners use passive listeners when native touch-action applies and keep touchend/touchcancel non-passive', function(assert) {
        var winSpy = spyAddEventListener(window);
        var elSpy = spyAddEventListener(el);
        var map = $H.TOUCH_ACTION_MAP;
        var origNone = map ? map.none : undefined;

        try {
            // 1. SingleTouchInput uses passive on window when native touch-action applies, and non-passive when polyfilling
            manager = new Hammer.Manager(el, {inputClass: Hammer.SingleTouchInput, recognizers: []});
            var winTouchMove = winSpy.first('touchmove');
            assert.ok(winTouchMove, 'SingleTouchInput attaches touchmove on window');
            assert.deepEqual(winTouchMove.opts, {passive: true}, 'SingleTouchInput evWin touchmove is passive on window when native touch-action applies');
            manager.destroy();

            winSpy.clear();
            manager = new Hammer.Manager(window, {inputClass: Hammer.SingleTouchInput, touchAction: 'none', recognizers: []});
            assert.deepEqual(winSpy.first('touchmove').opts, {passive: false}, 'SingleTouchInput evWin touchmove uses {passive: false} when touch-action polyfill is needed');
            manager.destroy();

            // 2. TouchInput on DOM element registers touchstart/touchmove passive, touchend/touchcancel non-passive
            elSpy.clear();
            manager = new Hammer.Manager(el, {inputClass: Hammer.TouchInput, recognizers: [[Hammer.Tap]]});
            var byType = elSpy.byType();
            assert.deepEqual(byType.touchstart, {passive: true}, 'touchstart uses passive when native touch-action applies');
            assert.deepEqual(byType.touchmove, {passive: true}, 'touchmove uses passive when native touch-action applies');
            assert.strictEqual(byType.touchend, false, 'touchend is non-passive so tap/panend handlers can preventDefault');
            assert.strictEqual(byType.touchcancel, false, 'touchcancel is non-passive');
            manager.destroy();

            // 3. TouchInput falls back to {passive: false} when native touch-action is unavailable for computed action
            if (map) {
                map.none = false;
                elSpy.clear();
                manager = new Hammer.Manager(el, {inputClass: Hammer.TouchInput, recognizers: [[Hammer.Pan]]});
                assert.deepEqual(elSpy.first('touchmove').opts, {passive: false}, 'TouchInput uses {passive: false} when native touch-action is unavailable');
                manager.destroy();
                map.none = origNone;
            }

            // 4. TouchInput attached directly to window uses {passive: false} for touchAction: none, {passive: true} for auto
            winSpy.clear();
            manager = new Hammer.Manager(window, {inputClass: Hammer.TouchInput, touchAction: 'none', recognizers: []});
            assert.deepEqual(winSpy.first('touchmove').opts, {passive: false}, 'TouchInput on window with touchAction: none uses {passive: false}');
            manager.destroy();

            winSpy.clear();
            manager = new Hammer.Manager(window, {inputClass: Hammer.TouchInput, touchAction: 'auto', recognizers: []});
            assert.deepEqual(winSpy.first('touchmove').opts, {passive: true}, 'TouchInput on window with touchAction: auto uses {passive: true}');

            // 5. Manager.set({ touchAction }) rebinds TouchInput listeners when passive-ness changes
            winSpy.clear();
            manager.set({touchAction: 'none'});
            var winReboundNone = winSpy.first('touchmove');
            assert.ok(winReboundNone, 'Manager.set({touchAction: "none"}) rebinds touchmove on window');
            assert.deepEqual(winReboundNone && winReboundNone.opts, {passive: false}, 'rebound touchmove on window uses {passive: false}');

            winSpy.clear();
            manager.set({touchAction: 'auto'});
            var winReboundAuto = winSpy.first('touchmove');
            assert.ok(winReboundAuto, 'Manager.set({touchAction: "auto"}) rebinds touchmove on window');
            assert.deepEqual(winReboundAuto && winReboundAuto.opts, {passive: true}, 'rebound touchmove on window returns to {passive: true}');
            manager.destroy();

            // 6. getTouchListenerOptions checks manager.element.style (not inputTarget.style)
            elSpy.clear();
            manager = new Hammer.Manager(document, {inputTarget: el, inputClass: Hammer.TouchInput, touchAction: 'none', recognizers: []});
            assert.deepEqual(elSpy.first('touchmove').opts, {passive: false}, 'document manager with styled inputTarget uses {passive: false}');
            manager.destroy();

            var docSpy = spyAddEventListener(document);
            try {
                manager = new Hammer.Manager(el, {inputTarget: document, inputClass: Hammer.TouchInput, touchAction: 'none', recognizers: []});
                assert.deepEqual(docSpy.first('touchmove').opts, {passive: true}, 'styled element manager with document inputTarget uses {passive: true}');
                manager.destroy();
            } finally {
                docSpy.restore();
            }

            // 7. touchAction: 'manipulation' uses {passive: true}
            winSpy.clear();
            manager = new Hammer.Manager(window, {inputClass: Hammer.TouchInput, touchAction: 'manipulation', recognizers: []});
            assert.deepEqual(winSpy.first('touchmove').opts, {passive: true}, 'TouchInput on window with touchAction: manipulation uses {passive: true}');
            manager.destroy();
            manager = null;
        } finally {
            winSpy.restore();
            elSpy.restore();
            if (map) {
                map.none = origNone;
            }
        }
    });

    QUnit.test('Input lazily binds evWin and visibilitychange while active, supports iframe adoption, and unbinds on idle/destroy', function(assert) {
        function makeFakeWindow() {
            var doc = {
                visibilityState: 'visible',
                added: [],
                removed: [],
                addEventListener: function(type, fn) { this.added.push({type: type, fn: fn}); },
                removeEventListener: function(type, fn) { this.removed.push({type: type, fn: fn}); }
            };
            var win = {
                document: doc,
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
        var targetA = makeFakeTarget(winA);
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            inputTarget: targetA,
            recognizers: []
        });
        assert.strictEqual(manager.input._evWinTarget, null, 'evWin is not eagerly bound while idle');
        assert.equal(winA.added.length, 0, 'zero window listeners attached while idle');
        assert.equal(winA.document.added.length, 0, 'zero visibilitychange listeners attached while idle');

        // Pointer down binds lazily on targetA window and document; pointer up unbinds
        manager.input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: 10, clientY: 10, target: el});
        assert.strictEqual(manager.input._evWinTarget, winA, 'evWin resolves window from active inputTarget');
        assert.ok(winA.added.length > 0, 'evWin listeners bound while pointer is active');
        assert.equal(winA.document.added.length, 1, 'visibilitychange listener bound on document while active');

        manager.input.handler({type: 'pointerup', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 0, clientX: 10, clientY: 10, target: el});
        assert.strictEqual(manager.input._evWinTarget, null, 'evWin cleared when last pointer ends');
        assert.equal(winA.removed.length, winA.added.length, 'window listeners detached when idle');
        assert.equal(winA.document.removed.length, 1, 'visibilitychange listener detached when idle');

        // Adopting element into another iframe window resolves the new window on next pointerdown
        targetA.ownerDocument = {defaultView: winB};
        manager.input.handler({type: 'pointerdown', pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: 10, clientY: 10, target: el});
        assert.strictEqual(manager.input._evWinTarget, winB, 'lazy resolution follows element adoption into a new window');
        assert.ok(winB.added.length > 0, 'evWin listeners bound on adopted window');

        // set({inputTarget}) unbinds active listeners from previous window
        manager.set({inputTarget: makeFakeTarget(winA)});
        assert.equal(winB.removed.length, winB.added.length, 'old window listeners removed on set({inputTarget})');
        assert.strictEqual(manager.input._evWinTarget, null, 'set({inputTarget}) leaves evWin unbound until next gesture');

        // destroy() while active unbinds listeners and clears _evWinTarget
        manager.input.handler({type: 'pointerdown', pointerId: 3, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: 10, clientY: 10, target: el});
        var inputRef = manager.input;
        manager.destroy();
        manager = null;
        assert.equal(winA.removed.length, winA.added.length, 'active window listeners removed on destroy()');
        assert.equal(winA.document.removed.length, winA.document.added.length, 'visibilitychange listener removed on destroy()');
        assert.strictEqual(inputRef._evWinTarget, null, 'destroy() clears _evWinTarget reference');
    });
})();
