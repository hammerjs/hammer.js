import {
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

export interface PanOptions extends SimpleRecognizerOptions<Pan> {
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
    return useOffset ? frame.offsetDirection : frame.direction;
}

/**
 * Recognized when the pointer is down and moved in the allowed direction.
 */
export class Pan extends SimpleRecognizer<Required<PanOptions>> {
    static override readonly defaults: Readonly<Required<Omit<PanOptions, 'enable'>>> = {
        event: 'pan',
        threshold: 10,
        pointers: 1,
        direction: 'all',
    };

    override getTouchAction(): readonly string[] {
        return getDirectionTouchAction(resolveDirection(this.options.direction));
    }

    protected override test(frame: GestureFrame): boolean {
        if (!super.test(frame)) {
            return false;
        }
        if (this.isActive()) {
            return true;
        }
        const optDirection = resolveDirection(this.options.direction);
        if (!optDirection) {
            return false;
        }
        const isHorizontal = Boolean(optDirection & DIR_HORIZONTAL);
        const isVertical = Boolean(optDirection & DIR_VERTICAL);
        const distance = (isHorizontal && !isVertical)
            ? Math.abs(frame.deltaX)
            : (isVertical && !isHorizontal ? Math.abs(frame.deltaY) : frame.distance);

        if (distance <= this.options.threshold) {
            return false;
        }
        return matchesDirection(optDirection, resolvePanDirection(frame, optDirection, true));
    }

    protected override emit(frame: GestureFrame): void {
        const direction = resolvePanDirection(frame, resolveDirection(this.options.direction), this.state === 'began');
        super.emit(frame, direction !== frame.direction ? { direction } : undefined);
    }
}
