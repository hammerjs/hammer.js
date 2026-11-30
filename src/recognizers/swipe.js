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

    getTouchAction: function() {
        return PanRecognizer.prototype.getTouchAction.call(this);
    },

    attrTest: function(input) {
        if (!(input.eventType & INPUT_END)) {
            return false;
        }
        var direction = this.options.direction;
        var offsetDirection = input.offsetDirection;
        var maxVelocity = this.options.maxVelocity;
        var velocity;

        if (offsetDirection === DIRECTION_LEFT) {
            velocity = -input.velocityX;
        } else if (offsetDirection === DIRECTION_RIGHT) {
            velocity = input.velocityX;
        } else if (offsetDirection === DIRECTION_UP) {
            velocity = -input.velocityY;
        } else if (offsetDirection === DIRECTION_DOWN) {
            velocity = input.velocityY;
        } else {
            velocity = 0;
        }

        return this._super.attrTest.call(this, input) &&
            direction & offsetDirection &&
            input.distance > this.options.threshold &&
            (this.options.pointers === 0 ? input.isFinal !== false : input.maxPointers == this.options.pointers) &&
            velocity > this.options.velocity &&
            (!(maxVelocity > 0) || velocity <= maxVelocity);
    },

    recognize: function(inputData) {
        if (typeof this.options.enable !== TYPE_FUNCTION && !(inputData.eventType & INPUT_END)) {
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
        if (!manager || manager.session.stopped === FORCED_STOP) {
            return;
        }
        var direction = directionStr(input.offsetDirection);
        if (direction) {
            manager.emit(this.options.event + direction, input);
        }

        if (canContinueEmit(this, manager)) {
            manager.emit(this.options.event, input);
        }
    }
});
