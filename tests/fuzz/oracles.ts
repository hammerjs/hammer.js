import { expect } from 'vitest';
import { matchesDirection, resolveDirection } from '../../src/geometry.ts';
import type { Manager } from '../../src/manager.ts';
import type { Recognizer, RecognizerState } from '../../src/recognizer.ts';
import type { RecognizerEvent } from '../../src/recognizer_event.ts';
import { Pan } from '../../src/recognizers/pan.ts';
import { Pinch } from '../../src/recognizers/pinch.ts';
import { Press } from '../../src/recognizers/press.ts';
import { QuickScale } from '../../src/recognizers/quick_scale.ts';
import { Rotate } from '../../src/recognizers/rotate.ts';
import { Swipe } from '../../src/recognizers/swipe.ts';
import { Tap } from '../../src/recognizers/tap.ts';
import { computeTouchAction } from '../../src/touch_action.ts';
import { isEnabled } from '../../src/utils.ts';
import { sleep } from '../helpers/realPointer.ts';
import { runCdpTrace, runSyntheticTrace } from './trace.ts';
import type { TraceAction } from './trace.ts';

export type AnyFuzzEvent = RecognizerEvent & {
    readonly tapCount?: number;
    readonly scale?: number;
    readonly rotation?: number;
};

export interface EventSnapshot {
    type: string;
    phase: string;
    direction: string;
    timeStamp: number;
    deltaTime: number;
    deltaX: number;
    deltaY: number;
    distance: number;
    angle: number;
    velocityX: number;
    velocityY: number;
    speed: number;
    centerX: number;
    centerY: number;
    pointerCount: number;
    isTrusted: boolean;
    tapCount?: number;
    scale?: number;
    rotation?: number;
}

export interface RecordedEmission {
    event: AnyFuzzEvent;
    snapshot: EventSnapshot;
    recognizer: Recognizer;
    stateAtEmit: RecognizerState;
}

const VALID_PHASES = new Set(['start', 'move', 'end', 'cancel']);
const VALID_DIRECTIONS = new Set(['none', 'left', 'right', 'up', 'down']);

function isContinuousRecognizer(rec: Recognizer): boolean {
    return rec instanceof Pan || rec instanceof Pinch || rec instanceof Rotate || rec instanceof QuickScale;
}

function snapshotEvent(ev: AnyFuzzEvent): EventSnapshot {
    return {
        type: ev.type,
        phase: ev.phase,
        direction: ev.direction,
        timeStamp: ev.timeStamp,
        deltaTime: ev.deltaTime,
        deltaX: ev.deltaX,
        deltaY: ev.deltaY,
        distance: ev.distance,
        angle: ev.angle,
        velocityX: ev.velocityX,
        velocityY: ev.velocityY,
        speed: ev.speed,
        centerX: ev.center.x,
        centerY: ev.center.y,
        pointerCount: ev.pointers.length,
        isTrusted: Boolean(ev.srcEvent?.isTrusted),
        tapCount: ev.tapCount,
        scale: ev.scale,
        rotation: ev.rotation,
    };
}

export interface OracleOptions {
    /** Require every emitted event to have `srcEvent.isTrusted === true` (for CDP runs). */
    requireTrusted?: boolean;
    /** Relax paired-emit check when external API mutations (`stop`/`remove`/`disable`/`destroy`) interrupt mid-emit. */
    allowMidEmitInterrupt?: boolean;
}

export interface FuzzOracle {
    readonly records: readonly RecordedEmission[];
    readonly violations: readonly string[];
    /** Notify the oracle that an external API reset (`stop()`, `set({enable:false})`, `remove()`, `destroy()`) ran. */
    notifyExternalReset(rec?: Recognizer): void;
    /** Reconcile oracle FSM stage after a test listener intentionally threw mid-emit (aborting the paired secondary emit). */
    notifyMidEmitAbort(rec: Recognizer): void;
    /** Bind listeners for any newly added/replaced recognizers and clear stale mappings. */
    syncRecognizers(): void;
    /** Clear recorded events (for reusing a manager between sub-steps). */
    clear(): void;
    /** Assert zero invariant violations, full event immutability, touch-action consistency, and optional quiescence. */
    assertAll(opts?: { checkQuiescence?: boolean }): void;
    /** Helper to filter recorded events by type. */
    ofType(type: string): RecordedEmission[];
}

