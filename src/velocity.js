var VELOCITY_HISTORY_CAPACITY = 32;
var VELOCITY_HORIZON_MS = 100;
var VELOCITY_ASSUME_STOPPED_MS = 40;
var VSYNC_DUPLICATE_WINDOW_MS = 20;
var VELOCITY_MIN_COALESCED_INTERVAL_MS = 4;
var VELOCITY_MIN_SAMPLE_INTERVAL_MS = 1;

/**
 * @typedef {Object} VelocitySample
 * @property {number} t
 * @property {number} x
 * @property {number} y
 */

/**
 * check whether any earlier sample within VELOCITY_HORIZON_MS differs in position from `ref`
 * @param {VelocitySample[]} samples
 * @param {VelocitySample} ref
 * @returns {boolean}
 */
function hasSampleMotion(samples, ref) {
    var cutoff = ref.t - VELOCITY_HORIZON_MS;
    for (var i = samples.length - 2; i >= 0 && samples[i].t >= cutoff; i--) {
        if (samples[i].x !== ref.x || samples[i].y !== ref.y) {
            return true;
        }
    }
    return false;
}

/**
 * track recent samples on the session and compute recency-weighted linear velocity (px/ms)
 * @param {HammerSession} session
 * @param {HammerInput} input
 */
function computeIntervalInputData(session, input) {
    var samples = session._velocitySamples || (session._velocitySamples = []);
    var eventType = input.eventType;
    var srcEvent = input.srcEvent;
    var x = input.deltaX;
    var y = input.deltaY;

    if (eventType === INPUT_CANCEL) {
        samples.length = 0;
        input.velocity = 0;
        input.velocityX = 0;
        input.velocityY = 0;
        input.direction = (session._prevInput && session._prevInput.direction) || DIRECTION_NONE;
        return;
    }

    var hasHwTime = srcEvent.timeStamp > 0;
    var timeStamp = hasHwTime ? srcEvent.timeStamp : input.timeStamp;

    if (eventType === INPUT_END) {
        if (samples.length > 0) {
            var lastSample = samples[samples.length - 1];
            var dt = timeStamp - lastSample.t;
            if (dt > VELOCITY_ASSUME_STOPPED_MS) {
                samples.length = 0;
            } else if (dt >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
                (x !== lastSample.x || y !== lastSample.y) &&
                (samples.length < 3 || !hasSampleMotion(samples, lastSample))) {
                recordVelocitySample(samples, timeStamp, x, y);
            }
        }
    } else {
        var capturedByCoalesced = eventType === INPUT_MOVE && hasHwTime &&
            !(session._prevInput && (session._prevInput.eventType & (INPUT_END | INPUT_CANCEL))) &&
            ingestCoalescedSamples(samples, input, srcEvent, timeStamp, x, y);
        if (!capturedByCoalesced) {
            recordVelocitySample(samples, timeStamp, x, y);
        }
    }

    computeWeightedVelocity(samples, input);

    if (eventType === INPUT_MOVE && input.direction === DIRECTION_NONE && session._prevInput) {
        var prev = session._prevInput;
        var moveDir = getDirection(x - prev.deltaX, y - prev.deltaY);
        input.direction = (moveDir !== DIRECTION_NONE) ? moveDir : (prev.direction || DIRECTION_NONE);
    }
}

/**
 * ingest sub-frame coalesced PointerEvent samples for single-pointer moves
 * @param {VelocitySample[]} samples
 * @param {HammerInput} input
 * @param {PointerEvent|Event} srcEvent
 * @param {number} timeStamp
 * @param {number} x
 * @param {number} y
 * @returns {boolean} true if the final coalesced sample already captured (x, y) within the active window
 */
