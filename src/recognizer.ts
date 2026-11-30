import {
    DIRECTION_ALL,
    DIRECTION_DOWN,
    DIRECTION_HORIZONTAL,
    DIRECTION_LEFT,
    DIRECTION_NONE,
    DIRECTION_RIGHT,
    DIRECTION_UP,
    DIRECTION_VERTICAL,
    FORCED_STOP,
    STATE_BEGAN,
    STATE_CANCELLED,
    STATE_CHANGED,
    STATE_ENDED,
    STATE_FAILED,
    STATE_POSSIBLE,
    STATE_RECOGNIZED,
} from './constants.ts';
import type { Manager } from './manager.ts';
import type {
    DirectionOption,
    GestureDirection,
    HammerEventExtra,
    HammerInput,
    RecognizerOptions,
    RecognizerRef,
} from './types.ts';
import { assignDefined, boolOrFn, invokeArrayArg, uniqueId } from './utils.ts';

/**
 * Base class for all gesture recognizers.
 */
export class Recognizer<TOptions extends RecognizerOptions = RecognizerOptions> {
    static defaults: RecognizerOptions = {};

    options: TOptions;
    id: number;
    manager: Manager | null;
    state: number;
    simultaneous: Record<number, Recognizer>;
    requireFail: Recognizer[];
    /** @internal */
    _requiredBy: Set<Recognizer>;
    /** @internal */
    _input?: HammerInput | null;

    get defaults(): TOptions {
        const ctor = this.constructor as { defaults?: TOptions };
        return (ctor?.defaults ?? {}) as TOptions;
    }

    set defaults(value: TOptions) {
        Object.defineProperty(this, 'defaults', {
            value,
            writable: true,
            enumerable: true,
            configurable: true,
        });
    }

    constructor(options?: TOptions) {
        const ctor = this.constructor as typeof Recognizer;
        const ownStaticDefaults = Object.hasOwn(ctor, 'defaults') ? ctor.defaults : undefined;
        this.options = assignDefined(
            { ...this.defaults, ...ownStaticDefaults } as TOptions,
            options ?? {},
        );

        this.id = uniqueId();
        this.manager = null;

        if (this.options.enable === undefined) {
            this.options.enable = true;
        }

        this.state = STATE_POSSIBLE;

        this.simultaneous = {};
        this.requireFail = [];
        this._requiredBy = new Set();
    }

    /**
     * Update recognizer options (ignores explicit `undefined` values).
     */
    set(options?: Partial<TOptions>): this {
        if (!options) {
            return this;
        }
        assignDefined(this.options, options);

        if (options.enable !== undefined && !boolOrFn(this.options.enable, [this, this._input])) {
            this.reset();
            this.state = STATE_FAILED;
            if (this.manager?.session.curRecognizer === this) {
                this.manager.session.curRecognizer = null;
            }
        }

        this.manager?.touchAction.update();
        return this;
    }

    /**
     * Allow simultaneous recognition with another recognizer (bidirectional).
     */
    recognizeWith(otherRecognizer: RecognizerRef | RecognizerRef[]): this {
        if (invokeArrayArg(otherRecognizer, 'recognizeWith', this)) {
            return this;
        }

        const { simultaneous } = this;
        const resolved = getRecognizerByNameIfManager(otherRecognizer as RecognizerRef, this);
        if (resolved && resolved !== this && !simultaneous[resolved.id]) {
            simultaneous[resolved.id] = resolved;
            resolved.recognizeWith(this);
        }
        return this;
    }

    /**
     * Drop the simultaneous recognition link symmetrically on both recognizers.
     */
    dropRecognizeWith(otherRecognizer: RecognizerRef | RecognizerRef[]): this {
        if (invokeArrayArg(otherRecognizer, 'dropRecognizeWith', this)) {
            return this;
        }

        const resolved = getRecognizerByNameIfManager(otherRecognizer as RecognizerRef, this);
        if (resolved) {
            delete this.simultaneous[resolved.id];
            delete resolved.simultaneous[this.id];
        }
        return this;
    }

    /**
     * Require another recognizer to fail before this recognizer can emit (one-way).
     */
    requireFailure(otherRecognizer: RecognizerRef | RecognizerRef[]): this {
        if (invokeArrayArg(otherRecognizer, 'requireFailure', this)) {
            return this;
        }

        const { requireFail } = this;
        const resolved = getRecognizerByNameIfManager(otherRecognizer as RecognizerRef, this);
        if (resolved && resolved !== this && !requireFail.includes(resolved)) {
            requireFail.push(resolved);
            resolved._requiredBy.add(this);
        }
        return this;
    }

    /**
     * Drop a `requireFailure` link.
     */
    dropRequireFailure(otherRecognizer: RecognizerRef | RecognizerRef[]): this {
        if (invokeArrayArg(otherRecognizer, 'dropRequireFailure', this)) {
            return this;
        }

        const resolved = getRecognizerByNameIfManager(otherRecognizer as RecognizerRef, this);
        if (resolved) {
            const index = this.requireFail.indexOf(resolved);
            if (index > -1) {
                this.requireFail.splice(index, 1);
            }
            resolved._requiredBy.delete(this);
        }
        return this;
    }

    hasRequireFailures(): boolean {
        return this.requireFail.length > 0;
    }

