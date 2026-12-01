import { InlineStyles } from './inline_styles.ts';
import type { CssProps } from './inline_styles.ts';
import { createRecognizerEvent, triggerDomEvent } from './recognizer_event.ts';
import type {
    RecognizerEvent,
    RecognizerEventExtra,
    RecognizerEventListener,
    RecognizerEventListenerOptions,
} from './recognizer_event.ts';
import { PointerTracker } from './pointer_tracker.ts';
import type { GesturePhase, PointerType, PointerSnapshot } from './pointer_tracker.ts';
import { isTerminalState, Recognizer } from './recognizer.ts';
import type { RecognizerRef } from './recognizer.ts';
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
    pointerTypes?: PointerType[] | null;
    /** Alternate `EventTarget` to listen for `pointerdown` events on (defaults to `element`). @default null */
    inputTarget?: EventTarget | null;
    /** Initial recognizer instances to attach to this manager. */
    recognizers?: Recognizer[];
    /** Inline CSS properties applied while active and restored on `destroy()`, or `false` to disable. */
    cssProps?: CssProps | false;
}

const DEFAULT_CSS_PROPS: CssProps = {
    userSelect: 'none',
    touchCallout: 'none',
    tapHighlightColor: 'rgba(0,0,0,0)',
};

function splitStr(str: string): string[] {
    const trimmed = str.trim();
    return trimmed ? trimmed.split(/\s+/) : [];
}

/**
 * Manager
 */
export class Manager {
    options: Required<Omit<ManagerOptions, 'recognizers'>>;
    private readonly _handlers = new Map<string, Map<RecognizerEventListener, boolean>>();
    _session: GestureSession | null = null;
    _stopped: 'stop' | 'forced' | null = null;
    _curRecognizer: Recognizer | null = null;
    recognizers: Recognizer[] = [];
    private _recognizersSnapshot: readonly Recognizer[] | null = null;
    private _styles: InlineStyles;
    private _wasDisabled = false;
    private _touchAction = '';
    element: EventTarget | null;
    _pointers: PointerTracker | null = null;

    /** Computed CSS `touch-action` value currently applied by this manager. */
    get touchAction(): string {
        return this._touchAction;
    }

    constructor(element: EventTarget, options?: ManagerOptions) {
        const opts: Manager['options'] = {
            domEvents: false,
            touchAction: 'compute',
            enable: true,
            pointerTypes: null,
            inputTarget: null,
            cssProps: { ...DEFAULT_CSS_PROPS },
        };
        const { recognizers, ...restOptions } = options ?? {};
        assignDefined(opts, restOptions);
        this.options = opts;

        this._styles = new InlineStyles(element);
        this.element = element;

        if (this.options.cssProps) {
            this._styles.apply(this.options.cssProps);
        }

        if (recognizers?.length) {
            this.add(...recognizers);
        } else {
            this._updateTouchAction();
        }
        this._pointers = new PointerTracker(
            opts.inputTarget || element,
            (phase, snapshot) => this._handlePointer(phase, snapshot),
            this.options.pointerTypes,
        );
    }

    /**
     * Recompute and apply the CSS `touch-action` style for the current options and recognizers.
     */
    _updateTouchAction(): void {
        if (!this.element) {
            return;
        }
        if (!isEnabled(this.options.enable, this)) {
            this._touchAction = '';
            this._styles.restore('touch-action');
            return;
        }
        const opt = this.options.touchAction;
        const action = opt === 'compute' ? computeTouchAction(this.recognizers) : opt;
        this._touchAction = action;
        if (CSS.supports('touch-action', action)) {
            this._styles.set('touch-action', action);
        } else {
            this._styles.restore('touch-action');
        }
    }

    /**
     * Set manager options.
     */
    set(options: Omit<ManagerOptions, 'recognizers'>): this {
        if (!this.element) {
            return this;
        }
        const cssPropsChanged = options.cssProps !== undefined;
        if (cssPropsChanged) {
            this._styles.restore();
        }
        assignDefined(this.options, options);

        if (cssPropsChanged && this.options.cssProps) {
            this._styles.apply(this.options.cssProps);
        }
        if (options.enable !== undefined) {
            if (!isEnabled(this.options.enable, this)) {
                this._wasDisabled = true;
                this.stop(true);
                this._pointers?.reset();
            } else {
                this._wasDisabled = false;
            }
        }
        if (cssPropsChanged || options.touchAction !== undefined || options.enable !== undefined) {
            this._updateTouchAction();
        }
        if (options.inputTarget !== undefined && this._pointers) {
            this.stop(true);
            this._pointers.setTarget(this.options.inputTarget || this.element);
        }
        if (options.pointerTypes !== undefined && this._pointers) {
            this._pointers.pointerTypes = this.options.pointerTypes;
            this.stop(true);
            this._pointers.reset();
        }
        return this;
    }

