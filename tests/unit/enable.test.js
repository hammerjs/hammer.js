import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { utils } from '../helpers/utils.js';

var el, hammer, managers;

function track(mgr) {
    managers.push(mgr);
    return mgr;
}

describe('Test recognizer enable', function() {
    beforeEach(function() {
            el = utils.createHitArea();
            managers = [];
            hammer = track(new Hammer.Manager(el, {recognizers: []}));
        });

    afterEach(function() {
            while (managers.length) {
                managers.pop().destroy();
            }
            hammer = null;
        });

    it('enables and disables via constructor, manager.set, and recognizer.set (boolean or function)', function() {
        var count = 0;
        hammer.on('tap', function() {
            count++;
        });

        // 1. Recognizer disabled via constructor parameter
        hammer.add(new Hammer.Tap({enable: false}));
        utils.dispatchTap(el, 50, 50);
        expect(count, 'constructor enable: false blocks tap').toBe(0);

        // 2. Manager-level enable: false blocks enabled recognizer
        hammer.get('tap').set({enable: true});
        hammer.set({enable: false});
        utils.dispatchTap(el, 50, 50);
        expect(count, 'manager enable: false blocks tap').toBe(0);

        // 3. Re-enabling manager lets tap fire, then toggling recognizer via boolean and function
        hammer.set({enable: true});
        utils.dispatchTap(el, 50, 50);
        expect(count, 'initially enabled tap fires').toBe(1);

        hammer.get('tap').set({enable: false});
        utils.dispatchTap(el, 50, 50);
        expect(count, 'disabled via boolean set').toBe(1);

        var canRecognizeTap = false;
        hammer.get('tap').set({
            enable: function() {
                return canRecognizeTap;
            }
        });
        utils.dispatchTap(el, 50, 50);
        expect(count, 'disabled via function set').toBe(1);

        canRecognizeTap = true;
        utils.dispatchTap(el, 50, 50);
        expect(count, 're-enabled via function set').toBe(2);
    });

    it('enable constructor callback toggles recognition and receives recognizer and optional input', function() {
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
        expect(seenCalls.length, 'enable callback invoked during add()').toBe(1);
        expect(seenCalls[0].recognizer, 'receives recognizer on add()').toBe(tap);
        expect(seenCalls[0].input, 'input is undefined during initial touchAction compute').toBe(undefined);

        utils.dispatchTap(el, 50, 50);
        expect(count, 'callback returning false blocks tap').toBe(0);
        expect(seenCalls.length >= 2 && seenCalls[1].recognizer === tap && !!seenCalls[1].input, 'enable callback receives recognizer and input object during recognition').toBeTruthy();

        canRecognize = true;
        utils.dispatchTap(el, 50, 50);
        expect(count, 'callback returning true enables tap').toBe(1);
    });

    it('disabling manager mid-gesture cancels pending timers and resets active recognizers', function() {
        expect.assertions(3);
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        try {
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
            vi.advanceTimersByTime(60);
            expect(pressEvents.length, 'pending press timer cancelled when manager is disabled via set({enable: false})').toBe(0);

            hammer.set({enable: true});
            utils.dispatchTouchEvent(el, 'start', 10, 10);
            utils.dispatchTouchEvent(el, 'move', 30, 10);
            expect(panEvents, 'first pan starts normally').toEqual(['panstart']);

            hammer.set({enable: false});
            utils.dispatchTouchEvent(el, 'end', 30, 10);

            panEvents.length = 0;
            hammer.set({enable: true});
            utils.dispatchTouchEvent(el, 'start', 10, 10);
            utils.dispatchTouchEvent(el, 'move', 30, 10);
            utils.dispatchTouchEvent(el, 'end', 30, 10);
            expect(panEvents, 'pan recognizer resets cleanly so next gesture emits panstart').toEqual(['panstart', 'panend']);
        } finally {
            vi.useRealTimers();
        }
    });

    it('statically disabled recognizer exits without reading or cloning inputData properties', function() {
        expect.assertions(2);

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

        expect(pan.state, 'disabled recognizer transitions to STATE_FAILED').toBe($H.STATE_FAILED);
        expect(getterReads, 'inputData was not cloned while enable is false').toBe(0);
    });

    it('dynamic enable: () => false and manager.stop(true) cancel Press/Tap timers and prevent TouchInput mid-gesture resume', function() {
        expect.assertions(4);
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        try {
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

            expect(panEvents, 'TouchInput does not resume mid-gesture after reset by dynamic enable').toEqual([]);

            vi.advanceTimersByTime(60);
            expect(pressEvents.length, 'dynamic enable: () => false prevents pending Press timer from firing').toBe(0);
            expect(stopPressEvents.length, 'manager.stop(true) cancels pending Press timer').toBe(0);
            expect(stopTapEvents.length, 'manager.stop(true) cancels pending delayed Tap timer').toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });

    it('Input.domHandler resets only once while disabled, prevents ghost taps, and clears store on static disable', function() {
        expect.assertions(6);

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

        // Manager starts disabled (_wasDisabled = true), so pointerdown events while still disabled skip redundant reset()
        el.dispatchEvent(utils.createPointerEvent('start', 10, 10, 1, {pointerType: 'mouse'}));
        el.dispatchEvent(utils.createPointerEvent('start', 20, 10, 1, {pointerType: 'mouse'}));
        el.dispatchEvent(utils.createPointerEvent('start', 30, 10, 1, {pointerType: 'mouse'}));
        expect(resetCalls, 'repeated pointerdown events while already constructed disabled skip redundant reset').toBe(0);

        // Re-enabling, starting a pointer, and disabling again triggers a single reset and prevents ghost tap
        enabled = true;
        el.dispatchEvent(utils.createPointerEvent('start', 10, 10, 2, {pointerType: 'mouse'}));
        expect(mgr.input.store.length, 'pointer tracked after re-enabling').toBe(1);

        enabled = false;
        window.dispatchEvent(utils.createPointerEvent('end', 10, 10, 2, {pointerType: 'mouse'}));
        el.dispatchEvent(utils.createPointerEvent('start', 30, 10, 2, {pointerType: 'mouse'}));
        expect(resetCalls, 'disabling an active manager resets input once and ignores subsequent disabled events').toBe(1);
        expect(mgr.input.store.length, 're-disabling clears the active pointer from store').toBe(0);

        enabled = true;
        window.dispatchEvent(utils.createPointerEvent('end', 30, 10, 2, {pointerType: 'mouse'}));
        expect(tapEvents.length, 'orphan pointerup after re-enable does not emit a ghost tap').toBe(0);

        // Static set({enable: false}) clears active store immediately
        el.dispatchEvent(utils.createPointerEvent('start', 10, 10, 3, {pointerType: 'touch', isPrimary: true}));
        mgr.set({enable: false});
        expect(mgr.input.store.length, 'set({enable: false}) resets input store immediately').toBe(0);
    });

    it('restores touch-action and downgrades non-native touch listeners when dynamic enable() flips false after stop()', function() {
        var localEl = utils.createHitArea();
        var enabled = true;
        var mgr = track(new Hammer.Manager(localEl, {
            inputClass: Hammer.PointerEventInput,
            touchAction: 'none',
            enable: function() { return enabled; },
            recognizers: [[Hammer.Pan]]
        }));
        if ($H.PREFIXED_TOUCH_ACTION) {
            expect(localEl.style.touchAction).toBe('none');
        }
        mgr.stop(true);
        enabled = false;
        localEl.dispatchEvent(utils.createPointerEvent('start', 10, 10, 1, {isPrimary: true}));
        expect(mgr.touchAction.actions, 'touchAction cleared even though session was already stopped').toBe('');
        if ($H.PREFIXED_TOUCH_ACTION) {
            expect(localEl.style.touchAction, 'inline touch-action restored after post-stop dynamic disable').toBe('');
        }

        // Re-enabling dynamic predicate restores inline touch-action on the next input event
        enabled = true;
        localEl.dispatchEvent(utils.createPointerEvent('start', 10, 10, 2, {isPrimary: true}));
        window.dispatchEvent(utils.createPointerEvent('end', 10, 10, 2, {isPrimary: true}));
        expect(mgr.touchAction.actions, 'touchAction restored when dynamic enable() flips back to true').toBe('none');
        if ($H.PREFIXED_TOUCH_ACTION) {
            expect(localEl.style.touchAction, 'inline touch-action re-applied on dynamic re-enable').toBe('none');
        }

        // Same on non-native document TouchInput
        var docEnabled = true;
        var docMgr = track(new Hammer.Manager(document, {
            inputClass: Hammer.TouchInput,
            touchAction: 'none',
            enable: function() { return docEnabled; },
            recognizers: [[Hammer.Pan]]
        }));
        expect(docMgr.input._touchOpts).toEqual({passive: false});
        docMgr.stop(true);
        docEnabled = false;
        var t = {identifier: 1, clientX: 10, clientY: 10, target: el};
        docMgr.input.domHandler({type: 'touchstart', touches: [t], changedTouches: [t], target: el});
        expect(docMgr.input._touchOpts, 'document TouchInput downgrades to passive after post-stop dynamic disable').toEqual({passive: true});
        docEnabled = true;
        docMgr.input.domHandler({type: 'touchstart', touches: [t], changedTouches: [t], target: el});
        docMgr.input.domHandler({type: 'touchend', touches: [], changedTouches: [t], target: el});
        expect(docMgr.input._touchOpts, 'document TouchInput re-upgrades to passive:false on dynamic re-enable').toEqual({passive: false});
    });
});
