import {
    DIR_ALL,
    DIR_HORIZONTAL,
    DIR_VERTICAL,
    getDirection,
    matchesDirection,
    resolveDirection,
} from '../geometry.ts';
import type { DirectionOption, GestureDirection } from '../geometry.ts';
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
    /** Allowed pan directions (`'all'`, `'horizontal'`, `'vertical'`, `'left'`, `'right'`, `'up'`, `'down'`, or array). @default 'all' */
    direction?: DirectionOption;
}

function getAxisDirection(value: number, negDir: GestureDirection, posDir: GestureDirection): GestureDirection {
    return !value ? 'none' : (value < 0 ? negDir : posDir);
}

/**
 * Recognized when the pointer is down and moved in the allowed direction.
 */
export class PanRecognizer extends AttrRecognizer<PanOptions> {
    static override defaults: PanOptions = {
        event: 'pan',
        threshold: 10,
        pointers: 1,
        direction: 'all',
    };

    /** @internal */
    private _startDirection: GestureDirection | null = null;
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
        if (!(optDirection & DIR_ALL)) {
            this._startDirection = null;
            return false;
        }
        let { distance, direction } = input;
        const x = input.deltaX;
        const y = input.deltaY;
        const isHorizontal = Boolean(optDirection & DIR_HORIZONTAL);
        const isVertical = Boolean(optDirection & DIR_VERTICAL);

        if (isHorizontal && !isVertical) {
            distance = Math.abs(x);
            direction = getAxisDirection(x, 'left', 'right');
        } else if (isVertical && !isHorizontal) {
            distance = Math.abs(y);
            direction = getAxisDirection(y, 'up', 'down');
        } else if (optDirection !== DIR_ALL || !matchesDirection(optDirection, direction)) {
            direction = getDirection(x, y);
        }

        const matched = distance > options.threshold! && matchesDirection(optDirection, direction);
        this._startDirection = matched ? direction : null;
        return matched;
    }

    override attrTest(input: PointerFrame): boolean {
        return super.attrTest(input) &&
            (this.state === 'began' || this.state === 'changed' || this.directionTest(input));
    }

    override reset(): void {
        this._startDirection = null;
    }

    override emit(input?: PointerFrame): void {
        if (!input) {
            return;
        }
        let direction: GestureDirection = this._startDirection ?? input.direction;
        this._startDirection = null;
        const optDirection = this._direction;
        if (
            !(optDirection & DIR_VERTICAL) && (optDirection & DIR_HORIZONTAL) &&
            (direction === 'up' || direction === 'down')
        ) {
            direction = getAxisDirection(input.velocityX || input.deltaX, 'left', 'right');
        } else if (
            !(optDirection & DIR_HORIZONTAL) && (optDirection & DIR_VERTICAL) &&
            (direction === 'left' || direction === 'right')
        ) {
            direction = getAxisDirection(input.velocityY || input.deltaY, 'up', 'down');
        }

        const additionalEvent = direction !== 'none' ? this.options.event! + direction : undefined;
        super.emit(input, additionalEvent, { direction });
    }
}
