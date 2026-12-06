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
    this.primaryTouch = null;
    this.lastTouches = [];
    this._activeMouse = false;
    this._touchActiveAt = 0;

    Input.apply(this, arguments);

    var handler = bindFn(this.handler, this);
    this.touch = new TouchInput(this.manager, handler);
    this.mouse = new MouseInput(this.manager, handler);
    this.mouse._shouldIgnore = bindFn(shouldIgnoreMouseStart, this);
}

inherit(TouchMouseInput, Input, {
    /**
     * handle mouse and touch events
     * @param {Hammer} manager
     * @param {String} inputEvent
     * @param {Object} inputData
     */
    handler: function TMEhandler(manager, inputEvent, inputData) {
        var t = Date.now();

        // when we're in a touch event, record touches to de-dupe synthetic mouse event
        if (inputData.pointerType == INPUT_TYPE_TOUCH) {
            recordTouches.call(this, inputEvent, inputData, t);
            var isFinalTouch = !!(inputEvent & (INPUT_END | INPUT_CANCEL)) &&
                (inputData.pointers.length - inputData.changedPointers.length <= 0);
            this._touchActiveAt = isFinalTouch ? 0 : t;
            if (this._activeMouse && !switchChildSession(this, INPUT_TYPE_MOUSE, inputData.srcEvent, resetMouse, resetTouch)) {
                return;
            }
        } else if (inputData.pointerType == INPUT_TYPE_MOUSE) {
            var isActiveMouseContinuation = this._activeMouse && !(inputEvent & INPUT_START);
            var srcEvent = inputData.srcEvent;
            if (!isActiveMouseContinuation && isMouseFromTouch.call(this, srcEvent, t)) {
                resetMouse(this);
                return;
            }
            // Self-heal if an earlier touchend/touchcancel was dropped by the browser/OS (or clock jumped backward)
            if (this._touchActiveAt) {
                if (t >= this._touchActiveAt && (t - this._touchActiveAt) <= DEDUP_TIMEOUT) {
                    resetMouse(this);
                    return;
                }
                if (!switchChildSession(this, INPUT_TYPE_TOUCH, srcEvent, resetTouch, resetMouse)) {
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
        resetTouch(this);
    },

    /**
     * remove the event listeners
     */
    destroy: function destroy() {
        this._activeMouse = false;
        this._touchActiveAt = 0;
        this.primaryTouch = null;
        this.lastTouches.length = 0;
        this.touch.destroy();
        this.mouse.destroy();
    }
});

function resetMouse(input) {
    input.mouse.reset();
    input._activeMouse = false;
}

function resetTouch(input) {
    input._touchActiveAt = 0;
    input.primaryTouch = null;
    input.touch.reset();
}

function switchChildSession(input, prevType, srcEvent, resetOutgoing, resetIncoming) {
    var target = input.target;
    resetOutgoing(input);
    var ok = false;
    try {
        cancelSessionPrevInput(input, prevType, srcEvent);
        ok = canContinueAfterCancel(input, target);
    } finally {
        if (!ok) {
            resetIncoming(input);
        }
    }
    return ok;
}

function recordTouches(eventType, eventData, t) {
    if (eventType & (INPUT_START | INPUT_END | INPUT_CANCEL)) {
        var changed = eventData.changedPointers;
        if ((eventType & INPUT_START) && changed.length) {
            this.primaryTouch = changed[0].identifier;
        }
        var lts = this.lastTouches;
        pruneLastTouches(lts, t);
        for (var i = 0; i < changed.length; i++) {
            var touch = changed[i];
            lts.push({x: touch.clientX, y: touch.clientY, t: t});
        }
    }
}

function pruneLastTouches(lts, currentTime) {
    var cutoff = currentTime - DEDUP_TIMEOUT;
    var write = 0;
    for (var i = 0; i < lts.length; i++) {
        var lt = lts[i];
        if (lt.t >= cutoff && lt.t <= currentTime) {
            lts[write++] = lt;
        }
    }
    lts.length = write;
}

function isMouseFromTouch(srcEvent, t) {
    if (!srcEvent) {
        return false;
    }
    if (srcEvent.sourceCapabilities) {
        return !!srcEvent.sourceCapabilities.firesTouchEvents;
    }
    pruneLastTouches(this.lastTouches, t);
    var x = srcEvent.clientX, y = srcEvent.clientY;
    for (var i = 0; i < this.lastTouches.length; i++) {
        var lt = this.lastTouches[i];
        var dx = abs(x - lt.x), dy = abs(y - lt.y);
        if (dx <= DEDUP_DISTANCE && dy <= DEDUP_DISTANCE) {
            return true;
        }
    }
    return false;
}

function shouldIgnoreMouseStart(ev) {
    return isMouseFromTouch.call(this, ev, Date.now());
}
