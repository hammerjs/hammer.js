(function() {
    var el,
        hammer;

    function setupTapDoubleTap(doubleTapFirst) {
        if (hammer) {
            hammer.destroy();
        }
        var counts = {tap: 0, doubletap: 0};
        hammer = new Hammer.Manager(el, {touchAction: 'none'});

        var tap = new Hammer.Tap();
        var doubleTap = new Hammer.Tap({event: 'doubletap', taps: 2});

        hammer.add(doubleTapFirst ? [doubleTap, tap] : [tap, doubleTap]);
        hammer.on('tap doubletap', function(ev) {
            counts[ev.type]++;
        });

        return {counts: counts, tap: tap, doubleTap: doubleTap};
    }

    QUnit.module('Simultaneous recognition', {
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

    QUnit.test('should pinch and pan simultaneously be recognized when enabled', function(assert) {
        assert.expect(4);

        hammer = new Hammer.Manager(el, {touchAction: 'none'});
        hammer.add(new Hammer.Pan({threshold: 5, pointers: 2}));

        var pinch = hammer.add(new Hammer.Pinch({threshold: 0, pointers: 2}));
        pinch.recognizeWith(hammer.get('pan'));

        var panEnds = utils.recordEvents(hammer, 'panend');
        var pinchEnds = utils.recordEvents(hammer, 'pinchend');

        function executeGesture() {
            utils.dispatchMultiTouchEvent(el, 'start', [
                {clientX: 0, clientY: 10, identifier: 0, target: el},
                {clientX: 10, clientY: 10, identifier: 1, target: el}
            ]);
            utils.dispatchMultiTouchEvent(el, 'move', [
                {clientX: 10, clientY: 20, identifier: 0, target: el},
                {clientX: 20, clientY: 20, identifier: 1, target: el}
            ]);
            var finalTouches = [
                {clientX: 20, clientY: 30, identifier: 0, target: el},
                {clientX: 40, clientY: 30, identifier: 1, target: el}
            ];
            utils.dispatchMultiTouchEvent(el, 'move', finalTouches);
            utils.dispatchMultiTouchEvent(el, 'end', finalTouches);
        }

        // Both gestures recognized when recognizeWith is active
        executeGesture();
        assert.equal(panEnds.length, 1);
        assert.equal(pinchEnds.length, 1);

        // Only pan recognized after dropping recognizeWith
        pinch.dropRecognizeWith(hammer.get('pan'));
        executeGesture();
        assert.equal(panEnds.length, 2);
        assert.equal(pinchEnds.length, 1);
    });

    QUnit.test('first gesture blocks following gestures unless simultaneous or disabled (both Tap/DoubleTap orders)', function(assert) {
        assert.expect(10);

        // 1. Tap registered before DoubleTap
        var ctx = setupTapDoubleTap(false);
        utils.dispatchTap(el, 0, 10, 2);
        assert.equal(ctx.counts.tap, 2, 'on a double tap gesture, the tap gesture is recognized twice');
        assert.equal(ctx.counts.doubletap, 0, 'double tap is blocked when prior tap does not recognizeWith it');

        ctx.doubleTap.recognizeWith(ctx.tap);
        utils.dispatchTap(el, 0, 10, 2);
        assert.equal(ctx.counts.tap, 4);
        assert.equal(ctx.counts.doubletap, 1, 'tap & doubleTap recognize simultaneously when configured');

        ctx.doubleTap.dropRecognizeWith(ctx.tap);
        ctx.tap.set({enable: false});
        utils.dispatchTap(el, 0, 10, 2);
        assert.equal(ctx.counts.tap, 4, 'disabled tap recognizer does not fire');
        assert.equal(ctx.counts.doubletap, 2, 'disabled tap recognizer does not block doubleTap');

        // 2. DoubleTap registered before Tap
        ctx = setupTapDoubleTap(true);
        utils.dispatchTap(el, 0, 10, 2);
        assert.equal(ctx.counts.doubletap, 1, 'double tap is recognized');
        assert.equal(ctx.counts.tap, 1, 'first tap is detected; second tap is claimed by doubletap');

        ctx.doubleTap.recognizeWith(ctx.tap);
        ctx.counts.doubletap = 0;
        ctx.counts.tap = 0;
        utils.dispatchTap(el, 0, 10, 2);
        assert.equal(ctx.counts.doubletap, 1);
        assert.equal(ctx.counts.tap, 2, 'tap & doubleTap recognize simultaneously when configured');
    });

    QUnit.test('enforces pairwise recognizeWith for 3+ recognizers and drops simultaneous links symmetrically', function(assert) {
        hammer = new Hammer.Manager(el, {touchAction: 'none'});
        var panA = hammer.add(new Hammer.Pan({event: 'panA', threshold: 5}));
        var panB = hammer.add(new Hammer.Pan({event: 'panB', threshold: 5}));
        var panC = hammer.add(new Hammer.Pan({event: 'panC', threshold: 5}));

        // A <-> B and A <-> C, but NOT B <-> C
        panA.recognizeWith(panB);
        panA.recognizeWith(panC);
        var starts = utils.recordEvents(hammer, 'panAstart panBstart panCstart');

        utils.feedPoint(hammer, $H.INPUT_START, 0, 0, {target: el, timeStamp: 10});
        utils.feedPoint(hammer, $H.INPUT_MOVE, 20, 0, {target: el, timeStamp: 20});
        assert.deepEqual(starts, ['panAstart', 'panBstart'], 'panC is blocked because panB is active and not simultaneous with panC');
        utils.feedPoint(hammer, $H.INPUT_END, 20, 0, {target: el, timeStamp: 30});

        // Symmetric dropRecognizeWith removes both directions and permits clean re-linking
        panA.dropRecognizeWith(panB);
        assert.equal(panA.canRecognizeWith(panB), false, 'link removed from panA');
        assert.equal(panB.canRecognizeWith(panA), false, 'link symmetrically removed from panB');

        panB.recognizeWith(panA);
        assert.equal(panA.canRecognizeWith(panB), true, 're-linking from partner restores panA link');
        assert.equal(panB.canRecognizeWith(panA), true, 're-linking from partner restores panB link');
    });
})();
