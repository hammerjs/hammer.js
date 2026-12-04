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
var TOUCH_ACTION_MAP = (NATIVE_TOUCH_ACTION && !(window.CSS && window.CSS.supports)) ? {
    auto: true,
    manipulation: true,
    'pan-y': true,
    'pan-x': true,
    'pan-x pan-y': true,
    none: true
} : {};

/**
 * Touch Action
 * sets the touchAction property or uses the js alternative
 * @param {Manager} manager
 * @param {String} value
 * @constructor
 */
function TouchAction(manager, value) {
    this.manager = manager;
    this.actions = '';
    this.appliedNative = false;
    this._flags = 0;
    this._raf = null;
    this.set(value);
}

/**
 * Flush iOS WebKit's event region on dynamic touch-action changes when no visual paint is scheduled.
 * @param {TouchAction} touchAction
 */
function scheduleTouchActionCommit(touchAction) {
    if (touchAction._raf === null &&
        window.CSS && window.CSS.supports && window.CSS.supports('-webkit-touch-callout', 'none') &&
        typeof window.requestAnimationFrame === TYPE_FUNCTION) {
        touchAction._raf = window.requestAnimationFrame(function() {
            touchAction._raf = null;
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
    var element = touchAction.manager.element;
    if (touchAction.oldTouchAction !== undefined && element && element.style) {
        setCssProp(element.style, PREFIXED_TOUCH_ACTION, touchAction.oldTouchAction, touchAction.oldTouchActionPriority);
        touchAction.oldTouchAction = undefined;
        touchAction.oldTouchActionPriority = '';
    }
}

TouchAction.prototype = {
    constructor: TouchAction,

    /**
     * set the touchAction value on the element or enable the polyfill
     * @param {String} value
     * @param {Boolean} [enabled]
     */
    set: function(value, enabled) {
        var manager = this.manager;
        var isEnabled = enabled !== undefined ? enabled : boolOrFn(manager.options.enable, [manager]);
        var styleChanged = false;
        if (!isEnabled) {
            if (this.appliedNative) {
                restoreTouchActionStyle(this);
                this.appliedNative = false;
                styleChanged = true;
            }
            this.actions = '';
            this._flags = 0;
            if (styleChanged && manager.input) {
                scheduleTouchActionCommit(this);
            }
            syncTouchListeners(manager);
            return;
        }

        value = normalizeTouchAction(value);

        // find out the touch-action by the event handlers
        if (value == TOUCH_ACTION_COMPUTE) {
            value = this.compute();
        }

        var element = manager.element;
        if (element && element.style && supportsTouchAction(value)) {
            if (!this.appliedNative || this.actions !== value) {
                if (this.oldTouchAction === undefined) {
                    var saved = getCssProp(element.style, PREFIXED_TOUCH_ACTION);
                    this.oldTouchAction = saved[0];
                    this.oldTouchActionPriority = saved[1];
                }
                setCssProp(element.style, PREFIXED_TOUCH_ACTION, value);
                styleChanged = true;
            }
            this.appliedNative = true;
        } else {
            if (this.appliedNative) {
                restoreTouchActionStyle(this);
                this.appliedNative = false;
                styleChanged = true;
            }
            this._flags =
                (hasTouchActionToken(value, TOUCH_ACTION_NONE) ? TA_NONE : 0) |
                (hasTouchActionToken(value, TOUCH_ACTION_PAN_X) ? TA_PAN_X : 0) |
                (hasTouchActionToken(value, TOUCH_ACTION_PAN_Y) ? TA_PAN_Y : 0) |
                (hasTouchActionToken(value, TOUCH_ACTION_PINCH_ZOOM) ? TA_PINCH_ZOOM : 0);
        }
        this.actions = value;
        if (styleChanged && manager.input) {
            scheduleTouchActionCommit(this);
        }
        syncTouchListeners(manager);
    },

    /**
     * just re-set the touchAction value
     * @param {Boolean} [enabled]
     */
    update: function(enabled) {
        this.set(this.manager.options.touchAction, enabled);
    },

    /**
     * cancel any pending commit and restore the original inline touch-action style
     */
    destroy: function() {
        if (this._raf !== null && typeof window.cancelAnimationFrame === TYPE_FUNCTION) {
            window.cancelAnimationFrame(this._raf);
            this._raf = null;
        }
        restoreTouchActionStyle(this);
        this.appliedNative = false;
    },

    /**
     * compute the value for the touchAction property based on the recognizer's settings
     * @returns {String} value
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
     * @param {Object} input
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
     * @param {Object} srcEvent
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
 * @param {String} actions
 * @param {String} token
 * @returns {Boolean}
 */
function hasTouchActionToken(actions, token) {
    return (' ' + actions + ' ').indexOf(' ' + token + ' ') > -1;
}

/**
 * when the touchActions are collected they are not a valid value, so we need to clean things up.
 * @param {String} actions
 * @returns {String}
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
    // recognizers will work, since the browser would handle all panning
    if (hasPanX && hasPanY) {
        return TOUCH_ACTION_NONE;
    }

    // pinch-zoom restricts all panning (strictly narrower than pan-x / pan-y)
    if (hasPinchZoom && supportsTouchAction(TOUCH_ACTION_PINCH_ZOOM)) {
        return TOUCH_ACTION_PINCH_ZOOM;
    }

    // pan-x OR pan-y (preserve native pinch-zoom when supported and no multi-touch recognizer blocked it)
    if (hasPanX || hasPanY) {
        var panAction = hasPanX ? TOUCH_ACTION_PAN_X : TOUCH_ACTION_PAN_Y;
        var withPinchZoom = panAction + ' ' + TOUCH_ACTION_PINCH_ZOOM;
        return supportsTouchAction(withPinchZoom) ? withPinchZoom : panAction;
    }

    // pinch-zoom fallback when native pinch-zoom is unsupported (used by JS polyfill)
    if (hasPinchZoom) {
        return TOUCH_ACTION_PINCH_ZOOM;
    }

    // manipulation
    if (hasTouchActionToken(normalized, TOUCH_ACTION_MANIPULATION)) {
        return TOUCH_ACTION_MANIPULATION;
    }

    return TOUCH_ACTION_AUTO;
}

function supportsTouchAction(value) {
    if (!NATIVE_TOUCH_ACTION || !value) {
        return false;
    }
    if (TOUCH_ACTION_MAP[value] === undefined) {
        TOUCH_ACTION_MAP[value] = !!(window.CSS && window.CSS.supports &&
            window.CSS.supports('touch-action', value));
    }
    return TOUCH_ACTION_MAP[value];
}

/**
 * normalize a touch-action option string
 * @param {String} value
 * @returns {String}
 */
function normalizeTouchAction(value) {
    return value.toLowerCase().trim().replace(/\s+/g, ' ');
}
