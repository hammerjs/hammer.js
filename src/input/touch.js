var TOUCH_TARGET_EVENTS = 'touchstart touchmove touchend touchcancel';

/**
 * Multi-user touch events input
 * @constructor
 * @extends Input
 */
function TouchInput() {
    this.evTarget = TOUCH_TARGET_EVENTS;
    this.targetIds = {};

    Input.apply(this, arguments);
}

inherit(TouchInput, Input, {
    handler: function MTEhandler(ev) {
        if (!this._skipPointerTypeFilter && !isAllowedPointerType(this.manager, INPUT_TYPE_TOUCH)) {
            return;
        }
        var type = TOUCH_INPUT_MAP[ev.type];
        var touches = getTouches.call(this, ev, type);
        if (!touches) {
            return;
        }

        this.callback(this.manager, type, {
            pointers: touches[0],
            changedPointers: touches[1],
            pointerType: INPUT_TYPE_TOUCH,
            srcEvent: ev
        });
    },

    reset: function() {
        this.targetIds = {};
    }
});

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

    // when there is only one touch, the process can be simplified
    if (rawTouches.length === 1) {
        var singleTouch = rawTouches[0];
        if (type === INPUT_START) {
            targetIds = this.targetIds = {};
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
            targetIds = this.targetIds = {};
        } else {
            var trackedKeys = Object.keys(targetIds);
            if (trackedKeys.length) {
                var activeIds = {};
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
        changedTargetTouches = [],
        seenIds = {};

    // enroll newly started touches on this target only from changedTouches
    if (type === INPUT_START) {
        var targetInShadow = !!(target.getRootNode && target.getRootNode().nodeType === 11);
        var path;
        for (i = 0; i < rawChangedTouches.length; i++) {
            touch = rawChangedTouches[i];
            if (hasParent(touch.target, target)) {
                targetIds[touch.identifier] = true;
            } else if (targetInShadow && ev.composedPath) {
                if (!path) {
                    path = ev.composedPath();
                }
                if (path.indexOf(target) > -1) {
                    targetIds[touch.identifier] = true;
                }
            }
        }
    }

    // collect active target touches via tracked targetIds
    for (i = 0; i < rawTouches.length; i++) {
        touch = rawTouches[i];
        id = touch.identifier;
        if (targetIds[id] && !seenIds[id]) {
            seenIds[id] = true;
            targetTouches.push(touch);
        }
    }

    // filter changed touches to only contain touches that exist in the collected target ids
    for (i = 0; i < rawChangedTouches.length; i++) {
        touch = rawChangedTouches[i];
        id = touch.identifier;
        if (targetIds[id]) {
            changedTargetTouches.push(touch);
            if (!seenIds[id]) {
                seenIds[id] = true;
                targetTouches.push(touch);
            }
            if (type & (INPUT_END | INPUT_CANCEL)) {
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
