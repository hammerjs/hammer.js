import type { TraceAction } from '../fuzz/trace.ts';

export interface ElementRect {
    left: number;
    top: number;
    width: number;
    height: number;
}

/**
 * Affine mapping from browser CSS viewport coordinates (`clientX`, `clientY`)
 * to native iOS screen points (used by XCUITest W3C Actions in `NATIVE_APP` context).
 */
export interface ViewportTransform {
    originX: number;
    originY: number;
    scaleX: number;
    scaleY: number;
}

export type W3cPointerAction =
    | { type: 'pointerMove'; duration: number; x: number; y: number; origin: 'viewport' }
    | { type: 'pointerDown'; button: 0 }
    | { type: 'pointerUp'; button: 0 }
    | { type: 'pause'; duration: number };

export interface W3cPointerSource {
    type: 'pointer';
    id: string;
    parameters: { pointerType: 'touch' };
    actions: W3cPointerAction[];
}

export interface W3cTouchSegment {
    /** Inter-segment wait (ms) requested before executing this touch cluster. */
    delayBeforeMs: number;
    /** Synchronized W3C pointer sources starting at offset 0. */
    actions: W3cPointerSource[];
}

export interface CompileW3cOptions {
    /** Automatically lift any pointers still active at the end of the trace. @default true */
    autoRelease?: boolean;
    /** Clamp element-local coordinates inside the element bounds with 1px padding. @default true */
    clampToElement?: boolean;
    /** Minimum duration (ms) for active-finger pointerMove ticks so XCUITest interpolates smoothly. @default 10 */
    minMoveDurationMs?: number;
    /** Minimum pause (ms) between pointerDown and immediate pointerUp so iOS registers taps cleanly. @default 25 */
    minTapHoldMs?: number;
    /**
     * When a wait longer than this threshold (ms) precedes a `move`, emit a stationary hold-in-place
     * `pointerMove` first so XCUITest's `XCPointerEventPath` pins the finger during the hold instead
     * of linearly interpolating across the entire hold duration (e.g. `press` followed by drag-away).
     * Set to `0` to disable. @default 50
     */
    holdBeforeMoveThresholdMs?: number;
    /**
     * Coalesce small startup staggers (`<= ms`) between initial multi-touch `down` events (before any
     * move/up) into a single simultaneous `offset = 0` touch-down tick to avoid iOS XCTest non-zero
     * offset glitches on multi-finger paths. @default 0
     */
    coalesceMultiTouchDownMs?: number;
    /**
     * Coalesce sub-frame liftoff staggers (`<= ms`) between consecutive multi-touch `up` events into
     * a single simultaneous touch-up tick so XCUITest does not swap remaining touch identities mid-frame.
     * @default 0
     */
    coalesceMultiTouchUpMs?: number;
}

/**
 * Compute the affine transform mapping CSS viewport coordinates to native iOS screen points
 * from two calibrated real taps.
 */
export function computeViewportTransform(
    tap1Screen: { x: number; y: number },
    tap1Client: { x: number; y: number },
    tap2Screen: { x: number; y: number },
    tap2Client: { x: number; y: number },
): ViewportTransform {
    const clientDx = tap2Client.x - tap1Client.x;
    const clientDy = tap2Client.y - tap1Client.y;
    if (Math.abs(clientDx) < 20 || Math.abs(clientDy) < 20) {
        throw new Error(
            `Calibration taps too close in CSS viewport space: (${tap1Client.x}, ${tap1Client.y}) -> (${tap2Client.x}, ${tap2Client.y})`,
        );
    }
    const scaleX = (tap2Screen.x - tap1Screen.x) / clientDx;
    const scaleY = (tap2Screen.y - tap1Screen.y) / clientDy;
    const originX = tap1Screen.x - tap1Client.x * scaleX;
    const originY = tap1Screen.y - tap1Client.y * scaleY;
    return { originX, originY, scaleX, scaleY };
}

/**
 * Compile a Hammer `TraceAction[]` into synchronized W3C WebDriver multi-touch pointer sources
 * compatible with Appium XCUITest (`WebDriverAgent`) and remote real-device WebDriver clouds.
 *
 * Non-touch actions (`mouse`, `pen`, `blur`, `time_jump`) are skipped because iOS touch automation
 * operates exclusively on `pointerType: 'touch'` sources.
 */
