import { matchesDirection, resolveDirection } from '../geometry.ts';
import type { DirectionOption } from '../geometry.ts';
import type { PointerFrame } from '../pointer.ts';
import { Recognizer } from '../recognizer.ts';
import type { RecognizerOptions, RecognizerState } from '../recognizer.ts';
import { getDirectionTouchAction } from '../touchaction.ts';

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

    /** @internal */
    private _direction: number;

    constructor(options?: SwipeOptions) {
        super(options);
        this._direction = resolveDirection(this.options.direction);
    }

    override set(options?: Partial<SwipeOptions>): this {
        if (options?.direction !== undefined) {
            this._direction = resolveDirection(options.direction);
        }
        return super.set(options);
    }

    override getTouchAction(): string[] {
        return getDirectionTouchAction(this._direction);
    }

    override process(input: PointerFrame): RecognizerState {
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
            matchesDirection(this._direction, offsetDirection) &&
            input.distance > threshold! &&
            velocity > minVelocity! &&
            (!(maxVelocity! > 0) || velocity <= maxVelocity!);

        return matched ? 'recognized' : 'failed';
    }

    override emit(input?: PointerFrame): void {
        const { manager } = this;
        if (!manager || !input) {
            return;
        }
        const event = this.options.event!;
        const direction = input.offsetDirection;
        const dirEvent = direction !== 'none' ? event + direction : undefined;
        manager.emitSequence(this, [dirEvent, event], input, { direction });
    }
}
