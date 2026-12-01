import {
    DIR_ALL,
    DIR_HORIZONTAL,
    DIR_VERTICAL,
    matchesDirection,
    resolveDirection,
} from '../geometry.ts';
import type { DirectionOption, GestureDirection } from '../geometry.ts';
import type { GestureFrame } from '../gesture_session.ts';
import { getDirectionTouchAction } from '../touch_action.ts';
import { SimpleRecognizer } from './simple.ts';
import type { SimpleRecognizerOptions } from './simple.ts';

export interface PanOptions extends SimpleRecognizerOptions {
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

function resolvePanDirection(frame: GestureFrame, optDirection: number, useOffset: boolean): GestureDirection {
    const isHorizontal = Boolean(optDirection & DIR_HORIZONTAL);
    const isVertical = Boolean(optDirection & DIR_VERTICAL);

    if (isHorizontal && !isVertical) {
        if (useOffset || frame.direction === 'up' || frame.direction === 'down') {
            return getAxisDirection(useOffset ? frame.deltaX : (frame.velocityX || frame.deltaX), 'left', 'right');
        }
        return frame.direction;
    }
    if (isVertical && !isHorizontal) {
        if (useOffset || frame.direction === 'left' || frame.direction === 'right') {
            return getAxisDirection(useOffset ? frame.deltaY : (frame.velocityY || frame.deltaY), 'up', 'down');
        }
        return frame.direction;
    }
    if (useOffset && (optDirection !== DIR_ALL || !matchesDirection(optDirection, frame.direction))) {
        return frame.offsetDirection;
    }
    return frame.direction;
}

/**
 * Recognized when the pointer is down and moved in the allowed direction.
 */
export class Pan extends SimpleRecognizer<PanOptions> {
    static override defaults: PanOptions = {
        event: 'pan',
        threshold: 10,
        pointers: 1,
        direction: 'all',
    };

    private cachedDirectionOption: DirectionOption | undefined;
    private cachedDirectionMask = 0;

    private getDirectionMask(): number {
        const opt = this.options.direction;
        if (opt !== this.cachedDirectionOption) {
            this.cachedDirectionOption = opt;
            this.cachedDirectionMask = resolveDirection(opt);
        }
        return this.cachedDirectionMask;
    }

    override getTouchAction(): string[] {
        return getDirectionTouchAction(this.getDirectionMask());
    }

    override test(frame: GestureFrame): boolean {
        if (!super.test(frame)) {
            return false;
        }
        const optDirection = this.getDirectionMask();
        if (!optDirection) {
            return false;
        }
        if (this.state === 'began' || this.state === 'changed') {
            return true;
        }
        const isHorizontal = Boolean(optDirection & DIR_HORIZONTAL);
        const isVertical = Boolean(optDirection & DIR_VERTICAL);
        const distance = (isHorizontal && !isVertical)
            ? Math.abs(frame.deltaX)
            : (isVertical && !isHorizontal ? Math.abs(frame.deltaY) : frame.distance);

        if (distance <= this.options.threshold!) {
            return false;
        }
        return matchesDirection(optDirection, resolvePanDirection(frame, optDirection, true));
    }

    override emit(frame: GestureFrame): void {
        const direction = resolvePanDirection(frame, this.getDirectionMask(), this.state === 'began');
        super.emit(frame, direction !== frame.direction ? { direction } : undefined);
    }
}
