import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, manager;

describe('Press Gesture', function() {
    beforeEach(function() {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        el = utils.createHitArea();
    });

    afterEach(function() {
        if (manager) {
            manager.destroy();
            manager = null;
        }
        vi.useRealTimers();
    });

    it('clears timer on END/CANCEL, rejects exact threshold boundary, out-and-back move, and 2nd-pointer invalidation', function() {
        manager = new Hammer.Manager(el, {recognizers: [[Hammer.Press, {time: 20, threshold: 9}]]});
        var events = utils.recordEvents(manager, 'press pressup');

        // 1. Exact threshold boundary (distance === 9) invalidates pending press (strictly < threshold)
        utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
        vi.advanceTimersByTime(10);
        utils.feedPoint(manager, $H.INPUT_MOVE, 59, 50, {target: el});
        vi.advanceTimersByTime(25);
        utils.feedPoint(manager, $H.INPUT_END, 59, 50, {target: el});
        expect(events, 'movement equal to threshold (9px) invalidates pending press').toEqual([]);

        // 2. Movement beyond threshold invalidates pending press even if pointer returns within threshold
        utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
        vi.advanceTimersByTime(10);
        utils.feedPoint(manager, $H.INPUT_MOVE, 75, 50, {target: el});
        vi.advanceTimersByTime(20);
        utils.feedPoint(manager, $H.INPUT_MOVE, 52, 50, {target: el});
        vi.advanceTimersByTime(10);
        utils.feedPoint(manager, $H.INPUT_END, 52, 50, {target: el});
        expect(events, 'pressup is not emitted after movement invalidated the press').toEqual([]);

        // 3. Second finger cancels pending press; lifting second finger keeps press invalidated
        var p1 = {pointerId: 1, clientX: 50, clientY: 50};
        var p2 = {pointerId: 2, clientX: 52, clientY: 50};
        utils.feedInput(manager, $H.INPUT_START, [p1], [p1], {target: el});
        vi.advanceTimersByTime(5);
        utils.feedInput(manager, $H.INPUT_START, [p1, p2], [p2], {target: el});
        vi.advanceTimersByTime(5);
        utils.feedInput(manager, $H.INPUT_END, [p1, p2], [p2], {target: el});
        vi.advanceTimersByTime(30);
        utils.feedInput(manager, $H.INPUT_END, [p1], [p1], {target: el});
        expect(events, 'pressup is not emitted after a second pointer invalidated the press').toEqual([]);

        // 4. INPUT_END and INPUT_CANCEL before timer runs clear timer and emit nothing
        utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
        vi.advanceTimersByTime(15);
        utils.feedPoint(manager, $H.INPUT_END, 50, 50, {target: el});
        expect(events, 'pressup is not emitted if press timer did not fire before end').toEqual([]);

        utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
        vi.advanceTimersByTime(15);
        utils.feedPoint(manager, $H.INPUT_CANCEL, 50, 50, {target: el});
        vi.advanceTimersByTime(60);
        expect(events, 'no stale press event fires after end or cancel').toEqual([]);
    });

    it('supports time: 0 synchronous press, timed pointers: 2, post-recognition cancel/2nd-finger, and non-zero time', function() {
        manager = new Hammer.Manager(el, {recognizers: [[Hammer.Press, {time: 0}]]});
        var events = [];
        manager.on('press pressup', function(ev) {
            events.push({type: ev.type, isFinal: ev.isFinal, target: ev.target, cx: ev.center.x});
        });

        utils.feedPoint(manager, $H.INPUT_START, 20, 20, {target: el});
        expect(events.map(function(e) { return e.type; }), 'press fires synchronously on INPUT_START when time is 0').toEqual(['press']);
        expect(events[0].target).toBe(el);
        expect(events[0].isFinal).toBe(false);

        utils.feedPoint(manager, $H.INPUT_MOVE, 22, 20, {target: el});
        expect(events.length, 'INPUT_MOVE within threshold does not re-emit press').toBe(1);

        utils.feedPoint(manager, $H.INPUT_END, 22, 20, {target: el});
        expect(events.map(function(e) { return e.type; }), 'pressup fires on immediate INPUT_END when time is 0').toEqual(['press', 'pressup']);
        expect(events[1].isFinal).toBe(true);

        // Moving past threshold, INPUT_CANCEL, or 2nd finger landing after press started suppresses pressup
        events.length = 0;
        utils.feedPoint(manager, $H.INPUT_START, 20, 20, {target: el});
        utils.feedPoint(manager, $H.INPUT_END, 60, 20, {target: el});
        expect(events.map(function(e) { return e.type; }), 'moving beyond threshold cancels pressup').toEqual(['press']);

        events.length = 0;
        utils.feedPoint(manager, $H.INPUT_START, 20, 20, {target: el});
        utils.feedPoint(manager, $H.INPUT_CANCEL, 20, 20, {target: el});
        expect(events.map(function(e) { return e.type; }), 'INPUT_CANCEL after press emits no pressup').toEqual(['press']);

        events.length = 0;
        var a1 = {pointerId: 1, clientX: 20, clientY: 20};
        var a2 = {pointerId: 2, clientX: 40, clientY: 20};
        utils.feedInput(manager, $H.INPUT_START, [a1], [a1], {target: el});
        utils.feedInput(manager, $H.INPUT_START, [a1, a2], [a2], {target: el});
        utils.feedInput(manager, $H.INPUT_END, [a1, a2], [a1, a2], {target: el});
        expect(events.map(function(e) { return e.type; }), '2nd finger landing after active 1-finger press suppresses pressup').toEqual(['press']);

        // Timed pointers: 2 with sequential finger touchdown and staggered liftoff
        events.length = 0;
        manager.add(new Hammer.Press({pointers: 2, time: 25}));
        utils.feedInput(manager, $H.INPUT_START, [a1], [a1], {target: el});
        vi.advanceTimersByTime(5);
        utils.feedInput(manager, $H.INPUT_START, [a1, a2], [a2], {target: el});
        expect(events, 'timed pointers: 2 waits for hold duration').toEqual([]);
        vi.advanceTimersByTime(25);
        expect(events.map(function(e) { return e.type; }), 'timed pointers: 2 emits press after 25ms').toEqual(['press']);
        expect(events[0].cx, '2-finger press center is midpoint (30)').toBe(30);
        utils.feedInput(manager, $H.INPUT_END, [a1, a2], [a2], {target: el});
        utils.feedInput(manager, $H.INPUT_END, [a1], [a1], {target: el});
        expect(events.map(function(e) { return e.type; }), 'timed pointers: 2 emits pressup on release').toEqual(['press', 'pressup']);

        // Default non-zero time waits asynchronously
        events.length = 0;
        manager.add(new Hammer.Press({time: 251}));
        utils.feedPoint(manager, $H.INPUT_START, 20, 20, {target: el});
        expect(events, 'non-zero time press does not fire synchronously').toEqual([]);
        utils.feedPoint(manager, $H.INPUT_END, 20, 20, {target: el});
    });

    it('respects requireFailure via real Pan drag, updates pending center/deltaTime on sub-threshold move, and stays active across jitter', function() {
        // 1. Cross-manager active Pan blocks time: 0 press; blocker ends/fails before release -> no stray pressup
        var otherEl = utils.createHitArea();
        var otherMgr = new Hammer.Manager(otherEl, {recognizers: [[Hammer.Pan, {threshold: 2}]]});
        manager = new Hammer.Manager(el, {recognizers: []});
        try {
            var crossPan = otherMgr.get('pan');
            var pressZero = manager.add(new Hammer.Press({event: 'press', time: 0, threshold: 9}));
            pressZero.requireFailure(crossPan);
            var events = utils.recordEvents(manager, 'press pressup');

            utils.feedPoint(otherMgr, $H.INPUT_START, 10, 10, {target: otherEl});
            utils.feedPoint(otherMgr, $H.INPUT_MOVE, 20, 10, {target: otherEl});
            expect(crossPan.state).toBe($H.STATE_BEGAN);

            utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
            utils.feedPoint(otherMgr, $H.INPUT_CANCEL, 20, 10, {target: otherEl});
            vi.advanceTimersByTime(10);
            utils.feedPoint(manager, $H.INPUT_END, 50, 50, {target: el});
            expect(events, 'blocked cross-manager time:0 press does not emit pressup when blocker cancels').toEqual([]);

            // 2. Same-manager Pan({threshold: 2}) winning during hold blocks timed Press({threshold: 9})
            var localPan = manager.add(new Hammer.Pan({threshold: 2}));
            var pressTimed = manager.add(new Hammer.Press({event: 'press', time: 20, threshold: 9}));
            pressTimed.recognizeWith(localPan);
            pressTimed.requireFailure(localPan);

            utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
            vi.advanceTimersByTime(5);
            utils.feedPoint(manager, $H.INPUT_MOVE, 54, 50, {target: el});
            expect(localPan.state).toBe($H.STATE_BEGAN);
            vi.advanceTimersByTime(30);
            utils.feedPoint(manager, $H.INPUT_END, 54, 50, {target: el});
            expect(events, 'timed press blocked by active required Pan emits neither press nor pressup').toEqual([]);

            // 3. Unblocked timed press with sub-threshold move during pending hold updates ev.center and ev.deltaTime
            var payloads = [];
            var tap2 = manager.add(new Hammer.Tap({time: 250, interval: 30}));
            tap2.recognizeWith(pressTimed);
            tap2.requireFailure(pressTimed);
            manager.on('press pressup tap', function(ev) {
                payloads.push({type: ev.type, cx: ev.center.x, deltaTime: ev.deltaTime});
            });
            utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
            vi.advanceTimersByTime(10);
            utils.feedPoint(manager, $H.INPUT_MOVE, 52, 50, {target: el});
            vi.advanceTimersByTime(10);
            expect(payloads, 'pending sub-threshold move updates emitted press center and deltaTime').toEqual([
                {type: 'press', cx: 52, deltaTime: 20}
            ]);

            // 1px jitter after press recognized keeps press active and suppresses requireFailure(press) tap
            vi.advanceTimersByTime(10);
            utils.feedPoint(manager, $H.INPUT_MOVE, 51, 50, {target: el});
            vi.advanceTimersByTime(10);
            utils.feedPoint(manager, $H.INPUT_END, 51, 50, {target: el});
            vi.advanceTimersByTime(40);
            expect(payloads.map(function(p) { return p.type; }), 'jitter after press keeps pressup and blocks tap').toEqual(['press', 'pressup']);
            expect(pressTimed.state, 'press ended cleanly in STATE_RECOGNIZED').toBe($H.STATE_RECOGNIZED);
        } finally {
            otherMgr.destroy();
        }
    });

    it('PressRecognizer timer respects dynamic enable, active exclusive recognizer, set({enable: false}), and clears _input', function() {
        var pressAllowed = true;

        manager = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {threshold: 2}],
                [Hammer.Press, {time: 20, threshold: 9, enable: function() { return pressAllowed; }}]
            ]
        });
        var events = utils.recordEvents(manager, 'press press2');
        var press = manager.get('press');

        // 1. Dynamic enable callback turning false blocks pending timer
        utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
        pressAllowed = false;
        vi.advanceTimersByTime(30);
        utils.feedPoint(manager, $H.INPUT_END, 50, 50, {target: el});
        expect(events, 'disabled pending press does not fire').toEqual([]);
        expect(press._input, 'disabled press timer cleared _input via reset()').toBe(null);

        // 2. Press.set({enable: false}) clears pending timer, _input, and sets STATE_FAILED
        var press2 = manager.add(new Hammer.Press({event: 'press2', time: 20, threshold: 9}));
        utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
        expect(press2._input !== null, 'Press stores _input while pending').toBe(true);
        press2.set({enable: false});
        expect(press2._input, 'Press.set({enable: false}) resets and clears _input').toBe(null);
        expect(press2.state, 'Press.set({enable: false}) marks recognizer STATE_FAILED').toBe($H.STATE_FAILED);
        utils.feedPoint(manager, $H.INPUT_END, 50, 50, {target: el});

        // 3. Real active exclusive Pan (moving 4px > pan threshold 2, < press threshold 9) cancels/blocks pending Press
        press2.set({enable: true});
        utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
        vi.advanceTimersByTime(5);
        utils.feedPoint(manager, $H.INPUT_MOVE, 54, 50, {target: el});
        vi.advanceTimersByTime(30);
        utils.feedPoint(manager, $H.INPUT_END, 54, 50, {target: el});
        expect(events, 'pending Press timer does not fire when exclusive Pan starts').toEqual([]);

        // 4. Press._input is nulled after emitting
        press2.set({time: 0});
        utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
        expect(press2._input, 'Press._input is nulled after emitting press').toBe(null);
        utils.feedPoint(manager, $H.INPUT_END, 50, 50, {target: el});
    });

    it('PressRecognizer blocks exclusive Tap on emit and moving past threshold releases Pan', function() {
        // 1. Synchronous press (time: 0) with Tap earlier in preset and no intermediate INPUT_MOVE
        manager = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap, {time: 250}],
                [Hammer.Press, {time: 0, threshold: 9}]
            ]
        });
        var events = utils.recordEvents(manager, 'press pressup tap');
        utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
        vi.advanceTimersByTime(50);
        utils.feedPoint(manager, $H.INPUT_END, 50, 50, {target: el});
        expect(events, 'time:0 press without intermediate move emits press + pressup and blocks tap').toEqual(['press', 'pressup']);
        manager.destroy();

        // 2. Moving past threshold after press releases exclusivity cleanly so Pan can begin
        manager = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {threshold: 5}],
                [Hammer.Press, {time: 0, threshold: 9}]
            ]
        });
        events = utils.recordEvents(manager, 'press pressup panstart panend');
        utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
        vi.advanceTimersByTime(10);
        utils.feedPoint(manager, $H.INPUT_MOVE, 80, 50, {target: el});
        vi.advanceTimersByTime(10);
        utils.feedPoint(manager, $H.INPUT_MOVE, 90, 50, {target: el});
        vi.advanceTimersByTime(10);
        utils.feedPoint(manager, $H.INPUT_END, 90, 50, {target: el});
        expect(events, 'moving past threshold after press fails press and allows Pan').toEqual(['press', 'panstart', 'panend']);
        manager.destroy();

        // 3. Timed press (time < tap.time) without intermediate INPUT_MOVE
        manager = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap, {time: 250}],
                [Hammer.Press, {time: 20, threshold: 9}]
            ]
        });
        events = utils.recordEvents(manager, 'press pressup tap');
        utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
        vi.advanceTimersByTime(40);
        utils.feedPoint(manager, $H.INPUT_END, 50, 50, {target: el});
        expect(events, 'timed press without intermediate move emits press + pressup and blocks tap').toEqual(['press', 'pressup']);
    });

    it('PressRecognizer supports pointers: 0, reports STATE_POSSIBLE while holding, and returns STATE_CANCELLED on post-recognition invalidation', function() {
        // 1. Pending hold reports STATE_POSSIBLE; post-recognition drag invalidation returns STATE_CANCELLED
        manager = new Hammer.Manager(el, {recognizers: []});
        var press = manager.add(new Hammer.Press({time: 20, threshold: 9}));
        utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
        expect(press.state, 'pending press hold reports STATE_POSSIBLE').toBe($H.STATE_POSSIBLE);
        vi.advanceTimersByTime(5);
        utils.feedPoint(manager, $H.INPUT_MOVE, 52, 50, {target: el});
        expect(press.state, 'sub-threshold move during pending hold keeps STATE_POSSIBLE').toBe($H.STATE_POSSIBLE);
        utils.feedPoint(manager, $H.INPUT_END, 52, 50, {target: el});

        press.set({time: 0});
        utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el});
        expect(press.state, 'recognized press transitions to STATE_BEGAN').toBe($H.STATE_BEGAN);
        vi.advanceTimersByTime(10);
        utils.feedPoint(manager, $H.INPUT_MOVE, 70, 50, {target: el});
        expect(press.state, 'post-recognition invalidation returns STATE_CANCELLED').toBe($H.STATE_CANCELLED);
        utils.feedPoint(manager, $H.INPUT_END, 70, 50, {target: el});
        manager.destroy();

        // 2. Press with pointers: 0 ignores 2nd-finger start and partial liftoff (both pending and active) until final finger lifts
        manager = new Hammer.Manager(el, {recognizers: [[Hammer.Press, {pointers: 0, time: 25, threshold: 20}]]});
        var events = utils.recordEvents(manager, 'press pressup');
        var f1 = {pointerId: 1, clientX: 50, clientY: 50};
        var f2 = {pointerId: 2, clientX: 55, clientY: 50};
        utils.feedInput(manager, $H.INPUT_START, [f1], [f1], {target: el});
        vi.advanceTimersByTime(5);
        utils.feedInput(manager, $H.INPUT_START, [f1, f2], [f2], {target: el});
        vi.advanceTimersByTime(5);
        utils.feedInput(manager, $H.INPUT_END, [f1, f2], [f2], {target: el});
        vi.advanceTimersByTime(2);
        utils.feedInput(manager, $H.INPUT_START, [f1, f2], [f2], {target: el});
        vi.advanceTimersByTime(30);
        expect(events, 'Press({pointers: 0}) emits press once despite 2nd-finger start').toEqual(['press']);
        utils.feedInput(manager, $H.INPUT_END, [f1, f2], [f2], {target: el});
        expect(events, 'partial liftoff does not emit premature pressup').toEqual(['press']);
        vi.advanceTimersByTime(10);
        utils.feedInput(manager, $H.INPUT_END, [f1], [f1], {target: el});
        expect(events, 'final liftoff emits pressup').toEqual(['press', 'pressup']);
    });
});
