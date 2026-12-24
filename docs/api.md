# API reference (v0.1)

This is the frozen public API. Everything not listed here is internal. Decisions: [ADR 0006](decisions/0006-public-api-and-css-fallback.md).

New to Penumbra? [The tutorial](tutorial.md) lights a page step by step with the tools below.
When something doesn't look right, see [troubleshooting](troubleshooting.md); for what each feature costs and how quality "auto" degrades, see [performance](performance.md).

```ts
import { createScene } from "penumbra-light";
const scene = createScene(); // lights every [data-depth] element under <body>
```

## At a glance

Every light, material and effect, each with a picture rendered by the engine (click for full size). Details follow in the sections below. For how to combine them into a mood, see the [recipes](recipes.md). For how light reads on dark pages, see [Light on dark themes](dark-themes.md).

### Lights

| Light | | Image |
|---|---|---|
| `directional` | A sun: parallel shadows, all one length per height. | <a href="images/showcase-sun-light.png"><img src="images/showcase-sun-light.png" alt="directional" width="240"></a> |
| `point` | A lamp: shadows radiate away from it and lengthen with distance. | <a href="images/showcase-lamp-light.png"><img src="images/showcase-lamp-light.png" alt="point" width="240"></a> |
| `cursor` | A lamp that follows the pointer. | <a href="images/showcase-cursor-dark.png"><img src="images/showcase-cursor-dark.png" alt="cursor" width="240"></a> |
| `overhead` | A ceiling bar: shadows fall straight down, longer further down the page. | <a href="images/roadmap/2.1-overhead.png"><img src="images/roadmap/2.1-overhead.png" alt="overhead" width="240"></a> |
| `edge` | A window along one side: long grazing shadows. | <a href="images/roadmap/2.2-edge.png"><img src="images/roadmap/2.2-edge.png" alt="edge" width="240"></a> |
| `area` | A softbox: contact-hardening shadows. | <a href="images/roadmap/2.3-area.png"><img src="images/roadmap/2.3-area.png" alt="area" width="240"></a> |
| `spot` | A spotlight: a pool of light, the rest in its shadow. | <a href="images/roadmap/2.4-spot.png"><img src="images/roadmap/2.4-spot.png" alt="spot" width="240"></a> |
| `beam` | Light that leaves an opening and spreads along the page. | <a href="images/roadmap/31.1-beam.png"><img src="images/roadmap/31.1-beam.png" alt="beam" width="240"></a> |
| `beam` with a `shape` | The same light as a fan, a ray, a half circle, a ring, a rectangle or an outline of your own. | <a href="images/roadmap/31.2-shapes.png"><img src="images/roadmap/31.2-shapes.png" alt="beam shapes" width="240"></a> |
| `glare` | The light itself glows: white at the core, deeper in colour outside. | <a href="images/roadmap/31.4-glow.png"><img src="images/roadmap/31.4-glow.png" alt="glare" width="240"></a> |
| `colorEnd` | A tube or a beam that goes from one colour to another. | <a href="images/roadmap/34.3-two-colours.png"><img src="images/roadmap/34.3-two-colours.png" alt="two colours" width="240"></a> |
| `chase` | A light that runs along a tube. | <a href="images/roadmap/43.1-chase.png"><img src="images/roadmap/43.1-chase.png" alt="chase" width="240"></a> |
| `tube` | A neon tube: shadows fall away on both sides, its colour on the page. | <a href="images/roadmap/2.5-tube.png"><img src="images/roadmap/2.5-tube.png" alt="tube" width="240"></a> |
| `ambient` | Sky light: contact shadows; `gradient` brightens the top. | <a href="images/roadmap/2.7-sky-gradient.png"><img src="images/roadmap/2.7-sky-gradient.png" alt="ambient" width="240"></a> |
| `data-light` | An element that glows as a real light. | <a href="images/roadmap/2.6-element-light.png"><img src="images/roadmap/2.6-element-light.png" alt="data-light" width="240"></a> |
| `sunAt(time)` | The sun at a time of day. | <a href="images/roadmap/2.8-time-of-day.png"><img src="images/roadmap/2.8-time-of-day.png" alt="sunAt(time)" width="240"></a> |
| `flicker`, `pulse` | Candle flicker and breathing neon. | <a href="images/roadmap/2.9-flicker.png"><img src="images/roadmap/2.9-flicker.png" alt="flicker, pulse" width="240"></a> |
| `pattern` | Light through a window, blinds, leaves, water, or a screen with holes of your own shape. | <a href="images/roadmap/9.8-patterns.png"><img src="images/roadmap/9.8-patterns.png" alt="pattern" width="240"></a> |
| coloured lights | Red, green and blue lamps mix to white and cast cyan, magenta and yellow shadows. | <a href="images/roadmap/2.10-rgb.png"><img src="images/roadmap/2.10-rgb.png" alt="coloured lights" width="240"></a> |
| `preset` | Seven tuned rigs: studio, desk-lamp, sunset, neon-night, overcast, gallery, aurora. | <a href="images/presets-gallery.png"><img src="images/presets-gallery.png" alt="preset" width="240"></a> |

### Materials (`data-material`)

| Material | | Image |
|---|---|---|
| `matte` | The default: a faint rim, no glint. | <a href="images/showcase-sun-light.png"><img src="images/showcase-sun-light.png" alt="matte" width="240"></a> |
| `gloss` | A crisp rim and a sheen that follows the light. | <a href="images/closeup-lit.png"><img src="images/closeup-lit.png" alt="gloss" width="240"></a> |
| `metal` | Highlights in the element's own colour, and a face that runs from light to dark along the light. | <a href="images/roadmap/1.16-metal-brushed.png"><img src="images/roadmap/1.16-metal-brushed.png" alt="metal" width="240"></a> |
| `brushed` | Glints stretched into streaks along the grain. | <a href="images/roadmap/3.3-brushed.png"><img src="images/roadmap/3.3-brushed.png" alt="brushed" width="240"></a> |
| `paper` | Matte, with edges that glow where light seeps through. | <a href="images/roadmap/3.1-paper.png"><img src="images/roadmap/3.1-paper.png" alt="paper" width="240"></a> |
| `plastic` | Satin: a broad, soft highlight. | <a href="images/roadmap/3.2-plastic.png"><img src="images/roadmap/3.2-plastic.png" alt="plastic" width="240"></a> |
| `chrome` | A mirror: small, sharp reflections of the lights. | <a href="images/roadmap/3.4-chrome.png"><img src="images/roadmap/3.4-chrome.png" alt="chrome" width="240"></a> |
| `acrylic` | Dyed glass whose cut edges glow in its colour. | <a href="images/roadmap/3.5-acrylic.png"><img src="images/roadmap/3.5-acrylic.png" alt="acrylic" width="240"></a> |
| `velvet` | Sheen toward the silhouette. | <a href="images/roadmap/3.6-velvet.png"><img src="images/roadmap/3.6-velvet.png" alt="velvet" width="240"></a> |
| `iridescent` | The highlight's hue shifts with the light's angle. | <a href="images/roadmap/3.7-iridescent.png"><img src="images/roadmap/3.7-iridescent.png" alt="iridescent" width="240"></a> |
| `translucent` | Wax or jade: a lighter, coloured shadow and a glow from low light. | <a href="images/roadmap/3.8-translucent.png"><img src="images/roadmap/3.8-translucent.png" alt="translucent" width="240"></a> |
| `glass` | Pale shadows, a bright refracted edge. | <a href="images/roadmap/1.15-before-after.png"><img src="images/roadmap/1.15-before-after.png" alt="glass" width="240"></a> |
| `frosted` | Glass that scatters: softer edges. | <a href="images/closeup-lit.png"><img src="images/closeup-lit.png" alt="frosted" width="240"></a> |
| `emissive` | Glows and tints its neighbours (bounce light). | <a href="images/glow-light.png"><img src="images/glow-light.png" alt="emissive" width="240"></a> |
| `knobs` | `data-roughness`, `data-metalness`, `data-transmission`. | <a href="images/roadmap/3.9-knobs.png"><img src="images/roadmap/3.9-knobs.png" alt="knobs" width="240"></a> |

### Effects

