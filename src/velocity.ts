import { INPUT_CANCEL, INPUT_END, INPUT_MOVE } from './constants.ts';
import type { PointerFrame } from './pointer.ts';

export type VelocityInput = Pick<
    PointerFrame,
    'eventType' | 'deltaX' | 'deltaY' | 'timeStamp' | 'pointers' | 'srcEvent'
>;

export interface VelocityEstimate {
    /** Horizontal velocity in `px/ms` (signed). */
    velocityX: number;
    /** Vertical velocity in `px/ms` (signed). */
    velocityY: number;
    /** Unsigned speed (`Math.hypot(velocityX, velocityY)`) in `px/ms`. */
    speed: number;
}

interface VelocitySample {
    t: number;
    x: number;
    y: number;
}

const VELOCITY_HISTORY_CAPACITY = 32;
const VELOCITY_HORIZON_MS = 100;
const VELOCITY_ASSUME_STOPPED_MS = 40;
const VELOCITY_MIN_COALESCED_INTERVAL_MS = 4;
const VELOCITY_MIN_SAMPLE_INTERVAL_MS = 1;

/**
 * Fixed-capacity O(1) circular buffer for `VelocitySample` records.
 * Reuses allocated sample objects in place to avoid GC churn on pointer move hot paths.
 */
export class SampleRingBuffer {
    readonly capacity: number;
    private readonly _slots: VelocitySample[] = [];
    private _head = 0;
    private _size = 0;

    constructor(capacity: number = VELOCITY_HISTORY_CAPACITY) {
        this.capacity = Math.max(1, capacity);
    }

    get length(): number {
        return this._size;
    }

    get latest(): VelocitySample | undefined {
        return this._size > 0
            ? this._slots[(this._head + this._size - 1) % this.capacity]
            : undefined;
    }

    at(index: number): VelocitySample {
        return this._slots[(this._head + index) % this.capacity];
    }

    push(t: number, x: number, y: number): void {
        let writeIdx: number;
        if (this._size < this.capacity) {
            writeIdx = (this._head + this._size) % this.capacity;
            this._size++;
        } else {
            writeIdx = this._head;
            this._head = (this._head + 1) % this.capacity;
        }

        const slot = this._slots[writeIdx];
        if (slot) {
            slot.t = t;
            slot.x = x;
            slot.y = y;
        } else {
            this._slots[writeIdx] = { t, x, y };
        }
    }

    clear(): void {
        this._head = 0;
        this._size = 0;
    }
}

function hasSampleMotion(buffer: SampleRingBuffer, ref: VelocitySample): boolean {
    const cutoff = ref.t - VELOCITY_HORIZON_MS;
    for (let i = buffer.length - 2; i >= 0; i--) {
        const sample = buffer.at(i);
        if (sample.t < cutoff) {
            break;
        }
        if (sample.x !== ref.x || sample.y !== ref.y) {
            return true;
        }
    }
    return false;
}

/**
 * Tracks a rolling window of pointer samples and computes recency-weighted
 * 1st-order least-squares (LSQ1) velocity in px/ms.
 */
export class VelocityTracker {
    /** @internal */
    readonly _buffer = new SampleRingBuffer(VELOCITY_HISTORY_CAPACITY);

    /**
     * Clear all recorded velocity samples.
     */
    reset(): void {
        this._buffer.clear();
    }

    /**
     * Record a single `(timeStamp, x, y)` sample (ms and px), handling pauses,
     * backward clock jumps, sub-ms deduplication, and bounded ring-buffer recycling.
     */
    addSample(timeStamp: number, x: number, y: number): void {
        if (!Number.isFinite(timeStamp) || !Number.isFinite(x) || !Number.isFinite(y)) {
            return;
        }

        const buffer = this._buffer;
        const lastSample = buffer.latest;
        if (lastSample) {
            const dt = timeStamp - lastSample.t;
            if (dt > VELOCITY_ASSUME_STOPPED_MS || dt < -VELOCITY_HORIZON_MS) {
                buffer.clear();
            } else if (dt < 0) {
                return;
            } else if (dt < VELOCITY_MIN_SAMPLE_INTERVAL_MS) {
                lastSample.x = x;
                lastSample.y = y;
                return;
            }
        }

        buffer.push(timeStamp, x, y);
    }

