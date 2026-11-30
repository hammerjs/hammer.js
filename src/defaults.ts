import { TOUCH_ACTION_COMPUTE } from './constants.ts';
import type { CssProps, HammerDefaults } from './types.ts';

export const DEFAULT_CSS_PROPS: CssProps = {
    /**
     * Disables text selection to improve the dragging gesture. Mainly for desktop browsers.
     */
    userSelect: 'none',

    /**
     * Disables the default callout shown when you touch and hold a touch target on iOS Safari.
     */
    touchCallout: 'none',

    /**
     * Overrides the highlight color shown when the user taps a link or clickable element on mobile WebKit/Blink.
     */
    tapHighlightColor: 'rgba(0,0,0,0)',
};

/**
 * Default settings shared by `Manager` and `Hammer` (preset recognizers are attached by `hammer.ts`
 * so importing `Manager` directly stays tree-shakeable).
 */
export const HAMMER_DEFAULTS: HammerDefaults = {
    domEvents: false,
    touchAction: TOUCH_ACTION_COMPUTE,
    enable: true,
    pointerTypes: null,
    inputTarget: null,
    cssProps: DEFAULT_CSS_PROPS,
};
