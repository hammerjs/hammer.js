import type { Parameters as FcParameters } from 'fast-check';

declare const __FUZZ_RUNS__: number;
declare const __FUZZ_CDP_RUNS__: number;
declare const __FUZZ_SEED__: number | null;

/**
 * Resolve the effective run count for a fuzz property from env overrides (`FUZZ_RUNS` / `FUZZ_CDP_RUNS`).
 */
export function resolveFuzzRuns(defaultRuns: number, cdp = false): number {
    const override = cdp ? __FUZZ_CDP_RUNS__ : __FUZZ_RUNS__;
    return override > 0 ? override : defaultRuns;
}

/**
 * Compute a scaled Vitest test timeout for real-time CDP fuzz properties so high `FUZZ_CDP_RUNS`
 * runs (`test:fuzz` / `test:fuzz:cdp`) never trip hardcoded 30s limits.
 */
export function cdpTimeout(defaultRuns: number, msPerRun = 1_200): number {
    return Math.max(30_000, resolveFuzzRuns(defaultRuns, true) * msPerRun);
}

/**
 * Resolve `fast-check` execution options from Vite `define` env overrides
 * (`FUZZ_RUNS`, `FUZZ_CDP_RUNS`, `FUZZ_SEED`).
 */
export function fuzzOptions<T = unknown>(
    defaultRuns: number,
    opts?: { cdp?: boolean; seedOffset?: number; maxSkipsPerRun?: number },
): FcParameters<T> {
    const numRuns = resolveFuzzRuns(defaultRuns, opts?.cdp);
    const params: FcParameters<T> = { numRuns };
    if (__FUZZ_SEED__ !== null && Number.isFinite(__FUZZ_SEED__)) {
        params.seed = __FUZZ_SEED__ + (opts?.seedOffset ?? 0);
    }
    if (opts?.maxSkipsPerRun !== undefined) {
        params.maxSkipsPerRun = opts.maxSkipsPerRun;
    }
    return params;
}
