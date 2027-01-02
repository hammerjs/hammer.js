(function() {
    var el, el2, manager;

    module('2.0.11 patch fixes & 2.0.x compatibility', {
        setup: function() {
            el = utils.createHitArea();
            el2 = utils.createHitArea();
        },
        teardown: function() {
            if (manager) {
                manager.destroy();
                manager = null;
            }
        }
    });

    test('subclassing Pan, Pinch, Rotate, and Swipe via Hammer.inherit avoids _super recursion', function() {
        function SubPan() { Hammer.Pan.apply(this, arguments); }
        Hammer.inherit(SubPan, Hammer.Pan, {
            emit: function(input) { return Hammer.Pan.prototype.emit.call(this, input); }
        });
        function SubPinch() { Hammer.Pinch.apply(this, arguments); }
        Hammer.inherit(SubPinch, Hammer.Pinch, {
            attrTest: function(input) { return Hammer.Pinch.prototype.attrTest.call(this, input); },
            emit: function(input) { return Hammer.Pinch.prototype.emit.call(this, input); }
        });
        function SubRotate() { Hammer.Rotate.apply(this, arguments); }
        Hammer.inherit(SubRotate, Hammer.Rotate, {
            attrTest: function(input) { return Hammer.Rotate.prototype.attrTest.call(this, input); }
        });
        function SubSwipe() { Hammer.Swipe.apply(this, arguments); }
        Hammer.inherit(SubSwipe, Hammer.Swipe, {
            attrTest: function(input) { return Hammer.Swipe.prototype.attrTest.call(this, input); }
        });

        manager = new Hammer.Manager(el, {recognizers: []});
        var seen = [];
        var sp = manager.add(new SubPan({event: 'subpan', threshold: 1}));
        var sq = manager.add(new SubPinch({event: 'subpinch', threshold: 0.1}));
        var sr = manager.add(new SubRotate({event: 'subrotate', threshold: 5}));
        var ss = manager.add(new SubSwipe({event: 'subswipe', threshold: 10, velocity: 0.3}));
        manager.on('subpanstart subpinchout subrotatestart subswipe', function(ev) {
            seen.push(ev.type);
        });

        var srcEv = {cancelable: true, preventDefault: function() {}};
        sp.recognize({eventType: $H.INPUT_MOVE, pointers: [{}], distance: 20, deltaX: 20, deltaY: 0, direction: Hammer.DIRECTION_RIGHT, srcEvent: srcEv});
        sq.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], scale: 1.5, srcEvent: srcEv});
        sr.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}], rotation: 20, srcEvent: srcEv});
        ss.recognize({eventType: $H.INPUT_END, pointers: [{}], maxPointers: 1, distance: 40, overallVelocity: 1, overallVelocityX: 1, overallVelocityY: 0, offsetDirection: Hammer.DIRECTION_RIGHT, srcEvent: srcEv});

        deepEqual(seen, ['subpanstart', 'subpinchout', 'subrotatestart', 'subswipe'], 'all four subclasses execute without RangeError');
    });

    test('Pinch and Rotate enforce _minPointers: 2 when pointers: 0 and Pinch ignores NaN scale', function() {
        manager = new Hammer.Manager(el, {recognizers: []});
        var pinch = manager.add(new Hammer.Pinch({pointers: 0, threshold: 0.1}));
        var rotate = manager.add(new Hammer.Rotate({pointers: 0, threshold: 5}));
        var events = [];
        manager.on('pinchstart pinchin pinchout rotatestart', function(ev) {
            events.push(ev.type);
        });

        var srcEv = {cancelable: true, preventDefault: function() {}};
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}], scale: 2, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}], rotation: 45, srcEvent: srcEv});
        deepEqual(events, [], '1 pointer rejected even when pointers: 0');

        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}, {}], scale: 1.5, srcEvent: srcEv});
        pinch.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}, {}], scale: NaN, srcEvent: srcEv});
        rotate.recognize({eventType: $H.INPUT_MOVE, pointers: [{}, {}, {}], rotation: 25, srcEvent: srcEv});
        deepEqual(events, ['pinchstart', 'pinchout', 'rotatestart'], '3 pointers accepted and NaN scale does not emit pinchout');
    });

    test('dynamic Manager enable callback syncs touchAction and stops/resets input on transitions', function() {
        el.style.touchAction = 'auto';
        var isEnabled = false;
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.MouseInput,
            touchAction: 'none',
            enable: function() { return isEnabled; },
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
        equal(el.style.touchAction, 'auto', 'inline touch-action untouched while initially disabled');

        isEnabled = true;
        var down = document.createEvent('Event');
        down.initEvent('mousedown', true, true);
        down.button = 0;
        down.which = 1;
        down.clientX = 10;
        down.clientY = 10;
        el.dispatchEvent(down);
        equal(el.style.touchAction, 'none', 'touch-action applied when dynamic enable() flips false -> true');
        strictEqual(manager.input.pressed, true, 'mouse input processed after re-enable');

        isEnabled = false;
        var move = document.createEvent('Event');
        move.initEvent('mousemove', true, true);
        move.button = 0;
        move.which = 1;
        move.clientX = 40;
        move.clientY = 10;
        window.dispatchEvent(move);
        equal(el.style.touchAction, 'auto', 'touch-action restored when dynamic enable() flips true -> false');
        strictEqual(manager.input.pressed, false, 'mouse input reset on disable transition');
    });

    test('MouseInput respects inputTarget, ignores right mouseup, cancels leaked mousedown and window blur/contextmenu/dragstart/visibilitychange', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {
            inputTarget: el2,
            inputClass: Hammer.MouseInput,
            recognizers: []
        });
        manager.on('hammer.input', function(ev) {
            calls.push(ev.eventType);
        });

        function fire(target, type, props) {
            var ev = document.createEvent('Event');
            ev.initEvent(type, true, true);
            for (var k in props) {
                ev[k] = props[k];
            }
            target.dispatchEvent(ev);
            return ev;
        }

        // Old element ignored when inputTarget is el2
        fire(el, 'mousedown', {button: 0, which: 1, clientX: 10, clientY: 10});
        equal(calls.length, 0, 'mousedown on main element ignored when inputTarget differs');

        // Start on el2, right mouseup ignored, second left mousedown cancels leaked drag
        fire(el2, 'mousedown', {button: 0, which: 1, clientX: 10, clientY: 10});
        fire(window, 'mouseup', {button: 2, which: 3, clientX: 15, clientY: 10});
        strictEqual(manager.input.pressed, true, 'right-button mouseup does not end left drag');

        fire(el2, 'mousedown', {button: 0, which: 1, clientX: 20, clientY: 10});
        deepEqual(calls, [$H.INPUT_START, $H.INPUT_CANCEL, $H.INPUT_START], 'leaked left drag emits INPUT_CANCEL before new start');

        // Prevented contextmenu does not cancel; unprevented does
        var preventOnce = function(e) { e.preventDefault(); };
        el2.addEventListener('contextmenu', preventOnce, false);
        fire(el2, 'contextmenu', {});
        el2.removeEventListener('contextmenu', preventOnce, false);
        strictEqual(manager.input.pressed, true, 'defaultPrevented contextmenu does not cancel drag');

        fire(el2, 'contextmenu', {});
        strictEqual(manager.input.pressed, false, 'unprevented contextmenu cancels drag');
        equal(calls[calls.length - 1], $H.INPUT_CANCEL, 'contextmenu emitted INPUT_CANCEL');

        // blur, pagehide, dragstart, visibilitychange(hidden)
        fire(el2, 'mousedown', {button: 0, which: 1, clientX: 10, clientY: 10});
        fire(window, 'blur', {});
        strictEqual(manager.input.pressed, false, 'blur cancels active drag');

        fire(el2, 'mousedown', {button: 0, which: 1, clientX: 10, clientY: 10});
        fire(window, 'pagehide', {});
        strictEqual(manager.input.pressed, false, 'pagehide cancels active drag');

        fire(el2, 'mousedown', {button: 0, which: 1, clientX: 10, clientY: 10});
        fire(window, 'dragstart', {});
        strictEqual(manager.input.pressed, false, 'unprevented dragstart cancels active drag');

        fire(el2, 'mousedown', {button: 0, which: 1, clientX: 10, clientY: 10});
        manager.input.handler({type: 'visibilitychange', target: {visibilityState: 'visible'}});
        strictEqual(manager.input.pressed, true, 'visibilitychange(visible) does not cancel');
        manager.input.handler({type: 'visibilitychange', target: {visibilityState: 'hidden'}});
        strictEqual(manager.input.pressed, false, 'visibilitychange(hidden) cancels active drag');

        // set({inputTarget: null}) restores main element
        calls = [];
        manager.set({inputTarget: null});
        strictEqual(manager.options.inputTarget, el, 'set({inputTarget: null}) restores main element');
        fire(el, 'mousedown', {button: 0, which: 1, clientX: 10, clientY: 10});
        fire(window, 'mouseup', {button: 0, which: 0, clientX: 10, clientY: 10});
        deepEqual(calls, [$H.INPUT_START, $H.INPUT_END], 'restored element receives mouse events');
    });

    test('PointerEventInput handles inputTarget, composite (pointerType, pointerId), pen button/buttons, leaked purge, zeroed pointercancel, and detached lostpointercapture', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {
            inputTarget: el2,
            inputClass: Hammer.PointerEventInput,
            recognizers: []
        });
        var input = manager.input;
        manager.on('hammer.input', function(ev) {
            calls.push({
                type: ev.eventType,
                pointerType: ev.pointerType,
                x: ev.center.x,
                y: ev.center.y,
                count: ev.pointers.length,
                changed: ev.changedPointers.length
            });
        });

        // Composite keying: mouse id=1 and touch id=1 coexist cleanly
        input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, isPrimary: true, clientX: 20, clientY: 30});
        input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'touch', button: 0, buttons: 1, isPrimary: true, clientX: 80, clientY: 90});
        equal(input.store.length, 2, 'mouse id=1 and touch id=1 tracked separately');

        // Zeroed (0, 0) pointercancel preserves last tracked coordinates
        input.handler({type: 'pointercancel', pointerId: 1, pointerType: 'touch', clientX: 0, clientY: 0});
        equal(input.store.length, 1, 'touch id=1 removed while mouse id=1 stays');
        equal(calls[calls.length - 1].type, $H.INPUT_CANCEL, 'zeroed pointercancel emitted INPUT_CANCEL');
        equal(calls[calls.length - 1].x, 50, 'cached touch (80,90) preserved in cancel frame center with mouse (20,30)');

        // Non-primary pen pointerdown ignored; primary pen ends when buttons === 0
        calls = [];
        input.handler({type: 'pointerup', pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, clientX: 20, clientY: 30});
        calls = [];
        input.handler({type: 'pointerdown', pointerId: 5, pointerType: 'pen', button: 2, buttons: 2, isPrimary: true, clientX: 10, clientY: 10});
        equal(calls.length, 0, 'non-primary pen pointerdown ignored');
        input.handler({type: 'pointerdown', pointerId: 5, pointerType: 'pen', button: 0, buttons: 1, isPrimary: true, clientX: 10, clientY: 10});
        input.handler({type: 'pointermove', pointerId: 5, pointerType: 'pen', button: 0, buttons: 0, clientX: 15, clientY: 10});
        deepEqual([calls[0].type, calls[1].type], [$H.INPUT_START, $H.INPUT_END], 'pen pointermove with buttons === 0 ends gesture');

        // Leaked same-type purge on isPrimary pointerdown emits INPUT_CANCEL first
        calls = [];
        input.handler({type: 'pointerdown', pointerId: 10, pointerType: 'touch', button: 0, isPrimary: true, clientX: 10, clientY: 10});
        input.handler({type: 'pointerdown', pointerId: 11, pointerType: 'touch', button: 0, isPrimary: false, clientX: 40, clientY: 10});
        input.handler({type: 'pointerdown', pointerId: 12, pointerType: 'touch', button: 0, isPrimary: true, clientX: 60, clientY: 60});
        equal(calls[2].type, $H.INPUT_CANCEL, 'leaked touch pointers purged with INPUT_CANCEL');
        equal(calls[2].changed, 2, 'both leaked touch pointers included in cancel');
        equal(calls[3].type, $H.INPUT_START, 'new primary pointerdown starts after purge');
        input.reset();

        // Detached lostpointercapture targeting document cancels pointer AND disconnected sibling
        var detachedA = document.createElement('span');
        var detachedB = document.createElement('span');
        calls = [];
        input.handler({type: 'pointerdown', pointerId: 21, pointerType: 'touch', button: 0, target: detachedA, clientX: 30, clientY: 40});
        input.handler({type: 'pointerdown', pointerId: 22, pointerType: 'touch', button: 0, target: detachedB, clientX: 70, clientY: 80});
        input.handler({type: 'lostpointercapture', pointerId: 21, pointerType: 'touch', target: document, buttons: 0, clientX: 0, clientY: 0});
        equal(input.store.length, 0, 'detached lostpointercapture cancels captured pointer and disconnected sibling');
        equal(calls[calls.length - 1].type, $H.INPUT_CANCEL, 'lostpointercapture emitted INPUT_CANCEL');
        equal(calls[calls.length - 1].changed, 2, 'both disconnected pointers released together');
    });

    test('TouchInput evicts leaked targetIds with INPUT_CANCEL, ignores untracked move, sorts ids, and supports closed ShadowRoot multi-slot', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchInput,
            recognizers: []
        });
        var input = manager.input;
        manager.on('hammer.input', function(ev) {
            calls.push({
                type: ev.eventType,
                ids: ev.pointers.map(function(p) { return p.identifier; })
            });
        });

        // Untracked single-finger touchmove ignored
        input.handler({type: 'touchmove', touches: [{identifier: 9, clientX: 10, clientY: 10, target: el}], changedTouches: [{identifier: 9, clientX: 10, clientY: 10, target: el}]});
        equal(calls.length, 0, 'bare untracked single-finger touchmove is ignored');

        // Leaked touchstart evicted with INPUT_CANCEL
        var t1 = {identifier: 1, clientX: 10, clientY: 10, target: el};
        var t2 = {identifier: 2, clientX: 30, clientY: 30, target: el};
        input.handler({type: 'touchstart', touches: [t1], changedTouches: [t1]});
        input.handler({type: 'touchstart', touches: [t2], changedTouches: [t2]});
        deepEqual(calls.map(function(c) { return c.type; }), [$H.INPUT_START, $H.INPUT_CANCEL, $H.INPUT_START], 'leaked touch evicted via INPUT_CANCEL before new start');

        // Numeric identifier sorting on multi-touch (2 before 10)
        var t10 = {identifier: 10, clientX: 50, clientY: 50, target: el};
        input.handler({type: 'touchstart', touches: [t10, t2], changedTouches: [t10]});
        deepEqual(calls[calls.length - 1].ids, [2, 10], 'pointers sorted numerically by identifier');

        // Stale targetId purged when touchend leaves touches empty
        input.targetIds[99] = true;
        input.handler({type: 'touchend', touches: [], changedTouches: [t2, t10]});
        strictEqual(Object.keys(input.targetIds).length, 0, 'stale targetIds purged when touches empties');
        strictEqual(Object.getPrototypeOf(input.targetIds), null, 'targetIds uses null prototype');

        // Closed ShadowRoot with two <slot> elements distributing separate light-DOM children
        if (el.attachShadow) {
            var host = document.createElement('div');
            var lightA = document.createElement('span');
            lightA.setAttribute('slot', 'a');
            var lightB = document.createElement('span');
            lightB.setAttribute('slot', 'b');
            host.appendChild(lightA);
            host.appendChild(lightB);
            document.getElementById('qunit-fixture').appendChild(host);

            var shadow = host.attachShadow({mode: 'closed'});
            var inner = document.createElement('div');
            var slotA = document.createElement('slot');
            slotA.setAttribute('name', 'a');
            var slotB = document.createElement('slot');
            slotB.setAttribute('name', 'b');
            inner.appendChild(slotA);
            inner.appendChild(slotB);
            shadow.appendChild(inner);

            var shadowCalls = [];
            var shadowMgr = new Hammer.Manager(inner, {inputClass: Hammer.TouchInput, recognizers: []});
            shadowMgr.on('hammer.input', function(ev) {
                shadowCalls.push(ev.pointers.length);
            });
            try {
                var s1 = {identifier: 1, clientX: 10, clientY: 10, target: lightA};
                var s2 = {identifier: 2, clientX: 40, clientY: 40, target: lightB};
                shadowMgr.input.handler({
                    type: 'touchstart',
                    target: lightA,
                    touches: [s1, s2],
                    changedTouches: [s1, s2],
                    composedPath: function() { return [lightA, slotA, inner, shadow, host, document.body]; }
                });
                deepEqual(shadowCalls, [2], 'both slotted touches in closed ShadowRoot enrolled');
            } finally {
                shadowMgr.destroy();
            }
        }
    });

    test('SingleTouchInput dedupes bubbled touchstart, isolates sibling starts, and self-heals leaked gestures', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {inputClass: Hammer.SingleTouchInput, recognizers: []});
        manager.on('hammer.input', function(ev) {
            calls.push(ev.eventType);
        });

        var t1 = {identifier: 1, clientX: 10, clientY: 10};
        var t2 = {identifier: 2, clientX: 20, clientY: 20};
        var startEv = {type: 'touchstart', currentTarget: el, touches: [t1], changedTouches: [t1]};
        manager.input.handler(startEv);
        // Same event object bubbled to window must be deduped
        manager.input.handler(startEv);
        deepEqual(calls, [$H.INPUT_START], 'bubbled touchstart deduplicated');

        // Sibling fresh touchstart while leaked started=true cancels leaked session
        manager.input.handler({type: 'touchstart', currentTarget: window, touches: [t2], changedTouches: [t2]});
        deepEqual(calls, [$H.INPUT_START, $H.INPUT_CANCEL], 'sibling fresh touchstart self-heals leaked gesture with INPUT_CANCEL');
        strictEqual(manager.input.started, false, 'started cleared after sibling self-heal');

        // Sibling touchstart when idle is ignored
        manager.input.handler({type: 'touchstart', currentTarget: window, touches: [t2], changedTouches: [t2]});
        equal(calls.length, 2, 'sibling touchstart ignored while idle');
    });

    test('TouchMouseInput prunes timestamps without timers, handles clock rollback, pre-filters compat mousedown, and rolls back on switch throw', function() {
        var origNow = Date.now;
        var origSetTimeout = window.setTimeout;
        var fakeTime = 10000;
        var timeoutsCreated = 0;
        Date.now = function() { return fakeTime; };
        window.setTimeout = function() { timeoutsCreated++; return 0; };

        try {
            var events = [];
            var throwOnCancel = false;
            manager = new Hammer.Manager(el, {inputClass: Hammer.TouchMouseInput, recognizers: []});
            manager.on('hammer.input', function(ev) {
                events.push({type: ev.eventType, pt: ev.pointerType});
                if (throwOnCancel && ev.eventType === $H.INPUT_CANCEL) {
                    throw new Error('cancel boom');
                }
            });

            var tp = {identifier: 7, clientX: 100, clientY: 100, target: el};
            manager.input.touch.handler({type: 'touchstart', touches: [tp], changedTouches: [tp]});
            strictEqual(manager.input.primaryTouch, 7, 'primaryTouch preserved for 2.0.x compat');
            manager.input.touch.handler({type: 'touchend', touches: [], changedTouches: [tp]});
            equal(timeoutsCreated, 0, 'TouchMouseInput creates zero 2500ms setTimeout timers');

            // Start real mouse drag far away, then fire delayed compat mousedown near (100, 100)
            manager.input.mouse.handler({type: 'mousedown', button: 0, which: 1, clientX: 300, clientY: 300});
            manager.input.mouse.handler({type: 'mousedown', button: 0, which: 1, clientX: 105, clientY: 105});
            strictEqual(manager.input.mouse.pressed, true, 'delayed compat mousedown does not cancel active real mouse drag');
            equal(events.filter(function(e) { return e.type === $H.INPUT_CANCEL; }).length, 0, 'no spurious INPUT_CANCEL on compat mousedown');

            // Backward wall-clock jump expires recorded touches cleanly
            fakeTime = 5000;
            manager.input.mouse.handler({type: 'mouseup', button: 0, which: 0, clientX: 300, clientY: 300});
            manager.input.mouse.handler({type: 'mousedown', button: 0, which: 1, clientX: 105, clientY: 105});
            equal(events[events.length - 1].pt, 'mouse', 'backward clock jump prunes stale recorded touches');

            // Throw while cancelling active mouse during Mouse -> Touch switch rolls back child touch state
            throwOnCancel = true;
            var caught = false;
            try {
                manager.input.touch.handler({type: 'touchstart', touches: [tp], changedTouches: [tp]});
            } catch (err) {
                caught = true;
            }
            ok(caught, 'cancel listener error propagated');
            strictEqual(manager.input._touchActiveAt, 0, 'incoming touch rolled back after switch cancel throw');
            strictEqual(Object.keys(manager.input.touch.targetIds).length, 0, 'child TouchInput targetIds cleared on rollback');
        } finally {
            Date.now = origNow;
            window.setTimeout = origSetTimeout;
        }
    });

    test('hammer.input and recognizer cloning isolate center, pointers, and changedPointers', function() {
        manager = new Hammer.Manager(el, {recognizers: [[Hammer.Pan, {threshold: 1}]]});
        var seenPan = null;
        manager.on('hammer.input', function(ev) {
            ev.center.x = 9999;
            ev.pointers.push({clientX: -1, clientY: -1});
            ev.changedPointers.length = 0;
        });
        manager.on('panstart', function(ev) {
            seenPan = {x: ev.center.x, pLen: ev.pointers.length, cLen: ev.changedPointers.length};
        });

        utils.dispatchTouchEvent(el, 'start', 10, 10);
        utils.dispatchTouchEvent(el, 'move', 30, 10);
        deepEqual(seenPan, {x: 30, pLen: 1, cLen: 1}, 'mutating hammer.input payload does not corrupt recognizer input');
    });

    test('Tap rejects boomerang movement and prevents single-session 2-finger doubletap inflation', function() {
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchInput,
            recognizers: [[Hammer.Tap, {threshold: 9}]]
        });
        var tapCount = 0;
        manager.on('tap', function(ev) {
            tapCount++;
            ev.center.x = 9999;
        });

        // Boomerang: start (50,50) -> move (100,50) -> return (51,50) -> end (51,50)
        utils.dispatchTouchEvent(el, 'start', 50, 50);
        utils.dispatchTouchEvent(el, 'move', 100, 50);
        utils.dispatchTouchEvent(el, 'move', 51, 50);
        utils.dispatchTouchEvent(el, 'end', 51, 50);
        equal(tapCount, 0, 'boomerang movement beyond threshold does not fire tap');

        // Clean single tap verifies pCenter was cloned
        utils.dispatchTouchEvent(el, 'start', 50, 50);
        utils.dispatchTouchEvent(el, 'end', 50, 50);
        equal(tapCount, 1, 'clean tap recognized');
        equal(manager.get('tap').pCenter.x, 50, 'mutating emitted ev.center does not corrupt tap.pCenter');

        // 2-finger doubletap must not fire within a single session (2 -> 1 -> 2 -> 1)
        var dtCount = 0;
        var dt = new Hammer.Tap({event: 'dt2', pointers: 2, taps: 2});
        manager.add(dt);
        manager.on('dt2', function() { dtCount++; });
        var f1 = {identifier: 1, clientX: 50, clientY: 50, target: el};
        var f2 = {identifier: 2, clientX: 70, clientY: 50, target: el};
        var f3 = {identifier: 3, clientX: 50, clientY: 50, target: el};
        manager.input.handler({type: 'touchstart', touches: [f1, f2], changedTouches: [f1, f2]});
        manager.input.handler({type: 'touchend', touches: [f2], changedTouches: [f1]});
        manager.input.handler({type: 'touchstart', touches: [f2, f3], changedTouches: [f3]});
        manager.input.handler({type: 'touchend', touches: [f2], changedTouches: [f3]});
        manager.input.handler({type: 'touchend', touches: [], changedTouches: [f2]});
        equal(dtCount, 0, '2->1->2->1 within one session does not double-count as 2-finger doubletap');

        // Detached emit safe
        manager.remove(dt);
        dt.state = $H.STATE_RECOGNIZED;
        dt.emit();
        ok(true, 'detached Tap.emit does not throw');
    });

    asyncTest('Press suppresses orphan pressup after boomerang and cancels deferred timer on disable or new session', function() {
        expect(4);
        var events = [];
        var allowPress = true;
        manager = new Hammer.Manager(el, {
            recognizers: [[Hammer.Press, {
                time: 20,
                threshold: 9,
                enable: function() {
                    return allowPress;
                }
            }]]
        });
        var press = manager.get('press');
        manager.on('press pressup', function(ev) {
            events.push(ev.type);
        });

        // Boomerang: start -> move far -> return -> end after time
        var srcEv = {cancelable: true, preventDefault: function() {}};
        press.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
        press.recognize({eventType: $H.INPUT_MOVE, pointers: [{}], distance: 40, deltaTime: 5, srcEvent: srcEv});
        press.recognize({eventType: $H.INPUT_MOVE, pointers: [{}], distance: 1, deltaTime: 10, srcEvent: srcEv});
        press.recognize({eventType: $H.INPUT_END, pointers: [{}], distance: 1, deltaTime: 50, srcEvent: srcEv});
        deepEqual(events, [], 'boomerang movement suppresses orphan pressup');

        // Detached emit safe
        var orphanPress = new Hammer.Press();
        orphanPress.state = $H.STATE_RECOGNIZED;
        orphanPress.emit();
        ok(true, 'detached Press.emit does not throw');

        // Dynamic enable() turning false cancels deferred emit
        press.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
        allowPress = false;
        setTimeout(function() {
            deepEqual(events, [], 'deferred Press timer fails when enable() turns false');
            allowPress = true;
            // New session invalidates previous pending timer
            press.recognize({eventType: $H.INPUT_START, pointers: [{}], distance: 0, deltaTime: 0, srcEvent: srcEv});
            manager.session = {};
            setTimeout(function() {
                deepEqual(events, [], 'stale Press timer does not emit in a newer session');
                start();
            }, 40);
        }, 40);
    });

    test('multi-touch rotation unwraps continuously across +-180 deg, rebases 3->2, and invalidates recycled IDs', function() {
        manager = new Hammer.Manager(el, {inputClass: Hammer.TouchInput, recognizers: []});
        var rotations = [];
        var scales = [];
        manager.on('hammer.input', function(ev) {
            rotations.push(ev.rotation);
            scales.push(ev.scale);
        });

        var input = manager.input;
        // Start with vector p1 -> p0 near +170 deg (p0 left-down, p1 right-up)
        function pair(deg, radius) {
            var rad = deg * Math.PI / 180;
            var dx = Math.cos(rad) * radius;
            var dy = Math.sin(rad) * radius;
            return [
                {identifier: 1, clientX: 100 + dx, clientY: 100 + dy, target: el},
                {identifier: 2, clientX: 100 - dx, clientY: 100 - dy, target: el}
            ];
        }
        var pStart = pair(170, 50);
        input.handler({type: 'touchstart', touches: pStart, changedTouches: pStart});
        var pCross = pair(-170, 50); // +20 deg clockwise across +-180 boundary
        input.handler({type: 'touchmove', touches: pCross, changedTouches: pCross});
        ok(Math.abs(rotations[1] - 20) < 0.5, 'rotation unwrapped across +-180 (+20 deg, not -340 deg): ' + rotations[1]);

        // Scale to 2x, add 3rd finger, lift finger 1 -> 3->2 rebase preserves scale ~2 and rotation ~20
        var pScaled = pair(-170, 100);
        input.handler({type: 'touchmove', touches: pScaled, changedTouches: pScaled});
        var f3 = {identifier: 3, clientX: 250, clientY: 250, target: el};
        input.handler({type: 'touchstart', touches: [pScaled[0], pScaled[1], f3], changedTouches: [f3]});
        input.handler({type: 'touchend', touches: [pScaled[1], f3], changedTouches: [pScaled[0]]});
        input.handler({type: 'touchmove', touches: [pScaled[1], f3], changedTouches: [f3]});
        ok(Math.abs(scales[scales.length - 1] - 2) < 0.05, '3->2 rebase keeps accumulated scale (~2): ' + scales[scales.length - 1]);
        ok(Math.abs(rotations[rotations.length - 1] - 20) < 0.5, '3->2 rebase keeps accumulated rotation (~20): ' + rotations[rotations.length - 1]);

        // AOSP recycled ID invalidation: lift id=2 and immediately reuse id=2 at different position while 3rd finger stays
        var f4 = {identifier: 4, clientX: 400, clientY: 100, target: el};
        input.handler({type: 'touchstart', touches: [pScaled[1], f3, f4], changedTouches: [f4]});
        input.handler({type: 'touchend', touches: [f3, f4], changedTouches: [pScaled[1]]});
        strictEqual(manager.session.firstMultiple.p0, undefined, 'primary pair p0 invalidated when primary pointer lifted in 3->2');
        var f2Recycled = {identifier: 2, clientX: 10, clientY: 10, target: el};
        input.handler({type: 'touchstart', touches: [f2Recycled, f3, f4], changedTouches: [f2Recycled]});
        ok(Math.abs(scales[scales.length - 1] - 2) < 0.05, 'recycled primary ID rebases instead of jumping scale');
    });

    test('TouchAction restores inline style on destroy, snapshots compute(), handles null/proto values, and resists form DOM clobbering', function() {
        el.style.touchAction = 'manipulation';
        manager = new Hammer.Manager(el, {touchAction: 'none', recognizers: []});
        equal(el.style.touchAction, 'none', 'touch-action applied');
        manager.destroy();
        equal(el.style.touchAction, 'manipulation', 'inline touch-action restored on destroy()');

        // Self-removing recognizer inside compute() enable callback
        manager = new Hammer.Manager(el, {touchAction: 'compute', recognizers: []});
        var remover = new Hammer.Pan({
            event: 'panA',
            enable: function(rec) {
                manager.remove(rec);
                return true;
            }
        });
        var survivor = new Hammer.Pan({event: 'panB', direction: Hammer.DIRECTION_HORIZONTAL});
        manager.recognizers.push(remover, survivor);
        remover.manager = manager;
        survivor.manager = manager;
        equal(manager.touchAction.compute(), 'pan-y', 'compute() skips self-removed recognizer and visits survivor');

        // Null-safe normalize + null-proto TOUCH_ACTION_MAP
        manager.touchAction.set(null);
        strictEqual(manager.touchAction.actions, '', 'null touchAction normalizes to empty string');
        manager.touchAction.set('  PAN-X   PAN-Y  ');
        equal(manager.touchAction.actions, 'pan-x pan-y', 'extra whitespace collapsed and lowercased');
        strictEqual(Object.getPrototypeOf($H.TOUCH_ACTION_MAP), null, 'TOUCH_ACTION_MAP uses null prototype');
        strictEqual($H.prefixed(el.style, ''), undefined, 'prefixed rejects empty string');
        strictEqual($H.prefixed(el.style, 'toString'), undefined, 'prefixed rejects Object.prototype keys');

        // <form><input name="style"> DOM clobbering
        var form = document.createElement('form');
        var clobber = document.createElement('input');
        clobber.setAttribute('name', 'style');
        form.appendChild(clobber);
        document.getElementById('qunit-fixture').appendChild(form);
        var formMgr = new Hammer.Manager(form, {touchAction: 'none', recognizers: []});
        formMgr.destroy();
        ok(true, 'form with <input name="style"> does not throw in Manager or TouchAction');

        // merge emits single deprecation warning (not double)
        var origWarn = console.warn;
        var warnCount = 0;
        console.warn = function() { warnCount++; };
        try {
            var merged = Hammer.merge({a: 1}, {a: 2, b: 3});
            deepEqual(merged, {a: 1, b: 3}, 'merge preserves existing keys');
            equal(warnCount, 1, 'merge emits only one deprecation warning');
        } finally {
            console.warn = origWarn;
        }
    });

    test('hasParent traverses open ShadowRoot and slotted Element/Text nodes', function() {
        if (!el.attachShadow) {
            ok(true, 'ShadowRoot unsupported in environment');
            return;
        }
        var host = document.createElement('div');
        var lightSpan = document.createElement('span');
        var textNode = document.createTextNode('hi');
        lightSpan.appendChild(textNode);
        host.appendChild(lightSpan);
        document.getElementById('qunit-fixture').appendChild(host);

        var shadow = host.attachShadow({mode: 'open'});
        var wrapper = document.createElement('div');
        var slot = document.createElement('slot');
        wrapper.appendChild(slot);
        shadow.appendChild(wrapper);

        ok($H.hasParent(lightSpan, wrapper), 'slotted Element recognized inside shadow wrapper');
        ok($H.hasParent(textNode, wrapper), 'Text node inside slotted Element recognized inside shadow wrapper');
        ok($H.hasParent(wrapper, host), 'shadow descendant recognized inside ShadowRoot host');
    });

    test('Manager handles isFinal throw cleanup, strict get(), explicit undefined options, mid-emit off(), self-links, and moving recognizers', function() {
        manager = new Hammer.Manager(el, {touchAction: undefined, recognizers: []});
        equal(manager.options.touchAction, 'compute', 'explicit touchAction: undefined falls back to default compute');
        manager.set({touchAction: 'none'});
        manager.set({touchAction: undefined});
        equal(manager.options.touchAction, 'compute', 'set({touchAction: undefined}) restores default compute');

        var pan = manager.add(new Hammer.Pan({threshold: 1}));
        strictEqual(manager.get(null), null, 'get(null) returns null');
        strictEqual(manager.get(123), null, 'get(123) returns null');
        strictEqual(manager.get(undefined), null, 'get(undefined) returns null');

        // Self-links rejected
        pan.recognizeWith(pan);
        pan.requireFailure(pan);
        strictEqual(Object.keys(pan.simultaneous).length, 0, 'recognizeWith rejects self-link');
        strictEqual(pan.requireFail.length, 0, 'requireFailure rejects self-link');

        // Null-proto maps
        strictEqual(Object.getPrototypeOf(manager.handlers), null, 'manager.handlers uses null prototype');
        strictEqual(Object.getPrototypeOf(manager.oldCssProps), null, 'manager.oldCssProps uses null prototype');
        strictEqual(Object.getPrototypeOf(pan.simultaneous), null, 'recognizer.simultaneous uses null prototype');

        // Throwing preventDefault on isFinal clears session.prevented and resets recognizers
        pan.state = $H.STATE_BEGAN;
        manager.session.prevented = true;
        var threw = false;
        try {
            manager.recognize({
                eventType: $H.INPUT_END,
                isFinal: true,
                pointers: [{}],
                srcEvent: {cancelable: true, preventDefault: function() { throw new Error('pd boom'); }}
            });
        } catch (err) {
            threw = true;
        }
        ok(threw, 'preventDefault error propagated');
        strictEqual(manager.session.prevented, false, 'session.prevented cleared on isFinal throw');
        equal(pan.state, $H.STATE_POSSIBLE, 'recognizer reset to STATE_POSSIBLE on isFinal throw');

        // Mid-emit off() prevents removed sibling handler from firing
        var fired = [];
        var second = function() { fired.push('second'); };
        manager.on('custom', function() {
            fired.push('first');
            manager.off('custom', second);
        });
        manager.on('custom', second);
        manager.emit('custom', {srcEvent: {preventDefault: function() {}}});
        deepEqual(fired, ['first'], 'handler removed mid-emit is not invoked');

        // Moving recognizer between managers detaches from original manager
        var mgr2 = new Hammer.Manager(el2, {recognizers: []});
        mgr2.add(pan);
        strictEqual(manager.recognizers.length, 0, 'old manager lost moved recognizer');
        strictEqual(pan.manager, mgr2, 'moved recognizer points to new manager');
        mgr2.destroy();
    });

    test('preserves 2.0.x public contracts and defaults', function() {
        equal(Hammer.Swipe.prototype.defaults.threshold, 10, 'Swipe.defaults.threshold stays 10');
        equal(Hammer.defaults.preset.length, 7, 'Hammer.defaults.preset stays 7 recognizers');
        strictEqual(Hammer.QuickScale, undefined, 'no QuickScale export on 2.0.11');
        strictEqual(Hammer.STATE_PENDING, undefined, 'no STATE_PENDING export on 2.0.11');
        strictEqual(typeof Hammer.Tap.prototype.failTimeout, 'function', 'Tap.prototype.failTimeout preserved');

        var tap = new Hammer.Tap();
        strictEqual(tap.pTime, false, 'Tap.pTime defaults to false');
        deepEqual(tap.getTouchAction(), ['manipulation'], 'Tap.getTouchAction returns ["manipulation"]');

        var pan = new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL});
        strictEqual(pan.pX, null, 'Pan.pX preserved');
        strictEqual(pan.pY, null, 'Pan.pY preserved');

        manager = new Hammer.Manager(el, {recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL}]]});
        equal(manager.touchAction.actions, 'pan-y', 'horizontal Pan computes "pan-y"');
        strictEqual(manager.on(undefined, function() {}), undefined, 'on(undefined, fn) returns undefined');
        strictEqual(manager.off(undefined), undefined, 'off(undefined) returns undefined');

        var userSelectProp = $H.prefixed(el.style, 'userSelect');
        if (userSelectProp) {
            strictEqual(typeof manager.oldCssProps[userSelectProp], 'string', 'oldCssProps stores plain string values');
        }

        deepEqual($H.getCenter([{clientX: 10.4, clientY: 20.6}]), {x: 10, y: 21}, 'getCenter returns integer rounded coords');
        strictEqual($H.POINTER_INPUT_MAP.pointerout, $H.INPUT_CANCEL, 'pointerout maps to INPUT_CANCEL');
    });

    test('PointerEventInput keeps a touch gesture on long press contextmenu', function() {
        manager = new Hammer.Manager(el, {inputClass: Hammer.PointerEventInput, recognizers: [[Hammer.Pan]]});
        var events = [];
        manager.on('panstart pancancel panend', function(ev) {
            events.push(ev.type);
        });
        function fire(type, x) {
            manager.input.handler({type: type, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0,
                buttons: 1, clientX: x, clientY: 10, target: el, preventDefault: function() {}});
        }

        fire('pointerdown', 10);
        fire('contextmenu', 10);
        fire('pointermove', 60);
        fire('pointerup', 60);
        deepEqual(events, ['panstart', 'panend']);
    });
})();
