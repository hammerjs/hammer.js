import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { utils } from '../helpers/utils.js';

/**
 * Browser, OS, Hardware & W3C Spec Interoperability Suite.
 *
 * Derived directly from the `research` branch (7334e12) covering:
 * - W3C Pointer Events L3 REC / PE L4 WD / Touch Events L2 (Ch. 10, 11)
 * - Blink 3146de2e, WebKit 61a42e40, Gecko 3b9fb2f9 internals (Ch. 12–15)
 * - Safari/WebKit, Chromium, Gecko & Trackpad quirks W1–W65 (Ch. 16–19)
 * - Capacitive hardware, signal math, AOSP, Darwin/IOKit, HID/Win32/Wayland (Ch. 01–09)
 * - Real-world postmortems, safety-critical/tabletop, RTL/writing-modes (Ch. 20–23)
 * - Testing regression checklist T01–T41 (reference/testing_decision_guide.md)
 */

let el;
let trackedManagers = [];
let trackedNodes = [];

function track(mc) {
    trackedManagers.push(mc);
    return mc;
}

function trackNode(node) {
    trackedNodes.push(node);
    return node;
}

function pe(type, id, x, y, extra) {
    const isEnd = type === 'pointerup' || type === 'pointercancel' || type === 'lostpointercapture';
    return Object.assign({
        type,
        pointerId: id,
        pointerType: 'touch',
        isPrimary: true,
        button: type === 'pointermove' ? -1 : 0,
        buttons: isEnd ? 0 : 1,
        clientX: x,
        clientY: y,
        screenX: x,
        screenY: y,
        pageX: x,
        pageY: y,
        width: 1,
        height: 1,
        pressure: isEnd ? 0 : 0.5,
        target: el,
        cancelable: type !== 'pointercancel' && type !== 'lostpointercapture',
        preventDefault() {},
    }, extra);
}

function feedVelocity(session, eventType, wallTime, deltaX, deltaY, hwTime, extra) {
    const srcEvent = Object.assign({
        timeStamp: hwTime !== undefined ? hwTime : wallTime,
        clientX: deltaX,
        clientY: deltaY,
    }, extra && extra.srcEvent);
    const inp = Object.assign({
        eventType,
        timeStamp: wallTime,
        deltaX,
        deltaY,
        pointers: [{ clientX: deltaX, clientY: deltaY }],
        srcEvent,
    }, extra);
    inp.srcEvent = srcEvent;
    $H.computeIntervalInputData(session, inp);
    session.prevInput = inp;
    return inp;
}

function feedInputData(mgr, type, pointers, changed, hwTime) {
    const inp = {
        eventType: type,
        pointers,
        changedPointers: changed || pointers,
        pointerType: 'touch',
        srcEvent: { target: el, timeStamp: hwTime },
    };
    $H.computeInputData(mgr, inp);
    mgr.session.prevInput = inp;
    return inp;
}

function withTouchActionMap(overrides, fn) {
    const map = $H.TOUCH_ACTION_MAP;
    const keys = Object.keys(overrides);
    const saved = {};
    for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        saved[k] = Object.prototype.hasOwnProperty.call(map, k) ? map[k] : undefined;
        map[k] = overrides[k];
    }
    try {
        return fn();
    } finally {
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            if (saved[k] === undefined) {
                delete map[k];
            } else {
                map[k] = saved[k];
            }
        }
    }
}

beforeEach(() => {
    el = utils.createHitArea(null, { width: '400px', height: '300px' });
    trackedManagers = [];
    trackedNodes = [];
});

afterEach(() => {
    while (trackedManagers.length > 0) {
        trackedManagers.pop().destroy();
    }
    while (trackedNodes.length > 0) {
        trackedNodes.pop().remove();
    }
    vi.useRealTimers();
});

