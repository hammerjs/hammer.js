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
    this.set(value);
}

TouchAction.prototype = {
    constructor: TouchAction,

    /**
     * set the touchAction value on the element or enable the polyfill
     * @param {String} value
     */
    set: function(value) {
        value = normalizeTouchAction(value);

        // find out the touch-action by the event handlers
        if (value == TOUCH_ACTION_COMPUTE) {
            value = this.compute();
        }

        var element = this.manager.element;
        if (element && element.style && supportsTouchAction(value)) {
            if (!this.appliedNative || this.actions !== value) {
                if (this.oldTouchAction === undefined) {
                    this.oldTouchAction = element.style[PREFIXED_TOUCH_ACTION];
                }
                element.style[PREFIXED_TOUCH_ACTION] = value;
            }
            this.appliedNative = true;
        } else {
            if (this.appliedNative) {
                this.destroy();
                this.appliedNative = false;
            }
            this._hasNone = hasTouchActionToken(value, TOUCH_ACTION_NONE);
            this._hasPanX = hasTouchActionToken(value, TOUCH_ACTION_PAN_X);
            this._hasPanY = hasTouchActionToken(value, TOUCH_ACTION_PAN_Y);
            this._hasPinchZoom = hasTouchActionToken(value, TOUCH_ACTION_PINCH_ZOOM);
        }
        this.actions = value;
        syncTouchListeners(this.manager);
    },

    /**
     * just re-set the touchAction value
     */
    update: function() {
        this.set(this.manager.options.touchAction);
    },

    /**
     * restore the original inline touch-action style on the element
     */
    destroy: function() {
        var element = this.manager.element;
        if (this.oldTouchAction !== undefined && element && element.style) {
            element.style[PREFIXED_TOUCH_ACTION] = this.oldTouchAction;
            this.oldTouchAction = undefined;
        }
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

        var hasNone = this._hasNone;
        var hasPanY = this._hasPanY;
        var hasPanX = this._hasPanX;
        var singlePointer = input.pointers.length === 1;

        if (hasNone || (this._hasPinchZoom && !hasPanX && !hasPanY && singlePointer)) {
            // do not prevent defaults if this is a tap gesture
            if (singlePointer && input.distance < 2 && input.deltaTime < 250) {
                return;
            }
            return this.preventSrc(srcEvent);
        }

        if ((hasPanX && hasPanY) || (this._hasPinchZoom && !singlePointer)) {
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

    // if both pan-x and pan-y are set (different recognizers
    // for different directions, e.g. horizontal pan but vertical swipe?)
    // we need none (as otherwise with pan-x pan-y combined none of these
    // recognizers will work, since the browser would handle all panning
    if (hasPanX && hasPanY) {
        return TOUCH_ACTION_NONE;
    }

    // pan-x OR pan-y (preserve native pinch-zoom when supported and no multi-touch recognizer blocked it)
    if (hasPanX || hasPanY) {
        var panAction = hasPanX ? TOUCH_ACTION_PAN_X : TOUCH_ACTION_PAN_Y;
        var withPinchZoom = panAction + ' ' + TOUCH_ACTION_PINCH_ZOOM;
        return supportsTouchAction(withPinchZoom) ? withPinchZoom : panAction;
    }

    // pinch-zoom (more restrictive than manipulation: blocks panning while allowing pinch-zoom)
    if (hasTouchActionToken(normalized, TOUCH_ACTION_PINCH_ZOOM)) {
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
