import { TOUCH_ACTION_COMPUTE } from './constants.ts';
import { InlineStyles } from './css.ts';
import type { CssProps } from './css.ts';
import { RecognizerEvent, triggerDomEvent } from './event.ts';
import type {
    RecognizerEventExtra,
    RecognizerEventListener,
    RecognizerEventListenerOptions,
} from './event.ts';
import { PointerTracker } from './pointer.ts';
import type { GesturePhase, PointerFrame, PointerType, RawPointerData } from './pointer.ts';
import { isTerminalState, Recognizer } from './recognizer.ts';
import type { EnableOption, RecognizerRef, RecognizerTuple } from './recognizer.ts';
import type { PanRecognizer } from './recognizers/pan.ts';
import type { PinchEvent, PinchRecognizer } from './recognizers/pinch.ts';
import type { PressRecognizer } from './recognizers/press.ts';
import type { RotateEvent, RotateRecognizer } from './recognizers/rotate.ts';
import type { SwipeRecognizer } from './recognizers/swipe.ts';
import type { TapEvent, TapRecognizer } from './recognizers/tap.ts';
import { GestureSession } from './session.ts';
import { computeTouchAction, normalizeTouchAction, supportsTouchAction } from './touchaction.ts';
import { assignDefined, isEnabled } from './utils.ts';

export interface RecognizerEventMap {
    tap: TapEvent;
    doubletap: TapEvent;

    pinch: PinchEvent;
    pinchstart: PinchEvent;
    pinchmove: PinchEvent;
    pinchend: PinchEvent;
    pinchcancel: PinchEvent;
    pinchin: PinchEvent;
    pinchout: PinchEvent;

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
    panleft: RecognizerEvent;
    panright: RecognizerEvent;
    panup: RecognizerEvent;
    pandown: RecognizerEvent;

    swipe: RecognizerEvent;
    swipeleft: RecognizerEvent;
    swiperight: RecognizerEvent;
    swipeup: RecognizerEvent;
    swipedown: RecognizerEvent;

    press: RecognizerEvent;
    pressup: RecognizerEvent;
}

type SplitEventNames<S extends string> =
    S extends `${infer Head} ${infer Tail}`
        ? (Head extends '' ? never : Head) | SplitEventNames<Tail>
        : S extends '' ? never : S;

type LookupEvent<K extends string> =
    K extends keyof RecognizerEventMap ? RecognizerEventMap[K] : RecognizerEvent;

/**
 * Resolves the event payload type for a single or space-separated event string
 * (e.g. `'pinchstart pinchmove'` -> `PinchEvent`, `'tap doubletap'` -> `TapEvent`).
 */
export type RecognizerEventFor<S extends string> =
    string extends S
        ? RecognizerEvent
        : [SplitEventNames<S>] extends [never]
            ? RecognizerEvent
            : LookupEvent<SplitEventNames<S>>;

/** Map of built-in recognizer event names to their recognizer classes for typed `Manager.get()`. */
export interface BuiltinRecognizerMap {
    pan: PanRecognizer;
    pinch: PinchRecognizer;
    press: PressRecognizer;
    rotate: RotateRecognizer;
    swipe: SwipeRecognizer;
    tap: TapRecognizer;
    doubletap: TapRecognizer;
}

export interface ManagerOptions {
    /** Also dispatch composed DOM `Event`s (`event.gesture = RecognizerEvent`) on the target element. @default false */
    domEvents?: boolean;
    /** CSS `touch-action` value or `'compute'` to derive automatically from enabled recognizers. @default 'compute' */
    touchAction?: string;
    /** Enable or disable the manager (boolean or dynamic callback). @default true */
    enable?: EnableOption<Manager>;
    /** Restrict recognition to specific pointer types (e.g. `['touch', 'pen']`), or `null` for all. @default null */
    pointerTypes?: PointerType[] | null;
    /** Alternate `EventTarget` to listen for `pointerdown` events on (defaults to `element`). @default null */
    inputTarget?: EventTarget | null;
    /** Initial recognizer tuples `[RecognizerClass, options?, recognizeWith?, requireFailure?]`, or `false` for none. */
    recognizers?: RecognizerTuple[] | false;
    /** Inline CSS properties applied while active and restored on `destroy()`, or `false` to disable. */
    cssProps?: CssProps | false;
}

