var POINTER_EVENT_MAP = {
    start: 'pointerdown',
    move: 'pointermove',
    end: 'pointerup',
    cancel: 'pointercancel'
};

function copyProps(target, extra) {
    if (extra) {
        for (var key in extra) {
            if (Object.prototype.hasOwnProperty.call(extra, key)) {
                target[key] = extra[key];
            }
        }
    }
    return target;
}

var utils = {
    inputMode: 'pointer',

    /**
     * trigger simple dom event
     * @param obj
     * @param name
     */
    triggerDomEvent: function(obj, name) {
        var event = document.createEvent('Event');
        event.initEvent(name, true, true);
        obj.dispatchEvent(event);
    },

    createTouchEvent: function(name, x, y, identifier, target) {
        var event = document.createEvent('Event');
        event.initEvent('touch' + name, true, true);

        var touch = {
            clientX: x,
            clientY: y,
            identifier: identifier || 0
        };
        if (target) {
            touch.target = target;
        }
        event.touches = event.targetTouches = [touch];

        //https://developer.mozilla.org/en-US/docs/Web/API/TouchEvent.changedTouches
        event.changedTouches = [touch];

        return event;
    },

    createPointerEvent: function(name, x, y, identifier, extra) {
        var id = identifier || 0;
        var type = POINTER_EVENT_MAP[name] || name;
        var event = document.createEvent('Event');
        event.initEvent(type, true, true);
        event.clientX = x;
        event.clientY = y;
        event.pointerId = id;
        event.pointerType = 'touch';
        event.isPrimary = id === 0;
        event.button = 0;
        event.buttons = (type === 'pointerup' || type === 'pointercancel') ? 0 : 1;
        return copyProps(event, extra);
    },

    createMouseEvent: function(type, x, y, extra) {
        var event = document.createEvent('Event');
        event.initEvent(type, true, true);
        event.clientX = x;
        event.clientY = y;
        event.button = 0;
        event.buttons = type === 'mouseup' ? 0 : 1;
        event.which = 1;
        return copyProps(event, extra);
    },

    dispatchMouseEvent: function(el, type, x, y, extra) {
        el.dispatchEvent(utils.createMouseEvent(type, x, y, extra));
    },

    dispatchMouseTap: function(el, x, y) {
        utils.dispatchMouseEvent(el, 'mousedown', x, y);
        utils.dispatchMouseEvent(el, 'mouseup', x, y);
    },

    dispatchRawTouchEvent: function(el, name, x, y, identifier) {
        var event = utils.createTouchEvent(name, x, y, identifier, el);
        el.dispatchEvent(event);
    },

    dispatchRawTap: function(el, x, y, count) {
        var taps = count || 1;
        for (var i = 0; i < taps; i++) {
            utils.dispatchRawTouchEvent(el, 'start', x, y);
            utils.dispatchRawTouchEvent(el, 'end', x, y);
        }
    },

    dispatchTouchEvent: function(el, name, x, y, identifier) {
        var event = utils.inputMode === 'pointer' ?
            utils.createPointerEvent(name, x, y, identifier) :
            utils.createTouchEvent(name, x, y, identifier, el);
        el.dispatchEvent(event);
    },

    dispatchMultiTouchEvent: function(el, name, touches, changedTouches) {
        if (utils.inputMode === 'pointer') {
            var list = changedTouches || touches;
            for (var i = 0; i < list.length; i++) {
                var t = list[i];
                var id = t.identifier !== undefined ? t.identifier : i;
                var ev = utils.createPointerEvent(name, t.clientX, t.clientY, id);
                ev.isPrimary = i === 0 && (touches.length <= 1 || touches[0] === t);
                (t.target || el).dispatchEvent(ev);
            }
            return;
        }
        var event = document.createEvent('Event');
        event.initEvent('touch' + name, true, true);
        event.touches = event.targetTouches = touches;
        event.changedTouches = changedTouches || touches;
        el.dispatchEvent(event);
    },

    dispatchTap: function(el, x, y, count) {
        var taps = count || 1;
        for (var i = 0; i < taps; i++) {
            utils.dispatchTouchEvent(el, 'start', x, y);
            utils.dispatchTouchEvent(el, 'end', x, y);
        }
    },

    createSrcEvent: function(extra) {
        return copyProps({
            cancelable: true,
            prevented: false,
            preventDefault: function() {
                this.prevented = true;
            }
        }, extra);
    },

    createInputData: function(overrides) {
        var pointers = (overrides && overrides.pointers) || [{clientX: 0, clientY: 0}];
        var data = copyProps({
            eventType: window.$H.INPUT_MOVE,
            pointers: pointers,
            changedPointers: pointers,
            maxPointers: pointers.length,
            distance: 0,
            deltaX: 0,
            deltaY: 0,
            deltaTime: 20,
            direction: window.Hammer.DIRECTION_RIGHT,
            offsetDirection: window.Hammer.DIRECTION_RIGHT,
            srcEvent: utils.createSrcEvent()
        }, overrides);
        if (overrides && overrides.direction !== undefined && overrides.offsetDirection === undefined) {
            data.offsetDirection = overrides.direction;
        }
        return data;
    },

    feedInput: function(manager, eventType, pointers, changedPointers, srcEventExtra) {
        window.$H.inputHandler(manager, eventType, {
            pointers: pointers,
            changedPointers: changedPointers || pointers,
            pointerType: 'touch',
            srcEvent: utils.createSrcEvent(srcEventExtra)
        });
    },

    feedPoint: function(manager, eventType, x, y, srcEventExtra) {
        utils.feedInput(manager, eventType, [{clientX: x, clientY: y}], null, srcEventExtra);
    },

    recordEvents: function(manager, eventNames) {
        var recorded = [];
        manager.on(eventNames, function(ev) {
            recorded.push(ev.type);
        });
        return recorded;
    },

    createHitArea: function(parent) {
        if (parent == null) {
            parent = document.getElementById('qunit-fixture');
        }
        var hitArea = document.createElement('div');
        hitArea.style.background = '#eee';
        hitArea.style.height = '300px';

        parent.appendChild(hitArea);
        return hitArea;
    }
};
