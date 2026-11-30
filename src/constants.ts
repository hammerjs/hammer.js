export const INPUT_TYPE_TOUCH = 'touch';
export const INPUT_TYPE_PEN = 'pen';
export const INPUT_TYPE_MOUSE = 'mouse';

export const INPUT_START = 1;
export const INPUT_MOVE = 2;
export const INPUT_END = 4;
export const INPUT_CANCEL = 8;

export const DIRECTION_NONE = 1;
export const DIRECTION_LEFT = 2;
export const DIRECTION_RIGHT = 4;
export const DIRECTION_UP = 8;
export const DIRECTION_DOWN = 16;

export const DIRECTION_HORIZONTAL = DIRECTION_LEFT | DIRECTION_RIGHT;
export const DIRECTION_VERTICAL = DIRECTION_UP | DIRECTION_DOWN;
export const DIRECTION_ALL = DIRECTION_HORIZONTAL | DIRECTION_VERTICAL;

export const STATE_POSSIBLE = 1;
export const STATE_BEGAN = 2;
export const STATE_CHANGED = 4;
export const STATE_ENDED = 8;
export const STATE_RECOGNIZED = STATE_ENDED;
export const STATE_CANCELLED = 16;
export const STATE_FAILED = 32;

export const TOUCH_ACTION_COMPUTE = 'compute';
export const TOUCH_ACTION_AUTO = 'auto';
export const TOUCH_ACTION_MANIPULATION = 'manipulation';
export const TOUCH_ACTION_NONE = 'none';
export const TOUCH_ACTION_PAN_X = 'pan-x';
export const TOUCH_ACTION_PAN_Y = 'pan-y';
export const TOUCH_ACTION_PINCH_ZOOM = 'pinch-zoom';

export const STOP = 1;
export const FORCED_STOP = 2;
