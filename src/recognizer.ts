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

export type EnableOption<TContext = Recognizer> =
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
    static readonly defaults: Readonly<RecognizerOptions> = { enable: true };

    readonly options: Readonly<TOptions>;
    manager: Manager | null = null;
    state: RecognizerState = 'possible';
    /** @internal */
    simultaneous = new Set<Recognizer>();
    /** @internal */
    requireFail = new Set<Recognizer>();
    private requiredBy = new Set<Recognizer>();

    constructor(options?: TOptions) {
        const ctor = this.constructor as { defaults?: Readonly<TOptions> };
        this.options = assignDefined({ enable: true, ...ctor.defaults } as TOptions, options);
    }

    /**
     * Update recognizer options (ignores explicit `undefined` values).
     */
    set(options: Partial<TOptions>): this {
        assignDefined(this.options as TOptions, options);

        if (options.enable !== undefined && !isEnabled(this.options.enable, this)) {
            this.reset();
            this.state = 'failed';
        }

        this.manager?.updateTouchAction();
        return this;
    }

    private updateLinks(refs: readonly RecognizerRef[], isSimultaneous: boolean, add: boolean): this {
        for (const other of refs) {
            const resolved = resolveRecognizerRef(other, this);
            if (resolved && resolved !== this) {
                const ownSet = isSimultaneous ? this.simultaneous : this.requireFail;
                const otherSet = isSimultaneous ? resolved.simultaneous : resolved.requiredBy;
                if (add) {
                    ownSet.add(resolved);
                    otherSet.add(this);
                } else {
                    ownSet.delete(resolved);
                    otherSet.delete(this);
                }
                if (!isSimultaneous) {
                    this.manager?.invalidateEvalOrder();
                }
            }
        }
        return this;
    }

    /**
     * Allow simultaneous recognition with one or more other recognizers (bidirectional).
     * String references resolve by event name against the attached `Manager`.
     */
    recognizeWith(...otherRecognizers: RecognizerRef[]): this {
        return this.updateLinks(otherRecognizers, true, true);
    }

    /**
     * Drop the simultaneous recognition link symmetrically on both recognizers.
     * String references resolve by event name against the attached `Manager`.
     */
    dropRecognizeWith(...otherRecognizers: RecognizerRef[]): this {
        return this.updateLinks(otherRecognizers, true, false);
    }

    /**
     * Require one or more other recognizers to fail before this recognizer can emit (one-way).
     * Required recognizers on the same `Manager` are evaluated first regardless of registration order.
     * String references resolve by event name against the attached `Manager`.
     */
    requireFailure(...otherRecognizers: RecognizerRef[]): this {
        return this.updateLinks(otherRecognizers, false, true);
    }

    /**
     * Drop one or more `requireFailure` links.
     * String references resolve by event name against the attached `Manager`.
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

    /** @internal */
    isPending(): boolean {
        return this.state === 'pending';
    }

    /** Emit a single named event derived from `frame` through the attached `Manager`. */
    protected emitEvent(eventName: string, frame: GestureFrame, extra?: RecognizerEventExtra): void {
        this.manager?.emitFrame(eventName, frame, extra);
    }

    /** Complete a deferred asynchronous recognition (such as a hold or multi-tap timer) via the attached `Manager`. */
    protected completeAsync(frame: GestureFrame, state: RecognizerState = 'recognized'): void {
        this.manager?.completeAsync(this, frame, state);
    }

    /**
     * Emit gesture events via the attached manager for the current `state`:
     * emits `${event}start`/`${event}move` before `${event}` on `'began'`/`'changed'`,
     * and `${event}end`/`${event}cancel` after `${event}` on `'ended'`/`'cancelled'`.
     */
    protected emit(frame: GestureFrame, extra?: RecognizerEventExtra): void {
        const event = this.options.event;
        if (!this.manager || !event) {
            return;
        }
        const state = this.state;
        if (state === 'began' || state === 'changed') {
            this.emitEvent(state === 'began' ? `${event}start` : `${event}move`, frame, extra);
            if (this.state !== state) {
                return;
            }
        }
        this.emitEvent(event, frame, extra);
        if ((state === 'ended' || state === 'cancelled') && this.state === state) {
            this.emitEvent(state === 'ended' ? `${event}end` : `${event}cancel`, frame, extra);
        }
    }

    /**
     * Emit if all `requireFailure` recognizers have failed; otherwise reset and fail.
     * @internal
     */
    tryEmit(frame: GestureFrame): void {
        if (this.canEmit()) {
            const state = this.state;
            if (state !== 'cancelled') {
                for (const dep of this.requiredBy) {
                    if (dep.isPending()) {
                        dep.reset();
                        dep.state = 'failed';
                    }
                }
            }
            this.emit(frame);
            if ((state === 'recognized' || state === 'ended') && this.state === 'failed' && this.manager) {
                this.state = state;
            }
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
     * Evaluate `frame` and return the next recognizer state.
     * Returning `'began'` while already in `'began'` holds the active state without re-emitting.
     */
    protected abstract process(frame: GestureFrame): RecognizerState;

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
