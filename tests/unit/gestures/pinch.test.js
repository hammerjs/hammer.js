import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, hammer;

function pair(x1, x2, y) {
    return [
        {pointerId: 1, clientX: x1, clientY: y || 50},
        {pointerId: 2, clientX: x2, clientY: y || 50}
    ];
}

describe('Pinch Gesture', function() {
    beforeEach(function() {
        el = utils.createHitArea();
        hammer = new Hammer(el, {recognizers: []});
    });

    afterEach(function() {
        hammer.destroy();
    });

    it('enforces threshold boundary, emits start/out/neutral/in/end with payloads, and cancels on INPUT_CANCEL, 3rd finger, or dropped touch', function() {
        hammer.add(new Hammer.Pinch({enable: true, threshold: 0.25}));
        var events = [];
        hammer.on('pinch pinchstart pinchout pinchin pinchend pinchcancel', function(ev) {
            events.push({
                type: ev.type,
                scale: Number(ev.scale.toFixed(4)),
                cx: ev.center.x,
                cy: ev.center.y,
                isFinal: ev.isFinal
            });
        });

        // Below and exact threshold boundary (abs(scale - 1) <= 0.25; dyadic fraction avoids IEEE-754 rounding)
        utils.feedInput(hammer, $H.INPUT_START, pair(0, 100), null, {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, pair(0, 110), null, {target: el, timeStamp: 20});
        utils.feedInput(hammer, $H.INPUT_MOVE, pair(0, 125), null, {target: el, timeStamp: 30});
        expect(events, 'Pinch does not start at or below threshold (1.10, 1.25)').toEqual([]);

        // Spread (1.5 -> pinchout) -> neutral (1.0 -> neither in/out) -> shrink (0.6 -> pinchin) -> end
        utils.feedInput(hammer, $H.INPUT_MOVE, pair(0, 150), null, {target: el, timeStamp: 40});
        utils.feedInput(hammer, $H.INPUT_MOVE, pair(0, 100), null, {target: el, timeStamp: 50});
        utils.feedInput(hammer, $H.INPUT_MOVE, pair(0, 60), null, {target: el, timeStamp: 60});
        utils.feedInput(hammer, $H.INPUT_END, pair(0, 60), null, {target: el, timeStamp: 70});
        expect(events.map(function(e) { return e.type; }), 'Pinch emits start/out, neutral base pinch, in, and end').toEqual([
            'pinchstart', 'pinch', 'pinchout',
            'pinch',
            'pinch', 'pinchin',
            'pinch', 'pinchin', 'pinchend'
        ]);
        expect(events[0], 'pinchstart carries scale 1.5 and midpoint center').toEqual({type: 'pinchstart', scale: 1.5, cx: 75, cy: 50, isFinal: false});
        expect(events[3].scale, 'neutral scale 1.0 emits neither pinchin nor pinchout').toBe(1);
        expect(events[events.length - 1], 'pinchend carries final scale 0.6 and isFinal: true').toEqual({type: 'pinchend', scale: 0.6, cx: 30, cy: 50, isFinal: true});

        // INPUT_CANCEL emits pinchout + pinchcancel preserving last scale
        events.length = 0;
        utils.feedInput(hammer, $H.INPUT_START, pair(0, 100), null, {target: el, timeStamp: 100});
        utils.feedInput(hammer, $H.INPUT_MOVE, pair(0, 150), null, {target: el, timeStamp: 110});
        utils.feedInput(hammer, $H.INPUT_CANCEL, pair(0, 150), null, {target: el, timeStamp: 120});
        expect(events.map(function(e) { return e.type; }), 'Pinch emits pinchcancel on INPUT_CANCEL').toEqual([
            'pinchstart', 'pinch', 'pinchout',
            'pinch', 'pinchout', 'pinchcancel'
        ]);

        // 3rd finger landing cancels strict pointers: 2 Pinch
        events.length = 0;
        var p3 = {pointerId: 3, clientX: 75, clientY: 120};
        var spread = pair(0, 150);
        utils.feedInput(hammer, $H.INPUT_START, pair(0, 100), null, {target: el, timeStamp: 200});
        utils.feedInput(hammer, $H.INPUT_MOVE, spread, null, {target: el, timeStamp: 210});
        utils.feedInput(hammer, $H.INPUT_START, spread.concat([p3]), [p3], {target: el, timeStamp: 220});
        utils.feedInput(hammer, $H.INPUT_END, spread.concat([p3]), null, {target: el, timeStamp: 230});
        expect(events.map(function(e) { return e.type; }), '3rd finger cancels strict 2-finger Pinch').toEqual([
            'pinchstart', 'pinch', 'pinchout',
            'pinch', 'pinchout', 'pinchcancel'
        ]);

        // Dropped touch leaving 1-pointer move resets computed scale to 1 and emits pinchcancel without spurious pinchout
        events.length = 0;
        utils.feedInput(hammer, $H.INPUT_START, pair(0, 100), null, {target: el, timeStamp: 300});
        utils.feedInput(hammer, $H.INPUT_MOVE, spread, null, {target: el, timeStamp: 310});
        utils.feedInput(hammer, $H.INPUT_MOVE, [spread[0]], [spread[0]], {target: el, timeStamp: 320});
        utils.feedInput(hammer, $H.INPUT_END, [spread[0]], [spread[0]], {target: el, timeStamp: 330});
        expect(events.map(function(e) { return e.type; }), 'dropped-touch 1-pointer move cancels Pinch with neutral scale').toEqual([
            'pinchstart', 'pinch', 'pinchout',
            'pinch', 'pinchcancel'
        ]);
        expect(events[events.length - 1].scale, '1-pointer cancel frame has neutral scale 1').toBe(1);
    });

    it('guards overlapping start pointers (scale 1), converging pointers (scale 0), and post-overlap separation', function() {
        var scales = [];
        hammer.on('hammer.input', function(ev) {
            if (ev.eventType === $H.INPUT_MOVE) {
                scales.push(ev.scale);
            }
        });

        // Overlapping -> overlapping -> spread to 60px (rebases startDist) -> spread to 120px (scale 2)
        utils.feedInput(hammer, $H.INPUT_START, pair(50, 50), null, {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, pair(50, 50), null, {target: el, timeStamp: 20});
        utils.feedInput(hammer, $H.INPUT_MOVE, pair(20, 80), null, {target: el, timeStamp: 30});
        utils.feedInput(hammer, $H.INPUT_MOVE, pair(-10, 110), null, {target: el, timeStamp: 40});
        utils.feedInput(hammer, $H.INPUT_END, pair(-10, 110), null, {target: el, timeStamp: 50});
        expect(scales, 'overlapping start stays finite (1), then doubles to 2 on further spread').toEqual([1, 1, 2]);

        // Normal separation converging to overlapping pointers yields scale 0
        scales.length = 0;
        utils.feedInput(hammer, $H.INPUT_START, pair(0, 100), null, {target: el, timeStamp: 100});
        utils.feedInput(hammer, $H.INPUT_MOVE, pair(0, 200), null, {target: el, timeStamp: 110});
        utils.feedInput(hammer, $H.INPUT_MOVE, pair(50, 50), null, {target: el, timeStamp: 120});
        utils.feedInput(hammer, $H.INPUT_END, pair(50, 50), null, {target: el, timeStamp: 130});
        expect(scales, 'normal spread yields 2 and collapsing to overlap yields 0').toEqual([2, 0]);
    });

    it('cancelling 1-finger Pan on 2nd pointer stops blocking so Pinch can recognize', function() {
        hammer.add(new Hammer.Pan({threshold: 5}));
        hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        var events = utils.recordEvents(hammer, 'panstart pancancel pinchstart pinchout pinchend');

        var p1Start = {pointerId: 1, clientX: 10, clientY: 10};
        var p1Moved = {pointerId: 1, clientX: 30, clientY: 10};
        var p2Start = {pointerId: 2, clientX: 50, clientY: 10};
        var p2Spread = {pointerId: 2, clientX: 90, clientY: 10};

        utils.feedInput(hammer, $H.INPUT_START, [p1Start], null, {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_MOVE, [p1Moved], null, {target: el, timeStamp: 20});
        utils.feedInput(hammer, $H.INPUT_START, [p1Moved, p2Start], [p2Start], {target: el, timeStamp: 30});
        utils.feedInput(hammer, $H.INPUT_MOVE, [p1Moved, p2Spread], [p2Spread], {target: el, timeStamp: 40});
        utils.feedInput(hammer, $H.INPUT_END, [p1Moved, p2Spread], null, {target: el, timeStamp: 50});

        expect(events, 'Pinch recognizes cleanly after 1-finger Pan cancels').toEqual(['panstart', 'pancancel', 'pinchstart', 'pinchout', 'pinchout', 'pinchend']);
        expect(hammer.get('pinch').state, 'Pinch completes cleanly').toBe($H.STATE_ENDED);
    });

    it('Pinch with pointers: 0 enforces minimum 2 pointers and rebases scale across 3->2 liftoff of primary finger', function() {
        hammer.add(new Hammer.Pinch({enable: true, pointers: 0, threshold: 0.1}));
        var events = [];
        hammer.on('pinchstart pinchmove pinchend pinchcancel', function(ev) {
            events.push({type: ev.type, scale: Number(ev.scale.toFixed(4))});
        });

        var p1 = {pointerId: 1, clientX: 0, clientY: 0};
        var p2 = {pointerId: 2, clientX: 100, clientY: 0};
        var p3 = {pointerId: 3, clientX: 100, clientY: 100};

        // 1-pointer drag must not start Pinch even with pointers: 0
        utils.feedInput(hammer, $H.INPUT_START, [p1], null, {target: el, timeStamp: 5});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{pointerId: 1, clientX: 40, clientY: 0}], null, {target: el, timeStamp: 10});
        utils.feedInput(hammer, $H.INPUT_END, [{pointerId: 1, clientX: 40, clientY: 0}], null, {target: el, timeStamp: 15});
        expect(events, '1-pointer input does not trigger Pinch({pointers: 0})').toEqual([]);

        // 3-finger pinch -> spread p1..p2 to 1.5x -> lift p1 (primary pair member!) -> spread p2..p3 by 2x -> cumulative scale 3.0
        var p2Spread = {pointerId: 2, clientX: 150, clientY: 0};
        var p3AtLift = {pointerId: 3, clientX: 150, clientY: 100};
        var p3Far = {pointerId: 3, clientX: 150, clientY: 200};
        utils.feedInput(hammer, $H.INPUT_START, [p1, p2, p3], [p1, p2, p3], {target: el, timeStamp: 20});
        utils.feedInput(hammer, $H.INPUT_MOVE, [p1, p2Spread, p3AtLift], null, {target: el, timeStamp: 30});
        utils.feedInput(hammer, $H.INPUT_END, [p1, p2Spread, p3AtLift], [p1], {target: el, timeStamp: 40});
        // First 2-pointer move after liftoff rebases baseline pair (p2..p3) without jump
        utils.feedInput(hammer, $H.INPUT_MOVE, [p2Spread, p3AtLift], [p3AtLift], {target: el, timeStamp: 45});
        utils.feedInput(hammer, $H.INPUT_MOVE, [p2Spread, p3Far], [p3Far], {target: el, timeStamp: 50});
        utils.feedInput(hammer, $H.INPUT_END, [p2Spread, p3Far], [p3Far], {target: el, timeStamp: 60});
        utils.feedInput(hammer, $H.INPUT_END, [p2Spread], [p2Spread], {target: el, timeStamp: 70});
        expect(events.map(function(e) { return e.type; }), '3->2 liftoff rebases cleanly and 2->1 ends pinch').toEqual([
            'pinchstart', 'pinchmove', 'pinchmove', 'pinchmove', 'pinchend'
        ]);
        expect(events[0].scale, 'initial pinch scale is 1.5').toBe(1.5);
        expect(events[1].scale, 'lifting p1 preserves scale 1.5 without jump').toBe(1.5);
        expect(events[2].scale, 'rebase frame preserves scale 1.5 without jump').toBe(1.5);
        expect(events[3].scale, 'doubling remaining pair (p2..p3) reaches cumulative scale 3.0').toBe(3);
        expect(events[4].scale, 'pinchend preserves final scale 3.0').toBe(3);
    });
});
