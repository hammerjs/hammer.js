(function() {
    var el, hammer, managers;

    function track(mgr) {
        managers.push(mgr);
        return mgr;
    }

    QUnit.module('Test recognizer enable', {
        beforeEach: function() {
            el = utils.createHitArea();
            managers = [];
            hammer = track(new Hammer.Manager(el, {recognizers: []}));
        },
        afterEach: function() {
            while (managers.length) {
                managers.pop().destroy();
            }
            hammer = null;
        }
    });

    QUnit.test('enables and disables via constructor, manager.set, and recognizer.set (boolean or function)', function(assert) {
        var count = 0;
        hammer.on('tap', function() {
            count++;
        });

        // 1. Recognizer disabled via constructor parameter
        hammer.add(new Hammer.Tap({enable: false}));
        utils.dispatchTap(el, 50, 50);
        assert.equal(count, 0, 'constructor enable: false blocks tap');

        // 2. Manager-level enable: false blocks enabled recognizer
        hammer.get('tap').set({enable: true});
        hammer.set({enable: false});
        utils.dispatchTap(el, 50, 50);
        assert.equal(count, 0, 'manager enable: false blocks tap');

        // 3. Re-enabling manager lets tap fire, then toggling recognizer via boolean and function
        hammer.set({enable: true});
        utils.dispatchTap(el, 50, 50);
        assert.equal(count, 1, 'initially enabled tap fires');

        hammer.get('tap').set({enable: false});
        utils.dispatchTap(el, 50, 50);
        assert.equal(count, 1, 'disabled via boolean set');

        var canRecognizeTap = false;
        hammer.get('tap').set({
            enable: function() {
                return canRecognizeTap;
            }
        });
        utils.dispatchTap(el, 50, 50);
        assert.equal(count, 1, 'disabled via function set');

        canRecognizeTap = true;
        utils.dispatchTap(el, 50, 50);
        assert.equal(count, 2, 're-enabled via function set');
    });

    QUnit.test('enable constructor callback toggles recognition and receives recognizer and optional input', function(assert) {
        var canRecognize = false;
        var seenCalls = [];
        var count = 0;

        var tap = new Hammer.Tap({
            enable: function(recognizer, input) {
                seenCalls.push({recognizer: recognizer, input: input});
                return canRecognize;
            }
        });
        hammer.add(tap);
        hammer.on('tap', function() {
            count++;
        });

        // Initial call during add()/touchAction.compute() has no input
        assert.equal(seenCalls.length, 1, 'enable callback invoked during add()');
        assert.strictEqual(seenCalls[0].recognizer, tap, 'receives recognizer on add()');
        assert.strictEqual(seenCalls[0].input, undefined, 'input is undefined during initial touchAction compute');

        utils.dispatchTap(el, 50, 50);
        assert.equal(count, 0, 'callback returning false blocks tap');
        assert.ok(seenCalls.length >= 2 && seenCalls[1].recognizer === tap && !!seenCalls[1].input,
            'enable callback receives recognizer and input object during recognition');

        canRecognize = true;
        utils.dispatchTap(el, 50, 50);
        assert.equal(count, 1, 'callback returning true enables tap');
    });

    QUnit.test('disabling manager mid-gesture cancels pending timers and resets active recognizers', function(assert) {
        var done = assert.async();
        assert.expect(3);

        hammer.add([
            new Hammer.Pan({threshold: 5}),
            new Hammer.Press({time: 30})
        ]);
        var pressEvents = utils.recordEvents(hammer, 'press');
        var panEvents = utils.recordEvents(hammer, 'panstart panmove panend');

        // 1. Start press timer, then disable manager before timer fires
        utils.dispatchTouchEvent(el, 'start', 50, 50);
        hammer.set({enable: false});

        // 2. Re-enable, begin a pan, disable mid-pan (swallowing touchend), then re-enable and pan again
        setTimeout(function() {
            assert.equal(pressEvents.length, 0, 'pending press timer cancelled when manager is disabled via set({enable: false})');

            hammer.set({enable: true});
            utils.dispatchTouchEvent(el, 'start', 10, 10);
            utils.dispatchTouchEvent(el, 'move', 30, 10);
            assert.deepEqual(panEvents, ['panstart'], 'first pan starts normally');

            hammer.set({enable: false});
            utils.dispatchTouchEvent(el, 'end', 30, 10);

            panEvents.length = 0;
            hammer.set({enable: true});
            utils.dispatchTouchEvent(el, 'start', 10, 10);
            utils.dispatchTouchEvent(el, 'move', 30, 10);
            utils.dispatchTouchEvent(el, 'end', 30, 10);
            assert.deepEqual(panEvents, ['panstart', 'panend'], 'pan recognizer resets cleanly so next gesture emits panstart');
            done();
        }, 60);
    });

    QUnit.test('statically disabled recognizer exits without reading or cloning inputData properties', function(assert) {
        assert.expect(2);

        var getterReads = 0;
        var input = {};
        Object.defineProperty(input, 'distance', {
            enumerable: true,
            get: function() {
                getterReads++;
                return 20;
            }
        });

        var pan = new Hammer.Pan({enable: false});
        hammer.add(pan);
        pan.recognize(input);

        assert.equal(pan.state, $H.STATE_FAILED, 'disabled recognizer transitions to STATE_FAILED');
        assert.equal(getterReads, 0, 'inputData was not cloned while enable is false');
    });

    QUnit.test('dynamic enable: () => false and manager.stop(true) cancel Press/Tap timers and prevent TouchInput mid-gesture resume', function(assert) {
        var done = assert.async();
        assert.expect(4);

        // 1. Dynamic enable flipping false cancels pending Press timer
        var enabled = true;
        var mgr1 = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            enable: function() {
                return enabled;
            },
            recognizers: [[Hammer.Press, {time: 20}]]
        }));
        var pressEvents = utils.recordEvents(mgr1, 'press');
        mgr1.input.domHandler({type: 'pointerdown', pointerId: 1, pointerType: 'touch', button: 0, clientX: 10, clientY: 10, target: el});
        enabled = false;

        // 2. manager.stop(true) cancels pending Press and delayed Tap timers
        var elPress = utils.createHitArea();
        var elTap = utils.createHitArea();
        var mgr2Press = track(new Hammer.Manager(elPress, {
            recognizers: [[Hammer.Press, {time: 20}]]
        }));
        var stopPressEvents = utils.recordEvents(mgr2Press, 'press');
        utils.dispatchTouchEvent(elPress, 'start', 20, 20);
        mgr2Press.stop(true);

        var mgr2Tap = track(new Hammer.Manager(elTap, {
            recognizers: [
                [Hammer.Tap, {event: 'doubletap', taps: 2, interval: 30}],
                [Hammer.Tap, {event: 'tap', interval: 30}, ['doubletap'], ['doubletap']]
            ]
        }));
        var stopTapEvents = utils.recordEvents(mgr2Tap, 'tap');
        utils.dispatchTap(elTap, 20, 20);
        mgr2Tap.stop(true);

        // 3. TouchInput must not resume mid-gesture via single-touch fast path after dynamic disable reset
        var touchEnabled = true;
        var mgr3 = track(new Hammer.Manager(el, {
            inputClass: Hammer.TouchInput,
            enable: function() {
                return touchEnabled;
            },
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        }));
        var panEvents = utils.recordEvents(mgr3, 'panstart panmove panend');

        function sendTouch(type, x) {
            var t = {identifier: 1, clientX: x, clientY: 10, target: el};
            mgr3.input.domHandler({type: type, touches: [t], changedTouches: [t], target: el, preventDefault: function() {}});
        }
        sendTouch('touchstart', 10);
        touchEnabled = false;
        sendTouch('touchmove', 12);
        touchEnabled = true;
        sendTouch('touchmove', 50);

        assert.deepEqual(panEvents, [], 'TouchInput does not resume mid-gesture after reset by dynamic enable');

        setTimeout(function() {
            assert.equal(pressEvents.length, 0, 'dynamic enable: () => false prevents pending Press timer from firing');
            assert.equal(stopPressEvents.length, 0, 'manager.stop(true) cancels pending Press timer');
            assert.equal(stopTapEvents.length, 0, 'manager.stop(true) cancels pending delayed Tap timer');
            done();
        }, 60);
    });

    QUnit.test('Input.domHandler resets only once while disabled, prevents ghost taps, and clears store on static disable', function(assert) {
        assert.expect(6);

        var enabled = false;
        var resetCalls = 0;
        var mgr = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            enable: function() {
                return enabled;
            },
            recognizers: [[Hammer.Tap], [Hammer.Pan]]
        }));
        var tapEvents = utils.recordEvents(mgr, 'tap');

        var origReset = mgr.input.reset;
        mgr.input.reset = function() {
            resetCalls++;
            return origReset.apply(this, arguments);
        };

        function sendPtr(type, id, x, pointerType, buttons) {
            mgr.input.domHandler({
                type: type,
                pointerId: id,
                pointerType: pointerType || 'mouse',
                button: 0,
                buttons: buttons === undefined ? 0 : buttons,
                clientX: x,
                clientY: 10,
                target: el
            });
        }

        // Repeated hover moves while disabled only trigger reset once
        sendPtr('pointermove', 1, 10);
        sendPtr('pointermove', 1, 20);
        sendPtr('pointermove', 1, 30);
        assert.equal(resetCalls, 1, 'repeated hover events while disabled reset input only once');

        // Re-enabling, starting a pointer, and disabling again triggers a fresh reset and prevents ghost tap
        enabled = true;
        sendPtr('pointerdown', 2, 10, 'mouse', 1);
        assert.equal(mgr.input.store.length, 1, 'pointer tracked after re-enabling');

        enabled = false;
        sendPtr('pointerup', 2, 10);
        sendPtr('pointermove', 2, 30);
        assert.equal(resetCalls, 2, 're-disabling resets active pointer once and ignores subsequent disabled moves');
        assert.equal(mgr.input.store.length, 0, 're-disabling clears the active pointer from store');

        enabled = true;
        sendPtr('pointermove', 2, 30);
        assert.equal(tapEvents.length, 0, 'hovering after re-enable does not emit a ghost tap');

        // Static set({enable: false}) clears active store immediately
        sendPtr('pointerdown', 3, 10, 'touch', 1);
        mgr.set({enable: false});
        assert.equal(mgr.input.store.length, 0, 'set({enable: false}) resets input store immediately');
    });
})();
