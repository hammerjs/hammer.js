var POINTER_INPUT_MAP = assign(Object.create(null), {
    pointerdown: INPUT_START,
    pointermove: INPUT_MOVE,
    pointerup: INPUT_END,
    pointercancel: INPUT_CANCEL,
    pointerout: INPUT_CANCEL,
    lostpointercapture: INPUT_CANCEL,
    MSPointerDown: INPUT_START,
    MSPointerMove: INPUT_MOVE,
    MSPointerUp: INPUT_END,
    MSPointerCancel: INPUT_CANCEL
});

// in IE10 the pointer types is defined as an enum
var IE10_POINTER_TYPE_ENUM = {
    2: INPUT_TYPE_TOUCH,
    3: INPUT_TYPE_PEN,
    4: INPUT_TYPE_MOUSE,
    5: INPUT_TYPE_KINECT // see https://twitter.com/jacobrossi/status/480596438489890816
};

var POINTER_ELEMENT_EVENTS = 'pointerdown';
var POINTER_WINDOW_EVENTS = 'pointermove pointerup pointercancel lostpointercapture dragstart contextmenu blur pagehide';

// IE10 has prefixed support, and case-sensitive
if (window.MSPointerEvent && !window.PointerEvent) {
    POINTER_ELEMENT_EVENTS = 'MSPointerDown';
    POINTER_WINDOW_EVENTS = 'MSPointerMove MSPointerUp MSPointerCancel dragstart contextmenu blur pagehide';
}

/**
 * map legacy IE10 numeric MSPointerEvent pointerType enums to standard string pointer types
 * @param {Number|String} pointerType
 * @returns {String|Number}
 */
function normalizePointerType(pointerType) {
    return typeof pointerType === 'number' ? (IE10_POINTER_TYPE_ENUM[pointerType] || pointerType) : pointerType;
}

/**
 * find the index of a tracked pointer event by (pointerType, pointerId)
 * @param {Array} store
 * @param {Number} id
 * @param {String|Number} [pointerType]
 * @returns {Number}
 */
function findPointerIndex(store, id, pointerType) {
    for (var i = 0; i < store.length; i++) {
        if (store[i].pointerId === id &&
            (!pointerType || normalizePointerType(store[i].pointerType) === pointerType)) {
            return i;
        }
    }
    return -1;
}

/**
 * release detached captured pointer(s) when lostpointercapture targets document (incl. disconnected WebKit siblings)
 * @param {PointerEventInput} input
 * @param {Event} ev
 */
function handleLostPointerCapture(input, ev) {
    var store = input.store;
    if (ev.target !== (input._evWinTarget && input._evWinTarget.document) || ev.buttons !== 0 || !store.length) {
        return;
    }
    var lpcType = normalizePointerType(ev.pointerType);
    var lpcIndex = findPointerIndex(store, ev.pointerId, lpcType);
    if (lpcIndex < 0) {
        return;
    }
    var lpcPrev = store.slice();
    var lpcChanged = [];
    var emitType = lpcType || normalizePointerType(store[lpcIndex].pointerType);
    for (var k = store.length - 1; k >= 0; k--) {
        if (k === lpcIndex || !isNodeConnected(store[k].target)) {
            var snap = (k === lpcIndex && (ev.clientX !== 0 || ev.clientY !== 0)) ? ev : store[k];
            lpcPrev[k] = snap;
            lpcChanged.unshift(snap);
            store.splice(k, 1);
        }
    }
    emitInput(input, INPUT_CANCEL, lpcPrev, lpcChanged, emitType, ev);
}

function isMousePointer(ev) {
    return normalizePointerType(ev.pointerType) === INPUT_TYPE_MOUSE;
}

/**
 * Pointer events input
 * @constructor
 * @extends Input
 */
function PointerEventInput() {
    this.evTarget = POINTER_ELEMENT_EVENTS;
    this.evWin = POINTER_WINDOW_EVENTS;
    this._visChange = true;
    this.store = [];

    Input.apply(this, arguments);

    this.manager.session.pointerEvents = this.store;
}

inherit(PointerEventInput, Input, {
    /**
     * handle pointer events
     * @param {Object} ev
     */
    handler: function PEhandler(ev) {
        var store = this.store;
        var cancel = checkWindowCancel(ev);
        if (cancel) {
            // touch/pen long press fires contextmenu while the pointer stays active
            if (cancel > 0 && store.length && (ev.type !== 'contextmenu' || store.some(isMousePointer))) {
                var cancelled = store.slice();
                var cancelType = normalizePointerType(cancelled[0].pointerType);
                this.reset();
                emitInput(this, INPUT_CANCEL, cancelled, cancelled, cancelType, ev);
            }
            return;
        }
        if (ev.type === 'lostpointercapture') {
            handleLostPointerCapture(this, ev);
            return;
        }

        var removePointer = false;
        var eventType = POINTER_INPUT_MAP[ev.type];
        if (!eventType) {
            return;
        }
        var pointerType = normalizePointerType(ev.pointerType);

        var storeIndex;
        if (eventType & INPUT_START) {
            // start and mouse/pen must press primary button
            if (ev.button !== 0 && pointerType !== INPUT_TYPE_TOUCH) {
                return;
            }
            // Per W3C Pointer Events, purge leaked same-type pointers on primary pointerdown or duplicate pointerId
            if (store.length) {
                var purged = [];
                var prevPointers = null;
                for (var i = store.length - 1; i >= 0; i--) {
                    if (normalizePointerType(store[i].pointerType) === pointerType &&
                        (ev.isPrimary || store[i].pointerId === ev.pointerId)) {
                        if (!prevPointers) {
                            prevPointers = store.slice();
                        }
                        purged.push(store[i]);
                        store.splice(i, 1);
                    }
                }
                if (purged.length) {
                    var prevTarget = this.target;
                    emitInput(this, INPUT_CANCEL, prevPointers, purged, pointerType, ev);
                    if (!canContinueAfterCancel(this, prevTarget, true)) {
                        return;
                    }
                }
            }
            storeIndex = store.length;
        } else {
            storeIndex = findPointerIndex(store, ev.pointerId, pointerType);
            if (storeIndex < 0) {
                return;
            }
            if (eventType & (INPUT_END | INPUT_CANCEL)) {
                removePointer = true;
            } else if (pointerType !== INPUT_TYPE_TOUCH && typeof ev.buttons === 'number' && !(ev.buttons & 1)) {
                eventType = INPUT_END;
                removePointer = true;
            }
        }

        // Preserve cached coordinates when Safari/Blink zero out-of-band pointercancel to (0, 0)
        var snapshotEv = (eventType === INPUT_CANCEL && ev.clientX === 0 && ev.clientY === 0) ? store[storeIndex] : ev;
        store[storeIndex] = snapshotEv;
        var changed = [snapshotEv];
        var pointers = store.length === 1 ? changed : store.slice();

        if (removePointer) {
            // remove from the store
            store.splice(storeIndex, 1);
        }

        emitInput(this, eventType, pointers, changed, pointerType, ev);
    },

    /**
     * clear active tracked pointers
     */
    reset: function() {
        this.store.length = 0;
    }
});
