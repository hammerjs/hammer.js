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
} from '../constants.ts';
import { directionToName, getDirection, resolveDirection } from '../geometry.ts';
import type { DirectionOption } from '../geometry.ts';
import type { PointerFrame } from '../pointer.ts';
import { getDirectionTouchAction } from '../touchaction.ts';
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
    /** @internal */
    private _direction: number;

    constructor(options?: PanOptions) {
        super(options);
        this._direction = resolveDirection(this.options.direction);
    }

    override set(options?: Partial<PanOptions>): this {
        if (options?.direction !== undefined) {
            this._direction = resolveDirection(options.direction);
        }
        return super.set(options);
    }

    override getTouchAction(): string[] {
        return getDirectionTouchAction(this._direction);
    }

    directionTest(input: PointerFrame): boolean {
        const { options } = this;
        const optDirection = this._direction;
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
        const optDirection = this._direction;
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

        const direction = directionToName(dir);
        const additionalEvent = direction !== 'none' ? this.options.event! + direction : undefined;
        super.emit(input, additionalEvent, { direction });
    }
}
