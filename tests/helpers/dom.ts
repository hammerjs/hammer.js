import { vi } from 'vitest';
import { getWindowForElement } from '../../src/dom.ts';
import type { Manager } from '../../src/manager.ts';
import type { GesturePhase } from '../../src/pointer_tracker.ts';
import type { GestureFrame } from '../../src/gesture_session.ts';
import type { RecognizerEvent, RecognizerEventListener } from '../../src/recognizer_event.ts';

export type PointerType = 'touch' | 'pen' | 'mouse' | (string & {});

export interface TestPointer {
    clientX: number;
    clientY: number;
    pointerId?: number;
    pointerType?: PointerType;
    target?: EventTarget | null;
}

const POINTER_EVENT_TYPES: Record<string, string> = {
    start: 'pointerdown',
    move: 'pointermove',
    end: 'pointerup',
    cancel: 'pointercancel',
};

const createdElements = new Set<HTMLElement>();
let nextSyntheticPointerId = 1;

/**
 * Create a styled hit-area element appended to `parent` (default `document.body`).
 * Automatically cleaned up when `cleanupHitAreas()` runs in `afterEach`.
 */
export function createHitArea(parent: HTMLElement = document.body): HTMLDivElement {
    const hitArea = document.createElement('div');
    hitArea.style.background = 'silver';
    hitArea.style.height = '300px';
    hitArea.style.width = '300px';
    parent.appendChild(hitArea);
    if (parent === document.body) {
        createdElements.add(hitArea);
    }
    return hitArea;
}

export function cleanupHitAreas(): void {
    for (const el of createdElements) {
        el.remove();
    }
    createdElements.clear();
}

export function createSrcEvent(extra?: Record<string, unknown>): PointerEvent & { prevented: boolean } {
    const srcEvent = {
        prevented: false,
        preventDefault() {
            this.prevented = true;
        },
        composedPath() {
            return [];
        },
        ...extra,
    };
    return srcEvent as unknown as PointerEvent & { prevented: boolean };
}

export function createInputData(
    overrides?: Omit<Partial<GestureFrame>, 'pointers' | 'changedPointers'> & {
        pointers?: readonly TestPointer[];
        changedPointers?: readonly TestPointer[];
    },
): GestureFrame {
    const pointers = (overrides?.pointers ?? [{ clientX: 0, clientY: 0 }]) as readonly PointerEvent[];
    const changedPointers = (overrides?.changedPointers ?? pointers) as readonly PointerEvent[];
    return {
        phase: 'move',
        center: { x: 0, y: 0 },
        timeStamp: Date.now(),
        deltaTime: 10,
        deltaX: 0,
        deltaY: 0,
        offsetDirection: 'right',
        angle: 0,
        distance: 0,
        velocityX: 0,
        velocityY: 0,
        speed: 0,
        direction: 'right',
        scale: 1,
        rotation: 0,
        maxPointers: 1,
        target: document.body,
        srcEvent: createSrcEvent(),
        ...overrides,
        pointers,
        changedPointers,
    };
}

export function onEvents<TEvent extends RecognizerEvent = RecognizerEvent>(
    manager: Manager,
    eventTypes: string,
    handler: RecognizerEventListener<TEvent>,
    options?: { once?: boolean },
): void {
    for (const type of eventTypes.trim().split(/\s+/)) {
        if (type) {
            manager.on<TEvent>(type, handler, options);
        }
    }
}

export function offEvents<TEvent extends RecognizerEvent = RecognizerEvent>(
    manager: Manager,
    eventTypes: string,
    handler?: RecognizerEventListener<TEvent>,
): void {
    for (const type of eventTypes.trim().split(/\s+/)) {
        if (type) {
            manager.off<TEvent>(type, handler);
        }
    }
}

export function recordEvents(manager: Manager, eventTypes: string): string[] {
    const events: string[] = [];
    onEvents(manager, eventTypes, (ev) => {
        events.push(ev.type);
    });
    return events;
}

