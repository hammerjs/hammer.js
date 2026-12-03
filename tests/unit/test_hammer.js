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

    QUnit.test('Hammer/Manager constructors, defaults, options immutability, and recognizer add/replace/remove', function(assert) {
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

        // 2. Options object is not mutated; frozen options work
        var sharedOptions = {touchAction: 'none'};
        hammer = new Hammer(el, sharedOptions);
        assert.equal(hammer.touchAction.actions, 'none', 'applies custom touchAction option');
        assert.strictEqual(sharedOptions.recognizers, undefined, 'caller options object is not mutated with default recognizers');

        var frozenOptions = Object.freeze({touchAction: 'pan-y'});
        hammer2 = new Hammer(el2, frozenOptions);
        assert.ok(hammer2.recognizers.length > 0, 'frozen options object attaches default preset recognizers');
        assert.equal(hammer2.options.touchAction, 'pan-y', 'frozen option values are preserved');
        hammer2.destroy();

        // 3. Hammer.Manager starts empty; recognizers: false disables presets
        hammer2 = new Hammer.Manager(el2, {});
        assert.equal(hammer2.recognizers.length, 0, 'Hammer.Manager() starts with no recognizers');
        hammer2.destroy();

        hammer2 = new Hammer(el2, {recognizers: false});
        assert.equal(hammer2.recognizers.length, 0, 'Hammer(el, {recognizers: false}) disables default recognizers');
        hammer2.destroy();

        // 4. Replacing same recognizer type
        var presetLen = hammer.recognizers.length;
        hammer.add(new Hammer.Tap({time: 1337}));
        assert.equal(hammer.recognizers.length, presetLen, 'adding same recognizer type replaces old recognizer');
        assert.equal(hammer.get('tap').options.time, 1337, 'replacement recognizer options applied');
        hammer.destroy();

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

    QUnit.test('Hammer.Manager accepts recognizers as arrays, wires forward refs, and supports preset overrides', function(assert) {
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

        // Overriding a default preset recognizer via preset.concat(...) replaces cleanly without throwing or leaking links
        hammer = new Hammer(el, {
            recognizers: Hammer.defaults.preset.concat([
                [Hammer.Pan, {direction: Hammer.DIRECTION_ALL}]
            ])
        });
        assert.equal(hammer.get('pan').options.direction, Hammer.DIRECTION_ALL, 'override replaces preset pan direction');
        assert.equal(Object.keys(hammer.get('swipe').simultaneous).length, 0, 'displaced preset pan does not pollute swipe.simultaneous');
        assert.equal(hammer.touchAction.actions, 'none', 'TouchAction computes from replacement pan');
    });

    QUnit.test('Manager cssProps applies, updates, restores on destroy/disable, and handles unsupported props and document targets', function(assert) {
        var beforeCssProps = {
            userSelect: 'text',
            touchSelect: 'grippers',
            touchCallout: 'default',
            contentZooming: 'chained',
            userDrag: 'element',
            tapHighlightColor: 'rgba(0, 1, 0, 0)'
        };
        var prop;
        Hammer.each(Hammer.defaults.cssProps, function(value, name) {
            prop = Hammer.prefixed(el.style, name);
            if (prop) {
                el.style[prop] = beforeCssProps[name];
            }
        });

        // 1. Default cssProps restored on destroy
        hammer = Hammer(el);
        hammer.destroy();
        Hammer.each(Hammer.defaults.cssProps, function(value, name) {
            prop = Hammer.prefixed(el.style, name);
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

        // 3. set({cssProps}) updates and restores styles
        var userSelectProp = Hammer.prefixed(el.style, 'userSelect');
        if (userSelectProp) {
            el.style[userSelectProp] = 'text';
        }
        hammer = new Hammer.Manager(el, {recognizers: []});
        if (userSelectProp) {
            assert.equal(el.style[userSelectProp], 'none', 'initial cssProps applies userSelect: none');
        }

        hammer.set({cssProps: {userSelect: 'all'}});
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

        // 4. Manager works on document without .style
        var docManager = new Hammer.Manager(document, {recognizers: []});
        assert.ok(docManager instanceof Hammer.Manager, 'Manager works on document without .style');
        docManager.destroy();
    });

    QUnit.test('Manager.set updates touchAction, rebinds/resets inputTarget, and detects input on target', function(assert) {
        assert.expect(5);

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

    QUnit.test('Manager.emit and Recognizer.emit halt remaining emits after destroy(), remove(), or disabling recognizer', function(assert) {
        assert.expect(3);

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
        var f1a = {clientX: 10, clientY: 50};
        var f1b = {clientX: 16, clientY: 50};
        var f2 = {clientX: 80, clientY: 50};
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
        utils.feedInput(hammer, $H.INPUT_MOVE, [{clientX: 10, clientY: 40}, {clientX: 110, clientY: 60}], [{clientX: 110, clientY: 60}], {target: el, timeStamp: 20});
        hammer.get('rotate').set({enable: false});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 40, 40, {target: el, timeStamp: 30});
        assert.equal(panStarts.length, 1, 'cancelled Pinch is not promoted to curRecognizer and does not block 1-finger Pan');
        hammer.destroy();

        // 4. Disabling one simultaneous recognizer promotes the still-active sibling instead of letting an exclusive recognizer hijack it
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {event: 'panA', threshold: 20}],
                [Hammer.Pan, {event: 'panB', threshold: 5}],
                [Hammer.Pan, {event: 'panC', threshold: 5}, ['panB']]
            ]
        });
        utils.feedPoint(hammer, $H.INPUT_START, 0, 0, {target: el, timeStamp: 10});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 10, 0, {target: el, timeStamp: 20});
        hammer.get('panB').set({enable: false});
        assert.strictEqual(hammer.session.curRecognizer, hammer.get('panC'), 'disabling panB promotes simultaneous active panC');
        utils.feedPoint(hammer, $H.INPUT_MOVE, 30, 0, {target: el, timeStamp: 30});
        assert.equal(hammer.get('panA').state, $H.STATE_POSSIBLE, 'exclusive panA stays blocked while promoted panC is active');
        assert.ok(hammer.get('panC').state & $H.STATE_CHANGED, 'promoted panC continues panning cleanly');
        hammer.stop(true);
        assert.strictEqual(hammer.session.curRecognizer, null, 'stop(true) clears session.curRecognizer');
        hammer.destroy();

        // 5. Blocked recognizer resets state to STATE_POSSIBLE so requireFailure dependents are not wedged
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {event: 'panA', threshold: 5}],
                [Hammer.Pan, {event: 'panC', threshold: 5}],
                [Hammer.Pan, {event: 'dep', threshold: 5}, ['panA'], ['panC']]
            ]
        });
        utils.feedPoint(hammer, $H.INPUT_START, 0, 0, {target: el, timeStamp: 10});
        hammer.get('panC').state = $H.STATE_ENDED;
        hammer.session.curRecognizer = hammer.get('panA');
        hammer.get('panA').state = $H.STATE_BEGAN;
        utils.feedPoint(hammer, $H.INPUT_MOVE, 30, 0, {target: el, timeStamp: 30});
        assert.equal(hammer.get('panC').state, $H.STATE_POSSIBLE, 'blocked recognizer resets state to STATE_POSSIBLE');
        assert.equal(hammer.get('dep').state, $H.STATE_BEGAN, 'requireFailure dependent unblocks after blocked recognizer resets');
    });

    QUnit.test('preserves !important cssProps, LIFO set({cssProps}), add idempotency/move, mid-emit off(), and multi-remove in recognize()', function(assert) {
        // 1. !important priority and LIFO touchAction restore across set({cssProps}) and destroy()
        var userSelectProp = Hammer.prefixed(el.style, 'userSelect');
        if (userSelectProp) {
            el.style.setProperty($H.toKebabCase(userSelectProp), 'text', 'important');
        }
        hammer = new Hammer.Manager(el, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_ALL}]],
            cssProps: {userSelect: 'none', touchAction: 'auto'}
        });
        if ($H.PREFIXED_TOUCH_ACTION) {
            assert.equal(el.style.getPropertyValue('touch-action'), 'none', 'TouchAction overrides cssProps.touchAction on init');
        }
        hammer.set({cssProps: false});
        if (userSelectProp) {
            assert.equal(el.style.getPropertyValue($H.toKebabCase(userSelectProp)), 'text', 'set({cssProps: false}) restores original value');
            assert.equal(el.style.getPropertyPriority($H.toKebabCase(userSelectProp)), 'important', 'set({cssProps: false}) preserves !important priority');
        }
        if ($H.PREFIXED_TOUCH_ACTION) {
            assert.equal(el.style.getPropertyValue('touch-action'), 'none', 'set({cssProps: false}) keeps TouchAction applied via LIFO re-apply');
        }
        hammer.destroy();
        hammer = null;
        if (userSelectProp) {
            el.style.removeProperty($H.toKebabCase(userSelectProp));
        }

        // 2. Manager.add is idempotent for same instance (preserves links) and detaches when moving between managers
        var mgrA = new Hammer.Manager(el, {recognizers: []});
        var mgrB = new Hammer.Manager(el2, {recognizers: []});
        try {
            var p1 = mgrA.add(new Hammer.Pan({event: 'pan1', threshold: 5}));
            var p2 = mgrA.add(new Hammer.Pan({event: 'pan2', threshold: 5}));
            p1.recognizeWith(p2);
            mgrA.add(p1);
            assert.equal(p1.canRecognizeWith(p2), true, 're-adding attached recognizer is a no-op that preserves links');
            assert.equal(mgrA.recognizers.length, 2, 're-adding attached recognizer does not duplicate it');

            mgrB.add(p1);
            assert.equal(mgrA.recognizers.length, 1, 'moving recognizer to another manager detaches it from old manager');
            assert.strictEqual(p1.manager, mgrB, 'moved recognizer points to new manager');
        } finally {
            mgrA.destroy();
            mgrB.destroy();
        }

        // 3. Manager.emit skips listeners removed via off() by an earlier listener
        hammer = new Hammer.Manager(el, {recognizers: []});
        var called = [];
        function secondHandler() {
            called.push('second');
        }
        hammer.on('tap', function() {
            called.push('first');
            hammer.off('tap', secondHandler);
        });
        hammer.on('tap', secondHandler);
        hammer.emit('tap', {target: el, srcEvent: utils.createSrcEvent({target: el})});
        assert.deepEqual(called, ['first'], 'listener unsubscribed via off() during emit() is not invoked');
        hammer.destroy();

        // 4. Removing multiple earlier recognizers mid-recognize does not skip trailing recognizers
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {event: 'r0', threshold: 1}],
                [Hammer.Pan, {event: 'r1', threshold: 1}, ['r0']],
                [Hammer.Pan, {event: 'r2', threshold: 1}, ['r0', 'r1']],
                [Hammer.Pan, {event: 'r3', threshold: 1}, ['r0', 'r1', 'r2']]
            ]
        });
        var seen = [];
        hammer.on('r2start', function() {
            seen.push('r2');
            hammer.remove(['r0', 'r1']);
        });
        hammer.on('r3start', function() {
            seen.push('r3');
        });
        utils.feedPoint(hammer, $H.INPUT_START, 0, 0, {target: el, timeStamp: 10});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 20, 0, {target: el, timeStamp: 20});
        assert.deepEqual(seen, ['r2', 'r3'], 'trailing recognizer r3 still runs after removing r0 and r1 mid-cycle');
    });
})();
