<!-- Part 5 · Browser Quirks & Trackpads | Chapter 16 | Internal Section Prefix: §5 -->
> **Part 5 · Browser Quirks & Trackpads · Chapter 16** *(Internal section prefix: `§5`)* · [Master Index](../README.md) · [Constants Matrix](../reference/master_constants_matrix.md) · [Workarounds Index](../reference/browser_quirks_and_workarounds.md) · [Testing Guide](../reference/testing_decision_guide.md)

# Section 5: Safari & WebKit Quirks, Bugs, Proprietary APIs & Historical Regressions (Touch Events & Pointer Events)

> **Scope**: Apple Safari and WebKit across **iOS, iPadOS, macOS, `WKWebView`, `SFSafariViewController`, and standalone Home-Screen PWAs (`display: standalone`)**, spanning **Safari 9.3 / iOS 9.3 through Safari 26.6 / iOS 26 and Safari 27.0–27.3 Beta** (with emphasis on iOS 13–26+).
> **Why WebKit affects *every* iOS browser**: Under Apple's App Store guidelines, third-party browsers on iOS/iPadOS (Chrome, Firefox, Edge, Brave, Opera, in-app webviews) embed WebKit (`WKWebView` / WebKit rendering engine), except under narrow regional entitlements (EU, Japan). Consequently, a WebKit touch or pointer bug effectively impacts almost all iOS traffic.
> **Last Verified**: `2026-12-06`
> **Verification Convention**: Every WebKit Bugzilla ID, Radar number, Safari release note, commit hash, and GitHub issue cited below is grounded in primary tool-verified sources. Secondhand bug IDs mentioned inside another primary source are explicitly marked `[cited in <source>]`. Claims where no public WebKit Bugzilla ID could be confirmed are explicitly labeled `[No verified public Bugzilla ID]`.

---

## Executive Quick-Reference: Compatibility & Regression Timeline

