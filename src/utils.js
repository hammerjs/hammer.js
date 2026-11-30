const VENDOR_PREFIXES = ['', 'webkit'];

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
 * let a boolean value also be a function that must return a boolean
 * the first item in args will be used as the context
 * @param {Boolean|Function} val
 * @param {Array} [args]
 * @returns {Boolean}
 */
function boolOrFn(val, args) {
    if (typeof val === 'function') {
        return val.apply(args?.[0], args);
    }
    return val;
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
    const trimmed = str.trim();
    return trimmed ? trimmed.split(/\s+/) : [];
}

/**
 * get the prefixed property
 * @param {Object} obj
 * @param {String} property
 * @returns {String|Undefined} prefixed
 */
function prefixed(obj, property) {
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
