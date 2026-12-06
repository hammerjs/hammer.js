var VENDOR_PREFIXES = ['', 'webkit', 'Moz', 'MS', 'ms', 'o'];
/** @type {'function'} */
var TYPE_FUNCTION = 'function';

var TEST_ELEMENT = typeof document.createElement === TYPE_FUNCTION ? document.createElement('div') : {};

var abs = Math.abs;
var hasOwn = Object.prototype.hasOwnProperty;

var SUPPORT_PASSIVE_EVENTS = (function() {
    var supported = false;
    if (typeof window.addEventListener === TYPE_FUNCTION) {
        try {
            var opts = Object.defineProperty({}, 'passive', {
                get: function() {
                    supported = true;
                    return false;
                }
            });
            window.addEventListener('testpassive', null, opts);
            window.removeEventListener('testpassive', null, opts);
        } catch (e) {}
    }
    return supported;
})();

var PASSIVE_LISTENER_OPTIONS = SUPPORT_PASSIVE_EVENTS ? {passive: true} : false;
var NON_PASSIVE_LISTENER_OPTIONS = SUPPORT_PASSIVE_EVENTS ? {passive: false} : false;

/**
 * set a timeout with a given scope
 * @param {() => void} fn
 * @param {number} timeout
 * @param {unknown} context
 * @returns {number}
 */
function setTimeoutContext(fn, timeout, context) {
    return setTimeout(bindFn(fn, context), timeout);
}

/**
 * if the argument is an array, we want to execute the fn on each entry
 * if it aint an array we don't want to do a thing.
 * this is used by all the methods that accept a single and array argument.
 * @param {unknown} arg
 * @param {string} fn
 * @param {Record<string, any>} context
 * @returns {arg is any[]}
 */
function invokeArrayArg(arg, fn, context) {
    if (Array.isArray(arg)) {
        each(arg, context[fn], context);
        return true;
    }
    return false;
}

/**
 * walk objects and arrays
 * @param {ArrayLike<any>|Record<string, any>|null|undefined} obj
 * @param {(value: any, key: any, obj: any) => void} iterator
 * @param {unknown} [context]
 */
function each(obj, iterator, context) {
    var i;

    if (!obj) {
        return;
    }

    var target = /** @type {any} */ (obj);
    if (typeof target.forEach === TYPE_FUNCTION) {
        target.forEach(iterator, context);
    } else if (target.length !== undefined) {
        i = 0;
        while (i < target.length) {
            iterator.call(context, target[i], i, target);
            i++;
        }
    } else {
        for (i in target) {
            hasOwn.call(target, i) && iterator.call(context, target[i], i, target);
        }
    }
}

/**
 * wrap a method with a deprecation warning
 * @template {Function} T
 * @param {T} method
 * @param {string} name
 * @param {string} message
 * @returns {T} A new function wrapping the supplied method.
 */
function deprecate(method, name, message) {
    var deprecationMessage = 'DEPRECATED METHOD: ' + name + '\n' + message;
    return /** @type {T} */ (/** @type {unknown} */ (function() {
        var con = window.console;
        var log = con && (con.warn || con.log);
        if (log) {
            log.call(con, deprecationMessage);
        }
        return method.apply(this, arguments);
    }));
}

/**
 * extend object.
 * means that properties in dest will be overwritten by the ones in src.
 * @template {Record<string, any>} T
 * @param {T} target
 * @param {...(Record<string, any>|null|undefined)} sources
 * @returns {T} target
 */
var assign = typeof Object.assign === TYPE_FUNCTION ? Object.assign : function assign(target) {
    if (target === undefined || target === null) {
        throw new TypeError('Cannot convert undefined or null to object');
    }

    var output = Object(target);
    for (var index = 1; index < arguments.length; index++) {
        var source = arguments[index];
        if (source !== undefined && source !== null) {
            for (var nextKey in source) {
                if (hasOwn.call(source, nextKey)) {
                    output[nextKey] = source[nextKey];
                }
            }
        }
    }
    return output;
};

/**
 * copy own enumerable properties from `src` to `dest`, skipping defined keys when `merge` is true
 * @template {Record<string, any>} T
 * @param {T} dest
 * @param {Record<string, any>} src
 * @param {boolean} [merge=false]
 * @returns {T}
 */
function extendObj(dest, src, merge) {
    var target = /** @type {Record<string, any>} */ (dest);
    var keys = Object.keys(src);
    var i = 0;
    while (i < keys.length) {
        if (!merge || target[keys[i]] === undefined) {
            target[keys[i]] = src[keys[i]];
        }
        i++;
    }
    return dest;
}

