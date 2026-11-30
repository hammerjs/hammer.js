export type CssProps = Record<string, string>;

const VENDOR_PREFIXES = ['', '-webkit-'] as const;

function toKebabCase(prop: string): string {
    if (prop.startsWith('--')) {
        return prop;
    }
    return prop.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`).replace(/^webkit-/, '-webkit-');
}

function resolveCssProp(property: string, value: string): string | undefined {
    const kebab = toKebabCase(property);
    if (kebab.startsWith('-')) {
        return CSS.supports(kebab, value) ? kebab : undefined;
    }
    for (const prefix of VENDOR_PREFIXES) {
        const prop = prefix + kebab;
        if (CSS.supports(prop, value)) {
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
    private _style: CSSStyleDeclaration | null;
    private readonly _saved = new Map<string, [string, string]>();

    constructor(element: EventTarget | null) {
        this._style = (element as (EventTarget & { style?: CSSStyleDeclaration }) | null)?.style ?? null;
    }

    /**
     * Set a single already-resolved CSS property, saving its original inline value and priority on first write.
     */
    set(prop: string, value: string): void {
        const style = this._style;
        if (!style) {
            return;
        }
        const current = style.getPropertyValue(prop);
        const priority = style.getPropertyPriority(prop);
        if (!this._saved.has(prop)) {
            this._saved.set(prop, [current, priority]);
        }
        if (current !== value || priority) {
            style.setProperty(prop, value);
        }
    }

    /**
     * Apply inline CSS properties, saving each property's original inline value and priority on first write.
     */
    apply(props: CssProps): void {
        if (!this._style) {
            return;
        }
        for (const [key, value] of Object.entries(props)) {
            const prop = resolveCssProp(key, value);
            if (prop) {
                this.set(prop, value);
            }
        }
    }

    /**
     * Restore saved inline CSS properties (all, or a single property name) and clear their backup.
     */
    restore(prop?: string): void {
        const style = this._style;
        if (!style || !this._saved.size) {
            return;
        }
        if (prop !== undefined) {
            const kebab = toKebabCase(prop);
            if (kebab.startsWith('-')) {
                const saved = this._saved.get(kebab);
                if (saved !== undefined) {
                    restoreProperty(style, kebab, saved);
                    this._saved.delete(kebab);
                }
                return;
            }
            for (const prefix of VENDOR_PREFIXES) {
                const key = prefix + kebab;
                const saved = this._saved.get(key);
                if (saved !== undefined) {
                    restoreProperty(style, key, saved);
                    this._saved.delete(key);
                    return;
                }
            }
            return;
        }
        for (const [key, saved] of this._saved) {
            restoreProperty(style, key, saved);
        }
        this._saved.clear();
    }

    /**
     * Restore all saved inline CSS properties and release the style reference.
     */
    destroy(): void {
        this.restore();
        this._style = null;
    }
}
