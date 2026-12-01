import { Manager } from './manager.ts';
import type { ManagerOptions } from './manager.ts';
import type { Recognizer } from './recognizer.ts';
import { Pan } from './recognizers/pan.ts';
import { Pinch } from './recognizers/pinch.ts';
import { Press } from './recognizers/press.ts';
import { Rotate } from './recognizers/rotate.ts';
import { Swipe } from './recognizers/swipe.ts';
import { Tap } from './recognizers/tap.ts';

function createDefaultRecognizers(): Recognizer[] {
    const rotate = new Rotate({ enable: false });
    const pinch = new Pinch({ enable: false });
    const swipe = new Swipe({ direction: 'horizontal' });
    const pan = new Pan({ direction: 'horizontal' });
    const tap = new Tap();
    const doubletap = new Tap({ event: 'doubletap', taps: 2 });
    const press = new Press();

    pinch.recognizeWith(rotate);
    pan.recognizeWith(swipe);
    doubletap.recognizeWith(tap);

    return [rotate, pinch, swipe, pan, doubletap, tap, press];
}

/**
 * `Manager` pre-configured with the default gesture preset
 * (`Rotate`, `Pinch`, `Swipe`, `Pan`, `doubletap`, `Tap`, `Press`).
 * By default, `Rotate` and `Pinch` are disabled (`enable: false`) and
 * `Pan` and `Swipe` are configured for `'horizontal'` movement so vertical page scrolling remains native.
 */
export class Hammer extends Manager {
    constructor(element: EventTarget, options?: ManagerOptions) {
        const opts: ManagerOptions = options?.recognizers === undefined
            ? { ...options, recognizers: createDefaultRecognizers() }
            : options;
        super(element, opts);
    }
}
