var DEDUP_TIMEOUT = 2500;
var DEDUP_DISTANCE = 25;

/**
 * @typedef {{ x: number, y: number, t: number }} RecordedTouch
 * @typedef {Input & {
 *   lastTouches: RecordedTouch[], _activeMouse: boolean, _touchActiveAt: number,
 *   touch: TouchInput, mouse: Input
 * }} TouchMouseInput
 */

/**
 * Combined touch and mouse input
 *
 * Touch has a higher priority than mouse, and while touching no mouse events are allowed.
 * This is because touch devices also emit synthetic mouse events while doing a touch.
 *
 * @constructor
 * @extends Input
 * @param {Manager} manager
 * @param {InputCallback} callback
 */
function TouchMouseInput(manager, callback) {
    /** @type {RecordedTouch[]} */
    this.lastTouches = [];
    this._activeMouse = false;
    this._touchActiveAt = 0;

    Input.call(this, manager, callback);

    var handler = bindFn(this.handler, this);
    this.touch = new TouchInput(this.manager, handler);
    this.touch._skipPointerTypeFilter = true;
    this.mouse = new MouseInput(this.manager, handler);
}

inherit(TouchMouseInput, Input, {
    /**
     * handle mouse and touch events
     * @this {TouchMouseInput}
     * @param {Manager} manager
     * @param {InputEventType} inputEvent
     * @param {RawInputData} inputData
     */
    handler: function TMEhandler(manager, inputEvent, inputData) {
        var t = Date.now();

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
                var touchTarget = this.target;
                resetMouse(this);
                cancelPrevSession(this, INPUT_TYPE_MOUSE, inputData.srcEvent);
                if (!canContinueAfterCancel(this, touchTarget, INPUT_TYPE_TOUCH)) {
                    this._touchActiveAt = 0;
                    this.touch.reset();
                    return;
                }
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
            // Self-heal if an earlier touchend/touchcancel was dropped by the browser/OS (or clock jumped backward)
            if (this._touchActiveAt) {
                if (t < this._touchActiveAt || (t - this._touchActiveAt) > DEDUP_TIMEOUT) {
                    var mouseTarget = this.target;
                    this._touchActiveAt = 0;
                    this.touch.reset();
                    cancelPrevSession(this, INPUT_TYPE_TOUCH, srcEvent);
                    if (!canContinueAfterCancel(this, mouseTarget, inputData.pointerType)) {
                        resetMouse(this);
                        return;
                    }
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
     * @this {TouchMouseInput}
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
        this.lastTouches.length = 0;
        this.touch.destroy();
        this.mouse.destroy();
    }
});

/**
 * reset child mouse input state and clear active mouse tracking
 * @param {TouchMouseInput} input
 */
function resetMouse(input) {
    input.mouse.reset();
    input._activeMouse = false;
}

/**
 * record touch start/end/cancel coordinates and timestamps to filter subsequent synthetic mouse events
 * @this {TouchMouseInput}
 * @param {InputEventType} eventType
 * @param {RawInputData} eventData
 * @param {number} t
 */
function recordTouches(eventType, eventData, t) {
    if (eventType & (INPUT_START | INPUT_END | INPUT_CANCEL)) {
        var changed = eventData.changedPointers;
        var lts = this.lastTouches;
        pruneLastTouches(lts, t);
        for (var i = 0; i < changed.length; i++) {
            var touch = changed[i];
            lts.push({x: touch.clientX, y: touch.clientY, t: t});
        }
    }
}

/**
 * discard recorded touches older than DEDUP_TIMEOUT or from ahead of a backward wall-clock jump
 * @param {RecordedTouch[]} lts
 * @param {number} currentTime
 */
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

/**
 * check whether a mouse event falls within DEDUP_DISTANCE/DEDUP_TIMEOUT of a recent touch
 * @this {TouchMouseInput}
 * @param {RawInputData} eventData
 * @param {number} t
 * @returns {boolean}
 */
function isSyntheticEvent(eventData, t) {
    pruneLastTouches(this.lastTouches, t);
    var x = eventData.srcEvent.clientX, y = eventData.srcEvent.clientY;
    for (var i = 0; i < this.lastTouches.length; i++) {
        var lt = this.lastTouches[i];
        var dx = abs(x - lt.x), dy = abs(y - lt.y);
        if (dx <= DEDUP_DISTANCE && dy <= DEDUP_DISTANCE) {
            return true;
        }
    }
    return false;
}

/**
 * emit a synthetic cancel event when switching between active mouse and touch sessions
 * @param {TouchMouseInput} input
 * @param {PointerType} pointerType
 * @param {Event} srcEvent
 */
function cancelPrevSession(input, pointerType, srcEvent) {
    var prev = input.manager.session.prevInput;
    if (prev && prev.pointers.length) {
        emitInput(input, INPUT_CANCEL, prev.pointers, prev.pointers, pointerType, srcEvent);
    }
}
