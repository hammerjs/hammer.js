var SINGLE_TOUCH_TARGET_EVENTS = 'touchstart';
var SINGLE_TOUCH_WINDOW_EVENTS = 'touchstart touchmove touchend touchcancel';

/**
 * Touch events input
 * @constructor
 * @extends Input
 */
function SingleTouchInput() {
    this.evTarget = SINGLE_TOUCH_TARGET_EVENTS;
    this.evWin = SINGLE_TOUCH_WINDOW_EVENTS;
    this._started = false;
    this._lastEv = null;

    Input.apply(this, arguments);
}

inherit(SingleTouchInput, Input, {
    handler: function TEhandler(ev) {
        if (!isAllowedPointerType(this.manager, INPUT_TYPE_TOUCH)) {
            return;
        }
        var type = TOUCH_INPUT_MAP[ev.type];

        // Dedupe a touchstart that fired on evTarget and then bubbled to evWin
        if (ev === this._lastEv) {
            this._lastEv = null;
            return;
        }

        var isTargetStart = type === INPUT_START && ev.currentTarget === this.target;
        this._lastEv = isTargetStart ? ev : null;
        if (!isTargetStart) {
            if (!this._started) {
                return;
            }
            if (type === INPUT_START && ev.touches.length === ev.changedTouches.length) {
                this._started = false;
                this.manager.stop(true);
                return;
            }
        }

        var touches = normalizeSingleTouches(ev, type);

        if (isTargetStart) {
            if (!this._started) {
                this.manager.session._prevInput = null;
            }
            this._started = true;
        }

        // when done, reset the started state
        if ((type & (INPUT_END | INPUT_CANCEL)) && touches[0].length - touches[1].length === 0) {
            this._started = false;
        }

        emitInput(this, type, touches[0], touches[1], INPUT_TYPE_TOUCH, ev);
    },

    reset: function() {
        this._started = false;
        this._lastEv = null;
    }
});

/**
 * @param {Object} ev
 * @param {Number} type flag
 * @returns {Array} [all, changed]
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
