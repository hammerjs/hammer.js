/**
 * Swipe
 * Recognized when the pointer is moving fast (velocity), with enough distance in the allowed direction.
 * @extends AttrRecognizer
 */
class SwipeRecognizer extends AttrRecognizer {
    getTouchAction() {
        return PanRecognizer.prototype.getTouchAction.call(this);
    }

    attrTest(input) {
        if (!(input.eventType & INPUT_END)) {
            return false;
        }
        const {direction, maxVelocity} = this.options;
        const {offsetDirection} = input;
        let velocity;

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

        return super.attrTest(input) &&
            direction & offsetDirection &&
            input.distance > this.options.threshold &&
            (this.options.pointers === 0 ? input.isFinal !== false : input.maxPointers === this.options.pointers) &&
            velocity > this.options.velocity &&
            (!(maxVelocity > 0) || velocity <= maxVelocity);
    }

    process(input) {
        return this.attrTest(input) ? STATE_RECOGNIZED : STATE_FAILED;
    }

    emit(input) {
        const {manager} = this;
        if (!manager || manager.session.stopped === FORCED_STOP) {
            return;
        }
        const direction = directionStr(input.offsetDirection);
        if (direction) {
            manager.emit(this.options.event + direction, input);
        }

        if (canContinueEmit(this)) {
            manager.emit(this.options.event, input);
        }
    }
}

/**
 * @namespace
 * @memberof SwipeRecognizer
 */
SwipeRecognizer.prototype.defaults = {
    event: 'swipe',
    threshold: 30,
    velocity: 0.3,
    maxVelocity: 80,
    direction: DIRECTION_HORIZONTAL | DIRECTION_VERTICAL,
    pointers: 1
};
