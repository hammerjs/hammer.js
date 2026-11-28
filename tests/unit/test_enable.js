var el,
    hammer,
    counter;

QUnit.module('Test recognizer enable', {
    beforeEach: function() {
        el = utils.createHitArea();
        hammer = new Hammer.Manager(el, {recognizers: []});
        counter = 0;
    },
    afterEach: function() {
        hammer && hammer.destroy();
    }
});

QUnit.test('should disable a recognizer through the `enable` constructor parameter', function(assert) {
    assert.expect(1);
    hammer.add(new Hammer.Tap({enable: false}));
    hammer.on('tap', function() {
        counter++;
    });

    utils.dispatchTap(el, 50, 50);
    assert.equal(counter, 0);
});

QUnit.test('should disable recognizing when the manager is disabled', function(assert) {
    assert.expect(1);
    hammer.set({enable: false});
    hammer.add(new Hammer.Tap());
    hammer.on('tap', function() {
        counter++;
    });

    utils.dispatchTap(el, 50, 50);
    assert.equal(counter, 0);
});

QUnit.test('disabling manager mid-gesture cancels pending timers and resets active recognizers', function(assert) {
    var done = assert.async();
    assert.expect(3);

    var pressCount = 0;
    var panEvents = [];
    hammer.add([
        new Hammer.Pan({threshold: 5}),
        new Hammer.Press({time: 30})
    ]);
    hammer.on('press', function() {
        pressCount++;
    });
    hammer.on('panstart panmove panend', function(ev) {
        panEvents.push(ev.type);
    });

    // 1. Start press timer, then disable manager before timer fires
    utils.dispatchTouchEvent(el, 'start', 50, 50);
    hammer.set({enable: false});

    // 2. Re-enable, begin a pan, disable mid-pan (swallowing touchend), then re-enable and pan again
    setTimeout(function() {
        assert.equal(pressCount, 0, 'pending press timer cancelled when manager is disabled via set({enable: false})');

        hammer.set({enable: true});
        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 30, 10);
        assert.deepEqual(panEvents, ['panstart'], 'first pan starts normally');

        hammer.set({enable: false});
        utils.dispatchTouchEvent(el, 'end', 30, 10);

        panEvents = [];
        hammer.set({enable: true});
        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 30, 10);
        utils.dispatchTouchEvent(el, 'end', 30, 10);
        assert.deepEqual(panEvents, ['panstart', 'panend'], 'pan recognizer resets cleanly so next gesture emits panstart');
        done();
    }, 60);
});

QUnit.test('should toggle a recognizer using `set` with boolean or function `enable`', function(assert) {
    assert.expect(4);

    hammer.add(new Hammer.Tap());
    hammer.on('tap', function() {
        counter++;
    });

    utils.dispatchTap(el, 50, 50);
    assert.equal(counter, 1, 'initially enabled');

    hammer.get('tap').set({enable: false});
    utils.dispatchTap(el, 50, 50);
    assert.equal(counter, 1, 'disabled via boolean set');

    var canRecognizeTap = false;
    hammer.get('tap').set({
        enable: function() {
            return canRecognizeTap;
        }
    });
    utils.dispatchTap(el, 50, 50);
    assert.equal(counter, 1, 'disabled via function set');

    canRecognizeTap = true;
    utils.dispatchTap(el, 50, 50);
    assert.equal(counter, 2, 're-enabled via function set');
});

QUnit.test('should accept `enable` constructor callback (including delegating to object method)', function(assert) {
    assert.expect(4);

    var canRecognizeTap = false;
    hammer.add(new Hammer.Tap({
        enable: function() {
            return canRecognizeTap;
        }
    }));
    hammer.on('tap', function() {
        counter++;
    });

    utils.dispatchTap(el, 50, 50);
    assert.equal(counter, 0, 'callback returning false blocks tap');

    canRecognizeTap = true;
    utils.dispatchTap(el, 50, 50);
    assert.equal(counter, 1, 'callback returning true enables tap');

    var view = {
        state: 0,
        canRecognizeTap: function() {
            return this.state !== 0;
        }
    };
    hammer.add(new Hammer.Tap({
        enable: function(rec, input) {
            return view.canRecognizeTap(rec, input);
        }
    }));

    utils.dispatchTap(el, 50, 50);
    assert.equal(counter, 1, 'object method returning false blocks tap');

    view.state = 1;
    utils.dispatchTap(el, 50, 50);
    assert.equal(counter, 2, 'object method returning true enables tap');
});

QUnit.test('should pass the recognizer and optional input parameter to the `enable` callback', function(assert) {
    assert.expect(2);

    var tap;

    // the enable function is called initially to setup the touch-action property
    // at that moment there isnt any input
    var canEnable = function(recognizer, input) {
        assert.equal(recognizer, tap);
        return true;
    };
    tap = new Hammer.Tap({enable: canEnable});
    hammer.add(tap);

    utils.dispatchTouchEvent(el, 'start', 50, 50);
});

