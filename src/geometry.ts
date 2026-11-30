export interface Point {
    x: number;
    y: number;
}

/** Cardinal direction reported on emitted gesture events. */
export type GestureDirection = 'none' | 'left' | 'right' | 'up' | 'down';

/** Direction option accepting a readable string (`'horizontal'`, `'all'`, ...) or array of directions. */
export type DirectionOption =
    | GestureDirection
    | 'horizontal'
    | 'vertical'
    | 'all'
    | readonly GestureDirection[];

/** @internal */
export const DIR_NONE = 0;
/** @internal */
export const DIR_LEFT = 1;
/** @internal */
export const DIR_RIGHT = 2;
/** @internal */
export const DIR_UP = 4;
/** @internal */
export const DIR_DOWN = 8;
/** @internal */
export const DIR_HORIZONTAL = DIR_LEFT | DIR_RIGHT;
/** @internal */
export const DIR_VERTICAL = DIR_UP | DIR_DOWN;
/** @internal */
export const DIR_ALL = DIR_HORIZONTAL | DIR_VERTICAL;

const DIRECTION_BITS: Record<GestureDirection, number> = {
    none: DIR_NONE,
    left: DIR_LEFT,
    right: DIR_RIGHT,
    up: DIR_UP,
    down: DIR_DOWN,
};

const DIRECTION_OPTION_MAP: Record<string, number> = {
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

    if (Math.abs(x) >= Math.abs(y)) {
        return x < 0 ? 'left' : 'right';
    }
    return y < 0 ? 'up' : 'down';
}

export function pointDistance(p1: Point, p2: Point): number {
    return Math.hypot(p2.x - p1.x, p2.y - p1.y);
}

export function pointerDistance(
    p1: { clientX: number; clientY: number },
    p2: { clientX: number; clientY: number },
): number {
    return Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY);
}

/** @internal */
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

/** @internal */
export function matchesDirection(mask: number, direction: GestureDirection): boolean {
    return Boolean(mask & DIRECTION_BITS[direction]);
}

/** @internal */
export function resolveDirection(direction: DirectionOption | undefined): number {
    if (Array.isArray(direction)) {
        let mask = DIR_NONE;
        for (const item of direction) {
            if (typeof item === 'string') {
                const key = item.toLowerCase().trim();
                if (Object.hasOwn(DIRECTION_OPTION_MAP, key)) {
                    mask |= DIRECTION_OPTION_MAP[key];
                }
            }
        }
        return mask;
    }
    if (typeof direction === 'string') {
        const key = direction.toLowerCase().trim();
        return Object.hasOwn(DIRECTION_OPTION_MAP, key) ? DIRECTION_OPTION_MAP[key] : DIR_NONE;
    }
    return DIR_NONE;
}