/**
 * Attach Oracle Layer 1 (Universal FSM, Math, Payload Isolation, Pairwise Exclusivity including
 * same-frame discrete emits, Directed `requireFailure`, Full Immutability, TouchAction consistency,
 * and Quiescence) to a `Manager`.
 */
export function attachOracle(mc: Manager, opts?: OracleOptions): FuzzOracle {
    const records: RecordedEmission[] = [];
    const violations: string[] = [];
    const boundEvents = new Set<string>();
    const eventToRec = new Map<string, Recognizer>();

    const continuousStage = new WeakMap<Recognizer, 'idle' | 'after_start' | 'active' | 'after_move' | 'after_base_terminal'>();
    const pressActive = new WeakMap<Recognizer, boolean>();

    // Track non-cancelled emitters on the current `(srcEvent, timeStamp)` frame to detect same-frame discrete exclusivity violations
    let lastFrameSrc: Event | null = null;
    let lastFrameTs = -1;
    const sameFrameCommitted = new Set<Recognizer>();

    const fail = (msg: string): void => {
        if (violations.length < 25) {
            violations.push(msg);
        }
    };

    const getStage = (rec: Recognizer) => continuousStage.get(rec) ?? 'idle';

    const checkFinite = (name: string, val: number, eventType: string): void => {
        if (!Number.isFinite(val)) {
            fail(`Non-finite ${name}=${String(val)} on ${eventType}`);
        }
    };

    const validateEvent = (ev: AnyFuzzEvent, rec: Recognizer): void => {
        const snap = snapshotEvent(ev);
        const stateAtEmit = rec.state;
        records.push({ event: ev, snapshot: snap, recognizer: rec, stateAtEmit });

        // 1. Numeric & structural bounds (allocation-free checks)
        if (opts?.requireTrusted && !snap.isTrusted) {
            fail(`Expected trusted DOM event on ${ev.type}, got isTrusted=false`);
        }
        if (!VALID_PHASES.has(ev.phase)) {
            fail(`Invalid phase "${String(ev.phase)}" on ${ev.type}`);
        }
        if (!VALID_DIRECTIONS.has(ev.direction)) {
            fail(`Invalid direction "${String(ev.direction)}" on ${ev.type}`);
        }
        checkFinite('deltaX', ev.deltaX, ev.type);
        checkFinite('deltaY', ev.deltaY, ev.type);
        checkFinite('distance', ev.distance, ev.type);
        checkFinite('angle', ev.angle, ev.type);
        checkFinite('velocityX', ev.velocityX, ev.type);
        checkFinite('velocityY', ev.velocityY, ev.type);
        checkFinite('speed', ev.speed, ev.type);
        checkFinite('deltaTime', ev.deltaTime, ev.type);
        checkFinite('timeStamp', ev.timeStamp, ev.type);
        checkFinite('center.x', ev.center.x, ev.type);
        checkFinite('center.y', ev.center.y, ev.type);

        if (ev.distance < 0) {
            fail(`Negative distance=${ev.distance} on ${ev.type}`);
        }
        if (ev.speed < 0) {
            fail(`Negative speed=${ev.speed} on ${ev.type}`);
        }
        if (ev.deltaTime < 0) {
            fail(`Negative deltaTime=${ev.deltaTime} on ${ev.type}`);
        }
        if (ev.angle < -180.0001 || ev.angle > 180.0001) {
            fail(`Angle out of [-180, 180]: ${ev.angle} on ${ev.type}`);
        }
        const expectedDist = Math.hypot(ev.deltaX, ev.deltaY);
        if (Math.abs(ev.distance - expectedDist) > 1e-4) {
            fail(`distance (${ev.distance}) != hypot(${ev.deltaX}, ${ev.deltaY}) (${expectedDist}) on ${ev.type}`);
        }
        const expectedSpeed = Math.hypot(ev.velocityX, ev.velocityY);
        if (Math.abs(ev.speed - expectedSpeed) > 1e-4) {
            fail(`speed (${ev.speed}) != hypot(${ev.velocityX}, ${ev.velocityY}) (${expectedSpeed}) on ${ev.type}`);
        }

        // 2. Scoped payload isolation
        const isScaleRec = rec instanceof Pinch || rec instanceof QuickScale;
        const isRotateRec = rec instanceof Rotate;
        const isTapRec = rec instanceof Tap;
        if (isScaleRec) {
            if (typeof ev.scale !== 'number' || !Number.isFinite(ev.scale) || ev.scale < 0) {
                fail(`Invalid scale=${String(ev.scale)} on ${ev.type}`);
            } else if (rec instanceof QuickScale && ev.scale <= 0) {
                fail(`QuickScale scale must be > 0, got ${ev.scale} on ${ev.type}`);
            }
        } else if (ev.scale !== undefined) {
            fail(`Unexpected scale=${String(ev.scale)} leaked onto ${ev.type}`);
        }
        if (isRotateRec) {
            if (typeof ev.rotation !== 'number' || !Number.isFinite(ev.rotation)) {
                fail(`Invalid rotation=${String(ev.rotation)} on ${ev.type}`);
            }
        } else if (ev.rotation !== undefined) {
            fail(`Unexpected rotation=${String(ev.rotation)} leaked onto ${ev.type}`);
        }
        if (isTapRec) {
            if (typeof ev.tapCount !== 'number' || !Number.isInteger(ev.tapCount) || ev.tapCount < 1) {
                fail(`Invalid tapCount=${String(ev.tapCount)} on ${ev.type}`);
            }
        } else if (ev.tapCount !== undefined) {
            fail(`Unexpected tapCount=${String(ev.tapCount)} leaked onto ${ev.type}`);
        }

        // 3. Phase <-> suffix & FSM lifecycle grammar
        const base = rec.options.event ?? '';
        if (isContinuousRecognizer(rec) && base) {
            const stage = getStage(rec);
            if (ev.type === `${base}start`) {
                if (ev.phase !== 'start') {
                    fail(`${ev.type} expected phase='start', got '${ev.phase}'`);
                }
                if (stage !== 'idle') {
                    fail(`Continuous FSM violation: ${ev.type} while stage='${stage}'`);
                }
                continuousStage.set(rec, 'after_start');
            } else if (ev.type === `${base}move`) {
                if (ev.phase !== 'move') {
                    fail(`${ev.type} expected phase='move', got '${ev.phase}'`);
                }
                if (stage !== 'active') {
                    fail(`Continuous FSM violation: ${ev.type} while stage='${stage}'`);
                }
                continuousStage.set(rec, 'after_move');
            } else if (ev.type === base) {
                if (stage === 'after_start') {
                    if (ev.phase !== 'start') {
                        fail(`${ev.type} (after start) expected phase='start', got '${ev.phase}'`);
                    }
                    continuousStage.set(rec, 'active');
                } else if (stage === 'after_move') {
                    if (ev.phase !== 'move') {
                        fail(`${ev.type} (after move) expected phase='move', got '${ev.phase}'`);
                    }
                    continuousStage.set(rec, 'active');
                } else if (stage === 'active') {
                    if (ev.phase !== 'end' && ev.phase !== 'cancel') {
                        fail(`${ev.type} (terminal) expected phase 'end'|'cancel', got '${ev.phase}'`);
                    }
                    continuousStage.set(rec, 'after_base_terminal');
                } else {
                    fail(`Continuous FSM violation: base '${ev.type}' while stage='${stage}'`);
                }
            } else if (ev.type === `${base}end`) {
                if (ev.phase !== 'end') {
                    fail(`${ev.type} expected phase='end', got '${ev.phase}'`);
                }
                if (stage !== 'after_base_terminal') {
                    fail(`Continuous FSM violation: ${ev.type} while stage='${stage}'`);
                }
                continuousStage.set(rec, 'idle');
            } else if (ev.type === `${base}cancel`) {
                if (ev.phase !== 'cancel') {
                    fail(`${ev.type} expected phase='cancel', got '${ev.phase}'`);
                }
                if (stage !== 'after_base_terminal') {
                    fail(`Continuous FSM violation: ${ev.type} while stage='${stage}'`);
                }
                continuousStage.set(rec, 'idle');
            }
        } else if (rec instanceof Press && base) {
            const active = pressActive.get(rec) ?? false;
            if (ev.type === base) {
                if (ev.phase !== 'start') {
                    fail(`${ev.type} expected phase='start', got '${ev.phase}'`);
                }
                if (active) {
                    fail(`Press FSM violation: duplicate '${ev.type}' while already active`);
                }
                pressActive.set(rec, true);
            } else if (ev.type === `${base}up`) {
                if (ev.phase !== 'end') {
                    fail(`${ev.type} expected phase='end', got '${ev.phase}'`);
                }
                if (!active) {
                    fail(`Press FSM violation: '${ev.type}' without preceding '${base}'`);
                }
                pressActive.set(rec, false);
            } else if (ev.type === `${base}cancel`) {
                if (ev.phase !== 'cancel') {
                    fail(`${ev.type} expected phase='cancel', got '${ev.phase}'`);
                }
                if (!active) {
                    fail(`Press FSM violation: '${ev.type}' without preceding '${base}'`);
                }
                pressActive.set(rec, false);
            }
        } else if (rec instanceof Tap) {
            if (ev.phase !== 'end') {
                fail(`Tap '${ev.type}' expected phase='end', got '${ev.phase}'`);
            }
        } else if (rec instanceof Swipe) {
            if (ev.phase !== 'end') {
                fail(`Swipe '${ev.type}' expected phase='end', got '${ev.phase}'`);
            }
            if (ev.direction === 'none') {
                fail(`Swipe '${ev.type}' emitted direction='none'`);
            } else if (!matchesDirection(resolveDirection(rec.options.direction), ev.direction)) {
                fail(`Swipe '${ev.type}' emitted disallowed direction '${ev.direction}' for option '${String(rec.options.direction)}'`);
            }
        }

        // 4. Pairwise recognizeWith exclusivity (both active recognizers AND same-frame discrete commits)
        if (ev.srcEvent !== lastFrameSrc || ev.timeStamp !== lastFrameTs) {
            lastFrameSrc = ev.srcEvent;
            lastFrameTs = ev.timeStamp;
            sameFrameCommitted.clear();
        }
        const isCommitting = stateAtEmit === 'began' || stateAtEmit === 'changed' ||
            stateAtEmit === 'recognized' || stateAtEmit === 'ended';
        if (rec.manager === mc && isCommitting) {
            for (const other of mc.recognizers) {
                if (other === rec) {
                    continue;
                }
                const otherBlocking = other.isActive() || sameFrameCommitted.has(other);
                if (otherBlocking && (!rec.canRecognizeWith(other) || !other.canRecognizeWith(rec))) {
                    fail(
                        `Exclusivity violation: '${rec.options.event}' (${stateAtEmit}) emitted while non-simultaneous '${other.options.event}' (${other.state}) is active/committed`,
                    );
                }
            }
            sameFrameCommitted.add(rec);
        }

        // 5. Directed requireFailure check at emit time
        if (rec.manager === mc) {
            for (const req of rec.requireFail) {
                if (req.state !== 'failed' && req.state !== 'possible') {
                    fail(
                        `requireFailure violation: '${rec.options.event}' emitted (${ev.type}) while required '${req.options.event}' was in state '${req.state}'`,
                    );
                }
            }
        }
    };

    const syncRecognizers = (): void => {
        eventToRec.clear();
        for (const rec of mc.recognizers) {
            const base = rec.options.event;
            if (!base) {
                continue;
            }
            const names = isContinuousRecognizer(rec)
                ? [base, `${base}start`, `${base}move`, `${base}end`, `${base}cancel`]
                : (rec instanceof Press ? [base, `${base}up`, `${base}cancel`] : [base]);

            for (const name of names) {
                eventToRec.set(name, rec);
                if (!boundEvents.has(name)) {
                    boundEvents.add(name);
                    mc.on(name, (ev) => {
                        const ownerRec = eventToRec.get(name);
                        if (ownerRec && ownerRec.manager === mc) {
                            validateEvent(ev as AnyFuzzEvent, ownerRec);
                        }
                    });
                }
            }
        }
    };

    syncRecognizers();

    return {
        records,
        violations,
        notifyExternalReset(rec?: Recognizer): void {
            if (rec) {
                continuousStage.set(rec, 'idle');
                pressActive.set(rec, false);
            } else {
                for (const r of mc.recognizers) {
                    continuousStage.set(r, 'idle');
                    pressActive.set(r, false);
                }
            }
        },
        notifyMidEmitAbort(rec: Recognizer): void {
            const stage = getStage(rec);
            if (stage === 'after_start' || stage === 'after_move') {
                continuousStage.set(rec, 'active');
            } else if (stage === 'after_base_terminal') {
                continuousStage.set(rec, 'idle');
            }
        },
        syncRecognizers,
        clear(): void {
            records.length = 0;
            violations.length = 0;
            sameFrameCommitted.clear();
        },
        ofType(type: string): RecordedEmission[] {
            return records.filter((r) => r.event.type === type);
        },
        assertAll(checkOpts?: { checkQuiescence?: boolean }): void {
            // Full 18-field event immutability check (allocation-free)
            for (const { event: e, snapshot: s } of records) {
                if (
                    !Object.is(e.type, s.type) ||
                    !Object.is(e.phase, s.phase) ||
                    !Object.is(e.direction, s.direction) ||
                    !Object.is(e.timeStamp, s.timeStamp) ||
                    !Object.is(e.deltaTime, s.deltaTime) ||
                    !Object.is(e.deltaX, s.deltaX) ||
                    !Object.is(e.deltaY, s.deltaY) ||
                    !Object.is(e.distance, s.distance) ||
                    !Object.is(e.angle, s.angle) ||
                    !Object.is(e.velocityX, s.velocityX) ||
                    !Object.is(e.velocityY, s.velocityY) ||
                    !Object.is(e.speed, s.speed) ||
                    !Object.is(e.center.x, s.centerX) ||
                    !Object.is(e.center.y, s.centerY) ||
                    !Object.is(e.pointers.length, s.pointerCount) ||
                    !Object.is(e.scale, s.scale) ||
                    !Object.is(e.rotation, s.rotation) ||
                    !Object.is(e.tapCount, s.tapCount)
                ) {
                    fail(`Event mutation detected on '${s.type}': fields changed after emit`);
                }
            }

            if (checkOpts?.checkQuiescence) {
                for (const rec of mc.recognizers) {
                    if (rec.isActive() || rec.state === 'pending') {
                        fail(`Recognizer '${rec.options.event}' stuck in state '${rec.state}' after quiescence`);
                    }
                    if (!opts?.allowMidEmitInterrupt) {
                        if (isContinuousRecognizer(rec) && getStage(rec) !== 'idle') {
                            fail(`Continuous recognizer '${rec.options.event}' ended trace in non-idle FSM stage '${getStage(rec)}'`);
                        }
                        if (rec instanceof Press && pressActive.get(rec)) {
                            fail(`Press recognizer '${rec.options.event}' never emitted pressup or presscancel`);
                        }
                    }
                    if (rec instanceof QuickScale) {
                        const ta = rec.getTouchAction();
                        if (ta.includes('pan-x')) {
                            fail(`QuickScale stuck blocking vertical scroll (touchAction=${ta.join(',')}) after quiescence`);
                        }
                    }
                }
                if (mc.element && mc.options.touchAction === 'compute' && isEnabled(mc.options.enable, mc)) {
                    const expectedTa = computeTouchAction(mc.recognizers);
                    if (mc.touchAction !== expectedTa) {
                        fail(`Manager.touchAction '${mc.touchAction}' diverged from computeTouchAction() '${expectedTa}'`);
                    }
                }
            }

            expect(violations).toEqual([]);
        },
    };
}

