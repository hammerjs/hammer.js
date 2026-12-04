import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, hammer;

describe('Pinch Gesture', function() {
    beforeEach(function() {
            el = utils.createHitArea();
            hammer = new Hammer(el, {recognizers: []});
        });

    afterEach(function() {
            hammer.destroy();
        });

    it('Pinch event flow emits start, out/in, end, and cancel on INPUT_CANCEL or pointer count drop', function() {
        var pinch = hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        var srcEv = utils.createSrcEvent();

        var events = utils.recordEvents(hammer, 'pinchstart pinchout pinchin pinchend pinchcancel');
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 0.6, srcEvent: srcEv});
        pinch.recognize({eventType: $H.INPUT_END, pointers: [{}, {}], changedPointers: [{}, {}], scale: 0.6, srcEvent: srcEv});
        expect(events, 'Pinch emits start, out, in, end').toEqual(['pinchstart', 'pinchout', 'pinchin', 'pinchin', 'pinchend']);

        events.length = 0;
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        pinch.recognize({eventType: $H.INPUT_CANCEL, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        expect(events, 'Pinch emits pinchcancel on INPUT_CANCEL').toEqual(['pinchstart', 'pinchout', 'pinchout', 'pinchcancel']);

        events.length = 0;
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}], scale: 1.5, srcEvent: srcEv});
        expect(events, 'Pinch cancels when pointer count drops below 2').toEqual(['pinchstart', 'pinchout', 'pinchout', 'pinchcancel']);
    });

    it('multi-touch scale guards overlapping pointers and computes scale factor', function() {
        var overlapping = [{pointerId: 1, clientX: 50, clientY: 50}, {pointerId: 2, clientX: 50, clientY: 50}];
        var spread = [{pointerId: 1, clientX: 20, clientY: 50}, {pointerId: 2, clientX: 80, clientY: 50}];

        function measureScale(startPair, endPair) {
            hammer.session = {};
            var startIn = {eventType: $H.INPUT_START, pointers: startPair, changedPointers: startPair, pointerType: 'touch', srcEvent: utils.createSrcEvent({target: el})};
            $H.computeInputData(hammer, startIn);
            hammer.session._prevInput = startIn;
            var moveIn = {eventType: $H.INPUT_MOVE, pointers: endPair, changedPointers: endPair, pointerType: 'touch', srcEvent: utils.createSrcEvent({target: el})};
            $H.computeInputData(hammer, moveIn);
            return moveIn.scale;
        }

        expect(measureScale(overlapping, overlapping), 'identical overlapping pointers return scale 1 (not NaN)').toBe(1);
        expect(measureScale(overlapping, spread), 'moving apart from zero initial distance returns scale 1 (not Infinity)').toBe(1);
        expect(measureScale(
                [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 10, clientY: 0}],
                [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 20, clientY: 0}]
            ), 'normal scale calculation preserved').toBe(2);
    });

    it('cancelling 1-finger Pan on 2nd pointer releases curRecognizer so Pinch can recognize', function() {
        hammer.add(new Hammer.Pan({threshold: 5}));
        hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        var events = utils.recordEvents(hammer, 'panstart pancancel pinchstart pinchout pinchend');

        var p1Start = {clientX: 10, clientY: 10};
        var p1Moved = {clientX: 30, clientY: 10};
        var p2Start = {clientX: 50, clientY: 10};
        var p2Spread = {clientX: 90, clientY: 10};

        utils.feedInput(hammer, $H.INPUT_START, [p1Start], null, {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, [p1Moved], null, {target: el, timeStamp: 20});
        utils.feedInput(hammer, $H.INPUT_START, [p1Moved, p2Start], [p2Start], {target: el, timeStamp: 30});
        utils.feedInput(hammer, $H.INPUT_MOVE, [p1Moved, p2Spread], [p2Spread], {target: el, timeStamp: 40});
        utils.feedInput(hammer, $H.INPUT_END, [p1Moved, p2Spread], null, {target: el, timeStamp: 50});

        expect(events, 'Pinch recognizes cleanly after 1-finger Pan cancels').toEqual(['panstart', 'pancancel', 'pinchstart', 'pinchout', 'pinchout', 'pinchend']);
        expect(hammer.session._curRecognizer.options.event, 'curRecognizer transitions to pinch').toBe('pinch');
    });

    it('Pinch with pointers: 0 enforces minimum 2 pointers and continues across 3->2 partial liftoff', function() {
        hammer.add(new Hammer.Pinch({enable: true, pointers: 0, threshold: 0.1}));
        var events = utils.recordEvents(hammer, 'pinchstart pinchmove pinchend pinchcancel');

        var p1 = {pointerId: 1, clientX: 0, clientY: 0};
        var p2 = {pointerId: 2, clientX: 100, clientY: 0};
        var p3 = {pointerId: 3, clientX: 100, clientY: 100};
        // 1-pointer move must not start Pinch even with pointers: 0
        utils.feedInput(hammer, $H.INPUT_START, [p1], null, {target: el, timeStamp: 5});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{pointerId: 1, clientX: 40, clientY: 0}], null, {target: el, timeStamp: 10});
        expect(events, '1-pointer input does not trigger Pinch({pointers: 0})').toEqual([]);

        // 3-finger pinch -> lift 3rd finger (stays pinching) -> lift 2nd finger (ends pinch)
        utils.feedInput(hammer, $H.INPUT_START, [p1, p2, p3], [p1, p2, p3], {target: el, timeStamp: 20});
        utils.feedInput(hammer, $H.INPUT_MOVE, [p1, {pointerId: 2, clientX: 150, clientY: 0}, p3], null, {target: el, timeStamp: 30});
        utils.feedInput(hammer, $H.INPUT_END, [p1, {pointerId: 2, clientX: 150, clientY: 0}, p3], [p3], {target: el, timeStamp: 40});
        utils.feedInput(hammer, $H.INPUT_END, [p1, {pointerId: 2, clientX: 150, clientY: 0}], [{pointerId: 2, clientX: 150, clientY: 0}], {target: el, timeStamp: 50});
        expect(events, '3->2 liftoff continues pinching and 2->1 liftoff ends cleanly').toEqual(['pinchstart', 'pinchmove', 'pinchend']);
    });
});
