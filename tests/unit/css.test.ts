import { afterEach, describe, expect, it } from 'vitest';
import { InlineStyles } from '../../src/inline_styles.ts';
import type { CssProps } from '../../src/inline_styles.ts';
import { Manager } from '../../src/manager.ts';
import { Pan } from '../../src/recognizers/pan.ts';
import { cleanupHitAreas, createHitArea } from '../helpers/dom.ts';

describe('InlineStyles (src/inline_styles.ts)', () => {
    afterEach(() => {
        cleanupHitAreas();
    });

    it('applies camelCase and kebab-case properties and restores original inline values', () => {
        const el = createHitArea();
        el.style.color = 'red';
        el.style.touchAction = 'auto';

        const styles = new InlineStyles(el);
        styles.apply({
            color: 'blue',
            touchAction: 'none',
            'background-color': 'rgb(1, 2, 3)',
            'border-color': 'rgb(4, 5, 6)',
        });

        expect(el.style.color).toBe('blue');
        expect(el.style.touchAction).toBe('none');
        expect(el.style.backgroundColor).toBe('rgb(1, 2, 3)');
        expect(el.style.borderColor).toBe('rgb(4, 5, 6)');

        styles.restore();
        expect(el.style.color).toBe('red');
        expect(el.style.touchAction).toBe('auto');
        expect(el.style.backgroundColor).toBe('silver');
        expect(el.style.borderColor).toBe('');
    });

    it('preserves the initial inline snapshot across multiple apply() calls and makes restore() idempotent', () => {
        const el = createHitArea();
        el.style.touchAction = 'manipulation';

        const styles = new InlineStyles(el);
        styles.apply({ touchAction: 'pan-x' });
        expect(el.style.touchAction).toBe('pan-x');

        styles.apply({ touchAction: 'none' });
        expect(el.style.touchAction).toBe('none');

        styles.restore();
        expect(el.style.touchAction).toBe('manipulation');

        // Calling restore() again after clearing must not overwrite subsequent user changes
        el.style.touchAction = 'pan-y';
        styles.restore();
        expect(el.style.touchAction).toBe('pan-y');
    });

    it('resolves webkit-prefixed properties and skips unsupported properties or invalid values', () => {
        const el = createHitArea();
        const styles = new InlineStyles(el);

        styles.apply({
            userSelect: 'none',
            tapHighlightColor: 'rgba(0, 0, 0, 0)',
            touchCallout: 'none',
            unsupportedFakeProp: 'none',
            '-webkit-unsupported-fake-prop': 'none',
            touchAction: 'not-a-valid-value',
        });

        const expectedUserSelect = CSS.supports('user-select', 'none')
            ? 'user-select'
            : (CSS.supports('-webkit-user-select', 'none') ? '-webkit-user-select' : null);
        if (expectedUserSelect) {
            expect(el.style.getPropertyValue(expectedUserSelect)).toBe('none');
        }
        if (CSS.supports('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)')) {
            expect(el.style.getPropertyValue('-webkit-tap-highlight-color')).not.toBe('');
        }
        expect(el.style.getPropertyValue('-webkit-unsupported-fake-prop')).toBe('');
        expect(el.style.touchAction).toBe('');
        expect('undefined' in el.style).toBe(false);

        styles.restore();
        if (expectedUserSelect) {
            expect(el.style.getPropertyValue(expectedUserSelect)).toBe('');
        }
        expect(el.style.getPropertyValue('-webkit-tap-highlight-color')).toBe('');
    });

    it('supports explicit webkit-prefixed keys and ignores non-CSS / hostile keys', () => {
        const el = createHitArea();
        const origProto = Object.getPrototypeOf(el.style);
        el.style.color = 'green';

        const hostile = JSON.parse(
            '{"__proto__":{"color":"black"},"length":"99","parentRule":"bad","0":"color","webkitUserSelect":"none","-webkit-user-select":"none"}',
        ) as CssProps;
        const styles = new InlineStyles(el);
        styles.apply(hostile);

        expect(Object.getPrototypeOf(el.style)).toBe(origProto);
        expect(el.style.color).toBe('green');
        if (CSS.supports('-webkit-user-select', 'none')) {
            expect(el.style.getPropertyValue('-webkit-user-select')).toBe('none');
        }

        styles.restore();
        expect(el.style.getPropertyValue('-webkit-user-select')).toBe('');
    });

    it('safely no-ops on unstyled targets (window, document)', () => {
        for (const target of [window, document]) {
            const styles = new InlineStyles(target);
            expect(() => styles.apply({ touchAction: 'none', userSelect: 'none' })).not.toThrow();
            expect(() => styles.restore()).not.toThrow();
        }
    });

    it('Manager.set({ cssProps: false }) preserves computed touch-action and destroy() restores original value', () => {
        const el = createHitArea();
        el.style.touchAction = 'manipulation';
        el.style.userSelect = 'text';

        const mc = new Manager(el, {
            recognizers: [new Pan({ direction: 'all' })],
        });
        expect(el.style.touchAction).toBe('none');

        mc.set({ cssProps: false });
        expect(el.style.userSelect).toBe('text');
        expect(el.style.touchAction).toBe('none');
        expect(mc.touchAction).toBe('none');

        mc.destroy();
        expect(el.style.touchAction).toBe('manipulation');
        expect(el.style.userSelect).toBe('text');
    });

    it('InlineStyles.destroy() restores styles and releases the element reference', () => {
        const el = createHitArea();
        el.style.color = 'red';
        const styles = new InlineStyles(el);
        styles.apply({ color: 'blue' });
        expect(el.style.color).toBe('blue');

        styles.destroy();
        expect(el.style.color).toBe('red');

        // Subsequent apply calls after destroy are no-ops because the element reference was cleared
        styles.apply({ color: 'green' });
        expect(el.style.color).toBe('red');
    });

    it('InlineStyles preserves !important priority, custom property casing, and single-property restore()', () => {
        const el = createHitArea();
        el.style.setProperty('touch-action', 'pan-y', 'important');
        el.style.setProperty('--gestureActive', '0');

        const styles = new InlineStyles(el);
        styles.apply({ touchAction: 'none', '--gestureActive': '1', userSelect: 'none' });
        expect(el.style.getPropertyValue('touch-action')).toBe('none');
        expect(el.style.getPropertyPriority('touch-action')).toBe('');
        expect(el.style.getPropertyValue('--gestureActive')).toBe('1');

        styles.restore('touch-action');
        expect(el.style.getPropertyValue('touch-action')).toBe('pan-y');
        expect(el.style.getPropertyPriority('touch-action')).toBe('important');

        styles.restore();
        expect(el.style.getPropertyValue('user-select')).toBe('');
        expect(el.style.getPropertyValue('--gestureActive')).toBe('0');
    });

    it('gracefully handles environments without CSS.supports (such as jsdom)', () => {
        const el = createHitArea();
        const origCss = globalThis.CSS;
        Object.defineProperty(globalThis, 'CSS', { value: undefined, configurable: true, writable: true });
        try {
            const mgr = new Manager(el, { recognizers: [new Pan({ direction: 'horizontal' })] });
            expect(mgr.touchAction).toBe('pan-y');
            expect(el.style.getPropertyValue('touch-action')).toBe('');
            mgr.destroy();
        } finally {
            Object.defineProperty(globalThis, 'CSS', { value: origCss, configurable: true, writable: true });
        }
    });
});
