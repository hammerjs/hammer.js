/**
 * Evaluate a boolean or function returning a boolean (using `args[0]` as `this`).
 */
export function boolOrFn(val: unknown, args?: unknown[]): boolean {
    if (typeof val === 'function') {
        return Boolean(val.apply(args?.[0], args));
    }
    return Boolean(val);
}

/**
 * Return a shallow copy of `source` with `undefined` values omitted.
 */
export function filterUndefined<T extends object>(source?: Partial<T>): Partial<T> {
    const result: Record<string, unknown> = {};
    if (source) {
        for (const [key, value] of Object.entries(source)) {
            if (value !== undefined) {
                result[key] = value;
            }
        }
    }
    return result as Partial<T>;
}

/**
 * Return a monotonic high-resolution timestamp in milliseconds (`performance.now()` with `Date.now()` fallback).
 */
export function now(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
}
