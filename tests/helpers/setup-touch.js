import { afterEach } from 'vitest';
import { utils } from './utils.js';

if (typeof window.PointerEvent !== 'undefined') {
    delete window.PointerEvent;
}
if (typeof window.MSPointerEvent !== 'undefined') {
    delete window.MSPointerEvent;
}
if (!('ontouchstart' in window)) {
    window.ontouchstart = null;
}

utils.inputMode = 'touch';

if (!window.Hammer) {
    await import('../build.js');
}

afterEach(() => {
    utils.cleanupHitAreas();
});