export function compileToW3cTouchActions(
    trace: readonly TraceAction[],
    rect: ElementRect,
    transform: ViewportTransform,
    opts?: CompileW3cOptions,
): W3cPointerSource[] {
    const autoRelease = opts?.autoRelease ?? true;
    const clampToElement = opts?.clampToElement ?? true;
    const minMoveDurationMs = opts?.minMoveDurationMs ?? 10;
    const minTapHoldMs = opts?.minTapHoldMs ?? 25;
    const holdBeforeMoveThresholdMs = opts?.holdBeforeMoveThresholdMs ?? 50;
    const coalesceMultiTouchDownMs = opts?.coalesceMultiTouchDownMs ?? 0;
    const coalesceMultiTouchUpMs = opts?.coalesceMultiTouchUpMs ?? 0;

    const toScreen = (x: number, y: number): { x: number; y: number } => {
        const clampedX = clampToElement ? Math.max(1, Math.min(Math.max(1, rect.width - 1), x)) : x;
        const clampedY = clampToElement ? Math.max(1, Math.min(Math.max(1, rect.height - 1), y)) : y;
        const viewportX = rect.left + clampedX;
        const viewportY = rect.top + clampedY;
        return {
            x: Math.round(transform.originX + viewportX * transform.scaleX),
            y: Math.round(transform.originY + viewportY * transform.scaleY),
        };
    };

    // Collect every distinct touch pointer ID appearing in the trace (preserving encounter order).
    const fingerIds: number[] = [];
    const seenTouchIds = new Set<number>();
    const activeScan = new Set<number>();
    for (const action of trace) {
        if (action.kind === 'down') {
            if (action.pointerType === 'touch') {
                activeScan.add(action.id);
                if (!seenTouchIds.has(action.id)) {
                    seenTouchIds.add(action.id);
                    fingerIds.push(action.id);
                }
            }
        } else if (action.kind === 'up') {
            activeScan.delete(action.id);
        } else if (action.kind === 'cancel') {
            if (action.id === undefined) {
                activeScan.clear();
            } else {
                activeScan.delete(action.id);
            }
        }
    }

    if (fingerIds.length === 0) {
        return [];
    }

    const streams = new Map<number, W3cPointerAction[]>();
    for (const id of fingerIds) {
        streams.set(id, []);
    }

    const active = new Map<number, { x: number; y: number; justPressed: boolean }>();

    const pushTick = (entries: ReadonlyMap<number, W3cPointerAction>): void => {
        if (entries.size === 0) {
            return;
        }
        for (const id of fingerIds) {
            streams.get(id)!.push(entries.get(id) ?? { type: 'pause', duration: 0 });
        }
    };

    const pushPauseTick = (ms: number): void => {
        const duration = Math.max(0, Math.round(ms));
        if (duration <= 0) {
            return;
        }
        for (const id of fingerIds) {
            streams.get(id)!.push({ type: 'pause', duration });
        }
        for (const state of active.values()) {
            state.justPressed = false;
        }
    };

    let pendingWaitMs = 0;

    let i = 0;
    while (i < trace.length) {
        const action = trace[i];

        if (action.kind === 'wait') {
            pendingWaitMs += Math.max(0, action.ms);
            i++;
            continue;
        }

        if (action.kind === 'blur' || action.kind === 'time_jump') {
            i++;
            continue;
        }

        if (action.kind === 'down') {
            if (action.pointerType !== 'touch') {
                i++;
                continue;
            }
            // Batch consecutive touch `down` actions (plus optional tiny initial startup staggers) into one tick
            const isInitialDown = active.size === 0;
            const batchDowns: Array<{ id: number; x: number; y: number }> = [];
            const batchIds = new Set<number>();
            while (i < trace.length) {
                const cur = trace[i];
                if (cur.kind === 'down' && cur.pointerType === 'touch' && !batchIds.has(cur.id)) {
                    if (!active.has(cur.id)) {
                        batchDowns.push({ id: cur.id, ...toScreen(cur.x, cur.y) });
                        batchIds.add(cur.id);
                    }
                    i++;
                    continue;
                }
                if (
                    isInitialDown &&
                    coalesceMultiTouchDownMs > 0 &&
                    cur.kind === 'wait' &&
                    cur.ms <= coalesceMultiTouchDownMs
                ) {
                    const next = trace[i + 1];
                    if (next && next.kind === 'down' && next.pointerType === 'touch' && !batchIds.has(next.id)) {
                        i++;
                        continue;
                    }
                }
                break;
            }

            if (batchDowns.length > 0) {
                if (pendingWaitMs > 0) {
                    pushPauseTick(pendingWaitMs);
                    pendingWaitMs = 0;
                }
                const moveEntries = new Map<number, W3cPointerAction>();
                const downEntries = new Map<number, W3cPointerAction>();
                for (const pt of batchDowns) {
                    moveEntries.set(pt.id, {
                        type: 'pointerMove',
                        duration: 0,
                        x: pt.x,
                        y: pt.y,
                        origin: 'viewport',
                    });
                    downEntries.set(pt.id, { type: 'pointerDown', button: 0 });
                    active.set(pt.id, { x: pt.x, y: pt.y, justPressed: true });
                }
                pushTick(moveEntries);
                pushTick(downEntries);
            }
            continue;
        }

        if (action.kind === 'move') {
            if (!active.has(action.id)) {
                i++;
                continue;
            }
            // Batch consecutive `move` actions for distinct active fingers into one simultaneous tick
            const batchMoves = new Map<number, { x: number; y: number }>();
            while (i < trace.length) {
                const cur = trace[i];
                if (cur.kind !== 'move') {
                    break;
                }
                if (!active.has(cur.id)) {
                    i++;
                    continue;
                }
                if (batchMoves.has(cur.id)) {
                    break;
                }
                batchMoves.set(cur.id, toScreen(cur.x, cur.y));
                i++;
            }

            if (batchMoves.size > 0) {
                // If a long hold preceded this move, pin active fingers in place for the full hold first
                // so XCPointerEventPath does not linearly interpolate across the hold interval.
                let duration: number;
                if (holdBeforeMoveThresholdMs > 0 && pendingWaitMs > holdBeforeMoveThresholdMs) {
                    const holdMs = Math.round(pendingWaitMs);
                    pendingWaitMs = 0;
                    const holdEntries = new Map<number, W3cPointerAction>();
                    for (const id of fingerIds) {
                        const st = active.get(id);
                        if (st) {
                            holdEntries.set(id, {
                                type: 'pointerMove',
                                duration: holdMs,
                                x: st.x,
                                y: st.y,
                                origin: 'viewport',
                            });
                            st.justPressed = false;
                        } else {
                            holdEntries.set(id, { type: 'pause', duration: holdMs });
                        }
                    }
                    pushTick(holdEntries);
                    duration = Math.max(minMoveDurationMs, 20);
                } else {
                    duration = Math.max(minMoveDurationMs, Math.round(pendingWaitMs));
                    pendingWaitMs = 0;
                }

                const moveEntries = new Map<number, W3cPointerAction>();
                for (const id of fingerIds) {
                    const target = batchMoves.get(id);
                    if (target) {
                        moveEntries.set(id, {
                            type: 'pointerMove',
                            duration,
                            x: target.x,
                            y: target.y,
                            origin: 'viewport',
                        });
                        const st = active.get(id)!;
                        st.x = target.x;
                        st.y = target.y;
                        st.justPressed = false;
                    } else {
                        moveEntries.set(id, { type: 'pause', duration });
                        const st = active.get(id);
                        if (st) {
                            st.justPressed = false;
                        }
                    }
                }
                pushTick(moveEntries);
            }
            continue;
        }

        if (action.kind === 'up') {
            if (!active.has(action.id)) {
                i++;
                continue;
            }
            // Batch consecutive `up` actions (plus optional sub-frame multi-touch liftoff staggers) into one tick
            const batchUps: number[] = [];
            const seenUps = new Set<number>();
            while (i < trace.length) {
                const cur = trace[i];
                if (cur.kind === 'up') {
                    if (!active.has(cur.id)) {
                        i++;
                        continue;
                    }
                    if (seenUps.has(cur.id)) {
                        break;
                    }
                    seenUps.add(cur.id);
                    batchUps.push(cur.id);
                    i++;
                    continue;
                }
                if (
                    coalesceMultiTouchUpMs > 0 &&
                    cur.kind === 'wait' &&
                    cur.ms <= coalesceMultiTouchUpMs
                ) {
                    const next = trace[i + 1];
                    if (next && next.kind === 'up' && active.has(next.id) && !seenUps.has(next.id)) {
                        i++;
                        continue;
                    }
                }
                break;
            }

            if (batchUps.length > 0) {
                const needsMinHold = batchUps.some((id) => active.get(id)?.justPressed);
                const pauseMs = needsMinHold ? Math.max(minTapHoldMs, pendingWaitMs) : pendingWaitMs;
                if (pauseMs > 0) {
                    pushPauseTick(pauseMs);
                }
                pendingWaitMs = 0;

                const upEntries = new Map<number, W3cPointerAction>();
                for (const id of batchUps) {
                    upEntries.set(id, { type: 'pointerUp', button: 0 });
                    active.delete(id);
                }
                pushTick(upEntries);
            }
            continue;
        }

        if (action.kind === 'cancel') {
            const toLift = action.id === undefined
                ? [...active.keys()]
                : (active.has(action.id) ? [action.id] : []);
            if (toLift.length > 0) {
                if (pendingWaitMs > 0) {
                    pushPauseTick(pendingWaitMs);
                    pendingWaitMs = 0;
                }
                const upEntries = new Map<number, W3cPointerAction>();
                for (const id of toLift) {
                    upEntries.set(id, { type: 'pointerUp', button: 0 });
                    active.delete(id);
                }
                pushTick(upEntries);
            }
            i++;
            continue;
        }

        i++;
    }

    if (pendingWaitMs > 0) {
        pushPauseTick(pendingWaitMs);
        pendingWaitMs = 0;
    }

    if (autoRelease && active.size > 0) {
        const needsMinHold = [...active.values()].some((st) => st.justPressed);
        if (needsMinHold) {
            pushPauseTick(minTapHoldMs);
        }
        const upEntries = new Map<number, W3cPointerAction>();
        for (const id of active.keys()) {
            upEntries.set(id, { type: 'pointerUp', button: 0 });
        }
        active.clear();
        pushTick(upEntries);
    }

    return fingerIds.map((id) => ({
        type: 'pointer',
        id: `finger_${id}`,
        parameters: { pointerType: 'touch' },
        actions: streams.get(id)!,
    }));
}

