var PREFIXED_TOUCH_ACTION = prefixed(TEST_ELEMENT.style, 'touchAction');
var NATIVE_TOUCH_ACTION = PREFIXED_TOUCH_ACTION !== undefined;

// magical touchAction value
var TOUCH_ACTION_COMPUTE = 'compute';
var TOUCH_ACTION_AUTO = 'auto';
var TOUCH_ACTION_MANIPULATION = 'manipulation';
var TOUCH_ACTION_NONE = 'none';
var TOUCH_ACTION_PAN_X = 'pan-x';
var TOUCH_ACTION_PAN_Y = 'pan-y';
var TOUCH_ACTION_PINCH_ZOOM = 'pinch-zoom';

// If CSS.supports is unavailable (IE 10/11) assume standard values are supported
/** @type {Record<string, boolean>} */
var TOUCH_ACTION_MAP = (NATIVE_TOUCH_ACTION && !(window.CSS && typeof window.CSS.supports === TYPE_FUNCTION)) ? assign(Object.create(null), {
    auto: true,
    manipulation: true,
    'pan-y': true,
    'pan-x': true,
    'pan-x pan-y': true,
    none: true
}) : Object.create(null);

/**
 * Touch Action
 * sets the touchAction property or uses the js alternative
 * @param {Manager} manager
 * @param {TouchActionValue} value
 * @constructor
 */
function TouchAction(manager, value) {
    this.manager = manager;
    this.actions = '';
    this.appliedNative = false;
    /** @type {CssPropBackup|null} */
    this.oldTouchAction = null;
    this._flags = 0;
    /** @type {number|null} */
    this._raf = null;
    /** @type {DomWindow|null} */
    this._rafWin = null;
    this.set(value);
}

/**
 * Flush iOS WebKit's event region on dynamic touch-action changes when no visual paint is scheduled.
 * @param {TouchAction} touchAction
 */
function scheduleTouchActionCommit(touchAction) {
    var element = touchAction.manager.element;
    if (touchAction._raf !== null || !element) {
        return;
    }
    var win = getWindowForElement(element);
    if (win.CSS && typeof win.CSS.supports === TYPE_FUNCTION && win.CSS.supports('-webkit-touch-callout', 'none') &&
        typeof win.requestAnimationFrame === TYPE_FUNCTION) {
        touchAction._rafWin = win;
        touchAction._raf = win.requestAnimationFrame(function() {
            touchAction._raf = null;
            touchAction._rafWin = null;
        });
    }
}

var TA_NONE = 1;
var TA_PAN_X = 2;
var TA_PAN_Y = 4;
var TA_PINCH_ZOOM = 8;

/**
 * restore the original inline touch-action style on the element
 * @param {TouchAction} touchAction
 */
function restoreTouchActionStyle(touchAction) {
    var style = getElementStyle(touchAction.manager.element);
    var saved = touchAction.oldTouchAction;
    if (saved && style) {
        setCssProp(style, PREFIXED_TOUCH_ACTION, saved[0], saved[1]);
        touchAction.oldTouchAction = null;
    }
}

TouchAction.prototype = {
    constructor: TouchAction,

    /**
     * set the touchAction value on the element or enable the polyfill
     * @this {TouchAction}
     * @param {TouchActionValue} value
     * @param {boolean} [enabled]
     */
    set: function(value, enabled) {
        var manager = this.manager;
        var isEnabled = enabled !== undefined ? enabled : boolOrFn(manager.options.enable, [manager]);
        var styleChanged = false;

        if (isEnabled) {
            value = normalizeTouchAction(value);
            if (value == TOUCH_ACTION_COMPUTE) {
                value = this.compute();
            }
        } else {
            value = '';
        }

        // Re-read after enable() / compute() in case a callback destroyed the manager.
        var element = manager.element;
        if (!element) {
            return;
        }
        var style = getElementStyle(element);

        if (isEnabled && style && supportsTouchAction(value)) {
            if (!this.appliedNative || this.actions !== value) {
                if (!this.oldTouchAction) {
                    this.oldTouchAction = getCssProp(style, PREFIXED_TOUCH_ACTION);
                }
                setCssProp(style, PREFIXED_TOUCH_ACTION, value);
                styleChanged = true;
            }
            this.appliedNative = true;
            this._flags = 0;
        } else {
            if (this.appliedNative) {
                restoreTouchActionStyle(this);
                this.appliedNative = false;
                styleChanged = true;
            }
            this._flags = isEnabled ? (
                (hasTouchActionToken(value, TOUCH_ACTION_NONE) ? TA_NONE : 0) |
                (hasTouchActionToken(value, TOUCH_ACTION_PAN_X) ? TA_PAN_X : 0) |
                (hasTouchActionToken(value, TOUCH_ACTION_PAN_Y) ? TA_PAN_Y : 0) |
                (hasTouchActionToken(value, TOUCH_ACTION_PINCH_ZOOM) ? TA_PINCH_ZOOM : 0)
            ) : 0;
        }

        this.actions = value;
        if (styleChanged && manager.input) {
            scheduleTouchActionCommit(this);
        }
        syncTouchListeners(manager);
    },

    /**
     * just re-set the touchAction value
     * @this {TouchAction}
     * @param {boolean} [enabled]
     */
    update: function(enabled) {
        this.set(this.manager.options.touchAction, enabled);
    },

    /**
     * cancel any pending commit and restore the original inline touch-action style
     * @this {TouchAction}
     */
    destroy: function() {
        if (this._raf !== null) {
            var rafWin = this._rafWin;
            if (typeof rafWin.cancelAnimationFrame === TYPE_FUNCTION) {
                rafWin.cancelAnimationFrame(this._raf);
            }
            this._raf = null;
            this._rafWin = null;
        }
        restoreTouchActionStyle(this);
        this.appliedNative = false;
    },

    /**
     * compute the value for the touchAction property based on the recognizer's settings
     * @returns {TouchActionValue} value
     */
    compute: function() {
        var actions = [];
        each(this.manager.recognizers, function(recognizer) {
            if (boolOrFn(recognizer.options.enable, [recognizer])) {
                var ta = recognizer.getTouchAction();
                if (ta && ta.length) {
                    actions.push.apply(actions, ta);
                }
            }
        });
        return cleanTouchActions(actions.join(' '));
    },

    /**
     * this method is called on each input cycle and provides the preventing of the browser behavior
     * @param {HammerInput} input
     */
    preventDefaults: function(input) {
        var srcEvent = input.srcEvent;

        if (this.manager.session.prevented) {
            return this.preventSrc(srcEvent);
        }
        if (this.appliedNative) {
            return;
        }

        var flags = this._flags;
        var hasPanX = flags & TA_PAN_X;
        var hasPanY = flags & TA_PAN_Y;
        var hasPinchZoom = flags & TA_PINCH_ZOOM;
        var singlePointer = input.pointers.length === 1;

        if ((flags & TA_NONE) || (hasPinchZoom && !hasPanX && !hasPanY && singlePointer)) {
            // do not prevent defaults if this is a tap gesture
            if (singlePointer && input.distance < 2 && input.deltaTime < 250) {
                return;
            }
            return this.preventSrc(srcEvent);
        }

        if ((hasPanX && hasPanY) || (hasPinchZoom && !singlePointer)) {
            // `pan-x pan-y` allows all scrolling; `pinch-zoom` allows multi-pointer pinch
            return;
        }

        var direction = input.offsetDirection;
        if ((hasPanY && direction & DIRECTION_HORIZONTAL) ||
            (hasPanX && direction & DIRECTION_VERTICAL)) {
            return this.preventSrc(srcEvent);
        }
    },

    /**
     * call preventDefault to prevent the browser's default behavior (scrolling in most cases)
     * @param {Event} srcEvent
     */
    preventSrc: function(srcEvent) {
        if (srcEvent.cancelable !== false) {
            this.manager.session.prevented = true;
            srcEvent.preventDefault();
        }
    }
};