function ingestCoalescedSamples(samples, input, srcEvent, timeStamp, x, y) {
    if (input.pointers.length !== 1 || typeof srcEvent.getCoalescedEvents !== TYPE_FUNCTION) {
        return false;
    }

    var coalesced = srcEvent.getCoalescedEvents();
    if (!coalesced || coalesced.length <= 1) {
        return false;
    }

    var lastRecordedT = -1;
    var lastRecordedX = 0;
    var lastRecordedY = 0;

    for (var i = 0; i < coalesced.length; i++) {
        var c = coalesced[i];
        var cTime = c.timeStamp;
        if (cTime > 0 &&
            (timeStamp - cTime) >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
            (timeStamp - cTime) <= VELOCITY_HORIZON_MS &&
            (samples.length === 0 || (cTime - samples[samples.length - 1].t) >= VELOCITY_MIN_COALESCED_INTERVAL_MS)) {
            var cx = x + (c.clientX - srcEvent.clientX);
            var cy = y + (c.clientY - srcEvent.clientY);
            recordVelocitySample(samples, cTime, cx, cy);
            lastRecordedT = cTime;
            lastRecordedX = cx;
            lastRecordedY = cy;
        }
    }

    return lastRecordedT !== -1 && lastRecordedX === x && lastRecordedY === y &&
        (timeStamp - lastRecordedT) <= VSYNC_DUPLICATE_WINDOW_MS;
}

/**
 * append a velocity sample to the bounded session buffer with pause-reset and sub-ms dedupe
 * @param {VelocitySample[]} samples
 * @param {number} timeStamp
 * @param {number} x
 * @param {number} y
 */
function recordVelocitySample(samples, timeStamp, x, y) {
    if (samples.length > 0) {
        var lastSample = samples[samples.length - 1];
        var dt = timeStamp - lastSample.t;
        if (dt > VELOCITY_ASSUME_STOPPED_MS) {
            samples.length = 0;
        } else if (dt < 0) {
            return;
        } else if (dt < VELOCITY_MIN_SAMPLE_INTERVAL_MS) {
            if (dt === 0 || samples.length > 1) {
                lastSample.x = x;
                lastSample.y = y;
            }
            return;
        }
    }

    if (samples.length >= VELOCITY_HISTORY_CAPACITY) {
        samples.shift();
    }
    samples.push({t: timeStamp, x: x, y: y});
}

/**
 * compute recency-weighted 1st-order least-squares velocity (px/ms) over samples within VELOCITY_HORIZON_MS
 * @param {VelocitySample[]} samples
 * @param {HammerInput} input
 */
function computeWeightedVelocity(samples, input) {
    var len = samples.length;
    var vx = 0;
    var vy = 0;

    if (len >= 2) {
        var newest = samples[len - 1];
        var newestTime = newest.t;
        var startIdx = len - 1;
        while (startIdx > 0 && (newestTime - samples[startIdx - 1].t) <= VELOCITY_HORIZON_MS) {
            startIdx--;
        }

        var oldest = samples[startIdx];
        var span = newestTime - oldest.t;
        if (span > 0) {
            var invSpan = 1 / span;
            vx = (newest.x - oldest.x) * invSpan;
            vy = (newest.y - oldest.y) * invSpan;

            if (len - startIdx > 2) {
                var sw = 1, st = 0, stt = 0;
                var sx = 0, stx = 0;
                var sy = 0, sty = 0;
                var i, s, tau, u, w, wt, dx, dy;

                for (i = startIdx; i < len - 1; i++) {
                    s = samples[i];
                    tau = (s.t - newestTime) * invSpan;
                    u = 1 + tau;
                    w = 0.1 + 0.9 * u * u;
                    wt = w * tau;
                    dx = s.x - newest.x;
                    dy = s.y - newest.y;

                    sw += w;
                    st += wt;
                    stt += wt * tau;
                    sx += w * dx;
                    stx += wt * dx;
                    sy += w * dy;
                    sty += wt * dy;
                }

                var denom = sw * stt - st * st;
                if (denom > 1e-12) {
                    denom = invSpan / denom;
                    vx = (sw * stx - st * sx) * denom;
                    vy = (sw * sty - st * sy) * denom;
                }
            }
        }
    }

    input.velocityX = vx;
    input.velocityY = vy;
    input.velocity = (abs(vx) > abs(vy)) ? vx : vy;
    input.direction = getDirection(vx, vy);
}
