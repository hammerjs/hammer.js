/**
 * Pinch
 * Recognized when two or more pointers are moving toward (zoom-in) or away from each other (zoom-out).
 * @extends AttrRecognizer
 */
class PinchRecognizer extends AttrRecognizer {
    getTouchAction() {
        return [TOUCH_ACTION_NONE];
    }

    attrTest(input) {
        return super.attrTest(input) &&
            (Math.abs(input.scale - 1) > this.options.threshold || this.state & STATE_BEGAN);
    }

    emit(input) {
        if (Number.isFinite(input.scale) && input.scale !== 1) {
            const inOut = input.scale < 1 ? 'in' : 'out';
            input.additionalEvent = this.options.event + inOut;
        }
        super.emit(input);
    }
}

/**
 * @namespace
 * @memberof PinchRecognizer
 */
PinchRecognizer.prototype.defaults = {
    event: 'pinch',
    threshold: 0,
    pointers: 2
};