/**
 * Split a `TraceAction[]` into sequential W3C touch segments whenever all touches have lifted
 * (`active === 0`) before a new touch begins (e.g. `doubletap`, `QuickScale`, multi-tap).
 *
 * Each segment starts cleanly at `offset = 0`, avoiding iOS XCTest `XCSynthesizedEventRecord`
 * drops on secondary pointer paths that begin after earlier paths have already lifted, and
 * letting Safari commit dynamic `touch-action` updates (such as QuickScale's `manipulation -> pan-x`
 * transition) between priming tap and follow-up drag.
 */
export function compileToW3cTouchSegments(
    trace: readonly TraceAction[],
    rect: ElementRect,
    transform: ViewportTransform,
    opts?: CompileW3cOptions,
): W3cTouchSegment[] {
    const segments: W3cTouchSegment[] = [];
    let currentSlice: TraceAction[] = [];
    let hasTouchInCurrent = false;
    let interSegmentWaitMs = 0;
    const activeIds = new Set<number>();

    const flushSegment = (delayBeforeMs: number): void => {
        if (!hasTouchInCurrent) {
            return;
        }
        const actions = compileToW3cTouchActions(currentSlice, rect, transform, opts);
        if (actions.length > 0) {
            segments.push({ delayBeforeMs, actions });
        }
        currentSlice = [];
        hasTouchInCurrent = false;
    };

    let currentDelayBeforeMs = 0;
    for (const action of trace) {
        if (action.kind === 'wait') {
            if (activeIds.size === 0) {
                interSegmentWaitMs += Math.max(0, action.ms);
            } else {
                currentSlice.push(action);
            }
            continue;
        }

        if (action.kind === 'down') {
            if (action.pointerType !== 'touch') {
                continue;
            }
            if (activeIds.size === 0) {
                if (hasTouchInCurrent) {
                    flushSegment(currentDelayBeforeMs);
                    currentDelayBeforeMs = interSegmentWaitMs;
                    interSegmentWaitMs = 0;
                } else {
                    currentDelayBeforeMs += interSegmentWaitMs;
                    interSegmentWaitMs = 0;
                }
            }
            activeIds.add(action.id);
            hasTouchInCurrent = true;
            currentSlice.push(action);
            continue;
        }

        if (action.kind === 'move') {
            if (activeIds.has(action.id)) {
                currentSlice.push(action);
            }
            continue;
        }

        if (action.kind === 'up') {
            if (activeIds.has(action.id)) {
                activeIds.delete(action.id);
                currentSlice.push(action);
            }
            continue;
        }

        if (action.kind === 'cancel') {
            if (action.id === undefined) {
                if (activeIds.size > 0) {
                    activeIds.clear();
                    currentSlice.push(action);
                }
            } else if (activeIds.has(action.id)) {
                activeIds.delete(action.id);
                currentSlice.push(action);
            }
            continue;
        }
    }

    flushSegment(currentDelayBeforeMs);
    return segments;
}

