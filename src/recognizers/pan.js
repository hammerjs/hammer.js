/** @typedef {AttrRecognizerOptions & { threshold?: number, direction?: Direction }} PanOptions */

/**
 * Pan
 * Recognized when the pointer is down and moved in the allowed direction.
 * @constructor
 * @extends AttrRecognizer
 * @param {PanOptions} [options]
 */
function PanRecognizer(options) {
    AttrRecognizer.call(this, options);
}

inherit(PanRecognizer, AttrRecognizer, {
    _pure: true,
    /** @type {PanOptions} */
    defaults: {
        event: 'pan',
        threshold: 10,
        pointers: 1,
        direction: DIRECTION_ALL
    },

    /**
     * return preferred touch-action values for the configured pan directions
     * @returns {TouchActionValue[]}
     */
    getTouchAction: function() {
        var direction = this.options.direction;
        var actions = [];
        if (direction & DIRECTION_HORIZONTAL) {
            actions.push(TOUCH_ACTION_PAN_Y);
        }
        if (direction & DIRECTION_VERTICAL) {
            actions.push(TOUCH_ACTION_PAN_X);
        }
        return actions;
    },

    /**
     * test whether movement passes the threshold in an allowed direction and update `input.direction`
     * @param {HammerInput} input
     * @returns {boolean|number}
     */
    directionTest: function(input) {
        var options = this.options;
        var optDirection = options.direction;
        var distance = input.distance;
        var direction;
        var x = input.deltaX;
        var y = input.deltaY;
        var isHorizontal = !!(optDirection & DIRECTION_HORIZONTAL);
        var isVertical = !!(optDirection & DIRECTION_VERTICAL);

        // lock to axis?
        if (isHorizontal && !isVertical) {
            distance = abs(x);
            direction = getAxisDirection(x, DIRECTION_LEFT, DIRECTION_RIGHT);
        } else if (isVertical && !isHorizontal) {
            distance = abs(y);
            direction = getAxisDirection(y, DIRECTION_UP, DIRECTION_DOWN);
        } else {
            direction = getDirection(x, y);
        }

        this._dir = direction;
        return distance > options.threshold && direction & optDirection;
    },

    /**
     * check pointer count and either active state or initial threshold/direction lock
     * @param {HammerInput} input
     * @returns {boolean|number}
     */
    attrTest: function(input) {
        return AttrRecognizer.prototype.attrTest.call(this, input) &&
            (this.state & STATE_BEGAN || this.directionTest(input));
    },

    /**
     * clamp axis-locked direction, attach directional `additionalEvent`, and emit pan events
     * @param {HammerInput} input
     */
    emit: function(input) {
        if (this.state === STATE_BEGAN && this._dir) {
            input.direction = this._dir;
        }
        var optDirection = this.options.direction;
        if (!(optDirection & DIRECTION_VERTICAL) && (optDirection & DIRECTION_HORIZONTAL) &&
            (input.direction & DIRECTION_VERTICAL)) {
            input.direction = getAxisDirection(input.velocityX || input.deltaX, DIRECTION_LEFT, DIRECTION_RIGHT);
        } else if (!(optDirection & DIRECTION_HORIZONTAL) && (optDirection & DIRECTION_VERTICAL) &&
            (input.direction & DIRECTION_HORIZONTAL)) {
            input.direction = getAxisDirection(input.velocityY || input.deltaY, DIRECTION_UP, DIRECTION_DOWN);
        }

        var direction = directionStr(input.direction);

        if (direction) {
            input.additionalEvent = this.options.event + direction;
        }
        AttrRecognizer.prototype.emit.call(this, input);
    }
});

/**
 * resolve a signed 1D axis value to its negative, positive, or NONE direction constant
 * @param {number} value
 * @param {Direction} negDir
 * @param {Direction} posDir
 * @returns {Direction}
 */
function getAxisDirection(value, negDir, posDir) {
    return !value ? DIRECTION_NONE : (value < 0 ? negDir : posDir);
}
