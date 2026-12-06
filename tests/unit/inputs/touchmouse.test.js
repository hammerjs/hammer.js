import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, manager, input;

function emitTM(tm, mgr, type, pType, ptrs, changed, src) {
    tm.handler(mgr, type, {
        pointerType: pType,
        pointers: ptrs,
        changedPointers: changed || ptrs,
        srcEvent: src || ptrs[0] || {}
    });
}

describe('Input: TouchMouseInput', function() {
    beforeEach(function() {
            el = utils.createHitArea();
        });

    afterEach(function() {
            if (input) {
                input.destroy();
                input = null;
            }
            if (manager) {
                manager.destroy();
                manager = null;
            }
        });

    it('deduplicates synthetic mouse events near touches, respects sourceCapabilities, and forwards genuine mouse', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.TouchMouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        });

        var touchPointer = {identifier: 1, clientX: 100, clientY: 100};
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_TOUCH, [touchPointer]);
        emitTM(input, manager, $H.INPUT_END, $H.INPUT_TYPE_TOUCH, [touchPointer]);
        expect(calls.length, 'touch events forwarded').toBe(2);

        // Synthetic mouse event within DEDUP_DISTANCE (25px) suppressed
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_MOUSE, [{clientX: 110, clientY: 110}]);
        expect(calls.length, 'synthetic mouse event within 25px suppressed').toBe(2);

        // Genuine mouse event far away (> 25px) passes through
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_MOUSE, [{clientX: 250, clientY: 250}]);
        expect(calls.length, 'distant mouse event forwarded').toBe(3);
        expect(calls[2].pointerType, 'forwarded event keeps mouse pointerType').toBe($H.INPUT_TYPE_MOUSE);

        // Expired touch records pruned by timestamp without timers
        input.lastTouches.forEach(function(entry) {
            entry.t -= $H.DEDUP_TIMEOUT + 1;
        });
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_MOUSE, [{clientX: 110, clientY: 110}]);
        expect(calls.length, 'mouse event passes once dedup timestamp expires').toBe(4);
        expect(input.lastTouches.length, 'expired lastTouches entries pruned').toBe(0);

        input.destroy();
        input = null;

        // sourceCapabilities.firesTouchEvents: true suppresses mouse tap; false allows immediate click even at recent touch coords
        manager.destroy();
        manager = new Hammer(el, {inputClass: Hammer.TouchMouseInput});
        var tapCount = 0;
        manager.on('tap', function() {
            tapCount++;
        });
        utils.dispatchRawTap(el, 50, 50);
        expect(tapCount, 'initial touch tap recognized').toBe(1);

        utils.dispatchMouseEvent(el, 'mousedown', 50, 50, {sourceCapabilities: {firesTouchEvents: true}});
        utils.dispatchMouseEvent(window, 'mouseup', 50, 50, {which: 0, sourceCapabilities: {firesTouchEvents: true}});
        expect(tapCount, 'mouse event with firesTouchEvents=true is ignored').toBe(1);

        utils.dispatchMouseEvent(el, 'mousedown', 50, 50, {sourceCapabilities: {firesTouchEvents: false}});
        utils.dispatchMouseEvent(window, 'mouseup', 50, 50, {which: 0, sourceCapabilities: {firesTouchEvents: false}});
        expect(tapCount, 'mouse event with firesTouchEvents=false is recognized immediately even at recent touch coords').toBe(2);
    });

    it('resets child MouseInput on suppressed synthetic mousedown so blur emits no phantom cancel', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.TouchMouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        });

        var touchObj = {identifier: 1, clientX: 50, clientY: 50, target: el};
        input.touch.handler({type: 'touchstart', touches: [touchObj], changedTouches: [touchObj], target: el});
        input.touch.handler({type: 'touchend', touches: [], changedTouches: [touchObj], target: el});

        // Case 1: Synthetic mousedown suppressed via sourceCapabilities.firesTouchEvents
        input.mouse.handler({type: 'mousedown', button: 0, which: 1, clientX: 50, clientY: 50, sourceCapabilities: {firesTouchEvents: true}});
        expect(input.mouse.pressed, 'child MouseInput.pressed reset when firesTouchEvents mousedown is suppressed').toBe(false);
        calls = [];
        input.mouse.handler({type: 'blur'});
        expect(calls.length, 'window blur after suppressed firesTouchEvents mousedown emits no phantom INPUT_CANCEL').toBe(0);

        // Case 2: Synthetic mousedown suppressed via coordinate dedup without sourceCapabilities
        input.mouse.handler({type: 'mousedown', button: 0, which: 1, clientX: 52, clientY: 52});
        expect(input.mouse.pressed, 'child MouseInput.pressed reset when deduped mousedown is suppressed').toBe(false);
        calls = [];
        input.mouse.handler({type: 'blur'});
        expect(calls.length, 'window blur after coordinate-deduped mousedown emits no phantom INPUT_CANCEL').toBe(0);
    });

    it('preserves active mouse drag crossing recent touch, suppresses synthetic mouse under pointerTypes: [mouse], and shares disabled state', function() {
        // 1. Active mouse drag crossing within 25px of a recent touch is not aborted
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
        var panEvents = utils.recordEvents(manager, 'panstart panmove panend');

        var t = {identifier: 1, clientX: 100, clientY: 100, target: el};
        manager.input.touch.handler({type: 'touchstart', touches: [t], changedTouches: [t], target: el});
        manager.input.touch.handler({type: 'touchend', touches: [], changedTouches: [t], target: el});

        var noop = function() {};
        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 250, clientY: 100, target: el, preventDefault: noop});
        manager.input.mouse.handler({type: 'mousemove', button: 0, buttons: 1, which: 1, clientX: 200, clientY: 100, target: el, preventDefault: noop});
        manager.input.mouse.handler({type: 'mousemove', button: 0, buttons: 1, which: 1, clientX: 102, clientY: 100, target: el, preventDefault: noop});
        manager.input.mouse.handler({type: 'mouseup', button: 0, buttons: 0, which: 1, clientX: 102, clientY: 100, target: el, preventDefault: noop});

        expect(panEvents, 'active mouse drag crossing recent touch coordinates is not aborted').toEqual(['panstart', 'panmove', 'panend']);
        expect(manager.input._activeMouse, '_activeMouse resets after mouseup').toBe(false);
        manager.destroy();

        // 2. pointerTypes: ['mouse'] still records touch coords to suppress synthetic mouse events
        var taps = 0;
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            pointerTypes: ['mouse'],
            recognizers: [[Hammer.Tap]]
        });
        manager.on('tap', function() {
            taps++;
        });
        manager.input.touch.handler({type: 'touchstart', touches: [t], changedTouches: [t], target: el});
        manager.input.touch.handler({type: 'touchend', touches: [], changedTouches: [t], target: el});
        expect(taps, 'touch tap blocked by pointerTypes: ["mouse"]').toBe(0);

        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 100, clientY: 100, target: el});
        manager.input.mouse.handler({type: 'mouseup', button: 0, buttons: 0, which: 1, clientX: 100, clientY: 100, target: el});
        expect(taps, 'synthetic mouse event following filtered touch is still deduplicated').toBe(0);
        manager.destroy();

        // 3. Disabling manager via dynamic enable resets sibling child TouchInput and shares wasDisabled across touch/mouse
        var enabled = true;
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            enable: function() {
                return enabled;
            },
            recognizers: []
        });
        manager.input.touch.domHandler({type: 'touchstart', touches: [t], changedTouches: [t], target: el});
        expect(manager.input.touch.targetIds[1], 'child touch tracked pointer').toBe(true);
        enabled = false;
        utils.dispatchMouseEvent(el, 'mousedown', 20, 20);
        expect(manager.input.touch.targetIds[1], 'disabling manager resets sibling child TouchInput via manager.input.reset()').toBe(undefined);

        // Re-enable, start a mouse drag (only mouse.domHandler sees enabled === true), then re-disable and send touch
        utils.dispatchRawTouchEvent(el, 'start', 10, 10);
        expect(manager.input.mouse.pressed, 'mouse is not pressed while disabled').toBe(false);
        enabled = true;
        utils.dispatchMouseEvent(el, 'mousedown', 10, 10);
        expect(manager.input.mouse.pressed, 'mouse drag started after re-enabling').toBe(true);
        enabled = false;
        utils.dispatchRawTouchEvent(el, 'start', 20, 20);
        expect(manager.input.mouse.pressed, 'touch event after re-disabling resets active mouse drag via shared wasDisabled').toBe(false);
        expect(manager.session.stopped, 'manager.stop(true) called when re-disabled via touch').toBe($H.FORCED_STOP);
    });

    it('deduplicates multi-touch liftoffs, blocks mouse while touching, and resets _touchActiveAt on passive rebind', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.TouchMouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        });

        // 1. Multi-touch: finger 1 & finger 2 start, both move and lift sequentially
        var f1Start = {identifier: 1, clientX: 50, clientY: 50, target: el};
        var f2Start = {identifier: 2, clientX: 200, clientY: 200, target: el};
        var f1Lift = {identifier: 1, clientX: 120, clientY: 50, target: el};
        var f2Lift = {identifier: 2, clientX: 260, clientY: 210, target: el};

        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_TOUCH, [f1Start], [f1Start], {});
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_TOUCH, [f1Start, f2Start], [f2Start], {});
        emitTM(input, manager, $H.INPUT_END, $H.INPUT_TYPE_TOUCH, [f1Lift, f2Start], [f1Lift], {});
        // While finger 2 is still down, distant mouse events remain blocked
        var midTouchCount = calls.length;
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_MOUSE, [{clientX: 450, clientY: 450}]);
        expect(calls.length, 'distant mouse remains blocked after partial liftoff while finger 2 is down').toBe(midTouchCount);

        emitTM(input, manager, $H.INPUT_END, $H.INPUT_TYPE_TOUCH, [f2Lift], [f2Lift], {});

        var touchCallCount = calls.length;
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_MOUSE, [{clientX: 120, clientY: 50}]);
        expect(calls.length, 'synthetic mouse at primary finger liftoff coordinate is suppressed').toBe(touchCallCount);
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_MOUSE, [{clientX: 260, clientY: 210}]);
        expect(calls.length, 'synthetic mouse at secondary finger liftoff coordinate is suppressed').toBe(touchCallCount);
        // sourceCapabilities: null (Chromium synthetic MouseEvent) still falls back to coordinate dedup
        emitTM(input, manager, $H.INPUT_START, $H.INPUT_TYPE_MOUSE, [{clientX: 200, clientY: 200}], null, {clientX: 200, clientY: 200, sourceCapabilities: null});
        expect(calls.length, 'sourceCapabilities: null falls back to coordinate dedup').toBe(touchCallCount);

        // 2. Active mouse drag is reset when an allowed touch begins, and distant mouse events are ignored while touching
        calls = [];
        input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 350, clientY: 350, target: el});
        expect(input.mouse.pressed, 'genuine distant mouse press starts').toBe(true);
        expect(input._activeMouse, '_activeMouse tracks active mouse drag').toBe(true);

        var f3 = {identifier: 3, clientX: 40, clientY: 40, target: el};
        input.touch.handler({type: 'touchstart', touches: [f3], changedTouches: [f3], target: el});
        expect(input.mouse.pressed, 'active mouse press is reset when touch takes over').toBe(false);
        expect(input._activeMouse, '_activeMouse cleared when touch takes over').toBe(false);

        var countAfterTouchStart = calls.length;
        input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 400, clientY: 400, target: el});
        expect(calls.length, 'distant mouse events are ignored while a touch is active').toBe(countAfterTouchStart);
        expect(input.mouse.pressed, 'ignored mouse press during touch resets child MouseInput').toBe(false);

        input.touch.handler({type: 'touchend', touches: [], changedTouches: [f3], target: el});
        var countAfterTouchEnd = calls.length;
        input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 400, clientY: 400, target: el});
        expect(calls.length, 'distant mouse events resume once all touches end').toBe(countAfterTouchEnd + 1);

        input.destroy();
        input = null;
        manager.destroy();

        // 3. syncTouchListeners rebinding child TouchInput mid-touch resets _touchActiveAt so mouse isn't stuck blocked
        var events = [];
        manager = new Hammer.Manager(document, {
            inputClass: Hammer.TouchMouseInput,
            touchAction: 'auto',
            recognizers: [[Hammer.Tap]]
        });
        manager.on('tap', function(ev) {
            events.push(ev.pointerType);
        });

        var t = {identifier: 9, clientX: 50, clientY: 50, target: el};
        manager.input.touch.handler({type: 'touchstart', touches: [t], changedTouches: [t], target: el});
        expect(manager.input._touchActiveAt > 0, '_touchActiveAt is set during active touch').toBeTruthy();

        manager.set({touchAction: 'none'});
        expect(manager.input._touchActiveAt, 'syncTouchListeners resets parent TouchMouseInput._touchActiveAt').toBe(0);

        manager.input.touch.handler({type: 'touchend', touches: [], changedTouches: [t], target: el});
        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 300, clientY: 300, target: el});
        manager.input.mouse.handler({type: 'mouseup', button: 0, buttons: 0, which: 1, clientX: 300, clientY: 300, target: el});
        expect(events, 'subsequent mouse input is not permanently blocked after passive flip mid-touch').toEqual(['mouse']);

        // 4. Synthetic firesTouchEvents mouse after >2.5s stationary touch does not wipe active TouchInput
        events.length = 0;
        var heldTouch = {identifier: 10, clientX: 60, clientY: 60, target: el};
        manager.input.touch.handler({type: 'touchstart', touches: [heldTouch], changedTouches: [heldTouch], target: el});
        manager.input._touchActiveAt = Date.now() - 3000;
        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 60, clientY: 60, target: el, sourceCapabilities: {firesTouchEvents: true}});
        expect(manager.input._touchActiveAt > 0, 'synthetic firesTouchEvents mouse keeps _touchActiveAt active').toBeTruthy();
        expect(manager.input.touch.targetIds[10], 'synthetic firesTouchEvents mouse does not wipe active touch targetIds').toBe(true);
        manager.input.touch.handler({type: 'touchend', touches: [], changedTouches: [heldTouch], target: el});

        // 5. Dropped touchend/touchcancel expires stale _touchActiveAt after DEDUP_TIMEOUT so genuine mouse recovers
        events.length = 0;
        var leakedTouch = {identifier: 11, clientX: 60, clientY: 60, target: el};
        manager.input.touch.handler({type: 'touchstart', touches: [leakedTouch], changedTouches: [leakedTouch], target: el});
        expect(manager.input._touchActiveAt > 0, '_touchActiveAt set on touchstart').toBeTruthy();
        manager.input._touchActiveAt = Date.now() - 3000;
        manager.input.lastTouches.forEach(function(entry) { entry.t = Date.now() - 3000; });
        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 250, clientY: 250, target: el});
        manager.input.mouse.handler({type: 'mouseup', button: 0, buttons: 0, which: 1, clientX: 250, clientY: 250, target: el});
        expect(manager.input._touchActiveAt, 'stale _touchActiveAt expires after DEDUP_TIMEOUT').toBe(0);
        expect(events, 'genuine mouse tap succeeds after dropped touchend expires').toEqual(['mouse']);
    });

    it('emits INPUT_CANCEL when touch preempts an active mouse drag or a stale touch expires', function() {
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
        var panEvents = utils.recordEvents(manager, 'panstart pancancel panend');
        var noop = function() {};

        // 1. Touch takeover during active mouse pan emits pancancel before starting touch gesture
        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 20, clientY: 20, target: el, preventDefault: noop});
        manager.input.mouse.handler({type: 'mousemove', button: 0, buttons: 1, which: 1, clientX: 40, clientY: 20, target: el, preventDefault: noop});
        var t1 = {identifier: 1, clientX: 100, clientY: 100, target: el};
        var t1Move = {identifier: 1, clientX: 120, clientY: 100, target: el};
        manager.input.touch.handler({type: 'touchstart', touches: [t1], changedTouches: [t1], target: el, preventDefault: noop});
        manager.input.touch.handler({type: 'touchmove', touches: [t1Move], changedTouches: [t1Move], target: el, preventDefault: noop});
        manager.input.touch.handler({type: 'touchend', touches: [], changedTouches: [t1Move], target: el, preventDefault: noop});
        expect(panEvents, 'mouse pan cancelled before touch pan starts').toEqual(['panstart', 'pancancel', 'panstart', 'panend']);

        // 2. Dropped touchend mid-pan emits pancancel when genuine mouse resumes after DEDUP_TIMEOUT
        panEvents.length = 0;
        var t2 = {identifier: 2, clientX: 50, clientY: 50, target: el};
        var t2Move = {identifier: 2, clientX: 70, clientY: 50, target: el};
        manager.input.touch.handler({type: 'touchstart', touches: [t2], changedTouches: [t2], target: el, preventDefault: noop});
        manager.input.touch.handler({type: 'touchmove', touches: [t2Move], changedTouches: [t2Move], target: el, preventDefault: noop});
        manager.input._touchActiveAt = Date.now() - ($H.DEDUP_TIMEOUT + 500);
        manager.input.lastTouches.forEach(function(entry) { entry.t = Date.now() - ($H.DEDUP_TIMEOUT + 500); });
        manager.input.mouse.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 200, clientY: 200, target: el, preventDefault: noop});
        manager.input.mouse.handler({type: 'mouseup', button: 0, buttons: 0, which: 1, clientX: 200, clientY: 200, target: el, preventDefault: noop});
        expect(panEvents, 'stale dropped touch pan cancelled when mouse resumes').toEqual(['panstart', 'pancancel']);
    });
});
