import type { RecognizerEventExtra } from './event.ts';
import type { Manager } from './manager.ts';
import type { PointerFrame } from './pointer.ts';
import { assignDefined, isEnabled } from './utils.ts';

/** Lifecycle state of a recognizer. */
export type RecognizerState =
    | 'possible'
    | 'pending'
    | 'began'
    | 'changed'
    | 'ended'
    | 'recognized'
    | 'cancelled'
    | 'failed';

export type EnableOption<TContext = unknown> =
    | boolean
    | ((context: TContext, frame?: PointerFrame | null) => boolean);

export interface RecognizerOptions {
    /** Base event name emitted by this recognizer. */
    event?: string;
    /** Enable or disable recognition (boolean or dynamic callback). @default true */
    enable?: EnableOption<Recognizer>;
}

export type RecognizerRef = Recognizer | string;

export type RecognizerConstructor<TOptions extends RecognizerOptions = RecognizerOptions> = {
    new (options?: TOptions): Recognizer;
    defaults?: TOptions;
};

export type RecognizerTuple<TOptions extends RecognizerOptions = any> = [
    RecognizerClass: RecognizerConstructor<TOptions>,
    options?: TOptions,
    recognizeWith?: RecognizerRef | RecognizerRef[],
    requireFailure?: RecognizerRef | RecognizerRef[],
];

/** @internal */
export function isTerminalState(state: RecognizerState): boolean {
    return state === 'recognized' || state === 'ended' || state === 'cancelled' || state === 'failed';
}

const STATE_SUFFIX: Partial<Record<RecognizerState, string>> = {
    began: 'start',
    changed: 'move',
    ended: 'end',
    cancelled: 'cancel',
};

/**
 * Base class for all gesture recognizers.
 */
export class Recognizer<TOptions extends RecognizerOptions = RecognizerOptions> {
    static defaults: RecognizerOptions = {};

    options: TOptions;
    manager: Manager | null;
    state: RecognizerState;
    simultaneous: Set<Recognizer>;
    requireFail: Recognizer[];
    /** @internal */
    _requiredBy: Set<Recognizer>;

    constructor(options?: TOptions) {
        const ctor = this.constructor as { defaults?: TOptions };
        this.options = assignDefined({ ...ctor?.defaults } as TOptions, options);

        this.manager = null;

        if (this.options.enable === undefined) {
            this.options.enable = true;
        }

        this.state = 'possible';

        this.simultaneous = new Set();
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

        if (options.enable !== undefined && !isEnabled(this.options.enable, this)) {
            this.reset();
            this.state = 'failed';
            this.manager?.releaseRecognizer(this);
        }

        this.manager?.updateTouchAction();
        return this;
    }

    /**
     * Allow simultaneous recognition with one or more other recognizers (bidirectional).
     */
    recognizeWith(...otherRecognizers: RecognizerRef[]): this {
        const { simultaneous } = this;
        for (const other of otherRecognizers) {
            const resolved = resolveRecognizerRef(other, this);
            if (resolved && resolved !== this && !simultaneous.has(resolved)) {
                simultaneous.add(resolved);
                resolved.recognizeWith(this);
            }
        }
        return this;
    }

    /**
     * Drop the simultaneous recognition link symmetrically on both recognizers.
     */
    dropRecognizeWith(...otherRecognizers: RecognizerRef[]): this {
        for (const other of otherRecognizers) {
            const resolved = resolveRecognizerRef(other, this);
            if (resolved) {
                this.simultaneous.delete(resolved);
                resolved.simultaneous.delete(this);
            }
        }
        return this;
    }

    /**
     * Require one or more other recognizers to fail before this recognizer can emit (one-way).
     */
    requireFailure(...otherRecognizers: RecognizerRef[]): this {
        const { requireFail } = this;
        for (const other of otherRecognizers) {
            const resolved = resolveRecognizerRef(other, this);
            if (resolved && resolved !== this && !requireFail.includes(resolved)) {
                requireFail.push(resolved);
                resolved._requiredBy.add(this);
            }
        }
        return this;
    }

    /**
     * Drop one or more `requireFailure` links.
     */
    dropRequireFailure(...otherRecognizers: RecognizerRef[]): this {
        for (const other of otherRecognizers) {
            const resolved = resolveRecognizerRef(other, this);
            if (resolved) {
                const index = this.requireFail.indexOf(resolved);
                if (index > -1) {
                    this.requireFail.splice(index, 1);
                }
                resolved._requiredBy.delete(this);
            }
        }
        return this;
    }

    /**
     * Detach all incoming and outgoing `requireFailure` and `recognizeWith` links.
     * @internal
     */
    detachLinks(): void {
        for (const dependent of this._requiredBy) {
            dependent.dropRequireFailure(this);
        }
        for (const required of this.requireFail.slice()) {
            this.dropRequireFailure(required);
        }
        for (const sim of this.simultaneous) {
            sim.simultaneous.delete(this);
        }
        this.simultaneous.clear();
    }

    hasRequireFailures(): boolean {
        return this.requireFail.length > 0;
    }

    canRecognizeWith(otherRecognizer: Recognizer): boolean {
        return this.simultaneous.has(otherRecognizer);
    }

    /**
     * Emit gesture events via the attached manager. Prefer `tryEmit()` to honor `requireFailure`.
     */
    emit(input?: PointerFrame, additionalEvent?: string, extra?: RecognizerEventExtra): void {
        const { manager } = this;
        if (!manager || !input) {
            return;
        }
        const event = this.options.event!;
        const { state } = this;
        const suffix = stateStr(state);
        const startOrMove = (state === 'began' || state === 'changed') ? event + suffix : undefined;
        const endOrCancel = (state === 'ended' || state === 'cancelled') ? event + suffix : undefined;

        manager.emitSequence(this, [startOrMove, event, additionalEvent, endOrCancel], input, extra);
    }

    /**
     * Emit if all `requireFailure` recognizers have failed; otherwise reset and fail.
     */
    tryEmit(input?: PointerFrame): void {
        if (this.canEmit()) {
            this.emit(input);
            return;
        }
        this.reset();
        this.state = 'failed';
    }

    canEmit(): boolean {
        for (const req of this.requireFail) {
            if (req.state !== 'failed' && req.state !== 'possible') {
                return false;
            }
        }
        return true;
    }

    /**
     * Evaluate `inputData` and update recognizer state.
     */
    recognize(inputData: PointerFrame): void {
        const { enable } = this.options;
        if (!enable) {
            this.reset();
            this.state = 'failed';
            return;
        }

        if (typeof enable === 'function' && !enable.call(this, this, inputData)) {
            this.reset();
            this.state = 'failed';
            return;
        }

        if (isTerminalState(this.state)) {
            this.state = 'possible';
        }

        this.state = this.process(inputData);

        if (
            this.state === 'began' || this.state === 'changed' ||
            this.state === 'ended' || this.state === 'recognized' ||
            this.state === 'cancelled'
        ) {
            this.tryEmit(inputData);
        }
    }

    /**
     * Process an input frame and return the next recognizer state.
     */
    process(_inputData: PointerFrame): RecognizerState {
        return 'failed';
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
    reset(): void {}
}

export function stateStr(state: RecognizerState): string {
    return STATE_SUFFIX[state] ?? '';
}

function resolveRecognizerRef(
    otherRecognizer: RecognizerRef,
    recognizer: Recognizer,
): Recognizer | null {
    if (otherRecognizer instanceof Recognizer) {
        return otherRecognizer;
    }
    return recognizer.manager?.get(otherRecognizer) ?? null;
}
