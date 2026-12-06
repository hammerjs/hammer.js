import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { utils } from '../helpers/utils.js';

var el, manager;

function feed(mgr, type, pointers, changed, t) {
    var inp = {
        eventType: type,
        pointers: pointers,
        changedPointers: changed || pointers,
        pointerType: 'touch',
        srcEvent: {target: el, timeStamp: t}
    };
    $H.computeInputData(mgr, inp);
    mgr.session.prevInput = inp;
    return inp;
}

describe('Input Data & Session', function() {
    beforeEach(function() {
            el = utils.createHitArea();
        });

    afterEach(function() {
            if (manager) {
                manager.destroy();
                manager = null;
            }
        });

    it('computeInputData resolves Shadow DOM targets via composedPath and skips it for Light DOM', function() {
        var parent = document.createElement('div');
        var child = document.createElement('span');
        parent.appendChild(child);
        var composedCalls = 0;
        var lightInput = {
            eventType: Hammer.INPUT_MOVE,
            pointers: [{clientX: 10, clientY: 10}],
            changedPointers: [{clientX: 10, clientY: 10}],
            srcEvent: {
                target: child,
                composedPath: function() {
                    composedCalls++;
                    return [child, parent];
                }
            }
        };
        $H.computeInputData({element: parent, session: {}}, lightInput);
        expect(composedCalls, 'composedPath() is not called for regular Light DOM targets').toBe(0);
        expect(lightInput.target, 'light DOM target still resolves accurately').toBe(child);

        if (Element.prototype.attachShadow) {
            var outer = document.createElement('div');
            var host = document.createElement('div');
            outer.appendChild(host);
            var shadow = host.attachShadow({mode: 'open'});
            var shadowContainer = document.createElement('div');
            var shadowLeaf = document.createElement('button');
            shadowContainer.appendChild(shadowLeaf);
            shadow.appendChild(shadowContainer);

            var makeShadowInput = function(target, path) {
                return {
                    eventType: Hammer.INPUT_MOVE,
                    pointers: [{clientX: 10, clientY: 10}],
                    changedPointers: [{clientX: 10, clientY: 10}],
                    srcEvent: {
                        target: target,
                        composedPath: function() {
                            return path;
                        }
                    }
                };
            };

            var fullPath = [shadowLeaf, shadowContainer, shadow, host, outer];
            var inputInside = makeShadowInput(host, fullPath);
            $H.computeInputData({element: shadowContainer, session: {}}, inputInside);
            expect(inputInside.target, 'uses composedPath()[0] for manager inside ShadowRoot').toBe(shadowLeaf);

            var inputHost = makeShadowInput(host, fullPath);
            $H.computeInputData({element: host, session: {}}, inputHost);
            expect(inputHost.target, 'resolves inner target for manager on shadow host').toBe(shadowLeaf);

            var inputEmptyPath = makeShadowInput(host, []);
            $H.computeInputData({element: host, session: {}}, inputEmptyPath);
            expect(inputEmptyPath.target, 'empty composedPath() falls back to srcEvent.target (host)').toBe(host);
        }
    });

    it('computeInputData guards zero deltaTime and computes overallVelocity, 4-quadrant angles, and monotonic maxPointers', function() {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        try {
            var mgr = {element: el, session: {}};
            feed(mgr, $H.INPUT_START, [{pointerId: 1, clientX: 10, clientY: 50}], null, 1000);
            var moveInput = feed(mgr, $H.INPUT_MOVE, [{pointerId: 1, clientX: 60, clientY: 20}], null, 1000);

            expect(moveInput.deltaTime, 'same-ms move has deltaTime === 0').toBe(0);
            expect(moveInput.overallVelocityX, 'overallVelocityX is 0 instead of Infinity when deltaTime is 0').toBe(0);
            expect(moveInput.overallVelocityY, 'overallVelocityY is 0 instead of -Infinity when deltaTime is 0').toBe(0);
            expect(moveInput.overallVelocity, 'overallVelocity is 0 instead of +-Infinity when deltaTime is 0').toBe(0);

            // Non-zero deltaTime overallVelocity (negative dominant Y axis) & maxPointers monotonicity
            vi.advanceTimersByTime(50);
            var p1 = {pointerId: 1, clientX: 30, clientY: -50};
            var p2 = {pointerId: 2, clientX: 30, clientY: -50};
            var p3 = {pointerId: 3, clientX: 30, clientY: -50};
            var later = feed(mgr, $H.INPUT_MOVE, [p1], [p1], 1050);
            expect(later.overallVelocityX).toBeCloseTo(0.4, 6);
            expect(later.overallVelocityY).toBeCloseTo(-2.0, 6);
            expect(later.overallVelocity, 'dominant axis preserves negative sign').toBeCloseTo(-2.0, 6);
            expect(later.offsetDirection).toBe(Hammer.DIRECTION_UP);

            var three = feed(mgr, $H.INPUT_START, [p1, p2, p3], [p2, p3], 1060);
            expect(three.maxPointers).toBe(3);
            var backOne = feed(mgr, $H.INPUT_MOVE, [p1], [p1], 1070);
            expect(backOne.maxPointers, 'maxPointers stays monotonic within session').toBe(3);

            // 4-quadrant angles & origin (0, 0)
            var cases = [[10, 0, 0], [0, 10, 90], [-10, 0, 180], [0, -10, -90], [0, 0, 0]];
            cases.forEach(function(c) {
                var m = {element: el, session: {}};
                feed(m, $H.INPUT_START, [{pointerId: 1, clientX: 0, clientY: 0}], null, 10);
                var mv = feed(m, $H.INPUT_MOVE, [{pointerId: 1, clientX: c[0], clientY: c[1]}], null, 20);
                expect(mv.angle).toBeCloseTo(c[2], 6);
            });
        } finally {
            vi.useRealTimers();
        }
    });

    it('computeDeltaXY rebases smoothly after partial INPUT_CANCEL and handles missing offsetDelta', function() {
        var session = {};
        function stepDelta(type, x, y) {
            var inp = {eventType: type, center: {x: x, y: y}};
            $H.computeDeltaXY(session, inp);
            session.prevInput = inp;
            return inp;
        }

        stepDelta($H.INPUT_START, 50, 10);
        expect(stepDelta($H.INPUT_MOVE, 70, 10).deltaX, 'initial two-finger move tracks +20px').toBe(20);

        // One of two pointers is cancelled (e.g. palm rejection), remaining finger reports (25, 10)
        stepDelta($H.INPUT_CANCEL, 70, 10);
        expect(stepDelta($H.INPUT_MOVE, 25, 10).deltaX, 'deltaX stays continuous immediately after partial INPUT_CANCEL').toBe(20);
        expect(stepDelta($H.INPUT_MOVE, 30, 10).deltaX, 'subsequent move accumulates from rebased offset').toBe(25);

        // Mid-stream move with empty session does not produce NaN
        var midStream = {eventType: $H.INPUT_MOVE, center: {x: 40, y: 15}};
        $H.computeDeltaXY({}, midStream);
        expect(midStream.deltaX, 'missing offsetDelta initializes cleanly instead of NaN').toBe(0);
        expect(midStream.deltaY, 'missing offsetDelta deltaY initializes cleanly').toBe(0);
    });

    it('session.firstMultiple clears on lift-and-retouch, rebases on 3->2 liftoff and lower-ID insertion, and keeps distance continuous', function() {
        manager = new Hammer.Manager(el, {recognizers: []});

        // 1. Lift-and-retouch without 1-finger move clears stale firstMultiple
        var f1 = {clientX: 0, clientY: 0};
        var f2Start = {clientX: 100, clientY: 0};
        var f2Moved = {clientX: 0, clientY: 200};
        var f3 = {clientX: 0, clientY: 200};
        feed(manager, $H.INPUT_START, [f1], [f1], 10);
        feed(manager, $H.INPUT_START, [f1, f2Start], [f2Start], 20);
        feed(manager, $H.INPUT_MOVE, [f1, f2Moved], [f2Moved], 30);

        var liftOut = feed(manager, $H.INPUT_END, [f1, f2Moved], [f2Moved], 40);
        expect(liftOut.scale, 'lifting second finger preserves final scale on INPUT_END').toBe(2);
        expect(Math.round(liftOut.rotation), 'lifting second finger preserves final rotation on INPUT_END').toBe(90);

        var retouchOut = feed(manager, $H.INPUT_START, [f1, f3], [f3], 50);
        expect(retouchOut.scale, 'new finger pair starts with scale 1 instead of stale 2').toBe(1);
        expect(retouchOut.rotation, 'new finger pair starts with rotation 0 instead of stale 90').toBe(0);

        // 2. 3 fingers down, lift pointer 0 with 0px movement -> scale stays 1 and rotation stays 0
        manager.session = {};
        var p1 = {pointerId: 1, clientX: 0, clientY: 0};
        var p2 = {pointerId: 2, clientX: 100, clientY: 0};
        var p3 = {pointerId: 3, clientX: 0, clientY: 200};
        feed(manager, $H.INPUT_START, [p1, p2, p3], [p1, p2, p3], 10);
        feed(manager, $H.INPUT_END, [p1, p2, p3], [p1], 20);
        var afterLift = feed(manager, $H.INPUT_MOVE, [p2, p3], [p2], 30);
        expect(Math.abs(afterLift.scale - 1) < 1e-6, '3->2 liftoff of pointer 0 with 0px movement keeps scale === 1 (not 2.24)').toBeTruthy();
        expect(Math.abs(afterLift.rotation) < 1e-6, '3->2 liftoff of pointer 0 with 0px movement keeps rotation === 0 (not 116deg)').toBeTruthy();

        // 3. Lower-ID insertion while zoomed to scale=2 keeps scale smooth without jumping
        manager.session = {};
        var a = {pointerId: 2, clientX: 0, clientY: 0};
        var b1 = {pointerId: 3, clientX: 50, clientY: 0};
        var b2 = {pointerId: 3, clientX: 100, clientY: 0};
        var low = {pointerId: 1, clientX: 0, clientY: 200};
        feed(manager, $H.INPUT_START, [a, b1], [a, b1], 10);
        var zoomed = feed(manager, $H.INPUT_MOVE, [a, b2], [b2], 20);
        expect(Math.abs(zoomed.scale - 2) < 1e-6, 'initial zoom reaches scale 2').toBeTruthy();
        var inserted = feed(manager, $H.INPUT_START, [low, a, b2], [low], 30);
        expect(Math.abs(inserted.scale - 2) < 1e-6, 'inserting lower-ID pointer preserves current scale (2) without jumping').toBeTruthy();
        expect(Math.abs(inserted.rotation) < 1e-6, 'inserting lower-ID pointer preserves current rotation (0) without jumping').toBeTruthy();

        // 4. 3->2 liftoff of 3rd pointer keeps distance continuous with rebased deltaX/deltaY
        manager.session = {};
        feed(manager, $H.INPUT_START, [p1, p2, p3], [p1, p2, p3], 10);
        feed(manager, $H.INPUT_END, [p1, p2, p3], [p3], 20);
        var afterLift3 = feed(manager, $H.INPUT_MOVE, [p1, p2], [p1], 30);
        expect(afterLift3.distance, '3->2 liftoff of 3rd finger with 0px movement keeps distance === 0').toBe(0);
    });

    it('session.prevInput stays coherent across final events and throwing hammer.input listeners', function() {
        manager = new Hammer.Manager(el, {recognizers: []});

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        expect(manager.session.prevInput !== null, 'session.prevInput is populated during an active gesture').toBeTruthy();
        utils.dispatchTouchEvent(el, 'end', 10, 10);
        expect(manager.session.prevInput, 'session.prevInput is cleared to null after final INPUT_END').toBe(null);

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'cancel', 10, 10);
        expect(manager.session.prevInput, 'session.prevInput is cleared to null after final INPUT_CANCEL').toBe(null);

        // Throwing inside hammer.input on 2-finger start still populates session.prevInput for subsequent moves
        var shouldThrow = true;
        manager.on('hammer.input', function() {
            if (shouldThrow) {
                shouldThrow = false;
                throw new Error('input listener error');
            }
        });
        var f1 = {pointerId: 1, clientX: 0, clientY: 0};
        var f2 = {pointerId: 2, clientX: 100, clientY: 0};
        try {
            utils.feedInput(manager, $H.INPUT_START, [f1, f2], [f1, f2], {target: el, timeStamp: 10});
        } catch (err) {}
        expect(manager.session.prevInput !== null, 'session.prevInput updated even when hammer.input listener throws').toBeTruthy();
        utils.feedInput(manager, $H.INPUT_MOVE, [f1, {pointerId: 2, clientX: 0, clientY: 100}], null, {target: el, timeStamp: 20});
        expect(Math.round(manager.session.prevInput.rotation), 'subsequent 2-finger move computes rotation cleanly without throwing').toBe(90);
    });

    it('distance and angle remain coherent with rebased deltaX/deltaY after 2->1 liftoff', function() {
        manager = new Hammer.Manager(el, {recognizers: []});

        var f1 = {identifier: 1, clientX: 10, clientY: 50};
        var f2 = {identifier: 2, clientX: 200, clientY: 50};
        feed(manager, $H.INPUT_START, [f1, f2], [f1, f2], 10);
        feed(manager, $H.INPUT_END, [f1, f2], [f1], 20);

        // 0.5px twitch on remaining finger 2 after finger 1 lifts
        var twitch = feed(manager, $H.INPUT_MOVE, [{identifier: 2, clientX: 200.5, clientY: 50}], null, 30);
        expect(twitch.deltaX, 'rebase move immediately after liftoff keeps deltaX continuous').toBe(0);
        expect(twitch.distance, 'rebase move does not jump distance to 95.5px').toBe(0);

        var smallMove = feed(manager, $H.INPUT_MOVE, [{identifier: 2, clientX: 201, clientY: 50}], null, 40);
        expect(Math.abs(smallMove.distance - 0.5) < 1e-6, '0.5px twitch reports distance 0.5 instead of 96px').toBeTruthy();

        // Drag 100px left back toward firstInput.center (105, 50)
        var backMove = feed(manager, $H.INPUT_MOVE, [{identifier: 2, clientX: 100.5, clientY: 50}], null, 50);
        expect(Math.abs(backMove.distance - 100) < 1e-6, 'dragging 100px back toward firstInput.center reports distance 100').toBeTruthy();
        expect(Math.round(backMove.angle), 'angle matches leftward rebased displacement (180deg)').toBe(180);
    });

    it('multi-touch end/cancel preserves center/delta/scale/rotation, re-anchors zero startDist, and preserves non-zero rebase scale', function() {
        manager = new Hammer.Manager(el, {recognizers: []});

        // 1. Multi-touch INPUT_END with lifting finger peel-off preserves center, delta, scale, and rotation
        var a0 = {pointerId: 1, clientX: 100, clientY: 100};
        var b0 = {pointerId: 2, clientX: 200, clientY: 100};
        feed(manager, $H.INPUT_START, [a0, b0], [a0, b0], 10);
        var a1 = {pointerId: 1, clientX: 110, clientY: 100};
        var b1 = {pointerId: 2, clientX: 310, clientY: 100};
        var moved = feed(manager, $H.INPUT_MOVE, [a1, b1], [a1, b1], 20);
        expect(Math.abs(moved.scale - 2) < 1e-6, 'pinch reaches scale 2 before lift').toBeTruthy();
        // Finger 2 peels off +30px vertically on liftoff
        var bPeel = {pointerId: 2, clientX: 280, clientY: 130};
        var ended = feed(manager, $H.INPUT_END, [a1, bPeel], [bPeel], 30);
        expect(ended.center.x, 'multi-touch end preserves previous center.x').toBe(moved.center.x);
        expect(ended.center.y, 'multi-touch end preserves previous center.y').toBe(moved.center.y);
        expect(ended.deltaX, 'multi-touch end preserves previous deltaX').toBe(moved.deltaX);
        expect(ended.deltaY, 'multi-touch end preserves previous deltaY').toBe(moved.deltaY);
        expect(Math.abs(ended.scale - 2) < 1e-6, 'multi-touch end preserves scale without peel-off snap').toBeTruthy();
        expect(Math.abs(ended.rotation) < 1e-6, 'multi-touch end preserves rotation without peel-off snap').toBeTruthy();

        // 2. Overlapping initial pointers (startDist === 0) re-anchor once separated
        manager.session = {};
        var o0 = {pointerId: 1, clientX: 100, clientY: 100};
        var o1 = {pointerId: 2, clientX: 100, clientY: 100};
        feed(manager, $H.INPUT_START, [o0, o1], [o0, o1], 10);
        var sep1 = feed(manager, $H.INPUT_MOVE, [o0, {pointerId: 2, clientX: 150, clientY: 100}], null, 20);
        expect(sep1.scale, 'first separation re-anchors scale at 1').toBe(1);
        var sep2 = feed(manager, $H.INPUT_MOVE, [o0, {pointerId: 2, clientX: 200, clientY: 100}], null, 30);
        expect(Math.abs(sep2.scale - 2) < 1e-6, 'subsequent pinch scales properly after zero-dist re-anchor').toBeTruthy();
        var rot90 = feed(manager, $H.INPUT_MOVE, [o0, {pointerId: 2, clientX: 100, clientY: 200}], null, 40);
        expect(Math.round(rot90.rotation), 'subsequent rotation tracks properly after zero-dist re-anchor').toBe(90);

        // 3. 3->2 rebase after zero-distance collapse preserves non-zero baseScale
        manager.session = {};
        var t1 = {pointerId: 1, clientX: 100, clientY: 100};
        var t2 = {pointerId: 2, clientX: 200, clientY: 100};
        var t3 = {pointerId: 3, clientX: 200, clientY: 200};
        feed(manager, $H.INPUT_START, [t1, t2, t3], [t1, t2, t3], 10);
        var collapsed = feed(manager, $H.INPUT_MOVE, [t1, {pointerId: 2, clientX: 100, clientY: 100}, t3], null, 20);
        expect(collapsed.scale, 'collapsed pair reaches scale 0').toBe(0);
        feed(manager, $H.INPUT_END, [t1, {pointerId: 2, clientX: 100, clientY: 100}, t3], [t1], 30);
        var rebased = feed(manager, $H.INPUT_MOVE, [{pointerId: 2, clientX: 100, clientY: 100}, t3], null, 40);
        expect(rebased.scale, '3->2 rebase after zero-distance collapse preserves non-zero baseScale').toBe(1);

        // 4. Re-entrant cancel inside hammer.input does not clobber session.prevInput
        var triggeredCancel = false;
        manager.on('hammer.input', function(ev) {
            if (!triggeredCancel && ev.eventType === $H.INPUT_MOVE) {
                triggeredCancel = true;
                utils.feedPoint(manager, $H.INPUT_CANCEL, 10, 10, {target: el, timeStamp: 25});
            }
        });
        utils.feedPoint(manager, $H.INPUT_START, 10, 10, {target: el, timeStamp: 10});
        utils.feedPoint(manager, $H.INPUT_MOVE, 30, 10, {target: el, timeStamp: 20});
        expect(manager.session.prevInput, 're-entrant final cancel is not overwritten by outer inputHandler').toBe(null);
    });

    it('resolves slotted light-DOM targets inside closed ShadowRoot without Light DOM overhead', function() {
        if (!el.attachShadow) {
            expect(true, 'Shadow DOM not supported').toBeTruthy();
            return;
        }
        var host = document.createElement('div');
        el.appendChild(host);
        var shadow = host.attachShadow({mode: 'closed'});
        var wrapper = document.createElement('div');
        var slot = document.createElement('slot');
        wrapper.appendChild(slot);
        shadow.appendChild(wrapper);
        var slottedChild = document.createElement('span');
        host.appendChild(slottedChild);

        manager = new Hammer.Manager(wrapper, {recognizers: []});
        var seenTarget = null;
        manager.on('hammer.input', function(ev) {
            seenTarget = ev.target;
        });

        var srcEv = {
            target: slottedChild,
            timeStamp: 10,
            composedPath: function() {
                return [slottedChild, slot, wrapper, shadow, host, el, document.body, document, window];
            },
            preventDefault: function() {}
        };
        $H.inputHandler(manager, $H.INPUT_START, {
            pointers: [{pointerId: 1, clientX: 10, clientY: 10}],
            changedPointers: [{pointerId: 1, clientX: 10, clientY: 10}],
            pointerType: 'touch',
            srcEvent: srcEv
        });
        expect(seenTarget, 'closed ShadowRoot slot target resolved via composedPath').toBe(slottedChild);

        // Multi-touch TouchInput also enrolls slotted child touches inside closed ShadowRoot
        var touchMgr = new Hammer.Manager(wrapper, {inputClass: Hammer.TouchInput, recognizers: []});
        try {
            var t1 = {identifier: 1, clientX: 10, clientY: 10, target: slottedChild};
            var t2 = {identifier: 2, clientX: 40, clientY: 10, target: slottedChild};
            var multiCalls = [];
            touchMgr.on('hammer.input', function(ev) {
                multiCalls.push(ev.pointers.length);
            });
            touchMgr.input.handler({
                type: 'touchstart',
                touches: [t1, t2],
                changedTouches: [t1, t2],
                target: slottedChild,
                composedPath: srcEv.composedPath,
                preventDefault: function() {}
            });
            expect(multiCalls, 'TouchInput enrolls multi-touch on slotted child inside closed ShadowRoot').toEqual([2]);
        } finally {
            touchMgr.destroy();
        }
    });
});
