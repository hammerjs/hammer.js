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

    QUnit.test('hammer shortcut with defaults and custom options', function(assert) {
        assert.expect(4);

        var origTouchAction = Hammer.defaults.touchAction;
        Hammer.defaults.touchAction = 'pan-y';
        try {
            hammer = Hammer(el);
            assert.ok(hammer instanceof Hammer.Manager, 'returns an instance of Manager');
            assert.equal(hammer.touchAction.actions, Hammer.defaults.touchAction, 'uses default touchAction');
        } finally {
            Hammer.defaults.touchAction = origTouchAction;
        }

        hammer2 = Hammer(el2, {touchAction: 'none'});
        assert.ok(hammer2 instanceof Hammer.Manager, 'returns an instance of Manager with options');
        assert.equal(hammer2.touchAction.actions, 'none', 'applies custom touchAction option');
    });

    QUnit.test('Hammer and Hammer.Manager constructors initialize recognizers appropriately', function(assert) {
        assert.expect(3);

        hammer = new Hammer(el, {});
        assert.equal(hammer.recognizers.length, Hammer.defaults.preset.length, 'Hammer() attaches default preset recognizers');

        hammer2 = new Hammer.Manager(el, {});
        assert.equal(hammer2.recognizers.length, 0, 'Hammer.Manager() starts with no recognizers');

        hammer.destroy();
        hammer = new Hammer(el, {recognizers: false});
        assert.equal(hammer.recognizers.length, 0, 'Hammer(el, {recognizers: false}) disables default recognizers');
    });

    QUnit.test('Adding the same recognizer type replaces the old recognizer', function(assert) {
        assert.expect(4);

        hammer = new Hammer(el);
        assert.ok(!!hammer.get('tap'));
        assert.equal(hammer.recognizers.length, 7);

        hammer.add(new Hammer.Tap({time: 1337}));
        assert.equal(hammer.recognizers.length, 7);
        assert.equal(hammer.get('tap').options.time, 1337);
    });

    QUnit.test('Should detect input while on other element', function(assert) {
        var done = assert.async();
        assert.expect(1);

        hammer = new Hammer(el, {inputTarget: document.body});
        hammer.on('tap', function() {
            assert.ok(true);
        });

        Simulator.gestures.tap(document.body, {duration: 20}, function() {
            done();
        });
    });

    QUnit.test('Hammer.Manager accepts recognizers as arrays, wires forward refs, and skips displaced presets', function(assert) {
        assert.expect(11);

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

        // Unattached recognizer ignores string recognizeWith / requireFailure
        var orphan = new Hammer.Tap();
        orphan.recognizeWith('pan');
        orphan.requireFailure('press');
        assert.equal(Object.keys(orphan.simultaneous).length, 0, 'unattached recognizeWith(string) does not add undefined key');
        assert.equal(orphan.requireFail.length, 0, 'unattached requireFailure(string) does not push raw string');
    });

    QUnit.test('Hammer() does not mutate caller options and accepts frozen options objects', function(assert) {
        assert.expect(5);

        var sharedOptions = {touchAction: 'pan-y'};
        hammer = new Hammer(el, sharedOptions);
        assert.strictEqual(sharedOptions.recognizers, undefined, 'caller options object is not mutated with default recognizers');
        assert.notStrictEqual(hammer.options.cssProps, Hammer.defaults.cssProps, 'manager.options.cssProps does not alias Hammer.defaults.cssProps');
        var origUserSelect = Hammer.defaults.cssProps.userSelect;
        hammer.options.cssProps.userSelect = 'text';
        assert.equal(Hammer.defaults.cssProps.userSelect, origUserSelect, 'mutating manager.options.cssProps does not mutate Hammer.defaults.cssProps');

        var frozenOptions = Object.freeze({touchAction: 'pan-y'});
        hammer2 = new Hammer(el2, frozenOptions);
        assert.ok(hammer2.recognizers.length > 0, 'frozen options object works and still attaches default preset recognizers');
        assert.equal(hammer2.options.touchAction, 'pan-y', 'frozen option values are preserved');
    });

    QUnit.test('Manager.remove supports array arguments and ignores unknown recognizers', function(assert) {
        assert.expect(3);

        hammer = new Hammer.Manager(el, {
            recognizers: [[Hammer.Swipe], [Hammer.Tap], [Hammer.Press]]
        });
        hammer.remove('doesnotexist');
        assert.equal(hammer.recognizers.length, 3, 'removing unknown recognizer does not remove existing recognizers');

        hammer.remove(['tap', 'press']);
        assert.equal(hammer.recognizers.length, 1, 'remove() accepts array of recognizer names');
        assert.ok(!!hammer.get('swipe'), 'remaining recognizer untouched');
    });

    QUnit.test('Manager cssProps applies, clones, updates, restores on destroy/disable, and guards unsupported/method/null targets', function(assert) {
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
        hammer = null;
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
        hammer = null;
        assert.ok(!('undefined' in el.style), 'element.style still has no "undefined" property after destroy');

        // 3. set({cssProps}) clones caller object, updates/restores styles, and skips CSSStyleDeclaration methods
        var userSelectProp = Hammer.prefixed(el.style, 'userSelect');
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
        hammer = null;
    });

    QUnit.test('toggleCssProps blocks cssText/parentRule/length and restores aliased or duplicate properties', function(assert) {
        el.style.color = 'rgb(1, 2, 3)';
        var userSelectProp = Hammer.prefixed(el.style, 'userSelect');
        if (userSelectProp) {
            el.style[userSelectProp] = 'text';
        }

        // cssText, parentRule, and length must not inject styles, throw, or hijack iteration
        hammer = new Hammer.Manager(el, {
            recognizers: [],
            touchAction: 'none',
            cssProps: {
                cssText: 'color: rgb(9, 9, 9);',
                parentRule: 'none',
                length: 0,
                userSelect: 'none',
                webkitUserSelect: 'none'
            }
        });

        assert.equal(el.style.color, 'rgb(1, 2, 3)', 'cssProps.cssText does not clobber existing inline styles');
        if ($H.NATIVE_TOUCH_ACTION) {
            assert.equal(el.style[$H.PREFIXED_TOUCH_ACTION], 'none', 'cssProps.cssText does not wipe touch-action');
        }
        if (userSelectProp) {
            assert.equal(el.style[userSelectProp], 'none', 'cssProps.length does not skip remaining CSS properties');
        }

        hammer.destroy();
        hammer = null;
        if (userSelectProp) {
            assert.equal(el.style[userSelectProp], 'text', 'aliased userSelect + webkitUserSelect restores original inline style on destroy');
        }
    });

    QUnit.test('Manager.set updates touchAction, rebinds/resets inputTarget, and ignores set(inputTarget) after destroy', function(assert) {
        assert.expect(5);

        hammer = new Hammer.Manager(el, {recognizers: [[Hammer.Tap]]});
        hammer.set({touchAction: 'none'});
        assert.equal(hammer.touchAction.actions, 'none', 'set({touchAction}) updates touchAction');

        hammer.set({inputTarget: el2});
        assert.strictEqual(hammer.input.target, el2, 'set({inputTarget: el2}) rebinds input target');

        hammer.set({inputTarget: null});
        assert.strictEqual(hammer.options.inputTarget, el, 'set({inputTarget: null}) reverts option to manager.element');
        assert.strictEqual(hammer.input.target, el, 'set({inputTarget: null}) rebinds input target to manager.element');

        hammer.destroy();
        hammer.set({inputTarget: el2});
        assert.ok(true, 'set({inputTarget}) safely ignored after destroy');
        hammer = null;
    });

    QUnit.test('Manager.destroy clears DOM references, halts remaining JS listeners, detaches recognizers, and is idempotent', function(assert) {
        assert.expect(6);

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

        hammer.destroy();
        assert.ok(true, 'calling destroy a second time does not throw');
        hammer = null;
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
        var pan2Fired = 0;
        hammer.on('pan1start', function() {
            hammer.destroy();
        });
        hammer.on('pan2start', function() {
            pan2Fired++;
        });

        utils.dispatchTouchEvent(el, 'start', 50, 50);
        hammer.recognize({
            eventType: $H.INPUT_MOVE,
            pointers: [{clientX: 70, clientY: 50}],
            changedPointers: [{clientX: 70, clientY: 50}],
            maxPointers: 1,
            distance: 20,
            deltaX: 20,
            deltaY: 0,
            deltaTime: 10,
            direction: Hammer.DIRECTION_RIGHT,
            offsetDirection: Hammer.DIRECTION_RIGHT,
            target: el,
            srcEvent: utils.createSrcEvent()
        });

        assert.equal(pan2Fired, 0, 'destroy() inside a listener halts remaining recognizers in the active cycle');

        // 3. Updating touchAction / recognizer options after destroy does not throw
        press2.set({enable: false});
        assert.ok(true, 'recognizer.set() -> touchAction.update() after destroy() does not throw');

        // 4. Subsequent recognize() after destroy is a no-op
        hammer.recognize({
            eventType: $H.INPUT_MOVE,
            pointers: [{clientX: 90, clientY: 50}],
            distance: 40,
            deltaX: 40,
            deltaY: 0,
            direction: Hammer.DIRECTION_RIGHT,
            srcEvent: utils.createSrcEvent()
        });
        assert.equal(pan2Fired, 0, 'recognize() after destroy() is ignored');

        hammer = null;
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

        var pan2Started = 0;
        hammer.on('pan1move', function() {
            hammer.remove('pan1');
        });
        hammer.on('pan2start', function() {
            pan2Started++;
        });

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 25, 10);
        assert.strictEqual(hammer.session.curRecognizer.options.event, 'pan1', 'pan1 becomes curRecognizer on start');

        utils.dispatchTouchEvent(el, 'move', 40, 10);
        assert.equal(pan2Started, 1, 'removing active pan1 on pan1move clears curRecognizer and lets pan2 recognize');
        assert.strictEqual(hammer.session.curRecognizer.options.event, 'pan2', 'pan2 becomes new curRecognizer');
    });

    QUnit.test('Manager.recognize handles replacing or removing recognizers during callbacks without looping', function(assert) {
        assert.expect(2);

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

        // Removing a subsequent recognizer inside an earlier recognizer callback skips the removed recognizer
        hammer.destroy();
        var secondFired = 0;
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap, {event: 'tap1'}],
                [Hammer.Tap, {event: 'tap2'}, ['tap1']]
            ]
        });
        hammer.on('tap1', function() {
            hammer.remove('tap2');
        });
        hammer.on('tap2', function() {
            secondFired++;
        });

        utils.dispatchTap(el, 20, 20);
        assert.equal(secondFired, 0, 'recognizer removed earlier in the same recognize() cycle is skipped');
    });

    QUnit.test('Manager.emit stops DOM dispatch after destroy() and Recognizer.emit stops after remove()', function(assert) {
        assert.expect(2);

        // 1. Calling destroy() inside a DOM panstart listener stops subsequent pan/panright DOM events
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
            hammer = null;
        }

        // 2. Calling remove() inside a panstart listener stops subsequent pan/panright emits
        var emitted = [];
        hammer = new Hammer.Manager(el, {
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
        hammer.on('panstart pan panright', function(ev) {
            emitted.push(ev.type);
            if (ev.type === 'panstart') {
                hammer.remove('pan');
            }
        });

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 30, 10);
        assert.deepEqual(emitted, ['panstart'], 'Recognizer.emit stops emitting remaining events after manager.remove()');
    });

    QUnit.test('Manager.stop and forced stop halt recognition', function(assert) {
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

        var baseInput = {
            eventType: $H.INPUT_MOVE,
            pointers: [{clientX: 20, clientY: 0}],
            changedPointers: [{clientX: 20, clientY: 0}],
            maxPointers: 1,
            distance: 20,
            deltaX: 20,
            deltaY: 0,
            deltaTime: 50,
            direction: Hammer.DIRECTION_RIGHT,
            offsetDirection: Hammer.DIRECTION_RIGHT,
            srcEvent: utils.createSrcEvent()
        };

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
    });

    QUnit.test('Manager.recognize clears session.curRecognizer when it transitions to STATE_FAILED', function(assert) {
        var pan1Enabled = true;
        var pan2Events = [];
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
        hammer.on('pan2start', function(ev) {
            pan2Events.push(ev.type);
        });

        function move(x) {
            hammer.recognize({
                eventType: $H.INPUT_MOVE,
                pointers: [{clientX: x, clientY: 10}],
                changedPointers: [{clientX: x, clientY: 10}],
                maxPointers: 1,
                distance: x,
                deltaX: x,
                deltaY: 0,
                deltaTime: 20,
                direction: Hammer.DIRECTION_RIGHT,
                offsetDirection: Hammer.DIRECTION_RIGHT,
                srcEvent: utils.createSrcEvent()
            });
        }

        move(20);
        assert.strictEqual(hammer.session.curRecognizer, hammer.get('pan1'), 'pan1 is active curRecognizer');
        assert.deepEqual(pan2Events, [], 'pan2 blocked while pan1 is active');

        pan1Enabled = false;
        move(35);
        assert.equal(hammer.get('pan1').state, $H.STATE_FAILED, 'disabled pan1 transitions to STATE_FAILED');

        move(50);
        assert.deepEqual(pan2Events, ['pan2start'], 'pan2 starts once curRecognizer is cleared from STATE_FAILED');
        assert.strictEqual(hammer.session.curRecognizer, hammer.get('pan2'), 'pan2 becomes new curRecognizer');
    });

    QUnit.test('Manager.recognize avoids per-frame slice allocations, handles mid-cycle add and re-entrancy, and recovers on throw', function(assert) {
        var sliceCalls = 0;
        var tap1Fired = 0;
        var tap2Count = 0;
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap, {event: 'tap1'}],
                [Hammer.Tap, {event: 'tap2'}, ['tap1']]
            ]
        });
        hammer.on('tap1', function() {
            tap1Fired++;
        });

        var origSlice = Array.prototype.slice;
        hammer.recognizers.slice = function() {
            sliceCalls++;
            return origSlice.apply(this, arguments);
        };

        utils.dispatchTap(el, 20, 20);
        assert.equal(tap1Fired, 1, 'tap1 actually ran during normal recognize() cycle');
        assert.equal(sliceCalls, 0, 'normal recognize() cycle does not slice manager.recognizers');

        // Adding a brand-new (non-colliding) recognizer inside recognize() must not run in the same cycle
        var tap3Fired = 0;
        var addNewOnTap1 = true;
        hammer.on('tap1', function() {
            if (addNewOnTap1) {
                addNewOnTap1 = false;
                var tap3 = hammer.add(new Hammer.Tap({event: 'tap3'}));
                tap3.recognizeWith('tap1');
            }
        });
        hammer.on('tap3', function() {
            tap3Fired++;
        });
        utils.dispatchTap(el, 20, 20);
        assert.equal(tap3Fired, 0, 'new recognizer added via add() during recognize() does not execute in the same cycle');

        // Nested re-entrant recognize() preserves outer copy-on-write isolation
        hammer.remove('tap3');
        var nestedRuns = 0;
        var nestedAddedFired = 0;
        var triggerNested = true;
        var pt = [{clientX: 20, clientY: 20}];
        hammer.on('tap1', function() {
            if (triggerNested) {
                triggerNested = false;
                nestedRuns++;
                hammer.recognize({
                    eventType: $H.INPUT_MOVE,
                    pointers: pt,
                    changedPointers: pt,
                    maxPointers: 1,
                    distance: 0,
                    deltaX: 0,
                    deltaY: 0,
                    deltaTime: 5,
                    direction: Hammer.DIRECTION_NONE,
                    offsetDirection: Hammer.DIRECTION_NONE,
                    srcEvent: utils.createSrcEvent()
                });
                // Still inside outer recognize() after inner recognize() finished
                var tap4 = hammer.add(new Hammer.Tap({event: 'tap4'}));
                tap4.recognizeWith('tap1');
            }
        });
        hammer.on('tap4', function() {
            nestedAddedFired++;
        });
        utils.feedInput(hammer, $H.INPUT_START, pt, pt, {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_END, pt, pt, {target: el, timeStamp: 20});
        assert.equal(nestedRuns, 1, 'nested recognize() ran inside tap1 listener');
        assert.equal(nestedAddedFired, 0, 'outer recognize() remains isolated after inner recognize() returns');

        // Exception inside a listener must not leak copy-on-write depth counter
        var shouldThrow = true;
        hammer.on('tap1', function() {
            if (shouldThrow) {
                throw new Error('listener boom');
            }
        });
        hammer.on('tap2', function() {
            tap2Count++;
        });

        var caught = false;
        try {
            utils.feedInput(hammer, $H.INPUT_START, pt, pt, {target: el, timeStamp: 30});
            utils.feedInput(hammer, $H.INPUT_END, pt, pt, {target: el, timeStamp: 40});
        } catch (err) {
            caught = true;
        }
        assert.ok(caught, 'listener error propagates out of recognize()');

        // After a thrown recognize(), normal add/remove outside recognize() mutates in-place again
        shouldThrow = false;
        var origList = hammer.recognizers;
        hammer.add(new Hammer.Press());
        assert.strictEqual(hammer.recognizers, origList, 'recognizers array mutated in-place after exception recovery');
        assert.equal(tap2Count, 0, 'tap2 did not run on aborted cycle');
    });

    QUnit.test('Manager.add preserves links on re-add, detaches from old manager, set() is no-op after destroy, and undefined options keep defaults', function(assert) {
        // 1. Explicit undefined enable/touchAction options fall back to Hammer.defaults
        hammer = new Hammer(el, {enable: undefined, touchAction: undefined});
        assert.strictEqual(hammer.options.enable, true, 'explicit enable: undefined keeps default true');
        assert.strictEqual(hammer.options.touchAction, 'compute', 'explicit touchAction: undefined keeps default compute');

        // 2. Re-adding an already attached recognizer preserves recognizeWith/requireFailure links
        var tap = hammer.get('tap');
        var dt = hammer.get('doubletap');
        tap.requireFailure(dt);
        hammer.add(tap);
        assert.strictEqual(tap.canRecognizeWith(dt), true, 're-adding existing recognizer preserves recognizeWith links');
        assert.equal(tap.requireFail.length, 1, 're-adding existing recognizer preserves requireFailure links');

        // 3. Moving recognizer to a second manager detaches it cleanly from the first
        hammer2 = new Hammer.Manager(el2, {recognizers: []});
        hammer2.add(tap);
        assert.strictEqual(hammer.get('tap'), null, 'moving recognizer removes it from previous manager');
        hammer.destroy();
        hammer = null;
        assert.strictEqual(tap.manager, hammer2, 'destroying previous manager does not detach moved recognizer from new manager');

        // 4. Recognizer.set() with no args does not throw
        assert.strictEqual(tap.set(), tap, 'Recognizer.set() with undefined options returns recognizer without throwing');

        // 5. Manager.set() after destroy is a no-op and does not re-retain inputTarget
        hammer2.destroy();
        hammer2.set({inputTarget: el, touchAction: 'none'});
        assert.strictEqual(hammer2.options.inputTarget, null, 'set() after destroy does not re-retain DOM inputTarget');
        hammer2 = null;
    });

    QUnit.test('Manager.recognize handles cancelled curRecognizer, mid-loop cancel handoff, listener throws, and stop(true) precedence', function(assert) {
        // 1. Cancelled AttrRecognizer must NOT be promoted to curRecognizer; mid-loop cancel clears curRecognizer for 2-finger Press
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {pointers: 1, threshold: 5}],
                [Hammer.Press, {pointers: 2, time: 0}]
            ]
        });
        var pressCount = 0;
        hammer.on('press', function() {
            pressCount++;
        });
        var f1a = {clientX: 10, clientY: 50};
        var f1b = {clientX: 30, clientY: 50};
        var f2 = {clientX: 80, clientY: 50};
        utils.feedInput(hammer, $H.INPUT_START, [f1a], [f1a], {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, [f1b], [f1b], {target: el, timeStamp: 20});
        utils.feedInput(hammer, $H.INPUT_START, [f1b, f2], [f2], {target: el, timeStamp: 30});
        assert.equal(pressCount, 1, '2-finger Press recognizes immediately when 1-finger Pan cancels on 2nd finger down');
        hammer.destroy();

        // 2. Cancelled simultaneous AttrRecognizer is never promoted to curRecognizer when curRecognizer is null
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Rotate, {pointers: 2, enable: true}],
                [Hammer.Pinch, {pointers: 2, enable: true}, ['rotate']],
                [Hammer.Pan, {pointers: 1, threshold: 5}]
            ]
        });
        var panStarts = 0;
        hammer.on('panstart', function() {
            panStarts++;
        });
        utils.feedInput(hammer, $H.INPUT_START, [f1a, f2], [f1a, f2], {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{clientX: 10, clientY: 40}, {clientX: 110, clientY: 60}], [{clientX: 110, clientY: 60}], {target: el, timeStamp: 20});
        hammer.get('rotate').set({enable: false});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{clientX: 40, clientY: 40}], [{clientX: 40, clientY: 40}], {target: el, timeStamp: 30});
        assert.equal(panStarts, 1, 'cancelled Pinch is not promoted to curRecognizer and does not block 1-finger Pan');
        hammer.destroy();

        // 3. Throwing in a gesture listener still records curRecognizer and updates session.prevInput
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {event: 'panA', threshold: 20}],
                [Hammer.Pan, {event: 'panB', threshold: 5}]
            ]
        });
        var panAStarts = 0;
        hammer.on('panBstart', function() {
            throw new Error('panB boom');
        });
        hammer.on('panAstart', function() {
            panAStarts++;
        });
        utils.feedInput(hammer, $H.INPUT_START, [{clientX: 0, clientY: 0}], [{clientX: 0, clientY: 0}], {target: el, timeStamp: 10});
        try {
            utils.feedInput(hammer, $H.INPUT_MOVE, [{clientX: 10, clientY: 0}], [{clientX: 10, clientY: 0}], {target: el, timeStamp: 20});
        } catch (e) {}
        assert.strictEqual(hammer.session.curRecognizer, hammer.get('panB'), 'curRecognizer is recorded even if start listener throws');
        assert.ok(hammer.session.prevInput !== null, 'session.prevInput updated even if listener throws');
        utils.feedInput(hammer, $H.INPUT_MOVE, [{clientX: 30, clientY: 0}], [{clientX: 30, clientY: 0}], {target: el, timeStamp: 30});
        assert.equal(panAStarts, 0, 'exclusive panA stays blocked by panB after panBstart threw');
        hammer.destroy();

        // 4. Calling stop() after stop(true) does not downgrade FORCED_STOP; disabling recognizer inside panstart halts pan/panright
        hammer = new Hammer.Manager(el, {
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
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
        utils.feedInput(hammer, $H.INPUT_START, [{clientX: 0, clientY: 0}], [{clientX: 0, clientY: 0}], {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{clientX: 20, clientY: 0}], [{clientX: 20, clientY: 0}], {target: el, timeStamp: 20});
        assert.equal(hammer.session.stopped, $H.FORCED_STOP, 'stop() does not downgrade FORCED_STOP');
        assert.deepEqual(seen, ['panstart-1', 'panstart-2'], 'FORCED_STOP prevents subsequent pan/panright emits');

        hammer.destroy();
        hammer = new Hammer.Manager(el, {
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
        seen = [];
        hammer.on('panstart pan panright', function(ev) {
            seen.push(ev.type);
            if (ev.type === 'panstart') {
                hammer.get('pan').set({enable: false});
            }
        });
        utils.feedInput(hammer, $H.INPUT_START, [{clientX: 0, clientY: 0}], [{clientX: 0, clientY: 0}], {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{clientX: 20, clientY: 0}], [{clientX: 20, clientY: 0}], {target: el, timeStamp: 20});
        assert.deepEqual(seen, ['panstart'], 'disabling recognizer inside panstart halts subsequent pan/panright emits');
    });
})();
