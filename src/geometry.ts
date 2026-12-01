export interface Point {
    x: number;
    y: number;
}

/** Non-empty cardinal gesture direction. */
export type CardinalDirection = 'left' | 'right' | 'up' | 'down';

/** Cardinal direction reported on emitted gesture events. */
export type GestureDirection = 'none' | CardinalDirection;

/** Direction option accepting a readable string (`'horizontal'`, `'all'`, ...) or array of directions. */
export type DirectionOption =
    | CardinalDirection
    | 'horizontal'
    | 'vertical'
    | 'all'
    | readonly CardinalDirection[];

const DIR_NONE = 0;
const DIR_LEFT = 1;
const DIR_RIGHT = 2;
const DIR_UP = 4;
const DIR_DOWN = 8;
export const DIR_HORIZONTAL = DIR_LEFT | DIR_RIGHT;
export const DIR_VERTICAL = DIR_UP | DIR_DOWN;
export const DIR_ALL = DIR_HORIZONTAL | DIR_VERTICAL;

const DIRECTION_MASK: Record<string, number> = {
    none: DIR_NONE,
    left: DIR_LEFT,
    right: DIR_RIGHT,
    up: DIR_UP,
    down: DIR_DOWN,
    horizontal: DIR_HORIZONTAL,
    vertical: DIR_VERTICAL,
    all: DIR_ALL,
};

export function getCenter(pointers: readonly { clientX: number; clientY: number }[]): Point {
    const pointersLength = pointers.length;

    if (!pointersLength) {
        return { x: 0, y: 0 };
    }

    if (pointersLength === 1) {
        return {
            x: pointers[0].clientX,
            y: pointers[0].clientY,
        };
    }

    let x = 0;
    let y = 0;
    for (const pointer of pointers) {
        x += pointer.clientX;
        y += pointer.clientY;
    }

    return {
        x: x / pointersLength,
        y: y / pointersLength,
    };
}

export function getDirection(x: number, y: number): GestureDirection {
    if (x === 0 && y === 0) {
        return 'none';
    }

    const ax = Math.abs(x);
    const ay = Math.abs(y);
    if (ax >= ay) {
        return x < 0 ? 'left' : 'right';
    }
    if (ay > ax) {
        return y < 0 ? 'up' : 'down';
    }
    return 'none';
}

export function pointerDistance(
    p1: { clientX: number; clientY: number },
    p2: { clientX: number; clientY: number },
): number {
    const dx = p2.clientX - p1.clientX;
    const dy = p2.clientY - p1.clientY;
    return Math.sqrt(dx * dx + dy * dy);
}

export const RAD_TO_DEG = 180 / Math.PI;

export function pointerAngle(
    p1: { clientX: number; clientY: number },
    p2: { clientX: number; clientY: number },
): number {
    return Math.atan2(p2.clientY - p1.clientY, p2.clientX - p1.clientX) * RAD_TO_DEG;
}

export function normalizeAngle(angle: number): number {
    angle %= 360;
    if (angle > 180) {
        angle -= 360;
    } else if (angle < -180) {
        angle += 360;
    }
    return angle || 0;
}

export function matchesDirection(mask: number, direction: GestureDirection): boolean {
    return Boolean(mask & DIRECTION_MASK[direction]);
}

export function resolveDirection(direction: DirectionOption | undefined): number {
    if (!direction) {
        return DIR_NONE;
    }
    if (typeof direction === 'string') {
        return Object.hasOwn(DIRECTION_MASK, direction) ? DIRECTION_MASK[direction] : DIR_NONE;
    }
    if (!Array.isArray(direction)) {
        return DIR_NONE;
    }
    let mask = DIR_NONE;
    for (const item of direction) {
        if (Object.hasOwn(DIRECTION_MASK, item)) {
            mask |= DIRECTION_MASK[item];
        }
    }
    return mask;
}
