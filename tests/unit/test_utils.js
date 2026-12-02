(function() {
    QUnit.module('utils');

    // for the tests, all hammer properties and methods of Hammer are exposed to window.$H

    function withCapturedConsole(fn) {
        var origWarn = window.console && window.console.warn;
        var origLog = window.console && window.console.log;
        var captured = {warnings: [], logs: []};

        if (window.console) {
            window.console.warn = function() {
                captured.warnings.push(Array.prototype.slice.call(arguments).join(' '));
            };
            window.console.log = function() {
                captured.logs.push(Array.prototype.slice.call(arguments).join(' '));
            };
        }
        try {
            return fn(captured);
        } finally {
            if (window.console) {
                window.console.warn = origWarn;
                window.console.log = origLog;
            }
        }
    }

    QUnit.test('prefixed resolves unprefixed/vendor-prefixed properties and guards null/undefined target', function(assert) {
        assert.strictEqual($H.prefixed(window, 'FakeProperty'), undefined, 'non-existent property returns undefined');

        window.webkitFakeProperty = 1337;
        assert.equal($H.prefixed(window, 'FakeProperty'), 'webkitFakeProperty', 'existent prefixed property returns the prefixed name');
        delete window.webkitFakeProperty;

        assert.equal($H.prefixed({foo: 1, webkitFoo: 2}, 'foo'), 'foo', 'prefers unprefixed over vendor-prefixed');
        assert.equal($H.prefixed({MozFoo: 1}, 'foo'), 'MozFoo', 'finds Moz-prefixed property');
        assert.equal($H.prefixed({msFoo: 1}, 'foo'), 'msFoo', 'finds ms-prefixed property');

        assert.strictEqual($H.prefixed(null, 'touchAction'), undefined, 'returns undefined for null target');
        assert.strictEqual($H.prefixed(undefined, 'touchAction'), undefined, 'returns undefined for undefined target');
    });

    QUnit.test('bindFn binds context, forwards arguments, and returns value', function(assert) {
        var ctx = {factor: 3};
        var fn = $H.bindFn(function(a, b) {
            return (a + b) * this.factor;
        }, ctx);

        assert.equal(fn(2, 4), 18, 'forwards multiple args, binds this, and returns result');
    });

    QUnit.test('inherit sets up prototype chain, optional properties, and does not mutate base', function(assert) {
        function Base() {
            this.name = true;
        }
        Base.prototype.greet = function() {
            return 'base';
        };

        function Child() {
            Base.call(this);
        }
        $H.inherit(Child, Base, {
            newMethod: function() {},
            greet: function() {
                return 'child';
            }
        });

        var inst = new Child();
        assert.ok(inst.name === true, 'child has extended from base');
        assert.ok(inst.newMethod, 'child has a new method');
        assert.ok(Child.prototype.newMethod, 'child has a new prototype method');
        assert.ok(inst instanceof Child, 'is instanceof Child');
        assert.ok(inst instanceof Base, 'is instanceof Base');
        assert.strictEqual(inst._super, Base.prototype, '_super is ref to prototype of Base');
        assert.equal(inst.greet(), 'child', 'child override takes effect');
        assert.equal(new Base().greet(), 'base', 'Base.prototype is not mutated by child properties');

        function ChildNoProps() {}
        $H.inherit(ChildNoProps, Base);
        assert.equal(new ChildNoProps().greet(), 'base', 'inherits base prototype methods without properties arg');
        assert.strictEqual(ChildNoProps.prototype.constructor, ChildNoProps, 'sets child constructor properly');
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
        assert.equal($H.boolOrFn(true, [null]), true, 'boolean true');
        assert.equal($H.boolOrFn(false, [null]), false, 'boolean false');
        assert.equal($H.boolOrFn(1, [null]), true, 'truthy integer');
        assert.equal($H.boolOrFn(function() { return true; }, [null]), true, 'function returning true');
        assert.equal($H.boolOrFn(function() { return false; }, [null]), false, 'function returning false');
        assert.equal($H.boolOrFn(function(selfObj, arg2) {
            return this === selfObj && this.flag && arg2 === 'ok';
        }, [{flag: true}, 'ok']), true, 'passes args[0] as context and forwards all args');
    });

    QUnit.test('each iterates arrays, array-likes, objects, and null-prototype objects safely', function(assert) {
        var ctx = {tag: 'ctx'};
        var results = [];

        assert.equal($H.each(null, function() { assert.ok(false, 'null should not iterate'); }), undefined, 'null is a no-op');
        assert.equal($H.each(undefined, function() { assert.ok(false, 'undefined should not iterate'); }), undefined, 'undefined is a no-op');

        $H.each(['x', 'y'], function(val, idx) {
            results.push(this.tag + ':' + idx + ':' + val);
        }, ctx);
        assert.deepEqual(results, ['ctx:0:x', 'ctx:1:y'], 'array forEach path preserves context and index');

        var noForEachArr = ['a', 'b', 'c'];
        noForEachArr.forEach = null;
        results = [];
        $H.each(noForEachArr, function(val) {
            results.push(val);
        });
        assert.deepEqual(results, ['a', 'b', 'c'], 'array loop without Array.forEach');

        results = [];
        $H.each({0: 'm', 1: 'n', length: 2}, function(val, idx) {
            results.push(this.tag + ':' + idx + ':' + val);
        }, ctx);
        assert.deepEqual(results, ['ctx:0:m', 'ctx:1:n'], 'array-like path preserves context and index');

        var obj = Object.create({inherited: 1});
        obj.own = 2;
        results = [];
        $H.each(obj, function(val, key) {
            results.push(this.tag + ':' + key + ':' + val);
        }, ctx);
        assert.deepEqual(results, ['ctx:own:2'], 'object loop preserves context and skips inherited properties');

        var nullProto = Object.create(null);
        nullProto.a = 1;
        nullProto.b = 2;
        results = [];
        Hammer.each(nullProto, function(val, key) {
            results.push(key + ':' + val);
        });
        assert.deepEqual(results.sort(), ['a:1', 'b:2'], 'iterates Object.create(null) safely');

        results = [];
        $H.each({forEach: true, a: 1}, function(val, key) {
            results.push(key + ':' + val);
        });
        assert.deepEqual(results.sort(), ['a:1', 'forEach:true'], 'ignores truthy non-function forEach properties');
    });

    QUnit.test('assign merges multiple sources, skips null/undefined, clones, and returns target', function(assert) {
        var target = {a: 1};
        var ret = $H.assign(target, {a: 2, b: 2}, null, undefined, {b: 3, c: 4});
        assert.strictEqual(ret, target, 'returns exact target object reference');
        assert.deepEqual(target, {a: 2, b: 3, c: 4}, 'applies multiple sources left-to-right and skips null/undefined');

        var src = {foo: true};
        var dest = $H.assign({}, src);
        src.foo = false;
        assert.deepEqual(dest, {foo: true}, 'clones into fresh object');
    });

    QUnit.test('extend, merge, and deprecate preserve semantics and emit deprecation warnings', function(assert) {
        withCapturedConsole(function(captured) {
            var dest = {a: 1, b: 2};
            assert.strictEqual($H.extend(dest, {b: 20, c: 3}), dest, 'extend returns dest');
            assert.deepEqual(dest, {a: 1, b: 20, c: 3}, 'extend overwrites existing keys');

            captured.warnings.length = 0;
            var mergeDest = {zero: 0, flag: false, empty: '', nil: null, undef: undefined};
            assert.strictEqual($H.merge(mergeDest, {zero: 9, flag: true, empty: 'x', nil: 1, undef: 'filled', added: 42}),
                mergeDest, 'merge returns dest');
            assert.deepEqual(
                mergeDest,
                {zero: 0, flag: false, empty: '', nil: null, undef: 'filled', added: 42},
                'merge keeps falsy defined values (0, false, "", null) and only fills undefined/missing keys'
            );
            if (window.console) {
                assert.equal(captured.warnings.length, 1, 'merge logs only a single deprecation warning instead of double-warning via extend');
            }

            captured.warnings.length = 0;
            var wrapped = $H.deprecate(function(x, y) {
                return this.base + x + y;
            }, 'oldMethod', 'Use newMethod.');

            assert.equal(wrapped.call({base: 10}, 5, 2), 17, 'preserves context, arguments, and return value');
            assert.ok(captured.warnings.length === 1 && captured.warnings[0].indexOf('DEPRECATED METHOD: oldMethod') !== -1, 'logs via console.warn');

            if (window.console) {
                window.console.warn = null;
                assert.equal(wrapped.call({base: 1}, 2, 3), 6, 'works when console.warn is unavailable');
                assert.ok(captured.logs.length === 1 && captured.logs[0].indexOf('DEPRECATED METHOD: oldMethod') !== -1, 'falls back to console.log');
            }
        });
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

        $H.addEventListeners(fakeTarget, 'touchstart touchmove touchend mousedown', noop);
        $H.removeEventListeners(fakeTarget, 'touchstart touchmove touchend mousedown', noop);
        assert.deepEqual(added.map(function(e) { return e.opts; }), [false, false, false, false], 'addEventListeners defaults to false');
        assert.deepEqual(removed.map(function(e) { return e.opts; }), [false, false, false, false], 'removeEventListeners defaults to false');

        added = [];
        removed = [];
        $H.addEventListeners(fakeTarget, 'touchstart touchmove', noop, {passive: false});
        $H.removeEventListeners(fakeTarget, 'touchstart touchmove', noop, {passive: false});
        assert.deepEqual(added[0].opts, {passive: false}, 'explicit {passive: false} forwarded on addEventListeners');
        assert.deepEqual(removed[0].opts, {passive: false}, 'explicit {passive: false} forwarded on removeEventListeners');

        var onWindowTouchMove = function(ev) {
            ev.preventDefault();
        };
        $H.addEventListeners(window, 'touchmove', onWindowTouchMove, {passive: false});
        try {
            var ev = document.createEvent('Event');
            ev.initEvent('touchmove', true, true);
            window.dispatchEvent(ev);
            assert.strictEqual(ev.defaultPrevented, true, 'explicit non-passive window touchmove listener can call preventDefault()');
        } finally {
            $H.removeEventListeners(window, 'touchmove', onWindowTouchMove, {passive: false});
        }
    });

    QUnit.test('setTimeoutContext binds context and returns clearable timer id', function(assert) {
        var done = assert.async();
        assert.expect(2);

        var ctx = {marker: 'bound'};
        var cancelledCalled = false;

        var cancelledId = $H.setTimeoutContext(function() {
            cancelledCalled = true;
        }, 10, ctx);
        clearTimeout(cancelledId);

        $H.setTimeoutContext(function() {
            assert.equal(this, ctx, 'callback executes with bound context');
            assert.equal(cancelledCalled, false, 'returned timer id can be cancelled with clearTimeout');
            done();
        }, 25, ctx);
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

    QUnit.test('getWindowForElement resolves window for elements, document, and cross-realm window', function(assert) {
        var div = document.createElement('div');
        assert.strictEqual($H.getWindowForElement(div), window, 'returns window for DOM element');
        assert.strictEqual($H.getWindowForElement(document), window, 'returns window for document');

        var fakeIframeWin = {};
        fakeIframeWin.window = fakeIframeWin;
        assert.strictEqual($H.getWindowForElement(fakeIframeWin), fakeIframeWin, 'returns self-referential cross-realm window directly');
    });

    QUnit.test('getDirection handles cardinal, diagonal, and zero inputs', function(assert) {
        assert.equal($H.getDirection(0, 0), Hammer.DIRECTION_NONE, 'zero movement returns DIRECTION_NONE');
        assert.equal($H.getDirection(50, 50), Hammer.DIRECTION_RIGHT, 'positive 45-degree diagonal returns DIRECTION_RIGHT');
        assert.equal($H.getDirection(-50, -50), Hammer.DIRECTION_LEFT, 'negative 45-degree diagonal returns DIRECTION_LEFT');
        assert.equal($H.getDirection(50, -50), Hammer.DIRECTION_RIGHT, 'positive x / negative y diagonal returns DIRECTION_RIGHT');
        assert.equal($H.getDirection(-50, 50), Hammer.DIRECTION_LEFT, 'negative x / positive y diagonal returns DIRECTION_LEFT');
        assert.equal($H.getDirection(10, 50), Hammer.DIRECTION_DOWN, 'mostly downward movement returns DIRECTION_DOWN');
        assert.equal($H.getDirection(10, -50), Hammer.DIRECTION_UP, 'mostly upward movement returns DIRECTION_UP');
    });

    QUnit.test('getCenter preserves sub-pixel precision for single and multi-pointer inputs', function(assert) {
        var singleCenter = $H.getCenter([{clientX: 10.25, clientY: 20.75}]);
        assert.strictEqual(singleCenter.x, 10.25, 'single-pointer center.x preserves sub-pixel precision');
        assert.strictEqual(singleCenter.y, 20.75, 'single-pointer center.y preserves sub-pixel precision');

        var multiCenter = $H.getCenter([
            {clientX: 10.5, clientY: 20.25},
            {clientX: 11.0, clientY: 21.25}
        ]);
        assert.strictEqual(multiCenter.x, 10.75, 'multi-pointer center.x preserves sub-pixel precision');
        assert.strictEqual(multiCenter.y, 20.75, 'multi-pointer center.y preserves sub-pixel precision');
    });

    QUnit.test('base prototypes preserve their own constructor property', function(assert) {
        assert.strictEqual(Hammer.Recognizer.prototype.constructor, Hammer.Recognizer, 'Recognizer.prototype.constructor is Hammer.Recognizer');
        assert.strictEqual((new Hammer.Recognizer()).constructor, Hammer.Recognizer, 'Recognizer instance constructor is Hammer.Recognizer');
        assert.strictEqual(Hammer.Manager.prototype.constructor, Hammer.Manager, 'Manager.prototype.constructor is Hammer.Manager');
        assert.strictEqual(Hammer.Input.prototype.constructor, Hammer.Input, 'Input.prototype.constructor is Hammer.Input');
        assert.strictEqual(Hammer.TouchAction.prototype.constructor, Hammer.TouchAction, 'TouchAction.prototype.constructor is Hammer.TouchAction');
    });
})();
