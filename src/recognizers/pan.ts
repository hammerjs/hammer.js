import {
    DIRECTION_ALL,
    DIRECTION_DOWN,
    DIRECTION_HORIZONTAL,
    DIRECTION_LEFT,
    DIRECTION_NONE,
    DIRECTION_RIGHT,
    DIRECTION_UP,
    DIRECTION_VERTICAL,
    STATE_BEGAN,
    TOUCH_ACTION_PAN_X,
    TOUCH_ACTION_PAN_Y,
} from '../constants.ts';
import { getDirection } from '../input.ts';
import { directionStr } from '../recognizer.ts';
import type { HammerInput, PanOptions } from '../types.ts';
import { AttrRecognizer } from './attribute.ts';

function getAxisDirection(value: number, negDir: number, posDir: number): number {
    return !value ? DIRECTION_NONE : (value < 0 ? negDir : posDir);
}

export function getDirectionTouchAction(direction: number): string[] {
    const actions: string[] = [];
    if (direction & DIRECTION_HORIZONTAL) {
        actions.push(TOUCH_ACTION_PAN_Y);
    }
    if (direction & DIRECTION_VERTICAL) {
        actions.push(TOUCH_ACTION_PAN_X);
    }
    return actions;
}

/**
 * Recognized when the pointer is down and moved in the allowed direction.
 */
export class PanRecognizer extends AttrRecognizer<PanOptions> {
    static override defaults: PanOptions = {
        event: 'pan',
        threshold: 10,
        pointers: 1,
        direction: DIRECTION_ALL,
    };

    override getTouchAction(): string[] {
        return getDirectionTouchAction(this.options.direction!);
    }

    directionTest(input: HammerInput): boolean {
        const { options } = this;
        const optDirection = options.direction!;
        if (!(optDirection & DIRECTION_ALL)) {
            return false;
        }
        let { distance, direction } = input;
        const x = input.deltaX;
        const y = input.deltaY;
        const isHorizontal = Boolean(optDirection & DIRECTION_HORIZONTAL);
        const isVertical = Boolean(optDirection & DIRECTION_VERTICAL);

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
        return distance > options.threshold! && Boolean(direction & optDirection);
    }

    override attrTest(input: HammerInput): boolean {
        return super.attrTest(input) &&
            (Boolean(this.state & STATE_BEGAN) || this.directionTest(input));
    }

    override emit(input?: HammerInput): void {
        if (!input) {
            return;
        }
        const optDirection = this.options.direction!;
        if (
            !(optDirection & DIRECTION_VERTICAL) && (optDirection & DIRECTION_HORIZONTAL) &&
            (input.direction & DIRECTION_VERTICAL)
        ) {
            input.direction = getAxisDirection(input.velocityX || input.deltaX, DIRECTION_LEFT, DIRECTION_RIGHT);
        } else if (
            !(optDirection & DIRECTION_HORIZONTAL) && (optDirection & DIRECTION_VERTICAL) &&
            (input.direction & DIRECTION_HORIZONTAL)
        ) {
            input.direction = getAxisDirection(input.velocityY || input.deltaY, DIRECTION_UP, DIRECTION_DOWN);
        }

        const direction = directionStr(input.direction);
        if (direction) {
            input.additionalEvent = this.options.event! + direction;
        }
        super.emit(input);
    }
}
