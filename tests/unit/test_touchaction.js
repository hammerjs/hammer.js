(function() {
    var el, manager;

    function expectedPanAction(axis) {
        var compound = axis + ' pinch-zoom';
        var supportsCompound = window.CSS && window.CSS.supports &&
            window.CSS.supports('touch-action', compound);
        return supportsCompound ? compound : axis;
    }

    function withTouchActionMap(overrides, fn) {
        var map = $H.TOUCH_ACTION_MAP;
        var entries = Object.entries(overrides);
        var saved = new Map();
        for (var i = 0; i < entries.length; i++) {
            var key = entries[i][0];
            if (map.has(key)) {
                saved.set(key, map.get(key));
            }
            map.set(key, entries[i][1]);
        }
        try {
            return fn(map);
        } finally {
            for (var j = 0; j < entries.length; j++) {
                var k = entries[j][0];
                if (saved.has(k)) {
                    map.set(k, saved.get(k));
                } else {
                    map.delete(k);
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
        // 1. No initial inline touch-action -> restored to empty string after multiple updates
        el.style.touchAction = '';
        manager = new Hammer(el);
        assert.ok(el.style.touchAction !== '', 'Hammer sets inline touch-action');
        manager.set({touchAction: 'none'});
        manager.destroy();
        assert.equal(el.style.touchAction, '', 'destroy() clears inline touch-action when originally unset');
        manager.destroy();
        assert.equal(el.style.touchAction, '', 'calling destroy() twice preserves restored touch-action');

        // 2. Existing inline touch-action -> restored to original value
        el.style.touchAction = 'manipulation';
        manager = new Hammer.Manager(el, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_ALL}]]
        });
        assert.equal(el.style.touchAction, 'none', 'Hammer overrides inline touch-action while active');
        manager.destroy();
        assert.equal(el.style.touchAction, 'manipulation', 'destroy() restores previous inline touch-action');
        manager = null;
    });

    QUnit.test('normalizeTouchAction and TouchAction.set handle whitespace/case, non-strings, and invalid values', function(assert) {
        assert.strictEqual($H.normalizeTouchAction('  PAN-Y   PINCH-ZOOM '), 'pan-y pinch-zoom', 'normalizeTouchAction trims, lowercases, and collapses whitespace');

        // Constructing with non-string touchAction initializes safely
        manager = new Hammer.Manager(el, {recognizers: [], touchAction: null});
        assert.strictEqual(manager.touchAction.actions, '', 'non-string initial touchAction initializes actions to empty string');
        assert.strictEqual(el.style.touchAction, '', 'non-string initial touchAction does not set inline touch-action');
        manager.destroy();

        manager = new Hammer.Manager(el, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL}]],
            touchAction: ' COMPUTE '
        });
        assert.equal(manager.touchAction.actions, expectedPanAction('pan-y'), 'padded uppercase COMPUTE triggers touchAction.compute()');

        manager.set({touchAction: ' PAN-X '});
        assert.equal(manager.touchAction.actions, 'pan-x', 'explicit pan-x stored normalized without adding pinch-zoom');
        assert.equal(el.style.touchAction, 'pan-x', 'native CSS touch-action applied for uppercase/padded value');

        manager.set({touchAction: 'pan-y   pinch-zoom'});
        assert.equal(manager.touchAction.actions, 'pan-y pinch-zoom', 'multiple internal spaces collapsed to single space');

        manager.touchAction.set(null);
        manager.touchAction.set(undefined);
        assert.equal(manager.touchAction.actions, 'pan-y pinch-zoom', 'non-string set() values safely ignored');

        // Switching from a native touch-action to an invalid value restores original inline style
        manager.set({touchAction: 'none'});
        assert.equal(el.style.touchAction, 'none', 'native "none" applied');
        manager.set({touchAction: 'not-a-valid-touch-action'});
        assert.equal(el.style.touchAction, '', 'invalid touch-action value clears stale native inline style');
    });

    QUnit.test('TouchAction supports pinch-zoom, compound CSS.supports values, and graceful pan-y fallback', function(assert) {
        manager = new Hammer.Manager(el, {recognizers: [], touchAction: 'pinch-zoom'});
        assert.equal(manager.touchAction.actions, 'pinch-zoom', 'pinch-zoom action stored');
        if (window.CSS && window.CSS.supports('touch-action', 'pinch-zoom')) {
            assert.equal(el.style.touchAction, 'pinch-zoom', 'native CSS touch-action applied for pinch-zoom');
        }

        manager.set({touchAction: 'pan-y pinch-zoom'});
        if (window.CSS && window.CSS.supports('touch-action', 'pan-y pinch-zoom')) {
            assert.equal(el.style.touchAction, 'pan-y pinch-zoom', 'native CSS touch-action applied for pan-y pinch-zoom');
        }

        // Fallback to plain pan-y when browser lacks pan-y pinch-zoom support (e.g. Safari)
        withTouchActionMap({'pan-y pinch-zoom': false, 'pinch-zoom': false}, function() {
            assert.equal($H.cleanTouchActions('pan-y'), 'pan-y', 'cleanTouchActions falls back to pan-y when pan-y pinch-zoom is unsupported');

            // Switching from native "none" to unsupported "pinch-zoom" restores original inline style
            manager.touchAction.set('none');
            assert.equal(el.style.touchAction, 'none', 'native "none" applied before unsupported value');
            manager.touchAction.set('pinch-zoom');
            assert.equal(el.style.touchAction, '', 'stale native "none" cleared when value is unsupported');
        });
    });

    QUnit.test('supportsTouchAction allowlists cache keys and validates tokens', function(assert) {
        var map = $H.TOUCH_ACTION_MAP;

        assert.strictEqual($H.supportsTouchAction(''), false, 'empty string returns false');
        assert.strictEqual($H.supportsTouchAction('pan-x pan-y pinch-zoom manipulation'), false, 'more than 3 tokens rejected');
        assert.strictEqual($H.supportsTouchAction('constructor'), false, 'supportsTouchAction("constructor") returns false');
        assert.strictEqual($H.supportsTouchAction('toString'), false, 'supportsTouchAction("toString") returns false');
        assert.strictEqual($H.supportsTouchAction('var(--x)'), false, 'var(--x) rejected by touch-action allowlist');
        assert.strictEqual($H.supportsTouchAction('inherit'), false, 'inherit rejected by touch-action allowlist');
        assert.strictEqual($H.supportsTouchAction('arbitrary-untrusted-value'), false, 'arbitrary string rejected');

        assert.strictEqual($H.isValidTouchActionValue(''), false, 'isValidTouchActionValue rejects empty string');
        assert.strictEqual($H.isValidTouchActionValue('pan-x pan-y pinch-zoom auto'), false, 'isValidTouchActionValue rejects >3 tokens');
        assert.strictEqual($H.isValidTouchActionValue('pan-left pan-up'), true, 'isValidTouchActionValue accepts directional pan tokens');

        assert.strictEqual(map.has('arbitrary-untrusted-value'), false, 'arbitrary string is never cached in TOUCH_ACTION_MAP');
        assert.strictEqual(map.has('var(--x)'), false, 'var(--x) is never cached in TOUCH_ACTION_MAP');
    });

    QUnit.test('TouchAction safely no-ops style writes on unstyled targets (document/window) and does not call preventDefault', function(assert) {
        var docMgr = new Hammer.Manager(document, {recognizers: [], touchAction: 'none'});
        try {
            assert.strictEqual(docMgr.touchAction.actions, 'none', 'stores normalized action for document target');
            assert.strictEqual(docMgr.touchAction.preventDefaults, undefined, 'preventDefaults polyfill method removed');
            assert.strictEqual(docMgr.touchAction.preventSrc, undefined, 'preventSrc polyfill method removed');

            var ev = utils.createSrcEvent();
            docMgr.recognize(utils.createInputData({srcEvent: ev}));
            assert.strictEqual(ev.prevented, false, 'recognize() never calls srcEvent.preventDefault()');
        } finally {
            docMgr.destroy();
        }

        var winMgr = new Hammer.Manager(window, {recognizers: [], touchAction: 'pan-y'});
        try {
            assert.strictEqual(winMgr.touchAction.actions, 'pan-y', 'stores normalized action for window target');
        } finally {
            winMgr.destroy();
        }
    });

    QUnit.test('cleanTouchActions falls back cleanly when pinch-zoom is unsupported, and SSR skips caching', function(assert) {
        withTouchActionMap({'pinch-zoom': false}, function() {
            assert.equal($H.cleanTouchActions('pinch-zoom manipulation'), 'manipulation', 'pinch-zoom + manipulation falls back to manipulation when pinch-zoom is unsupported (e.g. Safari)');
            assert.equal($H.cleanTouchActions('pinch-zoom'), 'auto', 'standalone pinch-zoom falls back to auto when unsupported (e.g. Safari)');
        });

        var origCss = window.CSS;
        var map = $H.TOUCH_ACTION_MAP;
        var hadPanX = map.has('pan-x');
        var prevPanX = map.get('pan-x');
        map.delete('pan-x');
        try {
            Object.defineProperty(window, 'CSS', {configurable: true, value: undefined});
            assert.strictEqual($H.supportsTouchAction('pan-x'), false, 'returns false when CSS.supports is absent (SSR)');
            assert.strictEqual(map.has('pan-x'), false, 'does not poison TOUCH_ACTION_MAP cache when CSS.supports is absent');
        } finally {
            Object.defineProperty(window, 'CSS', {configurable: true, value: origCss});
            if (hadPanX) {
                map.set('pan-x', prevPanX);
            } else {
                map.delete('pan-x');
            }
        }
    });
})();
