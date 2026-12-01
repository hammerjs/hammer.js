import { afterEach, describe, expect, it } from 'vitest';
import { getWindowForElement, hasParent } from '../../src/dom.ts';
import { getCenter, getDirection } from '../../src/geometry.ts';
import { Hammer } from '../../src/hammer.ts';
import { Manager } from '../../src/manager.ts';
import type { GestureFrame } from '../../src/gesture_session.ts';
import { Recognizer } from '../../src/recognizer.ts';
import { SimpleRecognizer } from '../../src/recognizers/simple.ts';
import type { SimpleRecognizerOptions } from '../../src/recognizers/simple.ts';
import { GestureSession } from '../../src/gesture_session.ts';
import { assignDefined, isEnabled } from '../../src/utils.ts';
import { cleanupHitAreas, createHitArea, createSrcEvent, feedPoint } from '../helpers/dom.ts';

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
        interface CustomOptions extends SimpleRecognizerOptions {
            threshold?: number;
        }
        class CustomRecognizer extends SimpleRecognizer<CustomOptions> {
            static override defaults: CustomOptions = { event: 'custom', pointers: 1, threshold: 5 };

            override test(frame: GestureFrame): boolean {
                return super.test(frame) && frame.distance > this.options.threshold!;
            }

            override emit(frame: GestureFrame): void {
                super.emit(frame, { customMetric: frame.distance, omitted: undefined });
            }
        }

        const hit = createHitArea();
        const mgr = new Manager(hit, { recognizers: [new CustomRecognizer()] });
        try {
            const rec = mgr.get('custom') as CustomRecognizer | null;
            expect(rec).toBeInstanceOf(SimpleRecognizer);
            expect(rec).toBeInstanceOf(Recognizer);
            expect(rec?.options.threshold).toBe(5);

            let receivedMetric: unknown;
            let hasOmitted = true;
            mgr.on('customstart', (ev) => {
                receivedMetric = (ev as unknown as Record<string, unknown>).customMetric;
                hasOmitted = 'omitted' in ev;
            });
            feedPoint(mgr, 'start', 0, 0, { target: hit, timeStamp: 10 });
            feedPoint(mgr, 'move', 20, 0, { target: hit, timeStamp: 20 });
            expect(receivedMetric).toBe(20);
            expect(hasOmitted).toBe(false);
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
            expect(hasParent(shadow, host)).toBe(true);
            expect(hasParent(shadowLeaf, unrelated)).toBe(false);

            // Non-Node EventTarget must return false without throwing
            const customTarget = new EventTarget();
            expect(hasParent(customTarget, root)).toBe(false);
            expect(hasParent(root, customTarget)).toBe(false);
            expect(hasParent(customTarget, customTarget)).toBe(true);
        } finally {
            root.remove();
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

    it('ESM Hammer factory stays lean with no legacy static namespace properties', () => {
        const hammerRecord = Hammer as unknown as Record<string, unknown>;
        const omittedKeys = [
            'PointerEventInput', 'TouchInput', 'MouseInput', 'TouchMouseInput', 'SingleTouchInput',
            'PointerTracker', 'TouchAction', 'GestureSession', 'VelocityTracker',
            'DIRECTION_ALL', 'INPUT_START', 'STATE_BEGAN',
            'on', 'off', 'each', 'merge', 'extend', 'assign', 'inherit', 'bindFn', 'prefixed',
        ];
        for (const name of omittedKeys) {
            expect(hammerRecord[name]).toBeUndefined();
        }
    });

    it('getDirection handles cardinal, diagonal, and zero inputs', () => {
        expect(getDirection(0, 0)).toBe('none');
        expect(getDirection(50, 50)).toBe('right');
        expect(getDirection(-50, -50)).toBe('left');
        expect(getDirection(50, -50)).toBe('right');
        expect(getDirection(-50, 50)).toBe('left');
        expect(getDirection(10, 50)).toBe('down');
        expect(getDirection(10, -50)).toBe('up');
        expect(getDirection(Number.NaN, 0)).toBe('none');
        expect(getDirection(0, Number.NaN)).toBe('none');
        expect(getDirection(Number.NaN, Number.NaN)).toBe('none');
    });

    it('getCenter and GestureSession.createFrame preserve sub-pixel precision and handle empty pointers', () => {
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
        const pt = [{ clientX: 12.4, clientY: 34.6 }] as PointerEvent[];
        const frame = session.createFrame('start', {
            pointers: pt,
            changedPointers: pt,
            timeStamp: 100,
            srcEvent: createSrcEvent({ timeStamp: 100 }),
        }, document.body);
        expect(frame.timeStamp).toBe(100);
        expect(frame.deltaTime).toBe(0);
        expect(frame.pointers[0].clientX).toBe(12.4);
        expect(frame.pointers[0].clientY).toBe(34.6);
        expect(frame.center.x).toBe(12.4);
        expect(frame.center.y).toBe(34.6);
    });

    it('base prototypes preserve their own constructor property', () => {
        expect(Recognizer.prototype.constructor).toBe(Recognizer);
        expect(new SimpleRecognizer().constructor).toBe(SimpleRecognizer);
        expect(Manager.prototype.constructor).toBe(Manager);
    });
});
