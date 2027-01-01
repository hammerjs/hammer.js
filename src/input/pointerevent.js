/** @type {Record<string, InputEventType>} */
var POINTER_INPUT_MAP = assign(Object.create(null), {
    pointerdown: INPUT_START,
    pointermove: INPUT_MOVE,
    pointerup: INPUT_END,
    pointercancel: INPUT_CANCEL,
    pointerout: INPUT_CANCEL,
    pointerleave: INPUT_CANCEL,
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
var PEN_EXIT_EVENTS = 'pointerout pointerleave';
var POINTER_WINDOW_EVENTS = 'pointermove pointerup pointercancel lostpointercapture dragstart contextmenu blur pagehide';

// IE10 has prefixed support, and case-sensitive
if (/** @type {any} */ (window).MSPointerEvent && !window.PointerEvent) {
    POINTER_ELEMENT_EVENTS = 'MSPointerDown';
    POINTER_WINDOW_EVENTS = 'MSPointerMove MSPointerUp MSPointerCancel dragstart contextmenu blur pagehide';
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
 * find the index of a tracked pointer event by (pointerType, pointerId) — falling back to pointerId when pointerType is empty
 * @param {PointerEvent[]} store
 * @param {number} id
 * @param {PointerType} [pointerType]
 * @returns {number}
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
 * check whether a pointer input has any active or chord-waiting pointers requiring window listeners
 * @param {Input & { store: PointerEvent[], _chords: PointerEvent[], _penRoot?: Element|null }} input
 * @param {boolean} [penStart]
 */
function syncPointerWindowEvents(input, penStart) {
    var active = input.store.length || input._chords.length;
    toggleWindowEvents(input, active);

    // Some tablets stop sending events after the pressed pen leaves range.
    // Listen on the document root because pointerleave does not bubble.
    if (penStart && !input._penRoot && input._evWinTarget) {
        var doc = input._evWinTarget.document;
        if (doc && doc.documentElement) {
            input._penRoot = doc.documentElement;
            addEventListeners(input._penRoot, PEN_EXIT_EVENTS, input.domHandler);
        }
    } else if (!active && input._penRoot) {
        removeEventListeners(input._penRoot, PEN_EXIT_EVENTS, input.domHandler);
        input._penRoot = null;
    }
}

/**
 * emit INPUT_CANCEL for purged pointer(s) and verify the manager may continue processing the incoming event
 * @param {Input & { store: PointerEvent[], _chords: PointerEvent[] }} input
 * @param {PointerEvent[]} prevPointers
 * @param {PointerEvent[]} purged
 * @param {PointerType} pointerType
 * @param {PointerEvent} ev
 * @returns {boolean}
 */
function cancelPurgedPointers(input, prevPointers, purged, pointerType, ev) {
    var target = input.target;
    syncPointerWindowEvents(input);
    emitInput(input, INPUT_CANCEL, prevPointers, purged, pointerType, ev);
    return canContinueAfterCancel(input, target, pointerType, true);
}

/**
 * release detached captured pointer(s) when lostpointercapture targets document (incl. disconnected WebKit siblings)
 * @param {Input & { store: PointerEvent[], _chords: PointerEvent[] }} input
 * @param {PointerEvent} ev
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
    syncPointerWindowEvents(input);
    emitInput(input, INPUT_CANCEL, lpcPrev, lpcChanged, emitType, ev);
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
    /** @type {PointerEvent[]} */
    this._chords = [];

    Input.call(this, manager, callback);
}

inherit(PointerEventInput, Input, {
    /**
     * handle pointer events
     * @this {Input & { store: PointerEvent[], _chords: PointerEvent[] }}
     * @param {PointerEvent} ev
     */
    handler: function PEhandler(ev) {
        var manager = this.manager;
        var store = this.store;
        var chords = this._chords;
        var removePointer = false;

        var cancel = checkWindowCancel(ev);
        if (cancel) {
            if (cancel > 0) {
                var cancelled = store.length ? store.slice() : null;
                this.reset();
                if (cancelled) {
                    emitInput(this, INPUT_CANCEL, cancelled, cancelled, normalizePointerType(cancelled[0].pointerType), ev);
                }
            }
            return;
        }

        // Look up tracked pointers before isAllowedPointerType so empty pointerType on detached events still releases.
        if (ev.type === 'lostpointercapture') {
            handleLostPointerCapture(this, ev);
            return;
        }

        var eventType = POINTER_INPUT_MAP[ev.type];
        if (!(eventType & INPUT_START) && !store.length && !chords.length) {
            return;
        }
        var pointerType = normalizePointerType(ev.pointerType);

        // Moving between elements is not a document exit.
        if ((ev.type === 'pointerout' || ev.type === 'pointerleave') &&
            (pointerType !== INPUT_TYPE_PEN || ev.relatedTarget)) {
            return;
        }

        if (!isAllowedPointerType(manager, pointerType)) {
            return;
        }

        // W3C PE L3 §5.2.3: chorded primary left-button press while a secondary button is held fires pointermove
        var fromChord = false;
        if (!(eventType & INPUT_START) && chords.length) {
            var chordIndex = findPointerIndex(chords, ev.pointerId, pointerType);
            if (chordIndex >= 0) {
                if ((eventType & (INPUT_END | INPUT_CANCEL)) || !ev.buttons) {
                    chords.splice(chordIndex, 1);
                    syncPointerWindowEvents(this);
                    return;
                }
                if (ev.buttons & 1) {
                    chords.splice(chordIndex, 1);
                    eventType = INPUT_START;
                    fromChord = true;
                } else {
                    return;
                }
            }
        }

        var storeIndex;
        if (eventType & INPUT_START) {
            // start and mouse/pen must press primary button; secondary button arms chord tracking
            if (!fromChord && ev.button !== 0 && pointerType !== INPUT_TYPE_TOUCH) {
                if (ev.buttons && !(ev.buttons & 1)) {
                    var existingChord = findPointerIndex(chords, ev.pointerId, pointerType);
                    chords[existingChord < 0 ? chords.length : existingChord] = ev;
                    syncPointerWindowEvents(this, pointerType === INPUT_TYPE_PEN);
                }
                return;
            }
            for (var c = chords.length - 1; c >= 0; c--) {
                if (normalizePointerType(chords[c].pointerType) === pointerType &&
                    (ev.isPrimary || chords[c].pointerId === ev.pointerId)) {
                    chords.splice(c, 1);
                }
            }
            // Per W3C Pointer Events, purge leaked same-type pointers on primary pointerdown or duplicate pointerId.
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
                if (purged.length && !cancelPurgedPointers(this, prevPointers, purged, pointerType, ev)) {
                    return;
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
            } else if (pointerType !== INPUT_TYPE_TOUCH && !(ev.buttons & 1)) {
                eventType = INPUT_END;
                removePointer = true;
            }
        }

        // iOS Mobile Safari / Blink zero clientX/clientY to (0, 0) on out-of-band pointercancel;
        // preserve the pointer's last tracked coordinates so cancel frames never jump to the origin.
        var snapshotEv = (eventType === INPUT_CANCEL && ev.clientX === 0 && ev.clientY === 0) ? store[storeIndex] : ev;
        store[storeIndex] = snapshotEv;
        var changed = [snapshotEv];
        var pointers = store.length === 1 ? changed : store.slice();

        if (removePointer) {
            store.splice(storeIndex, 1);
        }

        syncPointerWindowEvents(this, eventType === INPUT_START && pointerType === INPUT_TYPE_PEN);
        emitInput(this, eventType, pointers, changed, pointerType, ev);
    },

    /**
     * clear active tracked pointers and detach window listeners
     * @this {Input & { store: PointerEvent[], _chords: PointerEvent[] }}
     */
    reset: function() {
        this.store.length = 0;
        this._chords.length = 0;
        syncPointerWindowEvents(this);
    }
});
