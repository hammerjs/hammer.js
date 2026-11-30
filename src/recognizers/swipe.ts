import { matchesDirection, resolveDirection } from '../geometry.ts';
import type { DirectionOption } from '../geometry.ts';
import type { GestureFrame } from '../gesture_session.ts';
import { Recognizer } from '../recognizer.ts';
import type { RecognizerOptions, RecognizerState } from '../recognizer.ts';
import { getDirectionTouchAction } from '../touch_action.ts';

export interface SwipeOptions extends RecognizerOptions {
    /** Base event name. @default 'swipe' */
    event?: string;
    /** Minimum distance in pixels (`px`) required to trigger a swipe. @default 30 */
    threshold?: number;
    /** Minimum velocity in `px/ms` along the swipe axis. @default 0.3 */
    velocity?: number;
    /** Maximum velocity cap in `px/ms` to reject hardware glitches (`0` disables cap). @default 80 */
    maxVelocity?: number;
    /** Allowed swipe directions (`'all'`, `'horizontal'`, `'vertical'`, `'left'`, `'right'`, `'up'`, `'down'`, or array). @default 'all' */
    direction?: DirectionOption;
    /** Required number of pointers (`0` matches any count). @default 1 */
    pointers?: number;
}

/**
 * Recognized when the pointer moves fast enough over a minimum distance in an allowed direction.
 */
export class Swipe extends Recognizer<SwipeOptions> {
    static override defaults: SwipeOptions = {
        event: 'swipe',
        threshold: 30,
        velocity: 0.3,
        maxVelocity: 80,
        direction: 'all',
        pointers: 1,
    };

    override getTouchAction(): string[] {
        return getDirectionTouchAction(resolveDirection(this.options.direction));
    }

    override process(input: GestureFrame): RecognizerState {
        if (input.phase !== 'end') {
            return 'failed';
        }
        const { maxVelocity, pointers, threshold, velocity: minVelocity } = this.options;
        const { offsetDirection } = input;
        let velocity: number;

        if (offsetDirection === 'left') {
            velocity = -input.velocityX;
        } else if (offsetDirection === 'right') {
            velocity = input.velocityX;
        } else if (offsetDirection === 'up') {
            velocity = -input.velocityY;
        } else if (offsetDirection === 'down') {
            velocity = input.velocityY;
        } else {
            velocity = 0;
        }

        const validPointers = pointers === 0
            ? input.pointers.length === input.changedPointers.length
            : (input.pointers.length === pointers && input.maxPointers === pointers);

        const matched = validPointers &&
            matchesDirection(resolveDirection(this.options.direction), offsetDirection) &&
            input.distance > threshold! &&
            velocity > minVelocity! &&
            (!maxVelocity || velocity <= maxVelocity);

        return matched ? 'recognized' : 'failed';
    }

    override emit(input: GestureFrame): void {
        const direction = input.offsetDirection;
        const dirEvent = direction !== 'none' ? this.options.event! + direction : undefined;
        super.emit(input, dirEvent, direction !== input.direction ? { direction } : undefined);
    }
}
