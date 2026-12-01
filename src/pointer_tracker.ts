import { getWindowForElement } from './dom.ts';

/** Lifecycle phase of a pointer frame or emitted gesture event. */
export type GesturePhase = 'start' | 'move' | 'end' | 'cancel';

export type PointerType = 'touch' | 'pen' | 'mouse' | (string & {});

export interface PointerSnapshot {
    pointers: PointerEvent[];
    changedPointers: PointerEvent[];
    timeStamp: number;
    srcEvent: PointerEvent | FocusEvent;
}

export type PointerTrackerHandler = (phase: GesturePhase, snapshot: PointerSnapshot) => void;

function getTimeStamp(ev: Event): number {
    return ev.timeStamp > 0 ? ev.timeStamp : performance.now();
}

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
    private target: EventTarget;
    private readonly callback: PointerTrackerHandler;
    private pointerTypes: readonly PointerType[] | null;
    private store: PointerEvent[] = [];
    private evWinTarget: Window | null = null;
    private destroyed = false;
    private readonly onDomEvent: (ev: Event) => void;

    constructor(
        target: EventTarget,
        callback: PointerTrackerHandler,
        pointerTypes: readonly PointerType[] | null = null,
    ) {
        this.target = target;
        this.callback = callback;
        this.pointerTypes = pointerTypes;
        this.onDomEvent = (ev: Event) => this.handler(ev as PointerEvent | FocusEvent);
        this.target.addEventListener('pointerdown', this.onDomEvent);
    }

    /**
     * Update allowed pointer types and clear any active pointer state.
     */
    setPointerTypes(pointerTypes: readonly PointerType[] | null): void {
        this.pointerTypes = pointerTypes;
        this.reset();
    }

    /**
     * Rebind the tracker to a new `EventTarget`, clearing active pointer state.
     */
    setTarget(target: EventTarget): void {
        this.destroy();
        this.destroyed = false;
        this.target = target;
        this.target.addEventListener('pointerdown', this.onDomEvent);
    }

    /**
     * Unbind listeners and clear active pointer state.
     */
    destroy(): void {
        this.destroyed = true;
        this.reset();
        this.target.removeEventListener('pointerdown', this.onDomEvent);
    }

    private bindWindowEvents(): void {
        if (this.evWinTarget) {
            return;
        }
        const win = getWindowForElement(this.target);
        this.evWinTarget = win;
        for (const type of POINTER_WINDOW_EVENTS) {
            win.addEventListener(type, this.onDomEvent);
        }
    }

    private unbindWindowEvents(): void {
        const win = this.evWinTarget;
        if (!win) {
            return;
        }
        for (const type of POINTER_WINDOW_EVENTS) {
            win.removeEventListener(type, this.onDomEvent);
        }
        this.evWinTarget = null;
    }

    private purgeStalePrimaryPointers(pe: PointerEvent, pointerType: string): boolean {
        const { store } = this;
        const purged: PointerEvent[] = [];
        const prevPointers = store.slice();
        for (let i = store.length - 1; i >= 0; i--) {
            if (store[i].pointerType === pointerType) {
                purged.push(store[i]);
                store.splice(i, 1);
            }
        }
        if (!purged.length) {
            return true;
        }
        const target = this.target;
        if (!store.length) {
            this.unbindWindowEvents();
        }
        this.callback('cancel', {
            pointers: prevPointers,
            changedPointers: purged,
            timeStamp: getTimeStamp(pe),
            srcEvent: pe,
        });
        return !(
            this.destroyed ||
            this.target !== target ||
            (this.pointerTypes && !this.pointerTypes.includes(pointerType))
        );
    }

    private handler(ev: PointerEvent | FocusEvent): void {
        if (this.destroyed) {
            return;
        }
        const { store } = this;
        let removePointer = false;

        if (ev.type === 'blur') {
            if (store.length) {
                const cancelled = store.slice();
                store.length = 0;
                this.unbindWindowEvents();
                this.callback('cancel', {
                    pointers: cancelled,
                    changedPointers: cancelled,
                    timeStamp: getTimeStamp(ev),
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
            if (pe.isPrimary && store.length && !this.purgeStalePrimaryPointers(pe, pointerType)) {
                return;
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
            this.bindWindowEvents();
        } else {
            this.unbindWindowEvents();
        }

        this.callback(phase, {
            pointers,
            changedPointers: changed,
            timeStamp: getTimeStamp(pe),
            srcEvent: pe,
        });
    }

    /**
     * Clear any tracked active pointer state and detach active window listeners.
     */
    reset(): void {
        this.store.length = 0;
        this.unbindWindowEvents();
    }
}
