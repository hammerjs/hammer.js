const POINTER_INPUT_MAP = new Map([
    ['pointerdown', INPUT_START],
    ['pointermove', INPUT_MOVE],
    ['pointerup', INPUT_END],
    ['pointercancel', INPUT_CANCEL]
]);

const POINTER_ELEMENT_EVENTS = 'pointerdown';
const POINTER_WINDOW_EVENTS = 'pointermove pointerup pointercancel blur';

/**
 * Pointer events input
 * @extends Input
 */
class PointerEventInput extends Input {
    constructor(manager, callback) {
        super(manager, callback);
        this.store = [];
    }

    /**
     * handle pointer events
     * @param {Event} ev
     */
    handler(ev) {
        const {store} = this;
        let removePointer = false;

        if (ev.type === 'blur') {
            if (store.length) {
                const cancelled = store.slice();
                store.length = 0;
                this.callback(this.manager, INPUT_CANCEL, {
                    pointers: cancelled,
                    changedPointers: cancelled,
                    pointerType: cancelled[0].pointerType,
                    srcEvent: ev
                });
            }
            return;
        }

        let eventType = POINTER_INPUT_MAP.get(ev.type);
        if (!eventType || (!(eventType & INPUT_START) && !store.length)) {
            return;
        }
        const {pointerType} = ev;

        if (!isAllowedPointerType(this.manager, pointerType)) {
            return;
        }

        let storeIndex;
        if (eventType & INPUT_START) {
            // start and mouse must be down
            if (ev.button !== 0 && pointerType !== INPUT_TYPE_TOUCH) {
                return;
            }
            // Per W3C Pointer Events, a primary pointerdown only occurs when no other
            // pointer of that type is active; purge any leaked pointers of the same type.
            if (ev.isPrimary && store.length) {
                for (let i = store.length - 1; i >= 0; i--) {
                    if (store[i].pointerType === pointerType) {
                        store.splice(i, 1);
                    }
                }
            }
            storeIndex = store.findIndex((p) => p.pointerId === ev.pointerId);
            if (storeIndex < 0) {
                store.push(ev);
                storeIndex = store.length - 1;
            }
        } else {
            storeIndex = store.findIndex((p) => p.pointerId === ev.pointerId);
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
        const pointers = store.slice();

        if (removePointer) {
            // remove from the store
            store.splice(storeIndex, 1);
        }

        this.callback(this.manager, eventType, {
            pointers,
            changedPointers: [ev],
            pointerType,
            srcEvent: ev
        });
    }

    reset() {
        this.store.length = 0;
    }
}

PointerEventInput.prototype.evTarget = POINTER_ELEMENT_EVENTS;
PointerEventInput.prototype.evWin = POINTER_WINDOW_EVENTS;
