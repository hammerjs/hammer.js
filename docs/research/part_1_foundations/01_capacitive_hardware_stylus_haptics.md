<!-- Part 1 · Foundations | Chapter 01 | Internal Section Prefix: §18 -->
> **Part 1 · Foundations · Chapter 01** *(Internal section prefix: `§18`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# 18. Touch Hardware, Capacitive Sensing Physics, Active Stylus Protocols, Latency Budgets, and Haptics

Software gesture recognizers consume discrete event streams (`PointerEvent`, `TouchEvent`, Android `MotionEvent`, UIKit `UITouch`, Linux `evdev`), yet every quirk in those streams—merged pinch fingers, stationary long-presses that suddenly cancel, frantic jitter while charging, edge-swipe dead zones, backward flick velocity ticks at lift-off, inconsistent `pressure` readings, uneven scroll pacing, and hollow tactile clicks—originates below the operating system in the **electrostatic, mechanical, firmware DSP, display-pipeline, and actuator layers**.

This section documents the complete physical stack from electric fringe fields in transparent electrodes up to the kernel/HID boundary, end-to-end touch-to-photon timing budgets, active stylus protocols, and closed-loop haptic actuators.

---

## 18.1 Projected Capacitive (PCAP) Sensing Physics & Display Stackups

Modern consumer touchscreens almost universally employ **Projected Capacitive (PCAP)** sensing, first surveyed systematically by Barrett & Omote (2010) and Walker (2012), and expanded in Nam et al. (2021). Unlike surface-capacitive panels (which apply synchronized AC voltages to four corners of a single uniform conductive sheet and infer a single touch from corner current ratios), PCAP patterns conductive layers into rows and columns of electrodes that *project* an electrostatic field upward through a protective dielectric cover lens (glass or polymer). When a conductive human finger approaches or contacts the glass, its aqueous electrolyte tissue couples capacitively to earth/chassis ground and perturbs the projected field.

### 18.1.1 Self-Capacitance vs. Mutual-Capacitance

PCAP controllers measure capacitance in two fundamentally distinct topologies: **self-capacitance** and **mutual-capacitance** (Barrett & Omote, 2010; Nam et al., 2021; Microchip QTAN0080).

| Property | Self-Capacitance (Row/Column) | Mutual-Capacitance (Matrix) | Hybrid Dual-Mode (Self + Mutual) |
| :--- | :--- | :--- | :--- |
| **Measured quantity** | Capacitance of each electrode to ground ($C_{\text{self}}$) | Coupling capacitance across each Tx–Rx intersection ($C_m$) | Both sequentially or selectively |
| **Effect of grounded finger** | **Increases** capacitance: $C'_{\text{self}} = C_p + C_f$ ($\Delta C > 0$) | **Decreases** capacitance: $C'_m = C_m - \Delta C_m$ ($\Delta C < 0$) | $+\Delta C$ in self-cap; $-\Delta C_m$ in mutual-cap |
| **Scan measurements per frame** | $N_X + N_Y$ (linear scaling) | $N_X \times N_Y$ (quadratic scaling) | $N_X + N_Y$ wake/ROI + targeted $N_X \times N_Y$ |
| **True multi-touch ($\ge 2$ contacts)** | **No** (ghost touches at $(x_1, y_2)$ and $(x_2, y_1)$) | **Yes** (each node $(i,j)$ uniquely addressed; unlimited contacts) | **Yes** |
| **Hover / proximity range** | Higher (stronger electric field reach; good for gloves & wake) | Shorter (tightly localized fringe field across gap) | High hover + precise multi-touch |
| **Water droplet signature** | Small/rejectable with driven shield (ungrounded drop) | **Increases** $C_m$ (opposite polarity to finger) | Cross-validates self vs. mutual to reject water |
| **Baseline / parasitic sensitivity** | High parasitic offset $C_p$ reduces ADC dynamic range | Lower per-node baseline (~0.5–5 pF typical); differential-friendly | Optimized per operating state |

#### Charge-Transfer Circuit Model (Mutual Capacitance)

In a conventional mutual-capacitance panel with $N_{\text{EX}}$ excitation (Tx) electrodes and $N_{\text{SE}}$ sensing (Rx) electrodes (Nam et al., 2021), each row–column crossing forms a mutual capacitor $C_m$ whose fringe field arcs above the cover lens. The controller drives an excitation pulse of amplitude $V_{\text{EX}}$ sequentially onto Tx lines while holding Rx lines at a virtual reference $V_{\text{ref}}$ via charge amplifiers with feedback capacitor $C_f$. The output voltage step is proportional to $C_m$:

$$\Delta V_{\text{out}} = -\frac{C_m}{C_f} \, V_{\text{EX}}$$

When a grounded human finger enters the fringe field, a fraction of the electric flux terminates on the finger instead of reaching the Rx electrode, shunting charge to ground. Because less charge transfers into $C_f$, the effective $C_m$ **decreases** ($C'_m = C_m - \Delta C_m$, typically a 5–20% drop representing tens to hundreds of femtofarads), shifting $V_{\text{out}}$ relative to the untouched baseline.

#### Why Row/Column Self-Capacitance Produces Ghost Touches

A row/column self-capacitance sensor measures only two 1D projections: the column profile $S_X[i]$ ($i = 1 \dots N_X$) and the row profile $S_Y[j]$ ($j = 1 \dots N_Y$). For a single finger at $(x_1, y_1)$, the unique peak pair resolves the location unambiguously. For **two simultaneous fingers** at $(x_1, y_1)$ and $(x_2, y_2)$ (with $x_1 \neq x_2, y_1 \neq y_2$), the controller observes peaks at $\{x_1, x_2\}$ and $\{y_1, y_2\}$, forming the Cartesian product:

```text
         x1        x2
         │  (peak) │  (peak)
y1 ──────●─────────○──────  (peak)    ● = Real touch:  (x1, y1), (x2, y2)
         │         │                  ○ = Ghost touch: (x1, y2), (x2, y1)
y2 ──────○─────────●──────  (peak)
         │         │
```

In general, $n$ touches with distinct $x$ and $y$ coordinates yield $n^2$ candidate intersections: $n$ real touches and $n^2 - n$ **ghost touches**. Because the 1D projections contain identical signatures for $\{(x_1,y_1),(x_2,y_2)\}$ and $\{(x_1,y_2),(x_2,y_1)\}$, no static snapshot can disambiguate them (temporal ordering can only resolve sequential landings temporarily until coordinates align).

> **Exception — Pixelated ("Matrix") Self-Capacitance:** Some in-cell smartphone panels replace intersecting rows and columns with an array of discrete, individually wired self-capacitance pads (Nam et al., 2021). Because each pad connects via its own trace directly to the controller IC, it achieves true multi-touch without ghosting while retaining high self-cap SNR, at the expense of dense routing inside the display backplane.

---

### 18.1.2 Electrode Materials, Patterns & Pitch Limits

Three transparent conductive materials dominate PCAP fabrication:

1. **Indium Tin Oxide (ITO):** The traditional benchmark deposited via magnetron sputtering (200–400 °C) and patterned via photolithography. Film thickness trades optical transmittance against sheet resistance: ~20 nm yields ~300 $\Omega/\text{sq}$, while ~50 nm yields ~100 $\Omega/\text{sq}$ at ~85–92% optical transmittance (Triton Store, 2025; Microchip QTAN0080 supports up to 300 $\Omega/\text{sq}$). ITO is ceramic and brittle, prone to micro-cracking on bendable substrates, and its high $RC$ time constant scales poorly to large screens (>15–65 in), where sensor cost can be 10–20× higher than a 10-inch panel.
2. **Silver Nanowire (AgNW):** A percolating random network of nanoscale silver wires coated onto flexible film. Achieves >90% light transmittance with low sheet resistance (~10–30 $\Omega/\text{sq}$ in high-grade films; ~20–50 $\Omega/\text{sq}$ typical), superior bending durability for curved and foldable displays, and avoids periodic optical diffraction/moiré artifacts.
3. **Metal Mesh (Copper / Silver):** Ultrafine opaque micro-wire grids (line widths in the low micrometer range) printed or etched onto glass/film. Because transparency is decoupled from bulk conductivity (determined primarily by open-area ratio from wire width $w$ and spacing $p$), metal mesh achieves very low sheet resistance (<1–10 $\Omega/\text{sq}$), enabling large-format PCAP touchscreens and thin flexible OLED on-cell touch sensors (e.g., Y-OCTA-style metal mesh). Its main design challenge is avoiding optical **moiré interference** against regular RGB display subpixel lattices, solved via randomized or angled mesh geometries.

#### Common Electrode Geometries (Microchip QTAN0080)

* **Diamond Pattern:** The industry standard. Rows and columns form tiled arrays of filled diamonds (connected via microscopic insulated crossover bridges on a single plane, or across two closely spaced layers). Diamond geometry minimizes direct Tx–Rx overlap (reducing wasted baseline $C_m$) while maximizing exposed perimeter fringe field toward the finger. Works for both mutual-cap and self-cap modes.
* **Flooded-X (Bars/Stripes):** Rx (Y) lines sit closest to the cover glass while wide Tx (X) electrodes flood the layer beneath. Cannot operate in pure self-cap mode, but the wide Tx plane acts as a **built-in capacitive shield** against noisy underlying LCD/OLED pixels.
* **Castellated Mesh:** Interdigitated two-layer geometry tailored for metal-mesh substrates where upper sparse traces do not shield lower traces from fringe fields.

#### Electrode Pitch and the ~8–15 mm Dual-Finger Merge Limit

Smartphone and tablet mutual-capacitance panels typically use a **Tx/Rx electrode pitch of ~4–5 mm** (Barrett & Omote, 2010; Microchip QTAN0080). This value reflects a sharp engineering tradeoff:

* **Coarser pitch (>6–8 mm):** Fewer controller channels, lower power, faster frame scans, *but* worse spatial linearity and wider blind zones between nodes—small fingertips or passive styluses can fall between electrodes.
* **Finer pitch (<3 mm):** Better resolution and tighter pinch separation, *but* quadratic growth in $N_X \times N_Y$ nodes (more ADC time, higher power, lower per-node capacitance $\Delta C_m$).

Because an average adult fingertip forms a contact patch roughly **8 mm in diameter** (Microchip QTAN0080), a 4–5 mm pitch ensures a single touch reliably spans at least 2–3 electrodes per axis (enabling sub-millimeter centroid interpolation). However, to resolve **two adjacent fingers as separate blobs**, firmware requires at least one measurable *valley (saddle) node* between their two spatial peaks (analogous to the Rayleigh/Nyquist resolution criterion):

* When two ~8 mm fingertips sit side by side on a 4.5 mm pitch grid, their projected electrostatic footprints blur across the cover glass thickness ($t_{\text{glass}} \approx 0.5\text{–}1.1\text{ mm}$).
* Once center-to-center distance drops below roughly **$2\times$ to $3\times$ the electrode pitch (~8–15 mm depending on glass thickness, finger size, and SNR)**, the valley disappears and the two Gaussian peaks coalesce into one elongated ridge—causing the two touch IDs to **merge into a single reported contact** (or snap violently during pinch-in gestures!). Microchip QTAN0080 notes explicitly that while post-processing improves single-touch linearity, *pinch separation remains fundamentally bounded by physical sensor pitch*.

---

### 18.1.3 Display Stackups: Out-Cell, On-Cell, and In-Cell (TDDI)

How the PCAP electrode layer is mechanically laminated to the display dictates stack thickness, optical parallax, transmittance, repairability, and electrical noise coupling.

```text
OUT-CELL: G+G              OUT-CELL: GFF              OUT-CELL: OGS
┌───────────────────┐      ┌───────────────────┐      ┌───────────────────┐
│   Cover Glass     │      │   Cover Glass     │      │ Cover Glass + ITO │ ← Tx/Rx directly
├───────────────────┤      ├───────────────────┤      │   (bridged)       │   on cover lens
│   OCA             │      │   OCA             │      ├───────────────────┤
├───────────────────┤      ├───────────────────┤      │   OCA / Air Gap   │
│ Glass + Tx/Rx ITO │      │ PET Film (Rx ITO) │      ├───────────────────┤
├───────────────────┤      ├───────────────────┤      │   Polarizer       │
│   OCA / Air Gap   │      │   OCA             │      │   Display Cell    │
├───────────────────┤      ├───────────────────┤      └───────────────────┘
│   Polarizer       │      │ PET Film (Tx ITO) │
│   Display Cell    │      ├───────────────────┤      ON-CELL                 IN-CELL (TDDI)
└───────────────────┘      │   OCA / Air Gap   │      ┌───────────────────┐   ┌───────────────────┐
                           ├───────────────────┤      │   Cover Glass     │   │   Cover Glass     │
                           │   Polarizer       │      │   OCA + Polarizer │   │   OCA + Polarizer │
                           │   Display Cell    │      ├───────────────────┤   ├───────────────────┤
                           └───────────────────┘      │ Touch Electrodes  │   │ CF Glass / Encap  │
                                                      ├───────────────────┤   │ LC / Pixel Array  │
                                                      │ CF Glass / OLED   │   │  + Shared Vcom /  │
                                                      │ Encapsulation     │   │  Touch Electrodes │
                                                      │ Pixel Array       │   │ TFT Backplane     │
                                                      └───────────────────┘   └───────────────────┘
```

| Stackup | Category | Sensor Substrate | Approx. Relative Thickness | Optical Clarity / Parallax | Repair Cost | Display EMI Exposure | Typical Usage |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **G+G** (Glass–Glass) | Out-Cell | Dedicated sensor glass bonded under cover glass | Thickest (~2.2 mm total ref. stack) | Good (if OCA-bonded); poor if air-gapped (~4% Fresnel loss/interface) | Moderate (modular touch/display) | Low (physically furthest from pixels) | Industrial HMIs, automotive, kiosks, rugged devices |
| **GFF** (Glass–Film–Film) | Out-Cell | Two thin PET films (one Rx, one Tx) + OCA | Medium (~2.06 mm ref. stack) | Slightly lower transmittance / higher haze due to PET & OCA layers | Moderate | Low–Moderate | Budget smartphones, tablets, laptops |
| **OGS** (One Glass Solution) | Out-Cell | Patterned ITO deposited directly on inner face of cover glass | Thin (~1.6 mm ref. stack) | Excellent (eliminates sensor glass/film) | High (cracked glass breaks touch; requires edge re-strengthening) | Moderate | Slim laptops, legacy mid-range phones |
| **On-Cell** | Integrated | Outer surface of LCD color-filter glass or OLED thin-film encapsulation (TFE) | Very thin | Excellent; minimal parallax | High (display + touch replaced together) | High (micrometers from OLED cathode) | Modern flexible/rigid AMOLED smartphones (e.g., Samsung Super AMOLED) |
| **In-Cell / TDDI** | Integrated | Embedded *inside* the LCD/OLED pixel matrix; shares electrodes (e.g., LCD `Vcom`) | Thinnest (30–40% thinner than out-cell) | Best; near-zero optical parallax | Highest (single monolithic module) | **Highest** (electrodes directly shared with pixel drivers) | Mainstream LCD smartphones (first popularized by Apple iPhone 5 in 2012), tablets, Chromebooks |

#### TDDI Time-Multiplexing & Blanking Intervals

In **TDDI (Touch and Display Driver Integration)** LCD panels, a single IC drives both TFT pixel refreshes and capacitive touch sensing because the same segmented `Vcom` electrodes perform double duty. Driving display gates/sources generates massive voltage swings that would obliterate femtofarad touch signals if sampled simultaneously. Early in-cell controllers confined touch scanning strictly to the **Vertical Blanking Interval (V-blank)** at the bottom of each frame; however, compressing a full-panel scan into one brief V-blank limits scan rate and causes uneven inter-sample timing. Modern TDDI systems use **Time-Division Multiple Sensing (TDMS)**—pausing display row scanning partway down the active frame to insert multiple short horizontal/long-H blanking slots (Long Horizontal Blanking, LHBM) so touch scans distribute evenly throughout each 60 Hz or 120 Hz frame (Nam et al., 2021).

---

### 18.1.4 Comparison of Touch Sensing Technologies

For completeness outside PCAP, Table 18.2 synthesizes Walker (2012), Nam et al. (2021), and Han (2005):

| Technology | Physical Principle | Multi-Touch | Native Pressure / Force | Bare Glove / Non-Conductive Object | Water / Contaminant Immunity | Passive Stylus (Fine Tip) | Transmittance | Durability | Typical Form Factor |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Mutual-Cap PCAP** | Fringe electric field attenuation ($\Delta C_m < 0$) at Tx×Rx nodes | **Yes** (10+ pts) | No (pseudo-area; needs extra layer) | Only thin gloves or boosted glove mode | Moderate–Good (with hybrid DSP) | Poor (needs ≥6–8 mm tip) | 85–92% | High (solid glass) | Phones, tablets, laptops, automotive |
| **Self-Cap PCAP (Row/Col)** | Electrode-to-ground capacitance increase ($\Delta C > 0$) | **No** (ghosting) | No | Better than mutual (stronger field) | Good with driven shield | Poor | 85–92% | High (solid glass) | Buttons, sliders, legacy single-touch |
| **4-Wire Resistive** | Mechanical deflection shorts two ITO layers; alternating X/Y voltage divider | No (reports midpoint) | Needs force; Z-resistance estimates force | **Yes** (any object) | **Excellent** (sealed PET) | **Yes** (any sharp tip) | 75–85% | Low (~1–5M touches; flexing ITO cracks) | Legacy PDAs, low-cost POS, toys |
| **5-Wire Resistive** | Both X/Y voltage gradients on rigid bottom glass; top sheet is voltage probe only | No | Same as 4-wire | **Yes** (any object) | **Excellent** | **Yes** | 75–85% | Medium (~35M touches) | Medical, industrial, payment terminals |
| **Digital / Matrix Resistive** | Patterned resistive strips forming independent 10–20 mm squares | **Yes** (coarse) | Yes (per cell) | **Yes** | **Excellent** | **Yes** | 75–85% | Low–Medium | Specialized rugged multi-touch |
| **Surface Acoustic Wave (SAW)** | Ultrasonic Rayleigh waves along glass deflected by 45° bezel reflectors; soft contact absorbs wave | No (ghosting like self-cap) | **Yes** (attenuation correlates with force) | Soft gloves only (hard tips poor) | Poor (water/oil absorbs waves) | Soft/absorptive only | **≥92%** (pure glass, no ITO) | Very high (glass) | Indoor kiosks, ATMs, gaming cabinets |
| **Bending Wave (APR / DST)** | Piezo transducers sense flexural acoustic waves generated by tap impact | No | Tap energy only; **no stationary hold** | **Yes** | **Excellent** | **Yes** (on tap/drag) | ≥92% | Very high (mounting-sensitive) | Large retail signage, kiosks |
| **Infrared (IR) Grid** | Bezel-mounted IR LEDs & phototransistors detect broken light beams | Limited (ghosts at ≥2 unless angled multi-beam) | No | **Yes** (any opaque object) | Good (heavy drops/insects trigger beams) | **Yes** (above beam pitch) | **~100%** (zero overlay) | Very high (recessed bezel collects dust) | Interactive whiteboards (55–98"+) |
| **Optical FTIR / PSD** | Finger breaks Total Internal Reflection (TIR) inside glass waveguide; camera/edge sensors read scattered IR (Han, 2005) | **Yes** (unlimited) | **Yes** (optical coupling / compliant overlay) | With compliant elastomeric overlay | Good (with compliant overlay) | With compliant overlay | ≥88% | Very high | Multi-user tabletops, wall displays |

---

## 18.2 Touch Controller IC DSP & Firmware Algorithms

A modern touch controller IC (e.g., Synaptics ClearPad, Microchip maXTouch, Goodix GT series, Infineon/Cypress TrueTouch/CapSense, Apple custom touch SoC) is a dedicated mixed-signal computer running a real-time **2D image-processing pipeline** at 60–1000 Hz before a single interrupt ever reaches the host CPU.

```mermaid
flowchart TD
    A["1. Analog Front-End & ADC — Excitation pulses, charge amp, MUX, CDMS/TDMS"] --> B["2. Baseline Subtraction & Drift Adaptation — Delta matrix, deadband IIR, Low Baseline Reset"]
    B --> C["3. Noise Rejection & Demodulation — Blanking sync, freq hopping, diff sensing, median/IIR"]
    C --> D["4. Blob Segmentation & Hysteresis — Connected components, T_on / T_off, debounce"]
    D --> E["5. Peak Splitting / Watershed — Separate close dual-finger saddles"]
    E --> F["6. Sub-Pitch Centroid Interpolation — 2D CoM, 3-pt parabolic or Gaussian log-fit"]
    F --> G["7. Edge Nonlinearity Compensation — Bezel truncation correction, avoid hard clamp"]
    G --> H["8. Cross-Frame Tracking ID Assignment — Nearest-neighbor / Hungarian + velocity pred"]
    H --> I["9. Classification & Rejection — Water, Glove mode, Palm to MT_TOOL_PALM / Confidence=0"]
    I --> J["10. Host Report via I2C / SPI / USB HID — evdev Type B slot report + SYN_REPORT"]
```

### 18.2.1 Raw Heatmap, Baseline Subtraction & Drift Failure Modes

Every scan yields an $N_X \times N_Y$ matrix of unsigned ADC raw counts $R_{i,j}(t)$. Because baseline mutual capacitance varies from node to node (manufacturing tolerances, trace length, housing proximity) and drifts slowly with **temperature, ambient humidity, mechanical chassis flex, and skin oil residue**, firmware maintains a per-node background **baseline** $B_{i,j}(t)$ and computes the normalized touch signal (polarity-flipped so a finger produces a positive $\Delta$):

$$\Delta_{i,j}(t) = B_{i,j}(t) - R_{i,j}(t) \quad \text{(mutual-cap)} \qquad\qquad \Delta_{i,j}(t) = R_{i,j}(t) - B_{i,j}(t) \quad \text{(self-cap)}$$

Per Infineon/Cypress `AN85951` (CapSense Design Guide), the baseline tracks slow environmental drift using a **deadband-gated update rule**:

* **Inside the noise band** ($-T_{\text{neg}} \le \Delta_{i,j}(t) \le +T_{\text{noise}}$): $B_{i,j}$ slowly updates toward $R_{i,j}$ (e.g., via a low-rate IIR bucket filter).
* **Above the noise threshold** ($\Delta_{i,j}(t) > T_{\text{noise}}$): Baseline updates **freeze** so that an approaching or resting finger is not eroded out of the signal. (`T_noise` must stay well below `T_finger`—typically ~40% of `T_finger`—otherwise a light touch is mistaken for drift and silently absorbed into the baseline.)
* **Below the negative noise threshold** ($\Delta_{i,j}(t) < -T_{\text{neg}}$): Baseline also freezes initially to ignore transient negative spikes (like EMI or a water droplet). If raw counts remain persistently below $B_{i,j} - T_{\text{neg}}$ for `LowBaselineReset` consecutive scans (e.g., 30 scans in `AN234185`), firmware forces a **snap reset** $B_{i,j} \leftarrow R_{i,j}$.

#### Two Classic Re-Baselining Failure Modes in Software

1. **Stationary Finger Disappearance ("Stuck-Touch Timeout"):** To prevent a permanently taped/moistened spot or conductive debris from locking a sensor forever, most touch ICs enforce a *maximum on-duration / anti-touch timeout* (commonly 5–30 seconds of zero centroid motion). Holding a finger *perfectly motionless* (e.g., holding a push-to-talk button, holding a game virtual trigger, or a resting thumb during long-press) can cause the IC to **re-baseline the finger as background**, firing an unexpected `pointerup` or `pointercancel` even though the finger never lifted!
2. **Wake-on-Palm "Negative Delta" Dead Zone:** If a user wakes the phone while a palm, cheek, or thumb is already pressed against the glass, initial calibration captures $B_{i,j}$ *including* the hand. When the user lifts the hand, $\Delta_{i,j}$ swings sharply **negative**. Until `LowBaselineReset` triggers (hundreds of milliseconds to several seconds), the region suffers **inverted/dead sensitivity**—subsequent genuine finger taps may fail to cross $+T_{\text{finger}}$ from the depressed starting point!

---

### 18.2.2 Noise Rejection, Charger Common-Mode EMI & Frequency Hopping

Because a fingertip perturbs $C_m$ by only tens to hundreds of femtofarads, noise immunity is the central battleground in touch IC engineering (Nam et al., 2021).

* **Display Noise (`Vcom` & OLED PWM):** LCD polarity inversion and OLED emission PWM couple capacitively through minimal Z-separation into Rx electrodes. Mitigations include blanking-interval synchronization (TDMS), Flooded-X shielding, and **differential sensing** across adjacent electrodes (subtracting neighboring channels cancels identical common-mode display noise).
* **Charger Common-Mode EMI (The "Crazy Screen While Charging" Bug):** Low-cost, poorly isolated switching AC-DC adapters regulate the *differential* voltage between `5V` and `0V` USB rails accurately, yet swing **both rails up and down together** relative to earth ground at their switching frequency (typically 50–300 kHz and harmonics). Well-designed chargers limit common-mode swing to ~13 V peak or below, whereas cheap/unshielded chargers exhibit **40 V peak or higher** (*Understanding Noise Immunity in Touchscreens*; MDPI *Sensors* 2016).
  * *Why it only glitches when untouched phone lies on a desk:* If a phone lies ungrounded on a wooden table, the entire device floats smoothly with the charger voltage—zero differential current flows across the touch panel. The instant a **grounded user touches the glass**, the finger closes a capacitive return path to earth ground, **injecting massive common-mode switching current precisely at the touched Rx node**! Holding the phone's metal chassis in the other hand couples chassis ground to the user's body and dramatically reduces the glitch.
* **Adaptive Frequency Hopping & Spread Spectrum:** Touch controllers sample noise spectra during quiet listen slots across candidate carrier frequencies (typically 100–500 kHz). When narrowband periodic interference (charger harmonics, fluorescent ballasts, NFC/radio) degrades SNR at the active TX frequency, firmware **hops** excitation to a clean frequency bin (or applies Pseudo-Random Sequence / spread-spectrum clocking per AN85951).
* **Hardware SNR Multipliers:**
  * *Multi-pulse accumulation:* Summing $N$ excitation pulses multiplies coherent signal amplitude by $N$ (power $\propto N^2$) while uncorrelated noise power scales by $N$, yielding $\sqrt{N}$ amplitude SNR gain—at the cost of $N\times$ scan time.
  * *CDMS (Code-Division Multiple Sensing):* Excites multiple Tx rows *simultaneously* with orthogonal binary codes (e.g., Walsh-Hadamard sequences) and demodulates via inner product, achieving both high SNR (55–72 dB in Nam et al., 2021 Table 2) and high scan rates (240+ Hz) without dividing integration time.
  * *Delta-Sigma ($\Delta\Sigma$) Noise Shaping:* Pushes quantization and low-frequency noise out of the touch baseband for removal via digital low-pass filtering.
* **Security Note — Active EMI Injection (*GhostTouch*):** Researchers demonstrated contactless injection of targeted fake taps and swipes onto commercial smartphones placed face-down on a table by radiating tuned electromagnetic signals synchronized to the panel's Tx scan window (*IEEE Transactions on Dependable and Secure Computing*, 2024).

#### Temporal Filtering vs. Added Latency

Before outputting coordinates, firmware runs temporal smoothing on raw counts or computed $(x,y)$ positions:

| Filter Type | Purpose | Typical Group Delay Penalty | Side Effects |
| :--- | :--- | :--- | :--- |
| **3-tap Median Filter** | Eliminates single-frame impulsive EMI spikes (ESD, charger burst) | ~1 scan period (e.g., 4.2 ms @ 240 Hz, 8.3 ms @ 120 Hz) | Slightly flattens sharp direction reversals |
| **Fixed IIR / EMA** ($x'_t = \alpha x_t + (1-\alpha)x'_{t-1}$) | Smooths Gaussian white jitter | $\frac{1-\alpha}{\alpha} \cdot T_s$ (e.g., $\alpha=0.5 \Rightarrow 1 T_s$; $\alpha=0.25 \Rightarrow 3 T_s$) | Heavy lag ("rubber-banding") during fast flicks |
| **Adaptive / Velocity-Dependent IIR** | High smoothing when stationary (small $\alpha$, deadzone jitter filter), near-bypass when moving fast ($\alpha \to 1$) | ~0.5–1 $T_s$ fast; high when micro-moving | Slight "sticky" breakaway hysteresis on very slow precision drags |

---

### 18.2.3 Blob Detection, Hysteresis & Dual-Finger Peak Splitting

1. **Connected-Component Labeling:** After thresholding $\Delta_{i,j}$ into active nodes, firmware runs 4- or 8-connected component clustering to isolate contiguous touch islands ("blobs").
2. **Schmitt-Trigger Hysteresis & Debounce:** A single threshold would cause rapid `down`/`up`/`down` chatter when a light finger fluctuates around the boundary. Firmware applies asymmetric thresholds (AN85951):
   * **Contact Enter:** $\Delta_{\text{peak}} > T_{\text{finger}} + H$ sustained for `ON debounce` consecutive scans (e.g., 1–3 frames; each debounce frame adds $T_s$ to *tap-down* latency!).
   * **Contact Exit:** $\Delta_{\text{peak}} < T_{\text{finger}} - H$.
3. **Watershed / Peak Splitting for Close Dual Fingers:** When two fingers approach within ~8–15 mm, their skirts overlap above $T_{\text{finger}}$, merging into *one* connected component. Firmware detects multiple local maxima within a single blob and partitions pixels between peaks using **marker-controlled watershed segmentation** (flooding or rain-falling on the inverted capacitance relief, Kornilov & Safonov, *J. Imaging* 2018) or constrained local windows around each peak. Once the saddle drop between peaks falls below the noise floor, the watershed collapses: one pointer abruptly fires `up`/`cancel` while the surviving pointer's centroid snaps toward the pair's geometric midpoint!

---

### 18.2.4 Sub-Pitch 2D Interpolation (Sub-Millimeter Precision from 4–5 mm Pitch)

Even with coarse 4–5 mm physical electrodes, PCAP controllers routinely achieve **$\pm 0.5\text{ mm}$ absolute accuracy** and report oversampled **15- or 16-bit logical coordinates** (up to `32,767 × 32,767`, Triton Store 2025) by exploiting the fact that a fingertip's smooth capacitance profile spans multiple electrodes simultaneously.

Let $w_{i,j} = \max(0, \Delta_{i,j} - T_{\text{base}})$ denote the baseline-subtracted signal at node $(i,j)$, typically restricted to a $3 \times 3$ or $5 \times 5$ window around the local peak $(i_0, j_0)$ (or 1D row/column sums $w_{-1}, w_0, w_{+1}$ around the peak index $0$):

1. **2D Weighted Centroid (Center of Mass / CoM):**
   $$\hat{x} = \frac{\sum_{i,j \in \Omega} w_{i,j} \, x_i}{\sum_{i,j \in \Omega} w_{i,j}}, \qquad \hat{y} = \frac{\sum_{i,j \in \Omega} w_{i,j} \, y_j}{\sum_{i,j \in \Omega} w_{i,j}}$$
   *Characteristics:* Extremely fast (multiply-accumulate + one divide), low noise variance, *but* finite window truncation introduces systematic periodic **S-curve ("wiggle") nonlinearity** at the electrode pitch period—pulling coordinates slightly toward integer electrode centers when a narrow peak straddles a boundary (especially noticeable during slow diagonal stylus strokes).

2. **3-Point Parabolic (Quadratic) Estimator:** Fits a parabola through $( -1, w_{-1} ), ( 0, w_0 ), ( +1, w_{+1} )$:
   $$\delta_{\text{parab}} = \frac{1}{2} \cdot \frac{w_{-1} - w_{+1}}{w_{-1} - 2 w_0 + w_{+1}} \in [-0.5, +0.5] \text{ pitches}$$
   *Characteristics:* Closed-form, fast, reduces bias near peak center vs. narrow 3-point CoM, still exhibits residual S-curve error for non-quadratic fingertip profiles.

3. **3-Point Gaussian (Log-Parabolic) Estimator:** Because a blurred circular finger footprint closely approximates a 2D Gaussian $w(x) \approx A \exp\bigl(-(x-\mu)^2 / (2\sigma^2)\bigr)$, taking the natural logarithm yields an *exact* parabola:
   $$\delta_{\text{gauss}} = \frac{1}{2} \cdot \frac{\ln w_{-1} - \ln w_{+1}}{\ln w_{-1} - 2 \ln w_0 + \ln w_{+1}} \quad (w_{-1}, w_0, w_{+1} > 0)$$
   *Characteristics:* Nearly unbiased sub-pitch interpolation for Gaussian-like touches (implemented on embedded DSPs via small lookup tables for $\ln$), though slightly more sensitive to noise when $w_{\pm 1}$ is tiny near the noise floor.

---

### 18.2.5 Edge Nonlinearity & Bezel Truncation

Around the screen perimeter lies an **Edge Region** roughly **half a finger diameter wide** (~4 mm for an 8 mm circular finger patch; Microchip QTAN0080). Inside the Center Region, the entire fingertip sits over active electrodes. Near the bezel, up to 50% of the contact patch hangs off the sensor array (and **75% hangs off at a 90° corner!**):

```text
  Off-screen │ Active Sensor Array
   (no Rx)   │  col 0   col 1   col 2
             │
     .---.   │
    /     \──┼──> Missing tail: naive CoM shifts INWARD
    │  x  │██│██  toward col 0 / col 1 instead of true 'x'!
     '---'   │
```

Without compensation, missing outer nodes pull the weighted centroid **inward toward the center of the display**, compressing edge coordinates so users can never reach pixel `0` or pixel `width - 1`, and distorting diagonal edge drags into hooked curves parallel to the bezel.

Firmware mitigates this by extending half-pitch guard electrodes slightly under the decorative bezel border, applying outer-row gain calibration, or synthesizing a mirrored/extrapolated virtual node beyond index `0`. At the OS driver interface, Android AOSP explicitly mandates: ***"A touch device should never clamp touch coordinates to the bounds of the active area."*** (`source.android.com/docs/core/interaction/input/touch-devices`). Reporting true negative/out-of-bounds coordinates (or terminating the contact cleanly) prevents artificial hard-stop walls during edge-swipe and off-screen drag gestures.

---

### 18.2.6 Cross-Frame Tracking ID Assignment & ID Swaps

Mutual-capacitance heatmaps are stateless 2D images—each frame yields an unordered set of $M$ blobs, which firmware must associate with the $K$ active tracks from frame $t - 1$ to assign persistent `ABS_MT_TRACKING_ID` integers:

* **Greedy Nearest-Neighbor:** Fast, matches closest `(prev, curr)` pairs sequentially; fails easily when one finger moves further than half the inter-finger spacing.
* **Hungarian (Kuhn–Munkres) Algorithm:** Solves exact global minimum-cost bipartite matching minimizing $\sum d(p_k, c_{\pi(k)})^2$ in $O(n^3)$ time (trivial for $n \le 10$ contacts).
* **Velocity-Predicted Matching:** Replaces $p_k(t-1)$ with $\hat{p}_k(t) = p_k(t-1) + v_k(t-1)\Delta t$ inside the cost matrix so crossing fingers maintain trajectory momentum.

**Failure Mode — ID Swaps:** When two fingers cross rapidly at low scan rates, or merge briefly via watershed collapse and re-split on the opposite frame, cost matrices become ambiguous. Firmware either **swaps their tracking IDs** (causing sudden 180° rotation jumps in two-finger rotate recognizers or jagged crossing lines in multi-touch drawing apps) or terminates both IDs (`-1`) and emits two fresh IDs.

---

### 18.2.7 Finger Landing Slap, Perceived Input Point Parallax & Lift-Off Peel Physics

Even with a *perfect*, noise-free capacitive sensor, human fingertip biomechanics create large systematic shifts between what the user *aims at* and what the capacitive centroid *reports*:

1. **Perceived Input Point Parallax (Holz & Baudisch, *CHI 2010, CHI 2011*):** Users align targets visually using anatomical landmarks on the *top* of their finger (fingernail edge / dorsal outline) in a mental top-down projection, whereas the touchscreen measures the flat contact patch on the *bottom* soft tissue. Across pitch angles from 90° (vertical) to 15° (shallow thumb), the centroid shifts systematically by several millimeters—Holz & Baudisch (2010) showed that **67% of touch inaccuracy previously blamed on the "fat finger problem"** is actually deterministic per-posture, per-user parallax offset!
2. **Landing "Slap" (Viscoelastic Compression):** When an angled fingertip lands on glass, the distal pulp strikes first; over the next ~15–40 ms as normal force builds, the fatty finger pad flattens asymmetrically proximally/downward, dragging the reported capacitive centroid **1–5+ px** while the user believes their finger is completely still. This is a primary reason gesture libraries impose a **touch slop** threshold before promoting `down` to `pan`/`drag`.
3. **Lift-Off "Peel" (Asymmetric Release & Spurious Reverse Velocity Ticks):** During release (`touchend` / `pointerup`), a finger rarely lifts purely vertically off the glass. Instead, at pitch angle $\theta < 90^\circ$ (or as a thumb rolls back to lift after a flick), one margin of the deformed skin pad **peels away first** while the trailing sticky pad/tip remains coupled a few milliseconds longer:

```text
  Traveling RIGHT (v > 0) ──────────────────────────►
  Frame t-2 (full pad):   [████████████]  centroid = 200 px
  Frame t-1 (peeling):    [█████·······]  centroid = 194 px  (Δx = -6 px!)
  Frame t   (tip lifts):  pointerup       naive v = -6 px / 8ms = -750 px/s (REVERSED!)
```

This asymmetric area collapse shifts the capacitive centroid **1–10+ px** in the final 1–3 scans immediately preceding `up`. Because $\Delta t$ is tiny (4–16 ms), computing fling velocity from the final two samples `(p_n - p_{n-1}) / dt` produces **catastrophic spurious reverse-velocity spikes**—causing carousels to snap backward, lists to stall on flick, or precision taps to drift onto adjacent targets upon release. Production gesture frameworks mitigate peel artifacts by:
* Excluding the final sample (or discarding samples within ~20–40 ms of lift if contact area `width`/`height` or `pressure` is collapsing rapidly),
* Fitting a weighted **least-squares linear/quadratic regression** over a sliding ~50–100 ms history window (Android `VelocityTracker` / impulse strategy), or
* Clamping/ignoring sign-flip impulses whose displacement is smaller than a minimum jitter threshold.

---

### 18.2.8 Environmental Modes: Water, Gloves & Firmware Palm Rejection

#### Water & Rain Rejection
Water creates a subtle electrostatic paradox (EE Times, 2012; US20180011596A1):
* An **isolated (ungrounded) water droplet** bridging adjacent Tx and Rx electrodes acts as a high-permittivity dielectric / floating conductive bridge ($\varepsilon_r \approx 80$), **increasing** mutual capacitance ($+\Delta C_m$)—the *opposite polarity* of a grounded finger ($-\Delta C_m$). Firmware easily flags raw $+\Delta C_m$ pools as moisture.
* **The trap:** When a droplet is *wiped away*, rolls off, or evaporates after being absorbed into the baseline, the resulting drop back down mimics $-\Delta C_m$ (a **false finger touch!**). Likewise, a thick sheet or continuous stream touching the grounded metal bezel *or the user's hand* grounds the water and behaves identically to a giant finger.
* **Hybrid mitigation:** Modern controllers run a quick **self-capacitance scan with driven-shield** (which ignores isolated floating droplets because they add negligible capacitance to ground) to build a spatial confidence mask, then accept mutual-capacitance multi-touch blobs *only* inside self-cap-confirmed regions—enabling wet-finger tracking while suppressing standing raindrops.

#### Glove Mode
Wool, leather, or nitrile gloves insert a low-permittivity dielectric spacer ($t \approx 0.5\text{–}3\text{ mm}$, $\varepsilon_r \approx 1.5\text{–}4$) between skin and glass, slashing $\Delta C_m$ sharply. Enabling **glove mode** boosts analog front-end gain, increases pulse accumulation count, lowers `FingerThreshold`, and often blends self-capacitance measurements. **Tradeoff:** drastically reduced SNR margin against EMI, plus **false hover activation**—a *bare* finger hovering 1–3 mm above the glass can generate enough capacitance delta to trigger premature `pointerdown` before physical contact, increasing stray drags during typing.

#### Firmware Palm Rejection & Kernel/HID Signaling
Controllers classify resting palms, cheeks, and gripping thumbs using blob **area** (`ABS_MT_TOUCH_MAJOR` × `MINOR`), **aspect ratio**, **peak-to-sum capacitance ceiling**, **edge-band geometry**, and **active-stylus hover suppression** (blanking touch when a pen beacon is within ~10 mm). Crucially, a palm often enters glass via its narrow outer heel first—starting as a valid finger-sized contact and only expanding past the palm threshold 20–80 ms later!

Both Linux `evdev` and USB HID provide explicit mid-stream rejection flags so the OS can issue **`ACTION_CANCEL` / `pointercancel`** to undo tentative app actions:

* **Linux Multi-Touch Protocol Type B** (`docs.kernel.org/input/multi-touch-protocol.html`, `include/uapi/linux/input.h`):
  * Slot-based reporting via `ABS_MT_SLOT` + `ABS_MT_TRACKING_ID` (non-negative integer while active; `-1` ends contact).
  * `ABS_MT_TOOL_TYPE` identifies the contact: `MT_TOOL_FINGER` (`0x00`), `MT_TOOL_PEN` (`0x01`), or **`MT_TOOL_PALM` (`0x02`)**. The kernel spec explicitly allows `ABS_MT_TOOL_TYPE` to transition from finger to `MT_TOOL_PALM` *while the contact remains down* once firmware confirms a palm.
* **USB HID Digitizers (Usage Page `0x0D`)** (Microsoft Learn Digitizer Guidelines):
  * `X` / `Y` (Page `0x01`, Usages `0x30` / `0x31`)
  * `Contact Identifier` (Page `0x0D`, Usage `0x51`)
  * `Tip Switch` (Page `0x0D`, Usage `0x42`) — `1` on surface, `0` lifted
  * `In Range` (Page `0x0D`, Usage `0x32`) — `1` hovering or touching
  * `Width` / `Height` (Page `0x0D`, Usages `0x48` / `0x49`)
  * `Pressure` (Page `0x0D`, Usage `0x30`)
  * **`Confidence` (Page `0x0D`, Usage `0x47`)** — `1` for an intended finger contact; cleared to **`0`** when firmware rejects the contact as a palm or accidental hand brush (Windows maps a `1 → 0` transition to touch cancellation; Linux `hid-multitouch` translates `Confidence = 0` to `MT_TOOL_PALM`). *(Note: One abbreviated table row in Microsoft's 2022 TLC doc inverted the prose phrasing of Confidence; Microsoft's normative Digitizer Report Descriptors spec defines `Confidence` as set/`1` when the contact is a valid finger and cleared/`0` for a palm.)*

---

## 18.3 Force & Pressure Sensing Hardware

A persistent misconception among web and mobile developers is that `PointerEvent.pressure` or Android `MotionEvent.getPressure()` measures physical force in Newtons. In reality, **most consumer smartphones have no force sensor at all**.

### 18.3.1 True Force-Sensing Hardware

1. **Apple 3D Touch (iPhone 6s through iPhone XS, 2015–2018):**
   Instead of inferring force from touch area, Apple added a dedicated array of **96 rectangular parallel-plate capacitive sensors** mounted behind the Retina display backlight assembly (confirmed by iFixit's October 2015 iPhone 6s display teardown). Pressing the pliable Ion-X cover glass produces microscopic Z-axis deflection $\Delta d$ across the display stack, raising capacitance according to $C = \varepsilon A / d$ with sub-picofarad sensitivity. Temperature-compensating references corrected thermal expansion. Combined with the X/Y in-cell digitizer, iOS exposed continuous calibrated `UITouch.force` (`1.0` = predetermined average touch, up to device-specific `maximumPossibleForce`, empirically `6.667` = `400/60`, or roughly ~385–400 g peak load on iPhone 6s). Apple discontinued 3D Touch starting with iPhone XR (2018) and iPhone 11 (2019), replacing it with **Haptic Touch** (long-press duration + Taptic Engine pulse) to reclaim display thickness, mass, battery volume, and BOM cost.
2. **Apple Force Touch Trackpad (2015 MacBook / MacBook Pro onward, Magic Trackpad 2+):**
   Eliminated the mechanical "diving board" bottom hinge (which made clicking near the top edge impossible). The rigid glass trackpad sits unhinged over **four corner force sensors** (strain gauges measuring downward Z-axis deflection anywhere across the pad). When summed corner force crosses a software-configurable threshold (plus a deeper "Force Click" secondary threshold), a **Taptic Engine** underneath fires a crisp lateral (~horizontal) micro-impulse that tricks human fingertip mechanoreceptors into perceiving downward mechanical travel—confirmed trivially by pressing a powered-off MacBook trackpad, which feels completely immobile and silent.
3. **Resistive Force Matrices & Piezo-Resistive Thin Films (FSRs):**
   Shunt-mode or thru-mode conductive polymer/elastomer films whose resistance drops monotonically under compressive stress. Widely used in industrial HMIs, automotive solid-state consoles, musical controllers (MPE surfaces), and force-sensitive gaming shoulders; less common directly over consumer screens because optical transparency is difficult without putting opaque piezo/strain sensors around the display perimeter or behind the backlight.

### 18.3.2 Pseudo-Pressure on Commodity Capacitive Screens (Android & Web)

Standard PCAP touchscreens measure 2D capacitive coupling, not Z-axis Newtons. How OSes populate the `pressure` field creates dramatic cross-device divergence:

* **Linux Kernel (`docs.kernel.org`):** Suggests two conventions: either report `ABS_MT_PRESSURE` directly (arbitrary units representing force *or* spatial signal strength), or approximate pressure from the contact-to-tool width ratio `ABS_MT_TOUCH_MAJOR / ABS_MT_WIDTH_MAJOR` ($\le 1$).
* **Android AOSP Calibration (`source.android.com/docs/core/interaction/input/touch-devices`):** Controlled via each device's Input Device Configuration (`.idc`) file property `touch.pressure.calibration`:
  * `none`: Hardware reports no pressure; Android outputs **`1.0` while touching** and `0.0` while hovering.
  * `physical`: Driver axis assumed to measure true physical pressure (`output.pressure = raw.pressure * touch.pressure.scale`, default `1.0 / raw.pressure.max`).
  * `amplitude`: Driver axis measures **capacitive signal amplitude** (integrated $\sum \Delta C_m$ across the blob or peak node delta), which correlates with *both* contact area and applied force.
  * *(Historical note: Prior to Android 4.0, drivers routinely mapped `ABS_MT_TOUCH_MAJOR` directly into `pressure`.)*
* **Anatomical Bias:** Because capacitive pseudo-pressure integrates contact area and conductivity, a **wide, soft, warm thumb resting gently** reports substantially *higher* `pressure` than a **narrow, dry, bony index fingertip (or knuckle/fingernail edge) pressing hard** with the exact same normal force!
* **Web `PointerEvent.pressure` (`[0.0, 1.0]`):** Per MDN and W3C Pointer Events, for hardware that *does not* support pressure (mice, post-3D-Touch iPhone/iPad finger touches, Apple Pencil USB-C), **`pressure` MUST be `0.5` when in active buttons state and `0` otherwise**. On Android Chromium, however, different phones return:
  * Constant `1.0` (from `pressure.calibration = none`),
  * Variable `0.05–1.0` pseudo-pressure (from `amplitude` capacitive area integration), or
  * Constant `0.5` (if omitted/fallback).
  * **Rule for gesture engines:** Never rely on absolute `PointerEvent.pressure` thresholds for finger touches across heterogeneous devices. Gate true force features on `pointerType === 'pen'` (excluding constant `0.5` pens like Apple Pencil USB-C) or detect dynamic variance across samples.

### 18.3.3 Software & Indirect Force Sensing (Research Notes)

Two notable research approaches retrofit continuous force sensing onto commodity smartphones without adding display hardware:

* **Ultrasonic Structure-Borne Damping — *ForcePhone* (Tung & Shin, *MobiSys / IEEE Pervasive Computing*, 2016):** Plays an inaudible **18–24 kHz linear chirp** (1,200 samples @ 48 kHz, Hamming-windowed on first/last 300 samples to suppress audible spectral leakage, main sensing band 20–22 kHz, repeated every 50 ms) from the phone's speaker and captures it via the built-in microphone. Pressing the glass or squeezing the chassis damps structure-borne acoustic propagation through the solid phone body; accelerometer/gyroscope readings reject hand-movement noise. Follow-up work (*VSkin*, Sun et al., *MobiCom* 2018) separates solid structure-borne (>2,000 m/s) from air-borne (~343 m/s) paths across 17–23 kHz at 3 kHz effective phase/magnitude sampling.
* **Internal Barometric Pressure Sensing (Quinn, *ACM CHI* 2019):** On modern **IP67/IP68 ingress-protected** smartphones, pressing the display flexes the glass inward and momentarily compresses the trapped air volume inside the sealed chassis before pressure slowly equalizes through the hydrophobic barometric vent membrane. With a calibration model, the built-in MEMS barometer detects touch forces **below 1 N**, comparable to dedicated force sensors. Practical caveats: OS APIs often throttle MEMS barometers well below hardware speed (e.g., STMicroelectronics `LPS22HH` supports 200 Hz natively, but Android's API typically caps polling at ~25 Hz; PMC12819426, 2026), fast taps attenuate quickly, and unrestricted barometer access creates a documented tap/audio privacy side channel.

---

## 18.4 Active & Passive Stylus Protocols

Unlike passive styluses that mimic fingers, active digital pens establish a dedicated electromagnetic or electrostatic communication link with the display digitizer, unlocking **fine tip geometry (~0.7–1.8 mm), hardware pressure quantization, dual-axis tilt, hover cursors, barrel buttons, and reliable hardware palm rejection**.

### 18.4.1 Master Stylus Protocol Comparison

| Protocol / Family | Sensing Physics | Pen Power Source | Dedicated Digitizer Layer? | Pressure Levels | Tilt Support | Barrel Roll (`twist`) | Hover Detection | Typical Scan / Report Rate | Typical Latency (incl. prediction) | Pen Haptics | Notable Devices / Ecosystem |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Wacom EMR** (Electro-Magnetic Resonance) | Inductive coil + ferrite core + capacitor **LC tank** excited by alternating magnetic field | **Battery-free** (inductively powered by screen) | **Yes** — opaque coil PCB behind display | **4,096** (Samsung S Pen, mobile EMR) / **8,192** (Wacom Pro Pen 2) | **Yes** (up to ±60° typical) | Select pro pens (Wacom Art Pen) | **Yes** (~10–15 mm; very stable) | 133–360+ Hz | ~2.8 ms predicted (Galaxy S22 Ultra+); ~9–26 ms legacy | No | Samsung Galaxy S Ultra / Note / Tab S, Wacom Cintiq/Intuos, reMarkable, Boox, Kindle Scribe |
| **Wacom AES 1.0 / 2.0** (Active Electrostatic) | Battery-powered tip electrode transmits AC electrostatic pulses into PCAP grid | Battery (AAAA or rechargeable Li-ion) | **No** (shares PCAP matrix) | 1,024–2,048 (AES 1.0); **4,096** (AES 2.0) | AES 1.0: No; **AES 2.0: Yes** | No | **Yes** (~5–10 mm) | ~120–240 Hz (higher in 2.0) | ~15–30 ms typical | No | Lenovo ThinkPad/Yoga, Dell Latitude/2-in-1, HP EliteBook, Fujitsu |
| **Microsoft MPP** (1.51 / 2.0 / 2.5 / 2.6; ex-N-trig) | Active electrostatic transmitter capacitively coupled to touch matrix + HID over OS | Battery (AAAA or magnetic wireless Li-ion in 2.5/2.6) | **No** (shares PCAP matrix) | 1,024 (1.51); **4,096** (2.0 / 2.5 / 2.6) | 1.51: No; **2.0+: Yes** (~50°+) | No | **Yes** (~5–10 mm) | ~120–240+ Hz | ~9–21 ms (Zero-Force Inking on MPP 2.6) | **Yes in MPP 2.6** (Slim Pen 2 / MSI Pen 2) | Microsoft Surface Pro / Studio / Laptop, HP Pavilion/Spectre, Dell Inspiron, MSI Creator/Summit |
| **USI 1.0 / 2.0** (Universal Stylus Initiative) | Open-consortium **two-way** bidirectional electrostatic uplink/downlink over PCAP / TDDI | Battery (AAAA, USB-C, or **NFC WLC 2.0** in 2.0) | **No** (USI 2.0 adds **in-cell** TDDI support) | Up to 2,048 (USI 1.0); **4,096** (USI 2.0) | **Yes** (expanded dual-axis in 2.0) | Optional (spec supports 9-axis IMU) | **Yes** | Up to ~240–400 Hz (ChromeOS) | ~10–30 ms (depends on panel/front-buffer) | Not required | Chromebooks (Lenovo/Acer/HP/ASUS), **Google Pixel Tablet**, **Amazon Fire Max 11** |
| **Apple Pencil** (Active Projected Capacitive) | Proprietary synchronized electrostatic tip + side tilt emitters + Bluetooth side-channel | Rechargeable Li-ion (Lightning / USB-C / magnetic) | **No** (custom iPad display scan) | Unpublished continuous (`UITouch.force`; **none on USB-C!**) | **Yes** (azimuth + altitude) | **Yes on Pro** (gyroscope `rollAngle`) | **Yes, up to 12 mm** (on M2/M4/M5 Pro, M2–M4 Air, A17 Pro mini) | **240 Hz** (2× 120 Hz finger scan) | **As low as 9 ms** (iPadOS 13+, 120 Hz ProMotion + prediction) | **Yes on Pro** (custom haptic engine) | iPad lineup only (strict generation pairing!) |
| **Passive Capacitive Stylus** | Conductive rubber, microfiber mesh, or clear disc bridges finger ground to glass | **None** (requires user's hand) | **No** (mimics bare finger) | **None** (pseudo-area only) | **None** | **None** | **None** | Same as finger (60–240+ Hz) | Same as finger (~30–110 ms) | No | Any capacitive touchscreen |

### 18.4.2 Protocol Architecture Notes & Compatibility Gotchas

* **Wacom EMR — Decoupled Sensor Advantage:** An EMR display embeds a dedicated grid of wire loops behind the panel (requiring magnetic shielding foil behind the coil board to reject chassis/battery interference). The board alternates between *transmit* (energizing the stylus's LC coil via induction) and *receive* (measuring the induced return signal). Pressing the nib pushes a ferrite core or compresses a variable capacitor, shifting the resonant frequency smoothly to encode 4,096 or 8,192 pressure levels (Nam et al., 2021). Because the EMR coil layer is completely blind to fingers while the front PCAP layer ignores the thin plastic nib, palm rejection is rock-solid. *Samsung S Pen note:* Samsung added Bluetooth LE + a supercapacitor/battery from Galaxy Note 9 through Galaxy S24 Ultra strictly for off-screen remote "Air Actions" (and removed Bluetooth on the S25 Ultra)—on-screen writing, pressure, tilt, and hover remain **100% battery-free EMR**. With trace prediction and 120 Hz OLED, Galaxy S22 Ultra reduced reported S Pen latency from 9 ms (Note 20 Ultra) down to **2.8 ms**.
* **Wacom AES & Diagonal Wobble:** AES avoids the thickness and cost of an extra back-of-panel coil sheet by having a battery-powered stylus inject electrostatic pulses directly into the standard PCAP electrode grid. Early AES 1.0 suffered from higher initial activation force (~3 g) and visible **slow diagonal line wobble** (caused by interpolation nonlinearity across ~4–5 mm electrode pitch). AES 2.0 adds tilt emitters and higher polling rates to rival EMR smoothness. *Gotcha:* AES 1.0 and 2.0 are not universally cross-compatible, and Wacom also licenses **WGP (Wacom Linear/Grid Protocol)** to mid-range tablets. Enterprise multi-protocol pens (e.g., Dell PN5122W / PN7522W, Wacom Bamboo Ink) carry multi-mode ASICs switching dynamically across AES 1.0, AES 2.0, WGP, and MPP 2.0.
* **Microsoft Pen Protocol (MPP 1.51 → 2.6):** Born from Microsoft's partnership with N-trig on Surface Pro 3 (2014) and acquisition of N-trig's assets (May 2015). **MPP 2.6** (introduced September 2021 with **Surface Slim Pen 2**, later adopted by pens such as MSI Pen 2) pairs two breakthroughs:
  1. *Zero-Force Inking:* Tightens tip contact threshold so ink appears the instant the nib touches glass without requiring heavy initial spring depression.
  2. *Tactile Signals (In-Pen Haptics):* A tiny internal haptic motor simulates paper/pencil friction during strokes and crisp clicks for circle-to-select UI gestures. Requires **Windows 11**, a supporting app using the DirectInk haptic API, **and** a host containing Microsoft's custom **G6 touch/pen processor** (e.g., Surface Pro 8, Surface Laptop Studio and successors). On older MPP devices without the G6 chip (such as Surface Pro X), the pen still inks normally but tactile signals stay silent.
* **Universal Stylus Initiative (USI 1.0 vs. 2.0):** Founded April 2015 (promoters include Google, Intel, Lenovo, Samsung, Synaptics; contributors include Dell, Sharp, Wacom—notably absent: Apple and Microsoft). Released **USI 1.0** in September 2016 and **USI 2.0** on February 28, 2022.
  * *Architecture:* Uses a **bidirectional (two-way) uplink/downlink protocol** with a host–stylus handshake (USI lists secure pairing among its consortium-defined capabilities, though detailed cryptographic framing lies inside the member-gated spec) over the capacitive panel, supporting **multiple simultaneous styluses**, persistent on-pen ink preferences (upgraded from 256 colors in USI 1.0 to **16 million colors** in USI 2.0), programmable vendor/side buttons, tail erasers, optional 9-axis IMU telemetry, and up to 4,096 pressure levels with expanded tilt.
  * *NFC Wireless Charging:* USI 2.0 adopts the **NFC Forum Wireless Charging Specification (WLC 2.0)**, sharing a single compact antenna for data and up to **1 W transmitted** wireless power (~500 mW received).
  * *In-Cell Compatibility Caveat:* USI 2.0 introduced signaling support for **in-cell (TDDI)** display panels. However, **older USI 1.0 pens frequently do NOT work on USI 2.0 *in-cell* screens** (even though USI 2.0 pens are generally backward-compatible with USI 1.0 displays)—a widely reported interoperability trap. Note also that while USI is non-proprietary and multi-vendor, detailed protocol specifications are accessible only to paying consortium members.
* **Passive Capacitive Styluses:** Because mutual-capacitance thresholds are tuned for ~8 mm fingertips, a passive tip must maintain a conductive contact footprint of roughly **6–8 mm diameter** (compressible silicone dome, silver-plated woven microfiber mesh, or a transparent polycarbonate disc on a ball-joint hinge exposing a visible crosshair). Smaller bare metal points (1–2 mm) fail to absorb enough fringe flux to trip `T_finger`. To the OS and browser, passive styluses report `pointerType === 'touch'` with no palm rejection, tilt, or true pressure.

### 18.4.3 Apple Pencil Lineup Feature Matrix

Because Apple's four active Pencil models expose dramatically different sensor sets—and strict iPad generation locks—gesture and drawing engines must inspect capabilities per model:

| Feature | Apple Pencil (1st Gen) | Apple Pencil (2nd Gen) | Apple Pencil (USB-C) | Apple Pencil Pro |
| :--- | :--- | :--- | :--- | :--- |
| **Launch / MSRP** | 2015 / USD 99 | 2018 / USD 129 | Oct 2023 / USD 79 | May 2024 / USD 129 |
| **Length × Dia. / Weight** | 175.7 × 8.9 mm / 20.7 g | 166 × 8.9 mm / 18.2 g *(20.7 g at launch)* | 155 × 8.9 mm / 20.5 g | 166 × 8.9 mm / 19.15 g |
| **Pairing & Charging** | Wired Lightning (+ USB-C adapter on 10th/A16 iPad) | Magnetic inductive wireless | **Wired USB-C** (magnetically attaches for storage only) | Magnetic inductive wireless (new layout) |
| **Scan Rate** | **240 Hz** (on supported iPads) | **240 Hz** | **240 Hz** | **240 Hz** |
| **Pressure Sensitivity** | **Yes** | **Yes** | **NO** *(major developer trap!)* | **Yes** |
| **Tilt (Azimuth + Altitude)** | **Yes** | **Yes** | **Yes** | **Yes** |
| **Hover (up to 12 mm)** | No (host-dependent) | **Yes** (M2 iPad Pro) | **Yes** (on hover-capable iPads) | **Yes** (M4/M5 Pro, M2–M4 Air, A17 Pro mini) |
| **Double-Tap Capacitive Zone** | No | **Yes** | No | **Yes** |
| **Squeeze Sensor** | No | No | No | **Yes** (custom tool palette / `UIPencilInteraction`) |
| **Barrel Roll (Gyroscope)** | No | No | No | **Yes** (`UITouch.rollAngle`, iPadOS 17.5+) |
| **Custom Haptic Engine** | No | No | No | **Yes** (squeeze, double-tap, Smart Shape snap) |
| **Find My Support** | No | No | No | **Yes** |

*Web & Native Mapping Note:* On iPadOS 17.5+, Apple Pencil Pro exposes gyroscope barrel roll via [`UITouch.rollAngle`](https://developer.apple.com/documentation/uikit/uitouch/rollangle) (radians) and `UITouch.Properties.roll`. In the W3C Pointer Events specification, clockwise rotation of a stylus around its major axis maps to [`PointerEvent.twist`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/twist) (`0`–`359` degrees, defaulting to `0` when unsupported). Meanwhile, Apple Pencil hover (first introduced on the October 2022 M2 iPad Pro, detecting nib signals up to **12 mm** above the glass via enhanced host signal processing, with tilt and azimuth added during hover in iPadOS 16.4) dispatches `UIHoverGestureRecognizer` events natively and hovering `pointermove` events (`buttons === 0`, `pressure === 0`) on the web.

---

## 18.5 End-to-End Touch-to-Photon Latency Pipeline

**Touch-to-photon latency** ($\tau_{\text{e2e}}$) is the elapsed wall-clock time from when a physical finger or stylus contacts (or moves across) the glass until the corresponding display pixels emit changed light into the user's eye. **Frame rate is not latency:** a smooth 60 fps display with deep buffering can easily exhibit >100 ms of lag.

```mermaid
sequenceDiagram
    autonumber
    participant Finger as Physical Contact
    participant IC as Touch IC (AFE+DSP)
    participant Bus as I2C/SPI + Kernel IRQ
    participant OS as OS Input / Resampler
    participant App as App Thread + GPU
    participant Comp as Compositor (VSYNC)
    participant Panel as Display Scanout + Pixels

    Finger->>IC: Electric field perturbation
    Note over IC: Scan wait (0..Ts) + ADC + DSP filter
    IC->>Bus: Interrupt + packet transfer
    Bus->>OS: evdev timestamp + InputReader
    Note over OS: Android resample (-5ms) + VSYNC wait
    OS->>App: MotionEvent / UIEvent / PointerEvent
    Note over App: Gesture logic + draw commands + GPU raster
    App->>Comp: Swap back buffer (bypassed in front-buffered ink!)
    Comp->>Panel: Next VSYNC scanout (top -> bottom)
    Note over Panel: LCD GtG or OLED optical transition -> Photons!
```

### 18.5.1 Stage-by-Stage Latency Budget Table

The table below decomposes typical **expected/average** engineering budgets (and worst-case spans) across four architectures. Note that *pipeline stages are measured independently* while the total row reflects real-world measured systems (including Ng et al., *UIST* 2012, Apple iPadOS 13 press release, and Android low-latency documentation).

| Pipeline Stage | Legacy 60 Hz Smartphone (60–100 Hz touch, LCD, triple-buf) | Modern 120 Hz Flagship (240 Hz touch, OLED, triple-buf) | Low-Latency Front-Buffered Stylus Ink (240–400 Hz pen, OLED) | Lab 1 ms Direct-Touch System (Ng et al., UIST 2012) |
| :--- | :--- | :--- | :--- | :--- |
| **1. Sensor scan period wait** (avg $\approx \frac{1}{2} T_s$) | 5.0–8.3 ms (max 10–16.7 ms) | 2.1 ms (max 4.2 ms) | 1.3–2.1 ms (max 2.5–4.2 ms) | ~0.2 ms (high-speed optical array) |
| **2. Touch IC ADC, integration & DSP filtering** | 8–16 ms (median/IIR + debounce) | 3–7 ms (CDMS, light adaptive filter) | 2–4 ms (low-filter pen path) | ~0.3 ms (FPGA hardware pipeline) |
| **3. Bus transfer (I2C/SPI/USB) + IRQ wake** | 2–5 ms (400 kHz I2C / USB poll) | 0.5–1.5 ms (fast SPI) | 0.5–1 ms (fast SPI / dedicated link) | <0.1 ms (direct FPGA interface) |
| **4. Kernel `evdev` + OS input + resampling** | 3–8 ms (e.g., Android 5 ms resample) | 2–5 ms (incl. VSYNC resampling) | 0.5–1.5 ms (unbuffered/mid-frame) | ~0 ms (no OS scheduler) |
| **5. VSYNC alignment wait** (avg $\approx \frac{1}{2} T_d$) | 8.3 ms (max 16.7 ms) | 4.2 ms (max 8.3 ms) | **~0–2 ms** (front-buffer / mid-frame) | ~0 ms (free-running high-speed DLP) |
| **6. App CPU/JS + GPU rendering** | 8–16.7 ms (1 frame budget) | 4–8.3 ms (1 frame budget) | 1–4 ms (tiny dirty-rect ink delta) | ~0.2 ms (hardware vector generator) |
| **7. Compositor queueing** (double/triple buf) | 16.7–33.3 ms (1–2 full frames!) | 8.3–16.7 ms (1–2 full frames) | **0 ms** (bypassed via front buffer!) | 0 ms (direct projection) |
| **8. Display scanout** (mid-screen $\approx \frac{1}{2} T_d$) | 8.3 ms (0 top, 16.7 ms bottom) | 4.2 ms (0 top, 8.3 ms bottom) | 4.2 ms (120 Hz) *(or beam-raced)* | ~0.2 ms (DMD switching) |
| **9. Pixel optical response (GtG)** | 5–12 ms (IPS LCD) | 0.2–1 ms (AMOLED) | 0.2–1 ms (Tandem/LTPO OLED) | <0.1 ms (DLP micromirror) |
| **10. Motion prediction offset** | 0 ms | 0 ms | **−4 to −12 ms** *(effective offset)* | 0 ms (true physical latency!) |
| **Typical End-to-End Total** | **~65–110 ms** *(worst-case >116 ms)* | **~30–55 ms** | **~9–20 ms** *(perceived w/ pred.)* | **~1 ms** *(physical, no prediction)* |

> **Note on Vendor Sub-10 ms Benchmarks:**
> * Apple announced reducing **Apple Pencil latency from 20 ms to as low as 9 ms** in iPadOS 13 on 120 Hz ProMotion iPads (Apple Newsroom, June 3, 2019), combining Metal optimizations, `UITouch` prediction, and **mid-frame event processing** (which Craig Federighi confirmed accounts for ~4 ms of the reduction).
> * Samsung reports **2.8 ms** S Pen latency on Galaxy S22 Ultra / Tab S8 Ultra and newer (down from 9 ms on Note 20 Ultra and 26 ms on Note 20)—achieved heavily via **multi-point AI trajectory prediction** rather than sub-3 ms unpredicted physical scanout (since a 120 Hz display frame alone is 8.33 ms!). Always distinguish *true physical latency* (first tap response, sudden sharp corners) from *steady-state predicted latency* (smooth straight/curved strokes).

### 18.5.2 Human Latency Perception & Spatial Lag Math

During direct-touch dragging or inking at speed $v$, end-to-end latency $\tau$ manifests directly as a **physical spatial gap** between fingertip and rendered pixels:

$$d_{\text{lag}} = v \cdot \tau$$

In Ng et al.'s (*ACM UIST* 2012) benchmark measurement of a commercial device, moving fingers at $v = 36\text{ cm/s}$ ($1.8\text{ cm}$ over 12 frames at 240 fps = $0.05\text{ s}$) trailed by **$d_{\text{lag}} = 4.2\text{ cm}$**, yielding a worst-case latency of $\tau = 4.2 / 36 = 116.7\text{ ms}$!

| Study | Interaction Mode | Measured Perceptual / Performance Threshold |
| :--- | :--- | :--- |
| **Ng et al. (*UIST* 2012)** | Direct-touch dragging (1 ms lab rig) | Users strongly prefer lower latency; noticeable improvement persists **well below 10 ms** (down to ~1–2 ms) |
| **Jota et al. (*CHI* 2013)** | Direct-touch dragging task | Quantitative task performance degrades above **~25 ms** |
| **Deber et al. (*CHI* 2015)** | Direct touchscreen vs. indirect touchpad | Direct touch JND: **11 ms (dragging)**, **69 ms (tapping)**. Indirect touchpad JND: **55 ms (dragging)**, **96 ms (tapping)**. Improvements as small as **8.3 ms** (0.5 frame @ 60 Hz) are noticeable at low base latency! |
| **Single- vs. Double-Tap** | Disambiguation timer (*PredicTaps*, 2024) | Waiting for a double-tap window adds **150–500 ms** of *algorithmic* latency (e.g., 250 ms iOS default, 350 ms legacy WebKit), dwarfing hardware latency! |

---

### 18.5.3 Touch Sampling Rate vs. Display Refresh Rate: Beat-Frequency Aliasing

When a touch controller's sampling rate $f_s$ is **not an integer multiple** of (or phase-locked to) the display refresh rate $f_d$, sampling phases drift relative to VSYNC, producing **beat-frequency aliasing**!

#### Worked Example 1: 100 Hz Touch ($T_s = 10.0\text{ ms}$) on a 60 Hz Display ($T_d = 16.67\text{ ms}$)

Assume a finger scrolls smoothly at a constant velocity of $v = 600\text{ px/s}$ (**6.0 px per touch sample**). Every frame consumes all newly arrived raw touch samples without resampling:

| Display Frame | VSYNC Window (ms) | Touch Samples Arriving (ms) | Sample Count | Unresampled $\Delta y$ Rendered (px) | Ideal Smooth $\Delta y$ (px) |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | `(0.00, 16.67]` | `10` | **1** | **6 px** | 10 px |
| 2 | `(16.67, 33.33]` | `20, 30` | **2** | **12 px** | 10 px |
| 3 | `(33.33, 50.00]` | `40, 50` | **2** | **12 px** | 10 px |
| 4 | `(50.00, 66.67]` | `60` | **1** | **6 px** | 10 px |
| 5 | `(66.67, 83.33]` | `70, 80` | **2** | **12 px** | 10 px |
| 6 | `(83.33, 100.00]` | `90, 100` | **2** | **12 px** | 10 px |

The repeating `[1, 2, 2]` cadence oscillates at beat frequency $f_{\text{beat}} = |f_s - 2 f_d| = |100 - 120| = \mathbf{20\text{ Hz}}$ (period 50 ms = 3 display frames). Even though zero frames were dropped, the rendered object alternates between **6 px and 12 px jumps—a 100% velocity judder!**

#### Worked Example 2: 125 Hz USB HID Touch ($T_s = 8.0\text{ ms}$) on a 60 Hz Display ($T_d = 16.67\text{ ms}$)

$f_{\text{beat}} = |125 - 2 \times 60| = \mathbf{5\text{ Hz}}$ (period 200 ms = 12 display frames). Eleven consecutive frames get 2 samples (~16 ms of motion), then every 12th frame catches **3 samples** (~24 ms of motion)—producing a visible periodic micro-hitch 5 times per second!

#### How Hardware & OSes Eliminate Beat Aliasing

1. **Integer-Multiple Phase-Locked Scanning:** Drive touch at $k \cdot f_d$ locked to display VSYNC (e.g., 120 Hz, 240 Hz, 360 Hz, or 480 Hz touch on 60/120 Hz panels; gaming phones burst up to 960–2000 Hz instant sampling).
2. **OS VSYNC Input Resampling (Android `InputTransport.cpp`):** Since Project Butter, Android resamples batched `ACTION_MOVE` events to align with each frame's VSYNC timestamp (`libs/input/InputTransport.cpp`). Rather than extrapolating directly to `vsyncTime` (which amplifies overshoot), Android defines **`RESAMPLE_LATENCY = 5ms`**, targeting `sampleTime = vsyncTime - 5ms`:
   * If a real touch sample exists *after* `sampleTime`, Android performs **safe linear interpolation** between bracketing samples.
   * If the latest sample precedes `sampleTime`, Android performs **bounded linear extrapolation**, explicitly capped to at most **50% of the previous inter-sample time delta** (limiting worst-case overshoot).
   * *Ink vs. Scroll tradeoff:* Use **resampled** coordinates (`pointermove` / `MotionEvent.getX()`) for smooth 1:1 scrolling/panning, and inspect **raw coalesced history** (`PointerEvent.getCoalescedEvents()` / `MotionEvent.getHistoricalX()` / `UIEvent.coalescedTouches(for:)`) for smooth high-curvature drawing paths and accurate velocity estimation.

---

### 18.5.4 Front-Buffered Rendering & Motion Prediction

Traditional double/triple-buffered compositors prevent screen tearing at the cost of 1–2 extra frames (8.3–33.3 ms) of queueing delay. Modern low-latency inking pipelines break this bottleneck using two complementary mechanisms:

* **Android Jetpack Low-Latency Graphics (`GLFrontBufferedRenderer`, Android 10 / API 29+):** Splits the canvas into two surfaces (Android Developers, 2022):
  1. `onDrawFrontBufferedLayer`: Renders *only the tiny new stroke delta* directly into a transparent, ephemeral **single front buffer** actively scanned out by display hardware—bypassing SurfaceFlinger's multi-buffer swap queue! Because only a few pixels around the stylus nib mutate per update, visual tearing is imperceptible. *(Not suitable for full-screen panning/zooming or games.)*
  2. `onDrawDoubleBufferedLayer`: Upon stroke completion (or batch handoff), commits the finalized stroke safely into the persistent double-buffered layer and hides/clears the front buffer.
* **Motion Prediction (`androidx.input.motionprediction`, `UIEvent.predictedTouches(for:)`, W3C `PointerEvent.getPredictedEvents()`):** Android's library runs a fast **Kalman filter** over recent $(x, y, \text{pressure}, t)$ tuples to extrapolate synthetic future points one frame ahead. **Critical rule:** predicted ink segments are estimates only—they *must* be drawn into an ephemeral overlay and **erased/replaced with genuine sensor coordinates** on the very next frame, otherwise sudden corners develop permanent "overshoot whiskers."
* **Web Analog:** `<canvas>` elements can request `canvas.getContext('2d', { desynchronized: true })` (or WebGL/WebGPU equivalents) to hint that Chromium/OS should promote the canvas to a low-latency direct-scanout overlay bypassing browser compositor buffering, paired with `getPredictedEvents()`.

---

### 18.5.5 Latency Measurement Hardware

| Method / Tool | What It Measures | Mechanism | Strengths & Limitations |
| :--- | :--- | :--- | :--- |
| **High-Speed Camera** (240–1000+ fps) | True end-to-end **touch-to-photon** latency (tap & drag) | Film finger/stylus striking or dragging across glass; count frames from physical contact to first pixel change (or measure lag distance $d_{\text{lag}} / v$). | Ground truth; zero software instrumentation needed. Manual/CV frame analysis needed; beware **display rolling scanout** (top vs. bottom of screen differs by $T_d$) and camera rolling shutter! |
| **Google WALT Latency Timer** ([`github.com/google/walt`](https://github.com/google/walt), Apache-2.0) | **Tap** (physical → kernel `ACTION_DOWN`/`UP`), **Drag** (scroll phase offset), **Screen Draw** (API → photodiode), plus Audio/Mic & MIDI | Open-source hardware ("What an Awesome Latency Tester") built on a **Teensy** microcontroller over USB. Uses a **probe-mounted accelerometer** to timestamp physical tap impact and a **photodiode** to detect black↔white screen flips. Includes Android app, iOS source, Systrace hooks, and `pywalt` for Linux/ChromeOS. | Sub-millisecond decomposition of input vs. output latency in automated batches! *Note:* Teensy and phone clocks drift slightly apart after several minutes, requiring periodic re-sync via the app. |
| **Windows HLK Digitizer Suite** | **Down latency** (`audiotouch.exe`) & **Panning latency** (`stepmotor.exe`) | Acoustic contact transducer / motorized linear stage dragging a standardized **7 mm conductive probe** (Windows 10/11). | Standardized OEM hardware certification (note: multi-finger OS gesture delays must be disabled during raw digitizer measurement). |

---

## 18.6 Haptic Actuators & Tactile Feedback Physics

Because glass touchscreens lack physical travel, detents, or edge texture, **haptic actuators** close the sensorimotor loop by stimulating cutaneous mechanoreceptors—most strongly the **Pacinian corpuscles**, which exhibit peak vibrotactile sensitivity near **200–250 Hz**. Actuator physics strictly governs which tactile effects are possible and how much latency the actuator itself injects!

### 18.6.1 Actuator Comparison: ERM, LRA, Taptic Engine & Piezoelectric

| Parameter | ERM (Eccentric Rotating Mass) | Z-Axis Coin LRA (Linear Resonant Actuator) | Wide-Band X-Axis LRA (e.g., Apple Taptic Engine) | Piezoelectric Actuator (e.g., TDK PiezoHapt) |
| :--- | :--- | :--- | :--- | :--- |
| **Physical principle** | DC motor spinning an off-center mass ($F = m r \omega^2$) | AC voice coil driving spring-suspended magnet **perpendicular** (Z) to screen | AC voice coil driving heavy tungsten mass on laser-welded flexures **parallel** (X) to screen | Inverse piezoelectric effect: high voltage deforms multilayer ceramic stack/bender |
| **Freq. & amplitude coupling** | **Tightly coupled** (higher voltage raises *both* RPM and force) | **Narrowband resonant** ($f_r = \frac{1}{2\pi}\sqrt{k/m}$); amplitude decoupled *at* $f_r$ | Wider usable bandwidth around $f_r$; crisp transient impulses | **Fully decoupled** across wide band (DC to ~1 kHz) |
| **Typical frequency** | ~50–250 Hz (varies with RPM) | **150–235 Hz** stamped $f_r$ (e.g., 175 Hz ± 5 Hz, 205 Hz, 235 Hz) | ~80–250+ Hz (peak ~150–200 Hz) | **DC – 1,000 Hz** |
| **Spin-up / Rise time** | **~40–87 ms** lag/rise *(e.g., PMD `310-103-004`: 40 ms lag, 87 ms rise)* | **~10–37 ms** *(e.g., PMD `C10-100`: 11 ms lag, 37 ms rise)*; ~5–15 ms w/ overdrive | **<10 ms** (peaks in ~1 oscillation cycle w/ overdrive!) | **<0.3 – 1.5 ms** (sub-millisecond!) |
| **Stop / Braking time** | ~115 ms coast; ~45 ms w/ active reverse brake | ~177 ms undamped; **~5–15 ms w/ active braking** | **<10 ms** (reverse-phase electromagnetic braking) | **<1 ms** |
| **Acceleration** | ~0.5–2 G (whole chassis) | ~1–2 G (whole chassis) | ~1.5–3+ G (sharp shear impulse) | **Up to ~10 G** (can be **localized** under finger!) |
| **Drive voltage / driver** | Low DC (1.2–3.6 V); simple MOSFET or driver IC | AC sine/PWM ~2–3 $V_{\text{rms}}$; auto-resonance IC (e.g., **TI DRV2605L**) | Dedicated Class-D closed-loop amp (e.g., Cirrus Logic) | High-voltage boost driver (**up to ~190 $V_{\text{pk-pk}}$**) |
| **Mechanical wear / cost** | Brushed commutator wears (unless BLDC); **lowest cost** | No brushes; long life; moderate cost | No brushes; high volume footprint inside chassis; higher cost | Solid-state, very long life; brittle ceramic mounting; highest cost |
| **Tactile feel** | Slow, muddy buzz; poor for short UI clicks | Crisp clicks & alerts when closed-loop driven | Indistinguishable from sharp mechanical button click | Ultra-crisp textures, multi-level solid-state buttons & trackpads |

#### Closed-Loop Auto-Resonance & Active Braking (LRA / Taptic Engine)

Because a spring–mass LRA has a steep high-$Q$ resonance peak ($f_r = \frac{1}{2\pi}\sqrt{k/m}$), driving it even 5–10 Hz off-resonance slashes vibration output dramatically—and $f_r$ drifts with temperature, mechanical aging, and hand grip damping! Dedicated haptic driver ICs such as the **Texas Instruments DRV2605 / DRV2605L** (`ti.com/lit/ds/symlink/drv2605l.pdf`) implement three closed-loop techniques:
1. **Back-EMF Auto-Resonance Tracking:** Samples back-EMF generated by the moving magnet during brief zero-crossing/decay windows every half-cycle, locking the drive frequency directly onto the true instantaneous mechanical resonance $f_r$.
2. **Startup Overdrive:** Applies a short over-voltage pulse to overcome static inertia and hit target acceleration in 1–2 cycles instead of ringing up slowly over 25–40 ms.
3. **Active Reverse-Phase Braking:** Without braking, a coin LRA rings for **>150 ms** after power stops (Precision Microdrives `C10-100`: 177 ms stop time!), smearing a "click" into a mushy buzz. Reversing drive polarity 180° out of phase absorbs kinetic energy electromagnetically, stopping the tungsten mass within **<10 ms**—the core physics behind Apple's Taptic Engine and Force Touch trackpad fake click.

---

### 18.6.2 Web Vibration API (`navigator.vibrate`) & Browser Status (2026)

On the open web, the **W3C Vibration API** ([`w3.org/TR/vibration/`](https://www.w3.org/TR/vibration/)) exposes a single method:

```javascript
// Single 30 ms pulse
navigator.vibrate?.(30);

// Pattern array: [vibrate, pause, vibrate, pause, vibrate] (ms)
navigator.vibrate?.([20, 40, 20]);

// Immediately cancel any running vibration
navigator.vibrate?.(0);
```

> **Critical 2026 Implementation Update:** Outdated references frequently state that both Chrome and Firefox for Android support `navigator.vibrate()`. Per the official **W3C Vibration API Implementation Report (May 2026)** ([`w3c.github.io/vibration/reports/implementation.html`](https://w3c.github.io/vibration/reports/implementation.html)) and Firefox 129 release notes, **Blink (Chromium) is now the *only* browser engine implementing it**:

| Browser Engine | Representative Browsers | Status (as of late 2026) | Key Notes |
| :--- | :--- | :--- | :--- |
| **Blink (Chromium)** | Chrome, Edge, Opera, Samsung Internet, Android WebView | **Supported (Android hardware only)** | Desktop builds expose the method and return `true` silently without vibrating. Pattern entries / durations are capped (e.g., max 10,000 ms in Chromium). |
| **Gecko** | Firefox Desktop & Firefox for Android | **REMOVED** | Android vibration was silently disabled in **Firefox 79** (July 2020, Bug 1653318) due to abuse; `Navigator.vibrate()` was **removed entirely in Firefox 129** (Aug 6, 2024, Bug 1900037; `dom.vibrator.enabled` defaults to `false`). |
| **WebKit** | Safari (iOS, iPadOS, macOS) & all iOS browsers | **Never supported** | Formal standards position: **Oppose** (WebKit #267, Nov 2023) citing abuse, power drain, and mismatch with iOS's discrete semantic haptics (`UIFeedbackGenerator` / Core Haptics). |

#### Runtime Restrictions & Limitations (Blink)
* **Sticky User Activation:** `navigator.vibrate()` fails and returns `false` unless the document has received user activation (`HasStickyUserActivation()`, enforced since Chrome 60). Calls on page load or unactivated timers are blocked.
* **Cross-Origin Iframe & Fenced Frame Ban:** Blocked from cross-origin iframes (`IsCrossOriginToNearestMainFrame()`, enforced since Chrome 55) and fenced frames to stop intrusive vibrating ads.
* **Page Visibility:** Automatically canceled when `document.hidden === true` (background tabs cannot vibrate).
* **No Amplitude or Frequency Control:** The spec accepts only millisecond durations. Calling `navigator.vibrate(10)` yields a crisp tap on a modern flagship LRA, but may **fail to spin up noticeably at all** on a budget phone's 40–87 ms ERM! Splitting pulses into rapid PWM-like bursts (`[10, 10, 10]`) only crudely approximates intensity on fast LRAs.
* **System Muting:** Silent mode, Do Not Disturb, Battery Saver, and OEM "Touch feedback" toggles suppress vibration while `navigator.vibrate()` still returns `true`. Always treat web haptics strictly as progressive enhancement.

#### Safari `<input type="checkbox" switch>` Native Haptic Control & the iOS 26.5 Patch

* **Safari 17.4 (March 2024):** WebKit introduced the non-standard HTML switch attribute [`<input type="checkbox" switch>`](https://webkit.org/blog/15063/webkit-features-in-safari-17-4/), rendering a native platform toggle control that degrades gracefully to a regular checkbox elsewhere.
* **Safari 18.0 on iOS (September 2024):** WebKit added **native Taptic Engine haptic feedback** when users toggle `<input type="checkbox" switch>` ([`webkit.org/blog/15865`](https://webkit.org/blog/15865/webkit-features-in-safari-18-0/)).
* **The Programmatic `.click()` Loophole & May 2026 Patch (iOS 26.5):** Between iOS 17.4/18 and iOS 26.4, third-party micro-libraries (e.g., `ios-haptics`, `web-haptics`) triggered arbitrary single Taptic clicks from JavaScript by mounting a hidden `<input type="checkbox" switch>` and calling `label.click()` programmatically inside event handlers. **In iOS 26.5 (May 2026), WebKit closed this loophole** by requiring a *genuine trusted user tap* directly on the switch or its `<label>`—scripted `.click()` calls are now silent.
  * *Engineering & Accessibility Warning:* While genuine toggle controls should happily use `<input type="checkbox" switch>` for native feel and haptics, avoid carelessly covering arbitrary `<button>` elements with invisible `<label>`/`switch` overlays, as naive overlays corrupt ARIA/VoiceOver checkbox semantics, leak rectangular hit boxes over rounded buttons, and can only ever produce one fixed system tick.

---

### 18.6.3 Audio–Haptic–Visual Perceptual Synchrony Windows

When combining tactile confirmation, UI sound effects, and visual state transitions, the human nervous system binds stimuli into a single unified event only within tight, **asymmetric** cross-modal temporal windows:

| Modality Pair / Task | Perceptual Synchrony Window / Guideline | Asymmetry & Key Notes | Source |
| :--- | :--- | :--- | :--- |
| **Active Audio–Haptic (voluntary tap/strike)** | **~18–31 ms** (mean **~24 ms**); up to **~42 ms** (drumming); trained musicians **~10 ms** | Humans detect **audio-before-haptic** asynchrony at *smaller* offsets than audio lagging haptic! | Adelstein et al. (2003); Levitin et al. (2000) |
| **Virtual Button — Unimodal Tactile** | **5 – 50 ms** | Tightest latency budget of the three channels | Kaaresoja, Brewster & Lantz (2014) / Kaaresoja (2016) |
| **Virtual Button — Unimodal Audio** | **20 – 70 ms** | Second tightest | Kaaresoja (2016) |
| **Virtual Button — Unimodal Visual** | **30 – 85 ms** | Most forgiving for *static button press* (contrast with 11 ms for direct dragging!) | Kaaresoja (2016) |
| **Virtual Button — Bimodal Tactile + Audio** | **Tactile ≤ 25 ms, Audio ≤ 100 ms** | Tactile *must* arrive promptly; audio can trail | Kaaresoja (2016) |
| **Virtual Button — Bimodal Visual + Tactile** | **Tactile ≤ 55 ms, Visual ≤ 100 ms** | Visual highlight can lag tactile click slightly without feeling broken | Kaaresoja (2016) |
| **Virtual Button — Bimodal Visual + Audio** | **Audio ≤ 70 ms, Visual ≤ 95 ms** | Slightly tighter audio bound than visual | Kaaresoja (2016) |
| **Passive Visual–Haptic** | SD **~15–38 ms** | Depends on whether motion is active/co-located vs. passive | Vogels (cited in InTechOpen, 2010) |
| **Audio–Visual Simultaneity** | **−50 ms (audio lead) to +35–100+ ms (audio lag)** | Ecological prior: light travels instantaneously while sound lags (~3 ms/meter), so PSS shifts toward audio delay (~35 ms in Altinsoy, 2003) | Altinsoy (2003); PubMed 19653763 |

> **Practical Synchrony Trap:** Issuing a 10 ms UI click sound and an `ERM` vibration at the *exact same millisecond* in software causes audio to reach the ear **30–77 ms before** the ERM finishes spinning up (40–87 ms)—violating the tight audio-lead threshold and making the interaction feel detached and "double-triggered." On platforms with low-level audio/haptic synchronization (e.g., Apple Core Haptics `CHHapticEvent` or Android `HapticGenerator` / hardware primitives), schedule audio onset against actuator *rise time*, not API invocation time.

---

## 18.7 Hardware-to-Software Quick Reference Checklist

| Physical-Layer Phenomenon | Symptom in `PointerEvent` / `TouchEvent` / `MotionEvent` | Gesture Engine / App Mitigation |
| :--- | :--- | :--- |
| **Self-cap ghost touches** | Phantom symmetric coordinates $(x_1, y_2)$ with ≥2 fingers (legacy panels) | Require mutual-cap or reject symmetric simultaneous landings |
| **4–5 mm pitch / watershed collapse** | Two close pinch fingers (<8–15 mm) abruptly drop one ID & snap centroid to midpoint | Clamp instantaneous pinch scale jump when `pointerCount` changes `2 → 1` |
| **Stationary re-baselining** | Long-held motionless finger unexpectedly fires `pointerup` / `pointercancel` after 5–30 s | Support latching toggles or handle graceful cancel on hold-to-record UIs |
| **Wake-on-palm negative delta** | First tap in a region right after lifting palm fails to register | Avoid destructive state changes on single wake touch |
| **Charger common-mode EMI** | High-frequency positional jitter & false multi-taps while plugged in on desk | Touch-slop deadzone; adaptive velocity smoothing (e.g., 1€ filter) |
| **Edge bezel blob truncation** | Drag stalls slightly short of pixel `0` / `width` or hooks near bezel | Generous edge-swipe activation margins; never assume exact `x === 0` |
| **Cross-frame tracking ID swap** | Fast-crossing fingers swap `pointerId` causing ~180° rotation spike | Guard two-finger `rotate` deltas with angular velocity clamp / unwrap |
| **Perceived input point parallax** | Taps cluster 1–3 mm "below" target center on angled thumbs | Inflate hit targets (≥44–48 dp); apply slight upward visual offset if appropriate |
| **Landing slap (compression)** | 1–5+ px drift in first ~15–40 ms of a stationary tap | Slop radius (~8–10 px CSS) before `pan` lock |
| **Lift-off peel** | 1–10+ px backward jump on final 1–3 samples before `up` → reverse fling! | Compute velocity via weighted least-squares window; discard/downweight final peel tick |
| **Pseudo-pressure (`amplitude`)** | Wide thumb reports 0.8, bony fingertip 0.2; iOS/USB-C Pencil always 0.5 | Never hardcode finger `pressure` thresholds; verify `pointerType === 'pen'` & variance |
| **Non-integer $f_s / f_d$ beat** | Periodic alternating small/large $\Delta y$ scroll steps (e.g., 100 Hz on 60 Hz) | Rely on OS VSYNC resampling for scroll; use `getCoalescedEvents()` only for ink geometry |
| **Apple Pencil (USB-C)** | `pointerType === 'pen'` with tilt & hover, but flat constant `pressure` | Feature-detect dynamic pressure variation rather than branching on `pointerType` alone |
| **Web Vibration API gaps** | Silent no-op on iOS Safari & removed in Firefox 129+ | Feature-test `'vibrate' in navigator`; keep UX fully functional without haptics; use genuine `<input type="checkbox" switch>` for toggles |

---

## 18.8 References

### Capacitive Sensing Physics, Stackups & Technologies
1. Barrett, G., & Omote, R. (2010). *Projected-Capacitive Touch Technology*. **Information Display**, 26(3), 16–21. DOI: `10.1002/j.2637-496X.2010.tb00229.x` — [http://large.stanford.edu/courses/2012/ph250/lee2/docs/art6.pdf](http://large.stanford.edu/courses/2012/ph250/lee2/docs/art6.pdf)
2. Walker, G. (2012). *A review of technologies for sensing contact location on the surface of a display*. **Journal of the Society for Information Display**, 20(8), 413–440. DOI: `10.1002/jsid.100` — [https://www.researchgate.net/publication/260724907_A_Review_of_Technologies_for_Sensing_Contact_Location_on_the_Surface_of_a_Display](https://www.researchgate.net/publication/260724907_A_Review_of_Technologies_for_Sensing_Contact_Location_on_the_Surface_of_a_Display)
3. Nam, H., Seol, K.-H., Lee, J., Cho, H., & Jung, S. W. (2021). *Review of Capacitive Touchscreen Technologies: Overview, Research Trends, and Machine Learning Approaches*. **Sensors (Basel)**, 21(14), 4776. DOI: `10.3390/s21144776` — [https://pmc.ncbi.nlm.nih.gov/articles/PMC8309784/](https://pmc.ncbi.nlm.nih.gov/articles/PMC8309784/)
4. Han, J. Y. (2005). *Low-Cost Multi-Touch Sensing Through Frustrated Total Internal Reflection*. **ACM UIST / SIGGRAPH 2005** — [https://www.semanticscholar.org/paper/Low-cost-multi-touch-sensing-through-frustrated-Han/ec3c968da983ebf45902d528854950d3d8782163](https://www.semanticscholar.org/paper/Low-cost-multi-touch-sensing-through-frustrated-Han/ec3c968da983ebf45902d528854950d3d8782163)
5. Microchip Technology. *QTAN0080: maXTouch Sensor Design Guide* — [https://www.microchip.com/content/dam/mchp/documents/HMID/ApplicationNotes/ApplicationNotes/QTAN0080%20maXTouch%20Sensor%20Design%20Guide.pdf](https://www.microchip.com/content/dam/mchp/documents/HMID/ApplicationNotes/ApplicationNotes/QTAN0080%20maXTouch%20Sensor%20Design%20Guide.pdf)
6. Triton Store (2025). *Types of Touchscreens* (ITO, AgNW, resistive & PCAP overview) — [https://tritonstore.com.au/types-of-touchscreens/](https://tritonstore.com.au/types-of-touchscreens/)
7. Orient Display (2025). *What Is In-Cell Touch Display Technology* — [https://orientdisplay.com/what-is-in-cell-technology/](https://orientdisplay.com/what-is-in-cell-technology/)
8. *Advances in Projected Capacitive Touch Panels* (2025). **Metallurgy and Materials Data** — [https://metall-mater-data.com/index.php/home/article/view/60](https://metall-mater-data.com/index.php/home/article/view/60)

### Touch IC DSP, Firmware, Noise, Kernel & HID Specs
9. Infineon / Cypress Semiconductor. *AN85951: PSOC 4 and PSOC 6 MCU CAPSENSE Design Guide* — [https://documentation.infineon.com/psoc6/docs/epf1667481159393](https://documentation.infineon.com/psoc6/docs/epf1667481159393)
10. Infineon Technologies (2025). *AN234185: PSOC 4 CAPSENSE Touchpad Design Guide* — [https://www.infineon.com/assets/row/public/documents/30/42/infineon-an234185-psoc-4-capsense-touchpad-design-guide-applicationnotes-en.pdf](https://www.infineon.com/assets/row/public/documents/30/42/infineon-an234185-psoc-4-capsense-touchpad-design-guide-applicationnotes-en.pdf)
11. Texas Instruments. *CapTIvate Technology Guide: Design Guide* — [https://software-dl.ti.com/msp430/msp430_public_sw/mcu/msp430/CapTIvate_Design_Center/1_83_00_08/exports/docs/users_guide/html/CapTIvate_Technology_Guide_html/markdown/ch_design_guide.html](https://software-dl.ti.com/msp430/msp430_public_sw/mcu/msp430/CapTIvate_Design_Center/1_83_00_08/exports/docs/users_guide/html/CapTIvate_Technology_Guide_html/markdown/ch_design_guide.html)
12. EE Times (2012). *The basics of waterproofing capacitive touchscreens* — [https://www.eetimes.com/the-basics-of-waterproofing-capacitive-touchscreens/](https://www.eetimes.com/the-basics-of-waterproofing-capacitive-touchscreens/)
13. *US20180011596A1: Water rejection for capacitive touch screen* (hybrid self + mutual capacitance) — [https://patents.google.com/patent/US20180011596A1/en](https://patents.google.com/patent/US20180011596A1/en)
14. Wang, K., et al. (2024). *Analyzing and Defending GhostTouch Attack Against Capacitive Touchscreens*. **IEEE Transactions on Dependable and Secure Computing** — [https://www.computer.org/csdl/journal/tq/2024/05/10388405/1TCu7uGOkDK](https://www.computer.org/csdl/journal/tq/2024/05/10388405/1TCu7uGOkDK)
15. Kornilov, A. S., & Safonov, I. V. (2018). *An Overview of Watershed Algorithm Implementations in Open Source Libraries*. **Journal of Imaging**, 4(10), 123 — [https://www.mdpi.com/2313-433x/4/10/123](https://www.mdpi.com/2313-433x/4/10/123)
16. Holz, C., & Baudisch, P. (2010). *The Generalized Perceived Input Point Model and How to Double Touch Accuracy by Extracting Fingerprints*. **ACM CHI 2010** — [https://www.christianholz.net/2010-chi10-holz-baudisch-the_generalized_perceived_input_point_model_and_how_to_double_touch_accuracy_by_extracting_fingerprints.pdf](https://www.christianholz.net/2010-chi10-holz-baudisch-the_generalized_perceived_input_point_model_and_how_to_double_touch_accuracy_by_extracting_fingerprints.pdf)
17. Holz, C., & Baudisch, P. (2011). *Understanding Touch*. **ACM CHI 2011** — [https://static.siplab.org/papers/chi2011-understanding_touch.pdf](https://static.siplab.org/papers/chi2011-understanding_touch.pdf)
18. Linux Kernel Documentation. *Multi-touch (MT) Protocol* — [https://docs.kernel.org/input/multi-touch-protocol.html](https://docs.kernel.org/input/multi-touch-protocol.html) & `include/uapi/linux/input.h` (`MT_TOOL_PALM = 0x02`) — [https://github.com/torvalds/linux/blob/master/include/uapi/linux/input.h](https://github.com/torvalds/linux/blob/master/include/uapi/linux/input.h)
19. Microsoft Learn. *Supporting Usages in Digitizer Report Descriptors* — [https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/supporting-usages-in-digitizer-report-descriptors](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/supporting-usages-in-digitizer-report-descriptors) & *Required HID Top-Level Collections (Touchscreen)* — [https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchscreen-required-hid-top-level-collections](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchscreen-required-hid-top-level-collections)
20. Android Open Source Project (AOSP). *Touch devices (Input configuration & calibration)* — [https://source.android.com/docs/core/interaction/input/touch-devices](https://source.android.com/docs/core/interaction/input/touch-devices)

### Force & Pressure Sensing Hardware
21. iFixit (2015). *iPhone 6s Display Teardown* — [https://www.ifixit.com/Teardown/iPhone+6s+Display+Teardown/49951](https://www.ifixit.com/Teardown/iPhone+6s+Display+Teardown/49951), summary — [https://www.ifixit.com/News/7444/iphone-6s-display-teardown](https://www.ifixit.com/News/7444/iphone-6s-display-teardown), & Apple Developer Documentation, *UITouch.maximumPossibleForce* — [https://developer.apple.com/documentation/uikit/uitouch/maximumpossibleforce](https://developer.apple.com/documentation/uikit/uitouch/maximumpossibleforce)
22. MDN Web Docs. *PointerEvent: pressure property* — [https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/pressure](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/pressure)
23. Tung, Y.-C., & Shin, K. G. (2016). *ForcePhone: Software Lets Smartphones Sense Touch Force*. **IEEE Pervasive Computing / MobiSys 2016** — [https://yctung.github.io/files/publication/pervasive16-forcephone.pdf](https://yctung.github.io/files/publication/pervasive16-forcephone.pdf)
24. Sun, K., Zhao, T., Wang, W., & Xie, L. (2018). *VSkin: Sensing Touch Gestures on Surfaces of Mobile Devices Using Acoustic Signals*. **ACM MobiCom 2018** — [https://samsonsjarkal.github.io/KeSun/files/mobicom18_vskin.pdf](https://samsonsjarkal.github.io/KeSun/files/mobicom18_vskin.pdf)
25. Quinn, P. (2019). *Estimating Touch Force with Barometric Pressure Sensors*. **ACM CHI 2019**, pp. 1–7 — [https://research.google/pubs/estimating-touch-force-with-barometric-pressure-sensors/](https://research.google/pubs/estimating-touch-force-with-barometric-pressure-sensors/)
26. *Smartphone barometer can hear, and sense finger taps* (2026). **PMC12819426** — [https://pmc.ncbi.nlm.nih.gov/articles/PMC12819426/](https://pmc.ncbi.nlm.nih.gov/articles/PMC12819426/)

### Active Stylus Protocols
27. Universal Stylus Initiative — [https://universalstylus.org/](https://universalstylus.org/) & Business Wire (2022), *The Universal Stylus Initiative Releases Version 2.0 Of Its Popular Active Stylus Specification* — [https://www.businesswire.com/news/home/20220228005883/en/The-Universal-Stylus-Initiative-Releases-Version-2.0-Of-Its-Popular-Active-Stylus-Specification](https://www.businesswire.com/news/home/20220228005883/en/The-Universal-Stylus-Initiative-Releases-Version-2.0-Of-Its-Popular-Active-Stylus-Specification)
28. Business Wire (2023). *Google and Amazon Release Tablets Supporting USI 2.0 Stylus* — [https://www.businesswire.com/news/home/20230620326110/en/Google-and-Amazon-Release-Tablets-Supporting-USI-2.0-Stylus](https://www.businesswire.com/news/home/20230620326110/en/Google-and-Amazon-Release-Tablets-Supporting-USI-2.0-Stylus)
29. NFC Forum (2022). *NFC Forum Wireless Charging Included In Active Stylus Specification (USI 2.0)* — [https://nfc-forum.org/news/2022-02-nfc-forum-wireless-charging-included-in-active-stylus-specification/](https://nfc-forum.org/news/2022-02-nfc-forum-wireless-charging-included-in-active-stylus-specification/)
30. Wikipedia. *Universal Stylus Initiative* — [https://en.wikipedia.org/wiki/Universal_Stylus_Initiative](https://en.wikipedia.org/wiki/Universal_Stylus_Initiative)
31. Wikipedia. *Microsoft pen protocol* — [https://en.wikipedia.org/wiki/Microsoft_pen_protocol](https://en.wikipedia.org/wiki/Microsoft_pen_protocol)
32. Microsoft Windows Devices Blog (2021). *Introducing new Surface products, built for Windows 11* (Surface Slim Pen 2 & G6 processor) — [https://blogs.windows.com/devices/2021/09/22/introducing-new-surface-products-built-for-windows-11/](https://blogs.windows.com/devices/2021/09/22/introducing-new-surface-products-built-for-windows-11/)
33. Apple Newsroom (2024). *Apple unveils stunning new iPad Pro with M4 chip and Apple Pencil Pro* — [https://www.apple.com/newsroom/2024/05/apple-unveils-stunning-new-ipad-pro-with-m4-chip-and-apple-pencil-pro/](https://www.apple.com/newsroom/2024/05/apple-unveils-stunning-new-ipad-pro-with-m4-chip-and-apple-pencil-pro/)
34. Apple Support Tech Specs: *Apple Pencil (1st gen)* — [https://support.apple.com/en-us/111920](https://support.apple.com/en-us/111920), *Apple Pencil (2nd gen)* — [https://support.apple.com/en-us/111889](https://support.apple.com/en-us/111889), *Apple Pencil (USB-C)* — [https://support.apple.com/en-ph/121318](https://support.apple.com/en-ph/121318), & *Apple Pencil Pro* — [https://support.apple.com/en-us/120123](https://support.apple.com/en-us/120123)
35. Apple Developer Documentation. *UITouch.rollAngle* — [https://developer.apple.com/documentation/uikit/uitouch/rollangle](https://developer.apple.com/documentation/uikit/uitouch/rollangle) & *iOS Device Compatibility Reference: Displays (240 Hz Apple Pencil sample rate)* — [https://developer.apple.com/library/archive/documentation/DeviceInformation/Reference/iOSDeviceCompatibility/Displays/Displays.html](https://developer.apple.com/library/archive/documentation/DeviceInformation/Reference/iOSDeviceCompatibility/Displays/Displays.html)
36. Apple Developer News (2022). *Spotlight on: Apple Pencil hover (12 mm)* — [https://developer.apple.com/news/?id=23ksaoks](https://developer.apple.com/news/?id=23ksaoks)
37. MDN Web Docs. *PointerEvent: twist property* — [https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/twist](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/twist)
38. Wikipedia. *S Pen* — [https://en.wikipedia.org/wiki/S_Pen](https://en.wikipedia.org/wiki/S_Pen) & *Active pen* — [https://en.wikipedia.org/wiki/Active_pen](https://en.wikipedia.org/wiki/Active_pen)

### Touch-to-Photon Latency, Resampling & Measurement
39. Ng, A., Lepinski, J., Wigdor, D., Sanders, S., & Dietz, P. H. (2012). *Designing for Low-Latency Direct-Touch Input*. **ACM UIST 2012**, pp. 453–464 — [https://www.researchgate.net/publication/262270739_Designing_for_Low_Latency_Direct-Touch_Input](https://www.researchgate.net/publication/262270739_Designing_for_Low_Latency_Direct-Touch_Input)
40. Deber, J., Jota, R., Forlines, C., & Wigdor, D. (2015). *How Much Faster is Fast Enough?: User Perception of Latency & Latency Improvements in Direct and Indirect Touch*. **ACM CHI 2015**, pp. 1827–1836 — [https://www.tactuallabs.com/papers/howMuchFasterIsFastEnoughCHI15.pdf](https://www.tactuallabs.com/papers/howMuchFasterIsFastEnoughCHI15.pdf)
41. Google. *WALT Latency Timer (Open-Source Hardware & Software)* — [https://github.com/google/walt](https://github.com/google/walt)
42. Android Open Source Project. *`libs/input/InputTransport.cpp` (`RESAMPLE_LATENCY = 5ms`)* — [https://android.googlesource.com/platform/frameworks/native/+/fad6ef537b/libs/input/InputTransport.cpp](https://android.googlesource.com/platform/frameworks/native/+/fad6ef537b/libs/input/InputTransport.cpp)
43. Android Developers (2022). *Stylus Low Latency (`GLFrontBufferedRenderer` & Kalman Motion Prediction)* — [https://medium.com/androiddevelopers/stylus-low-latency-d4a140a9c982](https://medium.com/androiddevelopers/stylus-low-latency-d4a140a9c982) & *Advanced stylus features* — [https://developer.android.com/develop/ui/views/touch-and-input/stylus-input/advanced-stylus-features](https://developer.android.com/develop/ui/views/touch-and-input/stylus-input/advanced-stylus-features)
44. Apple Newsroom (2019). *The new iPadOS powers unique experiences designed for iPad (9 ms Apple Pencil latency)* — [https://www.apple.com/newsroom/2019/06/the-new-ipados-powers-unique-experiences-designed-for-ipad/](https://www.apple.com/newsroom/2019/06/the-new-ipados-powers-unique-experiences-designed-for-ipad/)
45. Microsoft Learn. *Touchscreen HLK Tests (Down & Panning Latency)* — [https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchscreen-tests](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/touchscreen-tests)

### Haptics, Web Vibration API & Perceptual Synchrony
46. Texas Instruments. *DRV2605L Haptic Driver for LRA and ERM Datasheet* — [https://www.ti.com/lit/ds/symlink/drv2605l.pdf](https://www.ti.com/lit/ds/symlink/drv2605l.pdf) & *Haptic Energy Consumption (SLOA194)* — [https://www.ti.com/lit/pdf/sloa194](https://www.ti.com/lit/pdf/sloa194)
47. Precision Microdrives. *10 mm ERM (`310-103-004`)* — [https://precisionmicrodrives.com/product/310-103-004-10mm-vibration-motor-3mm-type](https://precisionmicrodrives.com/product/310-103-004-10mm-vibration-motor-3mm-type), *10 mm Coin LRA (`C10-100`)* — [https://www.precisionmicrodrives.com/products/fb7e332c-199f-4922-ac22-857688f22351/c10-100-10mm-coin-lra](https://www.precisionmicrodrives.com/products/fb7e332c-199f-4922-ac22-857688f22351/c10-100-10mm-coin-lra), & *Linear Resonant Actuators Overview* — [https://www.precisionmicrodrives.com/linear-resonant-actuators-lras](https://www.precisionmicrodrives.com/linear-resonant-actuators-lras)
48. TDK. *Application Note for Integrating PiezoHapt Actuators* — [https://product.tdk.cn/zh/system/files?file=dam/doc/product/sw_piezo/haptic/piezohapt/application_note/application_note_piezohapt_en.pdf](https://product.tdk.cn/zh/system/files?file=dam/doc/product/sw_piezo/haptic/piezohapt/application_note/application_note_piezohapt_en.pdf)
49. Boréas Technologies (2026). *Piezo vs LRA vs ERM: How to Choose a Haptic Actuator* — [https://pages.boreas.ca/blog/piezo-haptics/haptic-actuators-how-lra-and-erm-stack-up-with-piezo-actuators](https://pages.boreas.ca/blog/piezo-haptics/haptic-actuators-how-lra-and-erm-stack-up-with-piezo-actuators)
50. W3C. *Vibration API Specification* — [https://www.w3.org/TR/vibration/](https://www.w3.org/TR/vibration/) & *Vibration API Implementation Report (May 2026)* — [https://w3c.github.io/vibration/reports/implementation.html](https://w3c.github.io/vibration/reports/implementation.html)
51. MDN Web Docs. *Navigator: vibrate() method* — [https://developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate) & *Firefox 129 Release Notes for Developers* — [https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/129](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/129)
52. WebKit Blog. *WebKit Features in Safari 17.4* (`<input type="checkbox" switch>`) — [https://webkit.org/blog/15063/webkit-features-in-safari-17-4/](https://webkit.org/blog/15063/webkit-features-in-safari-17-4/), *WebKit Features in Safari 18.0* (iOS switch haptics) — [https://webkit.org/blog/15865/webkit-features-in-safari-18-0/](https://webkit.org/blog/15865/webkit-features-in-safari-18-0/), & *WebKit Features for Safari 26.5* — [https://webkit.org/blog/17938/webkit-features-for-safari-26-5/](https://webkit.org/blog/17938/webkit-features-for-safari-26-5/)
53. Flarum Framework Issue #4694 & `lochie/web-haptics` Issue #41 (2026). *iOS 26.5 patch blocking programmatic `.click()` switch haptics* — [https://github.com/flarum/framework/issues/4694](https://github.com/flarum/framework/issues/4694) & [https://github.com/lochie/web-haptics/issues/41](https://github.com/lochie/web-haptics/issues/41)
54. Kaaresoja, T. (2016). *Latency Guidelines for Touchscreen Virtual Button Feedback* (PhD Thesis, University of Glasgow; incl. Kaaresoja, Brewster & Lantz 2014) — [https://theses.gla.ac.uk/7075/1/2016kaaresojaphd.pdf](https://theses.gla.ac.uk/7075/1/2016kaaresojaphd.pdf)
55. Jack, R. H., Mehrabi, A., Stockman, T., & McPherson, A. (2018). *Action-Sound Latency and the Perceived Quality of Digital Musical Instruments* (reviewing Adelstein et al., 2003 & Levitin et al., 2000). **Music Perception**, 36(1), 109–128 — [https://online.ucpress.edu/mp/article/36/1/109/92063/Action-sound-Latency-and-the-Perceived-Quality-of](https://online.ucpress.edu/mp/article/36/1/109/92063/Action-sound-Latency-and-the-Perceived-Quality-of)
56. Altinsoy, M. E. (2003). *Perceptual Aspects of Auditory-Tactile Asynchrony* — [https://tu-dresden.de/ing/elektrotechnik/ias/aha/ressourcen/dateien/professur/publikationen/Altinsoy2003_-_Perceptual_aspects_of_auditory-tactile_asynchrony.pdf](https://tu-dresden.de/ing/elektrotechnik/ias/aha/ressourcen/dateien/professur/publikationen/Altinsoy2003_-_Perceptual_aspects_of_auditory-tactile_asynchrony.pdf)

---

**Navigation:** *(Start of book)* | [Master Index](../README.md) | [Ch. 02: Mathematical Foundations, Signal Processing & Physics →](02_math_algorithms_signal_processing.md)
