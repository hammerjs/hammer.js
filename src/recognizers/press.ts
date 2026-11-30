import {
    FORCED_STOP,
    INPUT_CANCEL,
    INPUT_END,
    INPUT_START,
    STATE_BEGAN,
    STATE_CANCELLED,
    STATE_FAILED,
    STATE_RECOGNIZED,
    TOUCH_ACTION_AUTO,
} from '../constants.ts';
import { isRecognizerActive, Recognizer } from '../recognizer.ts';
import type { HammerInput, PressOptions } from '../types.ts';

/**
 * Recognized when the pointer is held down for `time` ms without moving past `threshold`.
 */
export class PressRecognizer extends Recognizer<PressOptions> {
    static override defaults: PressOptions = {
        event: 'press',
        pointers: 1,
        time: 251,
        threshold: 9,
    };

    _timer: ReturnType<typeof setTimeout> | null;
    override _input: HammerInput | null;
    _recognized: boolean;

    constructor(options?: PressOptions) {
        super(options);

        this._timer = null;
        this._input = null;
        this._recognized = false;
    }

    override getTouchAction(): string[] {
        return [TOUCH_ACTION_AUTO];
    }

    override process(input: HammerInput): number {
        const { options } = this;
        const validPointers = input.pointers.length === options.pointers;
        const validMovement = input.distance < options.threshold!;

        if (
            !validMovement || !validPointers || (input.eventType & INPUT_CANCEL) ||
            ((input.eventType & INPUT_END) && !this._recognized)
        ) {
            this.reset();
        } else if (input.eventType & INPUT_START) {
            this.reset();
            const holdTime = options.time!;
            if (!Number.isFinite(holdTime)) {
                return STATE_FAILED;
            }
            this._input = input;
            if (holdTime <= 0) {
                return STATE_RECOGNIZED;
            }
            this._timer = setTimeout(() => {
                this._timer = null;
                if (!isRecognizerActive(this)) {
                    this.reset();
                    return;
                }
                this.state = STATE_RECOGNIZED;
                this.tryEmit();
            }, holdTime);
        } else if (input.eventType & INPUT_END) {
            this.reset();
            return STATE_RECOGNIZED;
        } else if (this._recognized) {
            return STATE_BEGAN;
        } else if (this._timer !== null) {
            this._input = input;
        }
        return STATE_FAILED;
    }

    override reset(): void {
        if (this._timer !== null) {
            clearTimeout(this._timer);
            this._timer = null;
        }
        this._recognized = false;
        this._input = null;
    }

    override emit(input?: HammerInput): void {
        if (
            this.state !== STATE_RECOGNIZED || !this.manager ||
            this.manager.session.stopped === FORCED_STOP
        ) {
            return;
        }

        if (input && (input.eventType & INPUT_END)) {
            this.manager.emit(`${this.options.event!}up`, input);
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
            pressInput.timeStamp = Date.now();
            pressInput.deltaTime += pressInput.timeStamp - prevTimeStamp;
            this.manager.emit(this.options.event!, pressInput);
        }
    }
}
