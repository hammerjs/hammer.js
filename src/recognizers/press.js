/**
 * Press
 * Recognized when the pointer is down for x ms without any movement.
 * @extends Recognizer
 */
class PressRecognizer extends Recognizer {
    constructor(options) {
        super(options);

        this._timer = null;
        this._input = null;
        this._recognized = false;
    }

    getTouchAction() {
        return [TOUCH_ACTION_AUTO];
    }

    process(input) {
        const {options} = this;
        const validPointers = input.pointers.length === options.pointers;
        const validMovement = input.distance < options.threshold;

        if (!validMovement || !validPointers || (input.eventType & INPUT_CANCEL) ||
            (input.eventType & INPUT_END && !this._recognized)) {
            this.reset();
        } else if (input.eventType & INPUT_START) {
            this.reset();
            this._input = input;
            if (options.time <= 0) {
                return STATE_RECOGNIZED;
            }
            this._timer = setTimeout(() => {
                if (!isRecognizerActive(this)) {
                    this.reset();
                    return;
                }
                this.state = STATE_RECOGNIZED;
                this.tryEmit();
            }, options.time);
        } else if (input.eventType & INPUT_END) {
            this.reset();
            return STATE_RECOGNIZED;
        } else if (this._recognized) {
            return STATE_BEGAN;
        } else {
            this._input = input;
        }
        return STATE_FAILED;
    }

    reset() {
        clearTimeout(this._timer);
        this._recognized = false;
        this._input = null;
    }

    emit(input) {
        if (this.state !== STATE_RECOGNIZED || !this.manager ||
            this.manager.session.stopped === FORCED_STOP) {
            return;
        }

        if (input && (input.eventType & INPUT_END)) {
            this.manager.emit(`${this.options.event}up`, input);
        } else if (this._input) {
            const pressInput = this._input;
            this._input = null;
            this._recognized = true;
            this.state = STATE_BEGAN;
            const cur = this.manager.session.curRecognizer;
            if (!cur || (cur.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED))) {
                this.manager.session.curRecognizer = this;
            }
            const prevTimeStamp = pressInput.timeStamp;
            pressInput.timeStamp = now();
            if (typeof prevTimeStamp === 'number' && typeof pressInput.deltaTime === 'number') {
                pressInput.deltaTime += pressInput.timeStamp - prevTimeStamp;
            }
            this.manager.emit(this.options.event, pressInput);
        }
    }
}

/**
 * @namespace
 * @memberof PressRecognizer
 */
PressRecognizer.prototype.defaults = {
    event: 'press',
    pointers: 1,
    time: 251, // minimal time of the pointer to be pressed
    threshold: 9 // a minimal movement is ok, but keep it low
};
