import {
    FORCED_STOP,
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
    STOP,
} from './constants.ts';
import { HAMMER_DEFAULTS } from './defaults.ts';
import { getWindowForElement } from './dom.ts';
import { Input, inputHandler } from './input.ts';
import { Recognizer, directionToName } from './recognizer.ts';
import { TouchAction } from './touchaction.ts';
import type {
    BuiltinRecognizerMap,
    CssProps,
    EnableOption,
    GestureDomEvent,
    HammerEvent,
    HammerEventExtra,
    HammerEventFor,
    HammerEventMap,
    HammerInput,
    HammerListener,
    HammerListenerOptions,
    HammerSession,
    InputPhase,
    ManagerOptions,
    PointerType,
    RecognizerRef,
    RecognizerTuple,
} from './types.ts';
import { boolOrFn, filterUndefined } from './utils.ts';

const VENDOR_PREFIXES = ['', 'webkit'] as const;

export interface ResolvedManagerOptions {
    domEvents: boolean;
    touchAction: string;
    enable: EnableOption<Manager>;
    pointerTypes: PointerType[] | null;
    inputTarget: EventTarget | null;
    recognizers?: RecognizerTuple[] | false;
    cssProps: CssProps | false;
}

const DOM_EVENT_INIT: EventInit = {
    bubbles: true,
    cancelable: true,
    composed: true,
};

