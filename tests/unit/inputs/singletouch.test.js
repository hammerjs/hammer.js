import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, manager, input;

describe('Input: SingleTouchInput', function() {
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

    it('handles lifecycle, multi-touch ordering/end, and cancel', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.SingleTouchInput(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                pointersLen: data.pointers.length,
                ids: data.pointers.map(function(p) { return p.identifier; }),
                pointerType: data.pointerType
            });
        });

        var t1 = {identifier: 1, clientX: 10, clientY: 10};
        var t2 = {identifier: 2, clientX: 40, clientY: 40};

        // Move before start ignored
        input.handler({type: 'touchmove', touches: [t1], changedTouches: [t1]});
        expect(calls.length, 'touchmove ignored before touchstart').toBe(0);

        // Start with finger 1, add finger 2, move, lift finger 2, lift finger 1
        input.handler({type: 'touchstart', currentTarget: el, touches: [t1], changedTouches: [t1]});
        expect(input.started, 'started set to true on touchstart').toBe(true);

        input.handler({type: 'touchstart', currentTarget: el, touches: [t1, t2], changedTouches: [t2]});
        input.handler({type: 'touchmove', touches: [t1, t2], changedTouches: [t1, t2]});
        input.handler({type: 'touchend', touches: [t1], changedTouches: [t2]});
        expect(input.started, 'started remains true while another touch is still active').toBe(true);
        expect(calls[3].pointersLen, 'normalizeSingleTouches merges active and ended touches').toBe(2);

        input.handler({type: 'touchend', touches: [], changedTouches: [t1]});
        expect(input.started, 'started reset when final touch ends').toBe(false);
        expect(calls[4].type, 'final touchend dispatched as INPUT_END').toBe($H.INPUT_END);
        expect(calls[4].pointerType, 'pointerType is touch').toBe($H.INPUT_TYPE_TOUCH);

        // Cancel resets started
        calls = [];
        input.handler({type: 'touchstart', currentTarget: el, touches: [t1], changedTouches: [t1]});
        input.handler({type: 'touchcancel', touches: [], changedTouches: [t1]});
        expect(input.started, 'started reset on touchcancel').toBe(false);
        expect(calls[1].type, 'touchcancel dispatched as INPUT_CANCEL').toBe($H.INPUT_CANCEL);

        // Sorts multi-touch pointers by identifier on start, move, and end to avoid 180deg end jump
        calls = [];
        var tHigh = {identifier: 10, clientX: 100, clientY: 50};
        var tLow = {identifier: 2, clientX: 20, clientY: 50};
        input.handler({type: 'touchstart', currentTarget: el, touches: [tHigh, tLow], changedTouches: [tHigh, tLow]});
        input.handler({type: 'touchmove', touches: [tHigh, tLow], changedTouches: [tHigh, tLow]});
        input.handler({type: 'touchend', touches: [tHigh], changedTouches: [tLow]});
        expect(calls.map(function(c) { return c.ids; }), 'pointers stay sorted by identifier across start, move, and end').toEqual([[2, 10], [2, 10], [2, 10]]);
    });

    it('deduplicates bubbled touchstart, isolates siblings, resists stop(true), and clears lastEv on reset/non-start', function() {
        var sibling = utils.createHitArea();
        var inputCalls = [];
        var pressCount = 0;
        var shouldStop = false;

        manager = new Hammer.Manager(el, {
            inputClass: Hammer.SingleTouchInput,
            recognizers: [[Hammer.Press, {time: 0}]]
        });
        manager.on('hammer.input', function(ev) {
            inputCalls.push(ev.eventType);
            if (shouldStop && ev.eventType === Hammer.INPUT_START) {
                manager.stop(true);
            }
        });
        manager.on('press', function() {
            pressCount++;
        });

        // 1. Touch on unrelated sibling element must not activate SingleTouchInput on el
        utils.dispatchRawTouchEvent(sibling, 'start', 20, 20, 1);
        expect(manager.input.started, 'touchstart on sibling does not activate SingleTouchInput').toBe(false);
        expect(inputCalls.length, 'touchstart on sibling does not emit hammer.input on el').toBe(0);

        // 2. Real bubbling touchstart only dispatches hammer.input and Press({time: 0}) once
        utils.dispatchRawTouchEvent(el, 'start', 30, 30, 2);
        expect(inputCalls.length, 'bubbled touchstart only dispatches hammer.input once').toBe(1);
        expect(pressCount, 'Press({time: 0}) only emits press once on a single touchstart').toBe(1);

        // 3. Calling manager.stop(true) inside touchstart does not cause window bubble to re-dispatch (M5 cancels leaked touch 2 first)
        inputCalls = [];
        shouldStop = true;
        utils.dispatchRawTouchEvent(el, 'start', 20, 20, 3);
        expect(inputCalls, 'leaked touch emits INPUT_CANCEL and bubbled touchstart is still deduplicated after stop(true)').toEqual([
            $H.INPUT_CANCEL, $H.INPUT_START
        ]);

        // 4. Non-start event clears lastEv reference, and fresh unrelated touchstart heals stale started state
        var t = {identifier: 4, clientX: 20, clientY: 20};
        manager.input.handler({type: 'touchstart', currentTarget: el, touches: [t], changedTouches: [t]});
        expect(manager.input.lastEv !== null, 'target touchstart records lastEv for bubble dedupe').toBeTruthy();
        manager.input.handler({type: 'touchend', touches: [], changedTouches: [t]});
        expect(manager.input.lastEv, 'non-start event clears lastEv reference').toBe(null);

        // Dropped touchend leaves started=true; fresh touchstart on sibling must cancel leaked session without dispatching sibling start
        shouldStop = false;
        utils.dispatchRawTouchEvent(el, 'start', 20, 20, 5);
        expect(manager.input.started, 'target touchstart sets started = true').toBe(true);
        inputCalls = [];
        utils.dispatchRawTouchEvent(sibling, 'start', 80, 80, 6);
        expect(manager.input.started, 'fresh unrelated touchstart self-heals stale started = true').toBe(false);
        expect(manager.session.stopped, 'stale-session self-heal stops abandoned manager session').toBe($H.FORCED_STOP);
        expect(inputCalls, 'stale session emits INPUT_CANCEL and unrelated sibling touchstart is not dispatched').toEqual([$H.INPUT_CANCEL]);

        // Legitimate 2nd finger touching sibling while 1st finger is held on el still continues multi-touch
        var held = {identifier: 7, clientX: 20, clientY: 20, target: el};
        var second = {identifier: 8, clientX: 90, clientY: 90, target: sibling};
        utils.dispatchRawTouchEvent(el, 'start', 20, 20, 7);
        inputCalls = [];
        manager.input.handler({type: 'touchstart', currentTarget: window, touches: [held, second], changedTouches: [second]});
        expect(manager.input.started, '2nd-finger touchstart outside target preserves active multi-touch').toBe(true);
        expect(inputCalls.length, '2nd-finger touchstart outside target dispatches INPUT_START').toBe(1);

        // Starting a fresh gesture on target while another finger rests outside target resets prior stopped session
        manager.input.handler({type: 'touchend', currentTarget: window, touches: [], changedTouches: [held, second]});
        manager.stop();
        var outerResting = {identifier: 9, clientX: 150, clientY: 150, target: sibling};
        var innerStart = {identifier: 10, clientX: 30, clientY: 30, target: el};
        var sawIsFirst = false;
        manager.on('hammer.input', function(ev) {
            if (ev.isFirst) {
                sawIsFirst = true;
            }
        });
        manager.input.handler({type: 'touchstart', currentTarget: el, touches: [outerResting, innerStart], changedTouches: [innerStart]});
        expect(sawIsFirst, 'starting on target while another finger rests outside sets isFirst = true').toBe(true);
        expect(manager.session.stopped, 'prior session.stopped is cleared for the new gesture').toBe(undefined);

        // Mid-gesture disable/re-enable leaves session.prevInput non-null while resetting started -> next start with resting outer finger still resets session
        manager.set({enable: false});
        manager.set({enable: true});
        sawIsFirst = false;
        manager.input.handler({type: 'touchstart', currentTarget: el, touches: [outerResting, innerStart], changedTouches: [innerStart]});
        expect(sawIsFirst, 'fresh start with resting outer finger after mid-gesture disable/re-enable sets isFirst = true').toBe(true);
        expect(manager.session.stopped, 'FORCED_STOP cleared on new gesture after mid-gesture disable/re-enable').toBe(undefined);
    });
});
