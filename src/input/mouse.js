var MOUSE_INPUT_MAP = assign(Object.create(null), {
    mousedown: INPUT_START,
    mousemove: INPUT_MOVE,
    mouseup: INPUT_END
});

var MOUSE_ELEMENT_EVENTS = 'mousedown';
var MOUSE_WINDOW_EVENTS = 'mousemove mouseup dragstart contextmenu blur pagehide';

/**
 * Mouse events input
 * @constructor
 * @extends Input
 */
function MouseInput() {
    this.evTarget = MOUSE_ELEMENT_EVENTS;
    this.evWin = MOUSE_WINDOW_EVENTS;
    this._visChange = true;

    this.pressed = false; // mousedown state
    this.lastEv = null;
    this._shouldIgnore = null;

    Input.apply(this, arguments);
}

inherit(MouseInput, Input, {
    /**
     * handle mouse events
     * @param {Object} ev
     */
    handler: function MEhandler(ev) {
        var cancel = checkWindowCancel(ev);
        if (cancel) {
            if (cancel > 0) {
                var lastEv = this.lastEv;
                this.reset();
                if (lastEv) {
                    var blurArr = [lastEv];
                    emitInput(this, INPUT_CANCEL, blurArr, blurArr, INPUT_TYPE_MOUSE, ev);
                }
            }
            return;
        }
        var eventType = MOUSE_INPUT_MAP[ev.type];
        if (!this.pressed && !(eventType & INPUT_START)) {
            return;
        }

        // on start/end we only track the primary (left) mouse button
        if (eventType & (INPUT_START | INPUT_END)) {
            if (ev.button !== 0) {
                return;
            }
            if ((eventType & INPUT_START) && this._shouldIgnore && this._shouldIgnore(ev)) {
                return;
            }
        } else if ((eventType & INPUT_MOVE) && ev.which !== 1 && !(ev.buttons & 1)) {
            eventType = INPUT_END;
        }

        if (this.pressed && (eventType & INPUT_START)) {
            var prevTarget = this.target;
            var cancelArr = [this.lastEv];
            this.reset();
            emitInput(this, INPUT_CANCEL, cancelArr, cancelArr, INPUT_TYPE_MOUSE, ev);
            if (!canContinueAfterCancel(this, prevTarget)) {
                return;
            }
        }

        if (eventType & INPUT_END) {
            this.reset();
        } else {
            this.pressed = true;
            this.lastEv = ev;
        }

        var pointers = [ev];
        emitInput(this, eventType, pointers, pointers, INPUT_TYPE_MOUSE, ev);
    },

    /**
     * clear pressed mouse state
     */
    reset: function() {
        this.pressed = false;
        this.lastEv = null;
    }
});
