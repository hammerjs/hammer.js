import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hammer } from '../../src/hammer.ts';
import { Manager } from '../../src/manager.ts';
import { Recognizer } from '../../src/recognizer.ts';
import { Pan } from '../../src/recognizers/pan.ts';
import { Pinch } from '../../src/recognizers/pinch.ts';
import { Press } from '../../src/recognizers/press.ts';
import { Rotate } from '../../src/recognizers/rotate.ts';
import { Swipe } from '../../src/recognizers/swipe.ts';
import {
    computeTouchAction,
    normalizeTouchAction,
    supportsTouchAction,
} from '../../src/touchaction.ts';
import { cleanupHitAreas, createHitArea, createInputData, createSrcEvent } from '../helpers/dom.ts';

function expectedPanAction(axis: 'pan-x' | 'pan-y'): string {
    const compound = `${axis} pinch-zoom`;
    return window.CSS?.supports?.('touch-action', compound) ? compound : axis;
}

function makeActionRecognizer(tokens: string[]): Recognizer {
    const r = new Recognizer();
    r.getTouchAction = () => tokens;
    return r;
}

function combineActions(...tokens: string[]): string {
    return computeTouchAction([makeActionRecognizer(tokens)]);
}

function withTouchActionSupport<T>(overrides: Record<string, boolean>, fn: () => T): T {
    const origSupports = window.CSS.supports.bind(window.CSS);
    const spy = vi.spyOn(window.CSS, 'supports').mockImplementation((propOrCondition: string, value?: string) => {
        if (propOrCondition === 'touch-action' && value !== undefined && Object.hasOwn(overrides, value)) {
            return overrides[value];
        }
        return value !== undefined ? origSupports(propOrCondition, value) : origSupports(propOrCondition);
    });
    try {
        return fn();
    } finally {
        spy.mockRestore();
    }
}

