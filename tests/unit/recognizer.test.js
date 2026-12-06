import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../helpers/utils.js';

var el, manager;

describe('Recognizer & AttrRecognizer', function() {
    beforeEach(function() {
        el = utils.createHitArea();
    });

    afterEach(function() {
        if (manager) {
            manager.destroy();
            manager = null;
        }
    });

    it('Recognizer linking (attached/unattached), stateStr, and directionStr', function() {
        // Unattached Recognizer instances link by instance
        var orphanTap = new Hammer.Tap({event: 'tap'});
        var orphanDouble = new Hammer.Tap({event: 'doubletap', taps: 2});
        var orphanPan = new Hammer.Pan();

        orphanTap.recognizeWith(orphanPan);
        orphanTap.requireFailure(orphanDouble);
        expect(orphanTap.canRecognizeWith(orphanPan), 'unattached recognizeWith(instance) links recognizers').toBe(true);
        expect(orphanPan.canRecognizeWith(orphanTap), 'unattached recognizeWith(instance) is bidirectional').toBe(true);
        expect(orphanTap.hasRequireFailures(), 'unattached requireFailure(instance) links recognizers').toBe(true);
        expect(orphanTap.requireFail[0], 'unattached requireFailure stores recognizer instance').toBe(orphanDouble);

        // Attached linking and dropping
        manager = new Hammer.Manager(el, {recognizers: []});
        var tap = manager.add(new Hammer.Tap({event: 'tap'}));
        var doubletap = manager.add(new Hammer.Tap({event: 'doubletap', taps: 2}));
        var press = manager.add(new Hammer.Press());

        tap.requireFailure([doubletap, press]);
        expect(tap.hasRequireFailures(), 'requireFailure registered').toBe(true);

        tap.dropRequireFailure('doubletap');
        expect(tap.requireFail.length, 'dropRequireFailure removes link by name').toBe(1);

        tap.dropRequireFailure([press]);
        expect(tap.hasRequireFailures(), 'dropRequireFailure accepts array argument').toBe(false);

        tap.recognizeWith([doubletap, press]);
        expect(tap.canRecognizeWith(doubletap), 'recognizeWith registered doubletap').toBe(true);
        expect(tap.canRecognizeWith(press), 'recognizeWith registered press').toBe(true);

        tap.dropRecognizeWith([doubletap, press]);
        expect(tap.canRecognizeWith(doubletap), 'dropRecognizeWith array removed doubletap').toBe(false);
        expect(tap.canRecognizeWith(press), 'dropRecognizeWith array removed press').toBe(false);

        expect($H.stateStr($H.STATE_CANCELLED), 'STATE_CANCELLED -> cancel').toBe('cancel');
        expect($H.stateStr($H.STATE_ENDED), 'STATE_ENDED -> end').toBe('end');
        expect($H.stateStr($H.STATE_CHANGED), 'STATE_CHANGED -> move').toBe('move');
        expect($H.stateStr($H.STATE_BEGAN), 'STATE_BEGAN -> start').toBe('start');
        expect($H.stateStr($H.STATE_BEGAN | $H.STATE_CHANGED), 'combined BEGAN|CHANGED prioritizes move').toBe('move');
        expect($H.stateStr($H.STATE_POSSIBLE), 'STATE_POSSIBLE -> empty string').toBe('');

        expect($H.directionStr(Hammer.DIRECTION_DOWN), 'DIRECTION_DOWN -> down').toBe('down');
        expect($H.directionStr(Hammer.DIRECTION_UP), 'DIRECTION_UP -> up').toBe('up');
        expect($H.directionStr(Hammer.DIRECTION_LEFT), 'DIRECTION_LEFT -> left').toBe('left');
        expect($H.directionStr(Hammer.DIRECTION_RIGHT), 'DIRECTION_RIGHT -> right').toBe('right');
        expect($H.directionStr(Hammer.DIRECTION_NONE), 'DIRECTION_NONE -> empty string').toBe('');
    });

    it('AttrRecognizer transitions cleanly to STATE_ENDED and STATE_CANCELLED via inputHandler', function() {
        manager = new Hammer.Manager(el, {recognizers: []});
        var pan = manager.add(new Hammer.Pan({threshold: 10}));
        var emitted = utils.recordEvents(manager, 'panstart panmove panend pancancel');

        // INPUT_CANCEL before recognition emits nothing and marks STATE_FAILED
        utils.feedPoint(manager, $H.INPUT_START, 10, 10, {target: el, timeStamp: 10});
        utils.feedPoint(manager, $H.INPUT_CANCEL, 15, 10, {target: el, timeStamp: 20});
        expect(emitted, 'INPUT_CANCEL before recognition emits no pan events').toEqual([]);
        expect(pan.state, 'recognizer transitions to STATE_FAILED').toBe($H.STATE_FAILED);

        // INPUT_CANCEL after beginning emits pancancel and sets exact STATE_CANCELLED
        utils.feedPoint(manager, $H.INPUT_START, 10, 10, {target: el, timeStamp: 100});
        utils.feedPoint(manager, $H.INPUT_MOVE, 30, 10, {target: el, timeStamp: 110});
        utils.feedPoint(manager, $H.INPUT_CANCEL, 30, 10, {target: el, timeStamp: 120});
        expect(emitted, 'AttrRecognizer emits cancel event on INPUT_CANCEL after start').toEqual(['panstart', 'pancancel']);
        expect(pan.state, 'terminal cancel state is exact STATE_CANCELLED').toBe($H.STATE_CANCELLED);

        // Normal start -> move -> end finishes in exact STATE_ENDED
        emitted.length = 0;
        utils.feedPoint(manager, $H.INPUT_START, 10, 10, {target: el, timeStamp: 200});
        utils.feedPoint(manager, $H.INPUT_MOVE, 30, 10, {target: el, timeStamp: 210});
        utils.feedPoint(manager, $H.INPUT_MOVE, 50, 10, {target: el, timeStamp: 220});
        utils.feedPoint(manager, $H.INPUT_END, 50, 10, {target: el, timeStamp: 230});
        expect(emitted, 'AttrRecognizer emits start, move, and end').toEqual(['panstart', 'panmove', 'panend']);
        expect(pan.state, 'terminal end state is exact STATE_ENDED').toBe($H.STATE_ENDED);
    });

    it('AttrRecognizer does not emit orphan end events on 1-frame gestures while Swipe still recognizes on INPUT_END', function() {
        manager = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {threshold: 10}],
                [Hammer.Pinch, {enable: true, threshold: 0.1}],
                [Hammer.Rotate, {enable: true, threshold: 5}],
                [Hammer.Swipe, {direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10, velocity: 0.3}, ['pan']]
            ]
        });

        var panEvents = utils.recordEvents(manager, 'panstart panmove panend pancancel');
        var pinchEvents = utils.recordEvents(manager, 'pinchstart pinchmove pinchend pinchcancel');
        var rotateEvents = utils.recordEvents(manager, 'rotatestart rotatemove rotateend rotatecancel');
        var swipeEvents = utils.recordEvents(manager, 'swipe swiperight');

        // 1-frame Pan + Swipe: INPUT_START (0,0) -> INPUT_END (40,0) with no intervening INPUT_MOVE
        utils.feedPoint(manager, $H.INPUT_START, 0, 0, {target: el, timeStamp: 10});
        utils.feedPoint(manager, $H.INPUT_END, 40, 0, {target: el, timeStamp: 30});
        expect(panEvents, '1-frame pan does not emit orphan panend without panstart').toEqual([]);
        expect(swipeEvents, 'SwipeRecognizer still recognizes 1-frame flick on INPUT_END').toEqual(['swiperight', 'swipe']);

        // 1-frame 2-finger START -> END emits no orphan pinchend or rotateend
        var pStart = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 50, clientY: 0}];
        var pEnd = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 0, clientY: 120}];
        utils.feedInput(manager, $H.INPUT_START, pStart, null, {target: el, timeStamp: 100});
        utils.feedInput(manager, $H.INPUT_END, pEnd, null, {target: el, timeStamp: 120});
        expect(pinchEvents, '1-frame pinch does not emit orphan pinchend without pinchstart').toEqual([]);
        expect(rotateEvents, '1-frame rotate does not emit orphan rotateend without rotatestart').toEqual([]);
    });

    it('Recognizer.emit and SwipeRecognizer.emit abort remaining emits on manager.stop(true) at each stage and clone inputData', function() {
        var events = [];
        var stopOn = 'panstart';
        manager = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {threshold: 5}],
                [Hammer.Swipe, {threshold: 5, velocity: 0.1}, ['pan']]
            ]
        });

        var stopOnFinalOnly = false;
        manager.on('panstart pan panright panend swiperight swipe', function(ev) {
            events.push(ev.type);
            if (ev.type === stopOn && (!stopOnFinalOnly || ev.isFinal)) {
                manager.stop(true);
            }
        });

        // 1. Abort inside panstart
        utils.feedPoint(manager, $H.INPUT_START, 10, 10, {target: el, timeStamp: 10});
        utils.feedPoint(manager, $H.INPUT_MOVE, 30, 10, {target: el, timeStamp: 20});
        utils.feedPoint(manager, $H.INPUT_END, 30, 10, {target: el, timeStamp: 30});
        expect(events, 'stops emitting pan/panright after stop(true) in panstart').toEqual(['panstart']);

        // 2. Abort inside base pan
        events = [];
        stopOn = 'pan';
        utils.feedPoint(manager, $H.INPUT_START, 10, 10, {target: el, timeStamp: 110});
        utils.feedPoint(manager, $H.INPUT_MOVE, 30, 10, {target: el, timeStamp: 120});
        utils.feedPoint(manager, $H.INPUT_END, 30, 10, {target: el, timeStamp: 130});
        expect(events, 'stops emitting panright after stop(true) in base pan').toEqual(['panstart', 'pan']);

        // 3. Abort inside panright on INPUT_END (suppresses trailing panend on same emit cycle)
        events = [];
        stopOn = 'panright';
        stopOnFinalOnly = true;
        utils.feedPoint(manager, $H.INPUT_START, 10, 10, {target: el, timeStamp: 210});
        utils.feedPoint(manager, $H.INPUT_MOVE, 30, 10, {target: el, timeStamp: 220});
        utils.feedPoint(manager, $H.INPUT_END, 40, 10, {target: el, timeStamp: 230});
        stopOnFinalOnly = false;
        expect(events, 'suppresses trailing panend after stop(true) in final panright').toEqual(['panstart', 'pan', 'panright', 'pan', 'panright']);

        // 4. Abort inside swiperight via real 1-frame flick (no private state mutation)
        events = [];
        stopOn = 'swiperight';
        utils.feedPoint(manager, $H.INPUT_START, 10, 10, {target: el, timeStamp: 310});
        utils.feedPoint(manager, $H.INPUT_END, 60, 10, {target: el, timeStamp: 325});
        expect(events, 'SwipeRecognizer.emit stops emitting swipe after stop(true) in swiperight').toEqual(['swiperight']);

        // 5. Simultaneous recognizers receive independent shallow-cloned inputData objects
        stopOn = null;
        var seenPan = null;
        var seenSwipe = null;
        manager.on('panend', function(ev) {
            ev.customTag = 'pan-only';
            seenPan = ev;
        });
        manager.on('swipe', function(ev) {
            seenSwipe = ev;
        });
        utils.feedPoint(manager, $H.INPUT_START, 10, 10, {target: el, timeStamp: 400});
        utils.feedPoint(manager, $H.INPUT_MOVE, 50, 10, {target: el, timeStamp: 410});
        utils.feedPoint(manager, $H.INPUT_END, 90, 10, {target: el, timeStamp: 420});
        expect(seenPan && seenSwipe && seenPan !== seenSwipe, 'Pan and Swipe receive distinct cloned event objects').toBe(true);
        expect(seenSwipe.customTag, 'mutation on Pan event object does not leak onto Swipe event').toBe(undefined);
    });
});
