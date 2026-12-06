<!-- Part 4 · Browser Engine Source Internals | Chapter 15 | Internal Section Prefix: §20 -->
> **Part 4 · Browser Engine Source Internals · Chapter 15** *(Internal section prefix: `§20`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Chapter 20 — Cross-Chapter Gap Closer: Primary-Source Code Verification Report

> **Purpose**: Verbatim, commit-pinned source-code verification closing every remaining `[unverified]` gap identified across Wave-1 chapters of the touch-gesture knowledge base. Every constant, formula, rule, and commit hash below was fetched directly via `gh api` (GitHub GraphQL & REST APIs) with zero fabrication. Items not mirrored under an expected repository name are explicitly flagged with provenance.

---

## Pinned Repository & Mirror Index

| Stack / Engine | Repository | Ref / Branch | Pinned Commit SHA | Commit Date (UTC) | Notes |
| --- | --- | --- | --- | --- | --- |
| **Chromium / Blink** | `chromium/chromium` | pinned | `3146de2ee9d3b09a22c779734fb1abade20f14aa` | `2026-12-06T07:57:46Z` | Exact requested SHA |
| **WebKit / WebCore** | `WebKit/WebKit` | pinned | `61a42e4075d6e98346cd096c82cdba41861a1d32` | `2026-12-06T07:47:45Z` | Exact requested SHA |
| **Gecko / Firefox** | `mozilla-firefox/firefox` | pinned | `3b9fb2f9da7aca14f092375a815b3194d58f7607` | `2026-12-05T20:54:41Z` | Exact requested SHA |
| **AOSP frameworks/base** | `aosp-mirror/platform_frameworks_base` | `main` | `1cdfff555f4a21f71ccc978290e2e212e2f8b168` | `2025-03-27T03:38:51Z` | Official GitHub mirror HEAD |
| **AOSP Settings** | `aosp-mirror/platform_packages_apps_Settings` | `main` | `7c598253ff60f06f8e6fe046f18fd88e9daa72d3` | `2025-03-24T07:15:24Z` | Official GitHub mirror HEAD |
| **AOSP frameworks/native** | `GrapheneOS/platform_frameworks_native` *(see note)* | `17-qpr2` | `6c03d26b7ebba4c041aff4b4bfd48262b38043ad` | `2026-12-01T19:08:30Z` | `aosp-mirror/platform_frameworks_native` does **not** exist on GitHub (`Could not resolve to a Repository`). All top commits on the 3 queried files are unmodified Google-authored AOSP commits (`@google.com` / `android-test-infra-autosubmit`). |
| **AndroidX / Compose** | `androidx/androidx` | `androidx-main` | `f40868662ced629bbdf35a988e5a9d3a9606b76f` | `2026-12-05T23:19:28Z` | Official mirror HEAD |

---

## Closed-Gap Status Table

| # | Engine / Repo | Gap Item | Status | Verified Value / Headline Finding | Primary Source Link |
| --- | --- | --- | --- | --- | --- |
| 1.1 | Chromium | Kalman predictor/filter state size, `Q`, `R`, influence, limits | **CLOSED** | 3-state 1D model (`Vector3dF`: pos, vel, acc; no `kStateSize` symbol); `kStableIterNum = 4`; `kSigmaProcess = 0.01`; `kSigmaMeasurement = 1.0`; `kVelocityInfluence = 1.0f`; `kAccelerationInfluence = 0.5f`; `kMaxTimeDelta = 20ms`; `kMaxPredictionTime = 25ms`; `kMaxTimeInQueue = 40ms` | [kalman_filter.cc](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_filter.cc#L10-L32), [kalman_predictor.cc](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_predictor.cc#L16-L20) |
| 1.2 | Chromium | Blink UA stylesheet (`html.css`) gesture/selection rules | **CLOSED** | `touch-action`: 0 rules (set in C++ for `<input type="range">` in `StyleAdjuster`); `user-select`: 13 rules in `html.css` (+1 in `capability_element.css`); `-webkit-user-drag`: 0; `overscroll-behavior`: 0; `-webkit-tap-highlight-color`: 0 | [html.css](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css), [style_adjuster.cc](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/resolver/style_adjuster.cc#L540-L553) |
| 1.3 | Chromium | `kActivationLifespan` | **CLOSED** | `base::Seconds(5)` (`base::Seconds(60)` under `MEMORY_SANITIZER`) | [user_activation_state.h](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/public/common/frame/user_activation_state.h#L15-L24) |
| 1.4 | Chromium | `Node::WillRespondToMouseClickEvents` & `cursor: pointer` | **CLOSED** | `WillRespondToMouseClickEvents()` does **not** check `cursor: pointer`; tap highlight uses a separate `Node::IsLinkHighlightCandidate()` checking `ECursor::kPointer` | [node.cc#L3809-L3816](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/dom/node.cc#L3809-L3816), [node.cc#L1819-L1833](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/dom/node.cc#L1819-L1833) |
| 1.5 | Chromium | `overscroll-behavior: chain` & `scroll-axis-lock` flags | **CLOSED** | `CSSOverscrollBehaviorChain` shipped since **M150** and its flag was **removed** in `027d6fd6d245` (`2026-10-09`); `ScrollAxisLock` is `status: "stable"` | [runtime_enabled_features.json5](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/platform/runtime_enabled_features.json5#L6338-L6341), [css_properties.json5](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/css_properties.json5#L5143-L5167) |
| 1.6 | Chromium | Rotated `touch-action` coordinate space | **CLOSED** | Hit-test rect is inverse-transformed to layer space, **but** `TouchAction` bitmasks are never rotated; `TouchActionFilter::ShouldSuppressScrolling` compares raw screen/viewport `delta_x_hint`/`delta_y_hint` | [touch_action_filter.cc](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touch_action_filter.cc#L381-L444), [input_handler.cc](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/cc/input/input_handler.cc#L1028-L1045) |
| 1.7 | Chromium | `pointer_event_factory.cc` `device_scale_factor = 1` origin | **CLOSED** | Leftover dead variable after `66ad18c093eb` (2022-02-18) gated DSF scaling off under ZoomForDSF and `317f184eedff` (2022-03-23, post-M98) removed the `if (!IsUseZoomForDSFEnabled())` branch | [pointer_event_factory.cc](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/pointer_event_factory.cc#L88-L105) |
| 2.1 | WebKit | UA stylesheet rules (+ iOS rules) | **CLOSED** | No separate iOS `.css` file (`#if WTF_PLATFORM_IOS_FAMILY` in `html.css` + 1-line `RenderThemeIOS::extraDefaultStyleSheet()`). 15 rules total: 11 `-webkit-user-select`, 3 `-webkit-tap-highlight-color` (iOS), 1 `overscroll-behavior: contain`; 0 `touch-action`, 0 `-webkit-touch-callout` | [html.css](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css), [RenderThemeIOS.mm](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/ios/RenderThemeIOS.mm#L1446-L1449) |
| 2.2 | WebKit | Transient user activation timeout | **CLOSED** | `defaultTransientActivationDuration { 5_s }` in `LocalDOMWindow.cpp` (vs. `UserGestureToken` forwarding: `1_s` general, `10_s` fetch) | [LocalDOMWindow.cpp](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/LocalDOMWindow.cpp#L207), [UserGestureIndicator.h](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/UserGestureIndicator.h#L85) |
| 2.3 | WebKit | `WebCore::tapHighlightColor` body | **CLOSED** | `RenderTheme::tapHighlightColor()` calls `singleton().platformTapHighlightColor()` returning `Color::black.colorWithAlphaByte(102)` (`rgba(0, 0, 0, 0.4)`); not overridden on iOS/Cocoa | [RenderTheme.cpp](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/RenderTheme.cpp#L2089-L2096) |
| 3.1 | Gecko | `html.css` & `forms.css` (+ companion UA CSS) | **CLOSED** | `touch-action`: 0; `overscroll-behavior`: 0; `user-select`: 4 in `html.css`, 14 in `forms.css`, 4 in `ua.css`, 1 in `scrollbars.css` | [html.css](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/html.css), [forms.css](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css) |
| 3.2 | Gecko | `geckoview-prefs.js` `ui.touch.radius.*` overrides | **CLOSED** | **0** hits in `geckoview-prefs.js`; Android values are `#ifdef ANDROID` in `StaticPrefList.yaml` (`top:2, right:3, bottom:2, left:3` mm vs. `12/8/4/8` mm non-Android) | [StaticPrefList.yaml](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L20871-L20917) |
| 3.3 | Gecko | `Navigator::MaxTouchPoints()` privacy/RFP | **CLOSED** | Dual RFP: `RFPTarget::MaxTouchPoints` (`10` Win / `0` macOS / `5` Android / `5` Linux) + `RFPTarget::MaxTouchPointsCollapse` (Bug 1977836, collapses `> 1` to `5`) | [Navigator.cpp](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/base/Navigator.cpp#L889-L919), [nsRFPService.cpp](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/toolkit/components/resistfingerprinting/nsRFPService.cpp#L3330-L3338) |
| 3.4 | Gecko | `AccessibleCaretManager::IsSelectable()` call sites | **CLOSED** | 4 call sites: L695 (`SelectWordOrShortcut`), L1186 (`MOZ_ASSERT`), L1252 (`MOZ_ASSERT`), L1395 (`DragCaretInternal`) | [AccessibleCaretManager.cpp](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/AccessibleCaretManager.cpp#L695-L704) |
| 3.5 | Gecko | Cross-process Fission `<iframe>` `touch-action` | **CLOSED** | `HitTestInfoManager` calls `Reset()` on `TYPE_REMOTE`; `nsDisplayRemote` only emits `ForceEmptyHitRegion` & `ForceDispatchToContent` (`EventRegionsOverride` has only 2 bits — no `touch-action` bits); `TouchActionHelper` stops at process `PresShell` root | [HitTestInfoManager.cpp](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/wr/HitTestInfoManager.cpp#L74-L79), [nsSubDocumentFrame.cpp](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsSubDocumentFrame.cpp#L1238-L1254) |
| 4.1 | AOSP base | `View.java` `checkForLongClick` + `DEEP_PRESS`/`AMBIGUOUS` + `pointInView` | **CLOSED** | `AMBIGUOUS_GESTURE` scales timeout & `touchSlop` by `mAmbiguousGestureMultiplier`; `DEEP_PRESS` fires `checkForLongClick(0, ...)` immediately; `pointInView` is half-open AABB `[-slop, size + slop)` | [View.java](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/java/android/view/View.java#L18212-L18257) |
| 4.2 | AOSP base | `config.xml` 7 gesture constants (+ gestural overlay) | **CLOSED** | `2.0`, `8dp`, `2dp`, `16dp`, `27mm`, `48dp`, `0dp` (base) / **`30dp`** (`NavigationBarModeGesturalOverlay`, scales `0.60`/`1.00`/`1.33`) | [config.xml](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/res/res/values/config.xml#L2985-L3000) |
| 4.3 | AOSP Settings | `long_press_timeout_selector_values` | **CLOSED** | `400`, `1000`, `1500` ms (`Short`, `Medium`, `Long`) | [arrays.xml](https://github.com/aosp-mirror/platform_packages_apps_Settings/blob/7c598253ff60f06f8e6fe046f18fd88e9daa72d3/res/values/arrays.xml#L680-L684) |
| 4.4 | AOSP native* | `TouchInputMapper` size & tilt + `TouchButtonAccumulator` `BTN_STYLUS*` | **CLOSED*** | Verified via unmodified Google AOSP commits on `GrapheneOS/platform_frameworks_native` (`aosp-mirror` lacks this repo). Tilt refactored into `computeTiltAndOrientationAndScale` (`6ff3d385a435`, 2026-08-04). `BTN_STYLUS`, `BTN_STYLUS2`, `BTN_0` only (no `BTN_STYLUS3`) | [TouchInputMapper.cpp](https://github.com/GrapheneOS/platform_frameworks_native/blob/6c03d26b7ebba4c041aff4b4bfd48262b38043ad/services/inputflinger/reader/mapper/TouchInputMapper.cpp#L2015-L2229), [TouchButtonAccumulator.cpp](https://github.com/GrapheneOS/platform_frameworks_native/blob/6c03d26b7ebba4c041aff4b4bfd48262b38043ad/services/inputflinger/reader/mapper/accumulator/TouchButtonAccumulator.cpp#L33-L142) |
| 4.5 | AOSP native* | `IInputConstants.aidl` `VELOCITY_TRACKER_STRATEGY_*` | **CLOSED*** | `-1` (`DEFAULT`), `0` (`IMPULSE`), `1` (`LSQ1`), `2` (`LSQ2`), `3` (`LSQ3`), `4` (`WLSQ2_DELTA`), `5` (`WLSQ2_CENTRAL`), `6` (`WLSQ2_RECENT`), `7` (`INT1`), `8` (`INT2`), `9` (`LEGACY`) | [IInputConstants.aidl](https://github.com/GrapheneOS/platform_frameworks_native/blob/6c03d26b7ebba4c041aff4b4bfd48262b38043ad/libs/input/android/os/IInputConstants.aidl#L105-L183) |
| 5.1 | AndroidX | `ViewConfiguration.kt` & `AndroidViewConfiguration.android.kt` | **CLOSED** | `doubleTapMinTimeMillis = 40`; `handwritingSlop` default `2f` (px), API 34+ `scaledHandwritingSlop`; `handwritingGestureLineMargin` default `16f` (px), API 34+ `scaledHandwritingGestureLineMargin` | [AndroidViewConfiguration.android.kt](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/compose/ui/ui/src/androidMain/kotlin/androidx/compose/ui/platform/AndroidViewConfiguration.android.kt#L28-L73) |
| 5.2 | AndroidX | `DragGestureDetector.kt` `pointerSlop` multipliers | **CLOSED** | Only `PointerType.Mouse` scales (`0.125.dp / 18.dp = 1/144`); `Touch`, `Stylus`, `Eraser`, `Unknown` all return `touchSlop` (`1.0x`) | [DragGestureDetector.kt](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/compose/foundation/foundation/src/commonMain/kotlin/androidx/compose/foundation/gestures/DragGestureDetector.kt#L1150-L1166) |
| 5.3 | AndroidX | `TapGestureDetector.kt` `awaitSecondDown`, deep-press, double-tap distance | **CLOSED** | `awaitSecondDown` checks uptime `[doubleTapMinTimeMillis, doubleTapTimeoutMillis]` with **no** double-tap spatial distance check; `isDeepPress` checks `CLASSIFICATION_DEEP_PRESS` inside `waitForLongPress` | [TapGestureDetector.kt](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/compose/foundation/foundation/src/commonMain/kotlin/androidx/compose/foundation/gestures/TapGestureDetector.kt#L246-L257) |
| 5.4 | AndroidX | `TransformGestureDetector.kt` 5 `calculate*` helpers | **CLOSED** | All 5 verbatim; `angleDeg()` uses `-atan2(x, y) * 180f / PI`; `calculateRotation()` weights by midpoint distance `(currentOffset + previousOffset).getDistance() / 2f` | [TransformGestureDetector.kt](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/compose/foundation/foundation/src/commonMain/kotlin/androidx/compose/foundation/gestures/TransformGestureDetector.kt#L115-L268) |
| 5.5 | AndroidX | `RecyclerView.onPointerUp` & `ItemTouchHelper` `dimens.xml` | **CLOSED** | `newIndex = actionIndex == 0 ? 1 : 0`; `item_touch_helper_swipe_escape_max_velocity = 800dp` (`swipe_escape_velocity = 120dp`, `max_drag_scroll_per_frame = 20dp`) | [RecyclerView.java](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/recyclerview/recyclerview/src/main/java/androidx/recyclerview/widget/RecyclerView.java#L4398-L4407), [dimens.xml](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/recyclerview/recyclerview/src/main/res/values/dimens.xml#L21-L23) |

---

## 1. Chromium / Blink (`3146de2ee9d3b09a22c779734fb1abade20f14aa`, `2026-12-06T07:57:46Z`)

### 1.1 Kalman Predictor & Filter

- **State dimension**: **3** per axis (`position`, `velocity`, `acceleration`), represented via fixed 3D geometry types `gfx::Vector3dF` (`X`, `H`) and `gfx::Matrix3F` (`P`, `F`, `Q`). There is **no** `kStateSize` constant (neither 3 nor 4) in `kalman_filter.{h,cc}` or `kalman_predictor.{h,cc}`.
- **Three independent 1D filters**: `KalmanPredictor` instantiates `x_predictor_`, `y_predictor_`, and `time_filter_` (`kalman_predictor.h:59-63`). `time_filter_` smooths raw inter-event `dt` (passing `dt = 0` to `time_filter_.Update(dt.InMillisecondsF(), 0)` at `kalman_predictor.cc:53`).
- **Covariance update**: Uses the numerically stable **Joseph form**: `P = (I - KH) P (I - KH)^T + K R K^T` (`kalman_filter.cc:83-89`).
- **Base anchor**: `GeneratePrediction()` starts from the **raw** last input point `last_points_.back().pos` — **not** `PredictPosition()` — and adds `kVelocityInfluence * pred_dt * v + kAccelerationInfluence * pred_dt^2 * a` without clamping `pred_dt` internally (`kalman_predictor.cc:78-91`).

**Constants summary**:

| Symbol | Value | File & Line |
| --- | --- | --- |
| State vector (`state_estimation_`) | 3 (`gfx::Vector3dF`: `x()=pos`, `y()=vel`, `z()=acc`) | [kalman_filter.h#L48](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_filter.h#L48) |
| `kStableIterNum` | `4` (`uint32_t`) | [kalman_filter.cc#L10](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_filter.cc#L10) |
| `kSigmaProcess` | `0.01` (`double`) | [kalman_filter.cc#L12](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_filter.cc#L12) |
| `kSigmaMeasurement` (`R`) | `1.0` (`double`) | [kalman_filter.cc#L13](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_filter.cc#L13) |
| `measurement_vector_` (`H`) | `(1.0, 0.0, 0.0)` | [kalman_filter.cc#L43](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_filter.cc#L43) |
| `kAccelerationInfluence` | `0.5f` (`float`) | [kalman_predictor.cc#L17](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_predictor.cc#L17) |
| `kVelocityInfluence` | `1.0f` (`float`) | [kalman_predictor.cc#L19](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_predictor.cc#L19) |
| `KalmanPredictor::kMaxTimeInQueue` | `base::Milliseconds(40)` | [kalman_predictor.h#L69](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_predictor.h#L69) |
| `InputPredictor::kMaxTimeDelta` | `base::Milliseconds(20)` | [input_predictor.h#L72](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/input_predictor.h#L72) |
| `InputPredictor::kTimeInterval` | `base::Milliseconds(8)` | [input_predictor.h#L75](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/input_predictor.h#L75) |
| `InputPredictor::kMinTimeInterval` | `base::Milliseconds(2.5)` | [input_predictor.h#L77](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/input_predictor.h#L77) |
| `InputPredictor::kMaxPredictionTime` | `base::Milliseconds(25)` | [input_predictor.h#L80](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/input_predictor.h#L80) |

**Verbatim** ([`ui/base/prediction/kalman_filter.cc#L9-L33`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_filter.cc#L9-L33)):

```cpp
namespace {
constexpr uint32_t kStableIterNum = 4;

constexpr double kSigmaProcess = 0.01;
constexpr double kSigmaMeasurement = 1.0;

gfx::Matrix3F GetStateTransition(double kDt) {
  gfx::Matrix3F state_transition = gfx::Matrix3F::Zeros();
  // State translation matrix is basic physics.
  // new_pos = pre_pos + v * dt + 1/2 * a * dt^2.
  // new_v = v + a * dt.
  // new_a = a .
  state_transition.set(1.0, kDt, 0.5 * kDt * kDt, 0.0, 1.0, kDt, 0.0, 0.0, 1.0);
  return state_transition;
}

gfx::Matrix3F GetProcessNoise(double kDt) {
  gfx::Vector3dF process_noise(0.5 * kDt * kDt, kDt, 1.0);
  // We model the system noise as noisy force on the pointer.
  // The following matrix describes the impact of that noise on each state.
  gfx::Matrix3F process_noise_covariance = gfx::Matrix3F::FromOuterProduct(
      process_noise, gfx::ScaleVector3d(process_noise, kSigmaProcess));
  return process_noise_covariance;
}

}  // namespace
```

**Verbatim** ([`ui/base/prediction/kalman_predictor.cc#L14-L21`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_predictor.cc#L14-L21), [`#L71-L92`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/ui/base/prediction/kalman_predictor.cc#L71-L92)):

```cpp
namespace {

// Influence of acceleration during each prediction sample
constexpr float kAccelerationInfluence = 0.5f;
// Influence of velocity during each prediction sample
constexpr float kVelocityInfluence = 1.0f;

}  // namespace
```

```cpp
std::unique_ptr<InputPredictor::InputData> KalmanPredictor::GeneratePrediction(
    base::TimeTicks predict_time,
    base::TimeDelta frame_interval) {
  if (!HasPrediction())
    return nullptr;

  CHECK(last_points_.size(), base::NotFatalUntil::M163);
  float pred_dt =
      (predict_time - last_points_.back().time_stamp).InMillisecondsF();

  gfx::PointF position(last_points_.back().pos.x(),
                       last_points_.back().pos.y());
  gfx::Vector2dF velocity = PredictVelocity();
  gfx::Vector2dF acceleration = PredictAcceleration();

  position += ScaleVector2d(velocity, kVelocityInfluence * pred_dt);

  position +=
      ScaleVector2d(acceleration, kAccelerationInfluence * pred_dt * pred_dt);

  return std::make_unique<InputData>(position, predict_time);
}
```

---

### 1.2 Blink UA Stylesheet Rules (`html.css` & Companion Resources)

Inspected all CSS files in [`third_party/blink/renderer/core/html/resources/`](https://github.com/chromium/chromium/tree/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources): `html.css` (2,867 lines), `android.css` (3,048 B), `linux.css` (3,038 B), `quirks.css` (2,588 B), `input_multiple_fields.css` (2,806 B), `capability_element.css` (3,926 B).

- `touch-action`: **0 rules** in `html.css` or any companion stylesheet. Instead, Blink assigns `touch-action` to `<input type="range">` slider containers in C++ inside [`StyleAdjuster::AdjustSliderContainerStyle`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/resolver/style_adjuster.cc#L540-L553) (`TouchAction::kPanX` for vertical writing modes or legacy `AppearanceValue::kSliderVertical`; `TouchAction::kPanY` otherwise).
- `-webkit-user-drag`: **0 rules** in `html.css` or any companion stylesheet.
- `overscroll-behavior`: **0 rules** in `html.css` or any companion stylesheet. (`html.css:2747-2766` contains experimental `[overscrollcontainer]` `-internal-overscroll-container: auto;` and `[overscrollarea]` `::backdrop` rules for `OverscrollAreas`, not `overscroll-behavior`.)
- `-webkit-tap-highlight-color`: **0 rules** in `html.css` or any companion stylesheet.
- `user-select`: **13 rules** in `html.css`, **1 rule** in `capability_element.css` (0 in `android.css`, `linux.css`, `quirks.css`, `input_multiple_fields.css`):

| # | File & Line | Enclosing Guard | Selector | Declaration |
| --- | --- | --- | --- | --- |
| 1 | [html.css#L541](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css#L531-L542) | none | `input[type="search" i]::-webkit-search-cancel-button` | `user-select: none !important;` |
| 2 | [html.css#L654](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css#L642-L656) | none | `input:-internal-autofill-previewed::-webkit-datetime-edit` (+ `ampm`/`day`/`hour`/`millisecond`/`minute`/`month`/`second`/`week`/`year`-field, `text`, `fields-wrapper`) | `user-select: none !important;` |
| 3 | [html.css#L660](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css#L659-L662) | none | `input:-internal-autofill-previewed::-webkit-date-and-time-value` | `user-select: none !important;` |
| 4 | [html.css#L943](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css#L940-L945) | none | `input[type="button" i], input[type="submit" i], input[type="reset" i]` | `user-select: none;` |
| 5 | [html.css#L997](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css#L966-L998) | `@supports blink-feature(AppearanceBase)` | `input[type="button" i], input[type="submit" i], input[type="reset" i], input[type="file" i]::-webkit-file-upload-button, button` | `user-select: -internal-auto-base(revert-rule, none);` |
| 6 | [html.css#L1197](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css#L1171-L1198) | `@supports blink-feature(AppearanceBase)` | `input[type="color" i]` | `user-select: -internal-auto-base(unset, none);` |
| 7 | [html.css#L1794](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css#L1793-L1795) | none | `button[interestfor]` | `user-select: none;` |
| 8 | [html.css#L1807](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css#L1797-L1809) | none | `[interestfor]::interest-button` | `user-select: none;` |
| 9 | [html.css#L2050](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css#L2041-L2052) | none | `dialog:-internal-dialog-in-top-layer` | `user-select: text;` |
| 10 | [html.css#L2279](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css#L2239-L2280) | none | `select:not(:-internal-list-box)` | `user-select: -internal-auto-base(auto, none);` |
| 11 | [html.css#L2303](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css#L2281-L2304) | none | `select` | `user-select: -internal-auto-base(auto, none);` |
| 12 | [html.css#L2491](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css#L2489-L2493) | none | `select::-internal-select-autofill-preview, select::-internal-select-autofill-preview-text` | `user-select: none !important;` |
| 13 | [html.css#L2712](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/html.css#L2602-L2714) | `@supports blink-feature(MenuElements)` | `menubar, menulist { menuitem, menuitemcheckbox, menuitemradio { ... } }` | `user-select: none;` |
| 14 | [capability_element.css#L51](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/resources/capability_element.css#L33-L52) | companion sheet | `{permission,geolocation,install,usermedia,camera,microphone}::-internal-permission-text` | `user-select:none;` |

---

### 1.3 Transient User Activation (`kActivationLifespan`)

**Verbatim** ([`third_party/blink/public/common/frame/user_activation_state.h#L15-L24`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/public/common/frame/user_activation_state.h#L15-L24)):

```cpp
#if defined(MEMORY_SANITIZER)
// MSan runs can be very slow, so don't time out user gestures quickly.  See
// https://crbug.com/1433572 for one example.
inline constexpr base::TimeDelta kActivationLifespan = base::Seconds(60);
#else
// The expiry time should be long enough to allow network round trips even in a
// very slow connection (to support xhr-like calls with user activation), yet
// not too long to make an "unattended" page feel activated.
inline constexpr base::TimeDelta kActivationLifespan = base::Seconds(5);
#endif
```

---

### 1.4 `Node::WillRespondToMouseClickEvents()` vs. `cursor: pointer` Tap Highlight

`Node::WillRespondToMouseClickEvents()` does **not** check `cursor: pointer`. In Blink, clickability/touch-adjustment and tap-highlight candidate detection are **decoupled** into two distinct methods on `Node`:

1. **Clickability** ([`third_party/blink/renderer/core/dom/node.cc#L3809-L3816`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/dom/node.cc#L3809-L3816)):
```cpp
bool Node::WillRespondToMouseClickEvents() {
  if (IsDisabledFormControl(this)) {
    return false;
  }
  GetDocument().UpdateStyleAndLayoutTree();
  return IsEditable(*this) ||
         HasAnyEventListeners(event_util::MouseButtonEventTypes());
}
```
(`HTMLAnchorElementBase::WillRespondToMouseClickEvents()` at [`html_anchor_element.cc#L570-L571`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/html/html_anchor_element.cc#L570-L571) adds `IsLink() || ...`.) Touch adjustment in [`NodeRespondsToTapGesture()`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/page/touch_adjustment.cc#L100-L124) queries `WillRespondToMouseClickEvents()`, `WillRespondToMouseMoveEvents()`, `IsMouseFocusable()` (excluding `HTMLIFrameElement`), and `:active`/`:hover` sensitivity — **never** `cursor: pointer`.

2. **Tap highlight (`cursor: pointer`)** ([`third_party/blink/renderer/core/dom/node.cc#L1819-L1833`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/dom/node.cc#L1819-L1833)):
```cpp
LinkHighlightCandidate Node::IsLinkHighlightCandidate() const {
  if (const LayoutObject* layout_object = GetLayoutObject()) {
    const ECursor cursor = layout_object->Style().Cursor();
    if (cursor == ECursor::kPointer) {
      return LinkHighlightCandidate::kYes;
    }
    if (cursor != ECursor::kAuto) {
      return LinkHighlightCandidate::kNo;
    }
    if (EventHandler::UsesHandCursor(this)) {
      return LinkHighlightCandidate::kYes;
    }
  }
  return LinkHighlightCandidate::kMayBe;
}
```
Called by [`FindLinkHighlightAncestor()`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/exported/web_view_impl.cc#L876-L889) and [`WebViewImpl::BestTapNode()`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/exported/web_view_impl.cc#L893-L960), where any explicit non-`auto`, non-`pointer` cursor (e.g., `cursor: default`) returns `kNo` and stops ancestor walking, suppressing tap highlight even inside a `cursor: pointer` ancestor. `BestTapNode()` also rejects editable nodes (`L930`) and bare text nodes (`L955`, e.g., `<div style="display: contents; cursor: pointer">Text</div>`), and jumps to the **largest enclosing ancestor** with a hand cursor (`L944-L948`). `EventHandler::UsesHandCursor()` ([`event_handler.cc#L495-L499`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/input/event_handler.cc#L495-L499)) returns `((node->IsLink() || IsSubmitImage(node)) && !IsEditable(*node))`.

---

### 1.5 `overscroll-behavior: chain` and `scroll-axis-lock` Status

1. **`overscroll-behavior: chain`** — **Shipped unconditionally since M150; runtime flag removed**:
   - Introduced in [`89b1c909268cb81a98c534f65c5f902c1b7ab0ea`](https://github.com/chromium/chromium/commit/89b1c909268cb81a98c534f65c5f902c1b7ab0ea) (`2026-04-08`, CL `7727248`, `crbug.com/499018879`, `{#1611549}`) behind `CSSOverscrollBehaviorChain` (initially unflagged / no `status:`).
   - Flag deleted in [`027d6fd6d245782c7eb300ac66c670202f1e7abd`](https://github.com/chromium/chromium/commit/027d6fd6d245782c7eb300ac66c670202f1e7abd) (`2026-10-09`, CL `8551493`, `{#1715874}`, `"scroll: Clean up stable scrolling flags"` — commit message states: **`CSSOverscrollBehaviorChain (since M150)`**).
   - At `3146de2e`, `CSSOverscrollBehaviorChain` is **absent** from `runtime_enabled_features.json5`. Both longhands `overscroll-behavior-x` ([`css_properties.json5#L5143-L5157`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/css_properties.json5#L5143-L5157)) and `overscroll-behavior-y` ([`#L5159-L5173`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/css_properties.json5#L5159-L5173)) unconditionally declare:
     `keywords: ["auto", "chain", "contain", "none"]`
   - Semantics in [`cc/input/overscroll_behavior.h#L13-L43`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/cc/input/overscroll_behavior.h#L13-L43): `Type::kChain` disables local overscroll affordance (`HasXLocalBorderEffects()` is `false`) while preserving scroll chaining (`PropagatesXScroll()` is `true`).
   - *Metadata discrepancy*: shorthand `overscroll-behavior` ([`css_properties.json5#L10162-L10167`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/css_properties.json5#L10162-L10167)) still lists `keywords: ["auto", "none", "contain"]` (missing `"chain"`), even though [`OverscrollBehavior::ParseShorthand`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/properties/shorthands/shorthands_custom.cc#L4656-L4664) calls `ConsumeShorthandVia2Longhands`, which parses `chain` via the longhands.

2. **`scroll-axis-lock`** — **`status: "stable"`**:
   - [`runtime_enabled_features.json5#L6337-L6341`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/platform/runtime_enabled_features.json5#L6337-L6341):
     ```json5
     {
       // https://crbug.com/479472367
       name: "ScrollAxisLock",
       status: "stable",
     },
     ```
   - [`css_properties.json5#L5631-L5641`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/css_properties.json5#L5631-L5641): `keywords: ["auto", "none"]`, `default_value: "auto"`, `runtime_flag: "ScrollAxisLock"`. Parsing landed in [`91a0fbc3c6961eb63037425c7e176899771a1924`](https://github.com/chromium/chromium/commit/91a0fbc3c6961eb63037425c7e176899771a1924) (`2026-05-20`, CL `7841432`, `{#1633619}`).

3. **Related overscroll flags in `runtime_enabled_features.json5`**:
   - `OverscrollAreas` (L5379): `status: "experimental"` (origin trial).
   - `ElasticOverscrollBackgroundPaintLocationFix` (L3019), `ElasticOverscrollUseEventDeltaForAxisSelection` (L3025), `PropagateOverscrollBehaviorFromRoot` (L5771), `RespectOverscrollBehaviorForScrollBubbling` (L6031): all `status: "stable"`.

---

### 1.6 Rotated `touch-action`: Physical Viewport Deltas vs. CSS-Transformed Local Deltas

**Confirmed: Blink compares raw physical screen/viewport deltas — NOT CSS-transformed local deltas.**

1. **Hit-testing geometry IS inverse-transformed**: [`cc/input/input_handler.cc#L1028-L1045`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/cc/input/input_handler.cc#L1028-L1045) maps `device_viewport_touch_rect` through `layer_screen_space_transform.GetCheckedInverse()` to look up which rotated layer rectangle was touched in `touch_action_region().GetAllowedTouchAction(...)`.
2. **Style bitmask is NOT rotated**: [`StyleAdjuster::AdjustEffectiveTouchAction()`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/resolver/style_adjuster.cc#L928-L1045) computes `(element_touch_action & inherited_action) | enforced_by_policy` using raw bitflags (`kPanX`, `kPanY`, `kPanLeft`, `kPanRight`, `kPanUp`, `kPanDown`) with zero reference to CSS `transform`.
3. **Gesture suppression compares unrotated `delta_x_hint` / `delta_y_hint`** ([`components/input/touch_action_filter.cc#L381-L444`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/components/input/touch_action_filter.cc#L381-L444)):

```cpp
  if (gesture_event.data.scroll_begin.pointer_count >= 2) {
    // Any GestureScrollBegin with more than one fingers is like a pinch-zoom
    // for touch-actions, see crbug.com/632525. Therefore, we switch to
    // blocked-manipulation mode iff pinch-zoom is disallowed.
    return (touch_action & cc::TouchAction::kPinchZoom) ==
           cc::TouchAction::kNone;
  }

  const float& deltaXHint = gesture_event.data.scroll_begin.delta_x_hint;
  const float& deltaYHint = gesture_event.data.scroll_begin.delta_y_hint;
  ...
  cc::TouchAction minimal_conforming_touch_action = cc::TouchAction::kNone;
  if (absDeltaXHint > absDeltaYHint) {
    ...
    if (deltaXHint > 0)
      minimal_conforming_touch_action |= cc::TouchAction::kPanLeft;
    else if (deltaXHint < 0)
      minimal_conforming_touch_action |= cc::TouchAction::kPanRight;
  } else {
    if (deltaYHint > 0)
      minimal_conforming_touch_action |= cc::TouchAction::kPanUp;
    else if (deltaYHint < 0)
      minimal_conforming_touch_action |= cc::TouchAction::kPanDown;
  }
  DCHECK(minimal_conforming_touch_action != cc::TouchAction::kNone);

  return (touch_action & minimal_conforming_touch_action) ==
         cc::TouchAction::kNone;
```

*(Note the sign convention: positive `deltaXHint` = finger moving right = viewport scrolling left -> `kPanLeft`; positive `deltaYHint` = finger moving down = viewport scrolling up -> `kPanUp`; exact 45-degree diagonal `absDeltaXHint == absDeltaYHint` falls into the `else` vertical branch.)*

---

### 1.7 `PointerEventFactory`: Forensic Lineage of `float device_scale_factor = 1`

**Current verbatim code** ([`third_party/blink/renderer/core/events/pointer_event_factory.cc#L88-L105`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/events/pointer_event_factory.cc#L88-L105)):

```cpp
  if (!web_pointer_event.is_raw_movement_event &&
      (web_pointer_event.GetType() == WebInputEvent::Type::kPointerMove ||
       web_pointer_event.GetType() == WebInputEvent::Type::kPointerRawUpdate)) {
    float device_scale_factor = 1;

    // movementX/Y is type int for pointerevent, so we still need to truncated
    // the coordinates before calculate movement.
    pointer_event_init->setMovementX(
        base::saturated_cast<int>(web_pointer_event.PositionInScreen().x() *
                                  device_scale_factor) -
        base::saturated_cast<int>(last_global_position.x() *
                                  device_scale_factor));
    pointer_event_init->setMovementY(
        base::saturated_cast<int>(web_pointer_event.PositionInScreen().y() *
                                  device_scale_factor) -
        base::saturated_cast<int>(last_global_position.y() *
                                  device_scale_factor));
  }
```

**Complete 5-commit history explaining why the dead `= 1` variable exists**:

| Date | Commit SHA | CL / Position | Bug(s) | Change |
| --- | --- | --- | --- | --- |
| `2019-07-02` | [`2ebcc1f602fc`](https://github.com/chromium/chromium/commit/2ebcc1f602fc831f893893e78ce5e9e9952f570c) | CL `1618306` / `{#674237}` | `802067`, `907309` | Introduced `float device_scale_factor = 1;` followed by `if (frame->GetPage()->DeviceScaleFactorDeprecated() == 1)` assigning `GetScreenInfo().device_scale_factor` |
| `2019-07-15` | [`f451f680bcaa`](https://github.com/chromium/chromium/commit/f451f680bcaabe95474cb51f0dfd7a7f77e02d6b) | CL `1697431` / `{#677543}` | `802067` | Changed delta calculation to truncate each scaled endpoint to `int` *before* subtracting so fractional steps accumulate across moves instead of dropping to 0 |
| `2022-02-18` | [`66ad18c093eb`](https://github.com/chromium/chromium/commit/66ad18c093ebc6dc50512d501580096d6e9ad17b) | CL `3472966` / `{#972962}` | `1297149`, `907309` | `"ZoomForDSF: Don't adjustment movementX/Y by the device scale factor."` — gated the DSF lookup behind `!Platform::Current()->IsUseZoomForDSFEnabled()` |
| `2022-03-23` | [`317f184eedff`](https://github.com/chromium/chromium/commit/317f184eedffcd56ded5dc3f804890766e112b1c) | CL `3491625` / `{#984462}` | `1296791` | `"Remove the zoom-for-dsf flag and all code"` (shipped everywhere as of **M98**) — deleted the `if (!IsUseZoomForDSFEnabled())` block, leaving `float device_scale_factor = 1;` as a literal dead constant |
| `2024-04-19` | [`9425f10ddf1a`](https://github.com/chromium/chromium/commit/9425f10ddf1a809b56addba2b8b60820c8e9d62e) | CL `5467429` / `{#1290063}` | `41364801` | `"[code health] Remove ConsolidatedMovementXY"` — removed the runtime feature guard |

---

## 2. WebKit (`61a42e4075d6e98346cd096c82cdba41861a1d32`, `2026-12-06T07:47:45Z`)

### 2.1 WebCore UA Stylesheet Rules (Including iOS)

Verified via [`Source/WebCore/style/UserAgentStyle.cpp#L154-L250`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/style/UserAgentStyle.cpp#L154-L250) and the directory listing of `Source/WebCore/css/`: there is **no separate iOS `.css` file** (`themeIOS.css` does not exist). Instead:
1. iOS-specific rules live directly inside [`Source/WebCore/css/html.css`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css) (1,639 lines) behind `#if defined(WTF_PLATFORM_IOS_FAMILY) && WTF_PLATFORM_IOS_FAMILY`.
2. [`RenderThemeIOS::extraDefaultStyleSheet()`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/ios/RenderThemeIOS.mm#L1446-L1449) appends only:
   ```cpp
   String RenderThemeIOS::extraDefaultStyleSheet()
   {
       return "* { -webkit-text-size-adjust: auto; -webkit-hyphens: auto !important; }"_s;
   }
   ```

Scanned `html.css`, `htmlSwitchControl.css`, `fullscreen.css`, `quirks.css`, `popover.css`, `selectMultipleAndListBox.css`, `horizontalFormControls.css`, and `svg.css` (all 7 companion sheets had **0 hits**). In `html.css`:
- `touch-action`: **0 rules**
- `-webkit-touch-callout`: **0 rules**
- `user-select` (unprefixed): **0 rules**
- `-webkit-user-drag`: **0 rules**
- `-webkit-user-select`: **11 rules**
- `overscroll-behavior`: **1 rule**
- `-webkit-tap-highlight-color`: **3 rules** (all iOS-only)

| # | Line | Platform Guard | Selector | Declaration |
| --- | --- | --- | --- | --- |
| 1 | [L157](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L154-L158) | `WTF_PLATFORM_IOS_FAMILY` | `video` | `-webkit-tap-highlight-color: transparent;` |
| 2 | [L425](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L411-L426) | none | `input` | `-webkit-user-select: text;` |
| 3 | [L594](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L584-L595) | none | `input::-webkit-inner-spin-button` | `-webkit-user-select: none;` |
| 4 | [L601](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L597-L602) | none | `input::-webkit-strong-password-auto-fill-button` | `-webkit-user-select: none !important;` |
| 5 | [L625](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L609-L626) | none | `input::-webkit-credentials-auto-fill-button` | `-webkit-user-select: none;` |
| 6 | [L652](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L644-L653) | none | `input::-webkit-contacts-auto-fill-button` | `-webkit-user-select: none;` |
| 7 | [L671](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L663-L672) | none | `input::-webkit-credit-card-auto-fill-button` | `-webkit-user-select: none;` |
| 8 | [L688](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L682-L689) | none | `input::-internal-loading-auto-fill-button` | `-webkit-user-select: none;` |
| 9 | [L696](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L691-L697) | none | `input::-webkit-caps-lock-indicator` | `-webkit-user-select: none;` |
| 10 | [L706](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L699-L707) | none | `input::-webkit-list-button` | `-webkit-user-select: none;` |
| 11 | [L723](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L716-L724) | **`!WTF_PLATFORM_IOS_FAMILY`** | `textarea` | `-webkit-user-select: text;` |
| 12 | [L779](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L778-L780) | none | `input:-webkit-autofill-strong-password` | `-webkit-user-select: none !important;` |
| 13 | [L1163](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L1148-L1164) | none | `:-internal-select-popover` | `overscroll-behavior: contain;` |
| 14 | [L1578](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L1577-L1579) | `WTF_PLATFORM_IOS_FAMILY` | `embed, object, img` | `-webkit-tap-highlight-color: rgba(0, 0, 0, 0);` |
| 15 | [L1581](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/css/html.css#L1580-L1582) | `WTF_PLATFORM_IOS_FAMILY` | `:any-link img` | `-webkit-tap-highlight-color: inherit;` |

---

### 2.2 Transient User Activation Timeout

`UserActivation` lives in **`Source/WebCore/html/`** (not `dom/`): [`UserActivation::isActive()`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/html/UserActivation.cpp#L64-L68) calls `window->hasTransientActivation()`. The duration constant is **`5_s`** in [`Source/WebCore/page/LocalDOMWindow.cpp#L207`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/LocalDOMWindow.cpp#L207):

```cpp
static constexpr Seconds defaultTransientActivationDuration { 5_s };
```

[`LocalDOMWindow.cpp#L227-L232`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/LocalDOMWindow.cpp#L227-L232) & [`#L1603-L1608`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/page/LocalDOMWindow.cpp#L1603-L1608):

```cpp
Seconds LocalDOMWindow::transientActivationDuration()
{
    if (auto override = transientActivationDurationOverrideForTesting())
        return *override;
    return defaultTransientActivationDuration;
}

bool LocalDOMWindow::hasTransientActivation() const
{
    auto now = MonotonicTime::now();
    auto lastActivationTimestamp = this->lastActivationTimestamp();
    return now >= lastActivationTimestamp && now < (lastActivationTimestamp + transientActivationDuration());
}
```

**Distinct legacy `UserGestureToken` forwarding intervals** (frequently conflated with transient activation):
- [`Source/WebCore/dom/UserGestureIndicator.h#L85`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/UserGestureIndicator.h#L85): `static constexpr Seconds maximumIntervalForUserGestureForwarding { 1_s }; // One second matches Gecko.`
- [`Source/WebCore/dom/UserGestureIndicator.cpp#L163`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/dom/UserGestureIndicator.cpp#L163): `static constexpr Seconds defaultMaxIntervalForUserGestureForwardingForFetch { 10_s };`

---

### 2.3 `WebCore::RenderTheme::tapHighlightColor()`

**Verbatim** ([`Source/WebCore/rendering/RenderTheme.cpp#L2089-L2096`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/RenderTheme.cpp#L2089-L2096) & [`#L2240-L2247`](https://github.com/WebKit/WebKit/blob/61a42e4075d6e98346cd096c82cdba41861a1d32/Source/WebCore/rendering/RenderTheme.cpp#L2240-L2247)):

```cpp
#if ENABLE(CSS_TAP_HIGHLIGHT_COLOR)

Color RenderTheme::tapHighlightColor()
{
    return singleton().platformTapHighlightColor();
}

#endif
```

```cpp
#if ENABLE(CSS_TAP_HIGHLIGHT_COLOR)

Color RenderTheme::platformTapHighlightColor() const
{
    // This color is expected to be drawn on a semi-transparent overlay,
    // making it more transparent than its alpha value indicates.
    return Color::black.colorWithAlphaByte(102);
}
```

`102 / 255 = 0.4` exactly (`rgba(0, 0, 0, 0.4)` / `#00000066`). Verified **not** overridden in `RenderThemeIOS.{h,mm}` or `RenderThemeCocoa.mm` (0 hits).

---

## 3. Gecko / Firefox (`3b9fb2f9da7aca14f092375a815b3194d58f7607`, `2026-12-05T20:54:41Z`)

### 3.1 Gecko UA Stylesheet Rules (`html.css`, `forms.css` & Companions)

Scanned `layout/style/res/`: `html.css` (1,202 lines), `forms.css` (1,104 lines), `ua.css` (560 lines), `scrollbars.css` (191 lines), `select.css` (18 lines), `accessiblecaret.css` (96 lines), `details.css` (24 lines).
- `touch-action`: **0 rules** across all 7 stylesheets.
- `overscroll-behavior`: **0 rules** across all 7 stylesheets.
- `user-select`: **4 rules** in `html.css`, **14 rules** in `forms.css`, **4 rules** in `ua.css`, **1 rule** in `scrollbars.css` (0 in `select.css`, `accessiblecaret.css`, `details.css`):

| File & Line | Guard | Selector | Declaration |
| --- | --- | --- | --- |
| [html.css#L1073](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/html.css#L1067-L1074) | none | `.mozResizer:-moz-native-anonymous` | `user-select: none;` |
| [html.css#L1092](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/html.css#L1083-L1093) | none | `.mozGrabber:-moz-native-anonymous` | `user-select: none;` |
| [html.css#L1098](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/html.css#L1096-L1099) | none | `.mozResizingShadow:-moz-native-anonymous` | `user-select: none;` |
| [html.css#L1129](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/html.css#L1119-L1130) | none | `.mozTableRemoveColumn:-moz-native-anonymous, .mozTableRemoveRow:-moz-native-anonymous` | `user-select: none;` |
| [forms.css#L160](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L152-L161) | none | `::placeholder, ::-moz-text-control-preview` | `user-select: none;` |
| [forms.css#L219](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L211-L220) | none | `select` | `user-select: none;` |
| [forms.css#L245](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L238-L246) | none | `select::-moz-select-content` | `user-select: none;` |
| [forms.css#L343](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L333-L344) | none | `option` | `user-select: none;` |
| [forms.css#L355](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L354-L356) | none | `option:read-write` | `user-select: text;` |
| [forms.css#L379](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L372-L380) | none | `optgroup` | `user-select: none;` |
| [forms.css#L533](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L531-L534) | none | `::file-selector-button, input:where([type="color"], [type="reset"], [type="button"], [type="submit"])` | `user-select: none;` |
| [forms.css#L624](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L618-L625) | none | `::-moz-file-content` | `user-select: none;` |
| [forms.css#L734](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L725-L735) | none | `input[type="range"]` | `user-select: none !important;` |
| [forms.css#L759](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L749-L760) | none | `input[type="range"]::-moz-range-track, input[type="range"]::slider-track` | `user-select: none !important;` |
| [forms.css#L789](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L776-L790) | none | `input[type="range"]::-moz-range-progress, input[type="range"]::slider-fill` | `user-select: none !important;` |
| [forms.css#L813](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L798-L814) | none | `input[type="range"]::-moz-range-thumb, input[type="range"]::slider-thumb` | `user-select: none !important;` |
| [forms.css#L826](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L821-L827) | none | `input::-moz-search-clear-button, input::-moz-reveal` | `user-select: none;` |
| [forms.css#L997](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/forms.css#L940-L998) | `@appearance-base` | `button, ::file-selector-button, select, input:is([type="color"], [type="button"], [type="reset"], [type="submit"])` | `user-select: none;` |
| [ua.css#L217](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/ua.css#L204-L218) | companion | `*\|*::-moz-block-inside-inline-wrapper` | `user-select: inherit;` |
| [ua.css#L384](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/ua.css#L380-L385) | companion | `:-moz-topmost-modal:not(html\|*[inert])` | `user-select: text;` |
| [ua.css#L410](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/ua.css#L404-L411) | companion | `::backdrop` | `user-select: none;` |
| [ua.css#L454](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/ua.css#L452-L455) | companion | `.moz-custom-content-container:-moz-native-anonymous` | `user-select: none;` |
| [scrollbars.css#L64](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/style/res/scrollbars.css#L9-L65) | companion | `scrollbar` | `user-select: none;` |

---

### 3.2 `geckoview-prefs.js` & `ui.touch.radius.*` Defaults

[`mobile/android/app/geckoview-prefs.js`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/mobile/android/app/geckoview-prefs.js) (the only pref file in `mobile/android/app/`) contains **0** `ui.touch.radius.*` overrides, and `modules/libpref/init/all.js` also has **0** hits. All Android overrides were migrated into [`modules/libpref/init/StaticPrefList.yaml#L20871-L20917`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/modules/libpref/init/StaticPrefList.yaml#L20871-L20917):

| Preference | Type | Android (`#ifdef ANDROID`) | Non-Android (`#else`) | Line |
| --- | --- | --- | --- | --- |
| `ui.touch.radius.enabled` | `bool` | `true` (`@IS_ANDROID@`) | `false` (`@IS_ANDROID@`) | L20871 |
| `ui.touch.radius.topmm` | `uint32_t` | **`2`** | `12` | L20876 |
| `ui.touch.radius.rightmm` | `uint32_t` | **`3`** | `8` | L20885 |
| `ui.touch.radius.bottommm` | `uint32_t` | **`2`** | `4` | L20894 |
| `ui.touch.radius.leftmm` | `uint32_t` | **`3`** | `8` | L20903 |
| `ui.touch.radius.single_touch.treat_clickable_as_touchable` | `bool` | `true` | `true` | L20914 |

---

### 3.3 `Navigator::MaxTouchPoints()` Privacy / Fingerprinting Protection

**Verbatim** ([`dom/base/Navigator.cpp#L889-L919`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/dom/base/Navigator.cpp#L889-L919)):

```cpp
uint32_t Navigator::MaxTouchPoints(CallerType aCallerType) {
  nsIDocShell* docshell = GetDocShell();
  BrowsingContext* bc = docshell ? docshell->GetBrowsingContext() : nullptr;

  // Responsive Design Mode overrides the maxTouchPoints property when
  // touch simulation is enabled.
  if (bc && bc->Top()->InRDMPane()) {
    return bc->Top()->GetMaxTouchPointsOverride();
  }

  // The maxTouchPoints is going to reveal the detail of users' hardware. So,
  // we will spoof it into 0 if fingerprinting resistance is on.
  if (aCallerType != CallerType::System &&
      nsContentUtils::ShouldResistFingerprinting(GetDocShell(),
                                                 RFPTarget::MaxTouchPoints)) {
    return SPOOFED_MAX_TOUCH_POINTS;
  }

  nsCOMPtr<nsIWidget> widget =
      widget::WidgetUtils::DOMWindowToWidget(mWindow->GetOuterWindow());

  NS_ENSURE_TRUE(widget, 0);
  uint32_t maxTouchPoints = widget->GetMaxTouchPoints();

  if (aCallerType != CallerType::System &&
      nsContentUtils::ShouldResistFingerprinting(
          GetDocShell(), RFPTarget::MaxTouchPointsCollapse)) {
    return nsRFPService::CollapseMaxTouchPoints(maxTouchPoints);
  }
  return maxTouchPoints;
}
```

- **`SPOOFED_MAX_TOUCH_POINTS`** ([`toolkit/components/resistfingerprinting/nsRFPService.h#L38-L60`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/toolkit/components/resistfingerprinting/nsRFPService.h#L38-L60)) — note the stale comment at `Navigator.cpp:900` still says `"spoof it into 0"`:
  - `XP_WIN` (L42): **`10`**
  - `XP_MACOSX` (L47): **`0`**
  - `MOZ_WIDGET_ANDROID` (L52): **`5`**
  - Linux / other `#else` (L59): **`5`**
- **`RFPTarget::MaxTouchPointsCollapse`** — added in [`ada339b06591`](https://github.com/mozilla-firefox/firefox/commit/ada339b06591) (`2025-07-28`, Bug 1977836). Verbatim ([`toolkit/components/resistfingerprinting/nsRFPService.cpp#L3330-L3338`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/toolkit/components/resistfingerprinting/nsRFPService.cpp#L3330-L3338)):

```cpp
uint32_t nsRFPService::CollapseMaxTouchPoints(uint32_t aMaxTouchPoints) {
  if (aMaxTouchPoints <= 1) {
    return aMaxTouchPoints;
  }
  // Android reports 5 as the max value, if a device supports multi-touch at all
  // collapse them all to 5. A minority of devices (mostly desktop devices)
  // will report uncommon values like 2, 3, 8, etc
  return 5;
}
```

*(Also note `9700371b499e`, `2025-11-26`, Bug 1706066: RDM reads `bc->Top()->GetMaxTouchPointsOverride()` so nested iframes inherit the top-level RDM touch override.)*

---

### 3.4 `AccessibleCaretManager.cpp` `IsSelectable()` Call Sites

All 4 occurrences in [`layout/base/AccessibleCaretManager.cpp`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/AccessibleCaretManager.cpp):

1. **[L695](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/AccessibleCaretManager.cpp#L695-L704)** inside `AccessibleCaretManager::SelectWordOrShortcut(const nsPoint& aPoint)` (L631):
   ```cpp
   bool selectable = ptFrame->IsSelectable();
   ...
   if (!selectable) {
     return NS_ERROR_FAILURE;
   }
   ```
2. **[L1186](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/AccessibleCaretManager.cpp#L1186)**: `MOZ_ASSERT(frame->IsSelectable());` (first visible leaf frame lookup)
3. **[L1252](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/AccessibleCaretManager.cpp#L1252)**: `MOZ_ASSERT(frame->IsSelectable());` (`GetLastVisibleLeafFrameOrUnselectableChildFrame`)
4. **[L1395](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/base/AccessibleCaretManager.cpp#L1395-L1397)** inside `AccessibleCaretManager::DragCaretInternal(const nsPoint& aPoint)` (L1363):
   ```cpp
   if (!newFrame->IsSelectable()) {
     return NS_ERROR_FAILURE;
   }
   ```

---

### 3.5 Cross-Process Fission `<iframe>` `touch-action` Handling

- **[`HitTestInfoManager::ProcessItem()`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/wr/HitTestInfoManager.cpp#L74-L79)** resets its coalescing cache when encountering a remote iframe so subsequent parent-document display items drawn on top are not erroneously elided:
  ```cpp
  if (MOZ_UNLIKELY(aItem->GetType() == DisplayItemType::TYPE_REMOTE)) {
    // Remote frames might contain hit-test-info items inside (but those
    // aren't processed by this process of course), so we can't optimize out the
    // next hit-test info item because it might be on top of the iframe.
    Reset();
  }
  ```
- **[`nsDisplayRemote::nsDisplayRemote()`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/layout/generic/nsSubDocumentFrame.cpp#L1238-L1254)** propagates **only** `EventRegionsOverride` across the remote boundary:
  ```cpp
  nsDisplayRemote::nsDisplayRemote(nsDisplayListBuilder* aBuilder,
                                   nsSubDocumentFrame* aFrame)
      : nsPaintedDisplayItem(aBuilder, aFrame),
        mEventRegionsOverride(EventRegionsOverride::NoOverride) {
    if (aBuilder->BuildCompositorHitTestInfo()) {
      if (aBuilder->IsInsidePointerEventsNoneDoc() ||
          !aFrame->ContentReactsToPointerEvents()) {
        mEventRegionsOverride |= EventRegionsOverride::ForceEmptyHitRegion;
      }
      if (nsLayoutUtils::HasDocumentLevelListenersForApzAwareEvents(
              aFrame->PresShell())) {
        mEventRegionsOverride |= EventRegionsOverride::ForceDispatchToContent;
      }
    }

    mPaintData = aFrame->GetRemotePaintData();
  }
  ```
- **[`gfx/layers/LayersTypes.h#L174-L183`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/LayersTypes.h#L174-L183)**: `EventRegionsOverride` has **only two bits** (`ForceDispatchToContent = 1 << 0`, `ForceEmptyHitRegion = 1 << 1`) — **zero `touch-action` bits**. `docshell/base/BrowsingContext.h` also has 0 `TouchAction` members.
- **[`WRHitTester.cpp#L152-L173`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/WRHitTester.cpp#L152-L173)** picks the first valid WebRender hit result (`break;`) and only adds `CompositorHitTestFlags::eApzAwareListeners` for `ForceDispatchToContent` (or skips on `ForceEmptyHitRegion`), reading the child process's own `eTouchAction*Disabled` flags in [`ConvertToTouchBehavior()`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/src/APZCTreeManager.cpp#L2027-L2057).
- **Main-thread fallback [`TouchActionHelper::GetAllowedTouchBehaviorForFrame()`](https://github.com/mozilla-firefox/firefox/blob/3b9fb2f9da7aca14f092375a815b3194d58f7607/gfx/layers/apz/util/TouchActionHelper.cpp#L114-L123)** walks `frame = frame->GetInFlowParent()` strictly inside the single content process's `PresShell` frame tree, terminating when `frame` hits `nullptr` at the OOP iframe's root. Consequently, unlike Blink's [`InheritedEffectiveTouchAction()`](https://github.com/chromium/chromium/blob/3146de2ee9d3b09a22c779734fb1abade20f14aa/third_party/blink/renderer/core/css/resolver/style_adjuster.cc#L1008-L1013), Gecko does **not** inherit parent-process `touch-action` restrictions into cross-process Fission iframes via `nsDisplayRemote` / `EventRegionsOverride` / `TouchActionHelper`.

---

## 4. Android AOSP

### 4.1 `View.java` (`checkForLongClick`, `DEEP_PRESS`, `AMBIGUOUS_GESTURE`, `pointInView`)

**Repo**: `aosp-mirror/platform_frameworks_base` @ `1cdfff555f4a21f71ccc978290e2e212e2f8b168` (`2025-03-27T03:38:51Z`).

- **`ACTION_MOVE` classification branches** ([`core/java/android/view/View.java#L18212-L18257`](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/java/android/view/View.java#L18212-L18257)):

```java
                    final int motionClassification = event.getClassification();
                    final boolean ambiguousGesture =
                            motionClassification == MotionEvent.CLASSIFICATION_AMBIGUOUS_GESTURE;
                    int touchSlop = mTouchSlop;
                    if (ambiguousGesture && hasPendingLongPressCallback()) {
                        if (!pointInView(x, y, touchSlop)) {
                            // The default action here is to cancel long press. But instead, we
                            // just extend the timeout here, in case the classification
                            // stays ambiguous.
                            removeLongPressCallback();
                            long delay = (long) (ViewConfiguration.getLongPressTimeout()
                                    * mAmbiguousGestureMultiplier);
                            // Subtract the time already spent
                            delay -= event.getEventTime() - event.getDownTime();
                            checkForLongClick(
                                    delay,
                                    x,
                                    y,
                                    TOUCH_GESTURE_CLASSIFIED__CLASSIFICATION__LONG_PRESS);
                        }
                        touchSlop *= mAmbiguousGestureMultiplier;
                    }

                    // Be lenient about moving outside of buttons
                    if (!pointInView(x, y, touchSlop)) {
                        // Outside button
                        // Remove any future long press/tap checks
                        removeTapCallback();
                        removeLongPressCallback();
                        if ((mPrivateFlags & PFLAG_PRESSED) != 0) {
                            setPressed(false);
                        }
                        mPrivateFlags3 &= ~PFLAG3_FINGER_DOWN;
                    }

                    final boolean deepPress =
                            motionClassification == MotionEvent.CLASSIFICATION_DEEP_PRESS;
                    if (deepPress && hasPendingLongPressCallback()) {
                        // process the long click action immediately
                        removeLongPressCallback();
                        checkForLongClick(
                                0 /* send immediately */,
                                x,
                                y,
                                TOUCH_GESTURE_CLASSIFIED__CLASSIFICATION__DEEP_PRESS);
                    }
```

- **`checkForLongClick` definition** ([`View.java#L29831-L29844`](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/java/android/view/View.java#L29831-L29844)):

```java
    private void checkForLongClick(long delay, float x, float y, int classification) {
        if ((mViewFlags & LONG_CLICKABLE) == LONG_CLICKABLE || (mViewFlags & TOOLTIP) == TOOLTIP) {
            mHasPerformedLongPress = false;

            if (mPendingCheckForLongPress == null) {
                mPendingCheckForLongPress = new CheckForLongPress();
            }
            mPendingCheckForLongPress.setAnchor(x, y);
            mPendingCheckForLongPress.rememberWindowAttachCount();
            mPendingCheckForLongPress.rememberPressedState();
            mPendingCheckForLongPress.setClassification(classification);
            postDelayed(mPendingCheckForLongPress, delay);
        }
    }
```

- **`pointInView` definition** ([`View.java#L20487-L20490`](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/java/android/view/View.java#L20487-L20490)):

```java
    @UnsupportedAppUsage
    public boolean pointInView(float localX, float localY, float slop) {
        return localX >= -slop && localY >= -slop && localX < ((mRight - mLeft) + slop) &&
                localY < ((mBottom - mTop) + slop);
    }
```

---

### 4.2 `core/res/res/values/config.xml` Gesture Constants (+ Gestural Overlay)

**Repo**: `aosp-mirror/platform_frameworks_base` @ `1cdfff555f4a21f71ccc978290e2e212e2f8b168` (`2025-03-27T03:38:51Z`).

| Resource Name | Tag / Format | Verified Value | Line |
| --- | --- | --- | --- |
| `config_viewConfigurationTouchSlop` | `dimen` | **`8dp`** | [config.xml#L2985](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/res/res/values/config.xml#L2985) |
| `config_viewConfigurationHandwritingSlop` | `dimen` | **`2dp`** | [config.xml#L2989](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/res/res/values/config.xml#L2989) |
| `config_viewConfigurationHandwritingGestureLineMargin` | `dimen` | **`16dp`** | [config.xml#L2996](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/res/res/values/config.xml#L2996) |
| `config_ambiguousGestureMultiplier` | `item` (`float`, `type="dimen"`) | **`2.0`** | [config.xml#L2999](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/res/res/values/config.xml#L2999) |
| `config_minScalingSpan` | `dimen` | **`27mm`** | [config.xml#L3172](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/res/res/values/config.xml#L3172) |
| `config_minScalingTouchMajor` | `dimen` | **`48dp`** | [config.xml#L3176](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/res/res/values/config.xml#L3176) |
| `config_backGestureInset` (base default) | `dimen` | **`0dp`** | [config.xml#L4322](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/res/res/values/config.xml#L4322) |
| `config_backGestureInsetScales` | `array` | **`0.60`, `1.00`, `1.33`** | [config.xml#L4328-L4332](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/res/res/values/config.xml#L4328-L4332) |
| `config_backGestureInset` (gestural nav overlay) | `dimen` | **`30dp`** *(18/30/40dp after scales)* | [NavigationBarModeGesturalOverlay/res/values/config.xml](https://github.com/aosp-mirror/platform_frameworks_base/blob/1cdfff555f4a21f71ccc978290e2e212e2f8b168/packages/overlays/NavigationBarModeGesturalOverlay/res/values/config.xml) |

---

### 4.3 Settings `long_press_timeout_selector_values`

**Repo**: `aosp-mirror/platform_packages_apps_Settings` @ `7c598253ff60f06f8e6fe046f18fd88e9daa72d3` (`2025-03-24T07:15:24Z`).

**Verbatim** ([`res/values/arrays.xml#L658-L684`](https://github.com/aosp-mirror/platform_packages_apps_Settings/blob/7c598253ff60f06f8e6fe046f18fd88e9daa72d3/res/values/arrays.xml#L658-L684)):

```xml
    <string-array name="long_press_timeout_selector_titles">
        <item>Short</item>
        <item>Medium</item>
        <item>Long</item>
    </string-array>
    ...
    <!-- Values for the list of long press timeout options. -->
    <string-array name="long_press_timeout_selector_values" translatable="false">
        <item>400</item>
        <item>1000</item>
        <item>1500</item>
    </string-array>
```

---

### 4.4 `TouchInputMapper.cpp` & `TouchButtonAccumulator.cpp`

> **Mirror provenance**: `aosp-mirror/platform_frameworks_native` does **not** exist on GitHub (paginated `orgs/aosp-mirror/repos` check confirms `aosp-mirror` does not mirror `platform/frameworks/native`). Verified against `GrapheneOS/platform_frameworks_native` (`17-qpr2` @ `6c03d26b7ebba4c041aff4b4bfd48262b38043ad`, `2026-12-01T19:08:30Z`), where the latest commits touching these files are unmodified upstream Google AOSP commits:
> - `TouchInputMapper.cpp`: last commit `cab3151b61410581900113bccb06673a0e0be6ad` (`2026-08-06`, `android-test-infra-autosubmit`); tilt refactor `6ff3d385a4356148b539087113a39ecb7bb36a41` (`2026-08-04`, `svv@google.com`, `Change-Id: I764e8b4a609479000096fcf8d924d6dd8b44a2a7`).
> - `TouchButtonAccumulator.cpp`: last commit `b3b6d37fb837408c14bd18804e24ee4d3d161b69` (`2026-02-26`, `rdidukh@google.com`).

**Tilt & orientation projection** — extracted from `cookPointerData()` in AOSP `6ff3d385a435` ([`TouchInputMapper.cpp#L2015-L2052`](https://github.com/GrapheneOS/platform_frameworks_native/blob/6c03d26b7ebba4c041aff4b4bfd48262b38043ad/services/inputflinger/reader/mapper/TouchInputMapper.cpp#L2015-L2052)):

```cpp
TouchInputMapper::TiltOrientationAndScale TouchInputMapper::computeTiltAndOrientationAndScale(
        const RawPointerData::Pointer& in) const {
    float tilt;
    float orientation;
    std::optional<float> scale;
    if (mHaveTilt) {
        float tiltXAngle = (in.tiltX - mTiltXCenter) * mTiltXScale;
        float tiltYAngle = (in.tiltY - mTiltYCenter) * mTiltYScale;
        orientation = transformAngle(mRawRotation, atan2f(-sinf(tiltXAngle), sinf(tiltYAngle)),
                                     /*isDirectional=*/true);
        tilt = acosf(cosf(tiltXAngle) * cosf(tiltYAngle));
    } else {
        tilt = 0;

        switch (mCalibration.orientationCalibration) {
            case Calibration::OrientationCalibration::INTERPOLATED:
                orientation = transformAngle(mRawRotation, in.orientation * mOrientationScale,
                                             /*isDirectional=*/true);
                break;
            case Calibration::OrientationCalibration::VECTOR: {
                int32_t c1 = signExtendNybble((in.orientation & 0xf0) >> 4);
                int32_t c2 = signExtendNybble(in.orientation & 0x0f);
                if (c1 != 0 || c2 != 0) {
                    orientation = transformAngle(mRawRotation, atan2f(c1, c2) * 0.5f,
                                                 /*isDirectional=*/true);
                    float confidence = hypotf(c1, c2);
                    scale = 1.0f + confidence / 16.0f;
                } else {
                    orientation = 0;
                }
                break;
            }
            default:
                orientation = 0;
        }
    }
    return {tilt, orientation, scale};
}
```

**Size calibration in `cookPointerData()`** ([`TouchInputMapper.cpp#L2099-L2177`](https://github.com/GrapheneOS/platform_frameworks_native/blob/6c03d26b7ebba4c041aff4b4bfd48262b38043ad/services/inputflinger/reader/mapper/TouchInputMapper.cpp#L2099-L2177), [`#L2191-L2199`](https://github.com/GrapheneOS/platform_frameworks_native/blob/6c03d26b7ebba4c041aff4b4bfd48262b38043ad/services/inputflinger/reader/mapper/TouchInputMapper.cpp#L2191-L2199)):
- Modes: `GEOMETRIC`, `DIAMETER`, `BOX`, `AREA` (plus `NONE` -> all zeros; `DEFAULT` -> `LOG_ALWAYS_FATAL`).
- Axis fallback: if both `touchMajor` and `toolMajor` exist, each keeps its own; if only one exists, both mirror it; missing `*Minor` copies `*Major`; `size` = `avg(major, minor)` when minor exists else `major`.
- If `mCalibration.sizeIsSummed` and `touchingCount > 1`, divides all 5 values by `touchingCount` (`L2135-L2144`).
- `GEOMETRIC`: multiplies all 4 major/minor axes by `mGeometricScale` (`L2146-L2150`).
- `AREA`: `major = major > 0 ? sqrtf(major) : 0; minor = major` (`L2151-L2155`).
- `DIAMETER`: `minor = major` (`L2156-L2159`).
- `BOX`: leaves `major`/`minor` distinct without `mGeometricScale` or `sqrtf`.
- Calls `mCalibration.applySizeScaleAndBias(...)` on all 4 major/minor values and `size *= mSizeScale` (`L2161-L2165`).
- If `VECTOR` orientation returns `optScale`, applies `touchMajor *= scale; touchMinor /= scale; toolMajor *= scale; toolMinor /= scale;` (`L2193-L2199`).

**`TouchButtonAccumulator.cpp` (`BTN_STYLUS*`)** ([`TouchButtonAccumulator.cpp#L33-L142`](https://github.com/GrapheneOS/platform_frameworks_native/blob/6c03d26b7ebba4c041aff4b4bfd48262b38043ad/services/inputflinger/reader/mapper/accumulator/TouchButtonAccumulator.cpp#L33-L142)):
- `BTN_STYLUS` or mapped `AKEYCODE_STYLUS_BUTTON_PRIMARY` -> `mBtnStylus` -> `AMOTION_EVENT_BUTTON_STYLUS_PRIMARY` (L35-36, L63-65, L122-124, L135-137).
- `BTN_STYLUS2`, **`BTN_0`** (`// BTN_0 is what gets mapped for the HID usage Digitizers.SecondaryBarrelSwitch`), or mapped `AKEYCODE_STYLUS_BUTTON_SECONDARY` -> `mBtnStylus2` -> `AMOTION_EVENT_BUTTON_STYLUS_SECONDARY` (L37-39, L66-70, L125-127, L138-140).
- **`BTN_STYLUS3` is NOT handled** in `TouchButtonAccumulator.cpp` (only primary & secondary buttons emit `AMOTION_EVENT_BUTTON_STYLUS_*` flags).
- Tool-type precedence in `getToolType()` (L144-159): `MOUSE` (`BTN_TOOL_MOUSE`/`LENS`) > `ERASER` (`BTN_TOOL_RUBBER`) > `STYLUS` (`PEN`/`BRUSH`/`PENCIL`/`AIRBRUSH`) > `FINGER` (`FINGER`/`DOUBLETAP`..`QUINTTAP`) > `UNKNOWN`.

---

### 4.5 `IInputConstants.aidl` `VELOCITY_TRACKER_STRATEGY_*` Discriminants

**Repo**: `GrapheneOS/platform_frameworks_native` @ `6c03d26b7ebba4c041aff4b4bfd48262b38043ad` (last commit touching file: upstream Google AOSP `a23f914760d3bfb7c7996c55434b733b2cf39a78`, `2026-03-02`, `mohamadmahmoud@google.com`).

**Verbatim** ([`libs/input/android/os/IInputConstants.aidl#L105-L183`](https://github.com/GrapheneOS/platform_frameworks_native/blob/6c03d26b7ebba4c041aff4b4bfd48262b38043ad/libs/input/android/os/IInputConstants.aidl#L105-L183)):

```java
    const int VELOCITY_TRACKER_STRATEGY_DEFAULT = -1;       // L105
    const int VELOCITY_TRACKER_STRATEGY_IMPULSE = 0;        // L112
    const int VELOCITY_TRACKER_STRATEGY_LSQ1 = 1;           // L121
    const int VELOCITY_TRACKER_STRATEGY_LSQ2 = 2;           // L130
    const int VELOCITY_TRACKER_STRATEGY_LSQ3 = 3;           // L138
    const int VELOCITY_TRACKER_STRATEGY_WLSQ2_DELTA = 4;    // L144
    const int VELOCITY_TRACKER_STRATEGY_WLSQ2_CENTRAL = 5;  // L150
    const int VELOCITY_TRACKER_STRATEGY_WLSQ2_RECENT = 6;   // L156
    const int VELOCITY_TRACKER_STRATEGY_INT1 = 7;           // L166
    const int VELOCITY_TRACKER_STRATEGY_INT2 = 8;           // L174
    const int VELOCITY_TRACKER_STRATEGY_LEGACY = 9;         // L183
```

---

## 5. AndroidX / Jetpack Compose (`f40868662ced629bbdf35a988e5a9d3a9606b76f`, `2026-12-05T23:19:28Z`)

### 5.1 `ViewConfiguration.kt` & `AndroidViewConfiguration.android.kt`

- Interface defaults ([`ViewConfiguration.kt#L25-L72`](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/compose/ui/ui/src/commonMain/kotlin/androidx/compose/ui/platform/ViewConfiguration.kt#L25-L72)):
  - `handwritingSlop: Float get() = 2f` (L45-46, **raw pixels**, not `dp`!)
  - `minimumTouchTargetSize: DpSize get() = DpSize(48.dp, 48.dp)` (L53-54)
  - `maximumFlingVelocity: Float get() = Float.MAX_VALUE` (L59-60)
  - `minimumFlingVelocity: Float get() = 0f` (L63-64)
  - `handwritingGestureLineMargin: Float get() = 16f` (L70-71, **raw pixels**, not `dp`!)
- Android implementation ([`AndroidViewConfiguration.android.kt#L28-L73`](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/compose/ui/ui/src/androidMain/kotlin/androidx/compose/ui/platform/AndroidViewConfiguration.android.kt#L28-L73)):

```kotlin
    override val longPressTimeoutMillis: Long
        get() = android.view.ViewConfiguration.getLongPressTimeout().toLong()

    override val doubleTapTimeoutMillis: Long
        get() = android.view.ViewConfiguration.getDoubleTapTimeout().toLong()

    override val doubleTapMinTimeMillis: Long
        get() = 40

    override val touchSlop: Float
        get() = viewConfiguration.scaledTouchSlop.toFloat()

    override val handwritingSlop: Float
        get() =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                getScaledHandwritingSlop(viewConfiguration)
            } else {
                super.handwritingSlop
            }
    ...
    override val handwritingGestureLineMargin: Float
        get() =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                getScaledHandwritingGestureLineMargin(viewConfiguration)
            } else {
                super.handwritingGestureLineMargin
            }
```

Both `handwritingSlop` and `handwritingGestureLineMargin` gate on `Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE` (API 34) via private `@RequiresApi(34)` helper `AndroidViewConfigurationApi34` (L66-73). `doubleTapMinTimeMillis` is hardcoded to **`40`** ms (because `android.view.ViewConfiguration.getDoubleTapMinTime()` is `@UnsupportedAppUsage` / hidden in framework SDK).

---

### 5.2 `DragGestureDetector.kt` (`pointerSlop` Multipliers)

**Verbatim** ([`DragGestureDetector.kt#L1150-L1166`](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/compose/foundation/foundation/src/commonMain/kotlin/androidx/compose/foundation/gestures/DragGestureDetector.kt#L1150-L1166)):

```kotlin
private val mouseSlop
    get() = 0.125.dp
private val defaultTouchSlop // The default touch slop on Android devices
    get() = 18.dp
private val mouseToTouchSlopRatio
    get() = mouseSlop / defaultTouchSlop

internal fun ViewConfiguration.pointerSlop(pointerType: PointerType): Float {
    return when (pointerType) {
        PointerType.Mouse -> touchSlop * mouseToTouchSlopRatio
        else -> touchSlop
    }
}
```

| `PointerType` | Multiplier on `viewConfiguration.touchSlop` | Effective Value (at 8dp base slop) |
| --- | --- | --- |
| `PointerType.Mouse` | `0.125 / 18 = 1 / 144 ≈ 0.006944` | `8 / 144 ≈ 0.0556 dp` |
| `PointerType.Touch` | `1.0` (`else`) | `touchSlop` |
| `PointerType.Stylus` | `1.0` (`else` — **not** `handwritingSlop`) | `touchSlop` |
| `PointerType.Eraser` | `1.0` (`else`) | `touchSlop` |
| `PointerType.Unknown` | `1.0` (`else`) | `touchSlop` |

---

### 5.3 `TapGestureDetector.kt` (`awaitSecondDown`, Deep Press, Double-Tap Distance)

- **`awaitSecondDown()`** ([`TapGestureDetector.kt#L246-L257`](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/compose/foundation/foundation/src/commonMain/kotlin/androidx/compose/foundation/gestures/TapGestureDetector.kt#L246-L257)):

```kotlin
private suspend fun AwaitPointerEventScope.awaitSecondDown(
    firstUp: PointerInputChange
): PointerInputChange? =
    withTimeoutOrNull(viewConfiguration.doubleTapTimeoutMillis) {
        val minUptime = firstUp.uptimeMillis + viewConfiguration.doubleTapMinTimeMillis
        var change: PointerInputChange
        // The second tap doesn't count if it happens before DoubleTapMinTime of the first tap
        do {
            change = awaitFirstDown()
        } while (change.uptimeMillis < minUptime)
        change
    }
```

**No spatial double-tap distance check exists** anywhere in `TapGestureDetector.kt` (unlike Android `GestureDetector.isConsideredDoubleTap()` which checks `mDoubleTapSlopSquare`). Any second down within `[firstUp.uptimeMillis + 40ms, doubleTapTimeoutMillis]` inside the composable's hit region (and up inside `isOutOfBounds(size, extendedTouchPadding)`) fires `onDoubleTap(secondUp.position)` — even at opposite corners of a full-screen surface.

- **Deep press**: `internal expect val PointerEvent.isDeepPress: Boolean` (`TapGestureDetector.kt:378`), implemented in [`TapGestureDetector.android.kt#L22-L23`](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/compose/foundation/foundation/src/androidMain/kotlin/androidx/compose/foundation/gestures/TapGestureDetector.android.kt#L22-L23) as `classification == MotionEvent.CLASSIFICATION_DEEP_PRESS`. Checked inside `waitForLongPress()` ([`TapGestureDetector.kt#L431-L434`](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/compose/foundation/foundation/src/commonMain/kotlin/androidx/compose/foundation/gestures/TapGestureDetector.kt#L431-L434)):
  ```kotlin
  if (event.isDeepPress) {
      result = LongPressResult.Success
      break
  }
  ```

---

### 5.4 `TransformGestureDetector.kt` (All 5 `calculate*` Functions)

**Repo**: [`TransformGestureDetector.kt#L115-L268`](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/compose/foundation/foundation/src/commonMain/kotlin/androidx/compose/foundation/gestures/TransformGestureDetector.kt#L115-L268). All 5 functions restrict aggregation strictly to pointers satisfying **`change.pressed && change.previousPressed`** (newly downed or lifted pointers are excluded to prevent centroid jumps):

```kotlin
public fun PointerEvent.calculateRotation(): Float { // L115-158
    val pointerCount = changes.fastSumBy { if (it.previousPressed && it.pressed) 1 else 0 }
    if (pointerCount < 2) {
        return 0f
    }
    val currentCentroid = calculateCentroid(useCurrent = true)
    val previousCentroid = calculateCentroid(useCurrent = false)
    var rotation = 0f
    var rotationWeight = 0f

    changes.fastForEach { change ->
        if (change.pressed && change.previousPressed) {
            val currentPosition = change.position
            val previousPosition = change.previousPosition
            val previousOffset = previousPosition - previousCentroid
            val currentOffset = currentPosition - currentCentroid

            val previousAngle = previousOffset.angleDeg()
            val currentAngle = currentOffset.angleDeg()
            val angleDiff = currentAngle - previousAngle
            val weight = (currentOffset + previousOffset).getDistance() / 2f

            rotation +=
                when {
                    angleDiff > 180f -> angleDiff - 360f
                    angleDiff < -180f -> angleDiff + 360f
                    else -> angleDiff
                } * weight

            rotationWeight += weight
        }
    }
    return if (rotationWeight == 0f) 0f else rotation / rotationWeight
}

private fun Offset.angleDeg(): Float = // L161-162
    if (x == 0f && y == 0f) 0f else -atan2(x, y) * 180f / PI.toFloat()

public fun PointerEvent.calculateZoom(): Float { // L172-179
    val currentCentroidSize = calculateCentroidSize(useCurrent = true)
    val previousCentroidSize = calculateCentroidSize(useCurrent = false)
    if (currentCentroidSize == 0f || previousCentroidSize == 0f) {
        return 1f
    }
    return currentCentroidSize / previousCentroidSize
}

public fun PointerEvent.calculatePan(): Offset { // L189-196
    val currentCentroid = calculateCentroid(useCurrent = true)
    if (currentCentroid == Offset.Unspecified) {
        return Offset.Zero
    }
    val previousCentroid = calculateCentroid(useCurrent = false)
    return currentCentroid - previousCentroid
}

public fun PointerEvent.calculateCentroidSize(useCurrent: Boolean = true): Float { // L209-225
    val centroid = calculateCentroid(useCurrent)
    if (centroid == Offset.Unspecified) {
        return 0f
    }

    var distanceToCentroid = 0f
    var distanceWeight = 0
    changes.fastForEach { change ->
        if (change.pressed && change.previousPressed) {
            val position = if (useCurrent) change.position else change.previousPosition
            distanceToCentroid += (position - centroid).getDistance()
            distanceWeight++
        }
    }
    return distanceToCentroid / distanceWeight.toFloat()
}

public fun PointerEvent.calculateCentroid(useCurrent: Boolean = true): Offset = // L238-241
    calculateCentroid(useCurrent = useCurrent) { change ->
        change.pressed && change.previousPressed
    }
```

*(Note the internal overload at L249-268 returns `Offset.Unspecified` when `centroidWeight == 0`, else `centroid / centroidWeight.toFloat()`. Using `-atan2(x, y)` in screen-space Y-down coordinates yields positive clockwise degrees.)*

---

### 5.5 `RecyclerView.onPointerUp` & `ItemTouchHelper` `dimens.xml`

- **[`RecyclerView.java#L4398-L4407`](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/recyclerview/recyclerview/src/main/java/androidx/recyclerview/widget/RecyclerView.java#L4398-L4407)**:

```java
    private void onPointerUp(MotionEvent e) {
        final int actionIndex = e.getActionIndex();
        if (e.getPointerId(actionIndex) == mScrollPointerId) {
            // Pick a new pointer to pick up the slack.
            final int newIndex = actionIndex == 0 ? 1 : 0;
            mScrollPointerId = e.getPointerId(newIndex);
            mInitialTouchX = mLastTouchX = (int) (e.getX(newIndex) + 0.5f);
            mInitialTouchY = mLastTouchY = (int) (e.getY(newIndex) + 0.5f);
        }
    }
```

- **[`recyclerview/recyclerview/src/main/res/values/dimens.xml#L21-L23`](https://github.com/androidx/androidx/blob/f40868662ced629bbdf35a988e5a9d3a9606b76f/recyclerview/recyclerview/src/main/res/values/dimens.xml#L21-L23)**:

```xml
    <dimen name="item_touch_helper_max_drag_scroll_per_frame">20dp</dimen>
    <dimen name="item_touch_helper_swipe_escape_velocity">120dp</dimen>
    <dimen name="item_touch_helper_swipe_escape_max_velocity">800dp</dimen>
```

---

## 6. Side-by-Side Cross-Engine UA Stylesheet Comparison Matrix

| Property / Control Category | Blink (`html.css` @ `3146de2e`) | WebKit (`html.css` @ `61a42e40`) | Gecko (`html.css` + `forms.css` + `ua.css` @ `3b9fb2f9`) |
| --- | --- | --- | --- |
| **`touch-action` in CSS** | **0 rules** *(C++ sets `kPanX`/`kPanY` on `<input type="range">` in `StyleAdjuster`)* | **0 rules** | **0 rules** |
| **`-webkit-user-drag` in CSS** | **0 rules** | **0 rules** | **0 rules** *(unsupported)* |
| **`-webkit-touch-callout` in CSS** | **0 rules** *(unsupported)* | **0 rules** *(initial value `default`)* | **0 rules** *(unsupported)* |
| **`overscroll-behavior` in CSS** | **0 rules** *(experimental `-internal-overscroll-container` only)* | **1 rule**: `:-internal-select-popover` -> `contain` (L1163) | **0 rules** |
| **`-webkit-tap-highlight-color` in CSS** | **0 rules** | **3 rules (iOS only)**: `video` -> `transparent` (L157); `embed, object, img` -> `rgba(0,0,0,0)` (L1578); `:any-link img` -> `inherit` (L1581). Default in C++: `rgba(0,0,0,0.4)` (`alpha=102`) | **0 rules** *(unsupported)* |
| **Syntax used for `user-select`** | Unprefixed `user-select` | Prefixed `-webkit-user-select` only | Unprefixed `user-select` |
| **Buttons (`input[type=button/submit/reset]`)** | `user-select: none` (L943); `<button>` gets `none` only in `appearance: base` (L997) or `[interestfor]` (L1794) | *Not set* | `user-select: none` on `input[type=color/reset/button/submit]` & `::file-selector-button` (L533); `<button>` gets `none` in `@appearance-base` (L997) |
| **`<select>` / `<option>` / `<optgroup>`** | `select` & `select:not(:-internal-list-box)`: `-internal-auto-base(auto, none)` (L2279, L2303) | *Not set* | `select` (L219), `::-moz-select-content` (L245), `option` (L343), `optgroup` (L379) -> `none`; `option:read-write` -> `text` (L355) |
| **`<input type="range">` & parts** | *Not set in CSS* (`touch-action` set in C++) | *Not set* | **`user-select: none !important`** on `input[type="range"]`, track, fill/progress, thumb (L734, L759, L789, L813) |
| **`<input>` / `<textarea>` text override** | *Not set* | `input` -> `-webkit-user-select: text` (L425); `textarea` -> `text` **non-iOS only** (L723) | *Not set* |
| **Modal `<dialog>` top-layer override** | `dialog:-internal-dialog-in-top-layer` -> `user-select: text` (L2050) | *Not set* | `:-moz-topmost-modal:not(html\|*[inert])` -> `user-select: text` (ua.css:384); `::backdrop` -> `none` (ua.css:410) |
| **Shadow/control buttons & autofill** | Search cancel (`!important`), datetime autofill (`!important`), select autofill (`!important`), `::interest-button`, `menuitem*`, capability elements | Inner spin button, caps-lock, list button, 5 autofill buttons, `:-webkit-autofill-strong-password` (`!important`) | `::placeholder`, `::-moz-text-control-preview`, `::-moz-file-content`, `::-moz-search-clear-button`, `::-moz-reveal`, `scrollbar`, 4 `:-moz-native-anonymous` editor handles |
| **Transient User Activation timeout** | **`5s`** (`60s` MSan) — `user_activation_state.h:23` | **`5s`** — `LocalDOMWindow.cpp:207` *(separate `1s`/`10s` `UserGestureToken` forwarding)* | *(outside prompt scope; Gecko comment in WebKit `UserGestureIndicator.h:85` references `1s` legacy forwarding)* |

---

## 7. Workaround-Critical & Test-Relevant Subtleties for Gesture-Library Authors

Direct practical takeaways observed in the upstream source files above — separating **obsolete workarounds with hard version ceilings**, **hidden traps requiring library design/workarounds**, and **unfixable engine behaviors to document & test rather than hack around**:

1. **Delete legacy ZoomForDSF `movementX/Y` scaling workarounds on Chromium >= M98** (`pointer_event_factory.cc:91`, commits `66ad18c093eb` & `317f184eedff`): `device_scale_factor` has been unconditionally `1` since M98, and `ConsolidatedMovementXY` was removed in 2024 (`9425f10ddf1a`). However, **do test/handle per-endpoint integer truncation**: `saturated_cast<int>(x_now) - saturated_cast<int>(x_prev)` means high-DPI / subpixel fractional pointer moves yield uneven `0`/`1`/`2` bursts in `movementX/Y` — prefer computing float deltas from `clientX`/`clientY` (or `getCoalescedEvents()`) inside gesture recognizers.
2. **Rotated elements with directional `touch-action` are unfixable by CSS alone** (`touch_action_filter.cc:399-443`, `input_handler.cc:1028-1045`): Blink maps the hit-test rectangle through the inverse CSS transform, **but** evaluates `pan-x`/`pan-y`/`pan-left`/`pan-right`/`pan-up`/`pan-down` against unrotated viewport `delta_x_hint`/`delta_y_hint`. A 90-degree rotated `touch-action: pan-x` carousel still only allows *horizontal viewport* panning. Gesture libraries must either swap axes based on computed rotation, or set `touch-action: none` and drive local-axis scrolling manually. Also note: on exact 45-degree diagonals (`absDeltaXHint == absDeltaYHint`), Blink routes to the **vertical** (`else`) branch; with `pointer_count >= 2`, `TouchActionFilter` ignores `pan-*` and checks **only** `kPinchZoom` (`L391-397`).
3. **`cursor: pointer` is a trap for Blink tap-highlight vs. clickability parity** (`node.cc:1819-1833` vs. `node.cc:3809-3816`): Adding `cursor: pointer` to a custom gesture `<div>` enables mobile tap-highlight (`BestTapNode` walks up to the **largest** enclosing `cursor: pointer` ancestor!) without changing `WillRespondToMouseClickEvents()` or `touch_adjustment.cc`. Conversely, placing `cursor: default` on a child cancels tap highlight for the whole subtree below it (`LinkHighlightCandidate::kNo`), and `display: contents; cursor: pointer` yields **no** highlight because `BestTapNode` rejects text nodes (`web_view_impl.cc:955`).
4. **Native `overscroll-behavior: chain` (>= Chromium M150) & `scroll-axis-lock` (stable)** (`027d6fd6d245`, `runtime_enabled_features.json5:6339`): On Chromium >= M150, do not ship JS hacks just to suppress glow/rubber-band while preserving scroll chaining — feature-detect `CSS.supports('overscroll-behavior-y', 'chain')` (note: check both longhand and shorthand in tests, since `css_properties.json5:10166` metadata omits `"chain"` from the shorthand list even though `ParseShorthand` accepts it via longhands).
5. **Never use `navigator.maxTouchPoints > 5` to detect high-finger-count tablets/desktops** (`Navigator.cpp:899-918`, `nsRFPService.cpp:3330-3338`): Under Firefox's `MaxTouchPointsCollapse` fingerprinting protection (Bug 1977836), all multi-touch counts `>= 2` collapse to **`5`**, and under full RFP (`MaxTouchPoints`), Windows reports **`10`** even without a touchscreen while Linux/Android report **`5`** and macOS reports **`0`**. Feature detection must treat `maxTouchPoints >= 1` as coarse availability only and count active pointers dynamically from `pointerdown`/`pointerup`.
6. **Cross-process Fission `<iframe>` `touch-action` isolation in Gecko** (`nsSubDocumentFrame.cpp:1238-1254`, `LayersTypes.h:174-183`, `TouchActionHelper.cpp:114-123`): Setting `touch-action: none` on a parent container around a cross-origin `<iframe>` propagates in Blink (`InheritedEffectiveTouchAction()`), **but does not propagate** into cross-process Fission iframes in Gecko. Write interop tests covering cross-origin `<iframe>` embeds and document that `touch-action` must be declared **inside** the framed document itself.
7. **UA stylesheet `<button>` & `<input>` `user-select` asymmetry across engines**: Neither WebKit nor legacy-appearance Blink/Gecko puts `user-select: none` on `<button>` (Blink and Gecko only add it under `appearance: base`!). On iOS WebKit, `textarea` intentionally omits `-webkit-user-select: text` (only non-iOS sets it at `html.css:723`). Gesture libraries relying on hold/press inside `<button>` or custom containers must explicitly apply both `user-select: none` and `-webkit-user-select: none` (WebKit's own UA sheet still uses the prefixed form exclusively).
8. **Android / Compose parity pitfalls for cross-platform gesture tests**:
   - **Compose `pointerSlop` ignores stylus & eraser** (`DragGestureDetector.kt:1161-1165`): only `PointerType.Mouse` gets scaled (`1/144`); `Stylus` uses full finger `touchSlop`, not `handwritingSlop`.
   - **Compose pre-API 34 `handwritingSlop` unit bug**: on API < 34 (`AndroidViewConfiguration.android.kt:43-49`), `handwritingSlop` returns raw `2f` **pixels** (not `2dp` = `6px` at xxhdpi!), and `handwritingGestureLineMargin` returns raw `16f` pixels.
   - **Compose `detectTapGestures` has no double-tap distance slop** (`TapGestureDetector.kt:246-257`): rapid taps at opposite corners of a large canvas fire `onDoubleTap` unless you enforce a spatial radius explicitly.
   - **AOSP `View.pointInView` uses an axis-aligned half-open square** (`[-slop, size + slop)`, `View.java:20487-20490`), not Euclidean distance — diagonal drag forgiveness is `sqrt(2) * slop`.
   - **AOSP `config_backGestureInset` is `0dp` in base `config.xml`** (`L4322`) but **`30dp`** in `NavigationBarModeGesturalOverlay` (scaled by `0.60`/`1.00`/`1.33` -> `18dp`/`30dp`/`40dp`). Edge-swipe tests must reserve up to `40dp` on left/right edges when gestural navigation is active.
   - **AOSP `TouchButtonAccumulator` drops `BTN_STYLUS3`** (`TouchButtonAccumulator.cpp:58-142`): only primary (`BTN_STYLUS`) and secondary (`BTN_STYLUS2` / `BTN_0`) barrel switches populate `MotionEvent` button state.
   - **Chromium `KalmanPredictor` does not clamp `pred_dt`** (`kalman_predictor.cc:78-91`): quadratic extrapolation (`0.5 * a * dt^2`) diverges rapidly if callers fail to cap `predict_time - last_timestamp` to `MaxPredictionTime()` (`25ms`).

---

**Navigation:** [← Ch. 14: Gecko / Firefox & Stylo Rust Source Internals](14_gecko_firefox_source_internals.md) | [Master Index](../README.md) | [Ch. 16: Safari & WebKit Quirks Catalog (iOS 9.3–26 / Safari 13–27.3) →](../part_5_browser_quirks_and_trackpads/16_safari_webkit_quirks_catalog.md)
