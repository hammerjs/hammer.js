import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, hammer;

function makePanInput(overrides) {
    var pointers = (overrides && overrides.pointers) || [{}];
    return $H.assign({
        eventType: $H.INPUT_MOVE,
        pointers: pointers,
        changedPointers: pointers,
        distance: 20,
        deltaX: 0,
        deltaY: 0,
        direction: Hammer.DIRECTION_RIGHT,
        srcEvent: utils.createSrcEvent()
    }, overrides);
}

describe('Pan Gesture', function() {
    beforeEach(function() {
            el = utils.createHitArea();
            hammer = new Hammer(el, {recognizers: []});
        });

    afterEach(function() {
            hammer.destroy();
        });

    it('recognizes panstart, directional event, panmove, and panend in order', function() {
        hammer.add(new Hammer.Pan({threshold: 1}));
        var events = utils.recordEvents(hammer, 'panstart panleft panmove panend');

        utils.feedPoint(hammer, $H.INPUT_START, 100, 50, {target: el, timeStamp: 1000});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 80, 50, {target: el, timeStamp: 1016});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 50, 50, {target: el, timeStamp: 1032});
        utils.feedPoint(hammer, $H.INPUT_END, 50, 50, {target: el, timeStamp: 1048});

        expect(events, 'pan emits start -> left -> move -> end').toEqual(['panstart', 'panleft', 'panmove', 'panleft', 'panleft', 'panend']);
    });

    it('calling manager.stop() inside panstart does not skip panstart on the next gesture', function() {
        hammer.add(new Hammer.Pan({threshold: 5}));

        var events = [];
        var shouldStop = true;
        hammer.on('panstart panmove panend', function(ev) {
            events.push(ev.type);
            if (ev.type === 'panstart' && shouldStop) {
                hammer.stop();
            }
        });

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 30, 10);
        utils.dispatchTouchEvent(el, 'move', 50, 10);
        utils.dispatchTouchEvent(el, 'end', 50, 10);
        expect(events, 'first gesture stops after panstart').toEqual(['panstart']);

        events = [];
        shouldStop = false;
        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 30, 10);
        utils.dispatchTouchEvent(el, 'end', 30, 10);
        expect(events, 'next gesture after stop() properly emits panstart').toEqual(['panstart', 'panend']);
    });

    it('consecutive axis-locked pans, vertical locking, and post-start axis lock never emit perpendicular events', function() {
        var pan = hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5}));
        var panStarts = 0;
        hammer.on('panstart', function() {
            panStarts++;
        });

        // 1. Consecutive horizontal pans at same deltaX
        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 40, 10);
        utils.dispatchTouchEvent(el, 'end', 40, 10);
        expect(panStarts, 'first pan recognized').toBe(1);

        pan.recognize(makePanInput({distance: 50, deltaX: 30, deltaY: 40, direction: Hammer.DIRECTION_DOWN}));
        expect(panStarts, 'second axis-locked pan at same deltaX recognizes cleanly').toBe(2);

        // 2. Horizontal Pan stays axis-locked after panstart on curved move & reversal
        hammer.off('panstart');
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10}));
        var hEvents = utils.recordEvents(hammer, 'panstart panleft panright panup pandown panend');
        utils.feedPoint(hammer, $H.INPUT_START, 10, 50, {target: el, timeStamp: 1000});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 30, 50, {target: el, timeStamp: 1016});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 32, 75, {target: el, timeStamp: 1032});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 17, 77, {target: el, timeStamp: 1048});
        utils.feedPoint(hammer, $H.INPUT_END, 17, 77, {target: el, timeStamp: 1060});
        expect(hEvents.indexOf('panup'), 'horizontal Pan never emits panup').toBe(-1);
        expect(hEvents.indexOf('pandown'), 'horizontal Pan never emits pandown').toBe(-1);
        expect(hEvents.indexOf('panright') > -1 && hEvents.indexOf('panleft') > -1, 'horizontal Pan emits both panright and reversed panleft').toBeTruthy();

        // 3. Vertical Pan locks to Y axis when predominantly horizontal movement exceeds Y threshold
        hammer.off('panstart panleft panright panup pandown panend');
        var vpan = hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_VERTICAL, threshold: 5}));
        var vEvents = utils.recordEvents(hammer, 'panstart panup pandown panleft panright panend');
        vpan.recognize(makePanInput({distance: 30, deltaX: 25, deltaY: -12, direction: Hammer.DIRECTION_RIGHT}));
        vpan.recognize(makePanInput({distance: 35, deltaX: 30, deltaY: 18, direction: Hammer.DIRECTION_RIGHT}));
        vpan.recognize(makePanInput({eventType: $H.INPUT_END, distance: 35, deltaX: 30, deltaY: 18, direction: Hammer.DIRECTION_DOWN}));
        expect(vEvents, 'vertical Pan locks to Y axis without panright').toEqual(['panstart', 'panup', 'pandown', 'pandown', 'panend']);
    });

    it('single-axis and directional Pan enforce axis threshold and reject perpendicular or opposite wiggles', function() {
        function checkDir(dirOpt, eventNames, steps) {
            var rec = hammer.add(new Hammer.Pan({direction: dirOpt, threshold: 10}));
            var recorded = utils.recordEvents(hammer, eventNames);
            steps.forEach(function(step) {
                rec.recognize(makePanInput(step.input));
                expect(recorded, step.msg).toEqual(step.expected);
            });
            hammer.off(eventNames);
        }

        checkDir(Hammer.DIRECTION_HORIZONTAL, 'panstart', [
            {input: {distance: 25, deltaX: 1, deltaY: 25, direction: Hammer.DIRECTION_RIGHT}, expected: [], msg: 'horizontal Pan rejects 1px wiggle after 25px vertical drag'},
            {input: {distance: 28, deltaX: 12, deltaY: 25, direction: Hammer.DIRECTION_RIGHT}, expected: ['panstart'], msg: 'horizontal Pan starts once abs(deltaX) > threshold'}
        ]);
        checkDir(Hammer.DIRECTION_VERTICAL, 'panstart', [
            {input: {distance: 25, deltaX: 25, deltaY: 1, direction: Hammer.DIRECTION_DOWN}, expected: [], msg: 'vertical Pan rejects 1px wiggle after 25px horizontal drag'},
            {input: {distance: 28, deltaX: 25, deltaY: 12, direction: Hammer.DIRECTION_DOWN}, expected: ['panstart'], msg: 'vertical Pan starts once abs(deltaY) > threshold'}
        ]);
        checkDir(Hammer.DIRECTION_RIGHT, 'panstart panright', [
            {input: {distance: 29, deltaX: -29, deltaY: 0, direction: Hammer.DIRECTION_RIGHT}, expected: [], msg: 'DIRECTION_RIGHT rejects 1px right wiggle at deltaX = -29'},
            {input: {distance: 15, deltaX: 15, deltaY: 0, direction: Hammer.DIRECTION_LEFT}, expected: ['panstart', 'panright'], msg: 'DIRECTION_RIGHT recognizes when cumulative deltaX > threshold'}
        ]);
        checkDir(Hammer.DIRECTION_UP, 'panstart panup', [
            {input: {distance: 29, deltaX: 0, deltaY: 29, direction: Hammer.DIRECTION_UP}, expected: [], msg: 'DIRECTION_UP rejects 1px upward wiggle at deltaY = +29'}
        ]);
        checkDir(Hammer.DIRECTION_RIGHT | Hammer.DIRECTION_DOWN, 'panstart panright pandown', [
            {input: {distance: 29, deltaX: -29, deltaY: 0, direction: Hammer.DIRECTION_RIGHT}, expected: [], msg: 'asymmetric RIGHT|DOWN rejects 1px right wiggle at deltaX = -29'},
            {input: {distance: 20, deltaX: 0, deltaY: 20, direction: Hammer.DIRECTION_DOWN}, expected: ['panstart', 'pandown'], msg: 'asymmetric RIGHT|DOWN recognizes downward drag'}
        ]);
    });

    it('slow drags (>40ms between moves) recognize vertical Pan(DIRECTION_ALL) and keep emitting directional pan events', function() {
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_ALL, threshold: 10}));
        var verticalEvents = utils.recordEvents(hammer, 'panstart panmove pandown panend');

        // 1. Slow vertical drag (>40ms between moves) with DIRECTION_ALL
        utils.feedPoint(hammer, $H.INPUT_START, 10, 10, {timeStamp: 1000, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 10, 25, {timeStamp: 1050, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 10, 40, {timeStamp: 1100, target: el});
        utils.feedPoint(hammer, $H.INPUT_END, 10, 40, {timeStamp: 1150, target: el});
        expect(verticalEvents, 'slow vertical drag with DIRECTION_ALL emits directional events').toEqual(['panstart', 'pandown', 'panmove', 'pandown', 'panend']);

        // 2. Slow horizontal drag (>40ms between moves) keeps emitting panright on every panmove
        hammer.off('panstart panmove pandown panend');
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10}));
        var panRights = utils.recordEvents(hammer, 'panright');

        utils.feedPoint(hammer, $H.INPUT_START, 10, 10, {timeStamp: 2000, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 25, 10, {timeStamp: 2050, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 40, 10, {timeStamp: 2100, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 55, 10, {timeStamp: 2150, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 70, 10, {timeStamp: 2200, target: el});
        utils.feedPoint(hammer, $H.INPUT_END, 70, 10, {timeStamp: 2250, target: el});
        expect(panRights.length, 'panright emitted on panstart and every subsequent slow panmove').toBe(4);

        // 3. Direct DIRECTION_ALL pan recognition when input.direction is DIRECTION_NONE
        hammer.off('panright');
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_ALL, threshold: 10}));
        var directStarts = utils.recordEvents(hammer, 'panstart');
        hammer.get('pan').recognize(makePanInput({distance: 20, deltaX: 0, deltaY: 20, direction: Hammer.DIRECTION_NONE}));
        expect(directStarts.length, 'DIRECTION_ALL recognizes vertical displacement when input.direction is DIRECTION_NONE').toBe(1);
    });

    it('PanRecognizer handles DIRECTION_NONE, vertical deltaY === 0, threshold: 0, and pointers: 0', function() {
        // 1. DIRECTION_NONE never recognizes pans
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_NONE, threshold: 5}));
        var noneEvents = utils.recordEvents(hammer, 'pan panstart panmove panend');
        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 40, 10);
        utils.dispatchTouchEvent(el, 'move', 40, 40);
        utils.dispatchTouchEvent(el, 'end', 40, 40);
        expect(noneEvents.length, 'no pan events fired when direction is DIRECTION_NONE').toBe(0);
        hammer.off('pan panstart panmove panend');

        // 2. Vertical-only Pan with deltaY === 0 rejects pure horizontal move; threshold: 0 starts on 1px move
        var vPan = hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_VERTICAL, threshold: 0}));
        var vEvents = utils.recordEvents(hammer, 'panstart');
        vPan.recognize(makePanInput({distance: 20, deltaX: 20, deltaY: 0, direction: Hammer.DIRECTION_DOWN}));
        expect(vEvents, 'vertical Pan with deltaY === 0 computes DIRECTION_NONE and does not start').toEqual([]);
        vPan.recognize(makePanInput({distance: 1, deltaX: 0, deltaY: 1, direction: Hammer.DIRECTION_DOWN}));
        expect(vEvents, 'Pan with threshold: 0 starts on 1px move').toEqual(['panstart']);

        // 3. pointers: 0 accepts both 1-pointer and 2-pointer drags
        hammer.off('panstart');
        var anyPtrPan = hammer.add(new Hammer.Pan({pointers: 0, threshold: 5}));
        var starts = utils.recordEvents(hammer, 'panstart');
        anyPtrPan.recognize(makePanInput({pointers: [{}], deltaX: 20, distance: 20}));
        anyPtrPan.recognize(makePanInput({eventType: $H.INPUT_END, pointers: [{}], deltaX: 20, distance: 20}));
        expect(starts.length, 'pointers: 0 recognizes 1-pointer pan').toBe(1);

        anyPtrPan.recognize(makePanInput({pointers: [{}, {}], deltaX: 20, distance: 20}));
        anyPtrPan.recognize(makePanInput({eventType: $H.INPUT_END, pointers: [{}, {}], deltaX: 20, distance: 20}));
        expect(starts.length, 'pointers: 0 recognizes 2-pointer pan').toBe(2);

        // 4. pointers: 0 stays continuous on 2->1 partial liftoff and only emits panend when final finger lifts
        var panLifecycle = utils.recordEvents(hammer, 'panstart panmove panend');
        var f1 = {pointerId: 1, clientX: 10, clientY: 10};
        var f2 = {pointerId: 2, clientX: 30, clientY: 10};
        utils.feedInput(hammer, $H.INPUT_START, [f1, f2], [f1, f2], {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{pointerId: 1, clientX: 30, clientY: 10}, {pointerId: 2, clientX: 50, clientY: 10}], null, {target: el, timeStamp: 20});
        utils.feedInput(hammer, $H.INPUT_END, [{pointerId: 1, clientX: 30, clientY: 10}, {pointerId: 2, clientX: 50, clientY: 10}], [{pointerId: 2, clientX: 50, clientY: 10}], {target: el, timeStamp: 30});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{pointerId: 1, clientX: 50, clientY: 10}], null, {target: el, timeStamp: 40});
        utils.feedInput(hammer, $H.INPUT_END, [{pointerId: 1, clientX: 50, clientY: 10}], null, {target: el, timeStamp: 50});
        expect(panLifecycle, 'pointers: 0 continues across 2->1 partial liftoff without spurious panend').toEqual(['panstart', 'panmove', 'panmove', 'panend']);
    });
});
