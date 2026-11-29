var POINTER_INPUT_MAP = assign(Object.create(null), {
    pointerdown: INPUT_START,
    pointermove: INPUT_MOVE,
    pointerup: INPUT_END,
    pointercancel: INPUT_CANCEL,
    MSPointerDown: INPUT_START,
    MSPointerMove: INPUT_MOVE,
    MSPointerUp: INPUT_END,
    MSPointerCancel: INPUT_CANCEL
});

// in IE10 the pointer types is defined as an enum
var IE10_POINTER_TYPE_ENUM = assign(Object.create(null), {
    2: INPUT_TYPE_TOUCH,
    3: INPUT_TYPE_PEN,
    4: INPUT_TYPE_MOUSE,
    5: INPUT_TYPE_KINECT // see https://twitter.com/jacobrossi/status/480596438489890816
});

var POINTER_ELEMENT_EVENTS = 'pointerdown';
var POINTER_WINDOW_EVENTS = 'pointermove pointerup pointercancel blur';

// IE10 has prefixed support, and case-sensitive
if (window.MSPointerEvent && !window.PointerEvent) {
    POINTER_ELEMENT_EVENTS = 'MSPointerDown';
    POINTER_WINDOW_EVENTS = 'MSPointerMove MSPointerUp MSPointerCancel blur';
}

function normalizePointerType(pointerType) {
    return IE10_POINTER_TYPE_ENUM[pointerType] || pointerType;
}

/**
 * Pointer events input
 * @constructor
 * @extends Input
 */
function PointerEventInput() {
    this.evTarget = POINTER_ELEMENT_EVENTS;
    this.evWin = POINTER_WINDOW_EVENTS;

    Input.apply(this, arguments);

    this.store = [];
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
        if (!eventType) {
            return;
        }
        var pointerType = normalizePointerType(ev.pointerType);

        if (!isAllowedPointerType(this.manager, pointerType)) {
            return;
        }

        var isTouch = (pointerType == INPUT_TYPE_TOUCH);

        // get index of the event in the store
        var storeIndex = inArray(store, ev.pointerId, 'pointerId');

        // start and mouse must be down
        if (eventType & INPUT_START && (ev.button === 0 || isTouch)) {
            // Per W3C Pointer Events, a primary pointerdown only occurs when no other
            // pointer of that type is active; purge any leaked pointers of the same type.
            if (ev.isPrimary && store.length) {
                for (var i = store.length - 1; i >= 0; i--) {
                    if (normalizePointerType(store[i].pointerType) === pointerType) {
                        store.splice(i, 1);
                    }
                }
                storeIndex = inArray(store, ev.pointerId, 'pointerId');
            }
            if (storeIndex < 0) {
                store.push(ev);
                storeIndex = store.length - 1;
            }
        } else if (eventType & INPUT_START) {
            return;
        } else if (eventType & (INPUT_END | INPUT_CANCEL)) {
            removePointer = true;
        } else if (eventType & INPUT_MOVE && typeof ev.buttons === 'number' && (
            (pointerType === INPUT_TYPE_MOUSE && !(ev.buttons & 1)) ||
            (pointerType === INPUT_TYPE_PEN && ev.buttons === 0)
        )) {
            eventType = INPUT_END;
            removePointer = true;
        }

        // it not found, so the pointer hasn't been down (so it's probably a hover)
        if (storeIndex < 0) {
            return;
        }

        // update the event in the store
        store[storeIndex] = ev;
        var pointers = store.slice();

        if (removePointer) {
            // remove from the store
            store.splice(storeIndex, 1);
        }

        this.callback(this.manager, eventType, {
            pointers: pointers,
            changedPointers: [ev],
            pointerType: pointerType,
            srcEvent: ev
        });
    },

    reset: function() {
        this.store.length = 0;
    }
});
