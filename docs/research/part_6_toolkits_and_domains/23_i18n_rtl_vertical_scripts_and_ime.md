<!-- Part 6 · UI Toolkits & Specialized Domains | Chapter 23 | Internal Section Prefix: §23 -->
> **Part 6 · UI Toolkits & Specialized Domains · Chapter 23** *(Internal section prefix: `§23`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 23: Internationalization (i18n), RTL/Bidirectional Gesture Mirroring, Vertical Scripts, Coordinate Systems, Handedness Asymmetry, and Script-Specific Touch Input Methods (IME)

> **Scope**: This section specifies the mathematical, normative, platform, and biomechanical rules required to localize touch-gesture engines beyond horizontal left-to-right (LTR) Latin assumptions. It covers bidirectional (RTL) gesture mirroring per Material Design 3 and Apple Human Interface Guidelines, CSSOM View scroll-coordinate convergence, physical-to-logical delta transformations across all 10 `direction × writing-mode` combinations, East Asian vertical reading and selection interactions, script-specific touch Input Method Editors (IMEs) and shape-writing algorithms, and global/situational handedness asymmetry.

---

## 23.1 Architectural Overview: Physical Digitizer Space vs. Logical Reading Space

Capacitive touchscreens, kernel input subsystems (`evdev`), native gesture frameworks, and W3C Pointer/Touch Events all report **physical screen coordinates**: $+x$ points right across the hardware display's logical orientation and $+y$ points down. User intent, however, is anchored in **four orthogonal reference frames** that cannot be collapsed into a single `isRTL` boolean:

1. **Inline text direction** (`direction: ltr | rtl`): governs reading flow within a line (e.g., Latin/Indic LTR vs. Arabic/Hebrew RTL).
2. **Block flow progression** (`writing-mode: horizontal-tb | vertical-rl | vertical-lr | sideways-rl | sideways-lr`): governs the axis along which successive lines or pages stack (e.g., Japanese *tategaki* right-to-left vs. Traditional Mongolian left-to-right).
3. **Physical-world & mechanical invariants**: controls grounded in analog transport mechanics (audio/video tape playheads), Euclidean geometry (pinch-zoom, 2D rotation), horology (clockwise dials), or cartography (north-up maps) **must bypass** script mirroring.
4. **Biomechanical & situational handedness**: governs thumb reach envelopes, swipe-arc curvature, touch-centroid offsets, and visual occlusion—independent of writing system (roughly 89% of both LTR and RTL readers are biologically right-handed, yet ~33% of one-handed phone sessions are performed with the left thumb).

```mermaid
flowchart LR
    HW["Physical Digitizer & OS Events (clientX/Y, dx, dy)"] --> CLASS{"Gesture Semantic Class"}
    CLASS -->|"Spatial / Media / Rotary Invariant"| PHYS["Bypass Mirroring (Maps, Media Scrub, Pinch, Rotate, Clock Dials)"]
    CLASS -->|"Navigation / Sequence / Progress"| XFORM["Coordinate Transform Layer (writing-mode x direction)"]
    XFORM --> DUAL{"Manipulation Metaphor"}
    DUAL -->|"Viewport / Content Sheet Drag"| CONTENT["Content-Advance Delta (-dInline, -dBlock)"]
    DUAL -->|"Thumb / Slider / Handle Drag"| HANDLE["Direct Handle Delta (+dInline, +dBlock)"]
    CONTENT --> SEM["Semantic Action Dispatch (inline-start / inline-end / block-start / block-end)"]
    HANDLE --> SEM
    HW -->|"Optional Side-Channel (arc sagitta, touch offset)"| BIO["Implicit Posture / Handedness Bias (Hit-target offset, scroll-angle gate)"]
    BIO -.->|"Invisible micro-correction only (never flip visible layout mid-session)"| XFORM
```

---

## 23.2 Bidirectional (RTL) Gesture Mirroring Rules

According to [Material Design 3: Bidirectionality & RTL](https://m3.material.io/foundations/layout/bidirectionality-rtl), over **2 billion people** read and write in right-to-left (RTL) scripts—including **Arabic** (العربية), **Hebrew** (עברית), **Persian/Farsi** (فارسی), **Urdu** (اردو), **Dhivehi/Thaana** (ދިވެހި), **Syriac** (ܣܘܪܝܝܐ), Pashto, Sorani Kurdish, Yiddish, and N'Ko.

The foundational principle shared by [Material Design 3](https://m3.material.io/foundations/layout/bidirectionality-rtl), [Material Design 2](https://m2.material.io/design/usability/bidirectionality.html), and [Apple Human Interface Guidelines: Right to Left](https://developer.apple.com/design/human-interface-guidelines/right-to-left) is:

- **Mirror** any gesture or control encoding **reading order, hierarchical navigation, sequential progress, or leading/trailing spatial grammar**.
- **Do not mirror** any gesture or control encoding **media tape transport, circular/clockwise time, geographic/Euclidean space, explicit physical direction, or right-handed tool ergonomics**.

### 23.2.1 Master Normative RTL Gesture Mirroring Matrix

Physical finger motion is stated using standard screen axes: `dx > 0` = finger moves **left-to-right** (`→`), `dx < 0` = finger moves **right-to-left** (`←`), `dy > 0` = finger moves **downward** (`↓`), `dy < 0` = finger moves **upward** (`↑`).

| Gesture / Control | Mirrors in RTL? | LTR Physical Gesture | RTL Physical Gesture | Material Design 3 / Android Rule | Apple HIG / iOS Rule |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **iOS Edge Back Swipe** | **YES** | Inward from **left** edge (`→`, `dx > 0`) | Inward from **right** edge (`←`, `dx < 0`) | N/A (see Android row below) | [`interactivePopGestureRecognizer`](https://developer.apple.com/documentation/uikit/uinavigationcontroller/interactivepopgesturerecognizer) activates from the **leading** screen edge (left in LTR, right in RTL). |
| **iOS Safari Forward Swipe** | **YES** | Inward from **right** edge (`←`, `dx < 0`) | Inward from **left** edge (`→`, `dx > 0`) | N/A | Mirrors to trailing screen edge (left in RTL) to match reading progression. |
| **Android System Back / Predictive Back** | **HYBRID** *(trigger bilateral; motion mirrored)* | Inward from **left OR right** edge | Inward from **left OR right** edge | Since Android 10 [Gesture Navigation](https://developer.android.com/develop/ui/views/touch-and-input/gestures/gesturenav), **both** edges trigger Back regardless of locale. Predictive Back animations, chevrons, and cross-activity exit transitions **mirror** in RTL ([M3](https://m3.material.io/foundations/layout/bidirectionality-rtl)). Mandatory migration/opt-out for apps targeting [Android 16 / API 36](https://developer.android.com/about/versions/16/behavior-changes-16). | N/A |
| **Navigation Drawer / Expanded Rail Edge Pull** | **YES** | Pull inward from **left** edge (`→`, `dx > 0`) | Pull inward from **right** edge (`←`, `dx < 0`) | Anchored to **leading** edge (right in RTL). Note conflict with Android bilateral back edge—reserve touch band via `setSystemGestureExclusionRects()` if needed. | Sidebars and split-view drawers open from **leading** edge (right in RTL). |
| **Horizontal Carousel / Tabs / `ViewPager` / Onboarding** | **YES** | Item 1 on left; drag **`←` (`dx < 0`)** to advance | Item 1 on right; drag **`→` (`dx > 0`)** to advance | [M2](https://m2.material.io/design/usability/bidirectionality.html): in RTL, "Item One" aligns right and users swipe **right** (`→`) to reveal subsequent tabs. `ViewPager2` and Compose `HorizontalPager` mirror automatically under `LayoutDirection.Rtl`. | `UICollectionView` (with flipped flow layout) and SwiftUI `TabView(.page)` flip page progression automatically. |
| **Book / Document Page Turn** | **YES** | Tap **right** edge or drag **`←` (`dx < 0`)** for next page | Tap **left** edge or drag **`→` (`dx > 0`)** for next page | Follows document binding / reading progression; mirrors in RTL books. | Mirrors via EPUB `page-progression-direction="rtl"` and `UIPageViewController` navigation orientation. |
| **List Row Swipe-to-Reveal Actions** | **YES** | Drag **`←`** reveals trailing actions (e.g., Delete on right); drag **`→`** reveals leading actions | Drag **`→`** reveals trailing actions (e.g., Delete on left); drag **`←`** reveals leading actions | [M3](https://m3.material.io/foundations/layout/bidirectionality-rtl): *"If a product includes a delete icon revealed when swiped from the right for LTR languages, the same should be possible on the left for RTL languages."* | [`leadingSwipeActionsConfigurationForRowAt:`](https://developer.apple.com/documentation/uikit/uitableviewdelegate/tableview(_:trailingswipeactionsconfigurationforrowat:)) & `trailingSwipeActionsConfigurationForRowAt:` (and SwiftUI `.swipeActions(edge: .leading \| .trailing)`) swap sides automatically. |
| **Horizontal Value / Volume / Reading-Page Sliders (`<input type="range">`)** | **YES** *(see locale exceptions)* | Min on left, max on right; drag **`→` (`dx > 0`)** to increase | Min on right, max on left; drag **`←` (`dx < 0`)** to increase | Mirrors track fill & speaker sound waves ([M2](https://m2.material.io/design/usability/bidirectionality.html)). **Exception ([M3](https://m3.material.io/foundations/layout/bidirectionality-rtl))**: in **Hebrew**, linear progress indicators & timelines remain LTR; in **Persian & Urdu**, graphs/charts remain LTR. | [HIG](https://developer.apple.com/design/human-interface-guidelines/right-to-left): *"Flip controls that show progress from one value to another… also be sure to reverse the positions of the accompanying glyphs."* |
| **Toggle Switches (`UISwitch`, M3 `Switch`)** | **YES** | `OFF` left, `ON` right; drag **`→` (`dx > 0`)** to enable | `OFF` right, `ON` left; drag **`←` (`dx < 0`)** to enable | Thumb position, track fill, and horizontal drag direction mirror along `inline-start` → `inline-end`. Row swaps label to right (`leading`), switch to left (`trailing`). Internal checkmark (`✓`) stays unflipped. | `UISwitch` & SwiftUI `Toggle` mirror thumb travel, drag direction, and `I`/`O` accessibility labels under RTL layout direction. |
| **Star Rating Scrub** | **YES** | Drag **`→`** from left to add stars | Drag **`←`** from right to add stars | Mirrors linear counting order. | [HIG](https://developer.apple.com/design/human-interface-guidelines/right-to-left) explicitly depicts 5-star row filling from right to left in Arabic & Hebrew. |
| **Browser History Overscroll Swipe** | **YES** | Drag **`→`** at left edge = Back; **`←`** at right edge = Forward | Drag **`←`** at right edge = Back; **`→`** at left edge = Forward | Controlled on Web via `overscroll-behavior-x` / `overscroll-behavior-inline` (note: OS-level edge back may still override). | Safari mirrors horizontal history swipe under RTL UI locale. |
| **Media Playback Scrubbing & Transport Controls** | **NO** | Left = earlier (`0:00`), right = later; drag **`→`** = seek forward | **Unchanged**: left = earlier (`0:00`), right = later; drag **`→`** = seek forward | [M3](https://m3.material.io/foundations/layout/bidirectionality-rtl): *"Media controls for video or audio players are always LTR."* Rationale ([M2](https://m2.material.io/design/usability/bidirectionality.html)): represents physical tape transport direction, not reading order. | Mark containers with [`UISemanticContentAttribute.playback`](https://developer.apple.com/documentation/uikit/uisemanticcontentattribute/playback) (*"Play, Rewind, or Fast Forward buttons or playhead scrubbers… aren't flipped"*). |
| **Circular Dials, Analog Clocks, Rotary Scrubbers** | **NO** | Clockwise = forward / increase | **Unchanged**: clockwise = forward / increase | [M3](https://m3.material.io/foundations/layout/bidirectionality-rtl): *"clocks still turn clockwise."* Circular refresh/progress arrows stay CW. (12h AM/PM label moves to left.) | [HIG](https://developer.apple.com/design/human-interface-guidelines/right-to-left): traditional clocks and circular time controls never flip. |
| **Pinch-to-Zoom & Two-Finger Rotation** | **NO** | Spread = zoom in, pinch = zoom out, CW angle = $+\theta$ | **Unchanged**: Euclidean isotropic manipulation | Spatial/geometric invariant; never mirrored. | Spatial/geometric invariant; never mirrored. |
| **2D Geographic Maps & Spatial Canvases** | **NO** | North = up, East = right; 1:1 finger pan | **Unchanged**: North = up, East = right; 1:1 finger pan | Maps represent physical Earth orientation; only overlay chrome (search bar, FAB, sheet alignment) mirrors. | Mark map/directional canvases with `UISemanticContentAttribute.spatial`. [HIG](https://developer.apple.com/design/human-interface-guidelines/right-to-left) explicitly shows flipping a globe as an error. |
| **Vertical Scrolling & Pull-to-Refresh** | **NO** | Drag **`↑`** (`dy < 0`) scrolls down; drag **`↓`** at top refreshes | **Unchanged** in `horizontal-tb` | Block progression stays top-to-bottom for all horizontal RTL scripts. | Block progression stays top-to-bottom. |
| **Explicit Physical-Direction Controls & Tool Icons** | **NO** | "Move right" arrow points right; D-pad right = right | **Unchanged**: physical left/right controls keep physical meaning | Slashes (`\`), physical keyboards, and right-handed tool handles (e.g., magnifying glass) stay unflipped ([M2](https://m2.material.io/design/usability/bidirectionality.html)). | [HIG](https://developer.apple.com/design/human-interface-guidelines/right-to-left): *"Preserve the direction of a control that refers to an actual direction or points to an onscreen area."* Backslash negation stays `\` in SF Symbols. |

### 23.2.2 Sub-Locale Exceptions Within RTL

Treating all RTL locales identically introduces subtle UX defects documented directly in [Material Design 3](https://m3.material.io/foundations/layout/bidirectionality-rtl) and [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/right-to-left):

- **Hebrew (`he`)**: Linear progress indicators and timelines retain **left-to-right** progression per M3 (unlike Arabic, where linear progress fills right-to-left). Hebrew uses Western Arabic numerals (`0–9`). Question-mark help icons are **not** mirrored (`?`), unlike Arabic (`؟`).
- **Persian/Farsi (`fa`) & Urdu (`ur`)**: Graphs and charts typically maintain **left-to-right** x-axes per M3; help/question-mark icons are mirrored (`؟`).
- **Numeric scrubbers & digits**: Digits inside a single number (e.g., `541`, phone numbers, credit cards, timestamps `12:30`) **never** reverse order in RTL (the Unicode Bidirectional Algorithm keeps weak numeric runs LTR). Only the *sequence* of separate scale labels along a mirrored slider reverses (e.g., `10 ... 5 ... 0` left-to-right in RTL). Note HTML `<input type="tel">` always defaults to LTR base direction ([MDN `dir`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/dir)).
- **Undo / Redo icon ambiguity**: Curved undo/redo arrows encode *both* circular time (CCW/CW) and linear reading flow (`←`/`→`). Per [M2 Bidirectionality](https://m2.material.io/design/usability/bidirectionality.html), pick one consistent metaphor (usually horizontal linear mirroring for text editors) and ensure gesture shortcuts (e.g., iOS three-finger swipe undo/redo) match it.
- **Mixed-script paragraph alignment**: Per [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/right-to-left), 1–2 line UI labels follow the app context direction, while **paragraphs of 3+ lines** align to the *language of the paragraph* itself; however, list rows maintain uniform alignment for visual scanning.

### 23.2.3 Destructive Swipe-to-Dismiss vs. Directional Triage Mapping

Custom gesture recognizers must **never** bind application business logic directly to `'swipeleft'` or `'swiperight'`. Separate two distinct list-item swipe patterns:

1. **Symmetric (Axis-Only) Dismissal** (e.g., notification banners, toast cards, dismissible snackbars): Dismissible by swiping past threshold in *either* horizontal direction (`|dx| > threshold`). Because dismissal carries no forward/backward polarity, it avoids both RTL confusion and left/right-thumb reach asymmetry.
2. **Asymmetric Logical Actions** (e.g., email triage, chat reply): Bind actions to logical slot identifiers **`start`** (`leading`) and **`end`** (`trailing`), decoupled from physical gesture direction:
   - **`revealStart`** (swipe finger toward `inline-end`: `→` in LTR, `←` in RTL): e.g., Mark Read, Pin, Reply, Snooze.
   - **`revealEnd`** (swipe finger toward `inline-start`: `←` in LTR, `→` in RTL): e.g., **Delete (destructive)**, Archive, Flag.

**Native & Web Isolation Escape Hatches for Non-Mirroring Subtrees**:

| Platform | How to Lock Media Scrubbers / Spatial Controls to LTR |
| :--- | :--- |
| **Web (HTML/CSS)** | Wrap `<audio>`/`<video>` transport bar and custom scrubber in `<div dir="ltr" class="media-controls">`. Explicitly reset `direction: ltr; writing-mode: horizontal-tb;`. |
| **iOS (UIKit)** | `view.semanticContentAttribute = .playback` (media) or `.spatial` (maps/directional controls). |
| **iOS (SwiftUI)** | `.environment(\.layoutDirection, .leftToRight)` scoped narrowly to the scrubber/transport view. |
| **Android (Views)** | `android:layoutDirection="ltr"` on the player control container. |
| **Android (Compose)** | `CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) { ... }`. |

---

## 23.3 CSS & DOM Coordinate Pitfalls in RTL & Vertical Writing Modes

### 23.3.1 Historical 3-Way `Element.scrollLeft` Fragmentation & CSSOM View Convergence

For over a decade, reading or writing `element.scrollLeft` inside an RTL container (`direction: rtl`) or vertical-RL container (`writing-mode: vertical-rl`) produced **three mutually incompatible coordinate conventions** across browsers (documented in [Chromium Issue 41319147](https://issues.chromium.org/41319147), [Igalia's analysis by Frédéric Wang](https://people.igalia.com/fwang/scrollable-elements-in-non-default-writing-modes/), and [`othree/jquery.rtl-scroll-type`](https://github.com/othree/jquery.rtl-scroll-type)).

Assume a scrollable container with `clientWidth = 100`, `scrollWidth = 300`, so total scrollable distance $M = \text{scrollWidth} - \text{clientWidth} = 200$:

| Convention (`rtlScrollType`) | Initial (Rightmost, `inline-start`) | Fully Scrolled Left (`inline-end`) | Delta When Scrolling Leftward (`→` finger drag) | Historical Browsers |
| :--- | :---: | :---: | :---: | :--- |
| **`negative` (CSSOM View Standard)** | `0` | **`-200`** (`-M`) | Decreases (`< 0`) | **Firefox 1+**, **Opera (Presto)**, **Modern Safari / WebKit** *(matched Gecko by May 2018)*, **Chrome / Edge / WebView Android 85 (Finch) / 86+ (default)**, **Samsung Browser 14+** |
| **`default` (Positive Reverse-Origin)** | `+200` (`+M`) | `0` | Decreases (`< 0`) | **Pre-2017 WebKit**, **Chrome / Opera (Blink) ≤ 84**, **Edge (Blink) 79–85**, **IE 6** |
| **`reverse` (Positive Inverted)** | `0` | `+200` (`+M`) | Increases (`> 0`) | **IE 8–11**, **Legacy Edge (EdgeHTML 12–18)** |

**Verified Convergence Timeline**:
- **W3C CSSOM View Module** ([`cssom-view-1`](https://www.w3.org/TR/cssom-view-1/)) standardized on the **`negative`** model: initial scroll position (`scrollLeft`, `scrollTop`) is always **`0`** at the content's start corner; `scrollLeft` is **non-negative** (`[0, +M]`) when content overflows rightward and **non-positive** (`[-M, 0]`) when content overflows leftward; `scrollTop` is **non-negative** when content overflows downward and **non-positive** when content overflows upward.
- **Gecko (Firefox)** implemented `negative` from early releases ([MDN `Element.scrollLeft`](https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollLeft)).
- **WebKit (Safari)** originally used `default` (which Blink inherited upon forking in 2013), then switched to `negative` matching Gecko **by May 2018** (confirmed in [Chromium Issue 41319147, comment #7 & #9](https://issues.chromium.org/41319147)).
- **Blink (Chromium)** previously had an internal split: negative `scrollLeft` on document-level root scrollers, positive `default` on inner `overflow` elements. Igalia landed the `ScrollOrigin` fix (`current_scrollLeft = old_scrollLeft - ScrollOrigin().X()`) behind a flag in October 2019, enabled it by default via **Finch trial in Chrome 85** (August 2020; feature *"Interoperable Element's scrollLeft and scrollTop in non-default writing modes"*), and flipped the flag on by default on tip-of-tree in **Chrome 86 / Edge 86 / WebView Android 86** (Samsung Browser 14) ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollLeft), [Chromium Issue 41319147, comment #26](https://issues.chromium.org/41319147)).

**Three Residual Cross-Browser Quirks Even After Convergence**:
1. **Safari rubber-band overscroll out-of-bounds values**: Per [MDN `Element.scrollLeft`](https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollLeft), Safari updates `scrollLeft` *beyond* `[ -M, 0 ]` during elastic bounce (e.g., returning **positive** `+12` when overscrolling past the right-hand start edge in RTL, or `< -M` past the left-hand end edge) unless disabled via `overscroll-behavior: none`. Always clamp `scrollLeft` before computing page indices or virtualized list ranges!
2. **Scrollbar side placement in `vertical-rl`**: CSSOM View does not mandate which side receives the vertical scrollbar; Firefox places it on the **left** in `vertical-rl`, while Chrome and Safari place it on the **right** ([Igalia analysis](https://people.igalia.com/fwang/scrollable-elements-in-non-default-writing-modes/)). This affects `clientLeft` and hit-test box margins near viewport edges.
3. **Subpixel & scroll-snap rounding at resting origin**: On high-DPI displays, `scrollLeft` is a floating-point double and may settle at `-0.5`, `+0.33`, or `1` px near the RTL origin (e.g., Twitter/X report on [Chromium Issue 41319147, comment #28](https://issues.chromium.org/41319147)). Use an epsilon tolerance (`Math.abs(scrollLeft) <= 1`) rather than strict `scrollLeft === 0` when testing whether a container is at its start boundary.

#### Complete 10-Mode Scroll Coordinate & Axis Reference Table

With $M_x = \max(0, \text{scrollWidth} - \text{clientWidth})$ and $M_y = \max(0, \text{scrollHeight} - \text{clientHeight})$ under the standard CSSOM View model (per [W3C CSS Writing Modes Level 4](https://www.w3.org/TR/css-writing-modes-4/) and [Igalia](https://people.igalia.com/fwang/scrollable-elements-in-non-default-writing-modes/)):

| `writing-mode` | `direction` | Typical Scripts / Use | Inline Vector $\hat{e}_{\text{inline}}$ | Block Vector $\hat{e}_{\text{block}}$ | Initial Rendered Corner | `scrollLeft` Range | `scrollTop` Range |
| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| `horizontal-tb` | `ltr` | Latin, Indic, Thai, Cyrillic, Greek, *Yokogaki* CJK, Hangul | `(+1, 0)` `→` | `(0, +1)` `↓` | Top-Left | `[0, +Mx]` | `[0, +My]` |
| `horizontal-tb` | `rtl` | Arabic, Hebrew, Persian, Urdu, Dhivehi, Syriac | `(-1, 0)` `←` | `(0, +1)` `↓` | Top-Right | `[-Mx, 0]` | `[0, +My]` |
| `vertical-rl` | `ltr` | Japanese *Tategaki*, Traditional & Classical Chinese | `(0, +1)` `↓` | `(-1, 0)` `←` | Top-Right | `[-Mx, 0]` | `[0, +My]` |
| `vertical-rl` | `rtl` | BiDi RTL runs inside `vertical-rl` | `(0, -1)` `↑` | `(-1, 0)` `←` | Bottom-Right | `[-Mx, 0]` | `[-My, 0]` |
| `vertical-lr` | `ltr` | Traditional Mongolian, Manchu, Sibe | `(0, +1)` `↓` | `(+1, 0)` `→` | Top-Left | `[0, +Mx]` | `[0, +My]` |
| `vertical-lr` | `rtl` | BiDi RTL runs inside `vertical-lr` | `(0, -1)` `↑` | `(+1, 0)` `→` | Bottom-Left | `[0, +Mx]` | `[-My, 0]` |
| `sideways-rl` | `ltr` | Rotated 90° CW table headers / book spines | `(0, +1)` `↓` | `(-1, 0)` `←` | Top-Right | `[-Mx, 0]` | `[0, +My]` |
| `sideways-rl` | `rtl` | Rotated 90° CW RTL labels | `(0, -1)` `↑` | `(-1, 0)` `←` | Bottom-Right | `[-Mx, 0]` | `[-My, 0]` |
| `sideways-lr` | `ltr` | Rotated 90° **CCW** axis labels / spines *(reads bottom→top!)* | **`(0, -1)` `↑`** | `(+1, 0)` `→` | **Bottom-Left** | `[0, +Mx]` | **`[-My, 0]`** |
| `sideways-lr` | `rtl` | Rotated 90° **CCW** RTL labels *(reads top→bottom!)* | **`(0, +1)` `↓`** | `(+1, 0)` `→` | **Top-Left** | `[0, +Mx]` | **`[0, +My]`** |

> **Browser support note for `sideways-rl` and `sideways-lr`**: Defined in [CSS Writing Modes Level 4](https://www.w3.org/TR/css-writing-modes-4/), supported in **Firefox 43**, **Chrome 132 / Edge 132**, and **Safari 18.4** (achieving full cross-engine support in 2025; [MDN `writing-mode`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/writing-mode)). `horizontal-tb`, `vertical-rl`, and `vertical-lr` have been widely supported since ~2015–2016 (Safari 9, Firefox 41, Chrome 48).

### 23.3.2 Physical `PointerEvent` & `touch-action` vs. Logical CSS Properties

A pervasive i18n bug is assuming `touch-action` follows `dir="rtl"` or `writing-mode: vertical-rl`. It **does not**. Per [W3C Pointer Events](https://www.w3.org/TR/pointerevents/) and [MDN `touch-action`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action):

- All directional `touch-action` keywords (`pan-x`, `pan-y`, `pan-left`, `pan-right`, `pan-up`, `pan-down`) are **physical viewport directions**.
- Moreover, directional `pan-*` names specify the **content scroll direction**, which is the **opposite of finger movement**:
  - `touch-action: pan-left` lets the browser handle a gesture that scrolls content **leftward** (revealing elements to the left, i.e., **finger dragging right**, `dx > 0`).
  - `touch-action: pan-right` lets the browser handle a gesture that scrolls content **rightward** (i.e., **finger dragging left**, `dx < 0`).
  - `touch-action: pan-up` allows **finger dragging down** (`dy > 0`); `touch-action: pan-down` allows **finger dragging up** (`dy < 0`).
- Logical `touch-action` keywords (e.g., `pan-inline`, `pan-block`) do **not** exist in shipping Pointer Events; they are an open i18n community proposal tracked in [`w3c/alreq#289`](https://github.com/w3c/alreq/issues/289) (April 2025). Work around this today with the `:dir()` pseudo-class or explicit writing-mode classes:

```css
/* Swipeable list row in LTR vs. RTL: permit browser vertical scroll + only
   the non-action horizontal direction (note finger-vs-scroll inversion!) */
.swipe-row:dir(ltr) {
  touch-action: pan-y pan-left;  /* browser ignores finger dragging left (pan-right) so JS handles trailing reveal */
}
.swipe-row:dir(rtl) {
  touch-action: pan-y pan-right; /* browser ignores finger dragging right (pan-left) so JS handles trailing reveal */
}

/* Vertical-rl Japanese horizontal-paging document: allow browser horizontal
   scroll (block axis) while JS handles vertical inline gestures */
.tategaki-reader {
  writing-mode: vertical-rl;
  touch-action: pan-x;
  overscroll-behavior-block: contain; /* suppresses horizontal bounce/chaining in vertical-rl! */
  scroll-snap-type: block mandatory;  /* snaps columns/pages along horizontal block axis! */
}
```

**Physical vs. Logical Touch & Scroll API Matrix**:

| Property / API | Reference Frame | Mirrors with `dir="rtl"`? | Rotates with `vertical-rl`? | Browser Compatibility Notes |
| :--- | :---: | :---: | :---: | :--- |
| `PointerEvent.clientX / clientY` | **Physical** | No | No | Always `+x` right, `+y` down. |
| `touch-action: pan-left / pan-right / pan-up / pan-down` | **Physical** | **No** | **No** | Use `:dir(rtl)` / attribute selectors. (`pan-x pan-y` are also physical.) |
| `Element.scrollLeft / scrollTop` | **Physical sign, logical origin** | Origin moves right (`[-Mx, 0]`) | Origin moves top-right (`[-Mx, 0]`) | Relative delta (`new - old`) is always `+` rightward / downward. |
| `overscroll-behavior-x / -y` | **Physical** | No | No | Baseline widely available. |
| [`overscroll-behavior-inline / -block`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overscroll-behavior-inline) | **Logical** | Axis unchanged | **Yes** (`inline` becomes Y, `block` becomes X) | `auto` / `contain` / `none`: Chrome 77, Edge 79, Firefox 73, Safari 16. (`chain` keyword: Chrome 150, Firefox 157, Safari unsupported.) |
| [`scroll-snap-type: inline / block`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-snap-type) | **Logical** | Snaps from inline-start | **Yes** | Use `inline`/`block` instead of `x`/`y` for writing-mode-agnostic carousels. |
| `scroll-margin-inline / -block`, `scroll-padding-inline / -block` | **Logical** | **Yes** (`-start`/`-end` swap) | **Yes** | Baseline widely available. |
| `overflow-inline / overflow-block` | **Logical** | Axis unchanged | **Yes** | Widely supported in modern engines. |

### 23.3.3 Production TypeScript Delta Transformation & Legacy Scroll Detector

> **Performance warning**: Never call `getComputedStyle(el)` inside a `pointermove` listener on every frame—it can trigger style recalculation and layout thrashing. Resolve and cache `WritingModeAxes` once on `pointerdown` (or on locale/layout change).

```ts
export type CssDirection = 'ltr' | 'rtl';
export type CssWritingMode =
  | 'horizontal-tb'
  | 'vertical-rl'
  | 'vertical-lr'
  | 'sideways-rl'
  | 'sideways-lr';

export type LogicalDirection =
  | 'inline-start'
  | 'inline-end'
  | 'block-start'
  | 'block-end';

export interface WritingModeAxes {
  /** Unit vector pointing from inline-start to inline-end in physical px. */
  readonly inlineX: -1 | 0 | 1;
  readonly inlineY: -1 | 0 | 1;
  /** Unit vector pointing from block-start to block-end in physical px. */
  readonly blockX: -1 | 0 | 1;
  readonly blockY: -1 | 0 | 1;
  /** True when scrollLeft overflows leftward (values lie in [-maxX, 0]). */
  readonly negativeScrollX: boolean;
  /** True when scrollTop overflows upward (values lie in [-maxY, 0]). */
  readonly negativeScrollY: boolean;
}

export interface LogicalDelta {
  /**
   * Finger displacement projected onto logical reading axes.
   * Use for DIRECT HANDLE manipulation (range slider thumbs, toggle switches,
   * text selection drag handles, rating scrubs).
   * +fingerInline = finger moved toward inline-end.
   */
  readonly fingerInline: number;
  readonly fingerBlock: number;
  /**
   * Negated displacement representing forward progress through content
   * under natural direct-manipulation scrolling/paging.
   * Use for CAROUSELS, TABS, BOOK PAGES, and CUSTOM SCROLLERS.
   * +contentAdvanceInline = reveals content further toward inline-end.
   */
  readonly contentAdvanceInline: number;
  readonly contentAdvanceBlock: number;
}

/**
 * Resolves physical-to-logical basis vectors for all 10 standard combinations
 * of CSS `writing-mode` (Level 4) and `direction`.
 */
export function resolveWritingModeAxes(
  writingMode: CssWritingMode,
  direction: CssDirection,
): WritingModeAxes {
  const dirSign: 1 | -1 = direction === 'rtl' ? -1 : 1;

  switch (writingMode) {
    case 'horizontal-tb':
      return {
        inlineX: dirSign,
        inlineY: 0,
        blockX: 0,
        blockY: 1,
        negativeScrollX: direction === 'rtl',
        negativeScrollY: false,
      };
    case 'vertical-rl':
    case 'sideways-rl':
      return {
        inlineX: 0,
        inlineY: dirSign,
        blockX: -1,
        blockY: 0,
        negativeScrollX: true,
        negativeScrollY: direction === 'rtl',
      };
    case 'vertical-lr':
      return {
        inlineX: 0,
        inlineY: dirSign,
        blockX: 1,
        blockY: 0,
        negativeScrollX: false,
        negativeScrollY: direction === 'rtl',
      };
    case 'sideways-lr': {
      // Rotated 90 deg CCW: LTR inline runs bottom-to-top (-Y);
      // RTL reverses inline to top-to-bottom (+Y). Block runs left-to-right (+X).
      const inlineY: 1 | -1 = direction === 'ltr' ? -1 : 1;
      return {
        inlineX: 0,
        inlineY,
        blockX: 1,
        blockY: 0,
        negativeScrollX: false,
        negativeScrollY: direction === 'ltr',
      };
    }
  }
}

/** Read and cache on `pointerdown` — avoid calling inside `pointermove`. */
export function readElementAxes(element: Element): WritingModeAxes {
  const style = getComputedStyle(element);
  const direction: CssDirection = style.direction === 'rtl' ? 'rtl' : 'ltr';
  const rawMode = style.writingMode;
  const writingMode: CssWritingMode =
    rawMode === 'vertical-rl' ||
    rawMode === 'vertical-lr' ||
    rawMode === 'sideways-rl' ||
    rawMode === 'sideways-lr'
      ? rawMode
      : 'horizontal-tb';
  return resolveWritingModeAxes(writingMode, direction);
}

/** Maps physical PointerEvent deltas (dx, dy) into logical reading coordinates. */
export function mapPhysicalDeltaToLogical(
  dx: number,
  dy: number,
  axes: WritingModeAxes,
): LogicalDelta {
  const fingerInline = dx * axes.inlineX + dy * axes.inlineY;
  const fingerBlock = dx * axes.blockX + dy * axes.blockY;
  return {
    fingerInline,
    fingerBlock,
    contentAdvanceInline: -fingerInline,
    contentAdvanceBlock: -fingerBlock,
  };
}

/** Classifies a finger-displacement vector into its dominant logical direction. */
export function classifyLogicalFingerDirection(
  dx: number,
  dy: number,
  axes: WritingModeAxes,
): LogicalDirection {
  const { fingerInline, fingerBlock } = mapPhysicalDeltaToLogical(dx, dy, axes);
  if (Math.abs(fingerInline) >= Math.abs(fingerBlock)) {
    return fingerInline >= 0 ? 'inline-end' : 'inline-start';
  }
  return fingerBlock >= 0 ? 'block-end' : 'block-start';
}

export type LegacyRtlScrollType = 'negative' | 'default' | 'reverse';
let cachedRtlScrollType: LegacyRtlScrollType | null = null;

/**
 * Detects legacy pre-2020 RTL scrollLeft convention without writing positive
 * offsets (avoids false-positive Chromium use-counter warnings documented by Igalia).
 * Modern Chrome 86+, Edge 86+, Firefox 1+, and Safari (since 2018) return 'negative'.
 */
export function detectRtlScrollType(): LegacyRtlScrollType {
  if (cachedRtlScrollType !== null) {
    return cachedRtlScrollType;
  }
  if (typeof document === 'undefined' || !document.body) {
    return 'negative';
  }
  const outer = document.createElement('div');
  const inner = document.createElement('div');
  outer.dir = 'rtl';
  outer.style.cssText =
    'position:fixed;top:-9999px;width:4px;height:1px;overflow:scroll;visibility:hidden;';
  inner.style.cssText = 'width:10px;height:1px;';
  outer.appendChild(inner);
  document.body.appendChild(outer);

  if (outer.scrollLeft > 0) {
    cachedRtlScrollType = 'default'; // Legacy Blink/WebKit: starts at +max
  } else {
    outer.scrollLeft = -1;
    cachedRtlScrollType = outer.scrollLeft < 0 ? 'negative' : 'reverse';
  }
  document.body.removeChild(outer);
  return cachedRtlScrollType;
}

/**
 * Returns non-negative logical scroll progress [0, maxScroll] from inline-start,
 * clamping Safari elastic rubber-band overscroll out-of-bounds values.
 */
export function getClampedInlineScrollProgress(
  element: HTMLElement,
  axes: WritingModeAxes,
): number {
  const isHorizontalInline = axes.inlineX !== 0;
  if (isHorizontalInline) {
    const max = Math.max(0, element.scrollWidth - element.clientWidth);
    if (!axes.negativeScrollX) {
      return Math.min(max, Math.max(0, element.scrollLeft));
    }
    const mode = detectRtlScrollType();
    const raw =
      mode === 'negative'
        ? -element.scrollLeft
        : mode === 'default'
          ? max - element.scrollLeft
          : element.scrollLeft;
    return Math.min(max, Math.max(0, raw));
  }
  const max = Math.max(0, element.scrollHeight - element.clientHeight);
  const raw = axes.negativeScrollY ? -element.scrollTop : element.scrollTop;
  return Math.min(max, Math.max(0, raw));
}
```

---

## 23.4 Vertical Writing Modes & East Asian Reading Gestures

Vertical typography is defined normatively by [W3C CSS Writing Modes Level 3](https://www.w3.org/TR/css-writing-modes-3/) and [Level 4](https://www.w3.org/TR/css-writing-modes-4/), informed by W3C's script-specific layout specifications: [Requirements for Japanese Text Layout (`jlreq`)](https://www.w3.org/TR/jlreq/) and [Requirements for Chinese Text Layout (`clreq`)](https://www.w3.org/TR/clreq/).

### 23.4.1 Vertical Script Taxonomy

- **Japanese *Tategaki* (縦書き, `writing-mode: vertical-rl`)**: Characters run top-to-bottom within vertical columns; columns progress **right-to-left**. Dominant for novels (*bunkobon*), newspapers, manga speech bubbles, and literary magazines. Contrasts with ***Yokogaki* (横書き, `horizontal-tb`)**, standard for technical books, web UIs, and scientific papers. Latin runs inside `vertical-rl` rotate 90° clockwise by default (`text-orientation: mixed`), unless forced upright (`text-orientation: upright`) or horizontally grouped inside one `1em` square (*tate-chū-yoko*, `text-combine-upright: all` for 2-digit numbers like `25`).
- **Traditional Chinese (`vertical-rl`) & Classical Chinese**: Widely used in Taiwan and Hong Kong for print and digital literature (e.g., MooInk e-readers, EPUB novels); mainland Simplified Chinese is predominantly `horizontal-tb` except in classical editions and display typography.
- **Traditional Mongolian & Manchu (`writing-mode: vertical-lr`)**: Characters run top-to-bottom within vertical columns, but columns progress **left-to-right**! Unlike CJK vertical scripts, Mongolian additionally requires **contextual cursive glyph shaping** along the vertical spine. Importantly, its page progression is **LTR**, *not* RTL—a classic pitfall when developers equate "vertical" with "right-to-left"!

### 23.4.2 E-Reader, Manga, & Webtoon Pagination Gesture Mapping

In [W3C EPUB 3.3](https://www.w3.org/TR/epub-33/) (and [EPUB 3.4](https://www.w3.org/TR/epub-34/)), book-level page progression is declared separately from text flow via the OPF `<spine page-progression-direction="ltr | rtl | default">` attribute. In Kindle Publishing Guidelines, horizontal-LTR, horizontal-RTL, and vertical-RTL map explicitly to page-turn polarity.

> **Terminology warning**: Users frequently say *"swipe left to go forward"* ambiguously (meaning either "flip the page *toward* the left" or "tap/pull from the left"). Gesture specifications must always state **explicit physical finger velocity (`dx`, `dy`)** separately from **tap-zone edge**.

| Publication Format | Binding (*Japanese*) | CSS `writing-mode` + `direction` | EPUB 3 `page-progression-direction` | Tap Zone for **Next Page** | Physical Finger Drag for **Next Page** *(natural sheet drag)* |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **Western / *Yokogaki* / Simplified CN Book** | Left-bound (*hidari-biraki*, 左開き) | `horizontal-tb` + `ltr` | `ltr` | **Right** edge | **`←` Right-to-Left** (`dx < 0`, pulls next page from right) |
| **Arabic / Hebrew Book** | Right-bound | `horizontal-tb` + `rtl` | `rtl` | **Left** edge | **`→` Left-to-Right** (`dx > 0`, pulls next page from left) |
| **Japanese *Tategaki* / Traditional CN Novel / Manga** | Right-bound (*migi-biraki*, 右開き) | `vertical-rl` + `ltr` | `rtl` | **Left** edge | **`→` Left-to-Right** (`dx > 0`, pulls next page from left) |
| **Traditional Mongolian Book** | Left-bound | `vertical-lr` + `ltr` | `ltr` | **Right** edge | **`←` Right-to-Left** (`dx < 0`, pulls next page from right) |
| **Webtoon / Vertical-Scroll Manga (*Manhwa*)** | Continuous strip (no spine) | `horizontal-tb` (inside vertical stack) | Vertical scroll | Bottom zone (optional) | **`↑` Bottom-to-Top** (`dy < 0`, continuous infinite scroll) |

**Rise of Vertical-Scroll Manga (Webtoons) as a Touch Ergonomic & i18n Simplification**: Originating in South Korea in the early 2000s (and widely adopted on Japanese platforms like Piccoma and Shonen Jump+), fixed-width continuous vertical scrolling eliminates two major touch-gesture failures of print-derived paged manga on narrow phones: (1) accidental page-turn triggers when panning a zoomed panel horizontally, and (2) costly panel/manuscript reversal when localizing *migi-biraki* manga for international LTR markets.

### 23.4.3 Vertical Form Controls

Modern browsers orient native `<input type="range">`, `<progress>`, `<meter>`, `<textarea>`, and `<select multiple>` using standard CSS `writing-mode` + `direction` rather than deprecated non-standard attributes (`appearance: slider-vertical` in legacy Blink/WebKit or `orient="vertical"` in legacy Firefox; [MDN: Creating vertical form controls](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Writing_modes/Vertical_controls)):

- `writing-mode: vertical-rl; direction: ltr;` → `<input type="range">` min at **top**, max at **bottom** (drag `↓` to increase).
- `writing-mode: vertical-rl; direction: rtl;` (or `writing-mode: sideways-lr; direction: ltr;`) → `<input type="range">` min at **bottom**, max at **top** (drag `↑` to increase — conventional audio fader behavior!).

### 23.4.4 Text Selection Drag Handles & Rendering Pitfalls in `vertical-rl`

In `horizontal-tb`, OS teardrop/lollypop selection grab points sit left (`start`) and right (`end`), and dragging across lines moves vertically (`dy`). In `vertical-rl`, **every hit-test and handle axis transposes**:

- The **start** handle anchors to the **top** of the first selected glyph; the **end** handle anchors to the **bottom** of the last glyph.
- Extending selection **within a line** drags vertically (`dy > 0` extends forward); extending **across lines** drags horizontally **right-to-left** (`dx < 0` moves into subsequent columns!).
- Touch magnifiers / edit callout menus (`Copy / Look Up / Highlight`) that naively anchor vertically above the selection bounding box can obscure the top start handle or neighboring ruby (*furigana*) annotations unless offset along the block axis.

**Native & Browser Engine Pitfalls**:
- **CoreText / Native Reader Coordinate Inversion**: Even in Apple's CoreText vertical layout path, API parameters retain horizontal names (`ascent`, `descent`, `CTLineGetOffsetForStringIndex`), yet `offset` measures vertical inline progress down the column—causing cascading bugs across link hit-testing, selection handle anchors, and underline annotation rectangles unless every geometry helper transposes axes explicitly ([Yuedu CoreText Engineering Post, 2026](https://chang-jui-lin.github.io/Yuedu-reader/2026/05/20/from-webview-to-coretext/)).
- **WebKit / Safari Ongoing Vertical Fixes**: Historical WebKit edge cases have required continuous fixes through recent releases—including inter-character ruby sizing in `vertical-rl`, `position: fixed` element mispositioning on RTL `vertical-rl` pages, `text-combine-upright` letter-spacing ignoring ([Safari 26.4 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_4-release-notes)), and empty editable flex containers failing to reserve block-size in vertical writing modes (Safari 27.3 beta).
- **Gecko (Firefox) Decoration & TCY Bugs**: Vertical underline/emphasis painting across mixed font sizes and `text-combine-upright: all` advance-height overflow required dedicated tracking ([Bugzilla #1229743](https://bugzilla.mozilla.org/show_bug.cgi?id=1229743), [#1097499](https://bugzilla.mozilla.org/show_bug.cgi?id=1097499)).
- **WebView Fallback for Custom E-Readers**: Because mobile browser selection handles in `vertical-rl` frequently clip inside CSS multi-column (`column-width`) pagination or invert swap-crossing logic when dragged backward across a column break, production Japanese e-readers commonly disable native selection (`user-select: none`) and synthesize custom `Range` / `caretPositionFromPoint()` touch-drag handles mapped via `resolveWritingModeAxes()`.

---

## 23.5 Script-Specific Touch Input Methods (IME) & Keyboard Gestures

### 23.5.1 Japanese 12-Key Kana Flick Input (*Furikku Nyūryoku*, フリック入力)

Japanese *kana* maps almost losslessly onto a 2D radial gesture matrix: the traditional ***gojūon* (五十音)** syllabary contains **10 consonant rows** (`あ か さ た な は ま や ら わ`) × **5 vowels** (`a, i, u, e, o`), matching a 3×4 numeric keypad's 10 letter keys × **5 touch gestures** (1 stationary tap + 4 cardinal flicks).

- **Historical Lineage**: Its earliest documented precursor is **Hanabi**, released in **1998** for Apple Newton OS (Japanese patent application `特許平10-285333`; [Wikipedia: フリック入力](https://ja.wikipedia.org/wiki/%E3%83%95%E3%83%AA%E3%83%83%E3%82%AF%E5%85%A5%E5%8A%9B)). Apple popularized the layout on capacitive smartphones by adopting the 12-key Kana flick keyboard on the iPhone in **2008** (iPhone OS 2.0 / iPhone 3G launch), followed by Google Japanese Input (now Gboard), Sony POBox Touch, OpenWnn/iWnn (including Simeji), JustSystems ATOK, and Windows Phone 7.5+. Related Japanese patents include JP 4694579, 4907612, 4969710, 4979100, and 5210471.
- **Prevalence**: Academic text-entry literature cites approximately **80%** of young Japanese smartphone users relying on flick input daily (Yokoyama et al., [*JoyFlick*](https://inria.hal.science/hal-04292388v1/document)), making it a rare culturally dominant mobile input paradigm outside QWERTY/glide typing.

#### 5-Way Radial Gesture Geometry (*Clockwise from Left*)

Holding a key reveals a cross-shaped ("flower") popup menu; expert users execute the flick **open-loop** before the popup renders. For the `あ` (`a`) and `か` (`k`) keys:

```text
             [ う / く ]  (u-row: UP, -Y, -135° to -45°)
                  ▲
                  │
[ い / き ] ◄── ( あ / か ) ──► [ え / け ]  (e-row: RIGHT, +X, -45° to +45°)
(i-row: LEFT)   TAP = a-row
135° to -135°   (r < r_dead)
                  │
                  ▼
             [ お / こ ]  (o-row: DOWN, +Y, +45° to +135°)
```

*(Mnemonic: center `a`, then **left** `i`, moving **clockwise** through `u` [up], `e` [right], `o` [down].)*

- **Modifier key (`゛゜小`)**: Tapped after committing a base kana to cycle voiced *dakuten* (`か→が`), semi-voiced *handakuten* (`は→ぱ`), or small kana (`つ→っ`, `や→ゃ`).
- **Flick-Only Mode (*furikku nomi*)**: Disables legacy feature-phone multi-tap cycling (*toggle input*, where tapping `あ` three times yields `う`). Without flick-only mode, typing two consecutive *a*-row kana (e.g., `ああ` or `たた`) requires either waiting for a commit timeout or tapping the right-arrow advance key. Enabling flick-only eliminates that delay entirely.
- **Compound Single-Stroke Variants — Turn-Flick & Curve-Flick**:
  - **Turn-Flick (*tān furikku*, ターンフリック)**: Introduced in Android's *Arte on Mozc* keyboard (Umineko Design, March 2017; simplified *TFBi* mode March 2020; [PR TIMES](https://prtimes.jp/main/html/rd/p/000000001.000024473.html), [TFBi release](https://prtimes.jp/main/html/rd/p/000000016.000024473.html)), and **Curve-Flick (*kābu furikku*, カーブフリック)** in Windows 10.
  - Instead of lifting to tap `゛゜小` as a separate keystroke, the user flicks radially to pick the vowel and then **bends clockwise or counterclockwise** mid-stroke to attach *dakuten*, *handakuten*, or small-kana state in a single continuous touch trace.
- **Distance Thresholds, Error Modes, & Probabilistic Decoding**:
  - Production Japanese IMEs separate *tap* (`r < r_dead`) from *flick* (`r >= r_dead`) using a dead-zone radius tuned to a fraction of key width/height (exposed as a user-adjustable *"flick sensitivity"* slider in Gboard/ATOK) and four 90° angular sectors split at the ±45° diagonals (`atan2(dy, dx)`).
  - **Primary error sources**: (1) *undershoot* near `r_dead` (flick misclassified as *a*-row tap), (2) *thumb-arc angular skew* (single-handed thumb sweeps rotate diagonal directions relative to screen axes, especially on the outer left/right columns), and (3) *touchdown slip* on adjacent keys during fast rapid-fire entry.
  - **Trajectory Modeling**: [Hagiya et al.](https://www.researchgate.net/publication/273364327_HMM-Based_Probabilistic_Flick_Keyboard_Adaptable_to_Individual_User) modeled full touch-and-flick trajectories using Hidden Markov Models (HMMs): a user-dependent HMM reduced flick error rate by **28.3%**, while Maximum-Likelihood Linear Regression (MLLR) adaptation from just **10 words** cut error rate by **16.6%** and increased typing speed by **11.9%**.

### 23.5.2 Chinese Touch Input Methods

Because Chinese logographs (*hanzi*) lack a compact alphabet and exhibit high homophony, mobile touch IMEs combine **entry encoding** with a **scrollable/expandable candidate bar** (horizontal drag to browse; downward drag or chevron tap to expand into a full grid):

| IME Class | Touch Layout & Mechanic | Key Trade-offs |
| :--- | :--- | :--- |
| **QWERTY Pinyin (26-key)** | Full phonetic spelling (`nihao` → `你好`), sentence-level neural conversion, supports glide typing. | High precision on large screens; smaller tap targets for one-handed use. |
| **9-Key / T9 Pinyin (*Jiǔgōnggé*)** | 3×3 phonetic letter clusters + left-side syllable disambiguation strip. | Large thumb-friendly keys; relies heavily on statistical language model to disambiguate sequences. |
| **Wubi (五笔, 86/98)** | Structure/radical-based encoding mapping 5 stroke zones across 25 QWERTY keys ([Wikipedia: Wubi](https://en.wikipedia.org/wiki/Wubi_method)). | Very low collision rate & blind speed for experts; steep memorization curve. |
| **Five-Stroke *Wubihua* (`笔画`)** | 5 basic strokes on keys `1–5`: `1` horizontal `一` (*héng*), `2` vertical `丨` (*shù*), `3` left-falling `丿` (*piě*), `4` dot/right-falling `丶/捺` (*diǎn/nà*), `5` turning/hook `乙/折` (*zhé*); encodes first 4 + final stroke ([Wikipedia: Stroke count method](https://en.wikipedia.org/wiki/Stroke_count_method)). | Pronunciation-independent (historically crucial for Cantonese/non-Mandarin speakers in Hong Kong & Macau); **strict stroke order** required; ambiguous (~10 candidates per code). |
| **Continuous Touch Handwriting** | Full-area drawing canvas capturing multi-stroke polylines; supports single-character boxes, side-by-side writing, or overlapped continuous writing (*diéxiě*). | Essential for rare/unknown characters and older users; slower throughput than phonetic tapping. |

**Handwriting Stroke-Inactivity Timeout**: Online Chinese handwriting IMEs run incremental recognition after *every* stroke `pointerup`, refreshing the candidate bar immediately. To segment consecutive characters drawn on the same canvas without requiring an explicit tap on the candidate bar, recognizers enforce a **stroke-inactivity timeout** (commonly in the **~500–800 ms** range before auto-committing the top candidate or scrolling the ink away). Because pause durations vary sharply between fluent natives and slow learners writing 15–25 stroke characters, production IMEs expose this delay as a user preference (e.g., *"writing moves away too quickly or not quickly enough"* speed slider in [Google Handwriting Input Settings](https://support.google.com/faqs/faq/6188721?hl=en)).

### 23.5.3 Korean Hangul Touch Layouts

Hangul combines 24 core *jamo* (14 consonants, 10 vowels) featurally into 2D syllabic blocks (`initial consonant` + `medial vowel` + optional `final batchim`, e.g., `ㅎ + ㅏ + ㄴ = 한`). Unlike Chinese/Japanese, Hangul composition rarely needs a homophone candidate popup (except optional Hanja lookup), so every keystroke dynamically re-composes the active syllable block in place:

| Layout | Keys | Core Composition Mechanic | Strengths / Notes |
| :--- | :---: | :--- | :--- |
| **2-Bulsik (두벌식 / QWERTY)** | 26 | Consonants on left half, vowels on right; `Shift` selects tense double consonants (`ㄲ ㄸ ㅃ ㅆ ㅉ`) and `ㅒ ㅖ`. | Matches desktop standard; fastest for two-thumb typing on wide smartphones. |
| **Cheonjiin (천지인)** | 12 | Popularized by Samsung; builds **all** vowels sequentially from **3 philosophical strokes**: Heaven **`ㆍ`** (*arae-a*), Earth **`ㅡ`**, Human **`ㅣ`** (e.g., `ㅏ = ㅣ+ㆍ`, `ㅓ = ㆍ+ㅣ`, `ㅗ = ㆍ+ㅡ`, `ㅜ = ㅡ+ㆍ`), paired with 7 multi-tap consonant keys. | Intuitive featural rules & huge thumb targets; higher keystrokes per character (KSPC). |
| **Naratgeul (나랏글 / EZ Hangul)** | 12 | Popularized by LG/KT; places base consonants/vowels on keypad with dedicated **add-stroke (`획추가`)** (e.g., `ㄱ→ㅋ`, `ㅏ→ㅑ`) and **double-consonant (`쌍자음`)** (`ㄱ→ㄲ`) modifier keys. | Eliminates multi-tap waits between consecutive same-group consonants; lower KSPC than Cheonjiin. |
| **SKY-II / Vega** | 12 | Pantech layout pairing direct vowel taps with grouped consonant sequencing. | Recognized alongside Cheonjiin & Naratgeul in Korea's 2011 mobile keyboard standardization effort. |
| **Danmoeum (단모음)** | ~20–24 | Compact QWERTY placing only basic single vowels (`ㅏ ㅓ ㅗ ㅜ ㅡ ㅣ ㅐ ㅔ`); **double-tap** (or swipe) enters iotized diphthongs (`ㅑ ㅕ ㅛ ㅠ ㅒ ㅖ`). | Larger horizontal touch targets than full 2-Bulsik while keeping left/right hand alternation. |
| **Flick / Swipe Hangul** | Varies | Directional flicks on consonant/vowel keys (e.g., Gboard/third-party) trigger aspirated, tense, or iotized variants without `Shift`. | Reduces modal `Shift` taps during one-handed input. |

### 23.5.4 Shape-Writing / Glide / Swipe Typing

Continuous word-gesture keyboards treat a virtual keyboard as a spatial graph where each word corresponds to a piecewise-linear path—termed a ***sokgraph*** (*shorthand on keyboard as a graph*)—connecting its letters in sequence from touchdown to lift-off.

**Algorithmic Lineage & Landmark Papers**:
1. **Cirrin** (Mankoff & Abowd, *UIST* 1998): word-level unistroke input over a circular letter arrangement.
2. **SHARK** (*SHorthand Aided Rapid Keyboarding*, Zhai & Kristensson, *CHI* 2003, DOI [`10.1145/642611.642630`](https://doi.org/10.1145/642611.642630)): introduced *sokgraph* shorthand gesturing alongside tapping on an optimized layout (ATOMIK). In an Expanding Rehearsal Interval (ERI) study, users learned ~**15 shorthand gestures per 45-minute session** (typically 7–15 practice cycles).
3. **SHARK²** (Kristensson & Zhai, *UIST* 2004, DOI [`10.1145/1029632.1029640`](https://doi.org/10.1145/1029632.1029640)): eliminated dual-mode switching to support **10,000–20,000 word vocabularies** modelessly, enabling a seamless cognitive transition from **closed-loop visually guided tracing** (novice) to **open-loop motor-memory recall** (expert). Its **multi-channel decoder** combines:
   - **Template Pruning**: filters lexicon templates whose start and end positions lie outside a radius threshold from the user's stroke endpoints (pruning ~95% of candidates in simulation benchmarks; [`arXiv:1503.06300`](https://arxiv.org/html/1503.06300)).
   - **Proportional Shape Channel**: resamples input trace $U$ and template $T$ to $N$ equidistant points, translates centroids to `(0, 0)`, normalizes bounding-box scale, and computes point-to-point Euclidean distance—making the recognizer tolerant to scale/translation drift when experts gesture fast.
   - **Location Channel**: evaluates absolute spatial proximity to letter keys on the keyboard. Crucial because normalized shape alone is ambiguous: on a 20,000-word ATOMIK lexicon, Kristensson & Zhai (2004) found **1,117 pairs (5.6%)** had identical scale/location-invariant shapes (e.g., `"as"` vs. `"lo"`), dropping to **493 pairs (2.5%)** when constrained by start/end keys (and ~**1.0%** excluding spelling variants).
   - **Language Model Channel (Bayesian Fusion)**: fuses the geometric channel likelihoods (modeled as Gaussians over shape distance $D_s$ and location distance $D_l$) with the prior contextual word probability $P(W \mid C)$:
     $$\hat{W} = \arg\max_{W \in \mathcal{L}} \; P(W \mid C) \cdot P(D_s(U, T_W) \mid W) \cdot P(D_l(U, T_W) \mid W)$$

**Commercialization Timeline**:
- **Swype**: Co-founded by Cliff Kushler (T9 co-inventor) in **2002** (patent `US7098896B2`, filed Jan 2003); first shipped commercially on the Samsung Omnia II (Windows Mobile); acquired by Nuance Communications in **October 2011** for over **\$100M**; discontinued in **February 2018** after gesture typing became standard in stock OS keyboards ([Wikipedia: Swype](https://en.wikipedia.org/wiki/Swype)).
- **Android 4.2 Jelly Bean "Gesture Typing"** (**November 2012**) → later evolved into **Gboard Glide Typing** (2016+).
- **Apple QuickPath ("Slide to Type")**: Shipped natively in **iOS 13** (**September 2019**).

**Lift-Off & Editing Heuristics**:
- **Deferred auto-space**: Lifting the finger commits the top-ranked word *without* blindly breaking punctuation; a space is automatically prepended when the *next* glide stroke starts (and suppressed if the user taps `.`, `,`, `?`, or `!`).
- **Whole-word atomic undo**: A single tap on Backspace immediately after a glided word deletes the entire word (reverting to pre-glide state) rather than one character.
- **Double-letter disambiguation**: Early Swype taught an explicit loop/swirl over doubled keys (`to` vs. `too`); modern Gboard and QuickPath rely primarily on the contextual language model (with optional dwell/slowdown signals) and offer runner-up candidates in the suggestion strip.

**Empirical Mobile Typing Speed Benchmarks**:
- **Palin et al. (*MobileHCI* 2019, DOI [`10.1145/3338286.3340120`](https://doi.org/10.1145/3338286.3340120), N = 37,370 volunteers)**: Large-scale web transcription benchmark found an overall average of **36.2 WPM** (`36.17`, SD `13.22`), **2.34%** uncorrected error rate (SD `2.08`; 55.6% substitutions, 33.3% omissions, 11.1% insertions), **1.18 KSPC**, and **74%** of users typing with two thumbs. Autocorrection significantly improved speed, whereas predictive word-bar selection often slowed typists down due to visual verification overhead.
- **Azenkot & Zhai (*MobileHCI* 2012, DOI [`10.1145/2371574.2371612`](https://doi.org/10.1145/2371574.2371612), N = 32)**: Lab transcription reached **~50 WPM** (two thumbs), **~36.3 WPM** (one thumb), and **~33.8 WPM** (index finger).
- **Non-Visual Accessible Gesture Typing (AGTex, [`PMC7881442`](https://pmc.ncbi.nlm.nih.gov/articles/PMC7881442/), N = 14 blind users)**: Combining VoiceOver-style touch exploration with audio earcons for mode transitions boosted non-visual typing speed by **35%**.

### 23.5.5 Web IME Composition Lifecycle & Touch-Gesture Hazards

Modern web applications combining rich-text editing (`contenteditable`, `<textarea>`, `<input>`) with touch gesture handlers frequently break CJK, Hangul, glide-typing, and **even English Android Gboard input** by ignoring [W3C UI Events](https://www.w3.org/TR/uievents/) and [W3C Input Events Level 2](https://www.w3.org/TR/input-events-2/).

```mermaid
sequenceDiagram
    participant U as User / Touch IME
    participant B as Browser Engine
    participant JS as App JS Listeners

    U->>B: Touch flick / glide / tap (starts composition)
    B->>JS: keydown (key: "Process"/"Unidentified", keyCode: 229, isComposing: false*)
    B->>JS: compositionstart (data: "")
    loop Each intermediate stroke / candidate update
        B->>JS: keydown (keyCode: 229, isComposing: true)
        B->>JS: compositionupdate (data: "にほん")
        B->>JS: beforeinput (inputType: "insertCompositionText", cancelable: false)
        Note over B: Browser mutates DOM directly (preventDefault ignored!)
        B->>JS: input (inputType: "insertCompositionText", isComposing: true)
        B->>JS: keyup (keyCode: 229, isComposing: true)
    end
    U->>B: Commit candidate / Enter / Space / Tap outside
    B->>JS: compositionend (data: "日本")
    Note over B,JS: WARNING (Safari bug 165004): committing Enter's keydown fires AFTER compositionend with isComposing === false!
```

**Critical Cross-Browser & Mobile Pitfalls**:
1. **`insertCompositionText` is NOT cancelable**: Per [W3C Input Events Level 2 §6.1.2](https://www.w3.org/TR/input-events-2/), `beforeinput` with `inputType: "insertCompositionText"` has **`cancelable: false`**. Calling `event.preventDefault()` does nothing; manually mutating `input.value`, `textContent`, or `setSelectionRange()` between `compositionstart` and `compositionend` desynchronizes the OS IME's composing span and causes duplicated/corrupted text!
2. **Android Chrome + Gboard wraps *every* word in a composition**: Even when typing plain English on Android Chrome with Gboard, *each word* is an active composition session (`keydown` fires `keyCode: 229` and `key: "Unidentified"`, and `preventDefault()` on `keydown` is ignored). The word commits on space or punctuation—and **tapping an existing word re-opens an active composition on that word**! When the user taps elsewhere or starts a drag gesture (e.g., dismissing a drawer or tapping a Send button), Gboard asynchronously flushes `compositionend` and mutates the DOM. If your gesture recognizer calls `preventDefault()` on `touchstart`/`pointerdown` or steals focus/selection mid-composition, the active word can be truncated, lost, or duplicated.
3. **Safari IME Enter-Commit Ordering Bug** ([WebKit Bug 165004](https://bugs.webkit.org/show_bug.cgi?id=165004); [GoogleChrome/modern-web-guidance-src#979](https://github.com/GoogleChrome/modern-web-guidance-src/issues/979)): When pressing Enter to confirm a CJK candidate in Safari, `compositionend` fires **before** that Enter key's `keydown`, leaving `event.isComposing === false` (and breaking boolean `isComposing` flags tracked via `compositionstart`/`compositionend`!). Notice a temporary WebKit fix attempted in April 2026 was reverted in June 2026 due to regressions—production apps **must** check `event.isComposing || event.keyCode === 229` and/or ignore `Enter` for ~50–100 ms after `compositionend`.
4. **API Support Snapshot**: `beforeinput` shipped in Chrome 60, Safari 10.1, Firefox 87. Bubbling `selectionchange` directly on `<input>`/`<textarea>` shipped in Firefox 92, Chrome 127, Safari 18. The `EditContext` API is shipping only in Chromium 121+ (limited availability; WebKit has no positive position).

```ts
/**
 * Defensive IME composition guard for touch-enabled web editors & chat inputs.
 * Prevents Safari premature-Enter submits and Android Gboard mid-word corruption.
 */
export class ImeCompositionGuard {
  private composing = false;
  private lastCompositionEndMs = -Infinity;
  private readonly pendingWrites: Array<() => void> = [];

  public attach(target: HTMLElement): () => void {
    const onStart = (): void => {
      this.composing = true;
    };
    const onEnd = (event: CompositionEvent): void => {
      this.composing = false;
      this.lastCompositionEndMs = event.timeStamp;
      // Flush deferred model writes on the next macrotask so Android Gboard
      // finishes its post-compositionend selection sync first.
      setTimeout(() => {
        if (this.composing) return;
        while (this.pendingWrites.length > 0) {
          this.pendingWrites.shift()?.();
        }
      }, 0);
    };

    target.addEventListener('compositionstart', onStart);
    target.addEventListener('compositionend', onEnd);
    return () => {
      target.removeEventListener('compositionstart', onStart);
      target.removeEventListener('compositionend', onEnd);
    };
  }

  /** True if a keydown (e.g., Enter to submit) belongs to an IME commit. */
  public isImeKeyEvent(event: KeyboardEvent): boolean {
    if (this.composing || event.isComposing || event.keyCode === 229) {
      return true;
    }
    // Safari bug 165004: compositionend arrives immediately before committing Enter keydown.
    return event.key === 'Enter' && event.timeStamp - this.lastCompositionEndMs < 100;
  }

  /** Defer programmatic DOM/selection edits until active composition finishes. */
  public runWhenSafe(mutation: () => void): void {
    if (this.composing) {
      this.pendingWrites.push(mutation);
    } else {
      mutation();
    }
  }
}
```

### 23.5.6 Virtual Keyboard Trackpad & Editing Gestures (iOS vs. Android Gboard)

| Gesture Capability | iOS / iPadOS Native Keyboard | Android Gboard |
| :--- | :--- | :--- |
| **Activate Trackpad / Caret Scrub** | **1-finger touch-and-hold on Spacebar** until key labels vanish into a blank gray surface (**iOS 12+**; [Apple Support](https://support.apple.com/guide/iphone/select-edit-and-move-text-iph1a9cae52c/ios)). Historical precursor: **3D Touch firm press anywhere** on keyboard (iPhone 6s/6s Plus, **iOS 9**) and **2-finger hold** on iPad. | **Horizontal slide directly on Spacebar** (*Settings → Glide typing → Enable gesture cursor control*). |
| **Movement Degrees of Freedom** | **2D** (full horizontal *and* vertical line-to-line cursor control across entire keyboard area). | **1D horizontal** (character-by-character scrubbing along inline text; wraps at line ends). |
| **In-Trackpad Text Selection** | While holding finger 1 in trackpad mode, **touch and hold anywhere on the keyboard with a 2nd finger**, then drag finger 1 to expand/contract selection ([Apple Support](https://support.apple.com/guide/iphone/select-edit-and-move-text-iph1a9cae52c/ios)). *(Legacy 3D Touch used deeper press 1× word, 2× sentence, 3× paragraph.)* | Not supported via spacebar drag (use direct word double-tap/long-press drag handles or Shift+arrow editing toolbar). |
| **Swipe-to-Delete Words** | Not native on Apple stock keyboard (Backspace repeat accelerates from characters to whole words when held). | **Slide left from Backspace key** (*Gesture delete*): progressively highlights whole words; lift finger to delete, or slide back right before lifting to cancel! |
| **Multi-Finger Clipboard Gestures** | **3-finger pinch closed** = Copy; **2× 3-finger pinch closed** = Cut; **3-finger pinch open** = Paste ([Apple Support](https://support.apple.com/guide/iphone/select-edit-and-move-text-iph1a9cae52c/ios)). | Managed via clipboard bar & floating edit toolbar. |
| **RTL / BiDi Caret Direction** | Trackpad moves cursor **visually** left/right matching physical finger direction; jumps across visual-to-logical boundaries inside mixed Arabic+English runs. | Spacebar slide respects visual direction; backspace swipe-delete always starts from the Backspace key (physically bottom-right in most layouts, bottom-left only in specialized layouts) and drags inward. |

---

## 23.6 Handedness Asymmetry, Biomechanics, & Implicit Detection

### 23.6.1 Global Left-Handedness Prevalence vs. Situational Left-Hand Use

The definitive quantitative synthesis of human handedness is **Papadatou-Pastou et al. (2020)** (*Psychological Bulletin*, 146(6), 481–524; DOI [`10.1037/bul0000229`](https://doi.org/10.1037/bul0000229), [PubMed 32237881](https://pubmed.ncbi.nlm.nih.gov/32237881/)), which ran **5 meta-analyses across 200 studies totaling $N = 2,396,170$ individuals**:

- **Best overall prevalence of left-handedness**: **10.6%** (**10.4%** when excluding elite-athlete cohorts).
- **Criterion sensitivity range**: **9.3%** under the most stringent classification (consistent left-handedness / left-hand writing) up to **18.1%** under the most lenient criterion of *non-right-handedness* (capturing mixed-handedness).
- **Moderators**:
  - **Sex**: Males exhibit higher left-handedness prevalence (~**11.62%** vs. ~**9.53%** in females, a ~2 percentage-point gap).
  - **Culture, geography, & birth cohort**: While evolutionary mechanisms preserve roughly a ~1:10 baseline globally, cultural retraining pressure against left-hand use significantly reduces *reported* left-handedness in older cohorts (pre-1950) and in East Asian and Sub-Saharan African samples.

**Crucial Mobile Ergonomics Finding — Situational Left-Handedness Is 3× Higher!**
In [Steven Hoober's (2013)](https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php) street-observation study ($N = 1,333$ mobile device users; $780$ actively touching screens):
- **49%** held and operated the phone **one-handed**, **36%** held it **cradled** (one hand holds, other taps), and **15%** typed **two-handed**.
- Among one-handed users, **67%** used their **right thumb** and **33%** used their **left thumb**—more than **three times** the 10.6% biological prevalence of left-handedness! Right-handed people routinely hold phones in their left hand to keep their dominant right hand free for bags, coffee, transit handrails, doors, or pens.
- **Hoober's 2017 Revision** ([UXmatters, 2017](https://www.uxmatters.com/mt/archives/2017/03/design-for-fingers-touch-and-people-part-1.php)): Hoober explicitly cautioned against treating the static green/yellow/red "thumb zone" diagram as rigid dogma—users **switch grips every few seconds** depending on context. Roughly **75%** touch with a single thumb (even when cradling), and visual attention plus targeting accuracy peak in the **center of the screen** (~**7 mm** reliable target size at center, ~**9 mm** along edges, ~**12 mm** in corners).

### 23.6.2 Biomechanical Mirroring: Reach, Arc Curvature, Occlusion, & Fat-Finger Offset

Between one-handed right-thumb and left-thumb operation, **four physical phenomena mirror across the vertical midline**:

1. **Parabolic Thumb Reach Envelope**: **Bergstrom-Lehtovirta & Oulasvirta (*CHI* 2014, DOI [`10.1145/2556288.2557354`](https://doi.org/10.1145/2556288.2557354))** derived a quadratic kinematic model $f_r(x)$ of the thumb's functional surface workspace from 20 participants, parameterized by **(1)** device surface size, **(2)** hand span, and **(3)** index-finger tip distance $d$ on the rear casing. In a tight *power grip* (large $d$), the carpometacarpal (CMC) joint is immobilized and only MCP/IP joints sweep; in a *precision grip* (small $d$), the CMC joint moves freely, expanding reach. The entire envelope mirrors horizontally between left and right hand.
2. **Swipe Arc Curvature**: Because vertical scrolling sweeps the thumb in a pendulum arc around the CMC joint anchored at the bottom-holding corner:
   - **Right thumb**: vertical scroll traces curve concave to the **right** (`)` shape, apex shifted left toward screen center).
   - **Left thumb**: vertical scroll traces curve concave to the **left** (`(` shape, apex shifted right toward screen center).
   - **Consequence**: Naive horizontal-vs-vertical scroll-lock angle thresholds (e.g., triggering a horizontal carousel swipe when `|dx| > 0.5 |dy|`) experience opposite directional false-positive bias at the top vs. bottom of a thumb arc!
3. **Target Occlusion Shadow**: The right thumb approaches from **bottom-right**, occluding indicators/labels positioned to the lower-right of the touch centroid; the left thumb approaches from **bottom-left**, occluding the lower-left. Asymmetric popovers, flick hints, and undo buttons should place visual feedback *above* the contact point (neutral to left/right hand) rather than diagonally downward.
4. **Fat-Finger Systematic Touch Offsets**:
   - **Azenkot & Zhai (*MobileHCI* 2012, DOI [`10.1145/2371574.2371612`](https://doi.org/10.1145/2371574.2371612))**: Touch centroids on soft keyboards follow bivariate Gaussian distributions whose mean offset varies strongly by **posture** and **screen region** (e.g., right-thumb taps on right-side keys shift *right* of key centers—refuting naive constant vertical offset rules).
   - **Lehmann & Kipp (2018)** ([PDF](http://michaelkipp.de/publication/LehmannKipp18.pdf)): Touch offset vector fields (0.02–1.26 mm) mirror horizontally across the left and right screen halves under two-thumb input; one-handed thumb tapping yields the lowest accuracy and highest error rate, while two-handed index-finger tapping is most accurate.
   - **Accidental Single-Tap Activation**: [Fernández et al. (*PeerJ Comput. Sci.* 2021, DOI `10.7717/peerj-cs.487`)](https://pmc.ncbi.nlm.nih.gov/articles/PMC8093950/) highlight that left-thumb scroll arcs intersect left-edge single-step buttons (e.g., "Like"), whereas right-thumb arcs intersect right-edge buttons (e.g., "Share").

### 23.6.3 Real-Time Implicit Handedness & Posture Detection

| System / Study | Signals Used | Classifier / Model | Reported Accuracy | Latency / Data Required |
| :--- | :--- | :--- | :--- | :--- |
| **GripSense** — Goel, Wobbrock & Patel (*UIST* 2012, DOI [`10.1145/2380116.2380184`](https://doi.org/10.1145/2380116.2380184)) | Gyroscope rotational variance (far vs. near taps), touch contact size change, swipe arc `Δx` (>5% screen width) + vibration-motor damping | Decision heuristics + ML | **99.7%** in-hand vs. table; **84.3%** posture (L-thumb, R-thumb, index); **95.1%** 3-level pressure | Few taps / swipes on commodity phone (no extra hardware) |
| **Park & Ogawa** *(reviewed in [MDPI 2024](https://www.mdpi.com/2079-9292/13/23/4596))* | 50 Hz gyroscope + accelerometer (0.2 s before/after tap) + FFT + touch size/location | Support Vector Machine (SVM) | **87.7%** (5 postures); **94.4%** (4 postures excl. 2-thumb) | Per-tap 0.4 s window (N = 6, Galaxy Note 3) |
| **TouchML** — Buschek & Alt ([2015](https://www.medien.ifi.lmu.de/pubdb/publications/pub/buschek2015iui/buschek2015iui.pdf); change-point [2018](https://www.unibw.de/usable-security-and-privacy/publikationen/pdf/buschek2018iui.pdf)) | Pure 2D spatial touch-to-target offsets (no IMU); basis $\Phi(t) = (1, x, y, x^2, y^2)^T$ | Gaussian Process (GP) + Bayesian change-point model | **94–98%** within-session; **87–92%** across-session (1 week later); ~**40%** rel. EER reduction for change detection | Reaches >80% after **25–100 touches** (fails on full-width targets) |
| **Guo et al. (2016)** *(reviewed in [PMC8093950](https://pmc.ncbi.nlm.nih.gov/articles/PMC8093950/))* | Swipe speed, X/Y displacement, curvature, convex orientation, trace length + accelerometer/gyroscope | Supervised classifier | **95.6%** (operating hand & hand change) | Supervised 4-direction swipes (N = 14 lab study) |
| **Holding Patterns** — Avery et al. ([2019, `hal-02381590`](https://hal.science/hal-02381590/document)) | Orientation sensor stream during pickup + slide-to-unlock (pre-interaction) | Dynamic Time Warping (DTW) | **83.6%** left vs. right hand (58.6% for 4 full postures) | 2–5 per-user training samples; runs before first app tap |
| **Know Your Grip** — [MDPI *Electronics* 2024, 13(23):4596](https://www.mdpi.com/2079-9292/13/23/4596) | Hardware-agnostic IMU time series around taps (statistical, frequency, wavelet features) | Random Forest / SVM / KNN | **95.7%** holding hand | 0.6–1.0 s window centered on tap |

#### Hardware & Web API Contact-Ellipse Orientation Signals

Thumb contact patches are elongated ellipses slanted diagonally: for a right thumb resting from bottom-right, the major axis runs roughly `↘–↖` (`135° / 315°`); for a left thumb from bottom-left, `↙–↗` (`45° / 225°`). However, **web APIs truncate or omit this angle**:

- **Linux Kernel Multi-Touch Protocol** ([`docs.kernel.org`](https://docs.kernel.org/input/multi-touch-protocol.html)): Reports `ABS_MT_TOUCH_MAJOR`, `ABS_MT_TOUCH_MINOR`, and `ABS_MT_ORIENTATION` (minimum range `[0, 1]` distinguishing Y-aligned vs. X-aligned; richer drivers report signed quarter-turn ranges).
- **W3C Touch Events — `Touch.rotationAngle`** ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Touch/rotationAngle)): Returns clockwise angle of the ellipse defined by `radiusX` and `radiusY` strictly in **`[0, 90]` degrees**. *Supported*: Chrome Android 43+, Firefox Android 6+, Safari iOS 10+ (*not* desktop Safari). **Disambiguation pitfall**: because the range is capped at `[0, 90]`, distinguishing a right-thumb slant from a left-thumb slant requires also checking whether **`radiusX > radiusY`** (horizontal vs. vertical major axis) — and many Android/iOS touch controllers report circular approximations (`radiusX === radiusY`, `rotationAngle === 0`) for fingertips!
- **W3C Pointer Events — `PointerEvent.twist`** ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/twist)): Clockwise rotation around the pointer's major axis in `[0, 359]` degrees. Widely supported in the spec (Baseline since July 2020), but **primarily populated by active styluses/pens**; commodity capacitive touchscreens typically return `0` for `pointerType === "touch"`.
- **Raw Capacitive Images (Research Frontier)**: Mayer, Le & Henze (*CHI* 2016; *MobileHCI* 2017/2018) demonstrated that CNNs trained on raw capacitive sensor matrices reconstruct full 3D pitch and yaw finger orientation directly from firmware frames, bypassing the ellipse-fitting loss of standard OS APIs.

#### Lightweight Web Swipe-Arc Handedness Estimator (With Hysteresis)

For web runtimes lacking IMU permissions (`DeviceMotionEvent.requestPermission()` on iOS), **signed sagitta (midpoint deviation) of vertical scroll traces** provides a zero-permission, privacy-preserving posture hint:

```ts
export interface TracePoint {
  readonly x: number;
  readonly y: number;
}

export type InferredHand = 'left' | 'right' | 'unknown';

/**
 * Estimates single-thumb operating hand from the signed curvature (sagitta)
 * of predominantly vertical scroll swipes. Uses an exponential moving average
 * and hysteresis thresholds so noisy or index-finger swipes never oscillate.
 */
export class SwipeArcHandednessEstimator {
  private score = 0; // < 0 favors left thumb, > 0 favors right thumb
  private currentHand: InferredHand = 'unknown';

  /**
   * Feeds a completed scroll trace (in physical CSS px).
   * Right-thumb vertical arc curves concave RIGHT -> midpoint lies to the LEFT
   * of the chord joining start and end (negative signed x-offset from chord).
   * Left-thumb vertical arc curves concave LEFT -> midpoint lies to the RIGHT.
   */
  public recordSwipe(points: readonly TracePoint[], viewportWidth: number): InferredHand {
    if (points.length < 5 || viewportWidth <= 0) {
      return this.currentHand;
    }
    const start = points[0];
    const end = points[points.length - 1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;

    // Require predominantly vertical travel (|dy| >= 80px and |dy| > 2 * |dx|).
    if (Math.abs(dy) < 80 || Math.abs(dy) < 2 * Math.abs(dx)) {
      return this.currentHand;
    }

    // Compute mean horizontal deviation relative to the straight chord start->end.
    let signedDeviationSum = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const t = (points[i].y - start.y) / dy;
      const chordX = start.x + t * dx;
      signedDeviationSum += points[i].x - chordX;
    }
    const meanDeviation = signedDeviationSum / (points.length - 2);
    const normalized = meanDeviation / viewportWidth;

    // Ignore near-linear traces (typical of index finger or short flicks).
    if (Math.abs(normalized) < 0.015) {
      return this.currentHand;
    }

    // Midpoint left of chord (normalized < 0) => concave right => right thumb (+1).
    const observation = normalized < 0 ? 1 : -1;
    const alpha = 0.2;
    this.score = (1 - alpha) * this.score + alpha * observation;

    // Hysteresis dead-band prevents jitter across posture transitions.
    if (this.score > 0.55) {
      this.currentHand = 'right';
    } else if (this.score < -0.55) {
      this.currentHand = 'left';
    }
    return this.currentHand;
  }

  public getHand(): InferredHand {
    return this.currentHand;
  }
}
```

### 23.6.4 Adaptive UI Anti-Patterns & Ergonomic Design Principles

Even the strongest academic classifiers suffer a **4–16% error rate** (roughly 1 in 6 to 1 in 25 interactions), and users switch grips frequently within a single session.

- **Anti-Pattern — Silent Mid-Session Layout Mirroring**: Automatically teleporting FABs, back buttons, or swipe-action directions from right to left based on implicit detection **destroys spatial muscle memory**, causes target-chasing errors during rapid interaction, violates Fitts's Law predictability, and collides catastrophically with RTL semantic mirroring expectations (e.g., an Arabic reader holding the phone in their right hand does *not* expect an LTR UI!).
- **Recommended Uses of Implicit Handedness (Invisible Adaptations)**:
  1. **Touch-target hit-slop & offset bias**: subtly expand/shift invisible hitboxes or keyboard Gaussian spatial priors (Azenkot & Zhai 2012; Buschek & Alt 2015).
  2. **Thumb-arc-aware scroll locking**: widen horizontal rejection slightly along the natural curvature side of the active thumb during vertical feed scrolling.
  3. **Non-intrusive opt-in affordance**: display a subtle dock toggle suggesting left/right one-handed mode rather than forcing it.
- **Structural Symmetry Beats Dynamic Adaptation**:
  - **Bilateral edge gestures**: Android's dual-edge Back swipe serves both left- and right-thumb users identically in both LTR and RTL locales.
  - **Symmetric bottom bars & full-width bottom CTAs**: Centered bottom navigation bars (3–5 equal destinations) and full-width sticky action buttons neutralize both left-handedness and RTL-vs.-handedness tension (notice M3 places a single RTL FAB on the bottom-**left** for reading flow even though ~89% of RTL users are biologically right-handed—a full-width or centered-dock toolbar resolves the tension for everyone!).
  - **Explicit, reversible one-handed modes**: iOS Reachability and one-handed keyboard (~75% width, left/right selectable via Globe key long-press), Gboard one-handed mode, and Samsung One-Handed Operation+.

---

## 23.7 Engineering Verification Checklist

Before shipping a touch-gesture library or internationalized web/mobile application, verify all 10 scenarios:

| # | Test Scenario | Pass Criterion |
| :---: | :--- | :--- |
| 1 | **`dir="rtl"` Carousel / Pager** | Initial `scrollLeft` is `0` (rightmost item visible); dragging finger **right** (`dx > 0`) advances to item 2 (`scrollLeft` decreases toward `-maxX`). |
| 2 | **Safari iOS RTL Bounce** | Overscrolling right past item 1 (`scrollLeft > 0` during rubber-band) does not wrap page index to negative/NaN or blank virtualized rows. |
| 3 | **Media Player in RTL Page** | `<video>` / custom audio scrubber inside `dir="rtl"` stays strictly LTR (`0:00` on left; drag **`→`** seeks forward); Play/RW/FF icons unflipped. |
| 4 | **Switch & Value Slider in RTL** | Toggle thumb rests on right (`OFF`), drags **`←`** to enable (`ON`); slider increases dragging **`←`**. Hebrew timeline/linear progress exception reviewed if localized for `he`. |
| 5 | **List Row Swipe Actions** | Actions bound to `start`/`end` semantic slots; `touch-action: pan-y pan-left` flips to `pan-y pan-right` under `:dir(rtl)`. |
| 6 | **Android Bilateral Back vs. RTL Drawer** | Inward swipe from **right** edge opens RTL navigation drawer without accidental app exit (or uses top-bar button / `setSystemGestureExclusionRects()`). |
| 7 | **`writing-mode: vertical-rl` Reader** | Columns flow right-to-left; tapping **left** edge or dragging finger **`→`** (`dx > 0`) advances page; `overscroll-behavior-block: contain` blocks horizontal chaining. |
| 8 | **Traditional Mongolian (`vertical-lr`) & `sideways-lr`** | `vertical-lr` advances **left-to-right** (not mirrored to RTL!); `sideways-lr` + `ltr` projects `+fingerInline` to **`-dy`** (bottom-to-top) and clamps `scrollTop` in `[-maxY, 0]`. |
| 9 | **CJK / Android Gboard IME Lifecycle** | Tapping a word on Android Chrome + Gboard, typing Japanese kana flick, or pressing Enter to commit in Safari (`keyCode === 229`) never triggers premature submit, lost words, or duplicated syllables; no `.value` mutation mid-composition. |
| 10 | **Left-Thumb One-Handed Audit** | All primary single-handed flows executable with the left thumb (`33%` of one-handed usage); no vertical scroll-arc false triggers on left-edge single-tap destructive controls. |

---

## 23.8 Authoritative References & Specifications

### Design Guidelines & Platform APIs
- **Material Design 3 — Bidirectionality & RTL**: https://m3.material.io/foundations/layout/bidirectionality-rtl
- **Material Design 2 — Bidirectionality (Archived)**: https://m2.material.io/design/usability/bidirectionality.html
- **Apple Human Interface Guidelines — Right to Left**: https://developer.apple.com/design/human-interface-guidelines/right-to-left
- **Apple UIKit — `UISemanticContentAttribute.playback`**: https://developer.apple.com/documentation/uikit/uisemanticcontentattribute/playback
- **Apple UIKit — `UINavigationController.interactivePopGestureRecognizer`**: https://developer.apple.com/documentation/uikit/uinavigationcontroller/interactivepopgesturerecognizer
- **Apple UIKit — `UITableViewDelegate.tableView(_:trailingSwipeActionsConfigurationForRowAt:)`**: https://developer.apple.com/documentation/uikit/uitableviewdelegate/tableview(_:trailingswipeactionsconfigurationforrowat:)
- **Apple Support — Select, edit, and move text on iPhone (Trackpad & Multi-finger Gestures)**: https://support.apple.com/guide/iphone/select-edit-and-move-text-iph1a9cae52c/ios
- **Android Developers — Ensure compatibility with gesture navigation**: https://developer.android.com/develop/ui/views/touch-and-input/gestures/gesturenav
- **Android Developers — Predictive back gesture**: https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture
- **Android Developers — Behavior changes targeting Android 16 (API 36)**: https://developer.android.com/about/versions/16/behavior-changes-16
- **Android Developers — Jetpack Compose Switch**: https://developer.android.com/develop/ui/compose/components/switch
- **Google Handwriting Input FAQ**: https://support.google.com/faqs/faq/6188721?hl=en

### W3C, Browser Engine, & Kernel Specifications
- **W3C CSSOM View Module Level 1**: https://www.w3.org/TR/cssom-view-1/
- **W3C CSS Writing Modes Level 3**: https://www.w3.org/TR/css-writing-modes-3/
- **W3C CSS Writing Modes Level 4**: https://www.w3.org/TR/css-writing-modes-4/
- **W3C Pointer Events**: https://www.w3.org/TR/pointerevents/
- **W3C UI Events**: https://www.w3.org/TR/uievents/
- **W3C Input Events Level 2**: https://www.w3.org/TR/input-events-2/
- **W3C EPUB 3.3 / 3.4**: https://www.w3.org/TR/epub-33/ | https://www.w3.org/TR/epub-34/
- **W3C Requirements for Japanese Text Layout (`jlreq`)**: https://www.w3.org/TR/jlreq/
- **W3C Requirements for Chinese Text Layout (`clreq`)**: https://www.w3.org/TR/clreq/
- **W3C ALReq Issue #289 — Logical `touch-action` (`pan-inline` / `pan-block`) proposal**: https://github.com/w3c/alreq/issues/289
- **Igalia (Frédéric Wang) — Scrollable elements in non-default writing modes**: https://people.igalia.com/fwang/scrollable-elements-in-non-default-writing-modes/
- **Chromium Issue #41319147 — Make `scrollLeft` consistent and interoperable in RTL**: https://issues.chromium.org/41319147
- **WebKit Bug #165004 — Event order of `keydown`/`keyup` & `compositionend`**: https://bugs.webkit.org/show_bug.cgi?id=165004
- **Chrome Modern Web Guidance Issue #979 — IME-safe Enter-to-submit**: https://github.com/GoogleChrome/modern-web-guidance-src/issues/979
- **Safari 26.4 Release Notes**: https://developer.apple.com/documentation/safari-release-notes/safari-26_4-release-notes
- **WebKit Features in Safari 18.4**: https://webkit.org/blog/16574/webkit-features-in-safari-18-4/
- **Mozilla Bugzilla — Vertical text underline & `text-combine-upright` (`#1229743`, `#1097499`)**: https://bugzilla.mozilla.org/show_bug.cgi?id=1229743 | https://bugzilla.mozilla.org/show_bug.cgi?id=1097499
- **MDN — `Element.scrollLeft`**: https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollLeft
- **MDN — `touch-action`**: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action
- **MDN — `overscroll-behavior-inline`**: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overscroll-behavior-inline
- **MDN — `scroll-snap-type`**: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-snap-type
- **MDN — `writing-mode` & Vertical Form Controls**: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/writing-mode | https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Writing_modes/Vertical_controls
- **MDN — `dir` global attribute**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/dir
- **MDN — `Touch.rotationAngle` & `PointerEvent.twist`**: https://developer.mozilla.org/en-US/docs/Web/API/Touch/rotationAngle | https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/twist
- **Linux Kernel Multi-Touch (MT) Protocol**: https://docs.kernel.org/input/multi-touch-protocol.html
- **Legacy RTL Scroll Libraries**: https://github.com/othree/jquery.rtl-scroll-type | https://github.com/alitaheri/normalize-scroll-left

### Peer-Reviewed Literature & Technical Articles
- **Papadatou-Pastou, M., Ntolka, E., Schmitz, J., Martin, M., Munafò, M. R., Ocklenburg, S., & Paracchini, S. (2020)**. *Human handedness: A meta-analysis*. Psychological Bulletin, 146(6), 481–524. DOI: https://doi.org/10.1037/bul0000229 | PubMed: https://pubmed.ncbi.nlm.nih.gov/32237881/
- **Zhai, S., & Kristensson, P. O. (2003)**. *Shorthand writing on stylus keyboard*. Proc. ACM CHI 2003. DOI: https://doi.org/10.1145/642611.642630 | PDF: https://www.kevinli.net/courses/mobilehci_w2013/papers/SharkFinal.pdf
- **Kristensson, P. O., & Zhai, S. (2004)**. *SHARK²: A large vocabulary shorthand writing system for pen-based computers*. Proc. ACM UIST 2004. DOI: https://doi.org/10.1145/1029632.1029640 | PDF: http://pokristensson.com/pubs/KristenssonZhaiUIST2004.pdf
- **Palin, K., Feit, A. M., Kim, S., Kristensson, P. O., & Oulasvirta, A. (2019)**. *How do people type on mobile devices? Observations from a study with 37,000 volunteers*. Proc. ACM MobileHCI 2019. DOI: https://doi.org/10.1145/3338286.3340120 | PDF: https://userinterfaces.aalto.fi/typing37k/resources/Mobile_typing_study.pdf
- **Azenkot, S., & Zhai, S. (2012)**. *Touch behavior with different postures on soft smartphone keyboards*. Proc. ACM MobileHCI 2012, 251–260. DOI: https://doi.org/10.1145/2371574.2371612
- **Goel, M., Wobbrock, J. O., & Patel, S. N. (2012)**. *GripSense: Using built-in sensors to detect hand posture and pressure on commodity mobile phones*. Proc. ACM UIST 2012, 545–554. DOI: https://doi.org/10.1145/2380116.2380184 | Page: https://ubicomplab.cs.washington.edu/publications/gripsense/
- **Bergstrom-Lehtovirta, J., & Oulasvirta, A. (2014)**. *Modeling the functional area of the thumb on mobile touchscreen surfaces*. Proc. ACM CHI 2014. DOI: https://doi.org/10.1145/2556288.2557354
- **Buschek, D., & Alt, F. (2015)**. *TouchML: A machine learning toolkit for modelling spatial touch targeting behaviour*. PDF: https://www.medien.ifi.lmu.de/pubdb/publications/pub/buschek2015iui/buschek2015iui.pdf
- **Buschek, D., et al. (2018)**. *A model for detecting and locating behaviour changes in mobile touch targeting*. PDF: https://www.unibw.de/usable-security-and-privacy/publikationen/pdf/buschek2018iui.pdf
- **Fernández, C., Gonzalez-Rodriguez, M., Fernandez-Lanvin, D., De Andrés, J., & Labrador, M. (2021)**. *Implicit detection of user handedness in touchscreen devices through interaction analysis*. PeerJ Computer Science, 7:e487. DOI: https://doi.org/10.7717/peerj-cs.487 | PMC: https://pmc.ncbi.nlm.nih.gov/articles/PMC8093950/
- **Avery, J., et al. (2019)**. *Holding patterns: Detecting handedness with a moving smartphone at pickup*. HAL: https://hal.science/hal-02381590/document
- **Know Your Grip: Real-Time Holding Posture Recognition (2024)**. *Electronics*, 13(23), 4596. https://www.mdpi.com/2079-9292/13/23/4596
- **Lehmann, F., & Kipp, M. (2018)**. *How to hold your phone when tapping: A comparative study of performance, precision, and errors*. PDF: http://michaelkipp.de/publication/LehmannKipp18.pdf
- **Hoober, S. (2013 & 2017)**. *How Do Users Really Hold Mobile Devices?* (https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php) & *Design for Fingers, Touch, and People, Part 1* (https://www.uxmatters.com/mt/archives/2017/03/design-for-fingers-touch-and-people-part-1.php)
- **Hagiya, T., et al.** *HMM-Based Probabilistic Flick Keyboard Adaptable to Individual User*. https://www.researchgate.net/publication/273364327_HMM-Based_Probabilistic_Flick_Keyboard_Adaptable_to_Individual_User
- **Yokoyama, K., et al.** *JoyFlick: Japanese Text Entry Using Dual Joysticks for Flick Input Users*. https://inria.hal.science/hal-04292388v1/document
- **Accessible Gesture Typing (AGTex)**. PMC: https://pmc.ncbi.nlm.nih.gov/articles/PMC7881442/
- **Monte Carlo Evaluation of Gesture Keyboards** (template pruning benchmark). https://arxiv.org/html/1503.06300
- **CoreText Vertical EPUB Reader Notes (2026)**. https://chang-jui-lin.github.io/Yuedu-reader/2026/05/20/from-webview-to-coretext/
- **Reference Overviews**: Japanese Flick Input (https://ja.wikipedia.org/wiki/%E3%83%95%E3%83%AA%E3%83%83%E3%82%AF%E5%85%A5%E5%8A%9B), Arte Turn-Flick (https://prtimes.jp/main/html/rd/p/000000001.000024473.html), Wubihua / Stroke count method (https://en.wikipedia.org/wiki/Stroke_count_method), Wubi method (https://en.wikipedia.org/wiki/Wubi_method), Swype (https://en.wikipedia.org/wiki/Swype)

---

**Navigation:** [← Ch. 22: Safety-Critical Environments & Emerging Touch Modalities](22_safety_critical_and_emerging_touch.md) | [Master Index](../README.md) | [Ch. 24: WPT/Interop, Automation Protocols, Security & Ecosystem →](../part_7_testing_security_and_cookbook/24_wpt_interop_testing_security_ecosystem.md)
