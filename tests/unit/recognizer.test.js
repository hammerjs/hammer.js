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
        expect(orphanTap._requireFail[0], 'unattached requireFailure stores recognizer instance').toBe(orphanDouble);

        // Attached linking and dropping
        manager = new Hammer.Manager(el, {recognizers: []});
        var tap = manager.add(new Hammer.Tap({event: 'tap'}));
        var doubletap = manager.add(new Hammer.Tap({event: 'doubletap', taps: 2}));
        var press = manager.add(new Hammer.Press());

        tap.requireFailure([doubletap, press]);
        expect(tap.hasRequireFailures(), 'requireFailure registered').toBe(true);

        tap.dropRequireFailure('doubletap');
        expect(tap._requireFail.length, 'dropRequireFailure removes link by name').toBe(1);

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
        expect($H.stateStr($H.STATE_POSSIBLE), 'STATE_POSSIBLE -> empty string').toBe('');

        expect($H.directionStr(Hammer.DIRECTION_DOWN), 'DIRECTION_DOWN -> down').toBe('down');
        expect($H.directionStr(Hammer.DIRECTION_UP), 'DIRECTION_UP -> up').toBe('up');
        expect($H.directionStr(Hammer.DIRECTION_LEFT), 'DIRECTION_LEFT -> left').toBe('left');
        expect($H.directionStr(Hammer.DIRECTION_RIGHT), 'DIRECTION_RIGHT -> right').toBe('right');
        expect($H.directionStr(Hammer.DIRECTION_NONE), 'DIRECTION_NONE -> empty string').toBe('');
    });

    it('AttrRecognizer transitions cleanly to STATE_ENDED and STATE_CANCELLED', function() {
        manager = new Hammer.Manager(el, {recognizers: []});
        var pan = manager.add(new Hammer.Pan({threshold: 1}));
        var emitted = utils.recordEvents(manager, 'panstart panmove panend pancancel');

        // INPUT_CANCEL before recognition emits nothing and marks STATE_FAILED
        pan.recognize(utils.createInputData({eventType: $H.INPUT_CANCEL, isFinal: true, distance: 20, deltaX: 20}));
        expect(emitted, 'INPUT_CANCEL before recognition emits no pan events').toEqual([]);
        expect(pan.state, 'recognizer transitions to STATE_FAILED').toBe($H.STATE_FAILED);

        // INPUT_CANCEL after beginning emits pancancel and sets exact STATE_CANCELLED
        pan.recognize(utils.createInputData({eventType: $H.INPUT_MOVE, distance: 15, deltaX: 15}));
        pan.recognize(utils.createInputData({eventType: $H.INPUT_CANCEL, distance: 15, deltaX: 15}));
        expect(emitted, 'AttrRecognizer emits cancel event on INPUT_CANCEL after start').toEqual(['panstart', 'pancancel']);
        expect(pan.state, 'terminal cancel state is exact STATE_CANCELLED').toBe($H.STATE_CANCELLED);

        // Normal start -> move -> end finishes in exact STATE_ENDED
        emitted.length = 0;
        pan.recognize(utils.createInputData({eventType: $H.INPUT_MOVE, distance: 15, deltaX: 15}));
        pan.recognize(utils.createInputData({eventType: $H.INPUT_MOVE, distance: 25, deltaX: 25}));
        pan.recognize(utils.createInputData({eventType: $H.INPUT_END, distance: 25, deltaX: 25}));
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
        var srcEv = utils.createSrcEvent({target: el});

        // 1-frame Pan + Swipe: INPUT_START (0,0) -> INPUT_END (30,0) with no intervening INPUT_MOVE
        manager.recognize(utils.createInputData({
            eventType: $H.INPUT_START,
            direction: Hammer.DIRECTION_NONE,
            velocity: 0,
            velocityX: 0,
            velocityY: 0,
            srcEvent: srcEv
        }));
        manager.recognize(utils.createInputData({
            eventType: $H.INPUT_END,
            pointers: [{clientX: 30, clientY: 0}],
            distance: 30,
            deltaX: 30,
            velocity: 1.5,
            velocityX: 1.5,
            velocityY: 0,
            srcEvent: srcEv
        }));
        expect(panEvents, '1-frame pan does not emit orphan panend without panstart').toEqual([]);
        expect(swipeEvents, 'SwipeRecognizer still recognizes 1-frame flick on INPUT_END').toEqual(['swiperight', 'swipe']);

        // 1-frame Pinch and Rotate directly on INPUT_END without prior start
        manager.get('pinch').recognize({eventType: $H.INPUT_END, pointers: [{}, {}], scale: 2.0, srcEvent: srcEv});
        manager.get('rotate').recognize({eventType: $H.INPUT_END, pointers: [{}, {}], rotation: 45, srcEvent: srcEv});
        expect(pinchEvents, '1-frame pinch does not emit orphan pinchend without pinchstart').toEqual([]);
        expect(rotateEvents, '1-frame rotate does not emit orphan rotateend without rotatestart').toEqual([]);
    });

    it('Recognizer.emit and SwipeRecognizer.emit abort remaining emits on manager.stop(true)', function() {
        var events = [];
        manager = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {threshold: 5}],
                [Hammer.Swipe, {threshold: 5, velocity: 0.1}]
            ]
        });

        manager.on('panstart pan panright swiperight swipe', function(ev) {
            events.push(ev.type);
            if (ev.type === 'panstart' || ev.type === 'swiperight') {
                manager.stop(true);
            }
        });

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 30, 10);
        expect(events, 'Recognizer.emit stops emitting pan/panright after stop(true) in panstart').toEqual(['panstart']);

        events = [];
        manager.session._stopped = false;
        var swipe = manager.get('swipe');
        swipe.state = $H.STATE_RECOGNIZED;
        swipe.emit({offsetDirection: Hammer.DIRECTION_RIGHT, srcEvent: utils.createSrcEvent()});
        expect(events, 'SwipeRecognizer.emit stops emitting swipe after stop(true) in swiperight').toEqual(['swiperight']);
    });
});