/**
 * Wait until all recognizers on `mc` exit `'pending'` / active states and `QuickScale` releases
 * vertical scroll blocking — avoids burning fixed 240–340ms sleeps on every CDP iteration.
 */
export async function waitUntilQuiescent(mc: Manager, maxMs = 260): Promise<void> {
    const isBusy = () =>
        mc.recognizers.some(
            (r) => r.isActive() || r.state === 'pending' || (r instanceof QuickScale && r.getTouchAction().includes('pan-x')),
        );
    const deadline = performance.now() + maxMs;
    while (isBusy() && performance.now() < deadline) {
        await sleep(15);
    }
}

const SENTINEL_TAP_TRACE: TraceAction[] = [
    { kind: 'down', id: 91, x: 100, y: 100, pointerType: 'touch' },
    { kind: 'wait', ms: 18 },
    { kind: 'up', id: 91, x: 100, y: 100, pointerType: 'touch' },
];

const SENTINEL_PAN_TRACE: TraceAction[] = [
    { kind: 'down', id: 92, x: 40, y: 120, pointerType: 'touch' },
    { kind: 'wait', ms: 16 },
    { kind: 'move', id: 92, x: 95, y: 120, pointerType: 'touch' },
    { kind: 'wait', ms: 16 },
    { kind: 'move', id: 92, x: 155, y: 120, pointerType: 'touch' },
    { kind: 'wait', ms: 50 },
    { kind: 'up', id: 92, x: 155, y: 120, pointerType: 'touch' },
];

