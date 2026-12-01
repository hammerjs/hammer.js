import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Hammer } from '../../src/hammer.ts';
import { Manager } from '../../src/manager.ts';
import { Pan } from '../../src/recognizers/pan.ts';
import { cleanupHitAreas, createHitArea } from '../helpers/dom.ts';

interface PerfRow {
    scenario: string;
    usPerOp: number;
    msPerOp: number;
    frame120HzPct: string;
    opsPerSec: number;
}

const FRAME_BUDGET_120HZ_MS = 1000 / 120;

function makeTimedPointerEvent(
    type: 'pointerdown' | 'pointermove' | 'pointerup',
    pointerId: number,
    clientX: number,
    clientY: number,
    initialTime: number,
): PointerEvent & { setTime(t: number): void } {
    const ev = new PointerEvent(type, {
        pointerId,
        pointerType: 'touch',
        isPrimary: pointerId === 1,
        button: type === 'pointerdown' ? 0 : -1,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX,
        clientY,
        bubbles: true,
    }) as PointerEvent & { setTime(t: number): void };
    let ts = initialTime;
    Object.defineProperty(ev, 'timeStamp', {
        get: () => ts,
        configurable: true,
    });
    ev.setTime = (t: number) => {
        ts = t;
    };
    return ev;
}

function measure(
    scenario: string,
    iterations: number,
    warmup: number,
    fn: (i: number) => void,
): PerfRow {
    for (let i = 0; i < warmup; i++) {
        fn(i);
    }
    const t0 = performance.now();
    for (let i = 0; i < iterations; i++) {
        fn(warmup + i);
    }
    const elapsedMs = Math.max(0.001, performance.now() - t0);
    const msPerOp = elapsedMs / iterations;
    const usPerOp = msPerOp * 1000;
    return {
        scenario,
        usPerOp: Number(usPerOp.toFixed(2)),
        msPerOp: Number(msPerOp.toFixed(5)),
        frame120HzPct: `${((msPerOp / FRAME_BUDGET_120HZ_MS) * 100).toFixed(3)}%`,
        opsPerSec: Math.round(iterations / (elapsedMs / 1000)),
    };
}

function makeMovePool(id: number, baseX: number, baseY: number) {
    return Array.from({ length: 64 }, (_, i) =>
        makeTimedPointerEvent('pointermove', id, baseX + (i % 32), baseY + (i % 16), 100),
    );
}

function createDirectTarget(): EventTarget & { emit(ev: Event): void } {
    const listeners = new Map<string, (ev: Event) => void>();
    const target = {
        window: null as unknown,
        addEventListener(type: string, fn: EventListenerOrEventListenerObject) {
            if (typeof fn === 'function') {
                listeners.set(type, fn);
            }
        },
        removeEventListener(type: string) {
            listeners.delete(type);
        },
        dispatchEvent(ev: Event) {
            listeners.get(ev.type)?.(ev);
            return true;
        },
        emit(ev: Event) {
            listeners.get(ev.type)?.(ev);
        },
    };
    target.window = target;
    return target as unknown as EventTarget & { emit(ev: Event): void };
}

