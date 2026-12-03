import { getWindowForElement } from './dom.ts';

/** Lifecycle phase of a pointer frame or emitted gesture event. */
export type GesturePhase = 'start' | 'move' | 'end' | 'cancel';

/**
 * Predicate evaluated on `pointerdown` to decide whether a pointer should be tracked.
 * Return `true` to accept the pointer or `false` to ignore it.
 */
export type PointerFilter = (event: PointerEvent) => boolean;

/**
 * Default `pointerdown` filter: accepts all touch pointers and primary-button (`button === 0`) mouse/pen pointers.
 */
export const defaultPointerFilter: PointerFilter = (ev) =>
    ev.pointerType === 'touch' || ev.button === 0;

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

// W3C MouseEvent/PointerEvent `button` -> `buttons` bitmask (1=middle->4, 2=right->2, others 1<<button)
function buttonToButtonsMask(button: number): number {
    if (button === 1) {
        return 4;
    }
    if (button === 2) {
        return 2;
    }
    return button >= 0 ? 1 << button : 0;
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
    private pointerFilter: PointerFilter;
    private pointerCapture: boolean;
    private store: PointerEvent[] = [];
    private buttonMasks: number[] = [];
    private evWinTarget: Window | null = null;
    private destroyed = false;
    private readonly onDomEvent: (ev: Event) => void;

    constructor(
        target: EventTarget,
        callback: PointerTrackerHandler,
        pointerFilter: PointerFilter = defaultPointerFilter,
        pointerCapture = false,
    ) {
        this.target = target;
        this.callback = callback;
        this.pointerFilter = pointerFilter;
        this.pointerCapture = pointerCapture;
        this.onDomEvent = (ev: Event) => this.handler(ev);
        this.target.addEventListener('pointerdown', this.onDomEvent);
    }

    /**
     * Update the `pointerdown` admission filter and clear any active pointer state.
     */
    setPointerFilter(pointerFilter: PointerFilter): void {
        this.pointerFilter = pointerFilter;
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
        const { store, buttonMasks } = this;
        const purged: PointerEvent[] = [];
        const prevPointers = store.slice();
        for (let i = store.length - 1; i >= 0; i--) {
            if (store[i].pointerType === pointerType) {
                purged.push(store[i]);
                store.splice(i, 1);
                buttonMasks.splice(i, 1);
            }
        }
        if (!purged.length) {
            return true;
        }
        const target = this.target;
        const filter = this.pointerFilter;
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
            (this.pointerFilter !== filter && !this.pointerFilter(pe))
        );
    }

    private handler(ev: Event): void {
        const { store, buttonMasks } = this;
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
            buttonMasks.length = 0;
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

        if (phase === 'start') {
            if (!this.pointerFilter(pe)) {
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
            buttonMasks[storeIndex] = pointerType === 'touch' ? 0 : buttonToButtonsMask(pe.button);
        } else {
            if (storeIndex < 0) {
                return;
            }
            if (phase === 'end' || phase === 'cancel') {
                removePointer = true;
            } else {
                const mask = buttonMasks[storeIndex];
                if (mask !== 0 && !(pe.buttons & mask)) {
                    phase = 'end';
                    removePointer = true;
                    this.releaseCapturedPointers([pe]);
                }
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
            buttonMasks.splice(storeIndex, 1);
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
        this.buttonMasks.length = 0;
        this.unbindWindowEvents();
    }
}
