import { describe, expect, it, vi } from 'vitest';
import { utils } from '../helpers/utils.js';

describe('utils', function() {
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

    it('prefixed resolves unprefixed/vendor-prefixed properties and guards null/undefined target', function() {
        expect($H.prefixed(window, 'FakeProperty'), 'non-existent property returns undefined').toBe(undefined);

        window.webkitFakeProperty = 1337;
        expect($H.prefixed(window, 'FakeProperty'), 'existent prefixed property returns the prefixed name').toBe('webkitFakeProperty');
        delete window.webkitFakeProperty;

        expect($H.prefixed({foo: 1, webkitFoo: 2}, 'foo'), 'prefers unprefixed over vendor-prefixed').toBe('foo');
        expect($H.prefixed({MozFoo: 1}, 'foo'), 'finds Moz-prefixed property').toBe('MozFoo');
        expect($H.prefixed({msFoo: 1}, 'foo'), 'finds ms-prefixed property').toBe('msFoo');

        expect($H.prefixed(null, 'touchAction'), 'returns undefined for null target').toBe(undefined);
        expect($H.prefixed(undefined, 'touchAction'), 'returns undefined for undefined target').toBe(undefined);
    });

    it('bindFn binds context, forwards arguments, and returns value', function() {
        var ctx = {factor: 3};
        var fn = $H.bindFn(function(a, b) {
            return (a + b) * this.factor;
        }, ctx);

        expect(fn(2, 4), 'forwards multiple args, binds this, and returns result').toBe(18);
    });

    it('inherit sets up prototype chain, optional properties, and does not mutate base', function() {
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
        expect(inst.name === true, 'child has extended from base').toBeTruthy();
        expect(inst.newMethod, 'child has a new method').toBeTruthy();
        expect(Child.prototype.newMethod, 'child has a new prototype method').toBeTruthy();
        expect(inst instanceof Child, 'is instanceof Child').toBeTruthy();
        expect(inst instanceof Base, 'is instanceof Base').toBeTruthy();
        expect(inst._super, '_super is ref to prototype of Base').toBe(Base.prototype);
        expect(inst.greet(), 'child override takes effect').toBe('child');
        expect(new Base().greet(), 'Base.prototype is not mutated by child properties').toBe('base');

        function ChildNoProps() {}
        $H.inherit(ChildNoProps, Base);
        expect(new ChildNoProps().greet(), 'inherits base prototype methods without properties arg').toBe('base');
        expect(ChildNoProps.prototype.constructor, 'sets child constructor properly').toBe(ChildNoProps);
    });

    it('splitStr splits on whitespace and handles empty or single tokens', function() {
        expect($H.splitStr(' a  b  c d   '), 'str split valid').toEqual(['a', 'b', 'c', 'd']);
        expect($H.splitStr('pan\t swipe\n  tap'), 'splits on mixed whitespace').toEqual(['pan', 'swipe', 'tap']);
        expect($H.splitStr('tap'), 'returns single-element array for single token').toEqual(['tap']);
        expect($H.splitStr(''), 'empty string returns empty array').toEqual([]);
        expect($H.splitStr('   '), 'whitespace string returns empty array').toEqual([]);
    });

    it('uniqueId generates monotonically increasing numbers', function() {
        var a = $H.uniqueId();
        var b = $H.uniqueId();
        var c = $H.uniqueId();
        expect(typeof a === 'number' && a < b && b < c, 'each call returns a strictly greater numeric id').toBeTruthy();
    });

    it('boolOrFn evaluates booleans, truthy values, and callbacks with context/args', function() {
        expect($H.boolOrFn(true, [null]), 'boolean true').toBe(true);
        expect($H.boolOrFn(false, [null]), 'boolean false').toBe(false);
        expect($H.boolOrFn(1, [null]), 'truthy integer').toBeTruthy();
        expect($H.boolOrFn(function() { return true; }, [null]), 'function returning true').toBe(true);
        expect($H.boolOrFn(function() { return false; }, [null]), 'function returning false').toBe(false);
        expect($H.boolOrFn(function(selfObj, arg2) {
            return this === selfObj && this.flag && arg2 === 'ok';
        }, [{flag: true}, 'ok']), 'passes args[0] as context and forwards all args').toBe(true);
    });

    it('each iterates arrays, array-likes, objects, and null-prototype objects safely', function() {
        var ctx = {tag: 'ctx'};
        var results = [];

        expect($H.each(null, function() { expect(false, 'null should not iterate').toBeTruthy(); }), 'null is a no-op').toBe(undefined);
        expect($H.each(undefined, function() { expect(false, 'undefined should not iterate').toBeTruthy(); }), 'undefined is a no-op').toBe(undefined);

        $H.each(['x', 'y'], function(val, idx) {
            results.push(this.tag + ':' + idx + ':' + val);
        }, ctx);
        expect(results, 'array forEach path preserves context and index').toEqual(['ctx:0:x', 'ctx:1:y']);

        results = [];
        $H.each({0: 'm', 1: 'n', length: 2}, function(val, idx) {
            results.push(this.tag + ':' + idx + ':' + val);
        }, ctx);
        expect(results, 'array-like path preserves context and index').toEqual(['ctx:0:m', 'ctx:1:n']);

        var obj = Object.create({inherited: 1});
        obj.own = 2;
        results = [];
        $H.each(obj, function(val, key) {
            results.push(this.tag + ':' + key + ':' + val);
        }, ctx);
        expect(results, 'object loop preserves context and skips inherited properties').toEqual(['ctx:own:2']);

        var nullProto = Object.create(null);
        nullProto.a = 1;
        nullProto.b = 2;
        results = [];
        Hammer.each(nullProto, function(val, key) {
            results.push(key + ':' + val);
        });
        expect(results.sort(), 'iterates Object.create(null) safely').toEqual(['a:1', 'b:2']);

        results = [];
        $H.each({forEach: true, a: 1}, function(val, key) {
            results.push(key + ':' + val);
        });
        expect(results.sort(), 'ignores truthy non-function forEach properties').toEqual(['a:1', 'forEach:true']);
    });

    it('assign merges multiple sources, skips null/undefined, clones, and returns target', function() {
        var target = {a: 1};
        var ret = $H.assign(target, {a: 2, b: 2}, null, undefined, {b: 3, c: 4});
        expect(ret, 'returns exact target object reference').toBe(target);
        expect(target, 'applies multiple sources left-to-right and skips null/undefined').toEqual({a: 2, b: 3, c: 4});

        var src = {foo: true};
        var dest = $H.assign({}, src);
        src.foo = false;
        expect(dest, 'clones into fresh object').toEqual({foo: true});
    });

    it('extend, merge, and deprecate preserve semantics and emit deprecation warnings', function() {
        withCapturedConsole(function(captured) {
            var dest = {a: 1, b: 2};
            expect($H.extend(dest, {b: 20, c: 3}), 'extend returns dest').toBe(dest);
            expect(dest, 'extend overwrites existing keys').toEqual({a: 1, b: 20, c: 3});

            captured.warnings.length = 0;
            var mergeDest = {zero: 0, flag: false, empty: '', nil: null, undef: undefined};
            expect($H.merge(mergeDest, {zero: 9, flag: true, empty: 'x', nil: 1, undef: 'filled', added: 42}), 'merge returns dest').toBe(mergeDest);
            expect(mergeDest, 'merge keeps falsy defined values (0, false, "", null) and only fills undefined/missing keys').toEqual({zero: 0, flag: false, empty: '', nil: null, undef: 'filled', added: 42});
            if (window.console) {
                expect(captured.warnings.length, 'merge logs only a single deprecation warning instead of double-warning via extend').toBe(1);
            }

            captured.warnings.length = 0;
            var wrapped = $H.deprecate(function(x, y) {
                return this.base + x + y;
            }, 'oldMethod', 'Use newMethod.');

            expect(wrapped.call({base: 10}, 5, 2), 'preserves context, arguments, and return value').toBe(17);
            expect(captured.warnings.length === 1 && captured.warnings[0].indexOf('DEPRECATED METHOD: oldMethod') !== -1, 'logs via console.warn').toBeTruthy();

            if (window.console) {
                window.console.warn = null;
                expect(wrapped.call({base: 1}, 2, 3), 'works when console.warn is unavailable').toBe(6);
                expect(captured.logs.length === 1 && captured.logs[0].indexOf('DEPRECATED METHOD: oldMethod') !== -1, 'falls back to console.log').toBeTruthy();
            }
        });
    });

    it('addEventListeners/removeEventListeners bind, unbind, default to false, and forward explicit options', function() {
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
        expect(count, 'binds and unbinds multiple space-delimited events').toBe(2);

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
        expect(added.map(function(e) { return e.opts; }), 'addEventListeners defaults to false').toEqual([false, false, false, false]);
        expect(removed.map(function(e) { return e.opts; }), 'removeEventListeners defaults to false').toEqual([false, false, false, false]);

        added = [];
        removed = [];
        $H.addEventListeners(fakeTarget, 'touchstart touchmove', noop, {passive: false});
        $H.removeEventListeners(fakeTarget, 'touchstart touchmove', noop, {passive: false});
        expect(added[0].opts, 'explicit {passive: false} forwarded on addEventListeners').toEqual({passive: false});
        expect(removed[0].opts, 'explicit {passive: false} forwarded on removeEventListeners').toEqual({passive: false});

        var onWindowTouchMove = function(ev) {
            ev.preventDefault();
        };
        $H.addEventListeners(window, 'touchmove', onWindowTouchMove, {passive: false});
        try {
            var ev = document.createEvent('Event');
            ev.initEvent('touchmove', true, true);
            window.dispatchEvent(ev);
            expect(ev.defaultPrevented, 'explicit non-passive window touchmove listener can call preventDefault()').toBe(true);
        } finally {
            $H.removeEventListeners(window, 'touchmove', onWindowTouchMove, {passive: false});
        }
    });

    it('setTimeoutContext binds context and returns clearable timer id', function() {
        expect.assertions(2);
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        try {
            var ctx = {marker: 'bound'};
            var cancelledCalled = false;
            var boundThis = null;

            var cancelledId = $H.setTimeoutContext(function() {
                cancelledCalled = true;
            }, 10, ctx);
            clearTimeout(cancelledId);

            $H.setTimeoutContext(function() {
                boundThis = this;
            }, 25, ctx);

            vi.advanceTimersByTime(25);
            expect(boundThis, 'callback executes with bound context').toBe(ctx);
            expect(cancelledCalled, 'returned timer id can be cancelled with clearTimeout').toBe(false);
        } finally {
            vi.useRealTimers();
        }
    });

    it('invokeArrayArg dispatches method per item only for arrays', function() {
        var seen = [];
        var ctx = {
            collect: function(item) {
                seen.push(this === ctx ? item : 'wrong-context');
            }
        };

        expect($H.invokeArrayArg(['a', 'b', 'c'], 'collect', ctx), 'returns true for array').toBe(true);
        expect(seen, 'invokes named method on context for each array element').toEqual(['a', 'b', 'c']);

        seen = [];
        expect($H.invokeArrayArg([], 'collect', ctx), 'returns true for empty array').toBe(true);
        expect(seen, 'does not invoke method for empty array').toEqual([]);

        expect($H.invokeArrayArg('single', 'collect', ctx), 'returns false for non-array string').toBe(false);
        expect($H.invokeArrayArg({length: 1, 0: 'x'}, 'collect', ctx), 'returns false for array-like object').toBe(false);
        expect(seen, 'does not invoke method for non-array argument').toEqual([]);
    });

    it('hasParent handles DOM trees, window, detached nodes, Shadow DOM, and assignedSlot', function() {
        var root = document.createElement('div');
        var mid = document.createElement('div');
        var leaf = document.createElement('span');
        var detached = document.createElement('div');
        root.appendChild(mid);
        mid.appendChild(leaf);
        document.body.appendChild(root);

        try {
            expect($H.hasParent(root, root), 'returns true when node equals parent').toBe(true);
            expect($H.hasParent(leaf, root), 'returns true for deeply nested descendant').toBe(true);
            expect($H.hasParent(root, leaf), 'returns false when reversed').toBe(false);
            expect($H.hasParent(detached, root), 'returns false for unrelated node').toBe(false);
            expect($H.hasParent(null, root), 'returns false for null node').toBe(false);

            expect($H.hasParent(root, window), 'attached DOM element has window as parent').toBe(true);
            expect($H.hasParent(document, window), 'document has window as parent').toBe(true);
            expect($H.hasParent(window, window), 'window matches itself').toBe(true);
            expect($H.hasParent(detached, window), 'detached element does not match window').toBe(false);

            // Detached <a> has a string .host property and must never falsely match
            var detachedAnchor = document.createElement('a');
            detachedAnchor.href = 'https://example.com/';
            expect($H.hasParent(detachedAnchor, 'example.com'), 'detached anchor .host string does not falsely match').toBe(false);

            // Window named-access DOM clobbering (<div id="parentNode"> / <div id="assignedSlot">) must not loop infinitely
            var clobberParentDiv = document.createElement('div');
            clobberParentDiv.id = 'parentNode';
            var clobberSlotDiv = document.createElement('div');
            clobberSlotDiv.id = 'assignedSlot';
            document.body.appendChild(clobberParentDiv);
            document.body.appendChild(clobberSlotDiv);
            try {
                expect($H.hasParent(document.body, root), 'hasParent terminates on Window despite #parentNode/#assignedSlot elements').toBe(false);
                expect($H.hasParent(window, root), 'hasParent(window, element) returns false without looping').toBe(false);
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

                expect($H.hasParent(shadowLeaf, wrapper), 'finds ancestor inside same ShadowRoot').toBe(true);
                expect($H.hasParent(shadowLeaf, host), 'crosses ShadowRoot to shadow host').toBe(true);
                expect($H.hasParent(shadowLeaf, outer), 'crosses ShadowRoot to outer ancestor').toBe(true);
                expect($H.hasParent(slottedChild, wrapper), 'slotted child has shadow wrapper as composed parent').toBe(true);
                expect($H.hasParent(grandChild, wrapper), 'descendant of slotted child has shadow wrapper as composed parent').toBe(true);
                expect($H.hasParent(slottedChild, slot), 'slotted child has slot element as composed parent').toBe(true);
                expect($H.hasParent(slottedChild, host), 'slotted child still has shadow host as parent').toBe(true);
                expect($H.hasParent(slottedChild, outer), 'slotted child still has outer light-DOM ancestor as parent').toBe(true);
                expect($H.hasParent(slottedChild, unrelated), 'slotted child does not match unrelated element').toBe(false);
            }
        } finally {
            document.body.removeChild(root);
        }
    });

    it('getWindowForElement resolves window for elements, document, and cross-realm window', function() {
        var div = document.createElement('div');
        expect($H.getWindowForElement(div), 'returns window for DOM element').toBe(window);
        expect($H.getWindowForElement(document), 'returns window for document').toBe(window);

        var fakeIframeWin = {};
        fakeIframeWin.window = fakeIframeWin;
        expect($H.getWindowForElement(fakeIframeWin), 'returns self-referential cross-realm window directly').toBe(fakeIframeWin);
    });

    it('getDirection handles cardinal, diagonal, and zero inputs', function() {
        expect($H.getDirection(0, 0), 'zero movement returns DIRECTION_NONE').toBe(Hammer.DIRECTION_NONE);
        expect($H.getDirection(50, 50), 'positive 45-degree diagonal returns DIRECTION_RIGHT').toBe(Hammer.DIRECTION_RIGHT);
        expect($H.getDirection(-50, -50), 'negative 45-degree diagonal returns DIRECTION_LEFT').toBe(Hammer.DIRECTION_LEFT);
        expect($H.getDirection(50, -50), 'positive x / negative y diagonal returns DIRECTION_RIGHT').toBe(Hammer.DIRECTION_RIGHT);
        expect($H.getDirection(-50, 50), 'negative x / positive y diagonal returns DIRECTION_LEFT').toBe(Hammer.DIRECTION_LEFT);
        expect($H.getDirection(10, 50), 'mostly downward movement returns DIRECTION_DOWN').toBe(Hammer.DIRECTION_DOWN);
        expect($H.getDirection(10, -50), 'mostly upward movement returns DIRECTION_UP').toBe(Hammer.DIRECTION_UP);
    });

    it('getCenter preserves sub-pixel precision for single and multi-pointer inputs', function() {
        var singleCenter = $H.getCenter([{clientX: 10.25, clientY: 20.75}]);
        expect(singleCenter.x, 'single-pointer center.x preserves sub-pixel precision').toBe(10.25);
        expect(singleCenter.y, 'single-pointer center.y preserves sub-pixel precision').toBe(20.75);

        var multiCenter = $H.getCenter([
            {clientX: 10.5, clientY: 20.25},
            {clientX: 11.0, clientY: 21.25}
        ]);
        expect(multiCenter.x, 'multi-pointer center.x preserves sub-pixel precision').toBe(10.75);
        expect(multiCenter.y, 'multi-pointer center.y preserves sub-pixel precision').toBe(20.75);
    });

    it('base prototypes preserve their own constructor property', function() {
        expect(Hammer.Recognizer.prototype.constructor, 'Recognizer.prototype.constructor is Hammer.Recognizer').toBe(Hammer.Recognizer);
        expect((new Hammer.Recognizer()).constructor, 'Recognizer instance constructor is Hammer.Recognizer').toBe(Hammer.Recognizer);
        expect(Hammer.Manager.prototype.constructor, 'Manager.prototype.constructor is Hammer.Manager').toBe(Hammer.Manager);
        expect(Hammer.Input.prototype.constructor, 'Input.prototype.constructor is Hammer.Input').toBe(Hammer.Input);
        expect(Hammer.TouchAction.prototype.constructor, 'TouchAction.prototype.constructor is Hammer.TouchAction').toBe(Hammer.TouchAction);
        var detachedDoc = document.implementation.createHTMLDocument('');
        expect($H.getWindowForElement(detachedDoc.createElement('div')), 'detached HTMLDocument (defaultView === null) falls back to global window').toBe(window);
        expect($H.toKebabCase('webkitUserSelect')).toBe('-webkit-user-select');
        expect($H.toKebabCase('touchAction')).toBe('touch-action');
        expect($H.normalizeAngle(190)).toBe(-170);
        expect($H.normalizeAngle(-190)).toBe(170);
        expect($H.normalizeAngle(180)).toBe(180);
    });
});
