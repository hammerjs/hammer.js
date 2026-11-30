export type CssProps = Record<string, string>;

const VENDOR_PREFIXES = ['', '-webkit-'] as const;

function getElementStyle(target: EventTarget | null): CSSStyleDeclaration | null {
    return (target as (EventTarget & { style?: CSSStyleDeclaration }) | null)?.style ?? null;
}

function toKebabCase(prop: string): string {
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

/**
 * Applies inline CSS properties to an element while tracking original inline values for clean restoration.
 */
export class InlineStyles {
    private readonly _element: EventTarget | null;
    private readonly _saved = new Map<string, string>();

    constructor(element: EventTarget | null) {
        this._element = element;
    }

    /**
     * Apply inline CSS properties, saving each property's original inline value on first write.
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
                if (!this._saved.has(prop)) {
                    this._saved.set(prop, current);
                }
                if (current !== value) {
                    style.setProperty(prop, value);
                }
            }
        }
    }

    /**
     * Restore all saved inline CSS properties and clear the backup.
     */
    restore(): void {
        if (!this._saved.size) {
            return;
        }
        const style = getElementStyle(this._element);
        if (style) {
            for (const [prop, value] of this._saved) {
                style.setProperty(prop, value);
            }
        }
        this._saved.clear();
    }
}
