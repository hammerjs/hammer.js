const POINTER_EVENT_MAP = {
    start: 'pointerdown',
    move: 'pointermove',
    end: 'pointerup',
    cancel: 'pointercancel'
};

function copyProps(target, extra) {
    if (extra) {
        for (const [key, value] of Object.entries(extra)) {
            if (key === 'target' && target instanceof Event) {
                Object.defineProperty(target, key, {value, configurable: true, writable: true});
            } else {
                target[key] = value;
            }
        }
    }
    return target;
}

var utils = {
    /**
     * trigger simple dom event
     * @param obj
     * @param name
     */
    triggerDomEvent: function(obj, name) {
        obj.dispatchEvent(new Event(name, {bubbles: true, cancelable: true}));
    },

    createPointerEvent: function(name, x, y, identifier, extra) {
        const id = identifier || 0;
        const type = POINTER_EVENT_MAP[name] || name;
        const init = {
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: y,
            pointerId: id,
            pointerType: 'touch',
            isPrimary: id === 0,
            button: 0,
            buttons: (type === 'pointerup' || type === 'pointercancel') ? 0 : 1
        };
        const nonInit = {};
        if (extra) {
            for (const [key, value] of Object.entries(extra)) {
                if (key in init) {
                    init[key] = value;
                } else {
                    nonInit[key] = value;
                }
            }
        }
        const event = new PointerEvent(type, init);
        return copyProps(event, nonInit);
    },

    dispatchTouchEvent: function(el, name, x, y, identifier) {
        el.dispatchEvent(utils.createPointerEvent(name, x, y, identifier));
    },

    dispatchMultiTouchEvent: function(el, name, touches, changedTouches) {
        const list = changedTouches || touches;
        for (let i = 0; i < list.length; i++) {
            const t = list[i];
            const id = t.identifier !== undefined ? t.identifier : i;
            const ev = utils.createPointerEvent(name, t.clientX, t.clientY, id, {
                isPrimary: i === 0 && (touches.length <= 1 || touches[0] === t)
            });
            (t.target || el).dispatchEvent(ev);
        }
    },

    dispatchTap: function(el, x, y, count) {
        const taps = count || 1;
        for (let i = 0; i < taps; i++) {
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
            },
            composedPath: function() {
                return this.target ? [this.target] : [];
            }
        }, extra);
    },

    createInputData: function(overrides) {
        var pointers = (overrides && overrides.pointers) || [{pointerId: 1, clientX: 0, clientY: 0}];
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
        utils.feedInput(manager, eventType, [{pointerId: 1, clientX: x, clientY: y}], null, srcEventExtra);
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
