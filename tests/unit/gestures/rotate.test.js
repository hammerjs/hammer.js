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

    it('RotateRecognizer enforces threshold and emits start, move, end, and cancel', function() {
        manager = new Hammer.Manager(el, {recognizers: []});
        var rotate = manager.add(new Hammer.Rotate({enable: true, threshold: 5}));
        var events = utils.recordEvents(manager, 'rotatestart rotatemove rotateend rotatecancel');
        var srcEv = utils.createSrcEvent();

        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 2, srcEvent: srcEv});
        expect(events.length, 'Rotate does not trigger below threshold').toBe(0);

        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 15, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 25, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_END, pointers: [{}, {}], changedPointers: [{}, {}], rotation: 25, srcEvent: srcEv});
        expect(events, 'Rotate emits start, move, end above threshold').toEqual(['rotatestart', 'rotatemove', 'rotateend']);

        events.length = 0;
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 15, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_CANCEL, pointers: [{}, {}], rotation: 15, srcEvent: srcEv});
        expect(events, 'Rotate emits rotatecancel on INPUT_CANCEL').toEqual(['rotatestart', 'rotatecancel']);

        events.length = 0;
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 15, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}], rotation: 15, srcEvent: srcEv});
        expect(events, 'Rotate cancels when pointer count drops below 2').toEqual(['rotatestart', 'rotatecancel']);
    });

    it('multi-touch rotation computes angles, unwraps across +-180deg, and preserves rotation across overlapping pointers', function() {
        manager = new Hammer.Manager(el, {recognizers: []});
        var t = 10;
        function feedPair(type, pair) {
            t += 10;
            var inp = {
                eventType: type,
                pointers: pair,
                changedPointers: pair,
                pointerType: 'touch',
                srcEvent: {target: el, timeStamp: t}
            };
            $H.computeInputData(manager, inp);
            manager.session._prevInput = inp;
            return Math.round(inp.rotation);
        }
        function measureRotation(startPair, endPair) {
            manager.session = {};
            feedPair($H.INPUT_START, startPair);
            return feedPair($H.INPUT_MOVE, endPair);
        }

        var startDiag = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 100, clientY: 100}];
        var startVert = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 0, clientY: -100}];
        var endCW = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 100, clientY: -100}];
        var endCCW = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: -100, clientY: -100}];
        var overlapping = [{pointerId: 1, clientX: 50, clientY: 50}, {pointerId: 2, clientX: 50, clientY: 50}];
        var vertical = [{pointerId: 1, clientX: 50, clientY: 0}, {pointerId: 2, clientX: 50, clientY: 100}];

        expect(measureRotation(startDiag, startDiag), 'stationary diagonal pointers have 0 rotation').toBe(0);
        expect(measureRotation(startVert, endCW), 'clockwise 45-degree rotation returns 45').toBe(45);
        expect(measureRotation(startVert, endCCW), 'counter-clockwise 45-degree rotation returns -45').toBe(-45);
        expect(measureRotation(overlapping, vertical), 'returns 0 when start pointers overlap').toBe(0);
        expect(measureRotation(vertical, overlapping), 'returns 0 when end pointers overlap').toBe(0);

        // Horizontal start puts getAngle(p1, p0) right on +180deg; rotating 10deg CW crosses to -170deg
        var startHoriz = [{pointerId: 1, clientX: 0, clientY: 0}, {pointerId: 2, clientX: 100, clientY: 0}];
        var cwSmall = [{pointerId: 1, clientX: 100 - 100 * Math.cos(10 * Math.PI / 180), clientY: -100 * Math.sin(10 * Math.PI / 180)}, {pointerId: 2, clientX: 100, clientY: 0}];
        var ccwSmall = [{pointerId: 1, clientX: 100 - 100 * Math.cos(10 * Math.PI / 180), clientY: 100 * Math.sin(10 * Math.PI / 180)}, {pointerId: 2, clientX: 100, clientY: 0}];
        expect(measureRotation(startHoriz, cwSmall), 'small CW turn across +180deg returns +10 instead of -350').toBe(10);
        expect(measureRotation(startHoriz, ccwSmall), 'small CCW turn across +180deg returns -10').toBe(-10);

        manager.session = {};

        // Continuous CW unwrap past +180deg and +360deg
        expect(feedPair($H.INPUT_START, pairAtDeg(0)), 'initial rotation is 0').toBe(0);
        feedPair($H.INPUT_MOVE, pairAtDeg(90));
        feedPair($H.INPUT_MOVE, pairAtDeg(170));
        expect(feedPair($H.INPUT_MOVE, pairAtDeg(190)), 'crossing +180deg continues smoothly to +190').toBe(190);
        feedPair($H.INPUT_MOVE, pairAtDeg(280));
        expect(feedPair($H.INPUT_MOVE, pairAtDeg(370)), 'full CW revolution continues smoothly to +370').toBe(370);

        // Fresh CCW session crossing -180deg and -360deg
        manager.session = {};
        expect(feedPair($H.INPUT_START, pairAtDeg(0)), 'CCW initial rotation is 0').toBe(0);
        feedPair($H.INPUT_MOVE, pairAtDeg(-90));
        feedPair($H.INPUT_MOVE, pairAtDeg(-170));
        expect(feedPair($H.INPUT_MOVE, pairAtDeg(-190)), 'crossing -180deg continues smoothly to -190').toBe(-190);
        feedPair($H.INPUT_MOVE, pairAtDeg(-280));
        expect(feedPair($H.INPUT_MOVE, pairAtDeg(-370)), 'full CCW revolution continues smoothly to -370').toBe(-370);

        // Momentary pointer overlap at +140deg preserves rotation and continues smoothly to +150deg
        manager.session = {};
        feedPair($H.INPUT_START, pairAtDeg(0));
        expect(feedPair($H.INPUT_MOVE, pairAtDeg(140)), 'rotates to +140deg').toBe(140);
        expect(feedPair($H.INPUT_MOVE, [{pointerId: 1, clientX: 50, clientY: 50}, {pointerId: 2, clientX: 50, clientY: 50}]), 'momentary pointer overlap preserves +140deg').toBe(140);
        expect(feedPair($H.INPUT_MOVE, pairAtDeg(150)), 'separating after overlap continues smoothly to +150deg without +-360deg slip').toBe(150);
    });
});
