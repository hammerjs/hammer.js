import fc from 'fast-check';

export const DIRECTION_NONE = 1;
export const DIRECTION_LEFT = 2;
export const DIRECTION_RIGHT = 4;
export const DIRECTION_UP = 8;
export const DIRECTION_DOWN = 16;
export const DIRECTION_HORIZONTAL = DIRECTION_LEFT | DIRECTION_RIGHT;
export const DIRECTION_VERTICAL = DIRECTION_UP | DIRECTION_DOWN;
export const DIRECTION_ALL = DIRECTION_HORIZONTAL | DIRECTION_VERTICAL;

const DIR_MAP = {
    none: DIRECTION_NONE,
    left: DIRECTION_LEFT,
    right: DIRECTION_RIGHT,
    up: DIRECTION_UP,
    down: DIRECTION_DOWN,
    horizontal: DIRECTION_HORIZONTAL,
    vertical: DIRECTION_VERTICAL,
    all: DIRECTION_ALL,
};

export function resolveDirection(opt) {
    if (typeof opt === 'number') {
        return opt;
    }
    if (Array.isArray(opt)) {
        return opt.reduce((mask, d) => mask | (DIR_MAP[d] || 0), 0);
    }
    return DIR_MAP[opt] ?? DIRECTION_ALL;
}

export function matchesDirection(mask, dir) {
    const resolvedMask = resolveDirection(mask);
    const resolvedDir = resolveDirection(dir);
    return (resolvedMask & resolvedDir) !== 0;
}

export function directionToName(dir) {
    switch (dir) {
        case DIRECTION_LEFT: return 'left';
        case DIRECTION_RIGHT: return 'right';
        case DIRECTION_UP: return 'up';
        case DIRECTION_DOWN: return 'down';
        default: return 'none';
    }
}

