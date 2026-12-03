/**
 * Pinch
 * Recognized when two or more pointers are moving toward (zoom-in) or away from each other (zoom-out).
 * @constructor
 * @extends AttrRecognizer
 */
function PinchRecognizer() {
    AttrRecognizer.apply(this, arguments);
}

inherit(PinchRecognizer, AttrRecognizer, {
    /**
     * @namespace
     * @memberof PinchRecognizer
     */
    defaults: {
        event: 'pinch',
        threshold: 0,
        pointers: 2
    },

    _minPointers: 2,

    getTouchAction: function() {
        return [TOUCH_ACTION_NONE];
    },

    attrTest: function(input) {
        return this._super.attrTest.call(this, input) &&
            (this.state & STATE_BEGAN || abs(input.scale - 1) > this.options.threshold);
    },

    emit: function(input) {
        if (input.scale < 1) {
            input.additionalEvent = this.options.event + 'in';
        } else if (input.scale > 1) {
            input.additionalEvent = this.options.event + 'out';
        }
        this._super.emit.call(this, input);
    }
});
