import {
    DIRECTION_ALL,
    DIRECTION_DOWN,
    DIRECTION_HORIZONTAL,
    DIRECTION_LEFT,
    DIRECTION_NONE,
    DIRECTION_RIGHT,
    DIRECTION_UP,
    DIRECTION_VERTICAL,
    INPUT_CANCEL,
    INPUT_END,
    INPUT_MOVE,
    INPUT_START,
    STATE_BEGAN,
    STATE_CANCELLED,
    STATE_CHANGED,
    STATE_ENDED,
    STATE_FAILED,
    STATE_POSSIBLE,
    STATE_RECOGNIZED,
} from './constants.ts';
import { HAMMER_DEFAULTS } from './defaults.ts';
import type { HammerDefaults } from './defaults.ts';
import { RecognizerEvent } from './event.ts';
import { Manager } from './manager.ts';
import type { ManagerOptions } from './manager.ts';
import { PointerTracker } from './pointer.ts';
import { Recognizer } from './recognizer.ts';
import type { RecognizerTuple } from './recognizer.ts';
import { AttrRecognizer } from './recognizers/attribute.ts';
import { PanRecognizer } from './recognizers/pan.ts';
import { PinchRecognizer } from './recognizers/pinch.ts';
import { PressRecognizer } from './recognizers/press.ts';
import { RotateRecognizer } from './recognizers/rotate.ts';
import { SwipeRecognizer } from './recognizers/swipe.ts';
import { TapRecognizer } from './recognizers/tap.ts';
import { GestureSession } from './session.ts';
import { TouchAction } from './touchaction.ts';
import { VelocityTracker } from './velocity.ts';

export type HammerOptions = ManagerOptions;

export interface HammerStatic {
    (element: EventTarget, options?: HammerOptions): Manager;
    new (element: EventTarget, options?: HammerOptions): Manager;

    VERSION: string;
    defaults: HammerDefaults;

    INPUT_START: number;
    INPUT_MOVE: number;
    INPUT_END: number;
    INPUT_CANCEL: number;

    STATE_POSSIBLE: number;
    STATE_BEGAN: number;
    STATE_CHANGED: number;
    STATE_ENDED: number;
    STATE_RECOGNIZED: number;
    STATE_CANCELLED: number;
    STATE_FAILED: number;

    DIRECTION_NONE: number;
    DIRECTION_LEFT: number;
    DIRECTION_RIGHT: number;
    DIRECTION_UP: number;
    DIRECTION_DOWN: number;
    DIRECTION_HORIZONTAL: number;
    DIRECTION_VERTICAL: number;
    DIRECTION_ALL: number;

    Manager: typeof Manager;
    GestureSession: typeof GestureSession;
    RecognizerEvent: typeof RecognizerEvent;
    PointerTracker: typeof PointerTracker;
    TouchAction: typeof TouchAction;
    VelocityTracker: typeof VelocityTracker;

    Recognizer: typeof Recognizer;
    AttrRecognizer: typeof AttrRecognizer;
    Tap: typeof TapRecognizer;
    Pan: typeof PanRecognizer;
    Swipe: typeof SwipeRecognizer;
    Pinch: typeof PinchRecognizer;
    Rotate: typeof RotateRecognizer;
    Press: typeof PressRecognizer;
}

function createHammer(): HammerStatic {
    const preset: RecognizerTuple[] = [
        // RecognizerClass, options, [recognizeWith, ...], [requireFailure, ...]
        [RotateRecognizer, { enable: false }],
        [PinchRecognizer, { enable: false }, ['rotate']],
        [SwipeRecognizer, { direction: DIRECTION_HORIZONTAL }],
        [PanRecognizer, { direction: DIRECTION_HORIZONTAL }, ['swipe']],
        [TapRecognizer],
        [TapRecognizer, { event: 'doubletap', taps: 2 }, ['tap']],
        [PressRecognizer],
    ];

    HAMMER_DEFAULTS.preset = preset;

    const HammerFn = function HammerCtor(element: EventTarget, options?: HammerOptions): Manager {
        const opts: HammerOptions = { ...options };
        if (opts.recognizers === undefined) {
            opts.recognizers = HammerFn.defaults.preset;
        }
        return new Manager(element, opts);
    } as unknown as HammerStatic;

    return Object.assign(HammerFn, {
        VERSION: __PKG_VERSION__,
        defaults: HAMMER_DEFAULTS,

        INPUT_START,
        INPUT_MOVE,
        INPUT_END,
        INPUT_CANCEL,

        STATE_POSSIBLE,
        STATE_BEGAN,
        STATE_CHANGED,
        STATE_ENDED,
        STATE_RECOGNIZED,
        STATE_CANCELLED,
        STATE_FAILED,

        DIRECTION_NONE,
        DIRECTION_LEFT,
        DIRECTION_RIGHT,
        DIRECTION_UP,
        DIRECTION_DOWN,
        DIRECTION_HORIZONTAL,
        DIRECTION_VERTICAL,
        DIRECTION_ALL,

        Manager,
        GestureSession,
        RecognizerEvent,
        PointerTracker,
        TouchAction,
        VelocityTracker,

        Recognizer,
        AttrRecognizer,
        Tap: TapRecognizer,
        Pan: PanRecognizer,
        Swipe: SwipeRecognizer,
        Pinch: PinchRecognizer,
        Rotate: RotateRecognizer,
        Press: PressRecognizer,
    });
}

/**
 * Instance type returned by `new Hammer(element, options)` (alias of `Manager`).
 */
export type Hammer = Manager;

/**
 * Simple way to create a `Manager` with a default set of recognizers.
 * Callable both with and without `new`.
 */
export const Hammer: HammerStatic = /*#__PURE__*/ createHammer();
