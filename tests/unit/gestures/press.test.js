import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, manager;

function makePressInput(overrides) {
    var eventType = (overrides && overrides.eventType) || $H.INPUT_START;
    return $H.assign({
        eventType: eventType,
        pointers: [{}],
        isFirst: eventType === $H.INPUT_START,
        isFinal: !!(eventType & ($H.INPUT_END | $H.INPUT_CANCEL)),
        distance: 0,
        deltaTime: 0,
        timeStamp: Date.now(),
        srcEvent: utils.createSrcEvent({target: el})
    }, overrides);
}

describe('Press Gesture', function() {
    beforeEach(function() {
            el = utils.createHitArea();
        });

    afterEach(function() {
            if (manager) {
                manager.destroy();
                manager = null;
            }
        });

    it('PressRecognizer clears timer on END/CANCEL, guards emit, and ignores movement or 2nd-pointer invalidation', function() {
        return new Promise(function(done) {
            expect.assertions(5);

            manager = new Hammer.Manager(el, {recognizers: []});
            var press = manager.add(new Hammer.Press({time: 20, threshold: 9}));
            var events = utils.recordEvents(manager, 'press pressup');

            // 1. Press.emit does nothing when state !== STATE_RECOGNIZED
            press.state = $H.STATE_FAILED;
            press.emit(makePressInput({eventType: $H.INPUT_END}));
            expect(events.length, 'Press.emit does nothing when state !== STATE_RECOGNIZED').toBe(0);

            // 2. Movement beyond threshold invalidates pending press even if pointer returns within threshold
            press.recognize(makePressInput());
            press.recognize(makePressInput({eventType: $H.INPUT_MOVE, distance: 25, deltaTime: 10}));
            press.recognize(makePressInput({eventType: $H.INPUT_MOVE, distance: 2, deltaTime: 30}));
            press.recognize(makePressInput({eventType: $H.INPUT_END, distance: 2, deltaTime: 40}));
            expect(events, 'pressup is not emitted after movement invalidated the press').toEqual([]);

            // 3. Second finger cancels pending press; lifting second finger (isFinal: false) keeps press invalidated
            press.recognize(makePressInput({isFirst: true, isFinal: false}));
            press.recognize(makePressInput({isFirst: false, isFinal: false, pointers: [{}, {}], distance: 2, deltaTime: 5}));
            press.recognize(makePressInput({eventType: $H.INPUT_END, isFirst: false, isFinal: false, pointers: [{}, {}], distance: 2, deltaTime: 10}));
            press.recognize(makePressInput({eventType: $H.INPUT_END, isFirst: false, isFinal: true, deltaTime: 40}));
            expect(events, 'pressup is not emitted after a second pointer invalidated the press').toEqual([]);

            // 4. INPUT_END and INPUT_CANCEL arriving with deltaTime > time before timer runs clear timer and emit nothing
            press.recognize(makePressInput());
            press.recognize(makePressInput({eventType: $H.INPUT_END, deltaTime: 30}));
            expect(events, 'pressup is not emitted if press timer did not fire before end').toEqual([]);

            press.recognize(makePressInput());
            press.recognize(makePressInput({eventType: $H.INPUT_CANCEL, deltaTime: 30}));

            setTimeout(function() {
                expect(events, 'no stale press event fires after end or cancel').toEqual([]);
                done();
            }, 60);
        });
    });

    it('PressRecognizer with time: 0 fires synchronously, enforces threshold and pointers: 2, and respects non-zero time', function() {
        manager = new Hammer.Manager(el, {recognizers: [[Hammer.Press, {time: 0}]]});
        var events = utils.recordEvents(manager, 'press pressup');

        manager.recognize(makePressInput({pointers: [{clientX: 20, clientY: 20}]}));
        expect(events, 'press fires synchronously on INPUT_START when time is 0').toEqual(['press']);

        manager.recognize(makePressInput({eventType: $H.INPUT_MOVE, pointers: [{clientX: 22, clientY: 20}], distance: 2}));
        expect(events, 'INPUT_MOVE within threshold does not re-emit press').toEqual(['press']);

        manager.recognize(makePressInput({eventType: $H.INPUT_END, pointers: [{clientX: 22, clientY: 20}], distance: 2}));
        expect(events, 'pressup fires on immediate INPUT_END when time is 0').toEqual(['press', 'pressup']);

        // Moving past threshold before INPUT_END suppresses pressup
        events.length = 0;
        manager.recognize(makePressInput({pointers: [{clientX: 20, clientY: 20}]}));
        manager.recognize(makePressInput({eventType: $H.INPUT_END, pointers: [{clientX: 60, clientY: 20}], distance: 40, deltaTime: 10}));
        expect(events, 'moving beyond threshold cancels pressup').toEqual(['press']);

        // pointers: 2 requires two pointers
        events.length = 0;
        manager.add(new Hammer.Press({pointers: 2, time: 0}));
        manager.recognize(makePressInput());
        expect(events, '1 pointer does not trigger pointers: 2 press').toEqual([]);
        manager.recognize(makePressInput({pointers: [{}, {}]}));
        manager.recognize(makePressInput({eventType: $H.INPUT_END, pointers: [{}, {}], deltaTime: 10}));
        expect(events, '2 pointers trigger pointers: 2 press and pressup').toEqual(['press', 'pressup']);

        // Default non-zero time still waits asynchronously
        events.length = 0;
        manager.add(new Hammer.Press({time: 251}));
        manager.recognize(makePressInput({pointers: [{clientX: 20, clientY: 20}]}));
        expect(events, 'non-zero time press does not fire synchronously').toEqual([]);
    });

    it('PressRecognizer respects requireFailure, stays active across sub-threshold jitter, and updates deltaTime on timer fire', function() {
        return new Promise(function(done) {
            expect.assertions(6);

            manager = new Hammer.Manager(el, {recognizers: []});
            var pan = manager.add(new Hammer.Pan({threshold: 5}));
            var events = utils.recordEvents(manager, 'press pressup');

            // 1. requireFailure blocks synchronous time: 0 press; blocker later fails before INPUT_END
            var pressZero = manager.add(new Hammer.Press({event: 'press', time: 0, threshold: 9}));
            pressZero.requireFailure(pan);
            pan.state = $H.STATE_BEGAN;
            pressZero.recognize(makePressInput());
            pan.state = $H.STATE_FAILED;
            pressZero.recognize(makePressInput({eventType: $H.INPUT_END, deltaTime: 10}));
            expect(events, 'blocked time:0 press does not emit pressup when blocker later fails').toEqual([]);

            // 2. requireFailure blocks timed press; blocker fails before release
            var pressTimed = manager.add(new Hammer.Press({event: 'press', time: 20, threshold: 9}));
            pressTimed.requireFailure(pan);
            pan.state = $H.STATE_BEGAN;
            pressTimed.recognize(makePressInput());

            // 3. In parallel on a separate manager: sub-threshold jitter after timed press keeps press active for tap.requireFailure(press) & updates deltaTime
            var el2 = utils.createHitArea();
            var mgr2 = new Hammer.Manager(el2, {recognizers: []});
            var tap2 = mgr2.add(new Hammer.Tap({time: 250, interval: 30}));
            var press2 = mgr2.add(new Hammer.Press({time: 25, threshold: 9}));
            tap2.recognizeWith(press2);
            tap2.requireFailure(press2);
            var events2 = [];
            var pressDeltaTime = null;
            mgr2.on('press pressup tap', function(ev) {
                events2.push(ev.type);
                if (ev.type === 'press') {
                    pressDeltaTime = ev.deltaTime;
                }
            });
            utils.feedPoint(mgr2, $H.INPUT_START, 50, 50, {target: el2, timeStamp: 10});

            setTimeout(function() {
                pan.state = $H.STATE_FAILED;
                pressTimed.recognize(makePressInput({eventType: $H.INPUT_END, deltaTime: 50}));
                expect(events, 'blocked timed press does not emit pressup after blocker fails').toEqual([]);

                // Unblocked normal timed press
                pressTimed.recognize(makePressInput());

                // 1px finger jitter on mgr2 after press recognized
                utils.feedPoint(mgr2, $H.INPUT_MOVE, 51, 50, {target: el2, timeStamp: 50});
                utils.feedPoint(mgr2, $H.INPUT_END, 51, 50, {target: el2, timeStamp: 60});

                setTimeout(function() {
                    pressTimed.recognize(makePressInput({eventType: $H.INPUT_END, deltaTime: 50}));
                    expect(events, 'normal press emits press followed by pressup').toEqual(['press', 'pressup']);
                    expect(pressDeltaTime >= 20, 'timed press updates ev.deltaTime to reflect elapsed hold duration').toBeTruthy();
                    expect(events2, '1px jitter after press does not let requireFailure(press) tap fire or drop pressup').toEqual(['press', 'pressup']);
                    expect(press2.state, 'press ended cleanly rather than failing').not.toBe($H.STATE_FAILED);
                    mgr2.destroy();
                    done();
                }, 50);
            }, 45);
        });
    });

    it('PressRecognizer timer respects dynamic enable, exclusive curRecognizer, set({enable: false}), and clears _input', function() {
        return new Promise(function(done) {
            var pressAllowed = true;

            manager = new Hammer.Manager(el, {
                recognizers: [
                    [Hammer.Press, {time: 20, enable: function() { return pressAllowed; }}],
                    [Hammer.Pan, {threshold: 5}]
                ]
            });
            var events = utils.recordEvents(manager, 'press press2');
            var pan = manager.get('pan');
            var press = manager.get('press');

            // 1. Dynamic enable callback turning false blocks pending timer
            press.recognize(makePressInput());
            pressAllowed = false;

            // 2. Press.set({enable: false}) clears pending timer, _input, and sets STATE_FAILED
            var press2 = manager.add(new Hammer.Press({event: 'press2', time: 20}));
            press2.recognize(makePressInput());
            expect(press2._input !== null, 'Press stores _input while pending').toBeTruthy();
            press2.set({enable: false});
            expect(press2._input, 'Press.set({enable: false}) resets and clears _input').toBe(null);
            expect(press2.state, 'Press.set({enable: false}) marks recognizer STATE_FAILED').toBe($H.STATE_FAILED);

            // 3. Active exclusive curRecognizer blocks pending Press timer
            press2.set({enable: true});
            press2.recognize(makePressInput());
            pan.state = $H.STATE_BEGAN;
            manager.session._curRecognizer = pan;

            setTimeout(function() {
                expect(events, 'pending Press timer does not fire when disabled or blocked by exclusive curRecognizer').toEqual([]);
                expect(press._input, 'disabled press timer cleared _input via reset()').toBe(null);

                // 4. Press._input is nulled after emitting
                manager.session._curRecognizer = null;
                press2.set({time: 0});
                press2.recognize(makePressInput());
                expect(press2._input, 'Press._input is nulled after emitting press').toBe(null);
                done();
            }, 50);
        });
    });

    it('PressRecognizer claims curRecognizer on emit so Tap is blocked and moving past threshold releases Pan', function() {
        return new Promise(function(done) {
            expect.assertions(3);

            // 1. Synchronous press (time: 0) with Tap earlier in preset and no intermediate INPUT_MOVE
            manager = new Hammer.Manager(el, {
                recognizers: [
                    [Hammer.Tap, {time: 250}],
                    [Hammer.Press, {time: 0, threshold: 9}]
                ]
            });
            var events = utils.recordEvents(manager, 'press pressup tap');
            utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el, timeStamp: 10});
            utils.feedPoint(manager, $H.INPUT_END, 50, 50, {target: el, timeStamp: 60});
            expect(events, 'time:0 press without intermediate move emits press + pressup and blocks tap').toEqual(['press', 'pressup']);
            manager.destroy();

            // 2. Moving past threshold after press releases curRecognizer cleanly so Pan can begin
            manager = new Hammer.Manager(el, {
                recognizers: [
                    [Hammer.Pan, {threshold: 5}],
                    [Hammer.Press, {time: 0, threshold: 9}]
                ]
            });
            events = utils.recordEvents(manager, 'press pressup panstart panend');
            utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el, timeStamp: 10});
            utils.feedPoint(manager, $H.INPUT_MOVE, 80, 50, {target: el, timeStamp: 20});
            utils.feedPoint(manager, $H.INPUT_MOVE, 90, 50, {target: el, timeStamp: 30});
            utils.feedPoint(manager, $H.INPUT_END, 90, 50, {target: el, timeStamp: 40});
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
            utils.feedPoint(manager, $H.INPUT_START, 50, 50, {target: el, timeStamp: 10});
            setTimeout(function() {
                utils.feedPoint(manager, $H.INPUT_END, 50, 50, {target: el, timeStamp: 60});
                expect(events, 'timed press without intermediate move emits press + pressup and blocks tap').toEqual(['press', 'pressup']);
                done();
            }, 40);
        });
    });

    it('PressRecognizer supports pointers: 0, reports STATE_POSSIBLE while holding, and returns STATE_CANCELLED on post-recognition invalidation', function() {
        return new Promise(function(done) {

            // 1. Pending hold reports STATE_POSSIBLE; post-recognition drag invalidation returns STATE_CANCELLED
            manager = new Hammer.Manager(el, {recognizers: []});
            var press = manager.add(new Hammer.Press({time: 20, threshold: 9}));
            press.recognize(makePressInput());
            expect(press.state, 'pending press hold reports STATE_POSSIBLE').toBe($H.STATE_POSSIBLE);
            press.recognize(makePressInput({eventType: $H.INPUT_MOVE, distance: 2, deltaTime: 5}));
            expect(press.state, 'sub-threshold move during pending hold keeps STATE_POSSIBLE').toBe($H.STATE_POSSIBLE);

            press.set({time: 0});
            press.recognize(makePressInput());
            expect(press.state, 'recognized press transitions to STATE_BEGAN').toBe($H.STATE_BEGAN);
            press.recognize(makePressInput({eventType: $H.INPUT_MOVE, distance: 20, deltaTime: 10}));
            expect(press.state, 'post-recognition invalidation returns STATE_CANCELLED').toBe($H.STATE_CANCELLED);
            manager.destroy();

            // 2. Press with pointers: 0 ignores 2nd-finger start and partial liftoff until final finger lifts
            manager = new Hammer.Manager(el, {recognizers: [[Hammer.Press, {pointers: 0, time: 25, threshold: 20}]]});
            var events = utils.recordEvents(manager, 'press pressup');
            var f1 = {pointerId: 1, clientX: 50, clientY: 50};
            var f2 = {pointerId: 2, clientX: 55, clientY: 50};
            utils.feedInput(manager, $H.INPUT_START, [f1], [f1], {target: el, timeStamp: 10});
            utils.feedInput(manager, $H.INPUT_START, [f1, f2], [f2], {target: el, timeStamp: 15});
            setTimeout(function() {
                expect(events, 'Press({pointers: 0}) emits press once despite 2nd-finger start').toEqual(['press']);
                // Lifting 1 of 2 fingers must NOT emit pressup yet
                utils.feedInput(manager, $H.INPUT_END, [f1, f2], [f2], {target: el, timeStamp: 50});
                expect(events, 'partial liftoff does not emit premature pressup').toEqual(['press']);
                // Final finger lifts -> pressup
                utils.feedInput(manager, $H.INPUT_END, [f1], [f1], {target: el, timeStamp: 60});
                expect(events, 'final liftoff emits pressup').toEqual(['press', 'pressup']);
                done();
            }, 45);
        });
    });
});
