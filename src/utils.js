const VENDOR_PREFIXES = ['', 'webkit'];

const abs = Math.abs;
const now = Date.now;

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
        for (const item of arg) {
            context[fn](item);
        }
        return true;
    }
    return false;
}

/**
 * create a prototype-less dictionary map, optionally populated with entries
 * @param {Object} [entries]
 * @returns {Object}
 */
function createMap(entries) {
    const map = Object.create(null);
    return entries ? Object.assign(map, entries) : map;
}

/**
 * let a boolean value also be a function that must return a boolean
 * this first item in args will be used as the context
 * @param {Boolean|Function} val
 * @param {Array} [args]
 * @returns {Boolean}
 */
function boolOrFn(val, args) {
    if (typeof val === 'function') {
        return val.apply(args ? args[0] || undefined : undefined, args);
    }
    return val;
}

/**
 * addEventListener with multiple events at once
 * @param {EventTarget} target
 * @param {String} types
 * @param {Function} handler
 * @param {Boolean|Object} [options=false]
 */
function addEventListeners(target, types, handler, options = false) {
    for (const type of splitStr(types)) {
        target.addEventListener(type, handler, options);
    }
}

/**
 * removeEventListener with multiple events at once
 * @param {EventTarget} target
 * @param {String} types
 * @param {Function} handler
 * @param {Boolean|Object} [options=false]
 */
function removeEventListeners(target, types, handler, options = false) {
    for (const type of splitStr(types)) {
        target.removeEventListener(type, handler, options);
    }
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
 * split string on whitespace
 * @param {String} str
 * @returns {Array} words
 */
function splitStr(str) {
    const trimmed = str.trim();
    return trimmed ? trimmed.split(/\s+/g) : [];
}

/**
 * get the prefixed property
 * @param {Object} obj
 * @param {String} property
 * @returns {String|Undefined} prefixed
 */
function prefixed(obj, property) {
    if (!obj || (typeof obj !== 'object' && typeof obj !== 'function') || typeof property !== 'string' || !property) {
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

/**
 * get a unique id
 * @returns {number} uniqueId
 */
let _uniqueId = 1;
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
    const doc = element.ownerDocument || element;
    return doc.defaultView || window;
}
