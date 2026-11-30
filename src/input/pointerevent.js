var POINTER_INPUT_MAP = {
    pointerdown: INPUT_START,
    pointermove: INPUT_MOVE,
    pointerup: INPUT_END,
    pointercancel: INPUT_CANCEL,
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
var POINTER_WINDOW_EVENTS = 'pointermove pointerup pointercancel blur';

// IE10 has prefixed support, and case-sensitive
if (window.MSPointerEvent && !window.PointerEvent) {
    POINTER_ELEMENT_EVENTS = 'MSPointerDown';
    POINTER_WINDOW_EVENTS = 'MSPointerMove MSPointerUp MSPointerCancel blur';
}

function normalizePointerType(pointerType) {
    return typeof pointerType === 'number' ? (IE10_POINTER_TYPE_ENUM[pointerType] || pointerType) : pointerType;
}

/**
 * Pointer events input
 * @constructor
 * @extends Input
 */
function PointerEventInput() {
    this.evTarget = POINTER_ELEMENT_EVENTS;
    this.evWin = POINTER_WINDOW_EVENTS;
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

        if (ev.type === 'blur') {
            if (store.length) {
                var cancelled = store.slice();
                store.length = 0;
                this.callback(this.manager, INPUT_CANCEL, {
                    pointers: cancelled,
                    changedPointers: cancelled,
                    pointerType: normalizePointerType(cancelled[0].pointerType),
                    srcEvent: ev
                });
            }
            return;
        }

        var eventType = POINTER_INPUT_MAP[ev.type];
        if (!eventType || (!(eventType & INPUT_START) && !store.length)) {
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
            // pointer of that type is active; purge any leaked pointers of the same type.
            if (ev.isPrimary && store.length) {
                for (var i = store.length - 1; i >= 0; i--) {
                    if (normalizePointerType(store[i].pointerType) === pointerType) {
                        store.splice(i, 1);
                    }
                }
            }
            storeIndex = inArray(store, ev.pointerId, 'pointerId');
            if (storeIndex < 0) {
                store.push(ev);
                storeIndex = store.length - 1;
            }
        } else {
            storeIndex = inArray(store, ev.pointerId, 'pointerId');
            if (storeIndex < 0) {
                return;
            }
            if (eventType & (INPUT_END | INPUT_CANCEL)) {
                removePointer = true;
            } else if (eventType & INPUT_MOVE && typeof ev.buttons === 'number' && (
                (pointerType === INPUT_TYPE_MOUSE && !(ev.buttons & 1)) ||
                (pointerType === INPUT_TYPE_PEN && ev.buttons === 0)
            )) {
                eventType = INPUT_END;
                removePointer = true;
            }
        }

        // update the event in the store
        store[storeIndex] = ev;
        var changed = [ev];
        var pointers = store.length === 1 ? changed : store.slice();

        if (removePointer) {
            // remove from the store
            store.splice(storeIndex, 1);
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
    }
});
