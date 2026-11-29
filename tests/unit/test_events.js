(function() {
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

    QUnit.module('eventEmitter', {
        beforeEach: function() {
            el = utils.createHitArea();
            managers = [];
        },
        afterEach: function() {
            while (managers.length) {
                managers.pop().destroy();
            }
        }
    });

    QUnit.test('on, off, emit, destroy lifecycle, duplicate/unregistered guards, empty buckets, and preventDefault reuse', function(assert) {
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
            assert.strictEqual(ev.target, document.body, 'target is preserved');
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
        assert.deepEqual(calls, ['event1', 'event2', 'event1', 'event3'], 'handlers fire once per registration and survive unregistered off()');

        // PreventDefault wrapper is reused across emits on the same data object
        var seenPreventDefault = inputData.preventDefault;
        ee.emit('testEvent2', inputData);
        assert.strictEqual(inputData.preventDefault, seenPreventDefault, 'preventDefault wrapper reused across emits on same data object');
        assert.equal(prevented, 2, 'preventDefault delegates to srcEvent on each call');

        // Unbind by event name and by specific handler; removing last handler deletes empty bucket
        calls = [];
        ee.off('testEvent2');
        ee.off('testEvent3', onEvent3);
        ee.off('testEvent3', onEvent1);
        assert.strictEqual(ee.handlers.testEvent3, undefined, 'removing last handler deletes empty bucket');

        ee.emit('testEvent1', inputData);
        ee.emit('testEvent2', inputData);
        ee.emit('testEvent3', inputData);
        assert.deepEqual(calls, ['event1'], 'only remaining handler fires after off()');

        // Destroy silences all handlers
        calls = [];
        ee.destroy();
        ee.emit('testEvent1', inputData);
        ee.emit('testEvent2', inputData);
        ee.emit('testEvent3', inputData);
        assert.deepEqual(calls, [], 'no handlers fire after destroy()');
    });

    QUnit.test('on, off, and emit guard missing arguments, preserve chaining, and handle Object.prototype event names', function(assert) {
        var hm = track(new Hammer(el, {inputTarget: document.body}));
        var called = 0;
        var handler = function() {
            called++;
        };

        assert.strictEqual(hm.on(undefined, handler), hm, 'on(undefined, fn) returns manager for chaining');
        assert.strictEqual(hm.on('tap', undefined), hm, 'on(events, undefined) returns manager for chaining');
        assert.strictEqual(hm.off(undefined), hm, 'off(undefined) returns manager for chaining');
        assert.strictEqual(hm.handlers.tap, undefined, 'on("tap", undefined) does not insert undefined into handler bucket');

        hm.off(undefined).on('tap', undefined).on('tap', handler);
        assert.strictEqual(hm.off('swipeleft', handler), hm, 'off() on unregistered event returns manager without throwing');

        var data = makeEventData(hm.element);
        hm.emit('tap', data);
        assert.equal(called, 1, 'registered handler fires cleanly after chained calls with undefined args');
        assert.strictEqual(hm.off('tap', handler), hm, 'off() returns manager for chaining');

        // Object.prototype event names do not collide with inherited properties
        var protoCalls = 0;
        var protoFn = function() {
            protoCalls++;
        };
        hm.on('constructor', protoFn);
        hm.emit('constructor', data);
        assert.equal(protoCalls, 1, 'handler registered for "constructor" event fires cleanly');

        hm.emit('toString', data);
        assert.ok(true, 'emitting unregistered "toString" event does not throw');

        hm.off('constructor', protoFn);
        hm.emit('constructor', data);
        assert.equal(protoCalls, 1, 'off("constructor", fn) unregisters handler cleanly');
    });

    QUnit.test('domEvents: true populates gesture payload and composes across Shadow DOM boundaries', function(assert) {
        var manager = track(new Hammer.Manager(el, {
            domEvents: true,
            recognizers: []
        }));

        var srcEv = utils.createSrcEvent();
        var seenTypes = [];
        var onDomTap = function(ev) {
            seenTypes.push(ev.gesture.type);
            assert.strictEqual(ev.gesture.target, el, 'ev.gesture.target preserved on dispatched DOM event');
            assert.equal(typeof ev.gesture.preventDefault, 'function', 'ev.gesture.preventDefault is defined on DOM event');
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

            assert.deepEqual(seenTypes, ['tap', 'custom'], 'ev.gesture.type matches each dispatched DOM event');
            assert.equal(srcEv.prevented, true, 'ev.gesture.preventDefault invokes srcEvent.preventDefault');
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
            assert.ok(true, 'Shadow DOM not supported in environment');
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

        assert.equal(hostEvents.length, 1, 'composed tap DOM event crosses ShadowRoot and reaches shadow host');
        assert.equal(outerEvents.length, 1, 'composed tap DOM event bubbles to outer manager element');
        assert.strictEqual(outerEvents[0] && outerEvents[0].composed, true, 'dispatched DOM event has composed: true');
        assert.strictEqual(outerEvents[0] && outerEvents[0].target, shadowLeaf, 'ev.gesture.target retains inner shadow leaf');
    });

    QUnit.test('domEvents: true falls back to document.createEvent, manager.element, and target realm Event', function(assert) {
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
            assert.ok(received && received.type === 'legacytap', 'dispatched DOM event via document.createEvent fallback');
            assert.strictEqual(received && received.gesture && received.gesture.target, el, 'fallback DOM event carries gesture payload');
        } finally {
            window.Event = origEvent;
            el.removeEventListener('legacytap', onEvent, false);
        }

        // 2. Falls back to manager.element when data.target is omitted
        received = null;
        el.addEventListener('notarget', onEvent, false);
        try {
            manager.emit('notarget', {srcEvent: utils.createSrcEvent()});
            assert.ok(received && received.type === 'notarget', 'dispatches on manager.element when data.target is omitted');
        } finally {
            el.removeEventListener('notarget', onEvent, false);
        }

        // 3. Uses target realm Event constructor in iframes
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
            assert.ok(iframeEvent instanceof iframeWin.Event, 'DOM event dispatched in iframe is an instance of iframeWindow.Event');
        } finally {
            document.body.removeChild(iframe);
        }
    });
})();
