var VENDOR_PREFIXES = ['', 'webkit', 'Moz', 'MS', 'ms', 'o'];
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
 * @typedef {boolean|AddEventListenerOptions} ListenerOptions
 * @typedef {[string, string]} CssPropBackup
 */

/**
 * set a timeout with a given scope
 * @param {function(): void} fn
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
 * @param {Record<string, function(*): *>} context
 * @returns {boolean}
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
 * @param {ArrayLike<unknown>|Record<string, unknown>|null|undefined} obj
 * @param {function(*, number|string, *): void} iterator
 * @param {unknown} [context]
 */
function each(obj, iterator, context) {
    var i;

    if (!obj) {
        return;
    }

    if (typeof obj.forEach === TYPE_FUNCTION) {
        obj.forEach(iterator, context);
    } else if (obj.length !== undefined) {
        i = 0;
        while (i < obj.length) {
            iterator.call(context, obj[i], i, obj);
            i++;
        }
    } else {
        for (i in obj) {
            hasOwn.call(obj, i) && iterator.call(context, obj[i], i, obj);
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
    return function() {
        var con = window.console;
        var log = con && (con.warn || con.log);
        if (log) {
            log.call(con, deprecationMessage);
        }
        return method.apply(this, arguments);
    };
}

/**
 * extend object.
 * means that properties in dest will be overwritten by the ones in src.
 * @template {Record<string, *>} T
 * @param {T} target
 * @param {...(Record<string, *>|null|undefined)} sources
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
 * @template {Record<string, *>} T
 * @param {T} dest
 * @param {Record<string, *>} src
 * @param {boolean} [merge=false]
 * @returns {T}
 */
function extendObj(dest, src, merge) {
    var keys = Object.keys(src);
    var i = 0;
    while (i < keys.length) {
        if (!merge || dest[keys[i]] === undefined) {
            dest[keys[i]] = src[keys[i]];
        }
        i++;
    }
    return dest;
}

/**
 * extend object.
 * means that properties in dest will be overwritten by the ones in src.
 * @deprecated Use `assign`.
 * @template {Record<string, *>} T
 * @param {T} dest
 * @param {Record<string, *>} src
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
 * @template {Record<string, *>} T
 * @param {T} dest
 * @param {Record<string, *>} src
 * @returns {T} dest
 */
var merge = deprecate(function merge(dest, src) {
    return extendObj(dest, src, true);
}, 'merge', 'Use `assign`.');

/**
 * simple class inheritance
 * @param {new (...args: *[]) => *} child
 * @param {new (...args: *[]) => *} base
 * @param {Record<string, *>} [properties]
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
 * @param {boolean|function(...*): boolean} val
 * @param {Array<*>} args
 * @returns {boolean}
 */
function boolOrFn(val, args) {
    return typeof val === TYPE_FUNCTION ? val.apply(args[0], args) : val;
}

/**
 * add or remove multiple space-separated DOM event listeners at once
 * @param {EventTarget} target
 * @param {string} types
 * @param {EventListener} handler
 * @param {ListenerOptions} [options=false]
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
 * find if a node is in the given parent
 * @param {EventTarget|null} node
 * @param {EventTarget} parent
 * @returns {boolean} found
 */
function hasParent(node, parent) {
    while (node) {
        if (node === parent) {
            return true;
        }
        if (node.window === node) {
            return false;
        }
        node = node.assignedSlot ||
            node.parentNode ||
            (node.nodeType === 11 /* Node.DOCUMENT_FRAGMENT_NODE */ && node.host) ||
            (node.nodeType === 9 /* Node.DOCUMENT_NODE */ && node.defaultView);
    }
    return false;
}

/**
 * check whether an event's composed path crosses a target mounted inside a ShadowRoot
 * @param {EventTarget} target
 * @param {Event} ev
 * @param {EventTarget[]} [path]
 * @returns {boolean}
 */
function isInShadowTarget(target, ev, path) {
    return !!(target.getRootNode && target.getRootNode().nodeType === 11 &&
        ev.composedPath && (path || ev.composedPath()).indexOf(target) > -1);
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
 * @param {Record<string, *>|null|undefined} obj
 * @param {string} property
 * @returns {string|undefined} prefixed
 */
function prefixed(obj, property) {
    if (!obj) {
        return undefined;
    }
    var prefix, prop;
    var camelProp = property[0].toUpperCase() + property.slice(1);

    var i = 0;
    while (i < VENDOR_PREFIXES.length) {
        prefix = VENDOR_PREFIXES[i];
        prop = (prefix) ? prefix + camelProp : property;

        if (prop in obj) {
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
 * @returns {Window}
 */
function getWindowForElement(element) {
    if (element.window === element) {
        return element;
    }
    var doc = element.ownerDocument || element;
    return doc.defaultView || window;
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
