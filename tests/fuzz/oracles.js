import { expect } from 'vitest';
import { sleep } from '../helpers/realPointer.js';
import { matchesDirection, resolveDirection } from './generators.js';
import { runCdpTrace, runSyntheticTrace } from './trace.js';

function isContinuousRecognizer(rec) {
    return rec instanceof Hammer.Pan ||
        rec instanceof Hammer.Pinch ||
        rec instanceof Hammer.Rotate ||
        rec instanceof Hammer.QuickScale;
}

function isActiveState(state) {
    return Boolean(state & ($H.STATE_BEGAN | $H.STATE_CHANGED));
}

function snapshotEvent(ev) {
    return {
        type: ev.type,
        eventType: ev.eventType,
        direction: ev.direction,
        offsetDirection: ev.offsetDirection,
        isFirst: ev.isFirst,
        isFinal: ev.isFinal,
        timeStamp: ev.timeStamp,
        deltaTime: ev.deltaTime,
        deltaX: ev.deltaX,
        deltaY: ev.deltaY,
        distance: ev.distance,
        angle: ev.angle,
        velocityX: ev.velocityX,
        velocityY: ev.velocityY,
        velocity: ev.velocity,
        centerX: ev.center.x,
        centerY: ev.center.y,
        pointerCount: ev.pointers.length,
        pointerType: ev.pointerType,
        isTrusted: Boolean(ev.srcEvent && ev.srcEvent.isTrusted),
        tapCount: ev.tapCount,
        scale: ev.scale,
        rotation: ev.rotation,
    };
}

const VALID_DIRECTIONS = new Set([
    1, // DIRECTION_NONE
    2, // DIRECTION_LEFT
    4, // DIRECTION_RIGHT
    8, // DIRECTION_UP
    16, // DIRECTION_DOWN
]);

/**
 * Attach Universal FSM, Math, Pairwise Exclusivity, Directed `requireFailure`,
 * TouchAction consistency, and Quiescence oracle to a Hammer.js 2.x `Manager`.
 */
