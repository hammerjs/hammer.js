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
    this.lastTouches = [];
    this._activeMouse = false;
    this._touchActive = false;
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
        var isTouch = (inputData.pointerType == INPUT_TYPE_TOUCH);
        var isMouse = (inputData.pointerType == INPUT_TYPE_MOUSE);

        // when we're in a touch event, record touches to de-dupe synthetic mouse events
        if (isTouch) {
            recordTouches.call(this, inputEvent, inputData);
            if (!isAllowedPointerType(manager, INPUT_TYPE_TOUCH)) {
                return;
            }
            var isFinalTouch = !!(inputEvent & (INPUT_END | INPUT_CANCEL)) &&
                (inputData.pointers.length - inputData.changedPointers.length <= 0);
            this._touchActive = !isFinalTouch;
            this._touchActiveAt = isFinalTouch ? 0 : now();
            if (this._activeMouse || this.mouse.pressed) {
                this.mouse.reset();
                this._activeMouse = false;
            }
        } else if (isMouse) {
            var isActiveMouseContinuation = this._activeMouse && !(inputEvent & INPUT_START);
            var isFromTouch = !isActiveMouseContinuation &&
                ((inputData.srcEvent && inputData.srcEvent.sourceCapabilities &&
                    inputData.srcEvent.sourceCapabilities.firesTouchEvents) ||
                isSyntheticEvent.call(this, inputData));
            if (isFromTouch) {
                this.mouse.reset();
                this._activeMouse = false;
                return;
            }
            // Self-heal if an earlier touchend/touchcancel was dropped by the browser/OS
            if (this._touchActive && (now() - this._touchActiveAt) > DEDUP_TIMEOUT) {
                this._touchActive = false;
                this._touchActiveAt = 0;
                this.touch.reset();
            }
            if (this._touchActive) {
                this.mouse.reset();
                this._activeMouse = false;
                return;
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
        this._activeMouse = false;
        this._touchActive = false;
        this._touchActiveAt = 0;
        this.touch.reset();
        this.mouse.reset();
    },

    /**
     * remove the event listeners
     */
    destroy: function destroy() {
        this._activeMouse = false;
        this._touchActive = false;
        this._touchActiveAt = 0;
        this.lastTouches.length = 0;
        this.touch.destroy();
        this.mouse.destroy();
    }
});

function recordTouches(eventType, eventData) {
    if (eventType & (INPUT_START | INPUT_END | INPUT_CANCEL)) {
        var changed = eventData.changedPointers;
        var lts = this.lastTouches;
        var t = now();
        pruneLastTouches(lts, t);
        for (var i = 0; i < changed.length; i++) {
            var touch = changed[i];
            lts.push({x: touch.clientX, y: touch.clientY, t: t});
        }
    }
}

function pruneLastTouches(lts, currentTime) {
    var cutoff = (currentTime !== undefined ? currentTime : now()) - DEDUP_TIMEOUT;
    var i = 0;
    while (i < lts.length && lts[i].t < cutoff) {
        i++;
    }
    if (i > 0) {
        lts.splice(0, i);
    }
}

function isSyntheticEvent(eventData) {
    pruneLastTouches(this.lastTouches);
    var x = eventData.srcEvent.clientX, y = eventData.srcEvent.clientY;
    for (var i = 0; i < this.lastTouches.length; i++) {
        var t = this.lastTouches[i];
        var dx = abs(x - t.x), dy = abs(y - t.y);
        if (dx <= DEDUP_DISTANCE && dy <= DEDUP_DISTANCE) {
            return true;
        }
    }
    return false;
}