describe('Browser/OS Interop — A. Pointer Events L3 & Engine Internals', () => {
    it('W1 / T01: Blink & WebKit zeroed (0,0) view:null pointercancel preserves cached coords, while genuine (0,y)/(x,0) edge cancels pass through', () => {
        // Ref: Blink pointer_event_factory.cc:429-452; WebKit PointerCaptureController.cpp:744-752
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan, { direction: Hammer.DIRECTION_ALL, threshold: 5 }]],
        }));
        const cancels = [];
        mc.on('pancancel', (ev) => cancels.push({ x: ev.center.x, y: ev.center.y, srcX: ev.srcEvent.clientX, srcY: ev.srcEvent.clientY }));

        // 1. Out-of-band zeroed cancel (view: null, button: 0, buttons: 0, pressure: 0, width/height: 1)
        mc.input.handler(pe('pointerdown', 10, 120, 180));
        mc.input.handler(pe('pointermove', 10, 160, 180));
        mc.input.handler(pe('pointercancel', 10, 0, 0, { view: null, button: 0, buttons: 0, pressure: 0, width: 1, height: 1 }));
        expect(cancels[0]).toEqual({ x: 160, y: 180, srcX: 0, srcY: 0 });

        // 2. Genuine left-edge (0, 45) cancel is NOT treated as zeroed origin
        mc.input.handler(pe('pointerdown', 11, 40, 45));
        mc.input.handler(pe('pointermove', 11, 10, 45));
        mc.input.handler(pe('pointercancel', 11, 0, 45, { view: window }));
        expect(cancels[1]).toEqual({ x: 0, y: 45, srcX: 0, srcY: 45 });

        // 3. Genuine top-edge (45, 0) cancel is NOT treated as zeroed origin
        mc.input.handler(pe('pointerdown', 12, 45, 40));
        mc.input.handler(pe('pointermove', 12, 45, 10));
        mc.input.handler(pe('pointercancel', 12, 45, 0, { view: window }));
        expect(cancels[2]).toEqual({ x: 45, y: 0, srcX: 45, srcY: 0 });
    });

    it('W2 / T02 (R-W2): pagehide (bfcache / mobile Safari navigation) cancels active PointerEventInput and MouseInput gestures', () => {
        // Ref: reference/browser_quirks_and_workarounds.md W2; reference/testing_decision_guide.md T02
        const peMgr = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const peEvents = utils.recordEvents(peMgr, 'panstart pancancel');
        peMgr.input.handler(pe('pointerdown', 1, 20, 20));
        peMgr.input.handler(pe('pointermove', 1, 60, 20));
        window.dispatchEvent(new Event('pagehide'));
        expect(peEvents, 'PointerEventInput emits pancancel on window pagehide').toEqual(['panstart', 'pancancel']);
        expect(peMgr.input.store.length, 'PointerEventInput clears store on pagehide').toBe(0);

        const mouseMgr = track(new Hammer.Manager(el, {
            inputClass: Hammer.MouseInput,
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const mouseEvents = utils.recordEvents(mouseMgr, 'panstart pancancel');
        el.dispatchEvent(new MouseEvent('mousedown', { button: 0, buttons: 1, clientX: 20, clientY: 20, bubbles: true }));
        window.dispatchEvent(new MouseEvent('mousemove', { button: 0, buttons: 1, clientX: 60, clientY: 20, bubbles: true }));
        window.dispatchEvent(new Event('pagehide'));
        expect(mouseEvents, 'MouseInput emits pancancel on window pagehide').toEqual(['panstart', 'pancancel']);
        expect(mouseMgr.input.pressed, 'MouseInput resets pressed on pagehide').toBe(false);
    });

    it('W4 / T04: handles opaque, falsy (0), negative (-1, -2147483648), and max 32-bit pointerIds (Firefox mouse, keyboard, iOS arc4random)', () => {
        // Ref: Gecko widget/MouseEvents.h:59 (mouse=0); Chrome 92+/FF 129+/Safari 18.2+ (keyboard=-1); WebKit iOS arc4random()
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Tap]],
        }));
        let taps = 0;
        mc.on('tap', () => { taps++; });

        const ids = [
            { id: 0, pointerType: 'mouse' },
            { id: 1, pointerType: 'mouse' },
            { id: 2147483647, pointerType: 'touch' },
            { id: -2147483648, pointerType: 'touch' },
            { id: 4294967295, pointerType: 'touch' },
        ];
        for (const entry of ids) {
            mc.input.handler(pe('pointerdown', entry.id, 50, 50, { pointerType: entry.pointerType, isPrimary: true }));
            mc.input.handler(pe('pointerup', entry.id, 50, 50, { pointerType: entry.pointerType, isPrimary: true }));
        }
        // Stray keyboard-originated pointerId: -1 release without pointerdown is ignored safely
        mc.input.handler(pe('pointerup', -1, 0, 0, { pointerType: '', isPrimary: false }));
        expect(taps).toBe(ids.length);
        expect(mc.input.store.length).toBe(0);
    });

    it('W4 / T04 (R-W4): concurrent iOS touch pointerId 1 (arc4random wrap UINT_MAX->1) does not collide with mouse pointerId 1', () => {
        // Ref: WebKit PointerID.h:30-32, WKTouchEventsGestureRecognizer.mm:67-74,324-337
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [],
        }));
        mc.input.handler(pe('pointerdown', 1, 20, 20, { pointerType: 'mouse', isPrimary: true }));
        mc.input.handler(pe('pointerdown', 1, 150, 150, { pointerType: 'touch', isPrimary: true }));
        expect(mc.input.store.length, 'mouse:1 and touch:1 coexist as distinct active pointers').toBe(2);

        mc.input.handler(pe('pointerup', 1, 150, 150, { pointerType: 'touch', isPrimary: true }));
        expect(mc.input.store.length, 'lifting touch:1 leaves mouse:1 intact').toBe(1);
        expect(mc.input.store[0].pointerType).toBe('mouse');
        expect(mc.input.store[0].clientX).toBe(20);

        mc.input.handler(pe('pointerup', 1, 20, 20, { pointerType: 'mouse', isPrimary: true }));
        expect(mc.input.store.length).toBe(0);
    });

    it('W5 / T08 (R-W5): WebKit multi-touch DOM removal (lostpointercapture only for 1st pointer) also cleans up disconnected sibling pointers', () => {
        // Ref: WebKit PointerCaptureController.cpp:165-183 (L180 early return), webkit.org/b/221342
        const removedChild = trackNode(document.createElement('div'));
        const connectedChild = trackNode(document.createElement('div'));
        el.appendChild(removedChild);
        el.appendChild(connectedChild);

        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan, { pointers: 0, threshold: 5 }]],
        }));
        mc.input.handler(pe('pointerdown', 10, 40, 40, { target: removedChild, isPrimary: true }));
        mc.input.handler(pe('pointerdown', 11, 120, 40, { target: removedChild, isPrimary: false }));
        mc.input.handler(pe('pointerdown', 12, 200, 40, { target: connectedChild, isPrimary: false }));
        expect(mc.input.store.length).toBe(3);

        // Detach removedChild; WebKit fires lostpointercapture on document ONLY for the first pointer (10)
        removedChild.remove();
        mc.input.handler(pe('lostpointercapture', 10, 0, 0, { target: document, buttons: 0 }));

        expect(
            mc.input.store.map((p) => p.pointerId),
            'both disconnected pointers (10, 11) cancelled while connected pointer (12) survives',
        ).toEqual([12]);
    });

    it('Appendix A §9.8.A #4 (R-LPC): detached document lostpointercapture with empty pointerType still clears tracked pointer under restricted pointerTypes', () => {
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            pointerTypes: ['touch'],
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const events = [];
        mc.on('panstart pancancel', (ev) => events.push({ type: ev.type, x: ev.center.x }));

        mc.input.handler(pe('pointerdown', 4, 20, 20, { pointerType: 'touch' }));
        mc.input.handler(pe('pointermove', 4, 65, 20, { pointerType: 'touch' }));
        mc.input.handler(pe('lostpointercapture', 4, 0, 0, { pointerType: '', target: document, buttons: 0 }));

        expect(mc.input.store.length, 'tracked pointer removed despite empty pointerType on lostpointercapture').toBe(0);
        expect(events).toEqual([{ type: 'panstart', x: 65 }, { type: 'pancancel', x: 65 }]);
    });

    it('W7/W8/WK-02/WK-03/CR-14/CR-21: chorded mouse buttons, pressure:0 active touch, legacy iOS 13 touch buttons:0, S-Pen hover, and width:1 pointerup', () => {
        // Ref: Ch. 16 §5.5.2 (Bug 201770), §5.8.3 (PointerEventIOS.cpp:116); Ch. 17 §6.2.12, §6.2.16 (crbug/40241490)
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const log = [];
        mc.on('panstart panmove panend', (ev) => log.push(`${ev.type}:${ev.pointerType}:${ev.deltaX}`));

        // 1. S-Pen hover stream (buttons: 0, pressure: 0) before any pointerdown is completely ignored
        mc.input.handler(pe('pointermove', 50, 10, 10, { pointerType: 'pen', buttons: 0, pressure: 0 }));
        mc.input.handler(pe('pointermove', 50, 80, 10, { pointerType: 'pen', buttons: 0, pressure: 0 }));
        expect(log).toEqual([]);

        // 2. Active touch with pressure: 0 (iPhone non-3D-Touch) and buttons: 0 on move (legacy iOS 13.0–13.1) + width reset to 1 on pointerup
        mc.input.handler(pe('pointerdown', 2, 10, 10, { pointerType: 'touch', pressure: 0, width: 28, height: 28 }));
        mc.input.handler(pe('pointermove', 2, 40, 10, { pointerType: 'touch', pressure: 0, buttons: 0, width: 32, height: 32 }));
        mc.input.handler(pe('pointerup', 2, 55, 10, { pointerType: 'touch', pressure: 0, buttons: 0, width: 1, height: 1 }));
        expect(log).toEqual(['panstart:touch:30', 'panend:touch:45']);

        // 3. Full W3C chorded mouse trace: L down (0,1) -> R down (2,3) -> move (-1,3) -> L up (0,2) -> R up (2,0)
        log.length = 0;
        mc.input.handler(pe('pointerdown', 1, 10, 10, { pointerType: 'mouse', button: 0, buttons: 1, pressure: 0 }));
        mc.input.handler(pe('pointermove', 1, 25, 10, { pointerType: 'mouse', button: 2, buttons: 3, pressure: 0 }));
        mc.input.handler(pe('pointermove', 1, 45, 10, { pointerType: 'mouse', button: -1, buttons: 3, pressure: 0 }));
        mc.input.handler(pe('pointermove', 1, 60, 10, { pointerType: 'mouse', button: 0, buttons: 2, pressure: 0 }));
        mc.input.handler(pe('pointerup', 1, 90, 10, { pointerType: 'mouse', button: 2, buttons: 0, pressure: 0 }));
        expect(log).toEqual(['panstart:mouse:15', 'panmove:mouse:35', 'panend:mouse:50']);
        expect(mc.input.store.length).toBe(0);
    });

    it('W7 / PE L3 §5.2.3 (L1): chorded primary left-button press via pointermove (button:0, buttons:3) while right button held', () => {
        // Ref: W3C PE L3 §5.2.3; contrasts with MouseInput which already passes this at mouse.test.js:158-163
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const events = utils.recordEvents(mc, 'panstart panend');
        // Secondary move without primary button stays ignored; releasing clears chord tracking
        mc.input.handler(pe('pointerdown', 1, 10, 10, { pointerType: 'mouse', button: 2, buttons: 2 }));
        mc.input.handler(pe('pointermove', 1, 15, 10, { pointerType: 'mouse', button: -1, buttons: 2 }));
        mc.input.handler(pe('pointerup', 1, 15, 10, { pointerType: 'mouse', button: 2, buttons: 0 }));
        expect(mc.input._chords.length).toBe(0);
        // Chorded primary left press via pointermove (explicit button:0 and coalesced button:-1)
        mc.input.handler(pe('pointerdown', 1, 10, 10, { pointerType: 'mouse', button: 2, buttons: 2 }));
        mc.input.handler(pe('pointermove', 1, 10, 10, { pointerType: 'mouse', button: 0, buttons: 3 }));
        mc.input.handler(pe('pointermove', 1, 45, 10, { pointerType: 'mouse', button: -1, buttons: 3 }));
        mc.input.handler(pe('pointermove', 1, 45, 10, { pointerType: 'mouse', button: 0, buttons: 2 }));
        mc.input.handler(pe('pointerup', 1, 45, 10, { pointerType: 'mouse', button: 2, buttons: 0 }));
        mc.input.handler(pe('pointerdown', 1, 10, 10, { pointerType: 'mouse', button: 2, buttons: 2 }));
        mc.input.handler(pe('pointermove', 1, 12, 10, { pointerType: 'mouse', button: -1, buttons: 3 }));
        mc.input.handler(pe('pointermove', 1, 50, 10, { pointerType: 'mouse', button: -1, buttons: 3 }));
        mc.input.handler(pe('pointerup', 1, 50, 10, { pointerType: 'mouse', button: 0, buttons: 0 }));
        expect(events).toEqual(['panstart', 'panend', 'panstart', 'panend']);
    });

    it('W9 / M2: unprevented contextmenu (w3c/pointerevents#407, macOS Ctrl+left-click) cancels active PointerEventInput & MouseInput while prevented keeps dragging', () => {
        // Ref: Ch. 16 §5.4.3 & §5.6.6 (Safari <26.2, macOS Ctrl+click); Ch. 17 §6.2.4 (Android Chrome long-press)
        const peMgr = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const peEvents = utils.recordEvents(peMgr, 'panstart pancancel');
        peMgr.input.handler(pe('pointerdown', 1, 20, 20, { pointerType: 'mouse', button: 0, buttons: 1, ctrlKey: true }));
        peMgr.input.handler(pe('pointermove', 1, 60, 20, { pointerType: 'mouse', button: -1, buttons: 1, ctrlKey: true }));
        const prevented = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        prevented.preventDefault();
        window.dispatchEvent(prevented);
        expect(peEvents, 'prevented contextmenu does not cancel active drag').toEqual(['panstart']);
        window.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        expect(peEvents, 'unprevented contextmenu cancels active PointerEventInput drag').toEqual(['panstart', 'pancancel']);
        expect(peMgr.input.store.length).toBe(0);

        const mouseMgr = track(new Hammer.Manager(el, {
            inputClass: Hammer.MouseInput,
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const mouseEvents = utils.recordEvents(mouseMgr, 'panstart pancancel');
        el.dispatchEvent(new MouseEvent('mousedown', { button: 0, buttons: 1, clientX: 20, clientY: 20, ctrlKey: true, bubbles: true }));
        window.dispatchEvent(new MouseEvent('mousemove', { button: 0, buttons: 1, clientX: 60, clientY: 20, ctrlKey: true, bubbles: true }));
        window.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        expect(mouseEvents, 'unprevented contextmenu cancels active MouseInput drag').toEqual(['panstart', 'pancancel']);
        expect(mouseMgr.input.pressed).toBe(false);
    });

    it('touch long press contextmenu does not cancel active PointerEventInput gesture', () => {
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan]],
        }));
        const events = utils.recordEvents(mc, 'panstart pancancel panend');
        mc.input.handler(pe('pointerdown', 1, 20, 20));
        window.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        mc.input.handler(pe('pointermove', 1, 60, 20));
        mc.input.handler(pe('pointerup', 1, 60, 20));
        expect(events).toEqual(['panstart', 'panend']);
    });

    it('W19 / T09 / Ch.06 §15.6.3 (R-W19): Android API 33 single-pointer palm pointercancel on pointers:0 Pan keeps surviving pen/finger continuous', () => {
        // Ref: src/recognizers/attribute.js:50 blindly returns STATE_CANCELLED on partial INPUT_CANCEL even when remaining >= _minPointers
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan, { pointers: 0, threshold: 5 }]],
        }));
        const moves = [];
        mc.on('panstart panmove panend pancancel', (ev) => moves.push({ type: ev.type, dx: ev.deltaX, count: ev.pointers.length }));

        // Pen (id=1) starts, accidental palm (id=2) lands -> Android API 33 FLAG_CANCELED cancels ONLY id=2
        mc.input.handler(pe('pointerdown', 1, 100, 100, { pointerType: 'pen', isPrimary: true }));
        mc.input.handler(pe('pointermove', 1, 120, 100, { pointerType: 'pen', isPrimary: true }));
        mc.input.handler(pe('pointerdown', 2, 300, 200, { pointerType: 'touch', isPrimary: true, width: 90, height: 90 }));
        mc.input.handler(pe('pointercancel', 2, 0, 0, { pointerType: 'touch', isPrimary: true }));
        mc.input.handler(pe('pointermove', 1, 120, 100, { pointerType: 'pen', isPrimary: true }));
        mc.input.handler(pe('pointermove', 1, 145, 100, { pointerType: 'pen', isPrimary: true }));
        mc.input.handler(pe('pointerup', 1, 145, 100, { pointerType: 'pen', isPrimary: true }));

        expect(moves.filter((m) => m.type === 'pancancel'), 'partial palm pointercancel must not abort surviving pen stroke').toEqual([]);
        expect(moves.at(-1)).toEqual({ type: 'panend', dx: 45, count: 1 });
    });

    it('Ch.09 §17.4.1: Wayland wl_touch::cancel() global cancel clears all active contacts and emits pancancel', () => {
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan, { pointers: 0, threshold: 5 }]],
        }));
        const events = utils.recordEvents(mc, 'panstart pancancel');
        mc.input.handler(pe('pointerdown', 3, 50, 50, { isPrimary: true }));
        mc.input.handler(pe('pointerdown', 4, 150, 50, { isPrimary: false }));
        mc.input.handler(pe('pointermove', 3, 90, 50, { isPrimary: true }));
        mc.input.handler(pe('pointercancel', 3, 0, 0, { isPrimary: true }));
        mc.input.handler(pe('pointercancel', 4, 0, 0, { isPrimary: false }));
        expect(mc.input.store.length).toBe(0);
        expect(events).toEqual(['panstart', 'pancancel']);
    });

    it('PE L3 §19.5.1 & W54 (Android 14+ touchpad): zero active isPrimary pointers and mixed mouse-hover -> fake 2F touch pinch work cleanly', () => {
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [
                [Hammer.Pan, { pointers: 0, threshold: 5 }],
                [Hammer.Pinch, { enable: true, threshold: 0.05 }, ['pan']],
            ],
        }));
        const events = utils.recordEvents(mc, 'panstart panend pinchstart pinchend');

        // 1. Cross-app primary finger elsewhere -> target only sees isPrimary: false touch
        mc.input.handler(pe('pointerdown', 7, 50, 50, { isPrimary: false }));
        mc.input.handler(pe('pointermove', 7, 90, 50, { isPrimary: false }));
        mc.input.handler(pe('pointerup', 7, 90, 50, { isPrimary: false }));
        expect(events).toEqual(['panstart', 'panend']);

        // 2. Android 14+ external touchpad: mouse hover moves followed by fake 2-finger touch pinch
        events.length = 0;
        mc.input.handler(pe('pointermove', 1, 100, 100, { pointerType: 'mouse', buttons: 0 }));
        mc.input.handler(pe('pointerdown', 20, 100, 100, { pointerType: 'touch', isPrimary: true }));
        mc.input.handler(pe('pointerdown', 21, 160, 100, { pointerType: 'touch', isPrimary: false }));
        mc.input.handler(pe('pointermove', 21, 240, 100, { pointerType: 'touch', isPrimary: false }));
        mc.input.handler(pe('pointerup', 21, 240, 100, { pointerType: 'touch', isPrimary: false }));
        mc.input.handler(pe('pointerup', 20, 100, 100, { pointerType: 'touch', isPrimary: true }));
        expect(events).toContain('pinchstart');
        expect(events).toContain('pinchend');
    });

    it('M5 (M5-PE): PointerEventInput duplicate non-primary pointerId emits INPUT_CANCEL before replacing slot', () => {
        const calls = [];
        const mc = track(new Hammer.Manager(el, { recognizers: [] }));
        const input = new $H.PointerEventInput(mc, (mgr, type, data) => {
            calls.push({ type, changedId: data.changedPointers[0].pointerId });
        });
        try {
            input.handler(pe('pointerdown', 20, 10, 10, { isPrimary: true }));
            input.handler(pe('pointerdown', 21, 30, 10, { isPrimary: false }));
            calls.length = 0;
            input.handler(pe('pointerdown', 21, 50, 10, { isPrimary: false }));
            expect(calls.map((c) => c.type)).toEqual([$H.INPUT_CANCEL, $H.INPUT_START]);
        } finally {
            input.destroy();
        }
    });
});