/**
 * Convenience builders producing `TraceAction[]` sequences for deterministic real-device E2E gestures.
 */
export function buildTapTrace(x: number, y: number, holdMs = 30, id = 1): TraceAction[] {
    return [
        { kind: 'down', id, x, y, pointerType: 'touch' },
        { kind: 'wait', ms: holdMs },
        { kind: 'up', id, pointerType: 'touch' },
    ];
}

export function buildDoubleTapTrace(x: number, y: number, gapMs = 80): TraceAction[] {
    return [
        { kind: 'down', id: 1, x, y, pointerType: 'touch' },
        { kind: 'wait', ms: 30 },
        { kind: 'up', id: 1, pointerType: 'touch' },
        { kind: 'wait', ms: gapMs },
        { kind: 'down', id: 2, x: x + 2, y: y + 1, pointerType: 'touch' },
        { kind: 'wait', ms: 30 },
        { kind: 'up', id: 2, pointerType: 'touch' },
    ];
}

export function buildDragTrace(opts: {
    from: [number, number];
    to: [number, number];
    steps?: number;
    stepMs?: number;
    holdBeforeEndMs?: number;
    id?: number;
}): TraceAction[] {
    const id = opts.id ?? 1;
    const steps = opts.steps ?? 8;
    const stepMs = opts.stepMs ?? 20;
    const [x0, y0] = opts.from;
    const [x1, y1] = opts.to;

    const actions: TraceAction[] = [{ kind: 'down', id, x: x0, y: y0, pointerType: 'touch' }];
    for (let i = 1; i <= steps; i++) {
        actions.push({ kind: 'wait', ms: stepMs });
        actions.push({
            kind: 'move',
            id,
            x: Math.round(x0 + ((x1 - x0) * i) / steps),
            y: Math.round(y0 + ((y1 - y0) * i) / steps),
            pointerType: 'touch',
        });
    }
    if (opts.holdBeforeEndMs && opts.holdBeforeEndMs > 0) {
        actions.push({ kind: 'wait', ms: opts.holdBeforeEndMs });
    }
    actions.push({ kind: 'up', id, pointerType: 'touch' });
    return actions;
}

