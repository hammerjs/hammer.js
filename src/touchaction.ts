import { DIR_HORIZONTAL, DIR_VERTICAL } from './geometry.ts';
import type { Recognizer } from './recognizer.ts';
import { isEnabled } from './utils.ts';

/**
 * Compute the CSS `touch-action` value from all enabled recognizers.
 */
export function computeTouchAction(recognizers: readonly Recognizer[]): string {
    let hasPanX = false;
    let hasPanY = false;
    let hasPinchZoom = false;
    let hasManipulation = false;

    for (const recognizer of recognizers) {
        if (!isEnabled(recognizer.options.enable, recognizer)) {
            continue;
        }
        const actions = recognizer.getTouchAction();
        if (!actions?.length) {
            continue;
        }
        for (const token of actions) {
            if (token === 'none') {
                return 'none';
            }
            if (token === 'pan-x') {
                hasPanX = true;
            } else if (token === 'pan-y') {
                hasPanY = true;
            } else if (token === 'pinch-zoom') {
                hasPinchZoom = true;
            } else if (token === 'manipulation') {
                hasManipulation = true;
            }
        }
    }

    if (hasPanX && hasPanY) {
        return 'none';
    }

    // pan-x OR pan-y (preserve native pinch-zoom when supported and no multi-touch recognizer blocked it)
    if (hasPanX || hasPanY) {
        const panAction = hasPanX ? 'pan-x' : 'pan-y';
        const withPinchZoom = `${panAction} pinch-zoom`;
        return supportsTouchAction(withPinchZoom) ? withPinchZoom : panAction;
    }

    // pinch-zoom (more restrictive than manipulation; falls through when unsupported, e.g. Safari)
    if (hasPinchZoom && supportsTouchAction('pinch-zoom')) {
        return 'pinch-zoom';
    }

    if (hasManipulation) {
        return 'manipulation';
    }

    return 'auto';
}

export function supportsTouchAction(value: string): boolean {
    if (!value) {
        return false;
    }
    const css = globalThis.CSS;
    return typeof css?.supports === 'function' && Boolean(css.supports('touch-action', value));
}

/**
 * Normalize a `touch-action` option string.
 */
export function normalizeTouchAction(value: string): string {
    return value.toLowerCase().trim().replace(/\s+/g, ' ');
}

/**
 * Derive CSS `touch-action` tokens from an internal direction mask (`Pan`, `Swipe`).
 */
export function getDirectionTouchAction(direction: number): string[] {
    const actions: string[] = [];
    if (direction & DIR_HORIZONTAL) {
        actions.push('pan-y');
    }
    if (direction & DIR_VERTICAL) {
        actions.push('pan-x');
    }
    return actions;
}
