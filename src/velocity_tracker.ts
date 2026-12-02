interface VelocityEstimate {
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
    private readonly t = new Float64Array(CAPACITY);
    private readonly x = new Float64Array(CAPACITY);
    private readonly y = new Float64Array(CAPACITY);
    private head = 0;
    private size = 0;
    private readonly estimate: VelocityEstimate = { velocityX: 0, velocityY: 0, speed: 0 };

    /**
     * Clear all recorded velocity samples.
     */
    reset(): void {
        this.head = 0;
        this.size = 0;
    }

    /**
     * Record a single `(timeStamp, x, y)` sample (ms and px), handling pauses,
     * backward clock jumps, sub-ms deduplication, and bounded ring-buffer recycling.
     */
    addSample(timeStamp: number, x: number, y: number): void {
        if (this.size > 0) {
            const lastIdx = (this.head + this.size - 1) & CAPACITY_MASK;
            const dt = timeStamp - this.t[lastIdx];
            if (dt > VELOCITY_ASSUME_STOPPED_MS) {
                this.reset();
            } else if (dt < 0) {
                return;
            } else if (dt < VELOCITY_MIN_SAMPLE_INTERVAL_MS) {
                if (dt === 0 || this.size > 1) {
                    this.x[lastIdx] = x;
                    this.y[lastIdx] = y;
                }
                return;
            }
        }

        let writeIdx: number;
        if (this.size < CAPACITY) {
            writeIdx = (this.head + this.size) & CAPACITY_MASK;
            this.size++;
        } else {
            writeIdx = this.head;
            this.head = (this.head + 1) & CAPACITY_MASK;
        }
        this.t[writeIdx] = timeStamp;
        this.x[writeIdx] = x;
        this.y[writeIdx] = y;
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
            const pe = srcEvent as PointerEvent;
            const coalesced = pe.getCoalescedEvents?.();
            if (coalesced && coalesced.length > 1) {
                let latestT = this.size > 0 ? this.t[(this.head + this.size - 1) & CAPACITY_MASK] : -Infinity;
                let lastRecordedT = -1;
                let lastRecordedX = 0;
                let lastRecordedY = 0;

                for (const c of coalesced) {
                    const cTime = c.timeStamp;
                    if (
                        cTime > 0 &&
                        (timeStamp - cTime) >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
                        (timeStamp - cTime) <= VELOCITY_HORIZON_MS &&
                        (cTime - latestT) >= VELOCITY_MIN_COALESCED_INTERVAL_MS
                    ) {
                        const cx = x + (c.clientX - pe.clientX);
                        const cy = y + (c.clientY - pe.clientY);
                        this.addSample(cTime, cx, cy);
                        latestT = cTime;
                        lastRecordedT = cTime;
                        lastRecordedX = cx;
                        lastRecordedY = cy;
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
        this.addSample(timeStamp, x, y);
    }

    /**
     * Handle a pointer-end sample with liftoff peel-off protection:
     * clears stale velocity after a pause, ignores peel-off shift when prior motion exists,
     * and records 1-frame or stationary-then-flick liftoffs.
     */
    endSample(timeStamp: number, x: number, y: number): void {
        if (this.size === 0) {
            return;
        }
        const lastIdx = (this.head + this.size - 1) & CAPACITY_MASK;
        const lastT = this.t[lastIdx];
        const lastX = this.x[lastIdx];
        const lastY = this.y[lastIdx];
        const dt = timeStamp - lastT;

        if (dt > VELOCITY_ASSUME_STOPPED_MS) {
            this.reset();
        } else if (
            dt >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
            (x !== lastX || y !== lastY) &&
            (this.size < 3 || !this.hasRecentMotion(lastT, lastX, lastY))
        ) {
            this.addSample(timeStamp, x, y);
        }
    }

    /**
     * Estimate current pointer velocity (px/ms) via recency-weighted linear regression
     * over samples within the 100ms horizon.
     */
    compute(): Readonly<VelocityEstimate> {
        const len = this.size;
        let velocityX = 0;
        let velocityY = 0;

        if (len >= 2) {
            const t = this.t;
            const x = this.x;
            const y = this.y;
            const head = this.head;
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
            const invSpan = 1 / (newestTime - t[oldestIdx]);
            if (len - startOffset === 2) {
                velocityX = (newestX - x[oldestIdx]) * invSpan;
                velocityY = (newestY - y[oldestIdx]) * invSpan;
            } else {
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

                const scale = invSpan / (sw * stt - st * st);
                velocityX = (sw * stx - st * sx) * scale;
                velocityY = (sw * sty - st * sy) * scale;
            }
        }

        const estimate = this.estimate;
        estimate.velocityX = velocityX;
        estimate.velocityY = velocityY;
        estimate.speed = Math.sqrt(velocityX * velocityX + velocityY * velocityY);
        return estimate;
    }

    private hasRecentMotion(refT: number, refX: number, refY: number): boolean {
        const t = this.t;
        const x = this.x;
        const y = this.y;
        const head = this.head;
        const cutoff = refT - VELOCITY_HORIZON_MS;
        for (let i = this.size - 2; i >= 0; i--) {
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