export function buildPinchTrace(opts: {
    center: [number, number];
    fromRadius: number;
    toRadius: number;
    steps?: number;
    stepMs?: number;
}): TraceAction[] {
    const [cx, cy] = opts.center;
    const steps = opts.steps ?? 8;
    const stepMs = opts.stepMs ?? 20;

    const actions: TraceAction[] = [
        { kind: 'down', id: 1, x: Math.round(cx - opts.fromRadius), y: cy, pointerType: 'touch' },
        { kind: 'down', id: 2, x: Math.round(cx + opts.fromRadius), y: cy, pointerType: 'touch' },
    ];
    for (let i = 1; i <= steps; i++) {
        const r = opts.fromRadius + ((opts.toRadius - opts.fromRadius) * i) / steps;
        actions.push({ kind: 'wait', ms: stepMs });
        actions.push({ kind: 'move', id: 1, x: Math.round(cx - r), y: cy, pointerType: 'touch' });
        actions.push({ kind: 'move', id: 2, x: Math.round(cx + r), y: cy, pointerType: 'touch' });
    }
    actions.push({ kind: 'wait', ms: 20 });
    actions.push({ kind: 'up', id: 1, pointerType: 'touch' });
    actions.push({ kind: 'up', id: 2, pointerType: 'touch' });
    return actions;
}

