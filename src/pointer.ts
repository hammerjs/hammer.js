import { getWindowForElement } from './dom.ts';
import type { GestureDirection, Point } from './geometry.ts';

/** Lifecycle phase of a pointer frame or emitted gesture event. */
export type GesturePhase = 'start' | 'move' | 'end' | 'cancel';

export type PointerType = 'touch' | 'pen' | 'mouse' | (string & {});

export interface PointerLike {
    clientX: number;
    clientY: number;
    pointerId?: number;
    pointerType?: PointerType;
    target?: EventTarget | null;
}

/** @internal */
export interface RawPointerData {
    pointers: PointerLike[];
    changedPointers: PointerLike[];
    pointerType: PointerType;
    srcEvent: PointerEvent | FocusEvent;
}

/**
 * Immutable per-frame pointer geometry and motion snapshot passed to `Recognizer` instances.
 */
export interface PointerFrame {
    readonly pointers: readonly PointerLike[];
    readonly changedPointers: readonly PointerLike[];
    readonly pointerType: PointerType;
    readonly srcEvent: PointerEvent | FocusEvent;
    readonly phase: GesturePhase;
    readonly center: Readonly<Point>;
    readonly timeStamp: number;
    readonly deltaTime: number;
    readonly deltaX: number;
    readonly deltaY: number;
    readonly offsetDirection: GestureDirection;
    readonly angle: number;
    readonly distance: number;
    readonly scale: number;
    readonly rotation: number;
    readonly maxPointers: number;
    readonly target: EventTarget;
    readonly velocityX: number;
    readonly velocityY: number;
    readonly speed: number;
    readonly direction: GestureDirection;
}

export type PointerTrackerHandler = (phase: GesturePhase, raw: RawPointerData) => void;

function toPointerPhase(type: string): GesturePhase | undefined {
    switch (type) {
        case 'pointerdown': return 'start';
        case 'pointermove': return 'move';
        case 'pointerup': return 'end';
        case 'pointercancel': return 'cancel';
        default: return undefined;
    }
}

const POINTER_WINDOW_EVENTS = ['pointermove', 'pointerup', 'pointercancel', 'blur'] as const;

/**
 * Pure DOM Pointer Events tracker that normalizes active pointers and forwards updates via callback.
 */
export class PointerTracker {
    target: EventTarget;
    callback: PointerTrackerHandler;
    pointerTypes: PointerType[] | null;
    store: PointerEvent[] = [];
    /** @internal */
    private _evWinTarget: Window | null = null;
    /** @internal */
    private _destroyed = false;
    /** @internal */
    private readonly _onDomEvent: (ev: Event) => void;

    constructor(
        target: EventTarget,
        callback: PointerTrackerHandler,
        pointerTypes: PointerType[] | null = null,
    ) {
        this.target = target;
        this.callback = callback;
        this.pointerTypes = pointerTypes;
        this._onDomEvent = (ev: Event) => this.handler(ev as PointerEvent | FocusEvent);
        this.target.addEventListener('pointerdown', this._onDomEvent);
    }

    /**
     * Rebind the tracker to a new `EventTarget`, clearing active pointer state.
     */
    setTarget(target: EventTarget): void {
        this.destroy();
        this._destroyed = false;
        this.target = target;
        this.target.addEventListener('pointerdown', this._onDomEvent);
    }

    /**
     * Unbind listeners and clear active pointer state.
     */
    destroy(): void {
        this._destroyed = true;
        this.reset();
        this.target.removeEventListener('pointerdown', this._onDomEvent);
    }

    /** @internal */
    private _bindWindowEvents(): void {
        if (this._evWinTarget) {
            return;
        }
        const win = getWindowForElement(this.target);
        this._evWinTarget = win;
        for (const type of POINTER_WINDOW_EVENTS) {
            win.addEventListener(type, this._onDomEvent);
        }
    }

    /** @internal */
    private _unbindWindowEvents(): void {
        const win = this._evWinTarget;
        if (!win) {
            return;
        }
        for (const type of POINTER_WINDOW_EVENTS) {
            win.removeEventListener(type, this._onDomEvent);
        }
        this._evWinTarget = null;
    }

    /**
     * Handle incoming PointerEvent or window blur events.
     */
    handler(ev: PointerEvent | FocusEvent): void {
        const { store } = this;
        let removePointer = false;

        if (ev.type === 'blur') {
            if (store.length) {
                const cancelled = store.slice();
                store.length = 0;
                this._unbindWindowEvents();
                this.callback('cancel', {
                    pointers: cancelled,
                    changedPointers: cancelled,
                    pointerType: cancelled[0].pointerType,
                    srcEvent: ev,
                });
            }
            return;
        }

        const pe = ev as PointerEvent;
        let phase = toPointerPhase(pe.type);
        if (!phase || (phase !== 'start' && !store.length)) {
            return;
        }
        const { pointerType } = pe;

        if (this.pointerTypes && !this.pointerTypes.includes(pointerType)) {
            return;
        }

        if (phase === 'start') {
            // Non-touch pointers must start with primary button / stylus tip contact (button === 0).
            if (pe.button !== 0 && pointerType !== 'touch') {
                return;
            }
            // Per W3C Pointer Events, a primary pointerdown only occurs when no other
            // pointer of that type is active; cancel and purge any leaked pointers of the same type.
            if (pe.isPrimary && store.length) {
                const purged: PointerEvent[] = [];
                const prevPointers = store.slice();
                for (let i = store.length - 1; i >= 0; i--) {
                    if (store[i].pointerType === pointerType) {
                        purged.push(store[i]);
                        store.splice(i, 1);
                    }
                }
                if (purged.length) {
                    const target = this.target;
                    if (!store.length) {
                        this._unbindWindowEvents();
                    }
                    this.callback('cancel', {
                        pointers: prevPointers,
                        changedPointers: purged,
                        pointerType,
                        srcEvent: pe,
                    });
                    if (
                        this._destroyed ||
                        this.target !== target ||
                        (this.pointerTypes && !this.pointerTypes.includes(pointerType))
                    ) {
                        return;
                    }
                }
            }
        }

        let storeIndex = -1;
        for (let i = 0; i < store.length; i++) {
            if (store[i].pointerId === pe.pointerId) {
                storeIndex = i;
                break;
            }
        }
        if (phase === 'start') {
            if (storeIndex < 0) {
                store.push(pe);
                storeIndex = store.length - 1;
            }
        } else {
            if (storeIndex < 0) {
                return;
            }
            if (phase === 'end' || phase === 'cancel') {
                removePointer = true;
            } else if (
                phase === 'move' &&
                (pointerType === 'mouse' || pointerType === 'pen') &&
                !(pe.buttons & 1)
            ) {
                phase = 'end';
                removePointer = true;
            }
        }

        store[storeIndex] = pe;
        const changed = [pe];
        const pointers = store.length === 1 ? changed : store.slice();

        if (removePointer) {
            store.splice(storeIndex, 1);
        }

        if (store.length > 0) {
            this._bindWindowEvents();
        } else {
            this._unbindWindowEvents();
        }

        this.callback(phase, {
            pointers,
            changedPointers: changed,
            pointerType,
            srcEvent: pe,
        });
    }

    /**
     * Clear any tracked active pointer state and detach active window listeners.
     */
    reset(): void {
        this.store.length = 0;
        this._unbindWindowEvents();
    }
}
