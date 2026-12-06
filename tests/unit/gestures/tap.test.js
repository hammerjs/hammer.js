import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { utils } from '../../helpers/utils.js';

var managers = [];

function track(mgr) {
    managers.push(mgr);
    return mgr;
}

function createTripleTapRig() {
    var el = utils.createHitArea();
    var hm = track(new Hammer(el, {recognizers: []}));
    var tap = new Hammer.Tap({interval: 60});
    var doubleTap = new Hammer.Tap({event: 'doubleTap', taps: 2, interval: 60});
    var tripleTap = new Hammer.Tap({event: 'tripleTap', taps: 3, interval: 60});

    hm.add([tripleTap, doubleTap, tap]);
    tripleTap.recognizeWith([doubleTap, tap]);
    doubleTap.recognizeWith(tap);
    doubleTap.requireFailure(tripleTap);
    tap.requireFailure([tripleTap, doubleTap]);

    var counts = {tap: 0, doubleTap: 0, tripleTap: 0};
    hm.on('tap doubleTap tripleTap', function(ev) {
        counts[ev.type]++;
    });
    return {el: el, hammer: hm, counts: counts};
}

describe('Tap Gesture', function() {
    beforeEach(function() {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
    });

    afterEach(function() {
        while (managers.length) {
            managers.pop().destroy();
        }
        vi.useRealTimers();
    });

    it('tripleTap, doubleTap, and single tap are mutually exclusive with requireFailure', function() {
        expect.assertions(3);

        var r3 = createTripleTapRig();
        var r2 = createTripleTapRig();
        var r1 = createTripleTapRig();

        utils.dispatchTap(r3.el, 50, 50, 3);
        utils.dispatchTap(r2.el, 50, 50, 2);
        utils.dispatchTap(r1.el, 50, 50, 1);

        vi.advanceTimersByTime(90);
        expect(r3.counts, 'tripleTap suppresses doubleTap and tap').toEqual({tap: 0, doubleTap: 0, tripleTap: 1});
        expect(r2.counts, 'doubleTap suppresses tripleTap and tap').toEqual({tap: 0, doubleTap: 1, tripleTap: 0});
        expect(r1.counts, 'single tap fires after interval without double/triple').toEqual({tap: 1, doubleTap: 0, tripleTap: 0});
    });

    it('TapRecognizer does not arm timer on start/move and clears pending timer when doubleTap enters STATE_BEGAN', function() {
        var rig = createTripleTapRig();
        var tap = rig.hammer.get('tap');

        expect(tap._timer, 'initial tap timer is null').toBe(null);
        utils.dispatchTouchEvent(rig.el, 'start', 50, 50);
        expect(tap._timer, 'no timer armed on touchstart').toBe(null);
        utils.dispatchTouchEvent(rig.el, 'move', 52, 50);
        expect(tap._timer, 'no timer armed on touchmove').toBe(null);
        utils.dispatchTouchEvent(rig.el, 'end', 52, 50);
        expect(tap._timer, 'timer armed after first tap with requireFailure').not.toBe(null);

        // Second tap causes doubleTap to enter STATE_BEGAN -> canDeferTap() returns false inside tap.process() and resets tap
        utils.dispatchTap(rig.el, 50, 50);
        expect(tap.state, 'tap transitions to STATE_FAILED when doubleTap defers').toBe($H.STATE_FAILED);
        expect(tap._timer, 'pending single-tap timer cleared without leaking').toBe(null);
        vi.advanceTimersByTime(90);
        expect(rig.counts, 'doubleTap fires while suppressed single tap stays 0').toEqual({tap: 0, doubleTap: 1, tripleTap: 0});
    });

    it('TapRecognizer checks maxPointers, preserves tapCount with requireFailure, and resets on stop or intervening Pan', function() {
        expect.assertions(6);

        var localEl = utils.createHitArea();
        function feedTap(mgr, x, y, t) {
            utils.feedPoint(mgr, $H.INPUT_START, x, y, {target: localEl, timeStamp: t});
            utils.feedPoint(mgr, $H.INPUT_END, x, y, {target: localEl, timeStamp: t + 10});
        }

        // 1. 2-finger tap lifting sequentially must not fire a 1-finger tap
        var f1 = {clientX: 50, clientY: 50}, f2 = {clientX: 80, clientY: 50};
        var mgr0 = track(new Hammer.Manager(localEl, {recognizers: [[Hammer.Tap, {pointers: 1}]]}));
        var taps0 = utils.recordEvents(mgr0, 'tap');
        utils.feedInput(mgr0, $H.INPUT_START, [f1], null, {target: localEl, timeStamp: 10});
        utils.feedInput(mgr0, $H.INPUT_START, [f1, f2], [f2], {target: localEl, timeStamp: 15});
        utils.feedInput(mgr0, $H.INPUT_END, [f1, f2], [f2], {target: localEl, timeStamp: 25});
        utils.feedInput(mgr0, $H.INPUT_END, [f1], null, {target: localEl, timeStamp: 35});
        expect(taps0.length, '2-finger tap lifting 10ms apart does not emit 1-finger tap').toBe(0);

        // 2. Tap -> 100px Pan -> Tap must not pair into doubletap regardless of recognizer order
        function runTapPanTap(mgr) {
            var doubles = utils.recordEvents(track(mgr), 'doubletap');
            feedTap(mgr, 50, 50, 100);
            utils.feedPoint(mgr, $H.INPUT_START, 50, 50, {target: localEl, timeStamp: 130});
            utils.feedPoint(mgr, $H.INPUT_MOVE, 150, 50, {target: localEl, timeStamp: 150});
            utils.feedPoint(mgr, $H.INPUT_END, 150, 50, {target: localEl, timeStamp: 160});
            feedTap(mgr, 50, 50, 180);
            return doubles.length;
        }
        expect(runTapPanTap(new Hammer(localEl)), 'intervening Pan resets tap count (Pan before DoubleTap)').toBe(0);
        expect(runTapPanTap(new Hammer.Manager(localEl, {
            recognizers: [[Hammer.Tap, {event: 'doubletap', taps: 2}], [Hammer.Pan, {threshold: 10}]]
        })), 'intervening Pan resets tap count (DoubleTap before Pan)').toBe(0);

        // 3. With requireFailure: rapid taps preserve tapCount === 2, while stop() or intervening Pan resets to 1
        function createTapReqFail(blocker) {
            var mgr = track(new Hammer.Manager(localEl, {recognizers: []}));
            var b = mgr.add(blocker);
            var tap = mgr.add(new Hammer.Tap({interval: 40}));
            tap.requireFailure(b);
            var counts = [];
            mgr.on('tap', function(ev) { counts.push(ev.tapCount); });
            return {mgr: mgr, counts: counts};
        }

        var rapid = createTapReqFail(new Hammer.Swipe());
        feedTap(rapid.mgr, 50, 50, 10);
        feedTap(rapid.mgr, 50, 50, 30);

        var stopped = createTapReqFail(new Hammer.Swipe());
        feedTap(stopped.mgr, 50, 50, 10);
        stopped.mgr.stop();
        feedTap(stopped.mgr, 50, 50, 30);

        var panned = createTapReqFail(new Hammer.Pan({threshold: 10}));
        feedTap(panned.mgr, 50, 50, 10);
        utils.feedPoint(panned.mgr, $H.INPUT_START, 50, 50, {target: localEl, timeStamp: 30});
        utils.feedPoint(panned.mgr, $H.INPUT_MOVE, 150, 50, {target: localEl, timeStamp: 40});
        utils.feedPoint(panned.mgr, $H.INPUT_END, 150, 50, {target: localEl, timeStamp: 50});
        feedTap(panned.mgr, 50, 50, 60);

        vi.advanceTimersByTime(90);
        expect(rapid.counts, 'rapid taps with requireFailure emit tapCount === 2').toEqual([2]);
        expect(stopped.counts, 'manager.stop() between taps resets tapCount to 1').toEqual([1]);
        expect(panned.counts, 'intervening Pan drag still resets tapCount to 1').toEqual([1]);
    });

    it('Multi-pointer TapRecognizer handles sequential liftoff, trailing move/cancel/drag, and clears _input', function() {
        expect.assertions(12);

        var localEl = utils.createHitArea();
        var f1 = {clientX: 50, clientY: 50};
        var f2 = {clientX: 80, clientY: 50};

        function feed(mgr, type, pointers, changed, t) {
            utils.feedInput(mgr, type, pointers, changed, {target: localEl, timeStamp: t});
        }

        function feedTwoFingerTap(mgr, t0, firstLift, trailingMove, trailingCancel) {
            var secondLift = firstLift === f1 ? f2 : f1;
            feed(mgr, $H.INPUT_START, [f1], [f1], t0);
            feed(mgr, $H.INPUT_START, [f1, f2], [f2], t0 + 5);
            feed(mgr, $H.INPUT_END, [f1, f2], [firstLift], t0 + 15);
            if (trailingMove) {
                feed(mgr, $H.INPUT_MOVE, [secondLift], [secondLift], t0 + 20);
            }
            feed(mgr, trailingCancel ? $H.INPUT_CANCEL : $H.INPUT_END, [secondLift], [secondLift], t0 + 25);
        }

        // 1. Default single-finger doubletap must not retain _input after a single tap
        var mgr0 = track(new Hammer(localEl));
        feed(mgr0, $H.INPUT_START, [f1], [f1], 10);
        feed(mgr0, $H.INPUT_END, [f1], [f1], 20);
        expect(mgr0.get('doubletap')._input, 'default doubletap does not retain _input after a single tap').toBe(null);

        // 2. 2-finger double-tap with f2-first and f1-first liftoff + _input cleanup
        var mgr1 = track(new Hammer.Manager(localEl, {recognizers: [[Hammer.Tap, {event: 'twofingerdouble', pointers: 2, taps: 2}]]}));
        var d1 = utils.recordEvents(mgr1, 'twofingerdouble');
        feedTwoFingerTap(mgr1, 10, f2, false, false);
        feedTwoFingerTap(mgr1, 110, f2, false, false);
        expect(d1.length, '2-finger double-tap recognizes despite f2-first sequential liftoff').toBe(1);
        expect(mgr1.get('twofingerdouble')._input, 'TapRecognizer._input is nulled after emitting').toBe(null);

        var mgr2 = track(new Hammer.Manager(localEl, {recognizers: [[Hammer.Tap, {event: 'twofingerdouble', pointers: 2, taps: 2}]]}));
        var d2 = utils.recordEvents(mgr2, 'twofingerdouble');
        feedTwoFingerTap(mgr2, 10, f1, false, false);
        expect(mgr2.get('twofingerdouble')._input, 'partial multi-tap does not retain _input between taps').toBe(null);
        feedTwoFingerTap(mgr2, 110, f1, false, false);
        expect(d2.length, '2-finger double-tap recognizes when first finger lifts before second').toBe(1);

        // 3. 2-finger tap with requireFailure across trailing liftoff, move, cancel, and drag past threshold
        function createTwoFingerPair(withPan) {
            var mgr = track(new Hammer.Manager(localEl, {recognizers: []}));
            var dt = mgr.add(new Hammer.Tap({event: 'doubletap', pointers: 2, taps: 2, interval: 40}));
            var st = mgr.add(new Hammer.Tap({event: 'tap', pointers: 2, taps: 1, interval: 40}));
            if (withPan) {
                mgr.add(new Hammer.Pan({pointers: 1, threshold: 10}));
                st.recognizeWith(dt);
            }
            st.requireFailure(dt);
            return {mgr: mgr, dt: dt, st: st};
        }

        var pairA = createTwoFingerPair(false);
        var countsA = [];
        pairA.mgr.on('tap', function(ev) { countsA.push(ev.tapCount); });
        feedTwoFingerTap(pairA.mgr, 10, f2, false, false);

        var pairB = createTwoFingerPair(false);
        var tapsB = utils.recordEvents(pairB.mgr, 'tap');
        feedTwoFingerTap(pairB.mgr, 10, f1, true, false);

        var pairC = createTwoFingerPair(false);
        var tapsC = utils.recordEvents(pairC.mgr, 'tap');
        feedTwoFingerTap(pairC.mgr, 10, f1, false, true);

        // 4. Remaining finger dragging past threshold cancels pending 2-finger tap and releases 1-finger Pan
        var pairD = createTwoFingerPair(true);
        var tapsD = utils.recordEvents(pairD.mgr, 'tap');
        var pansD = utils.recordEvents(pairD.mgr, 'panstart');
        feed(pairD.mgr, $H.INPUT_START, [f1], [f1], 10);
        feed(pairD.mgr, $H.INPUT_START, [f1, f2], [f2], 15);
        feed(pairD.mgr, $H.INPUT_END, [f1, f2], [f2], 25);
        utils.feedPoint(pairD.mgr, $H.INPUT_MOVE, 100, 50, {target: localEl, timeStamp: 35});
        utils.feedPoint(pairD.mgr, $H.INPUT_MOVE, 200, 50, {target: localEl, timeStamp: 45});

        vi.advanceTimersByTime(80);
        expect(countsA, '2-finger tap with requireFailure emits after trailing finger liftoff').toEqual([1]);
        expect(pairA.st._input, 'delayed TapRecognizer._input is nulled after emitting').toBe(null);
        expect(tapsB.length, '2-finger tap with requireFailure survives trailing INPUT_MOVE and f1-first liftoff').toBe(1);
        expect(tapsC.length, 'trailing INPUT_CANCEL still cancels pending multi-pointer tap').toBe(0);
        expect(tapsD.length, 'dragging remaining finger cancels pending 2-finger tap').toBe(0);
        expect(pansD.length, '1-finger Pan is allowed to start once trailing finger drags past threshold').toBe(1);
        expect(pairD.dt.count, 'trailing drag resets partial 2-finger doubletap count').toBe(0);
    });

    it('TapRecognizer resets multi-tap count when exceeding posThreshold or interval', function() {
        var localEl = utils.createHitArea();
        var mgr = track(new Hammer.Manager(localEl, {
            recognizers: [[Hammer.Tap, {event: 'doubletap', taps: 2, posThreshold: 10, interval: 100}]]
        }));
        var doubles = utils.recordEvents(mgr, 'doubletap');

        function tapAt(x, y, t) {
            utils.feedPoint(mgr, $H.INPUT_START, x, y, {target: localEl, timeStamp: t});
            utils.feedPoint(mgr, $H.INPUT_END, x, y, {target: localEl, timeStamp: t + 10});
        }

        tapAt(50, 50, 100);
        tapAt(100, 50, 130);
        expect(doubles.length, 'taps farther apart than posThreshold do not trigger doubletap').toBe(0);
        expect(mgr.get('doubletap').count, 'count resets to 1 after posThreshold miss').toBe(1);

        vi.advanceTimersByTime(200);
        tapAt(100, 50, 400);
        expect(doubles.length, 'taps slower than interval do not trigger doubletap').toBe(0);

        vi.advanceTimersByTime(40);
        tapAt(105, 50, 440);
        expect(doubles.length, 'subsequent close and timely tap completes doubletap').toBe(1);
    });

    it('delayed TapRecognizer timer aborts when disabled or blocked by active exclusive recognizer, and enforces boundaries/3-finger taps', function() {
        var localEl = utils.createHitArea();
        var tapEnabled = true;
        var mgr1 = track(new Hammer.Manager(localEl, {recognizers: []}));
        var dt1 = mgr1.add(new Hammer.Tap({event: 'doubletap', taps: 2, interval: 25}));
        var st1 = mgr1.add(new Hammer.Tap({event: 'tap', interval: 25, enable: function() { return tapEnabled; }}));
        st1.requireFailure(dt1);
        var fired1 = utils.recordEvents(mgr1, 'tap');
        utils.dispatchTap(localEl, 50, 50);
        tapEnabled = false;

        // Realistic exclusive recognizer activation while a delayed multi-pointer Tap timer is armed:
        // 2-finger tap starts delayed timer when 1st finger lifts; remaining finger then drags 4px (> pan threshold 2, < tap threshold 9)
        var localEl2 = utils.createHitArea();
        var mgr2 = track(new Hammer.Manager(localEl2, {recognizers: []}));
        var pan2 = mgr2.add(new Hammer.Pan({pointers: 1, threshold: 2}));
        var dt2 = mgr2.add(new Hammer.Tap({event: 'doubletap', pointers: 2, taps: 2, interval: 25, threshold: 9}));
        var st2 = mgr2.add(new Hammer.Tap({event: 'tap', pointers: 2, interval: 25, threshold: 9}));
        st2.requireFailure(dt2);
        var fired2 = utils.recordEvents(mgr2, 'tap');
        var f1 = {pointerId: 1, clientX: 50, clientY: 50};
        var f2 = {pointerId: 2, clientX: 80, clientY: 50};
        utils.feedInput(mgr2, $H.INPUT_START, [f1, f2], [f1, f2], {target: localEl2});
        utils.feedInput(mgr2, $H.INPUT_END, [f1, f2], [f2], {target: localEl2});
        expect(st2._timer, '2-finger tap arms delayed timer on first liftoff').not.toBe(null);
        // Rebase remaining finger after 2->1 liftoff, then drag 4px (> pan threshold 2, < tap threshold 9)
        utils.feedInput(mgr2, $H.INPUT_MOVE, [{pointerId: 1, clientX: 50, clientY: 50}], null, {target: localEl2});
        utils.feedInput(mgr2, $H.INPUT_MOVE, [{pointerId: 1, clientX: 54, clientY: 50}], null, {target: localEl2});
        expect(pan2.state, 'trailing finger drag activates exclusive 1-finger Pan').toBe($H.STATE_BEGAN);

        vi.advanceTimersByTime(60);
        utils.feedInput(mgr2, $H.INPUT_END, [{pointerId: 1, clientX: 54, clientY: 50}], null, {target: localEl2});
        expect(fired1.length, 'delayed tap timer aborts when recognizer enable callback returns false').toBe(0);
        expect(st1._input, 'aborted delayed tap timer resets and clears _input').toBe(null);
        expect(st1.state, 'aborted delayed tap timer transitions state out of STATE_BEGAN').toBe($H.STATE_FAILED);
        expect(fired2.length, 'delayed tap timer aborts when exclusive Pan is active').toBe(0);

        // Standalone Tap exact time (249 vs 250ms) and movement (8 vs 9px) boundaries + 3-finger staggered tap payloads
        var boundEl = utils.createHitArea();
        var boundMgr = track(new Hammer.Manager(boundEl, {recognizers: [[Hammer.Tap, {time: 250, threshold: 9}]]}));
        var boundTaps = [];
        boundMgr.on('tap', function(ev) { boundTaps.push({tapCount: ev.tapCount, cx: ev.center.x, cy: ev.center.y, isFinal: ev.isFinal}); });

        utils.feedPoint(boundMgr, $H.INPUT_START, 50, 50, {target: boundEl});
        vi.advanceTimersByTime(250);
        utils.feedPoint(boundMgr, $H.INPUT_END, 50, 50, {target: boundEl});
        expect(boundTaps, 'exact time === 250ms rejected').toEqual([]);

        utils.feedPoint(boundMgr, $H.INPUT_START, 50, 50, {target: boundEl});
        vi.advanceTimersByTime(249);
        utils.feedPoint(boundMgr, $H.INPUT_END, 58, 50, {target: boundEl});
        expect(boundTaps, '249ms and 8px (< 9) accepted').toEqual([{tapCount: 1, cx: 58, cy: 50, isFinal: true}]);

        utils.feedPoint(boundMgr, $H.INPUT_START, 50, 50, {target: boundEl});
        vi.advanceTimersByTime(10);
        utils.feedPoint(boundMgr, $H.INPUT_END, 59, 50, {target: boundEl});
        expect(boundTaps.length, 'exact distance === 9px rejected').toBe(1);

        // 3-finger staggered tap emits once with centroid
        var triMgr = track(new Hammer.Manager(boundEl, {recognizers: [[Hammer.Tap, {pointers: 3}]]}));
        var triTaps = [];
        triMgr.on('tap', function(ev) { triTaps.push({cx: ev.center.x, cy: ev.center.y, tapCount: ev.tapCount}); });
        var t1 = {pointerId: 1, clientX: 0, clientY: 0};
        var t2 = {pointerId: 2, clientX: 30, clientY: 0};
        var t3 = {pointerId: 3, clientX: 60, clientY: 0};
        utils.feedInput(triMgr, $H.INPUT_START, [t1, t2, t3], [t1, t2, t3], {target: boundEl});
        vi.advanceTimersByTime(10);
        utils.feedInput(triMgr, $H.INPUT_END, [t1, t2, t3], [t3], {target: boundEl});
        utils.feedInput(triMgr, $H.INPUT_END, [t1, t2], [t2], {target: boundEl});
        utils.feedInput(triMgr, $H.INPUT_END, [t1], [t1], {target: boundEl});
        expect(triTaps, '3-finger staggered tap emits once with midpoint (30, 0)').toEqual([{cx: 30, cy: 0, tapCount: 1}]);
    });

    it('TapRecognizer supports pointers: 0, guards backward intervals, and enforces delayed mutual exclusivity', function() {
        var localEl = utils.createHitArea();

        // 1. pointers: 0 recognizes both 1-finger and 2-finger staggered taps once
        var mgr0 = track(new Hammer.Manager(localEl, {recognizers: [[Hammer.Tap, {pointers: 0}]]}));
        var taps0 = utils.recordEvents(mgr0, 'tap');
        utils.feedPoint(mgr0, $H.INPUT_START, 50, 50, {target: localEl, timeStamp: 10});
        utils.feedPoint(mgr0, $H.INPUT_END, 50, 50, {target: localEl, timeStamp: 20});
        expect(taps0.length, 'Tap({pointers: 0}) recognizes 1-finger tap').toBe(1);

        var f1 = {pointerId: 1, clientX: 50, clientY: 50};
        var f2 = {pointerId: 2, clientX: 60, clientY: 50};
        utils.feedInput(mgr0, $H.INPUT_START, [f1, f2], [f1, f2], {target: localEl, timeStamp: 50});
        utils.feedInput(mgr0, $H.INPUT_END, [f1, f2], [f2], {target: localEl, timeStamp: 60});
        utils.feedInput(mgr0, $H.INPUT_END, [f1], [f1], {target: localEl, timeStamp: 70});
        expect(taps0.length, 'Tap({pointers: 0}) emits once on final liftoff of a 2-finger tap').toBe(2);

        // 2. Backward wall-clock jump does not pair into a false doubletap
        var mgrBack = track(new Hammer.Manager(localEl, {
            recognizers: [[Hammer.Tap, {event: 'doubletap', taps: 2, interval: 100}]]
        }));
        var backDoubles = utils.recordEvents(mgrBack, 'doubletap');
        utils.feedPoint(mgrBack, $H.INPUT_START, 50, 50, {target: localEl, timeStamp: 100});
        utils.feedPoint(mgrBack, $H.INPUT_END, 50, 50, {target: localEl, timeStamp: 110});
        vi.setSystemTime(9_000);
        utils.feedPoint(mgrBack, $H.INPUT_START, 50, 50, {target: localEl, timeStamp: 120});
        utils.feedPoint(mgrBack, $H.INPUT_END, 50, 50, {target: localEl, timeStamp: 130});
        expect(backDoubles.length, 'backward wall-clock step resets doubletap count instead of firing').toBe(0);

        // 3. Two mutually exclusive delayed Tap timers in the same session only allow the first to emit
        var mgrEx = track(new Hammer.Manager(localEl, {recognizers: []}));
        var dummy = mgrEx.add(new Hammer.Pan({event: 'dummy', enable: false}));
        var fastTap = mgrEx.add(new Hammer.Tap({event: 'fasttap', interval: 20}));
        var slowTap = mgrEx.add(new Hammer.Tap({event: 'slowtap', interval: 50}));
        fastTap.requireFailure(dummy);
        slowTap.requireFailure(dummy);
        var exEvents = utils.recordEvents(mgrEx, 'fasttap slowtap');
        utils.feedPoint(mgrEx, $H.INPUT_START, 50, 50, {target: localEl, timeStamp: 10});
        utils.feedPoint(mgrEx, $H.INPUT_END, 50, 50, {target: localEl, timeStamp: 20});

        vi.advanceTimersByTime(80);
        expect(exEvents, 'second mutually exclusive delayed Tap timer is blocked once first recognized').toEqual(['fasttap']);
    });

    it('clones pCenter against listener mutation and rejects out-and-back drags exceeding threshold', function() {
        var localEl = utils.createHitArea();

        // 1. Mutating ev.center inside a tap listener must not corrupt doubletap posThreshold comparison
        var mgr = track(new Hammer.Manager(localEl, {
            recognizers: [
                [Hammer.Tap, {event: 'doubletap', taps: 2, interval: 200}],
                [Hammer.Tap, {event: 'tap', interval: 200}]
            ]
        }));
        mgr.get('doubletap').recognizeWith('tap');
        var doubles = [];
        mgr.on('tap', function(ev) {
            ev.center.x = 9999;
            ev.center.y = 9999;
        });
        mgr.on('doubletap', function(ev) {
            doubles.push(ev.tapCount);
        });
        utils.feedPoint(mgr, $H.INPUT_START, 50, 50, {target: localEl});
        vi.advanceTimersByTime(10);
        utils.feedPoint(mgr, $H.INPUT_END, 50, 50, {target: localEl});
        vi.advanceTimersByTime(50);
        utils.feedPoint(mgr, $H.INPUT_START, 52, 50, {target: localEl});
        vi.advanceTimersByTime(10);
        utils.feedPoint(mgr, $H.INPUT_END, 52, 50, {target: localEl});
        expect(doubles, 'mutating ev.center in tap handler does not break subsequent doubletap').toEqual([2]);

        // 2. Out-and-back drag exceeding threshold within 250ms must not emit tap
        var solo = track(new Hammer.Manager(localEl, {recognizers: [[Hammer.Tap]]}));
        var taps = utils.recordEvents(solo, 'tap');
        utils.feedPoint(solo, $H.INPUT_START, 50, 50, {target: localEl});
        vi.advanceTimersByTime(40);
        utils.feedPoint(solo, $H.INPUT_MOVE, 200, 50, {target: localEl});
        vi.advanceTimersByTime(40);
        utils.feedPoint(solo, $H.INPUT_MOVE, 52, 50, {target: localEl});
        vi.advanceTimersByTime(20);
        utils.feedPoint(solo, $H.INPUT_END, 52, 50, {target: localEl});
        expect(taps, '200px out-and-back drag does not emit tap').toEqual([]);

        // Next clean tap succeeds normally
        vi.advanceTimersByTime(50);
        utils.feedPoint(solo, $H.INPUT_START, 52, 50, {target: localEl});
        vi.advanceTimersByTime(10);
        utils.feedPoint(solo, $H.INPUT_END, 52, 50, {target: localEl});
        expect(taps, 'subsequent clean tap succeeds after rejected out-and-back drag').toEqual(['tap']);
    });
});