/**
 * extend object.
 * means that properties in dest will be overwritten by the ones in src.
 * @deprecated Use `assign`.
 * @template {Record<string, any>} T
 * @param {T} dest
 * @param {Record<string, any>} src
 * @param {boolean} [merge=false]
 * @returns {T} dest
 */
var extend = deprecate(function extend(dest, src, merge) {
    return extendObj(dest, src, merge);
}, 'extend', 'Use `assign`.');

/**
 * merge the values from src in the dest.
 * means that properties that exist in dest will not be overwritten by src
 * @deprecated Use `assign`.
 * @template {Record<string, any>} T
 * @param {T} dest
 * @param {Record<string, any>} src
 * @returns {T} dest
 */
var merge = deprecate(function merge(dest, src) {
    return extendObj(dest, src, true);
}, 'merge', 'Use `assign`.');

/**
 * simple class inheritance
 * @param {Function} child
 * @param {Function} base
 * @param {Record<string, any>} [properties]
 */
function inherit(child, base, properties) {
    var baseP = base.prototype,
        childP;

    childP = child.prototype = Object.create(baseP);
    childP.constructor = child;
    childP._super = baseP;

    if (properties) {
        assign(childP, properties);
    }
}

/**
 * simple function bind
 * @template {Function} T
 * @param {T} fn
 * @param {unknown} context
 * @returns {T}
 */
function bindFn(fn, context) {
    return fn.bind(context);
}

/**
 * let a boolean value also be a function that must return a boolean
 * the first item in args will be used as the context
 * @param {boolean|((...args: any[]) => boolean)} val
 * @param {any[]} args
 * @returns {boolean}
 */
function boolOrFn(val, args) {
    return typeof val === TYPE_FUNCTION
        ? /** @type {(...args: any[]) => boolean} */ (val).apply(args[0], args)
        : /** @type {boolean} */ (val);
}

/**
 * add or remove multiple space-separated DOM event listeners at once
 * @param {EventTarget} target
 * @param {string} types
 * @param {EventListener} handler
 * @param {ListenerOptions|undefined} options
 * @param {'addEventListener'|'removeEventListener'} method
 */
function toggleEventListeners(target, types, handler, options, method) {
    each(splitStr(types), function(type) {
        target[method](type, handler, options || false);
    });
}

/**
 * addEventListener with multiple events at once
 * @param {EventTarget} target
 * @param {string} types
 * @param {EventListener} handler
 * @param {ListenerOptions} [options=false]
 */
function addEventListeners(target, types, handler, options) {
    toggleEventListeners(target, types, handler, options, 'addEventListener');
}

/**
 * removeEventListener with multiple events at once
 * @param {EventTarget} target
 * @param {string} types
 * @param {EventListener} handler
 * @param {ListenerOptions} [options=false]
 */
function removeEventListeners(target, types, handler, options) {
    toggleEventListeners(target, types, handler, options, 'removeEventListener');
}

/**
 * read a native DOM prototype accessor getter safely (immune to form/document named-property clobbering)
 * @param {any} ctor
 * @param {string} prop
 * @returns {((this: any) => any)|null}
 */
function getNativeGetter(ctor, prop) {
    var desc = ctor && ctor.prototype && Object.getOwnPropertyDescriptor(ctor.prototype, prop);
    return (desc && typeof desc.get === TYPE_FUNCTION) ? desc.get : null;
}

var NATIVE_NODE_TYPE = getNativeGetter(window.Node, 'nodeType');
var NATIVE_PARENT_NODE = getNativeGetter(window.Node, 'parentNode');
var NATIVE_OWNER_DOCUMENT = getNativeGetter(window.Node, 'ownerDocument');
var NATIVE_ASSIGNED_SLOT = getNativeGetter(window.Element, 'assignedSlot');
var NATIVE_DEFAULT_VIEW = getNativeGetter(window.Document, 'defaultView');
var NATIVE_VISIBILITY_STATE = getNativeGetter(window.Document, 'visibilityState');
var NATIVE_SHADOW_HOST = getNativeGetter(window.ShadowRoot, 'host');
var NATIVE_HTML_STYLE = getNativeGetter(window.HTMLElement, 'style');
var NATIVE_IS_CONNECTED = getNativeGetter(window.Node, 'isConnected');
var NATIVE_GET_ROOT_NODE = (window.Node && window.Node.prototype &&
    typeof window.Node.prototype.getRootNode === TYPE_FUNCTION) ? window.Node.prototype.getRootNode : null;

