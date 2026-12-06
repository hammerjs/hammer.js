var SINGLE_TOUCH_TARGET_EVENTS = 'touchstart';
var SINGLE_TOUCH_WINDOW_EVENTS = 'touchstart touchmove touchend touchcancel blur pagehide';

/**
 * Touch events input
 * @constructor
 * @extends Input
 * @param {Manager} manager
 * @param {InputCallback} callback
 */
function SingleTouchInput(manager, callback) {
    this.evTarget = SINGLE_TOUCH_TARGET_EVENTS;
    this.evWin = SINGLE_TOUCH_WINDOW_EVENTS;
    this._visChange = true;
    this.started = false;
    /** @type {TouchEvent|null} */
    this.lastEv = null;

    Input.call(this, manager, callback);
}

inherit(SingleTouchInput, Input, {
    /**
     * handle touch events
     * @this {Input & { started: boolean, lastEv: TouchEvent|null }}
     * @param {TouchEvent} ev
     */
    handler: function TEhandler(ev) {
        var cancel = checkWindowCancel(ev);
        if (cancel) {
            if (cancel > 0 && this.started) {
                this.reset();
                cancelSessionPrevInput(this, INPUT_TYPE_TOUCH, ev);
            }
            return;
        }
        if (!isAllowedPointerType(this.manager, INPUT_TYPE_TOUCH)) {
            return;
        }
        var type = TOUCH_INPUT_MAP[ev.type];

        // Dedupe a touchstart that fired on evTarget and then bubbled to evWin
        if (ev === this.lastEv) {
            this.lastEv = null;
            return;
        }

        var isTargetStart = type === INPUT_START && ev.currentTarget === this.target;
        this.lastEv = isTargetStart ? ev : null;
        if (!isTargetStart) {
            if (!this.started) {
                return;
            }
            if (type === INPUT_START && ev.touches.length === ev.changedTouches.length) {
                this.started = false;
                cancelSessionPrevInput(this, INPUT_TYPE_TOUCH, ev);
                if (this.manager.element) {
                    this.manager.stop(true);
                }
                return;
            }
        } else if (this.started && ev.touches.length === ev.changedTouches.length) {
            var prevTarget = this.target;
            this.started = false;
            cancelSessionPrevInput(this, INPUT_TYPE_TOUCH, ev);
            if (!canContinueAfterCancel(this, prevTarget, INPUT_TYPE_TOUCH)) {
                return;
            }
        }

        var touches = normalizeSingleTouches(ev, type);

        if (isTargetStart) {
            if (!this.started) {
                this.manager.session.prevInput = null;
            }
            this.started = true;
        }

        // when done, reset the started state
        if ((type & (INPUT_END | INPUT_CANCEL)) && touches[0].length - touches[1].length === 0) {
            this.started = false;
        }

        emitInput(this, type, touches[0], touches[1], INPUT_TYPE_TOUCH, ev);
    },

    /**
     * clear active single-touch tracking state
     */
    reset: function() {
        this.started = false;
        this.lastEv = null;
    }
});

/**
 * normalize TouchLists into sorted `[all, changed]` arrays, keeping ended touches in `all`
 * @param {TouchEvent} ev
 * @param {InputEventType} type
 * @returns {TouchPair} [all, changed]
 */
function normalizeSingleTouches(ev, type) {
    var all = Array.prototype.slice.call(ev.touches);
    var changed = Array.prototype.slice.call(ev.changedTouches);

    if (type & (INPUT_END | INPUT_CANCEL)) {
        all = all.concat(changed);
    }
    if (all.length > 1) {
        all.sort(compareTouchIdentifier);
    }

    return [all, changed];
}
