import { INPUT_CANCEL, INPUT_END, INPUT_MOVE } from './constants.ts';
import type { HammerInput, HammerSrcEvent, VelocityEstimate, VelocitySample } from './types.ts';

const VELOCITY_HISTORY_CAPACITY = 32;
const VELOCITY_HORIZON_MS = 100;
const VELOCITY_ASSUME_STOPPED_MS = 40;
const VELOCITY_MIN_COALESCED_INTERVAL_MS = 4;
const VELOCITY_MIN_SAMPLE_INTERVAL_MS = 1;

function hasSampleMotion(samples: VelocitySample[], ref: VelocitySample): boolean {
    for (let i = 0; i < samples.length - 1; i++) {
        if (samples[i].x !== ref.x || samples[i].y !== ref.y) {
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
    samples: VelocitySample[] = [];

    /**
     * Clear all recorded velocity samples.
     */
    reset(): void {
        this.samples.length = 0;
    }

    /**
     * Record a single `(timeStamp, x, y)` sample (ms and px), handling pauses,
     * backward clock jumps, sub-ms deduplication, and bounded buffer recycling.
     */
    addSample(timeStamp: number, x: number, y: number): void {
        if (!Number.isFinite(timeStamp) || !Number.isFinite(x) || !Number.isFinite(y)) {
            return;
        }

        const { samples } = this;
        if (samples.length > 0) {
            const lastSample = samples[samples.length - 1];
            const dt = timeStamp - lastSample.t;
            if (dt > VELOCITY_ASSUME_STOPPED_MS || dt < -VELOCITY_HORIZON_MS) {
                samples.length = 0;
            } else if (dt < 0) {
                return;
            } else if (dt < VELOCITY_MIN_SAMPLE_INTERVAL_MS) {
                lastSample.x = x;
                lastSample.y = y;
                return;
            }
        }

        if (samples.length >= VELOCITY_HISTORY_CAPACITY) {
            const recycled = samples.shift()!;
            recycled.t = timeStamp;
            recycled.x = x;
            recycled.y = y;
            samples.push(recycled);
        } else {
            samples.push({ t: timeStamp, x, y });
        }
    }

    /**
     * Ingest a normalized `HammerInput` frame, including coalesced sub-frame
     * `PointerEvent`s and `INPUT_END` liftoff peel-off protection.
     */
    addInput(input: HammerInput, prevInput?: HammerInput | null): void {
        const { eventType, deltaX: x, deltaY: y } = input;
        if (eventType === INPUT_CANCEL) {
            this.reset();
            return;
        }

        const srcEvent = input.srcEvent as HammerSrcEvent;
        const timeStamp = (Number.isFinite(srcEvent.timeStamp) && (srcEvent.timeStamp as number) > 0)
            ? (srcEvent.timeStamp as number)
            : input.timeStamp;
        const hasFiniteSample = Number.isFinite(timeStamp) && Number.isFinite(x) && Number.isFinite(y);

        if (eventType === INPUT_END) {
            const { samples } = this;
            if (samples.length > 0 && hasFiniteSample) {
                const lastSample = samples[samples.length - 1];
                const dt = timeStamp - lastSample.t;
                if (dt > VELOCITY_ASSUME_STOPPED_MS || dt < -VELOCITY_HORIZON_MS) {
                    samples.length = 0;
                } else if (
                    dt >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
                    (x !== lastSample.x || y !== lastSample.y) &&
                    (samples.length < 3 || !hasSampleMotion(samples, lastSample))
                ) {
                    this.addSample(timeStamp, x, y);
                }
            }
            return;
        }

        const capturedByCoalesced = eventType === INPUT_MOVE &&
            !(prevInput && (prevInput.eventType & (INPUT_END | INPUT_CANCEL))) &&
            this.ingestCoalescedSamples(input, srcEvent, timeStamp, x, y);
        if (!capturedByCoalesced && hasFiniteSample) {
            this.addSample(timeStamp, x, y);
        }
    }

    /**
     * Estimate current pointer velocity (px/ms) via recency-weighted linear regression
     * over samples within the 100ms horizon.
     */
    compute(): VelocityEstimate {
        const { samples } = this;
        const len = samples.length;
        let velocityX = 0;
        let velocityY = 0;

        if (len >= 2) {
            const newest = samples[len - 1];
            const newestTime = newest.t;
            let startIdx = len - 1;
            while (startIdx > 0 && (newestTime - samples[startIdx - 1].t) <= VELOCITY_HORIZON_MS) {
                startIdx--;
            }

            const oldest = samples[startIdx];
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
                        const s = samples[i];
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
            velocity: (Math.abs(velocityX) > Math.abs(velocityY)) ? velocityX : velocityY,
        };
    }

    private ingestCoalescedSamples(
        input: HammerInput,
        srcEvent: HammerSrcEvent,
        timeStamp: number,
        x: number,
        y: number,
    ): boolean {
        // getCoalescedEvents() landed in Safari 18.2 (Baseline Newly available), so keep the runtime guard
        if (
            input.pointers.length !== 1 ||
            !Number.isFinite(srcEvent.timeStamp) || !((srcEvent.timeStamp as number) > 0) ||
            !srcEvent.getCoalescedEvents ||
            !Number.isFinite(srcEvent.clientX) || !Number.isFinite(srcEvent.clientY) ||
            !Number.isFinite(x) || !Number.isFinite(y)
        ) {
            return false;
        }

        const coalesced = srcEvent.getCoalescedEvents();
        if (!coalesced || coalesced.length <= 1) {
            return false;
        }

        const { samples } = this;
        let lastRecordedT = -1;
        let lastRecordedX = 0;
        let lastRecordedY = 0;

        for (const c of coalesced) {
            const cTime = c.timeStamp;
            if (
                Number.isFinite(cTime) && cTime > 0 &&
                (timeStamp - cTime) >= VELOCITY_MIN_SAMPLE_INTERVAL_MS &&
                (timeStamp - cTime) <= VELOCITY_HORIZON_MS &&
                Number.isFinite(c.clientX) && Number.isFinite(c.clientY) &&
                (samples.length === 0 || (cTime - samples[samples.length - 1].t) >= VELOCITY_MIN_COALESCED_INTERVAL_MS)
            ) {
                const cx = x + (c.clientX - (srcEvent.clientX as number));
                const cy = y + (c.clientY - (srcEvent.clientY as number));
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
