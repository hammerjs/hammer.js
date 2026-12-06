<!-- Part 2 · OS & Native Input Stacks | Chapter 05 | Internal Section Prefix: §2 -->
> **Part 2 · OS & Native Input Stacks · Chapter 05** *(Internal section prefix: `§2`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 2: Android `VelocityTracker`, Native Input Pipeline, Resampling, Palm Rejection, `OverScroller` Physics, and View Interception Heuristics

> **Scope & Verification Policy**: Exhaustive primary-source reference for Android's touch and gesture subsystem across AOSP native (`frameworks/native`), framework (`frameworks/base`), AndroidX (`frameworks/support`), Linux evdev multi-touch protocol, and official Android SDK/NDK documentation. Every constant, enum identifier, formula, blob hash, and commit cited below is verified against the linked source unless explicitly listed in [Section 7: Unverified / Not Directly Confirmed Details](#7-unverified--not-directly-confirmed-details).

---

## Table of Contents

1. [`VelocityTracker` Architecture, Strategies & Mathematics](#1-velocitytracker-architecture-strategies--mathematics)
2. [Android Native Input Pipeline, Batching, Resampling & `MotionPredictor`](#2-android-native-input-pipeline-batching-resampling--motionpredictor)
3. [Palm Rejection, Multi-Touch Cancellation & Gesture Classifications](#3-palm-rejection-multi-touch-cancellation--gesture-classifications)
4. [`OverScroller` / `SplineOverScroller` Fling Physics & `EdgeEffect` Stretch](#4-overscroller--splineoverscroller-fling-physics--edgeeffect-stretch)
5. [View Hierarchy Interception, Paging & System Edge Gestures](#5-view-hierarchy-interception-paging--system-edge-gestures)
6. [Cross-Cutting Design Lessons for Web / JS Gesture Libraries (e.g., Hammer.js)](#6-cross-cutting-design-lessons-for-web--js-gesture-libraries-eg-hammerjs)
7. [Unverified / Not Directly Confirmed Details](#7-unverified--not-directly-confirmed-details)

---

## 1. `VelocityTracker` Architecture, Strategies & Mathematics

Primary sources inspected:
- Native implementation (`refs/heads/main`, blob `613a0df040f340828342f510fe343bde71f38117`): https://android.googlesource.com/platform/frameworks/native/+/refs/heads/main/libs/input/VelocityTracker.cpp
- Historical pre-Android-14 native implementation (`d1af812`, blob `7f6b1576cf4e6cd75310f9027210d62ce496ea76`): https://android.googlesource.com/platform/frameworks/native/+/d1af812/libs/input/VelocityTracker.cpp
- Android 14 (2023) `VelocityTracker.h` / axis-based refactor diff (`116bf964e219e50a92ac89eea14cc07ba526630c`): https://android.googlesource.com/platform/frameworks/native/+/116bf964e219e50a92ac89eea14cc07ba526630c%5E2..116bf964e219e50a92ac89eea14cc07ba526630c/
- Java wrapper (`refs/heads/main`, blob `27176a4c20947f6ff94893df30f9d5b8f164c8af`): https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/VelocityTracker.java
- Historical AIDL constants snapshot (`bd25272fd2`, blob `829bbdd0b762e72386b4ee0ca18be09044f04644`): https://android.googlesource.com/platform/frameworks/native/+/bd25272fd2/libs/input/android/os/IInputConstants.aidl
- Official Android gesture movement guide: https://developer.android.com/develop/ui/views/touch-and-input/gestures/movement

### 1.1 `Strategy` Enum & All 10 Algorithms (+ `DEFAULT`)

In Android's native `VelocityTracker` (`include/input/VelocityTracker.h`, backed by `android.os.IInputConstants.VELOCITY_TRACKER_STRATEGY_*`), there are 11 `Strategy` enum entries (10 concrete strategies plus `DEFAULT = -1`, with bounds `MIN = 0` and `MAX = LEGACY`). The Java wrapper maps each strategy to a string identifier in [`VelocityTracker.java`](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/VelocityTracker.java):

| C++ `VelocityTracker::Strategy` | Java `VELOCITY_TRACKER_STRATEGY_*` (`@hide`) | String Name | Underlying C++ Class | Polynomial Degree / Mode | Weighting | Differential Axis Support (`deltaValues`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `DEFAULT` (`-1`) | `VELOCITY_TRACKER_STRATEGY_DEFAULT` | — | Per-axis lookup (`DEFAULT_STRATEGY_BY_AXIS`) | Axis-dependent | Axis-dependent | Yes (routes `AXIS_SCROLL` to `IMPULSE`) |
| `IMPULSE` | `VELOCITY_TRACKER_STRATEGY_IMPULSE` | `"impulse"` | `ImpulseVelocityTrackerStrategy` | Kinetic-energy / work integration | None | **Yes** (`mDeltaValues`) |
| `LSQ1` | `VELOCITY_TRACKER_STRATEGY_LSQ1` | `"lsq1"` | `LeastSquaresVelocityTrackerStrategy` | Degree 1 (linear) | `Weighting::NONE` | No (planar cumulative only) |
| `LSQ2` | `VELOCITY_TRACKER_STRATEGY_LSQ2` | `"lsq2"` | `LeastSquaresVelocityTrackerStrategy` | Degree 2 (quadratic; fast path) | `Weighting::NONE` | No |
| `LSQ3` | `VELOCITY_TRACKER_STRATEGY_LSQ3` | `"lsq3"` | `LeastSquaresVelocityTrackerStrategy` | Degree 3 (cubic) | `Weighting::NONE` | No |
| `WLSQ2_DELTA` | `VELOCITY_TRACKER_STRATEGY_WLSQ2_DELTA` | `"wlsq2-delta"` | `LeastSquaresVelocityTrackerStrategy` | Degree 2 (quadratic) | `Weighting::DELTA` | No |
| `WLSQ2_CENTRAL` | `VELOCITY_TRACKER_STRATEGY_WLSQ2_CENTRAL` | `"wlsq2-central"` | `LeastSquaresVelocityTrackerStrategy` | Degree 2 (quadratic) | `Weighting::CENTRAL` | No |
| `WLSQ2_RECENT` | `VELOCITY_TRACKER_STRATEGY_WLSQ2_RECENT` | `"wlsq2-recent"` | `LeastSquaresVelocityTrackerStrategy` | Degree 2 (quadratic) | `Weighting::RECENT` | No |
| `INT1` | `VELOCITY_TRACKER_STRATEGY_INT1` | `"int1"` | `IntegratingVelocityTrackerStrategy` | Degree 1 (1st-order IIR velocity filter) | Exponential (`α`) | No |
| `INT2` | `VELOCITY_TRACKER_STRATEGY_INT2` | `"int2"` | `IntegratingVelocityTrackerStrategy` | Degree 2 (2nd-order IIR accel + velocity) | Exponential (`α`) | No |
| `LEGACY` | `VELOCITY_TRACKER_STRATEGY_LEGACY` | `"legacy"` | `LegacyVelocityTrackerStrategy` | Duration-weighted average (pre-ICS) | Duration-weighted | No |

*Note on exact integer discriminants*: `DEFAULT = -1`, `MIN = 0`, and `MAX = LEGACY` are verbatim-verified in `VelocityTracker.h`; the exact integer assignments of `IMPULSE` through `LEGACY` in modern `IInputConstants.aidl` were not directly read and are noted in [Section 7](#7-unverified--not-directly-confirmed-details).

### 1.2 Default Strategies: Planar vs. Differential Axes (Historical & Modern Android 13–16)

In AOSP `main` ([`VelocityTracker.cpp`, blob `613a0df0`](https://android.googlesource.com/platform/frameworks/native/+/refs/heads/main/libs/input/VelocityTracker.cpp)), default strategies are defined per axis via `DEFAULT_STRATEGY_BY_AXIS`:

- **Planar axes (`PLANAR_AXES`)**:
  - `AMOTION_EVENT_AXIS_X` → **`Strategy::LSQ2`** (unweighted degree-2 least squares)
  - `AMOTION_EVENT_AXIS_Y` → **`Strategy::LSQ2`** (unweighted degree-2 least squares)
- **Differential axes (`DIFFERENTIAL_AXES`, `deltaValues = true`)**:
  - `AMOTION_EVENT_AXIS_SCROLL` → **`Strategy::IMPULSE`** (custom strategy overrides are explicitly **disallowed** for differential axes inside `configureStrategy`).

> **Important Historical Gotcha**: `VelocityTracker.cpp` still contains a `DEBUG_IMPULSE` diagnostic block with the comment `// TODO(b/134179997): delete this block once the switch to 'impulse' is complete.` Despite that planned migration, AOSP `main` (`613a0df0`) **kept `Strategy::LSQ2` as the default for planar `X`/`Y` touch axes**, while adopting `Strategy::IMPULSE` as the default (and sole allowed strategy) for differential `AXIS_SCROLL` (e.g., rotary encoders, scroll wheels). Prior to Android 4.0 (Ice Cream Sandwich), Android used `LEGACY`. System-wide debug overrides are queried in modern Android via `InputManagerGlobal.getInstance().getVelocityTrackerStrategy()` (historically the `debug.velocitytracker.strategy` system property in [`d1af812`](https://android.googlesource.com/platform/frameworks/native/+/d1af812/libs/input/VelocityTracker.cpp)).

### 1.3 Complete Table of Verified `VelocityTracker` Constants

| Constant | Scope / Class | Exact Value | Notes |
| :--- | :--- | :--- | :--- |
| `NANOS_PER_MS` | `VelocityTracker.cpp` | `1000000` (10⁶ ns) | Time unit conversion |
| `SECONDS_PER_NANO` | `VelocityTracker.cpp` | `1E-9` | Converts ns timestamps to seconds (internal velocity unit is units/sec) |
| `ASSUME_POINTER_STOPPED_TIME` | `VelocityTracker` | `40ms` (`40 * 1000000` ns) | Enforced inside `VelocityTracker` itself, **not** inside individual strategy classes! |
| `MAX_DEGREE` | `VelocityTracker` (formerly `Estimator`) | `4` | Upper bound on polynomial degree |
| `HISTORY_SIZE` | `AccumulatingVelocityTrackerStrategy` | `20` | `RingBuffer<Movement>` capacity shared by `LeastSquares`, `Impulse`, and `Legacy` |
| `HORIZON` (LeastSquares) | `LeastSquaresVelocityTrackerStrategy` | `100 * 1000000` ns (`100 ms`) | `maintainHorizonDuringAdd = true` |
| `HORIZON` (Impulse) | `ImpulseVelocityTrackerStrategy` | `100 * 1000000` ns (`100 ms`) | `maintainHorizonDuringAdd = true` |
| `HORIZON` (Legacy) | `LegacyVelocityTrackerStrategy` | `200 * 1000000` ns (`200 ms`) | `maintainHorizonDuringAdd = false`. **AOSP comment bug**: source comment says `// 100 ms` next to `200 * 1000000`! |
| `MIN_DURATION` (Legacy) | `LegacyVelocityTrackerStrategy` | `10 * 1000000` ns (`10 ms`) | Minimum span from oldest sample for inclusion |
| `MIN_TIME_DELTA` | `IntegratingVelocityTrackerStrategy` | `2 * NANOS_PER_MS` (`2 ms`) | Drops updates closer than 2 ms apart |
| `FILTER_TIME_CONSTANT` | `IntegratingVelocityTrackerStrategy` | `0.010f` (`10 ms`) | Low-pass filter time constant $\tau$ |
| Singular norm guard | `solveLeastSquares` | `0.000001f` ($10^{-6}$) | Rejects degenerate QR columns |
| `sPool` capacity | `VelocityTracker.java` | `2` (`SynchronizedPool<VelocityTracker>(2)`) | Recycled **only** when `mStrategy == VELOCITY_TRACKER_STRATEGY_DEFAULT` |
| `ACTIVE_POINTER_ID` | `VelocityTracker.java` | `-1` | Sentinel meaning active/primary pointer |

### 1.4 Event Lifecycle, Resampled-Sample Filtering, Duplicate Timestamps & Lift-Off Handling

In `VelocityTracker::addMovement(const MotionEvent&)` ([`VelocityTracker.cpp`](https://android.googlesource.com/platform/frameworks/native/+/refs/heads/main/libs/input/VelocityTracker.cpp)):

1. **Per-action routing**:
   - `ACTION_DOWN` / `ACTION_HOVER_ENTER`: calls `clear()`, then records `PLANAR_AXES` (`X`, `Y`).
   - `ACTION_POINTER_DOWN`: calls `clearPointer(pointerId)` (clearing happens on **down**, not up, so callers can still query the lifted pointer's velocity after `ACTION_POINTER_UP`), then records `PLANAR_AXES`.
   - `ACTION_MOVE` / `ACTION_HOVER_MOVE`: records `PLANAR_AXES` for all pointers.
   - `ACTION_POINTER_UP`: if `event.getFlags() & AMOTION_EVENT_FLAG_CANCELED` is set (Android 13+ single-pointer cancellation / palm rejection), calls `clearPointer(actionId)` and returns immediately. Otherwise falls through to `ACTION_UP`.
   - `ACTION_UP`: computes `delaySinceLastEvent = event.getEventTime() - mLastEventTime`. If `delaySinceLastEvent > ASSUME_POINTER_STOPPED_TIME` (`40ms`), erases **all** `PLANAR_AXES` strategies so velocity reads zero. **Returns without adding the `ACTION_UP` coordinate sample**, because `ACTION_UP` repeats the last known position (and finger lift-off often exhibits capacitive roll jitter or a delayed release timestamp).
   - `ACTION_SCROLL`: records `AMOTION_EVENT_AXIS_SCROLL`.
   - `ACTION_CANCEL`: calls `clear()` and returns.
2. **Inter-event stop reset**: Inside `addMovement(eventTime, pointerId, axis, position)`, if `eventTime - mLastEventTime > ASSUME_POINTER_STOPPED_TIME` (`40ms`), `mConfiguredStrategies.clear()` purges all history (note: historical [`d1af812`](https://android.googlesource.com/platform/frameworks/native/+/d1af812/libs/input/VelocityTracker.cpp) used `>=` rather than `>`).
3. **Historical iteration & resampled-point skipping**: Iterates `h = 0` through `historySize` **inclusive** (in native `MotionEvent`, `h == historySize` denotes the current sample, while `0..historySize - 1` are batched historical samples). For each pointer `i` and sample `h`, explicitly executes:
   ```cpp
   if (event.isResampled(i, h)) {
       continue;
   }
   ```
   This guarantees that synthetic interpolated/extrapolated coordinates added by `InputConsumer::resampleTouch` ([Section 2.3](#23-exact-resampling-algorithm-in-inputtransportcpp)) **never pollute** velocity regression or impulse integration.
4. **Duplicate timestamps**: In `AccumulatingVelocityTrackerStrategy::addMovement`, if `movements[size - 1].eventTime == eventTime`, the tail element is popped and replaced with the newly arrived movement. This prevents zero-division (`dt == 0`) when an `ACTION_MOVE` and `ACTION_POINTER_DOWN` share an identical kernel timestamp.
5. **Horizon maintenance**: When `maintainHorizonDuringAdd == true` (`LeastSquares` and `Impulse`), older samples whose age exceeds `mHorizonNanos` (`100 ms`) relative to the newest sample are evicted on insertion.
6. **Unit scaling & clamping (`getComputedVelocity`)**:
   ```cpp
   std::clamp(*velocity * units / 1000, -maxVelocity, maxVelocity)
   ```
   Because internal time differences are converted with `SECONDS_PER_NANO = 1E-9`, `*velocity` is in **units/second** (px/s for `X`/`Y`). Passing `units = 1000` returns px/s; `units = 1` returns px/ms.

> **Subtle API Caveat**: Android's official developer guide sometimes tells developers to call `addMovement(event)` on `ACTION_UP` before `computeCurrentVelocity()`. In native code, calling `addMovement` on `ACTION_UP` is beneficial **specifically** because it triggers the `40ms` stop-detection check (preventing a stale fling if the user held their finger still for >40 ms before lifting), *not* because it appends a position sample.

### 1.5 `LeastSquaresVelocityTrackerStrategy` — Full Math & QR Solver

Given `size` chronological movements $\{(t_h, y_h)\}_{h=0}^{m-1}$ within the 100 ms horizon (`m ≤ 20`):

1. **Degree downgrade**:
   - If `degree > m - 1`, set `degree = m - 1`.
   - If `degree <= 0` (i.e., 0 or 1 sample), return `std::nullopt`.
   - Thus with 2 samples, `LSQ2` automatically downgrades to linear (`degree = 1`, simple secant slope).
2. **Time shifting (`t = 0` at newest sample)**:
   $$x_h = -(t_{m-1} - t_h) \times 10^{-9} \le 0, \qquad x_{m-1} = 0$$
   Fitting a degree-$d$ polynomial $p(x) = \sum_{j=0}^{d} B_j x^j$, the instantaneous velocity at the newest sample (`x = 0`) is simply the linear coefficient:
   $$v(t_{m-1}) = p'(0) = B_1$$
   Shifting the origin to $t_{m-1}$ eliminates large timestamp magnitudes (improving numerical conditioning of the Vandermonde matrix) and makes derivative evaluation trivial.

3. **Fast Path: `solveUnweightedLeastSquaresDeg2` (~2× speedup)**:
   Invoked whenever `degree == 2 && mWeighting == Weighting::NONE` (the default `LSQ2` case with $m \ge 3$ points). Let $N = m$. It accumulates seven raw sums:
   $$s_{x} = \sum x_i,\quad s_{x^2} = \sum x_i^2,\quad s_{x^3} = \sum x_i^3,\quad s_{x^4} = \sum x_i^4$$
   $$s_{y} = \sum y_i,\quad s_{xy} = \sum x_i y_i,\quad s_{x^2 y} = \sum x_i^2 y_i$$
   Eliminating the intercept $B_0$ analytically via mean-centered cross-products yields a $2 \times 2$ normal system:
   $$S_{xx} = s_{x^2} - \frac{s_x^2}{N}, \qquad S_{xy} = s_{xy} - \frac{s_x s_y}{N}, \qquad S_{xx^2} = s_{x^3} - \frac{s_x s_{x^2}}{N}$$
   $$S_{x^2 y} = s_{x^2 y} - \frac{s_{x^2} s_y}{N}, \qquad S_{x^2 x^2} = s_{x^4} - \frac{s_{x^2}^2}{N}$$
   $$\Delta = S_{xx} S_{x^2 x^2} - S_{xx^2}^2$$
   If $\Delta = 0$, return `std::nullopt`. Otherwise, Cramer's rule gives $B_1$ directly:
   $$B_1 = \frac{S_{xy} S_{x^2 x^2} - S_{x^2 y} S_{xx^2}}{\Delta}$$

4. **General Path: `solveLeastSquares` (Modified Gram-Schmidt QR Decomposition)**:
   Let $n = d + 1$ and construct the column-major $m \times n$ weighted Vandermonde matrix $A$ and weighted observation vector $\tilde{y}$:
   $$A_{h, i} = w_h x_h^i, \qquad \tilde{y}_h = w_h y_h \qquad (0 \le h < m,\; 0 \le i < n)$$
   This minimizes the weighted sum of squared residuals:
   $$\min_{B \in \mathbb{R}^n} \| A B - \tilde{y} \|_2^2 = \min_{B} \sum_{h=0}^{m-1} w_h^2 \bigl(y_h - p(x_h)\bigr)^2$$
   *(AOSP docstring errata: the comment in `VelocityTracker.cpp` erroneously writes `abs(...)` instead of squared error and writes `1 / var(Y[i]) = 1 / stddev(Y[i])`, omitting the square root on variance; the actual C++ implementation correctly minimizes squared residuals weighted by $w_h^2$.)*

   The solver computes the thin QR factorization $A = Q_1 R_1$ ($Q_1 \in \mathbb{R}^{m \times n}$ orthonormal columns, $R_1 \in \mathbb{R}^{n \times n}$ upper triangular stored row-wise) via Modified Gram-Schmidt:
   - If any column norm satisfies $\|q_j\|_2 < 10^{-6}$ (`0.000001f`), the matrix is treated as rank-deficient and returns `false` (`std::nullopt`).
   - Solves $R_1 B = Q_1^{\mathsf{T}} \tilde{y}$ by back-substitution and returns $B_1$ (`outB[1]`).

5. **Piecewise-Linear Weight Functions (`chooseWeight`)**:
   Let $\Delta t_i = (t_{i+1} - t_i) \times 10^{-6}$ ms (interval to *next* sample) and $a_i = (t_{m-1} - t_i) \times 10^{-6}$ ms (age relative to *newest* sample):

   - **`Weighting::NONE`**:
     $$w_i = 1.0$$
   - **`Weighting::DELTA`** (down-weights clustered/bursty samples spaced $< 10\text{ ms}$ apart):
     $$w_i = \begin{cases} 1.0 & i = m - 1 \\ 0.5 & \Delta t_i < 0 \\ 0.5 + 0.05\,\Delta t_i & 0 \le \Delta t_i < 10 \\ 1.0 & \Delta t_i \ge 10 \end{cases}$$
   - **`Weighting::CENTRAL`** (trapezoidal window peaking in $[10, 50)\text{ ms}$ age — down-weights both very noisy newest lift-off points and stale tail points):
     $$w_i = \begin{cases} 0.5 & a_i < 0 \\ 0.5 + 0.05\,a_i & 0 \le a_i < 10 \\ 1.0 & 10 \le a_i < 50 \\ 0.5 + 0.05\,(60 - a_i) & 50 \le a_i < 60 \\ 0.5 & a_i \ge 60 \end{cases}$$
   - **`Weighting::RECENT`** (full weight inside 50 ms, linear decay from 1.0 to 0.5 over $[50, 100)\text{ ms}$):
     $$w_i = \begin{cases} 1.0 & a_i < 50 \\ 0.5 + 0.01\,(100 - a_i) & 50 \le a_i < 100 \\ 0.5 & a_i \ge 100 \end{cases}$$

6. **Coefficient of Determination ($R^2$) Confidence (Removed in Android 14)**:
   In pre-Android-14 AOSP ([`d1af812`](https://android.googlesource.com/platform/frameworks/native/+/d1af812/libs/input/VelocityTracker.cpp)), `solveLeastSquares` computed a weighted $R^2$ (`outDet`) using the **unweighted** mean $\bar{y} = \frac{1}{m}\sum_{h=0}^{m-1} y_h$:
   $$\text{SS}_{\text{err}} = \sum_{h=0}^{m-1} w_h^2 \bigl(y_h - p(x_h)\bigr)^2, \qquad \text{SS}_{\text{tot}} = \sum_{h=0}^{m-1} w_h^2 (y_h - \bar{y})^2$$
   $$R^2 = \begin{cases} 1 - \dfrac{\text{SS}_{\text{err}}}{\text{SS}_{\text{tot}}} & \text{SS}_{\text{tot}} > 10^{-6} \\ 1 & \text{otherwise} \end{cases}$$
   The 2D `Estimator` combined planar confidence as `confidence = xdet * ydet`. In the 2023 Android 14 refactor ([`116bf964`](https://android.googlesource.com/platform/frameworks/native/+/116bf964e219e50a92ac89eea14cc07ba526630c%5E2..116bf964e219e50a92ac89eea14cc07ba526630c/)), `VelocityTracker` became strictly 1D per axis, the `Estimator` struct was removed, and `sserr`/`sstot` are now computed only under `if (DEBUG_STRATEGY)`.

### 1.6 `ImpulseVelocityTrackerStrategy` — Physical Model, Derivation & Edge Cases

`ImpulseVelocityTrackerStrategy` models the scrolling surface as a unit-mass ($m = 1$) physical object whose signed kinetic energy $W$ ("work") is updated by discrete finger impulses:

$$E = \frac{1}{2} m v^2 \;\xrightarrow{m=1}\; W = \frac{1}{2} \operatorname{sgn}(v)\, v^2, \qquad \mathrm{d}W = F\,\mathrm{d}x = m \frac{\mathrm{d}v}{\mathrm{d}t}\,\mathrm{d}x = m v\,\mathrm{d}v$$

Inverse mapping (`kineticEnergyToVelocity(float work)`):
```cpp
static float kineticEnergyToVelocity(float work) {
    static constexpr float sqrt2 = 1.41421356237f;
    return (work < 0 ? -1.0 : 1.0) * sqrtf(fabsf(work)) * sqrt2;
}
```
$$\text{v}(W) = \operatorname{sgn}(W) \sqrt{2\,|W|}$$

For chronological samples $i = 0, 1, \dots, m - 2$ (initialized with `work = 0`):
$$\Delta x_i = \begin{cases} y_{i+1} & \text{if } \texttt{mDeltaValues} = \text{true (differential axis)} \\ y_{i+1} - y_i & \text{if } \texttt{mDeltaValues} = \text{false (planar axis)} \end{cases}$$
$$v_{\text{curr}} = \frac{\Delta x_i}{(t_{i+1} - t_i) \times 10^{-9}}, \qquad v_{\text{prev}} = \operatorname{sgn}(W)\sqrt{2\,|W|}$$
$$W \leftarrow W + (v_{\text{curr}} - v_{\text{prev}})\,|v_{\text{curr}}|$$
$$\text{if } i = 0:\quad W \leftarrow \frac{1}{2}\,W$$

Final result: `return kineticEnergyToVelocity(work)`. *(Edge-case difference from `LSQ`: when `size == 1`, `Impulse` returns `0.0f` rather than `std::nullopt`.)*

**Algebraic Analysis & Why Android Created Impulse**:
1. **Constant-velocity exactness (why `if (i == 0) work *= 0.5`)**:
   Suppose $v_{\text{curr}} = v$ for every step. At $i = 0$, $v_{\text{prev}} = 0$, so raw `work` becomes $v|v|$. Halving yields $W_1 = \tfrac{1}{2}v|v|$, whose velocity is $\operatorname{sgn}(v)\sqrt{2 \cdot \tfrac{1}{2}v^2} = v$. Every subsequent step then has $v_{\text{curr}} - v_{\text{prev}} = 0$, leaving $W$ unchanged and recovering exact velocity $v$.
2. **Immunity to trailing duplicate coordinates / finger lift stalls**:
   If the final sample repeats the prior coordinate ($\Delta x = 0 \implies v_{\text{curr}} = 0$), then $\Delta W = (0 - v_{\text{prev}})|0| = 0$: **zero work is done**, cleanly preserving momentum. This directly matches the `VelocityTracker.java` Javadoc: *"Works with duplicate coordinates, unclean finger liftoff."* By contrast, in `LSQ2`, a trailing zero-displacement sample bends the fitted parabola downward at $t = 0$, sharply underestimating velocity or even flipping its sign!
3. **High-speed fast flick weighting**:
   Because the impulse term scales with $|v_{\text{curr}}|$, brief high-velocity segments carry more energy than slow jitter segments (analogous to physical kinetic energy), making it resilient to noisy low-speed touch pads and discrete scroll-wheel ticks.
4. **Abrupt sign-reversal overshoot**:
   Unlike the exact trapezoidal kinetic energy step $\Delta E = (v_{\text{curr}} - v_{\text{prev}})\frac{v_{\text{curr}} + v_{\text{prev}}}{2}$, Android's right-endpoint rule uses $|v_{\text{curr}}|$. On an instantaneous reversal from $+v$ ($W_1 = +\tfrac{1}{2}v^2$) to $-v$, $\Delta W = (-v - v)|-v| = -2v^2 \implies W_2 = -\tfrac{3}{2}v^2$, yielding $v_{\text{out}} = -\sqrt{3}\,v \approx -1.732\,v$.

### 1.7 `LSQ2` vs. `Impulse` Comparison

| Property | `LSQ2` (`LeastSquaresVelocityTrackerStrategy`, deg 2) | `Impulse` (`ImpulseVelocityTrackerStrategy`) |
| :--- | :--- | :--- |
| **Mathematical Model** | Unweighted quadratic OLS evaluated at $t = 0$ | Unit-mass signed kinetic energy integration |
| **Default Axis in AOSP `main`** | `AXIS_X`, `AXIS_Y` | `AXIS_SCROLL` (differential) |
| **Smooth acceleration (constant $a$)** | **Exact** (zero bias on quadratic $y(t) = y_0 + v_0 t + \tfrac{1}{2}at^2$) | Slightly over-responsive to last step velocity due to $|v_{\text{curr}}|$ right-endpoint rule |
| **Trailing duplicate / slow lift-off point** | **Vulnerable** — parabola arches over and can under-estimate or flip sign | **Immune to exact duplicates** ($v_{\text{curr}} = 0 \implies \Delta W = 0$) |
| **Differential / discrete ticks** | Not supported (`deltaValues` unsupported) | **Supported natively** (`mDeltaValues = true`) |
| **Single sample (`size == 1`)** | Returns `std::nullopt` | Returns `0.0f` |
| **Low sample count (`size == 2`)** | Downgrades to `LSQ1` (exact secant slope) | Exact secant slope (via `i == 0` halving) |
| **Horizon & buffer** | 100 ms, 20 samples | 100 ms, 20 samples |
| **Cost per query** | 1 loop over ≤20 points (7 sums + $2 \times 2$ Cramer fast path) | 1 loop over ≤20 points (1 `sqrtf` per step) |

### 1.8 `IntegratingVelocityTrackerStrategy` (`INT1`/`INT2`) & `LegacyVelocityTrackerStrategy`

- **`IntegratingVelocityTrackerStrategy`** (stateful 1-step IIR, no ring buffer):
  - Drops samples with $\Delta t < \texttt{MIN\_TIME\_DELTA} = 2\text{ ms}$.
  - Low-pass blending factor with $\tau = \texttt{FILTER\_TIME\_CONSTANT} = 0.010\text{ s}$ (`10 ms`) and $\Delta t$ in seconds:
    $$\alpha = \frac{\Delta t}{0.010 + \Delta t}, \qquad v_{\text{inst}} = \frac{y - y_{\text{prev}}}{\Delta t}$$
  - **`INT1` (degree 1)**:
    $$v \leftarrow v + (v_{\text{inst}} - v)\,\alpha$$
  - **`INT2` (degree 2)**:
    $$a \leftarrow a + \left(\frac{v_{\text{inst}} - v}{\Delta t} - a\right)\alpha, \qquad v \leftarrow v + (a\,\Delta t)\,\alpha$$
- **`LegacyVelocityTrackerStrategy`** (pre-Android 4.0 ICS):
  - `HORIZON = 200 ms` (despite erroneous `// 100 ms` comment in source), `maintainHorizonDuringAdd = false`, `MIN_DURATION = 10 ms`.
  - Scans forward from the oldest sample within 200 ms; for each sample with `duration >= 10 ms`, computes $v = (y - y_{\text{oldest}}) / \text{duration}$ and updates a duration-weighted blend:
    $$v_{\text{accum}} \leftarrow \frac{v_{\text{accum}} \cdot d_{\text{last}} + v \cdot d}{d + d_{\text{last}}}$$

### 1.9 Java API (API 34 Additions), Jetpack `VelocityTrackerCompat`, `RecyclerView` & Compose

- **`android.view.VelocityTracker`** ([`VelocityTracker.java`](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/VelocityTracker.java)):
  - **Public API 34 (`UPSIDE_DOWN_CAKE`) additions**: `isAxisSupported(int axis)`, `getAxisVelocity(int axis)`, `getAxisVelocity(int axis, int id)`, adding first-class support for `MotionEvent.AXIS_SCROLL` alongside `AXIS_X` and `AXIS_Y`.
  - **Hidden strategy APIs (`@hide`)**: Contrary to common misconception, `VELOCITY_TRACKER_STRATEGY_*`, `obtain(int strategy)`, `obtain(String strategy)` (`@Deprecated @UnsupportedAppUsage`), and `getStrategyId()` are **`@hide`** (not public SDK APIs). Apps cannot select strategies directly via the public `android.view.VelocityTracker` SDK.
  - **`computeCurrentVelocity(int units)` / `computeCurrentVelocity(int units, float maxVelocity)`**: single-arg overload defaults `maxVelocity` to `Float.MAX_VALUE`. `maxVelocity` must be positive.
- **Jetpack `androidx.core.view.VelocityTrackerCompat`** ([API reference](https://developer.android.com/reference/androidx/core/view/VelocityTrackerCompat)): wraps Android 14's per-axis velocity APIs and partners with `DifferentialMotionFlingController` / `DifferentialMotionFlingTarget` (verified present in `androidx/core/view` directory listing: https://android.googlesource.com/platform/frameworks/support/+/refs/heads/androidx-main/core/core/src/main/java/androidx/core/view).
- **Jetpack Compose `VelocityTracker1D`**: exposes `VelocityTracker1D.Strategy.Lsq2` (non-differential only) and `VelocityTracker1D.Strategy.Impulse` ([API ref](https://composables.com/jetpack-compose/androidx.compose.ui/ui/classes/VelocityTracker1D.Strategy.Lsq2/api)).
- **`RecyclerView`**: initializes `mMinFlingVelocity = vc.getScaledMinimumFlingVelocity()` (`50 dp/s` fallback) and `mMaxFlingVelocity = vc.getScaledMaximumFlingVelocity()` (`8000 dp/s` fallback) ([`RecyclerView.java`](https://android.googlesource.com/platform/frameworks/support/+/4965046/v7/recyclerview/src/android/support/v7/widget/RecyclerView.java)), passing `mMaxFlingVelocity` to `computeCurrentVelocity(1000, mMaxFlingVelocity)`.

---

## 2. Android Native Input Pipeline, Batching, Resampling & `MotionPredictor`

Primary sources inspected:
- Input architecture overview: https://source.android.com/docs/core/interaction/input
- Touch devices & evdev calibration: https://source.android.com/docs/core/interaction/input/touch-devices
- Linux kernel multi-touch protocol: https://docs.kernel.org/input/multi-touch-protocol.html
- `InputTransport.cpp` (`fad6ef537b`, blob `f6b4648d677813f2a9fda822add3d51386d50746`): https://android.googlesource.com/platform/frameworks/native/+/fad6ef537b/libs/input/InputTransport.cpp
- `InputManager.cpp` / `UnwantedInteractionBlocker` wiring diff (`4e6109a5`): https://android.googlesource.com/platform/frameworks/native/+/4e6109a52729dc127ab41c94bcac5ab027ef450e%5E1..4e6109a52729dc127ab41c94bcac5ab027ef450e/
- `Input.h` (`master`): https://android.googlesource.com/platform/frameworks/native/+/master/include/input/Input.h
- `InputDispatcher.cpp` (`refs/heads/main`): https://android.googlesource.com/platform/frameworks/native/+/refs/heads/main/services/inputflinger/dispatcher/InputDispatcher.cpp
- `MotionPredictor.cpp` (`ef2e1643`, blob `abcca345d3bf2a220e47a77ec82a605628d55901`): https://android.googlesource.com/platform//frameworks/native/+/ef2e1643f5c771bfa9eabb8a98a37f8be96691af/libs/input/MotionPredictor.cpp
- `MotionPredictor.java` (`6fd031f9`, blob `27af3000fc8bdb3b2368a431e12c0674f311e9ee`): https://android.googlesource.com/platform//frameworks/base/+/6fd031f92d5cfdee9707199b9bdbdb47f692d673/core/java/android/view/MotionPredictor.java
- Jetpack `androidx.input` releases: https://developer.android.com/jetpack/androidx/releases/input

### 2.1 End-to-End Pipeline Architecture

```text
[Touch Controller IC / Digitizer]  (IRQ, typically 120–240+ Hz)
        │  I2C / SPI
        ▼
[Linux Kernel evdev Driver]  (/dev/input/event*)
        │  Protocol Type B (ABS_MT_SLOT, ABS_MT_TRACKING_ID, SYN_REPORT)
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    system_server :: InputFlinger                        │
│                                                                         │
│  EventHub (epoll + inotify on /dev/input)                               │
│     │                                                                   │
│     ▼                                                                   │
│  InputReader  ──► MultiTouchInputMapper (calibration, display mapping)  │
│     │                                                                   │
│     ▼                                                                   │
│  UnwantedInteractionBlocker  (Android 13+: ChromeOS ML PalmRejector +   │
│     │                         PreferStylusOverTouchBlocker)             │
│     ▼                                                                   │
│  InputClassifier  (HAL motion classifier: DEEP_PRESS / AMBIGUOUS)       │
│     │                                                                   │
│     ▼                                                                   │
│  InputDispatcher  (window hit-test, spy/monitor windows, split touch,   │
│                    SLOW_INTERCEPTION_THRESHOLD = 50ms, ANR timeouts)    │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │
        InputChannel: socketpair(AF_UNIX, SOCK_SEQPACKET, 0, sockets)
        O_NONBLOCK, SO_SNDBUF = SO_RCVBUF = 32 KB (SOCKET_BUFFER_SIZE)
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                          App Process (Main Thread)                      │
│                                                                         │
│  InputConsumer (batches consecutive ACTION_MOVE samples in Looper)      │
│     │                                                                   │
│     ▼  triggered on VSYNC                                               │
│  Choreographer:                                                         │
│    1. CALLBACK_INPUT  ──► InputConsumer::consumeBatch(frameTime)        │
│                           └─ resampleTouch(sampleTime = frameTime - 5ms)│
│                           └─ ViewRootImpl → DecorView → View hierarchy  │
│    2. CALLBACK_ANIMATION                                                │
│    3. CALLBACK_INSETS_ANIMATION                                         │
│    4. CALLBACK_TRAVERSAL  (measure / layout / draw)                     │
│    5. CALLBACK_COMMIT                                                   │
└─────────────────────────────────────────────────────────────────────────┘
```

### 2.2 Linux `evdev` Multi-Touch Protocol: Type A vs. Type B

| Aspect | Protocol Type A (Obsolete) | Protocol Type B (Modern Standard) |
| :--- | :--- | :--- |
| **Contact Identity** | Anonymous; kernel does not track IDs across frames | Stateful slots indexed by `ABS_MT_SLOT` (min `0`) |
| **Per-Contact Separator** | `SYN_MT_REPORT` after every active contact | `ABS_MT_SLOT` switches active slot |
| **Frame Delimiter** | `SYN_REPORT` | `SYN_REPORT` |
| **State Reporting** | Full state of **every** active contact re-sent every frame | **Delta-only**: only axes that changed since prior frame |
| **Contact Birth / Death** | Presence = down; omission = lift; empty `SYN_MT_REPORT` + `SYN_REPORT` = all up | `ABS_MT_TRACKING_ID` assigned unique non-negative int on down; set to `-1` on lift (`input_mt_report_slot_state()`) |

**Key evdev axes** consumed by `MultiTouchInputMapper` ([Touch Devices docs](https://source.android.com/docs/core/interaction/input/touch-devices)):
- **Required**: `ABS_MT_POSITION_X`, `ABS_MT_POSITION_Y`
- **Geometry & contact**: `ABS_MT_TOUCH_MAJOR`, `ABS_MT_TOUCH_MINOR`, `ABS_MT_WIDTH_MAJOR`, `ABS_MT_WIDTH_MINOR`, `ABS_MT_ORIENTATION`, `ABS_MT_DISTANCE`
- **Force & tool**: `ABS_MT_PRESSURE`, `ABS_MT_TOOL_TYPE` (`MT_TOOL_FINGER`, `MT_TOOL_PEN`, `MT_TOOL_PALM`)
- **Slot / lifecycle**: `ABS_MT_SLOT`, `ABS_MT_TRACKING_ID`, `BTN_TOUCH`

**Coordinate mapping to display pixels**:
$$\text{displayX} = \frac{(x - \min_x) \cdot \text{displayWidth}}{\max_x - \min_x + 1}$$
(analogously for `displayY`).

**Input Device Configuration (`.idc`) calibration keys**:
- `touch.deviceType`
- `touch.orientationAware`
- `touch.size.calibration`: `none` | `geometric` | `diameter` | `area` | `default`
- `touch.pressure.calibration`: `none` | `physical` | `amplitude` | `default`
- `touch.orientation.calibration`: `none` | `interpolated` | `vector` | `default`
- `touch.distance.calibration`

### 2.3 Exact Resampling Algorithm in `InputTransport.cpp`

Because touchscreen digitizer scan rates rarely phase-lock to the display's VSYNC interval (and may run at non-integer ratios such as 120 Hz / 90 Hz / 135 Hz / 240 Hz), un-resampled batched touch events produce irregular per-frame visual deltas ("beat frequency" judder). Android solves this in `InputConsumer::consumeBatch` → `InputConsumer::resampleTouch` ([`InputTransport.cpp`, blob `f6b4648d`](https://android.googlesource.com/platform/frameworks/native/+/fad6ef537b/libs/input/InputTransport.cpp)).

#### Verified Constants & Flags
| Identifier | Value | Role |
| :--- | :--- | :--- |
| `RESAMPLE_LATENCY` | `5ms` | Target sample time offset behind VSYNC: `sampleTime = frameTime - 5ms` |
| `RESAMPLE_MIN_DELTA` | `2ms` (`2 * NANOS_PER_MS`) | Minimum gap between the two bracketing samples |
| `RESAMPLE_MAX_DELTA` | `20ms` (`20 * NANOS_PER_MS`) | Maximum gap for **extrapolation** (prevents extrapolating across stalls) |
| `RESAMPLE_MAX_PREDICTION` | `8ms` (`8 * NANOS_PER_MS`) | Hard cap on forward extrapolation horizon |
| `PROPERTY_RESAMPLING_ENABLED` | `"ro.input.resampling"` (default `true`) | Checked via `isTouchResamplingEnabled()` (historically `ro.input.noresample` in `14e8b01`) |
| `shouldResampleTool` | `ToolType::FINGER`, `ToolType::UNKNOWN` | **Does NOT resample stylus or mouse** |

#### Eligibility
Resampling applies **only** to `ACTION_MOVE` events for pointer sources, and only to pointers whose `ToolType` passes `shouldResampleTool` (`FINGER` or `UNKNOWN`). The target timestamp is:
$$t_{\text{sample}} = t_{\text{frame}} - 5\text{ ms}$$
Why 5 ms *behind* VSYNC? Touch packets sampled just before `frameTime` are often still in flight (IC → kernel → InputFlinger → socket); targeting `frameTime - 5ms` maximizes the probability that a real future sample `next` already exists in the queue, preferring **interpolation** (zero overshoot) over **extrapolation**.

#### Case 1: Linear Interpolation (`next != nullptr`)
When a real sample `future` with `future.eventTime > sampleTime` is already waiting in the batch after `current`:
$$\Delta t = t_{\text{future}} - t_{\text{current}}$$
Requires $\Delta t \ge 2\text{ ms}$ (`RESAMPLE_MIN_DELTA`). Computes:
$$\alpha = \frac{t_{\text{sample}} - t_{\text{current}}}{\Delta t} \in (0, 1)$$
$$p_{\text{resampled}} = \text{lerp}(p_{\text{current}},\, p_{\text{future}},\, \alpha) = p_{\text{current}} + \alpha\,(p_{\text{future}} - p_{\text{current}})$$

#### Case 2: Capped Linear Extrapolation (`next == nullptr && touchState.historySize >= 2`)
When no sample lies past `sampleTime`, uses `current` ($h = 0$) and the immediately prior sample `other = touchState.getHistory(1)`:
$$\Delta t = t_{\text{current}} - t_{\text{other}}$$
Requires $2\text{ ms} \le \Delta t \le 20\text{ ms}$ (`RESAMPLE_MIN_DELTA` to `RESAMPLE_MAX_DELTA`). The target timestamp is doubly capped — at **both** half the input sampling period ($\Delta t / 2$) **and** `8 ms`:
$$t_{\text{sample}}' = \min\!\Bigl(t_{\text{sample}},\; t_{\text{current}} + \min\!\bigl(\tfrac{\Delta t}{2},\; 8\text{ ms}\bigr)\Bigr)$$
Then:
$$\alpha = \frac{t_{\text{current}} - t_{\text{sample}}'}{\Delta t} < 0$$
$$p_{\text{resampled}} = \text{lerp}(p_{\text{current}},\, p_{\text{other}},\, \alpha) = p_{\text{current}} + \frac{t_{\text{sample}}' - t_{\text{current}}}{t_{\text{current}} - t_{\text{other}}}\,(p_{\text{current}} - p_{\text{other}})$$
*(At 120 Hz touch where $\Delta t = 8.33\text{ ms}$, extrapolation is capped at `4.17 ms`, not `8 ms`; the `8 ms` cap activates when $\Delta t \ge 16\text{ ms}$, i.e., ≤ 62.5 Hz touch!)*

#### Storage & Anti-Backwards-Jump Rewriting (`rewriteMessage`)
- The resampled coordinate is **appended** via `event->addSample(sampleTime, touchState.lastResample.pointers)`, making it the `MotionEvent`'s **current** (`getX()`/`getY()`/`getEventTime()`) sample while **all real hardware samples remain intact** inside `getHistoricalX()` / `getHistoricalY()` / `getHistoricalEventTime()`.
- Crucially, resampling is **not** marked via a `MotionEvent` bit flag in `Input.h` — instead, `PointerCoords` carries a per-pointer, per-sample `bool isResampled` field (`static_assert(sizeof(bool) == 1)`) ([`Input.h`](https://android.googlesource.com/platform/frameworks/native/+/master/include/input/Input.h)). `MotionEvent::isResampled(pointerIndex, historyPos)` reads this boolean, which `VelocityTracker` and `MotionPredictor` both skip.
- **Preventing backwards visual jumps (`InputConsumer::rewriteMessage`)**: If an extrapolated point overshoots or predicts ahead in time and a subsequent real sample arrives with `eventTime < state.lastResample.eventTime` **or** `recentCoordinatesAreIdentical(id)`, `rewriteMessage` overwrites the real sample's `X`/`Y` with `lastResample` and sets `isResampled = true` so scrolling never visibly steps backward.

### 2.4 `MotionPredictor` (Android 14 / API 34) & `androidx.input:input-motionprediction`

While `InputConsumer` only resamples fingers (≤8 ms) and skips styluses, Android 14 (API 34) introduced an ML-based stylus predictor exposed directly to apps for low-latency inking:

- **Java API** (`android.view.MotionPredictor`, [`MotionPredictor.java`, blob `27af3000`](https://android.googlesource.com/platform//frameworks/base/+/6fd031f92d5cfdee9707199b9bdbdb47f692d673/core/java/android/view/MotionPredictor.java)):
  - Pass-through to native object via JNI ([`android_view_MotionPredictor.cpp`](https://android.googlesource.com/platform/frameworks/base/+/e6762d4d3cc8/core/jni/android_view_MotionPredictor.cpp)) and `NativeAllocationRegistry`.
  - Constructor `MotionPredictor(@NonNull Context context)` reads device overlays `com.android.internal.R.bool.config_enableMotionPrediction` and `com.android.internal.R.integer.config_motionPredictionOffsetNanos`.
  - `record(@NonNull MotionEvent event)`: records incoming real events (throws `IllegalArgumentException` on inconsistent streams; single device per instance).
  - `@Nullable MotionEvent predict(long predictionTimeNanos)`: predicts up to `predictionTimeNanos` (`SystemClock.uptimeMillis()` timebase in nanoseconds); may stop short if model confidence is low; callers should read **both** historical samples (`getHistoricalAxisValue`) and current `getX()`/`getY()` for smooth curves.
  - `boolean isPredictionAvailable(int deviceId, int source)`: queries device & source support.
- **Native implementation** ([`MotionPredictor.cpp`, blob `abcca345`](https://android.googlesource.com/platform//frameworks/native/+/ef2e1643f5c771bfa9eabb8a98a37f8be96691af/libs/input/MotionPredictor.cpp)):
  - Backed by TensorFlow Lite (`TfLiteMotionPredictorModel` + `TfLiteMotionPredictorBuffers`).
  - Step interval in `ef2e1643`: `PREDICTION_INTERVAL_NANOS = 12500000 / 3` (≈ `4.167 ms`, i.e., **240 Hz** step rate; carried TODO `b/266747937`).
  - Supports **single-pointer `AINPUT_SOURCE_STYLUS` (`ToolType::STYLUS`)** only.
  - Skips resampled points (`event.isResampled(0, i)`).
  - Input features: raw `(x, y)` converted into relative polar coordinates $(r, \phi)$, plus `pressure`, `tilt`, and `orientation`.
  - Outputs predicted polar $(r, \phi)$ + `pressure`, converted back via `convertPrediction(axisFrom, axisTo, r, phi)` up to `timestamp + mPredictionTimestampOffsetNanos`.
- **Jetpack wrapper**: `androidx.input:input-motionprediction` (`1.0.1` released; [release notes](https://developer.android.com/jetpack/androidx/releases/input)) provides `MotionEventPredictor` (`record()`, `predict()`) wrapping platform `MotionPredictor` on API 34+ and providing fallback prediction down to API 19 (ChromeOS API 28+).

---

## 3. Palm Rejection, Multi-Touch Cancellation & Gesture Classifications

Primary sources inspected:
- `UnwantedInteractionBlocker.cpp`/`.h` & `InputClassifier.cpp`/`.h` (`4e6109a5`): https://android.googlesource.com/platform/frameworks/native/+/4e6109a52729dc127ab41c94bcac5ab027ef450e%5E1..4e6109a52729dc127ab41c94bcac5ab027ef450e/
- Android 13 large-screen palm rejection release notes: https://developer.android.com/about/versions/13/features/large-screens
- Stylus palm rejection cookbook: https://developer.android.com/develop/adaptive-apps/cookbook/stylus-palm-rejection
- `MotionEvent.FLAG_CANCELED` API diff & value: https://android.googlesource.com/platform/frameworks/base.git/+/446fee74db5e9b2b1b2d3269e974fd3e63722040%5E2..446fee74db5e9b2b1b2d3269e974fd3e63722040/ and https://learn.microsoft.com/en-us/dotnet/api/android.views.motionevent.flagcanceled?view=net-android-35.0
- NDK Input (`AMotionClassification`, axes): https://developer.android.com/ndk/reference/group/input
- API 29 diff (`MotionEvent`): https://developer.android.com/sdk/api_diff/29/changes/android.view.MotionEvent
- `AXIS_GESTURE_SWIPE_FINGER_COUNT` diff (`9602328c`): https://android.googlesource.com/platform/frameworks/native/+/9602328c9ac31fc7f0d58f040617c127b26b7601%5E2..9602328c9ac31fc7f0d58f040617c127b26b7601/

### 3.1 `UnwantedInteractionBlocker` & ChromeOS ML Palm Rejector (Android 13+)

Introduced in Android 13, `UnwantedInteractionBlocker` (`frameworks/native/services/inputflinger/UnwantedInteractionBlocker.cpp`) sits inside `InputFlinger` directly between `InputReader` and `InputClassifier`. It performs two distinct blocking layers:

1. **`PreferStylusOverTouchBlocker`**: suppresses capacitive finger touches while an active stylus pointer is down.
2. **Per-device `PalmRejector`** (`std::map<int32_t, PalmRejector> mPalmRejectors`): embeds the **Chromium / ChromeOS Ozone evdev neural palm-detection library** (`ui/events/ozone/evdev/touch_filter/palm_detection_filter.h` — `ui::PalmDetectionFilter` and `neural_stylus_palm_detection_filter_util.h`).
   - Translates Android `NotifyMotionArgs` into Chromium `::ui::InProgressTouchEvdev` structs using `SlotState` (`mSlotsByPointerId` / `mPointerIdsBySlot`).
   - Tracks already-rejected pointers in `mSuppressedPointerIds` so subsequent `MOVE` events are dropped and a single cancellation event is emitted when a previously-forwarded pointer is retroactively classified as a palm.
   - Controlled via DeviceConfig flag (requires restart, per [AOSP Touch Devices docs](https://source.android.com/docs/core/interaction/input/touch-devices)):
     ```bash
     adb shell device_config put input_native_boot palm_rejection_enabled 1
     ```

### 3.2 `MotionEvent.FLAG_CANCELED` (`0x20`, API 33) vs. Legacy `ACTION_CANCEL`

Because ML palm classifiers need a few frames of contact geometry (`TOUCH_MAJOR`/`MINOR`, `PRESSURE`, trajectory) to distinguish a palm from an intentional finger, `ACTION_DOWN` or `ACTION_POINTER_DOWN` may already have been delivered to the app before the palm is classified.

| Scenario | Android 12 (API 32) and Lower | Android 13 (API 33) and Higher |
| :--- | :--- | :--- |
| **Single pointer is a palm** | `ACTION_CANCEL` (`FLAG_CANCELED` **not** set) | `ACTION_CANCEL` **with** `FLAG_CANCELED` (`0x20` = `32`) |
| **Multi-pointer: 1 pointer is a palm while others stay down** | Plain `ACTION_POINTER_UP` (**indistinguishable** from intentional finger lift!) | `ACTION_POINTER_UP` **with** `FLAG_CANCELED` (`0x20` = `32`) — cancels *only* that pointer without aborting other active pointers |

- Native constant: `AMOTION_EVENT_FLAG_CANCELED = android::os::IInputConstants::INPUT_EVENT_FLAG_CANCELED` (`0x20` = `32`, [`Input.h`](https://android.googlesource.com/platform/frameworks/native/+/master/include/input/Input.h), [API metadata](https://learn.microsoft.com/en-us/dotnet/api/android.views.motionevent.flagcanceled?view=net-android-35.0)).
- **Important app rule**: Never check *only* `FLAG_CANCELED` (misses single-pointer `ACTION_CANCEL` on API ≤ 32). Check `actionMasked == ACTION_CANCEL || (actionMasked == ACTION_POINTER_UP && (flags & FLAG_CANCELED) != 0)`.
- `VelocityTracker` honors this automatically: on `ACTION_POINTER_UP` with `AMOTION_EVENT_FLAG_CANCELED`, it calls `clearPointer(actionId)` so rejected palms cannot trigger flings.

### 3.3 `MotionEvent.getClassification()` (`AMotionClassification`)

Verified from the NDK `android/input.h` reference ([NDK Input docs](https://developer.android.com/ndk/reference/group/input)), [`Input.h`](https://android.googlesource.com/platform/frameworks/native/+/master/include/input/Input.h), and [API 29 diff](https://developer.android.com/sdk/api_diff/29/changes/android.view.MotionEvent):

| Constant | Value | API Visibility / Introduced | Semantics & Paired Axes |
| :--- | :---: | :--- | :--- |
| `CLASSIFICATION_NONE` | `0` | Public, API 29 (Android 10) | Default; no classification available |
| `CLASSIFICATION_AMBIGUOUS_GESTURE` | `1` | Public, API 29 (Android 10) | Touch intent unclear (e.g., palm edge / slight wiggle); apps should scale touch slop and long-press timeout by `ViewConfiguration.getScaledAmbiguousGestureMultiplier()` (default **`2f`**) |
| `CLASSIFICATION_DEEP_PRESS` | `2` | Public, API 29 (Android 10) | Intentional firm force press on touchscreen (accelerates long press / context menus) |
| `CLASSIFICATION_TWO_FINGER_SWIPE` | `3` | Public (API level: see [Section 7](#7-unverified--not-directly-confirmed-details)) | Two-finger touchpad scroll gesture; paired with `AXIS_GESTURE_SCROLL_X_DISTANCE` (`50`), `AXIS_GESTURE_SCROLL_Y_DISTANCE` (`51`), `AXIS_GESTURE_X_OFFSET` (`48`), `AXIS_GESTURE_Y_OFFSET` (`49`) |
| `CLASSIFICATION_MULTI_FINGER_SWIPE` | `4` | **`@hide`** in Java ([`9602328c`](https://android.googlesource.com/platform/frameworks/native/+/9602328c9ac31fc7f0d58f040617c127b26b7601%5E2..9602328c9ac31fc7f0d58f040617c127b26b7601/)) | 3+ finger touchpad swipe (reserved for system navigation); paired with hidden `AXIS_GESTURE_SWIPE_FINGER_COUNT` (`53`) on pointer 0 |
| `CLASSIFICATION_PINCH` | `5` | Public (API level: see [Section 7](#7-unverified--not-directly-confirmed-details)) | Touchpad pinch centered around cursor; paired with `AXIS_GESTURE_PINCH_SCALE_FACTOR` (`52`) on pointer 0 |

*(Note: `AXIS_TWIST = 54` is also present in modern Android NDK headers.)*

### 3.4 Split Touch

Since Android 3.0 (Honeycomb, API 11), Android defaults to **splitting multi-touch pointers independently** across both views and windows:
- `ViewGroup.setMotionEventSplittingEnabled(true)` (`android:splitMotionEvents="true"`): lets pointer 0 interact with Child A while pointer 1 simultaneously interacts with Child B via `TouchTarget` bitmasks ([Section 5.1](#51-viewgroup-touch-dispatch--touchtarget-splitting)).
- `WindowManager.LayoutParams.FLAG_SPLIT_TOUCH`: allows multi-pointer streams outside a window to go to other windows concurrently.
- `PopupWindow.isSplitTouchEnabled()`: defaults to `true` (API 11+).

---

## 4. `OverScroller` / `SplineOverScroller` Fling Physics & `EdgeEffect` Stretch

Primary sources inspected:
- `OverScroller.java` (`refs/heads/main`, blob `abb147108cac6eb42840772fedf1e2ccf7c8db59`, complete): https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/widget/OverScroller.java
- `EdgeEffect.java` (`android16-qpr2-release`, blob `c110ab9560303925151a81aee018afc97a683d5e`, complete): https://android.googlesource.com/platform/frameworks/base/+/android16-qpr2-release/core/java/android/widget/EdgeEffect.java
- `ViewConfiguration.java` (`refs/heads/main`, blob `9e97a8eb58aa99eef967f991367655bc2e6b6f2e`): https://android.googlesource.com/platform/frameworks/base/+/master/core/java/android/view/ViewConfiguration.java

### 4.1 `OverScroller` High-Level Parameters

- `DEFAULT_DURATION = 250` ms (for `startScroll`).
- `SCROLL_MODE = 0` (uses `Scroller.ViscousFluidInterpolator` when caller passes `null` interpolator), `FLING_MODE = 1`.
- **Flywheel (`mFlywheel = true` by default)**: If `fling()` is invoked while `!isFinished()`, and the new velocity shares the **same sign on BOTH X and Y** as the current velocity (`Math.signum(velocityX) == Math.signum(oldVelX) && Math.signum(velocityY) == Math.signum(oldVelY)`), Android accumulates `velocityX += oldVelX` and `velocityY += oldVelY` (note: checking *both* axes together means a tiny orthogonal sign flip disables flywheel acceleration!).

### 4.2 `SplineOverScroller` Constants & Equations

| Constant | Exact Definition | Numerical Value |
| :--- | :--- | :--- |
| `GRAVITY` | `2000.0f` | `2000 px/s²` (used in `BALLISTIC` / `CUBIC` springback) |
| `mFlingFriction` | `ViewConfiguration.getScrollFriction()` | **`0.015f`** |
| `ppi` | `displayMetrics.density * 160.0f` | e.g., `480 ppi` at `3.0x` density (`xxhdpi`) |
| `mPhysicalCoeff` | `SensorManager.GRAVITY_EARTH * 39.37f * ppi * 0.84f` | `≈ 324.31 * ppi` px/s² (`39.37 in/m`, `0.84` tuning factor; standard `g ≈ 9.80665 m/s²`) |
| `DECELERATION_RATE` ($\gamma$) | `(float) (Math.log(0.78) / Math.log(0.9))` | **`≈ 2.3582018f`** |
| `INFLEXION` | `0.35f` | `0.35` (sets initial spline slope = $1 / 0.35 \approx 2.857$) |
| `START_TENSION` | `0.5f` | `0.5` |
| `END_TENSION` | `1.0f` | `1.0` |
| `P1` | `START_TENSION * INFLEXION` | **`0.175f`** |
| `P2` | `1.0f - END_TENSION * (1.0f - INFLEXION)` | **`0.35f`** |
| `NB_SAMPLES` | `100` | LUT arrays `SPLINE_POSITION[101]` and `SPLINE_TIME[101]` |

#### Core Fling Equations
Let $c = \texttt{mFlingFriction} \cdot \texttt{mPhysicalCoeff}$ (in $\text{px}/\text{s}^2$) and $\gamma = \texttt{DECELERATION\_RATE} \approx 2.3582018$:

1. **Log-deceleration factor (`getSplineDeceleration`)**:
   $$l(v) = \ln\!\left(\frac{\texttt{INFLEXION} \cdot |v|}{c}\right) = \ln\!\left(\frac{0.35\,|v|}{\texttt{mFlingFriction} \cdot \texttt{mPhysicalCoeff}}\right)$$

2. **Total fling distance (`getSplineFlingDistance`)**:
   $$D(v) = c \cdot \exp\!\left(\frac{\gamma}{\gamma - 1}\, l(v)\right) = c \left(\frac{0.35\,|v|}{c}\right)^{\frac{\gamma}{\gamma - 1}} \propto |v|^{1.7363}$$

3. **Total fling duration in milliseconds (`getSplineFlingDuration`)**:
   $$T(v) = \left\lfloor 1000 \cdot \exp\!\left(\frac{1}{\gamma - 1}\, l(v)\right) \right\rfloor = \left\lfloor 1000 \left(\frac{0.35\,|v|}{c}\right)^{\frac{1}{\gamma - 1}} \right\rfloor \propto |v|^{0.7363}$$

*(Physical comparison: pure constant Coulomb friction gives $D \propto |v|^2$, $T \propto |v|^1$; pure iOS-style exponential viscous drag gives $D \propto |v|^1$, $T \to \infty$ (clipped at threshold). Android's empirical power law sits **between** Coulomb and exponential drag: $D \propto |v|^{1.736}$, $T \propto |v|^{0.736}$, giving gentle short flicks strong stopping precision while letting hard flicks traverse long lists rapidly without infinite tails.)*

#### Cubic Bézier Lookup Tables (`SPLINE_POSITION[101]`, `SPLINE_TIME[101]`)
At class initialization, `SplineOverScroller` builds two 101-entry tables over $\alpha = i / 100$ ($i = 0 \dots 100$) using binary search with tolerance `1E-5` (`Math.abs(tx - alpha) < 1E-5`) on the parametric cubic Bézier curve (`coef = 3 * x * (1 - x)`):
$$t(x) = 3x(1 - x)\bigl((1 - x)P_1 + x P_2\bigr) + x^3$$
$$y(x) = 3x(1 - x)\bigl((1 - x)\,\texttt{START\_TENSION} + x\,\texttt{END\_TENSION}\bigr) + x^3$$

- **`SPLINE_POSITION[i]`**: solves $t(x) = i / 100$ for $x$, stores $y(x)$ (normalized distance as a function of normalized time).
- **`SPLINE_TIME[i]`**: solves $y(x) = i / 100$ for $x$, stores $t(x)$ (inverse LUT, used by `adjustDuration` to truncate `mDuration` accurately when `mFinal` is clamped to `[min, max]`).

**Initial-velocity consistency proof**: At $x = 0$, $t'(0) = 3 P_1 = 3 \cdot \texttt{START\_TENSION} \cdot \texttt{INFLEXION}$ and $y'(0) = 3 \cdot \texttt{START\_TENSION}$, so the initial slope is $\frac{\mathrm{d}y}{\mathrm{d}t}\big|_{t=0} = \frac{1}{\texttt{INFLEXION}}$. Multiplying by $D(v) / (T(v)/1000)$ cancels `INFLEXION` and $c$ identically, yielding launch velocity $|v|$! At $x = 1$, since `END_TENSION = 1.0f`, $y'(1) = 3(1 - 1) = 0$, so velocity reaches **exactly zero** at completion.

#### Three Internal States of `SplineOverScroller`
| State | Value | Motion Law |
| :--- | :---: | :--- |
| `SPLINE` | `0` | Piecewise-linear interpolation inside `SPLINE_POSITION` (`t = currentTime / mSplineDuration`); `mCurrVelocity = velocityCoef * mSplineDistance / mSplineDuration * 1000.0f` |
| `CUBIC` | `1` | Hermite ease-out springback from overscroll: $\Delta(t) = \operatorname{sgn} \cdot \texttt{mOver} \cdot (3t^2 - 2t^3)$, duration $T = 1000 \sqrt{-2\,\Delta / \texttt{mDeceleration}}$ ms |
| `BALLISTIC` | `2` | Parabolic overshoot after hitting `[min, max]` with residual velocity: $\Delta(t) = v t + \tfrac{1}{2} a t^2$; dynamically increases deceleration to $a = -\operatorname{sgn} \cdot v^2 / (2 \cdot \texttt{mOver})$ if unchecked trajectory would exceed `mOver` |

### 4.3 `EdgeEffect` Stretch Effect (Android 12 / API 31+) vs. Legacy Glow

Android 12 (API 31, compat change `USE_STRETCH_EDGE_EFFECT_BY_DEFAULT = 171228096L`) replaced the translucent radial `TYPE_GLOW` (`0`) overscroll arc with a hardware-accelerated `RenderNode` spring stretch `TYPE_STRETCH` (`1`) ([`EdgeEffect.java`, `android16-qpr2-release`, blob `c110ab95`](https://android.googlesource.com/platform/frameworks/base/+/android16-qpr2-release/core/java/android/widget/EdgeEffect.java); `TYPE_NONE = -1`).

#### `TYPE_STRETCH` Underdamped Spring Parameters & Damping Curve
| Constant | Value | Meaning |
| :--- | :--- | :--- |
| `NATURAL_FREQUENCY` ($\omega_0$) | `24.657` rad/s | Spring undamped natural frequency ($\approx 3.92\text{ Hz}$) |
| `DAMPING_RATIO` ($\zeta$) | `0.98` | Near-critically underdamped ($\omega_d = \omega_0\sqrt{1 - \zeta^2} \approx 4.907\text{ rad/s}$) |
| `ON_ABSORB_VELOCITY_ADJUSTMENT` | `13f` | Scales residual fling velocity absorbed at edge impact |
| `LINEAR_STRETCH_INTENSITY` | `0.016f` | Linear term weight in stretch mapping |
| `EXP_STRETCH_INTENSITY` | `0.016f` | Exponential saturation term weight in stretch mapping |
| `SCROLL_DIST_AFFECTED_BY_EXP_STRETCH` | `0.33f` | Normalized overscroll distance over which exponential stretch dominates |
| `LINEAR_VELOCITY_TAKE_OVER` | `200f` | Velocity threshold for switching to linear settlement near rest |
| `LINEAR_DISTANCE_TAKE_OVER` | `8.0` | Distance threshold for linear settlement takeover |
| `VELOCITY_THRESHOLD` | `0.01` | Equilibrium stop condition for velocity |
| `VALUE_THRESHOLD` | `0.001` | Equilibrium stop condition for displacement |

**`dampStretchVector(normalizedVec)`** maps normalized overscroll $d$ (`overscroll = |d|`) to visual stretch applied via `renderNode.stretch(vecX, vecY, mWidth, mHeight)` on a hardware `RecordingCanvas`:
$$f(d) = \operatorname{sgn}(d) \left[ 0.016\,|d| + 0.016 \left(1 - \exp\!\left(-\frac{e}{0.33}\,|d|\right)\right) \right]$$
*(At $|d| = 0.33$, the exponential term reaches $1 - e^{-e} \approx 93.4\%$ of saturation, after which stretch continues gently with linear slope `0.016` so further pulling always retains tactile responsiveness.)*

**Legacy `TYPE_GLOW` constants** (Android < 12 or software canvas): `RECEDE_TIME = 600 ms`, `PULL_TIME = 167 ms`, `PULL_DECAY_TIME = 2000 ms`, `MAX_ALPHA = 0.15f`, `GLOW_ALPHA_START = 0.09f`, `MIN_VELOCITY = 100`, `MAX_VELOCITY = 10000`.

---

## 5. View Hierarchy Interception, Paging & System Edge Gestures

Primary sources inspected:
- `ViewConfiguration.java` (`refs/heads/main`, blob `9e97a8eb`): https://android.googlesource.com/platform/frameworks/base/+/master/core/java/android/view/ViewConfiguration.java
- `ViewPager.java` (`5b614a46f6`, blob `953928ca`): https://android.googlesource.com/platform/frameworks/support/+/5b614a46f6ffb3e9ca5ab6321c12412550a4e13a/viewpager/src/main/java/androidx/viewpager/widget/ViewPager.java
- Legacy `ViewPager.java` (`jb-dev`): https://android.googlesource.com/platform/frameworks/support/+/jb-dev/v4/java/android/support/v4/view/ViewPager.java
- `RecyclerView.java`: https://android.googlesource.com/platform/frameworks/support/+/4965046/v7/recyclerview/src/android/support/v7/widget/RecyclerView.java and `TOUCH_SLOP_PAGING` diff [`150903e5`](https://android.googlesource.com/platform/frameworks/support/+/150903e517bf7c5a992674a6899e6427cd036d76%5E%21/)
- `ViewPager2` touch slop issue tracker: https://issuetracker.google.com/133032785
- `dimens.xml` (`HEAD`): https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/dimens.xml
- `ItemTouchHelper.java`: https://android.googlesource.com/platform/frameworks/base/+/master/core/java/com/android/internal/widget/helper/ItemTouchHelper.java
- `EdgeBackGestureHandler.java` (`763cb4638a`, blob `f9cdde80`): https://android.googlesource.com/platform/frameworks/base/+/763cb4638a1ed6124569b71307ca9a78373326a1/packages/SystemUI/src/com/android/systemui/statusbar/phone/EdgeBackGestureHandler.java
- `SystemGesturesPointerEventListener.java` (`refs/heads/main`, blob `a83e8c7a`): https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/services/core/java/com/android/server/wm/SystemGesturesPointerEventListener.java
- `config.xml` (`android16-release`): https://android.googlesource.com/platform/frameworks/base/+/android16-release/core/res/res/values/config.xml
- `NavigationBarModeGesturalOverlayWideBack/res/values/config.xml` (`android14-security-release`, blob `877b5f82`): https://android.googlesource.com/platform/frameworks/base/+/android14-security-release/packages/overlays/NavigationBarModeGesturalOverlayWideBack/res/values/config.xml
- `WindowManagerService.java` (`android10-c2f2-s2-release`): https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android10-c2f2-s2-release/services/core/java/com/android/server/wm/WindowManagerService.java
- Gesture navigation & Predictive Back docs:
  - https://developer.android.com/develop/ui/views/touch-and-input/gestures/gesturenav
  - https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture
  - https://developer.android.com/reference/android/window/BackEvent
  - https://developer.android.com/reference/android/window/OnBackAnimationCallback

### 5.1 `ViewGroup` Touch Dispatch & `TouchTarget` Splitting

Android's `ViewGroup.dispatchTouchEvent(MotionEvent ev)` follows a strict top-down interception + bottom-up consumption protocol:

```text
ev arrives at ViewGroup.dispatchTouchEvent(ev)
  │
  ├─ if ACTION_DOWN:
  │     cancelAndClearTouchTargets(ev)     // clear mFirstTouchTarget linked list
  │     resetTouchState()                  // ALWAYS clears FLAG_DISALLOW_INTERCEPT!
  │
  ├─ Interception check:
  │     if (actionMasked == ACTION_DOWN || mFirstTouchTarget != null):
  │         disallowIntercept = (mGroupFlags & FLAG_DISALLOW_INTERCEPT) != 0
  │         intercepted = !disallowIntercept && onInterceptTouchEvent(ev)
  │     else:
  │         intercepted = true             // ViewGroup already owns stream; NEVER calls
  │                                        // onInterceptTouchEvent again this gesture!
  │
  ├─ if !canceled && !intercepted && (ACTION_DOWN || (split && ACTION_POINTER_DOWN)):
  │     Iterate children in reverse Z / drawing order:
  │       Hit-test transformed (x, y) inside child
  │       If child already in mFirstTouchTarget (split touch): OR pointer bit into target.pointerIdBits
  │       Else call dispatchTransformedTouchEvent(ev, false, child, idBitsToAssign):
  │         If returns true → prepend new TouchTarget(child, idBits) to mFirstTouchTarget
  │
  ├─ Dispatch phase:
  │     if mFirstTouchTarget == null:
  │         dispatchTransformedTouchEvent(ev, canceled, null, ALL_POINTER_IDS)
  │         // calls super.dispatchTouchEvent(ev) → OnTouchListener → this.onTouchEvent(ev)
  │     else:
  │         Walk mFirstTouchTarget linked list:
  │           cancelChild = resetCancelNextUpFlag(target.child) || intercepted
  │           dispatchTransformedTouchEvent(ev, cancelChild, target.child, target.pointerIdBits)
  │           // If parent JUST intercepted mid-gesture, child receives synthetic ACTION_CANCEL
  │           // and target is removed & recycled! Next MOVE hits mFirstTouchTarget == null → parent onTouchEvent!
  │           If ACTION_POINTER_UP: clear lifted pointer's bit; remove target if bits == 0
```

**Three critical invariants**:
1. **`ACTION_DOWN` resets `FLAG_DISALLOW_INTERCEPT`**: A child calling `parent.requestDisallowInterceptTouchEvent(true)` can block parent interception of `ACTION_MOVE` / `ACTION_POINTER_*` / `ACTION_UP`, but can **never** block the parent's `onInterceptTouchEvent` on the next `ACTION_DOWN`.
2. **One-shot interception & child cancellation**: If a parent intercepts mid-gesture (on `ACTION_MOVE`), `dispatchTransformedTouchEvent` sends a **synthetic `ACTION_CANCEL`** to every active `TouchTarget` child on *that* event and removes them from `mFirstTouchTarget`. Because `super.dispatchTouchEvent(ev)` runs only in the `mFirstTouchTarget == null` branch, the parent's own `onTouchEvent` is **not** called on the exact `MOVE` that cancels the child — it begins receiving events starting on the *next* `ACTION_MOVE`.
3. **Split multi-touch via `TouchTarget` bitmask**: Each `TouchTarget` node stores `child`, `pointerIdBits` (32-bit mask supporting up to 32 simultaneous pointers), and `next`. When `FLAG_SPLIT_MOTION_EVENTS` is enabled, `MotionEvent.split(desiredPointerIdBits)` slices out only the pointers bound to each child, remapping `ACTION_POINTER_DOWN`/`UP` to `ACTION_DOWN`/`UP` when a child transitions between 0 and 1 active pointers.

### 5.2 `ViewConfiguration` Reference Thresholds

Fallback constants from [`ViewConfiguration.java` (`refs/heads/main`, blob `9e97a8eb`)](https://android.googlesource.com/platform/frameworks/base/+/master/core/java/android/view/ViewConfiguration.java); context-aware `ViewConfiguration.get(context)` reads `com.android.internal.R.dimen.config_*` where applicable:

| Constant | Default Value | Notes |
| :--- | :--- | :--- |
| `TOUCH_SLOP` | **`8 dp`** | `config_viewConfigurationTouchSlop` |
| `PAGING_TOUCH_SLOP` | **`16 dp`** (`TOUCH_SLOP * 2`) | `mPagingTouchSlop = mTouchSlop * 2` |
| `HANDWRITING_SLOP` | **`2 dp`** | Stylus handwriting initiation threshold |
| `HOVER_SLOP` | **`4 dp`** (`TOUCH_SLOP / 2`) | Hover movement threshold |
| `DOUBLE_TAP_TOUCH_SLOP` | **`8 dp`** | Drift tolerance during first tap of double-tap |
| `DOUBLE_TAP_SLOP` | **`100 dp`** | Max distance between first and second tap |
| `WINDOW_TOUCH_SLOP` | **`16 dp`** | Touch distance outside window bounds |
| `EDGE_SLOP` | **`12 dp`** | Multiplied by `1.5f` (`18 dp`) on `SCREENLAYOUT_SIZE_XLARGE` |
| `MINIMUM_FLING_VELOCITY` | **`50 dp/s`** | `config_viewMinFlingVelocity` |
| `MAXIMUM_FLING_VELOCITY` | **`8000 dp/s`** | `config_viewMaxFlingVelocity` |
| `SCROLL_FRICTION` | **`0.015f`** | Passed to `SplineOverScroller.mFlingFriction` |
| `OVERSCROLL_DISTANCE` | **`0 dp`** | Default max pull overscroll |
| `OVERFLING_DISTANCE` | **`6 dp`** | Default max fling bounce distance |
| `HORIZONTAL_SCROLL_FACTOR` / `VERTICAL_SCROLL_FACTOR` | **`64 dp`** | Scroll distance per rotary / wheel tick |
| `TAP_TIMEOUT` | **`100 ms`** | Delay before entering pressed visual state in scrollable containers |
| `PRESSED_STATE_DURATION` | **`64 ms`** | Minimum visible pressed-state duration |
| `DEFAULT_LONG_PRESS_TIMEOUT` | **`400 ms`** | User-configurable in Accessibility settings |
| `DOUBLE_TAP_TIMEOUT` | **`300 ms`** | Max interval between taps for double-tap |
| `DOUBLE_TAP_MIN_TIME` | **`40 ms`** | Min interval between first `UP` and second `DOWN` (debounces chatter) |
| `JUMP_TAP_TIMEOUT` | **`500 ms`** | Timeout to cancel tap after pressed transition |
| `AMBIGUOUS_GESTURE_MULTIPLIER` | **`2f`** | Scales slop/timeouts when `CLASSIFICATION_AMBIGUOUS_GESTURE` is active |

*API 34 additions*: device/axis/source-scoped overloads (`getScaledMinimumFlingVelocity(inputDeviceId, axis, source)` and `getScaledMaximumFlingVelocity(...)`) handle non-touch devices such as `SOURCE_ROTARY_ENCODER`, returning `Integer.MAX_VALUE` (min) / `Integer.MIN_VALUE` (max) for unsupported combinations so flings never trigger spuriously.

### 5.3 `ViewPager`, `ViewPager2`, `RecyclerView` & `ItemTouchHelper` Heuristics

| Component | Touch Slop | Directional Angle Check | Velocity / Distance Thresholds | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **`ViewPager`** ([`5b614a46f6`](https://android.googlesource.com/platform/frameworks/support/+/5b614a46f6ffb3e9ca5ab6321c12412550a4e13a/viewpager/src/main/java/androidx/viewpager/widget/ViewPager.java)) | `getScaledPagingTouchSlop()` (**`16 dp`**) | **`xDiff > mTouchSlop && xDiff * 0.5f > yDiff`** (must stay within $\pm\arctan(0.5) \approx \mathbf{\pm 26.57^\circ}$ of horizontal — **53.1° cone**! Upgraded from legacy `xDiff > yDiff` / `±45°` in [`jb-dev`](https://android.googlesource.com/platform/frameworks/support/+/jb-dev/v4/java/android/support/v4/view/ViewPager.java)) | `MIN_FLING_VELOCITY = 400 dp/s`, `MIN_DISTANCE_FOR_FLING = 25 dp`, `MAX_SETTLE_DURATION = 600 ms`, `DEFAULT_GUTTER_SIZE = 16 dp` (`min(measuredWidth/10, 16dp)`), `CLOSE_ENOUGH = 2 dp` | Quintic ease-out interpolator: $s(t) = (t - 1)^5 + 1$. Gutter prevents intercepting drags started in nested scroll edges. |
| **`RecyclerView`** ([`4965046`](https://android.googlesource.com/platform/frameworks/support/+/4965046/v7/recyclerview/src/android/support/v7/widget/RecyclerView.java), [`150903e5`](https://android.googlesource.com/platform/frameworks/support/+/150903e517bf7c5a992674a6899e6427cd036d76%5E%21/)) | `TOUCH_SLOP_DEFAULT`: `getScaledTouchSlop()` (`8 dp`); `TOUCH_SLOP_PAGING`: `getScaledPagingTouchSlop()` (`16 dp`) | Checks primary scroll axis against `mTouchSlop` (`canScrollHorizontally` / `canScrollVertically`); note **no** `0.5f` angle bias by default | `mMinFlingVelocity` (`50 dp/s`), `mMaxFlingVelocity` (`8000 dp/s`) | Exposes `setScrollingTouchSlop(int)` to switch between `8 dp` and `16 dp`. Copies `OverScroller` constants for fling distance estimation. |
| **`ViewPager2`** ([b/133032785](https://issuetracker.google.com/133032785)) | Internal `RecyclerViewImpl` sets `TOUCH_SLOP_PAGING` (`16 dp`) | Inherits `RecyclerView` interception (lacks `ViewPager`'s built-in `canScroll` nested tree walk; official guidance wraps same-orientation children in `NestedScrollableHost` using `requestDisallowInterceptTouchEvent`) | Uses `PagerSnapHelper` (implements `RecyclerView.OnFlingListener`) + `LinearLayoutManager` + `ScrollEventAdapter` | Supports both horizontal and vertical paging and RTL natively. |
| **`ItemTouchHelper`** ([`dimens.xml`](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/res/res/values/dimens.xml), [`ItemTouchHelper.java`](https://android.googlesource.com/platform/frameworks/base/+/master/core/java/com/android/internal/widget/helper/ItemTouchHelper.java)) | Uses `RecyclerView` `mTouchSlop` | Attaches as `RecyclerView.OnItemTouchListener` | `item_touch_helper_swipe_escape_velocity = 120dp` (**`120 dp/s`** verified in AOSP `dimens.xml`); `getSwipeThreshold` = **`0.5f`** (50% of view dimension); `item_touch_helper_swipe_escape_max_velocity` referenced (exact XML literal: see [Section 7](#7-unverified--not-directly-confirmed-details)) | Two ways to commit a swipe-to-dismiss: exceed displacement threshold (`0.5 * width`) **or** exceed escape velocity (`120 dp/s`, capped by max velocity). |

> **Why `ViewPager`'s `0.5f` Angle Cone Matters**: A naive `|dx| > |dy|` check (`±45°`) inside a horizontal pager containing vertical lists causes frequent accidental page flips during slightly diagonal thumb scrolling (thumbs naturally pivot in an arc around the carpometacarpal joint!). Narrowing horizontal capture to `|dx| * 0.5f > |dy|` (`±26.57°`) cuts accidental horizontal grabs dramatically without making deliberate side-swipes feel sluggish.

### 5.4 System Edge Gestures, Exclusion Rects & Predictive Back (Android 10–16)

#### System Gesture Spy Window & `pilferPointers()`
In [`EdgeBackGestureHandler.java` (`763cb4638a`, blob `f9cdde80`)](https://android.googlesource.com/platform/frameworks/base/+/763cb4638a1ed6124569b71307ca9a78373326a1/packages/SystemUI/src/com/android/systemui/statusbar/phone/EdgeBackGestureHandler.java):
- SystemUI registers a non-blocking global input monitor (spy window) via `InputManager.monitorGestureInput("edge-swipe", mDisplayId)` so touches start streaming to the app *and* SystemUI simultaneously.
- **Slop advantage**: `mTouchSlop = ViewConfiguration.get(context).getScaledTouchSlop() * 0.75f` — **75% of normal app touch slop** (`6 dp` when default slop is `8 dp`), allowing the system back gesture to win the race **before** the app's horizontal drag recognizer (`8 dp` or `16 dp`) triggers!
- **Decision rule**:
  - `MAX_LONG_PRESS_TIMEOUT = 250 ms` (cancels edge-back recognition if `eventTime - downTime > mLongPressTimeout`, letting users "peek" navigation drawers by pressing and holding at the screen edge).
  - Cancels immediately on `ACTION_POINTER_DOWN` (multi-touch) or if `dy > dx && dy > mTouchSlop` (vertical edge scroll).
  - When `dx > dy && dx > mTouchSlop`, calls **`mInputMonitor.pilferPointers()`**, causing `InputDispatcher` to dispatch `ACTION_CANCEL` to the app window and transfer exclusive ownership of the gesture to SystemUI.
- Complementary top/bottom system bar swipes live in [`SystemGesturesPointerEventListener.java` (`refs/heads/main`, blob `a83e8c7a`)](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/services/core/java/com/android/server/wm/SystemGesturesPointerEventListener.java): `SWIPE_TIMEOUT_MS = 500`, `MAX_TRACKED_POINTERS = 32`, `MAX_FLING_TIME_MILLIS = 5000`, checks `system_gestures_start_threshold` (+ `display_cutout_touchable_region_size`) and `system_gestures_distance_threshold`, and handles 3-finger touchpad swipes (`CLASSIFICATION_MULTI_FINGER_SWIPE` with `AXIS_GESTURE_SWIPE_FINGER_COUNT == 3`).

#### Back-Gesture Edge Insets & Sensitivity Scales
- Base non-gestural default (`core/res/res/values/config.xml`, [`android16-release`](https://android.googlesource.com/platform/frameworks/base/+/android16-release/core/res/res/values/config.xml)):
  ```xml
  <dimen name="config_backGestureInset">0dp</dimen>
  <array name="config_backGestureInsetScales">
      <item>0.60</item>
      <item>1.00</item>
      <item>1.33</item>
  </array>
  ```
- Gestural overlay verified: `NavigationBarModeGesturalOverlayWideBack` ([`android14-security-release`, blob `877b5f82`](https://android.googlesource.com/platform/frameworks/base/+/android14-security-release/packages/overlays/NavigationBarModeGesturalOverlayWideBack/res/values/config.xml)) sets `config_backGestureInset = 32dp`. (Other overlay variants such as base/Narrow/ExtraWide were not directly fetched; see [Section 7](#7-unverified--not-directly-confirmed-details).)

#### `View.setSystemGestureExclusionRects()` — 200 dp Per-Edge Cap
- Introduced in Android 10 (API 29) so apps can opt specific edge-hugging controls (seek bars, sliders, canvas handles) out of the system back gesture.
- Enforced server-side with a **200 dp vertical total limit per edge** (left and right independently), allocated **bottom-up** (closer to the bottom of the screen wins when apps request > 200 dp): `private static final int MIN_GESTURE_EXCLUSION_LIMIT_DP = 200;` in [`WindowManagerService.java` (`android10-c2f2-s2-release`)](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android10-c2f2-s2-release/services/core/java/com/android/server/wm/WindowManagerService.java).
- Exempted when the navigation bar is stickily hidden (immersive mode), for the IME (soft keyboard), and for the home/launcher activity.

#### Evolution of Predictive Back (Android 10 → 16)
| Android Version (API) | Milestone |
| :--- | :--- |
| **Android 10 (API 29)** | Full gestural navigation introduced (`EdgeBackGestureHandler`, `setSystemGestureExclusionRects` 200 dp cap, `WindowInsets.getSystemGestureInsets()`). |
| **Android 13 (API 33)** | Introduced ahead-of-time back API: `OnBackInvokedCallback` / `OnBackInvokedDispatcher`, opt-in via `android:enableOnBackInvokedCallback="true"` (plus Developer Option toggle to preview animations). |
| **Android 14 (API 34)** | Added [`BackEvent`](https://developer.android.com/reference/android/window/BackEvent) (`progress` in `[0, 1]`, `touchX`, `touchY`, `swipeEdge`) + [`OnBackAnimationCallback`](https://developer.android.com/reference/android/window/OnBackAnimationCallback) (`onBackStarted`, `onBackProgressed`, `onBackInvoked`, `onBackCancelled`) + per-activity `enableOnBackInvokedCallback` override. |
| **Android 15 (API 35)** | Removed the Developer Option gate; enabled system animations (back-to-home, cross-task, cross-activity) by default for opted-in apps ([Predictive Back guide](https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture)). |
| **Android 16 (API 36)** | Enabled predictive back by default and added `PRIORITY_SYSTEM_NAVIGATION_OBSERVER`. |

---

## 6. Cross-Cutting Design Lessons for Web / JS Gesture Libraries (e.g., Hammer.js)

1. **Velocity estimation — use a bounded ring buffer + stop-timeout purge, and offer `LSQ2` vs. `Impulse`**:
   - A 20-sample / 100 ms ring buffer (identical to Android) bounds cost to $O(1)$ per pointer event.
   - Always apply an `ASSUME_POINTER_STOPPED_TIME` (~40 ms) check **both** between consecutive `pointermove` events **and** on `pointerup` — **without** appending the `pointerup` coordinate itself (which repeats the last position and carries lift-off roll jitter).
   - Skip duplicate-timestamp samples by replacing the tail entry (`t[last] == t`) to avoid `dt = 0` infinities.
   - On the web, `PointerEvent.getCoalescedEvents()` mirrors Android's `MotionEvent.getHistorical*()` (raw hardware samples), while the outer `PointerEvent` coordinate may be browser-resampled — prefer coalesced events for velocity estimation! `Impulse` is especially forgiving when browsers deliver noisy trailing zero-delta samples at `pointerup`, whereas `LSQ2` (`solveUnweightedLeastSquaresDeg2` 7-sum fast path) excels for smooth accelerating flicks.
2. **Directional locking with asymmetric angle cones**:
   - Adopting `ViewPager`'s `|dx| * 0.5 > |dy|` (`±26.57°`) for horizontal swipe/pan inside vertically scrollable pages dramatically reduces false captures compared to `|dx| > |dy|` (`±45°`).
3. **Slop scaling & ambiguous input**:
   - Separate standard drag slop (`8 dp` ≈ 8 CSS px) from paging slop (`16 dp` = `2 × slop`), and subtract slop or rebase start coordinates when transitioning from pending to active drag to avoid an initial visual jump.
4. **Per-pointer cancellation**:
   - Mirror Android 13's `ACTION_POINTER_UP | FLAG_CANCELED` (which on the web maps directly to `pointercancel` carrying a specific `pointerId`): remove and clear velocity state for **only** the canceled `pointerId` rather than tearing down unaffected pointers in a multi-touch session.
5. **Resampling vs. prediction**:
   - If resampling touch visuals to `requestAnimationFrame`, target slightly behind the frame timestamp to maximize interpolation, cap extrapolation strictly to `min(dt / 2, 8ms)`, never extrapolate across gaps `> 20ms`, guard against backward jumps when real samples arrive (`rewriteMessage`), and **never** feed resampled points back into the velocity tracker.

---

## 7. Unverified / Not Directly Confirmed Details

The following items could not be verbatim-verified in the indexed AOSP / official docs during this session and are intentionally left unasserted rather than inferred:

| Item | Status / What Was Checked |
| :--- | :--- |
| Exact integer values of `IInputConstants.VELOCITY_TRACKER_STRATEGY_IMPULSE` through `LEGACY` | `DEFAULT = -1`, `MIN = 0`, `MAX = LEGACY`, and the member list are verified from `VelocityTracker.h` (`116bf964`) and `VelocityTracker.java` (`main`), but the modern `IInputConstants.aidl` file itself did not appear in search results (only a 2020 snapshot `bd25272fd2` predating those constants). |
| Exact API level where `CLASSIFICATION_TWO_FINGER_SWIPE` (`3`) and `CLASSIFICATION_PINCH` (`5`) became public Java SDK constants | Values `0..5` and semantics are verified verbatim from the NDK `android/input.h` reference, and API 29 is verified for `NONE`/`AMBIGUOUS_GESTURE`/`DEEP_PRESS`; the exact Java `ApiSince` level for `TWO_FINGER_SWIPE` and `PINCH` (commonly Android 14 / API 34) was not directly retrieved from `api_diff/34`. |
| Exact XML literal of `item_touch_helper_swipe_escape_max_velocity` | `item_touch_helper_swipe_escape_velocity = 120dp` is verbatim-verified from `core/res/res/values/dimens.xml`, and `item_touch_helper_swipe_escape_max_velocity` identifier usage is verified in `ItemTouchHelper.java` (`androidx-main`); the exact `800dp` XML line was truncated in the large `dimens.xml` browse/search results. |
| Exact `config_backGestureInset` values in `NavigationBarModeGesturalOverlay` (default), `NarrowBack`, and `ExtraWideBack` | Base `0dp`, `config_backGestureInsetScales = [0.60, 1.00, 1.33]`, and `WideBack = 32dp` are verbatim-verified; other overlay `config.xml` files were not indexed in search results. |
| Modern `EdgeBackGestureHandler` (`navigationbar/gestural/`) ML classifier (`BackGestureTfLiteClassifier`) & angle thresholds | Full 2019 `EdgeBackGestureHandler.java` (`763cb4638a`) was read verbatim; path relocation to `navigationbar/gestural/EdgeBackGestureHandler.java` was verified, but full modern file text was not fetched. |
| Exact `ViewGroup.TouchTarget.MAX_RECYCLED` pool constant | `TouchTarget` linked-list behavior, `FLAG_DISALLOW_INTERCEPT` reset on `ACTION_DOWN`, `pointerIdBits`, and `ACTION_CANCEL` emission are well-established; the exact `MAX_RECYCLED = 32` integer literal in `ViewGroup.java` was not directly retrieved from AOSP. |
| `LegacyResampler` / `Resampler.cpp` refactor in Android 15–16 `frameworks/native` | `InputTransport.cpp` (`fad6ef537b`) `InputConsumer::resampleTouch` was read verbatim; whether later Android 15/16 commits extracted a separate `LegacyResampler` class or modified constants was not confirmed in search results. |
| `VelocityTrackerCompat` pre-API-34 internal `VelocityTrackerFallback` implementation & Jetpack Compose `VelocityTracker1D` default strategy | Both `VelocityTrackerCompat` and Compose `VelocityTracker1D.Strategy.{Lsq2,Impulse}` APIs were confirmed, as was `DifferentialMotionFlingController.java` in `androidx/core/view`, but exact fallback source code and Compose's default constructor parameter were not directly browsed. |
| Exact `NestedScrollableHost` `0.5f` `scaledDx` sample implementation for `ViewPager2` | `requestDisallowInterceptTouchEvent` workaround in `ViewPager2` was verified via Google Issue Tracker `174348612`, but the sample source file snippet itself did not appear in search results. |
| Exact `SensorManager.GRAVITY_EARTH` literal in AOSP `SensorManager.java` | `OverScroller.java` references `SensorManager.GRAVITY_EARTH * 39.37f * ppi * 0.84f` verbatim; standard `9.80665` m/s² was used only to show the approximate numeric coefficient (`≈ 324.31 * ppi`). |

---

**Navigation:** [← Ch. 04: Android AOSP Core Timing, Slop & Recognizers](04_android_aosp_core_gestures.md) | [Master Index](../README.md) | [Ch. 06: Linux evdev Multi-Touch & Extended AOSP Systems →](06_linux_evdev_and_aosp_systems.md)