    /**
     * Stop recognizing for this session.
     * This session will be discarded when a new gesture starts.
     * When forced, the recognizer cycle is stopped immediately.
     */
    stop(force?: boolean): this {
        if (this._session) {
            if (force || this._stopped !== 'forced') {
                this._stopped = force ? 'forced' : 'stop';
            }
            if (force) {
                this._curRecognizer = null;
                this._session.prevFrame = null;
            }
        }
        if (force) {
            for (const recognizer of this.recognizers) {
                recognizer.reset();
                recognizer.state = 'possible';
            }
        }
        return this;
    }

    /**
     * Process a normalized pointer update from `PointerTracker`, start a new `GestureSession`
     * on the first pointer, build the `GestureFrame`, and run recognition.
     */
    _handlePointer(phase: GesturePhase, snapshot: PointerSnapshot): void {
        if (!this.element) {
            return;
        }
        if (!isEnabled(this.options.enable, this)) {
            if (!this._wasDisabled) {
                this._wasDisabled = true;
                this.stop(true);
            }
            this._pointers?.reset();
            return;
        }
        this._wasDisabled = false;
        const isFirst = phase === 'start' && snapshot.pointers.length === snapshot.changedPointers.length;

        if (isFirst || !this._session) {
            if (isFirst) {
                const stopped = Boolean(this._stopped);
                for (const recognizer of this.recognizers) {
                    if (stopped || recognizer.state === 'began' || recognizer.state === 'changed') {
                        recognizer.reset();
                    }
                    recognizer.state = 'possible';
                    for (const req of recognizer._requireFail) {
                        if (
                            req.manager && req.manager !== this &&
                            !req.manager._session?.prevFrame &&
                            req.state !== 'failed' &&
                            (isTerminalState(req.state) || Boolean(req.manager._stopped))
                        ) {
                            req.state = 'possible';
                        }
                    }
                }
            }
            this._session = new GestureSession();
            this._stopped = null;
            this._curRecognizer = null;
        }

        if (this._stopped) {
            if ((phase === 'end' || phase === 'cancel') && snapshot.pointers.length === snapshot.changedPointers.length) {
                this._session.prevFrame = null;
            }
            return;
        }

        const frame = this._session.createFrame(phase, snapshot, this.element);
        this._recognize(frame);
    }

    private _findActiveRecognizer(exclude?: Recognizer | null): Recognizer | null {
        for (const r of this.recognizers) {
            if (r !== exclude && (r.state === 'began' || r.state === 'changed')) {
                return r;
            }
        }
        return null;
    }

    private _detachRecognizer(target: Recognizer): void {
        this.recognizers.splice(this.recognizers.indexOf(target), 1);
        this._recognizersSnapshot = null;
        this._releaseRecognizer(target);
        target._detachLinks();
        target.reset();
        target.state = 'possible';
        target.manager = null;
    }