export function feedInput(
    manager: Manager,
    phase: GesturePhase,
    pointers: TestPointer[],
    changedPointers?: TestPointer[],
    extra?: { pointerType?: PointerType; target?: EventTarget | null; timeStamp?: number; composedPath?: () => EventTarget[] },
): void {
    const changed = changedPointers ?? pointers;
    const defaultTarget = extra?.target ?? manager.options.inputTarget ?? manager.element;
    if (!defaultTarget) {
        return;
    }
    const win = getWindowForElement(manager.options.inputTarget ?? manager.element ?? defaultTarget);
    for (let i = 0; i < changed.length; i++) {
        const pt = changed[i];
        const idx = pointers.indexOf(pt);
        const id = pt.pointerId ?? (idx >= 0 ? idx + 1 : i + 1);
        const isPrimary = idx === 0 && (phase !== 'start' || pointers.length === changed.length);
        const ev = createPointerEvent(phase, pt.clientX, pt.clientY, id, {
            pointerType: pt.pointerType ?? extra?.pointerType ?? 'touch',
            isPrimary,
        });
        if (extra?.timeStamp !== undefined) {
            Object.defineProperty(ev, 'timeStamp', { value: extra.timeStamp, configurable: true });
        }
        if (extra?.composedPath) {
            Object.defineProperty(ev, 'composedPath', { value: extra.composedPath, configurable: true });
        }
        const target = pt.target ?? defaultTarget;
        if (phase === 'start' || (target instanceof Node && target.isConnected)) {
            target.dispatchEvent(ev);
        } else {
            win.dispatchEvent(ev);
        }
    }
}

export function feedPoint(
    manager: Manager,
    phase: GesturePhase,
    x: number,
    y: number,
    extra?: { pointerType?: PointerType; target?: EventTarget | null; timeStamp?: number; composedPath?: () => EventTarget[] },
): void {
    const pt: TestPointer = { pointerId: 1, clientX: x, clientY: y };
    feedInput(manager, phase, [pt], [pt], extra);
}

export function createPointerEvent(
    type: string,
    x: number,
    y: number,
    pointerId = 1,
    extra?: PointerEventInit,
): PointerEvent {
    const eventType = POINTER_EVENT_TYPES[type] ?? type;
    const isRelease = eventType === 'pointerup' || eventType === 'pointercancel';
    const isMove = eventType === 'pointermove';
    return new PointerEvent(eventType, {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: x,
        clientY: y,
        screenX: x,
        screenY: y,
        pointerId,
        pointerType: 'touch',
        isPrimary: pointerId <= 1,
        button: isMove ? -1 : 0,
        buttons: isRelease ? 0 : 1,
        ...extra,
    });
}

export function dispatchPointerEvent(
    el: EventTarget,
    type: 'start' | 'move' | 'end' | 'cancel',
    x: number,
    y: number,
    pointerId = 1,
    extra?: PointerEventInit,
): void {
    el.dispatchEvent(createPointerEvent(type, x, y, pointerId, extra));
}

export function dispatchMultiPointerEvent(
    el: EventTarget,
    type: 'start' | 'move' | 'end' | 'cancel',
    points: Array<{ clientX: number; clientY: number; identifier?: number; pointerId?: number; target?: EventTarget }>,
    changedPoints?: Array<{ clientX: number; clientY: number; identifier?: number; pointerId?: number; target?: EventTarget }>,
): void {
    const list = changedPoints ?? points;
    list.forEach((pt, i) => {
        const target = pt.target ?? el;
        const id = pt.pointerId ?? ((pt.identifier ?? i) + 1);
        target.dispatchEvent(createPointerEvent(type, pt.clientX, pt.clientY, id, {
            isPrimary: i === 0,
        }));
    });
}

export function dispatchTap(el: EventTarget, x = 20, y = 20, count = 1): void {
    for (let i = 0; i < count; i++) {
        const id = nextSyntheticPointerId++;
        dispatchPointerEvent(el, 'start', x, y, id, { isPrimary: true });
        dispatchPointerEvent(el, 'end', x, y, id, { isPrimary: true });
    }
}