    /**
     * Ingest a normalized `PointerFrame` frame, including coalesced sub-frame
     * `PointerEvent`s and `INPUT_END` liftoff peel-off protection.
     */
    addInput(input: VelocityInput, prevInput?: PointerFrame | null): void {
        const { eventType, deltaX: x, deltaY: y } = input;
        if (eventType === INPUT_CANCEL) {
            this.reset();
            return;
        }

        const { srcEvent } = input;
        const timeStamp = srcEvent.timeStamp > 0 ? srcEvent.timeStamp : input.timeStamp;

        if (eventType === INPUT_END) {
            const buffer = this._buffer;
            const lastSample = buffer.latest;
            if (lastSample) {
                const dt = timeStamp - lastSample.t;
                if (dt > VELOCITY_ASSUME_STOPPED_MS || dt < -VELOCITY_HORIZON_MS) {
                    buffer.clear();
                } else if (
                    dt >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
                    (x !== lastSample.x || y !== lastSample.y) &&
                    (buffer.length < 3 || !hasSampleMotion(buffer, lastSample))
                ) {
                    this.addSample(timeStamp, x, y);
                }
            }
            return;
        }

        const capturedByCoalesced = eventType === INPUT_MOVE &&
            !(prevInput && (prevInput.eventType & (INPUT_END | INPUT_CANCEL))) &&
            this.ingestCoalescedSamples(input, srcEvent, timeStamp, x, y);
        if (!capturedByCoalesced) {
            this.addSample(timeStamp, x, y);
        }
    }

    /**
     * Estimate current pointer velocity (px/ms) via recency-weighted linear regression
     * over samples within the 100ms horizon.
     */
    compute(): VelocityEstimate {
        const buffer = this._buffer;
        const len = buffer.length;
        let velocityX = 0;
        let velocityY = 0;

        if (len >= 2) {
            const newest = buffer.at(len - 1);
            const newestTime = newest.t;
            let startIdx = len - 1;
            while (startIdx > 0 && (newestTime - buffer.at(startIdx - 1).t) <= VELOCITY_HORIZON_MS) {
                startIdx--;
            }

            const oldest = buffer.at(startIdx);
            const span = newestTime - oldest.t;
            if (span > 0) {
                const invSpan = 1 / span;
                velocityX = (newest.x - oldest.x) * invSpan;
                velocityY = (newest.y - oldest.y) * invSpan;

                if (len - startIdx > 2) {
                    let sw = 1;
                    let st = 0;
                    let stt = 0;
                    let sx = 0;
                    let stx = 0;
                    let sy = 0;
                    let sty = 0;

                    for (let i = startIdx; i < len - 1; i++) {
                        const s = buffer.at(i);
                        const tau = (s.t - newestTime) * invSpan;
                        const u = 1 + tau;
                        const w = 0.1 + 0.9 * u * u;
                        const wt = w * tau;
                        const dx = s.x - newest.x;
                        const dy = s.y - newest.y;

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
    private ingestCoalescedSamples(
        input: VelocityInput,
        srcEvent: PointerEvent | FocusEvent,
        timeStamp: number,
        x: number,
        y: number,
    ): boolean {
        // getCoalescedEvents() landed in Safari 18.2 (Baseline Newly available), so keep the runtime guard
        if (
            input.pointers.length !== 1 ||
            !(srcEvent.timeStamp > 0) ||
            !('getCoalescedEvents' in srcEvent) || typeof srcEvent.getCoalescedEvents !== 'function'
        ) {
            return false;
        }

        const coalesced = srcEvent.getCoalescedEvents();
        if (!coalesced || coalesced.length <= 1) {
            return false;
        }

        const buffer = this._buffer;
        let lastRecordedT = -1;
        let lastRecordedX = 0;
        let lastRecordedY = 0;

        for (const c of coalesced) {
            const cTime = c.timeStamp;
            const latest = buffer.latest;
            if (
                cTime > 0 &&
                (timeStamp - cTime) >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
                (timeStamp - cTime) <= VELOCITY_HORIZON_MS &&
                (!latest || (cTime - latest.t) >= VELOCITY_MIN_COALESCED_INTERVAL_MS)
            ) {
                const cx = x + (c.clientX - srcEvent.clientX);
                const cy = y + (c.clientY - srcEvent.clientY);
                this.addSample(cTime, cx, cy);
                lastRecordedT = cTime;
                lastRecordedX = cx;
                lastRecordedY = cy;
            }
        }

        return lastRecordedT !== -1 && lastRecordedX === x && lastRecordedY === y &&
            (timeStamp - lastRecordedT) <= VELOCITY_ASSUME_STOPPED_MS;
    }
}
