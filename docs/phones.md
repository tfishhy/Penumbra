# Penumbra on phones

Most pages are read on a phone: a narrow screen, no hover, a finger instead of a pointer, and a GPU that shares its power budget with everything else. This page is what changes there and what to check. For costs in general see [performance](performance.md); when something looks wrong, [troubleshooting](troubleshooting.md).

## Two viewports

A phone has two viewports, and the difference matters for anything placed "on screen":

- the **layout viewport** (`innerWidth` × `innerHeight`): what CSS lays out in, and what `position: fixed` and pointer coordinates (`clientX`, `clientY`) use;
- the **visual viewport** (`window.visualViewport`): what is actually on the screen. A pinch-zoom or a pan moves it inside the layout viewport.

On a page with `<meta name="viewport" content="width=device-width">` that fits the screen, the two are the same size. **On a page wider than the screen** they aren't: a 390 px phone showing a page whose content is 760 px wide widens its layout viewport to 760 × 1645 px and shows it zoomed out. Nothing scrolls sideways, but "the middle of the viewport" (`innerWidth / 2`) is now in the screen's bottom-right corner.

What Penumbra does:

- The overlay canvas scrolls with the document (roadmap 21.1, ADR 0034): it sits in an anchor element sized to the page, so while a phone scrolls ahead of the page's frames the shadows stay on their elements. On touch screens it reaches 96 px above and below the viewport and stays where it is until the viewport comes within 48 px of its edge (roadmap 25.1), and while it stays put a page with nothing fixed to the viewport (no `position: fixed` element, cursor or bar light, or bounce light) isn't redrawn at all: the image already holds the document there (26.3). A fast flick shows an unlit strip at the edge for a frame at most. More in [Penumbra while a page scrolls](scrolling.md). The canvas covers the layout viewport's width, so shadows land on their elements whatever the zoom.
- Lights given in **viewport px** (the cursor, `overhead`, `edge`, a sun's `parallax`) use the layout viewport, as pointer events do.
- The **resting cursor** (below) sits at the centre of the **visual** viewport, `offsetLeft + width / 2`, `offsetTop + height / 2`, and follows a pan or pinch (roadmap 20.1).

What to do: make the page fit the screen. A grid with fixed column widths (a `380px` photo column, four card columns) is the usual reason a page overflows; one column below ~640 px fixes it. The scenarios page itself did this until roadmap 21.4 (`apps/dev/src/scenarios.css`, the `@media (max-width: 640px)` block).

## Touch and the cursor light

A cursor light (`{ type: "cursor" }`) or a follow-spot (`target: "cursor"`) follows the pointer. On a touch screen:

- **A finger carries the light.** Touching and dragging moves the cursor light and aims a follow-spot with it. When a drag turns into a scroll the browser cancels the finger's pointer (`pointercancel`; no more `pointermove`), so Penumbra also listens to touch events, which keep coming while the page scrolls under the finger (passive listeners: they never block scrolling). Roadmap 21.1.
- **Lifting the finger** hands the light back. By day it fades out where the finger was (300 ms), as when a mouse leaves the page: the page goes back to its own colour. At night (`night > 0`) it glides back to the resting point over the same 300 ms instead of going out under the finger and coming back on in the middle.
- **Before the first touch**, at night, the cursor rests at the middle of the screen, as strong as the night is dark, so a page lit only by the cursor isn't black until someone touches it (roadmap 18.2). By day nothing rests: a phone page with a cursor light looks unlit until it is touched, which is usually right (a light page under the sun shouldn't have a spot in the middle).

There is no hover on a phone, so `data-depth-hover` lifts never happen; `data-depth-press` follows `:active`, which mobile browsers set while a finger is down. Don't put information only in a hover lift.

`prefers-reduced-motion` makes the fades and the glide immediate.

## Quality and `maxDpr`

Phone screens are 2–3 device px per CSS px. The overlay canvas is capped at `maxDpr` (default 2): a 3× phone renders the canvas at 2× and the browser scales it, which is invisible for soft shadows and saves more than half the pixels of a full 3× canvas. Keep it at 2 or below; `maxDpr: 1.5` is a reasonable choice on pages with only large, soft shadows.

Leave `quality: "auto"` on. It starts at medium (one lighting texel per 2 × 2 px), measures the GPU time of each frame drawn and steps down (low, then bounce off, then haze off, then drawing every Nth frame) to stay under 4 ms ([performance](performance.md#how-quality-auto-degrades)). An idle page draws nothing, so a phone reading a still page spends nothing on lighting.

What costs most on a phone, in order: bounce light (any emissive element), haze, many lights with a wide reach, and animated lights (`flicker`, `pulse`, `dust`), which redraw every frame. A phone that is warm or in low-power mode throttles its GPU, and auto will settle lower than on a desk.

## Without WebGPU

Many phones still have no WebGPU (or have it off). The CSS fallback takes over with the same lights: box-shadows, the day pool and night layers, and coloured light as a veil ([api.md](api.md#renderers-compared)). It follows the finger too: the cursor's box-shadows and its pool move with it, without the fades.

## What to check

- [ ] The page is no wider than the screen at 390 px: `document.documentElement.scrollWidth <= innerWidth`.
- [ ] Night scenes are readable before anyone touches the screen (the resting cursor; at least a `fill` of 0.2 for text far from it).
- [ ] Dragging a finger moves the cursor light, and lifting it brings the page back (by day) or the light back to the middle (at night).
- [ ] Nothing important depends on hover.
- [ ] `scene.stats()` on a real phone: `level`, `effectsOff` and `drawInterval` say what auto had to give up. A page that drops to `drawInterval > 1` at rest has too many animated lights.
- [ ] The CSS fallback (`renderer: "css"`) looks acceptable on a phone too.

In Playwright, emulate a phone with `{ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }`; `isMobile` matters, since it is what makes the layout viewport widen on an overflowing page. Drag with CDP's `Input.dispatchTouchEvent` (`apps/dev/e2e/touch.spec.ts`), and sample pixels in the visual viewport's coordinates (`apps/dev/e2e/pixels.ts`).