export interface HammerDefaults extends Required<Omit<ManagerOptions, 'recognizers' | 'cssProps'>> {
    cssProps: CssProps;
    preset?: RecognizerTuple[];
}

const DEFAULT_CSS_PROPS: CssProps = {
    /**
     * Disables text selection to improve the dragging gesture. Mainly for desktop browsers.
     */
    userSelect: 'none',

    /**
     * Disables the default callout shown when you touch and hold a touch target on iOS Safari.
     */
    touchCallout: 'none',

    /**
     * Overrides the highlight color shown when the user taps a link or clickable element on mobile WebKit/Blink.
     */
    tapHighlightColor: 'rgba(0,0,0,0)',
};

/**
 * Default settings shared by `Manager` and `Hammer` (preset recognizers are attached by `hammer.ts`
 * so importing `Manager` directly stays tree-shakeable).
 */
export const HAMMER_DEFAULTS: HammerDefaults = {
    domEvents: false,
    touchAction: TOUCH_ACTION_COMPUTE,
    enable: true,
    pointerTypes: null,
    inputTarget: null,
    cssProps: DEFAULT_CSS_PROPS,
};

function splitStr(str: string): string[] {
    const trimmed = str.trim();
    return trimmed ? trimmed.split(/\s+/) : [];
}

/**
 * Manager
 */
export class Manager {
    options: Required<Omit<ManagerOptions, 'recognizers'>> & Pick<ManagerOptions, 'recognizers'>;
    handlers: Map<string, Map<RecognizerEventListener, boolean>>;
    session: GestureSession | null;
    recognizers: Recognizer[];
    /** @internal */
    private _styles: InlineStyles;
    /** @internal */
    private _wasDisabled = false;
    element: EventTarget | null;
    pointers: PointerTracker | null;
    touchAction = '';

    constructor(element: EventTarget, options?: ManagerOptions) {
        const opts: Manager['options'] = {
            domEvents: HAMMER_DEFAULTS.domEvents,
            touchAction: HAMMER_DEFAULTS.touchAction,
            enable: HAMMER_DEFAULTS.enable,
            pointerTypes: HAMMER_DEFAULTS.pointerTypes,
            inputTarget: HAMMER_DEFAULTS.inputTarget,
            cssProps: HAMMER_DEFAULTS.cssProps,
        };
        if (options) {
            assignDefined(opts, options);
        }
        if (opts.cssProps) {
            opts.cssProps = { ...opts.cssProps };
        }
        opts.inputTarget = opts.inputTarget || element;
        this.options = opts;

        this.handlers = new Map();
        this.session = null;
        this.recognizers = [];
        this._styles = new InlineStyles(element);

        this.element = element;
        this.pointers = null;

        if (this.options.cssProps) {
            this._styles.apply(this.options.cssProps);
        }

        const recognizers = this.options.recognizers;
        if (recognizers && recognizers.length) {
            const addedRecognizers: Recognizer[] = [];
            for (const item of recognizers) {
                addedRecognizers.push(this.add(new item[0](item[1])));
            }
            for (let i = 0; i < recognizers.length; i++) {
                const item = recognizers[i];
                const recognizer = addedRecognizers[i];
                if (recognizer.manager === this) {
                    if (item[2]) {
                        recognizer.recognizeWith(...(Array.isArray(item[2]) ? item[2] : [item[2]]));
                    }
                    if (item[3]) {
                        recognizer.requireFailure(...(Array.isArray(item[3]) ? item[3] : [item[3]]));
                    }
                }
            }
        }

        this.updateTouchAction();
        this.pointers = new PointerTracker(
            this.options.inputTarget || element,
            (eventType, raw) => this.handlePointer(eventType, raw),
            this.options.pointerTypes,
        );
    }

    /**
     * Recompute and apply the CSS `touch-action` style for the current options and recognizers.
     */
    updateTouchAction(): void {
        if (!this.element) {
            return;
        }
        const normalized = normalizeTouchAction(this.options.touchAction);
        const action = normalized === TOUCH_ACTION_COMPUTE
            ? computeTouchAction(this.recognizers)
            : normalized;
        this.touchAction = action;
        if (supportsTouchAction(action)) {
            this._styles.apply({ 'touch-action': action });
        } else {
            this._styles.restore('touch-action');
        }
    }

