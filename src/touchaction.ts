import {
    TOUCH_ACTION_AUTO,
    TOUCH_ACTION_MANIPULATION,
    TOUCH_ACTION_NONE,
    TOUCH_ACTION_PAN_X,
    TOUCH_ACTION_PAN_Y,
    TOUCH_ACTION_PINCH_ZOOM,
} from './constants.ts';
import { DIR_HORIZONTAL, DIR_VERTICAL } from './geometry.ts';
import type { Recognizer } from './recognizer.ts';
import { isEnabled } from './utils.ts';

function resolveTouchActionFlags(
    hasNone: boolean,
    hasPanX: boolean,
    hasPanY: boolean,
    hasPinchZoom: boolean,
    hasManipulation: boolean,
): string {
    if (hasNone || (hasPanX && hasPanY)) {
        return TOUCH_ACTION_NONE;
    }

    // pan-x OR pan-y (preserve native pinch-zoom when supported and no multi-touch recognizer blocked it)
    if (hasPanX || hasPanY) {
        const panAction = hasPanX ? TOUCH_ACTION_PAN_X : TOUCH_ACTION_PAN_Y;
        const withPinchZoom = `${panAction} ${TOUCH_ACTION_PINCH_ZOOM}`;
        return supportsTouchAction(withPinchZoom) ? withPinchZoom : panAction;
    }

    // pinch-zoom (more restrictive than manipulation; falls through when unsupported, e.g. Safari)
    if (hasPinchZoom && supportsTouchAction(TOUCH_ACTION_PINCH_ZOOM)) {
        return TOUCH_ACTION_PINCH_ZOOM;
    }

    if (hasManipulation) {
        return TOUCH_ACTION_MANIPULATION;
    }

    return TOUCH_ACTION_AUTO;
}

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
            if (token === TOUCH_ACTION_NONE) {
                return TOUCH_ACTION_NONE;
            }
            if (token === TOUCH_ACTION_PAN_X) {
                hasPanX = true;
            } else if (token === TOUCH_ACTION_PAN_Y) {
                hasPanY = true;
            } else if (token === TOUCH_ACTION_PINCH_ZOOM) {
                hasPinchZoom = true;
            } else if (token === TOUCH_ACTION_MANIPULATION) {
                hasManipulation = true;
            }
        }
    }

    return resolveTouchActionFlags(false, hasPanX, hasPanY, hasPinchZoom, hasManipulation);
}

/**
 * Reduce space-separated touch-action tokens into a single valid CSS `touch-action` value.
 */
export function cleanTouchActions(actions: string): string {
    let hasNone = false;
    let hasPanX = false;
    let hasPanY = false;
    let hasPinchZoom = false;
    let hasManipulation = false;

    for (const token of actions.split(/\s+/)) {
        if (token === TOUCH_ACTION_NONE) {
            hasNone = true;
        } else if (token === TOUCH_ACTION_PAN_X) {
            hasPanX = true;
        } else if (token === TOUCH_ACTION_PAN_Y) {
            hasPanY = true;
        } else if (token === TOUCH_ACTION_PINCH_ZOOM) {
            hasPinchZoom = true;
        } else if (token === TOUCH_ACTION_MANIPULATION) {
            hasManipulation = true;
        }
    }

    return resolveTouchActionFlags(hasNone, hasPanX, hasPanY, hasPinchZoom, hasManipulation);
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
        actions.push(TOUCH_ACTION_PAN_Y);
    }
    if (direction & DIR_VERTICAL) {
        actions.push(TOUCH_ACTION_PAN_X);
    }
    return actions;
}
