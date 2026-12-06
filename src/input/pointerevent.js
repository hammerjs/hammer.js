/** @type {Record<string, InputEventType>} */
var POINTER_INPUT_MAP = assign(Object.create(null), {
    pointerdown: INPUT_START,
    pointermove: INPUT_MOVE,
    pointerup: INPUT_END,
    pointercancel: INPUT_CANCEL,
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
var POINTER_WINDOW_EVENTS = 'pointermove pointerup pointercancel lostpointercapture dragstart blur';

// IE10 has prefixed support, and case-sensitive
if (/** @type {any} */ (window).MSPointerEvent && !window.PointerEvent) {
    POINTER_ELEMENT_EVENTS = 'MSPointerDown';
    POINTER_WINDOW_EVENTS = 'MSPointerMove MSPointerUp MSPointerCancel dragstart blur';
}

/**
 * map legacy IE10 numeric MSPointerEvent pointerType enums to standard string pointer types
 * @param {number|PointerType} pointerType
 * @returns {PointerType}
 */
function normalizePointerType(pointerType) {
    return typeof pointerType === 'number' ? (IE10_POINTER_TYPE_ENUM[pointerType] || /** @type {any} */ (pointerType)) : pointerType;
}

/**
 * find the index of a tracked pointer event by pointerId
 * @param {PointerEvent[]} store
 * @param {number} id
 * @returns {number}
 */
function findPointerIndex(store, id) {
    for (var i = 0; i < store.length; i++) {
        if (store[i].pointerId === id) {
            return i;
        }
    }
    return -1;
}

/**
 * Pointer events input
 * @constructor
 * @extends Input
 * @param {Manager} manager
 * @param {InputCallback} callback
 */
function PointerEventInput(manager, callback) {
    this.evTarget = POINTER_ELEMENT_EVENTS;
    this.evWin = POINTER_WINDOW_EVENTS;
    this._lazyWin = true;
    this._visChange = true;
    this._useTouchFallback = true;
    /** @type {PointerEvent[]} */
    this.store = [];

    Input.call(this, manager, callback);
}

inherit(PointerEventInput, Input, {
    /**
     * handle pointer events
     * @this {Input & { store: PointerEvent[] }}
     * @param {PointerEvent} ev
     */
    handler: function PEhandler(ev) {
        var manager = this.manager;
        var store = this.store;
        var removePointer = false;

        var cancel = checkWindowCancel(ev);
        if (cancel) {
            if (cancel > 0 && store.length) {
                var cancelled = store.slice();
                this.reset();
                emitInput(this, INPUT_CANCEL, cancelled, cancelled, normalizePointerType(cancelled[0].pointerType), ev);
            }
            return;
        }

        // Per W3C Pointer Events, lostpointercapture targets document only when a captured node is removed mid-gesture
        if (ev.type === 'lostpointercapture' &&
            (ev.target !== (this._evWinTarget && this._evWinTarget.document) || ev.buttons !== 0)) {
            return;
        }

        var eventType = POINTER_INPUT_MAP[ev.type];
        if (!(eventType & INPUT_START) && !store.length) {
            return;
        }
        var pointerType = normalizePointerType(ev.pointerType);

        if (!isAllowedPointerType(manager, pointerType)) {
            return;
        }

        var storeIndex;
        if (eventType & INPUT_START) {
            // start and mouse must be down
            if (ev.button !== 0 && pointerType !== INPUT_TYPE_TOUCH) {
                return;
            }
            // Per W3C Pointer Events, a primary pointerdown only occurs when no other
            // pointer of that type is active; cancel and purge any leaked pointers of the same type.
            if (ev.isPrimary && store.length) {
                var purged = [];
                var prevPointers = store.slice();
                for (var i = store.length - 1; i >= 0; i--) {
                    if (normalizePointerType(store[i].pointerType) === pointerType) {
                        purged.push(store[i]);
                        store.splice(i, 1);
                    }
                }
                if (purged.length) {
                    var target = this.target;
                    if (!store.length) {
                        unbindWindowEvents(this);
                    }
                    emitInput(this, INPUT_CANCEL, prevPointers, purged, pointerType, ev);
                    if (!canContinueAfterCancel(this, target, pointerType)) {
                        if (this.manager.element && this.target === target &&
                            isAllowedPointerType(this.manager, pointerType)) {
                            this.reset();
                        }
                        return;
                    }
                }
            }
            storeIndex = findPointerIndex(store, ev.pointerId);
            if (storeIndex < 0) {
                storeIndex = store.length;
            }
        } else {
            storeIndex = findPointerIndex(store, ev.pointerId);
            if (storeIndex < 0) {
                return;
            }
            if (eventType & (INPUT_END | INPUT_CANCEL)) {
                removePointer = true;
            } else if (pointerType !== INPUT_TYPE_TOUCH && !(ev.buttons & 1)) {
                eventType = INPUT_END;
                removePointer = true;
            }
        }

        // iOS Mobile Safari zeros clientX/clientY to (0, 0) on native pointercancel;
        // preserve the pointer's last tracked coordinates so cancel frames never jump to the origin.
        var snapshotEv = (eventType === INPUT_CANCEL && ev.clientX === 0 && ev.clientY === 0) ? store[storeIndex] : ev;
        store[storeIndex] = snapshotEv;
        var changed = [snapshotEv];
        var pointers = store.length === 1 ? changed : store.slice();

        if (removePointer) {
            store.splice(storeIndex, 1);
        }

        if (store.length) {
            bindWindowEvents(this);
        } else {
            unbindWindowEvents(this);
        }

        emitInput(this, eventType, pointers, changed, pointerType, ev);
    },

    /**
     * clear active tracked pointers and detach window listeners
     * @this {Input & { store: PointerEvent[] }}
     */
    reset: function() {
        this.store.length = 0;
        unbindWindowEvents(this);
    }
});