/**
 * read a DOM property via its native prototype getter when available, falling back to direct access for mocks
 * @param {any} obj
 * @param {((this: any) => any)|null} getter
 * @param {string} prop
 * @returns {any}
 */
function readDomProp(obj, getter, prop) {
    if (getter) {
        try {
            return getter.call(obj);
        } catch (e) {}
    }
    return obj[prop];
}

/**
 * safely read a CSSStyleDeclaration from an element (immune to `<form><input name="style">` clobbering)
 * @param {EventTarget|null|undefined} el
 * @returns {CSSStyleDeclaration|null}
 */
function getElementStyle(el) {
    if (!el) {
        return null;
    }
    var style = readDomProp(el, NATIVE_HTML_STYLE, 'style');
    return (style && typeof style.getPropertyValue === TYPE_FUNCTION) ? style : null;
}

/**
 * find if a node is in the given parent
 * @param {EventTarget|null} node
 * @param {EventTarget} parent
 * @returns {boolean} found
 */
function hasParent(node, parent) {
    /** @type {any} */
    var cur = node;
    while (cur) {
        if (cur === parent) {
            return true;
        }
        if (cur.window === cur) {
            return false;
        }
        var nodeType = readDomProp(cur, NATIVE_NODE_TYPE, 'nodeType');
        if (nodeType === 9 /* Node.DOCUMENT_NODE */) {
            cur = readDomProp(cur, NATIVE_DEFAULT_VIEW, 'defaultView');
        } else if (nodeType === 11 /* Node.DOCUMENT_FRAGMENT_NODE */) {
            cur = readDomProp(cur, NATIVE_SHADOW_HOST, 'host');
        } else {
            cur = (nodeType === 1 ? readDomProp(cur, NATIVE_ASSIGNED_SLOT, 'assignedSlot') : cur.assignedSlot) ||
                readDomProp(cur, NATIVE_PARENT_NODE, 'parentNode');
        }
    }
    return false;
}

/**
 * check whether an event's composed path crosses a target mounted inside a ShadowRoot
 * @param {EventTarget|null|undefined} target
 * @param {Event} ev
 * @param {EventTarget[]} [path]
 * @returns {boolean}
 */
function isInShadowTarget(target, ev, path) {
    if (!target) {
        return false;
    }
    /** @type {any} */
    var node = target;
    var root = null;
    if (NATIVE_GET_ROOT_NODE) {
        try {
            root = NATIVE_GET_ROOT_NODE.call(node);
        } catch (e) {}
    }
    if (!root && typeof node.getRootNode === TYPE_FUNCTION) {
        root = node.getRootNode();
    }
    return !!(root && readDomProp(root, NATIVE_NODE_TYPE, 'nodeType') === 11 &&
        typeof ev.composedPath === TYPE_FUNCTION && (path || ev.composedPath()).indexOf(target) > -1);
}

/**
 * split string on whitespace
 * @param {string} str
 * @returns {string[]} words
 */
function splitStr(str) {
    var trimmed = str.trim();
    return trimmed ? trimmed.split(/\s+/g) : [];
}

/**
 * get the prefixed property
 * @param {Record<string, any>|null|undefined} obj
 * @param {string} property
 * @returns {string|undefined} prefixed
 */
function prefixed(obj, property) {
    if (!obj || !property) {
        return undefined;
    }
    var prefix, prop;
    var camelProp = property[0].toUpperCase() + property.slice(1);

    var i = 0;
    while (i < VENDOR_PREFIXES.length) {
        prefix = VENDOR_PREFIXES[i];
        prop = (prefix) ? prefix + camelProp : property;

        if (!(prop in Object.prototype) && prop in obj) {
            return prop;
        }
        i++;
    }
    return undefined;
}

var _uniqueId = 1;

/**
 * get a unique id
 * @returns {number} uniqueId
 */
function uniqueId() {
    return _uniqueId++;
}

/**
 * get the window object of an element
 * @param {EventTarget} element
 * @returns {DomWindow}
 */
function getWindowForElement(element) {
    var el = /** @type {any} */ (element);
    if (el.window === el) {
        return el;
    }
    var doc = readDomProp(el, NATIVE_OWNER_DOCUMENT, 'ownerDocument') || el;
    return readDomProp(doc, NATIVE_DEFAULT_VIEW, 'defaultView') || window;
}

