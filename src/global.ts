import { Hammer } from './hammer.ts';
import { Manager } from './manager.ts';
import { defaultPointerFilter } from './pointer_tracker.ts';
import { Recognizer } from './recognizer.ts';
import { SimpleRecognizer } from './recognizers/simple.ts';
import { Pan } from './recognizers/pan.ts';
import { Pinch } from './recognizers/pinch.ts';
import { Press } from './recognizers/press.ts';
import { QuickScale } from './recognizers/quick_scale.ts';
import { Rotate } from './recognizers/rotate.ts';
import { Swipe } from './recognizers/swipe.ts';
import { Tap } from './recognizers/tap.ts';

class HammerGlobal extends Hammer {
    static VERSION = __PKG_VERSION__;
    static Manager = Manager;
    static defaultPointerFilter = defaultPointerFilter;
    static Recognizer = Recognizer;
    static SimpleRecognizer = SimpleRecognizer;
    static Pan = Pan;
    static Pinch = Pinch;
    static Press = Press;
    static QuickScale = QuickScale;
    static Rotate = Rotate;
    static Swipe = Swipe;
    static Tap = Tap;
}

if (typeof window !== 'undefined') {
    (window as Window & { Hammer?: typeof HammerGlobal }).Hammer = HammerGlobal;
}
