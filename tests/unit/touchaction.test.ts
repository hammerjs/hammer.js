import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DIRECTION_ALL, DIRECTION_HORIZONTAL, DIRECTION_VERTICAL } from '../../src/constants.ts';
import { Hammer } from '../../src/hammer.ts';
import { Manager } from '../../src/manager.ts';
import { PanRecognizer } from '../../src/recognizers/pan.ts';
import { PinchRecognizer } from '../../src/recognizers/pinch.ts';
import { PressRecognizer } from '../../src/recognizers/press.ts';
import { RotateRecognizer } from '../../src/recognizers/rotate.ts';
import { SwipeRecognizer } from '../../src/recognizers/swipe.ts';
import {
    TOUCH_ACTION_MAP,
    cleanTouchActions,
    isValidTouchActionValue,
    normalizeTouchAction,
    supportsTouchAction,
} from '../../src/touchaction.ts';
import { cleanupHitAreas, createHitArea, createInputData, createSrcEvent } from '../helpers/dom.ts';

function expectedPanAction(axis: 'pan-x' | 'pan-y'): string {
    const compound = `${axis} pinch-zoom`;
    return window.CSS?.supports?.('touch-action', compound) ? compound : axis;
}

function withTouchActionMap<T>(overrides: Record<string, boolean>, fn: (map: Map<string, boolean>) => T): T {
    const entries = Object.entries(overrides);
    const saved = new Map<string, boolean>();
    for (const [key, value] of entries) {
        if (TOUCH_ACTION_MAP.has(key)) {
            saved.set(key, TOUCH_ACTION_MAP.get(key)!);
        }
        TOUCH_ACTION_MAP.set(key, value);
    }
    try {
        return fn(TOUCH_ACTION_MAP);
    } finally {
        for (const [key] of entries) {
            if (saved.has(key)) {
                TOUCH_ACTION_MAP.set(key, saved.get(key)!);
            } else {
                TOUCH_ACTION_MAP.delete(key);
            }
        }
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

    it('cleanTouchActions normalizes combined values, precedence, and token boundaries', () => {
        const nativePinchZoom = Boolean(window.CSS?.supports?.('touch-action', 'pinch-zoom'));

        expect(cleanTouchActions('none')).toBe('none');
        expect(cleanTouchActions('pan-x none auto')).toBe('none');
        expect(cleanTouchActions('pan-x pan-y')).toBe('none');
        expect(cleanTouchActions('pan-x auto')).toBe(expectedPanAction('pan-x'));
        expect(cleanTouchActions('pan-y auto')).toBe(expectedPanAction('pan-y'));
        expect(cleanTouchActions('manipulation auto')).toBe('manipulation');
        expect(cleanTouchActions('pinch-zoom auto')).toBe(nativePinchZoom ? 'pinch-zoom' : 'auto');
        expect(cleanTouchActions('manipulation pinch-zoom')).toBe(nativePinchZoom ? 'pinch-zoom' : 'manipulation');
        expect(cleanTouchActions('pinch-zoom manipulation')).toBe(nativePinchZoom ? 'pinch-zoom' : 'manipulation');
        expect(cleanTouchActions('auto')).toBe('auto');
        expect(cleanTouchActions('')).toBe('auto');
        expect(cleanTouchActions('nonexistent')).toBe('auto');

        // Explicit verification when pinch-zoom IS supported (regardless of browser engine)
        withTouchActionMap({ 'pinch-zoom': true }, () => {
            expect(cleanTouchActions('pinch-zoom auto')).toBe('pinch-zoom');
            expect(cleanTouchActions('manipulation pinch-zoom')).toBe('pinch-zoom');
            expect(cleanTouchActions('pinch-zoom manipulation')).toBe('pinch-zoom');
        });
    });

    it('TouchAction.compute calculates expected value from enabled recognizers', () => {
        const expectedPanX = expectedPanAction('pan-x');
        const expectedPanY = expectedPanAction('pan-y');

        manager = new Manager(el, { recognizers: [] });
        expect(manager.touchAction.actions).toBe('auto');

        manager.add(new PanRecognizer({ direction: DIRECTION_HORIZONTAL }));
        expect(manager.touchAction.actions).toBe(expectedPanY);

        manager.add(new PanRecognizer({ direction: DIRECTION_VERTICAL }));
        expect(manager.touchAction.actions).toBe(expectedPanX);

        manager.add(new SwipeRecognizer({ direction: DIRECTION_HORIZONTAL }));
        expect(manager.touchAction.actions).toBe('none');

        manager.remove('pan');
        expect(manager.touchAction.actions).toBe(expectedPanY);

        manager.remove('swipe');
        manager.add(new PressRecognizer());
        expect(manager.touchAction.actions).toBe('auto');

        manager.add(new RotateRecognizer({ enable: false }));
        expect(manager.touchAction.actions).toBe('auto');

        manager.get('rotate')?.set({ enable: true });
        manager.touchAction.update();
        expect(manager.touchAction.actions).toBe('none');

        manager.remove('rotate');
        manager.add(new PinchRecognizer({ enable: true }));
        expect(manager.touchAction.actions).toBe('none');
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
            recognizers: [[PanRecognizer, { direction: DIRECTION_ALL }]],
        });
        expect(el.style.touchAction).toBe('none');
        manager.destroy();
        expect(el.style.touchAction).toBe('manipulation');
        manager = null;
    });

    it('normalizeTouchAction and TouchAction.set handle whitespace/case, non-strings, and invalid values', () => {
        expect(normalizeTouchAction('  PAN-Y   PINCH-ZOOM ')).toBe('pan-y pinch-zoom');

        manager = new Manager(el, { recognizers: [], touchAction: null as unknown as string });
        expect(manager.touchAction.actions).toBe('');
        expect(el.style.touchAction).toBe('');
        manager.destroy();

        manager = new Manager(el, {
            recognizers: [[PanRecognizer, { direction: DIRECTION_HORIZONTAL }]],
            touchAction: ' COMPUTE ',
        });
        expect(manager.touchAction.actions).toBe(expectedPanAction('pan-y'));

        manager.set({ touchAction: ' PAN-X ' });
        expect(manager.touchAction.actions).toBe('pan-x');
        expect(el.style.touchAction).toBe('pan-x');

        manager.set({ touchAction: 'pan-y   pinch-zoom' });
        expect(manager.touchAction.actions).toBe('pan-y pinch-zoom');

        manager.touchAction.set(null as unknown as string);
        manager.touchAction.set(undefined as unknown as string);
        expect(manager.touchAction.actions).toBe('pan-y pinch-zoom');

        manager.set({ touchAction: 'none' });
        expect(el.style.touchAction).toBe('none');
        manager.set({ touchAction: 'not-a-valid-touch-action' });
        expect(el.style.touchAction).toBe('');
    });

    it('TouchAction supports pinch-zoom, compound CSS.supports values, and graceful pan-y fallback', () => {
        manager = new Manager(el, { recognizers: [], touchAction: 'pinch-zoom' });
        expect(manager.touchAction.actions).toBe('pinch-zoom');
        if (window.CSS?.supports?.('touch-action', 'pinch-zoom')) {
            expect(el.style.touchAction).toBe('pinch-zoom');
        }

        manager.set({ touchAction: 'pan-y pinch-zoom' });
        if (window.CSS?.supports?.('touch-action', 'pan-y pinch-zoom')) {
            expect(el.style.touchAction).toBe('pan-y pinch-zoom');
        }

        withTouchActionMap({ 'pan-y pinch-zoom': false, 'pinch-zoom': false }, () => {
            expect(cleanTouchActions('pan-y')).toBe('pan-y');

            manager!.touchAction.set('none');
            expect(el.style.touchAction).toBe('none');
            manager!.touchAction.set('pinch-zoom');
            expect(el.style.touchAction).toBe('');
        });
    });

    it('supportsTouchAction allowlists cache keys and validates tokens', () => {
        expect(supportsTouchAction('')).toBe(false);
        expect(supportsTouchAction('pan-x pan-y pinch-zoom manipulation')).toBe(false);
        expect(supportsTouchAction('constructor')).toBe(false);
        expect(supportsTouchAction('toString')).toBe(false);
        expect(supportsTouchAction('var(--x)')).toBe(false);
        expect(supportsTouchAction('inherit')).toBe(false);
        expect(supportsTouchAction('arbitrary-untrusted-value')).toBe(false);

        expect(isValidTouchActionValue('')).toBe(false);
        expect(isValidTouchActionValue('pan-x pan-y pinch-zoom auto')).toBe(false);
        expect(isValidTouchActionValue('pan-left pan-up')).toBe(true);

        expect(TOUCH_ACTION_MAP.has('arbitrary-untrusted-value')).toBe(false);
        expect(TOUCH_ACTION_MAP.has('var(--x)')).toBe(false);
    });

    it('TouchAction safely no-ops style writes on unstyled targets (document/window) and does not call preventDefault', () => {
        const docMgr = new Manager(document, { recognizers: [], touchAction: 'none' });
        try {
            expect(docMgr.touchAction.actions).toBe('none');
            expect((docMgr.touchAction as unknown as Record<string, unknown>).preventDefaults).toBeUndefined();
            expect((docMgr.touchAction as unknown as Record<string, unknown>).preventSrc).toBeUndefined();

            const ev = createSrcEvent();
            docMgr.recognize(createInputData({ srcEvent: ev }));
            expect(ev.prevented).toBe(false);
        } finally {
            docMgr.destroy();
        }

        const winMgr = new Manager(window, { recognizers: [], touchAction: 'pan-y' });
        try {
            expect(winMgr.touchAction.actions).toBe('pan-y');
        } finally {
            winMgr.destroy();
        }
    });

    it('cleanTouchActions falls back cleanly when pinch-zoom is unsupported, and SSR skips caching', () => {
        withTouchActionMap({ 'pinch-zoom': false }, () => {
            expect(cleanTouchActions('pinch-zoom manipulation')).toBe('manipulation');
            expect(cleanTouchActions('pinch-zoom')).toBe('auto');
        });

        const origCss = window.CSS;
        const hadPanX = TOUCH_ACTION_MAP.has('pan-x');
        const prevPanX = TOUCH_ACTION_MAP.get('pan-x');
        TOUCH_ACTION_MAP.delete('pan-x');
        try {
            Object.defineProperty(window, 'CSS', { configurable: true, value: undefined });
            expect(supportsTouchAction('pan-x')).toBe(false);
            expect(TOUCH_ACTION_MAP.has('pan-x')).toBe(false);
        } finally {
            Object.defineProperty(window, 'CSS', { configurable: true, value: origCss });
            if (hadPanX && prevPanX !== undefined) {
                TOUCH_ACTION_MAP.set('pan-x', prevPanX);
            } else {
                TOUCH_ACTION_MAP.delete('pan-x');
            }
        }
    });
});
