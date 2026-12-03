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
import type { GesturePhase, PointerFilter, PointerSnapshot } from './pointer_tracker.ts';
import { isTerminalState, Recognizer } from './recognizer.ts';
import type { RecognizerRef } from './recognizer.ts';
import type { Pan } from './recognizers/pan.ts';
import type { Pinch, PinchEvent } from './recognizers/pinch.ts';
import type { Press } from './recognizers/press.ts';
import type { QuickScale, QuickScaleEvent } from './recognizers/quick_scale.ts';
import type { Rotate, RotateEvent } from './recognizers/rotate.ts';
import type { Swipe } from './recognizers/swipe.ts';
import type { Tap, TapEvent } from './recognizers/tap.ts';
import { GestureSession } from './gesture_session.ts';
import type { GestureFrame } from './gesture_session.ts';
import { computeTouchAction } from './touch_action.ts';
import type { TouchAction } from './touch_action.ts';
import { assignDefined, isEnabled, supportsCss } from './utils.ts';

export interface RecognizerEventMap {
    tap: TapEvent;
    doubletap: TapEvent;

    pinch: PinchEvent;
    pinchstart: PinchEvent;
    pinchmove: PinchEvent;
    pinchend: PinchEvent;
    pinchcancel: PinchEvent;

    quickscale: QuickScaleEvent;
    quickscalestart: QuickScaleEvent;
    quickscalemove: QuickScaleEvent;
    quickscaleend: QuickScaleEvent;
    quickscalecancel: QuickScaleEvent;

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
    presscancel: RecognizerEvent;
}

/**
 * Resolves the event payload type for a gesture event name
 * (e.g. `'pinchstart'` -> `PinchEvent`, `'tap'` -> `TapEvent`).
 */
export type RecognizerEventFor<S extends string> =
    S extends keyof RecognizerEventMap ? RecognizerEventMap[S] : RecognizerEvent;

/** Map of built-in recognizer event names to their recognizer classes for typed `Manager.get()`. */
export interface RecognizerMap {
    pan: Pan;
    pinch: Pinch;
    press: Press;
    quickscale: QuickScale;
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
    /**
     * Predicate evaluated on `pointerdown` to accept (`true`) or ignore (`false`) a pointer.
     * Replaces the default primary-button filter (`ev.pointerType === 'touch' || ev.button === 0`) when set; pass `null` to restore the default.
     * @default null
     */
    pointerFilter?: PointerFilter | null;
    /**
     * Automatically call `Element.setPointerCapture()` on `pointerdown` for `Element` targets
     * so drags continue across `<iframe>` boundaries and outside the window viewport.
     * Leave `false` on containers with clickable children (`<button>`, `<a>`, `<input>`) because
     * pointer capture retargets `pointerup`/`click`, redirects `ev.target`, and suppresses sibling hover events.
     * @default false
     */
    pointerCapture?: boolean;
    /** Alternate `EventTarget` to listen for `pointerdown` events on (defaults to `element`). @default null */
    inputTarget?: EventTarget | null;
    /** Initial recognizer instances to attach to this manager. */
    recognizers?: readonly Recognizer[];
    /** Inline CSS properties applied on the element and restored on `destroy()`, or `false` to disable. @default { userSelect: 'none', touchCallout: 'none', tapHighlightColor: 'rgba(0,0,0,0)' } */
    cssProps?: Readonly<CssProps> | false;
}

const DEFAULT_CSS_PROPS: Readonly<CssProps> = {
    userSelect: 'none',
    touchCallout: 'none',
    tapHighlightColor: 'rgba(0,0,0,0)',
};

/**
 * Coordinates pointer tracking, session state, recognizer exclusivity, touch-action, and event dispatch on an `EventTarget`.
 */
export class Manager {
    readonly options: Readonly<Required<Omit<ManagerOptions, 'recognizers'>>>;
    private readonly events = new EventEmitter<RecognizerEvent>();
    private session: GestureSession | null = null;
    private stopped = false;
    private recognizerList: readonly Recognizer[] = [];
    private evalOrder: readonly Recognizer[] | null = null;
    private styles: InlineStyles;
    private currentTouchAction = '';
    private touchActionRaf: number | null = null;
    private targetElement: EventTarget | null;
    private pointers: PointerTracker | null = null;