/**
 * check if a space-separated touch-action string contains a whole token
 * @param {string} actions
 * @param {string} token
 * @returns {boolean}
 */
function hasTouchActionToken(actions, token) {
    return (' ' + actions + ' ').indexOf(' ' + token + ' ') > -1;
}

/**
 * when the touchActions are collected they are not a valid value, so we need to clean things up.
 * @param {string} actions
 * @returns {TouchActionValue}
 */
function cleanTouchActions(actions) {
    var normalized = actions.replace(/\s+/g, ' ');

    // none
    if (hasTouchActionToken(normalized, TOUCH_ACTION_NONE)) {
        return TOUCH_ACTION_NONE;
    }

    var hasPanX = hasTouchActionToken(normalized, TOUCH_ACTION_PAN_X);
    var hasPanY = hasTouchActionToken(normalized, TOUCH_ACTION_PAN_Y);
    var hasPinchZoom = hasTouchActionToken(normalized, TOUCH_ACTION_PINCH_ZOOM);

    // if both pan-x and pan-y are set (different recognizers
    // for different directions, e.g. horizontal pan but vertical swipe?)
    // we need none (as otherwise with pan-x pan-y combined none of these
    // recognizers will work, since the browser would handle all panning)
    if (hasPanX && hasPanY) {
        return TOUCH_ACTION_NONE;
    }

    // pinch-zoom restricts all panning (strictly narrower than pan-x / pan-y);
    // return it even when native pinch-zoom is unsupported so JS fallback handles it
    if (hasPinchZoom) {
        return TOUCH_ACTION_PINCH_ZOOM;
    }

    // pan-x OR pan-y (preserve native pinch-zoom when supported and no multi-touch recognizer blocked it)
    if (hasPanX || hasPanY) {
        var panAction = hasPanX ? TOUCH_ACTION_PAN_X : TOUCH_ACTION_PAN_Y;
        var withPinchZoom = panAction + ' ' + TOUCH_ACTION_PINCH_ZOOM;
        return supportsTouchAction(withPinchZoom) ? withPinchZoom : panAction;
    }

    // manipulation
    if (hasTouchActionToken(normalized, TOUCH_ACTION_MANIPULATION)) {
        return TOUCH_ACTION_MANIPULATION;
    }

    return TOUCH_ACTION_AUTO;
}

/**
 * check (and cache) whether the browser natively supports a CSS touch-action value
 * @param {string} value
 * @returns {boolean}
 */
function supportsTouchAction(value) {
    if (!NATIVE_TOUCH_ACTION || !value) {
        return false;
    }
    if (TOUCH_ACTION_MAP[value] === undefined) {
        TOUCH_ACTION_MAP[value] = !!(window.CSS && typeof window.CSS.supports === TYPE_FUNCTION &&
            window.CSS.supports('touch-action', value));
    }
    return TOUCH_ACTION_MAP[value];
}

/**
 * normalize a touch-action option string
 * @param {string} value
 * @returns {string}
 */
function normalizeTouchAction(value) {
    return value.toLowerCase().trim().replace(/\s+/g, ' ');
}
