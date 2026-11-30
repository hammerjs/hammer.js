import {
    DIRECTION_ALL,
    DIRECTION_DOWN,
    DIRECTION_HORIZONTAL,
    DIRECTION_LEFT,
    DIRECTION_NONE,
    DIRECTION_RIGHT,
    DIRECTION_UP,
    DIRECTION_VERTICAL,
} from './constants.ts';

export interface Point {
    x: number;
    y: number;
}

/** Cardinal direction reported on emitted gesture events. */
export type GestureDirection = 'none' | 'left' | 'right' | 'up' | 'down';

/** Direction option accepting either a readable string (`'horizontal'`, `'all'`, ...) or a `DIRECTION_*` bitmask. */
export type DirectionOption = GestureDirection | 'horizontal' | 'vertical' | 'all' | number;

const PROPS_XY = ['x', 'y'] as const;

const DIRECTION_OPTION_MAP: Record<string, number> = {
    none: DIRECTION_NONE,
    left: DIRECTION_LEFT,
    right: DIRECTION_RIGHT,
    up: DIRECTION_UP,
    down: DIRECTION_DOWN,
    horizontal: DIRECTION_HORIZONTAL,
    vertical: DIRECTION_VERTICAL,
    all: DIRECTION_ALL,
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

export function getDirection(x: number, y: number): number {
    if (x === 0 && y === 0) {
        return DIRECTION_NONE;
    }

    if (Math.abs(x) >= Math.abs(y)) {
        return x < 0 ? DIRECTION_LEFT : DIRECTION_RIGHT;
    }
    return y < 0 ? DIRECTION_UP : DIRECTION_DOWN;
}

export function getDistance(
    p1: Record<string, any>,
    p2: Record<string, any>,
    props: readonly [string, string] = PROPS_XY,
): number {
    const x = p2[props[0]] - p1[props[0]];
    const y = p2[props[1]] - p1[props[1]];

    return Math.hypot(x, y);
}

export function getAngle(
    p1: Record<string, any>,
    p2: Record<string, any>,
    props: readonly [string, string] = PROPS_XY,
): number {
    const x = p2[props[0]] - p1[props[0]];
    const y = p2[props[1]] - p1[props[1]];
    return Math.atan2(y, x) * 180 / Math.PI;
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

export function directionToName(direction: number): GestureDirection {
    if (direction === DIRECTION_DOWN) {
        return 'down';
    }
    if (direction === DIRECTION_UP) {
        return 'up';
    }
    if (direction === DIRECTION_LEFT) {
        return 'left';
    }
    if (direction === DIRECTION_RIGHT) {
        return 'right';
    }
    return 'none';
}

export function resolveDirection(direction: DirectionOption | undefined): number {
    if (typeof direction === 'number') {
        return direction;
    }
    if (typeof direction === 'string') {
        const key = direction.toLowerCase().trim();
        return Object.hasOwn(DIRECTION_OPTION_MAP, key) ? DIRECTION_OPTION_MAP[key] : DIRECTION_NONE;
    }
    return DIRECTION_NONE;
}