    canRecognizeWith(otherRecognizer: Recognizer): boolean {
        return Boolean(this.simultaneous[otherRecognizer.id]);
    }

    /**
     * Emit gesture events via the attached manager. Prefer `tryEmit()` to honor `requireFailure`.
     */
    emit(input?: HammerInput, additionalEvent?: string, extra?: HammerEventExtra): void {
        const { manager } = this;
        if (!manager || manager.session.stopped === FORCED_STOP || !input) {
            return;
        }
        const event = this.options.event!;
        const { state } = this;

        if (state < STATE_ENDED) {
            manager.emit(event + stateStr(state), input, extra);
        }

        if (!canContinueEmit(this)) {
            return;
        }
        manager.emit(event, input, extra);

        if (additionalEvent && canContinueEmit(this)) {
            manager.emit(additionalEvent, input, extra);
        }

        if (state >= STATE_ENDED && canContinueEmit(this)) {
            manager.emit(event + stateStr(state), input, extra);
        }
    }

    /**
     * Emit if all `requireFailure` recognizers have failed; otherwise reset and fail.
     */
    tryEmit(input?: HammerInput): void {
        if (this.canEmit()) {
            this.emit(input);
            return;
        }
        this.reset();
        this.state = STATE_FAILED;
    }

    canEmit(): boolean {
        for (const req of this.requireFail) {
            if (!(req.state & (STATE_FAILED | STATE_POSSIBLE))) {
                return false;
            }
        }
        return true;
    }

    /**
     * Evaluate `inputData` and update recognizer state.
     */
    recognize(inputData: HammerInput): void {
        const { enable } = this.options;
        if (!enable) {
            this.reset();
            this.state = STATE_FAILED;
            return;
        }

        const inputDataClone: HammerInput = { ...inputData };

        if (typeof enable === 'function' && !enable.call(this, this, inputDataClone)) {
            this.reset();
            this.state = STATE_FAILED;
            return;
        }

        if (this.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED)) {
            this.state = STATE_POSSIBLE;
        }

        this.state = this.process(inputDataClone);

        if (this.state & (STATE_BEGAN | STATE_CHANGED | STATE_ENDED | STATE_CANCELLED)) {
            this.tryEmit(inputDataClone);
        }
    }

    /**
     * Process an input frame and return the next recognizer state.
     */
    process(_inputData: HammerInput): number {
        return STATE_FAILED;
    }

    /**
     * Return preferred CSS `touch-action` tokens for this recognizer.
     */
    getTouchAction(): string[] | undefined {
        return undefined;
    }

    /**
     * Reset internal recognizer state.
     */
    reset(_keepCount?: boolean): void {}
}

export function stateStr(state: number): string {
    if (state & STATE_CANCELLED) {
        return 'cancel';
    } else if (state & STATE_ENDED) {
        return 'end';
    } else if (state & STATE_CHANGED) {
        return 'move';
    } else if (state & STATE_BEGAN) {
        return 'start';
    }
    return '';
}

export function directionStr(direction: number): string {
    if (direction === DIRECTION_DOWN) {
        return 'down';
    } else if (direction === DIRECTION_UP) {
        return 'up';
    } else if (direction === DIRECTION_LEFT) {
        return 'left';
    } else if (direction === DIRECTION_RIGHT) {
        return 'right';
    }
    return '';
}

export function directionToName(direction: number): GestureDirection {
    return (directionStr(direction) as GestureDirection) || 'none';
}

const DIRECTION_OPTION_MAP: Record<string, number> = {
    none: DIRECTION_NONE,
    left: DIRECTION_LEFT,
    right: DIRECTION_RIGHT,
    up: DIRECTION_UP,
    down: DIRECTION_DOWN,
    horizontal: DIRECTION_HORIZONTAL,
    vertical: DIRECTION_VERTICAL,
    all: DIRECTION_ALL,
};

export function resolveDirection(direction: DirectionOption | undefined): number {
    if (typeof direction === 'number') {
        return direction;
    }
    if (typeof direction === 'string') {
        const key = direction.toLowerCase().trim();
        return Object.hasOwn(DIRECTION_OPTION_MAP, key) ? DIRECTION_OPTION_MAP[key] : DIRECTION_NONE;
    }
    return DIRECTION_NONE;
}

function getRecognizerByNameIfManager(
    otherRecognizer: RecognizerRef,
    recognizer: Recognizer,
): Recognizer | null {
    const { manager } = recognizer;
    if (manager) {
        return manager.get(otherRecognizer);
    }
    return otherRecognizer instanceof Recognizer ? otherRecognizer : null;
}

export function isRecognizerActive(recognizer: Recognizer): boolean {
    const { manager } = recognizer;
    if (
        !manager || !manager.element || manager.session.stopped ||
        !boolOrFn(manager.options.enable, [manager]) ||
        !boolOrFn(recognizer.options.enable, [recognizer, recognizer._input])
    ) {
        return false;
    }
    const cur = manager.session.curRecognizer;
    return !cur || cur === recognizer ||
        Boolean(cur.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED)) ||
        recognizer.canRecognizeWith(cur);
}

export function canContinueEmit(recognizer: Recognizer): boolean {
    return Boolean(
        recognizer.manager && recognizer.state !== STATE_FAILED &&
        recognizer.manager.session.stopped !== FORCED_STOP,
    );
}