interface SyntheticGestureOptions {
    pos?: [number, number];
    pos2?: [number, number];
    duration?: number;
    interval?: number;
    touches?: number;
    deltaX?: number;
    deltaY?: number;
    radius?: number;
    scale?: number;
    rotation?: number;
    easing?: 'linear' | 'swing' | 'quad' | 'cubic';
}

const EASINGS: Record<NonNullable<SyntheticGestureOptions['easing']>, (p: number) => number> = {
    linear: (p) => p,
    swing: (p) => 0.5 - Math.cos(p * Math.PI) / 2,
    quad: (p) => p ** 2,
    cubic: (p) => p ** 3,
};

function computeRingPoints(
    [cx, cy]: [number, number],
    elements: EventTarget | EventTarget[],
    count: number,
    radius = 100,
    rotationDeg = 0,
): Array<{ x: number; y: number; target: EventTarget }> {
    const targets = Array.isArray(elements) ? elements : [elements];
    if (count === 1) {
        return [{ x: cx, y: cy, target: targets[0] }];
    }
    const rotation = (rotationDeg * Math.PI) / 180;
    const slice = (2 * Math.PI) / count;
    const points: Array<{ x: number; y: number; target: EventTarget }> = [];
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

function triggerSyntheticPoints(
    points: Array<{ x: number; y: number; target: EventTarget }>,
    type: 'start' | 'move' | 'end' | 'cancel',
    ids: number[],
): void {
    const fakeNow = vi.isFakeTimers() ? performance.now() : undefined;
    for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        const ev = createPointerEvent(type, Math.round(pt.x), Math.round(pt.y), ids[i], {
            isPrimary: i === 0,
        });
        if (fakeNow !== undefined) {
            Object.defineProperty(ev, 'timeStamp', { value: fakeNow, configurable: true });
        }
        pt.target.dispatchEvent(ev);
    }
}

async function sleepMs(ms: number): Promise<void> {
    if (vi.isFakeTimers()) {
        await vi.advanceTimersByTimeAsync(ms);
        return;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/**
 * Async synthetic PointerEvent gesture simulator (works with both real and fake timers).
 */
export async function simulateMotion(
    elements: EventTarget | EventTarget[],
    opts: SyntheticGestureOptions = {},
): Promise<void> {
    const options = {
        pos: [10, 10] as [number, number],
        duration: 250,
        touches: 1,
        deltaX: 0,
        deltaY: 0,
        radius: 100,
        scale: 1,
        rotation: 0,
        easing: 'swing' as const,
        ...opts,
    };
    const interval = 10;
    const moveSteps = Math.max(1, Math.ceil(options.duration / interval));
    const ids = Array.from({ length: options.touches }, () => nextSyntheticPointerId++);
    const easingFn = EASINGS[options.easing];

    const frame = (progress: number) => {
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

export async function simulateHold(
    elements: EventTarget | EventTarget[],
    opts: { pos?: [number, number]; duration?: number; touches?: number; radius?: number; settleMs?: number } = {},
): Promise<void> {
    const pos = opts.pos ?? [10, 10];
    const touches = opts.touches ?? 1;
    const ids = Array.from({ length: touches }, () => nextSyntheticPointerId++);
    const points = computeRingPoints(pos, elements, touches, opts.radius ?? 100);
    triggerSyntheticPoints(points, 'start', ids);
    await sleepMs(opts.duration ?? 50);
    triggerSyntheticPoints(points, 'end', ids);
    if ((opts.settleMs ?? 25) > 0) {
        await sleepMs(opts.settleMs ?? 25);
    }
}

export async function simulateDoubleTap(
    elements: EventTarget | EventTarget[],
    opts: { pos?: [number, number]; pos2?: [number, number]; duration?: number; interval?: number } = {},
): Promise<void> {
    const pos = opts.pos ?? [10, 10];
    const pos2 = opts.pos2 ?? [11, 11];
    const duration = opts.duration ?? 50;
    const interval = opts.interval ?? 100;
    await simulateHold(elements, { pos, duration, settleMs: 0 });
    await sleepMs(interval);
    await simulateHold(elements, { pos: pos2, duration, settleMs: 25 });
}