/**
 * Synchronous Tier 1 sentinel probe proving `mc` did not deadlock or leak pointers/timers.
 */
export function verifySyntheticSentinelRecovery(el: Element, mc: Manager): void {
    const pan = mc.get('pan');
    const tap = mc.get('tap');
    const seen: string[] = [];
    const onTap = () => seen.push('tap');
    const onPanStart = () => seen.push('panstart');
    const onPanEnd = () => seen.push('panend');

    mc.on('tap', onTap);
    mc.on('panstart', onPanStart);
    mc.on('panend', onPanEnd);
    try {
        if (tap && tap.options.enable === true) {
            runSyntheticTrace(el, SENTINEL_TAP_TRACE, { autoFinish: true, settleMs: tap.options.interval + 50 });
            expect(seen).toContain('tap');
        }
        if (pan && pan.options.enable === true) {
            runSyntheticTrace(el, SENTINEL_PAN_TRACE, { autoFinish: true, settleMs: 40 });
            expect(seen).toContain('panstart');
            expect(seen).toContain('panend');
        }
    } finally {
        mc.off('tap', onTap);
        mc.off('panstart', onPanStart);
        mc.off('panend', onPanEnd);
    }
}

/**
 * Async Tier 2 CDP sentinel probe using dynamic `waitUntilQuiescent` instead of fixed 340ms sleeps.
 */
export async function verifyCdpSentinelRecovery(el: Element, mc: Manager): Promise<void> {
    const pan = mc.get('pan');
    const tap = mc.get('tap');
    const seen: string[] = [];
    const onTap = () => seen.push('tap');
    const onPanStart = () => seen.push('panstart');
    const onPanEnd = () => seen.push('panend');

    mc.on('tap', onTap);
    mc.on('panstart', onPanStart);
    mc.on('panend', onPanEnd);
    try {
        if (tap && tap.options.enable === true) {
            await runCdpTrace(el, SENTINEL_TAP_TRACE, { settleMs: 20 });
            await waitUntilQuiescent(mc, tap.options.interval + 80);
            expect(seen).toContain('tap');
        }
        if (pan && pan.options.enable === true) {
            await runCdpTrace(el, SENTINEL_PAN_TRACE, { settleMs: 20 });
            await waitUntilQuiescent(mc, 80);
            expect(seen).toContain('panstart');
            expect(seen).toContain('panend');
        }
    } finally {
        mc.off('tap', onTap);
        mc.off('panstart', onPanStart);
        mc.off('panend', onPanEnd);
    }
}
