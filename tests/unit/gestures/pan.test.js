import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, hammer;

describe('Pan Gesture', function() {
    beforeEach(function() {
        el = utils.createHitArea();
        hammer = new Hammer(el, {recognizers: []});
    });

    afterEach(function() {
        hammer.destroy();
    });

    it('recognizes panstart, base pan, directional event, panmove, and panend in order with exact payloads', function() {
        hammer.add(new Hammer.Pan({threshold: 10}));
        var events = [];
        hammer.on('pan panstart panleft panmove panend', function(ev) {
            events.push({
                type: ev.type,
                deltaX: ev.deltaX,
                deltaY: ev.deltaY,
                direction: ev.direction,
                offsetDirection: ev.offsetDirection,
                additionalEvent: ev.additionalEvent,
                cx: ev.center.x,
                cy: ev.center.y,
                isFinal: ev.isFinal
            });
        });

        utils.feedPoint(hammer, $H.INPUT_START, 100, 50, {target: el, timeStamp: 1000});
        // Exact threshold boundary (distance === 10) must not start Pan (strictly > threshold)
        utils.feedPoint(hammer, $H.INPUT_MOVE, 90, 50, {target: el, timeStamp: 1010});
        expect(events, 'exact threshold boundary (10px) does not start Pan').toEqual([]);

        utils.feedPoint(hammer, $H.INPUT_MOVE, 80, 50, {target: el, timeStamp: 1020});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 50, 50, {target: el, timeStamp: 1036});
        utils.feedPoint(hammer, $H.INPUT_END, 50, 50, {target: el, timeStamp: 1052});

        expect(events.map(function(e) { return e.type; }), 'emits start/pan/left -> move/pan/left -> pan/left/end').toEqual([
            'panstart', 'pan', 'panleft',
            'panmove', 'pan', 'panleft',
            'pan', 'panleft', 'panend'
        ]);
        expect(events[0], 'panstart carries exact deltaX, direction, center, and isFinal: false').toEqual({
            type: 'panstart',
            deltaX: -20,
            deltaY: 0,
            direction: Hammer.DIRECTION_LEFT,
            offsetDirection: Hammer.DIRECTION_LEFT,
            additionalEvent: 'panleft',
            cx: 80,
            cy: 50,
            isFinal: false
        });
        expect(events[events.length - 1], 'panend carries final deltaX -50 and isFinal: true').toEqual({
            type: 'panend',
            deltaX: -50,
            deltaY: 0,
            direction: Hammer.DIRECTION_LEFT,
            offsetDirection: Hammer.DIRECTION_LEFT,
            additionalEvent: 'panleft',
            cx: 50,
            cy: 50,
            isFinal: true
        });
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

    it('consecutive axis-locked pans, horizontal/vertical locking, velocity precedence, and delta fallback never emit perpendicular events', function() {
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5}));
        var panStarts = 0;
        hammer.on('panstart', function() {
            panStarts++;
        });

        // 1. Consecutive horizontal pans at same deltaX (second with larger deltaY)
        utils.feedPoint(hammer, $H.INPUT_START, 10, 10, {target: el, timeStamp: 100});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 40, 10, {target: el, timeStamp: 116});
        utils.feedPoint(hammer, $H.INPUT_END, 40, 10, {target: el, timeStamp: 132});
        expect(panStarts, 'first pan recognized').toBe(1);

        utils.feedPoint(hammer, $H.INPUT_START, 10, 10, {target: el, timeStamp: 200});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 40, 50, {target: el, timeStamp: 216});
        utils.feedPoint(hammer, $H.INPUT_END, 40, 50, {target: el, timeStamp: 232});
        expect(panStarts, 'second axis-locked pan at same deltaX recognizes cleanly').toBe(2);

        // 2. Horizontal Pan stays axis-locked on curved move & reversal (velocityX < 0 overrides positive deltaX)
        hammer.off('panstart');
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10}));
        var hEvents = utils.recordEvents(hammer, 'panstart panleft panright panup pandown panend');
        utils.feedPoint(hammer, $H.INPUT_START, 10, 50, {target: el, timeStamp: 1000});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 30, 50, {target: el, timeStamp: 1016});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 32, 75, {target: el, timeStamp: 1032});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 17, 77, {target: el, timeStamp: 1048});
        utils.feedPoint(hammer, $H.INPUT_END, 17, 77, {target: el, timeStamp: 1060});
        expect(hEvents, 'horizontal Pan emits exact panright/panleft sequence without panup/pandown').toEqual([
            'panstart', 'panright', 'panright', 'panleft', 'panleft', 'panend'
        ]);

        // 3. Vertical Pan locks to Y axis using velocityY when moving fast and deltaY fallback when slow (velocityY === 0)
        hammer.off('panstart panleft panright panup pandown panend');
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_VERTICAL, threshold: 5}));
        var vEvents = utils.recordEvents(hammer, 'panstart panup pandown panleft panright panend');
        utils.feedPoint(hammer, $H.INPUT_START, 50, 50, {target: el, timeStamp: 2000});
        // Slow (>40ms) diagonal with dx=+25, dy=-12 -> velocity resets to 0, direction becomes DIRECTION_RIGHT -> clamps via deltaY (-12 => panup)
        utils.feedPoint(hammer, $H.INPUT_MOVE, 75, 38, {target: el, timeStamp: 2060});
        // Fast move downward while shifting further right -> clamps via velocityY (>0 => pandown)
        utils.feedPoint(hammer, $H.INPUT_MOVE, 120, 68, {target: el, timeStamp: 2076});
        utils.feedPoint(hammer, $H.INPUT_END, 120, 68, {target: el, timeStamp: 2090});
        expect(vEvents, 'vertical Pan locks to Y axis via deltaY and velocityY without panright').toEqual([
            'panstart', 'panup', 'pandown', 'pandown', 'panend'
        ]);

        // 4. Returning to exact deltaX === 0 during slow vertical move produces DIRECTION_NONE (no additionalEvent)
        hammer.off('panstart panleft panright panup pandown panend');
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10}));
        var zeroX = [];
        hammer.on('panstart panmove panleft panright panend', function(ev) { zeroX.push(ev.type); });
        utils.feedPoint(hammer, $H.INPUT_START, 50, 50, {target: el, timeStamp: 3000});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 70, 50, {target: el, timeStamp: 3016});
        // Pause (>40ms) and land back at x = 50 with vertical shift so velocityX === 0 and deltaX === 0
        utils.feedPoint(hammer, $H.INPUT_MOVE, 50, 90, {target: el, timeStamp: 3080});
        utils.feedPoint(hammer, $H.INPUT_END, 50, 90, {target: el, timeStamp: 3140});
        expect(zeroX, 'slow vertical move landing at deltaX === 0 emits panmove without panleft/panright').toEqual([
            'panstart', 'panright', 'panmove', 'panend'
        ]);
    });

    it('single-axis and directional Pan enforce axis threshold and reject perpendicular or opposite wiggles', function() {
        var t = 100;
        function runDrag(dirOpt, eventNames, pts) {
            hammer.add(new Hammer.Pan({direction: dirOpt, threshold: 10}));
            var recorded = utils.recordEvents(hammer, eventNames);
            t += 100;
            utils.feedPoint(hammer, $H.INPUT_START, pts[0][0], pts[0][1], {target: el, timeStamp: t});
            for (var i = 1; i < pts.length; i++) {
                t += 16;
                utils.feedPoint(hammer, $H.INPUT_MOVE, pts[i][0], pts[i][1], {target: el, timeStamp: t});
            }
            var last = pts[pts.length - 1];
            t += 16;
            utils.feedPoint(hammer, $H.INPUT_END, last[0], last[1], {target: el, timeStamp: t});
            hammer.off(eventNames);
            return recorded;
        }

        expect(runDrag(Hammer.DIRECTION_HORIZONTAL, 'panstart', [[50, 50], [50, 75], [51, 75]]), 'horizontal Pan rejects 1px wiggle after 25px vertical drag').toEqual([]);
        expect(runDrag(Hammer.DIRECTION_HORIZONTAL, 'panstart', [[50, 50], [50, 75], [62, 75]]), 'horizontal Pan starts once abs(deltaX) > threshold').toEqual(['panstart']);

        expect(runDrag(Hammer.DIRECTION_VERTICAL, 'panstart', [[50, 50], [75, 50], [75, 51]]), 'vertical Pan rejects 1px wiggle after 25px horizontal drag').toEqual([]);
        expect(runDrag(Hammer.DIRECTION_VERTICAL, 'panstart', [[50, 50], [75, 50], [75, 62]]), 'vertical Pan starts once abs(deltaY) > threshold').toEqual(['panstart']);

        expect(runDrag(Hammer.DIRECTION_RIGHT, 'panstart panright', [[50, 50], [20, 50], [21, 50]]), 'DIRECTION_RIGHT rejects 1px right wiggle at deltaX = -29').toEqual([]);
        expect(runDrag(Hammer.DIRECTION_RIGHT, 'panstart panright', [[50, 50], [65, 50]]), 'DIRECTION_RIGHT recognizes deltaX = +15').toEqual(['panstart', 'panright', 'panright']);

        expect(runDrag(Hammer.DIRECTION_LEFT, 'panstart panleft', [[50, 50], [80, 50], [79, 50]]), 'DIRECTION_LEFT rejects 1px left wiggle at deltaX = +29').toEqual([]);
        expect(runDrag(Hammer.DIRECTION_LEFT, 'panstart panleft', [[50, 50], [35, 50]]), 'DIRECTION_LEFT recognizes deltaX = -15').toEqual(['panstart', 'panleft', 'panleft']);

        expect(runDrag(Hammer.DIRECTION_UP, 'panstart panup', [[50, 50], [50, 80], [50, 79]]), 'DIRECTION_UP rejects 1px upward wiggle at deltaY = +29').toEqual([]);
        expect(runDrag(Hammer.DIRECTION_UP, 'panstart panup', [[50, 50], [50, 35]]), 'DIRECTION_UP recognizes deltaY = -15').toEqual(['panstart', 'panup', 'panup']);

        expect(runDrag(Hammer.DIRECTION_DOWN, 'panstart pandown', [[50, 50], [50, 20], [50, 21]]), 'DIRECTION_DOWN rejects 1px downward wiggle at deltaY = -29').toEqual([]);
        expect(runDrag(Hammer.DIRECTION_DOWN, 'panstart pandown', [[50, 50], [50, 65]]), 'DIRECTION_DOWN recognizes deltaY = +15').toEqual(['panstart', 'pandown', 'pandown']);

        expect(runDrag(Hammer.DIRECTION_RIGHT | Hammer.DIRECTION_DOWN, 'panstart panright pandown', [[50, 50], [20, 50], [21, 50]]), 'asymmetric RIGHT|DOWN rejects 1px right wiggle at deltaX = -29').toEqual([]);
        expect(runDrag(Hammer.DIRECTION_RIGHT | Hammer.DIRECTION_DOWN, 'panstart panright pandown', [[50, 50], [50, 70]]), 'asymmetric RIGHT|DOWN recognizes downward drag').toEqual(['panstart', 'pandown', 'pandown']);
    });

    it('slow drags (>40ms between moves) recognize vertical Pan(DIRECTION_ALL) and keep emitting directional pan events', function() {
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_ALL, threshold: 10}));
        var verticalEvents = utils.recordEvents(hammer, 'panstart panmove pandown panend');

        utils.feedPoint(hammer, $H.INPUT_START, 10, 10, {timeStamp: 1000, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 10, 25, {timeStamp: 1050, target: el});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 10, 40, {timeStamp: 1100, target: el});
        utils.feedPoint(hammer, $H.INPUT_END, 10, 40, {timeStamp: 1150, target: el});
        expect(verticalEvents, 'slow vertical drag with DIRECTION_ALL emits directional events').toEqual(['panstart', 'pandown', 'panmove', 'pandown', 'panend']);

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
    });

    it('PanRecognizer handles DIRECTION_NONE, threshold: 0, pointers: 2 exact count, and pointers: 0 continuity', function() {
        // 1. DIRECTION_NONE never recognizes pans
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_NONE, threshold: 5}));
        var noneEvents = utils.recordEvents(hammer, 'pan panstart panmove panend');
        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 40, 10);
        utils.dispatchTouchEvent(el, 'move', 40, 40);
        utils.dispatchTouchEvent(el, 'end', 40, 40);
        expect(noneEvents, 'no pan events fired when direction is DIRECTION_NONE').toEqual([]);
        hammer.off('pan panstart panmove panend');

        // 2. Vertical-only Pan with threshold: 0 rejects pure horizontal move and starts on 1px vertical move
        hammer.add(new Hammer.Pan({direction: Hammer.DIRECTION_VERTICAL, threshold: 0}));
        var vEvents = utils.recordEvents(hammer, 'panstart');
        utils.feedPoint(hammer, $H.INPUT_START, 10, 10, {target: el, timeStamp: 10});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 30, 10, {target: el, timeStamp: 20});
        expect(vEvents, 'vertical Pan with deltaY === 0 does not start').toEqual([]);
        utils.feedPoint(hammer, $H.INPUT_MOVE, 30, 11, {target: el, timeStamp: 30});
        utils.feedPoint(hammer, $H.INPUT_END, 30, 11, {target: el, timeStamp: 40});
        expect(vEvents, 'Pan with threshold: 0 starts on 1px vertical move').toEqual(['panstart']);
        hammer.off('panstart');

        // 3. pointers: 2 rejects 1-pointer drag, recognizes 2-pointer drag, and cancels when a 3rd pointer lands
        hammer.add(new Hammer.Pan({pointers: 2, threshold: 5}));
        var twoEvents = utils.recordEvents(hammer, 'panstart pancancel panend');
        utils.feedPoint(hammer, $H.INPUT_START, 10, 10, {target: el, timeStamp: 100});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 40, 10, {target: el, timeStamp: 110});
        utils.feedPoint(hammer, $H.INPUT_END, 40, 10, {target: el, timeStamp: 120});
        expect(twoEvents, '1-pointer drag ignored by Pan({pointers: 2})').toEqual([]);

        var a1 = {pointerId: 1, clientX: 10, clientY: 10};
        var a2 = {pointerId: 2, clientX: 30, clientY: 10};
        var a1m = {pointerId: 1, clientX: 30, clientY: 10};
        var a2m = {pointerId: 2, clientX: 50, clientY: 10};
        var a3 = {pointerId: 3, clientX: 70, clientY: 10};
        utils.feedInput(hammer, $H.INPUT_START, [a1, a2], [a1, a2], {target: el, timeStamp: 150});
        utils.feedInput(hammer, $H.INPUT_MOVE, [a1m, a2m], null, {target: el, timeStamp: 160});
        utils.feedInput(hammer, $H.INPUT_START, [a1m, a2m, a3], [a3], {target: el, timeStamp: 170});
        utils.feedInput(hammer, $H.INPUT_END, [a1m, a2m, a3], null, {target: el, timeStamp: 180});
        expect(twoEvents, '3rd finger cancels active Pan({pointers: 2})').toEqual(['panstart', 'pancancel']);
        hammer.off('panstart pancancel panend');

        // 4. pointers: 0 accepts 1-pointer and 2-pointer drags and preserves continuous deltaX across 2->1 partial liftoff
        hammer.add(new Hammer.Pan({pointers: 0, threshold: 5}));
        var starts = utils.recordEvents(hammer, 'panstart');
        utils.feedPoint(hammer, $H.INPUT_START, 10, 10, {target: el, timeStamp: 200});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 30, 10, {target: el, timeStamp: 210});
        utils.feedPoint(hammer, $H.INPUT_END, 30, 10, {target: el, timeStamp: 220});
        expect(starts.length, 'pointers: 0 recognizes 1-pointer pan').toBe(1);
        hammer.off('panstart');

        var lifecycle = [];
        hammer.on('panstart panmove panend', function(ev) {
            lifecycle.push({type: ev.type, dx: ev.deltaX, dy: ev.deltaY});
        });
        utils.feedInput(hammer, $H.INPUT_START, [a1, a2], [a1, a2], {target: el, timeStamp: 300});
        utils.feedInput(hammer, $H.INPUT_MOVE, [a1m, a2m], null, {target: el, timeStamp: 310});
        utils.feedInput(hammer, $H.INPUT_END, [a1m, a2m], [a2m], {target: el, timeStamp: 320});
        // First 1-pointer move after 2->1 liftoff rebases offsetDelta without deltaX jump
        utils.feedInput(hammer, $H.INPUT_MOVE, [{pointerId: 1, clientX: 30, clientY: 10}], null, {target: el, timeStamp: 325});
        utils.feedInput(hammer, $H.INPUT_MOVE, [{pointerId: 1, clientX: 50, clientY: 10}], null, {target: el, timeStamp: 330});
        utils.feedInput(hammer, $H.INPUT_END, [{pointerId: 1, clientX: 50, clientY: 10}], null, {target: el, timeStamp: 340});
        expect(lifecycle, 'pointers: 0 stays continuous across 2->1 liftoff without deltaX jump').toEqual([
            {type: 'panstart', dx: 20, dy: 0},
            {type: 'panmove', dx: 20, dy: 0},
            {type: 'panmove', dx: 20, dy: 0},
            {type: 'panmove', dx: 40, dy: 0},
            {type: 'panend', dx: 40, dy: 0}
        ]);
    });
});
