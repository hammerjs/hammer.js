import {
    DIRECTION_DOWN,
    DIRECTION_HORIZONTAL,
    DIRECTION_LEFT,
    DIRECTION_RIGHT,
    DIRECTION_UP,
    DIRECTION_VERTICAL,
    FORCED_STOP,
    INPUT_END,
    STATE_FAILED,
    STATE_RECOGNIZED,
} from '../constants.ts';
import { canContinueEmit, directionStr, resolveDirection } from '../recognizer.ts';
import type { PointerFrame, SwipeOptions } from '../types.ts';
import { AttrRecognizer } from './attribute.ts';
import { getDirectionTouchAction } from './pan.ts';

/**
 * Recognized when the pointer moves fast enough over a minimum distance in an allowed direction.
 */
export class SwipeRecognizer extends AttrRecognizer<SwipeOptions> {
    static override defaults: SwipeOptions = {
        event: 'swipe',
        threshold: 30,
        velocity: 0.3,
        maxVelocity: 80,
        direction: DIRECTION_HORIZONTAL | DIRECTION_VERTICAL,
        pointers: 1,
    };

    override getTouchAction(): string[] {
        return getDirectionTouchAction(resolveDirection(this.options.direction));
    }

    override attrTest(input: PointerFrame): boolean {
        if (!(input.eventType & INPUT_END)) {
            return false;
        }
        const direction = resolveDirection(this.options.direction);
        const { maxVelocity } = this.options;
        const { offsetDirection } = input;
        let velocity: number;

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
            Boolean(direction & offsetDirection) &&
            input.distance > this.options.threshold! &&
            (this.options.pointers === 0 ? input.isFinal : input.maxPointers === this.options.pointers) &&
            velocity > this.options.velocity! &&
            (!(maxVelocity! > 0) || velocity <= maxVelocity!);
    }

    override recognize(inputData: PointerFrame): void {
        if (typeof this.options.enable !== 'function' && !(inputData.eventType & INPUT_END)) {
            this.state = STATE_FAILED;
            return;
        }
        super.recognize(inputData);
    }

    override process(input: PointerFrame): number {
        return this.attrTest(input) ? STATE_RECOGNIZED : STATE_FAILED;
    }

    override emit(input?: PointerFrame): void {
        const { manager } = this;
        if (!manager || manager.session.stopped === FORCED_STOP || !input) {
            return;
        }
        const direction = directionStr(input.offsetDirection);
        if (direction) {
            manager.emit(this.options.event! + direction, input);
        }

        if (canContinueEmit(this, manager)) {
            manager.emit(this.options.event!, input);
        }
    }
}
