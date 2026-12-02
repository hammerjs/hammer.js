# Migrating from Hammer.js 2.x to 3.0

Hammer.js `3.0` is a ground-up TypeScript rewrite targeting **Baseline Widely available** browsers (`Chrome >= 111`, `Edge >= 111`, `Firefox >= 114`, `Safari >= 16.4`, `iOS >= 16.4`) with pure **ES Modules**, first-party `.d.ts` declarations, standard **Pointer Events**, and native CSS **`touch-action`**.

---

## 1. Upgrade Checklist

1. **Check browser & runtime requirements:**
   - Browsers: `Chrome/Edge >= 111`, `Firefox >= 114`, `Safari/iOS >= 16.4` (ES2022, Pointer Events, native CSS `touch-action`).
   - Node / tooling: `Node.js >= 22.18.0` and ESM-compatible bundler/runtime (`"type": "module"`).
   - If you need ES5 output, CommonJS `require('hammerjs')` on older Node versions, legacy Touch/Mouse drivers, or the JS `touch-action` polyfill, stay on `hammerjs@2` (`npm install hammerjs@^2.0.10`).
2. **Remove `@types/hammerjs`:**
   ```bash
   npm uninstall @types/hammerjs
   npm install hammerjs@3
   ```
   Hammer.js `3.0` ships authoritative first-party declarations in `dist/index.d.ts` and `dist/hammer.global.d.ts`. Keeping `@types/hammerjs` installed will conflict with v3 types.
3. **Audit existing call sites** with the grep patterns below, then work through the Silent JavaScript Traps and Before/After recipes.

---

## 2. Automated Call-Site Discovery (`rg`)

Run these 10 patterns across your codebase to surface nearly all v2 usages before upgrading:

```bash
# 1. Calling Hammer(el) without `new`
rg -n '(?<!new\s)\bHammer\s*\(' src/

# 2. Space-separated event names in on() / off()
rg -n '\.(on|off)\(\s*["'\''][^"'\'']+\s+[^"'\'']+["'\'']' src/

# 3. Removed sugar events and hammer.input
rg -n '\b(panleft|panright|panup|pandown|swipeleft|swiperight|swipeup|swipedown|pinchin|pinchout|hammer\.input)\b' src/

# 4. Removed numeric constants (DIRECTION_*, STATE_*, INPUT_*, TOUCH_ACTION_*)
rg -n '\bHammer\.(DIRECTION_|STATE_|INPUT_|TOUCH_ACTION_)' src/

# 5. Removed utility helpers and global Hammer.defaults
rg -n '\bHammer\.(on|off|each|merge|extend|assign|inherit|bindFn|prefixed|defaults)\b' src/

# 6. Removed event properties and methods
rg -n '\.(isFirst|isFinal|eventType|offsetDirection|additionalEvent|overallVelocity|overallVelocityX|overallVelocityY|changedPointers|maxPointers|pointerType)\b' src/

# 7. Tuple recognizer definitions or array args to add/remove/recognizeWith/requireFailure
rg -n '\.(add|remove|recognizeWith|dropRecognizeWith|requireFailure|dropRequireFailure)\(\s*\[' src/

# 8. Removed classes & custom input drivers
rg -n '\b(AttrRecognizer|TouchInput|MouseInput|TouchMouseInput|SingleTouchInput|PointerEventInput|inputClass)\b' src/

# 9. Direct mutation of recognizer/manager properties or static defaults
rg -n '\.(recognizers\.push|defaults\.\w+\s*=|state\s*=|manager\s*=)' src/

# 10. Legacy script / CDN paths
rg -n 'hammer(\.min)?\.js' index.html public/ src/
```

---

## 3. Silent JavaScript Traps

In TypeScript, the compiler catches almost every v2 → v3 breaking change immediately. In **plain JavaScript**, the following changes fail **silently** (no thrown error) if missed — inspect them carefully:

