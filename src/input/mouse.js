var MOUSE_INPUT_MAP = {
    mousedown: INPUT_START,
    mousemove: INPUT_MOVE,
    mouseup: INPUT_END
};

var MOUSE_ELEMENT_EVENTS = 'mousedown';
var MOUSE_WINDOW_EVENTS = 'mousemove mouseup dragstart blur';

/**
 * Mouse events input
 * @constructor
 * @extends Input
 */
function MouseInput() {
    this.evTarget = MOUSE_ELEMENT_EVENTS;
    this.evWin = MOUSE_WINDOW_EVENTS;
    this._lazyWin = true;
    this._visChange = true;

    this.pressed = false; // mousedown state
    this.lastEv = null;

    Input.apply(this, arguments);
}

inherit(MouseInput, Input, {
    /**
     * handle mouse events
     * @param {Object} ev
     */
    handler: function MEhandler(ev) {
        if (ev.type === 'blur' || ev.type === 'visibilitychange' || ev.type === 'dragstart') {
            var doc = this._evWinTarget && this._evWinTarget.document;
            var visTarget = (ev.target && ev.target.visibilityState !== undefined) ? ev.target : doc;
            if ((ev.type === 'visibilitychange' && (!visTarget || visTarget.visibilityState !== 'hidden')) ||
                (ev.type === 'dragstart' && ev.defaultPrevented)) {
                return;
            }
            var lastEv = this.lastEv;
            this.pressed = false;
            this.lastEv = null;
            this._unbindWindowEvents();
            if (lastEv) {
                var blurArr = [lastEv];
                this.callback(this.manager, INPUT_CANCEL, {
                    pointers: blurArr,
                    changedPointers: blurArr,
                    pointerType: INPUT_TYPE_MOUSE,
                    srcEvent: ev
                });
            }
            return;
        }
        var eventType = MOUSE_INPUT_MAP[ev.type];
        if (!this.pressed && !(eventType & INPUT_START)) {
            return;
        }
        if (!isAllowedPointerType(this.manager, INPUT_TYPE_MOUSE)) {
            return;
        }

        // on start we want to have the left mouse button down
        if (eventType & INPUT_START) {
            if (ev.button !== 0) {
                return;
            }
            this.pressed = true;
        } else if (eventType & INPUT_END) {
            if (ev.button !== 0) {
                return;
            }
        } else if (typeof ev.buttons === 'number' ? !(ev.buttons & 1) : ev.which !== 1) {
            eventType = INPUT_END;
        }

        if (eventType & INPUT_END) {
            this.pressed = false;
            this.lastEv = null;
            this._unbindWindowEvents();
        } else {
            this.lastEv = ev;
            this._bindWindowEvents();
        }

        var pointers = [ev];
        this.callback(this.manager, eventType, {
            pointers: pointers,
            changedPointers: pointers,
            pointerType: INPUT_TYPE_MOUSE,
            srcEvent: ev
        });
    },

    reset: function() {
        this.pressed = false;
        this.lastEv = null;
        this._unbindWindowEvents();
    }
});
