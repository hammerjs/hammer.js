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

    QUnit.test('ignores unmapped event types while touches are active', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.TouchInput(manager, function(mgr, type) {
            calls.push(type);
        });

        try {
            var t1 = {identifier: 1, clientX: 20, clientY: 20, target: el};
            var t2 = {identifier: 2, clientX: 80, clientY: 80, target: el};
            input.handler({type: 'touchstart', touches: [t1, t2], changedTouches: [t1, t2]});
            calls = [];

            input.handler({type: 'touchforcechange', touches: [t1, t2], changedTouches: [t1]});
            input.handler({type: 'toString', touches: [t1, t2], changedTouches: [t1]});
            assert.equal(calls.length, 0, 'unmapped touch event types do not invoke callback');
        } finally {
            input.destroy();
        }
    });

    QUnit.test('multi-touch getTouches deduplicates first-seen, sorts by identifier, and cleans targetIds on end/cancel', function(assert) {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.TouchInput(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                ids: data.pointers.map(function(p) { return p.identifier; }),
                changedIds: data.changedPointers.map(function(p) { return p.identifier; }),
                xs: data.pointers.map(function(p) { return p.clientX; })
            });
        });

        try {
            var tHigh = {identifier: 10, clientX: 10, clientY: 10, target: el};
            var tLow = {identifier: 2, clientX: 50, clientY: 50, target: el};
            var tDup = {identifier: 10, clientX: 99, clientY: 99, target: el};
            var touchListLike = {0: tHigh, 1: tLow, 2: tDup, length: 3};
            var changedListLike = {0: tHigh, 1: tLow, length: 2};

            input.handler({type: 'touchstart', touches: touchListLike, changedTouches: changedListLike});
            input.handler({type: 'touchmove', touches: {0: tHigh, 1: tLow, length: 2}, changedTouches: {0: tHigh, length: 1}});
            input.handler({type: 'touchend', touches: {0: tHigh, length: 1}, changedTouches: {0: tLow, length: 1}});

            assert.deepEqual(calls[0].ids, [2, 10], 'touchstart deduplicates and sorts pointers by identifier');
            assert.deepEqual(calls[0].xs, [50, 10], 'deduplication keeps first-seen touch for duplicate identifier');
            assert.deepEqual(calls[1].ids, [2, 10], 'touchmove preserves sorted pointers');
            assert.deepEqual(calls[2].ids, [2, 10], 'touchend merges ended touch and keeps sorted order');
            assert.deepEqual(calls[2].changedIds, [2], 'touchend reports ended touch in changedPointers');
            assert.strictEqual(input.targetIds[2], undefined, 'touchend deletes ended touch identifier from targetIds');
            assert.strictEqual(input.targetIds[10], true, 'remaining touch stays in targetIds after partial touchend');

            input.handler({type: 'touchcancel', touches: {length: 0}, changedTouches: {0: tHigh, length: 1}});
            assert.equal(calls[3].type, $H.INPUT_CANCEL, 'touchcancel dispatches INPUT_CANCEL');
            assert.strictEqual(input.targetIds[10], undefined, 'touchcancel deletes cancelled touch identifier from targetIds');
        } finally {
            input.destroy();
        }
    });

    QUnit.test('rejects foreign single touchstart, purges leaked targetIds on simultaneous start, and avoids adopting untracked touches after disable', function(assert) {
        var otherEl = document.createElement('div');
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        var input = new $H.TouchInput(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                ids: data.pointers.map(function(p) { return p.identifier; }),
                changedIds: data.changedPointers.map(function(p) { return p.identifier; })
            });
        });

        try {
            // 1. Single-touch INPUT_START with foreign touch.target is ignored
            var foreignSingle = {identifier: 50, clientX: 10, clientY: 10, target: otherEl};
            input.handler({type: 'touchstart', touches: [foreignSingle], changedTouches: [foreignSingle], target: otherEl});
            assert.equal(calls.length, 0, 'foreign single touchstart is not accepted');
            assert.strictEqual(input.targetIds[50], undefined, 'foreign single touch is not added to targetIds');

            // 2. Simultaneous 2-finger touchstart purges leaked targetIds from earlier dropped gesture
            input.targetIds[999] = true;
            var a1 = {identifier: 1, clientX: 20, clientY: 20, target: el};
            var a2 = {identifier: 2, clientX: 60, clientY: 20, target: el};
            input.handler({type: 'touchstart', touches: [a1, a2], changedTouches: [a1, a2], target: el});
            assert.strictEqual(input.targetIds[999], undefined, 'simultaneous 2-finger touchstart purges stale targetIds');
            assert.deepEqual(calls[0].ids, [1, 2], 'both newly started touches are tracked');

            // 3. After disable/reset while a1 remains down, new finger a2 must not adopt untracked a1
            calls = [];
            input.reset();
            var a3 = {identifier: 3, clientX: 80, clientY: 20, target: el};
            input.handler({type: 'touchstart', touches: [a1, a3], changedTouches: [a3], target: el});
            assert.equal(calls.length, 1, 'new touch after reset dispatches start');
            assert.deepEqual(calls[0].ids, [3], 'pre-existing untracked finger is not adopted on touchstart');
            assert.deepEqual(calls[0].changedIds, [3], 'pointers and changedPointers match so isFirst resets session cleanly');

            // 4. Subsequent touchmove must not adopt untracked fingers
            input.handler({type: 'touchmove', touches: [a1, a3], changedTouches: [a3], target: el});
            assert.deepEqual(calls[1].ids, [3], 'untracked pre-existing finger is not adopted on touchmove');
        } finally {
            input.destroy();
        }
    });
})();
