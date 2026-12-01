/**
 * Evaluate a boolean or predicate callback without allocating argument arrays.
 */
export function isEnabled<TContext, TFrame = undefined>(
    option: boolean | ((context: TContext, frame?: TFrame) => boolean) | undefined,
    context: TContext,
    frame?: TFrame,
): boolean {
    return Boolean(typeof option === 'function' ? option.call(context, context, frame) : option);
}

/**
 * Copy all defined own properties from `source` onto `target` in place.
 */
export function assignDefined<T extends object>(target: T, source?: Partial<T>): T {
    if (!source) {
        return target;
    }
    for (const key in source) {
        if (key === '__proto__' || !Object.hasOwn(source, key)) {
            continue;
        }
        const value = source[key];
        if (value !== undefined) {
            target[key] = value as T[Extract<keyof T, string>];
        }
    }
    return target;
}
