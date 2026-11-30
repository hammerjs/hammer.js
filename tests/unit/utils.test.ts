import { afterEach, describe, expect, it } from 'vitest';
import {
    DIRECTION_DOWN,
    DIRECTION_LEFT,
    DIRECTION_NONE,
    DIRECTION_RIGHT,
    DIRECTION_UP,
} from '../../src/constants.ts';
import { Hammer } from '../../src/hammer.ts';
import { getCenter, getDirection, simpleCloneInputData } from '../../src/input.ts';
import { Manager } from '../../src/manager.ts';
import { Recognizer } from '../../src/recognizer.ts';
import { AttrRecognizer } from '../../src/recognizers/attribute.ts';
import { PanRecognizer } from '../../src/recognizers/pan.ts';
import type { AttrRecognizerOptions, HammerInput, RecognizerOptions } from '../../src/types.ts';
import {
    boolOrFn,
    getWindowForElement,
    hasParent,
    invokeArrayArg,
    prefixed,
    splitStr,
    uniqueId,
} from '../../src/utils.ts';
import { cleanupHitAreas, createHitArea } from '../helpers/dom.ts';

describe('utils', () => {
    afterEach(() => {
        cleanupHitAreas();
    });

    it('prefixed resolves unprefixed and webkit-prefixed properties', () => {
        expect(prefixed(window, 'FakeProperty')).toBeUndefined();

        const win = window as Window & { webkitFakeProperty?: number };
        win.webkitFakeProperty = 1337;
        expect(prefixed(window, 'FakeProperty')).toBe('webkitFakeProperty');
        delete win.webkitFakeProperty;

        expect(prefixed({ foo: 1, webkitFoo: 2 }, 'foo')).toBe('foo');
        expect(prefixed({ MozFoo: 1 }, 'foo')).toBeUndefined();
        expect(prefixed({ msFoo: 1 }, 'foo')).toBeUndefined();
        expect(prefixed(window, '')).toBeUndefined();
    });

    it('splitStr splits on whitespace and handles empty or single tokens', () => {
        expect(splitStr(' a  b  c d   ')).toEqual(['a', 'b', 'c', 'd']);
        expect(splitStr('pan\t swipe\n  tap')).toEqual(['pan', 'swipe', 'tap']);
        expect(splitStr('tap')).toEqual(['tap']);
        expect(splitStr('')).toEqual([]);
        expect(splitStr('   ')).toEqual([]);
    });

    it('uniqueId generates monotonically increasing numbers', () => {
        const a = uniqueId();
        const b = uniqueId();
        const c = uniqueId();
        expect(typeof a).toBe('number');
        expect(a).toBeLessThan(b);
        expect(b).toBeLessThan(c);
    });

    it('boolOrFn evaluates booleans, truthy values, and callbacks with context/args', () => {
        expect(boolOrFn(true)).toBe(true);
        expect(boolOrFn(false)).toBe(false);
        expect(boolOrFn(1)).toBe(true);
        expect(boolOrFn(() => true)).toBe(true);
        expect(boolOrFn(() => false)).toBe(false);
        expect(
            boolOrFn(
                function (this: { flag: boolean }, selfObj: { flag: boolean }, arg2: string) {
                    return this === selfObj && this.flag && arg2 === 'ok';
                },
                [{ flag: true }, 'ok'],
            ),
        ).toBe(true);
        expect(
            boolOrFn(function () {
                return arguments.length === 0;
            }),
        ).toBe(true);
    });

    it('ES2022 class subclassing works with both static defaults and legacy prototype.defaults', () => {
        interface CustomOptions extends AttrRecognizerOptions {
            threshold?: number;
        }
        class CustomRecognizer extends AttrRecognizer<CustomOptions> {
            static override defaults: CustomOptions = { event: 'custom', pointers: 1, threshold: 5 };

            override attrTest(input: HammerInput): boolean {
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
            expect(CustomRecognizer.prototype.defaults).toBe(CustomRecognizer.defaults);
            expect(PanRecognizer.prototype.defaults).toBe(PanRecognizer.defaults);
        } finally {
            mgr.destroy();
        }

        interface LegacyOptions extends RecognizerOptions {
            threshold?: number;
        }
        class LegacyDefaultsRecognizer extends Recognizer<LegacyOptions> {}
        LegacyDefaultsRecognizer.prototype.defaults = { event: 'legacycustom', threshold: 17 };
        const legacyRec = new LegacyDefaultsRecognizer();
        expect(legacyRec.options.event).toBe('legacycustom');
        expect(legacyRec.options.threshold).toBe(17);
    });

    it('invokeArrayArg dispatches method per item only for arrays', () => {
        let seen: unknown[] = [];
        const ctx = {
            collect(item: unknown) {
                seen.push(this === ctx ? item : 'wrong-context');
            },
        };

        expect(invokeArrayArg(['a', 'b', 'c'], 'collect', ctx)).toBe(true);
        expect(seen).toEqual(['a', 'b', 'c']);

        seen = [];
        expect(invokeArrayArg([], 'collect', ctx)).toBe(true);
        expect(seen).toEqual([]);

        expect(invokeArrayArg('single', 'collect', ctx)).toBe(false);
        expect(invokeArrayArg({ length: 1, 0: 'x' }, 'collect', ctx)).toBe(false);
        expect(seen).toEqual([]);
    });

    it('hasParent handles DOM trees, window, detached nodes, Shadow DOM, assignedSlot, and DOM clobbering', () => {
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

            expect(hasParent(root, window)).toBe(true);
            expect(hasParent(document, window)).toBe(true);
            expect(hasParent(window, window)).toBe(true);
            expect(hasParent(detached, window)).toBe(false);

            // Detached <a> has a string .host property and must never falsely match
            const detachedAnchor = document.createElement('a');
            detachedAnchor.href = 'https://example.com/';
            expect(hasParent(detachedAnchor, 'example.com')).toBe(false);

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

            // Shadow DOM + assignedSlot traversal
            const outer = document.createElement('div');
            const host = document.createElement('div');
            const unrelated = document.createElement('div');
            outer.appendChild(host);
            outer.appendChild(unrelated);

            const shadow = host.attachShadow({ mode: 'open' });
            const wrapper = document.createElement('div');
            const shadowLeaf = document.createElement('button');
            const slot = document.createElement('slot');
            wrapper.appendChild(shadowLeaf);
            wrapper.appendChild(slot);
            shadow.appendChild(wrapper);

            const slottedChild = document.createElement('span');
            const grandChild = document.createElement('b');
            slottedChild.appendChild(grandChild);
            host.appendChild(slottedChild);

            expect(hasParent(shadowLeaf, wrapper)).toBe(true);
            expect(hasParent(shadowLeaf, host)).toBe(true);
            expect(hasParent(shadowLeaf, outer)).toBe(true);
            expect(hasParent(slottedChild, wrapper)).toBe(true);
            expect(hasParent(grandChild, wrapper)).toBe(true);
            expect(hasParent(slottedChild, slot)).toBe(true);
            expect(hasParent(slottedChild, host)).toBe(true);
            expect(hasParent(slottedChild, outer)).toBe(true);
            expect(hasParent(slottedChild, unrelated)).toBe(false);
        } finally {
            root.remove();
        }
    });

    it('hasParent and getWindowForElement resist DOM clobbering via named form/document elements', () => {
        const container = document.createElement('div');
        const img = document.createElement('img');
        img.name = 'defaultView';
        const form = document.createElement('form');
        for (const propName of ['parentNode', 'assignedSlot', 'ownerDocument', 'nodeType']) {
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

    it('getWindowForElement resolves window for elements, document, defaultView, and cross-realm window', () => {
        const div = document.createElement('div');
        expect(getWindowForElement(div)).toBe(window);
        expect(getWindowForElement(document)).toBe(window);

        const fakeWin = { fake: true };
        expect(getWindowForElement({ ownerDocument: { defaultView: fakeWin } })).toBe(fakeWin);

        const fakeIframeWin: { window?: unknown } = {};
        fakeIframeWin.window = fakeIframeWin;
        expect(getWindowForElement(fakeIframeWin)).toBe(fakeIframeWin);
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
        expect(typeof Hammer.Input).toBe('function');
    });

    it('getDirection handles cardinal, diagonal, zero, and NaN inputs', () => {
        expect(getDirection(0, 0)).toBe(DIRECTION_NONE);
        expect(getDirection(50, 50)).toBe(DIRECTION_RIGHT);
        expect(getDirection(-50, -50)).toBe(DIRECTION_LEFT);
        expect(getDirection(50, -50)).toBe(DIRECTION_RIGHT);
        expect(getDirection(-50, 50)).toBe(DIRECTION_LEFT);
        expect(getDirection(10, 50)).toBe(DIRECTION_DOWN);
        expect(getDirection(10, -50)).toBe(DIRECTION_UP);
        expect(getDirection(Number.NaN, 0)).toBe(DIRECTION_NONE);
        expect(getDirection(0, Number.NaN)).toBe(DIRECTION_NONE);
        expect(getDirection(Number.NaN, Number.NaN)).toBe(DIRECTION_NONE);
    });

    it('getCenter and simpleCloneInputData preserve sub-pixel precision and handle empty pointers', () => {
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

        const cloned = simpleCloneInputData({ pointers: [{ clientX: 12.4, clientY: 34.6 }] });
        expect(cloned.pointers[0].clientX).toBe(12.4);
        expect(cloned.pointers[0].clientY).toBe(34.6);
        expect(cloned.center.x).toBe(12.4);
        expect(cloned.center.y).toBe(34.6);
    });

    it('base prototypes preserve their own constructor property', () => {
        expect(Hammer.Recognizer.prototype.constructor).toBe(Hammer.Recognizer);
        expect(new Hammer.Recognizer().constructor).toBe(Hammer.Recognizer);
        expect(Hammer.Manager.prototype.constructor).toBe(Hammer.Manager);
        expect(Hammer.Input.prototype.constructor).toBe(Hammer.Input);
        expect(Hammer.TouchAction.prototype.constructor).toBe(Hammer.TouchAction);
    });
});
