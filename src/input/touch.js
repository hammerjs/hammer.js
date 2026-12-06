var TOUCH_TARGET_EVENTS = 'touchstart touchmove touchend touchcancel';

/** @typedef {Input & { targetIds: Record<number, boolean> }} TouchInput */

/**
 * Multi-user touch events input
 * @constructor
 * @extends Input
 * @param {Manager} manager
 * @param {InputCallback} callback
 */
function TouchInput(manager, callback) {
    this.evTarget = TOUCH_TARGET_EVENTS;
    /** @type {Record<number, boolean>} */
    this.targetIds = Object.create(null);

    Input.call(this, manager, callback);
}

inherit(TouchInput, Input, {
    /**
     * handle touch events scoped to the target element
     * @this {TouchInput}
     * @param {TouchEvent} ev
     */
    handler: function MTEhandler(ev) {
        if (!this._skipPointerTypeFilter && !isAllowedPointerType(this.manager, INPUT_TYPE_TOUCH)) {
            return;
        }
        var type = TOUCH_INPUT_MAP[ev.type];
        var touches = getTouches.call(this, ev, type);
        if (!touches) {
            return;
        }

        emitInput(this, type, touches[0], touches[1], INPUT_TYPE_TOUCH, ev);
    },

    /**
     * clear tracked target touch identifiers
     */
    reset: function() {
        this.targetIds = Object.create(null);
    }
});

/**
 * filter and sort touches belonging to this input's target
 * @this {TouchInput}
 * @param {TouchEvent} ev
 * @param {InputEventType} type
 * @returns {TouchPair|undefined} [all, changed]
 */
function getTouches(ev, type) {
    var rawTouches = ev.touches;
    var rawChangedTouches = ev.changedTouches;
    var targetIds = this.targetIds;
    var target = this.target;

    // when there is only one touch, the process can be simplified
    if (rawTouches.length === 1) {
        var singleTouch = rawTouches[0];
        if (type === INPUT_START) {
            targetIds = this.targetIds = Object.create(null);
            targetIds[singleTouch.identifier] = true;
            var startArr = [singleTouch];
            return [startArr, startArr];
        }
        if (type === INPUT_MOVE && targetIds[singleTouch.identifier]) {
            var moveArr = [singleTouch];
            return [moveArr, moveArr];
        }
    }

    var i, touch, id;

    // purge leaked targetIds from earlier dropped touches
    if (type === INPUT_START) {
        if (rawTouches.length === rawChangedTouches.length) {
            targetIds = this.targetIds = Object.create(null);
        } else {
            var trackedKeys = Object.keys(targetIds);
            if (trackedKeys.length) {
                var activeIds = Object.create(null);
                for (i = 0; i < rawTouches.length; i++) {
                    activeIds[rawTouches[i].identifier] = true;
                }
                for (i = 0; i < trackedKeys.length; i++) {
                    if (!activeIds[trackedKeys[i]]) {
                        delete targetIds[trackedKeys[i]];
                    }
                }
            }
        }
    }

    var targetTouches = [],
        changedTargetTouches = [];

    // enroll newly started touches on this target only from changedTouches
    if (type === INPUT_START) {
        for (i = 0; i < rawChangedTouches.length; i++) {
            touch = rawChangedTouches[i];
            if (hasParent(touch.target, target) || (touch.target === ev.target && isInShadowTarget(target, ev))) {
                targetIds[touch.identifier] = true;
            }
        }
    }

    // collect active target touches via tracked targetIds
    for (i = 0; i < rawTouches.length; i++) {
        touch = rawTouches[i];
        if (targetIds[touch.identifier]) {
            targetTouches.push(touch);
        }
    }

    // filter changed touches to only contain touches that exist in the collected target ids
    for (i = 0; i < rawChangedTouches.length; i++) {
        touch = rawChangedTouches[i];
        id = touch.identifier;
        if (targetIds[id]) {
            changedTargetTouches.push(touch);
            if (type & (INPUT_END | INPUT_CANCEL)) {
                targetTouches.push(touch);
                delete targetIds[id];
            }
        }
    }

    if (!changedTargetTouches.length) {
        return;
    }

    if (targetTouches.length > 1) {
        targetTouches.sort(compareTouchIdentifier);
    }

    return [
        // contains ALL target touches, including 'end' and 'cancel'
        targetTouches,
        changedTargetTouches
    ];
}
