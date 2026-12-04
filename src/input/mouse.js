/** @type {Record<string, InputEventType>} */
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
 * @param {Manager} manager
 * @param {InputCallback} callback
 */
function MouseInput(manager, callback) {
    this.evTarget = MOUSE_ELEMENT_EVENTS;
    this.evWin = MOUSE_WINDOW_EVENTS;
    this._lazyWin = true;
    this._visChange = true;

    this._pressed = false; // mousedown state
    /** @type {MouseEvent|null} */
    this._lastEv = null;

    Input.call(this, manager, callback);
}

inherit(MouseInput, Input, {
    /**
     * handle mouse events
     * @this {Input & { _pressed: boolean, _lastEv: MouseEvent|null }}
     * @param {MouseEvent} ev
     */
    handler: function MEhandler(ev) {
        var cancel = checkWindowCancel(ev);
        if (cancel) {
            if (cancel > 0) {
                var lastEv = this._lastEv;
                this.reset();
                if (lastEv) {
                    var blurArr = [lastEv];
                    emitInput(this, INPUT_CANCEL, blurArr, blurArr, INPUT_TYPE_MOUSE, ev);
                }
            }
            return;
        }
        var eventType = MOUSE_INPUT_MAP[ev.type];
        if (!this._pressed && !(eventType & INPUT_START)) {
            return;
        }
        if (!isAllowedPointerType(this.manager, INPUT_TYPE_MOUSE)) {
            return;
        }

        // on start we want to have the left mouse button down
        if (eventType & (INPUT_START | INPUT_END)) {
            if (ev.button !== 0) {
                return;
            }
        } else if (typeof ev.buttons === 'number' ? !(ev.buttons & 1) : ev.which !== 1) {
            eventType = INPUT_END;
        }

        if (eventType & INPUT_END) {
            this.reset();
        } else {
            this._pressed = true;
            this._lastEv = ev;
            bindWindowEvents(this);
        }

        var pointers = [ev];
        emitInput(this, eventType, pointers, pointers, INPUT_TYPE_MOUSE, ev);
    },

    /**
     * clear pressed mouse state and detach active window listeners
     * @this {Input & { _pressed: boolean, _lastEv: MouseEvent|null }}
     */
    reset: function() {
        this._pressed = false;
        this._lastEv = null;
        unbindWindowEvents(this);
    }
});
