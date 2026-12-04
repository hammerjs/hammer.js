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

    it('Tap on child bubbles to parent unless input propagation is stopped', function() {
        expect.assertions(4);

        var childTaps = utils.recordEvents(hammerChild, 'tap');
        var parentTaps = utils.recordEvents(hammerParent, 'tap');

        // 1. Default propagation: both child and parent recognize tap
        utils.dispatchTap(child, 0, 10);
        expect(childTaps.length, 'child recognizes tap').toBe(1);
        expect(parentTaps.length, 'parent also recognizes bubbled tap').toBe(1);

        // 2. Stopping input event propagation on child prevents parent tap
        childTaps.length = 0;
        parentTaps.length = 0;
        var stopEvent = utils.inputMode === 'pointer' ? 'pointerdown' : 'touchend';
        child.addEventListener(stopEvent, function(ev) {
            ev.stopPropagation();
        });

        utils.dispatchTap(child, 0, 10);
        expect(childTaps.length, 'child still recognizes tap when stopping propagation').toBe(1);
        expect(parentTaps.length, 'parent tap blocked when child stops input propagation').toBe(0);
    });
});
