function isWindow(value: unknown): value is Window {
    return value != null && (value as Window).window === value;
}

/**
 * Get the Window associated with a DOM node or Window (works across iframes).
 */
export function getWindowForElement(element: EventTarget | null): Window {
    if (isWindow(element)) {
        return element;
    }
    return ((element as Node | null)?.ownerDocument ?? (element as Document | null))?.defaultView ?? window;
}

/**
 * Check whether `node` is equal to or contained within `parent`
 * (supports HTML, SVG, Shadow DOM hosts, Document, Window, and iframes).
 */
function hasParent(node: EventTarget | null, parent: EventTarget | null): boolean {
    if (!node || !parent) {
        return false;
    }
    if (node === parent) {
        return true;
    }
    if (isWindow(node) || typeof (node as Node).getRootNode !== 'function') {
        return false;
    }
    if (isWindow(parent)) {
        return (node as Node).getRootNode({ composed: true }) === parent.document;
    }
    if (typeof (parent as Node).contains !== 'function') {
        return false;
    }
    let cur: Node | null = node as Node;
    while (cur) {
        if ((parent as Node).contains(cur)) {
            return true;
        }
        const root = cur.getRootNode();
        cur = root.nodeType === 11 /* DOCUMENT_FRAGMENT_NODE */
            ? (root as ShadowRoot).host ?? null
            : null;
    }
    return false;
}

/**
 * Resolve the deepest DOM target within `managerElement`, supporting Shadow DOM retargeting and slots.
 */
export function resolveEventTarget(srcEvent: PointerEvent | FocusEvent, managerElement: EventTarget): EventTarget {
    let srcEventTarget = srcEvent.target;
    if (isWindow(srcEventTarget)) {
        return managerElement;
    }
    let path: EventTarget[] | undefined;
    if (!srcEventTarget || (srcEventTarget as Element).shadowRoot) {
        path = srcEvent.composedPath?.();
        srcEventTarget = path?.[0] || srcEventTarget;
    }
    if (
        srcEventTarget && srcEventTarget !== managerElement && (
            hasParent(srcEventTarget, managerElement) ||
            (path ?? ((managerElement as Node).getRootNode?.().nodeType === 11 ? srcEvent.composedPath?.() : undefined))?.includes(managerElement)
        )
    ) {
        return srcEventTarget;
    }
    return managerElement;
}
