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
        manager = new Hammer.Manager(el, {recognizers: [], touchAction: 'none'});

        var map = $H.TOUCH_ACTION_MAP;
        var origMap = map ? {
            none: map.none,
            'pan-x': map['pan-x'],
            'pan-y': map['pan-y'],
            'pan-x pan-y': map['pan-x pan-y']
        } : null;

        try {
            if (map) {
                map.none = false;
                map['pan-x'] = false;
                map['pan-y'] = false;
                map['pan-x pan-y'] = false;
            }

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
        } finally {
            if (map && origMap) {
                map.none = origMap.none;
                map['pan-x'] = origMap['pan-x'];
                map['pan-y'] = origMap['pan-y'];
                if (origMap['pan-x pan-y'] === undefined) {
                    delete map['pan-x pan-y'];
                } else {
                    map['pan-x pan-y'] = origMap['pan-x pan-y'];
                }
            }
        }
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

    QUnit.test('TouchAction.set normalizes whitespace/case, ignores non-strings, and restores style on invalid values', function(assert) {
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

        manager.touchAction.set(null);
        manager.touchAction.set(undefined);
        assert.equal(manager.touchAction.actions, 'pan-y pinch-zoom', 'non-string set() values safely ignored');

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
        var map = $H.TOUCH_ACTION_MAP;
        var origVal = map ? map['pan-y pinch-zoom'] : undefined;
        try {
            if (map) {
                map['pan-y pinch-zoom'] = false;
            }
            assert.equal($H.cleanTouchActions('pan-y'), 'pan-y', 'cleanTouchActions falls back to pan-y when pan-y pinch-zoom is unsupported');
        } finally {
            if (map) {
                if (origVal === undefined) {
                    delete map['pan-y pinch-zoom'];
                } else {
                    map['pan-y pinch-zoom'] = origVal;
                }
            }
        }
    });

    QUnit.test('TouchAction JS polyfill handles unsupported compound values and pinch-zoom', function(assert) {
        var map = $H.TOUCH_ACTION_MAP;
        var origCompound = map ? map['pan-y pinch-zoom'] : undefined;
        var origPanY = map ? map['pan-y'] : undefined;
        var origPinch = map ? map['pinch-zoom'] : undefined;

        try {
            // 1. Unsupported compound "pan-y pinch-zoom" runs JS polyfill even when plain "pan-y" is supported
            if (map) {
                map['pan-y'] = true;
                map['pan-y pinch-zoom'] = false;
            }
            manager = new Hammer.Manager(el, {recognizers: [], touchAction: 'pan-y pinch-zoom'});
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_RIGHT}), true, 'polyfill prevents horizontal scroll for unsupported compound "pan-y pinch-zoom"');
            manager.session = {};
            assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_DOWN}), false, 'polyfill still allows vertical scroll for "pan-y pinch-zoom"');

            // 2. Unsupported "pinch-zoom" blocks single-pointer panning but allows 2-pointer pinch and short taps
            if (map) {
                map['pinch-zoom'] = false;
            }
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
        } finally {
            if (map) {
                map['pan-y'] = origPanY;
                if (origCompound === undefined) {
                    delete map['pan-y pinch-zoom'];
                } else {
                    map['pan-y pinch-zoom'] = origCompound;
                }
                if (origPinch === undefined) {
                    delete map['pinch-zoom'];
                } else {
                    map['pinch-zoom'] = origPinch;
                }
            }
        }
    });

    QUnit.test('supportsTouchAction allowlists cache keys, validates tokens, rejects prototype keys, and guards clobbered CSS.supports', function(assert) {
        var map = $H.TOUCH_ACTION_MAP;

        assert.strictEqual($H.supportsTouchAction(''), false, 'empty string returns false');
        assert.strictEqual($H.supportsTouchAction(null), false, 'null returns false');
        assert.strictEqual($H.supportsTouchAction(123), false, 'non-string returns false');
        assert.strictEqual($H.supportsTouchAction('pan-x pan-y pinch-zoom manipulation'), false, 'more than 3 tokens rejected');
        assert.strictEqual($H.supportsTouchAction('constructor'), false, 'supportsTouchAction("constructor") returns false');
        assert.strictEqual($H.supportsTouchAction('toString'), false, 'supportsTouchAction("toString") returns false');
        assert.strictEqual($H.supportsTouchAction('var(--x)'), false, 'var(--x) rejected by touch-action allowlist');
        assert.strictEqual($H.supportsTouchAction('inherit'), false, 'inherit rejected by touch-action allowlist');
        assert.strictEqual($H.supportsTouchAction('arbitrary-untrusted-value'), false, 'arbitrary string rejected');

        assert.strictEqual($H.isValidTouchActionValue(''), false, 'isValidTouchActionValue rejects empty string');
        assert.strictEqual($H.isValidTouchActionValue(null), false, 'isValidTouchActionValue rejects non-string');
        assert.strictEqual($H.isValidTouchActionValue('pan-x pan-y pinch-zoom auto'), false, 'isValidTouchActionValue rejects >3 tokens');
        assert.strictEqual($H.isValidTouchActionValue('pan-left pan-up'), true, 'isValidTouchActionValue accepts directional pan tokens');

        if (map) {
            assert.strictEqual('arbitrary-untrusted-value' in map, false, 'arbitrary string is never cached in TOUCH_ACTION_MAP');
            assert.strictEqual('var(--x)' in map, false, 'var(--x) is never cached in TOUCH_ACTION_MAP');
        }

        var origCssSupports = window.CSS && window.CSS.supports;
        try {
            if (map && window.CSS) {
                delete map['pan-left'];
                window.CSS.supports = 'clobbered';
                assert.strictEqual($H.supportsTouchAction('pan-left'), false, 'non-function window.CSS.supports handled safely');
                delete map['pan-left'];
            }
        } finally {
            if (window.CSS) {
                window.CSS.supports = origCssSupports;
            }
        }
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

    QUnit.test('TouchAction initializes actions and appliedNative safely when constructed with non-string value', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: [], touchAction: null});
        assert.strictEqual(manager.touchAction.actions, '', 'non-string initial touchAction initializes actions to empty string');
        assert.strictEqual(manager.touchAction.appliedNative, false, 'non-string initial touchAction initializes appliedNative to false');
        assert.equal(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_RIGHT}), false, 'preventDefaults does not prevent when actions is empty');
    });

    QUnit.test('normalizeTouchAction and canUseNativeTouchAction centralize touch-action parsing and support checks', function(assert) {
        assert.strictEqual($H.normalizeTouchAction('  PAN-Y   PINCH-ZOOM '), 'pan-y pinch-zoom', 'normalizeTouchAction trims, lowercases, and collapses whitespace');
        assert.strictEqual($H.normalizeTouchAction(null), '', 'normalizeTouchAction returns empty string for null');
        assert.strictEqual($H.normalizeTouchAction(undefined), '', 'normalizeTouchAction returns empty string for undefined');

        assert.strictEqual($H.canUseNativeTouchAction(window, 'none'), false, 'canUseNativeTouchAction returns false for unstyled target');
        if ($H.TOUCH_ACTION_MAP && $H.TOUCH_ACTION_MAP.none && $H.TOUCH_ACTION_MAP['pan-x'] && $H.TOUCH_ACTION_MAP['pan-y']) {
            assert.strictEqual($H.canUseNativeTouchAction(el, 'compute'), true, 'canUseNativeTouchAction returns true for compute on styled element');
            assert.strictEqual($H.canUseNativeTouchAction(el, 'not-valid'), false, 'canUseNativeTouchAction returns false for invalid value');
        }
    });

    QUnit.test('Manager.set({touchAction: null}) does not downgrade active non-passive polyfill listeners', function(assert) {
        manager = new Hammer.Manager(el, {
            inputClass: Hammer.TouchInput,
            recognizers: [],
            touchAction: 'pan-y bogus'
        });
        assert.strictEqual(manager.touchAction.appliedNative, false, 'invalid value runs JS polyfill');
        assert.deepEqual(manager.input._evTargetOptions, {passive: false}, 'polyfilled TouchInput starts non-passive');

        manager.set({touchAction: null});
        assert.strictEqual(manager.touchAction.actions, 'pan-y bogus', 'non-string set({touchAction: null}) preserves active actions');
        assert.deepEqual(manager.input._evTargetOptions, {passive: false}, 'polyfilled TouchInput stays non-passive after set({touchAction: null})');
    });

    QUnit.test('TouchAction JS polyfill enforces directional pan-left/pan-right/pan-up/pan-down rules', function(assert) {
        // Per W3C Pointer Events: pan-down allows finger dragging UP (scrolls down);
        // pan-up allows finger dragging DOWN; pan-left allows finger RIGHT; pan-right allows finger LEFT.
        var winMgr = new Hammer.Manager(window, {recognizers: [], touchAction: 'pan-down'});
        try {
            assert.equal(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_UP}), false, 'pan-down allows finger dragging up');
            winMgr.session = {};
            assert.equal(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_DOWN}), true, 'pan-down prevents finger dragging down');
            winMgr.session = {};
            assert.equal(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_RIGHT}), true, 'pan-down prevents horizontal drag');

            winMgr.touchAction.set('pan-down pinch-zoom');
            winMgr.session = {};
            assert.equal(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_UP}), false, 'pan-down pinch-zoom still allows finger dragging up');
            winMgr.session = {};
            assert.equal(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_DOWN}), true, 'pan-down pinch-zoom prevents finger dragging down');
            winMgr.session = {};
            assert.equal(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_DOWN, pointers: [{}, {}]}), false, 'pan-down pinch-zoom allows 2-pointer pinch');

            winMgr.touchAction.set('pan-left pan-up');
            winMgr.session = {};
            assert.equal(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_RIGHT}), false, 'pan-left pan-up allows finger dragging right');
            winMgr.session = {};
            assert.equal(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_DOWN}), false, 'pan-left pan-up allows finger dragging down');
            winMgr.session = {};
            assert.equal(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_LEFT}), true, 'pan-left pan-up prevents finger dragging left');
            winMgr.session = {};
            assert.equal(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_UP}), true, 'pan-left pan-up prevents finger dragging up');
        } finally {
            winMgr.destroy();
        }
    });

    QUnit.test('Touch listener passiveness stays synced with resolved TouchAction across init, add, touchAction.set, and TouchMouseInput', function(assert) {
        var map = $H.TOUCH_ACTION_MAP;
        var origPinchZoom = map ? map['pinch-zoom'] : undefined;

        function PinchZoomOnlyRecognizer() {
            Hammer.Recognizer.apply(this, arguments);
        }
        Hammer.inherit(PinchZoomOnlyRecognizer, Hammer.Recognizer, {
            getTouchAction: function() {
                return ['pinch-zoom'];
            }
        });

        try {
            // 1. compute resolving to unsupported pinch-zoom binds non-passive touch listeners
            if (map) {
                map['pinch-zoom'] = false;
            }
            manager = new Hammer.Manager(el, {
                inputClass: Hammer.TouchInput,
                recognizers: [[PinchZoomOnlyRecognizer]]
            });
            assert.strictEqual(manager.touchAction.appliedNative, false, 'unsupported pinch-zoom falls back to JS polyfill');
            assert.deepEqual(manager.input._evTargetOptions, {passive: false}, 'compute -> unsupported pinch-zoom binds {passive: false}');
            manager.destroy();
            manager = null;

            // 2. document with Tap under default compute resolves to manipulation -> passive listeners (no root scroll blocking)
            var docMgr = new Hammer.Manager(document, {
                inputClass: Hammer.TouchInput,
                recognizers: [[Hammer.Tap]]
            });
            try {
                assert.equal(docMgr.touchAction.actions, 'manipulation', 'document Tap computes manipulation');
                assert.deepEqual(docMgr.input._evTargetOptions, {passive: true}, 'document Tap binds {passive: true}');

                // Adding Pan changes computed touchAction to none -> auto-rebinds to {passive: false}
                docMgr.add(new Hammer.Pan());
                assert.deepEqual(docMgr.input._evTargetOptions, {passive: false}, 'adding Pan on document auto-rebinds to {passive: false}');

                // Direct touchAction.set('auto') auto-rebinds back to {passive: true}
                docMgr.touchAction.set('auto');
                assert.deepEqual(docMgr.input._evTargetOptions, {passive: true}, 'direct touchAction.set("auto") auto-rebinds to {passive: true}');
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
                assert.deepEqual(winTm.input.touch._evTargetOptions, {passive: false}, 'TouchMouseInput child touch rebound to {passive: false}');
                assert.equal(winTm.input.lastTouches.length, 1, 'TouchMouseInput passive rebind preserves lastTouches dedup history');
            } finally {
                winTm.destroy();
            }
        } finally {
            if (map) {
                if (origPinchZoom === undefined) {
                    delete map['pinch-zoom'];
                } else {
                    map['pinch-zoom'] = origPinchZoom;
                }
            }
        }
    });
})();
