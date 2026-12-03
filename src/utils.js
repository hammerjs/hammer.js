var VENDOR_PREFIXES = ['', 'webkit', 'Moz', 'MS', 'ms', 'o'];
var TYPE_FUNCTION = 'function';

var TEST_ELEMENT = typeof document.createElement === TYPE_FUNCTION ? document.createElement('div') : {};

var abs = Math.abs;
var now = Date.now;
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
 * @param {Function} fn
 * @param {Number} timeout
 * @param {Object} context
 * @returns {number}
 */
function setTimeoutContext(fn, timeout, context) {
    return setTimeout(bindFn(fn, context), timeout);
}

/**
 * if the argument is an array, we want to execute the fn on each entry
 * if it aint an array we don't want to do a thing.
 * this is used by all the methods that accept a single and array argument.
 * @param {*|Array} arg
 * @param {String} fn
 * @param {Object} context
 * @returns {Boolean}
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
 * @param {Object|Array} obj
 * @param {Function} iterator
 * @param {Object} [context]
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
 * wrap a method with a deprecation warning and stack trace
 * @param {Function} method
 * @param {String} name
 * @param {String} message
 * @returns {Function} A new function wrapping the supplied method.
 */
function deprecate(method, name, message) {
    var deprecationMessage = 'DEPRECATED METHOD: ' + name + '\n' + message + ' AT \n';
    return function() {
        var e = new Error('get-stack-trace');
        var stack = e.stack ? e.stack.replace(/^[^\(]+?[\n$]/gm, '')
            .replace(/^\s+at\s+/gm, '')
            .replace(/^Object.<anonymous>\s*\(/gm, '{anonymous}()@') : 'Unknown Stack Trace';

        var log = window.console && (window.console.warn || window.console.log);
        if (log) {
            log.call(window.console, deprecationMessage, stack);
        }
        return method.apply(this, arguments);
    };
}

/**
 * extend object.
 * means that properties in dest will be overwritten by the ones in src.
 * @param {Object} target
 * @param {...Object} objects_to_assign
 * @returns {Object} target
 */
var assign;
if (typeof Object.assign !== TYPE_FUNCTION) {
    assign = function assign(target) {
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
} else {
    assign = Object.assign;
}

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
 * @param {Object} dest
 * @param {Object} src
 * @param {Boolean} [merge=false]
 * @returns {Object} dest
 */
var extend = deprecate(function extend(dest, src, merge) {
    return extendObj(dest, src, merge);
}, 'extend', 'Use `assign`.');

/**
 * merge the values from src in the dest.
 * means that properties that exist in dest will not be overwritten by src
 * @param {Object} dest
 * @param {Object} src
 * @returns {Object} dest
 */
var merge = deprecate(function merge(dest, src) {
    return extendObj(dest, src, true);
}, 'merge', 'Use `assign`.');

/**
 * simple class inheritance
 * @param {Function} child
 * @param {Function} base
 * @param {Object} [properties]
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
 * @param {Function} fn
 * @param {Object} context
 * @returns {Function}
 */
function bindFn(fn, context) {
    return function boundFn() {
        return fn.apply(context, arguments);
    };
}

/**
 * let a boolean value also be a function that must return a boolean
 * the first item in args will be used as the context
 * @param {Boolean|Function} val
 * @param {Array} args
 * @returns {Boolean}
 */
function boolOrFn(val, args) {
    return typeof val === TYPE_FUNCTION ? val.apply(args[0], args) : val;
}

/**
 * addEventListener with multiple events at once
 * @param {EventTarget} target
 * @param {String} types
 * @param {Function} handler
 * @param {Boolean|Object} [options=false]
 */
function addEventListeners(target, types, handler, options) {
    each(splitStr(types), function(type) {
        target.addEventListener(type, handler, options || false);
    });
}

/**
 * removeEventListener with multiple events at once
 * @param {EventTarget} target
 * @param {String} types
 * @param {Function} handler
 * @param {Boolean|Object} [options=false]
 */
function removeEventListeners(target, types, handler, options) {
    each(splitStr(types), function(type) {
        target.removeEventListener(type, handler, options || false);
    });
}

/**
 * find if a node is in the given parent
 * @method hasParent
 * @param {HTMLElement} node
 * @param {HTMLElement} parent
 * @return {Boolean} found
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
 * split string on whitespace
 * @param {String} str
 * @returns {Array} words
 */
function splitStr(str) {
    var trimmed = str.trim();
    return trimmed ? trimmed.split(/\s+/g) : [];
}

/**
 * get the prefixed property
 * @param {Object} obj
 * @param {String} property
 * @returns {String|Undefined} prefixed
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

/**
 * get a unique id
 * @returns {number} uniqueId
 */
var _uniqueId = 1;
function uniqueId() {
    return _uniqueId++;
}

/**
 * get the window object of an element
 * @param {EventTarget} element
 * @returns {DocumentView|Window}
 */
function getWindowForElement(element) {
    if (element.window === element) {
        return element;
    }
    var doc = element.ownerDocument || element;
    return doc.defaultView || window;
}

/**
 * convert a camelCase CSS property name to kebab-case, preserving custom `--*` properties
 * @param {String} prop
 * @returns {String}
 */
function toKebabCase(prop) {
    if (prop.indexOf('--') === 0) {
        return prop;
    }
    return prop.replace(/^MS/, '-ms').replace(/[A-Z]/g, function(ch) {
        return '-' + ch.toLowerCase();
    }).replace(/^(webkit|moz|ms|o)-/, '-$1-');
}

/**
 * read an inline CSS property value and !important priority
 * @param {Object} style
 * @param {String} prop
 * @returns {Array} [value, priority]
 */
function getCssProp(style, prop) {
    if (typeof style.getPropertyValue === TYPE_FUNCTION) {
        var kebab = toKebabCase(prop);
        return [style.getPropertyValue(kebab), style.getPropertyPriority(kebab)];
    }
    return [style[prop], ''];
}

/**
 * write or remove an inline CSS property with optional !important priority
 * @param {Object} style
 * @param {String} prop
 * @param {String} value
 * @param {String} [priority]
 */
function setCssProp(style, prop, value, priority) {
    if (typeof style.setProperty === TYPE_FUNCTION) {
        var kebab = toKebabCase(prop);
        if (value) {
            style.setProperty(kebab, value, priority || '');
        } else {
            style.removeProperty(kebab);
        }
    } else {
        style[prop] = value || '';
    }
}
