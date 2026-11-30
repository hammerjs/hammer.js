/**
 * Rotate
 * Recognized when two or more pointers are moving in a circular motion.
 * @extends AttrRecognizer
 */
class RotateRecognizer extends AttrRecognizer {
    getTouchAction() {
        return [TOUCH_ACTION_NONE];
    }

    attrTest(input) {
        return super.attrTest(input) &&
            (Math.abs(input.rotation) > this.options.threshold || this.state & STATE_BEGAN);
    }
}

/**
 * @namespace
 * @memberof RotateRecognizer
 */
RotateRecognizer.prototype.defaults = {
    event: 'rotate',
    threshold: 0,
    pointers: 2
};
