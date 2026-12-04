/**
 * @typedef {Record<string, string>} CssProps
 * @typedef {RecognizerOptions|AttrRecognizerOptions|PanOptions|SwipeOptions|PinchOptions|RotateOptions|TapOptions|PressOptions|QuickScaleOptions} AnyRecognizerOptions
 * @typedef {new (options?: *) => Recognizer} RecognizerConstructor
 * @typedef {[RecognizerConstructor, (AnyRecognizerOptions|null)?, (RecognizerRef|RecognizerRef[]|null)?, (RecognizerRef|RecognizerRef[]|null)?]} RecognizerTuple
 * @typedef {boolean|function(Manager): boolean} ManagerEnable
 * @typedef {new (manager: Manager, callback: InputCallback) => Input} InputConstructor
 *
 * @typedef {Object} ManagerOptions
 * @property {boolean} [domEvents=false]
 * @property {TouchActionValue} [touchAction='compute']
 * @property {ManagerEnable} [enable=true]
 * @property {PointerType[]|null} [pointerTypes=null]
 * @property {EventTarget|null} [inputTarget=null]
 * @property {InputConstructor|null} [inputClass=null]
 * @property {RecognizerTuple[]} [recognizers]
 * @property {CssProps|false} [cssProps]
 */

/**
 * Simple way to create a manager with a default set of recognizers.
 * @param {EventTarget} element
 * @param {ManagerOptions} [options]
 * @returns {Manager}
 * @constructor
 */
function Hammer(element, options) {
    options = assign({}, options);
    options.recognizers = options.recognizers !== undefined ? options.recognizers : Hammer.defaults.preset;
    return new Manager(element, options);
}

/**
 * @const {string}
 */
Hammer.VERSION = '{{PKG_VERSION}}';

/**
 * default settings
 * @namespace
 */
Hammer.defaults = {
    /**
     * set if DOM events are being triggered.
     * But this is slower and unused by simple implementations, so disabled by default.
     * @type {boolean}
     * @default false
     */
    domEvents: false,

    /**
     * The value for the touchAction property/fallback.
     * When set to `compute` it will magically set the correct value based on the added recognizers.
     * @type {TouchActionValue}
     * @default compute
     */
    touchAction: TOUCH_ACTION_COMPUTE,

    /**
     * @type {ManagerEnable}
     * @default true
     */
    enable: true,

    /**
     * optional array of allowed pointer types, e.g. ['touch', 'pen']
     * @type {PointerType[]|null}
     * @default null
     */
    pointerTypes: null,

    /**
     * EXPERIMENTAL FEATURE -- can be removed/changed
     * Change the parent input target element.
     * If Null, then it is being set the to main element.
     * @type {EventTarget|null}
     * @default null
     */
    inputTarget: null,

    /**
     * force an input class
     * @type {InputConstructor|null}
     * @default null
     */
    inputClass: null,

    /**
     * Default recognizer setup when calling `Hammer()`
     * When creating a new Manager these will be skipped.
     * @type {RecognizerTuple[]}
     */
    preset: [
        // RecognizerClass, options, [recognizeWith, ...], [requireFailure, ...]
        [RotateRecognizer, {enable: false}],
        [PinchRecognizer, {enable: false}, ['rotate']],
        [QuickScaleRecognizer, {enable: false}],
        [SwipeRecognizer, {direction: DIRECTION_HORIZONTAL}],
        [PanRecognizer, {direction: DIRECTION_HORIZONTAL}, ['swipe'], ['quickscale']],
        [TapRecognizer],
        [TapRecognizer, {event: 'doubletap', taps: 2}, ['tap']],
        [PressRecognizer, null, null, ['quickscale']]
    ],

    /**
     * Some CSS properties can be used to improve the working of Hammer.
     * Add them to this method and they will be set when creating a new Manager.
     * @type {CssProps}
     */
    cssProps: {
        /**
         * Disables text selection to improve the dragging gesture. Mainly for desktop browsers.
         * @type {string}
         * @default 'none'
         */
        userSelect: 'none',

        /**
         * Disable the Windows Phone grippers when pressing an element.
         * @type {string}
         * @default 'none'
         */
        touchSelect: 'none',

        /**
         * Disables the default callout shown when you touch and hold a touch target.
         * On iOS, when you touch and hold a touch target such as a link, Safari displays
         * a callout containing information about the link. This property allows you to disable that callout.
         * @type {string}
         * @default 'none'
         */
        touchCallout: 'none',

        /**
         * Specifies whether zooming is enabled. Used by IE10>
         * @type {string}
         * @default 'none'
         */
        contentZooming: 'none',

        /**
         * Specifies that an entire element should be draggable instead of its contents. Mainly for desktop browsers.
         * @type {string}
         * @default 'none'
         */
        userDrag: 'none',

        /**
         * Overrides the highlight color shown when the user taps a link or a JavaScript
         * clickable element in iOS. This property obeys the alpha value, if specified.
         * @type {string}
         * @default 'rgba(0,0,0,0)'
         */
        tapHighlightColor: 'rgba(0,0,0,0)'
    }
};
