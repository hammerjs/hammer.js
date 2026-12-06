import { vi } from 'vitest';
import { commands } from 'vitest/browser';
function transformPoint(x, y, opts) {
    let tx = x;
    let ty = y;
    if (opts?.scaleFactor !== undefined && opts.scaleFactor !== 1) {
        const ox = opts.scaleOriginX ?? 0;
        const oy = opts.scaleOriginY ?? 0;
        tx = ox + (tx - ox) * opts.scaleFactor;
        ty = oy + (ty - oy) * opts.scaleFactor;
    }
    if (opts?.offsetX) {
        tx += opts.offsetX;
    }
    if (opts?.offsetY) {
        ty += opts.offsetY;
    }
    return {
        x: tx,
        y: ty
    };
}
function makeSyntheticPointerEvent(type, x, y, id, pointerType, timeStamp, extra) {
    const ev = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: x,
        clientY: y,
        screenX: x,
        screenY: y,
        pointerId: id,
        pointerType,
        isPrimary: extra.isPrimary,
        button: extra.button,
        buttons: extra.buttons,
        pressure: extra.force ?? (type === 'pointerup' || type === 'pointercancel' ? 0 : .5)
    });
    Object.defineProperty(ev, 'timeStamp', {
        value: timeStamp,
        configurable: true
    });
    if (extra.coalesced) {
        const list = extra.coalesced;
        Object.defineProperty(ev, 'getCoalescedEvents', {
            value: () => list,
            configurable: true
        });
    }
    return ev;
}
/**
* Execute a `TraceAction[]` deterministically against a DOM element using synthetic `PointerEvent`s
* synchronized with Vitest fake timers (`vi.useFakeTimers()`).
*/
export function runSyntheticTrace(el, actions, opts) {
    const active = opts?.active ?? new Map();
    const timeOffset = opts?.timeOffsetMs ?? 0;
    let timeDrift = 0;
    const now = () => Math.max(1, performance.now() + 1 + timeOffset + timeDrift);
    const hasActiveOfType = (pointerType) => {
        for (const p of active.values()) {
            if (p.pointerType === pointerType) {
                return true;
            }
        }
        return false;
    };
    const dispatch = (ev, phase) => {
        if (phase === 'start' || !(el instanceof Node) || el.isConnected) {
            el.dispatchEvent(ev);
        } else {
            window.dispatchEvent(ev);
        }
    };
    for (const action of actions) {
        switch (action.kind) {
            case 'wait': {
                const ms = Math.max(0, action.ms);
                if (ms > 0) {
                    vi.advanceTimersByTime(ms);
                }
                break;
            }
            case 'time_jump': {
                if (opts?.allowMalformed) {
                    timeDrift += action.deltaMs;
                }
                break;
            }
            case 'blur': {
                active.clear();
                const blurEv = new FocusEvent('blur');
                Object.defineProperty(blurEv, 'timeStamp', {
                    value: now(),
                    configurable: true
                });
                window.dispatchEvent(blurEv);
                break;
            }
            case 'down': {
                const isPrimary = action.isPrimary ?? !hasActiveOfType(action.pointerType);
                const existing = active.get(action.id);
                if (existing && !(opts?.allowMalformed && isPrimary && existing.pointerType === action.pointerType)) {
                    // W3C Pointer Events only re-uses an active pointerId for same-type isPrimary=true recovery after a missed pointerup
                    break;
                }
                const pt = transformPoint(action.x, action.y, opts);
                const button = action.button ?? 0;
                const buttons = action.buttons ?? (button === 0 ? 1 : button === 2 ? 2 : 4);
                const force = action.force ?? .5;
                const startsTrack = button === 0 || action.pointerType === 'touch';
                if (isPrimary && opts?.allowMalformed && startsTrack) {
                    for (const [aid, p] of active) {
                        if (p.pointerType === action.pointerType) {
                            active.delete(aid);
                        }
                    }
                }
                if (startsTrack) {
                    active.set(action.id, {
                        id: action.id,
                        x: pt.x,
                        y: pt.y,
                        pointerType: action.pointerType,
                        isPrimary,
                        buttons,
                        force
                    });
                }
                const ev = makeSyntheticPointerEvent('pointerdown', pt.x, pt.y, action.id, action.pointerType, now(), {
                    isPrimary,
                    button,
                    buttons,
                    force
                });
                dispatch(ev, 'start');
                break;
            }
            case 'move': {
                const prev = active.get(action.id);
                if (!prev && !opts?.allowMalformed) {
                    break;
                }
                const pt = transformPoint(action.x, action.y, opts);
                const pointerType = prev?.pointerType ?? action.pointerType ?? 'touch';
                const isPrimary = prev?.isPrimary ?? true;
                const buttons = action.buttons ?? prev?.buttons ?? 1;
                const force = action.force ?? prev?.force ?? .5;
                const ts = now();
                let coalescedEvents;
                if (action.coalesced?.length) {
                    coalescedEvents = action.coalesced.map((c) => {
                        const cpt = transformPoint(c.x, c.y, opts);
                        return makeSyntheticPointerEvent('pointermove', cpt.x, cpt.y, action.id, pointerType, Math.max(1, ts - c.leadMs), {
                            isPrimary,
                            button: -1,
                            buttons,
                            force
                        });
                    });
                }
                if (prev) {
                    prev.x = pt.x;
                    prev.y = pt.y;
                    prev.buttons = buttons;
                    prev.force = force;
                    if (pointerType !== 'touch' && !(buttons & 1)) {
                        active.delete(action.id);
                    }
                }
                const ev = makeSyntheticPointerEvent('pointermove', pt.x, pt.y, action.id, pointerType, ts, {
                    isPrimary,
                    button: -1,
                    buttons,
                    force,
                    coalesced: coalescedEvents
                });
                dispatch(ev, 'move');
                break;
            }
            case 'up': {
                const prev = active.get(action.id);
                if (!prev && !opts?.allowMalformed) {
                    break;
                }
                const pt = action.x !== undefined && action.y !== undefined ? transformPoint(action.x, action.y, opts) : {
                    x: prev?.x ?? 0,
                    y: prev?.y ?? 0
                };
                const pointerType = prev?.pointerType ?? action.pointerType ?? 'touch';
                const isPrimary = prev?.isPrimary ?? true;
                const button = action.button ?? 0;
                const buttons = action.buttons ?? 0;
                active.delete(action.id);
                const ev = makeSyntheticPointerEvent('pointerup', pt.x, pt.y, action.id, pointerType, now(), {
                    isPrimary,
                    button,
                    buttons
                });
                dispatch(ev, 'end');
                break;
            }
            case 'cancel': {
                const ids = action.id !== undefined ? active.has(action.id) || opts?.allowMalformed ? [action.id] : [] : Array.from(active.keys());
                for (const id of ids) {
                    const prev = active.get(id);
                    active.delete(id);
                    const ev = makeSyntheticPointerEvent('pointercancel', prev?.x ?? 0, prev?.y ?? 0, id, prev?.pointerType ?? 'touch', now(), {
                        isPrimary: prev?.isPrimary ?? true,
                        button: 0,
                        buttons: 0
                    });
                    dispatch(ev, 'cancel');
                }
                break;
            }
        }
    }
    if (opts?.autoFinish) {
        if (active.size > 0) {
            vi.advanceTimersByTime(10);
            for (const [id, p] of Array.from(active.entries())) {
                active.delete(id);
                const ev = makeSyntheticPointerEvent('pointerup', p.x, p.y, id, p.pointerType, now(), {
                    isPrimary: p.isPrimary,
                    button: 0,
                    buttons: 0
                });
                dispatch(ev, 'end');
            }
        }
        // Keep fake-timer clock monotonic across subsequent runs if positive timeDrift accumulated
        const settleMs = Math.max(opts.settleMs ?? 400, timeDrift > 0 ? Math.ceil(timeDrift) + 400 : 0);
        if (settleMs > 0) {
            vi.advanceTimersByTime(settleMs);
        }
    }
}
function cdpButtonName(button) {
    if (button === 2) {
        return 'right';
    }
    if (button === 1) {
        return 'middle';
    }
    if (button === -1) {
        return 'none';
    }
    return 'left';
}
/**
* Compile abstract element-local `TraceAction[]` into strictly valid Chromium CDP `CdpBatchStep[]`:
* - Tracks active touches and pen/mouse IDs + buttons cleanly across mixed-device streams
* - Coalesces consecutive distinct-ID `touchMove` steps (with no intervening `wait`) into one CDP call
* - Clamps to interior client area (`clientWidth`/`clientHeight`) to avoid classic scrollbars
* - Auto-releases any dangling pointers on exit so Chromium never leaks input state across runs
*/
export function compileToCdpSteps(el, actions, opts) {
    const rect = el.getBoundingClientRect();
    const usableW = el.clientWidth > 8 ? el.clientWidth : rect.width;
    const usableH = el.clientHeight > 8 ? el.clientHeight : rect.height;
    const clamp = opts?.clampToElement ?? true;
    const toViewport = (x, y) => {
        const lx = clamp ? Math.max(4, Math.min(usableW - 4, x)) : x;
        const ly = clamp ? Math.max(4, Math.min(usableH - 4, y)) : y;
        return {
            x: Math.round(rect.left + lx),
            y: Math.round(rect.top + ly)
        };
    };
    const steps = [];
    const activeTouches = new Map();
    const touchSlotByActionId = new Map();
    let activePen = null;
    let activeMouse = null;
    // Track touch IDs already merged into the trailing `touchMove` step (cleared on any non-move step)
    const coalescedTouchMoveIds = new Set();
    const snapshotTouches = () => Array.from(activeTouches.values(), (p) => ({ ...p }));
    const allocateTouchSlot = (actionId) => {
        const used = new Set(touchSlotByActionId.values());
        for (let slot = 0; slot < 5; slot++) {
            if (!used.has(slot)) {
                touchSlotByActionId.set(actionId, slot);
                return slot;
            }
        }
        touchSlotByActionId.set(actionId, actionId);
        return actionId;
    };
    const isIdInUse = (id) => activeTouches.has(id) || activePen?.id === id || activeMouse?.id === id;
    for (const action of actions) {
        if (action.kind !== 'move') {
            coalescedTouchMoveIds.clear();
        }
        switch (action.kind) {
            case 'wait': {
                if (action.ms > 0) {
                    steps.push({
                        type: 'wait',
                        ms: Math.round(action.ms)
                    });
                }
                break;
            }
            case 'down': {
                if (isIdInUse(action.id)) {
                    break;
                }
                const pt = toViewport(action.x, action.y);
                const btn = cdpButtonName(action.button);
                if (action.pointerType === 'touch') {
                    if (activeTouches.size >= 5) {
                        break;
                    }
                    const slot = allocateTouchSlot(action.id);
                    activeTouches.set(action.id, {
                        id: slot,
                        x: pt.x,
                        y: pt.y,
                        ...action.force !== undefined ? { force: action.force } : {}
                    });
                    steps.push({
                        type: 'touchStart',
                        points: snapshotTouches()
                    });
                } else if (action.pointerType === 'pen') {
                    if (activePen) {
                        break;
                    }
                    const buttons = action.buttons ?? (btn === 'right' ? 2 : 1);
                    activePen = {
                        id: action.id,
                        x: pt.x,
                        y: pt.y,
                        button: btn,
                        buttons
                    };
                    steps.push({
                        type: 'penMove',
                        x: pt.x,
                        y: pt.y,
                        button: 'none',
                        buttons: 0,
                        force: 0
                    });
                    steps.push({
                        type: 'penDown',
                        x: pt.x,
                        y: pt.y,
                        button: btn,
                        buttons,
                        force: action.force ?? .5
                    });
                } else {
                    if (activeMouse) {
                        break;
                    }
                    const buttons = action.buttons ?? (btn === 'right' ? 2 : 1);
                    activeMouse = {
                        id: action.id,
                        x: pt.x,
                        y: pt.y,
                        button: btn,
                        buttons
                    };
                    steps.push({
                        type: 'mouseMove',
                        x: pt.x,
                        y: pt.y,
                        button: 'none',
                        buttons: 0
                    });
                    steps.push({
                        type: 'mouseDown',
                        x: pt.x,
                        y: pt.y,
                        button: btn,
                        buttons
                    });
                }
                break;
            }
            case 'move': {
                const pt = toViewport(action.x, action.y);
                if (activeTouches.has(action.id)) {
                    const existing = activeTouches.get(action.id);
                    existing.x = pt.x;
                    existing.y = pt.y;
                    if (action.force !== undefined) {
                        existing.force = action.force;
                    }
                    const prevStep = steps[steps.length - 1];
                    if (prevStep?.type === 'touchMove' && !coalescedTouchMoveIds.has(action.id)) {
                        prevStep.points = snapshotTouches();
                        coalescedTouchMoveIds.add(action.id);
                    } else {
                        coalescedTouchMoveIds.clear();
                        coalescedTouchMoveIds.add(action.id);
                        steps.push({
                            type: 'touchMove',
                            points: snapshotTouches()
                        });
                    }
                } else if (activePen && activePen.id === action.id) {
                    coalescedTouchMoveIds.clear();
                    const buttons = action.buttons ?? activePen.buttons;
                    activePen.x = pt.x;
                    activePen.y = pt.y;
                    activePen.buttons = buttons;
                    steps.push({
                        type: 'penMove',
                        x: pt.x,
                        y: pt.y,
                        button: 'none',
                        buttons,
                        force: action.force ?? (buttons & 1 ? .5 : 0)
                    });
                } else if (activeMouse && activeMouse.id === action.id) {
                    coalescedTouchMoveIds.clear();
                    const buttons = action.buttons ?? activeMouse.buttons;
                    activeMouse.x = pt.x;
                    activeMouse.y = pt.y;
                    activeMouse.buttons = buttons;
                    steps.push({
                        type: 'mouseMove',
                        x: pt.x,
                        y: pt.y,
                        button: 'none',
                        buttons
                    });
                }
                break;
            }
            case 'up': {
                if (activeTouches.has(action.id)) {
                    activeTouches.delete(action.id);
                    touchSlotByActionId.delete(action.id);
                    steps.push({
                        type: 'touchEnd',
                        points: snapshotTouches()
                    });
                } else if (activePen && activePen.id === action.id) {
                    const pt = action.x !== undefined && action.y !== undefined ? toViewport(action.x, action.y) : {
                        x: activePen.x,
                        y: activePen.y
                    };
                    const btn = action.button !== undefined ? cdpButtonName(action.button) : activePen.button;
                    activePen = null;
                    steps.push({
                        type: 'penUp',
                        x: pt.x,
                        y: pt.y,
                        button: btn,
                        buttons: action.buttons ?? 0
                    });
                } else if (activeMouse && activeMouse.id === action.id) {
                    const pt = action.x !== undefined && action.y !== undefined ? toViewport(action.x, action.y) : {
                        x: activeMouse.x,
                        y: activeMouse.y
                    };
                    const btn = action.button !== undefined ? cdpButtonName(action.button) : activeMouse.button;
                    activeMouse = null;
                    steps.push({
                        type: 'mouseUp',
                        x: pt.x,
                        y: pt.y,
                        button: btn,
                        buttons: action.buttons ?? 0
                    });
                }
                break;
            }
            case 'cancel': {
                if (activeTouches.size > 0) {
                    activeTouches.clear();
                    touchSlotByActionId.clear();
                    steps.push({ type: 'touchCancel' });
                }
                if (activePen) {
                    steps.push({
                        type: 'penUp',
                        x: activePen.x,
                        y: activePen.y,
                        button: activePen.button,
                        buttons: 0
                    });
                    activePen = null;
                }
                if (activeMouse) {
                    steps.push({
                        type: 'mouseUp',
                        x: activeMouse.x,
                        y: activeMouse.y,
                        button: activeMouse.button,
                        buttons: 0
                    });
                    activeMouse = null;
                }
                break;
            }
            case 'blur':
            case 'time_jump': break;
        }
    }
    if (opts?.autoRelease ?? true) {
        if (activeTouches.size > 0) {
            steps.push({
                type: 'wait',
                ms: 10
            });
            activeTouches.clear();
            touchSlotByActionId.clear();
            steps.push({
                type: 'touchEnd',
                points: []
            });
        }
        if (activePen) {
            steps.push({
                type: 'penUp',
                x: activePen.x,
                y: activePen.y,
                button: activePen.button,
                buttons: 0
            });
            activePen = null;
        }
        if (activeMouse) {
            steps.push({
                type: 'mouseUp',
                x: activeMouse.x,
                y: activeMouse.y,
                button: activeMouse.button,
                buttons: 0
            });
            activeMouse = null;
        }
    }
    if (opts?.settleMs && opts.settleMs > 0) {
        steps.push({
            type: 'wait',
            ms: opts.settleMs
        });
    }
    return steps;
}
/**
* Compile and execute a `TraceAction[]` through real Chromium CDP (`commands.realInputBatch`).
*/
export async function runCdpTrace(el, actions, opts) {
    let steps = compileToCdpSteps(el, actions, opts);
    if (opts?.deterministicTimestamps && steps.length > 0) {
        const settleMs = opts.settleMs ?? 0;
        const baseSec = Date.now() / 1000;
        let elapsedMs = 0;
        const stamped = [];
        for (let i = 0; i < steps.length; i++) {
            const step = steps[i];
            if (step.type === 'wait') {
                elapsedMs += step.ms;
                // Keep trailing settle wait so async DOM/observer callbacks flush cleanly.
                if (settleMs > 0 && i === steps.length - 1) {
                    stamped.push(step);
                }
            } else {
                stamped.push({ ...step, timestamp: baseSec + elapsedMs / 1000 });
            }
        }
        steps = stamped;
    }
    if (steps.length > 0) {
        await commands.realInputBatch(steps);
    }
}

