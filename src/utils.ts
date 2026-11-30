/**
 * Evaluate a boolean or predicate callback without allocating argument arrays.
 */
export function isEnabled<TContext, TFrame = undefined>(
    option: boolean | ((context: TContext, frame?: TFrame) => boolean) | undefined,
    context: TContext,
    frame?: TFrame,
): boolean {
    if (typeof option === 'function') {
        return Boolean(option.call(context, context, frame));
    }
    return Boolean(option);
}

/**
 * Copy all defined own properties from `source` onto `target` in place.
 */
export function assignDefined<T extends object>(target: T, source?: Partial<T>): T {
    if (source) {
        for (const key in source) {
            if (Object.hasOwn(source, key)) {
                const value = source[key];
                if (value !== undefined) {
                    (target as Record<string, unknown>)[key] = value;
                }
            }
        }
    }
    return target;
}

/**
 * Return a monotonic high-resolution timestamp in milliseconds (`performance.now()` with `Date.now()` fallback).
 */
export function now(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
}
