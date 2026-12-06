/**
 * @typedef {AttrRecognizerOptions & {
 *   threshold?: number, velocity?: number, maxVelocity?: number, direction?: Direction
 * }} SwipeOptions
 */

/**
 * Swipe
 * Recognized when the pointer is moving fast (velocity), with enough distance in the allowed direction.
 * @constructor
 * @extends AttrRecognizer
 * @param {SwipeOptions} [options]
 */
function SwipeRecognizer(options) {
    AttrRecognizer.call(this, options);
}

inherit(SwipeRecognizer, AttrRecognizer, {
    _pure: true,
    /** @type {SwipeOptions} */
    defaults: {
        event: 'swipe',
        threshold: 30,
        velocity: 0.3,
        maxVelocity: 80,
        direction: DIRECTION_HORIZONTAL | DIRECTION_VERTICAL,
        pointers: 1
    },

    /**
     * return preferred touch-action values for the configured swipe directions
     * @returns {TouchActionValue[]}
     */
    getTouchAction: PanRecognizer.prototype.getTouchAction,

    /**
     * check pointer count, direction, distance, and velocity bounds for a swipe
     * @param {HammerInput} input
     * @returns {boolean|number}
     */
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

        return AttrRecognizer.prototype.attrTest.call(this, input) &&
            options.direction & offsetDirection &&
            input.distance > options.threshold &&
            (options.pointers === 0 ? input.isFinal : input.maxPointers == options.pointers) &&
            velocity > options.velocity &&
            (!(maxVelocity > 0) || velocity <= maxVelocity);
    },

    /**
     * short-circuit recognition on non-end input events
     * @param {HammerInput} inputData
     */
    recognize: function(inputData) {
        if (!(inputData.eventType & INPUT_END)) {
            this.state = STATE_FAILED;
            return;
        }
        AttrRecognizer.prototype.recognize.call(this, inputData);
    },

    /**
     * return STATE_RECOGNIZED when `attrTest` passes, otherwise STATE_FAILED
     * @param {HammerInput} input
     * @returns {RecognizerState}
     */
    process: function(input) {
        return this.attrTest(input) ? STATE_RECOGNIZED : STATE_FAILED;
    },

    /**
     * emit the directional swipe event (e.g. `swipeleft`) followed by the base `swipe` event
     * @this {Recognizer}
     * @param {HammerInput} input
     */
    emit: function(input) {
        var manager = this.manager;
        if (!manager) {
            return;
        }
        var session = manager.session;
        var state = this.state;
        input.direction = input.offsetDirection;
        var direction = directionStr(input.offsetDirection);
        if (direction) {
            manager.emit(this.options.event + direction, input);
        }

        if (canContinueEmit(this, manager, session, state)) {
            manager.emit(this.options.event, input);
        }
    }
});
