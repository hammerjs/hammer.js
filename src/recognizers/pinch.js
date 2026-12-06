/** @typedef {AttrRecognizerOptions & { threshold?: number }} PinchOptions */

/**
 * Pinch
 * Recognized when two or more pointers are moving toward (zoom-in) or away from each other (zoom-out).
 * @constructor
 * @extends AttrRecognizer
 * @param {PinchOptions} [options]
 */
function PinchRecognizer(options) {
    AttrRecognizer.call(this, options);
}

inherit(PinchRecognizer, AttrRecognizer, {
    _pure: true,
    /** @type {PinchOptions} */
    defaults: {
        event: 'pinch',
        threshold: 0,
        pointers: 2
    },

    _minPointers: 2,

    /**
     * return preferred touch-action for pinch recognition
     * @returns {TouchActionValue[]}
     */
    getTouchAction: function() {
        return [TOUCH_ACTION_NONE];
    },

    /**
     * check pointer count and scale delta against threshold
     * @param {HammerInput} input
     * @returns {boolean|number}
     */
    attrTest: function(input) {
        return AttrRecognizer.prototype.attrTest.call(this, input) &&
            (this.state & STATE_BEGAN || abs(input.scale - 1) > this.options.threshold);
    },

    /**
     * attach `pinchin` / `pinchout` as `additionalEvent` and emit pinch events
     * @param {HammerInput} input
     */
    emit: function(input) {
        if (input.scale < 1) {
            input.additionalEvent = this.options.event + 'in';
        } else if (input.scale > 1) {
            input.additionalEvent = this.options.event + 'out';
        }
        AttrRecognizer.prototype.emit.call(this, input);
    }
});
