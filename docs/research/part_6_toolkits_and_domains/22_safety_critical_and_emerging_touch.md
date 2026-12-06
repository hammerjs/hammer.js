<!-- Part 6 · UI Toolkits & Specialized Domains | Chapter 22 | Internal Section Prefix: §22 -->
> **Part 6 · UI Toolkits & Specialized Domains · Chapter 22** *(Internal section prefix: `§22`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 22 — Specialized, Safety-Critical & Emerging Touch Modalities

Consumer smartphone touchscreens operate under remarkably forgiving assumptions: a stationary or walking user, bare dry skin, unobstructed visual attention, thin cover glass (~0.5–0.8 mm), benign electromagnetic environments, single-user ownership, and low consequence of an accidental tap. Move a projected-capacitive (PCAP) or optical touch surface into a moving automobile, a turbulent flight deck, a blood- and saline-splashed operating room, a sidewalk ticketing terminal exposed to vandalism and blind non-visual users, a 40-inch collaborative tabletop, or a folding ultra-thin glass (UTG) chassis, and **nearly every consumer heuristic fails**.

In safety-critical domains, flat touchscreens remove two human-factors safeguards that mechanical switchgear provides for free:

1. **Eyes-free tactile landmarks** (muscle memory, distinct knob/switch geometries, guard covers, detents, and travel resistance that confirm identity *before* actuation).
2. **Mechanical force thresholds** that reject vibration, unintentional brush contact, electromagnetic transients, and conductive liquid films.

> [!CAUTION]
> **Historical Cautionary Benchmark — USS *John S. McCain* (DDG-56), August 21, 2017:** On approach to the Singapore Strait, the *Arleigh Burke*-class destroyer collided with the merchant tanker *Alnic MC*, killing 10 sailors and injuring 48. The National Transportation Safety Board (NTSB) Marine Accident Report [`NTSB/MAR-19/01`](https://www.ntsb.gov/investigations/accidentreports/reports/mar1901.pdf) concluded that the ship's touchscreen-based Integrated Bridge and Navigation System (IBNS) helm/throttle interface increased operational complexity and contributed directly to loss of situational awareness—most critically when operators inadvertently split ("unganged") port and starboard thrust controls across touch panels while believing both shafts were decelerating. In August 2019, following the investigation ([NTSB Press Release](https://www.ntsb.gov/news/press-releases/Pages/NR20190805.aspx)), the U.S. Navy moved to revert affected destroyers from touchscreen steering/throttle consoles back to physical throttles and helm controls.

### Cross-Domain Engineering Quick-Reference Matrix

| Domain | Primary Hazards & Disturbances | Governing Standards / Guidelines | Minimum Target Size (Typical) | Permitted Gesture Vocabulary | Mandatory Non-Touch / Redundant Input |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Consumer Smartphone** *(baseline)* | One-handed thumb reach, pocket mistouches, light rain | WCAG 2.2, Apple HIG (44 pt), Material (48 dp) | 48 × 48 dp (~7–9 mm) | Full: tap, double-tap, long-press, drag, pinch, rotate, multi-finger | Volume/power buttons; OS screen reader |
| **Automotive IVI** *(in motion)* | Visual-manual driver distraction, road vibration, sun glare | NHTSA Phase 1 (`78 FR 24818`), Euro NCAP 2026, AAOS UXRE, CarPlay HIG | **76 × 76 dp** (AAOS, 2.51× phone area); ≥ 44 pt (CarPlay) | Tap, simple scroll/swipe; *per se* lockouts for keyboard, video, long lists | 5 Euro NCAP physical controls; rotary knob / steering-wheel buttons; voice |
| **Aviation Flight Deck** | Turbulence (1–30 Hz), glare, gloves, G-loads, high consequence of error | FAA AC 20-175 / AC 20-175A, AC 25-11B, 14 CFR / CS 25.1302, RTCA DO-257, MIL-STD-1472H | **15–19+ mm** (0.6–0.75 in); min 15 mm (MIL-STD-1472H), 19–20 mm preferred under turbulence | Touch-on-release (lift-off), guarded 2-step ("touch → confirm"), stabilized multi-touch (G3000 PRIME) | Physical bezel rests, flight controls, throttles, CCDs, physical standby/primary switchgear |
| **Medical / Clinical** | Double surgical gloves, saline/blood/IPA films, electrosurgery/MRI/RF, defibrillators | IEC 60601-1-2 Ed. 4.1 (`+AMD1:2020`), AIM 7351731 Rev. 3.00, IEC 60601-2-4, IEC 62366-1 Ed. 1.1 | Context-dependent (human-factors validated via ≥ 15 users/group) | Tap, press-and-hold (cleaning-mode unlock), guarded parameter confirm | Hard alarm silence, emergency stop / physical defibrillator charge & shock keys |
| **Industrial / Cleanroom** | Thick butyl/leather/welding gloves (up to ~5–6 mm), oil, water jets, ESD | IEC 61000-4 series, IEC 62262 (IK), ISO 13850 (E-stop), IP65–IP69K | Enlarged for gloved finger pad (typically ≥ 16–25 mm) | Single-touch tap, basic dual-touch (reduced contact count under thick gloves) | Hardwired E-stop (never touch-only), physical dead-man / jog switches |
| **Public Kiosk / ATM / POS** | Vandalism, thick glass parallax, blind/wheelchair access, PIN shoulder-surfing | ADA 2010 (`§308`, `§309`, `§707`), Rev. Sec. 508 (`§402`, `§407`), ACAA `14 CFR § 382.57`, EAA (`2019/882`), EN 301 549, PCI MPoC | Enlarged for oblique parallax & motor reach; ≥ 3/16 in (4.8 mm) text | Tap; non-visual audio-guided keypad or PCI accessible multi-tap/swipe PIN entry | Tactile 12-key pad (`5` nib) + raised function symbols, headset jack, TTS, Braille |
| **Large Tabletop / IWB** | 20–80+ simultaneous contacts, forearms/elbows, sleeves, 360° user angles | TUIO 1.1 & TUIO 2.0 (OSC/UDP port 3333) | Application- & posture-dependent; orientation-aware handles | Multi-user multi-touch, whole-hand blobs, fiducial/byte tags, hover (`press < 0`) | Physical tangibles (tokens/fiducials), active/passive styli |

---

## 22.1 Automotive In-Vehicle Infotainment (IVI) Touchscreens

Modern automotive cockpits concentrate navigation, media, communications, HVAC, and advanced driver-assistance settings onto center-stack and pillar-to-pillar touchscreens. Unlike desktop or mobile usability—where the objective is maximizing engagement or throughput—automotive HMI engineering optimizes **interruptibility** and **minimum eyes-off-road time**. At 100 km/h (62 mph), a vehicle covers **27.8 meters every second**; a single 2.0-second glance spans 55.6 meters (more than half a football field) traveled blind.

### 22.1.1 NHTSA Visual-Manual Driver Distraction Guidelines (Phase 1, 2013)

The U.S. National Highway Traffic Safety Administration (NHTSA) published its Phase 1 *Visual-Manual Driver Distraction Guidelines for In-Vehicle Electronic Devices* on **April 26, 2013** (**78 FR 24818–24890**, Docket No. `NHTSA-2010-0053`, Document No. `2013-09883`; following the initial proposed notice published February 24, 2012, `2012-4017`) ([Federal Register Final Notice](https://www.federalregister.gov/documents/2013/04/26/2013-09883/visual-manual-nhtsa-driver-distraction-guidelines-for-in-vehicle-electronic-devices); [GovInfo](https://www.govinfo.gov/app/details/FR-2013-04-26/2013-09883); [2012 Proposed Notice](https://www.federalregister.gov/documents/2012/02/24/2012-4017/visual-manual-nhtsa-driver-distraction-guidelines-for-in-vehicle-electronic-devices)).

* **Legal Status & Scope:** Nonbinding, voluntary guidelines covering integrated original-equipment (OE) electronic devices operated by the driver via visual-manual means (Phase 1 of NHTSA's three-phase distraction program). Evaluates three distraction vectors—**visual**, **manual**, and **cognitive**—and recommends one-handed operation plus constrained downward viewing angles.
* **Eye-Glance Acceptance Criteria:** Any non-driving visual-manual secondary task permitted while the vehicle is in motion must satisfy all three thresholds during driving-simulator or test-track evaluation:
  * **Single-glance duration ceiling:** **≤ 2.0 s** for at least **85%** of eye glances away from the forward roadway.
  * **Mean glance duration:** **≤ 2.0 s** across the task.
  * **Total Eyes-Off-Road Time (TEORT):** **≤ 12.0 s** cumulative sum of off-road glances to complete the entire task.
* **Official Test Protocol & Early-Stop Rule** ([NHTSA Test Procedures Report, DOT](https://rosap.ntl.bts.gov/view/dot/41935/dot_41935_DS1.pdf)):
  * **Sample size:** **24 licensed-driver participants**, evenly stratified into four age brackets (**6 participants each** in ages 18–24, 25–39, 40–54, and 55+), balanced **12 male / 12 female** (3 male, 3 female per age band).
  * **Pass/fail cutoff:** Testing stops early as a failure once **4 participants fail** the eye-glance criteria (equivalently, **≥ 21 of 24 participants must pass**).
  * **Error handling:** Participants committing task errors on **≥ 3 of 5 trials** are replaced (with original data retained in the record). If an evaluated task incurs an aggregate **> 50% error rate across all trials**, it is classified as an *"unreasonably difficult task"* and recommended for lock-out while driving.
* **Visual Occlusion Test Alternative:** Uses electronically shuttered goggles with **< 20 ms** open/close transition times alternating between **1.5 s viewing (shutter open)** and **1.5 s occlusion (shutter closed)**. While the 2012 proposed notice floated a 9.0 s cumulative Total Shutter Open Time (TSOT) limit, the final 2013 guideline aligned TSOT against the **12.0 s** TEORT criterion to assess whether a task is cleanly chunkable into short glances.
* ***Per Se* Lock-Outs While Driving:** Regardless of glance-test results, NHTSA recommends unconditionally locking out the following interactions whenever the vehicle is not in Park (or moving above threshold):
  * Displaying non-driving **video images** (dynamic navigation maps are addressed separately).
  * **Manual text entry** (on-screen keyboards for messaging, browsing, or destination typing).
  * **Automatically scrolling text**.
  * Displaying **graphical or photographic images** unrelated to driving.
  * Displaying **text to be read** (e.g., books, web pages, SMS/email bodies, lengthy lists).

### 22.1.2 Euro NCAP 2026 Physical-Control Protocol (Verified Against Oct 2026 Testing)

Effective **January 2026**, the European New Car Assessment Programme (Euro NCAP) deployed its most extensive protocol overhaul in over a decade ([Euro NCAP 2026 Protocol Announcement](https://www.euroncap.com/press-media/euro-ncap-announces-2026-protocol-changes-to-tackle-modern-driving-risks/); [ETSC Summary](https://etsc.eu/euro-ncap-new-2026-protocols-target-distraction-impairment-and-speeding/)). Assessment is organized into **four Stages of Safety**, each scored out of 100 points (expressed as a percentage):

1. **Safe Driving** (incorporating HMI physical controls and continuous eye-/head-tracking Driver State Monitoring [DSM])
2. **Crash Avoidance**
3. **Crash Protection**
4. **Post-Crash Safety**

Under *Safe Driving*, Euro NCAP scores whether **five essential driving functions** remain accessible via dedicated, direct physical input devices (stalks, buttons, switches, or pads) rather than buried inside touchscreen submenus:

1. **Turn indicators** (direction signals)
2. **Windscreen wipers and washer**
3. **Hazard warning lights**
4. **Horn**
5. **eCall / SOS emergency call button**

> [!IMPORTANT]
> **Fact-Check vs. Viral Headlines — Does Missing Physical Buttons Automatically Block a 5-Star Rating?**
> **No.** Widely circulated 2024–2025 commentary claimed cars *could not* earn 5 Euro NCAP stars in 2026 without physical controls for all five functions. Official testing results published by Euro NCAP on **October 12, 2026** ([Euro NCAP Oct 2026 Release](https://www.euroncap.com/press-media/buttons-are-back-for-basic-functions-euro-ncap-confirms-in-testing/)) clarify that missing physical controls *penalize points inside the Safe Driving HMI assessment*, rather than imposing a hard star-rating veto. Notably, the touchscreen-heavy **XPENG X9** scored just **20%** on primary driving controls yet **still earned an overall 5-star rating** by compensating with strong Crash Avoidance and Post-Crash Safety scores.

**Empirical Euro NCAP October 2026 Control-Assessment Scores:**

| Vehicle Model | Primary / HMI Control Score | Overall Star Context / Notes |
| :--- | :---: | :--- |
| **BMW iX3** | **100%** | Full marks for physical control implementation |
| **Audi Q7** | **90%** *(overall HMI)* | **100%** essential driving tasks; **80%** comfort/infotainment — **5 stars** |
| **CUPRA Raval** | **80%** | Strong physical control retention |
| **GEELY E2** | **80%** | Strong physical control retention |
| **Kia EV2** | *Strong physical score* | Earned **5 stars** with high physical control marks |
| **XPENG X9** | **20%** | Touchscreen-heavy primary controls — **still earned 5 stars overall** |
| **ZEEKR 7GT** | **20%** | Heavy touchscreen reliance for essential tasks |
| **AION UT** | **20%** | Heavy touchscreen reliance for essential tasks |
| **Leapmotor B05** | **0%** | Zero points awarded for primary physical control ergonomics |

### 22.1.3 Android Automotive OS (AAOS) & Android Auto

Google's automotive design system enforces drastically larger hit targets, stricter spacing, deterministic driving-state lockouts via the **UX Restrictions Engine (UXRE)**, and first-class rotary focus traversal ([AAOS Sizing Guide](https://developers.google.com/cars/design/automotive-os/design-system/sizing); [Android Auto Sizing Guide](https://developers.google.com/cars/design/android-auto/design-system/sizing); [AAOS Custom Screen Guidelines](https://developers.google.com/cars/design/automotive-os/apps/media/guidelines-custom-screens)).

#### Touch Target Geometry & Visual Hierarchy
* **Minimum touch target:** **`76 × 76 dp`** (5,776 dp²) compared to Android phone baseline **`48 × 48 dp`** (2,304 dp²) — an area increase of **2.51×** (`5776 / 2304 = 2.5069`) to compensate for arm extension, peripheral targeting, and chassis vibration.
* **Non-overlapping & co-planar:** Touch targets must never overlap, and sibling controls should occupy the same z-layer/elevation so rotary focus order remains predictable.
* **Icon sizing (centered inside the ≥ 76 × 76 dp hit region):**
  * Primary icons: **`44 × 44 dp`**
  * Secondary icons: **`36 × 36 dp`**
  * Tertiary icons: **`24 × 24 dp`**
* **Custom screen constraints:** Minimum **24 dp** spacing between adjacent touch targets; primary text **≥ 32 dp**; secondary text **≥ 24 dp**; color contrast **≥ 4.5:1**; recommended maximum string length **120 characters**.

#### UX Restrictions Engine (`CarUxRestrictionsManager` / `CarUxRestrictions`)

AAOS derives real-time driving state from Vehicle Hardware Abstraction Layer (VHAL) properties—specifically `PERF_VEHICLE_SPEED`, `GEAR_SELECTION`, and `PARKING_BRAKE_ON`—mapping them into three discrete states: `DRIVING_STATE_PARKED`, `DRIVING_STATE_IDLING`, and `DRIVING_STATE_MOVING` ([AOSP Car UXR Architecture](https://source.android.com/docs/automotive/driver_distraction/car_uxr); [Consuming UX Restrictions](https://source.android.com/docs/automotive/driver_distraction/consume); [`CarUxRestrictions` API Reference](https://developer.android.com/reference/android/car/drivingstate/CarUxRestrictions)).

Key architectural rules:
* **Per-display mapping:** Restrictions can be scoped per physical display via `physicalPort`, allowing independent passenger screens to remain unrestricted while the driver's display locks down.
* **Named restriction modes:** OEMs switch policy profiles dynamically via `setRestrictionMode(String)` (e.g., `baseline`, `passenger`, `teen`).
* **Fail-safe behavior:** Updated UXR XML/JSON configurations reload **only on system restart while Parked**. If a configuration is missing or malformed, AAOS fails safe to `UX_RESTRICTIONS_FULLY_RESTRICTED` (`511`).
* **Query methods:** `isRequiresDistractionOptimization()`, `getActiveRestrictions()`, `getMaxContentDepth()`, `getMaxCumulativeContentItems()`, and `getMaxRestrictedStringLength()`.

| Constant (`android.car.drivingstate.CarUxRestrictions`) | Decimal | Hex Bitmask | Behavioral Effect |
| :--- | :---: | :---: | :--- |
| `UX_RESTRICTIONS_BASELINE` | `0` | `0x00000000` | No driving restrictions active (typically Parked) |
| `UX_RESTRICTIONS_NO_DIALPAD` | `1` | `0x00000001` | Disable numeric dialpad for initiating calls |
| `UX_RESTRICTIONS_NO_FILTERING` | `2` | `0x00000002` | Disable text/list filtering and search input |
| `UX_RESTRICTIONS_LIMIT_STRING_LENGTH` | `4` | `0x00000004` | Truncate text strings to `getMaxRestrictedStringLength()` |
| `UX_RESTRICTIONS_NO_KEYBOARD` | `8` | `0x00000008` | Lock out all soft keyboard / text-entry UI |
| `UX_RESTRICTIONS_NO_VIDEO` | `16` | `0x00000010` | Block video playback (**"no animated frames > 1fps"**) |
| `UX_RESTRICTIONS_LIMIT_CONTENT` | `32` | `0x00000020` | Cap navigation depth & cumulative list item counts |
| `UX_RESTRICTIONS_NO_SETUP` | `64` | `0x00000040` | Disable multi-step setup/login/onboarding flows |
| `UX_RESTRICTIONS_NO_TEXT_MESSAGE` | `128` | `0x00000080` | Prevent displaying SMS/messaging text bodies |
| `UX_RESTRICTIONS_NO_VOICE_TRANSCRIPTION` | `256` | `0x00000100` | Prevent displaying transcribed speech text |
| `UX_RESTRICTIONS_FULLY_RESTRICTED` | `511` | `0x000001FF` | Bitwise OR of all flags (`1 | 2 | 4 | 8 | 16 | 32 | 64 | 128 | 256`); fail-safe default |

#### Rotary Controller & Direct Manipulation Architecture

Many vehicles supplement or replace center-stack touch with a console-mounted rotary knob ([AOSP Rotary Controller Guide](https://source.android.com/docs/automotive/hmi/rotary_controller); [Rotary App Developer Guide](https://source.android.com/docs/automotive/hmi/rotary_controller/app_developers)):

* **4-Way Nudge:** Coarse spatial jump between logical `FocusAreas` using `KEYCODE_SYSTEM_NAVIGATION_UP` / `DOWN` / `LEFT` / `RIGHT` (ADB keycodes `280`–`283`).
* **Detented Rotation:** Infinite-turn clockwise/counter-clockwise rotation advancing fine focus in deterministic tab order inside the active `FocusArea`.
* **Center & Back:** Selection via `KEYCODE_DPAD_CENTER`; back/cancel via `KEYCODE_BACK`.
* **Direct Manipulation (DM) Mode:** Continuous controls (e.g., sliders, map zoom/pan, date pickers) invoke `DirectManipulationHelper.enableDirectManipulationMode()` so rotary clicks temporarily enter value-adjustment mode (consuming simple `ACTION_SCROLL_*` events or advanced custom handlers) instead of moving focus away.
* **Focus-trap pitfalls:** Never nest focusable `View` elements inside each other, and never call `setEnabled(false)` on a currently focused button in direct response to a press (use a wrapper container or custom visual state) or focus is dropped unpredictably.

### 22.1.4 Apple CarPlay HIG & Template Architecture

Apple CarPlay enforces distraction limits structurally through a **template-driven MVC architecture** ([CarPlay HIG](https://developer.apple.com/design/human-interface-guidelines/carplay); [CarPlay Developer Guide PDF, Oct 13, 2026](https://developer.apple.com/download/files/CarPlay-Developer-Guide.pdf); [CarPlay Overview](https://developer.apple.com/carplay/); [Vehicle Controls Guide](https://support.apple.com/guide/iphone/use-your-vehicles-built-in-controls-iph5f6b2beb5/ios)). Apps do not draw arbitrary view hierarchies on the head unit (outside entitled map/navigation rendering surfaces); instead, apps populate structured data templates that iOS renders using vehicle-calibrated sizing, typography, and focus rings. Entitlements restrict which templates an app category may instantiate—pushing an unentitled template throws a **runtime exception**.

* **Template Hierarchy Depth Limits (including the root template):**
  * **Depth 5:** Audio, communication, EV charging, parking, public safety, and navigation apps.
  * **Depth 3:** Fueling and voice-based conversational apps.
  * **Depth 2 (iOS 26.3 or earlier) / Depth 3 (iOS 26.4 or later):** Driving task and quick food ordering apps.
* **Dynamic Refresh Throttling (Driving Task Apps):** Data items may refresh at most **once every 10 seconds**; Point-of-Interest (POI) templates may refresh at most **once every 60 seconds**. CarPlay widgets must never force repetitive manual tapping to update (> 6 taps/refreshes is disallowed).
* **Hard Content Prohibitions:** Zero SMS/email/message text displayed on screen (audio read-out via Siri only); no gaming or social media; never instruct the driver to pick up their iPhone while connected.
* **Touch Targets & Multi-Modal Parity:** Baseline touch target **≥ 44 pt** rendered at automotive scale; full focus-engine parity for rotary knobs, touchpads, and steering-wheel controls. On `CPMapTemplate`, even on multi-touch vehicles supporting direct drag/zoom/pitch/rotate, apps **must provide dedicated directional pan buttons** alongside touch dragging so single-touch, knob-only, and high-vibration operation remain accessible.

### 22.1.5 Road-Bump & Vibration Compensation Techniques

Consumer mobile touch slop (typically 8 dp / ~1.3 mm) triggers false drags on washboard roads and expansion joints. Automotive touch stacks mitigate chassis disturbances via:

* **Elevated touch slop & activation hysteresis:** Expanding tap-to-drag breakout radius and delaying scroll-lock until sustained directional displacement exceeds road-bump jitter envelopes.
* **Physical hand-anchor bezels & lower-lip ledges:** Recessed chin lips or flanking frames allow the driver to brace the heel of the palm or pinky/ring fingers against the chassis, transforming whole-arm ballistic reaches into mechanically damped finger flexion.
* **Multimodal confirmation:** Short, crisp auditory clicks or low-latency localized haptic feedback (piezo/LRA actuator beneath the glass) eliminate the need for a *second* visual confirmation glance to verify button actuation.
* **Reduced gesture vocabulary:** Avoiding long-press (holds require sustained visual/motor anchoring), pinch-to-zoom without explicit `+`/`−` buttons, and edge-swipe gestures that collide with anchored fingers.

---

## 22.2 Aviation Flight-Deck Touchscreens

Flight decks combine the highest possible severity of inadvertent actuation (mis-entered altitude/heading, accidental engine/fuel/electrical switching, unintended waypoint deletion) with broadband structural vibration, convective turbulence, gloved operation (cold-soak or military/rotorcraft fire-resistant gloves), bright direct sunlight, and cross-cockpit reach requirements.

### 22.2.1 Regulatory & Standards Framework

| Document | Issuing Body / Date | Key Scope & Touchscreen Requirements |
| :--- | :--- | :--- |
| **FAA AC 20-175** & **AC 20-175A** (*Controls for Flight Deck Systems*) | FAA (Dec 8, 2011; revised draft AC 20-175A) | Section 2.1.6 (*Turbulence & Vibration*) & Section 3.4 (*Touch Screens*). Cites `14 CFR §§ 25.771(e), 27.771(c), 29.771(c)` (vibration/noise), multi-crew incapacitation reachability (`§§ 23.777(b), 25.777(c), 27.777(b), 29.777(b)`), Part 23 Amdt. 64 (`§§ 23.2300–23.2620`), RTCA DO-372 (Dec 2017), and `DOT/FAA/AM-24/23` v3.0 (Sept 2024). **Explicitly states theoretical analysis alone is insufficient**—compliance under vibration must be proven by test/demonstration. Mandates **gloved-pilot evaluation** (or explicit Airplane Flight Manual [AFM] limitations). |
| **FAA AC 25-11B** (*Electronic Flight Displays*) | FAA (July 10, 2014) | Transport-category Part 25 display compliance: display integration, task-sharing, restricting cursor/touch interference over primary flight instruments. |
| **RTCA DO-257 / DO-257A** (with TSO-C165) | RTCA / FAA | Minimum Operational Performance Standards (MOPS) for graphical depiction of navigation information on Electronic Map Displays (EMDs). |
| **14 CFR / EASA CS 25.1302** (`AC 25.1302-1`, `AMC 25.1302`) | FAA / EASA | Installed systems and equipment for use by the flightcrew: mandates error-tolerant design, clear feedback, reversibility of inadvertent actions, and Predictive Flightcrew Human Error Analysis (HEA) ([GAMA Pub #22, Dec 2024](https://gama.aero/wp-content/uploads/GAMA-Pub-22-Predictive-Flightcrew-HEA-16Dec2024.pdf)). |
| **MIL-STD-1472H** (*Human Engineering*) | U.S. DoD (Sept 15, 2020; supersedes 1472G) | Quantitative military cockpit/console touchscreen dimensions (summarized below) ([MIL-STD-1472H UI/UX Reference](https://docs.kiwidrone.com.ua/mil-std-1472h-uiux.html)). |

Primary documents: [FAA AC 20-175 PDF](https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_20-175.pdf) · [FAA AC 20-175A Draft Attachment](https://downloads.regulations.gov/FAA-2026-0430-0002/attachment_3.pdf) · [FAA AC 25-11B PDF](https://www.faa.gov/documentlibrary/media/advisory_circular/ac_25-11b.pdf) · [FAA Human Factors Ch. 6.4 Guidance](https://hfcc.dot.gov/publications/docs/GeneralGuidance/zz_FAA_GeneralGuidanceDoc_Chapter_06_Section_04.pdf).

#### MIL-STD-1472H Quantitative Touch Target Table

| Parameter | MIL-STD-1472H Requirement | Notes |
| :--- | :--- | :--- |
| General discrete touch target | **Min 15 × 15 mm**, Max **38 × 38 mm** | Upper bound avoids awkward scanning/layout sprawl |
| On-screen keyboard keys | **Min 16 × 16 mm** (**19 mm / 0.75 in** preferred alphanumeric) | Reduces adjacent-key substitution errors |
| Inter-target edge separation (first-contact activation) | **≥ 5 mm** | Wider dead band because finger slide cannot rescue an initial mis-hit |
| Inter-target edge separation (last-contact / lift-off activation) | **≥ 3 mm** | Tighter separation allowed because user can slide onto the right key before lifting |
| Protective physical barrier spacing | **19 mm** (bare hand) / **25 mm** (gloved) | Separates critical controls or recessed guard zones |

### 22.2.2 Empirical Turbulence & Vibration Research

Flight-simulator and motion-platform studies consistently demonstrate sharp accuracy cliffs below ~15–20 mm during realistic flight turbulence (including studies by [Dodd et al., 2014](https://www.researchgate.net/publication/271728214_Touch_Screens_on_the_Flight_Deck_The_Impact_of_Touch_Target_Size_Spacing_Touch_Technology_and_Turbulence_on_Pilot_Performance); [Target Size Guidelines, 2015](https://www.researchgate.net/publication/283056109_Target_Size_Guidelines_for_Interactive_Displays_on_the_Flight_Deck); [IJHCI 2021 Rotorcraft/Turbulence Study](https://www.tandfonline.com/doi/full/10.1080/10447318.2021.1890492); [IJHCI 2023 Flight-Deck Touch Study](https://www.tandfonline.com/doi/full/10.1080/10447318.2023.2266247), covering up to Bell-412 helicopter vibration profiles spanning **1–30 Hz at 0.715 m/s²**):

* **Target size cliffs:** Error rates rise steeply below **15–20 mm** (and up to **25 mm** may be required under severe vibration). Approximately **15 mm** is generally adequate for non-safety-critical hand-held Electronic Flight Bags (EFBs), whereas **19–20 mm (0.75 in)** is recommended for fixed, arm-extended instrument-panel touchscreens exposed to turbulence.
* **Control-type workload rankings:**
  * **Medium-to-large numerical jumps** (e.g., radio frequency change from 118.10 to 132.85 MHz, new transponder squawk): **virtual numeric keypads** outperform rotary knobs in speed and workload.
  * **Small incremental adjustments** (e.g., heading bug +3°, altitude +100 ft): **physical rotary knobs** remain fastest and least error-prone.
  * **Continuous touch drag sliders:** suffer the **highest overshoot and lowest precision** under vibration because involuntary wrist bounce couples directly into the slider axis and final lift-off jitter shifts the committed value.
* **Stabilization & interaction primitives:**
  1. **Physical handhold / bezel finger-rest ledge** mounted along the display perimeter so pilots anchor 2–3 fingers on solid hardware and tap with the thumb or index finger.
  2. **Touch-on-release (lift-off / last-contact) activation:** Landing on the screen highlights the hovered target *without* committing. If a bump causes the finger to land adjacent to the intended key, the pilot slides onto the desired target and lifts off to activate—or slides off onto neutral glass to abort cleanly.
  3. **Guarded two-step confirmation:** High-consequence commands (e.g., engine bleed isolation, fuel crossfeed, AP mode disengagement, database swap) require *"touch → arm/highlight → confirm"* (or a distinct confirm target / timed press-and-hold with radial progress indicator) matching physical flip-up switch guards.
  4. **Turbulence bounce debouncing & stabilization hysteresis:** Suppressing rapid double-triggers (e.g., 150–300 ms lockout when turbulence bounces a fingertip off and back onto glass) and expanding dead-zone slop before transitioning from tap-highlight to drag.
  5. **Uncommanded multi-touch suppression:** Rejecting secondary contacts produced by resting knuckles, sleeves, or stabilizing fingers near the bezel perimeter unless an explicit multi-touch gesture context is active.

### 22.2.3 Production Flight-Deck Case Studies

* **Garmin G3000 / G5000 & G3000 PRIME:**
  * Legacy **GTC 570** (5.7″, 640×480 portrait) and **GTC 580** (5.8″, 1280×768 landscape) use **infrared (IR)** touch controllers—natively compatible with any thickness of flight glove—doubling as standby flight displays and pop-up map touchpads ([AIN Online](https://www.ainonline.com/aviation-news/business-aviation/2015-09-08/garmin-transforms-touch-controller-standby-instrument)).
  * **Garmin G3000 PRIME** (introduced October 2024) moves to edge-to-edge **10-point multi-touch** primary displays paired with 7″ Secondary Display Units (**40% larger** screen area), supporting simultaneous pilot and copilot input plus **on-screen hand stabilization**—allowing pilots to rest stabilizing fingers directly on the active glass while making precise taps with another finger ([Garmin PRIME](https://www.garmin.com/en-US/aviation/prime/); [AFM Aero](https://afm.aero/garmin-introduces-its-newest-and-the-most-advanced-integrated-flight-deck-yet-g3000-prime)).
* **Gulfstream G500 / G600 Symmetry Flight Deck:** Integrates **10 touchscreens** in total: **5** multi-function Touch Screen Controllers (TSCs), **2** Standby Flight Displays (SFDs), and **3** Overhead Panel Touchscreens (OHPTS) that replace traditional physical overhead toggle switches using guarded touch confirmation and integrated physical finger ledges ([Gulfstream Symmetry Development Paper](https://www.researchgate.net/publication/329564126_Development_of_Touchscreen_Displays_for_the_Gulfstream_G500_and_G600_Symmetry_Flight_Deck)).
* **Boeing 777X:** Equips all **5 forward flight-deck displays** with Collins Aerospace (formerly Rockwell Collins) touchscreen capability while deliberately retaining physical Mode Control Panel (MCP) knobs, thrust levers, and dual Cursor Control Devices (CCDs) for flight phases and turbulence regimes where tactile controls excel ([AIN Online](https://www.ainonline.com/aviation-news/business-aviation/2019-05-21/collins-touchscreens-proliferating-flight-decks)).

### 22.2.4 Reference Architecture: Turbulence-Hardened Lift-Off & Two-Step Guarded Recognizer

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Highlighted : "pointerdown inside target (not anchor/bezel)"
    Highlighted --> Highlighted : "pointermove stays inside target (with hysteresis)"
    Highlighted --> OffTarget : "pointermove exits target + hysteresis"
    OffTarget --> Highlighted : "pointermove slides back onto target"
    OffTarget --> Idle : "pointerup (clean abort)"
    Highlighted --> Committed : "pointerup (standard lift-off, after min dwell)"
    Highlighted --> Armed : "pointerup (guarded critical control)"
    Highlighted --> Idle : "pointerup < minDwell OR bounce lockout"
    Armed --> ConfirmPressed : "pointerdown on confirm control (or 2nd tap)"
    Armed --> Idle : "arm timeout expires / cancel / tap elsewhere"
    ConfirmPressed --> Committed : "pointerup inside confirm control"
    ConfirmPressed --> Armed : "pointerup outside confirm (abort confirm)"
    Committed --> Cooldown : "emit action + audio/haptic click"
    Cooldown --> Idle : "bounce lockout timer elapsed"
```

```typescript
export interface TargetRect {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly guarded: boolean;
}

export interface PointerSample {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly timestampMs: number;
  readonly contactMajorMm?: number;
}

export interface TurbulenceConfig {
  /** Margin along display edges treated as stabilizing-finger anchor zone (px). */
  readonly bezelAnchorMarginPx: number;
  /** Outward expansion once a target is highlighted to absorb micro-jitter (px). */
  readonly exitHysteresisPx: number;
  /** Minimum dwell before lift-off commits, filtering transient brush hits (ms). */
  readonly minDwellMs: number;
  /** Post-commit lockout suppressing turbulence double-bounce taps (ms). */
  readonly bounceLockoutMs: number;
  /** Window during which a guarded two-step control remains armed (ms). */
  readonly guardArmTimeoutMs: number;
  /** Viewport dimensions for bezel margin checks (px). */
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  /** Maximum plausible fingertip contact diameter before rejecting as palm/knuckle (mm). */
  readonly maxFingerMajorMm: number;
}

type RecognizerState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'highlighted'; readonly pointerId: number; readonly target: TargetRect; readonly downMs: number }
  | { readonly kind: 'off_target'; readonly pointerId: number; readonly lastTarget: TargetRect; readonly downMs: number }
  | { readonly kind: 'armed'; readonly target: TargetRect; readonly armedAtMs: number };

export type RecognizerEvent =
  | { readonly type: 'highlight'; readonly targetId: string | null }
  | { readonly type: 'armed'; readonly targetId: string; readonly expiresAtMs: number }
  | { readonly type: 'commit'; readonly targetId: string }
  | { readonly type: 'abort'; readonly reason: 'off_target' | 'too_short' | 'timeout' | 'cancelled' | 'lockout' };

/**
 * Flight-deck inspired lift-off (last-contact) and two-step guarded touch recognizer.
 * Excludes peripheral hand-stabilization fingers and rejects turbulence bounce double-taps.
 */
export class TurbulenceTouchRecognizer {
  private state: RecognizerState = { kind: 'idle' };
  private readonly anchorPointers = new Set<number>();
  private lastCommitMs = -Infinity;

  constructor(
    private readonly config: TurbulenceConfig,
    private readonly targets: readonly TargetRect[],
    private readonly onEvent: (event: RecognizerEvent) => void,
  ) {}

  public onPointerDown(sample: PointerSample): void {
    if (this.isAnchorContact(sample)) {
      this.anchorPointers.add(sample.pointerId);
      return;
    }

    if (sample.timestampMs - this.lastCommitMs < this.config.bounceLockoutMs) {
      this.onEvent({ type: 'abort', reason: 'lockout' });
      return;
    }

    // Ignore secondary non-anchor touches while tracking an active command finger.
    if (this.state.kind === 'highlighted' || this.state.kind === 'off_target') {
      return;
    }

    const hit = this.findTarget(sample.x, sample.y, 0);

    if (this.state.kind === 'armed') {
      const expired = sample.timestampMs - this.state.armedAtMs > this.config.guardArmTimeoutMs;
      if (expired || !hit || hit.id !== this.state.target.id) {
        this.state = { kind: 'idle' };
        this.onEvent({ type: 'abort', reason: expired ? 'timeout' : 'cancelled' });
        if (!hit) return;
      }
      // Second tap on same guarded target transitions into highlighted confirm tracking.
      this.state = { kind: 'highlighted', pointerId: sample.pointerId, target: hit, downMs: sample.timestampMs };
      this.onEvent({ type: 'highlight', targetId: hit.id });
      return;
    }

    if (!hit) return;
    this.state = { kind: 'highlighted', pointerId: sample.pointerId, target: hit, downMs: sample.timestampMs };
    this.onEvent({ type: 'highlight', targetId: hit.id });
  }

  public onPointerMove(sample: PointerSample): void {
    if (this.anchorPointers.has(sample.pointerId)) return;
    if (this.state.kind !== 'highlighted' && this.state.kind !== 'off_target') return;
    if (sample.pointerId !== this.state.pointerId) return;

    const current = this.state.kind === 'highlighted' ? this.state.target : this.state.lastTarget;
    const margin = this.state.kind === 'highlighted' ? this.config.exitHysteresisPx : 0;

    if (this.pointInRect(sample.x, sample.y, current, margin)) {
      if (this.state.kind === 'off_target') {
        this.state = { kind: 'highlighted', pointerId: sample.pointerId, target: current, downMs: this.state.downMs };
        this.onEvent({ type: 'highlight', targetId: current.id });
      }
      return;
    }

    // Allow sliding onto an adjacent non-guarded target on last-contact activation.
    const nextHit = this.findTarget(sample.x, sample.y, 0);
    if (nextHit && !current.guarded) {
      this.state = { kind: 'highlighted', pointerId: sample.pointerId, target: nextHit, downMs: sample.timestampMs };
      this.onEvent({ type: 'highlight', targetId: nextHit.id });
      return;
    }

    if (this.state.kind === 'highlighted') {
      this.state = { kind: 'off_target', pointerId: sample.pointerId, lastTarget: current, downMs: this.state.downMs };
      this.onEvent({ type: 'highlight', targetId: null });
    }
  }

  public onPointerUp(sample: PointerSample, wasConfirmTap = false): void {
    if (this.anchorPointers.delete(sample.pointerId)) return;
    if (this.state.kind !== 'highlighted' && this.state.kind !== 'off_target') return;
    if (sample.pointerId !== this.state.pointerId) return;

    if (this.state.kind === 'off_target') {
      this.state = { kind: 'idle' };
      this.onEvent({ type: 'abort', reason: 'off_target' });
      return;
    }

    const dwellMs = sample.timestampMs - this.state.downMs;
    const target = this.state.target;
    this.onEvent({ type: 'highlight', targetId: null });

    if (dwellMs < this.config.minDwellMs) {
      this.state = { kind: 'idle' };
      this.onEvent({ type: 'abort', reason: 'too_short' });
      return;
    }

    if (target.guarded && !wasConfirmTap) {
      this.state = { kind: 'armed', target, armedAtMs: sample.timestampMs };
      this.onEvent({
        type: 'armed',
        targetId: target.id,
        expiresAtMs: sample.timestampMs + this.config.guardArmTimeoutMs,
      });
      return;
    }

    this.lastCommitMs = sample.timestampMs;
    this.state = { kind: 'idle' };
    this.onEvent({ type: 'commit', targetId: target.id });
  }

  public onPointerCancel(pointerId: number): void {
    this.anchorPointers.delete(pointerId);
    if ((this.state.kind === 'highlighted' || this.state.kind === 'off_target') && this.state.pointerId === pointerId) {
      this.state = { kind: 'idle' };
      this.onEvent({ type: 'highlight', targetId: null });
      this.onEvent({ type: 'abort', reason: 'cancelled' });
    }
  }

  private isAnchorContact(sample: PointerSample): boolean {
    if (sample.contactMajorMm !== undefined && sample.contactMajorMm > this.config.maxFingerMajorMm) {
      return true;
    }
    const m = this.config.bezelAnchorMarginPx;
    return (
      sample.x < m ||
      sample.y < m ||
      sample.x > this.config.viewportWidth - m ||
      sample.y > this.config.viewportHeight - m
    );
  }

  private findTarget(x: number, y: number, pad: number): TargetRect | undefined {
    return this.targets.find((rect) => this.pointInRect(x, y, rect, pad));
  }

  private pointInRect(x: number, y: number, r: TargetRect, pad: number): boolean {
    return x >= r.x - pad && x <= r.x + r.width + pad && y >= r.y - pad && y <= r.y + r.height + pad;
  }
}
```

---

## 22.3 Medical, Cleanroom & Industrial Touchscreens

Operating rooms, intensive care units (ICUs), pharmaceutical cleanrooms, semiconductor fabs, and factory floors subject capacitive screens to three hostile physical conditions rarely encountered simultaneously on consumer electronics: **thick insulating multi-layer gloves**, **highly conductive electrolyte fluids**, and **severe electromagnetic interference (EMI)**.

### 22.3.1 Multi-Layer Glove Capacitance Attenuation Physics

In a capacitive touch stack, the human body contributes a return capacitance to earth $C_h \approx 100\text{–}200\text{ pF}$, while a bare fingertip couples to the sensor electrode through the cover glass with $C_t \approx 1\text{–}5\text{ pF}$ ([Microchip Capacitive Sensing Fundamentals](https://onlinedocs.microchip.com/oxy/GUID-7EC2A1B7-D9CD-4812-9F14-AE4A958E4C2F-en-US-8/GUID-38C48DF5-E6F2-443D-A3BC-19A5F46BC1F9.html)). Because capacitors in series obey reciprocal addition, the smallest capacitor dominates total coupling:

$$\frac{1}{C_{\text{total}}} = \frac{1}{C_{\text{glass}}} + \frac{1}{C_{\text{glove}}} + \frac{1}{C_{\text{air}}} + \frac{1}{C_h} \approx \frac{1}{\varepsilon_0 A} \left( \frac{d_{\text{glass}}}{\varepsilon_{r,\text{glass}}} + \frac{d_{\text{glove}}}{\varepsilon_{r,\text{glove}}} + \frac{d_{\text{air}}}{1.0} \right)$$

Notice the brutal penalty of **trapped air gaps** ($\varepsilon_{r,\text{air}} \approx 1.0$) inside loose or textured gloves: even a 0.30 mm air pocket adds the same capacitive separation penalty as **2.1 mm** of soda-lime glass ($\varepsilon_r = 7.0$)!

#### Illustrative Parallel-Plate Glove Coupling Table

Assuming an idealized finger pad contact area $A = 1.0\text{ cm}^2$ ($10^{-4}\text{ m}^2$), $\varepsilon_0 = 8.854 \times 10^{-12}\text{ F/m}$, and a **1.0 mm** cover glass ($\varepsilon_r = 7.0 \Rightarrow C_{\text{glass}} = 6.20\text{ pF}$), neglecting $C_h \gg C_t$ (*dielectric constants and air gaps below are representative illustrative engineering estimates for relative magnitude comparison*):

| Glove Configuration | Glove Thickness $d_{\text{glove}}$ | Illustrative $\varepsilon_{r,\text{glove}}$ | Trapped Air Gap $d_{\text{air}}$ | Effective Coupling $C_{\text{stack}}$ | Retained Signal vs. Bare Glass |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Bare dry finger** *(reference)* | 0 mm | — | 0 mm | **6.20 pF** | **100.0%** |
| **Single nitrile exam glove** | 0.12 mm | 3.5 | 0 mm | **5.00 pF** | **80.6%** |
| **Double surgical gloves** *(latex/nitrile)* | 0.40 mm | 3.2 | 0.05 mm | **2.79 pF** | **44.9%** |
| **Butyl chemical / cleanroom glove** | 0.70 mm | 2.4 | 0.10 mm | **1.66 pF** | **26.7%** |
| **Leather / heavy work glove** | 2.00 mm | 2.5 | 0.30 mm | **0.71 pF** | **11.5%** |
| **Heavy winter / cryogenic / welding glove** | 5.00 mm | 1.8 | 0.50 mm | **0.26 pF** | **4.2%** |

* **Practical SNR & Multi-Touch Tradeoff:** Specialized industrial/medical PCAP controllers support gloves up to **~4–6 mm** thick ([Industrial PCAP Glove Guide](https://touchwo.com/how-pcap-touch-screens-work-with-gloves/)) by boosting excitation voltage, increasing analog front-end (AFE) integration gain, lengthening oversampling bursts, and temporarily switching into higher-sensitivity **self-capacitance** scan modes. However, amplifying gain amplifies environmental EMI and liquid noise equally—so thick-glove modes typically reduce report rate, restrict contact count (often down to 1–2 simultaneous points to avoid self-cap ghosting), and degrade wet-surface immunity. Where cryogenic or multi-millimeter insulated gloves exceed PCAP SNR budgets, designers fall back to **infrared (IR)**, **5-wire resistive**, or **force-sensing** touch overlays.

### 22.3.2 Conductive Electrolyte Fluids vs. Rain & Disinfectants

A raindrop on a consumer phone behaves completely differently from hospital fluids:

| Fluid Type | Electrical Characteristics | Behavior on PCAP Sensor |
| :--- | :--- | :--- |
| **Deionized (DI) / light rain water** | Negligible ionic conductivity; high permittivity ($\varepsilon_r \approx 80$) | Isolated droplets mildly bridge adjacent mutual-cap TX/RX traces. |
| **0.9% Isotonic Saline** *(154 mM NaCl)* | **~14–15 mS/cm** at 25 °C *(vs. artificial seawater ~31.8 mS/cm)* ([NaCl Conductivity Data](https://labproinc.com/blogs/chemicals-and-solvents/nacl)) | Highly conductive film; spreads rapidly across glass. Once a continuous puddle contacts a grounded metal bezel or user's hand, it shunts TX fields directly to ground like a giant phantom finger. |
| **Whole Blood** | Plasma ionic conductivity plus strong low-frequency polarization from red-blood-cell membranes | Similar phantom-touch hazard to saline, compounded by higher viscosity and coagulating residues that alter baseline capacitance over minutes. |
| **Isopropyl Alcohol (IPA) & Wipes** | Lower permittivity; rapid evaporative cooling | Transient wet smear during wipe-down; mechanical pressure + hand holding wet cloth causes sweeping false touches unless locked. |
| **Industrial Oils / Coolants** | Insulating dielectric films (unless water-emulsified machining coolant) | Shifts baseline permittivity slightly; degrades friction and optical clarity rather than directly shorting fields. |

* **Why Mutual-Cap Rejects Small Droplets—and When It Breaks:** In **mutual-capacitance** sensing ([Microchip Mutual-Cap Theory](https://onlinedocs.microchip.com/oxy/GUID-7EC2A1B7-D9CD-4812-9F14-AE4A958E4C2F-en-US-8/GUID-2DE8250A-F32E-45BC-8AC7-0E5F4A752865.html)), a grounded human finger **decreases** measured mutual capacitance $C_{XY}$ by shunting electric-field lines away from the RX trace to earth via $C_h$. By contrast, a small, electrically floating water droplet **increases** $C_{XYt}$ by capacitively bridging TX and RX—giving opposite polarity! However, a large pool of conductive saline or blood touching a grounded bezel (or spanning the operator's wrist) flips polarity to *negative*, mimicking real touches.
* **Hardware & Firmware Mitigations:**
  * **Hybrid Self + Mutual Scan Comparison:** Comparing positive/negative polarity maps across alternating self- and mutual-capacitance frames separates localized fingers from conductive sheet films ([Cambridge Touch Fluid Research](https://api.repository.cam.ac.uk/server/api/core/bitstreams/adfa30b4-ae2c-4c8f-8d3d-b5de68f43826/content)).
  * **Driven Active Guard / Shield Electrodes:** In self-capacitance sensors, a guard electrode surrounding the sense traces is driven with an identical in-phase voltage waveform (equipotential bootstrapping), eliminating parasitic potential differences across surface moisture films ([US Patent US10712867B2](https://patents.google.com/patent/US10712867B2/en); [Renesas Driven-Shield Waterproofing](https://www.renesas.com/en/blogs/introducing-waterproof-capacitance-solution-self-capacitive-touch-keys-wet-area)).
  * **Dedicated Cleaning Mode ("Screen Lock"):** Clinical monitors expose an explicit *Clean Screen* command (freezing touch processing for e.g. 30–60 s with a countdown ring) unlocked only via a sustained **press-and-hold** (typically 2–3 s) or a physical bezel key—preventing disinfectant wipe-downs from silencing alarms or altering infusion rates.

### 22.3.3 Medical EMC & Immunity (`IEC 60601-1-2` Ed. 4.1)

Touchscreens in clinical environments face intense broadband interference from **high-frequency electrosurgical units (ESUs)**, **MRI gradient/RF fields**, **RFID readers**, **defibrillator discharges**, and portable wireless radios—all capable of injecting common-mode noise into ITO sensor grids and triggering phantom taps.

The governing global standard is **`IEC 60601-1-2:2014+AMD1:2020` (Edition 4.1)**, published **September 1, 2020** (stability date **2028**) ([IEC Webstore](https://webstore.iec.ch/en/publication/2590); [EMC Medical Engineering Guide](https://samd-solutions.de/wissen/emv-medizintechnik-iec-60601-1-2/en.html); [Spilma IEC 61000-4-3 Guide](https://www.spilma.com/en/guides/iec-61000-4-3-radiated-rf-immunity)). In the U.S., the FDA recognizes Ed. 4.1 under Consensus Standard Recognition **`#19-36`** (recognition of Ed. 4.0 ended **December 17, 2023**) and additionally mandates **`AIM 7351731 Rev. 3.00`** for RFID electromagnetic immunity (Recognition **`#19-45`**) ([FDA 510(k) Summary K261865](https://www.accessdata.fda.gov/cdrh_docs/pdf26/K261865.pdf)).

| Immunity Phenomenon | Base Standard | `IEC 60601-1-2` Ed. 4.1 Test Level | Delta vs. Prior Editions / Notes |
| :--- | :--- | :--- | :--- |
| **Electrostatic Discharge (ESD)** | `IEC 61000-4-2` | **±8 kV contact**; **±2, ±4, ±8, ±15 kV air** | Raised from ±6 kV contact / ±8 kV air in Ed. 3 |
| **Radiated RF EM Fields** | `IEC 61000-4-3` | **3 V/m** *(prof. healthcare)* / **10 V/m** *(home healthcare)*, 80 MHz–2.7 GHz, 80% AM @ 1 kHz | Covers broad ambient wireless environment |
| **Wireless RF Proximity Fields** *(Table 9, at 0.3 m)* | `IEC 61000-4-3` | **27 V/m** (385 MHz); **28 V/m** (450, 810, 870, 930, 1720, 1845, 1970, 2450 MHz); **9 V/m** (710, 745, 780, 5240, 5500, 5785 MHz) | Simulates handheld phones, TETRA, walkie-talkies, Wi-Fi near the screen |
| **Proximity Magnetic Fields** *(Clause 8.11 / Table 11)* | `IEC 61000-4-39` | **8 A/m @ 30 kHz** *(home)*; **65 A/m @ 134.2 kHz** (2.1 kHz pulse mod.); **7.5 A/m @ 13.56 MHz** (50 kHz pulse mod.) | **New in Edition 4.1** (induction cooking, LF/HF RFID, wireless power) |
| **Conducted RF** | `IEC 61000-4-6` | **3 Vrms** outside ISM; **6 Vrms** inside ISM (150 kHz–80 MHz) | **Ed. 4.1 lowered cable-length threshold from 3 m to 1 m** |
| **EFT / Burst** | `IEC 61000-4-4` | **±2 kV** mains; **±1 kV** signal I/O @ **100 kHz** rep rate | Raised from 5 kHz rep rate in earlier standards |
| **Power-Frequency Magnetic** | `IEC 61000-4-8` | **30 A/m** @ 50/60 Hz | **10× increase** vs. Ed. 3 (3 A/m) |
| **Cardiac Defibrillators** *(particular std.)* | `IEC 60601-2-4` | **20 V/m** RF (80 MHz–2.5 GHz), CISPR 11 Class B | **Zero inadvertent energy delivery** permitted |

**Explicit Touch-Related Failure Criteria under `IEC 60601-1-2`:** Basic Safety and Essential Performance prohibit *unwanted operation*, *spontaneous changes in programmable parameters*, *uncommanded mode changes*, *false-positive or false-negative alarms*, and *unintended mechanical motion*. Engineers pass these tests using **frequency-hopping touch scan clocks** (dodging narrowband RF/ESU harmonics), differential RX sensing, ITO ground-shield layers facing the LCD panel noise plane, ESD TVS diode arrays, and firmware median/temporal glitch filters.

### 22.3.4 Medical Usability Engineering (`IEC 62366-1` Ed. 1.1)

Software and hardware touch controls on medical devices are also governed by **`IEC 62366-1:2015+AMD1:2020` (Edition 1.1)**, published **June 17, 2020** (FDA Recognition **`#5-129`**) ([IEC 62366 Engineering Overview](https://upengroup.com/iec-62366-usability-engineering/)). The standard mandates:

* Distinguishing **normal use** (which explicitly encompasses both *correct use* and predictable *use error*—such as double-gloved mis-taps or decimal-point omissions on an infusion pump keypad) from **abnormal use** (reckless tampering/sabotage).
* Authoring a formal **Use Specification**, mapping **hazard-related use scenarios**, and conducting iterative formative + summative human-factors validation testing (FDA guidance calls for **at least 15 representative participants per distinct user population** for summative validation).

---

## 22.4 Public Kiosks, ATMs, POS & Regulatory Accessibility

Self-service terminals—ATMs, transit fare machines, airport check-in kiosks, retail self-checkout, quick-service ordering boards, and payment terminals—are **closed-functionality systems**: users cannot install their own assistive technology (AT) like JAWS or VoiceOver onto the kiosk. Flat glass provides zero tactile orientation for blind users, demanding strict statutory accessibility safeguards alongside vandal-proof optical design and cryptographic PIN security.

### 22.4.1 U.S. & European Regulatory Frameworks

#### 1. 2010 ADA Standards for Accessible Design (U.S.)
([ADA Ch. 3 Operable Parts Guide](https://www.access-board.gov/ada/guides/chapter-3-operable-parts/); [ADA Ch. 7 Communication Elements](https://www.access-board.gov/ada/chapter/ch07/); [2010 ADA Standards](https://www.ada.gov/law-and-regs/design-standards/2010-stds/))

* **`§308` Reach Ranges (for seated wheelchair users):**
  * **Unobstructed forward and side reach:** **15 in (380 mm) min** to **48 in (1220 mm) max** above finished floor.
  * **Obstructed forward reach:** High reach drops to **44 in (1120 mm)** when reach depth exceeds 20 in.
  * **Obstructed side reach:** High reach drops to **46 in (1170 mm)** when reach depth is > 10 in up to 24 in over an obstruction ≤ 34 in (865 mm) high.
* **`§309.4` Operation:** Operable with **one hand**, requiring no tight grasping, pinching, or twisting of the wrist, and **≤ 5 lbf** actuating force.
* **`§707` ATMs & Fare Machines:**
  * `§707.4` **Privacy:** Equivalent privacy for all users (includes option to blank the visual screen while speech output is active).
  * `§707.5` **Speech Output:** Delivered through industry-standard connector or handset; must be **repeatable, interruptible**, and have **volume control**.
  * `§707.6.1` **Input Controls:** At least one **tactilely discernible control** for each function (cannot rely purely on flat unlabeled touch glass).
  * `§707.6.2` **Numeric Keypads:** 12-key ascending or descending layout with a **tactilely distinct `5` key**.
  * `§707.6.3.2` **Function Keys & Standardized Tactile Symbols:**

| Function Key | Mandatory Raised Tactile Symbol (`ADA §707.6.3.2`) |
| :--- | :--- |
| **Enter / Proceed** | Raised **circle** |
| **Clear / Correct** | Raised **left arrow** |
| **Cancel** | Raised **letter `X`** |
| **Add Value** | Raised **plus sign (`+`)** |
| **Decrease Value** | Raised **minus sign (`−`)** |

  * `§707.7.1` **Display Visibility:** Screen visible from a point **40 in (1015 mm)** above center of clear floor space.
  * `§707.7.2` **Characters:** Sans-serif font, **≥ 3/16 in (4.8 mm)** height based on uppercase `"I"`.
  * `§707.8` & `§703.3` **Braille Instructions:** **Grade 2 Braille** instructing users how to initiate speech mode (dot height **0.6–0.9 mm**, base diameter **1.5–1.6 mm**).

#### 2. Revised Section 508 (U.S. Federal ICT)
([U.S. Access Board ICT Standards](https://www.access-board.gov/ict/))

* **Chapter 4, `§402` Closed Functionality:** Requires built-in non-visual access—speech output (`§402.2`), tactilely discernible Braille speech instructions (`§402.2.5`), volume controls (`§402.3`), and ≥ 3/16 in visual characters (`§402.4`).
* **Chapter 4, `§407` Operable Parts:** Controls must be **tactilely discernible without activating** them (`§407.3.1`), QWERTY layouts (`§407.3.2`), numeric keypads (`§407.3.3`), **timed-response warnings and extensions** (`§407.5`), operation mechanics (`§407.6`), and reach ranges (`§407.8`).

#### 3. Air Carrier Access Act (ACAA) — `14 CFR § 382.57` (Automated Airport Kiosks)
([eCFR 14 CFR § 382.57](https://www.ecfr.gov/current/title-14/chapter-II/subchapter-D/part-382/subpart-D/section-382.57))

* Applies to U.S. airports with **≥ 10,000 annual enplanements**, imposing **joint and several liability** on carriers and airport operators.
* Compliance milestones: all new kiosk models ordered/installed on or after **December 12, 2016** had to meet accessibility criteria until reaching **≥ 25%** per cluster/location, with a hard fleet deadline of **≥ 25% accessible kiosks by December 12, 2022**.
* Notable technical mandates: masking characters (`*`) **must be spoken aloud as `"asterisk"`** (`§382.57(c)(5)(i)(A)`); QWERTY `F` and `J` keys plus numeric `5` must be tactilely discernible; luminosity contrast **≥ 3:1**; where biometrics are used for identification, at least one **alternative to a single biometric** must be provided (`§382.57(c)(9)`).

#### 4. European Accessibility Act (EAA) — Directive (EU) 2019/882 & `EN 301 549`
([EUR-Lex Directive 2019/882](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX%3A32019L0882); [EU Summary](https://eur-lex.europa.eu/EN/legal-content/summary/accessibility-of-products-and-services.html); [ETSI EN 301 549 V4.1.1 (2026-09) PDF](https://www.etsi.org/deliver/etsi_en/301500_301599/301549/04.01.01_60/en_301549v040101p.pdf))

The **European Accessibility Act** entered into full application across EU Member States on **June 28, 2025**.

* **Scope (`Article 2(1)(b)`):** Covers **payment terminals** and self-service terminals—ATMs, ticketing machines, check-in machines, and interactive information terminals—placed on the EU market on or after June 28, 2025 *(explicitly excludes terminals integrated directly into vehicles, aircraft, ships, or rolling stock)*.
* **Seven Core Terminal Duties (`Annex I, Section I, point 2(o)(i)`):**
  1. Provide **text-to-speech (TTS)** technology.
  2. Allow use of a **personal headset**.
  3. Alert the user via **more than one sensory channel** when a timed response is required.
  4. Provide the possibility to **extend the time** given.
  5. Feature **adequate visual contrast** and **tactilely discernible keys and controls** where keys/controls are present.
  6. **Not require an accessibility feature to be already activated** in order to turn on the required accessibility feature.
  7. Provide **compatibility with hearing aids**, telecoils, and cochlear implants when audio or audible signals are emitted.
* **Legacy Transitional Period (`Article 32(2)`):** Self-service terminals lawfully placed in service *before* June 28, 2025 may continue operating until the end of their economically useful life, capped at a **maximum of 20 years from their entry into use** (an absolute outer ceiling of **June 28, 2045**).
* **Harmonized Technical Standard (`EN 301 549`):** Evolved from V3.2.1 (2021) to **V4.1.1 (published September 2026)**, mapping directly to EAA clauses via **Clause 4** (Functional Performance Statements), **Clause 5** (`5.1.3` Non-visual access for closed functionality), and **Clause 8** (`8.3` Stationary ICT, `8.4` Mechanically operable parts).

### 22.4.2 Vandal-Resistant Cover Glass (`IEC / EN 62262`) & Optical Parallax

Unattended outdoor kiosks require impact-resistant laminated or chemically strengthened soda-lime / aluminosilicate cover glass rated under **`IEC / EN 62262`** (tested via hammer/drop methods in `IEC 60068-2-75`) ([Eagle Touch IK10 Guide](https://www.eagle-touch.com/ik10-touch-screen-the-ultimate-guide/); [Assured Systems IK Guide](https://www.assured-systems.com/choosing-the-right-ik-rating-for-your-display/)). Crucially, an IK rating certifies the **entire mounted display assembly** (glass, optical bonding, gasket, and chassis), not the bare glass pane in isolation.

| IK Code | Impact Energy | Drop Mass × Height | Typical Cover Glass Stack *(assembly-dependent)* |
| :---: | :---: | :--- | :--- |
| **IK07** | **2 J** | 0.5 kg @ 400 mm | ~2–3 mm tempered glass |
| **IK08** | **5 J** | 1.7 kg @ 300 mm | ~4 mm strengthened glass |
| **IK09** | **10 J** | 5.0 kg @ 200 mm | ~5 mm strengthened glass |
| **IK10** | **20 J** | 5.0 kg @ 400 mm | ~3–6+ mm chemically strengthened or up to **10 mm** laminated |
| **IK11** | **50 J** | *(added in 2021 amendment)* | Heavy polycarbonate/laminated armored assemblies |

#### Snell's Law Parallax Derivation & Error Table

Thick cover glass creates **two compounding errors**: (1) **fringe-field attenuation** (driving capacitive SNR down identically to thick gloves) and (2) **oblique viewing parallax** between the outer glass surface where the fingertip touches and the underlying pixel matrix (especially severe when a tall standing user or a seated wheelchair user views a fixed-tilt kiosk off-axis).

```
        User Eye (angle θ_i from normal)
           \
            \  air (n = 1.0)
             \
  ============*======+============  Top of cover glass (touch sensor plane)
              :\     |
              : \θ_r | t (glass thickness, n = 1.52)
              :  \   |
  ============+===*==+============  LCD pixel plane (optically bonded)
              |<->|
               Δx = parallax offset
```

By Snell's Law ($\sin\theta_i = n \sin\theta_r$):

$$\Delta x_{\text{glass}} = t \tan\theta_r = \frac{t \sin\theta_i}{\sqrt{n^2 - \sin^2\theta_i}}$$

If the display is **not optically bonded** and includes an internal air gap of thickness $t_{\text{air}}$, add $\Delta x_{\text{air}} = t_{\text{air}} \tan\theta_i$ — which contributes **0.27 mm** (15°), **0.58 mm** (30°), **1.00 mm** (45°), and **1.73 mm** (60°) *per millimeter of air gap*!

**Calculated Optical Parallax $\Delta x_{\text{glass}}$ for Optically Bonded Soda-Lime Glass ($n = 1.52$):**

| Glass Thickness $t$ | $\theta_i = 15^\circ$ | $\theta_i = 30^\circ$ | $\theta_i = 45^\circ$ | $\theta_i = 60^\circ$ |
| :---: | :---: | :---: | :---: | :---: |
| **0.7 mm** *(phone baseline)* | 0.12 mm | 0.24 mm | 0.37 mm | 0.49 mm |
| **4.0 mm** *(typical IK08)* | 0.69 mm | 1.39 mm | 2.10 mm | 2.77 mm |
| **6.0 mm** *(typical IK09/IK10)* | 1.04 mm | 2.09 mm | 3.15 mm | 4.16 mm |
| **8.0 mm** *(heavy laminated)* | 1.38 mm | 2.79 mm | 4.20 mm | 5.55 mm |
| **10.0 mm** *(armored IK10)* | 1.73 mm | 3.48 mm | 5.26 mm | **6.93 mm** |

At 10 mm glass viewed at 60°, a user aiming straight at a pixel touches **6.93 mm off-target**—enough to miss a standard consumer phone key entirely! Mitigations include **full optical bonding** (eliminating air gap parallax and internal glare), enlarging touch buttons well beyond worst-case $\Delta x$, adding camera-less ergonomic vertical screen tilts, or using **calibration offsets** tailored to average mounted viewing height.

### 22.4.3 Payment PIN-on-Glass (`PCI SPoC` / `CPoC` / `MPoC`) & Blind Accessibility Modes

Historically, PCI PTS required dedicated hardware-hardened PIN Entry Devices (PEDs) with physical rubber keypads and tamper meshes. PCI SSC subsequently introduced three software-based commercial off-the-shelf (**COTS**) standards ([PCI MPoC Overview](https://www.pcisecuritystandards.org/standards/mobile-payments-on-cots-mpoc/); [PCI MPoC v1.1 Release](https://blog.pcisecuritystandards.org/pci-mobile-payments-on-cots-mpoc-standard-version-1-1-now-available); [PCI SPoC FAQs](https://blog.pcisecuritystandards.org/new-faqs-on-software-based-pin-entry-on-cots)):

* **`SPoC` (Software-based PIN Entry on COTS, 2018):** PIN entered on merchant's COTS touchscreen paired with an external Secure Card Reader for PIN (**SCRP**, EMV chip/contactless—no magstripe).
* **`CPoC` (Contactless Payments on COTS):** Contactless acceptance directly on NFC-equipped COTS smartphone/tablet **without PIN entry**.
* **`MPoC` (Mobile Payments on COTS, Nov 2022; v1.1 Nov 2024):** Unified, modular standard superseding separate stacks—supports contactless + **online/offline PIN on a single COTS device**, manual/camera card entry, decoupled software SDKs, runtime application self-protection (**RASP**), code obfuscation, and continuous **remote attestation**.

**The Randomized Keypad Security vs. Usability Dilemma:** Shuffling or shifting the on-screen 0–9 keypad grid defeats shoulder surfing, screen-smudge forensics, and fixed-coordinate malware/overlay attacks. However, real-world field evidence cited by payment-security vendor Mypinpad warns that altering the familiar ISO/telephone keypad layout risks **up to ~30% transaction failure rates** from muscle-memory mis-entries and confusion—driving designs that shift the *entire intact 3×4 grid* or balance anti-tamper monitoring against layout disruption ([Mypinpad MPoC Analysis](https://mypinpad.com/news/pci-mpoc-standard-is-finally-taking-shape-what-more-needs-to-be-considered-to-ensure-it-gains-wider-and-more-rapid-market-acceptance)).

**Blind / Non-Visual PIN-on-Glass Case Study — Apple Tap to Pay on iPhone (iOS 17+)** ([Apple Business Guide](https://support.apple.com/ro-ro/guide/business/abcb71e19fc3/web)): Because speaking digits aloud exposes the PIN and a flat screen lacks a raised `5` key, Tap to Pay's PIN Entry Accessibility Mode offers **coordinate-free tactile gestures** over private/guided audio cues (with a **5-minute timeout** and optional screen lock):

* **Enter digit `1`–`9`:** Draw the digit on glass *or* **tap 1–9 times** anywhere on screen, pausing until an audio confirmation tone sounds.
* **Enter digit `0`:** Draw `0` *or* **tap 10 times**, then pause for confirmation tone.
* **Delete previous digit:** **Two-finger swipe left**.
* **Submit PIN:** **Two-finger swipe right**.
* **Repeat spoken instructions:** **Two-finger double-tap**.

---

## 22.5 Large-Format Tabletops, Interactive Whiteboards & Multi-User Touch

Collaborative surfaces (40″–100″+ interactive flat panels, museum tables, command-and-control sandtables, and digital drafting desks) invert smartphone touch assumptions: **multiple independent users** interact concurrently from **360° orientations**, placing **20 to 80+ simultaneous contacts** alongside resting forearms, elbows, sleeves, styli, and physical tangible objects (fiducial tokens, pucks, mugs).

### 22.5.1 Large-Format Sensing Technologies

| Technology | Typical Contact Count | Strengths | Limitations |
| :--- | :---: | :--- | :--- |
| **Infrared (IR) Perimeter Frame** | 20–50+ | Low cost at > 65″; works with any opaque object (gloves, brushes, pointers); zero optical haze | Raised bezel catches dust; direct sunlight saturation; ghosting & occlusion when hands crowd in-line; slight hover pre-trigger before glass contact |
| **FlatFrog InGlass™** *(optical in-glass)* ([FlatFrog](https://www.flatfrog.com/inglass)) | 20+ | Edge-to-edge flush design; passive pen, finger, palm, and brush sizing with pressure estimation; zero parallax above glass | Sensitive to severe surface cracks; specialized edge emitter/detector integration |
| **Large-Format Metal-Mesh PCAP** | 20–80+ | Flush zero-bezel glass; immune to sunlight and IR occlusion; high SNR for fast ink | Higher cost per square inch above ~75″; micro-wire moiré mitigation required; ignores passive insulating objects |
| **Optical Sensor-in-Pixel (In-Cell IR)** | **50+** | True per-pixel optical vision directly on the glass surface (sees fingers, arbitrary shapes, barcodes, tags) | High panel fabrication cost; complex ambient-IR calibration |

**Landmark Hardware — Microsoft PixelSense / Samsung SUR40:** Announced at CES 2011 and shipped in 2012 (rebranded from Microsoft Surface to *PixelSense* on June 18, 2012), the Samsung **SUR40** replaced the bulky 22-inch (56 cm) rear-projection camera chassis of Surface 1.0 with a **4-inch (10 cm) thick**, 40″ **1920×1080 LCD** featuring **Optical Sensor-in-Pixel** IR photodiodes integrated directly between LCD subpixels ([Samsung Newsroom](https://news.samsung.com/global/cool-to-the-touch-samsung-electronics-first-to-mass-produce-optical-sensor-in-pixel-lcd-panel)). It simultaneously tracked **> 50 touches**, natively classifying **fingers**, **raw blobs**, and optical **tags**—including **Byte Tags** (`ms/byte`, 1-byte payload) and **Identity Tags** (`ms/id`, 2×8-byte payload)—plus exporting raw near-surface grayscale IR vision.

### 22.5.2 TUIO 1.1 & TUIO 2.0 Protocols

Conceived by Martin Kaltenbrunner, Till Bovermann, Ross Bencina, and Enrico Costanza (GW 2005), **TUIO** (*Tangible User Interface Objects*) is the open, cross-platform wire protocol decoupling touch/tangible *trackers* (servers) from interactive *applications* (clients) over **Open Sound Control (OSC)** binary packets—typically **UDP port `3333`** (with optional `TUIO/TCP` and `TUIO/FLC` transports) ([TUIO 1.1 Spec](https://www.tuio.org/?specification); [TUIO 2.0 Spec](https://www.tuio.org/?tuio20); [TUIO 2.0 EICS 2018 Paper](https://tamlab.kunstuni-linz.at/wp-content/uploads/TUIO2_EICS2018.pdf)).

#### UDP Packet-Loss Resilience: Why There Are No `ADD` or `REMOVE` Messages
Because UDP can drop or reorder frames, stateful `ADD`/`REMOVE` messages would permanently leave "zombie" touches stuck on screen if a single `REMOVE` packet vanished. TUIO eliminates this failure mode completely by sending **complete `alive` session-ID snapshots** every frame. Clients infer touch addition, update, and removal purely by diffing consecutive `alive` lists, using monotonic frame sequence numbers to drop stale out-of-order packets.

#### TUIO 1.1 Wire Profiles

Every TUIO 1.1 OSC bundle shares a profile address prefix (`/tuio/2Dobj`, `/tuio/2Dcur`, or `/tuio/2Dblb`) containing optional `source app@addr`, an `alive` list, zero or more `set` records (normalized coordinates `x, y ∈ [0, 1]`), and a trailing `fseq` integer (`-1` marks an unsequenced redundant retransmission bundle sent during idle periods):

```osc
# Optional tracker identification
/tuio/2Dcur source "tracker@192.168.1.42"

# Complete list of active session IDs (s)
/tuio/2Dcur alive 101 102

# Profile-specific state updates:
/tuio/2Dobj set s i x y a X Y A m r          # i=class/fiducial ID, a=angle, X/Y/A=vel, m=motion accel, r=rot accel
/tuio/2Dcur set s x y X Y m                  # 2D cursor / finger contact
/tuio/2Dblb set s x y a w h f X Y A m r      # 2D blob: w=width, h=height, f=normalized area

# Frame sequence number (int32; -1 = redundant refresh)
/tuio/2Dcur fseq 48291
```

#### TUIO 2.0 Unified Protocol (Nov 16, 2014 Spec; EICS 2018)

TUIO 2.0 replaces separate per-profile namespaces with a single composable `/tuio2/*` namespace supporting **multi-user attribution, finger/stylus classification, hover, rich vector/raster geometry, MIME payloads, and inter-object relationships**:

* **Frame Header (always first):**
  `/tuio2/frm f_id time dim source`
  * `f_id` (`uint32`): incrementing frame ID (`0` designates an out-of-order/standalone update).
  * `time` (**64-bit OSC time tag**): exact hardware capture timestamp.
  * `dim` (`uint32`): two packed **`uint16`** values encoding surface width and height (up to **65,535 × 65,535**).
  * `source` (`string`): canonical format `src_name:src_instance@src_origin`.
* **Frame Trailer (always last):**
  `/tuio2/alv s_id0 s_id1 ... s_idN`
  *(Fragmentation note: when dense multi-user frames exceed the ~1,500-byte Ethernet MTU, the server splits updates across multiple OSC bundles sharing the **same `frm` header**, emitting the closing `alv` message **only in the final fragment**.)*
* **Core Component Messages:**
  * `/tuio2/tok` — 2D tangible token (session, type/user, component ID, pose, velocity/accel).
  * `/tuio2/ptr s_id tu_id c_id x_pos y_pos angle shear radius press [x_vel y_vel p_vel m_acc p_acc]`
    * `tu_id` (`uint32`): packed **`uint16` User ID** (high 16 bits) + **`uint16` Type ID** (low 16 bits).
    * `press` (`float32`): normalized pressure in **`[-1.0, 1.0]`**, where **negative values encode mid-air hover proximity**!
  * `/tuio2/bnd` — 2D oriented bounding box (useful for palms, forearms, arbitrary blobs).
  * `/tuio2/sym` — Symbolic marker metadata (e.g., `fidtrk/18`, `mifare/ul`, `qr/url`, `ean/13`, `ms/byte`, `ms/id`).
  * **3D equivalents:** `/tuio2/t3d`, `/tuio2/p3d`, `/tuio2/b3d`.
* **Default TUIO 2.0 Pointer Type IDs (low 16 bits of `tu_id`):**

| Type ID Range | Semantic Meaning |
| :---: | :--- |
| `0` | Unknown pointer |
| `1–5` | Right hand: `1` index, `2` middle, `3` ring, `4` little, `5` thumb |
| `6–10` | Left hand: `6` index, `7` middle, `8` ring, `9` little, `10` thumb |
| `11–20` | Input devices (`11` stylus, `12` laserpointer, `13` mouse, `14` trackball, `15` joystick, `16` remote) |
| `21–30` | Body parts (e.g., palm, hand, forearm) |
| `64+` | Application / custom-defined pointer types |

* **Rich Geometry, Content, Association & Extension Messages:**
  * **Geometry:** `chg` (convex hull), `ocg` (outer contour), `icg` (inner contour), `skg` (skeleton), `s3d` (3D surface), `svg` (vector), `arg` (run-length encoded raster area spans), `raw` (8-bit grayscale/pressure blob image).
  * **Content:** `ctl` (control dimensions), `dat` (arbitrary MIME-typed data), `sig` (signal stream).
  * **Associations:** `ala` (link association), `coa` (container), `lia` (generic link), `lla` (linked list), `lta` (tree).
  * **Extensions:** `/tuio2/_[attr]` (compact custom attribute variants) and `/tuiox/[ext]` (vendor extensions).

#### Reference Implementation: TUIO 1.1 / 2.0 `alive`-Diff Lifecycle Decoder (TypeScript)

```typescript
export interface TuioPointer {
  readonly sessionId: number;
  readonly userId: number;
  readonly typeId: number;
  readonly x: number;
  readonly y: number;
  /** Negative values indicate mid-air hover in TUIO 2.0; [0, 1] indicates contact pressure. */
  readonly pressure: number;
  readonly vx: number;
  readonly vy: number;
}

export interface TuioFrameInput {
  readonly frameId: number;
  /** True for TUIO 1.1 fseq === -1 redundant packets (do not advance sequence watermark). */
  readonly isRedundant: boolean;
  readonly updates: readonly TuioPointer[];
  /** Null when this packet is a non-final MTU fragment in TUIO 2.0. */
  readonly aliveSessionIds: readonly number[] | null;
}

export type TuioLifecycleEvent =
  | { readonly type: 'add'; readonly pointer: TuioPointer }
  | { readonly type: 'update'; readonly pointer: TuioPointer }
  | { readonly type: 'remove'; readonly sessionId: number };

/** Unpacks a TUIO 2.0 uint32 `tu_id` into its high-word userId and low-word typeId. */
export function unpackTuio2TypeUser(tuId: number): { userId: number; typeId: number } {
  return {
    userId: (tuId >>> 16) & 0xffff,
    typeId: tuId & 0xffff,
  };
}

/**
 * Stateful TUIO lifecycle decoder turning stateless `set`/`ptr` + `alive`/`alv` snapshots
 * into deterministic add/update/remove events, handling UDP reordering and TUIO 2.0 MTU fragments.
 */
export class TuioAliveDiffDecoder {
  private readonly active = new Map<number, TuioPointer>();
  private readonly staged = new Map<number, TuioPointer>();
  private stagedFrameId: number | null = null;
  private lastCommittedFrameId = -1;

  public processBundle(frame: TuioFrameInput): TuioLifecycleEvent[] {
    if (!frame.isRedundant && frame.frameId !== 0 && frame.frameId < this.lastCommittedFrameId) {
      // Stale out-of-order UDP datagram — discard cleanly.
      return [];
    }

    if (this.stagedFrameId !== null && this.stagedFrameId !== frame.frameId) {
      // Previous fragmented frame lost its terminal `alv` packet; drop incomplete staging buffer.
      this.staged.clear();
    }
    this.stagedFrameId = frame.frameId;

    for (const ptr of frame.updates) {
      this.staged.set(ptr.sessionId, ptr);
    }

    if (frame.aliveSessionIds === null) {
      // Non-final TUIO 2.0 MTU fragment; await terminal bundle containing `/tuio2/alv`.
      return [];
    }

    const events: TuioLifecycleEvent[] = [];
    const nextAlive = new Set(frame.aliveSessionIds);

    // 1. Additions & updates for sessions present in `alive`
    for (const sessionId of nextAlive) {
      const updated = this.staged.get(sessionId);
      const existed = this.active.has(sessionId);
      if (!existed && updated) {
        this.active.set(sessionId, updated);
        events.push({ type: 'add', pointer: updated });
      } else if (existed && updated) {
        this.active.set(sessionId, updated);
        events.push({ type: 'update', pointer: updated });
      }
    }

    // 2. Removals inferred strictly from absence in `alive`
    for (const existingId of this.active.keys()) {
      if (!nextAlive.has(existingId)) {
        this.active.delete(existingId);
        events.push({ type: 'remove', sessionId: existingId });
      }
    }

    if (!frame.isRedundant && frame.frameId !== 0) {
      this.lastCommittedFrameId = frame.frameId;
    }
    this.staged.clear();
    this.stagedFrameId = null;
    return events;
  }
}
```

### 22.5.3 User Attribution & Raw Capacitive Image Machine Learning

Standard PCAP and IR screens report *anonymous* `(x, y)` coordinates—they cannot tell *who* touched the screen or *which finger* was used. Two foundational approaches close this gap:

* **DiamondTouch (Dietz & Leigh, ACM UIST 2001, pp. 219–226, MERL)** ([MERL TR2003-125 PDF](https://www.merl.com/publications/docs/TR2003-125.pdf)): Embeds orthogonal transmitting antennas in the tabletop, each driven with a unique separable signal. When a seated user touches the table, the signal couples through the finger ($C_{\text{table}}$), through the user's body, and into a dedicated conductive **chair or floor pad receiver** ($C_{\text{chair}} \gg C_{\text{table}} \Rightarrow C_{\text{coupling}} \approx C_{\text{table}}$). Up to **4 users** are uniquely identified per touch coordinate—inherently tolerating spilled coffee, sleeves, and non-grounded debris—though isolation breaks down if two users physically touch each other or share grounded chairs.
* **Raw Capacitive-Image Deep Learning:** Rather than discarding the raw 2D mutual-capacitance heatmap inside the touch controller IC, researchers stream full frames into lightweight CNNs to infer rich anatomical features on commodity hardware:
  * **3D Finger Orientation (pitch & yaw):** Mayer, Le & Henze, ACM ISS 2017 ([PDF](https://www.medien.ifi.lmu.de/pubdb/publications/pub/mayer2017estimatingthe/mayer2017estimatingthe.pdf)).
  * **Finger Identification:** Le, Mayer & Henze, ACM IUI 2019 — achieving up to **92% accuracy** distinguishing thumb/index versus remaining fingers ([PDF](https://www.medien.ifi.lmu.de/pubdb/publications/pub/le2019investigatingthe/le2019investigatingthe.pdf)).
  * **Whole-Device & Knuckle Gestures:** `InfiniTouch` (Le et al., 2018) and `KnuckleTouch` (Schweigert et al., 2019) ([PDF](https://www.medien.ifi.lmu.de/pubdb/publications/pub/schweigert2019knuckletouchenabling/schweigert2019knuckletouchenabling.pdf)) distinguish fingertip taps from hard knuckle knocks without piezo acoustic microphones.
  * **Super-Resolution Capacitive Touch:** Upscaling coarse ~4 mm electrode pitches to sub-millimeter contact contours (Mayer et al., 2021) ([PDF](https://www.medien.ifi.lmu.de/pubdb/publications/pub/mayer2021superresolutioncapacitive/mayer2021superresolutioncapacitive.pdf)).
  * **Forearm / Elbow / Sleeve Rejection:** Combines bounding-box aspect ratio, total contact area, perimeter proximity (entries anchored at the table edge), and orientation vectors pointing radially toward the nearest seated user.

---

## 22.6 Emerging Touch & Surface-Haptic Modalities

Because ordinary glass offers uniform kinetic friction, researchers and industry have engineered active **surface-haptic** actuation, **ultrasonic 3D biometric sensing**, **refreshable physical pin arrays**, **foldable glass geometries**, and **non-contact radar micro-gestures** to restore tactile richness and expand the sensing envelope off the glass plane.

### 22.6.1 Ultrasonic Squeeze-Film Friction Reduction (`T-PaD` / `TPaD`)

Building on Watanabe & Fukui (1995), **Winfield, Glassmire, Colgate & Peshkin** introduced the **T-PaD** (*Tactile Pattern Display*) at **IEEE World Haptics 2007 (pp. 421–426)**, followed by large-area **LATPaD** ([Marchuk et al., 2010 PDF](https://peshkin.mech.northwestern.edu/publications/2010_Marchuk_FrictionMeasurementsOnALargeAreaTPaD.pdf)), **ShiverPaD** (Chubb et al., 2010, 39 kHz), and **STIMTAC** (Amberg et al., 2011) ([Surface Haptics Review, arXiv:1912.08377](https://arxiv.org/html/1912.08377v2)).

* **Physical Mechanism:** Piezoelectric actuators excite a flexural standing wave in the cover glass at ultrasonic frequencies (**22.4–44.6 kHz**, strictly above the ~20 kHz human auditory threshold) with unloaded peak amplitudes of **1.8–6 µm**. Using stroboscopic total internal reflection (TIR) imaging at **29,080 Hz (±3.0 µm)**, **Wiertlewski, Friesen & Colgate** (*PNAS* 2016) proved that a trapped **squeeze film of air** plus out-of-phase ultrasonic skin bouncing partially levitates the epidermal ridges, **reducing effective kinetic friction** ([*PNAS* 2016 PDF](https://www.pnas.org/doi/pdf/10.1073/pnas.1603908113)). The dimensionless squeeze number governing air-film compressibility is:

$$\sigma = \frac{12 \mu_{\text{air}} \omega R^2}{p_0 h^2}$$

* **Psychophysics:** Human mechanoreceptors cannot feel a steady 30 kHz carrier, but they are exquisitely sensitive to its **amplitude modulation envelope (< 1 kHz)** synchronized to finger position `(x, y)`—rendering virtual detents, ridges, gratings, and button edges as a finger glides across flat glass. The **Weber fraction** for transient friction decreases is **0.11** (independent of finger humidity, though very moist fingers exhibit a smaller absolute friction drop) ([PMC5746570](https://pmc.ncbi.nlm.nih.gov/articles/PMC5746570/)).
* **Glass & Power Engineering Tradeoffs:** Thinner glass with lower Young's modulus and lower density dramatically lowers drive power—for instance, **< 0.2 W** for **0.4 mm soda-lime glass** versus **~1 W** for **0.8 mm Gorilla Glass** ([Xu & Peshkin, 2020](https://arxiv.org/html/2004.13864v1)). A key geometric limitation is **standing-wave nodal lines**, where local out-of-plane amplitude falls to zero, producing tactile dead stripes unless dual-mode or traveling waves are excited.

### 22.6.2 Electrovibration / Electrostatic Friction (`TeslaTouch` & Tanvas)

Descending from the **Johnsen–Rahbek effect (1923)** and **Mallinckrodt et al. (*Science*, 1953)**, **Bau, Poupyrev, Israr & Harrison** introduced **`TeslaTouch`** at **ACM UIST 2010 (pp. 283–292)** ([Disney Research](https://la.disneyresearch.com/publication/teslatouch-electrovibration-for-touch-surfaces/); [Chris Harrison Archive](https://chrisharrison.net/index.php/Research/TeslaTouch)), later commercialized at scale by **Tanvas (`TanvasTouch`)** (rendering e.g. **2,048 × 1,536** spatial haptic maps with **256** programmable friction levels).

* **Physical Mechanism:** A periodic high-voltage, micro-ampere current-limited AC signal applied to an insulated conductive ITO layer induces an electrostatic normal attractive force $F_e$ across the dielectric insulator and dry outer **stratum corneum** of thickness $d$:

$$F_e(t) = \frac{\varepsilon_0 \varepsilon_r A \, V(t)^2}{2 d^2}, \qquad \Delta F_f(t) = \mu F_e(t)$$

* **$2f$ Frequency-Doubling Identity:** Because $F_e \propto V^2$, driving a zero-mean sinusoid $V(t) = V_0 \sin(2\pi f t)$ yields:

$$V(t)^2 = \frac{V_0^2}{2}\bigl(1 - \cos(4\pi f t)\bigr)$$

  Thus, a **125 Hz** drive signal (e.g., at 100 Vpp) produces a **250 Hz** attractive force pulsation!
* **Direction of Effect & Hybrid Coupling:** Whereas ultrasonic squeeze-film *decreases* friction, electrovibration ***increases*** sliding friction. Coupling both technologies extends total tactile dynamic range; notably, pairing **30 kHz in-plane ultrasonic vibration with synchronized electroadhesion** produces up to **0.4 N** of active lateral force **even on a stationary finger** ([PMC8086864](https://pmc.ncbi.nlm.nih.gov/articles/PMC8086864/)).
* **Motion & Environmental Sensitivity:** Pure electrovibration is strongest during **full sliding slip** (only **~30%** of users reliably detect it on a stationary finger). Performance varies strongly with finger sweat/humidity, skin sebum, ambient grounding, and second-finger contact—mitigated in modern controllers via **closed-loop impedance sensing and current-controlled excitation** ([PMC7591789](https://pmc.ncbi.nlm.nih.gov/articles/PMC7591789/)).

#### Surface-Haptics Comparison Matrix

| Modality | Effect on Friction $\mu$ | Works Stationary? | Drive Mechanism | Primary Limitation |
| :--- | :---: | :---: | :--- | :--- |
| **Ultrasonic Squeeze-Film (`TPaD`)** | **Decreases** $\mu$ | No *(requires slide)* | Piezo flexural wave @ 22.4–44.6 kHz, 1.8–6 µm | Power scales with glass thickness; nodal lines; global screen modulation |
| **Electrovibration (`TeslaTouch` / Tanvas)** | **Increases** $\mu$ | Weak (~30% detect) | Insulated ITO AC voltage (100+ Vpp, low current); **$2f$ force** | Sensitive to humidity, sweat, grounding & multi-finger shunting |
| **Hybrid Ultrasonic + Electroadhesion** | **Bidirectional** *(±)* + lateral thrust | **Yes** (up to **0.4 N** lateral) | Phase-locked in-plane 30 kHz wave + electroadhesion | Complex mechanical + high-voltage stack integration |

### 22.6.3 Ultrasonic In-Display Biometric & Micro-Ridge Sensing

**Qualcomm 3D Sonic** sensors laminate a **0.2 mm-thick** piezoelectric ferroelectric polymer transducer onto LTPS glass directly beneath flexible OLED panels ([Qualcomm Fingerprint Sensors](https://www.qualcomm.com/products/features/fingerprint-sensors); [3D Sonic Max](https://www.qualcomm.com/products/catalog/3d-sonic-max); [Market Overview](https://growthmarketreports.com/report/under-display-fingerprint-sensor-market)):

* **3D Sonic Gen 2 (`QFS2608`):** **8 × 8 mm (64 mm²)** single-finger sensing area.
* **3D Sonic Max (`QFS2630`):** **20 × 30 mm (600 mm²)** sensing area supporting **simultaneous two-finger authentication** and low-precision eyes-free placement.
* **Advantages over Optical Under-Display Sensors:** Reconstructs true 3D acoustic impedance contrasts of epidermal ridges, valleys, and sweat pores—operating through **wet, oily, or contaminated fingers** without requiring blinding OLED screen flash illumination, and rejecting flat 2D photograph or shallow silicone spoofs.

### 22.6.4 Refreshable Micro-Pin Tactile & Braille Graphics Displays

To deliver genuine multi-line graphical accessibility beyond single-line Braille bars and flat audio-only touchscreens, two commercial micro-pin displays combine **physical raised relief** with **touch-sensitive surfaces**:

* **Orbit Research Graphiti® / Graphiti Plus®** ([Orbit Research](https://www.orbitresearch.com/products/blindness-products/tactile-graphic-displays/graphiti-a-breakthrough-in-non-visual-access-to-all-forms-of-graphical-information/)):
  * **`60 × 40` = 2,400** independently refreshable Tactuator™ pins.
  * **Multi-level variable pin heights** encode 3D elevation, shading, or color intensity; supports **blinking pins** for cursors/highlights.
  * **Bistable actuators** consume **zero holding power** once rendered.
  * **Integrated touch interface** enables direct drawing, erasing, and multi-touch pan/zoom; connects via HDMI, USB, and Bluetooth. *Graphiti Plus* adds **40 TrueBraille™ text cells**.
* **Dot Inc. Dot Pad / Dot Pad X** ([Dot Inc.](https://www.dotincorp.com/en/product/dotpadx)):
  * **300-cell tactile graphics grid** paired with a **20-cell Braille text line** (~273 × 228 mm, **1.2 kg**; BLE 5.0 / USB-C; **Dot Actuator 3.0**).
  * Native OS screen-reader integration with **Apple VoiceOver** (iOS/iPadOS 15.2+), **NVDA**, and **JAWS**, translating live diagrams, UI layouts, and math plots into dynamic pin reliefs.

### 22.6.5 Foldable / Rollable UTG Displays & Curved Waterfall Edges

Foldable and rollable smartphones laminate **Ultra-Thin Glass (UTG)** (~**30–60 µm** thick, evolving toward dual-UTG and center-etched UTG profiles) with flexible metal-mesh or silver-nanowire (AgNW) touch electrodes instead of brittle sputtered ITO ([SCHOTT UTG](https://www.schott.com/en-gb/expertise/applications/schott-utg-in-foldable-displays)).

* **Crease & Hinge Touch Artifacts:** Repeated folding introduces localized permittivity/thickness changes and electrode strain along the crease line, shifting mutual-capacitance baselines—requiring adaptive crease-zone recalibration and span-stitching firmware so drags crossing a fold or dual-panel hinge maintain continuous velocity without pointer teleportation or phantom lifts.
* **Android Jetpack WindowManager `FoldingFeature`** ([Fold-Aware Android Guide](https://developer.android.com/develop/adaptive-apps/guides/foldables/make-your-app-fold-aware)): Exposes `state` (`FLAT` | `HALF_OPENED`), `orientation` (`HORIZONTAL` | `VERTICAL`), `occlusionType` (`NONE` | `FULL`), `isSeparating`, and pixel `bounds` to support **tabletop** and **book** postures *(deliberately does not expose exact raw hinge angle to standard UI layout APIs)*.
* **Web Platform — W3C Device Posture API:** Candidate Recommendation Draft (**November 17, 2026**) defines `continuous` vs. `folded` postures paired with the **Viewport Segments API** so web gesture regions avoid spanning occluded or angled hinge dead zones ([W3C Device Posture API](https://www.w3.org/TR/device-posture/)).
* **Waterfall Edge Palm Suppression (Android API 30+):** Wrap-around curved displays expose `DisplayCutout.getWaterfallInsets()` alongside `getSafeInset*()` and `LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS` so interactive touch controls remain clear of curved perimeter grip zones prone to accidental thenar/palm contacts ([`DisplayCutout` Reference](https://developer.android.com/reference/android/view/DisplayCutout)).

### 22.6.6 Hover / Proximity Sensing & 60 GHz Micro-Radar (`Project Soli`)

| Modality | Sensing Range | Core Technology | Key Capabilities & Limits |
| :--- | :---: | :--- | :--- |
| **Self-Cap Finger Hover** *(e.g., Samsung Air View)* | **~10–30 mm** *(Air View ~20 mm)* | Hybrid mutual + self-capacitance (Galaxy S4 / Note 3 / S5) | Pre-touch preview and tooltips; **single-point hover only** because row/column self-cap projections suffer multi-touch ghosting |
| **Active Stylus Hover** *(e.g., Apple Pencil Hover)* | **Up to 12 mm** *(M2+ iPad Pro)* | Electromagnetic emission from active stylus tip triangulated in 3D | High-precision `(x, y, z)` + tilt/azimuth preview before nib lands on glass |
| **60 GHz FMCW Radar** *(Google Project Soli)* | Centimeters to ~1 m+ | Millimeter-wave radar ($\lambda = 5.0\text{ mm}$) | Sub-millimeter fine finger micro-gestures through gloves, dust, darkness, and non-metallic enclosures |

#### Physics of Google Project Soli (Lien et al., ACM TOG / SIGGRAPH 2016)

Published in *ACM Transactions on Graphics* (Vol. 35, No. 4, Article 142, 2016) ([Soli SIGGRAPH 2016 PDF](https://modernmobile.cs.washington.edu/docs/soli.pdf)), **Project Soli** solves a classic radar imaging paradox:

* With an FCC-allocated bandwidth $B = 7\text{ GHz}$ around $f_c = 60\text{ GHz}$ ($\lambda = c / f_c = 5.0\text{ mm}$), raw **fast-time range resolution** is far too coarse to image individual fingers:

$$\Delta R = \frac{c}{2 B} = \frac{3.0 \times 10^8}{2 \times 7.0 \times 10^9} \approx 2.14\text{ cm}$$

* Likewise, resolving 1 cm laterally at 20 cm range via conventional beamforming would demand an infeasible **10 × 10 cm** antenna aperture (far larger than a smartwatch or phone bezel).
* **Breakthrough:** Rather than spatially imaging hand anatomy, Soli illuminates the whole hand with a broad beam at **> 10,000 frames per second** embedded repetition frequency and feeds **slow-time phase, range-Doppler, and scattering-envelope signatures** into a machine-learning gesture classifier (virtual dial, virtual slider, virtual button). Because round-trip phase obeys:

$$\Delta\phi = \frac{4\pi \Delta r}{\lambda}$$

  a **1.0 mm** fingertip displacement at 60 GHz shifts radar phase by **$0.8\pi\text{ rad}$** ($144^\circ$). With realistic hardware phase jitter of **$\sim 0.25\pi\text{ rad}$**, Soli achieves a theoretical differential displacement accuracy of **$\sim 0.31\text{ mm}$**—nearly **70× finer** than its raw range bin!

---

## 22.7 Consolidated Official References & Citations

### Historical Benchmark
* NTSB Marine Accident Report `NTSB/MAR-19/01` (USS *John S. McCain*): https://www.ntsb.gov/investigations/accidentreports/reports/mar1901.pdf
* NTSB Press Release (Aug 2019): https://www.ntsb.gov/news/press-releases/Pages/NR20190805.aspx

### 22.1 Automotive IVI
* NHTSA Phase 1 Guidelines Final Notice (`78 FR 24818`, Apr 26, 2013): https://www.federalregister.gov/documents/2013/04/26/2013-09883/visual-manual-nhtsa-driver-distraction-guidelines-for-in-vehicle-electronic-devices
* GovInfo Archive (`2013-09883`): https://www.govinfo.gov/app/details/FR-2013-04-26/2013-09883
* NHTSA 2012 Proposed Guidelines (`2012-4017`): https://www.federalregister.gov/documents/2012/02/24/2012-4017/visual-manual-nhtsa-driver-distraction-guidelines-for-in-vehicle-electronic-devices
* NHTSA Test Procedures Report (ROSAP / DOT): https://rosap.ntl.bts.gov/view/dot/41935/dot_41935_DS1.pdf
* Euro NCAP 2026 Protocol Changes: https://www.euroncap.com/press-media/euro-ncap-announces-2026-protocol-changes-to-tackle-modern-driving-risks/
* Euro NCAP Testing Results (Oct 12, 2026): https://www.euroncap.com/press-media/buttons-are-back-for-basic-functions-euro-ncap-confirms-in-testing/
* ETSC Analysis of Euro NCAP 2026 Protocols: https://etsc.eu/euro-ncap-new-2026-protocols-target-distraction-impairment-and-speeding/
* AAOS Design System Sizing (`76 × 76 dp`): https://developers.google.com/cars/design/automotive-os/design-system/sizing
* Android Auto Design System Sizing: https://developers.google.com/cars/design/android-auto/design-system/sizing
* AAOS Media Custom Screen Guidelines: https://developers.google.com/cars/design/automotive-os/apps/media/guidelines-custom-screens
* AOSP Car UX Restrictions Architecture: https://source.android.com/docs/automotive/driver_distraction/car_uxr
* AOSP Consuming UX Restrictions: https://source.android.com/docs/automotive/driver_distraction/consume
* Android `CarUxRestrictions` API Reference: https://developer.android.com/reference/android/car/drivingstate/CarUxRestrictions
* AOSP Rotary Controller Overview: https://source.android.com/docs/automotive/hmi/rotary_controller
* AOSP Rotary Controller App Developers Guide: https://source.android.com/docs/automotive/hmi/rotary_controller/app_developers
* Apple CarPlay Human Interface Guidelines: https://developer.apple.com/design/human-interface-guidelines/carplay
* Apple CarPlay Developer Guide PDF (Oct 13, 2026): https://developer.apple.com/download/files/CarPlay-Developer-Guide.pdf
* Apple CarPlay Portal: https://developer.apple.com/carplay/
* Apple Support — Vehicle Built-In Controls: https://support.apple.com/guide/iphone/use-your-vehicles-built-in-controls-iph5f6b2beb5/ios

### 22.2 Aviation Flight Deck
* FAA AC 20-175 (*Controls for Flight Deck Systems*, Dec 8, 2011): https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_20-175.pdf
* FAA AC 20-175A Draft Revision: https://downloads.regulations.gov/FAA-2026-0430-0002/attachment_3.pdf
* FAA AC 25-11B (*Electronic Flight Displays*, Jul 10, 2014): https://www.faa.gov/documentlibrary/media/advisory_circular/ac_25-11b.pdf
* FAA Human Factors Ch. 6.4 Guidance: https://hfcc.dot.gov/publications/docs/GeneralGuidance/zz_FAA_GeneralGuidanceDoc_Chapter_06_Section_04.pdf
* GAMA Publication #22 (*Predictive Flightcrew HEA*, Dec 16, 2024): https://gama.aero/wp-content/uploads/GAMA-Pub-22-Predictive-Flightcrew-HEA-16Dec2024.pdf
* MIL-STD-1472H UI/UX Dimensions Reference: https://docs.kiwidrone.com.ua/mil-std-1472h-uiux.html
* Dodd et al. (2014), *Touch Screens on the Flight Deck*: https://www.researchgate.net/publication/271728214_Touch_Screens_on_the_Flight_Deck_The_Impact_of_Touch_Target_Size_Spacing_Touch_Technology_and_Turbulence_on_Pilot_Performance
* Target Size Guidelines for Interactive Displays on the Flight Deck: https://www.researchgate.net/publication/283056109_Target_Size_Guidelines_for_Interactive_Displays_on_the_Flight_Deck
* IJHCI Flight-Deck Vibration & Touch Study (2021): https://www.tandfonline.com/doi/full/10.1080/10447318.2021.1890492
* IJHCI Flight-Deck Touch Interaction Study (2023): https://www.tandfonline.com/doi/full/10.1080/10447318.2023.2266247
* Garmin G3000 PRIME Official Page: https://www.garmin.com/en-US/aviation/prime/
* AFM Aero — Garmin G3000 PRIME Launch: https://afm.aero/garmin-introduces-its-newest-and-the-most-advanced-integrated-flight-deck-yet-g3000-prime
* AIN Online — Garmin GTC Standby Instrument: https://www.ainonline.com/aviation-news/business-aviation/2015-09-08/garmin-transforms-touch-controller-standby-instrument
* Gulfstream G500/G600 Symmetry Flight Deck Touchscreens: https://www.researchgate.net/publication/329564126_Development_of_Touchscreen_Displays_for_the_Gulfstream_G500_and_G600_Symmetry_Flight_Deck
* AIN Online — Collins Aerospace Flight-Deck Touchscreens (Boeing 777X): https://www.ainonline.com/aviation-news/business-aviation/2019-05-21/collins-touchscreens-proliferating-flight-decks

### 22.3 Medical, Cleanroom & Industrial
* Microchip Capacitive Touch Fundamentals: https://onlinedocs.microchip.com/oxy/GUID-7EC2A1B7-D9CD-4812-9F14-AE4A958E4C2F-en-US-8/GUID-38C48DF5-E6F2-443D-A3BC-19A5F46BC1F9.html
* Microchip Mutual-Capacitance Theory: https://onlinedocs.microchip.com/oxy/GUID-7EC2A1B7-D9CD-4812-9F14-AE4A958E4C2F-en-US-8/GUID-2DE8250A-F32E-45BC-8AC7-0E5F4A752865.html
* US Patent `US10712867B2` (Driven Shield / Moisture Immunity): https://patents.google.com/patent/US10712867B2/en
* Renesas Waterproof Self-Cap Driven Shield: https://www.renesas.com/en/blogs/introducing-waterproof-capacitance-solution-self-capacitive-touch-keys-wet-area
* NaCl / Saline Conductivity Reference: https://labproinc.com/blogs/chemicals-and-solvents/nacl
* University of Cambridge Capacitive Fluid Thesis/Paper: https://api.repository.cam.ac.uk/server/api/core/bitstreams/adfa30b4-ae2c-4c8f-8d3d-b5de68f43826/content
* IEC Webstore — `IEC 60601-1-2`: https://webstore.iec.ch/en/publication/2590
* `IEC 60601-1-2` Ed. 4.1 Medical EMC Overview: https://samd-solutions.de/wissen/emv-medizintechnik-iec-60601-1-2/en.html
* FDA 510(k) Summary `K261865` (Ed. 4.1 & AIM 7351731): https://www.accessdata.fda.gov/cdrh_docs/pdf26/K261865.pdf
* `IEC 61000-4-3` Radiated RF Immunity Guide: https://www.spilma.com/en/guides/iec-61000-4-3-radiated-rf-immunity
* `IEC 62366-1` Usability Engineering Guide: https://upengroup.com/iec-62366-usability-engineering/
* PCAP Glove Compatibility Engineering Note: https://touchwo.com/how-pcap-touch-screens-work-with-gloves/

### 22.4 Public Kiosks, ATMs, POS & Accessibility
* U.S. Access Board — ADA Chapter 7 (`§703`, `§707`): https://www.access-board.gov/ada/chapter/ch07/
* U.S. Access Board — ADA Chapter 3 Operable Parts (`§308`, `§309`): https://www.access-board.gov/ada/guides/chapter-3-operable-parts/
* 2010 ADA Standards for Accessible Design: https://www.ada.gov/law-and-regs/design-standards/2010-stds/
* Revised Section 508 ICT Standards (`§402`, `§407`): https://www.access-board.gov/ict/
* ACAA `14 CFR § 382.57` (Airport Kiosks): https://www.ecfr.gov/current/title-14/chapter-II/subchapter-D/part-382/subpart-D/section-382.57
* European Accessibility Act — Directive (EU) 2019/882: https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX%3A32019L0882
* EU Legal Summary of Directive 2019/882: https://eur-lex.europa.eu/EN/legal-content/summary/accessibility-of-products-and-services.html
* ETSI `EN 301 549` V4.1.1 (2026-09): https://www.etsi.org/deliver/etsi_en/301500_301599/301549/04.01.01_60/en_301549v040101p.pdf
* IK10 Vandal-Resistant Touch Screen Guide: https://www.eagle-touch.com/ik10-touch-screen-the-ultimate-guide/
* Choosing the Right IK Rating (`IEC 62262`): https://www.assured-systems.com/choosing-the-right-ik-rating-for-your-display/
* PCI SSC — Mobile Payments on COTS (`MPoC`): https://www.pcisecuritystandards.org/standards/mobile-payments-on-cots-mpoc/
* PCI SSC Blog — `MPoC` v1.1 Release: https://blog.pcisecuritystandards.org/pci-mobile-payments-on-cots-mpoc-standard-version-1-1-now-available
* PCI SSC Blog — `SPoC` FAQs: https://blog.pcisecuritystandards.org/new-faqs-on-software-based-pin-entry-on-cots
* Mypinpad — Randomized PIN-on-Glass & MPoC Analysis: https://mypinpad.com/news/pci-mpoc-standard-is-finally-taking-shape-what-more-needs-to-be-considered-to-ensure-it-gains-wider-and-more-rapid-market-acceptance
* Apple Tap to Pay PIN Accessibility Mode: https://support.apple.com/ro-ro/guide/business/abcb71e19fc3/web

### 22.5 Large-Format Tabletops & Multi-User Touch
* TUIO 1.1 Protocol Specification: https://www.tuio.org/?specification
* TUIO 2.0 Protocol Specification: https://www.tuio.org/?tuio20
* Kaltenbrunner — TUIO 2.0 Paper (ACM EICS 2018): https://tamlab.kunstuni-linz.at/wp-content/uploads/TUIO2_EICS2018.pdf
* FlatFrog InGlass™ Technology: https://www.flatfrog.com/inglass
* Samsung SUR40 Optical Sensor-in-Pixel LCD (PixelSense): https://news.samsung.com/global/cool-to-the-touch-samsung-electronics-first-to-mass-produce-optical-sensor-in-pixel-lcd-panel
* Dietz & Leigh — DiamondTouch (UIST 2001 / MERL TR2003-125): https://www.merl.com/publications/docs/TR2003-125.pdf
* Mayer, Le & Henze (ISS 2017) — Estimating Finger Orientation: https://www.medien.ifi.lmu.de/pubdb/publications/pub/mayer2017estimatingthe/mayer2017estimatingthe.pdf
* Le, Mayer & Henze (IUI 2019) — Finger Identification: https://www.medien.ifi.lmu.de/pubdb/publications/pub/le2019investigatingthe/le2019investigatingthe.pdf
* Schweigert et al. (2019) — `KnuckleTouch`: https://www.medien.ifi.lmu.de/pubdb/publications/pub/schweigert2019knuckletouchenabling/schweigert2019knuckletouchenabling.pdf
* Mayer et al. (2021) — Super-Resolution Capacitive Touchscreens: https://www.medien.ifi.lmu.de/pubdb/publications/pub/mayer2021superresolutioncapacitive/mayer2021superresolutioncapacitive.pdf

### 22.6 Emerging Touch & Surface-Haptic Modalities
* Surface Haptics Review (`arXiv:1912.08377`): https://arxiv.org/html/1912.08377v2
* Wiertlewski, Friesen & Colgate (*PNAS* 2016) — Ultrasonic Squeeze-Film Levitation: https://www.pnas.org/doi/pdf/10.1073/pnas.1603908113
* Marchuk et al. (2010) — Friction Measurements on LATPaD: https://peshkin.mech.northwestern.edu/publications/2010_Marchuk_FrictionMeasurementsOnALargeAreaTPaD.pdf
* Ultrasonic Friction Weber Fraction Study (`PMC5746570`): https://pmc.ncbi.nlm.nih.gov/articles/PMC5746570/
* Xu & Peshkin (2020) — Glass Thickness & Power Efficiency (`arXiv:2004.13864`): https://arxiv.org/html/2004.13864v1
* Bau et al. (UIST 2010) — `TeslaTouch` (Disney Research): https://la.disneyresearch.com/publication/teslatouch-electrovibration-for-touch-surfaces/
* Bau et al. (UIST 2010) — `TeslaTouch` (Chris Harrison Archive): https://chrisharrison.net/index.php/Research/TeslaTouch
* Hybrid Ultrasonic + Electroadhesion Active Force (`PMC8086864`): https://pmc.ncbi.nlm.nih.gov/articles/PMC8086864/
* Electrovibration Impedance & Closed-Loop Sensing (`PMC7591789`): https://pmc.ncbi.nlm.nih.gov/articles/PMC7591789/
* Qualcomm 3D Sonic Fingerprint Sensors: https://www.qualcomm.com/products/features/fingerprint-sensors
* Qualcomm 3D Sonic Max (`QFS2630`): https://www.qualcomm.com/products/catalog/3d-sonic-max
* Under-Display Fingerprint Sensor Overview: https://growthmarketreports.com/report/under-display-fingerprint-sensor-market
* Orbit Research Graphiti® Tactile Graphics Display: https://www.orbitresearch.com/products/blindness-products/tactile-graphic-displays/graphiti-a-breakthrough-in-non-visual-access-to-all-forms-of-graphical-information/
* Dot Inc. Dot Pad X: https://www.dotincorp.com/en/product/dotpadx
* SCHOTT UTG in Foldable Displays: https://www.schott.com/en-gb/expertise/applications/schott-utg-in-foldable-displays
* Android Fold-Aware Apps (`FoldingFeature`): https://developer.android.com/develop/adaptive-apps/guides/foldables/make-your-app-fold-aware
* Android `DisplayCutout` (`getWaterfallInsets`): https://developer.android.com/reference/android/view/DisplayCutout
* W3C Device Posture API (CR Draft, Nov 17, 2026): https://www.w3.org/TR/device-posture/
* Lien et al. (SIGGRAPH 2016) — Google Project Soli: https://modernmobile.cs.washington.edu/docs/soli.pdf

---

**Navigation:** [← Ch. 21: Domain Architectures (Editors, Canvases, Maps, Sheets, Games) & History](21_domain_architectures_and_history.md) | [Master Index](../README.md) | [Ch. 23: i18n, RTL Mirroring, Vertical Scripts, IMEs & Handedness →](23_i18n_rtl_vertical_scripts_and_ime.md)
