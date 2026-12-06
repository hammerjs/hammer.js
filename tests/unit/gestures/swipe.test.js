import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, hammer, swipeCount;

function recognizeSwipe(overrides) {
    var pointer = {pointerId: 1, clientX: 120, clientY: 50};
    var pointers = (overrides && overrides.pointers) || [pointer];
    var changedPointers = (overrides && overrides.changedPointers) || pointers;
    hammer.recognize($H.assign({
        pointers: pointers,
        changedPointers: changedPointers,
        eventType: Hammer.INPUT_END,
        isFinal: pointers.length - changedPointers.length === 0,
        maxPointers: pointers.length,
        distance: 50,
        deltaX: 50,
        deltaY: 0,
        offsetDirection: Hammer.DIRECTION_RIGHT,
        velocity: 0.8,
        velocityX: 0.8,
        velocityY: 0,
        srcEvent: utils.createSrcEvent({target: el}),
        target: el
    }, overrides));
}

describe('Swipe Gesture', function() {
    beforeEach(function() {
        el = utils.createHitArea();
        hammer = new Hammer(el, {recognizers: []});
        swipeCount = 0;
    });

    afterEach(function() {
        hammer.destroy();
    });

    it('recognizes all four directions through inputHandler emitting directional event before base swipe with payloads', function() {
        hammer.add(new Hammer.Swipe({direction: Hammer.DIRECTION_ALL, threshold: 10, velocity: 0.3}));
        var seen = [];
        hammer.on('swipe swipeup swipedown swipeleft swiperight', function(ev) {
            seen.push({type: ev.type, dir: ev.direction, offsetDir: ev.offsetDirection, isFinal: ev.isFinal});
        });

        var cases = [
            {dx: 0, dy: -60, ev: 'swipeup', dir: Hammer.DIRECTION_UP},
            {dx: 0, dy: 60, ev: 'swipedown', dir: Hammer.DIRECTION_DOWN},
            {dx: -60, dy: 0, ev: 'swipeleft', dir: Hammer.DIRECTION_LEFT},
            {dx: 60, dy: 0, ev: 'swiperight', dir: Hammer.DIRECTION_RIGHT}
        ];
        var t = 100;
        cases.forEach(function(c) {
            t += 100;
            utils.feedPoint(hammer, $H.INPUT_START, 100, 100, {target: el, timeStamp: t});
            utils.feedPoint(hammer, $H.INPUT_MOVE, 100 + c.dx / 2, 100 + c.dy / 2, {target: el, timeStamp: t + 10});
            utils.feedPoint(hammer, $H.INPUT_END, 100 + c.dx, 100 + c.dy, {target: el, timeStamp: t + 20});
        });
        expect(seen.map(function(s) { return s.type; }), 'directional swipe emitted before base swipe for all 4 directions').toEqual([
            'swipeup', 'swipe',
            'swipedown', 'swipe',
            'swipeleft', 'swipe',
            'swiperight', 'swipe'
        ]);
        cases.forEach(function(c, i) {
            expect(seen[i * 2].dir).toBe(c.dir);
            expect(seen[i * 2].offsetDir).toBe(c.dir);
            expect(seen[i * 2].isFinal).toBe(true);
        });

        // Fast drag ending in INPUT_CANCEL never emits swipe
        seen.length = 0;
        utils.feedPoint(hammer, $H.INPUT_START, 100, 100, {target: el, timeStamp: 900});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 180, 100, {target: el, timeStamp: 910});
        utils.feedPoint(hammer, $H.INPUT_CANCEL, 220, 100, {target: el, timeStamp: 920});
        expect(seen, 'INPUT_CANCEL after fast drag does not emit swipe').toEqual([]);
    });

    it('checks axis-specific weighted velocity, exact velocity boundary, late flick, drag-then-pause, and single directions', function() {
        hammer.add(new Hammer.Swipe({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10, velocity: 0.3}));
        hammer.on('swipe', function() {
            swipeCount++;
        });

        // Exact velocity boundary (strictly > options.velocity)
        recognizeSwipe({distance: 50, offsetDirection: Hammer.DIRECTION_RIGHT, velocity: 0.3, velocityX: 0.3, velocityY: 0});
        expect(swipeCount, 'velocity equal to options.velocity (0.3) rejected').toBe(0);

        recognizeSwipe({distance: 20, offsetDirection: Hammer.DIRECTION_RIGHT, velocity: 0.9, velocityX: 0.1, velocityY: 0.9});
        expect(swipeCount, 'horizontal swipe rejected when velocityX is below threshold').toBe(0);

        recognizeSwipe({distance: 70, offsetDirection: Hammer.DIRECTION_RIGHT, velocity: 0.6, velocityX: 0.6, velocityY: 0});
        expect(swipeCount, 'horizontal swipe accepted when velocityX exceeds threshold').toBe(1);

        // Late flick (overallVelocityX < 0.3, weighted velocityX > 0.3) accepted; drag-then-pause (velocityX = 0) rejected
        recognizeSwipe({distance: 50, overallVelocity: 0.25, overallVelocityX: 0.25, overallVelocityY: 0, velocity: 0.85, velocityX: 0.85, velocityY: 0});
        expect(swipeCount, 'late flick triggers swipe even when overallVelocityX is below threshold').toBe(2);

        recognizeSwipe({distance: 100, overallVelocity: 0.8, overallVelocityX: 0.8, overallVelocityY: 0, velocity: 0, velocityX: 0, velocityY: 0});
        expect(swipeCount, 'drag followed by pause before lift does not trigger swipe').toBe(2);

        // Vertical axis check
        hammer.add(new Hammer.Swipe({direction: Hammer.DIRECTION_VERTICAL, threshold: 10, velocity: 0.3}));
        recognizeSwipe({distance: 20, offsetDirection: Hammer.DIRECTION_DOWN, velocity: 0.9, velocityX: 0.9, velocityY: 0.1});
        expect(swipeCount, 'vertical swipe rejected when velocityY is below threshold').toBe(2);

        recognizeSwipe({distance: 70, offsetDirection: Hammer.DIRECTION_DOWN, velocity: 0.6, velocityX: 0, velocityY: 0.6});
        expect(swipeCount, 'vertical swipe accepted when velocityY exceeds threshold').toBe(3);

        // Single-direction option rejects opposite direction
        hammer.add(new Hammer.Swipe({direction: Hammer.DIRECTION_LEFT, threshold: 10, velocity: 0.3}));
        recognizeSwipe({distance: 50, offsetDirection: Hammer.DIRECTION_RIGHT, velocity: 1.0, velocityX: 1.0, velocityY: 0});
        expect(swipeCount, 'DIRECTION_LEFT rejects rightward swipe').toBe(3);
        recognizeSwipe({distance: 50, offsetDirection: Hammer.DIRECTION_LEFT, velocity: -1.0, velocityX: -1.0, velocityY: 0});
        expect(swipeCount, 'DIRECTION_LEFT accepts leftward swipe').toBe(4);
    });

    it('rejects horizontal & vertical reverse flicks and cross-axis velocity while accepting curved/diagonal swipes', function() {
        hammer.add(new Hammer.Swipe({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10, velocity: 0.3}));
        var events = utils.recordEvents(hammer, 'swipeleft swiperight swipeup swipedown');

        // Horizontal reverse flick rejected; matching accepted
        recognizeSwipe({distance: 60, offsetDirection: Hammer.DIRECTION_RIGHT, direction: Hammer.DIRECTION_LEFT, velocity: -1.2, velocityX: -1.2, velocityY: 0});
        expect(events, 'reverse leftward flick does not falsely emit swiperight').toEqual([]);

        recognizeSwipe({distance: 90, offsetDirection: Hammer.DIRECTION_RIGHT, direction: Hammer.DIRECTION_RIGHT, velocity: 1.2, velocityX: 1.2, velocityY: 0});
        expect(events, 'matching rightward flick still emits swiperight').toEqual(['swiperight']);

        // Curved horizontal swipe arcing downward near liftoff
        events.length = 0;
        var curvedDir = null;
        hammer.on('swipe', function(ev) {
            curvedDir = ev.direction;
        });
        var curved = {distance: 98, deltaX: 92, deltaY: 34, offsetDirection: Hammer.DIRECTION_RIGHT, direction: Hammer.DIRECTION_DOWN, velocity: 0.85, velocityX: 0.80, velocityY: 0.85};
        recognizeSwipe(curved);
        expect(events, 'curved horizontal swipe arcing downward still emits swiperight').toEqual(['swiperight']);
        expect(curvedDir, 'curved swipe aligns ev.direction with offsetDirection').toBe(Hammer.DIRECTION_RIGHT);

        // Diagonal & vertical reverse flick under DIRECTION_ALL
        events.length = 0;
        hammer.add(new Hammer.Swipe({direction: Hammer.DIRECTION_ALL, threshold: 10, velocity: 0.3}));
        recognizeSwipe(curved);
        expect(events, 'diagonal swipe under DIRECTION_ALL emits swiperight when velocityX exceeds threshold').toEqual(['swiperight']);

        events.length = 0;
        recognizeSwipe($H.assign({}, curved, {velocity: 0.90, velocityX: 0.10, velocityY: 0.90}));
        expect(events, 'vertical velocity below velocityX threshold does not trigger swiperight under DIRECTION_ALL').toEqual([]);

        recognizeSwipe({distance: 60, deltaX: 0, deltaY: 60, offsetDirection: Hammer.DIRECTION_DOWN, direction: Hammer.DIRECTION_UP, velocity: -1.2, velocityX: 0, velocityY: -1.2});
        recognizeSwipe({distance: 60, deltaX: 0, deltaY: -60, offsetDirection: Hammer.DIRECTION_UP, direction: Hammer.DIRECTION_DOWN, velocity: 1.2, velocityX: 0, velocityY: 1.2});
        expect(events, 'vertical reverse flicks opposing offsetDirection are rejected').toEqual([]);
    });

    it('enforces default threshold 30 and horizontal/vertical maxVelocity 80 with custom or disabled caps', function() {
        var swipe = new Hammer.Swipe();
        expect(swipe.options.threshold, 'default swipe threshold is 30').toBe(30);
        expect(swipe.options.maxVelocity, 'default swipe maxVelocity is 80').toBe(80);

        hammer.add(swipe);
        hammer.on('swipe', function() {
            swipeCount++;
        });

        // Default threshold 30 (strictly > threshold)
        recognizeSwipe({distance: 25, velocity: 1.0, velocityX: 1.0});
        expect(swipeCount, 'distance 25 rejected under default threshold 30').toBe(0);
        recognizeSwipe({distance: 30, velocity: 1.0, velocityX: 1.0});
        expect(swipeCount, 'distance 30 rejected (strictly > threshold)').toBe(0);
        recognizeSwipe({distance: 31, velocity: 1.0, velocityX: 1.0});
        expect(swipeCount, 'distance 31 accepted under default threshold 30').toBe(1);

        function testVel(dir, vx, vy) {
            recognizeSwipe({offsetDirection: dir, velocity: Math.abs(vx) > Math.abs(vy) ? vx : vy, velocityX: vx, velocityY: vy});
        }

        // Default maxVelocity: 80 on both horizontal and vertical axes
        swipeCount = 0;
        testVel(Hammer.DIRECTION_RIGHT, 80, 0);
        expect(swipeCount, 'velocity equal to default maxVelocity (80) accepted').toBe(1);
        testVel(Hammer.DIRECTION_RIGHT, 80.1, 0);
        expect(swipeCount, 'velocity above default maxVelocity (80.1) rejected').toBe(1);
        testVel(Hammer.DIRECTION_LEFT, -85, 0);
        expect(swipeCount, 'leftward velocity peak (-85) exceeding maxVelocity rejected').toBe(1);
        testVel(Hammer.DIRECTION_DOWN, 0, 80.1);
        testVel(Hammer.DIRECTION_UP, 0, -85);
        expect(swipeCount, 'vertical velocity spikes exceeding maxVelocity (80) rejected').toBe(1);

        // Custom and disabled maxVelocity
        swipe.set({maxVelocity: 5});
        testVel(Hammer.DIRECTION_RIGHT, 5, 0);
        expect(swipeCount, 'velocity equal to custom maxVelocity (5) accepted').toBe(2);
        testVel(Hammer.DIRECTION_RIGHT, 5.1, 0);
        expect(swipeCount, 'velocity above custom maxVelocity (5.1) rejected').toBe(2);

        swipe.set({maxVelocity: 0});
        testVel(Hammer.DIRECTION_RIGHT, 120, 0);
        expect(swipeCount, 'maxVelocity: 0 disables upper velocity cap').toBe(3);

        swipe.set({maxVelocity: null});
        testVel(Hammer.DIRECTION_RIGHT, 120, 0);
        expect(swipeCount, 'maxVelocity: null disables upper velocity cap').toBe(4);
    });

    it('enforces pointers: 0/1/2 and staggered multi-finger liftoff', function() {
        var f1Start = {pointerId: 1, clientX: 10, clientY: 50}, f2Start = {pointerId: 2, clientX: 10, clientY: 90};
        var f1End = {pointerId: 1, clientX: 110, clientY: 50}, f2End = {pointerId: 2, clientX: 110, clientY: 90};

        // 1. pointers: 0 accepts 1-pointer, 2-pointer simultaneous, and staggered 2-finger liftoff (emits once on final)
        hammer.add(new Hammer.Swipe({pointers: 0, threshold: 30, velocity: 0.3}));
        var events = utils.recordEvents(hammer, 'swipe swiperight');

        recognizeSwipe({maxPointers: 1});
        expect(events, 'pointers: 0 recognizes 1-pointer swipe').toEqual(['swiperight', 'swipe']);

        events.length = 0;
        recognizeSwipe({pointers: [f1End, f2End], changedPointers: [f1End, f2End], maxPointers: 2});
        expect(events, 'pointers: 0 recognizes simultaneous 2-pointer swipe').toEqual(['swiperight', 'swipe']);

        events.length = 0;
        utils.feedInput(hammer, $H.INPUT_START, [f1Start, f2Start], null, {target: el, timeStamp: 1000});
        utils.feedInput(hammer, $H.INPUT_MOVE, [f1End, f2End], null, {target: el, timeStamp: 1030});
        utils.feedInput(hammer, $H.INPUT_END, [f1End, f2End], [f2End], {target: el, timeStamp: 1035});
        expect(events, 'pointers: 0 waits for final liftoff').toEqual([]);
        utils.feedInput(hammer, $H.INPUT_END, [f1End], null, {target: el, timeStamp: 1040});
        expect(events, 'staggered 2-finger liftoff emits swipe once on final liftoff').toEqual(['swiperight', 'swipe']);

        // 2. pointers: 1 rejects staggered 2-finger swipe (maxPointers === 2)
        events.length = 0;
        hammer.add(new Hammer.Swipe({pointers: 1, threshold: 30, velocity: 0.3}));
        utils.feedInput(hammer, $H.INPUT_START, [f1Start, f2Start], null, {target: el, timeStamp: 2000});
        utils.feedInput(hammer, $H.INPUT_MOVE, [f1End, f2End], null, {target: el, timeStamp: 2030});
        utils.feedInput(hammer, $H.INPUT_END, [f1End, f2End], [f2End], {target: el, timeStamp: 2035});
        utils.feedInput(hammer, $H.INPUT_END, [f1End], null, {target: el, timeStamp: 2040});
        expect(events, 'pointers: 1 rejects 2-finger staggered swipe').toEqual([]);

        // 3. pointers: 2 rejects 1-pointer, emits once on 2-pointer staggered liftoff
        events.length = 0;
        hammer.add(new Hammer.Swipe({pointers: 2, threshold: 10, velocity: 0.3}));
        recognizeSwipe({maxPointers: 1});
        expect(events, '1-pointer swipe rejected when pointers: 2').toEqual([]);

        utils.feedInput(hammer, $H.INPUT_START, [f1Start, f2Start], null, {target: el, timeStamp: 3000});
        utils.feedInput(hammer, $H.INPUT_MOVE, [f1End, f2End], null, {target: el, timeStamp: 3030});
        utils.feedInput(hammer, $H.INPUT_END, [f1End, f2End], [f2End], {target: el, timeStamp: 3035});
        utils.feedInput(hammer, $H.INPUT_END, [f1End], null, {target: el, timeStamp: 3040});
        expect(events, 'pointers: 2 staggered liftoff emits once').toEqual(['swiperight', 'swipe']);
    });
});