export function attachOracle(mc, opts = {}) {
    const records = [];
    const violations = [];
    const boundEvents = new Set();
    const eventToRec = new Map();

    const continuousStage = new WeakMap();
    const pressActive = new WeakMap();

    let lastFrameSrc = null;
    let lastFrameTs = -1;
    const sameFrameCommitted = new Set();

    const fail = (msg) => {
        if (violations.length < 25) {
            violations.push(msg);
        }
    };

    const getStage = (rec) => continuousStage.get(rec) ?? 'idle';

    const checkFinite = (name, val, eventName) => {
        if (!Number.isFinite(val)) {
            fail(`Non-finite ${name}=${String(val)} on ${eventName}`);
        }
    };

    const validateEvent = (ev, rec) => {
        const snap = snapshotEvent(ev);
        const stateAtEmit = rec.state;
        records.push({ snapshot: snap, recognizer: rec, stateAtEmit });

        if (opts.requireTrusted && !snap.isTrusted) {
            fail(`Expected trusted DOM event on ${snap.type}, got isTrusted=false`);
        }
        if (!VALID_DIRECTIONS.has(snap.direction)) {
            fail(`Invalid direction ${String(snap.direction)} on ${snap.type}`);
        }
        checkFinite('deltaX', snap.deltaX, snap.type);
        checkFinite('deltaY', snap.deltaY, snap.type);
        checkFinite('distance', snap.distance, snap.type);
        checkFinite('angle', snap.angle, snap.type);
        checkFinite('velocityX', snap.velocityX, snap.type);
        checkFinite('velocityY', snap.velocityY, snap.type);
        checkFinite('velocity', snap.velocity, snap.type);
        checkFinite('deltaTime', snap.deltaTime, snap.type);
        checkFinite('timeStamp', snap.timeStamp, snap.type);
        checkFinite('center.x', snap.centerX, snap.type);
        checkFinite('center.y', snap.centerY, snap.type);
        checkFinite('scale', snap.scale, snap.type);
        checkFinite('rotation', snap.rotation, snap.type);

        if (snap.distance < 0) {
            fail(`Negative distance=${snap.distance} on ${snap.type}`);
        }
        if (snap.scale < 0) {
            fail(`Negative scale=${snap.scale} on ${snap.type}`);
        }
        if (snap.deltaTime < 0) {
            fail(`Negative deltaTime=${snap.deltaTime} on ${snap.type}`);
        }
        if (snap.angle < -180.0001 || snap.angle > 180.0001) {
            fail(`Angle out of [-180, 180]: ${snap.angle} on ${snap.type}`);
        }
        const expectedDist = Math.hypot(snap.deltaX, snap.deltaY);
        if (Math.abs(snap.distance - expectedDist) > 1e-3) {
            fail(`distance (${snap.distance}) != hypot(${snap.deltaX}, ${snap.deltaY}) (${expectedDist}) on ${snap.type}`);
        }

        if (rec instanceof Hammer.Tap) {
            if (typeof snap.tapCount !== 'number' || !Number.isInteger(snap.tapCount) || snap.tapCount < 1) {
                fail(`Invalid tapCount=${String(snap.tapCount)} on ${snap.type}`);
            }
        }

        const base = rec.options.event || '';
        if (isContinuousRecognizer(rec) && base) {
            const stage = getStage(rec);
            if (snap.type === `${base}start`) {
                if (stage !== 'idle') {
                    fail(`Continuous FSM violation: ${snap.type} while stage='${stage}'`);
                }
                continuousStage.set(rec, 'after_start');
            } else if (snap.type === `${base}move`) {
                if (stage !== 'active') {
                    fail(`Continuous FSM violation: ${snap.type} while stage='${stage}'`);
                }
                continuousStage.set(rec, 'after_move');
            } else if (snap.type === base) {
                if (stage === 'after_start' || stage === 'after_move') {
                    continuousStage.set(rec, 'active');
                } else if (stage === 'active') {
                    continuousStage.set(rec, 'after_base_terminal');
                } else {
                    fail(`Continuous FSM violation: base '${snap.type}' while stage='${stage}'`);
                }
            } else if (snap.type === `${base}end` || snap.type === `${base}cancel`) {
                if (stage !== 'after_base_terminal') {
                    fail(`Continuous FSM violation: ${snap.type} while stage='${stage}'`);
                }
                continuousStage.set(rec, 'idle');
            }
        } else if (rec instanceof Hammer.Press && base) {
            const activeSession = pressActive.get(rec) ?? null;
            if (snap.type === base) {
                if (activeSession === mc.session) {
                    fail(`Press FSM violation: duplicate '${snap.type}' within the same session`);
                }
                pressActive.set(rec, mc.session);
            } else if (snap.type === `${base}up`) {
                if (activeSession !== mc.session) {
                    fail(`Press FSM violation: '${snap.type}' without preceding '${base}' in the same session`);
                }
                pressActive.set(rec, null);
            }
        } else if (rec instanceof Hammer.Swipe) {
            if (snap.direction === Hammer.DIRECTION_NONE) {
                fail(`Swipe '${snap.type}' emitted DIRECTION_NONE`);
            } else if (!matchesDirection(resolveDirection(rec.options.direction), snap.direction)) {
                fail(`Swipe '${snap.type}' emitted disallowed direction ${snap.direction} for option ${rec.options.direction}`);
            }
        }

        // Pairwise recognizeWith exclusivity
        if (ev.srcEvent !== lastFrameSrc || snap.timeStamp !== lastFrameTs) {
            lastFrameSrc = ev.srcEvent;
            lastFrameTs = snap.timeStamp;
            sameFrameCommitted.clear();
        }
        const isCommitting = Boolean(
            stateAtEmit & ($H.STATE_BEGAN | $H.STATE_CHANGED | $H.STATE_RECOGNIZED | $H.STATE_ENDED),
        );
        if (rec.manager === mc && isCommitting) {
            for (const other of mc.recognizers) {
                if (other === rec) {
                    continue;
                }
                const otherBlocking = (isActiveState(other.state) && !other._timer) || sameFrameCommitted.has(other);
                if (otherBlocking && (!rec.canRecognizeWith(other) || !other.canRecognizeWith(rec))) {
                    fail(
                        `Exclusivity violation: '${rec.options.event}' (${stateAtEmit}) emitted while non-simultaneous '${other.options.event}' (${other.state}) is active/committed`,
                    );
                }
            }
            sameFrameCommitted.add(rec);
        }

        // Directed requireFailure check at emit time (skip STATE_CANCELLED: winning blocker cancels active dependent)
        if (rec.manager === mc && stateAtEmit !== $H.STATE_CANCELLED && Array.isArray(rec.requireFail)) {
            for (const req of rec.requireFail) {
                if (req.state !== $H.STATE_FAILED && req.state !== $H.STATE_POSSIBLE) {
                    fail(
                        `requireFailure violation: '${rec.options.event}' emitted (${snap.type}) while required '${req.options.event}' was in state ${req.state}`,
                    );
                }
            }
        }
    };

    const syncRecognizers = () => {
        eventToRec.clear();
        for (const rec of mc.recognizers) {
            const base = rec.options.event;
            if (!base) {
                continue;
            }
            const names = isContinuousRecognizer(rec)
                ? [base, `${base}start`, `${base}move`, `${base}end`, `${base}cancel`]
                : (rec instanceof Hammer.Press ? [base, `${base}up`] : [base]);

            for (const name of names) {
                eventToRec.set(name, rec);
                if (!boundEvents.has(name)) {
                    boundEvents.add(name);
                    mc.on(name, (ev) => {
                        const ownerRec = eventToRec.get(name);
                        if (ownerRec && ownerRec.manager === mc) {
                            validateEvent(ev, ownerRec);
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
        notifyExternalReset(rec) {
            if (rec) {
                continuousStage.set(rec, 'idle');
                pressActive.set(rec, null);
            } else {
                for (const r of mc.recognizers) {
                    continuousStage.set(r, 'idle');
                    pressActive.set(r, null);
                }
            }
        },
        notifyMidEmitAbort(rec) {
            const stage = getStage(rec);
            if (stage === 'after_start' || stage === 'after_move') {
                continuousStage.set(rec, 'active');
            } else if (stage === 'after_base_terminal') {
                continuousStage.set(rec, 'idle');
            }
        },
        syncRecognizers,
        clear() {
            records.length = 0;
            violations.length = 0;
            sameFrameCommitted.clear();
        },
        ofType(type) {
            return records.filter((r) => r.snapshot.type === type);
        },
        assertAll(checkOpts = {}) {
            if (checkOpts.checkQuiescence) {
                for (const rec of mc.recognizers) {
                    if (isActiveState(rec.state) || rec.state === Hammer.STATE_PENDING || rec._timer || rec._primeTimer) {
                        fail(`Recognizer '${rec.options.event}' stuck in state ${rec.state} (timer=${Boolean(rec._timer)}, primeTimer=${Boolean(rec._primeTimer)}) after quiescence`);
                    }
                    if (!opts.allowMidEmitInterrupt && isContinuousRecognizer(rec) && getStage(rec) !== 'idle') {
                        fail(`Continuous recognizer '${rec.options.event}' ended trace in non-idle FSM stage '${getStage(rec)}'`);
                    }
                    if (rec instanceof Hammer.QuickScale) {
                        const ta = rec.getTouchAction();
                        if (!ta.includes('manipulation')) {
                            fail(`QuickScale stuck blocking touch (touchAction=${ta.join(',')}) after quiescence`);
                        }
                    }
                }
                if (mc.session && mc.session.prevented) {
                    fail('Manager.session.prevented remained true after quiescence');
                }
                if (mc.element && !mc._wasDisabled && mc.options.touchAction === 'compute' && $H.boolOrFn(mc.options.enable, [mc])) {
                    const expectedTa = mc.touchAction.compute();
                    if (mc.touchAction.actions !== expectedTa) {
                        fail(`Manager.touchAction.actions '${mc.touchAction.actions}' diverged from compute() '${expectedTa}'`);
                    }
                }
            }
            expect(violations).toEqual([]);
        },
    };
}

export async function waitUntilQuiescent(mc, maxMs = 260) {
    const isBusy = () => mc.recognizers.some((r) => (
        isActiveState(r.state) ||
        r.state === Hammer.STATE_PENDING ||
        Boolean(r._timer) ||
        Boolean(r._primeTimer) ||
        (r instanceof Hammer.QuickScale && !r.getTouchAction().includes('manipulation'))
    ));
    const deadline = performance.now() + maxMs;
    while (isBusy() && performance.now() < deadline) {
        await sleep(15);
    }
}

const SENTINEL_TAP_TRACE = [
    { kind: 'down', id: 91, x: 100, y: 100, pointerType: 'touch' },
    { kind: 'wait', ms: 18 },
    { kind: 'up', id: 91, x: 100, y: 100, pointerType: 'touch' },
];

const SENTINEL_PAN_TRACE = [
    { kind: 'down', id: 92, x: 40, y: 120, pointerType: 'touch' },
    { kind: 'wait', ms: 16 },
    { kind: 'move', id: 92, x: 95, y: 120, pointerType: 'touch' },
    { kind: 'wait', ms: 16 },
    { kind: 'move', id: 92, x: 155, y: 120, pointerType: 'touch' },
    { kind: 'wait', ms: 50 },
    { kind: 'up', id: 92, x: 155, y: 120, pointerType: 'touch' },
];

export function verifySyntheticSentinelRecovery(el, mc) {
    const pan = mc.get('pan');
    const tap = mc.get('tap');
    const seen = [];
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

export async function verifyCdpSentinelRecovery(el, mc) {
    const pan = mc.get('pan');
    const tap = mc.get('tap');
    const seen = [];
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
