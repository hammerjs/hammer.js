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
    this._disabled = false;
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
var TA_PINCH_ZOOM = 32;
// CSS touch-action directional tokens name the content direction revealed (opposite finger drag),
// aligned directly with DIRECTION_* bits (2/4/8/16) so preventDefaults() is a single bitwise AND.
/** @type {Record<string, number>} */
var TOUCH_ACTION_FLAG_MAP = assign(Object.create(null), {
    none: TA_NONE,
    'pan-x': DIRECTION_HORIZONTAL,
    'pan-y': DIRECTION_VERTICAL,
    'pan-left': DIRECTION_RIGHT,
    'pan-right': DIRECTION_LEFT,
    'pan-up': DIRECTION_DOWN,
    'pan-down': DIRECTION_UP,
    'pinch-zoom': TA_PINCH_ZOOM
});

/**
 * restore the original inline touch-action style on the element (respecting stacked Managers)
 * @param {TouchAction} touchAction
 */
function restoreTouchActionStyle(touchAction) {
    var element = touchAction.manager.element;
    var style = getElementStyle(element);
    var saved = touchAction.oldTouchAction;
    if (saved && style) {
        updateElementStyle(element, style, PREFIXED_TOUCH_ACTION, touchAction, '', saved);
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
        this._disabled = !isEnabled;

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
                updateElementStyle(element, style, PREFIXED_TOUCH_ACTION, this, value);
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
            var flags = 0;
            if (isEnabled && value) {
                var tokens = splitStr(value);
                for (var i = 0; i < tokens.length; i++) {
                    flags |= TOUCH_ACTION_FLAG_MAP[tokens[i]] || 0;
                }
                // `pan-x pan-y pinch-zoom` allows all panning and zooming (= `manipulation`)
                if (flags === (DIRECTION_ALL | TA_PINCH_ZOOM)) {
                    flags = 0;
                }
            }
            this._flags = flags;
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
        var manager = this.manager;
        var actions = [];
        each(manager.recognizers.slice(), function(recognizer) {
            if (recognizer.manager === manager && boolOrFn(recognizer.options.enable, [recognizer]) &&
                recognizer.manager === manager) {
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
        if (!flags) {
            return;
        }
        var hasPan = flags & DIRECTION_ALL;
        var hasPinchZoom = flags & TA_PINCH_ZOOM;
        var singlePointer = input.pointers.length === 1;

        if ((flags & TA_NONE) ||
            (!singlePointer && !hasPinchZoom && hasPan) ||
            (singlePointer && hasPinchZoom && !hasPan)) {
            // do not prevent defaults if this is a tap gesture
            if (singlePointer && input.distance < 2 && input.deltaTime < 250) {
                return;
            }
            return this.preventSrc(srcEvent);
        }

        var direction = input.offsetDirection;
        if (singlePointer && direction !== DIRECTION_NONE && !(flags & direction)) {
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
    return value == null ? '' : String(value).toLowerCase().trim().replace(/\s+/g, ' ');
}
