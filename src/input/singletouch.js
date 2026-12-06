var SINGLE_TOUCH_INPUT_MAP = TOUCH_INPUT_MAP;

var SINGLE_TOUCH_TARGET_EVENTS = 'touchstart';
var SINGLE_TOUCH_WINDOW_EVENTS = 'touchstart touchmove touchend touchcancel blur pagehide';

/**
 * Touch events input
 * @constructor
 * @extends Input
 */
function SingleTouchInput() {
    this.evTarget = SINGLE_TOUCH_TARGET_EVENTS;
    this.evWin = SINGLE_TOUCH_WINDOW_EVENTS;
    this._visChange = true;
    this.started = false;
    this.lastEv = null;

    Input.apply(this, arguments);
}

inherit(SingleTouchInput, Input, {
    handler: function TEhandler(ev) {
        var cancel = checkWindowCancel(ev);
        if (cancel) {
            if (cancel > 0 && this.started) {
                this.reset();
                cancelSessionPrevInput(this, INPUT_TYPE_TOUCH, ev);
            }
            return;
        }
        var type = SINGLE_TOUCH_INPUT_MAP[ev.type];

        // Dedupe a touchstart that fired on evTarget and then bubbled to evWin
        if (ev === this.lastEv) {
            this.lastEv = null;
            return;
        }

        var isTargetStart = type === INPUT_START && (!ev.currentTarget || ev.currentTarget === this.target);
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
            if (!canContinueAfterCancel(this, prevTarget)) {
                return;
            }
        }

        var touches = normalizeSingleTouches.call(this, ev, type);

        if (isTargetStart) {
            if (!this.started) {
                this.manager.session.prevInput = null;
            }
            this.started = true;
        }

        // when done, reset the started state
        if (type & (INPUT_END | INPUT_CANCEL) && touches[0].length - touches[1].length === 0) {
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
 * @this {SingleTouchInput}
 * @param {Object} ev
 * @param {Number} type flag
 * @returns {undefined|Array} [all, changed]
 */
function normalizeSingleTouches(ev, type) {
    var all = toArray(ev.touches);
    var changed = toArray(ev.changedTouches);

    if (type & (INPUT_END | INPUT_CANCEL)) {
        all = uniqueArray(all.concat(changed), 'identifier', true);
    } else if (all.length > 1) {
        all.sort(compareTouchIdentifier);
    }

    return [all, changed];
}