| Safari / iOS Version | Release Date | Key Touch / Pointer / Scrolling Milestone or Regression | Reference |
| :--- | :--- | :--- | :--- |
| **iOS 9.3** | Mar 2016 | Added `touch-action: auto \| manipulation` (fast-tap at any zoom scale); automatic fast-tap on `width=device-width` at scale 1. | [Bug 149854](https://bugs.webkit.org/show_bug.cgi?id=149854), [WebKit Blog #5610](https://webkit.org/blog/5610/more-responsive-tapping-on-ios/) |
| **iOS 10.0** | Sep 2016 | Safari ignores `user-scalable=no`, `minimum-scale`, `maximum-scale` in `<meta name="viewport">`. Added `Touch.radiusX/Y`. `WKWebView` respects `user-scalable=no` by default (`ignoresViewportScaleLimits = false`). | [WebKit Blog #7367](https://webkit.org/blog/7367/new-interaction-behaviors-in-ios-10/), [Apple Docs](https://developer.apple.com/documentation/webkit/wkwebviewconfiguration/ignoresviewportscalelimits) |
| **Safari 11.1 / iOS 11.3** | Mar 2018 | `touchstart` & `touchmove` listeners on `window`, `document`, `document.body` default to `passive: true`. Dynamic non-passive `touchmove` registration bug (patched May 2018). | [WebKit Blog #8216](https://webkit.org/blog/8216/new-webkit-features-in-safari-11-1/), [Bug 184250](https://bugs.webkit.org/show_bug.cgi?id=184250) |
| **Safari 13.0 / iOS 13.0** | Sep 2019 | Shipped **Pointer Events Level 2** + `touch-action: none \| pan-x \| pan-y \| pinch-zoom`; 1-finger accelerated scrolling on all overflow boxes; iPadOS sends macOS `Macintosh` UA by default + auto Fast Tap; broke Leaflet/Hammer.js feature detection. Bugs: `releasePointerCapture()` ignored for implicit capture; `buttons: 0` on touch `pointermove`; duplicate `pointerenter` (`touch` + `mouse`). | [Safari 13 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-13-release-notes), [Bug 133112](https://bugs.webkit.org/show_bug.cgi?id=133112), [Bug 199803](https://bugs.webkit.org/show_bug.cgi?id=199803), [Bug 202143](https://bugs.webkit.org/show_bug.cgi?id=202143), [Hammer #1237](https://github.com/hammerjs/hammer.js/issues/1237) |
| **iOS 13.2** | Oct 2019 | Fixed `releasePointerCapture()` for implicit touch capture (`r250182`) and `buttons: 0` on touch `pointermove`. | [Bug 199803](https://bugs.webkit.org/show_bug.cgi?id=199803) |
| **Safari 13.1 / iPadOS 13.4** | Mar 2020 | Hardware mouse & trackpad pointer support on iPadOS. | [WebKit Blog #10247](https://webkit.org/blog/10247/new-webkit-features-in-safari-13-1/) |
| **iOS 13.4.1** | Apr 2020 | Fast double-tap regression skipping `touchstart`/`touchmove` on rapid second touch. | [Bug 211521](https://bugs.webkit.org/show_bug.cgi?id=211521) |
| **Safari 15.0 / iOS 15.0** | Sep 2021 | macOS trackpad pinch now emits `wheel` with `ctrlKey: true` (in addition to `GestureEvent`). iOS 15 bottom tab bar + **magnifying glass loupe regression** on long-press despite `-webkit-user-select: none` (single long-press fixed iOS 15.2; double-tap-and-hold persisted). | [Bug 225788](https://bugs.webkit.org/show_bug.cgi?id=225788), [Bug 231161](https://bugs.webkit.org/show_bug.cgi?id=231161), [Leaflet #7678](https://github.com/Leaflet/Leaflet/issues/7678) |
| **Safari 15.4** | Mar 2022 | Added `svh` / `lvh` / `dvh` viewport units. `contenteditable` + `-webkit-user-select: none` freeze reported in Tiptap. | [Tiptap #2853](https://github.com/ueberdosis/tiptap/issues/2853) |
| **Safari 16.0 / iOS 16.0** | Sep 2022 | Added `overscroll-behavior` (but broken on non-scrollable elements & macOS history swipe). Fixed `touch-action: none` failing to prevent Safari UI toolbar collapse. | [Bug 176454](https://bugs.webkit.org/show_bug.cgi?id=176454), [Bug 243452](https://bugs.webkit.org/show_bug.cgi?id=243452), [Bug 233417](https://bugs.webkit.org/show_bug.cgi?id=233417) |
| **Safari 17.0 / iOS 17.0** | Sep 2023 | Added `MouseEvent.movementX` / `movementY` on iOS Safari (previously `undefined` on iOS 13–16). | [MDN movementX](https://developer.mozilla.org/en-US/docs/Web/API/MouseEvent/movementX) |
| **Safari 17.4** | Mar 2024 | Fixed invalid `wheel` and `gesturechange` coordinates inside `<iframe>`; fixed `svh === dvh` when tab bar hidden. | [Safari 17.4 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-17_4-release-notes) |
| **Safari 18.2** | Dec 2024 | **Major Pointer Events Level 3 release**: `getCoalescedEvents()`, `getPredictedEvents()`, `altitudeAngle`, `azimuthAngle`, `auxclick` as `PointerEvent`, `click`/`contextmenu`/`click()` upgraded to `PointerEvent`; fixed `touch-action` serialization order; fixed capture events (`isTrusted: true`, `composed: true`); fixed mouse-derived pointer event timestamps. | [Safari 18.2 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_2-release-notes), [WebKit Blog #16301](https://webkit.org/blog/16301/webkit-features-in-safari-18-2/) |
| **Safari 26.0 / iOS 26.0** | Sep 2025 | Apple aligned version numbering to year (`26`). Introduced floating translucent **Liquid Glass** tab/address bar (ignores `theme-color`, samples fixed/sticky edge layers even at `opacity: 0`). Fixed element ~10px jump on scroll reversal; frozen OS token in Safari UA. | [Bug 297779](https://bugs.webkit.org/show_bug.cgi?id=297779), [1ar.io Liquid Glass](https://1ar.io/updates/safari-26-liquid-glass-web/) |
| **Safari 26.2** | Dec 2025 | Added **fractional (sub-pixel) coordinates** to `PointerEvent` and `TouchEvent` (`MouseEvent` stays integer); added `scrollend` event; fixed first `pointerdown` lost after right-click `contextmenu`; fixed `-webkit-user-select: none` disabling find-in-page. | [Safari 26.2 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_2-release-notes), [Bug 133180](https://bugs.webkit.org/show_bug.cgi?id=133180) |
| **Safari 26.4** | Mar 2026 | Fixed pointer events failing to dispatch after a parent native view's custom `UIGestureRecognizer` blocked `touchesEnded:` or `touchesCancelled:`; mostly fixed `body { overflow: hidden }` scrolling with collapsed UI; added auxiliary mouse `button` values (`3`, `4`, …). | [WebKit Blog #17862](https://webkit.org/blog/17862/webkit-features-for-safari-26-4/), [Bug 240859](https://bugs.webkit.org/show_bug.cgi?id=240859) |
| **Safari 26.5** | 2026 | Fixed `pointerdown` `preventDefault()` not preventing page scroll when only passive touch event listeners are installed (`173988278`). | [Safari 26.5 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_5-release-notes) |
| **Safari 27.0** | Sep 2026 | Shipped CSS Scroll Anchoring (`overflow-anchor: auto \| none`), rebuilt CSS `zoom`, subpixel inline layout, `stretch` sizing keyword. | [WebKit Blog #18325](https://webkit.org/blog/18325/webkit-features-for-safari-27-0/) |
| **Safari 27.3 Beta** | Nov 2026 | Shipped **unprefixed `user-select`** (Interop 2026, first in STP 252 `319562@main`). Fixed VoiceOver activation click behavior (`detail: 0` / missing pointer events). | [Safari 27.3 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes), [STP 252 Notes](https://webkit.org/blog/18304/release-notes-for-safari-technology-preview-252/) |

---

## 5.1 `touch-action` Quirks & Partial Support in WebKit

### 5.1.1 Exact Safari Support Matrix

Per MDN ([CSS `touch-action`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action)) and CanIUse ([`css-touch-action`](https://caniuse.com/css-touch-action)), master tracking bug [Bug 133112](https://bugs.webkit.org/show_bug.cgi?id=133112):

| `touch-action` Value | Safari (macOS) | Safari on iOS / iPadOS | `WKWebView` (iOS) | Notes |
| :--- | :---: | :---: | :---: | :--- |
| `auto` | 13+ | 9.3+ | 9.3+ | Default; allows all browser panning, pinch-zoom, and double-tap zoom. |
| `manipulation` | 13+ | 9.3+ | 9.3+ | Implemented in [Bug 149854](https://bugs.webkit.org/show_bug.cgi?id=149854). Alias for `pan-x pan-y pinch-zoom` without double-tap zoom. Disables the 350ms delay even when user-zoomed. |
| `none` | 13+ | 13+ | 13+ | Disables browser pan, pinch-zoom, and double-tap zoom on touches starting on the element. Does **not** disable long-press selection/callout/loupe (§5.6). |
| `pan-x` | 13+ | 13+ | 13+ | Allows horizontal single-finger scroll only. |
| `pan-y` | 13+ | 13+ | 13+ | Allows vertical single-finger scroll only. |
| `pan-x pan-y` | 13+ | 13+ | 13+ | Allows panning on both axes while disallowing pinch-zoom and double-tap zoom. Serialization order fixed to `pan-x pan-y` in **Safari 18.2** ([release notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_2-release-notes)). |
| `pinch-zoom` | 13+ | 13+ | 13+ | Allows multi-finger pinch-zoom (can be combined with `pan-x` and/or `pan-y`). |
| `pan-left` | **No** | **No** | **No** | **Unsupported** through Safari 26/27 (and unsupported in Firefox; Chromium-only since Chrome 55 / Edge 79; formally moved to Pointer Events Level 4 WD [w3.org/TR/pointerevents](https://www.w3.org/TR/pointerevents/)). Invalid entire declaration if combined! |
| `pan-right` | **No** | **No** | **No** | **Unsupported** (same as `pan-left`). |
| `pan-up` | **No** | **No** | **No** | **Unsupported** (same as `pan-left`). |
| `pan-down` | **No** | **No** | **No** | **Unsupported** (same as `pan-left`). |

> **CSS Parsing Trap**: Because CSS discards the entire declaration when *any* token in a multi-value property is unrecognized, writing `touch-action: pan-right pinch-zoom;` causes Safari to **drop the whole rule** and fall back to `touch-action: auto` (or an earlier fallback declaration). Always declare a Safari-safe fallback first:
> ```css
> .carousel {
>   touch-action: pan-y; /* Safari & Firefox fallback */
>   touch-action: pan-down; /* Chromium progressive enhancement if intended */
> }
> ```

### 5.1.2 Pre-iOS 13 `manipulation` Non-Clickable Quirk

On iOS 9.3–12, WebKit skipped `touch-action: manipulation` on non-clickable elements (e.g., plain `<div>` or `<span>`) unless the element qualified as clickable (such as having an `onclick` handler or being an `<a>`/`<button>`), matching the click-delegation hit-test rules in §5.3.2.

### 5.1.3 `touch-action: none` vs Pinch-Zoom & Multi-Finger Adjacent Elements

- **Single element**: Starting in iOS 13 ([Bug 186970](https://bugs.webkit.org/show_bug.cgi?id=186970), `rdar://41397602`), `touch-action: none` blocks native per-element pinch-zoom even though Safari ignores `user-scalable=no` in `<meta name="viewport">`.
- **Two-finger pinch spanning adjacent elements**: Per the W3C Pointer Events model, when two fingers touch down on different elements, the browser evaluates the *effective* `touch-action` (intersection along the ancestor chain to the scroll/zoom container) for each contact. If finger 1 lands on a `touch-action: none` canvas/widget and finger 2 lands outside it (on a toolbar, padding gutter, or sibling with `touch-action: auto`), the second finger is unconstrained—in iOS Safari this can still trigger full-page pinch-zoom or two-finger pan `[No verified public Bugzilla ID]`. Full-bleed gesture surfaces should apply `touch-action: none` on the outer viewport wrapper (or intercept `gesturestart` via `preventDefault()` as a belt-and-suspenders guard, §5.2.1).
- **Dynamic Safari toolbar collapse bug (iOS 15)**: Prior to iOS 16, vertical dragging on an element with `touch-action: none` suppressed content scrolling **yet still collapsed/expanded MobileSafari's toolbar** ([Bug 233417](https://bugs.webkit.org/show_bug.cgi?id=233417), `rdar://85805111`, `rdar://86966949`, filed by Matt Perry). Fixed inside MobileSafari in **iOS 16.0 Beta 1**.

### 5.1.4 `touch-action` on `<iframe>`, `<svg>`, `<canvas>`, Shadow DOM, `overflow: hidden`, Inline & Flex Elements

- **`<iframe>` boundary ([Bug 200204](https://bugs.webkit.org/show_bug.cgi?id=200204), closed/fixed)**: Historically, content inside an `<iframe>` overrode `touch-action` set on ancestors outside the iframe; WebKit's fix handled missing UI-process event regions carefully (note: cross-origin iframes still establish independent scrolling/hit-test regions).
- **SVG child elements**: Setting `touch-action: none` *only* on an inner SVG shape (e.g., `<circle>` or `<path>`) behaves inconsistently on iOS touch—touches slightly outside or on fast drags fall through to the `<svg>` container and scroll the page. As documented by Red Blob Games ([*Implementing draggable objects*](https://www.redblobgames.com/making-of/draggable/)), apply `touch-action: none` to the enclosing `<svg>` element (or pair with non-passive `touchstart.preventDefault()` on the handle) `[No verified public Bugzilla ID for SVG event-region gaps]`.
- **`<canvas>`**: Because `<canvas>` is a replaced block/inline-block element, `touch-action: none` works reliably on the `<canvas>` itself (unlike SVG sub-shapes), though long-press text selection can still bleed onto adjacent DOM text (§5.6.4). Note also a community-reported Safari 17.4.1 quirk where canvas touch handlers stopped firing in certain fullscreen configurations ([Stack Overflow #78380740](https://stackoverflow.com/questions/78380740/ios-safari-touch-events-stop-firing-with-17-4-1)).
- **Non-replaced inline & table elements**: Per W3C Pointer Events spec and MDN, `touch-action` **does not apply** to non-replaced inline elements (`<span>`, `<a>` with default `display: inline`), table rows (`<tr>`), row groups (`<tbody>`), columns (`<col>`), or column groups (`<colgroup>`). Setting `touch-action: none` on an inline `<span>` drag handle silently does nothing unless you set `display: inline-block` or `display: block`.
- **Inside `overflow: scroll` / `overflow: hidden` / flex containers**: WebKit calculates touch-action event regions asynchronously for the UI process scrolling tree. Setting `touch-action` is **not CSS-inherited**, though the browser checks all ancestors from the hit-tested element up to the nearest scroll container supporting that manipulation; thus `touch-action: none` on a parent blocks panning on descendants unless a nested scrollable box intercepts the chain, whereas `overflow: hidden` on `<body>` has its own dedicated iOS bypass (§5.7.6). Setting `-webkit-overflow-scrolling: touch` on older iOS versions (negative bounce overscroll) could invalidate `touch-action: none` during rubber-banding ([community report](https://benfrain.com/preventing-body-scroll-for-modals-in-ios/)).
- **Shadow DOM**: Because WebKit walks the composed/flat ancestor tree for effective `touch-action`, rules on a shadow host constrain slotted/shadow children; no distinct open WebKit Bugzilla ID specific to Shadow DOM `touch-action` was confirmed in this pass `[No verified public Bugzilla ID]`.
- **Dynamic changes mid-gesture**: Per spec (and confirmed by WebKit engineer Antoine Quint in [`w3c/pointerevents#303`](https://github.com/w3c/pointerevents/issues/303)), mutating `element.style.touchAction` *after* `pointerdown`/`touchstart` has **no effect** on the in-flight gesture—the browser commits the effective `touch-action` at touch-down.

### 5.1.5 `touch-action: pan-x` / `pan-y` Axis-Locking & Diagonal Cancellation Quirks

In [`w3c/pointerevents#303`](https://github.com/w3c/pointerevents/issues/303) (filed by WebKit engineer Antoine Quint `@graouts`, Aug 2019), a critical interop split between Chromium and WebKit was documented:

1. **Diagonal drift cancels horizontal pan on `touch-action: pan-y`**: On a vertically scrollable page containing a horizontal-pan widget with `touch-action: pan-y`, dragging mostly horizontally still fires **`pointercancel`** in iOS Safari if the finger drifts enough diagonally into the vertical axis—because iOS did not lock out vertical scrolling once initial motion was predominantly horizontal (unlike Chrome, which latches horizontal intent and suppresses vertical scroll for the remainder of the stroke).
2. **Unscrollable root axis mismatch**: Conversely, when `touch-action: pan-y` was omitted (`auto`), Chrome latched the root scroller even on a non-horizontally-scrollable page and immediately fired `pointercancel` on horizontal drag, whereas iOS 13 did *not* cancel until vertical movement began.
3. **Hammer.js v2 impact**: When iOS 13 enabled Pointer Events by default, Hammer.js automatically switched from its `TouchInput` backend (which polyfilled `touch-action` via `touchmove.preventDefault()`) to `PointerEventInput`, causing widespread horizontal swipe vs vertical scroll conflicts ([`hammer.js#1237`](https://github.com/hammerjs/hammer.js/issues/1237); compare earlier pre-iOS-13 TouchEvent issues [`#1166`](https://github.com/hammerjs/hammer.js/issues/1166) and [`#1192`](https://github.com/hammerjs/hammer.js/issues/1192)).

---

## 5.2 Proprietary WebKit `GestureEvent`, `TouchEvent` Extensions & Viewport Zoom

### 5.2.1 `GestureEvent` (`gesturestart`, `gesturechange`, `gestureend`)

Safari/WebKit is the **only** browser engine that implements the non-standard [`GestureEvent`](https://developer.apple.com/documentation/webkitjs/gestureevent) interface (archived [Apple Safari Web Content Guide: *Handling Events*](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/HandlingEvents/HandlingEvents.html)):

- **Platform availability**:
  - **iOS / iPadOS Safari & `WKWebView`**: Since **iOS 2.0** (two or more touchscreen fingers).
  - **macOS Safari**: Since **Safari 9.1** (multi-touch trackpad pinch & two-finger rotate, per [danburzo.ro/dom-gestures](https://danburzo.ro/dom-gestures/)). *Feature-detection pitfall*: `'GestureEvent' in window` is `true` on **desktop macOS Safari** too! Always pair with `navigator.maxTouchPoints > 0` when distinguishing iOS/iPadOS touchscreens from macOS ([OpenReplay 2026 guide](https://blog.openreplay.com/ios-feature-detection/)).
- **Event types**:
  - `gesturestart`: Fired when two or more fingers touch the screen (or a trackpad pinch/rotate starts on macOS).
  - `gesturechange`: Fired continuously as fingers move/rotate/pinch.
  - `gestureend`: Fired when contact count drops to 1 or 0 (or trackpad pinch finishes).
- **Properties**:
  - `scale` (`number`): Floating-point multiplier relative to initial distance (`1.0` at `gesturestart`; `< 1.0` = pinch-in / zoom out; `> 1.0` = pinch-out / zoom in).
  - `rotation` (`number`): Cumulative rotation angle in **degrees** since `gesturestart` (positive = clockwise, negative = counter-clockwise; `0.0` at start).
  - Standard modifier keys (`altKey`, `ctrlKey`, `metaKey`, `shiftKey`), `clientX`/`clientY`, `screenX`/`screenY`, `target`.
- **Two-finger event ordering on iOS** (per Apple's Handling Events documentation):
  ```text
  touchstart (finger 1)
    → gesturestart
    → touchstart (finger 2)
    → gesturechange / touchmove (interleaved)
    → gestureend
    → touchend (finger 2)
    → touchend (finger 1)
  ```
- **`<iframe>` coordinates bug (fixed Safari 17.4)**: Safari 17.4 resolved a bug where `gesturechange` (and `wheel`) reported invalid coordinates inside an `<iframe>` ([Safari 17.4 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-17_4-release-notes)).
- **Interaction with Pointer / Touch Events**:
  - Calling `event.preventDefault()` on `gesturestart` (with `{ passive: false }`) suppresses Safari's native page pinch-zoom **without** preventing low-level `touchmove` or `pointermove` events from being delivered to the element.
  - Conversely, calling `preventDefault()` on `touchstart` blocks subsequent `gesture*` events on older iOS versions and prevents synthetic mouse events.

### 5.2.2 Proprietary `TouchEvent` Extensions in WebKit

In addition to `GestureEvent`, WebKit exposes non-standard properties and events directly on `TouchEvent` ([MDN `TouchEvent`](https://developer.mozilla.org/en-US/docs/Web/API/TouchEvent), [Apple Handling Events](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/HandlingEvents/HandlingEvents.html)):
- `TouchEvent.scale` (`number`, initial `1.0`): Distance multiplier between two digits since start.
- `TouchEvent.rotation` (`number`, initial `0.0`): Change in rotation in degrees since start (clockwise positive).
- `touchforcechange` event: Proprietary WebKit event fired when `Touch.force` changes (3D Touch / Apple Pencil) without necessarily moving coordinates. (Note: standard `TouchEvent` also notes `touchmove` can fire on force changes.)
- `Touch.touchType` (`"direct"` for finger vs `"stylus"` for Apple Pencil), `Touch.altitudeAngle`, `Touch.azimuthAngle` (historically WebKit-pioneered on `Touch` before being added to `PointerEvent` Level 3).

### 5.2.3 macOS Safari Trackpad Pinch: `wheel` (`ctrlKey: true`) vs `GestureEvent`

- **Safari 9.1–14**: macOS Safari **only** fired `gesturestart`/`gesturechange`/`gestureend` on trackpad pinch—it did **not** fire `wheel` events with `ctrlKey: true` (unlike Chrome and Firefox).
- **Safari 15+**: WebKit resolved [Bug 225788](https://bugs.webkit.org/show_bug.cgi?id=225788) (`rdar://76714308`, `r277772` / `237933@main`, May 2021; duplicates Bugs `145214` and `230545` `[cited in Bug 225788]`), synthesizing `wheel` events with `ctrlKey: true` from macOS trackpad magnification gestures.
- **Key differences to handle simultaneously**:
  - `GestureEvent` **still fires** alongside `wheel` (`ctrlKey: true`) in Safari 15–27. If your library listens to *both*, you will **double-zoom** unless you deduplicate (e.g., ignore `wheel` with `ctrlKey` while a `GestureEvent` session is active, or suppress `gesturestart` and consume only `wheel`).
  - `wheel` carries **no rotation data**—if you want two-finger trackpad rotation on macOS Safari, you *must* listen to `gesturechange` (`event.rotation`).
  - **Tab Overview trap**: On macOS Safari, pinching inward past 100% zoom opens Safari's Tab Overview unless `gesturestart`/`gesturechange` (and/or `wheel` with `ctrlKey: true`) is canceled with `preventDefault()`.

### 5.2.4 iOS 10 Ignoring `<meta name="viewport" content="user-scalable=no">`

- **Safari on iOS 10+**: Deliberately **ignores** `user-scalable=no`, `minimum-scale`, and `maximum-scale` in `<meta name="viewport">` to guarantee accessibility pinch-to-zoom ([WebKit Blog #7367: *New Interaction Behaviors in iOS 10*](https://webkit.org/blog/7367/new-interaction-behaviors-in-ios-10/)).
- **`WKWebView` exception**: Since iOS 10 Beta 6, `WKWebView` **respects** `user-scalable=no` by default because [`WKWebViewConfiguration.ignoresViewportScaleLimits`](https://developer.apple.com/documentation/webkit/wkwebviewconfiguration/ignoresviewportscalelimits) defaults to **`false`**. Host apps must explicitly set `configuration.ignoresViewportScaleLimits = true` to match Safari's accessibility zoom override.
- **How web apps block pinch-zoom on custom canvases/maps (iOS Safari)**:
  1. Set `touch-action: none` (or `pan-x pan-y` to allow scrolling without zooming) on the interactive region (iOS 13+, [Bug 186970](https://bugs.webkit.org/show_bug.cgi?id=186970)).
  2. Attach a non-passive `gesturestart` listener calling `e.preventDefault()` on the element (or `document` only for full-screen kiosk/whiteboard apps—avoid blocking zoom globally on reading pages for WCAG 1.4.4 compliance).

---

## 5.3 Double-Tap Delay, 350ms Click Delay, Click Delegation & Sticky `:hover`

### 5.3.1 Actual 350ms Double-Tap Threshold & Fast-Tap Rules

Colloquially called the "300ms click delay," WebKit's actual double-tap-to-zoom wait threshold on iOS is **350ms** ([WebKit Blog #5610](https://webkit.org/blog/5610/more-responsive-tapping-on-ios/), [Bug 122212](https://bugs.webkit.org/show_bug.cgi?id=122212)). WebKit enables **Fast-Tap** (eliminating the 350ms wait before synthesizing `click`) under three conditions:

1. **Responsive viewport at initial scale (`1.0`)**: `<meta name="viewport" content="width=device-width">` is set **AND** the page is currently at scale `1.0` (`Bug 150604`).
   - **Hidden trap**: If the user *pinch-zooms in*, or if any wide element overflows the layout viewport causing iOS Safari to shrink-to-fit (`scale < 1.0`), Fast-Tap turns **off** and the 350ms delay **returns**!
2. **Legacy unscalable viewport**: Historically enabled when `user-scalable=no` (`Bug 149968`); though iOS 10+ ignores `user-scalable=no` for pinch-zoom, double-tap zoom rules follow [WebKit Blog #7367](https://webkit.org/blog/7367/new-interaction-behaviors-in-ios-10/).
3. **`touch-action: manipulation` (or `none`)**: Enabled on the tapped element or any ancestor ([Bug 149854](https://bugs.webkit.org/show_bug.cgi?id=149854), iOS 9.3+). Unlike condition (1), **`touch-action: manipulation` keeps taps fast at *all* zoom scales**.
4. **iPadOS 13+ desktop mode**: Safari 13 automatically enabled Fast-Tap on desktop websites loaded on iPad ([Safari 13 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-13-release-notes)).

> **Fast-Tap vs Slow-Tap**: Even without Fast-Tap, WebKit distinguishes a fast double-tap from a slightly held single tap; conversely, calling `event.preventDefault()` on `touchend` cancels double-tap zoom and the synthetic mouse event burst.

### 5.3.2 The Infamous iOS Safari `click` Delegation Bug

- **Canonical Bug**: [Bug 151933](https://bugs.webkit.org/show_bug.cgi?id=151933) ("Tapping on `<body>` doesn't fire click events"); root-cause analysis in duplicate [Bug 171105](https://bugs.webkit.org/show_bug.cgi?id=171105) (`rdar://35097817`, `rdar://5844416`); classic documentation by PPK ([QuirksMode](https://www.quirksmode.org/blog/archives/2014/02/mouse_event_bub.html)).
- **Symptom**: Delegating `document.addEventListener('click', handler)` or `document.body.addEventListener('click', handler)` (e.g., to close a dropdown/popover on "click outside") **fails completely** on iOS Safari when the user taps a non-interactive element (`<div>`, `<span>`, `<p>`, `<body>`). No `click` (or `mousedown`/`mouseup`/`mousemove`) event is dispatched or bubbled at all.
- **Root Cause** (explained by Simon Fraser in [Bug 171105](https://bugs.webkit.org/show_bug.cgi?id=171105)): `Frame::qualifyingNodeAtViewportLocation()` walks up from the tapped node to decide if the target is "clickable," intentionally stopping **before `<body>`** (to prevent highlighting the entire page on tap) and checking CSS `cursor: pointer`.
- **Exact conditions under which iOS Safari dispatches synthetic mouse/`click` events**:
  1. Target is natively interactive (`<a>` with `href`, `<button>`, `<input>`, `<select>`, `<textarea>`, `<label>`). *(Note: Safari 18 added `cursor: pointer` to the UA stylesheet for SVG links too, [Safari 18 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-18-release-notes).)*
  2. Target or an ancestor **strictly inside `<body>`** (excluding `<body>`/`<html>`/`document`) has a directly attached `click`, `mousedown`, `mouseup`, or `mousemove` listener (even an empty `onclick=""` noop).
  3. Target or an ancestor (including `<body>`/`document`) has CSS **`cursor: pointer`**. *(Caveat: putting `cursor: pointer` on `<body>` shows the grey tap highlight across the entire viewport unless you also set `-webkit-tap-highlight-color: transparent`!)*
- **Unaffected APIs**: `TouchEvent` (`touchstart`/`touchend`) and `PointerEvent` (`pointerdown`/`pointerup`) **are NOT subject to this bug**—they always fire and bubble to `document` regardless of clickability.

### 5.3.3 Synthetic Compatibility Mouse Event Burst & `:active` Quirk

When tapping a qualifying clickable element on iOS Safari, compatibility mouse events are **NOT** fired live during contact; they fire in a **synchronous burst *after* `touchend`** (and after the 350ms delay unless Fast-Tap is active) ([Patrick H. Lauke, *Getting touchy*](https://patrickhlauke.github.io/getting-touchy-presentation/), [Apple Handling Events](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/HandlingEvents/HandlingEvents.html)):

```text
touchstart → (touchmove*) → touchend
  [... 0ms if Fast-Tap, or 350ms if double-tap zoom possible ...]
  First tap on element:       (mouseenter) → mouseover → mousemove → mousedown → (focus) → mouseup → click
  Subsequent taps same elem:  mousemove → mousedown → mouseup → click
  Tapping another clickable:  (mouseout) → (blur) [then new element's sequence]
```

- **`:active` pseudo-class trap**: Because emulated `mousedown`/`mouseup` fire instantaneously back-to-back after `touchend`, iOS Safari does **not** render `:active` button styles during touch unless a `touchstart` event listener exists on the element or `document.body` (e.g., `<body ontouchstart="">` or `document.addEventListener('touchstart', () => {}, { passive: true })`, per [web.dev](https://web.dev/articles/add-touch-to-your-site) & Apple Handling Events).
- **Ghost click suppression**: Calling `preventDefault()` on `touchstart` (or `touchend`) suppresses the synthetic mouse/`click` burst. Wait: with Pointer Events, calling `preventDefault()` on `pointerdown` does **not** suppress `click` per spec (it only suppresses compatibility mouse events `mousedown`/`mousemove`/`mouseup`). However, see §5.3.6 for a WebKit `pointerdown` nuance.

### 5.3.4 Sticky `:hover` & The Two-Tap DOM Mutation Bug

- **Canonical Bug**: [Bug 158517](https://bugs.webkit.org/show_bug.cgi?id=158517) (`rdar://88673998`, "`:hover` is sticky on iOS, even on touch-friendly webpages").
- **Sticky `:hover`**: After tapping an element on iOS Safari, `:hover` remains matched **indefinitely** until the user taps another clickable element elsewhere (`mouseout` does not fire on `touchend`). Guard hover styles with `@media (hover: hover) and (pointer: fine) { ... }`.
- **The Two-Tap Bug** (explicitly documented in [Apple Handling Events](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/HandlingEvents/HandlingEvents.html)):
  > *"Also, if the contents of the page changes on the `mousemove` event, no subsequent events in the sequence are sent. This behavior allows the user to tap in the new content."*
  - If applying `:hover` or handling the synthetic `mouseover`/`mousemove` event mutates visibility/display/layout (for example, changing a hidden child tooltip or dropdown from `display: none` or `visibility: hidden` to visible, or triggering content insertion), iOS Safari **aborts** `mousedown`, `mouseup`, and `click` on the first tap. The user is forced to **tap a second time** to actually follow the link or trigger `click`.

### 5.3.5 Input `< 16px` Auto-Zoom & Keyboard Scroll-Into-View

- **Auto-zoom on focus**: Tapping any `<input>`, `<textarea>`, or `<select>` whose computed `font-size` is `< 16px` causes iOS Safari to smoothly zoom the visual viewport in to enlarge the text—and it **does not zoom back out on blur** ([Safari Responsive Design Mode guide](https://www.mobileviewer.io/blog/safari-responsive-design-mode)). Fix: ensure `font-size >= 16px` on all form controls (even on small visual inputs, e.g., scale down with CSS `transform` if visually smaller).
- **Forced centering scroll on focus**: When tapping an input that is *already* visible in the viewport, iOS Safari often scrolls the page aggressively to center it when opening the soft keyboard ([community analysis](https://medium.com/@ivangrsk.it/taming-the-ios-keyboard-in-react-how-to-make-inputs-feel-native-2b8838e04da4)).

### 5.3.6 `pointerdown.preventDefault()` Interactions (2026 Findings)

- **Safari 26.5 scroll fix (`173988278`)**: Fixed an issue where calling `preventDefault()` on `pointerdown` events did not prevent page scrolling when only passive touch event listeners were installed ([Safari 26.5 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_5-release-notes)). *(Note: per W3C Pointer Events spec, authors should STILL use `touch-action`—never rely solely on `pointerdown.preventDefault()` to block scrolling across engines.)*
- **Focus not prevented on `[tabindex]` ([Bug 316402](https://bugs.webkit.org/show_bug.cgi?id=316402), **NEW**, iOS 26, June 2026)**: Calling `event.preventDefault()` inside `pointerdown` fails to prevent focus from moving to an element with `tabindex` on iOS 26.
- **Click suppression folding**: Playwright issue [`#43569`](https://github.com/microsoft/playwright/issues/43569) (Oct 2026) documents WebKit's `EventHandler::handleTouchEvent` folding `pointerdown` cancellation into the handled state during touch synthesis.

---

## 5.4 `pointercancel`, Stuck Pointers, Lost `pointerup` & Edge Dead Zones

### 5.4.1 `pointercancel` Coordinates (`clientX: 0, clientY: 0`)

- **Behavior & Verification Status**: In gesture library lore, Safari/WebKit (especially on scroll takeover or synthetic cancellations generated without a live `UITouch` location) has been reported to emit `pointercancel` with **zeroed coordinates** (`clientX: 0, clientY: 0, pageX: 0, pageY: 0`) `[No verified public Bugzilla ID — verify directly on target iOS hardware]`.
- **Mandatory Defensive Rule**: **Never** read `clientX`/`clientY`/`pageX`/`pageY` from a `pointercancel` (or `touchcancel`) event to compute final drop position, swipe delta, or release velocity—always reuse the last cached coordinates from `pointerdown` / `pointermove`. On `pointercancel`, abort or revert the gesture and remove `event.pointerId` from the active pointer map.

### 5.4.2 System Gestures That Drop `pointerup` AND `pointercancel` (Stuck Pointers)

On iOS and iPadOS, several OS-level and modal interruptions steal touches at the UIKit/SpringBoard layer and **may fail to deliver either `pointerup` or `pointercancel`** (leaving gesture libraries with "ghost" active pointers that falsely trigger 2-finger pinch on the next single-finger drag):

- **Left / right screen-edge back-forward swipe** (Safari history navigation).
- **Bottom Home indicator swipe** (app switcher / return to Home Screen) on Face ID devices.
- **Top edge pulls** (Notification Center / Control Center / Lock Screen).
- **iPadOS / iOS 13+ 3-finger text-editing gestures**: 3-finger tap invokes the floating Undo/Cut/Copy/Paste/Redo bar; 3-finger swipe left/right triggers Undo/Redo; 3-finger pinch/spread triggers Copy/Cut/Paste ([AppleInsider](https://appleinsider.com/articles/19/06/27/new-ipados-button-bar-offers-a-shortcut-for-three-finger-gestures)). These can abruptly cancel 3+ finger web gestures.
- **iPadOS 4–5 finger multitasking gestures**: App-switch swipe and pinch-to-Home.
- **System interruptions**: Screen lock / power button, hardware screenshot chord, incoming phone/FaceTime call, low-battery alert, Siri overlay.
- **Synchronous JS modal dialogs**: `window.alert()`, `confirm()`, `prompt()` invoked mid-gesture freeze the main thread run loop and swallow the release event.

> **Mitigation for stuck pointers**:
> 1. Clear all active pointers on `window` `blur`, `document` `visibilitychange` (`hidden`), `pagehide`, and `orientationchange`.
> 2. On `pointerdown` with `event.isPrimary === true` when `pointerType === 'touch'`, prune stale/orphaned active pointers (if the OS sends a new primary touch pointer, prior touch contacts from an interrupted session cannot still be primary). *(Guard carefully against legitimate multi-touch where the second finger has `isPrimary === false`!)*
> 3. For mouse pointers, if `pointermove` arrives with `event.buttons === 0` while your state machine believes a button is held, synthesize a cancel/end (Jake Archibald's workaround in [`w3c/pointerevents#407`](https://github.com/w3c/pointerevents/issues/407)).
> 4. In hybrid TouchEvent fallback code, reconcile active pointer IDs against `event.touches` on every `touchstart`/`touchmove`/`touchend`.

### 5.4.3 Right-Click `contextmenu` Stuck Pointer & Lost `pointerdown`

- Documented by Jake Archibald in [`w3c/pointerevents#407`](https://github.com/w3c/pointerevents/issues/407) and [`#408`](https://github.com/w3c/pointerevents/issues/408): On macOS Safari (tested Safari 14.1.2+), pressing left mouse button (`pointerdown`), clicking right mouse button while holding left (`contextmenu`), releasing left button (**no event**), and clicking outside to dismiss caused:
  - No `pointerup` or `pointercancel` for the left pointer.
  - Pointer capture retained until the next left click (unlike Chrome, which released on next `pointermove`).
  - On the next left click, Safari **swallowed `pointerdown`** and emitted only `pointerup` (as if correcting the stuck pointer).
- **Safari 26.2 Fix (`84787733`)**: *"Fixed first `pointerdown` event lost after triggering a context menu by right-clicking"* ([Safari 26.2 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_2-release-notes)).

### 5.4.4 Drag-Start Missing `pointercancel`, Scroll Takeover & Cross-Origin Iframes

- **HTML5 drag-start missing `pointercancel`**: Tracked in the [Adobe React Spectrum External Browser Bugs Wiki](https://github.com/adobe/react-spectrum/wiki/Tracker-for-External-Browser-Bugs,-Library-Bugs,-and-Features) (filed by Devon Govett, Mar 2021)—starting a native drag on Safari can fail to emit `pointercancel`. Set `draggable="false"` / `-webkit-user-drag: none` and `dragstart.preventDefault()` on custom pointer-draggable elements.
- **Scroll takeover cancellation**: When iOS Safari decides a touch belongs to native scrolling, Ionic documented scenarios where `pointercancel` fails to fire cleanly or fires late ([`ionic-framework#25544`](https://github.com/ionic-team/ionic-framework/issues/25544)); additionally, comparing `touchcancel` vs `pointercancel` timing during scroll takeover shows `pointercancel` tracks UIKit scroll recognition and `touch-action` latching ([`w3c/pointerevents#303`](https://github.com/w3c/pointerevents/issues/303)). Always listen for **both** `pointercancel` and `lostpointercapture` (and `scroll` on ancestor scrollers if tracking tap/press highlight states).
- **Site-isolated cross-origin `<iframe>` scroll cancellation**: In commit [`326692@main`](https://results.webkit.org/commit?repository_id=webkit&id=326692@main) (Nov 13, 2026), WebKit fixed `WebPageProxy::cancelPointer` to cancel active pointers when a touch gesture transitions into scrolling inside a site-isolated cross-origin iframe (`pointercancel-on-scroll-in-cross-origin-iframe.html`).
- **Parent native `UIGestureRecognizer` blocking `touchesEnded:`/`touchesCancelled:` (Safari 26.4 fix)**: In embedded `WKWebView` apps, if a parent native `UIView`'s custom gesture recognizer suppressed `touchesEnded:` or `touchesCancelled:`, WebKit could stop dispatching subsequent pointer events altogether. **Fixed in Safari 26.4** ([WebKit Blog #17862](https://webkit.org/blog/17862/webkit-features-for-safari-26-4/)).

### 5.4.5 Fast Double-Tap / Skipped `touchstart` Regressions

- **iOS 13.4.1 regression ([Bug 211521](https://bugs.webkit.org/show_bug.cgi?id=211521))**: Rapid second tap failed to fire `touchstart`/`touchmove` (impacting both Touch and Pointer streams; references Bugs `203786` and `211179` `[cited in Bug 211521]`).
- **iOS 16 standalone PWA regression**: Community report ([Reddit `r/webdev/comments/xyzma9`](https://www.reddit.com/r/webdev/comments/xyzma9/)) of `touchstart`/`touchend` being skipped on rapid `< 500ms` double-taps in Home-Screen standalone mode while `onclick` still fired.

### 5.4.6 Screen-Edge Dead Zone & Delayed `touchstart`

- Near the **very top, bottom, left, and right edges** of the iPhone/iPad display, iOS UIKit delays delivering `touchesBegan` (and therefore web `touchstart` / `pointerdown`) by **~200–350ms** (or swallows the gesture entirely if it moves inward) while disambiguating system gestures (back/forward navigation, Home indicator, Control Center, Notification Center, toolbar reveal) ([Kulman blog analysis](https://blog.kulman.sk/why-ios-gestures-lag-at-the-screen-edges/)).
- Native iOS apps can opt into deferring system edge gestures via `UIViewController.preferredScreenEdgesDeferringSystemGestures` (requiring a two-swipe confirmation), **which is NOT exposed to Safari web content or standalone PWAs**. Avoid placing latency-sensitive drag handles, game buttons, or edge-swipe triggers flush against the physical screen perimeter; respect `env(safe-area-inset-*)`.

---

## 5.5 Pointer IDs, Implicit Capture, `setPointerCapture` & Detached DOM Nodes

### 5.5.1 `pointerId` Values on iOS Safari

- **Mouse**: Typically assigned `pointerId = 1` (reserved constant in WebKit's `PointerEvent` pipeline).
- **Touch / Pen on iOS Safari**: Unlike Chromium's small sequential integers (`2, 3, 4, ...`), iOS Safari produces **large, arbitrary integer `pointerId` values** (often high monotonic or opaque 32-bit integers derived from UIKit touch identifiers, `[No verified public Bugzilla ID for exact WebKit iOS allocation formula]`). *(Note: WebKit's WPE port separately uses `touchMinimumPointerId`, commit [`303457@main`](https://results.webkit.org/commit?repository_id=webkit&id=303457@main).)*
- **Non-pointer `click` (Safari 18.2+)**: Per W3C Pointer Events Level 3 & [MDN `PointerEvent.pointerId`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/pointerId), when `click` is synthesized by keyboard activation (`Enter`/`Space`), `pointerId` is **`-1`** (`pointerType: ""`).
- **Golden Rule**: Treat `pointerId` as an **opaque integer key** inside a `Map<number, PointerState>`—**never** index into a dense JavaScript `Array` (`pointers[e.pointerId] = ...`, which creates giant sparse arrays on iOS!), never assume `pointerId > 0`, never assume `pointerId === 1` implies primary touch, and never assume two successive taps/strokes share the same `pointerId`.

### 5.5.2 Implicit Touch Capture & `releasePointerCapture()` Bugs

- **Implicit capture on touch**: For touch pointers (`direct manipulation`), browsers implicitly call capture on the `pointerdown` target so `pointermove`/`pointerup` continue firing on the original element even if the finger slides outside it—suppressing `pointerover`/`pointerenter`/`pointerout`/`pointerleave` until `releasePointerCapture(e.pointerId)` is called ([MDN `pointerdown`](https://developer.mozilla.org/en-US/docs/Web/API/Element/pointerdown_event)).
- **iOS 13.0–13.1 `releasePointerCapture()` bug ([Bug 199803](https://bugs.webkit.org/show_bug.cgi?id=199803), `rdar://53127223`, FIXED in `r250182` → iOS 13.2)**: Calling `el.releasePointerCapture(e.pointerId)` during `pointerdown` failed to re-enable boundary events (`pointerover`/`pointerout`/`pointerenter`/`pointerleave`) during touch drags (breaking virtual pianos/keyboards/slide-to-select grids).
- **iOS 13.0–13.1 `buttons: 0` on touch `pointermove`** (`Bug 201770` `[cited in Bug 199803 comment 8]`, [`pmndrs/react-use-gesture#103`](https://github.com/pmndrs/react-use-gesture/issues/103)): Active touch `pointermove` erroneously reported `e.buttons === 0` instead of `1`. Fixed in **iOS 13.2**.
- **Releasing implicit capture on child & re-capturing on ancestor ([`w3c/pointerevents#327`](https://github.com/w3c/pointerevents/issues/327))**: When a child calls `releasePointerCapture(id)` in `pointerdown` and an ancestor immediately calls `setPointerCapture(id)` as the event bubbles, `gotpointercapture` fires on the ancestor on iOS Safari, **yet `pointermove`/`pointerup` fail to stay captured to the ancestor once the finger exits its bounds**. Relatedly, capturing a child element when `pointerdown` fired on a parent has caused issues on iOS 14–15 ([Stack Overflow #64017560](https://stackoverflow.com/questions/64017560/detect-ios-pointer-capture-bug-for-polyfilling)).

### 5.5.3 `setPointerCapture` Quirks & `click` Target Retargeting

1. **Cross-engine `click` target & `lostpointercapture` order divergence ([`w3c/pointerevents#356`](https://github.com/w3c/pointerevents/issues/356))**:
   Patrick H. Lauke tested capturing pointer onto `blue` (sibling `green`, shared parent `grey`):

   | Action (capture set to `blue`) | WebKit (Safari 14.0.3) | Chromium (Chrome 89) | Gecko (Firefox 87) |
   | :--- | :--- | :--- | :--- |
   | Down on `blue` → Up on `blue` | `pointerup` → `lostpointercapture` → `click` on **`blue`** | `pointerup` → `click` on **`blue`** → `lostpointercapture` | `pointerup` → `lostpointercapture` → `click` on **`blue`** |
   | Down on `green` → Up on `green` | `pointerup` → `lostpointercapture` → `click` on **`green`** | `pointerup` → `click` on **`grey`** → `lostpointercapture` | `pointerup` → `lostpointercapture` → `click` on **`green`** |
   | Down on `blue` → Move to `green` → Up on `green` | `pointerup` → `lostpointercapture` → `click` on **`grey`** | `pointerup` → `click` on **`blue`** → `lostpointercapture` | `pointerup` → `lostpointercapture` → `click` on **`green`** |
   | Down on `green` → Move to `blue` → Up on `blue` | `pointerup` → `lostpointercapture` → `click` on **`grey`** | `pointerup` → `click` on **`grey`** → `lostpointercapture` | `pointerup` → `lostpointercapture` → `click` on **`blue`** |

   *Takeaway*: Historically, Chrome redirected `click` to the capturing parent (breaking child link clicks when a parent wrapper captured the pointer), while Safari delivered `click` to the child or common ancestor *after* `lostpointercapture`. Do **not** call `setPointerCapture` unconditionally on `pointerdown` for containers holding clickable links/buttons—wait until a drag slop threshold (e.g., 4–8px) is crossed!

2. **Capture events `isTrusted` & `composed` fix (Safari 18.2)**: Prior to Safari 18.2, `gotpointercapture` and `lostpointercapture` could fail `isTrusted: true` or `composed: true` checks (breaking Shadow DOM propagation). Fixed in **Safari 18.2** ([Safari 18.2 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_2-release-notes)).
3. **macOS Safari spurious `pointerleave`/`pointerenter` on capture release ([`bevyengine/bevy#12870`](https://github.com/bevyengine/bevy/issues/12870))**: On macOS Safari 17.4+ (still reproduced Sep 2025), releasing the mouse button while `setPointerCapture` is active emits a spurious `pointerleave` → `pointerenter` pair even though the cursor never left the element/window, causing game engines (`winit`/Bevy) to transiently clear cursor position to `None`.
4. **Text selection despite `setPointerCapture`**: Calling `setPointerCapture` does **not** suppress text selection or drag-and-drop in Safari—you must still apply `-webkit-user-select: none; user-select: none;` and `-webkit-user-drag: none` (§5.6).

### 5.5.4 Detached DOM Nodes During Active Gestures

- **`TouchEvent` bubbling cliff ([`atlassian/react-beautiful-dnd#2456`](https://github.com/atlassian/react-beautiful-dnd/issues/2456))**: Per the Touch Events spec (strictly enforced by WebKit), `touchmove`, `touchend`, and `touchcancel` **always dispatch to the exact DOM node that received `touchstart`**, even if a framework (React virtualized list, reorder animation, DOM teardown) removes that node from the document mid-gesture. Because a detached node has **no parent chain to `document` or `window`**, those events **stop bubbling to `document`/`window`**, silently killing delegated gesture listeners!
  - *Workaround*: When using Touch Events on nodes that may unmount mid-drag, attach temporary `touchmove`/`touchend`/`touchcancel` listeners directly to `event.target` (the originating node) during `touchstart`, and clean them up on `touchend`/`touchcancel`.
- **`PointerEvent` capture loss on DOM removal / reorder ([Chrome Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/drag-and-drop))**: Removing a capturing element (including reordering via `node.before()` or `append()`, as opposed to `moveBefore()`) **immediately releases active pointer capture** and triggers `lostpointercapture`. Attach `pointermove`/`pointerup`/`pointercancel` on `document`/`window` so the drag survives DOM moves, and re-call `setPointerCapture` if the handle is reinserted.

---

## 5.6 Long-Press Callout, Text Selection, Magnifying Glass, Live Text & `contextmenu`

### 5.6.1 Why `touch-action: none` Is NOT Enough

A very common mistake is assuming `touch-action: none` disables all native touch UX on iOS Safari. In reality, `touch-action` governs **only panning and zooming**. With `touch-action: none` alone, holding a finger down (~500ms) on iOS Safari will **still** trigger:
- Text selection & selection handles
- The iOS **magnifying glass loupe** (on iOS 15+) and haptic feedback thud (iOS 14+)
- The **callout / action sheet** (Copy, Look Up, Share, Open Link, Save Image)
- **Link Preview** (rich modal preview sheet on `<a>` long-press / force-touch)
- **Live Text** (OCR text selection inside `<img>` elements)
- **Visual Look Up / Subject Lift** ("Lift Subject from Background" on `<img>` in iOS 16+)
- Native HTML5 drag ghost on `<a>` and `<img>`

### 5.6.2 Required CSS Suppression Stack

```css
.gesture-surface {
  touch-action: none;                 /* disable pan & pinch-zoom (iOS 13+) */
  -webkit-user-select: none;          /* REQUIRED on ALL stable Safari <= 27.2! */
  user-select: none;                  /* Safari 27.3 Beta+ & all other browsers */
  -webkit-touch-callout: none;        /* suppress iOS action sheet & Link Preview (iOS 2.0+ only) */
  -webkit-tap-highlight-color: transparent; /* remove translucent grey tap flash */
  -webkit-user-drag: none;            /* suppress WebKit image/link drag ghost */
}
```
Also add HTML `draggable="false"` on draggable child `<img>` and `<a>` tags, plus `dragstart` → `e.preventDefault()`.

### 5.6.3 The `-webkit-user-select` Prefix Saga & 2026 Unprefixing

- **Tracking bug**: [Bug 208677](https://bugs.webkit.org/show_bug.cgi?id=208677) ("unprefix `-webkit-user-select`").
- **2022 reverted attempt**: WebKit briefly landed unprefixed `user-select` in April 2022, then reverted it because WebKit's selection semantics differed from the standard and broke a workaround on `outlook.com` (`Bug 242006` `[cited in jquery/jquery#5585]`).
- **2026 unprefixing (Interop 2026)**: Unprefixing `user-select` was adopted into [Interop 2026](https://webkit.org/blog/17818/announcing-interop-2026/). It landed in **Safari Technology Preview 252** (`319562@main`, `184964807`, Sep 11, 2026 — [STP 252 Notes](https://webkit.org/blog/18304/release-notes-for-safari-technology-preview-252/)) and **Safari 27.3 Beta** (Nov 16, 2026 — [Safari 27.3 Beta Notes](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes)).
  - **Bottom line**: **Every stable Safari release from Safari 13 through Safari 27.2 ignores unprefixed `user-select: none`!** Keep `-webkit-user-select: none` for years to come.
- **Find-in-page bug (fixed Safari 26.2)**: Prior to Safari 26.2, `-webkit-user-select: none` disabled **Find in Page** matching on that text. Fixed in **Safari 26.2** ([Safari 26.2 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_2-release-notes)).
- **Form input & `contenteditable` hazards**:
  - Historically, inheriting `-webkit-user-select: none` onto `<input>`/`<textarea>` rendered text fields **uneditable** ([Bug 82692](https://bugs.webkit.org/show_bug.cgi?id=82692)); always reset `input, textarea, [contenteditable] { -webkit-user-select: text; user-select: text; }`.
  - Safari 15.4 exhibited tab freezes combining `-webkit-user-select: none` with `contenteditable` ([`ueberdosis/tiptap#2853`](https://github.com/ueberdosis/tiptap/issues/2853)).
- **iOS 26 Beta WKWebView crash**: Developer reports noted a `CALayer position contains NaN` crash in `WKWebView` on iOS 26 Developer Beta 5–6 when combining `-webkit-user-select: none` and `-webkit-touch-callout: none` ([Apple Developer Forums](https://developer.apple.com/forums/tags/webkit?page=10&sortBy=newest)).

### 5.6.4 iOS 15+ Magnifying Glass Loupe Regression & Selection Bleed

- **Single long-press loupe regression ([Bug 231161](https://bugs.webkit.org/show_bug.cgi?id=231161), [`Leaflet/Leaflet#7678`](https://github.com/Leaflet/Leaflet/issues/7678))**:
  - iOS 15 reintroduced the circular/pill magnifying glass text-selection loupe on long-press **even on elements with `-webkit-user-select: none`** (accompanied by a haptic thud introduced in iOS 14).
  - Apple fixed single long-press inside `WebPageIOS.mm` in **iOS 15.2**.
- **Double-tap-and-hold loophole (iOS 15.2–18+)**:
  - Performing a **double-tap where the second tap is held** (a common zoom or fast-draw gesture!) **still invokes the magnifying glass loupe** despite `-webkit-user-select: none` ([`Leaflet#7678`](https://github.com/Leaflet/Leaflet/issues/7678), [Stack Overflow #923782](https://stackoverflow.com/questions/923782/), [Stack Overflow #75628788](https://stackoverflow.com/questions/75628788/)).
  - *Only reliable suppression*: Call `event.preventDefault()` on a **non-passive `touchstart` listener** (`{ passive: false }`)—either unconditionally on canvas/game surfaces, or specifically on the second rapid `touchstart` (< 500ms after the prior `touchend`) so normal single-tap `click` still works.
- **Long-press selection bleed onto adjacent/parent elements**:
  - When a child element (or `<canvas>`) has `-webkit-user-select: none` but nearby sibling/parent nodes remain selectable, long-pressing the child on iOS Safari can **fall through and highlight the nearest selectable text node elsewhere on the page** (including whitespace/line-breaks, parent headings, or hidden screen-reader labels—see [`excalidraw/excalidraw#3468`](https://github.com/excalidraw/excalidraw/issues/3468), [`ProseMirror/prosemirror#878`](https://github.com/ProseMirror/prosemirror/issues/878), [Stack Overflow #61089658](https://stackoverflow.com/questions/61089658/on-ios-how-to-avoid-selection-of-parent-nodes-text-on-long-press-on-a-child), [Reddit `r/webdev/comments/g1wvsb`](https://www.reddit.com/r/webdev/comments/g1wvsb/ios_safari_how_to_disable_longpress_text_selection/)).
  - Moreover, `selectstart` is unreliable / not fired as a cancelable guard for iOS long-press selection. Workaround: toggle `-webkit-user-select: none` on `document.documentElement` / `document.body` while a drag/press gesture is active, or call `touchstart.preventDefault()` on non-text gesture surfaces.

### 5.6.5 Link Preview, Save Image Sheet & Live Text

- **`-webkit-touch-callout: none`** ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/-webkit-touch-callout)): iOS/iPadOS WebKit-only (unsupported on macOS Safari, Chrome desktop/Android, Firefox desktop/Android). Suppresses the long-press action sheet ("Open", "Copy Link", "Save Image") **and** rich Link Preview / force-touch peek on `<a>` tags ([Stack Overflow #60900541](https://stackoverflow.com/questions/60900541/how-to-disable-ios-link-preview-with-javascript-css-or-html-attr)).
  - *Trade-off*: In Hammer.js, calling `preventDefault()` on touch events to polyfill `touch-action` also broke users' ability to long-press images to "Save Image" ([`hammer.js#963`](https://github.com/hammerjs/hammer.js/issues/963)).
- **Live Text OCR on `<img>` (iOS 15+ / macOS Monterey+)**: Safari overlays selectable OCR text on images (including navbar logos or game sprites rendered with `<img>`). Applying **`-webkit-user-select: none`** directly to the `<img>` (again, prefixed!) disables Live Text selection; wrapping with `cursor: pointer` on an interactive `<a>` also suppresses the Live Text indicator ([Stack Overflow #75653885](https://stackoverflow.com/questions/75653885/how-to-disable-safaris-live-text-in-my-website)). For total immunity on non-content imagery, set `pointer-events: none` on the `<img>` inside a touch-handling container.

### 5.6.6 `contextmenu` Event on iOS Long-Press (**Still Not Fired!**)

- **Canonical Bug**: [Bug 213953](https://bugs.webkit.org/show_bug.cgi?id=213953) (`rdar://65098890`, **STILL OPEN as of Nov 2026**).
- **Fact**: Unlike Android Chrome and Android Firefox (which fire `contextmenu` on touch long-press), **iOS/iPadOS Safari does NOT fire the `contextmenu` event on touch long-press** (nor via VoiceOver triple-tap / `VO+Shift+M`). It fires **only** when a hardware Bluetooth/USB mouse or trackpad triggers a right-click or `Ctrl+click` (confirmed in [`ionic-framework#25544`](https://github.com/ionic-team/ionic-framework/issues/25544)).
- **macOS / iPadOS mouse timing vs Windows ([`whatwg/html#10905`](https://github.com/whatwg/html/issues/10905))**: On macOS (and Linux), `contextmenu` fires on **`mousedown`/`pointerdown`** (between `pointerdown` and `pointerup`), whereas on Windows it fires *after* `pointerup`. Note also that calling `Ctrl+left-click` on macOS Safari fires `pointerdown` with `button === 0` AND `ctrlKey === true` followed by `contextmenu` ([Red Blob Games](https://www.redblobgames.com/making-of/draggable/)).
- **Implication for gesture libraries**: Never rely on `contextmenu` for cross-platform `press` / long-press recognition—always implement a timer-based recognizer (e.g., 500ms hold within movement slop) on `pointerdown` → `pointermove` → `pointerup`/`pointercancel`. *(Also be cautious of inaccurate third-party blog posts claiming `-webkit-touch-callout: none` leaves `contextmenu` firing on iOS touch—it does not!)*

---

## 5.7 Coordinates, Viewport, Scrolling, Momentum & Passive Listeners

### 5.7.1 Integer Rounding vs Fractional Coordinates (Fixed Safari 26.2!)

- **Canonical Bug**: [Bug 133180](https://bugs.webkit.org/show_bug.cgi?id=133180) (*"Pointer events should allow for device-pixel accuracy"*); see also [`jquery/PEP#380`](https://github.com/jquery/PEP/issues/380).
- **Safari 13 – Safari 26.1**: All `PointerEvent` and `TouchEvent` coordinates (`clientX/Y`, `pageX/Y`, `offsetX/Y`, `screenX/Y`) were **rounded to integer CSS pixels**—on 3× Retina iPhones (`devicePixelRatio === 3`), causing visible 3-physical-pixel stair-stepping on smooth drawing/dragging curves!
- **Safari 26.2 (Dec 2025, `9564176`)**: WebKit finally added **fractional floating-point coordinates** to `PointerEvent` and `TouchEvent` while keeping `MouseEvent` integer-rounded for legacy compat ([Safari 26.2 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_2-release-notes)).

### 5.7.2 Corrupted `touchmove` `clientX`/`clientY` After Window Scroll (**STILL OPEN!**)

- **Canonical Bug**: [Bug 181954](https://bugs.webkit.org/show_bug.cgi?id=181954) (`rdar://91075757`, Status **NEW**, reported Jan 2018 by Alex Reardon of `react-beautiful-dnd`, confirmed 2022–2023 by Jack Doyle & Cassie Evans of GSAP, last modified Nov 2024).
- **Symptom**: After a window/programmatic scroll (e.g., auto-scrolling while dragging near the viewport edge), one or more subsequent `touchmove` events deliver **stale/corrupted `clientX`/`clientY` values**—often off by **hundreds of pixels** (~10% frequency, worse during fast drags)—because the scroll offset isn't synchronized with the touch coordinate conversion. Reproduces regardless of capture vs bubble or passive vs non-passive listeners.

### 5.7.3 Dynamic Address Bar Collapse/Expand & Viewport Units

- **Mid-gesture coordinate shift**: On iOS Safari, vertical dragging collapses/expands the top/bottom browser chrome, dynamically altering `window.innerHeight`, `visualViewport.height`, and the effective `clientY` reference frame mid-gesture! Because `clientY` is relative to the **layout viewport**, fixed-height elements sized with `100vh` (which represents the **large** viewport height `lvh` behind the collapsed toolbar) overflow under the toolbar when expanded—unlike standalone PWAs where `100vh` matches the visible screen.
- **Viewport unit evolution**: `svh`, `lvh`, `dvh` shipped in **Safari 15.4**. **Safari 17.4** fixed a bug where `svh` and `dvh` were unexpectedly equal when the tab bar was hidden ([Safari 17.4 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-17_4-release-notes)).
- **iOS 26 fixed-element jump ([Bug 297779](https://bugs.webkit.org/show_bug.cgi?id=297779))**: On iOS 26, `position: fixed` elements jump by ~10px on scroll direction change as the address bar minimizes/expands.

### 5.7.4 Soft Keyboard & `visualViewport` Divergence

- Opening the iOS virtual keyboard does **NOT** shrink the layout viewport (`window.innerHeight` / `documentElement.clientHeight`). Instead, it shrinks **`window.visualViewport.height`** and shifts **`window.visualViewport.offsetTop`** as the user scrolls the zoomed/panned visual viewport.
- Real-world bugs:
  - Fixed modals, popovers, and drag targets drift away from the user's finger when the keyboard is open (e.g., [`adobe/react-spectrum#9858`](https://github.com/adobe/react-spectrum/issues/9858) on iOS 26; [Bug 254861](https://bugs.webkit.org/show_bug.cgi?id=254861) on iPadOS 16.3.1).
  - Dismissing the keyboard mid-press shifts layout vertically between `pointerdown` and `pointerup`/`click`, accidentally activating the **wrong element** ([`adobe/react-spectrum#6512`](https://github.com/adobe/react-spectrum/issues/6512)).

### 5.7.5 Pinch-Zoomed Page Coordinate Spaces

Per CSSOM View ([W3C CSSOM View](https://www.w3.org/TR/cssom-view-1/)) and WebKit's two-viewport model on iOS:
- `clientX` / `clientY`: Measured in **CSS pixels relative to the *layout* viewport** (matches `element.getBoundingClientRect()`). To map into the currently visible pinch-zoomed screen region, subtract `visualViewport.offsetLeft` / `visualViewport.offsetTop` and account for `visualViewport.scale`.
- `pageX` / `pageY`: Relative to the document origin (`clientX + scrollX`, `clientY + scrollY`).
- `screenX` / `screenY`: Relative to device screen origin; note cross-browser unit inconsistencies when zoomed (do not mix `screenX` deltas directly with CSS-pixel `clientX` without scaling by `visualViewport.scale` — see [MDN `movementX` warning](https://developer.mozilla.org/en-US/docs/Web/API/MouseEvent/movementX)).
- **Important**: Always compute canvas-local coordinates via `(e.clientX - rect.left) * (canvas.width / rect.width)` where `rect = canvas.getBoundingClientRect()` is refreshed per frame/gesture start (not cached across toolbar resize or zoom).

### 5.7.6 `body { overflow: hidden }` Bypass & Scroll Lock Failure

Exhaustively cataloged in WPT Interop proposal [`web-platform-tests/interop#84`](https://github.com/web-platform-tests/interop/issues/84):
- WebKit **intentionally** made `overflow: hidden` on `<body>` ineffective in iOS Safari whenever the browser toolbar UI was collapsed (*Simon Fraser*: *"This is by design; scrolling is necessary to reveal the browser UI"*), and whenever the visual viewport is smaller than the layout viewport (pinch-zoomed).
- Bug chain:
  - [Bug 153852](https://bugs.webkit.org/show_bug.cgi?id=153852) (FIXED): Original `overflow: hidden` scrollable on iOS (2016).
  - [Bug 240859](https://bugs.webkit.org/show_bug.cgi?id=240859) (`rdar://94133267`, Safari 15–26): `body { overflow: hidden }` still scrollable with collapsed Safari UI — **mostly fixed in Safari 26.4** (remaining race tracked in Bug `317941` `[cited in Bug 240859]`).
  - Related bugs `[cited in web-platform-tests/interop#84]`: `214781` (home screen `overflow: hidden`), `220908` (FIXED, standalone web app), `236561` (iOS 15.3.1 `documentElement`), `240860`.
  - [Bug 237961](https://bugs.webkit.org/show_bug.cgi?id=237961): Standalone PWA with `viewport-fit=cover` overscroll & `position: fixed` breakage.

### 5.7.7 Momentum Scrolling, First-Tap Swallowing, `scrollend` & `overflow-anchor`

- **1-finger accelerated scrolling (Safari 13+)**: Safari 13 enabled native 1-finger momentum scrolling on **all** `overflow: scroll`/`auto` elements and iframes by default ([Safari 13 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-13-release-notes)), making legacy `-webkit-overflow-scrolling: touch` obsolete (though older Hammer.js versions clashed with it — [`hammer.js#250`](https://github.com/hammerjs/hammer.js/issues/250)).
- **First-tap swallowing during momentum deceleration**: When a scroll container or page is decelerating from a momentum fling on iOS, touching the screen **stops the momentum scroll and swallows the tap** (no `click`, and `touchstart`/`touchmove` are suppressed/consumed until deceleration stops). The user must lift and tap a second time.
- **`scrollend` event**: Finally shipped in **Safari 26.2** (Dec 2025, `158435888`, [Safari 26.2 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_2-release-notes)). On Safari ≤ 26.1, debounced `scroll` timers are required.
- **Scroll anchoring (`overflow-anchor`)**: Shipped in **Safari 27.0** (Sep 2026, [WebKit Blog #18325](https://webkit.org/blog/18325/webkit-features-for-safari-27-0/)). Defaults to `auto`; set `overflow-anchor: none` on custom virtualized/gesture-driven scroll containers if automatic anchoring fights manual scroll adjustments.

### 5.7.8 `overscroll-behavior` (Safari 16+) — Two Major Still-Open Bugs!

Safari added CSS `overscroll-behavior` in **Safari 16.0** ([Bug 176454](https://bugs.webkit.org/show_bug.cgi?id=176454)), **but two severe bugs remain OPEN as of late 2026**:

1. **Broken on non-scrollable elements ([Bug 243452](https://bugs.webkit.org/show_bug.cgi?id=243452), `rdar://98381693`, STILL NEW as of 2026-11-24)**:
   - Setting `overscroll-behavior: contain` or `none` on an element whose content does **not** actually overflow (`scrollHeight <= clientHeight`) has **zero effect** in Safari! WebKit omits non-scrollable boxes from its compositor scrolling tree, so touch drags chain straight through to the underlying page (breaking modal overlays, drawers, and short sheets).
   - *Interop status*: Chrome 144 (Dec 2025) and Firefox 150 (May 2026) fixed this; **Safari remains unfixed**.
   - *Workaround*: Give the inner box a `1px` invisible vertical overflow spacer (`min-height: calc(100% + 1px)`) when you must prevent scroll chaining, or apply `touch-action: none` on non-scrollable modal backdrops.
2. **Does NOT disable macOS back/forward swipe or iOS pull-to-refresh ([Bug 240183](https://bugs.webkit.org/show_bug.cgi?id=240183), `rdar://93266376`, STILL NEW as of July 2026)**:
   - `overscroll-behavior-x: contain` / `none` fails to disable two-finger horizontal trackpad history swipe navigation on macOS Safari (and iOS edge swipe).
   - Comment 6 (Nov 2025) further reports `overscroll-behavior-y: contain` on `<html>` fails to block pull-to-refresh on iOS Safari.

### 5.7.9 Nested Scroll Lock / Latching Delay

- **Canonical Bug**: [Bug 169509](https://bugs.webkit.org/show_bug.cgi?id=169509) — When an inner `overflow: auto` container is scrolled to its top (`scrollTop === 0`) or bottom boundary and the user pulls further, iOS Safari **latches the scroll gesture to the outer document**. Trying to immediately scroll back inside the inner container during/right after the outer rubber-band bounce leaves the inner container unresponsive for ~1–2 seconds until bounce settles.
- **Standalone PWA latching**: [Bug 222654](https://bugs.webkit.org/show_bug.cgi?id=222654) (`rdar://75264303`, also tracked in [`interop#84`](https://github.com/web-platform-tests/interop/issues/84)) — scrolling in Home-Screen standalone apps incorrectly latched to the document (fixed ~2026).

### 5.7.10 Passive Event Listener Defaults & Dynamic Registration Bug

- **Root-level passive default (Safari 11.1 / iOS 11.3)**: WebKit defaulted `touchstart` and `touchmove` listeners without an explicit `passive` option to **`passive: true`** on root targets (`window`, `document`, `document.body`, and per the DOM spec + [MDN `addEventListener`](https://developer.mozilla.org/en-US/docs/Web/API/EventTarget/addEventListener), `document.documentElement`; see [WebKit Blog #8216](https://webkit.org/blog/8216/new-webkit-features-in-safari-11-1/) & [`WICG/interventions#18`](https://github.com/WICG/interventions/issues/18)). Calling `preventDefault()` inside a passive listener is silently ignored (with a Web Inspector warning).
  - *Note*: `WICG/interventions#18` highlights that in iOS 11.3 specifically, the original rollout named `window`, `document`, and `body` while `document.documentElement` was standardized alongside them in Chromium/DOM spec; **always** pass `{ passive: false }` explicitly on *any* of those four root nodes (`window`, `document`, `document.documentElement`, `document.body`) if you intend to call `preventDefault()`.
  - Also applies to `wheel` / `mousewheel` on root targets.
  - Note: Listeners on descendant elements (like `<div id="canvas">`) still default to `passive: false`, so pass `{ passive: true }` explicitly when you do *not* call `preventDefault()` to avoid blocking scroll.
- **Dynamic `touchmove` registration bug ([Bug 184250](https://bugs.webkit.org/show_bug.cgi?id=184250))**: In Safari 11.3, dynamically adding a `{ passive: false }` `touchmove` listener *inside* a `touchstart` callback failed to allow `preventDefault()` for that gesture (because the touch event region wasn't active prior to touch-down). Fixed in a May 2018 patch, though attaching upfront (or adding a no-op non-passive listener on mount) remains safest for legacy compat.

---

## 5.8 `PointerEvent` Properties, Level 3 Features, `WKWebView`/PWA & Safari 26/27

### 5.8.1 Safari Support Matrix for `PointerEvent` Level 1–4 & Key Properties

| Property / Method / Event | Safari (macOS) | Safari (iOS/iPadOS) | Quirks / Status |
| :--- | :---: | :---: | :--- |
| Core `PointerEvent` (`down/move/up/cancel/over/enter/out/leave`) | 13.0+ | 13.0+ | Shipped Sep 2019. |
| `pointerId` | 13.0+ | 13.0+ | Mouse = `1`; keyboard `click` = `-1` (18.2+); iOS touch = large opaque integer (§5.5.1). |
| `pointerType` | 13.0+ | 13.0+ | `"mouse"`, `"touch"`, `"pen"` (Apple Pencil), `""` (keyboard `click` in 18.2+). |
| `isPrimary` | 13.0+ | 13.0+ | Standard. |
| `buttons` | 13.0+ | 13.0+ | **Bug on iOS 13.0–13.1**: `0` on touch `pointermove` (fixed iOS 13.2, §5.5.2). |
| `button` (aux buttons `3`, `4`, …) | 26.4+ | 26.4+ | Standard `0/1/2` since 13.0; buttons `3, 4+` added in **Safari 26.4** ([WebKit Blog #17862](https://webkit.org/blog/17862/webkit-features-for-safari-26-4/)). |
| `clientX/Y`, `pageX/Y`, `offsetX/Y`, `screenX/Y` (fractional) | **26.2+** | **26.2+** | Integer-rounded in Safari 13–26.1! Sub-pixel double in **Safari 26.2+** ([Bug 133180](https://bugs.webkit.org/show_bug.cgi?id=133180)). |
| `width` / `height` | 13.0+ | 13.0+ | Defaults to `1` when hardware omits contact geometry (see §5.8.2). |
| `pressure` | 13.0+ | 13.0+ | Real force on Apple Pencil & legacy 3D Touch; reports `0` on mouse/some non-force hardware instead of spec `0.5` (§5.8.3). |
| `tangentialPressure` | 13.0+ (IDL) | 13.0+ (IDL) | Always `0` on Apple hardware ([`w3c/pointerevents#467`](https://github.com/w3c/pointerevents/issues/467)). |
| `tiltX` / `tiltY` | 13.0+ | 13.0+ | Supported for Apple Pencil (`0` for finger/mouse). |
| `altitudeAngle` / `azimuthAngle` | **18.2+** | **18.2+** | Added Safari 18.2 (`131974392`); previously only on `Touch` in iOS. |
| `twist` | 13.0+ (IDL) | 13.0+ (IDL) | Defaults to `0` (`0–359`); Apple Pencil Pro barrel roll unconfirmed in WebKit (§5.8.4). |
| `getCoalescedEvents()` | **18.2+** | **18.2+** | Added Safari **18.2** (`132210576`, *not* 18.4); secure contexts (`HTTPS`) ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/getCoalescedEvents), [CanIUse](https://caniuse.com/mdn-api_pointerevent_getcoalescedevents)). |
| `getPredictedEvents()` | **18.2+** | **18.2+** | Added Safari **18.2** (`117767174`, [CanIUse](https://caniuse.com/mdn-api_pointerevent_getpredictedevents)). |
| `click` / `contextmenu` / `click()` as `PointerEvent` | **18.2+** | **18.2+** | Added Safari **18.2** (`71202646`); previously `MouseEvent`. |
| `auxclick` as `PointerEvent` | **18.2+** | **18.2+** | Added Safari **18.2** (`25988904`). |
| `movementX` / `movementY` | 10.1+ | **17.0+** | Was `undefined` on iOS Safari 13–16 ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/MouseEvent/movementX)). |
| `pointerrawupdate` | **No** | **No** | **Unsupported** through Safari 27.3 TP ([CanIUse](https://caniuse.com/mdn-api_element_pointerrawupdate_event); Chrome 77+, Firefox 140/148+). |
| `persistentDeviceId` | **No** | **No** | **Unsupported** through Safari 27.3 TP ([CanIUse](https://caniuse.com/mdn-api_pointerevent_persistentdeviceid); Chrome/Edge 128+, Firefox 141+). |
| `navigator.maxTouchPoints` | 13.0+ (`0`) | 13.0+ (`5`) | Returns `0` on Mac, **`5`** on both iPhone AND iPad Pro (§5.8.5). |

### 5.8.2 Contact Geometry: `PointerEvent.width`/`height` vs `Touch.radiusX`/`radiusY`

- **`Touch.radiusX` / `Touch.radiusY`**: Supported on Safari on iOS **10+** and `WKWebView` **10+** (derived from `UITouch.majorRadius`, circular estimate so `radiusX === radiusY` and `rotationAngle` is typically `0`; unsupported on macOS Safari — [MDN `Touch.radiusX`](https://developer.mozilla.org/en-US/docs/Web/API/Touch/radiusX)).
- **`PointerEvent.width` / `PointerEvent.height`**: IDL supported since Safari 13 ([MDN `width`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/width), [`height`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/height)). Per spec, defaults to `1` CSS pixel when contact geometry is unavailable (e.g., mouse and pen tip, and commonly reported as `1` or mapped from `2 * majorRadius` depending on iOS version/input device — exact iOS `PointerEvent.width` vs `2 * Touch.radiusX` discrepancy on current iOS hardware `[No verified public Bugzilla ID]`).

### 5.8.3 `pressure`, `Touch.force` & Non-Pressure-Sensitive Devices

- Per the W3C Pointer Events spec ([MDN `PointerEvent.pressure`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/pressure)), hardware that does *not* support pressure sensing must report **`0.5`** while in active-buttons state (finger down / mouse button down) and `0` otherwise.
- **Safari `pressure === 0` quirk**: Both developer reports ([Stack Overflow #76644456](https://stackoverflow.com/questions/76644456/pointer-pressure-is-0-in-safari-in-pointer-events-despite-button-being-pressed)) and the [React Spectrum browser bug tracker](https://github.com/adobe/react-spectrum/wiki/Tracker-for-External-Browser-Bugs,-Library-Bugs,-and-Features) document Safari reporting **`pressure: 0`** (instead of `0.5`) during active button presses / non-pressure-sensitive input!
  - **Never** check `event.pressure > 0` to test whether a pointer is currently pressed down—always check `event.buttons > 0` (or track active `pointerdown` → `pointerup`/`pointercancel` state in your own `Map`).
- **Apple Pencil**: Reports live normalized `pressure` (`0..1`) on Apple Pencil 1st gen, 2nd gen, and Apple Pencil Pro (note: **Apple Pencil (USB-C)** lacks hardware pressure sensitivity!).
- **Legacy Force Touch / 3D Touch**:
  - iOS Touch Events expose `Touch.force` (`0..1`) + `touchforcechange` event (hardware 3D Touch was present on iPhone 6s through iPhone XS, removed starting iPhone XR / 11).
  - macOS Safari Force Touch trackpads expose proprietary `MouseEvent.webkitForce` alongside static constants `WEBKIT_FORCE_AT_MOUSE_DOWN` and `WEBKIT_FORCE_AT_FORCE_MOUSE_DOWN`.

### 5.8.4 Stylus Orientation & Apple Pencil Pro Barrel Roll (`twist`)

- **`tiltX` / `tiltY`** (`-90..90°`): Supported since Safari 13 for Apple Pencil.
- **`altitudeAngle` / `azimuthAngle`** (radians): Native UIKit representation (`UITouch.altitudeAngle`, `azimuthAngle(in:)`). Added to `PointerEvent` in **Safari 18.2** (`131974392`, [Safari 18.2 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_2-release-notes)).
- **`twist` & Apple Pencil Pro (`rollAngle`)**: Apple Pencil Pro (shipped May 2024 with iPadOS 17.5) introduced gyroscope-based **barrel roll** (`UITouch.rollAngle` in UIKit) and **squeeze** (`UIPencilInteraction`). While `PointerEvent.twist` exists in WebKit's IDL since Safari 13 (returning `0`), **no Safari release note or WebKit Bugzilla commit wiring `UITouch.rollAngle` to `PointerEvent.twist` was found through Safari 27.3 Beta** `[No verified public Bugzilla ID — verify on M4 iPad Pro + Apple Pencil Pro]`. Similarly, Pencil Pro Squeeze and 2nd-gen Double-Tap are native `UIPencilInteraction` gestures not exposed to standard web `PointerEvent`s.

### 5.8.5 `navigator.maxTouchPoints` & iPadOS / iOS 26 Detection Traps

- **`maxTouchPoints === 5` cap**: Even though iPad Pro digitizers physically track 10+ simultaneous fingers, Safari reports **`navigator.maxTouchPoints === 5`** on both iPhone and iPad Pro ([Stack Overflow #61426591](https://stackoverflow.com/questions/61426591/why-does-safari-ios-think-that-ipad-pro-handles-up-to-5-touches), [Stack Overflow #56578799](https://stackoverflow.com/questions/56578799/tell-ipados-from-macos-on-the-web)). Macs without touchscreens report `0`.
- **iPadOS 13+ desktop UA spoofing**: Since iPadOS 13, Safari on iPad requests desktop sites by default and sends an identical `Macintosh` User-Agent string to macOS Safari ([Flyn 2026 guide](https://www.flyn.to/blog/ipad-safari-mac-user-agent)). Detect iPadOS client-side only when needed via `/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1`. (Safari does **not** implement `navigator.userAgentData` Client Hints.)
- **iOS 26 frozen OS version token**: In Safari on iOS/iPadOS 26, Apple froze the OS token inside Safari's UA string (read `Version/(\d+)` rather than `OS X_Y`), whereas Chrome and Firefox on iOS still report the true OS version ([OpenReplay 2026 guide](https://blog.openreplay.com/ios-feature-detection/)). Always prefer feature detection (`'PointerEvent' in window`, `CSS.supports(...)`).

### 5.8.6 Apple Pencil Scribble Interference

- On iPadOS 14+, **Scribble** (`UIIndirectScribbleInteraction` — refactored in WebKit into `WKScribbleController` in [Bug 333440](https://bugs.webkit.org/show_bug.cgi?id=333440), Nov 2026) intercepts Apple Pencil strokes initiated inside **or near** text `<input>`/`<textarea>`/`[contenteditable]` fields—and even rapid strokes on drawing canvases adjacent to/containing editable controls—resulting in swallowed strokes or unexpected `pointercancel` / `touchcancel` events ([`H-M-H/Weylus#44`](https://github.com/H-M-H/Weylus/issues/44), [`fabricjs/fabric.js#8465`](https://github.com/fabricjs/fabric.js/issues/8465)).
- *Mitigations*: On web drawing canvases, apply `touch-action: none` + `-webkit-user-select: none` + non-passive `touchstart`/`touchmove` `preventDefault()` when `touchType === 'stylus'`, keep text inputs unmounted or far from the active stroke area until editing begins, and note users can disable Scribble system-wide in *Settings → Apple Pencil → Scribble*.

### 5.8.7 `getCoalescedEvents()`, `getPredictedEvents()` & `pointerrawupdate`

- **Exact release version**: Both **`PointerEvent.prototype.getCoalescedEvents()`** (`132210576`) and **`PointerEvent.prototype.getPredictedEvents()`** (`117767174`) shipped in **Safari 18.2** (Dec 11, 2024 — iOS 18.2, iPadOS 18.2, visionOS 2.2, macOS, and `WKWebView`), *not* Safari 18.4 ([Safari 18.2 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_2-release-notes), [CanIUse coalesced](https://caniuse.com/mdn-api_pointerevent_getcoalescedevents), [CanIUse predicted](https://caniuse.com/mdn-api_pointerevent_getpredictedevents)). Safari 18.4 (Mar 31, 2025) contained no major Pointer Events additions ([Safari 18.4 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes)).
- **Secure Context requirement**: Per W3C Pointer Events Level 3 and [MDN](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/getCoalescedEvents), `getCoalescedEvents()` is restricted to **secure contexts (`HTTPS` / `localhost`)** (`[SecureContext]`). Always feature-detect `typeof event.getCoalescedEvents === 'function'` **and** fall back to `[event]` if the returned array is empty (`const samples = event.getCoalescedEvents?.(); const list = samples?.length ? samples : [event];`). *(Remember: `getCoalescedEvents()` only returns samples on `pointermove` / `pointerrawupdate`, and returns `[]` on `pointerdown`/`pointerup`.)*
- **Note on macOS `WKWebView` 60fps cap**: Developers report `WKWebView` apps (e.g., Tauri) on macOS ProMotion displays can be capped at 60fps rather than 120fps unless configured/updated in WebKit ([Apple Developer Forums](https://developer.apple.com/forums/tags/webkit?page=10&sortBy=newest)), affecting `pointermove` frame-aligned delivery rate and making `getCoalescedEvents()` valuable for ink fidelity.
- **`pointerrawupdate`**: **Unsupported** in Safari desktop and iOS through Safari 27.3 TP ([CanIUse](https://caniuse.com/mdn-api_element_pointerrawupdate_event)).

### 5.8.8 `event.timeStamp` Quirks

- **Reduced precision (Spectre mitigation)**: Like other browsers, WebKit clamps `DOMHighResTimeStamp` (`performance.now()` and `event.timeStamp`) resolution (historically down to **1ms** in non-isolated contexts, with jitter) to mitigate timing side-channels ([MDN `performance.now()`](https://developer.mozilla.org/en-US/docs/Web/API/Performance/now)). Consecutive coalesced or rapid events can therefore yield **`dt === 0`**—velocity trackers **must guard against division by zero** (`if (dt <= 0) ...`) and use a sliding time window (e.g., 50–100ms).
- **Platform mouse timestamp fix (Safari 18.2)**: Prior to Safari 18.2, pointer events synthesized from platform mouse events could use dispatch time rather than the platform hardware event timestamp; fixed in **Safari 18.2** ([Safari 18.2 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_2-release-notes)).
- **Monotonic clock vs `Date.now()` & sleep**: `event.timeStamp` uses the monotonic `performance.now()` epoch (relative to `performance.timeOrigin`), **not** Unix epoch `Date.now()`—never subtract `Date.now() - event.timeStamp`! Additionally, on macOS/iOS the underlying monotonic clock (`mach_absolute_time`) **pauses during OS sleep**, diverging from wall-clock time ([MDN `performance.now()`](https://developer.mozilla.org/en-US/docs/Web/API/Performance/now), [Chromium #41450546](https://issues.chromium.org/41450546)).

### 5.8.9 `movementX` / `movementY` on `pointermove`

- **iOS 13 – iOS 16**: `event.movementX` and `event.movementY` were **`undefined`** on iOS/iPadOS Safari ([Stack Overflow #72839703](https://stackoverflow.com/questions/72839703/why-do-i-get-pointermove-events-with-undefined-movementx-y-on-ios)).
- **iOS 17+**: Added support on Safari on iOS 17 ([MDN `movementX`](https://developer.mozilla.org/en-US/docs/Web/API/MouseEvent/movementX) — reached Baseline across all engines in Jan 2026).
- **Still avoid for gesture libraries**: Per MDN's explicit warning (`w3c/pointerlock#42`), browsers disagree on whether `movementX`/`movementY` are reported in physical, logical, or CSS pixels, and on multi-touch streams per-pointer deltas are far safer to compute manually from `current.clientX - previous.clientX` keyed by `pointerId`!

### 5.8.10 Boundary Event Ordering & Bogus `pointerType: "mouse"`

- **Expected touch tap sequence (non-hover device)**:
  ```text
  pointerover → pointerenter → pointerdown → (gotpointercapture)
    → (pointermove*)
    → pointerup → (lostpointercapture) → pointerout → pointerleave
  ```
- **Touch cancel sequence**:
  ```text
  pointercancel → (lostpointercapture) → pointerout → pointerleave
  ```
- **Bogus `pointerType: "mouse"` on `pointerenter`/`pointerleave` ([Bug 214609](https://bugs.webkit.org/show_bug.cgi?id=214609), `rdar://65899993`)**:
  - In iOS 13, tapping an element with `[tabindex]` fired `pointerenter` **twice**: first with `pointerType: "touch"`, then spuriously with `pointerType: "mouse"`. Fixed in iOS 14/15.
  - **iOS 26 regression (reported Jan 2026 in Bug 214609)**: Removing a tapped element during an `onChange` handler fires `pointerleave` with **`pointerType: "mouse"`** instead of `"touch"`.
- **VoiceOver activation fix (Safari 27.3 Beta)**: Fixed VoiceOver activation dispatching `click` with `detail: 0` and no pointer events so it mimics a proper mouse click ([Safari 27.3 Notes](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes)).

### 5.8.11 Host Environment Differences: Safari vs `WKWebView` vs `SFSafariViewController` vs Standalone PWA

| Capability / Behavior | Safari (iOS / iPadOS) | `WKWebView` (in-app / Cordova / Capacitor) | `SFSafariViewController` | Standalone PWA (`display: standalone`) |
| :--- | :--- | :--- | :--- | :--- |
| `<meta viewport user-scalable=no>` | **Ignored** (iOS 10+) | **Respected** by default (`ignoresViewportScaleLimits = false`) | Ignored (matches Safari UI) | Ignored in modern iOS |
| Left/right edge back-forward swipe | Always enabled | **Disabled** by default (`allowsBackForwardNavigationGestures = false`) | Enabled | Disabled unless navigation history exists |
| Dynamic address / tab bar | Collapses/expands; shifts `dvh`/`clientY` | None (host app controls chrome) | Collapses/expands | **None**; `100vh` equals visible viewport height |
| `GestureEvent` (`gesturestart/change/end`) | Supported | Supported | Supported | Supported |
| Custom parent `UIGestureRecognizer` interference | N/A | Can block `touchesEnded:`/`touchesCancelled:` (pointer dispatch fix in **Safari 26.4**) | Host swipe-to-dismiss sheet on iOS | N/A |
| `viewport-fit=cover` + safe area | Extends behind Liquid Glass bar (iOS 26+) | Controlled by host constraints | Managed by Safari VC | Historical overscroll/`fixed` bug ([Bug 237961](https://bugs.webkit.org/show_bug.cgi?id=237961)) |
| Document scroll latching | Normal | Normal | Normal | Historical document latching bug ([Bug 222654](https://bugs.webkit.org/show_bug.cgi?id=222654), fixed ~2026) |
| Fullscreen API (`requestFullscreen`) | iPad only (**not iPhone**) | Host-dependent | Restricted | Not needed / limited on iPhone |
| `ScreenOrientation.lock()` / `navigator.vibrate()` | **Unsupported** | **Unsupported** | **Unsupported** | **Unsupported** |

### 5.8.12 Safari 26 / iOS 26 **Liquid Glass** & Safari 26.x–27.x Rollup

Apple aligned Safari numbering with the year starting at **Safari 26.0** (Sep 2025), introducing the **Liquid Glass** floating translucent tab/address bar design on iOS 26 / iPadOS 26 ([1ar.io Safari 26 Liquid Glass Web guide](https://1ar.io/updates/safari-26-liquid-glass-web/)):

- **Floating translucent toolbar sampling**:
  - Safari 26 **ignores `<meta name="theme-color">`** for tinting the floating Liquid Glass bar.
  - Instead, it dynamically samples `background-color` and `backdrop-filter` from `position: fixed` or `position: sticky` elements near the top/bottom viewport edges — **even when those elements have `opacity: 0` or `pointer-events: none`!** Hidden drawers/overlays/touch shields parked at the viewport edge must use **`display: none`** (or `visibility: hidden` / unmount) when inactive so they don't tint or glitch the toolbar.
- **`viewport-fit=cover` & bottom hit area**: Page content extends underneath the floating Liquid Glass pill bar. Interactive drag handles, bottom sheets, and tab controls positioned near the bottom **must** add `padding-bottom: env(safe-area-inset-bottom)` or touches near the pill will be intercepted by Safari chrome.
- **Fixed-element scroll jump**: ~10px vertical jump when reversing scroll direction as the bar minimizes ([Bug 297779](https://bugs.webkit.org/show_bug.cgi?id=297779)).
- **Keyboard accessory bar compositing**: The native iOS 26 keyboard accessory bar composites raw unblurred page content directly behind full-screen overlays.
- **Key Safari 26.x–27.x input & scrolling improvements**:
  - **26.2 (Dec 2025)**: Fractional `PointerEvent`/`TouchEvent` coordinates; `scrollend` event; lost `pointerdown` after `contextmenu` fixed (`84787733`); `-webkit-user-select: none` find-in-page fixed.
  - **26.4 (Mar 2026)**: Fixed stuck pointer dispatch after parent view `UIGestureRecognizer` blocked `touchesEnded:`/`touchesCancelled:`; mostly fixed `body { overflow: hidden }` scroll with collapsed UI ([Bug 240859](https://bugs.webkit.org/show_bug.cgi?id=240859)); auxiliary mouse `button` values `3, 4+`.
  - **26.5 (2026)**: Fixed `pointerdown.preventDefault()` failing to prevent page scroll when only passive touch listeners are installed (`173988278`).
  - **27.0 (Sep 2026)**: CSS Scroll Anchoring (`overflow-anchor`), rebuilt CSS `zoom`, `stretch` keyword.
  - **27.3 Beta (Nov 2026)**: Unprefixed `user-select` (Interop 2026); VoiceOver click/pointer alignment.

---

## 5.9 Defensive Engineering Checklist for Gesture Libraries (e.g., Hammer.js)

### CSS Baseline for Interactive Gesture Elements

```css
.gesture-target {
  /* 1. Never emit pan-left/right/up/down without a Safari fallback first */
  touch-action: none; /* or pan-y / pan-x / manipulation */

  /* 2. Required on non-replaced inline elements (e.g., <span>, <a>) */
  display: block; /* or inline-block */

  /* 3. Suppress selection, Live Text, callout, Link Preview, tap flash, drag ghost */
  -webkit-user-select: none; /* REQUIRED for all stable Safari <= 27.2 */
  user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
  -webkit-user-drag: none;
}

/* Re-enable selection inside editable descendants (Bug 82692) */
.gesture-target :is(input, textarea, [contenteditable]) {
  -webkit-user-select: text;
  user-select: text;
  font-size: max(16px, 1em); /* prevent iOS < 16px focus auto-zoom */
}

/* Avoid sticky :hover & two-tap DOM mutation bugs (Bug 158517) */
@media (hover: hover) and (pointer: fine) {
  .gesture-target:hover {
    /* desktop hover-only styles */
  }
}

/* Safe-area padding for Liquid Glass / Home indicator / edge dead zone */
.bottom-handle {
  padding-bottom: env(safe-area-inset-bottom);
}
```

### JavaScript / TypeScript Resilience Checklist

1. **Opaque `pointerId` storage**: Always use `Map<number, ActivePointer>`, never `pointers[e.pointerId]` array indexing. Ignore `pointerId === -1` (keyboard clicks on Safari 18.2+).
2. **Never trust `event.pressure > 0` for active contact**: Safari can report `pressure === 0` on active mouse/non-force presses. Track state via `pointerdown` / `pointerup` / `pointercancel` (and guard `e.buttons === 0` on mouse `pointermove`).
3. **Never trust `pointercancel` coordinates**: Reuse cached coordinates from the last `pointerdown`/`pointermove` when aborting.
4. **Never rely on `movementX`/`movementY`**: Compute per-pointer deltas from `e.clientX - prev.clientX`.
5. **Reconcile stuck pointers**: Reset active sessions on `window.blur`, `document.visibilitychange` (`hidden`), `pagehide`, and `orientationchange`; reconcile orphaned mouse pointers when `pointermove` has `buttons === 0`; listen to **both** `pointercancel` and `lostpointercapture`.
6. **Defer `setPointerCapture()` until drag slop is passed**: Prevents cross-engine `click` target retargeting bugs (`w3c/pointerevents#356`) when a container wraps clickable links/buttons. Bind `pointermove`/`pointerup`/`pointercancel` on `document` if the handle can be detached/reordered mid-drag.
7. **Always declare `passive` explicitly**: Pass `{ passive: false }` when calling `preventDefault()` on `touchstart`/`touchmove`/`wheel`/`gesturestart` (especially on `window`, `document`, `document.documentElement`, `document.body`). Pass `{ passive: true }` on observational listeners.
8. **Suppress iOS 15.2+ double-tap-and-hold loupe**: On dedicated canvas/map targets, attach a non-passive `touchstart` calling `e.preventDefault()` (or only on the second rapid tap within ~500ms if preserving `click`).
9. **Deduplicate macOS Safari trackpad pinch**: Do not double-apply zoom when listening to both `GestureEvent` (`gesturechange`) and `wheel` (`ctrlKey: true`) on Safari 15+.
10. **Implement timer-based long-press**: Never assume `contextmenu` fires on iOS touch ([Bug 213953](https://bugs.webkit.org/show_bug.cgi?id=213953)).
11. **Guard `getCoalescedEvents()` & `dt === 0`**: Feature-detect (`e.getCoalescedEvents?.()`), check non-empty array length, and guard velocity calculators against `dt <= 0` caused by 1ms timestamp clamping. Never mix `event.timeStamp` with `Date.now()`.
12. **Click delegation outside `<body>`**: For "click outside" on iOS Safari, listen to `pointerdown` / `pointerup` rather than `click`—or add `cursor: pointer` + `-webkit-tap-highlight-color: transparent` where `click` delegation is unavoidable ([Bug 151933](https://bugs.webkit.org/show_bug.cgi?id=151933)).
13. **Detach hidden fixed overlays on iOS 26**: Use `display: none` rather than `opacity: 0` on parked edge overlays so Liquid Glass does not sample them.
14. **Sanity-check post-scroll `touchmove` jumps**: In TouchEvent auto-scroll drag code, guard against large single-frame coordinate spikes right after programmatic `window.scrollTo` ([Bug 181954](https://bugs.webkit.org/show_bug.cgi?id=181954)).

---

## 5.10 Explicit Unverified Gaps & Verification Notes

The following sub-topics were searched across WebKit Bugzilla, Apple release notes, MDN, CanIUse, and GitHub without confirming a dedicated primary Bugzilla ID or hardware measurement. They should be hardware-tested before making hard assumptions:

1. **`pointercancel` zeroed coordinates (`clientX: 0, clientY: 0`)**: Widely guarded against in gesture libraries, but no standalone public `bugs.webkit.org` issue ID was retrieved confirming which iOS versions emit `0, 0` on `pointercancel`.
2. **Exact iOS WebKit `pointerId` generation formula**: Confirmed opaque/non-sequential across engines in W3C Pointer Events Level 3 and MDN, but the exact iOS `WebProcess`/`UIProcess` `UITouch` → `PointerID` source snippet was not indexed directly.
3. **`PointerEvent.width` / `height` live values on iOS touch vs `2 * Touch.radiusX`**: MDN documents full support since iOS 13 with default `1` when hardware omits geometry; whether current iOS 18–26 reports `1` or real contact diameter for finger `pointermove` should be verified on device.
4. **Apple Pencil Pro `UITouch.rollAngle` → `PointerEvent.twist`**: No Safari 18–27.3 release note or Bugzilla commit was found confirming barrel roll is wired to `PointerEvent.twist`.
5. **`touch-action` inside SVG sub-elements, Shadow DOM & adjacent-element 2-finger pinch**: Behavioral pitfalls are documented by community/spec guides, but no specific open WebKit Bugzilla IDs were retrieved for those three sub-cases.
6. **`document.documentElement` passive listener historical gap in Safari 11.3**: MDN states all four root targets (`window`, `document`, `document.documentElement`, `document.body`) default to `passive: true` per spec; whether Safari 11.3 briefly missed `documentElement` before aligning could not be confirmed from a specific Bugzilla ID.

---

## 5.11 Verified Primary Source & Bug Index

### WebKit Bugzilla (Directly Verified)
- [Bug 82692](https://bugs.webkit.org/show_bug.cgi?id=82692) — `-webkit-user-select: none` disables editing in form fields
- [Bug 122212](https://bugs.webkit.org/show_bug.cgi?id=122212) — 350ms double-tap delay / Fast-Tap
- [Bug 133112](https://bugs.webkit.org/show_bug.cgi?id=133112) — Master `touch-action` CSS property support
- [Bug 133180](https://bugs.webkit.org/show_bug.cgi?id=133180) — Pointer events should allow for device-pixel accuracy (fractional coords)
- [Bug 149854](https://bugs.webkit.org/show_bug.cgi?id=149854) — Implement `touch-action: manipulation` for iOS
- [Bug 149968](https://bugs.webkit.org/show_bug.cgi?id=149968) — Fast-Tap on unscalable viewport
- [Bug 150604](https://bugs.webkit.org/show_bug.cgi?id=150604) — Fast-Tap on `width=device-width` at scale 1
- [Bug 151933](https://bugs.webkit.org/show_bug.cgi?id=151933) — Tapping on `<body>` doesn't fire `click` events (canonical delegation bug)
- [Bug 153852](https://bugs.webkit.org/show_bug.cgi?id=153852) — `overflow: hidden` CSS is scrollable on iOS (FIXED)
- [Bug 158517](https://bugs.webkit.org/show_bug.cgi?id=158517) (`rdar://88673998`) — `:hover` is sticky on iOS
- [Bug 169509](https://bugs.webkit.org/show_bug.cgi?id=169509) — Nested overflow container scroll latching delay
- [Bug 171105](https://bugs.webkit.org/show_bug.cgi?id=171105) (`rdar://35097817`, `rdar://5844416`) — Click delegation root-cause (`qualifyingNodeAtViewportLocation`)
- [Bug 176454](https://bugs.webkit.org/show_bug.cgi?id=176454) — `overscroll-behavior` implementation (Safari 16)
- [Bug 181954](https://bugs.webkit.org/show_bug.cgi?id=181954) (`rdar://91075757`, **OPEN/NEW**) — `touchmove` incorrect `clientX`/`clientY` after window scroll
- [Bug 184250](https://bugs.webkit.org/show_bug.cgi?id=184250) — Dynamically added non-passive `touchmove` inside `touchstart` in Safari 11.3
- [Bug 186970](https://bugs.webkit.org/show_bug.cgi?id=186970) (`rdar://41397602`) — `touch-action: none` disabling per-element pinch-zoom
- [Bug 199803](https://bugs.webkit.org/show_bug.cgi?id=199803) (`rdar://53127223`, FIXED iOS 13.2) — `releasePointerCapture()` not working for implicit capture
- [Bug 200204](https://bugs.webkit.org/show_bug.cgi?id=200204) (CLOSED/FIXED) — `touch-action` across `<iframe>` boundaries
- [Bug 202143](https://bugs.webkit.org/show_bug.cgi?id=202143) — Safari 13 Pointer Events rollout Leaflet compat bug
- [Bug 208677](https://bugs.webkit.org/show_bug.cgi?id=208677) — Unprefix `-webkit-user-select`
- [Bug 211521](https://bugs.webkit.org/show_bug.cgi?id=211521) — iOS 13.4.1 fast double-tap skipped `touchstart`/`touchmove`
- [Bug 213953](https://bugs.webkit.org/show_bug.cgi?id=213953) (`rdar://65098890`, **OPEN**) — `contextmenu` event not fired on iOS touch long-press / VoiceOver
- [Bug 214609](https://bugs.webkit.org/show_bug.cgi?id=214609) (`rdar://65899993`) — Duplicate/bogus `pointerType: "mouse"` on `pointerenter`/`pointerleave`
- [Bug 222654](https://bugs.webkit.org/show_bug.cgi?id=222654) (`rdar://75264303`) — Standalone PWA scrolling latching to document
- [Bug 225788](https://bugs.webkit.org/show_bug.cgi?id=225788) (`rdar://76714308`, `237933@main`, FIXED Safari 15) — macOS trackpad pinch emitting `wheel` with `ctrlKey: true`
- [Bug 231161](https://bugs.webkit.org/show_bug.cgi?id=231161) — iOS 15 magnifying glass loupe on long-press with `-webkit-user-select: none`
- [Bug 233417](https://bugs.webkit.org/show_bug.cgi?id=233417) (`rdar://85805111`, `rdar://86966949`, FIXED iOS 16) — `touch-action` doesn't prevent Safari UI collapse
- [Bug 237961](https://bugs.webkit.org/show_bug.cgi?id=237961) — Standalone PWA `viewport-fit=cover` overscroll/`position: fixed` issues
- [Bug 240183](https://bugs.webkit.org/show_bug.cgi?id=240183) (`rdar://93266376`, **OPEN/NEW**) — `overscroll-behavior-x: contain` doesn't disable back/forward swipe / pull-to-refresh
- [Bug 240859](https://bugs.webkit.org/show_bug.cgi?id=240859) (`rdar://94133267`) — `body { overflow: hidden }` scrollable when Safari UI collapsed
- [Bug 243452](https://bugs.webkit.org/show_bug.cgi?id=243452) (`rdar://98381693`, **OPEN/NEW**) — `overscroll-behavior` ineffective on non-scrollable elements
- [Bug 254861](https://bugs.webkit.org/show_bug.cgi?id=254861) — iPadOS 16.3.1 soft keyboard / `visualViewport` issue
- [Bug 297779](https://bugs.webkit.org/show_bug.cgi?id=297779) — iOS 26 fixed element ~10px jump on scroll reversal
- [Bug 316402](https://bugs.webkit.org/show_bug.cgi?id=316402) (**OPEN/NEW**) — iOS 26 `pointerdown.preventDefault()` doesn't prevent focus on `[tabindex]`
- [Bug 333440](https://bugs.webkit.org/show_bug.cgi?id=333440) — Refactoring `UIIndirectScribbleInteraction` into `WKScribbleController`

### WebKit Commits
- [`303457@main`](https://results.webkit.org/commit?repository_id=webkit&id=303457@main) — `PointerEventWPE.cpp` `touchMinimumPointerId`
- `319562@main` (in [STP 252](https://webkit.org/blog/18304/release-notes-for-safari-technology-preview-252/)) — unprefixed `user-select`
- [`326692@main`](https://results.webkit.org/commit?repository_id=webkit&id=326692@main) — `WebPageProxy::cancelPointer` on scroll in site-isolated cross-origin iframe

### Apple Documentation, Safari Release Notes & WebKit Blog
- [Safari 13 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-13-release-notes)
- [Safari 17.4 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-17_4-release-notes)
- [Safari 18 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-18-release-notes)
- [Safari 18.2 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_2-release-notes) & [WebKit Blog #16301](https://webkit.org/blog/16301/webkit-features-in-safari-18-2/)
- [Safari 18.4 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes) & [WebKit Blog #16574](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/)
- [Safari 26.2 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_2-release-notes) & [WebKit Blog #17640](https://webkit.org/blog/17640/webkit-features-for-safari-26-2/)
- [Safari 26.4 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_4-release-notes) & [WebKit Blog #17862](https://webkit.org/blog/17862/webkit-features-for-safari-26-4/)
- [Safari 26.5 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_5-release-notes)
- [WebKit Features for Safari 27.0 (#18325)](https://webkit.org/blog/18325/webkit-features-for-safari-27-0/)
- [Safari 27.3 Beta Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes) & [STP 252 (#18304)](https://webkit.org/blog/18304/release-notes-for-safari-technology-preview-252/)
- [WebKit Blog #5610: More Responsive Tapping on iOS](https://webkit.org/blog/5610/more-responsive-tapping-on-ios/)
- [WebKit Blog #7367: New Interaction Behaviors in iOS 10](https://webkit.org/blog/7367/new-interaction-behaviors-in-ios-10/)
- [WebKit Blog #8216: New WebKit Features in Safari 11.1](https://webkit.org/blog/8216/new-webkit-features-in-safari-11-1/)
- [WebKit Blog #10247: New WebKit Features in Safari 13.1](https://webkit.org/blog/10247/new-webkit-features-in-safari-13-1/)
- [WebKit Blog #17818: Announcing Interop 2026](https://webkit.org/blog/17818/announcing-interop-2026/)
- [Apple WebKitJS `GestureEvent`](https://developer.apple.com/documentation/webkitjs/gestureevent)
- [Apple `WKWebViewConfiguration.ignoresViewportScaleLimits`](https://developer.apple.com/documentation/webkit/wkwebviewconfiguration/ignoresviewportscalelimits)
- [Apple Archive: Safari Web Content Guide — Handling Events](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/HandlingEvents/HandlingEvents.html)

### Standards, MDN, CanIUse & Primary Ecosystem Issues
- W3C Specs: [Pointer Events Level 3 Rec (Jun 2026)](https://www.w3.org/TR/pointerevents3/), [Pointer Events Level 4 WD (Oct 2026)](https://www.w3.org/TR/pointerevents/), [CSSOM View Module](https://www.w3.org/TR/cssom-view-1/)
- MDN: [`touch-action`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action), [`-webkit-touch-callout`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/-webkit-touch-callout), [`PointerEvent`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent), [`PointerEvent.pointerId`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/pointerId), [`PointerEvent.pressure`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/pressure), [`PointerEvent.width`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/width), [`PointerEvent.height`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/height), [`PointerEvent.twist`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/twist), [`PointerEvent.getCoalescedEvents()`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/getCoalescedEvents), [`MouseEvent.movementX`](https://developer.mozilla.org/en-US/docs/Web/API/MouseEvent/movementX), [`TouchEvent`](https://developer.mozilla.org/en-US/docs/Web/API/TouchEvent), [`Touch.radiusX`](https://developer.mozilla.org/en-US/docs/Web/API/Touch/radiusX), [`EventTarget.addEventListener()`](https://developer.mozilla.org/en-US/docs/Web/API/EventTarget/addEventListener), [`Performance.now()`](https://developer.mozilla.org/en-US/docs/Web/API/Performance/now)
- CanIUse: [`css-touch-action`](https://caniuse.com/css-touch-action), [`getCoalescedEvents`](https://caniuse.com/mdn-api_pointerevent_getcoalescedevents), [`getPredictedEvents`](https://caniuse.com/mdn-api_pointerevent_getpredictedevents), [`pointerrawupdate`](https://caniuse.com/mdn-api_element_pointerrawupdate_event), [`persistentDeviceId`](https://caniuse.com/mdn-api_pointerevent_persistentdeviceid)
- W3C / WHATWG / Interop Issues: [`w3c/pointerevents#303`](https://github.com/w3c/pointerevents/issues/303), [`#327`](https://github.com/w3c/pointerevents/issues/327), [`#356`](https://github.com/w3c/pointerevents/issues/356), [`#407`](https://github.com/w3c/pointerevents/issues/407), [`#408`](https://github.com/w3c/pointerevents/issues/408), [`#467`](https://github.com/w3c/pointerevents/issues/467), [`whatwg/html#10905`](https://github.com/whatwg/html/issues/10905), [`WICG/interventions#18`](https://github.com/WICG/interventions/issues/18), [`web-platform-tests/interop#84`](https://github.com/web-platform-tests/interop/issues/84)
- Ecosystem Issues & Guides: [`hammer.js#1237`](https://github.com/hammerjs/hammer.js/issues/1237), [`#963`](https://github.com/hammerjs/hammer.js/issues/963), [`#1166`](https://github.com/hammerjs/hammer.js/issues/1166), [`#1192`](https://github.com/hammerjs/hammer.js/issues/1192), [`#250`](https://github.com/hammerjs/hammer.js/issues/250), [`Leaflet#7678`](https://github.com/Leaflet/Leaflet/issues/7678), [`excalidraw#3468`](https://github.com/excalidraw/excalidraw/issues/3468), [`ProseMirror#878`](https://github.com/ProseMirror/prosemirror/issues/878), [`tiptap#2853`](https://github.com/ueberdosis/tiptap/issues/2853), [`react-beautiful-dnd#2456`](https://github.com/atlassian/react-beautiful-dnd/issues/2456), [`react-spectrum` External Bugs Wiki](https://github.com/adobe/react-spectrum/wiki/Tracker-for-External-Browser-Bugs,-Library-Bugs,-and-Features), [`react-spectrum#6512`](https://github.com/adobe/react-spectrum/issues/6512), [`#9858`](https://github.com/adobe/react-spectrum/issues/9858), [`ionic-framework#25544`](https://github.com/ionic-team/ionic-framework/issues/25544), [`bevy#12870`](https://github.com/bevyengine/bevy/issues/12870), [`jquery#5585`](https://github.com/jquery/jquery/issues/5585), [`jquery/PEP#380`](https://github.com/jquery/PEP/issues/380), [`react-use-gesture#103`](https://github.com/pmndrs/react-use-gesture/issues/103), [`fabric.js#8465`](https://github.com/fabricjs/fabric.js/issues/8465), [`Weylus#44`](https://github.com/H-M-H/Weylus/issues/44), [`playwright#43569`](https://github.com/microsoft/playwright/issues/43569), [Red Blob Games: Draggable](https://www.redblobgames.com/making-of/draggable/), [Patrick H. Lauke: Getting touchy](https://patrickhlauke.github.io/getting-touchy-presentation/), [QuirksMode](https://www.quirksmode.org/blog/archives/2014/02/mouse_event_bub.html), [danburzo.ro/dom-gestures](https://danburzo.ro/dom-gestures/), [1ar.io: Safari 26 Liquid Glass](https://1ar.io/updates/safari-26-liquid-glass-web/), [Chrome Modern Web Guidance: Drag and Drop](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/drag-and-drop), [Kulman: Edge gesture lag](https://blog.kulman.sk/why-ios-gestures-lag-at-the-screen-edges/)

---

**Navigation:** [← Ch. 15: Cross-Engine Source Verification & UA Stylesheets](../part_4_browser_engine_internals/15_cross_engine_source_verification.md) | [Master Index](../README.md) | [Ch. 17: Chromium & Gecko Quirks & Internal Gesture Detectors →](17_chromium_gecko_quirks_and_detectors.md)
