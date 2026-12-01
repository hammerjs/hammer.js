import type { RecognizerEventExtra } from './recognizer_event.ts';
import type { Manager } from './manager.ts';
import type { GestureFrame } from './gesture_session.ts';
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
    | ((context: TContext, frame?: GestureFrame) => boolean);

export interface RecognizerOptions {
    /** Base event name emitted by this recognizer. */
    event?: string;
    /** Enable or disable recognition (boolean or dynamic callback). @default true */
    enable?: EnableOption<Recognizer>;
}

export type RecognizerRef = Recognizer | string;

export function isTerminalState(state: RecognizerState): boolean {
    return state === 'recognized' || state === 'ended' || state === 'cancelled' || state === 'failed';
}

/**
 * Abstract base class for all gesture recognizers.
 */
export abstract class Recognizer<TOptions extends RecognizerOptions = RecognizerOptions> {
    static defaults: RecognizerOptions = { enable: true };

    options: TOptions;
    manager: Manager | null = null;
    state: RecognizerState = 'possible';
    /** @internal */
    simultaneous = new Set<Recognizer>();
    /** @internal */
    requireFail = new Set<Recognizer>();
    private requiredBy = new Set<Recognizer>();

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

    private updateLinks(refs: readonly RecognizerRef[], isSimultaneous: boolean, add: boolean): this {
        for (const other of refs) {
            const resolved = resolveRecognizerRef(other, this);
            if (resolved && (!add || resolved !== this)) {
                const ownSet = isSimultaneous ? this.simultaneous : this.requireFail;
                const otherSet = isSimultaneous ? resolved.simultaneous : resolved.requiredBy;
                if (add) {
                    ownSet.add(resolved);
                    otherSet.add(this);
                } else {
                    ownSet.delete(resolved);
                    otherSet.delete(this);
                }
            }
        }
        return this;
    }

    /**
     * Allow simultaneous recognition with one or more other recognizers (bidirectional).
     */
    recognizeWith(...otherRecognizers: RecognizerRef[]): this {
        return this.updateLinks(otherRecognizers, true, true);
    }

    /**
     * Drop the simultaneous recognition link symmetrically on both recognizers.
     */
    dropRecognizeWith(...otherRecognizers: RecognizerRef[]): this {
        return this.updateLinks(otherRecognizers, true, false);
    }

    /**
     * Require one or more other recognizers to fail before this recognizer can emit (one-way).
     */
    requireFailure(...otherRecognizers: RecognizerRef[]): this {
        return this.updateLinks(otherRecognizers, false, true);
    }

    /**
     * Drop one or more `requireFailure` links.
     */
    dropRequireFailure(...otherRecognizers: RecognizerRef[]): this {
        return this.updateLinks(otherRecognizers, false, false);
    }

    /**
     * Detach all incoming and outgoing `requireFailure` and `recognizeWith` links.
     * @internal
     */
    detachLinks(): void {
        for (const dependent of this.requiredBy) {
            dependent.requireFail.delete(this);
        }
        this.requiredBy.clear();
        for (const required of this.requireFail) {
            required.requiredBy.delete(this);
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

    /** @internal */
    isActive(): boolean {
        return this.state === 'began' || this.state === 'changed';
    }

    protected emitEvent(eventName: string, frame: GestureFrame, extra?: RecognizerEventExtra): void {
        this.manager?.emitFrame(eventName, frame, extra);
    }

    protected completeAsync(frame: GestureFrame, state: RecognizerState = 'recognized'): void {
        this.manager?.completeAsync(this, frame, state);
    }

    protected isStopped(): boolean {
        return Boolean(this.manager?.isForcedStopped());
    }

    /**
     * Emit gesture events via the attached manager.
     */
    emit(frame: GestureFrame, extra?: RecognizerEventExtra): void {
        const { manager } = this;
        const event = this.options.event;
        if (!manager || !event || this.isStopped()) {
            return;
        }
        const { state } = this;
        if (state === 'began' || state === 'changed') {
            this.emitEvent(state === 'began' ? `${event}start` : `${event}move`, frame, extra);
            if (!canContinueEmit(this, manager)) {
                return;
            }
        }
        this.emitEvent(event, frame, extra);
        if (state === 'ended' || state === 'cancelled') {
            if (!canContinueEmit(this, manager)) {
                return;
            }
            this.emitEvent(state === 'ended' ? `${event}end` : `${event}cancel`, frame, extra);
        }
    }

    /**
     * Emit if all `requireFailure` recognizers have failed; otherwise reset and fail.
     * @internal
     */
    tryEmit(frame: GestureFrame): void {
        if (this.canEmit()) {
            this.emit(frame);
            return;
        }
        this.reset();
        this.state = 'failed';
    }

    /** @internal */
    canEmit(): boolean {
        if (!this.requireFail.size) {
            return true;
        }
        for (const req of this.requireFail) {
            if (req.state !== 'failed' && req.state !== 'possible') {
                return false;
            }
        }
        return true;
    }

    /**
     * Evaluate `frame` and update recognizer state.
     * @internal
     */
    recognize(frame: GestureFrame): void {
        if (!isEnabled(this.options.enable, this, frame)) {
            this.reset();
            this.state = 'failed';
            return;
        }

        const prevState = this.state;
        if (isTerminalState(prevState)) {
            this.state = 'possible';
        }

        this.state = this.process(frame);

        if (
            this.state !== 'possible' && this.state !== 'pending' && this.state !== 'failed' &&
            !(prevState === 'began' && this.state === 'began')
        ) {
            this.tryEmit(frame);
        }
    }

    /**
     * Process a gesture frame and return the next recognizer state.
     */
    abstract process(frame: GestureFrame): RecognizerState;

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

function canContinueEmit(recognizer: Recognizer, manager: Manager): boolean {
    return !manager.isForcedStopped() &&
        recognizer.manager === manager &&
        recognizer.state !== 'failed' &&
        recognizer.state !== 'possible';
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
