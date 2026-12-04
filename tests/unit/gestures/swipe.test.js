import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, hammer, swipeCount;

function recognizeSwipe(overrides) {
    var pointer = {clientX: 120, clientY: 50};
    hammer.recognize($H.assign({
        pointers: [pointer],
        changedPointers: [pointer],
        eventType: Hammer.INPUT_END,
        isFinal: true,
        maxPointers: 1,
        distance: 50,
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

    it('swipe can be recognized in all four directions', function() {
        hammer.add(new Hammer.Swipe({direction: Hammer.DIRECTION_ALL, threshold: 10, velocity: 0.3}));
        var swipeEvents = utils.recordEvents(hammer, 'swipeup swipedown swipeleft swiperight');

        [Hammer.DIRECTION_UP, Hammer.DIRECTION_DOWN, Hammer.DIRECTION_LEFT, Hammer.DIRECTION_RIGHT].forEach(function(dir) {
            var vx = (dir === Hammer.DIRECTION_LEFT) ? -1.0 : (dir === Hammer.DIRECTION_RIGHT) ? 1.0 : 0;
            var vy = (dir === Hammer.DIRECTION_UP) ? -1.0 : (dir === Hammer.DIRECTION_DOWN) ? 1.0 : 0;
            var v = vx || vy;
            recognizeSwipe({
                distance: 40,
                velocity: v, velocityX: vx, velocityY: vy,
                overallVelocity: v, overallVelocityX: vx, overallVelocityY: vy,
                offsetDirection: dir
            });
        });
        expect(swipeEvents, 'Swipe emits all 4 directional events').toEqual(['swipeup', 'swipedown', 'swipeleft', 'swiperight']);
    });

    it('checks axis-specific weighted velocity, triggers on late flick, and rejects drag-then-pause', function() {
        hammer.add(new Hammer.Swipe({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10, velocity: 0.3}));
        hammer.on('swipe', function() {
            swipeCount++;
        });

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
    });

    it('rejects reverse flicks and cross-axis velocity while accepting curved/diagonal swipes in offsetDirection', function() {
        hammer.add(new Hammer.Swipe({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10, velocity: 0.3}));
        var events = utils.recordEvents(hammer, 'swipeleft swiperight swipeup swipedown');

        // Reverse flick opposing offsetDirection rejected; matching flick accepted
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

        // Diagonal swipe under DIRECTION_ALL accepted when velocityX > threshold, rejected when only cross-axis velocityY is high
        events.length = 0;
        hammer.add(new Hammer.Swipe({direction: Hammer.DIRECTION_ALL, threshold: 10, velocity: 0.3}));
        recognizeSwipe(curved);
        expect(events, 'diagonal swipe under DIRECTION_ALL emits swiperight when velocityX exceeds threshold').toEqual(['swiperight']);

        events.length = 0;
        recognizeSwipe($H.assign({}, curved, {velocity: 0.90, velocityX: 0.10, velocityY: 0.90}));
        expect(events, 'vertical velocity below velocityX threshold does not trigger swiperight under DIRECTION_ALL').toEqual([]);
    });

    it('enforces default threshold 30 and maxVelocity 80 with custom or disabled maxVelocity', function() {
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

        // Default maxVelocity: 80
        swipeCount = 0;
        testVel(Hammer.DIRECTION_RIGHT, 80, 0);
        expect(swipeCount, 'velocity equal to default maxVelocity (80) accepted').toBe(1);
        testVel(Hammer.DIRECTION_RIGHT, 80.1, 0);
        expect(swipeCount, 'velocity above default maxVelocity (80.1) rejected').toBe(1);
        testVel(Hammer.DIRECTION_LEFT, -85, 0);
        expect(swipeCount, 'leftward velocity peak (-85) exceeding maxVelocity rejected').toBe(1);
        testVel(Hammer.DIRECTION_RIGHT, Infinity, 0);
        expect(swipeCount, 'Infinite velocity peak rejected').toBe(1);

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

    it('enforces pointers: 0/2 and staggered multi-finger liftoff', function() {
        // 1. pointers: 0 accepts 1-pointer, 2-pointer, and staggered 2-finger liftoff (emits once)
        hammer.add(new Hammer.Swipe({pointers: 0, threshold: 30, velocity: 0.3}));
        var events = utils.recordEvents(hammer, 'swipe swiperight');

        recognizeSwipe({maxPointers: 1});
        expect(events, 'pointers: 0 recognizes 1-pointer swipe').toEqual(['swiperight', 'swipe']);

        events.length = 0;
        recognizeSwipe({pointers: [{clientX: 120, clientY: 50}, {clientX: 130, clientY: 60}], maxPointers: 2});
        expect(events, 'pointers: 0 recognizes 2-pointer swipe').toEqual(['swiperight', 'swipe']);

        events.length = 0;
        var f1Start = {clientX: 10, clientY: 50}, f2Start = {clientX: 10, clientY: 90};
        var f1End = {clientX: 110, clientY: 50}, f2End = {clientX: 110, clientY: 90};
        utils.feedInput(hammer, $H.INPUT_START, [f1Start, f2Start], null, {target: el, timeStamp: 1000});
        utils.feedInput(hammer, $H.INPUT_MOVE, [f1End, f2End], null, {target: el, timeStamp: 1030});
        utils.feedInput(hammer, $H.INPUT_END, [f1End, f2End], [f2End], {target: el, timeStamp: 1035});
        utils.feedInput(hammer, $H.INPUT_END, [f1End], null, {target: el, timeStamp: 1040});
        expect(events, 'staggered 2-finger liftoff emits swipe once on final liftoff').toEqual(['swiperight', 'swipe']);

        // 2. pointers: 2 rejects 1-pointer and accepts 2-pointer
        events.length = 0;
        hammer.add(new Hammer.Swipe({pointers: 2, threshold: 10, velocity: 0.3}));
        recognizeSwipe({maxPointers: 1});
        expect(events.length, '1-pointer swipe rejected when pointers: 2').toBe(0);

        recognizeSwipe({pointers: [{clientX: 120, clientY: 50}, {clientX: 130, clientY: 60}], maxPointers: 2});
        expect(events, '2-pointer swipe emits both swiperight and swipe').toEqual(['swiperight', 'swipe']);
    });
});
