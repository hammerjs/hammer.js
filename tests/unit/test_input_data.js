(function() {
    var el, manager;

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
        // Regular Light DOM target skips composedPath()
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
            var startInput = {
                eventType: $H.INPUT_START,
                pointers: [{clientX: 10, clientY: 50}],
                changedPointers: [{clientX: 10, clientY: 50}],
                srcEvent: {target: el, timeStamp: 1000}
            };
            $H.computeInputData(mgr, startInput);
            mgr.session.prevInput = startInput;

            moveInput = {
                eventType: $H.INPUT_MOVE,
                pointers: [{clientX: 60, clientY: 20}],
                changedPointers: [{clientX: 60, clientY: 20}],
                srcEvent: {target: el, timeStamp: 1000}
            };
            $H.computeInputData(mgr, moveInput);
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
        var first = {eventType: $H.INPUT_START, center: {x: 50, y: 10}};
        $H.computeDeltaXY(session, first);
        session.prevInput = first;

        var moved = {eventType: $H.INPUT_MOVE, center: {x: 70, y: 10}};
        $H.computeDeltaXY(session, moved);
        session.prevInput = moved;
        assert.equal(moved.deltaX, 20, 'initial two-finger move tracks +20px');

        // One of two pointers is cancelled (e.g. palm rejection)
        var cancelled = {eventType: $H.INPUT_CANCEL, center: {x: 70, y: 10}};
        $H.computeDeltaXY(session, cancelled);
        session.prevInput = cancelled;

        // Remaining finger reports its own center (25, 10) -> must rebase without jumping to -25
        var afterCancel = {eventType: $H.INPUT_MOVE, center: {x: 25, y: 10}};
        $H.computeDeltaXY(session, afterCancel);
        session.prevInput = afterCancel;
        assert.equal(afterCancel.deltaX, 20, 'deltaX stays continuous immediately after partial INPUT_CANCEL');

        var continued = {eventType: $H.INPUT_MOVE, center: {x: 30, y: 10}};
        $H.computeDeltaXY(session, continued);
        assert.equal(continued.deltaX, 25, 'subsequent move accumulates from rebased offset');

        // Mid-stream move with empty session does not produce NaN
        var midStream = {eventType: $H.INPUT_MOVE, center: {x: 40, y: 15}};
        $H.computeDeltaXY({}, midStream);
        assert.equal(midStream.deltaX, 0, 'missing offsetDelta initializes cleanly instead of NaN');
        assert.equal(midStream.deltaY, 0, 'missing offsetDelta deltaY initializes cleanly');
    });

    QUnit.test('session.firstMultiple clears when remaining pointers drop below 2 on lift-and-retouch without 1-finger move', function(assert) {
        assert.expect(4);

        manager = new Hammer.Manager(el, {recognizers: []});
        function feed(type, pointers, changed, t) {
            var inp = {
                eventType: type,
                pointers: pointers,
                changedPointers: changed,
                pointerType: 'touch',
                srcEvent: {target: el, timeStamp: t}
            };
            $H.computeInputData(manager, inp);
            manager.session.prevInput = inp;
            return inp;
        }

        var f1 = {clientX: 0, clientY: 0};
        var f2Start = {clientX: 100, clientY: 0};
        var f2Moved = {clientX: 0, clientY: 200};
        var f3 = {clientX: 0, clientY: 200};

        feed($H.INPUT_START, [f1], [f1], 10);
        feed($H.INPUT_START, [f1, f2Start], [f2Start], 20);
        feed($H.INPUT_MOVE, [f1, f2Moved], [f2Moved], 30);

        var liftOut = feed($H.INPUT_END, [f1, f2Moved], [f2Moved], 40);
        assert.equal(liftOut.scale, 2, 'lifting second finger preserves final scale on INPUT_END');
        assert.equal(Math.round(liftOut.rotation), 90, 'lifting second finger preserves final rotation on INPUT_END');

        var retouchOut = feed($H.INPUT_START, [f1, f3], [f3], 50);
        assert.equal(retouchOut.scale, 1, 'new finger pair starts with scale 1 instead of stale 2');
        assert.equal(retouchOut.rotation, 0, 'new finger pair starts with rotation 0 instead of stale 90');
    });

    QUnit.test('session.prevInput is cleared on final INPUT_END and INPUT_CANCEL', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: []});

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        assert.ok(manager.session.prevInput !== null, 'session.prevInput is populated during an active gesture');
        utils.dispatchTouchEvent(el, 'end', 10, 10);
        assert.strictEqual(manager.session.prevInput, null, 'session.prevInput is cleared to null after final INPUT_END');

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'cancel', 10, 10);
        assert.strictEqual(manager.session.prevInput, null, 'session.prevInput is cleared to null after final INPUT_CANCEL');
    });

    QUnit.test('distance and angle remain coherent with rebased deltaX/deltaY after 2->1 liftoff', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: []});

        function feed(type, pointers, changed, t) {
            var inp = {
                eventType: type,
                pointers: pointers,
                changedPointers: changed,
                pointerType: 'touch',
                srcEvent: {target: el, timeStamp: t}
            };
            $H.computeInputData(manager, inp);
            manager.session.prevInput = inp;
            return inp;
        }

        var f1 = {identifier: 1, clientX: 10, clientY: 50};
        var f2 = {identifier: 2, clientX: 200, clientY: 50};
        feed($H.INPUT_START, [f1, f2], [f1, f2], 10);
        feed($H.INPUT_END, [f1, f2], [f1], 20);

        // 0.5px twitch on remaining finger 2 after finger 1 lifts
        var twitch = feed($H.INPUT_MOVE, [{identifier: 2, clientX: 200.5, clientY: 50}], [{identifier: 2, clientX: 200.5, clientY: 50}], 30);
        assert.equal(twitch.deltaX, 0, 'rebase move immediately after liftoff keeps deltaX continuous');
        assert.equal(twitch.distance, 0, 'rebase move does not jump distance to 95.5px');

        var smallMove = feed($H.INPUT_MOVE, [{identifier: 2, clientX: 201, clientY: 50}], [{identifier: 2, clientX: 201, clientY: 50}], 40);
        assert.ok(Math.abs(smallMove.distance - 0.5) < 1e-6, '0.5px twitch reports distance 0.5 instead of 96px');

        // Drag 100px left back toward firstInput.center (105, 50)
        var backMove = feed($H.INPUT_MOVE, [{identifier: 2, clientX: 100.5, clientY: 50}], [{identifier: 2, clientX: 100.5, clientY: 50}], 50);
        assert.ok(Math.abs(backMove.distance - 100) < 1e-6, 'dragging 100px back toward firstInput.center reports distance 100');
        assert.equal(Math.round(backMove.angle), 180, 'angle matches leftward rebased displacement (180deg)');
    });

    QUnit.test('3->2 liftoff and lower-ID insertion rebase firstMultiple without scale/rotation jumps, and empty pointers/normalizeAngle(-0) are safe', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: []});

        function feed(type, pointers, changed, t) {
            var inp = {
                eventType: type,
                pointers: pointers,
                changedPointers: changed,
                pointerType: 'touch',
                srcEvent: {target: el, timeStamp: t}
            };
            $H.computeInputData(manager, inp);
            manager.session.prevInput = inp;
            return inp;
        }

        // 1. 3 fingers down, lift pointer 0 with 0px movement -> scale stays 1 and rotation stays 0
        var p1 = {pointerId: 1, clientX: 0, clientY: 0};
        var p2 = {pointerId: 2, clientX: 100, clientY: 0};
        var p3 = {pointerId: 3, clientX: 0, clientY: 200};
        feed($H.INPUT_START, [p1, p2, p3], [p1, p2, p3], 10);
        feed($H.INPUT_END, [p1, p2, p3], [p1], 20);
        var afterLift = feed($H.INPUT_MOVE, [p2, p3], [p2], 30);
        assert.ok(Math.abs(afterLift.scale - 1) < 1e-6, '3->2 liftoff of pointer 0 with 0px movement keeps scale === 1 (not 2.24)');
        assert.ok(Math.abs(afterLift.rotation) < 1e-6, '3->2 liftoff of pointer 0 with 0px movement keeps rotation === 0 (not 116deg)');

        // 2. Lower-ID insertion while zoomed to scale=2 keeps scale smooth without jumping
        manager.session = {};
        var a = {pointerId: 2, clientX: 0, clientY: 0};
        var b1 = {pointerId: 3, clientX: 50, clientY: 0};
        var b2 = {pointerId: 3, clientX: 100, clientY: 0};
        var low = {pointerId: 1, clientX: 0, clientY: 200};
        feed($H.INPUT_START, [a, b1], [a, b1], 10);
        var zoomed = feed($H.INPUT_MOVE, [a, b2], [b2], 20);
        assert.ok(Math.abs(zoomed.scale - 2) < 1e-6, 'initial zoom reaches scale 2');
        var inserted = feed($H.INPUT_START, [low, a, b2], [low], 30);
        assert.ok(Math.abs(inserted.scale - 2) < 1e-6, 'inserting lower-ID pointer preserves current scale (2) without jumping');
        assert.ok(Math.abs(inserted.rotation) < 1e-6, 'inserting lower-ID pointer preserves current rotation (0) without jumping');

        // 3. Empty pointers array does not throw when firstMultiple was active
        var emptyOut = feed($H.INPUT_CANCEL, [], [], 40);
        assert.strictEqual(emptyOut.scale, 1, 'empty pointers clears firstMultiple cleanly without throwing');

        // 4. normalizeAngle(-0) returns +0
        var zero = $H.normalizeAngle(-0);
        assert.strictEqual(1 / zero, Infinity, 'normalizeAngle(-0) returns +0 instead of -0');
    });
})();