| Effect | Turned on by | | Image |
|---|---|---|---|
| Haze | `haze` on a light | Visible light and dark shafts behind raised elements. | <a href="images/roadmap/1.19-haze-look.png"><img src="images/roadmap/1.19-haze-look.png" alt="Haze" width="240"></a> |
| Dust | `dust` on a hazy light | Motes drifting through the beam. | <a href="images/roadmap/10.3-dust.png"><img src="images/roadmap/10.3-dust.png" alt="Dust in a spotlight's beam" width="240"></a> |
| Stained glass | coloured `glass` | Light through coloured glass takes its hue. | <a href="images/roadmap/4.1-caustics.png"><img src="images/roadmap/4.1-caustics.png" alt="Stained glass" width="240"></a> |
| Caustics | `glass` under a direct light | A bright ring where glass focuses the light. | <a href="images/roadmap/4.1-caustics.png"><img src="images/roadmap/4.1-caustics.png" alt="Caustics" width="240"></a> |
| Reflections | `gloss`, `metal`, `chrome` | Glossy surfaces mirror nearby glows. | <a href="images/roadmap/4.2-reflections.png"><img src="images/roadmap/4.2-reflections.png" alt="Reflections" width="240"></a> |
| Glossy floor | `floor: { gloss }` | Raised elements mirrored faintly on the page below them. | <a href="images/roadmap/13.2-gloss.png"><img src="images/roadmap/13.2-gloss.png" alt="Glossy floor" width="240"></a> |
| Bloom | sharp highlights | A halo around blinding highlights. | <a href="images/roadmap/4.3-bloom.png"><img src="images/roadmap/4.3-bloom.png" alt="Bloom" width="240"></a> |
| Light leaks | close elements | Thin lines of light through gaps. | <a href="images/roadmap/4.4-light-leak.png"><img src="images/roadmap/4.4-light-leak.png" alt="Light leaks" width="240"></a> |
| Cut in | `data-depth` below 0 | Fields, tracks, trays and letters sunk into the surface, shaded by their own walls. | <a href="images/roadmap/67.1-cut-in.png"><img src="images/roadmap/67.1-cut-in.png" alt="Cut in" width="240"></a> |
| Round edges | `data-bevel` | Keys, knobs and pillows: an edge that turns away from the light over many px. | <a href="images/roadmap/68.1-bevel.png"><img src="images/roadmap/68.1-bevel.png" alt="Round edges" width="240"></a> |
| Textures | `data-texture` | Linen, leather, hammered metal, ribs and plaster, in relief. | <a href="images/roadmap/70.1-textures.png"><img src="images/roadmap/70.1-textures.png" alt="Textures" width="240"></a> |
| Embossed text | `data-depth-text` | Text highlights and shades that follow the light. | <a href="images/roadmap/4.5-emboss.png"><img src="images/roadmap/4.5-emboss.png" alt="Embossed text" width="240"></a> |
| Light from behind | `data-backlight` | A halo of light around an element's edges. | <a href="images/roadmap/12.1-backlight.png"><img src="images/roadmap/12.1-backlight.png" alt="Light from behind" width="240"></a> |
| Hover and press | `data-depth-hover`, `data-depth-press` | The shadow rises and sinks with interaction. | <a href="images/roadmap/4.6-hover-press.png"><img src="images/roadmap/4.6-hover-press.png" alt="Hover and press" width="240"></a> |
| Parallax | `parallax` on a sun | Shadows fan out and turn as the page scrolls. | <a href="images/roadmap/4.7-parallax.png"><img src="images/roadmap/4.7-parallax.png" alt="Parallax" width="240"></a> |
| Bounce light | `emissive`, `bounce` | Glows tint their surroundings, with glow shadows. | <a href="images/glow-dark.png"><img src="images/glow-dark.png" alt="Bounce light" width="240"></a> |
| Letters | `data-depth-shape="text"` | A heading casts the shadow of its letters. | <a href="images/roadmap/12.3-letters.png"><img src="images/roadmap/12.3-letters.png" alt="Letters" width="240"></a> |
| Shapes | `data-depth-shape="alpha"` | Icons and images cast the shadow of their shape. | <a href="images/roadmap/1.8-before-after.png"><img src="images/roadmap/1.8-before-after.png" alt="Shapes" width="240"></a> |
| Frames | `data-depth-shape="frame"` | An element that is only a border casts the shadow of its border. | <a href="images/roadmap/92.2-frame.png"><img src="images/roadmap/92.2-frame.png" alt="Frames" width="240"></a> |
| Transforms | CSS `transform`, `rotate`, `scale` | Rotated elements cast rotated shadows. | <a href="images/roadmap/1.6-rotated.png"><img src="images/roadmap/1.6-rotated.png" alt="Transforms" width="240"></a> |
| Corners | `border-radius` | Shadows follow uneven corners. | <a href="images/roadmap/1.7-corners.png"><img src="images/roadmap/1.7-corners.png" alt="Corners" width="240"></a> |
| Dark pages | `theme: "dark"` | Height shows as lift; shadows keep text readable. | <a href="images/roadmap/1.9-before-after.png"><img src="images/roadmap/1.9-before-after.png" alt="Dark pages" width="240"></a> |
| Coloured ground | a coloured light | A warm lamp warms what it lights, not its shadows. | <a href="images/roadmap/1.10-before-after.png"><img src="images/roadmap/1.10-before-after.png" alt="Coloured ground" width="240"></a> |
| Stacking | overlapping elements | Shadows never pile up to black. | <a href="images/roadmap/1.5-six-stacked.png"><img src="images/roadmap/1.5-six-stacked.png" alt="Stacking" width="240"></a> |

## Markup

