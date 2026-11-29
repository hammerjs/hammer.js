(function() {
    var el, manager;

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

    QUnit.test('Input domHandler ignores events after destroy and destroy resets active Touch/SingleTouch state on set(inputTarget)', function(assert) {
        var newTarget = utils.createHitArea();

        manager = new Hammer.Manager(el, {
            domEvents: true,
            inputClass: Hammer.MouseInput,
            recognizers: [[Hammer.Tap]]
        });
        var domHandler = manager.input.domHandler;
        domHandler({type: 'mousedown', button: 0, which: 1, clientX: 10, clientY: 10, target: el, preventDefault: function() {}});
        manager.destroy();
        domHandler({type: 'mouseup', button: 0, which: 1, clientX: 10, clientY: 10, target: el, preventDefault: function() {}});
        assert.ok(true, 'domHandler does not throw after manager.destroy()');

        var t1 = {identifier: 1, clientX: 10, clientY: 10, target: el};
        manager = new Hammer.Manager(el, {inputClass: Hammer.SingleTouchInput, recognizers: []});
        manager.input.handler({type: 'touchstart', touches: [t1], changedTouches: [t1]});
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

    QUnit.test('Manager options.pointerTypes filters disallowed pointer types across input drivers and resets active state mid-gesture', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {
            recognizers: [],
            pointerTypes: ['touch']
        });

        var pe = new $H.PointerEventInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        });
        var mi = new $H.MouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        });
        var ti = new $H.TouchInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        });
        var sti = new $H.SingleTouchInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        });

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

            // Non-array string pointerTypes and empty pointerType never match
            assert.equal($H.isAllowedPointerType(manager, ''), false, 'empty pointerType rejected');
            manager.set({pointerTypes: 'touch'});
            assert.strictEqual($H.isAllowedPointerType(manager, 'touch'), false, 'non-array string pointerTypes is not substring-matched');
            assert.strictEqual($H.isAllowedPointerType(manager, 't'), false, 'non-array string pointerTypes rejects single-char substring');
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
            $H.inputHandler(manager, $H.INPUT_START, {
                pointers: [{clientX: 10, clientY: 10}],
                changedPointers: [{clientX: 10, clientY: 10}],
                pointerType: $H.INPUT_TYPE_TOUCH,
                srcEvent: {target: el}
            });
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
        var panEvents = [];
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Tap], [Hammer.Pan, {threshold: 5}]]
        });
        manager.on('tap', function(ev) {
            if (ev.pointerType === 'pen') {
                penTaps++;
            }
        });
        manager.on('panstart panmove panend', function(ev) {
            panEvents.push(ev.type);
        });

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

    QUnit.test('Input touch listeners use passive listeners when native touch-action applies and never force non-passive on window evWin', function(assert) {
        var origWinAdd = window.addEventListener;
        var origWinRemove = window.removeEventListener;
        var winAdded = [];
        window.addEventListener = function(type, fn, opts) {
            winAdded.push({type: type, opts: opts});
            return origWinAdd.call(this, type, fn, opts);
        };
        window.removeEventListener = function(type, fn, opts) {
            return origWinRemove.call(this, type, fn, opts);
        };

        var elAdded = [];
        var origElAdd = el.addEventListener;
        el.addEventListener = function(type, fn, opts) {
            elAdded.push({type: type, opts: opts});
            return origElAdd.call(this, type, fn, opts);
        };

        function firstTouchMove(list) {
            return list.filter(function(item) { return item.type === 'touchmove'; })[0];
        }

        var map = $H.TOUCH_ACTION_MAP;
        var origNone = map ? map.none : undefined;
        try {
            // 1. SingleTouchInput uses passive on window when native touch-action applies, and non-passive when polyfilling
            manager = new Hammer.Manager(el, {inputClass: Hammer.SingleTouchInput, recognizers: []});
            var winTouchMove = firstTouchMove(winAdded);
            assert.ok(winTouchMove, 'SingleTouchInput attaches touchmove on window');
            assert.deepEqual(winTouchMove.opts, {passive: true}, 'SingleTouchInput evWin touchmove is passive on window when native touch-action applies');
            manager.destroy();

            winAdded = [];
            manager = new Hammer.Manager(window, {inputClass: Hammer.SingleTouchInput, touchAction: 'none', recognizers: []});
            assert.deepEqual(firstTouchMove(winAdded).opts, {passive: false}, 'SingleTouchInput evWin touchmove uses {passive: false} when touch-action polyfill is needed');
            manager.destroy();

            // 2. TouchInput on DOM element with native touch-action registers {passive: true}
            elAdded = [];
            manager = new Hammer.Manager(el, {inputClass: Hammer.TouchInput, recognizers: []});
            assert.deepEqual(firstTouchMove(elAdded).opts, {passive: true}, 'TouchInput on element with native touch-action uses {passive: true}');
            manager.destroy();

            // 3. TouchInput falls back to {passive: false} when native touch-action is unavailable for computed action
            if (map) {
                map.none = false;
                elAdded = [];
                manager = new Hammer.Manager(el, {inputClass: Hammer.TouchInput, recognizers: [[Hammer.Pan]]});
                assert.deepEqual(firstTouchMove(elAdded).opts, {passive: false}, 'TouchInput uses {passive: false} when native touch-action is unavailable');
                manager.destroy();
                map.none = origNone;
            }

            // 4. TouchInput attached directly to window uses {passive: false} for touchAction: none, {passive: true} for auto
            winAdded = [];
            manager = new Hammer.Manager(window, {inputClass: Hammer.TouchInput, touchAction: 'none', recognizers: []});
            assert.deepEqual(firstTouchMove(winAdded).opts, {passive: false}, 'TouchInput on window with touchAction: none uses {passive: false}');
            manager.destroy();

            winAdded = [];
            manager = new Hammer.Manager(window, {inputClass: Hammer.TouchInput, touchAction: 'auto', recognizers: []});
            assert.deepEqual(firstTouchMove(winAdded).opts, {passive: true}, 'TouchInput on window with touchAction: auto uses {passive: true}');

            // 5. Manager.set({ touchAction }) rebinds TouchInput listeners when passive-ness changes
            winAdded = [];
            manager.set({touchAction: 'none'});
            var winReboundNone = firstTouchMove(winAdded);
            assert.ok(winReboundNone, 'Manager.set({touchAction: "none"}) rebinds touchmove on window');
            assert.deepEqual(winReboundNone && winReboundNone.opts, {passive: false}, 'rebound touchmove on window uses {passive: false}');

            winAdded = [];
            manager.set({touchAction: 'auto'});
            var winReboundAuto = firstTouchMove(winAdded);
            assert.ok(winReboundAuto, 'Manager.set({touchAction: "auto"}) rebinds touchmove on window');
            assert.deepEqual(winReboundAuto && winReboundAuto.opts, {passive: true}, 'rebound touchmove on window returns to {passive: true}');
            manager.destroy();

            // 6. getTouchListenerOptions checks manager.element.style (not inputTarget.style)
            elAdded = [];
            manager = new Hammer.Manager(document, {inputTarget: el, inputClass: Hammer.TouchInput, touchAction: 'none', recognizers: []});
            assert.deepEqual(firstTouchMove(elAdded).opts, {passive: false}, 'document manager with styled inputTarget uses {passive: false}');
            manager.destroy();

            var origDocAdd = document.addEventListener;
            var docAdded = [];
            document.addEventListener = function(type, fn, opts) {
                docAdded.push({type: type, opts: opts});
                return origDocAdd.call(this, type, fn, opts);
            };
            try {
                manager = new Hammer.Manager(el, {inputTarget: document, inputClass: Hammer.TouchInput, touchAction: 'none', recognizers: []});
                assert.deepEqual(firstTouchMove(docAdded).opts, {passive: true}, 'styled element manager with document inputTarget uses {passive: true}');
                manager.destroy();
            } finally {
                document.addEventListener = origDocAdd;
            }

            // 7. touchAction: 'manipulation' uses {passive: true} and non-string touchAction does not throw
            winAdded = [];
            manager = new Hammer.Manager(window, {inputClass: Hammer.TouchInput, touchAction: 'manipulation', recognizers: []});
            assert.deepEqual(firstTouchMove(winAdded).opts, {passive: true}, 'TouchInput on window with touchAction: manipulation uses {passive: true}');
            manager.destroy();

            assert.deepEqual(
                $H.getTouchListenerOptions({element: window, options: {touchAction: null}}),
                {passive: false},
                'non-string touchAction on unstyled target safely falls back to {passive: false}'
            );
            manager = null;
        } finally {
            window.addEventListener = origWinAdd;
            window.removeEventListener = origWinRemove;
            el.addEventListener = origElAdd;
            if (map) {
                map.none = origNone;
            }
        }
    });

    QUnit.test('Input binds evWin to inputTarget window, rebinds on set({inputTarget}), and unbinds on destroy', function(assert) {
        function makeFakeWindow() {
            var added = [];
            var removed = [];
            var win = {
                added: added,
                removed: removed,
                addEventListener: function(type, fn) {
                    added.push({type: type, fn: fn});
                },
                removeEventListener: function(type, fn) {
                    removed.push({type: type, fn: fn});
                }
            };
            win.window = win;
            return win;
        }

        function makeFakeTarget(win) {
            return {
                ownerDocument: {defaultView: win},
                addEventListener: function() {},
                removeEventListener: function() {}
            };
        }

        var winA = makeFakeWindow();
        var winB = makeFakeWindow();
        var targetA = makeFakeTarget(winA);
        var targetB = makeFakeTarget(winB);

        manager = new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            inputTarget: targetA,
            recognizers: []
        });

        assert.strictEqual(manager.input._evWinTarget, winA, 'evWin resolves window from initial inputTarget');
        assert.ok(winA.added.length > 0, 'evWin listeners bound on inputTarget window');

        manager.set({inputTarget: targetB});
        assert.equal(winA.removed.length, winA.added.length, 'old inputTarget window listeners removed on set({inputTarget})');
        assert.strictEqual(manager.input._evWinTarget, winB, 'evWin rebound to new inputTarget window');
        assert.ok(winB.added.length > 0, 'evWin listeners bound on new inputTarget window');

        var inputRef = manager.input;
        manager.destroy();
        manager = null;
        assert.equal(winB.removed.length, winB.added.length, 'new inputTarget window listeners removed on destroy()');
        assert.strictEqual(inputRef._evWinTarget, null, 'destroy() clears _evWinTarget reference');
    });

    QUnit.test('touchend and touchcancel listeners are never registered passive so ev.preventDefault works on tap/panend', function(assert) {
        var added = [];
        var origAdd = el.addEventListener;
        el.addEventListener = function(type, fn, opts) {
            added.push({type: type, opts: opts});
            return origAdd.call(this, type, fn, opts);
        };
        try {
            manager = new Hammer.Manager(el, {
                inputClass: Hammer.TouchInput,
                recognizers: [[Hammer.Tap]]
            });
            var byType = {};
            added.forEach(function(item) {
                byType[item.type] = item.opts;
            });
            assert.deepEqual(byType.touchstart, {passive: true}, 'touchstart uses passive when native touch-action applies');
            assert.deepEqual(byType.touchmove, {passive: true}, 'touchmove uses passive when native touch-action applies');
            assert.strictEqual(byType.touchend, false, 'touchend is non-passive so tap/panend handlers can preventDefault');
            assert.strictEqual(byType.touchcancel, false, 'touchcancel is non-passive');
        } finally {
            el.addEventListener = origAdd;
        }
    });

    QUnit.test('closed Shadow DOM slotted children preserve input.target and TouchInput multi-touch', function(assert) {
        if (!Element.prototype.attachShadow) {
            assert.ok(true, 'Shadow DOM not supported in environment');
            return;
        }
        var host = document.createElement('div');
        var slotted = document.createElement('span');
        host.appendChild(slotted);
        el.appendChild(host);

        var shadow = host.attachShadow({mode: 'closed'});
        var wrapper = document.createElement('div');
        var slot = document.createElement('slot');
        wrapper.appendChild(slot);
        shadow.appendChild(wrapper);

        var calls = [];
        manager = new Hammer.Manager(wrapper, {
            inputClass: Hammer.TouchInput,
            recognizers: [[Hammer.Tap, {pointers: 2}]]
        });
        manager.on('hammer.input', function(ev) {
            calls.push({eventType: ev.eventType, pointers: ev.pointers.length, target: ev.target});
        });

        var path = [slotted, slot, wrapper, shadow, host, el, document.body, document.documentElement, document, window];
        var t1 = {identifier: 1, clientX: 20, clientY: 20, target: slotted};
        var t2 = {identifier: 2, clientX: 60, clientY: 20, target: slotted};
        var fakeStart = {
            type: 'touchstart',
            target: slotted,
            touches: [t1, t2],
            changedTouches: [t1, t2],
            composedPath: function() { return path; },
            preventDefault: function() {}
        };
        manager.input.handler(fakeStart);

        assert.equal(calls.length, 1, 'TouchInput multi-touch on slotted child inside closed ShadowRoot is not dropped');
        assert.equal(calls[0] && calls[0].pointers, 2, 'both multi-touch pointers are tracked');
        assert.strictEqual(calls[0] && calls[0].target, slotted, 'input.target preserves slotted child inside closed ShadowRoot');
    });
})();
