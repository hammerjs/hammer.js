(function() {
    var el,
        hammer;

    function setupTapDoubleTap(doubleTapFirst) {
        var counts = {tap: 0, doubletap: 0};
        hammer = new Hammer.Manager(el, {touchAction: 'none'});

        var tap = new Hammer.Tap();
        var doubleTap = new Hammer.Tap({event: 'doubletap', taps: 2});

        hammer.add(doubleTapFirst ? [doubleTap, tap] : [tap, doubleTap]);
        hammer.on('tap', function() {
            counts.tap++;
        });
        hammer.on('doubletap', function() {
            counts.doubletap++;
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

        var panCount = 0;
        var pinchCount = 0;

        hammer = new Hammer.Manager(el, {touchAction: 'none'});
        hammer.add(new Hammer.Pan({threshold: 5, pointers: 2}));

        var pinch = new Hammer.Pinch({threshold: 0, pointers: 2});
        hammer.add(pinch);
        pinch.recognizeWith(hammer.get('pan'));

        hammer.on('panend', function() {
            panCount++;
        });
        hammer.on('pinchend', function() {
            pinchCount++;
        });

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
        assert.equal(panCount, 1);
        assert.equal(pinchCount, 1);

        // Only pan recognized after dropping recognizeWith
        pinch.dropRecognizeWith(hammer.get('pan'));
        executeGesture();
        assert.equal(panCount, 2);
        assert.equal(pinchCount, 1);
    });

    QUnit.test('the first gesture should block the following gestures unless simultaneous or disabled (Tap & DoubleTap)', function(assert) {
        assert.expect(6);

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
    });

    QUnit.test('the first gesture should block the following gestures (DoubleTap & Tap)', function(assert) {
        assert.expect(4);

        var ctx = setupTapDoubleTap(true);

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
})();
