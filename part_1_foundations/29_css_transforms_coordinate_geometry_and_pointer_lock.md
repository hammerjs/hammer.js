<!-- Part 1 · Foundations | Chapter 29 | Internal Section Prefix: §30 -->
> **Part 1 · Foundations · Chapter 29** *(Internal section prefix: `§30`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 30 (Chapter 29): Transformed Coordinate Spaces (`DOMMatrix`, 3D Perspective, CSS `zoom`, SVG CTM), Nested Gesture Arbitration & Pointer Lock / Fullscreen / Orientation APIs

> **Source Verification Basis (Inspected 2026-12-12)**
> - **W3C CSSWG Drafts (`w3c/csswg-drafts@35ceacb13f`, 2026-12-12):**
>   - CSS Transforms Module Level 2 (`css-transforms-2/Overview.bs`)
>   - Geometry Interfaces Module Level 1 (`geometry-1/Overview.bs`)
>   - CSS Viewport Module Level 1 (`css-viewport-1/Overview.bs`)
>   - CSSOM View Module (`cssom-view-1/Overview.bs`)
> - **W3C Pointer Lock 2.0 (`w3c/pointerlock@c2692a6b60`, 2026-02-25):** `index.html`
> - **W3C Pointer Events Level 4 (`w3c/pointerevents@7affe62fa4`, 2026-10-08):** `index.html`
> - **WHATWG Fullscreen Living Standard (`whatwg/fullscreen@8ddc5e5a19`, 2026-11-13):** `fullscreen.bs`
> - **W3C Screen Orientation (`w3c/screen-orientation@3ac81744dc`, 2026-11-30):** `index.html`
> - **W3C SVG 2 (`w3c/svgwg@75aa772f95`, 2026-12-10)**
> - **MDN Browser Compatibility Data (`mdn/browser-compat-data@5ffb51db7f`, 2026-12-11)**
> - **Browser Engine Sources:**
>   - **Chromium / Blink:** `chromium/chromium@81385fb2a4` (2026-12-12)
>   - **WebKit / Safari:** `WebKit/WebKit@741227ecb3` (2026-12-12)
>   - **Gecko / Firefox:** `mozilla-firefox/firefox@6db35b8f6d` (2026-12-11)
> - **Numerical Verification:** All 2D affine, 3D ray-plane intersection, $3 \times 3$ planar homography, singular `scaleZ(0)`, and 4-corner Heckbert quad-map formulas were verified numerically in Python 3 to $< 3 \times 10^{-13}$ CSS px error.
>
> **Scope & Cross-Reference:** This chapter covers (1) exact coordinate transformations between viewport `PointerEvent` coordinates and transformed HTML/3D/CSS-zoomed/SVG element spaces, (2) hierarchical gesture arbitration across nested DOM subtrees and decoupled gesture managers (compare native platform arbitration in **§01–§03**, **§15**, **§16**, **§21**), and (3) interaction of gesture pipelines with **Pointer Lock**, **Fullscreen**, and **Screen Orientation** APIs. All internal references use prefix `§30`.

---

## Table of Contents

- [30.1 Transformed Coordinate Spaces: 2D Affine, 3D Perspective, Standardized CSS `zoom` & SVG CTM](#301-transformed-coordinate-spaces-2d-affine-3d-perspective-standardized-css-zoom--svg-ctm)
  - [30.1.1 Why Raw `clientX`/`clientY` Deltas Fail on Transformed Elements](#3011-why-raw-clientxclienty-deltas-fail-on-transformed-elements)
  - [30.1.2 2D Affine Inverse via `DOMMatrix` (Points vs. Displacement & Velocity Vectors)](#3012-2d-affine-inverse-via-dommatrix-points-vs-displacement--velocity-vectors)
  - [30.1.3 3D Perspective Ray-Plane Intersection (Mathematical Proof & TypeScript Implementation)](#3013-3d-perspective-ray-plane-intersection-mathematical-proof--typescript-implementation)
  - [30.1.4 Standardized CSS `zoom` (CSS Viewport Level 1 — 2024–2026 Convergence)](#3014-standardized-css-zoom-css-viewport-level-1--20242026-convergence)
  - [30.1.5 SVG Coordinate Mapping (`getScreenCTM()`) & Cross-Engine Bugs](#3015-svg-coordinate-mapping-getscreenctm--cross-engine-bugs)
  - [30.1.6 CSSOM `GeometryUtils` (`convertPointFromNode`, `convertQuadFromNode`, `getBoxQuads`)](#3016-cssom-geometryutils-convertpointfromnode-convertquadfromnode-getboxquads)
- [30.2 Nested & Hierarchical Gesture Arbitration on the Web](#302-nested--hierarchical-gesture-arbitration-on-the-web)
  - [30.2.1 The Real-World Compositional Conflict](#3021-the-real-world-compositional-conflict)
  - [30.2.2 Why Naïve `e.stopPropagation()` on `pointerdown` Breaks Production UI](#3022-why-naïve-estoppropagation-on-pointerdown-breaks-production-ui)
  - [30.2.3 Four Production Arbitration Architectures](#3023-four-production-arbitration-architectures)
  - [30.2.4 Unified TypeScript `GestureArenaCoordinator` Implementation](#3024-unified-typescript-gesturearenacoordinator-implementation)
- [30.3 Pointer Lock API, Fullscreen API & Screen Orientation Lock](#303-pointer-lock-api-fullscreen-api--screen-orientation-lock)
  - [30.3.1 Pointer Lock API (`w3c/pointerlock`)](#3031-pointer-lock-api-w3cpointerlock)
  - [30.3.2 Fullscreen API (`whatwg/fullscreen`)](#3032-fullscreen-api-whatwgfullscreen)
  - [30.3.3 Screen Orientation API (`w3c/screen-orientation`) & Mid-Gesture Rotation](#3033-screen-orientation-api-w3cscreen-orientation--mid-gesture-rotation)
- [30.4 Workaround Matrix, Verification Tests & Source-Verified Findings](#304-workaround-matrix-verification-tests--source-verified-findings)

---

## 30.1 Transformed Coordinate Spaces: 2D Affine, 3D Perspective, Standardized CSS `zoom` & SVG CTM

### 30.1.1 Why Raw `clientX`/`clientY` Deltas Fail on Transformed Elements

Every `PointerEvent` reports `clientX` and `clientY` in **layout viewport CSS pixels** (`cssom-view-1`, lines 2110–2116). Most gesture libraries naïvely compute drag displacement as:

```ts
// BROKEN whenever the target or any ancestor has CSS transform, perspective, or zoom:
const dx = event.clientX - startEvent.clientX;
const dy = event.clientY - startEvent.clientY;
el.style.transform = `translate(${dx}px, ${dy}px)`;
```

This fails whenever any CSS transform, 3D perspective, CSS `zoom`, or SVG `viewBox` sits between the layout viewport and the element's local coordinate system:

| CSS Transform on Target or Ancestor | Screen Drag $(\Delta x_s, \Delta y_s) = (10, 0)\text{ px}$ | True Local Displacement $(\Delta x_e, \Delta y_e)$ | Concrete Gesture Failure Mode |
| --- | --- | --- | --- |
| `transform: scale(0.5)` | $(10, 0)$ | **$(20, 0)\text{ px}$** | Dragged handle lags at half speed under the finger; sliders cannot reach `100%`; velocity/fling thresholds become $2\times$ too sluggish. |
| `transform: scale(2, 0.5)` | $(10, 10)$ | **$(5, 20)\text{ px}$** | Anisotropic distortion shifts the perceived swipe angle from $45^\circ$ to $\arctan(4) \approx 76^\circ$, misclassifying horizontal pans as vertical! |
| `transform: rotate(90deg)` | $(10, 0)$ | **$(0, -10)\text{ px}$** | X and Y axes swap and flip sign; a horizontal carousel rotated $90^\circ$ inside a vertical kiosk/canvas moves perpendicular to the finger, and axis locks reject the gesture. |
| `transform: skewX(30deg)` | $(0, 10)$ | **$(-5.774, 10)\text{ px}$** | Basis vectors are no longer orthogonal ($\tan 30^\circ \approx 0.5774$); vertical drags leak horizontal drift into local X, breaking axis-aligned sliders and marquee selection. |
| `transform: perspective(600px) rotateY(45deg)` | $(10, 0)$ near far edge vs. near edge | **Position-dependent!** ($15.5\text{ px}$ far vs. $12.8\text{ px}$ near) | Non-uniform **projective foreshortening**: the Jacobian $J(x_s, y_s)$ varies across the surface. No constant scale factor can keep the pointer pinned to the grabbed point! |
| `zoom: 2` on ancestor (standardized) | $(10, 0)$ | **$5\text{ unscaled local CSS px}$** | Updating an unscaled `left`/`translateX` or `scrollLeft` by raw `clientX` deltas moves the element $2\times$ faster than the finger (`20 px` on screen for a `10 px` drag). |

#### Why `PointerEvent.offsetX` / `offsetY` Is NOT a Drop-In Fix

Developers often reach for `event.offsetX` / `event.offsetY` because browsers *do* unwind CSS transforms when computing them (`cssom-view-1` lines 2120–2131; Blink `mouse_event.cc:536–555`; WebKit `MouseRelatedEvent.cpp:236–247`; Gecko `Event.cpp:760–790`). However, `offsetX`/`offsetY` has **four fatal defects** for gesture engines:

1. **Always relative to `event.target`, NOT `event.currentTarget`:** As soon as a pointer moves over a child `<button>`, icon, or `<span style="transform: ...">` inside a draggable container, `offsetX`/`offsetY` jumps instantaneously to the child's padding box unless pointer capture (`setPointerCapture`) has already retargeted the stream to `currentTarget`.
2. **Returns CSS-zoom-scaled units (unlike `clientWidth`/`offsetWidth`):** Verified directly in Blink (`mouse_event.cc:529–555`), WebKit (`MouseRelatedEvent.cpp:236–247`), and Gecko (`Event.cpp:760–790`) — all three engines divide `offsetX`/`offsetY` only by browser page zoom, **not** by the element's CSS `currentCSSZoom` (see §30.1.4).
3. **Padding-box origin, not border-box origin:** `offsetX = 0` starts inside `border-left-width`, whereas CSS `transform-origin`, `getBoundingClientRect()`, and `DOMMatrix` chains reference the **border box** (for HTML elements).
4. **Integer rounding on `MouseEvent` vs. fractional on `PointerEvent`:** In Blink (`mouse_event.cc:628` vs. `pointer_event.cc:126–133`), `MouseEvent.offsetX` rounds to integer (`std::round`), while `PointerEvent.offsetX` returns subpixel `double` only when fractional coordinates are enabled.

---

### 30.1.2 2D Affine Inverse via `DOMMatrix` (Points vs. Displacement & Velocity Vectors)

#### `DOMMatrix` Column-Major Specification (`geometry-1`)

Per **W3C Geometry Interfaces Level 1** (`w3c/csswg-drafts@35ceacb13f`, `geometry-1/Overview.bs` lines 680–705, 813–850), a `DOMMatrix` / `DOMMatrixReadOnly` stores a $4 \times 4$ matrix in **column-major** indexing `m<col><row>` (`m11` through `m44`), acting on **column vectors** $p = [x, y, z, w]^T$ by pre-multiplication (`matrix * pointVector`, lines 225–245):

$$
M =
\begin{bmatrix}
m_{11} & m_{21} & m_{31} & m_{41} \\
m_{12} & m_{22} & m_{32} & m_{42} \\
m_{13} & m_{23} & m_{33} & m_{43} \\
m_{14} & m_{24} & m_{34} & m_{44}
\end{bmatrix}
\quad \xrightarrow{\text{2D subset (`is2D === true`)}} \quad
M_{2\text{D}} =
\begin{bmatrix}
a & c & 0 & e \\
b & d & 0 & f \\
0 & 0 & 1 & 0 \\
0 & 0 & 0 & 1
\end{bmatrix}
$$

where `a = m11`, `b = m12`, `c = m21`, `d = m22`, `e = m41` (X translation), `f = m42` (Y translation). Note the critical index convention:
- Translation lives in **column 4**: `(m41, m42, m43)`.
- Perspective lives in **row 4**: `(m14, m24, m34)` — specifically CSS `perspective(d)` sets **`m34 = -1 / d`** (column 3, row 4), **NOT** `m43`!

> **Singular Matrix Trap (`geometry-1`, lines 1652–1658):** `DOMMatrix.prototype.inverse()` and `invertSelf()` **never throw** on a singular matrix (e.g., `scale(0)` or `rotateY(90deg)`). Per spec step 2 of `invertSelf()`: *"If the current matrix is not invertible set all attributes to `NaN` and set `is2D` to `false`."* Always check `Number.isFinite(inv.m11)` before consuming an inverted `DOMMatrix`! (Passing a `NaN` matrix to `.toString()` *does* throw a `SyntaxError`.)

#### Mapping Points vs. Displacement / Velocity Vectors

Given a 2D affine matrix $M$ mapping **element local coordinates → layout viewport coordinates**, its inverse $N = M^{-1}$ maps **viewport → element local**:

1. **Mapping a Point $p_s = (x_s, y_s)$** (homogeneous $w = 1$):
   $$
   \begin{bmatrix} x_e \\ y_e \\ 0 \\ 1 \end{bmatrix}
   =
   \begin{bmatrix}
   n_a & n_c & 0 & n_e \\
   n_b & n_d & 0 & n_f \\
   0 & 0 & 1 & 0 \\
   0 & 0 & 0 & 1
   \end{bmatrix}
   \begin{bmatrix} x_s \\ y_s \\ 0 \\ 1 \end{bmatrix}
   =
   \begin{bmatrix}
   n_a x_s + n_c y_s + n_e \\
   n_b x_s + n_d y_s + n_f \\
   0 \\
   1
   \end{bmatrix}
   $$
   In JavaScript: `const localPt = inv.transformPoint(new DOMPoint(e.clientX, e.clientY));`.

2. **Mapping a Displacement $(\Delta x_s, \Delta y_s)$ or Velocity $(v_{x,s}, v_{y,s})$ Vector** (homogeneous $w = 0$):
   - **WRONG:** `inv.transformPoint(new DOMPoint(dx, dy))` defaults `w = 1`, which **corrupts the vector by adding the translation $(n_e, n_f)$**!
   - **RIGHT (Option A — Homogeneous $w = 0$):** Pass `new DOMPoint(dx, dy, 0, 0)` to `inv.transformPoint(...)`. Because `DOMPoint` multiplies `[dx, dy, 0, 0]^T`, column 4 `(m41, m42)` multiplies `0` and drops out identically:
     $$
     \begin{bmatrix} \Delta x_e \\ \Delta y_e \\ 0 \\ 0 \end{bmatrix}
     =
     \begin{bmatrix}
     n_a & n_c & 0 & n_e \\
     n_b & n_d & 0 & n_f \\
     0 & 0 & 1 & 0 \\
     0 & 0 & 0 & 1
     \end{bmatrix}
     \begin{bmatrix} \Delta x_s \\ \Delta y_s \\ 0 \\ 0 \end{bmatrix}
     =
     \begin{bmatrix}
     n_a \Delta x_s + n_c \Delta y_s \\
     n_b \Delta x_s + n_d \Delta y_s \\
     0 \\
     0
     \end{bmatrix}
     $$
   - **RIGHT (Option B — Zero Translation Explicitly):** Clone the linear submatrix (`e = 0, f = 0`, i.e., `m41 = 0, m42 = 0`), or compute `localEnd - localStart` directly from transformed endpoints.
   - **Critical Caveat for Projective 3D:** Under CSS `perspective()`, local displacement is **NOT** a linear function of $(\Delta x_s, \Delta y_s)$ alone — you MUST project both endpoints $(x_{s,0}, y_{s,0})$ and $(x_{s,1}, y_{s,1})$ onto the element plane via §30.1.3 and take their difference: $\Delta p_e = \Phi^{-1}(p_{s,1}) - \Phi^{-1}(p_{s,0})$!

#### Building the Element-to-Viewport Transform Chain Accurately

A notoriously common bug in hand-rolled `getComputedStyle(el).transform` chains is ignoring **CSS Transforms Level 2 individual transform properties** (`translate`, `rotate`, `scale`) and **`transform-origin`**. Per CSS Transforms Level 2 (`css-transforms-2/Overview.bs` §"Current Transformation Matrix"), an element's local transform matrix composes in strict order:

$$
T_{\text{local}} = T(\text{origin}) \cdot M_{\text{translate}} \cdot M_{\text{rotate}} \cdot M_{\text{scale}} \cdot M_{\text{offset-path}} \cdot M_{\text{transform}} \cdot T(-\text{origin})
$$

Reading only `getComputedStyle(el).transform` **silently ignores** `translate: 40px 0`, `rotate: 30deg`, and `scale: 1.5`! Furthermore, when walking up the DOM tree from `el` to the viewport:
- Multiply parent **layout offsets** (`offsetLeft`, `offsetTop`, `clientLeft`, `clientTop` minus ancestor `scrollLeft`, `scrollTop`, stopping at `position: fixed`!).
- Apply each ancestor's **`perspective` + `perspective-origin`** matrix to its children (`css-transforms-2` lines 266–272):
  $$
  M_{\text{persp}} = T(p_x, p_y, 0) \cdot P(d) \cdot T(-p_x, -p_y, 0), \quad P(d)_{4,3} \equiv m_{34} = -\frac{1}{d}
  $$
- Respect **`transform-style: flat`** (the default!) and grouping properties (`opacity < 1`, `filter`, `overflow !== 'visible'`, `clip-path`, `isolation: isolate`): an ancestor that does not preserve 3D **flattens** its descendant plane ($z$-row projected onto $z = 0$) before applying the ancestor's own transform.
- Multiply by CSS **`zoom`** (`el.currentCSSZoom` or ancestor `zoom` ratios; see §30.1.4).

---

### 30.1.3 3D Perspective Ray-Plane Intersection (Mathematical Proof & TypeScript Implementation)

#### Why Naïve `M.inverse().transformPoint(new DOMPoint(x, y, 0, 1))` FAILS Under CSS `perspective(d)`

Consider an element whose local coordinate plane lies at $z_e = 0$, mapped into post-perspective clip coordinates by an accumulated $4 \times 4$ matrix $M$ containing at least one perspective transform (`m34 = -1/d`, or any nonzero row-4 component $m_{14}, m_{24}, m_{34}$):

$$
\begin{bmatrix} x' \\ y' \\ z' \\ w' \end{bmatrix}
= M \begin{bmatrix} x_e \\ y_e \\ 0 \\ 1 \end{bmatrix},
\qquad
(x_s, y_s, z_s) = \left(\frac{x'}{w'},\ \frac{y'}{w'},\ \frac{z'}{w'}\right)
$$

When a `PointerEvent` fires at viewport coordinates $(x_s, y_s)$:
1. The browser delivers only the **2D screen projection** $(x_s, y_s)$ — it does **NOT** expose the post-perspective depth $z_s = z' / w'$.
2. Geometrically, the screen pixel $(x_s, y_s)$ defines a **3D viewing ray** passing through all depths $z_s \in \mathbb{R}$:
   $$
   R(z_s) = \begin{bmatrix} x_s \\ y_s \\ z_s \\ 1 \end{bmatrix}
   $$
3. **Why setting $z_s = 0$ fails:** Calling `M.inverse().transformPoint(new DOMPoint(x_s, y_s, 0, 1))` asks: *"What 3D point in element space projects to $(x_s, y_s, z_s = 0)$?"* Unless the hit point happens to lie on the exact intersection line where the tilted element crosses the screen plane $z = 0$, the inverted point has **$z_e \neq 0$** — it floats in empty 3D space in front of or behind the element instead of lying on the element's surface $z_e = 0$!

#### Numerically Verified Worked Counterexample (Python 3 Verified)

Take a $200 \times 200\text{ px}$ card at viewport origin `(0, 0)` with `transform-origin: 50% 50%` (`(100, 100)`) and:

```css
.card {
  width: 200px;
  height: 200px;
  transform-origin: 50% 50%;
  transform: perspective(600px) rotateY(45deg);
}
```

Pick local element point $p_e = (180, 140, 0)$ (80 px right of center, 40 px below center):
- **Forward projection $M \cdot [180, 140, 0, 1]^T$:**
  - Clip coordinates: $x' = 165.9966$, $y' = 149.4281$, $z' = -56.5685$, $w' = 1.094281$.
  - Perspective division $(\div w')$: viewport hit is $(x_s, y_s) = (151.6947,\ 136.5537)$, with **true screen depth $z_s = -51.6947$**.
- **Naïve inverse `N.transformPoint(new DOMPoint(151.6947, 136.5537, 0, 1))` (with `x/w, y/w`):**
  - Produces $(x_{\text{naive}}, y_{\text{naive}}, z_{\text{naive}}) = (\mathbf{136.5537},\ \mathbf{136.5537},\ \mathbf{+36.5537})$ — a massive **$43.58\text{ px}$ error** on a $200\text{ px}$ card (over 21% of the card's width)!

---

#### Exact Derivation — Method A: Closed-Form $4 \times 4$ Ray-Plane Intersection

Let $N = M^{-1}$ (assuming $M$ is invertible). Because $M [x_e, y_e, 0, 1]^T = w' [x_s, y_s, z_s, 1]^T$, pre-multiplying both sides by $N$ gives:

$$
\frac{1}{w'} \begin{bmatrix} x_e \\ y_e \\ 0 \\ 1 \end{bmatrix}
= N \begin{bmatrix} x_s \\ y_s \\ z_s \\ 1 \end{bmatrix}
=
\begin{bmatrix}
n_{11} & n_{21} & n_{31} & n_{41} \\
n_{12} & n_{22} & n_{32} & n_{42} \\
n_{13} & n_{23} & n_{33} & n_{43} \\
n_{14} & n_{24} & n_{34} & n_{44}
\end{bmatrix}
\begin{bmatrix} x_s \\ y_s \\ z_s \\ 1 \end{bmatrix}
$$

Equating the **third row** ($z_e = 0$ plane constraint) immediately solves uniquely for the unknown screen depth $z_s$:

$$
n_{13} x_s + n_{23} y_s + n_{33} z_s + n_{43} = 0
\quad \Longrightarrow \quad
\boxed{z_s = -\frac{n_{13} x_s + n_{23} y_s + n_{43}}{n_{33}}}
\qquad (n_{33} \neq 0)
$$

*(Note `DOMMatrix` column-major naming: $n_{13}$ is `N.m13` = row 3 col 1, $n_{23}$ is `N.m23` = row 3 col 2, $n_{33}$ is `N.m33` = row 3 col 3, $n_{43}$ is `N.m43` = row 3 col 4!)*

Substituting $z_s$ back into $q = N \cdot [x_s, y_s, z_s, 1]^T$ and performing homogeneous division yields the exact element-local point:

$$
x_e = \frac{q_x}{q_w}, \qquad y_e = \frac{q_y}{q_w}, \qquad z_e = \frac{q_z}{q_w} = 0
$$

- **Degeneracy condition 1 ($|n_{33}| < \epsilon$):** The viewing ray is parallel to the element's plane (the card is seen edge-on, e.g., `rotateY(90deg)`). No unique intersection exists.
- **Degeneracy condition 2 ($|q_w| < \epsilon$):** The screen pixel lies on the element's vanishing horizon ($w' \to \infty$); $q_w < 0$ indicates the intersection lies **behind the camera** ($w' < 0$ in CSS Transforms 2 §`processing-of-perspective-transformed-boxes`, line 598) and should be rejected!
- **Numerical check on worked example:** $z_s = -51.6947 \implies (x_e, y_e, z_e) = (180.0000000000,\ 140.0000000000,\ 0.00 \times 10^{0})$ (error $= 5.7 \times 10^{-14}\text{ px}$).

---

#### Exact Derivation — Method B: Equivalent $3 \times 3$ Planar Homography $H$ (Recommended in Production!)

Because every point on the element plane has $z_e = 0$, column 3 of $M$ (`m31, m32, m33, m34`) is multiplied by $0$, and row 3 (`m13, m23, m33, m43`) only produces the discarded depth $z'$. Dropping column 3 and row 3 of $M$ directly yields the exact **$3 \times 3$ planar homography $H$**:

$$
\begin{bmatrix} x' \\ y' \\ w' \end{bmatrix}
=
\underbrace{\begin{bmatrix}
m_{11} & m_{21} & m_{41} \\
m_{12} & m_{22} & m_{42} \\
m_{14} & m_{24} & m_{44}
\end{bmatrix}}_{H}
\begin{bmatrix} x_e \\ y_e \\ 1 \end{bmatrix}
$$

Inverting $H$ gives:

$$
\begin{bmatrix} u \\ v \\ s \end{bmatrix}
= \operatorname{adj}(H) \begin{bmatrix} x_s \\ y_s \\ 1 \end{bmatrix},
\qquad
\boxed{(x_e, y_e) = \left(\frac{u}{s},\ \frac{v}{s}\right)}
$$

where the **adjugate** (cofactor transpose) $\operatorname{adj}(H) = \det(H) \cdot H^{-1}$ avoids dividing by $\det(H)$ because $\det(H)$ cancels identically during the homogeneous division $(u/s, v/s)$! Expanding explicitly in `DOMMatrix` fields:

$$
\begin{aligned}
u &= (m_{22} m_{44} - m_{42} m_{24})\, x_s - (m_{21} m_{44} - m_{41} m_{24})\, y_s + (m_{21} m_{42} - m_{41} m_{22}) \\
v &= -(m_{12} m_{44} - m_{42} m_{14})\, x_s + (m_{11} m_{44} - m_{41} m_{14})\, y_s - (m_{11} m_{42} - m_{41} m_{12}) \\
s &= (m_{12} m_{24} - m_{22} m_{14})\, x_s - (m_{11} m_{24} - m_{21} m_{14})\, y_s + (m_{11} m_{22} - m_{21} m_{12})
\end{aligned}
$$

##### Proof of Algebraic Equivalence & Why Method B Strictly Dominates Method A

1. **Exact equivalence when $M$ is invertible:** By Cramer's rule / block matrix Schur complement, solving $(M^{-1} [x_s, y_s, z_s, 1]^T)_3 = 0$ eliminates the 3rd row and column of $M$, which is algebraically identical to inverting the $(1,2,4) \times (1,2,4)$ submatrix $H$. Verified in Python across arbitrary nested `perspective` + `rotateY` + `rotateX` + `rotateZ` + non-uniform `scale`: $|(x_A, y_A) - (x_B, y_B)| = 1.15 \times 10^{-13}\text{ px}$.
2. **Handles singular 4×4 matrices where `DOMMatrix.inverse()` returns all-`NaN`!** If the element or any ancestor applies `scaleZ(0)` or `transform-style: flat` flattening (which zeroes the $z$-row/column, making $\det(M_{4 \times 4}) = 0$), **Method A collapses completely** because `M.inverse()` produces all `NaN`. Yet the $2\text{D} \to 2\text{D}$ planar projection $H$ remains **completely invertible** ($\det(H) = 0.6168 \neq 0$ in our Python `scaleZ(0)` test, recovering the true local point to $1.71 \times 10^{-13}\text{ px}$)!
3. **Zero heap allocations & 3× fewer FLOPs:** Computes the inverse directly from the 9 `DOMMatrix` fields without calling `M.inverse()` or allocating intermediate `DOMPoint`s — ideal for 120–240 Hz `pointermove` / `pointerrawupdate` loops.

---

#### Method C: Black-Box 4-Corner Projective Calibration (Heckbert Quad Map)

What if an element sits inside third-party CSS combining `position: sticky`, `transform-style: flat` / `preserve-3d` mixing, CSS `zoom`, `offset-path`, and arbitrary nested transforms that you do not control?

Because any planar CSS element undergoes a **2D projective homography** from its local border box $[0, W] \times [0, H]$ to the viewport (even across arbitrary chains of 3D perspective, flattening, `sticky`, and `zoom`!), placing 4 zero-size corner probe nodes at local $(0, 0), (W, 0), (W, H), (0, H)$ and reading their viewport coordinates $p_0, p_1, p_2, p_3$ via `getBoundingClientRect()` (once on `pointerdown`, NOT on every move!) recovers the **exact browser-computed homography** in closed form using Paul Heckbert's unit-square-to-quadrilateral formula (verified to $2.34 \times 10^{-13}\text{ px}$ in Python!).

#### Complete TypeScript Implementation (`CoordinateSpaceMapper`)

```ts
export interface LocalPoint2D {
  readonly x: number;
  readonly y: number;
}

export interface ProjectiveHitResult extends LocalPoint2D {
  /** Signed homogeneous denominator; <= 0 means horizon or behind camera (invalid). */
  readonly w: number;
  /** True when the projection is well-conditioned and in front of the viewer. */
  readonly valid: boolean;
}

const EPS = 1e-10;

/**
 * Method B (Recommended): Exact viewport (clientX, clientY) -> local element (x, y, z=0)
 * via 3x3 planar homography adjugate extracted from the 4x4 element-to-viewport DOMMatrix.
 *
 * Works for 2D affine, 3D perspective (m34 = -1/d), AND singular 4x4 transforms like scaleZ(0).
 */
export function unprojectClientToLocal3x3(
  elementToViewport: DOMMatrixReadOnly,
  clientX: number,
  clientY: number,
): ProjectiveHitResult {
  const { m11, m12, m14, m21, m22, m24, m41, m42, m44 } = elementToViewport;

  // Adjugate of H = [[m11, m21, m41], [m12, m22, m42], [m14, m24, m44]]
  const c11 = m22 * m44 - m42 * m24;
  const c12 = -(m21 * m44 - m41 * m24);
  const c13 = m21 * m42 - m41 * m22;

  const c21 = -(m12 * m44 - m42 * m14);
  const c22 = m11 * m44 - m41 * m14;
  const c23 = -(m11 * m42 - m41 * m12);

  const c31 = m12 * m24 - m22 * m14;
  const c32 = -(m11 * m24 - m21 * m14);
  const c33 = m11 * m22 - m21 * m12;

  // Check determinant of H for edge-on / collapsed planes (e.g. rotateY(90deg), scaleX(0))
  const detH = m11 * c11 + m21 * c21 + m41 * c31;
  if (!Number.isFinite(detH) || Math.abs(detH) < EPS) {
    return { x: NaN, y: NaN, w: 0, valid: false };
  }

  const u = c11 * clientX + c12 * clientY + c13;
  const v = c21 * clientX + c22 * clientY + c23;
  const s = c31 * clientX + c32 * clientY + c33;

  // True post-transform clip w' has sign det(H) / s (or check forward w' directly):
  if (Math.abs(s) < EPS) {
    return { x: NaN, y: NaN, w: 0, valid: false };
  }

  const x = u / s;
  const y = v / s;
  const forwardW = m14 * x + m24 * y + m44;

  // CSS Transforms 2 §processing-of-perspective-transformed-boxes: points with w' <= 0 lie behind camera.
  return { x, y, w: forwardW, valid: Number.isFinite(x) && Number.isFinite(y) && forwardW > EPS };
}

/**
 * Method A: Exact 4x4 ray-plane intersection using pre-inverted N = M.inverse().
 * Solves n13*xs + n23*ys + n33*zs + n43 = 0 for screen depth zs, then divides by w.
 * Note: Fails if M is 4x4-singular (e.g. scaleZ(0)); prefer Method B in general.
 */
export function unprojectClientToLocal4x4(
  viewportToElement: DOMMatrixReadOnly,
  clientX: number,
  clientY: number,
): ProjectiveHitResult {
  const { m13, m23, m33, m43 } = viewportToElement;
  if (!Number.isFinite(m33) || Math.abs(m33) < EPS) {
    return { x: NaN, y: NaN, w: 0, valid: false };
  }

  const zs = -(m13 * clientX + m23 * clientY + m43) / m33;
  const q = viewportToElement.transformPoint(new DOMPoint(clientX, clientY, zs, 1));
  if (!Number.isFinite(q.w) || Math.abs(q.w) < EPS) {
    return { x: NaN, y: NaN, w: 0, valid: false };
  }

  return { x: q.x / q.w, y: q.y / q.w, w: q.w, valid: q.w > EPS };
}

/**
 * Exact 2D affine displacement / velocity vector mapping (zeroes translation via w = 0).
 * ONLY valid when elementToViewport has NO perspective (m14 === 0 && m24 === 0 && m34 === 0).
 * Under 3D perspective, compute localEnd - localStart via unprojectClientToLocal3x3() instead!
 */
export function mapAffineDeltaToLocal(
  viewportToElement: DOMMatrixReadOnly,
  dxClient: number,
  dyClient: number,
): LocalPoint2D {
  // Homogeneous w = 0 excludes translation (m41, m42) cleanly.
  const v = viewportToElement.transformPoint(new DOMPoint(dxClient, dyClient, 0, 0));
  return { x: v.x, y: v.y };
}

/**
 * Method C (Heckbert Quad Homography): Given viewport positions of the 4 border-box corners
 * p0=(0,0), p1=(W,0), p2=(W,H), p3=(0,H), builds the exact 3x3 homography H mapping
 * local [0, W] x [0, H] -> viewport, then returns an inverse mapper viewport -> local.
 * Works through arbitrary unknown CSS sticky/zoom/perspective/preserve-3d ancestor chains!
 */
export function createQuadUnprojector(
  p0: LocalPoint2D,
  p1: LocalPoint2D,
  p2: LocalPoint2D,
  p3: LocalPoint2D,
  localWidth: number,
  localHeight: number,
): ((clientX: number, clientY: number) => ProjectiveHitResult) | null {
  const dx1 = p1.x - p2.x;
  const dy1 = p1.y - p2.y;
  const dx2 = p3.x - p2.x;
  const dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;

  const denom = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(denom) < EPS) return null;

  const g = (sx * dy2 - sy * dx2) / denom;
  const h = (dx1 * sy - dy1 * sx) / denom;
  // Unit square [0,1]^2 -> viewport homography [[a, b, c], [d, e, f], [g, h, 1]]
  const a = p1.x - p0.x + g * p1.x;
  const b = p3.x - p0.x + h * p3.x;
  const c = p0.x;
  const d = p1.y - p0.y + g * p1.y;
  const e = p3.y - p0.y + h * p3.y;
  const f = p0.y;

  // Precompute adjugate of unit-square homography
  const A = e - f * h;
  const B = c * h - b;
  const C = b * f - c * e;
  const D = f * g - d;
  const E = a - c * g;
  const F = c * d - a * f;
  const G = d * h - e * g;
  const Hc = b * g - a * h;
  const I = a * e - b * d;

  return (clientX: number, clientY: number): ProjectiveHitResult => {
    const s = G * clientX + Hc * clientY + I;
    if (Math.abs(s) < EPS) return { x: NaN, y: NaN, w: 0, valid: false };
    const u = (A * clientX + B * clientY + C) / s;
    const v = (D * clientX + E * clientY + F) / s;
    const forwardW = g * u + h * v + 1;
    return {
      x: u * localWidth,
      y: v * localHeight,
      w: forwardW,
      valid: Number.isFinite(u) && Number.isFinite(v) && forwardW > EPS,
    };
  };
}
```

---

### 30.1.4 Standardized CSS `zoom` (CSS Viewport Level 1 — 2024–2026 Convergence)

#### Historical Divergence & 2024–2026 Cross-Browser Convergence

Originally introduced in IE 5.5 and copied with incompatible quirks by WebKit (Safari 3.1) and Blink (Chrome 1), CSS `zoom` spent two decades unstandardized: Chromium previously returned unscaled rects or double-scaled offsets inconsistently, Safari returned unscaled `getBoundingClientRect()` rects, and Firefox did not support `zoom` at all. Between 2024 and 2026, all three engines converged on **CSS Viewport Module Level 1** (`w3c/csswg-drafts/css-viewport-1#zoom-property`) and **CSSOM View** (`cssom-view-1`):

| Milestone | Release | Verified Standards Alignment (`mdn/browser-compat-data@5ffb51db7f` & Release Notes) |
| --- | --- | --- |
| **Firefox 126** | May 2024 | First browser to ship standardized CSS `zoom` + **`Element.currentCSSZoom`** (`css/properties/zoom.json`, `api/Element.json`). Note: SVG `zoom` fixed in **Firefox 131** (Mozilla Bugs `1905023`, `878346`). Supports `@keyframes` animation of `zoom` from FF 126. |
| **Chrome / Edge 128** | Aug 2024 | Shipped `StandardizedCSSZoom`: aligned `getBoundingClientRect()`, `getClientRects()`, `offset*`, `client*`, `scroll*`, and `getComputedStyle()` with CSS Viewport L1, and shipped **`Element.currentCSSZoom`** (`element.cc:2835–2843`). Note: `@keyframes` animation of `zoom` shipped in **Chrome 150**. |
| **Safari 18.4** | Mar 2025 | Removed legacy non-standard `zoom: reset` value (`css/properties/zoom.json`, Chrome had removed it in Chrome 59). |
| **Safari / iOS 26.4** | Mar 24, 2026 | Shipped **`Element.currentCSSZoom`** (`Element.cpp:1838`) AND fixed `getBoundingClientRect()` / `getClientRects()` to return **scaled** lengths according to CSS `zoom` instead of unscaled lengths (Safari 26.4 Release Notes). `@keyframes` animation of `zoom` remains `false` in Safari as of Dec 2026. |

#### Core Specification Semantics (`css-viewport-1` lines 469–625)

1. **Affects layout (unlike `transform: scale()`):** `zoom` pre-multiplies all used CSS `<length>` values (and replaced element natural sizes, background images, and nested `<iframe>`s, except fenced frames) by the element's **effective zoom** — the product of computed `zoom` across the element and all flat-tree ancestors.
2. **Web-compat quirk for `0`:** `zoom: 0` and `zoom: 0%` are treated as `1` (100%); negative values are invalid.
3. **Cross-iframe propagation:** An `<iframe>` inside a `zoom: 2` container inherits `effectiveZoom = 2`, which also multiplies the inner frame's `window.devicePixelRatio` (`css-viewport-1` line 624)!
4. **`offsetParent` boundary change (`cssom-view-1` line 1908):** Any ancestor whose `effective zoom` differs from the element becomes its `offsetParent`, preventing mixed-zoom arithmetic in `offsetLeft`/`offsetTop`.

#### Master Coordinate & Geometry Table Under Standardized CSS `zoom`

Consider `<div id="box" style="width: 100px; height: 100px; zoom: 2; overflow: scroll">` (effective zoom $z = 2$, rendered box $= 200 \times 200$ layout-viewport CSS px):

| API / Property | Standardized Coordinate Space | Example Value at `width: 100px; zoom: 2` | Verification Source | Gesture Engineering Implication |
| --- | :---: | :---: | --- | --- |
| `PointerEvent.clientX` / `clientY` | **Scaled** (viewport CSS px) | Spans **`200`** across `#box` | `cssom-view-1` L2110–2116; Blink `mouse_event.cc:254–261` | Delta across `#box` is $2\times$ local unscaled width; divide by `el.currentCSSZoom` to get unscaled local CSS px. |
| `PointerEvent.pageX` / `pageY` | **Scaled** (document CSS px) | Spans **`200`** across `#box` | `cssom-view-1` L2096–2108 | Same scaling as `clientX/Y` plus viewport scroll. |
| **`PointerEvent.offsetX` / `offsetY`** | **Scaled** *(CSS-zoomed padding box!)* | Spans **`0 → 200`** across `#box` | **Source-verified trap:** Blink `mouse_event.cc:529–555`, WebKit `MouseRelatedEvent.cpp:236–247`, Gecko `Event.cpp:760–790` | **Critical Trap!** All 3 engines divide `offsetX/Y` only by browser *page zoom*, **NOT** element CSS `zoom`! Computing `e.offsetX / el.clientWidth` gives `200 / 100 = 2.0` (200%)! Divide by `el.currentCSSZoom`! |
| `Element.getBoundingClientRect()` | **Scaled** (viewport CSS px) | `width: 200`, `height: 200` | `css-viewport-1` L614; WPT `getBoundingClientRect-zoom.html` | Matches `clientX/Y` directly! `(e.clientX - rect.left) / rect.width` is zoom-invariant on non-rotated boxes! *(Pre-Safari 26.4 returned `100`!)* |
| `Element.getClientRects()` / `IntersectionObserver` | **Scaled** (viewport CSS px) | `width: 200` | `css-viewport-1` L614–617 | Matches `clientX/Y`. |
| `HTMLElement.offsetWidth` / `offsetHeight` | **Unscaled** (element local px) | **`100`** | `cssom-view-1` L1959–1986 | Multiply by `el.currentCSSZoom` to compare against `getBoundingClientRect().width`. |
| `HTMLElement.offsetLeft` / `offsetTop` | **Unscaled** (relative to `offsetParent`) | Unscaled local offset | `cssom-view-1` L1917–1957; WPT `offsetTop-offsetLeft-with-zoom.html` | Note: `offsetParent` breaks at zoom boundaries (`cssom-view-1` L1908). |
| `Element.clientWidth` / `clientHeight` / `clientLeft` / `clientTop` | **Unscaled** (element local px) | **`100`** | `cssom-view-1` L1690–1718; WPT `client-props-zoom.html` | Does **not** scale with `zoom`; divide `clientX` drag delta by `currentCSSZoom` before comparing. |
| `Element.scrollLeft` / `scrollTop` / `scrollWidth` / `scrollHeight` | **Unscaled** *(except viewport-propagated root!)* | `scrollWidth: 250` (for `250px` child), `scrollLeft` in unscaled px | `css-viewport-1` L619–623; WPT `scroll-zoom.html` | To drag-scroll a zoomed container 1:1 with the finger: `el.scrollLeft -= dxClient / el.currentCSSZoom`! **Exception:** root `document.scrollingElement.scrollTop` is in **scaled viewport units** (`css-viewport-1` L621–623). |
| `getComputedStyle(el).width` / `transform` / `transformOrigin` | **Unscaled** | `"100px"` | `css-viewport-1` L612 | Unscaled local CSS pixels. |
| `Element.currentCSSZoom` | Scalar effective zoom factor | **`2`** (`1` if `display: none`) | `cssom-view-1` L1719–1720; Blink `element.cc:2835–2843`; WebKit `Element.cpp:1838` | Excludes browser page zoom (`EffectiveZoom / InitialZoom`). Baseline across Chrome 128+, Firefox 126+, Safari 26.4+! |

#### `Element.currentCSSZoom` Browser Support & Safe Fallback

| Browser | `Element.currentCSSZoom` | Standardized `getBoundingClientRect()` under `zoom` |
| --- | --- | --- |
| Chrome / Edge / Chrome Android | **128+** (Aug 2024) | **128+** |
| Firefox / Firefox Android | **126+** (May 2024) | **126+** (SVG fixed in 131+) |
| Safari / Safari iOS | **26.4+** (Mar 24, 2026) | **26.4+** |

```ts
/**
 * Returns the effective CSS zoom factor of an element (excluding browser page zoom).
 * Uses standardized Element.currentCSSZoom (Chrome 128+, Firefox 126+, Safari 26.4+)
 * with a flat-tree CSSStyleDeclaration fallback for pre-26.4 Safari / legacy Chromium.
 */
export function getEffectiveCSSZoom(el: Element): number {
  if ('currentCSSZoom' in el && typeof (el as Element & { currentCSSZoom?: number }).currentCSSZoom === 'number') {
    const z = (el as Element & { currentCSSZoom: number }).currentCSSZoom;
    return Number.isFinite(z) && z > 0 ? z : 1;
  }

  let zoom = 1;
  let cur: Element | null = el;
  while (cur) {
    const raw = getComputedStyle(cur).getPropertyValue('zoom');
    if (raw) {
      const parsed = raw.endsWith('%') ? parseFloat(raw) / 100 : parseFloat(raw);
      if (Number.isFinite(parsed) && parsed > 0) {
        zoom *= parsed;
      }
    }
    const parent: Node | null = cur.parentNode;
    cur = parent instanceof Element ? parent : parent instanceof ShadowRoot ? parent.host : null;
  }
  return zoom;
}
```

---

### 30.1.5 SVG Coordinate Mapping (`getScreenCTM()`) & Cross-Engine Bugs

Inside an `<svg viewBox="0 0 1000 500" preserveAspectRatio="xMidYMid meet">` containing nested `<g transform="translate(100,50) rotate(30) scale(1.5)">`, viewport pixels `(clientX, clientY)` differ wildly from SVG user units.

The W3C SVG 2 API `SVGGraphicsElement.prototype.getScreenCTM()` (`w3c/svgwg`, supported in Chrome 1+, Firefox 1.5+, Safari 3+/iOS 1+) returns the cumulative 2D `DOMMatrix` (formerly `SVGMatrix`) mapping the **element's local SVG user space → layout viewport (screen) CSS pixels**, folding in:
- Nested SVG `transform` attributes and CSS `transform` on SVG elements,
- `viewBox` scaling and `preserveAspectRatio` letterboxing/offset,
- The outermost `<svg>` element's layout position, border, and padding in the HTML document.

#### Canonical `DOMPoint` Mapping Pattern

```ts
/**
 * Maps viewport (clientX, clientY) to local SVG user-space coordinates of `svgEl`.
 * Returns null if `svgEl` is unrendered (display:none / detached) or has a singular CTM.
 */
export function clientToSvgPoint(
  svgEl: SVGGraphicsElement,
  clientX: number,
  clientY: number,
): LocalPoint2D | null {
  const ctm = svgEl.getScreenCTM();
  if (!ctm) return null; // Returned when SVG has display:none or is disconnected!

  const inv = ctm.inverse();
  if (!Number.isFinite(inv.a) || !Number.isFinite(inv.d)) {
    return null; // Singular CTM (e.g. scale(0) or zero-area viewBox)
  }

  // Prefer DOMPoint over deprecated svgRoot.createSVGPoint()
  const pt = new DOMPoint(clientX, clientY).matrixTransform(inv);
  return { x: pt.x, y: pt.y };
}
```

#### Verified Cross-Engine `getScreenCTM()` Bugs (Source-Audited)

Despite universal availability, `getScreenCTM()` has **severe live cross-engine bugs** whenever SVG interacts with **HTML ancestor CSS transforms** or **CSS `zoom`**:

1. **WebKit / Safari Bug [`209220`](https://webkit.org/b/209220) — Ancestor HTML CSS Transforms Ignored (`SVGGraphicsElement.cpp:136–150`):**
   - Verified directly in `WebKit/WebKit@741227ecb3` (`Source/WebCore/svg/SVGGraphicsElement.cpp:138–148`): in WebKit's non-LBSE path (`!layerBasedSVGEngineEnabled()`), `computeCTM()` walks `parentOrShadowHostElement()` and **terminates immediately on the first non-SVG ancestor**:
     ```cpp
     // WebKit Source/WebCore/svg/SVGGraphicsElement.cpp:138-142
     for (RefPtr<Element> currentElement = element; currentElement;
          currentElement = currentElement->parentOrShadowHostElement()) {
         RefPtr svgElement = dynamicDowncast<SVGElement>(*currentElement);
         if (!svgElement)
             break; // <-- Stops before HTML ancestor CSS transform: scale()/rotate()!
         ctm = svgElement->localCoordinateSpaceTransform(mode).multiply(ctm);
     ```
   - **Real-world impact:** Wrapping an `<svg>` inside a pan/zoom container (`<div style="transform: scale(2.5) translate(...)">`) breaks `svgEl.getScreenCTM()` completely in Safari (reported still biting production pan/zoom SVG apps in Jan 2026)!
   - **WebKit LBSE CSS `zoom` note (`SVGGraphicsElement.cpp:125–134`):** Under Layer-Based SVG Engine (`layerBasedSVGEngineEnabled()`), WebKit uses `SVGTransformComputation` across render layers AND re-applies `cssZoom = svgRoot->style().usedZoom() / svgRoot->frame().pageZoomFactor()` (WebKit Bug `96361`).
2. **Blink / Chromium `SvgNewZoom` Inner-Element Un-Zooming (`svg_graphics_element.cc:126–155`):**
   - Verified in `chromium/chromium@81385fb2a4` (`third_party/blink/renderer/core/svg/svg_graphics_element.cc:128–154`): under standardized CSS `zoom`, inner SVG elements' `LocalCoordinateSpaceTransform()` bakes `EffectiveZoom` into translations (`E()`, `F()`), so Blink explicitly inverse-scales inner elements (`local.SetE(local.E() / zoom)`) while keeping the outermost `<svg>` in zoomed viewport pixels. Pre-Chrome 128 builds diverged sharply under CSS `zoom`.
3. **Gecko / Firefox Bugs:**
   - **Firefox 126–130 SVG `zoom` broken:** Fixed in **Firefox 131** (Mozilla Bugs `1905023` & `878346`).
   - **Historical ancestor CSS transform bug:** Mozilla Bug [`972041`](https://bugzilla.mozilla.org/show_bug.cgi?id=972041) (`getScreenCTM` ignoring CSS transforms on HTML ancestors).
   - **`transform-box: fill-box` origin bug:** `getCTM()`/`getScreenCTM()` can report wrong matrices in Firefox when SVG elements specify `transform-origin` in `fill-box` object-bounding-box units rather than `view-box` user units.

#### Bulletproof Cross-Browser SVG Workaround (Immune to WebKit Bug `209220`)

Whenever an `<svg>` may live inside CSS-transformed HTML ancestors (such as a canvas/pan-zoom wrapper), **never trust `getScreenCTM()` alone on Safari**. Instead:
- Either apply pan/zoom transforms **inside** an inner `<g id="viewport" transform="...">` (keeping all HTML ancestors untransformed), OR
- Combine `svgRoot.getBoundingClientRect()` (which **always** includes all HTML ancestor CSS transforms and standardized CSS `zoom`!) with the pure internal SVG `getCTM()` (`svgEl.getCTM()` stops at the `<svg>` viewport and is unaffected by HTML ancestor bugs!) when the ancestor transform is pure scale + translate (no rotation/3D), OR use the **4-corner Heckbert homography** (§30.1.3 Method C) anchored to the `<svg>`'s `viewBox` corners for arbitrary rotation/3D!

---

### 30.1.6 CSSOM `GeometryUtils` (`convertPointFromNode`, `convertQuadFromNode`, `getBoxQuads`)

CSSOM View (`w3c/csswg-drafts/cssom-view-1/Overview.bs`, lines 2135–2290) defines an ideal native solution for every coordinate-mapping problem above — the `GeometryUtils` mixin (included on `Element`, `Text`, `Document`, and `CSSPseudoElement`):

```webidl
interface mixin GeometryUtils {
  sequence<DOMQuad> getBoxQuads(optional BoxQuadOptions options = {});
  DOMQuad  convertQuadFromNode(DOMQuadInit quad, GeometryNode from, optional ConvertCoordinateOptions options = {});
  DOMQuad  convertRectFromNode(DOMRectReadOnly rect, GeometryNode from, optional ConvertCoordinateOptions options = {});
  DOMPoint convertPointFromNode(DOMPointInit point, GeometryNode from, optional ConvertCoordinateOptions options = {});
};
```

In theory, `const localPt = targetEl.convertPointFromNode({ x: e.clientX, y: e.clientY }, document);` solves 2D transforms, 3D perspective ray-plane projection, CSS `zoom`, SVG, scrolling, `position: sticky`, and same-origin nested `<iframe>`s in **one synchronous browser call** (throwing `SecurityError` across cross-origin frames).

#### Verified Browser Support Reality (December 2026 — Do NOT Assume Firefox Ships It!)

A widespread misconception in web documentation is that *"Firefox ships `GeometryUtils`."* Auditing live browser engine source and BCD as of **December 2026** reveals that **`GeometryUtils` is NOT enabled by default for web pages in ANY production browser**:

| Engine / Browser | `getBoxQuads()` (Web Content) | `convertPointFromNode()` / `convertQuadFromNode()` (Web Content) | Source-Verified Status (Dec 2026) |
| --- | :---: | :---: | --- |
| **Firefox / Gecko** | **Disabled by default** *(behind pref)* | **Disabled by default** *(behind pref)* | `mozilla-firefox/firefox@6db35b8f6d`: `StaticPrefList.yaml:11544–11547` (`layout.css.getBoxQuads.enabled: false`), `StaticPrefList.yaml:11484–11487` (`layout.css.convertFromNode.enabled: false`). `nsINode::HasBoxQuadsSupport()` (`dom/base/nsINode.cpp:4150–4153`) enables `getBoxQuads` **only** for privileged `ChromeOnly` / DevTools / Playwright Firefox compartments unless the user flips the pref! |
| **Chrome / Edge / Blink** | **Experimental flag only** | **Experimental flag only** | `chromium/chromium@81385fb2a4`: `runtime_enabled_features.json5:3837–3848` (`GeometryUtils: status: "experimental"`). Blink **Intent to Ship** (provisional desktop target **Chrome 166**, scoping `Element`, `Text`, `Document`; TAG review `#1320`, CSSWG `#14932`, Mozilla standards-position `#1495`, WebKit `#748`). |
| **Safari / WebKit** | **Unsupported** (`false`) | **Unsupported** (`false`) | `mdn/browser-compat-data@5ffb51db7f`: `false`; open WebKit implementation issue & PR (standards-position `#748`). |

#### Progressive-Enhancement Pattern

Feature-detect `convertPointFromNode` so your library automatically upgrades when Chromium 166+ / Gecko / WebKit ship `GeometryUtils`, while relying on `unprojectClientToLocal3x3()` / `createQuadUnprojector()` (§30.1.3) in production today:

```ts
type GeometryNodeWithConvert = Element & {
  convertPointFromNode?: (
    point: DOMPointInit,
    from: Node,
    options?: { fromBox?: 'margin' | 'border' | 'padding' | 'content'; toBox?: 'margin' | 'border' | 'padding' | 'content' },
  ) => DOMPoint;
};

export function clientToElementBorderBox(
  el: Element,
  clientX: number,
  clientY: number,
  fallbackUnproject: (cx: number, cy: number) => ProjectiveHitResult,
): ProjectiveHitResult {
  const gEl = el as GeometryNodeWithConvert;
  if (typeof gEl.convertPointFromNode === 'function') {
    const pt = gEl.convertPointFromNode(
      { x: clientX, y: clientY },
      el.ownerDocument,
      { toBox: 'border' },
    );
    return { x: pt.x, y: pt.y, w: 1, valid: Number.isFinite(pt.x) && Number.isFinite(pt.y) };
  }
  return fallbackUnproject(clientX, clientY);
}
```

---

## 30.2 Nested & Hierarchical Gesture Arbitration on the Web

### 30.2.1 The Real-World Compositional Conflict

Native mobile UI toolkits ship first-class cross-view gesture arbiters — Android's `ViewGroup.onInterceptTouchEvent()` + `NestedScrollingParent3` (**§01, §15**), iOS UIKit's `UIGestureRecognizerDelegate` + `require(toFail:)` (**§03, §16**), and Flutter's `GestureArenaManager` (**§21**). **The Web Platform has NO built-in DOM-level gesture arena.**

Instead, modern web applications routinely nest four or more independent interactive surfaces inside the same pointer stream:

```text
Scrollable Page (vertical native scroll, touch-action: pan-y)
 └─ Pinch-Zoomable Map / Canvas (2-finger pinch + 1-finger pan, touch-action: none)
     └─ Swipe-to-Close Bottom / Side Drawer (vertical or left-edge swipe)
         └─ Horizontal Card Carousel (horizontal pan; independent library or Web Component!)
             └─ Draggable / Tappable Card (1-finger tap or drag)
```

When two or more gesture managers (potentially from **separate component libraries**, React portals, or Shadow DOM trees) attach listeners to ancestor and descendant nodes, the browser simply delivers every `PointerEvent` down the **capture phase** (`window → parent → child`) and back up the **bubble phase** (`child → parent → window`) with zero awareness of which recognizer has "won" the gesture.

---

### 30.2.2 Why Naïve `e.stopPropagation()` on `pointerdown` Breaks Production UI

The most pervasive anti-pattern in web gesture code is calling `event.stopPropagation()` inside a child element's `pointerdown` handler to "protect" the child from a parent gesture manager. **Never do this.** It breaks four distinct runtime invariants:

1. **Destroys Ancestor Stale-Pointer Recovery (`isPrimary` Reaping):**
   - Production gesture engines track active pointers in `Map<pointerId, TrackedPointer>` and use fresh `pointerdown` events with `e.isPrimary === true` (or `e.buttons` checks) to reap orphaned contacts whose `pointerup`/`pointercancel` was lost (e.g., during iOS Safari alerts, iframe boundary crossings, or system notifications; see **§24.1, §24.8**).
   - If a child calls `stopPropagation()` on `pointerdown`, the ancestor manager never observes the fresh primary contact — yet may later receive leaked `pointerup` or secondary-finger `pointerdown` events, permanently corrupting its active pointer count!
2. **Breaks `document` / `window` Telemetry, Focus, & Light-Dismiss Layers:**
   - Popovers, dropdown menus, datepickers, tooltips, click-outside hooks, session analytics, and DevTools/RUM interaction monitors rely on bubble-phase `pointerdown` reaching `document`/`window`. Swallowing `pointerdown` on a child carousel silently prevents an open header dropdown from closing when the user taps or swipes the carousel!
3. **Fails Fundamentally on Deferred Disambiguation:**
   - On `pointerdown`, **no gesture has occurred yet** — the finger has moved `0 px`! A horizontal carousel does *not* know at `pointerdown` whether the user intends a horizontal slide (child owns), a vertical swipe-to-close on the enclosing drawer (parent owns), or a 2-finger pinch-zoom on the enclosing canvas (ancestor owns). Calling `stopPropagation()` on `pointerdown` blinds ancestors before touch slop ($\approx 8\text{–}10\text{ px}$), directional angle, or second-finger arrival can even be evaluated!
4. **Subtle Interaction with `setPointerCapture()` (`w3c/pointerevents` §`Setting pointer capture`):**
   - Calling `child.setPointerCapture(e.pointerId)` retargets subsequent `pointermove`/`pointerup` events to `child`, **but those captured events STILL bubble up through `child`'s DOM ancestors!** Thus, pointer capture alone does *not* silence an ancestor gesture manager listening in bubble phase — you need explicit claim arbitration rather than `stopPropagation()`!

---

### 30.2.3 Four Production Arbitration Architectures

Instead of mutating DOM event propagation on `pointerdown`, production gesture engines separate **event observation** (all layers observe every `pointerdown`, `pointermove`, `pointerup`, `pointercancel`) from **gesture ownership** (explicit arbitration via a lightweight coordinator).

```mermaid
flowchart TD
    PD["pointerdown (capture -> target -> bubble)"] --> C1{"Capture-Phase Ancestor Priority? (Arch 3: Edge-Back / Preempt)"}
    C1 -- "Yes (e.g. x < 24px edge)" --> A3["Ancestor registers Pending Barrier / Preempt Claim"]
    C1 -- "No" --> OBS["All Managers Observe pointerdown (NO stopPropagation!)"]
    OBS --> PM["pointermove / 2nd pointerdown"]
    PM --> ESC{"Active Pointers in Subtree >= 2? (Arch 4: Escalation)"}
    ESC -- "Yes" --> A4["Coordinator Cancels Child 1-Finger Pan -> Promotes Ancestor Pinch"]
    ESC -- "No" --> SLOP{"Slop & Axis Threshold Crossed?"}
    SLOP -- "Child axis & not at boundary" --> A1["Arch 1: Child Claims pointerId in Shared Registry"]
    SLOP -- "Child at boundary (index == 0 / max)" --> A2["Arch 2: Child Calls handoff() -> Parent Drawer Claims Remaining Delta"]
    A1 --> BLOCK["Parent Checks isClaimedByOther(pointerId) -> Defers / Yields"]
    A3 --> FAIL{"Ancestor Gesture Fails / Cancels?"}
    FAIL -- "Yes" --> RELEASE["Release requireFailure Barrier -> Child Activates"]
    FAIL -- "No (Ancestor Wins)" --> CANCEL_CHILD["Coordinator Cancels Waiting Child Recognizers"]
```

#### Architecture 1: Shared Claim Registry (Flutter Arena / UIKit `require(toFail:)` Equivalent)

A singleton coordinator stored on `globalThis[Symbol.for('gesture.arena.v1')]` (allowing independent component bundles, Shadow DOM roots, and micro-frontends to interoperate without sharing JS module instances!) tracks:
- **`claims: Map<number, ClaimRecord>`** keyed by `PointerEvent.pointerId` (active exclusive owner for the lifetime of that contact).
- **`eventClaims: WeakSet<PointerEvent>`** (fast per-event marker for synchronous same-tick arbitration when a child claims on the exact `pointermove` currently bubbling toward a parent!).

**Flow:**
1. On `pointerdown`, both child and parent initialize tracking state (no `stopPropagation()`).
2. On `pointermove`, the inner child reaches its recognition threshold first (bubble order is innermost → outermost!). Before activating, the child calls `arena.claim(e, childOwner)`.
3. In the same event tick, the `pointermove` bubbles to the parent. The parent checks `arena.isClaimedByOther(e, parentOwner)` → sees `true` (both via `eventClaims.has(e)` and `claims.get(e.pointerId)`) and immediately suppresses activation without losing pointer-lifecycle tracking!
4. On `pointerup` / `pointercancel`, the coordinator automatically clears the `pointerId` claim.

#### Architecture 2: Boundary / Edge Yielding (Android `NestedScrollingParent3` Equivalent)

When a child horizontal carousel is at **`index === 0`** and the user drags **right** (`dx > 0`), or at **`index === max`** and drags **left** (`dx < 0`), the child has **0 consumable scroll/slide range** in that direction. Locking the gesture to the child traps the user inside the carousel so the enclosing swipe-to-close drawer or outer pager can never open.

**Android `NestedScrollingParent3` analogy (**§15**):**
1. **Pre-consume (`onNestedPreScroll`):** Optional parent pre-hook (e.g., collapsing header steals vertical delta before inner list scrolls).
2. **Self-consume:** Child consumes as much of $(\Delta x, \Delta y)$ as its bounds allow (`consumedX`, `consumedY`).
3. **Post-yield (`handoff(pointerId, unconsumedDelta)`):** When the child hits a boundary and unconsumed delta exceeds a small release threshold (e.g., `4 px`), the child **releases its claim** (`arena.handoff(pointerId, childOwner, { unconsumedDx, unconsumedDy })`), releases its pointer capture (`releasePointerCapture`), and notifies the waiting ancestor drawer/pager to **claim the pointer mid-flight** starting from the current coordinate as its fresh drag anchor (zero visual jump!).

> **UX Polish Note (Hysteresis):** Never allow flip-flopping back and forth across a boundary within a single stroke without crossing the boundary anchor back by a deadband (or lock the handoff to the parent for the remainder of that contact — matching iOS `UIScrollView` / Android `ViewPager2` nested scroll semantics).

#### Architecture 3: Capture-Phase Inspection + Cross-Manager `requireFailure` (Android `onInterceptTouchEvent` Equivalent)

Sometimes the **ancestor** must take priority over descendants — classic examples:
- An **edge-swipe-back drawer** starting within `clientX < 24 px` of the left screen edge (must win over a button tap or horizontal slider sitting near the left edge).
- A **pull-to-refresh** or **bottom-sheet drag handle** intercepting child list drags when `scrollTop === 0`.

**Flow (analogous to Android `ViewGroup.onInterceptTouchEvent` + UIKit `child.require(toFail: parent)`):**
1. The ancestor attaches a `{ capture: true }` listener on `pointerdown` and `pointermove`.
2. When `pointerdown` lands in the priority zone (e.g., `e.clientX < 24`), the ancestor does **NOT** stop propagation — instead it registers a **`requireFailure` barrier** (`arena.addPendingBarrier(e.pointerId, ancestorOwner)`) during capture phase.
3. Descendant recognizers (tap buttons, inner sliders) see `arena.hasPendingBarrier(e.pointerId, childOwner)` and enter a **`WAITING_FOR_BARRIER`** state (buffering samples instead of firing `tap` or `panstart` immediately).
4. Once movement exceeds slop:
   - If the ancestor recognizes its edge-swipe → it calls `arena.claim(e, ancestorOwner, { preempt: true })`, which invokes `onCancel()` on every waiting descendant and optionally claims `ancestor.setPointerCapture(e.pointerId)`!
   - If the ancestor fails (e.g., finger lifts in place → it was a tap, not an edge swipe!) → ancestor calls `arena.resolveBarrierFailed(e.pointerId, ancestorOwner)` → waiting child button cleanly resolves its tap!

#### Architecture 4: Pointer-Count Escalation (1-Finger Child → 2-Finger Ancestor Pinch)

Consider a draggable sticky note (1-finger pan) placed on a Miro/Figma-style infinite canvas (2-finger pinch-zoom + 2-finger pan):
1. Finger 1 lands on the sticky note and drags 30 px → **Child Card owns `pointerId = 1`** (and called `card.setPointerCapture(1)`).
2. While finger 1 is still down, **Finger 2 lands anywhere inside the ancestor canvas** (even outside the card!).
3. Because the child did **NOT** call `stopPropagation()` on `pointerdown`, the ancestor canvas (or shared `GestureArenaCoordinator`) observes `subtreePointerCount === 2` on Finger 2's `pointerdown`!
4. The ancestor calls **`arena.escalate(subtreePointerIds, canvasPinchOwner)`**:
   - The coordinator calls `childCardOwner.onCancel('escalated-to-multitouch')`, allowing the card to commit or smoothly settle its in-progress 1-finger drag.
   - The child calls `card.releasePointerCapture(1)` (if captured), and the ancestor canvas acquires capture on both pointers (or tracks both at the canvas container).
   - The ancestor pinch recognizer initializes its baseline midpoint & inter-finger distance **from the current positions of Finger 1 and Finger 2 at the instant of escalation** (never from Finger 1's stale `pointerdown` origin!), delivering a completely seamless 1-finger → 2-finger transition!

---

### 30.2.4 Unified TypeScript `GestureArenaCoordinator` Implementation

```ts
export type CancelReason =
  | 'preempted-by-ancestor'
  | 'claimed-by-descendant'
  | 'escalated-to-multitouch'
  | 'handoff-to-parent'
  | 'orientation-change'
  | 'fullscreen-change'
  | 'pointer-lock-change';

export interface GestureParticipant {
  readonly id: string;
  readonly element: Element;
  /** Called synchronously when another participant preempts or escalates ownership. */
  onCancel(pointerIds: readonly number[], reason: CancelReason): void;
  /** Optional hook invoked when a child yields at a boundary (Architecture 2). */
  onHandoffOffer?(
    pointerId: number,
    event: PointerEvent,
    unconsumedDelta: { dx: number; dy: number },
  ): boolean;
}

interface ClaimRecord {
  owner: GestureParticipant;
  priority: number;
}

interface BarrierRecord {
  blocker: GestureParticipant;
  waiters: Set<GestureParticipant>;
}

const ARENA_SYMBOL = Symbol.for('web.gesture.arena.coordinator.v1');

export class GestureArenaCoordinator {
  private readonly claims = new Map<number, ClaimRecord>();
  private readonly eventClaims = new WeakMap<PointerEvent, GestureParticipant>();
  private readonly barriers = new Map<number, BarrierRecord[]>();
  private readonly activePointers = new Map<number, { target: EventTarget | null; x: number; y: number }>();

  /** Retrieve cross-bundle / cross-Shadow-DOM process-wide singleton coordinator. */
  static getShared(): GestureArenaCoordinator {
    const g = globalThis as Record<symbol, unknown>;
    if (!(g[ARENA_SYMBOL] instanceof GestureArenaCoordinator)) {
      g[ARENA_SYMBOL] = new GestureArenaCoordinator();
    }
    return g[ARENA_SYMBOL] as GestureArenaCoordinator;
  }

  /** Call from capture-phase pointerdown/move/up/cancel at a root or manager boundary. */
  trackPointer(event: PointerEvent): void {
    if (event.type === 'pointerdown') {
      // Fresh isPrimary pointerdown reaps stale orphan entries if a prior pointerup was dropped.
      if (event.isPrimary && this.activePointers.size > 0 && event.pointerType === 'mouse') {
        this.clearAll('preempted-by-ancestor');
      }
      this.activePointers.set(event.pointerId, {
        target: event.target,
        x: event.clientX,
        y: event.clientY,
      });
    } else if (event.type === 'pointermove') {
      const entry = this.activePointers.get(event.pointerId);
      if (entry) {
        entry.x = event.clientX;
        entry.y = event.clientY;
      }
    } else if (event.type === 'pointerup' || event.type === 'pointercancel') {
      this.releasePointer(event.pointerId);
    }
  }

  /** Architecture 1: Exclusive claim on threshold activation (returns false if already claimed). */
  claim(
    event: PointerEvent,
    owner: GestureParticipant,
    options: { priority?: number; preempt?: boolean } = {},
  ): boolean {
    const { priority = 0, preempt = false } = options;
    const existing = this.claims.get(event.pointerId);

    if (existing && existing.owner !== owner) {
      if (!preempt && priority <= existing.priority) {
        return false;
      }
      existing.owner.onCancel([event.pointerId], 'preempted-by-ancestor');
    }

    this.claims.set(event.pointerId, { owner, priority });
    this.eventClaims.set(event, owner);

    // If this owner was holding a pending barrier, cancel all waiting descendants.
    const list = this.barriers.get(event.pointerId);
    if (list) {
      for (const b of list) {
        if (b.blocker === owner) {
          for (const waiter of b.waiters) {
            if (waiter !== owner) waiter.onCancel([event.pointerId], 'preempted-by-ancestor');
          }
        }
      }
      this.barriers.delete(event.pointerId);
    }
    return true;
  }

  isClaimedByOther(event: PointerEvent, candidate: GestureParticipant): boolean {
    const evOwner = this.eventClaims.get(event);
    if (evOwner && evOwner !== candidate) return true;
    const rec = this.claims.get(event.pointerId);
    return rec !== undefined && rec.owner !== candidate;
  }

  /** Architecture 2: Child at scroll/carousel boundary yields remaining delta to an ancestor. */
  handoff(
    event: PointerEvent,
    currentOwner: GestureParticipant,
    ancestors: readonly GestureParticipant[],
    unconsumedDelta: { dx: number; dy: number },
  ): boolean {
    const rec = this.claims.get(event.pointerId);
    if (rec && rec.owner !== currentOwner) return false;

    for (const parent of ancestors) {
      if (parent.onHandoffOffer?.(event.pointerId, event, unconsumedDelta)) {
        // Release child's implicit/explicit pointer capture cleanly if held.
        try {
          if (currentOwner.element.hasPointerCapture(event.pointerId)) {
            currentOwner.element.releasePointerCapture(event.pointerId);
          }
        } catch {
          // Ignore NotFoundError if pointer already ended.
        }
        currentOwner.onCancel([event.pointerId], 'handoff-to-parent');
        this.claims.set(event.pointerId, { owner: parent, priority: (rec?.priority ?? 0) + 1 });
        this.eventClaims.set(event, parent);
        return true;
      }
    }
    return false;
  }

  /** Architecture 3: Ancestor capture-phase requireFailure barrier. */
  addPendingBarrier(pointerId: number, blocker: GestureParticipant): void {
    const list = this.barriers.get(pointerId) ?? [];
    if (!list.some((b) => b.blocker === blocker)) {
      list.push({ blocker, waiters: new Set() });
      this.barriers.set(pointerId, list);
    }
  }

  hasPendingBarrier(pointerId: number, candidate: GestureParticipant): boolean {
    const list = this.barriers.get(pointerId);
    if (!list) return false;
    let blocked = false;
    for (const b of list) {
      if (b.blocker !== candidate) {
        b.waiters.add(candidate);
        blocked = true;
      }
    }
    return blocked;
  }

  resolveBarrierFailed(pointerId: number, blocker: GestureParticipant): void {
    const list = this.barriers.get(pointerId);
    if (!list) return;
    const remaining = list.filter((b) => b.blocker !== blocker);
    if (remaining.length === 0) {
      this.barriers.delete(pointerId);
    } else {
      this.barriers.set(pointerId, remaining);
    }
  }

  /** Architecture 4: Multi-touch escalation (cancels 1-finger child owners, promotes ancestor). */
  escalateSubtree(
    ancestor: GestureParticipant,
    priority = 100,
  ): readonly { pointerId: number; x: number; y: number }[] {
    const promoted: { pointerId: number; x: number; y: number }[] = [];
    const canceledByOwner = new Map<GestureParticipant, number[]>();

    for (const [pointerId, pos] of this.activePointers) {
      const targetNode = pos.target instanceof Node ? pos.target : null;
      if (targetNode && !ancestor.element.contains(targetNode)) continue;

      const existing = this.claims.get(pointerId);
      if (existing && existing.owner !== ancestor) {
        try {
          if (existing.owner.element.hasPointerCapture(pointerId)) {
            existing.owner.element.releasePointerCapture(pointerId);
          }
        } catch {
          // Ignore NotFoundError.
        }
        const ids = canceledByOwner.get(existing.owner) ?? [];
        ids.push(pointerId);
        canceledByOwner.set(existing.owner, ids);
      }

      this.claims.set(pointerId, { owner: ancestor, priority });
      promoted.push({ pointerId, x: pos.x, y: pos.y });
    }

    for (const [owner, ids] of canceledByOwner) {
      owner.onCancel(ids, 'escalated-to-multitouch');
    }
    return promoted;
  }

  releasePointer(pointerId: number): void {
    this.claims.delete(pointerId);
    this.barriers.delete(pointerId);
    this.activePointers.delete(pointerId);
  }

  /** Flush all active gesture claims on orientationchange / fullscreenchange / pointerlockchange. */
  clearAll(reason: CancelReason): void {
    const byOwner = new Map<GestureParticipant, number[]>();
    for (const [pointerId, { owner }] of this.claims) {
      const ids = byOwner.get(owner) ?? [];
      ids.push(pointerId);
      byOwner.set(owner, ids);
    }
    this.claims.clear();
    this.barriers.clear();
    this.activePointers.clear();
    for (const [owner, ids] of byOwner) {
      owner.onCancel(ids, reason);
    }
  }
}
```

---

## 30.3 Pointer Lock API, Fullscreen API & Screen Orientation Lock

### 30.3.1 Pointer Lock API (`w3c/pointerlock`)

The **Pointer Lock API** (`w3c/pointerlock@c2692a6b60`) hides the system cursor, removes viewport/screen-edge clamping, and routes unbounded relative mouse/trackpad deltas (`movementX`, `movementY`) directly to a single locked target element — essential for FPS cameras, 3D orbit/CAD tumble, infinite jog-dial spinners, and unbounded 2D canvas panning.

#### Modern IDL, Options & Verified Browser Support Matrix (Dec 2026)

```webidl
dictionary PointerLockOptions {
  boolean unadjustedMovement = false;
};

partial interface Element {
  Promise<undefined> requestPointerLock(optional PointerLockOptions options = {});
};

partial interface Document {
  attribute EventHandler onpointerlockchange;
  attribute EventHandler onpointerlockerror;
  undefined exitPointerLock();
};

partial interface mixin DocumentOrShadowRoot {
  readonly attribute Element? pointerLockElement;
};
```

*(Note Shadow DOM retargeting per `w3c/pointerlock` lines 536–582: if `<canvas>` inside `#root1` holds the lock, `document.pointerLockElement` returns the shadow host `#host1`, while `root1.pointerLockElement` returns `#canvas`, and sibling `root2.pointerLockElement` returns `null`!)*

| Feature (`mdn/browser-compat-data@5ffb51db7f` & Live Source) | Chrome / Edge | Chrome Android | Firefox (Desktop) | Firefox Android | Safari (macOS) | Safari iOS / iPadOS |
| --- | --- | --- | --- | --- | --- | --- |
| `Element.requestPointerLock()` | **37+** *(Promise from **92+**)* | **144+** *(`PointerLockOnAndroid: stable`)* | **50+** *(Promise in live `Element.webidl:357`)* | **50+** *(mirror)* | **10.1+** *(Promise from **18.4+**)* | **Unsupported (`false`)** |
| `{ unadjustedMovement: true }` | **88+** *(Windows, macOS 10.15.1+, ChromeOS; **NOT Linux**!)* | **144+** | **152+** *(July 2026, Bug `2037802`)* | **Unsupported (`false`)** | **18.4+** | **Unsupported (`false`)** |
| `MouseEvent.movementX` / `movementY` | **37+** | **144+** | **41+** | **41+** | **9+** | **17+** *(unlocked/external mouse)* |
| `document.pointerLockElement` / `exitPointerLock()` / events | **36–37+** | **144+** | **50+** | **50+** | **10.1+** | **Unsupported (`false`)** |

> **Critical Portability Warning on `{ unadjustedMovement: true }`:** When the underlying OS does not support raw unaccelerated input (e.g., **Chrome on Linux**, or platforms where the driver cannot bypass acceleration), `requestPointerLock({ unadjustedMovement: true })` **rejects with `NotSupportedError`** and fires `pointerlockerror` (`w3c/pointerlock` lines 380–395; Blink `pointer_lock_controller.cc:261–265`). Always catch `NotSupportedError` and retry with `{ unadjustedMovement: false }`! Also note that **you can toggle `unadjustedMovement` while already locked** without exiting lock simply by calling `requestPointerLock({ unadjustedMovement: !current })` again (if that change fails, the original lock remains active!).

#### `PointerEvent` / `MouseEvent` Semantics & Engine Quirks Under Pointer Lock

1. **Frozen Absolute Coordinates & Suppressed Boundary Events (`w3c/pointerlock` lines 173–178, 634–645):**
   - While locked, `clientX`, `clientY`, `screenX`, and `screenY` remain **frozen** at the cursor's pre-lock coordinates (`Blink mouse_event.cc:245–251`: `GetPointerLockPosition(...)`).
   - Boundary & drag events (`mouseenter`, `mouseleave`, `mouseover`, `mouseout`, `drag`, `drop`) are **suppressed**; only `movementX` and `movementY` advance on `mousemove` / `pointermove` / `pointerrawupdate`.
   - **Never compute velocity from `clientX - prevClientX` while locked** — it will always be `0`! Switch your gesture input adapter to integrate `(e.movementX, e.movementY)` whenever `document.pointerLockElement !== null`.
2. **`setPointerCapture()` MUST Throw `InvalidStateError` Under Pointer Lock (Normative PE L3/L4!):**
   - Verified in **W3C Pointer Events Level 4** (`w3c/pointerevents@7affe62fa4`, `index.html:1586–1587`, §`Setting pointer capture` step 4):
     > *"If this method is invoked while the `element`'s node document has a locked element (`pointerLockElement`), throw an `"InvalidStateError"` `DOMException`."*
   - **Real-world crash:** Generic drag libraries that unconditionally call `el.setPointerCapture(e.pointerId)` inside every `pointerdown` handler **throw an uncaught `InvalidStateError`** the moment the user clicks inside a pointer-locked canvas (e.g., firing a weapon or dragging an orbit handle)! Always guard `if (!document.pointerLockElement && !root.pointerLockElement) el.setPointerCapture(e.pointerId)`.
3. **High-DPI `movementX`/`movementY` Scaling Divergence (`w3c/pointerlock#42`):**
   - **Blink (`mouse_event.cc:263–271`, `pointer_event_factory.cc:88–105`):** When `is_raw_movement_event` is true (locked/raw mouse movement), Blink passes `web_pointer_properties.movement_x / movement_y` straight through **without dividing by `devicePixelRatio` / page zoom** (leaving a longstanding `TODO(crbug.com/982379)` comment in live `mouse_event.cc:263–268`). For unlocked `pointermove`, Blink computes integer differences with `device_scale_factor = 1` (`pointer_event_factory.cc:91–102`).
   - **Gecko (`dom/events/MouseEvent.cpp:440–462`):** Uses raw platform `mMovement` when supplied under pointer lock, and otherwise converts `DevPixelsToCSSPixels(mRefPoint) - DevPixelsToCSSPixels(mLastRefPoint)` (CSS pixels!).
   - **Safari / WebKit:** Reports logical macOS points (CSS pixels) for adjusted movement, and raw HID counts when `unadjustedMovement: true` (Safari 18.4+).
   - **First-frame spike hazard:** On macOS and Windows, the very first `mousemove`/`pointermove` immediately following `pointerlockchange` can deliver a giant synthetic warp jump (e.g., `|movementX| > 500`) as the OS re-centers the hidden cursor. **Always discard or clamp outliers on the first 1–2 events after lock acquisition** (e.g., reject jumps $> 300\text{ px}$ within the first `50 ms` of lock entry).

#### User Activation, Fullscreen Ordering, Escape-Key Cooldown & Rate Limits

1. **Call `requestPointerLock()` BEFORE `requestFullscreen()` (Normative Spec Note!):**
   - Per `w3c/pointerlock` lines 353–359:
     > *"When a single user activation initiates both pointer lock and fullscreen, the `requestPointerLock()` call succeeds **only when it is made before** a fullscreen request because fullscreen is a **transient activation-consuming API**."*
   - Calling `await el.requestFullscreen()` first consumes the click's transient activation, causing the subsequent `el.requestPointerLock()` to reject with `NotAllowedError` / `SecurityError`!
2. **Chromium's 1.25 s Escape-Key Exit Cooldown (`pointer_lock_controller.cc:23–24, 56–74, 93–105`):**
   - Verified directly in `chromium/chromium@81385fb2a4` (`chrome/browser/ui/exclusive_access/pointer_lock_controller.cc:23–24`):
     ```cpp
     constexpr base::TimeDelta kEffectiveUserEscapeDuration = base::Milliseconds(1250);
     ```
   - When the user presses **Escape**, `PointerLockController::HandleUserPressedEscape()` ejects pointer lock **in the browser process before the page receives a `keydown` event**, and records `last_user_escape_time_ = base::TimeTicks::Now()`.
   - Any `requestPointerLock()` call within **1250 ms** fails with **`SecurityError`** (`PointerLockResult::kUserEscapeCooldown`: *"Pointer lock cannot be acquired immediately after the user has exited the lock."*), **even with a fresh user click!**
   - **Two verified Chromium exemptions (`pointer_lock_controller.cc:56`):**
     - **Page-initiated exit (`document.exitPointerLock()`):** Sets `last_unlocked_by_target = true`, bypassing the 1.25 s cooldown completely! (Bind a secondary pause key like `P` or `Tab` that calls `document.exitPointerLock()` for instant zero-cooldown pause/resume!)
     - **Active HTML Fullscreen:** Skips the Escape cooldown gate.
3. **Blink Renderer Sliding-Window Rate Limiter (`pointer_lock_controller.h:143–144`, `pointer_lock_controller.cc:125–141`):**
   - Even outside the 1.25 s Escape cooldown, Blink enforces `RateLimitPointerLockRequests` (`status: "stable"`): more than **`kMaxLocksInWindow = 10`** requests within **`kLockRateLimitWindow = 2 seconds`** immediately rejects with **`NotAllowedError`** (*"Too many pointer lock requests in a short window of time."*). **Never poll/retry `requestPointerLock()` in a tight `setInterval` loop!**
4. **Sandboxed `<iframe>` & Touchscreen Constraints:**
   - Inside `<iframe sandbox="...">`, missing the **`allow-pointer-lock`** token immediately rejects with `SecurityError` (`pointer_lock_controller.cc:94–116`).
   - **Touchscreens:** Pointer Lock is designed around relative indirect cursors (mice/trackpads). Safari iOS returns `false` (API absent); Firefox Android lacks `unadjustedMovement`; **Chrome Android 144+** enabled Pointer Lock (`PointerLockOnAndroid: stable`) specifically for Android tablets/devices with external physical mice/touchpads — direct finger touches cannot lock a cursor. Always feature-detect `'requestPointerLock' in Element.prototype` AND inspect `event.pointerType === 'mouse'` before requesting lock, falling back to virtual touch-drag pads on `pointerType === 'touch'`.

#### Production Cross-Browser `acquirePointerLock()` Helper

```ts
export interface PointerLockAcquireResult {
  readonly locked: boolean;
  readonly unadjusted: boolean;
  readonly errorName?: string;
}

/**
 * Safely acquires Pointer Lock across Chrome/Edge/Firefox/Safari:
 * - Handles both Promise-returning (modern) and void-returning (legacy) implementations.
 * - Falls back automatically from unadjustedMovement: true -> false on NotSupportedError (e.g. Chrome Linux).
 * - Surfaces SecurityError (Chromium 1.25s Esc cooldown) cleanly so UI can prompt the user to click again.
 */
export async function acquirePointerLock(
  el: Element,
  preferUnadjusted = true,
): Promise<PointerLockAcquireResult> {
  if (typeof el.requestPointerLock !== 'function') {
    return { locked: false, unadjusted: false, errorName: 'NotSupportedError' };
  }

  const attempt = async (unadjusted: boolean): Promise<PointerLockAcquireResult> => {
    try {
      const maybePromise = unadjusted
        ? (el.requestPointerLock as (opts?: { unadjustedMovement?: boolean }) => Promise<void> | void)({
            unadjustedMovement: true,
          })
        : el.requestPointerLock();

      if (maybePromise && typeof (maybePromise as Promise<void>).then === 'function') {
        await maybePromise;
        return { locked: true, unadjusted };
      }

      // Legacy void-returning browsers (pre-Chrome 92, pre-Safari 18.4, older Firefox):
      return await new Promise<PointerLockAcquireResult>((resolve) => {
        const doc = el.ownerDocument;
        const cleanup = () => {
          doc.removeEventListener('pointerlockchange', onChange);
          doc.removeEventListener('pointerlockerror', onError);
        };
        const onChange = () => {
          cleanup();
          const root = el.getRootNode() as Document | ShadowRoot;
          resolve({ locked: root.pointerLockElement === el, unadjusted });
        };
        const onError = () => {
          cleanup();
          resolve({ locked: false, unadjusted: false, errorName: 'PointerLockError' });
        };
        doc.addEventListener('pointerlockchange', onChange, { once: true });
        doc.addEventListener('pointerlockerror', onError, { once: true });
      });
    } catch (err) {
      const errorName = err instanceof DOMException ? err.name : 'UnknownError';
      return { locked: false, unadjusted: false, errorName };
    }
  };

  if (preferUnadjusted) {
    const res = await attempt(true);
    if (res.locked) return res;
    if (res.errorName === 'NotSupportedError') {
      return attempt(false); // Automatic fallback (e.g., Chrome on Linux)
    }
    return res;
  }

  return attempt(false);
}
```

---

### 30.3.2 Fullscreen API (`whatwg/fullscreen`)

#### Specification Mechanics & Modern Options (`whatwg/fullscreen@8ddc5e5a19`)

```webidl
enum FullscreenNavigationUI { "auto", "show", "hide" };
enum FullscreenKeyboardLock { "browser", "none" };

dictionary FullscreenOptions {
  FullscreenKeyboardLock keyboardLock = "none";
  FullscreenNavigationUI navigationUI = "auto";
};

partial interface Element {
  Promise<undefined> requestFullscreen(optional FullscreenOptions options = {});
  attribute EventHandler onfullscreenchange;
  attribute EventHandler onfullscreenerror;
};
```

- **Transient User Activation Required & Consumed (`fullscreen.bs` lines 310–315):** Must be called from an activation-triggering input event (`click`, `pointerup`, mouse `pointerdown`, `keydown` — **NOT** `touchstart` or touch `pointerdown`, which do NOT grant transient activation in HTML!). Succeeding consumes transient activation immediately.
- **Options Support (`mdn/browser-compat-data@5ffb51db7f`):**
  - `requestFullscreen()` (unprefixed, returning `Promise`): Chrome 71+, Edge 79+, Firefox 64+, Safari **16.4+**.
  - `navigationUI`: Chrome 71+, Safari 16.4+, Firefox `false`.
  - `keyboardLock` (`"browser"` — allows capturing Escape in fullscreen, requiring 1.5 s hold-Esc to exit): **Safari 26.4+** (Mar 2026), **Firefox 151+**, Chrome `false` (Chrome uses separate `navigator.keyboard.lock(["Escape"])`, `crbug.com/505427218`).

#### iPhone vs. iPadOS Safari Limitations (Verified BCD Dec 2026)

| Apple Platform | `Element.requestFullscreen()` | `document.fullscreenEnabled` | Gesture / UX Constraints |
| --- | --- | :---: | --- |
| **Safari macOS (16.4+)** | Full unprefixed support | `true` | Standard; beware macOS green window-button fullscreen exit occasionally failing to fire `fullscreenchange` in Chromium while resizing `innerHeight`! |
| **iPadOS Safari (16.4+)** | **Partial support** *(prefixed since iPadOS 12)* | `true` | **Mandatory non-disableable overlay close button (`X`)** AND **swiping down from top exits fullscreen**, directly colliding with top-edge canvas/game downward drags! |
| **iPhone Safari (`safari_ios`)** | **UNSUPPORTED (`false`)** | `false` | **ONLY `<video>` supports proprietary `video.webkitEnterFullscreen()`** (native AVPlayer sheet; DOM overlays and custom touch handlers are stripped!). Never gate core mobile touch controls on `requestFullscreen()`. |
| **iOS `WKWebView` (`webview_ios`)** | **UNSUPPORTED (`false`)** | `false` | Even on iPad, in-app `WKWebView` browsers (unless host enables `isElementFullscreenEnabled`) lack Fullscreen API support. |

#### Active Gesture Interruption During Fullscreen Transitions

Entering or exiting fullscreen promotes/demotes the element in the CSS **top layer** and triggers an asynchronous OS window animation (300–500 ms on macOS Spaces / mobile chrome hide). During this transition:
1. Active touches frequently receive `pointercancel` — or silently drop `pointerup`, leaving ghost pointers stuck in active gesture maps.
2. Viewport dimensions and element offsets change across multiple frames, invalidating cached `DOMRect`s, `DOMMatrix` chains, and active drag origins.
3. **Mandatory Guard:** Listen to `document.addEventListener('fullscreenchange', ...)` (and `webkitfullscreenchange` if supporting legacy WebKit) → immediately call `arena.clearAll('fullscreen-change')` and invalidate cached geometry until the next `ResizeObserver` / `requestAnimationFrame` settle!

---

### 30.3.3 Screen Orientation API (`w3c/screen-orientation`) & Mid-Gesture Rotation

#### Specification & Verified Browser Support Matrix (Dec 2026)

`window.screen.orientation` exposes `type` (`"portrait-primary" | "portrait-secondary" | "landscape-primary" | "landscape-secondary"`), `angle` (`0 | 90 | 180 | 270`, **always unsigned/non-negative**, unlike deprecated `window.orientation` which used `-90`!), `change` event, `lock(orientation)`, and `unlock()`.

| Feature (`mdn/browser-compat-data@5ffb51db7f`) | Chrome Desktop | Chrome Android | Firefox Desktop | Firefox Android | Safari macOS | Safari iOS | Android WebView |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `screen.orientation.type` / `angle` / `change` event | **38+** | **38+** | **43+** | **43+** | **16.4+** | **16.4+** | **38+** |
| `screen.orientation.lock()` / `unlock()` | Partial *(always throws `NotSupportedError`)* | **38+** *(requires fullscreen or installed PWA!)* | **144+** *(desktop support landed FF 144)* | **144+** *(FF 79–143 threw `NS_ERROR_UNEXPECTED`, fixed FF 144!)* | **Unsupported (`false`)** | **Unsupported (`false`)** | **Unsupported (`false`)** |

#### Normative Pre-Lock Conditions & Exception Contract (`w3c/screen-orientation@3ac81744dc` lines 413–480)

- **`NotAllowedError`:** Pre-lock condition unmet — on **Chrome Android**, calling `screen.orientation.lock('landscape')` outside fullscreen (or outside an installed standalone PWA) rejects with `NotAllowedError`! You must `await el.requestFullscreen()` **before** `await screen.orientation.lock('landscape')`.
- **`NotSupportedError`:** Platform/OS/desktop window manager disallows locking (or user enabled OS rotation lock, or browser doesn't support `"portrait-secondary"`).
- **`SecurityError`:** Document is hidden (`visibilityState === 'hidden'`) or inside a sandboxed `<iframe>` missing `allow-orientation-lock`.
- **`InvalidStateError`:** Document is not fully active.
- **`AbortError`:** Superseded by another `lock()` or `unlock()` call before completion.

#### `screen.orientation` `change` vs. `window.orientationchange` vs. `window.resize` Firing Order

A classic cross-OS mobile bug is reading `window.innerWidth`, `window.innerHeight`, or `el.getBoundingClientRect()` synchronously inside an orientation listener:

| Platform / Engine | Typical Event Ordering on 90° Rotation | Synchronous `innerWidth` / `getBoundingClientRect()` Inside `orientationchange` / `screen.orientation` `change` |
| --- | --- | --- |
| **Android Chrome** | `screen.orientation` `change` / `orientationchange` → layout viewport resize → `window.resize` | **STALE (old pre-rotation dimensions!)** until `resize` fires or 1–2 `requestAnimationFrame`s later! |
| **iOS Safari (16.4+)** | Layout viewport resize → `orientationchange` / `screen.orientation` `change` → `window.resize` *(and `visualViewport.resize` as address bar animates)* | Usually updated for layout viewport, **but `visualViewport` and bottom toolbar insets settle asynchronously 100–350 ms later!** |
| **Software Keyboard (Android)** | `window.resize` fires **WITHOUT** `screen.orientation` `change`! | `innerWidth > innerHeight` can transiently look "landscape" on a portrait phone when the on-screen keyboard shrinks height — **never infer orientation solely from `innerWidth > innerHeight`!** |

#### Mid-Gesture Device Rotation: Four Simultaneous Failure Modes

When a user physically rotates a phone or tablet **while one or more fingers are actively dragging or pinching**:

1. **Silent `pointerup` Drop / Ghost Pointers:** While modern Chromium/WebKit usually dispatch `pointercancel` when the OS compositor initiates a rotation animation, rapid or interrupted rotations (especially inside `WKWebView` or split-screen foldables) can silently swallow `pointerup`, leaving stuck entries in `activePointers`.
2. **90° Coordinate Axis Rotation Mid-Stroke:** Viewport `(0, 0)` relocates to a different physical corner of the glass; a finger staying physically stationary jumps instantaneously from e.g. `(350, 720)` to `(720, 40)`!
3. **Catastrophic Velocity-Buffer Poisoning:** That single-frame coordinate teleport injects an artificial $\approx 700\text{–}1000\text{ px} / 16\text{ ms} \approx 50{,}000\text{ px/s}$ spike into any swipe/fling velocity ring buffer (**§08, §24.3**), flinging carousels/maps off-screen or triggering accidental dismiss gestures!
4. **Invalidated Cached Geometry & Matrices:** Every cached `getBoundingClientRect()`, `DOMMatrix` ancestor chain, SVG `getScreenCTM()`, and 4-corner Heckbert homography becomes completely wrong.

#### Canonical Mid-Gesture Rotation Defense Pattern

```ts
export function attachViewportStabilityGuards(
  arena: GestureArenaCoordinator,
  onGeometryInvalidated: () => void,
  onGeometrySettled: () => void,
): () => void {
  let rafId = 0;

  const scheduleSettle = () => {
    if (rafId) cancelAnimationFrame(rafId);
    // Double-rAF waits past Android's post-orientationchange layout commit & iOS toolbar frame.
    rafId = requestAnimationFrame(() => {
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        onGeometrySettled();
      });
    });
  };

  const onOrientation = () => {
    arena.clearAll('orientation-change'); // Abort active gestures & flush velocity buffers immediately!
    onGeometryInvalidated();
    scheduleSettle();
  };

  const onFullscreen = () => {
    arena.clearAll('fullscreen-change');
    onGeometryInvalidated();
    scheduleSettle();
  };

  const onPointerLock = () => {
    arena.clearAll('pointer-lock-change');
    onGeometryInvalidated();
  };

  const onResize = () => {
    onGeometryInvalidated();
    scheduleSettle();
  };

  screen.orientation?.addEventListener('change', onOrientation);
  window.addEventListener('orientationchange', onOrientation); // Legacy iOS < 16.4 fallback
  window.addEventListener('resize', onResize, { passive: true });
  window.visualViewport?.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('fullscreenchange', onFullscreen);
  document.addEventListener('pointerlockchange', onPointerLock);

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    screen.orientation?.removeEventListener('change', onOrientation);
    window.removeEventListener('orientationchange', onOrientation);
    window.removeEventListener('resize', onResize);
    window.visualViewport?.removeEventListener('resize', onResize);
    document.removeEventListener('fullscreenchange', onFullscreen);
    document.removeEventListener('pointerlockchange', onPointerLock);
  };
}
```

---

## 30.4 Workaround Matrix, Verification Tests & Source-Verified Findings

### Workaround Matrix (Triage Legend Matches §24.8)

| # | Anti-Pattern / Failure Mode | Root Cause | Affected Engines | Canonical Fix | Status | Test Tier | Cross-Ref |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **1** | **Applying raw `clientX`/`clientY` deltas directly to scaled, rotated, or skewed elements.** Drag lags, reverses axes, or drifts off-axis. | `PointerEvent.clientX/Y` are layout-viewport CSS pixels, unaligned with transformed local axes. | All (Blink, WebKit, Gecko) | Invert the element-to-viewport matrix via `DOMMatrix` (or $3 \times 3$ homography §30.1.3) and map deltas with `w = 0` (2D affine) or endpoint differences (3D). | `Unfixable / architectural constraint` | `Unit` / `WebDriver` | §30.1.1–30.1.2 |
| **2** | **Passing delta/velocity vector `(dx, dy)` to `inv.transformPoint(new DOMPoint(dx, dy))`.** Velocity jumps by thousands of pixels. | `DOMPoint(dx, dy)` defaults to `w = 1`, adding the matrix's translation `(m41, m42)`. | All | Pass `new DOMPoint(dx, dy, 0, 0)` (zeroing translation via `w = 0`), or zero `m41`/`m42`, or subtract transformed endpoints. | `Unfixable / architectural constraint` | `Unit` | §30.1.2 |
| **3** | **Calling `M.inverse().transformPoint(new DOMPoint(x, y, 0, 1))` under CSS `perspective(d)`.** Hit points drift by `20–50+ px` on tilted 3D cards. | Screen point `(x, y)` defines a 3D viewing ray with unknown depth $z_s \neq 0$; setting $z_s = 0$ yields a point off the element plane ($z_e \neq 0$). | All | Use exact $3 \times 3$ planar homography adjugate `unprojectClientToLocal3x3()` (or solve $n_{13}x_s + n_{23}y_s + n_{33}z_s + n_{43} = 0$ for $z_s$) and check `forwardW > 0`. | `Unfixable / architectural constraint` | `Unit` / `WebDriver` | §30.1.3 |
| **4** | **Calling `DOMMatrix.inverse()` on `scaleZ(0)` / flattened 3D matrix without checking `NaN`.** Gesture math silently propagates `NaN`. | Per `geometry-1` §`invertSelf()`, singular matrices return all-`NaN` entries (never throw). | All | Use Method B ($3 \times 3$ homography $H$ succeeds even when $\det(M_{4\times 4}) = 0$!) and always guard `Number.isFinite(inv.m11)`. | `Unfixable / architectural constraint` | `Unit` | §30.1.2–30.1.3 |
| **5** | **Walking only `getComputedStyle(el).transform` while ignoring `translate`, `rotate`, `scale`.** Individual CSS Transforms L2 properties are dropped. | Individual transform properties are NOT serialized into `computedStyle.transform`. | All | Compose `translate → rotate → scale → offset-path → transform` around `transform-origin`, or use 4-corner Heckbert homography (§30.1.3 Method C). | `Unfixable / architectural constraint` | `Unit` / `WebDriver` | §30.1.2–30.1.3 |
| **6** | **Computing `e.offsetX / el.clientWidth` under CSS `zoom: 2`.** Ratio hits `2.0` (200%) at the right edge! | Blink (`mouse_event.cc:529–555`), WebKit (`MouseRelatedEvent.cpp:236–247`), and Gecko (`Event.cpp:760–790`) return **CSS-zoom-scaled** `offsetX/Y`, while `clientWidth` is **unscaled** per CSSOM View! | All (Blink, WebKit, Gecko) | Divide `e.offsetX / getEffectiveCSSZoom(el)` before comparing to `clientWidth`/`offsetWidth`/`scrollLeft`, OR use `(e.clientX - rect.left) / rect.width`. | `Active (must workaround)` | `WebDriver` (cross-browser) | §30.1.4 |
| **7** | **Assuming `getBoundingClientRect()` returns scaled rects or `Element.currentCSSZoom` exists on older Safari/Chrome.** | Standardized CSS `zoom` & `currentCSSZoom` landed in Firefox 126, Chrome 128, and Safari **26.4** (Mar 2026); Safari < 26.4 returned unscaled rects. | Safari < 26.4, Chrome < 128, Firefox < 126 | Use `getEffectiveCSSZoom(el)` fallback helper (§30.1.4); feature-detect `'currentCSSZoom' in el`. | `Version-gated (fixed in FF 126, Chrome 128, Safari 26.4)` | `WebDriver` | §30.1.4 |
| **8** | **Adding `dxClient` directly to `el.scrollLeft` on a CSS-zoomed scroller.** Container scrolls $2\times$ faster than finger at `zoom: 2`. | `Element.scrollLeft` is **unscaled** (WPT `scroll-zoom.html`), whereas `clientX` is **scaled** (except viewport-propagated root scroller!). | All (FF 126+, Chrome 128+, Safari 26.4+) | Update non-root zoomed scrollers by `dxClient / getEffectiveCSSZoom(el)` (leave viewport-propagated `scrollingElement` unscaled by element zoom). | `Active (must workaround)` | `WebDriver` | §30.1.4 |
| **9** | **Trusting `svgEl.getScreenCTM()` when an HTML ancestor has CSS `transform: scale()` / `rotate()`.** SVG hit-testing breaks in Safari. | WebKit Bug `209220` (`SVGGraphicsElement.cpp:138–142`): legacy SVG engine stops walking at the first non-SVG ancestor (`if (!svgElement) break;`). Also FF 126–130 SVG `zoom` bug (`1905023`, fixed FF 131). | WebKit / Safari (non-LBSE); FF 126–130 | Put pan/zoom on an inner SVG `<g transform>` instead of an HTML wrapper, or combine `svgRoot.getBoundingClientRect()` / 4-corner homography with `svgEl.getCTM()`. | `Active (must workaround)` (WebKit `209220`); `Version-gated (fixed in FF 131)` | `WebDriver` (WebKit + Gecko) | §30.1.5 |
| **10** | **Assuming `el.convertPointFromNode()` / `getBoxQuads()` ships in Firefox or Chrome.** `TypeError: el.convertPointFromNode is not a function`. | As of Dec 2026, Gecko defaults BOTH `layout.css.getBoxQuads.enabled` & `layout.css.convertFromNode.enabled` to `false` (`StaticPrefList.yaml:11484, 11544`); Blink `GeometryUtils` is `experimental` (targeting Chrome 166); WebKit is `false`. | All shipping browsers (Dec 2026) | Always feature-detect `typeof el.convertPointFromNode === 'function'` and ship `unprojectClientToLocal3x3()` / Heckbert quad fallback as primary path. | `Active (must workaround)` | `Unit` / `WebDriver` | §30.1.6 |
| **11** | **Calling `e.stopPropagation()` on `pointerdown` to isolate child gestures.** Breaks ancestor stale-pointer recovery, dropdown light-dismiss, and deferred axis/pinch arbitration. | Swallowing `pointerdown` blinds ancestors before slop, axis, or 2nd-finger arrival is known. | All | Never call `stopPropagation()` on `pointerdown`; arbitrate ownership via `GestureArenaCoordinator` (shared claim registry, boundary handoff, capture-phase barriers, multi-touch escalation). | `Unfixable / architectural constraint` | `Unit` / `WebDriver` | §30.2.2–30.2.4 |
| **12** | **Calling `el.setPointerCapture(e.pointerId)` while `document.pointerLockElement !== null`.** Throws uncaught `InvalidStateError`! | Normative PE L3/L4 rule (`w3c/pointerevents` L1586–1587): `setPointerCapture()` MUST throw `InvalidStateError` whenever a pointer lock is active in the document. | All | Always guard `if (!document.pointerLockElement && !root.pointerLockElement)` before `setPointerCapture()`, and release active captures on `pointerlockchange`. | `Unfixable / architectural constraint` | `Unit` / `WebDriver` | §30.3.1 |
| **13** | **Requesting `{ unadjustedMovement: true }` without `NotSupportedError` fallback or handling non-Promise return.** Pointer lock fails entirely on Chrome Linux or pre-18.4 Safari. | `unadjustedMovement` is unsupported on Chrome Linux & Firefox Android; legacy Safari (< 18.4) & older Chrome (< 92) returned `undefined` instead of a `Promise`. | Chrome Linux, Firefox Android, Safari < 18.4 | Use `acquirePointerLock()` (§30.3.1): await if thenable, else listen to `pointerlockchange`/`pointerlockerror`, and catch `NotSupportedError` to retry with `unadjustedMovement: false`. | `Active (must workaround)` (Linux / FF Android); `Version-gated (fixed in Safari 18.4, FF 152)` | `WebDriver` / `Real device` | §30.3.1 |
| **14** | **Calling `requestFullscreen()` BEFORE `requestPointerLock()` in the same click handler, OR tight-polling re-lock after Escape.** Lock rejects with `SecurityError` / `NotAllowedError`. | Fullscreen consumes transient user activation (`w3c/pointerlock` L353–359). Chromium enforces `1250 ms` Escape cooldown (`pointer_lock_controller.cc:23–24`) + renderer rate limit (`10 / 2s`, `pointer_lock_controller.h:143–144`). | All (activation order); Chromium (1.25 s Esc cooldown & rate limit) | Always call `requestPointerLock()` **before** `requestFullscreen()`. On Esc unlock, show a Resume menu (no polling); use `document.exitPointerLock()` for app-initiated pause (skips cooldown!). | `Unfixable / architectural constraint` | `CDP` / `Real device` *(synthetic Esc bypasses browser cooldown!)* | §30.3.1 |
| **15** | **Mixing `movementX/Y` across DPIs or trusting the first frame after lock entry.** Camera sensitivity doubles on Retina Chrome or snaps 180° on lock acquire. | Blink passes raw locked movement unscaled by DPR (`mouse_event.cc:263–271`, `w3c/pointerlock#42`); OS cursor re-centering can emit a synthetic warp delta on frame 1. | All (DPR divergence strongest on Blink vs. Gecko/WebKit) | Expose user sensitivity scaling, discard/clamp first-frame outlier deltas (`> 300 px` within `50 ms` of lock), and never mix `clientX` deltas with `movementX` while locked. | `Active (must workaround)` | `Real device` (HiDPI macOS/Windows) | §30.3.1 |
| **16** | **Relying on `Element.requestFullscreen()` or `screen.orientation.lock()` on iPhone Safari.** Silently fails or throws; iPad fullscreen top-swipe exits app. | iPhone Safari supports ONLY `<video>.webkitEnterFullscreen()` (no Element Fullscreen); Safari / Safari iOS have **zero** `screen.orientation.lock()` support; iPadOS 16.4+ fullscreen exits on top swipe-down. | Safari iOS / iPadOS, `WKWebView`, Android WebView | Feature-detect `document.fullscreenEnabled` and `typeof screen.orientation?.lock === 'function'`; design mobile gesture UI to work cleanly inside standard viewport (`100dvh`) without mandatory fullscreen/orientation lock. | `Unfixable / architectural constraint` | `Real device (XCUITest / Android)` | §30.3.2–30.3.3 |
| **17** | **Reading `innerWidth` / `getBoundingClientRect()` synchronously inside `orientationchange` or `screen.orientation.change`.** Cached hit boxes stay portrait in landscape mode! | On Android Chrome, `orientationchange` / `change` often fires **before** layout finishes resizing (`resize` fires later); on iOS Safari, `visualViewport` settles frames later. | Android Chrome, iOS Safari | Never re-measure synchronously inside `orientationchange`; invalidate caches immediately and re-measure on `ResizeObserver` or double-`requestAnimationFrame` after `resize`. | `Active (must workaround)` | `Real device (XCUITest / Android)` | §30.3.3 |
| **18** | **Not flushing active gestures and velocity ring buffers on mid-gesture rotation / fullscreen transition.** Velocity spikes (`> 50,000 px/s`) fling UI or leave ghost pointers. | 90° rotation teleports viewport coordinates, rotates axes, and can silently drop `pointerup` without `pointercancel`. | All mobile browsers | Subscribe to `screen.orientation.change`, `orientationchange`, `fullscreenchange`, `pointerlockchange` and immediately call `arena.clearAll(...)` to abort gestures & clear velocity buffers. | `Active (must workaround)` | `Real device (XCUITest / Android)` | §30.3.2–30.3.3 |

---

### Concrete Verification Test Suite Recipes

#### 1. Unit Tests (Vitest / Node — `Unit` Tier)

```ts
import { describe, it, expect } from 'vitest';
import {
  unprojectClientToLocal3x3,
  unprojectClientToLocal4x4,
  mapAffineDeltaToLocal,
  createQuadUnprojector,
} from './coordinate-space-mapper';

describe('§30.1 Coordinate Space Math Verification', () => {
  it('maps 2D affine deltas with w=0 without translation leakage', () => {
    // Element translated (100, 50), rotated 90deg, scaled 0.5
    const M = new DOMMatrix().translate(100, 50).rotate(90).scale(0.5);
    const inv = M.inverse();
    // Screen drag (+10, 0) -> local (0, -20)
    const d = mapAffineDeltaToLocal(inv, 10, 0);
    expect(d.x).toBeCloseTo(0, 10);
    expect(d.y).toBeCloseTo(-20, 10);
  });

  it('recovers exact local point under CSS perspective(600px) rotateY(45deg) where naive z=0 fails by 43.58px', () => {
    const P = new DOMMatrix();
    P.m34 = -1 / 600; // CSS perspective(600px)
    const M = new DOMMatrix()
      .translate(100, 100)
      .multiply(P)
      .rotate(0, 45, 0)
      .translate(-100, -100);

    const clip = M.transformPoint(new DOMPoint(180, 140, 0, 1));
    const xs = clip.x / clip.w;
    const ys = clip.y / clip.w;

    // Prove naive z_s = 0 is catastrophically wrong (~43.58 px error):
    const N = M.inverse();
    const naive = N.transformPoint(new DOMPoint(xs, ys, 0, 1));
    expect(Math.hypot(naive.x / naive.w - 180, naive.y / naive.w - 140)).toBeGreaterThan(43);

    // Prove Method A (4x4 ray-plane) and Method B (3x3 homography) both recover (180, 140) to < 1e-10:
    const hitA = unprojectClientToLocal4x4(N, xs, ys);
    const hitB = unprojectClientToLocal3x3(M, xs, ys);
    expect(hitA.valid).toBe(true);
    expect(hitB.valid).toBe(true);
    expect(hitA.x).toBeCloseTo(180, 10);
    expect(hitA.y).toBeCloseTo(140, 10);
    expect(hitB.x).toBeCloseTo(180, 10);
    expect(hitB.y).toBeCloseTo(140, 10);
  });

  it('survives singular 4x4 scaleZ(0) via Method B (3x3 homography) even when DOMMatrix.inverse() returns NaN', () => {
    const P = new DOMMatrix();
    P.m34 = -1 / 800;
    const M = new DOMMatrix().translate(200, 150).multiply(P).rotate(0, 35, 0).scale(1, 1, 0).translate(-200, -150);

    expect(Number.isNaN(M.inverse().m11)).toBe(true); // 4x4 is singular!

    const clip = M.transformPoint(new DOMPoint(310, 95, 0, 1));
    const hitB = unprojectClientToLocal3x3(M, clip.x / clip.w, clip.y / clip.w);
    expect(hitB.valid).toBe(true);
    expect(hitB.x).toBeCloseTo(310, 10);
    expect(hitB.y).toBeCloseTo(95, 10);
  });

  it('recovers exact point from 4 projected corners via Heckbert quad homography', () => {
    const P = new DOMMatrix();
    P.m34 = -1 / 650;
    const M = new DOMMatrix().translate(320, 230).multiply(P).rotate(-22, 38, 0).translate(-200, -150);
    const proj = (x: number, y: number) => {
      const c = M.transformPoint(new DOMPoint(x, y, 0, 1));
      return { x: c.x / c.w, y: c.y / c.w };
    };
    const unproject = createQuadUnprojector(proj(0, 0), proj(400, 0), proj(400, 300), proj(0, 300), 400, 300)!;
    const screen = proj(273.4, 198.7);
    const res = unproject(screen.x, screen.y);
    expect(res.valid).toBe(true);
    expect(res.x).toBeCloseTo(273.4, 9);
    expect(res.y).toBeCloseTo(198.7, 9);
  });
});
```

#### 2. Cross-Browser E2E / WebDriver & CDP Verification Matrix

| Scenario to Verify | Primary Test Tier | Key Assertions |
| --- | :---: | --- |
| **CSS `zoom: 2` `offsetX` vs `clientWidth` vs `getBoundingClientRect()`** | `WebDriver` (Playwright Chromium + Firefox + WebKit) | Dispatch trusted click at visual center of `100×100` `zoom: 2` box: assert `rect.width === 200`, `el.clientWidth === 100`, `el.currentCSSZoom === 2`, `e.offsetX ≈ 100` (scaled!), and `e.offsetX / el.currentCSSZoom ≈ 50` (unscaled center!). |
| **SVG `getScreenCTM()` inside `<div style="transform: scale(2)">`** | `WebDriver` (WebKit + Chromium + Gecko) | Compare `clientToSvgPoint()` vs. `createQuadUnprojector()` across all 3 engines; assert Safari workaround keeps hit error `< 1 px` despite WebKit Bug `209220`. |
| **Nested Carousel → Drawer Boundary Handoff & 2-Finger Escalation** | `WebDriver` / `CDP` (`Input.dispatchTouchEvent`) | (a) Slide carousel at `index === 0` rightward: assert carousel hands off cleanly to parent drawer with zero jump; (b) start 1-finger card drag, inject 2nd touch outside card: assert card `onCancel('escalated-to-multitouch')` fires and canvas pinch begins smoothly. |
| **`setPointerCapture()` Guard Under Pointer Lock** | `WebDriver` (headed desktop browser) | Acquire pointer lock on click, dispatch `pointerdown` on locked canvas: assert gesture handler checks `document.pointerLockElement` and does **NOT** throw `InvalidStateError`. |
| **Chromium 1.25 s Escape Cooldown** | `Real device` (desktop OS keyboard) | *Caveat verified in §30.3.1:* CDP/WebDriver-injected Escape keys bypass `WebContents::PreHandleKeyboardEvent`, so **only physical OS keystrokes** reproduce Chromium's 1.25 s `kUserEscapeCooldown`! |
| **Mid-Gesture 90° Rotation & iPad Fullscreen Swipe-Down** | `Real device (XCUITest / Android)` | Hold finger on draggable canvas while rotating device 90°: assert `arena.clearAll('orientation-change')` flushes velocity buffer (zero post-rotation fling), and geometry re-measures cleanly after double-rAF. |

---

### Summary of Non-Obvious Source-Verified Findings (§30)

1. **`PointerEvent.offsetX` / `offsetY` is CSS-zoom-scaled in ALL THREE engines** (`Blink mouse_event.cc:529–555`, `WebKit MouseRelatedEvent.cpp:236–247`, `Gecko Event.cpp:760–790`) — unlike `clientWidth`, `offsetWidth`, and `scrollLeft` which are **unscaled** under CSS Viewport L1! Dividing `e.offsetX / el.clientWidth` inside a `zoom: 2` element silently returns `2.0` (`200%`) at the right edge unless divided by `el.currentCSSZoom`.
2. **Standardized CSS `zoom` and `Element.currentCSSZoom` reached 3-engine convergence in March 2026:** Firefox **126** (May 2024; SVG fixed in **131**), Chrome/Edge **128** (Aug 2024), and **Safari / iOS 26.4** (March 24, 2026 — shipping `currentCSSZoom` and fixing `getBoundingClientRect()` to return scaled lengths).
3. **CSSOM `GeometryUtils` (`convertPointFromNode`, `convertQuadFromNode`, `getBoxQuads`) is NOT enabled by default for web pages in ANY production browser as of December 2026:** Gecko defaults both `layout.css.getBoxQuads.enabled` (`StaticPrefList.yaml:11546`) and `layout.css.convertFromNode.enabled` (`StaticPrefList.yaml:11486`) to `false` (ChromeOnly/DevTools only); Blink keeps `GeometryUtils` at `status: "experimental"` (`runtime_enabled_features.json5:3839`, provisional Intent to Ship target Chrome 166); WebKit is `false`.
4. **The $3 \times 3$ planar homography adjugate ($H$ extracted by dropping column 3 & row 3 of $M_{4\times 4}$) strictly dominates $4 \times 4$ `DOMMatrix.inverse()` ray-plane intersection:** It agrees numerically to $1.15 \times 10^{-13}\text{ px}$ on invertible 3D perspective transforms **and** remains exact even when `scaleZ(0)` or `transform-style: flat` makes $M_{4\times 4}$ singular (where `DOMMatrix.inverse()` returns all-`NaN`).
5. **WebKit Bug `209220` (`SVGGraphicsElement.cpp:138–142`) breaks `getScreenCTM()` inside HTML CSS transforms** because WebKit's non-LBSE loop exits immediately (`if (!svgElement) break;`) upon encountering the first HTML ancestor.
6. **Pointer Lock now has TWO independent Chromium abuse gates:** the browser-process **1250 ms Escape cooldown** (`chrome/browser/ui/exclusive_access/pointer_lock_controller.cc:23–24` → `SecurityError`, bypassed by page-initiated `document.exitPointerLock()` or fullscreen!) **plus** Blink's renderer-process **sliding-window rate limiter** (`kMaxLocksInWindow = 10` per `2 s` → `NotAllowedError`, `pointer_lock_controller.h:143–144`).
7. **2026 Pointer Lock & Orientation milestones verified in BCD/source:** `Chrome Android 144` shipped Pointer Lock (`PointerLockOnAndroid: stable`), `Safari 18.4` & `Firefox 152` (July 2026, Bug `2037802`) shipped `{ unadjustedMovement: true }` on desktop, `Firefox 144` shipped full `screen.orientation.lock()` on desktop & Android (fixing Android's `NS_ERROR_UNEXPECTED`), while **Safari / Safari iOS** still lack both `screen.orientation.lock()` and iPhone `Element.requestFullscreen()`.

---

**Navigation:** [← Ch. 28: Embedded WebViews, In-App Browsers & Hybrid Runtimes](../part_5_browser_quirks_and_trackpads/28_webview_hybrid_containers_and_inapp_browsers.md) | [Master Index](../README.md) | [Ch. 30: Frontend Frameworks, Gesture Animations & ML Recognition →](../part_6_toolkits_and_domains/30_web_frameworks_animations_and_ml_gestures.md)
