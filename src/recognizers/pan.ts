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

    /** @internal */
    private _resolveDirection(input: PointerFrame, useOffset: boolean): GestureDirection {
        const optDirection = this._direction;
        const isHorizontal = Boolean(optDirection & DIR_HORIZONTAL);
        const isVertical = Boolean(optDirection & DIR_VERTICAL);

        if (isHorizontal && !isVertical) {
            if (useOffset || input.direction === 'up' || input.direction === 'down') {
                return getAxisDirection(useOffset ? input.deltaX : (input.velocityX || input.deltaX), 'left', 'right');
            }
            return input.direction;
        }
        if (isVertical && !isHorizontal) {
            if (useOffset || input.direction === 'left' || input.direction === 'right') {
                return getAxisDirection(useOffset ? input.deltaY : (input.velocityY || input.deltaY), 'up', 'down');
            }
            return input.direction;
        }
        if (useOffset && (optDirection !== DIR_ALL || !matchesDirection(optDirection, input.direction))) {
            return getDirection(input.deltaX, input.deltaY);
        }
        return input.direction;
    }

    directionTest(input: PointerFrame): boolean {
        const optDirection = this._direction;
        if (!(optDirection & DIR_ALL)) {
            return false;
        }
        const isHorizontal = Boolean(optDirection & DIR_HORIZONTAL);
        const isVertical = Boolean(optDirection & DIR_VERTICAL);
        const distance = (isHorizontal && !isVertical)
            ? Math.abs(input.deltaX)
            : (isVertical && !isHorizontal ? Math.abs(input.deltaY) : input.distance);

        const direction = this._resolveDirection(input, true);
        return distance > this.options.threshold! && matchesDirection(optDirection, direction);
    }

    override attrTest(input: PointerFrame): boolean {
        return super.attrTest(input) &&
            (this.state === 'began' || this.state === 'changed' || this.directionTest(input));
    }

    override emit(input?: PointerFrame): void {
        if (!input) {
            return;
        }
        const direction = this._resolveDirection(input, this.state === 'began');
        const additionalEvent = direction !== 'none' ? this.options.event! + direction : undefined;
        super.emit(input, additionalEvent, { direction });
    }
}
