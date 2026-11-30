import {
    INPUT_CANCEL,
    INPUT_END,
    INPUT_MOVE,
    INPUT_START,
    INPUT_TYPE_MOUSE,
    INPUT_TYPE_PEN,
    INPUT_TYPE_TOUCH,
} from './constants.ts';
import { getWindowForElement } from './dom.ts';
import type { Point } from './geometry.ts';
import type { Manager } from './manager.ts';

export type PointerType = 'touch' | 'pen' | 'mouse' | (string & {});

export interface PointerLike {
    clientX: number;
    clientY: number;
    pointerId?: number;
    pointerType?: PointerType;
    target?: EventTarget | null;
}

export interface RawPointerData {
    pointers: PointerLike[];
    changedPointers: PointerLike[];
    pointerType: PointerType;
    srcEvent: PointerEvent | FocusEvent;
}

/**
 * Immutable per-frame pointer geometry and motion snapshot passed to `Recognizer` instances.
 */
export interface PointerFrame extends RawPointerData {
    readonly eventType: number;
    readonly isFirst: boolean;
    readonly isFinal: boolean;
    readonly center: Point;
    readonly timeStamp: number;
    readonly deltaTime: number;
    readonly deltaX: number;
    readonly deltaY: number;
    readonly offsetDirection: number;
    readonly angle: number;
    readonly distance: number;
    readonly scale: number;
    readonly rotation: number;
    readonly maxPointers: number;
    readonly target: EventTarget;
    readonly velocityX: number;
    readonly velocityY: number;
    readonly speed: number;
    readonly direction: number;
}

export type PointerTrackerHandler = (manager: Manager, eventType: number, raw: RawPointerData) => void;

const POINTER_INPUT_MAP: Map<string, number> = new Map([
    ['pointerdown', INPUT_START],
    ['pointermove', INPUT_MOVE],
    ['pointerup', INPUT_END],
    ['pointercancel', INPUT_CANCEL],
]);

const POINTER_WINDOW_EVENTS = ['pointermove', 'pointerup', 'pointercancel', 'blur'] as const;

/**
 * Tracks active DOM Pointer Events and forwards normalized pointer batches to `Manager`.
 */
export class PointerTracker {
    manager: Manager;
    callback: PointerTrackerHandler;
    element: EventTarget;
    target: EventTarget;
    store: PointerEvent[];
    /** @internal */
    domHandler: (ev: Event) => void;
    /** @internal */
    private _evWinTarget: Window | null;
    /** @internal */
    private _winBound: boolean;
    /** @internal */
    private _active: boolean;
    /** @internal */
    private _wasDisabled: boolean;

    constructor(manager: Manager, callback: PointerTrackerHandler) {
        this.manager = manager;
        this.callback = callback;
        this.element = manager.element!;
        this.target = manager.options.inputTarget!;
        this.store = [];
        this._evWinTarget = null;
        this._winBound = false;
        this._active = false;
        this._wasDisabled = false;

        // Wrapper around handler for enabled state, bypassing events cleanly when disabled.
        this.domHandler = (ev: Event) => {
            if (!manager.element) {
                return;
            }
            const { enable } = manager.options;
            if (typeof enable === 'function' ? enable.call(manager, manager) : enable) {
                this._wasDisabled = false;
                this.handler(ev as PointerEvent | FocusEvent);
            } else if (!this._wasDisabled) {
                this._wasDisabled = true;
                manager.stop(true);
                this.reset();
            }
        };

        this.init();
    }

    /**
     * Bind the element `pointerdown` listener (`window` move/up/cancel/blur listeners are attached lazily while a pointer is down).
     */
    init(): void {
        this._evWinTarget = getWindowForElement(this.target || this.element);
        this._active = true;
        this.target.addEventListener('pointerdown', this.domHandler);
    }

    /**
     * Unbind listeners and clear active pointer state.
     */
    destroy(): void {
        this._active = false;
        this.reset();
        this.target.removeEventListener('pointerdown', this.domHandler);
        this._evWinTarget = null;
    }

    /** @internal */
    private _bindWindowEvents(): void {
        if (!this._active || this._winBound || !this._evWinTarget) {
            return;
        }
        for (const type of POINTER_WINDOW_EVENTS) {
            this._evWinTarget.addEventListener(type, this.domHandler);
        }
        this._winBound = true;
    }

    /** @internal */
    private _unbindWindowEvents(): void {
        if (!this._winBound || !this._evWinTarget) {
            return;
        }
        for (const type of POINTER_WINDOW_EVENTS) {
            this._evWinTarget.removeEventListener(type, this.domHandler);
        }
        this._winBound = false;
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
                this.callback(this.manager, INPUT_CANCEL, {
                    pointers: cancelled,
                    changedPointers: cancelled,
                    pointerType: cancelled[0].pointerType,
                    srcEvent: ev,
                });
            }
            return;
        }

        const pe = ev as PointerEvent;
        let eventType = POINTER_INPUT_MAP.get(pe.type);
        if (!eventType || (!(eventType & INPUT_START) && !store.length)) {
            return;
        }
        const { pointerType } = pe;

        if (!isAllowedPointerType(this.manager, pointerType)) {
            return;
        }

        let storeIndex: number;
        if (eventType & INPUT_START) {
            // Non-touch pointers must start with primary button / stylus tip contact (button === 0).
            if (pe.button !== 0 && pointerType !== INPUT_TYPE_TOUCH) {
                return;
            }
            // Per W3C Pointer Events, a primary pointerdown only occurs when no other
            // pointer of that type is active; purge any leaked pointers of the same type.
            if (pe.isPrimary && store.length) {
                for (let i = store.length - 1; i >= 0; i--) {
                    if (store[i].pointerType === pointerType) {
                        store.splice(i, 1);
                    }
                }
            }
            storeIndex = store.findIndex((p) => p.pointerId === pe.pointerId);
            if (storeIndex < 0) {
                store.push(pe);
                storeIndex = store.length - 1;
            }
        } else {
            storeIndex = store.findIndex((p) => p.pointerId === pe.pointerId);
            if (storeIndex < 0) {
                return;
            }
            if (eventType & (INPUT_END | INPUT_CANCEL)) {
                removePointer = true;
            } else if (
                eventType & INPUT_MOVE &&
                (pointerType === INPUT_TYPE_MOUSE || pointerType === INPUT_TYPE_PEN) &&
                !(pe.buttons & 1)
            ) {
                eventType = INPUT_END;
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

        this.callback(this.manager, eventType, {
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

/**
 * Check whether a pointerType is allowed by `manager.options.pointerTypes`.
 */
export function isAllowedPointerType(manager: Manager, pointerType: PointerType): boolean {
    const allowed = manager.options.pointerTypes;
    return !allowed || allowed.includes(pointerType);
}
