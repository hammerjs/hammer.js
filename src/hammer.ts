import { Manager } from './manager.ts';
import type { ManagerOptions } from './manager.ts';
import type { Recognizer } from './recognizer.ts';
import { Pan } from './recognizers/pan.ts';
import { Pinch } from './recognizers/pinch.ts';
import { Press } from './recognizers/press.ts';
import { Rotate } from './recognizers/rotate.ts';
import { Swipe } from './recognizers/swipe.ts';
import { Tap } from './recognizers/tap.ts';

export interface HammerFactory {
    (element: EventTarget, options?: ManagerOptions): Manager;
    new (element: EventTarget, options?: ManagerOptions): Manager;
}

/**
 * Instance type returned by `new Hammer(element, options)` (alias of `Manager`).
 */
export type Hammer = Manager;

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
 * Create a `Manager` pre-configured with the default gesture preset
 * (`Rotate`, `Pinch`, `Swipe`, `Pan`, `Tap`, `doubletap`, `Press`).
 * Callable both with and without `new`.
 */
export const Hammer: HammerFactory = (function (
    element: EventTarget,
    options?: ManagerOptions,
): Manager {
    const opts: ManagerOptions = options ? { ...options } : {};
    if (opts.recognizers === undefined) {
        opts.recognizers = createDefaultRecognizers();
    }
    return new Manager(element, opts);
}) as unknown as HammerFactory;
