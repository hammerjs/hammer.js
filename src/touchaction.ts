import {
    TOUCH_ACTION_AUTO,
    TOUCH_ACTION_COMPUTE,
    TOUCH_ACTION_MANIPULATION,
    TOUCH_ACTION_NONE,
    TOUCH_ACTION_PAN_X,
    TOUCH_ACTION_PAN_Y,
    TOUCH_ACTION_PINCH_ZOOM,
} from './constants.ts';
import type { Manager } from './manager.ts';
import { boolOrFn, splitStr } from './utils.ts';

export const VALID_TOUCH_ACTION_TOKENS: Set<string> = new Set([
    'auto',
    'none',
    'manipulation',
    'pan-x',
    'pan-left',
    'pan-right',
    'pan-y',
    'pan-up',
    'pan-down',
    'pinch-zoom',
]);

export const TOUCH_ACTION_MAP: Map<string, boolean> = new Map();

interface StyledTarget {
    style?: CSSStyleDeclaration;
}

/**
 * Manages the native CSS `touch-action` property on the manager's element.
 */
export class TouchAction {
    manager: Manager;
    actions: string;
    oldTouchAction: string | undefined;

    constructor(manager: Manager, value: string) {
        this.manager = manager;
        this.actions = '';
        this.oldTouchAction = undefined;
        this.set(value);
    }

    /**
     * Set the CSS `touch-action` value on the element.
     */
    set(value: string): void {
        if (typeof value !== 'string') {
            return;
        }
        value = normalizeTouchAction(value);

        if (value === TOUCH_ACTION_COMPUTE) {
            value = this.compute();
        }

        const element = this.manager.element as StyledTarget | null;
        if (element?.style) {
            if (supportsTouchAction(value)) {
                if (this.oldTouchAction === undefined) {
                    this.oldTouchAction = element.style.touchAction;
                }
                if (element.style.touchAction !== value) {
                    element.style.touchAction = value;
                }
            } else if (this.oldTouchAction !== undefined) {
                element.style.touchAction = this.oldTouchAction;
                this.oldTouchAction = undefined;
            }
        }
        this.actions = value;
    }

    /**
     * Re-apply the current `touchAction` option value.
     */
    update(): void {
        this.set(this.manager.options.touchAction);
    }

    /**
     * Restore the original inline `touch-action` style on the element.
     */
    destroy(): void {
        const element = this.manager.element as StyledTarget | null;
        if (this.oldTouchAction !== undefined && element?.style) {
            element.style.touchAction = this.oldTouchAction;
            this.oldTouchAction = undefined;
        }
    }

    /**
     * Compute the CSS `touch-action` value based on all enabled recognizers.
     */
    compute(): string {
        const actions: string[] = [];
        for (const recognizer of this.manager.recognizers) {
            if (boolOrFn(recognizer.options.enable, [recognizer])) {
                const ta = recognizer.getTouchAction();
                if (ta?.length) {
                    actions.push(...ta);
                }
            }
        }
        return cleanTouchActions(actions.join(' '));
    }
}

function hasTouchActionToken(actions: string, token: string): boolean {
    return ` ${actions} `.includes(` ${token} `);
}

/**
 * Reduce collected touch-action tokens into a single valid CSS `touch-action` value.
 */
export function cleanTouchActions(actions: string): string {
    const normalized = actions.replace(/\s+/g, ' ');

    if (hasTouchActionToken(normalized, TOUCH_ACTION_NONE)) {
        return TOUCH_ACTION_NONE;
    }

    const hasPanX = hasTouchActionToken(normalized, TOUCH_ACTION_PAN_X);
    const hasPanY = hasTouchActionToken(normalized, TOUCH_ACTION_PAN_Y);

    if (hasPanX && hasPanY) {
        return TOUCH_ACTION_NONE;
    }

    // pan-x OR pan-y (preserve native pinch-zoom when supported and no multi-touch recognizer blocked it)
    if (hasPanX || hasPanY) {
        const panAction = hasPanX ? TOUCH_ACTION_PAN_X : TOUCH_ACTION_PAN_Y;
        const withPinchZoom = `${panAction} ${TOUCH_ACTION_PINCH_ZOOM}`;
        return supportsTouchAction(withPinchZoom) ? withPinchZoom : panAction;
    }

    // pinch-zoom (more restrictive than manipulation; falls through when unsupported, e.g. Safari)
    if (hasTouchActionToken(normalized, TOUCH_ACTION_PINCH_ZOOM) &&
        supportsTouchAction(TOUCH_ACTION_PINCH_ZOOM)) {
        return TOUCH_ACTION_PINCH_ZOOM;
    }

    if (hasTouchActionToken(normalized, TOUCH_ACTION_MANIPULATION)) {
        return TOUCH_ACTION_MANIPULATION;
    }

    return TOUCH_ACTION_AUTO;
}

export function isValidTouchActionValue(value: string): boolean {
    const tokens = splitStr(value);
    return tokens.length > 0 && tokens.length <= 3 &&
        tokens.every((token) => VALID_TOUCH_ACTION_TOKENS.has(token));
}

export function supportsTouchAction(value: string): boolean {
    if (!value) {
        return false;
    }
    if (TOUCH_ACTION_MAP.has(value)) {
        return TOUCH_ACTION_MAP.get(value)!;
    }
    if (!isValidTouchActionValue(value)) {
        return false;
    }
    const css = globalThis.CSS;
    if (typeof css?.supports !== 'function') {
        return false;
    }
    const supported = Boolean(css.supports('touch-action', value));
    TOUCH_ACTION_MAP.set(value, supported);
    return supported;
}

/**
 * Normalize a `touch-action` option string.
 */
export function normalizeTouchAction(value: string): string {
    return value.toLowerCase().trim().replace(/\s+/g, ' ');
}
