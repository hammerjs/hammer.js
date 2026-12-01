import { EventEmitter } from './event_emitter.ts';
import { InlineStyles } from './inline_styles.ts';
import type { CssProps } from './inline_styles.ts';
import { createRecognizerEvent, triggerDomEvent } from './recognizer_event.ts';
import type {
    RecognizerEvent,
    RecognizerEventExtra,
    RecognizerEventListener,
} from './recognizer_event.ts';
import { PointerTracker } from './pointer_tracker.ts';
import type { GesturePhase, PointerType, PointerSnapshot } from './pointer_tracker.ts';
import { isTerminalState, Recognizer } from './recognizer.ts';
import type { RecognizerRef, RecognizerState } from './recognizer.ts';
import type { Pan } from './recognizers/pan.ts';
import type { Pinch, PinchEvent } from './recognizers/pinch.ts';
import type { Press } from './recognizers/press.ts';
import type { Rotate, RotateEvent } from './recognizers/rotate.ts';
import type { Swipe } from './recognizers/swipe.ts';
import type { Tap, TapEvent } from './recognizers/tap.ts';
import { GestureSession } from './gesture_session.ts';
import type { GestureFrame } from './gesture_session.ts';
import { computeTouchAction } from './touch_action.ts';
import type { TouchAction } from './touch_action.ts';
import { assignDefined, isEnabled } from './utils.ts';

export interface RecognizerEventMap {
    tap: TapEvent;
    doubletap: TapEvent;

    pinch: PinchEvent;
    pinchstart: PinchEvent;
    pinchmove: PinchEvent;
    pinchend: PinchEvent;
    pinchcancel: PinchEvent;

    rotate: RotateEvent;
    rotatestart: RotateEvent;
    rotatemove: RotateEvent;
    rotateend: RotateEvent;
    rotatecancel: RotateEvent;

    pan: RecognizerEvent;
    panstart: RecognizerEvent;
    panmove: RecognizerEvent;
    panend: RecognizerEvent;
    pancancel: RecognizerEvent;

    swipe: RecognizerEvent;

    press: RecognizerEvent;
    pressup: RecognizerEvent;
}

/**
 * Resolves the event payload type for a gesture event name
 * (e.g. `'pinchstart'` -> `PinchEvent`, `'tap'` -> `TapEvent`).
 */
export type RecognizerEventFor<S extends string> =
    S extends keyof RecognizerEventMap ? RecognizerEventMap[S] : RecognizerEvent;

/** Map of built-in recognizer event names to their recognizer classes for typed `Manager.get()`. */
export interface BuiltinRecognizerMap {
    pan: Pan;
    pinch: Pinch;
    press: Press;
    rotate: Rotate;
    swipe: Swipe;
    tap: Tap;
    doubletap: Tap;
}

export interface ManagerOptions {
    /** Also dispatch composed DOM `Event`s (`event.gesture = RecognizerEvent`) on the target element. @default false */
    domEvents?: boolean;
    /** CSS `touch-action` value or `'compute'` to derive automatically from enabled recognizers. @default 'compute' */
    touchAction?: TouchAction;
    /** Enable or disable the manager (boolean or dynamic callback). @default true */
    enable?: boolean | ((manager: Manager) => boolean);
    /** Restrict recognition to specific pointer types (e.g. `['touch', 'pen']`), or `null` for all. @default null */
    pointerTypes?: readonly PointerType[] | null;
    /** Alternate `EventTarget` to listen for `pointerdown` events on (defaults to `element`). @default null */
    inputTarget?: EventTarget | null;
    /** Initial recognizer instances to attach to this manager. */
    recognizers?: readonly Recognizer[];
    /** Inline CSS properties applied while active and restored on `destroy()`, or `false` to disable. @default { userSelect: 'none', touchCallout: 'none', tapHighlightColor: 'rgba(0,0,0,0)' } */
    cssProps?: Readonly<CssProps> | false;
}

const DEFAULT_CSS_PROPS: Readonly<CssProps> = /* @__PURE__ */ Object.freeze({
    userSelect: 'none',
    touchCallout: 'none',
    tapHighlightColor: 'rgba(0,0,0,0)',
});

function assertEventTarget(target: unknown, name: string): asserts target is EventTarget {
    if (!target || typeof (target as EventTarget).addEventListener !== 'function') {
        throw new TypeError(`${name} must be an EventTarget`);
    }
}

