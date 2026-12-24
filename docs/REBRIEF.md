# Penumbra — rebrief (state of the project)

Hand this file to any AI or person to explain what the product is and where it stands.
`PROJECT_BRIEF.md` is the original brief; `docs/decisions/` holds the architecture decision records (ADRs 0001–0056); `docs/api.md` is the API.

## What it is

**Penumbra** (npm name `penumbra-light`, 0.1.0 published on 2026-12-15; what came since is not released yet) is a WebGPU lighting engine for ordinary HTML.
- **Usage:** add `data-depth="12"` (a height in CSS px) to an element and call `createScene()`.
- **What it draws:** real cast shadows, contact shadows (ambient occlusion), rim highlights, sheen and glow.
- **How it draws them:** onto one transparent canvas over the page, with `pointer-events: none`. The DOM, text selection, focus and accessibility stay untouched.

## How it works (pipeline)

1. **Read the DOM** (`dom-sync.ts`). Each `[data-depth]` element becomes a *slab*: its rounded rectangle, absolute height, material and colour. Observers re-read only what changed; an idle page renders 0 frames.
2. **Bin** (`bin.wgsl`). A compute pass sorts slabs into 16 px screen tiles, so each pixel only tests nearby slabs.
3. **Shade** (`shadows.wgsl`):
   - Each light gives an analytic soft shadow: a Gaussian-blurred rounded rectangle, using an SDF and the erf function.
   - Lighting is computed at full, ½ or ¼ resolution (quality high, medium or low), then upsampled edge-aware.
4. **Composite.** Shadows (a multiply) and highlights (a screen) are packed into one premultiplied colour.

## Features done

- **Lights:** directional (sun), point (lamp), cursor and ambient (sky / contact shadows); up to 8.
- **Materials:** matte, gloss, metal, brushed (anisotropic metal), glass, frosted, emissive.
- **Themes and preferences:** light/dark themes; `prefers-reduced-motion` and `prefers-contrast` are respected.
- **Bounce light** (M4): emissive elements tint their surroundings through 2D radiance cascades, a lazy-loaded chunk (ADR 0005).
- **Package** (M5):
  - Synchronous `createScene()` with modes webgpu, css or none.
  - CSS `box-shadow` fallback without WebGPU.
  - React bindings (`penumbra-light/react`: `DepthProvider`, `Depth`, `useScene`).
  - Opt-in worker rendering (`worker: true`, OffscreenCanvas).
  - Core ~21 KB gzip (budget 30 KB).
- **Release tooling:**
  - Changesets and a release workflow, idle until an `NPM_TOKEN` secret is added.
  - CI: lint, types, unit tests, Playwright with software WebGPU, a bundle-size budget, the bench, and a consumer smoke test.
- **New lighting** (this session, see the Light lab):
  - **Haze / light shafts ("god rays"):** each light takes `haze: 0..1`. Screen-space light scattering marches toward the light; taller elements cut darker shafts. The shader code is compiled in only when a light uses haze (WGSL `override HAZE`), so pages without it pay nothing.
  - **Stained-glass shadows:** coloured glass casts coloured light. The tint is the colour's hue, how much light passes is the material's transmission, and grey glass stays neutral. Compiled in only when coloured glass exists (`override TINT`).
  - **Cost:** without haze or coloured glass, GPU time is about 5% above before (277 vs 264 ms per frame on the software renderer). Real-GPU numbers are still unmeasured.
- **Glow rework** (roadmap Phase 0, ADR 0009, explained in `docs/HOW_IT_WORKS.md`):
  - no white rim or dark ring around emitters;
  - the halo is blurred to remove the radiance-cascade rings and lobes;
  - the falloff is inverse-square-like: a bright core, a soft tail, no muddy wash on dark pages.
  - Also fixed: the overlay rendered at half resolution under an emulated DPR.
  - `e2e/glow.spec.ts` pins hue, edge, bloom, smoothness and text contrast.
