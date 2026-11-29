QUnit.module('eventEmitter');

function makeEventData(target, onPrevent) {
    return {
        target: target || document.body,
        srcEvent: {
            preventDefault: onPrevent || function() {},
            target: target || document.body
        }
    };
}

QUnit.test('test the eventemitter', function(assert) {
    assert.expect(6);

    var ee = new Hammer.Manager(utils.createHitArea());
    var inputData = makeEventData(document.body, function() {
        assert.ok(true, 'preventDefault ref');
    });

    function event3Handler() {
        assert.ok(true, 'emitted event3');
    }

    ee.on('testEvent1', function() {
        assert.ok(true, 'emitted event');
    });
    ee.on('testEvent2', function(ev) {
        assert.ok(true, 'emitted event');
        ev.preventDefault();
        assert.ok(ev.target === document.body, 'target is the body');
    });
    ee.on('testEvent3', event3Handler);

    ee.emit('testEvent1', inputData);
    ee.emit('testEvent2', inputData);
    ee.emit('testEvent3', inputData);

    // unbind testEvent2 and testEvent3
    ee.off('testEvent2');
    ee.off('testEvent3', event3Handler);

    ee.emit('testEvent1', inputData); // should trigger testEvent1 again
    ee.emit('testEvent2', inputData); // doesn't trigger a thing
    ee.emit('testEvent3', inputData); // doesn't trigger a thing

    // destroy
    ee.destroy();

    ee.emit('testEvent1', inputData);
    ee.emit('testEvent2', inputData);
    ee.emit('testEvent3', inputData);
});

QUnit.test("'on' and 'off' guard missing arguments, preserve chaining, and ignore unregistered events", function(assert) {
    assert.expect(7);

    var hm = new Hammer(utils.createHitArea(), {inputTarget: document.body});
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

    hm.emit('tap', makeEventData(hm.element));
    assert.equal(called, 1, 'registered handler fires cleanly after chained calls with undefined args');

    assert.strictEqual(hm.off('tap', handler), hm, 'off() returns manager for chaining');
    hm.destroy();
});

QUnit.test("'off' with an unregistered handler should not remove existing handlers", function(assert) {
    assert.expect(2);

    var ee = new Hammer.Manager(utils.createHitArea());
    var count1 = 0;
    var count2 = 0;
    var inputData = makeEventData(document.body);

    function handler1() {
        count1++;
    }
    function handler2() {
        count2++;
    }
    function unregisteredHandler() {}

    ee.on('tap', handler1);
    ee.on('tap', handler2);
    ee.off('tap', unregisteredHandler);

    ee.emit('tap', inputData);

    assert.equal(count1, 1, 'first handler still called');
    assert.equal(count2, 1, 'last handler was not mistakenly spliced out');

    ee.destroy();
});

QUnit.test("'on' ignores duplicate registrations of the same event and handler", function(assert) {
    assert.expect(5);

    var ee = new Hammer.Manager(utils.createHitArea());
    var count1 = 0;
    var count2 = 0;
    var inputData = makeEventData(document.body);

    function handler1() {
        count1++;
    }
    function handler2() {
        count2++;
    }

    ee.on('tap', handler1);
    ee.on('tap', handler1);
    ee.on('tap tap press', handler1);
    ee.on('tap', handler2);

    ee.emit('tap', inputData);
    assert.equal(count1, 1, 'duplicate handler for tap only invoked once');
    assert.equal(count2, 1, 'distinct handler for tap still invoked');

    ee.emit('press', inputData);
    assert.equal(count1, 2, 'same handler still registered on other event names');

    ee.off('tap', handler1);
    ee.emit('tap', inputData);
    assert.equal(count1, 2, 'single off() completely unregisters handler');
    assert.equal(count2, 2, 'other handler remains active');

    ee.destroy();
});

QUnit.test("'off' deletes empty handler buckets and 'emit' reuses preventDefault wrapper", function(assert) {
    assert.expect(3);

    var ee = new Hammer.Manager(utils.createHitArea(), {domEvents: true});
    var fn = function() {};
    var prevented = 0;
    var data = makeEventData(ee.element, function() {
        prevented++;
    });

    ee.on('tap', fn);
    ee.off('tap', fn);
    assert.strictEqual(ee.handlers.tap, undefined, 'removing last handler deletes empty bucket');

    var seenPreventDefault = null;
    ee.on('tap', function(ev) {
        seenPreventDefault = ev.preventDefault;
        ev.preventDefault();
    });
    ee.emit('tap', data);
    ee.emit('tap', data);

    assert.strictEqual(data.preventDefault, seenPreventDefault, 'preventDefault wrapper reused across emits on same data object');
    assert.equal(prevented, 2, 'preventDefault delegates to srcEvent on each call');

    ee.destroy();
});

