const VENDOR_PREFIXES = ['', 'webkit'] as const;

type Getter<TThis, TResult> = (this: TThis) => TResult;

function getPrototypeGetter<TThis, TResult>(
    proto: object | null | undefined,
    prop: string,
): Getter<TThis, TResult> | null {
    if (!proto) {
        return null;
    }
    const desc = Object.getOwnPropertyDescriptor(proto, prop);
    return typeof desc?.get === 'function' ? (desc.get as Getter<TThis, TResult>) : null;
}

// Cache native WebIDL prototype getters so DOM clobbering via [LegacyOverrideBuiltIns]
// (e.g. <img name="defaultView"> or <form><input name="parentNode">) cannot hijack traversal.
const getNodeType = getPrototypeGetter<Node, number>(
    typeof Node !== 'undefined' ? Node.prototype : null,
    'nodeType',
);
const getParentNode = getPrototypeGetter<Node, Node | null>(
    typeof Node !== 'undefined' ? Node.prototype : null,
    'parentNode',
);
const getOwnerDocument = getPrototypeGetter<Node, Document | null>(
    typeof Node !== 'undefined' ? Node.prototype : null,
    'ownerDocument',
);
const getElementAssignedSlot = getPrototypeGetter<Element, HTMLSlotElement | null>(
    typeof Element !== 'undefined' ? Element.prototype : null,
    'assignedSlot',
);
const getTextAssignedSlot = getPrototypeGetter<Text, HTMLSlotElement | null>(
    typeof Text !== 'undefined' ? Text.prototype : null,
    'assignedSlot',
);
const getShadowHost = getPrototypeGetter<ShadowRoot, Element>(
    typeof ShadowRoot !== 'undefined' ? ShadowRoot.prototype : null,
    'host',
);
const getDocumentDefaultView = getPrototypeGetter<Document, Window | null>(
    typeof Document !== 'undefined' ? Document.prototype : null,
    'defaultView',
);

function isWindowLike(value: unknown): value is Window {
    return value != null && typeof value === 'object' && (value as Window).window === value;
}

function readNativeNodeType(node: unknown): number | null {
    if (!getNodeType || !node || typeof node !== 'object') {
        return null;
    }
    try {
        return getNodeType.call(node as Node);
    } catch {
        return null;
    }
}

function getNextParent(node: unknown): unknown {
    const nativeType = readNativeNodeType(node);
    if (nativeType !== null) {
        const domNode = node as Node;
        if (nativeType === 1 /* ELEMENT_NODE */ && getElementAssignedSlot) {
            const slot = getElementAssignedSlot.call(domNode as Element);
            if (slot) {
                return slot;
            }
        } else if (nativeType === 3 /* TEXT_NODE */ && getTextAssignedSlot) {
            const slot = getTextAssignedSlot.call(domNode as Text);
            if (slot) {
                return slot;
            }
        }
        if (getParentNode) {
            const parent = getParentNode.call(domNode);
            if (parent) {
                return parent;
            }
        }
        if (nativeType === 11 /* DOCUMENT_FRAGMENT_NODE */ && getShadowHost) {
            try {
                return getShadowHost.call(domNode as ShadowRoot);
            } catch {
                return null;
            }
        }
        if (nativeType === 9 /* DOCUMENT_NODE */ && getDocumentDefaultView) {
            return getDocumentDefaultView.call(domNode as Document);
        }
        return null;
    }

    // Fallback for plain synthetic/mock objects in unit tests
    const mock = node as {
        assignedSlot?: unknown;
        parentNode?: unknown;
        nodeType?: number;
        host?: unknown;
        defaultView?: unknown;
    };
    return mock.assignedSlot ||
        mock.parentNode ||
        (mock.nodeType === 11 && mock.host) ||
        (mock.nodeType === 9 && mock.defaultView) ||
        null;
}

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
 * Find if `node` is equal to or inside `parent` (traversing slots, Shadow DOM, and document -> window).
 */
export function hasParent(node: unknown, parent: unknown): boolean {
    let cur = node;
    let steps = 0;
    while (cur) {
        if (cur === parent) {
            return true;
        }
        if (isWindowLike(cur)) {
            return false;
        }
        if (++steps > 10000) {
            return false;
        }
        cur = getNextParent(cur);
    }
    return false;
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
 * Get the Window object associated with an EventTarget / DOM node (immune to DOM clobbering).
 */
export function getWindowForElement(element: unknown): Window {
    if (isWindowLike(element)) {
        return element;
    }
    const fallback = (typeof window !== 'undefined' ? window : globalThis) as unknown as Window;
    const nativeType = readNativeNodeType(element);
    if (nativeType !== null) {
        const doc = nativeType === 9 /* DOCUMENT_NODE */
            ? (element as Document)
            : getOwnerDocument?.call(element as Node);
        if (doc && getDocumentDefaultView) {
            const view = getDocumentDefaultView.call(doc);
            if (view) {
                return view;
            }
        }
        return fallback;
    }
    const mock = element as { ownerDocument?: { defaultView?: Window }; defaultView?: Window } | null;
    const doc = mock?.ownerDocument || mock;
    return doc?.defaultView || fallback;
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
