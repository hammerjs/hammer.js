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
    this._lazyWin = true;
    this.started = false;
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
            if (!this.started) {
                return;
            }
            if (type === INPUT_START && ev.touches.length === ev.changedTouches.length) {
                this.started = false;
                this._unbindWindowEvents();
                this.manager.stop(true);
                return;
            }
        }

        var touches = normalizeSingleTouches(ev, type);

        if (isTargetStart) {
            if (!this.started) {
                this.manager.session.prevInput = null;
            }
            this.started = true;
            this._bindWindowEvents();
        }

        // when done, reset the started state
        if ((type & (INPUT_END | INPUT_CANCEL)) && touches[0].length - touches[1].length === 0) {
            this.started = false;
            this._unbindWindowEvents();
        }

        this.callback(this.manager, type, {
            pointers: touches[0],
            changedPointers: touches[1],
            pointerType: INPUT_TYPE_TOUCH,
            srcEvent: ev
        });
    },

    reset: function() {
        this.started = false;
        this._lastEv = null;
        this._unbindWindowEvents();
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
        var seen = {};
        var i;
        for (i = 0; i < all.length; i++) {
            seen[all[i].identifier] = true;
        }
        for (i = 0; i < changed.length; i++) {
            if (!seen[changed[i].identifier]) {
                all.push(changed[i]);
            }
        }
    }
    if (all.length > 1) {
        all.sort(compareTouchIdentifier);
    }

    return [all, changed];
}
