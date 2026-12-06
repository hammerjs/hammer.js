import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, manager;

function spyAddEventListener(target) {
    var calls = [];
    var orig = target.addEventListener;
    target.addEventListener = function(type, fn, opts) {
        calls.push({type: type, opts: opts});
        return orig.call(this, type, fn, opts);
    };
    return {
        calls: calls,
        clear: function() {
            calls.length = 0;
        },
        first: function(type) {
            return calls.filter(function(item) { return item.type === type; })[0];
        },
        byType: function() {
            var map = {};
            calls.forEach(function(item) {
                map[item.type] = item.opts;
            });
            return map;
        },
        restore: function() {
            target.addEventListener = orig;
        }
    };
}

describe('Input: Common (pointerTypes, lifecycle & passive listeners)', function() {
    beforeEach(function() {
            el = utils.createHitArea();
        });

    afterEach(function() {
            if (manager) {
                manager.destroy();
                manager = null;
            }
        });

    it('default Hammer(el) auto-selects PointerEventInput when PointerEvent is supported and TouchMouseInput otherwise', function() {
        manager = new Hammer(el);
        if (utils.inputMode === 'pointer') {
            expect(manager.input instanceof Hammer.PointerEventInput, 'auto-selects PointerEventInput when window.PointerEvent is present').toBeTruthy();
        } else {
            expect(manager.input instanceof Hammer.TouchMouseInput, 'auto-selects TouchMouseInput in legacy touch mode').toBeTruthy();
        }
    });

    it('Input unbinds DOM listeners on destroy and resets active Touch/SingleTouch state on set(inputTarget)', function() {
        var newTarget = utils.createHitArea();

        var domTaps = 0;
        var handlerInvoked = 0;
        var onDomTap = function() { domTaps++; };
        el.addEventListener('tap', onDomTap);
        manager = new Hammer.Manager(el, {
            domEvents: true,
            inputClass: Hammer.MouseInput,
            recognizers: [[Hammer.Tap]]
        });
        var origHandler = manager.input.handler;
        manager.input.handler = function() {
            handlerInvoked++;
            return origHandler.apply(this, arguments);
        };
        utils.dispatchMouseEvent(el, 'mousedown', 10, 10);
        expect(handlerInvoked, 'handler invoked before destroy').toBe(1);
        manager.destroy();
        utils.dispatchMouseEvent(window, 'mouseup', 10, 10);
        utils.dispatchMouseTap(el, 10, 10);
        expect(handlerInvoked, 'DOM listeners unbound so input.handler is never called after destroy()').toBe(1);
        expect(domTaps, 'no DOM tap event fires after manager.destroy()').toBe(0);
        el.removeEventListener('tap', onDomTap);

        var t1 = {identifier: 1, clientX: 10, clientY: 10, target: el};
        manager = new Hammer.Manager(el, {inputClass: Hammer.SingleTouchInput, recognizers: []});
        manager.input.handler({type: 'touchstart', currentTarget: el, touches: [t1], changedTouches: [t1]});
        expect(manager.input.started, 'SingleTouchInput started before inputTarget change').toBe(true);
        manager.set({inputTarget: newTarget});
        expect(manager.input.started, 'SingleTouchInput.started reset when inputTarget is updated').toBe(false);
        manager.destroy();

        manager = new Hammer.Manager(el, {inputClass: Hammer.TouchInput, recognizers: []});
        manager.input.handler({type: 'touchstart', touches: [t1], changedTouches: [t1]});
        expect(manager.input.targetIds[1], 'TouchInput tracked touch before inputTarget change').toBe(true);
        manager.set({inputTarget: newTarget});
        expect(manager.input.targetIds[1], 'TouchInput.targetIds reset when inputTarget is updated').toBe(undefined);
    });

    it('MouseInput, PointerEventInput, TouchInput, SingleTouchInput, and TouchMouseInput bind and rebind on Manager.set({inputTarget})', function() {
        var pointerId = 1;
        var cases = [
            {
                name: 'MouseInput',
                InputClass: Hammer.MouseInput,
                tap: function(target) { utils.dispatchMouseTap(target, 40, 40); }
            },
            {
                name: 'PointerEventInput',
                InputClass: Hammer.PointerEventInput,
                tap: function(target) {
                    var id = pointerId++;
                    target.dispatchEvent(utils.createPointerEvent('start', 40, 40, id, {isPrimary: true}));
                    target.dispatchEvent(utils.createPointerEvent('end', 40, 40, id, {isPrimary: true}));
                }
            },
            {
                name: 'TouchInput',
                InputClass: Hammer.TouchInput,
                tap: function(target) { utils.dispatchRawTap(target, 45, 45); }
            },
            {
                name: 'SingleTouchInput',
                InputClass: Hammer.SingleTouchInput,
                tap: function(target) { utils.dispatchRawTap(target, 45, 45); }
            },
            {
                name: 'TouchMouseInput',
                InputClass: Hammer.TouchMouseInput,
                tap: function(target) { utils.dispatchRawTap(target, 50, 50); },
                extraTap: function(target) { utils.dispatchMouseTap(target, 200, 200); }
            }
        ];

        cases.forEach(function(c) {
            var targetA = utils.createHitArea();
            var targetB = utils.createHitArea();
            var tapCount = 0;

            manager = new Hammer.Manager(el, {
                inputClass: c.InputClass,
                inputTarget: targetA,
                recognizers: [[Hammer.Tap]]
            });
            manager.on('tap', function() {
                tapCount++;
            });

            c.tap(el);
            expect(tapCount, c.name + ': manager.element ignored when inputTarget is targetA').toBe(0);
            c.tap(targetA);
            expect(tapCount, c.name + ': initial inputTarget recognizes tap').toBe(1);

            manager.set({inputTarget: targetB});
            if (c.InputClass === Hammer.TouchMouseInput) {
                expect(manager.input.touch.target, 'TouchMouseInput updates child TouchInput.target').toBe(targetB);
                expect(manager.input.mouse.target, 'TouchMouseInput updates child MouseInput.target').toBe(targetB);
            }
            c.tap(targetA);
            expect(tapCount, c.name + ': previous inputTarget ignored after set({inputTarget})').toBe(1);
            c.tap(targetB);
            expect(tapCount, c.name + ': new inputTarget recognizes tap after set({inputTarget})').toBe(2);

            if (c.extraTap) {
                c.extraTap(targetA);
                expect(tapCount, c.name + ': previous inputTarget ignores mouse tap after set({inputTarget})').toBe(2);
                c.extraTap(targetB);
                expect(tapCount, c.name + ': new inputTarget recognizes mouse tap after set({inputTarget})').toBe(3);
            }
            manager.destroy();
            manager = null;
        });
    });

    it('Manager options.pointerTypes filters disallowed pointer types across input drivers and resets active state mid-gesture', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {
            recognizers: [],
            pointerTypes: ['touch']
        });

        var record = function(mgr, type, data) {
            calls.push({type: type, pointerType: data.pointerType});
        };
        var pe = new $H.PointerEventInput(manager, record);
        var mi = new $H.MouseInput(manager, record);
        var ti = new $H.TouchInput(manager, record);
        var sti = new $H.SingleTouchInput(manager, record);

        try {
            // Mouse events are ignored and never pollute store/pressed
            pe.handler({type: 'pointerdown', pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, clientX: 10, clientY: 10});
            pe.handler({type: 'pointermove', pointerId: 1, pointerType: 'mouse', isPrimary: true, button: -1, buttons: 1, clientX: 20, clientY: 10});
            mi.handler({type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 10, clientY: 10});
            expect(calls.length, 'mouse events ignored when pointerTypes is ["touch"]').toBe(0);
            expect(pe.store.length, 'ignored mouse pointer never enters PointerEventInput.store').toBe(0);
            expect(mi.pressed, 'ignored mouse event never sets MouseInput.pressed').toBe(false);

            // Touch events are accepted
            pe.handler({type: 'pointerdown', pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: 10, clientY: 10});
            pe.handler({type: 'pointerup', pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0, buttons: 0, clientX: 10, clientY: 10});
            expect(calls.length, 'touch events accepted when pointerTypes is ["touch"]').toBe(2);

            // Updating pointerTypes via Manager.set()
            calls = [];
            manager.set({pointerTypes: ['touch', 'pen']});
            pe.handler({type: 'pointerdown', pointerId: 3, pointerType: 'pen', isPrimary: true, button: 0, buttons: 1, clientX: 10, clientY: 10});
            pe.handler({type: 'pointerup', pointerId: 3, pointerType: 'pen', isPrimary: true, button: 0, buttons: 0, clientX: 10, clientY: 10});
            pe.handler({type: 'pointerdown', pointerId: 4, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, clientX: 10, clientY: 10});
            expect(calls.length, 'pen accepted and mouse rejected with pointerTypes: ["touch", "pen"]').toBe(2);
            expect(calls[0].pointerType, 'pen pointerType preserved').toBe($H.INPUT_TYPE_PEN);

            expect($H.isAllowedPointerType(manager, ''), 'empty pointerType rejected').toBe(false);
            manager.set({pointerTypes: ['touch']});
            expect($H.isAllowedPointerType(manager, 'touch'), 'array pointerTypes matches allowed type').toBe(true);

            // TouchInput and SingleTouchInput short-circuit before mutating state when touch is disallowed
            calls = [];
            manager.set({pointerTypes: ['mouse']});
            var touchObj = {identifier: 7, clientX: 10, clientY: 10, target: el};
            ti.handler({type: 'touchstart', currentTarget: el, touches: [touchObj], changedTouches: [touchObj], target: el});
            sti.handler({type: 'touchstart', currentTarget: el, touches: [touchObj], changedTouches: [touchObj], target: el});
            expect(calls.length, 'TouchInput and SingleTouchInput ignore touch when pointerTypes is ["mouse"]').toBe(0);
            expect(ti.targetIds[7], 'TouchInput does not record targetIds for disallowed touch').toBe(undefined);
            expect(sti.started, 'SingleTouchInput does not set started for disallowed touch').toBe(false);
        } finally {
            pe.destroy();
            mi.destroy();
            ti.destroy();
            sti.destroy();
        }

        // Manager.set({pointerTypes}) mid-gesture resets active input store and recognizers
        manager.destroy();
        var penTaps = 0;
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Tap], [Hammer.Pan, {threshold: 5}]]
        });
        manager.on('tap', function(ev) {
            if (ev.pointerType === 'pen') {
                penTaps++;
            }
        });
        var panEvents = utils.recordEvents(manager, 'panstart panmove panend');

        manager.input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 10, clientY: 10, target: el});
        manager.input.handler({type: 'pointermove', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 30, clientY: 10, target: el});
        expect(manager.input.store.length, 'touch pointer active before set({pointerTypes})').toBe(1);

        manager.set({pointerTypes: ['pen']});
        expect(manager.input.store.length, 'set({pointerTypes}) clears active pointer store immediately').toBe(0);

        manager.input.handler({type: 'pointerup', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 30, clientY: 10, target: el});
        expect(manager.input.store.length, 'store stays empty after ignored touch pointerup').toBe(0);

        manager.input.handler({type: 'pointerdown', pointerId: 2, pointerType: 'pen', isPrimary: true, button: 0, clientX: 50, clientY: 50, target: el});
        manager.input.handler({type: 'pointerup', pointerId: 2, pointerType: 'pen', isPrimary: true, button: 0, clientX: 50, clientY: 50, target: el});
        expect(penTaps, 'pen tap recognizes cleanly after mid-gesture pointerTypes change').toBe(1);
        expect(panEvents, 'reset Pan recognizer does not leak into subsequent pen gesture').toEqual(['panstart']);
    });

    it('Input touch listeners use passive listeners when native touch-action applies and keep touchend/touchcancel non-passive', function() {
        var winSpy = spyAddEventListener(window);
        var elSpy = spyAddEventListener(el);
        var map = $H.TOUCH_ACTION_MAP;
        var origNone = map ? map.none : undefined;

        try {
            // 1. SingleTouchInput uses passive on window when native touch-action applies, and non-passive when polyfilling
            manager = new Hammer.Manager(el, {inputClass: Hammer.SingleTouchInput, recognizers: []});
            var winTouchMove = winSpy.first('touchmove');
            expect(winTouchMove, 'SingleTouchInput attaches touchmove on window').toBeTruthy();
            expect(winTouchMove.opts, 'SingleTouchInput evWin touchmove is passive on window when native touch-action applies').toEqual({passive: true});
            manager.destroy();

            winSpy.clear();
            manager = new Hammer.Manager(window, {inputClass: Hammer.SingleTouchInput, touchAction: 'none', recognizers: []});
            expect(winSpy.first('touchmove').opts, 'SingleTouchInput evWin touchmove uses {passive: false} when touch-action polyfill is needed').toEqual({passive: false});
            manager.destroy();

            // 2. TouchInput on DOM element registers touchstart/touchmove passive, touchend/touchcancel non-passive
            elSpy.clear();
            manager = new Hammer.Manager(el, {inputClass: Hammer.TouchInput, recognizers: [[Hammer.Tap]]});
            var byType = elSpy.byType();
            expect(byType.touchstart, 'touchstart uses passive when native touch-action applies').toEqual({passive: true});
            expect(byType.touchmove, 'touchmove uses passive when native touch-action applies').toEqual({passive: true});
            expect(byType.touchend, 'touchend is non-passive so tap/panend handlers can preventDefault').toBe(false);
            expect(byType.touchcancel, 'touchcancel is non-passive').toBe(false);
            manager.destroy();

            // 3. TouchInput falls back to {passive: false} when native touch-action is unavailable for computed action
            if (map) {
                map.none = false;
                elSpy.clear();
                manager = new Hammer.Manager(el, {inputClass: Hammer.TouchInput, recognizers: [[Hammer.Pan]]});
                expect(elSpy.first('touchmove').opts, 'TouchInput uses {passive: false} when native touch-action is unavailable').toEqual({passive: false});
                manager.destroy();
                map.none = origNone;
            }

            // 4. TouchInput attached directly to window uses {passive: false} for touchAction: none, {passive: true} for auto
            winSpy.clear();
            manager = new Hammer.Manager(window, {inputClass: Hammer.TouchInput, touchAction: 'none', recognizers: []});
            expect(winSpy.first('touchmove').opts, 'TouchInput on window with touchAction: none uses {passive: false}').toEqual({passive: false});
            manager.destroy();

            winSpy.clear();
            manager = new Hammer.Manager(window, {inputClass: Hammer.TouchInput, touchAction: 'auto', recognizers: []});
            expect(winSpy.first('touchmove').opts, 'TouchInput on window with touchAction: auto uses {passive: true}').toEqual({passive: true});

            // 5. Manager.set({ touchAction }) rebinds TouchInput listeners when passive-ness changes
            winSpy.clear();
            manager.set({touchAction: 'none'});
            var winReboundNone = winSpy.first('touchmove');
            expect(winReboundNone, 'Manager.set({touchAction: "none"}) rebinds touchmove on window').toBeTruthy();
            expect(winReboundNone && winReboundNone.opts, 'rebound touchmove on window uses {passive: false}').toEqual({passive: false});

            winSpy.clear();
            manager.set({touchAction: 'auto'});
            var winReboundAuto = winSpy.first('touchmove');
            expect(winReboundAuto, 'Manager.set({touchAction: "auto"}) rebinds touchmove on window').toBeTruthy();
            expect(winReboundAuto && winReboundAuto.opts, 'rebound touchmove on window returns to {passive: true}').toEqual({passive: true});
            manager.destroy();

            // 6. getTouchListenerOptions checks manager.element.style (not inputTarget.style)
            elSpy.clear();
            manager = new Hammer.Manager(document, {inputTarget: el, inputClass: Hammer.TouchInput, touchAction: 'none', recognizers: []});
            expect(elSpy.first('touchmove').opts, 'document manager with styled inputTarget uses {passive: false}').toEqual({passive: false});
            manager.destroy();

            var docSpy = spyAddEventListener(document);
            try {
                manager = new Hammer.Manager(el, {inputTarget: document, inputClass: Hammer.TouchInput, touchAction: 'none', recognizers: []});
                expect(docSpy.first('touchmove').opts, 'styled element manager with document inputTarget uses {passive: true}').toEqual({passive: true});
                manager.destroy();
            } finally {
                docSpy.restore();
            }

            // 7. touchAction: 'manipulation' uses {passive: true}
            winSpy.clear();
            manager = new Hammer.Manager(window, {inputClass: Hammer.TouchInput, touchAction: 'manipulation', recognizers: []});
            expect(winSpy.first('touchmove').opts, 'TouchInput on window with touchAction: manipulation uses {passive: true}').toEqual({passive: true});
            manager.destroy();
            manager = null;
        } finally {
            winSpy.restore();
            elSpy.restore();
            if (map) {
                if (origNone === undefined) {
                    delete map.none;
                } else {
                    map.none = origNone;
                }
            }
        }
    });

    it('Input lazily binds evWin and visibilitychange while active, supports iframe adoption, and unbinds on idle/destroy', function() {
        function makeFakeWindow() {
            var doc = {
                visibilityState: 'visible',
                added: [],
                removed: [],
                addEventListener: function(type, fn) { this.added.push({type: type, fn: fn}); },
                removeEventListener: function(type, fn) { this.removed.push({type: type, fn: fn}); }
            };
            var win = {
                document: doc,
                added: [],
                removed: [],
                addEventListener: function(type, fn) { this.added.push({type: type, fn: fn}); },
                removeEventListener: function(type, fn) { this.removed.push({type: type, fn: fn}); }
            };
            win.window = win;
            return win;
        }
        function makeFakeTarget(win) {
            return {ownerDocument: {defaultView: win}, addEventListener: function() {}, removeEventListener: function() {}};
        }

        var winA = makeFakeWindow();
        var winB = makeFakeWindow();
        var targetA = makeFakeTarget(winA);
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            inputTarget: targetA,
            recognizers: []
        });
        expect(manager.input._evWinTarget, 'evWin is not eagerly bound while idle').toBe(null);
        expect(winA.added.length, 'zero window listeners attached while idle').toBe(0);
        expect(winA.document.added.length, 'zero visibilitychange listeners attached while idle').toBe(0);

        // Pointer down binds lazily on targetA window and document; pointer up unbinds
        manager.input.handler({type: 'pointerdown', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: 10, clientY: 10, target: el});
        expect(manager.input._evWinTarget, 'evWin resolves window from active inputTarget').toBe(winA);
        expect(winA.added.length > 0, 'evWin listeners bound while pointer is active').toBeTruthy();
        expect(winA.document.added.length, 'visibilitychange listener bound on document while active').toBe(1);

        manager.input.handler({type: 'pointerup', pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 0, clientX: 10, clientY: 10, target: el});
        expect(manager.input._evWinTarget, 'evWin cleared when last pointer ends').toBe(null);
        expect(winA.removed.length, 'window listeners detached when idle').toBe(winA.added.length);
        expect(winA.document.removed.length, 'visibilitychange listener detached when idle').toBe(1);

        // Adopting element into another iframe window resolves the new window on next pointerdown
        targetA.ownerDocument = {defaultView: winB};
        manager.input.handler({type: 'pointerdown', pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: 10, clientY: 10, target: el});
        expect(manager.input._evWinTarget, 'lazy resolution follows element adoption into a new window').toBe(winB);
        expect(winB.added.length > 0, 'evWin listeners bound on adopted window').toBeTruthy();

        // set({inputTarget}) unbinds active listeners from previous window
        manager.set({inputTarget: makeFakeTarget(winA)});
        expect(winB.removed.length, 'old window listeners removed on set({inputTarget})').toBe(winB.added.length);
        expect(manager.input._evWinTarget, 'set({inputTarget}) leaves evWin unbound until next gesture').toBe(null);

        // destroy() while active unbinds listeners and clears _evWinTarget
        manager.input.handler({type: 'pointerdown', pointerId: 3, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: 10, clientY: 10, target: el});
        var inputRef = manager.input;
        manager.destroy();
        manager = null;
        expect(winA.removed.length, 'active window listeners removed on destroy()').toBe(winA.added.length);
        expect(winA.document.removed.length, 'visibilitychange listener removed on destroy()').toBe(winA.document.added.length);
        expect(inputRef._evWinTarget, 'destroy() clears _evWinTarget reference').toBe(null);
    });
});
