<!-- Part 2 · OS & Native Input Stacks | Chapter 04 | Internal Section Prefix: §1 -->
> **Part 2 · OS & Native Input Stacks · Chapter 04** *(Internal section prefix: `§1`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 1: Android AOSP Core Gesture Timing, Slop Constants & Recognizers

> **Scope**: Authoritative primary-source reference covering Android AOSP `ViewConfiguration`, `core/res/res/values/config.xml`, `TypedValue` unit scaling, `GestureDetector` (modern & legacy), `ScaleGestureDetector`, and Jetpack Compose gesture defaults (`androidx.compose.ui.platform.ViewConfiguration`, `AndroidViewConfiguration`, `TapGestureDetector.kt`, `DragGestureDetector.kt`, `TransformGestureDetector.kt`).
>
> **Verification standard**: Every constant, resource name, commit hash, API level, and formula cites its full source URL inline. Secondary excerpts are explicitly labeled. Any detail not directly observable from retrieved sources is marked `[unverified]` and cataloged in [Section 6: Unverified Gaps Log](#6-unverified-gaps-log). Line numbers are omitted unless directly verified from raw uncompacted source.

---

## 1. Executive Summary & Source Index

### Key Cross-Cutting Takeaways
1. **Default gesture timing baselines (modern AOSP `main`)**: `TAP_TIMEOUT = 100 ms`, `PRESSED_STATE_DURATION = 64 ms`, `DOUBLE_TAP_MIN_TIME = 40 ms` (`@hide`), `DOUBLE_TAP_TIMEOUT = 300 ms`, `DEFAULT_MULTI_PRESS_TIMEOUT = 300 ms`, `DEFAULT_LONG_PRESS_TIMEOUT = 400 ms` (historical progression: `1000 ms` in Android 1.0 → `500 ms` → `400 ms` in `SettingsProvider` commit `71f85e9` on 2016-07-20), `JUMP_TAP_TIMEOUT = 500 ms`, `HOVER_TAP_TIMEOUT = 150 ms` (`@hide`), `HOVER_TOOLTIP_SHOW_TIMEOUT = 500 ms`.
2. **Default spatial slop baselines (modern AOSP `main`)**: `TOUCH_SLOP = 8 dp`, `DOUBLE_TAP_TOUCH_SLOP = 8 dp` (`= mTouchSlop`), `PAGING_TOUCH_SLOP = 16 dp` (`= mTouchSlop * 2`), `DOUBLE_TAP_SLOP = 100 dp` (subject to 1.5× `XLARGE` scaling!), `WINDOW_TOUCH_SLOP = 16 dp` (1.5× `XLARGE`), `EDGE_SLOP = 12 dp` (1.5× `XLARGE`), `HANDWRITING_SLOP = 2 dp` (API 34), `HANDWRITING_GESTURE_LINE_MARGIN = 16 dp` (API 34), hover slop `= 4 dp` (`TOUCH_SLOP / 2`, API 28), `HOVER_TAP_SLOP = 20 px` (raw pixels, `@hide`), `config_minScalingSpan = 27 mm` (physical millimeters via `metrics.xdpi * (1.0f / 25.4f)`).
3. **Asymmetric `XLARGE` scaling trap**: In `ViewConfiguration(Context)`, `SCREENLAYOUT_SIZE_XLARGE` applies a `1.5f` multiplier (`sizeAndDensity = density * 1.5f`) to six hardcoded constants (`mEdgeSlop`, `mFadingEdgeLength`, `mDoubleTapSlop`, `mWindowTouchSlop`, `mOverscrollDistance`, `mOverflingDistance`), whereas resource-backed values (`mTouchSlop`, `mHandwritingSlop`, `mHoverSlop`, `mMinScalingSpan`, fling velocities) use `Resources.getDimensionPixelSize()` directly without the `1.5f` multiplier.
4. **`GestureDetector` legacy vs. modern `LONG_PRESS` scheduling**: Older AOSP (verified at commit `56a2301`) scheduled `LONG_PRESS` at `downTime + TAP_TIMEOUT + LONGPRESS_TIMEOUT` (effectively `600 ms` = `100 + 500 ms` using a stale cached static field). Modern AOSP schedules `LONG_PRESS` at `downTime + ViewConfiguration.getLongPressTimeout()` (`400 ms` default, dynamically reflecting `Settings.Secure.LONG_PRESS_TIMEOUT`).
5. **`ScaleGestureDetector` dead touch-history remnant**: `addTouchHistory()`, `clearTouchHistory()`, and `mTouchMinMajor` (`config_minScalingTouchMajor = 48dp`) are completely removed in modern AOSP `main`, though the constant `TOUCH_STABILIZE_TIME = 128` (ms) remains declared as unused dead code alongside the `config_minScalingTouchMajor` XML dimen.
6. **`MotionEvent.FLAG_CANCELED` gap**: Introduced in API 33 (Android 13) for palm rejection on `ACTION_POINTER_UP` and `ACTION_CANCEL`, `FLAG_CANCELED` is not checked inside `GestureDetector.java` on `refs/heads/main`.
7. **Jetpack Compose divergences**: Compose delegates most timing/slop values to Android's `ViewConfiguration` via `AndroidViewConfiguration`, adds a `48.dp × 48.dp` `minimumTouchTargetSize` expansion outside layout bounds, scales drag slop for `PointerType.Mouse` by a hardcoded `mouseToTouchSlopRatio = 0.125` (verified from `1.6.10-rc01`), and gates `detectTransformGestures` with a unified `touchSlop` check across pan, zoom (`|1 - zoom| * centroidSize`), and rotation arc length (`|rotation * π * centroidSize / 180|`) rather than a physical `27 mm` minimum span.

### Primary & Secondary Source Index

| # | Source Type | Resource / Commit | Pinned Blob / Version | Full URL |
|---|---|---|---|---|
| 1 | AOSP Source | `ViewConfiguration.java` | `refs/heads/main`, `blob: 9e97a8eb58aa99eef967f991367655bc2e6b6f2e` | https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/java/android/view/ViewConfiguration.java |
| 2 | AOSP Source | `ViewConfiguration.java` (`master` alias) | `refs/heads/master` | https://android.googlesource.com/platform/frameworks/base/+/master/core/java/android/view/ViewConfiguration.java |
| 3 | AOSP Source | `GestureDetector.java` (modern) | `refs/heads/main` / `master`, `blob: 4837ee5a797ce075a7741292b01f376ab9b82cfe` | https://android.googlesource.com/platform/frameworks/base/+/refs/heads/master/core/java/android/view/GestureDetector.java |
| 4 | AOSP Source | `GestureDetector.java` (legacy) | commit `56a2301`, `blob: 9ddb32e9b2aadead419e5bdb055a233a28d18851` | https://android.googlesource.com/platform/frameworks/base/+/56a2301/core/java/android/view/GestureDetector.java |
| 5 | AOSP Source | `ScaleGestureDetector.java` | `refs/heads/main`, `blob: 80ae3c3d4e7306dae4e16e20fd87a5dfd32d75cc` | https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/ScaleGestureDetector.java |
| 6 | AOSP Commit | `def_long_press_timeout_millis` 500 → 400 ms | `71f85e91941029cb554cc4a0dc2b0e8d17b3c478` (2016-07-20, Bug `30159825`) | https://android.googlesource.com/platform/frameworks/base/+/71f85e9%5E%21/ |
| 7 | AOSP Commit | `DEFAULT_MULTI_PRESS_TIMEOUT = 300` | `96e9cc5700c63c872f29f488129daf34f95292d2` (2016-08-03, Bug `28027764`) | https://android.googlesource.com/platform/frameworks/base/+/96e9cc5%5E%21/ |
| 8 | AOSP Source | `core/res/res/values/config.xml` (snippets) | `HEAD` (also `android16-release`, `android16-qpr2-release`) | https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml |
| 9 | AOSP Source | `packages/apps/Settings/res/values/arrays.xml` (snippet) | `master` | https://android.googlesource.com/platform/packages/apps/Settings/+/master/res/values/arrays.xml |
| 10 | AOSP Source | `TypedValue.java` (`INCHES_PER_MM` snippet) | `master` | https://android.googlesource.com/platform/frameworks/base/+/master/core/java/android/util/TypedValue.java |
| 11 | SDK Mirror | `TypedValue.java` (full file) | API 28 (`AndroidSDKSources`) | https://github.com/AndroidSDKSources/android-sdk-sources-for-api-level-28/blob/master/android/util/TypedValue.java |
| 12 | SDK Mirror | `ViewConfiguration.html` (API 1–14) | Android 4.2 r1 SDK docs | https://stuff.mit.edu/afs/sipb/project/android/docs/reference/android/view/ViewConfiguration.html |
| 13 | SDK Mirror | `ActionMode.html` (API 23 `DEFAULT_HIDE_DURATION`) | Android SDK docs mirror | https://iut-fbleau.fr/docs/android/reference/android/view/ActionMode.html |
| 14 | Official Diff | API 26 `android.view` package diff | 25 → 26 (2017-06-01) | https://developer.android.com/sdk/api_diff/26/changes/pkg_android.view |
| 15 | Official Diff | API 28 `ViewConfiguration` diff | 27 → 28 | https://developer.android.com/sdk/api_diff/28/changes/android.view.ViewConfiguration |
| 16 | Official Diff | API 29 `ViewConfiguration` diff | 28 → 29 | https://developer.android.com/sdk/api_diff/29/changes/android.view.ViewConfiguration |
| 17 | Official Diff | API 29 `MotionEvent` diff | 28 → 29 | https://developer.android.com/sdk/api_diff/29/changes/android.view.MotionEvent |
| 18 | Official Diff | API 30 `ViewConfiguration` diff | 29 → 30 | https://developer.android.com/sdk/api_diff/30/changes/android.view.ViewConfiguration |
| 19 | Official Diff | API 31 `android.view` package diff | 30 → 31 (2021-07-06) | https://developer.android.com/sdk/api_diff/31/changes/pkg_android.view |
| 20 | Official Diff | API 34 `ViewConfiguration` diff | 33 → 34 | https://developer.android.com/sdk/api_diff/34/changes/android.view.ViewConfiguration |
| 21 | Official Diff | API 36.1 `ViewConfiguration` diff | 36 → 36.1 | https://developer.android.com/sdk/api_diff/36.1/changes/android.view.ViewConfiguration |
| 22 | Official Diff | API 37 `ViewConfiguration` diff | 36.1 → 37 | https://developer.android.com/sdk/api_diff/37/changes/android.view.ViewConfiguration |
| 23 | Official Diff | API 37.1 / `c-1-beta5` `ViewConfiguration` diff (snippet) | 37 → 37.1 (2026-06-29) | https://developer.android.com/sdk/api_diff/37.1/changes/android.view.ViewConfiguration |
| 24 | Official Docs | Stylus palm rejection (`MotionEvent.FLAG_CANCELED`) | Android 13 / API 33+ | https://developer.android.com/develop/adaptive-apps/cookbook/stylus-palm-rejection |
| 25 | Official Docs | Non-SDK interface restrictions (Android 10 & 12) | API 29 & API 31 | https://developer.android.com/about/versions/10/non-sdk-q , https://developer.android.com/about/versions/12/non-sdk-12 |
| 26 | Official Docs | `GestureDetector.SimpleOnGestureListener` (`onContextClick`) | API 23+ | https://developer.android.com/reference/android/view/GestureDetector.SimpleOnGestureListener |
| 27 | Official Docs | Compose: Understand gestures / Pointer input / Multi-touch | Nov 2026 | https://developer.android.com/develop/ui/compose/touch-input/pointer-input/understand-gestures |
| 28 | Secondary Docs | Composables.com API refs (`AndroidViewConfiguration`, `detectTapGestures`, `detectTransformGestures`, `detectDragGestures`, `AwaitPointerEventScope`) | Nov–Dec 2026 | https://composables.com/jetpack-compose/androidx.compose.ui/ui/classes/AndroidViewConfiguration/api , https://composables.com/jetpack-compose/androidx.compose.foundation/foundation/functions/detectTapGestures/api , https://composables.com/jetpack-compose/androidx.compose.foundation/foundation/functions/detectTransformGestures/api , https://composables.com/jetpack-compose/androidx.compose.foundation/foundation/functions/detectDragGestures/api , https://composables.com/jetpack-compose/androidx.compose.ui/ui/interfaces/AwaitPointerEventScope/api |
| 29 | Historical / Forum | Dianne Hackborn (`hackbod`) on Android 1.0 `1000 ms` long-press | 2009-12-18 | https://stackoverflow.com/questions/1930895/how-long-is-the-event-onlongpress-in-the-android |
| 30 | Secondary Source | `DragGestureDetectorKt.pointerSlop` (`mouseToTouchSlopRatio = 0.125`) | `foundation-desktop-1.6.10-rc01` (2024-05) | https://slack-chats.kotlinlang.org/t/18792932/hello-is-it-posdible-to-configure-clicks-better-globaly-such |
| 31 | Secondary Source | `TapGestureDetector.kt` `awaitSecondDown` excerpt | 2026-09-01 | https://stackoverflow.com/questions/79999906/compose-testing-click-registration-fails-when-doubleclick-is-present |
| 32 | Secondary Source | `TransformGestureDetector.kt` `detectTransformGestures` excerpt | 2021-08 / 2022-07 | https://stackoverflow.com/questions/68686117/how-to-detect-the-end-of-transform-gesture-in-jetpack-compose |
| 33 | Secondary Source | `ViewConfiguration.minimumTouchTargetSize = DpSize(48.dp, 48.dp)` | 2023-05 / 2024-01 | https://slack-chats.kotlinlang.org/t/12062901/is-it-expected-that-button-touch-target-zone-is-not-constrai , https://jcodingcraft.tistory.com/15 |

*(33 cataloged source entries covering 39 unique URLs in the index table, plus 3 additional inline-cited URLs: 42 unique verified URLs total.)*

---

## 2. `ViewConfiguration.java` & `core/res/res/values/config.xml`

All fallback static constants below were verified directly from [`ViewConfiguration.java`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/java/android/view/ViewConfiguration.java) (`refs/heads/main`, `blob: 9e97a8eb58aa99eef967f991367655bc2e6b6f2e`). XML defaults come from [`core/res/res/values/config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml) (`HEAD`).

### 2.1 Master Constant & Resource Table

#### A. Timing Constants (milliseconds)

| Java Constant | Default Value | Unit | Resource / `Settings` Backing | Getter Method(s) | Visibility & API Level | Notes / Historical Changes |
|---|---:|---|---|---|---|---|
| `PRESSED_STATE_DURATION` | `64` | ms | None | `getPressedStateDuration()` | Public, API 1 ([docs](https://stuff.mit.edu/afs/sipb/project/android/docs/reference/android/view/ViewConfiguration.html)) | Duration child view stays pressed before unpressing after tap |
| `DEFAULT_LONG_PRESS_TIMEOUT` | `400` | ms | `Settings.Secure.LONG_PRESS_TIMEOUT` via `AppGlobals.getIntCoreSetting(...)` | `getLongPressTimeout()` (static); `getLongPressTimeoutMillis()` (instance) | Constant `public static final` (`@hide`); `getLongPressTimeout()` API 1 ([docs](https://stuff.mit.edu/afs/sipb/project/android/docs/reference/android/view/ViewConfiguration.html)); instance getter API 36.1/37 ([diff 36.1](https://developer.android.com/sdk/api_diff/36.1/changes/android.view.ViewConfiguration), [diff 37](https://developer.android.com/sdk/api_diff/37/changes/android.view.ViewConfiguration)) | Was `1000 ms` in Android 1.0 → `500 ms` → `400 ms`; see [§2.3](#23-historical-evolution-of-default_long_press_timeout) |
| `DEFAULT_MULTI_PRESS_TIMEOUT` | `300` | ms | `Settings.Secure.MULTI_PRESS_TIMEOUT` | `getMultiPressTimeout()` (static); `getMultiPressTimeoutMillis()` (instance) | Added `@hide` in commit [`96e9cc5`](https://android.googlesource.com/platform/frameworks/base/+/96e9cc5%5E%21/) (2016-08-03, Bug `28027764`); exposed publicly in API 31 `[unverified method-level diff]` (class changed in [API 31 `pkg_android.view`](https://developer.android.com/sdk/api_diff/31/changes/pkg_android.view)); instance getter API 36.1/37 | Default max gap between first tap's up and second tap's down for accessibility/multi-press |
| `DEFAULT_KEY_REPEAT_TIMEOUT_MS` | `DEFAULT_LONG_PRESS_TIMEOUT` (`400`) | ms | `Settings.Secure.KEY_REPEAT_TIMEOUT_MS` | `getKeyRepeatTimeout()` | Public, API 12 ([docs](https://stuff.mit.edu/afs/sipb/project/android/docs/reference/android/view/ViewConfiguration.html)) | Inherits default `400 ms` |
| `DEFAULT_KEY_REPEAT_DELAY_MS` | `50` | ms | `Settings.Secure.KEY_REPEAT_DELAY_MS` | `getKeyRepeatDelay()` | Public, API 12 ([docs](https://stuff.mit.edu/afs/sipb/project/android/docs/reference/android/view/ViewConfiguration.html)) | Successive key repeat interval |
| `TAP_TIMEOUT` | `100` | ms | None | `getTapTimeout()` (static); `getTapTimeoutMillis()` (instance) | Public, API 1 ([docs](https://stuff.mit.edu/afs/sipb/project/android/docs/reference/android/view/ViewConfiguration.html)); instance getter API 36.1/37 | Time before `ACTION_DOWN` shows pressed/tap feedback (`SHOW_PRESS`) |
| `JUMP_TAP_TIMEOUT` | `500` | ms | None | `getJumpTapTimeout()` | Public, API 1 ([docs](https://stuff.mit.edu/afs/sipb/project/android/docs/reference/android/view/ViewConfiguration.html)) | Duration user must keep finger still for a "jump tap" |
| `DOUBLE_TAP_TIMEOUT` | `300` | ms | None | `getDoubleTapTimeout()` (static); `getDoubleTapTimeoutMillis()` (instance) | Public, API 3 ([docs](https://stuff.mit.edu/afs/sipb/project/android/docs/reference/android/view/ViewConfiguration.html)); instance getter API 36.1/37 | Max interval between first tap UP and second tap DOWN in `GestureDetector` |
| `DOUBLE_TAP_MIN_TIME` | `40` | ms | None | `getDoubleTapMinTime()` | `@hide @UnsupportedAppUsage` ([non-sdk-q](https://developer.android.com/about/versions/10/non-sdk-q)) | Min interval between first tap UP and second tap DOWN (debounce accidental bounce) |
| `HOVER_TAP_TIMEOUT` | `150` | ms | None | `getHoverTapTimeout()` | `@hide` | Max time to consider a hover gesture a tap |
| `ZOOM_CONTROLS_TIMEOUT` | `3000` | ms | None | `getZoomControlsTimeout()` | Public, API 1 ([docs](https://stuff.mit.edu/afs/sipb/project/android/docs/reference/android/view/ViewConfiguration.html)) | Time before legacy zoom controls auto-fade |
| `SCROLL_BAR_FADE_DURATION` | `250` | ms | None | `getScrollBarFadeDuration()` | Public, API 5 ([docs](https://stuff.mit.edu/afs/sipb/project/android/docs/reference/android/view/ViewConfiguration.html)) | Scrollbar fade animation duration |
| `SCROLL_BAR_DEFAULT_DELAY` | `300` | ms | None | `getScrollDefaultDelay()` | Public, API 5 ([docs](https://stuff.mit.edu/afs/sipb/project/android/docs/reference/android/view/ViewConfiguration.html)) | Delay before fading scrollbars |
| `GLOBAL_ACTIONS_KEY_TIMEOUT` | `500` | ms | `R.integer.config_globalActionsKeyTimeout` (`[unverified XML default]`) | `getGlobalActionKeyTimeout()` (deprecated); `getDeviceGlobalActionKeyTimeout()` | API 1 (`@Deprecated`); device getter `@hide @TestApi` | Power-key global actions hold duration |
| `SCREENSHOT_CHORD_KEY_TIMEOUT` | `0` | ms | `R.integer.config_screenshotChordKeyTimeout` (`[unverified XML default]`) | `getScreenshotChordKeyTimeout()` | `@hide` | Screenshot key chord delay |
| `A11Y_SHORTCUT_KEY_TIMEOUT` | `3000` | ms | None | `getAccessibilityShortcutKeyTimeout()` | `@hide` | Initial volume-key accessibility shortcut hold |
| `A11Y_SHORTCUT_KEY_TIMEOUT_AFTER_CONFIRMATION` | `1000` | ms | None | `getAccessibilityShortcutKeyTimeoutAfterConfirmation()` | `@hide` | Shorter hold after user confirms shortcut |
| `ACTION_MODE_HIDE_DURATION_DEFAULT` | `2000` | ms | None | `getDefaultActionModeHideDuration()` | Public; referenced by `ActionMode.DEFAULT_HIDE_DURATION` added in API 23 ([ActionMode mirror](https://iut-fbleau.fr/docs/android/reference/android/view/ActionMode.html)); `[unverified method-level ViewConfiguration diff]` | Floating toolbar default temporary hide time |
| `SEND_RECURRING_ACCESSIBILITY_EVENTS_INTERVAL_MILLIS` | `100` | ms | None | `getSendRecurringAccessibilityEventsInterval()` | `@hide` | Throttle interval for recurring a11y events |
| `LONG_PRESS_TOOLTIP_HIDE_TIMEOUT` | `1500` | ms | None | `getLongPressTooltipHideTimeout()` | Visibility `@hide`/public `[unverified]` (tail of file truncated) | Duration tooltip stays visible after long-press release |
| `HOVER_TOOLTIP_SHOW_TIMEOUT` | `500` | ms | None | `getHoverTooltipShowTimeout()` | Visibility `@hide`/public `[unverified]` (tail of file truncated) | Hover dwell time before showing tooltip |
| `HOVER_TOOLTIP_HIDE_TIMEOUT` | `15000` | ms | None | `[unverified exact getter signature]` | `[unverified]` | Mouse inactivity hide delay (normal mode, when `SYSTEM_UI_FLAG_LOW_PROFILE` is not set) |
| `HOVER_TOOLTIP_HIDE_SHORT_TIMEOUT` | `3000` | ms | None | `[unverified exact getter signature]` | `[unverified]` | Mouse inactivity hide delay (`SYSTEM_UI_FLAG_LOW_PROFILE` set) |
| `SMART_SELECTION_INITIALIZED_TIMEOUT_IN_MILLISECOND` | `200` | ms | None | `getSmartSelectionInitializedTimeout()` | `@hide` (check tail) | Smart text selection timeout when `TextClassifier` is ready |
| `SMART_SELECTION_INITIALIZING_TIMEOUT_IN_MILLISECOND` | `500` | ms | None | `[unverified exact getter signature]` | `[unverified]` | Smart text selection timeout during initialization |

#### B. Spatial Slop, Target & Dimension Constants

| Java Constant | Fallback Value | Unit | `config.xml` Resource & Verified Default | Scaling Formula in `ViewConfiguration(Context)` | Getter Method(s) & API Level |
|---|---:|---|---|---|---|
| `TOUCH_SLOP` | `8` | dp | `R.dimen.config_viewConfigurationTouchSlop` = **`8dp`** ([`config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml)) | `res.getDimensionPixelSize(...)` (no 1.5× `XLARGE`) | `getTouchSlop()` (API 1, deprecated API 3); `getScaledTouchSlop()` (API 3) |
| `DOUBLE_TAP_TOUCH_SLOP` | `TOUCH_SLOP` (`8`) | dp | Derived from `mTouchSlop` | `mDoubleTapTouchSlop = mTouchSlop` | `getScaledDoubleTapTouchSlop()` (`@hide @UnsupportedAppUsage`) |
| `PAGING_TOUCH_SLOP` | `TOUCH_SLOP * 2` (`16`) | dp | Derived from `mTouchSlop` | `mPagingTouchSlop = mTouchSlop * 2` | `getScaledPagingTouchSlop()` (API 8) |
| `DOUBLE_TAP_SLOP` | `100` | dp | None (hardcoded in Java) | `(int) (sizeAndDensity * DOUBLE_TAP_SLOP + 0.5f)` (**1.5× on `XLARGE`**) | `getDoubleTapSlop()` (`@Deprecated @hide @UnsupportedAppUsage`); `getScaledDoubleTapSlop()` (API 3) |
| `WINDOW_TOUCH_SLOP` | `16` | dp | None (hardcoded in Java) | `(int) (sizeAndDensity * WINDOW_TOUCH_SLOP + 0.5f)` (**1.5× on `XLARGE`**) | `getWindowTouchSlop()` (API 1, deprecated API 3); `getScaledWindowTouchSlop()` (API 3) |
| `EDGE_SLOP` | `12` | dp | None (hardcoded in Java) | `(int) (sizeAndDensity * EDGE_SLOP + 0.5f)` (**1.5× on `XLARGE`**) | `getEdgeSlop()` (API 1, deprecated API 3); `getScaledEdgeSlop()` (API 3) |
| *(field `mHoverSlop`)* | `TOUCH_SLOP / 2` (`4`) | dp | `R.dimen.config_viewConfigurationHoverSlop` = **`4dp`** ([`config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml)) | `res.getDimensionPixelSize(...)` (no 1.5× `XLARGE`) | `getScaledHoverSlop()` (API 28, [diff 28](https://developer.android.com/sdk/api_diff/28/changes/android.view.ViewConfiguration)) |
| `HOVER_TAP_SLOP` | `20` | **px** | None (Javadoc explicitly states *pixels*, not dp!) | Unscaled raw `int` (`20 px`) | `getHoverTapSlop()` (`@hide @UnsupportedAppUsage(maxTargetSdk = R, trackingBug = 170729553)`, [non-sdk-12](https://developer.android.com/about/versions/12/non-sdk-12)) |
| `HANDWRITING_SLOP` | `2` | dp | `R.dimen.config_viewConfigurationHandwritingSlop` = **`2dp`** ([`config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml)) | `res.getDimensionPixelSize(...)` (no 1.5× `XLARGE`) | `getScaledHandwritingSlop()` (API 34, [diff 34](https://developer.android.com/sdk/api_diff/34/changes/android.view.ViewConfiguration)) |
| `HANDWRITING_GESTURE_LINE_MARGIN` | `16` | dp | `R.dimen.config_viewConfigurationHandwritingGestureLineMargin` (`[unverified XML text]`) | `res.getDimensionPixelSize(...)` (no 1.5× `XLARGE`) | `getScaledHandwritingGestureLineMargin()` (API 34, [diff 34](https://developer.android.com/sdk/api_diff/34/changes/android.view.ViewConfiguration)) |
| *(field `mMinScalingSpan`)* | N/A (throws `IllegalStateException` if constructed without `Context`) | **mm** | `R.dimen.config_minScalingSpan` = **`27mm`** ([`config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml)) | `res.getDimensionPixelSize(...)` → `COMPLEX_UNIT_MM` (`27 * xdpi / 25.4`) | `getScaledMinimumScalingSpan()` (API 29, [diff 29](https://developer.android.com/sdk/api_diff/29/changes/android.view.ViewConfiguration)) |
| *(unused in `ScaleGestureDetector` `main`)* | N/A | dp | `R.dimen.config_minScalingTouchMajor` = **`48dp`** ([`config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml)) | Formerly used by removed `mTouchMinMajor` | None on `ViewConfiguration` |
| `MIN_SCROLLBAR_TOUCH_TARGET` | `48` | dp | `R.dimen.config_minScrollbarTouchTarget` = **`48dp`** ([`config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml)) | `res.getDimensionPixelSize(...)` | `getScaledMinScrollbarTouchTarget()` (`@hide`) |
| `SCROLL_BAR_SIZE` | `4` | dp | `R.dimen.config_scrollbarSize` = **`4dp`** ([`config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml)) | `res.getDimensionPixelSize(...)` | `getScrollBarSize()` (API 1, deprecated API 3); `getScaledScrollBarSize()` (API 3) |
| `FADING_EDGE_LENGTH` | `12` | dp | None (hardcoded in Java) | `(int) (sizeAndDensity * FADING_EDGE_LENGTH + 0.5f)` (**1.5× on `XLARGE`**) | `getFadingEdgeLength()` (API 1, deprecated API 3); `getScaledFadingEdgeLength()` (API 3) |
| `OVERSCROLL_DISTANCE` | `0` | dp | None (hardcoded in Java) | `(int) (sizeAndDensity * OVERSCROLL_DISTANCE + 0.5f)` (**1.5× on `XLARGE`**) | `getScaledOverscrollDistance()` (API 9) |
| `OVERFLING_DISTANCE` | `6` | dp | None (hardcoded in Java) | `(int) (sizeAndDensity * OVERFLING_DISTANCE + 0.5f)` (**1.5× on `XLARGE`**) | `getScaledOverflingDistance()` (API 9) |
| `HORIZONTAL_SCROLL_FACTOR` | `64` | dp / axis | `R.dimen.config_horizontalScrollFactor` = **`64dp`** ([`config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml)) | `res.getDimensionPixelSize(...)` | `getScaledHorizontalScrollFactor()` (public; class changed in [API 26 `pkg_android.view`](https://developer.android.com/sdk/api_diff/26/changes/pkg_android.view), `[unverified method-level diff]`) |
| `VERTICAL_SCROLL_FACTOR` | `64` | dp / axis | `R.dimen.config_verticalScrollFactor` = **`64dp`** ([`config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml)) | `res.getDimensionPixelSize(...)` | `getScaledVerticalScrollFactor()` (public; class changed in [API 26 `pkg_android.view`](https://developer.android.com/sdk/api_diff/26/changes/pkg_android.view), `[unverified method-level diff]`) |

#### C. Velocity, Friction & Gesture Classification Constants

| Java Constant | Fallback Value | Unit | `config.xml` Resource & Verified Default | Getter Method(s) & API Level | Notes |
|---|---:|---|---|---|---|
| `MINIMUM_FLING_VELOCITY` | `50` | dp/s | `R.dimen.config_viewMinFlingVelocity` = **`50dp`** ([`config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml)) | `getMinimumFlingVelocity()` (API 1, deprecated API 3); `getScaledMinimumFlingVelocity()` (API 3); `getScaledMinimumFlingVelocity(int inputDeviceId, int axis, int source)` (API 34, [diff 34](https://developer.android.com/sdk/api_diff/34/changes/android.view.ViewConfiguration)) | 3-arg overload returns `NO_FLING_MIN_VELOCITY` on invalid device/axis/source, rotary velocity for `SOURCE_ROTARY_ENCODER`, else `mMinimumFlingVelocity` |
| `MAXIMUM_FLING_VELOCITY` | `8000` | dp/s | `R.dimen.config_viewMaxFlingVelocity` = **`8000dp`** ([`config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml)) | `getMaximumFlingVelocity()` (API 4, deprecated API 4); `getScaledMaximumFlingVelocity()` (API 4); `getScaledMaximumFlingVelocity(int inputDeviceId, int axis, int source)` (API 34, [diff 34](https://developer.android.com/sdk/api_diff/34/changes/android.view.ViewConfiguration)) | 3-arg overload returns `NO_FLING_MAX_VELOCITY` on invalid device/axis/source, rotary velocity for `SOURCE_ROTARY_ENCODER`, else `mMaximumFlingVelocity` |
| *(rotary encoder min/max)* | `-1` (disabled) | dp/s | `R.dimen.config_viewMinRotaryEncoderFlingVelocity` = **`-1dp`**, `R.dimen.config_viewMaxRotaryEncoderFlingVelocity` = **`-1dp`** ([`config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml)) | Returned by API 34 3-arg velocity getters when `source == SOURCE_ROTARY_ENCODER` | If either resolved pixel value `< 0`, both are set to `NO_FLING_MIN_VELOCITY` / `NO_FLING_MAX_VELOCITY` (Wear OS overlays override with positive values) |
| `NO_FLING_MIN_VELOCITY` | `Integer.MAX_VALUE` | px/s | None | `@hide` sentinel | Returned when fling is unsupported for given `(inputDeviceId, axis, source)` |
| `NO_FLING_MAX_VELOCITY` | `Integer.MIN_VALUE` | px/s | None | `@hide` sentinel | Returned when fling is unsupported for given `(inputDeviceId, axis, source)` |
| `NO_HAPTIC_SCROLL_TICK_INTERVAL` | `Integer.MAX_VALUE` | px | `config_rotaryEncoderAxisScrollTickInterval` (`[unverified XML default]`) | `@hide` sentinel | Also reads `config_viewRotaryEncoderHapticScrollFedbackEnabled` (*note spelling typo `Fedback` in AOSP*), `config_viewBasedRotaryEncoderHapticsEnabled`, and `config_viewTouchScreenHapticScrollFeedbackEnabled` (gated on `Flags.enableScrollFeedbackForTouch()`) |
| `SCROLL_FRICTION` | `0.015f` | dimensionless float | None (`@UnsupportedAppUsage`) | `getScrollFriction()` (API 1); `getScrollFrictionAmount()` (instance, API 36.1/37) | Coefficient of friction used by `Scroller` / `OverScroller` |
| `AMBIGUOUS_GESTURE_MULTIPLIER` | `2f` | float multiplier | `<item name="config_ambiguousGestureMultiplier" format="float" type="dimen">` (`[unverified inner XML text]`, [config.xml snippet](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml)) | `getAmbiguousGestureMultiplier()` (**added API 29, deprecated API 30!**); **`getScaledAmbiguousGestureMultiplier()`** (instance, **added API 30**, [diff 29](https://developer.android.com/sdk/api_diff/29/changes/android.view.ViewConfiguration), [diff 30](https://developer.android.com/sdk/api_diff/30/changes/android.view.ViewConfiguration)) | Clamped via `Math.max(1.0f, multiplierValue.getFloat())`. **No deep-press multiplier exists** in `ViewConfiguration.java` — deep press triggers `LONG_PRESS` immediately in `GestureDetector` |

#### D. Recent Device-Aware Instance Methods (API 36.1 / 37 / 37.1)
Verified from official API diffs ([API 36.1](https://developer.android.com/sdk/api_diff/36.1/changes/android.view.ViewConfiguration), [API 37](https://developer.android.com/sdk/api_diff/37/changes/android.view.ViewConfiguration), [API 37.1](https://developer.android.com/sdk/api_diff/37.1/changes/android.view.ViewConfiguration)):
- **API 36.1 / 37** added instance equivalents for static timing/friction getters to support multi-device / virtual-display configurations:
  - `getDoubleTapTimeoutMillis()`
  - `getLongPressTimeoutMillis()`
  - `getMultiPressTimeoutMillis()`
  - `getScrollFrictionAmount()`
  - `getTapTimeoutMillis()`
  - `getTextCursorBlinkIntervalMillis()`
- **API 37.1 / `c-1-beta5` preview** (2026-06-29 snippet) added `int getFocusTraversalThreshold(int, int, int)`.

---

### 2.2 Density, `XLARGE`, Caching & Physical-Unit (`COMPLEX_UNIT_MM`) Scaling

1. **Per-density caching & `@UiContext` enforcement** ([`ViewConfiguration.java`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/java/android/view/ViewConfiguration.java)):
   - `ViewConfiguration.get(Context)` caches instances in `sConfigurations` (`SparseArray<ViewConfiguration>(2)`) keyed by `getDisplayDensity(context)`.
   - Requires a `@UiContext`, enforced via `StrictMode.assertConfigurationContext`.

2. **The `SCREENLAYOUT_SIZE_XLARGE` 1.5× multiplier** ([`ViewConfiguration.java`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/java/android/view/ViewConfiguration.java)):
   ```java
   if (config.isLayoutSizeAtLeast(Configuration.SCREENLAYOUT_SIZE_XLARGE)) {
       sizeAndDensity = density * 1.5f;
   } else {
       sizeAndDensity = density;
   }
   ```
   - Formula used for non-resource hardcoded fields: `(int) (sizeAndDensity * CONST + 0.5f)`.
   - On an `XLARGE` tablet at `xhdpi` (`density = 2.0`), `DOUBLE_TAP_SLOP` (`100 dp`) resolves to **`(int)(2.0 * 1.5 * 100 + 0.5f) = 300 px` (150 dp)**, whereas `TOUCH_SLOP` (`8 dp`, read via `getDimensionPixelSize`) stays **`16 px` (8 dp)** unless overridden by an OEM resource overlay.

3. **`Resources.getDimensionPixelSize()` → `TypedValue.complexToDimensionPixelSize()`** (verbatim from API 28 SDK mirror [`TypedValue.java`](https://github.com/AndroidSDKSources/android-sdk-sources-for-api-level-28/blob/master/android/util/TypedValue.java)):
   ```java
   public static int complexToDimensionPixelSize(int data, DisplayMetrics metrics) {
       final float value = complexToFloat(data);
       final float f = applyDimension(
               (data >> COMPLEX_UNIT_SHIFT) & COMPLEX_UNIT_MASK,
               value,
               metrics);
       final int res = (int) ((f >= 0) ? (f + 0.5f) : (f - 0.5f));
       if (res != 0) return res;
       if (value == 0) return 0;
       if (value > 0) return 1;
       return -1;
   }
   ```
   Two subtle consequences compared to `(int) (density * dp + 0.5f)`:
   - **Symmetric rounding away from zero**: negative values like `-1dp` (`config_viewMinRotaryEncoderFlingVelocity`) use `f - 0.5f`, preserving their negative sign so `ViewConfiguration(Context)` reliably detects `< 0` as "rotary fling disabled".
   - **Minimum ±1 px clamp**: any non-zero XML dimension whose scaled float lies in `(-0.5, 0.5)` rounds to `±1 px` instead of `0 px`.

4. **Physical millimeter conversion (`COMPLEX_UNIT_MM`)** (verified in [`TypedValue.java` `master`](https://android.googlesource.com/platform/frameworks/base/+/master/core/java/android/util/TypedValue.java) snippet and API 28 [`TypedValue.java`](https://github.com/AndroidSDKSources/android-sdk-sources-for-api-level-28/blob/master/android/util/TypedValue.java)):
   ```java
   // In AOSP master:
   private static final float INCHES_PER_MM = (1.0f / 25.4f);
   case COMPLEX_UNIT_MM:
       return value * metrics.xdpi * INCHES_PER_MM;

   // In API 28 (mathematically identical):
   case COMPLEX_UNIT_MM:
       return value * metrics.xdpi * (1.0f / 25.4f);
   ```
   - **OEM pitfall**: `config_minScalingSpan` (`27mm`) is scaled by **`metrics.xdpi`** (horizontal physical pixels per inch), NOT `metrics.density` (bucketed logical density) and NOT `metrics.ydpi`. On devices whose panel driver reports an inaccurate `xdpi` (documented widely, e.g. [Nutrient.io Android Dimensions](https://www.nutrient.io/blog/android-dimensions/)), `getScaledMinimumScalingSpan()` silently becomes abnormally small or large.
   - Example reference values for `27mm` at exact true `xdpi`:
     - `160 dpi` (`mdpi`): `27 × 160 / 25.4 ≈ 170 px` (~170 dp)
     - `320 dpi` (`xhdpi`): `27 × 320 / 25.4 ≈ 340 px` (~170 dp)
     - `420 dpi` (typical modern phone): `27 × 420 / 25.4 ≈ 446 px` (~170 dp at `density = 2.625`)
     - `480 dpi` (`xxhdpi`): `27 × 480 / 25.4 ≈ 510 px` (~170 dp)

---

### 2.3 Historical Evolution of `DEFAULT_LONG_PRESS_TIMEOUT`

| Era / Date | Default Value | Where Defined | Source Evidence |
|---|---:|---|---|
| **Android 1.0 (2008)** | `1000 ms` | `ViewConfiguration` | Per Android framework lead Dianne Hackborn (`hackbod`, Dec 18, 2009): *"currently 500ms ... in 1.0 it was 1000ms but changed in a later release"* ([StackOverflow #1930895](https://stackoverflow.com/questions/1930895/how-long-is-the-event-onlongpress-in-the-android)) |
| **Post-1.0 through Android 7.0 (2009–2016)** | `500 ms` | `ViewConfiguration.DEFAULT_LONG_PRESS_TIMEOUT` & `SettingsProvider` `def_long_press_timeout_millis` | Exact commit lowering `1000 → 500` is `[unverified]`; `500 ms` verified as context line in commit [`96e9cc5`](https://android.googlesource.com/platform/frameworks/base/+/96e9cc5%5E%21/) |
| **2016-07-20 (Android 7.1 / N MR1 timeframe)** | **`400 ms`** (in `SettingsProvider`) | `packages/SettingsProvider/res/values/defaults.xml` (`def_long_press_timeout_millis`) | **Commit [`71f85e91941029cb554cc4a0dc2b0e8d17b3c478`](https://android.googlesource.com/platform/frameworks/base/+/71f85e9%5E%21/)** (Dan Sandler, Bug `30159825`, Change-Id `Ifec70e458ce0199b61d36f7504aea02b4a974990`). Bumped `SETTINGS_VERSION` `129 → 130` and ran a database upgrade migrating existing `500` values to `400` while preserving user-customized values (e.g., `1000`, `1500`). |
| **2016-08-03 (temporary mismatch!)** | `400 ms` (Settings DB) vs. `500 ms` (Java fallback) | `ViewConfiguration.java` | Two weeks *after* `71f85e9`, commit [`96e9cc5700c63c872f29f488129daf34f95292d2`](https://android.googlesource.com/platform/frameworks/base/+/96e9cc5%5E%21/) (adding `DEFAULT_MULTI_PRESS_TIMEOUT = 300`, Bug `28027764`) still showed `private static final int DEFAULT_LONG_PRESS_TIMEOUT = 500;` in `ViewConfiguration.java`. |
| **Modern AOSP (`main`)** | **`400 ms`** (both DB & Java fallback) | `public static final int DEFAULT_LONG_PRESS_TIMEOUT = 400;` (`@hide`) | Verified in [`ViewConfiguration.java`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/java/android/view/ViewConfiguration.java). Exact commit changing the Java fallback `500 → 400` and visibility `private → public` is `[unverified]`. |

### 2.4 Accessibility `Settings.Secure.LONG_PRESS_TIMEOUT` Options
From [`packages/apps/Settings/res/values/arrays.xml`](https://android.googlesource.com/platform/packages/apps/Settings/+/master/res/values/arrays.xml) (`long_press_timeout_selector_values`):
- **Short (default)**: **`400 ms`**
- **Medium**: **`1000 ms`**
- **Long**: **`1500 ms`**

Because `ViewConfiguration.getLongPressTimeout()` reads `Settings.Secure.LONG_PRESS_TIMEOUT` dynamically on each call (`AppGlobals.getIntCoreSetting`), modern `GestureDetector` adapts immediately when a user changes **Touch & hold delay** in Accessibility settings (unlike legacy `GestureDetector` which cached `private static final int LONGPRESS_TIMEOUT` at class-load time!).

---

## 3. `GestureDetector.java`

Verified in full against [`frameworks/base/core/java/android/view/GestureDetector.java`](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/master/core/java/android/view/GestureDetector.java) (`refs/heads/master`, `blob: 4837ee5a797ce075a7741292b01f376ab9b82cfe`) and compared against legacy commit [`56a2301`](https://android.googlesource.com/platform/frameworks/base/+/56a2301/core/java/android/view/GestureDetector.java) (`blob: 9ddb32e9b2aadead419e5bdb055a233a28d18851`).

### 3.1 Handler Message Codes & Scheduling Deadlines

| Message Constant | Code | Scheduled On | Modern AOSP Deadline (`blob: 4837ee5a...`) | Legacy AOSP Deadline (commit `56a2301`) | `arg1` Payload |
|---|---:|---|---|---|---|
| `SHOW_PRESS` | `1` | `ACTION_DOWN` | `sendEmptyMessageAtTime(SHOW_PRESS, downTime + TAP_TIMEOUT)` (`+100 ms`) | Same (`downTime + TAP_TIMEOUT`) | `0` |
| `LONG_PRESS` | `2` | `ACTION_DOWN` (if `mIsLongpressEnabled` and not double-tapping) | `sendMessageAtTime(obtainMessage(LONG_PRESS, TOUCH_GESTURE_CLASSIFIED__CLASSIFICATION__LONG_PRESS, 0), downTime + ViewConfiguration.getLongPressTimeout())` (`+400 ms` default) | `downTime + TAP_TIMEOUT + LONGPRESS_TIMEOUT` (`+100 + 500 = +600 ms` using stale static field!) | Telemetry classification (`LONG_PRESS` or `DEEP_PRESS`) |
| `TAP` | `3` | `ACTION_DOWN` (only if `mDoubleTapListener != null` and NOT a double tap) | `sendEmptyMessageDelayed(TAP, DOUBLE_TAP_TIMEOUT)` (`+300 ms` **from wall uptime now**, NOT from `firstDown.downTime` or `firstUp.eventTime`!) | Same | `0` |

> **Historical note**: In modern `GestureDetector.java`, the static field `LONGPRESS_TIMEOUT` is retained purely with `@UnsupportedAppUsage(maxTargetSdk = P)` for legacy reflection compatibility and is **no longer used** when scheduling `LONG_PRESS`. The exact commit that removed `+ TAP_TIMEOUT` is `[unverified]`.

**Static cached timing fields**:
- `TAP_TIMEOUT = ViewConfiguration.getTapTimeout()` (`100 ms`)
- `DOUBLE_TAP_TIMEOUT = ViewConfiguration.getDoubleTapTimeout()` (`300 ms`)
- `DOUBLE_TAP_MIN_TIME = ViewConfiguration.getDoubleTapMinTime()` (`40 ms`)

### 3.2 Complete Internal State Variables

| Field | Type | Default / Reset | Semantics |
|---|---|---|---|
| `mStillDown` | `boolean` | `false` | `true` between `ACTION_DOWN` and `ACTION_UP` / `ACTION_CANCEL`. Untouched by `cancelTaps()`. |
| `mDeferConfirmSingleTap` | `boolean` | `false` | Set `true` when `TAP` timer (`300 ms`) expires while `mStillDown == true`; causes `ACTION_UP` to immediately invoke `onSingleTapConfirmed(ev)`! |
| `mInLongPress` | `boolean` | `false` | Set `true` in `dispatchLongPress()`; suppresses `ACTION_MOVE` scrolling and causes `ACTION_UP` to suppress `onSingleTapUp`/`onFling`. |
| `mInContextClick` | `boolean` | `false` | Set `true` on `ACTION_BUTTON_PRESS` (`BUTTON_STYLUS_PRIMARY` or `BUTTON_SECONDARY`, API 23) when `onContextClick(ev)` is dispatched. |
| `mAlwaysInTapRegion` | `boolean` | `false` | Set `true` on `ACTION_DOWN`; cleared to `false` once squared move distance exceeds `slopSquare` (`mTouchSlopSquare`, scaled by `mAmbiguousGestureMultiplier²` under `AMBIGUOUS_GESTURE`) or on `cancelTaps()`. |
| `mAlwaysInBiggerTapRegion` | `boolean` | `false` | Set `true` on `ACTION_DOWN`; cleared to `false` once squared move distance exceeds `doubleTapSlopSquare` (`mDoubleTapTouchSlopSquare`, **NOT** scaled by `mAmbiguousGestureMultiplier`!) or on `cancelTaps()`. Guards `isConsideredDoubleTap()`. |
| `mIgnoreNextUpEvent` | `boolean` | `false` | Set `true` on `ACTION_BUTTON_RELEASE` following context click so the subsequent `ACTION_UP` doesn't also trigger a tap or fling. |
| `mHasRecordedClassification` | `boolean` | `false` | Ensures `FrameworkStatsLog.TOUCH_GESTURE_CLASSIFIED` is logged at most once per gesture stream. |
| `mIsDoubleTapping` | `boolean` | `false` | `true` during the second tap of a confirmed double-tap sequence (between second `ACTION_DOWN` and second `ACTION_UP`). Routes `MOVE`/`UP` to `onDoubleTapEvent(ev)`. |
| `mIsLongpressEnabled` | `boolean` | `true` | Configurable via `setIsLongpressEnabled(boolean)`. |
| `mCurrentDownEvent` | `MotionEvent` | `null` | Recycled/obtained copy of latest `ACTION_DOWN`. |
| `mCurrentMotionEvent` | `MotionEvent` | `null` | Latest motion event processed. |
| `mPreviousUpEvent` | `MotionEvent` | `null` | Recycled/obtained copy of previous `ACTION_UP` (used by `isConsideredDoubleTap`). |
| `mLastFocusX/Y`, `mDownFocusX/Y` | `float` | `0f` | Focal coordinates for scroll delta (`last - current`) and tap-region radius (`current - down`). Both reset on `ACTION_POINTER_DOWN` and `ACTION_POINTER_UP`. |
| `mVelocityTracker` | `VelocityTracker` | `null` | Obtained on `onTouchEvent` if null; strategy configurable via `mVelocityTrackerStrategy` (default `VELOCITY_TRACKER_STRATEGY_DEFAULT`). Recycled on `ACTION_UP` / `ACTION_CANCEL`. |

### 3.3 State Machine Diagram

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> TapRegion : "ACTION_DOWN (not double-tap)\n[start SHOW_PRESS, LONG_PRESS, TAP]"
    Idle --> DoubleTapping : "ACTION_DOWN & isConsideredDoubleTap()\n[fire onDoubleTap + onDoubleTapEvent]"

    TapRegion --> TapRegion : "SHOW_PRESS @ +100ms\n[fire onShowPress]"
    TapRegion --> TapRegion : "TAP @ +300ms while mStillDown\n[mDeferConfirmSingleTap = true]"
    TapRegion --> LongPress : "LONG_PRESS @ +400ms\n(or +400ms*mult if AMBIGUOUS,\nor immediate if DEEP_PRESS)"
    TapRegion --> Scrolling : "ACTION_MOVE: dist^2 > slopSquare\n[fire onScroll, cancel timers]"
    TapRegion --> MultiTouch : "ACTION_POINTER_DOWN\n[cancelTaps(), reset focus]"
    TapRegion --> Idle : "ACTION_UP\n[fire onSingleTapUp;\nif deferred fire onSingleTapConfirmed;\nelse TAP timer stays pending]"

    MultiTouch --> Scrolling : "ACTION_MOVE: |scroll| >= 1"
    MultiTouch --> MultiTouch : "ACTION_POINTER_UP\n[skip lifted index, dot-prod fling check]"
    MultiTouch --> Idle : "ACTION_UP [fling check]"

    Scrolling --> Scrolling : "ACTION_MOVE: |scrollX|>=1 || |scrollY|>=1\n[fire onScroll]"
    Scrolling --> Idle : "ACTION_UP\n[if |vX|>min || |vY|>min: onFling]"

    LongPress --> Idle : "ACTION_UP [clear mInLongPress, remove TAP]"

    DoubleTapping --> DoubleTapping : "ACTION_MOVE [fire onDoubleTapEvent]"
    DoubleTapping --> Idle : "ACTION_UP [fire onDoubleTapEvent]"

    TapRegion --> Idle : "ACTION_CANCEL [cancel()]"
    Scrolling --> Idle : "ACTION_CANCEL [cancel()]"
    LongPress --> Idle : "ACTION_CANCEL [cancel()]"
    DoubleTapping --> Idle : "ACTION_CANCEL [cancel()]"
    MultiTouch --> Idle : "ACTION_CANCEL [cancel()]"
```

### 3.4 Key Algorithms (Concise Java Logic from Inspected Blob `4837ee5a...`)

#### 1. Focal Point Computation with `ACTION_POINTER_UP` Index Skipping
At the start of every `onTouchEvent(MotionEvent ev)`, the lifted pointer is excluded during `ACTION_POINTER_UP` so lifting one finger out of N does not inject a sudden scroll jump:
```java
final boolean pointerUp = (action & MotionEvent.ACTION_MASK) == MotionEvent.ACTION_POINTER_UP;
final int skipIndex = pointerUp ? ev.getActionIndex() : -1;
final boolean isGeneratedGesture =
        (ev.getFlags() & MotionEvent.FLAG_IS_GENERATED_GESTURE) != 0;

float sumX = 0, sumY = 0;
final int count = ev.getPointerCount();
for (int i = 0; i < count; i++) {
    if (skipIndex == i) continue;
    sumX += ev.getX(i);
    sumY += ev.getY(i);
}
final int div = pointerUp ? count - 1 : count;
final float focusX = sumX / div;
final float focusY = sumY / div;
```

#### 2. `ACTION_POINTER_DOWN` vs. `ACTION_POINTER_UP` & Spurious Fling Dot-Product Filter
- **`ACTION_POINTER_DOWN`**: resets `mDownFocusX = mLastFocusX = focusX; mDownFocusY = mLastFocusY = focusY;` and calls `cancelTaps()`. Crucially, `cancelTaps()` removes `SHOW_PRESS`/`LONG_PRESS`/`TAP` and clears `mAlwaysInTapRegion`, `mAlwaysInBiggerTapRegion`, `mIsDoubleTapping`, `mDeferConfirmSingleTap`, `mInLongPress`, `mInContextClick`, **while leaving `mStillDown` and `mVelocityTracker` intact** (unlike `cancel()` on `ACTION_CANCEL`, which recycles `mVelocityTracker` and sets `mStillDown = false`).
- **`ACTION_POINTER_UP`**: resets `mDownFocusX = mLastFocusX = focusX; mDownFocusY = mLastFocusY = focusY;`, then checks whether the lifted pointer was moving **opposite** to any remaining pointer (e.g., releasing a pinch gesture). If the velocity dot product is negative (`< 0`), the `VelocityTracker` is cleared to prevent a spurious fling:
```java
mVelocityTracker.computeCurrentVelocity(1000, mMaximumFlingVelocity);
final int upIndex = ev.getActionIndex();
final int id1 = ev.getPointerId(upIndex);
final float x1 = mVelocityTracker.getXVelocity(id1);
final float y1 = mVelocityTracker.getYVelocity(id1);
for (int i = 0; i < count; i++) {
    if (i == upIndex) continue;
    final int id2 = ev.getPointerId(i);
    final float x = x1 * mVelocityTracker.getXVelocity(id2);
    final float y = y1 * mVelocityTracker.getYVelocity(id2);
    final float dot = x + y;
    if (dot < 0) {
        mVelocityTracker.clear();
        break;
    }
}
```

#### 3. `ACTION_MOVE`: Tap Slop, `CLASSIFICATION_AMBIGUOUS_GESTURE`, and `CLASSIFICATION_DEEP_PRESS`
Added in API 29 ([`MotionEvent` API 29 diff](https://developer.android.com/sdk/api_diff/29/changes/android.view.MotionEvent)):
- Early `break` if `mInLongPress || mInContextClick`.
- Scroll delta sign convention is **`scrollX = mLastFocusX - focusX; scrollY = mLastFocusY - focusY;`** (positive when dragging finger left/up, matching content scroll offset!).
- When `mIsDoubleTapping`: delegates directly to `mDoubleTapListener.onDoubleTapEvent(ev)`.
- When `mAlwaysInTapRegion`:
  ```java
  final int deltaX = (int) (focusX - mDownFocusX); // integer-truncated!
  final int deltaY = (int) (focusY - mDownFocusY);
  int distance = (deltaX * deltaX) + (deltaY * deltaY);
  int slopSquare = isGeneratedGesture ? 0 : mTouchSlopSquare;

  final boolean ambiguousGesture =
          motionClassification == MotionEvent.CLASSIFICATION_AMBIGUOUS_GESTURE;
  final boolean shouldInhibitDefaultAction = hasPendingLongPress && ambiguousGesture;
  if (shouldInhibitDefaultAction) {
      if (distance > slopSquare) {
          // Pointer exceeded normal slop while ambiguous: extend LONG_PRESS deadline
          mHandler.removeMessages(LONG_PRESS);
          final long longPressTimeout = ViewConfiguration.getLongPressTimeout();
          mHandler.sendMessageAtTime(
                  mHandler.obtainMessage(LONG_PRESS,
                          TOUCH_GESTURE_CLASSIFIED__CLASSIFICATION__LONG_PRESS, 0),
                  ev.getDownTime() + (long) (longPressTimeout * mAmbiguousGestureMultiplier));
      }
      // Scale squared threshold by multiplier^2 (default 2f -> 4x squared distance)
      slopSquare *= mAmbiguousGestureMultiplier * mAmbiguousGestureMultiplier;
  }

  if (distance > slopSquare) {
      handled = mListener.onScroll(mCurrentDownEvent, ev, scrollX, scrollY);
      mLastFocusX = focusX;
      mLastFocusY = focusY;
      mAlwaysInTapRegion = false;
      mHandler.removeMessages(TAP);
      mHandler.removeMessages(SHOW_PRESS);
      mHandler.removeMessages(LONG_PRESS);
  }
  int doubleTapSlopSquare = isGeneratedGesture ? 0 : mDoubleTapTouchSlopSquare;
  if (distance > doubleTapSlopSquare) {
      mAlwaysInBiggerTapRegion = false; // NOT scaled by ambiguous multiplier!
  }
  ```
- Outside `mAlwaysInTapRegion`: calls `onScroll` only if `Math.abs(scrollX) >= 1 || Math.abs(scrollY) >= 1` (1 px sub-pixel jitter filter), then updates `mLastFocusX = focusX; mLastFocusY = focusY;`.
- **Deep press (`CLASSIFICATION_DEEP_PRESS`)**: checked at the end of `ACTION_MOVE` (guarded by `hasPendingLongPress` captured earlier in `ACTION_MOVE`):
  ```java
  final boolean deepPress = motionClassification == MotionEvent.CLASSIFICATION_DEEP_PRESS;
  if (deepPress && hasPendingLongPress) {
      mHandler.removeMessages(LONG_PRESS);
      mHandler.sendMessage(mHandler.obtainMessage(
              LONG_PRESS, TOUCH_GESTURE_CLASSIFIED__CLASSIFICATION__DEEP_PRESS, 0));
  }
  ```
  There is **no configurable deep-press time multiplier**; deep press fires `LONG_PRESS` immediately via `sendMessage(...)`.

#### 4. `isConsideredDoubleTap(MotionEvent firstDown, MotionEvent firstUp, MotionEvent secondDown)`
```java
private boolean isConsideredDoubleTap(MotionEvent firstDown, MotionEvent firstUp,
        MotionEvent secondDown) {
    if (!mAlwaysInBiggerTapRegion) {
        return false;
    }
    final long deltaTime = secondDown.getEventTime() - firstUp.getEventTime();
    if (deltaTime > DOUBLE_TAP_TIMEOUT || deltaTime < DOUBLE_TAP_MIN_TIME) {
        return false;
    }
    int deltaX = (int) firstDown.getX() - (int) secondDown.getX(); // down-to-down, int-cast!
    int deltaY = (int) firstDown.getY() - (int) secondDown.getY();
    final boolean isGeneratedGesture =
            (firstDown.getFlags() & MotionEvent.FLAG_IS_GENERATED_GESTURE) != 0;
    int slopSquare = isGeneratedGesture ? 0 : mDoubleTapSlopSquare;
    return (deltaX * deltaX + deltaY * deltaY < slopSquare); // strict '<'
}
```
**Subtle implementation details**:
1. **Timing window** is **UP₁ → DOWN₂** (`[40 ms, 300 ms]` inclusive, since `> 300 || < 40` returns `false`), *unlike* the `TAP` handler message which is delayed `300 ms` from **DOWN₁**! If a user holds finger 1 for `250 ms`, releases, and taps again `100 ms` later: `TAP` already fired (at `300 ms` after DOWN₁, setting `mDeferConfirmSingleTap = true` and emitting `onSingleTapConfirmed` on UP₁ if `> 300 ms`, or firing `50 ms` after UP₁ if `250 ms`), yet `deltaTime = 100 ms` is still inside `[40, 300]` so the second tap can *also* be treated as a double tap unless `hasTapMessage` prevents it on `ACTION_DOWN`! *(Specifically, `ACTION_DOWN` checks `hadTapMessage` from `mHandler.hasMessages(TAP)` before calling `isConsideredDoubleTap`, so once the `TAP` message from DOWN₁ fires at `DOWN₁ + 300 ms`, `hadTapMessage` is `false` and a second tap cannot double-tap — effectively capping the first tap's press + inter-tap gap combined at ~300 ms!)*
2. **Spatial distance** is measured **DOWN₁ → DOWN₂** (ignoring UP₁), casting each coordinate independently to `int` before subtracting (`(int) firstDown.getX() - (int) secondDown.getX()`).
3. **Generated gestures quirk**: when `FLAG_IS_GENERATED_GESTURE` is set on `firstDown`, `slopSquare = 0`, and strict `<` makes `0 < 0` evaluate to **`false`** — generated gestures can never trigger a double tap!

#### 5. `ACTION_UP` & Fling Handling
- Sets `mStillDown = false`, obtains `currentUpEvent = MotionEvent.obtain(ev)`.
- Dispatch priority (`if / else if` chain):
  1. `mIsDoubleTapping` → `mDoubleTapListener.onDoubleTapEvent(ev)`
  2. `mInLongPress` → `mHandler.removeMessages(TAP); mInLongPress = false;`
  3. `mAlwaysInTapRegion && !mIgnoreNextUpEvent` → `mListener.onSingleTapUp(ev)`; if `mDeferConfirmSingleTap && mDoubleTapListener != null`, calls `mDoubleTapListener.onSingleTapConfirmed(ev)`.
     - **Important event-type quirk**: When `onSingleTapConfirmed` fires normally from `GestureHandler` `case TAP` (after `ACTION_UP`), it receives **`mCurrentDownEvent` (`ACTION_DOWN`)**. When it fires deferred inside `ACTION_UP` (because the user held longer than `300 ms` without scrolling or triggering long-press, e.g., with long-press disabled or set to 1000/1500 ms), it receives **`ev` (`ACTION_UP`)**!
  4. `!mIgnoreNextUpEvent` → fling check using `pointerId = ev.getPointerId(0)` and `mVelocityTracker.computeCurrentVelocity(1000, mMaximumFlingVelocity)`; fires `mListener.onFling(mCurrentDownEvent, ev, velocityX, velocityY)` if **`Math.abs(velocityY) > mMinimumFlingVelocity || Math.abs(velocityX) > mMinimumFlingVelocity`** (strict `>`).
- Cleanup: recycles `mPreviousUpEvent`, saves `currentUpEvent`, recycles `mVelocityTracker`, resets `mIsDoubleTapping = false`, `mDeferConfirmSingleTap = false`, `mIgnoreNextUpEvent = false`, removes `SHOW_PRESS` and `LONG_PRESS` (**leaves `TAP` message pending**).

#### 6. Context Clicks (`onGenericMotionEvent`, API 23)
Verified from `GestureDetector.java` (`blob: 4837ee5a...`) and [`GestureDetector.SimpleOnGestureListener`](https://developer.android.com/reference/android/view/GestureDetector.SimpleOnGestureListener):
- On `ACTION_BUTTON_PRESS` with `BUTTON_STYLUS_PRIMARY` or `BUTTON_SECONDARY`: invokes `mContextClickListener.onContextClick(ev)`, sets `mInContextClick = true`, removes `LONG_PRESS` and `TAP`.
- On `ACTION_BUTTON_RELEASE` (after context click): clears `mInContextClick` and sets `mIgnoreNextUpEvent = true` so the stylus lift does not trigger a stray tap or fling.

### 3.5 Exact Callback Firing Sequences

| User Gesture | Exact Callback Order |
|---|---|
| **Quick single tap (`< 100 ms`, no `OnDoubleTapListener`)** | `onDown(DOWN)` → `onSingleTapUp(UP)` |
| **Quick single tap (`< 100 ms`, with `OnDoubleTapListener`)** | `onDown(DOWN)` → `onSingleTapUp(UP)` → *(at `DOWN + 300 ms`)* `onSingleTapConfirmed(DOWN)` |
| **Slow single tap (`150 ms`, with `OnDoubleTapListener`)** | `onDown(DOWN)` → *(at `+100 ms`)* `onShowPress(DOWN)` → `onSingleTapUp(UP)` → *(at `DOWN + 300 ms`)* `onSingleTapConfirmed(DOWN)` |
| **Held single tap (`350 ms`, `LONG_PRESS` ≥ 400 ms or disabled)** | `onDown(DOWN)` → *(at `+100 ms`)* `onShowPress(DOWN)` → *(at `+300 ms` `TAP` sets `mDeferConfirmSingleTap = true`)* → `onSingleTapUp(UP)` → `onSingleTapConfirmed(UP)` |
| **Double tap** | `onDown(DOWN₁)` → `[onShowPress]` → `onSingleTapUp(UP₁)` → `onDoubleTap(DOWN₂)` → `onDoubleTapEvent(DOWN₂)` → `onDown(DOWN₂)` → `onDoubleTapEvent(MOVE)*` → `onDoubleTapEvent(UP₂)` *(note: `onSingleTapConfirmed` is suppressed)* |
| **Long press (default 400 ms)** | `onDown(DOWN)` → *(at `+100 ms`)* `onShowPress(DOWN)` → *(at `+400 ms`)* `onLongPress(DOWN)` → *(silence on `MOVE` and `UP`)* |
| **Deep press (`CLASSIFICATION_DEEP_PRESS`)** | `onDown(DOWN)` → `[onShowPress]` → *(immediately on `MOVE` with `DEEP_PRESS`)* `onLongPress(DOWN)` |
| **Scroll (slow lift, `|v| ≤ minFling`)** | `onDown(DOWN)` → `[onShowPress if held ≥ 100 ms before crossing slop]` → `onScroll(DOWN, MOVE₁, dX, dY)` → `onScroll(DOWN, MOVEₙ, dX, dY)*` |
| **Scroll + Fling (`|vX| > minFling` or `|vY| > minFling`)** | `onDown(DOWN)` → `[onShowPress]` → `onScroll(...)+` → `onFling(DOWN, UP, vX, vY)` |
| **Context click (secondary mouse / stylus primary button)** | `onContextClick(BUTTON_PRESS)` *(subsequent `ACTION_UP` ignored via `mIgnoreNextUpEvent`)* |

### 3.6 Android 13–15+ Notes: `MotionEvent.FLAG_CANCELED` & Telemetry
- **`MotionEvent.FLAG_CANCELED`**: Introduced in Android 13 (API 33) on `ACTION_POINTER_UP` (when an unintentional palm touch is lifted while another pointer stays down) and `ACTION_CANCEL` ([Android Developers: Stylus palm rejection](https://developer.android.com/develop/adaptive-apps/cookbook/stylus-palm-rejection)). **In `GestureDetector.java` (`blob: 4837ee5a...`), `FLAG_CANCELED` is NOT checked anywhere** — apps relying on `GestureDetector` for stylus + palm scenarios must inspect `(ev.getFlags() & MotionEvent.FLAG_CANCELED) != 0` manually before forwarding events.
- **Telemetry**: `recordGestureClassification()` writes `FrameworkStatsLog.TOUCH_GESTURE_CLASSIFIED` at most once per gesture stream (`mHasRecordedClassification`).

---

## 4. `ScaleGestureDetector.java`

Verified in full against [`frameworks/base/core/java/android/view/ScaleGestureDetector.java`](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/ScaleGestureDetector.java) (`refs/heads/main`, `blob: 80ae3c3d4e7306dae4e16e20fd87a5dfd32d75cc`).

### 4.1 Constructor Defaults, Constants & SDK Gates

| Constant / Field | Value / Formula | Notes |
|---|---|---|
| `mSpanSlop` | `ViewConfiguration.get(context).getScaledTouchSlop() * 2` (**`16 dp`** default) | Overridable via `@hide` 5-arg constructor |
| `mMinSpan` | `ViewConfiguration.get(context).getScaledMinimumScalingSpan()` (**`27 mm`** default via `xdpi`) | Overridable via `@hide` 5-arg constructor |
| `SCALE_FACTOR` | `0.5f` | Damping factor applied in anchored scale `getScaleFactor()` |
| `TOUCH_STABILIZE_TIME` | `128` (ms) | **Declared in `main`, unused dead code** after touch-history removal (see [§4.5](#45-touch-history-removal-status)) |
| `ANCHORED_SCALE_MODE_NONE` | `0` | Normal multi-touch pinch/spread |
| `ANCHORED_SCALE_MODE_DOUBLE_TAP` | `1` | **QuickScale** (double-tap and drag vertically with one finger). Auto-enabled when `targetSdkVersion > JELLY_BEAN_MR2` (**API 19+**). Uses an internal `GestureDetector` whose `onDoubleTap(e)` records `mAnchoredScaleStartX = e.getX()`, `mAnchoredScaleStartY = e.getY()`, and enters mode `1`. |
| `ANCHORED_SCALE_MODE_STYLUS` | `2` | **StylusScale** (hold `BUTTON_STYLUS_PRIMARY` and drag vertically). Auto-enabled when `targetSdkVersion > LOLLIPOP_MR1` (**API 23+**). |

### 4.2 Focal Point & Mean-Absolute-Deviation (MAD) Span Formula

1. **Stream lifecycle flags**:
   ```java
   final boolean isStylusButtonDown =
           (event.getButtonState() & MotionEvent.BUTTON_STYLUS_PRIMARY) != 0;
   final boolean anchoredScaleCancelled =
           mAnchoredScaleMode == ANCHORED_SCALE_MODE_STYLUS && !isStylusButtonDown;
   final boolean streamComplete = action == MotionEvent.ACTION_UP ||
           action == MotionEvent.ACTION_CANCEL || anchoredScaleCancelled;
   final boolean configChanged = action == MotionEvent.ACTION_DOWN ||
           action == MotionEvent.ACTION_POINTER_UP ||
           action == MotionEvent.ACTION_POINTER_DOWN || anchoredScaleCancelled;
   ```
   On `ACTION_DOWN` or `streamComplete`, if `mInProgress` is `true`, `mListener.onScaleEnd(this)` is called, and `mInProgress = false`, `mInitialSpan = 0`, `mAnchoredScaleMode = ANCHORED_SCALE_MODE_NONE`.

2. **Focal point**:
   - **Anchored mode** (`inAnchoredScaleMode() == true`):
     - `focusX = mAnchoredScaleStartX`, `focusY = mAnchoredScaleStartY`
     - `mEventBeforeOrAboveStartingGestureEvent = (event.getY() < focusY)`
   - **Normal multi-touch mode**:
     - Skips `skipIndex = (action == ACTION_POINTER_UP) ? event.getActionIndex() : -1`
     - `div = pointerUp ? count - 1 : count`
     - `focusX = sumX / div`, `focusY = sumY / div`

3. **Span computation (2× Mean Absolute Deviation from focal point)**:
   ```java
   float devSumX = 0, devSumY = 0;
   for (int i = 0; i < count; i++) {
       if (skipIndex == i) continue;
       devSumX += Math.abs(event.getX(i) - focusX);
       devSumY += Math.abs(event.getY(i) - focusY);
   }
   final float devX = devSumX / div;
   final float devY = devSumY / div;

   // Span is average distance from focal point, doubled so 2-finger span == Euclidean distance
   final float spanX = devX * 2;
   final float spanY = devY * 2;
   final float span = inAnchoredScaleMode()
           ? spanY
           : (float) Math.hypot(spanX, spanY);
   ```
   - **2-finger geometry**: `focusX = (x₁ + x₂)/2`, so `|x₁ - focusX| = |x₂ - focusX| = |x₁ - x₂|/2`. Hence `devX = |x₁ - x₂|/2`, `spanX = |x₁ - x₂|`, `spanY = |y₁ - y₂|`, and `span = sqrt((x₁ - x₂)² + (y₁ - y₂)²)` — **exact Euclidean distance**.
   - **3+ finger geometry**: `span` is the L2 norm of twice the per-axis Mean Absolute Deviation (`sqrt((2·MAD_x)² + (2·MAD_y)²)`), NOT the average radial distance (unlike Jetpack Compose's `calculateCentroidSize`) and NOT the bounding-box diagonal.
   - **Anchored mode geometry**: ignores X completely (`span = spanY = 2 * |y - mAnchoredScaleStartY|`).

### 4.3 Begin / End Hysteresis & `configChanged` Restart Behavior

1. **Ending an active scale** (normal mode only; anchored mode ends only on `streamComplete`):
   ```java
   final boolean wasInProgress = mInProgress;
   mFocusX = focusX;
   mFocusY = focusY;
   if (!inAnchoredScaleMode() && mInProgress && (span < mMinSpan || configChanged)) {
       mListener.onScaleEnd(this);
       mInProgress = false;
       mInitialSpan = span;
   }
   if (configChanged) {
       mPrevSpanX = mCurrSpanX = spanX;
       mPrevSpanY = mCurrSpanY = spanY;
       mInitialSpan = mPrevSpan = mCurrSpan = span;
   }
   ```
2. **Beginning a scale**:
   ```java
   final int minSpan = inAnchoredScaleMode() ? mSpanSlop : mMinSpan;
   if (!mInProgress && span >= minSpan &&
           (wasInProgress || Math.abs(span - mInitialSpan) > mSpanSlop)) {
       mPrevSpanX = mCurrSpanX = spanX;
       mPrevSpanY = mCurrSpanY = spanY;
       mPrevSpan = mCurrSpan = span;
       mPrevTime = mCurrTime;
       mInProgress = mListener.onScaleBegin(this);
   }
   ```
   - **Two subtle behaviors**:
     - **Immediate restart on pointer count change**: If a user is actively pinching with 3 fingers (`wasInProgress == true`) and lifts 1 finger (`ACTION_POINTER_UP` → `configChanged == true`), `ScaleGestureDetector` fires `onScaleEnd(this)` AND — if the remaining 2 fingers still have `span >= mMinSpan` — **immediately fires `onScaleBegin(this)` inside the very same `onTouchEvent` call**, bypassing `Math.abs(span - mInitialSpan) > mSpanSlop` because `wasInProgress` is `true`!
     - **Anchored mode lower threshold**: QuickScale and StylusScale only require `span >= mSpanSlop` (`16 dp`, i.e., `|y - anchorY| >= 8 dp` since `spanY = 2 * |y - anchorY|`) rather than `mMinSpan` (`27 mm`).
3. **Accumulation on `ACTION_MOVE`**:
   - Updates `mCurrSpanX/Y`, `mCurrSpan`.
   - Calls `final boolean updatePrev = mListener.onScale(this)` when `mInProgress` is `true`.
   - Updates `mPrevSpan* = mCurrSpan*` and `mPrevTime = mCurrTime` **only when `updatePrev == true`**. Returning `false` lets a listener defer tiny incremental ratios until the cumulative ratio from `mPrevSpan` is meaningful.

### 4.4 `getScaleFactor()` Exact Formula (Normal vs. Anchored Modes)

```java
public float getScaleFactor() {
    if (inAnchoredScaleMode()) {
        // Drag is moving up from above anchor OR down from below anchor:
        final boolean scaleUp =
                (mEventBeforeOrAboveStartingGestureEvent && (mCurrSpan < mPrevSpan)) ||
                (!mEventBeforeOrAboveStartingGestureEvent && (mCurrSpan > mPrevSpan));
        final float spanDiff = (Math.abs(1 - (mCurrSpan / mPrevSpan)) * SCALE_FACTOR); // 0.5f
        return mPrevSpan <= mSpanSlop ? 1 : scaleUp ? (1 + spanDiff) : (1 - spanDiff);
    }
    return mPrevSpan > 0 ? mCurrSpan / mPrevSpan : 1;
}
```

**Sign analysis for QuickScale / StylusScale** (`SCALE_FACTOR = 0.5f`):
- **Below anchor (`y >= anchorY`, `mEventBeforeOrAboveStartingGestureEvent == false`)**:
  - Dragging **down** (away from anchor): `mCurrSpan > mPrevSpan` → `scaleUp == true` → **`1 + spanDiff > 1` (zoom IN)**.
  - Dragging **up** (toward anchor): `mCurrSpan < mPrevSpan` → `scaleUp == false` → **`1 - spanDiff < 1` (zoom OUT)**.
- **Above anchor (`y < anchorY`, `mEventBeforeOrAboveStartingGestureEvent == true`)**:
  - Dragging **up** (away from anchor): `mCurrSpan > mPrevSpan` → `scaleUp == false` → **`1 - spanDiff < 1` (zoom OUT)**.
  - Dragging **down** (toward anchor): `mCurrSpan < mPrevSpan` → `scaleUp == true` → **`1 + spanDiff > 1` (zoom IN)**.
- **Dead-zone guard across the anchor**: Whenever `mPrevSpan <= mSpanSlop` (`|y - anchorY| <= 8 dp`), returns `1.0f` to avoid division blow-up near `mPrevSpan == 0` when crossing the anchor point.
- *(Intuitive rule matching Google Maps one-handed zoom: **dragging DOWN always zooms IN; dragging UP always zooms OUT**, regardless of which side of the anchor the finger currently sits on!)*

### 4.5 Touch History Removal Status
Historical Android releases smoothed touch-major contact ellipses in `ScaleGestureDetector` using `addTouchHistory(MotionEvent)`, `clearTouchHistory()`, `TOUCH_STABILIZE_TIME = 128` ms, and `mTouchMinMajor` (loaded from `R.dimen.config_minScalingTouchMajor = 48dp`).
- **Status in `refs/heads/main` (`blob: 80ae3c3d...`)**: `addTouchHistory()`, `clearTouchHistory()`, and `mTouchMinMajor` are **completely removed** from `ScaleGestureDetector.java`.
- **Leftover artifacts**: `private static final long TOUCH_STABILIZE_TIME = 128;` remains declared unused in `ScaleGestureDetector.java`, and `<dimen name="config_minScalingTouchMajor">48dp</dimen>` remains declared in [`core/res/res/values/config.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/config.xml).
- The exact commit hash and Android release that deleted `addTouchHistory` / `mTouchMinMajor` is `[unverified]`.

---

## 5. Jetpack Compose Gesture Defaults (`androidx.compose`)

> **Verification note**: Direct GoogleSource blob URLs for `frameworks/support/compose/...` were not indexed for browse in this session. Public signatures and behavioral contracts below are verified from official Android Developers docs ([Understand gestures](https://developer.android.com/develop/ui/compose/touch-input/pointer-input/understand-gestures), [Multi-touch](https://developer.android.com/develop/ui/compose/touch-input/pointer-input/multi-touch), [Drag composables](https://developer.android.com/develop/ui/compose/touch-input/pointer-input/drag-composables)) and Composables.com API references (updated Nov–Dec 2026); internal Kotlin bodies are sourced from verified secondary excerpts and flagged where raw HEAD verification could not be completed.

### 5.1 `ViewConfiguration` & `AndroidViewConfiguration`
From [`AndroidViewConfiguration` API reference](https://composables.com/jetpack-compose/androidx.compose.ui/ui/classes/AndroidViewConfiguration/api) (`androidx.compose.ui.platform.AndroidViewConfiguration(private val viewConfiguration: android.view.ViewConfiguration) : ViewConfiguration`):

| Property | Return Type | Android Backing / Default | Verification Status |
|---|---|---|---|
| `longPressTimeoutMillis` | `Long` | Delegates to `android.view.ViewConfiguration.getLongPressTimeout()` (`400L` default) | Property verified ([API ref](https://composables.com/jetpack-compose/androidx.compose.ui/ui/classes/AndroidViewConfiguration/api)); exact getter body `[unverified raw .kt]` |
| `doubleTapTimeoutMillis` | `Long` | Delegates to `android.view.ViewConfiguration.getDoubleTapTimeout()` (`300L` default) | Property verified ([API ref](https://composables.com/jetpack-compose/androidx.compose.ui/ui/classes/AndroidViewConfiguration/api)); `300 ms` confirmed ([SO #79999906](https://stackoverflow.com/questions/79999906/compose-testing-click-registration-fails-when-doubleclick-is-present)) |
| `doubleTapMinTimeMillis` | `Long` | `40L` (Android's `ViewConfiguration.getDoubleTapMinTime()` is `@hide`, so `AndroidViewConfiguration` cannot call it directly via public SDK) | Property verified ([API ref](https://composables.com/jetpack-compose/androidx.compose.ui/ui/classes/AndroidViewConfiguration/api)); exact hardcoded `40L` line in `AndroidViewConfiguration.android.kt` `[unverified raw .kt]` |
| `touchSlop` | `Float` | `viewConfiguration.scaledTouchSlop.toFloat()` (`8 dp` default in px) | Property verified ([API ref](https://composables.com/jetpack-compose/androidx.compose.ui/ui/classes/AndroidViewConfiguration/api)); exact getter body `[unverified raw .kt]` |
| `handwritingSlop` | `Float` | `2 dp` on Android API 34+ (`getScaledHandwritingSlop()`); interface default `[unverified]` | Property verified ([API ref](https://composables.com/jetpack-compose/androidx.compose.ui/ui/classes/AndroidViewConfiguration/api)); API 34 gating `[unverified raw .kt]` |
| `handwritingGestureLineMargin` | `Float` | `16 dp` on Android API 34+ (`getScaledHandwritingGestureLineMargin()`); interface default `[unverified]` | Property verified ([API ref](https://composables.com/jetpack-compose/androidx.compose.ui/ui/classes/AndroidViewConfiguration/api)); API 34 gating `[unverified raw .kt]` |
| `maximumFlingVelocity` | `Float` | Delegates to `getScaledMaximumFlingVelocity()` (`8000 dp/s` in px/s) | Property verified ([API ref](https://composables.com/jetpack-compose/androidx.compose.ui/ui/classes/AndroidViewConfiguration/api)); interface default `[unverified]` |
| `minimumFlingVelocity` | `Float` | Not all earlier Compose versions exposed this; verified present on `AndroidViewConfiguration` in Dec 2026 API ref (`50 dp/s` in px/s) | Property verified ([API ref](https://composables.com/jetpack-compose/androidx.compose.ui/ui/classes/AndroidViewConfiguration/api)) |
| `minimumTouchTargetSize` | `DpSize` | Default `DpSize(48.dp, 48.dp)` on `ViewConfiguration` interface | Verified via secondary sources quoting `ViewConfiguration.kt`: [Kotlinlang Slack (Google engineer thread)](https://slack-chats.kotlinlang.org/t/12062901/is-it-expected-that-button-touch-target-zone-is-not-constrai) & [jcodingcraft.tistory.com/15](https://jcodingcraft.tistory.com/15) |

> **Important Compose touch-target behavior**: When a composable's measured layout size is smaller than `ViewConfiguration.minimumTouchTargetSize` (`48.dp × 48.dp`), Compose expands its hit-test area outside its layout bounds (`AwaitPointerEventScope.extendedTouchPadding`, [API ref](https://composables.com/jetpack-compose/androidx.compose.ui/ui/interfaces/AwaitPointerEventScope/api)). Consequently, `Offset` values reported to `detectTapGestures` and `detectDragGestures` can be **negative** or **larger than `size`** ([`detectTapGestures` API ref](https://composables.com/jetpack-compose/androidx.compose.foundation/foundation/functions/detectTapGestures/api)).

### 5.2 `DragGestureDetector.kt` & `pointerSlop(pointerType)`
- **API contract** ([`detectDragGestures` API ref](https://composables.com/jetpack-compose/androidx.compose.foundation/foundation/functions/detectDragGestures/api)):
  - Supports `detectDragGestures`, `detectHorizontalDragGestures`, `detectVerticalDragGestures`, `detectDragGesturesAfterLongPress`, plus low-level `awaitTouchSlopOrCancellation`, `awaitHorizontalPointerSlopOrCancellation`, `awaitVerticalPointerSlopOrCancellation`, `awaitDragOrCancellation`.
  - Newer orientation-locked `detectDragGestures` overload subtracts the slop threshold and passes the excess **`overSlopOffset`** (amount over touch slop) as the first drag event; if `shouldAwaitTouchSlop` skips slop detection, the first `onDrag` reports `Offset.Zero`.
- **Pointer-type slop scaling (`pointerSlop`)** — verified from secondary excerpt of `foundation-desktop-1.6.10-rc01.jar!/androidx/compose/foundation/gestures/DragGestureDetectorKt.class` ([Kotlinlang Slack](https://slack-chats.kotlinlang.org/t/18792932/hello-is-it-posdible-to-configure-clicks-better-globaly-such)):
  ```kotlin
  internal fun ViewConfiguration.pointerSlop(pointerType: PointerType): Float {
      return when (pointerType) {
          PointerType.Mouse -> touchSlop * mouseToTouchSlopRatio
          else -> touchSlop
      }
  }
  // where mouseToTouchSlopRatio = 0.125 (i.e. 1/8 of touchSlop -> 1 dp on standard 8 dp Android touchSlop!)
  ```
  - **Rationale** (confirmed by JetBrains' Igor Demin in that thread): hardcodes `mouseToTouchSlopRatio = 0.125` so mouse drags start almost immediately, matching native OS behavior; `mouseSlop` is not separately overridable via `ViewConfiguration`.
  - Whether newer Compose releases (1.7–1.13) alter `mouseSlop` / `defaultTouchSlop` constants or add distinct `PointerType.Stylus` / `PointerType.Eraser` handling inside `pointerSlop` (separate from `handwritingSlop` used by `handwritingDetector`) is **`[unverified]`**.

### 5.3 `TapGestureDetector.kt`
Verified from [`detectTapGestures` API ref](https://composables.com/jetpack-compose/androidx.compose.foundation/foundation/functions/detectTapGestures/api) and secondary source excerpt ([SO #79999906](https://stackoverflow.com/questions/79999906/compose-testing-click-registration-fails-when-doubleclick-is-present)):
- **Signature**:
  ```kotlin
  public suspend fun PointerInputScope.detectTapGestures(
      onDoubleTap: ((Offset) -> Unit)? = null,
      onLongPress: ((Offset) -> Unit)? = null,
      onPress: suspend PressGestureScope.(Offset) -> Unit = NoPressGesture,
      onTap: ((Offset) -> Unit)? = null,
  )
  ```
- **Event consumption**: Consumes the first pointer down and final pointer up; on long press, consumes all pointer changes after long press is triggered. If the first down event is already consumed elsewhere, the entire gesture (including `onPress`) is skipped.
- **Cancellation triggers**: Moving outside the input region (`size` + `extendedTouchPadding`), any consumed position change (e.g., by a parent `scrollable` once `touchSlop` is crossed), or another gesture consuming down/up events cancels `onTap`, `onDoubleTap`, and `onLongPress` (and causes `PressGestureScope.tryAwaitRelease()` to return `false`).
- **Key difference vs. classic `GestureDetector` double-tap timing**:
  - When `onDoubleTap == null`: `onTap` fires **immediately on pointer UP**.
  - When `onDoubleTap != null`: waits after **first pointer UP** using `awaitSecondDown(upOrCancel)`:
    ```kotlin
    withTimeoutOrNull(viewConfiguration.doubleTapTimeoutMillis) {
        val minUptime = firstUp.uptimeMillis + viewConfiguration.doubleTapMinTimeMillis
        // loops awaiting unconsumed down until change.uptimeMillis >= minUptime
    }
    ```
    Notice Compose starts the `300 ms` `doubleTapTimeoutMillis` window **from `firstUp`**, whereas classic `GestureDetector`'s `TAP` handler starts `300 ms` **from `firstDown`**!
  - Note also: `detectTapGestures` **does NOT enforce a separate `DOUBLE_TAP_SLOP` (`100 dp`) radius** between the first and second taps; instead both taps must simply occur within the composable's hit bounds (`size` + `extendedTouchPadding`) `[unverified in raw TapGestureDetector.kt — confirm if spatial check was added in 1.7+]`.
  - Whether `TapGestureDetector.kt` checks Android's `MotionEvent.CLASSIFICATION_DEEP_PRESS` is **`[unverified]`**.
  - Note: in modern Compose Foundation (`composables.com` symbol index, Dec 2026), `LongPressResult.Success`, `LongPressResult.Released`, and `LongPressResult.Canceled` exist alongside `awaitLongPressOrCancellation` / `waitForUpOrCancellation`.

### 5.4 `TransformGestureDetector.kt`
Verified from [`detectTransformGestures` API ref](https://composables.com/jetpack-compose/androidx.compose.foundation/foundation/functions/detectTransformGestures/api) and secondary copy of AOSP source ([SO #68686117](https://stackoverflow.com/questions/68686117/how-to-detect-the-end-of-transform-gesture-in-jetpack-compose)):
- **Signature**:
  ```kotlin
  public suspend fun PointerInputScope.detectTransformGestures(
      panZoomLock: Boolean = false,
      onGesture: (centroid: Offset, pan: Offset, zoom: Float, rotation: Float) -> Unit,
  )
  ```
  - Passes **incremental deltas** since previous callback: `centroid` (`Offset`), `pan` (`Offset`, px), `zoom` (`Float`, scale factor multiplier), `rotation` (`Float`, degrees).
  - Helper extensions on `PointerEvent`: `calculateCentroid(useCurrent)`, `calculateCentroidSize(useCurrent)`, `calculateZoom()`, `calculateRotation()`, `calculatePan()`. *(Note: exact verbatim Kotlin bodies of those 5 helper functions are `[unverified raw .kt]`.)*
- **Unified `touchSlop` & `panZoomLock` math** (from Compose `TransformGestureDetector.kt` excerpt, [SO #68686117](https://stackoverflow.com/questions/68686117/how-to-detect-the-end-of-transform-gesture-in-jetpack-compose); modern Compose 1.4+ replaced `forEachGesture` with `awaitEachGesture`):
  ```kotlin
  if (!pastTouchSlop) {
      zoom *= zoomChange
      rotation += rotationChange
      pan += panChange

      val centroidSize = event.calculateCentroidSize(useCurrent = false)
      val zoomMotion = abs(1 - zoom) * centroidSize
      val rotationMotion = abs(rotation * PI.toFloat() * centroidSize / 180f)
      val panMotion = pan.getDistance()

      if (zoomMotion > touchSlop ||
          rotationMotion > touchSlop ||
          panMotion > touchSlop
      ) {
          pastTouchSlop = true
          lockedToPanZoom = panZoomLock && rotationMotion < touchSlop
      }
  }

  if (pastTouchSlop) {
      val centroid = event.calculateCentroid(useCurrent = false)
      val effectiveRotation = if (lockedToPanZoom) 0f else rotationChange
      if (effectiveRotation != 0f || zoomChange != 1f || panChange != Offset.Zero) {
          onGesture(centroid, panChange, zoomChange, effectiveRotation)
      }
      event.changes.fastForEach {
          if (it.positionChanged()) {
              it.consume() // was consumeAllChanges() in Compose 1.0
          }
      }
  }
  ```
  - **Notable edge case**: Notice `lockedToPanZoom = panZoomLock && rotationMotion < touchSlop` (strict `<`, while activation uses strict `>`). If `panZoomLock = true` and pan or zoom crosses `touchSlop` first while `rotationMotion < touchSlop`, rotation stays locked to `0f` for the entire rest of the gesture until all pointers lift.
  - Unlike `ScaleGestureDetector`, `detectTransformGestures` uses **`viewConfiguration.touchSlop` (`8 dp`)** rather than `mSpanSlop` (`16 dp`) and imposes **no `27 mm` minimum scaling span** and **no built-in QuickScale / StylusScale** anchored modes.

### 5.5 Side-by-Side Comparison: Classic Android Views vs. Jetpack Compose

| Dimension | Classic Android Views (`GestureDetector` / `ScaleGestureDetector`) | Jetpack Compose (`androidx.compose.foundation.gestures`) |
|---|---|---|
| **Event architecture** | Synchronous `onTouchEvent(MotionEvent)` + `Handler` timers on main looper | Suspending coroutine `AwaitPointerEventScope` + 3-pass dispatch (`Initial`, `Main`, `Final`) + `withTimeoutOrNull` |
| **Long-press timeout** | `400 ms` default (dynamic via `Settings.Secure.LONG_PRESS_TIMEOUT`; legacy `56a2301` added `+100 ms` `TAP_TIMEOUT`) | `viewConfiguration.longPressTimeoutMillis` (`400 ms` default) |
| **Double-tap timeout window** | `TAP` timer starts at **`DOWN₁ + 300 ms`**; `isConsideredDoubleTap` checks **`UP₁ → DOWN₂ ∈ [40, 300] ms`** | `awaitSecondDown` waits **`UP₁ + 300 ms`** while ignoring downs `< UP₁ + 40 ms` |
| **Double-tap spatial bound** | `DOUBLE_TAP_SLOP = 100 dp` (`150 dp` on `XLARGE`!) measured `DOWN₁ → DOWN₂` | Composable bounds + `extendedTouchPadding` (no separate `100 dp` slop `[unverified in 1.7+]`) |
| **Touch slop (finger)** | `8 dp` (`config_viewConfigurationTouchSlop`) | `8 dp` (`viewConfiguration.touchSlop`) |
| **Drag slop (mouse)** | Same `8 dp` (`GestureDetector` has no `PointerType` multiplier) | `touchSlop * 0.125` (`1 dp` on Android default; verified from `1.6.10-rc01`) |
| **Slop subtraction on drag start** | `onScroll` receives raw `mLastFocus - focus` on first move beyond `slopSquare` | `detectDragGestures` (orientation-locked) reports post-slop `overSlopOffset` |
| **Pinch minimum span** | `27 mm` (`config_minScalingSpan` via `metrics.xdpi`), `mSpanSlop = 16 dp` | None; unified `touchSlop` (`8 dp`) across `zoomMotion`, `rotationMotion`, `panMotion` |
| **Multi-finger span metric** | `hypot(2·MAD_x, 2·MAD_y)` (equals Euclidean for 2 fingers) | `calculateCentroidSize` (radial distances from centroid; exact formula `[unverified raw .kt]`) |
| **Anchored 1-finger zoom** | Built-in QuickScale (double-tap-drag, API 19+) & StylusScale (API 23+) with `SCALE_FACTOR = 0.5f` | Not built into `detectTransformGestures` |
| **Min touch target expansion** | Manual (`TouchDelegate`); `config_minScrollbarTouchTarget = 48 dp` for scrollbars only | Built-in `minimumTouchTargetSize = DpSize(48.dp, 48.dp)` via `extendedTouchPadding` |
| **Ambiguous / deep press** | `AMBIGUOUS_GESTURE` (2× timer & 4× slop²) and `DEEP_PRESS` (instant `LONG_PRESS`), API 29+ | `[unverified]` |
| **Palm rejection (`FLAG_CANCELED`)** | Not checked in `GestureDetector.java` (`main`) | Handled at Compose Android pointer interop layer `[unverified raw .kt]` |

---

## 6. Unverified Gaps Log

Every item below could not be directly observed verbatim from retrieved primary sources in this session and is intentionally marked `[unverified]`:

1. **`config.xml` inner numeric text for `config_ambiguousGestureMultiplier`**: Opening tag `<item name="config_ambiguousGestureMultiplier" format="float" type="dimen">` was confirmed in `HEAD/core/res/res/values/config.xml`, but the search snippet truncated before the numeric body (`ViewConfiguration.AMBIGUOUS_GESTURE_MULTIPLIER = 2f` fallback in Java *is* verified).
2. **`config.xml` XML tag for `config_viewConfigurationHandwritingGestureLineMargin`**: Resource name is verified in `ViewConfiguration.java` (`HANDWRITING_GESTURE_LINE_MARGIN = 16` dp fallback), but Google search did not return the inner XML `<dimen>` snippet from `config.xml`.
3. **`config.xml` defaults for rotary haptic & key-chord integers**: `config_rotaryEncoderAxisScrollTickInterval`, `config_viewRotaryEncoderHapticScrollFedbackEnabled`, `config_viewBasedRotaryEncoderHapticsEnabled`, `config_viewTouchScreenHapticScrollFeedbackEnabled`, `config_globalActionsKeyTimeout`, `config_screenshotChordKeyTimeout`.
4. **Exact commit lowering `DEFAULT_LONG_PRESS_TIMEOUT` from `1000 ms` → `500 ms`**: Confirmed `1000 ms` in Android 1.0 via Dianne Hackborn (Dec 2009), but the specific AOSP commit was not indexed.
5. **Exact commit updating `ViewConfiguration.DEFAULT_LONG_PRESS_TIMEOUT` Java fallback from `500` → `400` and visibility `private` → `public`**: We proved `SettingsProvider` `def_long_press_timeout_millis` changed `500 → 400` in commit `71f85e9` (2016-07-20), while `ViewConfiguration.java` still had `private static final int DEFAULT_LONG_PRESS_TIMEOUT = 500` in commit `96e9cc5` (2016-08-03), and `HEAD` has `public static final int DEFAULT_LONG_PRESS_TIMEOUT = 400`. The intermediate commit changing the Java constant itself was not indexed.
6. **Exact commit / API level removing `+ TAP_TIMEOUT` from `GestureDetector` `LONG_PRESS` scheduling**: Confirmed present in legacy commit `56a2301` and removed in `master` (`blob: 4837ee5a...`), but the exact commit diff was not indexed.
7. **Exact commit / API level removing `addTouchHistory()`, `clearTouchHistory()`, and `mTouchMinMajor` from `ScaleGestureDetector.java`**: Confirmed absent in `main` (`blob: 80ae3c3d...`) while `TOUCH_STABILIZE_TIME = 128` remains declared; the removal commit was not indexed.
8. **Method-level API diff pages for `ViewConfiguration` in API 23, 26, and 31**: `developer.android.com/sdk/api_diff/{26,31}/changes/pkg_android.view` confirm `android.view.ViewConfiguration` changed in API 26 and 31, and `ActionMode.DEFAULT_HIDE_DURATION` (API 23) references `getDefaultActionModeHideDuration()`, but the individual `android.view.ViewConfiguration` class diff pages for API 23, 26, and 31 did not appear in search results to satisfy `google:browse`'s URL allowlist.
9. **Tail of `ViewConfiguration.java` after `getSmartSelectionInitializedTimeout()`**: Truncated during `google:browse`; exact `@hide` annotations and getter names for `HOVER_TOOLTIP_HIDE_TIMEOUT` (`15000 ms`), `HOVER_TOOLTIP_HIDE_SHORT_TIMEOUT` (`3000 ms`), `SMART_SELECTION_INITIALIZING_TIMEOUT_IN_MILLISECOND` (`500 ms`), and whether `getHoverTooltipShowTimeout()` / `getLongPressTooltipHideTimeout()` are `@hide` or public could not be directly verified.
10. **Raw `androidx/androidx` Kotlin source blobs on HEAD**: `ViewConfiguration.kt`, `AndroidViewConfiguration.android.kt`, `DragGestureDetector.kt`, `TapGestureDetector.kt`, and `TransformGestureDetector.kt` on `android.googlesource.com/platform/frameworks/support` were not returned by search, leaving the following sub-details `[unverified]`:
    - Exact interface default values in `ViewConfiguration.kt` for `handwritingSlop`, `handwritingGestureLineMargin`, `maximumFlingVelocity`.
    - Exact hardcoded `40L` line and API 34 version checks in `AndroidViewConfiguration.android.kt`.
    - Whether `pointerSlop()` in Compose 1.7–1.13 added any `PointerType.Stylus` / `Eraser` branch or changed `mouseToTouchSlopRatio = 0.125` (verified at `1.6.10-rc01`), and exact `mouseSlop` / `defaultTouchSlop` constant names.
    - Whether `TapGestureDetector.kt` handles `CLASSIFICATION_DEEP_PRESS`, `FLAG_CANCELED`, or any spatial double-tap radius check in Compose 1.7–1.13.
    - Exact verbatim Kotlin bodies of `calculateCentroid`, `calculateCentroidSize`, `calculateZoom`, `calculateRotation`, and `calculatePan` in `TransformGestureDetector.kt`.

---

**Navigation:** [← Ch. 03: Gesture Taxonomy, HCI Ergonomics & WCAG 2.2 Accessibility](../part_1_foundations/03_gesture_taxonomy_hci_ergonomics_wcag.md) | [Master Index](../README.md) | [Ch. 05: Android VelocityTracker, Native Pipeline & Fling Physics →](05_android_velocity_pipeline_physics.md)
