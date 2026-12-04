/**
 * Combined touch and mouse input
 *
 * Touch has a higher priority then mouse, and while touching no mouse events are allowed.
 * This because touch devices also emit mouse events while doing a touch.
 *
 * @constructor
 * @extends Input
 */

var DEDUP_TIMEOUT = 2500;
var DEDUP_DISTANCE = 25;

function TouchMouseInput() {
    this._lastTouches = [];
    this._activeMouse = false;
    this._touchActiveAt = 0;

    Input.apply(this, arguments);

    var handler = bindFn(this.handler, this);
    this.touch = new TouchInput(this.manager, handler);
    this.touch._skipPointerTypeFilter = true;
    this.mouse = new MouseInput(this.manager, handler);
}

inherit(TouchMouseInput, Input, {
    /**
     * handle mouse and touch events
     * @param {Manager} manager
     * @param {Number} inputEvent
     * @param {Object} inputData
     */
    handler: function TMEhandler(manager, inputEvent, inputData) {
        var t = now();

        // when we're in a touch event, record touches to de-dupe synthetic mouse events
        if (inputData.pointerType === INPUT_TYPE_TOUCH) {
            recordTouches.call(this, inputEvent, inputData, t);
            if (!isAllowedPointerType(manager, INPUT_TYPE_TOUCH)) {
                return;
            }
            var isFinalTouch = !!(inputEvent & (INPUT_END | INPUT_CANCEL)) &&
                (inputData.pointers.length - inputData.changedPointers.length <= 0);
            this._touchActiveAt = isFinalTouch ? 0 : t;
            if (this._activeMouse) {
                resetMouse(this);
                cancelPrevSession(this, manager, INPUT_TYPE_MOUSE, inputData.srcEvent);
            }
        } else {
            var isActiveMouseContinuation = this._activeMouse && !(inputEvent & INPUT_START);
            var srcEvent = inputData.srcEvent;
            var isFromTouch = !isActiveMouseContinuation && (srcEvent.sourceCapabilities ?
                srcEvent.sourceCapabilities.firesTouchEvents :
                isSyntheticEvent.call(this, inputData, t));
            if (isFromTouch) {
                resetMouse(this);
                return;
            }
            // Self-heal if an earlier touchend/touchcancel was dropped by the browser/OS
            if (this._touchActiveAt) {
                if ((t - this._touchActiveAt) > DEDUP_TIMEOUT) {
                    this._touchActiveAt = 0;
                    this.touch.reset();
                    cancelPrevSession(this, manager, INPUT_TYPE_TOUCH, srcEvent);
                } else {
                    resetMouse(this);
                    return;
                }
            }
            if (inputEvent & INPUT_START) {
                this._activeMouse = true;
            } else if (inputEvent & (INPUT_END | INPUT_CANCEL)) {
                this._activeMouse = false;
            }
        }

        this.callback(manager, inputEvent, inputData);
    },

    /**
     * bind the event listeners (used when inputTarget changes via Manager.set)
     */
    init: function init() {
        if (this.touch) {
            this.touch.target = this.target;
            this.touch.init();
        }
        if (this.mouse) {
            this.mouse.target = this.target;
            this.mouse.init();
        }
    },

    /**
     * clear tracked active pointer state on child inputs
     */
    reset: function reset() {
        resetMouse(this);
        this._touchActiveAt = 0;
        this.touch.reset();
    },

    /**
     * remove the event listeners
     */
    destroy: function destroy() {
        this._activeMouse = false;
        this._touchActiveAt = 0;
        this._lastTouches.length = 0;
        this.touch.destroy();
        this.mouse.destroy();
    }
});

function resetMouse(input) {
    input.mouse.reset();
    input._activeMouse = false;
}

function recordTouches(eventType, eventData, t) {
    if (eventType & (INPUT_START | INPUT_END | INPUT_CANCEL)) {
        var changed = eventData.changedPointers;
        var lts = this._lastTouches;
        pruneLastTouches(lts, t);
        for (var i = 0; i < changed.length; i++) {
            var touch = changed[i];
            lts.push({x: touch.clientX, y: touch.clientY, t: t});
        }
    }
}

function pruneLastTouches(lts, currentTime) {
    var cutoff = currentTime - DEDUP_TIMEOUT;
    var i = 0;
    while (i < lts.length && lts[i].t < cutoff) {
        i++;
    }
    if (i > 0) {
        lts.splice(0, i);
    }
}

function isSyntheticEvent(eventData, t) {
    pruneLastTouches(this._lastTouches, t);
    var x = eventData.srcEvent.clientX, y = eventData.srcEvent.clientY;
    for (var i = 0; i < this._lastTouches.length; i++) {
        var lt = this._lastTouches[i];
        var dx = abs(x - lt.x), dy = abs(y - lt.y);
        if (dx <= DEDUP_DISTANCE && dy <= DEDUP_DISTANCE) {
            return true;
        }
    }
    return false;
}

function cancelPrevSession(input, manager, pointerType, srcEvent) {
    var prev = manager.session._prevInput;
    if (prev && prev.pointers.length) {
        emitInput(input, INPUT_CANCEL, prev.pointers, prev.pointers, pointerType, srcEvent);
    }
}