function assertRecognizers(recognizers: readonly Recognizer[]): void {
    for (const recognizer of recognizers) {
        if (!(recognizer instanceof Recognizer)) {
            throw new TypeError('Expected Recognizer instances');
        }
    }
}

function freezePointerTypes(types: readonly PointerType[] | null): readonly PointerType[] | null {
    return Array.isArray(types) ? Object.freeze(types.slice()) : types;
}

function freezeCssProps(props: Readonly<CssProps> | false): Readonly<CssProps> | false {
    return props && typeof props === 'object' ? Object.freeze({ ...props }) : props;
}

/**
 * Coordinates pointer tracking, session state, recognizer exclusivity, touch-action, and event dispatch on an `EventTarget`.
 */
export class Manager {
    private readonly opts: Required<Omit<ManagerOptions, 'recognizers'>>;
    private readonly events = new EventEmitter<RecognizerEvent>();
    private session: GestureSession | null = null;
    private stopped: 'stop' | 'forced' | null = null;
    private curRecognizer: Recognizer | null = null;
    private recognizerList: Recognizer[] = [];
    private recognizersSnapshot: readonly Recognizer[] | null = null;
    private styles: InlineStyles;
    private wasDisabled = false;
    private currentTouchAction = '';
    private targetElement: EventTarget | null;
    private pointers: PointerTracker | null = null;

    /** Current manager options (read-only view; update via `set()`). */
    get options(): Readonly<Required<Omit<ManagerOptions, 'recognizers'>>> {
        return this.opts;
    }

    /** Frozen snapshot of attached recognizers in evaluation order. */
    get recognizers(): readonly Recognizer[] {
        return (this.recognizersSnapshot ??= Object.freeze(this.recognizerList.slice()));
    }

    /** Target `EventTarget` bound to this manager, or `null` after `destroy()`. */
    get element(): EventTarget | null {
        return this.targetElement;
    }

    /**
     * Computed CSS `touch-action` value for the current options and recognizers
     * (applied inline when `CSS.supports('touch-action', value)` is true; `''` when disabled or destroyed).
     */
    get touchAction(): string {
        return this.currentTouchAction;
    }

    constructor(element: EventTarget, options?: ManagerOptions) {
        assertEventTarget(element, 'element');
        if (options?.inputTarget != null) {
            assertEventTarget(options.inputTarget, 'inputTarget');
        }
        const { recognizers, ...restOptions } = options ?? {};
        if (recognizers !== undefined) {
            if (!Array.isArray(recognizers)) {
                throw new TypeError('recognizers must be an array of Recognizer instances');
            }
            assertRecognizers(recognizers);
        }

        const opts: Required<Omit<ManagerOptions, 'recognizers'>> = {
            domEvents: false,
            touchAction: 'compute',
            enable: true,
            pointerTypes: null,
            inputTarget: null,
            cssProps: DEFAULT_CSS_PROPS,
        };
        assignDefined(opts, restOptions);
        if (restOptions.pointerTypes !== undefined) {
            opts.pointerTypes = freezePointerTypes(opts.pointerTypes);
        }
        if (restOptions.cssProps !== undefined) {
            opts.cssProps = freezeCssProps(opts.cssProps);
        }
        this.opts = opts;

        this.styles = new InlineStyles(element);
        this.targetElement = element;

        if (this.opts.cssProps) {
            this.styles.apply(this.opts.cssProps);
        }

        if (recognizers?.length) {
            this.add(...recognizers);
        } else {
            this.updateTouchAction();
        }
        this.pointers = new PointerTracker(
            opts.inputTarget || element,
            (phase, snapshot) => this.handlePointer(phase, snapshot),
            this.opts.pointerTypes,
        );
    }

    /**
     * Recompute and apply the CSS `touch-action` style for the current options and recognizers.
     * @internal
     */
    updateTouchAction(enabled?: boolean): void {
        if (!this.targetElement) {
            return;
        }
        if (!(enabled ?? isEnabled(this.opts.enable, this))) {
            this.currentTouchAction = '';
            this.styles.restore('touch-action');
            return;
        }
        const opt = this.opts.touchAction;
        const action = opt === 'compute' ? computeTouchAction(this.recognizerList) : opt;
        this.currentTouchAction = action;
        if (CSS.supports('touch-action', action)) {
            this.styles.set('touch-action', action);
        } else {
            this.styles.restore('touch-action');
        }
    }

