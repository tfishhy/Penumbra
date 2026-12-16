# penumbra-light

## 0.1.1

### Patch Changes

- 660fe60: A clearer npm description and keywords, and the site as the homepage.

## 0.1.0

### Minor Changes

- 94303ad: New `data-material="acrylic"`: thick dyed glass whose cut edges glow in its colour, all around.
- 2c4e3af: `npx penumbra-light skill` installs the penumbra-depth agent skill into `.agents/skills/`, `.claude/skills/` and the project's other agent folders, so AI coding agents know how to light a page with Penumbra.
- 286a682: `data-depth-shape="alpha"` on an `<img>` or inline `<svg>` makes it cast the shadow of its shape instead of its box.
- 1dce0f7: New light type `area`: a rectangle of light (a softbox) at a position in the document. Shadows stay crisp near contact and soften with an element's height. Haze shafts from positioned lights now soften with the light's size.
- 2a187c8: `quality: "auto"` (the default) now adapts: it measures GPU frame time and picks the highest lighting resolution that stays within 4 ms, with hysteresis so it doesn't flip-flop. `stats().level` reports the resolution in use.
- fa8d57e: `data-backlight`: an element can hide a light under it, so the page around its edges glows (an underglow or eclipse halo) and lower neighbours cast shadows away from it. A positioned light below a surface no longer lights that surface.
- 0cb52bf: Dust in beams: `dust` (0–1) on a hazy light sets motes drifting slowly through its beam, lit only where the beam reaches them. They hang still under reduced motion.
- c02e3c4: Sharp highlights bloom: a lamp's reflection in chrome (and faintly in gloss) bleeds a soft halo past the element's edge.
- be26812: New `data-material="brushed"`: brushed metal, whose glints stretch into horizontal streaks over fine brushing lines. Metals now reflect nearby glowing elements more strongly.
- 7248ee5: Glass now focuses light into a bright caustic band just inside its shadow, in the glass's colour.
- 3047f0b: New `data-material="chrome"`: a mirror finish, with small, sharp, neutral reflections of the lights.
- cc5bb84: Elements inside `overflow: hidden` or scroll boxes are cut to what the box shows, so hidden or scrolled-away content casts no shadow, and elements in scroll boxes follow the box as it scrolls.
- 5be5260: Coloured lights now tint the ground they light, not only their highlights; shadows stay neutral. White lights are unchanged.
- 144672f: Per-corner border radii (`border-radius: 4px 48px`) now shape both the element's outline and its shadow. Manual-mode slabs take `radii`.
- dd1b866: New lighting tools for moody pages. `night` (and `scene.setNight`) turns the page into a room lit by its lights: positioned lights add warm pools that fall off by the inverse-square law, moonlight (directional) lights it evenly, and a sky light fills the dark in its own colour so text stays readable. Lights take `glare` (the light glows where it hangs) and `warmth` (it deepens toward amber as it fades); element lights take `data-glare` and `data-warmth`. `grounded` (and `scene.setGrounded`) makes elements solid blocks, so long shadows start at their base, sharp, and soften toward the tip.
- 29251c1: The CSS fallback now follows lamps: point, spot, area, tube and cursor lights give each element a `box-shadow` pointing away from the light, fading with its reach, so a page without WebGPU still shows where the light is. The fallback is now a separate chunk, loaded only when WebGPU isn't available.
- ac2db1b: Night in the CSS fallback: with `night`, pages without WebGPU darken outside their lamps' pools (one fixed, pointer-events-free layer with the pools masked out), instead of staying lit.
- 41b4a44: `penumbra-light/element`: a framework-free `<penumbra-scene>` custom element. Importing it defines the element (unless the name is taken; `define()` does the same explicitly). It owns one scene for the `[data-depth]` elements inside it while connected, maps the `theme`, `quality`, `night`, `preset`, `gloss` and `transition` attributes and the `lights` property to the scene, follows attribute changes, and destroys the scene when removed. The element is `display: contents` and its entry is separate from the core bundle.
- 8defe3a: Dark pages show height: raised surfaces come out lighter the higher they are (an ambient light's new `lift`, defaulting to 1 on the dark theme and 0 on light).
- 82e294e: On dark pages, positioned lights now show by day: a lamp's pool, a spotlight's cone and the cursor add up to 8 % of their light to the page where it lands (not over raised elements, so labels keep their contrast). Light pages are unchanged.
- 3a9c3ac: Lamps read as local lights on light pages: by day the page away from a point, spot, area, tube, overhead, edge or cursor light (or in its shadow) dims by up to 7 % × its intensity, grey, so its pool shows beside a sun. The pool spans `radius` when set. The cursor light fades in and out over 0.3 s with the pointer. A warm light's tint follows its pool.
- 9754d12: With the default lights, `night` now dims the page: the theme's default sun sets with night (its strength and intensity × (1 − night)). A sun passed in `lights` is unchanged.
- 027f4e2: `setLights(lights, { duration })` and `setNight(n, { duration })` ease from what is shown to the new setting (lights of one type move, others cross-fade), instantly under reduced motion. The easing is a 0.63 KB chunk loaded on first use.
- 1f9a355: New light type `edge`: a bar of light along any edge of the viewport (a window beside the page). Low by default, so it grazes the page and throws long, soft shadows away from that edge.
- 10778df: New attribute `data-light`: any lit element can be a real light. It lights its neighbours in its colour, and they cast shadows away from it. Manual-mode slabs take `light: [r, g, b]`.
- ab425a0: New `data-depth-text` (and `="engraved"`): text gets a 1 px highlight toward the scene's key light and a shade away from it, turning as the light moves. Also exported: `keyShadowDirection`, `embossShadows`, `EMBOSS_STEP`.
- c7a5047: Several lights now combine like real light: each light's shadow is partly filled by the others, and overlapping shadows never compound to black. A single light looks as before. Highlights from several lights roll off toward white instead of clipping.
- 9754d12: The CSS fallback shows positioned lights on dark pages by day: its pool layer paints each light's pool in its colour (screened, up to 8 %), leaving raised elements out, as WebGPU does.
- cdb1f68: The CSS fallback now shows `floor: { gloss }`: raised elements cast a faint reflection in their own colour below them.
- 2c985d4: The CSS fallback shows a lamp's pool by day as WebGPU does: one fixed layer (`html::before`, no pointer events) dims the page away from each positioned light by up to 7 %. Its tube, panel and bar shadows fade with the light's reach.
- f4b370a: Without WebGPU, the CSS fallback tints a coloured lamp's pool in its hue, as the GPU does.
- 2528013: First release: WebGPU shadows, ambient occlusion, highlights and bounce light over live HTML, with a CSS fallback, React bindings and an opt-in worker renderer.
- ef4d1ef: Lights take `flicker` (a candle's waver, with a lamp's shadows dancing) and `pulse` / `pulsePeriod` (a neon sign's breathing). They animate only while set, and hold still under `prefers-reduced-motion`.
- 3ac44cf: Follow-spots: a spotlight's `target` can be `"cursor"`. The lamp stays where it is and its cone turns to follow the pointer, the pool stretching as it moves away; it keeps its aim when the pointer leaves the page.
- 9aff9dd: Glass looks thicker: brighter grazing edges, a soft glow on the inner edge away from each light, and a soft inner shadow. Coloured shadows are now exact on the page's own background colour, and on dark pages shadows no longer cost light text its contrast (no more coloured pools brighter than the page).
- e46a1c3: `gloss` now mirrors nearby glowing elements, less than metal does.
- b507277: A reflective floor: `floor: { gloss }` (0–1) and `scene.setFloor()`. On a glossy page raised elements show a faint mirror image just below them, in their own colour, blurred and fainter the higher they stand. Its shader loads on first use and costs nothing at 0. WebGPU only.
- 27e68fd: Glowing elements now light the edges turned toward them: a card next to a glowing button catches a band of its colour along the side that faces it.
- 95d3a86: Quality "auto" degrades gracefully: below low it turns bounce light off, then haze, and a page still over budget is drawn only every Nth frame so it keeps 60 fps. `stats()` reports `effectsOff` and `drawInterval`.
- 6e365cb: New `data-depth-hover` and `data-depth-press`: an element rises while hovered or keyboard-focused and sinks while pressed, with its shadow easing between depths (instantly under reduced motion).
- 9bbca29: New `data-material="iridescent"`: a holographic finish whose highlight shifts hue with the light's angle.
- 33975e8: On a glossy floor, lamps and other positioned lights now leave a soft bright reflection on the page below where they hang, and text- or alpha-shaped elements reflect their letters or shape instead of a box.
- ebd6a22: `data-depth-shape="text"`: a heading casts the shadow of its letters, not its box. Its text is redrawn with its computed font into the shape atlas by a chunk loaded only when a page has one.
- b3ccf71: New light effects: `haze` on directional, point and cursor lights makes the light visible in the air, with shafts behind raised elements; coloured glass and frosted elements cast coloured (stained-glass) shadows. Both cost nothing on pages that don't use them.
- bce11ac: Lights can shine through a pattern: `pattern: { shape: "window" | "blinds" | "leaves" | "water", size, distance, angle, motion }`. The pattern lands where the light's rays do, blurs with distance like a real shadow, and leaves and water can move. WebGPU only; pages without patterns pay nothing.
- e49064e: Lights take `temperature` in kelvin (1800 a candle, 2700 a bulb, 6500 daylight, 10000 blue sky) as an alternative to `color`. `kelvinColor(k)` is exported too.
- cff758b: New per-element material knobs: `data-roughness`, `data-metalness` and `data-transmission` (0..1), or `knobs` on a manual slab. They override the material's own values.
- 3075552: Media as light: a bare `data-light` on a `<video>`, `<img>` or `<canvas>` shines in the average colour of what it shows, following a playing video or a canvas four times a second. The sampler is a 0.8 KB chunk loaded only when a page has one.
- 82e294e: At night, until the pointer arrives (and on touch screens), a cursor light rests at the viewport's centre, as strong as the night is dark, and a follow-spot aims there: a page lit only by the pointer is readable at load. By day nothing changes.
- 92ddd82: New light type `overhead`: a bar of light along the top of the viewport. Shadows fall straight down the page and lengthen further down, and its light fades with distance from the bar.
- d2d6621: New `data-material="paper"`: matte, with edges that glow softly where light seeps through the sheet.
- 76bf46e: New `parallax` (0..1) on a directional light: the sun gets perspective, so shadows fan out from the viewport's centre and turn as elements scroll past.
- 97febaa: New `data-material="plastic"`: satin plastic, with a broad, soft highlight under a lamp.
- 56bced2: Lighting presets: `createScene({ preset })` and `scene.setPreset()` with six tuned rigs (studio, desk-lamp, sunset, neon-night, overcast, gallery); `presetLights()` and `PRESET_NAMES` exported. The React binding forwards a `preset` prop.
- 60cdc92: `<Depth>` gains `hover`, `press`, `shape`, `light` and `backlight` props, for the matching data attributes.
- 45dc4ec: `<DepthProvider transition={ms}>`: changes to its `lights` and `night` props ease over that many milliseconds instead of switching at once (the first render is never eased). The provider now also follows `floor`.
- ca9892a: Rotated and scaled elements (CSS `transform`, `rotate`, `scale`) now cast shadows of their real shape and angle instead of their bounding box. Manual-mode slabs take a `rotation` in radians.
- 056ca84: Lights take a `shadowColor`. On the light theme shadows now default to a faint cool navy (shade is lit by the blue sky) instead of grey; the CSS fallback uses the same colour.
- 5d6813d: The sky light takes `gradient` (0..1): brighter toward the top of the screen, so its shadows slide down and raised elements' undersides darken.
- 4c5063c: Shadows take a coloured sky's colour: give an `ambient` light a `color` and every light without its own `shadowColor` casts shadows in that hue (an orange sun under a blue sky gives warm light and cool shade). White skies keep the theme's shadow colour.
- f5a61a5: New light type `spot`: a lamp aimed at a point on the page with a cone angle. It lights a pool with a feathered edge and hard shadows inside, and leaves the rest of the page in its shadow.
- ed16411: New `penumbra-light/svelte`: a `scene` action (`<main use:scene={options}>`, options followed by value, optional `transition` easing and an `onscene` callback) and a `depth` action that writes the engine's data attributes. No svelte dependency and no compiler step.
- dd1b866: Glow now respects each element's own text colour: a label keeps 4.5:1 contrast (or nearly all of what it started with) under lamps and glowing neighbours, while elements whose text has room keep their full glow.
- a991e68: New helper `sunAt(time)`: the sun's direction, height, colour and shadow softness for a time of day (dawn warm and low, noon white and high, dusk orange), for `scene.setLight(sunAt("18:30"))`.
- 511378f: On touch screens a dragging finger carries the cursor light and aims follow-spots, also while the page scrolls under it; when it lifts at night the cursor glides back to the middle of the screen instead of going out and popping back on.
- a5d363a: New `data-material="translucent"`: lets light through diffusely, for a lighter shadow in its colour and a glow from low light. Shadow opacity now uses `lightThrough()` (the larger of transmission and translucency), also in the CSS fallback.
- f91a2ca: New light type `tube`: a coloured line of light between two points in the document (a neon sign or an LED strip). Shadows fall straight away from it on either side.
- 3d89316: New `data-material="velvet"`: fabric with a soft sheen toward its silhouette on every side.
- 6a1cd85: Vue 3 bindings: `import { DepthProvider, Depth, useScene } from "penumbra-light/vue"`. The provider owns a scene while mounted and follows prop changes (eased by `transition`); `<Depth>` renders the engine's data attributes. Vue is an optional peer dependency.

### Patch Changes

- 6075cbf: Faster light binning: each element's area of influence is worked out once per frame, not once per tile (about 10× less binning time with many lights).
- 2c985d4: Glass outside a spotlight's cone (or a gobo's dark parts) no longer draws a bright caustic ring around its shadow.
- 2fd84c0: The CSS fallback now casts shadows from overhead and window-edge lights too: each element's shadow falls away from the bar, and follows as the page scrolls.
- 29dae7c: At night, lights show on dark pages: a screen's glow, a lamp or the moon now brighten a dark-themed page where they reach, in their colour, instead of only keeping its near-black. Light pages are unchanged. Bloom's shader code now loads on first use.
- b3ed941: `position: fixed` elements inside a transformed (filtered, contained…) ancestor now scroll with it, shadow included, and `data-depth-shape="text"` letters are drawn again when their text changes, a web font loads, or on `refresh()`.
- e3220d8: The CSS fallback lights the edge of each element facing a sun or lamp with a faint inset highlight, as the WebGPU renderer's rim light does.
- 3a9c3ac: CSS fallback: tube, area, overhead and edge lights cast their shadows stretched away from the light as on the GPU, instead of grown on every side.
- 676f14e: CSS fallback: shadows cast by coloured tubes, panels, overhead and edge bars, and by a coloured sun now stay neutral, as with WebGPU, instead of taking the light's tint.
- 3151ecd: CSS fallback: on dark pages, the lamps' light no longer leaves dark square notches outside rounded cards' corners; the holes it leaves for raised elements, and the neutral shadow cut-outs under coloured lamps, now follow each element's `border-radius`.
- 2e29917: The CSS fallback tints the whole page under a coloured sun (such as `sunAt` late in the day), as WebGPU does.
- 3a9c3ac: Glass no longer keeps a light outline at night far from any lamp: its rim mirrors the lamps' light reaching it.
- b3ccf71: Smoother, cleaner glow from emissive elements: no white rim or dark ring around the emitter, no rings or blotches in the halo, and a falloff like a real light (bright close in, a soft tail) instead of a long muddy wash on dark pages. Also fixes the overlay rendering at half resolution under an emulated device pixel ratio (devtools device mode).
- 109bb84: Haze (light shafts) is about 3× cheaper: it is now marched at low resolution in its own pass and read back with an edge-aware filter. `stats().gpu.hazeMs` reports its cost.
- 71c1d3e: Haze looks better: shafts have soft edges and no grain, and a sun's haze no longer washes a dark page out to grey.
- 2d515a7: DOM changes now rescan only the subtrees they touch: changing one of 1,200 lit elements reads 11 computed styles instead of 2,431. Stylesheet changes and `refresh()` still rescan everything.
- 9d11de5: The translucent material's glow is capped, so body text on a translucent surface keeps WCAG AA contrast (4.5:1) under a low lamp, in light and dark themes.
- 62d9dbd: Haze, glare and the edges that catch a glow now load their shader code the first time a page uses them, like patterns and bloom: 1.2 KB less for every page that doesn't (core 28.72 KB gzip).
- 82e294e: The GPU pass timer and light animation (flicker, pulse, moving patterns, dust) load on first use: the core is 29.33 KB gzip.
- 123e0d4: At night each lamp's pool lights the room around it a little, as light bounced off a lit floor does, in the page's colour.
- 612ba1a: The package ships `llms.txt`: the API reference as plain text for AI tools, generated from `docs/api.md`.
- 2ba8486: At night a light's shadow is counted once: a spot a lamp can't reach is lit by everything else (the fill, other lamps, the bounce), exactly as if that lamp were off. Before, the day-time shadow was multiplied on top, so shadows beside lamp-lit cards came out darker than the room's unlit corners, and each spotlight darkened the others' pools. Between day and night (`night` 0..1) the two shadings are blended linearly.
- 00ff1a2: At night the darkest parts of the room lose some colour and turn faintly blue, as the eye sees a dim room; the lamps' pools keep their colour.
- f4b370a: On phone pages wider than the screen, the cursor rests in the middle of what is on screen at night (the visual viewport), not off screen. Hover and press load on first use; pages without them no longer listen to pointer and focus events for them.
- acf9638: Several coloured lights now mix additively: red, green and blue lamps light the page white instead of greying it, and with complementary shadow colours each shadow takes on the colour of the lights still reaching it.
- 6a56219: A GPU device lost while the page runs (driver reset, GPU process crash) now falls back to the CSS renderer, keeping the scene's lights and settings, and `scene.mode` becomes `"css"`. A worker blocked by a strict Content-Security-Policy falls back to the main thread instead of rejecting `scene.ready`. Lights past the 8 a scene can draw are reported once with a console warning.
- 3aabe64: A smaller core (29.97 to 29.29 KB gzip): element shapes (`data-depth-shape`), embossed text's page side (`data-depth-text`) and night's shading now load on first use, so pages that don't use them don't download them. No API change.
- 7cea655: On touch screens, scrolling inside the still overlay canvas no longer redraws the lighting when nothing on the page is fixed to the viewport (no `position: fixed` element, cursor or bar light, or bounce light): the GPU does no work while a phone scrolls such a page.
- 2c985d4: Shading loops only over the lights each screen tile needs: element lights (`data-light`, `data-backlight`) cost nothing outside their reach. Seven backlights now add 3 % to a frame in the software benchmark, down from 37 %.
- 1284f85: Worker mode now spreads its draws out when quality "auto" is at its floor and still over budget, as the main-thread renderer does. `stats().drawInterval` reports the interval in worker mode too.
- cb314b1: Worker mode now casts the shadows of `data-depth-shape="alpha"` shapes and uses the page's background colour, as the main-thread renderer does.
