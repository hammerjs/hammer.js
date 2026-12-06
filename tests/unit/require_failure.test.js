import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { utils } from '../helpers/utils.js';

var pressPeriod = 40;
var pressThreshold = 20;
var managers;

function track(mgr) {
    managers.push(mgr);
    return mgr;
}

function createPressPair(blocker, blockerEvent) {
    var area = utils.createHitArea();
    var mgr = track(new Hammer(area, {recognizers: []}));
    var press = new Hammer.Press({time: pressPeriod, threshold: pressThreshold});

    mgr.add([blocker, press]);
    blocker.recognizeWith(press);
    press.requireFailure(blocker);

    return {
        el: area,
        hammer: mgr,
        pressEvents: utils.recordEvents(mgr, 'press'),
        blockerEvents: utils.recordEvents(mgr, blockerEvent)
    };
}

describe('Require Failure', function() {
    beforeEach(function() {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        managers = [];
    });

    afterEach(function() {
        while (managers.length) {
            managers.pop().destroy();
        }
        vi.useRealTimers();
    });

    it('Swipe & Press: press fires when swipe fails, pressup blocked when swipe recognizes', function() {
        expect.assertions(4);

        var allowRig = createPressPair(new Hammer.Swipe({threshold: 1}), 'swipe');
        var blockRig = createPressPair(new Hammer.Swipe({threshold: 1}), 'swipe');
        var blockPressUp = utils.recordEvents(blockRig.hammer, 'pressup');

        // Hold without swiping on allowRig -> press should fire
        utils.dispatchTouchEvent(allowRig.el, 'start', 50, 50, 10);

        // Start press on blockRig, let press recognize, then finish with a fast swipe (< pressThreshold)
        utils.feedPoint(blockRig.hammer, $H.INPUT_START, 50, 50, {target: blockRig.el, timeStamp: 10});

        vi.advanceTimersByTime(pressPeriod + 40);
        utils.feedPoint(blockRig.hammer, $H.INPUT_MOVE, 58, 50, {target: blockRig.el, timeStamp: 60});
        utils.feedPoint(blockRig.hammer, $H.INPUT_END, 65, 50, {target: blockRig.el, timeStamp: 68});

        expect(allowRig.pressEvents.length, 'press fires when swipe does not recognize').toBe(1);
        expect(blockRig.pressEvents.length, 'press recognized before swipe end').toBe(1);
        expect(blockRig.blockerEvents.length > 0, 'swipe gesture recognized').toBeTruthy();
        expect(blockPressUp.length, 'pressup blocked by requireFailure(swipe) when swipe recognizes').toBe(0);
    });

    it('Pan & Press: press fires when pan fails, blocked when pan recognizes', function() {
        expect.assertions(3);

        var allowRig = createPressPair(new Hammer.Pan({threshold: 1}), 'panstart');
        var blockRig = createPressPair(new Hammer.Pan({threshold: 1}), 'panstart');

        utils.dispatchTouchEvent(allowRig.el, 'start', 50, 50, 10);
        utils.dispatchTouchEvent(blockRig.el, 'start', 50, 50, 20);
        utils.dispatchTouchEvent(blockRig.el, 'move', 50 + pressThreshold / 4, 50, 20);

        vi.advanceTimersByTime(pressPeriod + 40);
        expect(allowRig.pressEvents.length, 'press fires when pan does not recognize').toBe(1);
        expect(blockRig.blockerEvents.length > 0, 'pan gesture recognized').toBeTruthy();
        expect(blockRig.pressEvents.length, 'press blocked while pan recognizes').toBe(0);
    });

    it('recognizeWith and requireFailure ignore unknown names and Manager.remove cleans up links', function() {
        var localEl = utils.createHitArea();
        var mgr = track(new Hammer.Manager(localEl, {recognizers: []}));
        var swipe = mgr.add(new Hammer.Swipe());
        var pan = mgr.add(new Hammer.Pan({threshold: 5}));
        var tap = mgr.add(new Hammer.Tap({event: 'tap'}));
        tap.requireFailure(pan);
        pan.requireFailure(swipe);
        tap.recognizeWith(pan);

        var initialSimultaneous = Object.keys(pan.simultaneous).length;
        var initialRequireFail = pan.requireFail.length;
        expect(pan.recognizeWith('nonexistent'), 'recognizeWith returns recognizer for unknown name').toBe(pan);
        expect(pan.dropRecognizeWith('nonexistent'), 'dropRecognizeWith returns recognizer for unknown name').toBe(pan);
        expect(pan.requireFailure('nonexistent'), 'requireFailure returns recognizer for unknown name').toBe(pan);
        expect(pan.dropRequireFailure('nonexistent'), 'dropRequireFailure returns recognizer for unknown name').toBe(pan);
        expect(Object.keys(pan.simultaneous).length === initialSimultaneous &&
            pan.requireFail.length === initialRequireFail &&
            pan.canEmit(), 'unknown recognizer names leave links unchanged and canEmit safe').toBeTruthy();

        var tapEvents = utils.recordEvents(mgr, 'tap');

        // Put pan into STATE_BEGAN, then remove pan mid-gesture
        utils.dispatchTouchEvent(localEl, 'start', 10, 10);
        utils.dispatchTouchEvent(localEl, 'move', 30, 10);
        mgr.remove('pan');

        expect(pan.state, 'removed recognizer state reset to STATE_POSSIBLE').toBe(Hammer.STATE_POSSIBLE);
        expect(pan.requireFail.length, 'Manager.remove clears outgoing requireFail on removed recognizer').toBe(0);
        expect(Object.keys(pan.simultaneous).length, 'Manager.remove clears outgoing simultaneous on removed recognizer').toBe(0);
        expect(tap.requireFail.length, 'dangling requireFailure reference dropped from remaining recognizer').toBe(0);
        expect(tap.canRecognizeWith(pan), 'dangling recognizeWith reference dropped from remaining recognizer').toBe(false);
        expect(tap.canEmit(), 'remaining dependent recognizer is no longer permanently blocked').toBe(true);

        utils.dispatchTap(localEl, 20, 20);
        expect(tapEvents.length, 'dependent tap recognizes after active required recognizer is removed').toBe(1);
    });

    it('requireFailure is directed (works with default Hammer preset and 3 rapid taps) and cancels armed dependents on commit', function() {
        expect.assertions(8);

        var localEl = utils.createHitArea();
        var mc = track(new Hammer(localEl));
        mc.get('tap').set({interval: 40});
        mc.get('doubletap').set({interval: 40});
        mc.get('tap').requireFailure('doubletap');

        expect(mc.get('doubletap').requireFail.length, 'tap.requireFailure("doubletap") does not add reverse link onto doubletap').toBe(0);

        var taps = utils.recordEvents(mc, 'tap');
        var doubleTaps = utils.recordEvents(mc, 'doubletap');
        mc.on('doubletap', function() {
            // Disabling doubletap inside its handler must not allow a dangling tap timer to fire
            mc.get('doubletap').set({enable: false});
        });

        // 2 rapid taps on default preset (tap listed before doubletap) must fire doubletap and immediately cancel tap timer
        utils.dispatchTap(localEl, 50, 50, 2);
        expect(doubleTaps.length, 'doubletap fires immediately on default Hammer preset even when tap.requireFailure("doubletap") is set').toBe(1);
        expect(mc.get('tap')._timer, 'committing doubletap immediately cancels pending tap timer').toBe(null);

        // 3 rapid taps must still emit doubletap on tap 2
        var localEl2 = utils.createHitArea();
        var mc2 = track(new Hammer.Manager(localEl2, {recognizers: []}));
        var dt2 = mc2.add(new Hammer.Tap({event: 'doubletap', taps: 2, interval: 40}));
        var st2 = mc2.add(new Hammer.Tap({event: 'tap', taps: 1, interval: 40}));
        st2.recognizeWith(dt2);
        st2.requireFailure(dt2);
        var dt2Events = utils.recordEvents(mc2, 'doubletap');
        utils.dispatchTap(localEl2, 50, 50, 3);
        expect(dt2Events.length, '3 rapid taps emit doubletap on tap 2 without being swallowed').toBe(1);

        // Reverse order [doubletap, tap]: disabling doubletap in its handler still suppresses tap on that gesture, then allows next tap
        var localEl3 = utils.createHitArea();
        var mc3 = track(new Hammer.Manager(localEl3, {recognizers: []}));
        var dt3 = mc3.add(new Hammer.Tap({event: 'doubletap', taps: 2, interval: 40}));
        var st3 = mc3.add(new Hammer.Tap({event: 'tap', taps: 1, interval: 40}));
        st3.recognizeWith(dt3);
        st3.requireFailure(dt3);
        var dt3Events = utils.recordEvents(mc3, 'doubletap');
        var st3Events = utils.recordEvents(mc3, 'tap');
        mc3.on('doubletap', function() {
            dt3.set({enable: false});
        });
        utils.dispatchTap(localEl3, 50, 50, 2);
        expect(dt3Events.length, 'reverse-ordered doubletap fires on tap 2').toBe(1);
        expect(st3Events.length, 'disabling doubletap in handler suppresses later-ordered tap on same gesture').toBe(0);

        utils.dispatchTap(localEl3, 50, 50, 1);

        vi.advanceTimersByTime(70);
        expect(taps.length, 'single tap remains suppressed even after doubletap disables itself').toBe(0);
        expect(st3Events.length, 'subsequent single tap fires cleanly once doubletap is disabled').toBe(1);
    });

    it('cross-manager requireFailure does not deadlock after prior session ends and cleans up on destroy', function() {
        var outerEl = utils.createHitArea();
        var innerEl = document.createElement('div');
        outerEl.appendChild(innerEl);

        var outerMgr = track(new Hammer.Manager(outerEl, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10}]]
        }));
        var innerMgr = track(new Hammer.Manager(innerEl, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_VERTICAL, threshold: 10}]]
        }));
        outerMgr.get('pan').requireFailure(innerMgr.get('pan'));

        var outerStarts = utils.recordEvents(outerMgr, 'panstart');

        // Session 1: vertical pan on inner finishes in STATE_ENDED
        utils.feedPoint(innerMgr, $H.INPUT_START, 50, 10, {target: innerEl, timeStamp: 10});
        utils.feedPoint(innerMgr, $H.INPUT_MOVE, 50, 60, {target: innerEl, timeStamp: 25});
        utils.feedPoint(innerMgr, $H.INPUT_END, 50, 60, {target: innerEl, timeStamp: 40});

        // Session 2: horizontal pan on outer (outside inner) must NOT be deadlocked by inner's stale terminal state
        utils.feedPoint(outerMgr, $H.INPUT_START, 10, 50, {target: outerEl, timeStamp: 100});
        utils.feedPoint(outerMgr, $H.INPUT_MOVE, 60, 50, {target: outerEl, timeStamp: 120});
        utils.feedPoint(outerMgr, $H.INPUT_END, 60, 50, {target: outerEl, timeStamp: 135});
        expect(outerStarts.length, 'outer pan recognizes after inner pan finished in an earlier session').toBe(1);

        // Destroying innerMgr drops cross-manager requireFail links from outerMgr and innerPan
        var innerPan = innerMgr.get('pan');
        innerMgr.destroy();
        expect(outerMgr.get('pan').requireFail.length, 'destroying inner manager drops dangling cross-manager requireFail from outer manager').toBe(0);
        expect(innerPan.requireFail.length, 'destroying manager clears recognizer requireFail').toBe(0);
    });

    it('requireFailure is order-independent, recovers after cross-manager soft stop(), and ignores STATE_CANCELLED', function() {
        var localEl = utils.createHitArea();

        // 1. Order-independent: tap added BEFORE doubletap WITHOUT recognizeWith
        var mgr = track(new Hammer.Manager(localEl, {recognizers: []}));
        var tap = mgr.add(new Hammer.Tap({event: 'tap', interval: 40}));
        var doubletap = mgr.add(new Hammer.Tap({event: 'doubletap', taps: 2, interval: 40}));
        tap.requireFailure(doubletap);
        var events = utils.recordEvents(mgr, 'tap doubletap');
        utils.dispatchTap(localEl, 40, 40, 2);
        expect(events, 'doubletap recognizes even when tap was added first without recognizeWith').toEqual(['doubletap']);

        // 2. Order-independent: pan added BEFORE pinch with pan.requireFailure(pinch)
        var mgr2 = track(new Hammer.Manager(localEl, {recognizers: []}));
        var pan2 = mgr2.add(new Hammer.Pan({pointers: 0, threshold: 5}));
        var pinch2 = mgr2.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        pan2.requireFailure(pinch2);
        var events2 = utils.recordEvents(mgr2, 'panstart pinchstart');
        var f1 = {pointerId: 1, clientX: 50, clientY: 50};
        var f2 = {pointerId: 2, clientX: 150, clientY: 50};
        utils.feedInput(mgr2, $H.INPUT_START, [f1, f2], [f1, f2], {target: localEl, timeStamp: 10});
        utils.feedInput(mgr2, $H.INPUT_MOVE, [{pointerId: 1, clientX: 70, clientY: 50}, {pointerId: 2, clientX: 220, clientY: 50}], null, {target: localEl, timeStamp: 25});
        expect(events2, 'pinch evaluates before dependent pan regardless of registration order').toEqual(['pinchstart']);

        // 3. Cross-manager soft stop() does not permanently deadlock outer requireFailure
        var outerEl = utils.createHitArea();
        var innerEl = document.createElement('div');
        outerEl.appendChild(innerEl);
        var outerMgr = track(new Hammer.Manager(outerEl, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5}]]
        }));
        var innerMgr = track(new Hammer.Manager(innerEl, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5}]]
        }));
        outerMgr.get('pan').requireFailure(innerMgr.get('pan'));
        innerMgr.on('panstart', function() {
            innerMgr.stop();
        });
        utils.feedPoint(innerMgr, $H.INPUT_START, 10, 10, {target: innerEl, timeStamp: 10});
        utils.feedPoint(innerMgr, $H.INPUT_MOVE, 30, 10, {target: innerEl, timeStamp: 20});
        utils.feedPoint(innerMgr, $H.INPUT_END, 30, 10, {target: innerEl, timeStamp: 30});

        var outerStarts = utils.recordEvents(outerMgr, 'panstart');
        utils.feedPoint(outerMgr, $H.INPUT_START, 10, 50, {target: outerEl, timeStamp: 100});
        utils.feedPoint(outerMgr, $H.INPUT_MOVE, 30, 50, {target: outerEl, timeStamp: 115});
        utils.feedPoint(outerMgr, $H.INPUT_END, 30, 50, {target: outerEl, timeStamp: 130});
        expect(outerStarts.length, 'outer pan recovers cleanly after inner manager soft stop()').toBe(1);

        // 4. Active required Pan clears same-manager dependent timer; STATE_CANCELLED leaves cross-manager timer armed (still rejected at fire time)
        var mgr3 = track(new Hammer.Manager(localEl, {recognizers: []}));
        var reqPan = mgr3.add(new Hammer.Pan({pointers: 1, threshold: 5}));
        var depPress = mgr3.add(new Hammer.Press({pointers: 1, time: 25, threshold: 30}));
        depPress.recognizeWith(reqPan);
        depPress.requireFailure(reqPan);
        utils.feedInput(mgr3, $H.INPUT_START, [{pointerId: 1, clientX: 50, clientY: 50}], null, {target: localEl, timeStamp: 10});
        expect(depPress._timer !== null, 'same-manager dependent press timer armed on start').toBe(true);
        utils.feedInput(mgr3, $H.INPUT_MOVE, [{pointerId: 1, clientX: 60, clientY: 50}], null, {target: localEl, timeStamp: 20});
        expect(depPress._timer, 'committing required Pan immediately cancels same-manager dependent timer').toBe(null);

        // Arm a cross-manager dependent timer and emit STATE_CANCELLED on reqPan
        var otherEl = utils.createHitArea();
        var otherMgr = track(new Hammer.Manager(otherEl, {recognizers: []}));
        var crossDep = otherMgr.add(new Hammer.Press({pointers: 1, time: 40, threshold: 30}));
        var crossEvents = utils.recordEvents(otherMgr, 'press');
        crossDep.requireFailure(reqPan);
        utils.feedPoint(otherMgr, $H.INPUT_START, 50, 50, {target: otherEl, timeStamp: 22});
        expect(crossDep._timer !== null, 'cross-manager dependent press timer is armed').toBe(true);
        utils.feedInput(mgr3, $H.INPUT_CANCEL, [{pointerId: 1, clientX: 60, clientY: 50}], null, {target: localEl, timeStamp: 25});
        expect(crossDep._timer !== null, 'STATE_CANCELLED on required recognizer does not kill armed _requiredBy timer').toBe(true);

        vi.advanceTimersByTime(60);
        expect(crossEvents, 'crossDep does not emit press when reqPan stayed in STATE_CANCELLED').toEqual([]);
        expect(events.length, 'tap remained suppressed after interval').toBe(1);
    });

    it('handles transitive & circular requireFailure graphs, functional dropRequireFailure, and Swipe cancelling active Pan', function() {
        var area = utils.createHitArea();

        // 1. Transitive chain C -> B -> A registered as [C, B, A] evaluates A before B before C
        var mcChain = track(new Hammer.Manager(area, {recognizers: []}));
        var cTap = mcChain.add(new Hammer.Tap({event: 'ctap', taps: 1, interval: 40}));
        var bTap = mcChain.add(new Hammer.Tap({event: 'btap', taps: 2, interval: 40}));
        var aTap = mcChain.add(new Hammer.Tap({event: 'atap', taps: 3, interval: 40}));
        cTap.requireFailure(bTap);
        bTap.requireFailure(aTap);
        var chainEvents = utils.recordEvents(mcChain, 'atap btap ctap');
        for (var i = 0; i < 3; i++) {
            utils.feedPoint(mcChain, $H.INPUT_START, 20, 20, {target: area});
            vi.advanceTimersByTime(5);
            utils.feedPoint(mcChain, $H.INPUT_END, 20, 20, {target: area});
            vi.advanceTimersByTime(10);
        }
        vi.advanceTimersByTime(60);
        expect(chainEvents, 'triple tap suppresses btap and ctap despite reversed registration order').toEqual(['atap']);

        // 2. Functional dropRequireFailure invalidates _evalOrder and unblocks immediate emission
        cTap.dropRequireFailure(bTap);
        expect(cTap.hasRequireFailures()).toBe(false);
        chainEvents.length = 0;
        utils.feedPoint(mcChain, $H.INPUT_START, 20, 20, {target: area});
        vi.advanceTimersByTime(5);
        utils.feedPoint(mcChain, $H.INPUT_END, 20, 20, {target: area});
        expect(chainEvents, 'dropping requireFailure lets ctap emit immediately without waiting for interval').toEqual(['ctap']);

        // 3. Circular / mutual requireFailure (A <-> B) terminates getEvalOrder cleanly without stack overflow
        var mcCycle = track(new Hammer.Manager(area, {recognizers: []}));
        var pA = mcCycle.add(new Hammer.Pan({event: 'pana', threshold: 5}));
        var pB = mcCycle.add(new Hammer.Pan({event: 'panb', threshold: 5}));
        pA.requireFailure(pB);
        pB.requireFailure(pA);
        expect(function() {
            utils.feedPoint(mcCycle, $H.INPUT_START, 10, 10, {target: area, timeStamp: 10});
            utils.feedPoint(mcCycle, $H.INPUT_MOVE, 30, 10, {target: area, timeStamp: 20});
            utils.feedPoint(mcCycle, $H.INPUT_END, 30, 10, {target: area, timeStamp: 30});
        }).not.toThrow();

        // 4. Swipe winning cancels simultaneous active Pan that requires Swipe failure
        var mcSwipe = track(new Hammer.Manager(area, {recognizers: []}));
        var pan = mcSwipe.add(new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5}));
        var swipe = mcSwipe.add(new Hammer.Swipe({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 20, velocity: 0.3}));
        pan.recognizeWith(swipe);
        pan.requireFailure(swipe);
        var swEvents = utils.recordEvents(mcSwipe, 'panstart pancancel panend swiperight swipe');
        utils.feedPoint(mcSwipe, $H.INPUT_START, 10, 10, {target: area, timeStamp: 100});
        utils.feedPoint(mcSwipe, $H.INPUT_MOVE, 40, 10, {target: area, timeStamp: 112});
        utils.feedPoint(mcSwipe, $H.INPUT_END, 90, 10, {target: area, timeStamp: 124});
        expect(swEvents, 'winning Swipe cancels active required-failure Pan before emitting swipe').toEqual([
            'panstart', 'pancancel', 'swiperight', 'swipe'
        ]);
    });

    it('handles QuickScale requireFailure in reversed registration order and disarms pending QuickScale when required Pan commits', function() {
        var area = utils.createHitArea();
        var pan = new Hammer.Pan({threshold: 0, direction: Hammer.DIRECTION_ALL});
        var quickscale = new Hammer.QuickScale({threshold: 10});
        pan.requireFailure(quickscale);
        var mc = track(new Hammer.Manager(area));
        mc.add([pan, quickscale]);
        var events = utils.recordEvents(mc, 'panstart quickscalestart');

        // Tap + vertical drag activates QuickScale and blocks threshold: 0 Pan even when registered first
        utils.feedPoint(mc, $H.INPUT_START, 50, 50, {target: area});
        utils.feedPoint(mc, $H.INPUT_END, 50, 50, {target: area});
        utils.feedPoint(mc, $H.INPUT_START, 50, 50, {target: area});
        utils.feedPoint(mc, $H.INPUT_MOVE, 50, 70, {target: area});
        utils.feedPoint(mc, $H.INPUT_END, 50, 70, {target: area});
        expect(events).toEqual(['quickscalestart']);

        // Tap + horizontal drag fails QuickScale and hands off to Pan
        events.length = 0;
        utils.feedPoint(mc, $H.INPUT_START, 50, 50, {target: area});
        utils.feedPoint(mc, $H.INPUT_END, 50, 50, {target: area});
        utils.feedPoint(mc, $H.INPUT_START, 50, 50, {target: area});
        utils.feedPoint(mc, $H.INPUT_MOVE, 70, 50, {target: area});
        utils.feedPoint(mc, $H.INPUT_END, 70, 50, {target: area});
        expect(events).toEqual(['panstart']);

        // Armed QuickScale disarms immediately when a required Pan commits
        var area2 = utils.createHitArea();
        var pan2 = new Hammer.Pan({threshold: 5, direction: Hammer.DIRECTION_HORIZONTAL});
        var qs2 = new Hammer.QuickScale({threshold: 15});
        qs2.recognizeWith(pan2);
        qs2.requireFailure(pan2);
        var mc2 = track(new Hammer.Manager(area2));
        mc2.add([pan2, qs2]);

        utils.feedPoint(mc2, $H.INPUT_START, 50, 50, {target: area2});
        utils.feedPoint(mc2, $H.INPUT_END, 50, 50, {target: area2});
        utils.feedPoint(mc2, $H.INPUT_START, 50, 50, {target: area2});
        expect(qs2.state).toBe(Hammer.STATE_PENDING);
        expect(mc2.touchAction.actions).toBe('none');

        utils.feedPoint(mc2, $H.INPUT_MOVE, 60, 50, {target: area2});
        expect(qs2.state).toBe(Hammer.STATE_FAILED);
        expect(mc2.touchAction.actions).toBe('pan-y pinch-zoom');
    });
});
