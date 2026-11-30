import { DIRECTION_RIGHT, INPUT_MOVE } from '../../src/constants.ts';
import { inputHandler } from '../../src/input.ts';
import type { Manager } from '../../src/manager.ts';
import type { HammerInput, HammerSrcEvent, PointerLike, PointerType } from '../../src/types.ts';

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

export function createSrcEvent(extra?: Record<string, unknown>): HammerSrcEvent & { prevented: boolean } {
    const srcEvent = {
        prevented: false,
        preventDefault() {
            this.prevented = true;
        },
        ...extra,
    };
    return srcEvent as HammerSrcEvent & { prevented: boolean };
}

export function createInputData(overrides?: Partial<HammerInput>): HammerInput {
    return {
        eventType: INPUT_MOVE,
        pointers: [{ clientX: 0, clientY: 0 }],
        changedPointers: [{ clientX: 0, clientY: 0 }],
        pointerType: 'touch',
        type: 'hammer.input',
        isFirst: false,
        isFinal: false,
        center: { x: 0, y: 0 },
        timeStamp: Date.now(),
        deltaTime: 10,
        deltaX: 0,
        deltaY: 0,
        offsetDirection: DIRECTION_RIGHT,
        angle: 0,
        distance: 0,
        overallVelocityX: 0,
        overallVelocityY: 0,
        overallVelocity: 0,
        velocityX: 0,
        velocityY: 0,
        velocity: 0,
        direction: DIRECTION_RIGHT,
        scale: 1,
        rotation: 0,
        maxPointers: 1,
        target: document.body,
        preventDefault: () => {},
        srcEvent: createSrcEvent(),
        ...overrides,
    };
}

export function recordEvents(manager: Manager, eventTypes: string): string[] {
    const events: string[] = [];
    manager.on(eventTypes, (ev) => {
        events.push(ev.type);
    });
    return events;
}

export function feedInput(
    manager: Manager,
    eventType: number,
    pointers: PointerLike[],
    changedPointers?: PointerLike[],
    extra?: { pointerType?: PointerType; target?: EventTarget | null; timeStamp?: number; composedPath?: () => EventTarget[] },
): void {
    const srcEvent = createSrcEvent(extra);
    inputHandler(manager, eventType, {
        pointers,
        changedPointers: changedPointers ?? pointers,
        pointerType: extra?.pointerType ?? 'touch',
        srcEvent,
    });
}

export function feedPoint(
    manager: Manager,
    eventType: number,
    x: number,
    y: number,
    extra?: { pointerType?: PointerType; target?: EventTarget | null; timeStamp?: number; composedPath?: () => EventTarget[] },
): void {
    const pt: PointerLike = { pointerId: 1, clientX: x, clientY: y };
    feedInput(manager, eventType, [pt], [pt], extra);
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

export interface SyntheticGestureOptions {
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
    for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        pt.target.dispatchEvent(
            createPointerEvent(type, Math.round(pt.x), Math.round(pt.y), ids[i], {
                isPrimary: i === 0,
            }),
        );
    }
}

function sleepMs(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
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
