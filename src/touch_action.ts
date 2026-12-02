import { DIR_HORIZONTAL, DIR_VERTICAL } from './geometry.ts';
import type { Recognizer } from './recognizer.ts';
import { isEnabled, supportsCss } from './utils.ts';

/** CSS `touch-action` option value (`'compute'` derives automatically from enabled recognizers). */
export type TouchAction =
    | 'compute'
    | 'auto'
    | 'none'
    | 'pan-x'
    | 'pan-y'
    | 'manipulation'
    | 'pinch-zoom'
    | (string & {});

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
        for (const token of recognizer.getTouchAction()) {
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

    // pinch-zoom restricts panning (strictly narrower than pan-x/pan-y)
    if (hasPinchZoom && supportsCss('touch-action', 'pinch-zoom')) {
        return 'pinch-zoom';
    }

    // pan-x OR pan-y (preserve native pinch-zoom when supported and no multi-touch recognizer blocked it)
    if (hasPanX || hasPanY) {
        const panAction = hasPanX ? 'pan-x' : 'pan-y';
        const withPinchZoom = `${panAction} pinch-zoom`;
        return supportsCss('touch-action', withPinchZoom) ? withPinchZoom : panAction;
    }

    if (hasManipulation) {
        return 'manipulation';
    }

    return 'auto';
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
