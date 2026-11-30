const nodeContains = typeof Node !== 'undefined' ? Node.prototype.contains : null;
const nodeGetRootNode = typeof Node !== 'undefined' ? Node.prototype.getRootNode : null;

export function isWindow(value: unknown): value is Window {
    return value != null && (value as Window).window === value;
}

/**
 * Get the Window associated with a DOM node or Window (works across iframes and resists DOM clobbering).
 */
export function getWindowForElement(element: EventTarget | null): Window {
    if (isWindow(element)) {
        return element;
    }
    const fallback = (typeof window !== 'undefined' ? window : globalThis) as unknown as Window;
    if (!element || !nodeGetRootNode) {
        return fallback;
    }
    try {
        const root = nodeGetRootNode.call(element as Node, { composed: true });
        const doc = root.nodeType === 9 /* DOCUMENT_NODE */
            ? (root as Document)
            : (element as Node).ownerDocument;
        const view = doc?.defaultView;
        return isWindow(view) ? view : fallback;
    } catch {
        return fallback;
    }
}

/**
 * Check whether `node` is equal to or contained within `parent`
 * (supports HTML, SVG, Shadow DOM hosts, Document, Window, and iframes).
 */
export function hasParent(node: EventTarget | null, parent: EventTarget | null): boolean {
    if (!node || !parent) {
        return false;
    }
    if (node === parent) {
        return true;
    }
    if (!nodeContains || !nodeGetRootNode || isWindow(node)) {
        return false;
    }
    try {
        if (isWindow(parent)) {
            return nodeGetRootNode.call(node as Node, { composed: true }) === parent.document;
        }
        let cur: Node | null = node as Node;
        while (cur) {
            if (nodeContains.call(parent as Node, cur)) {
                return true;
            }
            const root: Node = nodeGetRootNode.call(cur);
            const host = root.nodeType === 11 /* DOCUMENT_FRAGMENT_NODE */ && 'host' in root
                ? (root as ShadowRoot).host
                : null;
            cur = host && host !== cur ? host : null;
        }
        return false;
    } catch {
        return false;
    }
}