| v2 Pattern | What Happens Silently in v3 JS | v3 Replacement |
|---|---|---|
| `mc.on('panstart panmove', fn)` | Registers a literal event named `'panstart panmove'` that never fires | Call `mc.on('panstart', fn)` and `mc.on('panmove', fn)` separately |
| `mc.on('panleft', fn)` / `mc.on('swipeup', fn)` / `mc.on('pinchin', fn)` / `mc.on('hammer.input', fn)` | Listener registers cleanly and never fires | Listen to `'pan'`/`'swipe'` and inspect `ev.direction`; listen to `'pinch'` and inspect `ev.scale`; use native `pointerdown`/`pointermove` for raw input |
| `new Pan({ direction: Hammer.DIRECTION_ALL })` | `Hammer.DIRECTION_ALL` is `undefined`, so `Pan` silently keeps its default (`'all'`) in the constructor or ignores it in `set()` | Use string `'all'`, `'horizontal'`, `'vertical'`, `'left'`, `'right'`, `'up'`, `'down'`, or `['left', 'right']` |
| `if (ev.direction === Hammer.DIRECTION_LEFT)` | `'left' === undefined` is always `false` | `if (ev.direction === 'left')` |
| `if (ev.isFirst)` / `if (ev.isFinal)` | Always `undefined` (falsy) | `ev.phase === 'start'` / `ev.phase === 'end' \|\| ev.phase === 'cancel'` |
| `ev.velocity` / `ev.overallVelocity` / `ev.pointerType` | Always `undefined` | `ev.speed` (unsigned), `ev.velocityX`/`ev.velocityY` (signed), `ev.srcEvent.pointerType` |
| `Date.now() - ev.timeStamp` | `ev.timeStamp` is a monotonic `DOMHighResTimeStamp` (like `performance.now()`), not Unix epoch ms — subtraction produces nonsense | Compare against `performance.now()` or another `ev.timeStamp`, or use `ev.deltaTime` |
| `ev.scale` on `pan`, or `ev.tapCount` on `pan` | Gesture-specific fields only exist on their own event payloads (`PinchEvent`, `QuickScaleEvent`, `RotateEvent`, `TapEvent`) | Read `ev.scale` in `pinch*`/`quickscale*`, `ev.rotation` in `rotate*`, `ev.tapCount` in `tap`/`doubletap` |
| `mc.add(new Pan()).recognizeWith(...)` | `Manager.add()` returns `Manager` (not the recognizer); calling `.recognizeWith()` throws `TypeError` | Create the recognizer first: `const pan = new Pan(); pan.recognizeWith(...); mc.add(pan);` |

---

## 4. Before / After Recipes

### Module Imports & Global Script Bundle

```ts
// Before (v2 — UMD/CJS, also polluted window.Hammer)
import Hammer from 'hammerjs';
const mc = Hammer(el);

// After (v3 — pure ESM, zero global pollution, `new` required)
import Hammer from 'hammerjs';
const mc = new Hammer(el);

// After (v3 — tree-shakeable Manager + individual recognizers)
import { Manager, Pan, Tap } from 'hammerjs';
const mc = new Manager(el, {
    recognizers: [new Pan({ direction: 'horizontal' }), new Tap()],
});
```

For `<script>` / CDN usage, switch from `hammer.min.js` to the opt-in global bundle:

```html
<script src="https://cdn.jsdelivr.net/npm/hammerjs@3/dist/hammer.global.min.js"></script>
<script>
    const mc = new Hammer(document.getElementById('app'));
</script>
```

Or in a bundler when you intentionally want `window.Hammer`:

```ts
import 'hammerjs/global';
```

### Single Event Names & Checking Direction / Scale

```ts
// Before (v2)
mc.on('panleft panright', (ev) => {
    const dir = ev.direction === Hammer.DIRECTION_LEFT ? -1 : 1;
    move(dir, ev.deltaX);
});
mc.on('pinchin pinchout', (ev) => zoom(ev.scale));

// After (v3)
mc.on('pan', (ev) => {
    if (ev.direction === 'left' || ev.direction === 'right') {
        const dir = ev.direction === 'left' ? -1 : 1;
        move(dir, ev.deltaX);
    }
});
mc.on('pinch', (ev) => {
    // scale > 1: fingers spreading apart (zoom in); scale < 1: fingers pinching together (zoom out)
    zoom(ev.scale);
});
```

