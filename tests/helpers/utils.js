import { vi } from 'vitest';

const POINTER_EVENT_MAP = {
    start: 'pointerdown',
    move: 'pointermove',
    end: 'pointerup',
    cancel: 'pointercancel',
};

const EASINGS = {
    linear: (p) => p,
    swing: (p) => 0.5 - Math.cos(p * Math.PI) / 2,
    quad: (p) => p ** 2,
    cubic: (p) => p ** 3,
};

let nextSyntheticPointerId = 1;
const createdElements = [];

function copyProps(target, extra) {
    if (extra) {
        for (const key of Object.keys(extra)) {
            target[key] = extra[key];
        }
    }
    return target;
}

function getFixture() {
    let fixture = document.getElementById('hammer-fixture');
    if (!fixture) {
        fixture = document.createElement('div');
        fixture.id = 'hammer-fixture';
        document.body.appendChild(fixture);
    }
    return fixture;
}

function computeRingPoints([cx, cy], elements, count, radius = 100, rotationDeg = 0) {
    const targets = Array.isArray(elements) ? elements : [elements];
    if (count === 1) {
        return [{ x: cx, y: cy, target: targets[0] }];
    }
    const rotation = (rotationDeg * Math.PI) / 180;
    const slice = (2 * Math.PI) / count;
    const points = [];
    for (let i = 0; i < count; i++) {
        const angle = slice * i + rotation;
        points.push({
            x: cx + radius * Math.cos(angle),
            y: cy + radius * Math.sin(angle),
            target: targets[i % targets.length],
        });
    }
    return points;
}

function triggerSyntheticPoints(points, type, ids) {
    const fakeNow = vi.isFakeTimers() ? Math.max(1, performance.now() + 1) : undefined;
    if (utils.inputMode === 'touch' || typeof window.PointerEvent !== 'function') {
        const touchList = points.map((pt, i) => ({
            identifier: ids[i],
            target: pt.target,
            clientX: Math.round(pt.x),
            clientY: Math.round(pt.y),
            screenX: Math.round(pt.x),
            screenY: Math.round(pt.y),
            pageX: Math.round(pt.x),
            pageY: Math.round(pt.y),
        }));
        const active = (type === 'end' || type === 'cancel') ? [] : touchList;
        const ev = new Event(`touch${type}`, { bubbles: true, cancelable: true, composed: true });
        ev.touches = active;
        ev.targetTouches = active;
        ev.changedTouches = touchList;
        if (fakeNow !== undefined) {
            Object.defineProperty(ev, 'timeStamp', { value: fakeNow, configurable: true });
        }
        points[0].target.dispatchEvent(ev);
        return;
    }

    const isMove = type === 'move';
    const isRelease = type === 'end' || type === 'cancel';
    for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        const x = Math.round(pt.x);
        const y = Math.round(pt.y);
        const ev = new PointerEvent(POINTER_EVENT_MAP[type], {
            bubbles: true,
            cancelable: true,
            composed: true,
            clientX: x,
            clientY: y,
            screenX: x,
            screenY: y,
            pointerId: ids[i],
            pointerType: 'touch',
            isPrimary: i === 0,
            button: isMove ? -1 : 0,
            buttons: isRelease ? 0 : 1,
        });
        if (fakeNow !== undefined) {
            Object.defineProperty(ev, 'timeStamp', { value: fakeNow, configurable: true });
        }
        pt.target.dispatchEvent(ev);
    }
}

