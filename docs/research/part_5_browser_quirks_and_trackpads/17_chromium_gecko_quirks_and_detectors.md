<!-- Part 5 · Browser Quirks & Trackpads | Chapter 17 | Internal Section Prefix: §6 -->
> **Part 5 · Browser Quirks & Trackpads · Chapter 17** *(Internal section prefix: `§6`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 6: Browser Internals & Quirks — Chromium/Blink, Gecko/Firefox, and Cross-Browser Interop

> **Research Snapshot:** December 6, 2026 (`2026-12-06`). Every constant, preference name, line number, bug ID, and browser version below was verified directly against pinned upstream source commits, AOSP `ViewConfiguration.java`, MDN Browser Compat Data, W3C specifications, and official issue trackers. Any historical or requested symbol absent from current `HEAD` is explicitly flagged in [Section 6.6](#66-audit-of-removed-renamed-and-unverified-items).

### Pinned Primary Source Commits

| Repository | Pinned Commit / Branch | Canonical Base URL |
| :--- | :--- | :--- |
| **Chromium / Blink** | `3146de2ee9d3b09a22c779734fb1abade20f14aa` (`main`) | `https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/` (exact mirror of `https://chromium.googlesource.com/chromium/src/+/3146de2ee9d3b09a22c779734fb1abade20f14aa/`) |
| **Mozilla Firefox / Gecko** | `3b9fb2f9da7aca14f092375a815b3194d58f7607` (`main`) | `https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/` (mirrored on `https://searchfox.org/firefox-main/source/`) |
| **MDN Browser Compat Data** | `281833962b094fd19558aaecbeedead57641f395` (`main`) | `https://github.com/mdn/browser-compat-data/blob/281833962b094fd19558aaecbeedead57641f395/` |
| **AOSP Frameworks Base** | `master` (`ViewConfiguration.java`) | `https://android.googlesource.com/platform/frameworks/base/+/master/core/java/android/view/ViewConfiguration.java` |
| **W3C Pointer Events** | Level 3 / Editor's Draft (2026) | `https://www.w3.org/TR/pointerevents/` · `https://www.w3.org/TR/pointerevents3/` |

---

## 6.1 Chromium / Blink Internal Gesture Detection Engine

### 6.1.1 Notable Source Tree Relocations (Modern Chromium)

Engineers referencing older Chromium architecture docs (or pre-2024 blog posts) encounter two major directory moves in current `HEAD`:

1. **Velocity Tracker extracted from `gesture_detection/`:** `velocity_tracker.cc`, `velocity_tracker.h`, and `velocity_tracker_state.cc` now live in [`ui/events/velocity_tracker/`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/velocity_tracker/velocity_tracker.cc) rather than `ui/events/gesture_detection/`.
2. **Input Router & Touch Queues moved to `components/input/` (InputVizard):** As part of the **InputVizard** architecture (moving browser-side touch routing and gesture filtering off the Browser main thread onto the Viz compositor thread on Android), `touch_timeout_handler.cc`, `passthrough_touch_event_queue.{h,cc}`, `touch_action_filter.cc`, `fling_controller.cc`, `input_router_config_helper.cc`, and `touchpad_pinch_event_queue.cc` moved from `content/browser/renderer_host/input/` into [`components/input/`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/passthrough_touch_event_queue.cc).
3. **Blink Gesture Handling split out of `event_handler.cc`:** High-level gesture dispatch (`HandleGestureLongPress`, `SendContextMenuEventForGesture`, `HandleGestureShowPress`) resides in [`third_party/blink/renderer/core/input/gesture_manager.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/gesture_manager.cc).

### 6.1.2 `GestureConfiguration` Constants: Base vs Android vs Aura (Win/Linux) vs ChromeOS

`GestureConfiguration` ([`gesture_configuration.h`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration.h#L204-L279), [`gesture_configuration.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration.cc)) defines platform-independent member defaults. Platform singletons override them via [`gesture_configuration_android.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_android.cc#L37-L82) (which queries Android's `android.view.ViewConfiguration` through [`ViewConfigurationHelper.java`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/android/java/src/org/chromium/ui/gfx/ViewConfigurationHelper.java)) and [`gesture_configuration_aura.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_aura.cc#L35-L68) (Windows, Linux, ChromeOS). Standalone [`GestureDetector::Config`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_detector.h) / `GENERIC_MOBILE` supplies fallback values for tests and DevTools emulation via [`gesture_provider_config_helper.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_provider_config_helper.cc).

All pixel values in `GestureConfiguration` are **DIPs** (density-independent pixels; on Android converted via `toDips()` from OS physical pixels). Android values below reflect stock AOSP [`ViewConfiguration.java`](https://android.googlesource.com/platform/frameworks/base/+/master/core/java/android/view/ViewConfiguration.java) defaults; OEMs (e.g., Samsung, Xiaomi) and Android accessibility settings (e.g., *Touch & hold delay*) can override them at runtime.

| Member / Field (`gesture_configuration.h`) | Base Default | Chrome Android (AOSP defaults) | Aura Desktop (Win / Linux) | Aura ChromeOS (`IS_CHROMEOS`) | `GestureDetector::Config` Fallback | Notes / Citation |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `default_radius_` | `25` | `25` | `25` | `25` | — | Used as Aura `min_gesture_bounds_length_` |
| `double_tap_enabled_` | `false` | **`true`** | `false` | **`true`** | — | [`gesture_configuration_android.cc#L38`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_android.cc#L38), [`gesture_configuration_aura.cc#L53`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_aura.cc#L53) |
| `double_tap_timeout_in_ms_` | `400` ms | **`300` ms** (`DOUBLE_TAP_TIMEOUT`) | `400` ms | `400` ms | `300` ms | Android `DOUBLE_TAP_MIN_TIME = 40` ms in `GestureDetector::Config` |
| `show_press_delay_in_ms_` | `150` ms | **`100` ms** (`TAP_TIMEOUT`) | `150` ms | `150` ms | `180` ms | Added onto `short_press` & `long_press` timers! (see [§6.1.3](#613-gesturedetector-and-the-additive-timeout-gotcha)) |
| `short_press_time_` | `400` ms | **`300` ms** (`max(lp - 100, lp / 2)`) | `400` ms | `400` ms | `400` ms | Android heuristic (`TODO(crbug.com/40820457)`); [`gesture_configuration_android.cc#L80-L81`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_android.cc#L80-L81) |
| `long_press_time_in_ms_` | `500` ms | **`400` ms** (`DEFAULT_LONG_PRESS_TIMEOUT`) | `500` ms | `500` ms | `500` ms | **Effective wall-clock long-press = `long_press + show_press`** (`500` ms Android, `650` ms Aura!) |
| `max_time_between_double_click_in_ms_` | `700` ms | `700` ms | `700` ms | `700` ms | — | Also matches `two_finger_tap_timeout = 700` ms |
| `max_touch_down_duration_for_click_in_ms_` | `800` ms | `800` ms | `800` ms | `800` ms | — | Max contact duration for click |
| `max_touch_move_in_pixels_for_click_` (**touch slop**) | `15` DIP | **`8` dp** (`TOUCH_SLOP`) | `15` DIP | **`6` DIP** (`8 * 0.75`) | `8` DIP | Overridable via `--touch-slop-distance`; ChromeOS [`crbug.com/1083120`](https://crbug.com/1083120) / [`gesture_configuration_aura.cc#L37-L39`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_aura.cc#L37-L39) |
| `max_stylus_move_in_pixels_for_click_` | `20` DIP | **`12` dp** (`touch_slop * 1.5`) | `20` DIP | **`10` DIP** | `12` DIP | ChromeOS `crbug.com/1181872` ([`gesture_configuration_aura.cc#L41-L42`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_aura.cc#L41-L42)) |
| `max_distance_between_taps_for_double_tap_` | `20` DIP | **`100` dp** (`DOUBLE_TAP_SLOP`) | `20` DIP | `20` DIP | `100` DIP | Huge 5× gap between Android (`100` dp) and Aura (`20` DIP) |
| `max_tap_count_` | `3` | `3` | `3` | `3` | — | Triple-tap ceiling |
| `max_distance_for_two_finger_tap_in_pixels_` | `300` DIP | `300` DIP | `300` DIP | `300` DIP | — | Enabled on Aura (`two_finger_tap_enabled_ = true`) |
| `max_separation_for_gesture_touches_in_pixels_` | `150` DIP | `150` DIP | `150` DIP | `150` DIP | — | Multi-touch grouping distance |
| `min_gesture_bounds_length_` | `0` | **`20` DIP** | **`25` DIP** (`default_radius`) | **`25` DIP** | — | Android [`kMinGestureBoundsLengthDips`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_android.cc#L21) |
| `max_gesture_bounds_length_` | `0` | **`32` DIP** | `0` (uncapped) | `0` (uncapped) | — | Android [`kMaxGestureBoundsLengthDips`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_android.cc#L22) |
| `min_distance_for_pinch_scroll_in_pixels_` | `20` DIP | `20` DIP | `20` DIP | `20` DIP | — | — |
| `min_pinch_update_span_delta_` | `0` DIP | `0` DIP | `0` DIP (`5` w/ flag) | `0` DIP (`5` w/ flag) | `0` | `--compensate-for-unstable-pinch-zoom` sets `5` ([`gesture_configuration_aura.cc#L57-L60`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_aura.cc#L57-L60)) |
| `min_scaling_span_in_pixels_` | `125` DIP | **`12.0` mm** in DIPs (~`75.6` dp @ 160dpi baseline) | `125` DIP | `125` DIP | `200` (`ScaleGestureDetector::Config`) | **Deviates from AOSP's 27 mm!** See critical callout below |
| `span_slop_` | `30` DIP | **`16` dp** (`touch_slop * 2`) | `30` DIP (`15 * 2`) | **`12` DIP** (`6 * 2`) | `16` DIP | Always `2 * max_touch_move_in_pixels_for_click_` |
| `min_fling_velocity_` | `30` DIP/s | **`50` dp/s** (`30` w/ desktop curve flag) | `30` DIP/s | `30` DIP/s | `50` DIP/s | `features::kDesktopFlingCurveOnAndroid` preserves base `30` ([`gesture_configuration_android.cc#L57-L60`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_android.cc#L57-L60)) |
| `max_fling_velocity_` | `17000` DIP/s | **`8000` dp/s** (`17000` w/ desktop curve flag) | `17000` DIP/s | `17000` DIP/s | `8000` DIP/s | `features::kDesktopFlingCurveOnAndroid` preserves base `17000` ([`gesture_configuration_android.cc#L48-L51`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_android.cc#L48-L51)) |
| `fling_touchscreen_tap_suppression_enabled_` | `false` | **`true`** | **`true`** | **`true`** | — | Suppresses tap used to stop active fling |
| `fling_touchpad_tap_suppression_enabled_` | `false` | `false` | **`true`** | **`true`** | — | — |
| `fling_max_cancel_to_down_time_in_ms_` | `400` ms | **`100` ms** (`TAP_TIMEOUT`) | `400` ms | `400` ms | — | [`gesture_configuration_android.cc#L69-L70`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_android.cc#L69-L70) |
| `fling_max_tap_gap_time_in_ms_` | `200` ms | **`400` ms** (`LONG_PRESS_TIMEOUT`) | `200` ms | `200` ms | — | [`gesture_configuration_android.cc#L71-L72`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_android.cc#L71-L72) |
| `scroll_debounce_interval_in_ms_` | `0` ms | `0` ms | `0` ms | **`30` ms** | — | Guarded by `#if BUILDFLAG(IS_CHROMEOS)` |
| `single_pointer_cancel_enabled_` | `false` | `false` | `false` | **`true`** | — | Guarded by `#if BUILDFLAG(IS_CHROMEOS)` |
| `swipe_enabled_` | `false` | `false` | **`true`** | **`true`** | — | `max_swipe_deviation_angle_ = 20°`, `min_swipe_velocity_ = 20` DIP/s |
| `two_finger_tap_enabled_` | `false` | `false` | **`true`** | **`true`** | — | Aura two-finger right-click gesture |
| `stylus_scale_enabled_` | `false` | `false` | `false` | `false` | `false` | Disabled on Android due to stylus selection conflict ([`gesture_configuration_android.cc#L40-L42`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_android.cc#L40-L42)) |
| `gesture_begin_end_types_enabled_` | `false` | Flag (`kEnableGestureBeginEndTypes`) | **`true`** | **`true`** | — | Emits `GestureBegin` / `GestureEnd` |
| `velocity_tracker_strategy_` | `LSQ2` (`STRATEGY_DEFAULT`) | `LSQ2` | **`LSQ2_RESTRICTED`** | **`LSQ2_RESTRICTED`** | `LSQ2` | [`gesture_configuration_aura.cc#L62`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_configuration_aura.cc#L62) |

> **Critical Fact-Check — Chrome Android's `min_scaling_span` is `12.0 mm`, NOT AOSP's `27 mm`:**  
> Native Android `ScaleGestureDetector` historically used `27 mm` (`32 mm` on `sw600dp` tablets). Chromium deliberately overrides this in [`ui/android/java/res/values/dimens.xml`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/android/java/res/values/dimens.xml) (`config_min_scaling_span = 12.0mm`) and hardcodes fallback `MIN_SCALING_SPAN_MM = 12.0f` in [`ViewConfigurationHelper.java#L33`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/android/java/src/org/chromium/ui/gfx/ViewConfigurationHelper.java#L33), commenting at [`#L139`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/android/java/src/org/chromium/ui/gfx/ViewConfigurationHelper.java#L139): *"Since we've deviated from Android, don't use the Android system value here."* That converts to `12.0 / 25.4 * 160 ≈ 75.6 dp` (at standard `xdpi`/`ydpi` scaling) — less than half AOSP's default — so tight two-finger pinches start far earlier in Chrome Android than in native Android apps.

### 6.1.3 `GestureDetector` and the Additive Timeout Gotcha

In [`ui/events/gesture_detection/gesture_detector.cc#L58-L70`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_detector.cc#L58-L70), `TimeoutGestureHandler` schedules press timers **additively** on top of `showpress_timeout` (mirroring AOSP's `GestureDetector`, which chains `LONG_PRESS` after `TAP_TIMEOUT`):

$$\begin{aligned}
t_{\text{SHOW\_PRESS}} &= \text{showpress\_timeout} \\
t_{\text{SHORT\_PRESS}} &= \text{shortpress\_timeout} + \text{showpress\_timeout} \\
t_{\text{LONG\_PRESS}} &= \text{longpress\_timeout} + \text{showpress\_timeout} \\
t_{\text{TAP}} &= \text{double\_tap\_timeout}
\end{aligned}$$

* **Effective wall-clock long-press on Chrome Android:** `400 ms + 100 ms = 500 ms` (not 400 ms!).
* **Effective wall-clock short-press on Chrome Android:** `300 ms + 100 ms = 400 ms`.
* **Effective wall-clock long-press on Aura Desktop / ChromeOS:** `500 ms + 150 ms = 650 ms` (not 500 ms!).
* **Effective wall-clock short-press on Aura Desktop / ChromeOS:** `400 ms + 150 ms = 550 ms`.

Additional `GestureDetector` heuristics in [`gesture_detector.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_detector.cc):
* **`kScrollEpsilon = 0.1f`** ([`#L355-L356`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_detector.cc#L355-L356)): Minimum scroll delta after exiting slop to emit a scroll update.
* **`kExpandSlopFactorForZeroTouchMajor = 4.f`** ([`#L661`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_detector.cc#L661)): Multiplies **squared** touch slop by 4 (i.e., **2× linear touch slop distance**) when hardware reports zero contact radius (`touch_major == 0`), reducing accidental scrolls on cheap/noisy touch digitizers.
* **Accelerated long-press:** `stylus_button_accelerated_longpress_enabled = true` on ChromeOS; `deep_press_accelerated_longpress_enabled = true` on Android (maps Android Q+ `MotionEvent.CLASSIFICATION_DEEP_PRESS`).
* **Timeout delay compensation:** Feature flag `kCompensateGestureDetectorTimeouts` ([`#L93-L101`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_detector.cc#L93-L101)) subtracts `event_processing_delay` from timer durations, guarding against non-positive/skewed kernel timestamps reported in `crbug.com/456494259`.

### 6.1.4 `ScaleGestureDetector` & One-Handed Zoom

In [`ui/events/gesture_detection/scale_gesture_detector.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/scale_gesture_detector.cc):
* **Span calculation** ([`#L186-L192`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/scale_gesture_detector.cc#L186-L192)): Rather than pairwise Euclidean distance (which only works for 2 pointers), Chromium computes mean absolute deviations `dev_x`, `dev_y` of all unreleased pointers from their centroid, giving an N-finger span:
  $$\text{span} = \sqrt{(2 \cdot \text{dev}_x)^2 + (2 \cdot \text{dev}_y)^2}$$
  For 2 fingers, this equals exact Euclidean separation.
* **Entry thresholds** ([`#L30`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/scale_gesture_detector.cc#L30), [`#L217-L232`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/scale_gesture_detector.cc#L217-L232)): `kSlopEpsilon = 0.05f`. Scaling starts only when `span >= min_span + 0.05` (or `initial_span >= min_span + 0.05`) **and** `|span - initial_span| > span_slop + 0.05`. For anchored (single-finger double-tap-drag or stylus-button) mode, `min_span = span_slop_` and `span = span_y`.
* **Scale factor dampening in anchored mode** ([`#L24`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/scale_gesture_detector.cc#L24), [`#L300`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/scale_gesture_detector.cc#L300)): `kScaleFactor = 0.5f`. In [`gesture_provider.cc#L30`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/gesture_provider.cc#L30), double-tap-drag zoom maps vertical distance via `kDoubleTapDragZoomSpeed = 0.005f`:
  $$\text{scale} = (1 \pm 0.005)^{\Delta y}$$

### 6.1.5 `SnapScrollController` (Scroll Rail Locking)

Chromium's touch scroll rail-locking does **not** use a pref named `rail_start_proportion_`; it lives in [`ui/events/gesture_detection/snap_scroll_controller.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/snap_scroll_controller.cc):

* **Lock ratio** ([`#L16`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/snap_scroll_controller.cc#L16), [`#L68-L75`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/snap_scroll_controller.cc#L68-L75)): `kMinSnapRatio = 1.25f`, corresponding to an axis-lock cone of:
  $$\theta_{\text{lock}} = \arctan\!\left(\frac{1}{1.25}\right) \approx 38.66^\circ$$
  (Wider than Firefox APZ's 30° lock angle!) Snapping triggers once displacement exceeds `kMinSnapBound = slop_distance`, provided the orthogonal axis stayed below `kMaxSnapBound = 2 * slop_distance`.
* **Breakout channel** ([`#L19-L35`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/snap_scroll_controller.cc#L19-L35), [`#L93-L106`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/snap_scroll_controller.cc#L93-L106)): `kSnapBoundToChannelMultiplier = 1.5f`. Channel width scales with screen diagonal relative to `480` DIP, clamped to `[1.5 * slop, 4.5 * slop]`:
  $$d_{\text{channel}} = \operatorname{clamp}\!\left(1.5 \cdot s \cdot \frac{D_{\text{screen}}}{480},\; 1.5 \cdot s,\; 4.5 \cdot s\right)$$
  While locked to an axis (`SNAP_HORIZ` or `SNAP_VERT`), `|dx|` and `|dy|` accumulate: if **off-axis** exceeds `channel_distance`, mode breaks permanently to `SNAP_NONE` (free panning); if **on-axis** exceeds `channel_distance`, the accumulator resets, preventing slow diagonal drift from unexpectedly unlocking a long scroll.

### 6.1.6 `VelocityTracker` Strategies & Fling Spline (`mobile_scroller.cc`)

Chromium's [`ui/events/velocity_tracker/velocity_tracker.{h,cc}`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/velocity_tracker/velocity_tracker.cc) is ported from Android's `VelocityTracker` (`MAX_POINTERS = 16`), wrapped by [`velocity_tracker_state.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/velocity_tracker/velocity_tracker_state.cc).

* **Core constants:**
  * `kHistorySize = 20` samples ([`#L134`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/velocity_tracker/velocity_tracker.cc#L134))
  * `kHorizonMS = 100` ms regression window ([`#L154`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/velocity_tracker/velocity_tracker.cc#L154))
  * `kAssumePointerMoveStoppedTimeMs = 40` ms ([`#L48`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/velocity_tracker/velocity_tracker.cc#L48)) — resets history if consecutive move events are ≥ 40 ms apart
  * `kAssumePointerUpStoppedTimeMs = 80` ms ([`#L54`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/velocity_tracker/velocity_tracker.cc#L54)) — longer gap tolerated before `ACTION_UP` because some digitizers delay lift synthesis
* **Supported strategies:** `LSQ1`, **`LSQ2` (`STRATEGY_DEFAULT` — used on Android)**, **`LSQ2_RESTRICTED` (used on Aura Desktop & ChromeOS!)**, `LSQ3`, `WLSQ2_DELTA`, `WLSQ2_CENTRAL`, `WLSQ2_RECENT`, `INT1`, `INT2`.
  * **No `IMPULSE` strategy in Chromium:** Unlike upstream Android 13+ `VelocityTracker` (which switched its default to impulse-based kinetic estimation), Chromium has **not** imported `IMPULSE`.
  * **`LSQ2` vs `LSQ2_RESTRICTED`** ([`#L130`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/velocity_tracker/velocity_tracker.cc#L130), [`#L224-L227`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/velocity_tracker/velocity_tracker.cc#L224-L227), [`#L641`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/velocity_tracker/velocity_tracker.cc#L641)): Ordinary quadratic least-squares (`LSQ2`) can famously produce a **sign-flipped ("whiplash") velocity** if a finger abruptly decelerates right before lift-off. `LSQ2_RESTRICTED` (`RESTRICTION_ALIGNED_DIRECTIONS`) computes the dot product of fitted velocity $\mathbf{v} = (v_x, v_y)$ against net displacement $\mathbf{d} = (x_{\text{newest}} - x_{\text{oldest}}, y_{\text{newest}} - y_{\text{oldest}})$ and **zeroes out velocity if $v_x d_x + v_y d_y < 0$**.
* **Android Fling Deceleration Spline ([`ui/events/mobile_scroller.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/mobile_scroller.cc#L20-L74)):** Mirrors Android's `OverScroller` viscous cubic Bezier curve:
  * `kDefaultDurationMs = 250` ms
  * `kDefaultFriction = 0.015f`
  * `kDecelerationRate = 2.3582018f` ($\ln(0.78) / \ln(0.9)$)
  * `kInflexion = 0.35f`, `kStartTension = 0.5f`, `kEndTension = 1.0f` ($P_1 = 0.175$, $P_2 = 0.35$)
  * `kThresholdForFlingEnd = 0.1` DIP (terminates fling when remaining `diff_x` and `diff_y` drop below `0.1`)

### 6.1.7 Input Prediction Pipeline (`ui/base/prediction/`)

Base [`InputPredictor`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/input_predictor.h#L72-L80) defines `kMaxTimeDelta = 20 ms`, `kTimeInterval = 8 ms`, `kMinTimeInterval = 2.5 ms`, and `kMaxPredictionTime = 25 ms`. Chromium ships four distinct predictors/filters:

| Class / File | Role in Chromium | Exact Constants & Model |
| :--- | :--- | :--- |
| **`LinearResampling`** ([`linear_resampling.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/linear_resampling.cc#L20-L115)) | **Default** in Blink [`ScrollPredictor`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/platform/widget/input/scroll_predictor.cc) (touch scroll). **Explicitly NOT designed for `PointerEvent.getPredictedEvents()`.** | `kNumEventsForResampling = 2`, `kResampleMinDelta = 2 ms`, `kResampleMaxPrediction = 8 ms`, `kResampleLatency = -5 ms` (interpolates 5 ms behind frame time when possible), experimental `kPredictFrameAheadBy = 0.375` frame. Caps forward extrapolation to $\min(8\text{ ms},\; \Delta t_{\text{events}} / 2)$. |
| **`KalmanPredictor`** ([`kalman_predictor.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_predictor.cc#L17-L90)) | Default for **`PointerEvent.getPredictedEvents()`** & synthetic scroll prediction. | Two independent 3-state `[pos, vel, accel]` Kalman filters (`x`, `y`) + `time_filter_`. `kStableIterNum = 4`, `kSigmaProcess = 0.01`, `kSigmaMeasurement = 1.0`, `kMaxTimeInQueue = 40 ms`. Prediction: $\mathbf{p}(t + \Delta t) = \mathbf{p} + 1.0\,\mathbf{v}\,\Delta t + 0.5\,\mathbf{a}\,\Delta t^2$ (`kVelocityInfluence = 1.0f`, `kAccelerationInfluence = 0.5f`). |
| **`LeastSquaresPredictor`** ([`least_squares_predictor.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/least_squares_predictor.cc#L65-L75)) | Optional curve-fitting predictor (field trial / benchmarking). | Exact quadratic fit through `kSize = 3` points using a 3×3 Vandermonde matrix inversion. |
| **`OneEuroFilter`** ([`one_euro_filter.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/one_euro_filter.cc#L10-L24)) | Adaptive jitter smoothing applied to predicted coordinates. | `kDefaultFrequency = 60` Hz, `kDefaultDcutoff = 1.0`, `kDefaultMincutoff = 4.7`, `kDefaultBeta = 0.01` (re-tuned May 2023). |

### 6.1.8 Compositor vs Main Thread Architecture, Touch ACK Timeout & Scroll Intervention

```mermaid
flowchart TD
    OS["OS Touch Event (Android MotionEvent / Win WM_POINTER)"] --> FGP["FilteredGestureProvider (Browser / Viz InputVizard)"]
    FGP --> GP["GestureProvider (GestureDetector + ScaleGestureDetector + SnapScrollController)"]
    FGP --> PTEQ["PassthroughTouchEventQueue"]
    GP --> TDGF["TouchDispositionGestureFilter (queues gesture packets awaiting touch ACK)"]
    PTEQ -->|"IPC WebTouchEvent"| CC["Renderer Compositor Thread (cc::InputHandler)"]
    CC --> HT{"cc Layer Hit-Test: touch-action & Non-Fast Scrollable Regions"}
    HT -->|"Passive / No JS touch handler"| FastACK["Immediate kNoConsumerExists ACK"]
    HT -->|"Blocking (non-passive) handler"| Main["Renderer Main Thread (Blink PointerEventManager -> TouchEventManager)"]
    PTEQ -->|"Starts timer (Android ONLY)"| TTH["TouchTimeoutHandler: 200ms desktop site / 1000ms mobile site"]
    TTH -->|"Timeout expires"| Flush["Flushes queue; dispatches touchcancel on late ACK"]
    Main -->|"ACK: kConsumed or kNotConsumed"| TDGF
    FastACK --> TDGF
    TDGF --> TAF["TouchActionFilter (intersects allowed touch-action per pointer)"]
    TAF -->|"GestureScrollUpdate kConsumed"| Async["send_touch_events_async_ = true -> subsequent touchmove/touchend have cancelable: false"]
```

1. **`FilteredGestureProvider` & `TouchDispositionGestureFilter`** ([`filtered_gesture_provider.cc#L40-L76`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/filtered_gesture_provider.cc#L40-L76), [`touch_disposition_gesture_filter.cc#L87-L122`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/events/gesture_detection/touch_disposition_gesture_filter.cc#L87-L122)):  
   Every raw touch generates a `GestureEventDataPacket` immediately, held in `TouchDispositionGestureFilter` until the renderer ACKs that touch's `unique_event_id`. Each gesture declares required unconsumed touches (`RT_START` = `touchstart` not `preventDefault()`'d; `RT_CURRENT` = triggering touch not `preventDefault()`'d; `RT_NONE` = unaffected) plus an optional `antecedent_event_type` that must also have passed:
   * `kGestureTapDown`, `kGestureShowPress`, `kGestureShortPress`, `kGestureLongPress`, `kGestureScrollBegin` → **`RT_START`** (canceled **only** by `touchstart.preventDefault()`).
   * `kGestureTapUnconfirmed`, `kGestureLongTap` → **`RT_START | RT_CURRENT`** (`touchstart` **or** `touchend` `preventDefault()`).
   * `kGestureTap`, `kGestureDoubleTap` → **`RT_START | RT_CURRENT`** + antecedent `kGestureTapUnconfirmed`.
   * `kGestureScrollUpdate` → **`RT_CURRENT`** + antecedent `kGestureScrollBegin` (canceling the *first* `touchmove` cancels `GestureScrollUpdate`, stopping scrolling).
   * `kGestureScrollEnd` → **`RT_NONE`** + antecedent `kGestureScrollBegin` (always closes an open scroll).
   * `kScrollFlingStart` → **`RT_NONE`** + antecedent `kGestureScrollUpdate`.
   * `kGesturePinchBegin` → **`RT_START`** + antecedent `kGestureScrollBegin`; `kGesturePinchUpdate` → **`RT_CURRENT`** + antecedent `kGesturePinchBegin`.

2. **`cc` Hit-Test Regions & Non-Fast Scrollable Regions:**  
   Blink paints `touch-action` hit-test rects into `cc` layers so the compositor thread can start panning or zooming without waiting for the main thread whenever an element has `touch-action` allowing the gesture and no blocking (non-passive) `touchstart`/`touchmove` listener covers the region. Complex overlaps, non-passive listeners, or stylus-writable / cursor-control regions (`kInternalNotWritable`, `kInternalPanXScrolls`) fall into the main-thread slow path ([`touch_action_filter.cc#L408-L428`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touch_action_filter.cc#L408-L428)).

3. **Touch ACK Timeout ([`passthrough_touch_event_queue.h#L83-L91`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/passthrough_touch_event_queue.h#L83-L91), [`touch_timeout_handler.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touch_timeout_handler.cc), [`input_router_config_helper.cc#L20-L25`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/input_router_config_helper.cc#L20-L25)):**
   * **`desktop_touch_ack_timeout_delay = 200 ms`** (applies to non-mobile-optimized / legacy desktop-viewport pages on Android).
   * **`mobile_touch_ack_timeout_delay = 1000 ms`** (applies when the page has a mobile viewport / fixed page scale on Android, giving touch-heavy web apps more time).
   * **Platform scope:** Enabled **ONLY on Android** (`#if BUILDFLAG(IS_ANDROID)`)! On Windows/Linux/ChromeOS/macOS, `touch_ack_timeout_supported = false` — a wedged main thread with a non-passive touch listener stalls touch scrolling indefinitely.
   * **Behavior:** Armed only for `kBlocking` `touchstart`/`touchmove`. If the renderer returns `kConsumed`, the timeout is disabled for the remainder of that touch sequence. If the timer expires first, the queue synthesizes an unconsumed ACK to unblock native scrolling, and **once the late renderer ACK finally arrives**, emits `touchcancel` (unless the original `touchstart` returned `kNoConsumerExists`).

4. **Async `touchmove` / Scroll Intervention ([`passthrough_touch_event_queue.cc#L133-L210`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/passthrough_touch_event_queue.cc#L133-L210), [`#L337-L339`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/passthrough_touch_event_queue.cc#L337-L339)):**  
   Once a `GestureScrollUpdate` is ACKed `kConsumed` (native scrolling has begun), `send_touch_events_async_` flips to `true`. All subsequent **`touchmove` and `touchend`** events are dispatched with `DispatchType::kEventNonBlocking`, making **`event.cancelable === false`** in JavaScript (calling `preventDefault()` logs a console warning and is ignored). A subsequent **`touchstart`** (e.g., adding a second finger mid-scroll) remains cancelable so apps can still transition into custom JS pinch gestures. `send_touch_events_async_` resets to `false` on `kGestureScrollEnd`.

5. **Root Passive Listener Default (Chrome 56):**  
   Since **Chrome 56** (desktop, Android, WebView), `addEventListener('touchstart' | 'touchmove', fn)` registered on document-level targets (`window`, `document`, `document.documentElement`, `document.body`) defaults to **`{ passive: true }`** ([MDN `EventTarget.addEventListener`](https://developer.mozilla.org/en-US/docs/Web/API/EventTarget/addEventListener)). Calling `preventDefault()` silently fails unless `{ passive: false }` is explicitly passed.

### 6.1.9 Blink Touch Adjustment (Tap Disambiguation)

When a user taps near (not directly inside) a small interactive target, Blink expands the hit-test rectangle using the touch contact diameter clamped to **`[kMinAdjustmentSizeDip = 20, kMaxAdjustmentSizeDip = 32]` DIPs** ([`third_party/blink/renderer/core/page/touch_adjustment.cc#L56-L57`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/page/touch_adjustment.cc#L56-L57), matching `gesture_configuration_android.cc`). Candidate clickable rects are ranked by [`HybridDistanceFunction`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/page/touch_adjustment.cc#L392-L417) (**lower score wins**):

$$\text{score} = \left(1 - \frac{\text{Area}(T \cap R)}{\max\!\big(\min(T_w, R_w)\cdot \min(T_h, R_h),\; 1\big)}\right) + \frac{d_{\text{closest}}(p_{\text{hotspot}}, R)^2}{0.25\,(T_w^2 + T_h^2)}$$

where $T$ is the clamped touch bounding box (`tw × th`), $R$ is the candidate element rect (`rw × rh`), and $d_{\text{closest}}$ is the Euclidean distance from the touch hotspot to the nearest point inside $R$. Because Touch Adjustment runs on *gesture* events (`GestureTap`), the `click` target can occasionally differ from the raw point hit-tested by `touchstart`/`pointerdown` if the user's finger barely missed an `<a>` or `<button>`.

---

## 6.2 Chromium / Blink Touch & Pointer Event Quirks

### 6.2.1 Event Interleaving Order (Touch Input)

For an un-canceled tap on Chromium (supporting both Pointer Events and Touch Events):
```text
pointerover → pointerenter → pointerdown → gotpointercapture (if implicit/set)
  → touchstart
  → [pointermove → touchmove]*   (for active drag; rAF-aligned since Chrome 59 touch / Chrome 60 mouse)
  → pointerup → lostpointercapture → pointerout → pointerleave
  → touchend
  → (compatibility mouse events on tap:)
    mousemove → mousedown → mouseup → click (PointerEvent since Chrome 92)
```
Note that **`pointerdown` fires *before* `touchstart`**, and `pointermove` fires *before* `touchmove`. When a native scroll begins, Chromium fires `pointercancel` → `lostpointercapture` → `pointerout` → `pointerleave` and **never** fires `pointerup` — yet `touchmove` **continues firing** with `cancelable: false` (unlike `pointermove`, which stops permanently on `pointercancel`!). See [`pointer_event_manager.cc#L816-L829`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/pointer_event_manager.cc#L816-L829).

### 6.2.2 `pointerdown.preventDefault()` vs `touchstart.preventDefault()`

| Effect of Calling `preventDefault()` | `pointerdown` | `touchstart` |
| :--- | :--- | :--- |
| **Prevents native touch scrolling / pinch-zoom** | **NO** (use CSS `touch-action` instead!) | **YES** (blocks `RT_START` gestures in `TouchDispositionGestureFilter`) |
| **Suppresses compatibility mouse events** (`mousedown`/`mousemove`/`mouseup`) | **YES** (for primary pointer while down; *never* suppresses `mouseover`/`mouseout`/`mouseenter`/`mouseleave`, [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events)) | **YES** (suppresses gesture-derived mouse events) |
| **Suppresses `click`** | **NO** (spec explicitly requires `click` not to be suppressed by `pointerdown`) | **YES** (`kGestureTap` requires `RT_START`) |
| **Prevents focus / text selection on touch** | Prevents mouse-compat focus; long-press text selection can still trigger on Android unless `user-select: none` | **YES** (blocks `GestureTap` focus and `GestureLongPress` selection) |
| **Suppresses `contextmenu` on Android long-press** | **NO** (must `preventDefault()` on `contextmenu` itself!) | **YES** (`kGestureLongPress` requires `RT_START`) |

### 6.2.3 Zero-Delta / Phantom `pointermove` Events

Per [W3C Pointer Events](https://w3c.github.io/pointerevents/) and Chromium issue [`crbug.com/41318907`](https://issues.chromium.org/41318907), a `pointermove` (and its compatibility `mousemove`) fires with **identical `clientX`/`clientY`** in several legitimate cases:
1. **Non-coordinate property changes:** Changes in `pressure`, `width`/`height` (finger flattening immediately after landing or shrinking right before lift-off!), `tiltX`/`tiltY`, `twist`, or chorded `buttons`.
2. **Sub-pixel fractional movement:** `PointerEvent` coordinates became fractional in **Chrome 64**, while legacy `MouseEvent` compatibility events truncate to integers — causing apparent 0-pixel `mousemove`s ([`crbug.com/41318907`](https://issues.chromium.org/41318907)).
3. **Layout / scroll shifts without physical pointer motion:** Boundary-event reconciliation after DOM reflow or scrolling dispatches synthetic `pointerover`/`pointerenter`/`pointerout`/`pointerleave` (and historically phantom mouse moves).
4. **Always filter coordinates explicitly** in gesture libraries (e.g., `dx === 0 && dy === 0` guard when computing heading/velocity, and never treat a single `pointermove` as a drag start without exceeding a slop threshold).

### 6.2.4 Android Chrome Long-Press: `contextmenu` & `pointercancel`

In Blink [`gesture_manager.cc#L491-L569`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/gesture_manager.cc#L491-L569) and [`#L646-L699`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/gesture_manager.cc#L646-L699):
* When `GestureLongPress` fires (~`500 ms` on stock Android: `400 ms + 100 ms`), Blink runs text selection (`selection_controller_->HandleGestureLongPress`), dispatches a synthetic compatibility `mousemove` ([`crbug.com/485290`](https://crbug.com/485290) at L652), performs a read-only focus hit-test ([`crbug.com/358393574`](https://crbug.com/358393574) at L679), and calls `SendContextMenuEvent(mouse_event)` (a `PointerEvent` with `pointerType: 'touch'` since Chrome 92).
* **`touch-action: none` does NOT suppress `contextmenu`!** `touch-action` only controls panning and zooming. On Android Chrome, long-pressing on *any* element (even `touch-action: none`) triggers `contextmenu`.
* If `contextmenu` is **not** `preventDefault()`'d and a native menu or text-selection handle appears, Chromium interrupts the pointer stream with **`pointercancel`** (or drops `pointerup` if the user taps outside the menu — see [`w3c/pointerevents#408`](https://github.com/w3c/pointerevents/issues/408), [Red Blob Games draggable guide](https://www.redblobgames.com/making-of/draggable/)).
* If the finger drifts slightly on an element *without* `touch-action: none`, Chrome emits `contextmenu` followed by **`pointercancel`** once scroll engages. Even with `contextmenu.preventDefault()`, pair it with `touch-action: none` and `user-select: none` for uninterrupted long-press-then-drag gestures.

### 6.2.5 Pull-to-Refresh & `overscroll-behavior`

* Chrome Android triggers native pull-to-refresh on a downward drag starting at `scrollTop === 0`, immediately dispatching **`pointercancel` / `touchcancel`** once the overscroll glow/spinner takes over.
* **Mitigation:** `overscroll-behavior-y: contain` (or `none`, which also disables the edge stretch effect) on `html`/`body` suppresses pull-to-refresh since **Chrome 63** without requiring non-passive touch listeners ([MDN `overscroll-behavior`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overscroll-behavior)).
* **Critical non-scrollable overflow fix (Chrome 144 / Firefox 150):** Before **Chrome 144**, `overscroll-behavior` was **silently ignored on scroll containers that had no scrollable overflow** (e.g., a modal backdrop or fixed-height `100vh` app container with `overflow: hidden` or content shorter than the container). Per MDN BCD [`overscroll-behavior.json`](https://github.com/mdn/browser-compat-data/blob/281833962b094fd19558aaecbeedead57641f395/css/properties/overscroll-behavior.json), Chrome fixed this in **Chrome 144** and Firefox in **Firefox 150**; Safari still exhibits the limitation ([`webkit.org/b/243452`](https://webkit.org/b/243452)). Also note `<iframe>` is not a scroll container — `overscroll-behavior` must be applied inside the iframe's own `<html>` and `<body>`.

### 6.2.6 Chrome Android Dynamic Toolbar, Stretch Overscroll & Edge Back Navigation

* **Top / Bottom URL bar transitions:** Chrome Android collapses/expands the browser chrome during compositor scrolls, resizing `100dvh` dynamically (causing layout jumps mid- or post-scroll; prefer `100svh` for fixed-canvas gesture surfaces, and note edge cases like [`crbug.com/40891557`](https://issues.chromium.org/issues/40891557)). Because `clientY` is relative to the **layout/visual viewport**, address bar motion shifts coordinates mid-drag if a page scrolls concurrently. Bottom address bar placement on Android further alters the bottom inset where upward edge drags start.
* **Android 12+ Stretch Overscroll Effect:** Starting in [Android 12](https://developer.android.com/about/versions/12/behavior-changes-all), AOSP replaced the translucent edge glow with a visual spring-stretch (`EdgeEffect`). During an active stretch bounce-back animation, quick subsequent taps or opposite-direction drags can be absorbed to stop/catch the stretch before reaching web content. Use `overscroll-behavior: none` where custom canvas bounds should feel crisp.
* **Android System Edge Back Navigation (Predictive Back):** Swipes beginning within the OS left/right gesture exclusion insets (~20–32 dp from the physical display edge) are intercepted by Android's `WindowManager` at the OS level, sending `ACTION_CANCEL` → **`pointercancel` / `touchcancel`** (or occasionally dropping `pointerup` if the user completes back navigation). Web pages **cannot** override OS system back insets with `touch-action: none` or `preventDefault()`; only edge-to-edge native Android APIs (`setSystemGestureExclusionRects`) exist, and web apps should keep horizontal swipe handles inset from screen edges.

### 6.2.7 Desktop Chrome Touchscreens, Windows `WM_POINTER` / `DirectManipulation`, and `dragstart`

* **`dragstart` pointer stream suppression — Chrome 148!:** Historically on desktop Chromium, dragging an `<img>`, `<a href>`, or `[draggable="true"]` element with a mouse launched native HTML5 drag-and-drop *without* cleanly terminating the active `PointerEvent` stream (leaving `pointerup` permanently missing!). Under `RuntimeEnabledFeatures::SuppressPointerStreamAfterDragEnabled()` ([`pointer_event_manager.cc#L428-L430`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/pointer_event_manager.cc#L428-L430), ChromeStatus `6732314958757888`), **Chrome 148** brought Android's behavior to desktop: `dragstart` now fires **`pointercancel` → `lostpointercapture` → `pointerout` → `pointerleave`**. Still, always call `dragstart.preventDefault()` or set `draggable="false"` on gesture targets for older browsers.
* **Windows `WM_POINTER` & `DirectManipulation`:** Chromium consumes `WM_POINTER` messages on Windows 8+ for touch/pen input ([`crbug.com/40539097`](https://issues.chromium.org/40539097)) and delegates precision touchpad / touch panning handoff via [Win32 DirectManipulation](https://learn.microsoft.com/en-us/windows/win32/directmanipulation/direct-manipulation-portal) (`WM_POINTERCAPTURECHANGED` signals system consumption → `pointercancel`). On Windows touchscreens, long-pressing links/images historically conflicted with touch drag-and-drop ([`crbug.com/40312079`](https://issues.chromium.org/40312079)); note [`gesture_manager.cc#L533-L546`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/gesture_manager.cc#L533-L546) defers `contextmenu` until drag end when `GetTouchDragEndContextMenu()` is set on Windows.
* **Synthetic `mousemove` after touch & hybrid laptops:** On 2-in-1 laptops, users switch freely between mouse, pen, and touch within the same session. Check `event.pointerType` per event — never branch globally on `'ontouchstart' in window` or `navigator.maxTouchPoints > 0`.

### 6.2.8 Chrome DevTools Touch Emulation Inaccuracies (`touch_emulator_impl.cc`)

Inspecting [`content/browser/renderer_host/input/touch_emulator_impl.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/content/browser/renderer_host/input/touch_emulator_impl.cc) reveals concrete differences vs real mobile hardware:
1. **Single-finger Shift-drag pinch ([`#L428-L465`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/content/browser/renderer_host/input/touch_emulator_impl.cc#L428-L465), [`#L546-L575`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/content/browser/renderer_host/input/touch_emulator_impl.cc#L546-L575)):** Holding `Shift` + dragging **synthesizes `kGesturePinchBegin/Update/End` directly from vertical `dy`** — it does **NOT** synthesize two multi-touch `PointerEvent`s or `Touch` points! Custom JS pinch/rotate recognizers (like Hammer.js `Pinch`/`Rotate`) **cannot** be triggered via DevTools Shift-drag alone.
2. **Fling suppression in pinch mode ([`#L459-L464`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/content/browser/renderer_host/input/touch_emulator_impl.cc#L459-L464)):** Converts `FlingStart` to `ScrollEnd` while `Shift` is held.
3. **Fake fixed contact radius ([`#L183-L194`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/content/browser/renderer_host/input/touch_emulator_impl.cc#L183-L194), [`#L621-L622`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/content/browser/renderer_host/input/touch_emulator_impl.cc#L621-L622)):** Sets `radius_x`/`radius_y` to half the custom bitmap cursor size (quantized only to `1.0x` or `2.0x` cursor resources at DPR `< 1.5` vs `>= 1.5`), never simulating real finger pressure/width jitter or `touch_major == 0` slop doubling.
4. **No Android Touch ACK timeout, no pull-to-refresh spinner, no `ViewConfiguration` OEM overrides, and no OS edge-back exclusion zone** because it runs on desktop Chromium (`touch_ack_timeout_supported = false`).

### 6.2.9 Trackpad Pinch-Zoom Synthetic `wheel` Events

In [`components/input/touchpad_pinch_event_queue.cc#L44-L60`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touchpad_pinch_event_queue.cc#L44-L60), Chromium converts native OS touchpad pinch events (`GesturePinchUpdate`) into synthetic `WebMouseWheelEvent`s with **`kControlKey` (`event.ctrlKey === true`)**:

$$\text{web\_wheel.delta\_y} = 100.0 \cdot \ln(\text{scale})$$

Because Blink flips the sign when projecting `WebMouseWheelEvent.delta_y` to DOM `WheelEvent.deltaY` (zoom-in has `deltaY < 0`), JS recovers the relative pinch ratio via:

$$\text{scale} = \exp\!\left(-\frac{\text{event.deltaY}}{100}\right)$$

Caveat: Firefox and Safari also adopted `ctrlKey: true` synthetic `wheel` events for trackpad pinch (Safari also exposes non-standard `gesturestart`/`gesturechange`/`gestureend`), **and** genuine `Ctrl + mouse wheel` produces much larger discrete `deltaY` steps (typically ±100 or ±120 per detent) compared to fractional trackpad pinch `deltaY` (often ±0.5 to ±15 per event).

### 6.2.10 `movementX` / `movementY` DPI-Scaling & Truncation Bug

* **Historical cross-browser split ([`w3c/pointerlock#42`](https://github.com/w3c/pointerlock/issues/42), `crbug.com/1092358`):** Chrome and Legacy Edge historically emitted `movementX`/`movementY` in **unscaled physical pixels**, Safari in **DIPs**, and Firefox in **CSS pixels** (scaled by both OS DPI and page zoom).
* **Current Chromium `HEAD` ([`pointer_event_factory.cc#L88-L105`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/pointer_event_factory.cc#L88-L105)):** For non-raw movement events (`pointermove` / `pointerrawupdate`), Blink computes `PositionInScreen() - last_global_position` with **`float device_scale_factor = 1;`** (i.e., screen DIPs, *not* CSS pixels scaled by browser page zoom). **Crucially**, it still truncates both endpoints via `base::saturated_cast<int>(...)` before subtracting — losing sub-pixel precision (`crbug.com/41364801`)!
* **`movementX`/`movementY` on `pointerup` is always `0`:** Confirmed per [`w3c/pointerevents#344`](https://github.com/w3c/pointerevents/issues/344) and the Pointer Lock spec (only populated on `mousemove`, `pointermove`, and `pointerrawupdate`).
* **Chrome Android support:** Per MDN BCD [`MouseEvent.json`](https://github.com/mdn/browser-compat-data/blob/281833962b094fd19558aaecbeedead57641f395/api/MouseEvent.json), `MouseEvent.movementX`/`movementY` landed on Desktop Chrome in **37**, but on **Chrome Android only in Chrome 144**!
* **Recommendation:** Outside Pointer Lock, *never* use `movementX`/`movementY` for gesture deltas; always compute `clientX - prevClientX` / `clientY - prevClientY`.

### 6.2.11 High-Frequency APIs: `pointerrawupdate`, `getCoalescedEvents()`, `getPredictedEvents()`

* **`getCoalescedEvents()`:**
  * Shipped in **Chrome 58**; **removed from insecure (non-HTTPS) contexts in Chrome 129** ([`crbug.com/40928769`](https://issues.chromium.org/40928769), [Chrome 129 Beta blog](https://developer.chrome.com/blog/chrome-129-beta?hl=en), [blink-dev I2S](https://groups.google.com/a/chromium.org/g/blink-dev/c/eQ5cQA-Fz30)), after an M117 Beta use-counter showed ~0.00008% page-visit usage ([`w3c/pointerevents#472`](https://github.com/w3c/pointerevents/issues/472)). *(Note: earlier discussions expected it earlier, around M109/M117, but actual `[SecureContext]` enforcement in [`pointer_event.idl`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/pointer_event.idl) shipped in **Chrome 129**.)*
  * For frame-aligned `pointermove` events (1 event per `rAF` tick — 60 Hz or 120 Hz ProMotion/LTPO), returns all sub-frame OS samples in chronological order (`timeStamp` monotonically increasing). Only non-empty for dispatched `pointermove` / `pointerrawupdate`; returns `[]` for `pointerdown`/`pointerup`/nested coalesced events ([`w3c/pointerevents#224`](https://github.com/w3c/pointerevents/issues/224)). Coalesced instances are never dispatched independently (`cancelable: false`, `bubbles: false`).
* **`getPredictedEvents()`:**
  * Shipped in **Chrome 77**, backed by `KalmanPredictor` ([§6.1.7](#617-input-prediction-pipeline-uibaseprediction)). **Note:** Unlike `getCoalescedEvents()`, `getPredictedEvents()` in Blink's `pointer_event.idl` is **not** marked `[SecureContext]`.
* **`pointerrawupdate`:**
  * Dispatched immediately off the `rAF` cadence (e.g., 120–1000 Hz raw stylus/mouse reporting; non-cancelable). Shipped in **Chrome 77**, and **restricted exclusively to secure contexts in Chrome 142** ([MDN `pointerrawupdate`](https://developer.mozilla.org/en-US/docs/Web/API/Element/pointerrawupdate_event), [Chrome 142 showcase](https://chrome-platform-showcase.com/v142/interoperable-pointerrawupdate-events-exposed-only-in-secure-contexts/signature-pad/)).
  * **No longer Chromium-only!** Firefox added partial support in **Firefox 140** and full support in **Firefox 148** (fixing `movementX/Y === 0`, [`bugzil.la/1987671`](https://bugzilla.mozilla.org/show_bug.cgi?id=1987671)). Safari still does not support it (`false`).

### 6.2.12 `PointerEventFactory` Defaults & `click` / `auxclick` / `contextmenu`

From [`third_party/blink/renderer/core/events/pointer_event_factory.cc`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/pointer_event_factory.cc#L50-L135):
* **`pointerId` allocation:** `kReservedNonPointerId = -1` (keyboard/a11y activation), `kInvalidId = 0`, **`kMouseId = 1`** (matching Edge/IE), touch and pen IDs start at **`2` and monotonically increment (`current_id_++`) without resetting** for the lifetime of the frame.
* **`pressure`:** `0` when `buttons === 0`, `0.5` when pressed and hardware reports `NaN` (`force` unavailable), otherwise normalized hardware force in `[0, 1]`.
* **`width` / `height`:** Default `1` CSS px (`width = raw / LayoutZoomFactor()`). On **`pointerup`**, even known hardware dimensions are **reset to `1`** per [`w3c/pointerevents#225`](https://github.com/w3c/pointerevents/issues/225) ([`#L110-L114`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/pointer_event_factory.cc#L110-L114)).
* **`click` / `auxclick` / `contextmenu` as `PointerEvent`:** Shipped in **Chrome 92** (keyboard activation sets `pointerId: -1` and `pointerType: ""`). Now also in **Firefox 129** and **Safari 18.2** (except `contextmenu` on Safari iOS, which remains unsupported: [`webkit.org/b/213953`](https://webkit.org/b/213953)).

### 6.2.13 `setPointerCapture()` Quirks

* **DOM detachment:** Removing a capturing element from the DOM (`PointerEventManager::NodeWillBeRemoved`, [`pointer_event_manager.cc#L320`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/pointer_event_manager.cc#L320)) implicitly releases capture (sending `lostpointercapture` to the document/detached target handling path per spec; virtual-DOM libraries that unmount/remount nodes mid-drag will silently lose capture!).
* **Implicit capture on touch:** Touch pointers are implicitly captured to their `pointerdown` target in Chromium/Gecko/WebKit unless explicitly released via `releasePointerCapture(e.pointerId)`.
* **`click` target retargeting:** Under Pointer Events Level 3, if an element explicitly captures a mouse pointer, `click` targets the capturing element. However, for **touch taps**, Chrome (as of **Chrome 136**, explicitly referenced by Gecko's matching pref comment in `StaticPrefList.yaml:6227`) does *not* force `click` onto an implicitly capturing `pointerup` element when the finger lifted elsewhere or outside; Gecko mirrored this exact quirk (`dispatch_click_on_pointer_capturing_element.except_touch = true`).
* **Boundary events & pending capture:** Capture is *pending* until the next pointer event (`gotpointercapture` fires synchronously right before that event, triggering `pointerover`/`pointerenter` on the capture target and `pointerout`/`pointerleave` on the previously hovered element — see [`w3c/pointerevents#566`](https://github.com/w3c/pointerevents/issues/566)).
* **Mouse compatibility events difference:** In Chrome, `setPointerCapture()` captures only `pointer*` events (not `mousemove`/`mouseup` outside the target window element in the way legacy Firefox used to); always listen to `pointermove`/`pointerup` when using `setPointerCapture()`.
* **Cross-origin `<iframe>` crossing:** Without `setPointerCapture()`, dragging a mouse across a cross-origin iframe loses all `pointermove`/`pointerup` events to the iframe; calling `setPointerCapture()` on `pointerdown` keeps events flowing to the parent document's capturing element across iframe boundaries and outside the browser window.

### 6.2.14 Dropped `pointerup`: `visibilitychange`, `blur`, `alert()`, Tab Switch

Synchronous modal dialogs (`window.alert()`, `confirm()`, `prompt()`), OS task switches, or tab switches while a pointer is down can leave JS gesture state machines stuck with phantom active pointers (`pointerup` and even `pointercancel` may be skipped across platforms — see [`w3c/pointerevents#407`](https://github.com/w3c/pointerevents/issues/407)). Notice Blink itself carries `TODO(crbug/545647)` ([`pointer_event_manager.cc#L260`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/pointer_event_manager.cc#L260)) on incomplete state resets. **Defensive pattern:**
1. Clear all active pointers on `window` `blur`, `document` `visibilitychange` (`hidden`), and `pagehide`.
2. On every `pointermove`, if `event.buttons === 0` for a pointer tracked as currently pressed, synthesize an internal cancel/release ([`w3c/pointerevents#407`](https://github.com/w3c/pointerevents/issues/407)).

### 6.2.15 CSS `touch-action` Quirks

* **Ignored element types (spec-mandated):** Per [W3C Pointer Events L3](https://www.w3.org/TR/pointerevents3/) and [MDN `touch-action`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action), `touch-action` applies to all elements **EXCEPT**: non-replaced inline elements (`<span>`, `<a>` with default `display: inline`), table rows (`<tr>`), row groups (`<thead>`/`<tbody>`/`<tfoot>`), table columns (`<col>`), and column groups (`<colgroup>`). Setting `touch-action: none` on an inline `<span>` does **nothing** until you add `display: inline-block` or `block`.
* **Directional values (`pan-left`, `pan-right`, `pan-up`, `pan-down`):** Full Chromium support since **Chrome 55** ([`touch_action_filter.cc#L430-L439`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touch_action_filter.cc#L430-L439)), where note the sign convention: `deltaXHint > 0` (content moving right = finger dragging right = revealing *left* content) maps to **`kPanLeft`**, and `deltaYHint > 0` maps to **`kPanUp`**. **Unsupported in both Firefox ([`bugzil.la/1285685`](https://bugzil.la/1285685)) and Safari!**
* **Multi-finger intersection ([`touch_action_filter.cc#L377-L397`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touch_action_filter.cc#L377-L397)):** For multi-touch gestures, Chromium bitwise-ANDs (`&`) the effective `touch-action` of *every* active finger. Moreover, per `crbug.com/632525`, **any `GestureScrollBegin` with `pointer_count >= 2` is suppressed unless `kPinchZoom` is allowed** — even for parallel two-finger panning!
* **Immutable mid-gesture:** Changing `element.style.touchAction` inside `pointerdown` or `pointermove` has **no effect** on the already-started touch sequence; `touch-action` is evaluated once at touch contact start (`ACTION_DOWN`).

### 6.2.16 Samsung Internet & Android WebView Specific Quirks

* **Samsung Galaxy / Samsung Internet `@media (hover: hover)` bug:** Samsung Android OS exposes touch digitizer metadata mimicking a hover-capable touchpad (even on Galaxy models without S-Pen support), causing Chromium-based browsers (Chrome Android & Samsung Internet) to falsely match **`@media (hover: hover)`** (`crbug.com/940256`, analyzed in [Ctrl.blog](https://www.ctrl.blog/entry/css-media-hover-samsung/)). By contrast, Firefox for Android discards OS detection and hardcodes `@media (hover: none)` and `(pointer: coarse)`.
* **Samsung S-Pen hardware button bug:** On multiple Samsung Galaxy Ultra/Tab devices (e.g., SM-S908B, SM-P610), holding the S-Pen barrel button while touching the screen suppresses or drops `PointerEvent`s in Chromium ([`crbug.com/40241490`](https://issues.chromium.org/issues/40241490)). S-Pen hover triggers continuous `pointermove` (`pointerType: 'pen'`, `buttons: 0`, `pressure: 0`), while Samsung One UI Edge Panels and Smart Select capture edge swipes / barrel-button drags at the OS layer (issuing `pointercancel`).
* **Android WebView (`AwContents.java`) nested scrolling conflicts:** Inspecting [`android_webview/java/src/org/chromium/android_webview/AwContents.java#L5203-L5230`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/android_webview/java/src/org/chromium/android_webview/AwContents.java#L5203-L5230):
  * On `ACTION_DOWN`, WebView only automatically calls `mContainerView.getParent().requestDisallowInterceptTouchEvent(true)` for a single **stylus** pointer over an editable text field (`HitTestDataType::kEditText == 9`, L5219–L5224).
  * For normal finger touches inside a native host `ViewPager` / `ViewPager2` or `SwipeRefreshLayout`, the parent Android `ViewGroup` evaluates `onInterceptTouchEvent()` **synchronously** before WebView receives an async renderer touch ACK! As a result, horizontal web carousels inside `ViewPager` or downward canvas drags inside `SwipeRefreshLayout` get **stolen natively** (firing `touchcancel`/`pointercancel`) unless the host app subclasses `WebView` to call `requestDisallowInterceptTouchEvent(true)` on `ACTION_DOWN` and releases it in `onOverScrolled()` when `clampedX` / `clampedY` is `true` (and enables `isNestedScrollingEnabled = true` for `SwipeRefreshLayout`).

---

## 6.3 Gecko / Firefox (Desktop & Android Fenix) Internal APZ Engine & Quirks

Firefox handles touch/trackpad panning, zooming, flinging, and tap recognition inside **APZ (Asynchronous Pan/Zoom)** under [`gfx/layers/apz/src/`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp). Unlike Chromium (which operates primarily in DIPs), APZ expresses most spatial thresholds in **physical screen inches** (multiplied at runtime by the display DPI).

### 6.3.1 APZ & UI Preference Table: Desktop Defaults vs Android (Fenix / GeckoView)

Desktop defaults come from [`modules/libpref/init/StaticPrefList.yaml`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml) (22,333 lines total); Android overrides live in [`mobile/android/app/geckoview-prefs.js`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/mobile/android/app/geckoview-prefs.js).

| Preference Name | Desktop Default (`StaticPrefList.yaml`) | Android Fenix Override (`geckoview-prefs.js`) | Unit / Notes & Source Line |
| :--- | :--- | :--- | :--- |
| `apz.touch_start_tolerance` | `0.1f` in (~`9.6` px @ 96 dpi) | **`0.06` in** (~`9.6` dp @ 160 dpi) | Screen inches; Android lowered in [`bugzil.la/1230077`](https://bugzil.la/1230077) ([YAML#L882](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L882), [GV#L60](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/mobile/android/app/geckoview-prefs.js#L60)) |
| `apz.touch_move_tolerance` | `0.1f` in | **`0.03` in** (~`4.8` dp @ 160 dpi) | Screen inches; non-scrollable frames ([YAML#L872](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L872), [GV#L57](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/mobile/android/app/geckoview-prefs.js#L57)) |
| `apz.second_tap_tolerance` | `0.5f` in | **`0.3` in** (~`48` dp @ 160 dpi) | Screen inches; double-tap / one-touch pinch max separation, [`bugzil.la/1391770`](https://bugzil.la/1391770) ([YAML#L849](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L849), [GV#L54](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/mobile/android/app/geckoview-prefs.js#L54)) |
| `apz.max_tap_time` | `300` ms | `300` ms | Max duration of a single tap & double-tap gap ([YAML#L719](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L719)) |
| `apz.content_response_timeout` | `400` ms | **`600` ms** | APZ wait for main-thread `preventDefault()` ACK ([YAML#L506](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L506), [GV#L28](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/mobile/android/app/geckoview-prefs.js#L28)) |
| `ui.click_hold_context_menus` | `false` | `false` | Mouse click-hold context menus ([YAML#L20854](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L20854)) |
| `ui.click_hold_context_menus.delay` | **`500` ms** | `500` ms | Touch long-tap timeout in `GestureEventListener::CreateLongTapTimeoutTask()` ([YAML#L20861](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L20861), [GEL#L636](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/GestureEventListener.cpp#L636)) |
| `apz.axis_lock.mode` | `2` (`STICKY`) | `2` (`STICKY`) | `0=FREE`, `1=STANDARD`, `2=STICKY`, `3=DOMINANT_AXIS` (touchpad-only) ([YAML#L501](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L501)) |
| `apz.axis_lock.lock_angle` | `M_PI / 6.0` (**30°**) | `M_PI / 6.0` (**30°**) | Radians from X/Y axis to enter lock ([YAML#L487](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L487)) |
| `apz.axis_lock.breakout_angle` | `M_PI / 8.0` (**22.5°**) | **`0.5235988` rad (30°)** | Angle past off-axis required to break sticky lock ([YAML#L470](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L470), [GV#L25](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/mobile/android/app/geckoview-prefs.js#L25)) |
| `apz.axis_lock.breakout_threshold` | `1.0f / 32.0f` (`0.03125` in) | `0.03125` in | Min screen-inch displacement to evaluate breakout ([YAML#L476](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L476)) |
| `apz.axis_lock.direct_pan_angle` | `M_PI / 3.0` (**60°**) | `M_PI / 3.0` (**60°**) | Used **only** for `touch-action: pan-x` / `pan-y` to match IE ([YAML#L481](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L481)) |
| `apz.pinch_lock.mode` | `2` | `2` | `scroll_lock_threshold = 1/16 in`, `span_lock_threshold = 1/32 in`, `span_breakout_threshold = 1/32 in`, `buffer_max_age = 80 ms` ([YAML#L803-L823](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L803-L823)) |
| `apz.touch_scroll.buffer_max_age` | `200` ms | `200` ms | Touch scroll sampling buffer ([YAML#L877](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L877)) |
| `apz.one_touch_pinch.enabled` | `false` (`@IS_ANDROID@`) | **`true`** | Double-tap-drag zoom ([YAML#L749](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L749)) |
| `apz.fling_friction` | `0.002f` | `0.004` *(unused; uses Android spline)* | Desktop: $v(t_1) = v(t_0)(1 - f)^{t_1 - t_0}$ ($t$ in ms) ([YAML#L621](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L621), [GV#L44](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/mobile/android/app/geckoview-prefs.js#L44)) |
| `apz.android.chrome_fling_physics.*` | `friction=0.015f`, `inflexion=0.35f`, `stop_threshold=0.1f` | Same (active on Android) | Matches Chromium `mobile_scroller.cc` identically! ([YAML#L444-L454](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L444-L454)) |
| `apz.fling_min_velocity_threshold` | `0.5f` px/ms (`500` px/s) | `0.5f` px/ms | Screen px/ms ([YAML#L626](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L626)) |
| `apz.fling_stopped_threshold` | `0.01f` px/ms | **`0.0`** (`bug 1229462`) | Screen px/ms ([YAML#L636](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L636), [GV#L47](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/mobile/android/app/geckoview-prefs.js#L47)) |
| `apz.fling_stop_on_tap_threshold` | `0.05f` px/ms | `0.05f` px/ms | Above this speed, tap stops fling without clicking ([YAML#L631](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L631)) |
| `apz.fling_accel_min_fling_velocity` | `1.5f` px/ms | `1.5f` px/ms | Replaces legacy `apz.fling_accel_min_velocity` ([YAML#L581](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L581)) |
| `apz.fling_accel_min_pan_velocity` | `0.8f` px/ms | `0.8f` px/ms | Min new pan velocity to trigger acceleration ([YAML#L586](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L586)) |
| `apz.fling_accel_max_pause_interval_ms` | `50` ms | `50` ms | Replaces legacy `apz.fling_accel_interval_ms` ([YAML#L591](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L591)) |
| `apz.fling_accel_base_mult` / `supplemental_mult` | `1.0f` / `1.0f` | `1.0f` / `1.0f` | Linear velocity boost multipliers ([YAML#L571-L576](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L571-L576)) |
| `apz.velocity_bias` | `0.0f` | `0.0f` | **Surprise:** Displayport offset multiplier, *not* velocity sample weighting! ([YAML#L887](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L887)) |
| `apz.velocity_relevance_time_ms` | `100` ms | `100` ms | Matches Chromium's `kHorizonMS = 100` ([YAML#L892](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L892)) |
| `apz.max_velocity_queue_size` | `5` | `5` | Used by `SimpleVelocityTracker` ([YAML#L729](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L729)) |
| `apz.max_velocity_inches_per_ms` | `-1.0f` (uncapped) | **`0.07` in/ms** (`70` in/s) | Android adds cubic Bezier boost `(0.59, 0.46), (0.05, 1.00)` above `0.01 in/ms` ([GV#L34-L51](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/mobile/android/app/geckoview-prefs.js#L34-L51)) |
| `apz.overscroll.*` | `enabled=true`, `spring_stiffness=200`, `damping=1.1`, `max_velocity=10`, `stop_distance_threshold=5.0f` | Same (`stop_velocity_threshold=0.01`, `stretch_factor=0.35` in `all.js`) | Critically/over-damped spring physics ([YAML#L754-L787](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L754-L787)) |
| `apz.drag.enabled` | `true` | **`false`** | Scrollbar thumb APZ dragging ([GV#L31](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/mobile/android/app/geckoview-prefs.js#L31)) |

### 6.3.2 APZ Axis-Lock Angle Math (`AsyncPanZoomController.cpp`)

In [`AsyncPanZoomController.cpp#L3610-L3765`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L3628-L3692), APZ classifies a drag vector $\mathbf{v} = (\Delta x, \Delta y)$ relative to the X and Y axes using two distinct cone angles:

```text
           Y (90°)
           │  /  30° lock_angle (normal 2D scroll)
           │ /
  60°      │/     Free diagonal zone (30° < θ < 60°)
  direct   ├─────────── X (0°)
  pan_angle (only when touch-action restricts to pan-x or pan-y!)
```

* **`FREE` (`0`):** Always pans freely in both X and Y (`PANNING`).
* **`STANDARD` (`1`):** Locks to `PANNING_LOCKED_X` if $|\theta| \le 30^\circ$ (`lock_angle = π/6`), `PANNING_LOCKED_Y` if $|90^\circ - \theta| \le 30^\circ$, otherwise `PANNING` (free diagonal). Never unlocks during the gesture.
* **`STICKY` (`2` — Default):** Enters lock at `lock_angle` (30°). While locked, once incremental displacement exceeds **`breakout_threshold = 1/32 in`**, if the new movement vector lies within **`breakout_angle` of the *orthogonal* axis** (**22.5°** on desktop, **30°** on Android — i.e., ≥ 67.5° from the locked axis on desktop, ≥ 60° on Android), APZ **breaks out** and switches to free panning (or re-locks depending on `AxisLockMode::BREAKABLE` transitions).
* **`DOMINANT_AXIS` (`3`):** Touchpad-only dominant axis selection.
* **IE-Compatible `direct_pan_angle` (60°):** When CSS restricts scrolling to a single axis (`touch-action: pan-x` or `pan-y`), APZ widens the acceptance cone from **30° to 60°** (`π/3`) so sloppy diagonal drags still initiate the sole permitted scroll direction cleanly instead of feeling "stuck" ([`AsyncPanZoomController.cpp#L3642-L3656`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AsyncPanZoomController.cpp#L3642-L3656)).

### 6.3.3 `GestureEventListener`, Dual Velocity Trackers & `AndroidFlingPhysics`

* **Hardcoded Pinch Constants ([`GestureEventListener.cpp#L36-L42`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/GestureEventListener.cpp#L36-L42)):**
  * `PINCH_START_THRESHOLD = 35.0f` screen pixels (triggers on *either* `mSpanChange > 35` **or** `mFocusChange > 35` — note unlike Chromium's `min_scaling_span`, this is a fixed 35 screen-px threshold!).
  * `ONE_TOUCH_PINCH_SPEED = 0.005f` (identical constant to Chromium's `kDoubleTapDragZoomSpeed`!).
  * Notice [`GestureEventListener.cpp#L633-L638`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/GestureEventListener.cpp#L633-L638): long-tap compensates for `alreadyElapsed = block->GetTimeSinceBlockStart()` against `ui.click_hold_context_menus.delay` (`500 ms`), matching Chrome Android's effective `500 ms` (`400 + 100 ms`)!
* **Dual Velocity Trackers:**
  * **Desktop — [`SimpleVelocityTracker.cpp`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/SimpleVelocityTracker.cpp#L22-L40):** Simple moving average over up to `apz.max_velocity_queue_size = 5` samples, discarding samples closer than `MIN_VELOCITY_SAMPLE_TIME = 5 ms` and older than `100 ms`.
  * **Android — [`AndroidVelocityTracker.cpp`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AndroidVelocityTracker.cpp#L20-L58):** Ported directly from Chromium's **`LSQ2`** (`kDegree = 2`, `kHistorySize = 20`, `kAssumePointerMoveStoppedTime = 40 ms`, unweighted `w[m] = 1.0f`, merges samples arriving `< 1.0 ms` apart). Note it uses unrestricted `LSQ2` (not `LSQ2_RESTRICTED`).
* **Android Fling Physics ([`AndroidFlingPhysics.cpp#L30-L88`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/AndroidFlingPhysics.cpp#L30-L88)):** Intentionally replicates Chromium's `mobile_scroller.cc` spline with identical `kDecelerationRate = 2.3582018f`, `friction = 0.015f`, `inflexion = 0.35f`, and `stop_threshold = 0.1f`.

### 6.3.4 Gecko Event Targeting / "Fluffing" (`PositionedEventTargeting.cpp`)

Gecko's equivalent of Blink Touch Adjustment lives in [`layout/base/PositionedEventTargeting.cpp#L52-L75`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/PositionedEventTargeting.cpp#L52-L75), controlled by `ui.touch.radius.*` and `ui.mouse.radius.*` ([`StaticPrefList.yaml#L20871-L20971`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L20871-L20971)):
* **Enabled by default only on Android** (`@IS_ANDROID@`).
* **Asymmetric physical-mm search box:**
  * **Android (`ui.touch.radius.*` & `ui.mouse.radius.*`):** `top = 2 mm`, `right = 3 mm`, `bottom = 2 mm`, `left = 3 mm` (6 mm × 4 mm box).
  * **Desktop (if manually enabled):** `top = 12 mm`, `right = 8 mm`, `bottom = 4 mm`, `left = 8 mm` (biased upward to compensate for fingertip parallax).
* **Subtle difference from Blink:** If the exact element under the pointer is *already* clickable (`click`/`mousedown`/`mouseup` listener, `<a>`/`<button>`/`<input>`/`<select>`/`<textarea>`/`<label>`, `role="button"`), Gecko immediately selects it without running distance ranking. With `ui.touch.radius.single_touch.treat_clickable_as_touchable = true`, single touches snap to nearby clickable elements too — and `ui.mouse.radius.reposition = true` on Android repositions simulated mouse coordinates onto the chosen frame.

### 6.3.5 Firefox Touch & Pointer Event Quirks

1. **`TouchEvent` hidden on Desktop Firefox unless touch hardware detected:**  
   Controlled by `dom.w3c_touch_events.enabled` ([`StaticPrefList.yaml#L6243-L6247`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L6243-L6247)): **`0` (disabled) on macOS**, **`2` (autodetect) on Windows, Linux GTK3, and Android**. On non-touch desktops, `'ontouchstart' in window === false`. Even on touch-capable Windows/Linux desktops, **`dom.w3c_touch_events.legacy_apis.enabled`** (`ontouch*` handler attributes, `document.createTouch`, `createTouchList`, `createEvent("TouchEvent")`) is **`@IS_ANDROID@` (`false` on desktop!)** ([YAML#L6236-L6238](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L6236-L6238)). Historically, Firefox briefly shipped `TouchEvent` in 18–23, removed it in 24 ([`bugzil.la/888304`](https://bugzil.la/888304)), and re-shipped in **Firefox 52**.
2. **Windows `WM_POINTER` vs `WM_TOUCH` split:**  
   In [`StaticPrefList.yaml#L6182-L6195`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L6182-L6195), Firefox uses `WM_POINTER` for mouse/pen (`dispatch_by_pointer_messages = true`, [`bugzil.la/1487509`](https://bugzilla.mozilla.org/show_bug.cgi?id=1487509)), **but keeps `dispatch_by_pointer_messages.touch = false`** (still consuming legacy `WM_TOUCH` for touchscreens!). Pen scrolling is enabled via `scroll_by_pen.enabled = true`.
3. **`touch-action: pan-left / pan-right / pan-up / pan-down` UNSUPPORTED:**  
   Firefox supports `auto`, `none`, `pan-x`, `pan-y`, `manipulation` (FF 52) and `pinch-zoom` (FF 85), but **still does NOT support directional `pan-left`, `pan-right`, `pan-up`, `pan-down`** ([`bugzil.la/1285685`](https://bugzil.la/1285685), MDN BCD [`touch-action.json`](https://github.com/mdn/browser-compat-data/blob/281833962b094fd19558aaecbeedead57641f395/css/properties/touch-action.json)). Always provide `pan-x` / `pan-y` fallbacks.
4. **`getCoalescedEvents()` always empty on Firefox for Android:**  
   Per MDN BCD [`PointerEvent.json`](https://github.com/mdn/browser-compat-data/blob/281833962b094fd19558aaecbeedead57641f395/api/PointerEvent.json), `getCoalescedEvents()` landed on desktop in FF 59, while on **Firefox for Android 79+**, it is flagged partial: *"The method always returns an empty array, regardless of the user's actions."* *(Note: Gecko's `EnsureFillingCoalescedEvents()` at [`PointerEvent.cpp#L485-L506`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/PointerEvent.cpp#L485-L506) fills a single synthetic fallback entry when invoked for trusted `ePointerMove`/`ePointerRawUpdate` events — verify against target Fenix build rather than assuming `length > 0`!)*
5. **`getPredictedEvents()` is a NO-OP STUB for native input!**  
   Even though MDN BCD lists `version_added: "89"`, [`PointerEvent.cpp#L508-L521`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/PointerEvent.cpp#L508-L521) explicitly states: **`// XXX Add support for native predicted events, bug 1550461`**. On native/trusted events, Firefox **always returns `[]`**; only script-constructed `new PointerEvent('pointermove', { predictedEvents: [...] })` populates it!
6. **`pointerrawupdate` landed in FF 140 → fixed in FF 148:**  
   Firefox 140 shipped `pointerrawupdate` with a bug where `movementX` and `movementY` were always `0` ([`bugzil.la/1987671`](https://bugzilla.mozilla.org/show_bug.cgi?id=1987671)); fixed in **Firefox 148** (released Feb 24, 2026; [MDN Firefox 148 release notes](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/148)).
7. **`setPointerCapture()` & implicit capture:**
   * Implicit capture for touch is controlled by `dom.w3c_pointer_events.implicit_capture = true` ([YAML#L6213](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L6213)).
   * Invalid `pointerId` threw non-standard `InvalidPointerId` prior to **Firefox 82**, now throws **`NotFoundError`** ([`bugzil.la/1662124`](https://bugzil.la/1662124)). Calling `releasePointerCapture()` on `pointerup` with Windows touch/pen IDs historically threw in FF ≤79 ([`bugzil.la/1556703`](https://bugzilla.mozilla.org/show_bug.cgi?id=1556703)); always guard with `if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)`.
   * `click` on capturing element: `dispatch_click_on_pointer_capturing_element = true`, **`except_touch = true`** (*"compatible with Chrome 136"*, [YAML#L6221-L6230](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L6221-L6230)).
8. **`pointerId`, `pressure`, `width`/`height`, Resist Fingerprinting & `timeStamp`:**
   * In Gecko [`widget/MouseEvents.h#L59`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/widget/MouseEvents.h#L59), default `pointerId = 0` (so mouse `pointerId` can be **`0`** on macOS/Linux/older Gecko, vs **`1`** in Chrome/Edge — **never check `if (e.pointerId)` truthiness!** Use `e.pointerId !== null`). Touch `pointerId` values come from OS touch identifiers and may be **recycled** across gestures (e.g., `0`, `1`, `2`), unlike Chrome's monotonic counter.
   * `mWidth = 1.0`, `mHeight = 1.0`, `mPressure = 0` defaults (`0.5` computed when active buttons without hardware pressure).
   * **Resist Fingerprinting (`privacy.resistFingerprinting`):** In [`PointerEvent.cpp#L297-L312`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/events/PointerEvent.cpp#L297-L312), when RFP is enabled, `width` and `height` are clamped to `1.0`, `pointerId` is spoofed (`sSpoofedPointerId`), and `event.timeStamp` is coarsened (reducing velocity precision in `dx / dt` calculations — guard against `dt === 0`!).
9. **`click` / `auxclick` / `contextmenu` as `PointerEvent`:** Shipped in **Firefox 129** ([`bugzil.la/1675847`](https://bugzil.la/1675847)).
10. **Fractional `MouseEvent` coordinates:** Shipped in **Firefox 135** (vs Chrome 64, Safari 26.2).
11. **Firefox Android (Fenix) specific quirks:**
    * **Pull-to-refresh toggle history:** Added in **Firefox 112**, **disabled by default in 116.3.0 / 117 Beta** due to web-compat bugs ([`bugzil.la/1847282`](https://bugzilla.mozilla.org/show_bug.cgi?id=1847282)), re-enabled then **disabled by default again in Firefox 127 release** ([`bugzil.la/1895632`](https://bugzilla.mozilla.org/show_bug.cgi?id=1895632); remains toggleable in *Settings → Customize* and on in Nightly — see [gHacks report](https://www.ghacks.net/2023/08/20/mozilla-disables-pull-to-refresh-by-default-in-firefox-for-android/)). Historical bugs included ignoring `touch-action: none` ([`fenix#16574`](https://github.com/mozilla-mobile/fenix/issues/16574)), firing mid-scroll when crossing `scrollTop === 0` ([`fenix#16577`](https://github.com/mozilla-mobile/fenix/issues/16577)), and conflicting with one-finger zoom / fast flings ([`fenix#9766`](https://github.com/mozilla-mobile/fenix/issues/9766), [`bugzil.la/1687430`](https://bugzilla.mozilla.org/show_bug.cgi?id=1687430)).
    * **Dynamic toolbar:** Fenix supports top or bottom address bar placement that slides off-screen on `INPUT_RESULT_HANDLED` scrolls ([`bugzil.la/1687430`](https://bugzilla.mozilla.org/show_bug.cgi?id=1687430)), shifting bottom fixed-position targets during scroll.
    * **Long-press `contextmenu`:** Unlike Chrome Android (which frequently follows `contextmenu` with `pointercancel` on any micro-movement), Firefox Android emits `pointerdown → gotpointercapture → contextmenu → pointerup → lostpointercapture` when the menu is suppressed ([Red Blob Games](https://www.redblobgames.com/making-of/draggable/)).
    * **Two-finger pinch vs scroll:** Because `PINCH_START_THRESHOLD = 35.0f` is in raw screen pixels (not DPI-scaled inches!), high-DPI Android phones (`3x`–`4x` density) trigger APZ pinch transitions after only ~9–12 dp of span or focus movement — noticeably twitchier than lower-DPI devices.

---

## 6.4 Cross-Browser Comparison & Interop (WPT / Interop 2023–2026)

### 6.4.1 Interop 2023–2026 Trajectory

* **Interop 2022 → 2025 (`Pointer and mouse events` Focus Area):** Started as an Interop 2022 Investigation, promoted to a scored Focus Area across **Interop 2023, Interop 2024, and Interop 2025** ([`wpt.fyi/interop-2025`](https://wpt.fyi/interop-2025?feature=interop-2023-events)).
  * **Interop 2025 final dashboard scores** (`Chrome / Edge / Firefox / Safari / Interop`):
    * **Stable** ([`wpt.fyi/interop-2025?stable`](https://wpt.fyi/interop-2025?stable)): **`100%` Chrome · `97.6%` Edge · `100%` Firefox · `95.7%` Safari · `93.3%` Interop**.
    * **Experimental** ([`wpt.fyi/interop-2025`](https://wpt.fyi/interop-2025)): **`100%` Chrome · `100%` Edge · `100%` Firefox · `95.7%` Safari TP · `95.7%` Interop**.
  * **Major blind spot:** The Interop 2023–2025 test slice covered **desktop mouse events only** — automated **touch and pen** Pointer Events were explicitly excluded because cross-browser CI lacked real mobile/touch WebDriver infrastructure!
* **Interop 2026 & Beyond:**
  * `Pointer and mouse events` **graduated out** of Interop 2026.
  * **Mobile Testing** continues as an Investigation Project (focusing on dynamic UI location bars and virtual keyboards across mobile viewports).
  * Proposals for a dedicated **"Pointer Events for Mobile"** focus area were submitted as `web-platform-tests/interop#1123` (for Interop 2026, closed/not selected) and `web-platform-tests/interop#1427` (filed Sept 2026 for Interop 2027).
* **Major Interop Fixes Landed (2024–2026):**
  * `click`/`auxclick`/`contextmenu` as `PointerEvent` across all 3 engines (Chrome 92, Firefox 129, Safari 18.2; iOS `contextmenu` still open).
  * `getCoalescedEvents()` & `getPredictedEvents()` API availability in Safari 18.2; `[SecureContext]` enforcement in Chrome 129 (`getCoalescedEvents`) and Chrome 142 (`pointerrawupdate`).
  * `pointerrawupdate` shipped in Firefox 140 and fixed (`movementX/Y`) in Firefox 148.
  * `dragstart` firing `pointercancel` on desktop Chrome 148 (`SuppressPointerStreamAfterDrag`).
  * `overscroll-behavior` honored on non-scrollable overflow containers in Chrome 144 and Firefox 150.
  * `click` target on touch implicit capture aligned between Chrome 136 and Firefox (`except_touch = true`).
  * Fractional `MouseEvent` coordinates in Firefox 135 and Safari 26.2.

### 6.4.2 Seven-Browser Feature & Quirk Comparison Matrix

*All version numbers verified from MDN Browser Compat Data commit `281833962b094fd19558aaecbeedead57641f395` unless noted.*

| Feature / Behavior | Chrome Android | Chrome Desktop | Edge (Windows) | Firefox Android (Fenix) | Firefox Desktop | Safari iOS | Safari macOS |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`PointerEvent` (base)** | 55+ | 55+ | 12+ (Blink 79+) | 79+ | 59+ | 13+ | 13+ |
| **`TouchEvent` API** | 22+ | 22+ | 79+ | 6+ | 52+ (autodetect; **off on macOS**) | 3.2+ | **No** (`false`) |
| **Touch slop (internal)** | `8 dp` (AOSP; OEM varies) | `15 DIP` (`6 DIP` CrOS) | `15 DIP` | `0.06 in` (~`9.6 dp`) | `0.1 in` (~`9.6 px`) | WebKit internal | N/A (trackpad) |
| **Long-press delay (effective)** | **`500 ms`** (`400 + 100`) | **`650 ms`** (`500 + 150`) | **`650 ms`** | **`500 ms`** (`click_hold`) | **`500 ms`** | WebKit internal | N/A |
| **Axis-lock angle** | `38.66°` (`1.25:1`) | `38.66°` (`1.25:1`) | `38.66°` (`1.25:1`) | `30°` lock / `30°` breakout (`60°` 1D) | `30°` lock / `22.5°` breakout (`60°` 1D) | WebKit internal | N/A |
| **Velocity tracker** | `LSQ2` (100 ms / 20 pts) | **`LSQ2_RESTRICTED`** | **`LSQ2_RESTRICTED`** | `LSQ2` (`AndroidVelocityTracker`) | `SimpleVelocityTracker` (5-pt avg) | WebKit internal | WebKit internal |
| **Touch ACK timeout** | **200 ms** (desktop site) / **1000 ms** (mobile) | **None** (`false`) | **None** (`false`) | **600 ms** | **400 ms** | WebKit internal | N/A |
| **`touch-action`: `pan-x/y`, `none`, `manipulation`** | 36+ | 36+ | 12+ | 52+ | 52+ | 9.3+ | 13+ |
| **`touch-action: pinch-zoom`** | 56+ | 56+ | 79+ | 85+ | 85+ | 13+ | 13+ |
| **`touch-action: pan-left/right/up/down`** | **55+** | **55+** | **79+** | **No** (`bug 1285685`) | **No** (`bug 1285685`) | **No** | **No** |
| **`overscroll-behavior`** | 63+ (**full 144+**) | 63+ (**full 144+**) | 79+ (**full 144+**) | 59+ (**full 150+**) | 59+ (**full 150+**) | 16+ (partial, `b/243452`) | 16+ (partial, `b/243452`) |
| **`getCoalescedEvents()`** | 58+ (HTTPS-only **129+**) | 58+ (HTTPS-only **129+**) | 79+ (HTTPS-only **129+**) | 79+ (**partial: returns `[]`!**) | 59+ | 18.2+ | 18.2+ |
| **`getPredictedEvents()`** | 77+ (`KalmanPredictor`) | 77+ (`KalmanPredictor`) | 79+ (`KalmanPredictor`) | 89+ (**stub: `[]` native**, `bug 1550461`) | 89+ (**stub: `[]` native**, `bug 1550461`) | 18.2+ | 18.2+ |
| **`pointerrawupdate`** | 77+ (HTTPS-only **142+**) | 77+ (HTTPS-only **142+**) | 79+ (HTTPS-only **142+**) | 140 partial / **148+ full** | 140 partial / **148+ full** | **No** | **No** |
| **`click`/`auxclick` as `PointerEvent`** | 92+ | 92+ | 92+ | 129+ | 129+ | 18.2+ | 18.2+ |
| **`contextmenu` as `PointerEvent`** | 92+ | 92+ | 92+ | 129+ | 129+ | **No** (`b/213953`) | 18.2+ |
| **`altitudeAngle` / `azimuthAngle`** | 86+ | 86+ | 86+ | 131+ | 131+ | 18.2+ | 18.2+ |
| **`persistentDeviceId`** | 128+ | 128+ | 128+ | 141+ | 141+ | **No** | **No** |
| **`MouseEvent.movementX/Y`** | **144+** | 37+ (DIP int, truncated) | 13+ (Blink: DIP int) | 41+ (CSS px) | 41+ (CSS px) | 17+ | 9+ (DIP) |
| **Fractional mouse coords** | 64+ (`movementX/Y` int) | 64+ (`movementX/Y` int) | 79+ | 135+ | 135+ | 26.2+ | 26.2+ |
| **Mouse `pointerId` / Touch IDs** | `1` / monotonic `2, 3, …` | `1` / monotonic `2, 3, …` | `1` / monotonic `2, 3, …` | `0` or `1` / OS-recycled | `0` or `1` / OS-recycled | `1` / large signed ints | `1` |
| **Native pull-to-refresh** | Enabled (suppress w/ `overscroll-behavior-y`) | N/A | N/A | **Off by default** (116.3, 127+; user toggle) | N/A | Enabled (iOS 15+) | N/A |
| **`dragstart` fires `pointercancel`** | Yes | **148+** (`SuppressPointerStreamAfterDrag`) | **148+** | Yes | Yes (spec) | N/A | Spec |
| **`@media (hover: hover)` on phone** | **Buggy on Samsung** (`crbug 940256`) | `hover` | `hover` | Always `none` (hardcoded) | `hover` | `none` | `hover` |

---

## 6.5 Defensive Engineering Checklist for Gesture Libraries (e.g., Hammer.js)

1. **Always check `pointerId !== null && pointerId !== undefined` (never truthiness)** — Gecko emits `pointerId === 0` (and Safari iOS emits negative signed 32-bit integers). Never compare `pointerId === 1` to detect mouse; inspect `event.pointerType`.
2. **Adopt `LSQ2_RESTRICTED` or direction-guarded velocity estimation:** If implementing quadratic regression over a `100 ms` horizon, reject/zero velocities whose dot product with net window displacement is negative (preventing the lift-off whiplash bug Chromium solved on Aura). Also guard against `dt === 0` (Gecko Resist Fingerprinting and coalesced duplicate timestamps).
3. **Never rely on `movementX`/`movementY` outside Pointer Lock** — Chrome Android lacked it until M144, Chrome Desktop truncates it to integer DIPs, Firefox uses CSS px, and `pointerup` always reports `0`. Compute deltas from `clientX`/`clientY` (or `getCoalescedEvents()` when available and non-empty).
4. **Combine `touch-action` + `overscroll-behavior` + `user-select: none` + `contextmenu.preventDefault()`** for full-control gesture surfaces, and **never apply `touch-action` to `display: inline` spans or `<tr>` rows** without changing display mode.
5. **Avoid directional `pan-left/right/up/down` without a `pan-x`/`pan-y` fallback** (unsupported in Firefox & Safari).
6. **Handle stuck/orphaned pointers aggressively:** Reset state on `pointercancel`, `lostpointercapture`, `window.blur`, `visibilitychange` (`hidden`), `pagehide`, **and** any `pointermove` reporting `buttons === 0` for a supposedly active pointer. Guard `releasePointerCapture()` behind `hasPointerCapture()`.
7. **Prevent HTML5 native drag on mouse/touch gesture targets** (`draggable="false"` + `dragstart.preventDefault()`) to support pre-Chrome 148 browsers.
8. **Never feature-detect `getCoalescedEvents()` without checking `typeof e.getCoalescedEvents === 'function'`** (removed on plain `http://` in Chrome 129!) and fall back to `[e]` when it returns `[]` (Firefox Android). Do not assume `getPredictedEvents()` yields non-empty results on Firefox (stubbed, `bug 1550461`).
9. **Test real multi-touch on physical devices** — Chrome DevTools Shift-drag emits compositor pinch gestures directly without synthesizing two `PointerEvent`s.
10. **Beware `touchstart` vs `pointerdown` cancellation:** Calling `pointerdown.preventDefault()` will *not* stop scrolling; calling `touchstart.preventDefault()` requires `{ passive: false }` when bound on `window`/`document`/`body`.

---

## 6.6 Audit of Removed, Renamed, and Unverified Items

To prevent stale folklore from entering the knowledge base, every requested constant/pref absent from current `HEAD` or exact version gap is explicitly documented here:

| Requested Symbol / Question | Verification Status | Finding |
| :--- | :--- | :--- |
| Chromium `semi_long_press_time_in_ms_` | **Absent from `HEAD`** | Not present in `gesture_configuration.h` (`3146de2ee9d3`). Chromium uses `short_press_time_` (`400 ms` base, `300 ms` Android heuristic) and `long_press_time_in_ms_` (`500 ms` base, `400 ms` Android). |
| Chromium `rail_start_proportion_` | **Absent from `HEAD`** | Not present in `ui/events/gesture_detection/`. Chromium touch rail locking is governed by `kMinSnapRatio = 1.25f` and `kSnapBoundToChannelMultiplier = 1.5f` in `snap_scroll_controller.cc`. |
| Chromium `fling_velocity_cap_` | **Absent from `HEAD`** | Not present in `gesture_configuration.h`. Maximum velocity is `max_fling_velocity_` (`17000` DIP/s base/Aura, `8000` dp/s Android unless `kDesktopFlingCurveOnAndroid`). |
| Chromium `VelocityTracker::IMPULSE` | **Absent from `HEAD`** | Upstream Android added `IMPULSE`, but Chromium's `ui/events/velocity_tracker/velocity_tracker.h` only defines `LSQ1`, `LSQ2`, `LSQ2_RESTRICTED`, `LSQ3`, `WLSQ2_DELTA`, `WLSQ2_CENTRAL`, `WLSQ2_RECENT`, `INT1`, `INT2`. |
| Firefox `apz.max_tap_drag_seconds` | **Absent from `HEAD`** | Not present in `StaticPrefList.yaml` (22,333 lines) or `all.js` (`3b9fb2f9da7a`). Tap timing uses `apz.max_tap_time` (`300 ms`) and `ui.click_hold_context_menus.delay` (`500 ms`). |
| Firefox `apz.fling_accel_interval_ms` / `apz.fling_accel_min_velocity` | **Renamed in `HEAD`** | Replaced by `apz.fling_accel_max_pause_interval_ms` (`50`), `apz.fling_accel_min_fling_velocity` (`1.5f`), and `apz.fling_accel_min_pan_velocity` (`0.8f`). |
| Exact Chrome milestone changing `device_scale_factor` in `pointer_event_factory.cc` from physical px to `1` (DIPs) | **Unverified exact milestone** | Verified that current `HEAD` sets `float device_scale_factor = 1;` at `pointer_event_factory.cc:91` (truncating to `int`), but the historical CL landed before the 15 most recent commits (pre-June 2024); exact shipping milestone was not pinpointed in git blame. |
| Exact Firefox milestone enabling document-level passive `touchstart`/`touchmove` by default | **Unverified exact milestone** | Confirmed active in modern Firefox per MDN (`window`, `document`, `document.body`), and Chrome 56 confirmed; exact Firefox release number was not fetched from `EventTarget.json` BCD in this pass. |
| Safari / WebKit internal C++ gesture constants | **Out of scope** | Covered in the dedicated WebKit/Safari section; table rows mark internal WebKit heuristics accordingly. |

---

**Navigation:** [← Ch. 16: Safari & WebKit Quirks Catalog (iOS 9.3–26 / Safari 13–27.3)](16_safari_webkit_quirks_catalog.md) | [Master Index](../README.md) | [Ch. 18: WebKit Proprietary GestureEvent & Force Touch Events →](18_webkit_proprietary_gesture_and_force.md)
