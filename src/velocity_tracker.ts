export interface VelocityEstimate {
    /** Horizontal velocity in `px/ms` (signed). */
    velocityX: number;
    /** Vertical velocity in `px/ms` (signed). */
    velocityY: number;
    /** Unsigned speed (`Math.hypot(velocityX, velocityY)`) in `px/ms`. */
    speed: number;
}

const VELOCITY_HORIZON_MS = 100;
const VELOCITY_ASSUME_STOPPED_MS = 40;
const VELOCITY_MIN_COALESCED_INTERVAL_MS = 4;
const VELOCITY_MIN_SAMPLE_INTERVAL_MS = 1;
/** Max VSync delivery lag (ms) where an identical outer frame sample duplicates the last coalesced event. */
const VSYNC_DUPLICATE_WINDOW_MS = 20;

const CAPACITY = 32;
const CAPACITY_MASK = CAPACITY - 1;

/**
 * Tracks a bounded rolling window of `(timeStamp, x, y)` samples in flat typed arrays
 * and computes recency-weighted 1st-order least-squares (LSQ1) velocity in `px/ms`.
 */
export class VelocityTracker {
    private readonly _t = new Float64Array(CAPACITY);
    private readonly _x = new Float64Array(CAPACITY);
    private readonly _y = new Float64Array(CAPACITY);
    private _head = 0;
    private _size = 0;

    /** Number of recorded samples currently in the rolling window. */
    get length(): number {
        return this._size;
    }

    /** Timestamp of the oldest sample in the rolling window, or `undefined` if empty. */
    get oldestTime(): number | undefined {
        return this._size > 0 ? this._t[this._head] : undefined;
    }

    /** Timestamp of the newest sample in the rolling window, or `undefined` if empty. */
    get latestTime(): number | undefined {
        return this._size > 0 ? this._t[(this._head + this._size - 1) & CAPACITY_MASK] : undefined;
    }

    /**
     * Clear all recorded velocity samples.
     */
    reset(): void {
        this._head = 0;
        this._size = 0;
    }

    /**
     * Record a single `(timeStamp, x, y)` sample (ms and px), handling pauses,
     * backward clock jumps, sub-ms deduplication, and bounded ring-buffer recycling.
     */
    addSample(timeStamp: number, x: number, y: number): void {
        if (!Number.isFinite(timeStamp) || !Number.isFinite(x) || !Number.isFinite(y)) {
            return;
        }

        if (this._size > 0) {
            const lastIdx = (this._head + this._size - 1) & CAPACITY_MASK;
            const dt = timeStamp - this._t[lastIdx];
            if (dt > VELOCITY_ASSUME_STOPPED_MS || dt < -VELOCITY_HORIZON_MS) {
                this.reset();
            } else if (dt < 0) {
                return;
            } else if (dt < VELOCITY_MIN_SAMPLE_INTERVAL_MS) {
                if (dt === 0 || this._size > 1) {
                    this._x[lastIdx] = x;
                    this._y[lastIdx] = y;
                }
                return;
            }
        }

        let writeIdx: number;
        if (this._size < CAPACITY) {
            writeIdx = (this._head + this._size) & CAPACITY_MASK;
            this._size++;
        } else {
            writeIdx = this._head;
            this._head = (this._head + 1) & CAPACITY_MASK;
        }
        this._t[writeIdx] = timeStamp;
        this._x[writeIdx] = x;
        this._y[writeIdx] = y;
    }

    /**
     * Ingest sub-frame coalesced pointermove samples (if available), then record the outer frame sample
     * unless it is a VSync-delayed duplicate of the last recorded coalesced point.
     */
    addMoveSample(
        srcEvent: PointerEvent | FocusEvent,
        singlePointer: boolean,
        timeStamp: number,
        x: number,
        y: number,
    ): void {
        // getCoalescedEvents() landed in Safari 18.2 (Baseline Newly available), so keep the runtime guard
        if (singlePointer && srcEvent.timeStamp > 0) {
            const getCoalesced = (srcEvent as PointerEvent).getCoalescedEvents;
            if (typeof getCoalesced === 'function') {
                const coalesced = getCoalesced.call(srcEvent);
                if (coalesced.length > 1) {
                    let lastRecordedT = -1;
                    let lastRecordedX = 0;
                    let lastRecordedY = 0;
                    const pe = srcEvent as PointerEvent;

                    for (const c of coalesced) {
                        const cTime = c.timeStamp;
                        const latestT = this.latestTime;
                        if (
                            cTime > 0 &&
                            (timeStamp - cTime) >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
                            (timeStamp - cTime) <= VELOCITY_HORIZON_MS &&
                            (latestT === undefined || (cTime - latestT) >= VELOCITY_MIN_COALESCED_INTERVAL_MS)
                        ) {
                            const cx = x + (c.clientX - pe.clientX);
                            const cy = y + (c.clientY - pe.clientY);
                            if (Number.isFinite(cx) && Number.isFinite(cy)) {
                                this.addSample(cTime, cx, cy);
                                lastRecordedT = cTime;
                                lastRecordedX = cx;
                                lastRecordedY = cy;
                            }
                        }
                    }

                    if (
                        lastRecordedT !== -1 &&
                        lastRecordedX === x && lastRecordedY === y &&
                        (timeStamp - lastRecordedT) <= VSYNC_DUPLICATE_WINDOW_MS
                    ) {
                        return;
                    }
                }
            }
        }
        this.addSample(timeStamp, x, y);
    }

