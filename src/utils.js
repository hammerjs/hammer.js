var VENDOR_PREFIXES = ['', 'webkit', 'Moz', 'MS', 'ms', 'o'];
var TYPE_FUNCTION = 'function';
var TEST_ELEMENT = document && typeof document.createElement === TYPE_FUNCTION ? document.createElement('div') : {style: {}};

var round = Math.round;
var abs = Math.abs;
var now = Date.now;
var hasOwn = Object.prototype.hasOwnProperty;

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
 * @param {Object} [context]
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
 * @param {Object} obj
 * @param {Function} iterator
 * @param {Object} context
 */
function each(obj, iterator, context) {
    var i;

    if (!obj) {
        return;
    }

    if (obj.forEach) {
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
        var stack = e && e.stack ? e.stack.replace(/^[^\(]+?[\n$]/gm, '')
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
if (typeof Object.assign !== 'function') {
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

/**
 * shared implementation for deprecated `extend` and `merge` helpers
 * @param {Object} dest
 * @param {Object} src
 * @param {Boolean} [shouldMerge=false]
 * @returns {Object} dest
 */
function extendObj(dest, src, shouldMerge) {
    var keys = Object.keys(src);
    var i = 0;
    while (i < keys.length) {
        if (!shouldMerge || dest[keys[i]] === undefined) {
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
 * this first item in args will be used as the context
 * @param {Boolean|Function} val
 * @param {Array} [args]
 * @returns {Boolean}
 */
function boolOrFn(val, args) {
    if (typeof val == TYPE_FUNCTION) {
        return val.apply(args ? args[0] || undefined : undefined, args);
    }
    return val;
}

/**
 * use the val2 when val1 is undefined
 * @param {*} val1
 * @param {*} val2
 * @returns {*}
 */
function ifUndefined(val1, val2) {
    return (val1 === undefined) ? val2 : val1;
}

/**
 * addEventListener with multiple events at once
 * @param {EventTarget} target
 * @param {String} types
 * @param {Function} handler
 */
function addEventListeners(target, types, handler) {
    each(splitStr(types), function(type) {
        target.addEventListener(type, handler, false);
    });
}

/**
 * removeEventListener with multiple events at once
 * @param {EventTarget} target
 * @param {String} types
 * @param {Function} handler
 */
function removeEventListeners(target, types, handler) {
    each(splitStr(types), function(type) {
        target.removeEventListener(type, handler, false);
    });
}

/**
 * read a native DOM prototype accessor getter safely (immune to form/document named-property clobbering)
 * @param {Function} ctor
 * @param {String} prop
 * @returns {Function|null}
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
 * @param {Object} obj
 * @param {Function|null} getter
 * @param {String} prop
 * @returns {*}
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
 * @param {EventTarget} el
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
 * check whether a DOM node is connected to a document tree (immune to named-property clobbering)
 * @param {Node} node
 * @returns {Boolean}
 */
function isNodeConnected(node) {
    return !node || readDomProp(node, NATIVE_IS_CONNECTED, 'isConnected') !== false;
}

/**
 * check whether a null-prototype map object contains at least one enumerable key
 * @param {Object} obj
 * @returns {Boolean}
 */
function hasAnyKey(obj) {
    for (var k in obj) {
        void k;
        return true;
    }
    return false;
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
        var nodeType = readDomProp(node, NATIVE_NODE_TYPE, 'nodeType');
        if (nodeType === 9 /* Node.DOCUMENT_NODE */) {
            node = readDomProp(node, NATIVE_DEFAULT_VIEW, 'defaultView');
        } else if (nodeType === 11 /* Node.DOCUMENT_FRAGMENT_NODE */) {
            node = readDomProp(node, NATIVE_SHADOW_HOST, 'host');
        } else {
            node = (nodeType === 1 ? readDomProp(node, NATIVE_ASSIGNED_SLOT, 'assignedSlot') : node.assignedSlot) ||
                readDomProp(node, NATIVE_PARENT_NODE, 'parentNode');
        }
    }
    return false;
}

/**
 * check whether an event's composed path crosses a target mounted inside a ShadowRoot
 * @param {EventTarget} target
 * @param {Event} ev
 * @param {Array} [path]
 * @returns {Boolean}
 */
function isInShadowTarget(target, ev, path) {
    if (!target) {
        return false;
    }
    var root = null;
    if (NATIVE_GET_ROOT_NODE) {
        try {
            root = NATIVE_GET_ROOT_NODE.call(target);
        } catch (e) {}
    }
    if (!root && typeof target.getRootNode === TYPE_FUNCTION) {
        root = target.getRootNode();
    }
    return !!(root && readDomProp(root, NATIVE_NODE_TYPE, 'nodeType') === 11 &&
        typeof ev.composedPath === TYPE_FUNCTION && (path || ev.composedPath()).indexOf(target) > -1);
}

/**
 * check whether a light-DOM node is distributed into any pre-queried `<slot>` element of a ShadowRoot target
 * @param {ArrayLike} slots
 * @param {EventTarget} node
 * @returns {Boolean}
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

/**
 * small indexOf wrapper
 * @param {String} str
 * @param {String} find
 * @returns {Boolean} found
 */
function inStr(str, find) {
    return str.indexOf(find) > -1;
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
 * find if a array contains the object using indexOf or a simple polyFill
 * @param {Array} src
 * @param {String} find
 * @param {String} [findByKey]
 * @return {number} -1 when not found, or the index
 */
function inArray(src, find, findByKey) {
    if (src.indexOf && !findByKey) {
        return src.indexOf(find);
    } else {
        var i = 0;
        while (i < src.length) {
            if ((findByKey && src[i][findByKey] == find) || (!findByKey && src[i] === find)) {
                return i;
            }
            i++;
        }
        return -1;
    }
}

/**
 * convert array-like objects to real arrays
 * @param {Object} obj
 * @returns {Array}
 */
function toArray(obj) {
    return Array.prototype.slice.call(obj, 0);
}

/**
 * unique array with objects based on a key (like 'id') or just by the array's value
 * @param {Array} src [{id:1},{id:2},{id:1}]
 * @param {String} [key]
 * @param {Boolean} [sort=False]
 * @returns {Array} [{id:1},{id:2}]
 */
function uniqueArray(src, key, sort) {
    var results = [];
    var values = [];
    var i = 0;

    while (i < src.length) {
        var val = key ? src[i][key] : src[i];
        if (inArray(values, val) < 0) {
            results.push(src[i]);
        }
        values[i] = val;
        i++;
    }

    if (sort) {
        if (!key) {
            results = results.sort();
        } else {
            results = results.sort(function sortUniqueArray(a, b) {
                return a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0;
            });
        }
    }

    return results;
}

/**
 * get the prefixed property
 * @param {Object} obj
 * @param {String} property
 * @returns {String|Undefined} prefixed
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
 * @param {HTMLElement} element
 * @returns {DocumentView|Window}
 */
function getWindowForElement(element) {
    if (element.window === element) {
        return element;
    }
    var doc = readDomProp(element, NATIVE_OWNER_DOCUMENT, 'ownerDocument') || element;
    return readDomProp(doc, NATIVE_DEFAULT_VIEW, 'defaultView') || doc.parentWindow || window;
}