    /**
     * Set manager options.
     */
    set(options?: Omit<ManagerOptions, 'recognizers'>): this {
        if (!this.element || !options) {
            return this;
        }
        const cssPropsChanged = options.cssProps !== undefined;
        if (cssPropsChanged) {
            this._styles.restore();
        }
        assignDefined(this.options, options);

        // Options that need a little more setup
        if (cssPropsChanged && this.options.cssProps) {
            this.options.cssProps = { ...this.options.cssProps };
            this._styles.apply(this.options.cssProps);
        }
        if (cssPropsChanged || options.touchAction !== undefined) {
            this.updateTouchAction();
        }
        if (options.inputTarget !== undefined && this.pointers) {
            this.options.inputTarget = options.inputTarget || this.element;
            this.stop(true);
            this.pointers.setTarget(this.options.inputTarget);
        }
        if (options.pointerTypes !== undefined && this.pointers) {
            this.pointers.pointerTypes = this.options.pointerTypes;
            this.stop(true);
            this.pointers.reset();
        }
        if (options.enable !== undefined) {
            if (!isEnabled(this.options.enable, this)) {
                this._wasDisabled = true;
                this.stop(true);
                this.pointers?.reset();
            } else {
                this._wasDisabled = false;
            }
        }
        return this;
    }

    /**
     * Stop recognizing for this session.
     * This session will be discarded when a new `[input]start` event is fired.
     * When forced, the recognizer cycle is stopped immediately.
     */
    stop(force?: boolean): void {
        if (this.session) {
            if (force || this.session.stopped !== 'forced') {
                this.session.stopped = force ? 'forced' : 'stop';
            }
            if (force) {
                this.session.curRecognizer = null;
                this.session.prevFrame = null;
            }
        }
        if (force) {
            for (const recognizer of this.recognizers) {
                recognizer.reset();
                recognizer.state = 'possible';
            }
        }
    }

    /**
     * Process a normalized pointer update from `PointerTracker`, start a new `GestureSession`
     * on the first pointer, build the `PointerFrame`, and run recognition.
     */
    handlePointer(phase: GesturePhase, rawInput: RawPointerData): void {
        if (!this.element) {
            return;
        }
        if (!isEnabled(this.options.enable, this)) {
            if (!this._wasDisabled) {
                this._wasDisabled = true;
                this.stop(true);
            }
            this.pointers?.reset();
            return;
        }
        this._wasDisabled = false;
        const allChanged = rawInput.pointers.length === rawInput.changedPointers.length;
        const isFirst = phase === 'start' && allChanged;
        const isFinal = (phase === 'end' || phase === 'cancel') && allChanged;

        if (isFirst || !this.session) {
            if (isFirst) {
                const stopped = Boolean(this.session?.stopped);
                for (const recognizer of this.recognizers) {
                    if (stopped || recognizer.state === 'began' || recognizer.state === 'changed') {
                        recognizer.reset();
                    }
                    recognizer.state = 'possible';
                    for (const req of recognizer.requireFail) {
                        if (
                            req.manager && req.manager !== this &&
                            !req.manager.session?.prevFrame &&
                            req.state !== 'possible' && req.state !== 'failed'
                        ) {
                            req.state = 'possible';
                        }
                    }
                }
            }
            this.session = new GestureSession();
        }

        const session = this.session;
        const frame = session.createFrame(phase, rawInput, this.element);

        try {
            this.recognize(frame);
        } finally {
            if (this.element && this.session === session) {
                session.prevFrame =
                    (isFinal || session.stopped === 'forced') ? null : frame;
            }
        }
    }