- **Realism pass** (roadmap Phase 1, ADRs 0010–0013, `docs/HOW_IT_WORKS.md` "Realism"):
  - **Energy:** lights share the page's light, so several lights fill each other's shadows and never compound to black; highlights roll off instead of clipping.
  - **Colour:** per-light `shadowColor` (cool navy in the light theme); coloured lamps tint the ground they light; coloured shadows are exact on any page colour.
  - **Dark pages:** raised surfaces get a sky lift (lighter with height), and a shadow floor keeps text readable.
  - **Shapes:** rotated elements, per-corner radii, and opt-in alpha shapes for icons (`data-depth-shape="alpha"`).
  - **Glass and metal:** Fresnel, a refraction hint and an inner shadow on glass; metals mirror nearby glow; `brushed` metal stretches glints.
  - **Quality "auto":** picks low, medium or high from measured GPU time (median of 12 frames, 4 ms budget, hysteresis); `stats().level`.
  - **Haze:** marched at 4×4 CSS px in its own pass, then a height-aware blur: +13% cost instead of +41%, soft shafts, no grey wash under a sun.
  - Software-renderer bench (n=100, medium): about 350–380 ms per frame. That depends on the machine, so compare runs only on the same machine.
- **Types of light** (roadmap Phase 2, ADRs 0014–0015, `docs/HOW_IT_WORKS.md` "Types of light"):
  - **Lights with extent:** one GPU path lights each pixel from the nearest point of a light's shape (the representative point), with a size-based penumbra that hardens near contact. It drives `overhead` (a bar above the viewport), `edge` (a window on any side), `area` (a softbox), `tube` (neon) and element lights.
  - **`spot`:** an aimed cone with a feathered pool edge and hard shadows inside.
  - **`data-light`:** any lit element becomes a real light for its neighbours and never shadows itself.
  - **Sky `gradient`:** a sky brighter from above; shadows slide down, undersides darken.
  - **`sunAt(time)`:** a time-of-day sun (warm and low at dawn and dusk, white at noon, a moon at night).
  - **`flicker`, `pulse`:** candle and neon animation, CPU-side, still under reduced motion.
  - **Coloured lights mix additively:** red, green and blue lamps light the page white; with complementary shadow colours they cast cyan, magenta and yellow shadows.
  - Each light type is optional and compiled in only when used (`SHAPED`, `SPOT` and `SKY` overrides); the default bench is unchanged (366–390 ms on this machine, which drifts).
- **Materials** (roadmap Phase 3, ADR 0016, `docs/HOW_IT_WORKS.md` "Materials"):
  - **Table rows:** `plastic` (broad satin sheen), `chrome` (small, sharp, neutral reflections), and `brushed` (from Phase 1).
  - **Extended terms** (compiled in only when used, the `MATX` override): `paper` (subsurface edge glow), `acrylic` (cut edges glowing in its colour), `velvet` (silhouette sheen), `iridescent` (thin-film hue shifting with the light angle) and `translucent` (lighter, coloured shadow plus a glow from low light).
  - **Per-element knobs:** `data-roughness`, `data-metalness`, `data-transmission`, packed into the slab's material float (`KNOBS` override).
  - **Lab:** `lab.html?materials=1` shows one tile per material (add `&light=lamp` and click to move the lamp).
  - Default bench unchanged within drift (362–389 ms on this machine).
- **Effects** (roadmap Phase 4, ADR 0017, `docs/HOW_IT_WORKS.md` "Effects"):
  - **Caustics:** glass focuses a band of light just inside its shadow, in its colour.
  - **Gloss reflections:** gloss mirrors nearby glowing elements, less than metal.
  - **Bloom:** a lamp's reflection in chrome (faintly in gloss) bleeds a halo past the edge (`BLOOM` override).
  - **Light leaks:** gaps between close elements throw lines of light (verified; already in the model).
  - **`data-depth-text`:** embossed or engraved text whose highlight follows the key light (CSS text-shadow; works without WebGPU).
  - **`data-depth-hover`, `data-depth-press`:** elements rise on hover or focus and sink when pressed; the shadow eases.
  - **`parallax` on a sun:** perspective; shadows fan out from the viewport's centre and turn as you scroll.
  - Lab: `?materials=1&lift=1` (hover the tiles), `?light=sun&parallax=0.8`.
