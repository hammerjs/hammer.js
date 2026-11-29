var TOUCH_INPUT_MAP = createMap({
    touchstart: INPUT_START,
    touchmove: INPUT_MOVE,
    touchend: INPUT_END,
    touchcancel: INPUT_CANCEL
});

var TOUCH_TARGET_EVENTS = 'touchstart touchmove touchend touchcancel';

/**
 * Multi-user touch events input
 * @constructor
 * @extends Input
 */
function TouchInput() {
    this.evTarget = TOUCH_TARGET_EVENTS;
    this.targetIds = createMap();

    Input.apply(this, arguments);
}

inherit(TouchInput, Input, {
    handler: function MTEhandler(ev) {
        if (!this._skipPointerTypeFilter && !isAllowedPointerType(this.manager, INPUT_TYPE_TOUCH)) {
            return;
        }
        var type = TOUCH_INPUT_MAP[ev.type];
        if (!type) {
            return;
        }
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
        this.targetIds = createMap();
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
            var singleTarget = singleTouch.target || ev.target;
            if (!hasParent(singleTarget, target) &&
                !(ev.composedPath && isInComposedPath(singleTarget, target, ev.composedPath()))) {
                return;
            }
            targetIds = this.targetIds = createMap();
            targetIds[singleTouch.identifier] = true;
            var startArr = [singleTouch];
            return [startArr, startArr];
        }
        if (type === INPUT_MOVE && targetIds[singleTouch.identifier]) {
            var moveArr = [singleTouch];
            return [moveArr, moveArr];
        }
    }

    // simultaneous fresh multi-touch start: purge leaked targetIds from earlier dropped touches
    if (type === INPUT_START && rawTouches.length === rawChangedTouches.length) {
        targetIds = this.targetIds = createMap();
    }

    var i, touch, id, touchTarget, composedPath,
        targetTouches = [],
        changedTargetTouches = [],
        seenIds = createMap();

    // enroll newly started touches on this target only from changedTouches
    if (type === INPUT_START) {
        for (i = 0; i < rawChangedTouches.length; i++) {
            touch = rawChangedTouches[i];
            touchTarget = touch.target || ev.target;
            if (hasParent(touchTarget, target) ||
                (ev.composedPath && isInComposedPath(
                    touchTarget,
                    target,
                    composedPath !== undefined ? composedPath : (composedPath = ev.composedPath())
                ))) {
                targetIds[touch.identifier] = true;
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
        }

        // cleanup removed touches
        if (type & (INPUT_END | INPUT_CANCEL)) {
            delete targetIds[id];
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