describe('TouchAction', () => {
    let el: HTMLDivElement;
    let manager: Manager | null = null;

    beforeEach(() => {
        el = createHitArea();
        manager = null;
    });

    afterEach(() => {
        if (manager) {
            manager.destroy();
            manager = null;
        }
        cleanupHitAreas();
    });

    it('computeTouchAction normalizes combined values, precedence, and token boundaries', () => {
        const nativePinchZoom = Boolean(window.CSS?.supports?.('touch-action', 'pinch-zoom'));

        expect(combineActions('none')).toBe('none');
        expect(combineActions('pan-x', 'none', 'auto')).toBe('none');
        expect(combineActions('pan-x', 'pan-y')).toBe('none');
        expect(combineActions('pan-x', 'auto')).toBe(expectedPanAction('pan-x'));
        expect(combineActions('pan-y', 'auto')).toBe(expectedPanAction('pan-y'));
        expect(combineActions('manipulation', 'auto')).toBe('manipulation');
        expect(combineActions('pinch-zoom', 'auto')).toBe(nativePinchZoom ? 'pinch-zoom' : 'auto');
        expect(combineActions('manipulation', 'pinch-zoom')).toBe(nativePinchZoom ? 'pinch-zoom' : 'manipulation');
        expect(combineActions('pinch-zoom', 'manipulation')).toBe(nativePinchZoom ? 'pinch-zoom' : 'manipulation');
        expect(combineActions('auto')).toBe('auto');
        expect(combineActions()).toBe('auto');
        expect(combineActions('nonexistent')).toBe('auto');

        // Explicit verification when pinch-zoom IS supported (regardless of browser engine)
        withTouchActionSupport({ 'pinch-zoom': true }, () => {
            expect(combineActions('pinch-zoom', 'auto')).toBe('pinch-zoom');
            expect(combineActions('manipulation', 'pinch-zoom')).toBe('pinch-zoom');
            expect(combineActions('pinch-zoom', 'manipulation')).toBe('pinch-zoom');
            expect(combineActions('pan-y', 'pinch-zoom')).toBe('pinch-zoom');
            expect(combineActions('pan-x', 'pinch-zoom')).toBe('pinch-zoom');
        });
    });

    it('computeTouchAction calculates expected value from enabled recognizers', () => {
        const expectedPanX = expectedPanAction('pan-x');
        const expectedPanY = expectedPanAction('pan-y');

        manager = new Manager(el, { recognizers: [] });
        expect(manager.touchAction).toBe('auto');

        manager.add(new Pan({ direction: 'horizontal' }));
        expect(manager.touchAction).toBe(expectedPanY);

        manager.add(new Pan({ direction: 'vertical' }));
        expect(manager.touchAction).toBe(expectedPanX);

        manager.add(new Swipe({ direction: 'horizontal' }));
        expect(manager.touchAction).toBe('none');

        manager.remove('pan');
        expect(manager.touchAction).toBe(expectedPanY);

        manager.remove('swipe');
        manager.add(new Press());
        expect(manager.touchAction).toBe('auto');

        manager.add(new Rotate({ enable: false }));
        expect(manager.touchAction).toBe('auto');

        manager.get('rotate')?.set({ enable: true });
        expect(manager.touchAction).toBe('none');

        manager.remove('rotate');
        manager.add(new Pinch({ enable: true }));
        expect(manager.touchAction).toBe('none');
    });

    it('Manager.destroy restores original inline touch-action style', () => {
        el.style.touchAction = '';
        manager = new Hammer(el);
        expect(el.style.touchAction).not.toBe('');
        manager.set({ touchAction: 'none' });
        manager.destroy();
        expect(el.style.touchAction).toBe('');
        manager.destroy();
        expect(el.style.touchAction).toBe('');

        el.style.touchAction = 'manipulation';
        manager = new Manager(el, {
            recognizers: [new Pan({ direction: 'all' })],
        });
        expect(el.style.touchAction).toBe('none');
        manager.destroy();
        expect(el.style.touchAction).toBe('manipulation');
        manager = null;
    });

    it('normalizeTouchAction and Manager.set handle whitespace/case and invalid values', () => {
        expect(normalizeTouchAction('  PAN-Y   PINCH-ZOOM ')).toBe('pan-y pinch-zoom');

        manager = new Manager(el, {
            recognizers: [new Pan({ direction: 'horizontal' })],
            touchAction: ' COMPUTE ',
        });
        expect(manager.touchAction).toBe(expectedPanAction('pan-y'));

        manager.set({ touchAction: ' PAN-X ' });
        expect(manager.touchAction).toBe('pan-x');
        expect(el.style.touchAction).toBe('pan-x');

        manager.set({ touchAction: 'pan-y   pinch-zoom' });
        expect(manager.touchAction).toBe('pan-y pinch-zoom');

        manager.set({ touchAction: 'none' });
        expect(el.style.touchAction).toBe('none');
        manager.set({ touchAction: 'not-a-valid-touch-action' });
        expect(el.style.touchAction).toBe('');
    });

    it('touch-action supports pinch-zoom, compound CSS.supports values, and graceful pan-y fallback', () => {
        manager = new Manager(el, { recognizers: [], touchAction: 'pinch-zoom' });
        expect(manager.touchAction).toBe('pinch-zoom');
        if (window.CSS?.supports?.('touch-action', 'pinch-zoom')) {
            expect(el.style.touchAction).toBe('pinch-zoom');
        }

        manager.set({ touchAction: 'pan-y pinch-zoom' });
        if (window.CSS?.supports?.('touch-action', 'pan-y pinch-zoom')) {
            expect(el.style.touchAction).toBe('pan-y pinch-zoom');
        }

        withTouchActionSupport({ 'pan-y pinch-zoom': false, 'pinch-zoom': false }, () => {
            expect(computeTouchAction([makeActionRecognizer(['pan-y'])])).toBe('pan-y');

            manager!.set({ touchAction: 'none' });
            expect(el.style.touchAction).toBe('none');
            manager!.set({ touchAction: 'pinch-zoom' });
            expect(el.style.touchAction).toBe('');
        });
    });

    it('supportsTouchAction delegates validation to CSS.supports and rejects invalid values', () => {
        expect(supportsTouchAction('')).toBe(false);
        expect(supportsTouchAction('pan-x pan-y pinch-zoom manipulation')).toBe(false);
        expect(supportsTouchAction('constructor')).toBe(false);
        expect(supportsTouchAction('toString')).toBe(false);
        expect(supportsTouchAction('arbitrary-untrusted-value')).toBe(false);
        expect(supportsTouchAction('pan-x')).toBe(true);
        expect(supportsTouchAction('none')).toBe(true);
    });

    it('touch-action safely no-ops style writes on unstyled targets (document/window) and does not call preventDefault', () => {
        const docMgr = new Manager(document, { recognizers: [], touchAction: 'none' });
        try {
            expect(docMgr.touchAction).toBe('none');

            const ev = createSrcEvent();
            docMgr.recognize(createInputData({ srcEvent: ev }));
            expect(ev.prevented).toBe(false);
        } finally {
            docMgr.destroy();
        }

        const winMgr = new Manager(window, { recognizers: [], touchAction: 'pan-y' });
        try {
            expect(winMgr.touchAction).toBe('pan-y');
        } finally {
            winMgr.destroy();
        }
    });

    it('computeTouchAction falls back cleanly when pinch-zoom is unsupported and when CSS is absent', () => {
        withTouchActionSupport({ 'pinch-zoom': false }, () => {
            expect(computeTouchAction([makeActionRecognizer(['pinch-zoom', 'manipulation'])])).toBe('manipulation');
            expect(computeTouchAction([makeActionRecognizer(['pinch-zoom'])])).toBe('auto');
        });

        const origCss = window.CSS;
        try {
            Object.defineProperty(window, 'CSS', { configurable: true, value: undefined });
            expect(supportsTouchAction('pan-x')).toBe(false);
        } finally {
            Object.defineProperty(window, 'CSS', { configurable: true, value: origCss });
        }
    });
});