### Variadic `add`, `remove`, `recognizeWith`, `requireFailure` (No Tuple or Array Syntax)

```ts
// Before (v2)
const mc = new Hammer.Manager(el, {
    recognizers: [
        [Hammer.Rotate, { enable: true }],
        [Hammer.Pinch, { enable: true }, ['rotate']],
        [Hammer.Pan, { direction: Hammer.DIRECTION_ALL }],
    ],
});
mc.add([new Hammer.Tap({ event: 'doubletap', taps: 2 }), new Hammer.Tap()]);
mc.get('tap').requireFailure([mc.get('doubletap'), mc.get('pan')]);

// After (v3)
import { Manager, Pan, Pinch, Rotate, Tap } from 'hammerjs';

const rotate = new Rotate();
const pinch = new Pinch().recognizeWith(rotate);
const pan = new Pan({ direction: 'all' });
const doubletap = new Tap({ event: 'doubletap', taps: 2 });
const tap = new Tap().requireFailure(doubletap, pan);

const mc = new Manager(el, {
    recognizers: [rotate, pinch, pan, doubletap, tap],
});
```

Note that `requireFailure()` is strictly **one-way (directed)** in `3.0`: `tap.requireFailure(doubletap)` waits for `doubletap` to fail without making `doubletap` depend on `tap`, and required recognizers on the same `Manager` automatically evaluate first regardless of registration order.

### Preventing Default Browser Behavior & `cssProps`

```ts
// Before (v2)
mc.on('pan', (ev) => {
    ev.preventDefault();
});
const mc2 = new Hammer(el, {
    cssProps: { ...Hammer.defaults.cssProps, userDrag: 'none' },
});

// After (v3)
mc.on('pan', (ev) => {
    ev.srcEvent.preventDefault();
});
// Use standard HTML draggable="false" for image/link dragging,
// and pass explicit cssProps objects (or cssProps: false to opt out):
const mc2 = new Hammer(el, {
    cssProps: {
        userSelect: 'none',
        touchCallout: 'none',
        tapHighlightColor: 'rgba(0,0,0,0)',
    },
});
```

### Read-Only Options, `defaults`, and `Press` States

- `mc.options`, `mc.recognizers`, `mc.touchAction`, `rec.options`, and `*.defaults` are read-only in TypeScript. Always update options via `mc.set(...)` / `rec.set(...)` and attach/remove recognizers via `mc.add(...)` / `mc.remove(...)`.
- `Manager.set()` does not accept `recognizers` — use `mc.add(...)` / `mc.remove(...)`.
- `Press` uses continuous lifecycle states: `'possible'` (timer armed) → `'began'` (hold recognized, `'press'` emitted) → `'ended'` (`'pressup'` emitted) or `'cancelled'` (invalidated while held).

---

## 5. Complete `RecognizerEvent` Property Mapping (`v2` → `v3`)

