type EventListener<TEvent> = (event: TEvent) => void;

interface ListenerEntry<TEvent> {
    fn: EventListener<TEvent>;
    once: boolean;
    active: boolean;
}

/**
 * Lightweight, zero-allocation-on-emit event emitter supporting `{ once: true }`
 * and re-entrancy-safe copy-on-write dispatch.
 */
export class EventEmitter<TEvent = unknown> {
    private readonly events = new Map<string, ListenerEntry<TEvent>[]>();

    has(event: string): boolean {
        return this.events.has(event);
    }

    on(event: string, fn: EventListener<TEvent>, options?: { once?: boolean }): void {
        const once = Boolean(options?.once);
        const list = this.events.get(event);
        if (!list) {
            this.events.set(event, [{ fn, once, active: true }]);
            return;
        }
        const existing = list.find((entry) => entry.fn === fn);
        if (existing) {
            existing.once = once;
            return;
        }
        this.events.set(event, [...list, { fn, once, active: true }]);
    }

    off(event: string, fn?: EventListener<TEvent>): void {
        const list = this.events.get(event);
        if (!list) {
            return;
        }
        if (!fn) {
            for (const entry of list) {
                entry.active = false;
            }
            this.events.delete(event);
            return;
        }
        const idx = list.findIndex((entry) => entry.fn === fn);
        if (idx < 0) {
            return;
        }
        list[idx].active = false;
        if (list.length === 1) {
            this.events.delete(event);
            return;
        }
        const next = list.slice();
        next.splice(idx, 1);
        this.events.set(event, next);
    }

    emit(event: string, data: TEvent): void {
        const list = this.events.get(event);
        if (!list) {
            return;
        }
        for (let i = 0; i < list.length; i++) {
            const entry = list[i];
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
        for (const list of this.events.values()) {
            for (const entry of list) {
                entry.active = false;
            }
        }
        this.events.clear();
    }
}