| Attribute | Meaning |
|---|---|
| `data-depth="8"` | Height in CSS px above the nearest lit ancestor (or the page). `0` casts nothing. |
| `data-depth="-6"` | Cut into what it is on, that many px deep: a field, a switch's track, a groove, a tray. Its walls shade its floor on the side of each light, and the far wall catches it. What is in it counts from its floor: a knob at `8` in a track at `-6` stands 2 px out of it. `data-depth-press="-3"` pushes a button in below the face around it. Give it a background of its own, a little darker than what it is in. With `data-depth-shape` on large letters or an icon, those are cut in (without WebGPU by an SVG filter). |
| `data-material="gloss"` | `matte` (default), `gloss`, `metal`, `brushed` (brushed metal: glints stretch into horizontal streaks over fine brushing lines), `paper` (matte, with edges that glow softly where light seeps through), `plastic` (satin: a broad, soft highlight), `chrome` (a mirror: small, sharp reflections of the lights), `acrylic` (thick dyed glass whose cut edges glow in its colour), `velvet` (fabric: a soft sheen toward its silhouette on every side), `iridescent` (holographic: the highlight's hue shifts with the light's angle), `translucent` (wax or jade: a lighter shadow in its colour, and a glow from low light, capped so body text on it keeps 4.5:1 contrast), `glass`, `frosted` or `emissive`. Metals reflect nearby glowing elements more strongly. |
| `data-bevel="12"` | How many px of its edge are round, 1 to 63 (default: the hard edge of its material, 1 to 2 px). The edge is brighter where it turns to a light and darker where it turns away, and glossy materials put their highlight there. As wide as a round element's radius, the element is a ball; on one that is cut in, a bowl. Keep text on the part that stays flat. With `data-depth-shape`, large letters and icons are round by their own outline, like cast metal or enamel (4 to 10 px). Without WebGPU two inset shadows draw it on boxes, and an SVG filter on letters and icons. In manual mode, a slab takes `bevel`. |
| `data-texture="leather"` | A grain that the light shows: `linen` (a weave), `leather` (pebbles), `hammered` (dents), `ribbed` (upright ribs), `plaster` (a trowelled wall), each with `fine` (0.6×) or `coarse` (1.8×) before or after it. It is a relief and not a picture: it stands out under light from the side, turns as the light moves and is gone under light from above. Any material can have one; `plastic` and `metal` put their shine on it. It is finest where the lighting has the pixels for it: a grain too small for them fades out rather than flicker. Without WebGPU it is a small tile behind the content, lit for the direction of the strongest sun or lamp at the element (not the cursor); an element with a background image or a gradient of its own keeps that, and has no grain there. In manual mode, a slab takes `texture`. |
| `data-roughness="0.3"`, `data-metalness="1"`, `data-transmission="0.5"` | Fine control over the element's material, each 0..1 (or a percentage); an unset one keeps the material's value. Roughness 0 gives a mirror-sharp highlight and 1 none; metalness tints highlights with the element's colour and mirrors nearby glows; transmission lets light through like glass (a lighter shadow, tinted by a coloured element). Roughness and metalness are WebGPU only; `data-transmission` works without WebGPU too (the fallback's sun, lamp and glass-tinted shadows take it). An emitter casts no shadow whatever its transmission. In manual mode, a slab takes `knobs: { roughness, metalness, transmission }`. |
| `data-emission="#7c5cff"` | Glow colour of an emissive element. Default: its background colour. |
| `data-depth-shape="alpha"` | On an `<img>` or inline `<svg>`: cast the shadow of its shape (its alpha) instead of its box. `data-depth-shape="text"` on any element (a display heading): cast the shadow of its letters instead of its box, as laid out on the page (its text is drawn again with its computed font, glyph by glyph, when the scene first sees it, and again when its text changes, a web font arrives or you call `refresh()`). Best on large type: each shape is stored at 128 px across, so small text casts a blur. Up to 32 shapes at a time (those in view go first; a wide heading counts as up to four); a cross-origin image without CORS keeps its box shadow. Works in worker mode too (shapes are rasterised on the main thread and sent as bitmaps). |
| `data-depth-shape="frame"` | On an element that is only a border (an outlined button or card, a spinner's ring, a picture frame): cast the shadow of the border, with light through the middle, instead of a whole box's. It has the widths, the corners and the sides the border has; one that is transparent or 0 wide casts nothing. Dashes count as a solid line. Not chosen by itself: by default an element without a background is still lit as a full box. With `data-bevel` the border is round (a moulding), with `data-light` it is a neon outline. The same without WebGPU, and it counts as one of the 32 shapes. |
| `data-light="#ff8a1f"` | The element is a real light: it lights its neighbours in that colour (no value: its own background or `data-emission` colour) and lower ones cast shadows away from it. It shines from 40 px above its top, reaches about 200 px past its own size, and never shadows itself. On a `<video>`, `<img>` or `<canvas>`, a bare `data-light` shines in the average colour of what it shows (a screen lighting a room in its picture's colour), re-sampled four times a second while a video plays and always for a canvas; a cross-origin picture without CORS can't be read, so it keeps its background colour. Counts toward the 8 lights on screen, after the app's own. `data-glare` and `data-warmth` (0–1; bare means 1) give it a light's `glare` (a soft halo out from its outline; `data-glare="0.8 120 2"` also sets the halo's size in px and its falloff) and `warmth`. WebGPU only. In manual mode, a slab takes `light: [r, g, b]` (0..1). |
| `data-light="#ff4fa0 #4f8bff"` | Two colours from one element: the first at its left edge, the second at its right, running together further away. The same for `data-backlight` and `data-light-hover`. Give the element's own background the same gradient. |
| `data-light` with `data-depth-shape="text"` | The letters are the light: with `data-glare` the glow hugs them, and gathers where they stand close. For a short, large heading; give the letters a pale tint of the colour on a dark page and a deep one on a light page. |
| `data-light` with `data-depth-shape="alpha"` | The same for a logo or an icon (`<svg>`, `<img>`): it glows from its own outline, also inside its holes. |
| `data-light-hover="#ff8a1f"` | The same light, only while the element is hovered, keyboard-focused or pressed; it fades in and out with the time of `data-depth-hover` (at once under reduced motion). On a touch screen it is on only while a finger presses, or focus is there. `data-glare` and `data-warmth` apply. Counts toward the 8 lights only while it shines. In the bindings: the prop `lightHover`. Without WebGPU: its own halo only. |
| `data-light-start="neon 500 view"` | How the light of a `data-light` or `data-backlight` element comes on: `fade`, `bulb` or `neon` (as `startUp` on a light), a delay in ms, and `view` to wait until it is on screen; each optional, in any order. The element itself is dimmed until then and brightens with its light (a CSS filter, gone afterwards). Another value plays it again. It counts toward the 8 lights from the start, so that what it needs is loaded by the time it comes on. At once under reduced motion. In the bindings: the prop `lightStart`. |
| `data-light-switch="#open"` | A selector for the control on the page that switches the light of a `data-light` or `data-backlight` element: a checkbox, a button with `aria-pressed`, a `<details>`, or a range input to dim it (as `switch` on `<penumbra-light>`). The element's own face goes dark with it, and `data-light-start` plays each time it is switched on. |
| `data-light-chase="4"` | The light of a `data-light` or `data-backlight` element runs round its outline, clockwise, once in so many seconds: the edge glows where it is (give it a `data-glare`), and the page beside it is lit in passing. The element's own face stays even. It draws only while it is on screen; under reduced motion, and without WebGPU, the light is even all round. |
| `data-light-colors="rainbow 8"` | The light of a `data-light` or `data-backlight` element goes through colours, round and round: `rainbow`, or CSS colours with commas between (`"#ff4fd8, #7a5cff, #2fb8ff 8"`), then the seconds of a round (default 12, at least 1). They flow from its left edge to its right: a live gradient on its edge (with a `data-glare`), on the letters of a word, on the page beside it. With `data-light-chase` the light that runs is in one colour at a time. It draws only while it is on screen. Under reduced motion the light keeps the element's own colour, or without one the first two of these. |
| `data-backlight="#ff3ea5"` | A light hidden under the element (no value: its own background colour): the page around its edges glows in that colour, a halo that hugs its outline (round for a round element) and fades within about 60 px plus a quarter of its size, as an LED strip under a floating panel would. By night it is as wide, and stands out more. The light hangs at half the element's height, so the element's own top gets none of it, and lower neighbours cast shadows away from it. Brighter on dark pages, where light shows. Counts toward the 8 lights on screen, like `data-light` (which wins if both are set). WebGPU only. In manual mode, a slab takes `light` and `lightBehind: true`. |
| `data-depth-text` | Embossed text: the element's text gets a 1 px highlight on the side facing the scene's key light (the strongest sun, lamp or cursor) and a 1 px shade on the far side, turning as the light moves. `data-depth-text="engraved"` swaps them, for text cut into the surface. It sets `text-shadow` (from the custom properties `--penumbra-emboss` and `--penumbra-engrave` on the root), so it works with the CSS fallback too, and overrides any text-shadow of the element's own. |
| `data-depth-hover="20"`, `data-depth-press="2"` | The depth the element rises to while hovered (or keyboard-focused, `:focus-visible`) and sinks to while pressed (`:active`). A new `data-depth` on such an element is eased to as well: a toggle that stays down, a tab that is chosen. Its shadow eases there in about 0.2 s (instantly under reduced motion), and its lit descendants move with it. The element itself doesn't move; only its light does. Its code loads with the first such element; a page without one listens to no pointer or focus events for it. |
| `data-depth-animated` | Re-read this element (and its lit descendants) every frame. CSS transitions, CSS animations and `element.animate()` are followed without it; this is for what moves in a way nothing announces, such as a carousel whose script writes a `transform` outside the scene's root. |

Turned and scaled elements cast shadows of their real shape and angle, whether CSS turns them (`transform`, `rotate`, `scale`) or something they are in: a slanted row, a scaled preview. Turned in 3D (`rotateX`, `rotateY`, with a `perspective`), as cards are under a pointer, they are lit to their real corners, and by how they lean: a face that turns to a light brightens, one that turns away goes darker. Its shadow is longer and softer on the side that is up, and closes to the page on the side that is down. A skewed element, or one turned inside something stretched, is lit as an outline (below), in its slanted shape. Without WebGPU they lean without the change of light. In manual mode, a slab takes `rotation` (radians, clockwise) and `lean`, and `sunk` for one that is cut in (px from its rim down to `z`, its floor).

Corners follow `border-radius`, including different radii per corner (`border-radius: 4px 48px`). Any other outline CSS gives a box is followed as well, with nothing to add: `clip-path` in all its forms (a tag, a hexagon, a `path()`, a `url(#…)` from the page), a `mask` of gradients (a stamp's perforated edge, a fade; not one with an image in it), `corner-shape` (squircles, bevelled, scooped and notched corners), elliptical corners (`border-radius: 50%` on an oblong, a blob), and a piece of text that runs over several lines (a `<mark>`, a link), which is a box on each. [`/outlines.html`](../apps/dev/outlines.html) has one of each. Its shape is kept at 128 px across like those of `data-depth-shape`, up to 32 at a time together with them, and elements cut alike in the same size count once; one more than that is lit as a box. Small squircles (up to about 30 px of radius) stay boxes, with corners as round as they look. Without WebGPU the browser draws the shadows of corners and ovals; an element with a `clip-path` or a `mask`, which cuts its own shadow off, gets one from an SVG the engine lays over the page (over what stands higher and happens to overlap it, too; not in a modal dialog, which is above all of the page). In manual mode, a slab takes `radii: [topLeft, topRight, bottomRight, bottomLeft]`.

**Real pages.** What the engine handles, and where it stops (see `/robust.html` on the dev server):
- `position: fixed` elements and their lit descendants stay put on screen; `position: sticky` ones are re-read as the page scrolls. A "fixed" element inside an ancestor with a `transform` (or `translate`, `rotate`, `scale`, `perspective`, `filter`, `backdrop-filter`, `contain: paint`/`layout`, `container-type`, or `will-change` naming one of those) is placed by the browser relative to that ancestor, so it scrolls with it, and its shadow does too.
- Modal dialogs and popovers sit in the browser's top layer, above every `z-index`. Give the dialog itself `data-depth` and it is lit there, with what is on it; it stands above whatever it covers, however tall. One without `data-depth` is left as it is, and so is one whose `::backdrop` has a `backdrop-filter`, or with a lowered `zIndex`: these only cast their shadow on the page. Without WebGPU dialogs have their shadows but no light on their faces.
- A `fixed` or `sticky` element stands above whatever can pass under it as the page scrolls: a bar at 7 over cards at 8 with buttons at 12 is lit as if it were at 15, all the time. What is beside it, or has a higher `z-index` and is `absolute` (a menu), doesn't count. With WebGPU only: the fallback's shadows are under the bar anyway.
- What opens over the page with no `data-depth` of its own (a library's menu, select, date picker, dialog, drawer or toast, at the end of `<body>` or in place) is given one with WebGPU: 10 px over the highest it covers, 14 at least. It has to be `fixed` or `absolute` with a `z-index`, or be at the end of `<body>`, and have a background. What was over the page from the start is taken for a part of it (next point), unless it has the role of a dialog, a menu or a list. `data-unlit` on it, or on something it is in, leaves it as it is. Without WebGPU it needs none.
- What covers lit elements without being lit (a header or a sidebar that stays while the page scrolls, a chat button, a menu of your own, a tag over a card's edge) isn't drawn over, with WebGPU: it is given a `data-depth` 3 px over what it covers, casts no shadow and has no edge. It has to be positioned (`fixed`, `sticky`, `absolute` or `relative`), be painted over the lit element, and have a background. For a shadow of its own, give it a `data-depth` yourself. `data-unlit` leaves it out, and the lighting then runs across it. Not with a lowered `zIndex`.
- A ring round an element (its focus `outline`, or a `box-shadow` that is only spread, as `0 0 0 3px`) keeps its colour with WebGPU: the shadow starts beyond it.
- Heights can be kept in the stylesheet, as a design system keeps its colours: `data-depth="var(--raise-card)"`, and the same for `data-depth-hover`, `data-depth-press`, `data-bevel` and `data-texture`. A class, a theme or a media query that changes the variable changes the height. The value is a plain number of px (`--raise-card: 12`), not a `calc()`.
- Colours, the page's and the lights', can be in any notation the browser reads: `#ff4fa0`, `hotpink`, `hsl()`, `oklch()`, `color-mix()`. In an attribute also `var(--brand)` and `currentColor`, which follow the page's theme (`data-light`, `data-emission`, `<penumbra-light color>`); not in lights given in JavaScript. A theme switched by a class or an attribute of `<html>` or `<body>` is noticed; with `theme: "page"` the lights follow it.
- What fades is as faint in its shadow and its light (`opacity`, its own or that of anything it is in), and what moves by a CSS transition, a CSS animation or `element.animate()` takes both along, frame by frame while it runs. One that never ends is followed only near the screen; there it keeps the page drawing.
- View transitions (`document.startViewTransition()`, or between pages): the lighting fades with the page, and an element with a `view-transition-name` has its shadow and its light on the way to its new place.
- Sections with `content-visibility: auto` are lit as they come near, and not laid out before.
- Web components are lit as the box they draw in their shadow root, and `data-depth` works in there ([frameworks](frameworks.md#web-components-and-design-systems)).
- CSS `zoom`, on `<html>` or anything in it, and pages read right to left need nothing.
- Pinch-zoom needs nothing: the overlay is fixed to the layout viewport, which the browser magnifies together with the page, so shadows stay on their elements (drawn at the unzoomed resolution, so a little soft when zoomed in).
- Elements inside an ancestor with `overflow` other than `visible` (`hidden`, `clip`, `auto`, `scroll`) are cut to what it shows: content scrolled out of a scroll box, or hidden by an `overflow: hidden` parent, casts no shadow. Elements inside scroll boxes are re-read when the box scrolls. What is partly hidden is lit as if it went on under the edge: no bevel along the cut, and no shadow past it, on the page or on a card beside the box. The same goes for what is on a card with a `clip-path` or `mask`.
- Many elements: 1200 lit elements each get a shadow. A full rescan (after lit elements are added, removed or restyled) reads about 10 ms of layout at that size; scrolling and idle frames read nothing.
- Heights come from `data-depth`, and what is painted on top is on top: where a lit element is painted over one that is as high or higher (a row of faces, a fan of cards, a `z-index`), it stands 1 to 3 px over that, with all that is on it. With WebGPU; without, the browser puts the shadows in that order itself.
- Content inside an `<iframe>` isn't lit by the parent page's scene: create a scene inside the frame (the presets gallery does this).

The engine never changes layout, hit-testing, focus order or the accessibility tree. With WebGPU it draws on a `pointer-events: none`, `aria-hidden` canvas over the page. The canvas scrolls with the page (it sits in a `div[data-penumbra-overlay-anchor]` as large as the document, after `<body>`, with `overflow: hidden`, so it never makes the page longer) and on touch screens reaches 48 px above and below the viewport, so while a phone scrolls the page ahead of the next frame the shadows stay on their elements; each drawn frame moves it to the current scroll. What is fixed to the screen, or stuck to it, is drawn on a second canvas (`canvas[data-penumbra-fixed]`), itself fixed. With a custom `parent`, or in worker mode, it is a plain fixed canvas over the viewport. Without WebGPU, the CSS fallback adds zero-specificity `box-shadow`s, so your own `box-shadow` always wins. Besides each element's shadows, the fallback lights the edge facing each sun and lamp with a faint inset highlight (its rim light; most visible on dark surfaces).

## `preload(): void`

Asks for the renderer's code and the GPU before there is a scene. Call it at the top of an app that creates its scene later, after mounting or after its data has arrived; `createScene` then finds the code already there. It loads the WebGPU renderer, or the CSS fallback in a browser without WebGPU, and does nothing on a server. A scene created right away doesn't need it, nor does one with `renderer: "css"` or `worker: true`, which use other code.

```ts
import { preload } from "penumbra-light";
preload();
```

## `createScene(options?): Scene`

Returns at once. The renderer starts asynchronously, and every setting made before then is applied when it does.

| Option | Type | Default | |
|---|---|---|---|
| `root` | `Element` | `document.body` | Lit elements are the `[data-depth]` descendants of this root. |
| `lights` | `LightInput[]` | theme's sun + sky | The lights (see below). 8 are drawn at once (`MAX_LIGHTS`), counting `data-light` and `data-backlight` elements after these. With more, those whose light reaches the screen are, so a long page can have a lit sign in every section; give such lamps a `radius`. If more than 8 reach it together, the last are left out, with one console warning per scene saying how many. |
| `preset` | `PresetName` | — | A tuned light rig: `"studio"`, `"desk-lamp"`, `"sunset"`, `"neon-night"`, `"overcast"`, `"gallery"` ([image](images/roadmap/5.1-presets.png)) or `"aurora"`, a live gradient behind a page ([image](images/roadmap/95.3-aurora.png)). Used when no `lights` are given; neon-night also picks the dark theme unless `theme` is set. `presetLights(name, view)` returns the rig's lights, and `PRESET_NAMES` lists them. |
| `light` | `Partial<DirectionalLight>` | — | Shorthand: tweak the theme's sun. Ignored when `lights` is given. |
| `theme` | `"light" \| "dark" \| "auto" \| "page"` | `"light"` | Which default light rig to use; `"auto"` follows `prefers-color-scheme`, `"page"` what the page shows: dark while its background is, whatever switches it (a class on `<html>`, an attribute, the system). On `"dark"`, raised surfaces are lifted (lighter with height), since a shadow on a near-black page can barely darken it. |
| `quality` | `"low" \| "medium" \| "high" \| "auto"` | `"auto"` | Lighting resolution: ¼, ½ or full. `"auto"` starts at ½, then picks the highest resolution whose measured GPU frame time stays under 4 ms (see below). |
| `bounce` | `false \| { strength?, reach? }` | `{ strength: 1, reach: 512 }` | Bounce light from emissive elements. |
| `night` | `number` 0–1 | `0` | How dark the room is away from the lights. 0 is day (lights cast shadows on a lit page); 1 is night: the page is lit only by its positioned lights (point, cursor, spot, area, tube), each a pool that falls off by the inverse-square law, and falls to near-black outside them. Directional lights (moonlight) light it evenly by their colour × `intensity` (the theme's default sun sets with night: its strength and intensity × (1 − `night`); a sun you pass in `lights` stays as given, so give it the moon's intensity), and sky (ambient) lights fill it by their `strength`, in their `color` (0.3 keeps muted text at 3:1 in the darkest parts; a warm fill reads as a lamp-lit room's bounced light), both where nothing blocks them. On a dark page (dark theme) the lights also add their light on top, in their colour, so a screen's glow, a lamp or the moon brighten it where they reach. As the eye does in a dim room, the darkest parts lose some colour and turn faintly blue (the Purkinje shift), while the lamps' pools keep theirs. Each lamp's pool also lights the room around it a little (light bounced off the lit floor, in the page's colour × the lamp's), so the dark near a lamp is never as dark as far from it. Without WebGPU, the CSS fallback darkens the page with one fixed layer over it (`html::after`, no pointer events, as dark as `night` less what the sky and moonlight fill), with a soft pool cut out around each point, spot, area, tube and cursor light; it has no shadows in the pools or bluer dark, and overhead and edge bars cut no pool. |
| `time` | `number \| string \| [from, to]` | — | The time of day the page's sun is at (the theme's sun, or your first directional light): hours (`17.5`) or `"17:30"`, `"now"` for the visitor's own clock, or two of them, `["6:30", "21:30"]` or `"6:30 21:30"`: the first at the top of the page and the second at its end, so that a day passes as it is read. The sun is down at 18:00 and up at 6:00, with a faint moon between; `night` is then how dark it gets once it is down. Under reduced motion the sun stands at the middle of the hours given. |
| `grounded` | `boolean` | `false` | Elements are solid blocks standing on the surface below them, not plates floating at their height. A block's shadow starts at its base, sharp, and grows softer toward its far end (contact hardening), so long shadows from a low sun or lamp stay attached and look real. A few more shadow evaluations per pixel while on. WebGPU only. |
| `floor` | `{ gloss?: number, texture?: string }` | `{ gloss: 0 }` | The page as a surface. `texture` gives it a grain, as `data-texture` gives an element one (`"linen"`, `"fine plaster"`…): a cloth or a wall under everything else; text that lies straight on it should be large or few.  `gloss` (0–1) makes it a polished desk or a wet street: raised elements show a faint mirror image just below their outline, in their own colour, blurred and fainter the higher they stand (a white card on a white page leaves none, as in life); a text- or alpha-shaped element (`data-depth-shape`) mirrors its letters or shape, not its box. Lamps and other positioned lights leave a soft bright patch in their colour, their own mirror image, 0.75 × their height below where they hang, broader the higher and larger they are. Its shader loads on first use; nothing at 0. Without WebGPU, the CSS fallback draws each element's reflection as one more box-shadow in its background colour (no lamp patches; an element with no background reflects nothing). |
| `renderer` | `"auto" \| "webgpu" \| "css"` | `"auto"` | `"auto"`: WebGPU, else the CSS fallback; also if the GPU device is lost later (a driver reset or GPU process crash): the canvas goes, the fallback takes over with the same lights, theme, night and other settings, and `mode` becomes `"css"`. `"webgpu"` never falls back (`mode` becomes `"none"`); `"css"` always uses the fallback. |
| `zIndex` | `number` | `2147483647` | The lighting's stacking level (CSS z-index), above everything by default. Lower it to keep your own chrome above the light: a sticky header or floating toolbar with a higher z-index is drawn over the lighting, unlit. (A lit one keeps its shadow through a scroll too: it is drawn on a canvas of its own, fixed to the screen; see [scrolling](scrolling.md).) |
| `fadeIn` | `number \| false` | `120` | Fade the lighting in when it first appears, ms; `false` (or 0) shows it at once. WebGPU draws its first lit frame a moment after the page (it compiles its shaders off the page's thread first): the fade makes that read as intended. Off under `prefers-reduced-motion`; the CSS fallback has no delay and doesn't fade. On `<penumbra-scene>`: `fade-in="0"`. `--penumbra-fade` on `:root` changes the default. For shadows before that moment, see `penumbra-light/first` below. |
| `worker` | `boolean` | `false` | Run the GPU work in a worker (OffscreenCanvas). Falls back to the main thread where unsupported, and where a strict CSP without `worker-src blob:` stops the worker from starting. See [ADR 0007](decisions/0007-opt-in-worker-rendering.md). |
| `slabs` | `Slab[]` | — | Manual mode: light these rectangles instead of the DOM (WebGPU only). |
| `maxDpr` | `number` | `2` | Cap on the canvas's device-pixel ratio. |
| `parent` | `HTMLElement` | `document.body` | Where the canvas is mounted. |
| `clearColor` | `GPUColorDict` | transparent | Premultiplied canvas tint, for debugging. |
| `onFrameStats` | `(stats: FrameStats) => void` | — | Called after every frame (WebGPU only). |

### `Scene`

| Member | |
|---|---|
| `mode` | `"starting"`, then `"webgpu"`, `"css"` or `"none"` (`renderer: "webgpu"` without WebGPU, or destroyed). A `"webgpu"` scene whose GPU device is lost (not by `destroy()`) switches to `"css"`, keeping its settings (`"none"` with `renderer: "webgpu"`); `ready` has already resolved by then. |
| `ready` | `Promise<SceneMode>`: resolves once the renderer runs and, with WebGPU, its shaders for the lights and options set have compiled (off the page's thread). |
| `settled()` | `Promise<void>`: resolves once everything set so far can be drawn, including what the page's elements need (after a frame has read them). WebGPU compiles a newly needed effect (night, haze, glass…) in the background, so it shows a moment after the change; await this before a screenshot. Resolves at once without WebGPU. |
| `setLights(lights, { duration }?)` / `lights` | Replace all lights / the lights in effect. With `duration` (ms), ease from the lights shown to the new ones: lights paired by position and of one type move (positions, angles, colours, strengths in between: a lamp slides, a sun turns, a colour shifts), others fade out as the new ones fade in. Instant under reduced motion and in the CSS fallback. A change during a fade starts from where it is. |
| `setPreset(name, { duration? })` | Replace the lights with a preset rig (and its theme, unless the app chose one); with `duration` (ms), ease there, as `setLights` does. |
| `setLight(partial)` / `light` | Update the first directional light / read it. |
| `setTime(time)` | Change the time of day (`time` above); `null` leaves the sun where it is. |
| `setTheme(theme)` / `theme` | Change the theme / the theme in effect (`"auto"` and `"page"` resolved). |
| `setQuality(quality)` | Change the lighting resolution. |
| `setBounce(false \| { strength?, reach? })` | Change the bounce light. |
| `setNight(n, { duration }?)` | Change how dark the room is away from the lights (see `night`); with `duration` (ms), ease there, as `setLights` does: dusk falling over a page. |
| `setGrounded(b)` | Elements as solid blocks or floating plates (see `grounded`). |
| `setFloor({ gloss, texture })` | Change the page's surface (see `floor`). |
| `setSlabs(slabs)` | Manual mode: replace all slabs. |
| `refresh()` | Re-scan the whole DOM next frame, for changes no observer can see: rules added with `insertRule`, or sibling and `:has()` selectors restyling lit elements outside the changed subtree (a change re-reads only its own subtree). Also draws the letters of `data-depth-shape="text"` elements again. |
| `stats()` | `{ frames, skippedFrames, slabs, quality, level, lightingSize, effectsOff, drawInterval, lastFrame, gpu }`; `level` is the resolution in use (what `"auto"` chose); `gpu` holds pass times in ms where the browser supports timestamp queries (`binMs`, `bounceMs`, `hazeMs`, `shadeMs`, `compositeMs`, `totalMs`). With the CSS fallback, `lastFrame` is its last repaint (on scroll, a cursor move or a light change), its main-thread ms in `cpuMs`. |
| `gpu` | `{ device, format, canvas }` with WebGPU on the main thread, else `null` (also with `worker`). |
| `destroy()` | Remove the canvas or stylesheet and stop all work. Safe to call at any time. |

## Lights

Every field is optional; the defaults are `DEFAULT_LIGHT`, `DEFAULT_POINT_LIGHT`, `DEFAULT_CURSOR_LIGHT`, `DEFAULT_OVERHEAD_LIGHT`, `DEFAULT_EDGE_LIGHT`, `DEFAULT_AREA_LIGHT`, `DEFAULT_SPOT_LIGHT`, `DEFAULT_TUBE_LIGHT` and `DEFAULT_AMBIENT_LIGHT`.

| Type | Fields (defaults) |
|---|---|
| `directional` (a sun) | `angle` 135 (CSS degrees shadows fall toward, 0 = up), `elevation` 40, `softness` 0.6; `parallax` 0..1 (default 0) adds perspective: the sun becomes a light at a finite height over the viewport's centre, so shadows fan out from it and turn as elements scroll past (WebGPU only) |
| `point` (a lamp) | `x`, `y` (document px), `height` 400, `size` 160 (bigger = softer), `radius` 0 (reach; 0 = unlimited). By day a lamp lights a pool: the page under it keeps its colour and the page away from it (or in its shadow) dims by up to 7 % × `intensity`, grey, so the lamp reads as a local light even beside a sun. On a dark page (dark theme), where dimming shows nothing, its light is added to the page where it lands instead (up to 8 %, in its colour, on the night's exposure curve; not over raised elements, whose labels keep their contrast), so a lamp's pool, a spotlight's cone and the cursor's circle read there too. The pool spans `radius` when set, else it falls with height as a real bulb's does (half as bright at 0.77 × `height` away). Spot, area, tube, beam, overhead, edge and cursor lights do the same (not a sun with `parallax`, nor element lights) |
| `cursor` | a point light at the pointer: `height` 300, `size` 100, `radius` 500. Fades in over 0.3 s when the pointer arrives and out when it leaves; by day its pool is brighter than the page around it, like a lamp's. At `night`, until the pointer arrives (and on touch screens, where it never hovers), it rests at the viewport's centre, as strong as the night is dark, so a page lit only by it is never black; a follow-spot (`target: "cursor"`) aims there too. By day nothing rests. Off under `prefers-reduced-motion`. |
| `overhead` (a ceiling bar) | a bar of light as wide as the screen, `offset` 0 px above the viewport's top edge and fixed to it: `height` 500, `size` 120, `radius` 1400 (how far down the page it reaches). Shadows fall straight down and lengthen further down the page. |
| `edge` (a window) | a bar of light along one edge of the viewport, fixed to it: `side` `"left"` (or `"right"`, `"top"`, `"bottom"`), `offset` 0, `height` 160 (low, so light grazes the page), `size` 120, `radius` 1600. Shadows stretch far away from that edge and soften as they go. |
| `area` (a softbox) | a rectangle of light in the document: `x`, `y` (its centre), `width` 320, `depth` 160, `angle` 0 (degrees), `height` 300, `size` 0 (auto: (width + depth) / 4), `strength` 0.45. Shadows are crisp where an element is low and soften with its height (contact-hardening). With `haze`, its shafts are soft-edged. |
| `spot` (a spotlight) | a lamp at `x`, `y` (document px), `height` 400, aimed at `target` (`{ x, y }` on the page, or `"cursor"` for a follow-spot that turns to follow the pointer and keeps its aim when it leaves (under reduced motion it points straight down instead); default straight below): it lights a cone of half-angle `cone` 25° and leaves the rest of the page in its shadow, a pool of light. The pool's edge fades over the outer `feather` 0.3 of the cone; `size` 6 keeps shadows inside it hard. `strength` 0.5 is how dark the page outside the pool goes. |
| `beam` (light from an opening) | light that leaves an opening at `x`, `y` (its middle, document px) and spreads along the page, as from a lamp's shade or a door left ajar. `angle` 180 is where it goes (CSS degrees: 0 up, 90 right, 180 down), `opening` 120 the opening's width, `spread` 50 the angle between the light's two edges (0 = a straight beam, up to 170), `radius` 700 how far it reaches (0 = no end), `feather` 0.3 (0–1) how soft its edges get with distance (they are always sharp at the opening). Brightest at the opening, a quarter of that half way along, nothing at the end; behind the opening nothing is lit. `height` 120 and `size` 12 are the shadows': elements in the beam cast them away from the opening, longer further along it and for a lower light. `strength` 0.35 is how dark the page beside the beam goes. On a dark page give it some `haze` to see the light itself. A `spot` is the other kind: it shines down onto the page and draws an oval pool. |
| `tube` (neon) | a tube of light from (`x1`, `y1`) to (`x2`, `y2`) in the document (default 200 px long), `height` 120, `size` 8, `radius` 600, `color` `#ff4fd8`. Each point is lit from the tube's nearest point: shadows fall straight away from it on either side, and its colour tints the page around it. |
| `ambient` (sky) | `spread` 1: contact shadows whose blur grows with height. `lift` (0..1): how much lighter raised surfaces come out, more the higher they are; default from the theme (dark 1, light 0), also for your own `lights`. `gradient` (0..1, default 0): a sky brighter toward the top of the screen, as in a room lit from above; its shadows slide down (0.3 px per px of height at 1, also in the CSS fallback) and the bottom bevels of raised elements are shaded |

**Lights that belong to elements:** a `point`, `spot`, `area`, `tube` or `beam` light takes `at`, a CSS selector (its first match) or an element. It then hangs from that element: `x` and `y` are px from its middle (default 0), or from the middle of one of its edges with `from: "bottom"` (`"top"`, `"left"`, `"right"`). It moves with the element through a reflow, a resize, a scroll or a CSS transition, a frame behind at most. A `spot` or a `beam` can also take an element as its `target` and turns to face it. While the element isn't on the page the light is out. Any element will do: it needs no `data-depth`.

```ts
scene.setLights([
  { type: "beam", at: "#lamp", from: "bottom", opening: 120, spread: 60, haze: 0.3 },
  { type: "spot", x: 600, y: 0, target: "#step-1" },
  { type: "ambient", strength: 0.3 },
]);
// Later: the spotlight swings to the next step.
scene.setLights([/* … */ { type: "spot", x: 600, y: 0, target: "#step-2" }], { duration: 600 });
```

The selector may be one whose match changes by itself: `at: ":focus-visible"` puts a lamp on whatever the keyboard is on, `target: "li:hover"` points a spotlight at the row under the pointer, `at: "input:checked + label"` marks the choice. `follow: 300` lets the light take that many ms to go there, and fade out where it was when nothing matches (at once under `prefers-reduced-motion`, and without WebGPU). It is a light, not a focus ring: keep the page's own `:focus-visible` style.

Elements are measured when something could have moved them, never while the page holds still. Two things aren't seen: a change of `top` or `left` made in a stylesheet by script, and an element drawn elsewhere by a shader or a canvas; call `setLights` again after those.

**Beam shapes:** a `beam` takes a `shape`, with all the same settings:

| `shape` | |
|---|---|
| `"cone"` (default) | From an opening, spreading. `"straight"`, `"fan"` and `"ray"` are the same light with other defaults (`spread` 0; `opening` 40 and `spread` 130; `opening` 14 and `spread` 3). |
| `"half"` | A half circle, `opening` 320 wide, its flat side on the opening. `length` (default half the opening) stretches it along the light. |
| `"ring"` | `opening` 320 across, centred on `x`, `y`; `thickness` defaults to an eighth of that. `length` makes it an oval. |
| `"rect"` | A rounded rectangle, `opening` 320 × `length` 200, centred on `x`, `y`; `corner` 16. |
| `outline` | A shape of your own instead: an SVG path (`"M0 0L20 0L10 30Z"`; its first closed shape) or a list of `[x, y]` points. Centred on `x`, `y`, drawn as if the light went down (`angle` 180), and scaled to `opening` px wide if you set it. Up to 64 points are kept; a page has room for about two outlines as detailed as that, or many simple ones. |

`angle` turns them all, and `spread` widens them further along the light (a rectangle becomes the patch a window throws on a floor). The half circle, ring, rectangle and outline are evenly bright (`radius` 0) unless you set a `radius`. The ring, rectangle and outline are lit from above their middle (`height` 400), so elements in them cast shadows away from there.

```ts
scene.setLights([
  { type: "beam", shape: "ring", x: 400, y: 300, opening: 260, temperature: 3000 },
  { type: "beam", outline: "M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z", x: 900, y: 300, opening: 320 },
]);
```

Every setting can change while the page runs: call `setLights` again, with a `duration` to ease there. A beam turns into another beam of its shape (the cone, straight, fan and ray count as one; two lists of points with as many points too) and fades into one of a different shape. To try settings, open the light lab (`/lab.html?light=beam&panel=1` on the dev server): a slider for each, a shape picker and the code to copy.

**Coloured lights mix:** coloured lights' tints add up as light does, so red, green and blue lamps together light the page white. Give each its complement as `shadowColor` (red `#ff2a2a` with `#00ffff`, and so on) and every shadow loses only its own light's colour: where one light is blocked the other two show (cyan, magenta, yellow), where two are blocked the third (the lab's "Red, green and blue lamps").

**Two colours:** a `tube`, an `area` or a `beam` takes `colorEnd`: from `color` at its first end (a tube's `x1`, `y1`; an area's left side; a beam's opening, or the near side of a ring, rectangle or outline) it goes over into that at the other. The page around it, its glare, its haze and the highlights it draws all follow. Without WebGPU the light has the one colour between the two.

```ts
scene.setLights([
  { type: "tube", x1: 200, y1: 90, x2: 900, y2: 90, color: "#ff3fa4", colorEnd: "#2f7bff", glare: 0.8 },
]);
```

**A light that runs:** a `tube` takes `chase`: its light runs from the first end to the second and round again, that many seconds a run, a bright head with a tail behind it, on the page and in the glare, as on an LED strip or a marquee. For something that is loading, or a line under a header; one on a page. It redraws 30 times a second while it runs. Lit all along under `prefers-reduced-motion` and without WebGPU.

**Patterns:** any light but a sky light takes `pattern: { shape, outline, open, size, distance, angle, motion }`: it shines through something on its way to the page. `shape` is `"window"` (panes crossed by the frame's bars), `"blinds"` (slats of light), `"leaves"` (dappled light through a canopy) or `"water"` (the net of light off a pool). Instead of a `shape`, give it an `outline`: a screen with a hole of that form in each cell, as an SVG path (its first closed shape, at most 32 points of it) or a list of `[x, y]` points. The fewer points the cheaper: a star costs about what the leaves do, a round hole a third more. `open` (0..1) is how much is open: of the area of a window (default 0.86) or blinds (0.44), or how wide the holes of an `outline` are in their cells (0.7). `size` is one cell in px (a pane, a slat, a gap in the leaves, a ripple, a hole with what is round it; defaults 160, 28, 70, 90, 80), `distance` how far above the page the pattern hangs (default 300 px, or as much nearer as this light needs to leave it visible: under a wide, soft sun a pattern far up is an even grey), `angle` turns it (degrees), and `motion` (0..1) makes leaves sway and water ripple. The pattern lands where the light's rays do: a sun throws it along its shadows, a lamp magnifies it, and it blurs with distance like any shadow (by the sun's `softness` or the lamp's `size`); raised elements catch it offset. Its dark parts are the light's shadow, in its shadow colour, filled by the other lights; at `night` only its open parts light the room. Motion holds still under `prefers-reduced-motion`. Without WebGPU it is a layer over the page: cards catch it where the page under them does, nothing moves, and a tube, a beam and the cursor have none. Pages without a pattern run none of its code.

```ts
// Diamonds of light, and thin slits.
{ type: "directional", angle: 120, elevation: 45, softness: 0.01,
  pattern: { outline: "M10 0L20 10L10 20L0 10Z", size: 60, distance: 120 } }
{ type: "point", x: 600, y: 200, height: 300, size: 8, pattern: { shape: "blinds", open: 0.15, size: 48 } }
```

**Flicker and pulse:** every light also takes `flicker` (0..1: a candle's irregular waver of brightness and shadow, a few times a second; a flickering point or spot light's position also trembles by up to 3 px, so its shadows dance) and `pulse` (0..1: a slow breathing down by that share and back, once per `pulsePeriod` seconds, default 2, like a neon sign). While any light animates, the scene re-sends it up to 30 times a second (WebGPU only); otherwise nothing runs. Under `prefers-reduced-motion` they hold still at full brightness.

**Drift:** a light with a place takes `drift`: it wanders round that by up to so many px, over about half a minute, and the shadows with it. For a large, soft light with a high `radius`. It stays put under `prefers-reduced-motion` and without WebGPU.

**Live colours:** every light takes `colors`: it goes through them round and round, `"rainbow"` or CSS colours with commas between (`"#ff4fd8, #7a5cff, #2fb8ff"`), once in `colorsPeriod` seconds (default 12, at least 1, so that nothing flashes). A `tube`, an `area` panel and a `beam` carry them from one end to the other: a live gradient, on the page, on the cards and in the glare. Slow is better: over 10 s reads as alive, under 4 s as a disco. Under `prefers-reduced-motion` the light keeps to its `color`, so give it one. As an attribute: `<penumbra-light type="tube" colors="rainbow" colors-period="16">`.

**Coming on:** every light takes `startUp`: how it comes on when it is added, or was out. `"fade"` eases in (0.8 s), `"bulb"` warms up as a filament does, from ember red (0.9 s), and `"neon"` strikes twice before it holds (1 s). `delay` (ms) makes it wait first, so several come on one after another. Sending the same lights again, moved or in another colour, starts nothing over. On page load they wait for the lighting's own fade-in. No start-up flashes more than three times in a second, the limit in WCAG 2.3.1; keep it so when you give several neon lights delays close together. At once under `prefers-reduced-motion` and without WebGPU.

```ts
scene.setLights([
  { type: "tube", at: "#sign", x1: -120, x2: 120, y1: 0, y2: 0, startUp: "neon", glare: 0.6 },
  { type: "point", at: "#lamp", startUp: "bulb", delay: 700 },
]);
```

**Waiting to be seen:** `when: "view"` on a light that belongs to an element (`at`, or `target`) leaves it out until half of that element is on screen (or it fills half of the screen), then brings it on, with its `startUp` if it has one. It stays on after that. The light still counts toward the eight.

**Following the reading:** `along: "scroll"` on a light with an `at` makes it run down that element as the page is read: it hangs level with the middle of the screen, between the element's top and its end. On the line of a timeline or the edge of an article, `from: "left"`. The lighting is then drawn again on every frame of a scroll, where it otherwise only moves with the page, so keep it to one light. In the CSS fallback too.

```html
<ol class="timeline">
  <penumbra-light from="left" along="scroll" size="16" glare="0.5" color="#ffb46b" radius="320"></penumbra-light>
</ol>
```

**Time of day:** `sunAt(time)` returns the sun's `angle`, `elevation`, `color`, `strength`, `intensity` and `softness` for a time: hours since midnight (`17.5`), `"HH:MM"` or a `Date` (local time). Use it as `scene.setLight(sunAt("18:30"))` or `{ type: "directional", ...sunAt(9) }`. The sun rises at 6:00 on the left of the screen (shadows fall right), is highest (65°) and white at noon (shadows fall down), and sets at 18:00 on the right (shadows fall left). Low suns are warm (dawn a little pinker, dusk more orange) with longer, softer, fainter shadows. At night a faint, cool moon stands in. A simple model of a day, not an astronomical one.

Any light also takes `temperature` in kelvin instead of a `color`, as lighting people give it: 1800 a candle, 2700 a household bulb, 4000 a cool-white tube, 5500 midday sun, 6500 overcast daylight (white), 10000 blue sky (it wins over a `color` given too; see `kelvinColor`).

All lights also take `strength` (how dark the light's full shadow is when it is the only light, 0–1), `intensity` (highlight brightness) and `color` (CSS hex or `rgb()`). A coloured light tints its highlights and the ground it lights (warm under a warm lamp, more where it is brighter; its shadows stay neutral). The tint grows with `intensity` and the colour's saturation; white lights add none. Without WebGPU, the CSS fallback draws coloured light too: one fixed layer over the page (`[data-penumbra-tint]`, no pointer events, hidden from assistive technology) with each coloured lamp's pool (point, spot, area, tube, cursor, overhead and edge lights) painted in its hue, and a coloured sun's tint spread evenly over the whole page, as strong as on the GPU and capped the same way. The shadows that coloured lights cast stay neutral there too: the layer's mask leaves out each raised element's shadow, softened like the shadow itself and rounded like its caster (up to 48 of them; a tube's, panel's or bar's shadow is cut as its bounding box). Two differences: where a shadow is cut, every lamp's tint is cut, not only the blocked lamp's, and overlapping lamps of different colours mix over each other rather than adding up. `shadowColor` is the colour the light's shadows go toward (a full shadow multiplies the page by it, ×`strength`); default: under a coloured sky (an `ambient` light with a `color`), the sky's colour, as outdoors where shade is lit by the sky alone (a blue evening sky with an orange sun gives warm light and cool shade); otherwise from the theme: a faint navy `#0a1226` on light pages, black on dark ones. Under `prefers-contrast: more`, shadows and highlights are halved. On paper (`@media print`) and in forced colours (Windows' high contrast) there is no lighting: the page is shown as it is.

**Page colour.** The engine reads the page's background colour (the body's, else the root's, else white) to make coloured shadows exact on it. On dark pages shadows are capped (they keep at least 70% of the colour beneath on near-black pages), so light text in them stays readable; height shows through the sky lift instead.

**How lights combine.** Direct lights (sun, lamps, cursor) share the page's light: a shadow from one is partly filled by the others, and where several are blocked the page darkens toward, never to, black (each light weighs `strength / (1 − strength)`; a point keeps `1 − Σ w·(1 − visible) / (1 + Σ w)`). One light alone darkens its full shadow to exactly `1 − strength`. Contact shadows (ambient lights) multiply on top, so elements stay grounded under any sun. Highlights from several lights roll off smoothly toward white instead of clipping.

Directional, point, cursor, overhead, edge, area, spot, tube and beam lights also take `haze` (0–1, default 0): hazy air that makes the light visible, with dark shafts behind raised elements ("god rays"). Costs one extra march per pixel while any light has it; pages without haze pay nothing. See [ADR 0008](decisions/0008-haze-and-tinted-glass.md). A hazy light also takes `dust` (0–1, default 0): motes drifting slowly through its beam, lit only where the beam reaches them and only as brightly as its air, so they show best in a dim room; one dust field serves the page (the most `dust` of any hazy light), and under reduced motion the motes hang still.

Positioned lights (point, cursor, spot, area, tube, beam, overhead, edge) also take:
- `glare` (0–1, default 0): the light glows where it hangs, as a lamp does in a photo: a small core, nearly white because it overexposes, in a wide, faint halo of the light's colour that deepens as it fades. In proportion to `intensity` (up to 1). The core is half the light's `size` across its middle (at least 6 px). `glareSize` is how far the halo spreads, in px: there it is down to a third (default 40 + 5 × the core). `glareFalloff` (0.5–8, default 3) is how fast it fades beyond: 1 lingers across the page, 6 stays close. Light text in the halo keeps 4.5:1 on a dark page; keep text out of the core. A tube, a panel's edge and a beam's opening glow along their length. It adds light, so it shows on dark pages and at night. Pages without glare pay nothing.
- `warmth` (0–1, default 0): its colour deepens toward amber as it fades, near-white at the lamp, orange, then red-brown at the edge of its pool, like dim incandescent light. Shows in night rooms and in glare.

Glass and frosted elements with a coloured background cast coloured shadows (stained glass): the light through them takes their hue. Grey or near-grey glass stays neutral.

## Renderers compared

| | WebGPU | CSS fallback |
|---|---|---|
| Sun and sky shadows | ✓ on the real surface below | ✓ relative to the element's own depth |
| Lamps, cursor, area, spot and tube lights | ✓ | ✓ a shadow per element, pointing away from the lamp, only where its light is (a spot's cone, the reach of the cursor over a wide card) and as dark as the other lights leave it; measured on layout changes, so a cursor move costs no layout read |
| Beams, in any shape | ✓ | ✓ the same shapes, their light worked out on a coarse grid by the function the shader is checked against and drawn as a picture in the layers below (within 10 % of the same size; edges at least a few px soft). No glare or pattern of its own. Each element casts one shadow, away from the opening. The code for it loads with the page's first beam |
| Overhead and edge lights | ✓ | ✓ per element, cast from the bar's nearest point; repainted as the page scrolls (the bars are fixed to the viewport) |
| A lamp's pool by day | ✓ the page away from each positioned light (or in its shadow) dims by up to 7 % | ✓ the same dim, from one fixed grey layer (`html::before`, no pointer events) with each light's pool cut out of it: circles for lamps and the cursor, the ellipse of its cone for a spotlight (the page beside it is in its shade, as with WebGPU), ellipses for panels and tubes, gradients from the bars; shadows don't cut the pool; repainted as the page scrolls. On a dark page the same layer adds the lights' colour instead (`mix-blend-mode: screen`, up to 8 %), with the raised elements on the page cut out (each in its own rounded shape, from its `border-radius`) |
| A light's glow (`glare`) | ✓ | ✓ for lamps, spotlights, tubes (along their length, in both colours) and the cursor: a mask over the light's colour, screened over the page |
| Live colours (`colors`, `data-light-colors`) | ✓ 30 times a second | ✓ 12 times a second, in the light on the page, the glow, the halos and a card's shine |
| Haze (`haze`) | ✓ with shafts behind what stands in it | ✓ for every light, by day and by night, with shafts behind what stands in it (drawn anew once nothing has moved for a moment; the cursor's at each move), without dust |
| Patterns (`pattern`) | ✓ on each surface, moving if asked | ✓ a still layer, for suns, lamps, spotlights, panels and bars, as dark in its gaps as with it, and on each card at the card's height (as on the page under them, if a header stays while the page scrolls) |
| What covers lit elements: menus, headers that stay, dialogs, toasts | ✓ kept clear | ✓ lit as the page is; a header by a lamp costs a scrolled frame about 7 ms of processor time where no graphics card helps |
| Rim highlights | ✓ | ✓ a line on the edge that faces the light, in its colour, as strong as the material's |
| Glass's bright edge, the glow along the edge of acrylic and velvet | ✓ | ✓ in inset shadows |
| Raised tops lighter than a dark page | ✓ | ✓ the same amount |
| Sheen | ✓ moving with the light | a still shine under lamps |
| Turned elements | ✓ | ✓ in the plane of the page, also while a CSS transition or animation turns them |
| Glass's pale shadows | ✓ | ✓ |
| Cut in (`data-depth` below 0) | ✓ boxes, letters and icons | ✓ boxes, by an inset shadow, letters and icons by an SVG filter; what stands in one casts its shadow over the rim too |
| Round edges (`data-bevel`) | ✓ boxes, letters and icons, with the material's highlight | ✓ boxes, by two inset shadows; letters and icons, by an SVG filter |
| Textures (`data-texture`, `floor: { texture }`) | ✓ lit at every point | ✓ a tile behind the content, lit for one direction at each element; not over a background image |
| Bounce light | ✓ tints neighbours, glow shadows | a coloured glow around the emitter, and on the edges of its neighbours that face it |
| Elements that are lights (`data-light`, `data-backlight`, `data-light-hover`) | ✓ | their own halo, in one colour or two, as wide as `data-glare` says, from the letters for a word and the outline for an icon; it comes on with `data-light-start`. They light what is around them as lamps do: the page in their colour, and their neighbours, which cast a shadow away from them (each from its three nearest). A backlight has its halo only. Beside a spotlight or a beam halos lie over the shade, and fill it |
| Main-thread cost | ~0.3 ms per changed frame, 0 when idle | 0 per frame; a rescan on DOM changes; with lamps, one box read per element on layout changes, and a string per element per cursor frame |
| Download (gzip) | 10 KB core + 20 KB, fetched only with WebGPU | 10 KB core + 20 KB, fetched only without WebGPU |

## React: `penumbra-light/react`

```tsx
import { Depth, DepthProvider } from "penumbra-light/react";

<DepthProvider theme="auto" lights={[{ type: "directional", angle: 135 }, { type: "cursor" }]}>
  <Depth z={8} material="gloss" className="card">
    <Depth as="button" z={4} material="emissive" emission="#7c5cff">Buy</Depth>
  </Depth>
</DepthProvider>
```

| Export | |
|---|---|
| `<DepthProvider {...SceneOptions}>` | Owns one scene while mounted. `lights`, `light`, `preset`, `theme`, `quality`, `bounce`, `night`, `grounded` and `floor` follow prop changes (compared by value, so inline arrays are fine). Other options are read at mount. |
| `<DepthProvider transition={ms}>` | Changes to `lights` and `night` ease over `ms` instead of switching at once (`setLights`/`setNight` with a duration; the first render is never eased). Default 0. |
| `<Depth z material? emission? animated? as?>` | Renders `as` (default `div`) with `data-depth`, `data-material`, `data-emission` and `data-depth-animated`. All other props go to the element. |
| `<Depth hover? press? bevel? texture? shape? light? backlight? lightHover? lightStart? lightSwitch? lightChase? lightColors?>` | The other depth attributes as props: `hover`/`press` (`data-depth-hover`, `data-depth-press`, heights while hovered or pressed), `shape` (`"box" \| "alpha" \| "text" \| "frame"`, `data-depth-shape`), `light` (`data-light`, the element shines: `true` in its own colour, or a colour string) and `backlight` (`data-backlight`; `true` for a bare attribute, a colour string for a tint). |
| `useScene()` | The nearest provider's `Scene`, or `null` (outside a provider, during server rendering, or before mount). |

The module is marked `"use client"`. Server rendering outputs plain markup, and the scene starts in the browser. React is an optional peer dependency (≥ 18.3). On React 18, `ref` isn't passed through `<Depth>`; React 19 passes it.

## Vue: `penumbra-light/vue`

```vue
<script setup>
import { Depth, DepthProvider } from "penumbra-light/vue";
</script>

<template>
  <DepthProvider theme="auto" :lights="[{ type: 'directional', angle: 135 }, { type: 'cursor' }]">
    <Depth :z="8" material="gloss" class="card">
      <Depth as="button" :z="4" :hover="12" :press="2" material="emissive" emission="#7c5cff">Buy</Depth>
    </Depth>
  </DepthProvider>
</template>
```

| Export | |
|---|---|
| `<DepthProvider v-bind="SceneOptions">` | Owns one scene while mounted. `lights`, `light`, `preset`, `theme`, `quality`, `bounce`, `night`, `grounded` and `floor` follow prop changes (compared by value, so inline arrays are fine). Other options are read at mount. Renders no element of its own. |
| `<DepthProvider :transition="ms">` | Changes to `lights` and `night` ease over `ms` instead of switching at once (`setLights`/`setNight` with a duration; the first render is never eased). Default 0. |
| `<Depth :z material? emission? animated? hover? press? bevel? texture? shape? light? backlight? lightHover? lightStart? lightSwitch? lightChase? lightColors? as?>` | Renders `as` (default `div`, or a component) with its default slot and `data-depth`, `data-material`, `data-emission`, `data-depth-animated`, `data-depth-hover`, `data-depth-press`, `data-depth-shape`, `data-light` and `data-backlight`. `light` and `backlight` take a colour, or are set bare (`<Depth light>`) for the element's own colour. Other attributes and listeners fall through to the element. |
| `useScene()` | A ref to the nearest provider's `Scene`: `null` outside a provider, during server rendering and before mount. Watch it to act once the scene exists. |

The scene is created in `onMounted`, so server rendering (Nuxt) outputs plain markup and the scene starts in the browser. Written with `h`, so no SFC compiler is needed to use it. Vue is an optional peer dependency (≥ 3.3).

## Custom element: `penumbra-light/element`

No framework needed: importing the module defines `<penumbra-scene>`, which owns one scene for the `[data-depth]` elements inside it.

```html
<script type="module">
  import "penumbra-light/element";
</script>

<penumbra-scene theme="dark" quality="medium" night="0.3" gloss="0.4" transition="800">
  <div class="card" data-depth="8">…</div>
</penumbra-scene>
```

| Attribute / property | |
|---|---|
| `theme` | `"light"`, `"dark"`, `"auto"` or `"page"` (`setTheme`). Removed: `"light"`. |
| `quality` | `"low"`, `"medium"`, `"high"` or `"auto"` (`setQuality`). Removed: `"auto"`. |
| `night` | 0 to 1 (`setNight`); a bare `night` is 1. Removed: 0. Eased over `transition`. |
| `time` | `"17:30"`, `"now"`, or `"6:30 21:30"` for a day that passes with the scroll (`setTime`). |
| `night-switch` | A selector for the page's own switch of the room's light, as on `<penumbra-light switch>`: day while it is on, `night` (1 if not given) while it is off, in between for a slider. |
| `preset` | A preset name (`setPreset`), eased over `transition`. Removing it keeps the preset's lights. |
| `gloss` | The page's gloss, 0 to 1 (`setFloor({ gloss })`). Removed: 0. |
| `texture` | The page's own grain (`setFloor({ texture })`): `linen`, `fine plaster`… Removed: none. |
| `transition` | Ease `night`, `preset` and `lights` changes over this many ms. Default 0. Changing it alone changes nothing. |
| `css` | Read the lighting from the page's stylesheets as well (see "Lighting in the stylesheet" below). |
| `.lights` | An array of lights (`setLights`, eased over `transition`). Set before or after connection. |
| `.scene` | The live `Scene` while connected, else `null`: everything else (`stats()`, `refresh()`, `setGrounded()`…). |
| `define(tag?)` | Registers the element (default `"penumbra-scene"`) unless the name is taken. Importing calls it; safe to call again. |

The same import defines `<penumbra-light>`, a light in the markup. It hangs from the element it is in and goes when that goes; any scene whose root contains it has it, whether it comes from `createScene`, a framework or `<penumbra-scene>`:

```html
<script type="module">
  import "penumbra-light/element";
</script>

<div class="lamp">
  <penumbra-light type="beam" from="bottom" opening="120" spread="60" haze="0.3"></penumbra-light>
</div>
<penumbra-light type="point" at="#hero" glare="0.5" color="#ffb46b"></penumbra-light>
```

Its attributes are the light's fields, with dashes (`glare-size`, `shadow-color`), and `pattern` takes a pattern's name (`pattern-outline`, `pattern-open`, `pattern-size`, `pattern-distance`, `pattern-angle` and `pattern-motion` the rest of it). A spotlight's `target` is a selector, `cursor`, or a place on the page: `target="520 330"`. Without `type` it is a `point`. `at` hangs it from another element; directly in the body or a `<penumbra-scene>`, `x` and `y` are places on the page. Changing an attribute changes the light, and `off` puts it out. `switch="#lamp"` leaves that to a control on the page: on while a checkbox is checked, a button has `aria-pressed="true"` or a `<details>` is open, and dimmed by a range input. Several (`switch="#on, #dimmer"`) are wired in a row. A `start-up` plays each time it is switched on. (Setting `checked` or `value` from a script fires no event: send a `change`.) It takes no space. These lights come after the scene's own and count toward the 8.

The scene is created with `root` set to the element when it is connected, and destroyed when it is disconnected (moving the element builds a fresh scene). Attribute changes go to the live scene. Unknown values are ignored. The element is `display: contents`, so it takes no part in layout. If the name is already defined (for example by a second copy of the library), the import leaves it alone. The entry is separate from the core and adds about 1 KB gzip. On the server it defines nothing.

In Angular, Solid and Lit, bind the options as attributes and `lights` as a property; each framework's syntax for that is in [`frameworks.md`](frameworks.md).

TypeScript checks its attributes in React's JSX and in Vue templates once `penumbra-light/react` or `penumbra-light/vue` is imported; the type is `PenumbraLightAttributes`. (Svelte takes any attribute on a custom element.)

## Lighting in the stylesheet: `penumbra-light/css`

Everything about an element's light can be in your CSS instead of its markup:

```css
.card            { --lit-depth: 12; --lit-material: gloss }
.card:hover      { --lit-depth: 20 }
.card > .field   { --lit-depth: -6 }
.sign            { --lit-depth: 8; --lit-light: var(--brand); --lit-glare: 0.5 }
@media (max-width: 640px) { .card { --lit-depth: 6 } }
@media (prefers-color-scheme: dark) {
  :root { --lit-theme: dark; --lit-night: 0.8 }
}
```

```js
import { createScene } from "penumbra-light";
import { lightFromCss } from "penumbra-light/css";

const css = lightFromCss(createScene());
// css.refresh(), css.destroy()
```

or, with no script of your own, `<penumbra-scene css>`. The values are worked out by the browser: the cascade, `@layer`, media and container queries, nesting, `var()` and `calc()` all count. They are written on the elements as the attributes above, so both renderers and the worker have them, and the browser's inspector shows what a rule did.

| On an element | is |
|---|---|
| `--lit-depth`, `--lit-hover`, `--lit-press` | `data-depth`, `data-depth-hover`, `data-depth-press` |
| `--lit-shape`, `--lit-text` | `data-depth-shape`, `data-depth-text` |
| `--lit-material`, `--lit-emission`, `--lit-roughness`, `--lit-metalness`, `--lit-transmission`, `--lit-bevel`, `--lit-texture` | the `data-` attribute of the same name |
| `--lit-light`, `--lit-light-hover`, `--lit-light-start`, `--lit-light-switch`, `--lit-light-chase`, `--lit-light-colors`, `--lit-backlight`, `--lit-glare`, `--lit-warmth` | the same |

`auto` is the bare attribute (`--lit-light: auto`: in the element's own colour), and `none` is none.

On `:root`, given a scene: `--lit-night`, `--lit-time`, `--lit-preset`, `--lit-theme`, `--lit-gloss` and `--lit-texture` (the page's own grain), as the scene's options of those names, eased over `--lit-transition` (`400ms`).

- An attribute in the markup wins over the stylesheet, as `style` does.
- The properties are not inherited: a card's height isn't that of what is in it. (Heights add up along nested lit elements, as ever.)
- A height that changes with `:hover`, `:focus-visible`, `:active` or `:checked` is eased to, as `data-depth-hover` is. For a pace of your own: `transition: --lit-depth 300ms`.
- Rules added with `insertRule` are found at the next change of the page, or with `refresh()`. Stylesheets from another origin without CORS can't be read, and shadow roots aren't looked into.
- It adds 3 KB gzip to pages that use it. With 1,000 lit elements a hover, a class or a new element costs under 0.5 ms, and nothing runs in between.

In React, Vue and Svelte, call it with the provider's scene: `useEffect(() => { const css = lightFromCss(scene); return () => css.destroy(); }, [scene])`, with `scene` from `useScene()`.

## Shadows with the first paint: `penumbra-light/first`

WebGPU draws a moment after the page is there. `firstLight()` returns CSS for the page's `<head>`, about 700 bytes gzip, that shows the sun's and the sky's shadows until then, and the glow of elements that are lights. Give it the options the scene gets:

```js
// Where the HTML is made: on the server, or in a build.
import { firstLight } from "penumbra-light/first";

const head = `<style>${firstLight({ theme: "auto" })}</style>`;
```

For a page written by hand, print it once and paste it: `npx penumbra-light first --options '{"theme":"auto"}'`.

- Options: `theme`, `lights`, `light`, `preset` and `night`, as the scene's. Where the page switches its theme itself, `dark` says what `<html>` matches when it is dark: `firstLight({ theme: "page", dark: ".dark" })`.
- There is nothing to switch off. In the frame that shows the lighting in full, the scene puts `data-penumbra-lit` on `<html>`, and these rules stop applying. The lighting then doesn't fade in (`--penumbra-fade: 0`), as the shadows would be there twice.
- It draws boxes and letters (`data-depth-shape="text"`) that stand above the page, and on a dark page how much lighter they are. A `data-light` or `data-backlight` with a colour glows. Lamps, glass, other shapes, two colours at once and what is cut in come with the scene.
- A `box-shadow` of your own wins over it. Heights in your stylesheet (`--lit-depth`) count for the elements you name: `firstLight({ elements: ".card, .button" })`; CSS can't look for them by itself.
- In browsers without a typed `attr()`, the usual whole heights up to 48 have a shadow.
- A scene that can't start (`renderer: "webgpu"` without WebGPU) leaves these shadows in place.

`data-penumbra-lit` is there on every page once it is lit, with or without this stylesheet: your own CSS can wait for it.

## Svelte: `penumbra-light/svelte`

```svelte
<script>
  import { depth, scene } from "penumbra-light/svelte";
  let night = $state(0);
  let penumbra = null; // the Scene, for anything the options don't cover
</script>

<main use:scene={{ theme: "auto", night, transition: 600, onscene: (s) => (penumbra = s) }}>
  <div class="card" use:depth={{ z: 8, material: "gloss", hover: 12, press: 2 }}>…</div>
  <h1 use:depth={{ z: 6, shape: "text" }}>Hello</h1>
  <button use:depth={{ z: 4, backlight: "#ff3ea5" }} onclick={() => (night = night ? 0 : 1)}>Night</button>
</main>
```

Two actions, plain functions with no Svelte import, so the package has no svelte dependency and needs no compiler step (they work on Svelte 3 to 5, and on any DOM node called by hand). Actions don't run during server rendering: SvelteKit renders the markup and the scene starts in the browser.

| Export | |
|---|---|
| `use:scene={SceneOptions}` | Creates a scene rooted at the node (`root` is the node) on mount and destroys it on unmount. `lights`, `light`, `preset`, `theme`, `quality`, `bounce`, `night`, `grounded` and `floor` follow parameter changes (compared by value, so an inline `{{ … }}` is fine); other options are read at mount. |
| `use:scene={{ transition: ms }}` | Changes to `lights` and `night` ease over `ms` (`setLights`/`setNight` with a duration); the state the scene is created with is never eased. Default 0. |
| `use:scene={{ onscene }}` | `onscene(scene)` is called with the `Scene` on mount and with `null` on unmount: how a component reaches the scene (`stats()`, `refresh()`…). |
| `use:depth={{ z, material?, emission?, animated?, hover?, press?, bevel?, texture?, shape?, light?, backlight?, lightHover?, lightStart?, lightSwitch?, lightChase?, lightColors?, text? }}` | Sets `data-depth`, `data-material`, `data-emission`, `data-depth-animated`, `data-depth-hover`, `data-depth-press`, `data-depth-shape`, `data-light`, `data-backlight` and `data-depth-text`. `true` writes a bare attribute (`light: true` shines in the element's own colour), `false` or a missing option removes it; changes update the attributes, and unmounting removes them all. `use:depth={8}` is short for `{{ z: 8 }}`. |

## Deciding how a page is lit: `penumbra-light/design`

Tools for choosing and changing a scene, for you or for an AI agent. They are plain functions on scene options (JSON in, JSON out): no DOM, no GPU, and not part of the core's size. Try them on the [directions page](https://tfishhy.github.io/Penumbra/directions.html).

```ts
import { createScene } from "penumbra-light";
import { applyMoves, composeDirection, critiqueScene } from "penumbra-light/design";

const box = document.querySelector("#hero").getBoundingClientRect();
const candle = composeDirection("candle-table", {
  width: innerWidth,
  height: innerHeight,
  hero: { x: box.x + scrollX, y: box.y + scrollY, width: box.width, height: box.height },
});
const options = applyMoves(candle.options, ["bolder"]);
createScene(options);
critiqueScene(options); // [] or findings, worst first
```

| | |
|---|---|
| `DIRECTIONS`, `DIRECTION_IDS` | Sixteen ways to light a page, each with a source of light: `morning-window`, `blinds`, `candle-table`, `follow-spot`, `poolside`, `canopy`, `jeweller`, `eclipse`, `wet-street`, `after-hours`, `door-ajar`, `picture-light`, `raking-light`, `bookbinder`, `instrument-panel`, `northern-lights`. Each has its `motive`, what it `suits`, the `page` it needs (light or dark), the attributes for its hero, cards and buttons (`elements`) and what to `avoid`. |
| `composeDirection(id, { width, height, hero?, accent? })` | The direction and its scene `options`, aimed at the hero's box (document px). `accent` (`#rrggbb`, or `rgb()`) puts it in a colour of your own: light whose colour is somebody's choice takes its hue, about as bright as it was (the sign in `wet-street`, `after-hours`, the spotlight's gel in `follow-spot`, the halo in `eclipse`, and the attributes that go with them in `direction.elements`). Everywhere else daylight and flames stay as they are, and the colour only tints the fill, as painted walls would. `null` for an unknown id. Compose again when the layout changes. |
| `writeBrief(options, elements?)`, `parseBrief(markdown)`, `checkBrief(source, brief)` | The lighting brief a project keeps in `LIGHTING.md`: a block fenced as `penumbra` with the `lights` (one word each), the `heights`, the `materials` and the `colors` in use. `writeBrief` makes it from a scene, `parseBrief` reads it (null if there is none), and `checkBrief` lists where a file leaves it: `brief-light`, `brief-height`, `brief-material`, `brief-color`. A line left out isn't checked. `npx penumbra-light check` does this for you when the folder it runs in has a `LIGHTING.md` with the block. |
| `MOVES`, `applyMoves(options, ids)` | Change a scene with words, in order: `bolder`, `quieter`, `warmer`, `cooler`, `softer`, `crisper`, `darker`, `brighter`, `hazier`, `entrance`, `alive`, `distill`. Returns new options; moves keep enough sky at night to read by. |
| `critiqueScene(options)` | Reviews the lights. Each finding has a `rule`, a `priority` (0: people can't use it, to 3: polish), a `message` and a `fix`. |
| `lintCss(css)`, `stylesIn(markup)`, `stylesAsMarkup(css)` | The same checks for lighting in a stylesheet (`--lit-` properties), and misspelt names, scene settings outside `:root` and a `box-shadow` beside the light's own; `stylesIn` takes the `<style>` blocks out of a page or a component. |
| `lintHtml(html, options?)`, `readableMarkup(source)`, `linkedStyles(source)` | Checks depth markup (`RULES`); `readableMarkup` first turns JSX, Vue and Svelte attributes into HTML ones, Vue's `:data-depth` and `:class` too. The page's `<style>` is read for shadows and backgrounds; for stylesheets in files, `linkedStyles` lists those the source links or imports from beside it, and their text goes in as `options.css` (`npx penumbra-light check` does this). A value the markup works out (`data-depth={on ? -2 : 6}`, `var(--raise)`) is not judged. |

The same from a terminal: `npx penumbra-light check src/`, `check <url>` (text the lighting makes hard to read), `directions [id]`, `move <word...>` and `critique` ([use with an AI agent](agents.md)).

## Quality "auto"

`quality: "auto"` (the default) measures each drawn frame's GPU time and
chooses between low, medium and high:

- It measures with timestamp queries where the browser has them, otherwise
  the time from submit until the GPU reports the frame done (an upper bound,
  so it errs towards the lower resolution).
- It decides on the median of 12 drawn frames, so one slow frame doesn't move it.
- It steps down when the median is over 4 ms, and up only when it's under 1 ms
  (a step up costs roughly 2.5–4× as much).
- A level it had to leave twice is never chosen again, so a page near a
  boundary settles instead of flip-flopping.
- An idle page draws nothing, so nothing is measured and nothing changes.
- Below low it degrades gracefully ([image](images/roadmap/6.3-degrade.png)):
  first bounce light turns off, then haze. Shadows, highlights and materials
  stay. Effects come back by the same rule as resolution (under 1 ms, unless
  that step was left twice).
- At that floor, a page still over 4 ms is drawn only every Nth animation
  frame (N = its frame time ÷ 4 ms, at most 8), so the engine's GPU share per
  displayed frame stays near the budget and the page keeps 60 fps: lighting
  updates less often, the page itself never stutters. Worker mode paces its
  draws the same way.

`stats().level` says which resolution is in use, `stats().effectsOff` which
effects auto switched off (`"bounce"`, `"haze"`), and `stats().drawInterval`
how often it draws (1: every frame). Pass a fixed preset to turn auto off;
fixed presets never drop effects.