    /** Target `EventTarget` attached to this manager, or `null` after `destroy()`. */
    get element(): EventTarget | null {
        return this.targetElement;
    }

    /** Snapshot of attached recognizers in registration order. */
    get recognizers(): readonly Recognizer[] {
        return this.recognizerList;
    }

    /**
     * Computed CSS `touch-action` value for the current options and recognizers
     * (applied inline when `CSS.supports('touch-action', value)` is true; `''` when disabled or destroyed).
     */
    get touchAction(): string {
        return this.currentTouchAction;
    }

    constructor(element: EventTarget, options?: ManagerOptions) {
        const { recognizers, ...restOptions } = options ?? {};
        const opts: Required<Omit<ManagerOptions, 'recognizers'>> = {
            domEvents: false,
            touchAction: 'compute',
            enable: true,
            pointerFilter: null,
            pointerCapture: false,
            inputTarget: null,
            cssProps: DEFAULT_CSS_PROPS,
        };
        assignDefined(opts, restOptions);
        this.options = opts;

        this.styles = new InlineStyles(element);
        this.targetElement = element;

        if (this.options.cssProps) {
            this.styles.apply(this.options.cssProps);
        }

        if (recognizers?.length) {
            this.add(...recognizers);
        } else {
            this.updateTouchAction();
        }
        this.pointers = new PointerTracker(
            opts.inputTarget || element,
            (phase, snapshot) => this.handlePointer(phase, snapshot),
            this.options.pointerFilter,
            this.options.pointerCapture,
        );
    }

    private scheduleTouchActionCommit(): void {
        // iOS WebKit's RenderLayer::invalidateEventRegion(Style) dirties the layer's event region
        // without scheduling a rendering update; a coalesced rAF commits dynamic touch-action
        // transitions to the UIProcess on the next frame even when nothing visual changes.
        if (
            this.touchActionRaf === null &&
            supportsCss('-webkit-touch-callout', 'none') &&
            typeof requestAnimationFrame === 'function'
        ) {
            this.touchActionRaf = requestAnimationFrame(() => {
                this.touchActionRaf = null;
            });
        }
    }

    /**
     * Recompute and apply the CSS `touch-action` style for the current options and recognizers.
     * @internal
     */
    updateTouchAction(enabled?: boolean): void {
        const prevAction = this.currentTouchAction;
        if (!(enabled ?? isEnabled(this.options.enable, this))) {
            this.currentTouchAction = '';
            this.styles.restore('touch-action');
            if (this.pointers && prevAction !== '') {
                this.scheduleTouchActionCommit();
            }
            return;
        }
        const opt = this.options.touchAction;
        const action = opt === 'compute' ? computeTouchAction(this.recognizerList) : opt;
        this.currentTouchAction = action;
        if (supportsCss('touch-action', action)) {
            this.styles.set('touch-action', action);
        } else {
            this.styles.restore('touch-action');
        }
        if (this.pointers && prevAction !== action) {
            this.scheduleTouchActionCommit();
        }
    }

    /**
     * Update manager options (ignores explicit `undefined` values).
     * Immediately stops any active gesture session when disabling or changing `inputTarget`/`pointerFilter`.
     */
    set(options: Omit<ManagerOptions, 'recognizers'> & { recognizers?: never }): this {
        const cssPropsChanged = options.cssProps !== undefined;
        if (cssPropsChanged) {
            this.styles.restore();
        }
        assignDefined(this.options as Required<Omit<ManagerOptions, 'recognizers'>>, options);

        if (cssPropsChanged && this.options.cssProps) {
            this.styles.apply(this.options.cssProps);
        }

        const enabled = options.enable !== undefined ? isEnabled(this.options.enable, this) : undefined;
        if (enabled === false || options.inputTarget !== undefined || options.pointerFilter !== undefined) {
            this.stop();
        }
        if (options.pointerFilter !== undefined) {
            this.pointers!.setPointerFilter(this.options.pointerFilter);
        }
        if (options.inputTarget !== undefined) {
            this.pointers!.setTarget(this.options.inputTarget || this.targetElement!);
        } else if (enabled === false && options.pointerFilter === undefined) {
            this.pointers!.reset();
        }
        if (options.pointerCapture !== undefined) {
            this.pointers!.setPointerCapture(this.options.pointerCapture);
        }
        if (cssPropsChanged || options.touchAction !== undefined || options.enable !== undefined) {
            this.updateTouchAction(enabled);
        }
        return this;
    }