const BOUNDARY_WAITS_MS = [
    0,
    1,
    2,
    4,
    8,
    12,
    16,
    20,
    39,
    40,
    41,
    60,
    99,
    100,
    101,
    150,
    249,
    250,
    251,
    252,
    299,
    300,
    301
];
/**
* Wait durations weighted heavily toward Hammer's timing boundaries
* (`4ms` coalesced interval, `20ms` VSync dup window, `40ms` velocity pause decay,
* `100ms` velocity horizon, `250/251ms` tap/press, `300ms` multi-tap/quickscale interval).
*/
export const arbBoundaryWaitMs = fc.oneof({
    weight: 3,
    arbitrary: fc.constantFrom(...BOUNDARY_WAITS_MS)
}, {
    weight: 2,
    arbitrary: fc.integer({
        min: 0,
        max: 350
    })
});
export const arbCardinalDirection = fc.constantFrom('left', 'right', 'up', 'down');
export const arbDirectionOption = fc.constantFrom('all', 'horizontal', 'vertical', 'left', 'right', 'up', 'down', ['left', 'up'], ['right', 'down']);
const ALL_CARDINALS = [
    'right',
    'left',
    'down',
    'up'
];
/**
* Generate weighted chaotic multi-pointer traces with staggered downs, moves, partial liftoffs,
* cancels, blurs, mixed pointer types, chorded pen buttons, and optional malformed anomalies.
* Action weights favor `move`/`down`/`up`/`wait` over `cancel`/`blur` so multi-pointer states stay active.
*/
export function arbChaoticTrace(opts) {
    const maxPointers = opts?.maxPointers ?? 4;
    const minSteps = opts?.minSteps ?? 4;
    const maxSteps = opts?.maxSteps ?? 28;
    const pointerTypes = opts?.pointerTypes ?? [
        'touch',
        'pen',
        'mouse'
    ];
    const allowMalformed = opts?.allowMalformed ?? false;
    const maxWaitMs = opts?.maxWaitMs;
    const width = opts?.width ?? 280;
    const height = opts?.height ?? 280;
    const arbCoordX = allowMalformed ? fc.oneof({
        weight: 10,
        arbitrary: fc.double({
            min: 10,
            max: width,
            noNaN: true,
            noDefaultInfinity: true
        })
    }, {
        weight: 1,
        arbitrary: fc.constantFrom(-500, 0, 12.34567, 1e4)
    }) : fc.integer({
        min: 15,
        max: width - 15
    });
    const arbCoordY = allowMalformed ? fc.oneof({
        weight: 10,
        arbitrary: fc.double({
            min: 10,
            max: height,
            noNaN: true,
            noDefaultInfinity: true
        })
    }, {
        weight: 1,
        arbitrary: fc.constantFrom(-500, 0, 12.34567, 1e4)
    }) : fc.integer({
        min: 15,
        max: height - 15
    });
    const arbWait = maxWaitMs !== undefined ? fc.integer({
        min: 4,
        max: maxWaitMs
    }) : arbBoundaryWaitMs;
    const arbKind = fc.constantFrom(...pointerTypes);
    const arbId = fc.integer({
        min: 1,
        max: maxPointers
    });
    const weightedActions = [
        {
            weight: 4,
            arbitrary: fc.record({
                kind: fc.constant('down'),
                id: arbId,
                x: arbCoordX,
                y: arbCoordY,
                pointerType: arbKind,
                btnPair: allowMalformed
                    ? fc.tuple(fc.constantFrom(0, 0, 0, 2), fc.constantFrom(1, 1, 1, 3, 2))
                    : fc.constantFrom([0, 1], [0, 1], [0, 1], [0, 3], [2, 2]),
                force: fc.constantFrom(.2, .5, .8, 1),
                ...allowMalformed ? { isPrimary: fc.option(fc.boolean(), { nil: undefined }) } : {}
            }).map(({ btnPair, ...rest }) => {
                // Per W3C Pointer Events, touch pointerdown always has button: 0, buttons: 1
                const isTouch = !allowMalformed && rest.pointerType === 'touch';
                return {
                    ...rest,
                    button: isTouch ? 0 : btnPair[0],
                    buttons: isTouch ? 1 : btnPair[1],
                };
            })
        },
        {
            weight: 6,
            arbitrary: fc.record({
                kind: fc.constant('move'),
                id: arbId,
                x: arbCoordX,
                y: arbCoordY,
                buttons: fc.constantFrom(1, 1, 1, 3, 2, 0),
                force: fc.constantFrom(0, .4, .7),
                coalesced: fc.option(fc.array(fc.record({
                    x: fc.double({
                        min: 10,
                        max: width,
                        noNaN: true,
                        noDefaultInfinity: true
                    }),
                    y: fc.double({
                        min: 10,
                        max: height,
                        noNaN: true,
                        noDefaultInfinity: true
                    }),
                    leadMs: fc.constantFrom(0, 1, 4, 8, 12, 16, 25, 110)
                }), {
                    minLength: 2,
                    maxLength: 5
                }), { nil: undefined })
            }).map((act) => {
                if (!act.coalesced) {
                    return act;
                }
                if (allowMalformed) {
                    return act;
                }
                // Realistic W3C getCoalescedEvents(): monotonically ascending timestamps terminating at outer (x, y)
                const sorted = act.coalesced.slice().sort((a, b) => b.leadMs - a.leadMs);
                sorted[sorted.length - 1] = { x: act.x, y: act.y, leadMs: 0 };
                return { ...act, coalesced: sorted };
            })
        },
        {
            weight: 3,
            arbitrary: fc.record({
                kind: fc.constant('up'),
                id: arbId,
                x: arbCoordX,
                y: arbCoordY
            })
        },
        {
            weight: 3,
            arbitrary: fc.record({
                kind: fc.constant('wait'),
                ms: arbWait
            })
        },
        {
            weight: 1,
            arbitrary: fc.record({
                kind: fc.constant('cancel'),
                id: allowMalformed ? fc.option(arbId, { nil: undefined }) : fc.constant(undefined)
            })
        }
    ];
    if (allowMalformed) {
        weightedActions.push({
            weight: 1,
            arbitrary: fc.constant({ kind: 'blur' })
        }, {
            weight: 1,
            arbitrary: fc.record({
                kind: fc.constant('time_jump'),
                deltaMs: fc.constantFrom(-50, -5, 0, 500, 1e4)
            })
        });
    }
    return fc.array(fc.oneof(...weightedActions), {
        minLength: minSteps,
        maxLength: maxSteps
    });
}
export function arbTapIntent(opts) {
    const pointerTypes = opts?.pointerTypes ?? [
        'touch',
        'mouse',
        'pen'
    ];
    const maxPointers = opts?.maxPointers ?? 3;
    const maxTaps = opts?.maxTaps ?? 2;
    const time = opts?.time ?? 250;
    const interval = opts?.interval ?? 300;
    const threshold = opts?.threshold ?? 9;
    return fc.constantFrom(...pointerTypes).chain((pointerType) => {
        const arbPointers = pointerType === 'touch' ? fc.integer({
            min: 1,
            max: maxPointers
        }) : fc.constant(1);
        return fc.tuple(arbPointers, fc.integer({
            min: 1,
            max: maxTaps
        })).chain(([pointers, taps]) => {
            const negReasons = ['too_long', 'moved_too_far'];
            if (taps >= 2) {
                negReasons.push('gap_too_long');
            }
            if (pointerType === 'touch') {
                negReasons.push('wrong_pointers');
            }
            // Budget holdMs & gapMs against Tap's end-to-end interval (Tap 1 up -> Tap 2 up)
            const staggerMs = (pointers - 1) * 6;
            const maxHoldMs = Math.max(12, Math.min(45, Math.floor(time * .25)));
            const maxGapMs = Math.max(20, Math.min(55, interval - maxHoldMs - staggerMs * 2 - 75));
            return fc.record({
                reason: fc.oneof({
                    weight: 1,
                    arbitrary: fc.constant('valid')
                }, {
                    weight: 1,
                    arbitrary: fc.constantFrom(...negReasons)
                }),
                x: fc.integer({
                    min: 60,
                    max: 200
                }),
                y: fc.integer({
                    min: 60,
                    max: 200
                }),
                jitterX: fc.integer({
                    min: -2,
                    max: 2
                }),
                jitterY: fc.integer({
                    min: -2,
                    max: 2
                }),
                holdMs: fc.integer({
                    min: 8,
                    max: maxHoldMs
                }),
                gapMs: fc.integer({
                    min: 18,
                    max: maxGapMs
                })
            }).map((cfg) => {
                const positive = cfg.reason === 'valid';
                const actualPointers = cfg.reason === 'wrong_pointers' ? pointers === 1 ? 2 : pointers - 1 : pointers;
                const actions = [];
                let nextId = 1;
                for (let t = 0; t < taps; t++) {
                    const ids = [];
                    for (let p = 0; p < actualPointers; p++) {
                        const id = nextId++;
                        ids.push(id);
                        actions.push({
                            kind: 'down',
                            id,
                            x: cfg.x + p * 28,
                            y: cfg.y,
                            pointerType
                        });
                        if (p < actualPointers - 1) {
                            actions.push({
                                kind: 'wait',
                                ms: 6
                            });
                        }
                    }
                    if (cfg.reason === 'moved_too_far' && t === taps - 1) {
                        actions.push({
                            kind: 'wait',
                            ms: 10
                        });
                        for (let p = 0; p < ids.length; p++) {
                            actions.push({
                                kind: 'move',
                                id: ids[p],
                                x: cfg.x + p * 28 + threshold + 14,
                                y: cfg.y,
                                pointerType
                            });
                        }
                        actions.push({
                            kind: 'wait',
                            ms: 10
                        });
                    } else {
                        const hold = cfg.reason === 'too_long' && t === taps - 1 ? time + 50 : cfg.holdMs;
                        if (cfg.jitterX !== 0 || cfg.jitterY !== 0) {
                            actions.push({
                                kind: 'wait',
                                ms: Math.floor(hold / 2)
                            });
                            actions.push({
                                kind: 'move',
                                id: ids[0],
                                x: cfg.x + cfg.jitterX,
                                y: cfg.y + cfg.jitterY,
                                pointerType
                            });
                            actions.push({
                                kind: 'wait',
                                ms: Math.ceil(hold / 2)
                            });
                        } else {
                            actions.push({
                                kind: 'wait',
                                ms: hold
                            });
                        }
                    }
                    for (let p = 0; p < ids.length; p++) {
                        actions.push({
                            kind: 'up',
                            id: ids[p],
                            pointerType
                        });
                        if (p < ids.length - 1) {
                            actions.push({
                                kind: 'wait',
                                ms: 6
                            });
                        }
                    }
                    if (t < taps - 1) {
                        actions.push({
                            kind: 'wait',
                            ms: cfg.reason === 'gap_too_long' ? interval + 60 : cfg.gapMs
                        });
                    }
                }
                return {
                    positive,
                    reason: cfg.reason,
                    taps,
                    pointers,
                    pointerType,
                    actions
                };
            });
        });
    });
}
export function arbPressIntent(opts) {
    const pointerTypes = opts?.pointerTypes ?? [
        'touch',
        'mouse',
        'pen'
    ];
    const defaultTime = opts?.time ?? 251;
    const threshold = opts?.threshold ?? 9;
    const allowBlur = opts?.allowBlur ?? true;
    const allowSyncZeroTime = opts?.allowSyncZeroTime ?? false;
    return fc.tuple(fc.constantFrom(...pointerTypes), allowSyncZeroTime ? fc.oneof({
        weight: 4,
        arbitrary: fc.constant(defaultTime)
    }, {
        weight: 1,
        arbitrary: fc.constant(0)
    }) : fc.constant(defaultTime)).chain(([pointerType, time]) => {
        const cancelModes = ['cancel_drag'];
        if (pointerType === 'touch') {
            cancelModes.push('cancel_second_finger', 'cancel_dom');
        }
        if (allowBlur) {
            cancelModes.push('cancel_blur');
        }
        const branches = [{
            weight: 2,
            arbitrary: fc.constant('up')
        }, {
            weight: 2,
            arbitrary: fc.constantFrom(...cancelModes)
        }];
        if (time > 0) {
            branches.push({
                weight: 2,
                arbitrary: fc.constantFrom('neg_short', 'neg_moved')
            });
        }
        return fc.record({
            mode: fc.oneof(...branches),
            x: fc.integer({
                min: 60,
                max: 200
            }),
            y: fc.integer({
                min: 60,
                max: 200
            }),
            tremorX: fc.integer({
                min: -2,
                max: 2
            }),
            tremorY: fc.integer({
                min: -2,
                max: 2
            })
        }).map((cfg) => {
            const actions = [{
                kind: 'down',
                id: 1,
                x: cfg.x,
                y: cfg.y,
                pointerType
            }];
            if (cfg.mode === 'neg_short') {
                actions.push({
                    kind: 'wait',
                    ms: Math.max(10, Math.floor(time * .4))
                });
                actions.push({
                    kind: 'up',
                    id: 1,
                    pointerType
                });
                return {
                    positive: false,
                    outcome: 'none',
                    time,
                    pointerType,
                    actions
                };
            }
            if (cfg.mode === 'neg_moved') {
                actions.push({
                    kind: 'wait',
                    ms: Math.max(10, Math.floor(time * .3))
                });
                actions.push({
                    kind: 'move',
                    id: 1,
                    x: cfg.x + threshold + 15,
                    y: cfg.y,
                    pointerType
                });
                actions.push({
                    kind: 'wait',
                    ms: time + 40
                });
                actions.push({
                    kind: 'up',
                    id: 1,
                    pointerType
                });
                return {
                    positive: false,
                    outcome: 'none',
                    time,
                    pointerType,
                    actions
                };
            }
            if (time > 0) {
                actions.push({
                    kind: 'wait',
                    ms: Math.floor(time / 2)
                });
                actions.push({
                    kind: 'move',
                    id: 1,
                    x: cfg.x + cfg.tremorX,
                    y: cfg.y + cfg.tremorY,
                    pointerType
                });
                actions.push({
                    kind: 'wait',
                    ms: Math.ceil(time / 2) + 45
                });
            } else {
                actions.push({
                    kind: 'wait',
                    ms: 10
                });
            }
            if (cfg.mode === 'up') {
                actions.push({
                    kind: 'up',
                    id: 1,
                    pointerType
                });
                return {
                    positive: true,
                    outcome: 'pressup',
                    time,
                    pointerType,
                    actions
                };
            }
            if (cfg.mode === 'cancel_drag') {
                actions.push({
                    kind: 'move',
                    id: 1,
                    x: cfg.x + threshold + 20,
                    y: cfg.y,
                    pointerType
                });
                actions.push({
                    kind: 'wait',
                    ms: 10
                });
                actions.push({
                    kind: 'up',
                    id: 1,
                    pointerType
                });
            } else if (cfg.mode === 'cancel_second_finger') {
                actions.push({
                    kind: 'down',
                    id: 2,
                    x: cfg.x + 40,
                    y: cfg.y,
                    pointerType: 'touch'
                });
                actions.push({
                    kind: 'wait',
                    ms: 10
                });
                actions.push({
                    kind: 'up',
                    id: 2,
                    pointerType: 'touch'
                });
                actions.push({
                    kind: 'up',
                    id: 1,
                    pointerType: 'touch'
                });
            } else if (cfg.mode === 'cancel_dom') {
                actions.push({ kind: 'cancel' });
            } else {
                actions.push({ kind: 'blur' });
            }
            return {
                positive: true,
                outcome: 'presscancel',
                time,
                pointerType,
                actions
            };
        });
    });
}
export function arbPanIntent(opts) {
    const pointerTypes = opts?.pointerTypes ?? [
        'touch',
        'mouse',
        'pen'
    ];
    const threshold = opts?.threshold ?? 10;
    const [minStepMs, maxStepMs] = opts?.stepMsRange ?? [12, 22];
    const pauseBeforeUpMs = opts?.pauseBeforeUpMs ?? 65;
    const arbAllowed = opts?.directions ? fc.constantFrom(...opts.directions) : arbDirectionOption;
    return arbAllowed.chain((allowedDirection) => {
        const mask = resolveDirection(allowedDirection);
        const validDirs = ALL_CARDINALS.filter((d) => matchesDirection(mask, d));
        const invalidDirs = ALL_CARDINALS.filter((d) => !matchesDirection(mask, d));
        const modes = ['positive', 'short'];
        if (invalidDirs.length > 0) {
            modes.push('wrong_axis');
        }
        return fc.record({
            mode: fc.oneof({
                weight: 2,
                arbitrary: fc.constant('positive')
            }, {
                weight: 2,
                arbitrary: fc.constantFrom(...modes.filter((m) => m !== 'positive'))
            }),
            validDir: fc.constantFrom(...validDirs),
            invalidDir: invalidDirs.length > 0 ? fc.constantFrom(...invalidDirs) : fc.constant(validDirs[0]),
            distance: fc.integer({
                min: threshold + 25,
                max: 135
            }),
            steps: fc.integer({
                min: 4,
                max: 9
            }),
            stepMs: fc.integer({
                min: minStepMs,
                max: maxStepMs
            }),
            easing: fc.constantFrom('linear', 'easeIn', 'easeOut'),
            shortDist: fc.integer({
                min: 2,
                max: threshold
            }),
            crossWiggle: fc.oneof(fc.constant(0), fc.integer({
                min: 28,
                max: 45
            }), fc.integer({
                min: -45,
                max: -28
            })),
            pointerType: fc.constantFrom(...pointerTypes)
        }).map((cfg) => {
            const positive = cfg.mode === 'positive';
            const direction = cfg.mode === 'wrong_axis' ? cfg.invalidDir : cfg.validDir;
            const dist = cfg.mode === 'short' ? cfg.shortDist : cfg.distance;
            const dx = direction === 'right' ? dist : direction === 'left' ? -dist : 0;
            const dy = direction === 'down' ? dist : direction === 'up' ? -dist : 0;
            const x0 = 160;
            const y0 = 160;
            const ease = (t) => cfg.easing === 'easeIn' ? t * t : cfg.easing === 'easeOut' ? 1 - (1 - t) * (1 - t) : t;
            const actions = [{
                kind: 'down',
                id: 1,
                x: x0,
                y: y0,
                pointerType: cfg.pointerType
            }];
            let finalX = x0;
            let finalY = y0;
            let wiggled = false;
            for (let i = 1; i <= cfg.steps; i++) {
                const p = ease(i / cfg.steps);
                finalX = Math.round(x0 + dx * p);
                finalY = Math.round(y0 + dy * p);
                actions.push({
                    kind: 'wait',
                    ms: cfg.stepMs
                });
                actions.push({
                    kind: 'move',
                    id: 1,
                    x: finalX,
                    y: finalY,
                    pointerType: cfg.pointerType
                });
                // Insert a purely perpendicular move after Pan activates so single-axis clamping is genuinely exercised.
                // Wait >= 36ms (~2 VSync frames) so real browser touch coalescing delivers the primary activation move first.
                const primaryDist = Math.max(Math.abs(finalX - x0), Math.abs(finalY - y0));
                if (positive && !wiggled && i < cfg.steps && cfg.crossWiggle !== 0 && primaryDist > threshold + 2) {
                    wiggled = true;
                    const wx = dy !== 0 ? cfg.crossWiggle : 0;
                    const wy = dx !== 0 ? cfg.crossWiggle : 0;
                    actions.push({
                        kind: 'wait',
                        ms: Math.max(cfg.stepMs, 36)
                    });
                    actions.push({
                        kind: 'move',
                        id: 1,
                        x: finalX + wx,
                        y: finalY + wy,
                        pointerType: cfg.pointerType
                    });
                }
            }
            if (pauseBeforeUpMs > 0) {
                actions.push({
                    kind: 'wait',
                    ms: pauseBeforeUpMs
                });
            }
            actions.push({
                kind: 'up',
                id: 1,
                pointerType: cfg.pointerType
            });
            return {
                positive,
                direction,
                allowedDirection,
                expectedDeltaX: finalX - x0,
                expectedDeltaY: finalY - y0,
                pointerType: cfg.pointerType,
                actions
            };
        });
    });
}
export function arbSwipeIntent(opts) {
    const pointerTypes = opts?.pointerTypes ?? [
        'touch',
        'mouse',
        'pen'
    ];
    const threshold = opts?.threshold ?? 30;
    const allowTooFast = opts?.allowTooFast ?? true;
    const [minStepMs, maxStepMs] = opts?.stepMsRange ?? [8, 12];
    const arbAllowed = opts?.directions ? fc.constantFrom(...opts.directions) : arbDirectionOption;
    return arbAllowed.chain((allowedDirection) => {
        const mask = resolveDirection(allowedDirection);
        const validDirs = ALL_CARDINALS.filter((d) => matchesDirection(mask, d));
        const invalidDirs = ALL_CARDINALS.filter((d) => !matchesDirection(mask, d));
        const negReasons = [
            'paused',
            'slow',
            'short',
            'reverse_flick'
        ];
        if (invalidDirs.length > 0) {
            negReasons.push('wrong_axis');
        }
        if (allowTooFast) {
            negReasons.push('too_fast');
        }
        return fc.record({
            reason: fc.oneof({
                weight: 2,
                arbitrary: fc.constant('valid')
            }, {
                weight: 2,
                arbitrary: fc.constantFrom(...negReasons)
            }),
            validDir: fc.constantFrom(...validDirs),
            invalidDir: invalidDirs.length > 0 ? fc.constantFrom(...invalidDirs) : fc.constant(validDirs[0]),
            // Keep nominal speed ~2.0-3.5 px/ms so even slow CI runners stay well above 0.3 px/ms
            distance: fc.integer({
                min: threshold + 65,
                max: 145
            }),
            steps: fc.integer({
                min: 3,
                max: 4
            }),
            stepMs: fc.integer({
                min: minStepMs,
                max: maxStepMs
            }),
            wobbleDeg: fc.integer({
                min: -14,
                max: 14
            }),
            pointerType: fc.constantFrom(...pointerTypes)
        }).map((cfg) => {
            const direction = cfg.reason === 'wrong_axis' ? cfg.invalidDir : cfg.validDir;
            const baseAngleDeg = direction === 'right' ? 0 : direction === 'left' ? 180 : direction === 'down' ? 90 : -90;
            const rad = (baseAngleDeg + cfg.wobbleDeg) * Math.PI / 180;
            const x0 = 160;
            const y0 = 160;
            const actions = [{
                kind: 'down',
                id: 1,
                x: x0,
                y: y0,
                pointerType: cfg.pointerType
            }];
            if (cfg.reason === 'reverse_flick') {
                // Drag out to +135px, reset velocity window with a 45ms pause, then flick fast backwards (-2.5 px/ms)
                // while staying +60px (> threshold) in the forward offsetDirection so speed >> 0.3 but projected velocity < 0
                const cos = Math.cos(rad);
                const sin = Math.sin(rad);
                actions.push({
                    kind: 'wait',
                    ms: 20
                });
                actions.push({
                    kind: 'move',
                    id: 1,
                    x: Math.round(x0 + 135 * cos),
                    y: Math.round(y0 + 135 * sin),
                    pointerType: cfg.pointerType
                });
                actions.push({
                    kind: 'wait',
                    ms: 45
                });
                actions.push({
                    kind: 'move',
                    id: 1,
                    x: Math.round(x0 + 135 * cos),
                    y: Math.round(y0 + 135 * sin),
                    pointerType: cfg.pointerType
                });
                actions.push({
                    kind: 'wait',
                    ms: 10
                });
                actions.push({
                    kind: 'move',
                    id: 1,
                    x: Math.round(x0 + 110 * cos),
                    y: Math.round(y0 + 110 * sin),
                    pointerType: cfg.pointerType
                });
                actions.push({
                    kind: 'wait',
                    ms: 10
                });
                actions.push({
                    kind: 'move',
                    id: 1,
                    x: Math.round(x0 + 85 * cos),
                    y: Math.round(y0 + 85 * sin),
                    pointerType: cfg.pointerType
                });
                actions.push({
                    kind: 'wait',
                    ms: 10
                });
                actions.push({
                    kind: 'move',
                    id: 1,
                    x: Math.round(x0 + 60 * cos),
                    y: Math.round(y0 + 60 * sin),
                    pointerType: cfg.pointerType
                });
                actions.push({
                    kind: 'up',
                    id: 1,
                    pointerType: cfg.pointerType
                });
            } else {
                const dist = cfg.reason === 'short' ? Math.max(5, threshold - 10) : cfg.reason === 'slow' ? 38 : cfg.reason === 'too_fast' ? 240 : cfg.distance;
                const steps = cfg.reason === 'slow' ? 6 : cfg.reason === 'too_fast' ? 2 : cfg.steps;
                const stepMs = cfg.reason === 'slow' ? 28 : cfg.reason === 'too_fast' ? 1 : cfg.stepMs;
                for (let i = 1; i <= steps; i++) {
                    const d = dist * i / steps;
                    actions.push({
                        kind: 'wait',
                        ms: stepMs
                    });
                    actions.push({
                        kind: 'move',
                        id: 1,
                        x: Math.round(x0 + d * Math.cos(rad)),
                        y: Math.round(y0 + d * Math.sin(rad)),
                        pointerType: cfg.pointerType
                    });
                }
                if (cfg.reason === 'paused') {
                    actions.push({
                        kind: 'wait',
                        ms: 65
                    });
                } else if (cfg.reason === 'too_fast') {
                    actions.push({
                        kind: 'wait',
                        ms: 1
                    });
                }
                actions.push({
                    kind: 'up',
                    id: 1,
                    pointerType: cfg.pointerType
                });
            }
            return {
                positive: cfg.reason === 'valid',
                reason: cfg.reason,
                direction,
                allowedDirection,
                pointerType: cfg.pointerType,
                actions
            };
        });
    });
}
export function arbPinchIntent(opts) {
    const stepMs = opts?.stepMs ?? 14;
    return fc.record({
        positive: fc.boolean(),
        zoomIn: fc.boolean(),
        fromRadius: fc.integer({
            min: 40,
            max: 55
        }),
        factor: fc.double({
            min: 1.45,
            max: 2.3,
            noNaN: true,
            noDefaultInfinity: true
        }),
        steps: fc.integer({
            min: 5,
            max: 8
        }),
        angleDeg: fc.integer({
            min: 0,
            max: 179
        })
    }).map((cfg) => {
        const cx = 160;
        const cy = 160;
        const rad = cfg.angleDeg * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const toRadius = cfg.positive ? cfg.zoomIn ? Math.min(125, cfg.fromRadius * cfg.factor) : Math.max(15, cfg.fromRadius / cfg.factor) : cfg.fromRadius;
        const expectedScale = toRadius / cfg.fromRadius;
        // Translate perpendicular to finger separation on negative runs so single-pointer move stagger preserves distance
        const pt = (r, sign, perpShift = 0) => ({
            x: Math.round(cx - perpShift * sin + sign * r * cos),
            y: Math.round(cy + perpShift * cos + sign * r * sin)
        });
        const p1Start = pt(cfg.fromRadius, -1);
        const p2Start = pt(cfg.fromRadius, 1);
        const actions = [
            {
                kind: 'down',
                id: 1,
                x: p1Start.x,
                y: p1Start.y,
                pointerType: 'touch'
            },
            {
                kind: 'wait',
                ms: stepMs
            },
            {
                kind: 'down',
                id: 2,
                x: p2Start.x,
                y: p2Start.y,
                pointerType: 'touch'
            }
        ];
        for (let i = 1; i <= cfg.steps; i++) {
            const t = i / cfg.steps;
            const r = cfg.fromRadius + (toRadius - cfg.fromRadius) * t;
            const shift = cfg.positive ? 0 : 24 * t;
            const p1 = pt(r, -1, shift);
            const p2 = pt(r, 1, shift);
            actions.push({
                kind: 'wait',
                ms: stepMs
            });
            actions.push({
                kind: 'move',
                id: 1,
                x: p1.x,
                y: p1.y,
                pointerType: 'touch'
            });
            actions.push({
                kind: 'move',
                id: 2,
                x: p2.x,
                y: p2.y,
                pointerType: 'touch'
            });
        }
        actions.push({
            kind: 'wait',
            ms: stepMs
        });
        actions.push({
            kind: 'up',
            id: 1,
            pointerType: 'touch'
        });
        actions.push({
            kind: 'wait',
            ms: stepMs
        });
        actions.push({
            kind: 'up',
            id: 2,
            pointerType: 'touch'
        });
        return {
            positive: cfg.positive,
            expectedScale,
            actions
        };
    });
}
export function arbRotateIntent(opts) {
    const stepMs = opts?.stepMs ?? 14;
    const maxSweep = opts?.maxSweep ?? 300;
    return fc.record({
        positive: fc.boolean(),
        startDeg: fc.oneof(fc.constantFrom(-175, -170, 170, 175, 0, 90), fc.integer({
            min: -180,
            max: 180
        })),
        sweepMag: fc.integer({
            min: 45,
            max: maxSweep
        }),
        clockwise: fc.boolean(),
        radius: fc.integer({
            min: 55,
            max: 85
        })
    }).map((cfg) => {
        const cx = 160;
        const cy = 160;
        const sweep = cfg.positive ? cfg.clockwise ? cfg.sweepMag : -cfg.sweepMag : 0;
        const steps = cfg.positive ? Math.max(5, Math.ceil(Math.abs(sweep) / 22)) : 5;
        const pt = (deg, r) => {
            const rad = deg * Math.PI / 180;
            return {
                x: Math.round(cx + r * Math.cos(rad)),
                y: Math.round(cy + r * Math.sin(rad))
            };
        };
        const p1Start = pt(cfg.startDeg, cfg.radius);
        const p2Start = pt(cfg.startDeg + 180, cfg.radius);
        const actions = [
            {
                kind: 'down',
                id: 1,
                x: p1Start.x,
                y: p1Start.y,
                pointerType: 'touch'
            },
            {
                kind: 'wait',
                ms: stepMs
            },
            {
                kind: 'down',
                id: 2,
                x: p2Start.x,
                y: p2Start.y,
                pointerType: 'touch'
            }
        ];
        for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const deg = cfg.startDeg + sweep * t;
            const r = cfg.positive ? cfg.radius : cfg.radius + Math.round(25 * t);
            const p1 = pt(deg, r);
            const p2 = pt(deg + 180, r);
            actions.push({
                kind: 'wait',
                ms: stepMs
            });
            actions.push({
                kind: 'move',
                id: 1,
                x: p1.x,
                y: p1.y,
                pointerType: 'touch'
            });
            actions.push({
                kind: 'move',
                id: 2,
                x: p2.x,
                y: p2.y,
                pointerType: 'touch'
            });
        }
        actions.push({
            kind: 'wait',
            ms: stepMs
        });
        actions.push({
            kind: 'up',
            id: 1,
            pointerType: 'touch'
        });
        actions.push({
            kind: 'wait',
            ms: stepMs
        });
        actions.push({
            kind: 'up',
            id: 2,
            pointerType: 'touch'
        });
        return {
            positive: cfg.positive,
            expectedDegrees: sweep,
            actions
        };
    });
}
/**
* Generates a 2-finger pinch+rotate -> 3rd finger join -> drop one of the original pair -> continue pinch+rotate
* sequence to verify `pointers: 0` continuity and `GestureSession` scale/rotation rebasing across pair handoff.
*/
export function arbMultiPointerRebaseIntent() {
    return fc.record({
        firstScale: fc.double({
            min: 1.25,
            max: 1.65,
            noNaN: true,
            noDefaultInfinity: true
        }),
        secondScale: fc.double({
            min: 1.2,
            max: 1.55,
            noNaN: true,
            noDefaultInfinity: true
        }),
        firstRotDeg: fc.integer({
            min: 25,
            max: 70
        }),
        secondRotDeg: fc.integer({
            min: 25,
            max: 70
        }),
        sign: fc.constantFrom(1, -1),
        dropPrimary: fc.boolean()
    }).map((cfg) => {
        const cx = 160;
        const cy = 160;
        const r0 = 40;
        const r1 = r0 * cfg.firstScale;
        const deg1 = cfg.sign * cfg.firstRotDeg;
        const deg2 = cfg.sign * cfg.secondRotDeg;
        const pt = (deg, r) => {
            const rad = deg * Math.PI / 180;
            return {
                x: cx + r * Math.cos(rad),
                y: cy + r * Math.sin(rad)
            };
        };
        const actions = [
            {
                kind: 'down',
                id: 1,
                ...pt(0, r0),
                pointerType: 'touch'
            },
            {
                kind: 'wait',
                ms: 12
            },
            {
                kind: 'down',
                id: 2,
                ...pt(180, r0),
                pointerType: 'touch'
            }
        ];
        // Phase 1: 2-finger pinch + rotate
        for (let i = 1; i <= 6; i++) {
            const t = i / 6;
            const r = r0 + (r1 - r0) * t;
            const d = deg1 * t;
            actions.push({
                kind: 'wait',
                ms: 12
            });
            actions.push({
                kind: 'move',
                id: 1,
                ...pt(d, r),
                pointerType: 'touch'
            });
            actions.push({
                kind: 'move',
                id: 2,
                ...pt(180 + d, r),
                pointerType: 'touch'
            });
        }
        // Phase 2: 3rd finger joins at opposite angle to the surviving finger, then drop 1 original finger
        const keepId = cfg.dropPrimary ? 2 : 1;
        const dropId = cfg.dropPrimary ? 1 : 2;
        const keepAngle = cfg.dropPrimary ? 180 + deg1 : deg1;
        const thirdAngle = keepAngle + 180;
        actions.push({
            kind: 'wait',
            ms: 12
        });
        actions.push({
            kind: 'down',
            id: 3,
            ...pt(thirdAngle, r1),
            pointerType: 'touch'
        });
        actions.push({
            kind: 'wait',
            ms: 12
        });
        actions.push({
            kind: 'up',
            id: dropId,
            pointerType: 'touch'
        });
        // Phase 3: continue pinch + rotate with the rebased pair `(keepId, 3)`
        const r2 = r1 * cfg.secondScale;
        for (let i = 1; i <= 6; i++) {
            const t = i / 6;
            const r = r1 + (r2 - r1) * t;
            const d = deg2 * t;
            actions.push({
                kind: 'wait',
                ms: 12
            });
            actions.push({
                kind: 'move',
                id: keepId,
                ...pt(keepAngle + d, r),
                pointerType: 'touch'
            });
            actions.push({
                kind: 'move',
                id: 3,
                ...pt(thirdAngle + d, r),
                pointerType: 'touch'
            });
        }
        actions.push({
            kind: 'wait',
            ms: 12
        });
        actions.push({
            kind: 'up',
            id: keepId,
            pointerType: 'touch'
        });
        actions.push({
            kind: 'wait',
            ms: 12
        });
        actions.push({
            kind: 'up',
            id: 3,
            pointerType: 'touch'
        });
        return {
            firstScale: cfg.firstScale,
            secondScale: cfg.secondScale,
            firstRotDeg: deg1,
            secondRotDeg: deg2,
            dropPrimary: cfg.dropPrimary,
            actions
        };
    });
}