- **Presets and showcase** (roadmap Phase 5, ADR 0018, `docs/HOW_IT_WORKS.md` "Presets (Phase 5)"):
  - **`preset`:** `createScene({ preset })` and `scene.setPreset()` with six rigs: studio, desk-lamp, sunset, neon-night (dark), overcast, gallery. Plain light lists placed in viewport fractions; no shader work. React forwards a `preset` prop.
  - **Showcase:** `presets.html?preset=<name>` lights a small product page per preset; `?gallery=1` shows all six for screenshots and a demo video.
  - **Docs:** `docs/api.md` opens with "At a glance": every light, material and effect with a thumbnail; a unit test keeps it complete.
- **Real pages and weak devices** (roadmap Phase 6, ADR 0019, `docs/HOW_IT_WORKS.md` "Real pages and weak devices"):
  - **Clipping:** elements are cut to what `overflow` ancestors show; hidden or scrolled-away content casts nothing. Scroll boxes are followed as they scroll. Fixed and sticky have regression tests; z-index and iframes are documented limits. Dev page `/robust.html`.
  - **Graceful degradation:** quality "auto" goes below low by turning bounce off, then haze, then drawing every Nth frame so the page keeps 60 fps (`stats().effectsOff`, `drawInterval`).
  - **Metrics:** the bench's `effects=1` scene and `--capacity` search; numbers in "Numbers" below.
  - **Next.js:** `apps/next` with `check.mjs` (server rendering, hydration, navigation); not in CI.
  - **Blocked:** WebKit and Firefox visual regression (6.1); this container has only Chromium.
- **Every mode alike** (roadmap Phase 7, ADR 0020, `docs/HOW_IT_WORKS.md` "Every mode alike"):
  - **Worker parity:** worker mode draws alpha shapes (transferred as bitmaps) and uses the page colour, and paces its draws at quality "auto"'s floor like the main thread.
  - **CSS lamps:** the fallback gives each element a shadow away from point, spot, area, tube and cursor lights (`--penumbra-lamp`); the fallback is now a lazy 2.7 KB chunk.
  - **Label contrast:** dev page `/contrast.html`; translucent's glow is capped so 7:1 body text keeps 4.5:1 in both themes.
  - **Incremental rescans:** a change re-reads only its subtree's styles (11 reads instead of 2,431 at 1,200 elements).
