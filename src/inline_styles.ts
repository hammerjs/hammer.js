import { supportsCss } from './utils.ts';

/** Map of inline CSS property names (camelCase or kebab-case) to values. */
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
        return supportsCss(kebab, value) ? kebab : undefined;
    }
    for (const prefix of VENDOR_PREFIXES) {
        const prop = prefix + kebab;
        if (supportsCss(prop, value)) {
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
    private style: CSSStyleDeclaration | null;
    private readonly saved = new Map<string, [string, string]>();

    constructor(element: EventTarget) {
        this.style = (element as EventTarget & { style?: CSSStyleDeclaration }).style ?? null;
    }

    /**
     * Set a single already-resolved CSS property, saving its original inline value and priority on first write.
     */
    set(prop: string, value: string): void {
        const style = this.style;
        if (!style) {
            return;
        }
        const current = style.getPropertyValue(prop);
        const priority = style.getPropertyPriority(prop);
        if (!this.saved.has(prop)) {
            this.saved.set(prop, [current, priority]);
        }
        if (current !== value || priority) {
            style.setProperty(prop, value);
        }
    }

    /**
     * Apply inline CSS properties, saving each property's original inline value and priority on first write.
     */
    apply(props: Readonly<CssProps>): void {
        if (!this.style) {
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
     * Restore saved inline CSS properties (all, or a single already-resolved property name) and clear their backup.
     */
    restore(prop?: string): void {
        const style = this.style;
        if (!style || !this.saved.size) {
            return;
        }
        if (prop !== undefined) {
            const saved = this.saved.get(prop);
            if (saved !== undefined) {
                restoreProperty(style, prop, saved);
                this.saved.delete(prop);
            }
            return;
        }
        for (const [key, saved] of this.saved) {
            restoreProperty(style, key, saved);
        }
        this.saved.clear();
    }

    /**
     * Restore all saved inline CSS properties and release the style reference.
     */
    destroy(): void {
        this.restore();
        this.style = null;
    }
}
