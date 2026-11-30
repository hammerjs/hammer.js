const nodeContains = typeof Node !== 'undefined' ? Node.prototype.contains : null;
const nodeGetRootNode = typeof Node !== 'undefined' ? Node.prototype.getRootNode : null;

function isWindow(value: unknown): value is Window {
    return value != null && typeof value === 'object' && (value as Window).window === value;
}

/**
 * Get the Window associated with a DOM node or Window (works across iframes and resists DOM clobbering).
 */
export function getWindowForElement(element: unknown): Window {
    if (isWindow(element)) {
        return element;
    }
    const fallback = (typeof window !== 'undefined' ? window : globalThis) as unknown as Window;
    if (!element || typeof element !== 'object' || !nodeGetRootNode) {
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
export function hasParent(node: unknown, parent: unknown): boolean {
    if (!node || !parent) {
        return false;
    }
    if (node === parent) {
        return true;
    }
    if (!nodeContains || !nodeGetRootNode || typeof node !== 'object') {
        return false;
    }
    try {
        if (isWindow(parent)) {
            return nodeGetRootNode.call(node as Node, { composed: true }) === parent.document;
        }
        if (typeof parent !== 'object') {
            return false;
        }
        let cur: Node | null = node as Node;
        while (cur) {
            if (nodeContains.call(parent as Node, cur)) {
                return true;
            }
            const root: Node = nodeGetRootNode.call(cur);
            cur = root !== cur && root.nodeType === 11 /* DOCUMENT_FRAGMENT_NODE */ && 'host' in root
                ? (root as ShadowRoot).host
                : null;
        }
        return false;
    } catch {
        return false;
    }
}
