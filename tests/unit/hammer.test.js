import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { utils } from '../helpers/utils.js';

var el, el2,
    hammer, hammer2;

describe('Tests', function() {
    beforeEach(function() {
            el = utils.createHitArea();
            el2 = utils.createHitArea();
        });

    afterEach(function() {
            if (hammer) {
                hammer.destroy();
                hammer = null;
            }
            if (hammer2) {
                hammer2.destroy();
                hammer2 = null;
            }
        });

    it('Hammer/Manager constructors, defaults, options immutability, and recognizer add/replace/remove', function() {
        // 1. Hammer shortcut respects Hammer.defaults and custom options
        var origTouchAction = Hammer.defaults.touchAction;
        Hammer.defaults.touchAction = 'pan-y';
        try {
            hammer = Hammer(el);
            expect(hammer instanceof Hammer.Manager, 'returns an instance of Manager').toBeTruthy();
            expect(hammer.touchAction.actions, 'uses default touchAction').toBe('pan-y');
            expect(hammer.recognizers.length, 'Hammer() attaches default preset recognizers').toBe(Hammer.defaults.preset.length);
            expect(hammer.get('quickscale').options.enable, 'quickscale disabled by default in preset').toBe(false);
            expect(hammer.get('pan').requireFail, 'preset pan requires quickscale failure').toContain(hammer.get('quickscale'));
            expect(hammer.get('press').requireFail, 'preset press requires quickscale failure').toContain(hammer.get('quickscale'));
        } finally {
            Hammer.defaults.touchAction = origTouchAction;
        }
        hammer.destroy();

        // 2. Options object is not mutated; frozen options work
        var sharedOptions = {touchAction: 'none'};
        hammer = new Hammer(el, sharedOptions);
        expect(hammer.touchAction.actions, 'applies custom touchAction option').toBe('none');
        expect(sharedOptions.recognizers, 'caller options object is not mutated with default recognizers').toBe(undefined);

        var frozenOptions = Object.freeze({touchAction: 'pan-y'});
        hammer2 = new Hammer(el2, frozenOptions);
        expect(hammer2.recognizers.length > 0, 'frozen options object attaches default preset recognizers').toBeTruthy();
        expect(hammer2.options.touchAction, 'frozen option values are preserved').toBe('pan-y');
        hammer2.destroy();

        // 3. Hammer.Manager starts empty; recognizers: false disables presets
        hammer2 = new Hammer.Manager(el2, {});
        expect(hammer2.recognizers.length, 'Hammer.Manager() starts with no recognizers').toBe(0);
        hammer2.destroy();

        hammer2 = new Hammer(el2, {recognizers: false});
        expect(hammer2.recognizers.length, 'Hammer(el, {recognizers: false}) disables default recognizers').toBe(0);
        hammer2.destroy();

        // 4. Replacing same recognizer type
        var presetLen = hammer.recognizers.length;
        hammer.add(new Hammer.Tap({time: 1337}));
        expect(hammer.recognizers.length, 'adding same recognizer type replaces old recognizer').toBe(presetLen);
        expect(hammer.get('tap').options.time, 'replacement recognizer options applied').toBe(1337);
        hammer.destroy();

        // 5. Manager.remove supports arrays and ignores unknown recognizers
        hammer = new Hammer.Manager(el, {
            recognizers: [[Hammer.Swipe], [Hammer.Tap], [Hammer.Press]]
        });
        hammer.remove('doesnotexist');
        expect(hammer.recognizers.length, 'removing unknown recognizer does not remove existing recognizers').toBe(3);

        hammer.remove(['tap', 'press']);
        expect(hammer.recognizers.length, 'remove() accepts array of recognizer names').toBe(1);
        expect(!!hammer.get('swipe'), 'remaining recognizer untouched').toBeTruthy();
    });

    it('Hammer.Manager accepts recognizers as arrays, wires forward refs, and supports preset overrides', function() {
        expect.assertions(9);

        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Swipe],
                [Hammer.Pinch],
                [Hammer.Rotate],
                [Hammer.Pan, {direction: Hammer.DIRECTION_UP}, ['swipe', 'pinch'], ['rotate']]
            ]
        });
        expect(hammer.recognizers.length).toBe(4);

        var recognizerActual = hammer.recognizers[3];
        expect(recognizerActual.options.direction).toBe(Hammer.DIRECTION_UP);
        expect(Object.keys(recognizerActual.simultaneous).length).toBe(2);
        expect(recognizerActual.requireFail.length).toBe(1);
        hammer.destroy();

        // Forward references in options.recognizers (doubletap listed before tap and press)
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap, {event: 'doubletap', taps: 2}, ['tap'], ['press']],
                [Hammer.Tap],
                [Hammer.Press]
            ]
        });
        expect(hammer.get('doubletap').canRecognizeWith(hammer.get('tap')), 'forward recognizeWith reference resolved').toBe(true);
        expect(hammer.get('doubletap').requireFail[0], 'forward requireFailure reference resolved').toBe(hammer.get('press'));
        hammer.destroy();

        // Overriding a default preset recognizer via preset.concat(...) replaces cleanly without throwing or leaking links
        hammer = new Hammer(el, {
            recognizers: Hammer.defaults.preset.concat([
                [Hammer.Pan, {direction: Hammer.DIRECTION_ALL}]
            ])
        });
        expect(hammer.get('pan').options.direction, 'override replaces preset pan direction').toBe(Hammer.DIRECTION_ALL);
        expect(Object.keys(hammer.get('swipe').simultaneous).length, 'displaced preset pan does not pollute swipe.simultaneous').toBe(0);
        expect(hammer.touchAction.actions, 'TouchAction computes from replacement pan').toBe('none');
    });

    it('Manager cssProps applies, updates, restores on destroy/disable, and handles unsupported props and document targets', function() {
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
                expect(el.style[prop], 'check if ' + name + ' is restored on destroy').toBe(beforeCssProps[name]);
            }
        });

        // 2. Unsupported cssProps do not write "undefined" key
        hammer = Hammer(el, {cssProps: {unsupportedFakeCssProp: 'none'}});
        expect(!('undefined' in el.style), 'element.style does not get an "undefined" property').toBeTruthy();
        expect(!('undefined' in hammer.oldCssProps), 'oldCssProps does not store an "undefined" key').toBeTruthy();
        hammer.destroy();
        expect(!('undefined' in el.style), 'element.style still has no "undefined" property after destroy').toBeTruthy();

        // 3. set({cssProps}) updates and restores styles
        var userSelectProp = Hammer.prefixed(el.style, 'userSelect');
        if (userSelectProp) {
            el.style[userSelectProp] = 'text';
        }
        hammer = new Hammer.Manager(el, {recognizers: []});
        if (userSelectProp) {
            expect(el.style[userSelectProp], 'initial cssProps applies userSelect: none').toBe('none');
        }

        hammer.set({cssProps: {userSelect: 'all'}});
        if (userSelectProp) {
            expect(el.style[userSelectProp], 'set({cssProps}) applies new userSelect value').toBe('all');
        }

        hammer.set({cssProps: {}});
        if (userSelectProp) {
            expect(el.style[userSelectProp], 'set({cssProps: {}}) restores original userSelect value').toBe('text');
        }

        hammer.set({cssProps: {userSelect: 'none'}});
        hammer.set({cssProps: false});
        expect(hammer.options.cssProps, 'set({cssProps: false}) updates option').toBe(false);
        if (userSelectProp) {
            expect(el.style[userSelectProp], 'set({cssProps: false}) restores original CSS property').toBe('text');
        }

        // 4. Manager works on document without .style
        var docManager = new Hammer.Manager(document, {recognizers: []});
        expect(docManager instanceof Hammer.Manager, 'Manager works on document without .style').toBeTruthy();
        docManager.destroy();
    });

    it('Manager.set updates touchAction, rebinds/resets inputTarget, and detects input on target', function() {
        expect.assertions(5);

        hammer = new Hammer.Manager(el, {recognizers: [[Hammer.Tap]]});
        var taps = utils.recordEvents(hammer, 'tap');

        hammer.set({touchAction: 'none'});
        expect(hammer.touchAction.actions, 'set({touchAction}) updates touchAction').toBe('none');

        hammer.set({inputTarget: el2});
        expect(hammer.input.target, 'set({inputTarget: el2}) rebinds input target').toBe(el2);
        utils.dispatchTap(el2, 20, 20);
        expect(taps.length, 'detects tap dispatched on alternate inputTarget').toBe(1);

        hammer.set({inputTarget: null});
        expect(hammer.options.inputTarget, 'set({inputTarget: null}) reverts option to manager.element').toBe(el);
        expect(hammer.input.target, 'set({inputTarget: null}) rebinds input target to manager.element').toBe(el);
    });

    it('Manager.destroy clears DOM references and session.prevInput, halts JS listeners, detaches recognizers, and is idempotent', function() {
        expect.assertions(7);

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

        expect(secondCalled, 'Manager.emit stops invoking remaining JS listeners after destroy()').toBe(0);
        expect(tapRec.manager, 'Manager.destroy detaches recognizers and clears recognizer.manager').toBe(null);
        expect(hammer.element, 'destroy clears manager.element').toBe(null);
        expect(hammer.input, 'destroy clears manager.input').toBe(null);
        expect(hammer.options.inputTarget, 'destroy clears manager.options.inputTarget').toBe(null);
        expect(hammer.session.prevInput, 'destroy inside gesture handler does not re-attach session.prevInput').toBe(undefined);

        hammer.destroy();
        expect(true, 'calling destroy a second time does not throw').toBeTruthy();
    });

    it('Manager.remove and Manager.destroy reset pending timers, halt active recognition, and guard touchAction', function() {
        expect.assertions(5);
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        try {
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
            expect(press.manager, 'remove() clears recognizer.manager').toBe(null);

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
            expect(pan2Events.length, 'destroy() inside a listener halts remaining recognizers in the active cycle').toBe(0);

            // 3. Updating touchAction / recognizer options after destroy does not throw
            press2.set({enable: false});
            expect(true, 'recognizer.set() -> touchAction.update() after destroy() does not throw').toBeTruthy();

            // 4. Subsequent recognize() after destroy is a no-op
            hammer.recognize(utils.createInputData({
                pointers: [{clientX: 90, clientY: 50}],
                distance: 40,
                deltaX: 40
            }));
            expect(pan2Events.length, 'recognize() after destroy() is ignored').toBe(0);

            vi.advanceTimersByTime(60);
            expect(pressFired, 'pending press timers were cancelled by remove() and destroy()').toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });

    it('Manager.remove unblocks sibling recognizers when removing an active recognizer mid-gesture', function() {
        expect.assertions(3);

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
        expect(hammer.get('pan1').state, 'pan1 becomes active on start').toBe($H.STATE_BEGAN);

        utils.dispatchTouchEvent(el, 'move', 40, 10);
        expect(pan2Events.length, 'removing active pan1 on pan1move lets pan2 recognize').toBe(1);
        expect(hammer.get('pan2').state, 'pan2 becomes active after pan1 removal').toBe($H.STATE_BEGAN);
    });

    it('Manager.emit and Recognizer.emit halt remaining emits after destroy(), remove(), or disabling recognizer', function() {
        expect.assertions(3);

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
            expect(domEventsSeen, 'no further DOM events dispatched after destroy() in panstart listener').toEqual(['panstart']);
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
        expect(emitted, 'Recognizer.emit stops emitting remaining events after manager.remove()').toEqual(['panstart']);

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
        expect(emitted, 'disabling recognizer inside panstart halts subsequent pan/panright emits').toEqual(['panstart']);
    });

    it('Manager.stop and forced stop halt recognition and do not downgrade FORCED_STOP', function() {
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
        expect(events, 'stop(true) halts remaining recognizers immediately').toEqual(['pan1start']);
        expect(hammer.get('pan1').state, 'stop(true) resets active recognizer state to STATE_POSSIBLE').toBe($H.STATE_POSSIBLE);

        // Subsequent recognize() calls are ignored while session.stopped is set
        hammer.recognize(baseInput);
        expect(events, 'recognize() exits early when session is stopped').toEqual(['pan1start']);

        // Non-forced stop sets STOP flag
        hammer.session = {};
        hammer.stop();
        expect(hammer.session.stopped, 'stop() sets STOP flag on session').toBe($H.STOP);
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
        expect(hammer.session.stopped, 'stop() does not downgrade FORCED_STOP').toBe($H.FORCED_STOP);
        expect(seen, 'FORCED_STOP prevents subsequent pan/panright emits').toEqual(['panstart-1', 'panstart-2']);
    });

    it('Manager.recognize updates blocking across STATE_FAILED, mid-loop cancel, simultaneous cancel, and listener throws', function() {
        // 1. Blocking clears when transitioning to STATE_FAILED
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
        expect(hammer.get('pan1').state, 'pan1 is active').toBe($H.STATE_BEGAN);
        expect(pan2Events, 'pan2 blocked while pan1 is active').toEqual([]);

        pan1Enabled = false;
        movePan(35);
        expect(hammer.get('pan1').state, 'disabled pan1 transitions to STATE_FAILED').toBe($H.STATE_FAILED);

        movePan(50);
        expect(pan2Events, 'pan2 starts once pan1 fails').toEqual(['pan2start']);
        expect(hammer.get('pan2').state, 'pan2 becomes active and stays changed').toBe($H.STATE_BEGAN | $H.STATE_CHANGED);
        hammer.destroy();

        // 2. Cancelled AttrRecognizer does not block 2-finger Press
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
        expect(pressEvents.length, '2-finger Press recognizes immediately when 1-finger Pan cancels on 2nd finger down').toBe(1);
        hammer.destroy();

        // 3. Cancelled simultaneous AttrRecognizer does not block 1-finger Pan
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Rotate, {pointers: 2, enable: true}],
                [Hammer.Pinch, {pointers: 2, enable: true}, ['rotate']],
                [Hammer.Pan, {pointers: 1, threshold: 5}]
            ]
        });
        var panStarts = utils.recordEvents(hammer, 'panstart');
        utils.feedInput(hammer, $H.INPUT_START, [f1a, f2], [f1a, f2], {target: el, timeStamp: 10});
        var f1m = {pointerId: 1, clientX: 10, clientY: 40};
        var f2m = {pointerId: 2, clientX: 110, clientY: 60};
        utils.feedInput(hammer, $H.INPUT_MOVE, [f1m, f2m], [f2m], {target: el, timeStamp: 20});
        hammer.get('rotate').set({enable: false});
        utils.feedInput(hammer, $H.INPUT_END, [f1m, f2m], [f2m], {target: el, timeStamp: 25});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{pointerId: 1, clientX: 40, clientY: 40}], null, {target: el, timeStamp: 30});
        utils.feedInput(hammer, $H.INPUT_END, [{pointerId: 1, clientX: 40, clientY: 40}], null, {target: el, timeStamp: 35});
        expect(panStarts.length, 'ended Pinch after disabled Rotate does not block 1-finger Pan').toBe(1);
        // Removing a foreign recognizer instance not attached to this manager is a safe no-op
        var foreignRec = new Hammer.Tap({event: 'foreign'});
        expect(hammer.remove(foreignRec)).toBe(hammer);
        hammer.destroy();

        // 4. Disabling one simultaneous recognizer keeps the still-active sibling blocking exclusive recognizers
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
        expect(hammer.get('panC').state, 'disabling panB keeps simultaneous panC active').toBe($H.STATE_BEGAN);
        utils.feedPoint(hammer, $H.INPUT_MOVE, 30, 0, {target: el, timeStamp: 30});
        expect(hammer.get('panA').state, 'exclusive panA stays blocked while panC is active').toBe($H.STATE_POSSIBLE);
        expect(hammer.get('panC').state & $H.STATE_CHANGED, 'panC continues panning cleanly').toBeTruthy();
        hammer.stop(true);
        expect(hammer.get('panC').state, 'stop(true) resets active recognizer state to STATE_POSSIBLE').toBe($H.STATE_POSSIBLE);
        hammer.destroy();

        // 5. Blocked recognizer resets state to STATE_POSSIBLE so requireFailure dependents are not wedged
        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {event: 'panA', threshold: 5}],
                [Hammer.Press, {event: 'pressC', time: 0, threshold: 9}],
                [Hammer.Pan, {event: 'dep', threshold: 10}, ['panA'], ['pressC']]
            ]
        });
        // panA starts past 5px once pressC is invalidated past 9px; on the next move blocked pressC resets to STATE_POSSIBLE and unblocks dep
        var depStarts = utils.recordEvents(hammer, 'depstart');
        utils.feedPoint(hammer, $H.INPUT_START, 0, 0, {target: el, timeStamp: 10});
        expect(hammer.get('pressC').state, 'pressC begins synchronously on start').toBe($H.STATE_BEGAN);
        utils.feedPoint(hammer, $H.INPUT_MOVE, 15, 0, {target: el, timeStamp: 20});
        expect(hammer.get('pressC').state, 'pressC invalidated past 9px').toBe($H.STATE_CANCELLED);
        utils.feedPoint(hammer, $H.INPUT_MOVE, 30, 0, {target: el, timeStamp: 30});
        expect(hammer.get('pressC').state, 'blocked pressC resets state to STATE_POSSIBLE').toBe($H.STATE_POSSIBLE);
        expect(depStarts, 'requireFailure dependent unblocks once blocked pressC resets').toEqual(['depstart']);
    });

    it('preserves !important cssProps, LIFO set({cssProps}), add idempotency/move, mid-emit off(), and multi-remove in recognize()', function() {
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
            expect(el.style.getPropertyValue('touch-action'), 'TouchAction overrides cssProps.touchAction on init').toBe('none');
        }
        hammer.set({cssProps: false});
        if (userSelectProp) {
            expect(el.style.getPropertyValue($H.toKebabCase(userSelectProp)), 'set({cssProps: false}) restores original value').toBe('text');
            expect(el.style.getPropertyPriority($H.toKebabCase(userSelectProp)), 'set({cssProps: false}) preserves !important priority').toBe('important');
        }
        if ($H.PREFIXED_TOUCH_ACTION) {
            expect(el.style.getPropertyValue('touch-action'), 'set({cssProps: false}) keeps TouchAction applied via LIFO re-apply').toBe('none');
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
            expect(p1.canRecognizeWith(p2), 're-adding attached recognizer is a no-op that preserves links').toBe(true);
            expect(mgrA.recognizers.length, 're-adding attached recognizer does not duplicate it').toBe(2);

            mgrB.add(p1);
            expect(mgrA.recognizers.length, 'moving recognizer to another manager detaches it from old manager').toBe(1);
            expect(p1.manager, 'moved recognizer points to new manager').toBe(mgrB);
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
        expect(called, 'listener unsubscribed via off() during emit() is not invoked').toEqual(['first']);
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
        expect(seen, 'trailing recognizer r3 still runs after removing r0 and r1 mid-cycle').toEqual(['r2', 'r3']);
    });
});
