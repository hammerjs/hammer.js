export type CssProps = Record<string, string>;

const VENDOR_PREFIXES = ['', '-webkit-'] as const;

function getElementStyle(target: EventTarget | null): CSSStyleDeclaration | null {
    return (target as (EventTarget & { style?: CSSStyleDeclaration }) | null)?.style ?? null;
}

function toKebabCase(prop: string): string {
    if (prop.startsWith('--')) {
        return prop;
    }
    return prop.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`).replace(/^webkit-/, '-webkit-');
}

function resolveCssProp(property: string, value: string): string | undefined {
    const css = globalThis.CSS;
    if (!property || typeof css?.supports !== 'function') {
        return undefined;
    }
    const kebab = toKebabCase(property);
    if (kebab.startsWith('-')) {
        return css.supports(kebab, value) ? kebab : undefined;
    }
    for (const prefix of VENDOR_PREFIXES) {
        const prop = prefix + kebab;
        if (css.supports(prop, value)) {
            return prop;
        }
    }
    return undefined;
}

function restoreProperty(style: CSSStyleDeclaration, prop: string, saved: [string, string]): void {
    const [value, priority] = saved;
    if (value) {
        style.setProperty(prop, value, priority);
    } else {
        style.removeProperty(prop);
    }
}

/**
 * Applies inline CSS properties to an element while tracking original inline values for clean restoration.
 */
export class InlineStyles {
    private _element: EventTarget | null;
    private readonly _saved = new Map<string, [string, string]>();

    constructor(element: EventTarget | null) {
        this._element = element;
    }

    /**
     * Apply inline CSS properties, saving each property's original inline value and priority on first write.
     */
    apply(props: CssProps): void {
        const style = getElementStyle(this._element);
        if (!style) {
            return;
        }
        for (const [key, value] of Object.entries(props)) {
            const prop = resolveCssProp(key, value);
            if (prop) {
                const current = style.getPropertyValue(prop);
                const priority = style.getPropertyPriority(prop);
                if (!this._saved.has(prop)) {
                    this._saved.set(prop, [current, priority]);
                }
                if (current !== value || priority) {
                    style.setProperty(prop, value);
                }
            }
        }
    }

    /**
     * Restore saved inline CSS properties (all, or a single property name) and clear their backup.
     */
    restore(prop?: string): void {
        if (!this._saved.size) {
            return;
        }
        const style = getElementStyle(this._element);
        if (prop !== undefined) {
            const kebab = toKebabCase(prop);
            const candidates = kebab.startsWith('-') ? [kebab] : VENDOR_PREFIXES.map((p) => p + kebab);
            for (const key of candidates) {
                const saved = this._saved.get(key);
                if (saved !== undefined) {
                    if (style) {
                        restoreProperty(style, key, saved);
                    }
                    this._saved.delete(key);
                    break;
                }
            }
            return;
        }
        if (style) {
            for (const [key, saved] of this._saved) {
                restoreProperty(style, key, saved);
            }
        }
        this._saved.clear();
    }

    /**
     * Restore all saved inline CSS properties and release the element reference.
     */
    destroy(): void {
        this.restore();
        this._element = null;
    }
}
