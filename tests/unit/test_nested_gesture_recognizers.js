(function() {
    var managers;

    function track(mgr) {
        managers.push(mgr);
        return mgr;
    }

    function createNestedPair(childRec, parentRecs) {
        var parent = utils.createHitArea();
        var child = utils.createHitArea(parent);
        var hammerParent = track(new Hammer.Manager(parent, {touchAction: 'none'}));
        var hammerChild = track(new Hammer.Manager(child, {touchAction: 'none'}));

        hammerChild.add(childRec);
        hammerParent.add(parentRecs);
        return {parent: parent, child: child, hammerParent: hammerParent, hammerChild: hammerChild};
    }

    QUnit.module('Nested gesture recognizers', {
        beforeEach: function() {
            managers = [];
        },
        afterEach: function() {
            while (managers.length) {
                managers.pop().destroy();
            }
        }
    });

    QUnit.test('Tap Child + Pan/Swipe Parent: tap fires only on child; pan/swipe fires only on parent', function(assert) {
        var done = assert.async();
        assert.expect(4);

        var pan = new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5, pointers: 1});
        var swipe = new Hammer.Swipe({direction: Hammer.DIRECTION_HORIZONTAL, threshold: 20, velocity: 0.3});
        swipe.recognizeWith(pan);
        var rig = createNestedPair(new Hammer.Tap(), [pan, swipe]);

        var childTaps = utils.recordEvents(rig.hammerChild, 'tap');
        var parentEvents = utils.recordEvents(rig.hammerParent, 'tap panstart panleft panend swipe swipeleft');

        // 1. Tap on child fires only child tap
        utils.dispatchTap(rig.child, 50, 50);
        assert.deepEqual(childTaps, ['tap'], 'tap on child fires child tap');
        assert.deepEqual(parentEvents, [], 'tap on child does not trigger parent tap, pan, or swipe');

        // 2. Fast leftward swipe starting on child fires parent pan + swipe without child tap
        childTaps.length = 0;
        Simulator.gestures.swipe(rig.child, {duration: 60, deltaX: -180, deltaY: 0}, function() {
            assert.deepEqual(childTaps, [], 'swipe/pan starting on child does not fire child tap');
            assert.ok(
                parentEvents.indexOf('panstart') !== -1 &&
                parentEvents.indexOf('panend') !== -1 &&
                parentEvents.indexOf('swipe') !== -1 &&
                parentEvents.indexOf('swipeleft') !== -1,
                'swipe/pan starting on child triggers parent pan and swipeleft'
            );
            done();
        });
    });

    QUnit.test('Press Child + Pan Parent: press stays on child, and press followed by pan fires both', function(assert) {
        var done = assert.async();
        assert.expect(4);

        var period = 40;
        var pressOnly = createNestedPair(new Hammer.Press({time: period}), [new Hammer.Pan({threshold: 5, pointers: 1})]);
        var pressAndPan = createNestedPair(new Hammer.Press({time: period}), [new Hammer.Pan({threshold: 5, pointers: 1})]);

        var childPress1 = utils.recordEvents(pressOnly.hammerChild, 'press');
        var parentPress1 = utils.recordEvents(pressOnly.hammerParent, 'press');
        var childPress2 = utils.recordEvents(pressAndPan.hammerChild, 'press');
        var parentPan2 = utils.recordEvents(pressAndPan.hammerParent, 'panend');

        utils.dispatchTouchEvent(pressOnly.child, 'start', 0, 10, 10);
        utils.dispatchTouchEvent(pressAndPan.child, 'start', 0, 10, 20);

        setTimeout(function() {
            utils.dispatchTouchEvent(pressAndPan.child, 'move', 10, 10, 20);
            utils.dispatchTouchEvent(pressAndPan.child, 'move', 20, 10, 20);
            utils.dispatchTouchEvent(pressAndPan.child, 'move', 30, 10, 20);
            utils.dispatchTouchEvent(pressAndPan.child, 'end', 30, 10, 20);

            assert.deepEqual(childPress1, ['press'], 'press fires on child');
            assert.deepEqual(parentPress1, [], 'press does not fire on parent');
            assert.deepEqual(childPress2, ['press'], 'press fires on child before pan');
            assert.deepEqual(parentPan2, ['panend'], 'pan fires on parent after child press');
            done();
        }, period + 30);
    });
})();
