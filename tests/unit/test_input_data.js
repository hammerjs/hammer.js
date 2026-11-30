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

    QUnit.test('session.firstMultiple clears on lift-and-retouch, rebases on 3->2 liftoff and lower-ID insertion, and guards empty pointers/normalizeAngle(-0)', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: []});

        // 1. Lift-and-retouch without 1-finger move clears stale firstMultiple
        var f1 = {pointerId: 1, clientX: 0, clientY: 0};
        var f2Start = {pointerId: 2, clientX: 100, clientY: 0};
        var f2Moved = {pointerId: 2, clientX: 0, clientY: 200};
        var f3 = {pointerId: 3, clientX: 0, clientY: 200};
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

        // 4. Empty pointers array does not throw when firstMultiple was active
        var emptyOut = feed(manager, $H.INPUT_CANCEL, [], [], 40);
        assert.strictEqual(emptyOut.scale, 1, 'empty pointers clears firstMultiple cleanly without throwing');

        // 5. normalizeAngle(-0) returns +0
        assert.strictEqual(1 / $H.normalizeAngle(-0), Infinity, 'normalizeAngle(-0) returns +0 instead of -0');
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

        var f1 = {pointerId: 1, clientX: 10, clientY: 50};
        var f2 = {pointerId: 2, clientX: 200, clientY: 50};
        feed(manager, $H.INPUT_START, [f1, f2], [f1, f2], 10);
        feed(manager, $H.INPUT_END, [f1, f2], [f1], 20);

        // 0.5px twitch on remaining finger 2 after finger 1 lifts
        var twitch = feed(manager, $H.INPUT_MOVE, [{pointerId: 2, clientX: 200.5, clientY: 50}], null, 30);
        assert.equal(twitch.deltaX, 0, 'rebase move immediately after liftoff keeps deltaX continuous');
        assert.equal(twitch.distance, 0, 'rebase move does not jump distance to 95.5px');

        var smallMove = feed(manager, $H.INPUT_MOVE, [{pointerId: 2, clientX: 201, clientY: 50}], null, 40);
        assert.ok(Math.abs(smallMove.distance - 0.5) < 1e-6, '0.5px twitch reports distance 0.5 instead of 96px');

        // Drag 100px left back toward firstInput.center (105, 50)
        var backMove = feed(manager, $H.INPUT_MOVE, [{pointerId: 2, clientX: 100.5, clientY: 50}], null, 50);
        assert.ok(Math.abs(backMove.distance - 100) < 1e-6, 'dragging 100px back toward firstInput.center reports distance 100');
        assert.equal(Math.round(backMove.angle), 180, 'angle matches leftward rebased displacement (180deg)');
    });

    QUnit.test('3-finger Tap recognizes without distance jump; pointers[1] replacement rebases scale; non-finite coords and throwing hammer.input listeners are guarded', function(assert) {
        // 1. 3-finger Tap with sequential touchdowns does not suffer firstMultiple.center distance jump
        manager = new Hammer.Manager(el, {recognizers: [[Hammer.Tap, {pointers: 3}]]});
        var taps = utils.recordEvents(manager, 'tap');
        var p1 = {pointerId: 1, clientX: 0, clientY: 50};
        var p2 = {pointerId: 2, clientX: 100, clientY: 50};
        var p3 = {pointerId: 3, clientX: 200, clientY: 50};
        utils.feedInput(manager, $H.INPUT_START, [p1], [p1], {target: el, timeStamp: 10});
        utils.feedInput(manager, $H.INPUT_START, [p1, p2], [p2], {target: el, timeStamp: 15});
        utils.feedInput(manager, $H.INPUT_START, [p1, p2, p3], [p3], {target: el, timeStamp: 20});
        assert.strictEqual(manager.session.prevInput.distance, 0, '3rd finger touchdown reports distance 0');
        utils.feedInput(manager, $H.INPUT_END, [p1, p2, p3], [p1, p2, p3], {target: el, timeStamp: 40});
        assert.equal(taps.length, 1, '3-finger Tap recognizes cleanly');
        manager.destroy();

        // 2. Mutation-probe coverage: replacing pointers[1] while keeping pointers[0] rebases firstMultiple smoothly
        manager = new Hammer.Manager(el, {recognizers: []});
        var a = {pointerId: 1, clientX: 0, clientY: 0};
        var b1 = {pointerId: 2, clientX: 50, clientY: 0};
        var b2 = {pointerId: 2, clientX: 100, clientY: 0};
        var c = {pointerId: 3, clientX: 0, clientY: 200};
        feed(manager, $H.INPUT_START, [a, b1], [a, b1], 10);
        var zoomed = feed(manager, $H.INPUT_MOVE, [a, b2], [b2], 20);
        assert.ok(Math.abs(zoomed.scale - 2) < 1e-6, 'zoom reaches scale 2 before pointers[1] changes');
        assert.strictEqual($H.hasSamePrimaryPointerPair([a, b2], [a, c]), false, 'hasSamePrimaryPointerPair detects pointers[1] replacement');
        var replaced = feed(manager, $H.INPUT_MOVE, [a, c], [c], 30);
        assert.ok(Math.abs(replaced.scale - 2) < 1e-6, 'replacing pointers[1] rebases cleanly and preserves scale 2');
        assert.ok(Math.abs(replaced.rotation) < 1e-6, 'replacing pointers[1] preserves rotation 0');

        // 3. computeDeltaXY guards non-finite coordinates without poisoning offsetDelta
        var nanSession = {};
        var badStart = {eventType: $H.INPUT_START, center: {x: NaN, y: Infinity}};
        $H.computeDeltaXY(nanSession, badStart);
        nanSession.prevInput = badStart;
        assert.strictEqual(badStart.deltaX, 0, 'non-finite center.x yields deltaX 0');
        assert.strictEqual(badStart.deltaY, 0, 'non-finite center.y yields deltaY 0');
        var nextOk = {eventType: $H.INPUT_MOVE, center: {x: 15, y: 20}};
        $H.computeDeltaXY(nanSession, nextOk);
        assert.ok(Number.isFinite(nextOk.deltaX) && Number.isFinite(nextOk.deltaY), 'subsequent move remains finite after non-finite frame');

        // 4. Infinite pointer spacing keeps rotation finite
        manager.session = {};
        var hugeA = {pointerId: 1, clientX: -1e308, clientY: 0};
        var hugeB = {pointerId: 2, clientX: 1e308, clientY: 0};
        feed(manager, $H.INPUT_START, [hugeA, hugeB], [hugeA, hugeB], 10);
        var hugeMove = feed(manager, $H.INPUT_MOVE, [hugeA, {pointerId: 2, clientX: 1e308, clientY: 10}], null, 20);
        assert.ok(Number.isFinite(hugeMove.rotation), 'overflowing pointer distance keeps rotation finite');

        // 5. Throwing hammer.input listener still clears session.prevInput on isFinal
        manager.session = {};
        var throwOnEnd = true;
        manager.on('hammer.input', function(ev) {
            if (ev.isFinal && throwOnEnd) {
                throw new Error('hammer.input boom');
            }
        });
        utils.feedPoint(manager, $H.INPUT_START, 10, 10, {target: el, timeStamp: 10});
        var threw = false;
        try {
            utils.feedPoint(manager, $H.INPUT_END, 10, 10, {target: el, timeStamp: 20});
        } catch (err) {
            threw = true;
        }
        assert.ok(threw, 'throwing hammer.input listener propagates error');
        assert.strictEqual(manager.session.prevInput, null, 'session.prevInput is still cleared to null after throwing hammer.input on isFinal');
    });
})();
