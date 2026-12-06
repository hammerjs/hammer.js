<!-- Part 3 · Web Standards & CSS | Chapter 10 | Internal Section Prefix: §4 -->
> **Part 3 · Web Standards & CSS · Chapter 10** *(Internal section prefix: `§4`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 4: W3C Web Event Specifications & Related Platform Primitives

> **Scope & Status Snapshot (December 2026)**: Authoritative normative reference covering W3C Touch Events (Level 1 & Level 2), W3C Pointer Events (Levels 1, 2, 3, and 4), UI Events migration, Pointer Capture, Coalesced & Predicted Events, `pointerrawupdate`, the CSS `touch-action` algorithm, Compatibility Mouse Mapping & Event Ordering, WHATWG DOM Passive Event Listeners, and interacting CSS/HTML primitives. All interfaces, grammars, defaults, algorithms, equations, and dates are verified directly against W3C Technical Reports, W3C Editor's Drafts (`w3c/pointerevents`, `w3c/touch-events`, `w3c/csswg-drafts`), WHATWG Living Standards (`dom`, `compat`, `html`), and MDN browser compatibility data.

---

## Specification Status Index

| Specification | Maturity / Track | Publication Date | Canonical URL |
| :--- | :--- | :--- | :--- |
| **Touch Events (Level 1)** | W3C Recommendation | 10 October 2013 | https://www.w3.org/TR/touch-events/ (dated: `REC-touch-events-20131010`) |
| **Touch Events Extensions** | W3C Working Group Note (discontinued) | 31 October 2013 | https://www.w3.org/TR/touch-events-extensions/ |
| **Touch Events – Level 2** | W3C Community Group Final Report (non-standards-track; legacy API) | 04 July 2024 | https://www.w3.org/community/reports/touchevents/CG-FINAL-touch-events-20240704/ (ED: https://w3c.github.io/touch-events/) |
| **Pointer Events (Level 1)** | W3C Superseded Recommendation | 24 February 2015 | https://www.w3.org/TR/pointerevents1/ (dated: `REC-pointerevents-20150224`) |
| **Pointer Events – Level 2** | W3C Superseded Recommendation | 04 April 2019 | https://www.w3.org/TR/pointerevents2/ |
| **Pointer Events – Level 3** | **W3C Recommendation** (current REC) | **30 June 2026** | https://www.w3.org/TR/pointerevents3/ (dated: `REC-pointerevents3-20260630`) |
| **Pointer Events – Level 4** | W3C Working Draft (Rec-track) | **08 October 2026** | https://www.w3.org/TR/pointerevents/ (ED: https://w3c.github.io/pointerevents/) |
| **UI Events** | W3C Working Draft (Mouse & Wheel moved to PE L4) | 21 February 2026 | https://www.w3.org/TR/uievents/ |
| **Pointer Lock 2.0** | W3C Working Draft | 25 February 2026 | https://www.w3.org/TR/pointerlock-2/ |
| **Event Timing API** | W3C Working Draft | 13 November 2026 | https://www.w3.org/TR/event-timing/ |
| **WHATWG DOM Standard** | Living Standard | 25 November 2026 | https://dom.spec.whatwg.org/ |
| **WHATWG Compatibility Standard** | Living Standard | Living | https://compat.spec.whatwg.org/#touch-action |
| **CSS Overscroll Behavior Level 1** | W3C FPWD / CSSWG ED | 06 June 2019 (TR) | https://www.w3.org/TR/css-overscroll-1/ (ED: https://drafts.csswg.org/css-overscroll-1/) |
| **CSS Basic User Interface Level 4** | W3C Working Draft / CSSWG ED | 20 January 2026 (TR) | https://www.w3.org/TR/css-ui-4/ (ED: https://drafts.csswg.org/css-ui-4/) |
| **CSS Scroll Snap Level 1** | W3C Candidate Recommendation / CSSWG ED | 11 March 2021 (TR) | https://www.w3.org/TR/css-scroll-snap-1/ (ED: https://drafts.csswg.org/css-scroll-snap-1/) |
| **CSS Media Queries Level 4 & 5** | W3C Candidate Rec / Working Draft | 19 February 2026 | https://www.w3.org/TR/mediaqueries-4/ · https://www.w3.org/TR/mediaqueries-5/ |
| **CSSOM View Module** | W3C Working Draft | 16 September 2025 | https://www.w3.org/TR/cssom-view-1/ |

---

## 1. Touch Events Level 1 (REC Oct 2013) & Level 2 (CG Final Report Jul 2024)

Touch Events originated in Apple's WebKit (iOS 2.0) and were standardized by the W3C Web Events Working Group as a Recommendation on **10 October 2013** ([TE L1](https://www.w3.org/TR/touch-events/)). Subsequent browser extensions (first drafted in the discontinued [Touch Events Extensions WG Note](https://www.w3.org/TR/touch-events-extensions/), 31 Oct 2013, plus iOS 10.3 stylus extensions and constructor support) were consolidated by the Touch Events Community Group into **Touch Events – Level 2** ([CG Final Report, 04 July 2024](https://www.w3.org/community/reports/touchevents/CG-FINAL-touch-events-20240704/)).

> **Legacy Status (TE L2 Status of This Document)**: The Touch Events CG report is *not* a W3C Standard or on the W3C Standards Track. It carries an explicit status note: *"There is currently no intention to carry on further work on the Touch Events specification... The Community Group considers Touch Events a legacy API – authors are strongly encouraged to adopt Pointer Events instead."*

### 1.1 Exact WebIDL Interfaces

All three interfaces (`Touch`, `TouchList`, `TouchEvent`) are specified as **immutable** once created and initialized (TE L1 §§3–5; TE L2 §§3–5).

#### Touch Events Level 1 (REC 10 Oct 2013, §§3–6)

```webidl
interface Touch {
  readonly attribute long        identifier;
  readonly attribute EventTarget target;
  readonly attribute long        screenX;
  readonly attribute long        screenY;
  readonly attribute long        clientX;
  readonly attribute long        clientY;
  readonly attribute long        pageX;
  readonly attribute long        pageY;
};

interface TouchList {
  readonly attribute unsigned long length;
  getter Touch? item(unsigned long index);
};

interface TouchEvent : UIEvent {
  readonly attribute TouchList touches;
  readonly attribute TouchList targetTouches;
  readonly attribute TouchList changedTouches;
  readonly attribute boolean   altKey;
  readonly attribute boolean   metaKey;
  readonly attribute boolean   ctrlKey;
  readonly attribute boolean   shiftKey;
};

// Removed in Level 2 (PR #96):
partial interface Document {
  Touch     createTouch(WindowProxy view, EventTarget target, long identifier,
                        long pageX, long pageY, long screenX, long screenY);
  TouchList createTouchList(Touch... touches);
};
```

#### Touch Events Level 2 (CG Final Report 04 Jul 2024, §§3–5, §8)

```webidl
enum TouchType {
  "direct",
  "stylus"
};

dictionary TouchInit {
  required long        identifier;
  required EventTarget target;
  double    clientX = 0;
  double    clientY = 0;
  double    screenX = 0;
  double    screenY = 0;
  double    pageX = 0;
  double    pageY = 0;
  float     radiusX = 0;
  float     radiusY = 0;
  float     rotationAngle = 0;
  float     force = 0;
  double    altitudeAngle = 0;
  double    azimuthAngle = 0;
  TouchType touchType = "direct";
};

[Exposed=Window]
interface Touch {
  constructor(TouchInit touchInitDict);
  readonly attribute long        identifier;
  readonly attribute EventTarget target;
  readonly attribute double      screenX;
  readonly attribute double      screenY;
  readonly attribute double      clientX;
  readonly attribute double      clientY;
  readonly attribute double      pageX;
  readonly attribute double      pageY;
  readonly attribute float       radiusX;
  readonly attribute float       radiusY;
  readonly attribute float       rotationAngle;
  readonly attribute float       force;
  readonly attribute float       altitudeAngle; // Note: double in TouchInit, float on Touch in CG draft!
  readonly attribute float       azimuthAngle;  // Note: double in TouchInit, float on Touch in CG draft!
  readonly attribute TouchType   touchType;
};

[Exposed=Window]
interface TouchList {
  readonly attribute unsigned long length;
  getter Touch? item(unsigned long index);
};

dictionary TouchEventInit : EventModifierInit {
  sequence<Touch> touches = [];
  sequence<Touch> targetTouches = [];
  sequence<Touch> changedTouches = [];
};

[Exposed=Window]
interface TouchEvent : UIEvent {
  constructor(DOMString type, optional TouchEventInit eventInitDict = {});
  readonly attribute TouchList touches;
  readonly attribute TouchList targetTouches;
  readonly attribute TouchList changedTouches;
  readonly attribute boolean   altKey;
  readonly attribute boolean   metaKey;
  readonly attribute boolean   ctrlKey;
  readonly attribute boolean   shiftKey;
  getter boolean getModifierState(DOMString keyArg);
};

// Conditionally exposed per §7 ("expose legacy touch event APIs" boolean):
partial interface mixin GlobalEventHandlers {
  attribute EventHandler ontouchstart;
  attribute EventHandler ontouchend;
  attribute EventHandler ontouchmove;
  attribute EventHandler ontouchcancel;
};
```

> **Conditional Exposure (TE L2 §§7–8)**: User agents maintain an implementation-defined boolean *expose legacy touch event APIs*. When `false` (commonly on desktop/non-mobile browsers even when touch hardware is attached, because legacy sites erroneously sniff `'ontouchstart' in window` as a "mobile/touch-only" gate), the `GlobalEventHandlers` `ontouch*` mixin **must not** be implemented.

### 1.2 `Touch` Properties Reference (L1 vs. L2)

| Property | L1 Type | L2 Type | Range | Unit | Default (when unknown) | Normative Semantics & Caveats |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `identifier` | `long` | `long` | Signed 32-bit int | — | *(required)* | Distinct from every other **active** touch point; constant while active. May be reused after `touchend`/`touchcancel`. Not guaranteed monotonic or 0-based. |
| `target` | `EventTarget` | `EventTarget` | DOM node | — | *(required)* | Original `Element` where the touch started, even after moving outside its bounds. UAs may adjust target for coarse-input imprecision ("touch fuzzing", TE L2 §3 note). Retargeted across Shadow DOM (TE L2 §6). |
| `screenX`, `screenY` | `long` | `double` | ℝ | CSS px | `0` | Coordinates relative to the screen origin. Upgraded from integer `long` to `double` in L2. |
| `clientX`, `clientY` | `long` | `double` | ℝ | CSS px | `0` | Coordinates relative to the viewport, **excluding** scroll offset. |
| `pageX`, `pageY` | `long` | `double` | ℝ | CSS px | `0` | Coordinates relative to the viewport, **including** scroll offset. |
| `radiusX` | — | `float` | `[0, ∞)` | CSS px | `0` | Radius of the ellipse most closely circumscribing the contact area along the axis indicated by `rotationAngle` (same scale as `screenX`). Must be non-negative. |
| `radiusY` | — | `float` | `[0, ∞)` | CSS px | `0` | Radius along the axis perpendicular to `rotationAngle` (same scale as `screenY`). Must be non-negative. |
| `rotationAngle` | — | `float` | **`[0, 90)`** | degrees | `0` | Clockwise rotation of the contact ellipse about its center. **Strictly `>= 0` and `< 90` degrees** (a 90° ellipse is represented by swapping `radiusX`/`radiusY` and resetting angle to `0`). If circular, UA may report `0` or retain the previous event's value to avoid jumps. |
| `force` | — | `float` | `[0, 1]` | normalized | `0` | Relative pressure (`0` = no pressure, `1` = max hardware-detectable pressure; `0` if unknown). Contrast with `PointerEvent.pressure` which defaults to **`0.5`** when in active buttons state! |
| `altitudeAngle` | — | `float` (`double` in `TouchInit`) | `[0, π/2]` | radians | **`0`** | Angle of transducer from the X–Y plane (`0` = parallel/flat, `π/2` = perpendicular). **CRITICAL SPEC DIVERGENCE**: default is **`0`** in Touch Events L2 §3 vs. **`π/2`** in Pointer Events L3 §4.1 / L4 §3.1! |
| `azimuthAngle` | — | `float` (`double` in `TouchInit`) | `[0, 2π]` | radians | `0` | Angle of transducer cap in the X–Y plane: `0` = `+X` ("3 o'clock"), increasing **clockwise** (`π/2` = 6 o'clock, `π` = 9 o'clock, `3π/2` = 12 o'clock). MUST be `0` when perpendicular (`altitudeAngle == π/2`) or unsupported. |
| `touchType` | — | `TouchType` | `"direct" \| "stylus"` | enum | `"direct"` | `"direct"` = finger on screen; `"stylus"` = pen/stylus device (originated from Safari iOS 10.3). |

### 1.3 `touches` vs. `targetTouches` vs. `changedTouches`

Invariant: `targetTouches ⊆ touches` is always true (`ev.touches.length >= ev.targetTouches.length`). **Never index `TouchList` assuming stable finger positions** (e.g., `touches[0]` may swap fingers when touches lift/re-enter); always match by `Touch.identifier`.

| Event Type | `touches` | `targetTouches` | `changedTouches` | Example: 3 fingers down (2 on `#A`, 1 on `#B`), then 1 finger on `#A` changes |
| :--- | :--- | :--- | :--- | :--- |
| **`touchstart`** | Every contact currently on the surface (**includes** newly added touch points). | Every contact currently on the surface whose original `touchstart` target is `event.target` (**includes** newly added touch points on `event.target`). | **Only** the touch point(s) that *just became active* with this event. | 2nd finger lands on `#A` (1 already on `#A`, 1 on `#B`): `touches: 3`, `targetTouches: 2`, `changedTouches: 1`. |
| **`touchmove`** | Every contact currently on the surface (with updated positions). | Every contact currently on the surface that started on `event.target`. | **Only** the touch point(s) that *moved/changed since the last event*. | 1 finger on `#A` moves while other 2 stay still: `touches: 3`, `targetTouches: 2`, `changedTouches: 1`. |
| **`touchend`** | Every contact **still remaining** on the surface (**excludes** the lifted point(s); length `0` when last finger lifts!). | Every contact **still remaining** on the surface that started on `event.target` (**excludes** lifted point(s)). | **Only** the touch point(s) *just removed* from the surface, carrying their **last known coordinates** before removal. | 1 finger on `#A` lifts: `touches: 2`, `targetTouches: 1`, `changedTouches: 1` (TE L2 §5.2.2 Example 2). |
| **`touchcancel`** | Every contact **still remaining** on the surface (**excludes** the canceled point(s)). | Every contact **still remaining** on the surface that started on `event.target` (**excludes** canceled point(s)). | **Only** the touch point(s) *removed/disrupted* by the cancellation, with last known coordinates. | 1 finger on `#A` canceled: `touches: 2`, `targetTouches: 1`, `changedTouches: 1`. |

**Cross-Document Security Isolation (TE L1 §5.2 / TE L2 §5.1, Implementer's Note)**: To prevent cross-frame DOM node leaks across `<iframe>`s, user agents maintain a single **current touch-active document**, set on the first touch and cleared only when *all* active touch points are released. All `TouchEvent`s are dispatched to that document, and any subsequent touch starting entirely outside it is ignored.

**Shadow DOM Retargeting (TE L2 §6)**: Each `Touch` object has an internal `unadjustedTarget` (initially `null`). When `TouchEvent` runs WHATWG DOM retargeting steps across shadow boundaries, for every `Touch` in `touches`, `targetTouches`, and `changedTouches`, it caches `unadjustedTarget` and replaces `touch.target` with `retarget(unadjustedTarget, touchEvent.target)` so closed/internal shadow nodes never leak to outer listeners.

### 1.4 Implicit Target Capture & the Detached-DOM Trap

TE L1 §§5.6–5.8 and TE L2 §§5.6–5.8 normatively require:

> *"The target of this event [`touchmove`, `touchend`, `touchcancel`] **must be the same Element on which the touch point started** when it was first placed on the surface, even if the touch point has since moved outside the interactive area of the target element."*

Unlike `mousemove`, Touch Events have **hardwired, unreleasable implicit capture** to the `touchstart` target element for the entire lifetime of the touch point. Because neither TE L1 nor TE L2 overrides target resolution when the element is removed from the DOM tree, this produces **three classic traps**:

1. **Silent loss of delegated events (`touchmove` / `touchend` / `touchcancel` vanish)**: Under the WHATWG DOM event dispatch algorithm, an event dispatched to a **disconnected** element has an event path containing only that detached subtree — it **never bubbles** to `document`, `window`, or the parent container. If a virtualized list, framework re-render (e.g., `innerHTML` replacement or key change), or swipe-to-dismiss removes the `touchstart` target mid-gesture, delegated listeners on ancestors *never receive `touchend` or `touchcancel`*, leaving gesture recognizers stuck in an active state forever.
2. **Unexpected bubbling after reparenting**: If the `touchstart` target is moved to a different parent subtree mid-gesture, the *new* ancestors suddenly receive `touchmove`/`touchend` without ever seeing `touchstart`.
3. **Mitigation & memory-retention trap**: Because the browser holds an internal reference to the active touch target until `touchend`/`touchcancel`, detached nodes (and any closures attached directly to them) stay alive in memory while the touch is active. The standard workaround when listening with Touch Events is attaching `touchmove`/`touchend`/`touchcancel` listeners **directly to `event.target`** inside `touchstart` (which *will* continue firing on the detached node!) and explicitly removing them on `touchend`/`touchcancel` (or using `{ signal }` via `AbortController`) so no permanent reference leaks. *(Pointer Events solved this cleanly via explicit disconnected-node handling in PE L2/L3; see §3.5.)*

### 1.5 Event Types Table & Cancelability (L1 vs. L2)

| Event Type | Sync / Async | Bubbles | Composed (L2 §5.3) | Trusted Proximal Target | Cancelable (L1 §5.4) | Cancelable (L2 §§5.3–5.4) | Default Action |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `touchstart` | Sync | Yes | Yes | `Document`, `Element` | Yes | **Varies** | `undefined` (typically initiates scroll/gesture/mouse compat) |
| `touchmove` | Sync | Yes | Yes | `Document`, `Element` | Yes | **Varies** | `undefined` (typically panning/scrolling) |
| `touchend` | Sync | Yes | Yes | `Document`, `Element` | Yes | **Varies** | Varies: UA may dispatch `mousemove`, `mousedown`, `mouseup`, `click` |
| `touchcancel` | Sync | Yes | Yes | `Document`, `Element` | **No** | **No** | `none` |

**Critical Cancelability Evolutions (TE L1 → TE L2)**:
- **Uncancelable `touchmove` during scrolling (TE L2 §5.4)**: For maximum scroll performance (off-main-thread / compositor scrolling), once a UA starts scrolling in parallel with script execution — or observes that **no non-passive listeners** exist for the event (per WHATWG DOM §2.8) — the UA generates touch events with **`event.cancelable === false`**. Calling `preventDefault()` on an uncancelable `touchmove` is a silent no-op (browsers typically log a console warning).
- **`touchstart.preventDefault()` (L1 & L2 §5.5)**: Suppresses *all* default actions associated with the same active touch point, including scrolling, zooming, and compatibility mouse/`click` events.
- **`touchmove.preventDefault()` — L1 vs. L2 semantics change**:
  - *L1 §5.7*: Calling `preventDefault()` on the **first `touchmove`** prevents default actions for all subsequent `touchmove` events of that touch point.
  - *L2 §5.7*: The UA should suppress default actions caused by any `touchmove` **until at least one `touchmove` for that active touch point is *not* canceled**. Once a single `touchmove` goes uncanceled (letting scrolling start), whether canceling *later* `touchmove` events suppresses default actions is **implementation-dependent** (e.g., Chromium sets `cancelable: false` once compositor scrolling starts).
- **`touchend.preventDefault()` (L2 §5.6)**: Added in L2 to clarify legacy inconsistencies: if `touchend` is canceled, *"any sequence of touch events that includes this event **must not** be interpreted as a click"* (suppresses compatibility `mousemove`/`mousedown`/`mouseup`/`click` **without** blocking scrolling during the gesture).

---

## 2. Pointer Events: Levels 1, 2, 3 (REC 2026) & 4 (WD Oct 2026)

Pointer Events define a single hardware-agnostic abstract input model for `mouse`, `pen`, `touch`, and future pointing devices. `PointerEvent` inherits from `MouseEvent` → `UIEvent` → `Event`.

### 2.1 Specification Evolution: Level 1 → Level 2 → Level 3 → Level 4

| Version | Status & Date | Key Additions, Removals, and Breaking Changes (with `w3c/pointerevents` PRs) |
| :--- | :--- | :--- |
| **Level 1** ([TR](https://www.w3.org/TR/pointerevents1/)) | Superseded REC<br>24 Feb 2015 | Initial unified model: `pointerId`, `width`/`height` (default **`0`**, or UA-guessed typical size!), `pressure`, `tiltX`, `tiltY`, `pointerType`, `isPrimary`; `setPointerCapture`/`releasePointerCapture` (no `hasPointerCapture`); `ongotpointercapture`/`onlostpointercapture` on `Element`; `navigator.maxTouchPoints`; `touch-action: auto \| none \| [ pan-x \|\| pan-y ] \| manipulation`; explicit-only capture (no implicit touch capture); synchronous-style `lostpointercapture` on DOM removal. |
| **Level 2** ([TR](https://www.w3.org/TR/pointerevents2/)) | Superseded REC<br>04 Apr 2019 | • Added `tangentialPressure` (PR #87) and `twist` (PR #79).<br>• Added `Element.hasPointerCapture()` (PR #127).<br>• **Breaking**: `width`/`height` default changed from `0`/UA-guessed to **`1`** (PR #69).<br>• **Breaking**: **Implicit pointer capture** for direct manipulation (`touch`) before `pointerdown` (PR #129; boundary events PR #251).<br>• Delayed *Process Pending Pointer Capture* model except on implicit release (PR #122); no spurious boundary events during active capture (PR #138).<br>• All pointer events marked `composed: true` (PR #92).<br>• `GlobalEventHandlers` carries `ongotpointercapture`/`onlostpointercapture`; `[Exposed=Window]` on constructor (PR #218).<br>• Legacy mouse transition events decoupled from 1:1 PE mapping via *effective position of the legacy mouse pointer* (PR #56); primary pointer removal handled (PR #50).<br>• Clarified dynamic `touch-action` changes ignored mid-gesture (PR #43) and zoom ancestor walk (PR #24).<br>• Replaced `ownerDocument` tree wording with DOM `connected` (PR #246); added Security & Privacy section (PR #235). |
| **Level 3** ([TR](https://www.w3.org/TR/pointerevents3/)) | **Current W3C REC**<br>**30 June 2026** | • Added `altitudeAngle` (default **`π/2`**) & `azimuthAngle` (default `0`) (PR #316); removed WebIDL dictionary defaults for `tiltX`/`tiltY`/`altitudeAngle`/`azimuthAngle` (PR #323); made spherical↔tilt conversion **normative** (PR #324, #410).<br>• Added **`getCoalescedEvents()`** (`[SecureContext]`, PR #306, #318), **`getPredictedEvents()`** (PR #307), and **`pointerrawupdate`** (`[SecureContext]`, PR #306, #318).<br>• Changed **`click`, `auxclick`, and `contextmenu`** to **`PointerEvent`** (PR #317), **normatively NOT compatibility mouse events** (PR #418), with `Math.floor` coordinate rounding when only PE supports fractional coords (PR #404), MouseEvent `button`/`buttons` semantics (PR #531), and capture-aware dispatch algorithm (PR #494).<br>• Reserved **`pointerId = -1`** for non-pointing devices (changed from `0`, PR #345); normative `pointerId` uniqueness & session-scoped anti-fingerprinting rules (PR #411).<br>• **`pointerenter` & `pointerleave`** changed to **`composed: false`** (all other PEs remain `composed: true`).<br>• Added normative **Suppressing a pointer event stream** algorithm (PR #437); `pointercancel` must match last dispatched event's attributes (PR #464); clarified `pointercancel` on HTML drag initiation (PR #398).<br>• **Async/lazy removed-node pointer capture release** firing `lostpointercapture` at `document` on next *Process pending pointer capture* (PR #490); `previousTarget` + `needsOverEvent` boundary handling on DOM removal (PR #491).<br>• Normative stationary pointer boundary events on layout changes (PR #532).<br>• Refactored "touch" → **"direct manipulation"** throughout `touch-action` (PR #349, #350, #376); added `SHOULD` directional-lock clause (PR #351); noted `touch-action` does not cross `<iframe>` (PR #334).<br>• Sensor calibration precision caps against fingerprinting (PR #533).<br>• **Removed** unidirectional `touch-action` values (`pan-left`, `pan-right`, `pan-up`, `pan-down`) prior to REC due to lack of Gecko/WebKit implementations (PR #558). |
| **Level 4** ([TR](https://www.w3.org/TR/pointerevents/)) | W3C Working Draft<br>**08 October 2026** | • **Merged Mouse Events (§11) and Wheel Events (§12)** from UI Events (PR #564, merged 11 Feb 2026; UI Events WD 21 Feb 2026 now delegates Mouse & Wheel to Pointer Events).<br>• Added **`persistentDeviceId`** (`long`, default `0`, PR #495) for session-stable multi-device (e.g. multi-pen) identification.<br>• Restored/retained unidirectional CSS `touch-action` values: **`pan-left`, `pan-right`, `pan-up`, `pan-down`** (§7.1).<br>• Added **`WheelEvent.momentum`** (`boolean`, default `false`, PR #643/#645, May–Jun 2026) to mark inertial scroll wheel events.<br>• Formalized explicit `PointerEvent` (§3.2) and `MouseEvent` (§11.2) construction/dispatch algorithms (harmonized Aug–Oct 2026, PR #648, #652). |

### 2.2 Complete `PointerEvent` WebIDL & Property Table

#### WebIDL (PE L3 §4.1 + PE L4 §3.1 `persistentDeviceId`)

```webidl
dictionary PointerEventInit : MouseEventInit {
  long        pointerId = 0;
  double      width = 1;
  double      height = 1;
  float       pressure = 0;
  float       tangentialPressure = 0;
  long        tiltX;                  // No IDL default since PE L3 PR #323
  long        tiltY;                  // No IDL default since PE L3 PR #323
  long        twist = 0;
  double      altitudeAngle;          // No IDL default since PE L3 PR #323
  double      azimuthAngle;           // No IDL default since PE L3 PR #323
  DOMString   pointerType = "";
  boolean     isPrimary = false;
  long        persistentDeviceId = 0; // PE L4 (§3.1)
  sequence<PointerEvent> coalescedEvents = [];
  sequence<PointerEvent> predictedEvents = [];
};

[Exposed=Window]
interface PointerEvent : MouseEvent {
  constructor(DOMString type, optional PointerEventInit eventInitDict = {});
  readonly attribute long        pointerId;
  readonly attribute double      width;
  readonly attribute double      height;
  readonly attribute float       pressure;
  readonly attribute float       tangentialPressure;
  readonly attribute long        tiltX;
  readonly attribute long        tiltY;
  readonly attribute long        twist;
  readonly attribute double      altitudeAngle;
  readonly attribute double      azimuthAngle;
  readonly attribute DOMString   pointerType;
  readonly attribute boolean     isPrimary;
  readonly attribute long        persistentDeviceId; // PE L4 (§3.1)
  [SecureContext] sequence<PointerEvent> getCoalescedEvents();
  sequence<PointerEvent> getPredictedEvents();
};
```

> **Note on omitted `tiltX`/`tiltY`/`altitudeAngle`/`azimuthAngle` in `PointerEventInit` (PR #323)**: Because `tiltX`/`tiltY` and `altitudeAngle`/`azimuthAngle` are dual representations of the same transducer vector, leaving their WebIDL dictionary defaults unspecified allows the constructor to detect which pair an author passed and compute the other via the §4.1.5 conversion algorithm (falling back to the defaults `tiltX = 0`, `tiltY = 0`, `altitudeAngle = π/2`, `azimuthAngle = 0` when neither pair is provided).

#### Property Matrix (PE L3 §4.1 / PE L4 §3.1)

| Property | IDL Type | Init Default | Runtime Default (unsupported HW) | Range / Values | Unit | Measurable Property? | Level | Key Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `pointerId` | `long` | `0` | — | Signed 32-bit int; **`-1`** = non-pointing device | — | No | L1 | Unique among all active pointers in the **top-level browsing context**; MUST NOT leak across top-level contexts. UAs MAY reserve `0` or `1` for primary mouse. May recycle retired IDs or reuse per-session randomized IDs (must randomize across sessions). |
| `width` | `double` | `1` | **`1`** *(was `0` in L1)* | `[0, ∞)` (default `1`) | CSS px | Yes | L1 | X-axis magnitude of contact geometry bounding box. |
| `height` | `double` | `1` | **`1`** *(was `0` in L1)* | `[0, ∞)` (default `1`) | CSS px | Yes | L1 | Y-axis magnitude of contact geometry bounding box. |
| `pressure` | `float` | `0` | **`0.5`** when `buttons !== 0`, **`0`** otherwise | `[0, 1]` | normalized | Yes | L1 | Normalized tip pressure. **Always `0` on `pointerup`** (PE L3 §4.2.6). |
| `tangentialPressure` | `float` | `0` | `0` | `[-1, 1]` *(some HW `[0, 1]`)* | normalized | Yes | L2 | Barrel pressure / airbrush finger wheel; `0` = neutral position. |
| `tiltX` | `long` | *(none)* | `0` | `[-90, 90]` | degrees | Yes | L1 | Plane angle between Y–Z plane and plane containing transducer axis & Y axis; positive = right (`+X`). |
| `tiltY` | `long` | *(none)* | `0` | `[-90, 90]` | degrees | Yes | L1 | Plane angle between X–Z plane and plane containing transducer axis & X axis; positive = toward user (`+Y`). |
| `twist` | `long` | `0` | `0` | `[0, 359]` | degrees | Yes | L2 | Clockwise rotation of transducer around its own major axis. |
| `altitudeAngle` | `double` | *(none)* | **`π/2`** *(differs from TE L2 `0`!)* | `[0, π/2]` | radians | Yes | L3 | Angle from X–Y screen plane (`0` = flat, `π/2` = perpendicular). Chrome 86+, Firefox 131+, Safari 18.2+. |
| `azimuthAngle` | `double` | *(none)* | `0` | `[0, 2π]` | radians | Yes | L3 | Angle in X–Y plane of cap direction: `0` = `+X` (3 o'clock), clockwise (`π/2` = 6, `π` = 9, `3π/2` = 12). MUST be `0` when `altitudeAngle === π/2`. Chrome 86+, Firefox 131+, Safari 18.2+. |
| `pointerType` | `DOMString` | `""` | `""` | `"mouse"`, `"pen"`, `"touch"`, `""`, or vendor-prefixed | enum-like string | No | L1 | Empty string when device cannot be detected or for non-pointing-device `click`/`contextmenu`. |
| `isPrimary` | `boolean` | `false` | `false` | `true \| false` | boolean | No | L1 | Master pointer per `pointerType`. Only primary pointers produce compatibility mouse events. |
| `persistentDeviceId` | `long` | `0` | `0` | Signed 32-bit int; **`0`** = unidentifiable | — | No | **L4** | Session-scoped unique ID per physical pointing device (randomized per session). **Hardware caveat**: may be `0` on `pointerdown` and transition to a non-zero ID on later events in the same stroke if the digitizer lags reporting the hardware ID! Chrome/Edge 128+, Firefox 141+, Safari: No. |

**Anti-Fingerprinting Sensor Precision Recommendations (PE L3 §12 / PE L4 §14)**: To prevent fingerprinting via factory calibration fluctuations, the spec recommends clamping sensor outputs to:
- **Sizes & coordinates**: no finer than `1/10` of a discrete physical pixel.
- **Pressure**: at most **256** distinct values.
- **Angles**: no finer than **`0.1` degrees**.

### 2.3 Normative Spherical ↔ Tilt Conversion Equations (PE L3 §4.1.5 / PE L4 §3.1.5)

Let $\alpha = \text{altitudeAngle} \in [0, \pi/2]$ rad, $\phi = \text{azimuthAngle} \in [0, 2\pi]$ rad, $\theta_x = \text{tiltX} \cdot \frac{\pi}{180} \in [-\pi/2, \pi/2]$ rad, and $\theta_y = \text{tiltY} \cdot \frac{\pi}{180} \in [-\pi/2, \pi/2]$ rad.

#### Spherical $(\alpha, \phi)$ → Plane Tilt $(\text{tiltX}, \text{tiltY})$

For the non-boundary case $\alpha \neq 0$:

$$\theta_x = \arctan\!\left(\frac{\cos \phi}{\tan \alpha}\right), \qquad \theta_y = \arctan\!\left(\frac{\sin \phi}{\tan \alpha}\right)$$

$$\text{tiltX} = \text{round}\!\left(\theta_x \cdot \frac{180}{\pi}\right), \qquad \text{tiltY} = \text{round}\!\left(\theta_y \cdot \frac{180}{\pi}\right)$$

*(Note: when $\alpha = \pi/2$, $\tan \alpha \to +\infty$, yielding $\theta_x = \theta_y = 0$. When $\alpha = 0$, the pen lies flat in the X–Y plane and signs snap to $\pm 90^\circ$ per quadrant/axis as below. User agents **SHOULD** round the final integer `tiltX`/`tiltY` using ECMAScript `Math.round` rules.)*

#### Plane Tilt $(\text{tiltX}, \text{tiltY})$ → Spherical $(\alpha, \phi)$

For the non-boundary case $\text{tiltX} \notin \{0, \pm 90\}$ and $\text{tiltY} \notin \{0, \pm 90\}$:

$$\phi = \operatorname{atan2}(\tan \theta_y,\, \tan \theta_x) \pmod{2\pi}$$

$$\alpha = \arctan\!\left(\frac{1}{\sqrt{\tan^2 \theta_x + \tan^2 \theta_y}}\right)$$

#### Verbatim W3C Normative Reference Algorithms (PE L3 §4.1.5, Example 5)

```js
function spherical2tilt(altitudeAngle, azimuthAngle) {
  const radToDeg = 180 / Math.PI;
  let tiltXrad = 0;
  let tiltYrad = 0;

  if (altitudeAngle == 0) {
    // Pen is in the X-Y plane
    if (azimuthAngle == 0 || azimuthAngle == 2 * Math.PI) {
      tiltXrad = Math.PI / 2;                              // +X axis
    }
    if (azimuthAngle == Math.PI / 2) {
      tiltYrad = Math.PI / 2;                              // +Y axis
    }
    if (azimuthAngle == Math.PI) {
      tiltXrad = -Math.PI / 2;                             // -X axis
    }
    if (azimuthAngle == 3 * Math.PI / 2) {
      tiltYrad = -Math.PI / 2;                             // -Y axis
    }
    if (azimuthAngle > 0 && azimuthAngle < Math.PI / 2) {
      tiltXrad = Math.PI / 2;  tiltYrad = Math.PI / 2;
    }
    if (azimuthAngle > Math.PI / 2 && azimuthAngle < Math.PI) {
      tiltXrad = -Math.PI / 2; tiltYrad = Math.PI / 2;
    }
    if (azimuthAngle > Math.PI && azimuthAngle < 3 * Math.PI / 2) {
      tiltXrad = -Math.PI / 2; tiltYrad = -Math.PI / 2;
    }
    if (azimuthAngle > 3 * Math.PI / 2 && azimuthAngle < 2 * Math.PI) {
      tiltXrad = Math.PI / 2;  tiltYrad = -Math.PI / 2;
    }
  }
  if (altitudeAngle != 0) {
    const tanAlt = Math.tan(altitudeAngle);
    tiltXrad = Math.atan(Math.cos(azimuthAngle) / tanAlt);
    tiltYrad = Math.atan(Math.sin(azimuthAngle) / tanAlt);
  }
  return { tiltX: tiltXrad * radToDeg, tiltY: tiltYrad * radToDeg };
}

function tilt2spherical(tiltX, tiltY) {
  const tiltXrad = tiltX * Math.PI / 180;
  const tiltYrad = tiltY * Math.PI / 180;

  // Azimuth angle
  let azimuthAngle = 0;
  if (tiltX == 0) {
    if (tiltY > 0)      azimuthAngle = Math.PI / 2;
    else if (tiltY < 0) azimuthAngle = 3 * Math.PI / 2;
  } else if (tiltY == 0) {
    if (tiltX < 0)      azimuthAngle = Math.PI;
  } else if (Math.abs(tiltX) == 90 || Math.abs(tiltY) == 90) {
    // Insufficient information to determine azimuth
    azimuthAngle = 0;
  } else {
    const tanX = Math.tan(tiltXrad);
    const tanY = Math.tan(tiltYrad);
    azimuthAngle = Math.atan2(tanY, tanX);
    if (azimuthAngle < 0) azimuthAngle += 2 * Math.PI;
  }

  // Altitude angle
  let altitudeAngle = 0;
  if (Math.abs(tiltX) == 90 || Math.abs(tiltY) == 90) {
    altitudeAngle = 0;
  } else if (tiltX == 0) {
    altitudeAngle = Math.PI / 2 - Math.abs(tiltYrad);
  } else if (tiltY == 0) {
    altitudeAngle = Math.PI / 2 - Math.abs(tiltXrad);
  } else {
    altitudeAngle = Math.atan(
      1.0 / Math.sqrt(Math.pow(Math.tan(tiltXrad), 2) + Math.pow(Math.tan(tiltYrad), 2))
    );
  }
  return { altitudeAngle, azimuthAngle };
}
```

### 2.4 Primary Pointer Determination Rules (PE L3 §4.1.2 / PE L4 §3.1.2)

- **At most one primary pointer *per `pointerType`***: The first pointer to become active for a given `pointerType` (e.g., first finger down for `"touch"`) has `isPrimary === true`.
- **Multiple simultaneous primary pointers**: If a user simultaneously uses a mouse AND a touchscreen (or pen), *both* produce pointers with `isPrimary === true` (one per `pointerType`), and **both** produce compatibility mouse events (reconciled via the legacy mouse pointer position tracker, §6.2).
- **Multiple mouse hardware devices**: OSes generally aggregate trackpad + external mouse into one logical mouse cursor, so typically a single mouse pointer exists and is primary.
- **Zero primary pointers caveat (CRITICAL)**: It is **explicitly legal** for active pointers to exist with **no pointer having `isPrimary === true`**! Two scenarios cause this:
  1. **Primary pointer lifted mid-multitouch**: Finger 1 (`isPrimary: true`) and Finger 2 (`isPrimary: false`) are down; Finger 1 lifts. Finger 2 does **not** get promoted — it remains `isPrimary: false` until it lifts and a new gesture begins!
  2. **Cross-window / cross-application primary pointer**: On OSes where primary status is tracked device-wide across *all* applications, if Finger 1 touches another app/window outside the browser and Finger 2 touches inside the browser, the browser MAY fire events where Finger 2 (the *only* pointer visible to the page!) has `isPrimary: false`.

*(Gesture library takeaway: never blindly drop all `isPrimary === false` events if you support single-finger fallback after multi-touch handoff or split-screen tablets.)*

### 2.5 Chorded Button State Machine (`button` vs. `buttons`) (PE L3 §4.1.1 / PE L4 §3.1.1)

In Mouse Events, pressing a second button while another button is held fires a nested `mousedown`/`mouseup`. In Pointer Events, **`pointerdown` fires *only* on transition `buttons: 0 → non-zero`**, and **`pointerup` fires *only* on transition `buttons: non-zero → 0`**. All intermediate **chorded button** presses/releases fire **`pointermove`** (and `pointerrawupdate` in secure contexts)!

> **Exception**: For `click`, `auxclick`, and `contextmenu` (and compatibility mouse events), `button` and `buttons` **MUST follow the MouseEvent model**, *not* the PointerEvent transition rules (PE L3 §4.1.1.1, PR #531).

| Hardware Action / Contact | `button` (state *change* in PE) | `buttons` (current *bitmask*) | Binary Bit |
| :--- | :---: | :---: | :---: |
| No button/contact changed since last event (e.g., hover or drag move) | **`-1`** | `0` (if none held) or current mask | — |
| Left Mouse / Touch contact / Pen contact | **`0`** | **`1`** | `0x01` (`1 << 0`) |
| Right Mouse / Pen barrel button | **`2`** | **`2`** | `0x02` (`1 << 1`) |
| Middle Mouse | **`1`** | **`4`** | `0x04` (`1 << 2`) |
| X1 (Back) Mouse | **`3`** | **`8`** | `0x08` (`1 << 3`) |
| X2 (Forward) Mouse | **`4`** | **`16`** | `0x10` (`1 << 4`) |
| Pen eraser button | **`5`** | **`32`** | `0x20` (`1 << 5`) |

*(Watch the classic swap: Middle is `button = 1` but `buttons = 4`, whereas Right is `button = 2` and `buttons = 2`!)*

**Drag `button` divergence**: While dragging a mouse with the right button pressed and no button change, `pointermove.button === -1` (`buttons === 2`), whereas `mousemove.button === 2` (`buttons === 2`) (PE L3 §4.1.1.2 Note).

**Concrete Chorded Button Trace** (left down → right down → move → left up → right up):

| Step | Physical Action | Pointer Event Fired | `button` | `buttons` | Mouse Event Fired |
| :---: | :--- | :--- | :---: | :---: | :--- |
| 1 | Press Left button | `pointerdown` | `0` | `1` | `mousedown` (`button: 0, buttons: 1`) |
| 2 | Press Right button (Left still held) | **`pointermove`** *(NOT `pointerdown`!)* | **`2`** | **`3`** (`1 \| 2`) | `mousedown` (`button: 2, buttons: 3`) |
| 3 | Move mouse (both held) | `pointermove` | **`-1`** | `3` | `mousemove` |
| 4 | Release Left button (Right still held) | **`pointermove`** *(NOT `pointerup`!)* | **`0`** | **`2`** | `mouseup` (`button: 0, buttons: 2`) |
| 5 | Release Right button (none left) | `pointerup` | `2` | `0` | `mouseup` (`button: 2, buttons: 0`) |

### 2.6 Complete Pointer Event Types Table (PE L3 §4.1.3.1, §4.2 / PE L4 §3.1.3.1, §3.3)

For all 11 core pointer events, `UIEvent.detail` **SHOULD be `0`**, and legacy `fromElement`/`toElement` are encouraged to be `null`.

| Event Type | Interface | Bubbles | Composed | Cancelable | Default Action | Trusted `target` / `relatedTarget` | Special Rules |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- | :--- |
| `pointerover` | `PointerEvent` | Yes | Yes | Yes | None | Topmost target / `relatedTarget` = exited element (or `null`) | Fires before `pointerdown` for non-hover devices; also on layout changes under stationary uncaptured pointer. |
| `pointerenter` | `PointerEvent` | **No** | **No** *(was Yes in L2!)* | **No** | None | Entered element (incl. ancestors entering) / `relatedTarget` = exited element | Does not bubble; fired for element & ancestors whose descendant was entered. |
| `pointerdown` | `PointerEvent` | Yes | Yes | Yes | When primary: all default actions of `mousedown` (NOT viewport pan/zoom!) | Topmost target / `relatedTarget: null` | Canceling primary `pointerdown` sets `PREVENT MOUSE EVENT` flag (§6.2). Triggers implicit capture for direct manipulation before listeners run. |
| `pointermove` | `PointerEvent` | Yes | Yes | Yes | When primary: all default actions of `mousemove` (NOT viewport pan/zoom!) | Capture override or hit-test target (at final coalesced coord) / `relatedTarget: null` | Fires on coordinate, pressure, tangentialPressure, tilt, twist, width/height, or chorded-button change. Carries `getCoalescedEvents()` (≥1) & `getPredictedEvents()`. |
| `pointerrawupdate` | `PointerEvent` | Yes | Yes | **No** | None | Topmost target (at event's coord — may differ from `pointermove`!) / `relatedTarget: null` | **`[SecureContext]` ONLY**. Dispatched ASAP; fires before corresponding `pointermove`. Should NOT fire compat mouse events. |
| `pointerup` | `PointerEvent` | Yes | Yes | Yes | When primary: all default actions of `mouseup` | Capture override or hit-test target / `relatedTarget: null` | **`pressure` MUST be `0`**. Triggers `pointerout` → `pointerleave` on non-hover devices, then implicit capture release. |
| `pointercancel` | `PointerEvent` | Yes | Yes | **No** | None | Capture override or hit-test target / `relatedTarget: null` | Fires on stream suppression (§2.6.1). All sensor properties & coords MUST match the last dispatched event for that `pointerId`; coalesced/predicted lists MUST be empty. |
| `pointerout` | `PointerEvent` | Yes | Yes | Yes | None | Exited element / `relatedTarget` = entered element (or `null`) | Fires after `pointerup` (non-hover) and `pointercancel`, when stylus leaves hover range, or on layout shift. |
| `pointerleave` | `PointerEvent` | **No** | **No** *(was Yes in L2!)* | **No** | None | Exited element (and its descendants) / `relatedTarget` = entered element | Does not bubble; does not fire until pointer exits element *and all descendants*. |
| `gotpointercapture` | `PointerEvent` | Yes | Yes | **No** | None | Capturing element / `relatedTarget: null` | Other attributes copied from the pointer event triggering *Process pending pointer capture*. Does NOT fire compat mouse events. |
| `lostpointercapture` | `PointerEvent` | Yes | Yes | **No** | None | Former capturing element (or `document` if disconnected!) / `relatedTarget: null` | Same attribute-copy rule. Fired before any subsequent pointer event. Does NOT fire compat mouse events. |
| `click` *(PE L3)* | `PointerEvent` | Yes | Yes | Yes | Activation behavior | Capture target (if `pointerup` captured) else nearest common inclusive ancestor of `pointerdown` & `pointerup` | **NOT a compat mouse event**; `pointerdown.preventDefault()` MUST NOT suppress it. MouseEvent `button`/`buttons`. |
| `auxclick` *(PE L3)* | `PointerEvent` | Yes | Yes | Yes | Varies | Same as `click` | Same as `click` (non-primary button). |
| `contextmenu` *(PE L3)* | `PointerEvent` | Yes | Yes | Yes | Show context menu | Target of causing `pointerdown`/`pointerup` (`userEvent`) | Same as `click` (`pointerId: -1`, `pointerType: ""` if triggered via keyboard). |

#### 2.6.1 Suppressing a Pointer Event Stream (PE L3 §4.1.3.3 / PE L4 §3.1.3.3)

The UA **MUST** suppress a stream when:
1. UA opens a modal dialog or menu.
2. Pointer device is physically disconnected, or a hoverable stylus leaves detectable hover range.
3. Pointer is subsequently consumed by the UA for viewport panning or zooming (per `touch-action`).
4. As part of HTML Drag and Drop operation initiation (for the pointer initiating the drag — *only if `dragstart` is NOT canceled!*).

The UA **MAY** also suppress when: screen orientation changes while active; simultaneous pointer count exceeds device limit; accidental input detected (e.g., palm rejection).

**Normative suppression sequence (exact order)**:
1. Fire `pointercancel`
2. Fire `pointerout`
3. Fire `pointerleave`
4. **Implicitly release pointer capture** (if captured → fires `lostpointercapture`)

#### 2.6.2 Stationary Pointer Boundary Events (PE L3 §4.1.4)

When a layout change moves element hit-test boundaries under a **stationary, uncaptured** pointer (that neither moved nor changed any properties), the UA **MUST** fire `pointerout`/`pointerleave`/`pointerover`/`pointerenter` (and MAY delay them for performance), and **never** fires `pointermove`.

---

## 3. Pointer Capture Mechanics (PE L3 §5, §9 / PE L4 §4, §8)

### 3.1 `Element` Extension Interface

```webidl
partial interface Element {
  undefined setPointerCapture(long pointerId);
  undefined releasePointerCapture(long pointerId);
  boolean   hasPointerCapture(long pointerId);
};
```

- `hasPointerCapture(pointerId)` checks the **`pending pointer capture target override`** (NOT the active override!). Consequently, it returns `true` **immediately** after `setPointerCapture(pointerId)` — before `gotpointercapture` fires — and returns `true` inside a `pointerdown` listener when **implicit pointer capture** was set (PE L3 §5).

### 3.2 Exact Algorithms, Errors & Silent Failures

#### `element.setPointerCapture(pointerId)` (PE L3 §9.2 / PE L4 §8.2)

1. If `pointerId` does not match any **active pointer** → throw **`NotFoundError`** `DOMException`.
2. Let `pointer` be that active pointer.
3. If `element` is not **`connected`** (DOM) → throw **`InvalidStateError`** `DOMException`.
4. If `element`'s `node document` has a locked element (`DocumentOrShadowRoot.pointerLockElement` from Pointer Lock) → throw **`InvalidStateError`** `DOMException`.
5. If `pointer` is **not in the active buttons state** (`buttons === 0`, e.g., hovering mouse) **OR** `element`'s `node document` is not `pointer`'s **`active document`** (last document that received `pointerdown`/`pointermove`/`pointerup` for that `pointerId`) → **terminate silently** (no exception!).
6. Set `pending pointer capture target override` for `pointerId` to `element`.

#### `element.releasePointerCapture(pointerId)` (PE L3 §9.3 / PE L4 §8.3)

1. If `pointerId` does not match any **active pointer** (and not called by implicit release) → throw **`NotFoundError`** `DOMException`.
2. If `element.hasPointerCapture(pointerId)` is `false` → **terminate silently**.
3. Clear `pending pointer capture target override` for `pointerId`.

| Failure Condition | `setPointerCapture(id)` | `releasePointerCapture(id)` | `hasPointerCapture(id)` |
| :--- | :--- | :--- | :--- |
| `id` matches no active pointer (e.g., already lifted touch, fake ID, synthetic `-1`) | Throws `NotFoundError` | Throws `NotFoundError` *(suppressed during implicit release)* | Returns `false` |
| Element is disconnected (`!el.isConnected`) | Throws `InvalidStateError` | Silent no-op (`hasPointerCapture` is `false`) | Returns `false` |
| Document has active `pointerLockElement` | Throws `InvalidStateError` | Silent no-op (lock already released capture) | Returns `false` |
| Active pointer is hovering (`buttons === 0`, e.g. mouse with no button held) | **Silent no-op** | Silent no-op | Returns `false` |
| Element belongs to a different document than pointer's `active document` | **Silent no-op** | Silent no-op | Returns `false` |
| Element does not hold pending capture for `id` | *(Transfers capture from prior element)* | **Silent no-op** | Returns `false` |

> **Repeated calls while pending (PE L3 §9.2 Note, PR #537)**: If a second set/release call is made before *Process pending pointer capture* runs, the second call **overrides the first only if it succeeds**; if the second call fails (throws or returns silently), the first pending state **remains effective**. This includes a failed `releasePointerCapture` inside `pointerdown` on an implicitly captured touch pointer.

### 3.3 Pending vs. Active Capture Override & Processing Algorithm

Pointer capture uses a **two-slot lazy state machine** per `pointerId`:
- **`pending pointer capture target override`**: mutated immediately by `setPointerCapture()` / `releasePointerCapture()`.
- **`pointer capture target override`** (active): actually determines event retargeting.

#### *Process Pending Pointer Capture* (PE L3 §4.1.3.2 / PE L4 §3.1.3.2)

Runs automatically on **implicit release** AND at the start of firing **every PointerEvent *except*** `gotpointercapture`, `lostpointercapture`, `click`, `auxclick`, and `contextmenu`:

1. If `active` is set AND `active !== pending` → fire **`lostpointercapture`** at `active`.
2. If `pending` is set AND `pending !== active` → fire **`gotpointercapture`** at `pending`.
3. Set `active = pending` (if set), else clear `active`.

#### Boundary Events Interaction During *Fire a Pointer Event* (PE L3 §4.1.3)

When firing event `e` (say `pointermove` after `elB.setPointerCapture(id)` was called during `pointerdown` on `elA`):
1. Run *Process pending pointer capture* → fires `lostpointercapture` (at old capture target if any), then `gotpointercapture` (at `elB`), then commits `active = elB`.
2. Determine `target = active` (`elB`), substituting for the normal hit-test result.
3. Treat `target` as if the pointer moved from `previousTarget` (`elA`) to `elB` → fires boundary events **`pointerout`** / **`pointerleave`** (leaving `elA`) and **`pointerover`** / **`pointerenter`** (entering `elB`)!
4. Fire `e` (`pointermove`) at `elB`.
5. Save `previousTarget = elB`, reset `needsOverEvent = false`.

While `elB` holds active capture, **all pointer events (and compatibility mouse events) target `elB`** as if the pointer never left `elB` — even if physically dragged across the screen or outside the viewport (no spurious `pointerout`/`pointerleave` fire during capture). When capture is released on a hover-capable pointer, boundary events fire immediately to transition from `elB` back to the true hit-test element.

### 3.4 Implicit Pointer Capture for Direct Manipulation (PE L3 §9.4 / PE L4 §8.4)

Inputs implementing direct manipulation (touch, touchscreen stylus) **SHOULD behave exactly as if `target.setPointerCapture(pointerId)` were called immediately *before* any `pointerdown` listeners execute** (introduced in PE L2 via PR #129; breaking change from PE L1):
- Calling `e.target.hasPointerCapture(e.pointerId)` inside `pointerdown` returns `true`.
- If nothing calls `releasePointerCapture(e.pointerId)` before the next pointer event (`pointermove`/`pointerup`/`pointercancel`), **`gotpointercapture`** fires on `target` just before that next event.
- Calling `e.target.releasePointerCapture(e.pointerId)` inside `pointerdown` clears `pending` *before* it is ever processed — so **`gotpointercapture` never fires** and subsequent `pointermove` events follow normal hit testing (essential for finger-slide "piano key" / hover-across-children widgets!).
- Reassigning capture to a parent inside `pointerdown` (`container.setPointerCapture(e.pointerId)`) overrides `pending` directly to `container`.
- **Rationale**: Matches native touch conventions and Touch Events' implicit capture, letting UAs skip expensive hit-testing on every `touch` `pointermove` event without explicit opt-in.

*(UAs may also apply implicit capture for **all** pointer types, including mouse, on built-in form widgets like `<input type="range">`.)*

### 3.5 Disconnected Elements & Spec Changes (PE L1 → L2 → L3/L4)

| Aspect | Pointer Events L1 (§10.3) | Pointer Events L2 (§10.4) | Pointer Events L3 (§9.5) & L4 (§8.5) |
| :--- | :--- | :--- | :--- |
| **When captured node is removed from DOM** | Clear `pending` & `active` and fire `lostpointercapture` at `document` (worded as immediate/synchronous on DOM removal). | `SHOULD` clear `pending` & `active` and fire `lostpointercapture` at `document` (still implied synchronous dispatch during DOM mutation). | **Lazy / asynchronous (PR #490)**:<br>• When `active` is no longer `connected`, set `active` to `document`.<br>• When `pending` is no longer `connected`, clear `pending`.<br>Result: **`lostpointercapture` fires at `document` during the *next* *Process pending pointer capture*** (not synchronously inside `node.remove()`!). |
| **When *uncaptured* `previousTarget` is removed** | Unspecified | Unspecified | **PE L3 §4.1.3 (PR #491)**: Update `previousTarget` to the nearest still-`connected` parent along its event path and set `needsOverEvent = true` (forcing a fresh `pointerover` even if the next target equals that parent). |
| **Pointer Lock activation** | Unspecified | Must act as if `releasePointerCapture()` called. | Same: applying `requestPointerLock()` MUST release any active or pending pointer capture. |
| **Known open spec edge case** | — | — | `w3c/pointerevents#551`: Reparenting or moving a captured node to a *different* document before the next *Process pending pointer capture* runs. |

### 3.6 Impact of `setPointerCapture` on `click`, `auxclick`, and `contextmenu` (PE L3 §4.2.12.3 / PE L4 §3.3.12.3)

**Ordering reversal (PE L2 → PE L3)**:
- In **PE L2 (§10.4)**, `click` `SHOULD` be fired *before* `lostpointercapture`.
- In **PE L3 (§9.5 & §4.2.12.3, PR #494)**, `lostpointercapture` fires *immediately* after `pointerup` (before `click`), **yet `click`/`auxclick`/`contextmenu` still targets the capturing element!**

**Exact PE L3 §4.2.12.3 target-override algorithm** (given `event` ∈ `{click, auxclick, contextmenu}` and causing `userEvent`):
1. If `userEvent` is *not* a `PointerEvent` (e.g., `KeyboardEvent` Space on a checkbox) → standard UI Events dispatch; `pointerId = -1`, `pointerType = ""`.
2. If `event` is `contextmenu`, **OR** `userEvent` (`pointerup`) was dispatched **while the pointer was captured** → `target = userEvent.target` (the **capturing target**, even though `lostpointercapture` was already dispatched!).
3. Otherwise (`click` or `auxclick` where `pointerup` was **uncaptured**) → `target` = **nearest common inclusive ancestor** of the `pointerdown` and `pointerup` targets in the DOM at the moment `event` is dispatched.
4. For all three events, `PointerEvent`-specific attributes other than `pointerId` and `pointerType` MUST hold their default values (`width: 1`, `height: 1`, `pressure: 0`, `tiltX: 0`, `tiltY: 0`, `altitudeAngle: π/2`, `azimuthAngle: 0`, `isPrimary: false`, `twist: 0`, `tangentialPressure: 0`).
5. **Coordinate rounding rule (PE L3 §4.2.12.2, PR #404)**: If a UA implements CSSOM View `double` fractional coordinates *only* for `PointerEvent` (and not legacy `MouseEvent`), it **MUST** truncate `screenX/Y`, `pageX/Y`, `clientX/Y`, `x/y`, `offsetX/Y` on `click`, `auxclick`, and `contextmenu` to integer `long` using **`Math.floor`**.

*(Note: `dblclick` is NOT overridden to `PointerEvent` in PE L3; tracked in `w3c/pointerevents#507`.)*

---

## 4. Coalesced Events, Predicted Events & `pointerrawupdate` (PE L3 §4.2.5, §10 / PE L4 §3.3.5, §9)

High-refresh-rate digitizers (120 Hz–1000 Hz gaming mice, 240 Hz Apple Pencil / USI styluses) generate updates far faster than a 60 Hz display frame (~16.67 ms). To avoid overwhelming the main thread, browsers coalesce intermediate updates into frame-aligned `pointermove` events.

### 4.1 `getCoalescedEvents()` (PE L3 §§10.1, 10.3)

- **Security context**: Annotated **`[SecureContext]`** in WebIDL (`https://` or `localhost` only; method is hidden in insecure contexts).
- **Population rules**:
  - Trusted `pointermove` and `pointerrawupdate`: returns all raw un-coalesced `PointerEvent`s combined into this dispatch. **Always contains at least 1 event** (even if no batching occurred).
  - All other trusted event types (`pointerdown`, `pointerup`, `pointercancel`, `pointerover`, etc.): returns an **empty list `[]`**.
  - Untrusted events (`new PointerEvent(...)`): returns a clone of `PointerEventInit.coalescedEvents`.
- **Child event attributes** (PE L3 §10.3):
  - `cancelable = false`, `bubbles = false` (never dispatched in isolation).
  - `pointerId`, `pointerType`, `isPrimary`, `isTrusted` match the parent event.
  - **Re-dispatch quirk (PR #524)**: If a script re-dispatches a *trusted* event via `dispatchEvent()`, DOM flips the parent event's `isTrusted` to `false`, **while the child events in `coalescedEvents` retain `isTrusted === true`!**
  - `target` is dynamically updated to match the parent event's `target` whenever the parent's `target` changes (e.g., during Shadow DOM retargeting — PR #390).
  - Own `getCoalescedEvents()` and `getPredictedEvents()` return `[]`.
  - **Timestamps**: Chronologically sorted, **monotonically increasing** `timeStamp`, all **`<= parentEvent.timeStamp`**. *(Note: PE L3 §10.1 text contains a minor editorial typo referencing `getPredictedEvents` in the sentence describing the coalesced timestamp bound; it refers to `getCoalescedEvents`.)*
- **Non-duplication**: The parent `pointermove` is an accumulation/summary of its coalesced list — process **either** `e` **or** `e.getCoalescedEvents()`, never both.
- **Chronological flush invariant**: Before firing a state-transition event such as `pointerdown` or `pointerup`, the UA **MUST** flush and dispatch any buffered `pointermove` events (with their coalesced lists) first so event order matches physical input history (PE L3 §10.1 table).
- **Browser support (MDN)**: Chrome 58+, Edge 79+, Firefox 59+ (partial on Android 79+), Safari / iOS Safari **18.2+**.

### 4.2 `getPredictedEvents()` (PE L3 §§10.2, 10.3)

- **Security context**: **NOT** `[SecureContext]` in PE L3/L4 WebIDL.
- **Population rules**:
  - Trusted `pointermove`: returns zero or more UA-extrapolated future `PointerEvent`s estimated from recent trajectory, velocity, and past points.
  - All other trusted event types (including `pointerdown`, `pointerup`, `pointercancel`, and in practice `pointerrawupdate` for performance): returns **`[]`**.
  - Untrusted events: returns a clone of `PointerEventInit.predictedEvents`.
- **Child event attributes**: Same initialization & `target`-sync rules as coalesced events (`cancelable: false`, `bubbles: false`, own lists `[]`, same re-dispatch `isTrusted` quirk).
- **Timestamps**: Chronologically sorted, **monotonically increasing** `timeStamp`, all **`>= parentEvent.timeStamp`**.
- **Usage & lifetime**: Predicted points are **speculative** and valid *only until the next pointer event arrives* (a real event may even arrive *earlier* than a predicted timestamp). Low-latency inking pipelines clear/overwrite the previous predicted stroke tail on every `pointermove`, commit `getCoalescedEvents()`, then draw fresh `getPredictedEvents()`.
- **Privacy (PE L3 §12, PR #527)**: Prediction algorithms should rely *only* on preceding events of the **current gesture**, never cross-site user interaction history.
- **Browser support (MDN — Baseline 2024)**: Chrome 77+, Edge 79+, Firefox 89+, Safari / iOS Safari **18.2+**.

### 4.3 `pointerrawupdate` (PE L3 §4.2.5 / PE L4 §3.3.5)

- **Security context**: **`[SecureContext]` ONLY** (both event dispatch and `GlobalEventHandlers.onpointerrawupdate`).
- **Event flags**: `bubbles: true`, `composed: true`, **`cancelable: false`**, no default action, **SHOULD NOT** fire compatibility mouse events.
- **Timing**: Dispatched **as soon as possible** and as frequently as JavaScript can consume it (NOT delayed/aligned to display vsync frames like `pointermove`).
- **Still coalesces under backpressure**: If an earlier `pointerrawupdate` for the same `pointerId` is still queued in the event loop, the UA MAY coalesce the new hardware sample into it rather than queueing another task — so listeners **should still inspect `e.getCoalescedEvents()`**.
- **Ordering & equivalence invariants**:
  1. Whenever a platform update triggers both `pointerrawupdate` and `pointermove`, **`pointerrawupdate` MUST be dispatched *before* `pointermove`**.
  2. Except for `target` (which can differ because `pointermove` hit-tests at the *final* coalesced coordinate!), the **concatenation** of `getCoalescedEvents()` across all `pointerrawupdate`s since the previous `pointermove` matches the `getCoalescedEvents()` list of the next `pointermove`.
- **Performance tradeoff**: Adds main-thread wakeups at raw sensor rate (potentially 240–1000 Hz). Attach *only* when ultra-low-latency input processing (e.g., desynchronized `<canvas>` inking, WebXR/game input) truly benefits and the handler completes within sub-millisecond budgets; do **not** attach alongside redundant `pointermove` handlers doing duplicate work.
- **Browser support (MDN, Oct 2026)**: Chrome 77+, Edge 79+, **Firefox 148+** (desktop & Android), **Safari / iOS Safari: No support**.

---

## 5. The `touch-action` CSS Property (Deep Spec Algorithm)

Despite its historical name, `touch-action` governs **all direct manipulation pointer inputs** (including stylus scrolling on tablets/mobile, PE L3 §8 Note) — *not* indirect inputs like desktop mouse scrollbars or touchpad fake-wheel events. It controls **only** viewport panning and zooming; it **MUST NOT** affect text selection, link activation, or form controls (PE L3 §8.3).

### 5.1 Formal CSS Value Grammar Across Specifications

> **Frequently Missed Spec Fact**: **`pinch-zoom` is NOT defined in W3C Pointer Events L1, L2, L3, or L4** — it is defined in the **WHATWG Compatibility Standard**! And **`pan-left`/`pan-right`/`pan-up`/`pan-down` were removed from PE L3 REC** (PR #558) and deferred to **PE L4**.

| Specification | Formal Value Grammar |
| :--- | :--- |
| **PE L1 §9.1, L2 §9.1, L3 §8.1 (REC Jun 2026)** | `auto \| none \| [ pan-x \|\| pan-y ] \| manipulation` |
| **PE L4 §7.1 (WD Oct 2026)** | `auto \| none \| [ [ pan-x \| pan-left \| pan-right ] \|\| [ pan-y \| pan-up \| pan-down ] ] \| manipulation` |
| **WHATWG Compatibility Standard** (`#touch-action`) | `auto \| none \| [ [ pan-x \| pan-left \| pan-right ] \|\| [ pan-y \| pan-up \| pan-down ] \|\| pinch-zoom ] \| manipulation` |

*(In CSS Value Definition Syntax, `\|` = mutually exclusive choice, `\|\|` = one or more in any order. Therefore `pan-left pan-right` is **syntactically invalid** — use `pan-x`; `pan-up pan-down` is **invalid** — use `pan-y`; `pan-left pan-down pinch-zoom` is **valid**.)*

#### Formal CSS Property Definition Table (PE L3 §8.1 / PE L4 §7.1)

| Field | Value |
| :--- | :--- |
| **Name** | `touch-action` |
| **Initial** | `auto` |
| **Applies to** | **All elements *except***: non-replaced inline elements (e.g., `<span>`, `<a>` with default `display: inline`), table rows (`<tr>`), row groups (`<thead>`/`<tbody>`/`<tfoot>`), table columns (`<col>`), and column groups (`<colgroup>`). *(Matches CSS 2.1 elements supporting both `width` and `height`!)* |
| **Inherited** | **`no`** |
| **Percentages** | N/A |
| **Media** | `visual` |
| **Computed value** | Same as specified value |
| **Canonical order** | Per grammar |
| **Animation type** | Not animatable |

> **Trap with inline elements**: Putting `touch-action: none` on a `<span>` or inline `<a href>` is **silently ignored**! Set `display: inline-block` or `display: block` (or apply `touch-action` to a block ancestor).

### 5.2 `auto` vs. `manipulation` vs. `pan-x pan-y pinch-zoom`

| Value | Single-finger Panning | Continuous Multi-finger Zoom (`pinch-zoom`) | Discrete / Timed Multi-Activation Zoom (double-tap-to-zoom, double-tap-and-hold) & Other Non-Standard UA Gestures | 300 ms Click Delay |
| :--- | :---: | :---: | :---: | :---: |
| `auto` | Allowed | Allowed | **Allowed** | May apply (unless mobile viewport disables it) |
| `manipulation` | Allowed | Allowed | **Disallowed** (PE L3 §8.3) | **Removed** |
| `pan-x pan-y pinch-zoom` | Allowed | Allowed | **Disallowed** (WHATWG Compat declares `manipulation` an alias for `pan-x pan-y pinch-zoom`) | **Removed** |
| `pan-x pan-y` | Allowed | **Disallowed** | **Disallowed** | **Removed** |
| `pinch-zoom` | **Disallowed** | Allowed *(incl. multi-finger pan+zoom)* | **Disallowed** | **Removed** |
| `none` | **Disallowed** | **Disallowed** | **Disallowed** | **Removed** |

- **Subtle semantic wording**: In PE L3 §8.3 (which lacks the `pinch-zoom` keyword), `manipulation` explicitly permits panning and **continuous** zooming while forbidding timed multi-activation gestures (double-tap-to-zoom, double-tap-and-hold single-finger zoom). In WHATWG Compat (`#touch-action`), `manipulation` is defined as an **alias** for `pan-x pan-y pinch-zoom` (though note computed value of `manipulation` remains `manipulation`, "same as specified value"). Neither permits extra UA non-standard behaviors allowed by `auto`.
- **Accessibility warning (WCAG 1.4.4)**: Applying `touch-action: none` (or `pan-x`/`pan-y` without `pinch-zoom`) across large page regions inhibits pinch-to-zoom for low-vision users. For a horizontal carousel that shouldn't break zoom, prefer `touch-action: pan-y pinch-zoom`!

### 5.3 Ancestor-Chain Intersection Algorithm (PE L3 §8.2 / PE L4 §7.2)

Even though `touch-action` is **`Inherited: no`**, its *effective behavior* is evaluated by **walking up the ancestor chain and intersecting** every element's allowed behaviors:

1. **Element coordinate-space conformity**: A gesture *conforms to an element's `touch-action`* if the behavior is permitted in **the element's own coordinate space** (after CSS transforms!). For example, on an element with `transform: rotate(90deg)`, its local `pan-x` axis aligns with the **screen's Y axis**.
2. **Panning walk**: Allowed **iff** the gesture conforms to `touch-action` on **every** element from the hit-tested element up to (and including? — spec states *"between the hit tested element and its nearest inclusive ancestor that is a scroll container"* per CSS Overflow 3) the nearest inclusive ancestor **scroll container** capable of performing the scroll.
3. **Zooming walk**: Allowed **iff** the gesture conforms to `touch-action` on **every** element from the hit-tested element up to the **`document` element (`<html>`) of the top-level browsing context**.
4. **Shadow DOM (flat tree) vs. `<iframe>`**: Because CSS layout, containing blocks, and scroll containers are built from the **flat tree** (CSS Scoping), the ancestor walk crosses **Shadow DOM** slot/host boundaries normally. However, it explicitly **does NOT cross embedded browsing contexts (`<iframe>`)** (PE L3 §8.1 Note: setting `touch-action: none` on an `<iframe>` element has *zero* effect on panning/zooming *inside* the iframe document).

**Intersection Examples** (PE L3 §8.3 Examples 7–8 / PE L4 §7.3 Examples 9–11):
```html
<!-- Example A: Disjoint intersection → NO panning allowed! -->
<div style="overflow: auto;">
  <div style="touch-action: pan-y;">
    <div style="touch-action: pan-x;">
      <!-- Effective panning = {pan-x} ∩ {pan-y} = ∅ (equivalent to none for panning!) -->
    </div>
  </div>
</div>

<!-- Example B: Partial intersection → ONLY pan-left allowed! -->
<div style="overflow: auto;">
  <div style="touch-action: pan-y pan-left;">
    <div style="touch-action: pan-x;">
      <!-- Effective panning = {pan-left, pan-right} ∩ {pan-up, pan-down, pan-left} = {pan-left} -->
    </div>
  </div>
</div>

<!-- Example C: Nested scroll container resets panning walk for inner scroll -->
<div style="overflow: auto; touch-action: none;">
  <div style="overflow: auto; touch-action: pan-y;">
    <div><!-- Inner vertical scroll stops at inner scroll container (allowed!);
              outer scroll / zoom still hit outer touch-action: none --></div>
  </div>
</div>
```

### 5.4 Evaluation Timing, Dynamic Mutations & Direction Locking (PE L3 §8.2)

- **Evaluated ONLY at gesture start**: Once the UA begins a gesture and determines its direct manipulation status, **dynamic changes to `touch-action` MUST be ignored for the duration of that active pointer/action**. Mutating `el.style.touchAction = 'none'` inside a `pointerdown` (or `touchstart`) listener does **NOT** stop panning/zooming for that gesture; it only affects the *next* gesture!
- **Directional lock (`SHOULD`, PR #351)**: With `pan-*`, once a gesture starts in a *disallowed* direction, changing direction mid-gesture **SHOULD NOT** trigger UA panning while the finger remains down (e.g., on `touch-action: pan-y`, dragging horizontally then curving vertically continues firing JS `pointermove` without starting vertical scroll).
- **Axis lock & direction reversal (PE L3 §8.3)**: Once UA panning *has* started in an allowed direction, the user **MAY reverse direction** along that axis even if starting in the reverse direction is disallowed (e.g., `pan-left` allows starting a scroll left, then reversing right in the same continuous pan). However, when restricted to a single axis (`pan-x` or `pan-y`), the user **cannot switch axes** mid-pan.
- **Pointer stream cancellation timing (PE L3 §8.1)**: Immediately *before* starting to pan or zoom, if `pointerdown` was fired and neither `pointerup` nor `pointercancel` has fired yet, the UA **MUST** run *Suppress a pointer event stream* (`pointercancel` → `pointerout` → `pointerleave` → `lostpointercapture`).
- **Fling/inertia interruption note (PE L3 §8.1)**: Whether touching down *while an inertial fling scroll is still coasting* fires pointer events or is swallowed to stop/extend the fling is intentionally **UA-defined**.

### 5.5 Multi-Touch with Different `touch-action` Values

- **W3C PE L3 §8.2 / PE L4 §7.2 Note**: *"Methods for processing or associating the `touch-action` values of multiple concurrent pointers is **out of scope** for this specification."*
- **WHATWG Compat (`#touch-action`)**: Explicitly states that for `pinch-zoom` to occur, **all fingers must start on an element with pinch-zoom enabled** (`pinch-zoom`, `manipulation`, or `auto` — intersecting each finger's ancestor chain so none disables it). In practice, engines intersect the effective `touch-action` bitmasks across all participating touch points.

### 5.6 Unidirectional `pan-left` / `pan-right` / `pan-up` / `pan-down` Semantics (The #1 Misunderstood Rule!)

> **CRITICAL**: The keyword names the direction the **viewport / scroll position moves** (i.e., the direction of content scrolling / **which side's hidden content is revealed**), which is **OPPOSITE** to the physical finger drag direction on standard direct-manipulation ("natural scroll") touchscreens!

| CSS Value | Viewport Scroll / Offset Change | Hidden Content Revealed | Physical Finger Drag Direction | Browser Support (MDN, Apr 2026) |
| :--- | :--- | :--- | :--- | :--- |
| **`pan-left`** | Scrolls **left** (`scrollLeft` decreases) | Content to the **left** | Finger drags **RIGHT** (`+X`) | Chrome 55+, Edge 79+, **Firefox: No, Safari: No** |
| **`pan-right`** | Scrolls **right** (`scrollLeft` increases) | Content to the **right** | Finger drags **LEFT** (`-X`) | Chrome 55+, Edge 79+, **Firefox: No, Safari: No** |
| **`pan-up`** | Scrolls **up** (`scrollTop` decreases) | Content **above** | Finger drags **DOWN** (`+Y`) | Chrome 55+, Edge 79+, **Firefox: No, Safari: No** |
| **`pan-down`** | Scrolls **down** (`scrollTop` increases) | Content **below** | Finger drags **UP** (`-Y`) | Chrome 55+, Edge 79+, **Firefox: No, Safari: No** |

**Verified directly against PE L4 §7.3 (and leftover note in PE L3 §8.3)**:
1. **Pull-to-refresh at `scrollTop === 0`**: Set `touch-action: pan-x pan-down` when at top (`scrollTop === 0`), and `pan-x pan-y` otherwise. Dragging finger **UP** (scrolling *down*, `pan-down`) is handled natively; dragging finger **DOWN** (scrolling *up* past top, `pan-up`, disallowed!) is delivered to JavaScript `pointermove`!
2. **Horizontal carousel at its right-most extent**: Normally `touch-action: pan-y`. Once scrolled to the far right edge, change to `touch-action: pan-y pan-right` so a *new* finger drag to the **LEFT** (scrolling viewport *right*, `pan-right`) passes through to natively scroll an outer horizontal container!

*(Base values `auto`, `none`, `pan-x`, `pan-y`, `manipulation` are Baseline Widely Available: Chrome 36+, Edge 12+, Firefox 52+, Safari 13+ / iOS 9.3+ [`manipulation` in iOS 9.3, `none`/`pan-x`/`pan-y`/`pinch-zoom` in iOS 13+]. `pinch-zoom`: Chrome 56+, Edge 12+, Firefox 85+, Safari 13+.)*

---

## 6. Event Ordering & Compatibility Mouse Mapping

### 6.1 Why `pointerdown.preventDefault()` Does NOT Suppress Scrolling

In Touch Events, scrolling is a default action of `touchstart`/`touchmove`, forcing browsers to block compositor-thread scrolling on main-thread JS listeners unless marked `{ passive: true }`. **Pointer Events intentionally decoupled scrolling from `preventDefault()`** (PE L3 §4.1.3.1):

> *"Viewport manipulations (panning and zooming) — generally, as a result of a direct manipulation interaction — are intentionally **NOT** a default action of pointer events, meaning that these behaviors (e.g. panning a page as a result of moving a finger on a touchscreen) **cannot be suppressed by canceling a pointer event**. Authors must instead use `touch-action`..."*

Calling `pointerdown.preventDefault()` *only* sets the `PREVENT MOUSE EVENT` flag (suppressing `mousedown`/`mousemove`/`mouseup` compatibility events) and cancels `mousedown`'s own default actions (such as focus/text selection initiation on mouse). It **never** stops touch panning/zooming, and it **never** stops `click`/`auxclick`/`contextmenu`.

### 6.2 `PREVENT MOUSE EVENT` Flag & Legacy Mouse Pointer Position (PE L3 §11 / PE L4 §10)

Compatibility mouse mapping is an **OPTIONAL** feature of Pointer Events, applying **only to primary pointers** (`isPrimary === true`). `gotpointercapture`, `lostpointercapture`, and `pointerrawupdate` do **not** generate compatibility mouse events.

- **Key invariants of `PREVENT MOUSE EVENT`**:
  - Scoped **per `pointerType`** (e.g., canceling a `"touch"` `pointerdown` does not block `"mouse"` events).
  - **Set** *only* when a primary **`pointerdown`** event is canceled (`defaultPrevented === true`). Cannot be set from a `{ passive: true }` listener.
  - **Cleared** immediately after dispatching **`pointerup`** or **`pointercancel`** for that `pointerType`.
  - **Never prevents hovering mouse events** (only applies while pointer is down).
  - **Never prevents mouse boundary events**: `mouseover`, `mouseout`, `mouseenter`, `mouseleave` are *always* fired regardless of the flag!
  - **Never prevents `click`, `auxclick`, or `contextmenu`** (PE L3 §11: these are `PointerEvent`s, NOT compatibility mouse events!).
  - On `pointercancel`, if the flag is **not** set, the spec maps it to **`mouseup` fired at `window`**.
  - **Detached target fallback (PE L3 §11)**: If the pointer event's target is no longer participating in its `ownerDocument`'s tree when firing the mapped mouse event, fire the mouse event at its nearest ancestor (at removal time) still in the tree.

- **Tracking the effective position of the legacy mouse pointer (PE L3 §11.1)**: Because multiple primary pointers of *different* `pointerType`s (e.g., mouse + touch) can act concurrently, UAs maintain a single conceptual legacy cursor target `P_legacy`. Right before firing a primary `pointerdown`, `pointerup`, `pointermove`, or `pointerleave` at `window`, if target `T !== P_legacy`, the UA fires `mouseout`/`mouseleave`/`mouseover`/`mouseenter` transitioning from `P_legacy` to `T`, then sets `P_legacy = T` (unset for `window` `pointerleave`).

- **Mapping algorithm — Hover-capable devices (PE L3 §11.2, e.g., mouse, hoverable pen)**:
  1. If `!isPrimary` → dispatch pointer event; stop.
  2. If `pointerdown`/`pointerup`/`pointermove` or `window` `pointerleave` → run §11.1 mouse transition events.
  3. Dispatch the pointer event.
  4. If `pointerdown` and canceled → set `PREVENT MOUSE EVENT` for `pointerType`.
  5. If `PREVENT MOUSE EVENT` is **unset**, fire `mousedown` (for `pointerdown`), `mousemove` (for `pointermove`), `mouseup` (for `pointerup`), or `mouseup` at `window` (for `pointercancel`).
  6. If `pointerup` or `pointercancel` → clear `PREVENT MOUSE EVENT` for `pointerType`.

- **Mapping algorithm — Non-hover-capable devices (PE L3 §11.3, e.g., touchscreen)**:
  Identical to §11.2, **except** an extra step inserted at step 2:
  - *If the event is `pointerover` and `pointerdown` has not yet been dispatched for this pointer → fire a `mousemove` event first* (for legacy mouse code expecting `mousemove` before activation).

- **Interleaved vs. Delayed/Grouped Dispatch (PE L3 §11 Note)**: The spec's interleaved order is *not* mandatory; UAs **MAY delay and group** all compatibility mouse events until after `pointerup` while running gesture heuristics (the norm on mobile touchscreens: e.g., Chromium/WebKit/Gecko wait until tap confirmation at `touchend`/`pointerup`).

### 6.3 Touch Events + Pointer Events Coexistence

- **No double mouse events (PE L3 §11.3, NORMATIVE, PR #413)**: If a UA supports *both* Touch Events and Pointer Events, it **MUST NOT** generate *both* PE compatibility mouse events and TE fallback mouse events.
- **No normative PE↔TE ordering in PE spec**: PE L3 §1 Note explicitly declines to specify how Touch Events and Pointer Events interact when both are supported, pointing to the [Touch Events Community Group](https://www.w3.org/community/touchevents/).
- **De-facto cross-browser ordering**: As documented in the **W3C Event Timing API §1.2** (WD 13 Nov 2026) and implemented in Chromium, Gecko, and WebKit, **Pointer Events fire before their paired Touch Events** for each physical input sample:
  `pointerover` → `pointerenter` → `pointerdown` → `touchstart` → (`gotpointercapture` → `pointermove` → `touchmove`)* → `pointerup` → `pointerout` → `pointerleave` → `lostpointercapture` → `touchend` → *(compat mouse events if clean tap & uncanceled)* → `click`.
  *(Exact positioning of `lostpointercapture` vs `touchend` and whether `touchstart` vs `pointerdown` fires first on older browsers can vary slightly across engine versions; avoid mixing TE and PE listeners for the same gesture!)*

### 6.4 Complete Event Ordering Reference (8 Scenarios)

*(Parentheses indicate implicit capture events for touch when `releasePointerCapture` is not called, or optional events depending on movement/first-tap state.)*

#### (a) Hover-Capable Pointer (`mouse`) — Hover, Press, Move, Release, Click
```text
[approach]  mouseover → mouseenter* → pointerover → pointerenter* → pointermove → mousemove
[press]     pointerdown → mousedown → (focus)
[drag]      (pointerrawupdate)* → pointermove → mousemove   [repeated]
[release]   pointerup → mouseup → click
[move away] pointerout → pointerleave* → mouseout → mouseleave*
```
*\*Per PE L3 §11.2, step 2 dispatches mouse transition events right before `pointerdown`/`pointerup`/`pointermove`; `pointerenter`/`pointerleave`/`mouseenter`/`mouseleave` do not bubble. If `pointerdown` is canceled, `mousedown`, drag `mousemove`, and `mouseup` are suppressed, while boundary events and `click` still fire.*

#### (b) Non-Hover-Capable Pointer (`touch`) — Single Tap (PE L3 §11.3 Normative Note vs. Real-World TE+PE)
**PE L3 §11.3 canonical (interleaved, PE-only view)**:
```text
mousemove → pointerover → pointerenter → mouseover → mouseenter → pointerdown → mousedown
  → [pointermove → mousemove]* (tiny/zero movement within tap slop)
  → pointerup → mouseup → pointerout → pointerleave → (lostpointercapture) → mouseout → mouseleave → click
```
**Typical mobile browser (grouped compat mouse events, TE+PE active, first tap on element)**:
```text
pointerover → pointerenter → pointerdown → touchstart
  → [gotpointercapture → pointermove → touchmove]* (if movement occurs before lift)
  → pointerup → pointerout → pointerleave → (lostpointercapture) → touchend
  → mouseover → mouseenter → mousemove → mousedown → (focus) → mouseup → click
```
*(In PE L3, if zero `pointermove` events occur, `gotpointercapture` fires right before `pointerup` via implicit capture, then `lostpointercapture` right after `pointerup`.)*

#### (c) `touch` Scroll / Pan (`touch-action: auto` or `pan-y`, vertical drag)
```text
pointerover → pointerenter → pointerdown → touchstart
  → gotpointercapture → pointermove → touchmove   (within browser scroll-slop threshold)
  [UA commits to native vertical scroll]
  → pointercancel → pointerout → pointerleave → lostpointercapture
  → [touchmove (cancelable: false) ...]*           (in browsers that stream passive/async touchmoves during scroll;
                                                    note some engines fire touchcancel instead!)
  → touchend (cancelable: false)                   (or already ended via touchcancel)
  [NO mousedown, NO mouseup, NO click!]
```
*(Note: under PE L3 §11.3 pure mapping without delayed-mouse heuristics, `pointercancel` would fire `mouseup` at `window` if `PREVENT MOUSE EVENT` is unset; mobile browsers deferring compat mouse events until tap confirmation emit no mouse events at all during a scroll.)*

#### (d) `touch` Multi-Touch (2 Fingers Down, Move, Finger 1 Lifts, Finger 2 Lifts)
```text
[F1 down]  pointerover(id:1, primary:true) → pointerenter(1) → pointerdown(1, primary:true)
           → touchstart(touches:[1], changed:[1])
[F2 down]  pointerover(id:2, primary:false) → pointerenter(2) → pointerdown(2, primary:false)
           → touchstart(touches:[1,2], changed:[2])
           (NO compat mouse events for id:2 because isPrimary === false!)
[both mv]  gotpointercapture(1) → pointermove(1, primary:true)
           → gotpointercapture(2) → pointermove(2, primary:false)
           → touchmove(touches:[1,2], changed:[1,2])
[F1 up]    pointerup(1, primary:true) → pointerout(1) → pointerleave(1) → lostpointercapture(1)
           → touchend(touches:[2], changed:[1])
           (At this instant, ONLY id:2 is active and isPrimary === false — NO primary touch exists!)
[F2 mv]    pointermove(2, primary:false) → touchmove(touches:[2], changed:[2])
[F2 up]    pointerup(2, primary:false) → pointerout(2) → pointerleave(2) → lostpointercapture(2)
           → touchend(touches:[], changed:[2])
           (Typically NO mouse/click events for multi-touch gestures, TE L2 §9 Note & PE L3 §11 Note.)
```

#### (e) `touch` with `pointerdown.preventDefault()` (Non-Passive Listener)
- Sets `PREVENT MOUSE EVENT` for `pointerType = "touch"`.
- **Suppresses**: `mousedown`, drag `mousemove`, `mouseup` (compatibility mouse events).
- **Does NOT suppress**: initial pre-`pointerover` `mousemove` (already fired in interleaved mode), `mouseover`, `mouseenter`, `mouseout`, `mouseleave`, **`click`**, `auxclick`, `contextmenu`, Touch Events (`touchstart`/`touchmove`/`touchend`), or **native touch scrolling**!
```text
[PE L3 §11.3 note sequence]
mousemove → pointerover → pointerenter → mouseover → mouseenter
  → pointerdown [preventDefault() called!]
  → [pointermove]*            (NO mousedown, NO mousemove!)
  → pointerup                 (NO mouseup!)
  → pointerout → pointerleave → mouseout → mouseleave
  → click                     (STILL FIRES! click is a PointerEvent, not a compat mouse event!)
```

#### (f) `touch` with `touchstart.preventDefault()` (Non-Passive Listener, TE L1 & L2 §5.5, §9)
- Prevents **all** default actions for that active touch point: **blocks native scrolling/zooming** AND **suppresses all compatibility mouse events AND `click`**!
- Pointer Events themselves (`pointermove`, `pointerup`, `pointerout`, `pointerleave`) **continue to fire** (and `pointercancel` does *not* fire for scroll since scroll was blocked).
```text
pointerover → pointerenter → pointerdown → touchstart [preventDefault() called!]
  → [gotpointercapture → pointermove → touchmove]*
  → pointerup → pointerout → pointerleave → lostpointercapture → touchend
  [NO mousemove, NO mousedown, NO mouseup, NO click; NO scrolling!]
```

#### (g) `touch` with `touchmove.preventDefault()` (Non-Passive Listener, TE L2 §§5.7, 9)
- **Before scroll starts** (`touchmove.cancelable === true`): suppresses scrolling for every canceled `touchmove` until an uncanceled `touchmove` occurs (L2 §5.7). Per TE L2 §9, if `touchmove` is canceled, **no mouse or `click` events should fire** — *real-world caveat*: on a tap where finger jitter stays under slop and the browser suppresses `touchmove`, `touchmove` never fires so `click` still fires; when `touchmove` *does* fire and is canceled, Chromium historically allowed `click` inside tap-slop whereas iOS Safari suppressed `click`.
- **After scroll has already started** (`touchmove.cancelable === false`): `preventDefault()` is a **no-op**; scrolling continues unabated.

#### (h) `touch` with `touchend.preventDefault()` (TE L2 §§5.6, 9)
- Does **NOT** interfere with scrolling during the gesture (because scroll happens before lift).
- On a clean tap (where `touchend.cancelable === true`), **MUST NOT be interpreted as a click**: suppresses all fallback `mousemove`, `mousedown`, `mouseup`, and `click` events!
```text
pointerover → pointerenter → pointerdown → touchstart
  → [pointermove → touchmove]*
  → pointerup → pointerout → pointerleave → lostpointercapture
  → touchend [preventDefault() called!]
  [NO mousemove, NO mousedown, NO mouseup, NO click!]
```
*(Caveat: if a scroll occurred during the gesture, UAs may deliver `touchend` with `cancelable: false`.)*

---

## 7. Passive Event Listeners & Interacting Web Standards

### 7.1 Passive Event Listeners (WHATWG DOM §§2.2, 2.7, 2.8)

#### WebIDL (`https://dom.spec.whatwg.org/#interface-eventtarget`)

```webidl
dictionary EventListenerOptions {
  boolean capture = false;
};

dictionary AddEventListenerOptions : EventListenerOptions {
  boolean     passive;       // Tri-state internally: null if omitted!
  boolean     once = false;
  AbortSignal signal;
};
```

#### Verbatim *Default Passive Value* Algorithm (WHATWG DOM §2.7)

When `options.passive` is omitted (`null`), `add an event listener` computes the **default passive value** given `(type, eventTarget)`:

1. Return **`true`** if **all** of the following are true:
   - `type` is one of **`"touchstart"`**, **`"touchmove"`**, **`"wheel"`**, or **`"mousewheel"`**.
   - `eventTarget` is:
     - a **`Window`** object, **OR**
     - a node whose node document is `eventTarget` (i.e., **`Document`**), **OR**
     - a node whose node document's document element is `eventTarget` (i.e., **`document.documentElement`** / `<html>`), **OR**
     - a node whose node document's body element is `eventTarget` (i.e., **`document.body`**).
2. Otherwise, return **`false`**.

*(Note: `touchend`, `touchcancel`, and all `pointer*` events still default to `passive: false` on all targets! For non-root elements like a `<div>`, `touchstart`/`touchmove`/`wheel` also default to `passive: false`.)*

#### Dispatch Mechanics & *Observing Event Listeners* (WHATWG DOM §§2.2, 2.8)

- Each `Event` carries an internal **`in passive listener flag`**. While invoking a listener whose `passive` boolean is `true`, the flag is set.
- `preventDefault()` calls *set the canceled flag*: it sets `canceled flag` **only if** `event.cancelable === true` **AND** `in passive listener flag` is unset; otherwise it does nothing (UAs are encouraged to emit a console warning).
- **§2.8 Observing event listeners**: If a UA observes that **zero non-passive listeners** exist along an event's path, it may clear `event.cancelable` to `false` and start scrolling **in parallel** on the compositor thread without waiting for JS.
- **Overriding the default**: To call `preventDefault()` on `touchstart`, `touchmove`, `wheel`, or `mousewheel` at the document/window level, authors **must explicitly pass `{ passive: false }`**. *(Note: `removeEventListener` matches only `(type, callback, capture)` — `passive` is ignored when removing a listener!)*
- **Browser rollout notes**: Chrome shipped the default-passive intervention in Chrome 56 (`touchstart`/`touchmove`) and Chrome 73 (`wheel`/`mousewheel`); standardized in WHATWG DOM. Legacy Safari historically lagged `wheel` default-passive, so passing `{ passive: true }` explicitly when you don't call `preventDefault()` remains good practice.

### 7.2 Interacting CSS, HTML & Navigator Primitives

| Primitive | Specification | Grammar / Type & Initial | Inherited? | Key Gesture & Touch Rules / Caveats |
| :--- | :--- | :--- | :---: | :--- |
| **`overscroll-behavior`**<br>(`-x`, `-y`, `-inline`, `-block`) | [CSS Overscroll Behavior 1](https://www.w3.org/TR/css-overscroll-1/) ([ED](https://drafts.csswg.org/css-overscroll-1/)) | TR: `[ contain \| none \| auto ]{1,2}`<br>ED adds **`chain`**<br>Initial: `auto auto` | No | Applies to **scroll containers** only. Controls boundary default actions when scroll hits an edge (non-overflowing scroll containers are *always* at a boundary!).<br>• **`auto`**: normal scroll chaining + local overscroll affordance (bounce/glow) + navigation (pull-to-refresh, swipe back/forward).<br>• **`contain`**: blocks **non-local** actions (scroll chaining to ancestors, pull-to-refresh, edge-swipe history nav); keeps **local** bounce/glow.<br>• **`none`**: blocks *both* non-local and local overscroll affordances.<br>• **`chain`** *(ED)*: allows non-local scroll chaining/nav while suppressing local bounce/glow.<br>**Viewport rule**: Viewport participates via `document.scrollingElement` (`<html>` in standards mode — apply to `html`, *not* `body`, to reliably disable pull-to-refresh!). Fixed/viewport-stuck sticky elements **must not** visually overscroll with the root scroller, and overscroll must not change `getBoundingClientRect()`. Programmatic scrolls never trigger boundary default actions. |
| **`user-select`** | [CSS UI Level 4](https://www.w3.org/TR/css-ui-4/) (WD 20 Jan 2026) | `auto \| text \| none \| contain \| all`<br>Initial: `auto` | **No** *(spec)* | Applies to all elements (optionally `::before`/`::after`; MUST NOT apply to `::first-line`/`::first-letter`).<br>• Essential on custom drag/press/long-press controls so touch hold doesn't trigger OS text selection (remember: `touch-action: none` does **NOT** stop text selection!).<br>• **Selective inheritance via `auto`**: `::before`/`::after` → `none`; editable elements → `contain`; parent used value `all` → `all`; parent used value `none` → `none`; else `text`.<br>• **Caveats**: Chromium/WebKit historically implement `user-select` as inherited (with fixes to match used-value behavior). `contain` is defined in CSS UI 4 (renamed from IE's `element`) but lacks broad browser support. `Selection` API objects can still programmatically span `user-select: none` nodes. |
| **`scroll-snap-*`**<br>(`-type`, `-align`, `-stop`, `scroll-padding`, `scroll-margin`) | [CSS Scroll Snap 1](https://www.w3.org/TR/css-scroll-snap-1/) ([ED](https://drafts.csswg.org/css-scroll-snap-1/)) | `scroll-snap-type`: `none \| [ x \| y \| block \| inline \| both \| pair* ] [ mandatory \| proximity ]?` (Initial: `none`; omitted strictness → `proximity`)<br>`scroll-snap-align`: `[ none \| start \| end \| center ]{1,2}` (Initial: `none`)<br>`scroll-snap-stop`: `normal \| always` (Initial: `normal`) | No | Declarative, compositor-thread carousel/paging replacement for JS swipe recognizers.<br>• `mandatory`: *must* land on a snap position when idle (caution: unreachable content between non-adjacent siblings on small viewports). `proximity`: snaps only near a snap position.<br>• `scroll-snap-stop: always` prevents fast touch flings from skipping past intermediate snap points.<br>• `pair` *(latest CSSWG ED)*: 2D point-snapping (requires non-`none` alignment in both axes).<br>• Note: `scroll-padding` on `<html>` applies to the document viewport (NOT propagated from `<body>`). |
| **`cursor`** | [CSS UI Level 4 §5.1](https://www.w3.org/TR/css-ui-4/) | `[ <cursor-image>, ]* <cursor-predefined>`<br>Initial: `auto` | **Yes** | Provides hover affordances for mouse/stylus (`grab`, `grabbing`, `move`, `pointer`, `*-resize`, `none`).<br>• **iOS Safari historical quirk**: For `click` / compatibility mouse event delegation to bubble up to `document` from non-interactive elements (e.g., `<div>`), iOS Safari requires either an interactive tag (`<a>`, `<button>`, form control), a click/mouse listener on an ancestor below `body`, OR **`cursor: pointer`** on the target or an ancestor! |
| **HTML Drag & Drop**<br>(`draggable`, `dragstart`) | [HTML Living Standard](https://html.spec.whatwg.org/multipage/dnd.html) | `draggable="true \| false \| auto"`<br>*(note `<img>` & `<a href>` are draggable by default!)* | No | **Interaction with Pointer Events (PE L3 §4.1.3.3)**: When a drag initiates, `dragstart` fires first on the source node.<br>• If **`dragstart.preventDefault()`** is called → drag is aborted and **NO `pointercancel` fires**.<br>• If `dragstart` is **NOT** canceled → the UA **MUST suppress the pointer event stream** (`pointercancel` → `pointerout` → `pointerleave` → `lostpointercapture`) and take over with `drag`/`dragenter`/`dragover`/`dragleave`/`drop`/`dragend`.<br>• **Classic custom-drag trap**: Dragging an `<img>` or `<a href>` with mouse Pointer Events fails silently with `pointercancel` unless you set `draggable="false"` or cancel `dragstart`! |
| **`navigator.maxTouchPoints`** | PE L3 §7 / PE L4 §6 | `readonly attribute long maxTouchPoints` | — | Maximum simultaneous touch contacts across hardware digitizers (if multiple touchscreens support 2, 5, and 10 contacts → returns **`10`**).<br>• **Caveats**: (1) `> 0` means touch hardware *exists*, NOT that the user is using touch (hybrid laptops!). (2) When hardware doesn't report an exact limit, the UA reports a guaranteed minimum — **actual concurrent active touches MAY exceed `maxTouchPoints`**! |
| **CSS Interaction Media Features**<br>(`pointer`, `hover`, `any-pointer`, `any-hover`) | [Media Queries Level 4 §7](https://www.w3.org/TR/mediaqueries-4/) & [Level 5 §7](https://www.w3.org/TR/mediaqueries-5/) (19 Feb 2026) | `pointer` / `any-pointer`: `none \| coarse \| fine`<br>`hover` / `any-hover`: `none \| hover`<br>*(discrete features)* | — | • `pointer` / `hover`: query **primary** pointing device only (e.g., `coarse` = touchscreen/Kinect, `fine` = mouse/trackpad/stylus; `hover: none` = touchscreen or inconvenient long-press-to-hover). Does *not* detect keyboards/d-pads.<br>• `any-pointer` / `any-hover`: query the **union** of *all* available pointing devices. **Multiple `any-pointer` values can match simultaneously** on hybrid devices (both `any-pointer: fine` AND `any-pointer: coarse` are `true` on a touchscreen laptop!).<br>• **Crucial `any-hover: none` trap (MQ4 §7.3 Note)**: `any-hover: none` matches **ONLY if *every* pointing device lacks hover** (or zero pointing devices exist). On a laptop with mouse + touchscreen, `any-hover: none` is **`false`**! CSS currently has *no* media query to test "at least one pointing device lacks hover".<br>• *(MQ Level 5 §7.4 additionally defines `nav-controls`.)* |

---

## 8. Spec Errata, Subtle Pitfalls & Unverified Gaps

1. **PE L3 editorial typo in §10.1**: In the 30 June 2026 REC (`pe3.html` line 1256), the timestamp bullet for coalesced events reads *"that the `getPredictedEvents` method was called on"* where it clearly means `getCoalescedEvents`. (Correctly modeled in §4.1 above as `coalesced.timeStamp <= parent.timeStamp`.)
2. **PE L3 leftover informative note in §8.3**: Although PR #558 removed `pan-left`/`pan-right`/`pan-up`/`pan-down` from PE L3 §8.1's formal grammar and §8.3's definition list, an informative note immediately below still mentions `pan-x pan-down` and `pan-y pan-right` as direction-specific examples.
3. **TE L2 `TouchInit` vs. `Touch` type mismatch**: In the 04 July 2024 CG Final Report (§3), `TouchInit` declares `double altitudeAngle` and `double azimuthAngle`, while `interface Touch` declares `readonly attribute float altitudeAngle` and `readonly attribute float azimuthAngle`.
4. **Open Pointer Events spec issues**:
   - `w3c/pointerevents#551`: Disconnected-then-reparented (or cross-document-moved) capture targets prior to the next *Process pending pointer capture*.
   - `w3c/pointerevents#507`: `dblclick` event interface and target alignment with `click` under pointer capture.
   - `w3c/pointerevents#285`: DOM hierarchy mutations inside `pointerenter` handlers across browsers.
5. **Unstandardized TE + PE coexistence**: Neither Touch Events L2 nor Pointer Events L3/L4 normatively specifies exact cross-API ordering or whether `pointerdown.preventDefault()` affects Touch Events (it does not in modern Chromium/Gecko/WebKit) or vice versa; real-world engine quirks are only partially documented via W3C Event Timing API §1.2 and community test suites.
6. **Dated PE L4 TR URI**: Verified canonical latest-version URL `https://www.w3.org/TR/pointerevents/` (W3C Working Draft, 08 October 2026); the exact dated snapshot suffix (`https://www.w3.org/TR/2026/WD-pointerevents4-20261008/`) was truncated in the search snippet and not separately fetched.
7. **Unverified `whatwg/html` exact step number for DnD `pointercancel`**: GitHub code search returned empty for the exact phrase inside `whatwg/html`, though the hook itself (*"As part of the drag operation initiation algorithm as defined in the drag and drop processing model [HTML]"*) is directly verified in PE L3 §4.1.3.3, PE L2 §5.2.6, and MDN's Drag Operations guide (updated 31 Aug 2026).

---

## 9. Primary References

1. W3C Touch Events (Level 1), W3C Recommendation 10 October 2013 — https://www.w3.org/TR/touch-events/
2. W3C Touch Events Extensions, W3C Working Group Note 31 October 2013 — https://www.w3.org/TR/touch-events-extensions/
3. W3C Touch Events – Level 2, Touch Events CG Final Report 04 July 2024 — https://www.w3.org/community/reports/touchevents/CG-FINAL-touch-events-20240704/ (ED: https://w3c.github.io/touch-events/)
4. W3C Pointer Events (Level 1), Superseded Recommendation 24 February 2015 — https://www.w3.org/TR/pointerevents1/
5. W3C Pointer Events – Level 2, Superseded Recommendation 04 April 2019 — https://www.w3.org/TR/pointerevents2/
6. W3C Pointer Events – Level 3, W3C Recommendation 30 June 2026 — https://www.w3.org/TR/pointerevents3/
7. W3C Pointer Events – Level 4, W3C Working Draft 08 October 2026 — https://www.w3.org/TR/pointerevents/ (ED: https://w3c.github.io/pointerevents/)
8. W3C UI Events, W3C Working Draft 21 February 2026 — https://www.w3.org/TR/uievents/
9. W3C Event Timing API, W3C Working Draft 13 November 2026 — https://www.w3.org/TR/event-timing/
10. W3C Pointer Lock 2.0, W3C Working Draft 25 February 2026 — https://www.w3.org/TR/pointerlock-2/
11. WHATWG DOM Living Standard (§§2.2, 2.7, 2.8) — https://dom.spec.whatwg.org/
12. WHATWG Compatibility Living Standard (`#touch-action`) — https://compat.spec.whatwg.org/#touch-action
13. WHATWG HTML Living Standard (Drag and Drop) — https://html.spec.whatwg.org/multipage/dnd.html
14. W3C CSS Overscroll Behavior Module Level 1 — https://www.w3.org/TR/css-overscroll-1/ (ED: https://drafts.csswg.org/css-overscroll-1/)
15. W3C CSS Basic User Interface Module Level 4 — https://www.w3.org/TR/css-ui-4/ (ED: https://drafts.csswg.org/css-ui-4/)
16. W3C CSS Scroll Snap Module Level 1 — https://www.w3.org/TR/css-scroll-snap-1/ (ED: https://drafts.csswg.org/css-scroll-snap-1/)
17. W3C Media Queries Level 4 & Level 5 — https://www.w3.org/TR/mediaqueries-4/ · https://www.w3.org/TR/mediaqueries-5/
18. W3C CSSOM View Module — https://www.w3.org/TR/cssom-view-1/
19. MDN Web Docs: `PointerEvent`, `touch-action`, `setPointerCapture`, `getCoalescedEvents`, `getPredictedEvents`, `pointerrawupdate`, `persistentDeviceId`, `EventTarget.addEventListener`, Drag Operations — https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent

---

**Navigation:** [← Ch. 09: USB HID Digitizers, Windows, ChromeOS libgestures, Wayland & X11](../part_2_os_and_native_stacks/09_usb_hid_windows_chromeos_wayland_x11.md) | [Master Index](../README.md) | [Ch. 11: CSS touch-action Edge Cases, Scrolling, Viewport & Media Queries →](11_css_touch_action_scrolling_viewport.md)
