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
 * Resolve the deepest DOM target within `managerElement`, supporting Shadow DOM retargeting and slots.
 */
export function resolveEventTarget(srcEvent: PointerEvent | FocusEvent, managerElement: EventTarget): EventTarget {
    let target = srcEvent.target;
    if (!target || isWindow(target)) {
        return managerElement;
    }
    let path: EventTarget[] | undefined;
    if ((target as Element).shadowRoot) {
        path = srcEvent.composedPath();
        target = path[0] || target;
    }
    if (target === managerElement) {
        return managerElement;
    }
    if (isWindow(managerElement)) {
        return (target as Node).getRootNode({ composed: true }) === managerElement.document ? target : managerElement;
    }
    for (let cur: Node | null = target as Node; cur; ) {
        if ((managerElement as Node).contains(cur)) {
            return target;
        }
        const root = cur.getRootNode();
        cur = root.nodeType === 11 /* DOCUMENT_FRAGMENT_NODE */
            ? (root as ShadowRoot).host ?? null
            : null;
    }
    if ((managerElement as Node).getRootNode().nodeType === 11) {
        const composed = path ?? srcEvent.composedPath();
        if (composed.includes(managerElement)) {
            return target;
        }
    }
    return managerElement;
}
