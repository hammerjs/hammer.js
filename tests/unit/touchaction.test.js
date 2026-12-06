import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { utils } from '../helpers/utils.js';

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

describe('TouchAction', function() {
    beforeEach(function() {
            el = utils.createHitArea();
        });

    afterEach(function() {
            if (manager) {
                manager.destroy();
                manager = null;
            }
        });

    it('cleanTouchActions normalizes combined values, precedence, and token boundaries', function() {
        expect($H.cleanTouchActions('none'), 'none stays none').toBe('none');
        expect($H.cleanTouchActions('pan-x none auto'), 'none takes precedence').toBe('none');
        expect($H.cleanTouchActions('pan-x pan-y'), 'pan-x + pan-y collapses to none').toBe('none');
        expect($H.cleanTouchActions('pan-x auto'), 'pan-x preserves pinch-zoom when supported').toBe(expectedPanAction('pan-x'));
        expect($H.cleanTouchActions('pan-y auto'), 'pan-y preserves pinch-zoom when supported').toBe(expectedPanAction('pan-y'));
        expect($H.cleanTouchActions('manipulation auto'), 'manipulation preserved when no pan/none').toBe('manipulation');
        expect($H.cleanTouchActions('pinch-zoom auto'), 'pinch-zoom preserved when no pan/none/manipulation').toBe('pinch-zoom');
        expect($H.cleanTouchActions('manipulation pinch-zoom'), 'pinch-zoom takes precedence over manipulation').toBe('pinch-zoom');
        expect($H.cleanTouchActions('pinch-zoom manipulation'), 'pinch-zoom takes precedence regardless of order').toBe('pinch-zoom');
        expect($H.cleanTouchActions('auto'), 'auto stays auto').toBe('auto');
        expect($H.cleanTouchActions(''), 'empty string defaults to auto').toBe('auto');
        expect($H.cleanTouchActions('nonexistent'), 'token matching does not treat "nonexistent" as "none"').toBe('auto');
    });

    it('TouchAction.compute calculates expected value from enabled recognizers', function() {
        var expectedPanX = expectedPanAction('pan-x');
        var expectedPanY = expectedPanAction('pan-y');

        manager = new Hammer.Manager(el, {recognizers: []});
        expect(manager.touchAction.actions, 'no recognizers computes auto').toBe('auto');

        manager.add(new Hammer.Pan({direction: Hammer.DIRECTION_HORIZONTAL}));
        expect(manager.touchAction.actions, 'horizontal pan computes pan-y (+ pinch-zoom when supported)').toBe(expectedPanY);

        manager.add(new Hammer.Pan({direction: Hammer.DIRECTION_VERTICAL}));
        expect(manager.touchAction.actions, 'vertical pan replaces horizontal and computes pan-x (+ pinch-zoom when supported)').toBe(expectedPanX);

        manager.add(new Hammer.Swipe({direction: Hammer.DIRECTION_HORIZONTAL}));
        expect(manager.touchAction.actions, 'vertical pan + horizontal swipe computes none').toBe('none');

        manager.remove('pan');
        expect(manager.touchAction.actions, 'removing pan leaves horizontal swipe -> pan-y (+ pinch-zoom when supported)').toBe(expectedPanY);

        manager.remove('swipe');
        manager.add(new Hammer.Press());
        expect(manager.touchAction.actions, 'press recognizer computes auto').toBe('auto');

        manager.add(new Hammer.Rotate({enable: false}));
        expect(manager.touchAction.actions, 'disabled rotate recognizer is ignored in compute').toBe('auto');

        manager.get('rotate').set({enable: true});
        expect(manager.touchAction.actions, 'Recognizer.set({enable: true}) auto-updates touch-action to none').toBe('none');

        manager.remove('rotate');
        manager.add(new Hammer.Pinch({enable: true}));
        expect(manager.touchAction.actions, 'enabled pinch recognizer computes none').toBe('none');

        // Explicit non-compute touchAction is not overwritten by manager.add()
        manager.set({touchAction: 'pan-x'});
        manager.add(new Hammer.Pan({direction: Hammer.DIRECTION_ALL}));
        expect(manager.touchAction.actions, 'explicit touchAction preserved across manager.add()').toBe('pan-x');

        // SVGElement inline touch-action write & !important restore on destroy() (plus cssProps: false still applies touch-action)
        var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        el.appendChild(svg);
        if ($H.PREFIXED_TOUCH_ACTION) {
            svg.style.setProperty('touch-action', 'pan-y', 'important');
        }
        var svgMgr = new Hammer.Manager(svg, {cssProps: false, recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_ALL}]]});
        try {
            if ($H.PREFIXED_TOUCH_ACTION) {
                expect(svg.style.getPropertyValue('touch-action'), 'SVGElement with cssProps: false still receives touch-action: none').toBe('none');
            }
        } finally {
            svgMgr.destroy();
        }
        if ($H.PREFIXED_TOUCH_ACTION) {
            expect(svg.style.getPropertyValue('touch-action'), 'SVGElement original touch-action value restored').toBe('pan-y');
            expect(svg.style.getPropertyPriority('touch-action'), 'SVGElement original !important priority restored').toBe('important');
        }
    });

    it('Manager.destroy restores original inline touch-action style', function() {
        if ($H.NATIVE_TOUCH_ACTION) {
            // 1. No initial inline touch-action -> restored to empty string after multiple updates
            el.style[$H.PREFIXED_TOUCH_ACTION] = '';
            manager = new Hammer(el);
            expect(el.style[$H.PREFIXED_TOUCH_ACTION] !== '', 'Hammer sets inline touch-action').toBeTruthy();
            manager.set({touchAction: 'none'});
            manager.destroy();
            expect(el.style[$H.PREFIXED_TOUCH_ACTION], 'destroy() clears inline touch-action when originally unset').toBe('');
            manager.destroy();
            expect(el.style[$H.PREFIXED_TOUCH_ACTION], 'calling destroy() twice preserves restored touch-action').toBe('');

            // 2. Existing inline touch-action -> restored to original value
            el.style[$H.PREFIXED_TOUCH_ACTION] = 'manipulation';
            manager = new Hammer.Manager(el, {
                recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_ALL}]]
            });
            expect(el.style[$H.PREFIXED_TOUCH_ACTION], 'Hammer overrides inline touch-action while active').toBe('none');
            manager.destroy();
            expect(el.style[$H.PREFIXED_TOUCH_ACTION], 'destroy() restores previous inline touch-action').toBe('manipulation');
            manager = null;
        } else {
            expect(true, 'native touch-action not supported in environment').toBeTruthy();
        }
    });

    it('TouchAction.preventDefaults enforces polyfill rules when native touch-action is unavailable', function() {
        withTouchActionMap({
            none: false,
            'pan-x': false,
            'pan-y': false,
            'pan-x pan-y': false
        }, function() {
            manager = new Hammer.Manager(el, {recognizers: [], touchAction: 'none'});

            // 1. touchAction: none skips tap-like input (1 pointer, distance < 2, deltaTime < 250)
            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_NONE, distance: 1}), 'touchAction none allows short tap without preventDefault').toBe(false);

            // 2. touchAction: none prevents once distance >= 2
            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_RIGHT, distance: 10}), 'touchAction none prevents default when moving').toBe(true);
            expect(manager.session.prevented, 'session.prevented flag set').toBe(true);

            // 3. Subsequent events in same session always preventDefault
            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_NONE, distance: 0, deltaTime: 10}), 'subsequent events in prevented session call preventDefault').toBe(true);

            // 4. pan-x pan-y allows all scrolling (never prevents)
            manager.session = {};
            manager.touchAction.set('pan-x pan-y');
            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_RIGHT}), 'pan-x pan-y does not prevent default').toBe(false);

            // 5. pan-y prevents horizontal gestures, allows vertical
            manager.session = {};
            manager.touchAction.set('pan-y');
            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_DOWN}), 'pan-y allows vertical scrolling').toBe(false);
            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_LEFT}), 'pan-y prevents horizontal movement').toBe(true);

            // 6. pan-x prevents vertical gestures, allows horizontal
            manager.session = {};
            manager.touchAction.set('pan-x');
            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_RIGHT}), 'pan-x allows horizontal scrolling').toBe(false);
            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_UP}), 'pan-x prevents vertical movement').toBe(true);
        });
    });

    it('TouchAction skips preventDefault on non-cancelable events', function() {
        expect.assertions(5);

        manager = new Hammer(el, {touchAction: 'none'});
        var preventCalls = 0;
        var nonCancelableEvent = {
            cancelable: false,
            preventDefault: function() {
                preventCalls++;
            }
        };

        manager.touchAction.preventSrc(nonCancelableEvent);
        expect(preventCalls, 'preventSrc skips preventDefault when cancelable is false').toBe(0);
        expect(!manager.session.prevented, 'session.prevented is not set when event is non-cancelable').toBeTruthy();

        manager.session.prevented = true;
        manager.touchAction.preventDefaults({
            pointers: [{clientX: 80, clientY: 50}],
            distance: 30,
            deltaTime: 300,
            offsetDirection: Hammer.DIRECTION_RIGHT,
            srcEvent: nonCancelableEvent
        });
        expect(preventCalls, 'preventDefaults skips preventDefault when cancelable is false').toBe(0);

        manager.session.prevented = false;
        manager.touchAction.preventSrc({
            cancelable: true,
            preventDefault: function() {
                preventCalls++;
            }
        });
        expect(preventCalls, 'preventSrc calls preventDefault when cancelable is true').toBe(1);

        manager.touchAction.preventSrc({
            preventDefault: function() {
                preventCalls++;
            }
        });
        expect(preventCalls, 'preventSrc still calls preventDefault when cancelable is undefined').toBe(2);
    });

    it('normalizeTouchAction and TouchAction.set handle whitespace/case and invalid values', function() {
        expect($H.normalizeTouchAction('  PAN-Y   PINCH-ZOOM '), 'normalizeTouchAction trims, lowercases, and collapses whitespace').toBe('pan-y pinch-zoom');
        expect($H.supportsTouchAction(''), 'supportsTouchAction returns false for empty string').toBe(false);

        manager = new Hammer.Manager(el, {
            recognizers: [[Hammer.Pan, {direction: Hammer.DIRECTION_HORIZONTAL}]],
            touchAction: ' COMPUTE '
        });
        expect(manager.touchAction.actions, 'padded uppercase COMPUTE triggers touchAction.compute()').toBe(expectedPanAction('pan-y'));

        manager.set({touchAction: ' PAN-X '});
        expect(manager.touchAction.actions, 'explicit pan-x stored normalized without adding pinch-zoom').toBe('pan-x');
        if ($H.NATIVE_TOUCH_ACTION) {
            expect(el.style[$H.PREFIXED_TOUCH_ACTION], 'native CSS touch-action applied for uppercase/padded value').toBe('pan-x');
        }

        manager.set({touchAction: 'pan-y   pinch-zoom'});
        expect(manager.touchAction.actions, 'multiple internal spaces collapsed to single space').toBe('pan-y pinch-zoom');

        // Switching from a native touch-action to an invalid value restores original inline style
        manager.set({touchAction: 'none'});
        if ($H.NATIVE_TOUCH_ACTION) {
            expect(el.style[$H.PREFIXED_TOUCH_ACTION], 'native "none" applied').toBe('none');
        }
        manager.set({touchAction: 'not-a-valid-touch-action'});
        expect(manager.touchAction.appliedNative, 'appliedNative false after invalid touchAction').toBe(false);
        if ($H.NATIVE_TOUCH_ACTION) {
            expect(el.style[$H.PREFIXED_TOUCH_ACTION], 'invalid touch-action value clears stale native inline style').toBe('');
        }
    });

    it('TouchAction supports pinch-zoom, compound CSS.supports values, and graceful pan-y fallback', function() {
        manager = new Hammer.Manager(el, {recognizers: [], touchAction: 'pinch-zoom'});
        expect(manager.touchAction.actions, 'pinch-zoom action stored').toBe('pinch-zoom');
        if ($H.NATIVE_TOUCH_ACTION && window.CSS && window.CSS.supports('touch-action', 'pinch-zoom')) {
            expect(el.style[$H.PREFIXED_TOUCH_ACTION], 'native CSS touch-action applied for pinch-zoom').toBe('pinch-zoom');
        }

        manager.set({touchAction: 'pan-y pinch-zoom'});
        if ($H.NATIVE_TOUCH_ACTION && window.CSS && window.CSS.supports('touch-action', 'pan-y pinch-zoom')) {
            expect(el.style[$H.PREFIXED_TOUCH_ACTION], 'native CSS touch-action applied for pan-y pinch-zoom').toBe('pan-y pinch-zoom');
        }

        // Fallback to plain pan-y when browser lacks pan-y pinch-zoom support
        withTouchActionMap({'pan-y pinch-zoom': false}, function() {
            expect($H.cleanTouchActions('pan-y'), 'cleanTouchActions falls back to pan-y when pan-y pinch-zoom is unsupported').toBe('pan-y');
        });
    });

    it('TouchAction JS polyfill handles unsupported compound values and pinch-zoom', function() {
        withTouchActionMap({
            'pan-y': true,
            'pan-y pinch-zoom': false,
            'pinch-zoom': false
        }, function() {
            // 1. Unsupported compound "pan-y pinch-zoom" runs JS polyfill even when plain "pan-y" is supported
            manager = new Hammer.Manager(el, {recognizers: [], touchAction: 'pan-y pinch-zoom'});
            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_RIGHT}), 'polyfill prevents 1-finger horizontal scroll for unsupported compound "pan-y pinch-zoom"').toBe(true);
            manager.session = {};
            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_DOWN}), 'polyfill still allows vertical scroll for "pan-y pinch-zoom"').toBe(false);
            manager.session = {};
            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_RIGHT, pointers: [{}, {}]}), 'polyfill allows 2-finger pinch-zoom for "pan-y pinch-zoom"').toBe(false);

            // 2. Unsupported "pinch-zoom" blocks single-pointer panning but allows 2-pointer pinch and short taps
            manager.session = {};
            manager.touchAction.set('none');
            manager.touchAction.set('pinch-zoom');
            expect(manager.touchAction.appliedNative, 'appliedNative false for unsupported pinch-zoom').toBe(false);
            if ($H.NATIVE_TOUCH_ACTION) {
                expect(el.style[$H.PREFIXED_TOUCH_ACTION], 'stale native "none" cleared when falling back to JS polyfill').toBe('');
            }

            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_NONE, distance: 1}), 'pinch-zoom polyfill allows short 1-pointer tap').toBe(false);
            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_DOWN, distance: 25}), 'pinch-zoom polyfill prevents single-pointer panning').toBe(true);

            manager.session = {};
            expect(preventDefaultWith(manager, {offsetDirection: Hammer.DIRECTION_DOWN, pointers: [{}, {}], distance: 25}), 'pinch-zoom polyfill allows 2-pointer pinch').toBe(false);
        });
    });

    it('TouchAction.preventDefaults exits early when native touch-action supports current value', function() {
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
            expect(directionReads, 'skips polyfill checks when native touch-action supports value').toBe(0);
        } else {
            expect(true, 'native touch-action not supported in environment').toBeTruthy();
        }
    });

    it('TouchAction falls back to JS preventDefault when element has no style (document/window)', function() {
        // 1. document with touchAction: 'none'
        var docMgr = new Hammer.Manager(document, {recognizers: [], touchAction: 'none'});
        try {
            expect(docMgr.touchAction.appliedNative, 'appliedNative is false for document target').toBe(false);
            expect(preventDefaultWith(docMgr, {offsetDirection: Hammer.DIRECTION_RIGHT}), 'document target with touchAction "none" uses JS preventDefault polyfill').toBe(true);
        } finally {
            docMgr.destroy();
        }

        // 2. window with touchAction: 'pan-y'
        var winMgr = new Hammer.Manager(window, {recognizers: [], touchAction: 'pan-y'});
        try {
            expect(winMgr.touchAction.appliedNative, 'appliedNative is false for window target').toBe(false);
            expect(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_RIGHT}), 'window target with touchAction "pan-y" prevents horizontal drag').toBe(true);

            winMgr.session = {};
            expect(preventDefaultWith(winMgr, {offsetDirection: Hammer.DIRECTION_DOWN}), 'window target with touchAction "pan-y" allows vertical drag').toBe(false);
        } finally {
            winMgr.destroy();
        }
    });

    it('Touch listener passiveness stays synced with resolved TouchAction across init, add, set, and TouchMouseInput', function() {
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
            expect(manager.touchAction.appliedNative, 'unsupported pinch-zoom falls back to JS polyfill').toBe(false);
            expect(manager.input._touchOpts, 'compute -> unsupported pinch-zoom binds {passive: false}').toEqual({passive: false});
            manager.destroy();
            manager = null;

            // 2. document with Tap under default compute resolves to manipulation -> passive listeners
            var docMgr = new Hammer.Manager(document, {
                inputClass: Hammer.TouchInput,
                recognizers: [[Hammer.Tap]]
            });
            try {
                expect(docMgr.touchAction.actions, 'document Tap computes manipulation').toBe('manipulation');
                expect(docMgr.input._touchOpts, 'document Tap binds {passive: true}').toEqual({passive: true});

                docMgr.add(new Hammer.Pan());
                expect(docMgr.input._touchOpts, 'adding Pan on document auto-rebinds to {passive: false}').toEqual({passive: false});

                docMgr.touchAction.set('auto');
                expect(docMgr.input._touchOpts, 'direct touchAction.set("auto") auto-rebinds to {passive: true}').toEqual({passive: true});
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
                expect(winTm.input.touch._touchOpts, 'TouchMouseInput child touch rebound to {passive: false}').toEqual({passive: false});
                expect(winTm.input.lastTouches.length, 'TouchMouseInput passive rebind preserves lastTouches dedup history').toBe(1);
            } finally {
                winTm.destroy();
            }
        });
    });

    it('pinch-zoom precedes pan-x/pan-y, multi-pointer Tap uses none, disable restores touch-action, and WebKit rAF flushes dynamic changes', function() {
        // 1. pinch-zoom takes precedence over pan-y when native pinch-zoom is supported
        withTouchActionMap({'pinch-zoom': true, 'pan-y pinch-zoom': true}, function() {
            expect($H.cleanTouchActions('pan-y pinch-zoom'), 'pinch-zoom takes precedence over pan-y when supported').toBe('pinch-zoom');
        });

        // 2. Multi-pointer Tap computes touch-action: none while 1-pointer Tap computes manipulation
        manager = new Hammer.Manager(el, {recognizers: [[Hammer.Tap, {pointers: 1}]]});
        expect(manager.touchAction.actions, '1-pointer Tap computes manipulation').toBe('manipulation');
        manager.get('tap').set({pointers: 2});
        expect(manager.touchAction.actions, '2-pointer Tap computes none to prevent native pinch-zoom').toBe('none');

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
            expect(el.style.getPropertyValue('touch-action'), 'enabled Manager applies touch-action: none').toBe('none');
        }
        manager.set({enable: false});
        expect(manager.touchAction.actions, 'disabled Manager clears resolved touchAction').toBe('');
        expect(manager.touchAction.appliedNative, 'disabled Manager clears appliedNative').toBe(false);
        expect(manager.input._touchOpts, 'disabled Manager keeps touch listeners passive').toEqual({passive: true});
        if (taProp) {
            expect(el.style.getPropertyValue('touch-action'), 'disabled Manager restores original touch-action value').toBe('pan-x');
            expect(el.style.getPropertyPriority('touch-action'), 'disabled Manager preserves original !important priority').toBe('important');
        }
        manager.set({enable: true});
        if (taProp) {
            expect(el.style.getPropertyValue('touch-action'), 're-enabling Manager re-applies touch-action: none').toBe('none');
        }
        manager.destroy();
        manager = null;
        if (taProp) {
            expect(el.style.getPropertyValue('touch-action'), 'destroy() restores original touch-action value').toBe('pan-x');
            expect(el.style.getPropertyPriority('touch-action'), 'destroy() preserves original !important priority').toBe('important');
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
            expect(rafCalls.length, 'constructor touch-action write does not schedule extra rAF').toBe(0);
            manager.set({touchAction: 'none'});
            if (window.CSS && origCssSupports && taProp) {
                expect(rafCalls.length, 'dynamic post-init touch-action change schedules coalesced WebKit rAF').toBe(1);
                manager.set({touchAction: 'auto'});
                expect(rafCalls.length, 'second change in same frame coalesces into pending rAF').toBe(1);
                manager.destroy();
                manager = null;
                expect(cancelledIds, 'destroy() cancels pending WebKit touch-action rAF').toEqual([1]);
            } else {
                expect(true, 'CSS.supports unavailable').toBeTruthy();
            }
        } finally {
            if (window.CSS && origCssSupports) {
                window.CSS.supports = origCssSupports;
            }
            window.requestAnimationFrame = origRaf;
            window.cancelAnimationFrame = origCancelRaf;
        }
    });

    it('clears stale _flags when switching to native touch-action and downgrades to passive immediately after stop(true)', function() {
        // 1. Non-native -> native transition clears _flags
        var key = 'none';
        var origSupported = $H.TOUCH_ACTION_MAP[key];
        try {
            $H.TOUCH_ACTION_MAP[key] = false;
            manager = new Hammer.Manager(el, {touchAction: 'none', recognizers: [[Hammer.Pan]]});
            expect(manager.touchAction.appliedNative).toBe(false);
            expect(manager.touchAction._flags).toBeGreaterThan(0);

            $H.TOUCH_ACTION_MAP[key] = true;
            manager.set({touchAction: 'none'});
            if ($H.PREFIXED_TOUCH_ACTION) {
                expect(manager.touchAction.appliedNative).toBe(true);
                expect(manager.touchAction._flags, '_flags cleared when appliedNative becomes true').toBe(0);
            }
        } finally {
            $H.TOUCH_ACTION_MAP[key] = origSupported;
            if (manager) {
                manager.destroy();
                manager = null;
            }
        }

        // 2. Non-native TouchInput downgrades immediately to passive on set({touchAction: 'auto'}) after mid-gesture stop(true)
        var docMgr = new Hammer.Manager(document, {
            inputClass: Hammer.TouchInput,
            touchAction: 'none',
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        });
        try {
            var t1 = {identifier: 1, clientX: 20, clientY: 20, target: el};
            var t2 = {identifier: 2, clientX: 60, clientY: 20, target: el};
            docMgr.input.domHandler({type: 'touchstart', touches: [t1], changedTouches: [t1], target: el, cancelable: true, preventDefault: function() {}});
            expect(docMgr.input._touchOpts).toEqual({passive: false});
            docMgr.stop(true);
            docMgr.set({touchAction: 'auto'});
            expect(docMgr.input._touchOpts, 'passive downgrade not indefinitely deferred after stop(true)').toEqual({passive: true});
            expect(docMgr.input._pendingTouchSync).toBe(false);

            // A 2nd finger landing after stop(true) on a still-active session must NOT resume recognition
            var elMgr = new Hammer.Manager(el, {recognizers: [[Hammer.Pan, {threshold: 5}]]});
            try {
                var panEvents = utils.recordEvents(elMgr, 'panstart panmove');
                utils.feedInput(elMgr, $H.INPUT_START, [t1], [t1], {target: el});
                elMgr.stop(true);
                utils.feedInput(elMgr, $H.INPUT_START, [t1, t2], [t2], {target: el});
                utils.feedInput(elMgr, $H.INPUT_MOVE, [t1, {identifier: 2, clientX: 120, clientY: 20}], [{identifier: 2, clientX: 120, clientY: 20}], {target: el});
                expect(panEvents, 'second finger landing after stop(true) keeps session stopped').toEqual([]);
            } finally {
                elMgr.destroy();
            }
        } finally {
            docMgr.destroy();
        }
    });
});