export function buildRotateTrace(opts: {
    center: [number, number];
    radius: number;
    degrees: number;
    steps?: number;
    stepMs?: number;
}): TraceAction[] {
    const [cx, cy] = opts.center;
    const steps = opts.steps ?? 8;
    const stepMs = opts.stepMs ?? 20;
    const pt = (deg: number) => {
        const rad = (deg * Math.PI) / 180;
        return {
            x: Math.round(cx + opts.radius * Math.cos(rad)),
            y: Math.round(cy + opts.radius * Math.sin(rad)),
        };
    };

    const p0a = pt(0);
    const p0b = pt(180);
    const actions: TraceAction[] = [
        { kind: 'down', id: 1, x: p0a.x, y: p0a.y, pointerType: 'touch' },
        { kind: 'down', id: 2, x: p0b.x, y: p0b.y, pointerType: 'touch' },
    ];
    for (let i = 1; i <= steps; i++) {
        const deg = (opts.degrees * i) / steps;
        const pa = pt(deg);
        const pb = pt(180 + deg);
        actions.push({ kind: 'wait', ms: stepMs });
        actions.push({ kind: 'move', id: 1, x: pa.x, y: pa.y, pointerType: 'touch' });
        actions.push({ kind: 'move', id: 2, x: pb.x, y: pb.y, pointerType: 'touch' });
    }
    actions.push({ kind: 'wait', ms: 20 });
    actions.push({ kind: 'up', id: 1, pointerType: 'touch' });
    actions.push({ kind: 'up', id: 2, pointerType: 'touch' });
    return actions;
}

export function buildQuickScaleTrace(opts: {
    at: [number, number];
    deltaY: number;
    gapMs?: number;
    steps?: number;
    stepMs?: number;
}): TraceAction[] {
    const [x, y] = opts.at;
    const steps = opts.steps ?? 8;
    const stepMs = opts.stepMs ?? 20;
    const x2 = x + 2;
    const y2 = y + 1;

    const actions: TraceAction[] = [
        { kind: 'down', id: 1, x, y, pointerType: 'touch' },
        { kind: 'wait', ms: 25 },
        { kind: 'up', id: 1, pointerType: 'touch' },
        { kind: 'wait', ms: opts.gapMs ?? 80 },
        { kind: 'down', id: 2, x: x2, y: y2, pointerType: 'touch' },
    ];
    for (let i = 1; i <= steps; i++) {
        actions.push({ kind: 'wait', ms: stepMs });
        actions.push({
            kind: 'move',
            id: 2,
            x: x2,
            y: Math.round(y2 + (opts.deltaY * i) / steps),
            pointerType: 'touch',
        });
    }
    actions.push({ kind: 'wait', ms: 20 });
    actions.push({ kind: 'up', id: 2, pointerType: 'touch' });
    return actions;
}

export function buildMultiFingerTapTrace(
    points: ReadonlyArray<[number, number]>,
    holdMs = 40,
): TraceAction[] {
    const actions: TraceAction[] = [];
    for (let i = 0; i < points.length; i++) {
        actions.push({ kind: 'down', id: i + 1, x: points[i][0], y: points[i][1], pointerType: 'touch' });
    }
    actions.push({ kind: 'wait', ms: holdMs });
    for (let i = 0; i < points.length; i++) {
        actions.push({ kind: 'up', id: i + 1, pointerType: 'touch' });
    }
    return actions;
}