    /**
     * Handle a pointer-end sample with liftoff peel-off protection:
     * clears stale velocity after a pause, ignores peel-off shift when prior motion exists,
     * and records 1-frame or stationary-then-flick liftoffs.
     */
    endSample(timeStamp: number, x: number, y: number): void {
        if (this._size === 0 || !Number.isFinite(timeStamp)) {
            return;
        }
        const lastIdx = (this._head + this._size - 1) & CAPACITY_MASK;
        const lastT = this._t[lastIdx];
        const lastX = this._x[lastIdx];
        const lastY = this._y[lastIdx];
        const dt = timeStamp - lastT;

        if (dt > VELOCITY_ASSUME_STOPPED_MS || dt < -VELOCITY_HORIZON_MS) {
            this.reset();
        } else if (
            dt >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
            (x !== lastX || y !== lastY) &&
            (this._size < 3 || !this._hasRecentMotion(lastT, lastX, lastY))
        ) {
            this.addSample(timeStamp, x, y);
        }
    }

    /**
     * Estimate current pointer velocity (px/ms) via recency-weighted linear regression
     * over samples within the 100ms horizon.
     */
    compute(): VelocityEstimate {
        const len = this._size;
        let velocityX = 0;
        let velocityY = 0;

        if (len >= 2) {
            const t = this._t;
            const x = this._x;
            const y = this._y;
            const head = this._head;
            const newestIdx = (head + len - 1) & CAPACITY_MASK;
            const newestTime = t[newestIdx];
            const newestX = x[newestIdx];
            const newestY = y[newestIdx];

            let startOffset = len - 1;
            while (
                startOffset > 0 &&
                (newestTime - t[(head + startOffset - 1) & CAPACITY_MASK]) <= VELOCITY_HORIZON_MS
            ) {
                startOffset--;
            }

            const oldestIdx = (head + startOffset) & CAPACITY_MASK;
            const span = newestTime - t[oldestIdx];
            if (span > 0) {
                const invSpan = 1 / span;
                velocityX = (newestX - x[oldestIdx]) * invSpan;
                velocityY = (newestY - y[oldestIdx]) * invSpan;

                if (len - startOffset > 2) {
                    let sw = 1;
                    let st = 0;
                    let stt = 0;
                    let sx = 0;
                    let stx = 0;
                    let sy = 0;
                    let sty = 0;

                    for (let i = startOffset; i < len - 1; i++) {
                        const idx = (head + i) & CAPACITY_MASK;
                        const tau = (t[idx] - newestTime) * invSpan;
                        const u = 1 + tau;
                        const w = 0.1 + 0.9 * u * u;
                        const wt = w * tau;
                        const dx = x[idx] - newestX;
                        const dy = y[idx] - newestY;

                        sw += w;
                        st += wt;
                        stt += wt * tau;
                        sx += w * dx;
                        stx += wt * dx;
                        sy += w * dy;
                        sty += wt * dy;
                    }

                    let denom = sw * stt - st * st;
                    if (denom > 1e-12) {
                        denom = invSpan / denom;
                        velocityX = (sw * stx - st * sx) * denom;
                        velocityY = (sw * sty - st * sy) * denom;
                    }
                }
            }
        }

        return {
            velocityX,
            velocityY,
            speed: Math.sqrt(velocityX * velocityX + velocityY * velocityY),
        };
    }

    private _hasRecentMotion(refT: number, refX: number, refY: number): boolean {
        const t = this._t;
        const x = this._x;
        const y = this._y;
        const head = this._head;
        const cutoff = refT - VELOCITY_HORIZON_MS;
        for (let i = this._size - 2; i >= 0; i--) {
            const idx = (head + i) & CAPACITY_MASK;
            if (t[idx] < cutoff) {
                break;
            }
            if (x[idx] !== refX || y[idx] !== refY) {
                return true;
            }
        }
        return false;
    }
}
