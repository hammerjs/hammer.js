import type { RecognizerEventExtra } from './recognizer_event.ts';
import type { Manager, RecognizerMap } from './manager.ts';
import type { GesturePhase } from './pointer_tracker.ts';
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

/** Boolean or dynamic predicate controlling whether a recognizer is enabled. */
export type EnableOption<TContext = Recognizer> =
    | boolean
    | { enable(context: TContext, frame?: GestureFrame): boolean }['enable'];

export interface RecognizerOptions<TContext = Recognizer<any>> {
    /** Base event name emitted by this recognizer. */
    event?: string;
    /** Enable or disable recognition (boolean or dynamic callback). @default true */
    enable?: EnableOption<TContext>;
}

/** Reference to a recognizer by instance or event name. */
export type RecognizerRef = Recognizer | keyof RecognizerMap | (string & {});

const STATE_PHASES: Partial<Record<RecognizerState, GesturePhase>> = {
    began: 'start',
    changed: 'move',
    ended: 'end',
    recognized: 'end',
    cancelled: 'cancel',
};

export function isTerminalState(state: RecognizerState): boolean {
    return state === 'recognized' || state === 'ended' || state === 'cancelled' || state === 'failed';
}

/**
 * Abstract base class for all gesture recognizers.
 */
export abstract class Recognizer<TOptions extends RecognizerOptions<any> = RecognizerOptions> {
    static readonly defaults: Readonly<RecognizerOptions> = { enable: true };

    readonly options: Readonly<TOptions>;
    /** @internal */
    owner: Manager | null = null;
    /** @internal */
    currentState: RecognizerState = 'possible';
    /** @internal */
    simultaneous = new Set<Recognizer>();
    /** @internal */
    requireFail = new Set<Recognizer>();
    private requiredBy = new Set<Recognizer>();

    /** Attached `Manager` instance, or `null` when detached. */
    get manager(): Manager | null {
        return this.owner;
    }

    /** Current lifecycle state of this recognizer. */
    get state(): RecognizerState {
        return this.currentState;
    }

    constructor(options?: Partial<TOptions>) {
        const ctor = this.constructor as { defaults?: Readonly<Partial<TOptions>> };
        this.options = assignDefined({ enable: true, ...ctor.defaults } as TOptions, options);
    }

    /**
     * Update recognizer options (ignores explicit `undefined` values).
     */
    set(options: Partial<TOptions>): this {
        assignDefined(this.options as TOptions, options);

        if (options.enable !== undefined && !isEnabled(this.options.enable, this)) {
            this.reset();
            this.currentState = 'failed';
        }

        this.owner?.updateTouchAction();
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
                    this.owner?.invalidateEvalOrder();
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

    /** Return `true` while this recognizer is actively recognizing (`'began'` or `'changed'`). */
    isActive(): boolean {
        return this.currentState === 'began' || this.currentState === 'changed';
    }

    /** @internal */
    isPending(): boolean {
        return this.currentState === 'pending';
    }

    /** Emit a single named event derived from `frame` through the attached `Manager`. */
    protected emitEvent(eventName: string, frame: GestureFrame, extra?: RecognizerEventExtra): void {
        this.owner?.emitFrame(eventName, frame, STATE_PHASES[this.currentState] ?? frame.phase, extra);
    }

    /** Complete a deferred asynchronous recognition (such as a hold or multi-tap timer) via the attached `Manager`. */
    protected completeAsync(frame: GestureFrame, state: 'recognized' | 'began' = 'recognized'): void {
        this.owner?.completeAsync(this, frame, state);
    }

    /**
     * Emit gesture events via the attached manager for the current `state`:
     * emits `${event}start`/`${event}move` before `${event}` on `'began'`/`'changed'`,
     * and `${event}end`/`${event}cancel` after `${event}` on `'ended'`/`'cancelled'`.
     */
    protected emit(frame: GestureFrame, extra?: RecognizerEventExtra): void {
        const event = this.options.event;
        if (!this.owner || !event) {
            return;
        }
        const state = this.currentState;
        if (state === 'began' || state === 'changed') {
            this.emitEvent(state === 'began' ? `${event}start` : `${event}move`, frame, extra);
            if (this.currentState !== state) {
                return;
            }
        }
        this.emitEvent(event, frame, extra);
        if ((state === 'ended' || state === 'cancelled') && this.currentState === state) {
            this.emitEvent(state === 'ended' ? `${event}end` : `${event}cancel`, frame, extra);
        }
    }

    /**
     * Emit if all `requireFailure` recognizers have failed; otherwise reset and fail.
     * @internal
     */
    tryEmit(frame: GestureFrame): void {
        if (this.canEmit()) {
            const state = this.currentState;
            if (state !== 'cancelled') {
                for (const dep of this.requiredBy) {
                    if (dep.isPending()) {
                        dep.reset();
                        dep.currentState = 'failed';
                    }
                }
            }
            this.emit(frame);
            if ((state === 'recognized' || state === 'ended') && this.currentState === 'failed' && this.owner) {
                this.currentState = state;
            }
            return;
        }
        this.reset();
        this.currentState = 'failed';
    }

    /** @internal */
    canEmit(): boolean {
        if (!this.requireFail.size) {
            return true;
        }
        for (const req of this.requireFail) {
            if (req.currentState !== 'failed' && req.currentState !== 'possible') {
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
            this.currentState = 'failed';
            return;
        }

        const prevState = this.currentState;
        if (isTerminalState(prevState)) {
            this.currentState = 'possible';
        }

        this.currentState = this.process(frame);

        if (
            this.currentState !== 'possible' && this.currentState !== 'pending' && this.currentState !== 'failed' &&
            !(prevState === 'began' && this.currentState === 'began')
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
     * Return preferred CSS `touch-action` tokens (`'none'`, `'pan-x'`, `'pan-y'`, `'pinch-zoom'`, `'manipulation'`).
     */
    getTouchAction(): readonly string[] {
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
    return recognizer.owner?.get(otherRecognizer) ?? null;
}
