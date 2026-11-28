var utils = {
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

    dispatchTouchEvent: function(el, name, x, y, identifier) {
        var event = utils.createTouchEvent(name, x, y, identifier);
        el.dispatchEvent(event);
    },

    dispatchMultiTouchEvent: function(el, name, touches, changedTouches) {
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
