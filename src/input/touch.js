var TOUCH_TARGET_EVENTS = 'touchstart touchmove touchend touchcancel';
var TOUCH_WINDOW_EVENTS = 'blur pagehide';

/**
 * Multi-user touch events input
 * @constructor
 * @extends Input
 */
function TouchInput() {
    this.evTarget = TOUCH_TARGET_EVENTS;
    this.evWin = TOUCH_WINDOW_EVENTS;
    this._visChange = true;
    this.targetIds = Object.create(null);

    Input.apply(this, arguments);
}

/**
 * emit INPUT_CANCEL for leaked touch identifiers evicted during a new touchstart
 * @param {TouchInput} input
 * @param {Object} evicted
 * @param {Event} ev
 * @returns {Boolean}
 */
function cancelEvictedTouches(input, evicted, ev) {
    var manager = input.manager;
    var prev = manager.session.prevInput;
    if (!prev || !prev.pointers.length) {
        return true;
    }
    var purged = [];
    for (var i = 0; i < prev.pointers.length; i++) {
        var ptr = prev.pointers[i];
        if (evicted[ptr.identifier]) {
            purged.push(ptr);
        }
    }
    if (!purged.length) {
        return true;
    }
    var prevTarget = input.target;
    emitInput(input, INPUT_CANCEL, prev.pointers.slice(), purged, INPUT_TYPE_TOUCH, ev);
    return canContinueAfterCancel(input, prevTarget, true);
}

inherit(TouchInput, Input, {
    handler: function MTEhandler(ev) {
        var cancel = checkWindowCancel(ev);
        if (cancel) {
            if (cancel > 0 && hasAnyKey(this.targetIds)) {
                this.reset();
                cancelSessionPrevInput(this, INPUT_TYPE_TOUCH, ev);
            }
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
 * collect keys from `targetIds` that are not present in `rawTouches` (or all keys when `clearAll` is true)
 * @param {Object} targetIds
 * @param {ArrayLike} rawTouches
 * @param {Boolean} clearAll
 * @returns {Object|null}
 */
function pruneStaleTargetIds(targetIds, rawTouches, clearAll) {
    if (!hasAnyKey(targetIds)) {
        return null;
    }
    var evicted = null;
    var activeIds = null;
    var key;
    if (!clearAll) {
        activeIds = Object.create(null);
        for (var i = 0; i < rawTouches.length; i++) {
            activeIds[rawTouches[i].identifier] = true;
        }
    }
    for (key in targetIds) {
        if (clearAll || !activeIds[key]) {
            if (!evicted) {
                evicted = Object.create(null);
            }
            evicted[key] = true;
            delete targetIds[key];
        }
    }
    return evicted;
}

/**
 * @this {TouchInput}
 * @param {Object} ev
 * @param {Number} type flag
 * @returns {undefined|Array} [all, changed]
 */
function getTouches(ev, type) {
    var rawTouches = ev.touches;
    var rawChangedTouches = ev.changedTouches;
    var targetIds = this.targetIds;
    var target = this.target;

    // purge leaked targetIds from earlier dropped touches once before single/multi paths
    if (type === INPUT_START) {
        var evicted = pruneStaleTargetIds(
            targetIds,
            rawTouches,
            rawTouches.length === 1 || rawTouches.length === rawChangedTouches.length
        );
        if (evicted && !cancelEvictedTouches(this, evicted, ev)) {
            return;
        }
        targetIds = this.targetIds;
    }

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
    var targetTouches = [],
        changedTargetTouches = [];

    // enroll newly started touches on this target only from changedTouches
    if (type === INPUT_START) {
        var inShadow = false;
        var checkedShadow = false;
        var slots = null;
        for (i = 0; i < rawChangedTouches.length; i++) {
            touch = rawChangedTouches[i];
            if (hasParent(touch.target, target)) {
                targetIds[touch.identifier] = true;
            } else {
                if (!checkedShadow) {
                    inShadow = isInShadowTarget(target, ev);
                    checkedShadow = true;
                }
                if (inShadow) {
                    if (touch.target === ev.target) {
                        targetIds[touch.identifier] = true;
                    } else {
                        if (!slots) {
                            slots = (target && typeof target.querySelectorAll === TYPE_FUNCTION) ? target.querySelectorAll('slot') : [];
                        }
                        if (isSlottedInShadowTarget(slots, touch.target)) {
                            targetIds[touch.identifier] = true;
                        }
                    }
                }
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
                if (inArray(targetTouches, id, 'identifier') < 0) {
                    targetTouches.push(touch);
                }
                delete targetIds[id];
            }
        }
    }

    // purge any remaining stale identifiers (e.g. detached child whose touchend never bubbled)
    if (type & (INPUT_END | INPUT_CANCEL)) {
        if (!rawTouches.length) {
            this.targetIds = Object.create(null);
        } else {
            pruneStaleTargetIds(targetIds, rawTouches, false);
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
