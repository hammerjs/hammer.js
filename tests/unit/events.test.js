import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../helpers/utils.js';

var el, managers;

function track(mgr) {
    managers.push(mgr);
    return mgr;
}

function makeEventData(target, onPrevent) {
    return {
        target: target || document.body,
        srcEvent: {
            preventDefault: onPrevent || function() {},
            target: target || document.body
        }
    };
}

describe('eventEmitter', function() {
    beforeEach(function() {
            el = utils.createHitArea();
            managers = [];
        });

    afterEach(function() {
            while (managers.length) {
                managers.pop().destroy();
            }
        });

    it('on, off, emit, destroy lifecycle, duplicate/unregistered guards, empty buckets, and preventDefault reuse', function() {
        var ee = track(new Hammer.Manager(el));
        var calls = [];
        var prevented = 0;
        var inputData = makeEventData(document.body, function() {
            prevented++;
        });

        function onEvent1() {
            calls.push('event1');
        }
        function onEvent2(ev) {
            calls.push('event2');
            ev.preventDefault();
            expect(ev.target, 'target is preserved').toBe(document.body);
        }
        function onEvent3() {
            calls.push('event3');
        }
        function unregistered() {}

        // Duplicate registrations on same event are ignored while distinct events/handlers still fire
        ee.on('testEvent1', onEvent1);
        ee.on('testEvent1', onEvent1);
        ee.on('testEvent1 testEvent1 testEvent3', onEvent1);
        ee.on('testEvent2', onEvent2);
        ee.on('testEvent3', onEvent3);

        // Removing an unregistered handler must not splice out existing handlers
        ee.off('testEvent3', unregistered);

        ee.emit('testEvent1', inputData);
        ee.emit('testEvent2', inputData);
        ee.emit('testEvent3', inputData);
        expect(calls, 'handlers fire once per registration and survive unregistered off()').toEqual(['event1', 'event2', 'event1', 'event3']);

        // PreventDefault wrapper is reused across emits on the same data object
        var seenPreventDefault = inputData.preventDefault;
        ee.emit('testEvent2', inputData);
        expect(inputData.preventDefault, 'preventDefault wrapper reused across emits on same data object').toBe(seenPreventDefault);
        expect(prevented, 'preventDefault delegates to srcEvent on each call').toBe(2);

        // Unbind by event name and by specific handler; removing last handler deletes empty bucket
        calls = [];
        ee.off('testEvent2');
        ee.off('testEvent3', onEvent3);
        ee.off('testEvent3', onEvent1);
        expect(ee._handlers.testEvent3, 'removing last handler deletes empty bucket').toBe(undefined);

        ee.emit('testEvent1', inputData);
        ee.emit('testEvent2', inputData);
        ee.emit('testEvent3', inputData);
        expect(calls, 'only remaining handler fires after off()').toEqual(['event1']);

        // Destroy silences all handlers
        calls = [];
        ee.destroy();
        ee.emit('testEvent1', inputData);
        ee.emit('testEvent2', inputData);
        ee.emit('testEvent3', inputData);
        expect(calls, 'no handlers fire after destroy()').toEqual([]);
    });

    it('on and off preserve chaining and ignore unregistered off()', function() {
        var hm = track(new Hammer(el, {inputTarget: document.body}));
        var called = 0;
        var handler = function() {
            called++;
        };

        expect(hm.on('tap', handler), 'on() returns manager for chaining').toBe(hm);
        expect(hm.off('swipeleft', handler), 'off() on unregistered event returns manager without throwing').toBe(hm);

        var data = makeEventData(hm.element);
        hm.emit('tap', data);
        expect(called, 'registered handler fires cleanly').toBe(1);
        expect(hm.off('tap', handler), 'off() returns manager for chaining').toBe(hm);
    });

    it('domEvents: true populates gesture payload and composes across Shadow DOM boundaries', function() {
        var manager = track(new Hammer.Manager(el, {
            domEvents: true,
            recognizers: []
        }));

        var srcEv = utils.createSrcEvent();
        var seenTypes = [];
        var onDomTap = function(ev) {
            seenTypes.push(ev.gesture.type);
            expect(ev.gesture.target, 'ev.gesture.target preserved on dispatched DOM event').toBe(el);
            expect(typeof ev.gesture.preventDefault, 'ev.gesture.preventDefault is defined on DOM event').toBe('function');
            ev.gesture.preventDefault();
        };
        var onDomCustom = function(ev) {
            seenTypes.push(ev.gesture.type);
        };

        el.addEventListener('tap', onDomTap, false);
        el.addEventListener('custom', onDomCustom, false);
        try {
            var payload = {target: el, srcEvent: srcEv};
            manager.emit('tap', payload);
            manager.emit('custom', payload);

            expect(seenTypes, 'ev.gesture.type matches each dispatched DOM event').toEqual(['tap', 'custom']);
            expect(srcEv.prevented, 'ev.gesture.preventDefault invokes srcEvent.preventDefault').toBe(true);
        } finally {
            el.removeEventListener('tap', onDomTap, false);
            el.removeEventListener('custom', onDomCustom, false);
        }

        // Shadow DOM composed event propagation
        var outer = document.createElement('div');
        var host = document.createElement('div');
        outer.appendChild(host);
        el.appendChild(outer);

        if (!host.attachShadow) {
            expect(true, 'Shadow DOM not supported in environment').toBeTruthy();
            return;
        }

        var shadow = host.attachShadow({mode: 'open'});
        var shadowLeaf = document.createElement('button');
        shadow.appendChild(shadowLeaf);

        var shadowMgr = track(new Hammer.Manager(outer, {
            domEvents: true,
            recognizers: [[Hammer.Tap]]
        }));

        var hostEvents = [];
        var outerEvents = [];
        host.addEventListener('tap', function(ev) {
            hostEvents.push({composed: ev.composed, target: ev.gesture && ev.gesture.target});
        });
        outer.addEventListener('tap', function(ev) {
            outerEvents.push({composed: ev.composed, target: ev.gesture && ev.gesture.target});
        });

        var shadowExtra = {
            target: host,
            composedPath: function() {
                return [shadowLeaf, shadow, host, outer];
            }
        };
        utils.feedPoint(shadowMgr, $H.INPUT_START, 20, 20, shadowExtra);
        utils.feedPoint(shadowMgr, $H.INPUT_END, 20, 20, shadowExtra);

        expect(hostEvents.length, 'composed tap DOM event crosses ShadowRoot and reaches shadow host').toBe(1);
        expect(outerEvents.length, 'composed tap DOM event bubbles to outer manager element').toBe(1);
        expect(outerEvents[0] && outerEvents[0].composed, 'dispatched DOM event has composed: true').toBe(true);
        expect(outerEvents[0] && outerEvents[0].target, 'ev.gesture.target retains inner shadow leaf').toBe(shadowLeaf);
    });

    it('domEvents: true falls back to document.createEvent and uses target realm Event', function() {
        var manager = track(new Hammer.Manager(el, {domEvents: true, recognizers: []}));
        var origEvent = window.Event;
        var received = null;
        var onEvent = function(ev) {
            received = ev;
        };

        // 1. document.createEvent fallback when window.Event is not a function
        el.addEventListener('legacytap', onEvent, false);
        try {
            window.Event = undefined;
            manager.emit('legacytap', {target: el, srcEvent: utils.createSrcEvent()});
            expect(received && received.type === 'legacytap', 'dispatched DOM event via document.createEvent fallback').toBeTruthy();
            expect(received && received.gesture && received.gesture.target, 'fallback DOM event carries gesture payload').toBe(el);
        } finally {
            window.Event = origEvent;
            el.removeEventListener('legacytap', onEvent, false);
        }

        // 2. Uses target realm Event constructor in iframes
        var iframe = document.createElement('iframe');
        document.body.appendChild(iframe);
        try {
            var iframeDoc = iframe.contentDocument;
            var iframeWin = iframe.contentWindow;
            var iframeDiv = iframeDoc.createElement('div');
            iframeDoc.body.appendChild(iframeDiv);

            var iframeMgr = track(new Hammer.Manager(iframeDiv, {domEvents: true, recognizers: []}));
            var iframeEvent = null;
            iframeDiv.addEventListener('iframetap', function(ev) {
                iframeEvent = ev;
            }, false);
            iframeMgr.emit('iframetap', {target: iframeDiv, srcEvent: utils.createSrcEvent()});
            expect(iframeEvent instanceof iframeWin.Event, 'DOM event dispatched in iframe is an instance of iframeWindow.Event').toBeTruthy();
        } finally {
            document.body.removeChild(iframe);
        }
    });
});