QUnit.test('destroying manager inside a gesture handler does not re-attach session.prevInput', function(assert) {
    assert.expect(2);

    hammer.add(new Hammer.Tap());
    hammer.on('tap', function() {
        hammer.destroy();
    });

    utils.dispatchTap(el, 50, 50);

    assert.strictEqual(hammer.element, null, 'manager.element is cleared after destroy');
    assert.strictEqual(hammer.session.prevInput, undefined, 'manager.session.prevInput is not re-attached after destroy');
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
    var pressCount = 0;
    var mgr1 = new Hammer.Manager(el, {
        inputClass: Hammer.PointerEventInput,
        enable: function() {
            return enabled;
        },
        recognizers: [[Hammer.Press, {time: 20}]]
    });
    mgr1.on('press', function() {
        pressCount++;
    });
    mgr1.input.domHandler({type: 'pointerdown', pointerId: 1, pointerType: 'touch', button: 0, clientX: 10, clientY: 10, target: el});
    enabled = false;

    // 2. manager.stop(true) cancels pending Press and delayed Tap timers
    var stopPressCount = 0;
    var stopTapCount = 0;
    var elPress = utils.createHitArea();
    var elTap = utils.createHitArea();
    var mgr2Press = new Hammer.Manager(elPress, {
        recognizers: [[Hammer.Press, {time: 20}]]
    });
    mgr2Press.on('press', function() {
        stopPressCount++;
    });
    utils.dispatchTouchEvent(elPress, 'start', 20, 20);
    mgr2Press.stop(true);

    var mgr2Tap = new Hammer.Manager(elTap, {
        recognizers: [
            [Hammer.Tap, {event: 'doubletap', taps: 2, interval: 30}],
            [Hammer.Tap, {event: 'tap', interval: 30}, ['doubletap'], ['doubletap']]
        ]
    });
    mgr2Tap.on('tap', function() {
        stopTapCount++;
    });
    utils.dispatchTap(elTap, 20, 20);
    mgr2Tap.stop(true);

    // 3. TouchInput must not resume mid-gesture via single-touch fast path after dynamic disable reset
    var touchEnabled = true;
    var panEvents = [];
    var mgr3 = new Hammer.Manager(el, {
        inputClass: Hammer.TouchInput,
        enable: function() {
            return touchEnabled;
        },
        recognizers: [[Hammer.Pan, {threshold: 5}]]
    });
    mgr3.on('panstart panmove panend', function(ev) {
        panEvents.push(ev.type);
    });
    var t1Start = {identifier: 1, clientX: 10, clientY: 10, target: el};
    var t1Mid = {identifier: 1, clientX: 12, clientY: 10, target: el};
    var t1Far = {identifier: 1, clientX: 50, clientY: 10, target: el};
    mgr3.input.domHandler({type: 'touchstart', touches: [t1Start], changedTouches: [t1Start], target: el, preventDefault: function() {}});
    touchEnabled = false;
    mgr3.input.domHandler({type: 'touchmove', touches: [t1Mid], changedTouches: [t1Mid], target: el, preventDefault: function() {}});
    touchEnabled = true;
    mgr3.input.domHandler({type: 'touchmove', touches: [t1Far], changedTouches: [t1Far], target: el, preventDefault: function() {}});

    assert.deepEqual(panEvents, [], 'TouchInput does not resume mid-gesture after reset by dynamic enable');

    setTimeout(function() {
        assert.equal(pressCount, 0, 'dynamic enable: () => false prevents pending Press timer from firing');
        assert.equal(stopPressCount, 0, 'manager.stop(true) cancels pending Press timer');
        assert.equal(stopTapCount, 0, 'manager.stop(true) cancels pending delayed Tap timer');
        mgr1.destroy();
        mgr2Press.destroy();
        mgr2Tap.destroy();
        mgr3.destroy();
        done();
    }, 60);
});

QUnit.test('Input.domHandler resets only once while disabled, prevents ghost taps, and clears store on static disable', function(assert) {
    assert.expect(6);

    var enabled = false;
    var resetCalls = 0;
    var tapCount = 0;
    var mgr = new Hammer.Manager(el, {
        inputClass: Hammer.PointerEventInput,
        enable: function() {
            return enabled;
        },
        recognizers: [[Hammer.Tap], [Hammer.Pan]]
    });
    mgr.on('tap', function() {
        tapCount++;
    });

    var origReset = mgr.input.reset;
    mgr.input.reset = function() {
        resetCalls++;
        return origReset.apply(this, arguments);
    };

    try {
        // Repeated hover moves while disabled only trigger reset once
        mgr.input.domHandler({type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, clientX: 10, clientY: 10, target: el});
        mgr.input.domHandler({type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, clientX: 20, clientY: 10, target: el});
        mgr.input.domHandler({type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, clientX: 30, clientY: 10, target: el});
        assert.equal(resetCalls, 1, 'repeated hover events while disabled reset input only once');

        // Re-enabling, starting a pointer, and disabling again triggers a fresh reset and prevents ghost tap
        enabled = true;
        mgr.input.domHandler({type: 'pointerdown', pointerId: 2, pointerType: 'mouse', button: 0, buttons: 1, clientX: 10, clientY: 10, target: el});
        assert.equal(mgr.input.store.length, 1, 'pointer tracked after re-enabling');

        enabled = false;
        mgr.input.domHandler({type: 'pointerup', pointerId: 2, pointerType: 'mouse', button: 0, buttons: 0, clientX: 10, clientY: 10, target: el});
        mgr.input.domHandler({type: 'pointermove', pointerId: 2, pointerType: 'mouse', button: 0, buttons: 0, clientX: 30, clientY: 10, target: el});
        assert.equal(resetCalls, 2, 're-disabling resets active pointer once and ignores subsequent disabled moves');
        assert.equal(mgr.input.store.length, 0, 're-disabling clears the active pointer from store');

        enabled = true;
        mgr.input.domHandler({type: 'pointermove', pointerId: 2, pointerType: 'mouse', button: 0, buttons: 0, clientX: 30, clientY: 10, target: el});
        assert.equal(tapCount, 0, 'hovering after re-enable does not emit a ghost tap');

        // Static set({enable: false}) clears active store immediately
        mgr.input.domHandler({type: 'pointerdown', pointerId: 3, pointerType: 'touch', button: 0, clientX: 10, clientY: 10, target: el});
        mgr.set({enable: false});
        assert.equal(mgr.input.store.length, 0, 'set({enable: false}) resets input store immediately');
    } finally {
        mgr.destroy();
    }
});
