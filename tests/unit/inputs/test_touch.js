(function() {
    var el, manager;

    QUnit.module('Input: TouchInput', {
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

    QUnit.test('isolates touches by target, retains detached children, and resets leaked targetIds', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.TouchInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointers: data.pointers, changed: data.changedPointers});
        });

        try {
            var otherEl = document.createElement('div');
            var childEl = document.createElement('span');
            el.appendChild(childEl);

            // Foreign touchend ignored
            var foreignTouch = {identifier: 999, clientX: 5, clientY: 5, target: otherEl};
            input.handler({type: 'touchend', touches: [], changedTouches: [foreignTouch]});
            assert.equal(calls.length, 0, 'touchend for untracked identifier does not invoke callback');

            // Multi-touch with one touch on child of target and one on unrelated element
            var ownTouch = {identifier: 1, clientX: 20, clientY: 20, target: childEl};
            var otherTouch = {identifier: 2, clientX: 80, clientY: 80, target: otherEl};
            input.handler({type: 'touchstart', touches: [ownTouch, otherTouch], changedTouches: [ownTouch, otherTouch]});
            assert.equal(calls.length, 1, 'touchstart dispatches for touch on target subtree');
            assert.equal(calls[0].pointers.length, 1, 'only target touch included in pointers');
            assert.equal(calls[0].pointers[0].identifier, 1, 'foreign element touch filtered out');

            // Already-tracked touch retained when its child target is detached mid-gesture
            calls = [];
            var t1 = {identifier: 10, clientX: 20, clientY: 20, target: childEl};
            var t2 = {identifier: 11, clientX: 60, clientY: 60, target: el};
            input.handler({type: 'touchstart', touches: [t1, t2], changedTouches: [t1, t2]});
            el.removeChild(childEl);
            input.handler({type: 'touchmove', touches: [t1, t2], changedTouches: [t2]});
            assert.equal(calls[1].pointers.length, 2, 'tracked touch on detached child stays in pointers during touchmove');

            // Fresh single-finger touchstart purges leaked targetIds; simultaneous multi-touch retains existing
            var s1 = {identifier: 21, clientX: 10, clientY: 10, target: el};
            var s2 = {identifier: 22, clientX: 20, clientY: 20, target: el};
            var s3 = {identifier: 23, clientX: 30, clientY: 30, target: el};
            input.handler({type: 'touchstart', touches: [s1], changedTouches: [s1]});
            assert.equal(input.targetIds[21], true, 'initial touch id tracked');
            input.handler({type: 'touchstart', touches: [s2], changedTouches: [s2]});
            assert.equal(input.targetIds[21], undefined, 'leaked touch id purged on fresh single touchstart');
            assert.equal(input.targetIds[22], true, 'new touch id tracked');
            input.handler({type: 'touchstart', touches: [s2, s3], changedTouches: [s3]});
            assert.equal(input.targetIds[22], true, 'existing touch id retained during multi-touch start');
            assert.equal(input.targetIds[23], true, 'second touch id tracked');
        } finally {
            input.destroy();
        }
    });

    QUnit.test('tracks 2+ finger touches on DOM elements when attached to window', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(window, {recognizers: []});
        var input = new $H.TouchInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointersLen: data.pointers.length});
        });

        try {
            var w1 = {identifier: 1, clientX: 20, clientY: 20, target: el};
            var w2 = {identifier: 2, clientX: 80, clientY: 80, target: el};
            input.handler({type: 'touchstart', touches: [w1], changedTouches: [w1]});
            input.handler({type: 'touchstart', touches: [w1, w2], changedTouches: [w2]});
            input.handler({type: 'touchmove', touches: [w1, w2], changedTouches: [w1, w2]});
            assert.equal(calls.length, 3, 'all 1-finger and 2-finger events dispatched when TouchInput target is window');
            assert.equal(calls[1].pointersLen, 2, 'second finger tracked on window TouchInput');
            assert.equal(calls[2].pointersLen, 2, '2-finger touchmove retains both pointers on window TouchInput');
        } finally {
            input.destroy();
        }
    });
})();
