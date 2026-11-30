import {
    INPUT_CANCEL,
    INPUT_END,
    INPUT_START,
    STATE_BEGAN,
    STATE_CANCELLED,
    STATE_CHANGED,
    STATE_ENDED,
    STATE_FAILED,
    STATE_POSSIBLE,
    STATE_RECOGNIZED,
    TOUCH_ACTION_COMPUTE,
} from './constants.ts';
import { InlineStyles } from './css.ts';
import type { CssProps } from './css.ts';
import { RecognizerEvent, triggerDomEvent } from './event.ts';
import type {
    RecognizerEventExtra,
    RecognizerEventListener,
    RecognizerEventListenerOptions,
} from './event.ts';
import { PointerTracker } from './pointer.ts';
import type { PointerFrame, PointerType, RawPointerData } from './pointer.ts';
import { Recognizer } from './recognizer.ts';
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
    handlers: Map<string, RecognizerEventListener[]>;
    session: GestureSession | null;
    recognizers: Recognizer[];
    /** @internal */
    private _onceHandlers: Map<string, Set<RecognizerEventListener>>;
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
        this._onceHandlers = new Map();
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
    set(options?: ManagerOptions): this {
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
                recognizer.state = STATE_POSSIBLE;
            }
        }
    }

    /**
     * Process a normalized pointer update from `PointerTracker`, start a new `GestureSession`
     * on the first pointer, build the `PointerFrame`, and run recognition.
     */
    handlePointer(eventType: number, rawInput: RawPointerData): void {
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
        const isFirst = Boolean(eventType & INPUT_START && allChanged);
        const isFinal = Boolean(eventType & (INPUT_END | INPUT_CANCEL) && allChanged);

        if (isFirst || !this.session) {
            if (isFirst) {
                const stopped = Boolean(this.session?.stopped);
                for (const recognizer of this.recognizers) {
                    if (stopped || (recognizer.state & (STATE_BEGAN | STATE_CHANGED))) {
                        recognizer.reset(!stopped);
                    }
                    recognizer.state = STATE_POSSIBLE;
                    for (const req of recognizer.requireFail) {
                        if (
                            req.manager && req.manager !== this &&
                            !req.manager.session?.prevFrame &&
                            (req.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_BEGAN | STATE_CHANGED))
                        ) {
                            req.state = STATE_POSSIBLE;
                        }
                    }
                }
            }
            this.session = new GestureSession();
        }

        const session = this.session;
        const frame = session.createFrame(eventType, rawInput, this.element);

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

        const { recognizers } = this;

        // Holds the recognizer that is currently recognized (BEGAN, CHANGED, ENDED or RECOGNIZED)
        let curRecognizer = session.curRecognizer ?? null;

        // Reset when the last recognizer is recognized, cancelled, or failed, or in a new session
        if (!curRecognizer || (curRecognizer.state & (STATE_RECOGNIZED | STATE_CANCELLED | STATE_FAILED))) {
            curRecognizer = session.curRecognizer = null;
        }

        let i = 0;
        while (i < recognizers.length) {
            if (session.stopped === 'forced') {
                break;
            }
            const recognizer = recognizers[i];
            // Allow recognition if:
            // 1. No active recognizer yet, or this is the active recognizer
            // 2. This recognizer is allowed to run simultaneously with curRecognizer
            if (
                !curRecognizer || recognizer === curRecognizer ||
                recognizer.canRecognizeWith(curRecognizer)
            ) {
                recognizer.recognize(inputData);
                curRecognizer = session.curRecognizer ?? null;
                if (curRecognizer === recognizer && (recognizer.state & (STATE_CANCELLED | STATE_FAILED))) {
                    curRecognizer = session.curRecognizer = null;
                } else if (
                    !curRecognizer && recognizer.manager === this &&
                    (recognizer.state & (STATE_BEGAN | STATE_CHANGED | STATE_ENDED)) &&
                    !(recognizer.state & STATE_CANCELLED)
                ) {
                    curRecognizer = session.curRecognizer = recognizer;
                }
            } else {
                recognizer.reset();
                recognizer.state = STATE_POSSIBLE;
            }
            if (recognizers[i] === recognizer) {
                i++;
            }
        }
    }

    /**
     * Get a recognizer by its event name or return the passed recognizer instance.
     */
    get<T extends Recognizer>(recognizer: T): T;
    get<K extends keyof BuiltinRecognizerMap>(recognizer: K): BuiltinRecognizerMap[K] | null;
    get(recognizer: RecognizerRef): Recognizer | null;
    get(recognizer: RecognizerRef): Recognizer | null {
        if (recognizer instanceof Recognizer) {
            return recognizer;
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
                    if (this.session?.curRecognizer === target) {
                        this.session.curRecognizer = null;
                    }
                    detachRecognizerLinks(target);
                    target.reset();
                    target.state = STATE_POSSIBLE;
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
            let list = handlers.get(event);
            if (!list) {
                list = [];
                handlers.set(event, list);
            }
            if (!list.includes(handler)) {
                list.push(handler);
                if (once) {
                    let onceSet = this._onceHandlers.get(event);
                    if (!onceSet) {
                        onceSet = new Set();
                        this._onceHandlers.set(event, onceSet);
                    }
                    onceSet.add(handler);
                }
            }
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
                this._onceHandlers.delete(event);
            } else {
                const list = handlers.get(event);
                if (list) {
                    const index = list.indexOf(handler);
                    if (index > -1) {
                        list.splice(index, 1);
                        if (!list.length) {
                            handlers.delete(event);
                        }
                        const onceSet = this._onceHandlers.get(event);
                        if (onceSet) {
                            onceSet.delete(handler);
                            if (!onceSet.size) {
                                this._onceHandlers.delete(event);
                            }
                        }
                    }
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
        let handlers = this.handlers.get(event);
        if (!domEvents && !handlers?.length) {
            return;
        }

        const emitted = new RecognizerEvent(event, data, extra);

        // Optionally dispatch a composed DOM Event
        if (domEvents) {
            triggerDomEvent(event, emitted, this.element);
            if (!this.element) {
                return;
            }
            handlers = this.handlers.get(event);
            if (!handlers?.length) {
                return;
            }
        }

        if (!handlers?.length) {
            return;
        }
        const onceSet = this._onceHandlers.size ? this._onceHandlers.get(event) : undefined;
        if (handlers.length === 1) {
            const handler = handlers[0];
            if (onceSet?.has(handler)) {
                this.off(event, handler);
            }
            handler(emitted);
            return;
        }
        for (const handler of handlers.slice()) {
            if (!this.element) {
                break;
            }
            if (onceSet?.has(handler)) {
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
            detachRecognizerLinks(recognizer);
            recognizer.manager = null;
        }
        this.recognizers.length = 0;
        this._onceHandlers.clear();
        this.handlers.clear();
        this.session = null;
        this.pointers?.destroy();
        this.pointers = null;
        this.element = null;
        this.options.inputTarget = null;
    }

    /**
     * Explicit Resource Management (`using mc = new Hammer(el)`) alias for `destroy()`.
     */
    declare [Symbol.dispose]: () => void;

    /** @internal */
    static {
        if (typeof Symbol === 'function' && typeof Symbol.dispose === 'symbol') {
            Object.defineProperty(Manager.prototype, Symbol.dispose, {
                value(this: Manager) {
                    this.destroy();
                },
                writable: true,
                configurable: true,
            });
        }
    }
}

/**
 * Detach all incoming and outgoing requireFailure / recognizeWith links (including cross-manager links).
 */
function detachRecognizerLinks(recognizer: Recognizer): void {
    for (const dependent of recognizer._requiredBy) {
        dependent.dropRequireFailure(recognizer);
    }
    for (const required of recognizer.requireFail.slice()) {
        recognizer.dropRequireFailure(required);
    }
    for (const sim of Object.values(recognizer.simultaneous)) {
        sim.dropRecognizeWith(recognizer);
    }
    recognizer.simultaneous = {};
}
