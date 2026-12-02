import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hammer } from '../../src/hammer.ts';
import { Manager } from '../../src/manager.ts';
import { Recognizer } from '../../src/recognizer.ts';
import type { RecognizerState } from '../../src/recognizer.ts';
import { Pan } from '../../src/recognizers/pan.ts';
import { Pinch } from '../../src/recognizers/pinch.ts';
import { Press } from '../../src/recognizers/press.ts';
import { Rotate } from '../../src/recognizers/rotate.ts';
import { Swipe } from '../../src/recognizers/swipe.ts';
import { Tap } from '../../src/recognizers/tap.ts';
import { computeTouchAction } from '../../src/touch_action.ts';
import { cleanupHitAreas, createHitArea } from '../helpers/dom.ts';

function expectedPanAction(axis: 'pan-x' | 'pan-y'): string {
    const compound = `${axis} pinch-zoom`;
    return CSS.supports('touch-action', compound) ? compound : axis;
}

class ActionRecognizer extends Recognizer {
    private readonly tokens: string[];
    constructor(tokens: string[]) {
        super();
        this.tokens = tokens;
    }
    override process(): RecognizerState {
        return 'failed';
    }
    override getTouchAction(): string[] {
        return this.tokens;
    }
}

function combineActions(...tokens: string[]): string {
    return computeTouchAction([new ActionRecognizer(tokens)]);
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
        const nativePinchZoom = CSS.supports('touch-action', 'pinch-zoom');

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

        manager.remove('pinch');
        const tap = new Tap({ pointers: 1 });
        manager.add(tap);
        expect(manager.touchAction).toBe('manipulation');
        tap.set({ pointers: 2 });
        expect(manager.touchAction).toBe('none');
        tap.set({ pointers: 0 });
        expect(manager.touchAction).toBe('manipulation');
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

    it('Manager.set updates touch-action and restores on invalid values', () => {
        manager = new Manager(el, {
            recognizers: [new Pan({ direction: 'horizontal' })],
            touchAction: 'compute',
        });
        expect(manager.touchAction).toBe(expectedPanAction('pan-y'));

        manager.set({ touchAction: 'pan-x' });
        expect(manager.touchAction).toBe('pan-x');
        expect(el.style.touchAction).toBe('pan-x');

        manager.set({ touchAction: 'none' });
        expect(el.style.touchAction).toBe('none');
        manager.set({ touchAction: 'not-a-valid-touch-action' });
        expect(el.style.touchAction).toBe('');
    });

    it('touch-action supports pinch-zoom, compound CSS.supports values, and graceful pan-y fallback', () => {
        manager = new Manager(el, { recognizers: [], touchAction: 'pinch-zoom' });
        expect(manager.touchAction).toBe('pinch-zoom');
        if (CSS.supports('touch-action', 'pinch-zoom')) {
            expect(el.style.touchAction).toBe('pinch-zoom');
        }

        manager.set({ touchAction: 'pan-y pinch-zoom' });
        if (CSS.supports('touch-action', 'pan-y pinch-zoom')) {
            expect(el.style.touchAction).toBe('pan-y pinch-zoom');
        }

        withTouchActionSupport({ 'pan-y pinch-zoom': false, 'pinch-zoom': false }, () => {
            expect(computeTouchAction([new ActionRecognizer(['pan-y'])])).toBe('pan-y');

            manager!.set({ touchAction: 'none' });
            expect(el.style.touchAction).toBe('none');
            manager!.set({ touchAction: 'pinch-zoom' });
            expect(el.style.touchAction).toBe('');
        });
    });

    it('touch-action safely no-ops style writes on unstyled targets (document/window) and does not call preventDefault', () => {
        const docMgr = new Manager(document, { recognizers: [], touchAction: 'none' });
        try {
            expect(docMgr.touchAction).toBe('none');

            const ev = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1 });
            document.dispatchEvent(ev);
            expect(ev.defaultPrevented).toBe(false);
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

    it('computeTouchAction falls back cleanly when pinch-zoom is unsupported', () => {
        withTouchActionSupport({ 'pinch-zoom': false }, () => {
            expect(computeTouchAction([new ActionRecognizer(['pinch-zoom', 'manipulation'])])).toBe('manipulation');
            expect(computeTouchAction([new ActionRecognizer(['pinch-zoom'])])).toBe('auto');
        });
    });

    it('schedules a coalesced commit frame on dynamic touch-action transitions on iOS WebKit and cancels it on destroy', () => {
        vi.useFakeTimers();
        const origSupports = window.CSS.supports.bind(window.CSS);
        let iosTouchCallout = false;
        const supportsSpy = vi.spyOn(window.CSS, 'supports').mockImplementation((propOrCondition: string, value?: string) => {
            if (propOrCondition === '-webkit-touch-callout' && value === 'none') {
                return iosTouchCallout;
            }
            return value !== undefined ? origSupports(propOrCondition, value) : origSupports(propOrCondition);
        });
        try {
            const rafSpy = vi.spyOn(globalThis, 'requestAnimationFrame');
            const cafSpy = vi.spyOn(globalThis, 'cancelAnimationFrame');

            // Non-iOS engines do not schedule extra commit rAFs
            manager = new Manager(el, { recognizers: [new Tap()] });
            manager.set({ touchAction: 'none' });
            expect(rafSpy).toHaveBeenCalledTimes(0);
            manager.destroy();
            manager = null;

            // iOS WebKit: initial mount does not schedule a commit rAF
            iosTouchCallout = true;
            manager = new Manager(el, { recognizers: [new Tap()] });
            expect(rafSpy).toHaveBeenCalledTimes(0);

            // Setting the same touch-action again does not schedule a commit rAF
            manager.set({ touchAction: 'manipulation' });
            expect(rafSpy).toHaveBeenCalledTimes(0);

            // Dynamic transition schedules a single coalesced rAF even across back-to-back updates
            manager.set({ touchAction: 'none' });
            manager.set({ touchAction: 'pan-y' });
            expect(rafSpy).toHaveBeenCalledTimes(1);

            // Next frame clears the pending handle so a later transition schedules a fresh commit rAF
            vi.advanceTimersByTime(16);
            manager.set({ enable: false });
            expect(rafSpy).toHaveBeenCalledTimes(2);

            // destroy() cancels any pending commit rAF cleanly
            manager.destroy();
            manager = null;
            expect(cafSpy).toHaveBeenCalledTimes(1);
            expect(vi.getTimerCount()).toBe(0);

            // Re-enabling from disabled schedules a commit rAF, and missing requestAnimationFrame no-ops safely
            rafSpy.mockRestore();
            cafSpy.mockRestore();
            vi.stubGlobal('requestAnimationFrame', undefined);
            manager = new Manager(el, { recognizers: [new Tap()] });
            manager.set({ enable: false });
            manager.set({ enable: true });
            expect(manager.touchAction).toBe('manipulation');
        } finally {
            supportsSpy.mockRestore();
            vi.unstubAllGlobals();
            vi.useRealTimers();
        }
    });
});
