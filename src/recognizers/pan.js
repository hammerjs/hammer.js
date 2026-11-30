/**
 * Pan
 * Recognized when the pointer is down and moved in the allowed direction.
 * @extends AttrRecognizer
 */
class PanRecognizer extends AttrRecognizer {
    getTouchAction() {
        return getDirectionTouchAction(this.options.direction);
    }

    directionTest(input) {
        const {options} = this;
        const optDirection = options.direction;
        if (!(optDirection & DIRECTION_ALL)) {
            return false;
        }
        let {distance, direction} = input;
        const x = input.deltaX;
        const y = input.deltaY;
        const isHorizontal = Boolean(optDirection & DIRECTION_HORIZONTAL);
        const isVertical = Boolean(optDirection & DIRECTION_VERTICAL);

        // lock to axis?
        if (isHorizontal && !isVertical) {
            distance = Math.abs(x);
            direction = getAxisDirection(x, DIRECTION_LEFT, DIRECTION_RIGHT);
        } else if (isVertical && !isHorizontal) {
            distance = Math.abs(y);
            direction = getAxisDirection(y, DIRECTION_UP, DIRECTION_DOWN);
        } else if (optDirection !== DIRECTION_ALL || !(direction & optDirection)) {
            direction = getDirection(x, y);
        }

        input.direction = direction;
        return distance > options.threshold && direction & optDirection;
    }

    attrTest(input) {
        return super.attrTest(input) &&
            (this.state & STATE_BEGAN || this.directionTest(input));
    }

    emit(input) {
        const optDirection = this.options.direction;
        if (!(optDirection & DIRECTION_VERTICAL) && (optDirection & DIRECTION_HORIZONTAL) &&
            (input.direction & DIRECTION_VERTICAL)) {
            input.direction = getAxisDirection(input.velocityX || input.deltaX, DIRECTION_LEFT, DIRECTION_RIGHT);
        } else if (!(optDirection & DIRECTION_HORIZONTAL) && (optDirection & DIRECTION_VERTICAL) &&
            (input.direction & DIRECTION_HORIZONTAL)) {
            input.direction = getAxisDirection(input.velocityY || input.deltaY, DIRECTION_UP, DIRECTION_DOWN);
        }

        const direction = directionStr(input.direction);

        if (direction) {
            input.additionalEvent = this.options.event + direction;
        }
        super.emit(input);
    }
}

/**
 * @namespace
 * @memberof PanRecognizer
 */
PanRecognizer.prototype.defaults = {
    event: 'pan',
    threshold: 10,
    pointers: 1,
    direction: DIRECTION_ALL
};

function getAxisDirection(value, negDir, posDir) {
    return !value ? DIRECTION_NONE : (value < 0 ? negDir : posDir);
}

function getDirectionTouchAction(direction) {
    const actions = [];
    if (direction & DIRECTION_HORIZONTAL) {
        actions.push(TOUCH_ACTION_PAN_Y);
    }
    if (direction & DIRECTION_VERTICAL) {
        actions.push(TOUCH_ACTION_PAN_X);
    }
    return actions;
}
