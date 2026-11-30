export interface VelocityEstimate {
    /** Horizontal velocity in `px/ms` (signed). */
    velocityX: number;
    /** Vertical velocity in `px/ms` (signed). */
    velocityY: number;
    /** Unsigned speed (`Math.hypot(velocityX, velocityY)`) in `px/ms`. */
    speed: number;
}

export const VELOCITY_HORIZON_MS = 100;
export const VELOCITY_ASSUME_STOPPED_MS = 40;
export const VELOCITY_MIN_COALESCED_INTERVAL_MS = 4;
export const VELOCITY_MIN_SAMPLE_INTERVAL_MS = 1;

const VELOCITY_HISTORY_CAPACITY = 32;

/**
 * Tracks a bounded rolling window of `(timeStamp, x, y)` samples in flat typed arrays
 * and computes recency-weighted 1st-order least-squares (LSQ1) velocity in `px/ms`.
 */
export class VelocityTracker {
    private readonly _t = new Float64Array(VELOCITY_HISTORY_CAPACITY);
    private readonly _x = new Float64Array(VELOCITY_HISTORY_CAPACITY);
    private readonly _y = new Float64Array(VELOCITY_HISTORY_CAPACITY);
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
        return this._size > 0
            ? this._t[(this._head + this._size - 1) % VELOCITY_HISTORY_CAPACITY]
            : undefined;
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
            const lastIdx = (this._head + this._size - 1) % VELOCITY_HISTORY_CAPACITY;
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
        if (this._size < VELOCITY_HISTORY_CAPACITY) {
            writeIdx = (this._head + this._size) % VELOCITY_HISTORY_CAPACITY;
            this._size++;
        } else {
            writeIdx = this._head;
            this._head = (this._head + 1) % VELOCITY_HISTORY_CAPACITY;
        }
        this._t[writeIdx] = timeStamp;
        this._x[writeIdx] = x;
        this._y[writeIdx] = y;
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
        const lastIdx = (this._head + this._size - 1) % VELOCITY_HISTORY_CAPACITY;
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
            const { _t, _x, _y, _head } = this;
            const newestIdx = (_head + len - 1) % VELOCITY_HISTORY_CAPACITY;
            const newestTime = _t[newestIdx];
            const newestX = _x[newestIdx];
            const newestY = _y[newestIdx];

            let startOffset = len - 1;
            while (
                startOffset > 0 &&
                (newestTime - _t[(_head + startOffset - 1) % VELOCITY_HISTORY_CAPACITY]) <= VELOCITY_HORIZON_MS
            ) {
                startOffset--;
            }

            const oldestIdx = (_head + startOffset) % VELOCITY_HISTORY_CAPACITY;
            const span = newestTime - _t[oldestIdx];
            if (span > 0) {
                const invSpan = 1 / span;
                velocityX = (newestX - _x[oldestIdx]) * invSpan;
                velocityY = (newestY - _y[oldestIdx]) * invSpan;

                if (len - startOffset > 2) {
                    let sw = 1;
                    let st = 0;
                    let stt = 0;
                    let sx = 0;
                    let stx = 0;
                    let sy = 0;
                    let sty = 0;

                    for (let i = startOffset; i < len - 1; i++) {
                        const idx = (_head + i) % VELOCITY_HISTORY_CAPACITY;
                        const tau = (_t[idx] - newestTime) * invSpan;
                        const u = 1 + tau;
                        const w = 0.1 + 0.9 * u * u;
                        const wt = w * tau;
                        const dx = _x[idx] - newestX;
                        const dy = _y[idx] - newestY;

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
            speed: Math.hypot(velocityX, velocityY),
        };
    }

    /** @internal */
    private _hasRecentMotion(refT: number, refX: number, refY: number): boolean {
        const { _t, _x, _y, _head } = this;
        const cutoff = refT - VELOCITY_HORIZON_MS;
        for (let i = this._size - 2; i >= 0; i--) {
            const idx = (_head + i) % VELOCITY_HISTORY_CAPACITY;
            if (_t[idx] < cutoff) {
                break;
            }
            if (_x[idx] !== refX || _y[idx] !== refY) {
                return true;
            }
        }
        return false;
    }
}
