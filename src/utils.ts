const VENDOR_PREFIXES = ['', 'webkit'] as const;

/**
 * If the argument is an array, execute `context[fn](item)` on each entry.
 */
export function invokeArrayArg<TContext extends Record<string, any>>(
    arg: unknown,
    fn: keyof TContext,
    context: TContext,
): boolean {
    if (Array.isArray(arg)) {
        for (const item of arg) {
            context[fn](item);
        }
        return true;
    }
    return false;
}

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
 * Split a string on whitespace.
 */
export function splitStr(str: string): string[] {
    const trimmed = str.trim();
    return trimmed ? trimmed.split(/\s+/) : [];
}

/**
 * Resolve an unprefixed or WebKit-prefixed property name on `obj`.
 */
export function prefixed(obj: object, property: string): string | undefined {
    if (!property) {
        return undefined;
    }
    const camelProp = property[0].toUpperCase() + property.slice(1);
    for (const prefix of VENDOR_PREFIXES) {
        const prop = prefix ? prefix + camelProp : property;
        if (prop in obj) {
            return prop;
        }
    }
    return undefined;
}

let _uniqueId = 1;

/**
 * Get a monotonically increasing unique numeric ID.
 */
export function uniqueId(): number {
    return _uniqueId++;
}

/**
 * Copy only defined keys (`value !== undefined`) from `source` onto `target`.
 */
export function assignDefined<T extends object>(target: T, source: Partial<T>): T {
    for (const [key, value] of Object.entries(source)) {
        if (value !== undefined) {
            (target as Record<string, unknown>)[key] = value;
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
