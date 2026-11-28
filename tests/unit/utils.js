var POINTER_EVENT_MAP = {
    start: 'pointerdown',
    move: 'pointermove',
    end: 'pointerup',
    cancel: 'pointercancel'
};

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

    createTouchEvent: function(name, x, y, identifier) {
        var event = document.createEvent('Event');
        event.initEvent('touch' + name, true, true);

        event.touches = event.targetTouches = [{
            clientX: x,
            clientY: y,
            identifier: identifier || 0
        }];

        //https://developer.mozilla.org/en-US/docs/Web/API/TouchEvent.changedTouches
        event.changedTouches = [{
            clientX: x,
            clientY: y,
            identifier: identifier || 0
        }];

        return event;
    },

    createPointerEvent: function(name, x, y, identifier) {
        var id = identifier || 0;
        var event = document.createEvent('Event');
        event.initEvent(POINTER_EVENT_MAP[name], true, true);
        event.clientX = x;
        event.clientY = y;
        event.pointerId = id;
        event.pointerType = 'touch';
        event.isPrimary = id === 0;
        event.button = 0;
        event.buttons = (name === 'end' || name === 'cancel') ? 0 : 1;
        return event;
    },

    dispatchRawTouchEvent: function(el, name, x, y, identifier) {
        var event = utils.createTouchEvent(name, x, y, identifier);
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
            utils.createTouchEvent(name, x, y, identifier);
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
        var ev = {
            cancelable: true,
            prevented: false,
            preventDefault: function() {
                this.prevented = true;
            }
        };
        if (extra) {
            for (var key in extra) {
                if (Object.prototype.hasOwnProperty.call(extra, key)) {
                    ev[key] = extra[key];
                }
            }
        }
        return ev;
    },

    feedInput: function(manager, eventType, pointers, changedPointers, srcEventExtra) {
        window.$H.inputHandler(manager, eventType, {
            pointers: pointers,
            changedPointers: changedPointers || pointers,
            pointerType: 'touch',
            srcEvent: utils.createSrcEvent(srcEventExtra)
        });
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