async function sleepMs(ms) {
    if (vi.isFakeTimers()) {
        await vi.advanceTimersByTimeAsync(ms);
        return;
    }
    await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function simulateMotion(elements, opts = {}) {
    const options = {
        pos: [10, 10],
        duration: 250,
        touches: 1,
        deltaX: 0,
        deltaY: 0,
        radius: 100,
        scale: 1,
        rotation: 0,
        easing: 'swing',
        ...opts,
    };
    const interval = 10;
    const moveSteps = Math.max(1, Math.ceil(options.duration / interval));
    const ids = Array.from({ length: options.touches }, () => nextSyntheticPointerId++);
    const easingFn = EASINGS[options.easing] || EASINGS.linear;

    const frame = (progress) => {
        const radius = options.scale !== 1
            ? options.radius - options.radius * (1 - options.scale) * progress
            : options.radius;
        const eased = easingFn(progress);
        const posX = options.pos[0] + options.deltaX * eased;
        const posY = options.pos[1] + options.deltaY * eased;
        return computeRingPoints([posX, posY], elements, options.touches, radius, options.rotation * progress);
    };

    let lastPoints = frame(0);
    triggerSyntheticPoints(lastPoints, 'start', ids);
    for (let i = 1; i <= moveSteps; i++) {
        await sleepMs(interval);
        lastPoints = frame(i / moveSteps);
        triggerSyntheticPoints(lastPoints, 'move', ids);
    }
    await sleepMs(interval);
    triggerSyntheticPoints(lastPoints, 'end', ids);
    await sleepMs(25);
}

export async function simulateHold(elements, opts = {}) {
    const pos = opts.pos ?? [10, 10];
    const touches = opts.touches ?? 1;
    const ids = Array.from({ length: touches }, () => nextSyntheticPointerId++);
    const points = computeRingPoints(pos, elements, touches, opts.radius ?? 100);
    triggerSyntheticPoints(points, 'start', ids);
    await sleepMs(opts.duration ?? 50);
    triggerSyntheticPoints(points, 'end', ids);
    const settleMs = opts.settleMs ?? 25;
    if (settleMs > 0) {
        await sleepMs(settleMs);
    }
}

export async function simulateDoubleTap(elements, opts = {}) {
    const pos = opts.pos ?? [10, 10];
    const pos2 = opts.pos2 ?? [pos[0] + 1, pos[1] + 1];
    const duration = opts.duration ?? 50;
    const interval = opts.interval ?? 100;
    await simulateHold(elements, { pos, duration, settleMs: 0 });
    await sleepMs(interval);
    await simulateHold(elements, { pos: pos2, duration, settleMs: 25 });
}

export function simulateGesture(name, elements, opts = {}) {
    switch (name) {
        case 'press':
            return simulateHold(elements, { pos: [10, 10], duration: 500, ...opts });
        case 'tap':
            return simulateHold(elements, { pos: [10, 10], duration: 50, ...opts });
        case 'doubleTap':
            return simulateDoubleTap(elements, opts);
        case 'pan':
            return simulateMotion(elements, { pos: [10, 10], deltaX: 300, deltaY: 150, duration: 250, touches: 1, ...opts });
        case 'swipe':
            return simulateMotion(elements, { pos: [10, 10], deltaX: 300, deltaY: 150, duration: 250, touches: 1, easing: 'cubic', ...opts });
        case 'pinch':
            return simulateMotion(elements, { pos: [300, 300], scale: 2, duration: 250, radius: 100, touches: 2, ...opts });
        case 'rotate':
            return simulateMotion(elements, { pos: [300, 300], rotation: 180, duration: 250, touches: 2, ...opts });
        case 'pinchRotate':
            return simulateMotion(elements, { pos: [300, 300], rotation: 180, radius: 100, scale: 0.5, duration: 250, touches: 2, ...opts });
        default:
            throw new Error(`Unknown gesture: ${name}`);
    }
}

export function createHitArea(parent = null, style = {}) {
    const host = parent == null ? getFixture() : parent;
    const hitArea = document.createElement('div');
    hitArea.style.background = '#eee';
    hitArea.style.height = '300px';
    Object.assign(hitArea.style, style);
    host.appendChild(hitArea);
    createdElements.push(hitArea);
    return hitArea;
}

export function cleanupHitAreas() {
    while (createdElements.length > 0) {
        createdElements.pop().remove();
    }
    const fixture = document.getElementById('hammer-fixture');
    if (fixture) {
        fixture.innerHTML = '';
    }
}

export const utils = {
    inputMode: 'pointer',

    getFixture,
    createHitArea,
    cleanupHitAreas,

    triggerDomEvent(obj, name) {
        const event = document.createEvent('Event');
        event.initEvent(name, true, true);
        obj.dispatchEvent(event);
    },

    createTouchEvent(name, x, y, identifier, target) {
        const event = new Event(`touch${name}`, { bubbles: true, cancelable: true, composed: true });

        const touch = {
            clientX: x,
            clientY: y,
            identifier: identifier || 0,
        };
        if (target) {
            touch.target = target;
        }
        const isEnd = name === 'end' || name === 'cancel';
        event.touches = event.targetTouches = isEnd ? [] : [touch];
        event.changedTouches = [touch];

        return event;
    },

    createPointerEvent(name, x, y, identifier, extra) {
        const id = identifier || 0;
        const type = POINTER_EVENT_MAP[name] || name;
        const event = new Event(type, { bubbles: true, cancelable: true, composed: true });
        event.clientX = x;
        event.clientY = y;
        event.pointerId = id;
        event.pointerType = 'touch';
        event.isPrimary = (extra && extra.pointerType === 'mouse') ? true : id === 0;
        event.button = type === 'pointermove' ? -1 : 0;
        event.buttons = (type === 'pointerup' || type === 'pointercancel') ? 0 : 1;
        return copyProps(event, extra);
    },

    createMouseEvent(type, x, y, extra) {
        const event = new Event(type, { bubbles: true, cancelable: true, composed: true });
        event.clientX = x;
        event.clientY = y;
        event.button = 0;
        event.buttons = type === 'mouseup' ? 0 : 1;
        event.which = 1;
        return copyProps(event, extra);
    },

    dispatchMouseEvent(el, type, x, y, extra) {
        el.dispatchEvent(utils.createMouseEvent(type, x, y, extra));
    },

    dispatchMouseTap(el, x, y) {
        utils.dispatchMouseEvent(el, 'mousedown', x, y);
        utils.dispatchMouseEvent(el, 'mouseup', x, y);
    },

    dispatchRawTouchEvent(el, name, x, y, identifier) {
        const event = utils.createTouchEvent(name, x, y, identifier, el);
        el.dispatchEvent(event);
    },

    dispatchRawTap(el, x, y, count) {
        const taps = count || 1;
        for (let i = 0; i < taps; i++) {
            utils.dispatchRawTouchEvent(el, 'start', x, y);
            utils.dispatchRawTouchEvent(el, 'end', x, y);
        }
    },

    dispatchTouchEvent(el, name, x, y, identifier) {
        const event = utils.inputMode === 'pointer'
            ? utils.createPointerEvent(name, x, y, identifier)
            : utils.createTouchEvent(name, x, y, identifier, el);
        el.dispatchEvent(event);
    },

    dispatchMultiTouchEvent(el, name, touches, changedTouches) {
        if (utils.inputMode === 'pointer') {
            const list = changedTouches || touches;
            for (let i = 0; i < list.length; i++) {
                const t = list[i];
                const id = t.identifier !== undefined ? t.identifier : i;
                const ev = utils.createPointerEvent(name, t.clientX, t.clientY, id);
                ev.isPrimary = id === 0 || (i === 0 && (touches.length === 0 ? false : touches[0] === t));
                (t.target || el).dispatchEvent(ev);
            }
            return;
        }
        const event = new Event(`touch${name}`, { bubbles: true, cancelable: true, composed: true });
        event.touches = event.targetTouches = touches;
        event.changedTouches = changedTouches || touches;
        el.dispatchEvent(event);
    },

    dispatchTap(el, x, y, count) {
        const taps = count || 1;
        for (let i = 0; i < taps; i++) {
            utils.dispatchTouchEvent(el, 'start', x, y);
            utils.dispatchTouchEvent(el, 'end', x, y);
        }
    },

    createSrcEvent(extra) {
        return copyProps({
            cancelable: true,
            prevented: false,
            preventDefault() {
                this.prevented = true;
            },
        }, extra);
    },

    createInputData(overrides) {
        const pointers = (overrides && overrides.pointers) || [{ clientX: 0, clientY: 0 }];
        const data = copyProps({
            eventType: window.$H.INPUT_MOVE,
            pointers,
            changedPointers: pointers,
            maxPointers: pointers.length,
            distance: 0,
            deltaX: 0,
            deltaY: 0,
            deltaTime: 20,
            direction: window.Hammer.DIRECTION_RIGHT,
            offsetDirection: window.Hammer.DIRECTION_RIGHT,
            srcEvent: utils.createSrcEvent(),
        }, overrides);
        if (overrides && overrides.direction !== undefined && overrides.offsetDirection === undefined) {
            data.offsetDirection = overrides.direction;
        }
        return data;
    },

    feedInput(manager, eventType, pointers, changedPointers, srcEventExtra) {
        window.$H.inputHandler(manager, eventType, {
            pointers,
            changedPointers: changedPointers || pointers,
            pointerType: (srcEventExtra && srcEventExtra.pointerType) || 'touch',
            srcEvent: utils.createSrcEvent(srcEventExtra),
        });
    },

    feedPoint(manager, eventType, x, y, srcEventExtra) {
        utils.feedInput(manager, eventType, [{ clientX: x, clientY: y }], null, srcEventExtra);
    },

    recordEvents(manager, eventNames) {
        const recorded = [];
        manager.on(eventNames, (ev) => {
            recorded.push(ev.type);
        });
        return recorded;
    },
};
