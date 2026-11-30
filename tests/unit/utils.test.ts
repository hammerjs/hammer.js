import { afterEach, describe, expect, it } from 'vitest';
import {
    DIRECTION_DOWN,
    DIRECTION_LEFT,
    DIRECTION_NONE,
    DIRECTION_RIGHT,
    DIRECTION_UP,
    INPUT_START,
} from '../../src/constants.ts';
import { getWindowForElement, hasParent } from '../../src/dom.ts';
import { getCenter, getDirection } from '../../src/geometry.ts';
import { Hammer } from '../../src/hammer.ts';
import { Manager } from '../../src/manager.ts';
import type { PointerFrame } from '../../src/pointer.ts';
import { Recognizer } from '../../src/recognizer.ts';
import { AttrRecognizer } from '../../src/recognizers/attribute.ts';
import type { AttrRecognizerOptions } from '../../src/recognizers/attribute.ts';
import { GestureSession } from '../../src/session.ts';
import { assignDefined, isEnabled, now } from '../../src/utils.ts';
import { cleanupHitAreas, createHitArea, createSrcEvent } from '../helpers/dom.ts';

describe('utils', () => {
    afterEach(() => {
        cleanupHitAreas();
    });

    it('assignDefined copies defined keys in place and omits undefined values', () => {
        const target: Record<string, unknown> = { b: 'keep' };
        expect(assignDefined(target, { a: 1, b: undefined, c: false, d: 0, e: '', f: null })).toBe(target);
        expect(target).toEqual({
            a: 1,
            b: 'keep',
            c: false,
            d: 0,
            e: '',
            f: null,
        });
        expect(assignDefined({}, undefined)).toEqual({});
    });

    it('now returns a finite monotonic timestamp', () => {
        const t1 = now();
        const t2 = now();
        expect(Number.isFinite(t1)).toBe(true);
        expect(t2).toBeGreaterThanOrEqual(t1);
    });

    it('Recognizer instances receive monotonically increasing numeric IDs', () => {
        const a = new Recognizer().id;
        const b = new Recognizer().id;
        const c = new Recognizer().id;
        expect(typeof a).toBe('number');
        expect(a).toBeLessThan(b);
        expect(b).toBeLessThan(c);
    });

    it('isEnabled evaluates booleans and callbacks with context and optional frame', () => {
        const ctx = { flag: true };
        expect(isEnabled(true, ctx)).toBe(true);
        expect(isEnabled(false, ctx)).toBe(false);
        expect(isEnabled(undefined, ctx)).toBe(false);
        expect(isEnabled(() => true, ctx)).toBe(true);
        expect(isEnabled(() => false, ctx)).toBe(false);
        expect(
            isEnabled(
                function (this: { flag: boolean }, selfObj: { flag: boolean }, arg2?: string) {
                    return this === selfObj && this.flag && arg2 === 'ok';
                },
                ctx,
                'ok',
            ),
        ).toBe(true);
    });

    it('ES2022 class subclassing works with static defaults', () => {
        interface CustomOptions extends AttrRecognizerOptions {
            threshold?: number;
        }
        class CustomRecognizer extends AttrRecognizer<CustomOptions> {
            static override defaults: CustomOptions = { event: 'custom', pointers: 1, threshold: 5 };

            override attrTest(input: PointerFrame): boolean {
                return super.attrTest(input) && input.distance > this.options.threshold!;
            }
        }

        const hit = createHitArea();
        const mgr = new Manager(hit, { recognizers: [[CustomRecognizer]] });
        try {
            const rec = mgr.get('custom') as CustomRecognizer | null;
            expect(rec).toBeInstanceOf(AttrRecognizer);
            expect(rec).toBeInstanceOf(Recognizer);
            expect(rec?.options.threshold).toBe(5);
        } finally {
            mgr.destroy();
        }
    });

    it('hasParent handles HTML, SVG, window, detached nodes, Shadow DOM, and DOM clobbering', () => {
        const root = document.createElement('div');
        const mid = document.createElement('div');
        const leaf = document.createElement('span');
        const detached = document.createElement('div');
        root.appendChild(mid);
        mid.appendChild(leaf);
        document.body.appendChild(root);

        try {
            expect(hasParent(root, root)).toBe(true);
            expect(hasParent(leaf, root)).toBe(true);
            expect(hasParent(root, leaf)).toBe(false);
            expect(hasParent(detached, root)).toBe(false);
            expect(hasParent(null, root)).toBe(false);

            // SVG subtree
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            svg.appendChild(circle);
            root.appendChild(svg);
            expect(hasParent(circle, svg)).toBe(true);
            expect(hasParent(circle, root)).toBe(true);
            expect(hasParent(circle, window)).toBe(true);

            expect(hasParent(root, window)).toBe(true);
            expect(hasParent(document, window)).toBe(true);
            expect(hasParent(window, window)).toBe(true);
            expect(hasParent(detached, window)).toBe(false);

            // Detached <a> has a string .host property and must never throw or match an ancestor
            const detachedAnchor = document.createElement('a');
            detachedAnchor.href = 'https://example.com/';
            expect(hasParent(detachedAnchor, root)).toBe(false);

            // Window named-access DOM clobbering (#parentNode / #assignedSlot)
            const clobberParentDiv = document.createElement('div');
            clobberParentDiv.id = 'parentNode';
            const clobberSlotDiv = document.createElement('div');
            clobberSlotDiv.id = 'assignedSlot';
            document.body.appendChild(clobberParentDiv);
            document.body.appendChild(clobberSlotDiv);
            try {
                expect(hasParent(document.body, root)).toBe(false);
                expect(hasParent(window, root)).toBe(false);
            } finally {
                clobberParentDiv.remove();
                clobberSlotDiv.remove();
            }

            // Shadow DOM traversal (slotted projection is handled by srcEvent.composedPath() in input.ts)
            const outer = document.createElement('div');
            const host = document.createElement('div');
            const unrelated = document.createElement('div');
            outer.appendChild(host);
            outer.appendChild(unrelated);

            const shadow = host.attachShadow({ mode: 'open' });
            const wrapper = document.createElement('div');
            const shadowLeaf = document.createElement('button');
            wrapper.appendChild(shadowLeaf);
            shadow.appendChild(wrapper);

            expect(hasParent(shadowLeaf, wrapper)).toBe(true);
            expect(hasParent(shadowLeaf, host)).toBe(true);
            expect(hasParent(shadowLeaf, outer)).toBe(true);
            expect(hasParent(shadowLeaf, unrelated)).toBe(false);
        } finally {
            root.remove();
        }
    });

    it('hasParent and getWindowForElement resist DOM clobbering via named form/document elements', () => {
        const container = document.createElement('div');
        const img = document.createElement('img');
        img.name = 'defaultView';
        const form = document.createElement('form');
        for (const propName of ['parentNode', 'assignedSlot', 'ownerDocument', 'nodeType', 'contains', 'getRootNode']) {
            const input = document.createElement('input');
            input.name = propName;
            form.appendChild(input);
        }
        const child = document.createElement('button');
        form.appendChild(child);
        container.appendChild(img);
        container.appendChild(form);
        document.body.appendChild(container);
        try {
            expect(getWindowForElement(document)).toBe(window);
            expect(getWindowForElement(form)).toBe(window);
            expect(hasParent(child, form)).toBe(true);
            expect(hasParent(form, container)).toBe(true);
            expect(hasParent(child, container)).toBe(true);
            expect(hasParent(child, img)).toBe(false);
        } finally {
            container.remove();
        }
    });

    it('getWindowForElement resolves window for elements, document, window, and cross-realm iframes', () => {
        const div = document.createElement('div');
        expect(getWindowForElement(div)).toBe(window);
        expect(getWindowForElement(document)).toBe(window);
        expect(getWindowForElement(window)).toBe(window);

        const iframe = document.createElement('iframe');
        document.body.appendChild(iframe);
        try {
            const iframeWin = iframe.contentWindow!;
            const iframeDoc = iframe.contentDocument!;
            const iframeDiv = iframeDoc.createElement('div');
            iframeDoc.body.appendChild(iframeDiv);
            const detachedIframeDiv = iframeDoc.createElement('div');

            expect(getWindowForElement(iframeDiv)).toBe(iframeWin);
            expect(getWindowForElement(detachedIframeDiv)).toBe(iframeWin);
            expect(getWindowForElement(iframeDoc)).toBe(iframeWin);
            expect(getWindowForElement(iframeWin)).toBe(iframeWin);
            expect(hasParent(iframeDiv, iframeWin)).toBe(true);
            expect(hasParent(iframeDiv, window)).toBe(false);
        } finally {
            iframe.remove();
        }
    });

    it('public Hammer namespace omits removed legacy input drivers and internal utilities', () => {
        const hammerRecord = Hammer as unknown as Record<string, unknown>;
        const removedExports = [
            'PointerEventInput', 'TouchInput', 'MouseInput', 'TouchMouseInput', 'SingleTouchInput',
            'on', 'off', 'each', 'merge', 'extend', 'assign', 'inherit', 'bindFn', 'prefixed',
        ];
        for (const name of removedExports) {
            expect(hammerRecord[name]).toBeUndefined();
        }
        expect(typeof Hammer.PointerTracker).toBe('function');
    });

    it('getDirection handles cardinal, diagonal, and zero inputs', () => {
        expect(getDirection(0, 0)).toBe(DIRECTION_NONE);
        expect(getDirection(50, 50)).toBe(DIRECTION_RIGHT);
        expect(getDirection(-50, -50)).toBe(DIRECTION_LEFT);
        expect(getDirection(50, -50)).toBe(DIRECTION_RIGHT);
        expect(getDirection(-50, 50)).toBe(DIRECTION_LEFT);
        expect(getDirection(10, 50)).toBe(DIRECTION_DOWN);
        expect(getDirection(10, -50)).toBe(DIRECTION_UP);
    });

    it('getCenter and GestureSession.startAnchor preserve sub-pixel precision and handle empty pointers', () => {
        const singleCenter = getCenter([{ clientX: 10.25, clientY: 20.75 }]);
        expect(singleCenter.x).toBe(10.25);
        expect(singleCenter.y).toBe(20.75);

        const multiCenter = getCenter([
            { clientX: 10.5, clientY: 20.25 },
            { clientX: 11.0, clientY: 21.25 },
        ]);
        expect(multiCenter.x).toBe(10.75);
        expect(multiCenter.y).toBe(20.75);

        const emptyCenter = getCenter([]);
        expect(emptyCenter.x).toBe(0);
        expect(emptyCenter.y).toBe(0);

        const session = new GestureSession();
        const pt = [{ clientX: 12.4, clientY: 34.6 }];
        session.createFrame(INPUT_START, {
            pointers: pt,
            changedPointers: pt,
            pointerType: 'touch',
            srcEvent: createSrcEvent({ timeStamp: 100 }),
        }, document.body);
        expect(session.startAnchor!.pointers[0].clientX).toBe(12.4);
        expect(session.startAnchor!.pointers[0].clientY).toBe(34.6);
        expect(session.startAnchor!.center.x).toBe(12.4);
        expect(session.startAnchor!.center.y).toBe(34.6);
    });

    it('base prototypes preserve their own constructor property', () => {
        expect(Hammer.Recognizer.prototype.constructor).toBe(Hammer.Recognizer);
        expect(new Hammer.Recognizer().constructor).toBe(Hammer.Recognizer);
        expect(Hammer.Manager.prototype.constructor).toBe(Hammer.Manager);
        expect(Hammer.PointerTracker.prototype.constructor).toBe(Hammer.PointerTracker);
        expect(Hammer.TouchAction.prototype.constructor).toBe(Hammer.TouchAction);
    });
});