export function arbQuickScaleIntent(opts) {
    const pointerTypes = opts?.pointerTypes ?? ['touch', 'mouse'];
    const interval = opts?.interval ?? 300;
    const threshold = opts?.threshold ?? 10;
    const posThreshold = opts?.posThreshold ?? 25;
    const stepMs = opts?.stepMs ?? 14;

    return fc.constantFrom(...pointerTypes).chain((pointerType) => {
        const negModes = ['horizontal_drag', 'late_gap', 'far_second_touch'];
        if (pointerType === 'touch') {
            negModes.push('second_finger_cancel');
        }

        return fc.record({
            mode: fc.oneof(
                { weight: 2, arbitrary: fc.constant('valid') },
                { weight: 2, arbitrary: fc.constantFrom(...negModes) },
            ),
            sensitivitySign: fc.constantFrom(1, -1),
            sensitivityMag: fc.constantFrom(100, 150, 200),
            dragDown: fc.boolean(),
            dragMag: fc.integer({ min: threshold + 45, max: 130 }),
            steps: fc.integer({ min: 5, max: 7 }),
            driftX: fc.integer({ min: -3, max: 3 }),
            secondDx: fc.integer({ min: -4, max: 4 }),
            secondDy: fc.integer({ min: -4, max: 4 }),
        }).map((cfg) => {
            const sensitivity = cfg.sensitivitySign * cfg.sensitivityMag;
            const anchorX = 150;
            const anchorY = cfg.dragDown ? 90 : 210;
            const deltaY = cfg.dragDown ? cfg.dragMag : -cfg.dragMag;

            const x2 = cfg.mode === 'far_second_touch' ? anchorX + posThreshold + 20 : anchorX + cfg.secondDx;
            const y2 = anchorY + cfg.secondDy;
            const gapMs = cfg.mode === 'late_gap' ? interval + 60 : Math.min(60, Math.floor(interval * 0.3));

            const actions = [
                { kind: 'down', id: 1, x: anchorX, y: anchorY, pointerType },
                { kind: 'wait', ms: 18 },
                { kind: 'up', id: 1, pointerType },
                { kind: 'wait', ms: gapMs },
                { kind: 'down', id: 2, x: x2, y: y2, pointerType },
            ];

            for (let i = 1; i <= cfg.steps; i++) {
                const t = i / cfg.steps;
                actions.push({ kind: 'wait', ms: stepMs });
                const mx = cfg.mode === 'horizontal_drag'
                    ? Math.round(x2 + 100 * t)
                    : Math.round(x2 + cfg.driftX * t);
                const my = cfg.mode === 'horizontal_drag'
                    ? y2
                    : Math.round(y2 + deltaY * t);
                actions.push({ kind: 'move', id: 2, x: mx, y: my, pointerType });

                if (cfg.mode === 'second_finger_cancel' && i === Math.ceil(cfg.steps / 2)) {
                    actions.push({ kind: 'down', id: 3, x: x2 + 40, y: my, pointerType: 'touch' });
                    actions.push({ kind: 'wait', ms: stepMs });
                    actions.push({ kind: 'up', id: 3, pointerType: 'touch' });
                    break;
                }
            }
            actions.push({ kind: 'wait', ms: stepMs });
            actions.push({ kind: 'up', id: 2, pointerType });

            const effectiveDy = deltaY - Math.sign(deltaY) * threshold;
            const expectedScale = 2 ** (effectiveDy / sensitivity);

            return {
                positive: cfg.mode === 'valid',
                reason: cfg.mode,
                sensitivity,
                anchorX,
                anchorY,
                deltaY,
                expectedScale,
                pointerType,
                actions,
            };
        });
    });
}

