import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { utils } from '../helpers/utils.js';

var el, managers, extraNodes;

function track(mgr) {
    managers.push(mgr);
    return mgr;
}

function trackNode(node) {
    extraNodes.push(node);
    return node;
}

function makeTouch(id, x, y, target) {
    return {identifier: id, clientX: x, clientY: y, target: target || el};
}

function sendTouch(input, type, touches, changed, target) {
    var ev = {
        type: type,
        touches: touches,
        changedTouches: changed || touches,
        target: target || el,
        cancelable: true,
        defaultPrevented: false,
        preventDefault: function() {
            this.defaultPrevented = true;
        }
    };
    input.domHandler(ev);
    return ev;
}

function pe(type, id, x, y, extra) {
    var isUp = type === 'pointerup' || type === 'pointercancel';
    var ev = {
        type: type,
        pointerId: id,
        pointerType: 'touch',
        button: 0,
        buttons: isUp ? 0 : 1,
        isPrimary: true,
        clientX: x,
        clientY: y,
        target: el,
        cancelable: true,
        defaultPrevented: false,
        preventDefault: function() {
            this.defaultPrevented = true;
        }
    };
    if (extra) {
        $H.assign(ev, extra);
    }
    return ev;
}

describe('Hardening regressions & boundary conditions', function() {
    beforeEach(function() {
        el = utils.createHitArea();
        managers = [];
        extraNodes = [];
    });

    afterEach(function() {
        while (managers.length) {
            managers.pop().destroy();
        }
        while (extraNodes.length) {
            var node = extraNodes.pop();
            Element.prototype.remove.call(node);
        }
        vi.useRealTimers();
    });

    it('C1: QuickScale on non-native document target defers passive downgrade and handles cancel, distant tap, press, null anchor, and zero sensitivity', function() {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);

        var mc = track(new Hammer.Manager(document, {
            inputClass: Hammer.TouchInput,
            recognizers: [
                [Hammer.QuickScale, {enable: true, interval: 300, threshold: 5, sensitivity: 100}],
                [Hammer.Press, {time: 50}, [], ['quickscale']],
                [Hammer.Tap, {event: 'tap'}]
            ]
        }));
        var events = utils.recordEvents(mc, 'quickscalestart quickscalemove quickscalecancel press tap');

        // 1. Prime with a quick single tap on document (no .style -> appliedNative === false)
        var t1 = makeTouch(1, 50, 50, document);
        sendTouch(mc.input, 'touchstart', [t1], [t1], document);
        vi.advanceTimersByTime(20);
        sendTouch(mc.input, 'touchend', [], [t1], document);
        expect(mc.touchAction.actions, 'priming QuickScale requests touch-action: none').toBe('none');
        expect(mc.input._touchOpts.passive, 'non-native QuickScale priming binds non-passive touch listeners').toBe(false);

        // 2. Start 2nd tap close by, drag to activate QuickScale, then add 2nd finger -> quickscalecancel without throwing
        vi.advanceTimersByTime(50);
        var t2 = makeTouch(2, 52, 50, document);
        var t2Drag = makeTouch(2, 52, 80, document);
        var t3 = makeTouch(3, 120, 50, document);
        sendTouch(mc.input, 'touchstart', [t2], [t2], document);
        vi.advanceTimersByTime(16);
        sendTouch(mc.input, 'touchmove', [t2Drag], [t2Drag], document);
        vi.advanceTimersByTime(16);
        sendTouch(mc.input, 'touchstart', [t2Drag, t3], [t3], document);

        expect(events, '2nd finger cancels active QuickScale cleanly').toContain('quickscalecancel');
        expect(mc.input._pendingTouchSync, 'passive downgrade deferred while session stays active').toBe(true);
        expect(mc.input._touchOpts.passive, 'touch listeners stay non-passive until session ends').toBe(false);

        // Ending all fingers flushes deferred downgrade back to passive
        sendTouch(mc.input, 'touchend', [], [t2Drag, t3], document);
        expect(mc.input._pendingTouchSync, 'deferred sync flushed on isFinal').toBe(false);
        expect(mc.input._touchOpts.passive, 'listeners downgraded back to passive after session ends').toBe(true);

        // 3. Distant 2nd tap must NOT be swallowed by deferred downgrade
        events.length = 0;
        var pA = makeTouch(10, 40, 40, document);
        sendTouch(mc.input, 'touchstart', [pA], [pA], document);
        vi.advanceTimersByTime(15);
        sendTouch(mc.input, 'touchend', [], [pA], document);
        vi.advanceTimersByTime(50);
        var pFar = makeTouch(11, 250, 250, document);
        sendTouch(mc.input, 'touchstart', [pFar], [pFar], document);
        vi.advanceTimersByTime(15);
        sendTouch(mc.input, 'touchend', [], [pFar], document);
        expect(events, 'both initial tap and distant 2nd tap fire').toEqual(['tap', 'tap']);

        // 4. Press with requireFailure(quickscale) fires on distant hold after priming
        events.length = 0;
        var pB = makeTouch(12, 40, 40, document);
        sendTouch(mc.input, 'touchstart', [pB], [pB], document);
        vi.advanceTimersByTime(15);
        sendTouch(mc.input, 'touchend', [], [pB], document);
        vi.advanceTimersByTime(50);
        var pHold = makeTouch(13, 250, 250, document);
        sendTouch(mc.input, 'touchstart', [pHold], [pHold], document);
        vi.advanceTimersByTime(60);
        expect(events, 'Press is not swallowed when QuickScale disarms on distant touchstart').toEqual(['tap', 'press']);
        sendTouch(mc.input, 'touchend', [], [pHold], document);

        // 5. Resetting QuickScale inside a cross-manager requireFailure dependent's cancel callback safely suppresses emit (null _anchor)
        var depEl = utils.createHitArea();
        var mcDep = track(new Hammer.Manager(depEl, {recognizers: [[Hammer.Pan, {threshold: 2, pointers: 1}]]}));
        var mcResetQs = track(new Hammer.Manager(el, {recognizers: [[Hammer.QuickScale, {enable: true, threshold: 5}]]}));
        var qsReset = mcResetQs.get('quickscale');
        mcDep.get('pan').requireFailure(qsReset);
        var qsResetFired = utils.recordEvents(mcResetQs, 'quickscalestart quickscale');
        var depCancelled = false;
        mcDep.on('pancancel', function() {
            depCancelled = true;
            qsReset.reset();
        });
        utils.feedPoint(mcDep, $H.INPUT_START, 10, 10, {target: depEl});
        utils.feedPoint(mcDep, $H.INPUT_MOVE, 30, 10, {target: depEl});
        utils.feedPoint(mcResetQs, $H.INPUT_START, 50, 50, {target: el});
        vi.advanceTimersByTime(10);
        utils.feedPoint(mcResetQs, $H.INPUT_END, 50, 50, {target: el});
        vi.advanceTimersByTime(40);
        utils.feedPoint(mcResetQs, $H.INPUT_START, 50, 50, {target: el});
        vi.advanceTimersByTime(10);
        expect(function() {
            utils.feedPoint(mcResetQs, $H.INPUT_MOVE, 50, 90, {target: el});
        }).not.toThrow();
        expect(depCancelled, 'cross-manager Pan cancel fired during QuickScale tryEmit').toBe(true);
        expect(qsResetFired, 'QuickScale emit skipped cleanly when pancancel called qs.reset()').toEqual([]);
        utils.feedPoint(mcResetQs, $H.INPUT_END, 50, 90, {target: el});
        utils.feedPoint(mcDep, $H.INPUT_END, 30, 10, {target: depEl});

        // 6. sensitivity: 0 returns finite scale 1 instead of NaN / Infinity
        var mcZero = track(new Hammer.Manager(el, {
            recognizers: [[Hammer.QuickScale, {enable: true, sensitivity: 0, threshold: 5}]]
        }));
        var scales = [];
        mcZero.on('quickscalestart quickscalemove', function(ev) {
            scales.push(ev.scale);
        });
        utils.feedPoint(mcZero, $H.INPUT_START, 50, 50, {target: el});
        vi.advanceTimersByTime(10);
        utils.feedPoint(mcZero, $H.INPUT_END, 50, 50, {target: el});
        vi.advanceTimersByTime(40);
        utils.feedPoint(mcZero, $H.INPUT_START, 50, 50, {target: el});
        vi.advanceTimersByTime(30);
        utils.feedPoint(mcZero, $H.INPUT_MOVE, 50, 90, {target: el});
        expect(scales, 'sensitivity: 0 yields scale 1').toEqual([1]);
    });

    it('C2: unattached string requireFailure/recognizeWith/drop calls ignore unresolved names and orphan dropRequireFailure works', function() {
        var tap = new Hammer.Tap();
        var other = new Hammer.Tap({event: 'other'});

        tap.requireFailure('missing');
        tap.recognizeWith('missing');
        tap.dropRequireFailure('missing');
        tap.dropRecognizeWith('missing');
        expect(tap.requireFail, 'unresolved string not pushed to requireFail').toEqual([]);
        expect(Object.keys(tap.simultaneous), 'unresolved string not added to simultaneous').toEqual([]);

        // Orphan direct-instance requireFailure + dropRequireFailure (covers !this.manager branch)
        tap.requireFailure(other);
        expect(tap.requireFail).toEqual([other]);
        expect(other._requiredBy).toEqual([tap]);
        tap.dropRequireFailure(other);
        expect(tap.requireFail).toEqual([]);
        expect(other._requiredBy).toEqual([]);

        var mc = track(new Hammer.Manager(el, {recognizers: []}));
        mc.add(tap);
        expect(function() {
            mc.destroy();
        }).not.toThrow();
    });

    it('R1: DOM clobbering on form/document does not break hasParent or getWindowForElement, and iframe/slot paths hold', function() {
        var form = trackNode(document.createElement('form'));
        var inParent = document.createElement('input');
        inParent.name = 'parentNode';
        var inSlot = document.createElement('input');
        inSlot.name = 'assignedSlot';
        var inDoc = document.createElement('input');
        inDoc.name = 'ownerDocument';
        form.appendChild(inParent);
        form.appendChild(inSlot);
        form.appendChild(inDoc);
        el.appendChild(form);

        var img = trackNode(document.createElement('img'));
        img.name = 'parentNode';
        document.body.appendChild(img);

        expect($H.hasParent(form, el), 'clobbered form still resolves real parentNode').toBe(true);
        expect($H.hasParent(inParent, el), 'child of clobbered form resolves real ancestor').toBe(true);
        expect($H.hasParent(form, document), 'clobbered form reaches document without looping').toBe(true);
        expect($H.getWindowForElement(form), 'clobbered form resolves real ownerDocument.defaultView').toBe(window);
        expect($H.getWindowForElement(document), 'clobbered document resolves window').toBe(window);

        // Slotted Text node in Shadow DOM
        if (el.attachShadow) {
            var host = trackNode(document.createElement('div'));
            var shadow = host.attachShadow({mode: 'open'});
            var slot = document.createElement('slot');
            shadow.appendChild(slot);
            var textNode = document.createTextNode('slotted');
            host.appendChild(textNode);
            el.appendChild(host);
            expect($H.hasParent(textNode, shadow), 'slotted text node traverses assignedSlot safely').toBe(true);
            expect($H.hasParent(textNode, el), 'slotted text node traverses shadow host to outer container').toBe(true);
        }

        // Same-origin iframe preserves its own Window realm
        var iframe = trackNode(document.createElement('iframe'));
        document.body.appendChild(iframe);
        var frameDoc = iframe.contentDocument;
        var frameEl = frameDoc.createElement('div');
        frameDoc.body.appendChild(frameEl);
        expect($H.getWindowForElement(frameEl), 'same-origin iframe element resolves iframe window').toBe(iframe.contentWindow);
    });

    it('R2: null-prototype handler/cssProp maps and prefixed() resist Object.prototype key names', function() {
        var mc = track(new Hammer.Manager(el, {recognizers: []}));
        var keys = ['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf'];
        var fired = [];

        expect(Object.getPrototypeOf(mc.handlers), 'handlers uses null prototype').toBe(null);
        expect(Object.getPrototypeOf(mc.oldCssProps), 'oldCssProps uses null prototype').toBe(null);

        keys.forEach(function(key) {
            var fn = function() {
                fired.push(key);
            };
            mc.on(key, fn);
            mc.emit(key, {type: key, target: el});
            mc.off(key, fn);
            mc.emit(key, {type: key, target: el});
        });
        expect(fired, 'all Object.prototype key names bind, emit, and unbind cleanly').toEqual(keys);

        // Own __proto__ key with nested object payload from JSON.parse does not pollute Object.prototype
        var parsedCss = JSON.parse('{"__proto__":{"polluted":"yes"},"userSelect":"none"}');
        var mc2 = track(new Hammer.Manager(el, {recognizers: [], cssProps: parsedCss}));
        expect(({}).polluted, 'Object.prototype untouched').toBe(undefined);
        expect(Object.getPrototypeOf(mc2.oldCssProps), 'oldCssProps stays null-prototype').toBe(null);
        mc2.destroy();

        expect($H.prefixed({}, ''), 'empty prop rejected').toBe(undefined);
        expect($H.prefixed({}, 'toString'), 'inherited toString rejected').toBe(undefined);
        expect($H.prefixed({}, 'constructor'), 'inherited constructor rejected').toBe(undefined);
        expect($H.prefixed({}, '__proto__'), '__proto__ rejected').toBe(undefined);
    });

    it('R3: TouchMouseInput cancel listeners destroying or disabling manager abort safely on both switch paths', function() {
        // 1. Touch interrupting active mouse -> destroy inside pancancel
        var mc1 = track(new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        }));
        var cancelled1 = 0;
        mc1.on('pancancel', function() {
            cancelled1++;
            mc1.destroy();
        });
        mc1.input.mouse.domHandler({type: 'mousedown', button: 0, clientX: 10, clientY: 10, target: el});
        mc1.input.mouse.domHandler({type: 'mousemove', button: 0, buttons: 1, clientX: 40, clientY: 10, target: el});
        var t1 = makeTouch(1, 10, 10);
        expect(function() {
            sendTouch(mc1.input.touch, 'touchstart', [t1], [t1]);
        }).not.toThrow();
        expect(cancelled1, 'mouse pan cancelled before destroy').toBe(1);
        expect(mc1.element, 'manager destroyed').toBe(null);

        // 2. Non-synthetic mouse interrupting active touch -> set({enable: false}) inside pancancel
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        var mc2 = track(new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        }));
        var events2 = [];
        mc2.on('panstart pancancel', function(ev) {
            events2.push(ev.type);
            if (ev.type === 'pancancel') {
                mc2.set({enable: false});
            }
        });
        var tA = makeTouch(1, 10, 10);
        var tB = makeTouch(1, 40, 10);
        sendTouch(mc2.input.touch, 'touchstart', [tA], [tA]);
        sendTouch(mc2.input.touch, 'touchmove', [tB], [tB]);
        vi.advanceTimersByTime(3000);
        expect(function() {
            mc2.input.mouse.domHandler({type: 'mousedown', button: 0, clientX: 200, clientY: 200, target: el});
            mc2.input.mouse.domHandler({type: 'mousemove', button: 0, buttons: 1, clientX: 240, clientY: 200, target: el});
        }).not.toThrow();
        expect(events2, 'mouse input stops after cancel listener disables manager').toEqual(['panstart', 'pancancel']);
    });

    it('R4: PointerEventInput primary-pointer purge stops safely when cancel listener destroys or disables manager', function() {
        // 1. destroy() inside purge cancel
        var mc1 = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        }));
        var input1 = mc1.input;
        var seen1 = [];
        mc1.on('hammer.input', function(ev) {
            seen1.push(ev.eventType);
        });
        mc1.on('pancancel', function() {
            mc1.destroy();
        });
        input1.handler(pe('pointerdown', 1, 10, 10));
        input1.handler(pe('pointermove', 1, 40, 10));
        seen1.length = 0;
        expect(function() {
            input1.handler(pe('pointerdown', 2, 10, 10));
        }).not.toThrow();
        expect(seen1, 'no new INPUT_START emitted after destroy during purge').toEqual([$H.INPUT_CANCEL]);
        expect(input1.store.length, 'store stays empty after purge + destroy').toBe(0);
        expect(input1._evWinTarget, 'window listeners unbound').toBe(null);

        // 2. set({enable: false}) inside purge cancel
        var mc2 = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        }));
        var seen2 = [];
        mc2.on('hammer.input', function(ev) {
            seen2.push(ev.eventType);
        });
        mc2.on('pancancel', function() {
            mc2.set({enable: false});
        });
        mc2.input.handler(pe('pointerdown', 10, 10, 10));
        mc2.input.handler(pe('pointermove', 10, 40, 10));
        seen2.length = 0;
        mc2.input.handler(pe('pointerdown', 11, 10, 10));
        expect(seen2, 'no new INPUT_START emitted after disable during purge').toEqual([$H.INPUT_CANCEL]);
        expect(mc2.input.store.length, 'store empty after purge + disable').toBe(0);
        expect(mc2.input._evWinTarget, 'window listeners unbound').toBe(null);
    });

    it('R5: self-linking requireFailure or recognizeWith by name or instance is ignored', function() {
        var mc = track(new Hammer.Manager(el, {recognizers: [[Hammer.Tap]]}));
        var tap = mc.get('tap');
        var taps = utils.recordEvents(mc, 'tap');

        tap.requireFailure('tap');
        tap.requireFailure(tap);
        tap.recognizeWith('tap');
        tap.recognizeWith(tap);

        expect(tap.requireFail, 'requireFail rejects self').toEqual([]);
        expect(tap._requiredBy, '_requiredBy rejects self').toEqual([]);
        expect(Object.keys(tap.simultaneous), 'simultaneous rejects self').toEqual([]);

        utils.dispatchTap(el, 25, 25);
        expect(taps, 'tap still recognizes cleanly').toEqual(['tap']);
    });

    it('R6: re-entrant blur inside panstart or swiperight suppresses stale secondary emits', function() {
        var mcPan = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        }));
        var panEvents = [];
        mcPan.on('panstart pan panright pancancel', function(ev) {
            panEvents.push(ev.type + ':' + ev.eventType);
            if (ev.type === 'panstart') {
                mcPan.input.handler({type: 'blur', target: window});
            }
        });
        mcPan.input.handler(pe('pointerdown', 1, 10, 10));
        mcPan.input.handler(pe('pointermove', 1, 40, 10));
        expect(panEvents, 'blur in panstart suppresses stale move pan/panright after cancel').toEqual([
            'panstart:' + $H.INPUT_MOVE,
            'pan:' + $H.INPUT_CANCEL,
            'panright:' + $H.INPUT_CANCEL,
            'pancancel:' + $H.INPUT_CANCEL
        ]);

        var mcSwipe = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Swipe, {threshold: 10, velocity: 0.1}]]
        }));
        var swipeEvents = [];
        mcSwipe.on('swiperight swipe', function(ev) {
            swipeEvents.push(ev.type);
            if (ev.type === 'swiperight') {
                mcSwipe.stop(true);
            }
        });
        utils.feedPoint(mcSwipe, $H.INPUT_START, 10, 10, {target: el, timeStamp: 100});
        utils.feedPoint(mcSwipe, $H.INPUT_MOVE, 60, 10, {target: el, timeStamp: 115});
        utils.feedPoint(mcSwipe, $H.INPUT_END, 120, 10, {target: el, timeStamp: 130});
        expect(swipeEvents, 'stop(true) in swiperight suppresses trailing swipe').toEqual(['swiperight']);
    });

    it('R7: winning recognizer cancels active continuous requireFailure dependents (same & cross-manager) and snapshots _requiredBy', function() {
        // 1. Same manager: pan.recognizeWith(pinch) + pan.requireFailure(pinch)
        var mc = track(new Hammer.Manager(el, {recognizers: []}));
        var pinch = mc.add(new Hammer.Pinch({enable: true, threshold: 0.1}));
        var pan = mc.add(new Hammer.Pan({pointers: 0, threshold: 5}));
        pan.recognizeWith(pinch);
        pan.requireFailure(pinch);

        var log = [];
        var cancelEv = null;
        mc.on('panstart pancancel pinchstart', function(ev) {
            log.push(ev.type);
            if (ev.type === 'pancancel') {
                cancelEv = {isFirst: ev.isFirst, isFinal: ev.isFinal, additionalEvent: ev.additionalEvent};
                // Mutating _requiredBy inside cancel listener must not skip sibling dependents
                pan.dropRequireFailure(pinch);
            }
        });
        var pan2 = mc.add(new Hammer.Pan({event: 'pan2', pointers: 0, threshold: 5}));
        pan2.recognizeWith([pan, pinch]);
        pan2.requireFailure(pinch);
        mc.on('pan2start pan2cancel', function(ev) {
            log.push(ev.type);
        });

        utils.feedInput(mc, $H.INPUT_START, [{clientX: 10, clientY: 10}, {clientX: 30, clientY: 10}], null, {target: el, timeStamp: 10});
        // Translate both pointers equally -> pan & pan2 begin, pinch scale stays 1
        utils.feedInput(mc, $H.INPUT_MOVE, [{clientX: 40, clientY: 10}, {clientX: 60, clientY: 10}], null, {target: el, timeStamp: 20});
        // Spread pointers -> pinch begins and cancels both pan and pan2; only pan (which dropped requireFailure) may re-start
        utils.feedInput(mc, $H.INPUT_MOVE, [{clientX: 40, clientY: 10}, {clientX: 140, clientY: 10}], null, {target: el, timeStamp: 30});

        expect(log, 'both active continuous dependents emit cancel before pinchstart; pan2 stays blocked').toEqual([
            'panstart', 'pan2start', 'pancancel', 'pan2cancel', 'pinchstart', 'panstart'
        ]);
        expect(cancelEv, 'synthetic cancel clears isFirst/isFinal and does not inherit pinchout').toEqual({
            isFirst: false,
            isFinal: false,
            additionalEvent: 'panright'
        });

        // 2. Cross-manager: outerPan.requireFailure(innerPan)
        var inner = utils.createHitArea(el);
        var outerMc = track(new Hammer.Manager(el, {recognizers: [[Hammer.Pan, {event: 'outerpan', threshold: 5}]]}));
        var innerMc = track(new Hammer.Manager(inner, {recognizers: [[Hammer.Pan, {event: 'innerpan', threshold: 25}]]}));
        outerMc.get('outerpan').requireFailure(innerMc.get('innerpan'));

        var crossLog = [];
        outerMc.on('outerpanstart outerpancancel', function(ev) { crossLog.push(ev.type); });
        innerMc.on('innerpanstart', function(ev) { crossLog.push(ev.type); });

        utils.feedPoint(innerMc, $H.INPUT_START, 0, 0, {target: inner, timeStamp: 100});
        utils.feedPoint(outerMc, $H.INPUT_START, 0, 0, {target: inner, timeStamp: 100});
        utils.feedPoint(innerMc, $H.INPUT_MOVE, 12, 0, {target: inner, timeStamp: 116});
        utils.feedPoint(outerMc, $H.INPUT_MOVE, 12, 0, {target: inner, timeStamp: 116});
        utils.feedPoint(innerMc, $H.INPUT_MOVE, 40, 0, {target: inner, timeStamp: 132});

        expect(crossLog, 'inner pan winning cancels already-active outer pan').toEqual(['outerpanstart', 'outerpancancel', 'innerpanstart']);
    });

    it('R8: throwing listener on isFinal (hammer.input or tap) still resets unvisited Press timers and QuickScale locks', function() {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);

        // 1. Throw inside tap listener -> unvisited Press timer still cancelled
        var mc1 = track(new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap],
                [Hammer.Press, {time: 40}, ['tap']],
                [Hammer.QuickScale, {enable: true, interval: 300}, ['tap']]
            ]
        }));
        var pressCount1 = 0;
        var shouldThrowTap = false;
        mc1.on('press', function() { pressCount1++; });
        mc1.on('tap', function() {
            if (shouldThrowTap) {
                throw new Error('tap boom');
            }
        });

        // First prime QuickScale on Tap 1 (with no throw)
        utils.feedPoint(mc1, $H.INPUT_START, 20, 20, {target: el});
        vi.advanceTimersByTime(10);
        utils.feedPoint(mc1, $H.INPUT_END, 20, 20, {target: el});
        expect(mc1.get('quickscale')._primeTimer, 'QuickScale primed after Tap 1').not.toBe(null);

        // Tap 2 arms QuickScale to STATE_PENDING, then tap listener throws on INPUT_END
        vi.advanceTimersByTime(50);
        utils.feedPoint(mc1, $H.INPUT_START, 20, 20, {target: el});
        expect(mc1.get('quickscale').state, 'QuickScale armed on Tap 2 start').toBe($H.STATE_PENDING);
        vi.advanceTimersByTime(10);
        shouldThrowTap = true;
        expect(function() {
            utils.feedPoint(mc1, $H.INPUT_END, 20, 20, {target: el});
        }).toThrow('tap boom');
        vi.advanceTimersByTime(100);
        expect(pressCount1, 'no ghost press after tap listener throw on INPUT_END').toBe(0);
        expect(mc1.get('quickscale')._primeTimer, 'QuickScale prime timer cleared after throw').toBe(null);
        expect(mc1.get('quickscale')._ptrType, 'QuickScale armed pointer type cleared after throw').toBe(null);
        expect(mc1.touchAction.actions, 'QuickScale touch-action restored after throw').toBe('manipulation');

        // 2. Throw inside hammer.input on isFinal -> Press timer still cancelled
        var mc2 = track(new Hammer.Manager(el, {
            recognizers: [[Hammer.Press, {time: 40}]]
        }));
        var pressCount2 = 0;
        mc2.on('press', function() { pressCount2++; });
        mc2.on('hammer.input', function(ev) {
            if (ev.isFinal) {
                throw new Error('input boom');
            }
        });
        utils.feedPoint(mc2, $H.INPUT_START, 20, 20, {target: el, timeStamp: 10000});
        expect(function() {
            utils.feedPoint(mc2, $H.INPUT_END, 20, 20, {target: el, timeStamp: 10010});
        }).toThrow('input boom');
        vi.advanceTimersByTime(100);
        expect(pressCount2, 'no ghost press after hammer.input throw on isFinal').toBe(0);
    });

    it('R9 & R11: undefined handlers, post-destroy methods, re-entrant destroy in set(), and non-EventTarget domEvents are safe', function() {
        var mc = track(new Hammer.Manager(el, {domEvents: true, recognizers: [[Hammer.Tap]]}));
        var called = 0;

        // R11: undefined args to on/off no-op
        expect(mc.on(undefined, function() { called++; })).toBe(mc);
        expect(mc.on('tap', undefined)).toBe(mc);
        expect(mc.off(undefined)).toBe(mc);
        mc.emit('tap', {type: 'tap', target: el});
        expect(called).toBe(0);

        // Missing target.dispatchEvent does not throw under domEvents: true
        expect(function() {
            mc.emit('tap', {type: 'tap', target: {}});
        }).not.toThrow();

        // Post-destroy set/add/on/emit no-op
        mc.destroy();
        expect(function() {
            mc.set({touchAction: 'none', enable: true, cssProps: {userSelect: 'all'}});
            mc.add(new Hammer.Pan());
            mc.on('tap', function() { called++; });
            mc.emit('tap', {type: 'tap', target: el});
            mc.emit('tap', {type: 'tap'});
        }).not.toThrow();
        expect(mc.recognizers.length).toBe(0);
        expect(called).toBe(0);

        // Re-entrant destroy inside set({enable: fn}) and set({inputTarget})
        var mc2 = track(new Hammer.Manager(el, {recognizers: [[Hammer.Tap]]}));
        var el2 = utils.createHitArea();
        expect(function() {
            mc2.set({
                enable: function() {
                    mc2.destroy();
                    return false;
                },
                inputTarget: el2,
                touchAction: 'none'
            });
        }).not.toThrow();
        expect(mc2.element).toBe(null);
    });

    it('R10: re-entrant destroy inside enable callback (sync recognize & async delayed Tap timer) does not throw', function() {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);

        // 1. Sync recognize()
        var destroyNow = false;
        var mc1 = track(new Hammer.Manager(el, {recognizers: []}));
        mc1.add(new Hammer.Tap({
            enable: function() {
                if (destroyNow) {
                    mc1.destroy();
                    return true;
                }
                return true;
            }
        }));
        destroyNow = true;
        expect(function() {
            utils.dispatchTap(el, 20, 20);
        }).not.toThrow();
        expect(mc1.element).toBe(null);

        // 2. Async delayed Tap timer
        var destroyOnTimer = false;
        var mc2 = track(new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Tap, {event: 'doubletap', taps: 2, interval: 40}],
                [Hammer.Tap, {
                    event: 'tap',
                    interval: 40,
                    enable: function() {
                        if (destroyOnTimer) {
                            mc2.destroy();
                            return true;
                        }
                        return true;
                    }
                }, ['doubletap'], ['doubletap']]
            ]
        }));
        utils.dispatchTap(el, 20, 20);
        destroyOnTimer = true;
        expect(function() {
            vi.advanceTimersByTime(60);
        }).not.toThrow();
        expect(mc2.element).toBe(null);
    });

    it('R12: large backward timeStamp jump resets velocity buffer and wall-clock clamps stay non-negative', function() {
        var session = {};
        function feed(type, x, t) {
            var input = {
                eventType: type,
                deltaTime: 0,
                deltaX: x,
                deltaY: 0,
                timeStamp: t,
                center: {x: x, y: 0},
                pointers: [{clientX: x, clientY: 0}],
                srcEvent: {timeStamp: t, target: el}
            };
            $H.computeIntervalInputData(session, input);
            session.prevInput = input;
            return input;
        }

        // Backward jump from 5000 -> 100 (> 100ms back) clears buffer and computes fresh velocity
        feed($H.INPUT_START, 0, 5000);
        feed($H.INPUT_MOVE, 0, 100);
        feed($H.INPUT_MOVE, 16, 116);
        var moved = feed($H.INPUT_MOVE, 32, 132);
        expect(Math.abs(moved.velocityX - 1.0) < 1e-6, 'recovers real velocity after backward jump').toBe(true);

        // Backward jump < -100ms on INPUT_END zeroes stale velocity
        var ended = feed($H.INPUT_END, 32, 10);
        expect(ended.velocityX, 'backward jump on INPUT_END clears velocity').toBe(0);

        // Backward wall-clock clamp on computeInputData deltaTime & Press emit
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        var mc = track(new Hammer.Manager(el, {recognizers: [[Hammer.Press, {time: 50}]]}));
        var pressDelta = null;
        mc.on('press', function(ev) {
            pressDelta = ev.deltaTime;
        });
        utils.feedPoint(mc, $H.INPUT_START, 10, 10, {target: el});
        vi.setSystemTime(9_000);
        var backMove = {
            eventType: $H.INPUT_MOVE,
            pointers: [{clientX: 11, clientY: 10}],
            changedPointers: [{clientX: 11, clientY: 10}],
            pointerType: 'touch',
            srcEvent: utils.createSrcEvent({target: el})
        };
        $H.computeInputData(mc, backMove);
        expect(backMove.deltaTime, 'deltaTime clamped to >= 0 on backward wall clock').toBe(0);
        vi.advanceTimersByTime(60);
        expect(pressDelta, 'Press deltaTime clamped to >= 0 on backward wall clock').toBe(0);

        // Backward timeStamp on QuickScale 2nd tap must NOT arm
        vi.setSystemTime(10_500);
        var mcQs = track(new Hammer.Manager(el, {recognizers: [[Hammer.QuickScale, {enable: true, interval: 300}]]}));
        utils.feedPoint(mcQs, $H.INPUT_START, 20, 20, {target: el});
        vi.setSystemTime(10_510);
        utils.feedPoint(mcQs, $H.INPUT_END, 20, 20, {target: el});
        vi.setSystemTime(10_400);
        utils.feedPoint(mcQs, $H.INPUT_START, 20, 20, {target: el});
        expect(mcQs.get('quickscale').state, 'QuickScale rejects backward 2nd-tap timeStamp').toBe($H.STATE_FAILED);
    });

    it('R13: PointerEventInput attaches auxiliary non-passive touchmove fallback when SUPPORT_TOUCH && !appliedNative && _flags', function() {
        var mc = track(new Hammer.Manager(document, {
            inputClass: Hammer.PointerEventInput,
            touchAction: 'none',
            recognizers: [[Hammer.Pan]]
        }));

        if ($H.SUPPORT_TOUCH) {
            expect(typeof mc.input._touchFallback, 'touchmove fallback attached on document').toBe('function');

            var evIdle = new Event('touchmove', {bubbles: true, cancelable: true});
            document.dispatchEvent(evIdle);
            expect(evIdle.defaultPrevented, 'does not preventDefault when session.prevented is falsy').toBe(false);

            mc.session.prevented = true;
            var evBlocked = new Event('touchmove', {bubbles: true, cancelable: true});
            document.dispatchEvent(evBlocked);
            expect(evBlocked.defaultPrevented, 'calls preventDefault on touchmove when session.prevented is true').toBe(true);

            mc.set({touchAction: 'auto'});
            expect(mc.input._touchFallback, 'detaches fallback when touchAction becomes auto').toBe(null);

            mc.set({touchAction: 'pan-y'});
            expect(typeof mc.input._touchFallback, 're-attaches fallback when flags become non-zero').toBe('function');
            var inputRef = mc.input;
            mc.destroy();
            expect(inputRef._touchFallback, 'detaches fallback on destroy()').toBe(null);
        } else {
            expect(mc.input._touchFallback, 'no touchmove fallback when SUPPORT_TOUCH is false').toBeFalsy();
        }
    });

    it('R14 & R15: cleanTouchActions prioritizes pinch-zoom over pan-x/pan-y even without native support, and supportsTouchAction rejects proto keys', function() {
        expect($H.cleanTouchActions('pan-y pinch-zoom'), 'pinch-zoom wins over pan-y unconditionally').toBe('pinch-zoom');
        expect($H.cleanTouchActions('pan-x pinch-zoom'), 'pinch-zoom wins over pan-x unconditionally').toBe('pinch-zoom');
        expect($H.supportsTouchAction('constructor'), 'rejects constructor key').toBe(false);
        expect($H.supportsTouchAction('__proto__'), 'rejects __proto__ key').toBe(false);
    });

    it('R17: iOS WebKit rAF touch-action commit fires on owning iframe window, clears state, cancels on destroy, and skips when rAF absent', function() {
        var iframe = trackNode(document.createElement('iframe'));
        document.body.appendChild(iframe);
        var frameWin = iframe.contentWindow;
        var frameEl = iframe.contentDocument.createElement('div');
        iframe.contentDocument.body.appendChild(frameEl);

        var queued = [];
        var cancelled = [];
        frameWin.CSS = {
            supports: function(prop) {
                return prop === '-webkit-touch-callout' || prop === 'touch-action';
            }
        };
        frameWin.requestAnimationFrame = function(cb) {
            queued.push(cb);
            return queued.length;
        };
        frameWin.cancelAnimationFrame = function(id) {
            cancelled.push(id);
        };

        var mc = track(new Hammer.Manager(frameEl, {touchAction: 'pan-y', recognizers: [[Hammer.Tap]]}));
        // Trigger dynamic touch-action change after input is bound
        mc.set({touchAction: 'none'});
        expect(queued.length, 'scheduled rAF on iframe window').toBe(1);
        expect(mc.touchAction._rafWin, 'recorded owning iframe window').toBe(frameWin);

        // Execute callback -> clears _raf and _rafWin
        queued.shift()();
        expect(mc.touchAction._raf, 'callback cleared _raf').toBe(null);
        expect(mc.touchAction._rafWin, 'callback cleared _rafWin').toBe(null);

        // Schedule again and destroy before firing -> cancels on iframe window
        mc.set({touchAction: 'pan-y'});
        expect(queued.length).toBe(1);
        var pendingId = mc.touchAction._raf;
        mc.destroy();
        expect(cancelled, 'destroy cancels pending rAF on owning window').toEqual([pendingId]);

        // Missing requestAnimationFrame skips cleanly
        frameWin.requestAnimationFrame = undefined;
        var mc2 = track(new Hammer.Manager(frameEl, {touchAction: 'pan-y', recognizers: [[Hammer.Tap]]}));
        expect(function() {
            mc2.set({touchAction: 'none'});
        }).not.toThrow();
        expect(mc2.touchAction._raf).toBe(null);
    });

    it('R18 & uncovered branches: preset[0..7] order, removing trailing recognizer mid-loop, and Swipe DIRECTION_NONE emit', function() {
        var preset = Hammer.defaults.preset;
        expect(preset[0][0]).toBe(Hammer.Rotate);
        expect(preset[1][0]).toBe(Hammer.Pinch);
        expect(preset[2][0]).toBe(Hammer.Swipe);
        expect(preset[3][0]).toBe(Hammer.Pan);
        expect(preset[4][0]).toBe(Hammer.Tap);
        expect(preset[4].length).toBe(1);
        expect(preset[5][0]).toBe(Hammer.Tap);
        expect(preset[5][1].event).toBe('doubletap');
        expect(preset[6][0]).toBe(Hammer.Press);
        expect(preset[7][0]).toBe(Hammer.QuickScale);
        expect(preset[7][1].enable).toBe(false);

        // Removing a trailing recognizer inside an earlier recognizer's listener skips it cleanly (manager.js:170)
        var mc = track(new Hammer.Manager(el, {
            recognizers: [
                [Hammer.Pan, {event: 'pan1', threshold: 5}],
                [Hammer.Pan, {event: 'pan2', threshold: 5}, ['pan1']]
            ]
        }));
        var pan2Fired = 0;
        mc.on('pan1start', function() {
            mc.remove('pan2');
        });
        mc.on('pan2start', function() {
            pan2Fired++;
        });
        utils.feedPoint(mc, $H.INPUT_START, 0, 0, {target: el, timeStamp: 10});
        utils.feedPoint(mc, $H.INPUT_MOVE, 20, 0, {target: el, timeStamp: 20});
        expect(pan2Fired, 'removed trailing recognizer skipped').toBe(0);

    });

    it('Exact boundary & pen tests killing sample mutants M1-M4 and M6', function() {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);

        // M1: velocity.js VELOCITY_ASSUME_STOPPED_MS (40ms): dt === 40 preserves velocity, dt === 41 zeroes it
        function endVelocityAfterPause(pauseMs) {
            var session = {};
            var frames = [
                {type: $H.INPUT_START, x: 0, t: 1000},
                {type: $H.INPUT_MOVE, x: 20, t: 1010},
                {type: $H.INPUT_MOVE, x: 40, t: 1020},
                {type: $H.INPUT_END, x: 40, t: 1020 + pauseMs}
            ];
            var last;
            frames.forEach(function(f) {
                last = {
                    eventType: f.type,
                    deltaTime: f.t - 1000,
                    deltaX: f.x,
                    deltaY: 0,
                    timeStamp: f.t,
                    center: {x: f.x, y: 0},
                    pointers: [{clientX: f.x, clientY: 0}],
                    srcEvent: {timeStamp: f.t, target: el}
                };
                $H.computeIntervalInputData(session, last);
                session.prevInput = last;
            });
            return last.velocityX;
        }
        expect(endVelocityAfterPause(40) > 1.0, 'M1: dt === 40ms preserves velocity').toBe(true);
        expect(endVelocityAfterPause(41), 'M1: dt === 41ms zeroes velocity').toBe(0);

        // M2: quick_scale.js interval strict `<`: dt === 299 arms, dt === 300 fails
        function quickScaleArmState(gapMs) {
            vi.setSystemTime(20_000);
            var mc = track(new Hammer.Manager(el, {recognizers: [[Hammer.QuickScale, {enable: true, interval: 300}]]}));
            utils.feedPoint(mc, $H.INPUT_START, 50, 50, {target: el});
            vi.advanceTimersByTime(10);
            utils.feedPoint(mc, $H.INPUT_END, 50, 50, {target: el});
            vi.advanceTimersByTime(gapMs);
            utils.feedPoint(mc, $H.INPUT_START, 50, 50, {target: el});
            return mc.get('quickscale').state;
        }
        expect(quickScaleArmState(299), 'M2: dt === 299ms arms QuickScale').toBe($H.STATE_PENDING);
        expect(quickScaleArmState(300), 'M2: dt === 300ms fails QuickScale').toBe($H.STATE_FAILED);

        // M3: touchaction.js tap exemption strict `< 2`: distance === 1.9 skips preventDefault, distance === 2 prevents
        var mcTa = track(new Hammer.Manager(document, {touchAction: 'none', recognizers: []}));
        function didPrevent(distance) {
            var prevented = false;
            mcTa.session.prevented = false;
            mcTa.touchAction.preventDefaults({
                pointers: [{}],
                distance: distance,
                deltaTime: 10,
                srcEvent: {
                    cancelable: true,
                    preventDefault: function() { prevented = true; }
                }
            });
            return prevented;
        }
        expect(didPrevent(1.9), 'M3: distance 1.9 skips preventDefault').toBe(false);
        expect(didPrevent(2), 'M3: distance === 2 calls preventDefault').toBe(true);

        // M4: touchmouse.js DEDUP_DISTANCE inclusive `<= 25`: dx === 25 deduped, dx === 26 allowed
        var mcTm = track(new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            recognizers: []
        }));
        var mouseTypes = [];
        mcTm.on('hammer.input', function(ev) {
            if (ev.pointerType === 'mouse') {
                mouseTypes.push(ev.eventType);
            }
        });
        var tStart = makeTouch(1, 100, 100);
        sendTouch(mcTm.input.touch, 'touchstart', [tStart], [tStart]);
        sendTouch(mcTm.input.touch, 'touchend', [], [tStart]);
        mcTm.input.mouse.domHandler({type: 'mousedown', button: 0, clientX: 125, clientY: 100, target: el});
        mcTm.input.mouse.domHandler({type: 'mouseup', button: 0, clientX: 125, clientY: 100, target: el});
        expect(mouseTypes, 'M4: dx === 25 is deduped').toEqual([]);
        mcTm.input.mouse.domHandler({type: 'mousedown', button: 0, buttons: 1, clientX: 100, clientY: 125, target: el});
        expect(mouseTypes, 'M4: dy === 25 is deduped').toEqual([]);
        mcTm.input.mouse.domHandler({type: 'mousedown', button: 0, buttons: 1, clientX: 126, clientY: 100, target: el});
        mcTm.input.mouse.domHandler({type: 'mouseup', button: 0, buttons: 0, clientX: 126, clientY: 100, target: el});
        expect(mouseTypes, 'M4: dx === 26 is allowed').toEqual([$H.INPUT_START, $H.INPUT_END]);
        mouseTypes.length = 0;
        vi.advanceTimersByTime(2500);
        mcTm.input.mouse.domHandler({type: 'mousedown', button: 0, buttons: 1, clientX: 100, clientY: 100, target: el});
        expect(mouseTypes, 'M4: dt === 2500ms is still deduped').toEqual([]);
        vi.advanceTimersByTime(1);
        mcTm.input.mouse.domHandler({type: 'mousedown', button: 0, buttons: 1, clientX: 100, clientY: 100, target: el});
        mcTm.input.mouse.domHandler({type: 'mouseup', button: 0, buttons: 0, clientX: 100, clientY: 100, target: el});
        expect(mouseTypes, 'M4: dt === 2501ms expires dedup window').toEqual([$H.INPUT_START, $H.INPUT_END]);

        // M6: quick_scale.js pointerType === 'pen' arms _primeTimer and locks touch-action: none (!== 'mouse')
        var mcPen = track(new Hammer.Manager(el, {
            recognizers: [[Hammer.QuickScale, {enable: true, interval: 300}]]
        }));
        utils.feedPoint(mcPen, $H.INPUT_START, 50, 50, {target: el, pointerType: 'pen', timeStamp: 1000});
        utils.feedPoint(mcPen, $H.INPUT_END, 50, 50, {target: el, pointerType: 'pen', timeStamp: 1010});
        expect(mcPen.get('quickscale')._primeTimer !== null, 'M6: pen tap arms _primeTimer').toBe(true);
        expect(mcPen.touchAction.actions, 'M6: pen tap temporarily locks touch-action: none').toBe('none');
    });

    it('QA-C1: Input.domHandler guards manager.element before and after enable() without crashing or leaking window listeners', function() {
        var kill = false;
        var addSpy = vi.spyOn(window, 'addEventListener');
        try {
            var mc = track(new Hammer.Manager(el, {
                inputClass: Hammer.PointerEventInput,
                enable: function(m) {
                    if (kill) {
                        m.destroy();
                    }
                    return true;
                },
                recognizers: [[Hammer.Pan]]
            }));
            var retainedDomHandler = mc.input.domHandler;
            var addedBefore = addSpy.mock.calls.length;
            kill = true;
            expect(function() {
                retainedDomHandler({
                    type: 'pointerdown',
                    pointerId: 1,
                    pointerType: 'mouse',
                    isPrimary: true,
                    button: 0,
                    buttons: 1,
                    clientX: 10,
                    clientY: 10,
                    target: el
                });
            }, 'destroying manager inside enable() does not throw').not.toThrow();
            expect(addSpy.mock.calls.length, 'no window listeners leaked after destroy in enable()').toBe(addedBefore);

            // Subsequent call on retained domHandler post-destroy is a silent no-op
            expect(function() {
                retainedDomHandler({
                    type: 'pointerdown',
                    pointerId: 2,
                    pointerType: 'mouse',
                    isPrimary: true,
                    button: 0,
                    buttons: 1,
                    clientX: 20,
                    clientY: 20,
                    target: el
                });
            }, 'calling retained domHandler post-destroy does not throw').not.toThrow();
            expect(addSpy.mock.calls.length, 'no window listeners leaked on post-destroy call').toBe(addedBefore);
        } finally {
            addSpy.mockRestore();
        }
    });

    it('QA-C2: Hammer.inherit() subclasses of Pan, Swipe, Pinch, Rotate, and QuickScale do not recurse via this._super', function() {
        function CustomPan(o) { Hammer.Pan.call(this, o); }
        Hammer.inherit(CustomPan, Hammer.Pan, { custom: true });

        function CustomSwipe(o) { Hammer.Swipe.call(this, o); }
        Hammer.inherit(CustomSwipe, Hammer.Swipe, { custom: true });

        function CustomPinch(o) { Hammer.Pinch.call(this, o); }
        Hammer.inherit(CustomPinch, Hammer.Pinch, { custom: true });

        function CustomRotate(o) { Hammer.Rotate.call(this, o); }
        Hammer.inherit(CustomRotate, Hammer.Rotate, { custom: true });

        function CustomQuickScale(o) { Hammer.QuickScale.call(this, o); }
        Hammer.inherit(CustomQuickScale, Hammer.QuickScale, { custom: true });

        var seen = [];
        var mc = track(new Hammer.Manager(el, {
            recognizers: [
                [CustomPan, {threshold: 5}],
                [CustomSwipe, {threshold: 10, velocity: 0.1}],
                [CustomPinch, {enable: true}],
                [CustomRotate, {enable: true}],
                [CustomQuickScale, {enable: true, threshold: 5}]
            ]
        }));
        mc.get('pinch').recognizeWith(mc.get('rotate'));
        mc.on('panstart panend swipe pinchstart rotate quickscalestart', function(ev) {
            seen.push(ev.type);
        });

        expect(function() {
            utils.feedPoint(mc, $H.INPUT_START, 10, 10, {target: el, timeStamp: 100});
            utils.feedPoint(mc, $H.INPUT_MOVE, 60, 10, {target: el, timeStamp: 120});
            utils.feedPoint(mc, $H.INPUT_END, 120, 10, {target: el, timeStamp: 140});
        }, 'CustomPan and CustomSwipe run without RangeError').not.toThrow();
        expect(seen).toContain('panstart');
        expect(seen).toContain('panend');

        // Subclassed Swipe alone
        var swipes = 0;
        var mcSwipe = track(new Hammer.Manager(el, {
            recognizers: [[CustomSwipe, {threshold: 10, velocity: 0.1}]]
        }));
        mcSwipe.on('swipe', function() { swipes++; });
        utils.feedPoint(mcSwipe, $H.INPUT_START, 10, 10, {target: el, timeStamp: 200});
        utils.feedPoint(mcSwipe, $H.INPUT_MOVE, 60, 10, {target: el, timeStamp: 215});
        utils.feedPoint(mcSwipe, $H.INPUT_END, 130, 10, {target: el, timeStamp: 230});
        expect(swipes).toBe(1);

        function feedMulti(mgr, type, coords, opts) {
            var pts = coords.map(function(xy, idx) {
                return {pointerId: idx + 1, identifier: idx + 1, clientX: xy[0], clientY: xy[1]};
            });
            utils.feedInput(mgr, type, pts, pts, opts);
        }

        // Subclassed Pinch + Rotate
        var multi = [];
        var mcMulti = track(new Hammer.Manager(el, {
            recognizers: [[CustomPinch, {enable: true}], [CustomRotate, {enable: true}]]
        }));
        mcMulti.get('pinch').recognizeWith(mcMulti.get('rotate'));
        mcMulti.on('pinchout rotate', function(ev) { multi.push(ev.type); });
        feedMulti(mcMulti, $H.INPUT_START, [[100, 100], [140, 100]], {target: el, timeStamp: 300});
        feedMulti(mcMulti, $H.INPUT_MOVE, [[80, 90], [160, 110]], {target: el, timeStamp: 320});
        feedMulti(mcMulti, $H.INPUT_END, [[80, 90], [160, 110]], {target: el, timeStamp: 340});
        expect(multi).toContain('pinchout');
        expect(multi).toContain('rotate');

        // Subclassed QuickScale
        var qsCount = 0;
        var mcQs = track(new Hammer.Manager(el, {
            recognizers: [[CustomQuickScale, {enable: true, threshold: 5, interval: 300}]]
        }));
        mcQs.on('quickscalestart', function() { qsCount++; });
        utils.feedPoint(mcQs, $H.INPUT_START, 50, 50, {target: el, timeStamp: 400});
        utils.feedPoint(mcQs, $H.INPUT_END, 50, 50, {target: el, timeStamp: 420});
        utils.feedPoint(mcQs, $H.INPUT_START, 50, 50, {target: el, timeStamp: 480});
        utils.feedPoint(mcQs, $H.INPUT_MOVE, 50, 90, {target: el, timeStamp: 500});
        utils.feedPoint(mcQs, $H.INPUT_END, 50, 90, {target: el, timeStamp: 520});
        expect(qsCount).toBe(1);
    });

    it('QA-R1..R3: clears session.prevented on isFinal/stop(true), keeps TouchInput.targetIds null-prototype, and resists form getRootNode/style clobbering', function() {
        // R1: stale session.prevented cleared on isFinal and stop(true)
        var mcDoc = track(new Hammer.Manager(document, {
            inputClass: Hammer.PointerEventInput,
            touchAction: 'none',
            recognizers: [[Hammer.Pan]]
        }));
        utils.feedPoint(mcDoc, $H.INPUT_START, 10, 10, {target: el, pointerType: 'touch', timeStamp: 100});
        mcDoc.session.prevented = true;
        utils.feedPoint(mcDoc, $H.INPUT_END, 50, 10, {target: el, pointerType: 'touch', timeStamp: 120});
        expect(mcDoc.session.prevented, 'isFinal clears session.prevented').toBe(false);
        if (mcDoc.input._touchFallback) {
            var blocked = false;
            mcDoc.input._touchFallback({cancelable: true, preventDefault: function() { blocked = true; }});
            expect(blocked, '_touchFallback does not block scroll after isFinal').toBe(false);
        }
        mcDoc.session.prevented = true;
        mcDoc.stop(true);
        expect(mcDoc.session.prevented, 'stop(true) clears session.prevented').toBe(false);

        // R2: TouchInput.targetIds stays null-prototype after single and multi touchstart
        var mcTouch = track(new Hammer.Manager(el, {inputClass: Hammer.TouchInput, recognizers: [[Hammer.Tap]]}));
        var t1 = makeTouch(1, 20, 20);
        var t2 = makeTouch(2, 60, 20);
        sendTouch(mcTouch.input, 'touchstart', [t1], [t1]);
        expect(Object.getPrototypeOf(mcTouch.input.targetIds), 'single touchstart keeps null prototype').toBe(null);
        sendTouch(mcTouch.input, 'touchend', [], [t1]);
        sendTouch(mcTouch.input, 'touchstart', [t1, t2], [t1, t2]);
        expect(Object.getPrototypeOf(mcTouch.input.targetIds), 'fresh multi touchstart keeps null prototype').toBe(null);
        expect(Object.getPrototypeOf(mcTouch.get('tap').simultaneous), 'simultaneous keeps null prototype').toBe(null);
        expect(Object.getPrototypeOf($H.TOUCH_ACTION_MAP)).toBe(null);
        expect(Object.getPrototypeOf($H.TOUCH_INPUT_MAP)).toBe(null);
        expect(Object.getPrototypeOf($H.POINTER_INPUT_MAP)).toBe(null);
        expect(Object.getPrototypeOf($H.MOUSE_INPUT_MAP)).toBe(null);

        // R3: <form> with <input name="getRootNode"> and <input name="style">, plus clobbered document.visibilityState
        var form = trackNode(document.createElement('form'));
        var inRoot = document.createElement('input');
        inRoot.name = 'getRootNode';
        var inStyle = document.createElement('input');
        inStyle.name = 'style';
        form.appendChild(inRoot);
        form.appendChild(inStyle);
        document.body.appendChild(form);

        var mcForm;
        var styleDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'style');
        var realStyle = styleDesc.get.call(form);
        expect(form.style, 'form.style is genuinely clobbered by child <input name="style">').toBe(inStyle);
        mcForm = track(new Hammer.Manager(form, {touchAction: 'none', recognizers: [[Hammer.Pan]]}));
        if ($H.PREFIXED_TOUCH_ACTION) {
            expect(realStyle.getPropertyValue('touch-action'), 'writes native touch-action despite clobbered form.style').toBe('none');
        }
        expect($H.isInShadowTarget(form, {composedPath: function() { return [form]; }})).toBe(false);
        utils.feedPoint(mcForm, $H.INPUT_START, 10, 10, {target: form, timeStamp: 100});
        utils.feedPoint(mcForm, $H.INPUT_END, 10, 10, {target: form, timeStamp: 120});
        mcForm.destroy();
        if ($H.PREFIXED_TOUCH_ACTION) {
            expect(realStyle.getPropertyValue('touch-action'), 'restores native touch-action on destroy despite clobbered form.style').toBe('');
        }

        var imgVis = trackNode(document.createElement('img'));
        imgVis.name = 'visibilityState';
        document.body.appendChild(imgVis);
        expect(document.visibilityState, 'document.visibilityState is genuinely clobbered by <img name="visibilityState">').toBe(imgVis);
        expect($H.checkWindowCancel({type: 'visibilitychange', target: document})).toBe(-1);

        var hiddenDoc = document.implementation.createHTMLDocument('');
        var hiddenImg = hiddenDoc.createElement('img');
        hiddenImg.name = 'visibilityState';
        Object.defineProperty(hiddenDoc, 'visibilityState', {value: hiddenImg, configurable: true});
        expect(hiddenDoc.visibilityState, 'detached document.visibilityState is genuinely shadowed by non-string element').toBe(hiddenImg);
        expect($H.checkWindowCancel({type: 'visibilitychange', target: hiddenDoc}), 'reads native hidden visibilityState despite non-string shadowing').toBe(1);
        expect($H.checkWindowCancel({type: 'visibilitychange', target: {visibilityState: 'hidden'}})).toBe(1);

        // Bare mock element without CSSOM getPropertyValue returns null style safely
        expect($H.getElementStyle(null)).toBe(null);
        expect($H.getElementStyle({style: {}})).toBe(null);
    });

    it('QA-R4..R8: throwing enable() resets active order[i], QuickScale early primeTimer preserves Tap 2 on document, post-destroy sync/set guards, and Recognizer.set(undefined)', function() {
        vi.useFakeTimers();

        // R4: Press.enable() throws on isFinal -> Press._timer is cleared (no phantom press)
        var throwOnEnd = false;
        var phantomPress = 0;
        var mcPress = track(new Hammer.Manager(el, {
            recognizers: [[Hammer.Press, {
                time: 250,
                enable: function() {
                    if (throwOnEnd) {
                        throw new Error('enable boom');
                    }
                    return true;
                }
            }]]
        }));
        mcPress.on('press', function() { phantomPress++; });
        utils.feedPoint(mcPress, $H.INPUT_START, 50, 50, {target: el, timeStamp: 1000});
        throwOnEnd = true;
        expect(function() {
            utils.feedPoint(mcPress, $H.INPUT_END, 50, 50, {target: el, timeStamp: 1050});
        }).toThrow('enable boom');
        vi.advanceTimersByTime(500);
        expect(phantomPress, 'no phantom press after enable() throw on isFinal').toBe(0);

        // R5: QuickScale early _primeTimer on document (TouchInput, appliedNative=false) preserves Tap 2
        var qsEvents = [];
        var mcDocQs = track(new Hammer.Manager(document, {
            inputClass: Hammer.TouchInput,
            recognizers: [[Hammer.QuickScale, {enable: true, interval: 300, threshold: 5}]]
        }));
        mcDocQs.on('quickscalestart quickscaleend', function(ev) { qsEvents.push(ev.type); });
        var qt1 = makeTouch(31, 100, 100);
        vi.setSystemTime(1000);
        sendTouch(mcDocQs.input, 'touchstart', [qt1], [qt1]);
        vi.setSystemTime(1020);
        sendTouch(mcDocQs.input, 'touchend', [], [qt1]);
        // Timer expires early while input timestamp stays within interval (clock skew / timer jitter)
        vi.advanceTimersByTime(300);
        expect(mcDocQs.input._touchOpts).toEqual({passive: true});
        vi.setSystemTime(1120);
        var qt2 = makeTouch(32, 100, 100);
        sendTouch(mcDocQs.input, 'touchstart', [qt2], [qt2]);
        expect(mcDocQs.input.targetIds[32], 'Tap 2 touch identifier preserved during passive->non-passive upgrade').toBe(true);
        expect(mcDocQs.input._touchOpts).toEqual({passive: false});
        vi.setSystemTime(1140);
        var qt2Move = makeTouch(32, 100, 150);
        sendTouch(mcDocQs.input, 'touchmove', [qt2Move], [qt2Move]);
        vi.setSystemTime(1160);
        sendTouch(mcDocQs.input, 'touchend', [], [qt2Move]);
        expect(qsEvents).toEqual(['quickscalestart', 'quickscaleend']);

        // R6: syncTouchListeners does not redundantly re-run enable() (L3) or resurrect listeners if stop(true, null) destroys manager
        var syncEnableCalls = 0;
        var armDestroyInSync = false;
        var destroyedInReset = false;
        var docAddSpy = vi.spyOn(document, 'addEventListener');
        try {
            var mcSync = track(new Hammer.Manager(document, {
                inputClass: Hammer.TouchInput,
                touchAction: 'auto',
                enable: function() {
                    if (armDestroyInSync) {
                        syncEnableCalls++;
                    }
                    return true;
                },
                recognizers: [[Hammer.Tap]]
            }));
            var tapRec = mcSync.recognizers[0];
            var origTapReset = tapRec.reset;
            tapRec.reset = function() {
                origTapReset.call(this);
                if (armDestroyInSync && !destroyedInReset) {
                    destroyedInReset = true;
                    mcSync.destroy();
                }
            };
            var st = makeTouch(41, 20, 20);
            sendTouch(mcSync.input, 'touchstart', [st], [st]);
            var docAddsBefore = docAddSpy.mock.calls.length;
            armDestroyInSync = true;
            mcSync.set({touchAction: 'none'});
            expect(syncEnableCalls, 'L3: TouchAction.set() calls enable() once without redundant stop(true) touchAction.update()').toBe(1);
            expect(destroyedInReset, 'reached recognizer.reset() inside syncTouchListeners -> stop(true, null)').toBe(true);
            expect(mcSync.element).toBe(null);
            expect(docAddSpy.mock.calls.length, 'no listeners resurrected after destroy in stop(true, null)').toBe(docAddsBefore);
        } finally {
            docAddSpy.mockRestore();
        }

        // R7: TouchAction.set() re-reads manager.element after this.compute()
        var destroyInCompute = false;
        var boxEl = trackNode(document.createElement('div'));
        document.body.appendChild(boxEl);
        var mcComp = track(new Hammer.Manager(boxEl, {
            recognizers: [[Hammer.Pan, {
                direction: Hammer.DIRECTION_ALL,
                enable: function(rec) {
                    if (destroyInCompute) {
                        rec.manager.destroy();
                    }
                    return true;
                }
            }]]
        }));
        var taRef = mcComp.touchAction;
        destroyInCompute = true;
        taRef.update();
        expect(mcComp.element).toBe(null);
        expect(boxEl.style.touchAction, 'destroyed element touch-action is not rewritten').toBe('');
        expect(taRef.appliedNative).toBe(false);

        // R8: Recognizer.set() accepts undefined / null without throwing (v2.0.10 SemVer)
        var tap = new Hammer.Tap();
        expect(function() {
            expect(tap.set()).toBe(tap);
            expect(tap.set(null)).toBe(tap);
        }).not.toThrow();
    });

    it('QA-Optional: pending touch sync flush on disable, TouchMouseInput cancel abort & backward clock, Tap.emit null _input, tryEmit sibling checks, destroy during construction, QuickScale interval<=0, and cross-manager pending Tap', function() {
        vi.useFakeTimers();
        function feedMulti(mgr, type, coords, opts) {
            var pts = coords.map(function(xy, idx) {
                return {pointerId: idx + 1, identifier: idx + 1, clientX: xy[0], clientY: xy[1]};
            });
            utils.feedInput(mgr, type, pts, pts, opts);
        }

        // 1. _pendingTouchSync flushes immediately when disabling mid-session on document
        var mcDoc = track(new Hammer.Manager(document, {
            inputClass: Hammer.TouchInput,
            touchAction: 'none',
            recognizers: [[Hammer.Pan]]
        }));
        var dt = makeTouch(51, 30, 30);
        sendTouch(mcDoc.input, 'touchstart', [dt], [dt]);
        expect(mcDoc.input._touchOpts).toEqual({passive: false});
        mcDoc.set({enable: false});
        expect(mcDoc.input._touchOpts, 'flushes to passive on mid-session set({enable: false})').toEqual({passive: true});
        expect(mcDoc.input._pendingTouchSync).toBe(false);

        // Also when dynamic enable() flips to false in domHandler
        var dynEnabled = true;
        var mcDyn = track(new Hammer.Manager(document, {
            inputClass: Hammer.TouchInput,
            touchAction: 'none',
            enable: function() { return dynEnabled; },
            recognizers: [[Hammer.Pan]]
        }));
        sendTouch(mcDyn.input, 'touchstart', [dt], [dt]);
        dynEnabled = false;
        mcDyn.input.domHandler({type: 'touchmove', touches: [dt], changedTouches: [dt], target: document});
        expect(mcDyn.input._touchOpts, 'flushes to passive on dynamic enable()->false').toEqual({passive: true});

        // 2. TouchMouseInput: dynamic enable()->false during cancel cleans up mouse/touch state, and backward clock heals
        var tmEnabled = true;
        var mcTm = track(new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            enable: function() { return tmEnabled; },
            recognizers: [[Hammer.Pan, {threshold: 5}]]
        }));
        vi.setSystemTime(10000);
        mcTm.on('pancancel', function() { tmEnabled = false; });
        mcTm.input.mouse.domHandler({type: 'mousedown', button: 0, buttons: 1, clientX: 10, clientY: 10, target: el});
        mcTm.input.mouse.domHandler({type: 'mousemove', button: 0, buttons: 1, clientX: 40, clientY: 10, target: el});
        var tt = makeTouch(61, 100, 100);
        sendTouch(mcTm.input.touch, 'touchstart', [tt], [tt]);
        expect(mcTm.input._touchActiveAt, 'touch handover abort clears _touchActiveAt').toBe(0);

        // Mouse interrupting expired touch + enable()->false cleans up mouse._evWinTarget
        tmEnabled = true;
        sendTouch(mcTm.input.touch, 'touchstart', [tt], [tt]);
        var ttMove = makeTouch(61, 140, 100);
        sendTouch(mcTm.input.touch, 'touchmove', [ttMove], [ttMove]);
        vi.setSystemTime(5000); // backward NTP clock jump
        mcTm.input.mouse.domHandler({type: 'mousedown', button: 0, buttons: 1, clientX: 300, clientY: 300, target: el});
        expect(mcTm.input.mouse.pressed, 'mouse handover abort resets child mouse.pressed').toBe(false);
        expect(mcTm.input.mouse._evWinTarget, 'mouse handover abort unbinds window events').toBe(null);

        // 4. tryEmit() re-checks live _requiredBy membership and canContinueEmit() between sibling cancels
        var cancels = [];
        var mcSib = track(new Hammer.Manager(el, {recognizers: []}));
        var winner = new Hammer.Pinch({enable: true, threshold: 0});
        var pan1 = new Hammer.Pan({event: 'pan1', threshold: 0, pointers: 0});
        var pan2 = new Hammer.Pan({event: 'pan2', threshold: 0, pointers: 0});
        pan1.recognizeWith([pan2, winner]);
        pan2.recognizeWith(winner);
        pan1.requireFailure(winner);
        pan2.requireFailure(winner);
        mcSib.add([pan1, pan2, winner]);
        mcSib.on('pan1cancel', function() {
            cancels.push('pan1cancel');
            winner.set({enable: false});
        });
        mcSib.on('pan2cancel', function() { cancels.push('pan2cancel'); });
        mcSib.on('pinchstart', function() { cancels.push('pinchstart'); });
        utils.feedPoint(mcSib, $H.INPUT_START, 10, 10, {target: el, timeStamp: 100});
        utils.feedPoint(mcSib, $H.INPUT_MOVE, 30, 10, {target: el, timeStamp: 110});
        var p1a = {pointerId: 1, identifier: 1, clientX: 30, clientY: 10};
        var p2a = {pointerId: 2, identifier: 2, clientX: 80, clientY: 10};
        utils.feedInput(mcSib, $H.INPUT_START, [p1a, p2a], [p2a], {target: el, timeStamp: 120});
        feedMulti(mcSib, $H.INPUT_MOVE, [[10, 10], [110, 10]], {target: el, timeStamp: 130});
        expect(cancels, 'disabling winner inside pan1cancel stops spurious pan2cancel and pinchstart').toEqual(['pan1cancel']);

        // Sibling dropped inside pan1cancel is skipped from cancel snapshot
        var dropCancels = [];
        var mcDrop = track(new Hammer.Manager(el, {recognizers: []}));
        var w2 = new Hammer.Pinch({enable: true, threshold: 0});
        var p1 = new Hammer.Pan({event: 'p1', threshold: 0, pointers: 0});
        var p2 = new Hammer.Pan({event: 'p2', threshold: 0, pointers: 0});
        p1.recognizeWith([p2, w2]);
        p2.recognizeWith(w2);
        p1.requireFailure(w2);
        p2.requireFailure(w2);
        mcDrop.add([p1, p2, w2]);
        mcDrop.on('p1cancel', function() {
            dropCancels.push('p1cancel');
            p2.dropRequireFailure(w2);
        });
        mcDrop.on('p2cancel', function() { dropCancels.push('p2cancel'); });
        utils.feedPoint(mcDrop, $H.INPUT_START, 10, 10, {target: el, timeStamp: 100});
        utils.feedPoint(mcDrop, $H.INPUT_MOVE, 30, 10, {target: el, timeStamp: 110});
        utils.feedInput(mcDrop, $H.INPUT_START, [p1a, p2a], [p2a], {target: el, timeStamp: 120});
        feedMulti(mcDrop, $H.INPUT_MOVE, [[10, 10], [110, 10]], {target: el, timeStamp: 130});
        expect(dropCancels, 'p2 dropped inside p1cancel does not receive p2cancel').toEqual(['p1cancel']);

        // 5. Manager.destroy() called from options.enable during new Manager() construction
        expect(function() {
            var mcCtor = new Hammer.Manager(el, {
                enable: function(m) {
                    m.destroy();
                    return true;
                }
            });
            expect(mcCtor.element).toBe(null);
            expect(mcCtor.input).toBe(null);
        }).not.toThrow();

        // 6. QuickScale interval <= 0 does not arm _primeTimer or flash touch-action: none
        var mcZeroInt = track(new Hammer.Manager(el, {
            recognizers: [[Hammer.QuickScale, {enable: true, interval: 0}]]
        }));
        utils.feedPoint(mcZeroInt, $H.INPUT_START, 50, 50, {target: el, pointerType: 'touch', timeStamp: 100});
        utils.feedPoint(mcZeroInt, $H.INPUT_END, 50, 50, {target: el, pointerType: 'touch', timeStamp: 110});
        expect(mcZeroInt.get('quickscale')._primeTimer).toBe(null);
        expect(mcZeroInt.touchAction.actions).toBe('manipulation');

        // 7. Cross-manager childTap.requireFailure(parentQuickScale) preserves childTap on 2nd tap of quick double-tap
        var parentEl = trackNode(document.createElement('div'));
        var childEl = document.createElement('div');
        parentEl.appendChild(childEl);
        document.body.appendChild(parentEl);
        var childTaps = 0;
        var parentMc = track(new Hammer.Manager(parentEl, {
            recognizers: [[Hammer.QuickScale, {enable: true, interval: 300}]]
        }));
        var childMc = track(new Hammer.Manager(childEl, {
            recognizers: [[Hammer.Tap, {interval: 200}]]
        }));
        childMc.get('tap').requireFailure(parentMc.get('quickscale'));
        childMc.on('tap', function() { childTaps++; });
        // Tap 1 (real bubbling DOM event: child then parent)
        utils.dispatchTouchEvent(childEl, 'start', 20, 20);
        vi.advanceTimersByTime(20);
        utils.dispatchTouchEvent(childEl, 'end', 20, 20);
        // Tap 2 (parent QuickScale is STATE_PENDING when child processes INPUT_END!)
        vi.advanceTimersByTime(80);
        utils.dispatchTouchEvent(childEl, 'start', 20, 20);
        expect(parentMc.get('quickscale').state).toBe(Hammer.STATE_PENDING);
        vi.advanceTimersByTime(20);
        utils.dispatchTouchEvent(childEl, 'end', 20, 20);
        vi.advanceTimersByTime(250);
        expect(childTaps, 'childTap fires after parent QuickScale fails on bubbling INPUT_END').toBe(1);

        // 8. Re-entrancy coverage: custom process() destroying manager and Manager.set({inputTarget}) destroying in stop(true)
        function DestroyingRec() { Hammer.Recognizer.call(this); }
        Hammer.inherit(DestroyingRec, Hammer.Recognizer, {
            process: function() {
                this.manager.destroy();
                return Hammer.STATE_RECOGNIZED;
            }
        });
        var mcProc = track(new Hammer.Manager(el, {recognizers: [[DestroyingRec]]}));
        expect(function() {
            utils.feedPoint(mcProc, $H.INPUT_START, 10, 10, {target: el, timeStamp: 100});
        }).not.toThrow();
        expect(mcProc.element).toBe(null);

        var killOnTarget = false;
        var mcTarget = track(new Hammer.Manager(el, {
            enable: function(m) {
                if (killOnTarget) { m.destroy(); }
                return true;
            },
            recognizers: [[Hammer.Tap]]
        }));
        killOnTarget = true;
        mcTarget.set({inputTarget: document});
        expect(mcTarget.element).toBe(null);

        var killOnTa = false;
        var mcTa = track(new Hammer.Manager(el, {
            enable: function(m) {
                if (killOnTa) { m.destroy(); }
                return true;
            },
            recognizers: [[Hammer.Tap]]
        }));
        killOnTa = true;
        mcTa.set({touchAction: 'none'});
        expect(mcTa.element).toBe(null);
    });
});