/**
 * convert a camelCase CSS property name to kebab-case
 * @param {string} prop
 * @returns {string}
 */
function toKebabCase(prop) {
    return prop.replace(/^MS/, '-ms').replace(/[A-Z]/g, function(ch) {
        return '-' + ch.toLowerCase();
    }).replace(/^(webkit|moz|ms|o)-/, '-$1-');
}

/**
 * read an inline CSS property value and !important priority
 * @param {CSSStyleDeclaration} style
 * @param {string} prop
 * @returns {CssPropBackup} [value, priority]
 */
function getCssProp(style, prop) {
    var kebab = toKebabCase(prop);
    return [style.getPropertyValue(kebab), style.getPropertyPriority(kebab)];
}

/**
 * write or remove an inline CSS property with optional !important priority
 * @param {CSSStyleDeclaration} style
 * @param {string} prop
 * @param {string} value
 * @param {string} [priority]
 */
function setCssProp(style, prop, value, priority) {
    var kebab = toKebabCase(prop);
    if (value) {
        style.setProperty(kebab, value, priority || '');
    } else {
        style.removeProperty(kebab);
    }
}

/**
 * check whether a DOM node is connected to a document tree (immune to named-property clobbering)
 * @param {any} node
 * @returns {boolean}
 */
function isNodeConnected(node) {
    return !node || readDomProp(node, NATIVE_IS_CONNECTED, 'isConnected') !== false;
}

/**
 * check whether a null-prototype map object contains at least one enumerable key without allocating via Object.keys()
 * @param {Record<string|number, any>} obj
 * @returns {boolean}
 */
function hasAnyKey(obj) {
    for (var k in obj) {
        void k;
        return true;
    }
    return false;
}

/**
 * check whether a light-DOM node is distributed into any pre-queried `<slot>` element of a ShadowRoot target
 * @param {ArrayLike<HTMLSlotElement>|null|undefined} slots
 * @param {EventTarget|null|undefined} node
 * @returns {boolean}
 */
function isSlottedInShadowTarget(slots, node) {
    if (!node || !slots) {
        return false;
    }
    for (var i = 0; i < slots.length; i++) {
        if (typeof slots[i].assignedNodes === TYPE_FUNCTION) {
            var assigned = slots[i].assignedNodes({flatten: true});
            for (var j = 0; j < assigned.length; j++) {
                if (hasParent(node, assigned[j])) {
                    return true;
                }
            }
        }
    }
    return false;
}

/** @type {WeakMap<object, Record<string, { orig: CssPropBackup, entries: Array<{ owner: object, val: string }> }>>|null} */
var ELEMENT_STYLE_STACKS = typeof window.WeakMap === TYPE_FUNCTION ? new window.WeakMap() : null;

/**
 * push or pop an inline CSS property on a per-element ownership stack so multiple Managers restore cleanly out of order
 * @param {EventTarget} element
 * @param {CSSStyleDeclaration} style
 * @param {string} prop
 * @param {object} owner
 * @param {string} value
 * @param {CssPropBackup} [restoreFallback] omit to push `value`; pass saved backup tuple to pop `owner`
 */
function updateElementStyle(element, style, prop, owner, value, restoreFallback) {
    var isPop = !!restoreFallback;
    if (!ELEMENT_STYLE_STACKS) {
        setCssProp(style, prop, isPop ? restoreFallback[0] : value, isPop ? restoreFallback[1] : undefined);
        return;
    }
    var kebab = toKebabCase(prop);
    var map = ELEMENT_STYLE_STACKS.get(element);
    var stack = map && map[kebab];
    if (!stack) {
        if (isPop) {
            setCssProp(style, prop, restoreFallback[0], restoreFallback[1]);
            return;
        }
        if (!map) {
            map = Object.create(null);
            ELEMENT_STYLE_STACKS.set(element, map);
        }
        stack = map[kebab] = {orig: getCssProp(style, prop), entries: []};
    }
    var entries = stack.entries;
    for (var i = entries.length - 1; i >= 0; i--) {
        if (entries[i].owner === owner) {
            entries.splice(i, 1);
            break;
        }
    }
    if (!isPop) {
        entries.push({owner: owner, val: value});
        setCssProp(style, prop, value);
    } else if (entries.length) {
        setCssProp(style, prop, entries[entries.length - 1].val);
    } else {
        setCssProp(style, prop, stack.orig[0], stack.orig[1]);
        delete map[kebab];
    }
}