/**
 * Execute a `TraceAction[]` using legacy `TouchEvent` / `MouseEvent` synthetic events
 * under fake timers so `TouchInput` and `TouchMouseInput` are also fuzz-tested on 2.x.
 */
export function runSyntheticTouchTrace(el, actions, opts = {}) {
    const activeTouches = new Map();
    let activeMouse = null;
    let timeOffset = opts.timeOffsetMs ?? 0;

    const nowTs = () => Math.max(1, performance.now() + 1 + timeOffset);
    const makeTouch = (id, x, y) => ({
        identifier: id,
        target: el,
        clientX: x,
        clientY: y,
        screenX: x,
        screenY: y,
        pageX: x,
        pageY: y,
    });
    const emitTouch = (kind, changed) => {
        const all = Array.from(activeTouches.values());
        const ev = new Event(`touch${kind}`, { bubbles: true, cancelable: true, composed: true });
        ev.touches = all;
        ev.targetTouches = all;
        ev.changedTouches = changed;
        Object.defineProperty(ev, 'timeStamp', { value: nowTs(), configurable: true });
        el.dispatchEvent(ev);
    };
    const emitMouse = (type, x, y, button, buttons) => {
        const ev = new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: y,
            button,
            buttons,
        });
        Object.defineProperty(ev, 'timeStamp', { value: nowTs(), configurable: true });
        (type === 'mousedown' ? el : window).dispatchEvent(ev);
    };

    for (const action of actions) {
        if (action.kind === 'wait') {
            vi.advanceTimersByTime(Math.max(0, action.ms));
            continue;
        }
        if (action.kind === 'time_jump') {
            timeOffset += action.deltaMs;
            continue;
        }
        if (action.kind === 'blur') {
            window.dispatchEvent(new FocusEvent('blur'));
            activeMouse = null;
            continue;
        }
        if (action.kind === 'down') {
            if (action.pointerType === 'mouse' && opts.includeMouse) {
                if (activeMouse) {
                    continue;
                }
                const pt = transformPoint(action.x, action.y, opts);
                const btn = action.button ?? 0;
                const btns = action.buttons ?? 1;
                activeMouse = { id: action.id, x: pt.x, y: pt.y, button: btn };
                emitMouse('mousedown', pt.x, pt.y, btn, btns);
                continue;
            }
            if (action.pointerType !== 'touch' || activeTouches.has(action.id)) {
                continue;
            }
            const pt = transformPoint(action.x, action.y, opts);
            const t = makeTouch(action.id, pt.x, pt.y);
            activeTouches.set(action.id, t);
            emitTouch('start', [t]);
        } else if (action.kind === 'move') {
            if (activeMouse && activeMouse.id === action.id) {
                const pt = transformPoint(action.x, action.y, opts);
                activeMouse.x = pt.x;
                activeMouse.y = pt.y;
                emitMouse('mousemove', pt.x, pt.y, 0, action.buttons ?? 1);
                continue;
            }
            const existing = activeTouches.get(action.id);
            if (!existing) {
                continue;
            }
            const pt = transformPoint(action.x, action.y, opts);
            const t = makeTouch(action.id, pt.x, pt.y);
            activeTouches.set(action.id, t);
            emitTouch('move', [t]);
        } else if (action.kind === 'up') {
            if (activeMouse && activeMouse.id === action.id) {
                const pt = action.x !== undefined && action.y !== undefined
                    ? transformPoint(action.x, action.y, opts)
                    : { x: activeMouse.x, y: activeMouse.y };
                const btn = action.button ?? activeMouse.button;
                activeMouse = null;
                emitMouse('mouseup', pt.x, pt.y, btn, 0);
                continue;
            }
            const existing = activeTouches.get(action.id);
            if (!existing) {
                continue;
            }
            activeTouches.delete(action.id);
            const pt = action.x !== undefined && action.y !== undefined
                ? transformPoint(action.x, action.y, opts)
                : { x: existing.clientX, y: existing.clientY };
            emitTouch('end', [makeTouch(action.id, pt.x, pt.y)]);
        } else if (action.kind === 'cancel') {
            if (activeMouse) {
                const m = activeMouse;
                activeMouse = null;
                emitMouse('mouseup', m.x, m.y, m.button, 0);
            }
            if (activeTouches.size === 0) {
                continue;
            }
            if (action.id !== undefined && activeTouches.has(action.id)) {
                const t = activeTouches.get(action.id);
                activeTouches.delete(action.id);
                emitTouch('cancel', [t]);
            } else {
                const all = Array.from(activeTouches.values());
                activeTouches.clear();
                emitTouch('cancel', all);
            }
        }
    }

    if (opts.autoFinish !== false) {
        if (activeTouches.size > 0) {
            const all = Array.from(activeTouches.values());
            activeTouches.clear();
            emitTouch('end', all);
        }
        if (activeMouse) {
            const m = activeMouse;
            activeMouse = null;
            emitMouse('mouseup', m.x, m.y, m.button, 0);
        }
    }
    const settleMs = opts.settleMs ?? 400;
    if (settleMs > 0) {
        vi.advanceTimersByTime(settleMs);
    }
}
