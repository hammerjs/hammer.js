(function() {
    var parent,
        child,
        hammerChild,
        hammerParent;

    QUnit.module('Propagation (Tap in Child and Parent)', {
        beforeEach: function() {
            parent = utils.createHitArea();
            child = utils.createHitArea(parent);

            hammerParent = new Hammer.Manager(parent);
            hammerChild = new Hammer.Manager(child);

            hammerChild.add(new Hammer.Tap());
            hammerParent.add(new Hammer.Tap());
        },
        afterEach: function() {
            hammerChild.destroy();
            hammerParent.destroy();
        }
    });

    QUnit.test('Tap on child bubbles to parent unless input propagation is stopped', function(assert) {
        assert.expect(4);

        var childTaps = utils.recordEvents(hammerChild, 'tap');
        var parentTaps = utils.recordEvents(hammerParent, 'tap');

        // 1. Default propagation: both child and parent recognize tap
        utils.dispatchTap(child, 0, 10);
        assert.equal(childTaps.length, 1, 'child recognizes tap');
        assert.equal(parentTaps.length, 1, 'parent also recognizes bubbled tap');

        // 2. Stopping input event propagation on child prevents parent tap
        childTaps.length = 0;
        parentTaps.length = 0;
        var stopEvent = utils.inputMode === 'pointer' ? 'pointerdown' : 'touchend';
        child.addEventListener(stopEvent, function(ev) {
            ev.stopPropagation();
        });

        utils.dispatchTap(child, 0, 10);
        assert.equal(childTaps.length, 1, 'child still recognizes tap when stopping propagation');
        assert.equal(parentTaps.length, 0, 'parent tap blocked when child stops input propagation');
    });
})();