    /**
     * Immediately stop recognizing for the current gesture session and reset all recognizers.
     * Recognition resumes cleanly on the next new gesture.
     */
    stop(): this {
        if (this.session) {
            this.stopped = true;
            this.session.end();
        }
        this.pointers?.releaseCapturedPointers();
        for (const recognizer of this.recognizerList) {
            recognizer.reset();
            recognizer.currentState = 'possible';
        }
        return this;
    }

    private handlePointer(phase: GesturePhase, snapshot: PointerSnapshot): void {
        if (!isEnabled(this.options.enable, this)) {
            if (this.session && !this.stopped) {
                this.stop();
            }
            this.pointers!.reset();
            return;
        }
        const isFirst = phase === 'start' && snapshot.pointers.length === snapshot.changedPointers.length;

        if (isFirst) {
            for (const recognizer of this.recognizerList) {
                if (recognizer.isActive()) {
                    recognizer.reset();
                }
                recognizer.currentState = 'possible';
                for (const req of recognizer.requireFail) {
                    if (
                        req.owner && req.owner !== this &&
                        !req.owner.session?.isActive() &&
                        req.currentState !== 'failed' &&
                        isTerminalState(req.currentState)
                    ) {
                        req.currentState = 'possible';
                    }
                }
            }
        }
        if (isFirst || !this.session) {
            this.session = new GestureSession();
            this.stopped = false;
        }

        if (this.stopped) {
            return;
        }

        const frame = this.session.createFrame(phase, snapshot, this.targetElement!);
        this.recognize(frame);
    }

    private getEvalOrder(): readonly Recognizer[] {
        if (this.evalOrder) {
            return this.evalOrder;
        }
        const list = this.recognizerList;
        if (!list.some((r) => r.requireFail.size > 0)) {
            this.evalOrder = list;
            return list;
        }
        const order: Recognizer[] = [];
        const visited = new Set<Recognizer>();
        const visit = (recognizer: Recognizer): void => {
            if (visited.has(recognizer)) {
                return;
            }
            visited.add(recognizer);
            for (const req of recognizer.requireFail) {
                if (req.owner === this) {
                    visit(req);
                }
            }
            order.push(recognizer);
        };
        for (const recognizer of list) {
            visit(recognizer);
        }
        this.evalOrder = order;
        return order;
    }

    private isBlocked(recognizer: Recognizer, order: readonly Recognizer[], processedCount = order.length): boolean {
        for (let i = 0; i < order.length; i++) {
            const other = order[i];
            if (other === recognizer || other.owner !== this) {
                continue;
            }
            const blocking = other.isActive() ||
                (i < processedCount && (other.currentState === 'ended' || other.currentState === 'recognized'));
            if (blocking && !recognizer.canRecognizeWith(other)) {
                return true;
            }
        }
        return false;
    }

    private detachRecognizer(target: Recognizer): void {
        this.recognizerList = this.recognizerList.filter((r) => r !== target);
        this.evalOrder = null;
        target.owner = null;
        target.detachLinks();
        target.reset();
        target.currentState = 'possible';
    }

    private recognize(frame: GestureFrame): void {
        const session = this.session!;
        const order = this.getEvalOrder();

        for (let i = 0; i < order.length; i++) {
            if (this.session !== session || this.stopped) {
                break;
            }
            const recognizer = order[i];
            if (recognizer.owner !== this) {
                continue;
            }
            if (this.isBlocked(recognizer, order, i)) {
                recognizer.reset();
                recognizer.currentState = 'possible';
                continue;
            }
            recognizer.recognize(frame);
        }
    }

