import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Manager } from '../../src/manager.ts';
import { TapRecognizer } from '../../src/recognizers/tap.ts';
import { cleanupHitAreas, createHitArea, dispatchTap, recordEvents } from '../helpers/dom.ts';

describe('Propagation (Tap in Child and Parent)', () => {
    let parent: HTMLDivElement;
    let child: HTMLDivElement;
    let hammerParent: Manager;
    let hammerChild: Manager;

    beforeEach(() => {
        parent = createHitArea();
        child = createHitArea(parent);

        hammerParent = new Manager(parent);
        hammerChild = new Manager(child);

        hammerChild.add(new TapRecognizer());
        hammerParent.add(new TapRecognizer());
    });

    afterEach(() => {
        hammerChild.destroy();
        hammerParent.destroy();
        cleanupHitAreas();
    });

    it('Tap on child bubbles to parent unless input propagation is stopped', () => {
        const childTaps = recordEvents(hammerChild, 'tap');
        const parentTaps = recordEvents(hammerParent, 'tap');

        dispatchTap(child, 0, 10);
        expect(childTaps).toHaveLength(1);
        expect(parentTaps).toHaveLength(1);

        childTaps.length = 0;
        parentTaps.length = 0;
        child.addEventListener('pointerdown', (ev) => {
            ev.stopPropagation();
        });

        dispatchTap(child, 0, 10);
        expect(childTaps).toHaveLength(1);
        expect(parentTaps).toHaveLength(0);
    });
});
