/** @type {Record<string, InputEventType>} */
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
 * @param {Manager} manager
 * @param {InputCallback} callback
 */
function MouseInput(manager, callback) {
    this.evTarget = MOUSE_ELEMENT_EVENTS;
    this.evWin = MOUSE_WINDOW_EVENTS;
    this._lazyWin = true;
    this._visChange = true;

    this.pressed = false; // mousedown state
    /** @type {MouseEvent|null} */
    this.lastEv = null;
    /** @type {((ev: MouseEvent) => boolean)|null} */
    this._shouldIgnore = null;

    Input.call(this, manager, callback);
}

inherit(MouseInput, Input, {
    /**
     * handle mouse events
     * @this {Input & { pressed: boolean, lastEv: MouseEvent|null }}
     * @param {MouseEvent} ev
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
        if (!isAllowedPointerType(this.manager, INPUT_TYPE_MOUSE)) {
            return;
        }

        // on start we want to have the left mouse button down
        if (eventType & (INPUT_START | INPUT_END)) {
            if (ev.button !== 0) {
                return;
            }
            if ((eventType & INPUT_START) && this._shouldIgnore && this._shouldIgnore(ev)) {
                return;
            }
        } else if (typeof ev.buttons === 'number' ? !(ev.buttons & 1) : ev.which !== 1) {
            eventType = INPUT_END;
        }

        if (this.pressed && (eventType & INPUT_START)) {
            var prevTarget = this.target;
            var cancelArr = [this.lastEv];
            this.reset();
            emitInput(this, INPUT_CANCEL, cancelArr, cancelArr, INPUT_TYPE_MOUSE, ev);
            if (!canContinueAfterCancel(this, prevTarget, INPUT_TYPE_MOUSE)) {
                return;
            }
        }

        if (eventType & INPUT_END) {
            this.reset();
        } else {
            this.pressed = true;
            this.lastEv = ev;
            bindWindowEvents(this);
        }

        var pointers = [ev];
        emitInput(this, eventType, pointers, pointers, INPUT_TYPE_MOUSE, ev);
    },

    /**
     * clear pressed mouse state and detach active window listeners
     * @this {Input & { pressed: boolean, lastEv: MouseEvent|null }}
     */
    reset: function() {
        this.pressed = false;
        this.lastEv = null;
        unbindWindowEvents(this);
    }
});
