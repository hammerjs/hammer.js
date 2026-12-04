/**
 * Swipe
 * Recognized when the pointer is moving fast (velocity), with enough distance in the allowed direction.
 * @constructor
 * @extends AttrRecognizer
 */
function SwipeRecognizer() {
    AttrRecognizer.apply(this, arguments);
}

inherit(SwipeRecognizer, AttrRecognizer, {
    /**
     * @namespace
     * @memberof SwipeRecognizer
     */
    defaults: {
        event: 'swipe',
        threshold: 30,
        velocity: 0.3,
        maxVelocity: 80,
        direction: DIRECTION_HORIZONTAL | DIRECTION_VERTICAL,
        pointers: 1
    },

    getTouchAction: PanRecognizer.prototype.getTouchAction,

    attrTest: function(input) {
        var options = this.options;
        var offsetDirection = input.offsetDirection;
        var maxVelocity = options.maxVelocity;
        var velocity = 0;
        if (offsetDirection === DIRECTION_LEFT) {
            velocity = -input.velocityX;
        } else if (offsetDirection === DIRECTION_RIGHT) {
            velocity = input.velocityX;
        } else if (offsetDirection === DIRECTION_UP) {
            velocity = -input.velocityY;
        } else if (offsetDirection === DIRECTION_DOWN) {
            velocity = input.velocityY;
        }

        return this._super.attrTest.call(this, input) &&
            options.direction & offsetDirection &&
            input.distance > options.threshold &&
            (options.pointers === 0 ? input.isFinal : input.maxPointers == options.pointers) &&
            velocity > options.velocity &&
            (!(maxVelocity > 0) || velocity <= maxVelocity);
    },

    recognize: function(inputData) {
        if (!(inputData.eventType & INPUT_END)) {
            this.state = STATE_FAILED;
            return;
        }
        this._super.recognize.call(this, inputData);
    },

    process: function(input) {
        return this.attrTest(input) ? STATE_RECOGNIZED : STATE_FAILED;
    },

    emit: function(input) {
        var manager = this.manager;
        input.direction = input.offsetDirection;
        var direction = directionStr(input.offsetDirection);
        if (direction) {
            manager.emit(this.options.event + direction, input);
        }

        if (!(this.state & (STATE_FAILED | STATE_POSSIBLE))) {
            manager.emit(this.options.event, input);
        }
    }
});
