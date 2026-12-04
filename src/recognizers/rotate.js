/**
 * @typedef {AttrRecognizerOptions & { threshold?: number }} RotateOptions
 */

/**
 * Rotate
 * Recognized when two or more pointer are moving in a circular motion.
 * @constructor
 * @extends AttrRecognizer
 * @param {RotateOptions} [options]
 */
function RotateRecognizer() {
    AttrRecognizer.apply(this, arguments);
}

inherit(RotateRecognizer, AttrRecognizer, {
    /**
     * @type {RotateOptions}
     */
    defaults: {
        event: 'rotate',
        threshold: 0,
        pointers: 2
    },

    _minPointers: 2,

    /**
     * return preferred touch-action for rotation recognition
     * @returns {TouchActionValue[]}
     */
    getTouchAction: function() {
        return [TOUCH_ACTION_NONE];
    },

    /**
     * check pointer count and rotation delta against threshold
     * @param {HammerInput} input
     * @returns {boolean}
     */
    attrTest: function(input) {
        return this._super.attrTest.call(this, input) &&
            (this.state & STATE_BEGAN || abs(input.rotation) > this.options.threshold);
    }
});
