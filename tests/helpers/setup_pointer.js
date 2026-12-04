import { afterEach } from 'vitest';
import { utils } from './utils.js';

utils.inputMode = 'pointer';

if (!window.Hammer) {
    await import('../build.js');
}

afterEach(() => {
    utils.cleanupHitAreas();
});
