import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { utils } from '../helpers/utils.js';

var el, managers;

function track(mgr) {
    managers.push(mgr);
    return mgr;
}

function pt(id, x, y, target) {
    return {identifier: id, clientX: x, clientY: y, target: target || el};
}

function dispatchPtr(target, type, id, pointerType, x, y) {
    target.dispatchEvent(utils.createPointerEvent(type, x, y, id, {
        pointerType: pointerType,
        isPrimary: true
    }));
}

describe('Gesture Interactions (E2E)', function() {
    beforeEach(function() {
            el = utils.createHitArea();
            managers = [];
        });

    afterEach(function() {
            while (managers.length) {
                managers.pop().destroy();
            }
        });

    it('slow drag, fast flick, mid-drag reverse, and drag-then-pause on default Hammer preset', function() {
        var hammer = track(new Hammer(el));
        var events = [];
        hammer.on('tap press panstart panright panleft panend swipe swipeleft swiperight', function(ev) {
            if (events.indexOf(ev.type) === -1) {
                events.push(ev.type);
            }
        });

        function feed(type, x, t) {
            utils.feedPoint(hammer, type, x, 50, {target: el, timeStamp: t});
        }

        // 1. Slow horizontal drag (60px over 600ms = 0.1 px/ms < swipe velocity 0.3) -> pan only
        feed($H.INPUT_START, 20, 1000);
        feed($H.INPUT_MOVE, 35, 1150);
        feed($H.INPUT_MOVE, 50, 1300);
        feed($H.INPUT_MOVE, 65, 1450);
        feed($H.INPUT_MOVE, 80, 1600);
        feed($H.INPUT_END, 80, 1610);
        expect(events.sort(), 'slow drag recognizes pan without swipe or tap').toEqual(['panend', 'panright', 'panstart']);

        // 2. Fast horizontal flick -> pan + swipe without tap
        events.length = 0;
        feed($H.INPUT_START, 20, 2000);
        feed($H.INPUT_MOVE, 120, 2020);
        feed($H.INPUT_MOVE, 220, 2040);
        feed($H.INPUT_END, 220, 2050);
        expect(events.sort(), 'fast flick recognizes both pan and swipe without tap').toEqual(['panend', 'panright', 'panstart', 'swipe', 'swiperight']);

        // 3. Drag right (+100px) then reverse left (-80px) before releasing -> panright + panleft, no false swiperight
        events.length = 0;
        feed($H.INPUT_START, 20, 3000);
        feed($H.INPUT_MOVE, 60, 3016);
        feed($H.INPUT_MOVE, 120, 3032);
        feed($H.INPUT_MOVE, 100, 3052);
        feed($H.INPUT_MOVE, 75, 3072);
        feed($H.INPUT_MOVE, 50, 3092);
        feed($H.INPUT_MOVE, 40, 3112);
        feed($H.INPUT_END, 40, 3120);
        expect(events.sort(), 'reversing direction mid-drag emits both pan directions without false swipe').toEqual(['panend', 'panleft', 'panright', 'panstart']);

        // 4. Fast drag followed by pause (>40ms) before release -> pan only, no phantom swipe
        events.length = 0;
        feed($H.INPUT_START, 20, 4000);
        feed($H.INPUT_MOVE, 70, 4016);
        feed($H.INPUT_MOVE, 130, 4032);
        feed($H.INPUT_END, 130, 4120);
        expect(events.sort(), 'pausing before release completes pan and suppresses phantom swipe').toEqual(['panend', 'panright', 'panstart']);
    });

    it('simultaneous pan, pinch, and rotate in a single 2-finger map/photo viewer gesture', function() {
        expect.assertions(4);

        var hammer = track(new Hammer.Manager(el, {touchAction: 'none'}));
        var pan = hammer.add(new Hammer.Pan({pointers: 0, threshold: 5}));
        var pinch = hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        var rotate = hammer.add(new Hammer.Rotate({enable: true, threshold: 5}));

        pan.recognizeWith([pinch, rotate]);
        pinch.recognizeWith(rotate);

        var seen = {};
        hammer.on('panstart panmove panend pinchstart pinchout pinchend rotatestart rotatemove rotateend', function(ev) {
            seen[ev.type] = true;
        });

        utils.dispatchMultiTouchEvent(el, 'start', [pt(1, 40, 100), pt(2, 80, 100)]);
        utils.dispatchMultiTouchEvent(el, 'move', [pt(1, 70, 70), pt(2, 130, 130)]);
        var finalTouches = [pt(1, 80, 60), pt(2, 160, 140)];
        utils.dispatchMultiTouchEvent(el, 'move', finalTouches);
        utils.dispatchMultiTouchEvent(el, 'end', [], finalTouches);

        expect(seen.panstart && seen.panend, 'pan recognized during 2-finger transform').toBeTruthy();
        expect(seen.pinchstart && seen.pinchout && seen.pinchend, 'pinch recognized during 2-finger transform').toBeTruthy();
        expect(seen.rotatestart && seen.rotatemove && seen.rotateend, 'rotate recognized during 2-finger transform').toBeTruthy();
        expect(hammer.session.prevInput, 'session clears prevInput after gesture ends').toBe(null);
    });

    it('2-finger pinch hands off to 1-finger pan when second finger lifts mid-gesture', function() {
        expect.assertions(2);

        var hammer = track(new Hammer(el));
        hammer.get('pinch').set({enable: true, threshold: 0.1});

        var events = [];
        hammer.on('pinchstart pinchout pinchend panstart panend', function(ev) {
            if (events[events.length - 1] !== ev.type) {
                events.push(ev.type);
            }
        });

        var f1 = pt(1, 50, 50);
        var f2Start = pt(2, 90, 50);
        var f2Spread = pt(2, 150, 50);
        utils.dispatchMultiTouchEvent(el, 'start', [f1, f2Start]);
        utils.dispatchMultiTouchEvent(el, 'move', [f1, f2Spread]);
        utils.dispatchMultiTouchEvent(el, 'end', [f1], [f2Spread]);

        var f1Drag1 = pt(1, 80, 50);
        var f1Drag2 = pt(1, 120, 50);
        utils.dispatchMultiTouchEvent(el, 'move', [f1Drag1]);
        utils.dispatchMultiTouchEvent(el, 'move', [f1Drag2]);
        utils.dispatchMultiTouchEvent(el, 'end', [], [f1Drag2]);

        expect(events, 'lifting 2nd finger finishes pinch and allows remaining finger to pan').toEqual(['pinchstart', 'pinchout', 'pinchend', 'panstart', 'panend']);
        expect(hammer.session.prevInput, 'session cleans up once final finger lifts').toBe(null);
    });

    it('long press followed by drag (press-and-drag reorder pattern) emits press then pan without pressup', function() {
        expect.assertions(1);
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        try {
            var hammer = track(new Hammer.Manager(el, {
                recognizers: [
                    [Hammer.Press, {time: 30, threshold: 9}],
                    [Hammer.Pan, {threshold: 5}]
                ]
            }));
            var events = utils.recordEvents(hammer, 'press pressup panstart panend');

            utils.dispatchTouchEvent(el, 'start', 30, 30);
            vi.advanceTimersByTime(55);
            utils.dispatchTouchEvent(el, 'move', 50, 30);
            utils.dispatchTouchEvent(el, 'move', 90, 30);
            utils.dispatchTouchEvent(el, 'end', 90, 30);
            expect(events, 'press followed by drag emits press then pan without pressup').toEqual(['press', 'panstart', 'panend']);
        } finally {
            vi.useRealTimers();
        }
    });

    it('nested orthogonal containers isolate horizontal pan from vertical pan', function() {
        expect.assertions(4);

        var outer = utils.createHitArea();
        var inner = utils.createHitArea(outer);
        var outerMgr = track(new Hammer.Manager(outer, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_VERTICAL, threshold: 10}]]
        }));
        var innerMgr = track(new Hammer.Manager(inner, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10}]]
        }));

        var outerEvents = utils.recordEvents(outerMgr, 'panstart pandown panend');
        var innerEvents = utils.recordEvents(innerMgr, 'panstart panright panend');

        function dispatchTimed(target, name, x, y, timeStamp) {
            var ev = utils.inputMode === 'pointer'
                ? utils.createPointerEvent(name, x, y)
                : utils.createTouchEvent(name, x, y, undefined, target);
            Object.defineProperty(ev, 'timeStamp', { value: timeStamp, configurable: true });
            target.dispatchEvent(ev);
        }

        // 1. Horizontal drag on inner triggers only inner horizontal pan
        dispatchTimed(inner, 'start', 20, 20, 1000);
        dispatchTimed(inner, 'move', 60, 22, 1016);
        dispatchTimed(inner, 'end', 60, 22, 1032);
        expect(innerEvents, 'horizontal drag triggers inner horizontal pan').toEqual(['panstart', 'panright', 'panright', 'panend']);
        expect(outerEvents, 'horizontal drag does not trigger outer vertical pan').toEqual([]);

        // 2. Vertical drag on inner bubbles and triggers only outer vertical pan
        innerEvents.length = 0;
        outerEvents.length = 0;
        dispatchTimed(inner, 'start', 20, 20, 2000);
        dispatchTimed(inner, 'move', 22, 65, 2016);
        dispatchTimed(inner, 'end', 22, 65, 2032);
        expect(innerEvents, 'vertical drag does not trigger inner horizontal pan').toEqual([]);
        expect(outerEvents, 'vertical drag triggers outer vertical pan').toEqual(['panstart', 'pandown', 'pandown', 'panend']);
    });

    it('PointerEventInput end-to-end handles mouse tap and mouse pan', function() {
        expect.assertions(2);

        var hammer = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [
                [Hammer.Pan, {threshold: 5}],
                [Hammer.Tap]
            ]
        }));
        var log = [];
        hammer.on('tap panstart panend', function(ev) {
            log.push(ev.type + ':' + ev.pointerType);
        });

        dispatchPtr(el, 'pointerdown', 1, 'mouse', 20, 20);
        dispatchPtr(window, 'pointerup', 1, 'mouse', 20, 20);
        expect(log, 'mouse pointerdown/up recognizes tap').toEqual(['tap:mouse']);

        log.length = 0;
        dispatchPtr(el, 'pointerdown', 1, 'mouse', 20, 20);
        dispatchPtr(window, 'pointermove', 1, 'mouse', 50, 20);
        dispatchPtr(window, 'pointerup', 1, 'mouse', 50, 20);
        expect(log, 'mouse drag recognizes pan').toEqual(['panstart:mouse', 'panend:mouse']);
    });

    it('sequential diverse gestures (tap -> pan -> pinch -> tap) and 2-finger tap coexist cleanly', function() {
        expect.assertions(6);

        var hammer = track(new Hammer(el));
        hammer.get('pinch').set({enable: true, threshold: 0.1});
        hammer.add(new Hammer.Tap({event: 'twofingertap', pointers: 2}));

        var log = utils.recordEvents(hammer, 'tap twofingertap panstart panend pinchstart pinchout pinchend');

        // 1. Tap
        utils.dispatchTap(el, 30, 30);
        expect(log, '1st gesture: tap').toEqual(['tap']);

        // 2. Pan
        log.length = 0;
        utils.dispatchTouchEvent(el, 'start', 30, 30);
        utils.dispatchTouchEvent(el, 'move', 80, 30);
        utils.dispatchTouchEvent(el, 'end', 80, 30);
        expect(log, '2nd gesture: pan').toEqual(['panstart', 'panend']);

        // 3. Pinch
        log.length = 0;
        var f1 = pt(1, 50, 50), f2a = pt(2, 70, 50), f2b = pt(2, 130, 50);
        utils.dispatchMultiTouchEvent(el, 'start', [f1, f2a]);
        utils.dispatchMultiTouchEvent(el, 'move', [f1, f2b]);
        utils.dispatchMultiTouchEvent(el, 'end', [], [f1, f2b]);
        expect(log, '3rd gesture: pinch').toEqual(['pinchstart', 'pinchout', 'pinchout', 'pinchend']);

        // 4. 2-finger tap does not emit 1-finger tap or pinch
        log.length = 0;
        var t1 = pt(1, 40, 50), t2 = pt(2, 90, 50);
        utils.dispatchMultiTouchEvent(el, 'start', [t1, t2]);
        utils.dispatchMultiTouchEvent(el, 'end', [], [t1, t2]);
        expect(log, '4th gesture: 2-finger tap does not cross-trigger 1-finger tap or pinch').toEqual(['twofingertap']);

        // 5. 1-finger tap again
        log.length = 0;
        utils.dispatchTap(el, 30, 30);
        expect(log, '5th gesture: tap recognizes cleanly after pan, pinch, and 2-finger tap').toEqual(['tap']);
        expect(hammer.session.prevInput, 'session prevInput cleared after sequence').toBe(null);
    });

    it('dual-thumb simultaneous gestures on independent sibling elements do not interfere', function() {
        expect.assertions(2);

        var leftPad = utils.createHitArea();
        var rightPad = utils.createHitArea();
        var leftMgr = track(new Hammer.Manager(leftPad, {recognizers: [[Hammer.Pan, {threshold: 5}]]}));
        var rightMgr = track(new Hammer.Manager(rightPad, {recognizers: [[Hammer.Pan, {threshold: 5}]]}));

        var leftEvents = utils.recordEvents(leftMgr, 'panstart panend');
        var rightEvents = utils.recordEvents(rightMgr, 'panstart panend');

        var f1Start = pt(1, 20, 20, leftPad);
        var f1Move = pt(1, 60, 20, leftPad);
        var f2Start = pt(2, 200, 20, rightPad);
        var f2Move = pt(2, 250, 20, rightPad);

        utils.dispatchMultiTouchEvent(leftPad, 'start', [f1Start], [f1Start]);
        utils.dispatchMultiTouchEvent(rightPad, 'start', [f1Start, f2Start], [f2Start]);
        utils.dispatchMultiTouchEvent(leftPad, 'move', [f1Move, f2Start], [f1Move]);
        utils.dispatchMultiTouchEvent(rightPad, 'move', [f1Move, f2Move], [f2Move]);
        utils.dispatchMultiTouchEvent(leftPad, 'end', [f2Move], [f1Move]);
        utils.dispatchMultiTouchEvent(rightPad, 'end', [], [f2Move]);

        expect(leftEvents, 'left control tracks its own finger cleanly').toEqual(['panstart', 'panend']);
        expect(rightEvents, 'right control tracks its own finger simultaneously').toEqual(['panstart', 'panend']);
    });

    it('mid-drag manager.stop() and OS touchcancel interrupt active gestures and recover cleanly', function() {
        expect.assertions(5);
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        try {
            var hammer = track(new Hammer.Manager(el, {
                recognizers: [
                    [Hammer.Pan, {threshold: 5}],
                    [Hammer.Press, {time: 30}],
                    [Hammer.Tap]
                ]
            }));

            var stopOnMove = true;
            var events = [];
            hammer.on('panstart panmove pancancel panend press tap', function(ev) {
                events.push(ev.type);
                if (stopOnMove && ev.type === 'panmove') {
                    hammer.stop();
                }
            });

            // 1. Mid-drag manager.stop() ignores remaining moves & end, then next drag starts fresh
            utils.dispatchTouchEvent(el, 'start', 10, 50);
            utils.dispatchTouchEvent(el, 'move', 35, 50);
            utils.dispatchTouchEvent(el, 'move', 65, 50);
            utils.dispatchTouchEvent(el, 'move', 95, 50);
            utils.dispatchTouchEvent(el, 'end', 95, 50);
            expect(events, 'remaining moves and release ignored after manager.stop()').toEqual(['panstart', 'panmove']);

            events.length = 0;
            stopOnMove = false;
            utils.dispatchTouchEvent(el, 'start', 10, 50);
            utils.dispatchTouchEvent(el, 'move', 35, 50);
            utils.dispatchTouchEvent(el, 'move', 65, 50);
            utils.dispatchTouchEvent(el, 'end', 65, 50);
            expect(events, 'subsequent drag recognizes cleanly after stop()').toEqual(['panstart', 'panmove', 'panend']);

            // 2. Active pan cancelled by OS touchcancel
            events.length = 0;
            utils.dispatchTouchEvent(el, 'start', 20, 20);
            utils.dispatchTouchEvent(el, 'move', 50, 20);
            utils.dispatchTouchEvent(el, 'cancel', 50, 20);
            expect(events, 'touchcancel emits pancancel for active pan').toEqual(['panstart', 'pancancel']);

            // 3. Pending press cancelled by touchcancel before timer fires, then next tap + pan recover
            events.length = 0;
            utils.dispatchTouchEvent(el, 'start', 20, 20);
            utils.dispatchTouchEvent(el, 'cancel', 20, 20);

            vi.advanceTimersByTime(60);
            expect(events, 'touchcancel aborts pending press timer').toEqual([]);

            utils.dispatchTap(el, 20, 20);
            utils.dispatchTouchEvent(el, 'start', 20, 20);
            utils.dispatchTouchEvent(el, 'move', 60, 20);
            utils.dispatchTouchEvent(el, 'end', 60, 20);
            expect(events, 'subsequent tap and pan recover cleanly after touchcancel').toEqual(['tap', 'panstart', 'panend']);
        } finally {
            vi.useRealTimers();
        }
    });
});
