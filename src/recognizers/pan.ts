import {
    DIR_ALL,
    DIR_HORIZONTAL,
    DIR_VERTICAL,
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
export class Pan extends AttrRecognizer<PanOptions> {
    static override defaults: PanOptions = {
        event: 'pan',
        threshold: 10,
        pointers: 1,
        direction: 'all',
    };

    override getTouchAction(): string[] {
        return getDirectionTouchAction(resolveDirection(this.options.direction));
    }

    /** @internal */
    private _resolveDirection(input: PointerFrame, optDirection: number, useOffset: boolean): GestureDirection {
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
            return input.offsetDirection;
        }
        return input.direction;
    }

    override attrTest(input: PointerFrame): boolean {
        if (!super.attrTest(input)) {
            return false;
        }
        const optDirection = resolveDirection(this.options.direction);
        if (!optDirection) {
            return false;
        }
        if (this.state === 'began' || this.state === 'changed') {
            return true;
        }
        const isHorizontal = Boolean(optDirection & DIR_HORIZONTAL);
        const isVertical = Boolean(optDirection & DIR_VERTICAL);
        const distance = (isHorizontal && !isVertical)
            ? Math.abs(input.deltaX)
            : (isVertical && !isHorizontal ? Math.abs(input.deltaY) : input.distance);

        if (distance <= this.options.threshold!) {
            return false;
        }
        return matchesDirection(optDirection, this._resolveDirection(input, optDirection, true));
    }

    override emit(input: PointerFrame): void {
        const direction = this._resolveDirection(input, resolveDirection(this.options.direction), this.state === 'began');
        const additionalEvent = direction !== 'none' ? this.options.event! + direction : undefined;
        super.emit(input, additionalEvent, direction !== input.direction ? { direction } : undefined);
    }
}
