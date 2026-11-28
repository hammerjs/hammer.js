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
})();
