import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, manager;

function pairAtDeg(deg) {
    var rad = deg * Math.PI / 180;
    return [
        {pointerId: 1, clientX: 50 + 50 * Math.cos(rad), clientY: 50 + 50 * Math.sin(rad)},
        {pointerId: 2, clientX: 50 - 50 * Math.cos(rad), clientY: 50 - 50 * Math.sin(rad)}
    ];
}

describe('Rotate Gesture', function() {
    beforeEach(function() {
        el = utils.createHitArea();
    });

    afterEach(function() {
        if (manager) {
            manager.destroy();
            manager = null;
        }
    });

    it('enforces CW/CCW threshold boundaries, emits payloads, reverses across 0deg, and cancels on INPUT_CANCEL or 3rd finger', function() {
        manager = new Hammer.Manager(el, {recognizers: []});
        manager.add(new Hammer.Rotate({enable: true, threshold: 5}));
        var events = [];
        manager.on('rotate rotatestart rotatemove rotateend rotatecancel', function(ev) {
            events.push({
                type: ev.type,
                rotation: Math.round(ev.rotation),
                cx: Math.round(ev.center.x),
                cy: Math.round(ev.center.y),
                isFinal: ev.isFinal
            });
        });

        // Below and exact CW/CCW threshold boundary (abs(rotation) <= 5) are rejected
        utils.feedInput(manager, $H.INPUT_START, pairAtDeg(0), null, {target: el, timeStamp: 10});
        utils.feedInput(manager, $H.INPUT_MOVE, pairAtDeg(2), null, {target: el, timeStamp: 20});
        utils.feedInput(manager, $H.INPUT_MOVE, pairAtDeg(5), null, {target: el, timeStamp: 25});
        utils.feedInput(manager, $H.INPUT_MOVE, pairAtDeg(-5), null, {target: el, timeStamp: 30});
        expect(events, 'Rotate does not trigger at or below +-5deg threshold').toEqual([]);

        // CW start -> further CW -> reverse CCW across 0deg -> end
        utils.feedInput(manager, $H.INPUT_MOVE, pairAtDeg(15), null, {target: el, timeStamp: 40});
        utils.feedInput(manager, $H.INPUT_MOVE, pairAtDeg(25), null, {target: el, timeStamp: 50});
        utils.feedInput(manager, $H.INPUT_MOVE, pairAtDeg(-15), null, {target: el, timeStamp: 60});
        utils.feedInput(manager, $H.INPUT_END, pairAtDeg(-15), null, {target: el, timeStamp: 70});
        expect(events.map(function(e) { return e.type; }), 'Rotate emits start, move, move, end with base rotate events').toEqual([
            'rotatestart', 'rotate',
            'rotatemove', 'rotate',
            'rotatemove', 'rotate',
            'rotate', 'rotateend'
        ]);
        expect(events[0], 'rotatestart carries +15deg and center (50, 50)').toEqual({type: 'rotatestart', rotation: 15, cx: 50, cy: 50, isFinal: false});
        expect(events[4].rotation, 'reversing across 0deg reports -15deg').toBe(-15);
        expect(events[events.length - 1], 'rotateend carries final -15deg and isFinal: true').toEqual({type: 'rotateend', rotation: -15, cx: 50, cy: 50, isFinal: true});

        // CCW threshold start + INPUT_CANCEL
        events.length = 0;
        utils.feedInput(manager, $H.INPUT_START, pairAtDeg(0), null, {target: el, timeStamp: 100});
        utils.feedInput(manager, $H.INPUT_MOVE, pairAtDeg(-20), null, {target: el, timeStamp: 110});
        utils.feedInput(manager, $H.INPUT_CANCEL, pairAtDeg(-20), null, {target: el, timeStamp: 120});
        expect(events.map(function(e) { return e.type; }), 'Rotate starts CCW and cancels on INPUT_CANCEL').toEqual([
            'rotatestart', 'rotate', 'rotate', 'rotatecancel'
        ]);
        expect(events[0].rotation).toBe(-20);

        // 3rd finger cancels strict pointers: 2 Rotate
        events.length = 0;
        var p15 = pairAtDeg(15);
        var p3 = {pointerId: 3, clientX: 50, clientY: 120};
        utils.feedInput(manager, $H.INPUT_START, pairAtDeg(0), null, {target: el, timeStamp: 200});
        utils.feedInput(manager, $H.INPUT_MOVE, p15, null, {target: el, timeStamp: 210});
        utils.feedInput(manager, $H.INPUT_START, p15.concat([p3]), [p3], {target: el, timeStamp: 220});
        utils.feedInput(manager, $H.INPUT_END, p15.concat([p3]), null, {target: el, timeStamp: 230});
        expect(events.map(function(e) { return e.type; }), '3rd finger cancels strict 2-finger Rotate').toEqual([
            'rotatestart', 'rotate', 'rotate', 'rotatecancel'
        ]);

        // Dropped touch leaving 1-pointer move cancels Rotate with neutral rotation 0
        events.length = 0;
        utils.feedInput(manager, $H.INPUT_START, pairAtDeg(0), null, {target: el, timeStamp: 300});
        utils.feedInput(manager, $H.INPUT_MOVE, p15, null, {target: el, timeStamp: 310});
        utils.feedInput(manager, $H.INPUT_MOVE, [p15[0]], [p15[0]], {target: el, timeStamp: 320});
        utils.feedInput(manager, $H.INPUT_END, [p15[0]], [p15[0]], {target: el, timeStamp: 330});
        expect(events.map(function(e) { return e.type; }), 'dropped-touch 1-pointer move emits rotatecancel').toEqual([
            'rotatestart', 'rotate', 'rotate', 'rotatecancel'
        ]);
        expect(events[events.length - 1].rotation, '1-pointer cancel frame resets rotation to 0').toBe(0);
    });

    it('unwraps continuous RotateRecognizer events across +-180deg/+-360deg and preserves rotation across pointer overlap', function() {
        manager = new Hammer.Manager(el, {recognizers: [[Hammer.Rotate, {enable: true, threshold: 5}]]});
        var t = 10;
        var lastRotation = null;
        var emitted = [];
        manager.on('hammer.input', function(ev) {
            lastRotation = Math.round(ev.rotation);
        });
        manager.on('rotatestart rotatemove rotateend', function(ev) {
            emitted.push({type: ev.type, deg: Math.round(ev.rotation)});
        });
        function step(type, pair) {
            t += 10;
            utils.feedInput(manager, type, pair, null, {target: el, timeStamp: t});
            return lastRotation;
        }
        function measurePair(startPair, endPair) {
            step($H.INPUT_START, startPair);
            var rot = step($H.INPUT_MOVE, endPair);
            step($H.INPUT_END, endPair);
            return rot;
        }

        var startDiag = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 100, clientY: 100}];
        var startVert = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 0, clientY: -100}];
        var endCW = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 100, clientY: -100}];
        var endCCW = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: -100, clientY: -100}];
        var overlapping = [{pointerId: 1, clientX: 50, clientY: 50}, {pointerId: 2, clientX: 50, clientY: 50}];
        var vertical = [{pointerId: 1, clientX: 50, clientY: 0}, {pointerId: 2, clientX: 50, clientY: 100}];

        expect(measurePair(startDiag, startDiag), 'stationary diagonal pointers have 0 rotation').toBe(0);
        expect(measurePair(startVert, endCW), 'clockwise 45-degree rotation returns 45').toBe(45);
        expect(measurePair(startVert, endCCW), 'counter-clockwise 45-degree rotation returns -45').toBe(-45);
        expect(measurePair(overlapping, vertical), 'returns 0 when start pointers overlap').toBe(0);
        expect(measurePair(vertical, overlapping), 'returns 0 when end pointers overlap').toBe(0);

        // Horizontal start sits on +180deg; small CW/CCW turns stay +-10deg instead of +-350deg
        var startHoriz = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 100, clientY: 0}];
        var cwSmall = [{pointerId: 1, clientX: 100 - 100 * Math.cos(10 * Math.PI / 180), clientY: -100 * Math.sin(10 * Math.PI / 180)}, {pointerId: 2, clientX: 100, clientY: 0}];
        var ccwSmall = [{pointerId: 1, clientX: 100 - 100 * Math.cos(10 * Math.PI / 180), clientY: 100 * Math.sin(10 * Math.PI / 180)}, {pointerId: 2, clientX: 100, clientY: 0}];
        expect(measurePair(startHoriz, cwSmall), 'small CW turn across +180deg returns +10').toBe(10);
        expect(measurePair(startHoriz, ccwSmall), 'small CCW turn across +180deg returns -10').toBe(-10);

        // Continuous CW unwrap past +180deg and +360deg through RotateRecognizer events
        emitted.length = 0;
        expect(step($H.INPUT_START, pairAtDeg(0))).toBe(0);
        step($H.INPUT_MOVE, pairAtDeg(90));
        step($H.INPUT_MOVE, pairAtDeg(170));
        step($H.INPUT_MOVE, pairAtDeg(190));
        step($H.INPUT_MOVE, pairAtDeg(280));
        step($H.INPUT_MOVE, pairAtDeg(370));
        step($H.INPUT_END, pairAtDeg(370));
        expect(emitted.map(function(e) { return e.deg; }), 'emitted CW rotations unwrap smoothly past +360deg').toEqual([90, 170, 190, 280, 370, 370]);

        // Continuous CCW unwrap past -180deg and -360deg
        emitted.length = 0;
        step($H.INPUT_START, pairAtDeg(0));
        step($H.INPUT_MOVE, pairAtDeg(-90));
        step($H.INPUT_MOVE, pairAtDeg(-170));
        step($H.INPUT_MOVE, pairAtDeg(-190));
        step($H.INPUT_MOVE, pairAtDeg(-280));
        step($H.INPUT_MOVE, pairAtDeg(-370));
        step($H.INPUT_END, pairAtDeg(-370));
        expect(emitted.map(function(e) { return e.deg; }), 'emitted CCW rotations unwrap smoothly past -360deg').toEqual([-90, -170, -190, -280, -370, -370]);

        // Momentary pointer overlap at +140deg preserves rotation and continues smoothly to +150deg
        emitted.length = 0;
        step($H.INPUT_START, pairAtDeg(0));
        step($H.INPUT_MOVE, pairAtDeg(140));
        step($H.INPUT_MOVE, overlapping);
        step($H.INPUT_MOVE, pairAtDeg(150));
        step($H.INPUT_END, pairAtDeg(150));
        expect(emitted.map(function(e) { return e.deg; }), 'momentary overlap at +140deg avoids +-360deg slip').toEqual([140, 140, 150, 150]);
    });

    it('Rotate with pointers: 0 enforces minimum 2 pointers and rebases rotation across 3->2 primary-finger liftoff', function() {
        manager = new Hammer.Manager(el, {recognizers: [[Hammer.Rotate, {enable: true, pointers: 0, threshold: 5}]]});
        var events = [];
        manager.on('rotatestart rotatemove rotateend rotatecancel', function(ev) {
            events.push({type: ev.type, deg: Math.round(ev.rotation)});
        });

        var p1 = {pointerId: 1, clientX: 0, clientY: 0};
        var p2 = {pointerId: 2, clientX: 100, clientY: 0};
        var p3 = {pointerId: 3, clientX: 100, clientY: 100};

        // 1-pointer drag must not trigger Rotate({pointers: 0})
        utils.feedInput(manager, $H.INPUT_START, [p1], null, {target: el, timeStamp: 10});
        utils.feedInput(manager, $H.INPUT_MOVE, [{pointerId: 1, clientX: 40, clientY: 40}], null, {target: el, timeStamp: 20});
        utils.feedInput(manager, $H.INPUT_END, [{pointerId: 1, clientX: 40, clientY: 40}], null, {target: el, timeStamp: 30});
        expect(events, '1-pointer input does not trigger Rotate({pointers: 0})').toEqual([]);

        // 3-finger rotate: rotate p1..p2 by +90deg CW -> lift p1 -> rotate remaining p2..p3 by +90deg CW -> cumulative +180deg
        var p2At90 = {pointerId: 2, clientX: 0, clientY: 100};
        var p3At90 = {pointerId: 3, clientX: 100, clientY: 100};
        var p3At180 = {pointerId: 3, clientX: 0, clientY: 200};
        utils.feedInput(manager, $H.INPUT_START, [p1, p2, p3], [p1, p2, p3], {target: el, timeStamp: 40});
        utils.feedInput(manager, $H.INPUT_MOVE, [p1, p2At90, p3At90], null, {target: el, timeStamp: 50});
        utils.feedInput(manager, $H.INPUT_END, [p1, p2At90, p3At90], [p1], {target: el, timeStamp: 60});
        // First 2-pointer move after liftoff rebases baseline pair (p2..p3) without jump
        utils.feedInput(manager, $H.INPUT_MOVE, [p2At90, p3At90], [p3At90], {target: el, timeStamp: 65});
        utils.feedInput(manager, $H.INPUT_MOVE, [p2At90, p3At180], [p3At180], {target: el, timeStamp: 70});
        utils.feedInput(manager, $H.INPUT_END, [p2At90, p3At180], [p3At180], {target: el, timeStamp: 80});
        utils.feedInput(manager, $H.INPUT_END, [p2At90], [p2At90], {target: el, timeStamp: 90});

        expect(events, '3->2 primary liftoff rebases cleanly at +90deg and rotates smoothly to +180deg').toEqual([
            {type: 'rotatestart', deg: 90},
            {type: 'rotatemove', deg: 90},
            {type: 'rotatemove', deg: 90},
            {type: 'rotatemove', deg: 180},
            {type: 'rotateend', deg: 180}
        ]);
    });
});
