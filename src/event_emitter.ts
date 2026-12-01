export type EventListener<TEvent> = (event: TEvent) => void;

interface ListenerEntry<TEvent> {
    _fn: EventListener<TEvent>;
    _once: boolean;
    _active: boolean;
}

type EventSlot<TEvent> = ListenerEntry<TEvent> | ListenerEntry<TEvent>[];

const WHITESPACE_RE = /\s+/;

function deactivate<TEvent>(slot: EventSlot<TEvent>): void {
    if (Array.isArray(slot)) {
        for (const entry of slot) {
            entry._active = false;
        }
    } else {
        slot._active = false;
    }
}

/**
 * Lightweight, zero-allocation-on-emit event emitter supporting space-separated event names,
 * `{ once: true }`, and re-entrancy-safe copy-on-write dispatch.
 */
export class EventEmitter<TEvent = unknown> {
    private readonly _events = new Map<string, EventSlot<TEvent>>();

    has(event: string): boolean {
        return this._events.has(event);
    }

    on(events: string, handler: EventListener<TEvent>, options?: { once?: boolean }): void {
        const trimmed = events.trim();
        if (!trimmed) {
            return;
        }
        const once = Boolean(options?.once);
        if (!WHITESPACE_RE.test(trimmed)) {
            this._add(trimmed, handler, once);
            return;
        }
        for (const event of trimmed.split(WHITESPACE_RE)) {
            this._add(event, handler, once);
        }
    }

    off(events: string, handler?: EventListener<TEvent>): void {
        const trimmed = events.trim();
        if (!trimmed) {
            return;
        }
        if (!WHITESPACE_RE.test(trimmed)) {
            this._remove(trimmed, handler);
            return;
        }
        for (const event of trimmed.split(WHITESPACE_RE)) {
            this._remove(event, handler);
        }
    }

    emit(event: string, data: TEvent): void {
        const slot = this._events.get(event);
        if (!slot) {
            return;
        }
        if (!Array.isArray(slot)) {
            if (slot._once) {
                slot._active = false;
                this._events.delete(event);
            }
            slot._fn(data);
            return;
        }
        for (let i = 0; i < slot.length; i++) {
            const entry = slot[i];
            if (!entry._active) {
                continue;
            }
            if (entry._once) {
                this._remove(event, entry._fn);
            }
            entry._fn(data);
        }
    }

    clear(): void {
        for (const slot of this._events.values()) {
            deactivate(slot);
        }
        this._events.clear();
    }

    private _add(event: string, _fn: EventListener<TEvent>, _once: boolean): void {
        const slot = this._events.get(event);
        if (!slot) {
            this._events.set(event, { _fn, _once, _active: true });
            return;
        }
        if (!Array.isArray(slot)) {
            if (slot._fn === _fn) {
                slot._once = _once;
            } else {
                this._events.set(event, [slot, { _fn, _once, _active: true }]);
            }
            return;
        }
        for (let i = 0; i < slot.length; i++) {
            if (slot[i]._fn === _fn) {
                slot[i]._once = _once;
                return;
            }
        }
        this._events.set(event, [...slot, { _fn, _once, _active: true }]);
    }

    private _remove(event: string, fn?: EventListener<TEvent>): void {
        const slot = this._events.get(event);
        if (!slot) {
            return;
        }
        if (!fn) {
            deactivate(slot);
            this._events.delete(event);
            return;
        }
        if (!Array.isArray(slot)) {
            if (slot._fn === fn) {
                slot._active = false;
                this._events.delete(event);
            }
            return;
        }
        const idx = slot.findIndex((entry) => entry._fn === fn);
        if (idx < 0) {
            return;
        }
        slot[idx]._active = false;
        if (slot.length === 2) {
            this._events.set(event, slot[1 - idx]);
            return;
        }
        const next = slot.slice();
        next.splice(idx, 1);
        this._events.set(event, next);
    }
}