    /**
     * Update manager options (ignores explicit `undefined` values).
     * Force-stops any active gesture session when disabling or changing `inputTarget`/`pointerTypes`.
     */
    set(options: Omit<ManagerOptions, 'recognizers'> & { recognizers?: never }): this {
        if (!this.targetElement) {
            return this;
        }
        if (options.inputTarget != null) {
            assertEventTarget(options.inputTarget, 'inputTarget');
        }

        let cleanOptions: Omit<ManagerOptions, 'recognizers'> = options;
        if ('recognizers' in options) {
            cleanOptions = { ...options };
            delete (cleanOptions as ManagerOptions).recognizers;
        }

        const cssPropsChanged = cleanOptions.cssProps !== undefined;
        if (cssPropsChanged) {
            this.styles.restore();
        }
        assignDefined(this.opts, cleanOptions);
        if (cleanOptions.pointerTypes !== undefined) {
            this.opts.pointerTypes = freezePointerTypes(this.opts.pointerTypes);
        }
        if (cssPropsChanged) {
            this.opts.cssProps = freezeCssProps(this.opts.cssProps);
        }

        if (cssPropsChanged && this.opts.cssProps) {
            this.styles.apply(this.opts.cssProps);
        }

        let enabled: boolean | undefined;
        let needsStop = false;
        let needsPointerReset = false;
        if (cleanOptions.enable !== undefined) {
            enabled = isEnabled(this.opts.enable, this);
            this.wasDisabled = !enabled;
            if (!enabled) {
                needsStop = true;
                needsPointerReset = true;
            }
        }
        if (cssPropsChanged || cleanOptions.touchAction !== undefined || cleanOptions.enable !== undefined) {
            this.updateTouchAction(enabled);
        }
        const inputTargetChanged = cleanOptions.inputTarget !== undefined && this.pointers !== null;
        const pointerTypesChanged = cleanOptions.pointerTypes !== undefined && this.pointers !== null;
        if (inputTargetChanged || pointerTypesChanged) {
            needsStop = true;
        }
        if (needsStop) {
            this.stop(true);
        }
        if (pointerTypesChanged) {
            this.pointers!.setPointerTypes(this.opts.pointerTypes);
        }
        if (inputTargetChanged) {
            this.pointers!.setTarget(this.opts.inputTarget || this.targetElement);
        } else if (needsPointerReset && !pointerTypesChanged) {
            this.pointers?.reset();
        }
        return this;
    }

    /**
     * Stop recognizing for this session.
     * This session will be discarded when a new gesture starts.
     * When forced, the recognizer cycle is stopped immediately.
     */
    stop(force?: boolean): this {
        if (this.session) {
            if (force || this.stopped !== 'forced') {
                this.stopped = force ? 'forced' : 'stop';
            }
            if (force) {
                this.curRecognizer = null;
                this.session.end();
            }
        }
        if (force) {
            for (const recognizer of this.recognizerList) {
                recognizer.reset();
                recognizer.setState('possible');
            }
        }
        return this;
    }

    private handlePointer(phase: GesturePhase, snapshot: PointerSnapshot): void {
        if (!this.targetElement) {
            return;
        }
        if (!isEnabled(this.opts.enable, this)) {
            if (!this.wasDisabled) {
                this.wasDisabled = true;
                this.stop(true);
            }
            this.pointers?.reset();
            return;
        }
        this.wasDisabled = false;
        const isFirst = phase === 'start' && snapshot.pointers.length === snapshot.changedPointers.length;

        if (isFirst) {
            const stopped = Boolean(this.stopped);
            for (const recognizer of this.recognizerList) {
                if (stopped || recognizer.isActive()) {
                    recognizer.reset();
                }
                recognizer.setState('possible');
                for (const req of recognizer.requireFail) {
                    if (
                        req.manager && req.manager !== this &&
                        !req.manager.session?.isActive() &&
                        req.state !== 'failed' &&
                        (isTerminalState(req.state) || Boolean(req.manager.stopped))
                    ) {
                        if (req.manager.stopped || req.isActive()) {
                            req.reset();
                        }
                        req.setState('possible');
                    }
                }
            }
        }
        if (isFirst || !this.session) {
            this.session = new GestureSession();
            this.stopped = null;
            this.curRecognizer = null;
        }

        if (this.stopped) {
            this.session.endIfFinal(phase, snapshot);
            return;
        }

        const frame = this.session.createFrame(phase, snapshot, this.targetElement);
        this.recognize(frame);
    }

