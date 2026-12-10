# 0011 · Alpha-shaped shadows for icons

## Context

Every slab is a rounded box. An icon (a star, a logo, a circle in a square
`<svg>`) therefore casts a square shadow, and its transparent corners show a
lit "top" that isn't there. Roadmap 1.8 asks for opt-in shadows of the real
shape.

The brief's rule: the engine never reads the page's pixels (no
`html2canvas`, no screen capture, nothing that taints or slows the page).

## Options

1. **Read rendered pixels** (screenshot APIs, `drawImage` of the DOM).
   Not available to scripts, and against the brief.
2. **Rasterise the element's own source.** An `<img>` is already an image;
   an inline `<svg>` can be serialised and loaded as one. Both give alpha
   without touching what the page drew.
3. **Analytic shapes** (circles, polygons from the SVG's geometry). Exact,
   but every SVG feature (paths, strokes, groups, transforms) would need its
   own SDF.

## Decision

Option 2, opt-in with `data-depth-shape="alpha"` on `<img>` and inline
`<svg>`.

- `mask.ts` rasterises the shape into one slot of an 8-slot atlas
  (4 × 2 slots of 256 px; the element's box fills the middle 128 px, the
  rest is room for the blurred shadow to spread). Each slot carries its own
  mip chain, drawn by halving with the browser's smoothing.
- The slot rides in the slab's frame record: `cos(rotation) + 4·(slot+1)`
  (`|cos| ≤ 1`, so rounding `f/4` recovers it). Masks therefore turn on the
  FRAME override; pages without masks or rotations compile none of it.
- Shading samples the mask instead of the rounded-box shadow: the shadow is
  the mask at the shadow's offset and scale, and its Gaussian blur is the mip
  level whose texel matches 2σ (a box filter chain ≈ a Gaussian at that
  width). One texture fetch per light per slab, as cheap as the analytic
  shadow.
- The icon is a *surface* only where its alpha is: the receiver test turns
  the sharp mask into a signed distance good to one texel. Its blend band is
  moved ½ device px inward, because the mask's edge is softer than the
  element's own: outward, the unshaded page showed through as a light seam
  between icon and shadow.
- Alpha-shaped slabs get no bevel highlights (there is no rounded-box
  outline to bevel); haze shafts use the mask too.

## Consequences

- A star casts a star. 18.0 KB gzip core (+0.8 KB). Bench unchanged on
  pages without masks (FRAME off).
- A cross-origin `<img>` without CORS can't be rasterised (it would taint
  the canvas): it keeps its box shadow, silently.
- SVGs are serialised without their page styles: shapes coloured or hidden
  by stylesheet rules keep their geometry, and `fill: none` set in CSS is
  not seen. Only alpha is used, so colours never matter.
- More than 8 shapes: the rest cast box shadows (slots are freed when
  elements leave).
- The worker renderer doesn't upload masks yet: there, shapes cast box
  shadows.
- **Text is not covered.** A glyph mask needs per-line text layout
  (font, wrapping, letter positions) reproduced on a canvas; it is deferred
  to 4.5 (embossed text), which needs the same machinery.
