<!-- Part 1 · Foundations | Chapter 02 | Internal Section Prefix: §8 -->
> **Part 1 · Foundations · Chapter 02** *(Internal section prefix: `§8`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 8: Mathematical Foundations, Signal Processing, Filtering, Physics Models, Disambiguation & Capacitive Touch Hardware

> **Scope & Verification Note**: Every equation in this reference has been verified for algebraic equivalence, dimensional/unit consistency, and numerical stability (cross-checked via independent RK4 integration and discrete test harnesses). Platform constants are traced to primary source files (`AOSP`, `Gecko/APZ`, `Chromium`, `Apple Developer Documentation`, `W3C` specs) and peer-reviewed HCI/signal-processing papers. Unreadable proprietary or unindexed constants are explicitly flagged in [Section 8.7](#87-unverified-implementation-gaps--verification-notes).

```mermaid
flowchart LR
    A["Finger / Stylus<br/>(Electric Field)"] --> B["P-Cap Electrode Grid<br/>(~4–5 mm pitch)"]
    B --> C["Touch IC AFE / ADC<br/>& DSP Centroid"]
    C --> D["Bus (I²C / SPI)<br/>& Kernel IRQ / evdev"]
    D --> E["OS Input Pipeline<br/>(Batching & Resampling)"]
    E --> F["Signal Filters<br/>(1€ / EMA / Kalman)"]
    F --> G["Geometry & Slop<br/>(Procrustes / Axis Lock)"]
    G --> H["Disambiguation<br/>(FSM / Arena / Tree)"]
    H --> I["Velocity & Physics<br/>(LSQ2 / Decay / Spring)"]
    I --> J["Compositor & GPU<br/>VSYNC Scanout"]
```

---

## 8.1 Physical & Capacitive Touch Hardware Layer

Raw touch coordinates delivered to an application are **not** exact point samples of a geometric cursor. They are the output of an analog-to-digital electromagnetic measurement over a coarse electrode matrix, heavily shaped by human tissue mechanics, firmware DSP filtering, clock-domain mismatches, and electrical noise. Understanding this hardware substrate explains *why* every downstream filter, slop radius, resampling rule, and lift-off guard exists.

### 8.1.1 Self-Capacitance vs. Mutual-Capacitance Sensing

Modern consumer touchscreens use **Projected Capacitive (P-Cap / PCT)** sensing composed of orthogonal transparent conductive layers (typically indium tin oxide, ITO, or fine metal mesh) separated by an insulating dielectric beneath a cover glass ([Walker, 2012](https://scispace.com/pdf/a-review-of-technologies-for-sensing-contact-location-on-the-4jpm2v8svc.pdf); [PMC8309784 Review, 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8309784/)). Surface-capacitive panels (single sheet with 4 corner AC voltage sources) support only single touch and are largely confined to legacy ATMs/kiosks.

| Property | Self-Capacitance (Row/Column) | Mutual-Capacitance (Matrix) |
|---|---|---|
| **Measured Quantity** | Capacitance $C_x(i), C_y(j)$ between each electrode and earth/system ground | Coupling capacitance $C_m(i,j)$ at each TX (drive) / RX (sense) intersection |
| **Effect of Grounded Finger** | **Increases** $C$ ($\Delta C > 0$): parallel parasitic path $C_f$ to ground adds to baseline $C_p$ | **Decreases** $C_m$ ($\Delta C_m < 0$): finger intercepts/shunts fringing electric field lines away from RX to ground |
| **Measurements per Scan** | $N_{\text{row}} + N_{\text{col}}$ (1D row & column projections) | $N_{\text{row}} \times N_{\text{col}}$ (full 2D capacitance image) |
| **Multi-Touch Capability** | Ambiguous for $N \ge 2$ (**ghost touches**): $(x_1, y_1)$ and $(x_2, y_2)$ produce identical 1D projections as $(x_1, y_2)$ and $(x_2, y_1)$ | **True unlimited multi-touch** (typically 10+ simultaneous contacts tracked in firmware) |
| **Z-Axis / Hover Sensitivity** | High ($> 2\times$ mutual-cap sensitivity; drops roughly as $z^{-1.5}$; usable to ~10 mm hover/gloves with active AC shield) | Lower, strongly localized to cover glass surface; falls off rapidly with thicker cover glass |
| **Typical Role Today** | Low-power wake/hover scan, glove mode, water-vs-finger disambiguation (hybrid panels), simple buttons | Primary active 2D multi-touch tracking on smartphones, tablets, and laptops |

**Hybrid Mutual + Self-Cap Controllers**: Modern flagship touch ICs time-multiplex both modes on the same ITO grid ([US Patent US9886141B2](https://patents.google.com/patent/US9886141B2/en); [US8982097B1](https://patents.google.com/patent/US8982097B1/en)): mutual-cap provides unambiguous multi-touch coordinates, while self-cap adds hover sensing, thick-glove sensitivity, and water-droplet discrimination.

**Common Electrode Stackups**:
- **G/G (Glass-Glass)**: Discrete sensor glass bonded under cover glass (~2.2 mm total stack); highest thickness and optical reflections if air-gapped.
- **OGS (One-Glass Solution / Sensor-on-Lens)**: P-Cap electrodes patterned directly on the underside of the cover glass.
- **On-Cell**: Electrodes deposited on top of the display's color filter / encapsulation layer (beneath top polarizer); very common on AMOLED panels.
- **In-Cell (TDDI — Touch and Display Driver Integration)**: Touch electrodes shared with display common electrodes ($V_{\text{COM}}$) inside the panel cell; touch scanning is time-interleaved with display blanking intervals, reducing thickness/cost but increasing display-to-touch electrical coupling noise.

**Electrode Grid Pitch**: Standard smartphone/tablet electrode pitch $p$ is **~4.0–5.0 mm** (e.g., [Microchip surface sensor guidelines](https://onlinedocs.microchip.com/oxy/GUID-A8A0085D-58D1-4E41-A07D-B93BFDE11AFE-en-US-4/GUID-69FF5E85-92B6-41AD-B363-1058F826A57D.html) cite ~5 mm ideal pitch for an ~8 mm finger contact diameter). Why ~4–5 mm? The contact patch must span **at least 2–3 electrodes per axis** so sub-pitch centroid interpolation can recover sub-millimeter coordinates, yet stay coarse enough to keep node count ($N_r \times N_c$), scan time, trace routing, and power low. For example, a 6.5-inch phone (~68 × 148 mm active area) has roughly **15–18 RX × 32–38 TX nodes** (~500–700 nodes total), yet reports coordinates quantized to display resolution or $4\times$–$16\times$ sub-pixel resolution.

### 8.1.2 Sub-Pitch Centroid Interpolation & Spatial Quantization

Given baseline-subtracted signal magnitudes $w_{i,j} = \max\bigl(0,\; C_{m,0}(i,j) - C_m(i,j) - \theta_{\text{noise}}\bigr)$ inside a connected blob $\mathcal{B}$ around a local peak $(i_0, j_0)$ (typically a $3\times 3$ or $5\times 5$ neighborhood, or flood-filled island), the touch IC DSP computes the **intensity-weighted centroid (center of mass)**:

$$
\hat{x} = p_x \cdot \frac{\sum_{(i,j) \in \mathcal{B}} i \, w_{i,j}}{\sum_{(i,j) \in \mathcal{B}} w_{i,j}}, \qquad
\hat{y} = p_y \cdot \frac{\sum_{(i,j) \in \mathcal{B}} j \, w_{i,j}}{\sum_{(i,j) \in \mathcal{B}} w_{i,j}}
$$

where $p_x, p_y$ are the physical electrode pitches (converted to logical screen pixels via factory calibration scale).

Higher-accuracy controllers also use **1D 3-tap peak estimators** along the projected row/column sums $W_{k-1}, W_k, W_{k+1}$ around peak index $k$:
- **Parabolic fit**: $\delta = \dfrac{W_{k-1} - W_{k+1}}{2(W_{k-1} - 2W_k + W_{k+1})} \in [-0.5, 0.5]$
- **Gaussian (log-parabolic) fit** (exact when the spatial capacitance PSF is Gaussian):
  $$\delta = \frac{\ln W_{k-1} - \ln W_{k+1}}{2(\ln W_{k-1} - 2\ln W_k + \ln W_{k+1})}$$

**Why Spatial Nonlinearity ("S-Curve" / Stair-Stepping) Happens**: When a contact patch is narrower than the electrode pitch (e.g., fine stylus tip, fingernail edge, light finger contact) or truncated by the noise threshold $\theta_{\text{noise}}$, the weighted centroid pulls toward the center of the nearest electrode, creating periodic sinusoidal error at spatial frequency $1/p$ (visible as **diagonal line wobble** when drawing slow 45° strokes). Firmware applies a polynomial/LUT linearization table calibrated per electrode pattern (diamond vs. Manhattan bar/stripe; see [Kyoung & Hattori, 2014](https://www.tandfonline.com/doi/full/10.1080/15980316.2014.947389)).

### 8.1.3 Touch Sampling Rates vs. Display Refresh Rates: Aliasing & Beat-Frequency Jitter

Touch controllers and displays run on **independent clock domains** unless explicitly hardware-synchronized (TDDI / VSYNC-triggered touch). Common commercial rates:

- **Display refresh rates ($f_d$)**: 60 Hz ($T_d = 16.67\text{ ms}$), 90 Hz ($11.11\text{ ms}$), 120 Hz ($8.33\text{ ms}$), 144 Hz ($6.94\text{ ms}$), 165 Hz ($6.06\text{ ms}$). Variable-refresh LTPO panels dynamically step $f_d$ from 1–10 Hz (idle) up to 120 Hz on touch.
- **Sustained touch reporting rates ($f_s$)**: 60 Hz ($16.67\text{ ms}$), 120 Hz ($8.33\text{ ms}$), 180 Hz ($5.56\text{ ms}$), 240 Hz ($4.17\text{ ms}$ — common modern flagships and Apple Pencil), 360 Hz ($2.78\text{ ms}$), 480 Hz ($2.08\text{ ms}$), 720 Hz ($1.39\text{ ms}$ — e.g., ASUS ROG Phone 7 / RedMagic 6S Pro–7), up to **960–1000 Hz** ($1.0\text{ ms}$) sustained on gaming smartphones (note: "instantaneous" 2000 Hz marketing specs typically reflect single-finger initial-contact burst scans, not sustained multi-finger OS reporting; see [RedMagic](https://redmagic.tech/blogs/product-information/how-touch-sampling-and-screen-refresh-rates-shape-your-gaming-experience)).

#### Mathematical Mechanism of Beat-Frequency Scroll Jitter

Suppose a finger moves at constant physical speed $v$ across the screen. The touch controller emits samples at timestamps $t_k = k / f_s + \phi_0$, while the display renders frame $n$ at $T_n = n / f_d$. Without resampling, if the app naïvely renders the **most recent raw sample** $k_n = \lfloor (T_n - \phi_0) f_s \rfloor$, the age (phase error) of that sample is a sawtooth wave:

$$
\Delta t_{\text{age}}(n) = T_n - t_{k_n} = \frac{1}{f_s} \operatorname{frac}\!\bigl((T_n - \phi_0) f_s\bigr) \in \left[0,\; \frac{1}{f_s}\right)
$$

The number of touch samples arriving per display frame alternates between $\lfloor r \rfloor$ and $\lceil r \rceil$ where $r = f_s / f_d$, producing **per-frame pixel displacement steps** of $\lfloor r \rfloor \frac{v}{f_s}$ and $\lceil r \rceil \frac{v}{f_s}$ — a peak-to-peak displacement error of $\Delta x_{\text{err}} = \frac{v}{f_s}$! For instance, at $v = 1200\text{ px/s}$ and $f_s = 100\text{ Hz}$ on a $60\text{ Hz}$ display ($r = 5/3$), frames alternate between **1 sample (12 px)** and **2 samples (24 px)** — a **100% frame-to-frame velocity oscillation** despite perfectly smooth finger motion!

The apparent oscillation (**beat / alias frequency**) of the sample-age sawtooth folded into $[0, f_d/2]$ is:

$$
f_{\text{beat}} = \left|\, f_s - \operatorname{round}\!\left(\frac{f_s}{f_d}\right) f_d \,\right|
$$

| Touch Rate $f_s$ | Display Rate $f_d$ | Ratio $r = f_s / f_d$ | Raw Samples / Frame | Beat Freq $f_{\text{beat}}$ | Visual Artifact Without Resampling |
|---:|---:|---:|:---:|---:|---|
| 60 Hz | 60 Hz | 1.000 | `{1}` (or `{0, 2}` w/ clock drift!) | 0 Hz (+ drift) | Slow crystal drift ($\pm 50\text{ ppm}$) causes periodic double-jump / freeze frames every few seconds |
| 90 Hz | 60 Hz | 1.500 | `{1, 2}` | 30.0 Hz | Classic 1-2-1-2 judder (33% vs 67% displacement oscillation) |
| 100 Hz | 60 Hz | 1.667 | `{1, 2}` | 20.0 Hz | Pronounced 20 Hz micro-stutter (`1, 2, 2, 1, 2, 2, ...`) |
| 120 Hz | 60 Hz | 2.000 | `{2}` | 0 Hz (+ drift) | Smooth if phase-locked; occasional `{1, 3}` slip if asynchronous clocks drift |
| 125 Hz | 60 Hz | 2.083 | `{2, 3}` | 5.0 Hz | Very noticeable 5 Hz periodic surge (every 200 ms) — common on USB 125 Hz HID |
| 180 Hz | 120 Hz | 1.500 | `{1, 2}` | 60.0 Hz | Alternating 1-sample / 2-sample steps on 120 Hz display |
| 240 Hz | 90 Hz | 2.667 | `{2, 3}` | 30.0 Hz | Alternating 2 / 3 samples (`3, 3, 2, ...`) |
| 240 Hz | 120 Hz | 2.000 | `{2}` | 0 Hz (+ drift) | Clean integer ratio (2 samples/frame); max phase error halved to 4.17 ms |

#### OS & Browser Resampling to Eliminate Aliasing

To reconstruct evenly spaced positions aligned to VSYNC, platforms interpolate/extrapolate the raw touch stream to a target timestamp $t_{\text{sample}} = t_{\text{frame}} - \Delta t_{\text{resample}}$.

**Android AOSP `InputConsumer` Resampling** ([`libs/input/InputTransport.cpp`](https://android.googlesource.com/platform/frameworks/native/+/fad6ef537b/libs/input/InputTransport.cpp), property `ro.input.resampling`, enabled by default for `ToolType::FINGER` and `ToolType::UNKNOWN`):
- `RESAMPLE_LATENCY = 5 ms`: Target resample time is $t_{\text{sample}} = t_{\text{frame}} - 5\text{ ms}$. Subtracting 5 ms allows **interpolation** (zero overshoot) whenever a sample already arrived within the last 5 ms, trading 5 ms latency for much lower prediction error.
- `RESAMPLE_MIN_DELTA = 2 ms`: Skip resampling if consecutive raw timestamps are closer than 2 ms (guards against noise amplification from burst/irregular IRQ delivery).
- `RESAMPLE_MAX_DELTA = 20 ms`: Do not extrapolate if the gap between the last two samples exceeds 20 ms.
- `RESAMPLE_MAX_PREDICTION = 8 ms`: Extrapolation forward from the latest sample is capped at:
  $$\Delta t_{\text{pred}} = \min\!\bigl(t_{\text{sample}} - t_n,\; 8\text{ ms},\; 0.5 \cdot (t_n - t_{n-1})\bigr)$$
- **Critical invariant**: Android marks synthetic samples with `isResampled = true`. **`VelocityTracker` explicitly skips resampled samples** (`if (event.isResampled(i, h)) continue;`, [`VelocityTracker.cpp`](https://android.googlesource.com/platform/frameworks/native/+/master/libs/input/VelocityTracker.cpp)) so extrapolation bias never pollutes fling velocity! On the Web, applications should inspect `PointerEvent.getCoalescedEvents()` for raw hardware samples when estimating velocity or drawing ink, while using the frame-aligned event for smooth scroll rendering ([W3C Pointer Events](https://www.w3.org/TR/pointerevents/)).

### 8.1.4 End-to-End Scan-to-Photon Latency Pipeline

High touch sampling rate reduces only the **first stage** of end-to-end latency. [Ng, Lepinski, Wigdor, Sanders & Dietz (UIST 2012)](https://www.researchgate.net/publication/262270739_Designing_for_Low_Latency_Direct-Touch_Input) showed using a ~1 ms prototype demonstrator that humans perceive direct-touch latency reductions **well below 10 ms**, while commercial systems at the time exhibited 50–117 ms lag (e.g., 4.2 cm physical lag distance at 36 cm/s drag speed = 116.7 ms). Follow-up psychophysics ([Jota et al., CHI 2013](https://feelsfast.fyi/references); Deber et al., CHI 2015) quantified dragging latency sensitivity vs. tapping latency (dragging exhibits much tighter perceptual thresholds than discrete tapping because the retina continuously sees the spatial gap $d_{\text{lag}} = v \cdot L$ between fingertip and rendered pixels).

| # | Pipeline Stage | Hardware / Software Component | Typical 60 Hz Phone | Tuned 120 Hz + 240 Hz Flagship | Notes / Mitigation |
|---:|---|---|---:|---:|---|
| 1 | **Sensor scan & integration** | ITO matrix TX/RX excitation + charge integration | 4–16 ms | 2–4.2 ms | Mean wait $\frac{1}{2 f_s}$ + full matrix scan time |
| 2 | **Controller DSP filtering** | Baseline tracking, noise averaging, blob centroid, wake-from-idle | 2–10 ms | 1–4 ms | Idle power-saving scans wake slower on initial `down` |
| 3 | **Serial bus transfer** | I²C (400 kHz–3.4 MHz) or SPI (10–20 MHz) packet read | 0.5–3 ms | 0.2–1 ms | SPI dominates ≥240 Hz panels |
| 4 | **Kernel IRQ & `evdev`** | Interrupt handler, `input_mt` slot protocol, monotonic timestamping | 0.2–1 ms | 0.1–0.5 ms | Hardware/IRQ timestamp must be captured here, not in user space |
| 5 | **OS InputReader / Dispatcher** | Android `InputReader`→`InputDispatcher` / iOS IOKit→BackBoardd | 1–3 ms | 0.5–1.5 ms | IPC via Unix `SOCK_SEQPACKET` / Mach ports |
| 6 | **VSYNC batching & resampling** | Wait for next frame callback + `RESAMPLE_LATENCY` | 8–16.7 ms | 4–8.3 ms | Eliminates beat jitter; adds up to 1 frame + 5 ms offset |
| 7 | **App input & UI layout** | Gesture recognizer, JS main thread / UI thread, display list build | 2–16.7 ms | 1–8.3 ms | Compositor-thread offload bypasses main-thread stalls |
| 8 | **GPU rasterization** | Tile binning, shader execution, command buffer flush | 4–16.7 ms | 2–8.3 ms | Double/triple buffering adds 1–2 extra frames if pipelined |
| 9 | **Compositor presentation** | SurfaceFlinger / CoreAnimation commit to display controller | 0–16.7 ms | 0–8.3 ms | Direct/front-buffer rendering (low-latency ink) bypasses swap queue |
| 10 | **Display scanout + pixel response** | Top-to-bottom row scanout ($\frac{1}{2}T_d$ mean) + OLED/LCD switching | 8–20 ms | 4–6 ms | OLED switching <1 ms; LCD GtG 3–12 ms |
| | **Total Scan-to-Photon** | Physical contact change → photon on retina | **~45–115 ms** | **~18–45 ms** | Stylus prediction (`getPredictedEvents`) targets effective <10 ms |

### 8.1.5 Physical Touch Artifacts & Failure Modes

| Artifact | Physical Mechanism | Typical Magnitude / Signature | Impact on Gesture Recognition | Standard Mitigation |
|---|---|---|---|---|
| **Finger lift-off peel / roll** | As a finger rises, elastic skin detaches asymmetrically (heel-to-tip or side roll), shifting the capacitive centroid rapidly during the final frames before signal drops below threshold ([Vogel & Baudisch, CHI 2007](https://www.patrickbaudisch.com/publications/2007-Vogel-CHI07-Shift.pdf)) | **1–10 px** sudden jump or backward reversal in the last **10–30 ms** before `up` | Misses small tap targets; injects backward/spurious fling velocity spikes on release | Ignore `up` event position for velocity; discard trailing 10–20 ms or reverse-direction tail sample; resolve tap position slightly before lift-off |
| **Landing slap / contact expansion** | Soft fingertip pad flattens over the first 10–30 ms after initial contact, shifting centroid and increasing `width`/`height` | 1–5 px drift during initial 2–3 frames while contact area expands | False micro-drag on quick taps; noisy initial direction vector | Require movement beyond touch slop $r$ before locking direction or starting drag |
| **Perceived input point (parallax)** | Users visually align the *top* outline/fingernail of their finger rather than the occluded underside contact centroid ([Holz & Baudisch, CHI 2010](https://www.christianholz.net/2010-chi10-holz-baudisch-the_generalized_perceived_input_point_model_and_how_to_double_touch_accuracy_by_extracting_fingerprints.pdf); [CHI 2011](https://static.siplab.org/papers/chi2011-understanding_touch.pdf)) | Systematic **1–4 mm** offset (typically "below" target) dependent on pitch, roll, yaw; explains **67%** of "fat finger" error | Systematic tap misses on dense controls | OS-level touch-target expansion, soft-keyboard probabilistic shift, minimum 44–48 dp hit targets |
| **Edge nonlinearity** | At panel borders, half of the electrode neighborhood $\mathcal{B}$ is missing; centroid shifts **inward** away from the physical bezel | 1–3 mm inward compression near screen perimeter | Edge-back swipes start several px inside viewport; missed edge keys | Dedicated edge-compensation algorithms in touch IC; generous edge-swipe start zone (16–24 dp) |
| **Water / moisture droplets** | Water ($\varepsilon_r \approx 80$) floats *ungrounded* on cover glass and **bridges/increases** mutual capacitance between adjacent TX/RX electrodes ($\Delta C_m > 0$, opposite sign to grounded finger $\Delta C_m < 0$, or "negative device units"); large grounded pools mimic fingers ([DropleX, 2026](https://arxiv.org/html/2511.02694v4); [US8982097B1](https://patents.google.com/patent/US8982097B1/en)) | Stationary positive $\Delta C_m$ blobs; adaptive baseline subtraction can leave a "stuck" phantom touch if droplet is abruptly wiped | Phantom taps, erratic jump between wet droplet and finger, frozen tracking | Hybrid mutual+self-cap sign check (water activates mutual-cap without self-cap ground shift); firmware baseline tracking |
| **EMI / charger noise** | Unshielded switched-mode power supplies (cheap AC chargers) inject high-voltage common-mode AC noise (10–300 kHz) between chassis ground and earth-referenced user finger | Spiky wideband jitter, broken drags, spontaneous phantom touches when plugged in | Drag prematurely fires `up`/`cancel`, jitter exceeds slop, wild velocity spikes | Controller frequency hopping (changing TX excitation freq), differential RX sensing, notch filtering; software outlier clamping |
| **Ghost touches** | On 1D self-cap grids, $K$ touches produce $K^2 - K$ false row/column intersections; on degraded/damaged mutual-cap, floating grounds or cracked ITO create false peaks | False mirrored coordinates $(x_1, y_2), (x_2, y_1)$ or stationary pulsing touches | Accidental pinches or teleports | Mutual-cap 2D sensing; reject impossible jump velocities; handle `pointercancel` cleanly |
| **Palm bridging / heel rest** | Large low-gradient conductive contact from resting palm/thenar eminence or gripping bezel | Large `contactMajor`/`contactMinor` (>15–25 mm), broad plateau capacitance heatmap | Accidental scroll/zoom while writing with stylus or one-handed thumb use | Touch IC elliptical/size classifier, `AMOTION_EVENT_FLAG_CANCELED` / `pointercancel` mid-stream rejection, stylus-proximity touch suppression |
| **Gloved touch** | Insulating fabric increases finger-to-electrode distance $d$, attenuating $\Delta C \propto 1/d$ and reducing SNR | Weak, blurry capacitance blob; lower position precision and increased jitter | Missed touches, dropped drags, delayed initial `down` | High-gain / self-cap "glove mode" in firmware; software must gracefully handle noisier moves and higher slop |

### 8.1.6 Active Stylus Protocols

Passive rubber-tipped capacitive styluses simply mimic a small grounded finger (diameter ~6–8 mm), inheriting coarse electrode quantization and zero hover/pressure metadata. **Active styluses** transmit or resonate distinct electromagnetic/electrostatic signals that allow sub-millimeter tip localization, pressure, tilt, and hardware palm rejection:

| Protocol | Physical Coupling | Power / Battery | Separate Digitizer Layer? | Typical Polling Rate | Pressure Levels | Hover / Tilt / Extra | Notable Tradeoffs |
|---|---|---|---|---:|---:|---|---|
| **Apple Pencil** (Gen 1, Gen 2, USB-C, Pro) | Active electrostatic (dual-frequency tip + side ring emitters sensed by iPad capacitive grid + BLE sideband) | Internal rechargeable Li-ion | No (integrated P-Cap scan mode) | **240 Hz** (doubles from 120 Hz touch when detected) | Force sensor in tip (normalized float in `UITouch.force`; none on USB-C) | Tilt (altitude + azimuth), ProMotion hover (~12 mm on M2+ iPad Pro), barrel roll & squeeze (Pro) | Very low slow-diagonal wobble; BLE required for pairing/sideband; Apple-proprietary ([Highlights overview](https://highlightsapp.net/wiki/apple-pencil-stylus/)) |
| **Wacom EMR** (Cintiq, Intuos, Samsung S-Pen) | Passive Electromagnetic Resonance (inductive LC circuit in pen excited by grid coils behind panel) | **Battery-free** (inductively powered by digitizer) | **Yes** (dedicated coil matrix behind display) | **200–360 Hz** (varies by panel; ~200 Hz classic Intuos/Cintiq) | 4096–8192 (down to ~1 gf activation) | ~10–15 mm hover, tilt, rotation (Art Pen) | Ultra-low wobble & light activation force; adds cost/thickness and edge parallax/magnetic distortion near magnets |
| **Wacom AES** (1.0 / 2.0 / WGP) | Active Electrostatic (pen transmits electric field picked up by P-Cap RX electrodes) | AAAA or rechargeable battery | No (shares P-Cap grid) | ~120–240 Hz (higher in AES 2.0) | 2048–4096 (~3 gf min) | ~10 mm hover; tilt in AES 2.0 | Thin stackup, good edge accuracy; slight slow-diagonal wobble on AES 1.0; AES 1.0/2.0 partial incompatibility |
| **Microsoft MPP** (1.0 / 1.51 / 2.0, ex-N-trig) | Active Electrostatic | AAAA or rechargeable battery | No (shares P-Cap grid) | ~120–240 Hz+ (MPP 2.0) | 1024–4096 (~9–12 gf typical on older pens; lower on Slim Pen 2) | Hover, tilt (MPP 1.51+), tactile haptics (Slim Pen 2) | Forward/backward compatible across MPP versions; older digitizers showed pronounced slow-diagonal wobble |
| **USI** (1.0 / 2.0, Universal Stylus Initiative) | Open-standard two-way Active Electrostatic (in-cell support added in USI 2.0) | AAAA / rechargeable (NFC wireless charging optional in 2.0) | No (shares P-Cap; USI 2.0 supports in-cell) | **40–300 Hz** spec range | Up to 2048 (1.0) / **4096** (2.0) | ~10 mm hover, tilt, multi-pen concurrent support, persistent pen ID/color/width | Open royalty-minimal consortium spec ([Wikipedia USI](https://en.wikipedia.org/wiki/Universal_Stylus_Initiative)); some USI 1.0 pens lack compatibility with USI 2.0 in-cell panels |

---

## 8.2 Multi-Touch Geometry & Optimal 2D Transforms

Let the active pointer set at frame $t$ be $\mathcal{P}^{(t)} = \{\mathbf{p}_1^{(t)}, \dots, \mathbf{p}_N^{(t)}\}$ where $\mathbf{p}_i = (x_i, y_i)^\top \in \mathbb{R}^2$.

### 8.2.1 Centroid / Focal Point & Anchor-Stable Delta Accumulation

The geometric centroid (focal point) of $N \ge 1$ active pointers is:

$$
\mathbf{c}_N = \frac{1}{N} \sum_{i=1}^{N} \mathbf{p}_i
$$

#### Exact Proof of the Mid-Gesture Centroid-Jump Bug

A notorious bug in naïve multi-touch recognizers is computing translation directly as $\mathbf{d}(t) = \mathbf{c}(t) - \mathbf{c}(t_0)$ or $\Delta \mathbf{c} = \mathbf{c}^{(t)} - \mathbf{c}^{(t-1)}$ across events where the pointer count $N$ changes.

- **Case 1: Pointer Addition ($N \to N + 1$)** — Existing pointers remain stationary while a new pointer lands at $\mathbf{p}_{N+1}$:
  $$\mathbf{c}_{N+1} - \mathbf{c}_N = \frac{N \mathbf{c}_N + \mathbf{p}_{N+1}}{N + 1} - \mathbf{c}_N = \frac{\mathbf{p}_{N+1} - \mathbf{c}_N}{N + 1}$$
  *Example*: Dragging at $\mathbf{p}_1 = (100, 200)$ and dropping a second finger at $\mathbf{p}_2 = (220, 260)$ injects an instantaneous phantom jump of **$(+60, +30)\text{ px}$** (half the separation vector!).

- **Case 2: Pointer Removal ($N \to N - 1$, $N \ge 2$)** — Pointer $\mathbf{p}_k$ lifts while the remaining $N-1$ pointers remain stationary:
  $$\mathbf{c}_{N-1} - \mathbf{c}_N = \frac{N \mathbf{c}_N - \mathbf{p}_k}{N - 1} - \mathbf{c}_N = \frac{\mathbf{c}_N - \mathbf{p}_k}{N - 1}$$
  *Example*: Lifting $\mathbf{p}_3 = (160, 400)$ from centroid $(160, 286.67)$ jumps the centroid by **$(0, -56.67)\text{ px}$**.

#### Exact Rebase Formulas (Zero-Jump Invariant)

Whenever the active pointer ID set changes (`pointerdown`, `pointerup`, `pointercancel`) — note that in Android `MotionEvent` `ACTION_POINTER_UP`, the lifting pointer is still inside `getPointerCount()` and **must be excluded** via `skipIndex = event.getActionIndex()` ([`ScaleGestureDetector.java`](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/ScaleGestureDetector.java)) — maintain translation via either of two algebraically identical formulations:

1. **Incremental Rebase (`prevFocal` reset)**:
   $$\text{On config change: } \quad \mathbf{c}_{\text{prev}} \leftarrow \mathbf{c}_{\text{new}}, \quad \Delta \mathbf{t} \leftarrow \mathbf{0}$$
   $$\text{On move (same ID set): } \quad \Delta \mathbf{t} = \mathbf{c}^{(t)} - \mathbf{c}_{\text{prev}}, \quad \mathbf{t} \leftarrow \mathbf{t} + \Delta \mathbf{t}, \quad \mathbf{c}_{\text{prev}} \leftarrow \mathbf{c}^{(t)}$$

2. **Cumulative Anchor-Offset Rebase** (avoids incremental floating-point drift during continuous moves):
   Maintain `anchorFocal` $\mathbf{a}$ and `accumOffset` $\mathbf{o}$, initialized to $\mathbf{a} = \mathbf{c}(t_0)$, $\mathbf{o} = \mathbf{0}$.
   $$\text{Cumulative translation: } \quad \mathbf{T}(t) = \mathbf{o} + \bigl(\mathbf{c}(t) - \mathbf{a}\bigr)$$
   $$\text{On config change from } \mathbf{c}_{\text{before}} \to \mathbf{c}_{\text{after}}: \quad \mathbf{o} \leftarrow \mathbf{o} + (\mathbf{c}_{\text{before}} - \mathbf{a}), \quad \mathbf{a} \leftarrow \mathbf{c}_{\text{after}}$$
   *Verification*: Immediately after rebase, $\mathbf{T}_{\text{after}} = \mathbf{o}_{\text{new}} + (\mathbf{c}_{\text{after}} - \mathbf{c}_{\text{after}}) = \mathbf{o}_{\text{old}} + (\mathbf{c}_{\text{before}} - \mathbf{a}_{\text{old}}) = \mathbf{T}_{\text{before}}$ identically.

> **Edge Case — Simultaneous Move + Pointer Change**: On platforms where a `pointerup` or `pointerdown` also carries updated coordinates for the *remaining* pointers $\mathcal{P}_{\text{keep}}$, compute $\mathbf{c}_{\text{before}}$ using the **previous** coordinates of the **old** pointer set, or better yet, compute the real motion delta strictly over the intersection $\mathcal{P}_{\text{keep}} = \mathcal{P}^{(t)} \cap \mathcal{P}^{(t-1)}$ before rebasing to $\mathcal{P}^{(t)}$:
> $$\Delta \mathbf{t}_{\text{true}} = \frac{1}{|\mathcal{P}_{\text{keep}}|} \sum_{i \in \mathcal{P}_{\text{keep}}} \bigl(\mathbf{p}_i^{(t)} - \mathbf{p}_i^{(t-1)}\bigr)$$
> This preserves every genuine pixel moved by stationary-ID fingers on the exact frame another finger lands or lifts.

### 8.2.2 Span & Scale Metrics Comparison

Let $\mathbf{r}_i = \mathbf{p}_i - \mathbf{c}_N = (\Delta x_i, \Delta y_i)^\top$ denote each pointer's centroid-relative offset. Four span metrics appear in production gesture engines:

| Metric | Formula (Diameter Convention) | $N = 2$ Value | Rotation-Invariant? | Least-Squares Optimal? | Outlier Sensitivity | Notes / Used By |
|---|---|---:|:---:|:---:|---|---|
| **Pairwise Euclidean** ($N=2$) | $S_{\text{pair}} = \|\mathbf{p}_2 - \mathbf{p}_1\|_2$ | $\|\mathbf{p}_2 - \mathbf{p}_1\|_2$ | Yes | Exact ($N=2$) | N/A | Only defined for 2 pointers; ignores 3rd+ finger |
| **Mean Euclidean from centroid** | $S_{\text{mean}} = \dfrac{2}{N} \displaystyle\sum_{i=1}^{N} \|\mathbf{r}_i\|_2$ | $\|\mathbf{p}_2 - \mathbf{p}_1\|_2$ | **Yes** | No ($L_1$-radial) | Moderate (robust to 1 wild finger) | Hammer.js-style $N$-finger pinch; `N` `sqrt` calls |
| **RMS distance from centroid** | $S_{\text{RMS}} = 2\sqrt{\dfrac{1}{N} \displaystyle\sum_{i=1}^{N} \|\mathbf{r}_i\|_2^2}$ | $\|\mathbf{p}_2 - \mathbf{p}_1\|_2$ | **Yes** | **Yes** ($L_2$ isotropic) | Higher (quadratic) | Only **1 `sqrt`** call; denominator of 2D Procrustes |
| **Android `ScaleGestureDetector` MAD** | $\bar{d}_x = \frac{1}{N}\sum |\Delta x_i|,\; \bar{d}_y = \frac{1}{N}\sum |\Delta y_i|$<br>$S_{\text{MAD}} = 2\sqrt{\bar{d}_x^2 + \bar{d}_y^2}$ | $\|\mathbf{p}_2 - \mathbf{p}_1\|_2$ | **NO** ($N \ge 3$)! | No | Moderate | [`ScaleGestureDetector.java`](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/ScaleGestureDetector.java); yields separate `spanX`, `spanY` |

#### Proof of Coincidence at $N = 2$
When $N = 2$, $\mathbf{c}_2 = \frac{\mathbf{p}_1 + \mathbf{p}_2}{2}$, so $\mathbf{r}_1 = -\mathbf{r}_2 = \frac{\mathbf{p}_1 - \mathbf{p}_2}{2}$. Therefore:
- $|\Delta x_1| = |\Delta x_2| = \frac{1}{2}|x_2 - x_1| \implies 2\bar{d}_x = |x_2 - x_1|$, $2\bar{d}_y = |y_2 - y_1| \implies S_{\text{MAD}} = \sqrt{(x_2-x_1)^2 + (y_2-y_1)^2} = S_{\text{pair}}$.
- $\|\mathbf{r}_1\|_2 = \|\mathbf{r}_2\|_2 = \frac{1}{2} S_{\text{pair}} \implies S_{\text{mean}} = S_{\text{RMS}} = S_{\text{pair}}$.

#### Warning: Rotation Anisotropy of Android MAD Span for $N \ge 3$
Because $|\Delta x_i|$ and $|\Delta y_i|$ depend on coordinate-axis alignment, rotating a **rigid** multi-finger polygon *without scaling* alters $S_{\text{MAD}}$! Numerically verified for regular $N$-gons on the unit circle (true $S_{\text{mean}} = S_{\text{RMS}} = 2.000000$ at all angles):

| Regular Polygon (radius $R = 1$) | $\min_\alpha S_{\text{MAD}}$ | $\max_\alpha S_{\text{MAD}}$ | Ratio $\max/\min$ | Spurious Scale Error from Pure Rotation |
|---|---:|---:|---:|---:|
| $N = 2$ pair | `2.000000` | `2.000000` | `1.0000` | **0.00%** |
| $N = 3$ equilateral triangle | `1.763834` | `1.821367` | `1.0326` | **+3.26%** |
| $N = 4$ square (`0°` vs `45°`) | `1.414214` ($\sqrt{2}$) | `2.000000` ($2$) | `1.4142` ($\sqrt{2}$) | **+41.42%** (massive false zoom!) |
| $N = 5$ regular pentagon | `1.786360` | `1.808059` | `1.0121` | **+1.21%** |

**Takeaway**: Use $S_{\text{RMS}}$ (cheaper *and* strictly isotropic) or full 2D Procrustes scale whenever $N \ge 3$ fingers are supported.

#### Degenerate / Zero-Span Clamping & Pointer-Count Rebase
When two fingers pinch nearly together (or overlap / share synthetic coordinates), $S_{\text{prev}} \to 0$ causes catastrophic division by zero or explosive noise ($\Delta s = S_{\text{curr}} / S_{\text{prev}} \to \infty$):
1. **Hard zero guard**: Always return $\Delta s = 1$ if $S_{\text{prev}} \le \varepsilon$ (Android uses `mPrevSpan > 0 ? mCurrSpan / mPrevSpan : 1`).
2. **Minimum span threshold (`minSpan`)**: Suspend or end scaling whenever $S < S_{\min}$ (e.g., Android's `ViewConfiguration.getScaledMinimumScalingSpan()`, typically **27 mm** on standard devices or smaller if customized).
3. **Span slop (`spanSlop`)**: Require $|S - S_{\text{initial}}| > S_{\text{slop}}$ before entering `BEGAN` (Android default: `2 * getScaledTouchSlop()`).
4. **Config-change rebase**: On $N \to N \pm 1$, immediately reset $S_{\text{prev}} = S_{\text{curr}} = S_{\text{initial}} = S_{\text{new}}$ (preserving cumulative `totalScale` via an offset multiplier `accumScale *= currScale`, analogous to centroid rebasing).

### 8.2.3 Rotation Angle Mathematics & Unwrapping

For two pointers $\mathbf{p}_1, \mathbf{p}_2$, the instantaneous bearing angle is:

$$
\theta = \operatorname{atan2}(y_2 - y_1,\; x_2 - x_1) \in (-\pi,\; \pi]
$$

*(Note: in screen coordinates with $+y$ pointing **down**, positive $\Delta\theta$ corresponds to **clockwise** rotation.)*

#### Shortest Signed Angular Delta (Eliminating the $\pm\pi$ Discontinuity)

Naïve subtraction $\theta_2 - \theta_1$ jumps by $\pm 2\pi$ whenever the finger pair crosses the negative $x$-axis (e.g., $+179^\circ \to -179^\circ$ gives $-358^\circ$ instead of $+2^\circ$). Two exact wrapping formulas return the shortest signed delta $\Delta\theta \in (-\pi, \pi]$:

1. **Trigonometric (branch-free, handles arbitrary magnitudes)**:
   $$\Delta\theta = \operatorname{atan2}\!\bigl(\sin(\theta_2 - \theta_1),\; \cos(\theta_2 - \theta_1)\bigr)$$
   Or directly from displacement vectors $\mathbf{u} = \mathbf{p}_2^{(t-1)} - \mathbf{p}_1^{(t-1)}$ and $\mathbf{v} = \mathbf{p}_2^{(t)} - \mathbf{p}_1^{(t)}$ (requires **only one** `atan2` and **zero** `sin`/`cos`!):
   $$\Delta\theta = \operatorname{atan2}(\mathbf{u} \times \mathbf{v},\; \mathbf{u} \cdot \mathbf{v}) = \operatorname{atan2}(u_x v_y - u_y v_x,\; u_x v_x + u_y v_y)$$
   *(Guard: return $0$ if $\|\mathbf{u}\|_2 < S_{\min}$ or $\|\mathbf{v}\|_2 < S_{\min}$ so noise on overlapping fingers cannot spin wildly.)*

2. **Modular arithmetic (fastest when $\theta_1, \theta_2$ are already known)**:
   ```ts
   function wrapDeltaAngle(d: number): number {
     // Maps any finite angle difference d (radians) into (-π, π]
     const TWO_PI = 2 * Math.PI;
     let r = ((d + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
     return r === -Math.PI ? Math.PI : r;
   }
   ```
   *(Be careful in JS/C/Java: the `%` operator is signed remainder, not Euclidean modulo, hence `((x % m) + m) % m`.)*

3. **Cumulative Unwrapped Angle**: Accumulate $\Theta^{(t)} = \Theta^{(t-1)} + \Delta\theta^{(t)}$. This stays continuous across arbitrarily many full turns ($> \pm 360^\circ$) and supports spring return or velocity tracking without branch-cut spikes.

4. **$N$-Finger Centroid-Relative Rotation ($N \ge 2$)**: Compute on the surviving pointer intersection $\mathcal{K} = \mathcal{P}^{(t)} \cap \mathcal{P}^{(t-1)}$ using previous/current centroid-relative vectors $\mathbf{u}_i = \mathbf{p}_i^{(t-1)} - \mathbf{c}_{\mathcal{K}}^{(t-1)}$ and $\mathbf{v}_i = \mathbf{p}_i^{(t)} - \mathbf{c}_{\mathcal{K}}^{(t)}$. Simply averaging per-finger $\Delta\theta_i$ is **unstable** when one finger rests near the centroid ($\|\mathbf{u}_i\| \approx 0$). Weighting by $\|\mathbf{u}_i\| \|\mathbf{v}_i\|$ yields the exact **least-squares (2D Procrustes) rotation angle**:
   $$\Delta\theta^* = \operatorname{atan2}\!\left(\sum_{i \in \mathcal{K}} (u_{i,x} v_{i,y} - u_{i,y} v_{i,x}),\;\; \sum_{i \in \mathcal{K}} (u_{i,x} v_{i,x} + u_{i,y} v_{i,y})\right)$$
   Fingers near the centroid automatically receive near-zero angular leverage, matching physical torque!

### 8.2.4 Optimal 2D Similarity Transform (2D Procrustes / Kabsch–Umeyama)

Given corresponding 2D pointer sets $\{\mathbf{p}_i\}_{i=1}^N$ (source/previous) and $\{\mathbf{q}_i\}_{i=1}^N$ (target/current) with positive optional weights $w_i > 0$ ($\sum w_i = W$, uniform $w_i = 1 \implies W = N$), we seek a **orientation-preserving** 2D similarity transform — uniform scale $s \ge 0$, proper rotation $\mathbf{R}(\theta) \in SO(2)$, and translation $\mathbf{t} \in \mathbb{R}^2$ — minimizing the weighted sum of squared residuals ([Kabsch, 1976](https://journals.iucr.org/paper?a12999); [Umeyama, 1991](https://web.stanford.edu/class/cs273/refs/umeyama.pdf)):

$$
E(s, \theta, \mathbf{t}) = \sum_{i=1}^{N} w_i \,\bigl\|\, s \mathbf{R}(\theta)\mathbf{p}_i + \mathbf{t} - \mathbf{q}_i \,\bigr\|_2^2
$$

#### Closed-Form Derivation (Zero SVD Required in 2D!)

**Step 1 — Optimal Translation (Decouple via Centroids)**:
Setting $\nabla_{\mathbf{t}} E = \mathbf{0}$:
$$
\sum_{i=1}^N w_i \bigl(s \mathbf{R}(\theta)\mathbf{p}_i + \mathbf{t} - \mathbf{q}_i\bigr) = \mathbf{0}
\implies \mathbf{t}^* = \bar{\mathbf{q}} - s \mathbf{R}(\theta)\bar{\mathbf{p}}
$$
where $\bar{\mathbf{p}} = \frac{1}{W}\sum w_i \mathbf{p}_i$ and $\bar{\mathbf{q}} = \frac{1}{W}\sum w_i \mathbf{q}_i$.

**Step 2 — Substitute Centered Coordinates** $\mathbf{p}'_i = \mathbf{p}_i - \bar{\mathbf{p}}$ and $\mathbf{q}'_i = \mathbf{q}_i - \bar{\mathbf{q}}$, and **linearize** using $a = s\cos\theta$, $b = s\sin\theta$ so that:
$$
s\mathbf{R}(\theta) = \begin{pmatrix} a & -b \\ b & a \end{pmatrix} \qquad \bigl(\det = a^2 + b^2 = s^2 \ge 0 \text{ — reflections impossible!}\bigr)
$$
The objective becomes a **strictly convex separable quadratic** in $(a, b)$:
$$
E(a, b) = \sum_{i=1}^{N} w_i \Bigl[ (a p'_{ix} - b p'_{iy} - q'_{ix})^2 + (b p'_{ix} + a p'_{iy} - q'_{iy})^2 \Bigr]
$$
*(Equivalently, in complex numbers $z_i = p'_{ix} + \mathrm{i} p'_{iy}$, $\zeta_i = q'_{ix} + \mathrm{i} q'_{iy}$, $h = a + \mathrm{i} b = s e^{\mathrm{i}\theta}$: $E(h) = \sum w_i |h z_i - \zeta_i|^2$.)*

**Step 3 — Normal Equations**:
Setting $\frac{\partial E}{\partial a} = 0$ and $\frac{\partial E}{\partial b} = 0$ yields diagonal normal equations (the cross-terms cancel identically!):

$$
S_{pp} = \sum_{i=1}^{N} w_i \bigl((p'_{ix})^2 + (p'_{iy})^2\bigr), \quad
A = \sum_{i=1}^{N} w_i \bigl(p'_{ix} q'_{ix} + p'_{iy} q'_{iy}\bigr), \quad
B = \sum_{i=1}^{N} w_i \bigl(p'_{ix} q'_{iy} - p'_{iy} q'_{ix}\bigr)
$$

$$
a^* = \frac{A}{S_{pp}}, \qquad b^* = \frac{B}{S_{pp}} \qquad (S_{pp} > 0)
$$

**Step 4 — Recover $(s^*, \theta^*, t_x^*, t_y^*)$**:

$$
s^* = \sqrt{(a^*)^2 + (b^*)^2} = \frac{\sqrt{A^2 + B^2}}{S_{pp}}, \qquad
\theta^* = \operatorname{atan2}(b^*, a^*) = \operatorname{atan2}(B, A)
$$
$$
t_x^* = \bar{q}_x - (a^* \bar{p}_x - b^* \bar{p}_y), \qquad
t_y^* = \bar{q}_y - (b^* \bar{p}_x + a^* \bar{p}_y)
$$

#### Subtle Property: $s_{\text{LSQ}} \le s_{\text{RMS}}$ (Cauchy–Schwarz Shrinkage)
By the complex Cauchy–Schwarz inequality, $|A + \mathrm{i}B| = \left|\sum w_i \overline{z_i} \zeta_i\right| \le \sqrt{S_{pp}\, S_{qq}}$, hence:
$$
s^* = \frac{\sqrt{A^2 + B^2}}{S_{pp}} \le \sqrt{\frac{S_{qq}}{S_{pp}}} = \frac{S_{\text{RMS}}(\mathbf{q})}{S_{\text{RMS}}(\mathbf{p})}
$$
- For **exact** similarity motion (and always for $N = 2$ since 2 points have 4 DOF = 4 parameters!), equality holds: $s^* = S_{\text{RMS}}(\mathbf{q}) / S_{\text{RMS}}(\mathbf{p})$.
- For **noisy / non-rigid** $N \ge 3$ motion (e.g., shearing fingers), $s^*$ shrinks toward $0$ proportional to alignment quality $\cos\psi$ (so **regression-to-the-mean** prevents a pure shear from inflating scale). In extreme anti-correlated noise ($A = B = 0$), $s^* = 0$ — clamp $s^*$ or fall back to rigid ($s = 1$) if $S_{pp} < S_{\min}^2$ or $s^* \notin [s_{\text{step,min}}, s_{\text{step,max}}]$.
- **Complexity**: Strictly **$O(N)$** time, zero matrix inversions, zero SVD, immune to the reflection bug of naïve 3D Kabsch/Arun.

```ts
export interface Similarity2D {
  scale: number;
  rotation: number; // radians
  tx: number;
  ty: number;
  /** Linearized matrix components: a = s*cos(theta), b = s*sin(theta) */
  a: number;
  b: number;
}

export function fitSimilarity2D(
  prev: ReadonlyArray<{ x: number; y: number }>,
  curr: ReadonlyArray<{ x: number; y: number }>,
  minSpanSq = 1e-4,
): Similarity2D {
  const n = prev.length;
  if (n === 0 || n !== curr.length) {
    return { scale: 1, rotation: 0, tx: 0, ty: 0, a: 1, b: 0 };
  }
  let pxMean = 0, pyMean = 0, qxMean = 0, qyMean = 0;
  for (let i = 0; i < n; i++) {
    pxMean += prev[i].x; pyMean += prev[i].y;
    qxMean += curr[i].x; qyMean += curr[i].y;
  }
  pxMean /= n; pyMean /= n; qxMean /= n; qyMean /= n;

  if (n === 1) {
    return { scale: 1, rotation: 0, tx: qxMean - pxMean, ty: qyMean - pyMean, a: 1, b: 0 };
  }

  let spp = 0, A = 0, B = 0;
  for (let i = 0; i < n; i++) {
    const px = prev[i].x - pxMean, py = prev[i].y - pyMean;
    const qx = curr[i].x - qxMean, qy = curr[i].y - qyMean;
    spp += px * px + py * py;
    A += px * qx + py * qy;
    B += px * qy - py * qx;
  }

  if (spp < minSpanSq) {
    // Degenerate overlapping pointers: pure centroid translation only
    return { scale: 1, rotation: 0, tx: qxMean - pxMean, ty: qyMean - pyMean, a: 1, b: 0 };
  }

  const a = A / spp;
  const b = B / spp;
  return {
    scale: Math.hypot(a, b),
    rotation: Math.atan2(b, a),
    tx: qxMean - (a * pxMean - b * pyMean),
    ty: qyMean - (b * pxMean + a * pyMean),
    a,
    b,
  };
}
```

### 8.2.5 Zoom-Around-Focal-Point Matrix Composition

Suppose content/world point $\mathbf{p}_w$ maps to screen point $\mathbf{p}_s = \mathbf{M}_{\text{old}} \mathbf{p}_w$, where:

$$
\mathbf{M}(s, \theta, t_x, t_y) = \mathbf{T}(\mathbf{t})\,\mathbf{R}(\theta)\,\mathbf{S}(s) =
\begin{pmatrix}
s\cos\theta & -s\sin\theta & t_x \\
s\sin\theta &  s\cos\theta & t_y \\
0 & 0 & 1
\end{pmatrix}
$$

*(In CSS, this corresponds to `transform-origin: 0 0; transform: translate(tx px, ty px) rotate(theta rad) scale(s);` — note matrix multiplication acts right-to-left on column vectors.)*

To apply an incremental gesture step $(\Delta s, \Delta\theta)$ moving focal point $\mathbf{f}_{\text{prev}} \to \mathbf{f}_{\text{curr}}$ while **keeping the exact content pixel under the fingers pinned**, require $\mathbf{M}_{\text{new}} \mathbf{p}_w = \mathbf{f}_{\text{curr}}$ whenever $\mathbf{M}_{\text{old}} \mathbf{p}_w = \mathbf{f}_{\text{prev}}$:

$$
\mathbf{M}_{\text{new}} = \underbrace{\mathbf{T}(\mathbf{f}_{\text{curr}})}_{\text{4. move to new focal}} \cdot
\underbrace{\mathbf{R}(\Delta\theta)}_{\text{3. rotate}} \cdot
\underbrace{\mathbf{S}(\Delta s)}_{\text{2. scale}} \cdot
\underbrace{\mathbf{T}(-\mathbf{f}_{\text{prev}})}_{\text{1. shift focal to origin}} \cdot
\mathbf{M}_{\text{old}}
$$

*Pinning Proof*: Substituting $\mathbf{M}_{\text{old}} \mathbf{p}_w = \mathbf{f}_{\text{prev}}$:
$$\mathbf{M}_{\text{new}} \mathbf{p}_w = \mathbf{T}(\mathbf{f}_{\text{curr}})\mathbf{R}(\Delta\theta)\mathbf{S}(\Delta s)\bigl(\mathbf{f}_{\text{prev}} - \mathbf{f}_{\text{prev}}\bigr) = \mathbf{T}(\mathbf{f}_{\text{curr}})\mathbf{0} = \mathbf{f}_{\text{curr}} \quad \blacksquare$$

**Explicit Closed-Form Parameter Update**:
$$
\begin{aligned}
s_{\text{new}} &= \operatorname{clamp}(s_{\text{old}} \cdot \Delta s,\; s_{\min},\; s_{\max}) \\
\Delta s_{\text{eff}} &= \frac{s_{\text{new}}}{s_{\text{old}}} \qquad \text{(CRITICAL: use clamped effective ratio!)} \\
\theta_{\text{new}} &= \theta_{\text{old}} + \Delta\theta \\
\mathbf{t}_{\text{new}} &= \mathbf{f}_{\text{curr}} - \Delta s_{\text{eff}}\,\mathbf{R}(\Delta\theta)\bigl(\mathbf{f}_{\text{prev}} - \mathbf{t}_{\text{old}}\bigr)
\end{aligned}
$$

In scalar components (with $c = \cos\Delta\theta$, $\sigma = \sin\Delta\theta$, $d_x = f_{\text{prev},x} - t_{\text{old},x}$, $d_y = f_{\text{prev},y} - t_{\text{old},y}$):
$$
t_{\text{new},x} = f_{\text{curr},x} - \Delta s_{\text{eff}}(c\, d_x - \sigma\, d_y), \qquad
t_{\text{new},y} = f_{\text{curr},y} - \Delta s_{\text{eff}}(\sigma\, d_x + c\, d_y)
$$

*Pure-zoom special case* ($\Delta\theta = 0$, $\mathbf{f}_{\text{curr}} = \mathbf{f}_{\text{prev}} = \mathbf{f}$):
$$\mathbf{t}_{\text{new}} = \mathbf{f} - \Delta s_{\text{eff}}(\mathbf{f} - \mathbf{t}_{\text{old}}) = \mathbf{t}_{\text{old}} + (1 - \Delta s_{\text{eff}})(\mathbf{f} - \mathbf{t}_{\text{old}})$$

> **Common Bug**: If you clamp $s_{\text{new}}$ to $[s_{\min}, s_{\max}]$ *after* computing $\mathbf{t}_{\text{new}}$ with the unclamped $\Delta s$, continuing to pinch at the zoom limit causes the canvas to **slide laterally away from the fingers**. Always recompute $\Delta s_{\text{eff}} = s_{\text{new}} / s_{\text{old}}$ first!

---

## 8.3 Slop Metrics, Dead-Zone Subtraction & Directional Locking

### 8.3.1 Slop Metric Geometries & Directional Bias

Given displacement $\mathbf{d} = (\Delta x, \Delta y) = \mathbf{p}(t) - \mathbf{p}(t_0)$ in polar coordinates $(R, \phi)$ and nominal slop radius $r > 0$ (e.g., Android `ViewConfiguration.getScaledTouchSlop()` $\approx 8\text{ dp}$, Flutter `kTouchSlop = 18.0` logical px, iOS scroll ~10 pt):

| Metric / Shape | Activation Inequality | Polar Activation Radius $R_{\text{act}}(\phi)$ | Axial ($0^\circ, 90^\circ$) | Diagonal ($45^\circ$) | Max/Min Bias Ratio | Dead-Zone Area | Cost |
|---|---|---|---:|---:|---:|---:|---|
| **Euclidean Circle ($L_2$)** | $\Delta x^2 + \Delta y^2 > r^2$ | $r$ | $r$ | $r$ | **`1.000`** (isotropic) | $\pi r^2 \approx 3.14 r^2$ | 2 mul, 1 add (no `sqrt`!) |
| **Chebyshev Square ($L_\infty$)** | $\max(\|\Delta x\|, \|\Delta y\|) > r$ | $\dfrac{r}{\max(\|\cos\phi\|, \|\sin\phi\|)}$ | $r$ | $\sqrt{2}\,r \approx 1.414 r$ | **`1.414`** (+41.4% diag) | $4 r^2$ | 2 abs, 1 max |
| **Manhattan Diamond ($L_1$)** | $\|\Delta x\| + \|\Delta y\| > r$ | $\dfrac{r}{\|\cos\phi\| + \|\sin\phi\|}$ | $r$ | $\dfrac{r}{\sqrt{2}} \approx 0.707 r$ | **`1.414`** (-29.3% diag) | $2 r^2$ | 2 abs, 1 add |
| **Projected 1D Axis** | $\|\Delta x\| > r$ | $\dfrac{r}{\|\cos\phi\|}$ | $r$ (on $x$), $\infty$ (on $y$) | $\sqrt{2}\,r \approx 1.414 r$ | $\infty$ | Unbounded strip | 1 abs |

**Key Tradeoffs**:
- **$L_2$ circle** is strictly optimal for 2D free panning and tap-cancel guards because squared comparison ($\Delta x^2 + \Delta y^2 > r^2$) avoids `sqrt` with zero directional bias.
- **$L_\infty$ square** suppresses diagonal micro-drifts slightly more strongly ($1.414r$ diagonally), which accidentally matches two orthogonal 1D threshold checks (`|dx| > r || |dy| > r`).
- **$L_1$ diamond** triggers **29.3% prematurely** on 45° diagonal jitter — generally undesirable for tap cancellation unless scaled up by $\approx \sqrt{2}$.
- **Projected 1D axis** works naturally for single-axis sliders/scrollers paired with an orthogonal competitor, provided it is combined with a cone-angle check (otherwise a 44° swipe activates after $\sqrt{2}r$).

### 8.3.2 Slop Subtraction & Soft Ramp-In

When a drag crosses slop $r$ and activates, a **naïve recognizer** emits the full raw displacement $\mathbf{d}$ on the activation frame — causing the UI element to **visibly snap/jump by $r$ pixels** (e.g., an 8–18 px pop). Three continuous remedies exist:

1. **Radial Slop Subtraction** (for 2D free drag, $L_2$ metric):
   $$
   \mathbf{d}_{\text{eff}}(\mathbf{d}) = \begin{cases}
   \mathbf{0}, & \|\mathbf{d}\|_2 \le r \\[4pt]
   \mathbf{d} - r\,\dfrac{\mathbf{d}}{\|\mathbf{d}\|_2} = \bigl(\|\mathbf{d}\|_2 - r\bigr)\hat{\mathbf{d}}, & \|\mathbf{d}\|_2 > r
   \end{cases}
   $$
   *Equivalently*, reset the drag anchor to $\mathbf{p}_{\text{anchor}} = \mathbf{p}(t_0) + r\hat{\mathbf{d}}$ at activation so $\mathbf{d}_{\text{eff}} = \mathbf{p}(t) - \mathbf{p}_{\text{anchor}}$ maintains exact 1:1 tracking afterward (note: the finger stays permanently offset by $r$ px from its original grab point).

2. **Axial Slop Subtraction** (for 1D scroll / axis-locked pan):
   $$
   d_{\text{eff}}(x) = \begin{cases}
   0, & |x| \le r \\
   \operatorname{sgn}(x)\,(|x| - r), & |x| > r
   \end{cases}
   $$
   *This is standard in Android `ScrollView` / `RecyclerView` (`dy > mTouchSlop ? dy - mTouchSlop : dy + mTouchSlop`).*

3. **Smoothstep Catch-Up Ramp** (eliminates *both* the initial jump **and** the permanent $r$-pixel offset!):
   Over a catch-up band $u \in [0, 1]$ where $u = \operatorname{clamp}\!\left(\dfrac{\|\mathbf{d}\|_2 - r}{w},\; 0,\; 1\right)$ (e.g., $w = 2r$ to $4r$), smoothly blend from subtracted displacement to true unsubtracted displacement:
   - Cubic Hermite smoothstep ($C^1$): $h_3(u) = 3u^2 - 2u^3$
   - Quintic smootherstep ($C^2$): $h_5(u) = 6u^5 - 15u^4 + 10u^3$
   $$
   \mathbf{d}_{\text{eff}} = \mathbf{d} - r\bigl(1 - h(u)\bigr)\hat{\mathbf{d}}_{\text{lock}}
   $$
   *Check*: At $\|\mathbf{d}\| = r$ ($u=0$), $\mathbf{d}_{\text{eff}} = \mathbf{0}$ (zero pop). At $\|\mathbf{d}\| \ge r + w$ ($u=1$), $\mathbf{d}_{\text{eff}} = \mathbf{d}$ (exact 1:1 pixel registration with initial touch point!). Peak instantaneous gain during catch-up is $1 + \frac{r}{w}\max h'(u)$: for cubic $h_3$ ($\max h_3' = 1.5$) with $w = 3r$, peak gain is $1.5\times$ (barely perceptible); with $w = 6r$, peak gain is $1.25\times$.
   *(Caveat: latch $u_{\max} = \max(u_{\max}, u)$ monotonically once engaged, otherwise reversing back into $[r, r+w]$ exhibits reverse catch-up elasticity.)*

### 8.3.3 Directional & Axis Locking Algorithms

Human thumb swipes follow an **arc** pivoted at the carpometacarpal joint, naturally producing 10°–25° of unintended lateral drift during an intended vertical scroll. Axis locking ("railing") projects minor off-axis deltas to zero.

#### 1. Static Cone-Angle Lock
Given vector $(\Delta x, \Delta y)$ measured once $\|\mathbf{d}\| > r$:
$$\theta_x = \operatorname{atan2}(|\Delta y|,\; |\Delta x|) \in \left[0, \frac{\pi}{2}\right]$$
- Lock **Horizontal** if $\theta_x < \theta_{\text{lock}}$ (equivalently $|\Delta y| < |\Delta x| \tan\theta_{\text{lock}}$ — avoids `atan2`!)
- Lock **Vertical** if $\theta_x > \frac{\pi}{2} - \theta_{\text{lock}}$ (equivalently $|\Delta x| < |\Delta y| \tan\theta_{\text{lock}}$)
- **Free (diagonal)** if $\theta_{\text{lock}} \le \theta_x \le \frac{\pi}{2} - \theta_{\text{lock}}$ (empty when $\theta_{\text{lock}} = 45^\circ$).

#### 2. Android `ViewPager` / `ViewPager2` Asymmetric Slope Test
In AndroidX [`ViewPager.java`](https://android.googlesource.com/platform/frameworks/support/+/5b614a46f6ffb3e9ca5ab6321c12412550a4e13a/viewpager/src/main/java/androidx/viewpager/widget/ViewPager.java) `onInterceptTouchEvent`:
```java
if (xDiff > mTouchSlop && xDiff * 0.5f > yDiff) {
    // Intercept as horizontal page drag
} else if (yDiff > mTouchSlop) {
    // Yield to vertical parent/child scroll for remainder of gesture
    mIsUnableToDrag = true;
}
```
Here $\tan\theta_{\text{lock}} = 0.5 \implies \theta_{\text{lock}} = \arctan(0.5) \approx \mathbf{26.57^\circ}$ (`0.4636 rad`) from horizontal! This intentionally biases toward vertical scrolling (63.43° cone) so casual thumb-scrolling down a page doesn't accidentally swipe a horizontal carousel.

#### 3. Firefox APZ (Gecko) Sticky Axis Lock with Breakout
Verified from Mozilla's [`AsyncPanZoomController.cpp`](https://searchfox.org/firefox-main/source/gfx/layers/apz/src/AsyncPanZoomController.cpp), [`StaticPrefList.yaml`](https://searchfox.org/firefox-main/source/modules/libpref/init/StaticPrefList.yaml), [Bugzilla 1713403](https://bugzilla.mozilla.org/show_bug.cgi?id=1713403), and [Firefox default pref tables](https://cat-in-136.github.io/2019/11/diff-between-firefox-710-beta-6-default.html):

| Preference | Default Value | Exact Meaning |
|---|---|---|
| `apz.axis_lock.mode` | `0`=FREE, `1`=STANDARD, `2`=STICKY, `3`=DOMINANT_AXIS | `FREE`: no lock; `STANDARD`: locked until gesture stops; `STICKY`: locked with breakout to free panning; `DOMINANT_AXIS`: per-event dominant axis (Safari macOS parity) |
| `apz.axis_lock.lock_angle` | `0.523599` rad ($\pi/6 = \mathbf{30^\circ}$) | Initial angle from cardinal axis within which pan enters `PANNING_LOCKED_X` or `PANNING_LOCKED_Y` |
| `apz.axis_lock.breakout_angle` | `0.392699` rad ($\pi/8 = \mathbf{22.5^\circ}$) | Angle from the *perpendicular* axis (i.e. $> 67.5^\circ$ off the locked axis) that triggers breakout |
| `apz.axis_lock.breakout_threshold` | `0.03125` in ($\mathbf{1/32\text{ in}} \approx 0.79\text{ mm}$, ~3 CSS px at 96 dpi) | Minimum movement distance in inches before checking breakout (prevents 1-pixel jitter from breaking lock) |
| `apz.axis_lock.direct_pan_angle` | `1.0472` rad ($\pi/3 = \mathbf{60^\circ}$) | Angle threshold separating direct-axis panning checks |

In **STICKY** mode, transitioning `PANNING_LOCKED_Y` $\to$ `PANNING` (free) requires a sustained perpendicular movement exceeding **both** `breakout_threshold` (spatial filter) and steering within `breakout_angle` ($\pi/8 = 22.5^\circ$) of the orthogonal axis — creating a wide **angular hysteresis band** ($30^\circ$ to $67.5^\circ$) so jitter never chatters between locked and free states!

#### 4. Chromium Rail Mode & CSS `scroll-axis-lock`
Chromium's compositor (`cc/input`, see [`cc/input` documentation](https://chromium.googlesource.com/chromium/src/+/HEAD/cc/input/)) implements scroll **railing** (`FREE`, `HORIZONTAL`, `VERTICAL`), suppressing minor perpendicular deltas during scrolling while allowing breakout when perpendicular motion dominates, plus macOS trackpad wheel railing (`MouseWheelRailsFilterMac`). Historically authors had to intercept `touch-action: none` to disable railing on 2D canvases/maps. CSS Overflow Level 5 introduces **`scroll-axis-lock: auto | none`** (shipped in Chromium 153; [Chrome Status 5908461532610560](https://chromestatus.com/feature/5908461532610560), [Bram.us analysis](https://www.bram.us/2026/08/09/unlock-diagonal-scrolling-with-css-scroll-axis-lock-none/)), letting 2D scrollers disable compositor railing declaratively. *(Note: exact internal pixel/ratio constants inside Chromium's touch rail breakout logic are flagged in Section 8.7.)*

#### 5. Hysteresis Dead-Zone State Machine (Preventing Oscillation)
For custom 2D recognizers that support switching between locked and free panning without chattering:
- Maintain two angles: $\theta_{\text{enter}} < \theta_{\text{exit}}$ (e.g., lock when within $25^\circ$ of axis; break out only when off-axis deviation exceeds $55^\circ$ over a rolling distance window $L_{\text{break}} \ge 12\text{–}24\text{ dp}$).
- When breaking out from `LOCKED_Y` to `FREE`, accumulate the discarded perpendicular delta or smoothstep it in — **never** dump the entire accumulated off-axis drift on the single breakout frame!

---

## 8.4 Velocity Estimation, Smoothing & Prediction Filters

Velocity is the **first time-derivative** of a noisy, quantized, irregularly sampled position stream $x_i = x(t_i) + \varepsilon_i$ with $\operatorname{Var}(\varepsilon_i) = \sigma_x^2$. Differentiation multiplies high-frequency noise amplitude by $\omega = 2\pi f$ (a +6 dB/octave high-pass gain), creating an inescapable **bias–variance (lag vs. jitter) tradeoff**.

### 8.4.1 Master Comparative Analysis Table

| Method | Time / Space per Update | Irregular $\Delta t$? | Lag (Phase Delay) | Noise Rejection | Acceleration Tracking | Primary Use Case |
|---|---:|:---:|---|---|---|---|
| **2-pt Finite Diff** | $O(1)$ / $O(1)$ | Yes (explodes if $\Delta t \to 0$) | Minimal ($\Delta t / 2$) | Very poor ($\frac{\sqrt{2}\sigma_x}{\Delta t}$) | Unbiased for linear | Raw input to downstream filter; **never** raw fling |
| **EMA / Low-Pass (ZOH)** | $O(1)$ / $O(1)$ | Yes (`1 - exp(-dt/tau)`) | $\approx \tau - \Delta t / 2$ | Good (1st-order -6 dB/oct) | Lags constant accel by $\tau$ | Simple smoothing, cheap velocity trackers |
| **Android `INT1` / `INT2`** | $O(1)$ / $O(1)$ | Yes (`dt / (tau + dt)`) | $\tau = 10\text{ ms}$ | Moderate | `INT2` integrates filtered accel | Lightweight stateful tracking (AOSP optional) |
| **LSQ1 (Linear Reg.)** | $O(M)$ / $O(M)$ | Yes | High for accel ($\approx W/2$) | Excellent ($\propto M^{-3/2}$) | **Biased** (estimates mid-window $v$) | Steady drags, slow UI widgets |
| **LSQ2 / Causal Savitzky–Golay** | $O(M)$ / $O(M)$ | Yes | **Zero** for constant accel | Moderate (**poor if $M \le 4$!**) | **Unbiased** at $t = t_{\text{now}}$ | **Android default X/Y fling** (`W = 100 ms`) |
| **Weighted WLSQ2** | $O(M)$ / $O(M)$ | Yes | Low | Better against edge noise (`CENTRAL`) | Unbiased for quadratic | Noisy digitizers, peel-off suppression |
| **Impulse (Work–Energy)** | $O(M)$ / $O(M)$ | Yes | Very low | Resistant to short reversal if heavy energy built | Physical impulse feel | **Android `AXIS_SCROLL` default**; Wear/Jetpack Compose |
| **1€ (One Euro) Filter** | $O(1)$ / $O(1)$ | Yes ($T_e = \Delta t$) | Adaptive (low at high speed!) | Adaptive (high at low speed!) | Fast via $\beta |\dot{\hat{x}}|$ | **Position smoothing** (ink, drag cursor, XR, Chrome Android) |
| **Kalman Filter** | $O(d^3)$ ($d \in \{2,3,4\}$) / $O(d^2)$ | Yes ($\mathbf{F}(\Delta t)$) | Can be **negative** (predicts!) | Optimal MMSE (if Gaussian model holds) | Good for CA/CJ models | Forward **prediction** (Chromium `ui/base/prediction`, stylus ink) |

### 8.4.2 Simple Finite Difference & Quantization Noise Amplification

With $v_i = \dfrac{x_i - x_{i-1}}{\Delta t}$ and independent additive noise $\varepsilon_i \sim (0, \sigma_x^2)$:

$$
\operatorname{Var}(v_i) = \frac{\operatorname{Var}(\varepsilon_i) + \operatorname{Var}(\varepsilon_{i-1})}{\Delta t^2} = \frac{2\sigma_x^2}{\Delta t^2}
\implies \sigma_v = \frac{\sqrt{2}\,\sigma_x}{\Delta t} = \sqrt{2}\, f_s\, \sigma_x
$$

Even for a **noiseless** sensor quantized to integer pixels ($q = 1\text{ px}$), uniform rounding error has $\sigma_x = q / \sqrt{12} \approx 0.289\text{ px}$:
- At $f_s = 60\text{ Hz}$ ($\Delta t = 16.67\text{ ms}$): $\sigma_v \approx \mathbf{24.5\text{ px/s}}$
- At $f_s = 240\text{ Hz}$ ($\Delta t = 4.17\text{ ms}$): $\sigma_v \approx \mathbf{98.0\text{ px/s}}$
- At $f_s = 1000\text{ Hz}$ ($\Delta t = 1.00\text{ ms}$): $\sigma_v \approx \mathbf{408.2\text{ px/s}}$!

**Higher touch sampling rates make naïve finite-difference velocity linearly *noisier*!**

### 8.4.3 Frame-Rate-Independent EMA / First-Order Low-Pass Filter

A continuous-time first-order RC low-pass filter satisfies:
$$
\tau \frac{d\hat{x}}{dt} + \hat{x}(t) = x(t), \qquad \tau = \frac{1}{2\pi f_c}
$$
where $\tau$ is the time constant (seconds) and $f_c$ is the $-3\text{ dB}$ cutoff frequency (Hz).

A constant smoothing factor $\alpha$ (like `0.2`) is **broken across refresh rates** (smoothing twice as strongly at 120 Hz as at 60 Hz!). Use a $\Delta t$-aware discretization:

1. **Exact Zero-Order-Hold (Exponential) EMA**: Assuming $x(t)$ is constant over $[t_{i-1}, t_i]$:
   $$
   \alpha_{\text{ZOH}}(\Delta t, \tau) = 1 - e^{-\Delta t / \tau}, \qquad
   \hat{x}_i = \alpha\, x_i + (1 - \alpha)\,\hat{x}_{i-1} = \hat{x}_{i-1} + \alpha(x_i - \hat{x}_{i-1})
   $$
   *Exact semigroup property*: stepping twice by $\Delta t / 2$ on a constant input yields the exact same result as one step of $\Delta t$. Steady-state lag on a constant-velocity ramp $x(t) = vt$ is $\Delta t \cdot \frac{e^{-\Delta t/\tau}}{1 - e^{-\Delta t/\tau}} \approx \tau - \frac{\Delta t}{2}$.

2. **Backward-Euler EMA** (used by 1€ Filter and Android `IntegratingVelocityTrackerStrategy`):
   Replacing $\dot{\hat{x}} \approx (\hat{x}_i - \hat{x}_{i-1}) / \Delta t$:
   $$
   \alpha_{\text{BE}}(\Delta t, \tau) = \frac{\Delta t}{\tau + \Delta t} = \frac{1}{1 + \tau / \Delta t}
   $$
   Avoids `exp()`; unconditional stability $\alpha_{\text{BE}} \in (0, 1)$ for all $\Delta t > 0, \tau > 0$. Steady-state ramp lag is **identically $\tau$**! At 120 Hz ($\Delta t = 8.33\text{ ms}$):

   | Cutoff $f_c$ | $\tau = 1/(2\pi f_c)$ | $\alpha_{\text{BE}}$ | $\alpha_{\text{ZOH}}$ |
   |---:|---:|---:|---:|
   | 1.0 Hz | 159.15 ms | `0.0498` | `0.0510` |
   | 5.0 Hz | 31.83 ms | `0.2075` | `0.2303` |
   | 20.0 Hz | 7.96 ms | `0.5115` | `0.6491` |
   | 60.0 Hz | 2.65 ms | `0.7585` | `0.9568` |

3. **Android `INT1` / `INT2`** ([`VelocityTracker.cpp`](https://android.googlesource.com/platform/frameworks/native/+/master/libs/input/VelocityTracker.cpp)): Skips updates if $\Delta t \le 2\text{ ms}$ (`MIN_TIME_DELTA`); uses `FILTER_TIME_CONSTANT = 0.010 s` (10 ms) with $\alpha = \Delta t / (\tau + \Delta t)$. `INT1` filters raw instantaneous velocity $v = \Delta x / \Delta t$; `INT2` filters instantaneous acceleration $a = (v - \hat{v}) / \Delta t$ and advances $\hat{v} \leftarrow \hat{v} + (\hat{a}\,\Delta t)\alpha$.

### 8.4.4 Sliding-Window Linear & Quadratic Regression (LSQ1, LSQ2, WLSQ2 / Savitzky–Golay)

Keep a sliding ring buffer of the $M$ most recent raw samples within horizon $H$ (in Android [`VelocityTracker.h`](https://android.googlesource.com/platform/frameworks/native/+/android-7.1.1_r58/include/input/VelocityTracker.h): **`HORIZON = 100 ms`**, **`HISTORY_SIZE = 20`**). Shift timestamps relative to the newest sample so the evaluation point is $\tau = 0$:

$$
\tau_i = t_i - t_{M-1} \le 0, \qquad y_i = x(t_i), \qquad i = 0, \dots, M-1
$$

*(Critical numerical hygiene: subtracting $t_{M-1}$ eliminates catastrophic floating-point cancellation when computing $\sum t_i^4$ on millisecond/nanosecond monotonic clocks!)*

#### Linear Regression (LSQ1, degree 1: $y(\tau) \approx b_0 + b_1 \tau$)
$$
b_1 = \frac{S_{\tau y}}{S_{\tau\tau}} = \frac{\sum_{i=0}^{M-1} \tau_i y_i - \frac{1}{M}\left(\sum \tau_i\right)\left(\sum y_i\right)}{\sum_{i=0}^{M-1} \tau_i^2 - \frac{1}{M}\left(\sum \tau_i\right)^2}
$$
Evaluates the **average** velocity over the window. Unbiased if acceleration is zero, but if the user accelerates during the last 100 ms ($y(\tau) = b_0 + b_1 \tau + b_2 \tau^2$), LSQ1 estimates $b_1 + 2 b_2 \bar{\tau} \approx b_1 - a H / 2$ (underestimating accelerating flings and overestimating braking flings).

#### Quadratic Regression (LSQ2, degree 2: $y(\tau) \approx b_0 + b_1 \tau + b_2 \tau^2$)
Since $y'(0) = b_1$, the velocity at the newest sample $t_{M-1}$ is directly $b_1$. With weights $w_i > 0$ minimizing $\sum_{i=0}^{M-1} w_i^2 \bigl(y_i - (b_0 + b_1 \tau_i + b_2 \tau_i^2)\bigr)^2$, let $\omega_i = w_i^2$. The **$3 \times 3$ weighted normal equations** are:

$$
\begin{pmatrix}
\sum \omega_i & \sum \omega_i \tau_i & \sum \omega_i \tau_i^2 \\
\sum \omega_i \tau_i & \sum \omega_i \tau_i^2 & \sum \omega_i \tau_i^3 \\
\sum \omega_i \tau_i^2 & \sum \omega_i \tau_i^3 & \sum \omega_i \tau_i^4
\end{pmatrix}
\begin{pmatrix} b_0 \\ b_1 \\ b_2 \end{pmatrix}
=
\begin{pmatrix}
\sum \omega_i y_i \\
\sum \omega_i \tau_i y_i \\
\sum \omega_i \tau_i^2 y_i
\end{pmatrix}
$$

**Unweighted Closed Form** (eliminating $b_0$ via the Schur complement — exact formula implemented in Android's `solveUnweightedLeastSquaresDeg2`, [`VelocityTracker.cpp`](https://android.googlesource.com/platform/frameworks/native/+/master/libs/input/VelocityTracker.cpp)):
Let $s_k = \sum_{i=0}^{M-1} \tau_i^k$ ($k=1..4$), $s_y = \sum y_i$, $s_{\tau y} = \sum \tau_i y_i$, $s_{\tau^2 y} = \sum \tau_i^2 y_i$. Define centered moments:
$$
\begin{aligned}
S_{xx} &= s_2 - \frac{s_1^2}{M}, &
S_{xy} &= s_{\tau y} - \frac{s_1 s_y}{M}, &
S_{xx^2} &= s_3 - \frac{s_1 s_2}{M}, \\
S_{x^2 y} &= s_{\tau^2 y} - \frac{s_2 s_y}{M}, &
S_{x^2 x^2} &= s_4 - \frac{s_2^2}{M}, &
\Delta &= S_{xx}\, S_{x^2 x^2} - S_{xx^2}^2
\end{aligned}
$$
$$
\hat{v}(t_{M-1}) = b_1 = \frac{S_{xy}\, S_{x^2 x^2} - S_{x^2 y}\, S_{xx^2}}{\Delta} \qquad (\text{fallback to LSQ1 if } M = 2 \text{ or } |\Delta| < \varepsilon)
$$

For general degree $n$ and weighted fits (`WLSQ2`), AOSP avoids squaring the condition number of the Vandermonde matrix by solving $\mathbf{W}\mathbf{A}\mathbf{b} \approx \mathbf{W}\mathbf{y}$ via **Gram–Schmidt QR decomposition** ($\mathbf{R}_1 \mathbf{b} = \mathbf{Q}_1^\top \mathbf{W}\mathbf{y}$, with norm guard `norm < 1e-6`). Verified AOSP weighting profiles (`age` $= -\tau_i$ in ms):
- **`WLSQ2_DELTA`**: Weights sample $i$ by elapsed time to sample $i+1$: linearly ramps `0.5` at 0 ms $\to$ `1.0` at $\ge 10\text{ ms}$ (newest sample gets `1.0`), preventing burst-clustered samples from dominating.
- **`WLSQ2_CENTRAL`**: Trapezoidal taper — `0.5` at 0 ms $\to$ `1.0` at 10–50 ms $\to$ `0.5` at $\ge 60\text{ ms}$. Explicitly **downweights the newest 10 ms** to damp lift-off peel!
- **`WLSQ2_RECENT`**: `1.0` for age $\le 50\text{ ms}$, linearly tapering to `0.5` at 100 ms.

#### Savitzky–Golay Equivalence & Endpoint Noise Amplification Trap

When samples are **uniformly spaced** ($\tau_i = -(M - 1 - i)\Delta t$), polynomial least-squares differentiation reduces to a fixed FIR convolution — a **Savitzky–Golay derivative filter** ([Savitzky & Golay, *Anal. Chem.* 1964](https://pubs.acs.org/ancham/article/36/8/1627/1020927/Smoothing-and-Differentiation-of-Data-by)):
- **5-point symmetric *midpoint* derivative** (non-causal, 2-sample delay): $\hat{v}_2 = \frac{-2x_0 - x_1 + x_3 + 2x_4}{10\,\Delta t}$, noise factor $\sqrt{\frac{10}{100}} = 0.316$.
- **5-point *causal endpoint* LSQ2 derivative** (zero delay at $x_4$):
  $$\hat{v}_4 = \frac{26 x_0 - 27 x_1 - 40 x_2 - 13 x_3 + 54 x_4}{70\,\Delta t}, \qquad \frac{\sigma_v}{\sigma_x / \Delta t} = \sqrt{\frac{87}{70}} \approx \mathbf{1.115}$$
- **3-point causal endpoint LSQ2 derivative**: $\hat{v}_2 = \frac{x_0 - 4 x_1 + 3 x_2}{2\,\Delta t}$, noise factor $\frac{\sqrt{26}}{2} \approx \mathbf{2.550}$ (**80% noisier** than 2-point finite difference!).

| Window Size $M$ | 2-pt Finite Diff ($\sigma_v \Delta t / \sigma_x$) | LSQ1 Slope ($\sigma_v \Delta t / \sigma_x$) | Causal Endpoint LSQ2 ($\sigma_v \Delta t / \sigma_x$) | Key Observation |
|---:|---:|---:|---:|---|
| 2 | `1.414` | `1.414` | — (falls back to LSQ1) | Identical |
| 3 | `1.414` | `0.707` | **`2.550`** | Exact quadratic interpolation; heavily amplifies noise! |
| 5 | `1.414` | `0.316` | `1.115` | Final sample carries weight `+54/70 ≈ +0.77` — sensitive to peel-off |
| 8 | `1.414` | `0.154` | `0.562` | Typical ~60–65 ms window at 120 Hz |
| 12 | `1.414` | `0.084` | `0.312` | Typical ~100 ms window at 120 Hz |

> **Engineering Insight**: Never apply unweighted causal LSQ2 on tiny windows ($M = 3$ or $M = 4$); at 120 Hz, wait for $M \ge 5$ samples (or use `LSQ1` for $M \le 4$, or `WLSQ2_CENTRAL`). A single **$-2\text{ px}$ lift-off peel** on $x_4$ at 120 Hz shifts 5-point LSQ2 velocity by $\frac{54}{70}(-2)(120) \approx -185\text{ px/s}$, and on 3-point LSQ2 by $\frac{3}{2}(-2)(120) = -360\text{ px/s}$!

### 8.4.5 Impulse-Based Kinetic Energy Velocity Tracker

Introduced in AOSP ([`ImpulseVelocityTrackerStrategy` in `VelocityTracker.cpp`](https://android.googlesource.com/platform/frameworks/native/+/master/libs/input/VelocityTracker.cpp); default strategy for `AMOTION_EVENT_AXIS_SCROLL`, also used in Jetpack Compose / WearOS), this models the scrolled viewport as a rigid body of unit mass ($m = 1$) pushed by the finger.

#### Work–Energy Derivation
From Newton's second law $F = m\frac{dv}{dt}$ and differential work $dW = F\,dx = m\frac{dv}{dt}\,dx = m v\,dv$, the net kinetic energy per unit mass is:
$$
w = \frac{W}{m} = \frac{1}{2} v_{\text{final}}^2 \implies v = \operatorname{sgn}(w)\,\sqrt{2\,|w|}
$$
Over discrete segments $i = 0, \dots, M - 2$ with instantaneous segment speed $v_{\text{curr}, i} = \dfrac{x_{i+1} - x_i}{t_{i+1} - t_i}$ (or $\dfrac{\Delta x_{i+1}}{t_{i+1} - t_i}$ for differential axes), AOSP maintains running signed work-per-mass $w$ (initially $w = 0$):

$$
v_{\text{prev}} = \operatorname{sgn}(w)\,\sqrt{2|w|}, \qquad
w \leftarrow w + (v_{\text{curr},i} - v_{\text{prev}})\,|v_{\text{curr},i}|
$$
$$
\text{Initial condition (first segment } i = 0\text{ only):} \quad w \leftarrow \frac{1}{2}\,w = \frac{1}{2}\,v_{\text{curr},0}\,|v_{\text{curr},0}|
$$

**Why the $\frac{1}{2}$ factor at $i = 0$?** Because the 100 ms horizon clips an ongoing drag that was *already moving* at $v_0$, its starting kinetic energy is $\frac{1}{2} v_0^2$, not $v_0^2$. With this boundary condition:
- **Constant velocity** $v_{\text{curr},i} \equiv V$: at $i=0$, $w = \frac{1}{2} V|V| \implies v_{\text{prev}} = V$; for every $i \ge 1$, $(V - V)|V| = 0$, so $v_{\text{final}} = V$ **exactly**!
- **Crucial implementation subtlety**: Note that AOSP uses $v_{\text{prev}} = \operatorname{sgn}(w)\sqrt{2|w|}$ (reconstructed from *accumulated energy*), **not** the previous raw segment speed $v_{\text{curr},i-1}$. This turns the loop into a **nonlinear velocity-weighted IIR accumulator**: high-speed segments inject/remove energy quadratically ($\propto |v_{\text{curr}}|$), whereas a brief low-speed peel-back near lift-off carries much less energy!
  - *Numerical check*: 9 steady segments at $+1000\text{ px/s}$ (`8 px / 8 ms`) followed by a **$-2\text{ px}$ lift-off peel** (`-250 px/s`): $w = 500{,}000 + (-250 - 1000)(250) = 187{,}500 \implies v_{\text{final}} = +\mathbf{612.37\text{ px/s}}$ (attenuated, **no sign flip**!). However, a tiny $\Delta t$ spike causing huge spurious $|v_{\text{curr}}|$ *will* dominate $w$, so guard against $\Delta t \le 0$ / sub-millisecond jitter.

### 8.4.6 The 1€ (One Euro) Filter

Proposed by **Casiez, Roussel & Vogel (CHI 2012)** ([official page](https://gery.casiez.net/1euro/), [paper PDF](https://gery.casiez.net/publications/CHI2012-casiez.pdf)), the 1€ filter ("one Euro", an homage to Wobbrock's `$1` recognizer) is an adaptive first-order low-pass filter used widely across interactive graphics, XR, and Chromium on Android (`ui/base/prediction/one_euro_filter.cc`). Its core idea: **humans are sensitive to jitter at low speed and to lag at high speed**, so vary the cutoff frequency $f_c$ linearly with speed!

#### Exact Equations
Given raw sample $x_i$ arriving at interval $T_e = t_i - t_{i-1} > 0$ (in seconds; nominal $T_e = 1 / f_{\text{rate}}$), smoothing-factor helper:
$$
\tau(f_c) = \frac{1}{2\pi f_c}, \qquad \alpha(T_e, f_c) = \frac{1}{1 + \tau(f_c) / T_e} = \frac{2\pi f_c T_e}{1 + 2\pi f_c T_e}
$$

1. **Initialization ($i = 0$)**: $\hat{x}_0 = x_0$, $\dot{\hat{x}}_0 = 0$.
2. **Raw derivative**: $\dot{x}_i = \dfrac{x_i - \hat{x}_{i-1}}{T_e}$ *(note: using $x_i - x_{i-1}$ vs $x_i - \hat{x}_{i-1}$: the original CHI 2012 pseudocode uses $(x_i - \hat{x}_{i-1})/T_e$ to avoid derivative noise spikes; later reference updates in [`casiez/OneEuroFilter`](https://github.com/casiez/OneEuroFilter) also note using $(x_i - x_{i-1})/T_e$ — both converge closely when $f_{c_d} = 1\text{ Hz}$)*.
3. **Filtered derivative** (fixed derivative cutoff $f_{c_d}$, typically **`1.0 Hz`**):
   $$\alpha_d = \alpha(T_e, f_{c_d}), \qquad \dot{\hat{x}}_i = \alpha_d \dot{x}_i + (1 - \alpha_d)\dot{\hat{x}}_{i-1}$$
4. **Adaptive cutoff frequency**:
   $$f_c = f_{c_{\min}} + \beta \, |\dot{\hat{x}}_i|$$
5. **Filtered position**:
   $$\alpha_x = \alpha(T_e, f_c), \qquad \hat{x}_i = \alpha_x x_i + (1 - \alpha_x)\hat{x}_{i-1}$$

**Dimensional Analysis of $\beta$**: Since $f_c$ is in $\text{Hz} = \text{s}^{-1}$ and $|\dot{\hat{x}}_i|$ is in $\text{units}/\text{s}$, the speed coefficient **$\beta$ has units of $\text{units}^{-1}$** (e.g., $\text{px}^{-1}$ or $\text{m}^{-1}$)! Thus **$\beta$ depends directly on coordinate units**: converting meters to pixels (~$4000\text{ px/m}$) scales $\beta$ *down* by $4000\times$!

**Two-Step Tuning Procedure** ([Casiez et al., 2012](https://gery.casiez.net/1euro/)):
1. Set $\beta = 0$, $f_{c_d} = 1.0\text{ Hz}$, and $f_{c_{\min}} = 1.0\text{ Hz}$. Hold the finger steady or move very slowly; **decrease $f_{c_{\min}}$** ($> 0$) until resting jitter disappears while slow-drag lag stays acceptable.
2. Move quickly in varied directions; **increase $\beta$** by powers of 10 (start around `0.0001`–`0.001` for CSS pixels, `0.01`–`0.1` for normalized `[0,1]` coordinates) until fast-motion lag feels tight without introducing high-speed roughness.

**2D Vector Coupling Best Practice**: For 2D touch $(x, y)$, filtering $x$ and $y$ independently causes an axis-aligned cutoff bias (a fast horizontal drag has high $f_{c,x}$ but low $f_{c,y}$, lagging sudden vertical turns!). Compute **shared scalar speed** $s_i = \sqrt{\dot{\hat{x}}_i^2 + \dot{\hat{y}}_i^2}$ so both axes use the same isotropic $f_c = f_{c_{\min}} + \beta s_i$. Also guard against duplicate timestamps ($T_e \le 0 \implies$ skip/return $\hat{x}_{i-1}$).

### 8.4.7 Kalman Filter State-Space Models & Touch Prediction

For **forward prediction** (compensating scan-to-photon latency for stylus inking or drag trails) as well as optimal Gaussian denoising, engines use a discrete linear **Kalman Filter** ([Kalman, *J. Basic Eng.* 1960](https://asmedigitalcollection.asme.org/fluidsengineering/article/82/1/35/397706/A-New-Approach-to-Linear-Filtering-and-Prediction)). In Chromium, [`ui/base/prediction/`](https://chromium.googlesource.com/chromium/src/+/HEAD/ui/base/prediction/) houses `kalman_predictor.cc`, `kalman_filter.cc`, `least_squares_predictor.cc`, `linear_predictor.cc`, `linear_resampling.cc`, and `one_euro_filter.cc` (consumed by `scroll_predictor.cc` and Web `getPredictedEvents()`).

#### 1D Kinematic State-Space Models (run independently on $X$ and $Y$)

- **Constant-Velocity (CV, $d=2$)**: $\mathbf{x} = \begin{pmatrix} p \\ v \end{pmatrix}$,
  $$\mathbf{F}(\Delta t) = \begin{pmatrix} 1 & \Delta t \\ 0 & 1 \end{pmatrix}, \quad
  \mathbf{Q}_{\text{CV}}(\Delta t) = q_a \begin{pmatrix} \frac{\Delta t^4}{4} & \frac{\Delta t^3}{2} \\ \frac{\Delta t^3}{2} & \Delta t^2 \end{pmatrix} \;\;(\text{discrete white accel. } \sigma_a^2 = q_a)$$
- **Constant-Acceleration (CA, $d=3$)**: $\mathbf{x} = \begin{pmatrix} p \\ v \\ a \end{pmatrix}$,
  $$\mathbf{F}(\Delta t) = \begin{pmatrix} 1 & \Delta t & \frac{1}{2}\Delta t^2 \\ 0 & 1 & \Delta t \\ 0 & 0 & 1 \end{pmatrix}, \quad
  \mathbf{Q}_{\text{CA}}(\Delta t) = q_j \begin{pmatrix} \frac{\Delta t^5}{20} & \frac{\Delta t^4}{8} & \frac{\Delta t^3}{6} \\ \frac{\Delta t^4}{8} & \frac{\Delta t^3}{3} & \frac{\Delta t^2}{2} \\ \frac{\Delta t^3}{6} & \frac{\Delta t^2}{2} & \Delta t \end{pmatrix} \;\;(\text{continuous white jerk PSD } q_j)$$
- **Constant-Jerk (CJ, $d=4$)**: $\mathbf{x} = (p, v, a, j)^\top$ with upper-triangular Taylor coefficients $\Delta t^k / k!$ ($k=0..3$). Captures curved strokes better over short horizons, at the cost of stronger overshoot if prediction horizon $h$ is too large.

Observation model (measuring position only with noise variance $R = \sigma_x^2$): $\mathbf{H} = (1, 0, \dots, 0)$, $z_k = \mathbf{H}\mathbf{x}_k + \nu_k$.

#### Recursive Predict & Update Equations

**Predict** (advance by $\Delta t = t_k - t_{k-1}$):
$$
\hat{\mathbf{x}}_{k|k-1} = \mathbf{F}(\Delta t)\,\hat{\mathbf{x}}_{k-1|k-1}, \qquad
\mathbf{P}_{k|k-1} = \mathbf{F}(\Delta t)\,\mathbf{P}_{k-1|k-1}\,\mathbf{F}(\Delta t)^\top + \mathbf{Q}(\Delta t)
$$

**Update** (assimilate raw position $z_k$; innovation $y_k$ and scalar innovation variance $S_k$):
$$
y_k = z_k - \mathbf{H}\hat{\mathbf{x}}_{k|k-1}, \qquad
S_k = \mathbf{H}\mathbf{P}_{k|k-1}\mathbf{H}^\top + R, \qquad
\mathbf{K}_k = \frac{\mathbf{P}_{k|k-1}\mathbf{H}^\top}{S_k}
$$
$$
\hat{\mathbf{x}}_{k|k} = \hat{\mathbf{x}}_{k|k-1} + \mathbf{K}_k y_k, \qquad
\mathbf{P}_{k|k} = (\mathbf{I} - \mathbf{K}_k \mathbf{H})\,\mathbf{P}_{k|k-1}\,(\mathbf{I} - \mathbf{K}_k \mathbf{H})^\top + \mathbf{K}_k R \mathbf{K}_k^\top
$$
*(The **Joseph form** for $\mathbf{P}_{k|k}$ guarantees symmetry and positive semi-definiteness under `float32`/`float64` rounding.)*

**Forward Prediction by Horizon $h$** (typically clamped to $h \le 8\text{–}16\text{ ms}$):
$$\hat{p}(t_k + h) = p_k + v_k h + \tfrac{1}{2} a_k h^2 \quad (\text{and } +\tfrac{1}{6} j_k h^3 \text{ for CJ})$$

**Mandatory Production Guards** (e.g., Chromium `scroll_predictor`, [crbug 41385215](https://issues.chromium.org/41385215)):
- **Direction-reversal clamp**: If predicted scroll delta flips sign relative to the raw frame delta, clamp predicted delta to `0` (prevents visible backward rubber-snap!).
- **Stop predicting during momentum**: Never resample/predict synthetic fling frames (`kMomentumPhase`).
- **Horizon & gap limits**: Reset filter state if $\Delta t > 40\text{–}50\text{ ms}$; cap forward horizon $h$ (e.g., $\le 8\text{ ms}$ for scrolls, up to ~16–20 ms for fast ephemeral stylus ink trails that get replaced on the next real frame).

### 8.4.8 Release / Lift-Off Outlier Rejection Strategies

Combine these battle-tested guards in every velocity tracker:

1. **Ignore `ACTION_UP` / `pointerup` coordinates** for velocity ingestion (verified in AOSP [`VelocityTracker.cpp`](https://android.googlesource.com/platform/frameworks/native/+/master/libs/input/VelocityTracker.cpp)): `up` carries either a stale repeat of the last `move` or a peel-corrupted final coordinate.
2. **Pause detection (`ASSUME_POINTER_STOPPED_TIME = 40 ms`)**: On both `move` and `up`/`pointerup`, if $t_{\text{event}} - t_{\text{lastMove}} > 40\text{ ms}$, clear velocity history and report $v = 0$. (Some touch ICs suppress duplicate `move` events when the finger stops moving!)
3. **Skip resampled/synthetic samples**: Only feed genuine raw hardware reports (e.g., `!event.isResampled(i, h)` or `getCoalescedEvents()`).
4. **Deduplicate identical timestamps**: If $t_i = t_{i-1}$ (common when `pointerdown` immediately follows `move` with the same timestamp), overwrite the last ring-buffer slot instead of dividing by $\Delta t = 0$.
5. **Minimum delta gate**: Ignore or merge intervals with $\Delta t < 1\text{–}2\text{ ms}$ before differentiating.
6. **Trailing peel-off rejection**: Before computing final fling velocity on `up`, inspect the last 1–2 samples (final 10–20 ms). Either:
   - Discard samples whose age from `up` is $< 10\text{ ms}$ when enough earlier samples exist ($M \ge 5$), **or**
   - Reject the final sample if its instantaneous velocity sharply reverses sign relative to the preceding trend ($\mathbf{v}_{\text{last}} \cdot \mathbf{v}_{\text{prev}} < 0$ and $\|\mathbf{d}_{\text{last}}\| < 10\text{ px}$), **or**
   - Use trapezoidal weighting (`WLSQ2_CENTRAL`, downweighting age `0–10 ms`).
7. **Velocity clamping & minimum fling threshold**: Clamp $|\hat{v}| \le v_{\max}$ (Android `getScaledMaximumFlingVelocity` $\approx 8000\text{ dp/s}$) and suppress flings below $v_{\min}$ (`getScaledMinimumFlingVelocity` $\approx 50\text{ dp/s}$).

---

## 8.5 Inertial Decay, Rubber-Banding & Spring Physics

### 8.5.1 Exponential Deceleration (iOS / macOS `UIScrollView`)

In Apple's `UIScrollView` ([Apple docs](https://developer.apple.com/documentation/uikit/uiscrollview/decelerationrate-swift.struct); WWDC 2018 Session 803 *Designing Fluid Interfaces*; [Lobanov derivation](https://medium.com/@esskeetit/scrolling-mechanics-of-uiscrollview-142adee1142c)), velocity decays by a dimensionless factor $d \in (0, 1)$ **every millisecond**:
- `UIScrollView.DecelerationRate.normal`: **$d = 0.998$** per ms
- `UIScrollView.DecelerationRate.fast`: **$d = 0.990$** per ms

#### Continuous-Time Equations ($t$ in **seconds**, $v_0$ in **pt/s**)
Define decay constant $\lambda = -1000 \ln d > 0$ ($\text{s}^{-1}$). Notice $\dot{v} = -\lambda v$ (pure **viscous drag**):

$$
v(t) = v_0\, d^{1000 t} = v_0\, e^{-\lambda t}
$$
$$
x(t) = x_0 + \int_0^t v_0\, d^{1000 u}\, du = x_0 + v_0\,\frac{d^{1000 t} - 1}{1000 \ln d} = x_0 + \frac{v_0}{\lambda}\bigl(1 - e^{-\lambda t}\bigr)
$$
$$
x_\infty = \lim_{t \to \infty} x(t) = x_0 - \frac{v_0}{1000 \ln d} = x_0 + \frac{v_0}{\lambda}
$$

#### Exact Reconciliation with WWDC 2018 `project()` Formula
Apple's WWDC 2018 slide gave the discrete 1 ms geometric-series approximation:
$$
x_{\infty,\text{WWDC}} = x_0 + \frac{v_0}{1000}\sum_{k=1}^{\infty} d^k = x_0 + \frac{v_0}{1000}\cdot\frac{d}{1 - d}
$$
Setting $d = 1 - \varepsilon$ ($\varepsilon \ll 1$), expand both coefficients in Taylor series:
$$
-\frac{1}{\ln(1 - \varepsilon)} = \frac{1}{\varepsilon} - \frac{1}{2} - \frac{\varepsilon}{12} - O(\varepsilon^2), \qquad
\frac{d}{1 - d} = \frac{1}{\varepsilon} - 1
$$
They differ by almost **exactly $0.5$** (`499.50` vs `499.00` for $d = 0.998$, a **0.10%** difference; `99.50` vs `99.00` for $d = 0.990$, a **0.50%** difference)!

#### Stop Times & Snap-Point Velocity Inversion
Because exponential decay asymptotically reaches $v = 0$ at $t = \infty$, terminate when either speed or remaining distance falls below a threshold:

- **Velocity threshold** $|v(t_{\text{stop}})| = v_\epsilon$ (valid for $|v_0| > v_\epsilon$):
  $$t_{\text{stop}}^{(v)} = \frac{\ln(v_\epsilon / |v_0|)}{1000 \ln d} = \frac{1}{\lambda}\ln\!\left(\frac{|v_0|}{v_\epsilon}\right)$$
- **Remaining distance threshold** $|x_\infty - x(t_{\text{stop}})| = \epsilon$ (e.g., $\epsilon = 0.1\text{ pt}$ or $0.5\text{ pt}$, valid for $|v_0| > \lambda \epsilon$):
  $$t_{\text{stop}}^{(x)} = \frac{\ln\!\bigl(-1000\,\epsilon\,\ln d / |v_0|\bigr)}{1000 \ln d} = \frac{1}{\lambda}\ln\!\left(\frac{|v_0|}{\lambda\,\epsilon}\right)$$
- **Initial velocity required to coast to exact snap point** $\Delta x_{\text{target}} = x_{\text{target}} - x_0$:
  $$v_0 = -\Delta x_{\text{target}} \cdot 1000 \ln d = \lambda \, \Delta x_{\text{target}}$$
  *(Note the sign: $\ln d < 0$, so $-\ln d > 0$ — $v_0$ has the **same sign** as $\Delta x_{\text{target}}$!)*
- **Time to collide with boundary** $x_b$ (when $x_b$ lies strictly between $x_0$ and $x_\infty$):
  $$t_{\text{hit}} = \frac{\ln\!\bigl(1 + 1000 \ln d \cdot (x_b - x_0) / v_0\bigr)}{1000 \ln d}, \qquad v_{\text{hit}} = v_0\, d^{1000 t_{\text{hit}}} = v_0 - \lambda (x_b - x_0)$$

#### Reference Numbers ($v_0 = 1000\text{ pt/s}$)

| Preset | $d$ (per ms) | $\lambda = -1000\ln d$ ($\text{s}^{-1}$) | $-1/\ln d$ | $d/(1-d)$ (WWDC) | $x_\infty - x_0$ | $t_{\text{stop}}$ ($v_\epsilon = 1\text{ pt/s}$) | $t_{\text{stop}}$ ($\epsilon = 0.1\text{ pt}$) | $t_{\text{stop}}$ ($\epsilon = 0.5\text{ pt}$) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `.normal` | `0.998` | `2.0020` | `499.4998` | `499.0000` | `499.50 pt` | `3.4504 s` | `4.2538 s` | `3.4499 s` |
| `.fast` | `0.990` | `10.0503` | `99.4992` | `99.0000` | `99.50 pt` | `0.6873 s` | `0.6868 s` | `0.5267 s` |

### 8.5.2 Viscous + Coulomb Friction vs. Android `OverScroller` Spline

#### Combined Viscous + Coulomb (Dry) Friction Model
Pure viscous drag has an infinitely long slow tail; pure Coulomb dry friction ($\dot{v} = -a_c \operatorname{sgn}(v)$, $a_c = \mu g$) stops abruptly at $t_{\text{stop}} = |v_0|/a_c$, $x_{\text{stop}} = \frac{v_0 |v_0|}{2 a_c}$, which feels "heavy/chalky" at high speed. Combining both yields a **crisp, finite stop** *and* exponential high-speed decay:

$$
\frac{dv}{dt} = -\gamma v - a_c \operatorname{sgn}(v) \qquad (\gamma > 0,\; a_c > 0,\; t \le t_{\text{stop}})
$$

For $v_0 > 0$ (by symmetry negate for $v_0 < 0$):
$$
v(t) = \left(v_0 + \frac{a_c}{\gamma}\right) e^{-\gamma t} - \frac{a_c}{\gamma}
$$
$$
t_{\text{stop}} = \frac{1}{\gamma} \ln\!\left(1 + \frac{\gamma |v_0|}{a_c}\right) \qquad (\text{exact finite stop!})
$$
$$
x(t) = x_0 + \frac{1}{\gamma}\left(v_0 + \frac{a_c}{\gamma}\right)\bigl(1 - e^{-\gamma t}\bigr) - \frac{a_c}{\gamma} t, \qquad
\Delta x_{\text{stop}} = \frac{v_0}{\gamma} - \frac{a_c}{\gamma^2}\ln\!\left(1 + \frac{\gamma |v_0|}{a_c}\right)
$$
*(Verified against RK4: with $\gamma = 2\text{ s}^{-1}, a_c = 200\text{ px/s}^2, v_0 = 1000\text{ px/s}$, exact $t_{\text{stop}} = 1.1989\text{ s}$ and $\Delta x_{\text{stop}} = 380.11\text{ px}$ vs. pure viscous $500.00\text{ px}$.)*

#### Android `OverScroller` (`SplineOverScroller`) Deceleration Model
Verified from AOSP [`OverScroller.java`](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/widget/OverScroller.java) and [SoByte source walkthrough](https://www.sobyte.net/post/2022-02/android-over-scroller/):

- **Empirical constants**:
  - `DECELERATION_RATE` $\alpha = \dfrac{\ln(0.78)}{\ln(0.9)} \approx \mathbf{2.358202}$
  - `INFLEXION` $= \mathbf{0.35}$
  - `START_TENSION` $= 0.5$, `END_TENSION` $= 1.0$, $P_1 = 0.5 \times 0.35 = \mathbf{0.175}$, $P_2 = 1 - 1.0 \times (1 - 0.35) = \mathbf{0.35}$
  - Default `mFlingFriction` $\mu_f = 0.015$ (`ViewConfiguration.getScrollFriction()`)
  - `mPhysicalCoeff` $= g \cdot 39.37 \cdot \text{ppi} \cdot 0.84$ (`g = 9.80665 m/s²`, `39.37 in/m`, `0.84` tuning constant) — equals **`51,890 px/s²`** at 160 dpi, **`136,212 px/s²`** at 420 dpi, **`155,671 px/s²`** at 480 dpi.
- **Total distance & duration** from initial velocity $v$ ($\text{px/s}$):
  Let $K = \mu_f \cdot m_{\text{PhysicalCoeff}}$ and $\ell = \ln\!\left(\dfrac{0.35\,|v|}{K}\right)$. Then:
  $$
  D(v) = K \cdot \exp\!\left(\frac{\alpha}{\alpha - 1}\,\ell\right) = K \left(\frac{0.35\,|v|}{K}\right)^{1.7363} \propto |v|^{1.7363}
  $$
  $$
  T(v) = \exp\!\left(\frac{1}{\alpha - 1}\,\ell\right) = \left(\frac{0.35\,|v|}{K}\right)^{0.7363}\text{ s} \propto |v|^{0.7363}
  $$
  *(Notice the ratio $D(v)/T(v) = 0.35\,|v|$ — average fling velocity is always **strictly 35%** of initial velocity!)*
- **Three animation states**:
  1. `SPLINE`: Normal fling interpolated via a precomputed 101-entry lookup table `SPLINE_POSITION[0..100]` sampling a cubic Bézier curve parameterized by $(P_1, P_2)$ with piecewise linear interpolation.
  2. `BALLISTIC`: Boundary overshoot using uniform deceleration $a = \pm 2000\text{ px/s}^2$ (recomputed if overshoot would exceed `mOver`).
  3. `CUBIC`: Boundary return via smoothstep cubic $d(u) = \pm m_{\text{Over}}(3u^2 - 2u^3)$, $u = t / T$.

| Model | Distance Scaling vs. $\|v_0\|$ | Duration Scaling vs. $\|v_0\|$ | Stop Behavior | Perceived Feel |
|---|---|---|---|---|
| **iOS Exponential** | Linear ($\propto \|v_0\|$) | Logarithmic ($\propto \ln \|v_0\|$) | Asymptotic tail (threshold cut) | Very light, predictable muscle memory |
| **Android `OverScroller`** | Super-linear ($\propto \|v_0\|^{1.736}$) | Sub-linear ($\propto \|v_0\|^{0.736}$) | Exact finite Bézier spline | High-speed flings travel dramatically farther |
| **Pure Coulomb** | Quadratic ($\propto \|v_0\|^2$) | Linear ($\propto \|v_0\|$) | Crisp constant-$a$ stop | Heavy, abrupt deceleration at high speed |
| **Viscous + Coulomb** | Between linear & quadratic | Logarithmic (finite stop) | Crisp exact stop | Tunable compromise without long asymptotic tail |

### 8.5.3 Rubber-Band Overscroll Curves & Exact Inverses

When a user drags distance $x \ge 0$ past a scroll boundary inside a container of dimension $d > 0$ (width or height), a **rubber-band function** $y = f(x)$ progressively resists movement. For signed displacement $x \in \mathbb{R}$, extend oddly: $f_{\text{signed}}(x) = \operatorname{sgn}(x)\, f(|x|)$.

#### iOS `UIScrollView` Hyperbolic Rubber Band ($c = 0.55$)
Reverse-engineered from `UIScrollView` (widely documented; e.g., [Lobanov 2020](https://medium.com/@esskeetit/how-uiscrollview-works-e418adc47060)):

$$
f(x) = \left(1 - \frac{1}{\frac{x\,c}{d} + 1}\right) d \;=\; \frac{x\, c\, d}{d + x\, c} \qquad (x \ge 0,\; c > 0,\; d > 0)
$$

*Algebraic equivalence*: $1 - \frac{d}{xc + d} = \frac{xc}{d + xc}$, multiplied by $d$ gives $\frac{xcd}{d + xc}$.
- **Initial slope**: $f'(0) = c = 0.55$ (smooth immediate resistance: 1 px pull moves content 0.55 px right at the boundary).
- **Asymptote**: $\lim_{x \to \infty} f(x) = d$ (content can *never* be pulled completely off-screen!).
- **Exact Inverse** (solving $y(d + xc) = xcd \implies yd = xc(d - y)$):
  $$
  f^{-1}(y) = \frac{y\, d}{c\,(d - y)} \qquad \bigl(0 \le y < d\bigr)
  $$

#### Zero-Jump Mid-Bounce Re-Grab Algorithm
Suppose a scroll view is mid-spring-return at visible overscroll $y_{\text{grab}} \in (0, d)$ when the user places their finger back down to catch it. If you reset virtual drag to $y_{\text{grab}}$, applying $f(y_{\text{grab}})$ immediately **snaps the content backward**! Instead:
1. On `pointerdown`: cancel spring animation and initialize virtual (unclamped) offset using the **exact inverse**:
   $$x_{\text{virtual}} = \operatorname{sgn}(y_{\text{grab}})\, f^{-1}\!\bigl(\min(|y_{\text{grab}}|,\, d - \varepsilon)\bigr)$$
2. On `pointermove`: advance $x_{\text{virtual}} \leftarrow x_{\text{virtual}} + \Delta p$ and render $y = f_{\text{signed}}(x_{\text{virtual}})$ (switching cleanly to $1:1$ when $x_{\text{virtual}}$ re-enters valid bounds).

#### Rubber-Band Curve Comparison (Example at $x = 200$, $d = 800$, $c = 0.55$)

| Curve | Forward $f(x)$ ($x \ge 0$) | Exact Inverse $f^{-1}(y)$ | Initial Slope $f'(0)$ | Asymptote | $f(200)$ | Properties |
|---|---|---|---|---|---:|---|
| **iOS Hyperbolic** | $\dfrac{xcd}{d + xc}$ | $\dfrac{yd}{c(d - y)}$ | $c$ (`0.55`) | $d$ (`800`) | `96.70` | Gentle saturation, cheap algebra (zero transcendentals) |
| **Hyperbolic Tangent** | $d \tanh\!\left(\dfrac{cx}{d}\right)$ | $\dfrac{d}{c}\operatorname{atanh}\!\left(\dfrac{y}{d}\right)$ | $c$ (`0.55`) | $d$ (`800`) | `109.31` | Stays linear longer near boundary, then firms up faster |
| **Exponential Saturation** | $d\bigl(1 - e^{-cx/d}\bigr)$ | $-\dfrac{d}{c}\ln\!\left(1 - \dfrac{y}{d}\right)$ | $c$ (`0.55`) | $d$ (`800`) | `102.77` | Between hyperbolic and `tanh`; very natural pull-to-refresh |
| **Power Law** ($0 < p < 1$) | $a\, x^p$ (e.g., $x^{0.7}$) | $(y/a)^{1/p}$ | **$+\infty$** (singularity!) | $\infty$ (unbounded) | `40.81` ($a=1,p=0.7$) | *Warning*: $f'(0)=\infty$ creates jitter jump at $x=0$; shift to $(x+x_0)^p - x_0^p$ for finite slope $p x_0^{p-1}$ |

### 8.5.4 Damped Harmonic Oscillator (Spring) Analytical Solutions

Let $u(t) = x(t) - x_{\text{target}}$ be the displacement relative to the rest/target position, with initial conditions $u(0) = u_0 = x_0 - x_{\text{target}}$ and $\dot{u}(0) = v_0$. The mass-spring-damper ODE is:

$$
m \ddot{u} + c \dot{u} + k u = 0 \qquad (m > 0,\; k > 0,\; c \ge 0)
$$

Divide by $m$ and define **undamped natural angular frequency** $\omega_n$ and **damping ratio** $\zeta$:

$$
\omega_n = \sqrt{\frac{k}{m}} \;\;(\text{rad/s}), \qquad
\zeta = \frac{c}{2\sqrt{km}} = \frac{c}{2 m \omega_n} \;\;(\text{dimensionless})
\implies \ddot{u} + 2\zeta\omega_n \dot{u} + \omega_n^2 u = 0
$$

#### Closed-Form Analytical Solutions (All 3 Regimes — Verified vs. RK4)

Using analytical evaluation instead of naive Euler integration guarantees **exact frame-rate independence** and zero numerical blow-up even for stiff springs or dropped frames!

1. **Underdamped ($0 \le \zeta < 1$ — oscillates / bounces)**:
   Let damped angular frequency $\omega_d = \omega_n \sqrt{1 - \zeta^2}$, $A = u_0$, $B = \dfrac{v_0 + \zeta\omega_n u_0}{\omega_d}$:
   $$
   u(t) = e^{-\zeta\omega_n t}\bigl(A \cos(\omega_d t) + B \sin(\omega_d t)\bigr)
   $$
   $$
   v(t) = e^{-\zeta\omega_n t}\Bigl[\bigl(\omega_d B - \zeta\omega_n A\bigr)\cos(\omega_d t) - \bigl(\zeta\omega_n B + \omega_d A\bigr)\sin(\omega_d t)\Bigr]
   $$

2. **Critically Damped ($\zeta = 1$ — fastest return without overshoot for $v_0 = 0$)**:
   *(Also use this branch when $|\zeta - 1| < 10^{-6}$ to avoid $0/0$ cancellation!)* Let $A = u_0$, $B = v_0 + \omega_n u_0$:
   $$
   u(t) = e^{-\omega_n t}(A + B t), \qquad
   v(t) = e^{-\omega_n t}\bigl(B - \omega_n (A + B t)\bigr)
   $$
   *(Note: even a critically damped spring **can** overshoot once if launched toward the target with fast initial velocity $v_0 / u_0 < -\omega_n$ — physically realistic!)*

3. **Overdamped ($\zeta > 1$ — sluggish, monotonic exponential approach)**:
   Let $s = \omega_n \sqrt{\zeta^2 - 1}$, characteristic roots $r_1 = -\zeta\omega_n + s < 0$ and $r_2 = -\zeta\omega_n - s < 0$:
   $$
   C_1 = \frac{v_0 - r_2 u_0}{r_1 - r_2} = \frac{v_0 - r_2 u_0}{2s}, \qquad
   C_2 = \frac{r_1 u_0 - v_0}{r_1 - r_2} = \frac{r_1 u_0 - v_0}{2s}
   $$
   $$
   u(t) = C_1 e^{r_1 t} + C_2 e^{r_2 t}, \qquad
   v(t) = C_1 r_1 e^{r_1 t} + C_2 r_2 e^{r_2 t}
   $$

Finally, $x(t) = x_{\text{target}} + u(t)$. Stop when $|u(t)| < \epsilon_x$ **and** $|v(t)| < \epsilon_v$ simultaneously (checking position alone stops mid-oscillation right as the spring flies through zero!).

#### Perceptual Parameterizations (Apple WWDC 2018 & WWDC 2023 SwiftUI `Spring`)

Raw $(m, k, c)$ are redundant ($m$ cancels when scaling $k, c$ together) and unintuitive for designers. Two perceptual mappings dominate modern UI kits (setting $m = 1$ without loss of generality):

- **WWDC 2018 (`response` $r > 0$ in seconds, `dampingRatio` $\zeta \ge 0$)** ([Designing Fluid Interfaces / Gitter 2018](https://medium.com/@nathangitter/building-fluid-interfaces-ios-swift-9732bb934bf5)):
  `response` $r$ is the undamped oscillation period $T_n = 2\pi / \omega_n$:
  $$
  k = m\left(\frac{2\pi}{r}\right)^2, \qquad
  c = \frac{4\pi\,\zeta\, m}{r}
  $$
- **WWDC 2023 SwiftUI `Spring(duration:bounce:)`** (`duration` $D > 0$ perceptual duration, `bounce` $b \in (-1, 1]$; [Apple docs](https://developer.apple.com/documentation/swiftui/spring/init(duration:bounce:)), [formula derivation & WWDC23 slide errata note](https://www.kvin.me/posts/effortless-ui-spring-animations)):
  $$
  k = m\left(\frac{2\pi}{D}\right)^2, \qquad
  \zeta(b) = \begin{cases}
  1 - b, & b \in [0,\; 1] \quad (\text{underdamped / critical}) \\[4pt]
  \dfrac{1}{1 + b}, & b \in (-1,\; 0) \quad (\text{overdamped})
  \end{cases}, \qquad
  c = \frac{4\pi\,\zeta(b)\, m}{D}
  $$
  *Check $C^1$-continuity at $b = 0$*: $\zeta(0^+) = \zeta(0^-) = 1$ and $\zeta'(0^+) = \zeta'(0^-) = -1$! Presets in SwiftUI: `.smooth` ($b = 0$), [`.snappy`](https://developer.apple.com/documentation/swiftui/spring/snappy(duration:extrabounce:)) ($b = 0.15$ small bounce), `.bouncy` ($b = 0.30$ medium bounce).

#### Seamless Fling-to-Spring Velocity Handoff
1. **Mid-flight interruption / retargeting**: Sample $(x(t), v(t))$ analytically at the instant the target changes to $x_{\text{target,new}}$; re-initialize $u_0 = x(t) - x_{\text{target,new}}$ and $v_0 = v(t)$. Position and velocity are both **$C^1$-continuous** across interruptions!
2. **Scroll-to-overscroll bounce**: When inertial decay hits boundary $x_b$ at time $t_{\text{hit}}$ with remaining velocity $v_{\text{hit}} = v_0 - \lambda(x_b - x_0)$, immediately spawn a critically damped ($\zeta = 1$) spring with $x_{\text{target}} = x_b$, $u_0 = 0$, $v_0 = v_{\text{hit}}$.
3. **UIKit normalized velocity gotcha**: `UISpringTimingParameters(initialVelocity:)` expects **relative** velocity $\tilde{v}_0 = \dfrac{v_{\text{pt/s}}}{x_{\text{target}} - x_0}$ (in $\text{s}^{-1}$, guarding against $|x_{\text{target}} - x_0| < \varepsilon$!). Direct physics engines (SwiftUI `Spring`, Android `SpringAnimation`, React Spring, Motion) take absolute units/s.

---

## 8.6 Disambiguation, Conflict Resolution Theory & Stroke Recognizers

### 8.6.1 Formal Comparison of the Four Canonical Disambiguation Architectures

When multiple gestures share a touch surface (e.g., a tappable card inside a horizontal carousel inside a vertical scroll view with system edge-back), the framework must decide **which recognizer(s) own the pointer stream**. Four architectures dominate modern platforms:

```mermaid
stateDiagram-v2
    [*] --> Possible
    Possible --> Failed : mismatch / dep recognized
    Possible --> Recognized : discrete match (all deps failed)
    Possible --> Began : continuous match (all deps failed)
    Began --> Changed : move update
    Changed --> Changed : move update
    Changed --> Ended : pointer up
    Began --> Ended : pointer up
    Began --> Cancelled : preempted / system interrupt
    Changed --> Cancelled : preempted / system interrupt
    Recognized --> [*] : reset()
    Ended --> [*] : reset()
    Cancelled --> [*] : reset()
    Failed --> [*] : reset()
```
*(Canonical `UIGestureRecognizer` / Hammer.js continuous & discrete recognizer FSM.)*

| Dimension | 1. FSM + Dependency Graph | 2. Competitive Gesture Arena | 3. Hierarchical Event Interception | 4. Declarative Compositor Offload |
|---|---|---|---|---|
| **Exemplars** | iOS UIKit [`UIGestureRecognizer`](https://developer.apple.com/documentation/uikit/about-the-gesture-recognizer-state-machine), [Hammer.js](https://hammerjs.github.io/require-failure/) | Flutter [`GestureArenaManager`](https://api.flutter.dev/flutter/gestures/GestureArenaManager-class.html) | Android [`ViewGroup.onInterceptTouchEvent`](https://developer.android.com/develop/ui/views/touch-and-input/gestures/viewgroup) | Web CSS [`touch-action`](https://www.w3.org/TR/pointerevents/), [`overscroll-behavior`](https://drafts.csswg.org/css-overscroll-1/README) |
| **Core Mechanism** | Every recognizer runs an independent FSM (`Possible → Began/Changed/Ended \| Failed \| Cancelled`) constrained by explicit `require(toFail:)` and `recognizeWith` edges | On `PointerDown`, hit-tested recognizers join a per-pointer **arena**. Arena closes; members call `acceptGesture` or `rejectGesture`. **First to accept** or **last remaining** wins. `sweep()` forces resolution on `PointerUp` unless held (`hold()`/`release()`) | Top-down `dispatchTouchEvent`: parent spies via `onInterceptTouchEvent`; if parent returns `true`, child receives `ACTION_CANCEL` and parent owns remaining stream. Child blocks parent via `requestDisallowInterceptTouchEvent(true)` | Browser intersects `touch-action` values from hit target up to nearest scroll ancestor **at `pointerdown`**, on the compositor thread — zero JS round-trip! Browser fires `pointercancel` if it claims gesture |
| **Arbitration Topology** | Arbitrary DAG (failure deps) + undirected graph (simultaneity) | Flat per-pointer set (plus `GestureArenaTeam` + `captain` for cooperative groups) | Strictly coupled to View tree hierarchy | Ancestor chain intersection (computed at style/paint commit) |
| **Simultaneous Gestures** | First-class (`recognizeWith` / delegate `shouldRecognizeSimultaneouslyWith`) | Harder (requires custom team/bypassing arena; single winner per arena by default) | Awkward (only 1 View receives stream unless parent manually forwards) | Native compositor handles scroll + pinch-zoom together (`manipulation`); custom JS gets `pointercancel` once browser wins |
| **Latency & Main-Thread Cost** | `requireFailure` adds deliberate wait (e.g., double-tap timeout); runs on UI thread | `hold()` defers `sweep()` (e.g., `DoubleTapGestureRecognizer`); runs on UI thread | Zero delay unless manually delayed; runs on UI thread | **Lowest possible scroll latency** (100% off-main-thread on compositor) |
| **Failure / Hazard Modes** | **Deadlock cycles** if $A$ requires $B$ to fail and $B$ requires $A$ to fail! Requires DAG validation / cycle detection | Accidental `hold()` leak freezes pointer forever; inner vs outer same-axis nesting relies on hit-test ordering | Parent-child coupling leaks (`NestedScrollingChild`/`Parent` needed as separate protocol); hard to compose independent recognizers | Static per-gesture (changing `touch-action` mid-gesture is ignored per spec); limited expressiveness (cannot express custom arc/angle rules) |

**DAG Cycle Detection for `requireFailure`**: Formalize failure dependencies as directed edges $u \to v$ ("$u$ requires $v$ to fail before emitting"). When adding an edge $u \to v$:
- Reject if $u = v$ or if $v$ can already reach $u$ (DFS/BFS in $O(|V| + |E|)$).
- At runtime, maintain a `PENDING_RECOGNITION` latch on $u$: if $u$ satisfies its own predicate while any $v$ with $u \to v$ is still `POSSIBLE`, buffer $u$'s emission. As soon as *all* such $v$ enter `FAILED`, flush $u$ to `RECOGNIZED`/`BEGAN`. If *any* $v$ enters `BEGAN`/`RECOGNIZED`, immediately transition $u \to \text{FAILED}$.

### 8.6.2 Classic Disambiguation Conflicts & Resolution Matrix

| Conflict Pair | Root Ambiguity | Primary Resolution Strategy | Alternative / Advanced UX Pattern | Key Pitfall |
|---|---|---|---|---|
| **Single-Tap vs. Double-Tap** | At the first `up`, a second tap might arrive within $T_{\text{dbl}}$ (~250–300 ms) | `singleTap.requireFailure(doubleTap)` (wait until $T_{\text{dbl}}$ expires or 2nd `down` moves outside `doubleTapSlop`) | **Optimistic + Undo**: fire single-tap immediately (0 ms lag!) if its action is cheap/reversible (e.g., text cursor placement, photo-like toggle), and upgrade/override on 2nd tap | Paying a 300 ms delay on *every* single tap feels sluggish (why mobile browsers removed 300 ms delay under `width=device-width` / `touch-action: manipulation`) |
| **Tap vs. Long-Press vs. Drag/Scroll** | All three begin with a stationary single `pointerdown` | **Spatial vs. Temporal race**: crossing slop $r$ before $T_{\text{hold}}$ (~400–500 ms) fails Tap & Long-Press and activates Drag; holding inside $r$ until $T_{\text{hold}}$ activates Long-Press; lifting inside $r$ before $T_{\text{hold}}$ fires Tap | **Hold-then-drag** (e.g., iOS home-screen icon reorder, text magnifier): Long-Press transitions seamlessly into Drag without lifting finger | Using tiny tap slop causes jittery holds to fail Long-Press; give Long-Press a slightly larger hold tolerance than initial micro-jitter |
| **Horizontal Pan (Carousel) vs. Vertical Scroll (Page)** | Early thumb arc has both $\Delta x$ and $\Delta y$ components | Set `touch-action: pan-y` on the horizontal carousel + asymmetric slope lock (`|dx| * 0.5 > |dy|`, 26.57° cone) on pointer move beyond slop | At carousel edges (first slide swiping right / last slide swiping left), yield horizontal gesture to parent pager or browser history swipe | Setting `touch-action: none` on a carousel kills native vertical page scrolling over the entire banner |
| **1-Finger Pan vs. 2-Finger Pinch** | Humans rarely land two fingers on the exact same 4–8 ms scan frame (**staggered arrival** is typically 15–80 ms!) | **Seamless Promotion** (preferred for maps/photos): start 1-finger pan immediately with 0 ms delay; when 2nd finger lands, **rebase centroid** (§8.2.1) and promote to simultaneous pan + pinch + rotate! | **Arrival grace period** (30–80 ms delay before locking 1-finger pan) — only when 1-finger action is destructive/irreversible (e.g., drawing ink stroke on a zoomable canvas; pair with stroke-undo on 2nd-finger arrival!) | Failing to cancel an in-progress ink stroke when a 2nd finger arrives leaves tiny accidental "pinch dots" on the canvas |
| **Pinch vs. Rotate** | Two moving fingers almost always alter *both* span and angle simultaneously | **Independent entry thresholds + simultaneous tracking** (`pinch.recognizeWith(rotate)`): e.g., unlock scale once $|\Delta S| > S_{\text{slop}}$ (~16 dp) and rotation once $|\Delta\theta| > \theta_{\text{slop}}$ (~5°–12°) | **Dominant-axis lock** (for strict photo editors that want accidental twist suppressed while zooming): measure normalized progress $|\ln(S/S_0)|/\tau_s$ vs $|\Delta\theta|/\tau_\theta$ and lock the minor channel until breakout | Locking rotation at 0° without a dead-zone makes every casual pinch subtly tilt the photo by 2°–4° |
| **App Drag vs. System Edge-Back Swipe** | Horizontal drag starting near left/right screen edge matches OS back navigation | OS reserves an edge strip (~16–32 dp from bezel) with priority via `UIScreenEdgePanGestureRecognizer` (`require(toFail:)`) or Android `systemGestureExclusionRects` | Delay custom edge-adjacent drag slightly or require inward-only handle grips away from screen bezel | Over-excluding OS edge gestures breaks universal accessibility/navigation (Android caps exclusion rects to 200 dp vertical per edge) |
| **Nested Scrollable Containers (Scroll Chaining)** | Dragging an inner scroller that has already hit its top/bottom limit | **Scroll chaining**: propagate unconsumed delta up the scroll chain to ancestor scrollers; suppress via CSS `overscroll-behavior: contain \| none` or Android `NestedScrollingChild`/`Parent` | **Latch-per-gesture**: once an inner scroller actively moves, do not chain mid-drag until lift-and-re-drag (prevents accidentally scrolling the background modal page when overscrolling a drawer) | Letting momentum flings chain unexpectedly out of a modal dialog into the background document |

### 8.6.3 Template-Based Stroke / Shape Gesture Recognizers (`$-Family`)

When gestures are arbitrary **drawn symbols** (letters, checkmarks, stars, pigtails, custom shortcuts) rather than parametric direct manipulations, the **`$-family`** provides library-free, 1-shot/few-shot template matchers (~100 lines of code each) requiring zero neural training or matrix inversion (contrast with Rubine's 1991 LDA classifier).

| Recognizer | Citation | Input Type | Default Resample $N$ | Invariances | Core Matching Algorithm | Time Complexity (per template) | Space Complexity ($T$ templates, $S$ strokes) | Reported Accuracy / Speed Highlights |
|---|---|---|---:|---|---|---|---|---|
| **`$1`** | [Wobbrock, Wilson & Li, UIST 2007](https://faculty.washington.edu/wobbrock/pubs/uist-07.01.pdf) (pp. 159–168) | Unistroke | **64** (32–64) | Position, uniform/non-uniform square scale, **full rotation** (sensitive to direction) | 4 steps: (1) Resample equidistant $N$ pts; (2) Rotate indicative angle to $0$; (3) Scale to reference square ($250\times 250$) & translate centroid to $(0,0)$; (4) **Golden Section Search (GSS)** over $[-45^\circ, +45^\circ]$ to $\Delta\theta = 2^\circ$ minimizing mean Euclidean path distance | $O(k N)$ ($k \approx 10$ GSS evals) | $O(T N)$ | **>97%** w/ 1 template; **99%** w/ 3+ templates |
| **Protractor** | [Li, CHI 2010](https://static.googleusercontent.com/media/research.google.com/en//pubs/archive/36269.pdf) (pp. 2169–2172; [pseudocode](https://depts.washington.edu/acelab/proj/dollar/protractor.pdf)) | Unistroke | 16–64 | Position, isotropic scale, rotation (optional orientation-sensitive snapping to $45^\circ$ quadrants) | Replaces iterative GSS with **closed-form optimal cosine distance** on $L_2$-normalized $2N$-vectors $\mathbf{u}, \mathbf{v}$: $a = \sum(u_{ix}v_{ix}+u_{iy}v_{iy})$, $b = \sum(u_{ix}v_{iy}-u_{iy}v_{ix})$, $\theta^* = \operatorname{atan2}(-b, a)$, $d = \arccos(a\cos\theta^* - b\sin\theta^*) = \arccos\sqrt{a^2+b^2}$ | **$O(N)$** (no iteration!) | $O(T N)$ | Same/higher accuracy than `$1`; **5–10× faster** |
| **`$N` / `$N-Protractor`** | [Anthony & Wobbrock, GI 2010](https://depts.washington.edu/acelab/proj/dollar/ndollar.html) (pp. 245–252); GI 2012 (pp. 117–120) | Multistroke | 64–96 | Position, scale (with **1D line check** preserving aspect ratio), rotation, stroke **order & direction** | Connects all $S$ strokes into every possible **heap permutation and direction flip** ($S! \cdot 2^S$ unistrokes!), then runs `$1` GSS (or Protractor) + start-direction angle pruning | $O(S! \cdot 2^S \cdot k N)$ (`$N-Protractor`: removes $k$) | **$O(T \cdot S! \cdot 2^S \cdot N)$** (combinatorial explosion!) | ~97.7% accuracy; impractical for $S \ge 5$ strokes ($5! \cdot 2^5 = 3840$ per template!) |
| **`$P`** | [Vatavu, Anthony & Wobbrock, ICMI 2012](https://faculty.washington.edu/wobbrock/pubs/icmi-12.pdf) (pp. 273–280; [project page](https://depts.washington.edu/acelab/proj/dollar/pdollar.html)) | Uni- & Multistroke | **32** (32–64) | Position, uniform (aspect-preserving) scale, **full articulation invariance** (stroke count, order, direction); *not* rotation-invariant | Treats gesture as an unordered **point cloud**; solves approximate bipartite assignment (instead of $O(N^3)$ Hungarian) via bidirectional **greedy cloud matching** from $N^\varepsilon$ starting indices ($\varepsilon = 0.5 \implies \sqrt{N}$ starts), weighting earlier matches linearly $w_k = 1 - k/N$ | **$O(N^{2+\varepsilon}) = O(N^{2.5})$** | **$O(T N)$** (polynomial, no permutations!) | **>99%** user-dep & user-indep accuracy (~5.5 ms at $N=32$ on desktop, slower on embedded CPUs) |
| **`$Q`** | [Vatavu, Anthony & Wobbrock, MobileHCI 2018](https://faculty.washington.edu/wobbrock/pubs/mobilehci-18.pdf) | Uni- & Multistroke | **32** (or 64) | Same as `$P` (articulation-invariant point cloud) | Drops `sqrt` (uses **squared** Euclidean distance!), adds **early abandonment** once running sum $\ge d_{\text{best}}$, quantizes points to integer grid & precomputes a spatial **nearest-point Lookup Table (LUT)** to evaluate a fast **$O(N)$ lower bound** (`LB1`, `LB2`) pruning hopeless matches before greedy alignment | $O(N)$ typical pruned; $O(N^{2.5})$ worst case | $O(T(N + M_{\text{LUT}}^2))$ | **Up to 142× faster** than `$P` (46.4× avg; <3% of computations; 82 ms vs 5.8 s on 1000 templates on Cortex-A53) with **equal/slightly higher accuracy** |

*(Extension note: **`$P+`** adds turning-angle attributes to point-cloud matching to improve recognition for users with low vision/tremor; see [UW ACE Lab `$P+`](https://depts.washington.edu/acelab/proj/dollar/pdollarplus.html). For continuous unsegmented streams, see dynamic-programming spotters like Machete, Taranta et al. 2021.)*

#### Exact `$1` Resampling & Golden Section Search Details
1. **Equidistant Arc-Length Resampling** into $N$ points: compute total path length $L = \sum_{i=1}^{m-1} \|\mathbf{p}_i - \mathbf{p}_{i-1}\|_2$, step $I = L / (N - 1)$, walk segments linearly interpolating a new point whenever accumulated distance $D + d \ge I$ (if floating-point rounding leaves $N - 1$ points, append the final point $\mathbf{p}_{m-1}$).
2. **Score Normalization**: Given best mean Euclidean distance $d^*$ in a reference square of side $S_{\text{box}}$ (e.g., $250$), `$1` maps to confidence $\in [0, 1]$ via $\text{score} = 1 - \dfrac{d^*}{\frac{1}{2}\sqrt{2\, S_{\text{box}}^2}} = 1 - \dfrac{\sqrt{2}\, d^*}{S_{\text{box}}}$.
3. **1D Gesture Bug in `$1`**: Non-uniform scaling of a nearly horizontal/vertical straight line ($\text{height} \approx 0$) blows up noise along the thin axis to $S_{\text{box}}$! Always use aspect-preserving scaling (as in `$N` / `$P` / `$Q`: divide both axes by $\max(w, h)$) when 1D strokes are in the vocabulary.

---

## 8.7 Unverified Implementation Gaps & Verification Notes

The following engine-internal details could **not** be directly inspected at the source-line level via web browsing in this session and are intentionally left unfabricated:

1. **Chromium `ui/base/prediction/kalman_predictor.cc` & `kalman_filter.cc` exact constants**: Directory listing confirmed the file layout (`kalman_filter.cc`, `kalman_predictor.cc`, `least_squares_predictor.cc`, `linear_predictor.cc`, `linear_resampling.cc`, `one_euro_filter.cc` at [`chromium/src/ui/base/prediction/`](https://chromium.googlesource.com/chromium/src/+/HEAD/ui/base/prediction/)), but individual `.cc` blobs were not directly readable through `google:browse`. Thus the exact hardcoded `sigma_process`, `sigma_measurement`, and default state dimension (`kStateSize`, 3 vs. 4) in current Chromium HEAD should be checked directly in a Chromium checkout before quoting verbatim.
2. **Chromium Touch Scroll Railing internal breakout constants**: While Chromium's `cc/input` compositor architecture, `MouseWheelRailsFilterMac`, and the new CSS `scroll-axis-lock` property (Chromium 153) were verified, exact internal touch rail lock/breakout ratio and pixel thresholds in `input_handler.cc` / `scroll_manager.cc` were not directly readable.
3. **iOS `UIScrollView` private source code**: Both the `c = 0.55` rubber-band constant and `DecelerationRate` millisecond values (`0.998` / `0.990`) are closed-source in UIKit and verified via Apple docs, WWDC 2018 public talk, and independent community instrumentation rather than Apple source inspection.
4. **Proprietary touch IC firmware DSP parameters**: Commercial touch controllers (Synaptics, Goodix, Broadcom, FocalTech, STMicroelectronics, Apple custom silicon) do not publish proprietary noise thresholds, exact centroid-linearization LUTs, or wake-from-idle boost schedules; values in Section 8.1 represent documented industry ranges from peer-reviewed reviews and application notes.

---

## 8.8 References & Primary Sources

### Academic Papers
1. **Casiez, G., Roussel, N., & Vogel, D. (2012)**. *1€ Filter: A Simple Speed-based Low-pass Filter for Noisy Input in Interactive Systems*. Proc. ACM CHI '12, pp. 2527–2530. Official page: https://gery.casiez.net/1euro/ | PDF: https://gery.casiez.net/publications/CHI2012-casiez.pdf | Code: https://github.com/casiez/OneEuroFilter
2. **Kalman, R. E. (1960)**. *A New Approach to Linear Filtering and Prediction Problems*. ASME J. Basic Eng., 82(1), pp. 35–45. https://asmedigitalcollection.asme.org/fluidsengineering/article/82/1/35/397706/A-New-Approach-to-Linear-Filtering-and-Prediction
3. **Savitzky, A., & Golay, M. J. E. (1964)**. *Smoothing and Differentiation of Data by Simplified Least Squares Procedures*. Analytical Chemistry, 36(8), pp. 1627–1639. https://pubs.acs.org/ancham/article/36/8/1627/1020927/Smoothing-and-Differentiation-of-Data-by
4. **Kabsch, W. (1976)**. *A solution for the best rotation to relate two sets of vectors*. Acta Crystallographica Section A, 32(5), pp. 922–923. https://journals.iucr.org/paper?a12999
5. **Umeyama, S. (1991)**. *Least-Squares Estimation of Transformation Parameters Between Two Point Patterns*. IEEE Trans. Pattern Anal. Mach. Intell., 13(4), pp. 376–380. DOI: `10.1109/34.88573`. PDF: https://web.stanford.edu/class/cs273/refs/umeyama.pdf
6. **Wobbrock, J. O., Wilson, A. D., & Li, Y. (2007)**. *Gestures without Libraries, Toolkits or Training: A \$1 Recognizer for User Interface Prototypes*. Proc. ACM UIST '07, pp. 159–168. PDF: https://faculty.washington.edu/wobbrock/pubs/uist-07.01.pdf
7. **Li, Y. (2010)**. *Protractor: A Fast and Accurate Gesture Recognizer*. Proc. ACM CHI '10, pp. 2169–2172. PDF: https://static.googleusercontent.com/media/research.google.com/en//pubs/archive/36269.pdf | Pseudocode: https://depts.washington.edu/acelab/proj/dollar/protractor.pdf
8. **Anthony, L., & Wobbrock, J. O. (2010 / 2012)**. *A Lightweight Multistroke Recognizer for User Interface Prototypes* (GI '10, pp. 245–252) & *\$N-Protractor* (GI '12, pp. 117–120). Project page: https://depts.washington.edu/acelab/proj/dollar/ndollar.html
9. **Vatavu, R.-D., Anthony, L., & Wobbrock, J. O. (2012)**. *Gestures as Point Clouds: A \$P Recognizer for User Interface Prototypes*. Proc. ACM ICMI '12, pp. 273–280. PDF: https://faculty.washington.edu/wobbrock/pubs/icmi-12.pdf | Page: https://depts.washington.edu/acelab/proj/dollar/pdollar.html
10. **Vatavu, R.-D., Anthony, L., & Wobbrock, J. O. (2018)**. *\$Q: A Super-Quick, Articulation-Invariant Stroke-Gesture Recognizer for Low-Resource Devices*. Proc. ACM MobileHCI '18. PDF: https://faculty.washington.edu/wobbrock/pubs/mobilehci-18.pdf
11. **Vogel, D., & Baudisch, P. (2007)**. *Shift: A Technique for Operating Pen-Based Interfaces Using Touch*. Proc. ACM CHI '07. PDF: https://www.patrickbaudisch.com/publications/2007-Vogel-CHI07-Shift.pdf
12. **Holz, C., & Baudisch, P. (2010)**. *The Generalized Perceived Input Point Model and How to Double Touch Accuracy by Extracting Fingerprints*. Proc. ACM CHI '10, pp. 581–590. PDF: https://www.christianholz.net/2010-chi10-holz-baudisch-the_generalized_perceived_input_point_model_and_how_to_double_touch_accuracy_by_extracting_fingerprints.pdf
13. **Holz, C., & Baudisch, P. (2011)**. *Understanding Touch*. Proc. ACM CHI '11. PDF: https://static.siplab.org/papers/chi2011-understanding_touch.pdf
14. **Ng, A., Lepinski, J., Wigdor, D., Sanders, S., & Dietz, P. H. (2012)**. *Designing for Low-Latency Direct-Touch Input*. Proc. ACM UIST '12, pp. 453–464. https://www.researchgate.net/publication/262270739_Designing_for_Low_Latency_Direct-Touch_Input
15. **Walker, G. (2012)**. *A review of technologies for sensing contact location on the surface of a display*. Journal of the SID, 20(8), pp. 413–440. https://scispace.com/pdf/a-review-of-technologies-for-sensing-contact-location-on-the-4jpm2v8svc.pdf
16. **Nam, H., et al. (2021)**. *Review of Capacitive Touchscreen Technologies: Overview, Research Trends, and Machine Learning Approaches*. Sensors / PMC8309784. https://pmc.ncbi.nlm.nih.gov/articles/PMC8309784/
17. **Kyoung, S., & Hattori, R. (2014)**. *Electromagnetic field analysis of capacitive touch panels*. J. Information Display. https://www.tandfonline.com/doi/full/10.1080/15980316.2014.947389
18. **DropleX (2026)**. *Liquid sensing on tablet touchscreens*. arXiv:2511.02694. https://arxiv.org/html/2511.02694v4

### Platform Source Code, Documentation & Standards
- **Android AOSP `VelocityTracker.cpp`**: https://android.googlesource.com/platform/frameworks/native/+/master/libs/input/VelocityTracker.cpp
- **Android AOSP `VelocityTracker.h`**: https://android.googlesource.com/platform/frameworks/native/+/android-7.1.1_r58/include/input/VelocityTracker.h
- **Android AOSP `InputTransport.cpp` (resampling)**: https://android.googlesource.com/platform/frameworks/native/+/fad6ef537b/libs/input/InputTransport.cpp
- **Android AOSP `ScaleGestureDetector.java`**: https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/ScaleGestureDetector.java
- **Android AOSP `OverScroller.java`**: https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/widget/OverScroller.java
- **AndroidX `ViewPager.java`**: https://android.googlesource.com/platform/frameworks/support/+/5b614a46f6ffb3e9ca5ab6321c12412550a4e13a/viewpager/src/main/java/androidx/viewpager/widget/ViewPager.java
- **Android `ViewGroup` Touch Management**: https://developer.android.com/develop/ui/views/touch-and-input/gestures/viewgroup
- **Chromium `ui/base/prediction/`**: https://chromium.googlesource.com/chromium/src/+/HEAD/ui/base/prediction/
- **Chromium `cc/input/` documentation**: https://chromium.googlesource.com/chromium/src/+/HEAD/cc/input/
- **Chromium scroll prediction issue (41385215)**: https://issues.chromium.org/41385215
- **Chrome Platform Status — `scroll-axis-lock`**: https://chromestatus.com/feature/5908461532610560
- **Firefox Gecko `AsyncPanZoomController.cpp`**: https://searchfox.org/firefox-main/source/gfx/layers/apz/src/AsyncPanZoomController.cpp
- **Firefox Gecko `StaticPrefList.yaml`**: https://searchfox.org/firefox-main/source/modules/libpref/init/StaticPrefList.yaml
- **Mozilla Bug 1713403 (Axis Lock / Dominant Axis)**: https://bugzilla.mozilla.org/show_bug.cgi?id=1713403
- **Apple `UIGestureRecognizer` State Machine**: https://developer.apple.com/documentation/uikit/about-the-gesture-recognizer-state-machine
- **Apple `UIScrollView.DecelerationRate`**: https://developer.apple.com/documentation/uikit/uiscrollview/decelerationrate-swift.struct
- **Apple SwiftUI `Spring.init(duration:bounce:)`**: https://developer.apple.com/documentation/swiftui/spring/init(duration:bounce:)
- **Flutter `GestureArenaManager`**: https://api.flutter.dev/flutter/gestures/GestureArenaManager-class.html
- **Hammer.js `requireFailure` docs**: https://hammerjs.github.io/require-failure/
- **W3C Pointer Events (`touch-action`)**: https://www.w3.org/TR/pointerevents/
- **MDN `touch-action`**: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action
- **CSS Overscroll Behavior Level 1**: https://drafts.csswg.org/css-overscroll-1/README
- **Microchip Surface Sensor Design (~5 mm pitch)**: https://onlinedocs.microchip.com/oxy/GUID-A8A0085D-58D1-4E41-A07D-B93BFDE11AFE-en-US-4/GUID-69FF5E85-92B6-41AD-B363-1058F826A57D.html
- **Hybrid Mutual/Self-Cap & Water Rejection Patents**: https://patents.google.com/patent/US9886141B2/en | https://patents.google.com/patent/US8982097B1/en
- **Universal Stylus Initiative (USI) Overview**: https://en.wikipedia.org/wiki/Universal_Stylus_Initiative
- **Apple Pencil Technical Overview**: https://highlightsapp.net/wiki/apple-pencil-stylus/
- **Secondary Walkthroughs & Notes**:
  - Ilya Lobanov — *Deceleration mechanics of UIScrollView*: https://medium.com/@esskeetit/scrolling-mechanics-of-uiscrollview-142adee1142c
  - Ilya Lobanov — *How UIScrollView works*: https://medium.com/@esskeetit/how-uiscrollview-works-e418adc47060
  - Nathan Gitter — *Building Fluid Interfaces (WWDC 2018)*: https://medium.com/@nathangitter/building-fluid-interfaces-ios-swift-9732bb934bf5
  - Kvin — *Effortless UI Spring Animations (WWDC 2023 bounce/duration errata)*: https://www.kvin.me/posts/effortless-ui-spring-animations
  - SoByte — *Android `OverScroller` source walkthrough*: https://www.sobyte.net/post/2022-02/android-over-scroller/
  - Bram.us — *CSS `scroll-axis-lock: none`*: https://www.bram.us/2026/08/09/unlock-diagonal-scrolling-with-css-scroll-axis-lock-none/

---

**Navigation:** [← Ch. 01: Capacitive Hardware, Stylus Protocols, Latency & Haptics](01_capacitive_hardware_stylus_haptics.md) | [Master Index](../README.md) | [Ch. 03: Gesture Taxonomy, HCI Ergonomics & WCAG 2.2 Accessibility →](03_gesture_taxonomy_hci_ergonomics_wcag.md)
