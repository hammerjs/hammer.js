import { Hammer } from './hammer.ts';

const globalTarget = typeof window !== 'undefined'
    ? window
    : (typeof self !== 'undefined' ? self : null);

if (globalTarget) {
    try {
        (globalTarget as typeof globalThis & { Hammer?: typeof Hammer }).Hammer = Hammer;
    } catch {
        // Ignore non-writable or frozen global objects
    }
}
