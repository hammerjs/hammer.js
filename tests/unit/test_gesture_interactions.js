(function() {
    var el, hammer;

    function dispatchPointer(target, type, id, pointerType, x, y, extra) {
        var ev = document.createEvent('Event');
        ev.initEvent(type, true, true);
        ev.pointerId = id;
        ev.pointerType = pointerType;
        ev.isPrimary = true;
        ev.button = 0;
        ev.buttons = (type === 'pointerup' || type === 'pointercancel') ? 0 : 1;
        ev.clientX = x;
        ev.clientY = y;
        if (extra) {
            for (var key in extra) {
                if (Object.prototype.hasOwnProperty.call(extra, key)) {
                    ev[key] = extra[key];
                }
            }
        }
        target.dispatchEvent(ev);
    }

    QUnit.module('Gesture Interactions (E2E)', {
        beforeEach: function() {
            el = utils.createHitArea();
        },
        afterEach: function() {
            if (hammer) {
                hammer.destroy();
                hammer = null;
            }
        }
    });

    QUnit.test('slow drag emits pan without swipe or tap, while fast flick emits both pan and swipe', function(assert) {
        var done = assert.async();
        assert.expect(2);

        hammer = new Hammer(el);
        var events = [];
        hammer.on('tap press panstart panright panend swipe swiperight', function(ev) {
            if (events.indexOf(ev.type) === -1) {
                events.push(ev.type);
            }
        });

        // 1. Slow horizontal drag (60px over 600ms = 0.1 px/ms < swipe velocity 0.3) -> pan only (no swipe, no tap)
        function feedSlow(type, x, t) {
            var pt = [{clientX: x, clientY: 50}];
            utils.feedInput(hammer, type, pt, pt, {target: el, timeStamp: t});
        }
        feedSlow($H.INPUT_START, 20, 1000);
        feedSlow($H.INPUT_MOVE, 35, 1150);
        feedSlow($H.INPUT_MOVE, 50, 1300);
        feedSlow($H.INPUT_MOVE, 65, 1450);
        feedSlow($H.INPUT_MOVE, 80, 1600);
        feedSlow($H.INPUT_END, 80, 1610);
        assert.deepEqual(events.sort(), ['panend', 'panright', 'panstart'], 'slow drag recognizes pan without swipe or tap');

        // 2. Fast horizontal flick -> pan + swipe (no tap)
        events = [];
        Simulator.gestures.swipe(el, {duration: 60, deltaX: 200, deltaY: 0}, function() {
            assert.deepEqual(
                events.sort(),
                ['panend', 'panright', 'panstart', 'swipe', 'swiperight'],
                'fast flick recognizes both pan and swipe without tap'
            );
            done();
        });
    });

    QUnit.test('single tap, double tap, and tap-pan-tap sequence with tap requiring doubletap failure', function(assert) {
        var done = assert.async();
        assert.expect(3);

        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {threshold: 10}],
                [Hammer.Tap, {event: 'doubletap', taps: 2, interval: 50}],
                [Hammer.Tap, {event: 'tap', interval: 50}, ['doubletap'], ['doubletap']]
            ]
        });

        var log = [];
        hammer.on('tap doubletap panstart panend', function(ev) {
            log.push(ev.type);
        });

        // 1. Rapid double tap -> only doubletap
        utils.dispatchTap(el, 50, 50, 2);
        setTimeout(function() {
            assert.deepEqual(log, ['doubletap'], 'rapid double tap emits only doubletap');

            // 2. Single tap -> waits for doubletap failure, emits only tap
            log = [];
            utils.dispatchTap(el, 50, 50, 1);
            setTimeout(function() {
                assert.deepEqual(log, ['tap'], 'single tap emits only tap after interval');

                // 3. Tap -> Pan -> Tap -> never pairs into doubletap
                log = [];
                utils.dispatchTap(el, 50, 50, 1);
                utils.dispatchTouchEvent(el, 'start', 50, 50);
                utils.dispatchTouchEvent(el, 'move', 120, 50);
                utils.dispatchTouchEvent(el, 'end', 120, 50);
                utils.dispatchTap(el, 50, 50, 1);

                setTimeout(function() {
                    assert.deepEqual(log, ['panstart', 'panend', 'tap'], 'intervening pan prevents pairing into doubletap');
                    done();
                }, 80);
            }, 80);
        }, 80);
    });

    QUnit.test('simultaneous pan, pinch, and rotate in a single 2-finger map/photo viewer gesture', function(assert) {
        assert.expect(4);

        hammer = new Hammer.Manager(el, {touchAction: 'none'});
        var pan = hammer.add(new Hammer.Pan({pointers: 0, threshold: 5}));
        var pinch = hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        var rotate = hammer.add(new Hammer.Rotate({enable: true, threshold: 5}));

        pan.recognizeWith([pinch, rotate]);
        pinch.recognizeWith(rotate);

        var seen = {};
        hammer.on('panstart panmove panend pinchstart pinchout pinchend rotatestart rotatemove rotateend', function(ev) {
            seen[ev.type] = true;
        });

        // Start 2 fingers horizontally at (40, 100) and (80, 100) [dist=40, center=(60,100), angle=0deg]
        utils.dispatchMultiTouchEvent(el, 'start', [
            {identifier: 1, clientX: 40, clientY: 100, target: el},
            {identifier: 2, clientX: 80, clientY: 100, target: el}
        ]);
        // Translate right (+40px), spread apart (dist ~80, scale ~2), and rotate ~45deg
        utils.dispatchMultiTouchEvent(el, 'move', [
            {identifier: 1, clientX: 70, clientY: 70, target: el},
            {identifier: 2, clientX: 130, clientY: 130, target: el}
        ]);
        var finalTouches = [
            {identifier: 1, clientX: 80, clientY: 60, target: el},
            {identifier: 2, clientX: 160, clientY: 140, target: el}
        ];
        utils.dispatchMultiTouchEvent(el, 'move', finalTouches);
        utils.dispatchMultiTouchEvent(el, 'end', [], finalTouches);

        assert.ok(seen.panstart && seen.panend, 'pan recognized during 2-finger transform');
        assert.ok(seen.pinchstart && seen.pinchout && seen.pinchend, 'pinch recognized during 2-finger transform');
        assert.ok(seen.rotatestart && seen.rotatemove && seen.rotateend, 'rotate recognized during 2-finger transform');
        assert.strictEqual(hammer.session.prevInput, null, 'session clears prevInput after gesture ends');
    });

    QUnit.test('1-finger pan transitions to 2-finger pinch when 2nd finger lands and resumes cleanly on next gesture', function(assert) {
        assert.expect(2);

        hammer = new Hammer(el);
        hammer.get('pinch').set({enable: true, threshold: 0.1});

        var events = [];
        hammer.on('panstart pancancel panend pinchstart pinchout pinchend', function(ev) {
            events.push(ev.type);
        });

        // 1-finger pan starts
        var f1Start = {identifier: 1, clientX: 20, clientY: 50, target: el};
        var f1Moved = {identifier: 1, clientX: 50, clientY: 50, target: el};
        utils.dispatchMultiTouchEvent(el, 'start', [f1Start]);
        utils.dispatchMultiTouchEvent(el, 'move', [f1Moved]);

        // 2nd finger lands -> cancels 1-finger pan, then spreads to pinch out and lifts both
        var f2Start = {identifier: 2, clientX: 90, clientY: 50, target: el};
        var f2Spread = {identifier: 2, clientX: 150, clientY: 50, target: el};
        utils.dispatchMultiTouchEvent(el, 'start', [f1Moved, f2Start], [f2Start]);
        utils.dispatchMultiTouchEvent(el, 'move', [f1Moved, f2Spread], [f2Spread]);
        utils.dispatchMultiTouchEvent(el, 'end', [], [f1Moved, f2Spread]);

        assert.deepEqual(
            events,
            ['panstart', 'pancancel', 'pinchstart', 'pinchout', 'pinchout', 'pinchend'],
            '1-finger pan hands off cleanly to 2-finger pinch'
        );

        // Next 1-finger pan starts cleanly without lingering state
        events = [];
        utils.dispatchTouchEvent(el, 'start', 20, 50);
        utils.dispatchTouchEvent(el, 'move', 60, 50);
        utils.dispatchTouchEvent(el, 'end', 60, 50);
        assert.deepEqual(events, ['panstart', 'panend'], 'subsequent 1-finger pan works cleanly');
    });

    QUnit.test('long press followed by drag (press-and-drag reorder pattern) emits press then pan without pressup', function(assert) {
        var done = assert.async();
        assert.expect(1);

        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Press, {time: 30, threshold: 9}],
                [Hammer.Pan, {threshold: 5}]
            ]
        });

        var events = [];
        hammer.on('press pressup panstart panend', function(ev) {
            events.push(ev.type);
        });

        utils.dispatchTouchEvent(el, 'start', 30, 30);

        setTimeout(function() {
            utils.dispatchTouchEvent(el, 'move', 50, 30);
            utils.dispatchTouchEvent(el, 'move', 90, 30);
            utils.dispatchTouchEvent(el, 'end', 90, 30);
            assert.deepEqual(events, ['press', 'panstart', 'panend'], 'press followed by drag emits press then pan without pressup');
            done();
        }, 55);
    });

    QUnit.test('nested orthogonal containers isolate horizontal carousel pan/swipe from vertical scroll pan', function(assert) {
        assert.expect(4);

        var outer = utils.createHitArea();
        var inner = utils.createHitArea(outer);

        var outerMgr = new Hammer.Manager(outer, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_VERTICAL, threshold: 10}]]
        });
        var innerMgr = new Hammer.Manager(inner, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10}]]
        });

        var outerSeen = {};
        var innerSeen = {};
        outerMgr.on('panstart pandown panend', function(ev) {
            outerSeen[ev.type] = true;
        });
        innerMgr.on('panstart panright panend', function(ev) {
            innerSeen[ev.type] = true;
        });

        try {
            // 1. Horizontal drag on inner triggers only inner horizontal pan
            utils.dispatchTouchEvent(inner, 'start', 20, 20);
            utils.dispatchTouchEvent(inner, 'move', 60, 22);
            utils.dispatchTouchEvent(inner, 'end', 60, 22);
            assert.deepEqual(innerSeen, {panstart: true, panright: true, panend: true}, 'horizontal drag triggers inner horizontal pan');
            assert.deepEqual(outerSeen, {}, 'horizontal drag does not trigger outer vertical pan');

            // 2. Vertical drag on inner bubbles and triggers only outer vertical pan
            innerSeen = {};
            outerSeen = {};
            utils.dispatchTouchEvent(inner, 'start', 20, 20);
            utils.dispatchTouchEvent(inner, 'move', 22, 65);
            utils.dispatchTouchEvent(inner, 'end', 22, 65);
            assert.deepEqual(innerSeen, {}, 'vertical drag does not trigger inner horizontal pan');
            assert.deepEqual(outerSeen, {panstart: true, pandown: true, panend: true}, 'vertical drag triggers outer vertical pan');
        } finally {
            innerMgr.destroy();
            outerMgr.destroy();
        }
    });

    QUnit.test('PointerEventInput end-to-end handles mouse tap, mouse pan, and touch press', function(assert) {
        var done = assert.async();
        assert.expect(3);

        hammer = new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [
                [Hammer.Pan, {threshold: 5}],
                [Hammer.Press, {time: 30}],
                [Hammer.Tap]
            ]
        });

        var log = [];
        hammer.on('tap press panstart panend', function(ev) {
            log.push(ev.type + ':' + ev.pointerType);
        });

        // 1. Mouse click -> tap:mouse
        dispatchPointer(el, 'pointerdown', 1, 'mouse', 20, 20);
        dispatchPointer(window, 'pointerup', 1, 'mouse', 20, 20);
        assert.deepEqual(log, ['tap:mouse'], 'mouse pointerdown/up recognizes tap');

        // 2. Mouse drag -> pan:mouse
        log = [];
        dispatchPointer(el, 'pointerdown', 1, 'mouse', 20, 20);
        dispatchPointer(window, 'pointermove', 1, 'mouse', 50, 20);
        dispatchPointer(window, 'pointerup', 1, 'mouse', 50, 20);
        assert.deepEqual(log, ['panstart:mouse', 'panend:mouse'], 'mouse drag recognizes pan');

        // 3. Touch hold -> press:touch
        log = [];
        dispatchPointer(el, 'pointerdown', 2, 'touch', 40, 40);
        setTimeout(function() {
            dispatchPointer(window, 'pointerup', 2, 'touch', 40, 40);
            assert.deepEqual(log, ['press:touch'], 'touch hold recognizes press via PointerEventInput');
            done();
        }, 55);
    });

    QUnit.test('sequential diverse gestures (tap -> pan -> pinch -> tap) run cleanly on a single Hammer instance', function(assert) {
        assert.expect(4);

        hammer = new Hammer(el);
        hammer.get('pinch').set({enable: true, threshold: 0.1});

        var log = [];
        hammer.on('tap panstart panend pinchstart pinchout pinchend', function(ev) {
            log.push(ev.type);
        });

        // 1. Tap
        utils.dispatchTap(el, 30, 30);
        assert.deepEqual(log, ['tap'], '1st gesture: tap');

        // 2. Pan
        log = [];
        utils.dispatchTouchEvent(el, 'start', 30, 30);
        utils.dispatchTouchEvent(el, 'move', 80, 30);
        utils.dispatchTouchEvent(el, 'end', 80, 30);
        assert.deepEqual(log, ['panstart', 'panend'], '2nd gesture: pan');

        // 3. Pinch
        log = [];
        var f1 = {identifier: 1, clientX: 50, clientY: 50, target: el};
        var f2a = {identifier: 2, clientX: 70, clientY: 50, target: el};
        var f2b = {identifier: 2, clientX: 130, clientY: 50, target: el};
        utils.dispatchMultiTouchEvent(el, 'start', [f1, f2a]);
        utils.dispatchMultiTouchEvent(el, 'move', [f1, f2b]);
        utils.dispatchMultiTouchEvent(el, 'end', [], [f1, f2b]);
        assert.deepEqual(log, ['pinchstart', 'pinchout', 'pinchout', 'pinchend'], '3rd gesture: pinch');

        // 4. Tap again
        log = [];
        utils.dispatchTap(el, 30, 30);
        assert.deepEqual(log, ['tap'], '4th gesture: tap recognizes cleanly after pan and pinch');
    });

    QUnit.test('drag-and-reverse mid-gesture emits both pan directions without false swipe, and drag-then-pause emits pan only', function(assert) {
        assert.expect(4);

        hammer = new Hammer(el);
        var seen = {};
        var swipes = [];
        hammer.on('panstart panright panleft panend', function(ev) {
            seen[ev.type] = true;
        });
        hammer.on('swipe swipeleft swiperight', function(ev) {
            swipes.push(ev.type);
        });

        function feedPt(type, x, y, t) {
            var pt = [{clientX: x, clientY: y}];
            utils.feedInput(hammer, type, pt, pt, {target: el, timeStamp: t});
        }

        // 1. Drag right (+100px) then reverse left (-80px) before releasing -> emits panright then panleft, no false swiperight
        feedPt($H.INPUT_START, 20, 50, 1000);
        feedPt($H.INPUT_MOVE, 60, 50, 1016);
        feedPt($H.INPUT_MOVE, 120, 50, 1032);
        feedPt($H.INPUT_MOVE, 100, 50, 1052);
        feedPt($H.INPUT_MOVE, 75, 50, 1072);
        feedPt($H.INPUT_MOVE, 50, 50, 1092);
        feedPt($H.INPUT_MOVE, 40, 50, 1112);
        feedPt($H.INPUT_END, 40, 50, 1120);

        assert.deepEqual(
            seen,
            {panstart: true, panright: true, panleft: true, panend: true},
            'reversing direction mid-drag emits panright then panleft and panend'
        );
        assert.deepEqual(swipes, [], 'reversing direction before release does not falsely emit swiperight');

        // 2. Fast drag followed by pause (>40ms) before release -> pan only, no phantom swipe
        seen = {};
        swipes = [];
        feedPt($H.INPUT_START, 20, 50, 2000);
        feedPt($H.INPUT_MOVE, 70, 50, 2016);
        feedPt($H.INPUT_MOVE, 130, 50, 2032);
        feedPt($H.INPUT_END, 130, 50, 2120);

        assert.deepEqual(seen, {panstart: true, panright: true, panend: true}, 'drag-then-pause completes pan cleanly');
        assert.deepEqual(swipes, [], 'pausing before release suppresses phantom swipe');
    });

    QUnit.test('mid-drag manager.stop() ignores remaining moves/release and allows next drag to start cleanly', function(assert) {
        assert.expect(2);

        hammer = new Hammer(el);
        var events = [];
        var stopOnMove = true;
        hammer.on('panstart panmove panend', function(ev) {
            events.push(ev.type);
            if (stopOnMove && ev.type === 'panmove') {
                hammer.stop();
            }
        });

        // 1. Drag triggers panstart + panmove -> app calls stop(); later moves & end are ignored
        utils.dispatchTouchEvent(el, 'start', 10, 50);
        utils.dispatchTouchEvent(el, 'move', 35, 50);
        utils.dispatchTouchEvent(el, 'move', 65, 50);
        utils.dispatchTouchEvent(el, 'move', 95, 50);
        utils.dispatchTouchEvent(el, 'end', 95, 50);
        assert.deepEqual(events, ['panstart', 'panmove'], 'remaining moves and release ignored after manager.stop()');

        // 2. Next drag starts fresh with panstart -> panmove -> panend
        events = [];
        stopOnMove = false;
        utils.dispatchTouchEvent(el, 'start', 10, 50);
        utils.dispatchTouchEvent(el, 'move', 35, 50);
        utils.dispatchTouchEvent(el, 'move', 65, 50);
        utils.dispatchTouchEvent(el, 'end', 65, 50);
        assert.deepEqual(events, ['panstart', 'panmove', 'panend'], 'subsequent drag recognizes cleanly after stop()');
    });

    QUnit.test('continuous pinch-out then pinch-in in a single gesture without lifting fingers', function(assert) {
        assert.expect(1);

        hammer = new Hammer(el);
        hammer.get('pinch').set({enable: true, threshold: 0.1});

        var events = [];
        hammer.on('pinchstart pinchout pinchin pinchend', function(ev) {
            if (events[events.length - 1] !== ev.type) {
                events.push(ev.type);
            }
        });

        var f1 = {identifier: 1, clientX: 100, clientY: 100, target: el};
        utils.dispatchMultiTouchEvent(el, 'start', [f1, {identifier: 2, clientX: 140, clientY: 100, target: el}]);
        // Spread apart (dist 40 -> 120, scale 3.0 -> pinchout)
        utils.dispatchMultiTouchEvent(el, 'move', [f1, {identifier: 2, clientX: 220, clientY: 100, target: el}]);
        // Contract tighter than start (dist 120 -> 20, scale 0.5 -> pinchin)
        var f2In = {identifier: 2, clientX: 120, clientY: 100, target: el};
        utils.dispatchMultiTouchEvent(el, 'move', [f1, f2In]);
        utils.dispatchMultiTouchEvent(el, 'end', [], [f1, f2In]);

        assert.deepEqual(
            events,
            ['pinchstart', 'pinchout', 'pinchin', 'pinchend'],
            'pinch transitions smoothly from pinchout to pinchin within one gesture'
        );
    });

    QUnit.test('2-finger pinch hands off to 1-finger pan when second finger lifts mid-gesture', function(assert) {
        assert.expect(2);

        hammer = new Hammer(el);
        hammer.get('pinch').set({enable: true, threshold: 0.1});

        var events = [];
        hammer.on('pinchstart pinchout pinchend panstart panend', function(ev) {
            if (events[events.length - 1] !== ev.type) {
                events.push(ev.type);
            }
        });

        // Start 2-finger pinch and spread out
        var f1 = {identifier: 1, clientX: 50, clientY: 50, target: el};
        var f2Start = {identifier: 2, clientX: 90, clientY: 50, target: el};
        var f2Spread = {identifier: 2, clientX: 150, clientY: 50, target: el};
        utils.dispatchMultiTouchEvent(el, 'start', [f1, f2Start]);
        utils.dispatchMultiTouchEvent(el, 'move', [f1, f2Spread]);

        // Lift finger 2 while keeping finger 1 down -> pinch ends
        utils.dispatchMultiTouchEvent(el, 'end', [f1], [f2Spread]);

        // Continue dragging with remaining finger 1 -> pan starts and ends cleanly
        var f1Drag1 = {identifier: 1, clientX: 80, clientY: 50, target: el};
        var f1Drag2 = {identifier: 1, clientX: 120, clientY: 50, target: el};
        utils.dispatchMultiTouchEvent(el, 'move', [f1Drag1]);
        utils.dispatchMultiTouchEvent(el, 'move', [f1Drag2]);
        utils.dispatchMultiTouchEvent(el, 'end', [], [f1Drag2]);

        assert.deepEqual(
            events,
            ['pinchstart', 'pinchout', 'pinchend', 'panstart', 'panend'],
            'lifting 2nd finger finishes pinch and allows remaining finger to pan'
        );
        assert.strictEqual(hammer.session.prevInput, null, 'session cleans up once final finger lifts');
    });

    QUnit.test('2-finger tap coexists with 1-finger tap and pinch without cross-triggering', function(assert) {
        assert.expect(2);

        hammer = new Hammer.Manager(el, {touchAction: 'none'});
        hammer.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        hammer.add(new Hammer.Tap({event: 'twofingertap', pointers: 2}));
        hammer.add(new Hammer.Tap({event: 'tap', pointers: 1}));

        var events = [];
        hammer.on('tap twofingertap pinchstart', function(ev) {
            events.push(ev.type);
        });

        // 1. Quick 2-finger tap -> emits only twofingertap
        var f1 = {identifier: 1, clientX: 40, clientY: 50, target: el};
        var f2 = {identifier: 2, clientX: 90, clientY: 50, target: el};
        utils.dispatchMultiTouchEvent(el, 'start', [f1, f2]);
        utils.dispatchMultiTouchEvent(el, 'end', [], [f1, f2]);
        assert.deepEqual(events, ['twofingertap'], '2-finger tap does not emit 1-finger tap or pinch');

        // 2. Quick 1-finger tap -> emits only tap
        events = [];
        utils.dispatchTap(el, 40, 50);
        assert.deepEqual(events, ['tap'], '1-finger tap does not emit 2-finger tap');
    });

    QUnit.test('tappable child button inside a swipeable/pannable list container', function(assert) {
        var done = assert.async();
        assert.expect(4);

        var list = utils.createHitArea();
        var button = utils.createHitArea(list);

        var listMgr = new Hammer.Manager(list, {
            recognizers: [
                [Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL, threshold: 10}],
                [Hammer.Swipe, {direction: Hammer.DIRECTION_HORIZONTAL, threshold: 20, velocity: 0.3}, ['pan']]
            ]
        });
        var btnMgr = new Hammer.Manager(button, {
            recognizers: [[Hammer.Tap]]
        });

        var listEvents = {};
        var btnTaps = 0;
        listMgr.on('panstart panleft panend swipe swipeleft', function(ev) {
            listEvents[ev.type] = true;
        });
        btnMgr.on('tap', function() {
            btnTaps++;
        });

        // 1. Tap on child button fires only child tap
        utils.dispatchTap(button, 50, 50);
        assert.equal(btnTaps, 1, 'tap on child fires child tap');
        assert.deepEqual(listEvents, {}, 'tap on child does not trigger parent pan or swipe');

        // 2. Fast leftward swipe starting on child fires parent pan + swipe without child tap
        btnTaps = 0;
        listEvents = {};
        Simulator.gestures.swipe(button, {duration: 60, deltaX: -180, deltaY: 0}, function() {
            assert.equal(btnTaps, 0, 'swipe starting on child does not fire child tap');
            assert.deepEqual(
                listEvents,
                {panstart: true, panleft: true, panend: true, swipe: true, swipeleft: true},
                'swipe starting on child triggers parent pan and swipeleft'
            );
            btnMgr.destroy();
            listMgr.destroy();
            done();
        });
    });

    QUnit.test('dual-thumb simultaneous gestures on independent sibling elements do not interfere', function(assert) {
        assert.expect(2);

        var leftPad = utils.createHitArea();
        var rightPad = utils.createHitArea();

        var leftMgr = new Hammer.Manager(leftPad, {
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
        var rightMgr = new Hammer.Manager(rightPad, {
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });

        var leftEvents = [];
        var rightEvents = [];
        leftMgr.on('panstart panend', function(ev) {
            leftEvents.push(ev.type);
        });
        rightMgr.on('panstart panend', function(ev) {
            rightEvents.push(ev.type);
        });

        try {
            var f1Start = {identifier: 1, clientX: 20, clientY: 20, target: leftPad};
            var f1Move = {identifier: 1, clientX: 60, clientY: 20, target: leftPad};
            var f2Start = {identifier: 2, clientX: 200, clientY: 20, target: rightPad};
            var f2Move = {identifier: 2, clientX: 250, clientY: 20, target: rightPad};

            // Finger 1 starts on leftPad, Finger 2 starts on rightPad, both move and lift independently
            utils.dispatchMultiTouchEvent(leftPad, 'start', [f1Start], [f1Start]);
            utils.dispatchMultiTouchEvent(rightPad, 'start', [f1Start, f2Start], [f2Start]);
            utils.dispatchMultiTouchEvent(leftPad, 'move', [f1Move, f2Start], [f1Move]);
            utils.dispatchMultiTouchEvent(rightPad, 'move', [f1Move, f2Move], [f2Move]);
            utils.dispatchMultiTouchEvent(leftPad, 'end', [f2Move], [f1Move]);
            utils.dispatchMultiTouchEvent(rightPad, 'end', [], [f2Move]);

            assert.deepEqual(leftEvents, ['panstart', 'panend'], 'left control tracks its own finger cleanly');
            assert.deepEqual(rightEvents, ['panstart', 'panend'], 'right control tracks its own finger simultaneously');
        } finally {
            leftMgr.destroy();
            rightMgr.destroy();
        }
    });

    QUnit.test('rapid taps at two distinct positions emit two single taps instead of doubletap', function(assert) {
        assert.expect(1);

        hammer = new Hammer(el);
        var events = [];
        hammer.on('tap doubletap', function(ev) {
            events.push(ev.type);
        });

        utils.dispatchTap(el, 20, 20);
        utils.dispatchTap(el, 150, 20);

        assert.deepEqual(events, ['tap', 'tap'], 'two rapid taps > posThreshold apart fire two single taps and no doubletap');
    });

    QUnit.test('domEvents: true bubbles gesture events to delegated ancestor DOM listeners', function(assert) {
        assert.expect(3);

        var parent = utils.createHitArea();
        var child = utils.createHitArea(parent);
        hammer = new Hammer(child, {domEvents: true});

        var delegated = [];
        var lastGesture = null;
        var onDelegated = function(ev) {
            delegated.push(ev.type);
            lastGesture = ev.gesture;
        };
        parent.addEventListener('tap', onDelegated, false);
        parent.addEventListener('panend', onDelegated, false);

        try {
            utils.dispatchTap(child, 30, 30);
            utils.dispatchTouchEvent(child, 'start', 30, 30);
            utils.dispatchTouchEvent(child, 'move', 80, 30);
            utils.dispatchTouchEvent(child, 'end', 80, 30);

            assert.deepEqual(delegated, ['tap', 'panend'], 'tap and panend bubble to delegated ancestor DOM listener');
            assert.ok(lastGesture && lastGesture.type === 'panend', 'delegated DOM event carries gesture metadata');
            assert.strictEqual(lastGesture && lastGesture.target, child, 'gesture.target points to originating child element');
        } finally {
            parent.removeEventListener('tap', onDelegated, false);
            parent.removeEventListener('panend', onDelegated, false);
        }
    });

    QUnit.test('OS touchcancel mid-gesture cancels active pan and pending press, then recovers on next gesture', function(assert) {
        var done = assert.async();
        assert.expect(3);

        hammer = new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {threshold: 5}],
                [Hammer.Press, {time: 30}],
                [Hammer.Tap]
            ]
        });

        var events = [];
        hammer.on('panstart pancancel panend press tap', function(ev) {
            events.push(ev.type);
        });

        // 1. Active pan cancelled by OS touchcancel
        utils.dispatchTouchEvent(el, 'start', 20, 20);
        utils.dispatchTouchEvent(el, 'move', 50, 20);
        utils.dispatchTouchEvent(el, 'cancel', 50, 20);
        assert.deepEqual(events, ['panstart', 'pancancel'], 'touchcancel emits pancancel for active pan');

        // 2. Pending press cancelled by touchcancel before timer fires
        events = [];
        utils.dispatchTouchEvent(el, 'start', 20, 20);
        utils.dispatchTouchEvent(el, 'cancel', 20, 20);

        setTimeout(function() {
            assert.deepEqual(events, [], 'touchcancel aborts pending press timer');

            // 3. Very next tap and pan recognize cleanly
            utils.dispatchTap(el, 20, 20);
            utils.dispatchTouchEvent(el, 'start', 20, 20);
            utils.dispatchTouchEvent(el, 'move', 60, 20);
            utils.dispatchTouchEvent(el, 'end', 60, 20);
            assert.deepEqual(events, ['tap', 'panstart', 'panend'], 'subsequent tap and pan recover cleanly after touchcancel');
            done();
        }, 60);
    });

    QUnit.test('hybrid TouchMouseInput deduplicates emulated mouse after touch tap then accepts genuine mouse drag', function(assert) {
        assert.expect(2);

        hammer = new Hammer(el, {inputClass: Hammer.TouchMouseInput});
        var events = [];
        hammer.on('tap panstart panend', function(ev) {
            events.push(ev.type + ':' + ev.pointerType);
        });

        function dispatchMouse(target, type, x, y, which) {
            var ev = document.createEvent('Event');
            ev.initEvent(type, true, true);
            ev.clientX = x;
            ev.clientY = y;
            ev.button = 0;
            ev.which = which;
            ev.buttons = which ? 1 : 0;
            target.dispatchEvent(ev);
        }

        // 1. Touch tap at (50, 50) followed by browser-emulated mouse events at (52, 50) -> only 1 touch tap
        utils.dispatchRawTap(el, 50, 50);
        dispatchMouse(el, 'mousedown', 52, 50, 1);
        dispatchMouse(window, 'mouseup', 52, 50, 0);
        assert.deepEqual(events, ['tap:touch'], 'synthetic mouse events near recent touch do not fire duplicate tap');

        // 2. Genuine mouse drag far from touch -> recognizes mouse pan
        events = [];
        dispatchMouse(el, 'mousedown', 200, 50, 1);
        dispatchMouse(window, 'mousemove', 250, 50, 1);
        dispatchMouse(window, 'mouseup', 250, 50, 0);
        assert.deepEqual(events, ['panstart:mouse', 'panend:mouse'], 'genuine mouse drag still recognizes pan');
    });
})();
