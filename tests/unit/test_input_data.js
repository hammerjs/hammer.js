(function() {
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

    QUnit.module('Input Data & Session', {
        beforeEach: function() {
            el = utils.createHitArea();
        },
        afterEach: function() {
            if (manager) {
                manager.destroy();
                manager = null;
            }
        }
    });

    QUnit.test('computeInputData resolves Shadow DOM targets via composedPath and skips it for Light DOM', function(assert) {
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
        assert.equal(composedCalls, 0, 'composedPath() is not called for regular Light DOM targets');
        assert.strictEqual(lightInput.target, child, 'light DOM target still resolves accurately');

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
            assert.strictEqual(inputInside.target, shadowLeaf, 'uses composedPath()[0] for manager inside ShadowRoot');

            var inputHost = makeShadowInput(host, fullPath);
            $H.computeInputData({element: host, session: {}}, inputHost);
            assert.strictEqual(inputHost.target, shadowLeaf, 'resolves inner target for manager on shadow host');

            var inputEmptyPath = makeShadowInput(shadowLeaf, []);
            $H.computeInputData({element: shadowContainer, session: {}}, inputEmptyPath);
            assert.strictEqual(inputEmptyPath.target, shadowLeaf, 'empty composedPath() falls back to srcEvent.target');
        }
    });

    QUnit.test('computeInputData guards zero deltaTime so overallVelocity never outputs Infinity', function(assert) {
        assert.expect(4);

        var moveInput;
        for (var attempt = 0; attempt < 10; attempt++) {
            var mgr = {element: el, session: {}};
            feed(mgr, $H.INPUT_START, [{clientX: 10, clientY: 50}], null, 1000);
            moveInput = feed(mgr, $H.INPUT_MOVE, [{clientX: 60, clientY: 20}], null, 1000);
            if (moveInput.deltaTime === 0) {
                break;
            }
        }

        assert.strictEqual(moveInput.deltaTime, 0, 'same-ms move has deltaTime === 0');
        assert.strictEqual(moveInput.overallVelocityX, 0, 'overallVelocityX is 0 instead of Infinity when deltaTime is 0');
        assert.strictEqual(moveInput.overallVelocityY, 0, 'overallVelocityY is 0 instead of -Infinity when deltaTime is 0');
        assert.strictEqual(moveInput.overallVelocity, 0, 'overallVelocity is 0 instead of +-Infinity when deltaTime is 0');
    });

    QUnit.test('computeDeltaXY rebases smoothly after partial INPUT_CANCEL and handles missing offsetDelta', function(assert) {
        var session = {};
        function stepDelta(type, x, y) {
            var inp = {eventType: type, center: {x: x, y: y}};
            $H.computeDeltaXY(session, inp);
            session.prevInput = inp;
            return inp;
        }

        stepDelta($H.INPUT_START, 50, 10);
        assert.equal(stepDelta($H.INPUT_MOVE, 70, 10).deltaX, 20, 'initial two-finger move tracks +20px');

        // One of two pointers is cancelled (e.g. palm rejection), remaining finger reports (25, 10)
        stepDelta($H.INPUT_CANCEL, 70, 10);
        assert.equal(stepDelta($H.INPUT_MOVE, 25, 10).deltaX, 20, 'deltaX stays continuous immediately after partial INPUT_CANCEL');
        assert.equal(stepDelta($H.INPUT_MOVE, 30, 10).deltaX, 25, 'subsequent move accumulates from rebased offset');

        // Mid-stream move with empty session does not produce NaN
        var midStream = {eventType: $H.INPUT_MOVE, center: {x: 40, y: 15}};
        $H.computeDeltaXY({}, midStream);
        assert.equal(midStream.deltaX, 0, 'missing offsetDelta initializes cleanly instead of NaN');
        assert.equal(midStream.deltaY, 0, 'missing offsetDelta deltaY initializes cleanly');
    });

    QUnit.test('session.firstMultiple clears on lift-and-retouch, rebases on 3->2 liftoff and lower-ID insertion, and keeps distance continuous', function(assert) {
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
        assert.equal(liftOut.scale, 2, 'lifting second finger preserves final scale on INPUT_END');
        assert.equal(Math.round(liftOut.rotation), 90, 'lifting second finger preserves final rotation on INPUT_END');

        var retouchOut = feed(manager, $H.INPUT_START, [f1, f3], [f3], 50);
        assert.equal(retouchOut.scale, 1, 'new finger pair starts with scale 1 instead of stale 2');
        assert.equal(retouchOut.rotation, 0, 'new finger pair starts with rotation 0 instead of stale 90');

        // 2. 3 fingers down, lift pointer 0 with 0px movement -> scale stays 1 and rotation stays 0
        manager.session = {};
        var p1 = {pointerId: 1, clientX: 0, clientY: 0};
        var p2 = {pointerId: 2, clientX: 100, clientY: 0};
        var p3 = {pointerId: 3, clientX: 0, clientY: 200};
        feed(manager, $H.INPUT_START, [p1, p2, p3], [p1, p2, p3], 10);
        feed(manager, $H.INPUT_END, [p1, p2, p3], [p1], 20);
        var afterLift = feed(manager, $H.INPUT_MOVE, [p2, p3], [p2], 30);
        assert.ok(Math.abs(afterLift.scale - 1) < 1e-6, '3->2 liftoff of pointer 0 with 0px movement keeps scale === 1 (not 2.24)');
        assert.ok(Math.abs(afterLift.rotation) < 1e-6, '3->2 liftoff of pointer 0 with 0px movement keeps rotation === 0 (not 116deg)');

        // 3. Lower-ID insertion while zoomed to scale=2 keeps scale smooth without jumping
        manager.session = {};
        var a = {pointerId: 2, clientX: 0, clientY: 0};
        var b1 = {pointerId: 3, clientX: 50, clientY: 0};
        var b2 = {pointerId: 3, clientX: 100, clientY: 0};
        var low = {pointerId: 1, clientX: 0, clientY: 200};
        feed(manager, $H.INPUT_START, [a, b1], [a, b1], 10);
        var zoomed = feed(manager, $H.INPUT_MOVE, [a, b2], [b2], 20);
        assert.ok(Math.abs(zoomed.scale - 2) < 1e-6, 'initial zoom reaches scale 2');
        var inserted = feed(manager, $H.INPUT_START, [low, a, b2], [low], 30);
        assert.ok(Math.abs(inserted.scale - 2) < 1e-6, 'inserting lower-ID pointer preserves current scale (2) without jumping');
        assert.ok(Math.abs(inserted.rotation) < 1e-6, 'inserting lower-ID pointer preserves current rotation (0) without jumping');

        // 4. 3->2 liftoff of 3rd pointer keeps distance continuous with rebased deltaX/deltaY
        manager.session = {};
        feed(manager, $H.INPUT_START, [p1, p2, p3], [p1, p2, p3], 10);
        feed(manager, $H.INPUT_END, [p1, p2, p3], [p3], 20);
        var afterLift3 = feed(manager, $H.INPUT_MOVE, [p1, p2], [p1], 30);
        assert.strictEqual(afterLift3.distance, 0, '3->2 liftoff of 3rd finger with 0px movement keeps distance === 0');
    });

    QUnit.test('session.prevInput stays coherent across final events and throwing hammer.input listeners', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: []});

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        assert.ok(manager.session.prevInput !== null, 'session.prevInput is populated during an active gesture');
        utils.dispatchTouchEvent(el, 'end', 10, 10);
        assert.strictEqual(manager.session.prevInput, null, 'session.prevInput is cleared to null after final INPUT_END');

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'cancel', 10, 10);
        assert.strictEqual(manager.session.prevInput, null, 'session.prevInput is cleared to null after final INPUT_CANCEL');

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
        assert.ok(manager.session.prevInput !== null, 'session.prevInput updated even when hammer.input listener throws');
        utils.feedInput(manager, $H.INPUT_MOVE, [f1, {pointerId: 2, clientX: 0, clientY: 100}], null, {target: el, timeStamp: 20});
        assert.equal(Math.round(manager.session.prevInput.rotation), 90, 'subsequent 2-finger move computes rotation cleanly without throwing');
    });

    QUnit.test('distance and angle remain coherent with rebased deltaX/deltaY after 2->1 liftoff', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: []});

        var f1 = {identifier: 1, clientX: 10, clientY: 50};
        var f2 = {identifier: 2, clientX: 200, clientY: 50};
        feed(manager, $H.INPUT_START, [f1, f2], [f1, f2], 10);
        feed(manager, $H.INPUT_END, [f1, f2], [f1], 20);

        // 0.5px twitch on remaining finger 2 after finger 1 lifts
        var twitch = feed(manager, $H.INPUT_MOVE, [{identifier: 2, clientX: 200.5, clientY: 50}], null, 30);
        assert.equal(twitch.deltaX, 0, 'rebase move immediately after liftoff keeps deltaX continuous');
        assert.equal(twitch.distance, 0, 'rebase move does not jump distance to 95.5px');

        var smallMove = feed(manager, $H.INPUT_MOVE, [{identifier: 2, clientX: 201, clientY: 50}], null, 40);
        assert.ok(Math.abs(smallMove.distance - 0.5) < 1e-6, '0.5px twitch reports distance 0.5 instead of 96px');

        // Drag 100px left back toward firstInput.center (105, 50)
        var backMove = feed(manager, $H.INPUT_MOVE, [{identifier: 2, clientX: 100.5, clientY: 50}], null, 50);
        assert.ok(Math.abs(backMove.distance - 100) < 1e-6, 'dragging 100px back toward firstInput.center reports distance 100');
        assert.equal(Math.round(backMove.angle), 180, 'angle matches leftward rebased displacement (180deg)');
    });

    QUnit.test('multi-touch end/cancel preserves center/delta/scale/rotation, re-anchors zero startDist, and preserves non-zero rebase scale', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: []});

        // 1. Multi-touch INPUT_END with lifting finger peel-off preserves center, delta, scale, and rotation
        var a0 = {pointerId: 1, clientX: 100, clientY: 100};
        var b0 = {pointerId: 2, clientX: 200, clientY: 100};
        feed(manager, $H.INPUT_START, [a0, b0], [a0, b0], 10);
        var a1 = {pointerId: 1, clientX: 110, clientY: 100};
        var b1 = {pointerId: 2, clientX: 310, clientY: 100};
        var moved = feed(manager, $H.INPUT_MOVE, [a1, b1], [a1, b1], 20);
        assert.ok(Math.abs(moved.scale - 2) < 1e-6, 'pinch reaches scale 2 before lift');
        // Finger 2 peels off +30px vertically on liftoff
        var bPeel = {pointerId: 2, clientX: 280, clientY: 130};
        var ended = feed(manager, $H.INPUT_END, [a1, bPeel], [bPeel], 30);
        assert.equal(ended.center.x, moved.center.x, 'multi-touch end preserves previous center.x');
        assert.equal(ended.center.y, moved.center.y, 'multi-touch end preserves previous center.y');
        assert.equal(ended.deltaX, moved.deltaX, 'multi-touch end preserves previous deltaX');
        assert.equal(ended.deltaY, moved.deltaY, 'multi-touch end preserves previous deltaY');
        assert.ok(Math.abs(ended.scale - 2) < 1e-6, 'multi-touch end preserves scale without peel-off snap');
        assert.ok(Math.abs(ended.rotation) < 1e-6, 'multi-touch end preserves rotation without peel-off snap');

        // 2. Overlapping initial pointers (startDist === 0) re-anchor once separated
        manager.session = {};
        var o0 = {pointerId: 1, clientX: 100, clientY: 100};
        var o1 = {pointerId: 2, clientX: 100, clientY: 100};
        feed(manager, $H.INPUT_START, [o0, o1], [o0, o1], 10);
        var sep1 = feed(manager, $H.INPUT_MOVE, [o0, {pointerId: 2, clientX: 150, clientY: 100}], null, 20);
        assert.equal(sep1.scale, 1, 'first separation re-anchors scale at 1');
        var sep2 = feed(manager, $H.INPUT_MOVE, [o0, {pointerId: 2, clientX: 200, clientY: 100}], null, 30);
        assert.ok(Math.abs(sep2.scale - 2) < 1e-6, 'subsequent pinch scales properly after zero-dist re-anchor');
        var rot90 = feed(manager, $H.INPUT_MOVE, [o0, {pointerId: 2, clientX: 100, clientY: 200}], null, 40);
        assert.equal(Math.round(rot90.rotation), 90, 'subsequent rotation tracks properly after zero-dist re-anchor');

        // 3. 3->2 rebase after zero-distance collapse preserves non-zero baseScale
        manager.session = {};
        var t1 = {pointerId: 1, clientX: 100, clientY: 100};
        var t2 = {pointerId: 2, clientX: 200, clientY: 100};
        var t3 = {pointerId: 3, clientX: 200, clientY: 200};
        feed(manager, $H.INPUT_START, [t1, t2, t3], [t1, t2, t3], 10);
        var collapsed = feed(manager, $H.INPUT_MOVE, [t1, {pointerId: 2, clientX: 100, clientY: 100}, t3], null, 20);
        assert.equal(collapsed.scale, 0, 'collapsed pair reaches scale 0');
        feed(manager, $H.INPUT_END, [t1, {pointerId: 2, clientX: 100, clientY: 100}, t3], [t1], 30);
        var rebased = feed(manager, $H.INPUT_MOVE, [{pointerId: 2, clientX: 100, clientY: 100}, t3], null, 40);
        assert.equal(rebased.scale, 1, '3->2 rebase after zero-distance collapse preserves non-zero baseScale');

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
        assert.strictEqual(manager.session.prevInput, null, 're-entrant final cancel is not overwritten by outer inputHandler');

        // 5. Backward wall-clock jump clamps deltaTime >= 0
        manager.session = {startTime: Date.now() + 5000};
        var backClock = feed(manager, $H.INPUT_MOVE, [{pointerId: 1, clientX: 50, clientY: 0}], null, 20);
        assert.strictEqual(backClock.deltaTime, 0, 'backward clock step clamps deltaTime to 0');
    });

    QUnit.test('resolves slotted light-DOM targets inside closed ShadowRoot without Light DOM overhead', function(assert) {
        if (!el.attachShadow) {
            assert.ok(true, 'Shadow DOM not supported');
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
        assert.strictEqual(seenTarget, slottedChild, 'closed ShadowRoot slot target resolved via composedPath');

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
            assert.deepEqual(multiCalls, [2], 'TouchInput enrolls multi-touch on slotted child inside closed ShadowRoot');
        } finally {
            touchMgr.destroy();
        }
    });
})();
