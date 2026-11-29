var TOUCH_INPUT_MAP = assign(Object.create(null), {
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
    this.targetIds = Object.create(null);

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
        this.targetIds = Object.create(null);
    }
});

function compareTouchIdentifier(a, b) {
    return a.identifier > b.identifier ? 1 : a.identifier < b.identifier ? -1 : 0;
}

/**
 * @this {TouchInput}
 * @param {Object} ev
 * @param {Number} type flag
 * @returns {undefined|Array} [all, changed]
 */
function getTouches(ev, type) {
    var rawTouches = ev.touches;
    var targetIds = this.targetIds;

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

    var i, touch, id,
        rawChangedTouches = ev.changedTouches,
        targetTouches = [],
        changedTargetTouches = [],
        seenIds = Object.create(null),
        target = this.target,
        composedPath = null,
        targetPathIdx = -2;

    // get target touches from touches
    for (i = 0; i < rawTouches.length; i++) {
        touch = rawTouches[i];
        id = touch.identifier;
        if (!targetIds[id] && !hasParent(touch.target, target)) {
            if (targetPathIdx === -2) {
                composedPath = ev.composedPath ? ev.composedPath() : null;
                targetPathIdx = composedPath ? inArray(composedPath, target) : -1;
            }
            if (targetPathIdx < 0) {
                continue;
            }
            var touchPathIdx = inArray(composedPath, touch.target);
            if (touchPathIdx < 0 || touchPathIdx > targetPathIdx) {
                continue;
            }
        }
        if (type === INPUT_START) {
            targetIds[id] = true;
        }
        if (!seenIds[id]) {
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
