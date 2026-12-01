export interface EventListenerOptions {
    /** Automatically remove the listener after it fires once for each bound event name. @default false */
    once?: boolean;
}

export type EventListener<TEvent> = (event: TEvent) => void;

function splitEvents(events: string): string[] {
    const trimmed = events.trim();
    return trimmed ? trimmed.split(/\s+/) : [];
}

/**
 * Lightweight, re-entrancy-safe event emitter supporting space-separated event names and `{ once: true }`.
 */
export class EventEmitter<TEvent = unknown> {
    private readonly _handlers = new Map<string, Map<EventListener<TEvent>, boolean>>();

    has(event: string): boolean {
        return Boolean(this._handlers.get(event)?.size);
    }

    on(events: string, handler: EventListener<TEvent>, options?: EventListenerOptions): void {
        const once = Boolean(options?.once);
        const handlers = this._handlers;
        for (const event of splitEvents(events)) {
            let bucket = handlers.get(event);
            if (!bucket) {
                bucket = new Map();
                handlers.set(event, bucket);
            }
            bucket.set(handler, once);
        }
    }

    off(events: string, handler?: EventListener<TEvent>): void {
        const handlers = this._handlers;
        for (const event of splitEvents(events)) {
            if (!handler) {
                handlers.delete(event);
            } else {
                const bucket = handlers.get(event);
                if (bucket?.delete(handler) && !bucket.size) {
                    handlers.delete(event);
                }
            }
        }
    }

    emit(event: string, data: TEvent): void {
        const handlers = this._handlers;
        const bucket = handlers.get(event);
        if (!bucket?.size) {
            return;
        }
        if (bucket.size === 1) {
            for (const [handler, once] of bucket) {
                if (once) {
                    handlers.delete(event);
                }
                handler(data);
                return;
            }
        }
        for (const handler of Array.from(bucket.keys())) {
            const curBucket = handlers.get(event);
            if (!curBucket) {
                break;
            }
            const curOnce = curBucket.get(handler);
            if (curOnce === undefined) {
                continue;
            }
            if (curOnce) {
                curBucket.delete(handler);
                if (!curBucket.size) {
                    handlers.delete(event);
                }
            }
            handler(data);
        }
    }

    clear(): void {
        this._handlers.clear();
    }
}
