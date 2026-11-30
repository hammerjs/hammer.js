(function() {
    var el, el2,
        hammer, hammer2;

    QUnit.module('Tests', {
        beforeEach: function() {
            el = utils.createHitArea();
            el2 = utils.createHitArea();
        },
        afterEach: function() {
            if (hammer) {
                hammer.destroy();
                hammer = null;
            }
            if (hammer2) {
                hammer2.destroy();
                hammer2 = null;
            }
        }
    });

    QUnit.test('Hammer/Manager constructors, defaults, options immutability, and recognizer add/replace/move/remove', function(assert) {
        // 1. Hammer shortcut respects Hammer.defaults and custom options
        var origTouchAction = Hammer.defaults.touchAction;
        Hammer.defaults.touchAction = 'pan-y';
        try {
            hammer = Hammer(el);
            assert.ok(hammer instanceof Hammer.Manager, 'returns an instance of Manager');
            assert.equal(hammer.touchAction.actions, 'pan-y', 'uses default touchAction');
            assert.equal(hammer.recognizers.length, Hammer.defaults.preset.length, 'Hammer() attaches default preset recognizers');
        } finally {
            Hammer.defaults.touchAction = origTouchAction;
        }
        hammer.destroy();

        // 2. Explicit undefined options keep defaults; options object is not mutated; frozen options work
        var sharedOptions = {touchAction: 'none', enable: undefined};
        hammer = new Hammer(el, sharedOptions);
        assert.strictEqual(hammer.options.enable, true, 'explicit enable: undefined keeps default true');
        assert.equal(hammer.touchAction.actions, 'none', 'applies custom touchAction option');
        assert.strictEqual(sharedOptions.recognizers, undefined, 'caller options object is not mutated with default recognizers');
        assert.notStrictEqual(hammer.options.cssProps, Hammer.defaults.cssProps, 'manager.options.cssProps does not alias Hammer.defaults.cssProps');
        var origUserSelect = Hammer.defaults.cssProps.userSelect;
        hammer.options.cssProps.userSelect = 'text';
        assert.equal(Hammer.defaults.cssProps.userSelect, origUserSelect, 'mutating manager.options.cssProps does not mutate Hammer.defaults.cssProps');

        var frozenOptions = Object.freeze({touchAction: 'pan-y'});
        hammer2 = new Hammer(el2, frozenOptions);
        assert.ok(hammer2.recognizers.length > 0, 'frozen options object attaches default preset recognizers');
        assert.equal(hammer2.options.touchAction, 'pan-y', 'frozen option values are preserved');
        hammer2.destroy();

        // 3. Explicit touchAction: undefined keeps compute; Hammer.Manager starts empty; recognizers: false disables presets
        hammer.destroy();
        hammer = new Hammer(el, {touchAction: undefined});
        assert.strictEqual(hammer.options.touchAction, 'compute', 'explicit touchAction: undefined keeps default compute');

        hammer2 = new Hammer.Manager(el2, {});
        assert.equal(hammer2.recognizers.length, 0, 'Hammer.Manager() starts with no recognizers');
        hammer2.destroy();

        hammer2 = new Hammer(el2, {recognizers: false});
        assert.equal(hammer2.recognizers.length, 0, 'Hammer(el, {recognizers: false}) disables default recognizers');

        // 4. Preserving links on re-add, replacing same recognizer type, and moving across managers
        var presetLen = hammer.recognizers.length;
        var tap = hammer.get('tap');
        var dt = hammer.get('doubletap');
        tap.requireFailure(dt);
        hammer.add(tap);
        assert.strictEqual(tap.canRecognizeWith(dt), true, 're-adding existing recognizer preserves recognizeWith links');
        assert.equal(tap.requireFail.length, 1, 're-adding existing recognizer preserves requireFailure links');

        hammer.add(new Hammer.Tap({time: 1337}));
        assert.equal(hammer.recognizers.length, presetLen, 'adding same recognizer type replaces old recognizer');
        assert.equal(hammer.get('tap').options.time, 1337, 'replacement recognizer options applied');

        var replacedTap = hammer.get('tap');
        hammer2.add(replacedTap);
        assert.strictEqual(hammer.get('tap'), null, 'moving recognizer removes it from previous manager');
        hammer.destroy();
        assert.strictEqual(replacedTap.manager, hammer2, 'destroying previous manager does not detach moved recognizer from new manager');
        hammer2.destroy();

        // 5. Manager.remove supports arrays and ignores unknown recognizers
        hammer = new Hammer.Manager(el, {
            recognizers: [[Hammer.Swipe], [Hammer.Tap], [Hammer.Press]]
        });
        hammer.remove('doesnotexist');
        assert.equal(hammer.recognizers.length, 3, 'removing unknown recognizer does not remove existing recognizers');

        hammer.remove(['tap', 'press']);
        assert.equal(hammer.recognizers.length, 1, 'remove() accepts array of recognizer names');
        assert.ok(!!hammer.get('swipe'), 'remaining recognizer untouched');
    });

    QUnit.test('Hammer.Manager accepts recognizers as arrays, wires forward refs, and skips displaced presets', function(assert) {
        assert.expect(9);

        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Swipe],
                [Hammer.Pinch],
                [Hammer.Rotate],
                [Hammer.Pan, {direction: Hammer.DIRECTION_UP}, ['swipe', 'pinch'], ['rotate']]
            ]
        });
        assert.equal(hammer.recognizers.length, 4);

        var recognizerActual = hammer.recognizers[3];
        assert.equal(recognizerActual.options.direction, Hammer.DIRECTION_UP);
        assert.equal(Object.keys(recognizerActual.simultaneous).length, 2);
        assert.equal(recognizerActual.requireFail.length, 1);
        hammer.destroy();

        // Forward references in options.recognizers (doubletap listed before tap and press)
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap, {event: 'doubletap', taps: 2}, ['tap'], ['press']],
                [Hammer.Tap],
                [Hammer.Press]
            ]
        });
        assert.equal(hammer.get('doubletap').canRecognizeWith(hammer.get('tap')), true, 'forward recognizeWith reference resolved');
        assert.equal(hammer.get('doubletap').requireFail[0], hammer.get('press'), 'forward requireFailure reference resolved');
        hammer.destroy();

        // Displaced recognizer in options.recognizers must not wire recognizeWith/requireFailure
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap, {event: 'tap', time: 100}, ['pan'], ['press']],
                [Hammer.Tap, {event: 'tap', time: 500}],
                [Hammer.Pan],
                [Hammer.Press]
            ]
        });
        assert.equal(hammer.get('tap').options.time, 500, 'later preset entry replaces earlier entry with same event name');
        assert.equal(Object.keys(hammer.get('pan').simultaneous).length, 0, 'displaced recognizer did not pollute pan.simultaneous');
        assert.equal(hammer.get('tap').requireFail.length, 0, 'replacement recognizer kept its own requireFail list');
    });

    QUnit.test('Manager cssProps applies, clones, updates, restores on destroy/disable, and guards unsupported/method/null targets', function(assert) {
        assert.strictEqual(Hammer.defaults.cssProps.userDrag, undefined, 'non-standard userDrag removed from Hammer.defaults.cssProps');
        assert.strictEqual(Hammer.defaults.inputClass, undefined, 'custom inputClass option removed from Hammer.defaults');

        var beforeCssProps = {
            userSelect: 'text',
            touchCallout: 'default',
            tapHighlightColor: 'rgba(0, 1, 0, 0)'
        };
        var prop;
        Object.keys(Hammer.defaults.cssProps).forEach(function(name) {
            prop = $H.prefixed(el.style, name);
            if (prop) {
                el.style[prop] = beforeCssProps[name];
            }
        });

        // 1. Default cssProps restored on destroy
        hammer = Hammer(el);
        hammer.destroy();
        Object.keys(Hammer.defaults.cssProps).forEach(function(name) {
            prop = $H.prefixed(el.style, name);
            if (prop) {
                assert.equal(el.style[prop], beforeCssProps[name], 'check if ' + name + ' is restored on destroy');
            }
        });

        // 2. Unsupported cssProps do not write "undefined" key
        hammer = Hammer(el, {cssProps: {unsupportedFakeCssProp: 'none'}});
        assert.ok(!('undefined' in el.style), 'element.style does not get an "undefined" property');
        assert.ok(!('undefined' in hammer.oldCssProps), 'oldCssProps does not store an "undefined" key');
        hammer.destroy();
        assert.ok(!('undefined' in el.style), 'element.style still has no "undefined" property after destroy');

        // 3. set({cssProps}) clones caller object, updates/restores styles, and skips CSSStyleDeclaration methods
        var userSelectProp = $H.prefixed(el.style, 'userSelect');
        if (userSelectProp) {
            el.style[userSelectProp] = 'text';
        }
        hammer = new Hammer.Manager(el, {recognizers: []});
        if (userSelectProp) {
            assert.equal(el.style[userSelectProp], 'none', 'initial cssProps applies userSelect: none');
        }

        var updatedCss = {userSelect: 'all'};
        hammer.set({cssProps: updatedCss});
        assert.notStrictEqual(hammer.options.cssProps, updatedCss, 'set({cssProps}) clones caller object');
        updatedCss.userSelect = 'auto';
        assert.equal(hammer.options.cssProps.userSelect, 'all', 'mutating caller cssProps does not mutate manager.options.cssProps');
        if (userSelectProp) {
            assert.equal(el.style[userSelectProp], 'all', 'set({cssProps}) applies new userSelect value');
        }

        hammer.set({cssProps: {}});
        if (userSelectProp) {
            assert.equal(el.style[userSelectProp], 'text', 'set({cssProps: {}}) restores original userSelect value');
        }

        hammer.set({cssProps: {userSelect: 'none'}});
        hammer.set({cssProps: false});
        assert.equal(hammer.options.cssProps, false, 'set({cssProps: false}) updates option');
        if (userSelectProp) {
            assert.equal(el.style[userSelectProp], 'text', 'set({cssProps: false}) restores original CSS property');
        }

        var origSetProperty = el.style.setProperty;
        hammer.set({cssProps: {setProperty: 'clobbered'}});
        assert.strictEqual(el.style.setProperty, origSetProperty, 'toggleCssProps skips function properties on element.style');
        hammer.set({cssProps: Hammer.defaults.cssProps});
        assert.strictEqual(el.style.setProperty, origSetProperty, 'restoring cssProps keeps element.style.setProperty intact');

        // 4. Manager works on document without .style and toggleCssProps safely ignores null element
        var docManager = new Hammer.Manager(document, {recognizers: []});
        assert.ok(docManager instanceof Hammer.Manager, 'Manager works on document without .style');
        docManager.destroy();

        hammer.destroy();
        hammer.set({cssProps: {userSelect: 'text'}});
        $H.toggleCssProps({element: null, options: {cssProps: {userSelect: 'none'}}, oldCssProps: {}}, true);
        assert.ok(true, 'set({cssProps}) after destroy and toggleCssProps(null element) do not throw');
    });

    QUnit.test('Manager.set updates touchAction, rebinds/resets inputTarget, detects input on target, and is no-op after destroy', function(assert) {
        assert.expect(6);

        hammer = new Hammer.Manager(el, {recognizers: [[Hammer.Tap]]});
        var taps = utils.recordEvents(hammer, 'tap');

        hammer.set({touchAction: 'none'});
        assert.equal(hammer.touchAction.actions, 'none', 'set({touchAction}) updates touchAction');

        hammer.set({inputTarget: el2});
        assert.strictEqual(hammer.input.target, el2, 'set({inputTarget: el2}) rebinds input target');
        utils.dispatchTap(el2, 20, 20);
        assert.equal(taps.length, 1, 'detects tap dispatched on alternate inputTarget');

        hammer.set({inputTarget: null});
        assert.strictEqual(hammer.options.inputTarget, el, 'set({inputTarget: null}) reverts option to manager.element');
        assert.strictEqual(hammer.input.target, el, 'set({inputTarget: null}) rebinds input target to manager.element');

        hammer.destroy();
        hammer.set({inputTarget: el2, touchAction: 'pan-y'});
        assert.strictEqual(hammer.options.inputTarget, null, 'set() after destroy does not re-retain DOM inputTarget');
    });

    QUnit.test('Manager.destroy clears DOM references and session.prevInput, halts JS listeners, detaches recognizers, and is idempotent', function(assert) {
        assert.expect(7);

        hammer = new Hammer(el, {inputTarget: el2});
        var tapRec = hammer.get('tap');
        var secondCalled = 0;

        hammer.on('tap', function() {
            hammer.destroy();
        });
        hammer.on('tap', function() {
            secondCalled++;
        });

        utils.dispatchTap(el2, 20, 20);

        assert.equal(secondCalled, 0, 'Manager.emit stops invoking remaining JS listeners after destroy()');
        assert.strictEqual(tapRec.manager, null, 'Manager.destroy detaches recognizers and clears recognizer.manager');
        assert.strictEqual(hammer.element, null, 'destroy clears manager.element');
        assert.strictEqual(hammer.input, null, 'destroy clears manager.input');
        assert.strictEqual(hammer.options.inputTarget, null, 'destroy clears manager.options.inputTarget');
        assert.strictEqual(hammer.session.prevInput, undefined, 'destroy inside gesture handler does not re-attach session.prevInput');

        hammer.destroy();
        assert.ok(true, 'calling destroy a second time does not throw');
    });

    QUnit.test('Manager.remove and Manager.destroy reset pending timers, halt active recognition, and guard touchAction', function(assert) {
        var done = assert.async();
        assert.expect(5);

        hammer = new Hammer.Manager(el, {
            domEvents: true,
            recognizers: [
                [Hammer.Press, {time: 20}],
                [Hammer.Pan, {event: 'pan1', threshold: 1}],
                [Hammer.Pan, {event: 'pan2', threshold: 1}, ['pan1']]
            ]
        });

        var press = hammer.get('press');
        var pressFired = 0;
        el.addEventListener('press', function() {
            pressFired++;
        }, false);

        // 1. Removing a recognizer resets its timer and clears recognizer.manager
        utils.dispatchTouchEvent(el, 'start', 50, 50);
        hammer.remove(press);
        assert.strictEqual(press.manager, null, 'remove() clears recognizer.manager');

        // 2. Re-add press, trigger timer, then destroy inside pan1start -> pan2 must not run and press timer must be cancelled
        var press2 = hammer.add(new Hammer.Press({event: 'press', time: 20}));
        var pan2Events = utils.recordEvents(hammer, 'pan2start');
        hammer.on('pan1start', function() {
            hammer.destroy();
        });

        utils.dispatchTouchEvent(el, 'start', 50, 50);
        hammer.recognize(utils.createInputData({
            pointers: [{clientX: 70, clientY: 50}],
            distance: 20,
            deltaX: 20,
            deltaTime: 10,
            target: el
        }));
        assert.equal(pan2Events.length, 0, 'destroy() inside a listener halts remaining recognizers in the active cycle');

        // 3. Updating touchAction / recognizer options after destroy does not throw
        press2.set({enable: false});
        assert.ok(true, 'recognizer.set() -> touchAction.update() after destroy() does not throw');

        // 4. Subsequent recognize() after destroy is a no-op
        hammer.recognize(utils.createInputData({
            pointers: [{clientX: 90, clientY: 50}],
            distance: 40,
            deltaX: 40
        }));
        assert.equal(pan2Events.length, 0, 'recognize() after destroy() is ignored');

        setTimeout(function() {
            assert.equal(pressFired, 0, 'pending press timers were cancelled by remove() and destroy()');
            done();
        }, 60);
    });

    QUnit.test('Manager.remove clears session.curRecognizer when removing active recognizer mid-gesture', function(assert) {
        assert.expect(3);

        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {event: 'pan1', threshold: 5}],
                [Hammer.Pan, {event: 'pan2', threshold: 5}]
            ]
        });

        var pan2Events = utils.recordEvents(hammer, 'pan2start');
        hammer.on('pan1move', function() {
            hammer.remove('pan1');
        });

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 25, 10);
        assert.strictEqual(hammer.session.curRecognizer.options.event, 'pan1', 'pan1 becomes curRecognizer on start');

        utils.dispatchTouchEvent(el, 'move', 40, 10);
        assert.equal(pan2Events.length, 1, 'removing active pan1 on pan1move clears curRecognizer and lets pan2 recognize');
        assert.strictEqual(hammer.session.curRecognizer.options.event, 'pan2', 'pan2 becomes new curRecognizer');
    });

    QUnit.test('Manager.recognize avoids per-frame slices, handles mid-cycle add/replace/remove, re-entrancy, and throw recovery', function(assert) {
        // 1. Replacing active recognizer via add() inside handler runs once without looping
        hammer = new Hammer.Manager(el, {recognizers: [[Hammer.Tap]]});
        var tapCount = 0;
        hammer.on('tap', function() {
            tapCount++;
            if (tapCount < 5) {
                hammer.add(new Hammer.Tap());
            }
        });
        utils.dispatchTap(el, 20, 20);
        assert.equal(tapCount, 1, 'replacing active recognizer via add() inside handler runs once without looping');
        hammer.destroy();

        // 2. Removing a subsequent recognizer inside an earlier callback skips it
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap, {event: 'tap1'}],
                [Hammer.Tap, {event: 'tap2'}, ['tap1']]
            ]
        });
        var removedTap2 = utils.recordEvents(hammer, 'tap2');
        hammer.on('tap1', function() {
            hammer.remove('tap2');
        });
        utils.dispatchTap(el, 20, 20);
        assert.equal(removedTap2.length, 0, 'recognizer removed earlier in the same recognize() cycle is skipped');
        hammer.destroy();

        // 3. Normal recognize() does not slice; mid-cycle add, nested re-entrancy, and throw recovery
        var sliceCalls = 0;
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap, {event: 'tap1'}],
                [Hammer.Tap, {event: 'tap2'}, ['tap1']]
            ]
        });
        var tap1Events = utils.recordEvents(hammer, 'tap1');

        var origSlice = Array.prototype.slice;
        hammer.recognizers.slice = function() {
            sliceCalls++;
            return origSlice.apply(this, arguments);
        };

        utils.dispatchTap(el, 20, 20);
        assert.equal(tap1Events.length, 1, 'tap1 actually ran during normal recognize() cycle');
        assert.equal(sliceCalls, 0, 'normal recognize() cycle does not slice manager.recognizers');

        var tap3Events = utils.recordEvents(hammer, 'tap3');
        var addNewOnTap1 = true;
        hammer.on('tap1', function() {
            if (addNewOnTap1) {
                addNewOnTap1 = false;
                hammer.add(new Hammer.Tap({event: 'tap3'})).recognizeWith('tap1');
            }
        });
        utils.dispatchTap(el, 20, 20);
        assert.equal(tap3Events.length, 0, 'new recognizer added via add() during recognize() does not execute in the same cycle');

        // Nested re-entrant recognize() preserves outer copy-on-write isolation
        hammer.remove('tap3');
        var nestedRuns = 0;
        var triggerNested = true;
        var tap4Events = utils.recordEvents(hammer, 'tap4');
        hammer.on('tap1', function() {
            if (triggerNested) {
                triggerNested = false;
                nestedRuns++;
                hammer.recognize(utils.createInputData({
                    pointers: [{clientX: 20, clientY: 20}],
                    deltaTime: 5,
                    direction: Hammer.DIRECTION_NONE
                }));
                hammer.add(new Hammer.Tap({event: 'tap4'})).recognizeWith('tap1');
            }
        });
        utils.feedPoint(hammer, $H.INPUT_START, 20, 20, {target: el, timeStamp: 10});
        utils.feedPoint(hammer, $H.INPUT_END, 20, 20, {target: el, timeStamp: 20});
        assert.equal(nestedRuns, 1, 'nested recognize() ran inside tap1 listener');
        assert.equal(tap4Events.length, 0, 'outer recognize() remains isolated after inner recognize() returns');

        // Exception inside a listener must not leak copy-on-write depth counter
        var shouldThrow = true;
        var tap2Events = utils.recordEvents(hammer, 'tap2');
        hammer.on('tap1', function() {
            if (shouldThrow) {
                throw new Error('listener boom');
            }
        });

        var caught = false;
        try {
            utils.feedPoint(hammer, $H.INPUT_START, 20, 20, {target: el, timeStamp: 30});
            utils.feedPoint(hammer, $H.INPUT_END, 20, 20, {target: el, timeStamp: 40});
        } catch (err) {
            caught = true;
        }
        assert.ok(caught, 'listener error propagates out of recognize()');

        shouldThrow = false;
        var origList = hammer.recognizers;
        hammer.add(new Hammer.Press());
        assert.strictEqual(hammer.recognizers, origList, 'recognizers array mutated in-place after exception recovery');
        assert.equal(tap2Events.length, 0, 'tap2 did not run on aborted cycle');
    });

    QUnit.test('Manager.emit and Recognizer.emit halt remaining emits after destroy(), remove(), or disabling recognizer', function(assert) {
        assert.expect(3);

        // 1. destroy() inside a DOM panstart listener stops subsequent pan/panright DOM events
        var domEventsSeen = [];
        hammer = new Hammer.Manager(el, {
            domEvents: true,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });

        var onDomEvent = function(ev) {
            domEventsSeen.push(ev.type);
            if (ev.type === 'panstart') {
                hammer.destroy();
            }
        };
        ['panstart', 'pan', 'panright'].forEach(function(name) {
            el.addEventListener(name, onDomEvent, false);
        });
        try {
            utils.dispatchTouchEvent(el, 'start', 10, 10);
            utils.dispatchTouchEvent(el, 'move', 30, 10);
            assert.deepEqual(domEventsSeen, ['panstart'], 'no further DOM events dispatched after destroy() in panstart listener');
        } finally {
            ['panstart', 'pan', 'panright'].forEach(function(name) {
                el.removeEventListener(name, onDomEvent, false);
            });
        }

        // 2. remove() inside panstart stops subsequent pan/panright emits
        var emitted = [];
        hammer = new Hammer.Manager(el, {recognizers: [[Hammer.Pan, {threshold: 5}]]});
        hammer.on('panstart pan panright', function(ev) {
            emitted.push(ev.type);
            if (ev.type === 'panstart') {
                hammer.remove('pan');
            }
        });
        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 30, 10);
        assert.deepEqual(emitted, ['panstart'], 'Recognizer.emit stops emitting remaining events after manager.remove()');

        // 3. Disabling recognizer inside panstart halts subsequent pan/panright emits
        hammer.destroy();
        hammer = new Hammer.Manager(el, {recognizers: [[Hammer.Pan, {threshold: 5}]]});
        emitted = [];
        hammer.on('panstart pan panright', function(ev) {
            emitted.push(ev.type);
            if (ev.type === 'panstart') {
                hammer.get('pan').set({enable: false});
            }
        });
        utils.feedPoint(hammer, $H.INPUT_START, 0, 0, {target: el, timeStamp: 10});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 20, 0, {target: el, timeStamp: 20});
        assert.deepEqual(emitted, ['panstart'], 'disabling recognizer inside panstart halts subsequent pan/panright emits');
    });

    QUnit.test('Manager.stop and forced stop halt recognition and do not downgrade FORCED_STOP', function(assert) {
        var events = [];
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {event: 'pan1', threshold: 1}],
                [Hammer.Pan, {event: 'pan2', threshold: 1}, ['pan1']]
            ]
        });

        hammer.on('pan1start', function() {
            events.push('pan1start');
            hammer.stop(true);
        });
        hammer.on('pan2start', function() {
            events.push('pan2start');
        });

        var baseInput = utils.createInputData({
            pointers: [{clientX: 20, clientY: 0}],
            distance: 20,
            deltaX: 20,
            deltaTime: 50
        });

        // Forced stop inside pan1start stops pan2 in the same recognize() cycle and resets state
        hammer.recognize(baseInput);
        assert.deepEqual(events, ['pan1start'], 'stop(true) halts remaining recognizers immediately');
        assert.equal(hammer.get('pan1').state, $H.STATE_POSSIBLE, 'stop(true) resets active recognizer state to STATE_POSSIBLE');

        // Subsequent recognize() calls are ignored while session.stopped is set
        hammer.recognize(baseInput);
        assert.deepEqual(events, ['pan1start'], 'recognize() exits early when session is stopped');

        // Non-forced stop sets STOP flag
        hammer.session = {};
        hammer.stop();
        assert.equal(hammer.session.stopped, $H.STOP, 'stop() sets STOP flag on session');
        hammer.destroy();

        // Calling stop() after stop(true) does not downgrade FORCED_STOP
        hammer = new Hammer.Manager(el, {recognizers: [[Hammer.Pan, {threshold: 5}]]});
        var seen = [];
        hammer.on('panstart', function() {
            seen.push('panstart-1');
            hammer.stop(true);
        });
        hammer.on('panstart', function() {
            seen.push('panstart-2');
            hammer.stop();
        });
        hammer.on('pan panright', function(ev) {
            seen.push(ev.type);
        });
        utils.feedPoint(hammer, $H.INPUT_START, 0, 0, {target: el, timeStamp: 10});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 20, 0, {target: el, timeStamp: 20});
        assert.equal(hammer.session.stopped, $H.FORCED_STOP, 'stop() does not downgrade FORCED_STOP');
        assert.deepEqual(seen, ['panstart-1', 'panstart-2'], 'FORCED_STOP prevents subsequent pan/panright emits');
    });

    QUnit.test('Manager.recognize updates curRecognizer across STATE_FAILED, mid-loop cancel, simultaneous cancel, and listener throws', function(assert) {
        // 1. curRecognizer cleared when transitioning to STATE_FAILED
        var pan1Enabled = true;
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {
                    event: 'pan1',
                    threshold: 5,
                    enable: function() {
                        return pan1Enabled;
                    }
                }],
                [Hammer.Pan, {event: 'pan2', threshold: 5}]
            ]
        });
        var pan2Events = utils.recordEvents(hammer, 'pan2start');

        function movePan(x) {
            hammer.recognize(utils.createInputData({
                pointers: [{clientX: x, clientY: 10}],
                distance: x,
                deltaX: x
            }));
        }

        movePan(20);
        assert.strictEqual(hammer.session.curRecognizer, hammer.get('pan1'), 'pan1 is active curRecognizer');
        assert.deepEqual(pan2Events, [], 'pan2 blocked while pan1 is active');

        pan1Enabled = false;
        movePan(35);
        assert.equal(hammer.get('pan1').state, $H.STATE_FAILED, 'disabled pan1 transitions to STATE_FAILED');

        movePan(50);
        assert.deepEqual(pan2Events, ['pan2start'], 'pan2 starts once curRecognizer is cleared from STATE_FAILED');
        assert.strictEqual(hammer.session.curRecognizer, hammer.get('pan2'), 'pan2 becomes new curRecognizer');
        hammer.destroy();

        // 2. Cancelled AttrRecognizer is not promoted; mid-loop cancel clears curRecognizer for 2-finger Press
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {pointers: 1, threshold: 5}],
                [Hammer.Press, {pointers: 2, time: 0}]
            ]
        });
        var pressEvents = utils.recordEvents(hammer, 'press');
        var f1a = {pointerId: 1, clientX: 10, clientY: 50};
        var f1b = {pointerId: 1, clientX: 16, clientY: 50};
        var f2 = {pointerId: 2, clientX: 80, clientY: 50};
        utils.feedInput(hammer, $H.INPUT_START, [f1a], [f1a], {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, [f1b], [f1b], {target: el, timeStamp: 20});
        utils.feedInput(hammer, $H.INPUT_START, [f1b, f2], [f2], {target: el, timeStamp: 30});
        assert.equal(pressEvents.length, 1, '2-finger Press recognizes immediately when 1-finger Pan cancels on 2nd finger down');
        hammer.destroy();

        // 3. Cancelled simultaneous AttrRecognizer is never promoted to curRecognizer when curRecognizer is null
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Rotate, {pointers: 2, enable: true}],
                [Hammer.Pinch, {pointers: 2, enable: true}, ['rotate']],
                [Hammer.Pan, {pointers: 1, threshold: 5}]
            ]
        });
        var panStarts = utils.recordEvents(hammer, 'panstart');
        utils.feedInput(hammer, $H.INPUT_START, [f1a, f2], [f1a, f2], {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{pointerId: 1, clientX: 10, clientY: 40}, {pointerId: 2, clientX: 110, clientY: 60}], [{pointerId: 2, clientX: 110, clientY: 60}], {target: el, timeStamp: 20});
        hammer.get('rotate').set({enable: false});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 40, 40, {target: el, timeStamp: 30});
        assert.equal(panStarts.length, 1, 'cancelled Pinch is not promoted to curRecognizer and does not block 1-finger Pan');
        hammer.destroy();

        // 4. Throwing in a gesture listener still records curRecognizer and updates session.prevInput
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {event: 'panA', threshold: 20}],
                [Hammer.Pan, {event: 'panB', threshold: 5}]
            ]
        });
        var panAStarts = utils.recordEvents(hammer, 'panAstart');
        hammer.on('panBstart', function() {
            throw new Error('panB boom');
        });
        utils.feedPoint(hammer, $H.INPUT_START, 0, 0, {target: el, timeStamp: 10});
        try {
            utils.feedPoint(hammer, $H.INPUT_MOVE, 10, 0, {target: el, timeStamp: 20});
        } catch (e) {}
        assert.strictEqual(hammer.session.curRecognizer, hammer.get('panB'), 'curRecognizer is recorded even if start listener throws');
        assert.ok(hammer.session.prevInput !== null, 'session.prevInput updated even if listener throws');
        utils.feedPoint(hammer, $H.INPUT_MOVE, 30, 0, {target: el, timeStamp: 30});
        assert.equal(panAStarts.length, 0, 'exclusive panA stays blocked by panB after panBstart threw');
    });

    QUnit.test('toggleCssProps blocks __proto__/read-only/indexed keys and string cssProps; Manager.set and post-destroy methods guard safely', function(assert) {
        var origProto = Object.getPrototypeOf(el.style);
        el.style.color = 'red';
        var hostileCss = JSON.parse('{"__proto__":{"userSelect":"text"},"length":"99","parentRule":"bad","0":"color","userSelect":"all"}');
        hammer = new Hammer.Manager(el, {recognizers: [], cssProps: hostileCss});
        assert.strictEqual(Object.getPrototypeOf(el.style), origProto, 'own __proto__ key does not corrupt element.style prototype');
        assert.equal(el.style.color, 'red', 'indexed key "0" does not corrupt inline styles');
        var userSelectProp = $H.prefixed(el.style, 'userSelect');
        if (userSelectProp) {
            assert.equal(el.style[userSelectProp], 'all', 'valid cssProps still applied alongside skipped hostile keys');
        }
        hammer.destroy();

        // Non-object string cssProps is not spread into indexed characters
        hammer = new Hammer.Manager(el, {recognizers: [], cssProps: 'none'});
        assert.strictEqual(hammer.options.cssProps, 'none', 'string cssProps is not spread into object');
        hammer.destroy();

        // Manager.set() handles missing/null options and explicit undefined values without corrupting options
        hammer = new Hammer.Manager(el, {recognizers: [], domEvents: true, touchAction: 'pan-y'});
        assert.strictEqual(hammer.set(), hammer, 'set() with no args returns manager');
        assert.strictEqual(hammer.set(null), hammer, 'set(null) returns manager');
        hammer.set({enable: undefined, domEvents: undefined, touchAction: undefined});
        assert.strictEqual(hammer.options.enable, true, 'set({enable: undefined}) preserves enable');
        assert.strictEqual(hammer.options.domEvents, true, 'set({domEvents: undefined}) preserves domEvents');
        assert.strictEqual(hammer.options.touchAction, 'pan-y', 'set({touchAction: undefined}) preserves touchAction');

        // Post-destroy add() and on() do not attach recognizers or handlers; on/off guard null args
        assert.strictEqual(hammer.on(null, function() {}), hammer, 'on(null, fn) is a safe no-op');
        assert.strictEqual(hammer.on('tap', null), hammer, 'on("tap", null) is a safe no-op');
        assert.strictEqual(hammer.off(null), hammer, 'off(null) is a safe no-op');

        var jsCalledAfterDomDestroy = 0;
        var onDomDestroy = function() {
            hammer.destroy();
        };
        el.addEventListener('customdestroy', onDomDestroy, false);
        try {
            hammer.on('customdestroy', function() {
                jsCalledAfterDomDestroy++;
            });
            hammer.emit('customdestroy', {target: el, srcEvent: utils.createSrcEvent()});
            assert.equal(jsCalledAfterDomDestroy, 0, 'JS listeners do not fire when DOM listener destroys manager');
        } finally {
            el.removeEventListener('customdestroy', onDomDestroy, false);
        }

        var orphanRec = new Hammer.Tap();
        hammer.add(orphanRec);
        assert.strictEqual(orphanRec.manager, null, 'add() after destroy does not attach recognizer');
        assert.equal(hammer.recognizers.length, 0, 'add() after destroy leaves recognizers empty');
        hammer.on('tap', function() {});
        assert.equal(hammer.handlers.size, 0, 'on() after destroy does not retain listeners');
    });
})();
