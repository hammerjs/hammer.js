import { matchesDirection, resolveDirection } from '../geometry.ts';
import type { DirectionOption } from '../geometry.ts';
import type { PointerFrame } from '../pointer.ts';
import { canContinueEmit } from '../recognizer.ts';
import type { RecognizerState } from '../recognizer.ts';
import { getDirectionTouchAction } from '../touchaction.ts';
import { AttrRecognizer } from './attribute.ts';
import type { AttrRecognizerOptions } from './attribute.ts';

export interface SwipeOptions extends AttrRecognizerOptions {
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
export class SwipeRecognizer extends AttrRecognizer<SwipeOptions> {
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

    override attrTest(input: PointerFrame): boolean {
        if (input.phase !== 'end') {
            return false;
        }
        const direction = this._direction;
        const { maxVelocity } = this.options;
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

        return super.attrTest(input) &&
            matchesDirection(direction, offsetDirection) &&
            input.distance > this.options.threshold! &&
            (this.options.pointers === 0
                ? input.pointers.length === input.changedPointers.length
                : input.maxPointers === this.options.pointers) &&
            velocity > this.options.velocity! &&
            (!(maxVelocity! > 0) || velocity <= maxVelocity!);
    }

    override recognize(inputData: PointerFrame): void {
        if (typeof this.options.enable !== 'function' && inputData.phase !== 'end') {
            this.state = 'failed';
            return;
        }
        super.recognize(inputData);
    }

    override process(input: PointerFrame): RecognizerState {
        return this.attrTest(input) ? 'recognized' : 'failed';
    }

    override emit(input?: PointerFrame): void {
        const { manager } = this;
        if (!manager || manager.session?.stopped === 'forced' || !input) {
            return;
        }
        const direction = input.offsetDirection;
        if (direction !== 'none') {
            manager.emit(this.options.event! + direction, input);
        }

        if (canContinueEmit(this, manager)) {
            manager.emit(this.options.event!, input);
        }
    }
}
