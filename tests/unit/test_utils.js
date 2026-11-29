(function() {
    QUnit.module('utils');

    // for the tests, all hammer properties and methods of Hammer are exposed to window.$H

    QUnit.test('prefixed resolves unprefixed/webkit-prefixed properties and guards invalid inputs', function(assert) {
        assert.strictEqual($H.prefixed(window, 'FakeProperty'), undefined, 'non-existent property returns undefined');

        window.webkitFakeProperty = 1337;
        assert.equal($H.prefixed(window, 'FakeProperty'), 'webkitFakeProperty', 'existent webkit-prefixed property returns the prefixed name');
        delete window.webkitFakeProperty;

        assert.equal($H.prefixed({foo: 1, webkitFoo: 2}, 'foo'), 'foo', 'prefers unprefixed over webkit-prefixed');
        assert.strictEqual($H.prefixed({MozFoo: 1}, 'foo'), undefined, 'does not resolve legacy Moz-prefixed property');
        assert.strictEqual($H.prefixed({msFoo: 1}, 'foo'), undefined, 'does not resolve legacy ms-prefixed property');

        assert.strictEqual($H.prefixed(null, 'touchAction'), undefined, 'returns undefined for null target');
        assert.strictEqual($H.prefixed(undefined, 'touchAction'), undefined, 'returns undefined for undefined target');
        assert.strictEqual($H.prefixed('primitive', 'foo'), undefined, 'returns undefined for string primitive');
        assert.strictEqual($H.prefixed(123, 'foo'), undefined, 'returns undefined for number primitive');
        assert.strictEqual($H.prefixed(true, 'foo'), undefined, 'returns undefined for boolean primitive');

        assert.strictEqual($H.prefixed(window, ''), undefined, 'returns undefined for empty string property');
        assert.strictEqual($H.prefixed(window, null), undefined, 'returns undefined for null property');
        assert.strictEqual($H.prefixed(window, 123), undefined, 'returns undefined for non-string property');
    });

    QUnit.test('splitStr splits on whitespace and handles empty or single tokens', function(assert) {
        assert.deepEqual($H.splitStr(' a  b  c d   '), ['a', 'b', 'c', 'd'], 'str split valid');
        assert.deepEqual($H.splitStr('pan\t swipe\n  tap'), ['pan', 'swipe', 'tap'], 'splits on mixed whitespace');
        assert.deepEqual($H.splitStr('tap'), ['tap'], 'returns single-element array for single token');
        assert.deepEqual($H.splitStr(''), [], 'empty string returns empty array');
        assert.deepEqual($H.splitStr('   '), [], 'whitespace string returns empty array');
    });

    QUnit.test('uniqueId generates monotonically increasing numbers', function(assert) {
        var a = $H.uniqueId();
        var b = $H.uniqueId();
        var c = $H.uniqueId();
        assert.ok(typeof a === 'number' && a < b && b < c, 'each call returns a strictly greater numeric id');
    });

    QUnit.test('boolOrFn evaluates booleans, truthy values, and callbacks with context/args', function(assert) {
        assert.equal($H.boolOrFn(true), true, 'boolean true');
        assert.equal($H.boolOrFn(false), false, 'boolean false');
        assert.equal($H.boolOrFn(1), true, 'truthy integer');
        assert.equal($H.boolOrFn(function() { return true; }), true, 'function returning true');
        assert.equal($H.boolOrFn(function() { return false; }), false, 'function returning false');
        assert.equal($H.boolOrFn(function(selfObj, arg2) {
            return this === selfObj && this.flag && arg2 === 'ok';
        }, [{flag: true}, 'ok']), true, 'passes args[0] as context and forwards all args');
        assert.equal($H.boolOrFn(function() {
            return arguments.length === 0;
        }), true, 'works cleanly when args are omitted');
    });

    QUnit.test('createMap creates a null-prototype dictionary and optionally populates entries', function(assert) {
        var empty = $H.createMap();
        assert.strictEqual(Object.getPrototypeOf(empty), null, 'empty map has null prototype');
        assert.strictEqual('toString' in empty, false, 'empty map does not inherit Object.prototype properties');
        assert.strictEqual(empty.constructor, undefined, 'constructor lookup is undefined');

        var source = {a: 1, b: true};
        var populated = $H.createMap(source);
        assert.strictEqual(Object.getPrototypeOf(populated), null, 'populated map has null prototype');
        assert.strictEqual(populated.a, 1, 'copies numeric entry');
        assert.strictEqual(populated.b, true, 'copies boolean entry');
        assert.strictEqual('toString' in populated, false, 'populated map does not inherit Object.prototype properties');

        populated.a = 2;
        assert.strictEqual(source.a, 1, 'mutating returned map does not mutate input entries object');

        var fromNull = $H.createMap(null);
        assert.strictEqual(Object.getPrototypeOf(fromNull), null, 'null entries returns an empty null-prototype map');
    });

    QUnit.test('addEventListeners/removeEventListeners bind, unbind, default to false, and forward explicit options', function(assert) {
        var count = 0;
        function handleEvent() {
            count++;
        }

        $H.addEventListeners(window, 'testEvent1  testEvent2  ', handleEvent);
        utils.triggerDomEvent(window, 'testEvent1');
        utils.triggerDomEvent(window, 'testEvent2');
        $H.removeEventListeners(window, ' testEvent1 testEvent2 ', handleEvent);
        utils.triggerDomEvent(window, 'testEvent1');
        utils.triggerDomEvent(window, 'testEvent2');
        assert.equal(count, 2, 'binds and unbinds multiple space-delimited events');

        var added = [];
        var removed = [];
        var fakeTarget = {
            addEventListener: function(type, handler, opts) {
                added.push({type: type, opts: opts});
            },
            removeEventListener: function(type, handler, opts) {
                removed.push({type: type, opts: opts});
            }
        };
        var noop = function() {};

        $H.addEventListeners(fakeTarget, 'pointerdown pointermove pointerup pointercancel', noop);
        $H.removeEventListeners(fakeTarget, 'pointerdown pointermove pointerup pointercancel', noop);
        assert.deepEqual(added.map(function(e) { return e.opts; }), [false, false, false, false], 'addEventListeners defaults to false');
        assert.deepEqual(removed.map(function(e) { return e.opts; }), [false, false, false, false], 'removeEventListeners defaults to false');

        added = [];
        removed = [];
        $H.addEventListeners(fakeTarget, 'pointerdown pointermove', noop, {passive: false});
        $H.removeEventListeners(fakeTarget, 'pointerdown pointermove', noop, {passive: false});
        assert.deepEqual(added[0].opts, {passive: false}, 'explicit {passive: false} forwarded on addEventListeners');
        assert.deepEqual(removed[0].opts, {passive: false}, 'explicit {passive: false} forwarded on removeEventListeners');

        var onWindowCustom = function(ev) {
            ev.preventDefault();
        };
        $H.addEventListeners(window, 'customNonPassive', onWindowCustom, {passive: false});
        try {
            var ev = new Event('customNonPassive', {bubbles: true, cancelable: true});
            window.dispatchEvent(ev);
            assert.strictEqual(ev.defaultPrevented, true, 'explicit non-passive window listener can call preventDefault()');
        } finally {
            $H.removeEventListeners(window, 'customNonPassive', onWindowCustom, {passive: false});
        }
    });

    QUnit.test('ES2022 class subclassing works cleanly for Hammer.Recognizer and Hammer.Input', function(assert) {
        class CustomRecognizer extends Hammer.AttrRecognizer {
            attrTest(input) {
                return super.attrTest(input) && input.distance > this.options.threshold;
            }
        }
        CustomRecognizer.prototype.defaults = {event: 'custom', pointers: 1, threshold: 5};

        class CustomInput extends Hammer.Input {
            handler(ev) {
                this.seen = ev.type;
            }
        }
        CustomInput.prototype.evTarget = 'customdown';

        var hit = utils.createHitArea();
        var mgr = new Hammer.Manager(hit, {
            inputClass: CustomInput,
            recognizers: [[CustomRecognizer]]
        });
        try {
            var rec = mgr.get('custom');
            assert.ok(rec instanceof Hammer.AttrRecognizer && rec instanceof Hammer.Recognizer, 'custom ES class recognizer inherits prototype chain');
            assert.strictEqual(rec.options.threshold, 5, 'custom recognizer defaults merged');
            assert.ok(mgr.input instanceof CustomInput && mgr.input instanceof Hammer.Input, 'custom ES class input inherits prototype chain');

            hit.dispatchEvent(new Event('customdown'));
            assert.strictEqual(mgr.input.seen, 'customdown', 'custom Input subclass binds evTarget from prototype during super()');
        } finally {
            mgr.destroy();
        }
    });

    QUnit.test('invokeArrayArg dispatches method per item only for arrays', function(assert) {
        var seen = [];
        var ctx = {
            collect: function(item) {
                seen.push(this === ctx ? item : 'wrong-context');
            }
        };

        assert.equal($H.invokeArrayArg(['a', 'b', 'c'], 'collect', ctx), true, 'returns true for array');
        assert.deepEqual(seen, ['a', 'b', 'c'], 'invokes named method on context for each array element');

        seen = [];
        assert.equal($H.invokeArrayArg([], 'collect', ctx), true, 'returns true for empty array');
        assert.deepEqual(seen, [], 'does not invoke method for empty array');

        assert.equal($H.invokeArrayArg('single', 'collect', ctx), false, 'returns false for non-array string');
        assert.equal($H.invokeArrayArg({length: 1, 0: 'x'}, 'collect', ctx), false, 'returns false for array-like object');
        assert.deepEqual(seen, [], 'does not invoke method for non-array argument');
    });

    QUnit.test('hasParent handles DOM trees, window, detached nodes, Shadow DOM, and assignedSlot', function(assert) {
        var root = document.createElement('div');
        var mid = document.createElement('div');
        var leaf = document.createElement('span');
        var detached = document.createElement('div');
        root.appendChild(mid);
        mid.appendChild(leaf);
        document.body.appendChild(root);

        try {
            assert.equal($H.hasParent(root, root), true, 'returns true when node equals parent');
            assert.equal($H.hasParent(leaf, root), true, 'returns true for deeply nested descendant');
            assert.equal($H.hasParent(root, leaf), false, 'returns false when reversed');
            assert.equal($H.hasParent(detached, root), false, 'returns false for unrelated node');
            assert.equal($H.hasParent(null, root), false, 'returns false for null node');

            assert.equal($H.hasParent(root, window), true, 'attached DOM element has window as parent');
            assert.equal($H.hasParent(document, window), true, 'document has window as parent');
            assert.equal($H.hasParent(window, window), true, 'window matches itself');
            assert.equal($H.hasParent(detached, window), false, 'detached element does not match window');

            // Detached <a> has a string .host property and must never falsely match
            var detachedAnchor = document.createElement('a');
            detachedAnchor.href = 'https://example.com/';
            assert.equal($H.hasParent(detachedAnchor, 'example.com'), false, 'detached anchor .host string does not falsely match');

            // Window named-access DOM clobbering (<div id="parentNode"> / <div id="assignedSlot">) must not loop infinitely
            var clobberParentDiv = document.createElement('div');
            clobberParentDiv.id = 'parentNode';
            var clobberSlotDiv = document.createElement('div');
            clobberSlotDiv.id = 'assignedSlot';
            document.body.appendChild(clobberParentDiv);
            document.body.appendChild(clobberSlotDiv);
            try {
                assert.strictEqual($H.hasParent(document.body, root), false, 'hasParent terminates on Window despite #parentNode/#assignedSlot elements');
                assert.strictEqual($H.hasParent(window, root), false, 'hasParent(window, element) returns false without looping');
            } finally {
                document.body.removeChild(clobberParentDiv);
                document.body.removeChild(clobberSlotDiv);
            }

            if (Element.prototype.attachShadow) {
                var outer = document.createElement('div');
                var host = document.createElement('div');
                var unrelated = document.createElement('div');
                outer.appendChild(host);
                outer.appendChild(unrelated);

                var shadow = host.attachShadow({mode: 'open'});
                var wrapper = document.createElement('div');
                var shadowLeaf = document.createElement('button');
                var slot = document.createElement('slot');
                wrapper.appendChild(shadowLeaf);
                wrapper.appendChild(slot);
                shadow.appendChild(wrapper);

                var slottedChild = document.createElement('span');
                var grandChild = document.createElement('b');
                slottedChild.appendChild(grandChild);
                host.appendChild(slottedChild);

                assert.strictEqual($H.hasParent(shadowLeaf, wrapper), true, 'finds ancestor inside same ShadowRoot');
                assert.strictEqual($H.hasParent(shadowLeaf, host), true, 'crosses ShadowRoot to shadow host');
                assert.strictEqual($H.hasParent(shadowLeaf, outer), true, 'crosses ShadowRoot to outer ancestor');
                assert.strictEqual($H.hasParent(slottedChild, wrapper), true, 'slotted child has shadow wrapper as composed parent');
                assert.strictEqual($H.hasParent(grandChild, wrapper), true, 'descendant of slotted child has shadow wrapper as composed parent');
                assert.strictEqual($H.hasParent(slottedChild, slot), true, 'slotted child has slot element as composed parent');
                assert.strictEqual($H.hasParent(slottedChild, host), true, 'slotted child still has shadow host as parent');
                assert.strictEqual($H.hasParent(slottedChild, outer), true, 'slotted child still has outer light-DOM ancestor as parent');
                assert.strictEqual($H.hasParent(slottedChild, unrelated), false, 'slotted child does not match unrelated element');
            }
        } finally {
            document.body.removeChild(root);
        }
    });

    QUnit.test('getWindowForElement resolves window for elements, document, defaultView, and cross-realm window', function(assert) {
        var div = document.createElement('div');
        assert.strictEqual($H.getWindowForElement(div), window, 'returns window for DOM element');
        assert.strictEqual($H.getWindowForElement(document), window, 'returns window for document');

        var fakeWin = {fake: true};
        assert.strictEqual($H.getWindowForElement({ownerDocument: {defaultView: fakeWin}}), fakeWin, 'uses doc.defaultView');

        var fakeIframeWin = {};
        fakeIframeWin.window = fakeIframeWin;
        assert.strictEqual($H.getWindowForElement(fakeIframeWin), fakeIframeWin, 'returns self-referential cross-realm window directly');
    });

    QUnit.test('public Hammer namespace omits removed legacy input drivers and internal utilities', function(assert) {
        var removedExports = [
            'TouchInput', 'MouseInput', 'TouchMouseInput', 'SingleTouchInput',
            'on', 'off', 'each', 'merge', 'extend', 'assign', 'inherit', 'bindFn', 'prefixed'
        ];
        removedExports.forEach(function(name) {
            assert.strictEqual(Hammer[name], undefined, 'Hammer.' + name + ' is removed in 3.0');
        });
        assert.strictEqual(typeof Hammer.PointerEventInput, 'function', 'Hammer.PointerEventInput remains exported');
    });

    QUnit.test('getDirection handles cardinal, diagonal, zero, and NaN inputs', function(assert) {
        assert.equal($H.getDirection(0, 0), Hammer.DIRECTION_NONE, 'zero movement returns DIRECTION_NONE');
        assert.equal($H.getDirection(50, 50), Hammer.DIRECTION_RIGHT, 'positive 45-degree diagonal returns DIRECTION_RIGHT');
        assert.equal($H.getDirection(-50, -50), Hammer.DIRECTION_LEFT, 'negative 45-degree diagonal returns DIRECTION_LEFT');
        assert.equal($H.getDirection(50, -50), Hammer.DIRECTION_RIGHT, 'positive x / negative y diagonal returns DIRECTION_RIGHT');
        assert.equal($H.getDirection(-50, 50), Hammer.DIRECTION_LEFT, 'negative x / positive y diagonal returns DIRECTION_LEFT');
        assert.equal($H.getDirection(10, 50), Hammer.DIRECTION_DOWN, 'mostly downward movement returns DIRECTION_DOWN');
        assert.equal($H.getDirection(10, -50), Hammer.DIRECTION_UP, 'mostly upward movement returns DIRECTION_UP');
        assert.equal($H.getDirection(NaN, 0), Hammer.DIRECTION_NONE, 'NaN x returns DIRECTION_NONE');
        assert.equal($H.getDirection(0, NaN), Hammer.DIRECTION_NONE, 'NaN y returns DIRECTION_NONE');
        assert.equal($H.getDirection(NaN, NaN), Hammer.DIRECTION_NONE, 'NaN x and y returns DIRECTION_NONE');
    });

    QUnit.test('getCenter and simpleCloneInputData preserve sub-pixel precision and handle empty pointers', function(assert) {
        var singleCenter = $H.getCenter([{clientX: 10.25, clientY: 20.75}]);
        assert.strictEqual(singleCenter.x, 10.25, 'single-pointer center.x preserves sub-pixel precision');
        assert.strictEqual(singleCenter.y, 20.75, 'single-pointer center.y preserves sub-pixel precision');

        var multiCenter = $H.getCenter([
            {clientX: 10.5, clientY: 20.25},
            {clientX: 11.0, clientY: 21.25}
        ]);
        assert.strictEqual(multiCenter.x, 10.75, 'multi-pointer center.x preserves sub-pixel precision');
        assert.strictEqual(multiCenter.y, 20.75, 'multi-pointer center.y preserves sub-pixel precision');

        var emptyCenter = $H.getCenter([]);
        assert.strictEqual(emptyCenter.x, 0, 'empty pointers center.x is 0');
        assert.strictEqual(emptyCenter.y, 0, 'empty pointers center.y is 0');

        var cloned = $H.simpleCloneInputData({
            pointers: [{clientX: 12.4, clientY: 34.6}],
            deltaX: 0,
            deltaY: 0
        });
        assert.strictEqual(cloned.pointers[0].clientX, 12.4, 'simpleCloneInputData preserves fractional clientX');
        assert.strictEqual(cloned.pointers[0].clientY, 34.6, 'simpleCloneInputData preserves fractional clientY');
        assert.strictEqual(cloned.center.x, 12.4, 'cloned center.x preserves fractional clientX');
        assert.strictEqual(cloned.center.y, 34.6, 'cloned center.y preserves fractional clientY');
    });

    QUnit.test('base prototypes preserve their own constructor property', function(assert) {
        assert.strictEqual(Hammer.Recognizer.prototype.constructor, Hammer.Recognizer, 'Recognizer.prototype.constructor is Hammer.Recognizer');
        assert.strictEqual((new Hammer.Recognizer()).constructor, Hammer.Recognizer, 'Recognizer instance constructor is Hammer.Recognizer');
        assert.strictEqual(Hammer.Manager.prototype.constructor, Hammer.Manager, 'Manager.prototype.constructor is Hammer.Manager');
        assert.strictEqual(Hammer.Input.prototype.constructor, Hammer.Input, 'Input.prototype.constructor is Hammer.Input');
        assert.strictEqual(Hammer.TouchAction.prototype.constructor, Hammer.TouchAction, 'TouchAction.prototype.constructor is Hammer.TouchAction');
    });
})();
