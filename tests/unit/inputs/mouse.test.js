import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, manager, input;

function me(type, x, y, extra) {
    var ev = {type: type, button: 0, which: 1, clientX: x, clientY: y};
    if (extra) {
        for (var key in extra) {
            if (Object.prototype.hasOwnProperty.call(extra, key)) {
                ev[key] = extra[key];
            }
        }
    }
    return ev;
}

describe('Input: MouseInput', function() {
    beforeEach(function() {
            el = utils.createHitArea();
        });

    afterEach(function() {
            if (input) {
                input.destroy();
                input = null;
            }
            if (manager) {
                manager.destroy();
                manager = null;
            }
        });

    it('handles lifecycle, buttons bitmask, and lost-button move', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.MouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, data: data});
        });

        // Move before mousedown & right-click mousedown are ignored
        input.handler(me('mousemove', 10, 10));
        input.handler(me('mousedown', 10, 10, {button: 2, which: 3}));
        expect(calls.length, 'unpressed mousemove and non-left mousedown ignored').toBe(0);
        expect(input._pressed, 'pressed remains false for non-left button').toBe(false);

        // Left-click start -> move -> end
        input.handler(me('mousedown', 10, 20));
        input.handler(me('mousemove', 30, 40));
        input.handler(me('mouseup', 30, 40));
        expect(calls.map(function(c) { return c.type; }), 'start, move, end dispatched').toEqual([$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END]);
        expect(calls[0].data.pointerType, 'pointerType is mouse').toBe($H.INPUT_TYPE_MOUSE);
        expect(input._pressed, 'pressed reset on mouseup').toBe(false);

        // Move with which !== 1 ends an active press (e.g. released outside window)
        calls = [];
        input.handler(me('mousedown', 10, 10));
        input.handler(me('mousemove', 20, 20, {which: 0}));
        expect(calls.map(function(c) { return c.type; }), 'mousemove with which !== 1 converted to INPUT_END').toEqual([$H.INPUT_START, $H.INPUT_END]);
        expect(input._pressed, 'pressed reset when which !== 1').toBe(false);

        // Standard W3C MouseEvent buttons bitmask when legacy ev.which === 0
        calls = [];
        input.handler(me('mousedown', 10, 10, {buttons: 1, which: 0}));
        input.handler(me('mousemove', 25, 10, {buttons: 1, which: 0}));
        input.handler(me('mousemove', 40, 10, {buttons: 3, which: 0}));
        input.handler(me('mousemove', 50, 10, {buttons: 0, which: 0}));
        expect(calls.map(function(c) { return c.type; }), 'mousemove with primary button bit stays INPUT_MOVE and buttons === 0 ends gesture').toEqual([$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_MOVE, $H.INPUT_END]);
        expect(input._pressed, 'pressed reset once ev.buttons drops primary button').toBe(false);

        // buttons === 0 ends active drag even if legacy ev.which === 1
        calls = [];
        input.handler(me('mousedown', 10, 10, {buttons: 1, which: 1}));
        input.handler(me('mousemove', 25, 10, {buttons: 0, which: 1}));
        expect(calls.map(function(c) { return c.type; }), 'mousemove with buttons === 0 ends drag despite which === 1').toEqual([$H.INPUT_START, $H.INPUT_END]);
        expect(input._pressed, 'pressed resets to false').toBe(false);
    });

    it('ignores non-primary mousedown/mouseup during an active left-button drag', function() {
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.MouseInput,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
        expect(manager.input instanceof Hammer.MouseInput, 'Manager instantiates specified inputClass').toBeTruthy();
        var panEvents = utils.recordEvents(manager, 'panstart panmove panend pancancel');
        var base = {buttons: 1, target: el, preventDefault: function() {}};

        manager.input.handler(me('mousedown', 10, 10, base));
        manager.input.handler(me('mousemove', 30, 10, base));
        expect(panEvents, 'left drag started pan').toEqual(['panstart']);

        // Right-click down & up while left button remains held must not abort or release drag
        manager.input.handler(me('mousedown', 30, 10, {button: 2, buttons: 3, which: 3, target: el, preventDefault: base.preventDefault}));
        manager.input.handler(me('mouseup', 30, 10, {button: 2, buttons: 1, which: 3, target: el, preventDefault: base.preventDefault}));
        expect(manager.input._pressed, 'pressed remains true after right-button release').toBe(true);

        manager.input.handler(me('mousemove', 50, 10, base));
        manager.input.handler(me('mouseup', 50, 10, {buttons: 0, target: el, preventDefault: base.preventDefault}));
        expect(panEvents, 'left drag completes with panmove and panend').toEqual(['panstart', 'panmove', 'panend']);
        expect(manager.input._pressed, 'pressed clears on primary button release').toBe(false);
    });

    it('cancels active press on blur and ignores blur while idle', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.MouseInput(manager, function(mgr, type, data) {
            calls.push({type: type, x: data.pointers[0].clientX});
        });

        input.handler({type: 'blur'});
        expect(calls.length, 'blur ignored when mouse not pressed').toBe(0);

        input.handler(me('mousedown', 15, 25));
        input.handler(me('mousemove', 40, 25));
        input.handler({type: 'blur'});
        expect(input._pressed, 'MouseInput.pressed reset on blur').toBe(false);
        expect(input._lastEv, 'MouseInput.lastEv cleared on blur').toBe(null);
        expect(calls[2].type, 'MouseInput emits INPUT_CANCEL on blur').toBe($H.INPUT_CANCEL);
        expect(calls[2].x, 'MouseInput cancel preserves last pointer coordinates').toBe(40);

        // Unprevented dragstart cancels; prevented dragstart ignored
        calls = [];
        input.handler(me('mousedown', 15, 25));
        input.handler({type: 'dragstart', defaultPrevented: true});
        expect(input._pressed, 'prevented dragstart keeps MouseInput active').toBe(true);
        input.handler({type: 'dragstart', defaultPrevented: false});
        expect(input._pressed, 'unprevented dragstart resets MouseInput').toBe(false);
        expect(calls[1].type, 'unprevented dragstart emits INPUT_CANCEL').toBe($H.INPUT_CANCEL);

        // Hidden visibilitychange cancels; visible ignored
        calls = [];
        input.handler(me('mousedown', 15, 25));
        input.handler({type: 'visibilitychange', target: {visibilityState: 'visible'}});
        expect(input._pressed, 'visible visibilitychange keeps MouseInput active').toBe(true);
        input.handler({type: 'visibilitychange', target: {visibilityState: 'hidden'}});
        expect(input._pressed, 'hidden visibilitychange resets MouseInput').toBe(false);
        expect(calls[1].type, 'hidden visibilitychange emits INPUT_CANCEL').toBe($H.INPUT_CANCEL);
    });
});
