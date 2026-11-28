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

        // 1. Slow horizontal drag -> pan only (no swipe, no tap)
        Simulator.gestures.pan(el, {duration: 200, deltaX: 40, deltaY: 0}, function() {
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
})();