    /**
     * Run the recognizers for the current pointer frame.
     */
    recognize(inputData: PointerFrame): void {
        if (!this.element) {
            return;
        }
        const session = (this.session ||= new GestureSession());
        if (session.stopped) {
            return;
        }

        // Holds the recognizer that is currently active or recognized in this frame
        let curRecognizer = session.curRecognizer ?? null;

        // Reset when the last recognizer is completed, cancelled, or failed
        if (!curRecognizer || isTerminalState(curRecognizer.state)) {
            curRecognizer = session.curRecognizer = null;
        }

        for (const recognizer of this.recognizers.slice()) {
            if (session.stopped === 'forced') {
                break;
            }
            if (recognizer.manager !== this) {
                continue;
            }
            // Allow recognition if:
            // 1. No active recognizer yet, or this is the active recognizer
            // 2. This recognizer is allowed to run simultaneously with curRecognizer
            if (
                !curRecognizer || recognizer === curRecognizer ||
                recognizer.canRecognizeWith(curRecognizer)
            ) {
                recognizer.recognize(inputData);
                curRecognizer = session.curRecognizer ?? null;
                if (curRecognizer === recognizer && (recognizer.state === 'cancelled' || recognizer.state === 'failed')) {
                    curRecognizer = session.curRecognizer = null;
                } else if (
                    !curRecognizer && recognizer.manager === this &&
                    (recognizer.state === 'began' || recognizer.state === 'changed' ||
                        recognizer.state === 'ended' || recognizer.state === 'recognized')
                ) {
                    curRecognizer = session.curRecognizer = recognizer;
                }
            } else {
                recognizer.reset();
                recognizer.state = 'possible';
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
        if (recognizer instanceof Recognizer) {
            return this.recognizers.includes(recognizer) ? recognizer : null;
        }

        for (const item of this.recognizers) {
            if (item.options.event === recognizer) {
                return item;
            }
        }
        return null;
    }

    /**
     * Add one or more recognizers to the manager.
     * Existing recognizers with the same event name are replaced.
     * Returns the added recognizer when called with a single argument, or `this` for multiple.
     */
    add<T extends Recognizer>(recognizer: T): T;
    add(first: Recognizer, second: Recognizer, ...rest: Recognizer[]): this;
    add(...recognizers: Recognizer[]): Recognizer | this;
    add(...recognizers: Recognizer[]): Recognizer | this {
        if (!this.element || !recognizers.length) {
            return recognizers.length === 1 ? recognizers[0] : this;
        }

        let added = false;
        for (const recognizer of recognizers) {
            if (!recognizer) {
                continue;
            }
            // Re-adding an already attached recognizer is a no-op (preserves links)
            const existing = recognizer.options.event ? this.get(recognizer.options.event) : null;
            if (existing === recognizer) {
                continue;
            }
            if (existing) {
                this.remove(existing);
            }

            // Detach cleanly if moving from another manager
            if (recognizer.manager && recognizer.manager !== this) {
                recognizer.manager.remove(recognizer);
            }

            this.recognizers.push(recognizer);
            recognizer.manager = this;
            added = true;
        }

        if (added) {
            this.updateTouchAction();
        }
        return recognizers.length === 1 ? recognizers[0] : this;
    }

    /**
     * Remove one or more recognizers by name or instance.
     */
    remove(...recognizers: RecognizerRef[]): this {
        let removed = false;
        for (const ref of recognizers) {
            const target = this.get(ref);
            if (target) {
                const index = this.recognizers.indexOf(target);
                if (index !== -1) {
                    this.recognizers.splice(index, 1);
                    this.releaseRecognizer(target);
                    target.detachLinks();
                    target.reset();
                    target.state = 'possible';
                    target.manager = null;
                    removed = true;
                }
            }
        }
        if (removed) {
            this.updateTouchAction();
        }
        return this;
    }

    /**
     * Claim `session.curRecognizer` if no active non-terminal recognizer holds it.
     * @internal
     */
    claimRecognizer(recognizer: Recognizer): void {
        const { session } = this;
        if (!session) {
            return;
        }
        const cur = session.curRecognizer;
        if (!cur || isTerminalState(cur.state)) {
            session.curRecognizer = recognizer;
        }
    }

    /**
     * Release `session.curRecognizer` if currently held by `recognizer`.
     * @internal
     */
    releaseRecognizer(recognizer: Recognizer): void {
        if (this.session?.curRecognizer === recognizer) {
            this.session.curRecognizer = null;
        }
    }

    /**
     * Complete a delayed async recognition (`Tap`, `Press`) if the manager and recognizer are still active.
     * @internal
     */
    completeAsync(recognizer: Recognizer, input: PointerFrame | null): void {
        const session = this.session;
        const cur = session?.curRecognizer ?? null;
        const active = Boolean(
            this.element &&
            !session?.stopped &&
            isEnabled(this.options.enable, this) &&
            isEnabled(recognizer.options.enable, recognizer, input) &&
            (!cur || cur === recognizer || isTerminalState(cur.state) || recognizer.canRecognizeWith(cur)),
        );
        if (!active) {
            recognizer.reset();
            recognizer.state = 'failed';
            this.releaseRecognizer(recognizer);
            return;
        }
        recognizer.state = 'recognized';
        recognizer.tryEmit();
    }

    /**
     * Emit a sequence of related events for a recognizer, halting if a listener stops, detaches, or fails it.
     * @internal
     */
    emitSequence(
        recognizer: Recognizer,
        events: readonly (string | undefined)[],
        input: PointerFrame,
        extra?: RecognizerEventExtra,
    ): void {
        let emittedAny = false;
        for (const event of events) {
            if (!event) {
                continue;
            }
            if (
                this.session?.stopped === 'forced' ||
                (emittedAny && (
                    recognizer.manager !== this ||
                    recognizer.state === 'failed' || recognizer.state === 'possible'
                ))
            ) {
                return;
            }
            this.emit(event, input, extra);
            emittedAny = true;
        }
    }

    /**
     * Bind one or more space-separated gesture events.
     * Supports `{ once: true }` to automatically unbind after the first firing.
     */
    on<K extends keyof RecognizerEventMap>(
        events: K,
        handler: RecognizerEventListener<RecognizerEventMap[K]>,
        options?: RecognizerEventListenerOptions,
    ): this;
    on<S extends string>(
        events: S,
        handler: RecognizerEventListener<RecognizerEventFor<S>>,
        options?: RecognizerEventListenerOptions,
    ): this;
    on<TEvent extends RecognizerEvent = RecognizerEvent>(
        events: string,
        handler: RecognizerEventListener<TEvent>,
        options?: RecognizerEventListenerOptions,
    ): this;
    on(events: string, handler: RecognizerEventListener<any>, options?: RecognizerEventListenerOptions): this {
        if (!this.element || !events || !handler) {
            return this;
        }

        const once = Boolean(options?.once);
        const { handlers } = this;

        for (const event of splitStr(events)) {
            let bucket = handlers.get(event);
            if (!bucket) {
                bucket = new Map();
                handlers.set(event, bucket);
            }
            bucket.set(handler, once);
        }
        return this;
    }

    /**
     * Unbind one or more space-separated gesture events.
     * Omit `handler` to remove all listeners for the given events.
     */
    off<K extends keyof RecognizerEventMap>(events: K, handler?: RecognizerEventListener<RecognizerEventMap[K]>): this;
    off<S extends string>(events: S, handler?: RecognizerEventListener<RecognizerEventFor<S>>): this;
    off<TEvent extends RecognizerEvent = RecognizerEvent>(events: string, handler?: RecognizerEventListener<TEvent>): this;
    off(events: string, handler?: RecognizerEventListener<any>): this {
        if (!events) {
            return this;
        }

        const { handlers } = this;
        for (const event of splitStr(events)) {
            if (!handler) {
                handlers.delete(event);
            } else {
                const bucket = handlers.get(event);
                if (bucket?.delete(handler) && !bucket.size) {
                    handlers.delete(event);
                }
            }
        }
        return this;
    }

    /**
     * Emit an event to listeners (and optionally as a composed DOM event).
     * Always delivers a clean, immutable-per-emit `RecognizerEvent` snapshot.
     */
    emit(event: string, data: PointerFrame | RecognizerEvent, extra?: RecognizerEventExtra): void {
        if (!this.element) {
            return;
        }
        const { domEvents } = this.options;
        let bucket = this.handlers.get(event);
        if (!domEvents && !bucket?.size) {
            return;
        }

        const emitted = new RecognizerEvent(event, data, extra);

        // Optionally dispatch a composed DOM Event
        if (domEvents) {
            triggerDomEvent(event, emitted, this.element);
            if (!this.element) {
                return;
            }
            bucket = this.handlers.get(event);
        }

        if (!bucket?.size) {
            return;
        }
        if (bucket.size === 1) {
            const [handler, once] = bucket.entries().next().value!;
            if (once) {
                this.off(event, handler);
            }
            handler(emitted);
            return;
        }
        for (const [handler, once] of Array.from(bucket)) {
            if (!this.element) {
                break;
            }
            if (once) {
                this.off(event, handler);
            }
            handler(emitted);
        }
    }

    /**
     * Destroy the manager, restore element styles, and unbind pointer listeners.
     */
    destroy(): void {
        this._styles.destroy();
        this.touchAction = '';

        this.stop(true);
        for (const recognizer of this.recognizers) {
            recognizer.detachLinks();
            recognizer.manager = null;
        }
        this.recognizers.length = 0;
        this.handlers.clear();
        this.session = null;
        this.pointers?.destroy();
        this.pointers = null;
        this.element = null;
        this.options.inputTarget = null;
    }
}