    private findActiveRecognizer(exclude?: Recognizer | null): Recognizer | null {
        for (const r of this.recognizerList) {
            if (r !== exclude && r.isActive()) {
                return r;
            }
        }
        return null;
    }

    private detachRecognizer(target: Recognizer): void {
        this.recognizerList.splice(this.recognizerList.indexOf(target), 1);
        this.recognizersSnapshot = null;
        this.releaseRecognizer(target);
        target.detachLinks();
        target.reset();
        target.setState('possible');
        target.setManager(null);
    }

    private recognize(frame: GestureFrame): void {
        const session = this.session!;
        if (!this.targetElement || this.stopped) {
            return;
        }

        // Holds the recognizer that is currently active or recognized in this frame
        let curRecognizer = this.curRecognizer;

        // Reset when the last recognizer is completed, cancelled, or failed (promoting any simultaneous active recognizer)
        if (!curRecognizer || isTerminalState(curRecognizer.state)) {
            curRecognizer = this.curRecognizer = this.findActiveRecognizer(curRecognizer);
        }

        for (const recognizer of this.recognizers) {
            if (this.session !== session || this.stopped === 'forced') {
                break;
            }
            if (recognizer.manager !== this) {
                continue;
            }
            // Allow recognition if no active recognizer yet, this is the active recognizer, or simultaneous
            if (curRecognizer && recognizer !== curRecognizer && !recognizer.canRecognizeWith(curRecognizer)) {
                recognizer.reset();
                recognizer.setState('possible');
                continue;
            }
            recognizer.recognize(frame);
            curRecognizer = this.curRecognizer;
            if (curRecognizer === recognizer && (recognizer.state === 'cancelled' || recognizer.state === 'failed')) {
                curRecognizer = this.curRecognizer = this.findActiveRecognizer(recognizer);
            } else if (
                !curRecognizer && recognizer.manager === this &&
                (recognizer.state === 'began' || recognizer.state === 'changed' ||
                    recognizer.state === 'ended' || recognizer.state === 'recognized')
            ) {
                curRecognizer = this.curRecognizer = recognizer;
            }
        }
    }

    /**
     * Get an attached recognizer by its event name or verify that a recognizer instance is attached.
     */
    get<T extends Recognizer>(recognizer: T): T | null;
    get<K extends keyof BuiltinRecognizerMap>(recognizer: K): BuiltinRecognizerMap[K] | null;
    get(recognizer: RecognizerRef): Recognizer | null;
    get(recognizer: RecognizerRef): Recognizer | null {
        if (!recognizer) {
            return null;
        }
        if (recognizer instanceof Recognizer) {
            return recognizer.manager === this ? recognizer : null;
        }

        for (const item of this.recognizerList) {
            if (item.options.event === recognizer) {
                return item;
            }
        }
        return null;
    }

    /**
     * Add one or more recognizers to the manager.
     * Existing recognizers with the same event name are replaced.
     */
    add(...recognizers: Recognizer[]): this {
        if (!this.targetElement) {
            return this;
        }
        assertRecognizers(recognizers);

        let changed = false;
        for (const recognizer of recognizers) {
            const existing = recognizer.options.event ? this.get(recognizer.options.event) : null;
            if (existing === recognizer) {
                continue;
            }
            if (existing) {
                this.detachRecognizer(existing);
                changed = true;
            }
            if (recognizer.manager === this) {
                continue;
            }

            // Detach cleanly if moving from another manager
            if (recognizer.manager) {
                recognizer.manager.remove(recognizer);
            }

            this.recognizerList.push(recognizer);
            recognizer.setManager(this);
            changed = true;
        }

        if (changed) {
            this.recognizersSnapshot = null;
            this.updateTouchAction();
        }
        return this;
    }

    /**
     * Remove one or more recognizers by name or instance.
     */
    remove(...recognizers: RecognizerRef[]): this {
        let removed = false;
        for (const ref of recognizers) {
            const target = this.get(ref);
            if (target) {
                this.detachRecognizer(target);
                removed = true;
            }
        }
        if (removed) {
            this.updateTouchAction();
        }
        return this;
    }

    /**
     * Release `curRecognizer` if currently held by `recognizer`.
     * @internal
     */
    releaseRecognizer(recognizer: Recognizer): void {
        if (this.curRecognizer === recognizer) {
            this.curRecognizer = this.findActiveRecognizer(recognizer);
        }
    }