describe('Performance Metrics', () => {
    let el: HTMLDivElement;

    beforeEach(() => {
        el = createHitArea();
    });

    afterEach(() => {
        cleanupHitAreas();
    });

    it('measures and logs pointermove and lifecycle timings', () => {
        const MOVE_ITERS = 10_000;
        const WARMUP = 1_000;
        const rows: PerfRow[] = [];

        // 1. Lean Manager(Pan) 1-finger panmove (pure JS handler)
        {
            const input = createDirectTarget();
            const mc = new Manager(el, { inputTarget: input, recognizers: [new Pan({ threshold: 5 })] });
            let fired = 0;
            let sink = 0;
            mc.on('panmove', (ev) => {
                fired++;
                sink += ev.deltaX;
            });
            input.emit(makeTimedPointerEvent('pointerdown', 1, 10, 10, 1));
            input.emit(makeTimedPointerEvent('pointermove', 1, 30, 10, 17));
            const pool = makeMovePool(1, 30, 10);
            rows.push(measure('Manager(Pan) 1-finger panmove (JS)', MOVE_ITERS, WARMUP, (i) => {
                const ev = pool[i & 63];
                ev.setTime(100 + i * 8);
                input.emit(ev);
            }));
            expect(fired).toBe(MOVE_ITERS + WARMUP);
            expect(Number.isFinite(sink)).toBe(true);
            mc.destroy();
        }

        // 2. Default Hammer preset 1-finger panmove (pure JS handler)
        {
            const input = createDirectTarget();
            const mc = new Hammer(el, { inputTarget: input });
            let fired = 0;
            let sink = 0;
            mc.on('panmove', (ev) => {
                fired++;
                sink += ev.deltaX;
            });
            input.emit(makeTimedPointerEvent('pointerdown', 1, 10, 10, 1));
            input.emit(makeTimedPointerEvent('pointermove', 1, 30, 10, 17));
            const pool = makeMovePool(1, 30, 10);
            rows.push(measure('Hammer preset 1-finger panmove (JS)', MOVE_ITERS, WARMUP, (i) => {
                const ev = pool[i & 63];
                ev.setTime(100 + i * 8);
                input.emit(ev);
            }));
            expect(fired).toBe(MOVE_ITERS + WARMUP);
            expect(Number.isFinite(sink)).toBe(true);
            mc.destroy();
        }

        // 3. Default Hammer preset 1-finger panmove via DOM dispatchEvent
        {
            const mc = new Hammer(el);
            let fired = 0;
            let sink = 0;
            mc.on('panmove', (ev) => {
                fired++;
                sink += ev.deltaX;
            });
            el.dispatchEvent(makeTimedPointerEvent('pointerdown', 1, 10, 10, 1));
            window.dispatchEvent(makeTimedPointerEvent('pointermove', 1, 30, 10, 17));
            const pool = makeMovePool(1, 30, 10);
            rows.push(measure('Hammer preset 1-finger panmove (DOM+JS)', MOVE_ITERS, WARMUP, (i) => {
                const ev = pool[i & 63];
                ev.setTime(100 + i * 8);
                window.dispatchEvent(ev);
            }));
            expect(fired).toBe(MOVE_ITERS + WARMUP);
            expect(Number.isFinite(sink)).toBe(true);
            mc.destroy();
        }

        // 4. Default Hammer preset 1-finger panmove with no listeners (unobserved fast path)
        {
            const input = createDirectTarget();
            const mc = new Hammer(el, { inputTarget: input });
            input.emit(makeTimedPointerEvent('pointerdown', 1, 10, 10, 1));
            input.emit(makeTimedPointerEvent('pointermove', 1, 30, 10, 17));
            const pool = makeMovePool(1, 30, 10);
            rows.push(measure('Hammer preset 1-finger move (no listeners)', MOVE_ITERS, WARMUP, (i) => {
                const ev = pool[i & 63];
                ev.setTime(100 + i * 8);
                input.emit(ev);
            }));
            mc.destroy();
        }

        // 5. Default Hammer preset 2-finger simultaneous pinchmove + rotatemove (JS)
        {
            const input = createDirectTarget();
            const mc = new Hammer(el, { inputTarget: input });
            mc.get('pinch')?.set({ enable: true });
            mc.get('rotate')?.set({ enable: true });
            let fired = 0;
            let sink = 0;
            mc.on('pinchmove', (ev) => {
                fired++;
                sink += ev.scale;
            });
            mc.on('rotatemove', (ev) => {
                fired++;
                sink += ev.rotation;
            });
            input.emit(makeTimedPointerEvent('pointerdown', 1, 100, 100, 1));
            input.emit(makeTimedPointerEvent('pointerdown', 2, 200, 100, 2));
            input.emit(makeTimedPointerEvent('pointermove', 2, 220, 120, 17));
            const pool = makeMovePool(2, 200, 100);
            rows.push(measure('Hammer (pinch+rotate) 2-finger move (JS)', MOVE_ITERS, WARMUP, (i) => {
                const ev = pool[i & 63];
                ev.setTime(100 + i * 8);
                input.emit(ev);
            }));
            expect(fired).toBe((MOVE_ITERS + WARMUP) * 2);
            expect(Number.isFinite(sink)).toBe(true);
            mc.destroy();
        }

        // 6. Hammer construct + destroy lifecycle
        rows.push(measure('Hammer new + destroy cycle', 500, 50, () => {
            const mc = new Hammer(el);
            mc.destroy();
        }));

        const lines = [
            '\nHammer.js Performance Metrics:',
            ...rows.map((r) =>
                `  ${r.scenario.padEnd(44)} ${r.usPerOp.toFixed(2).padStart(7)} µs (${r.msPerOp.toFixed(5)} ms) | ${r.frame120HzPct.padStart(7)} of 120Hz frame | ${r.opsPerSec.toLocaleString()} ops/s`,
            ),
        ];
        console.info(lines.join('\n'));

        expect(rows).toHaveLength(6);
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            expect(row.usPerOp).toBeGreaterThan(0);
            if (i < 5) {
                // Generous sanity ceiling (< 5% of 120Hz frame ≈ 416 µs/op) to catch catastrophic regressions without CI flake
                expect(row.msPerOp).toBeLessThan(FRAME_BUDGET_120HZ_MS * 0.05);
            } else {
                // Construct + destroy cycle (< 10 ms/op)
                expect(row.msPerOp).toBeLessThan(10);
            }
        }
    });
});
