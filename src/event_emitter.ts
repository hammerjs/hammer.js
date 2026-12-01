export type EventListener<TEvent> = (event: TEvent) => void;

interface ListenerEntry<TEvent> {
    fn: EventListener<TEvent>;
    once: boolean;
    active: boolean;
}

type EventSlot<TEvent> = ListenerEntry<TEvent> | ListenerEntry<TEvent>[];

function deactivate<TEvent>(slot: EventSlot<TEvent>): void {
    if (Array.isArray(slot)) {
        for (const entry of slot) {
            entry.active = false;
        }
    } else {
        slot.active = false;
    }
}

/**
 * Lightweight, zero-allocation-on-emit event emitter supporting `{ once: true }`
 * and re-entrancy-safe copy-on-write dispatch.
 */
export class EventEmitter<TEvent = unknown> {
    private readonly events = new Map<string, EventSlot<TEvent>>();

    has(event: string): boolean {
        return this.events.has(event);
    }

    on(event: string, fn: EventListener<TEvent>, options?: { once?: boolean }): void {
        if (!event) {
            return;
        }
        const once = Boolean(options?.once);
        const slot = this.events.get(event);
        if (!slot) {
            this.events.set(event, { fn, once, active: true });
            return;
        }
        if (!Array.isArray(slot)) {
            if (slot.fn === fn) {
                slot.once = once;
            } else {
                this.events.set(event, [slot, { fn, once, active: true }]);
            }
            return;
        }
        for (let i = 0; i < slot.length; i++) {
            if (slot[i].fn === fn) {
                slot[i].once = once;
                return;
            }
        }
        this.events.set(event, [...slot, { fn, once, active: true }]);
    }

    off(event: string, fn?: EventListener<TEvent>): void {
        const slot = this.events.get(event);
        if (!slot) {
            return;
        }
        if (!fn) {
            deactivate(slot);
            this.events.delete(event);
            return;
        }
        if (!Array.isArray(slot)) {
            if (slot.fn === fn) {
                slot.active = false;
                this.events.delete(event);
            }
            return;
        }
        const idx = slot.findIndex((entry) => entry.fn === fn);
        if (idx < 0) {
            return;
        }
        slot[idx].active = false;
        if (slot.length === 2) {
            this.events.set(event, slot[1 - idx]);
            return;
        }
        const next = slot.slice();
        next.splice(idx, 1);
        this.events.set(event, next);
    }

    emit(event: string, data: TEvent): void {
        const slot = this.events.get(event);
        if (!slot) {
            return;
        }
        if (!Array.isArray(slot)) {
            if (slot.once) {
                slot.active = false;
                this.events.delete(event);
            }
            slot.fn(data);
            return;
        }
        for (let i = 0; i < slot.length; i++) {
            const entry = slot[i];
            if (!entry.active) {
                continue;
            }
            if (entry.once) {
                this.off(event, entry.fn);
            }
            entry.fn(data);
        }
    }

    clear(): void {
        for (const slot of this.events.values()) {
            deactivate(slot);
        }
        this.events.clear();
    }
}
