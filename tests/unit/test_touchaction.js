(function() {
    var el, manager;

    function expectedPanAction(axis) {
        var compound = axis + ' pinch-zoom';
        var supportsCompound = $H.NATIVE_TOUCH_ACTION && window.CSS && window.CSS.supports &&
            window.CSS.supports('touch-action', compound);
        return supportsCompound ? compound : axis;
    }

    function preventDefaultWith(mgr, overrides) {
        var ev = utils.createSrcEvent();
        mgr.touchAction.preventDefaults($H.assign({
            srcEvent: ev,
            offsetDirection: Hammer.DIRECTION_RIGHT,
            pointers: [{}],
            distance: 30,
            deltaTime: 50
        }, overrides));
        return ev.prevented;
    }

    function withTouchActionMap(overrides, fn) {
        var map = $H.TOUCH_ACTION_MAP;
        var keys = Object.keys(overrides);
        var saved = {};
        var i, key;
        if (map) {
            for (i = 0; i < keys.length; i++) {
                key = keys[i];
                saved[key] = Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
                map[key] = overrides[key];
            }
        }
        try {
            return fn(map);
        } finally {
            if (map) {
                for (i = 0; i < keys.length; i++) {
                    key = keys[i];
                    if (saved[key] === undefined) {
                        delete map[key];
                    } else {
                        map[key] = saved[key];
                    }
                }
            }
        }
    }

    QUnit.module('TouchAction', {
        beforeEach: function() {
            el = utils.createHitArea();
        },
        afterEach: function() {
            if (manager) {
                manager.destroy();
                manager = null;
            }
        }
    });

    QUnit.test('cleanTouchActions normalizes combined values, precedence, and token boundaries', function(assert) {
        assert.equal($H.cleanTouchActions('none'), 'none', 'none stays none');
        assert.equal($H.cleanTouchActions('pan-x none auto'), 'none', 'none takes precedence');
        assert.equal($H.cleanTouchActions('pan-x pan-y'), 'none', 'pan-x + pan-y collapses to none');
        assert.equal($H.cleanTouchActions('pan-x auto'), expectedPanAction('pan-x'), 'pan-x preserves pinch-zoom when supported');
        assert.equal($H.cleanTouchActions('pan-y auto'), expectedPanAction('pan-y'), 'pan-y preserves pinch-zoom when supported');
        assert.equal($H.cleanTouchActions('manipulation auto'), 'manipulation', 'manipulation preserved when no pan/none');
        assert.equal($H.cleanTouchActions('pinch-zoom auto'), 'pinch-zoom', 'pinch-zoom preserved when no pan/none/manipulation');
        assert.equal($H.cleanTouchActions('manipulation pinch-zoom'), 'pinch-zoom', 'pinch-zoom takes precedence over manipulation');
        assert.equal($H.cleanTouchActions('pinch-zoom manipulation'), 'pinch-zoom', 'pinch-zoom takes precedence regardless of order');
        assert.equal($H.cleanTouchActions('auto'), 'auto', 'auto stays auto');
        assert.equal($H.cleanTouchActions(''), 'auto', 'empty string defaults to auto');
        assert.equal($H.cleanTouchActions('nonexistent'), 'auto', 'token matching does not treat "nonexistent" as "none"');
    });

    QUnit.test('TouchAction.compute calculates expected value from enabled recognizers', function(assert) {
        var expectedPanX = expectedPanAction('pan-x');
        var expectedPanY = expectedPanAction('pan-y');

        manager = new Hammer.Manager(el, {recognizers: []});
        assert.equal(manager.touchAction.actions, 'auto', 'no recognizers computes auto');

        manager.add(new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL}));
        assert.equal(manager.touchAction.actions, expectedPanY, 'horizontal pan computes pan-y (+ pinch-zoom when supported)');

        manager.add(new Hammer.Pan({direction: Hammer.DIRECTION_VERTICAL}));
        assert.equal(manager.touchAction.actions, expectedPanX, 'vertical pan replaces horizontal and computes pan-x (+ pinch-zoom when supported)');

        manager.add(new Hammer.Swipe({direction: Hammer.DIRECTION_HORIZONTAL}));
        assert.equal(manager.touchAction.actions, 'none', 'vertical pan + horizontal swipe computes none');

        manager.remove('pan');
        assert.equal(manager.touchAction.actions, expectedPanY, 'removing pan leaves horizontal swipe -> pan-y (+ pinch-zoom when supported)');

        manager.remove('swipe');
        manager.add(new Hammer.Press());
        assert.equal(manager.touchAction.actions, 'auto', 'press recognizer computes auto');

        manager.add(new Hammer.Rotate({enable: false}));
        assert.equal(manager.touchAction.actions, 'auto', 'disabled rotate recognizer is ignored in compute');

        manager.get('rotate').set({enable: true});
        manager.touchAction.update();
        assert.equal(manager.touchAction.actions, 'none', 'enabled rotate recognizer computes none');

        manager.remove('rotate');
        manager.add(new Hammer.Pinch({enable: true}));
        assert.equal(manager.touchAction.actions, 'none', 'enabled pinch recognizer computes none');
    });

    QUnit.test('Manager.destroy restores original inline touch-action style', function(assert) {
        if ($H.NATIVE_TOUCH_ACTION) {
            // 1. No initial inline touch-action -> restored to empty string after multiple updates
            el.style[$H.PREFIXED_TOUCH_ACTION] = '';
            manager = new Hammer(el);
            assert.ok(el.style[$H.PREFIXED_TOUCH_ACTION] !== '', 'Hammer sets inline touch-action');
            manager.set({touchAction: 'none'});
            manager.destroy();
            assert.equal(el.style[$H.PREFIXED_TOUCH_ACTION], '', 'destroy() clears inline touch-action when originally unset');
            manager.destroy();
            assert.equal(el.style[$H.PREFIXED_TOUCH_ACTION], '', 'calling destroy() twice preserves restored touch-action');

            // 2. Existing inline touch-action -> restored to original value
            el.style[$H.PREFIXED_TOUCH_ACTION] = 'manipulation';
            manager = new Hammer.Manager(el, {
                recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_ALL}]]
            });
            assert.equal(el.style[$H.PREFIXED_TOUCH_ACTION], 'none', 'Hammer overrides inline touch-action while active');
            manager.destroy();
            assert.equal(el.style[$H.PREFIXED_TOUCH_ACTION], 'manipulation', 'destroy() restores previous inline touch-action');
            manager = null;
        } else {
            assert.ok(true, 'native touch-action not supported in environment');
        }
    });

    QUnit.test('TouchAction.preventDefaults enforces polyfill rules when native touch-action is unavailable', function(assert) {
        withTouchActionMap({
            none: false,
            'pan-x': false,
            'pan-y': false,
            'pan-x pan-y': false
        }, function() {
            manager = new Hammer.Manager(el, {recognizers: [], touchAction: 'none'});

            // 1. touchAction: none skips tap-like input (1 pointer, distance < 2, deltaTime < 250)
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_NONE, distance: 1}), false, 'touchAction none allows short tap without preventDefault');

            // 2. touchAction: none prevents once distance >= 2
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_RIGHT, distance: 10}), true, 'touchAction none prevents default when moving');
            assert.equal(manager.session.prevented, true, 'session.prevented flag set');

            // 3. Subsequent events in same session always preventDefault
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_NONE, distance: 0, deltaTime: 10}), true, 'subsequent events in prevented session call preventDefault');

            // 4. pan-x pan-y allows all scrolling (never prevents)
            manager.session = {};
            manager.touchAction.set('pan-x pan-y');
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_RIGHT}), false, 'pan-x pan-y does not prevent default');

            // 5. pan-y prevents horizontal gestures, allows vertical
            manager.session = {};
            manager.touchAction.set('pan-y');
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_DOWN}), false, 'pan-y allows vertical scrolling');
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_LEFT}), true, 'pan-y prevents horizontal movement');

            // 6. pan-x prevents vertical gestures, allows horizontal
            manager.session = {};
            manager.touchAction.set('pan-x');
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_RIGHT}), false, 'pan-x allows horizontal scrolling');
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_UP}), true, 'pan-x prevents vertical movement');
        });
    });

    QUnit.test('TouchAction skips preventDefault on non-cancelable events', function(assert) {
        assert.expect(5);

        manager = new Hammer(el, {touchAction: 'none'});
        var preventCalls = 0;
        var nonCancelableEvent = {
            cancelable: false,
            preventDefault: function() {
                preventCalls++;
            }
        };

        manager.touchAction.preventSrc(nonCancelableEvent);
        assert.equal(preventCalls, 0, 'preventSrc skips preventDefault when cancelable is false');
        assert.ok(!manager.session.prevented, 'session.prevented is not set when event is non-cancelable');

        manager.session.prevented = true;
        manager.touchAction.preventDefaults({
            pointers: [{clientX: 80, clientY: 50}],
            distance: 30,
            deltaTime: 300,
            offsetDirection: Hammer.DIRECTION_RIGHT,
            srcEvent: nonCancelableEvent
        });
        assert.equal(preventCalls, 0, 'preventDefaults skips preventDefault when cancelable is false');

        manager.session.prevented = false;
        manager.touchAction.preventSrc({
            cancelable: true,
            preventDefault: function() {
                preventCalls++;
            }
        });
        assert.equal(preventCalls, 1, 'preventSrc calls preventDefault when cancelable is true');

        manager.touchAction.preventSrc({
            preventDefault: function() {
                preventCalls++;
            }
        });
        assert.equal(preventCalls, 2, 'preventSrc still calls preventDefault when cancelable is undefined');
    });

    QUnit.test('normalizeTouchAction and TouchAction.set handle whitespace/case and invalid values', function(assert) {
        assert.strictEqual($H.normalizeTouchAction('  PAN-Y   PINCH-ZOOM '), 'pan-y pinch-zoom', 'normalizeTouchAction trims, lowercases, and collapses whitespace');
        assert.strictEqual($H.supportsTouchAction(''), false, 'supportsTouchAction returns false for empty string');

        manager = new Hammer.Manager(el, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL}]],
            touchAction: ' COMPUTE '
        });
        assert.equal(manager.touchAction.actions, expectedPanAction('pan-y'), 'padded uppercase COMPUTE triggers touchAction.compute()');

        manager.set({touchAction: ' PAN-X '});
        assert.equal(manager.touchAction.actions, 'pan-x', 'explicit pan-x stored normalized without adding pinch-zoom');
        if ($H.NATIVE_TOUCH_ACTION) {
            assert.equal(el.style[$H.PREFIXED_TOUCH_ACTION], 'pan-x', 'native CSS touch-action applied for uppercase/padded value');
        }

        manager.set({touchAction: 'pan-y   pinch-zoom'});
        assert.equal(manager.touchAction.actions, 'pan-y pinch-zoom', 'multiple internal spaces collapsed to single space');

        // Switching from a native touch-action to an invalid value restores original inline style
        manager.set({touchAction: 'none'});
        if ($H.NATIVE_TOUCH_ACTION) {
            assert.equal(el.style[$H.PREFIXED_TOUCH_ACTION], 'none', 'native "none" applied');
        }
        manager.set({touchAction: 'not-a-valid-touch-action'});
        assert.strictEqual(manager.touchAction.appliedNative, false, 'appliedNative false after invalid touchAction');
        if ($H.NATIVE_TOUCH_ACTION) {
            assert.equal(el.style[$H.PREFIXED_TOUCH_ACTION], '', 'invalid touch-action value clears stale native inline style');
        }
    });

    QUnit.test('TouchAction supports pinch-zoom, compound CSS.supports values, and graceful pan-y fallback', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: [], touchAction: 'pinch-zoom'});
        assert.equal(manager.touchAction.actions, 'pinch-zoom', 'pinch-zoom action stored');
        if ($H.NATIVE_TOUCH_ACTION && window.CSS && window.CSS.supports('touch-action', 'pinch-zoom')) {
            assert.equal(el.style[$H.PREFIXED_TOUCH_ACTION], 'pinch-zoom', 'native CSS touch-action applied for pinch-zoom');
        }

        manager.set({touchAction: 'pan-y pinch-zoom'});
        if ($H.NATIVE_TOUCH_ACTION && window.CSS && window.CSS.supports('touch-action', 'pan-y pinch-zoom')) {
            assert.equal(el.style[$H.PREFIXED_TOUCH_ACTION], 'pan-y pinch-zoom', 'native CSS touch-action applied for pan-y pinch-zoom');
        }

        // Fallback to plain pan-y when browser lacks pan-y pinch-zoom support
        withTouchActionMap({'pan-y pinch-zoom': false}, function() {
            assert.equal($H.cleanTouchActions('pan-y'), 'pan-y', 'cleanTouchActions falls back to pan-y when pan-y pinch-zoom is unsupported');
        });
    });

    QUnit.test('TouchAction JS polyfill handles unsupported compound values and pinch-zoom', function(assert) {
        withTouchActionMap({
            'pan-y': true,
            'pan-y pinch-zoom': false,
            'pinch-zoom': false
        }, function() {
            // 1. Unsupported compound "pan-y pinch-zoom" runs JS polyfill even when plain "pan-y" is supported
            manager = new Hammer.Manager(el, {recognizers: [], touchAction: 'pan-y pinch-zoom'});
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_RIGHT}), true, 'polyfill prevents 1-finger horizontal scroll for unsupported compound "pan-y pinch-zoom"');
            manager.session = {};
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_DOWN}), false, 'polyfill still allows vertical scroll for "pan-y pinch-zoom"');
            manager.session = {};
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_RIGHT, pointers: [{}, {}]}), false, 'polyfill allows 2-finger pinch-zoom for "pan-y pinch-zoom"');

            // 2. Unsupported "pinch-zoom" blocks single-pointer panning but allows 2-pointer pinch and short taps
            manager.session = {};
            manager.touchAction.set('none');
            manager.touchAction.set('pinch-zoom');
            assert.strictEqual(manager.touchAction.appliedNative, false, 'appliedNative false for unsupported pinch-zoom');
            if ($H.NATIVE_TOUCH_ACTION) {
                assert.equal(el.style[$H.PREFIXED_TOUCH_ACTION], '', 'stale native "none" cleared when falling back to JS polyfill');
            }

            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_NONE, distance: 1}), false, 'pinch-zoom polyfill allows short 1-pointer tap');
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_DOWN, distance: 25}), true, 'pinch-zoom polyfill prevents single-pointer panning');

            manager.session = {};
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_DOWN, pointers: [{}, {}], distance: 25}), false, 'pinch-zoom polyfill allows 2-pointer pinch');
        });
    });

    QUnit.test('TouchAction.preventDefaults exits early when native touch-action supports current value', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: [], touchAction: 'none'});
        if ($H.TOUCH_ACTION_MAP && $H.TOUCH_ACTION_MAP.none) {
            var directionReads = 0;
            var input = {
                srcEvent: utils.createSrcEvent(),
                pointers: [{}],
                distance: 30,
                deltaTime: 50
            };
            Object.defineProperty(input, 'offsetDirection', {
                get: function() {
                    directionReads++;
                    return Hammer.DIRECTION_RIGHT;
                }
            });
            manager.touchAction.preventDefaults(input);
            assert.equal(directionReads, 0, 'skips polyfill checks when native touch-action supports value');
        } else {
            assert.ok(true, 'native touch-action not supported in environment');
        }
    });

    QUnit.test('TouchAction falls back to JS preventDefault when element has no style (document/window)', function(assert) {
        // 1. document with touchAction: 'none'
        var docMgr = new Hammer.Manager(document, {recognizers: [], touchAction: 'none'});
        try {
            assert.strictEqual(docMgr.touchAction.appliedNative, false, 'appliedNative is false for document target');
            assert.equal(preventDefaultWith(docMgr, {offsetDirection: Hammer.DIRECTION_RIGHT}), true, 'document target with touchAction "none" uses JS preventDefault polyfill');
        } finally {
            docMgr.destroy();
        }

        // 2. window with touchAction: 'pan-y'
        var winMgr = new Hammer.Manager(window, {recognizers: [], touchAction: 'pan-y'});
        try {
            assert.strictEqual(winMgr.touchAction.appliedNative, false, 'appliedNative is false for window target');
            assert.equal(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_RIGHT}), true, 'window target with touchAction "pan-y" prevents horizontal drag');

            winMgr.session = {};
            assert.equal(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_DOWN}), false, 'window target with touchAction "pan-y" allows vertical drag');
        } finally {
            winMgr.destroy();
        }
    });

    QUnit.test('Touch listener passiveness stays synced with resolved TouchAction across init, add, set, and TouchMouseInput', function(assert) {
        function PinchZoomOnlyRecognizer() {
            Hammer.Recognizer.apply(this, arguments);
        }
        Hammer.inherit(PinchZoomOnlyRecognizer, Hammer.Recognizer, {
            getTouchAction: function() {
                return ['pinch-zoom'];
            }
        });

        withTouchActionMap({'pinch-zoom': false}, function() {
            // 1. compute resolving to unsupported pinch-zoom binds non-passive touch listeners
            manager = new Hammer.Manager(el, {
                inputClass: Hammer.TouchInput,
                recognizers: [[PinchZoomOnlyRecognizer]]
            });
            assert.strictEqual(manager.touchAction.appliedNative, false, 'unsupported pinch-zoom falls back to JS polyfill');
            assert.deepEqual(manager.input._touchOpts, {passive: false}, 'compute -> unsupported pinch-zoom binds {passive: false}');
            manager.destroy();
            manager = null;

            // 2. document with Tap under default compute resolves to manipulation -> passive listeners
            var docMgr = new Hammer.Manager(document, {
                inputClass: Hammer.TouchInput,
                recognizers: [[Hammer.Tap]]
            });
            try {
                assert.equal(docMgr.touchAction.actions, 'manipulation', 'document Tap computes manipulation');
                assert.deepEqual(docMgr.input._touchOpts, {passive: true}, 'document Tap binds {passive: true}');

                docMgr.add(new Hammer.Pan());
                assert.deepEqual(docMgr.input._touchOpts, {passive: false}, 'adding Pan on document auto-rebinds to {passive: false}');

                docMgr.touchAction.set('auto');
                assert.deepEqual(docMgr.input._touchOpts, {passive: true}, 'direct touchAction.set("auto") auto-rebinds to {passive: true}');
            } finally {
                docMgr.destroy();
            }

            // 3. TouchMouseInput passive rebind preserves lastTouches dedup history
            var winTm = new Hammer.Manager(window, {
                inputClass: Hammer.TouchMouseInput,
                touchAction: 'auto',
                recognizers: [[Hammer.Tap]]
            });
            try {
                winTm.input.lastTouches.push({x: 50, y: 50, t: Date.now()});
                winTm.set({touchAction: 'none'});
                assert.deepEqual(winTm.input.touch._touchOpts, {passive: false}, 'TouchMouseInput child touch rebound to {passive: false}');
                assert.equal(winTm.input.lastTouches.length, 1, 'TouchMouseInput passive rebind preserves lastTouches dedup history');
            } finally {
                winTm.destroy();
            }
        });
    });

    QUnit.test('pinch-zoom precedes pan-x/pan-y, multi-pointer Tap uses none, disable restores touch-action, and WebKit rAF flushes dynamic changes', function(assert) {
        // 1. pinch-zoom takes precedence over pan-y when native pinch-zoom is supported
        withTouchActionMap({'pinch-zoom': true, 'pan-y pinch-zoom': true}, function() {
            assert.equal($H.cleanTouchActions('pan-y pinch-zoom'), 'pinch-zoom', 'pinch-zoom takes precedence over pan-y when supported');
        });

        // 2. Multi-pointer Tap computes touch-action: none while 1-pointer Tap computes manipulation
        manager = new Hammer.Manager(el, {recognizers: [[Hammer.Tap, {pointers: 1}]]});
        assert.equal(manager.touchAction.actions, 'manipulation', '1-pointer Tap computes manipulation');
        manager.get('tap').set({pointers: 2});
        assert.equal(manager.touchAction.actions, 'none', '2-pointer Tap computes none to prevent native pinch-zoom');

        // 3. Disabling Manager restores inline touch-action and keeps touch listeners passive
        var taProp = $H.PREFIXED_TOUCH_ACTION;
        manager.destroy();
        if (taProp) {
            el.style.setProperty('touch-action', 'pan-x', 'important');
        }
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchInput,
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_ALL}]]
        });
        if (taProp) {
            assert.equal(el.style.getPropertyValue('touch-action'), 'none', 'enabled Manager applies touch-action: none');
        }
        manager.set({enable: false});
        assert.equal(manager.touchAction.actions, '', 'disabled Manager clears resolved touchAction');
        assert.strictEqual(manager.touchAction.appliedNative, false, 'disabled Manager clears appliedNative');
        assert.deepEqual(manager.input._touchOpts, {passive: true}, 'disabled Manager keeps touch listeners passive');
        if (taProp) {
            assert.equal(el.style.getPropertyValue('touch-action'), 'pan-x', 'disabled Manager restores original touch-action value');
            assert.equal(el.style.getPropertyPriority('touch-action'), 'important', 'disabled Manager preserves original !important priority');
        }
        manager.set({enable: true});
        if (taProp) {
            assert.equal(el.style.getPropertyValue('touch-action'), 'none', 're-enabling Manager re-applies touch-action: none');
        }
        manager.destroy();
        manager = null;
        if (taProp) {
            el.style.removeProperty('touch-action');
        }

        // 4. iOS WebKit rAF event-region flush scheduled on dynamic post-init change and cancelled on destroy()
        var origCssSupports = window.CSS && window.CSS.supports;
        var origRaf = window.requestAnimationFrame;
        var origCancelRaf = window.cancelAnimationFrame;
        var rafCalls = [];
        var cancelledIds = [];
        if (window.CSS && origCssSupports) {
            window.CSS.supports = function(prop, val) {
                if (prop === '-webkit-touch-callout') {
                    return true;
                }
                return origCssSupports.call(window.CSS, prop, val);
            };
        }
        window.requestAnimationFrame = function(cb) {
            rafCalls.push(cb);
            return rafCalls.length;
        };
        window.cancelAnimationFrame = function(id) {
            cancelledIds.push(id);
        };
        try {
            manager = new Hammer.Manager(el, {recognizers: [[Hammer.Tap]]});
            assert.equal(rafCalls.length, 0, 'constructor touch-action write does not schedule extra rAF');
            manager.set({touchAction: 'none'});
            if (window.CSS && origCssSupports && taProp) {
                assert.equal(rafCalls.length, 1, 'dynamic post-init touch-action change schedules coalesced WebKit rAF');
                manager.set({touchAction: 'auto'});
                assert.equal(rafCalls.length, 1, 'second change in same frame coalesces into pending rAF');
                manager.destroy();
                manager = null;
                assert.deepEqual(cancelledIds, [1], 'destroy() cancels pending WebKit touch-action rAF');
            } else {
                assert.ok(true, 'CSS.supports unavailable');
            }
        } finally {
            if (window.CSS && origCssSupports) {
                window.CSS.supports = origCssSupports;
            }
            window.requestAnimationFrame = origRaf;
            window.cancelAnimationFrame = origCancelRaf;
        }
    });
})();