- **Light from glowing elements; fallback bars** (roadmap Phase 8, ADR 0021): edges facing a glowing element catch its light (fluence gradient × outline normal, a 3 px band); the CSS fallback casts overhead and edge bars per element.
- **Readable text, then lighting for any mood** (roadmap Phase 9, ADR 0022): glow capped per element from its ink and surface colours (AA kept); `night` (inverse-square pools, exposure curve, light added on dark pages), `glare`, `warmth`, `grounded` long shadows, sky-coloured shade, `pattern` (window, blinds, leaves, water; projected along the light's rays), `temperature` in kelvin. Patterns, grounded, caustics and bloom load their shader code on first use. Sixteen scenarios on one page, each tested on its cue.
- **Room to grow, then the scenarios' last asks** (roadmap Phase 10, ADR 0023): haze, glare, knobs, glass edges and glow rims load their shader code on first use (core 29.93 → 28.72 KB, 29.34 after the phase); spotlights follow the pointer (`target: "cursor"`); `dust` drifts in hazy beams; at night the darkest parts turn grey-blue (Purkinje shift) and each lamp's pool lights the room around it a little. Seventeen scenarios now (Follow-spot added).
- **A richer fallback, text under glass, and the AI layer** (roadmap Phase 11, ADR 0024): the CSS fallback lights each element's edge facing a sun or lamp (an inset highlight); labels on tinted glass and frosted panels measured in both themes (the engine never takes one below AA); `packages/core/llms.txt`, generated from `docs/api.md` and shipped in the package; the `penumbra-depth` Claude skill (`packages/skill`): heights, materials and lights by role, with three worked examples the dev app runs (`/skill.html`).
- **Light from behind, from media, and over time** (roadmap Phase 12, ADR 0025): `data-backlight` (a halo hugging an element's outline); a bare `data-light` on a video, image or canvas shines in what it shows; `data-depth-shape="text"` (headings cast letter-shaped shadows); `setLights`/`setNight` take a `duration`; night in the CSS fallback. Core 29.97 KB gzip (new code in lazy chunks).
- **Room again, a glossy floor, and previews** (roadmap Phase 13, ADR 0026): shapes, embossed text and night load on first use (core 29.29 → 29.50 KB with the floor); `floor: { gloss }` mirrors raised elements faintly on the page; `<DepthProvider transition>`; `packages/mcp`, an MCP server returning before/after screenshots (not published); the bench's `--effects=2` costs the Phase 12–13 effects.
- **Binning once, lamps on gloss, and recipes** (roadmap Phase 14, ADR 0027): each element's box of influence is computed once per frame (binning 10× cheaper with many lights); lamps leave soft patches on a glossy page and shaped elements mirror their shape; the CSS fallback shows gloss; `<Depth>` takes `hover`, `press`, `shape`, `light`, `backlight`; `docs/recipes.md` composes five moods. Core 29.68 KB.
- **Every framework, assistants that lint, guides** (roadmap Phase 15, ADR 0028): `penumbra-light/element`, `/vue`, `/svelte`; MCP `annotate_depth`, `lint_depth`, `scene_options`; tutorial, troubleshooting and performance guides; lost-device and blocked-worker fallbacks; night shadows counted once. Core 29.16 KB.
- **Pools by day and long lights in CSS** (roadmap Phase 16, ADR 0029): a lamp, spot, panel, tube, window bar or cursor reads as a local light on a light page (the page away from it dims ≤ 7 %, grey); the cursor fades in and out with the pointer; glass loses its rim at night where no lamp reaches; the CSS fallback casts tube and area shadows stretched as on the GPU.
- **Pools in the fallback, caustics in the beam, tiled light culling** (roadmap Phase 17, ADR 0030): the CSS fallback dims the page away from its lamps as the GPU does; glass draws its caustic only where a spotlight's beam reaches; shading loops only over the lights each tile needs (7 backlights +3 % instead of +37 %); the tutorial keeps the sun beside its lamp; a "desk at noon" recipe.
- **Light on dark pages, a resting cursor, room in the core** (roadmap Phase 18, ADR 0031): by day on a dark page a lamp's pool, a spotlight's cone and the cursor add their light to the page; at night the cursor rests at the viewport's centre until the pointer arrives (readable at load and on touch screens); the GPU timer and light animation load on first use (core 29.33 KB gzip).
- **Dark pages without WebGPU, a sun that sets** (roadmap Phase 19, ADR 0032): the CSS fallback adds lamps' light to dark pages and follows the resting cursor; the default sun sets with night; a guide to light on dark themes (`docs/dark-themes.md`).
- **Phones, coloured light without WebGPU, an example app** (roadmap Phase 20, ADR 0033): the resting cursor uses the visual viewport on phone pages wider than the screen; the CSS fallback tints a coloured lamp's pool; `apps/next/app/moods` is a copyable example switching three moods; hover and press load on first use (core 29.10 KB); the MCP lint knows night without a fill.
- **Touch, a coloured sun without WebGPU, a guide for phones** (roadmap Phase 21, ADRs 0034–0035): on touch screens the overlay scrolls with the page so shadows stay on their elements while iOS Safari scrolls; a dragging finger carries the cursor light and a follow-spot (touch events keep coming while the page scrolls); lifted at night, the cursor glides back to rest; the CSS fallback tints the whole page under a coloured sun; CSS-only helpers left the core (29.59 KB with touch and the anchored canvas); `docs/phones.md`; the scenarios page fits a phone.
- **Smoother fades, neutral shadows without WebGPU, a page with no build step** (roadmap Phase 22, ADR 0036): the scene's frame loop runs inside the overlay's frame, so fades draw every frame (they drew every other) and animation alone is capped at 30 fps whatever the refresh rate; the CSS fallback cuts coloured lamps' shadows out of its tint veil, softened like the shadows; `examples/plain` is one HTML file with `<penumbra-scene>` and an import map, and `setPreset` eases; tests on animated pages hold the page clock still, so they no longer depend on the host's speed.
- **Rounded holes and neutral long shadows without WebGPU, previews of animated pages, framework recipes** (roadmap Phase 23, ADR 0037): the CSS fallback's cut-outs follow each element's `border-radius` (no dark square notches at rounded corners on dark pages), and coloured tubes, panels, bars and suns leave their shadows neutral as on the GPU; the MCP server's `render_preview` holds the page clock, so an animated page previews as fast as a still one; `docs/frameworks.md` shows `<penumbra-scene>` in Angular, Solid and Lit, each recipe checked by a test.
- **Stained glass and smooth long shadows without WebGPU, a fallback that times itself, assistants that know the element** (roadmap Phase 24, ADR 0038): coloured glass casts its colour in the CSS fallback (a box-shadow colour chosen so its mix equals the GPU's multiply); a tube's long shadow is tiled end to end instead of stacked, so it is even with a sharp far end; the fallback reports each repaint's time in `stats().lastFrame` and stays at ≈ 0.5 ms per scroll frame; the skill and the MCP server's instructions teach `<penumbra-scene>` for Angular, Solid, Lit and plain HTML.
- **Lighting that holds while scrolling, a fallback that doesn't restyle on scroll** (roadmap Phase 25, ADR 0039): on a touch screen the WebGPU canvas stays put while the page scrolls inside it (moved every ~144 px, not every frame), for the iPhone's sliding-and-snapping lighting; the fallback's layers sit in the document and stay still too, so scrolling restyles nothing (29 → 0 style recalcs in 30 frames); `data-transmission` works without WebGPU; a shadow past a tube's end fades without steps; a stained-glass recipe.
- **A cursor light that scrolls for free without WebGPU, skipped frames, a scrolling guide** (roadmap Phase 26, ADR 0040): the fallback keeps the pools of viewport lights in a fixed part of each layer, so scrolling rewrites none of them (29 → 0 in 30 frames); on a touch screen a page with nothing fixed to the viewport draws about one scrolled frame in ten; a cursor light no longer stays off when the pointer moved during loading; `docs/scrolling.md`; the core is 30.26 KB gzip.
- **Lighting that keeps up with a fast scroll, and designing with light** (roadmap Phase 28, ADR 0041): the canvas stays three frames of scrolling ahead (unlit band 146 → 0 px); `penumbra-light/design` has ten lighting directions, moves in words, a critique and a markup checker, also as `npx penumbra-light check | directions | move | critique`, MCP tools, the `/directions.html` page and a skill that starts from a source of light.
- **Only the shading that shows, only the renderer a page uses** (roadmap Phase 27, ADR 0042): wide headings cast sharp letter shadows; the GPU's work a frame is about halved in software for the same picture (edge texels nobody reads aren't shaded, and the composite draws its easy pixels with a small shader); a page without WebGPU downloads 18.5 KB instead of 40.
- **Light in any shape** (roadmap Phase 31, ADR 0043): a new light, `beam`, leaves an opening and spreads along the page; `shape` and `outline` cut it to a ray, a half circle, a ring, a rectangle or an SVG path, with one set of settings, live sliders in the lab, and the same shapes without WebGPU. `glare` glows like a photo's: white at the core, deeper in colour outside, its halo adjustable. Two lighting directions use it: a door ajar and a picture light.
- **Lights that belong to elements, a header that keeps its shadow** (roadmap Phase 32, ADR 0044): `at: "#lamp"` hangs a light from an element and `target: "#hero"` points one at it, through reflows, scrolls and transitions. What is fixed to the screen is drawn on a fixed canvas, so its shadow no longer slides off during a scroll (13 px to under 1).
- **Component libraries** (roadmap Phases 54–64, ADR 0045): web components are lit as the box they draw; the menus, selects, dialogs, drawers and toasts of Material UI, Radix, Ant Design, Mantine, Headless UI and Bootstrap stand above what they cover with nothing to set up; a fixed or sticky bar stands above what scrolls under it, whatever its number.
- **What is cut into the page** (roadmap Phase 67, ADR 0046): a `data-depth` below 0 makes a field, a switch's track, a tray or large letters sunk into what they are on, shaded by their own walls under every light; without WebGPU as an inset `box-shadow` (not for letters). `/desk.html` is a radio made of them.
- **Round edges, textures, controls** (Phases 68–71): `data-bevel` rounds an edge over some px (a keycap, a ball, a bowl); `data-texture` gives a surface a relief the light shows (linen, leather, hammered, ribbed, plaster; without WebGPU a tile behind the content). Eight form controls to copy (`docs/controls.md`, `npx penumbra-light control`). `/notebook.html` and `/controls.html` show them.
- **What light goes through, and light in CSS** (Phase 92, ADR 0048): a faded card is no longer taken for glass; `data-depth-shape="frame"` casts the shadow of a border; `penumbra-light/css` reads the lighting from the stylesheet (`--lit-depth`, `--lit-material`…, with `:hover` and media queries), and `npx penumbra-light check` reads that too. `/stylesheet.html`. Metals bow a little, so brass looks like brass; night, patterns, spotlights and glowing lamps look the same without WebGPU (Phases 92 and 93).
- **Light at once, and live colour on the site** (Phases 95–98, ADRs 0050–0052): colours that flow along lights, edges and words; one shader compile before the first light; `penumbra-light/first` draws the sun's shadows in CSS with the first paint until WebGPU takes over in one frame, and `<html data-penumbra-lit>` says that it has. The home page shows live colour, the aurora, blinds and nightfall; the gallery a pool at night.
- **Progress tracker:** `docs/LIGHTING_ROADMAP.md`. Its checkboxes and Log are the live state of the lighting work.
- **Site draft** (`apps/site`, Astro):
- **Lit by the outline CSS gives** (Phase 85 on, ADR 0047): `clip-path`, gradient masks, `corner-shape`, ovals, text over several lines and a fieldset's legend, drawn once by the browser as an SVG path; without WebGPU an SVG over the page casts the shadow. What fills a rounded card's corner is as round as the card, and shapes glow from their outline. `/outlines.html`.
  - a landing page lit by the engine, with a lights on/off switch;
  - a CodeMirror playground with share links in the URL;
  - deliberately not deployed. No Cloudflare.
- **The fallback closes in, and shapes as they are** (Phases 100 and 101, ADR 0053): without WebGPU, what glows lights its neighbours, edges have their light's colour, dark cards have the sky's lift, and turned elements are lit from the right side; in both, words and icons cast the shape the page shows (joined scripts, emoji, sprites, icons styled by a stylesheet).
- **Pages as they are** (Phase 102, ADR 0054): a header, a sidebar or a badge that isn't lit is kept clear of the light under it, and lit elements that overlap are lit in the order they are painted in; half circles, and what a list cuts, are lit in their own shape; a focus ring keeps its colour; a page's styles for `canvas` and `svg` don't reach the engine's own.
- **In a list, and only there** (Phase 103, ADR 0055): what a scroll box clips is lit and casts its shadow in that box alone, with no edge where it is cut; the same picture in both renderers.
- **What stays, without WebGPU** (Phases 105–106, ADR 0056): a header, a sidebar or a toast is lit alike over the cut-outs that scroll under it, through a window in a fixed sheet, with nothing painted anew; what a script moves with `element.animate()` is followed; lists under a `scale()` and a table's sticky head are right in both renderers; the checker reads linked stylesheets and Vue's bound attributes.
- **Nights without WebGPU** (Phase 107, ADR 0057): a light page by night has the colour of its lamps, by the shader's own formula; tubes and panels light the page in their own shape; the shadows of every light on cards and in fields are as dark as the room without it. With WebGPU, what a mask fades takes its shadow along.
- **Lamps by night** (Phase 108): backlights show by night as wide as by day, a face in its light's colour isn't dimmed, in both renderers.
- **Light that is cut, by night** (Phase 109, ADR 0058): without WebGPU, patterns, spotlights and beams have a layer each in the night, so their gaps and shadows are the room without that light; cards catch a pattern at their own height; every light's haze is drawn; an open dialog has the night on it. With WebGPU, a coloured lamp lights a dark page in full.
- **A day's shadows without WebGPU** (Phase 110, ADR 0059): shadows end where their light does (cones, the cursor, lamps with a radius), several lights fill each other's, cut-outs have the shadows of every light, what stands in hazy light leaves a shaft, dusk is as dark as with WebGPU, and all of it holds under a header that stays.
- **Light over the shade without WebGPU** (Phase 111, ADR 0060): beside a spotlight halos keep their colour and fill the shade, a lamp's shadows no longer add up where they meet, a header that stays has its shadow only in the light, every hazy light has shafts, and dark pages are as dark by night as with WebGPU.
- **Light held back on words, and through your own shape** (Phase 112, ADR 0061): without WebGPU the light of a night and of haze is held to what the words on a card bear, leaves are where WebGPU has them, a patterned light has one shadow and no ring at its cone; `pattern` takes an `outline` and `open`; the face of a `data-light` isn't dimmed by day.
- **Dark pages by several lights, and edges by night, without WebGPU** (Phase 113): a halo falls on lower cards beside it without covering their words, velvet and what glows at its edges keep that light by night, dusk falls off as with WebGPU, and a move of the pointer no longer writes all rules anew.

## How to run it locally

```sh
pnpm install
pnpm --filter penumbra-light build   # the site and the bench use the built package
pnpm dev                             # http://localhost:5173
```

Pages on the dev server (`pnpm dev`):
- `/lab.html`: **Light lab** with the newest lighting.
  - Pick Cursor, Lamp (click to move it), Sun, Overhead bar, Window, Softbox, Spotlight (click to aim), Neon tube, Element as a light, Sky only, Time of day (`?time=17.5`), Candle (flickers) or Red, green and blue lamps.
  - Drag the Haze slider.
  - See the red and blue glass cast coloured light.
  - URL parameters: `?light=lamp&haze=1&theme=dark`; `&materials=1` adds the material strip.
- `/showcase.html`: materials next to plain CSS shadows.
- `/outlines.html`: shapes cut by CSS alone (`clip-path`, `mask`, `corner-shape`, elliptical corners, a mark over two lines), each with its own shadow (Phase 85, ADR 0047).
- `/robust.html`: real-page cases (scroll box, `overflow: hidden`, fixed header, sticky note; `?many=1200`).
- `/contrast.html`: body-text labels on surfaces that can glow, under a low lamp and beside a glowing button (`?theme=dark`, `?lamp=0`).
- `/scenarios.html`: one ordinary page lit sixteen ways (`?s=day|lamp|screen|window|panes|blinds|leaves|pool|candle|studio|golden|moon|neon|gallery|flashlight|fire`, `?off` for before/after).
- `/presets.html`: one page per lighting preset (`?preset=studio|desk-lamp|sunset|neon-night|overcast|gallery`); `?gallery=1` shows all six side by side.
- `/glow.html`: bounce light.
- `/`: the dev page.

The site draft runs with `pnpm --filter @penumbra/site dev`. Use Chrome or Edge, which have WebGPU.

## Numbers (resume metrics)

- **First real-hardware run (owner's PC, NVIDIA Turing, Chrome on Windows, 1919 × 923, 500 lit elements, medium):** 165 fps scrolling with 0 of 826 frames dropped; engine main thread 0.1 ms a frame (p50; budget 1 ms); GPU 1.6 ms a frame (avg; composite 1.0, shade 0.44, bin 0.09); 0 idle frames. `bench/records/2026-12-13-owner-nvidia-turing.json`. Integrated graphics (the budget's target, ≤ 4 ms) and phones are still to be measured.
- **iPhone (Safari, owner's, 100 lit elements, medium):** 58.8 fps scrolling, 9 of 294 frames dropped (max 63 ms); engine main thread ~0.1 ms; GPU 5.0 ms a frame (shade 4.8: the phone's cost is shading, not compositing), over the 4 ms budget, so `quality: "auto"` would settle lower there; 0 idle frames. `bench/records/2026-12-13-owner-iphone-safari.json`.
- **Every effect on (owner's PC, n=500 medium, `effects=1`):** still 164.9 fps with 0 of 825 frames dropped; GPU 5.0 ms a frame (composite 3.3, shade 1.7), about 3× the plain page, mostly in compositing (bloom, caustics, reflections). `bench/records/2026-12-13-owner-nvidia-turing-effects.json`.

Measured in this cloud container with SwiftShader (software WebGPU), 1280 × 720, quality medium. GPU times on a software renderer only compare features with each other; real-GPU numbers are an owner check. Files: `bench/records/2026-12-10-software-passes.json` (per pass) and `bench/records/2026-12-10-software-capacity.json` (capacity). Re-run with `pnpm --filter @penumbra/bench bench --capacity` (add `--software` here, nothing on a real machine).

- **Main thread, the budget software measures faithfully:** while scrolling, the engine costs 0.2–0.3 ms per frame (p50) at every size tried, from 50 to 3,200 lit elements: more than 3,200 elements fit the 1 ms budget (the search stops at 4,000). Idle pages draw 0 frames, and a ticking clock that moves nothing lit draws 0 frames.
- **GPU per pass at 100 elements (p50, ms):** baseline 373 (bin 8, shade 97, composite 268); haze 0.6 adds 29 (its own pass) plus 11 in shade; 4 glowing elements add 45 (bounce). The effects scene, with every Phase 3–4 material and viewport-fixed lamps and bars, costs 970 (bin 21, shade 367, composite 583): extended materials, caustics and bloom roughly quadruple shading. Binning grows linearly with element count (8 ms at 100, 200 at 3,200).
- **Most lit elements at 60 fps:** 0 under SwiftShader, which takes ~370 ms for any frame; on real hardware this is the number to collect.
- **Scrolling without WebGPU:** 0 style recalcs per scroll frame after Phase 25 (29 in 30 frames before), 9–13 ms of main thread a frame in software paint instead of 40–108. The same with a cursor or bar light since Phase 26, except for the shadows within its reach.
- **Bundle (gzip, after Phase 27):** core 9.8 KB plus the WebGPU renderer (20.4) or the CSS fallback (8.6): 30.2 or 18.5 KB (budget 31 for each), plus lazy chunks for bounce light, the worker, hover and press, and several shader parts.
- **GPU per pass at 100 elements after Phase 27 (p50, ms, software):** 509 (bin 6, shade 156, composite 337), from 958 measured alongside; the effects scene 1122 from 1999.

## Open items

- **Real-hardware numbers.** Run `pnpm --filter @penumbra/bench bench` (headed) on a real GPU. The budget is ≤ 4 ms GPU at "medium" on integrated graphics.
- **New lighting work in progress:**
  - the roadmap's phases 0–8 are done (6.1 blocked: no WebKit or Firefox here); what's next is the brief's later milestones or new items;
  - parallax by device tilt is blocked on a real device (permission prompt on iOS);
  - label contrast: translucent's glow is capped (7.3); text that starts near 4.5:1 still loses AA under any glow, and a text-aware highlight remains an idea.
- **M6 (site):** the draft exists; deploying is the owner's decision.
- **M7 (AI layer):** done as code: the skill and `llms.txt` (Phase 11), the MCP server with before/after previews (13.4), animated previews (23.4) and framework wiring in its instructions (24.4). Publishing them is the owner's call.
- **M8 (launch):** demo video, posts, write-up. The owner decides when.
- **Owner decisions:**
  - publish to npm (add the `NPM_TOKEN` secret);
  - the package name `penumbra-light`;
  - whether to keep the GitHub Pages workflow;
  - stale `ci-webgpu-probe*` branches can be deleted.
