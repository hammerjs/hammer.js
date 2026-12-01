import { matchesDirection, resolveDirection } from '../geometry.ts';
import type { DirectionOption } from '../geometry.ts';
import type { GestureFrame } from '../gesture_session.ts';
import type { RecognizerEventExtra } from '../recognizer_event.ts';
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
    static override readonly defaults: Readonly<SwipeOptions> = /* @__PURE__ */ Object.freeze({
        event: 'swipe',
        threshold: 30,
        velocity: 0.3,
        maxVelocity: 80,
        direction: 'all',
        pointers: 1,
    });

    override getTouchAction(): string[] {
        return getDirectionTouchAction(resolveDirection(this.options.direction));
    }

    protected override process(frame: GestureFrame): RecognizerState {
        if (frame.phase !== 'end') {
            return 'failed';
        }
        const { maxVelocity, pointers, threshold, velocity: minVelocity } = this.options;
        const { offsetDirection } = frame;
        let velocity: number;

        if (offsetDirection === 'left') {
            velocity = -frame.velocityX;
        } else if (offsetDirection === 'right') {
            velocity = frame.velocityX;
        } else if (offsetDirection === 'up') {
            velocity = -frame.velocityY;
        } else if (offsetDirection === 'down') {
            velocity = frame.velocityY;
        } else {
            velocity = 0;
        }

        const validPointers = pointers === 0
            ? frame.pointers.length === frame.changedPointers.length
            : (frame.pointers.length === pointers && frame.maxPointers === pointers);

        const matched = validPointers &&
            matchesDirection(resolveDirection(this.options.direction), offsetDirection) &&
            frame.distance > threshold! &&
            velocity > minVelocity! &&
            (!maxVelocity || velocity <= maxVelocity);

        return matched ? 'recognized' : 'failed';
    }

    protected override emit(frame: GestureFrame, extra?: RecognizerEventExtra): void {
        const direction = frame.offsetDirection;
        const swipeExtra = direction !== frame.direction ? (extra ? { direction, ...extra } : { direction }) : extra;
        super.emit(frame, swipeExtra);
    }
}