    /**
     * Get an attached recognizer by its event name or verify that a recognizer instance is attached.
     */
    get<T extends Recognizer>(recognizer: T): T | null;
    get<K extends keyof RecognizerMap>(recognizer: K): RecognizerMap[K] | null;
    get<T extends Recognizer = Recognizer>(recognizer: string): T | null;
    get(recognizer: RecognizerRef): Recognizer | null;
    get(recognizer: RecognizerRef): Recognizer | null {
        if (recognizer instanceof Recognizer) {
            return recognizer.owner === this ? recognizer : null;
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
        let changed = false;
        for (const recognizer of recognizers) {
            if (recognizer.owner === this) {
                continue;
            }
            const existing = recognizer.options.event ? this.get(recognizer.options.event) : null;
            if (existing) {
                this.detachRecognizer(existing);
            }
            // Detach cleanly if moving from another manager
            if (recognizer.owner) {
                recognizer.owner.remove(recognizer);
            }
            this.recognizerList = [...this.recognizerList, recognizer];
            recognizer.owner = this;
            changed = true;
        }

        if (changed) {
            this.evalOrder = null;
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
     * Invalidate the cached topological evaluation order after a `requireFailure` link change.
     * @internal
     */
    invalidateEvalOrder(): void {
        this.evalOrder = null;
    }

    /**
     * Complete a delayed async recognition (`Tap`, `Press`) if the manager and recognizer are still active.
     * @internal
     */
    completeAsync(recognizer: Recognizer, frame: GestureFrame, state: 'recognized' | 'began' = 'recognized'): void {
        const active = !this.stopped &&
            isEnabled(this.options.enable, this) &&
            isEnabled(recognizer.options.enable, recognizer, frame) &&
            !this.isBlocked(recognizer, this.recognizerList);
        if (!active) {
            recognizer.reset();
            recognizer.currentState = 'failed';
            return;
        }
        recognizer.currentState = state;
        recognizer.tryEmit(frame);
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
        this.events.on(event, handler, options);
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
    emitFrame(event: string, frame: GestureFrame, phase: GesturePhase, extra?: RecognizerEventExtra): void {
        if (this.options.domEvents || this.events.has(event)) {
            this.emit(event, createRecognizerEvent(event, frame, phase, extra));
        }
    }

    /**
     * Emit a `RecognizerEvent` to listeners (and optionally as a composed DOM event).
     */
    emit<S extends keyof RecognizerEventMap>(
        event: S,
        data: RecognizerEventMap[S],
    ): void;
    emit<TEvent extends RecognizerEvent = RecognizerEvent, S extends string = string>(
        event: S extends keyof RecognizerEventMap ? never : S,
        data: TEvent,
    ): void;
    emit(event: string, data: RecognizerEvent): void {
        if (!this.options.domEvents && !this.events.has(event)) {
            return;
        }
        const emitted: RecognizerEvent = data.type === event ? data : { ...data, type: event };
        if (this.options.domEvents) {
            triggerDomEvent(event, emitted);
        }
        this.events.emit(event, emitted);
    }

    /**
     * Destroy the manager, restore element styles, and unbind pointer listeners.
     */
    destroy(): void {
        if (this.touchActionRaf !== null) {
            cancelAnimationFrame(this.touchActionRaf);
            this.touchActionRaf = null;
        }
        this.styles.destroy();
        this.currentTouchAction = '';
        this.targetElement = null;

        for (const recognizer of this.recognizerList) {
            recognizer.owner = null;
            recognizer.detachLinks();
            recognizer.reset();
            recognizer.currentState = 'possible';
        }
        this.recognizerList = [];
        this.evalOrder = null;
        this.events.clear();
        this.session = null;
        this.stopped = false;
        this.pointers?.destroy();
        this.pointers = null;
        (this.options as Required<Omit<ManagerOptions, 'recognizers'>>).inputTarget = null;
    }
}
