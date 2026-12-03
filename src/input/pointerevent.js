var POINTER_INPUT_MAP = {
    pointerdown: INPUT_START,
    pointermove: INPUT_MOVE,
    pointerup: INPUT_END,
    pointercancel: INPUT_CANCEL,
    lostpointercapture: INPUT_CANCEL,
    MSPointerDown: INPUT_START,
    MSPointerMove: INPUT_MOVE,
    MSPointerUp: INPUT_END,
    MSPointerCancel: INPUT_CANCEL
};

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
if (window.MSPointerEvent && !window.PointerEvent) {
    POINTER_ELEMENT_EVENTS = 'MSPointerDown';
    POINTER_WINDOW_EVENTS = 'MSPointerMove MSPointerUp MSPointerCancel dragstart blur';
}

function normalizePointerType(pointerType) {
    return typeof pointerType === 'number' ? (IE10_POINTER_TYPE_ENUM[pointerType] || pointerType) : pointerType;
}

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
 */
function PointerEventInput() {
    this.evTarget = POINTER_ELEMENT_EVENTS;
    this.evWin = POINTER_WINDOW_EVENTS;
    this._lazyWin = true;
    this._visChange = true;
    this.store = [];

    Input.apply(this, arguments);
}

inherit(PointerEventInput, Input, {
    /**
     * handle pointer events
     * @param {Event} ev
     */
    handler: function PEhandler(ev) {
        var store = this.store;
        var removePointer = false;

        if (ev.type === 'blur' || ev.type === 'visibilitychange' || ev.type === 'dragstart') {
            var doc = this._evWinTarget && this._evWinTarget.document;
            var visTarget = (ev.target && ev.target.visibilityState !== undefined) ? ev.target : doc;
            if ((ev.type === 'visibilitychange' && (!visTarget || visTarget.visibilityState !== 'hidden')) ||
                (ev.type === 'dragstart' && ev.defaultPrevented)) {
                return;
            }
            if (store.length) {
                var cancelled = store.slice();
                store.length = 0;
                this._unbindWindowEvents();
                this.callback(this.manager, INPUT_CANCEL, {
                    pointers: cancelled,
                    changedPointers: cancelled,
                    pointerType: normalizePointerType(cancelled[0].pointerType),
                    srcEvent: ev
                });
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

        if (!isAllowedPointerType(this.manager, pointerType)) {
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
                        this._unbindWindowEvents();
                    }
                    this.callback(this.manager, INPUT_CANCEL, {
                        pointers: prevPointers,
                        changedPointers: purged,
                        pointerType: pointerType,
                        srcEvent: ev
                    });
                    if (!this.manager.element || this.target !== target ||
                        !isAllowedPointerType(this.manager, pointerType) ||
                        !boolOrFn(this.manager.options.enable, [this.manager])) {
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
            // remove from the store
            store.splice(storeIndex, 1);
        }

        if (store.length) {
            this._bindWindowEvents();
        } else {
            this._unbindWindowEvents();
        }

        this.callback(this.manager, eventType, {
            pointers: pointers,
            changedPointers: changed,
            pointerType: pointerType,
            srcEvent: ev
        });
    },

    reset: function() {
        this.store.length = 0;
        this._unbindWindowEvents();
    }
});
