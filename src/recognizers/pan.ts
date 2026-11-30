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
import { getDirection } from '../event.ts';
import type { PointerFrame } from '../event.ts';
import { directionStr, directionToName, resolveDirection } from '../recognizer.ts';
import type { DirectionOption } from '../recognizer.ts';
import { AttrRecognizer } from './attribute.ts';
import type { AttrRecognizerOptions } from './attribute.ts';

export interface PanOptions extends AttrRecognizerOptions {
    /** Base event name. @default 'pan' */
    event?: string;
    /** Minimum movement distance in pixels (`px`) before recognition starts. @default 10 */
    threshold?: number;
    /** Required number of pointers (`0` matches any count). @default 1 */
    pointers?: number;
    /** Allowed pan directions (readable string or `DIRECTION_*` bitmask). @default DIRECTION_ALL */
    direction?: DirectionOption;
}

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

    /** @internal */
    private _startDirection: number | null = null;

    override getTouchAction(): string[] {
        return getDirectionTouchAction(resolveDirection(this.options.direction));
    }

    directionTest(input: PointerFrame): boolean {
        const { options } = this;
        const optDirection = resolveDirection(options.direction);
        if (!(optDirection & DIRECTION_ALL)) {
            this._startDirection = null;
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

        const matched = distance > options.threshold! && Boolean(direction & optDirection);
        this._startDirection = matched ? direction : null;
        return matched;
    }

    override attrTest(input: PointerFrame): boolean {
        return super.attrTest(input) &&
            (Boolean(this.state & STATE_BEGAN) || this.directionTest(input));
    }

    override reset(): void {
        this._startDirection = null;
    }

    override emit(input?: PointerFrame): void {
        if (!input) {
            return;
        }
        let dir = this._startDirection ?? input.direction;
        this._startDirection = null;
        const optDirection = resolveDirection(this.options.direction);
        if (
            !(optDirection & DIRECTION_VERTICAL) && (optDirection & DIRECTION_HORIZONTAL) &&
            (dir & DIRECTION_VERTICAL)
        ) {
            dir = getAxisDirection(input.velocityX || input.deltaX, DIRECTION_LEFT, DIRECTION_RIGHT);
        } else if (
            !(optDirection & DIRECTION_HORIZONTAL) && (optDirection & DIRECTION_VERTICAL) &&
            (dir & DIRECTION_HORIZONTAL)
        ) {
            dir = getAxisDirection(input.velocityY || input.deltaY, DIRECTION_UP, DIRECTION_DOWN);
        }

        const dirSuffix = directionStr(dir);
        const additionalEvent = dirSuffix ? this.options.event! + dirSuffix : undefined;
        super.emit(input, additionalEvent, { direction: directionToName(dir) });
    }
}
