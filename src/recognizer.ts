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
    | ((context: TContext, frame?: PointerFrame) => boolean);

export interface RecognizerOptions {
    /** Base event name emitted by this recognizer. */
    event?: string;
    /** Enable or disable recognition (boolean or dynamic callback). @default true */
    enable?: EnableOption<Recognizer>;
}

export type RecognizerRef = Recognizer | string;

/** @internal */
export function isTerminalState(state: RecognizerState): boolean {
    return state === 'recognized' || state === 'ended' || state === 'cancelled' || state === 'failed';
}

/**
 * Base class for all gesture recognizers.
 */
export class Recognizer<TOptions extends RecognizerOptions = RecognizerOptions> {
    static defaults: RecognizerOptions = { enable: true };

    options: TOptions;
    manager: Manager | null = null;
    state: RecognizerState = 'possible';
    /** @internal */
    simultaneous = new Set<Recognizer>();
    /** @internal */
    requireFail = new Set<Recognizer>();
    /** @internal */
    _requiredBy = new Set<Recognizer>();

    constructor(options?: TOptions) {
        const ctor = this.constructor as { defaults?: TOptions };
        this.options = assignDefined({ enable: true, ...ctor.defaults } as TOptions, options);
    }

    /**
     * Update recognizer options (ignores explicit `undefined` values).
     */
    set(options: Partial<TOptions>): this {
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
        for (const other of otherRecognizers) {
            const resolved = resolveRecognizerRef(other, this);
            if (resolved && resolved !== this) {
                this.simultaneous.add(resolved);
                resolved.simultaneous.add(this);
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
        for (const other of otherRecognizers) {
            const resolved = resolveRecognizerRef(other, this);
            if (resolved && resolved !== this) {
                this.requireFail.add(resolved);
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
                this.requireFail.delete(resolved);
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
            dependent.requireFail.delete(this);
        }
        this._requiredBy.clear();
        for (const required of this.requireFail) {
            required._requiredBy.delete(this);
        }
        this.requireFail.clear();
        for (const sim of this.simultaneous) {
            sim.simultaneous.delete(this);
        }
        this.simultaneous.clear();
    }

    /** @internal */
    canRecognizeWith(otherRecognizer: Recognizer): boolean {
        return this.simultaneous.has(otherRecognizer);
    }

    /**
     * Emit gesture events via the attached manager.
     */
    emit(input: PointerFrame, additionalEvent?: string, extra?: RecognizerEventExtra): void {
        const { manager } = this;
        if (!manager) {
            return;
        }
        const event = this.options.event!;
        const { state } = this;
        const startOrMove = state === 'began' ? `${event}start` : (state === 'changed' ? `${event}move` : undefined);
        const endOrCancel = state === 'ended' ? `${event}end` : (state === 'cancelled' ? `${event}cancel` : undefined);

        manager.emitSequence(this, [startOrMove, event, additionalEvent, endOrCancel], input, extra);
    }

    /**
     * Emit if all `requireFailure` recognizers have failed; otherwise reset and fail.
     * @internal
     */
    tryEmit(input: PointerFrame): void {
        if (this.canEmit()) {
            this.emit(input);
            return;
        }
        this.reset();
        this.state = 'failed';
    }

    /** @internal */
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
     * @internal
     */
    recognize(inputData: PointerFrame): void {
        if (!isEnabled(this.options.enable, this, inputData)) {
            this.reset();
            this.state = 'failed';
            return;
        }

        if (isTerminalState(this.state)) {
            this.state = 'possible';
        }

        this.state = this.process(inputData);

        if (this.state !== 'possible' && this.state !== 'pending' && this.state !== 'failed') {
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
    getTouchAction(): string[] {
        return [];
    }

    /**
     * Reset internal recognizer state.
     */
    reset(): void {}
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