describe('Browser/OS Interop — B. Touch Events L2, TouchMouse & Legacy Fallback', () => {
    it('W6 / M1: TouchInput purges stale targetIds when ev.touches empties so reused 0-based Android/Gecko ID on outside node is not adopted', () => {
        // Ref: Ch. 06 §15.2.5; Ch. 16 §5.5.4 (W6); Ch. 17 §6.3.5 #8 (FF-01)
        const child = trackNode(document.createElement('span'));
        const outside = trackNode(document.createElement('div'));
        el.appendChild(child);
        document.body.appendChild(outside);

        const seenIds = [];
        const mc = track(new Hammer.Manager(el, { recognizers: [] }));
        const input = new $H.TouchInput(mc, (mgr, type, data) => {
            seenIds.push(data.pointers.map((p) => p.identifier));
        });
        try {
            const t0 = { identifier: 0, clientX: 20, clientY: 20, target: child };
            const t1 = { identifier: 1, clientX: 60, clientY: 20, target: el };
            input.handler({ type: 'touchstart', target: el, touches: [t0, t1], changedTouches: [t0, t1] });
            // Child removed mid-gesture -> t0's touchend fires on detached child & never bubbles to el
            child.remove();
            // t1 lifts on el -> rawTouches is now empty []
            input.handler({ type: 'touchend', target: el, touches: [], changedTouches: [t1] });
            expect(input.targetIds[0], 'stale detached identifier 0 cleared when touches is empty').toBe(undefined);

            // Next gesture: foreign touch reuses lowest free bit id=0 outside el while id=2 lands on el
            seenIds.length = 0;
            const foreign0 = { identifier: 0, clientX: 350, clientY: 250, target: outside };
            const inside2 = { identifier: 2, clientX: 30, clientY: 30, target: el };
            input.handler({ type: 'touchstart', target: el, touches: [foreign0, inside2], changedTouches: [inside2] });
            expect(seenIds[0], 'foreign reused id=0 must NOT be pulled into targetTouches').toEqual([2]);
        } finally {
            input.destroy();
        }
    });

    it('Ch.06 §15.2.5 (R-AOSP-ID): AOSP lowest-free-bit Touch.identifier reuse within a 3-finger gesture rebases scale/rotation instead of jumping 4x/180deg', () => {
        // Ref: AOSP TouchInputMapper assignPointerIds() lowest-free-bit [0..31]
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.TouchInput,
            recognizers: [],
        }));
        const snapshots = [];
        mc.on('hammer.input', (ev) => snapshots.push({ scale: ev.scale, rotation: ev.rotation }));

        const f0 = { identifier: 0, clientX: 0, clientY: 0, target: el };
        const f1 = { identifier: 1, clientX: 100, clientY: 0, target: el };
        const f2 = { identifier: 2, clientX: 0, clientY: 200, target: el };
        mc.input.handler({ type: 'touchstart', target: el, touches: [f0, f1, f2], changedTouches: [f0, f1, f2] });
        // Lift finger 0 (fingers 1 and 2 remain down, 3 - 1 === 2)
        mc.input.handler({ type: 'touchend', target: el, touches: [f1, f2], changedTouches: [f0] });
        // Immediately land a new finger at (500, 0) reusing lowest free bit identifier=0 before any touchmove
        const f0Reused = { identifier: 0, clientX: 500, clientY: 0, target: el };
        mc.input.handler({ type: 'touchstart', target: el, touches: [f0Reused, f1, f2], changedTouches: [f0Reused] });

        const latest = snapshots.at(-1);
        expect(latest.scale, 'reused id=0 at new coords rebases to scale 1 instead of jumping to 4').toBeCloseTo(1, 6);
        expect(latest.rotation, 'reused id=0 at new coords rebases to rotation 0 instead of flipping 180deg').toBeCloseTo(0, 6);
    });

    it('M5 (M5-Touch): leaked touch purge in TouchInput and SingleTouchInput emits pancancel before starting next session', () => {
        const tMgr = track(new Hammer.Manager(el, {
            inputClass: Hammer.TouchInput,
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const tEvents = utils.recordEvents(tMgr, 'panstart pancancel');
        const a = { identifier: 1, clientX: 10, clientY: 10, target: el };
        const aMove = { identifier: 1, clientX: 50, clientY: 10, target: el };
        const b = { identifier: 2, clientX: 15, clientY: 15, target: el };
        tMgr.input.handler({ type: 'touchstart', target: el, touches: [a], changedTouches: [a] });
        tMgr.input.handler({ type: 'touchmove', target: el, touches: [aMove], changedTouches: [aMove] });
        // Dropped touchend -> fresh single-finger touchstart
        tMgr.input.handler({ type: 'touchstart', target: el, touches: [b], changedTouches: [b] });
        expect(tEvents, 'TouchInput emits pancancel when purging leaked active touch').toEqual(['panstart', 'pancancel']);

        const sibling = trackNode(utils.createHitArea());
        const sMgr = track(new Hammer.Manager(el, {
            inputClass: Hammer.SingleTouchInput,
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const sEvents = utils.recordEvents(sMgr, 'panstart pancancel');
        utils.dispatchRawTouchEvent(el, 'start', 10, 10, 1);
        utils.dispatchRawTouchEvent(el, 'move', 50, 10, 1);
        // Dropped touchend -> fresh unrelated touchstart on sibling self-heals
        utils.dispatchRawTouchEvent(sibling, 'start', 80, 80, 2);
        expect(sEvents, 'SingleTouchInput emits pancancel when self-healing leaked active touch').toEqual(['panstart', 'pancancel']);

        // Cancel listener disabling manager during evicted-touch recovery aborts incoming touchstart cleanly
        let allow = true;
        const dMgr = track(new Hammer.Manager(el, {
            inputClass: Hammer.TouchInput,
            enable: () => allow,
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        dMgr.on('pancancel', () => { allow = false; });
        dMgr.input.handler({ type: 'touchstart', target: el, touches: [a], changedTouches: [a] });
        dMgr.input.handler({ type: 'touchmove', target: el, touches: [aMove], changedTouches: [aMove] });
        dMgr.input.handler({ type: 'touchstart', target: el, touches: [b], changedTouches: [b] });
        expect(dMgr._wasDisabled).toBe(true);
        expect(Object.keys(dMgr.input.targetIds)).toEqual([]);
    });

    it('L2: closed ShadowRoot TouchInput tracks simultaneous 2-finger touchstart across two distinct slotted light-DOM children', () => {
        const host = trackNode(document.createElement('div'));
        const childA = document.createElement('span');
        const childB = document.createElement('span');
        host.append(childA, childB);
        document.body.appendChild(host);
        const shadow = host.attachShadow({ mode: 'closed' });
        const inner = document.createElement('div');
        inner.appendChild(document.createElement('slot'));
        shadow.appendChild(inner);

        const mc = track(new Hammer.Manager(inner, {
            inputClass: Hammer.TouchInput,
            recognizers: [[Hammer.Pinch, { enable: true, threshold: 0 }]],
        }));
        const seen = [];
        mc.on('hammer.input', (ev) => seen.push(ev.pointers.length));
        const tA = { identifier: 10, clientX: 20, clientY: 20, target: childA };
        const tB = { identifier: 11, clientX: 80, clientY: 20, target: childB };
        mc.input.handler({
            type: 'touchstart',
            target: childA,
            touches: [tA, tB],
            changedTouches: [tA, tB],
            composedPath: () => [childA, inner, shadow, host, document.body, document, window],
        });
        expect(seen).toEqual([2]);
        expect(mc.input.targetIds[10]).toBe(true);
        expect(mc.input.targetIds[11]).toBe(true);
    });

    it('W2 / Appendix A §9.8.A #1 (R-W2-T): TouchInput and SingleTouchInput cancel active gestures on blur / pagehide / visibilitychange(hidden)', () => {
        const tMgr = track(new Hammer.Manager(el, {
            inputClass: Hammer.TouchInput,
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const tEvents = utils.recordEvents(tMgr, 'panstart pancancel');
        utils.dispatchRawTouchEvent(el, 'start', 10, 10, 1);
        utils.dispatchRawTouchEvent(el, 'move', 50, 10, 1);
        window.dispatchEvent(new Event('blur'));
        expect(tEvents, 'TouchInput cancels active Pan on window blur').toEqual(['panstart', 'pancancel']);
        expect(Object.keys(tMgr.input.targetIds)).toEqual([]);

        const sMgr = track(new Hammer.Manager(el, {
            inputClass: Hammer.SingleTouchInput,
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const sEvents = utils.recordEvents(sMgr, 'panstart pancancel');
        utils.dispatchRawTouchEvent(el, 'start', 10, 10, 2);
        utils.dispatchRawTouchEvent(el, 'move', 50, 10, 2);
        window.dispatchEvent(new Event('pagehide'));
        expect(sEvents, 'SingleTouchInput cancels active Pan on window pagehide').toEqual(['panstart', 'pancancel']);
        expect(sMgr.input.started).toBe(false);
    });

    it('Ch.13/14/W42/WK-G1/FF-01: WebKit empty-touches touchcancel, Gecko 0-delta first touchmove, Blink non-cancelable scroll touchmove, iOS rdar://8398098 coalesced touchend, and 32-bit signed identifier sort', () => {
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.TouchInput,
            touchAction: 'none',
            recognizers: [[Hammer.Pan, { pointers: 0, threshold: 5 }]],
        }));
        const events = [];
        let preventCalls = 0;
        mc.on('panstart panmove panend pancancel', (ev) => events.push({ type: ev.type, dx: ev.deltaX }));

        // 1. Gecko zero-delta first touchmove + Blink post-scroll cancelable:false touchmove (must NOT call preventDefault)
        const f1 = { identifier: -2147483648, clientX: 100, clientY: 100, target: el };
        const f1Moved = { identifier: -2147483648, clientX: 140, clientY: 100, target: el };
        const nonCancelableEv = {
            type: 'touchmove',
            target: el,
            touches: [f1Moved],
            changedTouches: [f1Moved],
            cancelable: false,
            preventDefault() { preventCalls++; },
        };
        mc.input.handler({ type: 'touchstart', target: el, touches: [f1], changedTouches: [f1], cancelable: true, preventDefault() {} });
        mc.input.handler({ type: 'touchmove', target: el, touches: [f1], changedTouches: [f1], cancelable: true, preventDefault() {} });
        mc.input.handler(nonCancelableEv);
        expect(preventCalls, 'never calls preventDefault on cancelable:false touchmove (W42)').toBe(0);

        // 2. WebKit non-iOS touchcancel with empty touches & targetTouches (Ch. 13 L520)
        mc.input.handler({ type: 'touchcancel', target: el, touches: [], targetTouches: [], changedTouches: [f1Moved], cancelable: false });
        expect(events.at(-1).type).toBe('pancancel');
        expect(Object.keys(mc.input.targetIds)).toEqual([]);

        // 3. iOS rdar://8398098 multi-phase coalesced touchend (finger A moved + finger B lifted in same UIKit frame, skipping touchmove)
        //    plus signed/large 32-bit Touch.identifier ordering
        const idOrder = [];
        mc.on('hammer.input', (ev) => idOrder.push(ev.pointers.map((p) => p.identifier)));
        const a0 = { identifier: 2147483647, clientX: 100, clientY: 100, target: el };
        const b0 = { identifier: -2147483648, clientX: 200, clientY: 100, target: el };
        const a1 = { identifier: 2147483647, clientX: 130, clientY: 100, target: el };
        mc.input.handler({ type: 'touchstart', target: el, touches: [a0, b0], changedTouches: [a0, b0] });
        mc.input.handler({ type: 'touchend', target: el, touches: [a1], changedTouches: [b0] });
        expect(idOrder[0], 'signed 32-bit identifiers sorted ascending without overflow').toEqual([-2147483648, 2147483647]);
        expect(mc.input.targetIds[2147483647]).toBe(true);
        expect(mc.input.targetIds[-2147483648]).toBe(undefined);
        mc.input.handler({ type: 'touchend', target: el, touches: [], changedTouches: [a1] });
    });

    it('WK-28/WK-29/FF-11: TouchMouseInput deduplicates zoomed iOS 350ms burst & Firefox Android hit-fluffing coord shift within 25px L-inf square', () => {
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            recognizers: [[Hammer.Tap]],
        }));
        const pointerTypes = [];
        mc.on('tap', (ev) => pointerTypes.push(ev.pointerType));

        utils.dispatchRawTap(el, 100, 100);
        // 350ms delayed zoomed-iOS compat mouse burst shifted by (+25, -25) (Firefox Android hit fluffing)
        vi.advanceTimersByTime(350);
        utils.dispatchMouseEvent(el, 'mousedown', 125, 75);
        utils.dispatchMouseEvent(window, 'mouseup', 125, 75, { which: 0 });
        expect(pointerTypes, 'delayed compat mouse at exact 25px L-inf boundary suppressed').toEqual(['touch']);

        // Genuine mouse click at 26px passes through immediately
        utils.dispatchMouseEvent(el, 'mousedown', 126, 100);
        utils.dispatchMouseEvent(window, 'mouseup', 126, 100, { which: 0 });
        expect(pointerTypes, 'genuine mouse beyond 25px L-inf passes through').toEqual(['touch', 'mouse']);
    });

    it('H1 / WK-28 / CodeMirror 6 (H1): delayed touch-synthesized compat mousedown arriving during active real mouse drag must NOT cancel the mouse drag', () => {
        // Ref: qa_report H1 (regression from f51df0e); Ch. 21 CodeMirror 6 (compat mousedown up to 2000ms)
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        const mc = track(new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const events = utils.recordEvents(mc, 'panstart panmove panend pancancel');
        const noop = () => {};

        // 1. Recent touch tap at (50, 50)
        const t = { identifier: 1, clientX: 50, clientY: 50, target: el };
        mc.input.touch.handler({ type: 'touchstart', touches: [t], changedTouches: [t], target: el });
        mc.input.touch.handler({ type: 'touchend', touches: [], changedTouches: [t], target: el });

        // 2. Genuine mouse starts dragging at (250, 50)
        vi.advanceTimersByTime(100);
        mc.input.mouse.handler({ type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 250, clientY: 50, target: el, preventDefault: noop });
        mc.input.mouse.handler({ type: 'mousemove', button: 0, buttons: 1, which: 1, clientX: 290, clientY: 50, target: el, preventDefault: noop });
        expect(events).toEqual(['panstart']);

        // 3. Delayed compat mousedown (350ms zoomed iOS / firesTouchEvents) arrives mid-drag
        vi.advanceTimersByTime(250);
        mc.input.mouse.handler({
            type: 'mousedown', button: 0, buttons: 1, which: 1,
            clientX: 52, clientY: 50, target: el,
            sourceCapabilities: { firesTouchEvents: true },
            preventDefault: noop,
        });
        mc.input.mouse.handler({ type: 'mousemove', button: 0, buttons: 1, which: 1, clientX: 330, clientY: 50, target: el, preventDefault: noop });
        mc.input.mouse.handler({ type: 'mouseup', button: 0, buttons: 0, which: 1, clientX: 330, clientY: 50, target: el, preventDefault: noop });

        expect(events, 'delayed synthetic mousedown must not emit pancancel or abort real mouse drag').toEqual(['panstart', 'panmove', 'panend']);
    });

    it('H2: TouchMouseInput Mouse->Touch switch on non-native document target with deferred passive sync preserves new touch tracking', () => {
        const docMgr = track(new Hammer.Manager(document, {
            inputClass: Hammer.TouchMouseInput,
            touchAction: 'none',
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        const events = utils.recordEvents(docMgr, 'panstart panend pancancel');
        const noop = () => {};

        docMgr.input.mouse.handler({ type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 20, clientY: 20, target: el, preventDefault: noop });
        docMgr.input.mouse.handler({ type: 'mousemove', button: 0, buttons: 1, which: 1, clientX: 60, clientY: 20, target: el, preventDefault: noop });
        // Trigger deferred non-passive -> passive downgrade while mouse session is active
        docMgr.set({ touchAction: 'auto' });
        expect(docMgr.input.touch._pendingTouchSync).toBe(true);

        // Touch takes over -> cancelPrevSession emits isFinal cancel for mouse, triggering flushPendingTouchSync
        const t1 = { identifier: 5, clientX: 100, clientY: 100, target: el };
        const t1Move = { identifier: 5, clientX: 150, clientY: 100, target: el };
        docMgr.input.touch.handler({ type: 'touchstart', touches: [t1], changedTouches: [t1], target: el, preventDefault: noop });
        expect(docMgr.input.touch.targetIds[5], 'incoming touch identifier 5 survives deferred touch listener sync').toBe(true);
        docMgr.input.touch.handler({ type: 'touchmove', touches: [t1Move], changedTouches: [t1Move], target: el, preventDefault: noop });
        docMgr.input.touch.handler({ type: 'touchend', touches: [], changedTouches: [t1Move], target: el, preventDefault: noop });
        expect(events).toEqual(['panstart', 'pancancel', 'panstart', 'panend']);

        // Throwing cancel listener resets incoming child input on both Mouse->Touch and Touch->Mouse transitions
        vi.useFakeTimers();
        vi.setSystemTime(10_000);
        const throwMgr = track(new Hammer.Manager(el, {
            inputClass: Hammer.TouchMouseInput,
            recognizers: [[Hammer.Pan, { threshold: 5 }]],
        }));
        throwMgr.on('pancancel', () => { throw new Error('cancel boom'); });
        throwMgr.input.mouse.handler({ type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 20, clientY: 20, target: el, preventDefault: noop });
        throwMgr.input.mouse.handler({ type: 'mousemove', button: 0, buttons: 1, which: 1, clientX: 60, clientY: 20, target: el, preventDefault: noop });
        expect(() => {
            throwMgr.input.touch.handler({ type: 'touchstart', touches: [t1], changedTouches: [t1], target: el, preventDefault: noop });
        }).toThrow('cancel boom');
        expect(throwMgr.input._touchActiveAt).toBe(0);
        expect(Object.keys(throwMgr.input.touch.targetIds)).toEqual([]);

        throwMgr.input.touch.handler({ type: 'touchstart', touches: [t1], changedTouches: [t1], target: el, preventDefault: noop });
        throwMgr.input.touch.handler({ type: 'touchmove', touches: [t1Move], changedTouches: [t1Move], target: el, preventDefault: noop });
        vi.setSystemTime(15_000);
        expect(() => {
            throwMgr.input.mouse.handler({ type: 'mousedown', button: 0, buttons: 1, which: 1, clientX: 200, clientY: 200, target: el, preventDefault: noop });
        }).toThrow('cancel boom');
        expect(throwMgr.input.mouse.pressed).toBe(false);
    });
});

describe('Browser/OS Interop — C. CSS touch-action, Writing Modes & Dynamic enable()', () => {
    it('W20 / T37 / M4: non-native touch-action polyfill enforces physical unidirectional pan-left/right/up/down and 2F pinch restriction on pan-x pan-y', () => {
        // Ref: PE L4 WD; Mozilla Bug 1285685; WebKit Bug 133112; physical finger-vs-scroll sign inversion
        const checkPrevent = (mgr, direction, pointerCount = 1) => {
            mgr.session = {};
            const src = utils.createSrcEvent();
            mgr.touchAction.preventDefaults({
                srcEvent: src,
                offsetDirection: direction,
                pointers: Array.from({ length: pointerCount }, () => ({})),
                distance: 30,
                deltaTime: 50,
            });
            return src.prevented;
        };

        withTouchActionMap({
            'pan-left': false,
            'pan-up': false,
            'pan-left pinch-zoom': false,
            'pan-x pan-y': false,
        }, () => {
            // pan-left reveals content to the LEFT -> user drags finger RIGHT (dx > 0)
            const mc = track(new Hammer.Manager(el, { recognizers: [], touchAction: 'pan-left' }));
            expect(checkPrevent(mc, Hammer.DIRECTION_RIGHT), 'pan-left allows finger drag RIGHT').toBe(false);
            expect(checkPrevent(mc, Hammer.DIRECTION_LEFT), 'pan-left blocks finger drag LEFT').toBe(true);
            expect(checkPrevent(mc, Hammer.DIRECTION_DOWN), 'pan-left blocks vertical finger drag').toBe(true);

            // pan-up reveals content ABOVE -> user drags finger DOWN (dy > 0)
            mc.touchAction.set('pan-up');
            expect(checkPrevent(mc, Hammer.DIRECTION_DOWN), 'pan-up allows finger drag DOWN').toBe(false);
            expect(checkPrevent(mc, Hammer.DIRECTION_UP), 'pan-up blocks finger drag UP').toBe(true);

            // pan-left pinch-zoom allows 1F RIGHT + 2F pinch, blocks 1F LEFT
            mc.touchAction.set('pan-left pinch-zoom');
            expect(checkPrevent(mc, Hammer.DIRECTION_RIGHT, 1), 'pan-left pinch-zoom allows 1F RIGHT').toBe(false);
            expect(checkPrevent(mc, Hammer.DIRECTION_LEFT, 1), 'pan-left pinch-zoom blocks 1F LEFT').toBe(true);
            expect(checkPrevent(mc, Hammer.DIRECTION_LEFT, 2), 'pan-left pinch-zoom allows 2F pinch').toBe(false);

            // pan-x pan-y (without pinch-zoom) allows 1F scroll on both axes, prevents 2F pinch-zoom
            mc.touchAction.set('pan-x pan-y');
            expect(checkPrevent(mc, Hammer.DIRECTION_RIGHT, 1), 'pan-x pan-y allows 1F horizontal').toBe(false);
            expect(checkPrevent(mc, Hammer.DIRECTION_DOWN, 2), 'pan-x pan-y blocks 2F pinch when pinch-zoom absent').toBe(true);
        });
    });

    it('W20/W33/Ch.23 §23.3: computed touch-action never emits Safari/FF-invalid directional tokens, applies defensive cssProps, and keeps physical directions under RTL & vertical writing modes', () => {
        const modes = [
            { dir: 'rtl', writingMode: 'horizontal-tb' },
            { dir: 'ltr', writingMode: 'vertical-rl' },
            { dir: 'ltr', writingMode: 'vertical-lr' },
            { dir: 'ltr', writingMode: 'sideways-lr' },
        ];
        for (const mode of modes) {
            const box = trackNode(utils.createHitArea(null, { writingMode: mode.writingMode }));
            box.setAttribute('dir', mode.dir);
            const mc = track(new Hammer(box));
            expect(mc.touchAction.actions).not.toMatch(/pan-(left|right|up|down)/);

            const dirs = [];
            mc.on('panstart', (ev) => dirs.push({ dir: ev.direction, dx: ev.deltaX, dy: ev.deltaY }));
            utils.feedPoint(mc, $H.INPUT_START, 100, 100, { target: box, timeStamp: 10 });
            utils.feedPoint(mc, $H.INPUT_MOVE, 140, 100, { target: box, timeStamp: 26 });
            utils.feedPoint(mc, $H.INPUT_END, 140, 100, { target: box, timeStamp: 40 });
            expect(dirs, `physical +X drag stays DIRECTION_RIGHT under dir=${mode.dir} ${mode.writingMode}`).toEqual([
                { dir: Hammer.DIRECTION_RIGHT, dx: 40, dy: 0 },
            ]);
            mc.destroy();
        }

        // W33 defensive default cssProps keep userSelect, touchCallout, and userDrag configured
        expect(Hammer.defaults.cssProps.userSelect).toBe('none');
        expect(Hammer.defaults.cssProps.touchCallout).toBe('none');
        expect(Hammer.defaults.cssProps.userDrag).toBe('none');
    });

    it('H3: dynamic enable: fn starting false re-applies touch-action when fn later flips true', () => {
        let enabled = false;
        const mc = track(new Hammer.Manager(el, {
            enable: () => enabled,
            recognizers: [[Hammer.Pan, { direction: Hammer.DIRECTION_ALL }]],
        }));
        expect(mc.touchAction.actions).toBe('');

        enabled = true;
        utils.dispatchTouchEvent(el, 'start', 20, 20, 1);
        utils.dispatchTouchEvent(el, 'end', 20, 20, 1);
        expect(mc.touchAction.actions, 'touch-action updates to "none" once dynamic enable() flips true').toBe('none');
        if ($H.NATIVE_TOUCH_ACTION) {
            expect(el.style[$H.PREFIXED_TOUCH_ACTION]).toBe('none');
        }
    });

    it('M12: TouchAction.compute() removing a recognizer inside its own enable() does not skip the next shifted recognizer', () => {
        const mc = track(new Hammer.Manager(el, { recognizers: [] }));
        const selfRemoving = new Hammer.Tap({
            event: 'selfrem',
            enable(rec) {
                mc.remove(rec);
                return false;
            },
        });
        const allPan = new Hammer.Pan({ direction: Hammer.DIRECTION_ALL });
        mc.add(allPan);
        mc.recognizers.unshift(selfRemoving);
        selfRemoving.manager = mc;
        expect(mc.touchAction.compute(), 'allPan is not skipped when preceding recognizer removes itself').toBe('none');
    });

    it('M3: non-LIFO destroy of two Managers on the same element preserves surviving inline touch-action & cssProps and restores original values last', () => {
        if (!$H.NATIVE_TOUCH_ACTION) {
            expect(true).toBe(true);
            return;
        }
        el.style[$H.PREFIXED_TOUCH_ACTION] = 'manipulation';
        el.style.userSelect = 'text';
        const mgrA = track(new Hammer.Manager(el, { touchAction: 'none', cssProps: { userSelect: 'none' }, recognizers: [] }));
        const mgrB = track(new Hammer.Manager(el, { touchAction: 'pan-y', cssProps: { userSelect: 'all' }, recognizers: [] }));
        expect(el.style[$H.PREFIXED_TOUCH_ACTION]).toBe('pan-y');
        expect(el.style.userSelect).toBe('all');

        mgrA.destroy();
        expect(el.style[$H.PREFIXED_TOUCH_ACTION], 'destroying mgrA first must not erase mgrB touch-action').toBe('pan-y');
        expect(el.style.userSelect, 'destroying mgrA first must not erase mgrB cssProps').toBe('all');
        mgrB.destroy();
        expect(el.style[$H.PREFIXED_TOUCH_ACTION], 'destroying final manager restores original inline value').toBe('manipulation');
        expect(el.style.userSelect, 'destroying final manager restores original userSelect').toBe('text');
    });

    it('L3: direct touchAction.set("none") mid-session is not clobbered back to options.touchAction by syncTouchListeners()', () => {
        const docMgr = track(new Hammer.Manager(document, {
            inputClass: Hammer.TouchInput,
            touchAction: 'auto',
            recognizers: [[Hammer.Tap]],
        }));
        const t = { identifier: 77, clientX: 20, clientY: 20, target: el };
        docMgr.input.handler({ type: 'touchstart', target: el, touches: [t], changedTouches: [t] });
        docMgr.touchAction.set('none');
        expect(docMgr.touchAction.actions).toBe('none');
        expect(docMgr.input._touchOpts).toEqual({ passive: false });
    });
});

describe('Browser/OS Interop — D. Hardware Signal, Velocity Pipeline & Multi-Touch Math', () => {
    it('T31 / Ch.01 §18.2.7 / Ch.03 §7.3.3 (R-T31): fast 2-sample 60Hz flick (+1.0 px/ms) with capacitive lift-off peel (-5px / -9px) preserves swipe velocity & sign', () => {
        // -5px peel within 8ms drops 1.0 px/ms to ~0.26 px/ms (below Swipe's 0.3 px/ms default)
        const s5 = {};
        feedVelocity(s5, Hammer.INPUT_START, 100, 0, 0, 100);
        feedVelocity(s5, Hammer.INPUT_MOVE, 116, 16, 0, 116); // +1000 px/s (+1.0 px/ms)
        const end5 = feedVelocity(s5, Hammer.INPUT_END, 124, 11, 0, 124);
        expect(end5.velocityX, '-5px lift-off peel must not collapse +1.0 px/ms flick below 0.5 px/ms').toBeGreaterThan(0.5);

        // -9px peel (within Ch. 01 §18.2.7 -2..10px range) flips velocityX strictly negative
        const s9 = {};
        feedVelocity(s9, Hammer.INPUT_START, 100, 0, 0, 100);
        feedVelocity(s9, Hammer.INPUT_MOVE, 116, 16, 0, 116);
        const end9 = feedVelocity(s9, Hammer.INPUT_END, 124, 7, 0, 124);
        expect(end9.velocityX, '-9px lift-off peel must not invert rightward flick velocity sign').toBeGreaterThan(0);
        expect(end9.direction).toBe(Hammer.DIRECTION_RIGHT);
    });

    it('Appendix A §9.5 (R-CLK): mid-session event with srcEvent.timeStamp === 0 does not mix DOMHighResTimeStamp with Date.now() and wipe velocity', () => {
        const session = {};
        const epoch = 1_700_000_000_000;
        feedVelocity(session, Hammer.INPUT_START, epoch, 0, 0, 5000);
        feedVelocity(session, Hammer.INPUT_MOVE, epoch + 16, 16, 0, 5016);
        // Synthetic fallback frame lacking monotonic timeStamp (0) 16ms later
        const out = feedVelocity(session, Hammer.INPUT_MOVE, epoch + 32, 32, 0, 0);
        expect(out.velocityX, 'clock-domain mismatch must not reset active 1.0 px/ms velocity to 0').toBeGreaterThan(0.5);
    });

    it('T28/T29/T30/T32/T35/W40/W52/CR-07/§21.7.C #1,#2,#3,#9: refresh-rate invariance (30/60/120/240Hz), beat aliasing, RFP 16.667ms coarsening, near-zero & epoch timestamps, macOS 3F drag delay, and no LSQ2 whiplash', () => {
        // 1. Refresh-rate invariance across 30 / 60 / 120 / 240 Hz at 1.0 px/ms
        for (const hz of [30, 60, 120, 240]) {
            const s = {};
            const step = 1000 / hz;
            let out;
            for (let i = 0; i <= Math.ceil(90 / step); i++) {
                const t = i * step;
                out = feedVelocity(s, i === 0 ? Hammer.INPUT_START : Hammer.INPUT_MOVE, t, t * 1.0, 0, t);
            }
            expect(out.velocityX, `${hz}Hz constant stream yields 1.0 px/ms`).toBeCloseTo(1.0, 5);
        }

        // 2. §21.7.C #1 near-zero timestamps (t = 0, 16, 32ms) and large epoch-ms timestamps (~1.7e12)
        const sZero = {};
        feedVelocity(sZero, Hammer.INPUT_START, 0, 0, 0, 0);
        feedVelocity(sZero, Hammer.INPUT_MOVE, 16, 16, 0, 16);
        const zOut = feedVelocity(sZero, Hammer.INPUT_MOVE, 32, 32, 0, 32);
        expect(zOut.velocityX).toBeCloseTo(1.0, 5);

        const sEpoch = {};
        const baseEpoch = 1_765_000_000_000;
        feedVelocity(sEpoch, Hammer.INPUT_START, baseEpoch, 0, 0, baseEpoch);
        feedVelocity(sEpoch, Hammer.INPUT_MOVE, baseEpoch + 16, 24, 0, baseEpoch + 16);
        const eOut = feedVelocity(sEpoch, Hammer.INPUT_MOVE, baseEpoch + 32, 48, 0, baseEpoch + 32);
        expect(eOut.velocityX).toBeCloseTo(1.5, 5);

        // 3. Beat-frequency aliasing: 100Hz sensor delivered on 60Hz VSync [1, 2, 2] coalesced pattern
        const sBeat = {};
        feedVelocity(sBeat, Hammer.INPUT_START, 1000, 0, 0, 1000);
        feedVelocity(sBeat, Hammer.INPUT_MOVE, 1016, 10, 0, 1016, {
            srcEvent: { getCoalescedEvents: () => [{ timeStamp: 1010, clientX: 10, clientY: 0 }] },
        });
        feedVelocity(sBeat, Hammer.INPUT_MOVE, 1033, 30, 0, 1033, {
            srcEvent: { getCoalescedEvents: () => [{ timeStamp: 1020, clientX: 20, clientY: 0 }, { timeStamp: 1030, clientX: 30, clientY: 0 }] },
        });
        const beatOut = feedVelocity(sBeat, Hammer.INPUT_MOVE, 1050, 50, 0, 1050, {
            srcEvent: { getCoalescedEvents: () => [{ timeStamp: 1040, clientX: 40, clientY: 0 }, { timeStamp: 1050, clientX: 50, clientY: 0 }] },
        });
        expect(Math.abs(beatOut.velocityX - 1.0)).toBeLessThan(0.08);

        // 4. 240Hz Apple Pencil delivered on 60Hz frame (4 coalesced samples @ 4.17ms, Ch. 08 §16.2.4)
        const sPencil = {};
        feedVelocity(sPencil, Hammer.INPUT_START, 2000, 0, 0, 2000);
        const pOut = feedVelocity(sPencil, Hammer.INPUT_MOVE, 2016.68, 33.36, 0, 2016.68, {
            srcEvent: {
                getCoalescedEvents: () => [
                    { timeStamp: 2004.17, clientX: 8.34, clientY: 0 },
                    { timeStamp: 2008.34, clientX: 16.68, clientY: 0 },
                    { timeStamp: 2012.51, clientX: 25.02, clientY: 0 },
                    { timeStamp: 2016.68, clientX: 33.36, clientY: 0 },
                ],
            },
        });
        expect(pOut.velocityX).toBeCloseTo(2.0, 4);

        // 5. Firefox RFP 16.667ms timestamp coarsening (consecutive dt === 0 events) -> finite, no NaN/Infinity
        const sRfp = {};
        feedVelocity(sRfp, Hammer.INPUT_START, 100, 0, 0, 100);
        feedVelocity(sRfp, Hammer.INPUT_MOVE, 100, 10, 0, 100);
        feedVelocity(sRfp, Hammer.INPUT_MOVE, 100, 20, 0, 100);
        const rfpOut = feedVelocity(sRfp, Hammer.INPUT_MOVE, 116.667, 40, 0, 116.667);
        expect(Number.isFinite(rfpOut.velocityX)).toBe(true);
        expect(rfpOut.velocityX).toBeGreaterThan(0);

        // 6. §21.7.C #3 & #9 + W52 (macOS 3-finger drag 250ms delayed pointerup + 2000ms main-thread hitch) -> velocity 0
        const sPause = {};
        feedVelocity(sPause, Hammer.INPUT_START, 0, 0, 0, 0);
        feedVelocity(sPause, Hammer.INPUT_MOVE, 16, 40, 0, 16);
        feedVelocity(sPause, Hammer.INPUT_MOVE, 32, 80, 0, 32);
        const pauseEnd = feedVelocity(sPause, Hammer.INPUT_END, 282, 80, 0, 282);
        expect(pauseEnd.velocity).toBe(0);
        const hitchMove = feedVelocity(sPause, Hammer.INPUT_MOVE, 2282, 120, 0, 2282);
        expect(hitchMove.velocity).toBe(0);

        // 7. CR-07: abrupt deceleration right before liftoff must NOT suffer unrestricted LSQ2 sign-flip ("whiplash")
        const sDecel = {};
        const decel = [[0, 0], [10, 40], [20, 75], [30, 95], [40, 100], [50, 100]];
        let dOut;
        for (let i = 0; i < decel.length; i++) {
            dOut = feedVelocity(sDecel, i === 0 ? Hammer.INPUT_START : Hammer.INPUT_MOVE, decel[i][0], decel[i][1], 0, decel[i][0]);
        }
        expect(dOut.velocityX, 'LSQ1 never flips negative on monotonic forward deceleration').toBeGreaterThanOrEqual(0);
    });

    it('T15/T17/T19/W10/W37/W38: rotating N=3 triangle & N=4 square (exact scale 1.0), ±720° rotation unwrap, 1/3 1-ULP & 1000-frame drift, MapLibre #8809 relay pan, iOS 26.2 swapped liftoff, 25 tabletop contacts', () => {
        const mc = track(new Hammer.Manager(el, { recognizers: [] }));

        // 1. T17: Rotating equilateral triangle (N=3) & square (N=4) produces exact scale === 1.000 (vs AOSP MAD bug)
        for (const n of [3, 4]) {
            mc.session = {};
            const ring = (deg) => Array.from({ length: n }, (_, i) => {
                const rad = ((deg + (360 / n) * i) * Math.PI) / 180;
                return { pointerId: i + 1, clientX: 200 + 100 * Math.cos(rad), clientY: 200 + 100 * Math.sin(rad) };
            });
            feedInputData(mc, $H.INPUT_START, ring(0), null, 0);
            for (let deg = 15; deg <= 720; deg += 15) {
                const mv = feedInputData(mc, $H.INPUT_MOVE, ring(deg), null, deg);
                expect(mv.scale, `N=${n} rotation at ${deg}deg keeps exact scale 1.0`).toBeCloseTo(1, 10);
                // T15: continuous ±720deg unwrap (no ±360deg jump)
                expect(mv.rotation, `N=${n} continuous rotation tracks ${deg}deg`).toBeCloseTo(deg, 8);
            }
            for (let deg = 705; deg >= -720; deg -= 15) {
                const mv = feedInputData(mc, $H.INPUT_MOVE, ring(deg), null, 1500 - deg);
                expect(mv.rotation).toBeCloseTo(deg, 8);
            }
        }

        // 2. T19: 1/3 3-finger centroid 1-ULP stationary check & 1000-frame re-anchor zero IEEE-754 drift
        mc.session = {};
        const tri = [
            { pointerId: 1, clientX: 1, clientY: 2 },
            { pointerId: 2, clientX: 1, clientY: 2 },
            { pointerId: 3, clientX: 2, clientY: 3 },
        ];
        feedInputData(mc, $H.INPUT_START, tri, tri, 0);
        for (let frame = 1; frame <= 1000; frame++) {
            const extra = { pointerId: 4, clientX: 100 + (frame % 7) * 0.3, clientY: 50 + (frame % 5) * 0.7 };
            feedInputData(mc, $H.INPUT_START, tri.concat([extra]), [extra], frame * 2);
            feedInputData(mc, $H.INPUT_END, tri.concat([extra]), [extra], frame * 2 + 1);
        }
        const finalStationary = feedInputData(mc, $H.INPUT_MOVE, tri, tri, 3000);
        expect(Math.abs(finalStationary.deltaX)).toBeLessThan(1e-12);
        expect(Math.abs(finalStationary.deltaY)).toBeLessThan(1e-12);

        // 3. MapLibre #8809 & RecyclerView relay scroll (Ch. 06 §15.6.1): 1->2->1 continues panning without lockout or teleport
        const panMgr = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pan, { pointers: 0, direction: Hammer.DIRECTION_ALL, threshold: 5 }]],
        }));
        const dyLog = [];
        panMgr.on('panstart panmove panend', (ev) => dyLog.push(ev.deltaY));
        panMgr.input.handler(pe('pointerdown', 1, 100, 200, { isPrimary: true }));
        panMgr.input.handler(pe('pointermove', 1, 100, 150, { isPrimary: true })); // dy = -50
        panMgr.input.handler(pe('pointerdown', 2, 100, 300, { isPrimary: false })); // rebase (dy stays -50)
        panMgr.input.handler(pe('pointermove', 2, 100, 220, { isPrimary: false })); // centroid moved -40 -> dy = -90
        panMgr.input.handler(pe('pointerup', 2, 100, 220, { isPrimary: false })); // dy stays -90
        panMgr.input.handler(pe('pointermove', 1, 100, 150, { isPrimary: true })); // rebase frame -> dy = -90
        panMgr.input.handler(pe('pointermove', 1, 100, 120, { isPrimary: true })); // dy = -120
        panMgr.input.handler(pe('pointerup', 1, 100, 120, { isPrimary: true }));
        expect(dyLog.at(-1)).toBe(-120);
        expect(Math.min(...dyLog)).toBe(-120);
        expect(Math.max(...dyLog)).toBe(-50);

        // 4. W10: iOS 26.2 swapped / coincident 2-finger liftoff coordinates preserve Pinch scale without NaN
        const pinchMgr = track(new Hammer.Manager(el, {
            inputClass: Hammer.PointerEventInput,
            recognizers: [[Hammer.Pinch, { enable: true, threshold: 0.05 }]],
        }));
        const scales = [];
        pinchMgr.on('pinchend', (ev) => scales.push(ev.scale));
        pinchMgr.input.handler(pe('pointerdown', 1, 100, 100, { isPrimary: true }));
        pinchMgr.input.handler(pe('pointerdown', 2, 200, 100, { isPrimary: false }));
        pinchMgr.input.handler(pe('pointermove', 2, 300, 100, { isPrimary: false })); // scale = 2.0
        // Swapped coincident liftoff: pointer 2 reports pointer 1's exact coords (100, 100)
        pinchMgr.input.handler(pe('pointerup', 2, 100, 100, { isPrimary: false }));
        pinchMgr.input.handler(pe('pointerup', 1, 100, 100, { isPrimary: true }));
        expect(scales).toEqual([2]);

        // 5. Ch. 22 §22.5 tabletop: 25 simultaneous contacts & negative off-edge bezel coordinates
        mc.session = {};
        const contacts = Array.from({ length: 25 }, (_, i) => ({
            pointerId: i + 1,
            clientX: -12 + i * 10,
            clientY: -8 + i * 4,
        }));
        const start25 = feedInputData(mc, $H.INPUT_START, contacts, contacts, 10);
        expect(start25.maxPointers).toBe(25);
        expect(start25.center.x).toBeCloseTo(108, 6);
        expect(start25.center.y).toBeCloseTo(40, 6);
        expect(Number.isFinite(start25.scale)).toBe(true);
    });
});
