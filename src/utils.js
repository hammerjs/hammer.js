var VENDOR_PREFIXES = ['', 'webkit'];
var TYPE_FUNCTION = 'function';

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

var assign = Object.assign;

/**
 * create a prototype-less dictionary map, optionally populated with entries
 * @param {Object} [entries]
 * @returns {Object}
 */
function createMap(entries) {
    var map = Object.create(null);
    return entries ? assign(map, entries) : map;
}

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
 * @param {Boolean|Object} [options=false]
 */
function addEventListeners(target, types, handler, options) {
    var listenerOptions = options === undefined ? false : options;
    each(splitStr(types), function(type) {
        target.addEventListener(type, handler, listenerOptions);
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
    var listenerOptions = options === undefined ? false : options;
    each(splitStr(types), function(type) {
        target.removeEventListener(type, handler, listenerOptions);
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
        if (node == parent) {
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
 * @param {*} find
 * @param {String} [findByKey]
 * @return {number} -1 when not found, or the index
 */
function inArray(src, find, findByKey) {
    if (src.indexOf && !findByKey) {
        return src.indexOf(find);
    }
    var i = 0;
    if (findByKey) {
        while (i < src.length) {
            if (src[i][findByKey] == find) {
                return i;
            }
            i++;
        }
    } else {
        while (i < src.length) {
            if (src[i] === find) {
                return i;
            }
            i++;
        }
    }
    return -1;
}

/**
 * get the prefixed property
 * @param {Object} obj
 * @param {String} property
 * @returns {String|Undefined} prefixed
 */
function prefixed(obj, property) {
    if (!obj || (typeof obj !== 'object' && typeof obj !== TYPE_FUNCTION) || typeof property !== 'string' || !property) {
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
    return (doc.defaultView || window);
}
