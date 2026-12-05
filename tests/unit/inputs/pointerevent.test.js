import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, manager, input;

function pe(type, id, x, y, extra) {
    var isUp = type === 'pointerup' || type === 'pointercancel' || type === 'MSPointerUp' || type === 'MSPointerCancel';
    var ev = {type: type, pointerId: id, pointerType: 'touch', button: 0, buttons: isUp ? 0 : 1, clientX: x, clientY: y};
    if (extra) {
        for (var key in extra) {
            if (Object.prototype.hasOwnProperty.call(extra, key)) {
                ev[key] = extra[key];
            }
        }
    }
    return ev;
}

describe('Input: PointerEventInput', function() {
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

    it('handles lifecycle, multi-pointer, cancel, IE10 enums, and secondary buttons', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.PointerEventInput(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                pointerType: data.pointerType,
                pointerCount: data.pointers.length,
                changedId: data.changedPointers[0].pointerId
            });
        });

        // Hover pointermove and right-button mouse pointerdown are ignored
        input.handler(pe('pointermove', 1, 10, 10, {pointerType: 'mouse', buttons: 0}));
        input.handler(pe('pointerdown', 1, 10, 10, {pointerType: 'mouse', button: 2}));
        expect(calls.length, 'hover pointermove and non-left mouse pointerdown ignored').toBe(0);

        // Mouse left-button lifecycle + secondary button on active pointerId ignored
        input.handler(pe('pointerdown', 1, 10, 20, {pointerType: 'mouse', buttons: 1}));
        input.handler(pe('pointerdown', 1, 10, 20, {pointerType: 'mouse', button: 2, buttons: 3}));
        expect(calls.length, 'secondary-button pointerdown on already-tracked pointerId does not emit bogus INPUT_START').toBe(1);

        input.handler(pe('pointermove', 1, 25, 25, {pointerType: 'mouse'}));
        input.handler(pe('pointerup', 1, 25, 25, {pointerType: 'mouse'}));
        expect(calls.map(function(c) { return c.type; }), 'mouse pointerdown/move/up dispatched cleanly').toEqual([$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END]);
        expect(input.store.length, 'pointer removed from store after pointerup').toBe(0);

        // Multi-touch + IE10 MS-prefixed events and numeric pointerType enums
        calls = [];
        input.handler(pe('MSPointerDown', 10, 10, 10, {pointerType: 2, button: -1}));
        input.handler(pe('MSPointerDown', 11, 50, 50, {pointerType: 3}));
        expect(input.store.length, 'both pointers tracked in store').toBe(2);
        expect(calls[0].pointerType, 'IE10 enum 2 normalized to touch').toBe($H.INPUT_TYPE_TOUCH);
        expect(calls[1].pointerType, 'IE10 enum 3 normalized to pen').toBe($H.INPUT_TYPE_PEN);

        // Cancel first pointer via MSPointerCancel, second via standard pointercancel
        input.handler(pe('MSPointerCancel', 10, 10, 10, {pointerType: 2}));
        expect(calls[2].type, 'MSPointerCancel maps to INPUT_CANCEL').toBe($H.INPUT_CANCEL);
        expect(input.store.length, 'cancelled pointer removed from store').toBe(1);

        input.handler(pe('pointercancel', 11, 50, 50, {pointerType: 3}));
        expect(calls[3].type, 'pointercancel maps to INPUT_CANCEL').toBe($H.INPUT_CANCEL);
        expect(input.store.length, 'store empty after all pointers removed').toBe(0);

        // Unknown pointerup is ignored, and arbitrary string pointerType does not collide with IE10 enum map
        calls = [];
        input.handler(pe('pointerup', 99, 0, 0));
        expect(calls.length, 'untracked pointerup ignored').toBe(0);
        expect($H.normalizePointerType('toString'), 'normalizePointerType returns string pointerType as-is').toBe('toString');
    });

    it('ends stuck mouse, hovering pen (including with barrel button held), and chorded mouse on lost primary button', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.PointerEventInput(manager, function(mgr, type) {
            calls.push(type);
        });

        // 1. Mouse released outside window/iframe -> subsequent pointermove arrives with buttons === 0
        input.handler(pe('pointerdown', 1, 10, 10, {pointerType: 'mouse', buttons: 1}));
        input.handler(pe('pointermove', 1, 25, 10, {pointerType: 'mouse', buttons: 1}));
        input.handler(pe('pointermove', 1, 40, 10, {pointerType: 'mouse', buttons: 0}));
        input.handler(pe('pointermove', 1, 60, 10, {pointerType: 'mouse', buttons: 0}));
        expect(calls, 'mouse pointermove with buttons === 0 converts to INPUT_END').toEqual([$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END]);
        expect(input.store.length, 'stuck mouse pointer removed from store').toBe(0);

        // 2. Hovering stylus (pen) with buttons === 0 or barrel button only (buttons === 2) ends active pointer
        calls = [];
        input.handler(pe('pointerdown', 2, 10, 10, {pointerType: 'pen', buttons: 1}));
        input.handler(pe('pointermove', 2, 25, 10, {pointerType: 'pen', buttons: 1}));
        input.handler(pe('pointermove', 2, 40, 10, {pointerType: 'pen', buttons: 0}));
        expect(calls, 'hovering pen with buttons === 0 converts to INPUT_END').toEqual([$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END]);
        expect(input.store.length, 'hovering pen removed from store').toBe(0);

        calls = [];
        input.handler(pe('pointerdown', 5, 10, 10, {pointerType: 'pen', buttons: 1}));
        input.handler(pe('pointermove', 5, 25, 10, {pointerType: 'pen', buttons: 3}));
        input.handler(pe('pointermove', 5, 40, 10, {pointerType: 'pen', buttons: 2}));
        expect(calls, 'pen lifting tip while holding barrel button (buttons === 2) converts to INPUT_END').toEqual([$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END]);
        expect(input.store.length, 'pen with lifted tip removed from store').toBe(0);

        // 3. Chorded mouse buttons: left down (1) -> right also down (3) -> left released while right held (2)
        calls = [];
        input.handler(pe('pointerdown', 3, 10, 10, {pointerType: 'mouse', buttons: 1}));
        input.handler(pe('pointermove', 3, 25, 10, {pointerType: 'mouse', buttons: 3}));
        input.handler(pe('pointermove', 3, 40, 10, {pointerType: 'mouse', buttons: 2}));
        expect(calls, 'mouse releasing primary button while right held converts to INPUT_END').toEqual([$H.INPUT_START, $H.INPUT_MOVE, $H.INPUT_END]);
        expect(input.store.length, 'chorded mouse removed from store when primary button released').toBe(0);

        // 4. destroy() clears active pointers from store
        input.handler(pe('pointerdown', 4, 15, 15));
        expect(input.store.length, 'touch pointer stored while active').toBe(1);
        input.destroy();
        expect(input.store.length, 'destroy() clears pointer store').toBe(0);
    });

    it('snapshots pointers and cleans store even when a listener throws', function() {
        expect.assertions(4);

        manager = new Hammer(el, {inputClass: Hammer.PointerEventInput});
        var capturedPointers = null;
        var shouldThrow = false;
        var tapCount = 0;

        manager.on('tap', function(ev) {
            capturedPointers = ev.pointers;
            tapCount++;
            if (shouldThrow) {
                throw new Error('listener failure');
            }
        });

        function mousePtr(name, id) {
            return utils.createPointerEvent(name, 50, 50, id, {pointerType: 'mouse'});
        }

        manager.input.handler(mousePtr('start', 1));
        manager.input.handler(mousePtr('end', 1));
        expect(capturedPointers && capturedPointers.length, 'ev.pointers snapshot is not mutated after pointerup').toBe(1);

        shouldThrow = true;
        var caught = false;
        manager.input.handler(mousePtr('start', 2));
        try {
            manager.input.handler(mousePtr('end', 2));
        } catch (err) {
            caught = true;
        }
        expect(caught, 'listener error propagated synchronously').toBeTruthy();
        expect(manager.input.store.length, 'store is cleaned up even when a listener throws').toBe(0);

        shouldThrow = false;
        manager.input.handler(mousePtr('start', 3));
        manager.input.handler(mousePtr('end', 3));
        expect(tapCount, 'subsequent gestures still recognize after listener throw').toBe(3);
    });

    it('prunes leaked pointers on primary pointerdown and cancels on blur', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {
            recognizers: [],
            pointerTypes: ['touch', 'pen']
        });
        input = new $H.PointerEventInput(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                pointerType: data.pointerType,
                pointersLen: data.pointers.length,
                changedLen: data.changedPointers.length,
                x: data.pointers[0].clientX
            });
        });

        input.handler(pe('pointerdown', 10, 10, 10, {isPrimary: true}));
        input.handler(pe('pointerdown', 11, 30, 30, {isPrimary: false}));
        input.handler(pe('pointerup', 10, 10, 10, {isPrimary: true}));
        input.handler(pe('pointerdown', 20, 50, 50, {pointerType: 'pen', isPrimary: true}));
        expect(input.store.length, 'leaked touch 11 and active pen 20 are in store').toBe(2);

        // New primary touchstart evicts leaked touch 11 without touching pen 20
        calls = [];
        input.handler(pe('pointerdown', 12, 70, 70, {isPrimary: true}));
        expect(input.store.length, 'leaked touch evicted, active pen preserved, new touch stored').toBe(2);
        expect(input.store[0].pointerId, 'pen pointer remains in store').toBe(20);
        expect(input.store[1].pointerId, 'new primary touch stored').toBe(12);

        // Non-primary secondary touch does not evict existing touch
        input.handler(pe('pointerdown', 13, 90, 90, {isPrimary: false}));
        expect(input.store.length, 'secondary touch appends normally').toBe(3);

        // Window blur cancels all active pointers even when pointerTypes is restricted
        calls = [];
        input.handler({type: 'blur'});
        expect(input.store.length, 'blur clears pointer store').toBe(0);
        expect(calls.length, 'blur emits one INPUT_CANCEL').toBe(1);
        expect(calls[0].type, 'blur maps to INPUT_CANCEL').toBe($H.INPUT_CANCEL);
        expect(calls[0].pointersLen, 'all cancelled pointers passed in pointers').toBe(3);
        expect(calls[0].changedLen, 'changedPointers matches pointers so isFinal is true').toBe(3);
        expect(calls[0].x, 'stored pointer coordinates preserved for cancel event').toBe(50);

        // Subsequent blur with empty store is a no-op
        calls = [];
        input.handler({type: 'blur'});
        expect(calls.length, 'blur ignored when no pointers are active').toBe(0);
    });

    it('blur cancels active Pan and pending Press without NaN coordinates, and fresh primary pointerdown resets leaked Pan', function() {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        try {
            var events = [];
            var pressCount = 0;
            manager = new Hammer.Manager(el, {
                inputClass: Hammer.PointerEventInput,
                recognizers: [
                    [Hammer.Pan, {threshold: 5}],
                    [Hammer.Press, {time: 30}],
                    [Hammer.Tap]
                ]
            });
            manager.on('panstart panmove panend pancancel tap', function(ev) {
                events.push({type: ev.type, isFinal: ev.isFinal, x: ev.center.x, y: ev.center.y});
            });
            manager.on('press', function() {
                pressCount++;
            });

            // 1. Fresh primary pointerdown resets active Pan state after a leaked pointer
            manager.input.handler(pe('pointerdown', 10, 10, 10, {isPrimary: true, target: el}));
            manager.input.handler(pe('pointermove', 10, 40, 10, {isPrimary: true, target: el}));
            expect(events.map(function(e) { return e.type; }), 'pan started on first pointer').toEqual(['panstart']);

            events = [];
            manager.input.handler(pe('pointerdown', 11, 10, 10, {isPrimary: true, target: el}));
            manager.input.handler(pe('pointerup', 11, 10, 10, {isPrimary: true, target: el}));
            expect(events.map(function(e) { return e.type; }), 'leaked Pan emits pancancel before subsequent tap succeeds').toEqual(['pancancel', 'tap']);

            // 2. Blur cancels active Pan without NaN coordinates
            events = [];
            manager.input.handler(pe('pointerdown', 1, 10, 20, {isPrimary: true, target: el}));
            manager.input.handler(pe('pointermove', 1, 30, 20, {isPrimary: true, target: el}));
            manager.input.handler({type: 'blur', target: window});

            expect(events.length, 'panstart and pancancel fired').toBe(2);
            expect(events[0].type, 'pan started').toBe('panstart');
            expect(events[1].type, 'blur emitted pancancel').toBe('pancancel');
            expect(events[1].isFinal, 'blur cancel marks session as isFinal').toBe(true);
            expect(events[1].x, 'cancel center.x stays finite from last pointer').toBe(30);
            expect(events[1].y, 'cancel center.y stays finite from last pointer').toBe(20);

            // 3. Blur cancels pending Press timer
            manager.input.handler(pe('pointerdown', 2, 10, 20, {isPrimary: true, target: el}));
            manager.input.handler({type: 'blur', target: window});

            vi.advanceTimersByTime(60);
            expect(pressCount, 'blur cancelled pending press timer').toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });

    it('preserves coords on zeroed iOS pointercancel and cancels on visibilitychange, dragstart, and detached lostpointercapture', function() {
        var events = [];
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
        manager.on('panstart pancancel panend', function(ev) {
            events.push({type: ev.type, x: ev.center.x, y: ev.center.y, srcType: ev.srcEvent.type});
        });

        // 1. iOS Mobile Safari zeroed (0, 0) pointercancel preserves last tracked coordinates
        manager.input.handler(pe('pointerdown', 1, 100, 200, {isPrimary: true, target: el}));
        manager.input.handler(pe('pointermove', 1, 140, 210, {isPrimary: true, target: el}));
        manager.input.handler(pe('pointercancel', 1, 0, 0, {isPrimary: true, target: el}));
        expect(events, 'zeroed pointercancel keeps last tracked coordinates and original srcEvent').toEqual([
            {type: 'panstart', x: 140, y: 210, srcType: 'pointermove'},
            {type: 'pancancel', x: 140, y: 210, srcType: 'pointercancel'}
        ]);

        // 2. visibilitychange: visible ignored, hidden cancels active gesture
        events = [];
        manager.input.handler(pe('pointerdown', 2, 50, 50, {isPrimary: true, target: el}));
        manager.input.handler(pe('pointermove', 2, 80, 50, {isPrimary: true, target: el}));
        manager.input.handler({type: 'visibilitychange', target: {visibilityState: 'visible'}});
        expect(events.length, 'visible visibilitychange does not cancel active pan').toBe(1);
        manager.input.handler({type: 'visibilitychange', target: {visibilityState: 'hidden'}});
        expect(events.length, 'hidden visibilitychange cancels active pan').toBe(2);
        expect(events[1].type, 'emits pancancel on hidden visibilitychange').toBe('pancancel');
        expect(manager.input.store.length, 'store cleared on hidden visibilitychange').toBe(0);

        // 3. dragstart: defaultPrevented ignored, unprevented cancels active gesture
        events = [];
        manager.input.handler(pe('pointerdown', 3, 50, 50, {isPrimary: true, pointerType: 'mouse', target: el}));
        manager.input.handler(pe('pointermove', 3, 80, 50, {isPrimary: true, pointerType: 'mouse', target: el}));
        manager.input.handler({type: 'dragstart', defaultPrevented: true, target: el});
        expect(events.length, 'prevented dragstart does not cancel active pan').toBe(1);
        manager.input.handler({type: 'dragstart', defaultPrevented: false, target: el});
        expect(events.length, 'unprevented dragstart cancels active pan').toBe(2);
        expect(events[1].type, 'emits pancancel on unprevented dragstart').toBe('pancancel');

        // 4. detached-node lostpointercapture (target === document && buttons === 0) cancels touch pointer
        events = [];
        manager.input.handler(pe('pointerdown', 4, 50, 50, {isPrimary: true, target: el}));
        manager.input.handler(pe('pointermove', 4, 80, 50, {isPrimary: true, target: el}));
        manager.input.handler(pe('lostpointercapture', 4, 0, 0, {buttons: 0, target: el}));
        manager.input.handler(pe('lostpointercapture', 4, 0, 0, {buttons: 1, target: document}));
        expect(events.length, 'non-document or non-zero-buttons lostpointercapture ignored').toBe(1);
        manager.input.handler(pe('lostpointercapture', 4, 0, 0, {buttons: 0, target: document}));
        expect(events.length, 'detached-node document lostpointercapture with buttons === 0 cancels active pan').toBe(2);
        expect(events[1].x, 'zeroed lostpointercapture preserves last tracked coordinates').toBe(80);
        expect(manager.input.store.length, 'store cleared after lostpointercapture cancel').toBe(0);
    });
});
