import { RecognizerEvent } from './event.ts';
import { Hammer } from './hammer.ts';
import { Manager } from './manager.ts';
import type { ManagerOptions } from './manager.ts';
import { Recognizer } from './recognizer.ts';
import { AttrRecognizer } from './recognizers/attribute.ts';
import { Pan } from './recognizers/pan.ts';
import { Pinch } from './recognizers/pinch.ts';
import { Press } from './recognizers/press.ts';
import { Rotate } from './recognizers/rotate.ts';
import { Swipe } from './recognizers/swipe.ts';
import { Tap } from './recognizers/tap.ts';

const HammerGlobal = Object.assign(
    function HammerGlobal(element: EventTarget, options?: ManagerOptions): Manager {
        return Hammer(element, options);
    },
    {
        VERSION: __PKG_VERSION__,
        Manager,
        RecognizerEvent,
        Recognizer,
        AttrRecognizer,
        Pan,
        Pinch,
        Press,
        Rotate,
        Swipe,
        Tap,
    },
);

const globalTarget = typeof window !== 'undefined'
    ? window
    : (typeof self !== 'undefined' ? self : null);

if (globalTarget) {
    try {
        (globalTarget as typeof globalThis & { Hammer?: typeof HammerGlobal }).Hammer = HammerGlobal;
    } catch {
        // Ignore non-writable or frozen global objects
    }
}