    /**
     * Complete a delayed async recognition (`Tap`, `Press`) if the manager and recognizer are still active.
     * @internal
     */
    completeAsync(recognizer: Recognizer, frame: GestureFrame, state: RecognizerState = 'recognized'): void {
        const cur = this.curRecognizer;
        const active = Boolean(
            this.targetElement &&
            !this.stopped &&
            isEnabled(this.opts.enable, this) &&
            isEnabled(recognizer.options.enable, recognizer, frame) &&
            (!cur || cur === recognizer || cur.state === 'failed' || cur.state === 'cancelled' || recognizer.canRecognizeWith(cur)),
        );
        if (!active) {
            recognizer.reset();
            recognizer.setState('failed');
            this.releaseRecognizer(recognizer);
            return;
        }
        recognizer.setState(state);
        recognizer.tryEmit(frame);
        if (!this.stopped && this.session && recognizer.manager === this && recognizer.state === state) {
            const nextCur = this.curRecognizer;
            if (!nextCur || isTerminalState(nextCur.state)) {
                this.curRecognizer = recognizer;
            }
        }
    }

    /**
     * Bind a listener to a single gesture event name (space-separated lists are not supported).
     * Supports `{ once: true }` to automatically unbind after the first firing.
     */
    on<S extends keyof RecognizerEventMap | (string & {})>(
        event: S,
        handler: RecognizerEventListener<RecognizerEventFor<S>>,
        options?: { once?: boolean },
    ): this;
    on<TEvent extends RecognizerEvent = RecognizerEvent>(
        event: string,
        handler: RecognizerEventListener<NoInfer<TEvent>>,
        options?: { once?: boolean },
    ): this;
    on(event: string, handler: RecognizerEventListener<any>, options?: { once?: boolean }): this {
        if (typeof handler !== 'function') {
            throw new TypeError('Event handler must be a function');
        }
        if (this.targetElement) {
            this.events.on(event, handler, options);
        }
        return this;
    }

    /**
     * Unbind a listener from a single gesture event name (space-separated lists are not supported).
     * Omit `handler` to remove all listeners for the given event.
     */
    off<S extends keyof RecognizerEventMap | (string & {})>(
        event: S,
        handler?: RecognizerEventListener<RecognizerEventFor<S>>,
    ): this;
    off<TEvent extends RecognizerEvent = RecognizerEvent>(
        event: string,
        handler?: RecognizerEventListener<NoInfer<TEvent>>,
    ): this;
    off(event: string, handler?: RecognizerEventListener<any>): this {
        this.events.off(event, handler);
        return this;
    }

    /** @internal */
    isForcedStopped(): boolean {
        return this.stopped === 'forced';
    }

    /** @internal */
    emitFrame(event: string, frame: GestureFrame, extra?: RecognizerEventExtra): void {
        if (this.targetElement && (this.opts.domEvents || this.events.has(event))) {
            this.emit(event, createRecognizerEvent(event, frame, extra));
        }
    }

    /**
     * Emit a `RecognizerEvent` to listeners (and optionally as a composed DOM event).
     */
    emit<S extends keyof RecognizerEventMap | (string & {})>(
        event: S,
        data: RecognizerEventFor<S>,
    ): void {
        if (!this.targetElement || !event) {
            return;
        }
        if (!this.opts.domEvents) {
            if (data.type === event) {
                this.events.emit(event, data);
            } else if (this.events.has(event)) {
                this.events.emit(event, { ...data, type: event });
            }
            return;
        }

        const emitted: RecognizerEvent = data.type === event ? data : { ...data, type: event };
        triggerDomEvent(event, emitted, this.targetElement);
        if (this.targetElement) {
            this.events.emit(event, emitted);
        }
    }

    /**
     * Destroy the manager, restore element styles, and unbind pointer listeners.
     */
    destroy(): void {
        this.styles.destroy();
        this.currentTouchAction = '';

        this.stop(true);
        for (const recognizer of this.recognizerList) {
            recognizer.detachLinks();
            recognizer.setManager(null);
        }
        this.recognizerList.length = 0;
        this.recognizersSnapshot = null;
        this.events.clear();
        this.session = null;
        this.stopped = null;
        this.curRecognizer = null;
        this.pointers?.destroy();
        this.pointers = null;
        this.targetElement = null;
        this.opts.inputTarget = null;
    }
}
