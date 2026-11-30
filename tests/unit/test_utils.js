(function() {
    QUnit.module('utils');

    // for the tests, all hammer properties and methods of Hammer are exposed to window.$H

    QUnit.test('prefixed resolves unprefixed and webkit-prefixed properties', function(assert) {
        assert.strictEqual($H.prefixed(window, 'FakeProperty'), undefined, 'non-existent property returns undefined');

        window.webkitFakeProperty = 1337;
        assert.equal($H.prefixed(window, 'FakeProperty'), 'webkitFakeProperty', 'existent webkit-prefixed property returns the prefixed name');
        delete window.webkitFakeProperty;

        assert.equal($H.prefixed({foo: 1, webkitFoo: 2}, 'foo'), 'foo', 'prefers unprefixed over webkit-prefixed');
        assert.strictEqual($H.prefixed({MozFoo: 1}, 'foo'), undefined, 'does not resolve legacy Moz-prefixed property');
        assert.strictEqual($H.prefixed({msFoo: 1}, 'foo'), undefined, 'does not resolve legacy ms-prefixed property');
        assert.strictEqual($H.prefixed(window, ''), undefined, 'returns undefined for empty string property');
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

    QUnit.test('ES2022 class subclassing works cleanly for Hammer.Recognizer', function(assert) {
        class CustomRecognizer extends Hammer.AttrRecognizer {
            attrTest(input) {
                return super.attrTest(input) && input.distance > this.options.threshold;
            }
        }
        CustomRecognizer.prototype.defaults = {event: 'custom', pointers: 1, threshold: 5};

        var hit = utils.createHitArea();
        var mgr = new Hammer.Manager(hit, {
            recognizers: [[CustomRecognizer]]
        });
        try {
            var rec = mgr.get('custom');
            assert.ok(rec instanceof Hammer.AttrRecognizer && rec instanceof Hammer.Recognizer, 'custom ES class recognizer inherits prototype chain');
            assert.strictEqual(rec.options.threshold, 5, 'custom recognizer defaults merged');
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
            'PointerEventInput', 'TouchInput', 'MouseInput', 'TouchMouseInput', 'SingleTouchInput',
            'on', 'off', 'each', 'merge', 'extend', 'assign', 'inherit', 'bindFn', 'prefixed'
        ];
        removedExports.forEach(function(name) {
            assert.strictEqual(Hammer[name], undefined, 'Hammer.' + name + ' is removed in 3.0');
        });
        assert.strictEqual(typeof Hammer.Input, 'function', 'Hammer.Input remains exported');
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

    QUnit.test('hasParent and getWindowForElement resist DOM clobbering via named form/document elements', function(assert) {
        var container = document.createElement('div');
        var img = document.createElement('img');
        img.name = 'defaultView';
        var form = document.createElement('form');
        ['parentNode', 'assignedSlot', 'ownerDocument', 'nodeType'].forEach(function(propName) {
            var input = document.createElement('input');
            input.name = propName;
            form.appendChild(input);
        });
        var child = document.createElement('button');
        form.appendChild(child);
        container.appendChild(img);
        container.appendChild(form);
        document.body.appendChild(container);
        try {
            assert.strictEqual($H.getWindowForElement(document), window, 'document with <img name="defaultView"> still resolves real window');
            assert.strictEqual($H.getWindowForElement(form), window, 'form with clobbered ownerDocument/nodeType still resolves real window');
            assert.strictEqual($H.hasParent(child, form), true, 'hasParent traverses inside clobbered form');
            assert.strictEqual($H.hasParent(form, container), true, 'hasParent escapes clobbered form without infinite loop');
            assert.strictEqual($H.hasParent(child, container), true, 'hasParent reaches container through clobbered form');
            assert.strictEqual($H.hasParent(child, img), false, 'hasParent returns false for unrelated sibling');
        } finally {
            document.body.removeChild(container);
        }
    });

    QUnit.test('Recognizer supports both ES2022 static defaults and legacy prototype.defaults subclasses', function(assert) {
        class StaticDefaultsRecognizer extends Hammer.Recognizer {
            static defaults = {event: 'staticcustom', threshold: 42};
        }
        var staticRec = new StaticDefaultsRecognizer();
        assert.strictEqual(staticRec.options.event, 'staticcustom', 'ES2022 static defaults.event applied');
        assert.strictEqual(staticRec.options.threshold, 42, 'ES2022 static defaults.threshold applied');
        assert.strictEqual(StaticDefaultsRecognizer.prototype.defaults, StaticDefaultsRecognizer.defaults, 'prototype.defaults getter mirrors static defaults');
        assert.strictEqual(Hammer.Pan.prototype.defaults, Hammer.Pan.defaults, 'built-in Pan.prototype.defaults mirrors Pan.defaults');

        class LegacyDefaultsRecognizer extends Hammer.Recognizer {}
        LegacyDefaultsRecognizer.prototype.defaults = {event: 'legacycustom', threshold: 17};
        var legacyRec = new LegacyDefaultsRecognizer();
        assert.strictEqual(legacyRec.options.event, 'legacycustom', 'legacy prototype.defaults.event still supported');
        assert.strictEqual(legacyRec.options.threshold, 17, 'legacy prototype.defaults.threshold still supported');
    });
})();
