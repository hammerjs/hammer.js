import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../../helpers/utils.js';

var el, manager, input;

describe('Input: TouchInput', function() {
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

    it('isolates touches by target, retains detached children, purges leaked targetIds, and avoids adopting untracked touches', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.TouchInput(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                ids: data.pointers.map(function(p) { return p.identifier; }),
                changedIds: data.changedPointers.map(function(p) { return p.identifier; })
            });
        });

        var otherEl = document.createElement('div');
        var childEl = document.createElement('span');
        el.appendChild(childEl);

        // Untracked touchend on el (e.g. lifting a finger after input.reset()) is ignored
        var untrackedTouch = {identifier: 999, clientX: 5, clientY: 5, target: el};
        input.handler({type: 'touchend', target: el, touches: [], changedTouches: [untrackedTouch]});
        expect(calls.length, 'touchend for untracked identifier does not invoke callback').toBe(0);

        // Multi-touch with one touch on child of target and one on unrelated element
        var ownTouch = {identifier: 1, clientX: 20, clientY: 20, target: childEl};
        var otherTouch = {identifier: 2, clientX: 80, clientY: 80, target: otherEl};
        input.handler({type: 'touchstart', target: childEl, touches: [ownTouch, otherTouch], changedTouches: [ownTouch, otherTouch]});
        expect(calls.length, 'touchstart dispatches for touch on target subtree').toBe(1);
        expect(calls[0].ids, 'only target touch included in pointers').toEqual([1]);

        // Already-tracked touch retained when its child target is detached mid-gesture
        calls = [];
        var t1 = {identifier: 10, clientX: 20, clientY: 20, target: childEl};
        var t2 = {identifier: 11, clientX: 60, clientY: 60, target: el};
        input.handler({type: 'touchstart', target: el, touches: [t1, t2], changedTouches: [t1, t2]});
        el.removeChild(childEl);
        input.handler({type: 'touchmove', target: el, touches: [t1, t2], changedTouches: [t2]});
        expect(calls[1].ids, 'tracked touch on detached child stays in pointers during touchmove').toEqual([10, 11]);

        // Fresh single-finger touchstart purges leaked targetIds; single-touch fast path touchmove works; multi-touch retains existing
        calls = [];
        var s1 = {identifier: 21, clientX: 10, clientY: 10, target: el};
        var s2 = {identifier: 22, clientX: 20, clientY: 20, target: el};
        var s3 = {identifier: 23, clientX: 30, clientY: 30, target: el};
        input.handler({type: 'touchstart', target: el, touches: [s1], changedTouches: [s1]});
        expect(calls[0].ids, 'single-touch fast path start reports id 21').toEqual([21]);
        expect(input.targetIds[21], 'initial touch id tracked').toBe(true);
        input.handler({type: 'touchstart', target: el, touches: [s2], changedTouches: [s2]});
        expect(input.targetIds[21], 'leaked touch id purged on fresh single touchstart').toBe(undefined);
        expect(input.targetIds[22], 'new touch id tracked').toBe(true);
        input.handler({type: 'touchmove', target: el, touches: [s2], changedTouches: [s2]});
        expect(calls[2].type, 'single-touch fast path touchmove emits INPUT_MOVE').toBe($H.INPUT_MOVE);
        input.handler({type: 'touchstart', target: el, touches: [s2, s3], changedTouches: [s3]});
        expect(input.targetIds[22], 'existing touch id retained during multi-touch start').toBe(true);
        expect(input.targetIds[23], 'second touch id tracked').toBe(true);

        // Simultaneous 2-finger touchstart purges leaked targetIds from earlier dropped gesture
        calls = [];
        var stale = {identifier: 999, clientX: 5, clientY: 5, target: el};
        input.handler({type: 'touchstart', target: el, touches: [stale], changedTouches: [stale]});
        expect(input.targetIds[999]).toBe(true);
        calls = [];
        var a1 = {identifier: 1, clientX: 20, clientY: 20, target: el};
        var a2 = {identifier: 2, clientX: 60, clientY: 20, target: el};
        input.handler({type: 'touchstart', touches: [a1, a2], changedTouches: [a1, a2], target: el});
        expect(input.targetIds[999], 'simultaneous 2-finger touchstart purges stale targetIds').toBe(undefined);
        expect(calls[0].ids, 'both newly started touches are tracked').toEqual([1, 2]);

        // After disable/reset while a1 remains down, new finger a3 must not adopt untracked a1 on start or move
        calls = [];
        input.reset();
        var a3 = {identifier: 3, clientX: 80, clientY: 20, target: el};
        input.handler({type: 'touchstart', touches: [a1, a3], changedTouches: [a3], target: el});
        expect(calls.length, 'new touch after reset dispatches start').toBe(1);
        expect(calls[0].ids, 'pre-existing untracked finger is not adopted on touchstart').toEqual([3]);
        expect(calls[0].changedIds, 'pointers and changedPointers match so isFirst resets session cleanly').toEqual([3]);

        input.handler({type: 'touchmove', touches: [a1, a3], changedTouches: [a3], target: el});
        expect(calls[1].ids, 'untracked pre-existing finger is not adopted on touchmove').toEqual([3]);
    });

    it('tracks 2+ finger touches on DOM elements when attached to window', function() {
        var calls = [];
        manager = new Hammer.Manager(window, {recognizers: []});
        input = new $H.TouchInput(manager, function(mgr, type, data) {
            calls.push({type: type, pointersLen: data.pointers.length});
        });

        var w1 = {identifier: 1, clientX: 20, clientY: 20, target: el};
        var w2 = {identifier: 2, clientX: 80, clientY: 80, target: el};
        input.handler({type: 'touchstart', touches: [w1], changedTouches: [w1]});
        input.handler({type: 'touchstart', touches: [w1, w2], changedTouches: [w2]});
        input.handler({type: 'touchmove', touches: [w1, w2], changedTouches: [w1, w2]});
        expect(calls.length, 'all 1-finger and 2-finger events dispatched when TouchInput target is window').toBe(3);
        expect(calls[1].pointersLen, 'second finger tracked on window TouchInput').toBe(2);
        expect(calls[2].pointersLen, '2-finger touchmove retains both pointers on window TouchInput').toBe(2);
    });

    it('multi-touch getTouches sorts pointers by identifier and cleans targetIds on end/cancel', function() {
        var calls = [];
        manager = new Hammer.Manager(el, {recognizers: []});
        input = new $H.TouchInput(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                ids: data.pointers.map(function(p) { return p.identifier; }),
                changedIds: data.changedPointers.map(function(p) { return p.identifier; })
            });
        });

        var tHigh = {identifier: 10, clientX: 10, clientY: 10, target: el};
        var tLow = {identifier: 2, clientX: 50, clientY: 50, target: el};
        var touchListLike = {0: tHigh, 1: tLow, length: 2};

        input.handler({type: 'touchstart', touches: touchListLike, changedTouches: touchListLike});
        input.handler({type: 'touchmove', touches: {0: tHigh, 1: tLow, length: 2}, changedTouches: {0: tHigh, length: 1}});
        input.handler({type: 'touchend', touches: {0: tHigh, length: 1}, changedTouches: {0: tLow, length: 1}});

        expect(calls[0].ids, 'touchstart sorts pointers by identifier').toEqual([2, 10]);
        expect(calls[1].ids, 'touchmove preserves sorted pointers').toEqual([2, 10]);
        expect(calls[2].ids, 'touchend merges ended touch and keeps sorted order').toEqual([2, 10]);
        expect(calls[2].changedIds, 'touchend reports ended touch in changedPointers').toEqual([2]);
        expect(input.targetIds[2], 'touchend deletes ended touch identifier from targetIds').toBe(undefined);
        expect(input.targetIds[10], 'remaining touch stays in targetIds after partial touchend').toBe(true);

        input.handler({type: 'touchcancel', touches: {length: 0}, changedTouches: {0: tHigh, length: 1}});
        expect(calls[3].type, 'touchcancel dispatches INPUT_CANCEL').toBe($H.INPUT_CANCEL);
        expect(input.targetIds[10], 'touchcancel deletes cancelled touch identifier from targetIds').toBe(undefined);

        // Leaked targetId from a dropped touchend is pruned on multi-touch start even when another finger rests elsewhere
        var otherEl = document.createElement('div');
        var leaked = {identifier: 0, clientX: 10, clientY: 10, target: el};
        var foreign = {identifier: 1, clientX: 80, clientY: 80, target: otherEl};
        var fresh = {identifier: 2, clientX: 20, clientY: 20, target: el};
        input.handler({type: 'touchstart', touches: [leaked], changedTouches: [leaked]});
        expect(input.targetIds[0], 'initial touch id tracked').toBe(true);
        input.handler({type: 'touchstart', touches: [foreign, fresh], changedTouches: [fresh]});
        expect(input.targetIds[0], 'leaked touch id absent from ev.touches is pruned on new touchstart').toBe(undefined);
        expect(input.targetIds[2], 'newly started target touch is tracked').toBe(true);
    });

    it('excludes simultaneous foreign touches in ShadowRoot, tracks Text node targets, and isolates sibling TouchInputs', function() {
        var host = document.createElement('div');
        var outside = document.createElement('div');
        el.appendChild(host);
        el.appendChild(outside);
        var shadow = host.attachShadow({mode: 'open'});
        var inner = document.createElement('div');
        var textNode = document.createTextNode('label');
        inner.appendChild(textNode);
        shadow.appendChild(inner);

        var calls = [];
        manager = new Hammer.Manager(inner, {recognizers: []});
        input = new $H.TouchInput(manager, function(mgr, type, data) {
            calls.push({
                type: type,
                ids: data.pointers.map(function(p) { return p.identifier; }),
                changedIds: data.changedPointers.map(function(p) { return p.identifier; })
            });
        });

        // Simultaneous 2-finger touchstart: one retargeted/inside shadow target, one on unrelated outside element
        var shadowTouch = {identifier: 1, clientX: 20, clientY: 20, target: host};
        var foreignTouch = {identifier: 2, clientX: 200, clientY: 200, target: outside};
        input.handler({
            type: 'touchstart',
            target: host,
            touches: [shadowTouch, foreignTouch],
            changedTouches: [shadowTouch, foreignTouch],
            composedPath: function() { return [inner, shadow, host, el, document.body]; }
        });
        expect(calls.length, 'shadow touchstart fires').toBe(1);
        expect(calls[0].ids, 'foreign outside touch is NOT enrolled by isInShadowTarget').toEqual([1]);
        expect(input.targetIds[2], 'foreign identifier absent from targetIds').toBe(undefined);

        // Text node child target (iOS Safari <= 15 quirk) is recognized as descendant of inner
        calls = [];
        var textTouch1 = {identifier: 3, clientX: 10, clientY: 10, target: textNode};
        var textTouch2 = {identifier: 4, clientX: 40, clientY: 10, target: inner};
        input.handler({type: 'touchstart', target: inner, touches: [textTouch1, textTouch2], changedTouches: [textTouch1, textTouch2]});
        expect(calls[0].ids, 'Text node child touch enrolled alongside element touch').toEqual([3, 4]);

        // All touches ending simultaneously
        input.handler({type: 'touchend', target: inner, touches: [], changedTouches: [textTouch1, textTouch2]});
        expect(calls[1].type, 'simultaneous touchend emits INPUT_END').toBe($H.INPUT_END);
        expect(calls[1].changedIds, 'both ended identifiers reported').toEqual([3, 4]);
        expect(Object.keys(input.targetIds), 'targetIds empty after simultaneous end').toEqual([]);
    });
});
