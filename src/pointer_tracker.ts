import { getWindowForElement } from './dom.ts';

/** Lifecycle phase of a pointer frame or emitted gesture event. */
export type GesturePhase = 'start' | 'move' | 'end' | 'cancel';

/** Pointer device type reported by `PointerEvent.pointerType`. */
export type PointerType = 'touch' | 'pen' | 'mouse' | (string & {});

export interface PointerSnapshot {
    pointers: PointerEvent[];
    changedPointers: PointerEvent[];
    timeStamp: number;
    srcEvent: Event;
}

type PointerTrackerHandler = (phase: GesturePhase, snapshot: PointerSnapshot) => void;

function getTimeStamp(ev: Event): number {
    return ev.timeStamp > 0 ? ev.timeStamp : performance.now();
}

const POINTER_PHASES: Record<string, GesturePhase> = {
    pointerdown: 'start',
    pointermove: 'move',
    pointerup: 'end',
    pointercancel: 'cancel',
    lostpointercapture: 'cancel',
};

const POINTER_WINDOW_EVENTS = [
    'pointermove',
    'pointerup',
    'pointercancel',
    'lostpointercapture',
    'dragstart',
    'blur',
] as const;

const CAPTURED_EVENTS = new WeakSet<Event>();

function isCaptureTarget(target: EventTarget): target is Element {
    return typeof (target as Element).setPointerCapture === 'function';
}

/**
 * Pure DOM Pointer Events tracker that normalizes active pointers and forwards updates via callback.
 */
export class PointerTracker {
    private target: EventTarget;
    private readonly callback: PointerTrackerHandler;
    private pointerTypes: readonly PointerType[] | null;
    private pointerCapture: boolean;
    private store: PointerEvent[] = [];
    private evWinTarget: Window | null = null;
    private destroyed = false;
    private readonly onDomEvent: (ev: Event) => void;

    constructor(
        target: EventTarget,
        callback: PointerTrackerHandler,
        pointerTypes: readonly PointerType[] | null = null,
        pointerCapture = false,
    ) {
        this.target = target;
        this.callback = callback;
        this.pointerTypes = pointerTypes;
        this.pointerCapture = pointerCapture;
        this.onDomEvent = (ev: Event) => this.handler(ev);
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
     * Enable or disable automatic `Element.setPointerCapture()` on `pointerdown`,
     * releasing any currently held captures when disabled.
     */
    setPointerCapture(pointerCapture: boolean): void {
        if (!pointerCapture) {
            this.releaseCapturedPointers();
        }
        this.pointerCapture = pointerCapture;
    }

    /**
     * Release any active pointer captures held by the current target element.
     */
    releaseCapturedPointers(pointers: readonly PointerEvent[] = this.store): void {
        if (!this.pointerCapture || !pointers.length || !isCaptureTarget(this.target)) {
            return;
        }
        for (const p of pointers) {
            try {
                if (this.target.hasPointerCapture(p.pointerId)) {
                    this.target.releasePointerCapture(p.pointerId);
                }
            } catch {
                // Ignore NotFoundError on detached targets or already-released pointers.
            }
        }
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

    private capturePointer(pe: PointerEvent): void {
        if (!this.pointerCapture || CAPTURED_EVENTS.has(pe) || !isCaptureTarget(this.target)) {
            return;
        }
        try {
            this.target.setPointerCapture(pe.pointerId);
            CAPTURED_EVENTS.add(pe);
        } catch {
            // Ignore NotFoundError / InvalidStateError on synthetic events or detached targets.
        }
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
        win.document?.addEventListener('visibilitychange', this.onDomEvent);
    }

    private unbindWindowEvents(): void {
        const win = this.evWinTarget;
        if (!win) {
            return;
        }
        for (const type of POINTER_WINDOW_EVENTS) {
            win.removeEventListener(type, this.onDomEvent);
        }
        win.document?.removeEventListener('visibilitychange', this.onDomEvent);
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
        this.releaseCapturedPointers(purged);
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

    private handler(ev: Event): void {
        const { store } = this;
        let removePointer = false;

        if (ev.type === 'blur' || ev.type === 'visibilitychange' || ev.type === 'dragstart') {
            if (
                (ev.type === 'visibilitychange' && this.evWinTarget!.document.visibilityState !== 'hidden') ||
                (ev.type === 'dragstart' && ev.defaultPrevented)
            ) {
                return;
            }
            const cancelled = store.slice();
            this.releaseCapturedPointers(cancelled);
            store.length = 0;
            this.unbindWindowEvents();
            this.callback('cancel', {
                pointers: cancelled,
                changedPointers: cancelled,
                timeStamp: getTimeStamp(ev),
                srcEvent: ev,
            });
            return;
        }

        const pe = ev as PointerEvent;
        // Per W3C Pointer Events, `lostpointercapture` targets `document` only when a captured node is removed
        // mid-gesture; in Chromium iframes implicit touch capture swallows `pointerup` on the detached node and
        // delivers `lostpointercapture` with `buttons === 0` after liftoff.
        if (pe.type === 'lostpointercapture' && (pe.target !== this.evWinTarget!.document || pe.buttons !== 0)) {
            return;
        }
        let phase: GesturePhase = POINTER_PHASES[pe.type];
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
                storeIndex = store.length;
            }
        } else {
            if (storeIndex < 0) {
                return;
            }
            if (phase === 'end' || phase === 'cancel') {
                removePointer = true;
            } else if (pointerType !== 'touch' && !(pe.buttons & 1)) {
                phase = 'end';
                removePointer = true;
                this.releaseCapturedPointers([pe]);
            }
        }

        // iOS Mobile Safari zeros clientX/clientY to (0, 0) on native `pointercancel`;
        // preserve the pointer's last tracked coordinates so cancel frames never jump to the origin.
        const snapshotEvent = phase === 'cancel' && pe.clientX === 0 && pe.clientY === 0
            ? store[storeIndex]
            : pe;
        store[storeIndex] = snapshotEvent;
        const changed = [snapshotEvent];
        const pointers = store.length === 1 ? changed : store.slice();

        if (removePointer) {
            store.splice(storeIndex, 1);
        }

        if (store.length > 0) {
            this.bindWindowEvents();
        } else {
            this.unbindWindowEvents();
        }

        if (phase === 'start') {
            this.capturePointer(pe);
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
        this.releaseCapturedPointers();
        this.store.length = 0;
        this.unbindWindowEvents();
    }
}