    /**
     * Run the recognizers for the current gesture frame.
     */
    _recognize(frame: GestureFrame): void {
        if (!this.element) {
            return;
        }
        const session = (this._session ||= new GestureSession());
        if (this._stopped) {
            return;
        }

        // Holds the recognizer that is currently active or recognized in this frame
        let curRecognizer = this._curRecognizer;

        // Reset when the last recognizer is completed, cancelled, or failed (promoting any simultaneous active recognizer)
        if (!curRecognizer || isTerminalState(curRecognizer.state)) {
            curRecognizer = this._curRecognizer = this._findActiveRecognizer(curRecognizer);
        }

        const recognizers = this._recognizersSnapshot ?? (this._recognizersSnapshot = this.recognizers.slice());
        for (const recognizer of recognizers) {
            if (this._session !== session || this._stopped === 'forced') {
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
                recognizer._canRecognizeWith(curRecognizer)
            ) {
                recognizer._recognize(frame);
                curRecognizer = this._curRecognizer;
                if (curRecognizer === recognizer && (recognizer.state === 'cancelled' || recognizer.state === 'failed')) {
                    curRecognizer = this._curRecognizer = this._findActiveRecognizer(recognizer);
                } else if (
                    !curRecognizer && recognizer.manager === this &&
                    (recognizer.state === 'began' || recognizer.state === 'changed' ||
                        recognizer.state === 'ended' || recognizer.state === 'recognized')
                ) {
                    curRecognizer = this._curRecognizer = recognizer;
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
            return recognizer.manager === this ? recognizer : null;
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
     */
    add(...recognizers: Recognizer[]): this {
        if (!this.element) {
            return this;
        }

        let changed = false;
        for (const recognizer of recognizers) {
            const existing = recognizer.options.event ? this.get(recognizer.options.event) : null;
            if (existing === recognizer) {
                continue;
            }
            if (existing) {
                this._detachRecognizer(existing);
                changed = true;
            }
            if (recognizer.manager === this) {
                continue;
            }

            // Detach cleanly if moving from another manager
            if (recognizer.manager) {
                recognizer.manager.remove(recognizer);
            }

            this.recognizers.push(recognizer);
            recognizer.manager = this;
            changed = true;
        }

        if (changed) {
            this._recognizersSnapshot = null;
            this._updateTouchAction();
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
                this._detachRecognizer(target);
                removed = true;
            }
        }
        if (removed) {
            this._updateTouchAction();
        }
        return this;
    }

    /**
     * Claim `_curRecognizer` if no active non-terminal recognizer holds it.
     */
    _claimRecognizer(recognizer: Recognizer): void {
        if (!this._session) {
            return;
        }
        const cur = this._curRecognizer;
        if (!cur || isTerminalState(cur.state)) {
            this._curRecognizer = recognizer;
        }
    }

    /**
     * Release `_curRecognizer` if currently held by `recognizer`.
     */
    _releaseRecognizer(recognizer: Recognizer): void {
        if (this._curRecognizer === recognizer) {
            this._curRecognizer = this._findActiveRecognizer(recognizer);
        }
    }

    /**
     * Complete a delayed async recognition (`Tap`, `Press`) if the manager and recognizer are still active.
     */
    _completeAsync(recognizer: Recognizer, frame: GestureFrame): void {
        const cur = this._curRecognizer;
        const active = Boolean(
            this.element &&
            !this._stopped &&
            isEnabled(this.options.enable, this) &&
            isEnabled(recognizer.options.enable, recognizer, frame) &&
            (!cur || cur === recognizer || cur.state === 'failed' || cur.state === 'cancelled' || recognizer._canRecognizeWith(cur)),
        );
        if (!active) {
            recognizer.reset();
            recognizer.state = 'failed';
            this._releaseRecognizer(recognizer);
            return;
        }
        recognizer.state = 'recognized';
        recognizer._tryEmit(frame);
        if (recognizer.manager === this && recognizer.state === 'recognized') {
            this._claimRecognizer(recognizer);
        }
    }

    /**
     * Bind one or more space-separated gesture events.
     * Supports `{ once: true }` to automatically unbind after the first firing.
     */
    on<S extends keyof RecognizerEventMap | (string & {})>(
        events: S,
        handler: RecognizerEventListener<RecognizerEventFor<S>>,
        options?: RecognizerEventListenerOptions,
    ): this;
    on<TEvent extends RecognizerEvent = RecognizerEvent>(
        events: string,
        handler: RecognizerEventListener<NoInfer<TEvent>>,
        options?: RecognizerEventListenerOptions,
    ): this;
    on(events: string, handler: RecognizerEventListener<any>, options?: RecognizerEventListenerOptions): this {
        if (!this.element) {
            return this;
        }

        const once = Boolean(options?.once);
        const handlers = this._handlers;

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
    off<S extends keyof RecognizerEventMap | (string & {})>(
        events: S,
        handler?: RecognizerEventListener<RecognizerEventFor<S>>,
    ): this;
    off<TEvent extends RecognizerEvent = RecognizerEvent>(
        events: string,
        handler?: RecognizerEventListener<NoInfer<TEvent>>,
    ): this;
    off(events: string, handler?: RecognizerEventListener<any>): this {
        const handlers = this._handlers;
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

    _isForcedStopped(): boolean {
        return this._stopped === 'forced';
    }

    _emitFrame(event: string, frame: GestureFrame, extra?: RecognizerEventExtra): void {
        if (this.element && (this.options.domEvents || this._handlers.get(event)?.size)) {
            this.emit(event, createRecognizerEvent(event, frame, extra));
        }
    }

    /**
     * Emit a `RecognizerEvent` to listeners (and optionally as a composed DOM event).
     */
    emit(event: string, data: RecognizerEvent): void {
        if (!this.element) {
            return;
        }
        const { domEvents } = this.options;
        const handlers = this._handlers;
        let bucket = handlers.get(event);
        if (!domEvents && !bucket?.size) {
            return;
        }

        const emitted: RecognizerEvent = data.type === event ? data : { ...data, type: event };

        // Optionally dispatch a composed DOM Event
        if (domEvents) {
            triggerDomEvent(event, emitted, this.element);
            if (!this.element) {
                return;
            }
            bucket = handlers.get(event);
        }

        if (!bucket?.size) {
            return;
        }
        if (bucket.size === 1) {
            for (const [handler, once] of bucket) {
                if (once) {
                    handlers.delete(event);
                }
                handler(emitted);
                return;
            }
        }
        for (const handler of Array.from(bucket.keys())) {
            if (!this.element) {
                break;
            }
            const curBucket = handlers.get(event);
            const curOnce = curBucket?.get(handler);
            if (curOnce === undefined) {
                continue;
            }
            if (curOnce) {
                curBucket!.delete(handler);
                if (!curBucket!.size) {
                    handlers.delete(event);
                }
            }
            handler(emitted);
        }
    }

    /**
     * Destroy the manager, restore element styles, and unbind pointer listeners.
     */
    destroy(): void {
        this._styles.destroy();
        this._touchAction = '';

        this.stop(true);
        for (const recognizer of this.recognizers) {
            recognizer._detachLinks();
            recognizer.manager = null;
        }
        this.recognizers.length = 0;
        this._recognizersSnapshot = null;
        this._handlers.clear();
        this._session = null;
        this._stopped = null;
        this._curRecognizer = null;
        this._pointers?.destroy();
        this._pointers = null;
        this.element = null;
        this.options.inputTarget = null;
    }
}
