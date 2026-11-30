import { RecognizerEvent } from './event.ts';
import { Hammer } from './hammer.ts';
import { Manager } from './manager.ts';
import { Recognizer } from './recognizer.ts';
import { AttrRecognizer } from './recognizers/attribute.ts';
import { Pan } from './recognizers/pan.ts';
import { Pinch } from './recognizers/pinch.ts';
import { Press } from './recognizers/press.ts';
import { Rotate } from './recognizers/rotate.ts';
import { Swipe } from './recognizers/swipe.ts';
import { Tap } from './recognizers/tap.ts';

class HammerGlobal extends Hammer {
    static VERSION = __PKG_VERSION__;
    static Manager = Manager;
    static RecognizerEvent = RecognizerEvent;
    static Recognizer = Recognizer;
    static AttrRecognizer = AttrRecognizer;
    static Pan = Pan;
    static Pinch = Pinch;
    static Press = Press;
    static Rotate = Rotate;
    static Swipe = Swipe;
    static Tap = Tap;
}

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