function isCssPropsObject(value: unknown): value is CssProps {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function splitStr(str: string): string[] {
    const trimmed = str.trim();
    return trimmed ? trimmed.split(/\s+/) : [];
}

function prefixed(obj: object, property: string): string | undefined {
    if (!property) {
        return undefined;
    }
    const camelProp = property[0].toUpperCase() + property.slice(1);
    for (const prefix of VENDOR_PREFIXES) {
        const prop = prefix ? prefix + camelProp : property;
        if (prop in obj) {
            return prop;
        }
    }
    return undefined;
}

/**
 * Manager
 */
export class Manager {
    options: ResolvedManagerOptions;
    handlers: Map<string, HammerListener[]>;
    session: HammerSession;
    recognizers: Recognizer[];
    /** @internal */
    private _onceHandlers: Map<string, Set<HammerListener>>;
    /** @internal */
    oldCssProps: CssProps;
    element: EventTarget | null;
    input: Input | null;
    touchAction!: TouchAction;

    constructor(element: EventTarget, options?: ManagerOptions) {
        const opts: ResolvedManagerOptions = {
            domEvents: HAMMER_DEFAULTS.domEvents,
            touchAction: HAMMER_DEFAULTS.touchAction,
            enable: HAMMER_DEFAULTS.enable,
            pointerTypes: HAMMER_DEFAULTS.pointerTypes,
            inputTarget: HAMMER_DEFAULTS.inputTarget,
            cssProps: HAMMER_DEFAULTS.cssProps,
        };
        if (options && typeof options === 'object') {
            Object.assign(opts, filterUndefined(options));
        }
        if (isCssPropsObject(opts.cssProps)) {
            opts.cssProps = { ...opts.cssProps };
        }
        opts.inputTarget = opts.inputTarget || element;
        this.options = opts;

        this.handlers = new Map();
        this.session = {};
        this.recognizers = [];
        this._onceHandlers = new Map();
        this.oldCssProps = {};

        this.element = element;
        this.input = null;

        toggleCssProps(this, true);

        const recognizers = this.options.recognizers;
        if (Array.isArray(recognizers) && recognizers.length) {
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

        this.touchAction = new TouchAction(this, this.options.touchAction);
        this.input = new Input(this, inputHandler);
    }

    /**
     * Set manager options.
     */
    set(options?: ManagerOptions): this {
        if (!this.element || !options || typeof options !== 'object') {
            return this;
        }
        if (options.cssProps !== undefined) {
            toggleCssProps(this, false);
        }
        Object.assign(this.options, filterUndefined(options));

        // Options that need a little more setup
        if (options.cssProps !== undefined && isCssPropsObject(this.options.cssProps)) {
            this.options.cssProps = { ...this.options.cssProps };
            toggleCssProps(this, true);
        }
        if (options.touchAction !== undefined) {
            this.touchAction.update();
        }
        if (options.inputTarget !== undefined && this.input) {
            this.options.inputTarget = options.inputTarget || this.element;
            this.stop(true);
            // Clean up existing event listeners and reinitialize
            this.input.destroy();
            this.input.target = this.options.inputTarget;
            this.input.init();
        }
        if (
            (options.enable !== undefined && !boolOrFn(this.options.enable, [this])) ||
            options.pointerTypes !== undefined
        ) {
            this.stop(true);
            this.input?.reset();
        }
        return this;
    }

    /**
     * Stop recognizing for this session.
     * This session will be discarded when a new `[input]start` event is fired.
     * When forced, the recognizer cycle is stopped immediately.
     */
    stop(force?: boolean): void {
        if (force || this.session.stopped !== FORCED_STOP) {
            this.session.stopped = force ? FORCED_STOP : STOP;
        }
        if (force) {
            this.session.curRecognizer = null;
            this.session.prevInput = null;
            for (const recognizer of this.recognizers) {
                recognizer.reset();
                recognizer.state = STATE_POSSIBLE;
            }
        }
    }

    /**
     * Run the recognizers for the current input frame.
     */
    recognize(inputData: HammerInput): void {
        const { session } = this;
        if (session.stopped || !this.element) {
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
            if (session.stopped === FORCED_STOP) {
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

        if (added && this.touchAction) {
            this.touchAction.update();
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
                    if (this.session.curRecognizer === target) {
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
        if (removed && this.touchAction) {
            this.touchAction.update();
        }
        return this;
    }

    /**
     * Bind one or more space-separated gesture events.
     * Supports `{ once: true }` to automatically unbind after the first firing.
     */
    on<K extends keyof HammerEventMap>(
        events: K,
        handler: HammerListener<HammerEventMap[K]>,
        options?: HammerListenerOptions,
    ): this;
    on<S extends string>(
        events: S,
        handler: HammerListener<HammerEventFor<S>>,
        options?: HammerListenerOptions,
    ): this;
    on<TEvent extends HammerEvent = HammerEvent>(
        events: string,
        handler: HammerListener<TEvent>,
        options?: HammerListenerOptions,
    ): this;
    on(events: string, handler: HammerListener<any>, options?: HammerListenerOptions): this {
        if (!this.element || typeof events !== 'string' || typeof handler !== 'function') {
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
    off<K extends keyof HammerEventMap>(events: K, handler?: HammerListener<HammerEventMap[K]>): this;
    off<S extends string>(events: S, handler?: HammerListener<HammerEventFor<S>>): this;
    off<TEvent extends HammerEvent = HammerEvent>(events: string, handler?: HammerListener<TEvent>): this;
    off(events: string, handler?: HammerListener<any>): this {
        if (typeof events !== 'string') {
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
     * Always delivers a clean, immutable-per-emit `HammerEvent` snapshot.
     */
    emit(event: string, data: HammerInput | HammerEvent, extra?: HammerEventExtra): void {
        if (!this.element) {
            return;
        }
        const { domEvents } = this.options;
        let handlers = this.handlers.get(event);
        if (!domEvents && !handlers?.length) {
            return;
        }

        const emitted = buildEmittedEvent(event, data, extra);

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
     * Destroy the manager, restore element styles, and unbind input listeners.
     */
    destroy(): void {
        this.touchAction?.destroy();
        toggleCssProps(this, false);

        this.stop(true);
        for (const recognizer of this.recognizers) {
            detachRecognizerLinks(recognizer);
            recognizer.manager = null;
        }
        this.recognizers.length = 0;
        this._onceHandlers.clear();
        this.handlers.clear();
        this.session = {};
        this.input?.destroy();
        this.input = null;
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

/**
 * Add or restore CSS properties defined in `manager.options.cssProps`.
 */
function toggleCssProps(manager: Manager, add: boolean): void {
    const element = manager.element as (EventTarget & { style?: CSSStyleDeclaration }) | null;
    if (!element?.style) {
        return;
    }
    const style = element.style as unknown as Record<string, unknown>;
    const { oldCssProps } = manager;

    if (add) {
        const { cssProps } = manager.options;
        if (!isCssPropsObject(cssProps)) {
            return;
        }
        for (const [key, value] of Object.entries(cssProps)) {
            if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
                continue;
            }
            const prop = prefixed(style, key);
            if (prop && !/^\d+$/.test(prop) && typeof style[prop] === 'string') {
                if (!Object.hasOwn(oldCssProps, prop)) {
                    oldCssProps[prop] = style[prop] as string;
                }
                style[prop] = value;
            }
        }
    } else {
        for (const [prop, value] of Object.entries(oldCssProps)) {
            if (!/^\d+$/.test(prop) && typeof style[prop] === 'string') {
                style[prop] = value || '';
            }
        }
        manager.oldCssProps = {};
    }
}

function inputPhaseStr(eventType: number): InputPhase {
    if (eventType & INPUT_CANCEL) {
        return 'cancel';
    }
    if (eventType & INPUT_END) {
        return 'end';
    }
    if (eventType & INPUT_START) {
        return 'start';
    }
    return 'move';
}

function buildEmittedEvent(
    type: string,
    data: HammerInput | HammerEvent,
    extra?: HammerEventExtra,
): HammerEvent {
    const { srcEvent } = data;
    let preventDefault = data.preventDefault;
    if (!preventDefault) {
        preventDefault = () => {
            srcEvent?.preventDefault?.();
        };
        if ('eventType' in data) {
            data.preventDefault = preventDefault;
        }
    }

    if ('eventType' in data) {
        const event: Record<string, unknown> = {
            type,
            target: data.target,
            srcEvent,
            preventDefault,
            phase: inputPhaseStr(data.eventType),
            timeStamp: data.timeStamp,
            deltaTime: data.deltaTime,
            pointerType: data.pointerType,
            pointers: data.pointers,
            center: data.center,
            deltaX: data.deltaX,
            deltaY: data.deltaY,
            distance: data.distance,
            angle: data.angle,
            velocityX: data.velocityX,
            velocityY: data.velocityY,
            speed: data.speed,
            direction: directionToName(data.direction),
            offsetDirection: directionToName(data.offsetDirection),
        };
        if (extra) {
            Object.assign(event, extra);
            event.type = type;
        }
        return event as unknown as HammerEvent;
    }

    return {
        ...data,
        ...extra,
        type,
        preventDefault,
    };
}

/**
 * Dispatch a composed DOM `Event` with `event.gesture = data`.
 */
function triggerDomEvent(event: string, data: HammerEvent, fallbackTarget: EventTarget): void {
    const target = (data.target || fallbackTarget) as EventTarget | null;
    if (!target?.dispatchEvent) {
        return;
    }
    const win = getWindowForElement(target) as Window & { Event?: typeof Event };
    const EventCtor = typeof win?.Event === 'function' ? win.Event : (typeof Event === 'function' ? Event : null);
    if (!EventCtor) {
        return;
    }
    const gestureEvent = new EventCtor(event, DOM_EVENT_INIT) as GestureDomEvent;
    gestureEvent.gesture = data;
    target.dispatchEvent(gestureEvent);
}