QUnit.test("Manager 'on', 'emit', and 'off' safely handle Object.prototype event names", function(assert) {
    assert.expect(3);

    var ee = new Hammer.Manager(utils.createHitArea());
    var calls = 0;
    var fn = function() {
        calls++;
    };
    var data = makeEventData(ee.element);

    ee.on('constructor', fn);
    ee.emit('constructor', data);
    assert.equal(calls, 1, 'handler registered for "constructor" event fires cleanly');

    ee.emit('toString', data);
    assert.ok(true, 'emitting unregistered "toString" event does not throw');

    ee.off('constructor', fn);
    ee.emit('constructor', data);
    assert.equal(calls, 1, 'off("constructor", fn) unregisters handler cleanly');

    ee.destroy();
});

QUnit.test('Manager.emit populates data.type and data.preventDefault before dispatching DOM events', function(assert) {
    assert.expect(4);

    var el = utils.createHitArea();
    var manager = new Hammer.Manager(el, {
        domEvents: true,
        recognizers: []
    });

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
        manager.destroy();
    }
});

QUnit.test('domEvents: true dispatches composed DOM events that cross Shadow DOM boundaries to outer managers', function(assert) {
    var el = utils.createHitArea();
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

    var manager = new Hammer.Manager(outer, {
        domEvents: true,
        recognizers: [[Hammer.Tap]]
    });

    var hostEvents = [];
    var outerEvents = [];
    host.addEventListener('tap', function(ev) {
        hostEvents.push({composed: ev.composed, target: ev.gesture && ev.gesture.target});
    });
    outer.addEventListener('tap', function(ev) {
        outerEvents.push({composed: ev.composed, target: ev.gesture && ev.gesture.target});
    });

    function feedShadow(type) {
        var ptr = [{clientX: 20, clientY: 20}];
        utils.feedInput(manager, type, ptr, ptr, {
            target: host,
            composedPath: function() {
                return [shadowLeaf, shadow, host, outer];
            }
        });
    }

    try {
        feedShadow($H.INPUT_START);
        feedShadow($H.INPUT_END);

        assert.equal(hostEvents.length, 1, 'composed tap DOM event crosses ShadowRoot and reaches shadow host');
        assert.equal(outerEvents.length, 1, 'composed tap DOM event bubbles to outer manager element');
        assert.strictEqual(outerEvents[0] && outerEvents[0].composed, true, 'dispatched DOM event has composed: true');
        assert.strictEqual(outerEvents[0] && outerEvents[0].target, shadowLeaf, 'ev.gesture.target retains inner shadow leaf');
    } finally {
        manager.destroy();
    }
});

QUnit.test('domEvents: true falls back to document.createEvent when window.Event is not a function', function(assert) {
    assert.expect(2);

    var el = utils.createHitArea();
    var manager = new Hammer.Manager(el, {domEvents: true, recognizers: []});
    var origEvent = window.Event;
    var received = null;
    var onCustom = function(ev) {
        received = ev;
    };

    el.addEventListener('legacytap', onCustom, false);
    try {
        window.Event = undefined;
        manager.emit('legacytap', {target: el, srcEvent: utils.createSrcEvent()});
        assert.ok(received && received.type === 'legacytap', 'dispatched DOM event via document.createEvent fallback');
        assert.strictEqual(received && received.gesture && received.gesture.target, el, 'fallback DOM event carries gesture payload');
    } finally {
        window.Event = origEvent;
        el.removeEventListener('legacytap', onCustom, false);
        manager.destroy();
    }
});

QUnit.test('domEvents: true falls back to manager.element when data.target is omitted and uses target realm Event', function(assert) {
    var el = utils.createHitArea();
    var manager = new Hammer.Manager(el, {domEvents: true, recognizers: []});
    var received = null;
    var onCustom = function(ev) {
        received = ev;
    };
    el.addEventListener('notarget', onCustom, false);
    try {
        manager.emit('notarget', {srcEvent: utils.createSrcEvent()});
        assert.ok(received && received.type === 'notarget', 'dispatches on manager.element when data.target is omitted');
    } finally {
        el.removeEventListener('notarget', onCustom, false);
        manager.destroy();
    }

    var iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    try {
        var iframeDoc = iframe.contentDocument;
        var iframeWin = iframe.contentWindow;
        var iframeDiv = iframeDoc.createElement('div');
        iframeDoc.body.appendChild(iframeDiv);

        var iframeMgr = new Hammer.Manager(iframeDiv, {domEvents: true, recognizers: []});
        var iframeEvent = null;
        iframeDiv.addEventListener('iframetap', function(ev) {
            iframeEvent = ev;
        }, false);
        try {
            iframeMgr.emit('iframetap', {target: iframeDiv, srcEvent: utils.createSrcEvent()});
            assert.ok(iframeEvent instanceof iframeWin.Event, 'DOM event dispatched in iframe is an instance of iframeWindow.Event');
        } finally {
            iframeMgr.destroy();
        }
    } finally {
        document.body.removeChild(iframe);
    }
});