| v2 Property | v3 Property / Replacement | Notes |
|---|---|---|
| `ev.type` | `ev.type` | Fresh immutable snapshot per emit (never clobbered by subsequent emits in the same frame) |
| `ev.target` | `ev.target` | Shadow DOM aware via `composedPath()` |
| `ev.srcEvent` | `ev.srcEvent` | `PointerEvent \| FocusEvent` |
| `ev.eventType` (`INPUT_*`) | `ev.phase` | `'start' \| 'move' \| 'end' \| 'cancel'` |
| `ev.isFirst` | `ev.phase === 'start'` | Removed |
| `ev.isFinal` | `ev.phase === 'end' \|\| ev.phase === 'cancel'` | Removed |
| `ev.timeStamp` | `ev.timeStamp` | Monotonic `DOMHighResTimeStamp` (not Unix epoch `Date.now()`) |
| `ev.deltaTime` | `ev.deltaTime` | Elapsed ms since gesture start |
| `ev.pointers` | `ev.pointers` | `readonly PointerEvent[]` snapshot |
| `ev.changedPointers` | *(removed on event)* | Use `ev.pointers` or `ev.srcEvent` (still available on `GestureFrame` in custom recognizers) |
| `ev.maxPointers` | *(removed on event)* | Still available on `GestureFrame` in custom recognizers |
| `ev.pointerType` | `ev.srcEvent.pointerType` | Guard `'pointerType' in ev.srcEvent` if handling `blur` (`FocusEvent`) |
| `ev.center` | `ev.center` | `Readonly<{ x: number; y: number }>` (sub-pixel precision preserved) |
| `ev.deltaX` / `ev.deltaY` | `ev.deltaX` / `ev.deltaY` | Cumulative displacement in CSS px |
| `ev.distance` / `ev.angle` | `ev.distance` / `ev.angle` | Euclidean px / degrees (`-180` to `180`) |
| `ev.velocityX` / `ev.velocityY` | `ev.velocityX` / `ev.velocityY` | Recency-weighted LSQ1 velocity in `px/ms` (signed) |
| `ev.velocity` | `ev.speed` | Unsigned Euclidean speed `Math.hypot(velocityX, velocityY)` in `px/ms` |
| `ev.overallVelocity*` | *(removed)* | Compute `ev.deltaX / ev.deltaTime` if average speed over the full gesture is needed |
| `ev.direction` (`DIRECTION_*`) | `ev.direction` | `'none' \| 'left' \| 'right' \| 'up' \| 'down'` |
| `ev.offsetDirection` | *(removed on event)* | Use `ev.direction` (still available on `GestureFrame` in custom recognizers) |
| `ev.scale` | `ev.scale` (`PinchEvent` / `QuickScaleEvent`) | Present only on `pinch*` and `quickscale*` events (`> 1` zoom in, `< 1` zoom out) |
| `ev.rotation` | `ev.rotation` (`RotateEvent` only) | Present only on `rotate*` events (continuously unwrapped degrees across `±180°`) |
| `ev.tapCount` | `ev.tapCount` (`TapEvent` only) | Present only on `tap` / `doubletap` events |
| `ev.additionalEvent` | *(removed)* | Listen directly to `panstart` / `panmove` / `panend` / `pancancel` |
| `ev.preventDefault()` | `ev.srcEvent.preventDefault()` | Removed |

---

## 6. Custom Recognizers (`Hammer.inherit` → ES2022 `class extends`)

Extend `SimpleRecognizer` for continuous gestures (`*start`, `*move`, `*end`, `*cancel`) or `Recognizer` for discrete/timed gestures. Subclass hooks (`test`, `process`, `emit`) are `protected`:

```ts
import {
    Manager,
    SimpleRecognizer,
    type GestureFrame,
    type RecognizerEvent,
    type SimpleRecognizerOptions,
} from 'hammerjs';

interface DragDistanceOptions extends SimpleRecognizerOptions {
    threshold?: number;
}

interface DragDistanceEvent extends RecognizerEvent {
    readonly ratio: number;
}

export class DragDistance extends SimpleRecognizer<DragDistanceOptions> {
    static override readonly defaults: Readonly<DragDistanceOptions> = {
        event: 'dragdist',
        pointers: 1,
        threshold: 24,
    };

    protected override test(frame: GestureFrame): boolean {
        return super.test(frame) && frame.distance > (this.options.threshold ?? 0);
    }

    protected override emit(frame: GestureFrame): void {
        const threshold = this.options.threshold || 1;
        super.emit(frame, { ratio: frame.distance / threshold });
    }
}

const el = document.getElementById('card')!;
const mc = new Manager(el, { recognizers: [new DragDistance({ threshold: 32 })] });
mc.on<DragDistanceEvent>('dragdistmove', (ev) => {
    console.log(ev.ratio, ev.deltaX, ev.deltaY);
});
```
