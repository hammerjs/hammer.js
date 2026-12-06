import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../helpers/utils.js';

var parent,
    child,
    hammerChild,
    hammerParent;

describe('Propagation (Tap in Child and Parent)', function() {
    beforeEach(function() {
        parent = utils.createHitArea();
        child = utils.createHitArea(parent);

        hammerParent = new Hammer.Manager(parent);
        hammerChild = new Hammer.Manager(child);

        hammerChild.add(new Hammer.Tap());
        hammerParent.add(new Hammer.Tap());
    });

    afterEach(function() {
        hammerChild.destroy();
        hammerParent.destroy();
    });

    it('bubbles tap child-before-parent with child target and respects stopPropagation on input start/end', function() {
        var order = [];
        hammerChild.on('tap', function(ev) { order.push({who: 'child', target: ev.target}); });
        hammerParent.on('tap', function(ev) { order.push({who: 'parent', target: ev.target}); });

        // 1. Default propagation: child fires before parent, both carry originating child target
        utils.dispatchTap(child, 0, 10);
        expect(order, 'tap fires child then parent with target === child').toEqual([
            {who: 'child', target: child},
            {who: 'parent', target: child}
        ]);

        // 2. Tapping parent outside child fires only parent
        order.length = 0;
        utils.dispatchTap(parent, 5, 5);
        expect(order, 'tap directly on parent skips child').toEqual([
            {who: 'parent', target: parent}
        ]);

        // 3. Stopping initial start event propagation on child blocks parent in both pointer and touch modes
        order.length = 0;
        var stopStart = function(ev) { ev.stopPropagation(); };
        var startEvent = utils.inputMode === 'pointer' ? 'pointerdown' : 'touchstart';
        child.addEventListener(startEvent, stopStart);

        utils.dispatchTap(child, 0, 10);
        expect(order, 'stopping start propagation keeps child tap and blocks parent').toEqual([
            {who: 'child', target: child}
        ]);
        child.removeEventListener(startEvent, stopStart);

        // 4. Stopping touchend alone blocks parent tap and parent recovers cleanly on next unblocked tap
        if (utils.inputMode === 'touch') {
            order.length = 0;
            var stopEnd = function(ev) { ev.stopPropagation(); };
            child.addEventListener('touchend', stopEnd);
            utils.dispatchTap(child, 0, 10);
            expect(order, 'stopping touchend blocks parent tap').toEqual([{who: 'child', target: child}]);
            child.removeEventListener('touchend', stopEnd);

            order.length = 0;
            utils.dispatchTap(child, 0, 10);
            expect(order.map(function(o) { return o.who; }), 'parent TouchInput recovers on next tap').toEqual(['child', 'parent']);
        }
    });

    it('bubbles domEvents gesture events from child to parent unless stopped', function() {
        hammerChild.set({domEvents: true});
        hammerParent.set({enable: false});

        var domSeen = [];
        var onChild = function(ev) { domSeen.push('child:' + ev.type); };
        var onParent = function(ev) { domSeen.push('parent:' + ev.type); };
        child.addEventListener('tap', onChild);
        parent.addEventListener('tap', onParent);

        utils.dispatchTap(child, 10, 10);
        expect(domSeen, 'domEvents tap bubbles child -> parent').toEqual(['child:tap', 'parent:tap']);

        domSeen.length = 0;
        child.addEventListener('tap', function(ev) { ev.stopPropagation(); });
        utils.dispatchTap(child, 10, 10);
        expect(domSeen, 'ev.stopPropagation() halts bubbled domEvents gesture').toEqual(['child:tap']);
    });
});
